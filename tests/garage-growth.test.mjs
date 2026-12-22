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
 const done=e.action({action:'finishRace',raceId:race.raceId});assert.equal(done.race.place,1);assert.equal(done.profile.coins,3015);assert.equal(done.garage.cars[0].xp,20);assert.equal(e.events.length,0);rejected(()=>e.action({action:'finishRace',raceId:race.raceId}),'GARAGE_RACE_FINISHED');assert.equal(e.events.length,0);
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

import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {GARAGE_RALLY as B} from '../server/garage-catalog.mjs';

function rallyFixture(t){
 const x=sceneActivity(t),a=x.player('车手丁丁','garage'),live=x.actors.get(a.account);
 live.owner=a.account;
 const act=body=>x.store.garageAction(a.account,body,a.context);
 const car=act({action:'claimStarter'}).garage.cars[0],instanceId=car.instanceId;
 const read=()=>x.store.getGarage(a.account).garage;
 const open=()=>({action:'startRally',instanceId,previousRaceId:read().race?.raceId??null});
 const finish=r=>{x.tick(r.readyAt-x.now());return act({action:'finishRace',raceId:r.raceId});};
 return {...x,a,act,read,live,instanceId,open,finish};
}
test('1011 需要实际拉力赛：挑战赛、教学、开局前未到步骤和复用回执均不计',t=>{
 const x=rallyFixture(t),{a,act,instanceId,open,finish}=x;
 const early=act(open()).race;
 a.mission('1011',1);
 assert.equal(finish(early).race.advanced,false);
 for(const mode of ['tutorial','solo'])finish(act({action:'startRace',instanceId,mode}).race);
 assert.equal(a.progress().status,'active');
 assert.throws(()=>x.store.recordTrustedAction(a.account,'specialAction',{action:'carRally',receiptId:'made-up',success:true}),{code:'MISSION_EVIDENCE'});
 const registration=open(),r=act(registration).race;
 assert.equal(r.racers.length,5);assert.equal(r.mode,'rally');
 const before=x.read().energy;
 assert.throws(()=>act(registration),{code:'GARAGE_RALLY_CHANGED'});
 assert.throws(()=>act({action:'finishRace',raceId:r.raceId}),{code:'GARAGE_RACE_NOT_READY'});
 const done=finish(r);
 assert.ok(done.race.place>=1&&done.race.place<=5);
 assert.equal(done.race.advanced,true);assert.equal(a.progress().status,'ready');
 assert.throws(()=>act({action:'finishRace',raceId:r.raceId}),{code:'GARAGE_RACE_FINISHED'});
 assert.throws(()=>act(registration),{code:'GARAGE_RALLY_CHANGED'});assert.equal(x.read().energy,before);
 assert.equal(x.db.prepare("SELECT COUNT(*) n FROM mission_receipts WHERE kind='carRally'").get().n,1);
});
test('拉力赛 HTTP：本人车库、有效赛段、服务端计时与断线续赛',async t=>{
 const x=rallyFixture(t),{a,live,open,read}=x,req=await activityApi(t,x);
 const post=body=>req(a,'garage/action',body);
 const offer=open(),initial=read();
 assert.equal((await post({...offer,won:true})).status,400);
 live.owner='someone';assert.equal((await post(offer)).code,'GARAGE_RALLY_ROOM');
 live.owner=a.account;assert.equal(read().energy,initial.energy);
 const reply=await post(offer);assert.equal(reply.status,200,reply.message);
 const {race:r}=reply,who=r=>r.racers.find(p=>p.player).durationMs;
 assert.equal(read().energy,initial.energy-R.raceEnergy);
 const tap=stage=>post({action:'rallyBoost',raceId:r.raceId,stage});
 assert.equal((await tap(-1)).status,400);assert.equal((await tap(0)).code,'GARAGE_RALLY_TIME');
 x.tick(B.firstMs);
 assert.equal((await tap(0)).status,200);const rev=a.profile().revision;
 assert.equal((await tap(0)).replayed,true);assert.equal(a.profile().revision,rev);
 assert.equal((await tap(1)).status,409);x.tick(B.intervalMs+B.windowMs);
 assert.equal((await tap(1)).code,'GARAGE_RALLY_TIME');
 x.tick(B.intervalMs-B.windowMs);
 assert.equal((await tap(2)).status,200);const updated=(await req(a,'garage')).garage.race;
 assert.deepEqual(updated.boosts,[0,2]);assert.equal(who(updated),who(r)-B.bonusMs*2);
 assert.equal(updated.readyAt,r.startedAt+Math.max(...updated.racers.map(c=>c.durationMs)));
 const done={action:'finishRace',raceId:r.raceId};
 x.tick(updated.readyAt-x.now());
 x.actors.delete(a.account);assert.equal((await post(done)).code,'GARAGE_RALLY_ROOM');
 x.actors.set(a.account,live);
 assert.equal((await post({...done,coins:888})).status,400);
 assert.equal((await post(done)).race.status,'finished');
 assert.equal((await tap(2)).code,'GARAGE_RALLY_INACTIVE');
});
test('拉力赛和单人赛共用每日奖励上限；过期不可领，次数用尽仍能完成任务',t=>{
 const x=rallyFixture(t),{a,act,open,finish,read}=x;
 const old=act(open()).race;x.tick(R.raceExpiryMs);
 assert.equal(read().race.status,'abandoned');
 assert.throws(()=>act({action:'finishRace',raceId:old.raceId}),{code:'GARAGE_RACE_FINISHED'});
 for(let i=0;i<R.maxDailyRaceRewards;i++){
  const r=act(i%2?open():{action:'startRace',mode:'solo',instanceId:x.instanceId}).race;
  assert.equal(finish(r).race.reward.limited,false);
 }
 a.mission('1011',1);const wallet=a.profile().coins,done=finish(act(open()).race);
 assert.equal(done.race.reward.limited,true);assert.equal(done.profile.coins,wallet);
 assert.equal(a.progress().status,'ready');
});

