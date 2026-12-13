import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {createSharedTheaterStore,sharedTheaterTimeline,THEATER_SHARED_RULES} from '../server/theater-shared-store.mjs';
import {THEATER_STORIES} from '../server/theater-catalog.mjs';
import {defaultProfile} from '../server/store.mjs';
import {ApiError} from '../server/auth.mjs';

const RED_LINE='外婆生病了，让我去看看她。';
const RED_CUE='1022-red-entry-observed';
const redStory=THEATER_STORIES.find(story=>story.id==='red-riding-hood');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'theater-red-v3-')),filename=join(directory,'world.sqlite');
  let db,store,time=2000000000000,serial=6600000,failCommit=false;
  function open(){
    db=new DatabaseSync(filename);
    db.exec("PRAGMA foreign_keys=ON;PRAGMA busy_timeout=10000;CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,profile TEXT NOT NULL CHECK(json_valid(profile))) STRICT;CREATE TABLE IF NOT EXISTS trusted_visits(actor TEXT NOT NULL,owner TEXT NOT NULL,PRIMARY KEY(actor,owner)) STRICT;CREATE TABLE IF NOT EXISTS settled(account TEXT NOT NULL,receipt TEXT NOT NULL UNIQUE,payload TEXT NOT NULL) STRICT");
    const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
    const requireProfile=account=>{const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');return JSON.parse(row.profile);};
    store=createSharedTheaterStore({db,one,run,now:()=>time,requireProfile,
      transaction:fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();if(failCommit)throw Error('injected migration commit failure');db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}},
      persist:profile=>{profile.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(profile),profile.account);},
      resolveVisit:(actor,owner)=>{requireProfile(owner);if(actor!==owner&&!one('SELECT actor FROM trusted_visits WHERE actor=? AND owner=?',actor,owner))throw new ApiError(403,'VISIT_FORBIDDEN','没有访问许可');return {ownerAccount:owner};},
      missionHooks:{gameSettled(profile,event){run('INSERT INTO settled VALUES(?,?,?)',profile.account,event.roundId,JSON.stringify(event));}},
    });
  }
  open();
  t.after(()=>{db.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {
    get db(){return db;},get store(){return store;},get time(){return time;},advance:ms=>time+=ms,
    restart(injectFailure=false){db.close();failCommit=injectFailure;try{open();}finally{failCommit=false;}},
    user(name='真实演员'){const profile=defaultProfile(String(++serial),name);profile.scene='home';profile.server=1;db.prepare('INSERT INTO users VALUES(?,?)').run(profile.account,JSON.stringify(profile));return profile.account;},
    profile:account=>JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile),
    visit(actor,owner){db.prepare('INSERT INTO trusted_visits VALUES(?,?)').run(actor,owner);const profile=this.profile(actor);profile.visitOwner=owner;db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),actor);},
    version(room,version){db.prepare('UPDATE theater_rooms SET timeline_version=? WHERE id=?').run(version,room.id);},
    schema:()=>db.prepare("SELECT sql FROM sqlite_schema WHERE type='table' AND name='theater_rooms'").get().sql,
    snapshot:()=>JSON.stringify(['users','theater_rooms','theater_room_members','theater_room_participations','settled'].map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()])),
    legacyConstraint(versions=[1,2]){
      // Stage the actual prior CHECK without modifying any saved row values.
      db.exec(`BEGIN IMMEDIATE;
        CREATE TEMP TABLE fixture_old_versions AS SELECT id,timeline_version FROM theater_rooms;
        ALTER TABLE theater_rooms DROP COLUMN timeline_version;
        ALTER TABLE theater_rooms ADD COLUMN timeline_version INTEGER NOT NULL DEFAULT 1 CHECK(timeline_version IN(${versions.join(",")}));
        UPDATE theater_rooms SET timeline_version=(SELECT timeline_version FROM fixture_old_versions WHERE id=theater_rooms.id);
        DROP TABLE fixture_old_versions;
        COMMIT;`);
    },
  };
}
const joinRoom=(x,account,roleId='10223')=>x.store.action(account,{action:'roomJoin',storyId:'red-riding-hood',roleId}).room;
const command=(x,account,room,action,body={})=>x.store.action(account,{action,roomId:room.id,...(action==='roomLeave'&&x.db.prepare('SELECT timeline_version FROM theater_rooms WHERE id=?').get(room.id)?.timeline_version>=4?{membershipId:x.db.prepare('SELECT membership_id FROM theater_room_members WHERE room_id=? AND account=?').get(room.id,account)?.membership_id}:{}),...body});
// Current roomStart uses v4; pin a saved historical room before any observations.
function startVersion(x,account,room,version){command(x,account,room,'roomStart');x.version(room,version);return x.store.read(account).room;}
function heartbeatTo(x,accounts,target){let room;while(x.time<target){x.advance(Math.min(10000,target-x.time));for(const account of accounts)room=x.store.read(account).room;}return room;}

