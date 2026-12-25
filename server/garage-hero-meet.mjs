import {racingHats,putRacingHat} from './garage-heroes.mjs';
import {ApiError} from './auth.mjs';
import {CONTEST,validPkEconomy} from './garage-pk-contest.mjs';
import {GARAGE_RULES} from './garage-catalog.mjs';

// 2012-08-23 bulletin, forum 399080 and 399082. Times are Beijing local.
// Repeat annually. The later May/July draws use a different calendar.
const dayMs=86400000,hour=3600000,zone=8*hour;
export function heroesSeason(time){
  if(!Number.isSafeInteger(time))return null;
  const year=new Date(time+zone).getUTCFullYear(),start=Date.UTC(year,7,23)-zone;
  const finish=start+14*dayMs,end=finish+7*dayMs;
  if(year<2012||time<start||time>=end)return null;
  const day=start+Math.floor((time-start)/dayMs)*dayMs;
  const opens=day+6*hour,closes=day+18*hour;
  const phase=time>=finish?'final':time<opens?'morning':time<closes?'race':'evening';
  return {year,start,finish,end,day,opens,closes,midnight:day+dayMs,phase};
}

export function heroFlowers(time,reward){
  const season=heroesSeason(time);
  if(season?.phase!=='race'||reward?.reputationId!=='60023'||!Number.isSafeInteger(reward.reputation)||
    reward.reputation<1||reward.reputation>3)return null;
  return {itemId:'60024',day:season.day,start:season.start,amount:reward.reputation};
}

export function eveningPrize(rank){
  if(!Number.isSafeInteger(rank)||rank<1)return null;
  // The rank curve is local. Energy strictly decreases for 1..100.
  const n=Math.max(0,101-rank);
  return {energy:20+n,wrenches:1+Math.ceil(n/20),garageXp:5+Math.ceil(n/10)};
}

