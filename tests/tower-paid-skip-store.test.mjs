import {historicalTowerWin} from './helpers/tower-history.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {createKuntaStore} from '../server/kunta-store.mjs';
import {createBoxCrystalStore} from '../server/box-crystal-store.mjs';
import {createYinweiMissionStore} from '../server/yinwei-mission-store.mjs';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';

const A='8760001',B='8760002';
const reject=(fn,code)=>assert.throws(fn,{code});
// Isolated real SQLite and the actual wallet/Kunta/mission factories. Canonical
// location/profile persistence is the host contract, never a browser payload.
function fixture(t,{callbacks=true,balance=2}={}){
 const folder=mkdtempSync(join(tmpdir(),'tower-paid-skip-')),filename=join(folder,'isolated.sqlite');
 let db,time=2000000000000,serial=0,depth=0,kunta,wallet,mission,hookFailure=false,otherBusy=false,debitCalls=0,readWrapper=null;
 const id=()=>`00000000-0000-4000-8000-${(++serial).toString(16).padStart(12,'0')}`;
 const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
 const transaction=fn=>{if(depth)return fn();db.exec('BEGIN IMMEDIATE');depth++;try{const value=fn();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}finally{depth--;}};
 const requireProfile=a=>{const row=one('SELECT profile FROM users WHERE account=?',a);if(!row)throw Error('fixture profile missing');return JSON.parse(row.profile);};
 const persist=p=>{p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);};
 function stores(){
  wallet=createBoxCrystalStore({db,one,run,transaction,now:()=>time,requireProfile,persist});
  mission=createYinweiMissionStore({db,one,run,transaction,now:()=>time,requireProfile,uuid:id,isKuntaBusy:a=>kunta?.isKuntaBusy(a)||false,hasKunta:a=>!!one('SELECT 1 FROM kunta_state WHERE account=?',a)});
  kunta=createKuntaStore({db,one,run,transaction,now:()=>time,uuid:id,requireProfile,persist,isOtherCombatBusy:()=>otherBusy,
   getTowerMissionScope:mission.getYinweiTowerMissionScope,onTowerCompleted:(a,battleId)=>{
    run('INSERT INTO test_tower_hooks VALUES(?,?)',a,battleId);if(hookFailure)throw Error('isolated-hook-failure');return mission.recordYinweiTowerVictory(a,battleId);
   },...(callbacks?{spendBoxCrystals:input=>{debitCalls++;return wallet.spendBoxCrystals(input);},getBoxCrystals:a=>readWrapper?readWrapper(wallet.getBoxCrystals(a)):wallet.getBoxCrystals(a)}:{})});
 }
 db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT;CREATE TABLE saves(account TEXT,slot TEXT,data TEXT,PRIMARY KEY(account,slot)) STRICT;CREATE TABLE test_tower_hooks(account TEXT,battle_id TEXT PRIMARY KEY) STRICT;');
 for(const account of [A,B])run('INSERT INTO users VALUES(?,?)',account,JSON.stringify({account,name:'真实工厂隔离测试',coins:Math.max(3000,balance*1000),bankCoins:0,revision:0,server:1,scene:'midao',visitOwner:'',visitTeamId:'',inventory:{caps:[],furniture:[],spirits:[]},outfit:{hat:'default'}}));
 stores();
 for(const account of [A,B]){mission.yinweiMissionAction(account,{action:'guard',missionId:1});kunta.kuntaAction(account,{action:'enroll',requestId:id(),expectedRevision:0});}
 function position(account,patch){transaction(()=>{const p=requireProfile(account);Object.assign(p,patch);persist(p);});}
 position(A,{scene:'tower1F'});position(B,{scene:'tower1F'});
 if(balance)wallet.exchangeBoxCrystals(A,{requestId:randomUUID(),quantity:balance,coinsPerCrystal:1000});
 const act=(body,a=A)=>kunta.kuntaAction(a,{requestId:randomUUID(),...body});
 const get=(a=A)=>kunta.getKunta(a);
 const start=(targetId=1000,a=A)=>act({action:'startTower',targetId,expectedRevision:get(a).kunta.revision},a);
 function skipBody(r=get()){const b=r.kunta.tower;return {action:'skipTower',requestId:randomUUID(),battleId:b.id,targetId:b.target.targetId,turn:b.turn,expectedRevision:r.kunta.revision};}
 function normal(r,move='attack'){while(r.kunta.tower.status==='active'){const b=r.kunta.tower;time+=401;r=act({action:'towerTurn',battleId:b.id,targetId:b.target.targetId,turn:b.turn,move});}return r;}
 const snapshot=()=>Object.fromEntries(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(({name})=>[name,db.prepare('SELECT * FROM '+name+' ORDER BY rowid').all()]));
 t.after(()=>{if(db.isOpen)db.close();const p=resolve(folder);assert.equal(dirname(p),resolve(tmpdir()));assert.ok(basename(p).startsWith('tower-paid-skip-'));rmSync(p,{recursive:true,force:true});});
 return {get db(){return db;},get kunta(){return kunta;},get wallet(){return wallet;},act,get,start,skipBody,normal,snapshot,position,id,profile:requireProfile,now:()=>time,advance:n=>time+=n,debitCalls:()=>debitCalls,
  hookFailure:v=>hookFailure=v,otherBusy:v=>otherBusy=v,readWrapper:v=>readWrapper=v,
  reopen(){db.close();db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON');stores();},
  count:table=>one('SELECT COUNT(*) AS n FROM '+table).n};
}
const comparable=b=>{const x=structuredClone(b);delete x.skipPayment;delete x.endedAt;delete x.nextTurnAt;return x;};

