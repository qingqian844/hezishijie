import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createSpiritStore} from '../server/spirit-store.mjs';
import {SPIRIT_RULES as R,xpForLevel} from '../server/spirit-catalog.mjs';
function setup(initial={},clockStep=0,{getLiveActor,random=()=>0}={}){
  const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON;CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL);CREATE TABLE claims(account TEXT,claim TEXT,claimed_at INTEGER,PRIMARY KEY(account,claim));');
  let time=100000,serial=0;const events=[];
  const profile={account:'1000001',revision:0,server:1,scene:'spiritRoom',coins:3000,inventory:{spirits:[]},spirit:null,...initial};
  db.prepare('INSERT INTO users VALUES(?,?)').run(profile.account,JSON.stringify(profile));
  const one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a),requireProfile=account=>{const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw Error('not owned');return JSON.parse(row.profile);};
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
  const persist=p=>{p.revision=requireProfile(p.account).revision+1;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);};
  const store=createSpiritStore({db,one,run,transaction,requireProfile,persist,now:()=>time+=clockStep,uuid:()=>`instance-${++serial}`,getLiveActor,random,missionHooks:{spiritAction:(p,event)=>events.push({...event,owned:p.inventory.spirits.some(row=>row.instanceId===event.instanceId)}),spiritTrial:(p,event)=>events.push({...event,action:'trial',owned:p.inventory.spirits.some(row=>row.instanceId===event.instanceId)})}});
  return {store,db,events,account:profile.account,advance(ms){time+=ms;},get profile(){return requireProfile(profile.account);},get state(){return store.getSpirits(profile.account);},action(body){return store.spiritAction(profile.account,body);},hatch(id='dropBaby'){const res=store.chooseStarterEgg(profile.account,id);time+=R.hatchMs;return store.spiritAction(profile.account,{action:'hatch',eggId:res.egg.eggId});}};
}
const rejected=(fn,code)=>assert.throws(fn,error=>error.code===code);
test('starter is a one-time owned egg; trusted hatch time survives reads and an early request grants nothing',()=>{
  const e=setup(),egg=e.store.chooseStarterEgg(e.account,'dropBaby').egg;
  assert.equal(e.profile.inventory.spirits.length,0);assert.equal(e.state.spirits.eggs.length,1);assert.equal(e.state.spirits.canChooseStarter,false);
  rejected(()=>e.store.chooseStarterEgg(e.account,'seedBaby'),'STARTER_ALREADY_CHOSEN');rejected(()=>e.action({action:'hatch',eggId:egg.eggId}),'EGG_NOT_READY');assert.equal(e.profile.coins,3000);assert.equal(e.profile.inventory.spirits.length,0);
  e.advance(R.hatchMs-1);rejected(()=>e.action({action:'hatch',eggId:egg.eggId}),'EGG_NOT_READY');e.advance(1);
  const result=e.action({action:'hatch',eggId:egg.eggId});assert.equal(result.hatched.id,'dropBaby');assert.equal(result.hatched.location,'bag');assert.ok(result.hatched.instanceId);assert.equal(result.spirits.eggs.length,0);assert.equal(e.events[0].action,'hatch');assert.equal(e.events[0].owned,true);rejected(()=>e.action({action:'hatch',eggId:egg.eggId}),'EGG_NOT_FOUND');
});
test('legacy species starter migrates once without extra inventory and keeps multiplayer species reference',()=>{
  const e=setup({inventory:{spirits:[{id:'dropBaby',level:1}]},spirit:'dropBaby'}),first=e.state;
  assert.equal(first.profile.inventory.spirits.length,1);const owned=first.profile.inventory.spirits[0];assert.equal(first.profile.spirit,'dropBaby');assert.equal(first.profile.spiritInstance,owned.instanceId);assert.equal(owned.growthRules,'local-rebuilt-v1');assert.notEqual(owned.stats.maxHp,130);assert.equal(first.spirits.canChooseStarter,false);const revision=first.profile.revision;assert.equal(e.state.profile.revision,revision);assert.equal(e.state.profile.inventory.spirits[0].instanceId,owned.instanceId);
});
test('buy and instant hatch charge exactly once, unknown/forged fields never change coins',()=>{
  const e=setup(),egg=e.action({action:'buyEgg',id:'seedBaby'}).egg;assert.equal(e.profile.coins,3000-R.eggPrice);
  const born=e.action({action:'instantHatch',eggId:egg.eggId});assert.equal(born.profile.coins,3000-R.eggPrice-R.instantHatchPrice);
  const before=JSON.stringify(e.profile);for(const body of [{action:'buyEgg',id:'evil'},{action:'buyEgg',id:'dropBaby',coins:999999},{action:'fightTurn',fightId:'fake',expectedTurn:0,move:'attack',won:true}])assert.throws(()=>e.action(body));assert.equal(JSON.stringify(e.profile),before);
});
test('nine incubator slots and five carried instance slots are actual capacity limits',()=>{
  const e=setup({coins:10000});for(let i=0;i<9;i++)e.action({action:'buyEgg',id:'seedBaby'});rejected(()=>e.action({action:'buyEgg',id:'dropBaby'}),'INCUBATOR_FULL');assert.equal(e.profile.coins,10000-9*R.eggPrice);
  e.advance(R.hatchMs);for(const egg of e.state.spirits.eggs)e.action({action:'hatch',eggId:egg.eggId});const all=e.profile.inventory.spirits;assert.equal(all.filter(row=>row.location==='bag').length,5);assert.equal(new Set(all.map(row=>row.instanceId)).size,9);rejected(()=>e.action({action:'carry',instanceId:all[5].instanceId}),'SPIRIT_BAG_FULL');
  e.action({action:'store',instanceId:all[0].instanceId});e.action({action:'carry',instanceId:all[5].instanceId});assert.equal(e.profile.inventory.spirits.filter(row=>row.location==='bag').length,5);
});
test('follow targets the individual duplicate; storing it clears the species compatibility reference',()=>{
  const e=setup();const first=e.hatch().hatched;const egg=e.action({action:'buyEgg',id:'dropBaby'}).egg;e.advance(R.hatchMs);const second=e.action({action:'hatch',eggId:egg.eggId}).hatched;
  e.action({action:'follow',instanceId:second.instanceId});assert.equal(e.profile.spirit,'dropBaby');assert.equal(e.profile.spiritInstance,second.instanceId);e.action({action:'store',instanceId:first.instanceId});assert.equal(e.profile.spiritInstance,second.instanceId);e.action({action:'store',instanceId:second.instanceId});assert.equal(e.profile.spirit,null);assert.equal(e.profile.spiritInstance,null);
});
test('training deducts real cost, respects persisted time and grants XP once',()=>{
  const e=setup(),row=e.hatch().hatched;e.action({action:'train',instanceId:row.instanceId});assert.equal(e.profile.coins,3000-R.trainPrice);assert.equal(e.profile.inventory.spirits[0].xp,0);
  rejected(()=>e.action({action:'train',instanceId:row.instanceId}),'SPIRIT_BUSY');rejected(()=>e.action({action:'finishTraining',instanceId:row.instanceId}),'TRAINING_NOT_READY');e.advance(R.trainMs);
  assert.equal(e.state.spirits.training[0].ready,true);assert.equal(e.action({action:'finishTraining',instanceId:row.instanceId}).training.xp,R.trainXp);assert.equal(e.profile.inventory.spirits[0].xp,R.trainXp);rejected(()=>e.action({action:'finishTraining',instanceId:row.instanceId}),'TRAINING_NOT_FOUND');
});
test('evolution is actual level/cost/stat progression; failure is atomic and cannot accept client XP',()=>{
  const e=setup(),row=e.hatch().hatched;rejected(()=>e.action({action:'evolve',instanceId:row.instanceId}),'SPIRIT_LEVEL_REQUIRED');rejected(()=>e.action({action:'evolve',instanceId:row.instanceId,xp:10000}),'SPIRIT_FIELDS');
  const p=e.profile;p.inventory.spirits[0].xp=xpForLevel(R.evolutionLevel);e.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),e.account);const before=e.state.profile.inventory.spirits[0].stats.maxHp;
  e.action({action:'evolve',instanceId:row.instanceId});assert.ok(e.profile.inventory.spirits[0].stats.maxHp>before);assert.equal(e.profile.coins,3000-R.evolutionPrice);rejected(()=>e.action({action:'evolve',instanceId:row.instanceId}),'SPIRIT_ALREADY_EVOLVED');
});
test('server computes both turns, skill MP, real HP and receipt once; replay cannot report victory',()=>{
  const e=setup(),row=e.hatch().hatched,start=e.action({action:'startFight',instanceId:row.instanceId,mode:'tutorial'}).fight;
  const result=e.action({action:'fightTurn',fightId:start.fightId,expectedTurn:0,move:'element'});assert.equal(result.spirits.fight.turn,1);assert.equal(result.profile.inventory.spirits[0].mp,row.mp-12);assert.equal(result.events[0].target,'enemy');assert.ok(result.events[0].amount>0);assert.ok(result.profile.inventory.spirits[0].hp<row.hp);rejected(()=>e.action({action:'fightTurn',fightId:start.fightId,expectedTurn:0,move:'attack'}),'FIGHT_TURN');
  let f=result.spirits.fight;while(f.status==='active')f=e.action({action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move:'attack'}).spirits.fight;
  assert.equal(f.status,'won');assert.equal(f.reward.coins,0);assert.equal(f.reward.xp,20);assert.equal(e.profile.inventory.spirits[0].xp,20);assert.equal(e.state.spirits.tutorial.battle,true);rejected(()=>e.action({action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move:'attack'}),'FIGHT_FINISHED');assert.equal(e.profile.inventory.spirits[0].xp,20);
});
test('skill without MP is rejected with no enemy turn or changed HP',()=>{
  const e=setup({inventory:{spirits:[{id:'dropBaby',level:1,mp:0,hp:120}]}}),row=e.state.profile.inventory.spirits[0],f=e.action({action:'startFight',instanceId:row.instanceId,mode:'tutorial'}).fight;const before=JSON.stringify(e.state.spirits.fight);rejected(()=>e.action({action:'fightTurn',fightId:f.fightId,expectedTurn:0,move:'element'}),'SPIRIT_MP');assert.equal(JSON.stringify(e.state.spirits.fight),before);assert.equal(e.profile.inventory.spirits[0].mp,0);
});
test('healing, resting and abandon preserve actual instance state and cannot generate rewards',()=>{
  const e=setup(),row=e.hatch().hatched,f=e.action({action:'startFight',instanceId:row.instanceId,mode:'trial'}).fight;const res=e.action({action:'fightTurn',fightId:f.fightId,expectedTurn:0,move:'attack'});const hp=res.spirits.fight.player.hp;
  const healed=e.action({action:'fightTurn',fightId:f.fightId,expectedTurn:1,move:'heal'});assert.equal(healed.events[0].kind,'heal');assert.ok(healed.events[0].amount>0);assert.equal(healed.spirits.fight.player.hp,hp+healed.events[0].amount-healed.events[1].amount);e.action({action:'abandonFight',fightId:f.fightId});assert.equal(e.profile.inventory.spirits[0].xp,0);const coins=e.profile.coins;e.action({action:'rest',instanceId:row.instanceId});assert.equal(e.profile.coins,coins-R.restPrice);assert.equal(e.profile.inventory.spirits[0].hp,row.stats.maxHp);
});
test('trial victory reward and mission evidence are server-derived',()=>{
  const e=setup({inventory:{spirits:[{id:'dropBaby',level:10}]}}),row=e.state.profile.inventory.spirits[0],f=e.action({action:'startFight',instanceId:row.instanceId,mode:'trial'}).fight;
  // Strong level10 instance uses actual rebuilt stats, not a client score.
  let battle=f;while(battle.status==='active')battle=e.action({action:'fightTurn',fightId:f.fightId,expectedTurn:battle.turn,move:battle.player.mp>=12?'element':'attack'}).spirits.fight;
  assert.equal(battle.status,'won');assert.equal(battle.reward.coins,5);assert.equal(battle.reward.xp,15);assert.equal(e.events.at(-1).action,'trial');assert.equal(e.events.at(-1).instanceId,row.instanceId);assert.equal(e.events.at(-1).owned,true);
});
test('daily trial rewards stop at the real limit and reset on the next server day',()=>{
  const e=setup({coins:10000,inventory:{spirits:[{id:'dropBaby',level:10}]}}),id=e.state.profile.inventory.spirits[0].instanceId;
  function fight(){const f=e.action({action:'startFight',instanceId:id,mode:'trial'}).fight;let current=f;while(current.status==='active')current=e.action({action:'fightTurn',fightId:f.fightId,expectedTurn:current.turn,move:current.player.mp>=12?'element':'attack'}).spirits.fight;assert.equal(current.status,'won');return current.reward;}
  for(let index=0;index<R.maxDailyTrialRewards;index++){if(index)e.action({action:'rest',instanceId:id});assert.equal(fight().coins,5);}
  e.action({action:'rest',instanceId:id});const xp=e.profile.inventory.spirits[0].xp,limited=fight();assert.equal(limited.coins,0);assert.equal(limited.xp,0);assert.equal(limited.limited,true);assert.equal(e.profile.inventory.spirits[0].xp,xp);
  e.advance(86400000);e.action({action:'rest',instanceId:id});assert.equal(fight().coins,5);
});
test('prototype action names and non-string commands reject cleanly without spending',()=>{
  const e=setup();for(const action of ['constructor','toString','__proto__',['buyEgg'],null])rejected(()=>e.action({action,id:'dropBaby'}),'SPIRIT_ACTION');assert.equal(e.profile.coins,3000);
});
test('foreign instance/fight identifiers, expiry and two simultaneous fights never move another inventory',()=>{
  const e=setup(),row=e.hatch().hatched;rejected(()=>e.action({action:'train',instanceId:'someone-else'}),'SPIRIT_NOT_OWNED');const f=e.action({action:'startFight',instanceId:row.instanceId,mode:'tutorial'}).fight;assert.throws(()=>e.action({action:'startFight',instanceId:row.instanceId,mode:'trial'}));rejected(()=>e.action({action:'fightTurn',fightId:'someone-else',expectedTurn:0,move:'attack'}),'FIGHT_NOT_FOUND');e.advance(R.fightExpiryMs);assert.equal(e.state.spirits.fight.status,'abandoned');assert.equal(e.profile.coins,3000);assert.equal(e.profile.inventory.spirits[0].xp,0);
});
test('release box is reversible, individual and cannot reopen the one-time starter claim',()=>{
  const e=setup(),row=e.hatch().hatched;e.action({action:'follow',instanceId:row.instanceId});e.action({action:'release',instanceId:row.instanceId});assert.equal(e.profile.inventory.spirits.length,0);assert.equal(e.profile.spirit,null);assert.equal(e.state.spirits.released[0].instanceId,row.instanceId);assert.equal(e.state.spirits.canChooseStarter,false);rejected(()=>e.store.chooseStarterEgg(e.account,'dropBaby'),'STARTER_ALREADY_CHOSEN');e.action({action:'restore',instanceId:row.instanceId});assert.equal(e.profile.inventory.spirits[0].instanceId,row.instanceId);assert.equal(e.profile.inventory.spirits[0].location,'storage');assert.equal(e.state.spirits.released.length,0);
});