test('v1, v2 and v3 full timelines retain independent historical hashes',()=>{
  // Captured before the v3 edit from source SHA256 eeb39092e501f644e7b2100738e76673cfc5ff1c4ccfea9ea631b07a0deb5734.
  assert.equal(digest(sharedTheaterTimeline(redStory,1)),'d201c4bbade33540b74299c7a891b0146cc07b65b93b28dec845cf4ed4157ac4');
  assert.equal(digest(sharedTheaterTimeline(redStory,2)),'3aa52ab6c84f216c47f18b2f1bd5f4ca2171d0f07ef8599f13e08a633db3d019');
  // v3 independently evaluated from pre-v4 source SHA256 31e01ae20b9d20adf0dcca6dcf994f45f59aa1727c7704b05cb010d05d8e5c2c.
  assert.equal(digest(sharedTheaterTimeline(redStory,3)),'4878f5f0d0dc67bcf893d53e973d992442e7e8944d277edd4ec0abc1c7d61c35');
  const oldRed=sharedTheaterTimeline(redStory,1).find(cue=>cue.roleId==='10219');
  assert.equal(oldRed.text,'我要把点心送给外婆，她一定会高兴的！');
  assert.equal(sharedTheaterTimeline(redStory,2).find(cue=>cue.id===RED_CUE).text,null);
  const dragon=THEATER_STORIES.find(story=>story.id==='ugly-dragon');
  for(const version of [1,2,3])assert.equal(digest(sharedTheaterTimeline(dragon,version)),'39fbf8b5dd3ef7b76a0dad685aca2d68dcde25596414f29df8f08c990468d07a');
});

test('explicit version3 changes exactly the confirmed red excerpt and source while retaining 8/24/20/49-second timing',()=>{
  const previous=sharedTheaterTimeline(redStory,2),current=sharedTheaterTimeline(redStory,3);
  assert.equal(current[0].id,'1022-tree-opening-observed');
  assert.equal(current.length,14);
  assert.deepEqual(current.slice(0,4).map(cue=>cue.durationMs),[8000,24000,20000,49000]);
  assert.deepEqual(current.slice(0,4).map(cue=>cue.offsetMs),[0,8000,32000,52000]);
  assert.equal(current.at(-1).offsetMs+current.at(-1).durationMs,201000);
  for(const [index,cue] of current.entries()){
    if(cue.id!==RED_CUE){assert.deepEqual(cue,previous[index]);continue;}
    assert.equal(cue.roleId,'10219');assert.equal(cue.text,RED_LINE);
    assert.match(cue.textSource,/outputs\/youku-episode2\/full\/0875-coarse\.png/);
    assert.match(cue.textSource,/confirmed excerpt; earlier sentence omitted; punctuation normalized/);
    assert.match(cue.textSource,/nominal timestamp unreliable for cue timings/);
    assert.deepEqual({...cue,text:previous[index].text,textSource:previous[index].textSource},previous[index]);
  }
  assert.equal(THEATER_SHARED_RULES.scriptRecovered,false);
  assert.equal(THEATER_SHARED_RULES.sharedTimelineReconstructed,true);
  assert.equal(THEATER_SHARED_RULES.participationCost,0);
  assert.equal(THEATER_SHARED_RULES.independentRewards,false);
});

test('a saved v3 room presents the confirmed NPC cue and preserves red/wolf paths and actual tree position',t=>{
  const x=fixture(t),actor=x.user('真实树演员'),room=joinRoom(x,actor);
  assert.equal(room.timelineVersion,4);
  const started=startVersion(x,actor,room,3);
  assert.equal(started.timelineVersion,3);assert.equal(started.endsAt-started.startedAt,203000);
  x.advance(40000);const seen=x.store.read(actor).room,red=seen.npcs.find(npc=>npc.roleId==='10219');
  assert.equal(seen.cue.id,RED_CUE);assert.equal(seen.cue.text,RED_LINE);assert.equal(red.visible,true);
  assert.deepEqual(red.position,{x:61,y:398,moving:false});
  assert.deepEqual(red.path,{from:{x:61,y:398},to:{x:588,y:397},startedAt:started.startedAt+40000,endsAt:started.startedAt+60000});
  assert.deepEqual(seen.npcs.find(npc=>npc.roleId==='10220').position,{x:690.5,y:356,moving:true});
  assert.deepEqual(seen.actors[0].position,{x:541,y:404,moving:false});
  assert.equal(x.profile(actor).coins,3000);assert.equal(x.db.prepare('SELECT COUNT(*) n FROM settled').get().n,0);
});

