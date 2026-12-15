import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync,readFileSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {Worker} from 'node:worker_threads';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';

async function fixture(t){
  let time=2000000000000,serial=6500000,store,api;const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'theater-shared-http-')),filename=join(directory,'world.sqlite');
  function reopen(){store?.close();store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});api=createApi({store,now:()=>time,rateLimits:false});}reopen();
  const server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end('{}');}}));server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;
  function user(name='真实舞台玩家'){const p=store.createUser({name,passwordHash:'scrypt$isolated-shared-theater'}),session=store.createSession(p.account);return {account:p.account,cookie:'box_session='+session.token};}
  function yard(who,owner=who.account,server=1,scene='home'){store.savePosition(who.account,{scene,x:286,y:334,direction:5,server,visitOwner:owner});}
  async function request(who,path,{method='GET',body,headers={}}={}){const response=await fetch(origin+path,{method,headers:{...(who?{Cookie:who.cookie}:{}),...(method==='POST'?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,body:await response.json()};}
  const action=(who,body)=>request(who,'/api/theater/action',{method:'POST',body}),state=who=>request(who,'/api/theater');
  async function friend(a,b){const proposed=await request(a,'/api/friends/request',{method:'POST',body:{target:b.account}});assert.equal(proposed.status,200);const accepted=await request(b,'/api/friends/respond',{method:'POST',body:{requestId:proposed.body.request.id,decision:'accept'}});assert.equal(accepted.status,200);}
  function inspect(fn){const db=new DatabaseSync(filename);try{return fn(db);}finally{db.close();}}
  function mission(who){inspect(db=>db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at').run(who.account,JSON.stringify({version:1,activeId:'1002',step:1,dialogueIndex:0,points:{},claimed:['1001'],acceptedAt:time,readyAt:null,tutorial:{moved:true,changedScene:true,acknowledged:true}}),time));}
  async function race(jobs){const signal=new SharedArrayBuffer(4),workers=jobs.map(job=>new Worker(new URL('./theater-shared-worker.mjs',import.meta.url),{workerData:{filename,time,signal,...job}}));await Promise.all(workers.map(w=>new Promise((done,reject)=>{w.once('message',done);w.once('error',reject);})));const results=workers.map(w=>new Promise((done,reject)=>{w.once('message',done);w.once('error',reject);}));Atomics.store(new Int32Array(signal),0,1);Atomics.notify(new Int32Array(signal),0,workers.length);return Promise.all(results);}
  t.after(async()=>{await new Promise(done=>server.close(done));store.close();assert.ok(resolve(directory).startsWith(root+sep));rmSync(directory,{recursive:true,force:true});});
  return {get store(){return store;},get time(){return time;},user,yard,request,action,state,friend,inspect,mission,race,reopen,advance:ms=>time+=ms};
}
const joinRole=(x,a,roleId='10223')=>x.action(a,{action:'roomJoin',storyId:'red-riding-hood',roleId});
const act=(x,a,room,action,extra={})=>x.action(a,{action,roomId:room.id,...(action==='roomLeave'&&x.inspect(db=>db.prepare('SELECT timeline_version FROM theater_rooms WHERE id=?').get(room.id)?.timeline_version)>=4?{membershipId:x.inspect(db=>db.prepare('SELECT membership_id FROM theater_room_members WHERE room_id=? AND account=?').get(room.id,a.account)?.membership_id)}:{}),...extra});

test('actual Cookie sessions and accepted friend permission alone share a yard; pending/blocked/forged visitors cannot join',async t=>{
  const x=await fixture(t),a=x.user('房主甲'),b=x.user('演员乙'),c=x.user('另一房主');x.yard(a);x.yard(b,a.account);x.yard(c);
  assert.equal((await x.state(null)).status,401);assert.equal((await x.state({cookie:'box_session=invalid'})).status,401);assert.equal((await joinRole(x,b,'10220')).status,403);
  const room=(await joinRole(x,a)).body.theater.room;await x.friend(a,b);const admitted=await joinRole(x,b,'10220');assert.equal(admitted.status,200);assert.equal(admitted.body.theater.room.id,room.id);assert.equal(admitted.body.theater.room.owner.account,a.account);assert.equal(admitted.body.theater.owner.account,b.account);assert.deepEqual(admitted.body.theater.room.actors.map(p=>p.name).sort(),['房主甲','演员乙'].sort());
  const own=(await joinRole(x,c)).body.theater.room;assert.notEqual(own.id,room.id);assert.equal((await act(x,c,room,'roomStart')).status,404);assert.equal((await act(x,c,room,'roomLeave')).status,404);
  for(const extra of [{owner:a.account},{server:1},{account:a.account},{rewardCoins:50},{champion:b.account},{receiptId:'fake'},JSON.parse('{"__proto__":{}}')])assert.equal((await x.action(c,{action:'roomJoin',storyId:'red-riding-hood',roleId:'10219',...extra})).status,400);
  for(const action of ['constructor','__proto__','toString'])assert.equal((await x.action(c,{action})).status,400);
  assert.equal((await act(x,a,room,'roomStart',{},)).status,200);await x.request(a,'/api/friends/block',{method:'POST',body:{target:b.account}});assert.equal((await x.state(a)).body.theater.room.actors.length,1);assert.equal((await x.state(b)).body.theater.room,null);assert.equal((await joinRole(x,b,'10220')).status,403);
});
test('independent SQLite connections serialize simultaneous role claims and do not create two live rooms or duplicate cast',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user(),c=x.user();x.yard(a);await x.friend(a,b);await x.friend(a,c);x.yard(b,a.account);x.yard(c,a.account);const body={action:'roomJoin',storyId:'red-riding-hood',roleId:'10220'};
  // Both independent store boots encounter the old schema before claiming a role.
  x.inspect(db=>db.exec('ALTER TABLE theater_rooms DROP COLUMN timeline_version'));
  const results=await x.race([{account:b.account,body},{account:c.account,body}]);assert.equal(results.filter(r=>r.result).length,1);assert.equal(results.filter(r=>r.error?.code==='THEATER_ROLE_TAKEN').length,1);const state=(await x.state(a)).body.theater.room;assert.equal(state.actors.length,1);assert.equal(x.inspect(db=>db.prepare("SELECT COUNT(*) n FROM theater_rooms WHERE phase='lobby'").get().n),1);assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) n FROM theater_room_members WHERE left_at IS NULL').get().n),1);
  assert.equal(x.inspect(db=>db.prepare('PRAGMA table_info(theater_rooms)').all().filter(column=>column.name==='timeline_version').length),1);
  const winner=results.find(r=>r.result).result.profile.account,who=[b,c].find(p=>p.account===winner),room=results.find(r=>r.result).result.theater.room;const repeats=await Promise.all([joinRole(x,who,'10220'),joinRole(x,who,'10220')]);assert.ok(repeats.every(r=>r.status===200&&r.body.replayed));assert.ok(repeats.every(r=>r.body.theater.room.id===room.id));
  x.yard(a,a.account,2);assert.equal((await x.state(a)).body.theater.room,null);const other=(await joinRole(x,a,'10220')).body.theater.room;assert.notEqual(other.id,room.id);assert.equal(other.server,2);
});
test('two Cookie actors see real stage movement, text, gestures and uninterrupted cues; departure releases only that actor',async t=>{
  const x=await fixture(t),a=x.user('真实树'),b=x.user('真实狼');x.yard(a);await x.friend(a,b);x.yard(b,a.account);const room=(await joinRole(x,a)).body.theater.room;await joinRole(x,b,'10220');const start=await act(x,a,room,'roomStart');assert.equal(start.status,200);assert.equal((await x.action(a,{action:'start',storyId:'red-riding-hood',roleId:'10223'})).body.code,'THEATER_BUSY');
  const moved=await act(x,a,room,'roomMove',{x:875,y:350});assert.equal(moved.status,200);x.advance(2000);const peer=(await x.state(b)).body.theater.room.actors.find(p=>p.account===a.account);assert.equal(peer.position.x,875);assert.equal(peer.position.y,350);
  await act(x,a,room,'roomSpeak',{text:'我们的真实演出'});await act(x,a,room,'roomPose',{pose:'wave'});const said=(await x.state(b)).body.theater.room.actors.find(p=>p.account===a.account);assert.equal(said.text,'我们的真实演出');assert.equal(said.pose,'wave');assert.equal(said.name,'真实树');assert.equal((await act(x,b,room,'roomAct',{cueId:'1022-0'})).body.code,'THEATER_CUE');
  x.advance(18000);assert.equal((await x.state(a)).body.theater.room.cue.roleId,'10220');x.reopen();const resumed=(await x.state(b)).body.theater.room;assert.equal(resumed.id,room.id);assert.equal(resumed.cue.roleId,'10220');await act(x,b,room,'roomAct',{cueId:resumed.cue.id});assert.equal((await x.state(a)).body.theater.room.actors.find(p=>p.account===b.account).text,resumed.cue.text);
  x.yard(b,b.account,1,'coffee2');const after=(await x.state(a)).body.theater.room;assert.equal(after.actors.length,1);assert.equal(after.npcs.find(p=>p.roleId==='10220').visible,true);assert.equal(after.cueIndex,resumed.cueIndex);assert.equal((await act(x,b,room,'roomStart')).body.code,'THEATER_SCENE');
});
test('shared HTTP completion settles both mission1002 participants once across restart and concurrent reads, preserves old solo receipt',async t=>{
  const x=await fixture(t),a=x.user('剧场甲'),b=x.user('剧场乙');x.yard(a);await x.friend(a,b);x.yard(b,a.account);for(const who of [a,b]){x.mission(who);assert.equal((await x.request(who,'/api/missions')).body.missions.active.step,2);}
  const room=(await joinRole(x,a)).body.theater.room;await joinRole(x,b,'10220');const started=(await act(x,a,room,'roomStart')).body.theater.room;
  while(x.time<started.endsAt-1000){x.advance(Math.min(10000,started.endsAt-1000-x.time));await Promise.all([x.state(a),x.state(b)]);}x.reopen();x.advance(1000);
  const done=await Promise.all([x.state(a),x.state(b),x.state(a)]);assert.ok(done.every(r=>r.status===200&&r.body.theater.room.phase==='completed'));assert.equal(done[0].body.theater.room.receiptId,done[2].body.theater.room.receiptId);assert.notEqual(done[0].body.theater.room.receiptId,done[1].body.theater.room.receiptId);assert.equal(done[0].body.profile.revision,x.store.getProfile(a.account).revision);assert.equal(done[1].body.profile.revision,x.store.getProfile(b.account).revision);assert.ok(done[0].body.profile.revision>0);
  for(const who of [a,b]){const mission=(await x.request(who,'/api/missions')).body.missions;assert.equal(mission.active.step,3);assert.equal(mission.claimed.includes('1002'),false);assert.equal(x.store.getProfile(who.account).coins,3000);assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) n FROM mission_receipts WHERE account=?').get(who.account).n),1);}
  x.reopen();assert.equal((await x.state(a)).body.theater.room.receiptId,done[0].body.theater.room.receiptId);assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) n FROM theater_room_participations WHERE receipt_id IS NOT NULL').get().n),2);await act(x,a,room,'roomLeave');await act(x,b,room,'roomLeave');
  // Old completed solo rows and receipts remain replayable without another task hook.
  x.inspect(db=>db.prepare('INSERT INTO theater_sessions VALUES(?,?,?,?,?,?,?,?,?,?)').run('old-solo-receipt',a.account,'red-riding-hood','10223',15,started.startedAt,started.startedAt+32000,'completed',started.startedAt+32000,'retained-solo-uuid'));
  const replay=await x.action(a,{action:'finish',sessionId:'old-solo-receipt'});assert.equal(replay.body.replayed,true);assert.equal(replay.body.receiptId,'retained-solo-uuid');assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) n FROM mission_receipts WHERE account=?').get(a.account).n),1);
});

