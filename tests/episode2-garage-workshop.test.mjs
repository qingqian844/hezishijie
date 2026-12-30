import test from 'node:test';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Worker} from 'node:worker_threads';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createGarageStore} from '../server/garage-store.mjs';
import {createMissionStore} from '../server/mission-store.mjs';
import {createGarageWorkshopStore} from '../server/garage-workshop-store.mjs';
import {garageWorkshopCatalog} from '../server/garage-workshop-catalog.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP} from '../server/mission-catalog.mjs';

const tables=['users','claims','garage_state','mission_progress','mission_receipts','garage_pk_sessions','garage_pk_locks','garage_pk_completions','garage_workshop_versions','garage_workshop_jobs','garage_workshop_completions','garage_market_opens','garage_market_purchases','garage_workshop_actions'];
const rejected=(fn,code)=>assert.throws(fn,error=>error.code===code);
function fixture(t){
 const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'garage-workshop-')),filename=join(directory,'world.sqlite');
 let time=Date.parse("2033-06-01T03:33:20Z"),serial=9320000,nonce=0,store;const presence=new Map(),connections=[];
 const open=()=>store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial),getLiveActor:account=>presence.get(account),getPresence:account=>presence.get(account)||{online:false,authenticated:false}});open();
 function inspect(fn){const db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON');try{return fn(db);}finally{db.close();}}
 const rows=table=>inspect(db=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
 const snapshot=()=>JSON.stringify(tables.map(table=>[table,rows(table)]));
 const user=name=>store.createUser({name,passwordHash:'scrypt$isolated-garage-workshop-fixture'}).account;
 const a=user('研发甲'),b=user('研发乙');
 function room(account=a,owner=account){store.savePosition(account,{scene:'garage',server:1,visitOwner:owner});presence.set(account,{online:true,authenticated:true,scene:'garage',server:1,owner});}
 room(a);room(b);
 const starter=(account=a)=>store.garageAction(account,{action:'claimStarter'}).garage.cars[0].instanceId;
 const current=(account=a)=>store.getGarageWorkshop(account);
 const body=(fields,account=a)=>({requestId:'garage-workshop-test-'+(++nonce),expectedVersion:current(account).workshop.version,...fields});
 const action=(fields,account=a)=>store.garageWorkshopAction(account,body(fields,account));
 const start=(account=a)=>action({action:'startResearch',recipeId:'local-apple-car'},account);
 function finish(account=a){const job=current(account).workshop.activeResearch;time=Math.max(time,job.readyAt);return action({action:'finishResearch',jobId:job.jobId},account);}
 function market(account=a){return action({action:'openMarket'},account).workshop.marketOpenReceiptId;}
 function buy(offerId='local-wrench',quantity=1,account=a,receipt=market(account)){return action({action:'buyMarket',offerId,quantity,marketReceiptId:receipt},account);}
 function prepareMission(account=a){
  // Seed only prerequisite historical claims and citizenship; accept, dialogue,
  // friend PK, research, market and the 1010 reward all run normal real actions.
  inspect(db=>{const profile=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile);profile.citizen={xp:CITIZEN_LEVEL_XP[6],honor:0};db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),account);const claimed=MISSIONS.slice(0,MISSIONS.findIndex(m=>m.id==='1010')).map(m=>m.id);db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at').run(account,JSON.stringify({version:1,activeId:null,step:0,dialogueIndex:0,points:{},claimed,acceptedAt:null,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}}),time);});
  store.missionAction(account,{action:'accept',missionId:'1010'});for(let dialogueIndex=0;dialogueIndex<2;dialogueIndex++)store.missionAction(account,{action:'dialogue',missionId:'1010',step:1,dialogueIndex});
 }
 function pkToResearch(){
  const own=starter(),other=starter(b);prepareMission();const sent=store.requestFriend(a,b).request;store.respondFriend(b,sent.id,'accept');room(a,b);room(b);
  const invite=store.garagePkAction(a,{action:'invite',garageOwner:b,ownCarInstanceId:own,opponentCarInstanceId:other,requestId:'workshop-prerequisite-pk-invite',expectedVersion:0}).pk;
  const race=store.garagePkAction(b,{action:'accept',pkId:invite.pkId,requestId:'workshop-prerequisite-pk-accept',expectedVersion:store.getGaragePk(b).garagePk.version}).pk;
  time=race.readyAt;store.sweepGaragePk();assert.equal(store.getMissions(a).missions.active.step,3);room();return race;
 }
 function replacement({failPersist=false,failHook=false}={}){
  const db=new DatabaseSync(filename);connections.push(db);db.exec('PRAGMA foreign_keys=ON');const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args),requireProfile=account=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
  const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
  const persist=profile=>{if(failPersist)throw Error('isolated persist failure');profile.revision=requireProfile(profile.account).revision+1;run('UPDATE users SET profile=?,updated_at=? WHERE account=?',JSON.stringify(profile),time,profile.account);};
  const dependencies={db,one,run,transaction,requireProfile,persist,now:()=>time};const missions=createMissionStore(dependencies),garage=createGarageStore(dependencies);
  const missionHooks={...missions.missionHooks,carBuild(profile,payload){const value=missions.missionHooks.carBuild(profile,payload);if(failHook)throw Error('isolated hook failure');return value;},carMarket(profile,payload){const value=missions.missionHooks.carMarket(profile,payload);if(failHook)throw Error('isolated hook failure');return value;}};
  return createGarageWorkshopStore({...dependencies,garage:garage.garageWorkshopBridge,missionHooks});
 }
 t.after(()=>{for(const connection of connections)if(connection.isOpen)connection.close();store.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
 return {get store(){return store;},a,b,filename,inspect,rows,snapshot,current,body,action,starter,start,finish,market,buy,room,prepareMission,pkToResearch,replacement,now:()=>time,advance:ms=>time+=ms,reopen(){store.close();open();},second(){const value=createStore({filename,now:()=>time,getPresence:account=>presence.get(account)||{online:false,authenticated:false}});t.after(()=>value.close());return value;}};
}

test('independent catalog preserves unknown source fields and uses only one actual available apple car and local quotes',()=>{
 const catalog=garageWorkshopCatalog();assert.equal(catalog.rulesVersion,'local-garage-workshop-v1');assert.equal(catalog.rules.maxCars,60);assert.equal(catalog.recipes.length,1);const recipe=catalog.recipes[0];assert.equal(recipe.id,'local-apple-car');assert.equal(recipe.sourceCarId,'41000001');assert.equal(recipe.originalTemplateId,null);assert.equal(recipe.originalRecipe,null);assert.equal(recipe.originalPrice,null);assert.equal(recipe.originalDurationMs,null);assert.equal(recipe.originalSuccessRate,null);
 assert.deepEqual(recipe.cost,{wrenches:30,energy:500,coins:0,materials:[]});assert.equal(recipe.durationMs,60000);assert.equal(recipe.output.xp,0);assert.deepEqual(catalog.offers.map(o=>[o.id,o.resource,o.amount,o.price]),[['local-wrench','wrenches',1,1],['local-energy','energy',1000,20],['local-egg-crystal','eggCrystals',1,20]]);assert.deepEqual(catalog.sources.sourcePriceTypes,{1:'boxCrystals',2:'energy',3:'coins'});assert.equal(catalog.rules.originalMarketTrigger,null);
 catalog.recipes[0].cost.wrenches=999;assert.equal(garageWorkshopCatalog().recipes[0].cost.wrenches,30,'caller cannot mutate trusted catalog');
});

test('new own garage GET is genuinely empty and never grants starter, resources, versions or receipts',t=>{
 const x=fixture(t),before=x.snapshot();for(let n=0;n<3;n++){const value=x.current();assert.equal(value.workshop.version,0);assert.equal(value.workshop.activeResearch,null);assert.deepEqual(value.workshop.researchHistory,[]);assert.deepEqual(value.workshop.marketPurchases,[]);assert.equal(value.workshop.marketOpenReceiptId,null);assert.equal(value.garage.cars.length,0);}assert.equal(x.snapshot(),before);
 rejected(()=>x.start(),'GARAGE_WORKSHOP_STARTER_REQUIRED');assert.equal(x.snapshot(),before);
});

test('research pays actual wrenches and energy once and collects exactly one real XP-zero instance only after 60 seconds',t=>{
 const x=fixture(t),first=x.starter(),before=x.current(),request=x.body({action:'startResearch',recipeId:'local-apple-car'}),started=x.store.garageWorkshopAction(x.a,request),job=started.workshop.activeResearch;
 assert.equal(started.garage.cars.length,1);assert.equal(started.garage.wrenches,0);assert.equal(started.garage.energy,4500);assert.equal(started.profile.coins,before.profile.coins);assert.deepEqual(started.profile.inventory,before.profile.inventory);assert.equal(started.garage.xp,0);assert.equal(job.readyAt-job.startedAt,60000);assert.equal(job.status,'active');assert.equal(job.remainingMs,60000);
 const snapshot=x.snapshot();assert.equal(x.store.garageWorkshopAction(x.a,request).replayed,true);assert.equal(x.snapshot(),snapshot);rejected(()=>x.store.garageWorkshopAction(x.a,{...request,expectedVersion:1}),'GARAGE_WORKSHOP_REQUEST_CONFLICT');
 rejected(()=>x.action({action:'finishResearch',jobId:job.jobId}),'GARAGE_WORKSHOP_NOT_READY');x.advance(59999);x.reopen();assert.equal(x.current().workshop.activeResearch.jobId,job.jobId);rejected(()=>x.action({action:'finishResearch',jobId:job.jobId}),'GARAGE_WORKSHOP_NOT_READY');x.advance(1);
 const readySnapshot=x.snapshot(),ready=x.current();assert.equal(ready.workshop.activeResearch.status,'ready');assert.equal(ready.workshop.activeResearch.remainingMs,0);assert.equal(ready.garage.cars.length,1);assert.equal(x.snapshot(),readySnapshot,'ready GET does not complete research');
 const finishRequest=x.body({action:'finishResearch',jobId:job.jobId}),done=x.store.garageWorkshopAction(x.a,finishRequest),car=done.garage.cars.find(c=>c.instanceId!==first);assert.equal(done.garage.cars.length,2);assert.equal(car.id,'appleCar');assert.equal(car.xp,0);assert.equal(car.researchJobId,job.jobId);assert.notEqual(car.instanceId,first);assert.equal(done.workshop.activeResearch,null);assert.equal(done.workshop.researchHistory.length,1);assert.equal(done.researchCompletion.outputInstanceId,car.instanceId);assert.equal(done.garage.xp,0);assert.equal(done.profile.coins,before.profile.coins);assert.deepEqual(done.profile.inventory,before.profile.inventory);assert.equal(x.rows('garage_workshop_completions').length,1);
 const saved=x.snapshot();assert.equal(x.store.garageWorkshopAction(x.a,finishRequest).replayed,true);rejected(()=>x.action({action:'finishResearch',jobId:job.jobId}),'GARAGE_WORKSHOP_COMPLETED');assert.equal(x.snapshot(),saved);x.reopen();assert.equal(x.current().workshop.researchHistory[0].researchCompletion.receiptId,done.researchCompletion.receiptId);
});

test('real friend PK then research and actual independent market purchase complete 1010 without automatic rewards',t=>{
 const x=fixture(t);x.pkToResearch();const before=x.current();x.start();assert.equal(x.store.getMissions(x.a).missions.active.step,3);const researched=x.finish();assert.equal(x.store.getMissions(x.a).missions.active.step,4);assert.equal(researched.profile.coins,before.profile.coins);assert.equal(researched.garage.xp,0);assert.deepEqual(researched.profile.citizen,before.profile.citizen);
 const opened=x.market();assert.equal(x.store.getMissions(x.a).missions.active.step,4);x.store.garageAction(x.a,{action:'buySupply',kind:'wrenches',quantity:1});assert.equal(x.store.getMissions(x.a).missions.active.step,4,'legacy supply does not synthesize a market receipt');
 const purchased=x.buy('local-wrench',2,x.a,opened);assert.equal(purchased.purchase.totalPrice,2);assert.equal(purchased.purchase.amount,2);assert.equal(purchased.garage.wrenches,3);assert.equal(purchased.profile.coins,before.profile.coins-3);assert.equal(x.store.getMissions(x.a).missions.active.status,'ready');assert.deepEqual(x.rows('mission_receipts').map(row=>row.kind).sort(),['carBuild','carMarket','carPk']);assert.equal(purchased.profile.citizen.xp,before.profile.citizen.xp);
 const claimed=x.store.missionAction(x.a,{action:'claim',missionId:'1010'});assert.equal(claimed.reward.coins,70);assert.equal(claimed.reward.honor,800);assert.equal(claimed.reward.items[0].id,'71000012');assert.equal(claimed.profile.coins,purchased.profile.coins+70);rejected(()=>x.store.missionAction(x.a,{action:'claim',missionId:'1010'}),'MISSION_ALREADY_CLAIMED');
});

test('open and all three quoted market purchases have separate persisted receipts and actual wallet/resource deltas',t=>{
 const x=fixture(t),before=x.current(),receipt=x.market();assert.equal(x.current().garage.cars.length,0);assert.equal(x.rows('garage_market_opens').length,1);assert.equal(x.rows('garage_market_purchases').length,0);assert.equal(x.current().profile.coins,before.profile.coins);
 let previous=x.current();for(const [offerId,key,per,price]of [['local-wrench','wrenches',1,1],['local-energy','energy',1000,20],['local-egg-crystal','eggCrystals',1,20]]){const request=x.body({action:'buyMarket',offerId,quantity:3,marketReceiptId:receipt}),value=x.store.garageWorkshopAction(x.a,request);assert.equal(value.garage[key],previous.garage[key]+per*3);assert.equal(value.profile.coins,previous.profile.coins-price*3);assert.equal(value.purchase.unitPrice,price);assert.equal(value.purchase.quantity,3);assert.equal(value.purchase.amount,per*3);const snapshot=x.snapshot();assert.equal(x.store.garageWorkshopAction(x.a,request).replayed,true);assert.equal(x.snapshot(),snapshot);previous=value;}
 assert.equal(x.rows('garage_market_purchases').length,3);assert.equal(x.current().workshop.marketPurchases.length,3);x.reopen();assert.equal(x.current().workshop.marketOpenReceiptId,receipt);assert.equal(x.current().workshop.marketPurchases.length,3);
 const next=x.market(),snapshot=x.snapshot();rejected(()=>x.buy('local-wrench',1,x.a,receipt),'GARAGE_MARKET_OPEN_REQUIRED');assert.equal(x.snapshot(),snapshot);assert.notEqual(next,receipt);
});

test('request fields, source unknowns, forged quotes/results/owners and stale or conflicting bodies are rejected without side effects',t=>{
 const x=fixture(t);x.starter();const base=x.body({action:'startResearch',recipeId:'local-apple-car'}),before=x.snapshot();
 for(const extra of [{owner:x.b},{account:x.b},{price:0},{time:0},{winner:x.a},{result:{id:'appleCar'}},{coins:0},{successRate:1},{sourceCarId:'41000001'}])rejected(()=>x.store.garageWorkshopAction(x.a,{...base,...extra}),'GARAGE_WORKSHOP_FIELDS');
 for(const requestId of ['', 'short', 'contains spaces', 'x'.repeat(81)])rejected(()=>x.store.garageWorkshopAction(x.a,{...base,requestId}),'GARAGE_WORKSHOP_REQUEST');for(const expectedVersion of [-1,1.5,Number.MAX_SAFE_INTEGER+1,'0'])rejected(()=>x.store.garageWorkshopAction(x.a,{...base,expectedVersion}),'GARAGE_WORKSHOP_VERSION');rejected(()=>x.store.garageWorkshopAction(x.a,{...base,recipeId:'41000001'}),'GARAGE_WORKSHOP_RECIPE');assert.equal(x.snapshot(),before);
 x.store.garageWorkshopAction(x.a,base);const saved=x.snapshot();rejected(()=>x.store.garageWorkshopAction(x.a,{...base,requestId:'workshop-stale-valid-request'}),'GARAGE_WORKSHOP_STALE');assert.equal(x.snapshot(),saved);
 const receipt=x.market();for(const quantity of [0,101,-1,1.2,'1'])rejected(()=>x.action({action:'buyMarket',offerId:'local-wrench',quantity,marketReceiptId:receipt}),'GARAGE_WORKSHOP_PURCHASE');
});

test('foreign/read-only, off-scene, foreign job and foreign opening receipt cannot change either account',t=>{
 const x=fixture(t);x.starter();x.starter(x.b);const foreign=x.start(x.b).workshop.activeResearch,opening=x.market(x.b);let before=x.snapshot();rejected(()=>x.action({action:'finishResearch',jobId:foreign.jobId}),'GARAGE_WORKSHOP_NOT_FOUND');rejected(()=>x.buy('local-wrench',1,x.a,opening),'GARAGE_MARKET_OPEN_REQUIRED');assert.equal(x.snapshot(),before);
 const sent=x.store.requestFriend(x.a,x.b).request;x.store.respondFriend(x.b,sent.id,'accept');x.room(x.a,x.b);before=x.snapshot();rejected(()=>x.current(),'GARAGE_WORKSHOP_READ_ONLY');rejected(()=>x.store.garageWorkshopAction(x.a,{action:'openMarket',requestId:'read-only-market-request',expectedVersion:0}),'GARAGE_WORKSHOP_READ_ONLY');assert.equal(x.snapshot(),before);
 x.store.savePosition(x.a,{scene:'home',visitOwner:x.a});before=x.snapshot();rejected(()=>x.current(),'GARAGE_WORKSHOP_SCENE');rejected(()=>x.store.garageWorkshopAction(x.a,{action:'openMarket',requestId:'off-scene-market-request',expectedVersion:0}),'GARAGE_WORKSHOP_SCENE');assert.equal(x.snapshot(),before);
});

test('active and ready research exclude select/train/solo/PK but permit real market purchases',t=>{
 const x=fixture(t),own=x.starter(),other=x.starter(x.b);const sent=x.store.requestFriend(x.a,x.b).request;x.store.respondFriend(x.b,sent.id,'accept');x.start(x.b);
 for(const ready of [false,true]){if(ready)x.advance(60000);for(const action of ['selectCar','train','startRace'])rejected(()=>x.store.garageAction(x.b,{action,instanceId:other,...(action==='train'?{mode:'basic'}:action==='startRace'?{mode:'solo'}:{})}),'GARAGE_WORKSHOP_BUSY');x.room(x.a,x.b);rejected(()=>x.store.garagePkAction(x.a,{action:'invite',garageOwner:x.b,ownCarInstanceId:own,opponentCarInstanceId:other,requestId:'busy-research-pk-'+ready,expectedVersion:0}),'GARAGE_WORKSHOP_BUSY');}
 const bought=x.buy('local-wrench',5,x.b);assert.equal(bought.garage.wrenches,5);assert.equal(bought.workshop.activeResearch.status,'ready');x.finish(x.b);assert.equal(x.store.garageAction(x.b,{action:'selectCar',instanceId:other}).garage.selectedCarId,other);
});

test('pending PK, training and solo prevent a reverse research start without deducting anything',t=>{
 const x=fixture(t),own=x.starter(),other=x.starter(x.b),sent=x.store.requestFriend(x.a,x.b).request;x.store.respondFriend(x.b,sent.id,'accept');x.room(x.a,x.b);const pk=x.store.garagePkAction(x.a,{action:'invite',garageOwner:x.b,ownCarInstanceId:own,opponentCarInstanceId:other,requestId:'research-reverse-pk-invite',expectedVersion:0}).pk;let before=x.snapshot();rejected(()=>x.start(x.b),'GARAGE_PK_BUSY');assert.equal(x.snapshot(),before);x.store.garagePkAction(x.b,{action:'reject',pkId:pk.pkId,requestId:'research-reverse-pk-reject',expectedVersion:x.store.getGaragePk(x.b).garagePk.version});x.room();
 const training=x.store.garageAction(x.a,{action:'train',instanceId:own,mode:'basic'}).training;before=x.snapshot();rejected(()=>x.start(),'GARAGE_TRAINING_ACTIVE');assert.equal(x.snapshot(),before);x.advance(60000);x.store.garageAction(x.a,{action:'finishTraining',trainingId:training.trainingId});const race=x.store.garageAction(x.a,{action:'startRace',instanceId:own,mode:'solo'}).race;before=x.snapshot();rejected(()=>x.start(),'GARAGE_RACE_ACTIVE');assert.equal(x.snapshot(),before);x.store.garageAction(x.a,{action:'abandonRace',raceId:race.raceId});
});

test('insufficient research inputs, missing actual apple car, market balance and resource caps are atomic',t=>{
 const x=fixture(t);x.starter();x.start();x.finish();let before=x.snapshot();rejected(()=>x.start(),'GARAGE_WRENCHES_REQUIRED');assert.equal(x.snapshot(),before);
 x.inspect(db=>{const row=db.prepare('SELECT data FROM garage_state WHERE account=?').get(x.a);const data=JSON.parse(row.data);data.wrenches=30;data.energy=499;db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(data),x.a);});before=x.snapshot();rejected(()=>x.start(),'GARAGE_ENERGY_REQUIRED');assert.equal(x.snapshot(),before);
 x.inspect(db=>{const data=JSON.parse(db.prepare('SELECT data FROM garage_state WHERE account=?').get(x.a).data);data.cars=[];db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(data),x.a);});before=x.snapshot();rejected(()=>x.start(),'GARAGE_WORKSHOP_CAR_REQUIRED');assert.equal(x.snapshot(),before);
 const opening=x.market();x.inspect(db=>{const profile=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(x.a).profile);profile.coins=0;db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),x.a);});before=x.snapshot();rejected(()=>x.buy('local-wrench',1,x.a,opening),'INSUFFICIENT_FUNDS');assert.equal(x.snapshot(),before);
 x.inspect(db=>{const profile=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(x.a).profile);profile.coins=3000;db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),x.a);const data=JSON.parse(db.prepare('SELECT data FROM garage_state WHERE account=?').get(x.a).data);data.energy=1000000;db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(data),x.a);});before=x.snapshot();rejected(()=>x.buy('local-energy',1,x.a,opening),'GARAGE_RESOURCE_LIMIT');assert.equal(x.snapshot(),before);
});

