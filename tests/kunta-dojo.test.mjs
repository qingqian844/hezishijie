import test from 'node:test';
import assert from 'node:assert/strict';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';

function school(t){
 const x=kuntaFixture(t),a=x.user('青松');
 x.enroll(a);x.scene(a,'meditationRoom');
 const me=()=>x.world.getKunta(a).kunta;
 const act=(action,fields={})=>x.act(a,{action,expectedRevision:x.revision(a),...fields});
 return {x,a,me,act};
}
const hour=3600000;

test('three courses, personal clock survives travel and restart, one atomic gain, nonce replay',t=>{
 const {x,a,me,act}=school(t),start=x.now(),before=x.world.getProfile(a);
 const first=me(),revision=first.revision;
 assert.deepEqual(first.dojo.courses.map(r=>[r.id,r.name,r.minutes,r.level,r.popularity]),[[1,'拉筋练骨',60,1,0],[2,'研读秘籍',90,21,10],[3,'打扫道场',120,31,50]]);
 assert.deepEqual(first.dojo.courses[0].gain,{bands:5,coins:120,energy:3});
 assert.deepEqual(first.dojo.unlocked,[1]);assert.equal(first.dojo.energy,100);
 assert.equal(me().revision,revision);
 assert.throws(()=>act('startTraining',{courseId:2}),{code:'KUNTA_TRAINING_LOCKED'});
 assert.throws(()=>act('unlockTraining',{courseId:2}),{code:'KUNTA_TRAINING_LEVEL'});
 const body={courseId:1,requestId:x.id(),expectedRevision:revision};
 const begun=act('startTraining',body),job=begun.kunta.dojo.active;
 assert.equal(job.startedAt,start);assert.equal(job.endsAt,start+hour);
 assert.deepEqual(act('startTraining',body).kunta.dojo.active,job);
 assert.throws(()=>act('startTraining',{courseId:1}),{code:'KUNTA_TRAINING_ACTIVE'});
 const claim={trainingId:job.id,requestId:x.id(),expectedRevision:me().revision};
 assert.throws(()=>act('claimTraining',{...claim,xp:99}),{code:'KUNTA_FIELDS'});
 assert.throws(()=>act('claimTraining',{...claim,trainingId:x.id()}),{code:'KUNTA_TRAINING_MISSING'});
 x.scene(a,'1');x.advance(hour-1);x.reopen();
 assert.deepEqual(me().dojo.active,job);assert.throws(()=>act('claimTraining',claim),{code:'KUNTA_TRAINING_SCENE'});
 x.scene(a,'meditationRoom');assert.throws(()=>act('claimTraining',claim),{code:'KUNTA_TRAINING_EARLY'});
 x.advance(1);
 const res=act('claimTraining',claim);
 assert.equal(res.kunta.dojo.active,null);assert.equal(res.kunta.dojo.bands,5);assert.equal(res.kunta.dojo.mud,1);
 assert.equal(res.kunta.dojo.popularity,2);assert.equal(res.kunta.secretOrders,2);
 assert.equal(res.trainingReceipt.energyAdded,0);assert.equal(res.kunta.totalXp,12);
 assert.equal(res.profile.coins,before.coins+120);
 x.reopen();const replay=act('claimTraining',claim);
 assert.equal(replay.replayed,true);assert.deepEqual(replay.trainingReceipt,res.trainingReceipt);
 assert.equal(replay.profile.coins,before.coins+120);assert.equal(me().totalXp,12);
 assert.throws(()=>act('claimTraining',{trainingId:job.id}),{code:'KUNTA_TRAINING_MISSING'});
 assert.equal(x.db.prepare("SELECT COUNT(*) AS n FROM kunta_events WHERE source_kind='dojo'").get().n,2);
});

test('level, fame and all three resources gate permanent unlocks without a partial debit',t=>{
 const {x,a,me,act}=school(t);
 x.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',30200) WHERE account=?").run(a);
 const seed=(totalXp,popularity,orders,mud)=>{
  const saved=JSON.parse(x.db.prepare('SELECT data FROM kunta_state WHERE account=?').get(a).data);
  saved.totalXp=totalXp;saved.secretOrders=orders;saved.dojo={...saved.dojo,popularity,mud};
  x.db.prepare('UPDATE kunta_state SET data=? WHERE account=?').run(JSON.stringify(saved),a);
 };
 seed(6749,10,300,120);assert.equal(me().level,20);
 assert.throws(()=>act('unlockTraining',{courseId:2}),{code:'KUNTA_TRAINING_LEVEL'});
 seed(6750,9,300,120);assert.equal(me().level,21);
 assert.throws(()=>act('unlockTraining',{courseId:2}),{code:'KUNTA_TRAINING_LEVEL'});
 seed(6750,10,99,120);
 assert.throws(()=>act('unlockTraining',{courseId:2}),{code:'KUNTA_TRAINING_COST'});
 assert.equal(me().dojo.coins,30200);assert.equal(me().dojo.mud,120);
 seed(6750,10,300,120);
 const order={courseId:2,requestId:x.id(),expectedRevision:me().revision};
 const unlocked=act('unlockTraining',order);
 assert.deepEqual(unlocked.trainingReceipt.cost,{coins:10000,orders:100,mud:20});assert.equal(unlocked.profile.coins,20200);
 assert.equal(act('unlockTraining',order).replayed,true);
 assert.throws(()=>act('unlockTraining',{courseId:2}),{code:'KUNTA_TRAINING_UNLOCKED'});
 assert.equal(me().secretOrders,200);assert.equal(me().dojo.mud,100);
 seed(13875,50,200,100);assert.deepEqual(act('unlockTraining',{courseId:3}).kunta.dojo.unlocked,[1,2,3]);
 const d=me();assert.equal(d.dojo.coins,200);assert.equal(d.secretOrders,0);assert.equal(d.dojo.mud,0);
 for(const [courseId,minutes] of [[2,90],[3,120]]){
  const task=act('startTraining',{courseId}).kunta.dojo.active;
  assert.equal(task.endsAt-x.now(),minutes*60000);
  x.advance(minutes*60000);
  const result=act('claimTraining',{trainingId:task.id});
  assert.equal(result.trainingReceipt.xpAdded,0);assert.equal(result.kunta.level,31);
 }
});

