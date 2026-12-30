import {randomUUID} from 'node:crypto';
import {takeProduce} from './farm-rice.mjs';
import {ApiError} from './auth.mjs';
import {LIFE_RULES} from './life-catalog.mjs';
import {FARM_DELIVERY_ORDERS as ORDERS,FARM_DELIVERY_MERCHANTS as MERCHANTS,FARM_DELIVERY_RULES as RULES} from './farm-delivery-catalog.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const allowed=body=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['orderId','batches','requestId'].includes(key)))fail(400,'UNKNOWN_FIELD','请求包含不允许修改的字段');};
const accessible=profile=>profile.scene===RULES.scene&&(!profile.visitOwner||profile.visitOwner===profile.account);
const count=(farm,cropId)=>{const value=farm.produce[cropId]??0;if(!Number.isSafeInteger(value)||value<0||value>9999)fail(409,'FARM_DATA_INVALID','农产品库存资料无效');return value;};
// Keep a database constraint on every SKU, not just an allow-list in JS.
// Never recycle an order id for another price: old receipt rows are immutable.
const terms=ORDERS.map(order=>{
  const {id,merchantId,cropId,batchQuantity,unitPrice}=order;
  if(![id,merchantId,cropId].every(v=>/^[a-z0-9_-]+$/.test(v))||
      ![batchQuantity,unitPrice].every(n=>Number.isSafeInteger(n)&&n>0))throw Error('Invalid farm order');
  return `(order_id='${id}' AND merchant_id='${merchantId}' AND crop_id='${cropId}' AND quantity=batches*${batchQuantity} AND unit_price=${unitPrice})`;
}).join(' OR ');
const salesSchema=table=>`CREATE TABLE IF NOT EXISTS ${table}(
    id TEXT PRIMARY KEY REFERENCES farm_receipts(id),account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,order_id TEXT NOT NULL,merchant_id TEXT NOT NULL,crop_id TEXT NOT NULL,
    batches INTEGER NOT NULL CHECK(batches BETWEEN 1 AND 99),
    quantity INTEGER NOT NULL,unit_price INTEGER NOT NULL,
    coins INTEGER NOT NULL CHECK(coins=quantity*unit_price),
    favor_delta INTEGER NOT NULL CHECK(favor_delta=batches),favor_before INTEGER NOT NULL CHECK(favor_before>=0),
    favor_after INTEGER NOT NULL CHECK(favor_after=favor_before+favor_delta AND favor_after<=1000000000),
    created_at INTEGER NOT NULL CHECK(created_at>=0),UNIQUE(account,request_id),
    CONSTRAINT delivery_catalog_v6 CHECK(${terms})) STRICT;`;

