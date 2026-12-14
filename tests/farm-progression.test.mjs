import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {hashPassword} from '../server/auth.mjs';
import {FARM_CHALLENGES,FARM_TASKS,createFarmProgressStore} from '../server/farm-progress-store.mjs';
import {FARM_SUNLIGHT_RULES as SUN} from '../server/farm-sunlight-store.mjs';
const cotton='22000001',strawberry='22000002';let passwordHash;
async function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'farm-progression-')),filename=join(dir,'world.sqlite');let time=2000000000000,id=6430000,store;const stores=[];
  const open=()=>{const s=createStore({filename,now:()=>time,accountNumber:()=>String(++id)});stores.push(s);return s;};store=open();passwordHash??=await hashPassword('farm-progress-fixture-12345');
  function user(name='农场成长盒子'){const account=store.createUser({name,passwordHash}).account;store.savePosition(account,{scene:'farm',x:512,y:420,visitOwner:''});store.getFarm(account);return account;}
  function inspect(fn){const db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON');try{return fn(db);}finally{db.close();}}
  function patchFarm(account,fn){store.getFarm(account);inspect(db=>{const farm=JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(account).data);fn(farm);db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(farm),account);});}
  function patchProfile(account,fn){inspect(db=>{const profile=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile);fn(profile);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),account);});}
  const snapshot=()=>inspect(db=>JSON.stringify(['users','farms','farm_receipts','farm_task_sows','farm_task_events','farm_challenge_events','farm_task_claims','farm_sunlight_drops','farm_water_purchases'].map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()])));
  const claim=(account,index)=>store.farmAction(account,{action:'claimTask',taskId:FARM_TASKS[index].id});
  function plant(account,cropId,quantity=4){store.farmAction(account,{action:'buy',cropId,quantity});for(let plot=0;plot<quantity;plot++)store.farmAction(account,{action:'sow',cropId,plot});}
  function collect(account,id){const drop=id?{id,x:SUN.x,y:SUN.y}:store.getFarm(account).farm.sunDrops[0];assert.ok(drop);store.savePosition(account,{scene:'farm',x:drop.x,y:drop.y,visitOwner:''});return store.farmAction(account,{action:'collectSun',dropId:drop.id});}
  function reopen(){store.close();store=open();return store;}
  t.after(()=>{for(const instance of stores)instance.close();const target=resolve(dir);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {get store(){return store;},user,inspect,patchFarm,patchProfile,snapshot,claim,plant,collect,reopen,open,now:()=>time,advance:ms=>time+=ms};
}
function reachSunCare(x,account){
  x.plant(account,cotton);x.claim(account,0);x.collect(account);x.advance(180000);
  for(let plot=0;plot<4;plot++)x.store.farmAction(account,{action:'harvest',plot});x.claim(account,2);
  x.plant(account,strawberry);x.claim(account,3);x.store.farmAction(account,{action:'buyWater',quantity:1,requestId:'sun-task-ordered-water'});x.claim(account,4);x.store.farmAction(account,{action:'water',plot:0});return x.claim(account,5);
}
function reachCrystalTask(x,account){reachSunCare(x,account);x.store.farmAction(account,{action:'sun',plot:0});return x.claim(account,6);}

test('the nine novice tasks retain source reward boundaries and crystal progress uses phase-local care receipts',()=>{
  assert.deepEqual(FARM_TASKS.map(t=>[t.name,t.action,t.target,t.reward]),[['初来乍到','sow',4,{xp:4,coins:20}],['阳光灿烂','collectSun',1,{xp:4,coins:20}],['收获的喜悦','harvest',4,{xp:6,coins:30}],['再种点什么','sow',4,{xp:8,coins:30}],['宝贵的水','buyWater',1,{xp:8,coins:50}],['干枯的植物','water',1,{xp:12,coins:50}],['晒晒太阳','sun',1,{xp:12,coins:50}],['魔法水晶','collectCrystal',5,{xp:20,coins:70}],['新品上架','buy',2,{xp:30,coins:100}]]);
  assert.ok(FARM_TASKS.every(item=>!item.source.originalTaskIdRecovered));assert.equal(FARM_TASKS[1].source.rewardConfirmedByVideo,true);assert.equal(FARM_TASKS[5].dryStateReconstructed,true);assert.equal(SUN.reconstructed,true);assert.equal(FARM_TASKS[6].sunStateReconstructed,true);assert.equal(FARM_TASKS[6].source.rewardConfirmedByVideo,true);assert.equal(FARM_TASKS[6].source.rewardPaymentObserved,true);assert.equal(FARM_TASKS[7].source.rewardPaymentObserved,false);assert.equal(FARM_TASKS[7].progressMode,'careReceipts');assert.equal(FARM_TASKS[7].phaseStartReconstructed,true);
});

test('actual sow, sunlight, harvest, strawberry, paid water and dry care complete the ordered chain with one-time rewards',async t=>{
  const x=await fixture(t),a=x.user();x.plant(a,cotton);let r=x.claim(a,0);assert.deepEqual(r.reward,{xp:4,coins:20});assert.equal(r.farm.tasks[1].status,'active');assert.equal(r.farm.xp,4);
  const before=x.store.getProfile(a);r=x.collect(a);assert.equal(r.farm.sun,9);assert.equal(r.profile.coins,before.coins);assert.equal(r.farm.xp,4);assert.equal(r.farm.tasks[1].status,'ready');assert.equal(r.farm.tasks[2].status,'active');
  assert.equal(r.farm.tasks[1].canClaim,true);x.advance(180000);
  for(let plot=0;plot<4;plot++)x.store.farmAction(a,{action:'harvest',plot});assert.equal(x.store.getFarm(a).farm.produce[cotton],40);assert.equal(x.store.getFarm(a).farm.tasks[2].current,4);
  r=x.claim(a,2);assert.deepEqual(r.reward,{xp:6,coins:30});assert.equal(r.farm.xp,18);
  x.plant(a,strawberry);r=x.claim(a,3);assert.deepEqual(r.reward,{xp:8,coins:30});assert.equal(r.farm.xp,26);
  const bought=x.store.farmAction(a,{action:'buyWater',quantity:1,requestId:'ordered-chain-buy-water'});assert.equal(bought.waterPurchase.cost,100);assert.equal(bought.farm.tasks[4].current,1);
  r=x.claim(a,4);assert.deepEqual(r.reward,{xp:8,coins:50});assert.equal(r.farm.xp,34);assert.equal(r.farm.plots[0].needsWater,true);
  r=x.store.farmAction(a,{action:'water',plot:0});assert.equal(r.farm.tasks[5].current,1);assert.equal(r.farm.plots[0].needsWater,false);assert.equal(r.farm.magicCrystals,1);
  r=x.claim(a,5);assert.deepEqual(r.reward,{xp:12,coins:50});assert.equal(r.farm.xp,46);assert.equal(r.profile.coins,2968);assert.deepEqual(r.farm.tasks.map(task=>task.status),['claimed','ready','claimed','claimed','claimed','claimed','active','locked','locked']);
  assert.equal(r.farm.plots[0].needsSun,true);const sunBefore=r.farm.sun,inventoryBefore=r.profile.inventory;
  r=x.store.farmAction(a,{action:'sun',plot:0});assert.equal(r.farm.tasks[6].status,'ready');assert.equal(r.farm.tasks[6].current,1);assert.equal(r.farm.tasks[6].canClaim,true);assert.equal(r.farm.plots[0].needsSun,false);assert.equal(r.farm.sun,sunBefore-1);assert.equal(r.care.wasNeedsSun,true);assert.equal(r.care.kind,'sun');assert.equal(r.farm.magicCrystals,2);assert.equal(r.farm.xp,46);assert.equal(r.profile.coins,2968);assert.deepEqual(r.profile.inventory,inventoryBefore);
  r=x.claim(a,6);assert.deepEqual(r.reward,{xp:12,coins:50});assert.equal(r.farm.xp,58);assert.equal(r.profile.coins,3018);assert.equal(r.farm.tasks[7].status,'active');assert.equal(r.farm.tasks[7].current,0);assert.throws(()=>x.store.farmAction(a,{action:'sun',plot:0}),{code:'CARE_ALREADY_DONE'});
  for(const index of [0,2,3,4,5,6]){const snap=x.snapshot();assert.throws(()=>x.claim(a,index),{code:'FARM_TASK_ALREADY_CLAIMED'});assert.equal(x.snapshot(),snap);}
  x.reopen();assert.equal(x.store.getFarm(a).farm.tasks[5].status,'claimed');assert.equal(x.store.getFarm(a).farm.tasks[6].status,'claimed');assert.equal(x.store.getProfile(a).coins,3018);
  // Older players may be further along, as sunshine used to have no payout.
  const late=x.claim(a,1);
  assert.deepEqual(late.reward,{xp:4,coins:20});assert.equal(late.profile.coins,3038);assert.equal(late.farm.xp,62);
  assert.equal(late.farm.tasks[7].status,'active');
  assert.throws(()=>x.claim(a,1),{code:'FARM_TASK_ALREADY_CLAIMED'});
});

test('sunlight or harvest before its task opens cannot be retroactively credited to later steps',async t=>{
  const x=await fixture(t),a=x.user();x.collect(a);assert.equal(x.store.getFarm(a).farm.tasks[1].current,0);x.plant(a,cotton);x.store.farmAction(a,{action:'sun',plot:0});assert.equal(x.store.getFarm(a).farm.tasks[6].current,0);x.advance(180000);for(let plot=0;plot<4;plot++)x.store.farmAction(a,{action:'harvest',plot});
  assert.equal(x.store.getFarm(a).farm.tasks[2].current,0);x.claim(a,0);assert.equal(x.store.getFarm(a).farm.tasks[1].status,'active');
  x.collect(a);assert.equal(x.store.getFarm(a).farm.tasks[2].current,0);assert.throws(()=>x.claim(a,2),{code:'FARM_TASK_INCOMPLETE'});
});

test('sunlight drops survive reopen and one drop id gives exactly one resource and one receipt across connections',async t=>{
  const x=await fixture(t),a=x.user(),drop=x.store.getFarm(a).farm.sunDrops[0];x.reopen();assert.equal(x.store.getFarm(a).farm.sunDrops[0].id,drop.id);
  x.store.savePosition(a,{scene:'farm',x:drop.x,y:drop.y});const before=x.store.getProfile(a),second=x.open();
  const replies=await Promise.all([Promise.resolve().then(()=>x.store.farmAction(a,{action:'collectSun',dropId:drop.id})),Promise.resolve().then(()=>second.farmAction(a,{action:'collectSun',dropId:drop.id}))]);
  assert.equal(replies.filter(r=>!r.replayed).length,1);assert.equal(replies[0].receiptId,replies[1].receiptId);assert.equal(x.store.getFarm(a).farm.sun,9);assert.equal(x.store.getProfile(a).revision,before.revision+1);
  x.advance(120000);const stable=x.store.getProfile(a),replay=x.store.farmAction(a,{action:'collectSun',dropId:drop.id});assert.equal(replay.replayed,true);assert.deepEqual(replay.profile,stable);
});

test('sunlight pickup validates real owner, scene, distance, expiry and fields before awarding anything',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('阳光好友'),drop=x.store.getFarm(a).farm.sunDrops[0];
  for(const [account,body,code] of [[a,{action:'collectSun',dropId:drop.id},'SUNLIGHT_TOO_FAR'],[b,{action:'collectSun',dropId:drop.id},'SUNLIGHT_NOT_FOUND'],[a,{action:'collectSun',dropId:'not-a-drop'},'INVALID_SUNLIGHT_DROP']]){const snap=x.snapshot();assert.throws(()=>x.store.farmAction(account,body),{code});assert.equal(x.snapshot(),snap);}
  for(const extra of [{sun:12},{quantity:5},{owner:b},{x:drop.x},{expiresAt:0}])assert.throws(()=>x.store.farmAction(a,{action:'collectSun',dropId:drop.id,...extra}),{code:'UNKNOWN_FIELD'});
  x.patchProfile(a,p=>{p.scene='coffee2';});assert.throws(()=>x.store.farmAction(a,{action:'collectSun',dropId:drop.id}),{code:'SUNLIGHT_SCENE_REQUIRED'});
  x.patchProfile(a,p=>{p.scene='farm';p.visitOwner=b;});assert.throws(()=>x.store.farmAction(a,{action:'collectSun',dropId:drop.id}),{code:'SUNLIGHT_SCENE_REQUIRED'});
  x.patchProfile(a,p=>{p.visitOwner='';p.x=drop.x;p.y=drop.y;});x.advance(SUN.lifetimeMs);const snap=x.snapshot();assert.throws(()=>x.store.farmAction(a,{action:'collectSun',dropId:drop.id}),{code:'SUNLIGHT_EXPIRED'});assert.equal(x.snapshot(),snap);
});