test('E1 egg tray is untimed until explicit confirmation; retrieval, discovery and carry are distinct',()=>{
  const e=setup();
  rejected(()=>e.store.chooseStarterEgg(e.account,'dropBaby','now'),'INVALID_INCUBATION');
  assert.equal(e.state.spirits.canChooseStarter,true);
  const egg=e.store.chooseStarterEgg(e.account,'dropBaby','manual').egg;
  const {eggId}=egg;
  assert.equal(egg.manual,true);
  e.advance(88000);
  assert.equal(e.state.spirits.eggs[0].readyAt,null);assert.equal(e.state.spirits.eggs[0].ready,false);
  assert.deepEqual(e.state.spirits.discovered,[]);
  for(const action of ['instantHatch','hatch'])rejected(()=>e.action({action,eggId}),'EGG_NOT_STARTED');
  rejected(()=>e.action({action:'startHatch',eggId:'not-mine'}),'EGG_NOT_FOUND');
  rejected(()=>e.action({action:'startHatch',eggId,readyAt:1}),'SPIRIT_FIELDS');
  assert.equal(e.profile.coins,3000);assert.equal(e.events.length,0);
  const started=e.action({action:'startHatch',eggId}).egg;
  assert.equal(started.readyAt-started.startedAt,5000);assert.equal(started.remainingMs,5000);
  e.advance(4999);
  rejected(()=>e.action({action:'startHatch',eggId}),'EGG_IN_PROGRESS');
  rejected(()=>e.action({action:'hatch',eggId}),'EGG_NOT_READY');
  e.advance(1);
  const result=e.action({action:'hatch',eggId}),id=result.hatched.instanceId;
  assert.equal(result.hatched.location,'storage');assert.equal(result.firstDiscovery,true);
  assert.equal(result.hatched.temperament,'浮躁（速度+10%，防御-10%）');assert.equal(result.hatched.stars,1);
  assert.equal(result.hatched.stats.speed,12);assert.equal(result.hatched.stats.defense,13);
  rejected(()=>e.action({action:'hatch',eggId}),'EGG_NOT_FOUND');
  assert.deepEqual(e.state.spirits.discovered,['dropBaby']);
  assert.equal(e.events.length,1);
  e.action({action:'carry',instanceId:id});e.action({action:'follow',instanceId:id});
  assert.equal(e.profile.spiritInstance,id);assert.equal(e.profile.coins,3000);
  const fight=e.action({action:'startFight',instanceId:id,mode:'trial'}).fight;
  assert.deepEqual(fight.player.stats,result.hatched.stats);
  e.action({action:'abandonFight',fightId:fight.fightId});
  const other=e.action({action:'buyEgg',id:'dropBaby',incubation:'manual'}).egg;
  e.action({action:'startHatch',eggId:other.eggId});e.advance(5000);
  const second=e.action({action:'hatch',eggId:other.eggId}).hatched;
  assert.equal(second.stats.speed,11);assert.equal(second.stats.defense,14);
  assert.equal(second.temperament,undefined);assert.equal(second.stars,undefined);
});
test('a manually purchased egg cannot be double-charged or grant another species discovery',()=>{
  const e=setup();
  const first=e.store.chooseStarterEgg(e.account,'seedBaby','manual').egg;
  e.action({action:'startHatch',eggId:first.eggId});e.advance(5000);
  const old=e.action({action:'instantHatch',eggId:first.eggId}).hatched;
  assert.equal(e.profile.coins,3000);
  e.action({action:'release',instanceId:old.instanceId});
  assert.deepEqual(e.state.spirits.discovered,['seedBaby']);
  rejected(()=>e.action({action:'buyEgg',id:'seedBaby',incubation:'bad'}),'INVALID_INCUBATION');
  const {eggId}=e.action({action:'buyEgg',id:'seedBaby',incubation:'manual'}).egg;
  assert.equal(e.profile.coins,3000-R.eggPrice);
  e.action({action:'startHatch',eggId});
  const paid=e.action({action:'instantHatch',eggId});
  assert.equal(paid.firstDiscovery,false);assert.equal(paid.hatched.location,'storage');
  rejected(()=>e.action({action:'instantHatch',eggId}),'EGG_NOT_FOUND');
  assert.equal(e.profile.coins,3000-R.eggPrice-R.instantHatchPrice);
  assert.deepEqual(e.state.spirits.discovered,['seedBaby']);
});