for(const [targetId,outcome] of [[1000,'won'],[1004,'lost']])test(`paid skip uses the same actual normal attack kernel: target${targetId} ${outcome}, no guaranteed victory`,t=>{
 const normal=fixture(t),paid=fixture(t);
 if(targetId===1004)for(const x of [normal,paid])x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',?) WHERE account=?").run(20,A);
 const n0=normal.start(targetId),p0=paid.start(targetId);assert.deepEqual(n0.kunta.tower,p0.kunta.tower);
 const at=paid.now(),n=normal.normal(n0),p=paid.act(paid.skipBody(p0));
 assert.equal(p.kunta.tower.status,outcome);assert.deepEqual(comparable(p.kunta.tower),comparable(n.kunta.tower));assert.equal(p.kunta.revision,n.kunta.revision);assert.deepEqual(p.growth,n.growth);
 assert.equal(paid.now(),at);assert.equal(p.kunta.tower.endedAt,at);assert.equal(p.skipPayment.strategy,'attack');assert.equal(p.skipPayment.turnsSimulated,p.kunta.tower.turn);
 assert.equal(p.skipPayment.receipt.amount,2);assert.equal(p.skipPayment.receipt.sourceId,p.kunta.tower.id);assert.equal(p.boxCrystals.balance,0);assert.equal(paid.count('box_crystal_spend_receipts'),1);assert.equal(paid.count('yinwei_tower_completions'),1);assert.equal(paid.count('test_tower_hooks'),1);
 assert.equal(p.growth.xpAdded,outcome==='won'?104:0);assert.equal(p.growth.worldCoins,outcome==='won'?15:80);
 assert.deepEqual(p.growth.itemsGranted,[]);assert.equal(paid.profile(A).coins,1000+p.growth.worldCoins);
 assert.equal(p.kunta.secretOrders,n.kunta.secretOrders);assert.equal(p.kunta.dojo.bands,n.kunta.dojo.bands);
});

