import {historicalTowerWin} from './helpers/tower-history.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';
import {TOWER_TARGETS,TOWER_RULES} from '../server/tower-catalog.mjs';

const tables=['kunta_item_wear','kunta_state','kunta_items','kunta_events','kunta_actions','kunta_practices','yinwei_practice_completions','kunta_tower_battles','yinwei_tower_completions','yinwei_mission_state'];
const snapshot=x=>Object.fromEntries(tables.map(table=>[table,x.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));
const economy=(x,a)=>{const p=x.world.getProfile(a),k=x.world.getKunta(a).kunta;return {coins:p.coins,bankCoins:p.bankCoins,inventory:p.inventory,xp:k.totalXp,bag:k.bag,practiceProgress:k.practiceProgress};};
const start=(x,a,targetId=1000)=>x.act(a,{action:'startTower',targetId,expectedRevision:x.revision(a)});
function fight(x,a,targetId=1000,move='attack'){
 let r=start(x,a,targetId);while(r.kunta.tower.status==='active'){const b=r.kunta.tower;x.advance(401);r=x.act(a,{action:'towerTurn',battleId:b.id,targetId,turn:b.turn,move});}return r;
}
const reject=(fn,code)=>assert.throws(fn,{code});

test('source directory, local rules and independent tower policy remain explicit; legacy enrolled state needs no reset',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);const before=snapshot(x),catalog=x.world.kuntaCatalog();
 assert.deepEqual(TOWER_TARGETS.slice(0,5).map(v=>[v.targetId,v.elementId,v.name,v.level]),[[1000,'treeM1','小树怪',2],[1001,'treeM2','小树怪',4],[1002,'treeM3','小树怪',6],[1003,'treeM4','小树怪',8],[1004,'towerBoss1','护目战神',10]]);
 assert.equal(catalog.tower.rules.provenance,'local-authoritative-tower-rules');assert.equal(TOWER_RULES.missionPolicy,'local-mission3-guard-bound-target1000-typed-victory');
 assert.equal(catalog.tower.rules.growth.policy,'daily-first-per-target-outcome');
 assert.deepEqual(catalog.tower.targets[0].prizes.won,{xp:104,bands:1,coins:15,orders:3});
 assert.deepEqual(catalog.tower.targets[1].prizes.lost,{xp:0,bands:2,coins:93,orders:5});
 assert.equal(x.world.getKunta(a).kunta.tower,null);assert.deepEqual(snapshot(x),before);assert.equal(x.world.getKunta(a).kunta.bag.length,2);
 const publicKunta=x.world.getPublicKunta(a);assert.equal(publicKunta.tower,undefined);assert.equal(publicKunta.bag,undefined);assert.equal(JSON.stringify(publicKunta).includes('instanceId'),false);
});

test('tower start requires canonical enrollment, public first floor and strict target identity',t=>{
 const x=kuntaFixture(t),a=x.user(),b=x.user();x.scene(b,'tower1F');reject(()=>start(x,b),'KUNTA_NOT_ENROLLED');x.enroll(a);
 for(const scene of ['midao','meditationRoom','towerHall','farm']){x.scene(a,scene);reject(()=>start(x,a),'KUNTA_TOWER_SCENE');}
 x.scene(a,'tower1F');x.world.savePosition(a,{visitOwner:b});reject(()=>start(x,a),'KUNTA_TOWER_SCENE');x.world.savePosition(a,{visitOwner:''});
 for(const targetId of ['1000',999,1045,NaN])reject(()=>start(x,a,targetId),'KUNTA_TOWER_TARGET');
 for(const extra of [{account:b},{floor:2},{enemyHp:1},{weapon:'bamboo'},{receiverId:1001}])reject(()=>x.act(a,{action:'startTower',targetId:1000,expectedRevision:x.revision(a),...extra}),'KUNTA_FIELDS');
 const before=snapshot(x);reject(()=>x.act(a,{action:'startTower',targetId:1000,expectedRevision:0}),'KUNTA_REVISION');assert.deepEqual(snapshot(x),before);
 const r=start(x,a);assert.equal(r.kunta.tower.target.receiverId,1000);assert.equal(r.kunta.tower.target.fightType,0);assert.equal(r.kunta.tower.target.yinweiBagType,2);
});