test('五车赛末名的实际参与也记进度，按末名计奖，计时过后才生效',()=>{
 const x=setup(),id=x.starter().garage.cars[0].instanceId;
 x.db.prepare("UPDATE users SET profile=json_set(profile,'$.scene','garage','$.server',1) WHERE account=?").run(x.account);
 const hooks=[];
 const track=createGarageStore({...x.dependencies,random:(min,max)=>max===4001&&++roll===3?4000:min,
  getLiveActor:owner=>({owner,scene:'garage',server:1}),sceneStepKey:()=> '1011:1:1',
  recordSceneStep:(p,event,key,time)=>{hooks.push({event,key,time});return true;}});
 let roll=0;
 const act=data=>track.garageAction(x.account,data,{sessionId:'room'});
 const r=act({action:'startRally',instanceId:id,previousRaceId:null}).race;
 assert.equal(hooks.length,0);x.advance(r.readyAt-r.startedAt);
 const result=act({action:'finishRace',raceId:r.raceId});
 assert.equal(result.race.place,5);assert.equal(result.race.reward.coins,2);
 assert.equal(result.race.advanced,true);assert.deepEqual(hooks,[{event:'carRally',key:r.raceId,time:r.startedAt}]);
 x.db.close();
});

test('小车挑战赛｜仅在本人车库报名、不能跳关、代填成绩或挪用拉力赛任务',async t=>{
 const x=rallyFixture(t),{a,open,live,read}=x,req=await activityApi(t,x);
 const post=body=>req(a,'garage/action',body);
 const offer={...open(),action:'startChallenge',opponent:'fanbupa'};
 a.mission('1011',1);
 const before=read();
 assert.deepEqual(before.challenge.map(x=>x.unlocked),[true,false,false,false,false,false,false]);
 for(const bad of [{opponent:1},{opponent:'not-a-driver'},{place:1},{heroWeek:123},{mode:'rally'}])
  assert.equal((await post({...offer,...bad})).status,400);
 assert.equal((await post({...offer,opponent:'agua'})).code,'GARAGE_CHALLENGE_LOCKED');
 live.owner='someone';assert.equal((await post(offer)).code,'GARAGE_RALLY_ROOM');
 live.owner=a.account;assert.equal(read().energy,before.energy);
 const start=await post(offer),r=start.race;
 assert.equal(start.status,200,start.message);assert.equal(r.mode,'challenge');
 assert.equal(r.racers.length,5);assert.equal(r.racers[1].name,'烦不怕');
 assert.equal((await post(offer)).code,'GARAGE_RALLY_CHANGED');
 assert.equal(read().energy,before.energy-R.raceEnergy);
 for(let n=0;n<3;n++){
  x.tick(n?B.intervalMs:B.firstMs);
  const b={action:'rallyBoost',stage:n,raceId:r.raceId};
  assert.equal((await post(b)).status,200);assert.equal((await post(b)).replayed,true);
 }
 const done={action:'finishRace',raceId:r.raceId};
 assert.equal((await post(done)).code,'GARAGE_RACE_NOT_READY');
 x.tick(r.readyAt-x.now());
 x.actors.delete(a.account);assert.equal((await post(done)).code,'GARAGE_RALLY_ROOM');
 x.actors.set(a.account,live);
 assert.equal((await post({...done,opponent:'agua'})).status,400);
 const result=(await post(done)).race;
 assert.equal(result.place,1);assert.equal(result.challenge.next,'agua');
 assert.ok(result.challenge.advanced);assert.equal(result.hero,undefined);
 assert.equal(a.progress().status,'active');
 assert.equal((await post(done)).code,'GARAGE_RACE_FINISHED');
 assert.equal((await post(offer)).code,'GARAGE_RALLY_CHANGED');
 assert.equal(read().energy,before.energy-R.raceEnergy);
 const other=await post({...offer,previousRaceId:r.raceId,opponent:'agua'});
 assert.equal(other.race.opponent,'agua');
 x.tick(R.raceExpiryMs);assert.equal(read().race.status,'abandoned');assert.equal(read().challenge[1].best,null);
 assert.equal(read().challenge[2].unlocked,false);
});