test('trial expiry is anchored to the same instant as the persisted trial start',()=>{
  const e=setup({inventory:{spirits:[{id:'seedBaby',instanceId:'tick',location:'bag'}]}},1);
  const fight=e.action({action:'startFight',instanceId:'tick',mode:'trial'}).fight;
  const record=e.db.prepare('SELECT * FROM spirit_trial_starts WHERE fight_id=?').get(fight.fightId);
  assert.equal(fight.expiresAt-record.started_at,R.fightExpiryMs);
});

test('第一集二十一级仍可达到，并能继续培养至背包截图中的三十四级',t=>{
  const e=setup();t.after(()=>e.db.close());
  const {instanceId}=e.hatch('numbMonkey').hatched;
  const profile=e.profile;
  profile.inventory.spirits[0].xp=xpForLevel(21)-R.trainXp;
  e.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),e.account);
  e.action({action:'evolve',instanceId});
  assert.equal(e.profile.inventory.spirits[0].level,20);
  e.action({action:'train',instanceId});
  e.advance(R.trainMs);
  e.action({action:'finishTraining',instanceId});
  const result=e.profile,pet=result.inventory.spirits[0];
  assert.equal(pet.level,21);assert.equal(pet.experienceToNextLevel,840);
  assert.equal(pet.name,'酷酷猴');assert.equal(pet.id,'numbMonkey');
  assert.equal(e.state.catalog.levelThresholds.length,34);
  assert.equal(e.state.catalog.levelThresholds[20],8400);
  for(const level of [22,30,34]){
    const saved=e.profile,coins=saved.coins;
    saved.inventory.spirits[0].xp=xpForLevel(level)-R.trainXp;
    e.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(saved),e.account);
    e.action({action:'train',instanceId});e.advance(R.trainMs);
    const win=e.action({action:'finishTraining',instanceId});
    assert.deepEqual(win.training,{xp:20,levels:1});assert.equal(win.profile.coins,coins-R.trainPrice);
    const next=win.profile.inventory.spirits[0];
    assert.equal(next.level,level);assert.equal(next.name,'酷酷猴');
    assert.equal(next.hp,next.stats.maxHp);assert.equal(next.mp,next.stats.maxMp);
    assert.equal(next.experienceToNextLevel,level===34?0:level*40);
  }
  const full=e.profile;
  rejected(()=>e.action({action:'train',instanceId}),'SPIRIT_MAX_LEVEL');
  assert.deepEqual(e.profile,full);
});

