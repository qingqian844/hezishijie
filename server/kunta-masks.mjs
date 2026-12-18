import {randomInt} from 'node:crypto';

// Local IDs, stats and odds. The event describes three common masks;
// the fourth is membership-only and has no grant path in this build.
export const masks=Object.freeze([
 ['guanhai','管亥',{strength:2},'力量 +2'],
 ['chengzhiyuan','程志远',{stamina:10},'体力 +10'],
 ['zhangyan','张燕',{strength:1,agility:1},'力量 +1、敏捷 +1']
].map(([id,name,bonuses,description])=>Object.freeze({
 itemId:'mask:'+id,name:name+'面具',type:'mask',levelReq:1,
 bonuses:Object.freeze({stamina:0,strength:0,agility:0,...bonuses}),
 artKey:'mask-'+id,description:'勇斗黄巾怪 · '+description+'。',provenance:'local-reconstruction',originalItemId:null
})));
export const yellowMaskPool=Object.freeze(masks.map(m=>m.itemId));

// Only called after a real win, inside the same transaction as the final turn.
// Pity is per encounter, ownership per account (including equipped items).
export function awardMask(pool,owned,log,receipt,give){
 const missing=pool.filter(id=>!owned.some(row=>row.item_id===id));
 if(!missing.length){receipt.maskResult='complete';return;}
 if(!(log.misses>=2)&&randomInt(3)!==0){
  log.misses=(log.misses??0)+1;
  receipt.maskResult='miss';
  return;
 }
 const {itemId,name}=give(missing[randomInt(missing.length)]);
 log.misses=0;
 receipt.maskResult='won';
 receipt.mask={itemId,name};
}
