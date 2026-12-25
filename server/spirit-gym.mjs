import {ApiError} from './auth.mjs';
import {SPIRIT_BY_ID,SPIRIT_RULES,spiritPortrait} from './spirit-catalog.mjs';
import {gymItems,gymTimer,useGymItem} from './spirit-gym-items.mjs';
import {requireNursery} from './spirit-challenge.mjs';

// 7k7k 504463 and forum 397662. A four hour session is documented in
// news.hezi.com/detail/84. Shorter durations and XP rates are local.
const plans=Object.freeze([10,60,240].map(minutes=>Object.freeze({minutes,xp:minutes*5})));
const minute=60000,version=1;
const common=['action','requestId','version','confirmed','server'];
const begin=[...common,'slot','minutes','instanceId','expectedXp','location','following','preferred'];
const end=[...common,'workoutId'],boost=[...end,'quantity','uses','readyAt'];
const num=v=>Number.isSafeInteger(v)&&v>=0;
const key=v=>typeof v==='string'&&v.length>0&&v.length<=100;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
const fail=(code,msg,status=409)=>{throw new ApiError(status,'GYM_'+code,msg);};
const plan=m=>plans.find(p=>p.minutes===m);
const isMat=n=>Number.isInteger(n)&&n>=1&&n<=4;
function fields(b){
 const start=b?.action==='start',form=start?begin:b?.action==='boost'?boost:end;
 if(!b||(!start&&!['finish','recall','boost'].includes(b.action))||!uuid(b.requestId)||b.version!==version||
    b.action==='boost'&&(!num(b.quantity)||!num(b.uses)||!num(b.readyAt))||
    b.confirmed!==true||!num(b.server)||!b.server||Object.keys(b).some(k=>!form.includes(k))||
    (start?(!key(b.instanceId)||!isMat(b.slot)||!plan(b.minutes)||!num(b.expectedXp)||
      !['storage','bag'].includes(b.location)||typeof b.following!=='boolean'||typeof b.preferred!=='boolean'):!key(b.workoutId)))
    fail('FIELDS','请重新核对锻炼单。',400);
 return JSON.stringify(form.map(k=>b[k]));
}
const workouts=data=>data.training.filter(task=>task.kind==='gym');
function snapshot({workoutId,instanceId,id,name,slot,minutes,startedAt,readyAt,xp,before,levelBefore,uses,lastBoostAt}){
 return {workoutId,instanceId,id,name,slot,minutes,startedAt,readyAt,xp,before,levelBefore,...(uses&&{uses,lastBoostAt})};
}

