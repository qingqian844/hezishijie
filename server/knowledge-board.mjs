import {ApiError} from './auth.mjs';

// app_205 / cowKnowMain_wolf. The two columns below are a local reading of
// the quiz. Do not assign old personal tickets to a guessed game server.
export function createKnowledgeBoard({db,requireProfile,getLiveActor}){
  db.exec(`CREATE INDEX IF NOT EXISTS knowledge_board_hits
    ON knowledge_attempts(round_id,account,answered_at,id)
    WHERE status='correct' AND round_id IS NOT NULL`);
  const hits=`FROM knowledge_rounds r JOIN knowledge_attempts a ON a.round_id=r.id
      WHERE r.server=? AND a.status='correct' AND a.round_id IS NOT NULL
        AND a.answered_at>=r.started_at AND a.answered_at<r.expires_at`;
  // 第 45 期盒报：合力答对一万题。只给出两个数字，不是第二份可见玩家名单。
  const lights=db.prepare(`SELECT count(*) AS total,count(*) FILTER(WHERE a.account=?) AS mine ${hits}`);
  const ranking=db.prepare(`WITH hits AS (
      SELECT a.account,a.answered_at,a.id=r.winner_attempt_id AS first
      ${hits}
        AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.actor=? AND b.target=a.account)
        AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE b.target=? AND b.actor=a.account)
    ), totals AS (
      SELECT account,'correct' AS kind,count(*) AS score,max(answered_at) AS reached FROM hits GROUP BY account
      UNION ALL
      SELECT account,'first',count(*),max(answered_at) FROM hits WHERE first=1 GROUP BY account
    ), ranked AS (
      SELECT account,kind,score,account=? AS mine,
        row_number() OVER (PARTITION BY kind ORDER BY score DESC,reached,account) AS place
      FROM totals
    )
    SELECT kind,place,mine,score,json_extract(u.profile,'$.name') AS name
    FROM ranked t JOIN users u ON u.account=t.account
    WHERE place<=10 OR mine=1 ORDER BY kind,place`);
  function reader(account,sessionId,title){
    const p=requireProfile(account),live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||live.scene!==p.scene||live.server!==p.server)
      throw new ApiError(409,'KNOWLEDGE_ROOM','等场景连上服务器后，再查看'+title+'吧。');
    return p;
  }
  function getKnowledgeMoon(account,{sessionId}={}){
    const {server,scene}=reader(account,sessionId,'万题寻兔');
    return {account,server,scene,goal:10000,...lights.get(account,server)};
  }
  function getKnowledgeBoard(account,{sessionId}={}){
    const p=reader(account,sessionId,'牛盒榜');
    const sheet=()=>({rows:[],best:null}),sheets={correct:sheet(),first:sheet()};
    for(const {kind,place,mine,score,name} of ranking.all(p.server,account,account,account)){
      const tab=sheets[kind];
      if(place<=10)tab.rows.push({place,name,score,mine:!!mine});
      if(mine)tab.best={score,place};
    }
    return {account,server:p.server,scene:p.scene,...sheets};
  }
  return {getKnowledgeBoard,getKnowledgeMoon};
}
