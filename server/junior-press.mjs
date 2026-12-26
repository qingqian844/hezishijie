// 第八届小记者选拔。报名问答、新闻评论、采访稿、专属盒帽来自 2012 年的公告。
// 本机常驻重温，题目、短评和模拟采访由本项目编写。只按报名号展示。
import {randomUUID,createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {checkStory} from './studio-stories.mjs';

const hat='10157';
const quiz=[
 ['哪一条新闻标题交代了时间和地点？',['这件事太有趣了！','周五，盒子书屋举办故事会','大家都在说这件事'],1,'新闻标题要让人看出何时、何地、发生了什么。'],
 ['听说比赛改期了，发稿前该怎么做？',['先核对赛事公告','跟着转发就好','自己填一个时间'],0,'先找到可靠的消息来源，核对日期再发布。'],
 ['朋友只同意分享故事，稿子里该怎样署名？',['写下家庭住址','公开真实姓名','用约好的化名'],2,'采访要征得同意，尊重对方的隐私。']
];
const article={
 title:'台风来访，争霸赛的赛程变了',
 text:'2012 年 8 月，受台风影响，原定 9 日的版本更新推迟一天。第五季「隐卫冲冲冲」在 10 日、11 日举行，「勇闯试炼场」接在 12 日、13 日。你会怎样提醒队友？',
 examples:[
  '我会把改期消息贴在报名处，提醒大家周五再到赛场。',
  '先告诉队友两场比赛的日期，再一起商量练习时间。',
  '我想把新赛程画成小日历，让队友一眼看到比赛日。'
 ]
};
const guests={
 mayor:{name:'巴拉布市长',title:'勇气之翼是怎样记分的',questions:[
  ['隐卫的战果怎样记分？','看这一场实际拿到的隐卫经验。拿到一百点经验，能记十个勇气之翼。'],
  ['试炼场的第几关有关系吗？','有。闯过第一关得二十个，第二关得四十个，过关的关卡数乘二十就是这一场的数量。'],
  ['每天能进试炼场几次？','当时每天有五次机会。出发前记得看看精灵的状态。']
 ]},
 bird:{name:'啾啾',title:'带着体验券去上麻辣课堂',questions:[
  ['想参加疯狂校园，先去哪里？','来巴拉布城东找我，我会告诉你去盒子校园的路。'],
  ['在哪儿能拿到体验券？','在盒子校园战胜对手，一场可以拿到一至十张。'],
  ['收集到几张可以试一次？','凑齐六张就可以掷一次骰子。走到哪一格，看看那里等着你的是什么。']
 ]}
};
function transcript(guest,notes){
 const target=guests[guest];
 if(!target||notes.length!==3)return null;
 const lines=notes.map(i=>{
  const [q,a]=target.questions[i];
  return '问　'+q+'\n'+target.name+'　'+a;
 });
 return {title:target.title,text:lines.join('\n')};
}
const fail=(code,text,status=409)=>{throw new ApiError(status,'JUNIOR_'+code,text);};
const id=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(s);
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const index=n=>nat(n)&&n<3;
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function parse(body){
 const bad=()=>fail('FORM','请重新核对选拔操作。',400);
 if(!body||typeof body!=='object'||Array.isArray(body))bad();
 const b={...body},keys=['action'];
 const exact=()=>{if(keys.length!==Object.keys(b).length||keys.some(k=>!Object.hasOwn(b,k)))bad();};
 if(b.action==='wall'){
  keys.push('kind','page');exact();
  if(!['comment','story'].includes(b.kind)||!nat(b.page)||!b.page||b.page>1e6)bad();
  return b;
 }
 keys.push('server','scene','owner','version','confirmed','requestId');
 if(!nat(b.server)||!b.server||typeof b.scene!=='string'||typeof b.owner!=='string'||!nat(b.version)||
    b.confirmed!==true||!id(b.requestId))bad();
 if(b.action==='answer'){
  keys.push('question','choice');if(!index(b.question)||!index(b.choice))bad();
 }else if(b.action==='ask'){
  keys.push('guest','question');
  if(!index(b.question)||typeof b.guest!=='string'||!Object.hasOwn(guests,b.guest))bad();
 }else if(b.action==='withdraw'){
  keys.push('id');if(!id(b.id))bad();
 }else if(b.action==='comment'||b.action==='file'){
  keys.push('publish','text');
  if(b.publish!==true||typeof b.text!=='string')bad();
  if(b.action==='file'){
   keys.push('title');
   Object.assign(b,checkStory({title:b.title,text:b.text}));
  }else{
   if(b.text.length>200||/[\p{Cc}\p{Cs}\p{Cf}<>\u2028\u2029]/u.test(b.text))
    fail('TEXT','请把评论写在一行。',400);
   b.text=b.text.trim().normalize('NFC');
   if(!/\p{L}/u.test(b.text)||[...b.text].length>80)fail('TEXT','请写下 1 至 80 字的评论。',400);
  }
  const text=((b.title??'')+' '+b.text).normalize('NFKC').toLowerCase().replaceAll(/\s/gu,'');
  if(/https?:|www\.|\d{7,}|[\w.+-]+@[\w.-]+\./i.test(text))fail('TEXT','请不要留下链接或联系方式。',400);
 }else if(!['enrol','reset','claim'].includes(b.action))bad();
 exact();
 return b;
}

function schema(db){
 db.exec(`CREATE TABLE IF NOT EXISTS junior_desks(
   number INTEGER PRIMARY KEY AUTOINCREMENT,
   account TEXT NOT NULL UNIQUE REFERENCES users(account) ON DELETE CASCADE,
   joined INTEGER NOT NULL,step INTEGER NOT NULL CHECK(step BETWEEN 0 AND 5),
   version INTEGER NOT NULL CHECK(version>0),guest TEXT CHECK(guest IN ('mayor','bird')),
   notes TEXT NOT NULL CHECK(json_valid(notes)),claim TEXT CHECK(claim IS NULL OR json_valid(claim))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS junior_works(
   id TEXT PRIMARY KEY,desk INTEGER NOT NULL REFERENCES junior_desks(number) ON DELETE CASCADE,
   kind TEXT NOT NULL CHECK(kind IN ('comment','story')),
   state TEXT NOT NULL CHECK(state IN ('pending','approved','withdrawn','rejected')),
   submitted INTEGER NOT NULL,checked INTEGER,title TEXT,text TEXT,
   CHECK((state IN ('withdrawn','rejected'))=(text IS NULL)),
   CHECK((text IS NULL OR kind='comment')=(title IS NULL))
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS junior_open ON junior_works(desk,kind) WHERE state IN ('pending','approved');
  CREATE INDEX IF NOT EXISTS junior_wall ON junior_works(kind,state,submitted DESC);
  CREATE TABLE IF NOT EXISTS junior_actions(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,request_id)) STRICT;`);
}

export function createJuniorPress({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining,reserved}){
 schema(db);
 const desk=db.prepare('SELECT * FROM junior_desks WHERE account=?');
 const join=db.prepare("INSERT INTO junior_desks(account,joined,step,version,notes) VALUES(?,?,0,1,'[]')");
 const update=db.prepare(`UPDATE junior_desks SET step=?,version=version+1,guest=?,notes=?,claim=?
   WHERE number=? AND version=?`);
 const receipt=db.prepare('SELECT digest,receipt FROM junior_actions WHERE account=? AND request_id=?');
 const save=db.prepare('INSERT INTO junior_actions VALUES(?,?,?,?)');
 const latest=db.prepare(`SELECT id,state,submitted,title,text FROM junior_works
   WHERE desk=? AND kind=? ORDER BY rowid DESC LIMIT 1`);
 const remove=db.prepare(`UPDATE junior_works SET state='withdrawn',text=NULL,title=NULL
   WHERE id=? AND desk=? AND state IN ('approved','pending')`);
 const send=db.prepare('INSERT INTO junior_works VALUES(?,?,?,?,?,?,?,?)');
 const count=db.prepare("SELECT count(*) AS n FROM junior_works WHERE kind=? AND state='approved'");
 const works=db.prepare(`SELECT desk AS number,title,text,submitted FROM junior_works
   WHERE kind=? AND state='approved' ORDER BY submitted DESC,rowid DESC LIMIT 3 OFFSET ?`);
 function actor(account,ctx){
  const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
  if(!live||live.scene!==p.scene||live.server!==p.server)fail('ROOM','请等站台连接后重开记者专题。');
  return p;
 }
 function view(p){
  const {account,server,scene}=p,d=desk.get(account),step=d?.step??-1;
  const guest=d?.guest??null,notes=d?JSON.parse(d.notes):[];
  if(!Array.isArray(notes)||!notes.every(index)||new Set(notes).size!==notes.length||
    !!guest!==!!notes.length||step<4&&guest||step===5&&notes.length!==3||d?.claim&&step!==5)
   fail('DATA','请核对选拔记录。');
  const work=kind=>d?latest.get(d.number,kind)??null:null;
  const x=quiz[step];
  return {account,server,scene,number:d?.number??null,version:d?.version??0,step,guest,notes,
    quiz:x?{text:x[0],options:x[1]}:null,article,comment:work('comment'),story:work('story'),
    guests:Object.fromEntries(Object.entries(guests).map(([key,g])=>[key,{name:g.name,title:g.title,
     questions:g.questions.map(([question,answer],i)=>({question,answer:key===guest&&notes.includes(i)?answer:null}))}])),
    draft:transcript(guest,notes),claim:d?.claim?JSON.parse(d.claim):null};
 }
 function wall(kind,page){
  const pages=Math.max(1,Math.ceil(count.get(kind).n/3));
  page=Math.min(page,pages);
  return {kind,page,pages,works:works.all(kind,(page-1)*3)};
 }
 function file(b,d,v,r,time){
  const comment=b.action==='comment',kind=comment?'comment':'story';
  if(d.step!==(comment?3:4)||!comment&&!v.draft)fail('STEP','请先完成当前选拔环节。');
  if(v[kind]?.state==='pending')fail('PENDING','这一份还在审核，修改前请先撤回。');
  const sample=comment?article.examples.includes(b.text):b.text===v.draft.text&&b.title===v.draft.title;
  const state=sample?'approved':'pending';
  r.id=randomUUID();r.state=state;
  send.run(r.id,d.number,kind,state,time,sample?time:null,b.title??null,b.text);
  if(sample)d.step++;
 }
 function prize(p,d,r){
  if(d.step!==5||d.claim)fail('PRIZE','请核对入选结果和领取记录。');
  r.kept=p.inventory.caps.some(row=>String(row[0])===hat)||reserved(p.account,hat);
  if(!r.kept){
   if(p.inventory.caps.length>=10000)fail('FULL','请为小记者盒帽留一个位置。');
   p.inventory.caps.push([hat,'小记者',0,'Infinity']);
   persist(p);
  }
  r.hat=hat;r.revision=p.revision;
  d.claim=JSON.stringify(r);
 }

 function getJuniorPress(account,ctx){
  return {press:view(actor(account,ctx))};
 }
 function juniorPressAction(account,body,ctx){
  const b=parse(body),{action,server,scene,requestId,version}=b;
  if(action==='wall')return {press:view(actor(account,ctx)),wall:wall(b.kind,b.page)};
  const key=requestId.toLowerCase().replaceAll('-','');
  const digest=hash([action,server,scene,version,b.question,b.choice,b.guest,b.title,b.text,b.id]);
  return transaction(()=>{
   const p=actor(account,ctx),at=now();
   if(b.owner!==account||server!==p.server||scene!==p.scene)fail('ROOM','账号、站台或场景有变化，请重新打开。');
   const reply=(receipt,replayed)=>({press:view(p),receipt,replayed,...(action==='claim'?{profile:p}:{})});
   const cached=receipt.get(account,key);
   if(cached){
    const original=JSON.parse(cached.receipt);
    if(digest!==cached.digest||original.requestId!==requestId)fail('CONFLICT','原收据和这次操作不一致。');
    return reply(original,true);
   }
   if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
   if(!['comment','withdraw'].includes(action)&&(scene!=='book'||p.visitOwner||p.visitTeamId))
    fail('BOOK','请到盒子书屋的故事泡泡机参加选拔。');
   const v=view(p);
   if(version!==v.version)fail('STALE','选拔进度有变化，请先刷新。');
   const r={action,requestId,server,scene,at,number:v.number,version:version+1};
   if(action==='enrol'){
    if(v.number)fail('JOINED','你已经有报名号了。');
    join.run(account,at);r.number=desk.get(account).number;
   }else{
    const d=desk.get(account);
    if(!d)fail('ENROL','请先到书屋报名。');
    if(action==='answer'){
     if(d.step!==b.question)fail('STEP','请核对当前题目。');
     const row=quiz[d.step];
     r.question=b.question;r.choice=b.choice;r.correct=row[2]===b.choice;r.hint=row[3];
     if(r.correct)d.step++;
    }else if(action==='ask'||action==='reset'){
     if(d.step!==4||v.story?.state==='pending')fail('STEP','现在不能更改采访笔记。');
     if(action==='reset'){
      if(!d.guest)fail('EMPTY','还没有采访笔记。');
      d.guest=null;d.notes='[]';
     }else{
      if(d.guest&&d.guest!==b.guest||v.notes.includes(b.question))fail('NOTES','请按同一次采访选择还没有问过的问题。');
      r.guest=d.guest=b.guest;r.question=b.question;
      d.notes=JSON.stringify([...v.notes,b.question]);
     }
    }else if(action==='comment'||action==='file'){
     file(b,d,v,r,at);
    }else if(action==='withdraw'){
     if(remove.run(b.id,d.number).changes!==1)fail('WORK','稿件已经撤回、退回或不属于你。');
     r.id=b.id;
    }else prize(p,d,r);
    if(update.run(d.step,d.guest,d.notes,d.claim,d.number,version).changes!==1)fail('STALE','请刷新选拔进度。');
   }
   save.run(account,key,digest,JSON.stringify(r));
   return reply(r,false);
  });
 }
 return {getJuniorPress,juniorPressAction};
}
