// Original market receipts are immutable. A later snapshot may have a new
// balance, a different station, a repainted car, or no such car at all.
const colors=['gray','sun','leaf','orange','rose','mint','ocean','berry','grape','cocoa'];
const validId=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const positive=n=>natural(n)&&n>0;
const text=v=>typeof v==='string'&&!!v.trim()&&v.length<=160&&!/[\x00-\x1f\x7f]/.test(v);
const paint=id=>id===''||colors.includes(id);
const kind=id=>id==='wild'||colors.includes(id);
const requestKeys=['action','owner','server','confirmed','requestId','kind'];
function base(b,owner){
 return b?.owner===owner&&positive(b?.server)&&validId(b?.requestId);
}
function order(b,owner){
 if(!base(b,owner)||b.confirmed!==true)return false;
 if(b.action==='gunBuy')return colors.includes(b.kind)&&b.price===39&&b.currency==='crystals'&&natural(b.balance)&&natural(b.walletRevision);
 return b.action==='gunUse'&&kind(b.kind)&&validId(b.unitId)&&text(b.instanceId)&&text(b.carId)&&
  positive(b.number)&&paint(b.previousPaintId)&&b.kind!==b.previousPaintId&&natural(b.version);
}
export function fromStorage(raw,owner){
 try{
  const b=JSON.parse(raw);
  if(!order(b,owner))return null;
  const fields=requestKeys.concat(b.action==='gunBuy'?['price','currency','balance','walletRevision']:
   ['number','unitId','instanceId','carId','version','previousPaintId']);
  return Object.keys(b).length===fields.length&&fields.every(k=>Object.hasOwn(b,k))?b:null;
 }catch{return null;}
}
function validReceipt(row,owner,action){
 if(!row||row.action!==action||!natural(row.at)||!base(row,owner))return false;
 if(action==='gunClose')return true;
 if(!order(row,owner))return false;
 return action==='gunBuy'?validId(row.unitId)&&validId(row.paymentId)&&row.balance>=39&&
   row.balanceAfter===row.balance-39&&row.revisionAfter===row.walletRevision+1:
   text(row.carName)&&colors.includes(row.paintId)&&(row.kind==='wild'||row.kind===row.paintId)&&row.versionAfter===row.version+1;
}
const unique=rows=>new Set(rows).size===rows.length;
const matches=(item,b)=>Object.keys(b).every(key=>item[key]===b[key]);
function validCar(row){
 return row&&text(row.id)&&text(row.instanceId)&&text(row.name)&&paint(row.paintId??'')&&natural(row.paintVersion??0)&&
   typeof row.image==='string'&&/^\/legacy\/UI\/garage\/(?:native-reference\/apple-car-v1\.png|(?:classic|transport|icecream|snow)\/(?:41000\d{3}|local-cake)-v1\.svg)$/.test(row.image);
}
export function validReply(result,{owner,server,action,pending}){
 const {guns:g,boxCrystals:wallet,garage,profile:p,gunReceipt:r}=result||{};
 if(!g||g.owner!==owner||g.server!==server||g.rule?.price!==39||g.rule.currency!=='crystals'||
   g.rule.base!==25||g.rule.higher!==50||!natural(g.races)||!natural(wallet?.balance)||!natural(wallet.revision)||
   p?.account!==owner||p.server!==server||p.scene!=='garage'||p.visitOwner!==owner||p.visitTeamId!=null||
   garage?.owner?.account!==owner||garage.readOnly!==false||result.readOnly!==false||g.races!==garage.completedFriendRaces||
   !Array.isArray(g.paints)||g.paints.length!==10||!g.paints.every((sw,i)=>sw?.id===colors[i]&&text(sw.name)&&
     sw.races===(i===9?null:Math.max(0,i-5)))||
   !Array.isArray(garage.cars)||!Array.isArray(g.cars)||!unique(g.cars)||
   !g.cars.every(n=>positive(n)&&validCar(garage.cars[n-1]))||!unique(g.cars.map(n=>garage.cars[n-1].instanceId))||
   !Array.isArray(g.inventory)||!g.inventory.every(u=>kind(u?.kind)&&validId(u.unitId)&&positive(u.quantity))||
   !unique(g.inventory.map(u=>u.unitId))||!unique(g.inventory.map(u=>u.kind))||
   g.lastBuy!==null&&!validReceipt(g.lastBuy,owner,'gunBuy')||
   g.lastUse!==null&&!validReceipt(g.lastUse,owner,'gunUse'))return false;
 if(action==='gunOpen')return r===null&&!pending;
 if(!pending||!order(pending,owner))return false;
 if(action==='gunCheck'&&r===null)return true;
 if(!r||r.requestId!==pending.requestId)return false;
 if(r.action==='gunClose')return ['gunCheck','gunClose'].includes(action)&&validReceipt(r,owner,'gunClose');
 if(!validReceipt(r,owner,pending.action)||!matches(r,pending))return false;
 const latest=r.action==='gunBuy'?g.lastBuy:g.lastUse;
 const fresh=action===pending.action&&result.replayed===false;
 if(!latest||fresh&&latest.requestId!==r.requestId||
    latest.requestId===r.requestId&&(!matches(latest,r)||!matches(r,latest)))return false;
 if(r.action==='gunBuy'){
  const stocked=g.inventory.find(row=>row.kind===r.kind);
  // A newly accepted order and its stock increment are one transaction.
  // With two or more of a colour, the next usable gun can be an older one.
  if(fresh&&(!stocked||stocked.quantity===1&&stocked.unitId!==r.unitId||
     wallet.revision!==r.revisionAfter||wallet.balance!==r.balanceAfter))return false;
  if(wallet.revision<r.revisionAfter||wallet.revision===r.revisionAfter&&wallet.balance!==r.balanceAfter)return false;
 }else{
  const car=garage.cars.find(c=>c.instanceId===r.instanceId);
  if(fresh&&(!car||garage.cars[r.number-1]!==car||car.id!==r.carId||car.paintVersion!==r.versionAfter))return false;
  if(g.inventory.some(row=>row.unitId===r.unitId)||car&&((car.paintVersion??0)<r.versionAfter||
    car.paintVersion===r.versionAfter&&car.paintId!==r.paintId))return false;
 }
 return true;
}
