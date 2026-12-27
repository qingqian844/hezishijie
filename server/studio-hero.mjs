// Box News 237 (2013-04-17), 246 and the book submission guide in 90.
// The annual replay, separate anonymous exhibit and one permanent cap per
// person are local rules. The offline editor alone can select an entry.
import {ApiError} from './auth.mjs';
import {checkStory} from './studio-stories.mjs';

const hatId='10367',name='小作家',day=86400000,offset=28800000;
const fail=(code,message,status=409)=>{throw new ApiError(status,'STUDIO_HERO_'+code,message);};
export function heroRound(time){
  const year=new Date(time+offset).getUTCFullYear();
  const april=y=>Date.UTC(y,3,18)-offset;
  const period=april(year),end=period+14*day;
  return {period,end,next:april(year+1),open:time>=period&&time<end};
}

export function createHeroContest({db,one,run,persist,reserved=()=>false,isDeploymentDraining=()=>false}){
  db.exec(`CREATE TABLE IF NOT EXISTS studio_hero(
    work_id TEXT PRIMARY KEY REFERENCES studio_works(id) ON DELETE CASCADE,
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,period INTEGER NOT NULL,
    award TEXT CHECK(award IN ('grand','merit')),selected_at INTEGER,claimed_at INTEGER,
    station INTEGER CHECK(station BETWEEN 1 AND 120),
    CHECK((award IS NULL)=(selected_at IS NULL)),
    CHECK((claimed_at IS NULL)=(station IS NULL)),
    CHECK(claimed_at IS NULL OR (award IS 'grand' AND claimed_at>=selected_at))
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS studio_one_writer_cap ON studio_hero(account) WHERE claimed_at IS NOT NULL;
  CREATE TRIGGER IF NOT EXISTS studio_cancel_hero AFTER UPDATE OF state ON studio_works
    WHEN NEW.state IN ('withdrawn','rejected') BEGIN
      UPDATE studio_hero SET award=NULL,selected_at=NULL WHERE work_id=NEW.id AND claimed_at IS NULL;
    END;`);
  const record=(id,account)=>one('SELECT * FROM studio_hero WHERE work_id=? AND account=?',id,account);
  function writes(){
    if(isDeploymentDraining())fail('PAUSE','书屋正在更新，请稍后重试。',503);
  }
  function enter(id,account,period,time){
    const round=heroRound(time);
    if(!round.open||round.period!==period)fail('CLOSED','请在本期 4 月 18 日至 5 月 1 日投稿。');
    writes();
    run('INSERT INTO studio_hero(work_id,account,period) VALUES(?,?,?)',id,account,period);
  }
  // Never infer consent from a story title. Even an approved entry remains
  // private until the editor explicitly selects it as grand or merit.
  function filter(topic,mine){
    if(topic!=='hero')return ' AND NOT EXISTS(SELECT 1 FROM studio_hero h WHERE h.work_id=w.id)';
    return ' AND EXISTS(SELECT 1 FROM studio_hero h WHERE h.work_id=w.id AND h.account=w.account'+
      (mine?'':' AND h.award IS NOT NULL')+')';
  }
  function status(h,p){
    if(h.claimed_at!==null)return 'claimed';
    if(p.inventory.caps.some(row=>String(row[0])===hatId)||
       one('SELECT 1 FROM studio_hero WHERE account=? AND claimed_at IS NOT NULL',p.account))return 'owned';
    if(reserved(p.account,hatId))return 'listed';
    return p.inventory.caps.length>=10000?'full':'ready';
  }
  function work(row,p,content){
    const mine=row.account===p.account,h=record(row.id,row.account);
    const award=row.state==='approved'?h?.award:null;
    if(!h||!mine&&!award)throw new ApiError(404,'STUDIO_MISSING','这件作品不在了。');
    const hero={period:h.period,award};
    if(mine)hero.hat=award==='grand'?status(h,p):'none';
    return {id:row.id,content,mine,title:mine?'我':'匿名作者',state:row.state,submittedAt:row.submitted_at,hero};
  }
  function claim(row,p,body,time){
    const h=record(body.id,p.account);
    if(!row||row.account!==p.account||row.channel!=='story'||row.state!=='approved'||
       !h||h.period!==body.period||h.award!=='grand'||time<h.selected_at)
      fail('ENTRY','请打开本人获一等奖的征文。');
    const replayed=h.claimed_at!==null;
    if(!replayed){
      writes();
      const state=status(h,p);
      if(state==='owned')fail('OWNED','你已拥有或领取过小作家盒帽。');
      if(state==='listed')fail('LISTED','小作家盒帽正在寄售中。');
      if(state==='full')fail('FULL','请先为小作家盒帽留一个空位。');
      const saved=run("UPDATE studio_hero SET claimed_at=?,station=? WHERE work_id=? AND account=? AND award='grand' AND claimed_at IS NULL",
        time,p.server,body.id,p.account);
      if(saved.changes!==1)fail('ENTRY','征文结果已变化，请重新查看。');
      p.inventory.caps.push([hatId,name,0,'Infinity','festival-v1']);
      persist(p);
    }
    const receipt={id:body.id,period:h.period,hatId,name,quantity:1,claimedAt:h.claimed_at??time,station:h.station??p.server};
    return {receipt,replayed};
  }
  return {record,enter,filter,work,claim};
}