test('sunlight capacity and failed persistence roll back the pickup and ordered task evidence',async t=>{
  const x=await fixture(t),a=x.user();x.plant(a,cotton);x.claim(a,0);const drop=x.store.getFarm(a).farm.sunDrops[0];x.store.savePosition(a,{scene:'farm',x:drop.x,y:drop.y});
  x.patchFarm(a,f=>{f.sun=SUN.capacity;});let before=x.snapshot();assert.throws(()=>x.store.farmAction(a,{action:'collectSun',dropId:drop.id}),{code:'SUNLIGHT_CAPACITY'});assert.equal(x.snapshot(),before);
  x.patchFarm(a,f=>{f.sun=8;});x.patchProfile(a,p=>{p.revision=Number.MAX_SAFE_INTEGER;});before=x.snapshot();assert.throws(()=>x.store.farmAction(a,{action:'collectSun',dropId:drop.id}),{code:'REVISION_LIMIT'});assert.equal(x.snapshot(),before);
  x.patchProfile(a,p=>{p.revision=0;});assert.equal(x.store.farmAction(a,{action:'collectSun',dropId:drop.id}).farm.tasks[1].status,'ready');
});

test('sunlight spawn interval, daily cap and independent accounts are persistent local rules',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user();x.collect(a);assert.equal(x.store.getFarm(a).farm.sunDrops.length,0);x.advance(SUN.intervalMs-1);assert.equal(x.store.getFarm(a).farm.sunDrops.length,0);x.advance(1);
  for(let count=1;count<20;count++){x.patchFarm(a,f=>{f.sun=0;f.resourceAt=x.now();});x.collect(a);if(count<19)x.advance(SUN.intervalMs);}
  x.advance(SUN.intervalMs);assert.equal(x.store.getFarm(a).farm.sunDrops.length,0);x.reopen();assert.equal(x.store.getFarm(a).farm.sunDrops.length,0);
  const injected=randomUUID();x.inspect(db=>db.prepare('INSERT INTO farm_sunlight_drops VALUES(?,?,?,?,?,?,NULL,NULL)').run(injected,a,SUN.x,SUN.y,x.now(),x.now()+SUN.lifetimeMs));x.store.savePosition(a,{scene:'farm',x:SUN.x,y:SUN.y});const before=x.snapshot();assert.throws(()=>x.store.farmAction(a,{action:'collectSun',dropId:injected}),{code:'SUNLIGHT_DAILY_LIMIT'});assert.equal(x.snapshot(),before);
  // The other account has its own schedule and quota, not the first account's.
  x.patchFarm(b,f=>{f.sun=0;f.resourceAt=x.now();});assert.equal(x.collect(b).replayed,false);assert.equal(x.store.getFarm(b).farm.sun,1);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS count FROM farm_sunlight_drops WHERE account=? AND claimed_at IS NOT NULL').get(a).count),20);
});

