import {randomUUID,randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {TEAM_GROWTH_RULES as teamRules} from './team-growth-catalog.mjs';
import {contributionDay,contributionMember} from './team-contribution.mjs';
import {initialAngle,rotate,validTicket} from '../public/legacy/canvas/kung-fu/palm-drill.mjs';
import {mountain as R,validPath,replay} from '../public/legacy/canvas/kung-fu/summit-motion.mjs';

const fail=(code,message,status=409)=>{throw new ApiError(status,'SUMMIT_'+code,message);};
const invalid=()=>fail('FIELDS','请核对轻功练习单。',400);
const identifier=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const fields={
 summitView:[],summitCheck:['requestId'],
 summitStart:['requestId','day','serial','ticket','turns'],
 summitStep:['requestId','runId','zone','phase','frames','moves'],
 summitQuit:['requestId','runId','zone','confirmed']
};
function validate(b,account){
 if(!b||Array.isArray(b)||!Object.hasOwn(fields,b.action))invalid();
 const keys=['action','owner','server',...fields[b.action]];
 if(Object.keys(b).length!==keys.length||!keys.every(k=>Object.hasOwn(b,k))||
    !Number.isSafeInteger(b.server)||b.server<1||b.action!=='summitView'&&!identifier(b.requestId))invalid();
 if(b.owner!==account)fail('OWNER','请用自己的练功记录。');
 if(b.action==='summitStart'){
  if(typeof b.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(b.day)||!Number.isSafeInteger(b.serial)||b.serial<0||
     !validTicket(b.ticket)||!Array.isArray(b.turns)||b.turns.length<1||b.turns.length>16)invalid();
  let angle=initialAngle(b.ticket);
  for(const change of b.turns){angle=rotate(angle,change);if(angle===null)invalid();}
  if(angle!==0)fail('WHEEL','请把红珠转到上方，再展开昆塔秘籍。',400);
 }
 if(b.action==='summitStep'||b.action==='summitQuit'){
  if(!identifier(b.runId)||!Number.isSafeInteger(b.zone)||b.zone<0||b.zone>=R.zones.length)invalid();
  if(b.action==='summitStep'?!validPath(b.phase,b.frames,b.moves):b.confirmed!==true)invalid();
 }
 return JSON.stringify(keys.map(k=>b[k]));
}
const parse=v=>v?JSON.parse(v):null;
const cap=teamRules.maxDailyContribution;
function reason(active,member,day,today){
 if(day!==active.day)return 'midnight';
 if(!active.member)return 'practice';
 if(!member||active.member.teamId!==member.teamId||active.member.joined!==member.joined||
    active.member.epoch!==member.epoch)return 'membership';
 return today.points>=R.daily?'full':'eligible';
}
function publicRun(active,member,day,today){
 if(!active)return null;
 const {member:privateMembership,...visible}=active;
 return {...visible,eligibility:reason(active,member,day,today)};
}

// No edits to the wooden-post journal, Iron Palm records or battle stats.
// 7k7k 566794 gives light practice its own 10-point limit. It survives
// changing teams and is NOT written to the older shared allowance.
export function createSummit({db,now,transaction,getIronPalm,isDeploymentDraining}){
 db.exec(`CREATE TABLE IF NOT EXISTS kung_fu_summits(
  account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
  serial INTEGER NOT NULL,finished INTEGER NOT NULL,updated_at INTEGER NOT NULL,
  active TEXT CHECK(active IS NULL OR json_valid(active)),latest TEXT CHECK(latest IS NULL OR json_valid(latest))
 ) STRICT;
 CREATE TABLE IF NOT EXISTS kung_fu_summit_orders(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  request_id TEXT NOT NULL,intent TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
  PRIMARY KEY(account,request_id)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS kung_fu_summit_days(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, day TEXT NOT NULL,
  finished INTEGER NOT NULL CHECK(finished>0),points INTEGER NOT NULL CHECK(points BETWEEN 0 AND 10),
  PRIMARY KEY(account,day)
 ) STRICT;`);
 const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
 function read(account){
  const row=one('SELECT * FROM kung_fu_summits WHERE account=?',account);
  return {serial:row?.serial||0,finished:row?.finished||0,lastAt:row?.updated_at||0,
   active:parse(row?.active),latest:parse(row?.latest)};
 }
 function write(account,s,time,receipt,intent){
  run(`INSERT INTO kung_fu_summits VALUES(?,?,?,?,?,?)
    ON CONFLICT(account) DO UPDATE SET serial=excluded.serial,finished=excluded.finished,
    updated_at=excluded.updated_at,active=excluded.active,latest=excluded.latest`,
    account,s.serial,s.finished,time,s.active&&JSON.stringify(s.active),s.latest&&JSON.stringify(s.latest));
  run('INSERT INTO kung_fu_summit_orders VALUES(?,?,?,?)',account,receipt.requestId,intent,JSON.stringify(receipt));
 }
 const daily=(account,day)=>one('SELECT finished,points FROM kung_fu_summit_days WHERE account=? AND day=?',account,day)||
  {finished:0,points:0};
 function settle(account,a,s,member,day,receipt){
  const today=daily(account,day),status=reason(a,member,day,today);
  const points=status==='eligible'?Math.min(R.points,R.daily-today.points):0;
  if(points){
   if(!Number.isSafeInteger(member.total+points))fail('LIMIT','堂贡献已满，请核对记录。');
   // Keep today's legacy allowance intact. Only cumulative contribution
   // advances. Existing exchange receipts continue to spend that balance.
   const {teamId,joined,rank,total,daily:legacy}=member;
   run(`INSERT INTO team_growth_members(account,team_id,joined_at,rank,contribution,day,day_contribution)
      VALUES(?,?,?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET
      team_id=excluded.team_id,joined_at=excluded.joined_at,rank=excluded.rank,
      contribution=excluded.contribution,day=excluded.day,day_contribution=excluded.day_contribution`,
     account,teamId,joined,rank,total+points,day,legacy);
  }
  run(`INSERT INTO kung_fu_summit_days VALUES(?,?,?,?) ON CONFLICT(account,day)
    DO UPDATE SET finished=excluded.finished,points=excluded.points`,account,day,today.finished+1,today.points+points);
  const result=status==='eligible'?'credited':status;
  Object.assign(receipt,{result,points,teamName:points?member.teamName:null,
    source:'light-summit',dailyAfter:today.points+points,totalAfter:points?member.total+points:null,finished:++s.finished});
  s.active=null;s.latest=receipt;
 }
 return function summitAction(account,b,ctx){
  const intent=validate(b,account);
  return transaction(()=>{
   const {profile,palm}=getIronPalm(account,ctx),{server}=profile,time=now(),day=contributionDay(time);
   const s=read(account);
   const saved=b.requestId&&one('SELECT intent,receipt FROM kung_fu_summit_orders WHERE account=? AND request_id=?',account,b.requestId);
   const inspect=b.action==='summitView'||b.action==='summitCheck';
   if(!inspect&&saved&&saved.intent!==intent)fail('CONFLICT','这张练习单已用于另一段动作。');
   if(server!==b.server&&(!saved||inspect))fail('SERVER','已更换站台，请重开秘籍核对。');
   let receipt=parse(saved?.receipt);
   if(!inspect&&!saved){
    if(isDeploymentDraining?.())fail('PAUSED','练功册正在更新，请稍后接着练。',503);
    if(time<s.lastAt)fail('CLOCK','计时尚未同步，请稍后再核对。');
    const member=contributionMember(one,account,day);
    receipt={action:b.action,requestId:b.requestId,owner:account,server,day,at:time,
     serial:++s.serial,points:0};
    if(b.action==='summitStart'){
     if(b.day!==day||b.serial!==s.serial-1||palm.ticket!==b.ticket||s.active)
      fail('STALE','练习进度、日期或转盘已变，请先读回当前记录。');
     s.active={runId:randomUUID(),seed:randomInt(16777216),server,day,zone:0,startedAt:time,
       checkpointAt:time,boosts:0,rescues:0,jumps:0,
       member:member?{teamId:member.teamId,joined:member.joined,epoch:member.epoch}:null};
     Object.assign(receipt,{result:'start',runId:s.active.runId,zone:0});
    }else{
     const a=s.active;
     if(!a||a.runId!==b.runId||a.zone!==b.zone)fail('STALE','这一段已经变化，请读回山上的最新记录。');
     Object.assign(receipt,{runId:a.runId,zone:a.zone,origin:a.server,startDay:a.day});
     if(b.action==='summitQuit'){
      s.active=null;receipt.result='quit';
     }else{
      if(a.server!==server)fail('STATION','请回原站台接着练，或明确放弃这一轮。');
      if((time-a.checkpointAt)*R.hz<b.frames*1000)
       fail('EARLY','石台还没走到这里，请稍后核对。');
      const replayed=replay(a.seed,a.zone,b);
      if(!replayed)fail('PATH','未完成这一段石台，请从本区重新起跳。',400);
      a.boosts+=replayed.boosts;a.rescues+=replayed.rescues;a.jumps+=replayed.jumps;
      a.zone++;a.checkpointAt=time;
      Object.assign(receipt,{result:'checkpoint',phase:b.phase,frames:b.frames,
        boosts:a.boosts,rescues:a.rescues,jumps:a.jumps});
      if(a.zone===R.zones.length)settle(account,a,s,member,day,receipt);
     }
    }
    write(account,s,time,receipt,intent);
   }
   const m=contributionMember(one,account,day),today=daily(account,day);
   // The existing Iron Palm router uses receipt.changed for avatar broadcasts.
   // These runs only change the drill and member ledgers, never a profile.
   return {profile,receipt:{action:b.action,owner:account,changed:false},summit:{owner:account,scene:'9',server,day,time,cap,points:R.points,limit:R.daily,
      serial:s.serial,finished:s.finished,active:publicRun(s.active,m,day,today),
      latest:s.latest,today,
      member:m?{teamId:m.teamId,name:m.teamName,total:m.total,daily:m.daily}:null},
     summitReceipt:receipt,replayed:!!saved};
  });
 };
}