test('E1 medicines stay in private stock, reject waste and replays, and spend one combat turn',t=>{
 const e=setup();t.after(()=>e.db.close());
 const born=e.hatch(),instanceId=born.hatched.instanceId;
 const stock=()=>Object.fromEntries(e.state.spirits.medicines.map(row=>[row.id,row.count]));
 assert.deepEqual(stock(),{lemon:1,berry:1});
 const use=()=>({action:'useMedicine',instanceId,medicineId:'lemon',expectedRevision:e.profile.revision});
 rejected(()=>e.action(use()),'MEDICINE_FULL');
 rejected(()=>e.action({...use(),medicineId:'__proto__'}),'MEDICINE_UNKNOWN');
 rejected(()=>e.action({...use(),medicineId:'leaf'}),'MEDICINE_EMPTY');
 rejected(()=>e.action({...use(),instanceId:'other'}),'SPIRIT_NOT_OWNED');
 rejected(()=>e.action({...use(),amount:992}),'SPIRIT_FIELDS');
 const fightId=e.action({action:'startFight',mode:'trial',instanceId}).spirits.fight.fightId;
 const turn={action:'fightTurn',fightId,expectedTurn:0,move:'medicine',medicineId:'berry'};
 rejected(()=>e.action(use()),'SPIRIT_BUSY');
 rejected(()=>e.action(turn),'MEDICINE_FULL');
 rejected(()=>e.action({...turn,move:'attack'}),'SPIRIT_FIELDS');
 assert.deepEqual(stock(),{lemon:1,berry:1});
 const attack=e.action({action:'fightTurn',fightId,expectedTurn:0,move:'attack'}).spirits.fight;
 const medTurn={...turn,expectedTurn:1};
 const result=e.action(medTurn),f=result.spirits.fight;
 assert.deepEqual(result.events.map(event=>event.kind),['heal','damage']);
 assert.equal(result.events[0].amount,Math.min(40,attack.player.stats.maxHp-attack.player.hp));
 assert.equal(f.enemy.hp,attack.enemy.hp);
 assert.equal(f.turn,2);
 assert.equal(f.player.hp,f.player.stats.maxHp-result.events[1].amount);
 assert.equal(e.profile.inventory.spirits[0].hp,f.player.hp);
 rejected(()=>e.action(medTurn),'FIGHT_TURN');
 assert.deepEqual(stock(),{lemon:1});
 e.action({action:'abandonFight',fightId});
 e.action({action:'store',instanceId});
 rejected(()=>e.action(use()),'SPIRIT_NOT_IN_BAG');
 e.action({action:'carry',instanceId});
 const coins=e.profile.coins,body=use();
 const used=e.action(body);
 assert.equal(used.medicineUsed.remaining,0);
 assert.equal(used.medicineUsed.hp,Math.min(20,f.player.stats.maxHp-f.player.hp));
 assert.equal(used.profile.coins,coins);
 rejected(()=>e.action(body),'SPIRIT_CHANGED');
 assert.deepEqual(stock(),{});
 const egg=e.action({action:'buyEgg',id:'seedBaby'}).egg;
 e.advance(R.hatchMs);e.action({action:'hatch',eggId:egg.eggId});
 assert.deepEqual(stock(),{});
});

test('first pick belongs to one carried instance, not the followed species or public profile',()=>{
  const e=setup({spirit:'dropBaby',spiritInstance:'water',inventory:{spirits:[
    {id:'dropBaby',instanceId:'water',location:'bag'},{id:'dropBaby',instanceId:'twin',location:'bag'},
    {id:'seedBaby',instanceId:'plant',location:'storage'}
  ]}});
  const choose=(instanceId,preferred=true,expectedRevision=e.profile.revision)=>({action:'prefer',instanceId,preferred,expectedRevision});
  assert.equal(e.state.spirits.preferred,null);
  const before=e.profile,req=choose('twin'),saved=e.action(req);
  assert.equal(saved.spirits.preferred,'twin');assert.equal(e.state.spirits.preferred,'twin');
  assert.deepEqual(e.profile,{...before,revision:before.revision+1});
  rejected(()=>e.action(req),'SPIRIT_CHANGED');
  rejected(()=>e.action(choose('water',false)),'SPIRIT_CHANGED');
  rejected(()=>e.action(choose('twin')),'SPIRIT_CHANGED');
  rejected(()=>e.action(choose('twin',1)),'SPIRIT_PREFERENCE');
  rejected(()=>e.action(choose('plant')),'SPIRIT_NOT_IN_BAG');
  rejected(()=>e.action(choose('not-mine')),'SPIRIT_NOT_OWNED');
  rejected(()=>e.action({...choose('water'),coins:0}),'SPIRIT_FIELDS');
  assert.equal(e.state.spirits.preferred,'twin');
  assert.equal(e.action(choose('water')).spirits.preferred,'water');
  assert.equal(e.action(choose('water',false)).spirits.preferred,null);
  for(const action of ['store','release']){
    e.action(choose('twin'));
    assert.equal(e.action({action,instanceId:'twin'}).spirits.preferred,null);
    if(action==='release')e.action({action:'restore',instanceId:'twin'});
    assert.equal(e.action({action:'carry',instanceId:'twin'}).spirits.preferred,null);
  }
  assert.equal(e.profile.coins,before.coins);assert.equal(e.profile.spiritInstance,'water');
  e.action({action:'train',instanceId:'twin'});
  rejected(()=>e.action(choose('twin')),'SPIRIT_BUSY');
  e.action({action:'startFight',instanceId:'water',mode:'trial'});
  rejected(()=>e.action(choose('water')),'SPIRIT_BUSY');
  e.db.close();
});