test('paid water debits 100 coins per real unit and duplicate requests never charge or increase stock twice',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user();x.patchFarm(a,f=>{f.water=0;f.resourceAt=x.now();});const before=x.store.getProfile(a),body={action:'buyWater',quantity:10,requestId:'real-water-purchase-01'};
  const first=x.store.farmAction(a,body);assert.equal(first.waterPurchase.cost,1000);assert.equal(first.farm.water,10);assert.equal(first.profile.coins,2000);assert.equal(first.profile.revision,before.revision+1);assert.equal(first.farm.tasks[4].current,0);
  const snapshot=x.snapshot(),replay=x.store.farmAction(a,body);assert.equal(replay.replayed,true);assert.equal(replay.receiptId,first.receiptId);assert.equal(x.snapshot(),snapshot);
  assert.throws(()=>x.store.farmAction(a,{...body,quantity:1}),{code:'WATER_REQUEST_CONFLICT'});assert.equal(x.store.getProfile(b).coins,3000);
  x.reopen();assert.equal(x.store.farmAction(a,body).replayed,true);assert.equal(x.store.getFarm(a).farm.water,10);
});

test('water rejects forged price, invalid amounts, capacity, coins and scene; receipt failure rolls everything back',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user();const body={action:'buyWater',quantity:1,requestId:'strict-water-request'};
  for(const extra of [{price:0},{cost:0},{owner:b},{coins:9999},{water:12}])assert.throws(()=>x.store.farmAction(a,{...body,...extra}),{code:'UNKNOWN_FIELD'});
  for(const quantity of [0,-1,1.5,100,'1'])assert.throws(()=>x.store.farmAction(a,{...body,quantity}),{code:'INVALID_QUANTITY'});
  x.patchFarm(a,f=>{f.water=99;});let snap=x.snapshot();assert.throws(()=>x.store.farmAction(a,body),{code:'WATER_CAPACITY'});assert.equal(x.snapshot(),snap);
  x.patchFarm(a,f=>{f.water=0;});x.patchProfile(a,p=>{p.coins=99;});snap=x.snapshot();assert.throws(()=>x.store.farmAction(a,body),{code:'INSUFFICIENT_FUNDS'});assert.equal(x.snapshot(),snap);
  x.patchProfile(a,p=>{p.coins=3000;p.visitOwner=b;});assert.throws(()=>x.store.farmAction(a,body),{code:'WATER_SCENE_REQUIRED'});x.patchProfile(a,p=>{p.visitOwner='';});
  x.inspect(db=>db.exec("CREATE TRIGGER test_water_failure BEFORE INSERT ON farm_water_purchases BEGIN SELECT RAISE(ABORT,'injected water failure'); END"));snap=x.snapshot();assert.throws(()=>x.store.farmAction(a,body),/injected water/);assert.equal(x.snapshot(),snap);
});

test('reward payouts, task events and sunlight completion never leak between accounts or allow skipping the chain',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('另一成长盒子');x.plant(a,cotton);x.claim(a,0);x.collect(a);
  const snap=x.snapshot();for(const index of [2,3,4,5])assert.throws(()=>x.claim(b,index),{code:'FARM_TASK_INCOMPLETE'});assert.equal(x.snapshot(),snap);assert.equal(x.store.getFarm(b).farm.tasks[0].current,0);assert.equal(x.store.getProfile(b).coins,3000);
  for(const extra of [{current:4},{status:'ready'},{reward:{coins:20}},{owner:a}])assert.throws(()=>x.store.farmAction(b,{action:'claimTask',taskId:FARM_TASKS[0].id,...extra}),{code:'UNKNOWN_FIELD'});
});

