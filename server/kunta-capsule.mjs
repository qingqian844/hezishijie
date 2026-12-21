import {randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {awardDojoMaterials} from './kunta-dojo.mjs';
import {rememberNian} from './kunta-nian.mjs';

// Reuse immutable scored battles for both sides of a duel. No balance imported
// from a browser, no enrollment bonus, no special status inferred from a hat.
const price=3;
const packs=Object.freeze({
 wealth:{bands:2,orders:4},
 blessing:{bands:6,orders:1}
});
export function capsules(state,earned){
 const {draws=0,wealth=0,blessing=0}=state?.capsules??{};
 const balance=earned-draws*price;
 if(![draws,wealth,blessing,balance].every(n=>Number.isSafeInteger(n)&&n>=0)||wealth+blessing>draws)
  throw Error('Invalid Kunta capsule book');
 return {draws,wealth,blessing,balance,price};
}
export function validCapsule(action,id){
 return action==='spin'&&id==='capsule'||action==='unwrap'&&typeof id==='string'&&Object.hasOwn(packs,id);
}
export function useCapsule(state,time,v,receipt){
 const {draws,wealth,blessing,balance}=v.capsules;
 const book={draws,wealth,blessing};
 if(receipt.action==='spin'){
  if(balance<price)throw new ApiError(409,'FORTUNE_COINS','还需要 '+(price-balance)+' 枚扭蛋币，去战斗吧！');
  const roll=randomInt(5);
  const gift=roll===4?'nian':roll<2?'wealth':'blessing';
  book.draws++;
  if(gift==='nian')rememberNian(state);
  else book[gift]++;
  Object.assign(receipt,{serial:book.draws,gift,spent:price,balance:balance-price});
 }else{
  const {id}=receipt;
  if(!(book[id]>0))throw new ApiError(409,'FORTUNE_PACK','这种红包已经拆完了。');
  awardDojoMaterials(state,time,packs[id]);
  book[id]--;
  Object.assign(receipt,packs[id],{left:book[id]});
 }
 state.capsules=book;
}
