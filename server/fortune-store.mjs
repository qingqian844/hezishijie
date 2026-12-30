import {festivalBook,isFestival} from './kunta-festival.mjs';
import {duoduoPasses} from './kunta-duoduo.mjs';
import {capsules,useCapsule,validCapsule,crystalCapsule,crystalOffer} from './kunta-capsule.mjs';
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {awardDojoMaterials} from './kunta-dojo.mjs';
import {kuntaGrowth} from './kunta-combat.mjs';
import {yardDay} from './home-growth.mjs';

// New Year activity replay: official clues identify the two kinds of fight,
// the level gate and the ranking gifts, not a scoring formula or prize table.
const dailyLimit=6;
const monday=day=>day-((day+3)%7+7)%7;
const levels=[
  [1,3,2,1],[3,12,4,2],[5,24,6,3],[10,50,8,5],[20,80,10,7],[30,100,12,10]
].map(([level,points,bands,orders])=>({id:'level:'+level,level,points,bands,orders}));
const fail=(code,message,status=409)=>{throw new ApiError(status,'FORTUNE_'+code,message);};
const ticketFor=(...fields)=>createHash('sha256').update(JSON.stringify(fields)).digest('hex').slice(0,32);
const rankPrize=(rank,period)=>({id:'week:'+period,rank,bands:12-2*rank,orders:7-rank});