test('old first-task claim schema is upgraded without rewriting profile, farm or the existing one-time receipt',async t=>{
  const x=await fixture(t),a=x.user();x.plant(a,cotton);const result=x.claim(a,0),before=x.snapshot();
  x.inspect(db=>{const rows=db.prepare('SELECT * FROM farm_task_claims').all();db.exec('DROP TABLE farm_task_claims; CREATE TABLE farm_task_claims(account TEXT NOT NULL REFERENCES users(account),task_id TEXT NOT NULL CHECK(task_id=\'local-farm-first-cotton\'),receipt_id TEXT NOT NULL UNIQUE REFERENCES farm_receipts(id),xp INTEGER NOT NULL CHECK(xp=4),coins INTEGER NOT NULL CHECK(coins=20),claimed_at INTEGER NOT NULL,PRIMARY KEY(account,task_id)) STRICT;');for(const row of rows)db.prepare('INSERT INTO farm_task_claims VALUES(?,?,?,?,?,?)').run(row.account,row.task_id,row.receipt_id,row.xp,row.coins,row.claimed_at);});
  x.reopen();assert.equal(x.snapshot(),before);assert.equal(x.store.getFarm(a).farm.tasks[0].claimedAt,x.now());assert.throws(()=>x.claim(a,0),{code:'FARM_TASK_ALREADY_CLAIMED'});assert.equal(x.inspect(db=>db.prepare('SELECT receipt_id FROM farm_task_claims WHERE account=?').get(a).receipt_id),result.receiptId);
});

test('needsSun describes only an own growing unsunned crop and rejects empty, mature, forged-owner and repeated care',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('另一个农场');assert.equal(x.store.getFarm(a).farm.plots[0].needsSun,false);x.plant(a,cotton);
  assert.equal(x.store.getFarm(a).farm.plots[0].needsSun,true);let before=x.snapshot();
  assert.throws(()=>x.store.farmAction(a,{action:'sun',plot:0,owner:b}),{code:'UNKNOWN_FIELD'});assert.throws(()=>x.store.farmAction(a,{action:'sun',plot:0,needsSun:true}),{code:'UNKNOWN_FIELD'});assert.equal(x.snapshot(),before);
  x.store.farmAction(a,{action:'sun',plot:0});assert.equal(x.store.getFarm(a).farm.plots[0].needsSun,false);assert.equal(x.store.getFarm(a).farm.tasks[6].current,0);assert.equal(x.store.getFarm(b).farm.plots[0].cropId,null);
  x.advance(180000);assert.equal(x.store.getFarm(a).farm.plots[1].needsSun,false);before=x.snapshot();assert.throws(()=>x.store.farmAction(a,{action:'sun',plot:1}),{code:'CROP_ALREADY_READY'});assert.throws(()=>x.store.farmAction(a,{action:'sun',plot:4}),{code:'PLOT_LOCKED'});assert.equal(x.snapshot(),before);
});

test('the seventh task rejects wrong-plot, wrong-kind, not-needing-sun and foreign care receipts',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('另一个阳光盒子');reachSunCare(x,a);x.plant(b,cotton);const foreign=x.store.farmAction(b,{action:'sun',plot:0});
  x.inspect(db=>{
    const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args),progress=createFarmProgressStore({db,one,run,transaction:fn=>fn()});
    const profile=x.store.getProfile(a),payload={action:'sun',cropId:strawberry,plot:0,time:x.now()};
    assert.throws(()=>progress.recordCare(profile,{...payload,receiptId:foreign.receiptId}),{code:'FARM_TASK_EVIDENCE'});
    for(const care of [{plot:1,cropId:strawberry,kind:'sun',wasNeedsSun:true},{plot:0,cropId:cotton,kind:'sun',wasNeedsSun:true},{plot:0,cropId:strawberry,kind:'water',wasNeedsSun:true},{plot:0,cropId:strawberry,kind:'sun',wasNeedsSun:false}]){
      const id=randomUUID();run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',id,a,a,'sun',1,JSON.stringify({care}),x.now());
      assert.throws(()=>progress.recordCare(profile,{...payload,receiptId:id}),{code:'FARM_TASK_EVIDENCE'});
    }
    assert.equal(one('SELECT count(*) AS n FROM farm_task_events WHERE account=? AND task_id=?',a,FARM_TASKS[6].id).n,0);
  });
  assert.equal(x.store.getFarm(a).farm.tasks[6].status,'active');assert.equal(x.store.getFarm(b).farm.tasks[6].current,0);
});

test('sun task completion rolls back failed persistence and survives restart before its confirmed reward is explicitly claimed once',async t=>{
  const x=await fixture(t),a=x.user();reachSunCare(x,a);x.reopen();assert.equal(x.store.getFarm(a).farm.tasks[6].status,'active');
  x.patchProfile(a,p=>{p.revision=Number.MAX_SAFE_INTEGER;});const snap=x.snapshot();assert.throws(()=>x.store.farmAction(a,{action:'sun',plot:0}),{code:'REVISION_LIMIT'});assert.equal(x.snapshot(),snap);assert.equal(x.store.getFarm(a).farm.tasks[6].current,0);
  x.patchProfile(a,p=>{p.revision=0;});const before=x.store.getFarm(a),second=x.open();
  const results=await Promise.allSettled([Promise.resolve().then(()=>x.store.farmAction(a,{action:'sun',plot:0})),Promise.resolve().then(()=>second.farmAction(a,{action:'sun',plot:0}))]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.code,'CARE_ALREADY_DONE');
  const after=x.store.getFarm(a);assert.equal(after.farm.tasks[6].status,'ready');assert.equal(after.farm.tasks[6].current,1);assert.deepEqual(after.farm.tasks[6].reward,{xp:12,coins:50});assert.equal(after.farm.tasks[6].canClaim,true);assert.equal(after.farm.xp,before.farm.xp);assert.equal(after.profile.coins,before.profile.coins);assert.equal(after.farm.sun,before.farm.sun-1);assert.equal(after.profile.revision,before.profile.revision+1);
  x.reopen();const reopened=x.store.getFarm(a);assert.equal(reopened.farm.tasks[6].status,'ready');assert.equal(reopened.farm.tasks[5].status,'claimed');assert.equal(reopened.profile.coins,2968);assert.equal(x.claim(a,6).profile.coins,3018);assert.throws(()=>x.claim(a,6),{code:'FARM_TASK_ALREADY_CLAIMED'});
});

