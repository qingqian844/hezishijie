import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';

// 5068 109847 describes the live help board and joint capture. Friends,
// a single volunteer and the normal dungeon victory are local choices.
export const helpActions=['announce','withdraw','assist','release'];
const fail=(code,message)=>{throw new ApiError(409,'BOUNTY_HELP_'+code,message);};
const pending=(order,day,id)=>order?.day===day&&order.id===id&&!order.done&&!order.paid;
export function createBountyHelp({db,read,write,actor,friend=()=>false,event}){
 db.exec(`CREATE TABLE IF NOT EXISTS kunta_bounty_help(
  signal TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  day INTEGER NOT NULL,server INTEGER NOT NULL,area INTEGER NOT NULL,opened_at INTEGER NOT NULL,
  helper TEXT REFERENCES users(account) ON DELETE SET NULL,assignment TEXT,paired_at INTEGER,
  closed_at INTEGER,victory TEXT UNIQUE,
  CHECK(helper IS NULL OR owner<>helper)
 ) STRICT;
 CREATE UNIQUE INDEX IF NOT EXISTS bounty_issuing ON kunta_bounty_help(owner,day) WHERE closed_at IS NULL;
 CREATE UNIQUE INDEX IF NOT EXISTS bounty_taking ON kunta_bounty_help(helper,day) WHERE closed_at IS NULL;
 CREATE INDEX IF NOT EXISTS bounty_station ON kunta_bounty_help(server,day) WHERE closed_at IS NULL;`);
 const issued=db.prepare('SELECT * FROM kunta_bounty_help WHERE owner=? AND day=? AND closed_at IS NULL');
 const taken=db.prepare('SELECT * FROM kunta_bounty_help WHERE helper=? AND day=? AND closed_at IS NULL');
 const open=db.prepare(`SELECT * FROM kunta_bounty_help WHERE server=? AND day=? AND helper IS NULL
  AND owner<>? AND closed_at IS NULL ORDER BY opened_at,signal`);
 const completed=db.prepare(`SELECT area FROM kunta_bounty_help WHERE helper=? AND day=? AND server=?
  AND victory IS NOT NULL ORDER BY closed_at DESC,rowid DESC LIMIT 1`);
 const cancel=db.prepare('UPDATE kunta_bounty_help SET closed_at=? WHERE signal=? AND closed_at IS NULL');
 const peer=(account,other,server)=>{
  if(!other||!friend(account,other))return null;
  const p=actor(other);
  return p.server===server?p.name:null;
 };
 function desk({account,day,today,server,active,enrolled}){
  if(!enrolled||day!==today)return {mine:null,helping:null,notices:[],latest:null};
  const own=issued.get(account,day),job=taken.get(account,day);
  const show=(row,other)=>{
   if(!row)return null;
   const name=row.server===server&&peer(account,other,server);
   return {signal:row.signal,id:row.area,paused:row.server!==server||!!other&&!name,...(name&&{name})};
  };
  const mine=pending(active,day,own?.area)?show(own,own?.helper):null;
  const helping=show(job,job?.owner);
  const notices=[];
  if(!job)for(const row of open.iterate(server,day,account)){
   const name=peer(account,row.owner,server);
   if(name)notices.push({signal:row.signal,id:row.area,name});
  }
  return {mine,helping,notices,latest:completed.get(account,day,server)?.area??null};
 }
 function change(v,body,receipt,time){
  const {account,day,server,active,help}=v,{id,action,signal}=body;
  if(day!==v.today)fail('DAY','先交还之前的悬赏令。');
  const same=row=>row?.id===id&&row.signal===signal;
  if(action==='announce'){
   if(!pending(active,day,id)||help.mine)fail('ACTIVE','请先接下今天尚未完成的悬赏。');
   receipt.signal=randomUUID();
   db.prepare('INSERT INTO kunta_bounty_help(signal,owner,day,server,area,opened_at) VALUES(?,?,?,?,?,?)')
    .run(receipt.signal,account,day,server,id,time);
  }else if(action==='withdraw'){
   if(!same(help.mine))fail('MINE','这条求助已结束，请刷新。');
   cancel.run(time,signal);receipt.signal=signal;
  }else if(action==='assist'){
   if(help.helping||!help.notices.some(same))fail('GONE','求助已经变化，请刷新悬赏情报。');
   const n=db.prepare(`UPDATE kunta_bounty_help SET helper=?,assignment=?,paired_at=?
    WHERE signal=? AND helper IS NULL AND closed_at IS NULL`).run(account,randomUUID(),time,signal);
   if(n.changes!==1)fail('BUSY','已有好友接下这条求助。');
   receipt.signal=signal;
  }else if(action==='release'){
   if(!same(help.helping))fail('CLOSED','协助已经结束，请刷新。');
   // Publish a fresh reference. An old invitation cannot be reused after a cancellation.
   db.prepare(`UPDATE kunta_bounty_help SET helper=NULL,paired_at=NULL,assignment=NULL,signal=?
    WHERE signal=? AND helper=? AND closed_at IS NULL`).run(randomUUID(),signal,account);
   receipt.signal=signal;
  }else fail('ACTION','请选择有效的协助操作。');
 }
 function bind(account,battle,time){
  const row=taken.get(account,yardDay(time)),t=battle.target;
  if(!row||!t.depth||row.area!==t.id||row.server!==battle.server||!peer(account,row.owner,row.server))return;
  if(pending(read(row.owner)?.bounty,row.day,row.area))
   battle.assist={day:row.day,id:row.area,assignment:row.assignment};
 }
 function finish(account,battle,record,time){
  const day=yardDay(time),target=battle.target;
  if(!target.depth||battle.status!=='won'||battle.enemyHp!==0||!battle.attacks||battle.scene!==target.scene)return;
  if(record.bounty){
   const own=issued.get(account,day);
   if(own)cancel.run(time,own.signal);
  }
  const mark=battle.assist;
  if(!mark||mark.day!==day||mark.id!==target.id)return;
  const row=taken.get(account,day);
  if(!row||row.assignment!==mark.assignment||row.area!==target.id||row.server!==battle.server||
     row.paired_at>battle.startedAt||!peer(account,row.owner,row.server))return;
  const owner=read(row.owner);
  if(!pending(owner?.bounty,day,row.area)||owner.bounty.acceptedAt>row.opened_at)return;
  // Mark the requested capture only. No XP, task proof or automatic payout
  // for the issuer. Their own collection remains a separate desk action.
  const result={id:row.area,day};
  if(!event(row.owner,'bounty-assist',String(day),result,time))fail('REPEAT','悬赏协助已结算，请刷新。');
  db.prepare('UPDATE kunta_bounty_help SET victory=?,closed_at=? WHERE signal=?').run(record.id,time,row.signal);
  owner.bounty.done=true;owner.bounty.assisted=true;
  if(!Number.isSafeInteger(++owner.revision))fail('REVISION','隐卫档案需要核对。');
  write(row.owner,owner);
  record.assist=result;
 }
 return {desk,change,bind,finish};
}