test('battle freezes owned gear and enemy; active tower blocks equipment, private practice and mission combat',t=>{
 const x=kuntaFixture(t),a=x.user(),b=x.user();x.enroll(a);x.enroll(b);const growth=x.fight(a),item=growth.kunta.bag.find(v=>v.itemId==='local:stamina-charm');
 x.act(a,{action:'equip',instanceId:item.instanceId,slot:0,expectedRevision:x.revision(a)});x.scene(a,'tower1F');
 const initial=x.world.getKunta(a).kunta,r=start(x,a),battle=r.kunta.tower;assert.equal(battle.playerMaxHp,62);assert.deepEqual(battle.ownedLoadout,initial.loadout);assert.deepEqual(battle.combat,initial.combat);
 assert.equal(battle.target.combat.maxHp,16);assert.equal(battle.target.combat.attackDamage,8);assert.equal(battle.rules.provenance,'local-authoritative-tower-rules');
 for(const body of [{action:'equip',instanceId:item.instanceId,slot:1,expectedRevision:r.kunta.revision},{action:'startPractice',expectedRevision:r.kunta.revision},{action:'startTower',targetId:1001,expectedRevision:r.kunta.revision}])reject(()=>x.act(a,body),'KUNTA_BUSY');
 reject(()=>x.world.yinweiMissionAction(a,{action:'startBattle',missionId:1,weapon:'wood',requestId:x.id()}),'YINWEI_BATTLE_ACTIVE');
 const before=snapshot(x);reject(()=>x.act(a,{action:'towerTurn',battleId:battle.id,targetId:1001,turn:0,move:'attack'}),'KUNTA_TOWER_TARGET_CONFLICT');
 reject(()=>x.act(b,{action:'towerTurn',battleId:battle.id,targetId:1000,turn:0,move:'attack'}),'KUNTA_TOWER_BATTLE');assert.deepEqual(snapshot(x),before);
 x.advance(401);const turned=x.act(a,{action:'towerTurn',battleId:battle.id,targetId:1000,turn:0,move:'attack'}).kunta.tower;assert.equal(turned.enemyHp,12);assert.equal(turned.playerHp,54);assert.deepEqual(turned.combat,battle.combat);assert.deepEqual(turned.ownedLoadout,battle.ownedLoadout);
});

test('all five defend-only wins stay unrewarded; a real win and knockout settle independently',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);x.scene(a,'tower1F');
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',?) WHERE account=?").run(40,a);
 const before=economy(x,a),mission=x.world.getYinweiMissions(a).yinweiMissions;
 for(const target of TOWER_TARGETS.slice(0,5)){const r=fight(x,a,target.targetId,'defend'),b=r.kunta.tower,receipt=b.receipt;
  assert.equal(b.status,'won');assert.equal(receipt.kind,'kuntaTower');assert.equal(receipt.targetId,target.targetId);assert.equal(receipt.floor,1);assert.equal(receipt.returnScene,'tower1F');assert.equal(receipt.qualified,false,'only attacking wins are qualified');
  assert.equal(receipt.xpAdded,0);assert.deepEqual(receipt.itemsGranted,[]);assert.equal(receipt.worldCoins,0);assert.equal(receipt.economicReward,null);
  const row=x.db.prepare('SELECT * FROM yinwei_tower_completions WHERE account=? AND battle_id=?').get(a,b.id);assert.equal(row.target_id,target.targetId);assert.equal(row.receipt_id,receipt.id);assert.equal(row.outcome,b.status);assert.equal(row.kind,'kuntaTower');assert.equal(row.qualified,0);
 }
 assert.deepEqual(economy(x,a),before);assert.deepEqual(x.world.getYinweiMissions(a).yinweiMissions,mission);assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_tower_completions').get().n,5);
 const won=fight(x,a,1000);assert.equal(won.kunta.tower.receipt.qualified,true);const lost=fight(x,a,1004);assert.equal(lost.kunta.tower.status,'lost');assert.equal(lost.kunta.tower.receipt.qualified,false);
 assert.equal(won.kunta.tower.receipt.prize,'awarded');assert.equal(lost.kunta.tower.receipt.prize,'awarded');
 const sword=before.bag.find(i=>i.equippedSlot==='weapon');
 assert.equal(sword.durability,20);
 for(const [match,left] of [[won,19],[lost,18]]){
  assert.equal(match.kunta.loadout.weapon.durability,left);
  assert.deepEqual(match.kunta.tower.receipt.wear,[{slot:'weapon',instanceId:sword.instanceId,itemId:sword.itemId,before:left+1,after:left,removed:false}]);
 }
 const bag=before.bag.map(i=>i===sword?{...i,durability:18}:i);
 assert.deepEqual(economy(x,a),{...before,bag,xp:104,coins:before.coins+15+80});x.reopen();assert.deepEqual(x.world.getKunta(a).kunta.tower,lost.kunta.tower);assert.equal(x.db.prepare("SELECT COUNT(*) AS n FROM yinwei_practice_completions").get().n,0);
});

