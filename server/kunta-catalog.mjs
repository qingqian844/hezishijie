// All numerical rules and item identities below are explicit local rules.
// Collection asset numbers and the recorded player's values are never item IDs.
import {towerCatalog} from './tower-catalog.mjs';
export const KUNTA_RULES=Object.freeze({version:1,provenance:'local-authoritative-reconstruction',maxLevel:26,
 allowedScenes:Object.freeze(['midao','meditationRoom','towerHall','tower1F']),enrollScene:'midao',
 slotUnlockLevels:Object.freeze([1,1,8,10,12,14,16,18,20,22,24,26]),
 base:Object.freeze({stamina:56,strength:6,agility:10}),growth:Object.freeze({staminaPerLevel:4,strengthEveryLevels:2,agilityEveryLevels:3}),
 xpBase:100,xpPerLevel:25,practiceXp:25,dailyXpWins:5,chapterXp:50,
 practice:Object.freeze({enemyHp:40,enemyDamage:5,defendDamage:4,defendedDamage:1,focusHeal:14,minTurnMs:400,maxTurns:60,expiryMs:1200000}),
 dayOffsetMinutes:480,duelReward:null,economicReward:null});
const item=(itemId,name,type,bonuses,artKey,description)=>Object.freeze({itemId,name,type,levelReq:1,bonuses:Object.freeze({stamina:0,strength:0,agility:0,...bonuses}),artKey,description,provenance:'local-reconstruction',originalItemId:null});
export const KUNTA_ITEMS=Object.freeze([
 item('local:wood','修炼木剑','weapon',{},'wood','本地修炼的起始木剑。'),
 item('local:training-seal','修炼符','talisman',{stamina:4},'training-seal','本地修炼起始法宝，增加4点最大体力。'),
 item('local:stamina-charm','体力护符','auxiliary',{stamina:2},'stamina-charm','首次真实修炼胜利获得的本地辅助法宝。'),
 item('local:bamboo','修炼竹剑','weapon',{strength:2},'bamboo','第二次真实修炼胜利获得，增加2点力量。'),
 item('local:agility-charm','敏捷护符','auxiliary',{agility:1},'agility-charm','第三次真实修炼胜利获得的本地辅助法宝。')]);
export const KUNTA_ITEM_BY_ID=new Map(KUNTA_ITEMS.map(row=>[row.itemId,row]));
export const KUNTA_STARTER=Object.freeze(['local:wood','local:training-seal']);
export const KUNTA_WIN_ITEMS=Object.freeze(['local:stamina-charm','local:bamboo','local:agility-charm']);
export function kuntaCatalog(){return {rules:structuredClone(KUNTA_RULES),items:KUNTA_ITEMS.map(row=>structuredClone(row)),tower:towerCatalog(),
 formulas:{xp:'100 + 25 * (level - 1)',stamina:'56 + 4 * (level - 1)',strength:'6 + floor((level - 1) / 2)',agility:'10 + floor((level - 1) / 3)',
  attackDamage:'max(1,10 + totalStrength - 6)',spinDamage:'max(1,14 + totalStrength - 6)',wheelDamage:'max(1,18 + totalStrength - 6)',
  moveSpeed:'clamp(180 + 3 * (totalAgility - 10),150,240)',attackCooldownMs:'clamp(500 - 10 * (totalAgility - 10),250,650)'},
 source:{layout:'episode2/continuous/0046-27m34s.jpg',identities:'local-items-not-recorded-unknown-icons',growth:'local-rules-v1',slotCategories:'local-adaptation',flameCounter:'local-completed-lesson-count-not-recovered-original-semantics'}};}
