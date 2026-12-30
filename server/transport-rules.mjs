import {CATALOG} from './catalog.mjs';

export const WALK_SPEED=100;
// Original config.xml cars/1257–1290. CarManager._setSpeed assigns these
// absolute pixels/second; AvatarManager divides distance by avatar.speed.
// The modern walking controller retains its established 100 pixels/second.
const SOURCE_SPEED=Object.freeze({'40000':100,'40001':120,'40002':150,'40004':150,'40005':160,'40006':170,'40007':160,'40008':100,'40009':160,'40028':160,'40029':160,'40034':160});
// The track display is separate from the two recorded mall pages. Do not
// map legacy costume "shituotuo" to a new paid transport or change old rows.
export const MIDDLE_CARS=Object.freeze(['灵蛇之珠车','驶坨坨','鸵鸟车','蜗牛飞车'].map((name,i)=>
  Object.freeze({id:String(40030+i),name,price:100000,speed:160})));
export const isMiddleCar=id=>MIDDLE_CARS.some(c=>c.id===String(id));
export const hasMiddleLicense=p=>p?.inventory?.items?.some(row=>Array.isArray(row)&&String(row[1])==='12072')===true;
const transportCatalog=new Map();
for(const item of CATALOG)for(const id of [item.id,...(item.aliases||[])])transportCatalog.set(id,item);

export function transportRule(id,profile){
  id=String(id||'default');
  const middle=MIDDLE_CARS.find(c=>c.id===id);
  if(middle)return {id,requiresDrivingLicense:true,middle:true,movementSpeed:middle.speed};
  const item=transportCatalog.get(id);
  // Source hats take precedence over historical inventory placement. In
  // particular 10119/airballon is a hat, despite its floating appearance.
  if(item&&item.type!==2)return null;
  // 交接表 10036 是知道达人帽。帽栏已有本体时，旧交通栏的同号行不能让它误走驾照检查。
  if(id==='10036'&&profile?.inventory?.caps?.some(row=>Array.isArray(row)&&(row[0]===id||row[0]===10036)))return null;
  if(id==='default')return null;
  if(!item&&!profile?.inventory?.transports?.some(row=>Array.isArray(row)&&String(row[0])===id))return null;
  const canonical=item?.id||id,sourceId=item?.sourceId||canonical;
  return {id:canonical,requiresDrivingLicense:true,movementSpeed:SOURCE_SPEED[sourceId]??WALK_SPEED};
}

export function hasDrivingLicense(profile){
  // Each inventory row is one owned item, not a client supplied quantity.
  // This is the exact ID and row shape written by claimReward().
  return profile?.inventory?.items?.some(row=>Array.isArray(row)&&row[1]==='drivingLicense')===true;
}

const canDrive=(p,id)=>hasDrivingLicense(p)&&(!isMiddleCar(id)||hasMiddleLicense(p)&&!!vehicleRow(p,id));
export function effectiveHat(profile){
  const id=String(profile?.outfit?.hat||profile?.hat||'default');
  if(!transportRule(id,profile))return id;
  const owned=['caps','transports'].some(category=>profile?.inventory?.[category]?.some(row=>Array.isArray(row)&&row[0]===id));
  // Match the existing PATCH ownership contract without renaming old alias
  // rows or allowing a stale equipment field to replace a missing vehicle.
  return canDrive(profile,id)&&owned&&remainingPower(vehicleRow(profile,id))>0?id:'default';
}

// This list only covers permanent legacy aliases and scratch-card mounts.
// The common profile reader already strips expired rental rows.
export const phantomIds=Object.freeze(['10181','10111','meiying_b']);
export function wornPhantom(profile){
  const id=profile?.outfit?.hat;
  if(id==='10273')return profile.inventory?.caps?.some(row=>row[0]===id&&row[4]==='envoy-purple-v1')===true;
  if(id==='10190')return profile.inventory?.caps?.some(row=>row[0]===id&&row[4]==='envoy-whistle-v1')===true;
  return phantomIds.includes(id)&&profile.inventory?.caps?.some(row=>row[0]===id)===true;
}

export function movementSpeed(profile){
  if(wornPhantom(profile))return WALK_SPEED+160;
  return transportRule(effectiveHat(profile),profile)?.movementSpeed??WALK_SPEED;
}

export function presentTransportProfile(profile){
  if(!profile)return profile;
  const hat=effectiveHat(profile);
  if(hat!==String(profile.outfit?.hat||profile.hat||'default')){
    profile.outfit={...profile.outfit,hat};
    if(Object.hasOwn(profile,'hat'))profile.hat=hat;
  }
  profile.movementSpeed=movementSpeed(profile);
  return profile;
}

export function transportCatalogItem(item){
  const rule=transportRule(item.id);
  return rule?{...item,requiresDrivingLicense:true,movementSpeed:rule.movementSpeed}:item;
}

// OilManager.as ticks every 600000 ms and consumes 5. One card is 10 h
// per the driving exam. Partial intervals travel with the vehicle in escrow.
export const BATTERY=Object.freeze({tick:600000,step:5,card:36000000,capacity:72000000});
const stamp='car-power-v1:';
export function remainingPower(row){
  const value=row?.at(-1);
  if(typeof value!=='string'||!value.startsWith(stamp))return BATTERY.card;
  const ms=Number(value.slice(stamp.length));
  return Number.isSafeInteger(ms)&&ms>=0&&ms<=BATTERY.capacity?ms:0;
}
export function setPower(row,ms){
  if(!Number.isSafeInteger(ms)||ms<0||ms>BATTERY.capacity)throw new RangeError('invalid vehicle energy');
  if(typeof row.at(-1)==='string'&&row.at(-1).startsWith(stamp))row.pop();
  row.push(stamp+ms);
}
export function vehicleRow(p,id){
  return p?.inventory?.transports?.find(row=>Array.isArray(row)&&String(row[0])===id);
}
export function poweredVehicle(p){
  const id=String(p?.outfit?.hat||p?.hat||'default');
  return id!=='default'&&vehicleRow(p,id)&&transportRule(id,p)&&canDrive(p,id)?id:'';
}

// Cosmetics belong to the individual car (including during escrow), not
// to the driver. The optional power stamp must always remain the tail.
const paintStamp='car-paint-v1:';
const colours=new Set(['factory','amber','mint','aqua','berry','violet','steel']);
export const validPaint=value=>colours.has(value);
const paintIndex=row=>row.findIndex((v,i)=>i>=2&&typeof v==='string'&&v.startsWith(paintStamp));
export function vehiclePaint(row){
  const i=Array.isArray(row)?paintIndex(row):-1;
  const key=i>=0&&row[i].slice(paintStamp.length);
  return validPaint(key)?key:'factory';
}
export function setVehiclePaint(row,key){
  if(!validPaint(key))throw new RangeError('invalid vehicle colour');
  const i=paintIndex(row);
  if(i>=0)row.splice(i,1);
  if(key==='factory')return;
  const hasPower=typeof row.at(-1)==='string'&&row.at(-1).startsWith(stamp);
  row.splice(row.length-(hasPower?1:0),0,paintStamp+key);
}
export function wornPaint(p,id){
  const row=vehicleRow(p,id);
  return row&&transportRule(id)?vehiclePaint(row):'factory';
}

// Only a shared colour key is public, never the vehicle row or battery.
export function publicOutfit(p,hat=effectiveHat(p)){
  const paint=wornPaint(p,hat);
  return paint==='factory'?{hat}:{hat,paint};
}