test('capacity policy blocks a new 60th-overflow car and preserves historical garages already above the cap',t=>{
 const x=fixture(t);x.starter();const fill=count=>x.inspect(db=>{const data=JSON.parse(db.prepare('SELECT data FROM garage_state WHERE account=?').get(x.a).data),first=data.cars[0];data.cars=Array.from({length:count},(_,i)=>({...first,instanceId:i===0?first.instanceId:'historical-car-'+i}));data.wrenches=30;data.energy=5000;db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(data),x.a);});
 fill(59);x.start();const done=x.finish();assert.equal(done.garage.cars.length,60);let before=x.snapshot();rejected(()=>x.start(),'GARAGE_WORKSHOP_CAPACITY');assert.equal(x.snapshot(),before);
 fill(61);before=x.snapshot();assert.equal(x.current().garage.cars.length,61);rejected(()=>x.start(),'GARAGE_WORKSHOP_CAPACITY');assert.equal(x.snapshot(),before,'new local policy never truncates saved legacy cars');
});

for(const failure of ['persist','hook'])test('completion '+failure+' failure rolls back output, completion, mission, profile, version and action receipt together',t=>{
 const x=fixture(t);x.pkToResearch();const job=x.start().workshop.activeResearch;x.advance(60000);const request=x.body({action:'finishResearch',jobId:job.jobId}),before=x.snapshot(),replacement=x.replacement({failPersist:failure==='persist',failHook:failure==='hook'});
 assert.throws(()=>replacement.garageWorkshopAction(x.a,request),new RegExp('isolated '+failure+' failure'));assert.equal(x.snapshot(),before);assert.equal(x.current().garage.cars.length,1);assert.equal(x.store.getMissions(x.a).missions.active.step,3);const done=x.store.garageWorkshopAction(x.a,request);assert.equal(done.garage.cars.length,2);assert.equal(x.store.getMissions(x.a).missions.active.step,4);
});