test('小车挑战赛｜差名次重试，不倒退，非首胜与封顶不妨碍晋级，最后一位不再解锁',t=>{
 const {a,db,read,finish,open,act}=rallyFixture(t);
 const run=(opponent,place)=>{
  const race=act({...open(),action:'startChallenge',opponent}).race;
  // Deterministic elapsed times in the isolated DB, not submitted placements.
  const data=JSON.parse(db.prepare('SELECT data FROM garage_state WHERE account=?').get(a.account).data);
  data.race.racers.find(c=>c.player).durationMs=[0,22000,26000,29000,30000,35000][place];
  data.race.racers.filter(c=>!c.player).forEach((row,i)=>row.durationMs=[25000,27000,29500,34000][i]);
  data.race.readyAt=data.race.startedAt+Math.max(...data.race.racers.map(c=>c.durationMs));
  data.dailyRace={day:Math.floor(race.startedAt/86400000),count:R.maxDailyRaceRewards};
  db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(data),a.account);
  const result=finish(data.race).race;
  assert.equal(result.reward.limited,true);assert.equal(result.place,place);assert.equal(result.reward.coins,0);
  return result.challenge;
 };
 assert.equal(run('fanbupa',4).passed,false);assert.equal(read().challenge[1].unlocked,false);
 assert.equal(run('fanbupa',3).advanced,true);assert.equal(run('fanbupa',1).advanced,false);
 assert.equal(run('fanbupa',5).best,1);
 for(const {id} of read().challenge.slice(1,6))assert.equal(run(id,2).advanced,true);
 assert.deepEqual(run('hulu',3),{record:true,passed:true,next:null,advanced:true,best:3});
 assert.deepEqual(read().challenge.map(p=>p.best),[1,2,2,2,2,2,3]);
});

test('争霸赛 · 报名前开局、教学、单人、英雄会及跨段不记丝带；真实挑战只记一次',t=>{
 const x=rallyFixture(t),{a,store,open,act,read,finish,instanceId}=x;
 store.savePosition(a.account,{scene:'garage',server:1,visitOwner:a.account});
 const grade=()=>store.getSports(a.account,a.context).sports;
 x.tick(grade().season.closes-x.now());
 const start=()=>act({...open(),action:'startChallenge',opponent:'fanbupa'}).race;
 const early=start();
 store.sportsAction(a.account,{action:'join',answers:[1,0,2],ticket:grade().ticket,requestId:'race_entry_2026'},a.context);
 assert.equal(finish(early).race.sports,undefined);
 for(const mode of ['tutorial','solo'])assert.equal(finish(act({action:'startRace',instanceId,mode}).race).race.sports,undefined);
 const now=()=>grade().season.now.matches[1].me;
 assert.equal(finish(act(open()).race).race.sports,undefined);
 assert.deepEqual(now(),{points:0,rank:null,plays:0});
 const live=start(),end=finish(live).race;
 assert.equal(end.sports.amount,[26,22,18,14,10][end.place-1]);
 assert.throws(()=>act({action:'finishRace',raceId:end.raceId}),{code:'GARAGE_RACE_FINISHED'});
 assert.equal(now().plays,1);
 x.tick(grade().season.closes-x.now()-1000);
 const late=start();assert.equal(finish(late).race.sports,undefined);
 assert.equal(read().race.status,'finished');assert.equal(now().points,end.sports.amount);
});

