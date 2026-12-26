// 推推 45122，2012-09-06 至 09-12。每天从猜对者中抽一位送草莓帽。
// 本机选用四位候选人，每人每天一票。随机签在投稿时写入，整期结束后公布。
import {randomUUID,createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

const topic=45122,day=86400000,week=day*7,zone=28800000;
const names={mayor:'巴拉布市长',rabbit:'抱抱兔',bird:'啾啾',yambean:'地瓜'};
const right='bird',aliases=['10108','caomei'];
const stamp=t=>Number.isSafeInteger(t)&&t>=0&&t<8e15;
const sep=y=>Date.UTC(y,8,6)-zone;
const hash=values=>createHash('sha256').update(JSON.stringify(values)).digest('hex');
const fail=(code,text,status=409)=>{throw new ApiError(status,'TEACHER_'+code,text);};
const validId=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(s);
export function teacherPeriod(time){
 const y=new Date(time+zone).getUTCFullYear(),first=time<sep(y)?sep(y-1):sep(y);
 const start=first+Math.min(51,Math.floor((time-first)/week))*week;
 return {start,end:start+week,annual:start===first};
}
function parse(b){
 const bad=()=>fail('FORM','请重新核对这次推推。',400);
 if(!b||!stamp(b.period))bad();
 const fields=['action','period'];
 if(b.action==='read'){
  fields.push('page');if(!Number.isSafeInteger(b.page)||b.page<1)bad();
 }else{
  fields.push('owner','server','requestId','ticket','confirmed');
  if(!Number.isSafeInteger(b.server)||b.server<1||typeof b.owner!=='string'||!validId(b.requestId)||
    typeof b.ticket!=='string'||!(/^[a-f0-9]{64}$/).test(b.ticket)||b.confirmed!==true)bad();
  if(b.action==='guess'||b.action==='hide'||b.action==='show'){
   fields.push('day');if(!Number.isInteger(b.day)||b.day<1||b.day>7)bad();
   if(b.action==='guess'){
    fields.push('choice','publish');
    if(typeof b.choice!=='string'||!Object.hasOwn(names,b.choice)||b.publish!==true)bad();
   }
  }else if(b.action!=='claim')bad();
 }
 if(Object.keys(b).length!==fields.length||!fields.every(k=>Object.hasOwn(b,k)))bad();
 return b;
}

export function createTeacherTopic({db,transaction,now,requireProfile,getLiveActor,isDeploymentDraining,persist,reserved}){
 db.exec(`CREATE TABLE IF NOT EXISTS teacher_books(
   period INTEGER NOT NULL,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   number INTEGER NOT NULL CHECK(number>0),PRIMARY KEY(period,account),UNIQUE(period,number)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS teacher_guesses(
   period INTEGER NOT NULL,account TEXT NOT NULL,day INTEGER NOT NULL CHECK(day BETWEEN 1 AND 7),
   submitted INTEGER NOT NULL,choice TEXT NOT NULL CHECK(choice IN ('mayor','rabbit','bird','yambean')),
   lot TEXT NOT NULL,visible INTEGER NOT NULL CHECK(visible IN (0,1)),version INTEGER NOT NULL,
   PRIMARY KEY(period,account,day),
   FOREIGN KEY(period,account) REFERENCES teacher_books(period,account) ON DELETE CASCADE
 ) STRICT;
 CREATE INDEX IF NOT EXISTS teacher_wall ON teacher_guesses(period,submitted DESC) WHERE visible=1;
 CREATE INDEX IF NOT EXISTS teacher_lots ON teacher_guesses(period,choice,day,lot);
 CREATE TABLE IF NOT EXISTS teacher_actions(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,request_id)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS teacher_prizes(
   period INTEGER NOT NULL,account TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(period,account),
   FOREIGN KEY(period,account) REFERENCES teacher_books(period,account) ON DELETE CASCADE
 ) STRICT;`);
 const book=db.prepare('SELECT number FROM teacher_books WHERE period=? AND account=?');
 const register=db.prepare(`INSERT INTO teacher_books(period,account,number)
    SELECT ?,?,coalesce(max(number),0)+1 FROM teacher_books WHERE period=?`);
 const add=db.prepare('INSERT INTO teacher_guesses VALUES(?,?,?,?,?,?,1,1)');
 const mine=db.prepare('SELECT day,choice,visible,version FROM teacher_guesses WHERE period=? AND account=? ORDER BY day');
 const flip=db.prepare('UPDATE teacher_guesses SET visible=?,version=version+1 WHERE period=? AND account=? AND day=? AND visible<>?');
 const history=db.prepare(`SELECT b.period,p.receipt IS NOT NULL AS paid FROM teacher_books b
    LEFT JOIN teacher_prizes p USING(period,account) WHERE b.account=? AND b.period<? ORDER BY b.period DESC`);
 const wall=' FROM teacher_guesses g JOIN teacher_books b USING(period,account) WHERE g.period=? AND g.account<>? AND g.visible=1';
 const count=db.prepare('SELECT count(*) n'+wall);
 const feed=db.prepare('SELECT b.number,g.day,g.choice'+wall+' ORDER BY g.submitted DESC,g.rowid DESC LIMIT 4 OFFSET ?');
 // The lowest independent random lot wins. Never expose lots, even after closing.
 // Hiding a guess changes only the wall, and cannot change the draw.
 const pick=db.prepare(`SELECT b.number FROM teacher_guesses g JOIN teacher_books b USING(period,account)
    WHERE g.period=? AND g.choice=? AND g.day=? ORDER BY g.lot,b.number LIMIT 1`);
 const old=db.prepare('SELECT digest,receipt FROM teacher_actions WHERE account=? AND request_id=?');
 const record=db.prepare('INSERT INTO teacher_actions VALUES(?,?,?,?)');
 const prize=db.prepare('SELECT receipt FROM teacher_prizes WHERE period=? AND account=?');
 const award=db.prepare('INSERT INTO teacher_prizes VALUES(?,?,?)');
 function actor(account,ctx){
  const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
  if(!live||live.server!==p.server||live.scene!==p.scene)
   fail('ROOM','请等房间和站台同步后再打开教师节话题。');
  return p;
 }
 const hasHat=p=>p.inventory.caps.some(c=>aliases.includes(String(c[0])))||aliases.some(id=>reserved(p.account,id));
 function page(p,time,period=teacherPeriod(time).start,num=1){
  const {account,server}=p;
  const round=teacherPeriod(period),active=teacherPeriod(time);
  if(period!==round.start||period>active.start)fail('DATE','请重新选择教师节话题的期次。');
  const open=time<round.end,today=open?Math.floor((time-period)/day)+1:null;
  const number=book.get(period,account)?.number??null;
  const guesses=mine.all(period,account);
  const winners=open?null:Array.from({length:7},(_,i)=>pick.get(period,right,i+1)?.number??null);
  const reward=!number||open?null:winners.includes(number)?'10108':'coins';
  const receipt=JSON.parse(prize.get(period,account)?.receipt??'null');
  const ready=!!reward&&!receipt,kept=reward==='10108'&&(receipt?receipt.kept:hasHat(p));
  const pages=Math.max(1,Math.ceil(count.get(period,account).n/4)),index=Math.min(num,pages);
  const ticket=hash([topic,account,server,period,number,today,guesses,reward,receipt?.requestId,
    ready&&reward==='coins'?p.coins:null,kept]);
  return {topic,account,server,now:time,period,end:round.end,current:active.start,previous:teacherPeriod(active.start-1).start,
   annual:round.annual,today,open,number,guesses,choices:{...names},answer:open?null:right,winners,reward,kept,
   ready,receipt,ticket,balance:reward==='coins'?p.coins:null,periods:history.all(account,active.start),page:index,pages,feed:feed.all(period,account,(index-1)*4)};
 }

 function claim(p,v,r){
  if(!v.ready)fail('PRIZE','请等本期结束后再看可领奖励。');
  r.reward=v.reward;r.kept=v.kept;
  if(v.reward==='coins'){
   const before=p.coins;
   if(!Number.isSafeInteger(before)||before<0||before>1_000_000_000-300)
    fail('FULL','请先为 300 盒币留出空间。');
   p.coins+=300;
   r.before=before;r.after=p.coins;
  }else if(!v.kept){
   if(p.inventory.caps.length>=10000)fail('FULL','请为草莓帽留一个盒帽位置。');
   p.inventory.caps.push(['10108','草莓帽',0,'Infinity']);
  }
  if(!v.kept)persist(p);
  r.revision=p.revision;
  award.run(v.period,p.account,JSON.stringify(r));
 }
 function getTeacherTopic(account,ctx){
  return {teacher:page(actor(account,ctx),now())};
 }
 function teacherTopicAction(account,body,ctx){
  const b=parse(body),{action,period,server,ticket,requestId}=b;
  if(action==='read')return {teacher:page(actor(account,ctx),now(),period,b.page)};
  const key=requestId.toLowerCase().replaceAll('-','');
  const digest=hash([action,server,period,ticket,b.day,b.choice]);
  return transaction(()=>{
   const p=actor(account,ctx),at=now();
   if(account!==b.owner||p.server!==server)fail('ROOM','账号或站台有变化，请重新打开。');
   const answer=(receipt,replayed)=>({teacher:page(p,at,period),receipt,replayed,...(action==='claim'?{profile:p}:{})});
   const cached=old.get(account,key);
   if(cached){
    const receipt=JSON.parse(cached.receipt);
    if(cached.digest!==digest||requestId!==receipt.requestId)fail('CONFLICT','收据与这次操作不符。');
    return answer(receipt,true);
   }
   if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
   const v=page(p,at,period);
   if(v.ticket!==ticket)fail('STALE','日期、推推或背包有变化，请再看一次。');
   const r={topic,action,requestId,server,ticket,period,at,number:v.number};
   if(action==='claim')claim(p,v,r);
   else if(action==='guess'){
    if(!v.open||v.today!==b.day)fail('DAY','请重新核对今天的日期。');
    if(v.guesses.some(g=>g.day===b.day))fail('SENT','今天已经猜过，明天再来吧。');
    if(!v.number){
     register.run(period,account,period);r.number=book.get(period,account).number;
    }
    add.run(period,account,b.day,at,b.choice,randomUUID());
    r.day=b.day;r.choice=b.choice;r.visible=true;r.version=1;
   }else{
    const show=action==='show';
    if(!flip.run(+show,period,account,b.day,+show).changes)fail('GUESS','请选择自己发过的猜测。');
    const changed=mine.all(period,account).find(g=>g.day===b.day);
    r.day=b.day;r.choice=changed.choice;r.visible=show;r.version=changed.version;
   }
   record.run(account,key,digest,JSON.stringify(r));
   return answer(r,false);
  });
 }
 return {getTeacherTopic,teacherTopicAction};
}
