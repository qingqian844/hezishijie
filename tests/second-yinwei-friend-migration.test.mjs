import test from 'node:test';
import assert from 'node:assert/strict';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';

const mission=(x,a)=>x.world.getYinweiMissions(a).yinweiMissions;
const act=(x,a,body)=>x.world.yinweiMissionAction(a,body);
const raw=(x,a)=>x.db.prepare('SELECT data FROM yinwei_mission_state WHERE account=?').get(a).data;
function legacyCounter(x,a,patch={}){
 const data=JSON.parse(raw(x,a));data.progress={...data.progress,friendChallenges:1,...patch};
 x.db.prepare('UPDATE yinwei_mission_state SET data=? WHERE account=?').run(JSON.stringify(data),a);return raw(x,a);
}
function fixture(t){
 const x=kuntaFixture(t),a=x.user('旧一次计数甲'),b=x.user('旧一次计数乙');
 for(const who of [a,b]){x.enroll(who);x.missionFight(who);act(x,who,{action:'complete',missionId:1});act(x,who,{action:'guard',missionId:2});x.scene(who,'meditationRoom');}
 x.friends(a,b);return {x,a,b};
}
function challenge(x,a,b){
 const d=x.start(a,b,'standard');
 for(let tick=0;tick<120;tick++){
  x.input(a,d.id,{horizontal:1,attack:true});x.input(b,d.id,{horizontal:-1});x.advance(100);
  const state=x.world.getYinweiDuels(a).yinweiDuels;
  if(!state.current){const done=state.history.find(row=>row.id===d.id);assert.equal(done.status,'completed');assert.equal(done.missionEligible,true);assert.ok(done.receipt.id);return done;}
 }
 assert.fail('Natural server inputs must reach actual KO');
}
const accepted=(x,a,id)=>x.db.prepare('SELECT * FROM yinwei_mission_duel_receipts WHERE account=? AND duel_id=?').get(a,id);

test('legacy count1 with two already accepted genuine private receipts projects 2/2 without writes and completes without an extra match',t=>{
 const {x,a,b}=fixture(t);const first=challenge(x,a,b),second=challenge(x,a,b);assert.notEqual(first.id,second.id);
 for(const who of [a,b]){
  const saved=legacyCounter(x,who),xp=x.world.getKunta(who).kunta.totalXp,state=mission(x,who);
  assert.equal(state.version,3);assert.equal(state.progress.friendChallenges,2);assert.equal(state.ready,true);assert.equal(raw(x,who),saved);assert.equal(x.world.getKunta(who).kunta.totalXp,xp);
  x.reopen();assert.equal(mission(x,who).progress.friendChallenges,2);assert.equal(raw(x,who),saved);
  act(x,who,{action:'complete',missionId:2});assert.equal(mission(x,who).activeId,3);assert.equal(x.world.getKunta(who).kunta.totalXp,xp+100);assert.equal(act(x,who,{action:'complete',missionId:2}).replayed,true);assert.equal(x.world.getKunta(who).kunta.totalXp,xp+100);
 }
});

test('duplicate accepted rows for the same duel cannot turn one genuine completion into two challenges',t=>{
 const {x,a,b}=fixture(t),first=challenge(x,a,b),receipt=accepted(x,a,first.id);legacyCounter(x,a);
 const replay=x.db.prepare('INSERT OR IGNORE INTO yinwei_mission_duel_receipts VALUES(?,?,?,?)').run(a,receipt.receipt_id,first.id,x.now());assert.equal(Number(replay.changes),0);
 x.db.prepare('INSERT INTO yinwei_mission_duel_receipts VALUES(?,?,?,?)').run(a,'legacy-duplicate-same-duel',first.id,x.now());
 assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_mission_duel_receipts WHERE account=?').get(a).n,2);assert.equal(mission(x,a).progress.friendChallenges,1);assert.equal(mission(x,a).ready,false);
 assert.throws(()=>act(x,a,{action:'complete',missionId:2}),{code:'YINWEI_NOT_READY'});
});

test('accepted receipt must match private completion account, receipt id, duel id and genuine completion outcome',t=>{
 const {x,a,b}=fixture(t);challenge(x,a,b);const second=challenge(x,a,b),receipt=accepted(x,a,second.id),peer=accepted(x,b,second.id);
 for(const patch of [{receipt_id:peer.receipt_id},{duel_id:'legacy-nonmatching-duel'},{receipt_id:'legacy-no-typed-completion'}]){
  x.db.prepare('UPDATE yinwei_mission_duel_receipts SET receipt_id=?,duel_id=? WHERE account=? AND receipt_id=?').run(patch.receipt_id||receipt.receipt_id,patch.duel_id||receipt.duel_id,a,receipt.receipt_id);legacyCounter(x,a);
  assert.equal(mission(x,a).progress.friendChallenges,1);assert.equal(mission(x,a).ready,false);
  x.db.prepare('UPDATE yinwei_mission_duel_receipts SET receipt_id=?,duel_id=? WHERE account=? AND receipt_id=?').run(receipt.receipt_id,receipt.duel_id,a,patch.receipt_id||receipt.receipt_id);
 }
 x.db.prepare('UPDATE yinwei_duel_completions SET outcome=? WHERE account=? AND duel_id=?').run('abandoned',a,second.id);legacyCounter(x,a);assert.equal(mission(x,a).progress.friendChallenges,1);assert.equal(mission(x,a).ready,false);
});

