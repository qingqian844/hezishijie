import {ApiError} from './auth.mjs';
import {tonics,PILLOW,pillowView} from './kunta-supplies.mjs';
import {kuntaGrowth} from './kunta-combat.mjs';

// Ep.2 02:25: cards, first duration, the two unlock prices and levels.
// The remaining timings and bonus amounts are explicit local rules. Kunta
// practice, battle HP and dojo energy are separate accounts.
export const DOJO_COURSES=Object.freeze([
 {id:1,name:'拉筋练骨',minutes:60,fame:2,level:1,popularity:0,cost:null,
  gain:{bands:5,coins:120,energy:3},extra:{mud:1,xp:12,orders:2}},
 {id:2,name:'研读秘籍',minutes:90,fame:3,level:21,popularity:10,cost:{coins:10000,orders:100,mud:20},
  gain:{bands:8,coins:260,energy:5},extra:{mud:3,xp:24,orders:4}},
 {id:3,name:'打扫道场',minutes:120,fame:4,level:31,popularity:50,cost:{coins:20000,orders:200,mud:100},
  gain:{bands:12,coins:420,energy:8},extra:{mud:5,xp:36,orders:6}}
].map(row=>Object.freeze({...row,cost:row.cost&&Object.freeze(row.cost),gain:Object.freeze(row.gain),extra:Object.freeze(row.extra)})));

export const DOJO_ACTION_FIELDS=Object.freeze({
 startTraining:['action','courseId','requestId','expectedRevision'],
 claimTraining:['action','trainingId','requestId','expectedRevision'],
 unlockTraining:['action','courseId','requestId','expectedRevision'],
 useTonic:['action','itemId','requestId','expectedRevision']
});

