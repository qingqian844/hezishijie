import {randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {garageExpo} from './garage-expo.mjs';

// config.xml 60024. May 9–22: news 257,260. July 4–August 14: 7k7k 590671.
// The repeat calendar, equal odds, per-server scope and tiebreaks are local.
export function flowerRound(time){
 if(!Number.isSafeInteger(time))return null;
 const offset=28800000,year=new Date(time+offset).getUTCFullYear();
 if(year<2013)return null;
 const may=garageExpo(time);
 if(may)return {season:'may',year,start:may.start,end:may.end};
 const start=Date.UTC(year,6,4)-offset,end=Date.UTC(year,7,15)-offset;
 return time>=start&&time<end?{season:'summer',year,start,end}:null;
}
export function drawRaceFlowers(time){
 const round=flowerRound(time);
 return round&&{...round,itemId:'60024',amount:randomInt(1,11)};
}

export function createFlowerRanks({db,blocked=()=>false,isDeploymentDraining}){
 db.exec('CREATE TABLE IF NOT EXISTS garage_flower_visibility('+
  'start INTEGER NOT NULL, server INTEGER NOT NULL,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,'+
  'version INTEGER NOT NULL CHECK(version>=1),visible INTEGER NOT NULL CHECK(visible IN (0,1)),'+
  'PRIMARY KEY(start,server,account)) STRICT');
 const preference=db.prepare('SELECT version,visible FROM garage_flower_visibility WHERE start=? AND server=? AND account=?');
 const save=db.prepare('INSERT INTO garage_flower_visibility VALUES(?,?,?,?,?) '+
  'ON CONFLICT(start,server,account) DO UPDATE SET version=excluded.version,visible=excluded.visible');
 // The PK tables are created later. Only actual, private completion receipts
 // can contribute. Older results do not get retrospective draws.
 let standings,last;
 function read({account,server},time){
  const current=flowerRound(time);
  last??=db.prepare("SELECT c.completed_at FROM garage_pk_completions c JOIN garage_pk_sessions s ON c.pk_id=s.pk_id "+
    "WHERE c.account=? AND s.server=? AND c.completed_at<=? AND s.status='completed' "+
    "AND json_extract(c.detail,'$.flowers.itemId')='60024' ORDER BY c.completed_at DESC LIMIT 1");
  const round=current??flowerRound(last.get(account,server,time)?.completed_at);
  if(!round)return null;
  const {start,end}=round;
  standings??=db.prepare(`
   WITH results AS (
    SELECT c.account,json_extract(u.profile,'$.name') AS name,c.completed_at AS completed,
     json_extract(c.detail,'$.flowers.amount') AS amount,json_extract(c.detail,'$.outcome') AS outcome
    FROM garage_pk_completions c JOIN garage_pk_sessions s ON c.pk_id=s.pk_id
    JOIN users u ON u.account=c.account
    LEFT JOIN garage_flower_visibility v ON v.server=s.server AND v.account=c.account AND v.start=?
    WHERE s.server=? AND s.status='completed' AND (c.account=? OR v.visible=1)
     AND c.completed_at>=? AND c.completed_at<? AND c.completed_at<=?
     AND json_extract(c.detail,'$.flowers.itemId')='60024' AND json_extract(c.detail,'$.flowers.start')=?
     AND json_extract(c.detail,'$.flowers.end')=? AND json_extract(c.detail,'$.completedAt')=c.completed_at
     AND json_extract(c.detail,'$.account')=c.account AND json_extract(c.detail,'$.pkId')=c.pk_id
   )
   SELECT account,name,sum(amount) AS points,sum(outcome='won') AS wins,
    sum(outcome='draw') AS draws,sum(outcome='lost') AS losses
   FROM results WHERE typeof(amount)='integer' AND amount BETWEEN 1 AND 10
    AND outcome IN ('won','lost','draw') GROUP BY account ORDER BY points DESC,max(completed),account`);
  const pref=preference.get(start,server,account),visible=pref?.visible===1,rows=[];
  let rank=0,personal={points:0,wins:0,draws:0,losses:0,rank:null};
  for(const entry of standings.iterate(start,server,account,start,end,time,start,end)){
   const {account:id,name,points,wins,draws,losses}=entry,mine=id===account;
   if(mine)personal={points,wins,draws,losses,rank:visible?rank+1:null};
   if(mine&&!visible)continue;
   rank++;
   if(rank<=10)rows.push(!mine&&blocked(account,id)?{rank,hidden:true}:{rank,name,points,wins,mine});
  }
  return {...round,active:!!current,itemId:'60024',viewer:account,server,version:pref?.version??0,visible,personal,rows};
 }
 function publish(profile,body,time){
  const {start,version,rankServer,visible}=body;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(rankServer)||typeof visible!=='boolean'||!Number.isSafeInteger(version)||version<0)
   throw new ApiError(400,'GARAGE_FLOWER_INPUT','请核对小红花榜的活动期和站台。');
  const book=read(profile,time);
  if(!book||book.start!==start||book.server!==rankServer)
   throw new ApiError(409,'GARAGE_FLOWER_ROUND','站台或活动期已变化，请重新打开小红花榜。');
  if(book.version===version+1&&book.visible===visible)return true;
  if(book.version!==version||book.visible===visible)
   throw new ApiError(409,'GARAGE_FLOWER_CHANGED','小红花榜已更新，请重新核对。');
  if(visible&&(!book.active||!book.personal.points))
   throw new ApiError(409,'GARAGE_FLOWER_SCORE','请在活动期间完成好友赛车后报名。');
  if(isDeploymentDraining?.())throw new ApiError(503,'GARAGE_FLOWER_PAUSE','小红花榜正在维护，请稍后再试。');
  save.run(start,rankServer,profile.account,version+1,visible?1:0);
  return false;
 }
 return {read,publish};
}
