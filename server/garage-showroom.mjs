import {ApiError} from './auth.mjs';
import {TRANSPORT_OFFERS,transportOffer} from './garage-transports.mjs';
import {FLYING_PIG} from './garage-models.mjs';
import {GARAGE_CAPACITY,garageBuildingLevel} from './garage-catalog.mjs';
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
 if(!offer||!Number.isSafeInteger(body.walletRevision)||body.walletRevision<0||
    typeof body.marketReceiptId!=='string'||!body.marketReceiptId||!Number.isSafeInteger(body.server))
  fail(400,'GARAGE_SHOWCASE_FIELDS','请重新选择车车商城商品');
 if(offer.price!==body.price||body.currency!==offer.currency)
  fail(409,'GARAGE_SHOWCASE_PRICE','报价已变，请重新核对盒晶价格');
 return offer;
}

// Called under the same SQLite transaction as the market opening, mission
// evidence, version and request receipt. Never exchange coins on the way in.
export function buyShowcase({account,body,data,time,rulesVersion,readWallet,pay,garage,uuid}){
 const offer=checkShowcase(body);
 if(!pay||!readWallet)fail(409,'GARAGE_SHOWCASE_WALLET','暂时无法读取盒晶账户');
 const transport=!!transportOffer(offer.id),car=transport||offer.id===FLYING_PIG.id;
 if(car){
  if(!garage.claimed(account))fail(409,'GARAGE_GIFT_REQUIRED','请先领取赛车装备');
  if(garageBuildingLevel(data)<offer.level)fail(409,'GARAGE_SHOWCASE_LEVEL','需要车库 LV'+offer.level);
  if(data[offer.resource]||data.cars.some(c=>c.id===offer.id))
   fail(409,'GARAGE_SHOWCASE_OWNED',transport?'已购买'+offer.name+'，不能再次购买':'已经拥有飞天小猪车，去我的赛车看看吧');
  if(data.cars.length>=GARAGE_CAPACITY)fail(409,'GARAGE_CAR_LIMIT','车库已满，暂时不能买车');
  garage.requireIdle(data,account);
 }else if(data[offer.resource])fail(409,'GARAGE_SHOWCASE_OWNED','已经拥有这件车饰，可在小车装饰里佩戴');
 if(readWallet(account).revision!==body.walletRevision)
  fail(409,'GARAGE_SHOWCASE_BALANCE','盒晶余额已变化，请重新核对');
 const instanceId=car?uuid():null;
 const paid=pay(account,{requestId:body.requestId,itemId:offer.id,currency:body.currency,price:body.price},{
  resolveItem:id=>offer.id===id?offer:null,
  grantItem(){
   data[offer.resource]=1;
   if(car)data.cars.push({instanceId,id:offer.id,name:offer.name,xp:0,receivedAt:time});
  }
 });
 if(paid.replayed||data[offer.resource]!==1)
  fail(409,'GARAGE_SHOWCASE_ORDER','订单已使用，请重新打开车车商城');
 const {id,requestId,balanceBefore,balanceAfter,walletRevision}=paid.receipt;
 return {receiptId:id,requestId,account,...(transport&&{server:body.server}),...(car&&{instanceId}),marketReceiptId:body.marketReceiptId,offerId:offer.id,quantity:1,
  currency:offer.currency,unitPrice:offer.price,totalPrice:offer.price,resource:offer.resource,unitAmount:1,amount:1,
  balanceBefore,balanceAfter,walletRevision,resourceBefore:0,resourceAfter:1,createdAt:time,rulesVersion,
  priceProvenance:offer.priceProvenance,missionMode:'purchase',reward:null};
}

export function validShowcasePayment(one,account,detail,offer,data){
 if((offer.id===FLYING_PIG.id||transportOffer(offer.id))&&(!detail.instanceId||garageBuildingLevel(data)<offer.level||
    !data.cars.some(c=>c.id===offer.id&&c.instanceId===detail.instanceId&&c.receivedAt===detail.createdAt)))return false;
 const paid=one('SELECT * FROM box_crystal_shop_receipts WHERE account=? AND id=?',account,detail.receiptId);
 return offer.currency==='crystals'&&detail.currency===offer.currency&&detail.quantity===1&&
  detail.resourceBefore===0&&detail.resourceAfter===1&&paid?.item_id===offer.id&&
  paid.request_id===detail.requestId&&paid.crystals_spent===offer.price&&paid.balance_before===detail.balanceBefore&&
  paid.balance_after===detail.balanceAfter&&paid.wallet_revision===detail.walletRevision&&
  detail.balanceBefore-detail.balanceAfter===offer.price;
}
