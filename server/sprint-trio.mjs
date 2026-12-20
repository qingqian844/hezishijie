import {randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 组队是本轮任务卡的三个席位，与堂、普通组队、房主权限无关。
// 云端只保留进行中的卡、短期赛果、每位玩家的最近回执和每组每周最快用时。
const wait=10*60000,keep=3600000;
const commands=['create','join','ready','unready','launch','leave'];
const reject=(reason,message,status=409)=>{throw new ApiError(status,'SPRINT_'+reason,message);};
const stale=()=>reject('CHANGED','队伍状态有变化，请刷新后再确认。');
const unavailable=()=>reject('UNAVAILABLE','找不到可加入的队伍，请核对本服队号和人数。');
const active=state=>['waiting','racing','away'].includes(state);

export function createSprintTrio({db,transaction,now,getPresence,getSprint,isDeploymentDraining,legs,threshold,duration,season,ticketOf}){
  db.exec(`CREATE TABLE IF NOT EXISTS sprint_groups(
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, server INTEGER NOT NULL,
    version INTEGER NOT NULL DEFAULT 1, expires INTEGER NOT NULL, began INTEGER, ended INTEGER, cancelled INTEGER
  ) STRICT;
  CREATE INDEX IF NOT EXISTS sprint_expires ON sprint_groups(expires);
  CREATE TABLE IF NOT EXISTS sprint_members(
    group_id INTEGER NOT NULL REFERENCES sprint_groups(id) ON DELETE CASCADE,
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, seat INTEGER NOT NULL,
    ready INTEGER NOT NULL DEFAULT 0,first_leg INTEGER,last_leg INTEGER,round TEXT,
    released INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(group_id,seat)
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS sprint_membership ON sprint_members(account) WHERE released=0;
  CREATE TABLE IF NOT EXISTS sprint_team_receipts(
    account TEXT PRIMARY KEY NOT NULL REFERENCES users(account) ON DELETE CASCADE, receipt TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS sprint_trio_bests(
    period INTEGER NOT NULL,server INTEGER NOT NULL, roster TEXT NOT NULL,
    elapsed INTEGER NOT NULL CHECK(elapsed>0), finished INTEGER NOT NULL,
    PRIMARY KEY(period,server,roster)
  ) STRICT;`);
  const lookup=db.prepare(`SELECT g.*,m.seat,m.first_leg,m.last_leg,m.round
    FROM sprint_members m JOIN sprint_groups g ON g.id=m.group_id WHERE m.account=? AND m.released=0`);
  const peers=db.prepare(`SELECT m.*,json_extract(u.profile,'$.name') name
    FROM sprint_members m JOIN users u ON u.account=m.account WHERE m.group_id=? ORDER BY m.seat`);
  const block=db.prepare('SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?) LIMIT 1');
  const blocked=list=>list.some((a,i)=>list.slice(0,i).some(b=>block.get(a,b,b,a)));
  const all=id=>peers.all(id);
  const member=a=>lookup.get(a);
  const last=a=>JSON.parse(db.prepare('SELECT receipt FROM sprint_team_receipts WHERE account=?').get(a)?.receipt??'null');
  const bump=db.prepare('UPDATE sprint_groups SET version=version+1 WHERE id=?');
  const put=db.prepare('INSERT INTO sprint_members(group_id,account,seat) VALUES(?,?,?)');
  const release=db.prepare('UPDATE sprint_members SET released=1,round=NULL WHERE group_id=? AND account=?');
  const state=(g,time,rows)=>{
    if(!g)return 'none';
    if(g.cancelled||rows[0]?.seat!==0||g.began&&rows.length!==3||blocked(rows.map(r=>r.account)))return 'closed';
    if(g.ended)return 'done';
    return time>=g.expires?'expired':g.began?'racing':'waiting';
  };
  function online(account,server){
    const live=getPresence(account);
    return !!(live?.online&&live.authenticated&&live.server===server&&!live.owner&&!live.teamId);
  }
  function view(p,ctx,time){
    const {account,server,scene}=p,g=member(account),rows=g?all(g.id):[],status=state(g,time,rows);
    const channel=g?.server??server,away=channel!==server,hidden=away||status==='closed'||status==='none';
    // 三人常会同时点准备。别人的准备动作不使自己的回执失效；换队和换人必须重新看卡。
    const serial=status==='waiting'?rows.map(r=>r.account):g?.version;
    const ticket=ticketOf(['trio',account,server,scene,ctx.sessionId,g?.id,serial,status,last(account)?.requestId]);
    return {channel,status:away?(active(status)?'away':'none'):status,ticket,
      code:hidden?'':g.code,limit:hidden?0:g.expires,started:hidden?null:g.began,ended:hidden?null:g.ended,
      members:hidden?[]:rows.map(r=>({name:r.name,seat:r.seat,mine:r.account===account,
        ready:!!r.ready,online:status==='waiting'&&online(r.account,server),times:[r.first_leg,r.last_leg].filter(v=>v!==null)}))};
  }
  function create(account,server,time){
    for(let n=0;n<12;n++){
      const code=String(randomInt(100000,1000000));
      const made=db.prepare('INSERT OR IGNORE INTO sprint_groups(code,server,expires) VALUES(?,?,?)').run(code,server,time+wait);
      if(made.changes){put.run(made.lastInsertRowid,account,0);return;}
    }
    reject('FULL','暂时没有空队号，请稍后再试。');
  }
  function join(account,server,time,code){
    const g=db.prepare('SELECT * FROM sprint_groups WHERE code=? AND server=?').get(code,server);
    if(!g||g.began||g.expires<=time||g.cancelled)unavailable();
    const rows=all(g.id);
    if(rows.length>=3||!rows.some(r=>r.seat===0)||blocked([account,...rows.map(r=>r.account)]))unavailable();
    put.run(g.id,account,rows.some(r=>r.seat===1)?2:1);bump.run(g.id);
  }
  function leave(g,account,time){
    if(!g)stale();
    const status=state(g,time,all(g.id));
    if(status==='waiting'&&g.seat!==0){
      db.prepare('DELETE FROM sprint_members WHERE group_id=? AND account=?').run(g.id,account);
      db.prepare('UPDATE sprint_members SET ready=0 WHERE group_id=?').run(g.id);bump.run(g.id);
      return;
    }
    release.run(g.id,account);
    if(status==='racing'||status==='waiting'||status==='closed'&&!g.cancelled){
      db.prepare('UPDATE sprint_groups SET version=version+1,cancelled=1,expires=? WHERE id=?').run(time,g.id);
    }
    db.prepare('DELETE FROM sprint_groups WHERE id=? AND NOT EXISTS(SELECT 1 FROM sprint_members WHERE group_id=? AND released=0)').run(g.id,g.id);
  }
  function act(account,body,ctx){
    const {action,ticket,requestId,code}=body,joining=action==='join';
    if(Object.keys(body).length!==(joining?4:3)||joining&&(typeof code!=='string'||!/^\d{6}$/.test(code)))
      reject('CODE','请输入队长给你的六位队号。',400);
    return transaction(()=>{
      const before=getSprint(account,ctx),v=before.sprint,t=v.trio,time=v.time,lastAction=last(account);
      if(lastAction?.requestId===requestId){
        if(lastAction.action!==action||lastAction.ticket!==ticket||lastAction.code!==code||
           lastAction.server!==v.server||lastAction.scene!==v.scene)stale();
        return {...before,replayed:true,receipt:lastAction};
      }
      if(isDeploymentDraining())reject('DRAIN','请稍后再来。',503);
      if(t.ticket!==ticket)stale();
      const g=member(account);
      if(action==='leave')leave(g,account,time);
      else if(action==='create'||joining){
        if(active(t.status)||v.status==='running')reject('BUSY','请先结束当前比赛或离开原队。');
        if(g)leave(g,account,time);
        db.prepare('DELETE FROM sprint_groups WHERE expires<?').run(time-keep);
        if(joining)join(account,v.server,time,code);else create(account,v.server,time);
      }else{
        if(!g||t.status!=='waiting')stale();
        if(action==='launch'){
          if(g.seat!==0||t.members.length!==3||t.members.some(m=>!m.ready||!m.online))
            reject('READY','请三位队员在本服公共场景准备，再由队长带队出发。');
          db.prepare('UPDATE sprint_groups SET began=?,expires=? WHERE id=?').run(time,time+duration,g.id);
        }else{
          if(t.members.length!==3)reject('READY','三人到齐后再点准备。');
          const ready=action==='ready'?1:0;
          if(!db.prepare('UPDATE sprint_members SET ready=? WHERE group_id=? AND account=? AND ready!=?').run(ready,g.id,account,ready).changes)stale();
        }
        bump.run(g.id);
      }
      const receipt={action,ticket,requestId,server:v.server,scene:v.scene,...(joining?{code}:{})};
      db.prepare('INSERT OR REPLACE INTO sprint_team_receipts VALUES(?,?)').run(account,JSON.stringify(receipt));
      return {...getSprint(account,ctx),replayed:false,receipt};
    });
  }
  function current(p,game,time){
    const g=member(p.account);
    if(!g||!g.began||g.server!==p.server||g.cancelled||g.ended||time>=g.expires||g.last_leg!==null)return;
    const i=g.seat+(g.first_leg===null?0:3);
    if(legs[i]===game)return {g,i};
  }
  const stamp=db.prepare('UPDATE sprint_members SET round=? WHERE group_id=? AND account=?');
  function mark(p,game,round){
    const match=current(p,game,now());if(match)stamp.run(round,match.g.id,p.account);
  }
  const first=db.prepare('UPDATE sprint_members SET first_leg=?,round=NULL WHERE group_id=? AND account=?');
  const second=db.prepare('UPDATE sprint_members SET last_leg=?,round=NULL WHERE group_id=? AND account=?');
  const best=db.prepare(`INSERT INTO sprint_trio_bests VALUES(?,?,?,?,?)
    ON CONFLICT(period,server,roster) DO UPDATE SET elapsed=excluded.elapsed,finished=excluded.finished
    WHERE excluded.elapsed<sprint_trio_bests.elapsed`);
  function settle(p,game,round,score,time){
    const match=current(p,game,time);
    if(!match)return;
    const {g,i}=match,elapsed=time-g.began;
    if(g.round!==round||score<threshold[i]||elapsed<=(g.first_leg??0)||state(g,time,all(g.id))!=='racing')return;
    (i<3?first:second).run(elapsed,g.id,p.account);bump.run(g.id);
    const rows=all(g.id);
    if(rows.every(m=>m.last_leg!==null)){
      db.prepare('UPDATE sprint_groups SET ended=?,expires=? WHERE id=?').run(time,time,g.id);
      best.run(season(time),p.server,JSON.stringify(rows.map(m=>m.account).sort()),elapsed,time);
    }
  }
  return {view,act,mark,settle,active,commands};
}
