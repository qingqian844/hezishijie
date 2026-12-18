import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';
import {turns,validTicket,replay} from '../public/legacy/canvas/tiger-cat/course.mjs';

const fail=(code,message,status=409)=>{throw new ApiError(status,'CAT_'+code,message);};
const key=(...data)=>createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0,32);
export function createTigerCatStore({db,one,run,requireProfile,getLiveActor,transaction,now}){
  // Only one score sheet per player. Replaying yesterday's route cannot
  // update the new day's ranking, even if this player hasn't raced today.
  db.exec(`CREATE TABLE IF NOT EXISTS tiger_cat(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    day INTEGER NOT NULL,attempts INTEGER NOT NULL,best INTEGER NOT NULL,stamp INTEGER NOT NULL,
    last TEXT NOT NULL CHECK(json_valid(last))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS cat_top ON tiger_cat(day,best DESC,stamp,account);`);
  const board=db.prepare(`SELECT account=? AS mine,best,json_extract(profile,'$.name') AS name
    FROM tiger_cat JOIN users USING(account) WHERE day=?
      AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE actor=? AND target=tiger_cat.account)
      AND NOT EXISTS(SELECT 1 FROM social_blocks WHERE target=? AND actor=tiger_cat.account)
    ORDER BY best DESC,stamp,account LIMIT 5`);
  function current(account,ctx){
    const profile=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    const {server,scene}=profile;
    if(!live||live.server!==server||scene!=='gamehall'||scene!==live.scene)fail('ROOM','请在游戏大棚等候场景连接。');
    const time=now(),day=yardDay(time),prev=one('SELECT * FROM tiger_cat WHERE account=? AND day=?',account,day);
    const {best=0,stamp=0,attempts=0}=prev||{};
    const ticket=key('cat',account,server,day,attempts);
    return {profile,time,stamp,last:prev&&JSON.parse(prev.last),race:{account,scene,server,day,attempts,best,ticket}};
  }
  function view({profile,race}){
    const {account,day}=race,top=board.all(account,day,account,account).map(r=>({...r,mine:!!r.mine}));
    return {profile,race:{...race,top}};
  }
  function tigerCatAction(account,input,ctx){
    const {action,requestId,moves,ticket}=input||{};
    if(action!=='finish'||Array.isArray(input)||Object.keys(input).length!==4||!validTicket(ticket)||
      typeof requestId!=='string'||!/^[-_A-Za-z0-9]{12,80}$/.test(requestId)||!Array.isArray(moves)||moves.length!==turns)
      fail('FIELDS','请在跑道上完成这一局。',400);
    return transaction(()=>{
      const s=current(account,ctx),{race,last,time}=s,{server,day,best,attempts}=race;
      if(last?.requestId===requestId){
        if(last.ticket!==ticket||last.server!==server||JSON.stringify(last.moves)!==JSON.stringify(moves))fail('CONFLICT','记录不符，请刷新。');
        return {...view(s),receipt:last,replayed:true};
      }
      if(ticket!==race.ticket)fail('STALE','赛道已变，请从起点再出发。');
      const result=replay(day,moves);
      if(!result?.done)fail('MOVES','请按精力选择步法，完整跑完比赛。',400);
      const record=result.scores[0]>best;
      const receipt={action,requestId,moves,ticket,server,day,changed:false,record,scores:result.scores,place:result.place};
      run(`INSERT INTO tiger_cat(account,day,attempts,best,stamp,last) VALUES(?,?,?,?,?,?)
        ON CONFLICT(account) DO UPDATE SET day=excluded.day,attempts=excluded.attempts,
        best=excluded.best,stamp=excluded.stamp,last=excluded.last`,
        account,day,attempts+1,Math.max(result.scores[0],best),record?time:s.stamp,JSON.stringify(receipt));
      race.best=Math.max(result.scores[0],best);race.attempts++;
      race.ticket=key('cat',account,server,day,race.attempts);
      return {...view(s),receipt,replayed:false};
    });
  }
  return {getTigerCat:(account,ctx)=>view(current(account,ctx)),tigerCatAction};
}
