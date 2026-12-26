// Official Tuitui topic 40500, 2012-07-12 through 2012-07-18.
// New replies use a local calendar, never historical players or their posts.
import {randomUUID,createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {towerMasks} from './tower-gear.mjs';
import {hatMasks,generals,mayGenerals} from './three-masks.mjs';
import {addMagicStack,magicCount,magicItem} from './magic-catalog.mjs';

const day=86400000,week=day*7,zone=28800000,topic=40500;
const wand=magicItem('princessWand');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const validId=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(s);
const validTime=n=>Number.isSafeInteger(n)&&n>=0&&n<8e15;
const fail=(key,text,status=409)=>{throw new ApiError(status,'MASK_TOPIC_'+key,text);};

// The archive mentions 甄姬, 百变小丑 and 吕布. The remaining cards are
// choices for this local discussion, not a claim about the original roster.
// Report 177394 names six more masks. Name seals do not grant new equipment.
const seals=[['lubu','吕布'],['zhaoyun','赵云'],['machao','马超'],
 ['sunce','孙策'],['zhouyu','周瑜'],['luxun','陆逊']];
const masks=[
 ...[...hatMasks,...generals,...mayGenerals].map(({id,name})=>({id,name,kind:'heroes'})),
 ...towerMasks.map(({artKey:id,name})=>({id,name,kind:'tower'})),
 ...seals.map(([id,label])=>({id,name:label+'面具',kind:'seals'}))
];
const byId=new Map(masks.map(m=>[m.id,m]));
export function maskCaption({mask,rival}){
 const name=byId.get(mask).name;
 return rival?name+' 对 '+byId.get(rival).name:'我最喜欢'+name;
}
const phrases={
 favorite:['一出场我就能认出来。','戴上它去闯塔最有气势！','我想和队友一起戴着它拍照。','它的造型让我想起第一次学隐卫。'],
 duel:['闯塔时，我更喜欢前一个。','遇到强敌，我愿意试试后一个。','我会轮流戴，遇到不同对手就换。','我想和朋友各戴一副，切磋一场。']
};
const july=year=>Date.UTC(year,6,12)-zone;
export function maskPeriod(time){
 const y=new Date(time+zone).getUTCFullYear();
 const base=time<july(y)?july(y-1):july(y);
 // Only whole weeks count. The next anniversary resets the calendar.
 const start=base+Math.min(51,Math.floor((time-base)/week))*week;
 return {start,end:start+week,annual:base===start,open:time<start+week};
}
function clean(value){
 if(typeof value!=='string'||value.length>100||/[\p{Cc}\p{Cf}\p{Cs}<>\u2028\u2029]/u.test(value))
  fail('TEXT','请用一行写下你的理由。',400);
 const line=value.trim().normalize('NFC'),s=line.normalize('NFKC').replace(/\s/gu,'');
 if(!/\p{L}/u.test(s)||[...line].length>40||/(?:https?:|www\.|[0-9]{7,}|[\w.+-]+@[\w.-]+\.)/i.test(s))
  fail('TEXT','请写 1 至 40 字，不要填写联系方式或链接。',400);
 return line;
}
function parse(input){
 const keys=['action','period','requestId','owner','server','version','confirmed'];
 const bad=()=>fail('FORM','请重新确认本期面具话题。',400);
 if(!input||typeof input!=='object'||Array.isArray(input)||!validId(input.requestId)||
    input.confirmed!==true||!validTime(input.period)||typeof input.owner!=='string'||
    !Number.isSafeInteger(input.server)||input.server<1||!Number.isSafeInteger(input.version)||input.version<0)bad();
 const {action,mode,mask,rival}=input;
 if(action==='post'){
  keys.push('mode','mask','rival','reason','publish','day');
  if(input.publish!==true||!Number.isSafeInteger(input.day)||input.day<1||input.day>7||
     !['favorite','duel'].includes(mode)||!byId.has(mask))bad();
  if(mode==='favorite'?rival!==null:!byId.has(rival)||
      (byId.get(mask).kind==='tower')===(byId.get(rival).kind==='tower'))bad();
 }else if(action==='withdraw'){
  keys.push('id');if(!validId(input.id))bad();
 }else if(action!=='claim')bad();
 if(Object.keys(input).length!==keys.length||keys.some(k=>!Object.hasOwn(input,k)))bad();
 return action==='post'?{...input,reason:clean(input.reason)}:input;
}
function schema(db){
 db.exec(`CREATE TABLE IF NOT EXISTS mask_topic_posts(
   id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   period INTEGER NOT NULL,submitted INTEGER NOT NULL,mode TEXT NOT NULL CHECK(mode IN ('duel','favorite')),
   mask TEXT NOT NULL,rival TEXT,reason TEXT,signature TEXT NOT NULL,
   state TEXT NOT NULL CHECK(state IN ('pending','approved','rejected','withdrawn')),
   reviewed INTEGER,UNIQUE(account,period,signature)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS mask_topic_feed ON mask_topic_posts(period,submitted DESC) WHERE state='approved';
  CREATE TABLE IF NOT EXISTS mask_topic_awards(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   period INTEGER NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,period)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS mask_topic_actions(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
   PRIMARY KEY(account,request_id)
  ) STRICT;`);
}
function calendar(entries,period){
 const days=Array.from({length:7},()=>({approved:0,pending:0}));
 let blocked=false;
 for(const {submitted,state}of entries){
  if(state==='rejected')blocked=true;
  if(state==='approved'||state==='pending')days[Math.floor((submitted-period)/day)][state]++;
 }
 let streak=0,run=0;
 for(const d of days){
  run=d.approved?run+1:0;streak=Math.max(streak,run);
 }
 return {days,streak,blocked};
}
export function createMaskTopic({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining}){
 schema(db);
 const posts=db.prepare(`SELECT id,submitted,mode,mask,rival,reason,state FROM mask_topic_posts
   WHERE account=? AND period=? ORDER BY submitted DESC,rowid DESC`);
 const signed=db.prepare('SELECT created_at AS time FROM users WHERE account=?');
 const periods=db.prepare(`SELECT p.period,a.receipt IS NOT NULL AS claimed,
   a.receipt IS NULL AND u.created_at<p.period AND count(*) FILTER(WHERE p.state='approved')>0
   AND count(*) FILTER(WHERE p.state IN ('rejected','pending'))=0 AS ready
   FROM mask_topic_posts p JOIN users u ON u.account=p.account
   LEFT JOIN mask_topic_awards a ON p.account=a.account AND p.period=a.period
   WHERE p.account=? AND p.period<? GROUP BY p.period ORDER BY p.period DESC`);
 const approved=` FROM mask_topic_posts p WHERE p.period=? AND p.state='approved' AND p.account<>?
   AND NOT EXISTS(SELECT 1 FROM mask_topic_posts x
     WHERE x.period=p.period AND x.account=p.account AND x.state='rejected')`;
 const feed=db.prepare('SELECT submitted,mode,mask,rival,reason'+approved+' ORDER BY p.submitted DESC,p.rowid DESC LIMIT 4 OFFSET ?');
 const total=db.prepare('SELECT count(*) AS n'+approved);
 const old=db.prepare('SELECT digest,receipt FROM mask_topic_actions WHERE account=? AND request_id=?');
 const paid=db.prepare('SELECT receipt FROM mask_topic_awards WHERE account=? AND period=?');
 const record=db.prepare('INSERT INTO mask_topic_actions VALUES(?,?,?,?)');
 const award=db.prepare('INSERT INTO mask_topic_awards VALUES(?,?,?)');
 const duplicate=db.prepare('SELECT 1 FROM mask_topic_posts WHERE account=? AND period=? AND signature=?');
 const submit=db.prepare('INSERT INTO mask_topic_posts VALUES(?,?,?,?,?,?,?,?,?,?,?)');
 const undo=db.prepare(`UPDATE mask_topic_posts SET state='withdrawn',reason=NULL
   WHERE id=? AND account=? AND period=? AND state IN ('pending','approved')`);

 function current(account,ctx){
  const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
  if(!live||live.server!==p.server||live.scene!==p.scene)
   fail('ROOM','请等站台连好，再打开面具话题。');
  return p;
 }
 function page({account,server},time,period=maskPeriod(time).start,number=1){
  const round=maskPeriod(period),active=maskPeriod(time);
  if(round.start!==period||period>active.start)fail('DATE','请重新选择话题日期。');
  const rows=posts.all(account,period);
  if(period!==active.start&&!rows.length)fail('DATE','你还没有这一期的记录。');
  const entries=rows.filter(e=>e.state!=='withdrawn');
  const claim=JSON.parse(paid.get(account,period)?.receipt??'null');
  const version=rows.reduce((n,e)=>n+({pending:1,approved:2,rejected:3,withdrawn:4})[e.state],Number(!!claim));
  const {days,blocked,streak}=calendar(entries,period),eligible=signed.get(account).time<period;
  const open=period===active.start&&active.open&&!claim;
  const ready=!open&&!blocked&&eligible&&!claim&&streak>0&&!days.some(d=>d.pending);
  const pages=Math.max(1,Math.ceil(total.get(period,account).n/4)),page=Math.min(number,pages);
  return {topic,account,server,now:time,current:active.start,period,end:round.end,annual:round.annual,
    open,day:open?Math.floor((time-period)/day)+1:null,version,eligible,blocked,streak,days,
    ready,claim,entries,full:rows.length>=28,periods:periods.all(account,active.start),
    page,pages,feed:feed.all(period,account,(page-1)*4),
    masks:masks.map(m=>({...m})),phrases:{duel:[...phrases.duel],favorite:[...phrases.favorite]}};
 }
 function post(p,v,b,r){
  if(!v.open||v.day!==b.day)fail('CLOSED','已换日或本期已结束，请重新确认。');
  if(v.blocked)fail('DENIED','本期资格已取消。');
  if(v.full)fail('FULL','本机每期最多发 28 条推推。');
  const {mask,rival,mode,reason}=b;
  const normalized=reason.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');
  const signature=hash([mode,mask,rival,normalized]);
  // Stop a repeat before it is published. Even a withdrawn item cannot be
  // submitted again to fill a different day of the calendar.
  if(duplicate.get(p.account,b.period,signature))fail('SAME','这条推推已经发过，请换个想法。');
  const automatic=phrases[mode].includes(reason);
  Object.assign(r,{id:randomUUID(),mask,rival,mode,day:v.day,automatic});
  submit.run(r.id,p.account,b.period,r.at,mode,mask,rival,reason,signature,
   automatic?'approved':'pending',automatic?r.at:null);
 }
 function redeem(p,v,r){
  if(v.claim)fail('CLAIMED','这期的奖励已经领取。');
  if(v.open)fail('OPEN','本期结束后再来领奖。');
  if(!v.eligible)fail('LATE','需要在本期开始前注册。');
  if(v.blocked)fail('DENIED','本期资格已取消。');
  if(v.days.some(d=>d.pending))fail('WAIT','还有投稿等待审核。');
  if(!v.ready)fail('EMPTY','本期没有有效推推。');
  const coins=500,quantity=v.streak>=3?20:0;
  const items=p.inventory.items,owned=magicCount(items,wand.id);
  if(!Number.isSafeInteger(p.coins)||p.coins<0||p.coins>1_000_000_000-coins)
   fail('LIMIT','请先为 500 盒币留出空间。');
  if(quantity)addMagicStack(items,wand,quantity,()=>fail('BAG','请先为 20 个公主魔法棒留出空间。'));
  Object.assign(r,{changed:true,streak:v.streak,coins,coinsBefore:p.coins,coinsAfter:p.coins+coins,
   item:wand.id,quantity,ownedBefore:owned,ownedAfter:magicCount(items,wand.id)});
  p.coins+=coins;
  award.run(p.account,v.period,JSON.stringify(r));
  persist(p);
 }
 function getMaskTopic(account,ctx){
  return {maskTopic:page(current(account,ctx),now())};
 }
 function maskTopicAction(account,body,ctx){
  if(body?.action==='read'){
   if(!validTime(body.period)||!Number.isSafeInteger(body.page)||body.page<1||
      Object.keys(body).some(k=>!['action','period','page'].includes(k)))
    fail('FORM','请重新选择日期和页码。',400);
   return {maskTopic:page(current(account,ctx),now(),body.period,body.page)};
  }
  const b=parse(body),{action,version,server,period,requestId}=b;
  const key=requestId.toLowerCase().replaceAll('-','');
  const digest=hash([action,period,server,version,b.day,b.mode,b.mask,b.rival,b.reason,b.id]);
  return transaction(()=>{
   const p=current(account,ctx),at=now();
   if(p.account!==b.owner||p.server!==server)fail('ROOM','请核对账号和当前站台。');
   const answer=(receipt,replayed)=>({maskTopic:page(p,at,period),receipt,replayed,
      ...(action==='claim'&&{profile:p})});
   const prior=old.get(account,key);
   if(prior){
    const receipt=JSON.parse(prior.receipt);
    if(prior.digest!==digest||receipt.requestId!==requestId)fail('CONFLICT','收据与本次操作不符。');
    return answer(receipt,true);
   }
   if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
   const v=page(p,at,period);
   if(version!==v.version)fail('CHANGED','投稿或收据已经更新，请重新查看。');
   const receipt={action,topic,version,server,requestId,period,at};
   if(action==='post')post(p,v,b,receipt);
   else if(action==='withdraw'){
    if(!undo.run(b.id,account,period).changes)fail('POST','这条推推已经撤回或不属于你。');
    receipt.id=b.id;
   }else redeem(p,v,receipt);
   record.run(account,key,digest,JSON.stringify(receipt));
   return answer(receipt,false);
  });
 }
 return {getMaskTopic,maskTopicAction};
}
