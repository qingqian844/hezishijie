// 2012-09-26 舞龙大赛（7k7k 530117、5068 114349）与龙之召唤（530067、530463）。
// 本机全年每天重温。两人一组随机配平，日夜各限六战，夜间平局双方只抢尾。
// 争士气胜一场加一，头尾分别首胜各一券。分值、上限和神龙属性均为本机设定。
import {createHash,randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {KUNTA_RULES} from './kunta-catalog.mjs';
import {playSparring} from './kunta-sparring.mjs';
import {createDragonSummon} from './dragon-summon.mjs';

const limit=6,entrances=['1','4'];
const head={id:'head',level:1,...KUNTA_RULES.base};
const tail={id:'tail',level:1,stamina:KUNTA_RULES.practice.enemyHp,
  strength:KUNTA_RULES.practice.enemyDamage,agility:KUNTA_RULES.base.agility};
const stats=k=>k&&({level:k.level,stamina:k.stamina,strength:k.strength,agility:k.agility});
const fail=(key,message,status=409)=>{throw new ApiError(status,'DRAGON_CONTEST_'+key,message);};
const stale=()=>fail('STALE','日期、队伍或参战资料已变，请重新看战况。');
const recorded=result=>{if(result.changes!==1)stale();};
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
function validDay(day){
  if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
  const date=new Date(day+'T00:00:00Z');
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===day;
}
function command(body){
  const {action,day,server,scene,version,ticket,requestId,target}=body??{};
  const form={action,day,server,scene,version,ticket,requestId,target};
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==8||
     Object.keys(form).some(k=>!Object.hasOwn(body,k))||!validDay(day)||
     !Number.isSafeInteger(server)||server<1||!entrances.includes(scene)||
     !Number.isSafeInteger(version)||version<0||typeof ticket!=='string'||!/^[a-f0-9]{64}$/.test(ticket)||
     !uuid(requestId)||!(action==='join'&&target===null||action==='challenge'&&uuid(target)||
       action==='dragon'&&['head','tail'].includes(target)))
    fail('FIELDS','请核对舞龙大赛的日期与所选目标。',400);
  return form;
}

function schema(db){
  // 保存匿名队伍人数和战果。销号后不再能选作对手，既有胜负不变。
  db.exec(`CREATE TABLE IF NOT EXISTS dragon_contest_entries(
    ref TEXT PRIMARY KEY,day TEXT NOT NULL,account TEXT REFERENCES users(account) ON DELETE SET NULL,
    team TEXT NOT NULL CHECK(team IN ('green','fire')),joined_at INTEGER NOT NULL,
    morale INTEGER NOT NULL DEFAULT 0 CHECK(morale BETWEEN 0 AND 6),UNIQUE(account,day)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS dragon_contest_teams ON dragon_contest_entries(day,team,joined_at);
  CREATE TABLE IF NOT EXISTS dragon_contest_actions(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL,digest TEXT NOT NULL,day TEXT NOT NULL,version INTEGER NOT NULL,
    receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id),UNIQUE(account,day,version),
    CHECK(version BETWEEN 0 AND 12)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS dragon_contest_challenge
    ON dragon_contest_actions(account,day,json_extract(receipt,'$.target'))
    WHERE json_extract(receipt,'$.action')='challenge';
  CREATE TABLE IF NOT EXISTS dragon_ticket_ledger(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    source TEXT NOT NULL,ref TEXT NOT NULL,day TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount<>0),
    created_at INTEGER NOT NULL,contest_request TEXT,
    PRIMARY KEY(account,source,ref),UNIQUE(account,contest_request),
    FOREIGN KEY(account,contest_request) REFERENCES dragon_contest_actions(account,request_id) ON DELETE CASCADE,
    CHECK((source='contest')=(contest_request IS NOT NULL)),CHECK(source<>'contest' OR amount=1)
  ) STRICT;`);
}