for(const failure of ['persist','hook'])test('market '+failure+' failure rolls back payment, resource, purchase receipt, mission and operation version',t=>{
 const x=fixture(t);x.pkToResearch();x.start();x.finish();const opening=x.market(),request=x.body({action:'buyMarket',offerId:'local-wrench',quantity:2,marketReceiptId:opening}),before=x.snapshot(),replacement=x.replacement({failPersist:failure==='persist',failHook:failure==='hook'});
 assert.throws(()=>replacement.garageWorkshopAction(x.a,request),new RegExp('isolated '+failure+' failure'));assert.equal(x.snapshot(),before);assert.equal(x.store.getMissions(x.a).missions.active.step,4);const done=x.store.garageWorkshopAction(x.a,request);assert.equal(done.purchase.totalPrice,2);assert.equal(x.store.getMissions(x.a).missions.active.status,'ready');
});

test('dedicated mission evidence rejects generic success, made-up/foreign jobs and corrupted same-database cost/output/completion evidence',t=>{
 const x=fixture(t);x.starter();x.starter(x.b);x.start();const completion=x.finish().researchCompletion;for(const action of ['carBuild','carMarket'])rejected(()=>x.store.recordTrustedAction(x.a,'specialAction',{action,receiptId:completion.receiptId,success:true}),'MISSION_EVIDENCE');
 for(const [account,payload]of [[x.a,{jobId:'made-up',receiptId:completion.receiptId}],[x.b,{jobId:completion.jobId,receiptId:completion.receiptId}],[x.a,{jobId:completion.jobId,receiptId:'made-up'}]])rejected(()=>x.store.recordTrustedAction(account,'carBuild',payload),'MISSION_EVIDENCE');
 const row=x.rows('garage_workshop_jobs')[0],saved=row.detail;for(const tamper of [d=>d.cost.wrenches=0,d=>d.inputSnapshot.energy=0,d=>d.afterCost.wrenches=99,d=>d.output.id='unknown',d=>d.researchCompletion.outputInstanceId='old-car',d=>d.startRequestId='made-up',d=>d.originalRecipe=[]]){const detail=JSON.parse(saved);tamper(detail);x.inspect(db=>db.prepare('UPDATE garage_workshop_jobs SET detail=? WHERE job_id=?').run(JSON.stringify(detail),row.job_id));rejected(()=>x.store.recordTrustedAction(x.a,'carBuild',{jobId:completion.jobId,receiptId:completion.receiptId}),'MISSION_EVIDENCE');}x.inspect(db=>db.prepare('UPDATE garage_workshop_jobs SET detail=? WHERE job_id=?').run(saved,row.job_id));assert.equal(x.store.recordTrustedAction(x.a,'carBuild',{jobId:completion.jobId,receiptId:completion.receiptId}).changed,false);
 const opening=x.market(),purchased=x.buy('local-wrench',2,x.a,opening).purchase;rejected(()=>x.store.recordTrustedAction(x.b,'carMarket',{receiptId:purchased.receiptId}),'MISSION_EVIDENCE');rejected(()=>x.store.recordTrustedAction(x.a,'carMarket',{receiptId:opening}),'MISSION_EVIDENCE');rejected(()=>x.store.recordTrustedAction(x.a,'carMarket',{receiptId:'made-up'}),'MISSION_EVIDENCE');const purchaseRow=x.rows('garage_market_purchases')[0];for(const tamper of [d=>d.totalPrice=0,d=>d.unitPrice=999999,d=>d.coinsAfter=d.coinsBefore,d=>d.amount=0,d=>d.marketReceiptId='made-up',d=>d.missionMode='open']){const detail=JSON.parse(purchaseRow.detail);tamper(detail);x.inspect(db=>db.prepare('UPDATE garage_market_purchases SET detail=? WHERE receipt_id=?').run(JSON.stringify(detail),purchaseRow.receipt_id));rejected(()=>x.store.recordTrustedAction(x.a,'carMarket',{receiptId:purchased.receiptId}),'MISSION_EVIDENCE');}x.inspect(db=>db.prepare('UPDATE garage_market_purchases SET detail=? WHERE receipt_id=?').run(purchaseRow.detail,purchaseRow.receipt_id));assert.equal(x.store.recordTrustedAction(x.a,'carMarket',{receiptId:purchased.receiptId}).changed,false);
});

