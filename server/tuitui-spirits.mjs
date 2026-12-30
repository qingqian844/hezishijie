// 7k7k 506888，2012 年 8 月 2–8 日。「老精灵VS新精灵」也见当月推推首页。
// 本机每年同日重温，理由交本机主持人评阅。档案没有给出星星种类，
// 本话题按已领回执累计，不改写星星雨、龙虎能量中心、签到或奥运记录。
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

const topic='spirit-choice',day=86400000,zone=8*3600000;
const fail=(code,message,status=409)=>{throw new ApiError(status,'SPIRIT_TOPIC_'+code,message);};
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const stamp=n=>natural(n)&&n<8e15;
const startOf=year=>Date.UTC(year,7,2)-zone;
const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
const token=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const exact=(input,keys)=>input&&typeof input==='object'&&!Array.isArray(input)&&
 Object.keys(input).length===keys.length&&keys.every(k=>Object.hasOwn(input,k));

export function spiritTopicPeriod(time){
 const year=new Date(time+zone).getUTCFullYear(),y=time<startOf(year)?year-1:year;
 const start=startOf(y);
 return {start,end:start+7*day,announce:start+8*day,next:startOf(y+1)};
}
function periodAt(period){
 if(!stamp(period)||period!==spiritTopicPeriod(period).start)fail('DATE','请重读本机新旧精灵话题。',400);
 return spiritTopicPeriod(period);
}
function clean(s){
 if(typeof s!=='string'||s.length>640||/[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\u2028\u2029\ufffd<>]/u.test(s))
  fail('TEXT','请用一行清楚的文字写下理由。',400);
 const value=s.trim().normalize('NFC'),line=value.normalize('NFKC').replace(/\s/gu,'');
 if(!/\p{L}/u.test(value)||[...value].length>150||
    /https?:|www\.|[@<>]|\d{7,}|(?:微信|手机|电话|住址|邮箱|盒号|QQ)[:：]?\w/iu.test(line))
  fail('TEXT','理由限一行 1 至 150 字，请写明原因，不留网址、盒号或联系方式。',400);
 return value;
}
function parse(b){
 const invalid=()=>fail('FORM','请在新旧精灵话题里重新确认。',400);
 const {action,period,owner,server,scene,version,ticket,requestId,confirmed}=b||{};
 if(action==='read'){
  if(!exact(b,['action','period','page'])||!stamp(period)||!natural(b.page)||!b.page)invalid();
  return {action,period,page:b.page};
 }
 if(typeof owner!=='string'||!owner||!uuid(requestId)&&!token(requestId))invalid();
 if(action==='check'){
  if(!exact(b,['action','owner','requestId']))invalid();
  return {action,owner,requestId};
 }
 if(!stamp(period)||!natural(server)||!server||typeof scene!=='string'||!scene||
    !natural(version)||!token(ticket)||confirmed!==true)invalid();
 const value={action,period,owner,server,scene,version,ticket,requestId,confirmed};
 if(action==='post'){
  if(!['old','new'].includes(b.side)||b.publish!==true)invalid();
  Object.assign(value,{side:b.side,reason:clean(b.reason),publish:true});
 }else if(action==='withdraw'){
  if(!uuid(b.id))invalid();
  value.id=b.id;
 }else if(action!=='claim')invalid();
 if(!exact(b,Object.keys(value)))invalid();
 return value;
}

function schema(db){
 db.exec(`CREATE TABLE IF NOT EXISTS spirit_topic_posts(
   seq INTEGER PRIMARY KEY,id TEXT NOT NULL UNIQUE,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   period INTEGER NOT NULL,submitted INTEGER NOT NULL CHECK(submitted>=period AND submitted<period+604800000),
   side TEXT NOT NULL CHECK(side IN ('old','new')),reason TEXT,signature TEXT NOT NULL,
   state TEXT NOT NULL CHECK(state IN ('pending','approved','rejected','withdrawn','disqualified')),
   changed INTEGER NOT NULL CHECK(changed>=submitted),revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
   CHECK((state IN ('pending','approved'))=(reason IS NOT NULL))
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS spirit_topic_live ON spirit_topic_posts(account,period)
    WHERE state IN ('pending','approved','disqualified');
  CREATE INDEX IF NOT EXISTS spirit_topic_author ON spirit_topic_posts(account,period,seq);
  CREATE INDEX IF NOT EXISTS spirit_topic_content ON spirit_topic_posts(account,period,signature);
  CREATE INDEX IF NOT EXISTS spirit_topic_feed ON spirit_topic_posts(period,state,submitted DESC);
  CREATE TABLE IF NOT EXISTS spirit_topic_finals(
   period INTEGER PRIMARY KEY,at INTEGER NOT NULL CHECK(at>=period+604800000),
   old_count INTEGER NOT NULL CHECK(old_count>=0),new_count INTEGER NOT NULL CHECK(new_count>=0),
   winners TEXT NOT NULL CHECK(json_valid(winners))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS spirit_topic_awards(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   period INTEGER NOT NULL REFERENCES spirit_topic_finals(period),winner INTEGER NOT NULL CHECK(winner IN (0,1)),
   receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),PRIMARY KEY(account,period)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS spirit_topic_actions(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,request_id)
  ) STRICT;`);
}