export function createDragonContest({db,transaction,now,requireProfile,getLiveActor,isDeploymentDraining,project,isBusy,persist,boxCrystals}){
  schema(db);
  const session=db.prepare('SELECT 1 FROM sessions WHERE account=? AND token_hash=? AND expires_at>?');
  const participant=db.prepare('SELECT team,joined_at,morale FROM dragon_contest_entries WHERE account=? AND day=?');
  const earlier=db.prepare('SELECT day FROM dragon_contest_entries WHERE account=? AND day<? ORDER BY day DESC LIMIT 30');
  const totals=db.prepare('SELECT team,count(*) members,sum(morale) morale FROM dragon_contest_entries WHERE day=? GROUP BY team');
  const join=db.prepare('INSERT INTO dragon_contest_entries(ref,day,account,team,joined_at) VALUES(?,?,?,?,?)');
  const increase=db.prepare('UPDATE dragon_contest_entries SET morale=morale+1 WHERE account=? AND day=?');
  const past=db.prepare('SELECT receipt FROM dragon_contest_actions WHERE account=? AND day=? AND version>0 ORDER BY version');
  const prior=db.prepare('SELECT digest,receipt FROM dragon_contest_actions WHERE account=? AND request_id=?');
  const insert=db.prepare('INSERT INTO dragon_contest_actions VALUES(?,?,?,?,?,?)');
  const opponents=db.prepare(`SELECT e.account,e.ref FROM dragon_contest_entries e JOIN kunta_state k ON k.account=e.account
    WHERE e.day=? AND e.team=? AND e.account<>? AND NOT EXISTS(
      SELECT 1 FROM social_blocks b WHERE (b.actor=? AND b.target=e.account) OR (b.target=? AND b.actor=e.account))
    AND NOT EXISTS(SELECT 1 FROM dragon_contest_actions a WHERE a.account=? AND a.day=e.day
      AND json_extract(a.receipt,'$.action')='challenge' AND json_extract(a.receipt,'$.target')=e.ref)
    ORDER BY e.joined_at,e.rowid LIMIT 6`);
  // 来源 + 战果唯一键防止跨重试发券。后续场外挑战可按真实战斗编号另记来源。
  const issue=db.prepare(`INSERT INTO dragon_ticket_ledger(account,source,ref,day,amount,created_at,contest_request)
    VALUES(?,'contest',?,?,1,?,?)`);
  const purse=db.prepare(`SELECT coalesce(sum(amount),0) tickets,
    coalesce(sum(amount) FILTER(WHERE day=? AND source='contest' AND amount>0),0) earned FROM dragon_ticket_ledger WHERE account=?`);

  function here(account,ctx,time){
    const id=ctx?.sessionId;
    if(typeof id!=='string'||!session.get(account,id,time))
      throw new ApiError(401,'AUTH_REQUIRED','会话已经失效，请重新登录。');
    const p=requireProfile(account);
    if(!entrances.includes(p.scene)||p.visitOwner||p.visitTeamId)
      fail('SCENE','请到中央车站或巴拉布城东参加舞龙大赛。');
    const live=getLiveActor(account,{sessionId:id});
    if(!live||live.scene!==p.scene||live.server!==p.server||live.owner||live.teamId||
      (live.account!==undefined&&live.account!==account)||(live.sessionId!==undefined&&live.sessionId!==id))
      fail('PRESENCE','请在当前站台连线后再查看舞龙大赛。');
    return p;
  }
  function read(p,ctx,time,selected){
    const {account,server,scene}=p,date=new Date(time+8*3600000);
    const current=date.toISOString().slice(0,10),hour=date.getUTCHours();
    const day=selected===undefined?current:selected;
    if(!validDay(day))fail('FIELDS','请用年、月、日选择舞龙战况。',400);
    const history=earlier.all(account,current).map(row=>row.day);
    if(day!==current&&!history.includes(day))fail('HISTORY','这里只能回看自己最近三十个参赛日。');
    const phase=day!==current?'past':hour<6?'closed':hour<18?'day':'night';
    const mine=participant.get(account,day),team=mine?.team??null;
    const teams={green:{members:0,morale:0},fire:{members:0,morale:0}};
    for(const {team,members,morale} of totals.all(day))teams[team]={members,morale};
    const difference=teams.green.morale-teams.fire.morale;
    const winner=(phase==='night'||phase==='past')&&difference!==0?(difference>0?'green':'fire'):null;
    const battles=mine?past.all(account,day).map(row=>JSON.parse(row.receipt)):[];
    const version=mine?1+battles.length:0;
    const k=project(account),me=stats(k)??null,busy=!!isBusy(account);
    const rivals=[],targets=[];
    if(team&&me&&phase==='day'&&battles.filter(r=>r.action==='challenge').length<limit){
      const other=team==='green'?'fire':'green';
      for(const row of opponents.all(day,other,account,account,account,account)){
        const fighter=project(row.account);
        if(fighter)rivals.push({id:row.ref,...stats(fighter)});
      }
    }
    if(team&&me&&phase==='night'&&battles.filter(r=>r.action==='dragon').length<limit){
      for(const part of team===winner?[head,tail]:[tail])
        if(!battles.some(r=>r.action==='dragon'&&r.target===part.id&&r.tickets))targets.push({...part});
    }
    const ticket=digest(['dragon-contest',account,ctx.sessionId,server,scene,day,phase,version,team,me,busy,rivals,targets]);
    return {account,day,current,history,now:time,server,scene,phase,enrolled:!!me,busy,team,joinedAt:mine?.joined_at??null,
      version,ticket,teams,winner,me,rivals,targets,morale:mine?.morale??0,...purse.get(day,account),battles};
  }

  function getDragonContest(account,ctx,day){
    return transaction(()=>{
      const time=now(),p=here(account,ctx,time);
      return {dragonContest:read(p,ctx,time,day)};
    });
  }

  function dragonContestAction(account,body,ctx){
    const cmd=command(body),{action,day,server,scene,version,requestId,target}=cmd;
    return transaction(()=>{
      const time=now(),p=here(account,ctx,time),old=prior.get(account,requestId);
      const hash=digest(cmd);
      if(old){
        if(old.digest!==hash)fail('CONFLICT','这张回单已有其他操作，请重新看战况。');
        return {dragonContest:read(p,ctx,time),receipt:JSON.parse(old.receipt),replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      const v=read(p,ctx,time);
      if(server!==p.server||scene!==p.scene||day!==v.day||version!==v.version)stale();
      if(v.phase!==(action==='dragon'?'night':'day'))
        fail('PHASE','北京时 6 至 18 点报名争士气，18 点至午夜由已报名的隐卫挑战神龙。');
      if(!v.enrolled)fail('ENROLL','请先到密道登记成为隐卫。');
      if(v.busy)fail('BUSY','请先完成手头的对战。');
      if(cmd.ticket!==v.ticket)stale();
      let team=v.team,battle=null,morale=0,tickets=0;
      if(action==='join'){
        if(team)fail('JOINED','今天已经加入舞龙大赛了。');
        const a=v.teams.green.members,b=v.teams.fire.members;
        team=a===b?(randomInt(2)?'fire':'green'):a<b?'green':'fire';
        recorded(join.run(randomUUID(),day,account,team,time));
      }else{
        if(!team)fail('JOIN','请先在白天报名参加当天的舞龙大赛。');
        if(v.battles.filter(r=>r.action===action).length>=limit)fail('LIMIT','本时段的六次挑战已用完。');
        const selected=(action==='challenge'?v.rivals:v.targets).find(x=>x.id===target);
        if(!selected)fail('TARGET','请选择当前可以挑战的对手或神龙部位。');
        // 与本机擂台共用道场逐击战斗，结果只进舞龙战报，不重复计常规修炼或道场奖励。
        const me=v.me,enemy=stats(selected);
        battle={me,enemy,...playSparring(me,enemy)};
        if(battle.outcome==='won'){
          if(action==='challenge'){
            recorded(increase.run(account,day));
            morale=1;
          }else tickets=1;
        }
      }
      const receipt={action,day,server,scene,version,requestId,target,at:time,team,morale,tickets,battle};
      recorded(insert.run(account,requestId,hash,day,version,JSON.stringify(receipt)));
      if(tickets)recorded(issue.run(account,day+':'+target,day,time,requestId));
      return {dragonContest:read(p,ctx,time),receipt,replayed:false};
    });
  }
  const summon=createDragonSummon({db,transaction,now,here,isDeploymentDraining,project,isBusy,persist,boxCrystals});
  return {getDragonContest,dragonContestAction,...summon};
}
