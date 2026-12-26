// 盒报 2012-11-07，见面会在推推 49800 举行。问题通过后即可领糖，无需等待回答。
// 本机用会场编号、单独的糖果记录和审核队列。示范问答由本项目编写。
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

const examples=[
 ['采访的时候，怎样让对方愿意多讲一些？','我会先问一个具体的小问题，听完再追问当时的感受。'],
 ['两处公告写的比赛日期不同，该相信哪一处？','我会核对发布的日期，找有没有更新或延期通知，弄清楚再写。'],
 ['采访笔记里有朋友的真实姓名，交稿前该怎么做？','先请对方确认能写的内容，再换成双方同意的化名。']
];
const fail=(code,text,status=409)=>{throw new ApiError(status,'MEETING_'+code,text);};
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const positive=n=>nat(n)&&n>0;
const uuid=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(s);

export function meetingText(value){
 if(typeof value!=='string'||value.length>300||/[\p{Cc}\p{Cs}\p{Cf}<>\u2028\u2029]/u.test(value))
  fail('TEXT','请用一行纯文字。',400);
 const text=value.trim().normalize('NFC');
 if(!/\p{L}/u.test(text)||[...text].length>100)fail('TEXT','请填写 1 至 100 字的内容。',400);
 const line=text.normalize('NFKC').replaceAll(/\s/gu,'');
 if(/https?:|www\.|\d{7,}|[\w.+-]+@[\w.-]+\./i.test(line))fail('TEXT','请不要填写链接和联系方式。',400);
 return text;
}

function parse(input){
 const bad=()=>fail('INPUT','请重新打开小记者见面会。',400);
 if(!input||typeof input!=='object'||Array.isArray(input))bad();
 const b={...input},keys=['action'];
 const thread=()=>{keys.push('thread');if(!positive(b.thread))bad();};
 if(b.action==='board'){
  keys.push('tab','page');
  if(!['all','open','mine','thread'].includes(b.tab)||!positive(b.page)||b.page>1000000)bad();
  if(b.tab==='thread')thread();
 }else{
  keys.push('owner','server','scene','requestId','confirmed','version');
  if(typeof b.owner!=='string'||typeof b.scene!=='string'||!positive(b.server)||!uuid(b.requestId)||
     b.confirmed!==true||!nat(b.version))bad();
  if(b.action==='ask'||b.action==='answer'){
   keys.push('text','publish');
   if(b.publish!==true)bad();
   if(b.action==='answer')thread();
   b.text=meetingText(b.text);
  }else if(b.action==='withdraw'){
   keys.push('id');
   if(!positive(b.id))bad();
  }else if(b.action!=='claim')bad();
 }
 if(Object.keys(b).length!==keys.length||keys.some(k=>!Object.hasOwn(b,k)))bad();
 return b;
}

function schema(db){
 db.exec(`CREATE TABLE IF NOT EXISTS junior_meet_people(
   number INTEGER PRIMARY KEY AUTOINCREMENT,
   account TEXT NOT NULL UNIQUE REFERENCES users(account) ON DELETE CASCADE,
   version INTEGER NOT NULL DEFAULT 0 CHECK(version>=0),
   qualified INTEGER CHECK(qualified IS NULL OR qualified>=0),
   prize TEXT CHECK(prize IS NULL OR (qualified IS NOT NULL AND json_valid(prize)))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS junior_meet_posts(
   id INTEGER PRIMARY KEY AUTOINCREMENT,
   author INTEGER REFERENCES junior_meet_people(number) ON DELETE CASCADE,
   thread INTEGER REFERENCES junior_meet_posts(id) ON DELETE CASCADE,
   state TEXT NOT NULL CHECK(state IN ('pending','approved','withdrawn','rejected','closed')),
   submitted INTEGER NOT NULL,checked INTEGER,text TEXT,
   CHECK(author IS NOT NULL OR (thread IS NOT NULL AND state NOT IN ('pending','rejected'))),
   CHECK((state IN ('withdrawn','rejected','closed'))=(text IS NULL))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS junior_meet_topic ON junior_meet_posts(thread,state,id DESC);
  CREATE INDEX IF NOT EXISTS junior_meet_mine ON junior_meet_posts(author,id DESC);
  CREATE UNIQUE INDEX IF NOT EXISTS junior_meet_answer ON junior_meet_posts(thread,coalesce(author,0))
   WHERE thread IS NOT NULL AND state IN ('pending','approved');
  CREATE TABLE IF NOT EXISTS junior_meet_actions(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,request_id)
  ) STRICT;`);
}

