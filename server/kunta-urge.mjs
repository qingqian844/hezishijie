import {randomBytes} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {kuntaGrowth} from './kunta-combat.mjs';
import {currentTraining} from './kunta-dojo.mjs';

// 盒报 101（2012-12-22）第 5 条。师父训练徒弟是另一种操作，不在这里发人气。
const fields=['action','owner','target','server','trainingId','ticket','requestId','confirmed'];
const id=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(s);
const accountId=s=>typeof s==='string'&&/^[1-9]\d{6}$/.test(s);
const number=n=>Number.isSafeInteger(n)&&n>=0;
const messages={
 FORM:'请核对这次督促的场次和操作编号。',ROOM:'请回到本人道场，等待站台同步。',
 AWAY:'请等双方在同一站台的本人道场连好后再拜访。',IDLE:'这里没有正在进行的太极鼓训练。',
 ENDED:'本场训练已结束或即将结束。',MASTER:'师父不能督促自己的徒弟。',
 LEVEL:'隐卫等级要高于对方才能督促。',USED:'这场训练已经督促过了。',
 STALE:'拜访或训练场次有变化，请重新打开对方道场。',CONFLICT:'操作编号与原单不符，请核对。',
 DATA:'训练记录需要核对。',PAUSE:'正在更新，请稍后再督促。'
};
const fail=(code,status=409)=>{throw new ApiError(status,'KUNTA_URGE_'+code,messages[code]);};
function parse(b){
 const check=b?.mode==='check',keys=check?['action','mode','requestId']:fields;
 if(!b||typeof b!=='object'||Array.isArray(b)||b.action!=='urgeTraining'||Object.keys(b).length!==keys.length||
    keys.some(k=>!Object.hasOwn(b,k))||!id(b.requestId))fail('FORM',400);
 if(!check&&(!accountId(b.owner)||!accountId(b.target)||b.owner===b.target||!number(b.server)||b.server<1||b.server>120||
    typeof b.trainingId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(b.trainingId)||b.confirmed!==true||
    typeof b.ticket!=='string'||!/^[a-f0-9]{32}$/.test(b.ticket)))fail('FORM',400);
 return check;
}
const scope=`FROM kunta_actions WHERE json_extract(result,'$.urge.trainingId') IS NOT NULL
 AND json_extract(result,'$.urge.target')=? AND json_extract(result,'$.urge.trainingId')=?`;