test('paid solo changes select the light attack for only one owned instance, lock an entire fight, and preserve old cards',()=>{
  for(const [id,name] of [['seedBaby','种子飞弹'],['dropBaby','水泡飞弹'],['numbMonkey','小火花'],['thunderMice','小闪电']]){
    const e=setup({inventory:{spirits:[{id,instanceId:'starter',mp:3,location:'bag'},{id,instanceId:'twin',location:'bag'}]}});
    const before=e.state,price=before.catalog.rules.changeSkillPrice;
    const req={action:'changeSkill',instanceId:'starter',skillId:'quick',expectedRevision:e.profile.revision};
    assert.equal(price,500);assert.deepEqual(before.spirits.quickSpirits,[]);
    const saved=e.action(req);
    assert.deepEqual(saved.profile,{...before.profile,coins:2500,revision:before.profile.revision+1});
    assert.deepEqual(saved.spirits.quickSpirits,['starter']);
    assert.equal(saved.changedSkill.skill.name,name);
    rejected(()=>e.action(req),'SPIRIT_CHANGED');
    const change=skillId=>({...req,skillId,expectedRevision:e.profile.revision});
    rejected(()=>e.action(change('quick')),'SPIRIT_SKILL_EQUIPPED');
    rejected(()=>e.action(change('heal')),'SPIRIT_SKILL');
    rejected(()=>e.action({...change('element'),price:1}),'SPIRIT_FIELDS');
    rejected(()=>e.action({...change('element'),instanceId:'outsider'}),'SPIRIT_NOT_OWNED');
    const fight=e.action({action:'startFight',instanceId:'starter',mode:'trial'}).fight;
    assert.equal(fight.player.skills[0].mp,3);assert.equal(fight.player.skills[0].name,name);
    assert.equal(fight.player.skills[0].power,30);assert.equal(fight.player.skills[1].mp,15);
    rejected(()=>e.action(change('element')),'SPIRIT_BUSY');
    const turn={action:'fightTurn',fightId:fight.fightId,expectedTurn:0,move:'element'};
    rejected(()=>e.action({...turn,power:999}),'SPIRIT_FIELDS');
    const hit=e.action(turn);
    assert.equal(hit.events[0].amount,Math.floor(fight.player.stats.attack*1.3-fight.enemy.stats.defense*.45));
    assert.equal(hit.spirits.fight.player.mp,0);
    rejected(()=>e.action({...turn,expectedTurn:1}),'SPIRIT_MP');
    assert.equal(e.state.spirits.fight.turn,1);assert.equal(e.profile.coins,2500);
    e.action({action:'abandonFight',fightId:fight.fightId});
    const twin=e.action({action:'startFight',instanceId:'twin',mode:'trial'}).fight;
    assert.equal(twin.player.skills[0].mp,12);
    e.action({action:'abandonFight',fightId:twin.fightId});
    e.action({action:'release',instanceId:'starter'});
    assert.deepEqual(e.state.spirits.quickSpirits,[]);
    e.action({action:'restore',instanceId:'starter'});
    rejected(()=>e.action(change('element')),'SPIRIT_NOT_IN_BAG');
    e.action({action:'carry',instanceId:'starter'});
    assert.deepEqual(e.state.spirits.quickSpirits,['starter']);
    assert.equal(e.action(change('element')).changedSkill.skill.mp,12);
    assert.deepEqual(e.state.spirits.quickSpirits,[]);
    assert.equal(e.profile.coins,2000);
    e.db.close();
  }
});
test('a short wallet cannot change a skill, and an active legacy fight without power keeps its original damage',()=>{
  const e=setup({coins:499}),row=e.hatch('seedBaby').hatched,instanceId=row.instanceId;
  rejected(()=>e.action({action:'changeSkill',instanceId,skillId:'quick',expectedRevision:e.profile.revision}),'INSUFFICIENT_FUNDS');
  assert.deepEqual(e.state.spirits.quickSpirits,[]);assert.equal(e.profile.coins,499);
  const f=e.action({action:'startFight',instanceId,mode:'trial'}).fight;
  const state=JSON.parse(e.db.prepare('SELECT data FROM spirit_state WHERE account=?').get(e.account).data);
  state.fight.player.skills=row.skills;
  e.db.prepare('UPDATE spirit_state SET data=? WHERE account=?').run(JSON.stringify(state),e.account);
  const turn=e.action({action:'fightTurn',fightId:f.fightId,expectedTurn:0,move:'element'});
  assert.equal(turn.events[0].amount,Math.floor(row.stats.attack*1.65-f.enemy.stats.defense*.45));
  assert.equal(turn.spirits.fight.player.mp,row.mp-12);e.db.close();
});

test('两页放生箱按个体免费接回，满员不丢最早的精灵',()=>{
  const spirits=Array.from({length:19},(_,i)=>({id:'numbMonkey',instanceId:'f'+i,location:'storage',xp:400+i,evolution:i%2}));
  const e=setup({inventory:{spirits}});
  for(const row of spirits.slice(0,18))e.action({action:'release',instanceId:row.instanceId});
  const before=e.state.spirits.released;
  assert.equal(before.length,18);
  rejected(()=>e.action({action:'release',instanceId:'f18'}),'RELEASE_BOX_FULL');
  assert.deepEqual(e.state.spirits.released,before);
  assert.equal(e.profile.inventory.spirits[0].instanceId,'f18');
  e.action({action:'restore',instanceId:'f11'});
  rejected(()=>e.action({action:'restore',instanceId:'f11'}),'SPIRIT_NOT_RELEASED');
  const restored=e.profile.inventory.spirits[1];
  assert.deepEqual([restored.instanceId,restored.xp,restored.name,restored.location,restored.releasedAt],['f11',411,'酷酷猴','storage',undefined]);
  e.action({action:'release',instanceId:'f18'});
  assert.deepEqual(e.state.spirits.released.map(x=>x.instanceId),spirits.filter((_,i)=>i!==11).map(x=>x.instanceId));
  assert.equal(e.profile.coins,3000);e.db.close();
});

test('进化预测含初始水系性格，确认后属性与预览完全相同，旧版本不能扣款',()=>{
  const water={id:'dropBaby',instanceId:'starter',xp:400,hp:1,mp:0,location:'bag',trait:'water-starter-e1'};
  const e=setup({inventory:{spirits:[water,{...water,instanceId:'low',xp:399},{...water,instanceId:'done',evolution:1}]}});
  const state=e.state,preview=state.spirits.evolutions;
  assert.equal(preview.length,1);assert.equal(preview[0].instanceId,'starter');
  assert.deepEqual(preview[0].stats,{maxHp:201,maxMp:124,attack:31,defense:23,speed:17});
  assert.equal(e.profile.inventory.spirits[0].evolutions,undefined);
  const cmd={action:'evolve',instanceId:'starter',expectedRevision:state.profile.revision};
  e.action({action:'rest',instanceId:'starter'});
  for(const expectedRevision of [cmd.expectedRevision,null,'1',-1])rejected(()=>e.action({...cmd,expectedRevision}),'SPIRIT_CHANGED');
  rejected(()=>e.action({...cmd,expectedRevision:e.profile.revision,stats:preview[0].stats}),'SPIRIT_FIELDS');
  assert.equal(e.profile.coins,2995);assert.equal(e.profile.inventory.spirits[0].evolution,0);
  const ack=e.action({...cmd,expectedRevision:e.profile.revision});
  assert.equal(ack.spirits.evolutions.length,0);assert.equal(ack.profile.coins,2895);
  const actual=ack.profile.inventory.spirits[0];
  assert.deepEqual(actual.stats,preview[0].stats);assert.equal(actual.hp,201);assert.equal(actual.mp,124);
  e.db.close();
});

test('旧等级上限后积累的经验不截断，接回和重新读取不重置进度',()=>{
  const row={id:'dropBaby',instanceId:'old',xp:xpForLevel(30)+165,hp:52,mp:40,location:'bag',level:21};
  const e=setup({inventory:{spirits:[row]}});
  const next=e.state.profile.inventory.spirits[0];
  assert.deepEqual([next.level,next.xp,next.experienceToNextLevel,next.hp,next.mp],[30,17565,1035,52,40]);
  const revision=e.profile.revision;e.state;assert.equal(e.profile.revision,revision);
  e.action({action:'release',instanceId:'old'});
  const saved=JSON.parse(e.db.prepare('SELECT data FROM spirit_state').get().data);
  Object.assign(saved.released[0],{level:21,experienceToNextLevel:0});
  e.db.prepare('UPDATE spirit_state SET data=?').run(JSON.stringify(saved));
  const restored=e.action({action:'restore',instanceId:'old'}).profile.inventory.spirits[0];
  assert.deepEqual(restored,{...next,location:'storage'});e.db.close();
});

