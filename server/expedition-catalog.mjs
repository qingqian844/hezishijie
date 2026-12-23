// The six green stops are visible at E2 08:01 and E3 14:56. The scene XML
// links a public hub to a fubenType, not directly to the mission tower.
// The forest's item descriptions say 侏罗森林; its actual gate is 远古地洞.
// Combat costs, gate effects and XP are local, not recovered server values.
import {raidCatalog} from './expedition-raids.mjs';
import {yellowMaskPool,envoyMask,decemberMasks} from './kunta-masks.mjs';
const grades=['普通','优良','精致','稀有','传说','史诗'];
const gates=[
 {id:1,name:'突击',hint:'每次攻击多造成 2 点伤害'},
 {id:2,name:'坚韧',hint:'本场体力上限增加 16 点'},
 {id:3,name:'反击',hint:'本场格挡不受伤，反击造成 4 点伤害'},
 {id:4,name:'凝神',hint:'本场凝神额外恢复 24 点体力'}
];
const rules={version:1,source:'local-expeditions-v1',energy:5,expiryMs:1200000,minTurnMs:400,
 maxTurns:60,defendDamage:3,defendedDamage:1,focusHeal:14};
// Each row preserves the non-contiguous type_62 item identities in depth
// order, NOT document order. The old 999999 price is not a purchase price.
const routes=[
 [1,'boxSchool','教学楼',1054,'firefly','classroom','萤火虫',[62072022,62072003,62072023,62072024,62072025,62072026]],
 [5,'boxSchool','实验楼',1062,'gas','classroom','氟利昂',[62072032,62072006,62072033,62072034,62072035,62072036]],
 [2,'illusionSwamp','蘑菇沼泽',1058,'mushroom','temple','幻彩蘑菇',[62072027,62072005,62072028,62072029,62072030,62072031]],
 [3,'illusionSwamp','毒蝎巢穴',1059,'scorpion','fortress','紫尾蝎',[62072037,62072038,62072007,62072039,62072040,62072041]],
 [11,'illusionSwamp','野蛮花园',1070,'flytrap','temple','馋嘴食人花',[62072072,62072016,62072073,62072074,62072075,62072076]],
 [4,'gravelDesert','热刺迷城',1061,'cactus','fortress','仙人守卫',[62072042,62072043,62072008,62072044,62072045,62072046]],
 [7,'gravelDesert','龙骨沙丘',1065,'vulture','temple','大嘴秃鹫',[62072057,62072058,62072012,62072059,62072060,62072061]],
 [12,'gravelDesert','荒芜之地',1071,'wolf','fortress','沙漠巨狼',[62072077,62072078,62072017,62072079,62072080,62072081]],
 [6,'deepSea','诺亚遗迹',1064,'crab','underwater','螃蟹将军',[62072047,62072048,62072049,62072010,62072050,62072051]],
 [13,'deepSea','迷失隧道',1072,'hammerhead','underwater','锤头狂鲨',[62072082,62072083,62072084,62072019,62072085,62072086]],
 [10,'deepSea','海底神殿',1069,'octopus','underwater','大嘴章鱼',[62072067,62072068,62072069,62072014,62072070,62072071]],
 [8,'jurassicForest','远古地洞',1067,'chief','temple','部落酋长',[62072052,62072053,62072054,62072011,62072055,62072056]],
 [14,'jurassicForest','荆棘虫谷',1073,'beetle','fortress','装甲独角仙',[62072087,62072088,62072089,62072090,62072020,62072091]],
 [9,'blackHole','发条星球',1068,'captain','fortress','好奇号舰长',[62072062,62072063,62072064,62072065,62072013,62072066]]
].map(([id,scene,name,sourceId,art,arena,enemy,items])=>({id,scene,name,sourceId,art,arena,enemy,items}));
// itemList.xml, type_62: six grades share one observation for each find.
const observations={
 62072022:'装满一瓶就能照亮整间屋子。',
 62072027:'小心对待美丽的蘑菇。',
 62072037:'针一样蝎尾剧毒无比。',
 62072042:'上了年纪的仙人掌。',
 62072032:'臭氧层的头号杀手。',
 62072047:'横行霸道的海底将军。',
 62072057:'据说能吃下一头恐龙的大胃王。',
 62072052:'对恐龙岛了如指掌的酋长。',
 62072062:'太空里没有他不知道的事情。',
 62072067:'嘴大吃四方啊吃四方。',
 62072072:'有着啥都能咽下去的好胃口。',
 62072077:'沙漠环境提升了狼的野性。',
 62072082:'头顶大锤无人能挡。',
 62072087:'能掀起千金重物的大角。'
};
// XML type 9 receiver IDs. Unreadable labels use descriptive local names.
const sentries=[
 [1072,'boxSchool','怪学生','student','classroom'],
 [1073,'boxSchool','教导主任','teacher','classroom'],
 [1512,'boxSchool','外语老师','english','classroom'],
 [1513,'boxSchool','数学老师','math','classroom'],
 [1106,'illusionSwamp','菜蘑菇','mushroom','temple'],
 [1107,'illusionSwamp','幻彩蘑菇','mushroom','temple'],
 [1176,'gravelDesert','仙人球','ball','fortress'],
 [1177,'gravelDesert','仙人守卫','cactus','fortress'],
 [1241,'deepSea','虾兵','shrimp','underwater'],
 [1242,'deepSea','螃蟹将军','crab','underwater'],
 [1276,'jurassicForest','部落勇士','warrior','temple'],
 [1277,'jurassicForest','部落酋长','chief','temple']
].map(([id,scene,name,art,arena])=>({id,scene,name,art,arena,enemy:name,items:[]}));
// July 2011 event. These local IDs do not consume a dungeon or a tower floor.
const turbans=[
 [2301,'6','张梁','zhangliang',1],
 [2302,'pyramid','张角','zhangjiao',6],
 [2303,'termitarium','张宝','zhangbao',3]
].map(([id,scene,name,art,level])=>({id,scene,name,art,level,arena:'meadow',enemy:name,items:[],maskPool:yellowMaskPool}));
// 5068 117145. The two habitat names and enemy are documented. These
// local ids and five stones per win are separate from tower floor three.
const pumice=[[2401,'gravelDesert','fortress'],[2402,'illusionSwamp','temple']]
 .map(([id,scene,arena])=>({id,scene,arena,name:'浮石小怪',enemy:'浮石小怪',items:[],art:'pumice',stones:5}));