test('actual Cookie peers in a saved version3 room retain wolf-red-wolf state, NPC entry and unique returning cues without scripted control of real actors',async t=>{
  const x=await fixture(t),a=x.user('树演员'),b=x.user('狼演员');x.yard(a);await x.friend(a,b);x.yard(b,a.account);const room=(await joinRole(x,a)).body.theater.room;await joinRole(x,b,'10220');await act(x,a,room,'roomStart');
  // Freeze this historical unreadable-return case at v3. Current v4 is tested below.
  x.inspect(db=>{
    db.prepare('UPDATE theater_rooms SET timeline_version=3 WHERE id=?').run(room.id);
    // Restore the actor's original v3 coordinates as well: roomStart above
    // constructs a new room with separate multiplayer marks.
    db.prepare('UPDATE theater_room_members SET x=552,y=372,from_x=552,from_y=372 WHERE room_id=? AND account=?').run(room.id,b.account);
  });
  let firstWolfId;for(const [elapsed,roleId] of [[20000,'10220'],[40000,'10219'],[60000,'10220']]){
    x.advance(20000);const peers=await Promise.all([x.state(a),x.state(b)]);assert.ok(peers.every(response=>response.status===200));const [left,right]=peers.map(response=>response.body.theater.room);assert.deepEqual(left.cue,right.cue);assert.equal(left.cue.roleId,roleId);assert.equal(left.timelineVersion,3);assert.equal(left.actors.find(actor=>actor.account===b.account).position.x,552);
    if(elapsed===20000)firstWolfId=left.cue.id;else if(elapsed===40000){assert.equal(left.cue.text,'外婆生病了，让我去看看她。');assert.equal(left.npcs.find(npc=>npc.roleId==='10219').position.x,61);assert.equal(left.npcs.find(npc=>npc.roleId==='10219').path.to.x,588);}else{assert.notEqual(left.cue.id,firstWolfId);assert.equal(left.cue.text,null);assert.equal(left.npcs.find(npc=>npc.roleId==='10219').position.x,588);assert.equal((await act(x,b,room,'roomAct',{cueId:firstWolfId})).body.code,'THEATER_CUE');assert.equal((await act(x,b,room,'roomAct',{cueId:left.cue.id})).body.code,'THEATER_NO_FIXED_LINE');}
  }
  assert.equal(x.store.getProfile(a.account).coins,3000);assert.equal(x.store.getProfile(b.account).coins,3000);assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) n FROM theater_room_participations WHERE receipt_id IS NOT NULL').get().n),0);
});