test('unstarted eggs stack beyond nine; each timer and collection still uses a separate nest',()=>{
  const e=setup({coins:10000});
  try{
    const eggs=[e.store.chooseStarterEgg(e.account,'dropBaby','manual').egg];
    for(let i=0;i<10;i++)eggs.push(e.action({action:'buyEgg',id:'dropBaby',incubation:'manual'}).egg);
    assert.equal(new Set(eggs.map(row=>row.eggId)).size,11);
    const start=i=>e.action({action:'startHatch',eggId:eggs[i].eggId});
    for(let i=0;i<9;i++)start(i);
    rejected(()=>start(8),'EGG_IN_PROGRESS');
    rejected(()=>start(9),'INCUBATOR_FULL');
    e.advance(R.hatchMs);rejected(()=>start(9),'INCUBATOR_FULL');
    assert.equal(e.state.spirits.eggs[9].startedAt,null);
    const first=e.action({action:'hatch',eggId:eggs[0].eggId});
    assert.equal(first.firstDiscovery,true);assert.equal(first.hatched.location,'storage');
    start(9);rejected(()=>start(10),'INCUBATOR_FULL');
    assert.equal(e.state.spirits.eggs[8].remainingMs,R.hatchMs);
    assert.equal(e.profile.coins,10000-10*R.eggPrice);
  }finally{e.db.close();}
});
test('stock reserves eventual warehouse space against both purchases and restoration',()=>{
  const e=setup({coins:20000});
  try{
    const egg=e.store.chooseStarterEgg(e.account,'seedBaby').egg;e.advance(R.hatchMs);
    const {instanceId}=e.action({action:'hatch',eggId:egg.eggId}).hatched;
    e.action({action:'release',instanceId});
    const buy=()=>e.action({action:'buyEgg',id:'seedBaby',incubation:'manual'});
    for(let i=0;i<R.maxOwned;i++)buy();
    rejected(buy,'SPIRIT_CAPACITY');rejected(()=>e.action({action:'restore',instanceId}),'SPIRIT_CAPACITY');
    assert.equal(e.profile.coins,20000-R.maxOwned*R.eggPrice);
    assert.equal(e.state.spirits.released[0].instanceId,instanceId);
    const {eggId}=e.state.spirits.eggs[0];e.action({action:'startHatch',eggId});e.advance(R.hatchMs);
    e.action({action:'hatch',eggId});assert.equal(e.profile.inventory.spirits.length,1);
    assert.equal(e.state.spirits.eggs.length,R.maxOwned-1);
  }finally{e.db.close();}
});

test('逐只预览真实升级曲线，不替换性格、进化或满级经验，不改存档',()=>{
  const e=setup({inventory:{spirits:[
    {id:'dropBaby',instanceId:'first',xp:429,evolution:0,trait:'water-starter-e1',location:'storage'},
    {id:'dropBaby',instanceId:'second',xp:429,evolution:1,location:'bag'},
    {id:'dropBaby',instanceId:'full',xp:25555,evolution:1,location:'bag'}
  ]}});
  const {spirits}=e.state,before=e.profile;
  assert.deepEqual(spirits.growth.map(row=>row.instanceId),['first','second','full']);
  const [a,b,c]=spirits.growth;
  assert.deepEqual(a.steps.map(row=>[row.level,row.needed]),[[6,171],[10,1371],[34,22011]]);
  assert.deepEqual(a.steps[0].stats,{attack:29,defense:22,speed:18,maxHp:180,maxMp:110});
  assert.deepEqual(b.steps[0].stats,{attack:34,defense:28,speed:16,maxHp:216,maxMp:132});
  assert.equal(c.level,34);assert.equal(c.xp,25555);assert.deepEqual(c.steps,[]);
  assert.equal('growth' in before.inventory.spirits[0],false);
  assert.deepEqual(e.state.spirits.growth,spirits.growth);assert.deepEqual(e.profile,before);
});

test('换装只切换本只已进化精灵：不扣费不回血，旧版本、重复、未进化与占用拒绝',()=>{
  const e=setup({inventory:{spirits:[
    {id:'seedBaby',instanceId:'one',evolution:1,xp:480,location:'bag',hp:20,mp:19},
    {id:'seedBaby',instanceId:'other',evolution:0,xp:480,location:'bag'}
  ]},spirit:'seedBaby',spiritInstance:'one'});
  const before=e.state.profile,revision=before.revision;
  const cmd={action:'changeLook',instanceId:'one',appearance:2,expectedRevision:revision};
  for(const appearance of [3,0,'2',null])rejected(()=>e.action({...cmd,appearance}),'SPIRIT_APPEARANCE');
  rejected(()=>e.action({...cmd,instanceId:'other'}),'SPIRIT_EVOLUTION_REQUIRED');
  rejected(()=>e.action({...cmd,expectedRevision:undefined}),'SPIRIT_CHANGED');
  assert.deepEqual(e.profile,before);
  const after=e.action(cmd).profile;
  assert.deepEqual(after,{...before,revision:revision+1,inventory:{...before.inventory,spirits:[{...before.inventory.spirits[0],appearance:2},before.inventory.spirits[1]]}});
  rejected(()=>e.action(cmd),'SPIRIT_CHANGED');
  rejected(()=>e.action({...cmd,expectedRevision:after.revision}),'SPIRIT_CHANGED');
  assert.deepEqual(e.action({...cmd,expectedRevision:after.revision,appearance:1}).profile,{...before,revision:revision+2});
  e.action({action:'train',instanceId:'one'});
  rejected(()=>e.action({...cmd,expectedRevision:e.profile.revision}),'SPIRIT_BUSY');
  e.advance(R.trainMs);e.action({action:'finishTraining',instanceId:'one'});
  e.action({action:'store',instanceId:'one'});e.action({...cmd,expectedRevision:e.profile.revision});
  e.action({action:'release',instanceId:'one'});
  assert.equal(e.state.spirits.released[0].appearance,2);
  assert.equal(e.action({action:'restore',instanceId:'one'}).spirits.owned.find(r=>r.instanceId==='one').appearance,2);
});

// Inject only server RNG, not the reward. Every test still enters and
// finishes combat through the usual actions.
function mirrorPlayer(t,{roll=0,count=1,level=1}={}){
  const actor={scene:'mirrorWetland',server:1};
  const rolls=[];
  const e=setup({...actor,inventory:{spirits:Array.from({length:count},(_,i)=>({
    id:'numbMonkey',instanceId:'player-'+i,level,location:i?'storage':'bag'}))}},0,
    {getLiveActor:()=>actor,random:(low,high)=>{if(high!==100)return low;rolls.push([low,high]);return Array.isArray(roll)?roll.shift():roll;}});
  t.after(()=>e.db.close());
  const start=(point='100001')=>e.action({action:'startFight',point,instanceId:'player-0',mode:'mirror'}).fight;
  const hit=f=>e.action({action:'fightTurn',expectedTurn:f.turn,fightId:f.fightId,move:f.player.mp<12?'attack':'element'}).spirits;
  function win(f=start()){
    for(let i=0;i<24&&f.status==='active';i++)f=hit(f).fight;
    assert.equal(f.status,'won');return f.reward;
  }
  const collect=(point='100001',args={})=>e.action({action:'collectMirrorEgg',point,...args});
  return {e,start,hit,win,actor,rolls,collect};
}