// Called only from the local review script. No HTTP command awards a prize.
export function reviewHero(db,command,id,clock=Date.now){
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='studio_hero'").get())
    throw Error('请先用支持《我的英雄梦》的本机版本打开存档。');
  const source=" FROM studio_works w JOIN studio_hero h ON h.work_id=w.id AND h.account=w.account WHERE w.channel='story'";
  if(command==='hero-list')return db.prepare('SELECT w.id,h.period'+source+
    " AND w.state='approved' AND h.award IS NULL ORDER BY h.period DESC,w.reviewed_at,w.id").all()
    .map(r=>new Date(r.period+offset).toISOString().slice(0,10)+' 我的英雄梦 '+r.id).join('\n')||'暂无可评奖的英雄梦征文。';
  if(!['approve','reject','hero-merit','hero-grand'].includes(command))throw Error('请选择审核或评奖操作。');
  db.exec('BEGIN IMMEDIATE');
  try{
    const r=db.prepare('SELECT w.content,w.state,w.submitted_at,w.reviewed_at,h.period,h.award'+source+' AND w.id=?').get(id);
    if(!r||!['pending','approved'].includes(r.state))throw Error('征文不存在、已撤回或已退回。');
    const round=heroRound(r.submitted_at),time=clock();
    if(!round.open||round.period!==r.period||time<r.submitted_at||checkStory(JSON.parse(r.content)).topic!=='hero')
      throw Error('请核对投稿时间与征文专题。');
    let result;
    if(command==='approve'||command==='reject'){
      const accept=command==='approve';
      if(accept&&r.state!=='pending')throw Error('这篇征文已经审核。');
      db.prepare('UPDATE studio_works SET state=?,reviewed_at=? WHERE id=?').run(accept?'approved':'rejected',time,id);
      result=accept?'审核通过，仍为私稿。请另行评奖后入展。':'已退回。';
    }else{
      if(r.state!=='approved'||r.reviewed_at===null||time<r.reviewed_at||r.award!==null)
        throw Error('仅可为已审核且尚未评奖的征文评奖。');
      const grand=command==='hero-grand';
      db.prepare('UPDATE studio_hero SET award=?,selected_at=? WHERE work_id=?').run(grand?'grand':'merit',time,id);
      result=grand?'已评为一等奖并匿名入展。作者可回书屋查看领奖资格。':'已评为优秀奖并匿名入展。';
    }
    db.exec('COMMIT');
    return result;
  }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error;}
}
