// 7k7k 519308 gives both prize cutoffs. XML 10260 and 10261 identify
// the two three-month hats. Weekly opt-in heats and timing are local.
import {equipmentUntil} from './equipment-expiry.mjs';
import {ApiError} from './auth.mjs';
import {GARAGE_RALLY} from './garage-catalog.mjs';

const weekMs=7*86400000,monday=Date.UTC(1970,0,4,16);
export const heroWeek=time=>monday+Math.floor((time-monday)/weekMs)*weekMs;
const stale=()=>{throw new ApiError(409,'GARAGE_HERO_CHANGED','赛周或分服已变化，请重新打开英雄会。');};
export const racingHats=Object.freeze([
  Object.freeze({id:'10260',name:'赛车帽',top:100}),
  Object.freeze({id:'10261',name:'金牌赛车帽',top:10})
]);
// Weekly time trials and the 2012 friend meet award the same equipment.
// Check ownership, reservations and inventory at the instant of either grant.
export function putRacingHat({account,inventory:{caps:bag}},{id,name},time,reserved){
  if(reserved(account,id))throw new ApiError(409,'GARAGE_HERO_RESERVED','请先从跳蚤市场取回同款盒帽。');
  const rows=bag.filter(r=>String(r[0])===id),row=rows[0];
  if(rows.length>1||row&&(row[4]!=='garage-hero-v1'||!Number.isSafeInteger(row[3])))
    throw new ApiError(409,'GARAGE_HERO_OWNED','已拥有同款盒帽，保留现有装备。');
  if(!row&&bag.length>=10000)throw new ApiError(409,'GARAGE_HERO_FULL','请先给赛车帽留出一个背包空位。');
  const expires=equipmentUntil(time,3);
  // A new award refreshes the end date; it never stacks another quarter
  // onto an existing expiry and never moves the player's outfit.
  if(row)row[3]=Math.max(row[3],expires);
  else bag.push([id,name,0,expires,'garage-hero-v1']);
  return row?.[3]??expires;
}
export function createGarageHeroes({db,blocked=()=>false,reserved=()=>false,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS garage_hero_best(
    server INTEGER NOT NULL,week INTEGER NOT NULL,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    ms INTEGER NOT NULL CHECK(ms>0),boosts INTEGER NOT NULL CHECK(boosts BETWEEN 0 AND 3),
    reached INTEGER NOT NULL,PRIMARY KEY(server,week,account)) STRICT;
    CREATE INDEX IF NOT EXISTS garage_hero_time ON garage_hero_best(server,week,ms,reached,account);`);
  // One claim per account, season and design even when a player races in
  // several servers. Keep the winning server for the original receipt.
  db.exec(`CREATE TABLE IF NOT EXISTS garage_hero_hats(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    week INTEGER NOT NULL,hat TEXT NOT NULL,server INTEGER NOT NULL,position INTEGER NOT NULL,
    claimed INTEGER NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(account,week,hat)) STRICT;`);
  const paid=db.prepare('SELECT server,position,expires FROM garage_hero_hats WHERE account=? AND week=? AND hat=?');
  const grant=db.prepare('INSERT INTO garage_hero_hats VALUES(?,?,?,?,?,?,?)');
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
  function prizes(profile,previous){
    const {account,inventory}=profile;
    return racingHats.map(({name,id,top})=>{
      const row=inventory.caps.find(r=>String(r[0])===id),receipt=paid.get(account,previous.week,id);
      const permanent=row&&row[4]!=='garage-hero-v1';
      const status=permanent?'owned':receipt?'claimed':
        !previous.personal||previous.personal.rank>top?'locked':
        reserved(account,id)?'reserved':row?'renew':'ready';
      return {name,id,top,status,expires:row&&!permanent?row[3]:null,inBag:!!row};
    });
  }
  function claim(profile,body,time){
    const {account,server}=profile,week=heroWeek(time)-weekMs;
    const item=racingHats.find(c=>c.id===body.hat);
    if(!item||!Number.isSafeInteger(body.heroServer)||!Number.isSafeInteger(body.heroWeek))
      throw new ApiError(400,'GARAGE_HERO_FIELDS','请在上周榜选择赛车帽。');
    if(body.heroServer!==server||body.heroWeek!==week)stale();
    const {name,id}=item;
    const previous=paid.get(account,week,id);
    if(previous){
      if(previous.server!==server)throw new ApiError(409,'GARAGE_HERO_CLAIMED','本周已在其他服领取过这顶帽子。');
      return {hat:{id,name,expires:previous.expires},replayed:true};
    }
    const best=own.get(server,week,account);
    if(!best||best.rank>item.top)
      throw new ApiError(409,'GARAGE_HERO_RANK',!best?'上周没有本服参赛成绩。':
        id==='10261'?'上周本服前十名才能领取。':'上周本服前一百名才能领取蓝色赛车帽。');
    if(isDeploymentDraining?.())throw new ApiError(503,'GARAGE_HERO_PAUSE','正在更新，请稍后再领。');
    const until=putRacingHat(profile,item,time,reserved);
    grant.run(account,week,id,server,best.rank,time,until);
    return {hat:{id,name,expires:until},replayed:false};
  }
  function read(profile,time){
    const week=heroWeek(time);
    const previous=standings(profile,week-weekMs);
    return {server:profile.server,serverTime:time,endsAt:week+weekMs,
      current:standings(profile,week),previous,prizes:prizes(profile,previous)};
  }
  return {register,record,read,claim};
}