test('镜像首胜 · 对手等级、蛋/药品/未掉落分界和收据重放',t=>{
  for(const [level,roll,kind] of [[1,0,'egg'],[1,10,'egg'],[1,11,'medicine'],[1,40,'medicine'],
    [1,41,null],[1,99,null],[2,11,'egg'],[34,43,'egg'],[34,44,'medicine'],[34,74,null]]){
    const {e,start,hit,win,rolls,collect}=mirrorPlayer(t,{level,roll});
    const f=start();assert.equal(f.mirror.bonus.eggChance,10+level);
    assert.deepEqual(rolls,[]);
    const reward=win(f),s=e.state.spirits;
    assert.equal(reward.xp,12);assert.deepEqual(rolls,[[0,100]]);
    assert.equal(reward.drop?.kind??null,kind);
    assert.deepEqual(s.mirror.entries[0].drop,reward.drop);
    assert.equal(s.eggs.length,Number(kind==='egg'));
    assert.equal(s.medicines.find(m=>m.id==='leaf')?.count??0,Number(kind==='medicine'));
    if(kind==='egg'){
      assert.equal(s.eggs[0].id,f.enemy.id);assert.equal(reward.drop.eggId,s.eggs[0].eggId);
      assert.equal(collect().replayed,true);
    }else{
      if(!kind)assert.equal(reward.drop,null);
      rejected(()=>collect(),'MIRROR_EGG');
    }
    rejected(()=>hit(f),'FIGHT_FINISHED');rejected(()=>start(),'MIRROR_CLEARED');
    assert.deepEqual(rolls,[[0,100]]);assert.deepEqual(e.state.spirits,s);
  }
});

test('镜像蛋和同种普通蛋独立计时，九槽已满仍可留在托盘，孵化后不补发',t=>{
  const {e,win,collect}=mirrorPlayer(t);
  const ordinary=Array.from({length:R.incubatorSlots},()=>e.action({action:'buyEgg',id:'seedBaby'}).egg);
  const {drop}=win();
  assert.equal(drop.id,'seedBaby');
  const eggId=drop.eggId;
  const start=()=>e.action({action:'startHatch',eggId});
  assert.equal(e.state.spirits.eggs.find(row=>row.eggId===eggId).startedAt,null);
  rejected(start,'INCUBATOR_FULL');
  e.advance(R.hatchMs);e.action({action:'hatch',eggId:ordinary[0].eggId});
  const {egg}=start();assert.equal(egg.readyAt-egg.startedAt,1800000);
  rejected(()=>e.action({action:'startHatch',eggId,hatchMs:1}),'SPIRIT_FIELDS');
  rejected(start,'EGG_IN_PROGRESS');e.advance(1799999);
  const take=()=>e.action({action:'hatch',eggId});
  rejected(take,'EGG_NOT_READY');
  e.advance(1);const r=take();assert.equal(r.hatched.id,'seedBaby');assert.equal(r.hatched.location,'storage');
  const before=e.state;
  assert.equal(collect().replayed,true);assert.deepEqual(e.state,before);
});

test('镜像满仓先留蛋 · 站台、房间、事务回滚、腾位补领与同点并发重试',t=>{
  const {e,win,actor,collect}=mirrorPlayer(t,{count:R.maxOwned});
  const {drop}=win();assert.equal(drop.pending,true);assert.equal(drop.eggId,undefined);
  assert.equal(e.state.spirits.eggs.length,0);
  rejected(()=>collect(),'SPIRIT_CAPACITY');
  rejected(()=>collect('100002'),'MIRROR_EGG');
  rejected(()=>collect('100007'),'MIRROR_EGG');
  rejected(()=>collect('100001',{id:'luckyCat'}),'SPIRIT_FIELDS');
  actor.server=2;rejected(()=>collect(),'MIRROR_ROOM');
  actor.server=1;actor.scene='mirrorBeach';rejected(()=>collect(),'MIRROR_ROOM');
  actor.scene='mirrorWetland';actor.spiritInteraction=true;rejected(()=>collect(),'SPIRIT_BUSY');
  delete actor.spiritInteraction;
  e.action({action:'release',instanceId:'player-1'});
  const before=e.state;
  e.db.exec("CREATE TRIGGER full BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'rollback'); END");
  assert.throws(()=>collect(),/rollback/);e.db.exec('DROP TRIGGER full');
  assert.deepEqual(e.state,before);
  const r=collect(),again=collect();
  assert.equal(r.replayed,false);assert.equal(again.replayed,true);
  assert.equal(again.profile.revision,r.profile.revision);
  assert.equal(again.spirits.eggs.length,1);assert.equal(again.drop.eggId,r.spirits.eggs[0].eggId);
  assert.equal(again.spirits.mirror.entries[0].drop.pending,undefined);
  assert.deepEqual(again.spirits.fight.reward.drop,r.drop);
  assert.equal(r.spirits.owned[0].xp,12);assert.equal(r.profile.coins,3000);
  rejected(()=>e.action({action:'restore',instanceId:'player-1'}),'SPIRIT_CAPACITY');
});

test('镜像旧开局、逃跑和失效的挑战没有掉落机会，新首胜能取得对手同种老精灵蛋',t=>{
  const {e,start,win,rolls}=mirrorPlayer(t);
  const f=start();
  e.action({action:'abandonFight',fightId:f.fightId});
  start();e.advance(R.fightExpiryMs+1);assert.notEqual(e.state.spirits.fight.status,'active');
  start();
  e.db.prepare("UPDATE spirit_state SET data=json_remove(data,'$.fight.mirror.bonus')").run();
  assert.equal(win(e.state.spirits.fight).drop,undefined);
  assert.deepEqual(rolls,[]);e.action({action:'rest',instanceId:'player-0'});
  assert.equal(win(start('100006')).drop.id,'teddyBear');assert.equal(e.state.spirits.eggs[0].id,'teddyBear');
  assert.deepEqual(rolls,[[0,100]]);
});