export function createTrainingUrges({db,one,run,transaction,read,write,actor,day,now,getLiveActor,isDeploymentDraining}){
 // The existing action receipt is also the only clock adjustment. The original
 // start and fixed end stay intact in every legacy save, even after a restart.
 db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS kunta_training_urge ON kunta_actions(
   json_extract(result,'$.urge.target'),json_extract(result,'$.urge.trainingId'),account)
   WHERE json_extract(result,'$.urge.trainingId') IS NOT NULL;`);
 const total=(target,trainingId)=>one(`SELECT COUNT(*) urges,
   SUM(json_extract(result,'$.urge.savedMs')) savedMs,MIN(json_extract(result,'$.urge.endsAt')) earliest
   ${scope}`,target,trainingId);
 const used=(target,trainingId,helper)=>!!one('SELECT 1 '+scope+' AND account=?',target,trainingId,helper);
 const blocked=(a,b)=>!!one('SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)',a,b,b,a);

 // A visit object belongs to one authenticated room join. A sparring preview
 // for another venue replaces this one, even if both profiles stay in the dojo.
 const pending=new WeakMap();
 function here(account,sessionId,time){
  const live=getLiveActor(account,{sessionId,dojoVisit:true}),visit=live?.dojoVisit;
  if(!live||live.online===false||live.authenticated===false||!id(visit?.id)||!number(visit.until)||visit.until<=time||
     live.scene!=='meditationRoom'||live.owner&&live.owner!==account||live.teamId!=null||
     live.account!=null&&live.account!==account||sessionId&&live.sessionId!=null&&live.sessionId!==sessionId)return null;
  const p=actor(account);
  if(p.account!==account||live.scene!==p.scene||live.server!==p.server||p.visitOwner&&p.visitOwner!==account||
     p.visitTeamId!=null)return null;
  return {visit,server:p.server};
 }
 function eligibility(account,hereNow,target,time){
  if(blocked(account,target))return {state:'away'};
  const host=here(target,undefined,time);
  if(!host||host.server!==hereNow.server)return {state:'away'};
  const me=read(account),other=read(target);
  if(!me||!other)return {state:'away'};
  if(!other.dojo?.active||other.meditation?.active)return {state:'idle'};
  const job=currentTraining(other,time);
  if(time<job.startedAt)return {state:'away'};
  if(job.endsAt-time<20)return {state:'ended'};
  if(used(target,job.id,account))return {state:'used'};
  // Match the existing displayed lineage: a formal bond takes precedence.
  const master=one('SELECT master FROM kunta_mentors WHERE pupil=?',target)?.master||
   one('SELECT champion FROM kunta_dojo_titles WHERE dojo=? AND earned_day=?',target,day(time))?.champion;
  if(master===account)return {state:'master'};
  if(kuntaGrowth(me.totalXp).level<=kuntaGrowth(other.totalXp).level)return {state:'level'};
  return {state:'ready',job,other,host:host.visit.id};
 }
 function offer(account,venue,ctx){
  const target=venue.account,time=now(),v=here(account,ctx.sessionId,time);
  const previous=v&&pending.get(v.visit);
  if(v)pending.delete(v.visit);
  if(account===target)return;
  const info=v?eligibility(account,v,target,time):{state:'away'};
  venue.urge={state:info.state};
  if(info.state!=='ready')return;
  const {id:trainingId,endsAt}=info.job;
  const key={account,target,server:v.server,trainingId,host:info.host,session:ctx.sessionId,visit:v.visit.id};
  const ticket=previous&&Object.keys(key).every(k=>previous[k]===key[k])?previous.ticket:randomBytes(16).toString('hex');
  pending.set(v.visit,{...key,ticket});
  venue.urge={state:'ready',trainingId,endsAt,ticket};
 }
 function previousOrder(account,b,check){
  const raw=b.requestId.replaceAll('-','');
  const uuid=raw.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
  const row=one('SELECT result FROM kunta_actions WHERE account=? AND request_id IN (?,?)',account,raw,uuid);
  if(!row)return null;
  const r=JSON.parse(row.result)?.urge;
  if(!r||r.owner!==account||r.requestId!==b.requestId||!check&&fields.some(k=>r[k]!==b[k]))fail('CONFLICT');
  return r;
 }
 function act(account,b,ctx){
  const check=parse(b);
  if(!ctx?.sessionId||!check&&b.owner!==account)fail('ROOM');
  return transaction(()=>{
   const time=now(),v=here(account,ctx.sessionId,time);
   if(!v)fail('ROOM');
   const old=previousOrder(account,b,check);
   if(old||check)return {urge:old,replayed:!!old,serverTime:time};
   if(b.server!==v.server)fail('ROOM');
   if(isDeploymentDraining?.())fail('PAUSE',503);
   const draft=pending.get(v.visit);
   if(!draft||draft.session!==ctx.sessionId||draft.visit!==v.visit.id||
      ['target','server','trainingId','ticket'].some(k=>draft[k]!==b[k])||draft.account!==account)fail('STALE');
   const {state,other,job,host}=eligibility(account,v,b.target,time);
   if(state!=='ready')fail(state.toUpperCase());
   if(host!==draft.host||job.id!==b.trainingId)fail('STALE');
   if(!number(other.revision)||!Number.isSafeInteger(other.revision+1))fail('DATA');
   const beforeEndsAt=job.endsAt,savedMs=Math.floor((beforeEndsAt-time)/20);
   const urge={...b,at:time,beforeEndsAt,endsAt:beforeEndsAt-savedMs,savedMs};
   const fingerprint=JSON.stringify(fields.map(k=>b[k]));
   run('INSERT INTO kunta_actions(account,request_id,fingerprint,result,created_at) VALUES(?,?,?,?,?)',
    account,b.requestId,fingerprint,JSON.stringify({urge}),time);
   other.revision++;
   write(b.target,other);
   return {urge,replayed:false,serverTime:time,kuntaUpdated:{revision:other.revision}};
  });
 }
 return {offer,act,total};
}