export function createFortune({dreamCapsuleIncome=()=>0,activeTrial,walletProjection,purchaseBoxCrystalItem,trialPeriods,grant,db,one,all,run,read,write,now,transaction,actor,idle,event,getLiveActor,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS kunta_fortune_marks(
    account TEXT NOT NULL REFERENCES kunta_state(account) ON DELETE CASCADE,
    kind TEXT NOT NULL,source TEXT NOT NULL,day INTEGER NOT NULL,opponent TEXT,
    points INTEGER NOT NULL CHECK(points IN (1,2)),at INTEGER NOT NULL,
    PRIMARY KEY(account,kind,source),UNIQUE(account,day,opponent)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS fortune_day ON kunta_fortune_marks(account,day);
  CREATE TABLE IF NOT EXISTS kunta_fortune_envoy(
    account TEXT NOT NULL,kind TEXT NOT NULL,source TEXT NOT NULL,
    PRIMARY KEY(account,kind,source),
    FOREIGN KEY(account,kind,source) REFERENCES kunta_fortune_marks(account,kind,source) ON DELETE CASCADE
  ) STRICT;
  CREATE TABLE IF NOT EXISTS kunta_fortune_weeks(
    account TEXT NOT NULL REFERENCES kunta_state(account) ON DELETE CASCADE,
    period INTEGER NOT NULL,points INTEGER NOT NULL,updated INTEGER NOT NULL,
    PRIMARY KEY(account,period)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS fortune_order ON kunta_fortune_weeks(period,points DESC,updated,account);`);
  const count=(account,day)=>one('SELECT count(*) n FROM kunta_fortune_marks WHERE account=? AND day=?',account,day).n;
  // Called only by final combat settlement. A disconnected/abandoned result
  // cannot manufacture a mark; an accepted v2 duel supplies one for each side.
  function record(account,kind,source,outcome,time,opponent=null){
    const day=yardDay(time);
    if(kind==='spar'&&!one('SELECT 1 FROM friendships WHERE account_low=min(?,?) AND account_high=max(?,?)',
       account,opponent,account,opponent))return null;
    if(opponent&&one('SELECT 1 FROM kunta_fortune_marks WHERE account=? AND day=? AND opponent=?',account,day,opponent))
      return {points:0,reason:'repeat'};
    const total=count(account,day);
    if(total>=dailyLimit)return {points:0,reason:'full'};
    const points=outcome==='won'?2:1;
    run('INSERT INTO kunta_fortune_marks VALUES(?,?,?,?,?,?,?)',account,kind,source,day,opponent,points,time);
    credit(account,points,day,time);
    // Count an additional coin only for a newly scored battle. Test the
    // actual completion time, even if a later session finalizes a duel.
    const double=trialPeriods?.(account).some(p=>p.from<=time&&time<p.expiresAt);
    if(double)run('INSERT INTO kunta_fortune_envoy VALUES(?,?,?)',account,kind,source);
    return double?{points,capsules:2}:{points};
  }
  function credit(account,points,day,time){
    run(`INSERT INTO kunta_fortune_weeks VALUES(?,?,?,?) ON CONFLICT(account,period) DO UPDATE SET
      points=points+excluded.points,updated=excluded.updated`,account,monday(day),points,time);
  }
  // Bonus encounters don't consume a daily battle mark or trigger another roll.
  function yearBonus(account,time){
    credit(account,3,yardDay(time),time);
    return 3;
  }
  const visible=(a,b)=>one(`SELECT json_extract(profile,'$.name') name FROM users WHERE account=?
    AND NOT EXISTS (SELECT 1 FROM social_blocks WHERE actor=? AND target=?)
    AND NOT EXISTS (SELECT 1 FROM social_blocks WHERE actor=? AND target=?)`,b,a,b,b,a)?.name;
  function board(account,period){
    const top=all(`SELECT account,points FROM kunta_fortune_weeks WHERE period=?
      ORDER BY points DESC,updated,account LIMIT 5`,period);
    return top.map((r,i)=>{
      const name=visible(account,r.account);
      return name?{rank:i+1,mine:r.account===account,name,points:r.points}:{rank:i+1,hidden:true};
    });
  }
  function inspect(account,ctx){
    const profile=actor(account),{scene,server,visitOwner,visitTeamId}=profile;
    const session=ctx?.sessionId,live=session&&getLiveActor(account,{sessionId:session});
    if(!live||live.scene!==scene||live.server!==server||(live.owner||'')!==(visitOwner||'')||(live.teamId??null)!==(visitTeamId??null))
      fail('ROOM','等场景连接好，再打开运气榜吧。');
    const state=read(account),time=now(),day=yardDay(time),period=monday(day);
    const level=state?kuntaGrowth(state.totalXp).level:0;
    const total=one('SELECT coalesce(sum(points),0) points FROM kunta_fortune_weeks WHERE account=?',account).points;
    const weekly=one('SELECT points FROM kunta_fortune_weeks WHERE account=? AND period=?',account,period)?.points??0;
    const today=count(account,day),current=board(account,period),last=board(account,period-7);
    const claimed=new Set(all(`SELECT source_id id FROM kunta_events WHERE account=? AND source_kind='fortune-prize'
      AND (source_id LIKE 'level:%' OR source_id=?)`,account,'week:'+(period-7)).map(r=>r.id));
    const awards=levels.map(row=>({...row,claimed:claimed.has(row.id),eligible:level>=row.level&&total>=row.points}));
    const rank=last.find(row=>row.mine)?.rank;
    if(rank){
      const prize=rankPrize(rank,period-7);
      awards.push({...prize,eligible:true,claimed:claimed.has(prize.id)});
    }
    // All older marks keep their original one coin. Only a linked bonus
    // can add a second one, never a player's current trial or outfit.
    const {earned,extra}=one(`SELECT
      (SELECT count(*) FROM kunta_fortune_marks WHERE account=?) AS earned,
      (SELECT count(*) FROM kunta_fortune_envoy WHERE account=?) AS extra`,account,account);
    const {n:envoyToday}=one(`SELECT count(*) n FROM kunta_fortune_marks m
      JOIN kunta_fortune_envoy b USING(account,kind,source) WHERE m.account=? AND m.day=?`,account,day);
    const envoy=!!activeTrial(account,time);
    const boxCrystals=purchaseBoxCrystalItem?walletProjection(account):null;
    const crystals=crystalOffer(boxCrystals);
    // Flight coins may predate enrolment. Never turn them into battle
    // marks, daily credits, envoy bonuses, medals or fortune points.
    const dreamEarned=dreamCapsuleIncome(account);
    const coins={...capsules(state,earned+extra+dreamEarned,envoy),envoyToday,earnedToday:today+envoyToday,
      ...(dreamEarned&&{dreamEarned})};
    const festival=festivalBook(all("SELECT item_id FROM kunta_items WHERE account=? AND item_id LIKE 'festival:%'",account),coins.draws);
    const ticket=ticketFor('fortune:v4',account,session,server,scene,visitOwner,visitTeamId,day,state?.revision,total,today,awards,coins,crystals,festival.available);
    const fortune={account,scene,server,day,period,ticket,level,total,weekly,today,dailyLimit,current,last,awards,festival,capsules:coins,duoduo:duoduoPasses(state),crystals,nian:state?.nian?.tickets??0};
    return {profile,state,time,fortune,boxCrystals};
  }
  function getFortune(account,ctx){
    const {profile,fortune,boxCrystals}=inspect(account,ctx);
    return {profile,fortune,boxCrystals};
  }
  function fortuneAction(account,body,ctx){
    const {action,ticket,requestId,id}=body||{};
    const machine=validCapsule(action,id),souvenir=action==='souvenir'&&isFestival(id);
    const paid=machine&&id===crystalCapsule;
    if(Array.isArray(body)||Object.keys(body||{}).length!==(paid?9:4)||
       paid&&(!Number.isSafeInteger(body.expectedBalance)||body.expectedBalance<0||
         !Number.isSafeInteger(body.walletRevision)||body.walletRevision<0||body.confirmed!==true||body.currency!=='crystals'||body.price!==6||
         typeof requestId!=='string'||!/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(requestId))||
       typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||
       typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(requestId)||
       !machine&&!souvenir&&(action!=='claim'||typeof id!=='string'||!/^(?:level|week):-?\d{1,8}$/.test(id)))
      fail('FIELDS','请选择手册里的礼包。',400);
    return transaction(()=>{
      const {profile,state,time,fortune:v,boxCrystals}=inspect(account,ctx);
      const {server,scene}=v,fingerprint=JSON.stringify(['fortune',id,ticket,scene,server,
        ...(paid?[body.price,body.expectedBalance,body.walletRevision]:[])]);
      const prior=one('SELECT result,fingerprint FROM kunta_actions WHERE account=? AND request_id=?',account,requestId);
      if(prior){
        if(prior.fingerprint!==fingerprint)fail('CONFLICT','请核对之前的礼包收据。');
        return {profile,fortune:v,boxCrystals,receipt:JSON.parse(prior.result).receipt,replayed:true};
      }
      if(v.ticket!==ticket)fail('STALE','日期、身份、余额或战绩有变化，请刷新。');
      if(paid&&(v.crystals?.revision!==body.walletRevision||v.crystals.balance!==body.expectedBalance))
        fail('WALLET','盒晶余额已变化，请重新确认。');
      if(!state)fail('ENROLL','先去密道登记成为隐卫。');
      if(isDeploymentDraining?.())fail('PAUSE','服务器正在更新。',503);
      idle(account);
      const receipt={action,requestId,ticket,scene,server,id,day:v.day};
      if(souvenir){
        const item=v.festival.items.find(i=>i.itemId===id);
        if(item.owned)fail('CLAIMED','已经拥有这件新春法宝了。');
        if(!v.festival.available)fail('LOCKED','每次扭蛋可选一件新春法宝，六款各限一件。');
        receipt.name=item.name;
        if(!event(account,'fortune-souvenir',id,receipt,time))fail('CLAIMED','新春法宝已经领取过了。');
        grant(account,state,id,'fortune-souvenir:'+id);
      }else if(machine){
        useCapsule(state,time,v,receipt,purchaseBoxCrystalItem);
        if(!event(account,'fortune-capsule',ticket,receipt,time))fail('STALE','扭蛋记录已变化，请刷新。');
      }else{
        const prize=v.awards.find(p=>p.id===id);
        if(!prize?.eligible)fail('LOCKED','等级、运气点或上周名次还不符合条件。');
        if(prize.claimed)fail('CLAIMED','这个礼包已经领取过了。');
        const {bands,orders}=prize;
        Object.assign(receipt,{bands,orders});
        if(!event(account,'fortune-prize',id,receipt,time))fail('CLAIMED','这个礼包已经领过了。');
        awardDojoMaterials(state,time,{bands,orders});
      }
      if(!Number.isSafeInteger(++state.revision))fail('VERSION','隐卫档案需要核对。');
      write(account,state);
      run('INSERT INTO kunta_actions VALUES(?,?,?,?,?)',account,requestId,fingerprint,JSON.stringify({receipt}),time);
      return {...getFortune(account,ctx),receipt,replayed:false,kuntaUpdated:{revision:state.revision}};
    });
  }
  return {getFortune,fortuneAction,record,yearBonus};
}
