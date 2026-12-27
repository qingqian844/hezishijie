// 推推 53767 与 7k7k 585679。前三截止、六项赛期、发帖勋章各有期限。
// 本机每年重温。报名或成绩从不写入旧风云榜，也不生成实物、收件地址或兑换物。
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

const topic=53767,day=86400000,zone=28800000;
const games=['catchbaozi','digTreasure','mailhelper','zuma','antguard','supperzzle'];
const fail=(code,message,status=409)=>{throw new ApiError(status,'DRAGON_TOPIC_'+code,message);};
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const token=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const june=y=>Date.UTC(y,5,6)-zone;
export function dragonPeriod(time){
  const year=new Date(time+zone).getUTCFullYear();
  const y=time<june(year)?year-1:year,period=june(y);
  return {period,cutoff:period+7*day,end:period+14*day,badgeEnd:period+28*day,next:june(y+1)};
}

function parse(body){
  const invalid=()=>fail('FORM','请从端午游戏技能大比拼重新确认。',400);
  if(!body||typeof body!=='object'||Array.isArray(body)||!natural(body.period)||body.period>8e15)invalid();
  const {action,period}=body;
  function exact(form){
    const keys=Object.keys(form);
    if(Object.keys(body).length!==keys.length||keys.some(k=>!Object.hasOwn(body,k)))invalid();
    return form;
  }
  if(action==='read'){
    if(!natural(body.page)||!body.page)invalid();
    return exact({action,period,page:body.page});
  }
  const {owner,server,scene,version,ticket,requestId,confirmed}=body;
  if(typeof owner!=='string'||!owner||typeof scene!=='string'||!scene||!natural(server)||!server||
     !natural(version)||!token(ticket)||(!uuid(requestId)&&!token(requestId))||confirmed!==true)invalid();
  const data={action,period,owner,server,scene,version,ticket,requestId,confirmed};
  if(action==='post'&&games.includes(body.game)&&body.publish===true)
    return exact({...data,game:body.game,publish:true});
  if(action==='withdraw'&&uuid(body.id))return exact({...data,id:body.id});
  invalid();
}

function schema(db){
  db.exec(`CREATE TABLE IF NOT EXISTS dragon_topic_people(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    period INTEGER NOT NULL,ref TEXT NOT NULL UNIQUE,entered_at INTEGER NOT NULL,
    version INTEGER NOT NULL CHECK(version>=1),post_id TEXT UNIQUE,game TEXT,submitted INTEGER,
    PRIMARY KEY(account,period),
    CHECK(entered_at>=period AND entered_at<period+2419200000),
    CHECK((version%2=1)=(post_id IS NOT NULL)),
    CHECK((post_id IS NULL)=(game IS NULL) AND (game IS NULL)=(submitted IS NULL)),
    CHECK(submitted IS NULL OR (submitted>=entered_at AND submitted<period+2419200000))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS dragon_feed ON dragon_topic_people(period,submitted DESC) WHERE post_id IS NOT NULL;
  CREATE TABLE IF NOT EXISTS dragon_topic_actions(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,digest TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS dragon_topic_starts(
    account TEXT NOT NULL,period INTEGER NOT NULL,game TEXT NOT NULL,round TEXT NOT NULL,
    started_at INTEGER NOT NULL,server INTEGER NOT NULL,
    session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
    PRIMARY KEY(account,game),FOREIGN KEY(account,period) REFERENCES dragon_topic_people(account,period) ON DELETE CASCADE,
    CHECK(started_at>=period AND started_at<period+1209600000)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS dragon_session ON dragon_topic_starts(session_hash);
  CREATE TABLE IF NOT EXISTS dragon_topic_bests(
    period INTEGER NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('prize','league')),
    account TEXT NOT NULL,game TEXT NOT NULL,round TEXT NOT NULL,
    server INTEGER NOT NULL,started_at INTEGER NOT NULL,settled_at INTEGER NOT NULL,
    score INTEGER NOT NULL CHECK(score>0),
    PRIMARY KEY(period,kind,account,game),UNIQUE(kind,game,round),
    FOREIGN KEY(account,period) REFERENCES dragon_topic_people(account,period) ON DELETE CASCADE,
    CHECK(started_at>=period AND settled_at>=started_at),
    CHECK(settled_at<period+CASE kind WHEN 'prize' THEN 604800000 ELSE 1209600000 END)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS dragon_ranks ON dragon_topic_bests(period,kind,game,score DESC,settled_at,account);
  CREATE TABLE IF NOT EXISTS dragon_topic_finals(
    period INTEGER NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('prize','league')),
    deadline INTEGER NOT NULL,recorded_at INTEGER NOT NULL CHECK(recorded_at>=deadline),
    standings TEXT NOT NULL CHECK(json_valid(standings)),PRIMARY KEY(period,kind)
  ) STRICT;`);
}