test('七组赛程从领车到四十二次夺冠，跨天换车库等级，保留成绩且不改变自由挑战',t=>{
 const e=setup();t.after(()=>e.db.close());
 const {account,dependencies:d}=e,room={scene:'garage',server:1,owner:account};
 d.persist({...e.profile,scene:'garage',server:1,visitOwner:account});
 const open=()=>createGarageStore({...d,getLiveActor:()=>room});
 let store=open();
 const act=body=>store.garageAction(account,body,{sessionId:'driver'}),read=()=>store.getGarage(account).garage;
 const id=act({action:'claimStarter'}).garage.cars[0].instanceId;
 const enter=round=>act({action:'startCourse',round,previousRaceId:read().race?.raceId??null,instanceId:id}).race;
 const finish=(race,boosts)=>{
  for(let n=0;n<boosts;n++){
   e.advance(race.startedAt+B.firstMs+B.intervalMs*n-d.now());
   act({action:'rallyBoost',raceId:race.raceId,stage:n});
  }
  e.advance(race.readyAt-d.now());
  return act({action:'finishRace',raceId:race.raceId});
 };
 // With deterministic minimum times one boost yields second, not first.
 const retry=finish(enter(1),1);
 assert.equal(retry.race.place,2);assert.equal(retry.race.reward.energy,35);assert.equal(retry.race.reward.coins,0);
 assert.equal(read().course.next,1);assert.equal(read().course.best[0],2);
 rejected(()=>enter(2),'GARAGE_COURSE_LOCKED');
 for(let round=1;round<=42;round++){
  if(round===10){
   assert.equal(read().wrenches,0);
   rejected(()=>enter(round),'GARAGE_WRENCHES_REQUIRED');
   act({action:'buySupply',kind:'wrenches',quantity:100});
  }
  if(round===15||round===29){store=open();e.advance(86400000);}
  const before=read(),race=enter(round),paid=read();
  assert.equal(paid.energy,before.energy);assert.equal(paid.wrenches,before.wrenches-3);
  assert.equal(race.course.leg,(round-1)%6+1);
  assert.equal(race.course.group,Math.floor((round-1)/6));
  assert.equal(race.racers[1].name,store.getGarage(account).catalog.challenge.drivers[race.course.group].name);
  const done=finish(race,3);
  assert.equal(done.race.place,1);
  assert.equal(done.race.course.first,true);assert.equal(done.race.course.cleared,round);
  assert.equal(done.race.reward.energy,50);
  assert.equal(done.garage.course.next,round===42?null:round+1);
 }
 store=open();assert.equal(read().course.best.filter(n=>n===1).length,42);
 assert.equal(read().challenge[1].unlocked,false);assert.equal(read().wrenches,1);
 assert.equal(e.profile.coins,2900);
 act({action:'buySupply',kind:'wrenches',quantity:2});
 const again=finish(enter(1),0);
 assert.equal(again.race.course.first,false);
 assert.equal(again.race.course.best,1);
 assert.equal(again.garage.course.cleared,42);
});

test('赛程 HTTP 只收关号和本人车辆，报名检查、续赛与完赛都使用当前房间和真实计时',async t=>{
 const x=rallyFixture(t),{a,open,live,read}=x,req=await activityApi(t,x);
 const post=body=>req(a,'garage/action',body),before=read();
 const offer={...open(),action:'startCourse',round:1};
 for(const bad of [{round:0},{round:'1'},{round:1.5},{round:43},{opponent:'fanbupa'},{energy:500},{wrenches:0},{won:true}]){
  assert.equal((await post({...offer,...bad})).status,400);
 }
 assert.equal((await post({...offer,round:2})).code,'GARAGE_COURSE_LOCKED');
 live.owner='friend';assert.equal((await post(offer)).code,'GARAGE_RALLY_ROOM');
 live.owner=a.account;assert.deepEqual(read(),before);
 a.mission('1011',1);
 const race=(await post(offer)).race;
 assert.equal(race.course.round,1);assert.equal(race.opponent,'fanbupa');
 assert.equal((await post(offer)).code,'GARAGE_RALLY_CHANGED');
 assert.equal((await req(a,'garage')).garage.wrenches,27);
 const finish={action:'finishRace',raceId:race.raceId};
 assert.equal((await post(finish)).code,'GARAGE_RACE_NOT_READY');
 for(let stage=0;stage<3;stage++){
  x.tick(race.startedAt+B.firstMs+stage*B.intervalMs-x.now());
  assert.equal((await post({action:'rallyBoost',stage,raceId:race.raceId})).status,200);
 }
 x.tick(race.readyAt-x.now());
 live.server=2;assert.equal((await post(finish)).code,'GARAGE_RALLY_ROOM');
 live.server=1;
 const done=await post(finish);
 assert.equal(done.race.place,1);assert.equal(done.garage.course.next,2);
 assert.equal(a.progress().status,'active');
 assert.equal((await post(finish)).code,'GARAGE_RACE_FINISHED');
 assert.equal(read().energy,5050);assert.equal(read().wrenches,27);
});