test('crystal collection starts at its active phase, counts actual care receipts and survives spending and restart',async t=>{
  const x=await fixture(t),a=x.user();reachCrystalTask(x,a);
  x.patchFarm(a,f=>{f.magicCrystals=100;});let r=x.store.getFarm(a);assert.equal(r.farm.tasks[7].current,0);assert.equal(r.farm.tasks[7].status,'active');
  // Selling stock gives crystals locally, but does not prove a care collection.
  x.store.farmAction(a,{action:'sell',cropId:cotton,quantity:1});assert.equal(x.store.getFarm(a).farm.tasks[7].current,0);
  for(const [action,plot] of [['water',1],['sun',1],['water',2],['sun',2]])x.store.farmAction(a,{action,plot});
  r=x.store.getFarm(a);assert.equal(r.farm.tasks[7].current,4);assert.equal(r.farm.tasks[7].canClaim,false);
  x.store.farmAction(a,{action:'buy',cropId:strawberry,quantity:2});const {pricingVersion,quoteHash}=x.store.lifeCatalog().recipes.find(row=>row.id==='study-potato');
  const spent=x.store.farmAction(a,{action:'breed',recipeId:'study-potato',pricingVersion,quoteHash,requestId:randomUUID()});
  assert.equal(spent.farm.magicCrystals,r.farm.magicCrystals-3);assert.equal(spent.farm.tasks[7].current,4);
  x.reopen();assert.equal(x.store.getFarm(a).farm.tasks[7].current,4);r=x.store.farmAction(a,{action:'water',plot:3});assert.equal(r.farm.tasks[7].current,5);assert.equal(r.farm.tasks[7].status,'ready');
  const before=x.store.getFarm(a),second=x.open();
  const claims=await Promise.allSettled([Promise.resolve().then(()=>x.claim(a,7)),Promise.resolve().then(()=>second.farmAction(a,{action:'claimTask',taskId:FARM_TASKS[7].id}))]);
  assert.equal(claims.filter(item=>item.status==='fulfilled').length,1);assert.equal(claims.find(item=>item.status==='rejected').reason.code,'FARM_TASK_ALREADY_CLAIMED');
  const after=x.store.getFarm(a);assert.equal(after.farm.xp,before.farm.xp+20);assert.equal(after.profile.coins,before.profile.coins+70);assert.equal(after.profile.revision,before.profile.revision+1);assert.equal(after.farm.magicCrystals,before.farm.magicCrystals);assert.equal(after.farm.tasks[7].status,'claimed');
  assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM farm_task_events WHERE account=? AND task_id=?').get(a,FARM_TASKS[7].id).n),5);x.reopen();assert.equal(x.store.getFarm(a).farm.tasks[7].status,'claimed');
});

test('crystal task cannot use a fake, foreign, zero-delta or mismatched care receipt',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('晶体好友');reachCrystalTask(x,a);x.plant(b,cotton);const foreign=x.store.farmAction(b,{action:'water',plot:0});
  x.inspect(db=>{
    const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args),progress=createFarmProgressStore({db,one,run,transaction:fn=>fn()});
    const profile=x.store.getProfile(a),payload={action:'water',cropId:strawberry,plot:1,time:x.now()};
    for(const receiptId of [randomUUID(),foreign.receiptId])assert.throws(()=>progress.recordCare(profile,{...payload,receiptId}),{code:'FARM_TASK_EVIDENCE'});
    const good={plot:1,cropId:strawberry,kind:'water',wasDry:true};
    for(const [actor,owner,delta,care] of [[a,a,0,good],[a,a,2,good],[a,b,1,good],[b,a,1,good],[a,a,1,{...good,plot:2}],[a,a,1,{...good,cropId:cotton}],[a,a,1,{...good,kind:'sun'}],[a,a,1,{...good,wasDry:false}]]){
      const id=randomUUID();run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',id,actor,owner,'water',delta,JSON.stringify({care}),x.now());
      assert.throws(()=>progress.recordCare(profile,{...payload,receiptId:id}),{code:'FARM_TASK_EVIDENCE'});
    }
    assert.equal(one('SELECT count(*) AS n FROM farm_task_events WHERE account=? AND task_id=?',a,FARM_TASKS[7].id).n,0);
  });
  assert.throws(()=>x.store.farmAction(a,{action:'collectCrystal',quantity:5}),{code:'INVALID_FARM_ACTION'});
  for(const extra of [{current:5},{magicCrystals:5},{reward:{xp:20,coins:70}},{owner:b}])assert.throws(()=>x.store.farmAction(a,{action:'claimTask',taskId:FARM_TASKS[7].id,...extra}),{code:'UNKNOWN_FIELD'});
  assert.throws(()=>x.claim(a,7),{code:'FARM_TASK_INCOMPLETE'});assert.equal(x.store.getFarm(b).farm.tasks[7].current,0);assert.equal(x.store.getProfile(b).coins,2952);
});

