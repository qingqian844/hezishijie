import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {FARM_DELIVERY_ORDERS as ORDERS,FARM_DELIVERY_MERCHANTS as MERCHANTS,FARM_DELIVERY_RULES as RULES} from './farm-delivery-catalog.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const allowed=body=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['orderId','batches','requestId'].includes(key)))fail(400,'UNKNOWN_FIELD','请求包含不允许修改的字段');};
const accessible=profile=>profile.scene===RULES.scene&&(!profile.visitOwner||profile.visitOwner===profile.account);
const count=(farm,cropId)=>{const value=farm.produce[cropId]??0;if(!Number.isSafeInteger(value)||value<0||value>9999)fail(409,'FARM_DATA_INVALID','农产品库存资料无效');return value;};
const salesSchema=table=>`CREATE TABLE IF NOT EXISTS ${table}(
    id TEXT PRIMARY KEY REFERENCES farm_receipts(id),account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,order_id TEXT NOT NULL CHECK(order_id IN('local-niuniu-cotton','local-granny-strawberry')),merchant_id TEXT NOT NULL,crop_id TEXT NOT NULL,
    batches INTEGER NOT NULL CHECK(batches BETWEEN 1 AND 99),
    quantity INTEGER NOT NULL CHECK(quantity=batches*CASE order_id WHEN 'local-niuniu-cotton' THEN 50 WHEN 'local-granny-strawberry' THEN 40 ELSE 0 END),
    unit_price INTEGER NOT NULL CHECK(unit_price=CASE order_id WHEN 'local-niuniu-cotton' THEN 2 WHEN 'local-granny-strawberry' THEN 4 ELSE 0 END),
    coins INTEGER NOT NULL CHECK(coins=quantity*unit_price),
    favor_delta INTEGER NOT NULL CHECK(favor_delta=batches),favor_before INTEGER NOT NULL CHECK(favor_before>=0),
    favor_after INTEGER NOT NULL CHECK(favor_after=favor_before+favor_delta AND favor_after<=1000000000),
    created_at INTEGER NOT NULL CHECK(created_at>=0),UNIQUE(account,request_id)) STRICT;`;