test('skip continues actual focus/defend/damaged state and captured loadout instead of resetting battle',t=>{
 const normal=fixture(t),paid=fixture(t);let n=normal.start(1001),p=paid.start(1001);
 for(const move of ['focus','defend']){for(const x of [normal,paid])x.advance(401);n=normal.act({action:'towerTurn',battleId:n.kunta.tower.id,targetId:1001,turn:n.kunta.tower.turn,move});p=paid.act({action:'towerTurn',battleId:p.kunta.tower.id,targetId:1001,turn:p.kunta.tower.turn,move});}
 const before=p.kunta.tower,finished=paid.act(paid.skipBody(p)),expected=normal.normal(n);
 assert.equal(finished.kunta.tower.focusUsed,true);assert.equal(finished.kunta.tower.defends,1);assert.deepEqual(comparable(finished.kunta.tower),comparable(expected.kunta.tower));assert.deepEqual(finished.kunta.tower.ownedLoadout,before.ownedLoadout);assert.equal(finished.skipPayment.turnsSimulated,finished.kunta.tower.turn-2);
});

test('exact2 and no wallet preserve true insufficient state; no profile is adopted from wallet GET',t=>{
 const x=fixture(t,{balance:0}),r=x.start(),body=x.skipBody(r),before=x.snapshot();
 reject(()=>x.act(body),'BOX_CRYSTAL_INSUFFICIENT');assert.deepEqual(x.snapshot(),before);assert.equal(x.wallet.getBoxCrystals(A).boxCrystals.balance,0);
 x.wallet.exchangeBoxCrystals(A,{requestId:randomUUID(),quantity:1,coinsPerCrystal:1000});const one=x.snapshot();reject(()=>x.act(body),'BOX_CRYSTAL_INSUFFICIENT');assert.deepEqual(x.snapshot(),one);
 x.wallet.exchangeBoxCrystals(A,{requestId:randomUUID(),quantity:1,coinsPerCrystal:1000});x.readWrapper(v=>({...v,profile:{...v.profile,coins:999999,revision:999999,scene:'farm'}}));
 const done=x.act(body);assert.equal(done.boxCrystals.balance,0);assert.equal(done.profile.coins,1015);assert.equal(x.profile(A).coins,1015);assert.equal(x.profile(A).scene,'tower1F');assert.equal(done.kunta.tower.status,'won');
});

test('permanent same/different nonce replay, restart, old paid battle and altered fingerprint never double charge or settle',t=>{
 const x=fixture(t,{balance:6}),r=x.start(),body=x.skipBody(r),done=x.act(body),receipt=done.skipPayment;
 const before=x.snapshot();const again=x.act(body);assert.equal(again.replayed,true);assert.deepEqual(again.skipPayment,receipt);assert.deepEqual(x.snapshot(),before);assert.equal(x.debitCalls(),1);
 reject(()=>x.act({...body,targetId:1001}),'KUNTA_REQUEST_CONFLICT');assert.deepEqual(x.snapshot(),before);
 const another={...body,requestId:randomUUID()},replayed=x.act(another);assert.equal(replayed.replayed,true);assert.deepEqual(replayed.skipPayment,receipt);assert.equal(x.debitCalls(),1);assert.equal(x.count('yinwei_tower_completions'),1);assert.equal(x.count('test_tower_hooks'),1);
 x.reopen();assert.deepEqual(x.get().kunta.tower.skipPayment,receipt);assert.deepEqual(x.act(body).skipPayment,receipt);assert.equal(x.wallet.getBoxCrystals(A).boxCrystals.balance,4);
 const next=x.start(1001);const old=x.act({...body,requestId:randomUUID()});assert.equal(old.kunta.tower.id,next.kunta.tower.id);assert.equal(old.kunta.tower.status,'active');assert.deepEqual(old.skipPayment,receipt);assert.equal(x.count('box_crystal_spend_receipts'),1);
 reject(()=>x.act({...another,battleId:next.kunta.tower.id,targetId:1001,turn:0,expectedRevision:next.kunta.revision}),'KUNTA_REQUEST_CONFLICT');
});