const baseCap=100,step=180000;
// 7k7k 179311. A completed three-minute tick uses the rate in force at
// that instant. Never extend a boost backwards over an offline period.
function recoverEnergy(saved,now,history){
 const spans=history?.spans??[],trial=spans.find(p=>now>=p.from&&now<p.expiresAt);
 let energy=counter(saved.energy??baseCap);
 const first=spans[0]?.from??now;
 let at=counter(saved.energyAt??Math.max(first,history?.enrolledAt??0));
 if(energy>baseCap*2||energy>baseCap&&!spans.some(p=>p.from<=at))
  fail('TRAINING_STATE','道场精力数据异常，请重新读取。');
 function advance(edge,rate,exclusive=false){
  if(edge<=at)return;
  const cap=baseCap*rate,ticks=Math.floor((edge-at-(exclusive?1:0))/step);
  if(energy<cap)energy=Math.min(cap,energy+ticks*rate);
  // On expiry keep any excess until spent. A full bar stores no ticks.
  at=energy>=cap?edge:at+ticks*step;
 }
 for(const {from,expiresAt} of spans){
  if(from>now)break;
  if(expiresAt<=at)continue;
  advance(from,1,true);
  advance(Math.min(expiresAt,now),2,expiresAt<=now);
 }
 if(!trial)advance(now,1);
 return {energy,energyAt:at};
}
function energyRules(history,now){
 const trial=history?.spans.find(p=>now>=p.from&&now<p.expiresAt);
 return trial?{maxEnergy:baseCap*2,energyPerTick:2,envoyUntil:trial.expiresAt}:
   {maxEnergy:baseCap,energyPerTick:1};
}
const courseIds=DOJO_COURSES.map(row=>row.id);
const fail=(code,message)=>{throw new ApiError(409,'KUNTA_'+code,message);};
const counter=n=>{
 if(!Number.isSafeInteger(n)||n<0)fail('TRAINING_STATE','道场数据异常，请稍后重试');
 return n;
};
function materialState(state,now,history=state.energyHistory){
 const saved=state.dojo??{};
 const active=saved.active,unlocked=saved.unlocked??[1];
 if(!Array.isArray(unlocked)||!unlocked.includes(1)||new Set(unlocked).size!==unlocked.length||
    unlocked.some(id=>!courseIds.includes(id)))fail('TRAINING_STATE','道场数据异常，请稍后重试');
 if(active){
  const course=DOJO_COURSES.find(row=>row.id===active.courseId);
  if(!course||!unlocked.includes(course.id)||typeof active.id!=='string'||!active.id||
    counter(active.endsAt)!==counter(active.startedAt)+course.minutes*60000)
   fail('TRAINING_STATE','请稍后再来查询这次训练');
 }
 return {...recoverEnergy(saved,now,history),
  popularity:counter(saved.popularity??0),bands:counter(saved.bands??0),mud:counter(saved.mud??0),
  unlocked:[...unlocked],active:active?{...active}:null};
}
// Keep the fixed original duration in materialState and in the save. Only
// the private projection and claim comparison use the adjusted deadline.
function adjusted(state,job){
 if(!job)return null;
 const tally=state.urgeProgress;
 if(!tally?.urges)return job;
 const {urges,savedMs,earliest}=tally,endsAt=job.endsAt-counter(savedMs);
 if(!counter(urges)||savedMs<urges||endsAt<=job.startedAt||earliest!==endsAt)
  fail('URGE_DATA','督促记录与本场训练不符，请核对。');
 return {...job,scheduledEndsAt:job.endsAt,endsAt,savedMs,urges};
}
export function currentTraining(state,now){
 return adjusted(state,materialState(state,now).active);
}
export function dojoView(state,profile,now){
 const history=state.energyHistory,rules=energyRules(history,now);
 const {energyAt,...dojo}=materialState(state,now,history),items=profile.inventory?.items??[];
 dojo.active=adjusted(state,dojo.active);
 const counts=new Map();
 for(const i of items)counts.set(i[1],(counts.get(i[1])??0)+1);
 const owned=tonics.filter(item=>counts.has(item.itemId)).map(item=>({...item,quantity:counts.get(item.itemId)}));
 const stock=pillowView(state);
 if(stock.left)owned.push({...PILLOW,quantity:stock.left});
 return {...dojo,...rules,nextEnergyAt:dojo.energy<rules.maxEnergy?energyAt+step:null,
  courses:structuredClone(DOJO_COURSES),tonics:owned,coins:profile.coins};
}
export function awardDojoMaterials(state,now,{bands,orders}){
 const dojo=materialState(state,now);
 dojo.bands=counter(dojo.bands+counter(bands));
 state.secretOrders=counter(counter(state.secretOrders??0)+counter(orders));
 state.dojo=dojo;
}
export function spendEnergy(state,now,amount,minimum=amount){
 const dojo=materialState(state,now);
 if(dojo.energy<Math.max(minimum,amount))fail('ENERGY','精力不足，至少要有 '+Math.max(minimum,amount)+' 点精力。可到道场用药水补充。');
 dojo.energy-=amount;state.dojo=dojo;
}
function restore(dojo,amount,time,maxEnergy){
 if(dojo.energy>=maxEnergy)return 0;
 const before=dojo.energy;
 dojo.energy=Math.min(maxEnergy,before+amount);
 if(dojo.energy===maxEnergy)dojo.energyAt=time;
 return dojo.energy-before;
}
// Called inside the same BEGIN IMMEDIATE as Kunta revision, nonce ledger,
// level notifications and profile writes. Never accept quantities from a client.
export function dojoAction(state,profile,body,{now,uuid,persist,addXp}){
 if(profile.scene!=='meditationRoom'||profile.visitOwner&&profile.visitOwner!==profile.account||profile.visitTeamId)
  fail('TRAINING_SCENE','请回到自己的隐卫道场');
 const time=now(),history=state.energyHistory,{maxEnergy}=energyRules(history,time);
 const dojo=materialState(state,time,history),row=DOJO_COURSES.find(r=>r.id===body.courseId);
 let receipt={kind:body.action},message,wallet=false;
 if(body.action==='useTonic'){
  const pillow=body.itemId===PILLOW.itemId;
  const item=pillow?PILLOW:tonics.find(row=>row.itemId===body.itemId);
  if(!item)throw new ApiError(400,'KUNTA_TONIC','请选择恢复精力的道具');
  const index=pillow?null:profile.inventory.items.findIndex(i=>i[1]===item.itemId);
  if(pillow?!pillowView(state).left:index<0)fail('TONIC_EMPTY','背包里没有这种道具了');
  if(dojo.energy>=maxEnergy)fail('ENERGY_FULL','精力已满，不用消耗道具');
  const amount=restore(dojo,item.energy,time,maxEnergy);
  if(pillow)receipt.left=--state.julyPillow.left;
  else{profile.inventory.items.splice(index,1);wallet=true;}
  receipt={...receipt,itemId:item.itemId,energyAdded:amount};message='已使用'+item.name+'，精力 +'+amount;
 }else if(body.action==='claimTraining'){
  const job=dojo.active;
  if(!job||job.id!==body.trainingId)fail('TRAINING_MISSING','这次训练已领取或不存在');
  if(adjusted(state,job).endsAt>time)fail('TRAINING_EARLY','训练尚未结束，请稍后回来');
  const course=DOJO_COURSES.find(r=>r.id===job.courseId);
  const {bands,coins,energy}=course.gain,{xp,mud,orders}=course.extra;
  state.secretOrders=counter((state.secretOrders??0)+orders);
  dojo.bands=counter(dojo.bands+bands);dojo.mud=counter(dojo.mud+mud);
  dojo.popularity=counter(dojo.popularity+course.fame);
  profile.coins=counter(profile.coins+coins);wallet=true;dojo.active=null;
  receipt={...receipt,trainingId:job.id,courseId:course.id,bandsAdded:bands,coinsAdded:coins,ordersAdded:orders,
   energyAdded:restore(dojo,energy,time,maxEnergy),popularityAdded:course.fame,mudAdded:mud,xpAdded:addXp(state,xp)};
  message=course.name+'训练完成，奖励已到账';
 }else{
  if(!row)throw new ApiError(400,'KUNTA_COURSE','请选择有效的训练项目');
  if(body.action==='unlockTraining'){
   if(dojo.unlocked.includes(row.id)||!row.cost)fail('TRAINING_UNLOCKED','这个项目已解锁');
   if(kuntaGrowth(state.totalXp).level<row.level||dojo.popularity<row.popularity)
    fail('TRAINING_LEVEL','还需要隐卫 Lv'+row.level+'、人气 '+row.popularity);
   const {coins,orders,mud}=row.cost;
   if(profile.coins<coins||counter(state.secretOrders??0)<orders||dojo.mud<mud)
    fail('TRAINING_COST','解锁需要 '+coins+' 盒币、'+orders+' 密令和 '+mud+' 份臭臭泥');
   profile.coins-=coins;wallet=true;state.secretOrders-=orders;dojo.mud-=mud;dojo.unlocked.push(row.id);
   receipt={...receipt,courseId:row.id,cost:{...row.cost}};message='已解锁'+row.name;
  }else if(body.action==='startTraining'){
   if(state.meditation?.active)fail('MEDITATING','请先在旧版打坐页收功，再开始训练。');
   if(!dojo.unlocked.includes(row.id))fail('TRAINING_LOCKED','请先解锁这个项目');
   if(dojo.active)fail('TRAINING_ACTIVE','已有一项训练，请先完成并领奖');
   dojo.active={id:uuid(),courseId:row.id,startedAt:time,endsAt:time+row.minutes*60000};
   receipt={...receipt,trainingId:dojo.active.id,courseId:row.id,endsAt:dojo.active.endsAt};
   message=row.name+'开始了，离开道场也会继续计时';
  }else throw new ApiError(400,'KUNTA_ACTION','训练操作无效');
 }
 if(wallet){
  if(typeof persist!=='function')throw new Error('No inventory writer');
  persist(profile);
 }
 state.dojo=dojo;
 return {receipt,message,wallet};
}

// itemList 64000001..02 lists the materials, but not buyback values.
// Recover just one spare material per confirmed trade. Never reclaim unique gear.
const OFFERS=Object.freeze([
 {itemId:'64000001',name:'橡皮筋',key:'bands',price:3},
 {itemId:'64000002',name:'臭臭泥',key:'mud',price:6}
]);
export function materialOffers(state,now){
 const dojo=state?materialState(state,now):null;
 return OFFERS.map(({itemId,name,key,price})=>({itemId,name,price,count:dojo?.[key]??0}));
}
export function sellDojoMaterial(state,profile,itemId,now){
 const offer=OFFERS.find(row=>row.itemId===itemId);
 if(!offer)throw new ApiError(400,'KUNTA_OFFER','路易88只收购指定的隐卫材料');
 const dojo=materialState(state,now);
 if(!dojo[offer.key])fail('NO_MATERIAL','这件材料已经用完啦');
 dojo[offer.key]--;state.dojo=dojo;
 profile.coins=counter(profile.coins+offer.price);
 return {itemId,name:offer.name,quantity:1,coinsAdded:offer.price,scene:profile.scene};
}
