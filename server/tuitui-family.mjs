// 7k7k 174968 (2012-05-31). The registration rule uses a
// date cutoff, never a count of days played. Only an offline reviewer
// may publish a submission or mark it excellent.
import {randomUUID,createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

const day=86400000,zone=8*3600000,week=7*day;
const hat='10083',participation=520,duplicate=5000;
const first=year=>Date.UTC(year,4,31)-zone;
export function familyPeriod(t){
  const year=new Date(t+zone).getUTCFullYear(),anniversary=first(year);
  const base=t<anniversary?first(year-1):anniversary;
  // Local replay in full seven-day intervals. The final short gap
  // remains read-only so May 31 always begins a new round.
  const start=base+Math.min(51,Math.floor((t-base)/week))*week;
  return {start,end:start+week,annual:start===base,open:t<start+week};
}
function fail(code,message,status=409){throw new ApiError(status,'FAMILY_TOPIC_'+code,message);}
function clean(value){
  if(typeof value!=='string'||value.length>100||/[\p{Cc}\p{Cs}\p{Cf}<>\u2028\u2029]/u.test(value))
    fail('TEXT','请在每格填一行文字。',400);
  const line=value.trim().normalize('NFC'),test=line.normalize('NFKC');
  if(!/[\p{L}]/u.test(test)||Array.from(line).length>40||
     /(?:https?:|www\.|[0-9]{7,}|[\w.+-]+@[\w.-]+\.)/i.test(test.replaceAll(/\s/gu,'')))
    fail('TEXT','每格最多 40 个字，请勿填写联系方式或链接。',400);
  return line;
}

function tables(db){
  db.exec(`CREATE TABLE IF NOT EXISTS family_authors(
    id INTEGER PRIMARY KEY,period INTEGER NOT NULL,
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    number INTEGER NOT NULL CHECK(number>0),UNIQUE(period,account),UNIQUE(period,number)) STRICT;
  CREATE TABLE IF NOT EXISTS family_posts(
    id TEXT PRIMARY KEY,author INTEGER NOT NULL REFERENCES family_authors(id) ON DELETE CASCADE,
    tactic TEXT,reason TEXT,key TEXT NOT NULL,submitted INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('pending','approved','excellent','rejected','withdrawn')),
    reviewed INTEGER,CHECK((tactic IS NULL)=(reason IS NULL)),
    CHECK((tactic IS NULL)=(state IN ('rejected','withdrawn')))) STRICT;
  CREATE INDEX IF NOT EXISTS family_posts_author ON family_posts(author,state);
  CREATE INDEX IF NOT EXISTS family_posts_wall ON family_posts(state,submitted DESC);
  CREATE TABLE IF NOT EXISTS family_finals(
    period INTEGER PRIMARY KEY,finished INTEGER NOT NULL) STRICT;
  CREATE TABLE IF NOT EXISTS family_results(
    author INTEGER PRIMARY KEY REFERENCES family_authors(id) ON DELETE CASCADE,
    total INTEGER NOT NULL CHECK(total>=0),rank INTEGER NOT NULL CHECK(rank>=0),
    eligible INTEGER NOT NULL CHECK(eligible IN (0,1)),excellent INTEGER NOT NULL CHECK(excellent IN (0,1)),
    disqualified INTEGER NOT NULL CHECK(disqualified IN (0,1)),claim TEXT CHECK(claim IS NULL OR json_valid(claim))) STRICT;
  CREATE TABLE IF NOT EXISTS family_actions(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id)) STRICT;`);
}

const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const uuid=s=>typeof s==='string'&&/^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(s);
function parse(body){
  const keys=['action','requestId','period','owner','server','confirmed'];
  const problem=()=>fail('FORM','请重新确认话题和操作。',400);
  if(!body||typeof body!=='object'||!uuid(body.requestId)||body.confirmed!==true||
     !Number.isSafeInteger(body.server)||body.server<=0||typeof body.owner!=='string'||
     !Number.isSafeInteger(body.period)||body.period<0||body.period>8e15)problem();
  if(body.action==='post')keys.push('tactic','reason','publish');
  else if(body.action==='withdraw'){keys.push('id');if(!uuid(body.id))problem();}
  else if(body.action!=='claim')problem();
  if(Object.keys(body).length!==keys.length||keys.some(k=>!Object.hasOwn(body,k)))problem();
  if(body.action!=='post')return body;
  if(body.publish!==true)fail('CONSENT','确认审核后以本轮编号展示。',400);
  const tactic=clean(body.tactic),reason=clean(body.reason);
  if(tactic===reason)fail('TEXT','请分开写自己的做法和理由。',400);
  return {...body,tactic,reason};
}

function result(row){
  const winner=!!row.excellent&&row.rank>0&&row.rank<=3&&!row.disqualified;
  return {period:row.period,number:row.number,total:row.total,rank:row.rank,
    eligible:!!row.eligible,excellent:!!row.excellent,disqualified:!!row.disqualified,winner,
    ...(row.claim?{claim:JSON.parse(row.claim)}:{})};
}

export function createFamilyTopic({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining,reserved}){
  tables(db);
  const getAuthor=db.prepare('SELECT id,number FROM family_authors WHERE account=? AND period=?');
  const addAuthor=db.prepare(`INSERT INTO family_authors(account,period,number)
    SELECT ?,?,coalesce(max(number),0)+1 FROM family_authors WHERE period=?`);
  const signed=db.prepare('SELECT created_at FROM users WHERE account=?');
  const denied=db.prepare("SELECT 1 FROM family_posts WHERE author=? AND state='rejected'");
  const posts=db.prepare(`SELECT id,tactic,reason,submitted,state FROM family_posts
    WHERE author=? AND state<>'withdrawn' ORDER BY submitted DESC,rowid DESC`);
  const duplicatePost=db.prepare("SELECT 1 FROM family_posts WHERE author=? AND key=? AND state<>'withdrawn'");
  const submit=db.prepare("INSERT INTO family_posts VALUES(?,?,?,?,?,?,'pending',NULL)");
  const erase=db.prepare(`UPDATE family_posts SET tactic=NULL,reason=NULL,key='',state='withdrawn'
    WHERE id=? AND author=? AND state IN ('pending','approved','excellent')`);
  const final=db.prepare('SELECT finished FROM family_finals WHERE period=?');
  const mine=db.prepare(`SELECT a.period,a.number,r.* FROM family_results r JOIN family_authors a ON r.author=a.id
    WHERE a.account=? AND a.period=?`);
  const award=db.prepare('UPDATE family_results SET claim=? WHERE author=? AND claim IS NULL');
  const old=db.prepare('SELECT digest,receipt FROM family_actions WHERE account=? AND request_id=?');
  const record=db.prepare('INSERT INTO family_actions VALUES(?,?,?,?)');
  const source=` FROM family_posts p JOIN family_authors a ON p.author=a.id
    WHERE a.period=? AND p.state IN ('approved','excellent')
    AND NOT EXISTS(SELECT 1 FROM family_posts v WHERE v.author=a.id AND v.state='rejected')`;
  const total=db.prepare('SELECT count(*) AS n'+source);
  const feed=db.prepare('SELECT a.number,p.tactic,p.reason,p.submitted'+source+' ORDER BY p.submitted DESC,p.rowid DESC LIMIT 4 OFFSET ?');
  const winners=db.prepare(`SELECT a.number,r.rank,r.total FROM family_authors a JOIN family_results r ON r.author=a.id
    WHERE a.period=? AND r.rank BETWEEN 1 AND 3 AND r.excellent=1 AND r.disqualified=0 ORDER BY r.rank`);
  const past=db.prepare(`SELECT period FROM family_finals WHERE period<? ORDER BY period DESC LIMIT 3`);
  const participated=db.prepare(`SELECT a.period,r.rank,r.claim,r.eligible,r.excellent FROM family_authors a
    LEFT JOIN family_results r ON a.id=r.author WHERE a.account=? AND a.period<? ORDER BY a.period DESC`);

  function current(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||live.server!==p.server||live.scene!==p.scene)
      fail('ROOM','请等站台连好，再打开六一话题。');
    return p;
  }
  function view({account,server},time,period=familyPeriod(time).start,page=1){
    const active=familyPeriod(time),round=familyPeriod(period);
    if(round.start!==period||period>active.start)fail('DATE','请从话题册选择日期。',400);
    const author=getAuthor.get(account,period),row=mine.get(account,period);
    const entries=author?posts.all(author.id):[];
    const pages=Math.max(1,Math.ceil(total.get(period).n/4));
    page=Math.min(page,pages);
    const dates=new Map([[active.start,{period:active.start}]]);
    for(const x of past.all(active.start))dates.set(x.period,{period:x.period,finished:true});
    for(const x of participated.all(account,active.start)){
      const available=!!x.eligible||!!x.excellent&&x.rank>0&&x.rank<=3;
      dates.set(x.period,{period:x.period,finished:x.rank!==null,unclaimed:available&&!x.claim});
    }
    if(!dates.has(period))fail('DATE','没有这期话题记录。');
    const finished=final.get(period)?.finished??null;
    return {account,server,now:time,period,end:round.end,annual:round.annual,current:active.start,
      open:active.start===period&&active.open&&finished===null,eligible:signed.get(account).created_at<period,
      number:author?.number??null,blocked:!!author&&!!denied.get(author.id),entries,finished,
      dates:[...dates.values()].sort((a,b)=>b.period-a.period),page,pages,feed:feed.all(period,(page-1)*4),
      winners:winners.all(period),result:row?result(row):null};
  }
  function getFamilyTopic(account,ctx){
    return {family:view(current(account,ctx),now())};
  }

  function redeem(p,period,receipt){
    const row=mine.get(p.account,period);
    if(!row||!final.get(period))fail('PENDING','请等本轮话题公布结果。');
    if(row.claim)fail('TAKEN','本轮奖励已经领取过了。');
    const r=result(row);
    if(!r.eligible&&!r.winner)fail('EMPTY','本轮暂时没有可领的奖励。');
    const caps=p.inventory.caps;
    const owned=r.winner&&(caps.some(v=>String(v[0])===hat)||reserved(p.account,hat));
    const bonus=owned?duplicate:0,base=r.eligible?participation:0;
    const gain=base+bonus;
    if(!Number.isSafeInteger(p.coins)||p.coins<0||p.coins>1_000_000_000-gain)
      fail('LIMIT','请先为奖励留出盒币余额。');
    if(r.winner&&!owned){
      if(caps.length>=10000)fail('FULL','请在背包中留一个盒帽位置。');
      caps.push([hat,'响铛铛',0,'Infinity']);
    }
    Object.assign(receipt,{base,bonus,hat:r.winner&&!owned?hat:null,before:p.coins,after:p.coins+gain,changed:true});
    p.coins+=gain;
    if(award.run(JSON.stringify(receipt),row.author).changes!==1)fail('TAKEN','本轮奖励已经领取过了。');
    persist(p);
  }

  function familyTopicAction(account,body,ctx){
    if(body?.action==='read'){
      if(!Number.isSafeInteger(body.period)||body.period<0||body.period>8e15||
         !Number.isSafeInteger(body.page)||body.page<1||Object.keys(body).some(k=>!['action','period','page'].includes(k)))
        fail('FORM','请重新选择日期和页码。',400);
      return {family:view(current(account,ctx),now(),body.period,body.page)};
    }
    const input=parse(body);
    const {action,period,requestId,server,owner}=input;
    const identifier=requestId.toLowerCase().replaceAll('-','');
    const fingerprint=digest([action,period,server,owner,input.id,input.tactic,input.reason]);
    return transaction(()=>{
      const p=current(account,ctx),time=now();
      if(server!==p.server||owner!==p.account)fail('ROOM','站台或账号已经变化，请重开话题。');
      const reply=(receipt,replayed)=>({family:view(p,time,period),receipt,replayed,...(receipt.changed?{profile:p}:{})});
      const previous=old.get(account,identifier);
      if(previous){
        const r=JSON.parse(previous.receipt);
        if(previous.digest!==fingerprint||r.requestId!==requestId)fail('CONFLICT','请使用同一次操作的收据。');
        return reply(r,true);
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，稍后再试。',503);
      const receipt={action,requestId,period,server,at:time,changed:false};
      if(action==='post'){
        const round=familyPeriod(time);
        if(!round.open||period!==round.start||final.get(period))fail('CLOSED','本期投稿已经结束，请查看最新一期。');
        let author=getAuthor.get(account,period);
        if(!author){
          addAuthor.run(account,period,period);
          author=getAuthor.get(account,period);
        }
        if(denied.get(author.id))fail('DENIED','本轮已取消资格。');
        const {tactic,reason}=input;
        const key=digest([tactic,reason].map(s=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'')));
        if(duplicatePost.get(author.id,key))fail('DUPLICATE','已经投过这条办法与理由。');
        if(posts.all(author.id).length>=12)fail('FULL','本机每轮最多保留 12 条，可先撤回。');
        receipt.id=randomUUID();
        submit.run(receipt.id,author.id,tactic,reason,key,time);
      }else if(action==='withdraw'){
        const author=getAuthor.get(account,period);
        if(!author||!erase.run(input.id,author.id).changes)fail('POST','这条话题已撤回或不属于你。');
        receipt.id=input.id;
      }else redeem(p,period,receipt);
      record.run(account,identifier,fingerprint,JSON.stringify(receipt));
      return reply(receipt,false);
    });
  }
  return {getFamilyTopic,familyTopicAction};
}
