import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {Worker} from 'node:worker_threads';
import {randomUUID} from 'node:crypto';
import {ApiError} from '../server/auth.mjs';
import {createGomokuRoomsStore,GOMOKU_ROOM_DISCONNECT_MS,GOMOKU_ROOM_WAITING_MS} from '../server/gomoku-rooms.mjs';
import {createGomokuStore} from '../server/gomoku-store.mjs';

const A='8765432',B='8765433',C='8765434',D='8765435';
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'box-gomoku-rooms-')),filename=join(dir,'rooms.sqlite'),handles=[],workers=[];
 let time=2000000000000,collisions=0;
 function open(){
  const db=new DatabaseSync(filename,{timeout:5000});handles.push(db);
  db.exec('PRAGMA journal_mode=WAL;PRAGMA foreign_keys=ON;CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,profile TEXT NOT NULL CHECK(json_valid(profile))) STRICT;');
  for(const [index,account] of [A,B,C,D].entries()){
   const p={account,name:['甲方','乙方','丙方','丁方'][index],server:1,scene:'coffee2',x:512,y:400,coins:3000,bankCoins:99,inventory:{caps:[['no7','帽子',0,'Infinity']],spirits:[{id:'real-spirit',instanceId:'retained-real-uuid'}]},outfit:{hat:'no7'}};
   db.prepare('INSERT OR IGNORE INTO users VALUES(?,?)').run(account,JSON.stringify(p));
  }
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  let depth=0;
  const transaction=fn=>{if(depth)return fn();db.exec('BEGIN IMMEDIATE');depth++;try{const value=fn();db.exec('COMMIT');return value;}catch(error){db.exec('ROLLBACK');throw error;}finally{depth--;}};
  const requireProfile=account=>{const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','no account');return JSON.parse(row.profile);};
  const store=createGomokuRoomsStore({db,one,run,transaction,now:()=>time,requireProfile});
  return {db,store,one,run,transaction,requireProfile};
 }
 let current=open();
 t.after(async()=>{await Promise.all(workers.map(w=>w.terminate()));for(const db of handles)if(db.isOpen)db.close();const target=resolve(dir);assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-gomoku-rooms-'));rmSync(target,{recursive:true,force:true});});
 return {get s(){return current.store;},get db(){return current.db;},filename,workers,now:()=>time,advance:n=>{time+=n;},profile:account=>current.requireProfile(account),
  update(account,patch,{hook=true}={}){return current.transaction(()=>{const p={...current.requireProfile(account),...patch};current.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);return hook?current.store.onGomokuRoomsScopeChanged(p):false;});},
  hook:p=>current.store.onGomokuRoomsScopeChanged(p),fork:open,reopen(){current.db.close();current=open();},
  old(){return createGomokuStore({...current,now:()=>time,award(){throw Error('Online rooms must never use an old game reward callback');}});},
  collisionStore(existingCode){return createGomokuRoomsStore({...current,now:()=>time,one(sql,...args){
   if(sql.startsWith('SELECT 1 FROM gomoku_rooms WHERE server=')&&collisions++===0){
    // Reserve the randomly proposed code in real SQLite before its availability
    // query. The first candidate is genuinely occupied without controlling RNG.
    const original=current.one("SELECT * FROM gomoku_rooms WHERE server=? AND code=? AND status='waiting'",args[0],existingCode),id=randomUUID();assert.ok(original);
    current.run("INSERT INTO gomoku_rooms(id,code,server,owner,revision,round,status,state,created_at,updated_at,activity_at) VALUES(?,?,?,?,0,1,'waiting',?,?,?,?)",id,args[1],args[0],C,original.state,time,time,time);
    current.run('INSERT INTO gomoku_room_members(room_id,color,account,name,last_seen_at,joined_at) VALUES(?,1,?,?,?,?)',id,C,current.requireProfile(C).name,time,time);
   }
   return current.one(sql,...args);
  }});},
  get collisions(){return collisions;}};
}
function failure(fn,status,code){assert.throws(fn,error=>error instanceof ApiError&&error.status===status&&(!code||error.code===code));}
const create=(f,a=A)=>f.s.actGomokuRoom(a,{action:'create'}).room;
const joinRoom=(f,r,a=B)=>f.s.actGomokuRoom(a,{action:'join',code:r.code}).room;
const act=(f,r,name,extra={},a=A)=>f.s.actGomokuRoom(a,{action:name,roomId:r.id,revision:r.revision,...extra}).room;
function playing(f){let r=create(f);r=joinRoom(f,r);r=act(f,r,'ready',{ready:true});r=act(f,r,'ready',{ready:true},B);assert.equal(r.status,'playing');return r;}
function win(f){let r=playing(f);for(let x=0;x<4;x++){r=act(f,r,'move',{x,y:0});r=act(f,r,'move',{x,y:1},B);}return act(f,r,'move',{x:4,y:0});}
async function worker(t,f){
 const w=new Worker(new URL('./gomoku-rooms-race-worker.mjs',import.meta.url),{workerData:{filename:f.filename,time:f.now()}});f.workers.push(w);
 await new Promise((resolve,reject)=>{w.once('message',value=>value.ready?resolve():reject(Error('Worker did not initialize')));w.once('error',reject);});
 return (account,body)=>new Promise((resolve,reject)=>{w.once('message',resolve);w.once('error',reject);w.postMessage({account,body});});
}

test('distinct accounts, exact DTO, private board, one membership and actual server/scene scope',t=>{
 const f=fixture(t);assert.deepEqual(f.s.getGomokuRooms(A),{room:null,rooms:[],serverTime:f.now(),disconnectGraceMs:90000});
 let r=create(f);assert.match(r.id,/^[a-f0-9-]{36}$/);assert.match(r.code,/^\d{6}$/);assert.equal(r.owner,A);assert.equal(r.you,1);assert.equal(r.revision,0);assert.equal(r.round,1);
 assert.deepEqual(Object.keys(r).sort(),['id','code','revision','round','status','owner','you','seats','board','history','turn','winner','winCells','reason','startedAt','endedAt'].sort());
 assert.deepEqual(Object.keys(r.seats[0]).sort(),['account','name','color','ready','connected'].sort());assert.equal(r.seats[1],null);assert.equal(r.board.length,15);assert.ok(r.board.every(row=>row.length===15&&row.every(n=>n===0)));
 assert.equal(create(f).id,r.id);failure(()=>joinRoom(f,r,A),409,'GOMOKU_ROOM_SELF');
 const lobby=f.s.getGomokuRooms(B);assert.equal(lobby.room,null);assert.deepEqual(lobby.rooms,[{id:r.id,code:r.code,ownerName:'甲方',players:1,status:'waiting'}]);
 assert.equal(JSON.stringify(lobby).includes('board'),false);f.update(C,{server:2});assert.deepEqual(f.s.getGomokuRooms(C).rooms,[]);failure(()=>joinRoom(f,r,C),404);
 f.update(D,{scene:'cafe2'});failure(()=>f.s.getGomokuRooms(D),403,'GOMOKU_ROOM_SCOPE');failure(()=>create(f,D),403);f.update(D,{scene:'coffee2'});
 r=joinRoom(f,r);assert.equal(r.you,2);assert.equal(r.seats[1].account,B);assert.equal(r.seats[1].color,2);failure(()=>joinRoom(f,r,C),404);failure(()=>joinRoom(f,r,D),409,'GOMOKU_ROOM_FULL');
 const other=create(f,D);failure(()=>joinRoom(f,r,D),409,'GOMOKU_ROOM_MEMBERSHIP');assert.equal(f.s.getGomokuRooms(D).room.id,other.id);
 assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM gomoku_room_members WHERE active=1 AND account=?').get(A).n,1);
});

test('only both ready start; heartbeat is not a gameplay revision; turn, bounds, duplicates and stale CAS',t=>{
 const f=fixture(t);let r=create(f);r=act(f,r,'ready',{ready:true});assert.equal(r.status,'waiting');r=joinRoom(f,r);assert.equal(r.seats[0].ready,false);
 const before=r.revision;f.advance(1000);assert.equal(f.s.getGomokuRooms(A).room.revision,before);assert.equal(f.s.getGomokuRooms(B).room.revision,before);
 r=act(f,r,'ready',{ready:true});assert.equal(r.status,'waiting');failure(()=>act(f,r,'move',{x:7,y:7}),409,'GOMOKU_ROOM_FINISHED');
 r=act(f,r,'ready',{ready:true},B);assert.equal(r.status,'playing');assert.equal(r.turn,1);assert.equal(r.startedAt,f.now());assert.ok(r.seats.every(s=>s.ready===false));
 failure(()=>act(f,r,'move',{x:7,y:7},B),409,'GOMOKU_ROOM_TURN');failure(()=>act(f,r,'move',{x:-1,y:0}),400);failure(()=>act(f,r,'move',{x:0.5,y:0}),400);
 const stale=r;r=act(f,r,'move',{x:7,y:7});assert.equal(r.turn,2);failure(()=>act(f,stale,'move',{x:8,y:7}),409,'GOMOKU_ROOM_STALE');
 failure(()=>act(f,r,'move',{x:7,y:7},B),409,'GOMOKU_ROOM_MOVE');failure(()=>act(f,r,'move',{x:8,y:7}),409,'GOMOKU_ROOM_TURN');
 r=act(f,r,'move',{x:8,y:7},B);assert.deepEqual(r.history,[{x:7,y:7,color:1},{x:8,y:7,color:2}]);
 const a=f.s.getGomokuRooms(A).room,b=f.s.getGomokuRooms(B).room;assert.deepEqual(a.board,b.board);assert.equal(a.revision,b.revision);assert.equal(a.you,1);assert.equal(b.you,2);
 a.board[7][7]=0;a.history.length=0;assert.equal(f.s.getGomokuRooms(A).room.board[7][7],1);
});

test('real worker-thread SQLite joins serialize to one white seat; stale concurrent move is rejected',async t=>{
 const f=fixture(t);let r=create(f);const a=await worker(t,f),b=await worker(t,f);
 const joined=await Promise.all([a(B,{action:'join',code:r.code}),b(C,{action:'join',code:r.code})]);assert.equal(joined.filter(x=>x.ok).length,1);assert.equal(joined.filter(x=>!x.ok&&x.status===409).length,1);
 const white=joined[0].ok?B:C;r=f.s.getGomokuRooms(A).room;assert.equal(r.seats[1].account,white);
 r=act(f,r,'ready',{ready:true});r=act(f,r,'ready',{ready:true},white);
 const body={action:'move',roomId:r.id,revision:r.revision,x:7,y:7};
 const moved=await Promise.all([a(A,body),b(A,{...body,x:8})]);assert.equal(moved.filter(x=>x.ok).length,1);assert.equal(moved.filter(x=>!x.ok&&x.code==='GOMOKU_ROOM_STALE').length,1);
 assert.equal(f.s.getGomokuRooms(A).room.history.length,1);
});

test('server five-in-row, post-end lock and both-player ready advance exactly one fresh round',t=>{
 const f=fixture(t);let r=win(f);assert.equal(r.status,'over');assert.equal(r.winner,1);assert.equal(r.reason,'five');assert.deepEqual(r.winCells,[[0,0],[1,0],[2,0],[3,0],[4,0]]);assert.equal(r.endedAt,f.now());
 failure(()=>act(f,r,'move',{x:9,y:9},B),409,'GOMOKU_ROOM_FINISHED');failure(()=>act(f,r,'resign',{},B),409);
 const ended=r;r=act(f,r,'ready',{ready:true});assert.equal(r.round,1);assert.equal(r.history.length,9);assert.equal(r.status,'over');assert.equal(act(f,r,'ready',{ready:true}).revision,r.revision);
 failure(()=>act(f,ended,'ready',{ready:true},B),409,'GOMOKU_ROOM_STALE');r=act(f,r,'ready',{ready:false});assert.equal(r.seats[0].ready,false);
 r=act(f,r,'ready',{ready:true},B);assert.equal(r.status,'over');r=act(f,r,'ready',{ready:true});assert.equal(r.round,2);assert.equal(r.status,'playing');assert.equal(r.history.length,0);assert.equal(r.turn,1);assert.equal(r.winner,null);assert.equal(r.reason,null);assert.equal(r.winCells,null);assert.equal(r.endedAt,null);
 failure(()=>act(f,ended,'leave'),409,'GOMOKU_ROOM_STALE');assert.equal(f.s.getGomokuRooms(A).room.round,2);
 for(const [index,x] of [0,1,2,4,5].entries()){r=act(f,r,'move',{x,y:0});r=act(f,r,'move',{x:index*2,y:2},B);}
 r=act(f,r,'move',{x:3,y:0});assert.equal(r.reason,'five');assert.equal(r.winner,1);assert.equal(r.winCells.length,6);
});

test('225 legal alternating moves use the shared draw rules with zero account reward',t=>{
 const f=fixture(t);let r=playing(f);const sides=[[],[]];for(let y=0;y<15;y++)for(let x=0;x<15;x++)sides[(Math.floor(x/2)+y)%2].push({x,y});
 for(let n=0;n<225;n++)r=act(f,r,'move',sides[n%2].shift(),n%2?B:A);
 assert.equal(r.status,'over');assert.equal(r.winner,0);assert.equal(r.reason,'draw');assert.equal(r.history.length,225);assert.equal(r.winCells,null);assert.equal(f.profile(A).coins,3000);assert.equal(f.profile(B).coins,3000);
});

test('resign keeps rematch membership; playing leave forfeits and exact old leave cannot affect newer room',t=>{
 const f=fixture(t);let r=playing(f);r=act(f,r,'resign',{},B);assert.equal(r.winner,1);assert.equal(r.reason,'resign');assert.equal(f.s.getGomokuRooms(B).room.id,r.id);
 r=act(f,r,'ready',{ready:true});r=act(f,r,'ready',{ready:true},B);assert.equal(act(f,r,'leave',{},B),null);r=f.s.getGomokuRooms(A).room;assert.equal(r.status,'over');assert.equal(r.winner,1);assert.equal(r.reason,'left');assert.equal(r.seats[1].connected,false);
 assert.equal(f.s.getGomokuRooms(B).room,null);assert.equal(f.s.getGomokuRooms(A).room.id,r.id);failure(()=>act(f,r,'ready',{ready:true}),409,'GOMOKU_ROOM_MEMBERSHIP');
 const newer=create(f,B);const returned=f.s.actGomokuRoom(B,{action:'leave',roomId:r.id,revision:0}).room;assert.equal(returned.id,newer.id);assert.equal(returned.revision,newer.revision);
 act(f,r,'leave');assert.equal(f.s.getGomokuRooms(A).room,null);assert.equal(f.db.prepare('SELECT status FROM gomoku_rooms WHERE id=?').get(r.id).status,'closed');
});

test('waiting joiner leave frees white seat and owner leave closes without trapping either account',t=>{
 const f=fixture(t);let r=create(f);r=joinRoom(f,r);r=act(f,r,'ready',{ready:true});assert.equal(act(f,r,'leave',{},B),null);r=f.s.getGomokuRooms(A).room;assert.equal(r.status,'waiting');assert.equal(r.you,1);assert.equal(r.seats[1],null);assert.equal(r.seats[0].ready,false);
 r=joinRoom(f,r,C);assert.equal(r.seats[1].account,C);r=act(f,r,'leave');assert.equal(r.status,'closed');assert.equal(r.reason,'closed');assert.equal(f.s.getGomokuRooms(A).room,null);assert.equal(f.s.getGomokuRooms(C).room,null);
 assert.notEqual(create(f,C).id,r.id);
});

test('90-second disconnect boundary awards one opponent, keeps resumable terminal, both absent close',t=>{
 const f=fixture(t);let r=playing(f);f.advance(45000);assert.equal(f.s.getGomokuRooms(A).room.status,'playing');f.advance(45000);assert.equal(f.s.getGomokuRooms(A).room.status,'playing');
 f.advance(1);r=f.s.getGomokuRooms(A).room;assert.equal(r.status,'over');assert.equal(r.winner,1);assert.equal(r.reason,'disconnect');assert.equal(r.seats[1].connected,false);
 r=f.s.getGomokuRooms(B).room;assert.equal(r.status,'over');assert.equal(r.seats[1].connected,true);r=act(f,r,'ready',{ready:true});r=act(f,r,'ready',{ready:true},B);assert.equal(r.status,'playing');
 f.advance(GOMOKU_ROOM_DISCONNECT_MS+1);assert.equal(f.s.getGomokuRooms(A).room,null);const closed=f.db.prepare('SELECT status,state FROM gomoku_rooms WHERE id=?').get(r.id);assert.equal(closed.status,'closed');assert.equal(JSON.parse(closed.state).winner,null);assert.equal(JSON.parse(closed.state).reason,'disconnect');
});

test('cleanup is committed even when a stale action rejects after its disconnect grace',t=>{
 const f=fixture(t);const r=playing(f);f.advance(45000);f.s.getGomokuRooms(A);f.advance(45001);
 failure(()=>act(f,r,'move',{x:7,y:7}),409,'GOMOKU_ROOM_STALE');const saved=f.db.prepare('SELECT status,state FROM gomoku_rooms WHERE id=?').get(r.id);assert.equal(saved.status,'over');assert.equal(JSON.parse(saved.state).winner,1);
});

test('waiting disconnect frees joiner, owner disconnect closes, heartbeat alone cannot extend 15-minute idle',t=>{
 const f=fixture(t);let r=create(f);r=joinRoom(f,r);f.advance(45000);f.s.getGomokuRooms(A);f.advance(45001);r=f.s.getGomokuRooms(A).room;assert.equal(r.seats[1],null);assert.equal(r.status,'waiting');assert.equal(f.s.getGomokuRooms(B).room,null);
 r=joinRoom(f,r,B);f.advance(45000);f.s.getGomokuRooms(B);f.advance(45001);assert.equal(f.s.getGomokuRooms(B).room,null);
 r=create(f);for(let i=0;i<14;i++){f.advance(60000);assert.equal(f.s.getGomokuRooms(A).room.id,r.id);}f.advance(60000);assert.equal(f.s.getGomokuRooms(A).room,null);
});

test('ended membership has an absolute bounded lifetime even while polling and closed history expires',t=>{
 const f=fixture(t);let r=playing(f);r=act(f,r,'resign');f.advance(GOMOKU_ROOM_WAITING_MS-1);assert.equal(f.s.getGomokuRooms(A).room.status,'over');f.advance(1);assert.equal(f.s.getGomokuRooms(A).room,null);assert.equal(f.s.getGomokuRooms(B).room,null);
 f.advance(24*60*60*1000+1);f.s.getGomokuRooms(C);assert.equal(f.db.prepare('SELECT id FROM gomoku_rooms WHERE id=?').get(r.id),undefined);
});

test('an offline opponent cannot be carried into a rematch by an old ready flag',t=>{
 const f=fixture(t);let r=playing(f);r=act(f,r,'resign');r=act(f,r,'ready',{ready:true},B);const revision=r.revision;
 f.advance(GOMOKU_ROOM_DISCONNECT_MS+1);r=f.s.getGomokuRooms(A).room;assert.equal(r.seats[1].ready,true);assert.equal(r.seats[1].connected,false);
 failure(()=>act(f,r,'ready',{ready:true}),409,'GOMOKU_ROOM_OFFLINE');r=f.s.getGomokuRooms(A).room;assert.equal(r.seats[0].ready,false);assert.equal(r.seats[1].ready,true);assert.equal(r.revision,revision);
 f.s.getGomokuRooms(B);r=act(f,r,'ready',{ready:true});assert.equal(r.status,'playing');assert.equal(r.round,2);
});

test('scope hook reads committed profile, ignores coordinates/stale objects, actual departures forfeit atomically',t=>{
 const f=fixture(t);let r=playing(f);const revision=r.revision;
 assert.equal(f.hook({...f.profile(A),scene:'7',server:2}),false);assert.equal(f.update(A,{x:777,y:123,name:'新名字'}),false);assert.equal(f.s.getGomokuRooms(A).room.revision,revision);
 assert.equal(f.update(A,{scene:'7'}),true);failure(()=>f.s.getGomokuRooms(A),403);r=f.s.getGomokuRooms(B).room;assert.equal(r.winner,2);assert.equal(r.reason,'scope_changed');assert.equal(r.status,'over');assert.equal(r.seats[0].connected,false);
 f.update(A,{scene:'coffee2'});assert.equal(f.s.getGomokuRooms(A).room,null);create(f,A);
 f.update(C,{server:3});let wait=create(f,C);f.update(D,{server:3});wait=joinRoom(f,wait,D);assert.equal(f.update(D,{server:4}),true);assert.equal(f.s.getGomokuRooms(C).room.seats[1],null);assert.equal(f.update(C,{scene:'7'}),true);
 f.update(C,{scene:'coffee2'});assert.equal(f.s.getGomokuRooms(C).room,null);
});

test('scope departure first honors already-expired disconnect deadlines and never rewrites settled outcomes',t=>{
 for(const state of ['both-absent','leaving-player-fresh','opponent-fresh']){
  const f=fixture(t),r=playing(f);f.advance(45000);
  if(state==='leaving-player-fresh')f.s.getGomokuRooms(A);
  if(state==='opponent-fresh')f.s.getGomokuRooms(B);
  f.advance(45001);assert.equal(f.update(A,{scene:'7'}),true);
  const saved=f.db.prepare('SELECT status,state FROM gomoku_rooms WHERE id=?').get(r.id),data=JSON.parse(saved.state);
  assert.equal(saved.status,state==='both-absent'?'closed':'over',state);assert.equal(data.winner,state==='both-absent'?null:state==='leaving-player-fresh'?1:2,state);assert.equal(data.reason,'disconnect',state);
  if(state==='both-absent')assert.equal(f.s.getGomokuRooms(B).room,null);else assert.equal(f.s.getGomokuRooms(B).room.winner,data.winner);
 }
 const f=fixture(t);let r=playing(f);r=act(f,r,'resign',{},B);f.update(B,{server:2});f.update(A,{scene:'7'});
 const saved=f.db.prepare('SELECT status,state FROM gomoku_rooms WHERE id=?').get(r.id),data=JSON.parse(saved.state);assert.equal(saved.status,'closed');assert.equal(data.winner,1);assert.equal(data.reason,'resign');
});

test('refresh/reopen same SQLite retains board, ready, member timestamps and CAS across handles',t=>{
 const f=fixture(t);let r=playing(f);r=act(f,r,'move',{x:7,y:7});const before=f.s.getGomokuRooms(A).room;f.reopen();assert.deepEqual(f.s.getGomokuRooms(A).room,before);
 const other=f.fork();let next=other.store.actGomokuRoom(B,{action:'move',roomId:r.id,revision:r.revision,x:8,y:7}).room;failure(()=>act(f,r,'move',{x:9,y:7},B),409,'GOMOKU_ROOM_STALE');assert.deepEqual(f.s.getGomokuRooms(B).room.board,next.board);
 next=act(f,next,'resign');next=act(f,next,'ready',{ready:true});f.reopen();assert.equal(f.s.getGomokuRooms(A).room.seats[0].ready,true);assert.equal(f.s.getGomokuRooms(A).room.round,1);
});

test('strict action fields, malformed shapes and caller scope assertions never become authority',t=>{
 const f=fixture(t);const r=create(f);
 for(const body of [null,[],Object.create({action:'create'}),{action:null},{action:{toString:{}}},{action:'undo',roomId:r.id,revision:r.revision},{action:'create',server:2},{action:'create',account:B},{action:'join',code:123456},{action:'join',code:'12345x'},{action:'ready',roomId:r.id,revision:0,ready:1},{action:'move',roomId:'bad',revision:0,x:0,y:0},{action:'leave',roomId:r.id,revision:-1}])failure(()=>f.s.actGomokuRoom(A,body),400);
 for(const field of ['board','color','winner','account','score','reward','server','scene','now','round','name'])failure(()=>f.s.actGomokuRoom(A,{action:'move',roomId:r.id,revision:r.revision,x:7,y:7,[field]:1}),400,'GOMOKU_ROOM_FIELDS');
 const symbolBody={action:'create',[Symbol('hidden')]:1};failure(()=>f.s.actGomokuRoom(A,symbolBody),400);failure(()=>create(f,'123'),404);assert.equal(f.s.getGomokuRooms(A).room.revision,r.revision);
});

test('deployment drain rejects create/join/ready while an existing valid move/resign/leave may complete',t=>{
 const f=fixture(t);let r=playing(f);const drain=body=>f.s.actGomokuRoom(A,body,{draining:true});
 failure(()=>drain({action:'create'}),503,'GOMOKU_ROOM_DRAINING');failure(()=>f.s.actGomokuRoom(C,{action:'join',code:r.code},{draining:true}),503);failure(()=>drain({action:'ready',roomId:r.id,revision:r.revision,ready:true}),503);
 r=drain({action:'move',roomId:r.id,revision:r.revision,x:7,y:7}).room;assert.equal(r.history.length,1);r=drain({action:'resign',roomId:r.id,revision:r.revision}).room;assert.equal(r.winner,2);assert.equal(drain({action:'leave',roomId:r.id,revision:r.revision}).room,null);assert.equal(f.s.getGomokuRooms(B).room.reason,'resign');
});

test('code collision check retries; lobby is bounded, server-local and only includes joinable waiting rooms',t=>{
 const f=fixture(t);const original=create(f);const store=f.collisionStore(original.code);const other=store.actGomokuRoom(B,{action:'create'}).room;assert.ok(f.collisions>=2);assert.notEqual(other.code,original.code);const collision=f.s.getGomokuRooms(C).room;assert.notEqual(collision.code,other.code);act(f,collision,'leave',{},C);
 for(let index=0;index<24;index++){
  const account=String(7000000+index),p={...f.profile(C),account,name:'玩家'};f.db.prepare('INSERT INTO users VALUES(?,?)').run(account,JSON.stringify(p));f.s.actGomokuRoom(account,{action:'create'});
 }
 assert.equal(f.s.getGomokuRooms(C).rooms.length,20);assert.ok(f.s.getGomokuRooms(C).rooms.every(s=>Object.keys(s).length===5&&s.players===1&&s.status==='waiting'));
 joinRoom(f,original,C);assert.equal(f.s.getGomokuRooms(D).rooms.some(row=>row.id===original.id),false);
});

test('online lifecycle never writes profiles, coins, inventory, sessions, rewards or old AI game state',t=>{
 const f=fixture(t),old=f.old();let g=old.actGomoku(A,{action:'start',mode:'ai',human:1}).gomoku;g=old.actGomoku(A,{action:'move',gameId:g.id,revision:g.revision,x:7,y:7}).gomoku;
 f.db.exec("CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,account TEXT);CREATE TABLE claims(account TEXT,claim TEXT);INSERT INTO sessions VALUES('retained-secret-placeholder','8765432');INSERT INTO claims VALUES('8765432','old-claim');");
 const legacy=()=>Object.fromEntries(['users','gomoku_games','sessions','claims'].map(table=>[table,f.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));const before=legacy();
 let r=win(f);r=act(f,r,'ready',{ready:true});r=act(f,r,'ready',{ready:true},B);r=act(f,r,'resign',{},B);assert.equal(act(f,r,'leave'),null);r=f.s.getGomokuRooms(B).room;act(f,r,'leave',{},B);
 assert.deepEqual(legacy(),before);assert.deepEqual(old.getGomoku(A).gomoku,g);assert.equal(JSON.stringify(f.s.getGomokuRooms(C)).includes('retained-secret'),false);
});