test('赛程等级门槛、超时与共享奖励上限独立于冠军记录',t=>{
 const x=rallyFixture(t),{a,db,read,act,open}=x;
 const data=JSON.parse(db.prepare('SELECT data FROM garage_state WHERE account=?').get(a.account).data);
 data.courseBest=Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,1]));
 data.dailyRace={day:Math.floor(x.now()/86400000),count:R.maxDailyRaceRewards};
 const save=()=>db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(data),a.account);
 const enter=round=>act({...open(),action:'startCourse',round}).race;
 save();rejected(()=>enter(13),'GARAGE_COURSE_LEVEL');assert.equal(read().wrenches,30);
 data.xp=garageXpForLevel(2);save();
 const old=enter(13);x.tick(R.raceExpiryMs);
 assert.equal(read().race.status,'abandoned');assert.equal(read().course.cleared,12);
 rejected(()=>act({action:'finishRace',raceId:old.raceId}),'GARAGE_RACE_FINISHED');
 const again=enter(13),done=x.finish(again);
 assert.equal(done.race.reward.limited,true);assert.equal(done.race.reward.energy,0);
 assert.equal(done.garage.course.best[12],done.race.place);
 assert.equal(done.garage.energy,5000);
});

test('途中补给由服务器发牌，在开放瞬间可拾取，刷新保留但只在完赛时入账',async t=>{
 const x=rallyFixture(t),{a,open,live,read}=x,req=await activityApi(t,x);
 const post=body=>req(a,'garage/action',body);
 const race=(await post({...open(),action:'startCourse',round:1})).race;
 const {slots}=race.road;
 assert.equal(slots.length,3);
 const grab={action:'collectTrackItem',raceId:race.raceId,slot:0};
 for(const change of [{slot:3},{slot:-1},{slot:'0'},{slot:null},{amount:99},{kind:'wrenches'},{caught:true}]){
  assert.equal((await post({...grab,...change})).status,400);
 }
 assert.equal((await post({...grab,raceId:'old'})).code,'GARAGE_ROAD_INACTIVE');
 x.tick(slots[0].opens-1);
 assert.equal((await post(grab)).code,'GARAGE_ROAD_TIME');
 x.tick(1);live.owner='elsewhere';
 assert.equal((await post(grab)).code,'GARAGE_RALLY_ROOM');
 live.owner=a.account;
 const caught=await post(grab);
 assert.equal(caught.garage.race.road.slots[0].caught,true);
 assert.equal((await post(grab)).replayed,true);
 assert.equal((await req(a,'garage')).garage.race.road.slots[0].caught,true);
 assert.equal(read().energy,5000);
 x.tick(slots[1].closes-1-slots[0].opens);
 assert.equal((await post({...grab,slot:1})).status,200);
 x.tick(slots[2].closes-slots[1].closes+1);
 assert.equal((await post({...grab,slot:2})).code,'GARAGE_ROAD_TIME');
 assert.equal(read().wrenches,27);
 x.tick(race.readyAt-x.now());
 assert.equal((await post({action:'skipTrack',raceId:race.raceId})).code,'GARAGE_ROAD_ENDED');
 const done=await post({action:'finishRace',raceId:race.raceId}),paid=done.race.reward;
 assert.equal(paid.pickupEnergy,slots[0].amount+(slots[1].kind==='energy'?slots[1].amount:0));
 assert.equal(paid.pickupWrenches,slots[1].kind==='wrenches'?1:0);
 assert.equal(read().energy,5000+paid.energy+paid.pickupEnergy);
 assert.equal(read().wrenches,27+paid.pickupWrenches);
 assert.equal((await post(grab)).code,'GARAGE_RACE_FINISHED');
 assert.equal((await post({action:'finishRace',raceId:race.raceId})).code,'GARAGE_RACE_FINISHED');
 assert.deepEqual(read().race.reward,paid);
});

