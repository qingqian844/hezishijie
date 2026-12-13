import {randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {emptyBoard,applyGomokuMove} from './gomoku-rules.mjs';

export const GOMOKU_ROOM_DISCONNECT_MS=90000;
export const GOMOKU_ROOM_WAITING_MS=15*60*1000;
const HISTORY_MS=24*60*60*1000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACCOUNT=/^[1-9]\d{6}$/;
const fail=(status,code,message)=>{throw new ApiError(status,'GOMOKU_ROOM_'+code,message);};
const copy=value=>structuredClone(value);
const shapes={create:['action'],join:['action','code'],ready:['action','roomId','revision','ready'],move:['action','roomId','revision','x','y'],resign:['action','roomId','revision'],leave:['action','roomId','revision']};

function request(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||![Object.prototype,null].includes(Object.getPrototypeOf(body)))fail(400,'FIELDS','房间请求格式无效');
 const keys=typeof body.action==='string'&&Object.hasOwn(shapes,body.action)?shapes[body.action]:null;
 if(!keys)fail(400,'ACTION','请选择有效的房间操作');
 if(Reflect.ownKeys(body).length!==keys.length||Reflect.ownKeys(body).some(key=>!keys.includes(key)))fail(400,'FIELDS','房间请求包含不允许的字段');
 if(body.action==='join'){
  if(typeof body.code!=='string'||!/^\d{6}$/.test(body.code))fail(400,'CODE','请输入六位房间号');
 }else if(body.action!=='create'){
  if(typeof body.roomId!=='string'||!UUID.test(body.roomId)||!Number.isSafeInteger(body.revision)||body.revision<0)fail(400,'REQUEST','房间编号或版本无效');
  if(body.action==='ready'&&typeof body.ready!=='boolean')fail(400,'READY','准备状态必须为布尔值');
  if(body.action==='move'&&(!Number.isInteger(body.x)||!Number.isInteger(body.y)||body.x<0||body.x>14||body.y<0||body.y>14))fail(400,'MOVE','请选择棋盘内的空交叉点');
 }
 return Object.fromEntries(keys.map(key=>[key,body[key]]));
}

/* All methods are synchronous. The caller supplies the shared BEGIN IMMEDIATE
 * transaction and the committed profile reader. Only these two new tables are
 * written; online friend games never enter the solo reward/provider protocol. */
