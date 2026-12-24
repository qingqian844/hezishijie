import {randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {awardDojoMaterials} from './kunta-dojo.mjs';
import {rememberNian} from './kunta-nian.mjs';

// Reuse immutable scored battles for both sides of a duel. No balance imported
// from a browser, no enrollment bonus, no special status inferred from a hat.
// 2013-01-31. Keep the counts by payment method so changing membership
// never reprices a past draw. Every pre-existing draw spent three coins.
const price=3,memberPrice=2;
const packs=Object.freeze({
 wealth:{bands:2,orders:4},
 blessing:{bands:6,orders:1}
});

// The local wallet handles these like other one-off game services. A spin
// is never silently upgraded from coins to crystals.
const itemID='kunta:capsule',cost=6;
export const crystalCapsule='capsule:crystals';
export function crystalOffer(wallet){
 return wallet?{price:cost,balance:wallet.balance,revision:wallet.revision}:null;
}
function payCrystals(pay,offer,account,receipt){
 if(!pay||!offer)throw new ApiError(409,'FORTUNE_WALLET','目前不能使用盒晶。');
 const {requestId}=receipt;
 const item={id:itemID,shopChannel:'kuntaCapsule',name:'隐卫扭蛋一次',purchasable:true,currency:'crystals',price:cost};
 // The shared panel also supports browsers that only provide getRandomValues.
 const key=requestId.replace(/^([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})$/i,'$1-$2-$3-$4-$5').toLowerCase();
 let granted=false;
 const paid=pay(account,{requestId:key,itemId:item.id,currency:item.currency,price:cost},{
  resolveItem:id=>id===item.id?item:null,
  grantItem(){granted=true;}
 });
 const r=paid.receipt,w=paid.boxCrystals;
 if(!granted||paid.replayed||r?.kind!=='shopPurchase'||r.itemId!==item.id||r.requestId!==key||
    r.currency!=='crystals'||r.crystalsSpent!==cost||r.balanceBefore!==offer.balance||
    r.balanceAfter!==offer.balance-cost||r.walletRevision!==offer.revision+1||
    w?.revision!==r.walletRevision||w.balance!==r.balanceAfter)
  throw new ApiError(409,'FORTUNE_PAYMENT','请重新核对盒晶账单。');
 return {id:r.id,before:r.balanceBefore,after:r.balanceAfter,revision:r.walletRevision,amount:cost};
}
export function capsules(state,earned,member=false){
 const {draws=0,wealth=0,blessing=0,discounts=0,crystalDraws=0}=state?.capsules??{};
 const spent=(draws-crystalDraws-discounts)*price+discounts*memberPrice,balance=earned-spent;
 if(![draws,wealth,blessing,discounts,crystalDraws,spent,balance,earned].every(n=>Number.isSafeInteger(n)&&n>=0)||
    wealth+blessing>draws||discounts+crystalDraws>draws)
  throw Error('Invalid Kunta capsule book');
 return {draws,wealth,blessing,balance,discounts,crystalDraws,spent,price:member?memberPrice:price};
}
export function validCapsule(action,id){
 return action==='spin'&&(id==='capsule'||id===crystalCapsule)||action==='unwrap'&&typeof id==='string'&&Object.hasOwn(packs,id);
}
export function useCapsule(state,time,v,receipt,pay){
 const {draws,wealth,blessing,balance,price:rate,discounts,crystalDraws}=v.capsules;
 const book={draws,wealth,blessing,discounts,crystalDraws};
 if(receipt.action==='spin'){
  const crystal=receipt.id===crystalCapsule,spent=crystal?0:rate;
  if(balance<spent)throw new ApiError(409,'FORTUNE_COINS','还需要 '+(spent-balance)+' 枚扭蛋币，去战斗吧！');
  if(crystal){
   receipt.payment=payCrystals(pay,v.crystals,v.account,receipt);
   book.crystalDraws++;
  }else if(rate===memberPrice)book.discounts++;
  const roll=randomInt(5);
  const gift=roll===4?'nian':roll<2?'wealth':'blessing';
  book.draws++;
  if(gift==='nian')rememberNian(state);
  else book[gift]++;
  Object.assign(receipt,{serial:book.draws,gift,spent,balance:balance-spent});
 }else{
  const {id}=receipt;
  if(!(book[id]>0))throw new ApiError(409,'FORTUNE_PACK','这种红包已经拆完了。');
  awardDojoMaterials(state,time,packs[id]);
  book[id]--;
  Object.assign(receipt,packs[id],{left:book[id]});
 }
 state.capsules=book;
}