export function createSpiritGym({db,now,transaction,uuid:nextId,read,write,requireProfile,getLiveActor,persist,
 migrate,expired,addXp,locked,activeTrial,isDeploymentDraining}){
 db.exec(`CREATE TABLE IF NOT EXISTS spirit_gym_orders(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
   intent TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,request_id)
 ) STRICT`);
 const get=db.prepare('SELECT intent,receipt FROM spirit_gym_orders WHERE account=? AND request_id=?');
 const put=db.prepare('INSERT INTO spirit_gym_orders VALUES(?,?,?,?)');
 function here(account,ctx,server){
  const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
  requireNursery(p,live,server??p.server,'请先回到自己的精灵小屋。');
  if(p.visitTeamId||live.teamId)fail('ROOM','请在自己的精灵小屋使用哑铃。');
  return p;
 }
 function state(p){
  const data=read(p.account);
  if(expired(data))write(p.account,data);
  if(migrate(p,data))persist(p);
  return data;
 }
 function limit(account,time){return activeTrial(account,time)?4:2;}
 function view(profile,data,time,extra={}){
  const {account,scene,server}=profile;
  const pets=profile.inventory.spirits.filter(r=>SPIRIT_BY_ID.has(r.id)&&r.location!=='expedition').map(r=>({
    instanceId:r.instanceId,id:r.id,name:r.name,level:r.level,xp:r.xp,image:spiritPortrait(r),location:r.location,
    following:r.instanceId===profile.spiritInstance,preferred:r.instanceId===data.preferred,
    busy:locked(data,r.instanceId),full:r.level>=SPIRIT_RULES.maxLevel
  }));
  const active=workouts(data).map(snapshot).sort((a,b)=>a.slot-b.slot);
  return {profile,serverTime:time,gym:{account,scene,server,version,limit:limit(account,time),plans,
    pets,active,items:gymItems(data),last:data.lastWorkout??null},...extra};
 }
 function getSpiritGym(account,ctx){
  return transaction(()=>{const p=here(account,ctx);return view(p,state(p),now());});
 }
 function start(p,data,time,b){
  if(isDeploymentDraining?.())fail('PAUSE','小屋整理中，请稍后再开始锻炼。',503);
  const {instanceId,slot,minutes}=b,available=limit(p.account,time),tasks=workouts(data);
  if(slot>available||tasks.length>=available)fail('LIMIT','普通玩家可同时锻炼两只，密使可同时锻炼四只。');
  if(tasks.some(t=>t.slot===slot))fail('TAKEN','坐垫上已有精灵，请换个位置。');
  const r=p.inventory.spirits.find(row=>row.instanceId===instanceId);
  if(!r||!SPIRIT_BY_ID.has(r.id)||r.location!==b.location||r.xp!==b.expectedXp||
     b.following!==(p.spiritInstance===instanceId)||b.preferred!==(data.preferred===instanceId))
   fail('CHANGED','精灵资料有变化，请重新选择。');
  if(locked(data,instanceId))fail('BUSY','这只精灵正忙，请换一只。');
  if(r.level>=SPIRIT_RULES.maxLevel)fail('FULL','精灵已经满级了。');
  const {xp}=plan(minutes);
  const task={kind:'gym',workoutId:nextId(),instanceId,id:r.id,name:r.name,slot,minutes,
    startedAt:time,readyAt:time+minutes*minute,xp,before:r.xp,levelBefore:r.level};
  // Storage keeps this instance visible to the existing opt-in practice
  // feature. The normal training lock excludes carry, release and combat.
  r.location='storage';
  if(b.following){p.spiritInstance=null;p.spirit=null;}
  if(b.preferred)data.preferred=null;
  data.training.push(task);
  return {workout:snapshot(task),earned:0,after:r.xp,level:r.level};
 }
 function update(p,data,time,b){
  const task=workouts(data).find(t=>t.workoutId===b.workoutId);
  if(!task)fail('CHANGED','这次锻炼已结束，请重读坐垫。');
  const r=p.inventory.spirits.find(row=>row.instanceId===task.instanceId);
  const offer=plan(task.minutes);
  if(!r||r.location!=='storage'||r.id!==task.id||r.xp!==task.before||r.level!==task.levelBefore||
     !offer||task.xp!==offer.xp||!gymTimer(task)||!num(task.before+task.xp))
   fail('DATA','精灵与原锻炼单不符，请核对存档。');
  if(b.action==='boost'){
   const item=useGymItem(data,task,b,time);
   return {workout:snapshot(task),earned:0,after:r.xp,level:r.level,item};
  }
  const ready=time>=task.readyAt;
  if(!ready&&b.action==='finish')fail('EARLY','锻炼还没结束。');
  if(ready&&b.action==='recall')fail('READY','锻炼已完成，请领取经验。');
  const earned=ready?task.xp:0;
  if(earned)addXp(r,earned);
  data.training.splice(data.training.indexOf(task),1);
  return {workout:snapshot(task),earned,after:r.xp,level:r.level};
 }
 function spiritGymAction(account,b,ctx){
  const intent=fields(b);
  return transaction(()=>{
   const {requestId,action,server}=b,p=here(account,ctx,server),old=get.get(account,requestId);
   if(old&&intent!==old.intent)fail('CONFLICT','此编号已用于另一张锻炼单。');
   const data=state(p),time=now();
   if(old)return view(p,data,time,{receipt:JSON.parse(old.receipt),replayed:true});
   const outcome=action==='start'?start(p,data,time,b):update(p,data,time,b);
   const receipt={requestId,version,action,server,at:time,...outcome};
   data.lastWorkout=receipt;
   write(account,data);persist(p);
   put.run(account,requestId,intent,JSON.stringify(receipt));
   return view(p,data,time,{receipt,replayed:false});
  });
 }
 return {getSpiritGym,spiritGymAction};
}