export function createGomokuRoomsStore({db,one,run,transaction,now=Date.now,requireProfile}={}){
 if(!db||[one,run,transaction,now,requireProfile].some(fn=>typeof fn!=='function'))throw new TypeError('Gomoku rooms require SQLite and synchronous profile/transaction callbacks');
 db.exec(`CREATE TABLE IF NOT EXISTS gomoku_rooms(
  id TEXT PRIMARY KEY,code TEXT NOT NULL CHECK(length(code)=6 AND code NOT GLOB '*[^0-9]*'),
  server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),owner TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK(revision>=0),round INTEGER NOT NULL CHECK(round>=1),
  status TEXT NOT NULL CHECK(status IN('waiting','playing','over','closed')),
  state TEXT NOT NULL CHECK(json_valid(state)),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,activity_at INTEGER NOT NULL) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS gomoku_room_live_code ON gomoku_rooms(server,code) WHERE status!='closed';
  CREATE INDEX IF NOT EXISTS gomoku_room_server_status ON gomoku_rooms(server,status,activity_at);
  CREATE TABLE IF NOT EXISTS gomoku_room_members(
  room_id TEXT NOT NULL REFERENCES gomoku_rooms(id) ON DELETE CASCADE,color INTEGER NOT NULL CHECK(color IN(1,2)),
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,name TEXT NOT NULL,
  ready INTEGER NOT NULL DEFAULT 0 CHECK(ready IN(0,1)),active INTEGER NOT NULL DEFAULT 1 CHECK(active IN(0,1)),
  last_seen_at INTEGER NOT NULL,joined_at INTEGER NOT NULL,PRIMARY KEY(room_id,color),UNIQUE(room_id,account)) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS gomoku_room_one_membership ON gomoku_room_members(account) WHERE active=1;
  CREATE INDEX IF NOT EXISTS gomoku_room_member_room ON gomoku_room_members(room_id,active);`);
 function clock(){const time=now();if(!Number.isSafeInteger(time)||time<0||time>253402271999999-HISTORY_MS)fail(503,'CLOCK','房间时钟暂不可用');return time;}
 function actor(account){
  if(typeof account!=='string'||!ACCOUNT.test(account))throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');
  const p=requireProfile(account);if(!p||p.account!==account)throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');
  if(p.scene!=='coffee2'||!Number.isInteger(p.server)||p.server<1||p.server>120)fail(403,'SCOPE','请到同一服务器的咖啡馆2楼进入五子棋密室');
  return p;
 }
 function load(row){return row?{...row,data:JSON.parse(row.state)}:null;}
 function room(id){return load(one('SELECT * FROM gomoku_rooms WHERE id=?',id));}
 function member(account){return one('SELECT * FROM gomoku_room_members WHERE account=? AND active=1',account);}
 function seats(row){return db.prepare('SELECT * FROM gomoku_room_members WHERE room_id=? ORDER BY color').all(row.id);}
 function matches(p,row){return p?.scene==='coffee2'&&p.server===row.server;}
 function save(row,time,{activity=false}={}){
  const old=row.revision;if(old>=Number.MAX_SAFE_INTEGER)fail(409,'REVISION_LIMIT','房间版本已达到上限');
  row.revision++;
  const result=run('UPDATE gomoku_rooms SET revision=?,round=?,status=?,state=?,updated_at=?,activity_at=? WHERE id=? AND revision=?',row.revision,row.round,row.status,JSON.stringify(row.data),time,activity?time:row.activity_at,row.id,old);
  if(Number(result.changes)!==1)fail(409,'STALE','房间已经变化，请重新读取');
  row.updated_at=time;if(activity)row.activity_at=time;
 }
 function resetReady(row){run('UPDATE gomoku_room_members SET ready=0 WHERE room_id=?',row.id);}
 function finish(row,time,winner,reason,{closed=false}={}){
  row.status=closed?'closed':'over';row.data.winner=winner;row.data.winCells=null;row.data.reason=reason;row.data.endedAt=time;
  resetReady(row);if(closed)run('UPDATE gomoku_room_members SET active=0 WHERE room_id=?',row.id);
 }
 function close(row,time,reason='closed'){
  if(row.status!=='over')finish(row,time,null,reason,{closed:true});
  else {row.status='closed';resetReady(row);run('UPDATE gomoku_room_members SET active=0 WHERE room_id=?',row.id);}
 }
 function absent(seat,time){return !seat||!seat.active||time-seat.last_seen_at>GOMOKU_ROOM_DISCONNECT_MS;}
 function cleanupRoom(row,time){
  const members=seats(row),black=members.find(s=>s.color===1),white=members.find(s=>s.color===2);let changed=false;
  if(row.status==='waiting'){
   if(time-row.activity_at>=GOMOKU_ROOM_WAITING_MS||absent(black,time)){close(row,time);changed=true;}
   else if(white&&absent(white,time)){run('DELETE FROM gomoku_room_members WHERE room_id=? AND color=2',row.id);resetReady(row);changed=true;}
  }else if(row.status==='playing'){
   const a=absent(black,time),b=absent(white,time);
   if(a||b){finish(row,time,a&&b?null:a?2:1,'disconnect',{closed:a&&b});changed=true;}
  }else if(row.status==='over'&&time-row.data.endedAt>=GOMOKU_ROOM_WAITING_MS){close(row,time);changed=true;}
  if(changed)save(row,time);return changed;
 }
 function cleanup(server,time){
  // Per-server indexed lazy cleanup; no room timers or process-local authority.
  const rows=db.prepare("SELECT * FROM gomoku_rooms WHERE server=? AND status!='closed'").all(server);
  for(const raw of rows)cleanupRoom(load(raw),time);
  run("DELETE FROM gomoku_rooms WHERE server=? AND status='closed' AND updated_at<?",server,time-HISTORY_MS);
 }
 function touch(p,row,time){
  run('UPDATE gomoku_room_members SET last_seen_at=?,name=? WHERE room_id=? AND account=? AND active=1',time,p.name,row.id,p.account);
 }
 function snapshot(row,account,time,formerColor){
  if(!row)return null;const members=seats(row),you=members.find(s=>s.account===account)?.color??formerColor;
  if(you!==1&&you!==2)throw new TypeError('Only room members receive a Gomoku room snapshot');
  const s=row.data;
  return {id:row.id,code:row.code,revision:row.revision,round:row.round,status:row.status,owner:row.owner,you,
   seats:[1,2].map(color=>{const seat=members.find(v=>v.color===color);return seat?{account:seat.account,name:seat.name,color,ready:!!seat.ready,connected:!absent(seat,time)}:null;}),
   board:copy(s.board),history:copy(s.history),turn:s.turn,winner:s.winner,winCells:copy(s.winCells),reason:s.reason,startedAt:s.startedAt,endedAt:s.endedAt};
 }
 function lobby(server){
  // A filled waiting room is not joinable. Its members still receive its own snapshot.
  return db.prepare(`SELECT r.id,r.code,m.name AS ownerName,COUNT(s.color) AS players,r.status FROM gomoku_rooms r
   JOIN gomoku_room_members m ON m.room_id=r.id AND m.color=1 AND m.active=1
   JOIN gomoku_room_members s ON s.room_id=r.id AND s.active=1
   WHERE r.server=? AND r.status='waiting' GROUP BY r.id HAVING COUNT(s.color)<2 ORDER BY r.created_at,r.id LIMIT 20`).all(server).map(row=>({...row,players:Number(row.players)}));
 }
 function response(p,time,row=null,formerColor){return {room:snapshot(row,p.account,time,formerColor),rooms:lobby(p.server),serverTime:time,disconnectGraceMs:GOMOKU_ROOM_DISCONNECT_MS};}
 function current(p,time){
  const m=member(p.account);if(!m)return null;const row=room(m.room_id);
  if(!row||row.status==='closed')return null;
  if(!matches(p,row))fail(403,'SCOPE','你已离开这个房间所在的服务器或场景');
  touch(p,row,time);return row;
 }
 function getGomokuRooms(account){return transaction(()=>{const p=actor(account),time=clock();cleanup(p.server,time);return response(p,time,current(p,time));});}
 function freshState(){return {board:emptyBoard(),history:[],turn:1,winner:null,winCells:null,reason:null,startedAt:null,endedAt:null};}
 function create(p,time){
  const existing=current(p,time);if(existing)return existing;
  let code=null;
  for(let attempt=0;attempt<40;attempt++){const candidate=String(randomInt(100000,1000000));if(!one("SELECT 1 FROM gomoku_rooms WHERE server=? AND code=? AND status!='closed'",p.server,candidate)){code=candidate;break;}}
  if(code===null)fail(503,'CODE_BUSY','暂时无法分配房间号，请稍后再试');
  const id=randomUUID();run("INSERT INTO gomoku_rooms(id,code,server,owner,revision,round,status,state,created_at,updated_at,activity_at) VALUES(?,?,?,?,0,1,'waiting',?,?,?,?)",id,code,p.server,p.account,JSON.stringify(freshState()),time,time,time);
  run('INSERT INTO gomoku_room_members(room_id,color,account,name,last_seen_at,joined_at) VALUES(?,1,?,?,?,?)',id,p.account,p.name,time,time);return room(id);
 }
 function join(p,body,time){
  const row=load(one("SELECT * FROM gomoku_rooms WHERE server=? AND code=? AND status!='closed'",p.server,body.code));
  if(!row)fail(404,'NOT_FOUND','这个服务器没有可加入的房间');
  if(row.owner===p.account)fail(409,'SELF','你已经是这个房间的房主');
  if(member(p.account))fail(409,'MEMBERSHIP','请先离开当前房间');
  if(row.status!=='waiting'||seats(row).some(s=>s.color===2&&s.active))fail(409,'FULL','这个房间已有两位玩家或已经开始');
  run('DELETE FROM gomoku_room_members WHERE room_id=? AND color=2',row.id);
  run('INSERT INTO gomoku_room_members(room_id,color,account,name,last_seen_at,joined_at) VALUES(?,2,?,?,?,?)',row.id,p.account,p.name,time,time);
  resetReady(row);save(row,time,{activity:true});return row;
 }
 function playAction(p,body,time){
  const m=member(p.account);
  // An exact old-room leave cannot touch a later membership, even with an old revision.
  if(body.action==='leave'&&(!m||m.room_id!==body.roomId))return {row:current(p,time)};
  if(!m||m.room_id!==body.roomId)fail(403,'MEMBERSHIP','你不是这个房间的成员');
  const row=room(m.room_id);if(!row||!matches(p,row))fail(403,'SCOPE','你已离开这个房间所在的服务器或场景');
  if(row.revision!==body.revision)fail(409,'STALE','房间已经变化，请重新读取');
  touch(p,row,time);
  if(body.action==='leave'){
   if(row.status==='playing')finish(row,time,3-m.color,'left');
   if(row.status==='waiting'&&m.color===2){run('DELETE FROM gomoku_room_members WHERE room_id=? AND color=2',row.id);resetReady(row);}
   else if(row.status==='waiting'){close(row,time);}
   else {run('UPDATE gomoku_room_members SET active=0,ready=0 WHERE room_id=? AND account=?',row.id,p.account);if(!seats(row).some(s=>s.active))close(row,time);}
   save(row,time,{activity:true});return {row:row.status==='closed'?row:null,formerColor:m.color};
  }
  if(body.action==='ready'){
   if(!['waiting','over'].includes(row.status))fail(409,'READY','只能在等待或终局后准备下一局');
   const members=seats(row).filter(s=>s.active);
   if(members.length!==2&&row.status==='over')fail(409,'MEMBERSHIP','对方已离开，请离开房间后重新创建');
   if(!!m.ready===body.ready)return {row};
   run('UPDATE gomoku_room_members SET ready=? WHERE room_id=? AND account=?',Number(body.ready),row.id,p.account);
   if(members.length===2&&members.every(s=>s.account===p.account?body.ready:!!s.ready)){
    if(members.some(s=>absent(s,time)))fail(409,'OFFLINE','请等待两位玩家都回到房间');
    if(row.status==='over'){if(row.round>=Number.MAX_SAFE_INTEGER)fail(409,'REVISION_LIMIT','房间回合已达到上限');row.round++;}
    row.status='playing';row.data=freshState();row.data.startedAt=time;resetReady(row);
   }
   save(row,time,{activity:true});return {row};
  }
  if(row.status!=='playing')fail(409,'FINISHED','本局尚未开始或已经结束');
  if(body.action==='resign')finish(row,time,3-m.color,'resign');
  else {
   if(row.data.turn!==m.color)fail(409,'TURN','请等待对方落子');
   if(row.data.board[body.y][body.x]!==0)fail(409,'MOVE','这里已经有棋子');
   const s=row.data,result=applyGomokuMove(s.board,body.x,body.y,m.color);
   s.board=result.board;s.turn=result.turn;s.history.push({x:body.x,y:body.y,color:m.color});
   if(result.winner!==null){finish(row,time,result.winner,result.winner===0?'draw':'five');s.winCells=result.winCells;}
  }
  save(row,time,{activity:true});return {row};
 }
 function actGomokuRoom(account,input,{draining=false}={}){
  const body=request(input);
  const result=transaction(()=>{
   const p=actor(account),time=clock();cleanup(p.server,time);
   // Commit cleanup even when a valid but stale action receives a safe error.
   // The savepoint keeps every rejected action's own writes atomic.
   db.exec('SAVEPOINT gomoku_room_action');
   try {
    if(draining&&['create','join','ready'].includes(body.action))fail(503,'DRAINING','服务器正在维护，请稍后创建、加入或准备');
    const outcome=body.action==='create'?{row:create(p,time)}:body.action==='join'?{row:join(p,body,time)}:playAction(p,body,time);
    const value=response(p,time,outcome.row,outcome.formerColor);db.exec('RELEASE gomoku_room_action');return {value};
   }catch(error){db.exec('ROLLBACK TO gomoku_room_action;RELEASE gomoku_room_action');if(error instanceof ApiError)return {error};throw error;}
  });
  if(result.error)throw result.error;return result.value;
 }
 function onGomokuRoomsScopeChanged(profile){
  if(!profile||typeof profile.account!=='string')return false;
  return transaction(()=>{
   let m=member(profile.account);if(!m)return false;let row=room(m.room_id);if(!row)return false;
   // Read the saved profile: a supplied/stale object cannot assert departure.
   const actual=requireProfile(profile.account);if(matches(actual,row))return false;
   const time=clock(),expired=cleanupRoom(row,time);
   // A location write can be the first event after a deadline. Settle that
   // earlier outcome first, then re-read membership before considering leave.
   m=member(profile.account);row=room(row.id);if(!m||m.room_id!==row.id)return expired;
   if(row.status==='playing')finish(row,time,3-m.color,'scope_changed');
   if(row.status==='waiting'&&m.color===2){run('DELETE FROM gomoku_room_members WHERE room_id=? AND color=2',row.id);resetReady(row);}
   else if(row.status==='waiting')close(row,time);
   else {run('UPDATE gomoku_room_members SET active=0,ready=0 WHERE room_id=? AND account=?',row.id,m.account);if(!seats(row).some(s=>s.active))close(row,time);}
   save(row,time);return true;
  });
 }
 return {getGomokuRooms,actGomokuRoom,onGomokuRoomsScopeChanged};
}
