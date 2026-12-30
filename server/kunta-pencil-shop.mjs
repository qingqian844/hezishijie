// 179531 names the 2B pencil in the guard shop. The source's 999999
// is not a usable price. Two secret orders and this bag cap are local.
import {ApiError} from './auth.mjs';
import {KUNTA_ITEM_BY_ID} from './kunta-catalog.mjs';
import {relicRecipe} from './kunta-relics.mjs';
import {ONLINE_GIFT_RULES} from './online-gift-catalog.mjs';

const {itemId,name}=KUNTA_ITEM_BY_ID.get('relic:61020013');
export const pencilShop=Object.freeze({itemId,name,currency:'secretOrders',price:2,limit:ONLINE_GIFT_RULES.maxItems,local:true});
export const pencilFields=Object.freeze(['action','owner','scene','server','requestId','expectedRevision',
  'itemId','currency','price','balance','confirmed']);
const fail=(code,message)=>{throw new ApiError(409,code,message);};
const amount=n=>Number.isSafeInteger(n)&&n>=0;

export function checkPencilIntent(account,b){
  if(b.owner!==account)fail('KUNTA_PENCIL_OWNER','隐卫已变更，请核对当前角色');
  if(b.action==='checkPencil')return;
  if(b.confirmed!==true||b.itemId!==itemId||b.currency!==pencilShop.currency||
     !amount(b.balance)||!amount(b.price)||!amount(b.server)||b.server<1||b.server>120||
     typeof b.scene!=='string'||!b.scene||b.scene.length>64)
    throw new ApiError(400,'KUNTA_FIELDS','请确认这支 2B 铅笔和所需密令');
}

// Read the permanent action ledger, without running any game action.
export function pencilLookup(one,account,requestId){
  const row=one('SELECT result FROM kunta_actions WHERE account=? AND request_id=?',account,requestId);
  if(!row)return null;
  const r=JSON.parse(row.result).pencilPurchase;
  if(r?.action!=='buyPencil'||r.requestId!==requestId||r.owner!==account||r.itemId!==itemId)
    fail('KUNTA_REQUEST_CONFLICT','操作编号已用于其他请求');
  return r;
}

export function buyPencil(state,bag,b,level,grant,at){
  // Same eligibility as making a single copy, never charge materials or
  // issue a forge receipt. Prior competition prizes can be multiple copies.
  relicRecipe(bag,itemId,level);
  if(bag.length>=pencilShop.limit)fail('KUNTA_BAG_FULL','隐卫装备已满，请先核对背包');
  const balance=state.secretOrders??0;
  if(!amount(balance)||!Number.isSafeInteger(state.revision+1))
    fail('KUNTA_STATE_INVALID','请先核对密令和隐卫资料');
  if(b.price!==pencilShop.price||b.balance!==balance)fail('KUNTA_PENCIL_QUOTE','价格或密令已变化，请重新确认');
  if(balance<pencilShop.price)fail('KUNTA_SUPPLY_ORDERS','密令不足，可在道场训练，或收集 2 根橡皮筋合成');
  const {instanceId}=grant(b.owner,state,itemId,'pencil:'+b.requestId);
  state.secretOrders=balance-pencilShop.price;
  const {confirmed,...intent}=b;
  return {...intent,instanceId,after:state.secretOrders,revision:state.revision+1,at};
}