const directory=new Map([...routes,...sentries,...turbans,...pumice].map(row=>[row.id,row]));
const habitats={boxSchool:'盒子校园',illusionSwamp:'迷幻沼泽',gravelDesert:'砂砾荒漠',
 deepSea:'深蓝海底',jurassicForest:'侏罗森林',blackHole:'黑洞',
 '6':'吐哈拉沙漠',pyramid:'金字塔',termitarium:'白蚁窝'};
function target(row,depth){
 const {id,scene,name,enemy,art,arena}=row;
 const field=depth===0,heavy=['teacher','chief','crab','cactus','captain','beetle'].includes(art);
 const itemId=row.items[depth-1]??null,grade=grades[depth-1]??null;
 const maxHp=row.maskPool?20+row.level*5:field?(heavy?34:25):22+depth*7+(heavy?6:0);
 const attackDamage=row.maskPool?4+row.level:field?(heavy?7:5):4+depth;
 const guard=row.maskPool?Math.floor(row.level/4):field?0:Math.floor((depth-1)/2);
 return {id,scene,name:enemy,area:name,art,arena,depth,itemId,grade,
  ...(row.stones?{stones:row.stones}:{}),
  key:field?'sentry:'+id:'item:'+itemId,xp:field?10:10+depth*5,
  ...(row.maskPool?{maskPool:row.maskPool,envoyMask:envoyMask.itemId,decemberMasks:decemberMasks[id]}:field?{}:{bossMask:'mask:boss-'+id+'-'+depth}),
  level:row.level??(field?(heavy?4:2):depth*2),combat:{maxHp,attackDamage,guard,strength:attackDamage,agility:6+depth,attribute:'普通'}};
}
export function expeditionTarget(id,depth){
 const row=directory.get(id);
 if(!row||!Number.isInteger(depth)||depth<(row.items.length?1:0)||depth>row.items.length)return null;
 return target(row,depth);
}
export function expeditionStages(id){
 const row=directory.get(id);
 return row.items.length?row.items.map((_,i)=>target(row,i+1)):[target(row,0)];
}
// 7k7k 561377 (2013-01-31). Advice for the six-stage map only.
// The other four areas are unlisted. Never gate fights or gear on this value.
const maskAdvice={1:21,5:21,2:23,11:23,3:23,7:25,12:25,10:27,9:29,14:29};
export function expeditionCatalog(){
 const areas=[...directory.values()].map(row=>{
  const {id,scene,name,sourceId,art,items}=row;
  return {id,scene,name,sourceId:sourceId??null,art,field:!items.length,...(row.maskPool?{maskPool:row.maskPool}:{}),...(items.length?{observation:observations[items[0]]}:{}),
   ...(maskAdvice[id]?{recommendedLevel:maskAdvice[id]}:{}),
   stages:expeditionStages(id)};
 });
 return structuredClone({rules,gates,habitats,areas,raids:raidCatalog()});
}
export function expeditionRules(gate){
 if(!Number.isInteger(gate)||gate<0||gate>gates.length)return null;
 return {...rules,defendDamage:gate===3?4:rules.defendDamage,defendedDamage:gate===3?0:rules.defendedDamage,
  focusHeal:gate===4?rules.focusHeal+24:rules.focusHeal};
}

// 14 × 6 is a local mapping of the event's 84 masks onto the existing
// recorded finds, not a claim that the old server used these IDs or stats.
export const bossMasks=Object.freeze(routes.flatMap(row=>row.items.map((_,index)=>{
 const t=target(row,index+1);
 const n=t.depth,stamina=2+2*Math.floor(n/2);
 const strength=(row.id+n)%3===0?0:1,agility=n>=4||!strength?1:0;
 const bonus=['体力 +'+stamina,strength?'力量 +1':'',agility?'敏捷 +1':''].filter(Boolean).join('、');
 return Object.freeze({itemId:t.bossMask,name:t.name+'面具 · '+t.grade,type:'mask',levelReq:1,
  bonuses:Object.freeze({stamina,strength,agility}),artKey:'mask-boss-'+t.id+'-'+n,
  description:t.area+'第 '+n+' 关 · '+bonus+'。',provenance:'local-reconstruction',originalItemId:null});
})));