test('only the real selected red actor can roomAct the confirmed cue, without moving or advancing the cast',t=>{
  const x=fixture(t),tree=x.user('树演员'),red=x.user('小红帽演员'),outsider=x.user('未参演玩家'),room=joinRoom(x,tree);
  x.visit(red,tree);joinRoom(x,red,'10219');startVersion(x,tree,room,3);x.advance(32000);
  const before=x.store.read(red).room,snapshot=x.snapshot();
  assert.equal(before.mine.roleId,'10219');assert.equal(before.cue.text,RED_LINE);
  assert.throws(()=>command(x,tree,room,'roomAct',{cueId:RED_CUE}),{code:'THEATER_CUE'});
  assert.throws(()=>command(x,red,room,'roomAct',{cueId:'1022-wolf-hunger-observed'}),{code:'THEATER_CUE'});
  assert.throws(()=>command(x,outsider,room,'roomAct',{cueId:RED_CUE}),{code:'THEATER_ROOM_NOT_FOUND'});
  assert.equal(x.snapshot(),snapshot);
  command(x,red,room,'roomAct',{cueId:RED_CUE});const seen=x.store.read(tree).room;
  const speaking=seen.actors.find(actor=>actor.account===red);
  assert.equal(speaking.text,RED_LINE);assert.equal(speaking.speechAt,x.time);assert.equal(speaking.pose,'wave');
  assert.equal(seen.cueIndex,before.cueIndex);
  assert.deepEqual(seen.actors.map(actor=>actor.position),before.actors.map(actor=>actor.position));
  assert.equal(seen.npcs.some(npc=>npc.roleId==='10219'),false);
  assert.equal(x.profile(tree).coins,3000);assert.equal(x.profile(red).coins,3000);
  assert.equal(x.db.prepare('SELECT COUNT(*) n FROM settled').get().n,0);
  x.advance(20000);x.store.read(red);
  assert.throws(()=>command(x,red,room,'roomAct',{cueId:RED_CUE}),{code:'THEATER_CUE'});
});

test('an ongoing v2 red actor keeps a null cue and roomStart replay preserves its version',t=>{
  const x=fixture(t),actor=x.user('原v2小红帽'),room=joinRoom(x,actor,'10219');
  command(x,actor,room,'roomStart');x.version(room,2);x.advance(32000);
  const old=x.store.read(actor).room;assert.equal(old.timelineVersion,2);assert.equal(old.cue.id,RED_CUE);assert.equal(old.cue.text,null);
  const replay=command(x,actor,room,'roomStart');assert.equal(replay.replayed,true);assert.equal(replay.room.timelineVersion,2);assert.equal(replay.room.cue.text,null);
  assert.throws(()=>command(x,actor,room,'roomAct',{cueId:RED_CUE}),{code:'THEATER_NO_FIXED_LINE'});
});

test('old v1/v2 constraint migration preserves every saved row, receipts and NPC geometry and does not repeat on reopen',t=>{
  const x=fixture(t),historical=x.user('历史演员'),historyRoom=joinRoom(x,historical);
  const historyStart=command(x,historical,historyRoom,'roomStart').room;x.version(historyRoom,2);
  const completed=heartbeatTo(x,[historical],historyStart.endsAt);assert.equal(completed.phase,'completed');
  command(x,historical,historyRoom,'roomLeave');
  const v1Actor=x.user('v1树'),v2Actor=x.user('v2树'),v1=joinRoom(x,v1Actor),v2=joinRoom(x,v2Actor);
  command(x,v1Actor,v1,'roomStart');command(x,v2Actor,v2,'roomStart');x.version(v1,1);x.version(v2,2);
  const before=x.snapshot();x.legacyConstraint();assert.equal(x.snapshot(),before);
  assert.match(x.schema(),/CHECK\(timeline_version IN\(1,2\)\)/);
  x.restart();assert.equal(x.snapshot(),before);assert.match(x.schema(),/CHECK\(timeline_version IN\(1,2,3,4\)\)/);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.equal(x.db.prepare('PRAGMA foreign_keys').get().foreign_keys,1);
  assert.equal(x.db.prepare('SELECT receipt_id FROM theater_rooms WHERE id=?').get(historyRoom.id).receipt_id,completed.roomReceiptId);
  const schemaVersion=x.db.prepare('PRAGMA schema_version').get().schema_version;
  x.restart();assert.equal(x.snapshot(),before);assert.equal(x.db.prepare('PRAGMA schema_version').get().schema_version,schemaVersion);
  x.advance(40000);const old1=x.store.read(v1Actor).room,old2=x.store.read(v2Actor).room;
  assert.equal(old1.timelineVersion,1);assert.equal(old1.cue.id,'1022-1');assert.equal(old1.totalCues,15);
  assert.deepEqual(old1.npcs.find(npc=>npc.roleId==='10219').position,{x:590,y:415});
  assert.equal(old1.npcs.find(npc=>npc.roleId==='10219').visible,false);assert.equal(old1.npcs.find(npc=>npc.roleId==='10219').path,null);
  assert.deepEqual(old1.npcs.find(npc=>npc.roleId==='10220').position,{x:770,y:377.5});
  assert.equal(old2.timelineVersion,2);assert.equal(old2.cue.id,RED_CUE);assert.equal(old2.cue.text,null);assert.equal(old2.totalCues,14);
  assert.deepEqual(old2.npcs.find(npc=>npc.roleId==='10219').position,{x:61,y:398,moving:false});
  assert.deepEqual(old2.npcs.find(npc=>npc.roleId==='10220').position,{x:690.5,y:356,moving:true});
  assert.equal(command(x,v2Actor,v2,'roomStart').room.timelineVersion,2);
  const fresh=joinRoom(x,x.user('新演员'));assert.equal(fresh.timelineVersion,4);
  assert.throws(()=>x.version(fresh,5),/CHECK constraint failed/);
});

