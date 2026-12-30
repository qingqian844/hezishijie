import {REWARD_RULES} from './catalog.mjs';

// 7k7k 582865 lists these six games with rankings, achievements and medals.
// One medal per game for a positive ranked result on any station is local.
export const minigameMedals=[
  ['catchbaozi','接包子'],['digTreasure','雪地挖宝'],['mailhelper','邮局小帮手'],
  ['zuma','赛特的魔球'],['antguard','灭蚁小勇士'],['supperzzle','快餐碰碰碰']
].map(([game,title])=>({id:'mini-'+game.toLowerCase(),name:title+'勋章',source:'minigame',game,
  rule:'本机成就 · '+title+'在任一站台取得一次有效正分。'}));

export function createMinigameProgress(db){
  const games=minigameMedals.map(m=>m.game);
  // Only scoreboard-store writes these records, after checking a matching
  // start and settlement. The permanent best survives ticket cleanup.
  const bests=db.prepare(`SELECT game,server,score FROM score_bests
    WHERE account=? AND game IN (${games.map(()=>'?').join(',')})
      AND server BETWEEN 1 AND 120 AND score BETWEEN 1 AND 9007199254740991
    ORDER BY game,score DESC,ranked_at,server`);
  return account=>{
    const result=new Map();
    for(const {game,server,score} of bests.iterate(account,...games)){
      // Antguard uses its own server simulation, not a reward ticket.
      if(!result.has(game)&&(game==='antguard'||score<=REWARD_RULES[game].maxScore))
        result.set(game,{server,score});
    }
    return result;
  };
}