test('镜像寻蛋 · 首胜道具和经验原样保留，寻蛋未得可换将，获得同种蛋后停止',t=>{
  const {e,start,hit,win,rolls,collect}=mirrorPlayer(t,{roll:[22,11,0]});
  const open=(args={})=>e.action({action:'startFight',mode:'mirror',instanceId:'player-0',point:'100001',hunt:true,...args}).fight;
  rejected(open,'MIRROR_HUNT');
  const first=win(start());assert.equal(first.drop.id,'leaf');
  const {owned,medicines,mirror}=e.state.spirits;
  assert.equal(mirror.entries[0].canHunt,true);
  for(const args of [{hunt:false},{hunt:'true'},{hunt:1},{bonus:{}},{mode:'trial'},{eggChance:99}]){
    rejected(()=>open(args),'SPIRIT_FIELDS');
  }
  rejected(()=>open({point:'100002'}),'MIRROR_HUNT');
  const f=open();assert.equal(f.mirror.bonus.medicineChance,0);
  assert.equal(f.mirror.sportsWeek,undefined);
  assert.equal(f.mirror.xp,0);assert.equal(f.mirror.hunt,true);
  rejected(open,'SPIRIT_BUSY');e.action({action:'abandonFight',fightId:f.fightId});
  assert.equal(e.state.spirits.mirror.entries[0].hunt,undefined);
  const second=win(open());assert.equal(second.wins,1);assert.equal(second.drop,null);
  assert.equal(second.xp,0);assert.equal(second.bottle,false);assert.equal(second.sports,undefined);
  assert.equal(e.state.spirits.mirror.entries[0].canHunt,true);
  assert.deepEqual(e.state.spirits.medicines,medicines);
  const water=e.action({action:'buyEgg',id:'dropBaby'}).egg;
  e.advance(R.hatchMs);
  const other=e.action({action:'hatch',eggId:water.eggId}).hatched;
  const last=open({instanceId:other.instanceId});
  const got=win(last);assert.equal(got.wins,2);assert.equal(got.drop.id,'seedBaby');
  const s=e.state.spirits,g=s.mirror.entries[0];
  assert.equal(g.canHunt,false);assert.deepEqual(g.drop,first.drop);
  assert.equal(g.hunt.drop.eggId,s.eggs[0].eggId);assert.equal(g.hunt.wins,2);
  assert.equal(s.owned[0].xp,owned[0].xp);assert.equal(s.owned[1].xp,0);
  assert.deepEqual(s.medicines,medicines);assert.equal(s.mirror.won,1);
  assert.equal(s.mirror.earnedXp,12);assert.equal(s.mirror.remainingXp,80);
  rejected(()=>hit(last),'FIGHT_FINISHED');
  rejected(open,'MIRROR_HUNT');rejected(()=>start(),'MIRROR_CLEARED');
  assert.equal(collect().replayed,true);assert.equal(rolls.length,3);
  e.action({action:'startHatch',eggId:got.drop.eggId});
  e.advance(1800000);e.action({action:'hatch',eggId:got.drop.eggId});
  assert.equal(collect().replayed,true);rejected(open,'MIRROR_HUNT');
  assert.equal(e.state.spirits.eggs.length,0);
});

test('镜像寻蛋 · 已有首胜蛋不可再取，满仓寻到的蛋也只能在原地图领一次',t=>{
  for(const missed of [false,true]){
    const {e,win,collect}=mirrorPlayer(t,{count:R.maxOwned,roll:missed?[99,0]:[0]});
    const hunt=()=>e.action({action:'startFight',point:'100001',instanceId:'player-0',mode:'mirror',hunt:true}).fight;
    win();if(missed)win(hunt());
    rejected(hunt,'MIRROR_HUNT');rejected(()=>collect(),'SPIRIT_CAPACITY');
    e.action({action:'release',instanceId:'player-2'});
    const receipt=collect();assert.equal(receipt.replayed,false);assert.equal(receipt.drop.id,'seedBaby');
    assert.equal(collect().replayed,true);
    const s=e.state.spirits,g=s.mirror.entries[0],drop=missed?g.hunt.drop:g.drop;
    assert.equal(drop.eggId,s.eggs[0].eggId);assert.equal(drop.pending,undefined);
    assert.equal(g.canHunt,false);assert.equal(s.owned.length+s.eggs.length,R.maxOwned);
  }
});

test('镜像首胜双倍 · 北京时间两端开战，活动开始或结束均保留开战时的经验，其他光点按新时段预告',t=>{
 const hour=3600000;
 for(const [moment,rate,next] of [[5*hour-1,1,2],[5*hour,2,2],[9*hour-1,2,1],[9*hour,1,1]]){
  const {e,start,win,rolls}=mirrorPlayer(t,{roll:50});e.advance(moment-100000);
  const board=()=>e.state.spirits.mirror;
  const first=board();assert.equal(first.double,rate===2);assert.equal(first.remainingXp,92*rate);
  assert.equal(first.refreshAt,moment<5*hour?5*hour:moment<9*hour?9*hour:29*hour);
  for(const patch of [{xp:900},{xpRate:2},{double:true},{refreshAt:moment}]){
   rejected(()=>e.action({action:'startFight',mode:'mirror',instanceId:'player-0',point:'100001',...patch}),'SPIRIT_FIELDS');
  }
  const f=start();assert.equal(f.mirror.xpRate,rate);assert.equal(f.mirror.xp,12*rate);
  e.advance(1);
  assert.equal(board().double,next===2);assert.equal(board().remainingXp,12*rate+80*next);
  assert.equal(board().entries[0].xpRate,rate);assert.equal(board().entries[1].xpRate,next);
  const r=win(f);assert.equal(r.xp,12*rate);assert.equal(r.xpRate,rate);
  assert.equal(board().remainingXp,80*next);assert.equal(board().earnedXp,12*rate);
  assert.equal(board().entries[0].xp,0);assert.equal(board().entries[0].xpRate,rate);
  assert.equal(e.profile.coins,3000);assert.equal(e.state.spirits.event.remaining,20);
  assert.deepEqual(rolls,[[0,100]]);
  e.advance(24*hour);assert.equal(board().earnedXp,12*rate);
 }
});

test('镜像经验 · 加成开放前的两种存档仍按原开局，伪造倍率、丢失经验或修改时刻不会多领',t=>{
 for(const mode of ['noQuote','base','amount','rate','start','missing']){
  const {e,start,win,rolls}=mirrorPlayer(t,{roll:80});
  e.advance(5*3600000);
  const f=start('100003');assert.equal(f.mirror.xp,32);
  const m=f.mirror;
  if(mode==='noQuote'||mode==='base')delete m.xpEndsAt;
  if(mode==='noQuote'){delete m.xp;delete m.xpRate;delete m.bonus;}
  if(mode==='base'){m.xp=16;delete m.xpRate;}
  if(mode==='amount')m.xp=16;
  if(mode==='rate'){m.xpRate=1;m.xp=16;}
  if(mode==='start')f.startedAt=5*3600000-10;
  if(mode==='missing')delete m.xp;
  e.db.prepare("UPDATE spirit_state SET data=json_set(data,'$.fight',json(?))").run(JSON.stringify(f));
  if(mode==='noQuote'||mode==='base'){
   const original=mode==='base'?16:12;
   assert.equal(e.state.spirits.mirror.entries[2].xp,original);
   const r=win(f);assert.equal(r.xp,original);assert.equal(r.xpRate,undefined);
   assert.equal(e.state.spirits.mirror.earnedXp,original);
  }else{
   rejected(()=>win(f),'MIRROR_REWARD');assert.deepEqual(rolls,[]);
   assert.equal(e.state.spirits.mirror.won,0);assert.equal(e.state.spirits.owned[0].xp,0);
  }
 }
});

test('双倍时段 · 寻蛋胜利不再记首胜或翻倍，原有星章和已得经验不变',t=>{
 const {e,start,win,rolls}=mirrorPlayer(t,{roll:[85,0]});e.advance(6*3600000);
 assert.equal(win(start()).xp,24);
 e.action({action:'rest',instanceId:'player-0'});
 const next=e.action({action:'startFight',point:'100001',instanceId:'player-0',mode:'mirror',hunt:true}).fight;
 assert.equal(next.mirror.xp,0);assert.equal(next.mirror.xpRate,undefined);
 const r=win(next);assert.equal(r.xp,0);assert.equal(r.xpRate,undefined);assert.equal(r.drop.kind,'egg');
 assert.equal(e.state.spirits.mirror.earnedXp,24);assert.equal(e.state.spirits.owned[0].xp,24);
 assert.equal(e.state.spirits.mirror.won,1);assert.equal(e.state.spirits.mirror.entries[0].xpRate,2);
 assert.deepEqual(rolls,[[0,100],[0,100]]);
});