test('permanent nonces reject altered target before expiry, matching refresh settles once and never revives old battle',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);x.scene(a,'tower1F');const body={action:'startTower',targetId:1000,expectedRevision:x.revision(a),requestId:x.id()},r=x.world.kuntaAction(a,body),b=r.kunta.tower;
 const turn={action:'towerTurn',battleId:b.id,targetId:1000,turn:0,move:'attack',requestId:x.id()};x.advance(401);x.world.kuntaAction(a,turn);x.advance(b.expiresAt-x.now());
 const before=snapshot(x);reject(()=>x.world.kuntaAction(a,{...body,targetId:1001}),'KUNTA_REQUEST_CONFLICT');reject(()=>x.world.kuntaAction(a,{...turn,targetId:1001}),'KUNTA_REQUEST_CONFLICT');assert.deepEqual(snapshot(x),before);
 const replay=x.world.kuntaAction(a,turn);assert.equal(replay.replayed,true);assert.equal(replay.kunta.tower.status,'expired');assert.equal(replay.kunta.tower.turn,1);assert.equal(replay.kunta.tower.receipt.qualified,false);assert.equal(replay.kunta.tower.receipt.kind,'kuntaTower');
 const committed=snapshot(x);x.reopen();assert.deepEqual(x.world.kuntaAction(a,body).kunta,replay.kunta);assert.deepEqual(snapshot(x),committed);
 const next=start(x,a,1001);assert.notEqual(next.kunta.tower.id,b.id);assert.deepEqual(x.world.kuntaAction(a,body).kunta,next.kunta);
 reject(()=>x.act(a,{action:'towerTurn',battleId:b.id,targetId:1000,turn:1,move:'attack'}),'KUNTA_TOWER_BATTLE');assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_tower_completions').get().n,1);
});

test('terminal tower snapshot, ledger, no-growth event and nonce roll back atomically on failure',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);x.scene(a,'tower1F');const started=start(x,a),b=started.kunta.tower,body={action:'abandonTower',battleId:b.id,targetId:1000,requestId:x.id()},before=snapshot(x);
 x.db.exec("CREATE TRIGGER fail_tower BEFORE INSERT ON kunta_events WHEN NEW.source_kind='tower' BEGIN SELECT RAISE(ABORT,'isolated-tower-failure'); END;");
 assert.throws(()=>x.world.kuntaAction(a,body),/isolated-tower-failure/);assert.deepEqual(snapshot(x),before);x.db.exec('DROP TRIGGER fail_tower');
 const result=x.world.kuntaAction(a,body);assert.equal(result.kunta.tower.status,'abandoned');assert.equal(result.kunta.tower.receipt.qualified,false);assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_tower_completions').get().n,1);
 assert.deepEqual(x.world.kuntaAction(a,body).kunta,result.kunta);assert.equal(x.db.prepare("SELECT COUNT(*) AS n FROM kunta_events WHERE source_kind='tower'").get().n,1);
});

test('turn sequence, pacing, focus and wrong-target abandonment guards preserve current battle',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);x.scene(a,'tower1F');const b=start(x,a,1001).kunta.tower;
 reject(()=>x.act(a,{action:'towerTurn',battleId:b.id,targetId:1001,turn:1,move:'attack'}),'KUNTA_TURN');
 x.act(a,{action:'towerTurn',battleId:b.id,targetId:1001,turn:0,move:'focus'});
 reject(()=>x.act(a,{action:'towerTurn',battleId:b.id,targetId:1001,turn:1,move:'attack'}),'KUNTA_TURN_FAST');x.advance(401);
 reject(()=>x.act(a,{action:'towerTurn',battleId:b.id,targetId:1001,turn:1,move:'focus'}),'KUNTA_FOCUS_USED');
 const before=snapshot(x);reject(()=>x.act(a,{action:'abandonTower',battleId:b.id,targetId:1000}),'KUNTA_TOWER_TARGET_CONFLICT');assert.deepEqual(snapshot(x),before);
 const r=x.act(a,{action:'abandonTower',battleId:b.id,targetId:1001});assert.equal(r.kunta.tower.status,'abandoned');reject(()=>x.act(a,{action:'towerTurn',battleId:b.id,targetId:1001,turn:1,move:'attack'}),'KUNTA_BATTLE_FINISHED');
});

