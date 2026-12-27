import {SNOW_MODELS} from './garage-snow.mjs';
import {CLASSIC_CARS} from './garage-models.mjs';
import {GARAGE_STATIONS} from './garage-stations.mjs';
import {GARAGE_COURSE} from './garage-course.mjs';
import {FRIEND_CHARMS,DREAM_WINGS} from './garage-charms.mjs';
export const GARAGE_RULES=Object.freeze({provenance:'local-rebuilt-v1',maxLevel:50,maxCarLevel:100,maxResource:1000000,trainMs:60000,trainXp:20,trainGarageXp:10,quickCrystals:1,crystalPrice:20,wrenchPrice:1,energyPack:1000,energyPrice:20,equipmentMs:60000,equipmentEnergy:4,equipmentGarageXp:1,raceMs:30000,raceEnergy:200,raceExpiryMs:900000,maxDailyRaceRewards:20});
// 1011.xml asks for participation. The recorded five-lane lesson shows a
// lightning bubble; checkpoints and timing below are our playable rules.
export const GARAGE_RALLY=Object.freeze({
  id:'local-rally-v1',stages:Object.freeze(['车站直道','海滩弯道','山顶冲刺']),
  firstMs:2500,intervalMs:7800,windowMs:6000,bonusMs:1200
});
// Episode 1: Fanbupa and six locked slots. Later opponents and progression
// are a local ladder, separate from both the race tutorial and weekly trials.
export const GARAGE_CHALLENGE=Object.freeze({
  id:'local-challenge-v1',advancePlace:3,
  drivers:Object.freeze([
    ['fanbupa','烦不怕','fanbupa-classic'],['agua','阿瓜','agua-classic'],
    ['baoyilong','包一笼','baoyilong-classic'],['qiangqiang','小马枪枪','qiangqiang-classic'],
    ['louis88','路易88','louis88'],['momo','MOMO','momo'],['hulu','呼噜大侠','hulu-classic']
  ].map(([id,name,portrait])=>Object.freeze({id,name,portrait:portrait+'.png'})))
});
export const GARAGE_STARTER=Object.freeze({car:{id:'appleCar',name:'苹果车',image:'/legacy/UI/garage/native-reference/apple-car-v1.png'},toolboxes:1,wrenches:30,energy:5000});
// The item list confirms names and series, not the exchange terms. A catalogue
// price of 999999 was a placeholder. No wallet or membership is involved here.
export const GARAGE_CAPACITY=60;
export const ICE_CREAM_CARS=Object.freeze([
 ['41000099','冰淇淋',1000,0],['41000100','冰淇淋甜筒',0,2],
 ['41000101','水果冰淇淋',0,4],['41000102','奶油冰淇淋',0,6],['41000103','美味冰淇淋',0,8]
].map(([id,name,energy,scoops])=>Object.freeze({
 id,name,energy,scoops,image:'/legacy/UI/garage/icecream/'+id+'-v1.svg',
 series:'冰淇淋系列',provenance:'local-exchange-v1'
})));
// E1 12:45 shows an empty tray and names friend PK as one source.
// Permanent palettes, unlock thresholds and free fitting are local rules.
export const GARAGE_PAINTS=Object.freeze([
 {id:'ocean',name:'海浪蓝',races:1},{id:'berry',name:'草莓红',races:2},{id:'grape',name:'葡萄紫',races:3}
].map(Object.freeze));
// 7k7k 176850 and 506887: 14 cars, nine colours, initially grey.
// 5068 110237 mentions the spray gun. Grey counting as one colour,
// the five new shades and free use are local. Keep the PK tray unchanged.
export const GARAGE_SPRAY_PAINTS=Object.freeze([
 ['gray','灰色'],['sun','阳光黄'],['leaf','嫩叶绿'],['orange','橙子橙'],['rose','桃花粉'],['mint','薄荷青']
].map(([id,name])=>Object.freeze({id,name,races:0})).concat(GARAGE_PAINTS));
// Episode 1, 10:33–11:44: card hover text and both reward animations.
export const GARAGE_LESSONS=Object.freeze({
 training:Object.freeze({wrenches:2,energy:300}),
 racing:Object.freeze({wrenches:3,energy:150})
});
// E1 12:02–12:15: normal tire on the LV2 unlock card and the floor.
export const GARAGE_TIRE=Object.freeze({id:'ordinaryTire',name:'普通轮胎',level:2,price:800,intervalMs:300000,energy:12,garageXp:3});
// The first task unlocks LV2 even when the legacy XP curve has not reached
// that threshold. Do not rescale accumulated XP, car levels or higher unlocks.
export function garageBuildingLevel(data){
 const firstDone=Array.isArray(data.tasks?.claims)&&data.tasks.claims.some(row=>row?.taskId===GARAGE_TASKS[0].id);
 return Math.max(garageLevel(data.xp),firstDone?GARAGE_TIRE.level:1);
}
// Names, requirements and rewards are readable in recording batch i. The
// original dedicated task IDs/config are missing: these IDs are local stable IDs.
export const GARAGE_TASKS=Object.freeze([
 {id:'garage-first-output',name:'初来乍到',description:'去收取一次简易工具箱产出，点右侧红色工具箱上方的闪电气泡。',source:'simpleToolbox',objective:'收取1次工具箱产出',target:1,sourceFrame:'0712-i11.jpg',reward:{energy:200,garageXp:5,wrenches:3}},
 {id:'garage-energy-output',name:'白手起家',description:'收取1次轮胎设备气泡吧，去市场的设备里，可以买到轮胎。',source:GARAGE_TIRE.id,objective:'收取1次轮胎设备产出',target:1,sourceFrame:'0723-i14.jpg / 0736-i17.jpg',reward:{energy:210,garageXp:6,wrenches:3}},
 {id:'garage-collect-five',name:'颗粒归仓[1星]',description:'设备的产出，记得要及时收获哦！点一下设备上的气泡就能收取啦！',objective:'收取设备5次',target:5,sourceFrame:'0753-i21.jpg',reward:{energy:200,garageXp:20,wrenches:3}}
].map(task=>Object.freeze({...task,reward:Object.freeze(task.reward),provenance:'video-i-observed-local-id'})));
// 2012-07-27, article 504581: the second list has one and two stars.
// Only the single-star numbers can be read at 12:33 of episode 1.
// Keep the original three recorded tasks intact. This extension doubles
// the final card locally and starts only after its original receipt.
export const GARAGE_TWO_STAR=Object.freeze({
 id:'garage-collect-ten',name:'颗粒归仓[2星]',target:10,
 description:'一星领奖后再收十次。工具箱、轮胎和市场设备都算。',
 objective:'收取设备10次',provenance:'local-two-star',
 reward:Object.freeze({energy:400,garageXp:40,wrenches:6})
});
// Lock numbers after LV4 are indistinct in the supplied video. These values,
// mode names/costs, XP curves and race rules are explicit local reconstructions.
// 5068, 108926. The names and factors are recorded. Choosing a uniform
// draw at settlement and rounding a fractional XP point down are local.
export const GARAGE_INCIDENTS=Object.freeze([
 {id:'cheer',name:'情绪高昂',tenths:25},
 {id:'accident',name:'交通事故',tenths:7},
 {id:'control',name:'交通管制',tenths:8},
 {id:'clear',name:'道路通畅',tenths:15},
 {id:'energy',name:'充满活力',tenths:20}
].map(Object.freeze));
export function trainingIncident(baseXp,random){
 const event=GARAGE_INCIDENTS[random(0,GARAGE_INCIDENTS.length)];
 return {xp:Math.floor(baseXp*event.tenths/10),incident:{...event,baseXp}};
}
export const GARAGE_MODES=Object.freeze([
 {id:'basic',name:'基础训练',garageLevel:1,durationMs:60000,xp:20,wrenches:15,energy:0},
 {id:'corner',name:'弯道训练',garageLevel:4,durationMs:120000,xp:45,wrenches:20,energy:50},
 {id:'speed',name:'速度训练',garageLevel:6,durationMs:180000,xp:70,wrenches:25,energy:100},
 {id:'endurance',name:'耐力训练',garageLevel:9,durationMs:240000,xp:100,wrenches:30,energy:150},
 {id:'combined',name:'综合训练',garageLevel:12,durationMs:300000,xp:130,wrenches:35,energy:200},
 {id:'champion',name:'冠军训练',garageLevel:25,durationMs:360000,xp:180,wrenches:40,energy:250}
]);
// Keep the old XP thresholds intact. The garage stops at 50, cars at
// 100. XP continues to accumulate in old and new saves even at the cap.
export function garageXpForLevel(level){
 const value=Math.max(1,Math.min(GARAGE_RULES.maxCarLevel,Math.floor(level)));
 return 50*(value-1)*value;
}
function levelFor(xp,max){
 let level=1;
 while(level<max&&xp>=garageXpForLevel(level+1))level++;
 return level;
}
export const garageLevel=xp=>levelFor(xp,GARAGE_RULES.maxLevel);
export const garageCarLevel=xp=>levelFor(xp,GARAGE_RULES.maxCarLevel);
export function carProgress(xp){
 const level=garageCarLevel(xp),floor=garageXpForLevel(level),max=level===GARAGE_RULES.maxCarLevel;
 const next=max?floor:garageXpForLevel(level+1);
 return {level,experienceToNextLevel:max?0:next-xp,experienceInLevel:xp-floor,levelSpan:next-floor};
}
export function garageCarStats(level,tier=0){return{speed:40+level*2+tier*2,acceleration:20+level+tier,handling:30+level+tier};}
export function garageCatalog(){return{version:2,rules:{...GARAGE_RULES},rally:GARAGE_RALLY,challenge:GARAGE_CHALLENGE,course:GARAGE_COURSE,stations:GARAGE_STATIONS,classicCars:CLASSIC_CARS,snowSeries:SNOW_MODELS,iceCream:{offers:ICE_CREAM_CARS,maxCars:GARAGE_CAPACITY,cropId:'22000049'},lessons:GARAGE_LESSONS,paints:GARAGE_PAINTS,sprayPaints:GARAGE_SPRAY_PAINTS,charms:FRIEND_CHARMS,shopCharm:DREAM_WINGS,tire:GARAGE_TIRE,starter:{...GARAGE_STARTER},incidents:GARAGE_INCIDENTS.map(row=>({...row})),modes:GARAGE_MODES.map(m=>({...m})),tasks:GARAGE_TASKS.map(task=>({...task,reward:{...task.reward}})),sources:{incidents:'5068 108926: five named training effects and XP multipliers',gift:'video 0611-r9',basicTraining:'0647-r18 1 minute; 0659-r21 experience +20',quickFinish:'episode 1 10:55, one egg crystal; optional',locks:'0643-r17 six modes; later lock numbers indistinct',race:'0623-r12 race guide; original race algorithm unavailable',tasks:'i frames 0712/0723/0736/0753: task names, 1/1/5 collection targets, 200/210/200 energy, 5/6/20 garage XP, 3 wrenches each; dedicated source IDs unavailable'},reconstructed:['optional incident mode, equal odds, whole XP rounded down','mode ids/names, later lock levels and costs','garage/car XP curve and statistics','supply prices, no wrench deduction on the first guided lap inferred from final balances, tutorial gates and race timing','toolbox interval, first task garage level floor, immediate starter equipment output after completing both lessons','single-player race timing, NPC performance and rewards','five-car rally, 3 timing windows, shared daily reward cap','challenge ladder after Fanbupa, top-three progression, timing','local task and equipment IDs; each new task counts fresh collections only; the second star doubles the first locally','ice cream series illustrations and one-per-model exchange for energy or harvested scoops']};}
