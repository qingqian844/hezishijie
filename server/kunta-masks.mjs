import {randomInt} from 'node:crypto';

// Distinct events use independent, explicit pools. Attribute bonuses, IDs and
// drop rules are local. The extra envoy draw never reduces the regular pool.
function group(title,rows){
 return Object.freeze(rows.map(([id,name,bonuses,description])=>Object.freeze({
  itemId:'mask:'+id,name:name+'面具',type:'mask',levelReq:1,
  bonuses:Object.freeze({stamina:0,strength:0,agility:0,...bonuses}),
  artKey:'mask-'+id,description:title+' · '+description+'。',provenance:'local-reconstruction',originalItemId:null
 })));
}
const yellow=group('勇斗黄巾怪',[
 ['guanhai','管亥',{strength:2},'力量 +2'],
 ['chengzhiyuan','程志远',{stamina:10},'体力 +10'],
 ['zhangyan','张燕',{strength:1,agility:1},'力量 +1、敏捷 +1']
]);
// 2011-08-27, Juxia 13070. Only acquisition requires envoy status.
// The front view reuses the separately catalogued Three Kingdoms cap.
export const envoyMask=Object.freeze({
 itemId:'mask:zhangfei',name:'张飞面具',type:'mask',levelReq:1,memberOnly:true,
 bonuses:Object.freeze({stamina:6,strength:2,agility:1}),
 artKey:'zhangfeii',originalItemId:null,provenance:'guide-13070-local-bonuses',
 description:'勇斗黄巾怪 · 密使专享掉落，获得后可一直佩戴。'
});
const hunt=group('大战华雄',[
 ['zhangxiu','张绣',{agility:2},'敏捷 +2'],
 ['xushu','徐庶',{stamina:5,strength:1},'体力 +5、力量 +1']
]);
// 7k7k 528968. The firefly uses its existing common mask in the album.
const school=group('守卫教学楼',[
 ['pulse','脑电波怪',{stamina:4,agility:1},'体力 +4、敏捷 +1'],
 ['cicada','知了了',{strength:1,agility:1},'力量 +1、敏捷 +1']
]);
// Local practice masks. Keep each drill separate from historic keeper,
// festival, raid and envoy rewards.
export const campMasks=group('隐卫训练营 · 本地练习款',[
 ['camp-stamina','体力',{stamina:6},'体力 +6'],
 ['camp-strength','力量',{strength:1},'力量 +1'],
 ['camp-agility','敏捷',{agility:2},'敏捷 +2']
]);
const nian=group('年兽来袭',[
 ['nian','年兽',{strength:1,stamina:6},'力量 +1、体力 +6']
]);
export const nianMaskPool=Object.freeze(nian.map(m=>m.itemId));
// 5068 117141: the ghost king mask is separate from cap 10184.
// Preserve the original mystery around its stats. This local item is cosmetic.
const castle=group('勇闯幽灵古堡',[
 ['ghost-king','幽灵王',{},'本机纪念面具，仅改变外观']
]);
export const masks=Object.freeze([...yellow,...hunt,...nian,envoyMask,...school,...campMasks,...castle]);
export const yellowMaskPool=Object.freeze(yellow.map(m=>m.itemId));
// 5068 guide 121675: common then uncommon, by opponent. The August
// 2011 event keeps its own pool. The later note doesn't settle whether
// the envoy restriction was lifted, so retain it for Zhang Fei.
export const decemberMasks=Object.freeze({
 2301:Object.freeze(['mask:guanhai','mask:chengzhiyuan']),
 2303:Object.freeze(['mask:chengzhiyuan','mask:zhangyan']),
 2302:Object.freeze(['mask:zhangyan',envoyMask.itemId])
});

// Local rates. One draw per win, 2:1 weights, one reserved miss.
// A third eligible win without a find guarantees a missing mask. Keep
// this counter separate from both older draws and never regrant gear.
export function decemberPrize(areaId,bag,envoy,log,result,give){
 const pair=decemberMasks[areaId];
 const missing=pair.filter(id=>!bag.some(i=>i.item_id===id));
 if(!missing.length){result.maskResult='complete';return;}
 const eligible=missing.filter(id=>id!==envoyMask.itemId||envoy);
 if(!eligible.length){result.maskResult='envoy';return;}
 const chances=[pair[0],pair[0],pair[1]].filter(id=>eligible.includes(id));
 const miss=log.decemberMisses??0;
 const slot=randomInt(miss>=2?chances.length:4);
 if(slot>=chances.length){
  result.maskResult='miss';
  log.decemberMisses=miss+1;
  return;
 }
 const {itemId,name}=give(chances[slot]);
 log.decemberMisses=0;
 result.maskResult='won';result.mask={itemId,name};
}
export const huntMaskPool=Object.freeze(hunt.map(m=>m.itemId));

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