async function concurrent(x,bodies,time=x.now()){
 const code=`const {parentPort,workerData}=require('node:worker_threads');let now=workerData.time;import(workerData.module).then(({createStore})=>{const store=createStore({filename:workerData.filename,now:()=>now});parentPort.postMessage({ready:true});parentPort.once('message',({body,time})=>{now=time;try{const result=store.garageWorkshopAction(workerData.account,body);parentPort.postMessage({result});}catch(error){parentPort.postMessage({error:{code:error.code,message:error.message}});}finally{store.close();parentPort.close();}});}).catch(error=>{parentPort.postMessage({error:{message:error.message}});parentPort.close();});`;
 const workers=bodies.map(()=>new Worker(code,{eval:true,workerData:{module:new URL('../server/store.mjs',import.meta.url).href,filename:x.filename,account:x.a,time}}));
 try{await Promise.all(workers.map(worker=>new Promise((resolve,reject)=>{worker.once('error',reject);worker.once('message',value=>value.ready?resolve():reject(Error(value.error?.message||'worker failed')));})));return await Promise.all(workers.map((worker,index)=>new Promise((resolve,reject)=>{worker.once('error',reject);worker.once('message',resolve);worker.postMessage({body:bodies[index],time});})));}finally{await Promise.all(workers.map(worker=>worker.terminate()));}
}

test('two real concurrent SQLite connections serialize competing starts, one completion and exact idempotent replay',async t=>{
 const x=fixture(t);x.starter();const first=x.body({action:'startResearch',recipeId:'local-apple-car'}),second={...first,requestId:'parallel-research-second'};const starts=await concurrent(x,[first,second]);assert.equal(starts.filter(r=>r.result).length,1);assert.equal(starts.filter(r=>r.error?.code==='GARAGE_WORKSHOP_STALE').length,1);assert.equal(x.rows('garage_workshop_jobs').length,1);assert.equal(x.current().garage.wrenches,0);assert.equal(x.current().garage.energy,4500);
 const job=x.current().workshop.activeResearch;x.advance(60000);const finish=x.body({action:'finishResearch',jobId:job.jobId}),done=await concurrent(x,[finish,finish]);assert.equal(done.filter(r=>r.result).length,2);assert.equal(done.filter(r=>r.result.replayed).length,1);assert.equal(x.rows('garage_workshop_completions').length,1);assert.equal(x.current().garage.cars.length,2);assert.equal(done[0].result.researchCompletion.outputInstanceId,done[1].result.researchCompletion.outputInstanceId);
});

function showcaseOrder(x,marketReceiptId,overrides={}){
 return x.body({action:'buyShowcase',requestId:randomUUID(),marketReceiptId,offerId:'42000032',server:1,
  price:1,currency:'crystals',walletRevision:x.current().boxCrystals.revision,...overrides});
}
const payWings=(x,body)=>x.store.garageWorkshopAction(x.a,body,{sessionId:'browser'});
const crystals=(x,n=1)=>x.store.exchangeBoxCrystals(x.a,{coinsPerCrystal:1000,requestId:randomUUID(),quantity:n});

