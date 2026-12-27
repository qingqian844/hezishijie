import {createHash,randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {currentTraining} from './kunta-dojo.mjs';

// 盒报 101 第 4 条。人气、奖量、四等份和每场限次为本机重温设定。
const fields=['action','owner','target','server','trainingId','seat','ticket','confirmed','requestId'];
const accountId=s=>typeof s==='string'&&/^[1-9]\d{6}$/.test(s);
const orderId=s=>typeof s==='string'&&/^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.test(s);
const held=s=>typeof s==='string'&&/^held-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s);
const errors={
 FORM:'请核对本场训练、徒弟和操作编号。',ROOM:'请回到自己的隐卫道场，等待站台同步。',
 IDLE:'请先开启一场太极鼓训练。',ENDED:'本场已结束，先去收功吧。',BUSY:'请先结束当前战斗或打坐。',
 PUPIL:'师徒关系有变化，请重新查看师门。',STALE:'入场或训练时间已变，请重新查看。',
 USED:'本场已训练过这位徒弟。',CONFLICT:'操作编号与原单不符。',DATA:'双方的训练记录需要核对。',
 PAUSE:'正在更新，请稍后再训练徒弟。'
};
const fail=(code,status=409)=>{throw new ApiError(status,'KUNTA_COACH_'+code,errors[code]);};
function parse(b){
 const check=b?.mode==='check',keys=check?['action','mode','requestId']:fields;
 if(!b||typeof b!=='object'||Array.isArray(b)||b.action!=='coachPupil'||!orderId(b.requestId)||
    Object.keys(b).length!==keys.length||keys.some(k=>!Object.hasOwn(b,k)))fail('FORM',400);
 if(!check&&(!accountId(b.owner)||!accountId(b.target)||b.owner===b.target||b.confirmed!==true||
    !Number.isSafeInteger(b.server)||b.server<1||b.server>120||!held(b.seat)||
    typeof b.trainingId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(b.trainingId)||
    typeof b.ticket!=='string'||!/^[a-f0-9]{32}$/.test(b.ticket)))fail('FORM',400);
 return check;
}
function plus(n,amount=1){
 if(!Number.isSafeInteger(n)||n<0||!Number.isSafeInteger(n+amount))fail('DATA');
 return n+amount;
}
const scope="FROM kunta_actions WHERE account=? AND json_extract(result,'$.coach.trainingId') IS NOT NULL";
const receipt=row=>row?JSON.parse(row.result).coach:null;
function ticket(room,job,target,seat){
 return createHash('sha256').update(JSON.stringify(['coach-v1',room.profile.account,room.profile.server,room.sessionId,
  room.visit,job.id,job.endsAt,target,seat])).digest('hex').slice(0,32);
}