// Called inside the existing reward or antguard transaction, only after the
// scoreboard has verified the room, server, session, game and round. A strictly
// earlier start cannot become qualified by posting in the same millisecond.
function scoreHooks(db,present){
  const drop=db.prepare('DELETE FROM dragon_topic_starts WHERE account=? AND game=?');
  const remove=db.prepare('DELETE FROM dragon_topic_starts WHERE account=? AND game=? AND round=? RETURNING *');
  const leave=db.prepare('DELETE FROM dragon_topic_starts WHERE account=?');
  const begin=db.prepare(`INSERT INTO dragon_topic_starts(account,period,game,round,started_at,server,session_hash)
    SELECT account,period,?,?,?,?,? FROM dragon_topic_people
    WHERE account=? AND period=? AND entered_at<=?
      AND NOT EXISTS(SELECT 1 FROM dragon_topic_finals WHERE period=? AND kind='league')`);
  const best=db.prepare(`INSERT INTO dragon_topic_bests(period,kind,account,game,round,server,started_at,settled_at,score)
    SELECT ?,?,?,?,?,?,?,?,?
    WHERE NOT EXISTS(SELECT 1 FROM dragon_topic_finals WHERE period=? AND kind=?)
    ON CONFLICT(period,kind,account,game) DO UPDATE SET
      round=excluded.round,server=excluded.server,started_at=excluded.started_at,
      settled_at=excluded.settled_at,score=excluded.score
    WHERE excluded.score>dragon_topic_bests.score`);
  function mark(p,game,round,ctx,at){
    if(!games.includes(game))return;
    drop.run(p.account,game);
    if(!natural(at))return;
    const {period,end}=dragonPeriod(at);
    if(at>=end||!present(p,ctx,true))return;
    begin.run(game,round,at,p.server,ctx.sessionId,p.account,period,at,period);
  }
  function settle(p,game,round,score,at,ctx){
    if(!games.includes(game))return;
    const start=remove.get(p.account,game,round);
    if(!start||start.server!==p.server||start.session_hash!==ctx?.sessionId||
       !natural(score)||!score||!natural(at)||at<start.started_at||!present(p,ctx,true))return;
    const {period,cutoff,end}=dragonPeriod(start.period);
    if(at>=end)return;
    const save=kind=>best.run(period,kind,p.account,game,round,p.server,start.started_at,at,score,period,kind);
    if(at<cutoff)save('prize');
    save('league');
  }
  return {mark,settle,discard:(account,game,round)=>remove.get(account,game,round),depart:account=>leave.run(account)};
}

