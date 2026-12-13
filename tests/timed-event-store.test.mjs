import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Worker} from 'node:worker_threads';
import {TIMED_EVENT_RULES as R,timedEventCatalog,timedEventDay} from '../server/timed-event-catalog.mjs';
import {timedFixture} from './timed-events-fixture.mjs';

async function parallelClaims(x,account,requestIds){
  const start=new SharedArrayBuffer(4),workers=requestIds.map(requestId=>new Worker(new URL('./timed-events-claim-worker.mjs',import.meta.url),{execArgv:[],workerData:{filename:x.filename,account,now:x.now(),requestId,start}}));
  const ready=workers.map(worker=>new Promise((resolve,reject)=>{worker.once('message',message=>message.type==='ready'?resolve():reject(Error('worker not ready')));worker.once('error',reject);}));
  const results=workers.map(worker=>new Promise((resolve,reject)=>{worker.on('message',message=>{if(message.type==='result')resolve(message);});worker.once('error',reject);}));
  const exits=workers.map(worker=>new Promise((resolve,reject)=>{worker.once('exit',code=>code===0?resolve():reject(Error('claim worker exited '+code)));worker.once('error',reject);}));
  await Promise.all(ready);Atomics.store(new Int32Array(start),0,1);Atomics.notify(new Int32Array(start),0,workers.length);const replies=await Promise.all(results);await Promise.all(exits);return replies;
}