test('crystal progress and payout roll back failures and repeated care contributes exactly once',async t=>{
  const x=await fixture(t),a=x.user();reachCrystalTask(x,a);
  x.patchProfile(a,p=>{p.revision=Number.MAX_SAFE_INTEGER;});let snap=x.snapshot();assert.throws(()=>x.store.farmAction(a,{action:'water',plot:1}),{code:'REVISION_LIMIT'});assert.equal(x.snapshot(),snap);assert.equal(x.store.getFarm(a).farm.tasks[7].current,0);
  x.patchProfile(a,p=>{p.revision=0;});const second=x.open(),care=await Promise.allSettled([Promise.resolve().then(()=>x.store.farmAction(a,{action:'water',plot:1})),Promise.resolve().then(()=>second.farmAction(a,{action:'water',plot:1}))]);
  assert.equal(care.filter(item=>item.status==='fulfilled').length,1);assert.equal(care.find(item=>item.status==='rejected').reason.code,'CARE_ALREADY_DONE');assert.equal(x.store.getFarm(a).farm.tasks[7].current,1);
  for(const [action,plot] of [['sun',1],['water',2],['sun',2],['water',3]])x.store.farmAction(a,{action,plot});
  x.patchProfile(a,p=>{p.coins=999999999;});snap=x.snapshot();assert.throws(()=>x.claim(a,7),{code:'BALANCE_LIMIT'});assert.equal(x.snapshot(),snap);
  x.patchProfile(a,p=>{p.coins=3000;});x.inspect(db=>db.exec("CREATE TRIGGER test_crystal_claim_failure BEFORE INSERT ON farm_task_claims WHEN NEW.task_id='local-farm-collect-crystals' BEGIN SELECT RAISE(ABORT,'injected crystal claim failure'); END"));snap=x.snapshot();assert.throws(()=>x.claim(a,7),/injected crystal claim/);assert.equal(x.snapshot(),snap);
  x.inspect(db=>db.exec('DROP TRIGGER test_crystal_claim_failure'));const claimed=x.claim(a,7);assert.equal(claimed.profile.coins,3070);assert.equal(claimed.farm.tasks[7].status,'claimed');
});

test('previous six-reward schema preserves a completed unrewarded sun task and permits its newly recovered reward once',async t=>{
  const x=await fixture(t),a=x.user();reachSunCare(x,a);x.store.farmAction(a,{action:'sun',plot:0});const before=x.snapshot();
  x.inspect(db=>{const rows=db.prepare('SELECT * FROM farm_task_claims').all();db.exec("DROP TABLE farm_task_claims; CREATE TABLE farm_task_claims(account TEXT NOT NULL REFERENCES users(account),task_id TEXT NOT NULL,receipt_id TEXT NOT NULL UNIQUE REFERENCES farm_receipts(id),xp INTEGER NOT NULL,coins INTEGER NOT NULL,claimed_at INTEGER NOT NULL, CHECK(task_id IN ('local-farm-first-cotton','local-farm-harvest-cotton','local-farm-sow-strawberry','local-farm-buy-water','local-farm-water-dry')),PRIMARY KEY(account,task_id)) STRICT;");for(const row of rows)db.prepare('INSERT INTO farm_task_claims VALUES(?,?,?,?,?,?)').run(row.account,row.task_id,row.receipt_id,row.xp,row.coins,row.claimed_at);});
  x.reopen();assert.equal(x.snapshot(),before);const r=x.store.getFarm(a);assert.equal(r.farm.tasks[6].status,'ready');assert.equal(r.farm.tasks[7].status,'locked');assert.equal(r.profile.coins,2968);
  const paid=x.claim(a,6);assert.equal(paid.profile.coins,3018);assert.equal(paid.farm.xp,58);assert.equal(paid.farm.tasks[7].current,0);assert.equal(paid.farm.tasks[7].status,'active');assert.throws(()=>x.claim(a,6),{code:'FARM_TASK_ALREADY_CLAIMED'});
});

function reachPotato(x,a){
  reachCrystalTask(x,a);
  for(const [action,plot] of [['water',1],['sun',1],['water',2],['sun',2],['water',3]])x.store.farmAction(a,{action,plot});
  return x.claim(a,7);
}
test('new arrivals: count the right variant, not ordinary seeds, previous orders, foreign shops or the number of clicks',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('土豆邻居');
  const seedId='seed-e2-potato-multi',buy=(quantity=1)=>x.store.farmAction(a,{action:'buy',seedId,quantity});
  const progress=()=>x.store.getFarm(a).farm.tasks[8].current;
  x.patchFarm(a,f=>{f.xp=100;});
  assert.equal(buy(2).farm.tasks[8].status,'locked');
  const start=reachPotato(x,a);
  assert.equal(start.farm.tasks[8].status,'active');assert.equal(progress(),0);
  x.store.farmAction(a,{action:'buy',cropId:'22000003',quantity:2});
  x.store.farmAction(a,{action:'buy',seedId:'seed-e2-balloongrass-multi',quantity:2});
  x.store.savePosition(a,{scene:'farm',visitOwner:b,x:440,y:420});buy(1);
  x.store.savePosition(a,{scene:'farm',visitOwner:'',x:440,y:420});
  assert.equal(progress(),0);
  const first=buy();assert.equal(first.purchase.cost,98);assert.equal(progress(),1);
  assert.throws(()=>x.claim(a,8),{code:'FARM_TASK_INCOMPLETE'});
  x.reopen();assert.equal(progress(),1);
  const bought=buy();assert.equal(progress(),2);assert.equal(bought.farm.tasks[8].canClaim,true);
  const paid=x.claim(a,8);assert.deepEqual(paid.reward,{xp:30,coins:100});
  assert.equal(paid.profile.coins,bought.profile.coins+100);assert.equal(paid.farm.xp,bought.farm.xp+30);
  assert.equal(x.store.getFarm(b).farm.tasks[8].current,0);assert.equal(x.store.getFarm(b).farm.tasks[8].status,'locked');
  const snap=x.snapshot();x.reopen();assert.throws(()=>x.claim(a,8),{code:'FARM_TASK_ALREADY_CLAIMED'});assert.equal(x.snapshot(),snap);
});
test('one two-bottle order advances the task exactly once and a failed write pays nothing',async t=>{
  const x=await fixture(t),a=x.user();reachPotato(x,a);
  const body={action:'buy',seedId:'seed-e2-potato-multi',quantity:2};
  const before=x.snapshot();
  x.inspect(db=>db.exec("CREATE TRIGGER reject_potato BEFORE INSERT ON farm_task_events WHEN NEW.task_id='local-farm-new-potato' BEGIN SELECT raise(ABORT,'reject potato'); END"));
  assert.throws(()=>x.store.farmAction(a,body),/reject potato/);assert.equal(x.snapshot(),before);
  x.inspect(db=>db.exec('DROP TRIGGER reject_potato'));
  const order=x.store.farmAction(a,body);
  assert.equal(order.purchase.cost,196);assert.equal(order.farm.tasks[8].current,2);assert.equal(order.farm.tasks[8].status,'ready');
  assert.equal(x.inspect(db=>db.prepare("SELECT count(*) n FROM farm_task_events WHERE receipt_id=? AND task_id='local-farm-new-potato'").get(order.receiptId).n),1);
  x.store.farmAction(a,body);assert.equal(x.store.getFarm(a).farm.tasks[8].current,2);
  const paid=x.claim(a,8);assert.equal(paid.farm.tasks[8].status,'claimed');
});