test('明确跳过保留加速，放弃全部途中收入与活动掉落，重试不重复结算',t=>{
 const x=rallyFixture(t),{live,act,read,open}=x;
 const race=act({...open(),action:'startCourse',round:1}).race,raceId=race.raceId;
 const skip={action:'skipTrack',raceId};
 x.tick(4000);
 act({action:'collectTrackItem',raceId,slot:0});
 act({action:'rallyBoost',raceId,stage:0});
 const expected=read().race.racers.sort((a,b)=>a.durationMs-b.durationMs||Number(b.player)-Number(a.player)).findIndex(c=>c.player)+1;
 live.server=2;rejected(()=>act(skip),'GARAGE_RALLY_ROOM');live.server=1;
 rejected(()=>act({...skip,place:1}),'GARAGE_FIELDS');
 const done=act(skip);
 assert.equal(done.race.place,expected);
 assert.equal(done.race.road.skipped,true);
 assert.equal(done.race.readyAt,x.now());assert.deepEqual(done.race.boosts,[0]);
 assert.ok(done.garage.race.racers.every(c=>c.progress===1));
 assert.equal(done.race.reward.pickupEnergy,0);
 assert.equal(done.race.reward.pickupWrenches,0);
 assert.equal(done.garage.energy,5000+done.race.reward.energy);
 assert.equal(done.garage.wrenches,27);
 assert.equal(done.race.mapDrop,undefined);assert.equal(done.race.sports,undefined);
 assert.equal(act(skip).replayed,true);assert.deepEqual(read(),done.garage);
 rejected(()=>act({action:'finishRace',raceId}),'GARAGE_RACE_FINISHED');
 const other=act(open()).race;
 for(const id of [other.raceId,raceId]){
  rejected(()=>act({action:'skipTrack',raceId:id}),'GARAGE_ROAD_INACTIVE');
  rejected(()=>act({action:'collectTrackItem',raceId:id,slot:0}),'GARAGE_ROAD_INACTIVE');
 }
});

test('途中扳手、每日上限、满仓截断、旧赛程和中途退出',t=>{
 const e=setup();t.after(()=>e.db.close());
 const {account,dependencies:d}=e,room={scene:'garage',server:1,owner:account};
 d.persist({...e.profile,scene:'garage',server:1,visitOwner:account});
 const store=createGarageStore({...d,getLiveActor:()=>room});
 const act=body=>store.garageAction(account,body,{sessionId:'driver'}),read=()=>store.getGarage(account).garage;
 const instanceId=act({action:'claimStarter'}).garage.cars[0].instanceId;
 const enter=()=>act({action:'startCourse',round:1,instanceId,previousRaceId:read().race?.raceId??null}).race;
 const update=fn=>{
  const row=JSON.parse(d.one('SELECT data FROM garage_state WHERE account=?',account).data);
  fn(row);d.run('UPDATE garage_state SET data=? WHERE account=?',JSON.stringify(row),account);
 };
 for(const state of ['normal','quit','full','limited','legacy']){
  const race=enter(),raceId=race.raceId;
  if(state==='legacy'){
   update(row=>delete row.race.road);
   rejected(()=>act({action:'skipTrack',raceId}),'GARAGE_ROAD_INACTIVE');
  }else{
   for(const s of race.road.slots){
    e.advance(race.startedAt+s.opens-d.now());
    act({action:'collectTrackItem',slot:s.slot,raceId});
   }
   if(state==='quit'){
    const before=read();
    act({action:'abandonRace',raceId});
    assert.equal(read().wrenches,before.wrenches);assert.equal(read().energy,before.energy);
    continue;
   }
   if(state==='full')update(row=>{row.energy=R.maxResource-1;row.wrenches=R.maxResource;});
   if(state==='limited')update(row=>{row.dailyRace.count=R.maxDailyRaceRewards;row.energy=5000;});
  }
  e.advance(race.readyAt-d.now());
  const done=act({action:'finishRace',raceId}),r=done.race.reward;
  if(state==='legacy')assert.equal(r.pickupEnergy,undefined);
  else{
   assert.equal(r.pickupWrenches,state==='normal'?1:0);
   assert.equal(r.pickupEnergy,state==='normal'?10:0);
   if(state==='full')assert.equal(r.energy,1);
   if(state==='limited')assert.equal(done.garage.energy,5000);
  }
 }
});

