import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {Worker} from 'node:worker_threads';
import {ApiError} from '../server/auth.mjs';
import {createStore} from '../server/store.mjs';
import {createLifeStore} from '../server/life-store.mjs';
import {createApi} from '../server/api.mjs';
import {FARM_BOOST_RULES as R} from '../server/farm-boost-catalog.mjs';
import {CROPS} from '../server/life-catalog.mjs';
import {FARM_TASKS} from '../server/farm-progress-store.mjs';

const strawberry='22000002',cotton='22000001';
function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'farm-boost-')),filename=join(dir,'world.sqlite');
  let time=2000000000000,number=7720000,instance,rolls=[],randomCalls=0,persistFailure=false;const connections=[],core=createStore({filename,now:()=>time,accountNumber:()=>String(++number)});
  function open(){
    const db=new DatabaseSync(filename,{timeout:5000});db.exec('PRAGMA foreign_keys=ON;');connections.push(db);
    const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args),transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
    const module=createLifeStore({db,one,run,transaction,now:()=>time,requireProfile:a=>core.getProfile(a)||(()=>{throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');})(),persist:p=>{
      if(persistFailure)throw Error('injected boost persist failure');const current=core.getProfile(p.account).revision??0;if(current>=Number.MAX_SAFE_INTEGER)throw new ApiError(409,'REVISION_LIMIT','版本上限');p.revision=current+1;run('UPDATE users SET profile=?,updated_at=? WHERE account=?',JSON.stringify(p),time,p.account);
    },boostRandomIndex:()=>{randomCalls++;return rolls.shift()??0;}});return {module,db};
  }
  instance=open();
  function user(name='增产盒子'){const a=core.createUser({name,passwordHash:'scrypt$isolated-boost-fixture-not-login'}).account;core.savePosition(a,{scene:'farm',x:512,y:420,visitOwner:''});instance.module.getFarm(a);return a;}
  function patchFarm(a,fn){instance.module.getFarm(a);const data=JSON.parse(instance.db.prepare('SELECT data FROM farms WHERE account=?').get(a).data);fn(data);instance.db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(data),a);}
  function patchProfile(a,fn){const p=core.getProfile(a);fn(p);instance.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a);}
  function plant(a,cropId=strawberry,count=1){instance.module.farmAction(a,{action:'buy',cropId,quantity:count});for(let plot=0;plot<count;plot++)instance.module.farmAction(a,{action:'sow',plot,cropId});}
  const act=(a,body)=>instance.module.farmAction(a,body),boost=(a,plot=0,requestId=randomUUID())=>{
    const {cropId,plantedAt}=JSON.parse(instance.db.prepare('SELECT data FROM farms WHERE account=?').get(a).data).plots[plot]??{};
    return act(a,{action:'boost',plot,requestId,cropId:cropId??strawberry,plantedAt:plantedAt??time});
  };
  const snapshot=()=>JSON.stringify(['users','farms','farm_receipts','farm_boost_attempts','farm_task_events','farm_task_claims'].map(table=>[table,instance.db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));
  function reopen(){instance.db.close();connections.splice(connections.indexOf(instance.db),1);instance=open();}
  t.after(()=>{for(const db of connections)if(db.isOpen)db.close();core.close();const target=resolve(dir);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {core,filename,get life(){return instance.module;},get db(){return instance.db;},user,patchFarm,patchProfile,plant,act,boost,snapshot,reopen,open,now:()=>time,advance:ms=>time+=ms,
    setRolls:values=>rolls=[...values],get randomCalls(){return randomCalls;},failPersist:value=>persistFailure=value};
}
async function race(x,a,ids){
  const {cropId,plantedAt}=x.life.getFarm(a).farm.plots[0];
  const start=new SharedArrayBuffer(4),workers=ids.map(requestId=>new Worker(new URL('./farm-boost-worker.mjs',import.meta.url),{execArgv:[],workerData:{filename:x.filename,account:a,now:x.now(),requestId,start,cropId,plantedAt}}));
  const ready=workers.map(w=>new Promise((resolve,reject)=>{w.once('message',m=>m.type==='ready'?resolve():reject(Error('not ready')));w.once('error',reject);})),results=workers.map(w=>new Promise((resolve,reject)=>{w.on('message',m=>{if(m.type==='result')resolve(m);});w.once('error',reject);})),exits=workers.map(w=>new Promise((resolve,reject)=>{w.once('exit',c=>c?reject(Error('worker exit '+c)):resolve());w.once('error',reject);}));
  await Promise.all(ready);Atomics.store(new Int32Array(start),0,1);Atomics.notify(new Int32Array(start),0,workers.length);const replies=await Promise.all(results);await Promise.all(exits);return replies;
}
test('boost catalog makes the confirmed one-crystal cost and unconfirmed probability, increments and limits explicit',()=>{
  assert.deepEqual([R.crystalCost,R.currency,R.successProbability,R.maxBonus,R.maxAttempts,R.allowedOnMature,R.requiresPlantIdentity],[1,'magicCrystals',0.5,10,5,false,true]);assert.deepEqual(R.successBonusValues,[1,2,3,5]);assert.equal(R.source.costConfirmedByVideo,true);assert.equal(R.source.failureConsumesCrystalConfirmedByVideo,true);
  for(const key of ['probabilityRecovered','singleSuccessIncreaseRecovered','attemptLimitRecovered','bonusLimitRecovered','harvestFormulaRecovered'])assert.equal(R.source[key],false);
  assert.equal(R.source.matureEligibilityRecovered,true);
});
test('fresh farms have zero bonus and attempts, no free crystals, and both catalog and farm expose the same rules',t=>{
  const x=fixture(t),a=x.user(),r=x.life.getFarm(a);assert.equal(r.farm.magicCrystals,0);assert.equal(r.farm.boostRules,R);assert.equal(x.life.lifeCatalog().rules.boost,R);assert.ok(r.farm.plots.every(p=>p.boostBonus===0&&p.boostAttempts===0&&!p.canBoost));assert.equal(x.db.prepare('SELECT count(*) n FROM farm_boost_attempts').get().n,0);
});
test('view uses the individual yield snapshot and a readonly visitor never receives an enabled boost',t=>{
  const x=fixture(t),a=x.user(),b=x.user('只读游客');x.plant(a);x.patchFarm(a,d=>{d.magicCrystals=2;});const own=x.life.getFarm(a).farm.plots[0];assert.equal(own.baseYield,9);assert.equal(own.expectedYield,9);assert.equal(own.canBoost,true);
  const visited=x.life.getFarm(b,a);assert.equal(visited.readOnly,true);assert.equal(visited.farm.plots[0].canBoost,false);assert.equal(visited.farm.plots[0].baseYield,9);x.patchFarm(a,d=>{delete d.plots[0].growthRules.expectedYield;});assert.equal(x.life.getFarm(a).farm.plots[0].expectedYield,null);assert.equal(x.life.getFarm(a).farm.plots[1].baseYield,null);
});
// Preserve coverage of the five-attempt policy for plants sown before
// farm-balance-v1. New plants (below) are limited to two attempts and +1.
function legacyPlant(x,owner){
  x.patchFarm(owner,d=>{
    const rules=d.plots[0].growthRules;
    for(const key of ['balanceVersion','boostMaxAttempts','boostMaxBonus','butterflyMaxReduction'])delete rules[key];
  });
}
test('legacy success consumes one real crystal and records its outcome without changing coins, XP, growth timers or care rules',t=>{
  const x=fixture(t),a=x.user();x.plant(a);legacyPlant(x,a);x.patchFarm(a,d=>{d.magicCrystals=4;});const before=x.life.getFarm(a),p=x.core.getProfile(a);x.setRolls([1,2]);const r=x.boost(a,0,'boost-success-request');assert.equal(r.replayed,false);assert.deepEqual(r.boost,{plot:0,cropId:strawberry,plantedAt:x.now(),success:true,rolledBonus:3,addedBonus:3,totalBonus:3,attempts:1,crystalCost:1,crystalDelta:-1});
  assert.equal(r.farm.magicCrystals,3);assert.equal(r.profile.coins,p.coins);assert.equal(r.farm.xp,before.farm.xp);assert.equal(r.profile.revision,p.revision+1);assert.deepEqual(r.farm.plots[0].growthRules,before.farm.plots[0].growthRules);assert.equal(r.farm.plots[0].readyAt,before.farm.plots[0].readyAt);assert.equal(r.farm.plots[0].boostRemainingAttempts,4);
  const receipt=x.db.prepare('SELECT * FROM farm_receipts WHERE id=?').get(r.receiptId);assert.equal(receipt.action,'boost');assert.equal(receipt.actor,a);assert.equal(receipt.owner,a);assert.equal(receipt.crystal_delta,-1);assert.equal(JSON.parse(receipt.detail).boost.totalBonus,3);
});
test('failure still consumes exactly one crystal and one attempt but never adds yield or extra progress',t=>{
  const x=fixture(t),a=x.user();x.plant(a);x.patchFarm(a,d=>{d.magicCrystals=2;});const xp=x.life.getFarm(a).farm.xp;x.setRolls([0]);const r=x.boost(a);assert.equal(r.boost.success,false);assert.equal(r.boost.addedBonus,0);assert.equal(r.farm.magicCrystals,1);assert.equal(r.farm.plots[0].boostAttempts,1);assert.equal(r.farm.plots[0].boostBonus,0);assert.equal(r.farm.xp,xp);assert.equal(x.randomCalls,1);
});
test('same nonce never rerolls or spends again and changing the target plot conflicts without mutation',t=>{
  const x=fixture(t),a=x.user();x.plant(a,strawberry,2);x.patchFarm(a,d=>{d.magicCrystals=4;});x.setRolls([1,0]);const first=x.boost(a,0,'stable-boost-request'),before=x.snapshot(),calls=x.randomCalls;
  const repeat=x.boost(a,0,'stable-boost-request');assert.equal(repeat.replayed,true);assert.equal(repeat.receiptId,first.receiptId);assert.deepEqual(repeat.boost,first.boost);assert.equal(x.randomCalls,calls);assert.equal(x.snapshot(),before);assert.throws(()=>x.boost(a,1,'stable-boost-request'),{code:'BOOST_REQUEST_CONFLICT'});assert.equal(x.snapshot(),before);
});
test('coins cannot substitute for crystals and source aliases or client outcomes cannot be injected',t=>{
  const x=fixture(t),a=x.user();x.plant(a);let before=x.snapshot();assert.throws(()=>x.boost(a),{code:'CRYSTALS_REQUIRED'});assert.equal(x.snapshot(),before);
  for(const extra of [{owner:'7729999'},{account:'7729999'},{seedId:strawberry},{cost:0},{coins:1},{magicCrystals:99},{success:true},{rolledBonus:5},{chance:1},{at:x.now()}]){before=x.snapshot();assert.throws(()=>x.act(a,{action:'boost',plot:0,requestId:'forged-boost-request',...extra}),{code:'UNKNOWN_FIELD'});assert.equal(x.snapshot(),before);}assert.equal(x.randomCalls,0);
});
test('the farm owner must select a matching unlocked planting before it matures',t=>{
  const x=fixture(t),a=x.user();x.patchFarm(a,d=>{d.magicCrystals=5;});assert.throws(()=>x.boost(a),{code:'FARM_PLANT_CHANGED'});assert.throws(()=>x.boost(a,4),{code:'PLOT_LOCKED'});x.plant(a);x.core.savePosition(a,{scene:'coffee2'});assert.throws(()=>x.boost(a),{code:'FARM_BOOST_SCENE_REQUIRED'});
  x.patchProfile(a,p=>{p.scene='farm';p.visitOwner='7729999';});assert.throws(()=>x.boost(a),{code:'FARM_BOOST_SCENE_REQUIRED'});x.patchProfile(a,p=>{p.visitOwner=a;});x.advance(CROPS.find(c=>c.id===strawberry).growthMs);const view=x.life.getFarm(a).farm;
  assert.equal(view.plots[0].ready,true);assert.equal(view.plots[0].canBoost,false);
  const before=x.snapshot();assert.throws(()=>x.boost(a),{code:'FARM_BOOST_MATURE'});
  assert.equal(x.snapshot(),before);assert.equal(x.randomCalls,0);
});
test('five failed attempts cannot be bypassed by new nonces and an achieved bonus cap refuses unnecessary further crystal spend',t=>{
  const x=fixture(t),a=x.user(),b=x.user('另一增产盒子');for(const owner of [a,b]){x.plant(owner);legacyPlant(x,owner);x.patchFarm(owner,d=>{d.magicCrystals=10;});}
  for(let i=0;i<5;i++)x.boost(a);let before=x.snapshot(),calls=x.randomCalls;assert.throws(()=>x.boost(a),{code:'FARM_BOOST_ATTEMPT_LIMIT'});assert.equal(x.snapshot(),before);assert.equal(x.randomCalls,calls);assert.equal(x.life.getFarm(a).farm.magicCrystals,5);
  x.setRolls([1,3,1,2,1,3]);x.boost(b);x.boost(b);const third=x.boost(b);assert.equal(third.boost.rolledBonus,5);assert.equal(third.boost.addedBonus,2);assert.equal(third.boost.totalBonus,10);assert.equal(third.farm.plots[0].canBoost,false);before=x.snapshot();assert.throws(()=>x.boost(b),{code:'FARM_BOOST_BONUS_LIMIT'});assert.equal(x.snapshot(),before);assert.equal(x.life.getFarm(b).farm.magicCrystals,7);
});
test('new strawberry harvest uses boost once while its zero care-yield snapshot remains unchanged and each new plant resets limits',t=>{
  const x=fixture(t),a=x.user();x.plant(a);x.patchFarm(a,d=>{d.magicCrystals=2;});x.setRolls([1,0]);const success=x.boost(a,0,'previous-plant-boost');assert.equal(success.boost.totalBonus,1);assert.equal(success.farm.plots[0].canBoost,false);assert.throws(()=>x.boost(a),{code:'FARM_BOOST_BONUS_LIMIT'});x.act(a,{action:'water',plot:0});x.act(a,{action:'sun',plot:0});assert.equal(x.life.getFarm(a).farm.plots[0].growthRules.careWaterYieldBonus,0);x.advance(540000);const r=x.act(a,{action:'harvest',plot:0});assert.deepEqual(r.harvest,{cropId:strawberry,quantity:10,xp:3,boostBonus:1});assert.equal(r.farm.plots[0].boostAttempts,0);assert.equal(r.farm.plots[0].boostBonus,0);
  const before=x.snapshot();assert.throws(()=>x.act(a,{action:'harvest',plot:0}),{code:'PLOT_EMPTY'});assert.equal(x.snapshot(),before);x.plant(a);const planted=x.snapshot(),repeat=x.act(a,{action:'boost',plot:0,requestId:'previous-plant-boost',cropId:strawberry,plantedAt:success.boost.plantedAt});assert.equal(repeat.replayed,true);assert.equal(repeat.boost.totalBonus,1);assert.equal(repeat.farm.plots[0].boostBonus,0);assert.equal(repeat.farm.plots[0].boostAttempts,0);assert.equal(x.snapshot(),planted);
});
test('legacy planted snapshots, timing and inventory survive migration and reopening, and their harvest adds only the recorded boost',t=>{
  const x=fixture(t),a=x.user();x.patchFarm(a,d=>{d.magicCrystals=3;d.plots[0]={id:0,cropId:strawberry,plantedAt:x.now()-1000,readyAt:x.now()+35000,watered:true,sunned:false,growthRules:null};});const old=x.life.getFarm(a).farm.plots[0];assert.equal(old.growthRules.yield,2);assert.equal(old.growthRules.xp,5);assert.equal(old.boostBonus,0);
  x.setRolls([1,2]);const boosted=x.boost(a,0,'old-snapshot-boost');assert.equal(boosted.farm.plots[0].readyAt,old.readyAt);assert.deepEqual(boosted.farm.plots[0].growthRules,old.growthRules);x.reopen();const view=x.life.getFarm(a);assert.equal(view.farm.plots[0].boostBonus,3);assert.deepEqual(view.farm.plots[0].growthRules,old.growthRules);const before=x.snapshot();assert.equal(x.boost(a,0,'old-snapshot-boost').replayed,true);assert.equal(x.snapshot(),before);x.advance(35000);assert.deepEqual(x.act(a,{action:'harvest',plot:0}).harvest,{cropId:strawberry,quantity:6,xp:5,boostBonus:3});
});
test('invalid RNG, persistence failure and SQL rejection cannot leave a negative crystal balance, attempt or receipt',t=>{
  const x=fixture(t),a=x.user();x.plant(a);x.patchFarm(a,d=>{d.magicCrystals=3;});let before=x.snapshot();x.setRolls([2]);assert.throws(()=>x.boost(a,0,'failed-boost-request'),{code:'FARM_BOOST_RANDOM_INVALID'});assert.equal(x.snapshot(),before);x.setRolls([1,4]);assert.throws(()=>x.boost(a,0,'failed-boost-request'),{code:'FARM_BOOST_RANDOM_INVALID'});assert.equal(x.snapshot(),before);
  x.setRolls([1,0]);x.failPersist(true);assert.throws(()=>x.boost(a,0,'failed-boost-request'),/injected boost persist failure/);assert.equal(x.snapshot(),before);x.failPersist(false);
  x.db.exec("CREATE TRIGGER fixture_boost_failure BEFORE INSERT ON farm_boost_attempts BEGIN SELECT RAISE(ABORT,'injected boost SQL failure'); END;");assert.throws(()=>x.boost(a,0,'failed-boost-request'),/injected boost SQL failure/);assert.equal(x.snapshot(),before);x.db.exec('DROP TRIGGER fixture_boost_failure;');assert.equal(x.boost(a,0,'failed-boost-request').farm.magicCrystals,2);
});
test('nonce and plot validation never run the RNG, and corrupted new state is rejected instead of replaced',t=>{
  const x=fixture(t),a=x.user();x.plant(a);x.patchFarm(a,d=>{d.magicCrystals=2;});for(const plot of [-1,12,1.5,'0'])assert.throws(()=>x.boost(a,plot),{code:'INVALID_PLOT'});for(const requestId of [undefined,'short','bad nonce',123])assert.throws(()=>x.act(a,{action:'boost',plot:0,requestId}),{code:'INVALID_BOOST_REQUEST'});assert.equal(x.randomCalls,0);
  for(const patch of [{boostBonus:-1},{boostBonus:11},{boostAttempts:6},{boostAttempts:1.5}]){const row=x.db.prepare('SELECT data FROM farms WHERE account=?').get(a),data=JSON.parse(row.data);Object.assign(data.plots[0],patch);x.db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(data),a);const before=x.snapshot();assert.throws(()=>x.boost(a),{code:'FARM_BOOST_DATA_INVALID'});assert.equal(x.snapshot(),before);x.db.prepare('UPDATE farms SET data=? WHERE account=?').run(row.data,a);}
});
test('SQL enforces the true actor, plot, result and negative crystal receipt rather than trusting a foreign or invented parent receipt',t=>{
  const x=fixture(t),a=x.user(),b=x.user('另一增产者');x.plant(a);x.patchFarm(a,d=>{d.magicCrystals=2;});x.setRolls([1,0]);const r=x.boost(a,0,'valid-ledger-boost'),row=x.db.prepare('SELECT * FROM farm_boost_attempts WHERE id=?').get(r.receiptId),insert=x.db.prepare('INSERT INTO farm_boost_attempts VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const vals=[row.id,row.account,row.request_id,row.request_hash,row.plot,row.crop_id,row.planted_at,row.success,row.rolled_bonus,row.added_bonus,row.total_bonus,row.attempt,row.crystal_cost,row.created_at];
  for(const [index,value] of [[1,b],[2,'invented-ledger-request'],[4,1],[5,cotton],[6,row.planted_at-1],[7,0],[8,2],[9,2],[10,2],[11,2],[13,row.created_at+1]]){const bad=[...vals];bad[index]=value;assert.throws(()=>insert.run(...bad),/farm boost receipt mismatch/);}assert.equal(x.db.prepare('SELECT count(*) n FROM farm_boost_attempts').get().n,1);
});
test('magic-crystal collection task counts actual care receipts and boost consumption never manufactures or removes its progress',t=>{
  const x=fixture(t),a=x.user(),claim=index=>x.act(a,{action:'claimTask',taskId:FARM_TASKS[index].id});x.plant(a,cotton,4);claim(0);const drop=x.life.getFarm(a).farm.sunDrops[0];x.core.savePosition(a,{scene:'farm',x:drop.x,y:drop.y,visitOwner:''});x.act(a,{action:'collectSun',dropId:drop.id});x.advance(180000);for(let plot=0;plot<4;plot++)x.act(a,{action:'harvest',plot});claim(2);x.plant(a,strawberry,4);claim(3);x.act(a,{action:'buyWater',quantity:1,requestId:'boost-task-buy-water'});claim(4);x.act(a,{action:'water',plot:0});claim(5);x.act(a,{action:'sun',plot:0});claim(6);
  x.act(a,{action:'water',plot:1});const before=x.life.getFarm(a);assert.equal(before.farm.tasks[7].current,1);x.boost(a);const after=x.life.getFarm(a);assert.equal(after.farm.tasks[7].current,1);assert.equal(after.farm.magicCrystals,before.farm.magicCrystals-1);x.act(a,{action:'sun',plot:1});assert.equal(x.life.getFarm(a).farm.tasks[7].current,2);
});
test('real HTTP uses only the cookie actor, protects origin and owner fields, and concurrent duplicate requests debit once',async t=>{
  const x=fixture(t),a=x.user(),b=x.user('另一盒子');for(const owner of [a,b]){x.plant(owner);x.patchFarm(owner,d=>{d.magicCrystals=2;});}const session=x.core.createSession(a),api=createApi({store:{...x.core,farmAction:(...args)=>x.life.farmAction(...args)},rateLimits:false,now:x.now});
  const server=createServer((req,res)=>api(req,res));server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));const origin='http://127.0.0.1:'+server.address().port,body={action:'boost',plot:0,requestId:'http-boost-request',cropId:strawberry,plantedAt:x.now()},send=async(payload=body,otherOrigin=origin,cookie='box_session='+session.token)=>{const r=await fetch(origin+'/api/farm/action',{method:'POST',headers:{Origin:otherOrigin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(payload)});return {status:r.status,body:await r.json()};};
  assert.equal((await send(body,'https://foreign.invalid')).status,403);assert.equal((await send(body,origin,'')).status,401);assert.equal((await send({...body,owner:b})).status,400);assert.equal((await send({...body,success:true})).status,400);x.setRolls([1,0]);const replies=await Promise.all([send(),send()]);assert.ok(replies.every(r=>r.status===200));assert.equal(replies[0].body.receiptId,replies[1].body.receiptId);assert.equal(replies.filter(r=>r.body.replayed).length,1);assert.equal(x.life.getFarm(a).farm.magicCrystals,1);assert.equal(x.life.getFarm(b).farm.magicCrystals,2);
});
test('real worker threads racing the same nonce produce one persistent outcome and no second crystal debit',{timeout:15000},async t=>{
  const x=fixture(t),a=x.user();x.plant(a);x.patchFarm(a,d=>{d.magicCrystals=2;});const replies=await race(x,a,['worker-repeat-boost','worker-repeat-boost']);assert.ok(replies.every(r=>r.ok));assert.equal(replies.filter(r=>!r.replayed).length,1);assert.equal(replies[0].receiptId,replies[1].receiptId);assert.equal(x.life.getFarm(a).farm.magicCrystals,1);assert.equal(x.life.getFarm(a).farm.plots[0].boostAttempts,1);
});
test('real worker threads cannot spend the last crystal or exceed the final per-plant attempt twice',{timeout:15000},async t=>{
  const x=fixture(t),a=x.user();x.plant(a);x.patchFarm(a,d=>{d.magicCrystals=2;});x.boost(a);const replies=await race(x,a,['worker-first-final-boost','worker-second-final-boost']);assert.equal(replies.filter(r=>r.ok).length,1);assert.equal(replies.find(r=>!r.ok).code,'FARM_BOOST_ATTEMPT_LIMIT');const view=x.life.getFarm(a);assert.equal(view.farm.magicCrystals,0);assert.equal(view.farm.plots[0].boostAttempts,2);assert.equal(x.db.prepare('SELECT count(*) n FROM farm_boost_attempts').get().n,2);
});