test('natural terminal battle cannot be sold as paid skip; private practice/PvP IDs cannot be charged',t=>{
 const x=fixture(t);const initial=x.start(),done=x.normal(initial),before=x.snapshot();reject(()=>x.act(x.skipBody(done)),'KUNTA_BATTLE_FINISHED');assert.deepEqual(x.snapshot(),before);assert.equal(x.debitCalls(),0);
 const r=x.start(1001),b=x.skipBody(r);reject(()=>x.act({...b,battleId:randomUUID()}),'KUNTA_TOWER_BATTLE');reject(()=>x.act({...b,mode:'pvp'}),'KUNTA_FIELDS');assert.equal(x.debitCalls(),0);
 x.act({action:'abandonTower',battleId:r.kunta.tower.id,targetId:1001});x.position(A,{scene:'midao'});const p=x.act({action:'startPractice',expectedRevision:x.get().kunta.revision});
 reject(()=>x.act({...x.skipBody(done),battleId:p.kunta.practice.id,expectedRevision:p.kunta.revision}),'KUNTA_TOWER_BATTLE');assert.equal(x.debitCalls(),0);
});

test('strict action fields, ownership, target, turn and revision fail before any debit',t=>{
 const x=fixture(t),r=x.start(),b=x.skipBody(r),before=x.snapshot();
 for(const patch of [{amount:0},{cost:0},{balance:99},{win:true},{rewardCoins:999},{account:B},{scene:'tower1F'}])reject(()=>x.act({...b,...patch}),'KUNTA_FIELDS');
 reject(()=>x.act({...b,targetId:1001}),'KUNTA_TOWER_TARGET_CONFLICT');reject(()=>x.act({...b,turn:1}),'KUNTA_TURN');reject(()=>x.act({...b,expectedRevision:b.expectedRevision-1}),'KUNTA_REVISION');reject(()=>x.act({...b,expectedRevision:x.get(B).kunta.revision},B),'KUNTA_TOWER_BATTLE');
 assert.deepEqual(x.snapshot(),before);assert.equal(x.debitCalls(),0);
});

for(const patch of [{scene:'farm'},{server:2},{visitOwner:B},{visitTeamId:'123456'}])test(`canonical scope ${JSON.stringify(patch)} blocks debit without rewriting clock or profile`,t=>{
 const x=fixture(t),r=x.start(),body=x.skipBody(r);x.position(A,patch);const before=x.snapshot();reject(()=>x.act(body),'KUNTA_TOWER_SCENE');assert.deepEqual(x.snapshot(),before);assert.equal(x.debitCalls(),0);
});

test('expiry, competing combat and stale battle cannot debit, including exact expiry boundary',t=>{
 const x=fixture(t),r=x.start(),body=x.skipBody(r);x.otherBusy(true);reject(()=>x.act(body),'KUNTA_BUSY');assert.equal(x.debitCalls(),0);x.otherBusy(false);
 x.advance(r.kunta.tower.expiresAt-x.now());reject(()=>x.act(body),'KUNTA_BATTLE_FINISHED');assert.equal(x.debitCalls(),0);assert.equal(x.count('box_crystal_spend_receipts'),0);
 x.get();const next=x.start(1001);reject(()=>x.act({...body,expectedRevision:next.kunta.revision}),'KUNTA_TOWER_BATTLE');assert.equal(x.debitCalls(),0);
});

test('typed settlement, event and mission-hook exceptions rollback real wallet debit and all outcome rows',t=>{
 const x=fixture(t),r=x.start(),body=x.skipBody(r),before=x.snapshot();x.hookFailure(true);
 assert.throws(()=>x.act(body),/isolated-hook-failure/);assert.deepEqual(x.snapshot(),before);assert.equal(x.wallet.getBoxCrystals(A).boxCrystals.balance,2);x.hookFailure(false);
 x.db.exec("CREATE TRIGGER isolated_skip_event BEFORE INSERT ON kunta_events WHEN NEW.source_kind='tower' BEGIN SELECT RAISE(ABORT,'isolated-event-failure'); END;");
 assert.throws(()=>x.act(body),/isolated-event-failure/);assert.deepEqual(x.snapshot(),before);x.db.exec('DROP TRIGGER isolated_skip_event');
 x.db.exec("CREATE TRIGGER isolated_skip_nonce BEFORE INSERT ON kunta_actions WHEN json_extract(NEW.result,'$.skipPayment') IS NOT NULL BEGIN SELECT RAISE(ABORT,'isolated-nonce-failure'); END;");
 assert.throws(()=>x.act(body),/isolated-nonce-failure/);assert.deepEqual(x.snapshot(),before);x.db.exec('DROP TRIGGER isolated_skip_nonce');
 const done=x.act(body);assert.equal(done.kunta.tower.status,'won');assert.equal(x.count('box_crystal_spend_receipts'),1);assert.equal(x.count('test_tower_hooks'),1);
});

