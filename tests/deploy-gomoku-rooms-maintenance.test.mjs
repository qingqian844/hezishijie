import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync,existsSync} from 'node:fs';
import {join,resolve,dirname,basename} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {createGomokuRoomsStore,GOMOKU_ROOM_DISCONNECT_MS} from '../server/gomoku-rooms.mjs';

const script=resolve(import.meta.dirname,'../deploy/db-maintenance.mjs');
const time=Date.now(),token='b'.repeat(32),a='1000001',b='1000002';
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
function fixture(t){
  const directory=mkdtempSync(join(tmpdir(),'box-rooms-maintenance-')),file=join(directory,'isolated.sqlite'),db=new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys=ON;CREATE TABLE users(account TEXT PRIMARY KEY);CREATE TABLE yinwei_duels(id TEXT,status TEXT);CREATE TABLE garage_pk_sessions(id TEXT,status TEXT);');
  db.prepare('INSERT INTO users VALUES(?)').run(a);db.prepare('INSERT INTO users VALUES(?)').run(b);
  const profiles=new Map([[a,{account:a,name:'Fixture A',scene:'coffee2',server:1}],[b,{account:b,name:'Fixture B',scene:'coffee2',server:1}]]);
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const value=fn();db.exec('COMMIT');return value;}catch(error){db.exec('ROLLBACK');throw error;}};
  const store=createGomokuRoomsStore({db,one:(sql,...args)=>db.prepare(sql).get(...args),run:(sql,...args)=>db.prepare(sql).run(...args),transaction,now:()=>time,requireProfile:account=>profiles.get(account)});
  const waiting=()=>store.actGomokuRoom(a,{action:'create'}).room;
  const playing=()=>{let r=waiting();r=store.actGomokuRoom(b,{action:'join',code:r.code}).room;r=store.actGomokuRoom(a,{action:'ready',roomId:r.id,revision:r.revision,ready:true}).room;return store.actGomokuRoom(b,{action:'ready',roomId:r.id,revision:r.revision,ready:true}).room;};
  // Freeze only the isolated checker clock to exercise the actual store's exact boundary.
  const call=(mode='status',...args)=>{const source='Date.now=()=>'+time+';\n'+readFileSync(script,'utf8');const r=spawnSync(process.execPath,['--input-type=module','-',mode,...args],{input:source,env:{...process.env,DATA_FILE:file},encoding:'utf8'});return {...r,data:r.stdout.trim()?JSON.parse(r.stdout):null};};
  t.after(()=>{if(db.isOpen)db.close();const target=resolve(directory);assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-rooms-maintenance-'));rmSync(target,{recursive:true,force:true});});
  return {db,file,directory,profiles,waiting,playing,call,busy(){const r=call();assert.equal(r.status,0,r.stderr);return r.data.busy;}};
}

test('fresh waiting owner blocks beside unchanged legacy counts, using actual room-store schema',t=>{
  const x=fixture(t);x.waiting();x.db.exec("INSERT INTO yinwei_duels VALUES('duel','active');INSERT INTO garage_pk_sessions VALUES('garage','pending')");
  const counts=x.busy();assert.equal(counts.gomoku_rooms_waiting,1);assert.equal(counts.gomoku_rooms_playing,0);assert.equal(counts.yinwei_duels,1);assert.equal(counts.garage_pk_sessions,1);assert.equal(counts.total,3);
});
test('actual double-ready playing room blocks maintenance',t=>{
  const x=fixture(t),room=x.playing();assert.equal(room.status,'playing');const counts=x.busy();assert.equal(counts.gomoku_rooms_playing,1);assert.equal(counts.gomoku_rooms_waiting,0);assert.equal(counts.total,1);
});
test('exact90s is still fresh; one millisecond beyond the store grace is already terminal without writing cleanup',t=>{
  const x=fixture(t);x.playing();x.db.prepare('UPDATE gomoku_room_members SET last_seen_at=?').run(time-GOMOKU_ROOM_DISCONNECT_MS);
  assert.equal(x.busy().gomoku_rooms_playing,1);
  x.db.prepare('UPDATE gomoku_room_members SET last_seen_at=? WHERE account=?').run(time-GOMOKU_ROOM_DISCONNECT_MS-1,b);
  const rows=x.db.prepare('SELECT * FROM gomoku_rooms').all(),members=x.db.prepare('SELECT * FROM gomoku_room_members ORDER BY color').all();
  assert.equal(x.busy().total,0);assert.deepEqual(x.db.prepare('SELECT * FROM gomoku_rooms').all(),rows);assert.deepEqual(x.db.prepare('SELECT * FROM gomoku_room_members ORDER BY color').all(),members);
});
test('one expired or both expired players do not keep an already naturally terminal board busy',t=>{
  for(const accounts of [[a],[a,b]]){const x=fixture(t);x.playing();for(const account of accounts)x.db.prepare('UPDATE gomoku_room_members SET last_seen_at=? WHERE account=?').run(time-90001,account);x.db.close();const before=digest(x.file);assert.equal(x.busy().total,0);assert.equal(digest(x.file),before);}
});
test('waiting uses owner freshness and actual15min activity expiry, rather than a fresh guest or historical status alone',t=>{
  for(const kind of ['owner-expired','activity-expired']){const x=fixture(t),room=x.waiting();x.db.prepare('UPDATE gomoku_rooms SET activity_at=? WHERE id=?').run(kind==='activity-expired'?time-900000:time,room.id);if(kind==='owner-expired')x.db.prepare('UPDATE gomoku_room_members SET last_seen_at=? WHERE account=?').run(time-90001,a);assert.equal(x.busy().total,0);}
});
test('finished room and closed history remain idle',t=>{
  for(const status of ['over','closed']){const x=fixture(t),r=x.playing();x.db.prepare('UPDATE gomoku_rooms SET status=?,state=? WHERE id=?').run(status,JSON.stringify({...r,endedAt:time}),r.id);assert.equal(x.busy().total,0);}
});
test('partial room schema, missing columns and views fail closed',t=>{
  for(const sql of ['DROP TABLE gomoku_room_members','ALTER TABLE gomoku_room_members RENAME COLUMN last_seen_at TO wrong_column','DROP TABLE gomoku_room_members;DROP TABLE gomoku_rooms;CREATE VIEW gomoku_rooms AS SELECT 1 AS id']){const x=fixture(t);x.db.exec(sql);const r=x.call();assert.notEqual(r.status,0,sql);assert.match(r.stderr,/schema|column|table|gomoku|activity/i);}
});
test('unknown statuses, malformed state, invalid seats and orphan members cannot masquerade as idle',t=>{
  for(const kind of ['status','json','seat','orphan']){const x=fixture(t),r=x.playing();x.db.exec('PRAGMA ignore_check_constraints=ON;PRAGMA foreign_keys=OFF');if(kind==='status')x.db.prepare('UPDATE gomoku_rooms SET status=? WHERE id=?').run('mystery',r.id);if(kind==='json')x.db.prepare('UPDATE gomoku_rooms SET state=? WHERE id=?').run('{bad',r.id);if(kind==='seat')x.db.prepare('UPDATE gomoku_room_members SET active=2 WHERE account=?').run(a);if(kind==='orphan')x.db.prepare('UPDATE gomoku_room_members SET room_id=? WHERE account=?').run('absent-room',b);const result=x.call();assert.notEqual(result.status,0,kind);assert.match(result.stderr,/gomoku|activity|schema|seat|member/i);}
});
test('fresh rooms make assert-idle and backup defer, with unchanged database bytes and no backup',t=>{
  const x=fixture(t);x.playing();x.db.close();const before=digest(x.file);assert.equal(x.call('drain',token,'fixture-r11').status,0);assert.equal(x.call('assert-idle',token).status,75);const backup=x.call('backup',token,'blocked.sqlite');assert.notEqual(backup.status,0);assert.equal(existsSync(join(x.directory,'backups/blocked.sqlite')),false);assert.equal(digest(x.file),before);
});
test('expired durable room is copied consistently without settling or deleting its rows',t=>{
  const x=fixture(t);x.playing();x.db.prepare('UPDATE gomoku_room_members SET last_seen_at=?').run(time-90001);const original=x.db.prepare('SELECT id,status,state FROM gomoku_rooms').get();x.db.close();const before=digest(x.file);assert.equal(x.call('drain',token,'fixture-r11').status,0);const result=x.call('backup',token,'expired.sqlite');assert.equal(result.status,0,result.stderr);assert.equal(result.data.integrity,'ok');const copy=new DatabaseSync(join(x.directory,'backups/expired.sqlite'),{readOnly:true});try{assert.deepEqual(copy.prepare('SELECT id,status,state FROM gomoku_rooms').get(),original);}finally{copy.close();}assert.equal(digest(x.file),before);
});