export function createJuniorMeeting({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining}){
 schema(db);
 const player=db.prepare('SELECT * FROM junior_meet_people WHERE account=?');
 const register=db.prepare('INSERT INTO junior_meet_people(account) VALUES(?)');
 const reporter=db.prepare('SELECT 1 FROM junior_desks WHERE account=? AND step=5');
 const receipt=db.prepare('SELECT digest,receipt FROM junior_meet_actions WHERE account=? AND request_id=?');
 const store=db.prepare('INSERT INTO junior_meet_actions VALUES(?,?,?,?)');
 const bump=db.prepare('UPDATE junior_meet_people SET version=version+1 WHERE number=? AND version=?');
 const qualify=db.prepare('UPDATE junior_meet_people SET qualified=coalesce(qualified,?) WHERE number=?');
 const pay=db.prepare('UPDATE junior_meet_people SET prize=? WHERE number=? AND prize IS NULL AND qualified IS NOT NULL');
 const post=db.prepare('INSERT INTO junior_meet_posts(author,thread,state,submitted,checked,text) VALUES(?,?,?,?,?,?)');
 const active="state IN ('pending','approved')";
 const same=db.prepare('SELECT 1 FROM junior_meet_posts WHERE author=? AND thread IS NULL AND text=? AND '+active);
 const replied=db.prepare('SELECT 1 FROM junior_meet_posts WHERE author=? AND thread=? AND '+active);
 const owned=db.prepare('SELECT thread FROM junior_meet_posts WHERE author=? AND id=? AND '+active);
 const remove=db.prepare("UPDATE junior_meet_posts SET text=NULL,state='withdrawn' WHERE id=?");
 const related=db.prepare('UPDATE junior_meet_people SET version=version+1 WHERE number IN (SELECT author FROM junior_meet_posts WHERE thread=? AND '+active+')');
 const close=db.prepare("UPDATE junior_meet_posts SET text=NULL,state='closed' WHERE thread=? AND "+active);
 const columns=`p.id,p.author AS number,p.thread,p.state,p.submitted,p.text,
   (SELECT count(*) FROM junior_meet_posts z WHERE z.thread=p.id AND z.state='approved') AS answers`;
 const question=db.prepare("SELECT "+columns+" FROM junior_meet_posts p WHERE p.id=? AND p.thread IS NULL AND p.state='approved'");
 const statements={};
 const open="p.thread IS NULL AND p.state='approved'";
 for(const [tab,where]of Object.entries({
  all:open,open:open+" AND NOT EXISTS (SELECT 1 FROM junior_meet_posts z WHERE z.thread=p.id AND z.state='approved')",
  mine:'p.author=?',thread:"p.thread=? AND p.state='approved'"
 })){
  const tail=' FROM junior_meet_posts p WHERE '+where;
  statements[tab]=[db.prepare('SELECT count(*) AS n'+tail),db.prepare('SELECT '+columns+tail+' ORDER BY p.id DESC LIMIT ? OFFSET ?')];
 }

 function actor(account,ctx){
  const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
  if(!live||live.scene!==p.scene||live.server!==p.server)
   fail('ROOM','请等站台连接后再打开见面会。');
  return p;
 }
 function getQuestion(id){
  const q=question.get(id);
  if(!q)fail('GONE','问题未展示或已撤回，请回到提问区。');
  return q;
 }
 function page(p,{tab='mine',page=1,thread},result={}){
  const {account,server,scene}=p,d=player.get(account);
  const number=d?.number??null,isReporter=!!reporter.get(account);
  const prize=d?.prize?JSON.parse(d.prize):null;
  const meeting={account,server,scene,number,reporter:isReporter,version:d?.version??0,
   qualified:d?.qualified!=null,prize,candy:prize?.candy??0,examples:examples.map(pair=>pair[0])};
  const row=r=>({id:r.id,thread:r.thread,number:r.number,mine:!!number&&r.number===number,
    text:r.text,state:r.state,answers:r.answers});
  const [count,select]=statements[tab],params=tab==='mine'?[number]:tab==='thread'?[thread]:[];
  const limit=tab==='thread'?2:3;
  const pages=Math.max(1,Math.ceil(count.get(...params).n/limit));
  const index=Math.min(page,pages);
  const board={tab,page:index,pages,rows:select.all(...params,limit,(index-1)*limit).map(row)};
  if(tab==='thread'){
   board.question=row(getQuestion(thread));
   board.canAnswer=isReporter&&!board.question.mine&&!replied.get(number,thread);
   board.sample=board.canAnswer?examples.find(pair=>pair[0]===board.question.text)?.[1]??null:null;
  }
  return {meeting,board,...result};
 }
 function submit(b,d,r){
  const answer=b.action==='answer';
  let sample;
  if(answer){
   const q=getQuestion(b.thread);
   if(!reporter.get(b.owner))fail('REPORTER','请先通过小记者选拔。');
   if(q.number===d.number)fail('OWN','请选择其他人的问题。');
   if(replied.get(d.number,b.thread))fail('ANSWERED','这个问题已经有你的回答了。');
   sample=examples.some(([s,t])=>s===q.text&&t===b.text);
   r.thread=b.thread;
  }else{
   if(same.get(d.number,b.text))fail('SAME','这个问题你已经问过了。');
   sample=examples.some(([s])=>s===b.text);
  }
  r.state=sample?'approved':'pending';
  r.id=post.run(d.number,b.thread??null,r.state,r.at,sample?r.at:null,b.text).lastInsertRowid;
  if(!answer&&sample)qualify.run(r.at,d.number);
 }
 function withdraw(b,d,r){
  const entry=owned.get(d.number,b.id);
  if(!entry)fail('POST','只能撤回自己仍在等待审核或展示中的内容。');
  r.id=b.id;
  if(entry.thread===null){
   related.run(b.id);
   close.run(b.id);
  }
  remove.run(b.id);
 }

 function juniorMeetingAction(account,body,ctx){
  const b=parse(body),{action,requestId,version,scene,server}=b;
  if(action==='board')return page(actor(account,ctx),b);
  const key=requestId.toLowerCase().replaceAll('-','');
  const digest=createHash('sha256').update(JSON.stringify([action,version,scene,server,b.text,b.thread,b.id])).digest('hex');
  return transaction(()=>{
   const p=actor(account,ctx);
   if(account!==b.owner||p.server!==server||p.scene!==scene)fail('ROOM','账号、站台或场景变化，请重开见面会。');
   const old=receipt.get(account,key);
   if(old){
    const record=JSON.parse(old.receipt);
    if(old.digest!==digest||record.requestId!==requestId)fail('CONFLICT','原收据与这次提交不一致。');
    return page(p,{},{receipt:record,replayed:true});
   }
   if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
   let d=player.get(account);
   if((d?.version??0)!==version)fail('STALE','提问或回答已有变化，请刷新后再试。');
   if(!d){
    register.run(account);
    d=player.get(account);
   }
   const r={action,scene,server,at:now(),requestId,version:version+1,number:d.number};
   if(action==='ask'||action==='answer')submit(b,d,r);
   else if(action==='withdraw')withdraw(b,d,r);
   else{
    r.candy=100;
    if(pay.run(JSON.stringify(r),d.number).changes!==1)
     fail('PRIZE','问题通过后可领一次糖果，不必等待回答。');
   }
   if(bump.run(d.number,version).changes!==1)fail('STALE','请重新核对见面会记录。');
   store.run(account,key,digest,JSON.stringify(r));
   return page(p,{},{receipt:r,replayed:false});
  });
 }
 return {juniorMeetingAction};
}