// The caller supplies the existing farm readers/writers. There is one SQLite
// transaction for inventory, wallet, favor, nonce, mission and profile version.
export function createFarmDeliveryStore({unity,requireFarmRoom,db,one,run,transaction,now,requireProfile,persist,readFarm,saveFarm,farmView,missionHooks}){
  db.exec(`CREATE TABLE IF NOT EXISTS farm_delivery_relations(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,merchant_id TEXT NOT NULL,
    favor INTEGER NOT NULL CHECK(favor BETWEEN 0 AND 1000000000),updated_at INTEGER NOT NULL CHECK(updated_at>=0),
    PRIMARY KEY(account,merchant_id)) STRICT;`);
  const existing=one("SELECT sql FROM sqlite_master WHERE type='table' AND name='farm_delivery_sales'");
  // Preserve access on existing farms once, before adding individual
  // introductions. A fresh farm cannot open these orders with total favor.
  db.exec(`CREATE TABLE IF NOT EXISTS farm_delivery_legacy(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    kela INTEGER NOT NULL CHECK(kela IN (0,1))) STRICT;`);
  const catalogVersion=Number(existing?.sql.match(/delivery_catalog_v(\d+)/)?.[1]??0);
  if(existing&&catalogVersion<6)transaction(()=>{
    if(catalogVersion<4){
      const former=['nnxz_1','nongse_1','kela','gaga','agua','qidada','baoyilong','louis88','jiujiu','emeimei','qiangqiang','mimi'];
      run(`INSERT OR IGNORE INTO farm_delivery_legacy(account,kela)
        SELECT f.account,COALESCE(SUM(r.favor),0)>=3 FROM farms f
        LEFT JOIN farm_delivery_relations r ON r.account=f.account AND r.merchant_id IN (${former.map(()=>'?').join(',')})
        GROUP BY f.account`,...former);
    }

    db.exec(salesSchema('farm_delivery_sales_upgrade'));
    run('INSERT INTO farm_delivery_sales_upgrade SELECT * FROM farm_delivery_sales ORDER BY rowid');
    db.exec('DROP TABLE farm_delivery_sales; ALTER TABLE farm_delivery_sales_upgrade RENAME TO farm_delivery_sales;');
  });
  db.exec(salesSchema('farm_delivery_sales')+'CREATE INDEX IF NOT EXISTS farm_delivery_history ON farm_delivery_sales(account,created_at);');
  const relations=db.prepare('SELECT merchant_id, favor FROM farm_delivery_relations WHERE account=?');
  function standings(account){
    const points=new Map(relations.all(account).map(row=>[row.merchant_id,row.favor]));
    const totalFavor=MERCHANTS.reduce((total,item)=>total+(points.get(item.id)??RULES.initialFavor),0);
    const legacy=one('SELECT kela FROM farm_delivery_legacy WHERE account=?',account);
    const merchants=MERCHANTS.map(item=>{
      const requiredFavor=item.requiredFavor??0;
      const from=item.introducedBy&&MERCHANTS.find(m=>m.id===item.introducedBy);
      const progress=from?(points.get(from.id)??0):totalFavor;
      const legacyAccess=!!legacy&&(item.id==='nongse_1'||(item.id==='kela'&&!!legacy.kela))&&progress<requiredFavor;
      const remaining=legacyAccess?0:Math.max(0,requiredFavor-progress);
      return {...item,favor:points.get(item.id)??RULES.initialFavor,requiredFavor,remaining,unlocked:remaining===0,
        ...(from?{introducerName:from.name,introducerFavor:progress,legacyAccess}:{})};
    });
    return {totalFavor,merchants};
  }
  // The original receipt, not today's catalogue, is authoritative for older orders.
  const sales="SELECT s.*, r.crystal_delta,json_extract(r.detail,'$.sale.sports') AS sports FROM farm_delivery_sales s JOIN farm_receipts r ON r.id=s.id";
  function saleView(row){return {id:row.id,requestId:row.request_id,orderId:row.order_id,merchantId:row.merchant_id,cropId:row.crop_id,batches:row.batches,quantity:row.quantity,unitPrice:row.unit_price,coins:row.coins,crystals:row.crystal_delta,favorDelta:row.favor_delta,favorBefore:row.favor_before,favorAfter:row.favor_after,createdAt:row.created_at,...(row.sports&&{sports:JSON.parse(row.sports)})};}
  function view(profile,farm){
    const access=accessible(profile),{merchants,totalFavor}=standings(profile.account);
    const open=new Set(merchants.filter(m=>m.unlocked).map(m=>m.id));
    return {owner:{account:profile.account,name:profile.name},accessible:access,totalFavor,merchants,
      orders:ORDERS.map(item=>{
        const owned=count(farm,item.cropId),unlocked=open.has(item.merchantId);
        const maxBatches=unlocked?Math.min(RULES.maxBatches,Math.floor(owned/item.batchQuantity)):0;
        return {...item,owned,unlocked,maxBatches,shortfall:Math.max(0,item.batchQuantity-owned),canSell:access&&maxBatches>0};
      }),
    history:db.prepare(sales+' WHERE s.account=? ORDER BY s.created_at DESC,s.rowid DESC LIMIT 40').all(profile.account).map(saleView)};}
  function response(profile,farm,time,extra={}){return {profile,farm:farmView(profile,farm,time),delivery:view(profile,farm),serverTime:time,...extra};}
  function getFarmDeliveries(account){return transaction(()=>{const profile=requireProfile(account),time=now();return response(profile,readFarm(account,time),time);});}
  function farmDeliveryAction(account,body,context){
    allowed(body);const order=ORDERS.find(item=>item.id===body.orderId);if(!order)fail(404,'DELIVERY_ORDER_NOT_FOUND','收购订单不存在');
    if(!Number.isSafeInteger(body.batches)||body.batches<1||body.batches>RULES.maxBatches)fail(400,'INVALID_DELIVERY_BATCHES','请选择 1 至 99 的整数批数');
    if(typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(body.requestId))fail(400,'INVALID_REQUEST_ID','送货请求编号无效');
    return transaction(()=>{const profile=requireProfile(account),time=now(),farm=readFarm(account,time);
      const prior=one(sales+' WHERE s.account=? AND s.request_id=?',account,body.requestId);
      if(prior){if(prior.order_id!==order.id||prior.batches!==body.batches)fail(409,'DELIVERY_REQUEST_CONFLICT','这个请求编号已用于另一笔送货');return response(profile,farm,time,{sale:saleView(prior),receiptId:prior.id,replayed:true,message:'这批农产品已经出售过了'});}
      if(!accessible(profile))fail(403,'DELIVERY_SCENE_REQUIRED','请回到自己的农场，点击送货小车出售农产品');
      const {merchants}=standings(account),merchant=merchants.find(m=>m.id===order.merchantId);
      if(!merchant.unlocked)fail(409,'DELIVERY_MERCHANT_LOCKED',(merchant.introducerName?'向'+merchant.introducerName:'')+`再送 ${merchant.remaining} 批就能解锁${merchant.name}`);
      const guest=merchant.id==='panda-guest';
      if(guest)requireFarmRoom(profile,context,'送货','DELIVERY_ROOM');
      const amount=order.batchQuantity*body.batches,owned=count(farm,order.cropId);
      if(owned<amount)fail(409,'DELIVERY_PRODUCE_REQUIRED',`农产品数量不足，还缺 ${amount-owned} 个`);
      const before=merchant.favor,favorDelta=RULES.favorPerBatch*body.batches,after=before+favorDelta;
      const newNames=merchants.filter(m=>!m.unlocked&&m.remaining<=favorDelta&&
        (!m.introducedBy||m.introducedBy===merchant.id)).map(m=>m.name);
      if(after>RULES.maxFavor)fail(409,'DELIVERY_FAVOR_LIMIT','商户好感度已达到上限');
      if(!Number.isSafeInteger(time)||time<0)fail(409,'DELIVERY_TIME_INVALID','服务器时间无效');
      const coins=order.unitPrice*amount,crystals=order.crystalsPerBatch*body.batches,id=randomUUID();
      if(farm.magicCrystals+crystals>LIFE_RULES.maxCrystals)fail(409,'CRYSTAL_CAPACITY','魔法水晶已达到上限，请先使用一些再送货');
      takeProduce(farm,order.cropId,amount);profile.coins+=coins;farm.magicCrystals+=crystals;
      const sale={id,requestId:body.requestId,orderId:order.id,merchantId:order.merchantId,cropId:order.cropId,batches:body.batches,quantity:amount,unitPrice:order.unitPrice,coins,crystals,favorDelta,favorBefore:before,favorAfter:after,createdAt:time};
      // Only this merchant's purchase counts. The mission may independently
      // grant more coins after the sale and its receipt have been recorded.
      if(unity?.slot(account,'delivery',time)!=null){
        if(!guest)requireFarmRoom(profile,context,'送货');
        sale.sports=unity.award(account,'delivery',id,time,coins);
      }
      run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',id,account,account,'delivery',crystals,JSON.stringify({sale}),time);
      run('INSERT INTO farm_delivery_sales VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,account,body.requestId,order.id,order.merchantId,order.cropId,body.batches,amount,order.unitPrice,coins,favorDelta,before,after,time);
      run('INSERT INTO farm_delivery_relations VALUES(?,?,?,?) ON CONFLICT(account,merchant_id) DO UPDATE SET favor=excluded.favor,updated_at=excluded.updated_at',account,order.merchantId,after,time);
      const progress=missionHooks?.farmAction?.(profile,{action:'delivery',cropId:order.cropId,quantity:amount,receiptId:id});
      persist(profile);saveFarm(account,farm,time);
      return response(profile,farm,time,{sale,receiptId:id,replayed:false,...(progress?.changed?{missions:progress.missions}:{}),
        message:`出售成功，获得 ${coins} 盒币${crystals?`、${crystals} 魔法水晶`:''}，${merchant.name}好感增加 ${favorDelta}`+
          (newNames.length?'。新解锁：'+newNames.join('、'):'')});
    });
  }
  return {getFarmDeliveries,farmDeliveryAction};
}