test('车车商城梦想翅膀用真实盒晶购买，回执对应任务和背包，跨设备及重开只扣一次',t=>{
 const x=fixture(t);x.pkToResearch();x.start();x.finish();
 const opening=x.market(),paid=crystals(x,2),body=showcaseOrder(x,opening),before=x.current();
 assert.equal(before.catalog.showcase[0].originalPrice,null);
 assert.equal(before.boxCrystals.balance,2);
 const result=payWings(x,body);
 assert.equal(result.purchase.offerId,'42000032');
 assert.equal(result.purchase.currency,'crystals');
 assert.equal(result.purchase.walletRevision,paid.boxCrystals.revision+1);
 assert.deepEqual([result.purchase.balanceBefore,result.purchase.balanceAfter,result.boxCrystals.balance],[2,1,1]);
 assert.equal(result.profile.coins,before.profile.coins);
 assert.equal(result.garage.energy,before.garage.energy);
 assert.equal(result.garage.charmCase.owned.at(-1),'42000032');
 assert.equal(result.garage.charmCase.guaranteed,before.garage.charmCase.guaranteed);
 assert.equal(result.garage.cars[0].charmId,undefined);
 assert.equal(x.store.getBackpack(x.a).book.stock.paint.at(-1).id,'42000032');
 assert.equal(x.store.getMissions(x.a).missions.active.status,'ready');
 const id=result.purchase.receiptId;
 assert.equal(x.rows('box_crystal_shop_receipts')[0].id,id);
 assert.equal(x.rows('garage_market_purchases')[0].receipt_id,id);
 x.reopen();
 const replay=payWings(x,body);
 assert.equal(replay.replayed,true);assert.equal(replay.purchase.receiptId,id);
 rejected(()=>payWings(x,showcaseOrder(x,opening)),'GARAGE_SHOWCASE_OWNED');
 assert.equal(x.store.getBoxCrystals(x.a).boxCrystals.balance,1);
 assert.equal(x.rows('box_crystal_shop_receipts').length,1);
 const car=x.current().garage.cars[0];
 x.store.garageAction(x.a,{action:'fitCharm',charmId:'42000032',instanceId:car.instanceId,version:0},{sessionId:'browser'});
 assert.equal(x.store.getBackpack(x.a).book.vehicle.charmId,'42000032');
});

test('禁止静默兑币、冒领、旧钱包和旧市场报价，失败不消耗或赠送车饰',t=>{
 const x=fixture(t);x.starter();
 const first=x.market(),body=showcaseOrder(x,first),before=x.snapshot();
 rejected(()=>payWings(x,body),'BOX_CRYSTAL_INSUFFICIENT');
 rejected(()=>payWings(x,{...body,quantity:2}),'GARAGE_WORKSHOP_FIELDS');
 rejected(()=>payWings(x,{...body,offerId:'60015'}),'GARAGE_SHOWCASE_FIELDS');
 rejected(()=>payWings(x,{...body,price:0}),'GARAGE_SHOWCASE_PRICE');
 rejected(()=>payWings(x,{...body,currency:'coins'}),'GARAGE_SHOWCASE_PRICE');
 rejected(()=>payWings(x,{...body,server:2}),'GARAGE_FRIEND_ROOM');
 rejected(()=>x.store.garageWorkshopAction(x.a,body),'GARAGE_FRIEND_ROOM');
 assert.equal(x.snapshot(),before);
 const exchange=crystals(x);
 rejected(()=>payWings(x,body),'GARAGE_SHOWCASE_BALANCE');
 const opening=x.market(),fresh=showcaseOrder(x,opening);
 rejected(()=>payWings(x,{...fresh,marketReceiptId:first}),'GARAGE_MARKET_OPEN_REQUIRED');
 rejected(()=>payWings(x,{...fresh,requestId:exchange.receipt.requestId}),'BOX_CRYSTAL_REQUEST_REUSED');
 assert.deepEqual(x.current().garage.charmCase.owned,[]);
 assert.equal(x.current().boxCrystals.balance,1);
 assert.equal(x.rows('garage_market_purchases').length,0);
});

test('付款后写市场回执失败，盒晶、收藏、任务和订单一起回滚',t=>{
 const x=fixture(t);x.starter();crystals(x);
 const body=showcaseOrder(x,x.market()),before=x.snapshot();
 x.inspect(db=>db.exec("CREATE TRIGGER stop_showcase_order BEFORE INSERT ON garage_market_purchases BEGIN SELECT RAISE(ABORT,'isolated-market'); END;"));
 assert.throws(()=>payWings(x,body),/isolated-market/);
 assert.equal(x.snapshot(),before);
 assert.equal(x.rows('box_crystal_shop_receipts').length,0);
 assert.equal(x.current().boxCrystals.balance,1);
 x.inspect(db=>db.exec('DROP TRIGGER stop_showcase_order'));
 assert.equal(payWings(x,body).boxCrystals.balance,0);
});

function machines(t){
 const x=fixture(t),context={sessionId:'device-room'};
 const post=body=>x.store.garageWorkshopAction(x.a,body,context);
 const action=params=>post(x.body({server:1,...params}));
 const read=()=>x.current().garage;
 const own=params=>x.store.garageAction(x.a,params,context);
 const offer=(offerId,previousId=null)=>({action:'buyMachine',offerId,previousId,
  marketReceiptId:x.current().workshop.marketOpenReceiptId,server:1,expectedEnergy:read().energy});
 const edit=fn=>x.inspect(db=>{
  const data=JSON.parse(db.prepare('SELECT data FROM garage_state WHERE account=?').get(x.a).data);
  fn(data);db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(data),x.a);
 });
 const take=k=>{
  const {id,readyAt}=read().machines[k];
  return {action:'collectMachine',deviceId:id,readyAt,server:1};
 };
 return {x,post,action,read,own,offer,edit,take};
}

test('十类设备各三档，保留前两件旧设备的解锁与专属任务，升级价和产量逐档递增',t=>{
 const {x,read,action,own,edit,offer,take}=machines(t);
 x.starter();x.market();
 edit(d=>{d.xp=5000;d.energy=100000;});
 own({action:'installToolbox'});own({action:'unlockTire'});
 const list=x.current().catalog.machines;
 assert.equal(list.length,10);assert.equal(new Set(list.flatMap(g=>g.tiers.map(s=>s.id))).size,30);
 for(const group of list){
  const [first,second,third]=group.tiers;
  const prev=read().machines[group.kind];
  if(group.kind==='tire'){
   rejected(()=>action(offer(second.id,first.id)),'GARAGE_MACHINE_COLLECT');
   own({action:'collectTire'});
  }
  if(!prev)action(offer(first.id));
  assert.equal(read().machines[group.kind].id,first.id);
  const due=read().machines[group.kind].readyAt;
  for(const [old,next] of [[first,second],[second,third]]){
   assert.ok(next.price>old.price&&next.energy>old.energy&&next.garageXp>old.garageXp);
   const before=read(),done=action(offer(next.id,old.id));
   assert.equal(done.purchase.totalPrice,next.price);assert.equal(done.garage.energy,before.energy-next.price);
   assert.equal(done.garage.machines[group.kind].id,next.id);
   assert.equal(done.garage.machines[group.kind].readyAt,due);
   rejected(()=>action(offer(next.id,old.id)),'GARAGE_MACHINE_CHANGED');
  }
  rejected(()=>action(offer(second.id,third.id)),'GARAGE_MACHINE_CHANGED');
 }
 assert.equal(x.current().workshop.marketPurchases.length,28);
 assert.equal(read().equipment.id,'garage-repair-3');assert.equal(read().tire.id,'garage-tire-3');
 rejected(()=>own({action:'collectEnergy'}),'GARAGE_MACHINE_CHANGED');
 rejected(()=>own({action:'collectTire'}),'GARAGE_MACHINE_CHANGED');
 x.reopen();x.advance(300000);
 assert.equal(Object.keys(read().machines).length,10);
 assert.equal(action(take('fire')).garage.tasks.active.progress,0);
 const repair=take('repair');delete repair.server;
 assert.equal(own(repair).garage.tasks.active.progress,1);
 own({action:'claimTask',taskId:read().tasks.active.id});
 assert.equal(action(take('tire')).garage.tasks.active.progress,1);
 own({action:'claimTask',taskId:read().tasks.active.id});
 for(const k of ['air','wash','rest','paint','lift']){
  const row=take(k),before=read(),done=action(row);
  assert.equal(done.garage.energy,before.energy+done.production.energy);
  assert.equal(done.garage.xp,before.xp+done.production.garageXp);
  assert.equal(done.garage.wrenches,before.wrenches+done.production.wrenches);
  rejected(()=>action(row),'GARAGE_MACHINE_CHANGED');
 }
 assert.equal(read().tasks.active.progress,5);
});

