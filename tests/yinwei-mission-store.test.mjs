import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {createYinweiMissionStore} from '../server/yinwei-mission-store.mjs';
import {createYinweiDuelsStore} from '../server/yinwei-duels-store.mjs';
import {createKuntaStore} from '../server/kunta-store.mjs';
import {YINWEI_MISSIONS as M,defaultMissionAvatar} from '../server/yinwei-mission-catalog.mjs';
function fixture(t){
 const base=resolve('work/test-databases');mkdirSync(base,{recursive:true});const dir=mkdtempSync(join(base,'yinwei-mission-')),filename=join(dir,'test.sqlite');let db,api,kunta,time=2000000000000,serial=0;
 const open=()=>{
  db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON;CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT;CREATE TABLE IF NOT EXISTS saves(account TEXT NOT NULL REFERENCES users(account),slot TEXT NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),PRIMARY KEY(account,slot)) STRICT;');
  const one=(s,...v)=>db.prepare(s).get(...v),run=(s,...v)=>db.prepare(s).run(...v),requireProfile=a=>{const row=one('SELECT profile FROM users WHERE account=?',a);if(!row)throw Error('unknown account');return JSON.parse(row.profile);};
  let depth=0;const transaction=fn=>{if(depth)return fn();db.exec('BEGIN IMMEDIATE');depth++;try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}finally{depth--;}};
  api=createYinweiMissionStore({db,one,run,now:()=>time,requireProfile,transaction,
   setSave:(a,slot,value)=>run("INSERT OR REPLACE INTO saves VALUES(?,?,?)",a,slot,JSON.stringify(value)),
   isKuntaBusy:a=>kunta?.isKuntaBusy(a)||false});
  kunta=createKuntaStore({db,one,run,now:()=>time,requireProfile,persist:p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account),transaction,isOtherCombatBusy:api.isYinweiMissionBusy,getTowerMissionScope:api.getYinweiTowerMissionScope,onTowerCompleted:api.recordYinweiTowerVictory});
 };open();
 for(const a of ['7100001','7100002'])db.prepare('INSERT INTO users VALUES(?,?)').run(a,JSON.stringify({account:a,name:'测试盒子',server:1,scene:'midao',coins:3000,inventory:{caps:[],items:[]}}));
 t.after(()=>{db.close();assert.ok(resolve(dir).startsWith(base+sep));rmSync(dir,{recursive:true,force:true});});
 const x={a:'7100001',b:'7100002',get api(){return api;},get db(){return db;},read:(a='7100001')=>api.getYinweiMissions(a),act:(b,a='7100001')=>api.yinweiMissionAction(a,b),advance:ms=>time+=ms,id:()=>`request-${++serial}`,reopen(){db.close();open();},scene(scene,a='7100001'){const p=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(a).profile);p.scene=scene;db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a);},snapshot(){return db.prepare('SELECT * FROM yinwei_mission_state ORDER BY account').all();}};
 x.fight=(id,opts={})=>{let r=x.act({action:'startBattle',missionId:id,weapon:opts.weapon||'bamboo',requestId:x.id()});while(r.yinweiMissions.battle.status==='active'){const b=r.yinweiMissions.battle;let move=opts.defend&&b.defends<2?'defend':opts.focus&&!b.focusUsed&&b.turn>=1?'focus':'attack';x.advance(401);r=x.act({action:'turn',battleId:b.battleId,turn:b.turn,move,requestId:x.id()});}return r;};
 x.finish=id=>x.act({action:'complete',missionId:id});
 x.friendChallenge=()=>{
  x.scene('meditationRoom');x.scene('meditationRoom',x.b);
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args),profile=a=>JSON.parse(one('SELECT profile FROM users WHERE account=?',a).profile);
  const duels=createYinweiDuelsStore({db,one,run,transaction:fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}},now:()=>time,requireProfile:profile,isAccountAllowed:a=>!!one('SELECT account FROM users WHERE account=?',a),areFriends:(a,b)=>[a,b].every(who=>[x.a,x.b].includes(who))&&a!==b,getPresence:a=>({online:true,authenticated:true,server:profile(a).server,scene:profile(a).scene}),onFriendChallenge:(a,event)=>api.recordYinweiFriendChallenge(a,event)});
  let value=duels.yinweiDuelAction(x.a,{action:'invite',target:x.b,requestId:x.id()}),id=value.duel.id;
  duels.yinweiDuelAction(x.b,{action:'accept',duelId:id,requestId:x.id()});x.advance(2700);
  const sequence={[x.a]:0,[x.b]:0};
  for(let tick=0;tick<100;tick++){
   for(const actor of [x.a,x.b])duels.yinweiDuelAction(actor,{action:'input',duelId:id,sequence:++sequence[actor],requestId:x.id(),input:{horizontal:actor===x.a?1:-1,jump:false,attack:actor===x.a,skill:null}});
   x.advance(100);value=duels.getYinweiDuels(x.a);const duel=value.yinweiDuels.current||value.yinweiDuels.history.find(row=>row.id===id);
   if(duel.status==='completed'){assert.equal(duel.missionEligible,true);return duel;}
  }
  assert.fail('Actual instant duel must reach a server-authoritative KO');
 };
 x.towerFight=target=>{
  x.scene(target.scene);if(!kunta.getKunta(x.a).kunta)kunta.kuntaAction(x.a,{action:'enroll',requestId:x.id(),expectedRevision:0});
  let r=kunta.kuntaAction(x.a,{action:'startTower',targetId:target.targetId,requestId:x.id(),expectedRevision:kunta.getKunta(x.a).kunta.revision});
  while(r.kunta.tower.status==='active'){const b=r.kunta.tower;x.advance(401);r=kunta.kuntaAction(x.a,{action:'towerTurn',targetId:target.targetId,battleId:b.id,turn:b.turn,move:'attack',requestId:x.id()});}
  assert.equal(r.kunta.tower.receipt.kind,'kuntaTower');assert.equal(r.kunta.tower.receipt.targetId,target.targetId);assert.equal(r.kunta.tower.receipt.qualified,true);
 };
 x.to=id=>{for(let n=x.read().yinweiMissions.activeId;n<id;n++){const m=M[n-1];if(m.guardScene){x.scene(m.guardScene);x.act({action:'guard',missionId:n});}if(m.appearance)x.act({action:'appearance',avatar:{...defaultMissionAvatar(),eye:2}});if(m.friendChallenge)for(let k=0;k<m.friendChallenges;k++)x.friendChallenge();if(m.towerTarget)x.towerFight(m.towerTarget);for(let k=0;k<m.wins;k++)x.fight(n,{focus:m.focus,defend:!!m.defends});x.finish(n);}};return x;
}
const rejected=(fn,code)=>assert.throws(fn,e=>e.code===code);
test('secret base requires two actual instant friend duels after the tunnel guard, never the old NPC win',t=>{
 const x=fixture(t);x.to(2);x.scene('meditationRoom');rejected(()=>x.act({action:'guard',missionId:2}),'YINWEI_GUARD_SCENE');
 x.scene('midao');x.act({action:'guard',missionId:2});rejected(()=>x.fight(2),'YINWEI_MISSION');rejected(()=>x.finish(2),'YINWEI_NOT_READY');
 const before=x.read().profile,duel=x.friendChallenge();assert.ok(duel.receipt);assert.equal(x.read().yinweiMissions.progress.friendChallenges,1);
 x.reopen();assert.equal(x.read().yinweiMissions.ready,false);rejected(()=>x.finish(2),'YINWEI_NOT_READY');x.friendChallenge();assert.equal(x.read().yinweiMissions.progress.friendChallenges,2);assert.equal(x.read().yinweiMissions.ready,true);assert.equal(x.finish(2).yinweiMissions.activeId,3);assert.equal(x.finish(2).replayed,true);
 assert.equal(x.db.prepare('SELECT count(*) AS n FROM yinwei_mission_duel_receipts WHERE account=?').get(x.a).n,2);
 assert.equal(x.read().profile.coins,before.coins);assert.deepEqual(x.read().profile.inventory,before.inventory);
 rejected(()=>x.act({action:'friendChallenge',completed:true}),'YINWEI_ACTION');
});
test('old unfinished NPC secret-base state does not count as a real challenge and completed history is preserved',t=>{
 const x=fixture(t);x.to(2);let data=JSON.parse(x.db.prepare('SELECT data FROM yinwei_mission_state WHERE account=?').get(x.a).data);
 const history=structuredClone(data.completed);data.version=1;data.progress={guard:true,wins:1,appearance:false};data.battle={missionId:2,status:'won'};
 x.db.prepare('UPDATE yinwei_mission_state SET data=? WHERE account=?').run(JSON.stringify(data),x.a);
 let state=x.read().yinweiMissions;assert.equal(state.version,3);assert.equal(state.ready,false);assert.equal(state.progress.guard,false);assert.equal(state.battle,null);assert.deepEqual(state.completed,history);
 rejected(()=>x.finish(2),'YINWEI_NOT_READY');x.act({action:'guard',missionId:2});x.friendChallenge();x.friendChallenge();x.finish(2);
 data=JSON.parse(x.db.prepare('SELECT data FROM yinwei_mission_state WHERE account=?').get(x.a).data);data.version=1;
 x.db.prepare('UPDATE yinwei_mission_state SET data=? WHERE account=?').run(JSON.stringify(data),x.a);
 assert.equal(x.read().yinweiMissions.activeId,3);assert.equal(x.read().yinweiMissions.completed[1].id,2);
});
test('original eight directory names and level fields stay exact, opening has no writes or rewards',t=>{const x=fixture(t),before=x.snapshot(),r=x.read();assert.deepEqual(M.map(m=>[m.id,m.name,m.level]),[[1,'捣蛋的地鼠',1],[2,'秘密基地',2],[3,'勇闯使命之塔',3],[4,'亮丽装备',4],[5,'精力充沛',6],[6,'修身养性',8],[7,'武器的魅力',9],[8,'战神的考验',10]]);assert.deepEqual(x.snapshot(),before);assert.equal(r.yinweiMissions.reward,null);assert.equal(r.yinweiMissions.missions[1].status,'locked');assert.equal(r.catalog.sourceRewardPreview.available,true);assert.equal(r.yinweiMissions.chapterBonus.id,'60040005');assert.equal(r.yinweiMissions.chapterBonus.quantity,5);});
test('guard steps use committed real scenes; identity, level, reward and wins cannot be injected',t=>{const x=fixture(t);x.scene('farm');rejected(()=>x.act({action:'guard',missionId:1}),'YINWEI_SCENE');x.scene('meditationRoom');rejected(()=>x.act({action:'guard',missionId:1}),'YINWEI_GUARD_SCENE');x.scene('midao');for(const extra of [{account:x.b},{wins:100},{level:99},{reward:99}])rejected(()=>x.act({action:'guard',missionId:1,...extra}),'YINWEI_FIELDS');x.act({action:'guard',missionId:1});assert.equal(x.read().yinweiMissions.progress.guard,true);assert.equal(x.read(x.b).yinweiMissions.progress.guard,false);});
test('mission order and actual victory gate completion',t=>{const x=fixture(t);rejected(()=>x.finish(1),'YINWEI_NOT_READY');rejected(()=>x.finish(8),'YINWEI_MISSION');rejected(()=>x.fight(1),'YINWEI_GUARD_REQUIRED');x.act({action:'guard',missionId:1});rejected(()=>x.finish(1),'YINWEI_NOT_READY');x.fight(1);assert.equal(x.read().yinweiMissions.ready,true);x.finish(1);assert.equal(x.read().yinweiMissions.activeId,2);assert.equal(x.read().yinweiMissions.level,2);});
test('start and turns replay exactly once, sequence/rate/conflicting nonce/other account are rejected',t=>{const x=fixture(t);x.act({action:'guard',missionId:1});const body={action:'startBattle',missionId:1,weapon:'wood',requestId:'start-request-1'},r=x.act(body),b=r.yinweiMissions.battle;assert.equal(x.act(body).replayed,true);rejected(()=>x.act({...body,weapon:'bamboo'}),'YINWEI_REQUEST_CONFLICT');const turn={action:'turn',battleId:b.battleId,turn:0,move:'attack',requestId:'turn-request-1'};const one=x.act(turn);assert.equal(one.yinweiMissions.battle.enemyHp,b.enemyHp-10);assert.equal(x.act(turn).yinweiMissions.battle.turn,1);rejected(()=>x.act({...turn,move:'defend'}),'YINWEI_REQUEST_CONFLICT');rejected(()=>x.act({...turn,requestId:'new-request-2'}),'YINWEI_TURN');rejected(()=>x.act({...turn,turn:1,requestId:'new-request-3'}),'YINWEI_TURN_FAST');rejected(()=>x.act(turn,x.b),'YINWEI_BATTLE');});
test('editing must actually change a validated appearance during the current step',t=>{const x=fixture(t);x.to(4);x.act({action:'appearance',avatar:defaultMissionAvatar()});assert.equal(x.read().yinweiMissions.ready,false);rejected(()=>x.act({action:'appearance',avatar:{...defaultMissionAvatar(),eye:11}}),'YINWEI_APPEARANCE');rejected(()=>x.act({action:'appearance',avatar:{...defaultMissionAvatar(),coins:9}}),'YINWEI_FIELDS');x.act({action:'appearance',avatar:{...defaultMissionAvatar(),eye:4,boxColor:'#Aa55Bb'}});assert.equal(x.read().yinweiMissions.avatar.boxColor,'#aa55bb');assert.equal(x.read().yinweiMissions.ready,true);});
test('focus and defence tasks require those actions in the same winning battle',t=>{const x=fixture(t);x.to(5);x.fight(5);assert.equal(x.read().yinweiMissions.ready,false);x.fight(5,{focus:true});assert.equal(x.read().yinweiMissions.ready,true);x.finish(5);x.fight(6);assert.equal(x.read().yinweiMissions.ready,false);x.fight(6,{defend:true});assert.equal(x.read().yinweiMissions.ready,true);});
test('weapon mission validates actual selected weapon and attack, not a client success flag',t=>{const x=fixture(t);x.to(7);x.fight(7,{weapon:'wood'});assert.equal(x.read().yinweiMissions.ready,false);x.fight(7,{weapon:'bamboo'});assert.equal(x.read().yinweiMissions.ready,true);});
test('all eight can complete; receipt replay does not increment or change world inventory/wallet',t=>{const x=fixture(t),before=x.read().profile;x.to(8);x.fight(8);const done=x.finish(8);assert.equal(done.yinweiMissions.activeId,null);assert.equal(done.yinweiMissions.completed.length,8);assert.equal(done.yinweiMissions.level,10);assert.equal(done.profile.coins,before.coins+15);assert.deepEqual(done.profile.inventory,before.inventory);assert.equal(x.finish(8).replayed,true);assert.equal(x.read().profile.coins,done.profile.coins);assert.equal(x.read().yinweiMissions.completed.length,8);assert.ok(done.yinweiMissions.completed.every(r=>r.reward===null));});
test('battle and completed receipts survive SQLite reopen, while expired/abandoned battles cannot advance',t=>{const x=fixture(t);x.act({action:'guard',missionId:1});let r=x.act({action:'startBattle',missionId:1,weapon:'wood',requestId:x.id()});const id=r.yinweiMissions.battle.battleId;x.reopen();assert.equal(x.read().yinweiMissions.battle.battleId,id);x.advance(1200001);assert.equal(x.read().yinweiMissions.battle.status,'expired');rejected(()=>x.act({action:'turn',battleId:id,turn:0,move:'attack',requestId:x.id()}),'YINWEI_BATTLE_FINISHED');r=x.act({action:'startBattle',missionId:1,weapon:'wood',requestId:x.id()});x.act({action:'abandon',battleId:r.yinweiMissions.battle.battleId});assert.equal(x.read().yinweiMissions.progress.wins,0);x.fight(1);const receipt=x.finish(1).yinweiMissions.completed[0];x.reopen();assert.deepEqual(x.read().yinweiMissions.completed[0],receipt);});
test('failed persistence rolls back winning combat and its task counter atomically',t=>{const x=fixture(t);x.act({action:'guard',missionId:1});let r=x.act({action:'startBattle',missionId:1,weapon:'bamboo',requestId:x.id()});for(let n=0;n<2;n++){const b=r.yinweiMissions.battle;x.advance(401);r=x.act({action:'turn',battleId:b.battleId,turn:b.turn,move:'attack',requestId:x.id()});}const before=x.snapshot(),b=r.yinweiMissions.battle;x.db.exec("CREATE TEMP TRIGGER fail_save BEFORE UPDATE ON yinwei_mission_state BEGIN SELECT RAISE(ABORT,'injected failure'); END;");x.advance(401);assert.throws(()=>x.act({action:'turn',battleId:b.battleId,turn:b.turn,move:'attack',requestId:x.id()}),/injected failure/);assert.deepEqual(x.snapshot(),before);x.db.exec('DROP TRIGGER fail_save');assert.equal(x.read().yinweiMissions.progress.wins,0);});