const blankGames=()=>games.map(id=>({id,score:null,place:null,points:0}));
function standings(db,isDeploymentDraining){
  const sealed=db.prepare('SELECT standings FROM dragon_topic_finals WHERE period=? AND kind=?');
  const save=db.prepare('INSERT INTO dragon_topic_finals VALUES(?,?,?,?,?)');
  const participants=db.prepare('SELECT 1 FROM dragon_topic_people WHERE period=? LIMIT 1');
  const scores=db.prepare(`SELECT b.account,p.ref,p.entered_at,b.game,b.score,
    row_number() OVER (PARTITION BY b.game ORDER BY b.score DESC,b.settled_at,b.account) AS place
    FROM dragon_topic_bests b JOIN dragon_topic_people p USING(account,period)
    WHERE b.period=? AND b.kind=?`);
  function calculate(period,kind){
    const players=new Map();
    for(const row of scores.all(period,kind)){
      const {account,entered_at,ref,game,score,place}=row;
      if(!players.has(account))players.set(account,{account,entered_at,ref,total:0,games:blankGames()});
      const player=players.get(account),points=Math.max(0,11-place);
      player.total+=points;
      player.games[games.indexOf(game)]={id:game,score,place,points};
    }
    // Local ties: first to attain each best, then earliest enrolment for
    // equal aggregates. Account order only decides identical timestamps.
    const rows=[...players.values()].sort((a,b)=>b.total-a.total||a.entered_at-b.entered_at||
      (a.account<b.account?-1:a.account>b.account?1:0));
    return rows.map(({ref,total,games},i)=>({ref,place:total?i+1:null,total,games}));
  }
  return (period,kind,deadline,at,ref)=>{
    const old=sealed.get(period,kind),final=!!old||at>=deadline;
    const rows=old?JSON.parse(old.standings):calculate(period,kind);
    // Both score windows close by timestamp even if nobody opens this page.
    // The first subsequent view materialises the result without player names,
    // account IDs, submitted messages, addresses or any fulfilment action.
    if(final&&!old&&!isDeploymentDraining?.()&&participants.get(period))
      save.run(period,kind,deadline,at,JSON.stringify(rows));
    const mine=rows.find(r=>r.ref===ref);
    const top=rows.slice(0,3).filter(r=>r.place!==null).map(r=>({place:r.place,total:r.total,mine:r.ref===ref}));
    return {final,place:mine?.place??null,total:mine?.total??0,top,games:mine?.games??blankGames()};
  };
}

