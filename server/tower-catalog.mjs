import {towerTreasure} from './tower-gear.mjs';

// Target identity, source levels and floor are recovered from scene/1007.xml–1015.xml.
// Episode 2, 03:57 and 04:37: both first cards have 16 HP.
// Damage reduction, limits and all unobserved payouts are local rules.
const loot=(xp,bands,coins,orders)=>Object.freeze({xp,bands,coins,orders});
const prize=(won,lost)=>Object.freeze({won,lost});
export const TOWER_RULES=Object.freeze({version:1,provenance:'local-authoritative-tower-rules',scene:'tower1F',floor:1,
 fightType:0,yinweiBagType:2,minTurnMs:400,maxTurns:60,expiryMs:1200000,defendDamage:4,defendedDamage:1,focusHeal:14,
 growth:Object.freeze({policy:'daily-first-per-target-outcome',version:1,requiresAttack:true,dayOffsetMinutes:480}),
 missionPolicy:'local-mission3-guard-bound-target1000-typed-victory'});
// 7k7k 179311 (8 for mobs, no combat under 5), 179713 (keepers).
// For the two recorded Episode 2 encounters use the observed net costs
// 86 -> 83 -> 80. This does not change the documented entry minimum.
function admission(id,floor){
 const keeper=id%5===4;
 const energy=keeper?10:id<=1001?3:8;
 return Object.freeze({energy,minimum:Math.max(5,energy),orders:keeper?10*(floor+1):0});
}
const target=(targetId,elementId,name,level,arena,hp,damage,artKey,prizes,stats=null)=>Object.freeze({
 targetId,receiverId:targetId,elementId,name,level,floor:1,scene:'tower1F',arena,artKey,prizes,fee:admission(targetId,1),...towerTreasure(1,targetId),
 fightType:0,yinweiBagType:2,source:'original-scene-1007-target-directory',
 combat:Object.freeze({maxHp:hp,attackDamage:damage,...stats,provenance:'local-authoritative-tower-rules'})});
// XML 1008–1015: four regular encounters and one keeper on each floor.
// 1019 lacks an XML level. The floor guide (7k7k 179713) confirms Lv40.
// Opponents' listed levels do not raise the playable level cap of 31.
const upper=[
 [2,1005,'齿轮怪','钢甲螺蛳','cog','snail','金','citygate'],
 [3,1010,'浮石小怪','炽焰罗刹','basalt','flame','火','undersea'],
 [4,1015,'大眼小鬼','大烟呆熊','imp','bear','木','classroom'],
 [5,1020,'闪电怪','黄金鹰眼','spark','eagle','金','palace'],
 [6,1025,'利齿书怪','百变小丑','book','clown','水','classroom'],
 [7,1030,'圣棋怪','利刃将军','bishop','general','土','citygate'],
 [8,1035,'猫头客','黑龙骑士','owl','knight','火','palace'],
 [9,1040,'兔子怪怪','白面赤狐','bunny','fox','木','palace']
].flatMap(([floor,first,regular,keeper,art,bossArt,attribute,arena])=>Array.from({length:5},(_,i)=>{
 const boss=i===4,targetId=first+i,level=(targetId-999)*2,k=floor-2;
 const maxHp=56+k*10+i*4+(boss?14:0),attackDamage=10+k+Math.floor(i/2)+(boss?2:0);
 const guard=1+Math.floor(k/2)+(boss?1:0);
 const gains=loot(68+k*8+i*4+(boss?30:0),boss?3:1,45+k*10+i*5+(boss?40:0),boss?5:2);
 return Object.freeze({targetId,receiverId:targetId,elementId:'towerMob'+targetId,name:boss?keeper:regular,
  level,levelSource:targetId===1019?'guide-179713':'scene',floor,fee:admission(targetId,floor),...towerTreasure(floor,targetId),scene:'tower'+floor+'F',arena,artKey:boss?bossArt:art,
  fightType:0,yinweiBagType:2,source:'original-scene-'+(1006+floor)+'-target-directory',
  prizes:prize(gains,loot(0,0,3,0)),combat:Object.freeze({maxHp,attackDamage,guard,attribute,strength:attackDamage-4,
   agility:9+k+i,provenance:'local-authoritative-tower-rules'})});
}));
export const TOWER_TARGETS=Object.freeze([
 target(1000,'treeM1','小树怪',2,'classroom',16,8,'tree',
  prize(loot(104,1,15,3),loot(0,1,8,1)),{guard:6,attribute:'木',strength:9,agility:4}),
 target(1001,'treeM2','小树怪',4,'citygate',16,9,'tree',
  prize(loot(119,3,115,7),loot(0,2,93,5)),{guard:8,attribute:'火',strength:9,agility:7}),
 target(1002,'treeM3','小树怪',6,'palace',56,9,'tree',prize(loot(132,4,140,9),loot(0,2,58,4))),
 target(1003,'treeM4','小树怪',8,'undersea',68,11,'tree',prize(loot(144,5,160,11),loot(0,2,65,5))),
 target(1004,'towerBoss1','护目战神',10,'palace',80,13,'boss',prize(loot(168,6,200,15),loot(0,3,80,6))),
 ...upper]);
export const TOWER_TARGET_BY_ID=new Map(TOWER_TARGETS.map(value=>[value.targetId,value]));
export function towerCatalog(){return {rules:structuredClone(TOWER_RULES),targets:TOWER_TARGETS.map(value=>structuredClone(value)),
 source:{identity:'original-play/xmls/scene/1007.xml',upperIdentity:'original-play/xmls/scene/1008.xml..1015.xml',entry:'SceneBuilder.type_monster:haveJob/loadFightReady(receiverId,fightType=0,yinweiBagType=2)',
  combat:'episode2-first-two-cards-and-selected-outcomes-local-balance',observedArenas:[{targetId:1000,arena:'classroom'},{targetId:1001,arena:'citygate'}]}};}