test('unaccepted actual duel history and a forged saved count cannot backfill mission challenge progress',t=>{
 const {x,a,b}=fixture(t);challenge(x,a,b);const second=challenge(x,a,b);x.db.prepare('DELETE FROM yinwei_mission_duel_receipts WHERE account=? AND duel_id=?').run(a,second.id);
 legacyCounter(x,a,{friendChallenges:99});assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_duel_completions WHERE account=?').get(a).n,2);assert.equal(mission(x,a).progress.friendChallenges,1);assert.equal(mission(x,a).ready,false);
});

test('missing current guard or guard timestamp never activates a legacy two-receipt projection',t=>{
 const {x,a,b}=fixture(t);challenge(x,a,b);challenge(x,a,b);
 for(const patch of [{guard:false},{guard:true,guardAt:null},{guard:true,guardAt:undefined}]){
  const saved=legacyCounter(x,a,patch),state=mission(x,a);assert.equal(state.progress.friendChallenges,0);assert.equal(state.ready,false);assert.equal(raw(x,a),saved);assert.throws(()=>act(x,a,{action:'complete',missionId:2}),{code:'YINWEI_NOT_READY'});
 }
});

test('invalid or absent guard time with legacy count2/99 fails closed at 0/2 and cannot complete without trusted progress',t=>{
 const {x,a,b}=fixture(t);
 assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_mission_duel_receipts WHERE account=?').get(a).n,0);
 for(const friendChallenges of [2,99])for(const patch of [{guard:true,guardAt:undefined},{guard:true,guardAt:null},{guard:true,guardAt:'2000000000000'},{guard:true,guardAt:'Infinity'},{guard:true,guardAt:Number.POSITIVE_INFINITY},{guard:false,guardAt:x.now()}]){
  const saved=legacyCounter(x,a,{...patch,friendChallenges}),state=mission(x,a);
  assert.equal(state.version,3);assert.equal(state.activeId,2);assert.equal(state.progress.friendChallenges,0);assert.equal(state.ready,false);assert.equal(raw(x,a),saved);
  assert.throws(()=>act(x,a,{action:'complete',missionId:2}),{code:'YINWEI_NOT_READY'});assert.equal(raw(x,a),saved);assert.equal(x.world.getKunta(a).kunta.totalXp,100);
 }
 x.scene(a,'midao');act(x,a,{action:'guard',missionId:2});x.scene(a,'meditationRoom');challenge(x,a,b);challenge(x,a,b);
 assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_mission_duel_receipts WHERE account=?').get(a).n,2);
 // Even two otherwise trusted prior receipts require a valid current guard.
 for(const friendChallenges of [2,99]){
  const saved=legacyCounter(x,a,{guard:true,guardAt:undefined,friendChallenges});assert.equal(mission(x,a).progress.friendChallenges,0);assert.equal(mission(x,a).ready,false);assert.equal(raw(x,a),saved);assert.throws(()=>act(x,a,{action:'complete',missionId:2}),{code:'YINWEI_NOT_READY'});
 }
});

test('fresh accepted settlement uses the same transactional projection and preserves prior guarded progress on repeated guard',t=>{
 const {x,a,b}=fixture(t);challenge(x,a,b);legacyCounter(x,a);x.advance(1);x.scene(a,'midao');act(x,a,{action:'guard',missionId:2});x.scene(a,'meditationRoom');assert.equal(mission(x,a).progress.friendChallenges,1);
 challenge(x,a,b);assert.equal(mission(x,a).progress.friendChallenges,2);assert.equal(JSON.parse(raw(x,a)).progress.friendChallenges,2);assert.equal(mission(x,a).ready,true);
 legacyCounter(x,a);challenge(x,a,b);assert.equal(JSON.parse(raw(x,a)).progress.friendChallenges,2);assert.equal(mission(x,a).progress.friendChallenges,2);
 act(x,a,{action:'complete',missionId:2});const completed=structuredClone(mission(x,a).completed),xp=x.world.getKunta(a).kunta.totalXp;
 // Deliberately retain the old counter in a completed chapter compatibility
 // row: projection applies only to active section2 and cannot touch section3.
 const done=JSON.parse(raw(x,a));done.progress.friendChallenges=1;x.db.prepare('UPDATE yinwei_mission_state SET data=? WHERE account=?').run(JSON.stringify(done),a);const saved=raw(x,a);x.reopen();const state=mission(x,a);assert.equal(state.activeId,3);assert.equal(state.progress.friendChallenges,1);assert.deepEqual(state.completed,completed);assert.equal(raw(x,a),saved);assert.equal(act(x,a,{action:'complete',missionId:2}).replayed,true);assert.equal(x.world.getKunta(a).kunta.totalXp,xp);
});