test('desert catalog recovers the item quantity and window but separates the shop price and absent original hotspot',()=>{
  const c=timedEventCatalog();assert.equal(c.rules,R);assert.equal(c.events.length,1);assert.deepEqual(c.events[0].item,{id:'12113',name:'冰弹',quantity:200});assert.equal(c.events[0].scene,'6');assert.equal(c.events[0].cost,0);
  assert.equal(R.source.ordinaryCatalogPrice,5);assert.equal(R.source.originalSceneId,'141');assert.equal(R.source.hotspotCoordinatesRecovered,false);assert.equal(c.events[0].iconUrl,null);
  assert.equal(timedEventDay(Date.UTC(2026,9,5,16)),'2026-10-06');assert.throws(()=>timedEventDay(-1),RangeError);
});
test('fresh state does not copy recorded claim status or grant ice, and GET never changes an old profile',t=>{
  const x=timedFixture(t),a=x.user(),before=x.snapshot(),r=x.event.getTimedEvents(a),e=r.timedEvents.events[0];assert.equal(r.timedEvents.day,'2026-10-06');assert.equal(e.active,true);assert.equal(e.canClaim,true);assert.equal(e.claimed,false);assert.equal(e.claim,null);assert.equal(e.owned,0);
  assert.equal(e.windowStart,Date.UTC(2026,9,6,7));assert.equal(e.windowEnd,Date.UTC(2026,9,6,8));assert.equal(e.remainingMs,3600000);assert.equal(x.snapshot(),before);
});
test('15:00 inclusive grants exactly two hundred real ice rows for free and preserves existing progress, unrelated items and wallets',t=>{
  const x=timedFixture(t),a=x.user();x.patch(a,p=>{p.inventory.items.push(['已有物','12023'],['冰弹','12113']);});const before=x.profile(a),r=x.claim(a,'first-real-ice-claim');assert.equal(r.replayed,false);assert.equal(r.receipt.day,'2026-10-06');assert.equal(r.receipt.claimedAt,x.now());assert.deepEqual(r.receipt.item,{id:'12113',name:'冰弹',quantity:200});
  assert.equal(r.profile.revision,before.revision+1);assert.equal(r.profile.coins,before.coins);assert.equal(r.profile.bankCoins,before.bankCoins);assert.deepEqual(r.profile.savedProgress,before.savedProgress);assert.deepEqual(r.profile.inventory.items.slice(0,2),before.inventory.items);
  assert.equal(r.profile.inventory.items.filter(row=>row[1]==='12113').length,201);assert.equal(r.timedEvents.events[0].claimed,true);assert.equal(r.timedEvents.events[0].canClaim,false);assert.equal(r.timedEvents.events[0].owned,201);
  assert.equal(x.db.prepare('SELECT count(*) n FROM timed_event_claims').get().n,1);
});
test('window boundaries reject 14:59:59.999 and 16:00 exactly while accepting 15:59:59.999',t=>{
  const x=timedFixture(t),a=x.user();x.setTime(Date.UTC(2026,9,6,6,59,59,999));let before=x.snapshot();assert.throws(()=>x.claim(a),{code:'TIMED_EVENT_CLOSED'});assert.equal(x.snapshot(),before);assert.equal(x.event.getTimedEvents(a).timedEvents.events[0].remainingMs,1);
  x.setTime(Date.UTC(2026,9,6,7,59,59,999));assert.equal(x.claim(a).receipt.item.quantity,200);const b=x.user();x.advance(1);before=x.snapshot();assert.throws(()=>x.claim(b),{code:'TIMED_EVENT_CLOSED'});assert.equal(x.snapshot(),before);assert.equal(x.event.getTimedEvents(b).timedEvents.events[0].active,false);
});
test('stored scene and owner context reject out-of-scene claims and a body cannot impersonate the desert location',t=>{
  const x=timedFixture(t),a=x.user();x.patch(a,p=>{p.scene='coffee2';});let before=x.snapshot();assert.throws(()=>x.claim(a),{code:'TIMED_EVENT_SCENE_REQUIRED',status:403});assert.equal(x.snapshot(),before);
  assert.throws(()=>x.event.claimTimedEvent(a,{eventId:'local-desert-ice-daily',requestId:'fake-scene-request',scene:'6'}),{code:'UNKNOWN_FIELD'});x.patch(a,p=>{p.scene='6';p.visitOwner='7619999';});before=x.snapshot();assert.throws(()=>x.claim(a),{code:'TIMED_EVENT_SCENE_REQUIRED'});assert.equal(x.snapshot(),before);x.patch(a,p=>{delete p.visitOwner;});assert.equal(x.claim(a).profile.inventory.items.length,200);
});
test('nonce replay is immutable and daily uniqueness prevents a second request from multiplying the quantity',t=>{
  const x=timedFixture(t),a=x.user(),first=x.claim(a,'repeat-ice-request'),before=x.snapshot(),replay=x.claim(a,'repeat-ice-request');assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,first.receipt);assert.equal(x.snapshot(),before);
  assert.throws(()=>x.claim(a,'another-ice-request'),{code:'TIMED_EVENT_ALREADY_CLAIMED'});assert.equal(x.snapshot(),before);assert.equal(x.profile(a).inventory.items.length,200);
});
test('a next-day old nonce returns its original receipt without reserving today, while a fresh nonce claims only today',t=>{
  const x=timedFixture(t),a=x.user(),first=x.claim(a,'old-day-ice-request');x.advance(86400000);const before=x.snapshot(),replayed=x.claim(a,'old-day-ice-request');assert.equal(replayed.receipt.day,'2026-10-06');assert.equal(replayed.timedEvents.day,'2026-10-07');assert.equal(replayed.timedEvents.events[0].claimed,false);assert.equal(replayed.timedEvents.events[0].canClaim,true);assert.equal(x.snapshot(),before);
  const next=x.claim(a,'new-day-ice-request');assert.equal(next.receipt.day,'2026-10-07');assert.notEqual(next.receipt.id,first.receipt.id);assert.equal(next.profile.inventory.items.length,400);assert.equal(x.db.prepare('SELECT count(*) n FROM timed_event_claims').get().n,2);
  x.patch(a,p=>{p.scene='coffee2';});x.advance(3600000);const moved=x.snapshot();assert.equal(x.claim(a,'old-day-ice-request').replayed,true);assert.equal(x.snapshot(),moved);
});
test('different real accounts may use the same nonce but cannot supply another actor or counterfeit count, currency or time',t=>{
  const x=timedFixture(t),a=x.user(),b=x.user('另一个用户'),first=x.claim(a,'shared-ice-request');assert.equal(x.profile(b).inventory.items.length,0);const second=x.claim(b,'shared-ice-request');assert.notEqual(first.receipt.id,second.receipt.id);
  for(const extra of [{account:b},{sender:b},{target:b},{quantity:20000},{itemId:'12112'},{coins:200},{cost:0},{price:5},{day:'2026-10-07'},{at:x.now()+86400000}]){const before=x.snapshot();assert.throws(()=>x.event.claimTimedEvent(a,{eventId:'local-desert-ice-daily',requestId:randomUUID(),...extra}),{code:'UNKNOWN_FIELD'});assert.equal(x.snapshot(),before);}
  assert.throws(()=>x.event.claimTimedEvent('7619999',{eventId:'local-desert-ice-daily',requestId:'missing-actor-ice'}),{code:'ACCOUNT_NOT_FOUND'});
});
test('capacity checks allow an exact ten-thousand-item result and roll back even a single excess row',t=>{
  const x=timedFixture(t),a=x.user(),b=x.user('满背包');x.patch(a,p=>{p.inventory.items=Array.from({length:9800},()=>['已有物','existing']);});x.patch(b,p=>{p.inventory.items=Array.from({length:9801},()=>['已有物','existing']);});
  const before=x.snapshot();assert.throws(()=>x.claim(b,'capacity-failed-ice'),{code:'TIMED_EVENT_INVENTORY_FULL'});assert.equal(x.snapshot(),before);assert.equal(x.claim(a).profile.inventory.items.length,10000);
  x.patch(b,p=>{p.inventory.items.pop();});assert.equal(x.claim(b,'capacity-failed-ice').profile.inventory.items.length,10000);
});
test('a failed persistence or invalid wallet cannot leave any grant or claim receipt behind, and the same nonce can retry',t=>{
  const x=timedFixture(t),a=x.user();let before=x.snapshot();x.failPersist(true);assert.throws(()=>x.claim(a,'rollback-ice-request'),/injected timed-event persistence failure/);assert.equal(x.snapshot(),before);x.failPersist(false);
  x.patch(a,p=>{p.coins=-1;});before=x.snapshot();assert.throws(()=>x.claim(a,'rollback-ice-request'),{code:'BALANCE_LIMIT'});assert.equal(x.snapshot(),before);x.patch(a,p=>{p.coins=3000;});assert.equal(x.claim(a,'rollback-ice-request').profile.inventory.items.length,200);
});
test('restart preserves receipts and the real inventory and cannot award a second same-day batch',t=>{
  const x=timedFixture(t),a=x.user(),first=x.claim(a,'restart-ice-request');x.reopen();const before=x.snapshot(),r=x.claim(a,'restart-ice-request');assert.deepEqual(r.receipt,first.receipt);assert.equal(r.replayed,true);assert.equal(x.snapshot(),before);assert.equal(x.event.getTimedEvents(a).timedEvents.events[0].owned,200);assert.throws(()=>x.claim(a),{code:'TIMED_EVENT_ALREADY_CLAIMED'});
});
test('two database connections racing the same nonce commit exactly one batch and identical receipt',async t=>{
  const x=timedFixture(t),a=x.user(),second=x.open(),body={eventId:'local-desert-ice-daily',requestId:'racing-identical-ice'};
  const replies=await Promise.all([Promise.resolve().then(()=>x.event.claimTimedEvent(a,body)),Promise.resolve().then(()=>second.event.claimTimedEvent(a,body))]);assert.equal(replies.filter(r=>!r.replayed).length,1);assert.equal(replies[0].receipt.id,replies[1].receipt.id);assert.equal(x.profile(a).inventory.items.length,200);assert.equal(x.db.prepare('SELECT count(*) n FROM timed_event_claims').get().n,1);
});
test('two different request nonces racing one day cannot bypass the account daily ledger',async t=>{
  const x=timedFixture(t),a=x.user(),second=x.open();const results=await Promise.allSettled([Promise.resolve().then(()=>x.claim(a,'racing-first-ice')),Promise.resolve().then(()=>second.event.claimTimedEvent(a,{eventId:'local-desert-ice-daily',requestId:'racing-second-ice'}))]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.code,'TIMED_EVENT_ALREADY_CLAIMED');assert.equal(x.profile(a).inventory.items.length,200);
});
test('simultaneously released worker threads serialize a real same-nonce SQLite claim to one grant and one replay',{timeout:10000},async t=>{
  const x=timedFixture(t),a=x.user(),results=await parallelClaims(x,a,['worker-same-ice-request','worker-same-ice-request']);assert.ok(results.every(r=>r.ok));assert.equal(results.filter(r=>!r.replayed).length,1);assert.equal(results[0].id,results[1].id);assert.equal(x.profile(a).inventory.items.length,200);assert.equal(x.profile(a).revision,1);assert.equal(x.db.prepare('SELECT count(*) n FROM timed_event_claims').get().n,1);
});
test('simultaneously released worker threads with different nonces cannot each award the same daily event',{timeout:10000},async t=>{
  const x=timedFixture(t),a=x.user(),results=await parallelClaims(x,a,['worker-first-ice-request','worker-second-ice-request']);assert.equal(results.filter(r=>r.ok).length,1);assert.equal(results.find(r=>!r.ok).code,'TIMED_EVENT_ALREADY_CLAIMED');assert.equal(x.profile(a).inventory.items.length,200);assert.equal(x.profile(a).revision,1);assert.equal(x.db.prepare('SELECT count(*) n FROM timed_event_claims').get().n,1);
});
test('SQL checks reject forged quantities, IDs, windows and day dates even if a future code path tries to insert them',t=>{
  const x=timedFixture(t),a=x.user(),insert=x.db.prepare('INSERT INTO timed_event_claims VALUES(?,?,?,?,?,?,?,?,?,?)');
  const valid=[randomUUID(),a,'local-desert-ice-daily','2026-10-06','sql-guard-request','f'.repeat(64),'6','12113',200,x.now()];
  for(const [index,value] of [[2,'invented'],[3,'2026-10-07'],[6,'coffee2'],[7,'12112'],[8,201],[9,Date.UTC(2026,9,6,8)]]){const row=[...valid];row[index]=value;assert.throws(()=>insert.run(...row),/CHECK constraint failed/);}assert.equal(x.db.prepare('SELECT count(*) n FROM timed_event_claims').get().n,0);
});
test('request and clock validation fail without mutation, and malformed legacy inventory is never replaced with an empty bag',t=>{
  const x=timedFixture(t),a=x.user();for(const requestId of [undefined,'short',null,123,'bad nonce'])assert.throws(()=>x.event.claimTimedEvent(a,{eventId:'local-desert-ice-daily',requestId}),{code:'INVALID_TIMED_EVENT_REQUEST'});
  assert.throws(()=>x.event.claimTimedEvent(a,{eventId:'12113',requestId:'wrong-event-id'}),{code:'INVALID_TIMED_EVENT'});let before=x.snapshot();x.setTime(Infinity);assert.throws(()=>x.claim(a),{code:'TIMED_EVENT_TIME_INVALID'});assert.equal(x.snapshot(),before);
  x.setTime(Date.UTC(2026,9,6,7));x.patch(a,p=>{p.inventory.items={unknown:'preserve'};});before=x.snapshot();assert.throws(()=>x.claim(a),{code:'TIMED_EVENT_INVENTORY_INVALID'});assert.equal(x.snapshot(),before);
});
