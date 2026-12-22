import {MIDDLE_CARS} from './transport-rules.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {adjustWorldItems,ammoType,itemCount} from './world-ammo.mjs';
import {islandItem} from './island-catalog.mjs';
import {growthItem} from './growth-store.mjs';
import {pearlItem} from './pearl-store.mjs';
import {FRUIT} from '../public/legacy/canvas/arcade/board.mjs';
import {magicItem,propUnits} from './magic-catalog.mjs';
import {ApiError,requireAccount} from './auth.mjs';
import {FLEA_RULES as R,fleaCatalog,fleaRentOpen,fleaItemIdentity,fleaItemDescriptor} from './flea-catalog.mjs';
// Hold back licence cards and race-track exclusives from new listings and
// sales. Keep the descriptor intact so legacy consignments can be reclaimed.
const documents=['drivingLicense','12054','12072'],trackCars=MIDDLE_CARS.map(car=>car.id);
const trackOnly=(category,itemId)=>category==='items'?documents.includes(itemId):
  (category==='caps'||category==='transports')&&trackCars.includes(String(itemId));
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const canonical=value=>Array.isArray(value)?'['+value.map(canonical).join(',')+']':value&&typeof value==='object'?'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}':JSON.stringify(value);
const hash=body=>createHash('sha256').update(canonical(body)).digest('hex');
const token=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{8,80}$/.test(value);
const zoneValid=zone=>Number.isSafeInteger(zone)&&zone>=1&&zone<=R.zones;
const slotValid=slot=>Number.isSafeInteger(slot)&&slot>=1&&slot<=R.slotsPerZone;
const scene=zone=>'shichang'+String(zone).padStart(2,'0');
const unique=category=>['caps','transports'].includes(category);
const stacked=(category,id)=>category==='items'&&!!(magicItem(ammoType(id))||pearlItem(id)||growthItem(id)||islandItem(id)||FRUIT.includes(id)||['12139','12108','16029','12102'].includes(id));

