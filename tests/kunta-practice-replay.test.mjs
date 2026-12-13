import test from 'node:test';
import assert from 'node:assert/strict';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';

const snapshot=x=>Object.fromEntries(['kunta_state','kunta_items','kunta_events','kunta_actions','kunta_practices','yinwei_practice_completions'].map(table=>[table,x.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));
const economic=(x,a)=>{const p=x.world.getProfile(a);return {coins:p.coins,bankCoins:p.bankCoins,inventory:p.inventory};};

function practice(x,a,kind){
 const start={action:'startPractice',requestId:x.id(),expectedRevision:x.revision(a)},started=x.world.kuntaAction(a,start);
 if(kind==='start')return {body:start,previous:started.kunta};
 const b=started.kunta.practice,body={action:'turn',requestId:x.id(),battleId:b.id,turn:0,move:'attack'};
 x.advance(401);return {body,previous:x.world.kuntaAction(a,body).kunta};
}

for(const kind of ['start','turn']){
 test('matching '+kind+' nonce at exact expiry commits one canonical terminal receipt and survives restart',t=>{
  const x=kuntaFixture(t),a=x.user();x.enroll(a);const {body,previous}=practice(x,a,kind),b=previous.practice,before=economic(x,a);
  const oldAction=x.db.prepare('SELECT * FROM kunta_actions WHERE account=? AND request_id=?').get(a,body.requestId),actions=x.count('kunta_actions'),events=x.count('kunta_events');
  x.advance(b.expiresAt-x.now());
  // Replay itself must persist expiry; no private GET may perform the settlement.
  const replay=x.world.kuntaAction(a,body),current=replay.kunta;
  assert.equal(replay.replayed,true);assert.equal(current.practice.id,b.id);assert.equal(current.practice.status,'expired');assert.equal(current.busy,false);
  assert.equal(current.revision,previous.revision+1);assert.equal(current.practice.turn,b.turn);assert.equal(current.practice.enemyHp,b.enemyHp);assert.equal(current.practice.attacks,b.attacks);
  assert.equal(current.practice.receipt.kind,'kuntaPractice');assert.equal(current.practice.receipt.outcome,'expired');assert.equal(current.practice.receipt.qualified,false);
  assert.equal(current.practice.receipt.xpAdded,0);assert.deepEqual(current.practice.receipt.itemsGranted,[]);assert.equal(current.practice.growth.economicReward,null);
  assert.equal(current.totalXp,previous.totalXp);assert.equal(current.practiceProgress.qualifiedWins,0);assert.deepEqual(current.bag,previous.bag);assert.deepEqual(economic(x,a),before);
  assert.equal(x.count('yinwei_practice_completions'),1);assert.equal(x.count('kunta_events'),events+1);assert.equal(x.count('kunta_actions'),actions);
  assert.deepEqual(x.db.prepare('SELECT * FROM kunta_actions WHERE account=? AND request_id=?').get(a,body.requestId),oldAction,'permanent original fingerprint and result remain intact');
  const committed=snapshot(x);x.reopen();assert.deepEqual(x.world.kuntaAction(a,body).kunta,current);assert.deepEqual(snapshot(x),committed,'further matching retries cannot duplicate the terminal effect');
 });
}

test('conflicting start and turn nonces cannot expire a practice or alter any gameplay row',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);const start=practice(x,a,'start'),b=start.previous.practice,turn={action:'turn',requestId:x.id(),battleId:b.id,turn:0,move:'attack'};
 x.advance(401);x.world.kuntaAction(a,turn);x.advance(b.expiresAt-x.now());const before=snapshot(x);
 for(const body of [{...start.body,expectedRevision:start.body.expectedRevision+1},{...turn,move:'defend'}]){
  assert.throws(()=>x.world.kuntaAction(a,body),{code:'KUNTA_REQUEST_CONFLICT'});assert.deepEqual(snapshot(x),before);
 }
 assert.equal(x.count('yinwei_practice_completions'),0);assert.equal(x.db.prepare('SELECT json_extract(data,\'$.status\') AS status FROM kunta_practices WHERE id=?').get(b.id).status,'active');
});

test('matching replay expiry rolls back snapshot, ledger and growth together on failure then safely retries',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);const {body,previous}=practice(x,a,'turn');x.advance(previous.practice.expiresAt-x.now());
 const before=snapshot(x);x.db.exec("CREATE TRIGGER fail_replay_expiry BEFORE INSERT ON kunta_events WHEN NEW.source_kind='practice' BEGIN SELECT RAISE(ABORT,'isolated-replay-expiry-failure'); END;");
 assert.throws(()=>x.world.kuntaAction(a,body),/isolated-replay-expiry-failure/);assert.deepEqual(snapshot(x),before,'failed expiry cannot leave a completion without its effect or rewrite the nonce');
 x.db.exec('DROP TRIGGER fail_replay_expiry');const result=x.world.kuntaAction(a,body);assert.equal(result.replayed,true);assert.equal(result.kunta.practice.status,'expired');assert.equal(result.kunta.practice.receipt.xpAdded,0);assert.equal(x.count('yinwei_practice_completions'),1);assert.equal(x.count('kunta_items'),2);
});

test('matching live replay keeps current progress and an old start cannot revive an earlier practice',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);const {body:start,previous}=practice(x,a,'start'),b=previous.practice;
 x.advance(401);const acted=x.act(a,{action:'turn',battleId:b.id,turn:0,move:'attack'}),liveBefore=snapshot(x),live=x.world.kuntaAction(a,start);
 assert.equal(live.replayed,true);assert.deepEqual(live.kunta,acted.kunta);assert.deepEqual(snapshot(x),liveBefore);
 x.act(a,{action:'abandon',battleId:b.id});const next=x.act(a,{action:'startPractice',expectedRevision:x.revision(a)}),nextBefore=snapshot(x),old=x.world.kuntaAction(a,start);
 assert.equal(old.replayed,true);assert.deepEqual(old.kunta,next.kunta);assert.notEqual(old.kunta.practice.id,b.id);assert.deepEqual(snapshot(x),nextBefore);
});
