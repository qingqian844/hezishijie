// June 2012 assignments, forwarded by 盒子世界 on May 31 (30770382, page 4).
// Local practice uses the existing reporter qualification. The three desks
// never import old interviews, ordinary stories, private drafts or real names.
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {checkStory} from './studio-stories.mjs';

const slots={story:['title','text','publish'],news:['source','text','publish'],memo:['text','others','private']};
const fail=(code,message,status=409)=>{throw new ApiError(status,'JUNE_'+code,message);};
const bad=()=>fail('FORM','请核对这项记者任务和确认内容。',400);
const textError=()=>fail('TEXT','请按字数写下自己的文字，不要填姓名、联系方式或网址。',400);
const token=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(s);
const letters=v=>/\p{L}/u.test(v);
function line(value,max){
 if(typeof value!=='string'||/[\p{Cc}\p{Cs}\p{Cf}<>\u2028\u2029\uFFFD]/u.test(value))textError();
 const s=value.trim().normalize('NFC');
 if(!letters(s)||[...s].length>max)textError();
 return s;
}
function readText(b){
 const d={title:null,text:null,source:null,others:null};
 if(b.action==='story'){
  try{Object.assign(d,checkStory({title:b.title,text:b.text}));}
  catch(err){if(err.code==='STORY_TEXT')textError();throw err;}
  const prefix='【小记者】',name=d.title.slice(prefix.length);
  if(!d.title.startsWith(prefix)||name.includes(prefix)||name.trim()!==name||!letters(name)||!letters(d.text))textError();
 }else if(b.action==='news'){
  if(!['gift','flower'].includes(b.source))bad();
  d.source=b.source;d.text=line(b.text,150);
 }else{
  d.text=line(b.text,100);d.others=line(b.others,100);
 }
 const display=[d.title,d.text,d.others].join('').normalize('NFKC').toLowerCase().replace(/\s/gu,'');
 if(/(?:https?|ftp)[:/]|www\.|@|\uFFFD|[a-z0-9-]+\.(?:com|cn|net|org|io|cc|me|top|xyz)(?![a-z])|(?:微信号?|qq号?|手机号?|电话|住址|邮箱|wxid)[:a-z0-9]/i.test(display)||
    /\p{Nd}{7,}/u.test(display.replace(/[\p{P}\p{S}]/gu,'')))textError();
 return d;
}
function parse(b){
 if(!b||typeof b!=='object'||Array.isArray(b)||typeof b.action!=='string')bad();
 const exact=keys=>{if(Object.keys(b).length!==keys.length||keys.some(k=>!Object.hasOwn(b,k)))bad();};
 if(b.action==='wall'){
  exact(['action','kind','page']);
  if(!['story','news'].includes(b.kind)||!Number.isSafeInteger(b.page)||b.page<1)bad();
  return;
 }
 const withdraw=b.action==='withdraw';
 if(!withdraw&&!Object.hasOwn(slots,b.action))bad();
 exact(['action','owner','server','scene','version','requestId','confirmed',...(withdraw?['id']:slots[b.action])]);
 if(!token(b.requestId)||!Number.isSafeInteger(b.version)||b.version<0||b.confirmed!==true||
    typeof b.owner!=='string'||typeof b.scene!=='string'||!Number.isSafeInteger(b.server)||b.server<1)bad();
 if(withdraw){if(!token(b.id))bad();return null;}
 if((b.action==='memo'?b.private:b.publish)!==true)bad();
 return readText(b);
}

