import {randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';

// Hezi News 125, 131 and 132: four activities, daily rank awards, tickets
// and four kinds of toys. Scoring outside Kunta, seats, the daily schedule,
// coin amounts and equally likely digital keepsakes are local replay rules.
const version=1,roundMs=60000,dayMs=86400000,offset=8*3600000;
const tracks=['luck','blessing','place','harvest'];
const spots=['plum','orchid','bamboo','chrysanthemum'];
const prizes=['doll','postcard','pin','mask'];
const prizeCoins=rank=>rank===1?30:rank<=3?20:10;
const fail=(code,message,status=409)=>{throw new ApiError(status,'SPRING_FORTUNE_'+code,message);};
const invalid=()=>fail('INPUT','请重新核对本次运势活动。',400);
const id=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{12,80}$/.test(s);
const number=n=>Number.isSafeInteger(n)&&n>=0;
const keys={occupy:['round','spot'],claimRank:['day','track','rank','points'],spin:['ticketId']};
function validate(b){
 if(!b||Array.isArray(b)||typeof b!=='object'||typeof b.action!=='string'||!Object.hasOwn(keys,b.action)||
    b.confirmed!==true||!id(b.requestId)||!number(b.server)||!b.server||b.version!==version)invalid();
 const fields=['action','server','version','confirmed','requestId',...keys[b.action]];
 if(Object.keys(b).length!==fields.length||fields.some(k=>!Object.hasOwn(b,k)))invalid();
 if(b.action==='occupy'&&(!number(b.round)||!spots.includes(b.spot))||
    b.action==='claimRank'&&(!number(b.day)||!tracks.includes(b.track)||!number(b.rank)||!b.rank||!number(b.points)||!b.points)||
    b.action==='spin'&&!id(b.ticketId))invalid();
 return JSON.stringify(fields.map(k=>b[k]));
}

// Successful receipts only. No client event, projected wallet, or cumulative
// weekly total can create a point. A bonus Nian victory doesn't spend a mark.
const sources={
 luck:`SELECT account,points,at FROM kunta_fortune_marks WHERE at>=$from AND at<$until
  UNION ALL SELECT account,3,created_at FROM kunta_events WHERE source_kind='expedition'
   AND created_at>=$from AND created_at<$until AND json_extract(payload,'$.nianPoints')=3`,
 blessing:`SELECT account,1 AS points,completed_at AS at FROM garage_pk_completions
  WHERE completed_at>=$from AND completed_at<$until`,
 place:`SELECT account,1 AS points,at FROM spring_garden_seats WHERE at>=$from AND at<$until`,
 harvest:`SELECT actor AS account,1 AS points,created_at AS at FROM farm_receipts
  WHERE action='sow' AND actor=owner AND created_at>=$from AND created_at<$until
   AND json_type(detail,'$.planting.plot')='integer' AND json_extract(detail,'$.planting.plot') BETWEEN 0 AND 11`
};
export function createSpringFortune({db,current,transaction,now,persist,blocked,isDeploymentDraining}){
 db.exec(`CREATE INDEX IF NOT EXISTS spring_fight_day ON kunta_fortune_marks(at);
 CREATE INDEX IF NOT EXISTS spring_expedition_day ON kunta_events(created_at) WHERE source_kind='expedition';
 CREATE INDEX IF NOT EXISTS spring_race_day ON garage_pk_completions(completed_at);
 CREATE INDEX IF NOT EXISTS spring_crop_day ON farm_receipts(created_at) WHERE action='sow' AND actor=owner;
 CREATE TABLE IF NOT EXISTS spring_garden_seats(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,day INTEGER NOT NULL,
  server INTEGER NOT NULL,round INTEGER NOT NULL,spot TEXT NOT NULL,at INTEGER NOT NULL,
  PRIMARY KEY(server,round,spot),UNIQUE(account,round),UNIQUE(account,day,spot)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS spring_seat_day ON spring_garden_seats(at);
 CREATE TABLE IF NOT EXISTS spring_day_places(
  day INTEGER NOT NULL,track TEXT NOT NULL,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  rank INTEGER NOT NULL CHECK(rank>0),points INTEGER NOT NULL CHECK(points>0),
  PRIMARY KEY(day,track,account),UNIQUE(day,track,rank)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS spring_draw_tickets(
  id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  day INTEGER NOT NULL,track TEXT NOT NULL,claimed_at INTEGER NOT NULL,
  prize TEXT CHECK(prize IN ('doll','postcard','pin','mask')),drawn_at INTEGER,
  CHECK((drawn_at IS NULL)=(prize IS NULL)),UNIQUE(account,day,track)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS spring_fortune_orders(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
  intent TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,request_id)
 ) STRICT;`);
 const paid=db.prepare('SELECT id FROM spring_draw_tickets WHERE account=? AND day=? AND track=?');
 const closed=db.prepare('SELECT 1 FROM spring_day_places WHERE day=? AND track=? LIMIT 1');
 const mySeat=db.prepare('SELECT spot FROM spring_garden_seats WHERE account=? AND round=?');
 const used=db.prepare('SELECT spot FROM spring_garden_seats WHERE account=? AND day=?');
 const original=db.prepare('SELECT intent,receipt FROM spring_fortune_orders WHERE account=? AND request_id=?');
 const ownerName=db.prepare("SELECT json_extract(profile,'$.name') AS name FROM users WHERE account=?");
 const next=db.prepare('SELECT id FROM spring_draw_tickets WHERE account=? AND prize IS NULL ORDER BY claimed_at,rowid LIMIT 1');
 const latest=db.prepare("SELECT receipt FROM spring_fortune_orders WHERE account=? AND json_extract(receipt,'$.action')='spin' ORDER BY rowid DESC LIMIT 1");
 const clock=()=>{
  const time=now();
  if(!number(time)||!Number.isFinite(new Date(time+offset).getTime()))fail('TIME','请稍后再来。');
  return {time,day:yardDay(time),round:Math.floor(time/roundMs)};
 };
 function who(me,account){
  if(account===me)return {mine:true,name:ownerName.get(account).name};
  if(blocked(me,account))return {hidden:true};
  return {mine:false,name:ownerName.get(account).name};
 }
 function ranked(track){
  return `WITH scores AS (${sources[track]}),
   totals AS (SELECT account,sum(points) AS points,max(at) AS reached FROM scores GROUP BY account)
   SELECT account,row_number() OVER(ORDER BY points DESC,reached,account) AS rank,points FROM totals`;
 }
 function dates(day){
  const start=day*dayMs-offset;
  return {from:start,until:start+dayMs};
 }
 // The first successful claim freezes yesterday's order for everyone. A
 // delayed match cannot displace somebody who already received that prize.
 function freeze(day,track){
  if(closed.get(day,track))return;
  db.prepare(`INSERT INTO spring_day_places(day,track,account,rank,points)
   SELECT $day,$track,account,rank,points FROM (${ranked(track)})`).run({...dates(day),day,track});
 }
 function board(me,day,track,previous){
  const fixed=previous&&!!closed.get(day,track);
  const from=fixed?'SELECT account,rank,points FROM spring_day_places WHERE day=$day AND track=$track':ranked(track);
  const rows=db.prepare(`SELECT * FROM (${from}) WHERE rank<=5 OR account=$me ORDER BY rank`)
   .all(fixed?{day,track,me}:{...dates(day),me});
  const top=rows.filter(r=>r.rank<=5).map(({rank,account,points})=>{
   const entry=who(me,account);
   return entry.hidden?{rank,hidden:true}:{rank,...entry,points};
  });
  const mine=rows.find(r=>r.account===me);
  const rank=mine?.rank??null,points=mine?.points??0;
  return {top,rank,points,...(previous&&{coins:mine?prizeCoins(rank):0,claimed:!!paid.get(me,day,track)})};
 }
 function view(profile,stamp,extra={}){
  const {server,account,scene}=profile,{day,round}=stamp;
  const taken=db.prepare('SELECT account,spot FROM spring_garden_seats WHERE server=? AND round=?').all(server,round);
  const visits=new Set(used.all(account,day).map(r=>r.spot));
  const seats=spots.map(spot=>{
   const holder=taken.find(r=>r.spot===spot);
   return {spot,visited:visits.has(spot),holder:holder?who(account,holder.account):null};
  });
  const boards=tracks.map(track=>({track,today:board(account,day,track,false),yesterday:board(account,day-1,track,true)}));
  const collection=Object.fromEntries(prizes.map(p=>[p,0]));
  let tickets=0;
  for(const row of db.prepare('SELECT prize,count(*) n FROM spring_draw_tickets WHERE account=? GROUP BY prize').all(account)){
   if(row.prize===null)tickets=row.n;else collection[row.prize]=row.n;
  }
  const last=latest.get(account);
  return {profile,fortune:{account,scene,server,version,...stamp,boards,seats,occupied:!!mySeat.get(account,round),
   tickets,next:next.get(account)?.id??null,collection,last:last?JSON.parse(last.receipt):null},...extra};
 }
 function occupy(p,b,stamp){
  const {account,server}=p,{day,round,time}=stamp;
  if(b.round!==round)fail('ROUND','已经换了一轮，请刷新宝地。');
  if(mySeat.get(account,round))fail('SITTING','本轮已经占过一个位置啦。');
  if(used.all(account,day).some(r=>r.spot===b.spot))fail('VISITED','这个位置今天已经记过分了。');
  if(db.prepare('SELECT 1 FROM spring_garden_seats WHERE server=? AND round=? AND spot=?').get(server,round,b.spot))
   fail('BUSY','这个位置刚被别人占了，刷新看看吧。');
  db.prepare('INSERT INTO spring_garden_seats VALUES(?,?,?,?,?,?)').run(account,day,server,round,b.spot,time);
  return {day,round,spot:b.spot};
 }
 function claim(p,b,stamp){
  const {account}=p,{day,track}=b;
  if(day!==stamp.day-1)fail('DAY','只能领取昨天的日榜奖励，请刷新。');
  if(paid.get(account,day,track))fail('TAKEN','昨天这份奖励已领取。');
  freeze(day,track);
  const r=db.prepare('SELECT rank,points FROM spring_day_places WHERE day=? AND track=? AND account=?').get(day,track,account);
  if(!r||r.rank!==b.rank||r.points!==b.points)fail('RANK','请刷新后重新核对昨天的名次。');
  const coins=prizeCoins(r.rank),before=p.coins,after=before+coins;
  if(!number(before)||!number(after)||after>1_000_000_000)fail('BALANCE','盒币余额已满，请先留出空间。');
  const ticketId=randomUUID();
  db.prepare('INSERT INTO spring_draw_tickets VALUES(?,?,?,?,?,NULL,NULL)').run(ticketId,account,day,track,stamp.time);
  p.coins=after;persist(p);
  return {day,track,rank:r.rank,points:r.points,coins,before,after,ticketId};
 }
 function spin(p,b,stamp){
  const {ticketId}=b;
  if(next.get(p.account)?.id!==ticketId)fail('TICKET','抽奖券已变动，请核对最新记录。');
  const prize=prizes[randomInt(prizes.length)];
  const saved=db.prepare('UPDATE spring_draw_tickets SET prize=?,drawn_at=? WHERE id=? AND account=? AND prize IS NULL')
   .run(prize,stamp.time,ticketId,p.account);
  if(saved.changes!==1)fail('TICKET','请重新核对抽奖券。');
  return {ticketId,prize};
 }
 function springFortuneAction(account,b,ctx){
  const intent=validate(b);
  return transaction(()=>{
   const p=current(account,ctx),stamp=clock(),{action,requestId,server}=b;
   if(p.server!==server)fail('SERVER','请回到原站台的新春广场。');
   const old=original.get(account,requestId);
   if(old){
    if(old.intent!==intent)fail('CONFLICT','这张收据属于另一笔活动。');
    return view(p,stamp,{receipt:JSON.parse(old.receipt),replayed:true});
   }
   if(isDeploymentDraining?.())fail('PAUSE','活动暂歇，请稍后再来。',503);
   const operation={occupy,claimRank:claim,spin}[action];
   const receipt={action,requestId,version,server,at:stamp.time,...operation(p,b,stamp)};
   db.prepare('INSERT INTO spring_fortune_orders VALUES(?,?,?,?)').run(account,requestId,intent,JSON.stringify(receipt));
   return view(p,stamp,{receipt,replayed:false});
  });
 }
 return {getSpringFortune:(a,ctx)=>transaction(()=>view(current(a,ctx),clock())),springFortuneAction};
}