test('a farm that finished all eight old cards keeps its seven rewards, can collect the sun, and continues with new arrivals',async t=>{
  const x=await fixture(t),a=x.user(),finished=reachPotato(x,a);
  const before=x.snapshot();
  x.inspect(db=>{
    db.exec(`CREATE TABLE old_claims(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,task_id TEXT NOT NULL,
      receipt_id TEXT NOT NULL UNIQUE REFERENCES farm_receipts(id),xp INTEGER NOT NULL,coins INTEGER NOT NULL,claimed_at INTEGER NOT NULL CHECK(claimed_at>=0),
      CHECK((task_id='local-farm-first-cotton' AND xp=4 AND coins=20) OR (task_id='local-farm-harvest-cotton' AND xp=6 AND coins=30)
        OR (task_id='local-farm-sow-strawberry' AND xp=8 AND coins=30) OR (task_id='local-farm-buy-water' AND xp=8 AND coins=50)
        OR (task_id='local-farm-water-dry' AND xp=12 AND coins=50) OR (task_id='local-farm-sun-missing' AND xp=12 AND coins=50)
        OR (task_id='local-farm-collect-crystals' AND xp=20 AND coins=70)),
      PRIMARY KEY(account,task_id)) STRICT;
      INSERT INTO old_claims SELECT * FROM farm_task_claims;
      DROP TABLE farm_task_claims;
      ALTER TABLE old_claims RENAME TO farm_task_claims;`);
  });
  x.reopen();assert.equal(x.snapshot(),before);
  assert.deepEqual(x.store.getFarm(a).farm.tasks.map(row=>row.status),
    ['claimed','ready','claimed','claimed','claimed','claimed','claimed','claimed','active']);
  assert.throws(()=>x.claim(a,7),{code:'FARM_TASK_ALREADY_CLAIMED'});
  const late=x.claim(a,1);
  assert.equal(late.farm.xp,finished.farm.xp+4);assert.equal(late.profile.coins,finished.profile.coins+20);
  const order=x.store.farmAction(a,{action:'buy',seedId:'seed-e2-potato-multi',quantity:2});
  const last=x.claim(a,8);assert.equal(last.profile.coins,order.profile.coins+100);
  assert.equal(last.farm.xp,order.farm.xp+30);assert.ok(last.farm.tasks.every(row=>row.status==='claimed'));
  const after=x.snapshot();x.reopen();
  for(const i of [1,7,8])assert.throws(()=>x.claim(a,i),{code:'FARM_TASK_ALREADY_CLAIMED'});
  assert.equal(x.snapshot(),after);
  assert.deepEqual(x.inspect(db=>db.prepare('PRAGMA foreign_key_check').all()),[]);
});

const rice='22000004';
function challengeFarm(x,a){
  x.patchFarm(a,data=>{data.xp=160;});
  const read=()=>x.store.getFarm(a).farm.challengeTasks;
  const claim=(index,s=x.store)=>s.farmAction(a,{action:'claimTask',taskId:FARM_CHALLENGES[index].id});
  const gather=(n=10)=>{for(let i=0;i<n;i++){x.advance(SUN.intervalMs);x.collect(a);}};
  const grow=(crop,qty=4)=>{
    x.plant(a,crop,qty);x.advance(18*60000);
    return Array.from({length:qty},(_,plot)=>x.store.farmAction(a,{action:'harvest',plot}));
  };
  return {read,claim,gather,grow};
}

test('two simultaneous boards: real sun pickups count once each, regardless of regeneration or the main task',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('新手农夫');
  const catalog=x.store.lifeCatalog(),[sun,harvest]=catalog.farmChallenges;
  assert.deepEqual([sun.name,sun.target,sun.reward],['阳光普照（一）',10,{xp:20,coins:50}]);
  assert.deepEqual([harvest.name,harvest.goals,harvest.reward],['大丰收（一）',[{cropId:rice,target:4},{cropId:strawberry,target:4}],{xp:30,coins:100}]);
  assert.equal(catalog.farmTasks.length,9);
  x.patchFarm(a,f=>{f.xp=159;});
  const old=x.collect(a);assert.deepEqual(old.farm.challengeTasks,[]);
  assert.throws(()=>x.store.farmAction(a,{action:'claimTask',taskId:sun.id}),{code:'FARM_TASK_INCOMPLETE'});
  const board=challengeFarm(x,a);x.plant(a,cotton);x.claim(a,0);
  assert.deepEqual(board.read().map(row=>row.status),['active','locked']);
  x.advance(SUN.intervalMs);
  const first=x.collect(a),repeat=x.store.farmAction(a,{action:'collectSun',dropId:first.sunPickup.id});
  assert.equal(repeat.replayed,true);assert.equal(repeat.farm.tasks[1].status,'ready');
  assert.equal(repeat.farm.challengeTasks[0].current,1);assert.equal(repeat.farm.challengeTasks[1].current,0);
  assert.equal(x.store.farmAction(a,{action:'collectSun',dropId:old.sunPickup.id}).farm.challengeTasks[0].current,1);
  x.advance(20*60000);x.store.farmAction(a,{action:'harvest',plot:0});assert.equal(board.read()[0].current,1);
  board.gather(8);assert.equal(board.read()[0].current,9);
  assert.throws(()=>board.claim(0),{code:'FARM_TASK_INCOMPLETE'});assert.throws(()=>board.claim(1),{code:'FARM_TASK_INCOMPLETE'});
  x.reopen();board.gather(1);assert.equal(board.read()[0].canClaim,true);
  const before=x.store.getFarm(a),result=board.claim(0);
  assert.equal(result.profile.coins,before.profile.coins+50);assert.equal(result.farm.xp,before.farm.xp+20);
  assert.deepEqual(result.farm.challengeTasks.map(row=>row.status),['claimed','active']);
  assert.equal(result.farm.tasks[1].status,'ready');assert.equal(result.farm.tasks[2].current,1);
  assert.equal(result.farm.sun,before.farm.sun);assert.ok(result.farm.sun>12);
  assert.throws(()=>board.claim(0),{code:'FARM_TASK_ALREADY_CLAIMED'});
  assert.deepEqual(x.store.getFarm(b).farm.challengeTasks,[]);
  assert.equal(challengeFarm(x,b).read()[0].current,0);
  assert.equal(x.inspect(db=>db.prepare('SELECT count(*) AS n FROM farm_challenge_events').get().n),10);
});