test('missing injected wallet keeps old normal modes working and paid skip explicitly unavailable',t=>{
 const x=fixture(t,{callbacks:false}),r=x.start();assert.equal(x.get().boxCrystals,undefined);reject(()=>x.act(x.skipBody(r)),'KUNTA_SKIP_UNAVAILABLE');assert.equal(x.debitCalls(),0);
 const done=x.normal(r);assert.equal(done.kunta.tower.status,'won');assert.equal(x.count('box_crystal_spend_receipts'),0);
});

test('real guard-bound third mission paid victory uses original hook once and mission insert failure rolls back the shared-store wallet',t=>{
 const x=kuntaFixture(t),a=x.user('付费塔甲'),b=x.user('付费塔乙');
 for(const account of [a,b]){x.enroll(account);x.missionFight(account);x.world.yinweiMissionAction(account,{action:'complete',missionId:1});x.world.yinweiMissionAction(account,{action:'guard',missionId:2});x.scene(account,'meditationRoom');}
 x.friends(a,b);
 for(let challenge=0;challenge<2;challenge++){
  const duel=x.start(a,b);let completed;
  for(let tick=0;tick<120;tick++){x.input(a,duel.id,{horizontal:1,attack:true});x.input(b,duel.id,{horizontal:-1});x.advance(100);const state=x.world.getYinweiDuels(a).yinweiDuels;if(!state.current){completed=state.history.find(r=>r.id===duel.id);break;}}
  assert.equal(completed?.status,'completed');assert.equal(completed.missionEligible,true);
 }
 for(const account of [a,b]){x.world.yinweiMissionAction(account,{action:'complete',missionId:2});assert.equal(x.world.getYinweiMissions(account).yinweiMissions.activeId,3);}
 x.scene(a,'midao');x.world.yinweiMissionAction(a,{action:'guard',missionId:3});
 x.world.exchangeBoxCrystals(a,{quantity:2,coinsPerCrystal:1000,requestId:randomUUID()});x.scene(a,'tower1F');
 const started=x.act(a,{action:'startTower',targetId:1000,expectedRevision:x.revision(a)}),battle=started.kunta.tower;
 const body={action:'skipTower',battleId:battle.id,targetId:1000,turn:0,expectedRevision:started.kunta.revision,requestId:randomUUID()};
 const tables=['users','box_crystal_wallets','box_crystal_spend_receipts','kunta_state','kunta_actions','kunta_events','kunta_tower_battles','yinwei_tower_completions','yinwei_mission_state','yinwei_mission_tower_receipts'];
 const snapshot=()=>Object.fromEntries(tables.map(n=>[n,x.db.prepare('SELECT * FROM '+n+' ORDER BY rowid').all()]));const before=snapshot(),oldXp=started.kunta.totalXp,coins=x.world.getProfile(a).coins;
 x.db.exec("CREATE TRIGGER isolated_paid_mission BEFORE INSERT ON yinwei_mission_tower_receipts BEGIN SELECT RAISE(ABORT,'isolated-paid-mission-failure'); END;");
 assert.throws(()=>x.world.kuntaAction(a,body),/isolated-paid-mission-failure/);assert.deepEqual(snapshot(),before);x.db.exec('DROP TRIGGER isolated_paid_mission');
 const done=x.world.kuntaAction(a,body);assert.equal(done.kunta.tower.status,'won');assert.equal(done.kunta.tower.receipt.qualified,true);assert.equal(done.boxCrystals.balance,0);assert.equal(done.kunta.totalXp,oldXp+104);assert.equal(x.world.getProfile(a).coins,coins+15);
 assert.equal(x.world.getYinweiMissions(a).yinweiMissions.progress.towerWins,1);assert.equal(x.world.getYinweiMissions(a).yinweiMissions.ready,true);
 const committed=snapshot();assert.equal(x.world.kuntaAction(a,body).replayed,true);assert.deepEqual(snapshot(),committed);
 x.world.kuntaAction(a,{...body,requestId:randomUUID()});assert.equal(x.db.prepare('SELECT count(*) n FROM yinwei_mission_tower_receipts WHERE account=?').get(a).n,1);assert.equal(x.db.prepare('SELECT count(*) n FROM box_crystal_spend_receipts WHERE account=?').get(a).n,1);
});