test('分站报名仅收车型实例和站号，分别验证等级、房间、扳手，赛道与任务绑定，英雄会不记榜',async t=>{
 const x=rallyFixture(t),{a,open,live,read,db,store}=x,req=await activityApi(t,x);
 const post=body=>req(a,'garage/action',body),before=read();
 const offer={...open(),action:'startStation',stop:1};
 for(const bad of [{stop:0},{stop:'1'},{stop:1.5},{stop:21},{heroWeek:1},{heroServer:1},{scene:'1'},{wrenches:1},{championEnergy:1}]){
  assert.equal((await post({...offer,...bad})).status,400);
 }
 assert.equal((await post({...offer,stop:2})).code,'GARAGE_STATION_CAR');
 assert.equal((await post({...offer,stop:3})).code,'GARAGE_STATION_BUILDING');
 assert.equal((await post({...offer,instanceId:'other'})).code,'GARAGE_CAR_NOT_OWNED');
 live.owner='elsewhere';assert.equal((await post(offer)).code,'GARAGE_RALLY_ROOM');
 live.owner=a.account;assert.deepEqual(read(),before);
 a.mission('1011',1);
 const race=(await post(offer)).race,raceId=race.raceId;
 assert.equal(race.station.name,'中央车站');assert.equal(race.mode,'rally');
 assert.equal(race.hero,undefined);assert.equal(race.course,undefined);
 assert.equal((await post(offer)).code,'GARAGE_RALLY_CHANGED');
 assert.equal(read().wrenches,25);assert.equal(read().energy,5000);
 const b=x.player('分站好友','garage');
 const request=store.requestFriend(a.account,b.account).request;
 store.respondFriend(b.account,request.id,'accept');
 const visit=()=>store.getGarage(b.account,a.account).garage;
 assert.equal(visit().stations,undefined);assert.equal(visit().race.station,undefined);
 assert.equal(visit().race.road,undefined);
 x.tick(4000);
 assert.equal((await post({action:'collectTrackItem',slot:0,raceId})).status,200);
 assert.equal((await post({action:'finishRace',raceId})).code,'GARAGE_RACE_NOT_READY');
 x.tick(race.readyAt-x.now());
 live.server=2;assert.equal((await post({action:'finishRace',raceId})).code,'GARAGE_RALLY_ROOM');
 live.server=1;
 const done=await post({action:'finishRace',raceId});
 assert.equal(done.race.reward.pickupEnergy,race.road.slots[0].amount);
 assert.equal(visit().race.reward.pickupEnergy,undefined);
 assert.equal(done.garage.energy,5000+done.race.reward.energy+done.race.reward.pickupEnergy);
 assert.equal(done.race.reward.coins,0);assert.equal(done.race.advanced,true);
 assert.equal(a.progress().status,'ready');
 assert.equal((await post({action:'finishRace',raceId})).code,'GARAGE_RACE_FINISHED');
 assert.equal(db.prepare("SELECT COUNT(*) n FROM mission_receipts WHERE kind='carRally'").get().n,1);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM garage_hero_best').get().n,0);
 assert.equal(read().course.cleared,0);assert.equal(read().challenge[1].unlocked,false);
});

test('二十分站可按等级任选，每次实扣五把扳手，三段加速可夺冠，重开保留成绩，跳过不抹掉最佳名次',t=>{
 const e=setup();t.after(()=>e.db.close());
 const {account,dependencies:d}=e,room={scene:'garage',server:1,owner:account};
 d.persist({...e.profile,scene:'garage',server:1,visitOwner:account});
 const open=()=>createGarageStore({...d,getLiveActor:()=>room});
 let store=open();
 const act=body=>store.garageAction(account,body,{sessionId:'driver'}),read=()=>store.getGarage(account).garage;
 const id=act({action:'claimStarter'}).garage.cars[0].instanceId;
 const enter=stop=>act({action:'startStation',stop,previousRaceId:read().race?.raceId??null,instanceId:id}).race;
 const data=JSON.parse(d.one('SELECT data FROM garage_state WHERE account=?',account).data);
 data.xp=garageXpForLevel(5);data.cars[0].xp=garageXpForLevel(7);
 data.energy=0;
 d.run('UPDATE garage_state SET data=? WHERE account=?',JSON.stringify(data),account);
 const list=store.getGarage(account).catalog.stations;
 assert.equal(list.length,20);assert.equal(new Set(list.map(s=>s.scene)).size,20);
 for(let n=20;n>=1;n--){
  if(n===14){
   rejected(()=>enter(n),'GARAGE_WRENCHES_REQUIRED');
   act({action:'buySupply',kind:'wrenches',quantity:75});
  }
  const before=read(),race=enter(n);
  assert.equal(read().energy,before.energy);assert.equal(read().wrenches,before.wrenches-5);
  const raceId=race.raceId;
  for(let stage=0;stage<3;stage++){
   e.advance(race.startedAt+B.firstMs+stage*B.intervalMs-d.now());
   act({action:'rallyBoost',stage,raceId});
  }
  e.advance(race.readyAt-d.now());
  const done=act({action:'finishRace',raceId});
  assert.equal(done.race.place,1);assert.equal(done.race.station.first,true);
  assert.equal(done.race.reward.energy,list[n-1].championEnergy);
  assert.equal(done.race.reward.xp,list[n-1].championXp);
  assert.equal(done.garage.stations.cups,21-n);
  store=open();
 }
 assert.ok(read().stations.best.every(n=>n===1));
 const next=enter(20),skip={action:'skipTrack',raceId:next.raceId},before=read();
 const limited=act(skip);
 assert.equal(limited.race.reward.limited,true);
 assert.equal(limited.race.reward.energy,0);assert.equal(limited.race.station.first,false);
 assert.equal(limited.garage.stations.cups,20);assert.equal(limited.garage.energy,before.energy);
 assert.equal(act(skip).replayed,true);assert.equal(read().wrenches,before.wrenches);
 assert.equal(read().stations.best[19],1);assert.equal(read().course.cleared,0);
});