export function createJuniorJune({db,transaction,requireProfile,now,getLiveActor,isDeploymentDraining,assertCanSpeak}){
 db.exec(`CREATE TABLE IF NOT EXISTS junior_june_desks(
   account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
   version INTEGER NOT NULL CHECK(version>0)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS junior_june_works(
   id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES junior_june_desks(account) ON DELETE CASCADE,
   kind TEXT NOT NULL CHECK(kind IN ('story','news','memo')),
   state TEXT NOT NULL CHECK(state IN ('pending','approved','rejected','withdrawn')),
   submitted INTEGER NOT NULL,checked INTEGER,title TEXT,text TEXT,source TEXT,others TEXT,
   CHECK((state IN ('pending','approved'))=(text IS NOT NULL)),
   CHECK((kind='story' AND text IS NOT NULL)=(title IS NOT NULL)),
   CHECK((kind='news' AND text IS NOT NULL)=(source IS NOT NULL)),
   CHECK(source IS NULL OR source IN ('gift','flower')),
   CHECK((kind='memo' AND text IS NOT NULL)=(others IS NOT NULL))
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS junior_june_active ON junior_june_works(account,kind) WHERE state IN ('pending','approved');
  CREATE INDEX IF NOT EXISTS junior_june_wall ON junior_june_works(kind,state,submitted DESC);
  CREATE INDEX IF NOT EXISTS junior_june_owner ON junior_june_works(account,kind);
  CREATE TABLE IF NOT EXISTS junior_june_actions(
   account TEXT NOT NULL REFERENCES junior_june_desks(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
   digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,request_id)
  ) STRICT;`);
 const eligible=db.prepare('SELECT 1 FROM junior_desks WHERE account=? AND step=5');
 const version=db.prepare('SELECT version FROM junior_june_desks WHERE account=?');
 const bump=db.prepare('INSERT INTO junior_june_desks VALUES(?,1) ON CONFLICT(account) DO UPDATE SET version=version+1');
 const latest=db.prepare('SELECT id,kind,state,submitted,checked,title,text,source,others FROM junior_june_works WHERE account=? AND kind=? ORDER BY rowid DESC LIMIT 1');
 const add=db.prepare("INSERT INTO junior_june_works VALUES(?,?,?,'pending',?,NULL,?,?,?,?)");
 const remove=db.prepare("UPDATE junior_june_works SET state='withdrawn',title=NULL,text=NULL,source=NULL,others=NULL WHERE account=? AND id=? AND state IN ('pending','approved')");
 const read=db.prepare('SELECT digest,receipt FROM junior_june_actions WHERE account=? AND request_id=?');
 const save=db.prepare('INSERT INTO junior_june_actions VALUES(?,?,?,?)');
 // A separate projection prevents a public query from ever selecting an
 // author, entry ID, assessment status or the counsellor's correspondence.
 const visible=" FROM junior_june_works w WHERE w.kind=? AND w.kind IN ('news','story') AND w.state='approved'"+
  " AND NOT EXISTS (SELECT 1 FROM social_blocks b WHERE (b.actor=? AND b.target=w.account) OR (b.target=? AND b.actor=w.account))";
 const count=db.prepare('SELECT count(*) AS n'+visible);
 const works=db.prepare('SELECT title,text,source,submitted'+visible+' ORDER BY w.submitted DESC,w.rowid DESC LIMIT 3 OFFSET ?');
 function wall(account,kind,page){
  const pages=Math.max(1,Math.ceil(count.get(kind,account,account).n/3));
  page=Math.min(page,pages);
  return {kind,page,pages,works:works.all(kind,account,account,(page-1)*3)};
 }
 function actor(account,ctx){
  const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
  if(p.account!==account||!live||live.account!=null&&live.account!==account||live.sessionId!=null&&live.sessionId!==ctx.sessionId||
     live.server!==p.server||live.scene!==p.scene||(live.owner||'')!==(p.visitOwner||'')||
     (live.teamId??null)!==(p.visitTeamId??null))fail('ROOM','请等当前站台和场景同步后再打开记者专栏。');
  return p;
 }
 function view({account,scene,server}){
  const v={account,scene,server,eligible:!!eligible.get(account),version:version.get(account)?.version??0,approved:0};
  for(const kind of Object.keys(slots)){
   v[kind]=latest.get(account,kind)??null;
   if(v[kind]?.state==='approved')v.approved++;
  }
  v.complete=v.approved===3;
  return v;
 }
 function getJuniorJune(account,ctx){
  return transaction(()=>({june:view(actor(account,ctx))}));
 }
 function juniorJuneAction(account,b,ctx){
  const draft=parse(b),{action,requestId,owner,scene,server}=b;
  return transaction(()=>{
   const p=actor(account,ctx);
   if(action==='wall')return {june:view(p),wall:wall(account,b.kind,b.page)};
   if(owner!==account||scene!==p.scene||server!==p.server)fail('ROOM','请按当前账号、场景和站台重新核对。');
   const key=requestId.toLowerCase().replaceAll('-','');
   const digest=createHash('sha256').update(JSON.stringify([action,requestId,owner,scene,server,b.version,draft??b.id])).digest('hex');
   const old=read.get(account,key);
   if(old){
    if(old.digest!==digest)fail('CONFLICT','同一编号不能交不同的稿件。');
    return {june:view(p),receipt:JSON.parse(old.receipt),replayed:true};
   }
   if(isDeploymentDraining?.())fail('PAUSE','专栏正在更新，请稍后再试。',503);
   const v=view(p),at=now();
   if(b.version!==v.version)fail('STALE','稿件状态已变化，请先查看最新进度。');
   let kind=action,id=b.id;
   if(action==='withdraw'){
    kind=Object.keys(slots).find(k=>v[k]?.id===id);
    if(!kind||remove.run(account,id).changes!==1)fail('GONE','请重新查看可撤回的稿件。');
    bump.run(account);
   }else{
    if(!v.eligible)fail('ELIGIBLE','请先参加小记者选拔并入选。');
    if(kind==='story'&&(scene!=='book'||p.visitOwner||p.visitTeamId))fail('BOOK','请到盒子书屋的故事泡泡机投稿。');
    if(['pending','approved'].includes(v[kind]?.state))fail('ACTIVE','这一份已提交，如要改写需先撤回。');
    assertCanSpeak(account,ctx.ip);
    id=randomUUID();
    bump.run(account);
    add.run(id,account,kind,at,draft.title,draft.text,draft.source,draft.others);
   }
   const receipt={action,kind,id,requestId,version:v.version+1,scene,server,at};
   save.run(account,key,digest,JSON.stringify(receipt));
   return {june:view(p),receipt,replayed:false};
  });
 }
 return {getJuniorJune,juniorJuneAction};
}
