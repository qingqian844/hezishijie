import {ApiError} from './auth.mjs';
import {garageBuildingLevel} from './garage-catalog.mjs';

// June guides: two initial spaces, six in all, green/red cards at 20/30.
// Assigning them to 5/6 and unlocking 3/4 at 6/12 is local. The collection
// is deliberately separate from this display. No vehicle is discarded.
const levels=[1,1,6,12,20,30];
const cards={5:'green',6:'red'};
const fail=(code,message,status=409)=>{throw new ApiError(status,'GARAGE_PARK_'+code,message);};
const slotOne=data=>data.selectedCarId??data.cars[0]?.instanceId??'';
function next(data){
 const version=(data.parking?.version??0)+1;
 if(!Number.isSafeInteger(version)||version<=0)fail('VERSION','车位记录需要重新核对。');
 data.parking={version,occupants:{...data.parking?.occupants}};
 return data.parking;
}
export function parkingView(data,guest=false){
 const owned=new Set(data.cars.map(c=>c.instanceId)),level=garageBuildingLevel(data);
 const seen=new Set(),spaces=levels.map((min,i)=>{
  const id=i+1,card=cards[id],open=level>=min&&(!card||!!data.parkingCards?.[card]);
  const instanceId=i?data.parking?.occupants?.[id]||'':slotOne(data);
  if(instanceId){
   if(!open||seen.has(instanceId)||!owned.has(instanceId))fail('DATA','请重新核对车位上的赛车。');
   seen.add(instanceId);
  }
  return {id,level:min,open,instanceId,...(card&&{card})};
 });
 return {spaces,...(!guest&&{version:data.parking?.version??0})};
}
export function selectGarageCar(data,id){
 const before=slotOne(data);
 if(id!==before&&data.parking){
  const parked=next(data).occupants;
  const slot=Object.keys(parked).find(key=>parked[key]===id);
  if(slot)parked[slot]=before;
 }
 data.selectedCarId=id;
}
export function arrangeGarageCar(data,body,idle){
 const {version,space,instanceId,previousId,requestId}=body;
 if(!Number.isSafeInteger(version)||version<0||!Number.isSafeInteger(space)||space<2||space>levels.length||
    typeof instanceId!=='string'||typeof previousId!=='string'||typeof requestId!=='string'||
    !/^[a-zA-Z0-9_-]{12,80}$/.test(requestId))fail('ORDER','请选择车位和自己的赛车。',400);
 const {spaces,version:current}=parkingView(data),slot=spaces[space-1],last=data.parking?.last;
 if(last&&last.requestId===requestId){
  if(current!==version+1||space!==last.space||instanceId!==last.instanceId||previousId!==last.previousId)
   fail('CONFLICT','本次调整与上次不一致，请重读车位。');
  return {replayed:true,parked:last};
 }
 if(version!==current||slot.instanceId!==previousId)fail('CHANGED','车位已变化，请重读后选择。');
 if(!slot.open)fail('LOCKED','这个车位还未开放。');
 if(!data.cars.length||instanceId&&!data.cars.some(row=>row.instanceId===instanceId))fail('CAR','请选择自己的赛车。');
 if(instanceId===slotOne(data))fail('PRIMARY','一号车位留给当前赛车，请先在详情页换车。');
 if(instanceId===previousId)fail('SAME','这个车位没有变化。');
 idle();
 const prior=instanceId?spaces.find(row=>row.instanceId===instanceId)?.id:undefined;
 const parking=next(data);
 if(prior)parking.occupants[prior]=previousId;
 parking.occupants[space]=instanceId;
 parking.last={requestId,space,instanceId,previousId,version:parking.version,...(prior&&{prior})};
 return {replayed:false,parked:parking.last,message:instanceId?'已停到 '+space+' 号车位。':'已将小车收回车库。'};
}