import {garageLevel,garageCarLevel,carProgress} from '../server/garage-catalog.mjs';
import {pairDraw} from '../server/garage-pair.mjs';

test('成长上限 · 每个门槛前后分别核验 50 级车库与 100 级赛车，旧 25 级经验延续',()=>{
 assert.equal(R.maxLevel,50);assert.equal(R.maxCarLevel,100);
 for(let i=1;i<=100;i++){
  const need=50*(i-1)*i;
  assert.equal(garageXpForLevel(i),need);assert.equal(garageLevel(need),Math.min(i,50));
  assert.equal(garageCarLevel(need),i);
  assert.deepEqual(carProgress(need),{level:i,levelSpan:i===100?0:i*100,experienceInLevel:0,experienceToNextLevel:i===100?0:i*100});
  if(i>1){
   assert.equal(garageCarLevel(need-1),i-1);
   assert.equal(garageLevel(need-1),Math.min(50,i-1));
   assert.equal(carProgress(need-1).experienceToNextLevel,1);
  }
 }
 assert.equal(garageCarLevel(10000000),100);assert.equal(garageLevel(10000000),50);
 assert.equal(garageXpForLevel(25),30000);assert.equal(garageXpForLevel(26),32500);
 const high={id:'appleCar',xp:garageXpForLevel(100)};
 assert.equal(pairDraw(high,high,(a,b)=>b-1).level,30);
 assert.equal(pairDraw({...high,xp:garageXpForLevel(29)},high,(a,b)=>b-1).level,29);
});

test('成长上限 · 同一训练双双升满级，累计值保留，不多发升级与解锁',t=>{
 const {act,a,db,read,tick,instanceId}=rallyFixture(t);
 db.prepare("UPDATE garage_state SET data=json_set(data,'$.xp',?,'$.cars[0].xp',?) WHERE account=?")
  .run(garageXpForLevel(50)-10,garageXpForLevel(100)-20,a.account);
 const before=read(),car=before.cars[0];
 assert.equal(before.level,49);assert.equal(car.level,99);
 assert.equal(before.experienceToNextLevel,10);assert.equal(car.experienceToNextLevel,20);
 for(const n of [0,1]){
  const task=act({action:'train',instanceId,mode:'basic'}).training;tick(60000);
  const r=act({action:'finishTraining',trainingId:task.trainingId}),g=r.garage;
  if(!n){assert.equal(r.levelUp.from,49);assert.equal(r.levelUp.to,50);assert.deepEqual(r.levelUp.unlockedModes,[]);}
  else assert.ok(!r.levelUp);
  assert.equal(g.level,50);assert.equal(g.cars[0].level,100);
  assert.equal(g.xp,122500+n*10);assert.equal(g.cars[0].xp,495000+n*20);
  assert.equal(g.experienceToNextLevel,0);assert.equal(g.cars[0].experienceToNextLevel,0);
  assert.equal(g.cars[0].stats.speed,car.stats.speed+2);assert.equal(read().cars[0].level,100);
 }
});

test('成长上限 · 满级豪华车连续加速三次后仍能收取最后一份赛道补给',t=>{
 const {act,db,a,read,tick,open,now,finish}=rallyFixture(t);
 db.prepare("UPDATE garage_state SET data=json_set(data,'$.xp',?,'$.cars[0].xp',?,'$.cars[0].tuneTier',4) WHERE account=?")
  .run(garageXpForLevel(50),garageXpForLevel(100),a.account);
 const race=act({...open(),action:'startCourse',round:1}).race,{raceId,startedAt}=race;
 for(const [stage,slot] of race.road.slots.entries()){
  tick(startedAt+B.firstMs+stage*B.intervalMs-now());
  act({action:'rallyBoost',raceId,stage});
  tick(startedAt+slot.opens-now());
  act({action:'collectTrackItem',raceId,slot:stage});
 }
 const current=read().race;
 assert.ok(current.road.slots.every(s=>s.caught));assert.equal(current.boosts.length,3);
 assert.ok(current.racers.find(r=>r.player).durationMs>race.road.slots[2].opens);
 assert.equal(finish(current).garage.cars[0].level,100);
});
