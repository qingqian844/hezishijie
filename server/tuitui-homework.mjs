// 推推 41166，2012 年 7 月 19 日至 25 日。重温期间只用本机投稿。
// The archive names two prompts and the most active contributor. Ties,
// review, moderation, post limits and weekly reruns are local choices.
import {randomUUID,createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

const topic=41166,day=86400000,week=7*day,zone=28800000,limit=30;
const prompts={task:'你想给老师布置什么作业？',late:'老师没做完，你会怎么办？'};
const examples={
 task:['画一张从教室到操场的藏宝图。','用三句话写一篇没有作业的日记。','学会翻一朵漂亮的纸花，明天教给全班。','给操场上的大树编一个童话。','采访三位同学，问问大家最喜欢哪节课。','把最难的一道题画成四格漫画。'],
 late:['先听老师说说卡在哪一步了。','请老师下次把自己的解题办法讲给我们听。','我来当小老师，陪老师一起补完。','今天先改好一半，剩下的明天再交。','请老师用一个故事来换一次延期。','约定明天一起检查作业，完成了就盖小红花。']
};
export const homeworkPrompt=k=>Object.hasOwn(prompts,k)?prompts[k]:null;
const validId=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(s);
const validTime=t=>Number.isSafeInteger(t)&&t>=0&&t<8e15;
const fail=(code,message,status=409)=>{throw new ApiError(status,'HOMEWORK_'+code,message);};
const hash=parts=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const july=y=>Date.UTC(y,6,19)-zone;
export function homeworkPeriod(time){
 const y=new Date(time+zone).getUTCFullYear(),base=time<july(y)?july(y-1):july(y);
 const start=base+Math.min(51,Math.floor((time-base)/week))*week;
 return {start,end:start+week,open:time<start+week,annual:start===base};
}
function clean(s){
 if(typeof s!=='string'||s.length>112||/[\p{Cc}\p{Cf}\p{Cs}<>\u2028\u2029]/u.test(s))
  fail('TEXT','请用一行写下你的想法。',400);
 const line=s.normalize('NFC').trim(),check=line.normalize('NFKC').replace(/\s/gu,'');
 if(!/\p{L}/u.test(check)||[...line].length>48||/(?:https?:|www\.|[\d]{7,}|[\w.+-]+@[\w.-]+\.)/iu.test(check))
  fail('TEXT','请写 1 至 48 字，不要填联系方式或链接。',400);
 return line;
}
function parse(b){
 const fields=['action','period','requestId','owner','server','ticket','confirmed'];
 const bad=()=>fail('FORM','请重新核对作业推推。',400);
 if(!b||!validId(b.requestId)||!validTime(b.period)||typeof b.owner!=='string'||
    !Number.isSafeInteger(b.server)||b.server<1||typeof b.ticket!=='string'||
    !/^[a-f0-9]{64}$/.test(b.ticket)||b.confirmed!==true)bad();
 if(b.action==='post'){
  fields.push('prompt','text','publish');
  if(typeof b.prompt!=='string'||!homeworkPrompt(b.prompt)||b.publish!==true)bad();
 }else if(b.action==='withdraw'){
  fields.push('id');if(!validId(b.id))bad();
 }else if(b.action!=='claim')bad();
 if(Object.keys(b).length!==fields.length||!fields.every(k=>Object.hasOwn(b,k)))bad();
 return b.action==='post'?{...b,text:clean(b.text)}:b;
}

export function createHomeworkTopic({db,transaction,now,requireProfile,getLiveActor,isDeploymentDraining,trialPeriods}){
 db.exec(`CREATE TABLE IF NOT EXISTS homework_books(
   period INTEGER NOT NULL,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   number INTEGER NOT NULL CHECK(number>0),PRIMARY KEY(period,account),UNIQUE(period,number)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS homework_posts(
   id TEXT PRIMARY KEY,period INTEGER NOT NULL,account TEXT NOT NULL,
   submitted INTEGER NOT NULL,prompt TEXT NOT NULL CHECK(prompt IN ('task','late')),
   reason TEXT,signature TEXT NOT NULL,state TEXT NOT NULL
     CHECK(state IN ('pending','approved','rejected','withdrawn','hidden')),
   reviewed INTEGER,FOREIGN KEY(period,account) REFERENCES homework_books(period,account) ON DELETE CASCADE,
   UNIQUE(period,account,signature)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS homework_feed ON homework_posts(period,submitted DESC) WHERE state='approved';
 CREATE TABLE IF NOT EXISTS homework_actions(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,request_id)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS homework_prizes(
   account TEXT NOT NULL,period INTEGER NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,period),
   FOREIGN KEY(period,account) REFERENCES homework_books(period,account) ON DELETE CASCADE
 ) STRICT;`);
 const mine=db.prepare(`SELECT id,prompt,submitted,reason AS text,state FROM homework_posts
    WHERE period=? AND account=? ORDER BY submitted DESC,rowid DESC`);
 const history=db.prepare(`SELECT b.period,p.receipt IS NOT NULL AS paid
    FROM homework_books b LEFT JOIN homework_prizes p USING(period,account)
    WHERE b.account=? AND b.period<? ORDER BY b.period DESC`);
 const register=db.prepare(`INSERT INTO homework_books(period,account,number)
    SELECT ?,?,coalesce(max(number),0)+1 FROM homework_books WHERE period=?`);
 const submit=db.prepare('INSERT INTO homework_posts VALUES(?,?,?,?,?,?,?,?,?)');
 const duplicate=db.prepare('SELECT 1 FROM homework_posts WHERE period=? AND account=? AND signature=?');
 const remove=db.prepare(`UPDATE homework_posts SET reason=NULL,
    state=CASE WHEN state='approved' AND ? THEN 'hidden' ELSE 'withdrawn' END
    WHERE period=? AND account=? AND id=? AND state IN ('approved','pending')`);
 const scores=db.prepare(`SELECT number,account=? AS self,
    count(*) FILTER (WHERE state IN ('approved','hidden') AND prompt='task') AS tasks,
    count(*) FILTER (WHERE state IN ('approved','hidden') AND prompt='late') AS replies,
    count(*) FILTER (WHERE state='pending') AS pending,max(state='rejected') AS blocked
    FROM homework_books JOIN homework_posts USING(period,account)
    WHERE period=? GROUP BY number ORDER BY number`);
 const feed=` FROM homework_posts p JOIN homework_books b USING(period,account)
    WHERE p.period=? AND p.account<>? AND p.state='approved'
    AND NOT EXISTS(SELECT 1 FROM homework_posts x WHERE x.period=p.period AND x.account=p.account AND x.state='rejected')`;
 const count=db.prepare('SELECT count(*) AS n'+feed);
 const visible=db.prepare('SELECT b.number,p.submitted,p.prompt,p.reason AS text'+feed+' ORDER BY p.submitted DESC,p.rowid DESC LIMIT 4 OFFSET ?');
 const old=db.prepare('SELECT digest,receipt FROM homework_actions WHERE account=? AND request_id=?');
 const record=db.prepare('INSERT INTO homework_actions VALUES(?,?,?,?)');
 const paid=db.prepare('SELECT receipt FROM homework_prizes WHERE account=? AND period=?');
 const award=db.prepare('INSERT INTO homework_prizes VALUES(?,?,?)');
 function current(account,ctx){
  const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
  if(!live||live.server!==p.server||live.scene!==p.scene)fail('ROOM','请等站台同步后再看作业话题。');
  return p;
 }
 function board(account,period,open){
  const books=scores.all(account,period);
  const me=books.find(r=>r.self);
  const waiting=books.some(r=>!r.blocked&&r.pending>0);
  const ranked=books.filter(r=>!r.blocked&&r.tasks&&r.replies)
    .map(r=>({number:r.number,count:r.tasks+r.replies}))
    .sort((a,b)=>b.count-a.count||a.number-b.number);
  const best=ranked[0]?.count??0;
  const score=ranked.find(r=>r.number===me?.number);
  const rank=score?ranked.findIndex(r=>r.count===score.count)+1:null;
  const finished=!open&&!waiting;
  return {number:me?.number??null,tasks:me?.tasks??0,replies:me?.replies??0,pending:me?.pending??0,
    blocked:!!me?.blocked,rank,best,waiting,finished,won:finished&&rank===1,
    leaders:ranked.slice(0,5),winners:finished?ranked.filter(r=>r.count===best).map(r=>r.number):[]};
 }

 const lastEnd=account=>trialPeriods(account).at(-1)?.expiresAt??null;
 function page({account,server},time,period=homeworkPeriod(time).start,num=1){
  const round=homeworkPeriod(period),active=homeworkPeriod(time);
  if(period!==round.start||period>active.start)fail('DATE','请重新查看活动日期。');
  const open=period===active.start&&active.open;
  const rows=mine.all(period,account);
  // A closed public result can be checked by everyone even if they did not submit.
  const past=history.all(account,active.start);
  const summary=board(account,period,open);
  const receipt=JSON.parse(paid.get(account,period)?.receipt??'null');
  const ready=summary.won&&!receipt,previousEnd=lastEnd(account);
  const pages=Math.max(1,Math.ceil(count.get(period,account).n/4)),index=Math.min(num,pages);
  const ticket=hash([topic,account,server,period,open,rows.map(r=>[r.id,r.state]),summary.finished,summary.won,
    receipt?.requestId,ready?previousEnd:null]);
  return {topic,account,server,now:time,period,end:round.end,current:active.start,previous:homeworkPeriod(active.start-1).start,annual:round.annual,open,
    prompts,examples,limit,remaining:limit-rows.length,...summary,ticket,receipt,ready,previousEnd,
    entries:rows.filter(r=>r.state!=='withdrawn'&&r.state!=='hidden'),
    periods:past,feed:visible.all(period,account,(index-1)*4),page:index,pages};
 }
 function post(v,b,r){
  if(!v.open)fail('CLOSED','本期已经结束。');
  if(v.blocked)fail('BLOCKED','本期的投稿资格已取消。');
  if(!v.remaining)fail('FULL','本期投稿已满。');
  const signature=hash(b.text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,''));
  if(duplicate.get(v.period,v.account,signature))fail('SAME','这句话已经提交过，换个想法吧。');
  if(!v.number)register.run(v.period,v.account,v.period);
  const id=randomUUID(),automatic=examples[b.prompt].includes(b.text);
  submit.run(id,v.period,v.account,r.at,b.prompt,b.text,signature,automatic?'approved':'pending',automatic?r.at:null);
  Object.assign(r,{id,prompt:b.prompt,automatic});
 }
 function redeem(v,r){
  if(v.receipt)fail('PAID','这一期的密使体验已经领取。');
  if(v.open)fail('OPEN','话题还未结束。');
  if(v.waiting)fail('WAIT','还有推推待审核，请稍后再看榜单。');
  if(!v.ready)fail('RANK','请核对本期榜单和两道题的有效推推数。');
  const from=Math.max(r.at,v.previousEnd??0);
  Object.assign(r,{number:v.number,count:v.best,days:3,previousEnd:v.previousEnd,from,expiresAt:from+3*day});
  award.run(v.account,v.period,JSON.stringify(r));
 }
 function getHomeworkTopic(account,ctx){
  return {homework:page(current(account,ctx),now())};
 }
 function homeworkTopicAction(account,body,ctx){
  if(body?.action==='read'){
   if(!validTime(body.period)||!Number.isSafeInteger(body.page)||body.page<1||
      Object.keys(body).some(k=>!['action','period','page'].includes(k)))
    fail('FORM','请重新选择期次和页码。',400);
   return {homework:page(current(account,ctx),now(),body.period,body.page)};
  }
  const b=parse(body),{action,requestId,server,period,ticket}=b;
  const key=requestId.toLowerCase().replaceAll('-','');
  const digest=hash([action,server,period,ticket,b.id,b.prompt,b.text]);
  return transaction(()=>{
   const p=current(account,ctx),at=now();
   if(account!==b.owner||p.server!==server)fail('ROOM','请重新核对账号和站台。');
   const answer=(receipt,replayed)=>({homework:page(p,at,period),receipt,replayed});
   const cached=old.get(account,key);
   if(cached){
    const receipt=JSON.parse(cached.receipt);
    if(cached.digest!==digest||requestId!==receipt.requestId)fail('CONFLICT','收据与本次操作不符。');
    return answer(receipt,true);
   }
   if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
   const v=page(p,at,period);
   if(v.ticket!==ticket)fail('STALE','投稿、评审或密使时间有变化，请重新查看。');
   const receipt={topic,action,period,server,requestId,ticket,at};
   if(action==='post')post(v,b,receipt);
   else if(action==='withdraw'){
    if(!remove.run(+!v.open,period,account,b.id).changes)fail('POST','这条推推已撤回或不属于你。');
    receipt.id=b.id;
   }else redeem(v,receipt);
   record.run(account,key,digest,JSON.stringify(receipt));
   return answer(receipt,false);
  });
 }
 return {getHomeworkTopic,homeworkTopicAction};
}
