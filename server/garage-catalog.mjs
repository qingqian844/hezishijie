export const GARAGE_RULES=Object.freeze({provenance:'local-rebuilt-v1',maxLevel:25,maxResource:1000000,trainMs:60000,trainXp:20,trainGarageXp:10,quickCrystals:1,crystalPrice:20,wrenchPrice:1,energyPack:1000,energyPrice:20,equipmentMs:60000,equipmentEnergy:500,equipmentGarageXp:5,raceMs:30000,raceEnergy:200,raceExpiryMs:900000,maxDailyRaceRewards:20});
export const GARAGE_STARTER=Object.freeze({car:{id:'appleCar',name:'苹果车',image:'/legacy/UI/garage/native-reference/apple-car-v1.png'},toolboxes:1,wrenches:30,energy:5000});
// Episode 1, 10:33–11:44: card hover text and both reward animations.
export const GARAGE_LESSONS=Object.freeze({
 training:Object.freeze({wrenches:2,energy:300}),
 racing:Object.freeze({wrenches:3,energy:150})
});
// Names, requirements and rewards are readable in recording batch i. The
// original dedicated task IDs/config are missing: these IDs are local stable IDs.
export const GARAGE_TASKS=Object.freeze([
 {id:'garage-first-output',name:'初来乍到',description:'去收取一次简易工具箱产出，工具箱在车库左下方',objective:'收取1次工具箱产出',target:1,sourceFrame:'0712-i11.jpg',reward:{energy:200,garageXp:5,wrenches:3}},
 {id:'garage-energy-output',name:'白手起家',description:'收取1次能量设备气泡吧',objective:'收取1次能量设备产出',target:1,sourceFrame:'0723-i14.jpg / 0736-i17.jpg',reward:{energy:210,garageXp:6,wrenches:3}},
 {id:'garage-collect-five',name:'颗粒归仓[1星]',description:'设备的产出，记得要及时收获哦！点一下设备上的气泡就能收取啦！',objective:'收取设备5次',target:5,sourceFrame:'0753-i21.jpg',reward:{energy:200,garageXp:20,wrenches:3}}
].map(task=>Object.freeze({...task,reward:Object.freeze(task.reward),provenance:'video-i-observed-local-id'})));
// Lock numbers after LV4 are indistinct in the supplied video. These values,
// mode names/costs, XP curves and race rules are explicit local reconstructions.
export const GARAGE_MODES=Object.freeze([
 {id:'basic',name:'基础训练',garageLevel:1,durationMs:60000,xp:20,wrenches:15,energy:0},
 {id:'corner',name:'弯道训练',garageLevel:4,durationMs:120000,xp:45,wrenches:20,energy:50},
 {id:'speed',name:'速度训练',garageLevel:6,durationMs:180000,xp:70,wrenches:25,energy:100},
 {id:'endurance',name:'耐力训练',garageLevel:9,durationMs:240000,xp:100,wrenches:30,energy:150},
 {id:'combined',name:'综合训练',garageLevel:12,durationMs:300000,xp:130,wrenches:35,energy:200},
 {id:'champion',name:'冠军训练',garageLevel:25,durationMs:360000,xp:180,wrenches:40,energy:250}
]);
export const garageXpForLevel=level=>50*(Math.max(1,Math.min(25,Math.floor(level)))-1)*Math.max(1,Math.min(25,Math.floor(level)));
export function garageLevel(xp){let level=1;while(level<GARAGE_RULES.maxLevel&&xp>=garageXpForLevel(level+1))level++;return level;}
export function garageCarStats(level){return{speed:40+level*2,acceleration:20+level,handling:30+level};}
export function garageCatalog(){return{version:2,rules:{...GARAGE_RULES},lessons:GARAGE_LESSONS,starter:{...GARAGE_STARTER},modes:GARAGE_MODES.map(m=>({...m})),tasks:GARAGE_TASKS.map(task=>({...task,reward:{...task.reward}})),sources:{gift:'video 0611-r9',basicTraining:'0647-r18 1 minute; 0659-r21 experience +20',quickFinish:'episode 1 10:55, one egg crystal; optional',locks:'0643-r17 six modes; later lock numbers indistinct',race:'0623-r12 race guide; original race algorithm unavailable',tasks:'i frames 0712/0723/0736/0753: task names, 1/1/5 collection targets, 200/210/200 energy, 5/6/20 garage XP, 3 wrenches each; dedicated source IDs unavailable'},reconstructed:['mode ids/names, later lock levels and costs','garage/car XP curve and statistics','supply prices, no wrench deduction on the first guided lap inferred from final balances, tutorial gates and race timing','equipment production time and reward','single-player race timing, NPC performance and rewards','task IDs, sequential fresh collection counters and current toolbox standing in for energy equipment; no source equipment ID assigned']};}