test('current Cookie peers receive the same v4 source script feed and presentation without invented actor speech or rewards',async t=>{
  const source=JSON.parse(readFileSync(new URL('./fixtures/episode2-theater-observation-core.json',import.meta.url),'utf8'));
  const semantic=text=>text.replace(/[\p{P}\p{S}\s]/gu,'');
  const x=await fixture(t),a=x.user('当前树演员'),b=x.user('当前狼演员');x.yard(a);await x.friend(a,b);x.yard(b,a.account);
  const room=(await joinRole(x,a)).body.theater.room;await joinRole(x,b,'10220');
  const started=(await act(x,a,room,'roomStart')).body.theater.room;
  assert.equal(started.timelineVersion,4);assert.equal(started.totalCues,22);assert.equal(started.endsAt-started.startedAt,203000);
  const footX=(state,roleId)=>state.actors.find(actor=>actor.roleId===roleId).position.x;
  assert.equal(footX(started,'10223'),541);
  assert.ok(Math.abs(footX(started,'10223')-footX(started,'10220'))>=110);
  assert.equal(started.cue.text,null);assert.equal(started.cue.presentation,'opening-curtain');
  let elapsed=0;
  for(const [target,lineId,presentation] of [[5000,'tree-first',null],[19000,'wolf-first',null],[50500,'red-entry',null],[70500,null,'wolf-portrait'],[74500,'wolf-second',null],[80900,null,'wolf-imagination']]){
    x.advance(target-elapsed);elapsed=target;
    const replies=await Promise.all([x.state(a),x.state(b)]);assert.ok(replies.every(reply=>reply.status===200));
    const [left,right]=replies.map(reply=>reply.body.theater.room);assert.deepEqual(left.cue,right.cue);assert.equal(left.act,0);
    assert.equal(left.timelineVersion,4);assert.equal(left.cue.presentation,presentation);
    if(lineId){
      const original=source.lineTranscriptions.find(row=>row.id===lineId);
      assert.equal(semantic(left.cue.text),semantic(lineId==='red-entry'?original.confirmedCore:original.normalizedReadableText));
      assert.ok(left.cue.textSource.endsWith('#'+lineId));
    }else{
      assert.equal(left.cue.text,null);assert.ok(left.cue.presentationSource.endsWith('#'+presentation));
      assert.equal((await act(x,b,room,'roomAct',{cueId:left.cue.id})).body.code,'THEATER_NO_FIXED_LINE');
    }
    // A server script cue is a read projection, not an optimistic roomSpeak or
    // a completed-play receipt. Both actual actor rows remain untouched.
    assert.ok(left.actors.every(actor=>actor.text===''));assert.ok(right.actors.every(actor=>actor.text===''));
    assert.equal(x.inspect(db=>db.prepare("SELECT COUNT(*) n FROM theater_room_members WHERE speech<>''").get().n),0);
    assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) n FROM theater_room_participations WHERE receipt_id IS NOT NULL').get().n),0);
    assert.equal(x.inspect(db=>db.prepare('SELECT COUNT(*) n FROM mission_receipts').get().n),0);
    assert.equal(x.store.getProfile(a.account).coins,3000);assert.equal(x.store.getProfile(b.account).coins,3000);
    assert.equal(replies[0].body.theater.sharedRules.scriptRecovered,false);
  }
});
