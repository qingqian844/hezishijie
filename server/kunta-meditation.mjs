// 盒报 83、101 · 旧版打坐。倒计时和逐秒累积有据，时限、折算及续坐规则为本机重温设定。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {kuntaGrowth} from './kunta-combat.mjs';

const cap=1800,rate=300,room='meditationRoom',limit=cap*1000;
const keys=['action','mode','requestId','server','expectedRevision','ticket','id','confirmed'];
const validId=x=>typeof x==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/.test(x);
const number=n=>Number.isSafeInteger(n)&&n>=0;
const fail=(code,message,status=409)=>{throw new ApiError(status,'MEDITATION_'+code,message);};
function order(b){
 if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==keys.length||keys.some(k=>!Object.hasOwn(b,k))||
    b.action!=='meditate'||!['start','pause','resume','finish'].includes(b.mode)||b.confirmed!==true||
    !validId(b.requestId)||!number(b.server)||b.server<1||b.server>120||!number(b.expectedRevision)||
    typeof b.ticket!=='string'||!/^[a-f0-9]{64}$/.test(b.ticket)||(b.mode==='start'?b.id!==null:!validId(b.id)))
  fail('FIELDS','请按当前打坐页的提示操作。',400);
 return JSON.stringify(keys.map(k=>b[k]));
}
function elapsed(job,key,time){
 const r=job.run;
 const extra=r&&r.key===key?Math.max(0,Math.min(time,r.until)-r.since):0;
 return Math.min(limit,job.ms+extra);
}
export function createMeditation({now,uuid,one,run,transaction,actor,read,write,getLiveActor,combatBusy,
                                   addXp,maxXp,event,isDeploymentDraining}){
 function here(account,context){
  const p=actor(account),sessionId=context?.sessionId;
  const live=sessionId&&getLiveActor(account,{sessionId,dojoVisit:true}),visit=live?.dojoVisit;
  if(!live||!validId(visit?.id)||!number(visit?.until)||visit.until<=now()||
     live.scene!==room||p.scene!==room||live.server!==p.server||p.visitTeamId!=null||live.teamId!=null||
     p.visitOwner&&p.visitOwner!==account||live.owner&&live.owner!==account||
     live.account!=null&&live.account!==account||live.sessionId!=null&&live.sessionId!==sessionId)
   fail('ROOM','请在自己的隐卫道场连上当前站台，再重新核对打坐记录。');
  return {server:p.server,key:visit.id,until:visit.until};
 }
 function running(account,state){
  const job=state?.meditation?.active,r=job?.run;
  if(!r)return false;
  const live=getLiveActor(account,{dojoVisit:true}),time=now();
  return live?.dojoVisit?.id===r.key&&live.scene===room&&live.server===r.server&&time<r.until&&elapsed(job,r.key,time)<limit;
 }
 // A visit is a private, server-created identity for this exact room join.
 // A missing leave after a crash cannot bridge the offline gap into a new visit.
 function save(account,state,leaving){
  const job=state?.meditation?.active,r=job?.run;
  if(!r)return;
  const time=now();
  // On a missed WebSocket heartbeat there is no proof for the trailing silence.
  if(leaving!=='lost')job.ms=elapsed(job,r.key,time);
  if(leaving||time>=r.until||job.ms===limit)job.run=null;
  else r.since=Math.max(r.since,time);
  write(account,state);
 }
 function recordMeditation(account,key,leaving=false){
  if(!key||!one("SELECT 1 FROM kunta_state WHERE account=? AND json_extract(data,'$.meditation.active.run.key')=?",account,key))return;
  return transaction(()=>{
   const state=read(account);
   if(state?.meditation?.active?.run?.key===key)save(account,state,leaving);
  });
 }
 function view(account,state,v,time){
  const m=state?.meditation,job=m?.active,r=job?.run;
  if(m&&(!number(m.carry)||m.carry>=rate)||job&&(!validId(job.id)||!number(job.startedAt)||!number(job.ms)||job.ms>limit)||
     r&&(!validId(r.key)||!number(r.since)||!number(r.until)||r.until<r.since))
   fail('STATE','打坐记录需要核对。');
  const same=r&&r.key===v.key&&r.server===v.server;
  const ms=same?elapsed(job,v.key,time):job?.ms??0,revision=state?.revision??0;
  const active=job?{id:job.id,startedAt:job.startedAt,seconds:Math.floor(ms/1000),
    running:!!same&&time<r.until&&ms<limit}:null;
  const ticket=createHash('sha256').update(JSON.stringify([account,v.server,v.key,revision,job?.id])).digest('hex');
  const totalXp=state?.totalXp??0;
  return {account,server:v.server,scene:room,now:time,revision,enrolled:!!state,level:state?kuntaGrowth(totalXp).level:0,
   totalXp,maxXp,cap,rate,carry:m?.carry??0,training:!!state?.dojo?.active,busy:!!state&&combatBusy(account,state),
   active,last:m?.last??null,ticket};
 }
 function getMeditation(account,context){
  const v=here(account,context);
  return {meditation:view(account,read(account),v,now())};
 }
 function act(account,body,context){
  if(body.mode==='check'){
   if(!validId(body.requestId)||Object.keys(body).length!==3||!['action','mode','requestId'].every(k=>Object.hasOwn(body,k)))
    fail('FIELDS','请用原操作编号核对打坐记录。',400);
   const current=getMeditation(account,context);
   const row=one('SELECT result FROM kunta_actions WHERE account=? AND request_id=?',account,body.requestId);
   const meditationReceipt=row?JSON.parse(row.result).meditationReceipt??null:null;
   return {...current,checked:true,meditationReceipt};
  }
  const fingerprint=order(body);
  return transaction(()=>{
   const v=here(account,context),state=read(account),at=now();
   if(!state)fail('ENROLL','请先到密道找铁甲守卫，完成隐卫登记。');
   const current=view(account,state,v,at),{mode,requestId,server,expectedRevision:revision}=body;
   const prior=one('SELECT fingerprint,result FROM kunta_actions WHERE account=? AND request_id=?',account,requestId);
   if(prior){
    if(prior.fingerprint!==fingerprint)fail('CONFLICT','这张回单对应另一笔操作，请重新核对。');
    return {meditation:current,...JSON.parse(prior.result),replayed:true};
   }
   if(server!==v.server||revision!==current.revision||body.ticket!==current.ticket||body.id!==(current.active?.id??null))
    fail('STALE','站台、会话或打坐进度已变，请重新读取。');
   if(current.training)fail('TRAINING','请先在太极鼓领完新版训练成果。');
   if(current.busy)fail('BUSY','请先结束当前战斗。');
   if(revision>=Number.MAX_SAFE_INTEGER)fail('STATE','隐卫记录需要核对。');
   const m=state.meditation??={carry:0,active:null,last:null},before=state.totalXp,carryBefore=m.carry;
   const start=mode==='start',begin=start||mode==='resume';
   if(start?m.active:!m.active||mode==='resume'&&(current.active.running||current.active.seconds===cap)||
      mode==='pause'&&!current.active.running)fail('STATE','进度已变化，请重新查看打坐记录。');
   if(m.active&&at<Math.max(m.active.startedAt+m.active.ms,m.active.run?.since??0))
    fail('CLOCK','计时仍在同步，请稍后重试。');
   if(begin){
    if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后开始或继续打坐。',503);
    if(before>=maxXp)fail('MAX','隐卫经验已满。');
    if(start)m.active={id:uuid(),startedAt:at,ms:0,run:null};
    m.active.run={key:v.key,since:at,until:v.until,server};
   }else{
    if(m.active.run?.server===v.server)m.active.ms=elapsed(m.active,v.key,at);
    m.active.run=null;
   }
   const {id,startedAt}=m.active,seconds=Math.floor(m.active.ms/1000),finish=mode==='finish';
   const xpAdded=finish?addXp(state,Math.floor((carryBefore+seconds)/rate)):0;
   if(finish)m.carry=state.totalXp>=maxXp?0:(carryBefore+seconds)%rate;
   const meditationReceipt={mode,requestId,id,server,revision,at,startedAt,seconds,carryBefore,carryAfter:m.carry,
    before,after:state.totalXp,xpAdded};
   if(finish){
    if(!event(account,'meditation',id,meditationReceipt,at))fail('CONFLICT','这次打坐已结算，请查看上次收功。');
    m.last=meditationReceipt;m.active=null;
   }
   state.revision++;write(account,state);
   run('INSERT INTO kunta_actions VALUES(?,?,?,?,?)',account,requestId,fingerprint,JSON.stringify({meditationReceipt}),at);
   return {meditation:view(account,state,v,at),meditationReceipt,replayed:false,kuntaUpdated:{revision:state.revision}};
  });
 }
 return {getMeditation,recordMeditation,depart:(account,state)=>save(account,state,true),running,act};
}
