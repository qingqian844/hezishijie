import {ApiError} from './auth.mjs';
import {CONTEST} from './garage-pk-contest.mjs';

// 5068 109844 only establishes a garage leaderboard. The metric, scope,
// tiebreakers and opt-in visibility below are local. No new prize.
export function createGarageRanks({db,blocked=()=>false,isDeploymentDraining}){
 db.exec(`CREATE TABLE IF NOT EXISTS garage_rank_visibility(
  server INTEGER NOT NULL,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK(version>=1),visible INTEGER NOT NULL CHECK(visible IN(0,1)),
  PRIMARY KEY(server,account)
 ) STRICT;`);
 const get=db.prepare('SELECT version,visible FROM garage_rank_visibility WHERE server=? AND account=?');
 const set=db.prepare(`INSERT INTO garage_rank_visibility VALUES(?,?,?,?)
  ON CONFLICT(server,account) DO UPDATE SET version=excluded.version,visible=excluded.visible`);
 let scores;
 function read({account,server}){
  const settings=get.get(server,account);
  // The PK store creates these tables immediately after the garage store.
  // One trusted receipt per racer, including their pre-enrolment results.
  scores??=db.prepare(`
   SELECT c.account,json_extract(u.profile,'$.name') AS name,
    sum(json_extract(c.detail,'$.reward.reputation')) AS points,
    sum(json_extract(c.detail,'$.outcome')='won') AS wins,
    sum(json_extract(c.detail,'$.outcome')='draw') AS draws,
    sum(json_extract(c.detail,'$.outcome')='lost') AS losses
   FROM garage_pk_completions c JOIN garage_pk_sessions s ON s.pk_id=c.pk_id
    JOIN users u ON c.account=u.account
    LEFT JOIN garage_rank_visibility v ON v.server=s.server AND v.account=c.account
   WHERE s.server=? AND (c.account=? OR v.visible=1) AND s.status='completed'
    AND json_extract(s.data,'$.rulesVersion')=? AND json_extract(c.detail,'$.rulesVersion')=?
   GROUP BY c.account
   ORDER BY points DESC,wins DESC,max(c.completed_at),c.account`);
  const visible=settings?.visible===1,rows=[];
  let personal={points:0,wins:0,draws:0,losses:0,rank:null},rank=0;
  for(const {account:id,name,points,wins,draws,losses} of scores.iterate(server,account,CONTEST.version,CONTEST.version)){
   const mine=id===account;
   if(mine)personal={points,wins,draws,losses,rank:visible?rank+1:null};
   if(mine&&!visible)continue;
   rank++;
   if(rank<=10)rows.push(!mine&&blocked(account,id)?{rank,hidden:true}:{rank,name,points,wins,mine});
  }
  return {viewer:account,server,version:settings?.version??0,visible,personal,rows};
 }
 function publish(profile,{rankServer,version,visible}){
  const {account,server}=profile;
  if(!Number.isSafeInteger(version)||version<0||typeof visible!=='boolean'||!Number.isSafeInteger(rankServer))
   throw new ApiError(400,'GARAGE_RANK_INPUT','请先选择上榜或退出。');
  if(server!==rankServer)throw new ApiError(409,'GARAGE_RANK_SERVER','站台已变化，请重新打开车库排行榜。');
  const current=read(profile);
  if(current.version===version+1&&current.visible===visible)return {replayed:true,ranks:current};
  if(current.version!==version||current.visible===visible)
   throw new ApiError(409,'GARAGE_RANK_CHANGED','上榜状态有变化，请重新读取。');
  if(visible&&current.personal.points<1)
   throw new ApiError(409,'GARAGE_RANK_SCORE','先和好友完成一场声望赛吧。');
  if(isDeploymentDraining?.())throw new ApiError(503,'GARAGE_RANK_PAUSE','正在更新，请稍后再试。');
  set.run(server,account,version+1,visible?1:0);
  return {replayed:false,ranks:read(profile)};
 }
 return {read,publish};
}
