import {ApiError} from './auth.mjs';

// 第 2 集 26:03 糯米提示牌写 1 盒币。原本机 5 盒币库存和已播的两种糯米按旧价收完。
export const RICE_ID='22000025';
export const RICE_PRICE=1;
const LEGACY_PRICE=5;
export const RICE_MULTI_ID='seed-e2-glutinous-multi';
export const OLD_MULTI=Object.freeze({yield:8,xp:34});
export const isLegacyRice=plot=>plot?.cropId===RICE_ID&&plot.growthRules?.ricePriceVersion===undefined;

const invalid=()=>{throw new ApiError(409,'FARM_SALE_DATA_INVALID','请核对糯米的库存与旧价份数');};
function legacy(data){
  const total=data.produce?.[RICE_ID]??0;
  // Absence means the character has never touched the new ledger. Persist zero too.
  const n=data.riceLegacyQuantity===undefined?total:data.riceLegacyQuantity;
  if(!Number.isSafeInteger(total)||total<0||!Number.isSafeInteger(n)||n<0)invalid();
  return Math.min(n,total);
}
export function rememberRice(data){
  if(data.riceLegacyQuantity!==undefined||Object.hasOwn(data.produce??{},RICE_ID))data.riceLegacyQuantity=legacy(data);
}
export function ricePrice(data){
  return {cropId:RICE_ID,unitPrice:RICE_PRICE,legacyPrice:LEGACY_PRICE,legacyQuantity:legacy(data)};
}
export function saleTerms(data,crop,quantity){
  if(crop.id!==RICE_ID)return {coins:quantity*crop.sellPrice};
  const legacyQuantity=Math.min(legacy(data),quantity);
  return {unitPrice:RICE_PRICE,legacyPrice:LEGACY_PRICE,legacyQuantity,
    coins:legacyQuantity*LEGACY_PRICE+(quantity-legacyQuantity)*RICE_PRICE};
}
// Warehouse sales spend old units first. Delivery, crafting and gifts spend current units
// first. Apply the cap here, before any later credit in this transaction can grow the pile.
export function takeProduce(data,cropId,quantity,sale=false){
  const next=data.produce[cropId]-quantity;
  if(cropId===RICE_ID){
    if(!Number.isSafeInteger(next)||next<0||!Number.isSafeInteger(quantity)||quantity<0)invalid();
    const n=legacy(data);
    data.riceLegacyQuantity=sale?Math.max(0,n-quantity):Math.min(n,next);
  }
  data.produce[cropId]=next;
}
export function addProduce(data,cropId,quantity,plot){
  if(cropId===RICE_ID){
    if(!Number.isSafeInteger(quantity)||quantity<0)invalid();
    data.riceLegacyQuantity=legacy(data)+(isLegacyRice(plot)?quantity:0);
  }
  data.produce[cropId]=(data.produce[cropId]??0)+quantity;
}
