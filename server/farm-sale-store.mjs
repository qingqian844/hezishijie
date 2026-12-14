import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const ownScene=profile=>profile.scene==='farm'&&(!profile.visitOwner||profile.visitOwner===profile.account);

// The recording proves a visible bulk-sale control, not its original protocol.
// This local contract uses the existing per-product prices/crystal rewards and
// the water/boost account + requestId pattern, inside life-store's transaction.
export function createFarmSaleStore({db,one,run,crops,rules}){
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_item_sale_nonce ON farm_receipts(actor,json_extract(detail,'$.requestId'))
      WHERE action='sell' AND json_type(detail,'$.requestId')='text';
    CREATE TABLE IF NOT EXISTS farm_bulk_sales(
    id TEXT PRIMARY KEY REFERENCES farm_receipts(id),account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL CHECK(length(request_id) BETWEEN 8 AND 80),quote_hash TEXT NOT NULL CHECK(length(quote_hash)=64),
    total_quantity INTEGER NOT NULL CHECK(total_quantity>0),coins INTEGER NOT NULL CHECK(coins>0),crystals INTEGER NOT NULL CHECK(crystals>=0),
    detail TEXT NOT NULL CHECK(json_valid(detail)),created_at INTEGER NOT NULL CHECK(created_at>=0),UNIQUE(account,request_id)) STRICT;
    CREATE TRIGGER IF NOT EXISTS farm_bulk_sale_receipt_guard BEFORE INSERT ON farm_bulk_sales
    WHEN NOT EXISTS(SELECT 1 FROM farm_receipts r WHERE r.id=NEW.id AND r.actor=NEW.account AND r.owner=NEW.account
      AND r.action='sellAll' AND r.crystal_delta=NEW.crystals AND r.created_at=NEW.created_at
      AND json_extract(r.detail,'$.saleAll.requestId')=NEW.request_id AND json_extract(r.detail,'$.saleAll.quoteHash')=NEW.quote_hash
      AND json_extract(r.detail,'$.saleAll.totalQuantity')=NEW.total_quantity AND json_extract(r.detail,'$.saleAll.coins')=NEW.coins
      AND json_extract(r.detail,'$.saleAll.crystals')=NEW.crystals)
    BEGIN SELECT RAISE(ABORT,'farm bulk sale receipt mismatch'); END;`);
  const catalogue=new Map(crops.map(crop=>[crop.id,crop]));
  function quote(profile,data,viewerAccount=profile.account){
    if(!data.produce||typeof data.produce!=='object'||Array.isArray(data.produce))fail(409,'FARM_SALE_DATA_INVALID','收获物库存暂时无法确认');
    const items=[];let totalQuantity=0,coins=0;
    for(const [cropId,quantity]of Object.entries(data.produce).sort(([a],[b])=>a.localeCompare(b))){
      if(!Number.isSafeInteger(quantity)||quantity<0||quantity>rules.maxCropInventory)fail(409,'FARM_SALE_DATA_INVALID','收获物数量超出允许范围');
      if(!quantity)continue;
      const crop=catalogue.get(cropId);
      if(!crop||!Number.isSafeInteger(crop.sellPrice)||crop.sellPrice<=0)fail(409,'FARM_SALE_DATA_INVALID','收获物出售价格暂时无法确认');
      const amount=quantity*crop.sellPrice;totalQuantity+=quantity;coins+=amount;
      if(!Number.isSafeInteger(amount)||!Number.isSafeInteger(totalQuantity)||!Number.isSafeInteger(coins))fail(409,'FARM_SALE_DATA_INVALID','全部出售金额超出允许范围');
      items.push({cropId,name:crop.name,quantity,unitPrice:crop.sellPrice,coins:amount});
    }
    const crystals=totalQuantity*rules.crystalRewards.sellPerItem;
    if(!Number.isSafeInteger(crystals)||crystals<0)fail(409,'FARM_SALE_DATA_INVALID','全部出售水晶数量超出允许范围');
    const quoteHash=createHash('sha256').update(JSON.stringify({ownerAccount:profile.account,items,crystals})).digest('hex');
    return {ownerAccount:profile.account,quoteHash,items,typeCount:items.length,totalQuantity,coins,crystals,
      canSellAll:viewerAccount===profile.account&&ownScene(profile)&&totalQuantity>0,reconstructed:true};
  }
  // The same stock/price snapshot backs both windows. Check the previous
  // receipt first: a timeout after a commit must not sell the next harvest.
  function checkItem(profile,data,body){
    const {requestId,quoteHash,cropId,quantity}=body;
    if(!ownScene(profile))fail(403,'FARM_SALE_SCENE_REQUIRED','请回到自己的农场出售收获物');
    if(typeof requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(requestId))fail(400,'INVALID_REQUEST_ID','出售请求编号无效');
    if(typeof quoteHash!=='string'||!/^[a-f0-9]{64}$/.test(quoteHash))fail(400,'INVALID_SALE_QUOTE','请重新确认收获物库存');
    if(!Number.isSafeInteger(quantity)||quantity<1||quantity>rules.maxQuantity)fail(400,'INVALID_QUANTITY','请确认出售数量');
    const prior=one(`SELECT id,detail FROM farm_receipts WHERE actor=? AND owner=? AND action='sell'
      AND json_type(detail,'$.requestId')='text' AND json_extract(detail,'$.requestId')=?`,profile.account,profile.account,requestId);
    if(prior){
      const receipt=JSON.parse(prior.detail);
      if(receipt.quoteHash!==quoteHash||receipt.sale.cropId!==cropId||receipt.sale.quantity!==quantity)
        fail(409,'FARM_SALE_REQUEST_CONFLICT','这个编号已用于另一笔出售');
      return {receiptId:prior.id,...receipt,replayed:true,message:'上次出售已成交，没有重复出售'};
    }
    if(quote(profile,data).quoteHash!==quoteHash)fail(409,'FARM_SALE_CHANGED','库存或价格已变化，请重选收获物');
    return null;
  }
  function sell(profile,data,body,time){
    if(typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(body.requestId))fail(400,'INVALID_REQUEST_ID','全部出售请求编号无效');
    if(typeof body.quoteHash!=='string'||!/^[a-f0-9]{64}$/.test(body.quoteHash))fail(400,'INVALID_SALE_QUOTE','请重新确认全部出售的库存');
    if(!ownScene(profile))fail(403,'FARM_SALE_SCENE_REQUIRED','请回到自己的农场出售收获物');
    if(!Number.isSafeInteger(time)||time<0)fail(409,'FARM_SALE_TIME_INVALID','服务器时间无效');
    const prior=one('SELECT * FROM farm_bulk_sales WHERE account=? AND request_id=?',profile.account,body.requestId);
    if(prior){
      if(prior.quote_hash!==body.quoteHash)fail(409,'FARM_SALE_REQUEST_CONFLICT','这个编号已用于另一笔全部出售');
      return {receiptId:prior.id,saleAll:JSON.parse(prior.detail),replayed:true,message:'已返回上一笔全部出售结果，没有重复出售'};
    }
    const current=quote(profile,data);
    if(current.quoteHash!==body.quoteHash)fail(409,'FARM_SALE_CHANGED','收获物库存或价格已变化，请重新确认全部出售');
    if(!current.totalQuantity)fail(409,'FARM_SALE_EMPTY','仓库里还没有可出售的收获物');
    if(!Number.isSafeInteger(profile.coins)||profile.coins<0||!Number.isSafeInteger(profile.coins+current.coins))fail(400,'BALANCE_LIMIT','余额超出允许范围');
    if(!Number.isSafeInteger(data.magicCrystals+current.crystals)||data.magicCrystals+current.crystals>rules.maxCrystals)fail(409,'CRYSTAL_CAPACITY','魔法水晶已达到上限');
    const id=randomUUID(),saleAll={id,requestId:body.requestId,quoteHash:body.quoteHash,ownerAccount:profile.account,
      items:current.items,typeCount:current.typeCount,totalQuantity:current.totalQuantity,coins:current.coins,crystals:current.crystals,createdAt:time};
    for(const item of current.items)data.produce[item.cropId]=0;
    profile.coins+=current.coins;data.magicCrystals+=current.crystals;
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',id,profile.account,profile.account,'sellAll',current.crystals,JSON.stringify({saleAll}),time);
    run('INSERT INTO farm_bulk_sales VALUES(?,?,?,?,?,?,?,?,?)',id,profile.account,body.requestId,body.quoteHash,current.totalQuantity,current.coins,current.crystals,JSON.stringify(saleAll),time);
    return {receiptId:id,saleAll,replayed:false,message:`全部售出 ${current.typeCount} 种、${current.totalQuantity} 份收获物，获得 ${current.coins} 盒币`};
  }
  return {quote,sell,checkItem};
}
