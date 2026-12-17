// 旧配置 game_805 和 app_309 只指定玩法与榜名。每日同服榜是本地规则。
// 每人最多一桌，重进可续牌；换题不延时。只为确实列入牌面的四张牌结算。
import {randomUUID} from 'node:crypto';
import {hashToken,ApiError} from './auth.mjs';
import {REWARD_RULES} from './catalog.mjs';
import {deal,evaluate,points,limit} from '../public/legacy/canvas/24point/rules.mjs';

const gameId='24point',minimum=REWARD_RULES[gameId].minDurationMs;
const dayOf=ms=>Math.floor((ms+28800000)/86400000);
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{12,80}$/.test(v);
function fail(code,msg,status=409){throw new ApiError(status,'POINT24_'+code,msg);}

export function createPoint24Store({db,one,run,now,transaction,requireProfile,getLiveActor,persist,
  markMissionGame,settleReward,cleanup}){
  db.exec(`CREATE TABLE IF NOT EXISTS point24_desks(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    server INTEGER NOT NULL, state TEXT NOT NULL CHECK(json_valid(state)),
    request_id TEXT, request_data TEXT, receipt TEXT
  ) STRICT;
  CREATE TABLE IF NOT EXISTS point24_totals(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    server INTEGER NOT NULL, day INTEGER NOT NULL, points INTEGER NOT NULL,
    solved INTEGER NOT NULL, updated INTEGER NOT NULL, best INTEGER NOT NULL,
    PRIMARY KEY(account,server)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS point24_rank ON point24_totals(server,day,points DESC,updated,account);`);
  const ranking=db.prepare(`SELECT s.account,json_extract(u.profile,'$.name') AS name,s.points,s.solved
    FROM point24_totals s JOIN users u ON u.account=s.account
    WHERE s.server=? AND s.day=?
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.actor=? AND b.target=s.account)
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.target=? AND b.actor=s.account)
    ORDER BY s.points DESC,s.updated,s.account LIMIT 10`);
  function current(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!=='coffee'||live.scene!==p.scene||live.server!==p.server)
      fail('ROOM','请回到咖啡馆，等连上本服再玩。');
    return p;
  }
  function entry(p){
    return one('SELECT * FROM point24_desks WHERE account=? AND server=?',p.account,p.server);
  }
  function stats(p,time){
    const row=one('SELECT * FROM point24_totals WHERE account=? AND server=?',p.account,p.server);
    return row?.day===dayOf(time)?row:{points:0,solved:0,best:row?.best||0};
  }
  function view(p,time,extra={}){
    const {account,server}=p,record=entry(p),total=stats(p,time);
    const state=record?JSON.parse(record.state):{score:0,solved:0};
    const open=state.round&&time<state.round.endsAt;
    const rows=ranking.all(server,dayOf(time),account,account).map(r=>({
      name:r.name,points:r.points,solved:r.solved,mine:r.account===account
    }));
    return {profile:p,desk:{score:state.score,solved:state.solved,round:open?state.round:null,
      today:total.points,best:total.best,now:time,rows},...extra};
  }
  function cancelPoint24(account){
    run('DELETE FROM point24_desks WHERE account=?',account);
    run("DELETE FROM reward_tickets WHERE account=? AND game_id=? AND claimed_at IS NULL",account,gameId);
  }
  function next(p,state,time,previous){
    const {account}=p,ticket=hashToken(randomUUID());
    state.ticket=ticket;
    state.round={id:randomUUID(),cards:deal(previous),startsAt:time,endsAt:time+limit,canAnswerAt:time+minimum};
    run('INSERT INTO reward_tickets(token_hash,account,game_id,started_at,expires_at) VALUES(?,?,?,?,?)',
      ticket,account,gameId,time,time+limit);
    markMissionGame(p,gameId,ticket);
  }
  function point24Action(account,body,ctx){
    const {action,requestId,round,tokens}=body||{};
    if(!id(requestId)||!['deal','swap','answer','finish'].includes(action)||
       action!=='deal'&&!id(round)||action==='answer'&&(!Array.isArray(tokens)||tokens.length>31)||
       Object.keys(body).length!==(action==='deal'?2:action==='answer'?4:3))
      fail('INPUT','请用牌桌上的按钮。',400);
    const data=JSON.stringify([action,round,tokens]);
    return transaction(()=>{
      const p=current(account,ctx),time=now(),record=entry(p);
      if(record?.request_id===requestId){
        if(record.request_data!==data)fail('CONFLICT','这次的请求和上一张收据不一致。');
        return view(p,time,{receipt:JSON.parse(record.receipt),replayed:true});
      }
      const state=record?JSON.parse(record.state):{score:0,solved:0};
      const hand=state.round,open=hand&&time<hand.endsAt;
      const receipt={action,requestId};
      if(action==='deal'){
        if(open)fail('ACTIVE','这道题还可以继续，请刷新牌桌。');
        cleanup();
        cancelPoint24(account);
        state.score=state.solved=0;
        next(p,state,time,hand?.cards);
      }else if(!open||round!==hand.id){
        fail('STALE','题目已过时或已换牌，请刷新牌桌。');
      }else if(action==='finish'){
        cancelPoint24(account);
        state.ticket=state.round=null;
      }else if(action==='swap'){
        state.round={...hand,id:randomUUID(),cards:deal(hand.cards)};
      }else{
        const answer=evaluate(hand.cards,tokens);
        if(answer===null)fail('FORMULA','请按规则用完四张牌。',400);
        if(answer!==24)fail('ANSWER','还没得到 24，换个算法试试！',400);
        const ticket=one('SELECT * FROM reward_tickets WHERE token_hash=? AND account=? AND game_id=?',
          state.ticket,account,gameId);
        if(!ticket||ticket.claimed_at!==null||ticket.expires_at<=time)
          fail('STALE','这题已结算或超时，请刷新牌桌。');
        const result=settleReward(p,ticket,1,time);
        const earned=points(time-ticket.started_at),total=stats(p,time);
        state.score+=earned;state.solved++;
        run(`INSERT OR REPLACE INTO point24_totals(account,server,day,points,solved,updated,best)
          VALUES(?,?,?,?,?,?,?)`,account,p.server,dayOf(time),total.points+earned,total.solved+1,time,Math.max(total.best,state.score));
        Object.assign(receipt,{points:earned,coins:result.reward.coins,taskAdvanced:!!result.taskAdvanced});
        next(p,state,time,hand.cards);
        persist(p);
      }
      run('INSERT OR REPLACE INTO point24_desks(account,server,state,request_id,request_data,receipt) VALUES(?,?,?,?,?,?)',
        account,p.server,JSON.stringify(state),requestId,data,JSON.stringify(receipt));
      return view(p,time,{receipt,replayed:false});
    });
  }
  return {cancelPoint24,getPoint24:(account,ctx)=>view(current(account,ctx),now()),point24Action};
}
