// Target identity, source levels and floor are recovered from scene/1007.xml.
// Combat numbers, arenas beyond the observed 1000/1001 scenes and settlement
// policy are local rules; they are not the original damage or drop contract.
export const TOWER_RULES=Object.freeze({version:1,provenance:'local-authoritative-tower-rules',scene:'tower1F',floor:1,
 fightType:0,yinweiBagType:2,minTurnMs:400,maxTurns:60,expiryMs:1200000,defendDamage:4,defendedDamage:1,focusHeal:14,
 growth:Object.freeze({xpAdded:0,itemsGranted:Object.freeze([]),worldCoins:0,economicReward:null}),
 missionPolicy:'local-mission3-guard-bound-target1000-typed-victory'});
const target=(targetId,elementId,name,level,arena,hp,damage,artKey)=>Object.freeze({targetId,receiverId:targetId,elementId,name,level,floor:1,scene:'tower1F',arena,artKey,
 fightType:0,yinweiBagType:2,source:'original-scene-1007-target-directory',combat:Object.freeze({maxHp:hp,attackDamage:damage,provenance:'local-authoritative-tower-rules'})});
export const TOWER_TARGETS=Object.freeze([
 target(1000,'treeM1','小树怪',2,'classroom',32,5,'tree'),
 target(1001,'treeM2','小树怪',4,'citygate',44,7,'tree'),
 target(1002,'treeM3','小树怪',6,'palace',56,9,'tree'),
 target(1003,'treeM4','小树怪',8,'undersea',68,11,'tree'),
 target(1004,'towerBoss1','护目战神',10,'palace',80,13,'boss')]);
export const TOWER_TARGET_BY_ID=new Map(TOWER_TARGETS.map(value=>[value.targetId,value]));
export function towerCatalog(){return {rules:structuredClone(TOWER_RULES),targets:TOWER_TARGETS.map(value=>structuredClone(value)),
 source:{identity:'original-play/xmls/scene/1007.xml',entry:'SceneBuilder.type_monster:haveJob/loadFightReady(receiverId,fightType=0,yinweiBagType=2)',
  combat:'local-rules-original-full-stats-and-rewards-unrecovered',observedArenas:[{targetId:1000,arena:'classroom'},{targetId:1001,arena:'citygate'}]}};}