test('an aborted ledger insert restores wallet, timer, xp, private rewards and request id',t=>{
 const {x,a,me,act}=school(t);
 const job=act('startTraining',{courseId:1}).kunta.dojo.active;
 x.advance(hour);
 const before=me(),profile=x.world.getProfile(a),n=x.count('kunta_actions');
 const body={trainingId:job.id,requestId:x.id()};
 x.db.exec("CREATE TRIGGER break_receipt BEFORE INSERT ON kunta_events WHEN NEW.source_kind='dojo' BEGIN SELECT RAISE(ABORT,'failed receipt'); END");
 assert.throws(()=>act('claimTraining',body),/failed receipt/);x.db.exec('DROP TRIGGER break_receipt');
 assert.deepEqual(me(),before);assert.deepEqual(x.world.getProfile(a),profile);assert.equal(x.count('kunta_actions'),n);
 assert.equal(act('claimTraining',body).profile.coins,profile.coins+120);
});

test('energy follows server ticks across restarts, charges once on start, never to claim a victory',t=>{
 const {x,a,me,act}=school(t),body={requestId:x.id(),expectedRevision:me().revision};
 const r=act('startPractice',body);
 assert.equal(r.kunta.dojo.energy,95);assert.equal(act('startPractice',body).kunta.dojo.energy,95);
 assert.throws(()=>act('startTraining',{courseId:1}),{code:'KUNTA_BUSY'});
 x.act(a,{action:'abandon',battleId:r.kunta.practice.id});x.advance(179999);x.reopen();
 assert.equal(me().dojo.energy,95);assert.equal(me().dojo.nextEnergyAt,x.now()+1);
 x.advance(1);assert.equal(me().dojo.energy,96);
 x.advance(720000);assert.equal(me().dojo.energy,100);assert.equal(me().dojo.nextEnergyAt,null);
 const task=act('startTraining',{courseId:1}).kunta.dojo.active;
 x.advance(hour);x.scene(a,'tower1F');
 const fight=act('startTower',{targetId:1000});assert.equal(fight.kunta.dojo.energy,97);
 x.scene(a,'meditationRoom');
 const result=act('claimTraining',{trainingId:task.id});
 assert.equal(result.trainingReceipt.energyAdded,3);assert.equal(me().dojo.energy,100);
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.dojo.energy',4) WHERE account=?").run(a);
 assert.throws(()=>act('startPractice'),{code:'KUNTA_ENERGY'});x.scene(a,'tower1F');
 assert.throws(()=>act('startTower',{targetId:1000}),{code:'KUNTA_ENERGY'});
 x.advance(180000);assert.equal(act('startTower',{targetId:1000}).kunta.dojo.energy,2);
});

test('only owned energy items are debited, never on overflow or replay',t=>{
 const {x,a,me,act}=school(t),itemId='60040001';
 assert.throws(()=>act('useTonic',{itemId:'bad'}),{code:'KUNTA_TONIC'});
 assert.throws(()=>act('useTonic',{itemId}),{code:'KUNTA_TONIC_EMPTY'});
 const p=x.world.getProfile(a);p.inventory.items.push(['中瓶药水',itemId,3]);
 x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a);
 assert.deepEqual(me().dojo.tonics,[{name:'中瓶药水',itemId,energy:5,quantity:1}]);
 assert.throws(()=>act('useTonic',{itemId}),{code:'KUNTA_ENERGY_FULL'});
 const b=act('startPractice').kunta.practice;x.act(a,{action:'abandon',battleId:b.id});
 x.advance(180000);const body={requestId:x.id(),expectedRevision:me().revision,itemId};
 const result=act('useTonic',body);assert.equal(result.trainingReceipt.energyAdded,4);assert.equal(result.kunta.dojo.energy,100);
 assert.deepEqual(result.kunta.dojo.tonics,[]);assert.equal(act('useTonic',body).replayed,true);
 assert.throws(()=>act('useTonic',{itemId}),{code:'KUNTA_TONIC_EMPTY'});
});
