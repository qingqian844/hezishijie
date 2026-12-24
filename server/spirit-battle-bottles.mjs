import {growthBattle} from './spirit-growth-season.mjs';

// The July 2013 notices describe bottles increasing with opponent level.
// Local replay continues after that summer. Repeated hunts and practice
// outside the four documented encounters have no separate settlement.
const opens=Date.parse('2013-07-04T00:00:00+08:00');
const dayAt=t=>Math.floor((t+28800000)/86400000);
const valid=n=>Number.isSafeInteger(n)&&n>0;
const amountFor=(level,opponent)=>Math.max(1,2+opponent-level);
export function markBottleStart(f){
 const battle=growthBattle(f);
 if(battle&&f.startedAt>=opens)f.bottleStart={version:1,battle,level:f.player.level,opponent:f.enemy.level};
}

export function createBattleBottles({db,mark}){
 db.exec(`CREATE TABLE IF NOT EXISTS spirit_bottle_fights(
  fight_id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  day INTEGER NOT NULL,at INTEGER NOT NULL,
  battle TEXT NOT NULL CHECK(battle IN ('course','mirror','mino','friendship')),
  level INTEGER NOT NULL CHECK(level>0),opponent INTEGER NOT NULL CHECK(opponent>0),
  amount INTEGER NOT NULL CHECK(amount>0)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS spirit_bottle_days ON spirit_bottle_fights(day,account,at);`);
 const save=db.prepare('INSERT INTO spirit_bottle_fights VALUES(?,?,?,?,?,?,?,?)');
 const previous=db.prepare(`SELECT fight_id AS fightId,battle,level,opponent,amount,at
  FROM spirit_bottle_fights WHERE day=? AND account=? ORDER BY at DESC,rowid DESC LIMIT 1`);
 const totals=db.prepare(`SELECT battle,count(*) AS wins,sum(amount) AS amount
   FROM spirit_bottle_fights WHERE day=? AND account=? GROUP BY battle`);
 function duel(account,f){
  const start=f.bottleStart;
  if(!start||start.version!==1||f.startedAt<opens||f.endedAt<f.startedAt||f.status!=='won'||!f.reward||f.bottles||
     f.reward.repeat&&!f.reward.sports||growthBattle(f)!==start.battle||
     !valid(start.level)||!valid(start.opponent)||f.enemy.level!==start.opponent||
     !f.party&&f.player.level!==start.level)return;
  const {battle,level,opponent}=start,amount=amountFor(level,opponent),at=f.endedAt;
  const {fightId}=f,source='spirit:'+fightId;
  const result=mark(account,'bottles',source,at,amount);
  save.run(fightId,account,result.day,at,battle,level,opponent,amount);
  f.bottles={...start,at,source,...result};
 }
 function duelRecord(account,time){
  const day=dayAt(time),tally={};
  for(const r of totals.all(day,account))tally[r.battle]={wins:r.wins,amount:r.amount};
  return {day,version:1,tally,last:previous.get(day,account)??null};
 }
 return {duel,duelRecord};
}