// One listed unit must never stand for an entire ten-piece lesson prize.
// Escrow still holds exactly one row per quoted unit, as older sales do.
function consign(profile,category,itemId,quantity){
 const escrow=[],kept=[];
 for(const row of profile.inventory[category]){
  if(escrow.length>=quantity||fleaItemDescriptor(category,row)?.itemId!==itemId){kept.push(row);continue;}
  if(!stacked(category,itemId)||row[3]===undefined){escrow.push(row);continue;}
  const available=propUnits(row),take=Math.min(available,quantity-escrow.length);
  if(!take){kept.push(row);continue;}
  for(let i=0;i<take;i++){const unit=row.slice();unit[3]=1;escrow.push(unit);}
  if(available>take){row[3]=available-take;kept.push(row);}
 }
 if(escrow.length!==quantity)fail(409,'FLEA_ITEM_UNAVAILABLE','实际库存已经变化');
 profile.inventory[category]=kept;
 return escrow;
}
export function createFleaStore({db,one,run,transaction,requireProfile,persist,missionHooks,now=Date.now,uuid=randomUUID}={}){
 if(!db||![one,run,transaction,requireProfile,persist,missionHooks?.fleaViewed].every(fn=>typeof fn==='function'&&fn.constructor.name!=='AsyncFunction'))throw new TypeError('Flea market requires synchronous trusted callbacks');
 db.exec(`CREATE TABLE IF NOT EXISTS flea_stalls(stall_id TEXT PRIMARY KEY,server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),zone INTEGER NOT NULL CHECK(zone BETWEEN 1 AND 50),slot INTEGER NOT NULL CHECK(slot BETWEEN 1 AND 20),owner TEXT NOT NULL REFERENCES users(account),sign TEXT NOT NULL,rented_at INTEGER NOT NULL,released_at INTEGER) STRICT;
 CREATE UNIQUE INDEX IF NOT EXISTS flea_slot_active ON flea_stalls(server,zone,slot) WHERE released_at IS NULL;
 CREATE UNIQUE INDEX IF NOT EXISTS flea_owner_active ON flea_stalls(owner) WHERE released_at IS NULL;
 CREATE TABLE IF NOT EXISTS flea_listings(listing_id TEXT PRIMARY KEY,stall_id TEXT NOT NULL REFERENCES flea_stalls(stall_id),category TEXT NOT NULL CHECK(category IN ('items','gems','furniture','caps','transports')),item_id TEXT NOT NULL,name TEXT NOT NULL,icon TEXT,quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 100),remaining INTEGER NOT NULL CHECK(remaining BETWEEN 0 AND quantity),unit_price INTEGER NOT NULL CHECK(unit_price BETWEEN 1 AND 1000000),version INTEGER NOT NULL CHECK(version>=1),status TEXT NOT NULL CHECK(status IN ('active','soldOut','withdrawn')),data TEXT NOT NULL CHECK(json_valid(data)),created_at INTEGER NOT NULL) STRICT;
 CREATE INDEX IF NOT EXISTS flea_grid_stock ON flea_listings(stall_id,category) WHERE status='active' AND remaining>0;
  CREATE TABLE IF NOT EXISTS flea_zone_versions(server INTEGER NOT NULL,zone INTEGER NOT NULL,version INTEGER NOT NULL CHECK(version>=0),PRIMARY KEY(server,zone)) STRICT;
 CREATE TABLE IF NOT EXISTS flea_open_receipts(receipt_id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account),kind TEXT NOT NULL CHECK(kind IN ('stall','shelf')),server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),zone INTEGER NOT NULL CHECK(zone BETWEEN 1 AND 50),slot INTEGER NOT NULL CHECK(slot BETWEEN 1 AND 20),stall_id TEXT REFERENCES flea_stalls(stall_id),owner TEXT REFERENCES users(account),created_at INTEGER NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail))) STRICT;
 CREATE TABLE IF NOT EXISTS flea_sales(sale_id TEXT PRIMARY KEY,listing_id TEXT NOT NULL REFERENCES flea_listings(listing_id),buyer TEXT NOT NULL REFERENCES users(account),seller TEXT NOT NULL REFERENCES users(account),quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 100),unit_price INTEGER NOT NULL CHECK(unit_price>0),total_price INTEGER NOT NULL CHECK(total_price>0),created_at INTEGER NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),CHECK(buyer<>seller)) STRICT;
 CREATE TABLE IF NOT EXISTS flea_actions(account TEXT NOT NULL REFERENCES users(account),request_id TEXT NOT NULL,fingerprint TEXT NOT NULL,result TEXT NOT NULL CHECK(json_valid(result)),created_at INTEGER NOT NULL,PRIMARY KEY(account,request_id)) STRICT;`);
 const all=(sql,...args)=>db.prepare(sql).all(...args),version=(server,zone)=>one('SELECT version FROM flea_zone_versions WHERE server=? AND zone=?',server,zone)?.version??0;
 const owned=account=>one('SELECT * FROM flea_stalls WHERE owner=? AND released_at IS NULL',account),at=(server,zone,slot)=>one('SELECT * FROM flea_stalls WHERE server=? AND zone=? AND slot=? AND released_at IS NULL',server,zone,slot);
 function inMarket(account,room){
  const profile=requireProfile(requireAccount(account));
  if(profile.scene!==room)fail(409,'FLEA_SCENE','请先进入对应跳蚤市场号厅');
  if(!Number.isSafeInteger(profile.server)||profile.server<1||profile.server>120||(profile.visitOwner&&profile.visitOwner!==profile.account))fail(403,'FLEA_SCOPE','当前服务器或房主上下文无效');
  return profile;
 }
 function context(account,zone){if(!zoneValid(zone))fail(400,'FLEA_ZONE','请选择1至50号厅');return inMarket(account,scene(zone));}
 // Only occupancy, not other players' names, inventory or management receipts.
 const getFleaDirectory=account=>transaction(()=>{
  const p=inMarket(account,'shichang'),mine=owned(p.account);
  const zones=all('SELECT zone, COUNT(*) AS used FROM flea_stalls WHERE server=? AND released_at IS NULL GROUP BY zone ORDER BY zone',p.server);
  return {account:p.account,server:p.server,zones,ownStall:mine?{server:mine.server,zone:mine.zone,slot:mine.slot}:null};
 });
 // The guide lists public goods only. It is intentionally NOT a shelf
 // receipt, an opening event for a mission, or a sale/escrow operation.
 const shops={gear:['caps','transports'],props:['items','gems'],room:['furniture']};
 const getFleaGrid=(account,query)=>transaction(()=>{
  const p=inMarket(account,'shichang'),pageSize=8;
  const bad=()=>fail(400,'FLEA_QUERY','请选择格子铺的分类、页码和商品名');
  if(!query||typeof query!=='object'||Array.isArray(query)||
    Object.keys(query).some(k=>!['shop','category','page','q','sort'].includes(k)))bad();
  const {shop,category='all',page='1',q='',sort='price'}=query;
  if(typeof shop!=='string'||!Object.hasOwn(shops,shop)||category!=='all'&&!shops[shop].includes(category)||
     typeof page!=='string'||!/^[1-9]\d{0,3}$/.test(page)||Number(page)>Math.ceil(R.zones*R.slotsPerZone*R.maxListings/pageSize)||
     typeof q!=='string'||Array.from(q).length>24||/[\u0000-\u001f\u007f\ufffd]/u.test(q)||!['price','new'].includes(sort))bad();
  const needle=q.trim(),categories=category==='all'?shops[shop]:[category];
  const placeholders=ids=>ids.map(()=>'?').join(',');
  const where=`FROM flea_stalls s JOIN flea_listings l ON l.stall_id=s.stall_id
    WHERE s.server=? AND s.released_at IS NULL AND l.status='active' AND l.remaining>0
    AND l.category IN (${placeholders(categories)})
    AND NOT(l.category='items' AND l.item_id IN (${placeholders(documents)}))
    AND NOT(l.category IN ('caps','transports') AND l.item_id IN (${placeholders(trackCars)}))
    AND (instr(lower(l.name),lower(?))>0 OR instr(lower(l.item_id),lower(?))>0)`;
  const args=[p.server,...categories,...documents,...trackCars,needle,needle];
  const total=one('SELECT count(*) AS n '+where,...args).n;
  const pages=Math.max(1,Math.ceil(total/pageSize)),current=Math.min(Number(page),pages);
  const order=sort==='price'?'l.unit_price,l.created_at DESC':'l.created_at DESC,l.unit_price';
  const rows=all(`SELECT s.zone,s.slot,s.stall_id AS stallId,l.listing_id AS listingId,
    l.category,l.item_id AS itemId,l.name,l.icon,l.remaining AS remainingQuantity,l.unit_price AS unitPrice
    ${where} ORDER BY ${order},s.zone,s.slot,l.listing_id LIMIT ? OFFSET ?`,...args,pageSize,(current-1)*pageSize);
  return {account:p.account,server:p.server,shop,category,q:needle,sort,total,pages,page:current,pageSize,rows};
 });
 function stallFor(profile,zone,id,mine=false){const stall=one('SELECT * FROM flea_stalls WHERE stall_id=? AND released_at IS NULL',id);if(!stall||stall.server!==profile.server||stall.zone!==zone)fail(404,'FLEA_STALL_NOT_FOUND','当前厅没有这个有效摊位');if(mine&&stall.owner!==profile.account)fail(403,'FLEA_NOT_OWNER','只能管理自己的摊位');return stall;}
 const listingView=row=>({listingId:row.listing_id,category:row.category,itemId:row.item_id,name:row.name,icon:row.icon,quantity:row.quantity,remainingQuantity:row.remaining,unitPrice:row.unit_price,currency:'coins',version:row.version,status:row.status});
 function stallView(row){if(!row)return null;const profile=requireProfile(row.owner);return {stallId:row.stall_id,server:row.server,zone:row.zone,slot:row.slot,owner:{account:row.owner,name:profile.name},sign:row.sign,rentedAt:row.rented_at,listings:all("SELECT * FROM flea_listings WHERE stall_id=? AND status<>'withdrawn' ORDER BY rowid",row.stall_id).map(listingView)};}
 function isFleaPropListed(account,itemId){
   return !!one(`SELECT 1 FROM flea_listings l JOIN flea_stalls s ON s.stall_id=l.stall_id
    WHERE s.owner=? AND s.released_at IS NULL AND l.category='items'
      AND l.item_id=? AND l.status='active' AND l.remaining>0`,account,itemId);
 }
 function isFleaReserved(account,category,itemId){if(!unique(category))return false;const id=fleaItemIdentity(category,itemId);return !!one("SELECT 1 FROM flea_listings l JOIN flea_stalls s ON s.stall_id=l.stall_id WHERE s.owner=? AND s.released_at IS NULL AND l.category IN ('caps','transports') AND l.item_id=? AND l.status='active' AND l.remaining>0",account,id);}
 function sellable(profile){const placements=one("SELECT name FROM sqlite_master WHERE type='table' AND name='homes'")&&one('SELECT data FROM homes WHERE account=?',profile.account),home=placements?JSON.parse(placements.data):{placements:[]},groups=new Map();
  for(const category of R.localCategories)for(const row of profile.inventory[category]||[]){const item=fleaItemDescriptor(category,row);if(!item||trackOnly(category,item.itemId))continue;const key=category+':'+item.itemId;if(!groups.has(key))groups.set(key,{...item,quantity:0,availableQuantity:0,equipped:false,placedQuantity:0});groups.get(key).quantity+=stacked(category,item.itemId)?propUnits(row):1;}
  for(const item of groups.values()){item.equipped=unique(item.category)&&fleaItemIdentity(item.category,profile.outfit?.hat||'default')===item.itemId;item.placedQuantity=item.category==='furniture'?(home.placements||[]).filter(p=>String(p.itemId)===item.itemId).length:0;item.availableQuantity=item.equipped?0:Math.max(0,item.quantity-item.placedQuantity);}
  return [...groups.values()];
 }
 const latestReceipt=(account,server,zone)=>one('SELECT receipt_id FROM flea_open_receipts WHERE account=? AND server=? AND zone=? ORDER BY rowid DESC LIMIT 1',account,server,zone)?.receipt_id??null;
 function response(profile,zone,extra={}){return {profile,flea:{account:profile.account,server:profile.server,zone,scene:scene(zone),version:version(profile.server,zone),rulesVersion:R.rulesVersion,rentalOpen:fleaRentOpen(now()),slots:Array.from({length:R.slotsPerZone},(_,i)=>{const row=at(profile.server,zone,i+1);return {slot:i+1,status:row?'rented':'vacant',stall:stallView(row)};}),ownStall:stallView(owned(profile.account)),sellable:sellable(profile),openReceiptId:latestReceipt(profile.account,profile.server,zone)},catalog:fleaCatalog(),serverTime:now(),...extra};}
 const getFlea=(account,zone)=>transaction(()=>response(context(account,zone),zone));
 function validate(body){const fields={openStall:['slot'],openShelf:['stallId'],rent:['slot'],setSign:['stallId','sign'],list:['stallId','category','itemId','quantity','unitPrice'],removeListing:['stallId','listingId'],release:['stallId'],buy:['stallId','listingId','quantity','quotedUnitPrice','expectedListingVersion','openReceiptId']};
  if(!body||typeof body!=='object'||Array.isArray(body)||![Object.prototype,null].includes(Object.getPrototypeOf(body))||!Object.hasOwn(fields,body.action))fail(400,'FLEA_ACTION','请选择有效的跳蚤市场操作');const keys=['action','zone','requestId','expectedVersion',...fields[body.action]];if(Object.keys(body).length!==keys.length||Object.keys(body).some(key=>!keys.includes(key)))fail(400,'FLEA_FIELDS','跳蚤市场请求字段无效');if(!token(body.requestId))fail(400,'FLEA_REQUEST','操作编号无效');if(!zoneValid(body.zone))fail(400,'FLEA_ZONE','请选择1至50号厅');if(!Number.isSafeInteger(body.expectedVersion)||body.expectedVersion<0)fail(400,'FLEA_VERSION','市场版本无效');
  if('slot'in body&&!slotValid(body.slot))fail(400,'FLEA_SLOT','请选择1至20号摊位');for(const key of ['stallId','listingId','openReceiptId'])if(key in body&&!token(body[key]))fail(400,'FLEA_ID','摊位、货物或打开回执编号无效');
  if('quantity'in body&&(!Number.isSafeInteger(body.quantity)||body.quantity<1||body.quantity>R.maxQuantity))fail(400,'FLEA_QUANTITY','数量必须为1至100的整数');
  if(body.action==='list'&&(!R.localCategories.includes(body.category)||typeof body.itemId!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(body.itemId)||!Number.isSafeInteger(body.unitPrice)||body.unitPrice<1||body.unitPrice>R.maxUnitPrice))fail(400,'FLEA_LISTING','请选择实际库存和有效盒币单价');
  if(body.action==='buy'&&(!Number.isSafeInteger(body.quotedUnitPrice)||body.quotedUnitPrice<1||body.quotedUnitPrice>R.maxUnitPrice||!Number.isSafeInteger(body.expectedListingVersion)||body.expectedListingVersion<1))fail(400,'FLEA_QUOTE','购买报价或货物版本无效');
  if(body.action==='setSign'&&(typeof body.sign!=='string'||!body.sign.trim()||Array.from(body.sign.trim()).length>30||/[\u0000-\u001f\u007f]/.test(body.sign)))fail(400,'FLEA_SIGN','招牌请使用1至30字的文字');
 }
 function receive(profile,category,itemId,rows){if(!rows.length)return;if(rows.some(row=>fleaItemDescriptor(category,row)?.itemId!==itemId))fail(409,'FLEA_ESCROW_INVALID','托管库存记录无效');
  const ammo=category==='items'&&ammoType(itemId);
  if(ammo==='fireball'||ammo==='icebomb'){
   profile.inventory.items=adjustWorldItems(profile.inventory.items,ammo,itemCount(rows,ammo),
     ()=>fail(409,'FLEA_INVENTORY_FULL','接收方道具背包空间不足'));
   return;
  }
  if(stacked(category,itemId)&&rows.every(row=>row.length===4&&row[2]===3&&propUnits(row))){
   const inventory=profile.inventory.items;
   const stack=inventory.find(row=>Array.isArray(row)&&row[1]===itemId&&row.length===4&&row[2]===3&&propUnits(row));
   const n=rows.reduce((sum,row)=>sum+propUnits(row),0);
   if(stack&&propUnits(stack)+n<=1_000_000){stack[3]+=n;return;}
   if(n<=1_000_000)rows=[[rows[0][0],itemId,3,n]];
  }
  if(!Array.isArray(profile.inventory[category])||profile.inventory[category].length+rows.length>R.capacities[category])fail(409,'FLEA_INVENTORY_FULL','接收方库存空间不足');if(unique(category)&&(rows.length!==1||profile.inventory.caps.concat(profile.inventory.transports).some(row=>fleaItemIdentity(category,row[0])===itemId)||isFleaReserved(profile.account,category,itemId)))fail(409,'FLEA_ALREADY_OWNED','接收方已经拥有或托管了同型帽子或交通工具');profile.inventory[category].push(...structuredClone(rows));}
 function listStock(profile,stall,body,time){
  const itemId=fleaItemIdentity(body.category,body.itemId);
  const item=sellable(profile).find(row=>row.category===body.category&&row.itemId===itemId);
  if(!item||item.availableQuantity<body.quantity)fail(409,'FLEA_ITEM_UNAVAILABLE','可上架的真实库存不足，请先收回家具或卸下装备');
  if(unique(body.category)&&body.quantity!==1)fail(409,'FLEA_UNIQUE_QUANTITY','帽子和交通工具每件只能上架一个');
  if(one("SELECT count(*) AS n FROM flea_listings WHERE stall_id=? AND status='active'",stall.stall_id).n>=R.maxListings)
    fail(409,'FLEA_SHELF_FULL','货架已经达到本地商品上限');
  const escrow=consign(profile,body.category,itemId,body.quantity),id=uuid();
  run('INSERT INTO flea_listings VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',id,stall.stall_id,body.category,itemId,item.name,item.icon,body.quantity,body.quantity,body.unitPrice,1,'active',JSON.stringify({escrow,rulesVersion:R.rulesVersion}),time);
  return {listing:listingView(one('SELECT * FROM flea_listings WHERE listing_id=?',id)),message:'真实物品已托管到货架'};
 }
 function bumpVersion(server,zone,before){
  run('INSERT INTO flea_zone_versions VALUES(?,?,?) ON CONFLICT(server,zone) DO UPDATE SET version=excluded.version',server,zone,before+1);
 }
 // 装修仅能操作本人已租的摊位。复用货架的校验、真实库存、托管和版本；
 // 不切换场景、不提供其他摊位信息，也不计入进厅或打开货架任务。
 function marketForHome(account){
  const row=owned(account);
  return {maxUnitPrice:R.maxUnitPrice,rentCoins:R.rentCoins,rentStartHour:R.rentStartHour,rentEndHour:R.rentEndHour,
   stall:row?{server:row.server,zone:row.zone,slot:row.slot,stallId:row.stall_id,version:version(row.server,row.zone)}:null};
 }
 function listFromHome(profile,body,time,releasePlacement){
  const {account,server}=profile,{zone,stallId,requestId,expectedVersion,unitPrice,itemId}=body;
  const listing={action:'list',category:'furniture',quantity:1,zone,stallId,requestId,expectedVersion,unitPrice,itemId};
  validate(listing);
  const fingerprint=hash(body),old=one('SELECT fingerprint,result FROM flea_actions WHERE account=? AND request_id=?',account,requestId);
  if(old){
   if(old.fingerprint!==fingerprint)fail(409,'FLEA_REQUEST_CONFLICT','同一操作编号不能提交不同内容');
   const {homeListing}=JSON.parse(old.result);
   if(!homeListing||homeListing.server!==server)fail(409,'FLEA_SCOPE','原订单不在当前服务器');
   return {homeListing,replayed:true};
  }
  const stall=stallFor(profile,zone,stallId,true),before=version(server,zone);
  if(before!==expectedVersion)fail(409,'FLEA_STALE','货架已更新，请重新确认上架信息');
  if(before>=Number.MAX_SAFE_INTEGER)fail(409,'FLEA_VERSION_LIMIT','市场版本已达到上限');
  releasePlacement();
  const {listing:stock}=listStock(profile,stall,listing,time);
  const result={homeListing:{...stock,server,zone,slot:stall.slot,stallId,requestId}};
  bumpVersion(server,zone,before);
  persist(profile);
  run('INSERT INTO flea_actions VALUES(?,?,?,?,?)',account,requestId,fingerprint,JSON.stringify(result),time);
  return result;
 }
 function fleaAction(account,body){validate(body);return transaction(()=>{
  const profile=context(account,body.zone),server=profile.server,time=now(),fingerprint=hash(body),old=one('SELECT * FROM flea_actions WHERE account=? AND request_id=?',account,body.requestId);if(old){if(old.fingerprint!==fingerprint)fail(409,'FLEA_REQUEST_CONFLICT','同一操作编号不能提交不同内容');const result=JSON.parse(old.result);if(result.flea.server!==server||result.flea.zone!==body.zone)fail(409,'FLEA_SCOPE','旧操作回执不属于当前服务器号厅');delete result.notifyAccounts;return {...result,replayed:true};}
  const before=version(server,body.zone);if(before!==body.expectedVersion)fail(409,'FLEA_STALE','当前厅状态已经变化，请刷新后核对');if(before>=Number.MAX_SAFE_INTEGER)fail(409,'FLEA_VERSION_LIMIT','市场版本已达到上限');let extra={},seller=null;
  if(['openStall','openShelf'].includes(body.action)){
   const stall=body.action==='openShelf'?stallFor(profile,body.zone,body.stallId):at(server,body.zone,body.slot),slot=stall?.slot??body.slot,kind=body.action==='openShelf'?'shelf':'stall',snapshot=stallView(stall),openReceipt={receiptId:uuid(),account,kind,server,zone:body.zone,slot,stallId:stall?.stall_id??null,owner:stall?.owner??null,scene:profile.scene,createdAt:time,rulesVersion:R.rulesVersion,snapshot,requestId:body.requestId,versionBefore:before};
   run('INSERT INTO flea_open_receipts VALUES(?,?,?,?,?,?,?,?,?,?)',openReceipt.receiptId,account,kind,server,body.zone,slot,openReceipt.stallId,openReceipt.owner,time,JSON.stringify(openReceipt));missionHooks.fleaViewed(profile,{receiptId:openReceipt.receiptId});extra={openReceipt,stall:snapshot,message:kind==='shelf'?'真实货架已打开':'摊位登记已打开'};
  }else if(body.action==='rent'){
   if(!fleaRentOpen(time))fail(409,'FLEA_RENT_CLOSED','租摊开放时间为上海时间9:00至21:00');if(owned(account))fail(409,'FLEA_ALREADY_RENTED','每个账号只能租一个摊位');if(at(server,body.zone,body.slot))fail(409,'FLEA_SLOT_TAKEN','这个摊位已被其他盒子抢先租下');if(profile.coins<R.rentCoins)fail(409,'INSUFFICIENT_FUNDS','租摊需要200盒币');profile.coins-=R.rentCoins;const id=uuid();run('INSERT INTO flea_stalls VALUES(?,?,?,?,?,?,?,NULL)',id,server,body.zone,body.slot,account,profile.name+'的小摊',time);extra={stall:stallView(one('SELECT * FROM flea_stalls WHERE stall_id=?',id)),message:'摊位已租下，费用200盒币'};
  }else if(body.action==='setSign'){
   const stall=stallFor(profile,body.zone,body.stallId,true);run('UPDATE flea_stalls SET sign=? WHERE stall_id=?',body.sign.trim(),stall.stall_id);extra={stall:stallView(one('SELECT * FROM flea_stalls WHERE stall_id=?',stall.stall_id)),message:'招牌已保存'};
  }else if(body.action==='list'){
   extra=listStock(profile,stallFor(profile,body.zone,body.stallId,true),body,time);
  }else if(body.action==='removeListing'){
   const stall=stallFor(profile,body.zone,body.stallId,true),listing=one("SELECT * FROM flea_listings WHERE listing_id=? AND stall_id=? AND status<>'withdrawn'",body.listingId,stall.stall_id);if(!listing)fail(404,'FLEA_LISTING_NOT_FOUND','这件货物不存在');const detail=JSON.parse(listing.data);if(detail.escrow.length!==listing.remaining)fail(409,'FLEA_ESCROW_INVALID','托管库存记录无效');run("UPDATE flea_listings SET remaining=0,status='withdrawn',version=version+1,data=? WHERE listing_id=?",JSON.stringify({...detail,escrow:[]}),listing.listing_id);receive(profile,listing.category,listing.item_id,detail.escrow);extra={returned:{listingId:listing.listing_id,category:listing.category,itemId:listing.item_id,quantity:detail.escrow.length},message:'未售物品已返还自己的库存'};
  }else if(body.action==='release'){
   const stall=stallFor(profile,body.zone,body.stallId,true);if(one("SELECT 1 FROM flea_listings WHERE stall_id=? AND remaining>0 AND status='active'",stall.stall_id))fail(409,'FLEA_STALL_NOT_EMPTY','请先下架并收回未售物品');run('UPDATE flea_stalls SET released_at=? WHERE stall_id=?',time,stall.stall_id);extra={released:{stallId:stall.stall_id,refundCoins:0},message:'空摊已退租，租摊费用不退还'};
  }else{
   const stall=stallFor(profile,body.zone,body.stallId);if(stall.owner===account)fail(409,'FLEA_SELF_PURCHASE','不能购买自己摊位的物品');const listing=one('SELECT * FROM flea_listings WHERE listing_id=? AND stall_id=?',body.listingId,stall.stall_id);if(!listing||listing.status!=='active'||listing.remaining<body.quantity)fail(409,'FLEA_SOLD_OUT','货物数量不足或已经售罄');
   const receipt=one("SELECT * FROM flea_open_receipts WHERE receipt_id=? AND account=? AND kind='shelf' AND server=? AND zone=? AND stall_id=?",body.openReceiptId,account,server,body.zone,stall.stall_id),opening=receipt&&JSON.parse(receipt.detail),quote=opening?.snapshot?.listings?.find(row=>row.listingId===listing.listing_id);if(!receipt||latestReceipt(account,server,body.zone)!==receipt.receipt_id)fail(409,'FLEA_SHELF_OPEN_REQUIRED','请重新打开当前真实货架');if(body.quotedUnitPrice!==listing.unit_price||body.expectedListingVersion!==listing.version||quote?.unitPrice!==listing.unit_price||quote.version!==listing.version||quote.remainingQuantity<body.quantity)fail(409,'FLEA_QUOTE_CHANGED','货物报价或数量已经变化，请重新打开货架确认');
   if(trackOnly(listing.category,listing.item_id))fail(409,'FLEA_ITEM_UNAVAILABLE','驾驶证件和中级车不能转让，请摊主收回。');
   const totalPrice=listing.unit_price*body.quantity;if(profile.coins<totalPrice)fail(409,'INSUFFICIENT_FUNDS','盒币不足');seller=requireProfile(stall.owner);if(!Number.isSafeInteger(seller.coins)||seller.coins+totalPrice>R.maxBalance)fail(409,'FLEA_SELLER_BALANCE_LIMIT','卖家的盒币余额已达上限');const detail=JSON.parse(listing.data);if(detail.escrow.length!==listing.remaining||detail.escrow.some(row=>fleaItemDescriptor(listing.category,row)?.itemId!==listing.item_id))fail(409,'FLEA_ESCROW_INVALID','托管库存记录无效');const transferred=detail.escrow.splice(0,body.quantity);receive(profile,listing.category,listing.item_id,transferred);profile.coins-=totalPrice;seller.coins+=totalPrice;const remaining=listing.remaining-body.quantity;run('UPDATE flea_listings SET remaining=?,status=?,version=version+1,data=? WHERE listing_id=?',remaining,remaining?'active':'soldOut',JSON.stringify(detail),listing.listing_id);
   const purchase={saleId:uuid(),listingId:listing.listing_id,stallId:stall.stall_id,buyer:account,seller:stall.owner,category:listing.category,itemId:listing.item_id,name:listing.name,quantity:body.quantity,unitPrice:listing.unit_price,totalPrice,currency:'coins',feeCoins:0,createdAt:time,rulesVersion:R.rulesVersion};run('INSERT INTO flea_sales VALUES(?,?,?,?,?,?,?,?,?)',purchase.saleId,listing.listing_id,account,stall.owner,body.quantity,listing.unit_price,totalPrice,time,JSON.stringify(purchase));persist(seller);extra={purchase,notifyAccounts:[account,stall.owner],message:'购买成功，真实物品已放入你的库存'};
  }
  bumpVersion(server,body.zone,before);persist(profile);const result=response(profile,body.zone,extra);run('INSERT INTO flea_actions VALUES(?,?,?,?,?)',account,body.requestId,fingerprint,JSON.stringify(result),time);return result;
 });}
 return {fleaCatalog,getFlea,getFleaDirectory,getFleaGrid,fleaAction,isFleaReserved,isFleaPropListed,homeMarket:{view:marketForHome,list:listFromHome}};
}
