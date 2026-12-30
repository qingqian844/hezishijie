import {ApiError} from './auth.mjs';
import {TRANSPORT_OFFERS,transportOffer} from './garage-transports.mjs';
import {FLYING_PIG} from './garage-models.mjs';
import {GARAGE_CAPACITY,GARAGE_RULES,garageBuildingLevel} from './garage-catalog.mjs';
import {DREAM_WINGS} from './garage-charms.mjs';

// The 999999 in itemList is not usable evidence of a retail price.
export const SHOWCASE=Object.freeze([Object.freeze({
 ...DREAM_WINGS,resource:'dreamWings',amount:1,currency:'crystals',price:1,
 purchasable:true,sourcePriceType:1,originalPrice:null,priceProvenance:'local-vehicle-v1'
}),Object.freeze({
 ...FLYING_PIG,resource:'flyingPigCar',amount:1,currency:'crystals',price:1,level:2,
 purchasable:true,sourcePriceType:1,originalPrice:null,priceProvenance:'local-vehicle-v1'
}),...TRANSPORT_OFFERS]);

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};

export function checkShowcase(body){
 const offer=SHOWCASE.find(c=>c.id===body.offerId);
 const balance=offer?.currency==='energy'?body.expectedEnergy:body.walletRevision;
 if(!offer||!Number.isSafeInteger(balance)||balance<0||
    typeof body.marketReceiptId!=='string'||!body.marketReceiptId||!Number.isSafeInteger(body.server))
  fail(400,'GARAGE_SHOWCASE_FIELDS','请重新选择车车商城商品');
 if(![offer.price,Math.ceil(offer.price*4/5)].includes(body.price)||body.currency!==offer.currency)
  fail(409,'GARAGE_SHOWCASE_PRICE','报价已变，请重新核对购买价格');
 return offer;
}

// Called under the same SQLite transaction as the market opening, mission
// evidence, version and request receipt. Never exchange coins on the way in.
export function buyShowcase({account,body,data,time,quote,rulesVersion,readWallet,pay,garage,uuid}){
 const {offer}=quote;
 if(offer.price!==body.price||offer.currency!==body.currency)
  fail(409,'GARAGE_SHOWCASE_PRICE','请重新核对当前商城报价。');
 const transport=!!transportOffer(offer.id),car=transport||offer.id===FLYING_PIG.id;
 if(car){
  if(!garage.claimed(account))fail(409,'GARAGE_GIFT_REQUIRED','请先领取赛车装备');
  if(garageBuildingLevel(data)<offer.level)fail(409,'GARAGE_SHOWCASE_LEVEL','需要车库 LV'+offer.level);
  if(data[offer.resource]||data.cars.some(c=>c.id===offer.id))
   fail(409,'GARAGE_SHOWCASE_OWNED',transport?'已购买'+offer.name+'，不能再次购买':'已经拥有飞天小猪车，去我的赛车看看吧');
  if(data.cars.length>=GARAGE_CAPACITY)fail(409,'GARAGE_CAR_LIMIT','车库已满，暂时不能买车');
  garage.requireIdle(data,account);
 }else if(data[offer.resource])fail(409,'GARAGE_SHOWCASE_OWNED','已经拥有这件车饰，可在小车装饰里佩戴');
 const instanceId=car?uuid():null;
 function grantItem(){
  data[offer.resource]=1;
  if(car)data.cars.push({instanceId,id:offer.id,name:offer.name,xp:0,receivedAt:time});
 }
 let payment;
 if(offer.currency==='energy'){
  if(data.energy!==body.expectedEnergy)fail(409,'GARAGE_SHOWCASE_CHANGED','能量已变化，请重新核对。');
  if(data.energy<offer.price)fail(409,'GARAGE_SHOWCASE_ENERGY','能量不足，请先补给。');
  data.energy-=offer.price;grantItem();
  payment={receiptId:uuid(),requestId:body.requestId,energyBefore:body.expectedEnergy,energyAfter:data.energy};
 }else{
  if(!pay||!readWallet)fail(409,'GARAGE_SHOWCASE_WALLET','暂时无法读取盒晶账户');
  if(readWallet(account).revision!==body.walletRevision)
   fail(409,'GARAGE_SHOWCASE_BALANCE','盒晶余额已变化，请重新核对');
  const paid=pay(account,{requestId:body.requestId,itemId:offer.id,currency:body.currency,price:body.price},{
   resolveItem:id=>offer.id===id?offer:null,grantItem
  });
  if(paid.replayed||data[offer.resource]!==1)
   fail(409,'GARAGE_SHOWCASE_ORDER','订单已使用，请重新打开车车商城');
  const {id,requestId,balanceBefore,balanceAfter,walletRevision}=paid.receipt;
  payment={receiptId:id,requestId,balanceBefore,balanceAfter,walletRevision};
 }
 return {...payment,account,...(transport&&{server:body.server}),...(car&&{instanceId}),marketReceiptId:body.marketReceiptId,offerId:offer.id,quantity:1,
  currency:offer.currency,unitPrice:offer.price,totalPrice:offer.price,resource:offer.resource,unitAmount:1,amount:1,
  resourceBefore:0,resourceAfter:1,createdAt:time,rulesVersion,
  priceProvenance:offer.priceProvenance,missionMode:'purchase',reward:null};
}

export function validShowcasePayment(one,account,detail,offer,data,server){
 if(transportOffer(offer.id)&&detail.server!==server)return false;
 if((offer.id===FLYING_PIG.id||transportOffer(offer.id))&&(!detail.instanceId||garageBuildingLevel(data)<offer.level||
    !data.cars.some(c=>c.id===offer.id&&c.instanceId===detail.instanceId&&c.receivedAt===detail.createdAt)))return false;
 if(offer.currency==='energy')return detail.currency==='energy'&&detail.quantity===1&&
  data[offer.resource]===1&&detail.resourceBefore===0&&detail.resourceAfter===1&&
  typeof detail.requestId==='string'&&/^[A-Za-z0-9_-]{8,80}$/.test(detail.requestId)&&
  Number.isSafeInteger(detail.energyBefore)&&detail.energyBefore<=GARAGE_RULES.maxResource&&
  detail.energyBefore>=offer.price&&detail.energyAfter===detail.energyBefore-offer.price&&
  data.energy===detail.energyAfter;
 const paid=one('SELECT * FROM box_crystal_shop_receipts WHERE account=? AND id=?',account,detail.receiptId);
 return offer.currency==='crystals'&&detail.currency===offer.currency&&detail.quantity===1&&
  detail.resourceBefore===0&&detail.resourceAfter===1&&paid?.item_id===offer.id&&
  paid.request_id===detail.requestId&&paid.crystals_spent===offer.price&&paid.balance_before===detail.balanceBefore&&
  paid.balance_after===detail.balanceAfter&&paid.wallet_revision===detail.walletRevision&&
  detail.balanceBefore-detail.balanceAfter===offer.price;
}
