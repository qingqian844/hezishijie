import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';
import {YINWEI_MISSIONS} from '../server/yinwei-mission-catalog.mjs';
import {YINWEI_DUEL_RULES as DUEL} from '../server/yinwei-duels-catalog.mjs';

const mission=(x,a)=>x.world.getYinweiMissions(a).yinweiMissions;
const act=(x,a,body)=>x.world.yinweiMissionAction(a,body);
const reject=(fn,code)=>assert.throws(fn,{code});
const count=(x,table,account)=>x.db.prepare('SELECT COUNT(*) AS n FROM '+table+(account?' WHERE account=?':'')).get(...(account?[account]:[])).n;
const tables=['users','kunta_state','kunta_items','kunta_events','kunta_actions','yinwei_mission_state','yinwei_duels','yinwei_duel_completions','yinwei_duel_locks','yinwei_mission_duel_receipts','yinwei_chapter_completions'];
const snapshot=x=>Object.fromEntries(tables.map(table=>[table,x.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));
const economic=(x,a)=>{const p=x.world.getProfile(a);return {coins:p.coins,bankCoins:p.bankCoins,inventory:p.inventory};};

function second(t,{guard=true}={}){
 const x=kuntaFixture(t),a=x.user('两场挑战甲'),b=x.user('两场挑战乙');
 for(const who of [a,b]){x.enroll(who);x.missionFight(who);act(x,who,{action:'complete',missionId:1});if(guard)act(x,who,{action:'guard',missionId:2});x.scene(who,'meditationRoom');}
 x.friends(a,b);return {x,a,b};
}
function prepareFinalTick(x,a,b,{draw=false}={}){
 const started=x.start(a,b,'standard'),id=started.id;
 for(let tick=0;tick<120;tick++){
  x.input(a,id,{horizontal:1,attack:true});x.input(b,id,{horizontal:-1,attack:draw});
  const d=x.world.getYinweiDuels(a).yinweiDuels.current;assert.equal(d?.id,id);
  const [left,right]=d.fighters;
  if(right.hp<=DUEL.attackDamage&&Math.abs(left.x-right.x)<=DUEL.attackReach&&x.now()+DUEL.tickMs>=left.attackReadyAt&&(!draw||left.hp<=DUEL.attackDamage&&x.now()+DUEL.tickMs>=right.attackReadyAt)){
   x.advance(DUEL.tickMs);return id;
  }
  x.advance(100);
 }
 assert.fail('Actual inputs must prepare the final server KO tick');
}
function challenge(x,a,b,options){
 const id=prepareFinalTick(x,a,b,options),state=x.world.getYinweiDuels(a).yinweiDuels,done=state.history.find(d=>d.id===id);
 assert.equal(done.status,'completed');assert.equal(done.missionEligible,true);assert.ok(done.receipt.id);return done;
}
function event(x,a,id){
 const r=x.db.prepare('SELECT * FROM yinwei_duel_completions WHERE account=? AND duel_id=?').get(a,id);
 const d=x.db.prepare('SELECT server,scene FROM yinwei_duels WHERE id=?').get(id);
 return {kind:'friendChallenge',completed:true,reward:null,duelId:id,receiptId:r.receipt_id,opponentAccount:r.opponent,outcome:r.outcome,completedAt:r.completed_at,server:d.server,scene:d.scene};
}
function concurrent(x,a,{action='complete',missionId=2}={}){
 const filename=x.db.prepare('PRAGMA database_list').get().file,profiles=[...x.presence.keys()].map(account=>[account,x.world.getProfile(account)]);
 const source="const {parentPort,workerData}=require('node:worker_threads');(async()=>{const {createStore}=await import(workerData.storeUrl);const profiles=new Map(workerData.profiles);const world=createStore({filename:workerData.filename,now:()=>workerData.time,getPresence:account=>({online:true,authenticated:true,...profiles.get(account)})});try{const result=workerData.action==='settle'?world.getYinweiDuels(workerData.account):world.yinweiMissionAction(workerData.account,{action:'complete',missionId:workerData.missionId});parentPort.postMessage({ok:true,replayed:result.replayed,activeId:result.yinweiMissions?.activeId});}finally{world.close();}})().catch(error=>parentPort.postMessage({ok:false,code:error.code,message:error.message}));";
 return Promise.all([1,2].map(()=>new Promise((resolve,reject)=>{const worker=new Worker(source,{eval:true,workerData:{filename,account:a,action,missionId,time:x.now(),profiles,storeUrl:new URL('../server/store.mjs',import.meta.url).href}});worker.once('message',resolve);worker.once('error',reject);worker.once('exit',code=>{if(code!==0)reject(new Error('worker exit '+code));});})));
}

test('two real challenge settlements gate readiness for both winner and loser; only manual completion grants +100 once',t=>{
 const {x,a,b}=second(t),before=[a,b].map(who=>({xp:x.world.getKunta(who).kunta.totalXp,economic:economic(x,who)}));
 assert.equal(YINWEI_MISSIONS[1].friendChallenges,2);
 for(const who of [a,b]){assert.equal(mission(x,who).progress.friendChallenges,0);assert.equal(mission(x,who).ready,false);reject(()=>act(x,who,{action:'complete',missionId:2}),'YINWEI_NOT_READY');}
 const first=challenge(x,a,b);assert.equal(first.receipt.outcome,'won');assert.equal(event(x,b,first.id).outcome,'lost');
 for(const [i,who] of [a,b].entries()){assert.equal(mission(x,who).progress.friendChallenges,1);assert.equal(mission(x,who).ready,false);assert.equal(x.world.getKunta(who).kunta.totalXp,before[i].xp);reject(()=>act(x,who,{action:'complete',missionId:2}),'YINWEI_NOT_READY');}
 const firstState=snapshot(x);x.reopen();assert.deepEqual(snapshot(x),firstState);
 const secondMatch=challenge(x,a,b);assert.notEqual(secondMatch.id,first.id);
 for(const [i,who] of [a,b].entries()){
  assert.equal(mission(x,who).progress.friendChallenges,2);assert.equal(mission(x,who).ready,true);assert.equal(x.world.getKunta(who).kunta.totalXp,before[i].xp);assert.equal(count(x,'yinwei_mission_duel_receipts',who),2);
  const done=act(x,who,{action:'complete',missionId:2});assert.equal(done.yinweiMissions.activeId,3);assert.equal(x.world.getKunta(who).kunta.totalXp,before[i].xp+100);assert.equal(act(x,who,{action:'complete',missionId:2}).replayed,true);assert.equal(x.world.getKunta(who).kunta.totalXp,before[i].xp+100);assert.deepEqual(economic(x,who),before[i].economic);
  const award=done.yinweiMissions.completed.at(-1).reward,guard=x.world.getKunta(who).kunta;
  assert.deepEqual(award,{xpAdded:100,ordersAdded:30,coinsAdded:0,itemsGranted:[{itemId:'local:base-badge',name:'密道徽章'}]});
  assert.equal(guard.secretOrders,50);assert.equal(guard.bag.filter(item=>item.itemId==='local:base-badge').length,1);
 }
});

test('a real simultaneous knockout draw counts one challenge for each participant',t=>{
 const {x,a,b}=second(t),first=challenge(x,a,b,{draw:true});assert.equal(first.winner,null);assert.equal(first.receipt.outcome,'draw');assert.equal(event(x,b,first.id).outcome,'draw');
 for(const who of [a,b]){assert.equal(mission(x,who).progress.friendChallenges,1);assert.equal(mission(x,who).ready,false);}
 challenge(x,a,b,{draw:true});for(const who of [a,b]){assert.equal(mission(x,who).progress.friendChallenges,2);assert.equal(mission(x,who).ready,true);}
});

test('real receipt replay, repeated sweeps, and a third completed challenge cannot duplicate or exceed two',t=>{
 const {x,a,b}=second(t),first=challenge(x,a,b),revision=mission(x,a).revision;
 for(let i=0;i<3;i++){assert.equal(x.world.recordYinweiFriendChallenge(a,event(x,a,first.id)).recorded,false);x.world.sweepYinweiDuels();}
 assert.equal(mission(x,a).revision,revision);assert.equal(mission(x,a).progress.friendChallenges,1);assert.equal(count(x,'yinwei_mission_duel_receipts',a),1);
 challenge(x,a,b);challenge(x,a,b);for(const who of [a,b]){assert.equal(mission(x,who).progress.friendChallenges,2);assert.equal(mission(x,who).ready,true);assert.equal(count(x,'yinwei_mission_duel_receipts',who),3);}
});

test('completed before guard is not backcredited; account, opponent, server, scene, reward and public counters cannot be forged',t=>{
 const {x,a,b}=second(t,{guard:false}),first=challenge(x,a,b);for(const who of [a,b])assert.equal(mission(x,who).progress.friendChallenges,0);
 x.advance(1);for(const who of [a,b]){x.scene(who,'midao');act(x,who,{action:'guard',missionId:2});x.scene(who,'meditationRoom');}
 assert.equal(x.world.recordYinweiFriendChallenge(a,event(x,a,first.id)).recorded,false);assert.equal(mission(x,a).progress.friendChallenges,0);
 const real=challenge(x,a,b),realEvent=event(x,a,real.id),before=snapshot(x);
 for(const extra of [{opponentAccount:a},{receiptId:event(x,b,real.id).receiptId},{outcome:'draw'},{server:2},{scene:'midao'},{reward:50},{completed:false}])reject(()=>x.world.recordYinweiFriendChallenge(a,{...realEvent,...extra}),'YINWEI_DUEL_RECEIPT');
 reject(()=>x.world.recordYinweiFriendChallenge(b,realEvent),'YINWEI_DUEL_RECEIPT');
 for(const extra of [{friendChallenges:2},{wins:2},{account:b},{receiptId:realEvent.receiptId}])reject(()=>act(x,a,{action:'complete',missionId:2,...extra}),'YINWEI_FIELDS');
 assert.deepEqual(snapshot(x),before);x.scene(a,'midao');assert.equal(x.world.recordYinweiFriendChallenge(a,realEvent).recorded,false);assert.equal(mission(x,a).progress.friendChallenges,1);
});

test('abandoned and nonparticipating matches issue no completion and cannot satisfy the second challenge',t=>{
 const {x,a,b}=second(t);challenge(x,a,b);const d=x.start(a,b,'standard');x.duel(a,{action:'leave',duelId:d.id});
 assert.equal(count(x,'yinwei_duel_completions',a),1);for(const who of [a,b]){assert.equal(mission(x,who).progress.friendChallenges,1);assert.equal(mission(x,who).ready,false);}
 const empty=x.start(a,b,'standard');x.advance(DUEL.battleMs+1);const expired=x.world.getYinweiDuels(a).yinweiDuels.history.find(row=>row.id===empty.id);assert.equal(expired.status,'expired');assert.equal(count(x,'yinwei_duel_completions',a),1);
});

test('two SQLite connections racing the final KO settle both receipts and both counters exactly once',async t=>{
 const {x,a,b}=second(t);challenge(x,a,b);const id=prepareFinalTick(x,a,b),results=await concurrent(x,a,{action:'settle'});
 assert.ok(results.every(r=>r.ok),JSON.stringify(results));assert.equal(x.db.prepare('SELECT status FROM yinwei_duels WHERE id=?').get(id).status,'completed');assert.equal(count(x,'yinwei_duel_locks'),0);
 for(const who of [a,b]){assert.equal(count(x,'yinwei_duel_completions',who),2);assert.equal(count(x,'yinwei_mission_duel_receipts',who),2);assert.equal(mission(x,who).progress.friendChallenges,2);assert.equal(mission(x,who).ready,true);assert.equal(x.world.getKunta(who).kunta.totalXp,100);}
});

test('second participant persistence failure rolls the KO, first participant counter and both receipts back together',t=>{
 const {x,a,b}=second(t);challenge(x,a,b);const id=prepareFinalTick(x,a,b),before=snapshot(x);
 x.db.exec(`CREATE TRIGGER fail_second_friend_save BEFORE UPDATE ON yinwei_mission_state WHEN NEW.account='${b}' BEGIN SELECT RAISE(ABORT,'second-friend-save-failure'); END;`);
 assert.throws(()=>x.world.getYinweiDuels(a),/second-friend-save-failure/);assert.deepEqual(snapshot(x),before);x.db.exec('DROP TRIGGER fail_second_friend_save');
 const done=x.world.getYinweiDuels(a).yinweiDuels.history.find(d=>d.id===id);assert.equal(done.status,'completed');for(const who of [a,b]){assert.equal(mission(x,who).progress.friendChallenges,2);assert.equal(count(x,'yinwei_mission_duel_receipts',who),2);}
});

test('concurrent manual completion produces one chapter receipt and +100 once; completed historical chapters stay complete after reopen',async t=>{
 const {x,a,b}=second(t);challenge(x,a,b);challenge(x,a,b);const beforeXp=x.world.getKunta(a).kunta.totalXp,results=await concurrent(x,a);
 assert.ok(results.every(r=>r.ok&&r.activeId===3),JSON.stringify(results));assert.equal(results.filter(r=>r.replayed===true).length,1);assert.equal(count(x,'yinwei_chapter_completions',a),2);assert.equal(x.world.getKunta(a).kunta.totalXp,beforeXp+100);
 const completed=structuredClone(mission(x,a).completed),history=snapshot(x);x.reopen();assert.deepEqual(snapshot(x),history);assert.deepEqual(mission(x,a).completed,completed);assert.equal(mission(x,a).activeId,3);assert.equal(act(x,a,{action:'complete',missionId:2}).replayed,true);assert.equal(x.world.getKunta(a).kunta.totalXp,beforeXp+100);
});

test('manual completion persistence failure rolls chapter receipt and +100 growth back; retry succeeds once',t=>{
 const {x,a,b}=second(t);challenge(x,a,b);challenge(x,a,b);const before=snapshot(x);
 x.db.exec("CREATE TRIGGER fail_complete_save BEFORE UPDATE ON yinwei_mission_state BEGIN SELECT RAISE(ABORT,'manual-complete-save-failure'); END;");
 assert.throws(()=>act(x,a,{action:'complete',missionId:2}),/manual-complete-save-failure/);assert.deepEqual(snapshot(x),before);x.db.exec('DROP TRIGGER fail_complete_save');
 act(x,a,{action:'complete',missionId:2});assert.equal(x.world.getKunta(a).kunta.totalXp,200);assert.equal(act(x,a,{action:'complete',missionId:2}).replayed,true);assert.equal(x.world.getKunta(a).kunta.totalXp,200);
});

test('version3 unfinished one-receipt state remains 1/2 without schema/data migration and completed legacy history is never downgraded',t=>{
 const {x,a,b}=second(t);challenge(x,a,b);const raw=x.db.prepare('SELECT data FROM yinwei_mission_state WHERE account=?').get(a).data;
 const schema=x.db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name").all();x.reopen();assert.equal(mission(x,a).version,3);assert.equal(mission(x,a).progress.friendChallenges,1);assert.equal(mission(x,a).ready,false);assert.equal(x.db.prepare('SELECT data FROM yinwei_mission_state WHERE account=?').get(a).data,raw);assert.deepEqual(x.db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name").all(),schema);
 challenge(x,a,b);act(x,a,{action:'complete',missionId:2});const completed=structuredClone(mission(x,a).completed),xp=x.world.getKunta(a).kunta.totalXp;
 // Compatibility fixture: old releases could already have completed section 2
 // after one receipt. That completed history remains authoritative, regardless
 // of the newly required count for currently unfinished sections.
 const legacy=JSON.parse(x.db.prepare('SELECT data FROM yinwei_mission_state WHERE account=?').get(a).data);legacy.version=2;legacy.progress={guard:true,guardAt:x.now(),wins:2,appearance:false,friendChallenges:1};
 x.db.prepare('UPDATE yinwei_mission_state SET data=? WHERE account=?').run(JSON.stringify(legacy),a);x.reopen();assert.equal(mission(x,a).activeId,3);assert.deepEqual(mission(x,a).completed,completed);assert.equal(act(x,a,{action:'complete',missionId:2}).replayed,true);assert.equal(x.world.getKunta(a).kunta.totalXp,xp);assert.equal(count(x,'yinwei_chapter_completions',a),2);
});
