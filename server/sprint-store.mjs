import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createSprintPrizes} from './sprint-prizes.mjs';
import {createSprintTrio} from './sprint-trio.mjs';

// 第三届报道只留下“个人限时连续六关”。站点、门槛、限时和周记分均为本地安排。
// 接受的事件只从小游戏原有的同服同场开局和结算事务进入，不设打卡、传分或补签接口。
const legs=['digTreasure','catchbaozi','tetris','jiaozi','rainmaking','zuma'];
const threshold=[100,1,1,1,1,1];
const duration=30*60000,week=7*86400000,monday=88*3600000;
const season=t=>Math.floor((t-monday)/week)*week+monday;
const fail=(code,msg,status=409)=>{throw new ApiError(status,'SPRINT_'+code,msg);};
const ticketOf=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,32);
const state=(row,time)=>!row?.began?'idle':row.finished?'done':time>=row.began+duration?'expired':'running';

export function createSprintStore({db,transaction,now,requireProfile,getLiveActor,getPresence,persist,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS sprint_cards(
    account TEXT PRIMARY KEY NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    server INTEGER NOT NULL, began INTEGER, finished INTEGER, splits TEXT NOT NULL,
    round TEXT, receipt TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS sprint_bests(
    period INTEGER NOT NULL,server INTEGER NOT NULL,
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    elapsed INTEGER NOT NULL CHECK(elapsed>0), finished INTEGER NOT NULL,
    PRIMARY KEY(period,server,account)
  ) STRICT;`);
  const card=db.prepare('SELECT * FROM sprint_cards WHERE account=?');
  const best=db.prepare('SELECT elapsed FROM sprint_bests WHERE period=? AND server=? AND account=?');
  const set=db.prepare(`INSERT INTO sprint_cards(account,server,began,finished,splits,round,receipt)
    VALUES(?,?,?,NULL,'[]',NULL,?) ON CONFLICT(account) DO UPDATE SET server=excluded.server,
    began=excluded.began,finished=NULL,splits='[]',round=NULL,receipt=excluded.receipt`);
  const stamp=db.prepare('UPDATE sprint_cards SET round=? WHERE account=?');
  const advance=db.prepare('UPDATE sprint_cards SET round=NULL,splits=?,finished=? WHERE account=?');
  const record=db.prepare(`INSERT INTO sprint_bests(period,server,account,elapsed,finished)
    VALUES(?,?,?,?,?) ON CONFLICT(period,server,account) DO UPDATE SET elapsed=excluded.elapsed,
    finished=excluded.finished WHERE excluded.elapsed<sprint_bests.elapsed`);

  const trio=createSprintTrio({db,transaction,now,getPresence,getSprint,isDeploymentDraining,legs,threshold,duration,season,ticketOf});
  function attend(account,ctx){
    const profile=requireProfile(account),{scene,server}=profile,sessionId=ctx?.sessionId;
    const live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||live.scene!==scene||live.server!==server||live.owner||live.teamId||profile.visitTeamId||profile.visitOwner)
      fail('ROOM','请回到公共场景，等位置同步再打开任务书。');
    return profile;
  }
  function getSprint(account,ctx){
    const profile=attend(account,ctx),{scene,server}=profile,sessionId=ctx.sessionId;
    const row=card.get(account),time=now(),status=state(row,time),receipt=row&&JSON.parse(row.receipt);
    const splits=row?JSON.parse(row.splits):[];
    const team=trio.view(profile,ctx,time);
    const ticket=ticketOf(['solo',account,server,scene,sessionId,status,splits.length,receipt?.requestId,team.ticket]);
    return {profile,sprint:{account,server,scene,ticket,time,status,splits,trio:team,channel:row?.server??server,
      started:row?.began??null,limit:duration,best:best.get(season(time),server,account)?.elapsed??null}};
  }
  function sprintAction(account,body,ctx){
    const {action,ticket,requestId}=body||{};
    const team=trio.commands.includes(action);
    if(!team&&!['start','abandon'].includes(action)||Array.isArray(body)||!team&&Object.keys(body).length!==3||
      typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||
      typeof requestId!=='string'||!/^[-a-zA-Z0-9_]{12,80}$/.test(requestId))
      fail('FIELDS','请从任务书重新确认。',400);
    if(team)return trio.act(account,body,ctx);
    return transaction(()=>{
      const before=getSprint(account,ctx),v=before.sprint,row=card.get(account),last=row&&JSON.parse(row.receipt);
      if(last?.requestId===requestId){
        if(last.action!==action||last.ticket!==ticket||last.server!==v.server||last.scene!==v.scene)
          fail('CONFLICT','请重新核对刚才的出发记录。');
        return {...before,receipt:last,replayed:true};
      }
      if(isDeploymentDraining())fail('DRAIN','请稍后重开任务书。',503);
      if(trio.active(v.trio.status))fail('BUSY','请先结束三人赛或离队。');
      if(v.ticket!==ticket||(action==='abandon'?v.status!=='running'||v.server!==v.channel:v.status==='running'))
        fail('STALE','进度或场景发生变化，请刷新任务书。');
      const receipt={action,ticket,requestId,server:v.server,scene:v.scene};
      set.run(account,v.server,action==='start'?v.time:null,JSON.stringify(receipt));
      return {...getSprint(account,ctx),receipt,replayed:false};
    });
  }
  function mark(p,game,round){
    if(!legs.includes(game))return;
    trio.mark(p,game,round);
    const row=card.get(p.account);
    if(row?.server===p.server&&state(row,now())==='running'&&legs[JSON.parse(row.splits).length]===game)
      stamp.run(round,p.account);
  }
  function settle(p,game,round,score,time){
    if(!legs.includes(game))return;
    trio.settle(p,game,round,score,time);
    const row=card.get(p.account);
    if(row?.server!==p.server||row.round!==round||state(row,time)!=='running')return;
    const splits=JSON.parse(row.splits),i=splits.length,elapsed=time-row.began;
    if(legs[i]!==game||score<threshold[i]||elapsed<=(splits.at(-1)??0))return;
    splits.push(elapsed);
    const won=splits.length===legs.length;
    advance.run(JSON.stringify(splits),won?time:null,p.account);
    if(won)record.run(season(time),p.server,p.account,elapsed,time);
  }
  const awards=createSprintPrizes({db,transaction,now,attend,persist,isDeploymentDraining,season,week,ticketOf});
  return {getSprint,sprintAction,mark,settle,awards};
}
