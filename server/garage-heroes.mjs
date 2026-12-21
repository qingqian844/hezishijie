// The item catalogue mentions 英雄会, participants and a top-ten prize, not
// the original scoring protocol. This opt-in time trial uses the local rally.
import {ApiError} from './auth.mjs';
import {GARAGE_RALLY} from './garage-catalog.mjs';

const weekMs=7*86400000,monday=Date.UTC(1970,0,4,16);
export const heroWeek=time=>monday+Math.floor((time-monday)/weekMs)*weekMs;
const stale=()=>{throw new ApiError(409,'GARAGE_HERO_CHANGED','赛周或分服已变化，请重新打开英雄会。');};
export function createGarageHeroes({db,blocked=()=>false}){
  db.exec(`CREATE TABLE IF NOT EXISTS garage_hero_best(
    server INTEGER NOT NULL,week INTEGER NOT NULL,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    ms INTEGER NOT NULL CHECK(ms>0),boosts INTEGER NOT NULL CHECK(boosts BETWEEN 0 AND 3),
    reached INTEGER NOT NULL,PRIMARY KEY(server,week,account)) STRICT;
    CREATE INDEX IF NOT EXISTS garage_hero_time ON garage_hero_best(server,week,ms,reached,account);`);
  const save=db.prepare(`INSERT INTO garage_hero_best(server,week,account,ms,boosts,reached) VALUES(?,?,?,?,?,?)
    ON CONFLICT(server,week,account) DO UPDATE SET ms=excluded.ms,boosts=excluded.boosts,reached=excluded.reached
    WHERE excluded.ms < garage_hero_best.ms`);
  const top=db.prepare(`SELECT h.account,json_extract(u.profile,'$.name') AS name,h.ms,h.boosts
    FROM garage_hero_best h JOIN users u USING(account)
    WHERE h.server=? AND h.week=? ORDER BY h.ms,h.reached,h.account LIMIT 10`);
  const own=db.prepare(`SELECT mine.ms,mine.boosts,1+(SELECT count(*) FROM garage_hero_best b
    WHERE b.server=mine.server AND b.week=mine.week AND
      (b.ms,b.reached,b.account)<(mine.ms,mine.reached,mine.account)) AS rank
    FROM garage_hero_best mine WHERE mine.server=? AND mine.week=? AND mine.account=?`);
  function register(profile,body,time){
    if(!Object.hasOwn(body,'heroWeek')&&!Object.hasOwn(body,'heroServer'))return null;
    if(!Number.isSafeInteger(body.heroWeek)||!Number.isSafeInteger(body.heroServer))
      throw new ApiError(400,'GARAGE_HERO_FIELDS','请从本周英雄会报名。');
    if(body.heroServer!==profile.server||body.heroWeek!==heroWeek(time))stale();
    return {server:profile.server,week:body.heroWeek};
  }
  function record(profile,race){
    if(!race.hero||race.mode!=='rally'||race.status!=='finished'||race.rulesVersion!==GARAGE_RALLY.id)return;
    const {server,week}=race.hero;
    // A late return must still settle the ordinary race and mission. Never
    // reopen a closed ranking, nor transfer an entry to a different server.
    if(server!==profile.server||heroWeek(race.startedAt)!==week||heroWeek(race.endedAt)!==week){
      race.hero.status='closed';return;
    }
    const driver=race.racers.find(c=>c.player);
    const result=save.run(server,week,profile.account,driver.durationMs,race.boosts.length,race.endedAt);
    race.hero.status=result.changes?'best':'kept';
    race.hero.ms=driver.durationMs;
  }
  function standings({server,account},week){
    const rows=top.all(server,week).map(({account:id,name,ms,boosts},index)=>{
      const rank=index+1;
      // Do not promote an eleventh place into the prize slots when a name is hidden.
      if(id!==account&&blocked(account,id))return {rank,hidden:true};
      return {rank,name,ms,boosts,mine:id===account};
    });
    return {week,rows,personal:own.get(server,week,account)??null};
  }
  function read(profile,time){
    const week=heroWeek(time);
    return {server:profile.server,serverTime:time,endsAt:week+weekMs,
      current:standings(profile,week),previous:standings(profile,week-weekMs)};
  }
  return {register,record,read};
}
