import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {Worker} from 'node:worker_threads';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {CROPS,lifeCatalog} from '../server/life-catalog.mjs';
import {FARM_SOW_RULES,farmSowClock} from '../server/farm-sow-store.mjs';
const potato='22000003';
function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'farm-sowing-')),filename=join(dir,'world.sqlite');
  let time=Date.UTC(2026,9,6,3),number=7810000,store;const stores=[];
  const open=()=>{const s=createStore({filename,now:()=>time,accountNumber:()=>String(++number)});stores.push(s);return s;};store=open();
  function inspect(fn){const db=new DatabaseSync(filename,{timeout:5000});db.exec('PRAGMA foreign_keys=ON');try{return fn(db);}finally{db.close();}}
  function user(name='播种盒子'){const a=store.createUser({name,passwordHash:'scrypt$isolated-sowing-fixture-not-login'}).account;store.getFarm(a);patchFarm(a,f=>{f.xp=60;});return a;}
  function patchProfile(a,fn){inspect(db=>{const p=store.getProfile(a);fn(p);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a);});}
  function patchFarm(a,fn){inspect(db=>{const f=JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(a).data);fn(f);db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(f),a);});}
  const snapshot=()=>inspect(db=>JSON.stringify(['users','farms','farm_receipts','farm_sowing_days','farm_planting_clocks','farm_task_sows','farm_task_events'].map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()])));
  const plantIdentity=(a,plot=0)=>inspect(db=>{const row=JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(a).data).plots[plot];return {cropId:row?.cropId??potato,plantedAt:row?.plantedAt??0};});
  const action=(a,body)=>store.farmAction(a,body),buy=(a,quantity=20)=>action(a,{action:'buy',cropId:potato,quantity}),sow=(a,plot=0)=>action(a,{action:'sow',cropId:potato,plot}),remove=(a,plot=0)=>action(a,{action:'remove',plot,...plantIdentity(a,plot)});
  function cycle(a,n){for(let i=0;i<n;i++){sow(a);remove(a);}}
  t.after(()=>{for(const s of stores)s.close();const target=resolve(dir);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {get store(){return store;},filename,inspect,user,patchProfile,patchFarm,snapshot,plantIdentity,action,buy,sow,remove,cycle,now:()=>time,setTime:n=>time=n,advance:ms=>time+=ms,reopen:()=>{store.close();store=open();return store;}};
}
const rejected=(fn,code)=>assert.throws(fn,e=>e.code===code);

test('episode 2 potato facts and ten-sow ceiling are explicit while other rules stay reconstructed',()=>{
  const p=CROPS.find(c=>c.id===potato);assert.equal(p.seedPrice,21);assert.equal(p.growthMs,900000);assert.equal(p.seedSkuRecovered,undefined);assert.equal(p.source.seedSkuRecovered,false);
  assert.equal(p.source.seedPriceConfirmedByVideo,true);assert.equal(p.source.growthConfirmedByVideo,true);assert.equal(p.source.harvestXpConfirmedByVideo,true);assert.equal(p.source.sellPriceConfirmedByVideo,false);assert.equal(p.economyReconstructed,true);
  assert.equal(p.yield,8);assert.equal(p.xp,5);assert.equal(p.sellPrice,5);assert.equal(CROPS.length,43);assert.deepEqual(CROPS.slice(0,4).map(c=>c.id),['22000002','22000001','22000004','22000005']);
  assert.equal(lifeCatalog().rules.sowing.dailyLimit,10);assert.equal(FARM_SOW_RULES.resetReconstructed,true);assert.equal(FARM_SOW_RULES.source.historicalTimezoneRecovered,false);
});

test('authenticated potato purchase debits 21 each and new unwatered planting lasts fifteen minutes',t=>{
  const x=fixture(t),a=x.user();let r=x.buy(a,2);assert.equal(r.purchase.cost,42);assert.equal(r.profile.coins,2958);assert.equal(r.farm.seeds[potato],2);
  r=x.sow(a);assert.equal(r.farm.plots[0].readyAt,x.now()+900000);assert.equal(r.farm.plots[0].growthRules.growthMs,900000);assert.equal(r.farm.plots[0].sowRemaining,9);
  x.advance(899999);rejected(()=>x.action(a,{action:'harvest',plot:0}),'CROP_NOT_READY');x.advance(1);r=x.action(a,{action:'harvest',plot:0});assert.equal(r.harvest.quantity,8);assert.equal(r.farm.plots[0].sownToday,1);assert.equal(r.farm.plots[0].sowRemaining,9);
});

test('ten committed sows count per owner and plot; removal never refunds seeds or a daily chance',t=>{
  const x=fixture(t),a=x.user(),b=x.user('另一农场');x.buy(a,15);
  for(let i=1;i<=10;i++){let r=x.sow(a);assert.equal(r.farm.plots[0].sownToday,i);assert.equal(r.farm.plots[0].sowRemaining,10-i);const profile=r.profile,farm=r.farm;
    r=x.remove(a);assert.deepEqual(r.removal,{plot:0,cropId:potato});assert.equal(r.farm.seeds[potato],15-i);assert.equal(r.farm.plots[0].cropId,null);assert.equal(r.farm.plots[0].sowRemaining,10-i);assert.equal(r.profile.coins,profile.coins);assert.equal(r.farm.xp,farm.xp);assert.equal(r.farm.magicCrystals,farm.magicCrystals);assert.deepEqual(r.farm.produce,farm.produce);}
  const before=x.snapshot();rejected(()=>x.sow(a),'FARM_SOW_DAILY_LIMIT');assert.equal(x.snapshot(),before);assert.equal(x.store.getFarm(a).farm.seeds[potato],5);
  assert.equal(x.sow(a,1).farm.plots[1].sowRemaining,9);assert.equal(x.store.getFarm(b).farm.plots[0].sowRemaining,10);
});

test('Shanghai calendar midnight resets exactly, with no carry-over and persistent earlier-day counts',t=>{
  const x=fixture(t);x.setTime(Date.UTC(2026,9,6,15,59,59,999));const a=x.user();x.buy(a);x.cycle(a,10);let f=x.store.getFarm(a).farm;
  assert.equal(f.sowing.day,'2026-10-06');assert.equal(f.sowing.timezone,'Asia/Shanghai');assert.equal(f.sowing.nextResetAt,x.now()+1);assert.equal(f.plots[0].sowRemaining,0);
  x.advance(1);f=x.store.getFarm(a).farm;assert.equal(f.sowing.day,'2026-10-07');assert.equal(f.plots[0].sowRemaining,10);assert.equal(x.sow(a).farm.plots[0].sowRemaining,9);x.remove(a);
  x.advance(8*86400000);assert.equal(x.store.getFarm(a).farm.plots[0].sowRemaining,10);assert.equal(x.inspect(db=>db.prepare('SELECT count(*) n FROM farm_sowing_days WHERE account=?').get(a).n),2);
});

test('invalid sow/remove requests and failed validation consume neither daily count nor crops',t=>{
  const x=fixture(t),a=x.user(),b=x.user('田块朋友');x.buy(a,2);const initial=x.snapshot();
  for(const extra of [{sownToday:0},{sowRemaining:10},{day:'2026-10-01'},{owner:b},{quantity:1}])rejected(()=>x.action(a,{action:'sow',plot:0,cropId:potato,...extra}),'UNKNOWN_FIELD');
  rejected(()=>x.sow(a,4),'PLOT_LOCKED');rejected(()=>x.remove(a),'FARM_PLANT_CHANGED');assert.equal(x.snapshot(),initial);x.sow(a);const planted=x.snapshot(),identity=x.plantIdentity(a),valid={action:'remove',plot:0,...identity};
  for(const extra of [{owner:b},{quantity:1},{refund:true},{sowRemaining:10}])rejected(()=>x.action(a,{...valid,...extra}),'UNKNOWN_FIELD');
  for(const body of [{action:'remove',plot:0},{action:'remove',plot:0,cropId:potato},{action:'remove',plot:0,plantedAt:identity.plantedAt},...[null,0,false,''].map(cropId=>({...valid,cropId})),...[-1,0.1,String(identity.plantedAt),null,NaN].map(plantedAt=>({...valid,plantedAt}))])rejected(()=>x.action(a,body),'INVALID_PLANT_IDENTITY');
  for(const changed of [{cropId:'22000001'},{cropId:'unrecognized-valid-id'},{plantedAt:identity.plantedAt+1}])rejected(()=>x.action(a,{...valid,...changed}),'FARM_PLANT_CHANGED');
  for(const plot of [-1,12,0.1,'0',null])rejected(()=>x.remove(a,plot),'INVALID_PLOT');rejected(()=>x.remove(a,4),'PLOT_LOCKED');rejected(()=>x.sow(a),'PLOT_OCCUPIED');rejected(()=>x.remove(b),'FARM_PLANT_CHANGED');assert.equal(x.snapshot(),planted);
});

test('stale removal cannot delete the same crop replanted after another tab harvests',t=>{
  const x=fixture(t),a=x.user();x.buy(a,3);x.sow(a);const confirmation={action:'remove',plot:0,...x.plantIdentity(a)};
  x.advance(900000);x.action(a,{action:'harvest',plot:0});let before=x.snapshot();rejected(()=>x.action(a,confirmation),'FARM_PLANT_CHANGED');assert.equal(x.snapshot(),before);
  const newPlant=x.sow(a).farm.plots[0];assert.equal(newPlant.cropId,confirmation.cropId);assert.notEqual(newPlant.plantedAt,confirmation.plantedAt);before=x.snapshot();
  rejected(()=>x.action(a,confirmation),'FARM_PLANT_CHANGED');assert.equal(x.snapshot(),before);assert.equal(x.store.getFarm(a).farm.plots[0].sownToday,2);
  assert.equal(x.remove(a).farm.plots[0].cropId,null);
});

test('stale removal cannot delete a different crop replanted after another tab removes',t=>{
  const x=fixture(t),a=x.user();x.buy(a,2);x.action(a,{action:'buy',cropId:'22000001',quantity:1});x.sow(a);const confirmation={action:'remove',plot:0,...x.plantIdentity(a)};
  x.remove(a);x.advance(1);x.action(a,{action:'sow',plot:0,cropId:'22000001'});const before=x.snapshot();rejected(()=>x.action(a,confirmation),'FARM_PLANT_CHANGED');assert.equal(x.snapshot(),before);
  const f=x.store.getFarm(a).farm;assert.equal(f.plots[0].cropId,'22000001');assert.equal(f.plots[0].sownToday,2);assert.equal(x.remove(a).farm.plots[0].sowRemaining,8);
});

test('same-millisecond replant has a unique persisted identity and rejects the old confirmation across reopen',t=>{
  const x=fixture(t),a=x.user();x.buy(a,4);const first=x.sow(a).farm.plots[0],confirmation={action:'remove',plot:0,cropId:first.cropId,plantedAt:first.plantedAt};x.remove(a);
  const second=x.sow(a).farm.plots[0];assert.equal(x.now(),first.plantedAt);assert.equal(second.plantedAt,first.plantedAt+1);assert.equal(second.readyAt,second.plantedAt+900000);
  let before=x.snapshot();rejected(()=>x.action(a,confirmation),'FARM_PLANT_CHANGED');assert.equal(x.snapshot(),before);x.remove(a);x.reopen();
  const third=x.sow(a).farm.plots[0];assert.equal(third.plantedAt,second.plantedAt+1);before=x.snapshot();rejected(()=>x.action(a,{...confirmation,plantedAt:second.plantedAt}),'FARM_PLANT_CHANGED');assert.equal(x.snapshot(),before);
  assert.equal(third.sownToday,3);assert.equal(third.sowRemaining,7);assert.equal(x.inspect(db=>db.prepare('SELECT last_planted_at FROM farm_planting_clocks WHERE account=? AND plot=0').get(a).last_planted_at),third.plantedAt);
});

test('profile or farm persistence failure rolls back sow counter seed snapshot receipt and revision together',t=>{
  const x=fixture(t),a=x.user();x.buy(a,3);const rev=x.store.getProfile(a).revision;x.patchProfile(a,p=>{p.revision=Number.MAX_SAFE_INTEGER;});let before=x.snapshot();rejected(()=>x.sow(a),'REVISION_LIMIT');assert.equal(x.snapshot(),before);
  x.patchProfile(a,p=>{p.revision=rev;});x.inspect(db=>db.exec("CREATE TRIGGER fail_sowing_farm_save BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'injected sow save failure'); END;"));
  before=x.snapshot();assert.throws(()=>x.sow(a),/injected sow save failure/);assert.equal(x.snapshot(),before);x.inspect(db=>db.exec('DROP TRIGGER fail_sowing_farm_save'));assert.equal(x.sow(a).farm.plots[0].sowRemaining,9);
  x.patchProfile(a,p=>{p.revision=Number.MAX_SAFE_INTEGER;});before=x.snapshot();rejected(()=>x.remove(a),'REVISION_LIMIT');assert.equal(x.snapshot(),before);assert.equal(x.store.getFarm(a).farm.plots[0].cropId,potato);
});

test('mature or cared plants can be removed but no produce XP currency or care resource is returned',t=>{
  const x=fixture(t),a=x.user();x.buy(a,2);x.sow(a);x.action(a,{action:'water',plot:0});x.action(a,{action:'sun',plot:0});
  x.patchFarm(a,f=>{f.plots[0].boostBonus=1;f.plots[0].boostAttempts=1;});x.advance(900000);const before=x.store.getFarm(a),r=x.remove(a);
  for(const key of ['water','sun','xp','magicCrystals'])assert.equal(r.farm[key],before.farm[key]);assert.deepEqual(r.farm.produce,before.farm.produce);assert.deepEqual(r.farm.seeds,before.farm.seeds);assert.equal(r.profile.coins,before.profile.coins);
  assert.equal(r.farm.plots[0].ready,false);assert.equal(r.farm.plots[0].watered,false);assert.equal(r.farm.plots[0].sunned,false);assert.equal(r.farm.plots[0].boostBonus,0);assert.equal(r.farm.plots[0].boostAttempts,0);assert.equal(r.farm.plots[0].growthRules,null);assert.equal(r.farm.plots[0].sownToday,1);
});

test('SQLite reopen retains counts, migrates pre-ledger receipts once and preserves old potato growth snapshots',t=>{
  const x=fixture(t),a=x.user();x.buy(a);x.cycle(a,3);x.sow(a);x.patchFarm(a,f=>{f.plots[0].readyAt=f.plots[0].plantedAt+90000;f.plots[0].growthRules={...f.plots[0].growthRules,growthMs:90000};});
  let f=x.store.getFarm(a).farm;const old=f.plots[0].growthRules,oldPlantedAt=f.plots[0].plantedAt;x.reopen();f=x.store.getFarm(a).farm;assert.equal(f.plots[0].sownToday,4);assert.deepEqual(f.plots[0].growthRules,old);assert.equal(f.plots[0].readyAt,oldPlantedAt+90000);
  x.inspect(db=>db.prepare('DELETE FROM farm_sowing_days WHERE account=?').run(a));x.reopen();assert.equal(x.store.getFarm(a).farm.plots[0].sownToday,4);x.reopen();assert.equal(x.store.getFarm(a).farm.plots[0].sownToday,4);
  x.patchFarm(a,f=>{f.plots[0].growthRules=null;});f=x.store.getFarm(a).farm;assert.equal(f.plots[0].growthRules.growthMs,90000);assert.equal(f.plots[0].readyAt,oldPlantedAt+90000);assert.equal(f.plots[0].plantedAt,oldPlantedAt);assert.equal(x.action(a,{action:'remove',plot:0,cropId:f.plots[0].cropId,plantedAt:f.plots[0].plantedAt}).farm.plots[0].cropId,null);
});

test('malformed server clocks cannot persist a sow or removal',t=>{
  const x=fixture(t),a=x.user();x.buy(a);x.sow(a);const before=x.snapshot();
  for(const time of [-1,1.1,NaN,253402272000000]){x.setTime(time);rejected(()=>x.remove(a),'FARM_SOW_TIME_INVALID');assert.equal(x.snapshot(),before);assert.throws(()=>farmSowClock(time),{code:'FARM_SOW_TIME_INVALID'});}
});

test('real concurrent SQLite connections cannot both plant the tenth remaining chance',async t=>{
  const x=fixture(t),a=x.user();x.buy(a);x.cycle(a,9);const start=new SharedArrayBuffer(4),workers=[0,1,2].map(()=>new Worker(new URL('./farm-sow-worker.mjs',import.meta.url),{execArgv:[],workerData:{filename:x.filename,account:a,now:x.now(),start}}));
  const ready=workers.map(w=>new Promise((resolve,reject)=>{w.once('message',m=>m.type==='ready'?resolve():reject(Error('not ready')));w.once('error',reject);}));
  const replies=workers.map(w=>new Promise((resolve,reject)=>{w.on('message',m=>{if(m.type==='result')resolve(m);});w.once('error',reject);})),exits=workers.map(w=>new Promise((resolve,reject)=>{w.once('exit',c=>c?reject(Error('worker exit '+c)):resolve());w.once('error',reject);}));
  await Promise.all(ready);Atomics.store(new Int32Array(start),0,1);Atomics.notify(new Int32Array(start),0,workers.length);const results=await Promise.all(replies);await Promise.all(exits);
  assert.equal(results.filter(r=>r.ok).length,1);assert.ok(results.filter(r=>!r.ok).every(r=>r.code==='PLOT_OCCUPIED'));assert.equal(x.store.getFarm(a).farm.plots[0].sownToday,10);assert.equal(x.store.getFarm(a).farm.seeds[potato],10);
  x.remove(a);const before=x.snapshot();rejected(()=>x.sow(a),'FARM_SOW_DAILY_LIMIT');assert.equal(x.snapshot(),before);
});

test('HTTP farm action enforces authentication exact fields and per-slot ceiling; removes return current server counts',async t=>{
  const x=fixture(t),a=x.user(),session=x.store.createSession(a),api=createApi({store:x.store,now:x.now,rateLimits:false});
  const server=createServer((req,res)=>api(req,res));server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;t.after(()=>new Promise(done=>server.close(done)));
  async function request(body,cookie=`box_session=${session.token}`){const r=await fetch(origin+'/api/farm/action',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});return {status:r.status,body:await r.json()};}
  assert.equal((await request({action:'remove',plot:0},'')).status,401);assert.equal((await request({action:'sow',plot:0,cropId:potato,sowRemaining:10})).status,400);
  x.buy(a);x.cycle(a,9);let r=await request({action:'sow',plot:0,cropId:potato});assert.equal(r.status,200);assert.equal(r.body.farm.plots[0].sowRemaining,0);
  const planted=r.body.farm.plots[0],confirmation={action:'remove',plot:0,cropId:planted.cropId,plantedAt:planted.plantedAt};let before=x.snapshot();r=await request({action:'remove',plot:0});assert.equal(r.status,400);assert.equal(r.body.code,'INVALID_PLANT_IDENTITY');assert.equal(x.snapshot(),before);
  r=await request(confirmation);assert.equal(r.status,200);assert.deepEqual(r.body.removal,{plot:0,cropId:potato});assert.equal(r.body.farm.sowing.timezone,'Asia/Shanghai');assert.equal(r.body.farm.plots[0].sowRemaining,0);
  before=x.snapshot();r=await request(confirmation);assert.equal(r.status,409);assert.equal(r.body.code,'FARM_PLANT_CHANGED');assert.equal(x.snapshot(),before);
  r=await request({action:'sow',plot:0,cropId:potato});assert.equal(r.status,409);assert.equal(r.body.code,'FARM_SOW_DAILY_LIMIT');assert.equal(x.snapshot(),before);
});