test('a failed v1/v2 constraint migration rolls back schema and all rows before a successful retry',t=>{
  const x=fixture(t),actor=x.user(),room=joinRoom(x,actor);command(x,actor,room,'roomStart');x.version(room,2);
  x.legacyConstraint();const before=x.snapshot(),schema=x.schema();
  assert.throws(()=>x.restart(true),/injected migration commit failure/);
  assert.equal(x.snapshot(),before);assert.equal(x.schema(),schema);
  assert.equal(x.db.prepare("SELECT COUNT(*) n FROM sqlite_temp_schema WHERE name='theater_timeline_versions_v4'").get().n,0);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
  x.restart();assert.equal(x.snapshot(),before);assert.match(x.schema(),/CHECK\(timeline_version IN\(1,2,3,4\)\)/);
  assert.equal(x.store.read(actor).room.timelineVersion,2);
});

test('in-progress version3 constraint upgrade preserves its full timeline, endclock and all child rows across repeated reopen',t=>{
  const x=fixture(t),tree=x.user('历史v3树'),red=x.user('历史v3红帽'),room=joinRoom(x,tree);
  x.visit(red,tree);joinRoom(x,red,'10219');const started=startVersion(x,tree,room,3);
  x.advance(40000);x.store.read(red);command(x,tree,room,'roomMove',{x:870,y:350});
  const seen=x.store.read(tree).room;assert.equal(seen.cue.id,RED_CUE);
  x.legacyConstraint([1,2,3]);const before=x.snapshot();
  const oldChildren=x.db.prepare('SELECT * FROM theater_room_members ORDER BY account').all();
  const oldParticipation=x.db.prepare('SELECT * FROM theater_room_participations ORDER BY account').all();
  x.restart();assert.match(x.schema(),/CHECK\(timeline_version IN\(1,2,3,4\)\)/);assert.equal(x.snapshot(),before);
  assert.deepEqual(x.db.prepare('SELECT * FROM theater_room_members ORDER BY account').all(),oldChildren);
  assert.deepEqual(x.db.prepare('SELECT * FROM theater_room_participations ORDER BY account').all(),oldParticipation);
  const resumed=x.store.read(tree).room;assert.equal(resumed.timelineVersion,3);assert.equal(resumed.cue.id,seen.cue.id);
  assert.equal(resumed.cue.text,RED_LINE);assert.equal(resumed.startedAt,started.startedAt);assert.equal(resumed.endsAt,started.endsAt);
  assert.deepEqual(resumed.actors,seen.actors);
  assert.equal(digest(sharedTheaterTimeline(redStory,resumed.timelineVersion)),'4878f5f0d0dc67bcf893d53e973d992442e7e8944d277edd4ec0abc1c7d61c35');
  const schemaVersion=x.db.prepare('PRAGMA schema_version').get().schema_version;
  x.restart();assert.equal(x.snapshot(),before);assert.equal(x.db.prepare('PRAGMA schema_version').get().schema_version,schemaVersion);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
  const fresh=joinRoom(x,x.user('新v4演员'));assert.equal(fresh.timelineVersion,4);
});