test('canonical first departure settles in the location transaction; same-room cosmetic movement and refresh do not',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);x.scene(a,'tower1F');const b=start(x,a).kunta.tower;x.world.savePosition(a,{scene:'tower1F',server:1,x:300,y:300});assert.equal(x.world.getKunta(a).kunta.tower.status,'active');
 const before=snapshot(x),profile=x.world.getProfile(a);x.db.exec("CREATE TRIGGER fail_tower_leave BEFORE INSERT ON yinwei_tower_completions BEGIN SELECT RAISE(ABORT,'isolated-tower-leave'); END;");
 assert.throws(()=>x.world.savePosition(a,{scene:'towerHall'}),/isolated-tower-leave/);assert.deepEqual(snapshot(x),before);assert.deepEqual(x.world.getProfile(a),profile);x.db.exec('DROP TRIGGER fail_tower_leave');
 x.world.savePosition(a,{scene:'towerHall'});x.scene(a,'tower1F');const after=x.world.getKunta(a).kunta.tower;assert.equal(after.status,'scope-left');assert.equal(after.id,b.id);assert.equal(after.receipt.targetId,1000);assert.equal(after.receipt.worldCoins,0);
 const next=start(x,a);x.world.savePosition(a,{visitOwner:a});assert.equal(x.world.getKunta(a).kunta.tower.status,'scope-left');assert.notEqual(next.kunta.tower.id,b.id);
});

test('tree cards, award per target and outcome, save/reload and the China midnight rollover',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);x.scene(a,'tower1F');
 const coins=economy(x,a).coins;
 const lost=fight(x,a,1001),r=lost.kunta.tower.receipt;
 assert.equal(r.outcome,'lost');assert.equal(r.prize,'awarded');assert.equal(r.promotion,null);
 assert.equal(lost.kunta.tower.playerHp,0);assert.equal(lost.kunta.secretOrders,5);assert.equal(lost.kunta.dojo.bands,2);
 assert.equal(lost.profile.coins,coins+93);assert.equal(lost.kunta.totalXp,0);
 const repeat=fight(x,a,1001);assert.equal(repeat.kunta.tower.receipt.prize,'daily-claimed');
 assert.equal(repeat.kunta.tower.receipt.worldCoins,0);assert.equal(repeat.kunta.secretOrders,5);
 const v=fight(x,a),k=v.kunta;assert.equal(v.profile.coins,coins+93+15);
 assert.equal(k.totalXp,104);assert.equal(k.dojo.bands,3);assert.equal(k.secretOrders,8);
 assert.deepEqual(k.tower.receipt.promotion,{from:{level:1,stamina:60,strength:6,agility:10},to:{level:2,stamina:64,strength:6,agility:10}});
 assert.deepEqual(k.tower.growth.promotion,k.tower.receipt.promotion);
 assert.deepEqual(k.towerPrizes.map(p=>[p.targetId,p.outcome]).sort(),[[1000,'won'],[1001,'lost']]);
 x.reopen();assert.deepEqual(x.world.getKunta(a).kunta.tower,k.tower);
 assert.equal(fight(x,a).kunta.tower.receipt.prize,'daily-claimed');
 const harder=fight(x,a,1001);assert.equal(harder.kunta.tower.status,'won');
 assert.equal(harder.kunta.towerPrizes.length,3);assert.equal(harder.kunta.tower.receipt.prize,'awarded');
 const midnight=86400000-(x.now()+8*3600000)%86400000;x.advance(midnight-1);
 assert.equal(x.world.getKunta(a).kunta.towerPrizes.length,3);x.advance(1);
 assert.deepEqual(x.world.getKunta(a).kunta.towerPrizes,[]);
 const fresh=fight(x,a);assert.equal(fresh.kunta.tower.receipt.prize,'awarded');
 assert.equal(fresh.profile.coins,harder.profile.coins+15);
});

