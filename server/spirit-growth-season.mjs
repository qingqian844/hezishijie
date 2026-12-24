import {ApiError} from './auth.mjs';

// Original guide #278 and album #225 give the four battle types, the
// May dates, stronger opponents being better, and the first hundred.
// The annual replay, one-star base, lower-level chance, ties and egg
// delivery are local rules. Never use the player's post-victory level.
const offset=8*3600000,first=2013,version=1,limit=100,id='teddyBear';
const positive=n=>Number.isSafeInteger(n)&&n>0;
const openAt=year=>Date.UTC(year,4,16)-offset;
const error=(name,message,status=409)=>{throw new ApiError(status,'GROWTH_SEASON_'+name,message);};
export function growthCalendar(time){
 const y=new Date(time+offset).getUTCFullYear(),year=Math.max(first,time<openAt(y)?y-1:y);
 const start=openAt(year),end=start+14*86400000,next=openAt(year+1);
 return {year,start,end,next,phase:time<start?'waiting':time<end?'active':'finished'};
}
export function growthBattle(f){
 if(f.mode==='course'&&f.course)return 'course';
 if(f.mode==='mirror'&&f.mirror&&!f.mirror.hunt)return 'mirror';
 if(f.mode==='friendship'&&f.friendship?.attempt)return 'friendship';
 if(f.mode==='trial'&&f.shrine?.mino)return 'mino';
 return null;
}
export function markGrowthStart(f){
 const kind=growthBattle(f);
 if(!kind)return;
 const {phase,year}=growthCalendar(f.startedAt);
 if(phase==='active')f.growthStart={version,year,kind,level:f.player.level,opponent:f.enemy.level};
}
function key(body){
 const keys=['action','requestId','server','year','version','expectedPlace','expectedStars','expectedRevision','confirmed'];
 if(!body||Array.isArray(body)||Object.keys(body).length!==keys.length||keys.some(k=>!Object.hasOwn(body,k))||
    body.action!=='prize'||body.confirmed!==true||!positive(body.server)||body.version!==version||
    !positive(body.year)||!positive(body.expectedPlace)||body.expectedPlace>limit||!positive(body.expectedStars)||
    !Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0||
    typeof body.requestId!=='string'||!/^[\w-]{12,80}$/.test(body.requestId))
  error('FIELDS','请核对成长季领奖单。',400);
 return JSON.stringify(keys.map(k=>body[k]));
}