test('市场设备报价只在本人车库有效，不可跳档、重复、跨站台或伪报旧设备和能量',t=>{
 const {x,read,post,action,edit,offer}=machines(t);
 x.market();const base=offer('garage-fire-1');
 rejected(()=>action(base),'GARAGE_GIFT_REQUIRED');x.starter();
 rejected(()=>action({...base,server:2}),'GARAGE_FRIEND_ROOM');
 rejected(()=>action({...base,price:0}),'GARAGE_WORKSHOP_FIELDS');
 rejected(()=>action(offer('simpleToolbox')),'GARAGE_MACHINE_ITEM');
 rejected(()=>action(offer('garage-paint-1')),'GARAGE_MACHINE_LEVEL');
 rejected(()=>action(offer('garage-fire-2')),'GARAGE_MACHINE_CHANGED');
 rejected(()=>action(offer('garage-fire-1','simpleToolbox')),'GARAGE_MACHINE_CHANGED');
 x.market();rejected(()=>action(base),'GARAGE_MARKET_OPEN_REQUIRED');
 const fresh=offer('garage-fire-1');edit(d=>d.energy=299);
 rejected(()=>action(fresh),'GARAGE_MACHINE_BALANCE');
 rejected(()=>action(offer('garage-fire-1')),'GARAGE_MACHINE_ENERGY');
 assert.equal(read().energy,299);assert.equal(read().machines.fire,undefined);
 edit(d=>d.energy=300);
 const body=x.body(offer('garage-fire-1')),before=x.snapshot();
 x.room(x.a,x.b);rejected(()=>post(body),'GARAGE_WORKSHOP_READ_ONLY');x.room();
 assert.equal(read().energy,300);
 const paid=post(body);
 assert.equal(paid.garage.energy,0);assert.notEqual(x.snapshot(),before);
 assert.equal(post(body).replayed,true);assert.equal(x.current().workshop.marketPurchases.length,1);
 rejected(()=>action(fresh),'GARAGE_MACHINE_CHANGED');
 assert.equal(read().energy,0);assert.equal(x.current().profile.coins,3000);
});

test('设备开窗和取消不推进 1010，扣能量安装才计一次，写入失败随购买回滚',t=>{
 const {x,post,offer,read}=machines(t);
 x.pkToResearch();x.start();x.finish();x.market();
 assert.equal(x.store.getMissions(x.a).missions.active.step,4);
 const body=x.body(offer('garage-fire-1')),before=x.snapshot();
 x.inspect(db=>db.exec("CREATE TRIGGER stop_machine_receipt BEFORE INSERT ON garage_workshop_actions BEGIN SELECT RAISE(ABORT,'machine write failed'); END"));
 assert.throws(()=>post(body),/machine write failed/);
 x.inspect(db=>db.exec('DROP TRIGGER stop_machine_receipt'));
 assert.equal(x.snapshot(),before);
 const paid=post(body);assert.equal(paid.garage.energy,4200);
 assert.equal(x.store.getMissions(x.a).missions.active.status,'ready');
 assert.equal(post(body).replayed,true);assert.equal(read().energy,4200);
 assert.equal(x.rows('mission_receipts').filter(row=>row.kind==='carMarket').length,1);
 const claimed=x.store.missionAction(x.a,{action:'claim',missionId:'1010'});
 assert.equal(claimed.reward.coins,70);
});

test('设备到点收取、无扳手及满仓保留产出，重开和丢失回执不会多收',t=>{
 const {x,read,action,post,offer,take,edit,own}=machines(t);
 x.starter();x.market();action(offer('garage-fire-1'));
 const collect=take('fire');
 x.advance(59999);
 rejected(()=>action(collect),'GARAGE_MACHINE_WAIT');
 rejected(()=>action({...collect,amount:99}),'GARAGE_WORKSHOP_FIELDS');
 rejected(()=>action({...collect,readyAt:0}),'GARAGE_MACHINE_CHANGED');
 rejected(()=>action({...collect,server:2}),'GARAGE_FRIEND_ROOM');
 x.advance(1);edit(d=>{d.xp=100;d.wrenches=0;});
 rejected(()=>action(collect),'GARAGE_MACHINE_WRENCH');
 rejected(()=>action(offer('garage-fire-2','garage-fire-1')),'GARAGE_MACHINE_COLLECT');
 const body=x.body(collect);
 edit(d=>{d.energy=999995;d.wrenches=1;});
 rejected(()=>post(body),'GARAGE_MACHINE_FULL');
 assert.equal(read().machines.fire.readyAt,collect.readyAt);
 edit(d=>{d.energy=999994;d.wrenches=1000000;});
 x.reopen();
 const done=post(body);
 assert.equal(done.garage.energy,1000000);assert.equal(done.production.wrenches,0);
 assert.equal(done.garage.xp,101);assert.equal(post(body).replayed,true);
 const old={...collect};delete old.server;
 rejected(()=>own(old),'GARAGE_MACHINE_CHANGED');
 assert.equal(read().xp,101);
});

function unlockPig(x){
 const garage=(action,fields={})=>x.store.garageAction(x.a,{action,...fields},{sessionId:'shop'});
 garage('installToolbox');x.advance(60000);garage('collectEnergy');
 garage('claimTask',{taskId:'garage-first-output'});
 return garage;
}
const pigOrder=(x,open,extra={})=>showcaseOrder(x,open,{offerId:'41000005',...extra});

test('飞天小猪车 · 从收工具箱升二级到独立购车，实扣一盒晶，选车、车饰、改装和拉力赛使用同一实例',t=>{
 const x=fixture(t),starter=x.starter();
 crystals(x,2);const open=x.market();
 rejected(()=>payWings(x,pigOrder(x,open)),'GARAGE_SHOWCASE_LEVEL');
 const garage=unlockPig(x),order=pigOrder(x,open);
 const before=x.current(),result=payWings(x,order),id=result.purchase.instanceId;
 assert.equal(result.purchase.offerId,'41000005');
 assert.equal(result.boxCrystals.balance,1);assert.equal(result.profile.coins,before.profile.coins);
 assert.equal(result.garage.energy,before.garage.energy);
 assert.equal(result.garage.selectedCarId,starter);
 const pig=result.garage.cars.find(c=>c.instanceId===id);
 assert.equal(pig.name,'飞天小猪车');assert.equal(pig.level,1);assert.equal(pig.series,'动物系列');
 assert.match(pig.image,/classic\/41000005-v1.svg$/);
 assert.ok(result.garage.tuning.some(row=>row.instanceId===id));
 assert.equal(result.garage.charmCase.owned.length,0);
 assert.equal(x.rows('box_crystal_shop_receipts')[0].id,result.purchase.receiptId);
 x.reopen();assert.ok(payWings(x,order).replayed);
 rejected(()=>payWings(x,pigOrder(x,open)),'GARAGE_SHOWCASE_OWNED');
 rejected(()=>garage('exchangeCar',{carId:'41000005',scoops:0,energy:0}),'GARAGE_EXCHANGE_TERMS');
 assert.equal(x.current().garage.cars.length,2);
 payWings(x,showcaseOrder(x,open));
 garage('selectCar',{instanceId:id});
 garage('fitCharm',{instanceId:id,charmId:'42000032',version:0});
 const book=x.store.getBackpack(x.a).book.vehicle;
 assert.equal(book.charmId,'42000032');assert.equal(book.name,pig.name);assert.equal(book.image,pig.image);
 const race=garage('startStation',{instanceId:id,stop:1,previousRaceId:null}).race;
 assert.equal(race.racers[2].name,pig.name);x.advance(40000);
 const done=garage('finishRace',{raceId:race.raceId});
 assert.equal(done.garage.cars[0].xp,0);assert.equal(done.garage.cars[1].xp,done.race.reward.xp);
 assert.equal(x.current().boxCrystals.balance,0);assert.equal(x.rows('box_crystal_shop_receipts').length,2);
});

