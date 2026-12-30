import {randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {GARAGE_SPRAY_PAINTS,garageBuildingLevel} from './garage-catalog.mjs';
import {advancePaint} from './garage-spray.mjs';

// 5068 108925 (2012-08-03): ten single-use colours at 39 each. The names,
// tenth swatch, garage-level comparison, probabilities and ties are local.
// This rack does not extend the free spray list or grant a permanent PK paint.
const paints=[...GARAGE_SPRAY_PAINTS,{id:'cocoa',name:'可可棕',races:null}];
const rule={price:39,currency:'crystals',base:25,higher:50};
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const color=kind=>paints.find(p=>p.id===kind);
const actions={
 gunOpen:[],gunCheck:['requestId'],gunClose:['requestId'],
 gunBuy:['requestId','confirmed','kind','currency','price','balance','walletRevision'],
 gunUse:['requestId','confirmed','kind','unitId','instanceId','carId','number','previousPaintId','version']
};
const fail=(status,code,message)=>{throw new ApiError(status,'GARAGE_GUN_'+code,message);};
const fields=()=>fail(400,'FIELDS','请核对喷枪、车辆及确认单。');
const natural=value=>Number.isSafeInteger(value)&&value>=0;
function validate(body){
 const keys=['action','server','owner',...actions[body.action]];
 if(Object.keys(body).length!==keys.length||!keys.every(k=>Object.hasOwn(body,k))||
    !Number.isSafeInteger(body.server)||body.server<1||typeof body.owner!=='string'||
    body.action!=='gunOpen'&&!uuid(body.requestId))fields();
 if(body.action==='gunBuy'&&(body.confirmed!==true||!color(body.kind)||body.price!==rule.price||
    body.currency!==rule.currency||!natural(body.balance)||!natural(body.walletRevision)))fields();
 if(body.action==='gunUse'&&(body.confirmed!==true||!uuid(body.unitId)||!natural(body.version)||
    !natural(body.number)||body.number<1||typeof body.instanceId!=='string'||!body.instanceId||
    typeof body.carId!=='string'||!body.carId||(body.kind!=='wild'&&!color(body.kind))||
    body.previousPaintId!==''&&!color(body.previousPaintId)))fields();
}

// The enclosing garage action and the friend PK completion each own one
// transaction. Inventory and receipts are private to the account, never
// exported on garage visits or appended to old car/workshop fingerprints.
export function createGarageGuns({db,read,write,readWallet,pay,now,requireIdle,
 supports,countGarageRaces,isDeploymentDraining,drawGarageGun=randomInt}){
 db.exec(`CREATE TABLE IF NOT EXISTS garage_gun_units(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   unit_id TEXT PRIMARY KEY,kind TEXT NOT NULL,origin TEXT NOT NULL,used_request TEXT,
   UNIQUE(account,origin), UNIQUE(account,used_request)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS garage_unused_guns ON garage_gun_units(account,kind) WHERE used_request IS NULL;
 CREATE TABLE IF NOT EXISTS garage_gun_orders(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,action TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
   PRIMARY KEY(account,request_id)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS garage_last_gun_order ON garage_gun_orders(account,action);`);
 const add=db.prepare('INSERT INTO garage_gun_units(account,unit_id,kind,origin) VALUES(?,?,?,?)');
 const stock=db.prepare(`SELECT kind,count(*) quantity,min(rowid) first_row FROM garage_gun_units
     WHERE account=? AND used_request IS NULL GROUP BY kind`);
 const head=db.prepare('SELECT unit_id FROM garage_gun_units WHERE rowid=? AND account=?');
 const spend=db.prepare('UPDATE garage_gun_units SET used_request=? WHERE account=? AND unit_id=? AND kind=? AND used_request IS NULL');
 const prior=db.prepare('SELECT detail FROM garage_gun_orders WHERE account=? AND request_id=?');
 const last=db.prepare('SELECT detail FROM garage_gun_orders WHERE account=? AND action=? ORDER BY rowid DESC LIMIT 1');
 const save=db.prepare('INSERT INTO garage_gun_orders(account,request_id,action,detail) VALUES(?,?,?,?)');
 const decode=row=>row?JSON.parse(row.detail):null;
 function draw(limit){
  const n=drawGarageGun(limit);
  if(!natural(n)||n>=limit)throw new Error('invalid garage gun draw');
  return n;
 }
 function finishPk({account,opponent,id}){
  const level=garageBuildingLevel(read(account)),otherLevel=garageBuildingLevel(read(opponent));
  const chance=otherLevel>level?rule.higher:rule.base;
  const won=draw(100)<chance;
  if(won)add.run(account,randomUUID(),'wild',id);
  return {level,otherLevel,chance,won};
 }
 function purchase(account,data,b){
  if(!data.cars.some(supports))fail(409,'CAR','请先领取一辆能装饰的赛车。');
  const wallet=readWallet(account);
  if(wallet.revision!==b.walletRevision||wallet.balance!==b.balance)
   fail(409,'WALLET','盒晶余额已变化，请重新核价。');
  const unitId=randomUUID(),itemId='garage-gun:'+b.kind;
  const item={id:itemId,name:color(b.kind).name+'喷枪',price:rule.price,currency:rule.currency,
   shopChannel:'garage-spray-market',purchasable:true};
  let granted=false;
  const paid=pay(account,{itemId,price:b.price,currency:b.currency,requestId:b.requestId},{
   resolveItem:key=>key===itemId?item:null,
   grantItem(_profile,_item,id){add.run(account,unitId,b.kind,'buy:'+id);granted=true;}
  });
  if(!granted||paid.replayed)fail(409,'CONFLICT','请核对原始喷枪订单。');
  const {id:paymentId,balanceAfter,walletRevision:revisionAfter}=paid.receipt;
  return {unitId,paymentId,balanceAfter,revisionAfter};
 }
 function apply(account,data,b){
  const car=data.cars[b.number-1];
  if(!car||car.instanceId!==b.instanceId||car.id!==b.carId||!supports(car)||
     data.cars.filter(c=>c.instanceId===b.instanceId).length!==1||
     (car.paintId??'')!==b.previousPaintId)
    fail(409,'CAR','车辆或涂装已变化，请重新选车。');
  if(b.kind===b.previousPaintId)fail(409,'SAME','已经是这种颜色，不用消耗喷枪。');
  requireIdle(data,account);
  advancePaint(data,b.instanceId,b.version);
  if(spend.run(b.requestId,account,b.unitId,b.kind).changes!==1)
   fail(409,'EMPTY','这把喷枪已不在仓库，请重新查看。');
  // Draw exactly once, even if this lands on the current colour.
  const paintId=b.kind==='wild'?paints[draw(paints.length)].id:b.kind;
  car.paintId=paintId;
  data.version=2;
  write(account,data);
  return {carName:car.name,paintId,versionAfter:b.version+1};
 }
 function handle(profile,data,b,here){
  validate(b);
  const {account,server}=profile;
  if(!here||b.owner!==account)fail(409,'ROOM','请回到自己的车库，等场景同步。');
  const saved=b.action==='gunOpen'?null:decode(prior.get(account,b.requestId));
  const writeOrder=b.action==='gunBuy'||b.action==='gunUse';
  if(saved&&writeOrder&&Object.keys(b).some(key=>b[key]!==saved[key]))
   fail(409,'CONFLICT','原单已处理，不能更换车辆、颜色或用途。');
  if(server!==b.server&&!(saved&&writeOrder))
   fail(409,'SERVER','站台已变化，请重新查看车库。');
  let receipt=saved;
  // gunCheck is strictly read-only. Explicitly closing a missing order
  // reserves its key so an older in-flight request cannot debit later.
  if(!saved&&(writeOrder||b.action==='gunClose')){
   if(isDeploymentDraining?.())fail(503,'PAUSED','正在更新，请稍后再查仓库。');
   const result=b.action==='gunBuy'?purchase(account,data,b):b.action==='gunUse'?apply(account,data,b):{};
   receipt={...b,...result,at:now()};
   save.run(account,b.requestId,b.action,JSON.stringify(receipt));
  }
  const inventory=stock.all(account).map(row=>({kind:row.kind,quantity:row.quantity,unitId:head.get(row.first_row,account).unit_id}));
  const cars=data.cars.flatMap((car,i)=>supports(car)?[i+1]:[]);
  return {guns:{owner:account,server,rule,paints,cars,inventory,races:countGarageRaces(account),
    lastBuy:decode(last.get(account,'gunBuy')),lastUse:decode(last.get(account,'gunUse'))},
    boxCrystals:readWallet(account),gunReceipt:receipt,replayed:!!saved};
 }
 return {handle,finishPk,actions};
}
