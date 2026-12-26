// 2012-10-25 至 11-07 收稿，官方盒报 11-14 00:01 公布，22 日发帽。
// 截稿次日到公示前投票、一人一稿一票、28 日重温和换稿方式是本机约定。
import {ApiError} from './auth.mjs';

const day=86400000,zone=28800000,open=y=>Date.UTC(y,9,25)-zone;
export function thanksRound(t){
  const y=new Date(t+zone).getUTCFullYear(),year=t<open(y)?y-1:y;
  const turn=Math.min(12,Math.floor((t-open(year))/(28*day))),start=open(year)+turn*28*day;
  return {start,end:start+14*day,resultsAt:start+20*day+60000,hatAt:start+28*day,
    next:turn===12?open(year+1):start+28*day,annual:turn===0};
}

const fail=(key,message,status=409)=>{throw new ApiError(status,'STUDIO_THANKS_'+key,message);};
export function createThanksContest({db,one,run,isDeploymentDraining}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS studio_thanks(
      work_id TEXT PRIMARY KEY REFERENCES studio_works(id) ON DELETE CASCADE,
      period INTEGER NOT NULL,hat_name TEXT NOT NULL CHECK(length(hat_name) BETWEEN 1 AND 12),
      UNIQUE(work_id,period)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS studio_thanks_period ON studio_thanks(period);
    CREATE TABLE IF NOT EXISTS studio_thanks_votes(
      period INTEGER NOT NULL,voter TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      work_id TEXT NOT NULL,voted_at INTEGER NOT NULL,
      PRIMARY KEY(period,voter),FOREIGN KEY(work_id,period) REFERENCES studio_thanks(work_id,period) ON DELETE CASCADE
    ) STRICT;
    CREATE INDEX IF NOT EXISTS studio_thanks_count ON studio_thanks_votes(work_id);
    CREATE TRIGGER IF NOT EXISTS studio_thanks_unlist AFTER UPDATE OF state ON studio_works
      WHEN NEW.state IN ('withdrawn','rejected') BEGIN
        DELETE FROM studio_thanks_votes WHERE work_id=NEW.id;
      END;
  `);
  function writable(){
    if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
  }
  function enter(id,account,period,hatName,time){
    const r=thanksRound(time);
    if(period!==r.start||time>=r.end)fail('CLOSED','本期已截稿，画纸仍在。请先查看感恩盒帽赛的日期。');
    writable();
    if(one("SELECT 1 FROM studio_thanks h JOIN studio_works w ON w.id=h.work_id "+
        "WHERE w.account=? AND h.period=? AND w.state IN ('pending','approved')",account,period))
      fail('ENTERED','本期已参加。截稿前可从我的作品撤回原稿，再提交新画。');
    run('INSERT INTO studio_thanks(work_id,period,hat_name) VALUES(?,?,?)',id,period,hatName);
  }
  const choice=(period,account)=>one('SELECT work_id,voted_at FROM studio_thanks_votes WHERE period=? AND voter=?',period,account);
  function details(row,account,time){
    if(row.thanks_period===null)return {};
    const r=thanksRound(row.thanks_period),live=row.state==='approved';
    const votes=live?one('SELECT count(*) n FROM studio_thanks_votes WHERE work_id=?',row.id).n:0;
    const selected=choice(r.start,account)?.work_id;
    const ballot=!selected?'open':selected===row.id?'here':'used';
    return {topic:'thanks',hatName:row.thanks_name,thanks:{...r,serverTime:time,votes,ballot}};
  }
  function vote(row,account,period,time){
    if(!row||row.thanks_period!==period)fail('ENTRY','请重新打开本期已经展出的感恩盒帽。');
    if(row.account===account)fail('OWN','请把票留给其他小画家。');
    const r=thanksRound(period),previous=choice(period,account);
    if(previous?.work_id===row.id)
      return {replayed:true,receipt:{id:row.id,period,votedAt:previous.voted_at}};
    if(time<r.end||time>=r.resultsAt)fail('TIME','请在截稿后、公布前投票。');
    if(previous)fail('USED','本期已经投过票了。');
    writable();
    run('INSERT INTO studio_thanks_votes(period,voter,work_id,voted_at) VALUES(?,?,?,?)',period,account,row.id,time);
    return {replayed:false,receipt:{id:row.id,period,votedAt:time}};
  }
  return {enter,details,vote};
}