export function createDragonTopic({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,assertCanSpeak}){
  schema(db);
  const board=standings(db,isDeploymentDraining);
  const mine=db.prepare('SELECT * FROM dragon_topic_people WHERE account=? AND period=?');
  const years=db.prepare('SELECT period FROM dragon_topic_people WHERE account=? AND period<? ORDER BY period DESC');
  const publish=db.prepare(`INSERT INTO dragon_topic_people(account,period,ref,entered_at,version,post_id,game,submitted)
    VALUES(?,?,?,?,1,?,?,?) ON CONFLICT(account,period) DO UPDATE SET
      version=version+1,post_id=excluded.post_id,game=excluded.game,submitted=excluded.submitted
    WHERE dragon_topic_people.post_id IS NULL`);
  const withdraw=db.prepare(`UPDATE dragon_topic_people SET version=version+1,post_id=NULL,game=NULL,submitted=NULL
    WHERE account=? AND period=? AND post_id=?`);
  const visible=` FROM dragon_topic_people p WHERE p.period=? AND p.post_id IS NOT NULL AND p.account<>?
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE
      (p.account=b.actor AND b.target=?) OR (p.account=b.target AND b.actor=?))`;
  const count=db.prepare('SELECT count(*) AS n'+visible);
  const feed=db.prepare('SELECT game,submitted'+visible+' ORDER BY submitted DESC,p.rowid DESC LIMIT 4 OFFSET ?');
  const issue=db.prepare(`INSERT INTO tuitui_badges(account,badge,version,earned_at,read_at,post_id,message)
    VALUES(?,'dragon',1,?,NULL,NULL,NULL) ON CONFLICT(account,badge) DO NOTHING`);
  const earned=db.prepare("SELECT version,earned_at AS earnedAt,read_at AS readAt FROM tuitui_badges WHERE account=? AND badge='dragon'");
  const old=db.prepare('SELECT digest,receipt FROM dragon_topic_actions WHERE account=? AND request_id=?');
  const record=db.prepare('INSERT INTO dragon_topic_actions VALUES(?,?,?,?)');
  function present(p,ctx,game=false){
    const live=ctx?.sessionId&&getLiveActor(p.account,{sessionId:ctx.sessionId});
    return !!live&&live.scene===p.scene&&live.server===p.server&&
      (live.account===undefined||live.account===p.account)&&
      (live.sessionId===undefined||live.sessionId===ctx.sessionId)&&
      (!game||(!live.owner||live.owner===p.account)&&live.teamId==null);
  }
  function current(account,ctx){
    const p=requireProfile(account);
    if(!present(p,ctx))fail('ROOM','请等本人连上当前站台和场景后再读话题。');
    return p;
  }
  function view(p,ctx,at,period=dragonPeriod(at).period,num=1){
    const {account,server,scene}=p,{period:current,next}=dragonPeriod(at);
    const round=dragonPeriod(period),{cutoff,end,badgeEnd}=round;
    if(period!==round.period||period>current)fail('DATE','请重新选择这一期端午话题。');
    const row=mine.get(account,period);
    if(period!==current&&!row)fail('DATE','没有你的这一期报名记录。');
    const periods=years.all(account,current).map(r=>r.period),version=row?.version??0;
    const entry=row?.post_id?{id:row.post_id,game:row.game,submitted:row.submitted}:null;
    const badge={badge:'dragon',name:'龙舟竞渡',...(earned.get(account)??{version:0,earnedAt:null,readAt:null})};
    const prize=board(period,'prize',cutoff,at,row?.ref),league=board(period,'league',end,at,row?.ref);
    const ticket=digest([topic,period,account,server,scene,ctx.sessionId,version,
      prize.final,league.final,at>=badgeEnd]).slice(0,32);
    const args=[period,account,account,account];
    const pages=Math.max(1,Math.ceil(count.get(...args).n/4)),page=Math.min(num,pages);
    return {topic,account,server,scene,now:at,current,period,cutoff,end,badgeEnd,next,version,ticket,
      enteredAt:row?.entered_at??null,entry,badge,prize,league,periods,page,pages,
      feed:feed.all(...args,(page-1)*4)};
  }
  function getDragonTopic(account,ctx){
    return transaction(()=>({dragonTopic:view(current(account,ctx),ctx,now())}));
  }
  function dragonTopicAction(account,body,ctx){
    const b=parse(body),{action,period,scene,server,version,requestId}=b;
    return transaction(()=>{
      const p=current(account,ctx),at=now();
      if(action==='read')return {dragonTopic:view(p,ctx,at,period,b.page)};
      if(b.owner!==account||p.scene!==scene||p.server!==server)
        fail('ROOM','账号、场景或站台已变化，请重新确认。');
      const key=requestId.replaceAll('-',''),hash=digest(b),prior=old.get(account,key);
      const reply=(receipt,replayed)=>({dragonTopic:view(p,ctx,at,period),receipt,replayed});
      if(prior){
        if(prior.digest!==hash)fail('CONFLICT','这张收据对应另一笔操作。');
        return reply(JSON.parse(prior.receipt),true);
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      const v=view(p,ctx,at,period);
      if(version!==v.version||b.ticket!==v.ticket)
        fail('STALE','活动时段、推推或连接已变化，请重读并确认。');
      const receipt={topic,action,version,id:action==='post'?randomUUID():b.id,server,scene,requestId,period,at,awarded:false};
      if(action==='post'){
        if(v.current!==period||at>=v.badgeEnd)fail('CLOSED','北京时间 6 月 6 日至 7 月 3 日可以发布话题。');
        if(v.entry)fail('EXISTS','本期已有一条报名推推，可先撤回再发。');
        assertCanSpeak(account,ctx.ip);
        // A public, fixed game choice is the whole post. Withdrawing it
        // clears that choice, keeping the original entry time and the medal.
        if(publish.run(account,period,randomUUID(),at,receipt.id,b.game,at).changes!==1)
          fail('EXISTS','本期已发过报名推推，请刷新查看。');
        receipt.awarded=issue.run(account,at).changes===1;
      }else if(withdraw.run(account,period,b.id).changes!==1)fail('POST','找不到本人这条推推，请重读。');
      record.run(account,key,hash,JSON.stringify(receipt));
      return reply(receipt,false);
    });
  }
  return {getDragonTopic,dragonTopicAction,hooks:scoreHooks(db,present)};
}