test('a failed version3 constraint upgrade restores schema, child rows and running cue before retry',t=>{
  const x=fixture(t),actor=x.user('真实历史v3演员'),room=joinRoom(x,actor);startVersion(x,actor,room,3);
  x.advance(40000);const running=x.store.read(actor).room;
  x.legacyConstraint([1,2,3]);const before=x.snapshot(),schema=x.schema();
  assert.throws(()=>x.restart(true),/injected migration commit failure/);
  assert.equal(x.snapshot(),before);assert.equal(x.schema(),schema);
  assert.equal(x.db.prepare("SELECT COUNT(*) n FROM sqlite_temp_schema WHERE name='theater_timeline_versions_v4'").get().n,0);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
  x.restart();assert.equal(x.snapshot(),before);
  const resumed=x.store.read(actor).room;assert.equal(resumed.timelineVersion,3);assert.equal(resumed.cue.id,running.cue.id);
  assert.equal(resumed.endsAt,running.endsAt);assert.equal(resumed.startedAt,running.startedAt);
});

test('member generation migration preserves historical v1-v3 bytes and backfills only saved v4 members once',t=>{
  const x=fixture(t),current=x.user('已存v4演员'),currentRoom=joinRoom(x,current);
  command(x,current,currentRoom,'roomStart');
  const historical=[1,2,3].map(version=>{const account=x.user('历史v'+version),room=joinRoom(x,account);startVersion(x,account,room,version);return {account,room,view:x.store.read(account).room};});
  // Reproduce the previous member schema, without supplying migration results.
  x.db.exec('ALTER TABLE theater_room_members DROP COLUMN membership_id');
  const tables=['users','theater_rooms','theater_room_participations','settled'];
  const rows=()=>tables.map(table=>[table,x.db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]);
  const before=rows(),members=x.db.prepare('SELECT * FROM theater_room_members ORDER BY account').all();
  x.restart();
  assert.deepEqual(rows(),before);assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
  const migrated=x.db.prepare('SELECT * FROM theater_room_members ORDER BY account').all();
  assert.equal(JSON.stringify(migrated.map(({membership_id,...member})=>member)),JSON.stringify(members));
  const id=migrated.find(member=>member.account===current).membership_id;assert.match(id,/^[a-f0-9-]{36}$/);
  assert.equal(x.store.read(current).room.mine.membershipId,id);
  for(const saved of historical){
    assert.equal(migrated.find(member=>member.account===saved.account).membership_id,'');
    assert.deepEqual(x.store.read(saved.account).room,saved.view);
    assert.deepEqual(Object.keys(saved.view.mine).sort(),['account','ready','roleId']);
  }
  const schemaVersion=x.db.prepare('PRAGMA schema_version').get().schema_version;
  x.restart();assert.deepEqual(rows(),before);assert.deepEqual(x.db.prepare('SELECT * FROM theater_room_members ORDER BY account').all(),migrated);
  assert.equal(x.db.prepare('PRAGMA schema_version').get().schema_version,schemaVersion);
  for(const saved of historical){
    const body={action:'roomLeave',roomId:saved.room.id};
    assert.equal(x.store.action(saved.account,body).room,null);
    assert.equal(x.store.action(saved.account,body).replayed,true);
  }
});

test('member generation schema and backfill roll back with a failed migration before a retry',t=>{
  const x=fixture(t),actor=x.user('已存v4演员'),room=joinRoom(x,actor);command(x,actor,room,'roomStart');
  const historical=x.user('历史v3演员'),oldRoom=joinRoom(x,historical);startVersion(x,historical,oldRoom,3);
  x.db.exec('ALTER TABLE theater_room_members DROP COLUMN membership_id');
  const before=x.snapshot(),schema=x.db.prepare("SELECT sql FROM sqlite_schema WHERE name='theater_room_members'").get().sql;
  assert.throws(()=>x.restart(true),/injected migration commit failure/);
  assert.equal(x.snapshot(),before);assert.equal(x.db.prepare("SELECT sql FROM sqlite_schema WHERE name='theater_room_members'").get().sql,schema);
  assert.equal(x.db.prepare('PRAGMA table_info(theater_room_members)').all().some(column=>column.name==='membership_id'),false);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
  x.restart();assert.match(x.store.read(actor).room.mine.membershipId,/^[a-f0-9-]{36}$/);
  assert.equal(x.db.prepare('SELECT membership_id FROM theater_room_members WHERE account=?').get(historical).membership_id,'');
  assert.equal(Object.hasOwn(x.store.read(historical).room.mine,'membershipId'),false);
  const after=x.snapshot();x.restart();assert.equal(x.snapshot(),after);
});