test('big harvest needs four separate harvests per crop; extra strawberries, earlier harvests and inventory cannot replace rice',async t=>{
  const x=await fixture(t),a=x.user(),board=challengeFarm(x,a);
  board.grow(rice);board.gather();board.grow(strawberry);
  const opened=board.claim(0);assert.equal(opened.farm.challengeTasks[1].current,0);
  assert.ok(opened.farm.produce[rice]>=4&&opened.farm.produce[strawberry]>=4);
  board.grow(cotton);assert.equal(board.read()[1].current,0);
  board.grow(strawberry,1);assert.deepEqual(board.read()[1].goals.map(g=>g.current),[0,1]);
  board.grow(strawberry);assert.equal(board.read()[1].current,4);assert.equal(board.read()[1].canClaim,false);
  board.grow(rice,3);x.reopen();assert.deepEqual(board.read()[1].goals.map(g=>g.current),[3,4]);
  assert.throws(()=>board.claim(1),{code:'FARM_TASK_INCOMPLETE'});
  const [last]=board.grow(rice,1);assert.equal(last.farm.challengeTasks[1].canClaim,true);
  const frozen=x.snapshot(),second=x.open(),id=FARM_CHALLENGES[1].id;
  for(const extra of [{current:8},{goals:[]},{coins:100},{xp:30},{cropId:rice},{owner:a}])
    assert.throws(()=>x.store.farmAction(a,{action:'claimTask',taskId:id,...extra}),{code:'UNKNOWN_FIELD'});
  assert.equal(x.snapshot(),frozen);
  const claims=await Promise.allSettled([x.store,second].map(s=>Promise.resolve().then(()=>board.claim(1,s))));
  assert.equal(claims.filter(c=>c.status==='fulfilled').length,1);
  assert.equal(claims.find(c=>c.status==='rejected').reason.code,'FARM_TASK_ALREADY_CLAIMED');
  x.reopen();const settled=x.store.getFarm(a);
  assert.equal(settled.profile.coins,last.profile.coins+100);assert.equal(settled.farm.xp,last.farm.xp+30);
  assert.equal(settled.farm.challengeTasks[1].status,'claimed');assert.deepEqual(settled.farm.produce,last.farm.produce);
  assert.equal(settled.farm.tasks[0].status,'ready'); // cotton sowing advanced the independent first board
  assert.equal(settled.farm.tasks[1].status,'locked');
  assert.deepEqual(x.inspect(db=>db.prepare('PRAGMA foreign_key_check').all()),[]);
});

test('banked sunlight and paid water keep their values above the free recharge ceiling across reads and restarts',async t=>{
  const x=await fixture(t),a=x.user(),rules=x.store.lifeCatalog().rules;
  assert.equal(rules.resourceRegenMax,12);assert.equal(rules.farm.maxSun,SUN.capacity);
  assert.equal(rules.waterPurchase.capacity,rules.farm.maxWater);
  const order=x.store.farmAction(a,{action:'buyWater',quantity:25,requestId:'paid-water-over-twelve'});
  assert.equal(order.farm.water,33);assert.equal(order.profile.coins,500);
  x.advance(180000*50);const {farm}=x.store.getFarm(a);
  assert.equal(farm.sun,12);assert.equal(farm.water,33);assert.equal(farm.resourceNextAt,null);
  const positions=new Set();
  for(let i=0;i<8;i++){
    const drop=x.store.getFarm(a).farm.sunDrops[0];positions.add(drop.x);
    x.collect(a);x.advance(SUN.intervalMs);
  }
  assert.ok(positions.size>1);
  x.reopen();x.advance(86400000);
  assert.equal(x.store.getFarm(a).farm.sun,20);assert.equal(x.store.getFarm(a).farm.water,33);
  x.patchFarm(a,f=>{f.water=5;});x.advance(180000*2);
  const next=x.store.getFarm(a).farm;assert.equal(next.sun,20);assert.equal(next.water,7);
});

test('old nine-card saves migrate without backfilling pickups and challenge failures roll back the whole operation',async t=>{
  const x=await fixture(t),a=x.user();
  x.plant(a,cotton);x.claim(a,0);x.collect(a);x.claim(a,1);
  x.inspect(db=>{
    db.exec(`CREATE TABLE old_claims(account TEXT NOT NULL,task_id TEXT NOT NULL,
      receipt_id TEXT NOT NULL UNIQUE REFERENCES farm_receipts(id),xp INTEGER NOT NULL,coins INTEGER NOT NULL,
      claimed_at INTEGER NOT NULL,CHECK(task_id IN (${FARM_TASKS.map(t=>"'"+t.id+"'").join(',')})),PRIMARY KEY(account,task_id)) STRICT;
      INSERT INTO old_claims SELECT * FROM farm_task_claims; DROP TABLE farm_task_claims;
      ALTER TABLE old_claims RENAME TO farm_task_claims;`);
  });
  const locked=x.snapshot();x.reopen();assert.equal(x.snapshot(),locked);
  const board=challengeFarm(x,a);assert.equal(board.read()[0].current,0);
  assert.throws(()=>x.claim(a,1),{code:'FARM_TASK_ALREADY_CLAIMED'});
  x.advance(SUN.intervalMs);
  const drop=x.store.getFarm(a).farm.sunDrops[0];x.store.savePosition(a,{scene:'farm',x:drop.x,y:drop.y});
  x.inspect(db=>db.exec("CREATE TRIGGER block_bonus_insert BEFORE INSERT ON farm_challenge_events BEGIN SELECT RAISE(ABORT,'test rollback'); END"));
  let before=x.snapshot();
  assert.throws(()=>x.store.farmAction(a,{action:'collectSun',dropId:drop.id}),/test rollback/);
  assert.equal(x.snapshot(),before);
  x.inspect(db=>db.exec('DROP TRIGGER block_bonus_insert'));
  board.gather();x.patchProfile(a,p=>{p.coins=999999990;});before=x.snapshot();
  assert.throws(()=>board.claim(0),{code:'BALANCE_LIMIT'});assert.equal(x.snapshot(),before);
  x.patchProfile(a,p=>{p.coins=2500;});assert.equal(board.claim(0).profile.coins,2550);
});
