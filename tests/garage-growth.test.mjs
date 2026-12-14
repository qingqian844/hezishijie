import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createGarageStore} from '../server/garage-store.mjs';
import {GARAGE_RULES as R,garageXpForLevel} from '../server/garage-catalog.mjs';
function setup({coins=3000,state=null}={}){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON;CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL);CREATE TABLE claims(account TEXT,claim TEXT,claimed_at INTEGER,PRIMARY KEY(account,claim));');
 let time=100000,serial=0;const events=[],p={account:'1000001',revision:0,coins,inventory:{transports:[['f6','交通工具',0,'Infinity']]},outfit:{hat:'f6'}};
 db.prepare('INSERT INTO users VALUES(?,?)').run(p.account,JSON.stringify(p));
 const one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a),requireProfile=account=>{const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw Error('no account');return JSON.parse(row.profile);};
 const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const value=fn();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}};
 const persist=p=>{if(!Number.isSafeInteger(p.coins)||p.coins<0)throw Error('invalid coins');p.revision=requireProfile(p.account).revision+1;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);};
 const dependencies={db,one,run,transaction,requireProfile,persist,now:()=>time,uuid:()=>`car-${++serial}`,random:(min)=>min,missionHooks:{specialAction:(_p,e)=>events.push(e)}};
 const store=createGarageStore(dependencies);if(state)run('INSERT INTO garage_state VALUES(?,?,?)',p.account,JSON.stringify(state),time);
 return{db,store,events,dependencies,account:p.account,advance(ms){time+=ms;},get profile(){return requireProfile(p.account);},get state(){return store.getGarage(p.account);},action(body){return store.garageAction(p.account,body);},starter(){return store.garageAction(p.account,{action:'claimStarter'});},train(){const g=store.getGarage(p.account).garage;return store.garageAction(p.account,{action:'train',instanceId:g.cars[0].instanceId,mode:'basic'});}};
}
const rejected=(fn,code)=>assert.throws(fn,error=>error.code===code);
test('original gift is real and atomic once; transport ownership/selection and wallet remain intact',()=>{
 const e=setup(),before=e.profile,result=e.starter();assert.equal(result.garage.cars.length,1);assert.equal(result.garage.cars[0].id,'appleCar');assert.equal(result.garage.toolboxes,1);assert.equal(result.garage.wrenches,30);assert.equal(result.garage.energy,5000);assert.equal(result.garage.eggCrystals,0);assert.equal(result.garage.canClaimStarter,false);
 assert.equal(result.profile.coins,before.coins);assert.deepEqual(result.profile.inventory,before.inventory);assert.deepEqual(result.profile.outfit,before.outfit);
 const unchanged=JSON.stringify(e.state);rejected(()=>e.starter(),'GARAGE_STARTER_CLAIMED');assert.equal(JSON.stringify(e.state),unchanged);
});
test('training time survives factory recreation, an early claim gives no XP, and completion gives +20 once',()=>{
 const e=setup();e.starter();const task=e.train().training;assert.equal(task.readyAt-task.startedAt,60000);assert.equal(e.state.garage.wrenches,15);assert.equal(e.state.garage.cars[0].xp,0);
 rejected(()=>e.action({action:'finishTraining',trainingId:task.trainingId}),'GARAGE_TRAINING_NOT_READY');e.advance(59999);
 const reopened=createGarageStore(e.dependencies);rejected(()=>reopened.garageAction(e.account,{action:'finishTraining',trainingId:task.trainingId}),'GARAGE_TRAINING_NOT_READY');e.advance(1);
 const done=reopened.garageAction(e.account,{action:'finishTraining',trainingId:task.trainingId});assert.equal(done.training.xp,20);assert.equal(done.garage.cars[0].xp,20);assert.equal(done.garage.training,null);assert.equal(done.garage.tutorial.trained,true);rejected(()=>e.action({action:'finishTraining',trainingId:task.trainingId}),'GARAGE_TRAINING_NOT_FOUND');
});
test('locked modes and unknown/unowned cars cannot consume resources, and overlapping training/racing is rejected',()=>{
 const e=setup();e.starter();const id=e.state.garage.cars[0].instanceId,baseline=JSON.stringify(e.state);
 rejected(()=>e.action({action:'train',instanceId:id,mode:'corner'}),'GARAGE_LEVEL_REQUIRED');rejected(()=>e.action({action:'train',instanceId:'foreign',mode:'basic'}),'GARAGE_CAR_NOT_OWNED');rejected(()=>e.action({action:'train',instanceId:id,mode:'fake'}),'GARAGE_TRAINING_MODE');assert.equal(JSON.stringify(e.state),baseline);
 e.train();rejected(()=>e.train(),'GARAGE_TRAINING_ACTIVE');rejected(()=>e.action({action:'startRace',instanceId:id,mode:'solo'}),'GARAGE_TRAINING_ACTIVE');
});
test('quick completion requires actual bought egg crystal and stale completion never deducts or rewards twice',()=>{
 const e=setup();e.starter();const task=e.train().training;rejected(()=>e.action({action:'quickFinish',trainingId:task.trainingId}),'GARAGE_CRYSTALS_REQUIRED');assert.equal(e.state.garage.training.trainingId,task.trainingId);assert.equal(e.profile.coins,3000);
 e.action({action:'buySupply',kind:'eggCrystals',quantity:1});assert.equal(e.profile.coins,3000-R.crystalPrice);const done=e.action({action:'quickFinish',trainingId:task.trainingId});assert.equal(done.garage.eggCrystals,0);assert.equal(done.garage.cars[0].xp,20);assert.equal(done.training.crystalsUsed,1);
 rejected(()=>e.action({action:'quickFinish',trainingId:task.trainingId}),'GARAGE_TRAINING_NOT_FOUND');assert.equal(e.profile.coins,3000-R.crystalPrice);
});
test('already mature quick completion spends no crystal',()=>{
 const e=setup();e.starter();const task=e.train().training;e.advance(60000);const done=e.action({action:'quickFinish',trainingId:task.trainingId});assert.equal(done.garage.eggCrystals,0);assert.equal(done.training.crystalsUsed,0);assert.equal(done.garage.cars[0].xp,20);
});
test('supplies use authenticated wallet, reject forged/prototype fields and roll back resource cap failures',()=>{
 const e=setup();const before=JSON.stringify(e.state);
 for(const body of [{action:'buySupply',kind:'wrenches',quantity:-1},{action:'buySupply',kind:'eggCrystals',quantity:1,coins:100000},{action:'buySupply',kind:'constructor',quantity:1},{action:'claimStarter',account:'1000002'}])assert.throws(()=>e.action(body));assert.equal(JSON.stringify(e.state),before);
 e.starter();const raw=JSON.parse(e.db.prepare('SELECT data FROM garage_state WHERE account=?').get(e.account).data);raw.energy=R.maxResource;e.db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(raw),e.account);
 rejected(()=>e.action({action:'buySupply',kind:'energy',quantity:1}),'GARAGE_RESOURCE_LIMIT');assert.equal(e.profile.coins,3000);
});
test('insufficient wallet rejects a quick crystal purchase without granting it or altering training',()=>{
 const e=setup({coins:0});e.starter();const task=e.train().training;rejected(()=>e.action({action:'buySupply',kind:'eggCrystals',quantity:1}),'INSUFFICIENT_FUNDS');assert.equal(e.state.garage.eggCrystals,0);assert.equal(e.state.garage.training.trainingId,task.trainingId);
});
test('actual toolbox installs once and produces time-gated energy without client-supplied XP',()=>{
 const e=setup();e.starter();e.action({action:'installToolbox'});assert.equal(e.state.garage.toolboxes,0);rejected(()=>e.action({action:'installToolbox'}),'GARAGE_EQUIPMENT_EXISTS');rejected(()=>e.action({action:'collectEnergy'}),'GARAGE_EQUIPMENT_NOT_READY');e.advance(R.equipmentMs);
 const done=e.action({action:'collectEnergy'});assert.equal(done.garage.energy,5000+R.equipmentEnergy);assert.equal(done.production.garageXp,R.equipmentGarageXp);rejected(()=>e.action({action:'collectEnergy'}),'GARAGE_EQUIPMENT_NOT_READY');
});
test('race progress and placement are server-derived; no early or client-forged victory may reward',()=>{
 const e=setup();e.starter();const id=e.state.garage.cars[0].instanceId,race=e.action({action:'startRace',instanceId:id,mode:'solo'}).race;
 assert.equal(e.state.garage.energy,5000-R.raceEnergy);assert.equal(e.state.garage.race.racers[0].progress,0);rejected(()=>e.action({action:'finishRace',raceId:race.raceId}),'GARAGE_RACE_NOT_READY');
 assert.throws(()=>e.action({action:'finishRace',raceId:race.raceId,won:true,place:1,coins:999}));assert.equal(e.profile.coins,3000);assert.equal(e.events.length,0);
 e.advance(14000);assert.ok(e.state.garage.race.racers[0].progress>0);assert.ok(e.state.garage.race.racers[0].progress<1);e.advance(race.readyAt-e.state.serverTime);
 const done=e.action({action:'finishRace',raceId:race.raceId});assert.equal(done.race.place,1);assert.equal(done.profile.coins,3015);assert.equal(done.garage.cars[0].xp,20);assert.equal(e.events[0].action,'carRally');rejected(()=>e.action({action:'finishRace',raceId:race.raceId}),'GARAGE_RACE_FINISHED');assert.equal(e.events.length,1);
});
test('abandoned and expired races have no reward, and a foreign/stale race id cannot affect replacement',()=>{
 const e=setup();e.starter();const id=e.state.garage.cars[0].instanceId,first=e.action({action:'startRace',instanceId:id,mode:'solo'}).race;e.action({action:'abandonRace',raceId:first.raceId});rejected(()=>e.action({action:'finishRace',raceId:first.raceId}),'GARAGE_RACE_FINISHED');
 const next=e.action({action:'startRace',instanceId:id,mode:'solo'}).race;rejected(()=>e.action({action:'abandonRace',raceId:first.raceId}),'GARAGE_RACE_NOT_FOUND');assert.equal(e.state.garage.race.raceId,next.raceId);e.advance(R.raceExpiryMs);assert.equal(e.state.garage.race.status,'abandoned');assert.equal(e.profile.coins,3000);assert.equal(e.events.length,0);
});
test('tutorial dialogue and skip cannot fabricate training/racing completion or replay rewards',()=>{
 const e=setup();rejected(()=>e.action({action:'tutorialNext',index:2}),'GARAGE_TUTORIAL_STEP');e.action({action:'tutorialNext',index:0});rejected(()=>e.action({action:'tutorialNext',index:1}),'GARAGE_GIFT_REQUIRED');e.action({action:'skipTutorial'});assert.equal(e.state.garage.tutorial.trained,false);assert.equal(e.state.garage.tutorial.raced,false);
 e.starter();const id=e.state.garage.cars[0].instanceId;for(let n=0;n<2;n++){const race=e.action({action:'startRace',instanceId:id,mode:'tutorial'}).race;e.advance(race.readyAt-e.state.serverTime);const result=e.action({action:'finishRace',raceId:race.raceId});assert.equal(result.race.reward.coins,n?0:15);assert.equal(result.race.reward.limited,!!n);}
 assert.equal(e.profile.coins,3015);
});
test('server XP level changes unlock a higher mode while derived stats and old outfit remain reliable',()=>{
 const e=setup();e.starter();const raw=JSON.parse(e.db.prepare('SELECT data FROM garage_state WHERE account=?').get(e.account).data);raw.xp=garageXpForLevel(4);raw.wrenches=100;e.db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(raw),e.account);
 assert.equal(e.state.garage.level,4);const task=e.action({action:'train',instanceId:raw.cars[0].instanceId,mode:'corner'}).training;assert.equal(task.mode,'corner');assert.equal(e.profile.outfit.hat,'f6');
});