export function createGrowthSeason({db,transaction,requireProfile,getLiveActor,read,write,migrate,expired,persist,
 now,roll,hasEggSpace,egg,isDeploymentDraining}){
 db.exec(`CREATE TABLE IF NOT EXISTS spirit_growth_matches(
  fight_id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  season INTEGER NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('mirror','course','mino','friendship')),
  level INTEGER NOT NULL CHECK(level>0),opponent INTEGER NOT NULL CHECK(opponent>0),
  stars INTEGER NOT NULL CHECK(stars>=0),finished INTEGER NOT NULL
 ) STRICT;
 CREATE INDEX IF NOT EXISTS spirit_growth_totals ON spirit_growth_matches(season,account,finished);
 CREATE TABLE IF NOT EXISTS spirit_growth_prizes(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  season INTEGER NOT NULL,request_id TEXT NOT NULL,intent TEXT NOT NULL,
  receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,season),UNIQUE(account,request_id)
 ) STRICT;`);
 const add=db.prepare('INSERT INTO spirit_growth_matches VALUES(?,?,?,?,?,?,?,?)');
 const last=db.prepare(`SELECT fight_id AS source,kind,level,opponent,stars,finished AS at
  FROM spirit_growth_matches WHERE season=? AND account=? ORDER BY finished DESC,rowid DESC LIMIT 1`);
 const counts=db.prepare(`SELECT kind,count(*) AS wins,sum(stars) AS stars FROM spirit_growth_matches
  WHERE season=? AND account=? GROUP BY kind`);
 const previous=db.prepare('SELECT intent,receipt FROM spirit_growth_prizes WHERE account=? AND request_id=?');
 const claimed=db.prepare('SELECT receipt FROM spirit_growth_prizes WHERE account=? AND season=?');
 const save=db.prepare('INSERT INTO spirit_growth_prizes VALUES(?,?,?,?,?)');
 let ranking;
 function record(account,f){
  const start=f.growthStart;
  if(!start||f.status!=='won'||!f.reward||f.reward.repeat&&!f.reward.sports||f.reward.growth||
     f.endedAt<f.startedAt||start.version!==version||start.kind!==growthBattle(f)||
     !positive(start.level)||!positive(start.opponent)||f.enemy.level!==start.opponent||
     !f.party&&f.player.level!==start.level)return;
  const {year,start:begins,end}=growthCalendar(f.startedAt);
  if(start.year!==year||f.startedAt<begins||f.endedAt>=end)return;
  const {kind,level,opponent}=start;
  const stars=opponent<level?Number(roll(0,4)===0):1+opponent-level;
  add.run(f.fightId,account,year,kind,level,opponent,stars,f.endedAt);
  f.reward.growth={...start,source:f.fightId,stars,at:f.endedAt};
 }
 function room(account,context,server){
  const p=requireProfile(account),a=context?.sessionId&&getLiveActor(account,context);
  if(!a||p.scene!=='spiritRoom'||a.scene!==p.scene||a.server!==p.server||server!==undefined&&server!==p.server||
     p.visitOwner!==account||a.owner!==account||a.teamId||p.visitTeamId||a.spiritInteraction)
   error('HOME','请结束互动，回本人精灵小屋重新查看。');
  const d=read(account),time=now();
  if(expired(d))write(account,d);
  if(migrate(p,d))persist(p);
  return {p,d,time,calendar:growthCalendar(time)};
 }
 function board(account,year){
  // Hide blocked names only after computing everyone's place.
  ranking??=db.prepare(`WITH totals AS (
   SELECT account,sum(stars) AS stars,max(finished) AS reached FROM spirit_growth_matches
    WHERE season=? AND stars>0 GROUP BY account
  ), ranked AS (
   SELECT account,stars,account=? AS mine,
    ROW_NUMBER() OVER(ORDER BY stars DESC,reached,CAST(account AS INTEGER),account) AS place FROM totals
  )
  SELECT place,stars,mine,CASE WHEN EXISTS(SELECT 1 FROM social_blocks WHERE actor=? AND target=r.account)
   OR EXISTS(SELECT 1 FROM social_blocks WHERE actor=r.account AND target=?) THEN NULL
   ELSE json_extract(u.profile,'$.name') END AS name
   FROM ranked r JOIN users u ON u.account=r.account WHERE place<=100 OR mine ORDER BY place`);
  const rows=[];let mine=null;
  for(const r of ranking.all(year,account,account,account)){
   if(r.mine)mine={place:r.place,stars:r.stars};
   if(r.place<=limit)rows.push({place:r.place,stars:r.stars,mine:!!r.mine,name:r.name});
  }
  const summary={};
  for(const r of counts.all(year,account))summary[r.kind]={wins:r.wins,stars:r.stars};
  const item=claimed.get(account,year);
  return {mine,rows,summary,last:last.get(year,account)??null,prize:item?JSON.parse(item.receipt):null};
 }
 function view({p,d,time,calendar},extra={}){
  const {account,server,revision,scene}=p;
  const results=board(account,calendar.year),{prize,mine}=results;
  const ready=calendar.phase==='finished'&&!prize&&mine!==null&&mine.place<=limit;
  const waiting=prize&&d.eggs.some(e=>e.id===id&&e.eggId===prize.eggId);
  return {profile:p,serverTime:time,growthSeason:{
   account,server,revision,scene,version,limit,id,...calendar,...results,
   ready,space:hasEggSpace(p,d),eggId:waiting?prize.eggId:null
  },...extra};
 }
 function getSpiritGrowthSeason(account,context){
  return transaction(()=>view(room(account,context)));
 }
 function claimSpiritGrowthSeason(account,body,context){
  const intent=key(body);
  return transaction(()=>{
   const {requestId,server,year}=body,current=room(account,context,server);
   const prior=previous.get(account,requestId);
   if(prior){
    if(prior.intent!==intent)error('REUSED','请使用原确认单重新核对。');
    return view(current,{receipt:JSON.parse(prior.receipt),replayed:true});
   }
   const {p,d,time,calendar}=current;
   if(isDeploymentDraining?.())error('DRAIN','正在维护，请稍后领取。',503);
   if(year!==calendar.year||calendar.phase!=='finished')error('TIME','请在当季结束后、下季开始前领取。');
   const {mine,prize}=board(account,year);
   if(prize)error('CLAIMED','这届成长季的泰迪熊熊已经领过了。');
   if(!mine||mine.place>limit)error('PLACE','本届前一百名才能领取。');
   if(mine.place!==body.expectedPlace||mine.stars!==body.expectedStars||body.expectedRevision!==p.revision)
    error('CHANGED','成绩或精灵资料有变化，请重新确认。');
   if(!hasEggSpace(p,d))error('SPACE','请先在精灵仓库腾出一个位置。');
   const {eggId}=egg(p,d,id,false,'manual');
   const receipt={requestId,action:'prize',server,year,version,id,eggId,...mine,at:time};
   save.run(account,year,requestId,intent,JSON.stringify(receipt));
   write(account,d);persist(p);
   return view(current,{receipt,replayed:false});
  });
 }
 return {record,getSpiritGrowthSeason,claimSpiritGrowthSeason};
}