test('skip UUID case normalizes before wallet and permanent nonce fingerprint; malformed UUID never charges',t=>{
 const x=fixture(t),r=x.start(),body=x.skipBody(r),before=x.snapshot();
 reject(()=>x.act({...body,requestId:'legacy-request-not-a-uuid'}),'KUNTA_REQUEST');assert.deepEqual(x.snapshot(),before);assert.equal(x.debitCalls(),0);
 const done=x.act({...body,requestId:body.requestId.toUpperCase(),battleId:body.battleId.toUpperCase()});
 assert.equal(done.skipPayment.receipt.requestId,body.requestId);assert.equal(done.skipPayment.receipt.sourceId,body.battleId);
 const committed=x.snapshot();assert.equal(x.act(body).replayed,true);assert.deepEqual(x.snapshot(),committed);assert.equal(x.debitCalls(),1);
});

test('a real keeper on floor nine uses normal turns for paid resolution, with no cross-floor debit or first-floor proof',t=>{
 const manual=fixture(t),fast=fixture(t);
 for(const x of [manual,fast]){
  x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',?) WHERE account=?").run(100,A);
  historicalTowerWin(x.db,A,8);
  x.position(A,{scene:'tower9F'});
 }
 const n=manual.normal(manual.start(1044)),body=fast.skipBody(fast.start(1044));
 fast.position(A,{scene:'tower8F'});reject(()=>fast.act(body),'KUNTA_TOWER_SCENE');assert.equal(fast.debitCalls(),0);
 fast.position(A,{scene:'tower9F'});const p=fast.act(body);
 assert.deepEqual(comparable(p.kunta.tower),comparable(n.kunta.tower));assert.equal(p.kunta.tower.status,'lost');
 assert.equal(p.kunta.tower.receipt.floor,9);assert.equal(fast.count('yinwei_upper_tower_completions'),2);assert.equal(fast.count('yinwei_tower_completions'),0);
 assert.equal(fast.act(body).replayed,true);assert.equal(fast.debitCalls(),1);assert.equal(fast.wallet.getBoxCrystals(A).boxCrystals.balance,0);
});

test('跳过塔战动画也按本场法宝触发夏日惊喜，伤害和扣款经重试与重启保持一致',t=>{
 const x=fixture(t),instanceId=randomUUID();
 x.db.prepare('INSERT INTO kunta_items VALUES(?,?,?,?)').run(A,instanceId,'relic:61020023','prior-relic');
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',3200,'$.loadout.talisman',?) WHERE account=?").run(instanceId,A);
 const r=x.start(1000),body=x.skipBody(r);
 const result=x.act(body),battle=result.kunta.tower;
 assert.equal(battle.status,'won');assert.equal(battle.skill.turn,1);
 assert.ok(battle.skill.damage>=15&&battle.skill.damage<=300);assert.equal(result.skipPayment.turnsSimulated,1);
 assert.equal(x.debitCalls(),1);x.reopen();
 assert.deepEqual(x.get().kunta.tower.skill,battle.skill);
 assert.deepEqual(x.act(body).kunta.tower.skill,battle.skill);assert.equal(x.debitCalls(),1);
});