test('wardrobe compares the visible look during mission four and rolls back the normal save on mission failure',t=>{
 const x=fixture(t);x.to(4);x.scene('meditationRoom');
 const current=()=>x.read().yinweiMissions,readSave=()=>JSON.parse(x.db.prepare("SELECT data FROM saves WHERE account=? AND slot='yinwei'").get(x.a).data);
 const visible={...defaultMissionAvatar(),eye:9,hair:28,blush:7};
 x.db.prepare("INSERT OR REPLACE INTO saves VALUES(?,?,?)").run(x.a,'yinwei',JSON.stringify({avatar:visible,trainingPoints:12}));
 x.act({action:'wardrobe',stamp:current().wardrobe.stamp,avatar:visible});
 assert.equal(current().ready,false);assert.equal(readSave().trainingPoints,12);
 const before=current(),body={action:'wardrobe',stamp:before.wardrobe.stamp,avatar:{...visible,hair:27}};
 x.db.exec("CREATE TRIGGER block_look BEFORE UPDATE ON yinwei_mission_state BEGIN SELECT RAISE(ABORT,'no update');END;");
 assert.throws(()=>x.act(body),/no update/);
 assert.deepEqual(readSave().avatar,visible);assert.deepEqual(current().wardrobe,before.wardrobe);
 x.db.exec('DROP TRIGGER block_look;');
 x.act(body);assert.equal(current().ready,true);assert.deepEqual(readSave().avatar,body.avatar);
 rejected(()=>x.act(body),'YINWEI_LOOK_STALE');
});