test('购车 · 必须实际入库才推进 1010，支付后记录失败不会丢盒晶或留下幽灵车辆',t=>{
 const x=fixture(t);x.pkToResearch();x.start();x.finish();unlockPig(x);crystals(x);
 const order=pigOrder(x,x.market()),before=x.snapshot();
 x.inspect(db=>db.exec("CREATE TRIGGER stop_car_insert BEFORE INSERT ON garage_market_purchases BEGIN SELECT RAISE(ABORT,'car order failed'); END"));
 assert.throws(()=>payWings(x,order),/car order failed/);
 x.inspect(db=>db.exec('DROP TRIGGER stop_car_insert'));
 assert.equal(x.snapshot(),before);assert.equal(x.current().boxCrystals.balance,1);
 assert.equal(x.rows('box_crystal_shop_receipts').length,0);
 assert.equal(x.current().garage.cars.some(c=>c.id==='41000005'),false);
 assert.equal(x.store.getMissions(x.a).missions.active.step,4);
 const paid=payWings(x,order);
 assert.equal(x.store.getMissions(x.a).missions.active.status,'ready');
 assert.equal(x.rows('mission_receipts').filter(r=>r.kind==='carMarket').length,1);
 assert.equal(paid.garage.cars.filter(c=>c.instanceId===paid.purchase.instanceId).length,1);
 assert.equal(x.current().boxCrystals.balance,0);
});

test('购车 · 满车库、训练中、空钱包、无礼包、过期报价或伪造车型均不能生成车辆',t=>{
 const {x,edit,read}=machines(t);
 const open=x.market();
 rejected(()=>payWings(x,pigOrder(x,open)),'GARAGE_GIFT_REQUIRED');
 const id=x.starter(),garage=unlockPig(x);
 rejected(()=>payWings(x,pigOrder(x,open)),'BOX_CRYSTAL_INSUFFICIENT');
 const stale=pigOrder(x,open);crystals(x);
 rejected(()=>payWings(x,stale),'GARAGE_SHOWCASE_BALANCE');
 rejected(()=>payWings(x,pigOrder(x,open,{offerId:'41000001'})),'GARAGE_SHOWCASE_FIELDS');
 rejected(()=>payWings(x,pigOrder(x,open,{price:0})),'GARAGE_SHOWCASE_PRICE');
 garage('train',{instanceId:id,mode:'basic'});
 rejected(()=>payWings(x,pigOrder(x,open)),'GARAGE_TRAINING_ACTIVE');
 x.advance(60000);garage('finishTraining',{trainingId:read().training.trainingId});
 edit(d=>{d.cars=Array.from({length:60},(_,i)=>({...d.cars[0],instanceId:'in-'+i}));d.selectedCarId=d.cars[0].instanceId;});
 rejected(()=>payWings(x,pigOrder(x,open)),'GARAGE_CAR_LIMIT');
 assert.equal(read().cars.length,60);assert.equal(x.current().boxCrystals.balance,1);
 assert.equal(x.rows('garage_market_purchases').length,0);
});

function startDuo(x){
 x.pkToResearch();
 const own=x.current().garage.cars[0],host=x.current(x.b).garage.cars[0];
 const pair=x.body({action:'startPair',recipeId:'garage-pair-v1',server:1,owner:x.b,hostCarId:host.instanceId,instanceId:own.instanceId});
 x.room(x.a,x.b);const job=payWings(x,pair).pairResearch.activeResearch;x.room();
 return job;
}
function rushOrder(x,job,overrides={}){
 return x.body({action:'rushPair',jobId:job.jobId,requestId:randomUUID(),server:1,currency:'crystals',
  price:Math.ceil((job.readyAt-x.now())/60000),walletRevision:x.current().boxCrystals.revision,...overrides});
}

test('快速完成双车 · 原定结果不变，真实任务 1010 只推进研发，收据与合作能量只结一次',t=>{
 const x=fixture(t),job=startDuo(x),output=JSON.parse(x.rows('garage_workshop_jobs')[0].detail).output;
 x.advance(18*60000);crystals(x,2);
 const body=rushOrder(x,job),before=x.current(),done=payWings(x,body),bill=done.researchCompletion.rush;
 assert.equal(bill.price,2);assert.equal(bill.balanceBefore,2);assert.equal(bill.balanceAfter,0);
 assert.equal(bill.originalReadyAt,job.readyAt);assert.equal(bill.requestId,body.requestId);
 assert.equal(bill.receiptId,x.rows('box_crystal_shop_receipts')[0].id);
 assert.equal(done.boxCrystals.balance,0);assert.equal(done.profile.coins,before.profile.coins);
 assert.equal(done.garage.energy,before.garage.energy);
 assert.equal(done.garage.cars[1].id,output.id);assert.equal(done.garage.cars[1].xp,output.xp);
 assert.equal(done.workshop.researchHistory[0].readyAt,x.now());assert.equal(done.workshop.activeResearch,null);
 assert.equal(x.store.getMissions(x.a).missions.active.step,4);
 assert.equal(x.rows('garage_partner_energy').length,1);assert.equal(x.rows('garage_market_purchases').length,0);
 assert.equal(x.rows('mall_point_awards').length,0);
 x.reopen();x.room();
 assert.deepEqual(x.current().workshop.researchHistory[0].researchCompletion.rush,bill);
 assert.equal(payWings(x,body).replayed,true);
 rejected(()=>payWings(x,rushOrder(x,job)),'GARAGE_WORKSHOP_COMPLETED');
 assert.equal(x.rows('box_crystal_shop_receipts').length,1);assert.equal(x.current().garage.cars.length,2);
});

test('快速完成双车 · 19 分钟报价、整数边界、余额变动和免费到时，拒绝错价后不代扣',t=>{
 const x=fixture(t),job=startDuo(x);x.advance(60000);
 const at19=rushOrder(x,job);assert.equal(at19.price,19);
 rejected(()=>payWings(x,at19),'BOX_CRYSTAL_INSUFFICIENT');
 rejected(()=>payWings(x,{...at19,price:18}),'GARAGE_RUSH_PRICE');
 x.advance(17*60000+59999);
 const last=rushOrder(x,job);assert.equal(last.price,2);crystals(x,2);
 rejected(()=>payWings(x,last),'GARAGE_RUSH_CHANGED');
 const order=rushOrder(x,job);x.advance(1);
 rejected(()=>payWings(x,order),'GARAGE_RUSH_PRICE');
 const one=rushOrder(x,job);assert.equal(one.price,1);
 x.advance(60000);rejected(()=>payWings(x,one),'GARAGE_RUSH_READY');
 assert.equal(x.current().boxCrystals.balance,2);assert.equal(x.rows('box_crystal_shop_receipts').length,0);
 const done=payWings(x,x.body({action:'finishResearch',jobId:job.jobId}));
 assert.equal(done.researchCompletion.rush,undefined);assert.equal(done.garage.cars.length,2);
});

test('快速完成双车 · 错站、访客、过期版本、伪造参数、非双车均不扣盒晶',t=>{
 const x=fixture(t),job=startDuo(x);x.advance(1199999);crystals(x);
 const order=rushOrder(x,job),before=x.snapshot();
 for(const [fields,code] of [[{price:0},'GARAGE_RUSH_QUOTE'],[{walletRevision:-1},'GARAGE_RUSH_QUOTE'],
  [{currency:'coins'},'GARAGE_RUSH_QUOTE'],[{amount:0},'GARAGE_WORKSHOP_FIELDS'],
  [{requestId:'invalid-uuid'},'BOX_CRYSTAL_REQUEST_ID'],[{server:2},'GARAGE_FRIEND_ROOM'],
  [{jobId:'wrong'},'GARAGE_WORKSHOP_NOT_FOUND'],[{expectedVersion:0},'GARAGE_WORKSHOP_STALE']])
  rejected(()=>payWings(x,{...order,...fields}),code);
 rejected(()=>x.store.garageWorkshopAction(x.a,order),'GARAGE_FRIEND_ROOM');
 assert.equal(x.snapshot(),before);
 x.room(x.a,x.b);rejected(()=>payWings(x,order),'GARAGE_WORKSHOP_READ_ONLY');x.room();
 assert.equal(payWings(x,order).researchCompletion.rush.price,1);
 const y=fixture(t);y.starter();crystals(y);const other=y.start().workshop.activeResearch;y.advance(1);
 rejected(()=>payWings(y,rushOrder(y,other)),'GARAGE_RUSH_UNAVAILABLE');
 assert.equal(y.current().boxCrystals.balance,1);
});

