// Target identity, source levels and floor are recovered from scene/1007.xml.
// Episode 2, 03:57 and 04:37: both first cards have 16 HP.
// Damage reduction, limits and all unobserved payouts are local rules.
const loot=(xp,bands,coins,orders)=>Object.freeze({xp,bands,coins,orders});
const prize=(won,lost)=>Object.freeze({won,lost});
export const TOWER_RULES=Object.freeze({version:1,provenance:'local-authoritative-tower-rules',scene:'tower1F',floor:1,
 fightType:0,yinweiBagType:2,minTurnMs:400,maxTurns:60,expiryMs:1200000,defendDamage:4,defendedDamage:1,focusHeal:14,
 growth:Object.freeze({policy:'daily-first-per-target-outcome',version:1,requiresAttack:true,dayOffsetMinutes:480}),
 missionPolicy:'local-mission3-guard-bound-target1000-typed-victory'});
const target=(targetId,elementId,name,level,arena,hp,damage,artKey,prizes,stats=null)=>Object.freeze({
 targetId,receiverId:targetId,elementId,name,level,floor:1,scene:'tower1F',arena,artKey,prizes,
 fightType:0,yinweiBagType:2,source:'original-scene-1007-target-directory',
 combat:Object.freeze({maxHp:hp,attackDamage:damage,...stats,provenance:'local-authoritative-tower-rules'})});
export const TOWER_TARGETS=Object.freeze([
 target(1000,'treeM1','小树怪',2,'classroom',16,8,'tree',
  prize(loot(104,1,15,3),loot(0,1,8,1)),{guard:6,attribute:'木',strength:9,agility:4}),
 target(1001,'treeM2','小树怪',4,'citygate',16,9,'tree',
  prize(loot(119,3,115,7),loot(0,2,93,5)),{guard:8,attribute:'火',strength:9,agility:7}),
 target(1002,'treeM3','小树怪',6,'palace',56,9,'tree',prize(loot(132,4,140,9),loot(0,2,58,4))),
 target(1003,'treeM4','小树怪',8,'undersea',68,11,'tree',prize(loot(144,5,160,11),loot(0,2,65,5))),
 target(1004,'towerBoss1','护目战神',10,'palace',80,13,'boss',prize(loot(168,6,200,15),loot(0,3,80,6)))]);
export const TOWER_TARGET_BY_ID=new Map(TOWER_TARGETS.map(value=>[value.targetId,value]));
export function towerCatalog(){return {rules:structuredClone(TOWER_RULES),targets:TOWER_TARGETS.map(value=>structuredClone(value)),
 source:{identity:'original-play/xmls/scene/1007.xml',entry:'SceneBuilder.type_monster:haveJob/loadFightReady(receiverId,fightType=0,yinweiBagType=2)',
  combat:'episode2-first-two-cards-and-selected-outcomes-local-balance',observedArenas:[{targetId:1000,arena:'classroom'},{targetId:1001,arena:'citygate'}]}};}
