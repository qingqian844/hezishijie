// 2012-09-13 5068 113136 (entry), 7k7k 532286 (roster) and 528968
// (chests). 7k7k 528982 names the desert route, its foes and fees.
// Order, combat values, chest contents and durable entry are local.
// Keep this progression separate from the six XML collectible grades.
import {ApiError} from './auth.mjs';

const routes=[
 {id:3,name:'勇闯毒蝎巢穴',scene:'illusionSwamp',arena:'fortress',requires:2,orders:50,energy:50,
  reward:{itemId:'64000006',name:'五色叶',quantity:3},
  enemies:[['白蝎子','ivory'],['巨蝎守卫','sentinel'],['红蝎子','ember'],['黑尾蝎子','onyx'],['彩虹毒蝎','prism']]},
 {id:4,name:'突袭火焰山',scene:'gravelDesert',arena:'fortress',requires:null,orders:50,energy:30,
  reward:{itemId:'64000007',name:'钻石砂',quantity:3},
  enemies:[['仙人球','ball'],['秃仙人掌','bald'],['倒刺仙人掌','barbed'],['钢盔仙人掌','helmet'],['机甲仙人掌','mecha']]}
];
const raids=routes.map(({id,name,scene,arena,enemies,...terms})=>({
 id,name,scene,...terms,stages:enemies.map(([enemy,art],i)=>{
  const depth=i+1,attackDamage=5+depth;
  return {id,scene,name:enemy,area:name,art,arena,depth,raid:true,key:'raid:'+id+':'+depth,
   xp:10+depth*5,level:2+depth*2,combat:{maxHp:26+depth*8,attackDamage,guard:Math.floor(depth/2),
    strength:attackDamage,agility:7+depth,attribute:'普通'}};
 })
}));
export const raidCatalog=()=>structuredClone(raids);
export const raidFor=id=>raids.find(r=>r.id===id);
const fail=(key,text,status=409)=>{throw new ApiError(status,'EXPEDITION_'+key,text);};
export function validateRaid(body){
 const spec=raidFor(body.areaId);
 if(!spec||body.scene!==spec.scene||!Number.isSafeInteger(body.server)||body.server<1||
    !Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0||body.confirmed!==true)
  fail('RAID_CONFIRM','请先核对副本、站台和操作。',400);
 if(body.action==='startRaid'&&(!Number.isSafeInteger(body.depth)||body.depth<1||body.depth>spec.stages.length||
   ![1,2,3,4].includes(body.gate)||![0,spec.orders].includes(body.orders)||![0,spec.energy].includes(body.energy)))
  fail('RAID_TERMS','请核对入口、对手和入场消耗。',400);
}
export function enterRaid(state,body,time,prerequisite,spendEnergy){
 const spec=raidFor(body.areaId),progress=state.raids?.[spec.id];
 if(spec.requires&&!prerequisite?.length)throw Error('Missing raid prerequisite');
 if(!progress&&prerequisite&&!prerequisite.every(t=>Object.hasOwn(state.explored??{},t.key)))
  fail('RAID_LOCKED','请先通关'+prerequisite[0].area+'。');
 const index=progress?.wins.length??0;
 if(index>=spec.stages.length)fail('RAID_COMPLETE','本次探险已通关，请查看宝箱。');
 if(body.depth!==index+1)fail('RAID_DEPTH','对手有变化，请重新打开地图。');
 const orders=progress?0:spec.orders,energy=progress?0:spec.energy;
 if(body.orders!==orders||body.energy!==energy)fail('RAID_PRICE','入场消耗已变化，请重新核对。');
 if(!progress){
  if(!Number.isSafeInteger(state.secretOrders??0)||(state.secretOrders??0)<orders)
   fail('RAID_ORDERS','密令不足，可到道场挑战其他隐卫收集。');
  spendEnergy(state,time,energy);
  state.secretOrders-=orders;
  (state.raids??={})[spec.id]={enteredAt:time,orders,energy,wins:[],chest:null};
 }
 return {orders,energy,target:structuredClone(spec.stages[index])};
}
export function winRaidStage(state,target,record,time){
 const progress=state.raids?.[target.id],spec=raidFor(target.id);
 if(!progress||spec?.stages[progress.wins.length]?.key!==target.key||progress.chest)
  fail('RAID_DEPTH','这场探险的进度已变化，请重新打开地图。');
 progress.wins.push({key:target.key,at:time,receiptId:record.id,xpAdded:record.xpAdded});
 record.raid={depth:target.depth,total:spec.stages.length,complete:progress.wins.length===spec.stages.length};
}
export function openRaidChest(state,id,time){
 const progress=state.raids?.[id],spec=raidFor(id);
 if(!progress||progress.wins.length!==spec.stages.length||!spec.stages.every((s,i)=>progress.wins[i]?.key===s.key))
  fail('RAID_INCOMPLETE','先击败副本中的全部对手。');
 if(progress.chest)fail('RAID_TAKEN','宝箱已经打开，奖励可在法宝合成里查看。');
 progress.chest={...spec.reward,claimedAt:time};
 return {areaId:id,...progress.chest};
}
