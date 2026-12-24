import {ApiError} from './auth.mjs';
import {garageBuildingLevel,GARAGE_RULES as R} from './garage-catalog.mjs';

// June guides: two initial spaces, six in all, green/red cards at 20/30.
// Assigning them to 5/6 and unlocking 3/4 at 6/12 is local. The collection
// is separate from this display. Moving a car never discards it.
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
 if(id===data.newOutput)delete data.newOutput;
 data.selectedCarId=id;
}
// Only called after the owner's explicit retirement confirmation. Even
// removing a stored vehicle invalidates choices made in the old album.
export function releaseGarageCar(data,space,nextId){
 const {occupants}=next(data);
 if(space>1)delete occupants[space];
 if(space===1){
  for(const key of Object.keys(occupants))if(occupants[key]===nextId)delete occupants[key];
 }
 if(nextId===data.newOutput)delete data.newOutput;
 data.selectedCarId=nextId;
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
 if(instanceId===data.newOutput)delete data.newOutput;
 parking.occupants[space]=instanceId;
 parking.last={requestId,space,instanceId,previousId,version:parking.version,...(prior&&{prior})};
 return {replayed:false,parked:parking.last,message:instanceId?'已停到 '+space+' 号车位。':'已将小车收回车库。'};
}

// Historical level gates only. Price and automatic use are local; a card
// unlocks its own space once without changing the cars already on display.
export const PARKING_CARDS=Object.freeze([5,6].map(space=>{
 const card=cards[space];
 return Object.freeze({id:'parking-'+card,name:space===5?'绿色车位卡':'红色车位卡',space,card,
  level:levels[space-1],price:space===5?2000:3000,currency:'energy',amount:1,resource:'space-'+space,
  priceProvenance:'local-parking-v1',originalPrice:null});
}));
export const parkingOffer=id=>PARKING_CARDS.find(row=>row.id===id);
export function buyParkingCard({profile,body,data,time,receiptId,rulesVersion,offer=parkingOffer(body.offerId)}){
 const before=parkingView(data);
 if(!offer?.card||body.price!==offer.price||body.currency!==offer.currency)fail('PRICE','请核对车位卡的能量价格。');
 if(garageBuildingLevel(data)<offer.level)fail('LEVEL','需要车库达到 '+offer.level+' 级。');
 if(data.parkingCards?.[offer.card])fail('OWNED','这个车位已开放，请回去停车。');
 if(body.parkingVersion!==before.version||body.expectedEnergy!==data.energy)
  fail('QUOTE','车位或能量已有变化，请重读市场。');
 if(data.energy<offer.price)fail('ENERGY','赛车能量不足，请先收取设备产出。');
 const energyBefore=data.energy;
 data.energy-=offer.price;
 (data.parkingCards??={})[offer.card]={receiptId,openedAt:time};
 const version=next(data).version;
 return {receiptId,account:profile.account,requestId:body.requestId,marketReceiptId:body.marketReceiptId,
  offerId:offer.id,quantity:1,currency:offer.currency,unitPrice:offer.price,totalPrice:offer.price,
  energyBefore,energyAfter:data.energy,resource:offer.resource,unitAmount:1,amount:1,resourceBefore:0,resourceAfter:1,
  parkingVersion:version,card:offer.card,space:offer.space,createdAt:time,rulesVersion,
  priceProvenance:offer.priceProvenance,missionMode:'purchase',reward:null};
}
export function validParkingPayment(data,detail,offer){
 const card=data.parkingCards?.[offer.card];
 return detail.currency==='energy'&&detail.quantity===1&&detail.resourceBefore===0&&detail.resourceAfter===1&&
  detail.card===offer.card&&detail.space===offer.space&&Number.isSafeInteger(detail.energyBefore)&&
  detail.energyBefore>=offer.price&&detail.energyBefore<=R.maxResource&&detail.energyAfter===detail.energyBefore-offer.price&&
  data.energy===detail.energyAfter&&data.parking?.version===detail.parkingVersion&&card?.receiptId===detail.receiptId&&
  card.openedAt===detail.createdAt&&parkingView(data).spaces[offer.space-1].open;
}
