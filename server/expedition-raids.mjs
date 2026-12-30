// 2012-09-13 5068 113136 (entry), 7k7k 532286 (roster) and 528968
// (chests). 7k7k 528982 names the desert route, its foes and fees.
// 5068 114351 describes the two underwater enemies, air, clam and mask.
// The October clockwork bear (5068 116274) precedes the six collectible
// grades. 7k7k 535835 gives the octopus fight, chest and mask. Keep the original recommended range as an annotation only.
// Order, combat values, air timing, chest contents and durable entry are local.
// Keep this progression separate from the six XML collectible grades.
import {ApiError} from './auth.mjs';
import {checkLabTerms} from './kunta-lab-brave.mjs';

// 7k7k 581873: four playground guards, then the two school buildings.
// 528968 lists the September teaching bosses, masks and recommended level.
// Ordering and fees kept separate from the later six collectible grades.
const schoolGuards=[1073,1512,1513,1072];
const routes=[
 {id:1,name:'守卫教学楼',scene:'boxSchool',arena:'classroom',orders:25,energy:15,
  campus:{guards:schoolGuards,round:2,range:'20–25'},
  reward:{itemId:'64000003',name:'糖果纸',quantity:3},
  enemies:[['脑电波怪','pulse',{prizeMask:'mask:pulse'}],['知了了','cicada',{prizeMask:'mask:cicada'}],
   ['萤火虫','firefly',{prizeMask:'mask:boss-1-1'}]]},
 // 7k7k 530061: four listed opponents, parcel and Freon mask. The
 // playground wins apply to both buildings, not to their individual fees.
 {id:5,name:'夺回实验楼',scene:'boxSchool',arena:'classroom',orders:25,energy:15,
  campus:{guards:schoolGuards,round:3,range:'25–30',maskName:'氟利昂面具'},
  reward:{itemId:'64000008',name:'积木块',quantity:3},mask:'mask:boss-5-1',
  enemies:[['二氧化碳','carbon'],['硫化氢','sulfur'],['笑气','giggle'],['小偷','thief']]},
 {id:3,name:'勇闯毒蝎巢穴',scene:'illusionSwamp',arena:'fortress',requires:2,orders:50,energy:50,
  reward:{itemId:'64000006',name:'五色叶',quantity:3},
  enemies:[['白蝎子','ivory'],['巨蝎守卫','sentinel'],['红蝎子','ember'],['黑尾蝎子','onyx'],['彩虹毒蝎','prism']]},
 {id:4,name:'突袭火焰山',scene:'gravelDesert',arena:'fortress',requires:null,orders:50,energy:30,
  reward:{itemId:'64000007',name:'钻石砂',quantity:3},
  enemies:[['仙人球','ball'],['秃仙人掌','bald'],['倒刺仙人掌','barbed'],['钢盔仙人掌','helmet'],['机甲仙人掌','mecha']]},
 {id:6,name:'夺回诺亚遗迹',scene:'deepSea',arena:'underwater',requires:null,orders:0,energy:0,
  oxygen:{initialMs:36000,periodMs:12000,openMs:7000,bonusMs:12000,limit:3},
  reward:{itemId:'64000009',name:'玻璃珠',quantity:3},
  mask:'mask:boss-6-1',enemies:[['蟹将','crab'],['深海虾兵','shrimp']]},
 {id:9,name:'挑战发条芭蕾熊',scene:'blackHole',arena:'fortress',requires:null,orders:0,energy:0,
  reward:{itemId:'64000008',name:'积木块',quantity:3},mask:'mask:boss-9-1',
  boss:{stars:4,range:'70–75',maskName:'好奇号舰长面具'},
  enemies:[['发条芭蕾熊','clockbear',{level:14,xp:45,
   combat:{maxHp:106,attackDamage:12,guard:2,strength:12,agility:13,attribute:'普通'},
   counterSkill:{name:'凌空跳踢',period:3,bonus:14}}]]},
 {id:10,name:'挑战大嘴章鱼',scene:'deepSea',arena:'underwater',requires:null,orders:0,energy:0,
  reward:{itemId:'64000010',name:'蝴蝶贝',quantity:3},mask:'mask:boss-10-1',
  boss:{stars:4,range:'55–60',maskName:'大嘴章鱼面具'},
  enemies:[['大嘴章鱼','octopus',{level:11,xp:40,
   combat:{maxHp:101,attackDamage:11,guard:1,strength:11,agility:10,attribute:'水'}}]]},
 // 5068 115591 gives the flock, recommended level and mask. The three
 // encounters, order and materials are local, separate from the six grades.
 {id:7,name:'勇闯龙骨沙丘',scene:'gravelDesert',arena:'temple',requires:null,orders:0,energy:0,
  reward:{itemId:'64000007',name:'钻石砂',quantity:3},mask:'mask:boss-7-1',
  dune:{range:'45–50',maskName:'大嘴秃鹫面具'},
  enemies:[['沙羽秃鹫','sandwing'],['赤领秃鹫','redruff'],['大嘴秃鹫','vulture']]},
 // 5068 115592: chief first, then four named spiders and a chance at the
 // chief mask. Progress on the later six grades cannot replace the sentry.
 {id:8,name:'勇闯远古地洞',scene:'jurassicForest',arena:'temple',requires:1277,orders:0,energy:0,
  reward:{itemId:'64000005',name:'怪青木',quantity:3},mask:'mask:boss-8-1',
  cave:{range:'60–65',maskName:'部落酋长面具'},
  enemies:[['草蜘蛛','meadow'],['毛足蜘蛛','tuft'],['绿毒蜘蛛','venom'],['火纹蜘蛛','blaze']]}
];
const raids=routes.map(({id,name,scene,arena,enemies,...terms})=>({
 id,name,scene,...terms,stages:enemies.map(([enemy,art,traits],i)=>{
  const depth=i+1,attackDamage=5+depth;
  return {id,scene,name:enemy,area:name,art,arena,depth,raid:true,key:'raid:'+id+':'+depth,
   xp:10+depth*5,level:2+depth*2,combat:{maxHp:26+depth*8,attackDamage,guard:Math.floor(depth/2),
    strength:attackDamage,agility:7+depth,attribute:'普通'},...traits};
 })
}));
export const raidCatalog=()=>structuredClone(raids);
export const raidFor=id=>raids.find(r=>r.id===id);
const fail=(key,text,status=409)=>{throw new ApiError(status,'EXPEDITION_'+key,text);};
export function validateRaid(body){
 checkLabTerms(body);
 const spec=raidFor(body.areaId);
 if(!spec||body.scene!==spec.scene||!Number.isSafeInteger(body.server)||body.server<1||
    !Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0||body.confirmed!==true)
  fail('RAID_CONFIRM','请先核对副本、站台和操作。',400);
 if(body.action==='startRaid'&&(spec.oxygen?body.airMs!==spec.oxygen.initialMs:Object.hasOwn(body,'airMs')))
  fail('RAID_AIR','请重新确认随身氧气。',400);
 if(body.action==='startRaid'&&(!Number.isSafeInteger(body.depth)||body.depth<1||body.depth>spec.stages.length||
   ![1,2,3,4].includes(body.gate)||![0,spec.orders].includes(body.orders)||![0,spec.energy].includes(body.energy)))
  fail('RAID_TERMS','请核对入口、对手和入场消耗。',400);
}
export function enterRaid(state,body,time,prerequisite,spendEnergy){
 const spec=raidFor(body.areaId),progress=state.raids?.[spec.id];
 if((spec.requires||spec.campus)&&!prerequisite?.length)throw Error('Missing raid prerequisite');
 const missing=!progress&&prerequisite?.find(t=>!Object.hasOwn(state.explored??{},t.key));
 if(missing)fail('RAID_LOCKED',missing.depth===0?'请先击败'+missing.name+'。':'请先通关'+missing.area+'。');
 const review=spec.id===5&&Object.hasOwn(body,'braveHp')&&progress?.wins.length===4&&!progress.lab;
 const index=review?3:progress?.wins.length??0;
 if(index>=spec.stages.length)fail('RAID_COMPLETE','本次探险已通关，请查看宝箱。');
 if(body.depth!==index+1)fail('RAID_DEPTH','对手有变化，请重新打开地图。');
 const orders=progress?0:spec.orders,energy=progress?0:spec.energy;
 if(body.orders!==orders||body.energy!==energy)fail('RAID_PRICE','入场消耗已变化，请重新核对。');
 if(!progress){
  if(!Number.isSafeInteger(state.secretOrders??0)||(state.secretOrders??0)<orders)
   fail('RAID_ORDERS','密令不足，可到道场挑战其他隐卫收集。');
  if(energy)spendEnergy(state,time,energy);
  if(orders)state.secretOrders-=orders;
  (state.raids??={})[spec.id]={enteredAt:time,orders,energy,wins:[],chest:null};
 }
 return {orders,energy,target:structuredClone(spec.stages[index])};
}
export function winRaidStage(state,target,record,time){
 const progress=state.raids?.[target.id],spec=raidFor(target.id);
 if(!progress||spec?.stages[progress.wins.length]?.key!==target.key||progress.chest)
  fail('RAID_DEPTH','这场探险的进度已变化，请重新打开地图。');
 const win={key:target.key,at:time,receiptId:record.id,xpAdded:record.xpAdded};
 if(record.drop)win.drop=record.drop;
 if(record.dungeonXp)win.dungeonXp=record.dungeonXp;
 progress.wins.push(win);
 record.raid={depth:target.depth,total:spec.stages.length,complete:progress.wins.length===spec.stages.length};
}
export function openRaidChest(state,id,time,drawMask){
 const progress=state.raids?.[id],spec=raidFor(id);
 if(!progress||progress.wins.length!==spec.stages.length||!spec.stages.every((s,i)=>progress.wins[i]?.key===s.key))
  fail('RAID_INCOMPLETE','先击败副本中的全部对手。');
 if(progress.chest)fail('RAID_TAKEN','宝箱已经打开，奖励可在法宝合成里查看。');
 progress.chest={...spec.reward,claimedAt:time};
 if(spec.mask)drawMask(spec.mask,progress.chest);
 return {areaId:id,...progress.chest};
}

export function bringOxygen(b,rules){
 b.oxygen={...rules,count:0,lastWindow:0};
 b.expiresAt=b.startedAt+rules.initialMs;
}
// Windows are numbered from 1, measured from this battle's start. Issuing
// an oxygen pack neither advances a combat turn nor reopens a spent window.
export function takeOxygen(b,window,time){
 const o=b.oxygen;
 if(!o||!b.target.raid||!raidFor(b.target.id)?.oxygen)fail('NO_AIR','这里没有氧气包。');
 const elapsed=time-b.startedAt;
 if(elapsed<0||time>=b.expiresAt||window!==1+Math.floor(elapsed/o.periodMs)||elapsed%o.periodMs<o.periodMs-o.openMs)
  fail('CLAM_CLOSED','蚌壳已合上，请等下一次张开。');
 if(window<=o.lastWindow||o.count>=o.limit)fail('AIR_TAKEN','这份氧气已取过。');
 o.count++;o.lastWindow=window;
 b.expiresAt+=o.bonusMs;
 return {expeditionId:b.id,window,count:o.count,bonusMs:o.bonusMs,expiresAt:b.expiresAt};
}