const fail=(code,message,status=409)=>{throw new ApiError(status,'GARAGE_MEET_'+code,message);};
const positive=n=>Number.isSafeInteger(n)&&n>0;
// Forum 399080 specifies one prize per driver. Match that to the two
// cutoffs published on September 6. A weekly rally is a separate event.
export function meetHat(rank){
  if(!positive(rank)||rank>100)return null;
  return racingHats.find(item=>item.top===(rank<=10?10:100));
}
export function createHeroMeet({db,blocked=()=>false,reserved=()=>false,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS garage_evening_gifts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    day INTEGER NOT NULL,server INTEGER NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,day)) STRICT;
    CREATE TABLE IF NOT EXISTS garage_meet_hats(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      start INTEGER NOT NULL,server INTEGER NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
      PRIMARY KEY(account,start)) STRICT;`);
  const lookup=db.prepare('SELECT detail FROM garage_evening_gifts WHERE account=? AND day=?');
  const insert=db.prepare('INSERT INTO garage_evening_gifts VALUES(?,?,?,?)');
  const award=db.prepare('SELECT detail FROM garage_meet_hats WHERE account=? AND start=?');
  const storeHat=db.prepare('INSERT INTO garage_meet_hats VALUES(?,?,?,?)');
  let races,finishing;
  // PK tables are initialized after the garage. A race completed before this
  // feature has no flower receipt. Never infer an award from lifetime totals.
  function board({account,server},season,time){
    races??=db.prepare(`SELECT c.pk_id,c.account,c.completed_at,c.detail,s.challenger,s.recipient
      FROM garage_pk_completions c JOIN garage_pk_sessions s ON s.pk_id=c.pk_id
      WHERE s.server=? AND s.status='completed' AND c.completed_at>=?
        AND c.completed_at<? AND c.completed_at<=?
        AND json_extract(c.detail,'$.heroFlowers.start')=?
      ORDER BY c.completed_at,c.pk_id`);
    const today=new Map(),whole=new Map();
    function credit(table,id,amount,at){
      const result=table.get(id)??{id,races:0,points:0};
      result.points+=amount;result.reached=at;result.races++;table.set(id,result);
    }
    for(const row of races.iterate(server,season.start,season.finish,time,season.start)){
      const t=row.completed_at,r=JSON.parse(row.detail),f=r.heroFlowers,other=row.account===row.challenger?row.recipient:row.challenger;
      if(row.account!==row.challenger&&row.account!==row.recipient||r.account!==row.account||r.opponent!==other||
        r.pkId!==row.pk_id||r.completedAt!==t||r.sourceKind!=='friend-pk'||r.endReason!=='automatic-finish'||
        r.rulesVersion!==CONTEST.version||!['won','draw','lost'].includes(r.outcome)||
        !validPkEconomy(r.rulesVersion,r,row.challenger,r.outcome))continue;
      const verified=heroFlowers(t,r.reward);
      if(!verified||f.day!==verified.day||f.amount!==verified.amount||f.itemId!==verified.itemId)continue;
      if(f.day===season.day)credit(today,r.account,f.amount,t);
      credit(whole,r.account,f.amount,t);
    }
    function rank(scores){
      const sorted=[...scores.values()].sort((a,b)=>b.points-a.points||a.reached-b.reached||a.id.localeCompare(b.id));
      const rows=[];
      let personal={rank:null,points:0,races:0};
      for(const [index,{id,points,races}] of sorted.entries()){
        const mine=id===account,rank=index+1;
        if(mine)personal={rank,points,races};
        // Participation affects the ranking even if the player does not want
        // their name published. Never reuse consent from a different board.
        if(rank<=10)rows.push(!mine&&blocked(account,id)?{rank,hidden:true}:{rank,points,races,mine});
      }
      return {personal,rows};
    }
    return {daily:rank(today),overall:rank(whole)};
  }
  const previous=(id,day)=>{
    const row=lookup.get(id,day);return row?JSON.parse(row.detail):null;
  };
  function pending(server,season,all=false){
    finishing??=db.prepare(`SELECT 1 FROM garage_pk_sessions WHERE server=? AND status='active'
      AND json_extract(data,'$.rulesVersion')=? AND json_extract(data,'$.readyAt')>=?
      AND json_extract(data,'$.readyAt')<?
      AND ((json_extract(data,'$.readyAt')+28800000)%86400000) BETWEEN 21600000 AND 64799999 LIMIT 1`);
    return !!finishing.get(server,CONTEST.version,all?season.start:season.opens,all?season.finish:season.closes);
  }
  function paidHat(account,start){
    const row=award.get(account,start);
    return row?JSON.parse(row.detail):null;
  }
  function finale({account,server,inventory},season,score){
    const receipt=paidHat(account,season.start),item=meetHat(score.rank);
    if(receipt&&receipt.server!==server)return {status:'elsewhere'};
    if(!receipt&&pending(server,season,true))return {status:'settling'};
    if(!item)return {status:score.rank?'locked':'empty'};
    const row=inventory.caps.find(r=>String(r[0])===item.id);
    const permanent=row&&row[4]!=='garage-hero-v1';
    const status=receipt?'claimed':permanent?'owned':reserved(account,item.id)?'reserved':row?'renew':'ready';
    return {...item,status,inBag:!!row,expires:row&&!permanent?row[3]:null,receipt};
  }
  function read(profile,time){
    const season=heroesSeason(time);
    if(!season)return null;
    const {account,server}=profile,{daily,overall}=board(profile,season,time);
    const paid=previous(account,season.day);
    const status=season.phase==='final'?'closed':paid?paid.server===server?'claimed':'elsewhere':
      season.phase!=='evening'?'later':pending(server,season)?'settling':daily.personal.rank?'ready':'empty';
    return {...season,server,serverTime:time,viewer:account,daily,overall,status,
      ...(season.phase==='final'&&{finale:finale(profile,season,overall.personal)}),
      prize:eveningPrize(daily.personal.rank),receipt:paid?.server===server?paid:null,reconstructed:true};
  }
  function claim(profile,data,body,time){
    const {day,rankServer,rank,points,confirmed}=body,{account,server}=profile;
    if(!positive(day)||!positive(rankServer)||!positive(rank)||!positive(points)||confirmed!==true)
      fail('INPUT','请核对今天的名次和奖励。',400);
    if(server!==rankServer)fail('SERVER','请回到参赛站台。');
    const receipt=previous(account,day);
    if(receipt){
      if(receipt.server!==server||receipt.rank!==rank||receipt.points!==points)
        fail('TAKEN','今天的福利已经领过了。');
      return {evening:receipt,replayed:true};
    }
    if(isDeploymentDraining?.())fail('PAUSE','正在维护，请稍后再来。',503);
    const book=read(profile,time);
    if(!book||book.day!==day||book.phase!=='evening')fail('TIME','请在参赛当天 18 点至午夜前领取福利。');
    if(book.status==='settling')fail('WAIT','还有车手正在冲线，结算后再来查看。');
    if(book.status!=='ready'||book.daily.personal.rank!==rank||book.daily.personal.points!==points)
      fail('CHANGED','今日名次或小红花数有变化，请刷新。');
    const {energy,wrenches,garageXp}=book.prize;
    const before={energy:data.energy,wrenches:data.wrenches,xp:data.xp};
    const after={energy:before.energy+energy,wrenches:before.wrenches+wrenches,xp:before.xp+garageXp};
    if(!Object.values(after).every(positive)||after.energy>GARAGE_RULES.maxResource||after.wrenches>GARAGE_RULES.maxResource)
      fail('LIMIT','车库资源已满，请留出空位再领。');
    const evening={account,server,day,rank,points,time,before,after,...book.prize};
    insert.run(account,day,server,JSON.stringify(evening));
    Object.assign(data,after);
    return {evening,replayed:false};
  }
  function claimHat(profile,body,time){
    const {account,server}=profile,{start,rankServer,hat,rank,points,confirmed}=body;
    if(!positive(start)||!positive(rankServer)||!positive(rank)||!positive(points)||
       confirmed!==true||!racingHats.some(item=>item.id===hat))
      fail('INPUT','请确认总榜名次和赛车帽。',400);
    if(server!==rankServer)fail('SERVER','请回到参赛站台。');
    const receipt=paidHat(account,start);
    if(receipt){
      if(receipt.server!==server||receipt.id!==hat||receipt.rank!==rank||receipt.points!==points)
        fail('TAKEN','本届英雄会已经领过一顶帽子。');
      return {meetHat:receipt,replayed:true};
    }
    if(isDeploymentDraining?.())fail('PAUSE','正在维护，请稍后再来。',503);
    const season=heroesSeason(time);
    if(season?.phase!=='final'||season.start!==start)fail('TIME','请在 9 月 6 日至 12 日领取赛车帽。');
    if(pending(server,season,true))fail('WAIT','还有比赛正在结算，请稍后再来。');
    const score=board(profile,season,time).overall.personal,item=meetHat(score.rank);
    if(!item||item.id!==hat||score.rank!==rank||score.points!==points)
      fail('CHANGED','总榜名次和所选的奖品不符，请刷新。');
    const expires=putRacingHat(profile,item,time,reserved);
    const detail={...item,account,server,start,time,rank,points,expires};
    storeHat.run(account,start,server,JSON.stringify(detail));
    return {meetHat:detail,replayed:false};
  }
  return {read,claim,claimHat};
}
