import {ApiError} from './auth.mjs';

// January 5, 2013 (news 112), reporter Momo (116), itemList 41000041..45.
// Only the entry model is for sale here. The source price is a placeholder.
export const SNOW_MODELS=Object.freeze(['雪小鸭','小白熊','雪橇车','高级雪橇车','豪华麋鹿雪橇车'].map((name,tier)=>{
 const id=String(41000041+tier);
 return Object.freeze({id,name,tier,series:'冰雪系列',image:'/legacy/UI/garage/snow/'+id+'-v1.svg'});
}));
export const snowModel=id=>SNOW_MODELS.find(c=>c.id===id);
export const SNOW_ENTRY=Object.freeze({...SNOW_MODELS[0],currency:'energy',price:1000,originalPrice:null,
 priceProvenance:'local-snow-v1',limit:1,amount:1,resource:'snowCar'});
const fail=(status,code,message)=>{throw new ApiError(status,'GARAGE_SNOW_'+code,message);};
const validRequest=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{8,80}$/.test(id);

export function checkSnowOrder(body){
 const {id,price,currency}=SNOW_ENTRY;
 if(body.confirmed!==true||body.offerId!==id||![price,Math.ceil(price*4/5)].includes(body.price)||body.currency!==currency||
    !Number.isSafeInteger(body.server)||!Number.isSafeInteger(body.expectedEnergy)||body.expectedEnergy<0||
    typeof body.marketReceiptId!=='string'||!body.marketReceiptId||body.marketReceiptId.length>160)
  fail(400,'ORDER','请核对雪小鸭的价格和所需能量。');
}

export function buySnow({profile,body,data,time,uuid,capacity,rulesVersion,offer=SNOW_ENTRY}){
 const {id,name,price,currency}=offer;
 if(price!==body.price)fail(409,'ORDER','请重新核对雪小鸭的价格。');
 if(data.cars.some(c=>snowModel(c.id))||data.snowHistory?.length)
  fail(409,'OWNED','已拥有冰雪系列，请点车库中的小车继续研发。');
 if(data.cars.length>=capacity)fail(409,'FULL','赛车已满，暂时不能购买。');
 if(data.energy!==body.expectedEnergy)fail(409,'CHANGED','能量已变化，请重新查看市场。');
 if(data.energy<price)fail(409,'ENERGY','能量不足，请先补给。');
 const instanceId=uuid();
 data.energy-=price;
 data.cars.push({id,name,instanceId,xp:0,receivedAt:time});
 return {receiptId:uuid(),account:profile.account,requestId:body.requestId,marketReceiptId:body.marketReceiptId,
  instanceId,offerId:id,quantity:1,currency,unitPrice:price,totalPrice:price,resource:SNOW_ENTRY.resource,unitAmount:1,amount:1,
  resourceBefore:0,resourceAfter:1,energyBefore:body.expectedEnergy,energyAfter:data.energy,createdAt:time,rulesVersion,
  priceProvenance:SNOW_ENTRY.priceProvenance,missionMode:'purchase',reward:null};
}

export function validSnowPayment(data,detail,maxEnergy,price=SNOW_ENTRY.price){
 const rows=data.cars.filter(c=>snowModel(c.id));
 const [car]=rows;
 return rows.length===1&&car.id===SNOW_ENTRY.id&&car.instanceId===detail.instanceId&&car.receivedAt===detail.createdAt&&
  car.xp===0&&validRequest(detail.requestId)&&detail.currency==='energy'&&detail.quantity===1&&
  detail.resourceBefore===0&&detail.resourceAfter===1&&Number.isSafeInteger(detail.energyBefore)&&
  detail.energyBefore<=maxEnergy&&detail.energyBefore>=price&&
  detail.energyAfter===detail.energyBefore-price&&data.energy===detail.energyAfter;
}

// A single vehicle keeps its instance, parking, XP and accessories. The four
// receipts live with that vehicle's garage save, outside the public car view.
export function researchSnow({profile,body,data,time,uuid,getPlan,requireIdle}){
 const {instanceId,previousTier,fromId,toId,server,requestId}=body;
 const from=snowModel(fromId),to=snowModel(toId);
 if(body.confirmed!==true||!validRequest(requestId)||typeof instanceId!=='string'||!instanceId||instanceId.length>160||
    !from||!to||previousTier!==from.tier||to.tier!==from.tier+1)
  fail(400,'ORDER','请确认当前赛车与下一款车型。');
 if(server!==profile.server)fail(409,'SERVER','请回到原站台查看冰雪系列。');
 const prior=data.snowHistory?.find(r=>r.requestId===requestId);
 if(prior){
  if(prior.instanceId!==instanceId||prior.fromId!==fromId||prior.toId!==toId||prior.server!==server)
   fail(409,'REQUEST','同一研发单不能更换赛车。');
  return {snowReceipt:prior,replayed:true,message:'已查到原研发记录。'};
 }
 const car=data.cars.find(c=>c.instanceId===instanceId);
 if(!car||car.id!==fromId||(car.tuneTier??0)!==previousTier||data.cars.some(c=>c.id===toId))
  fail(409,'CHANGED','这辆车已经改变，请重新查看。');
 requireIdle();
 const plan=getPlan(instanceId);
 if(!plan?.ready||plan.tier!==previousTier||plan.parts.length!==5)
  fail(409,'PARTS','五件研发材料还没集齐。');
 const receipt={receiptId:uuid(),requestId,server,instanceId,fromId,toId,quality:plan.next,
  parts:plan.parts.map(p=>p.id),createdAt:time};
 car.id=toId;car.name=to.name;car.tuneTier=to.tier;
 delete car.diagramTier;
 (data.snowHistory??=[]).push(receipt);
 return {snowReceipt:receipt,message:from.name+'已换成'+to.name+'，研发成功！'};
}