// 主持人只在本机调用。封榜事务只冻结名单，奖品等玩家亲自领。
function finalize(db,command,now){
 const {period,winners}=command,{end}=periodAt(period);
 if(!exact(command,['action','period','winners'])||!Array.isArray(winners)||winners.length>3||
    !winners.every(uuid)||new Set(winners).size!==winners.length)
  fail('WINNERS','请选至多三份不同的合格投稿。',400);
 if(now<end)fail('EARLY','北京时间 8 月 9 日零时后才能封榜。');
 const ids=[...winners].sort(),record=JSON.stringify(ids);
 const old=db.prepare('SELECT * FROM spirit_topic_finals WHERE period=?').get(period);
 if(old){
  if(old.winners!==record)fail('SEALED','这一期已封榜，不可改选。');
  return {period,at:old.at,old:old.old_count,new:old.new_count,winners:ids,replayed:true};
 }
 const check=db.prepare(`SELECT max(changed) last,sum(state='pending') pending FROM spirit_topic_posts WHERE period=?`).get(period);
 if(check.last===null||check.last>now)fail('DATE','本期没有投稿，或本机时间早于最近一次操作。');
 if(check.pending)fail('PENDING','请先评完全部待审稿件。');
 const people=db.prepare("SELECT account,id,side FROM spirit_topic_posts WHERE period=? AND state='approved'").all(period);
 if(ids.length!==Math.min(3,people.length)||ids.some(id=>!people.some(p=>p.id===id)))
  fail('WINNERS','应选三位优选作者，合格人数不足三位时选全部合格作者。');
 const a=people.filter(p=>p.side==='old').length,b=people.length-a;
 db.prepare('INSERT INTO spirit_topic_finals VALUES(?,?,?,?,?)').run(period,now,a,b,record);
 const freeze=db.prepare('INSERT INTO spirit_topic_awards(account,period,winner) VALUES(?,?,?)');
 for(const row of people)freeze.run(row.account,period,Number(ids.includes(row.id)));
 return {period,at:now,old:a,new:b,winners:ids,replayed:false};
}

function review(db,command,now){
 const {action,period,id}=command;
 if(action==='list'&&exact(command,['action','period'])){
  periodAt(period);
  return db.prepare(`SELECT id,side,reason,submitted,state FROM spirit_topic_posts
   WHERE period=? AND state IN ('pending','approved') ORDER BY submitted,seq`).all(period).map(row=>({...row}));
 }
 if(action==='finalize')return finalize(db,command,now);
 if(!['approve','reject','disqualify'].includes(action)||!exact(command,['action','id'])||!uuid(id))
  fail('REVIEW','请用本机评审程序指定一份投稿。',400);
 const row=db.prepare('SELECT period,state,changed FROM spirit_topic_posts WHERE id=?').get(id);
 if(!row||row.state!=='pending'&&!(row.state==='approved'&&action==='disqualify'))
  fail('POST','投稿已撤下、已评阅或不存在。');
 if(now<row.changed)fail('DATE','本机时间早于投稿或上次评阅。');
 if(db.prepare('SELECT 1 FROM spirit_topic_finals WHERE period=?').get(row.period))fail('SEALED','本期已经封榜。');
 const state={approve:'approved',reject:'rejected',disqualify:'disqualified'}[action];
 db.prepare(`UPDATE spirit_topic_posts SET state=?,reason=CASE WHEN ?='approved' THEN reason END,
   changed=?,revision=revision+1 WHERE id=?`).run(state,state,now,id);
 return {id,period:row.period,state,at:now};
}
export function reviewSpiritTopic(db,command,now=Date.now()){
 if(!command||typeof command!=='object'||!stamp(now)||db.isTransaction)fail('REVIEW','请在本机存档空闲时核对评审操作。');
 db.exec(command.action==='list'?'BEGIN':'BEGIN IMMEDIATE');
 try{
  const result=review(db,command,now);
  db.exec('COMMIT');
  return result;
 }catch(e){
  if(db.isTransaction)db.exec('ROLLBACK');
  throw e;
 }
}