test('快速完成双车 · 扣款后写车或回执失败时整批回滚，允许同单安全重试',t=>{
 const x=fixture(t),job=startDuo(x);x.advance(1195000);crystals(x);
 const order=rushOrder(x,job),before=x.snapshot();
 x.inspect(db=>db.exec("CREATE TRIGGER rush_fail BEFORE INSERT ON garage_workshop_completions BEGIN SELECT RAISE(ABORT,'rush fail'); END"));
 assert.throws(()=>payWings(x,order),/rush fail/);
 assert.equal(x.snapshot(),before);assert.equal(x.current().boxCrystals.balance,1);
 assert.equal(x.rows('box_crystal_shop_receipts').length,0);assert.equal(x.rows('garage_partner_energy').length,0);
 x.inspect(db=>db.exec("DROP TRIGGER rush_fail"));
 assert.equal(payWings(x,order).boxCrystals.balance,0);
});

test('车位卡 · 任务 1010 只以真实开窗、能量扣款及已开放车位为据',async t=>{
 const x=fixture(t);x.pkToResearch();x.start();x.finish();
 const {garageXpForLevel}=await import('../server/garage-catalog.mjs');
 const active=()=>x.store.getMissions(x.a).missions.active;
 x.inspect(db=>db.prepare("UPDATE garage_state SET data=json_set(data,'$.xp',?,'$.energy',5000) WHERE account=?")
   .run(garageXpForLevel(20),x.a));
 const open=x.market(),body=x.body({action:'buyParkingCard',marketReceiptId:open,offerId:'parking-green',server:1,
  confirmed:true,price:2000,currency:'energy',parkingVersion:0,expectedEnergy:5000});
 assert.equal(active().step,4);
 x.inspect(db=>db.exec(`CREATE TRIGGER ignore_space BEFORE INSERT ON garage_market_purchases
  BEGIN UPDATE garage_state SET data=json_remove(data,'$.parkingCards.green') WHERE account=NEW.account; END`));
 const before=x.snapshot();
 rejected(()=>payWings(x,body),'MISSION_EVIDENCE');assert.equal(x.snapshot(),before);
 x.inspect(db=>db.exec('DROP TRIGGER ignore_space'));
 const result=payWings(x,body);
 assert.equal(result.purchase.space,5);assert.equal(result.garage.energy,3000);
 assert.equal(active().status,'ready');assert.equal(payWings(x,body).replayed,true);
 assert.equal(x.current().garage.energy,3000);assert.equal(x.rows('garage_market_purchases').length,1);
});

test('退役 · 小猪车与梦想翅膀分别记账，重开仍保留购买记录和车饰，不可从旧单召回',t=>{
 const x=fixture(t),starter=x.starter();
 crystals(x,3);const open=x.market(),garage=unlockPig(x);
 const purchase=pigOrder(x,open),id=payWings(x,purchase).purchase.instanceId;
 payWings(x,showcaseOrder(x,open));
 garage('selectCar',{instanceId:id});garage('fitCharm',{instanceId:id,charmId:'42000032',version:0});
 const before=x.current(),g=before.garage;
 const fields={ticket:g.retirement.tickets[g.cars.findIndex(c=>c.instanceId===id)],version:g.parking.version,
  instanceId:id,nextId:starter,requestId:randomUUID(),server:1,confirmed:true};
 const done=garage('retireCar',fields);
 assert.equal(done.retired.instanceId,id);assert.equal(done.garage.selectedCarId,starter);
 assert.deepEqual(done.garage.retirement.spent,['41000005']);
 assert.deepEqual(done.garage.charmCase.owned,['42000032']);
 assert.deepEqual(x.current().boxCrystals,before.boxCrystals);
 x.reopen();const stored=x.current();
 assert.deepEqual(stored.garage.retirement.last,done.retired);
 assert.deepEqual(stored.workshop.marketPurchases,before.workshop.marketPurchases);
 assert.equal(garage('retireCar',fields).replayed,true);
 assert.equal(payWings(x,purchase).replayed,true);
 rejected(()=>payWings(x,pigOrder(x,open)),'GARAGE_SHOWCASE_OWNED');
 assert.deepEqual(x.current().garage.cars.map(c=>c.instanceId),[starter]);
 assert.equal(x.rows('box_crystal_shop_receipts').length,2);
 assert.equal(x.rows('garage_retirements').length,1);
 assert.deepEqual(x.current().boxCrystals,before.boxCrystals);
});

test('雪小鸭 · 任务 1010 核实购车入库和能量变化，重传不再扣费或推进',t=>{
 const x=fixture(t);x.pkToResearch();x.start();x.finish();
 const progress=()=>x.store.getMissions(x.a).missions.active;
 const opening=x.market(),old=x.current().garage,energy=old.energy;
 const body=x.body({action:'buySnow',marketReceiptId:opening,offerId:'41000041',server:1,
  confirmed:true,price:1000,currency:'energy',expectedEnergy:energy});
 assert.equal(progress().step,4);
 for(const update of ["json_remove(data,'$.cars[#-1]')","json_set(data,'$.energy',json_extract(data,'$.energy')+1)"]){
  x.inspect(db=>db.exec("CREATE TRIGGER check_duck BEFORE INSERT ON garage_market_purchases "+
   "BEGIN UPDATE garage_state SET data="+update+" WHERE account=NEW.account; END"));
  const before=x.snapshot();
  rejected(()=>payWings(x,body),'MISSION_EVIDENCE');assert.equal(x.snapshot(),before);
  x.inspect(db=>db.exec('DROP TRIGGER check_duck'));
 }
 const result=payWings(x,body);
 assert.equal(result.garage.cars.at(-1).instanceId,result.purchase.instanceId);
 assert.equal(result.garage.cars.at(-1).id,'41000041');
 assert.equal(result.garage.selectedCarId,old.selectedCarId);
 assert.equal(progress().status,'ready');x.reopen();
 assert.equal(payWings(x,body).replayed,true);
 assert.equal(x.current().garage.energy,energy-1000);
 assert.equal(x.rows('garage_market_purchases').length,1);
 assert.equal(x.rows('mission_receipts').filter(row=>row.kind==='carMarket').length,1);
});
test('六车研发 · 加速只收所选订单，保留另一辆的时钟、任务和合作份额',t=>{
 const x=fixture(t),first=startDuo(x);
 x.advance(1000);
 const more=x.body({action:'startPair',recipeId:'garage-pair-v1',server:1,owner:x.b,
  hostCarId:first.pair.hostCarId,instanceId:first.pair.instanceId,expectedActive:1});
 x.room(x.a,x.b);
 const second=payWings(x,more).pairResearch.activeResearch;
 x.room();x.advance(18*60000);crystals(x,3);
 const order=rushOrder(x,first),result=payWings(x,order);
 assert.equal(result.researchCompletion.jobId,first.jobId);
 assert.equal(result.researchCompletion.rush.price,2);
 assert.equal(result.boxCrystals.balance,1);assert.equal(payWings(x,order).replayed,true);
 assert.equal(result.workshop.activeResearch.jobId,second.jobId);
 assert.equal(result.garage.newCar.readyAt,second.readyAt);
 assert.equal(result.workshop.researchQueue.length,1);
 assert.equal(x.store.getMissions(x.a).missions.active.step,4);
 x.advance(120000);
 const next=payWings(x,x.body({action:'finishResearch',jobId:second.jobId}));
 assert.equal(next.researchCompletion.jobId,second.jobId);assert.equal(next.boxCrystals.balance,1);
 assert.equal(next.workshop.researchQueue.length,0);assert.equal(next.workshop.researchHistory.length,2);
 assert.equal(x.current(x.b).workshop.partnerEnergy.pending,2);
});
