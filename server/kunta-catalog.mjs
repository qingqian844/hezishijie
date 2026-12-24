// Combat rules and starter item identities are local. Later relics preserve the original index.
// Collection asset numbers and the recorded player's values are never item IDs.
import {supplyCatalog} from './kunta-supplies.mjs';
import {festivalGear} from './kunta-festival.mjs';
import {masks} from './kunta-masks.mjs';
import {relicItems,relicCatalog} from './kunta-relics.mjs';
import {towerWeapons,towerMasks} from './tower-gear.mjs';
import {towerCatalog} from './tower-catalog.mjs';
import {expeditionCatalog,bossMasks} from './expedition-catalog.mjs';
export const KUNTA_RULES=Object.freeze({version:1,provenance:'local-authoritative-reconstruction',maxLevel:31,
 allowedScenes:Object.freeze(['midao','meditationRoom','towerHall','tower1F']),enrollScene:'midao',
 slotUnlockLevels:Object.freeze([1,1,8,10,12,14,16,18,20,22,24,26]),
 base:Object.freeze({stamina:56,strength:6,agility:10}),growth:Object.freeze({staminaPerLevel:4,strengthEveryLevels:2,agilityEveryLevels:3}),
 xpBase:100,xpPerLevel:25,practiceXp:25,dailyXpWins:5,combatEnergy:5,chapterXp:50,
 practice:Object.freeze({enemyHp:40,enemyDamage:5,defendDamage:4,defendedDamage:1,focusHeal:14,minTurnMs:400,maxTurns:60,expiryMs:1200000}),
 dayOffsetMinutes:480,duelReward:null,economicReward:null});
// Local ladder for owned permanent equipment. The workshop previews
// the same per-star increments as the authoritative combat projection.
export const KUNTA_STARS=Object.freeze({
 weapon:Object.freeze({stat:'strength',amount:1}),
 mask:Object.freeze({stat:'stamina',amount:2})
});
export const KUNTA_TEMPER=Object.freeze([
 Object.freeze({level:1,bands:3,orders:2}),
 Object.freeze({level:6,bands:6,orders:5}),
 Object.freeze({level:12,bands:12,orders:10})
]);
const item=(itemId,name,type,bonuses,artKey,description)=>Object.freeze({itemId,name,type,levelReq:1,bonuses:Object.freeze({stamina:0,strength:0,agility:0,...bonuses}),artKey,description,provenance:'local-reconstruction',originalItemId:null});
export const KUNTA_ITEMS=Object.freeze([
 item('local:wood','修炼木剑','weapon',{},'wood','本地修炼的起始木剑。'),
 item('local:training-seal','修炼符','talisman',{stamina:4},'training-seal','本地修炼起始法宝，增加4点最大体力。'),
 item('local:stamina-charm','体力护符','auxiliary',{stamina:2},'stamina-charm','首次真实修炼胜利获得的本地辅助法宝。'),
 item('local:bamboo','修炼竹剑','weapon',{strength:2},'bamboo','第二次真实修炼胜利获得，增加2点力量。'),
 item('local:agility-charm','敏捷护符','auxiliary',{agility:1},'agility-charm','第三次真实修炼胜利获得的本地辅助法宝。'),
 item('local:witch-broom','女巫扫把','weapon',{agility:1},'witch-broom','完成「捣蛋的地鼠」或用材料合成。装备后增加1点敏捷。'),
 item('local:rabbit-tooth','大白兔牙','talisman',{stamina:6},'rabbit-tooth','成就达人 · 蘑菇沼泽组合。原编号和属性未见，使用本地法宝属性。'),
 item('local:base-badge','密道徽章','auxiliary',{stamina:2},'base-badge','在道场完成「秘密基地」获得。装入辅助格增加2点体力。'),
 ...towerWeapons,...towerMasks,...relicItems,...masks,...festivalGear,...bossMasks]);
export const KUNTA_ITEM_BY_ID=new Map(KUNTA_ITEMS.map(row=>[row.itemId,row]));
export const KUNTA_STARTER=Object.freeze(['local:wood','local:training-seal']);
export const KUNTA_WIN_ITEMS=Object.freeze(['local:stamina-charm','local:bamboo','local:agility-charm']);

// Episode 1 / 50:38 & episode 2 / 06:42, 15:58. Quantities are visible;
// item identifiers, badge name and equipment effects are local. Never use a
// preview sent by the caller, and never re-price a previously issued receipt.
const lesson=(xp,orders,itemId=null,coins=0)=>Object.freeze({xp,orders,itemId,coins});
export const KUNTA_LESSONS=Object.freeze({
 1:lesson(100,20,'local:witch-broom'),2:lesson(100,30,'local:base-badge'),3:lesson(200,50,null,600)
});
export function kuntaLessonReward(id){
 const {xp,orders,itemId,coins}=KUNTA_LESSONS[id]??lesson(KUNTA_RULES.chapterXp,0);
 return {xp,orders,coins,item:itemId?{itemId,name:KUNTA_ITEM_BY_ID.get(itemId).name}:null};
}

export function kuntaCatalog(){return {rules:structuredClone(KUNTA_RULES),items:KUNTA_ITEMS.map(row=>structuredClone(row)),relics:relicCatalog(),supplies:supplyCatalog(),tower:towerCatalog(),expeditions:expeditionCatalog(),
 formulas:{xp:'100 + 25 * (level - 1)',stamina:'56 + 4 * (level - 1)',strength:'6 + floor((level - 1) / 2)',agility:'10 + floor((level - 1) / 3)',
  attackDamage:'max(1,10 + totalStrength - 6)',spinDamage:'max(1,14 + totalStrength - 6)',wheelDamage:'max(1,18 + totalStrength - 6)',
  moveSpeed:'clamp(180 + 3 * (totalAgility - 10),150,240)',attackCooldownMs:'clamp(500 - 10 * (totalAgility - 10),250,650)'},
 source:{layout:'episode2/continuous/0046-27m34s.jpg',identities:'local-items-not-recorded-unknown-icons',growth:'local-rules-v1',slotCategories:'local-adaptation',flameCounter:'local-completed-lesson-count-not-recovered-original-semantics'}};}
