import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';

const mission=(x,a)=>x.world.getYinweiMissions(a).yinweiMissions;
const act=(x,a,body)=>x.world.yinweiMissionAction(a,body);
const count=(x,table)=>x.db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n;
const reject=(fn,code)=>assert.throws(fn,{code});
const economic=(x,a)=>{const p=x.world.getProfile(a);return {coins:p.coins,bankCoins:p.bankCoins,inventory:p.inventory};};
const tables=['users','kunta_state','kunta_items','kunta_events','kunta_actions','kunta_tower_battles','yinwei_tower_completions','yinwei_mission_state','yinwei_mission_tower_receipts','yinwei_chapter_completions'];
const snapshot=x=>Object.fromEntries(tables.map(table=>[table,x.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));

// Complete the first two sections through genuine store actions and actual KO;
// fixture setup never writes mission, tower, receipt or combat data directly.
function third(t){
 const x=kuntaFixture(t),a=x.user('第三使命甲'),b=x.user('第三使命乙');
 for(const who of [a,b]){x.enroll(who);x.missionFight(who);act(x,who,{action:'complete',missionId:1});act(x,who,{action:'guard',missionId:2});x.scene(who,'meditationRoom');}
 x.friends(a,b);
 for(let challenge=0;challenge<2;challenge++){
  const duel=x.start(a,b),id=duel.id;let completed;
  for(let tick=0;tick<120;tick++){
   x.input(a,id,{horizontal:1,attack:true});x.input(b,id,{horizontal:-1});x.advance(100);
   const state=x.world.getYinweiDuels(a).yinweiDuels;
   if(!state.current){completed=state.history.find(row=>row.id===id);break;}
  }
  assert.equal(completed?.status,'completed');assert.equal(completed.missionEligible,true);assert.ok(completed.receipt.id);
  for(const who of [a,b]){assert.equal(mission(x,who).progress.friendChallenges,challenge+1);assert.equal(mission(x,who).ready,challenge===1);}
 }
 for(const who of [a,b]){assert.equal(mission(x,who).ready,true);act(x,who,{action:'complete',missionId:2});assert.equal(mission(x,who).activeId,3);}
 return {x,a,b};
}
function guard(x,a){x.scene(a,'midao');return act(x,a,{action:'guard',missionId:3});}
function start(x,a,targetId=1000){x.scene(a,'tower1F');return x.act(a,{action:'startTower',targetId,expectedRevision:x.revision(a)});}
function finish(x,a,result,move='attack'){
 while(result.kunta.tower.status==='active'){const b=result.kunta.tower;x.advance(401);result=x.act(a,{action:'towerTurn',battleId:b.id,targetId:b.target.targetId,turn:b.turn,move});}
 return result;
}
function concurrent(x,a,body){
 const filename=x.db.prepare('PRAGMA database_list').get().file;
 const source="const {parentPort,workerData}=require('node:worker_threads');(async()=>{const {createStore}=await import(workerData.storeUrl);const world=createStore({filename:workerData.filename,now:()=>workerData.time});try{const result=workerData.body.action==='complete'?world.yinweiMissionAction(workerData.account,workerData.body):world.kuntaAction(workerData.account,workerData.body);parentPort.postMessage({ok:true,replayed:result.replayed,updated:result.yinweiMissionsUpdated||null});}finally{world.close();}})().catch(error=>parentPort.postMessage({ok:false,code:error.code,message:error.message}));";
 return Promise.all([1,2].map(()=>new Promise((resolve,reject)=>{
  const worker=new Worker(source,{eval:true,workerData:{filename,account:a,body,time:x.now(),storeUrl:new URL('../server/store.mjs',import.meta.url).href}});
  worker.once('message',resolve);worker.once('error',reject);worker.once('exit',code=>{if(code!==0)reject(new Error('worker exit '+code));});
 })));
}

test('third catalog separates observed single Lv2 target from local progression and zero original reward claims',t=>{
 const {x,a}=third(t),m=mission(x,a),target=m.missions[2];
 assert.equal(target.wins,0);assert.equal(target.guardScene,'midao');assert.deepEqual(target.towerTarget,{targetId:1000,floor:1,level:2,name:'小树怪',scene:'tower1F',wins:1});
 assert.equal(target.goalSource,'episode2-observed-guard-and-level2-single-win');assert.equal(target.progressionSource,'local-authoritative-guard-bound-tower-receipt');assert.equal(target.reward,null);assert.equal(m.ready,false);assert.equal(m.progress.towerWins,0);
 reject(()=>act(x,a,{action:'startBattle',missionId:3,weapon:'bamboo',requestId:x.id()}),'YINWEI_MISSION');
 for(const extra of [{completed:true},{wins:1},{towerWins:1},{guardReceiptId:'forged-scope'},{account:'other'}])reject(()=>act(x,a,{action:'complete',missionId:3,...extra}),'YINWEI_FIELDS');
 for(const extra of [{missionScope:{missionId:3,guardReceiptId:'forged'}},{completed:true},{wins:1},{level:2},{receiptId:'forged'}])reject(()=>x.act(a,{action:'startTower',targetId:1000,expectedRevision:x.revision(a),...extra}),'KUNTA_FIELDS');
});

test('guard and tower actions require canonical public scenes and cannot borrow another owner',t=>{
 const {x,a,b}=third(t);reject(()=>act(x,a,{action:'guard',missionId:3}),'YINWEI_GUARD_SCENE');
 x.scene(a,'midao');x.world.savePosition(a,{visitOwner:b});reject(()=>act(x,a,{action:'guard',missionId:3}),'YINWEI_GUARD_SCENE');
 x.world.savePosition(a,{visitOwner:''});guard(x,a);x.scene(a,'tower1F');
 x.world.savePosition(a,{visitOwner:b});reject(()=>x.act(a,{action:'startTower',targetId:1000,expectedRevision:x.revision(a)}),'KUNTA_TOWER_SCENE');
 x.world.savePosition(a,{visitOwner:''});const result=finish(x,a,start(x,a));
 reject(()=>x.world.recordYinweiTowerVictory(b,result.kunta.tower.id),'YINWEI_TOWER_RECEIPT');assert.equal(mission(x,b).progress.towerWins,0);
 x.world.savePosition(a,{visitOwner:b});reject(()=>act(x,a,{action:'complete',missionId:3}),'YINWEI_SCENE');assert.equal(mission(x,a).activeId,3);
});

test('a timestamp collision cannot bind a completed pre-guard Lv2 victory to later guard',t=>{
 const {x,a}=third(t),started=start(x,a),startedAt=started.kunta.tower.startedAt;
 assert.equal(started.kunta.tower.missionScope,undefined);assert.equal(JSON.parse(x.db.prepare('SELECT data FROM kunta_tower_battles WHERE id=?').get(started.kunta.tower.id).data).missionScope,null);
 const old=finish(x,a,started);assert.equal(old.kunta.tower.status,'won');
 // Deliberately collide the injected clock with startedAt. This is stronger
 // than a simple startedAt<guardAt test and leaves all battle data genuine.
 x.advance(startedAt-x.now());x.scene(a,'midao');const guarded=act(x,a,{action:'guard',missionId:3});assert.equal(guarded.yinweiMissions.progress.guardAt,startedAt);
 x.scene(a,'tower1F');assert.equal(x.world.recordYinweiTowerVictory(a,old.kunta.tower.id).recorded,false);assert.equal(mission(x,a).ready,false);
 const newResult=finish(x,a,start(x,a));assert.equal(newResult.kunta.tower.status,'won');assert.equal(mission(x,a).progress.towerWins,1);
});

test('a completed pre-guard target and generic private-practice wins never become third progress',t=>{
 const {x,a}=third(t),old=finish(x,a,start(x,a));assert.equal(old.kunta.tower.receipt.qualified,true);assert.equal(mission(x,a).progress.towerWins,0);
 guard(x,a);x.scene(a,'tower1F');assert.equal(x.world.recordYinweiTowerVictory(a,old.kunta.tower.id).recorded,false);
 const practice=x.fight(a);assert.equal(practice.kunta.practice.receipt.kind,'kuntaPractice');reject(()=>x.world.recordYinweiTowerVictory(a,practice.kunta.practice.id),'YINWEI_TOWER_RECEIPT');assert.equal(mission(x,a).ready,false);
 x.world.setSave(a,'yinwei',{wins:999,completed:true,towerWins:1,missionScope:{missionId:3,guardReceiptId:'forged',guardAt:0}});
 assert.equal(mission(x,a).progress.towerWins,0);assert.equal(mission(x,a).ready,false);
});

test('Lv4 win, defend-only Lv2 win and actual Lv10 loss remain zero third progress',t=>{
 const {x,a}=third(t);guard(x,a);
 const lv4=finish(x,a,start(x,a,1001));assert.equal(lv4.kunta.tower.status,'won');assert.equal(lv4.kunta.tower.receipt.qualified,true);assert.equal(mission(x,a).progress.towerWins,0);
 const defend=finish(x,a,start(x,a),'defend');assert.equal(defend.kunta.tower.status,'won');assert.equal(defend.kunta.tower.receipt.qualified,false);assert.equal(mission(x,a).progress.towerWins,0);
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',?) WHERE account=?").run(20,a);
 const loss=finish(x,a,start(x,a,1004));assert.equal(loss.kunta.tower.status,'lost');assert.equal(mission(x,a).ready,false);assert.equal(count(x,'yinwei_mission_tower_receipts'),0);
});

test('abandoned, expired and canonical scope-left target battles never advance the section',t=>{
 const {x,a}=third(t);guard(x,a);let r=start(x,a),b=r.kunta.tower;
 r=x.act(a,{action:'abandonTower',battleId:b.id,targetId:1000});assert.equal(r.kunta.tower.status,'abandoned');
 r=start(x,a);b=r.kunta.tower;x.advance(b.expiresAt-x.now());assert.equal(x.world.getKunta(a).kunta.tower.status,'expired');
 r=start(x,a);x.scene(a,'towerHall');assert.equal(x.world.getKunta(a).kunta.tower.status,'scope-left');assert.equal(mission(x,a).progress.towerWins,0);assert.equal(count(x,'yinwei_mission_tower_receipts'),0);
});

test('first true guard-bound Lv2 win persists, replay is once, manual completion grants 200XP, 50 orders and 600 coins once',t=>{
 const {x,a,b}=third(t),before=economic(x,a),beforePeer=mission(x,b),beforeK=x.world.getKunta(a).kunta;
 guard(x,a);const guarded=JSON.parse(x.db.prepare('SELECT data FROM yinwei_mission_state WHERE account=?').get(a).data).progress;x.advance(10);const repeatedView=guard(x,a).yinweiMissions.progress,repeated=JSON.parse(x.db.prepare('SELECT data FROM yinwei_mission_state WHERE account=?').get(a).data).progress;
 assert.equal(repeatedView.guardReceiptId,undefined);
 assert.equal(repeated.guardAt,guarded.guardAt);assert.equal(repeated.guardReceiptId,guarded.guardReceiptId);
 const result=finish(x,a,start(x,a)),battle=result.kunta.tower;
 assert.equal(battle.receipt.targetId,1000);assert.equal(battle.receipt.floor,1);assert.equal(battle.target.level,2);assert.equal(battle.receipt.qualified,true);assert.equal(result.yinweiMissionsUpdated.account,a);
 assert.equal(mission(x,a).ready,true);assert.equal(mission(x,a).activeId,3);assert.equal(mission(x,a).progress.towerWins,1);assert.equal(x.world.getKunta(a).kunta.totalXp,beforeK.totalXp+104);
 assert.equal(x.world.recordYinweiTowerVictory(a,battle.id).recorded,false);assert.equal(count(x,'yinwei_mission_tower_receipts'),1);
 assert.equal(finish(x,a,start(x,a)).growth.prize,'daily-claimed');assert.equal(count(x,'yinwei_mission_tower_receipts'),1);assert.equal(mission(x,a).progress.towerWins,1);
 x.reopen();assert.equal(mission(x,a).ready,true);const done=act(x,a,{action:'complete',missionId:3});assert.equal(done.yinweiMissions.activeId,4);assert.deepEqual(done.yinweiMissions.completed.at(-1).reward,{xpAdded:200,ordersAdded:50,coinsAdded:600,itemsGranted:[]});
 assert.equal(done.profile.coins,before.coins+15+600);assert.equal(x.world.getKunta(a).kunta.secretOrders,beforeK.secretOrders+3+50);
 assert.equal(x.world.getKunta(a).kunta.totalXp,beforeK.totalXp+104+200);assert.equal(x.world.getKunta(a).kunta.chapterCount,beforeK.chapterCount+1);
 assert.equal(beforeK.loadout.weapon.durability,20);
 assert.deepEqual(x.world.getKunta(a).kunta.bag,beforeK.bag.map(item=>
  item.instanceId===beforeK.loadout.weapon.instanceId?{...item,durability:18}:item));
 assert.deepEqual(economic(x,a),{...before,coins:before.coins+15+600});assert.deepEqual(mission(x,b),beforePeer);
 x.reopen();assert.equal(act(x,a,{action:'complete',missionId:3}).replayed,true);assert.equal(x.world.getKunta(a).kunta.totalXp,beforeK.totalXp+104+200);
 assert.equal(x.world.getProfile(a).coins,before.coins+15+600);assert.equal(x.world.getKunta(a).kunta.secretOrders,beforeK.secretOrders+3+50);
});

test('failed mission write rolls back final HP, typed ledger, mission receipt, event and action nonce together',t=>{
 const {x,a}=third(t);guard(x,a);let r=start(x,a);
 while(r.kunta.tower.enemyHp>r.kunta.tower.combat.attackDamage-r.kunta.tower.target.combat.guard){const b=r.kunta.tower;x.advance(401);r=x.act(a,{action:'towerTurn',battleId:b.id,targetId:1000,turn:b.turn,move:'attack'});}
 const b=r.kunta.tower,body={action:'towerTurn',battleId:b.id,targetId:1000,turn:b.turn,move:'attack',requestId:x.id()},before=snapshot(x);x.advance(401);
 x.db.exec("CREATE TRIGGER fail_third_progress BEFORE UPDATE ON yinwei_mission_state BEGIN SELECT RAISE(ABORT,'isolated-third-progress'); END;");
 assert.throws(()=>x.world.kuntaAction(a,body),/isolated-third-progress/);assert.deepEqual(snapshot(x),before);x.db.exec('DROP TRIGGER fail_third_progress');
 const result=x.world.kuntaAction(a,body);assert.equal(result.kunta.tower.status,'won');assert.equal(mission(x,a).progress.towerWins,1);assert.equal(x.world.kuntaAction(a,body).replayed,true);assert.equal(count(x,'yinwei_mission_tower_receipts'),1);
});

test('manual third completion and existing local chapter growth fail and roll back together',t=>{
 const {x,a}=third(t);guard(x,a);finish(x,a,start(x,a));const before=snapshot(x);
 x.db.exec("CREATE TRIGGER fail_third_growth BEFORE INSERT ON kunta_events WHEN NEW.source_kind='chapter' BEGIN SELECT RAISE(ABORT,'isolated-third-growth'); END;");
 assert.throws(()=>act(x,a,{action:'complete',missionId:3}),/isolated-third-growth/);assert.deepEqual(snapshot(x),before);x.db.exec('DROP TRIGGER fail_third_growth');
 assert.equal(act(x,a,{action:'complete',missionId:3}).yinweiMissions.activeId,4);
});

test('legacy third generic two wins or active battle require fresh guard and real Lv2; completed history stays intact',t=>{
 const {x,a}=third(t),history=mission(x,a).completed,beforeK=x.world.getKunta(a).kunta;
 const row=x.db.prepare('SELECT data FROM yinwei_mission_state WHERE account=?').get(a),legacy=JSON.parse(row.data);
 for(const status of ['won','active']){
  legacy.version=2;legacy.progress={guard:true,guardAt:x.now(),wins:2,appearance:false,friendChallenges:0};legacy.battle={missionId:3,status,startRequestId:'legacy-wood-start',enemyHp:status==='won'?0:41,enemyMaxHp:41,expiresAt:x.now()+1200000};
  x.db.prepare('UPDATE yinwei_mission_state SET data=? WHERE account=?').run(JSON.stringify(legacy),a);
  const migrated=mission(x,a);assert.equal(migrated.version,3);assert.equal(migrated.ready,false);assert.equal(migrated.progress.guard,false);assert.equal(migrated.progress.wins,0);assert.equal(migrated.progress.towerWins,0);assert.equal(migrated.battle,null);assert.deepEqual(migrated.completed,history);assert.deepEqual(x.world.getKunta(a).kunta,beforeK);
  reject(()=>act(x,a,{action:'complete',missionId:3}),'YINWEI_NOT_READY');reject(()=>act(x,a,{action:'startBattle',missionId:3,weapon:'wood',requestId:'legacy-wood-start'}),'YINWEI_MISSION');
 }
 guard(x,a);finish(x,a,start(x,a));act(x,a,{action:'complete',missionId:3});const saved=JSON.parse(x.db.prepare('SELECT data FROM yinwei_mission_state WHERE account=?').get(a).data),completed=structuredClone(saved.completed),xp=x.world.getKunta(a).kunta.totalXp;
 saved.version=2;x.db.prepare('UPDATE yinwei_mission_state SET data=? WHERE account=?').run(JSON.stringify(saved),a);x.reopen();assert.equal(mission(x,a).activeId,4);assert.deepEqual(mission(x,a).completed,completed);assert.equal(act(x,a,{action:'complete',missionId:3}).replayed,true);assert.equal(x.world.getKunta(a).kunta.totalXp,xp);
});

test('concurrent independent SQLite stores settle and manually complete once across nonce replay',async t=>{
 const {x,a}=third(t);guard(x,a);let r=start(x,a);
 while(r.kunta.tower.enemyHp>r.kunta.tower.combat.attackDamage-r.kunta.tower.target.combat.guard){const b=r.kunta.tower;x.advance(401);r=x.act(a,{action:'towerTurn',battleId:b.id,targetId:1000,turn:b.turn,move:'attack'});}
 const b=r.kunta.tower,xp=x.world.getKunta(a).kunta.totalXp;x.advance(401);
 const results=await concurrent(x,a,{action:'towerTurn',battleId:b.id,targetId:1000,turn:b.turn,move:'attack',requestId:x.id()});
 assert.ok(results.every(row=>row.ok),JSON.stringify(results));assert.deepEqual(results.map(row=>row.replayed).sort(),[false,true]);assert.equal(count(x,'yinwei_mission_tower_receipts'),1);assert.equal(count(x,'yinwei_tower_completions'),1);assert.equal(mission(x,a).progress.towerWins,1);assert.equal(x.world.getKunta(a).kunta.totalXp,xp+104);
 const completions=await concurrent(x,a,{action:'complete',missionId:3});assert.ok(completions.every(row=>row.ok),JSON.stringify(completions));assert.deepEqual(completions.map(row=>row.replayed).sort(),[false,true]);assert.equal(x.world.getKunta(a).kunta.totalXp,xp+104+200);assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_chapter_completions WHERE account=? AND mission_id=3').get(a).n,1);
});

test('wallet, lesson and Kunta effects commit together, even if the last write fails',t=>{
 const {x,a}=third(t);guard(x,a);finish(x,a,start(x,a));assert.equal(mission(x,a).ready,true);
 const before=snapshot(x),coins=x.world.getProfile(a).coins;
 x.db.exec("CREATE TRIGGER fail_after_wallet BEFORE UPDATE ON yinwei_mission_state BEGIN SELECT RAISE(ABORT,'wallet-test'); END;");
 assert.throws(()=>act(x,a,{action:'complete',missionId:3}),/wallet-test/);
 x.db.exec('DROP TRIGGER fail_after_wallet');x.reopen();assert.deepEqual(snapshot(x),before);
 const done=act(x,a,{action:'complete',missionId:3});assert.equal(done.replayed,false);
 assert.equal(done.profile.coins,coins+600);assert.equal(x.world.getKunta(a).kunta.secretOrders,103);
 assert.equal(act(x,a,{action:'complete',missionId:3}).replayed,true);assert.equal(x.world.getProfile(a).coins,coins+600);
});

test('eight real missions grant the chapter leaves once; they work on this account in the dojo',t=>{
 const {x,a}=third(t);guard(x,a);finish(x,a,start(x,a));act(x,a,{action:'complete',missionId:3});x.scene(a);
 const avatar=mission(x,a).avatar;
 act(x,a,{action:'appearance',avatar:{...avatar,hair:(avatar.hair+1)%8}});
 act(x,a,{action:'complete',missionId:4});
 for(const missionId of [5,6,7,8]){
  let b=act(x,a,{action:'startBattle',missionId,weapon:'bamboo',requestId:x.id()}).yinweiMissions.battle;
  while(b.status==='active'){
   const move=missionId===5&&!b.focusUsed?'focus':missionId===6&&b.defends<2?'defend':'attack';
   x.advance(401);b=act(x,a,{action:'turn',battleId:b.battleId,turn:b.turn,move,requestId:x.id()}).yinweiMissions.battle;
  }
  assert.equal(b.status,'won');assert.equal(mission(x,a).ready,true);
  const result=act(x,a,{action:'complete',missionId});
  if(missionId===8){
   const r=result.yinweiMissions.completed.at(-1).reward;
   assert.deepEqual(r.chapterBonus,{id:'60040005',name:'人参叶',quantity:5});
   assert.equal(result.profile.inventory.items.filter(i=>i[1]===r.chapterBonus.id).length,5);
  }
 }
 x.reopen();x.scene(a,'meditationRoom');assert.equal(act(x,a,{action:'complete',missionId:8}).replayed,true);
 const count=()=>x.world.getProfile(a).inventory.items.filter(i=>i[1]==='60040005').length;
 assert.equal(count(),5);
 const b=x.act(a,{action:'startPractice',expectedRevision:x.revision(a)}).kunta.practice;
 x.act(a,{action:'abandon',battleId:b.id});
 const done=x.act(a,{action:'useTonic',itemId:'60040005',expectedRevision:x.revision(a)});
 assert.equal(done.kunta.dojo.energy,100);assert.equal(count(),4);
 assert.equal(x.world.getYinweiMissions(a).yinweiMissions.completed.at(-1).reward.chapterBonus.quantity,5);
});
