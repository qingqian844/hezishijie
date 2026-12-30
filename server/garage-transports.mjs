import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {garageBuildingLevel} from './garage-catalog.mjs';
import {FRIEND_CHARMS} from './garage-charms.mjs';
import {hasDrivingLicense,hasMiddleLicense,MIDDLE_CARS,vehicleRow} from './transport-rules.mjs';

// 7k7k 570183 documents the model, the two workshop resources, an item
// from challenging a friend and the separate backpack step. The price,
// costs, level and use of a free reusable charm are local choices.
// 7k7k 570587 lists the five racers and the exact crown needed to
// make the road vehicle. itemList.xml 529–533 records the currency
// types but only placeholder amounts. All prices and counts are local.
const tricks=['很像驶','真像驶','就是驶','一坨驶','驶坨坨'].map((name,i)=>({
 id:String(41000056+i),name,series:'搞怪系列',resource:'trickCar'+(56+i),sourcePriceType:i===0?2:1
}));
const racers=[{id:'41000055',name:'玲珑蛇',series:'生肖系列',resource:'snakeCar',sourcePriceType:1},...tricks];
const level=2;
const plans=[
 {carId:'41000055',vehicleId:'40030',energy:500,wrenches:30,level,charms:FRIEND_CHARMS},
 {carId:'41000056',vehicleId:'40031',energy:500,wrenches:30,level,charms:FRIEND_CHARMS.filter(c=>c.id==='42000031')}
];
export const TRANSPORT_OFFERS=Object.freeze(racers.map(model=>Object.freeze({
 ...model,image:'/legacy/UI/garage/transport/'+model.id+'-v1.svg',
 ...(model.sourcePriceType===2?{currency:'energy',price:1000}:{currency:'crystals',price:1}),
 amount:1,level,purchasable:true,originalPrice:null,priceProvenance:'local-vehicle-v1'
})));
export const transportOffer=id=>TRANSPORT_OFFERS.find(o=>o.id===id);
export const needsTransportCar=(profile,id)=>plans.some(p=>p.carId===id&&!vehicleRow(profile,p.vehicleId));
export const transportOrder=b=>b.action==='makeTransport'||b.action==='checkTransport'||
 b.action==='buyShowcase'&&!!transportOffer(b.offerId);

const fail=(code,message,status=409)=>{throw new ApiError(status,'GARAGE_TRANSPORT_'+code,message);};
export function checkTransportFields(b){
 const plan=plans.find(p=>p.carId===b.carId);
 if(typeof b.owner!=='string'||!/^[1-9]\d{6}$/.test(b.owner)||!Number.isSafeInteger(b.server)||b.server<1||
    b.action!=='checkTransport'&&b.confirmed!==true)
  fail('FIELDS','请核对本人、站台和确认信息。',400);
 if(b.action==='makeTransport'&&(!plan||b.vehicleId!==plan.vehicleId||
    b.energy!==plan.energy||b.wrenches!==plan.wrenches||!plan.charms.some(c=>c.id===b.charmId)||
    typeof b.ticket!=='string'||!/^[a-f0-9]{32}$/.test(b.ticket)||
    typeof b.instanceId!=='string'||!b.instanceId||b.instanceId.length>160))
  fail('FIELDS','请重新选择赛车、交通工具和好友挑战车饰。',400);
}

// A lost reply can be checked from another station. Never return the
// complete older snapshot, and never dispatch a new purchase on a check.
export function transportReplay(saved){
 const result=saved&&JSON.parse(saved.result);
 const {purchase=null,transportReceipt=null}=result??{};
 if(result&&!transportReceipt&&!transportOffer(purchase?.offerId))
  fail('ORDER','这张回单属于另一项操作。');
 return {replayed:true,purchase,transportReceipt};
}