test('10:33 guide training bonus requires a settled car, persists once and costs nothing on replay',()=>{
 const e=setup(),claim=()=>e.action({action:'claimTrainingLesson'});
 rejected(claim,'GARAGE_GIFT_REQUIRED');e.starter();rejected(claim,'GARAGE_LESSON_TRAIN');
 const {training}=e.train();e.advance(60000);rejected(claim,'GARAGE_LESSON_TRAIN');
 e.action({action:'finishTraining',trainingId:training.trainingId});
 const before=e.state.garage,result=claim();
 assert.deepEqual(result.lessonReceipt.reward,{wrenches:2,energy:300});
 assert.equal(result.garage.energy,before.energy+300);
 assert.equal(result.garage.wrenches,before.wrenches+2);
 assert.equal(result.garage.cars[0].xp,20);assert.equal(result.garage.eggCrystals,0);
 const reopened=createGarageStore(e.dependencies);
 assert.deepEqual(reopened.getGarage(e.account).garage.lessons,{training:true,racing:false});
 rejected(()=>reopened.garageAction(e.account,{action:'claimTrainingLesson'}),'GARAGE_LESSON_CLAIMED');
 assert.deepEqual(e.state.garage,result.garage);
});
test('11:43 challenge teaches only; contestant, run, time, tap and one-time server reward are isolated',()=>{
 const e=setup(),start=()=>e.action({action:'startRaceLesson'});
 rejected(start,'GARAGE_GIFT_REQUIRED');
 const g=e.starter().garage;
 const first=start().lessonId,second=start().lessonId;
 const tap=(lessonId=second)=>e.action({action:'tapRaceBubble',lessonId});
 const claim=(lessonId=second)=>e.action({action:'claimRaceLesson',lessonId});
 rejected(()=>tap(first),'GARAGE_LESSON_EXPIRED');rejected(()=>claim(first),'GARAGE_LESSON_EXPIRED');
 rejected(()=>e.action({action:'claimRaceLesson',lessonId:second,reward:{wrenches:90}}),'GARAGE_FIELDS');
 rejected(()=>e.action({action:'startRaceLesson',owner:'2222222'}),'GARAGE_FIELDS');
 e.advance(3599);rejected(()=>tap(),'GARAGE_LESSON_WAIT');
 e.advance(1);rejected(()=>claim(),'GARAGE_LESSON_WAIT');tap();e.advance(2399);tap();
 rejected(()=>claim(),'GARAGE_LESSON_WAIT');e.advance(1);
 const result=claim();assert.deepEqual(result.lessonReceipt.reward,{wrenches:3,energy:150});
 assert.deepEqual(result.garage.lessons,{training:false,racing:true});
 assert.equal(e.state.garage.energy,5150);assert.equal(e.state.garage.wrenches,33);
 for(const key of ['cars','xp','race','tasks','tutorial','equipment','training'])assert.deepEqual(result.garage[key],g[key]);
 assert.equal(e.profile.coins,3000);assert.equal(e.events.length,0);
 const after=e.state;rejected(()=>claim(),'GARAGE_LESSON_CLAIMED');rejected(start,'GARAGE_LESSON_CLAIMED');
 assert.deepEqual(e.state,after);
});
test('stale lesson, busy car, guest and resource limit cannot grant or spend a partial reward',()=>{
 const e=setup();e.starter();
 const {lessonId}=e.action({action:'startRaceLesson'});e.advance(3600);e.action({action:'tapRaceBubble',lessonId});e.advance(2400);
 const other='2222222';e.dependencies.run('INSERT INTO users VALUES(?,?)',other,JSON.stringify({...e.profile,account:other}));
 const s=createGarageStore({...e.dependencies,resolveVisit:()=>true});
 s.garageAction(other,{action:'claimStarter'});
 const guest=s.getGarage(other,e.account).garage;
 assert.equal(guest.lessons,undefined);assert.equal(guest.lessonRun,undefined);
 rejected(()=>s.garageAction(other,{action:'claimRaceLesson',lessonId}),'GARAGE_LESSON_EXPIRED');
 const claim=()=>e.action({action:'claimRaceLesson',lessonId});
 e.dependencies.run("UPDATE garage_state SET data=json_set(data,'$.energy',?) WHERE account=?",R.maxResource,e.account);
 rejected(claim,'GARAGE_RESOURCE_LIMIT');assert.equal(e.state.garage.wrenches,30);
 assert.equal(e.state.garage.lessons.racing,false);
 const {training}=e.train();rejected(claim,'GARAGE_TRAINING_ACTIVE');
 e.advance(16*60000);e.action({action:'finishTraining',trainingId:training.trainingId});
 rejected(claim,'GARAGE_LESSON_EXPIRED');assert.equal(e.state.garage.lessons.racing,false);
});

test('11:52 balance: first guided basic lap only is exempt; repeating it or relabeling a paid mode is rejected',()=>{
 const e=setup(),id=e.starter().garage.cars[0].instanceId;
 const train=mode=>e.action({action:'train',instanceId:id,mode,lesson:true});
 const use=()=>train('basic');
 rejected(()=>train('corner'),'GARAGE_LEVEL_REQUIRED');
 rejected(()=>e.action({action:'train',instanceId:id,mode:'basic',lesson:1}),'GARAGE_LESSON_CAR');
 const task=use().training;assert.equal(e.state.garage.wrenches,30);
 rejected(use,'GARAGE_TRAINING_ACTIVE');e.advance(R.trainMs);e.action({action:'finishTraining',trainingId:task.trainingId});
 rejected(use,'GARAGE_LESSON_USED');assert.equal(e.state.garage.wrenches,30);
 assert.equal(e.train().garage.wrenches,15);
});
