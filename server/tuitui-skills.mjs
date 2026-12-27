// 推推 37056、7k7k 175935（2012 年 6 月）。仅保存文字设计，不写精灵技能或战斗数据。
// 每年同日重温。同一作者同一期同名同详情只收一次，自写稿一律由本机主持人评阅。
// 期间撤回不计数，封榜后撤回只下架。平分取舍和红包是否叠加由本机封榜单记录。
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

const topic=37056,day=86400000,zone=28800000;
const fail=(code,text,status=409)=>{throw new ApiError(status,'SKILL_TOPIC_'+code,text);};
const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const token=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const june=year=>Date.UTC(year,5,7)-zone;
export function skillPeriod(time){
  const year=new Date(time+zone).getUTCFullYear();
  const y=time<june(year)?year-1:year,start=june(y);
  return {start,end:start+7*day,next:june(y+1)};
}
function text(value){
  if(typeof value!=='string'||value.length>640||/[\p{Cc}\p{Cs}\p{Cf}\p{Co}\p{Cn}\u2028\u2029\ufffd<>]/u.test(value))
    fail('TEXT','请用一行清楚的文字填写技能名和详情。',400);
  const line=value.trim().normalize('NFC');
  if(!/\p{L}/u.test(line))fail('TEXT','技能名和详情都要有文字。',400);
  return line;
}
function parse(b){
  const invalid=()=>fail('FORM','请从精灵技能话题重新确认。',400);
  if(!b||typeof b!=='object'||Array.isArray(b)||!natural(b.period)||b.period>8e15)invalid();
  const {action,period}=b;
  const exact=keys=>{
    if(Object.keys(b).length!==keys.length||keys.some(k=>!Object.hasOwn(b,k)))invalid();
  };
  if(action==='read'){
    exact(['action','period','page']);
    if(!natural(b.page)||b.page===0)invalid();
    return {action,period,page:b.page};
  }
  const {owner,scene,server,version,ticket,requestId,confirmed}=b;
  if(typeof owner!=='string'||!owner||typeof scene!=='string'||!scene||!natural(server)||!server||
    !natural(version)||!token(ticket)||(!uuid(requestId)&&!token(requestId))||confirmed!==true)invalid();
  const data={action,owner,scene,server,version,period,ticket,requestId,confirmed};
  if(action==='post'){
    if(!['wood','water','fire','thunder'].includes(b.element)||b.publish!==true)invalid();
    const name=text(b.name),detail=text(b.detail);
    const flat=(name+detail).normalize('NFKC').replace(/\s/gu,'');
    if([...name].length+[...detail].length>150||
       /https?:|www\.|[@<>]|\d{7,}|(?:微信|手机|电话|住址|邮箱|盒号|QQ)[:：]?\w/iu.test(flat))
      fail('TEXT','技能名和详情合计最多 150 字，不留网址、盒号或联系方式。',400);
    Object.assign(data,{element:b.element,name,detail,publish:true});
  }else if(action==='withdraw'){
    if(!uuid(b.id))invalid();
    data.id=b.id;
  }else if(action!=='claim')invalid();
  exact(Object.keys(data));
  return data;
}
function schema(db){
  db.exec(`CREATE TABLE IF NOT EXISTS skill_topic_authors(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    period INTEGER NOT NULL,ref TEXT NOT NULL UNIQUE,PRIMARY KEY(account,period)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS skill_topic_posts(
    id TEXT PRIMARY KEY,account TEXT NOT NULL,period INTEGER NOT NULL,
    submitted INTEGER NOT NULL CHECK(submitted>=period AND submitted<period+604800000),
    element TEXT NOT NULL CHECK(element IN ('wood','water','fire','thunder')),
    name TEXT,detail TEXT,signature TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('pending','approved','rejected','withdrawn')),
    reviewed INTEGER,removed INTEGER,
    FOREIGN KEY(account,period) REFERENCES skill_topic_authors(account,period) ON DELETE CASCADE,
    UNIQUE(account,period,signature),
    CHECK((state IN ('pending','approved'))=(name IS NOT NULL)),
    CHECK((name IS NULL)=(detail IS NULL)),
    CHECK((state='withdrawn')=(removed IS NOT NULL)),
    CHECK(state NOT IN ('approved','rejected') OR reviewed IS NOT NULL)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS skill_topic_feed ON skill_topic_posts(period,state,submitted DESC);
  CREATE INDEX IF NOT EXISTS skill_topic_counts ON skill_topic_posts(period,state,account);
  CREATE TABLE IF NOT EXISTS skill_topic_finals(
    period INTEGER PRIMARY KEY,at INTEGER NOT NULL CHECK(at>=period+604800000),
    policy TEXT NOT NULL CHECK(policy IN ('single','stack')),
    top TEXT NOT NULL CHECK(json_valid(top)),tied INTEGER NOT NULL CHECK(tied IN (0,1)),
    record TEXT NOT NULL CHECK(json_valid(record))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS skill_topic_awards(
    account TEXT NOT NULL,period INTEGER NOT NULL REFERENCES skill_topic_finals(period),
    approved INTEGER NOT NULL CHECK(approved>0),winner INTEGER NOT NULL CHECK(winner IN (0,1)),
    receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),PRIMARY KEY(account,period),
    FOREIGN KEY(account,period) REFERENCES skill_topic_authors(account,period) ON DELETE CASCADE
  ) STRICT;
  CREATE TABLE IF NOT EXISTS skill_topic_actions(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id)
  ) STRICT;`);
}