export function createPupilTraining({db,one,run,transaction,read,write,actor,now,getLiveActor,isDeploymentDraining,
 persist,addXp,levelNotifications,busy,draw=randomInt}){
 // Use the original pupil account, never a mutable seat or the day, as the once-per-session key.
 db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS kunta_training_pupil ON kunta_actions(
  account,json_extract(result,'$.coach.trainingId'),json_extract(result,'$.coach.target'))
  WHERE json_extract(result,'$.coach.trainingId') IS NOT NULL;`);
 const previous=(a,id,p)=>receipt(one(`SELECT result ${scope} AND json_extract(result,'$.coach.trainingId')=?
  AND json_extract(result,'$.coach.target')=?`,a,id,p));
 function here(account,ctx,time){
  if(!ctx?.sessionId)return null;
  const {sessionId}=ctx,live=getLiveActor(account,{sessionId,dojoVisit:true}),join=live?.dojoVisit;
  if(!live||live.online===false||live.authenticated===false||!orderId(join?.id)||!Number.isSafeInteger(join.until)||join.until<=time||
     live.scene!=='meditationRoom'||live.owner&&live.owner!==account||live.teamId!=null||
     live.account!=null&&live.account!==account||live.sessionId!=null&&live.sessionId!==sessionId)return null;
  const p=actor(account);
  if(p.account!==account||live.scene!==p.scene||live.server!==p.server||p.visitOwner&&p.visitOwner!==account||p.visitTeamId!=null)return null;
  return {profile:p,sessionId,visit:join.id};
 }
 const stateOf=(job,time,busy)=>!job||time<job.startedAt?'idle':time>=job.endsAt?'ended':busy?'busy':'ready';
 function offer(account,venue,ctx,{kunta,serverTime}){
  if(venue.account!==account)return;
  // Keep private tickets and deadline labels on the same adjusted clock as the training panel.
  const room=here(account,ctx,serverTime);
  if(!room)return;
  const job=kunta.dojo.active,state=stateOf(job,serverTime,kunta.busy||kunta.dojo.meditating);
  venue.coach={state,trainingId:job?.id??null,courseId:job?.courseId??null,endsAt:job?.endsAt??null,
   last:receipt(one('SELECT result '+scope+' ORDER BY rowid DESC LIMIT 1',account))};
  for(const p of venue.students){
   if(p.apprenticeship!==true||!held(p.seat))continue;
   const old=job?previous(account,job.id,p.account):null;
   p.coach={ticket:state==='ready'&&!old?ticket(room,job,p.account,p.seat):null,receipt:old};
  }
 }
 function original(account,b,check){
  const raw=b.requestId.replaceAll('-',''),uuid=raw.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
  const row=one('SELECT result FROM kunta_actions WHERE account=? AND request_id IN (?,?)',account,raw,uuid);
  if(!row)return null;
  const r=receipt(row);
  if(!r||r.owner!==account||r.requestId!==b.requestId||!check&&fields.some(k=>r[k]!==b[k]))fail('CONFLICT');
  return r;
 }
 function act(account,b,ctx){
  const check=parse(b);
  if(!check&&b.owner!==account)fail('ROOM');
  return transaction(()=>{
   const time=now(),room=here(account,ctx,time);
   if(!room)fail('ROOM');
   const old=original(account,b,check);
   if(old||check)return {coach:old,replayed:!!old,serverTime:time};
   const {profile}=room;
   if(b.server!==profile.server)fail('ROOM');
   if(isDeploymentDraining?.())fail('PAUSE',503);
   const me=read(account),job=me?.dojo?.active?currentTraining(me,time):null;
   const state=stateOf(job,time,job&&(me.meditation?.active||busy(account,me)));
   if(state!=='ready')fail(state.toUpperCase());
   if(job.id!==b.trainingId)fail('STALE');
   const {target,seat}=b;
   const link=one(`SELECT bond FROM kunta_mentors WHERE pupil=? AND master=? AND NOT EXISTS(
    SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?))`,target,account,account,target,target,account);
   if(!link||seat!=='held-'+link.bond)fail('PUPIL');
   if(previous(account,job.id,target))fail('USED');
   if(ticket(room,job,target,seat)!==b.ticket)fail('STALE');
   const pupil=read(target);
   if(!pupil)fail('PUPIL');
   pupil.dojo??={};
   pupil.dojo.popularity=plus(pupil.dojo.popularity??0);
   pupil.revision=plus(pupil.revision);
   me.revision=plus(me.revision);
   const kind=['coins','xp','bands','none'][draw(4)];
   let amount=0;
   if(kind==='coins'){
    amount=10;profile.coins=plus(profile.coins,amount);
    if(profile.coins>1e9)fail('DATA');
    persist(profile);
   }else if(kind==='xp'){
    amount=addXp(me,3);
   }else if(kind==='bands'){
    amount=1;me.dojo.bands=plus(me.dojo.bands??0);
   }else if(kind!=='none')fail('DATA');
   const coach={...b,at:time,courseId:job.courseId,endsAt:job.endsAt,popularityAdded:1,reward:{kind,amount}};
   run('INSERT INTO kunta_actions(account,request_id,fingerprint,result,created_at) VALUES(?,?,?,?,?)',
    account,b.requestId,JSON.stringify(fields.map(k=>b[k])),JSON.stringify({coach}),time);
   write(account,me);
   write(target,pupil);
   const notify=kind==='xp'?levelNotifications(account,me,amount):{};
   return {coach,replayed:false,serverTime:time,...(kind==='coins'&&{profile}),
    kuntaUpdated:{revision:me.revision,pupilRevision:pupil.revision,...notify}};
  });
 }
 return {offer,act};
}