export function createSpiritTopic({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining,assertCanSpeak}){
 schema(db);
 const mine=db.prepare(`SELECT id,side,reason,state,submitted FROM spirit_topic_posts
   WHERE account=? AND period=? ORDER BY seq DESC LIMIT 1`);
 const edits=db.prepare('SELECT sum(revision) n FROM spirit_topic_posts WHERE account=? AND period=?');
 const seen=db.prepare('SELECT 1 FROM spirit_topic_posts WHERE account=? AND period=? AND signature=?');
 const add=db.prepare(`INSERT INTO spirit_topic_posts(id,account,period,submitted,side,reason,signature,state,changed)
   VALUES(?,?,?,?,?,?,?,?,?)`);
 const remove=db.prepare(`UPDATE spirit_topic_posts SET state='withdrawn',reason=NULL,revision=revision+1,changed=?
   WHERE account=? AND period=? AND id=? AND state IN ('pending','approved') AND changed<=?`);
 const visible=` FROM spirit_topic_posts p LEFT JOIN spirit_topic_awards a USING(account,period)
   WHERE p.period=? AND p.account<>? AND p.state='approved'
   AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE
    (b.actor=p.account AND b.target=?) OR (b.target=p.account AND b.actor=?))`;
 const total=db.prepare('SELECT count(*) n'+visible);
 const pageRows=db.prepare('SELECT p.side,p.reason,p.submitted,a.winner'+visible+
   ' ORDER BY a.winner DESC,p.submitted DESC,p.seq DESC LIMIT 4 OFFSET ?');
 const tally=db.prepare(`SELECT count(*) FILTER(WHERE side='old') old,count(*) FILTER(WHERE side='new') new
   FROM spirit_topic_posts WHERE period=? AND state='approved'`);
 const finals=db.prepare('SELECT at,old_count,new_count,winners FROM spirit_topic_finals WHERE period=?');
 const award=db.prepare('SELECT winner,receipt FROM spirit_topic_awards WHERE account=? AND period=?');
 const starsPaid=db.prepare('SELECT count(*) n FROM spirit_topic_awards WHERE account=? AND winner=1 AND receipt IS NOT NULL');
 const history=db.prepare(`SELECT DISTINCT p.period,a.winner,a.receipt IS NOT NULL claimed
   FROM spirit_topic_posts p LEFT JOIN spirit_topic_awards a USING(account,period)
   WHERE p.account=? AND p.period<? ORDER BY p.period DESC`);
 const pay=db.prepare('UPDATE spirit_topic_awards SET receipt=? WHERE account=? AND period=? AND receipt IS NULL');
 const find=db.prepare('SELECT digest,receipt FROM spirit_topic_actions WHERE account=? AND request_id=?');
 const save=db.prepare('INSERT INTO spirit_topic_actions VALUES(?,?,?,?)');

 function currentProfile(account,ctx){
  const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
  if(!live||live.scene!==p.scene||live.server!==p.server||
     live.account!==undefined&&live.account!==account||live.sessionId!==undefined&&live.sessionId!==ctx.sessionId)
   fail('ROOM','请等本人的场景和站台连接好再打开话题。');
  return p;
 }
 function view(p,ctx,time,period=spiritTopicPeriod(time).start,num=1){
  const {account,server,scene}=p,{start:current}=spiritTopicPeriod(time),{end,announce,next}=periodAt(period);
  const entry=mine.get(account,period)??null;
  if(period>current||period!==current&&!entry)fail('DATE','请从本人的话题记录选择活动期。');
  const frozen=finals.get(period),prize=award.get(account,period);
  const board=frozen?{final:true,at:frozen.at,old:frozen.old_count,new:frozen.new_count,winners:JSON.parse(frozen.winners).length}:
   {final:false,at:null,...tally.get(period),winners:0};
  const open=period===current&&time<end&&!board.final,disqualified=entry?.state==='disqualified';
  const winner=!!prize?.winner,stars=winner?500:0,coins=prize&&!winner?300:0;
  const balance=starsPaid.get(account).n*500,claim=prize?.receipt?JSON.parse(prize.receipt):null;
  const ready=!!prize&&!claim;
  const version=(edits.get(account,period).n??0)+Number(board.final)+Number(!!claim);
  const ticket=digest([topic,period,account,server,scene,ctx.sessionId,version,coins,stars]).slice(0,32);
  const periods=history.all(account,current).map(row=>({period:row.period,ready:row.winner!==null&&!row.claimed,claimed:!!row.claimed}));
  const args=[period,account,account,account];
  const pages=Math.max(1,Math.ceil(total.get(...args).n/4)),page=Math.min(num,pages);
  const feed=pageRows.all(...args,(page-1)*4).map(row=>({...row,winner:!!row.winner}));
  return {topic,account,scene,server,now:time,current,period,end,announce,next,open,version,ticket,
   entry,disqualified,board,winner,ready,coins,stars,balance,claim,periods,page,pages,feed};
 }

 function submit(v,b,receipt,ctx){
  if(!v.open)fail('CLOSED','投稿期为北京时间 8 月 2 日至 8 日。');
  if(v.disqualified)fail('DISQUALIFIED','本期已取消资格，请等待下期。');
  if(v.entry?.state==='pending'||v.entry?.state==='approved')fail('ACTIVE','已提交过本期理由，若要另写请先撤回。');
  assertCanSpeak(v.account,ctx.ip);
  const signature=digest(b.reason.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,''));
  // 只处理重新确认、确实又发出的重复内容。网络重试和旧表单在调用前已分流。
  const duplicate=!!seen.get(v.account,v.period,signature);
  const state=duplicate?'disqualified':'pending';
  Object.assign(receipt,{id:randomUUID(),side:b.side,state});
  add.run(receipt.id,v.account,v.period,receipt.at,b.side,duplicate?null:b.reason,signature,state,receipt.at);
 }
 function redeem(p,v,receipt){
  if(v.claim)fail('CLAIMED','这一期已经领过了。');
  if(!v.board.final)fail('WAIT','请等本机主持人评完并公布结果。');
  if(!v.ready)fail('EMPTY','本期没有可领取的合格投稿奖。');
  if(!natural(p.coins)||p.coins>1_000_000_000-v.coins)fail('LIMIT','请先给随身盒币留出空间。');
  Object.assign(receipt,{winner:v.winner,stars:v.stars,coins:v.coins,
   coinsBefore:p.coins,coinsAfter:p.coins+v.coins,starsBefore:v.balance,starsAfter:v.balance+v.stars});
  if(pay.run(JSON.stringify(receipt),p.account,v.period).changes!==1)fail('CLAIMED','请核对原领取回执。');
  if(v.coins){p.coins=receipt.coinsAfter;persist(p);}
 }
 function getSpiritTopic(account,ctx){
  return transaction(()=>({spiritTopic:view(currentProfile(account,ctx),ctx,now())}));
 }
 function spiritTopicAction(account,body,ctx){
  const b=parse(body),{action,period,owner,server,scene,version,requestId}=b;
  return transaction(()=>{
   const p=currentProfile(account,ctx),at=now();
   if(action==='read')return {spiritTopic:view(p,ctx,at,period,b.page)};
   if(owner!==account)fail('ROOM','请用自己的账号核对本次操作。');
   const key=requestId.replaceAll('-',''),prior=find.get(account,key);
   const response=(receipt,replayed)=>({spiritTopic:view(p,ctx,at,receipt?.period),receipt,replayed,
     ...(receipt?.coins===300&&{profile:p})});
   if(action==='check')return response(prior?JSON.parse(prior.receipt):null,true);
   if(p.scene!==scene||p.server!==server)fail('ROOM','站台或场景已变，请核对原单或重读。');
   const fingerprint=digest(b);
   if(prior){
    if(prior.digest!==fingerprint)fail('CONFLICT','操作号对应另一张回执，请核对原单。');
    return response(JSON.parse(prior.receipt),true);
   }
   if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
   const v=view(p,ctx,at,period);
   if(version!==v.version||b.ticket!==v.ticket)fail('STALE','稿件、评阅、连接或奖项已变化，请重新查看。');
   const receipt={action,topic,owner,scene,server,period,version,requestId,at};
   if(action==='post')submit(v,b,receipt,ctx);
   else if(action==='withdraw'){
    if(remove.run(at,account,period,b.id,at).changes!==1)fail('POST','稿件已撤回、已退回或不属于你。');
    Object.assign(receipt,{id:b.id,state:'withdrawn'});
   }else redeem(p,v,receipt);
   save.run(account,key,fingerprint,JSON.stringify(receipt));
   return response(receipt,false);
  });
 }
 return {getSpiritTopic,spiritTopicAction};
}
