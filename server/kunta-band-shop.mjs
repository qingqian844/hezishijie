// Reports 64, 87 and 88 describe buying missing ingredients with box
// crystals. This local price is unrelated to Louis 88's coin buyback.
import {ApiError} from './auth.mjs';
import {awardDojoMaterials} from './kunta-dojo.mjs';
import {relicRecipe,weaponRecipe,relicStock} from './kunta-relics.mjs';

export const bandShop=Object.freeze({materialId:'64000001',name:'橡皮筋',currency:'crystals',unitPrice:1,local:true});
export const bandFields=Object.freeze(['action','owner','scene','server','requestId','expectedRevision',
  'kind','itemId','instanceId','materialId','held','quantity','currency','unitPrice','price','balance','walletRevision','confirmed']);
const fail=(code,message,status=409)=>{throw new ApiError(status,code,message);};
const number=n=>Number.isSafeInteger(n)&&n>=0;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const compact=/^([a-f0-9]{8})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{12})$/;

export function checkBandIntent(account,b){
  if(b.owner!==account)fail('KUNTA_BANDS_OWNER','当前账号已经变更，请重新核对背包');
  if(typeof b.requestId!=='string'||!uuid.test(b.requestId)&&!compact.test(b.requestId))
    fail('KUNTA_REQUEST','请重新确认本次操作编号',400);
  if(b.action==='checkBands')return;
  if(!['weapon','relic'].includes(b.kind)||typeof b.itemId!=='string'||!b.itemId||b.itemId.length>64||
     b.instanceId!==null&&(b.kind!=='weapon'||typeof b.instanceId!=='string'||!b.instanceId||b.instanceId.length>100)||
     b.confirmed!==true||typeof b.scene!=='string'||!b.scene||b.scene.length>64||!number(b.server)||!b.server||
     b.materialId!==bandShop.materialId||b.currency!==bandShop.currency||![1,2].includes(b.quantity)||
     ![b.held,b.price,b.unitPrice,b.balance,b.walletRevision,b.expectedRevision].every(number))
    fail('KUNTA_FIELDS','请确认所选配方、橡皮筋缺口和盒晶合计',400);
}

// A separate lookup can be used after disconnection, even when the original
// room has changed. It never calls the wallet, grants stock or reserves a key.
export function bandLookup(one,account,requestId){
  const row=one('SELECT result FROM kunta_actions WHERE account=? AND request_id=?',account,requestId);
  if(!row)return null;
  const r=JSON.parse(row.result).bandPurchase;
  if(r?.action!=='buyBands'||r.requestId!==requestId||r.owner!==account)
    fail('KUNTA_REQUEST_CONFLICT','操作编号已用于其他请求');
  return r;
}

// The caller owns the same write transaction as the forge and the permanent
// Kunta action ledger. Reuse eligibility, never execute the forge itself.
export function buyBands(db,account,state,bag,b,level,wallet,pay){
  const recipe=b.kind==='weapon'?weaponRecipe(db,account,bag,b,level):relicRecipe(bag,b.itemId,level);
  const need=recipe.costs.find(([id])=>id===bandShop.materialId)?.[1];
  const held=relicStock(state)[bandShop.materialId];
  if(!need||held!==b.held||need-held!==b.quantity)
    fail('KUNTA_BANDS_CHANGED','这份配方不缺这些橡皮筋，请重读材料数量');
  if(!wallet||typeof pay!=='function'||wallet.revision!==b.walletRevision||wallet.balance!==b.balance||
     b.unitPrice!==bandShop.unitPrice||b.price!==bandShop.unitPrice*b.quantity)
    fail('KUNTA_BANDS_QUOTE','余额或补购价格已变化，请重新核对');
  if(wallet.balance<b.price)fail('BOX_CRYSTAL_INSUFFICIENT','本机盒晶不足，也可以去使命之塔打怪或在道场训练');
  const requestId=b.requestId.replace(compact,'$1-$2-$3-$4-$5');
  const {price,currency,quantity}=b;
  const item={id:'kunta-bands:'+b.kind+':'+b.itemId+':'+quantity,name:'橡皮筋 ×'+quantity,
    currency,price,purchasable:true,shopChannel:'kuntaBands'};
  let granted=false;
  const paid=pay(account,{itemId:item.id,requestId,currency,price},{
    resolveItem:id=>id===item.id?item:null,
    grantItem(_profile,_item,_id,time){
      awardDojoMaterials(state,time,{bands:quantity,orders:0});
      granted=true;
    }
  });
  const r=paid?.receipt,w=paid?.boxCrystals;
  if(!granted||paid.replayed||r?.kind!=='shopPurchase'||!uuid.test(r.id)||r.requestId!==requestId||
     r.itemId!==item.id||r.currency!==currency||r.crystalsSpent!==price||r.balanceBefore!==wallet.balance||
     r.balanceAfter!==wallet.balance-price||r.walletRevision!==wallet.revision+1||!number(r.createdAt)||
     w?.balance!==r.balanceAfter||w.revision!==r.walletRevision||w.mallPoints!==wallet.mallPoints||
     relicStock(state)[bandShop.materialId]!==need||!number(state.revision+1))
    fail('KUNTA_BANDS_PAYMENT','补购结果未能核对，请重新查看背包');
  const {confirmed,...order}=b;
  return {...order,after:need,balanceAfter:r.balanceAfter,revision:state.revision+1,
    walletRevisionAfter:r.walletRevision,paymentId:r.id,at:r.createdAt};
}
