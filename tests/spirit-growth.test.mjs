import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createSpiritStore} from '../server/spirit-store.mjs';
import {SPIRIT_RULES as R,xpForLevel} from '../server/spirit-catalog.mjs';
function setup(initial={}){
  const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON;CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL);CREATE TABLE claims(account TEXT,claim TEXT,claimed_at INTEGER,PRIMARY KEY(account,claim));');
  let time=100000,serial=0;const events=[];
  const profile={account:'1000001',revision:0,server:1,scene:'spiritRoom',coins:3000,inventory:{spirits:[]},spirit:null,...initial};
  db.prepare('INSERT INTO users VALUES(?,?)').run(profile.account,JSON.stringify(profile));
  const one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a),requireProfile=account=>{const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw Error('not owned');return JSON.parse(row.profile);};
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
  const persist=p=>{p.revision=requireProfile(p.account).revision+1;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);};
  const store=createSpiritStore({db,one,run,transaction,requireProfile,persist,now:()=>time,uuid:()=>`instance-${++serial}`,random:()=>0,missionHooks:{spiritAction:(p,event)=>events.push({...event,owned:p.inventory.spirits.some(row=>row.instanceId===event.instanceId)}),spiritTrial:(p,event)=>events.push({...event,action:'trial',owned:p.inventory.spirits.some(row=>row.instanceId===event.instanceId)})}});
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