export function createSkillTopic({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining,assertCanSpeak}){
  schema(db);
  const signed=db.prepare('SELECT created_at FROM users WHERE account=?');
  const participant=db.prepare('INSERT INTO skill_topic_authors VALUES(?,?,?) ON CONFLICT(account,period) DO NOTHING');
  const roundList=db.prepare(`SELECT a.period,w.approved,w.receipt IS NOT NULL AS claimed FROM skill_topic_authors a
    LEFT JOIN skill_topic_awards w USING(account,period) WHERE a.account=? AND a.period<? ORDER BY a.period DESC`);
  const mine=db.prepare(`SELECT id,submitted,element,name,detail,state,reviewed,removed FROM skill_topic_posts
    WHERE account=? AND period=? ORDER BY submitted DESC,rowid DESC`);
  const seen=db.prepare('SELECT 1 FROM skill_topic_posts WHERE account=? AND period=? AND signature=?');
  const submit=db.prepare(`INSERT INTO skill_topic_posts(id,account,period,submitted,element,name,detail,signature,state)
    VALUES(?,?,?,?,?,?,?,?,'pending')`);
  const remove=db.prepare(`UPDATE skill_topic_posts SET state='withdrawn',name=NULL,detail=NULL,removed=?
    WHERE account=? AND period=? AND id=? AND state IN ('pending','approved')`);
  const visible=` FROM skill_topic_posts p WHERE p.period=? AND p.account<>? AND p.state='approved'
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE
     (b.actor=p.account AND b.target=?) OR (b.target=p.account AND b.actor=?))`;
  const total=db.prepare('SELECT count(*) AS n'+visible);
  const feed=db.prepare('SELECT submitted,element,name,detail'+visible+' ORDER BY submitted DESC,p.rowid DESC LIMIT 4 OFFSET ?');
  const counts=db.prepare(`SELECT count(*) AS n FROM skill_topic_posts p JOIN users u ON u.account=p.account
    WHERE p.period=? AND p.state='approved' AND u.created_at<p.period GROUP BY p.account ORDER BY n DESC LIMIT 4`);
  const finals=db.prepare('SELECT at,policy,top,tied FROM skill_topic_finals WHERE period=?');
  const award=db.prepare('SELECT approved,winner,receipt FROM skill_topic_awards WHERE account=? AND period=?');
  const pay=db.prepare('UPDATE skill_topic_awards SET receipt=? WHERE account=? AND period=? AND receipt IS NULL');
  const old=db.prepare('SELECT digest,receipt FROM skill_topic_actions WHERE account=? AND request_id=?');
  const record=db.prepare('INSERT INTO skill_topic_actions VALUES(?,?,?,?)');

  function current(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||live.scene!==p.scene||live.server!==p.server)
      fail('ROOM','请等本人的场景和站台连接好再打开话题。');
    return p;
  }
  function standings(period){
    const sealed=finals.get(period);
    if(sealed)return {final:true,at:sealed.at,policy:sealed.policy,tied:!!sealed.tied,top:JSON.parse(sealed.top)};
    // 只给匿名条数。第四位用于判断第三位的截点是否并列，临时名次不能发红包。
    const front=counts.all(period).map(r=>r.n);
    return {final:false,at:null,policy:null,tied:front.length===4&&front[2]===front[3],top:front.slice(0,3)};
  }
  function view(p,ctx,time,period=skillPeriod(time).start,num=1){
    const {account,scene,server}=p,{start:active,next}=skillPeriod(time),round=skillPeriod(period);
    if(round.start!==period||period>active)fail('DATE','请重新选择活动期。');
    const rows=mine.all(account,period);
    if(period!==active&&!rows.length)fail('DATE','没有你的这一期投稿记录。');
    const eligible=signed.get(account).created_at<period;
    const board=standings(period),prize=award.get(account,period);
    const open=period===active&&time<round.end&&!board.final;
    const claim=prize?.receipt?JSON.parse(prize.receipt):null;
    const entries=rows.filter(r=>r.state!=='withdrawn').map(({reviewed,removed,...entry})=>entry);
    const approved=board.final?prize?.approved??0:entries.filter(e=>e.state==='approved').length;
    const pending=entries.filter(e=>e.state==='pending').length;
    const winner=!!prize?.winner;
    const coins=eligible&&prize&&board.final?(winner?(board.policy==='stack'?5300:5000):300):0;
    const ready=coins>0&&!claim;
    const version=rows.reduce((n,r)=>n+1+Number(r.reviewed!==null)+Number(r.removed!==null),
      Number(board.final)+Number(!!claim));
    const ticket=hash([topic,period,account,server,scene,ctx.sessionId,version,eligible,coins,board.policy]).slice(0,32);
    const periods=roundList.all(account,active).map(r=>({period:r.period,claimed:!!r.claimed,ready:!!r.approved&&!r.claimed}));
    const args=[period,account,account,account];
    const pages=Math.max(1,Math.ceil(total.get(...args).n/4)),page=Math.min(num,pages);
    return {topic,account,scene,server,now:time,current:active,period,end:round.end,next,open,eligible,
      version,ticket,approved,pending,winner,ready,coins,claim,board,entries,periods,page,pages,
      feed:feed.all(...args,(page-1)*4)};
  }
  function post(p,v,b,receipt,ctx){
    if(!v.open)fail('CLOSED','投稿期为北京时间 6 月 7 日至 13 日。');
    if(!v.eligible)fail('LATE','需要在本期 6 月 7 日零点前注册。');
    assertCanSpeak(p.account,ctx.ip);
    const {account,period}=v,{element,name,detail}=b;
    const plain=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');
    const signature=hash([plain(name),plain(detail)]);
    if(seen.get(account,period,signature))fail('SAME','本期已发过相同的技能名和详情，请换个设计。');
    participant.run(account,period,randomUUID());
    receipt.id=randomUUID();
    submit.run(receipt.id,account,period,receipt.at,element,name,detail,signature);
  }
  function redeem(p,v,receipt){
    if(!v.eligible)fail('LATE','需要在本期开始前注册。');
    if(v.claim)fail('CLAIMED','这一期的红包已经领过。');
    if(!v.board.final)fail('WAIT','投稿期结束且主持人评完并封榜后再来领取。');
    if(!v.ready)fail('EMPTY','本期没有可领取的合格设计红包。');
    if(!natural(p.coins)||p.coins>1_000_000_000-v.coins)
      fail('LIMIT','请先给随身盒币留出空间。');
    Object.assign(receipt,{coins:v.coins,coinsBefore:p.coins,coinsAfter:p.coins+v.coins,winner:v.winner,
      approved:v.approved,policy:v.board.policy,changed:true});
    if(pay.run(JSON.stringify(receipt),p.account,v.period).changes!==1)fail('CLAIMED','请核对原红包收据。');
    p.coins=receipt.coinsAfter;
    persist(p);
  }
  function getSkillTopic(account,ctx){
    return transaction(()=>({skillTopic:view(current(account,ctx),ctx,now())}));
  }
  function skillTopicAction(account,body,ctx){
    const b=parse(body),{action,server,scene,version,period,requestId}=b;
    return transaction(()=>{
      const p=current(account,ctx),at=now();
      if(action==='read')return {skillTopic:view(p,ctx,at,period,b.page)};
      if(p.account!==b.owner||p.server!==server||p.scene!==scene)fail('ROOM','账号、站台或场景已变化，请重新确认。');
      const key=requestId.replaceAll('-',''),digest=hash(b),prior=old.get(account,key);
      const result=(receipt,replayed)=>({skillTopic:view(p,ctx,at,period),receipt,replayed,
        ...(action==='claim'&&{profile:p})});
      if(prior){
        if(prior.digest!==digest)fail('CONFLICT','这个操作号对应另一张收据。');
        return result(JSON.parse(prior.receipt),true);
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      const v=view(p,ctx,at,period);
      if(version!==v.version||b.ticket!==v.ticket)fail('STALE','投稿、评阅、连接或封榜信息有变化，请重新查看。');
      const receipt={action,topic,version,server,scene,requestId,period,at};
      if(action==='post')post(p,v,b,receipt,ctx);
      else if(action==='withdraw'){
        if(remove.run(at,account,period,b.id).changes!==1)fail('POST','这份设计已撤回、被退回或不属于你。');
        receipt.id=b.id;
      }else redeem(p,v,receipt);
      record.run(account,key,digest,JSON.stringify(receipt));
      return result(receipt,false);
    });
  }
  return {getSkillTopic,skillTopicAction};
}