// The caller supplies the existing farm readers/writers. There is one SQLite
// transaction for inventory, wallet, favor, nonce, mission and profile version.
export function createFarmDeliveryStore({db,one,run,transaction,now,requireProfile,persist,readFarm,saveFarm,farmView,missionHooks}){
  db.exec(`CREATE TABLE IF NOT EXISTS farm_delivery_relations(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,merchant_id TEXT NOT NULL,
    favor INTEGER NOT NULL CHECK(favor BETWEEN 0 AND 1000000000),updated_at INTEGER NOT NULL CHECK(updated_at>=0),
    PRIMARY KEY(account,merchant_id)) STRICT;`);
  const existing=one("SELECT sql FROM sqlite_master WHERE type='table' AND name='farm_delivery_sales'");
  if(existing?.sql.includes('quantity=batches*50'))transaction(()=>{
    db.exec(salesSchema('farm_delivery_sales_upgrade'));
    run('INSERT INTO farm_delivery_sales_upgrade SELECT * FROM farm_delivery_sales');
    db.exec('DROP TABLE farm_delivery_sales; ALTER TABLE farm_delivery_sales_upgrade RENAME TO farm_delivery_sales;');
  });
  db.exec(salesSchema('farm_delivery_sales')+'CREATE INDEX IF NOT EXISTS farm_delivery_history ON farm_delivery_sales(account,created_at);');
  function favor(account,merchantId){return one('SELECT favor FROM farm_delivery_relations WHERE account=? AND merchant_id=?',account,merchantId)?.favor??RULES.initialFavor;}
  function saleView(row){return {id:row.id,requestId:row.request_id,orderId:row.order_id,merchantId:row.merchant_id,cropId:row.crop_id,batches:row.batches,quantity:row.quantity,unitPrice:row.unit_price,coins:row.coins,favorDelta:row.favor_delta,favorBefore:row.favor_before,favorAfter:row.favor_after,createdAt:row.created_at};}
  function view(profile,farm){const access=accessible(profile);return {owner:{account:profile.account,name:profile.name},accessible:access,
    merchants:MERCHANTS.map(item=>({...item,favor:favor(profile.account,item.id)})),
    orders:ORDERS.map(item=>{const owned=count(farm,item.cropId),maxBatches=Math.min(RULES.maxBatches,Math.floor(owned/item.batchQuantity));return {...item,owned,maxBatches,shortfall:Math.max(0,item.batchQuantity-owned),canSell:access&&maxBatches>0};}),
    history:db.prepare('SELECT * FROM farm_delivery_sales WHERE account=? ORDER BY created_at DESC,rowid DESC LIMIT 40').all(profile.account).map(saleView)};}
  function response(profile,farm,time,extra={}){return {profile,farm:farmView(profile,farm,time),delivery:view(profile,farm),serverTime:time,...extra};}
  function getFarmDeliveries(account){return transaction(()=>{const profile=requireProfile(account),time=now();return response(profile,readFarm(account,time),time);});}
  function farmDeliveryAction(account,body){
    allowed(body);const order=ORDERS.find(item=>item.id===body.orderId);if(!order)fail(404,'DELIVERY_ORDER_NOT_FOUND','收购订单不存在');
    if(!Number.isSafeInteger(body.batches)||body.batches<1||body.batches>RULES.maxBatches)fail(400,'INVALID_DELIVERY_BATCHES','请选择 1 至 99 的整数批数');
    if(typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(body.requestId))fail(400,'INVALID_REQUEST_ID','送货请求编号无效');
    return transaction(()=>{const profile=requireProfile(account),time=now(),farm=readFarm(account,time);
      const prior=one('SELECT * FROM farm_delivery_sales WHERE account=? AND request_id=?',account,body.requestId);
      if(prior){if(prior.order_id!==order.id||prior.batches!==body.batches)fail(409,'DELIVERY_REQUEST_CONFLICT','这个请求编号已用于另一笔送货');return response(profile,farm,time,{sale:saleView(prior),receiptId:prior.id,replayed:true,message:'这批农产品已经出售过了'});}
      if(!accessible(profile))fail(403,'DELIVERY_SCENE_REQUIRED','请回到自己的农场，点击送货小车出售农产品');
      const amount=order.batchQuantity*body.batches,owned=count(farm,order.cropId);
      if(owned<amount)fail(409,'DELIVERY_PRODUCE_REQUIRED',`农产品数量不足，还缺 ${amount-owned} 个`);
      const before=favor(account,order.merchantId),favorDelta=RULES.favorPerBatch*body.batches,after=before+favorDelta;
      if(after>RULES.maxFavor)fail(409,'DELIVERY_FAVOR_LIMIT','商户好感度已达到上限');
      if(!Number.isSafeInteger(time)||time<0)fail(409,'DELIVERY_TIME_INVALID','服务器时间无效');
      const coins=order.unitPrice*amount,id=randomUUID();farm.produce[order.cropId]-=amount;profile.coins+=coins;
      const sale={id,requestId:body.requestId,orderId:order.id,merchantId:order.merchantId,cropId:order.cropId,batches:body.batches,quantity:amount,unitPrice:order.unitPrice,coins,favorDelta,favorBefore:before,favorAfter:after,createdAt:time};
      run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',id,account,account,'delivery',0,JSON.stringify({sale}),time);
      run('INSERT INTO farm_delivery_sales VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,account,body.requestId,order.id,order.merchantId,order.cropId,body.batches,amount,order.unitPrice,coins,favorDelta,before,after,time);
      run('INSERT INTO farm_delivery_relations VALUES(?,?,?,?) ON CONFLICT(account,merchant_id) DO UPDATE SET favor=excluded.favor,updated_at=excluded.updated_at',account,order.merchantId,after,time);
      missionHooks?.farmAction?.(profile,{action:'delivery',cropId:order.cropId,quantity:amount,receiptId:id});
      persist(profile);saveFarm(account,farm,time);
      return response(profile,farm,time,{sale,receiptId:id,replayed:false,message:`出售成功，获得 ${coins} 盒币，${MERCHANTS.find(item=>item.id===order.merchantId).name}好感增加 ${favorDelta}`});
    });
  }
  return {getFarmDeliveries,farmDeliveryAction};
}
