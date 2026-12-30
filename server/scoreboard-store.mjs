import {ApiError} from './auth.mjs';

// 旧推推公布了六款游戏有单项排名。食神饺子会原来只有一张本机榜。
// 本服个人最佳、同分先到、前十与个人名次是本地规则，不移植旧分数或额外发奖。
const rooms={
  catchbaozi:'baozipu', digTreasure:'snowMount', mailhelper:'mail', zuma:'pyramid',
  antguard:'termitarium', supperzzle:'coffee2', jiaozi:'nongshe'
};

// 俄罗斯方块和人工降雨仅使用同场开局和结算校验，不加入七项排行榜。
const venues={...rooms,tetris:'gamehall',rainmaking:'7'};
export function createScoreboardStore({db,requireProfile,getLiveActor,flags,sprint,dragon,recordScores}){
  db.exec(`CREATE TABLE IF NOT EXISTS score_starts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    game TEXT NOT NULL, round TEXT NOT NULL, server INTEGER NOT NULL,
    session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
    PRIMARY KEY(account,game)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS score_session ON score_starts(session_hash);
  CREATE TABLE IF NOT EXISTS score_bests(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    server INTEGER NOT NULL, game TEXT NOT NULL, score INTEGER NOT NULL CHECK(score>0),
    ranked_at INTEGER NOT NULL, PRIMARY KEY(account,server,game)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS best_scores ON score_bests(server,game,score DESC,ranked_at,account);`);
  const forget=db.prepare('DELETE FROM score_starts WHERE account=?');
  const begin=db.prepare(`INSERT INTO score_starts(account,game,round,server,session_hash)
    VALUES(?,?,?,?,?) ON CONFLICT(account,game) DO UPDATE SET round=excluded.round,
    server=excluded.server,session_hash=excluded.session_hash`);
  const consume=db.prepare(`DELETE FROM score_starts WHERE account=? AND game=? AND round=?
    RETURNING server,session_hash`);
  const record=db.prepare(`INSERT INTO score_bests(account,server,game,score,ranked_at)
    VALUES(?,?,?,?,?) ON CONFLICT(account,server,game) DO UPDATE SET score=excluded.score,
    ranked_at=excluded.ranked_at WHERE excluded.score>score_bests.score`);
  // 先过滤双向屏蔽再排位，只有上榜者需要从资料中读取昵称。
  const ranking=db.prepare(`WITH ranked AS (
    SELECT s.game,s.account,s.score,s.account=? AS mine,
      row_number() OVER (PARTITION BY game ORDER BY score DESC,ranked_at,account) AS place
    FROM score_bests s WHERE s.server=?
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.actor=? AND b.target=s.account)
      AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.target=? AND b.actor=s.account)
  )
  SELECT game,score,mine,place,json_extract(u.profile,'$.name') AS name
    FROM ranked r JOIN users u ON u.account=r.account
    WHERE place<=10 OR mine=1 ORDER BY game,place`);
  function present(p,ctx){
    const live=ctx?.sessionId&&getLiveActor(p.account,{sessionId:ctx.sessionId});
    return live&&live.server===p.server&&live.scene===p.scene;
  }
  function eligible(p,game,ctx){
    return Object.hasOwn(venues,game)&&venues[game]===p.scene&&!p.visitTeamId&&
      (!p.visitOwner||p.visitOwner===p.account)&&present(p,ctx);
  }
  // 仅附在已有结算事务内。离开后返回、旧票据、旧会话、单机记录均不补登。
  // 未入榜不影响小游戏原有的结算、任务和物品。
  function mark(p,game,round,ctx,time){
    if(!eligible(p,game,ctx))return;
    begin.run(p.account,game,round,p.server,ctx.sessionId);
    flags?.mark(p.account,game,round);
    sprint?.mark(p,game,round);
    dragon?.mark(p,game,round,ctx,time);
    if(game==='zuma')recordScores?.mark(p,round,ctx);
  }
  function settle(p,game,round,score,time,ctx){
    if(!Object.hasOwn(venues,game))return;
    const start=consume.get(p.account,game,round);
    if(score>0&&start?.server===p.server&&start.session_hash===ctx?.sessionId&&eligible(p,game,ctx)){
      if(Object.hasOwn(rooms,game))record.run(p.account,p.server,game,score,time);
      flags?.settle(p.account,game,round);
      sprint?.settle(p,game,round,score,time);
      dragon?.settle(p,game,round,score,time,ctx);
      if(game==='zuma')recordScores?.settle(p,round,score,time,ctx);
    }else if(start){
      flags?.discard(p.account,game,round);
      dragon?.discard(p.account,game,round);
      if(game==='zuma')recordScores?.discard(p.account);
    }
  }
  function depart(p,saved){
    if(saved&&(p.server!==saved.server||p.scene!==saved.scene||p.visitTeamId||p.visitOwner&&p.visitOwner!==p.account)){
      recordScores?.discard(p.account);
      if(forget.run(p.account).changes){
        flags?.depart(p.account);
        dragon?.depart(p.account);
      }
    }
  }
  function get(account,ctx){
    const p=requireProfile(account);
    if(!present(p,ctx))throw new ApiError(409,'SCOREBOARD_ROOM','请等当前场景连上服务器，再刷新排行榜。');
    const games=Object.keys(rooms).map(id=>({id,rows:[],best:null}));
    for(const {game,score,mine,place,name} of ranking.all(account,p.server,account,account)){
      const item=games.find(g=>g.id===game);
      if(!item)continue;
      if(place<=10)item.rows.push({place,name,score,mine:!!mine});
      if(mine)item.best={score,place};
    }
    return {account,server:p.server,scene:p.scene,games};
  }
  return {get,mark,settle,depart};
}