test('settlement survives a late rollback/retry and clips experience at the level cap',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);x.scene(a,'tower1F');
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(13870,a);
 let b=start(x,a).kunta.tower;
 while(b.enemyHp>b.combat.attackDamage-b.target.combat.guard){
  x.advance(401);b=x.act(a,{action:'towerTurn',battleId:b.id,targetId:1000,turn:b.turn,move:'attack'}).kunta.tower;
 }
 x.advance(401);const before=snapshot(x),funds=x.world.getProfile(a),body={action:'towerTurn',battleId:b.id,targetId:1000,turn:b.turn,move:'attack',requestId:x.id()};
 x.db.exec("CREATE TRIGGER end_tower BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'late-tower'); END;");
 assert.throws(()=>x.act(a,body),/late-tower/);x.db.exec('DROP TRIGGER end_tower');
 x.reopen();assert.deepEqual(snapshot(x),before);assert.deepEqual(x.world.getProfile(a),funds);
 const first=x.act(a,body),again=x.act(a,body);
 assert.equal(first.kunta.tower.receipt.xpAdded,5);assert.equal(first.kunta.tower.receipt.promotion.to.level,31);
 assert.equal(again.replayed,true);assert.equal(again.profile.coins,funds.coins+15);
 assert.deepEqual(again.kunta,first.kunta);assert.equal(again.kunta.dojo.bands,1);
});

test('an old in-progress tower retains its original HP, damage and no-reward contract',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);x.scene(a,'tower1F');
 const before=economy(x,a),b=start(x,a).kunta.tower;
 const stored=JSON.parse(x.db.prepare('SELECT data FROM kunta_tower_battles WHERE id=?').get(b.id).data);
 delete stored.target.prizes;delete stored.rules.growth;
 stored.target.combat={maxHp:32,attackDamage:5};stored.enemyMaxHp=stored.enemyHp=32;
 x.db.prepare('UPDATE kunta_tower_battles SET data=? WHERE id=?').run(JSON.stringify(stored),b.id);
 x.reopen();let next=stored;
 do{
  x.advance(401);next=x.act(a,{action:'towerTurn',targetId:1000,battleId:b.id,turn:next.turn,move:'attack'}).kunta.tower;
  if(next.turn===1)assert.equal(next.enemyHp,22);
 }while(next.status==='active');
 assert.equal(next.status,'won');assert.equal(next.receipt.prize,undefined);assert.equal(next.receipt.worldCoins,0);
 assert.deepEqual(economy(x,a),before);assert.equal(fight(x,a).kunta.tower.receipt.prize,'awarded');
});