export function createGarageTransports({db,garage,uuid}){
 db.exec('CREATE TABLE IF NOT EXISTS garage_transport_makes('+
  'account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,vehicle_id TEXT NOT NULL,'+
  'receipt_id TEXT NOT NULL UNIQUE,request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),'+
  'PRIMARY KEY(account,vehicle_id),UNIQUE(account,request_id)) STRICT;');
 const previous=db.prepare('SELECT detail FROM garage_transport_makes WHERE account=? AND vehicle_id=?');
 const insert=db.prepare('INSERT INTO garage_transport_makes VALUES(?,?,?,?,?)');
 db.exec('CREATE INDEX IF NOT EXISTS garage_purchased_models ON garage_market_purchases(account,offer_id)');
 const ids=TRANSPORT_OFFERS.map(o=>o.id);
 const purchase=db.prepare('SELECT detail FROM garage_market_purchases WHERE account=? AND quantity=1 AND offer_id IN ('+
  ids.map(()=>'?').join(',')+')');
 const retirements=db.prepare('SELECT model FROM garage_retirements WHERE account=? AND limited=1');
 function read(profile,data,version){
  const {account,server}=profile,basic=hasDrivingLicense(profile),middle=hasMiddleLicense(profile);
  const count=profile.inventory.transports.length;
  const collection=garage.friendCharmCase(account).owned;
  const sold=purchase.all(account,...ids).map(row=>JSON.parse(row.detail));
  const retiredIds=new Set(retirements.all(account).map(row=>row.model));
  const models=TRANSPORT_OFFERS.map(({id:carId,resource,level})=>{
   const sale=sold.find(r=>r.offerId===carId&&r.account===account&&r.resource===resource);
   const car=sale&&data[resource]===1&&
    data.cars.find(c=>c.id===carId&&c.instanceId===sale.instanceId&&c.receivedAt===sale.createdAt);
   return {carId,level,instanceId:car?.instanceId??null,retired:retiredIds.has(carId)};
  });
  const recipes=plans.map(({carId,vehicleId,level,energy,wrenches,charms:pool})=>{
   const {name}=MIDDLE_CARS.find(c=>c.id===vehicleId),owned=!!vehicleRow(profile,vehicleId);
   const {instanceId,retired}=models.find(m=>m.carId===carId);
   const charms=pool.map(({id,name})=>{
    const owned=collection.includes(id),idle=owned&&!data.cars.some(c=>c.charmId===id);
    return {id,name,owned,idle};
   });
   const row=previous.get(account,vehicleId);
   const recipe={carId,vehicleId,name,level,energy,wrenches,instanceId,owned,retired,charms,last:row?JSON.parse(row.detail):null};
   // Garage operations can change the inputs outside workshop.version.
   const ticket=createHash('sha256').update(JSON.stringify([account,server,version,basic,middle,
    count,data.energy,data.wrenches,garageBuildingLevel(data),recipe])).digest('hex').slice(0,32);
   return {...recipe,ticket};
  });
  return {account,server,basic,middle,pkBusy:garage.isGaragePkBusy(account),bagFull:count>=10000,models,recipes};
 }
 function make(profile,data,body,time,resource){
  const {account,server}=profile;
  const {requestId,expectedVersion,carId,instanceId,vehicleId,charmId}=body;
  if(!garage.claimed(account))fail('STARTER','请先领取赛车装备。');
  garage.requireIdle(data,account);
  const state=read(profile,data,expectedVersion);
  const p=state.recipes.find(r=>r.carId===carId);
  if(p.owned||p.last)fail('OWNED','已有这辆交通工具，请打开背包查看。');
  if(garageBuildingLevel(data)<p.level||p.retired||p.instanceId!==instanceId)
   fail('CAR','请核对车库等级和本人在车车商城购买的赛车。');
  if(!state.basic||!state.middle)fail('LICENSE','请先到赛车场取得初级驾驶证和中级驾照。',403);
  if(state.bagFull)fail('FULL','交通工具栏已满。');
  const charm=p.charms.find(c=>c.id===charmId);
  if(!charm?.idle)fail('CHARM','请先挑战好友取得车饰，或在小车装饰中将它卸下。');
  if(data.energy<p.energy||data.wrenches<p.wrenches)fail('COST','能量或扳手不足。');
  if(p.ticket!==body.ticket)fail('CHANGED','材料或车辆有变化，请重新核对。');
  const {name,energy,wrenches}=p,energyBefore=data.energy,wrenchesBefore=data.wrenches;
  resource(data,'energy',-energy);
  resource(data,'wrenches',-wrenches);
  profile.inventory.transports.push([vehicleId,name,0,'Infinity']);
  const receipt={action:'makeTransport',account,server,requestId,receiptId:uuid(),version:expectedVersion+1,
   carId,instanceId,vehicleId,name,charmId,charmName:charm.name,energy,wrenches,energyBefore,
   energyAfter:data.energy,wrenchesBefore,wrenchesAfter:data.wrenches,createdAt:time};
  insert.run(account,vehicleId,receipt.receiptId,requestId,JSON.stringify(receipt));
  return receipt;
 }
 return {read,make};
}