test('upper tower directory, separate receipts and all forty encounters are playable with a legal capped loadout',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',?) WHERE account=?").run(620,a);
 historicalTowerWin(x.db,a,1);
 const upper=TOWER_TARGETS.slice(5);assert.equal(upper.length,40);
 const names=[["齿轮怪","钢甲螺蛳"],["浮石小怪","炽焰罗刹"],["大眼小鬼","大烟呆熊"],["闪电怪","黄金鹰眼"],["利齿书怪","百变小丑"],["圣棋怪","利刃将军"],["猫头客","黑龙骑士"],["兔子怪怪","白面赤狐"]];
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(13875,a);
 const initial=x.world.getYinweiMissions(a).yinweiMissions;
 for(const [ix,target] of upper.entries()){
  const floor=2+Math.floor(ix/5),scene='tower'+floor+'F';
  assert.equal(target.name,names[floor-2][ix%5===4?1:0]);assert.equal(target.targetId,1005+ix);
  assert.equal(target.level,12+ix*2);assert.equal(target.floor,floor);assert.equal(target.scene,scene);
  x.scene(a,scene);x.advance(target.fee.energy*180000);
  const before=economy(x,a),r=fight(x,a,target.targetId),b=r.kunta.tower;
  assert.equal(b.status,'won',target.name);assert.equal(b.turn<=60,true);
  assert.equal(b.rules.scene,scene);assert.equal(b.rules.floor,floor);
  assert.equal(b.receipt.returnScene,scene);assert.equal(b.receipt.floor,floor);assert.equal(b.receipt.qualified,true);
  assert.equal(b.receipt.prize,'awarded');assert.equal(economy(x,a).coins-before.coins,target.prizes.won.coins);
  const record=x.db.prepare('SELECT * FROM yinwei_upper_tower_completions WHERE account=? AND battle_id=?').get(a,b.id);
  assert.equal(record.target_id,target.targetId);assert.equal(record.floor,floor);assert.equal(record.receipt_id,b.receipt.id);
 }
 assert.deepEqual(x.world.getYinweiMissions(a).yinweiMissions,initial);assert.equal(x.db.prepare('SELECT count(*) AS n FROM yinwei_tower_completions').get().n,1);
 x.reopen();const previous=economy(x,a);assert.equal(fight(x,a,1044).kunta.tower.receipt.prize,'daily-claimed');assert.deepEqual(economy(x,a),previous);
});
test('changing floors closes only the old tower and cannot spend energy for a target in another floor',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);historicalTowerWin(x.db,a,2);x.scene(a,'tower2F');
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',?) WHERE account=?").run(40,a);
 for(const id of [1000,1010,1044])reject(()=>start(x,a,id),'KUNTA_TOWER_SCENE');
 assert.equal(x.world.getKunta(a).kunta.dojo.energy,100);
 const b=start(x,a,1005).kunta.tower;x.reopen();assert.equal(x.world.getKunta(a).kunta.tower.status,'active');
 x.scene(a,'tower3F');assert.equal(x.world.getKunta(a).kunta.tower.receipt.outcome,'scope-left');
 assert.equal(x.world.getKunta(a).kunta.dojo.energy,92);
 reject(()=>x.act(a,{action:'towerTurn',battleId:b.id,targetId:1005,turn:0,move:'attack'}),'KUNTA_BATTLE_FINISHED');
 const r=fight(x,a,1014);assert.equal(r.kunta.tower.status,'lost');assert.equal(r.kunta.tower.receipt.worldCoins,3);
 assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_upper_tower_completions').get().n,3);
});

test('the two filmed opening fights retain their net costs and the documented five-point entry minimum',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);x.scene(a,'tower1F');
 const energy=n=>x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.dojo',json(?)) WHERE account=?")
  .run(JSON.stringify({energy:n,energyAt:x.now()}),a);
 energy(86);
 assert.equal(fight(x,a,1000).kunta.dojo.energy,83);assert.equal(fight(x,a,1001).kunta.dojo.energy,80);
 energy(4);reject(()=>start(x,a,1001),'KUNTA_ENERGY');
 energy(5);assert.equal(fight(x,a,1001).kunta.dojo.energy,2);
 energy(7);reject(()=>start(x,a,1002),'KUNTA_ENERGY');
 energy(8);assert.equal(start(x,a,1002).kunta.dojo.energy,0);
});
test('all tower prices are server-owned, consistent across the directory, and shown before the fight',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);
 const {targets}=x.world.kuntaCatalog().tower;
 assert.equal(targets.length,45);
 for(const [i,row] of targets.entries()){
  const boss=i%5===4,energy=i<2?3:boss?10:8;
  assert.deepEqual(row.fee,{orders:boss?20+10*Math.floor(i/5):0,energy,minimum:Math.max(energy,5)});
 }
 assert.equal(targets[19].level,40);assert.equal(targets[19].levelSource,'guide-179713');
 x.scene(a,'tower1F');
 for(const extra of [{fee:targets[0].fee},{orders:0},{energy:3},{minimum:0}]){
  const before=snapshot(x);
  assert.throws(()=>x.act(a,{action:'startTower',targetId:1004,expectedRevision:x.revision(a),...extra}),{status:400});
  assert.deepEqual(snapshot(x),before);
 }
});
test('keeper costs roll back on either shortage or write failure and stay spent once after leave, reopen and replay',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);x.scene(a,'tower1F');
 const seed=(orders,energy)=>x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',?,'$.dojo',json(?)) WHERE account=?")
  .run(orders,JSON.stringify({energy,energyAt:x.now()}),a);
 const cmd={action:'startTower',targetId:1004,requestId:x.id(),expectedRevision:x.revision(a)};
 const open=()=>x.world.kuntaAction(a,cmd);
 for(const [orders,energy,code] of [[19,10,'KUNTA_TOWER_ORDERS'],[20,9,'KUNTA_ENERGY']]){
  seed(orders,energy);const before=snapshot(x);reject(open,code);assert.deepEqual(snapshot(x),before);
 }
 seed(20,10);const before=snapshot(x);
 x.db.exec("CREATE TRIGGER fee_abort BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'rollback admission'); END");
 assert.throws(open,/rollback admission/);assert.deepEqual(snapshot(x),before);x.db.exec('DROP TRIGGER fee_abort');
 const result=open().kunta;assert.equal(result.secretOrders,0);assert.equal(result.dojo.energy,0);
 assert.deepEqual(result.tower.target.fee,{orders:20,energy:10,minimum:10});
 assert.equal(open().replayed,true);
 x.scene(a,'towerHall');x.reopen();const final=x.world.getKunta(a).kunta;
 assert.equal(final.tower.status,'scope-left');assert.equal(final.secretOrders,0);assert.equal(final.dojo.energy,0);
});

test('tower progression requires a genuine keeper knockout, survives reopen, and is private',t=>{
 const x=kuntaFixture(t),a=x.user(),other=x.user();x.enroll(a);x.enroll(other);
 const path=()=>x.world.getKunta(a).kunta.towerProgress;
 x.scene(a,'tower2F');
 const prior=snapshot(x);reject(()=>start(x,a,1005),'KUNTA_TOWER_LOCKED');assert.deepEqual(snapshot(x),prior);
 assert.equal(path().floor,1);assert.equal(path().keeper.targetId,1004);
 assert.equal(x.world.getPublicKunta(a).towerProgress,undefined);
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',100) WHERE account=?").run(a);
 x.scene(a,'tower1F');assert.equal(fight(x,a,1004).kunta.tower.status,'lost');assert.equal(path().floor,1);
 const defend=fight(x,a,1004,'defend').kunta.tower;
 assert.equal(defend.status,'won');assert.equal(defend.qualified,false);assert.equal(path().floor,1);
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',13875) WHERE account=?").run(a);
 assert.equal(fight(x,a,1003).kunta.tower.status,'won');assert.equal(path().floor,1);
 const won=fight(x,a,1004).kunta;
 assert.equal(won.towerProgress.floor,2);assert.equal(won.towerProgress.keeper.targetId,1009);
 x.reopen();assert.deepEqual(path(),won.towerProgress);
 assert.equal(x.world.getKunta(other).kunta.towerProgress.floor,1);
 assert.match(x.world.towerDoorMessage(a,'tower8F'),/钢甲螺蛳/);
 assert.equal(x.world.towerDoorMessage(a,'tower2F'),'');
});
test('pre-gate qualified wins preserve the highest playable floor, scope changes never invent a win',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);
 const path=()=>x.world.getKunta(a).kunta.towerProgress;
 historicalTowerWin(x.db,a,9,{qualified:false});assert.equal(path().floor,1);
 historicalTowerWin(x.db,a,5,{keeper:false});assert.equal(path().floor,5);
 historicalTowerWin(x.db,a,7);assert.equal(path().floor,8);
 historicalTowerWin(x.db,a,8);assert.equal(path().floor,9);assert.equal(path().complete,false);
 historicalTowerWin(x.db,a,9);assert.equal(path().complete,true);assert.equal(path().floor,9);
 const before=snapshot(x);x.reopen();assert.equal(path().complete,true);assert.deepEqual(snapshot(x),before);
});
test('a pre-gate active challenge may resume on its original floor without unlocking later starts',t=>{
 const x=kuntaFixture(t),a=x.user();x.enroll(a);
 historicalTowerWin(x.db,a,1);x.scene(a,'tower2F');
 const b=start(x,a,1005).kunta.tower;
 x.db.prepare("DELETE FROM yinwei_tower_completions WHERE account=?").run(a);
 x.reopen();assert.equal(x.world.towerDoorMessage(a,'tower2F'),'');
 assert.match(x.world.towerDoorMessage(a,'tower3F'),/护目战神/);
 x.act(a,{action:'abandonTower',battleId:b.id,targetId:1005});
 assert.match(x.world.towerDoorMessage(a,'tower2F'),/护目战神/);
 reject(()=>start(x,a,1005),'KUNTA_TOWER_LOCKED');
});
