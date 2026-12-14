import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {Worker} from 'node:worker_threads';
import {mkdirSync,mkdtempSync,readFileSync,lstatSync,realpathSync,rmSync} from 'node:fs';
import {dirname,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createLifeStore,EPISODE2_ORDINARY_SEED_MIGRATION_ID,EPISODE2_FIRST_MARKET_SEED_MIGRATION_ID,EPISODE2_MUSICFLOWER_SEED_MIGRATION_ID as migrationId} from '../server/life-store.mjs';
import {CROPS,FARM_SEEDS,lifeCatalog} from '../server/life-catalog.mjs';
import {ordinarySeedSourceByProductId} from '../server/farm-ordinary-seed-source.mjs';

// Portable legacy fixture: build the exact old rows in the test DB. A fresh
// checkout must not need a second copy of, or execute code from, r25.
import {farmRecipeQuotes} from '../server/farm-balance-catalog.mjs';
import {SEED_RECIPES,priorPlantingSeed} from '../server/life-catalog.mjs';
const candidate=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const legacyRecipes=()=>farmRecipeQuotes(SEED_RECIPES,FARM_SEEDS.map(row=>
  row.id===ID ? {...row,seedPrice:122}:row));
const ID='22000050',OLD_MS=435000,NEW_MS=900000;
const oldMarkerIds=[EPISODE2_ORDINARY_SEED_MIGRATION_ID,EPISODE2_FIRST_MARKET_SEED_MIGRATION_ID];
const protectedTables=['users','farms','farm_receipts','farm_data_migrations','farm_breeding','farm_sowing_days','farm_planting_clocks','farm_task_sows','farm_task_events','sessions'];
const oldRules=hasSeedId=>({version:hasSeedId?2:1,growthMs:OLD_MS,yield:2,expectedYield:hasSeedId?2:null,xp:18,
  careReduction:0.15,careYieldBonus:1,careWaterYieldBonus:1,careSunYieldBonus:1});

function fixture(t,kind='old'){
  const testRoot=resolve(candidate,'work/test-databases');mkdirSync(testRoot,{recursive:true});
  const directory=mkdtempSync(join(testRoot,'musicflower-')),filename=join(directory,'world.sqlite');
  let time=Date.UTC(2026,9,25,8),serial=8800000,store;const instances=[];
  const open=()=>{store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});instances.push(store);return store;};
  open();
  if(kind==='old')inspect(db=>db.prepare('DELETE FROM farm_data_migrations WHERE id=?').run(migrationId));
  function inspect(fn){const db=new DatabaseSync(filename,{timeout:5000});db.exec('PRAGMA foreign_keys=ON');try{return fn(db);}finally{db.close();}}
  const rows=table=>{assert.ok(protectedTables.includes(table));return inspect(db=>db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all());};
  const saved=account=>inspect(db=>db.prepare('SELECT * FROM farms WHERE account=?').get(account));
  const profile=account=>inspect(db=>db.prepare('SELECT * FROM users WHERE account=?').get(account));
  function patchFarm(account,fn){inspect(db=>{const data=JSON.parse(saved(account).data);fn(data);db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(data),account);});}
  function patchProfile(account,fn){inspect(db=>{const value=store.getProfile(account);fn(value);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(value),account);});}
  function user(name='音乐花本地验收',xp=500){const account=store.createUser({name,passwordHash:'scrypt$isolated-musicflower-fixture'}).account;store.getFarm(account);patchFarm(account,data=>{data.xp=xp;});return account;}
  const snapshot=(tables=protectedTables)=>JSON.stringify(tables.map(table=>[table,rows(table)]));
  const close=()=>{for(const instance of instances)instance.close();};
  const reopen=()=>{close();return open();};
  function initializeLife(){return inspect(db=>{
    const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
    const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const value=fn();db.exec('COMMIT');return value;}catch(error){db.exec('ROLLBACK');throw error;}};
    return createLifeStore({db,one,run,transaction,now:()=>time,
      requireProfile:()=>{throw Error('Startup migration cannot load a profile');},
      persist:()=>{throw Error('Startup migration cannot persist a profile');}});
  });}
  function cleanup(){
    close();const target=resolve(directory),within=relative(testRoot,target);
    assert.ok(within&&!within.startsWith('..')&&!within.includes('..'+sep));
    assert.equal(lstatSync(testRoot).isSymbolicLink(),false);assert.equal(lstatSync(target).isSymbolicLink(),false);
    assert.equal(realpathSync(target),target);rmSync(target,{recursive:true,force:true});
  }
  // Failed cases retain their small DB for investigation; cleanup is explicit
  // at the successful end of each case. All handles still close on failures.
  t.after(close);t.diagnostic('Isolated SQLite fixture: '+filename);
  return {get store(){return store;},filename,user,inspect,rows,saved,profile,patchFarm,patchProfile,snapshot,close,reopen,initializeLife,cleanup,now:()=>time,advance:ms=>time+=ms};
}
const rejected=(fn,code)=>assert.throws(fn,error=>error.code===code);
const buy=(x,account,quantity=1)=>x.store.farmAction(account,{action:'buy',cropId:ID,quantity});
const sow=(x,account,plot=0)=>x.store.farmAction(account,{action:'sow',cropId:ID,plot});
function prepareLegacyMusic(x,account){
  buy(x,account,2);sow(x,account,0);sow(x,account,1);
  x.patchFarm(account,data=>{
    data.plots[0].growthRules=null;data.plots[0].watered=true;data.plots[0].readyAt=data.plots[0].plantedAt+123456;
    delete data.plots[1].growthRules;data.plots[1].seedId=ID;data.plots[1].sunned=true;data.plots[1].readyAt=data.plots[1].plantedAt+234567;
    data.musicflowerPreservationSentinel={keep:'old farm data',value:73};
  });
}
function assertOldMarkersKept(x,before){
  const markers=x.rows('farm_data_migrations');
  assert.deepEqual(markers.filter(row=>oldMarkerIds.includes(row.id)),before);
  const music=markers.filter(row=>row.id===migrationId);assert.equal(music.length,1);assert.equal(music[0].version,1);
  return music[0];
}

test('musicflower uses the video quote with existing stock keys and independent recipe pricing',()=>{
  assert.equal(CROPS.length,43);assert.equal(FARM_SEEDS.length,72);
  const crop=CROPS.find(row=>row.id===ID),seed=FARM_SEEDS.find(row=>row.id===ID),source=ordinarySeedSourceByProductId(ID);
  assert.equal(priorPlantingSeed(ID).level,6);assert.equal(source.oldLocalGrowthMs,435000);
  for(const row of [crop,seed]){
    assert.equal(row.name,'音乐花');assert.equal(row.seedPrice,21);assert.equal(row.growthMs,NEW_MS);
    assert.equal(row.sellPrice,75);assert.equal(row.yield,2);assert.equal(row.xp,18);assert.equal(row.level,5);assert.equal(row.researchOnly,false);assert.equal(row.expectedYield,null);
    assert.equal(row.source.seedPriceConfirmedByVideo,true);assert.equal(row.source.growthConfirmedByVideo,true);
    for(const flag of ['seedSkuRecovered','yieldForecastConfirmedByVideo','harvestXpConfirmedByVideo','unlockLevelConfirmedByVideo','sellPriceConfirmedByVideo'])assert.equal(row.source[flag],false);
    for(const key of ['historicalSeedSku','historicalSeedToProductMapping','expectedYield','harvestXp','requiredFarmLevel'])assert.equal(row.source[key],null);
    assert.equal(row.source.video,'episode2 official Youku web 20:55.284');assert.equal(row.source.sourceTimeSeconds,1255.283722);
    assert.equal(row.source.sourceFrameSha256,'bcc21711870317a7ba8f9a2e6110b2c30202f1a4b1c12fd67d5a92f5b395f247');
    assert.equal(row.source.sourceLockOverlayVisible,false);assert.equal(row.source.nearbyFarmLevelObservation.level,5);
  }
  assert.equal(seed.seedId,ID);assert.equal(seed.cropId,ID);assert.equal(seed.variant,'ordinary');
  assert.equal(source.oldLocalSeedPrice,122);assert.equal(source.oldLocalGrowthMs,OLD_MS);assert.equal(source.page,2);assert.equal(source.cell,'R1C3');
  assert.deepEqual(source.oldLocalSnapshots.withoutSeedId,oldRules(false));assert.deepEqual(source.oldLocalSnapshots.ordinarySeedId,oldRules(true));
  assert.equal(Object.isFrozen(source.oldLocalSnapshots.withoutSeedId),true);
  const oldRecipes=legacyRecipes(),recipes=lifeCatalog().recipes;
  assert.deepEqual(recipes.filter(row=>row.id!=='study-notes'),oldRecipes.filter(row=>row.id!=='study-notes'));
  assert.equal(oldRecipes.find(row=>row.id==='study-notes').coinFee,136);assert.equal(recipes.find(row=>row.id==='study-notes').coinFee,338);
});

test('independent new marker preserves missing old music snapshots despite both r25 markers, with full snapshots and all assets/clocks untouched',t=>{
  const x=fixture(t),a=x.user('缺失快照旧账号'),b=x.user('完整旧账号'),c=x.user('其他旧账号');prepareLegacyMusic(x,a);
  buy(x,b,3);sow(x,b,0);sow(x,b,1);sow(x,b,2);
  x.patchFarm(b,data=>{
    Object.assign(data.plots[0].growthRules,{growthMs:OLD_MS,keptExtra:{note:'complete r25 balanced snapshot'}});
    data.plots[1].growthRules={...oldRules(true),keptExtra:'complete ordinary legacy'};
    data.plots[2].growthRules=null;data.plots[2].seedId='seed-e2-rice-multi';
  });
  const oldMarkers=x.rows('farm_data_migrations');assert.deepEqual(oldMarkers.map(row=>row.id),oldMarkerIds);
  const before=new Map([a,b,c].map(account=>[account,x.saved(account)]));
  const nonFarmBefore=x.snapshot(protectedTables.filter(table=>!['farms','farm_data_migrations'].includes(table)));
  x.reopen();const marker=assertOldMarkersKept(x,oldMarkers);assert.equal(marker.applied_at,x.now());
  const original=JSON.parse(before.get(a).data),saved=x.saved(a),after=JSON.parse(saved.data);assert.equal(saved.updated_at,before.get(a).updated_at);
  for(let index=0;index<2;index++){
    assert.deepEqual(after.plots[index].growthRules,oldRules(index===1));
    const {growthRules,...rest}=after.plots[index],{growthRules:ignored,...prior}=original.plots[index];assert.deepEqual(rest,prior);
  }
  const {plots,...farmRest}=after,{plots:ignored,...oldFarmRest}=original;assert.deepEqual(farmRest,oldFarmRest);
  assert.deepEqual(x.saved(b),before.get(b));assert.deepEqual(x.saved(c),before.get(c));
  assert.equal(x.snapshot(protectedTables.filter(table=>!['farms','farm_data_migrations'].includes(table))),nonFarmBefore);
  const migrated=x.snapshot();x.reopen();assert.equal(x.snapshot(),migrated);assert.deepEqual(assertOldMarkersKept(x,oldMarkers),marker);
  // Care after migration still uses the fixed old435000 base, not the new15min.
  const beforeCare=JSON.parse(x.saved(a).data).plots[0];
  const cared=x.store.farmAction(a,{action:'sun',plot:0}).farm.plots[0];
  assert.equal(cared.readyAt,beforeCare.readyAt-Math.round(OLD_MS*0.15));assert.equal(cared.growthRules.growthMs,OLD_MS);
  x.cleanup();
});

test('after its marker, future sowing and later missing snapshots use900000 and never get re-frozen as old plants',t=>{
  const x=fixture(t,'current'),a=x.user();const markers=x.rows('farm_data_migrations');
  buy(x,a,2);sow(x,a,0);sow(x,a,1);const original=JSON.parse(x.saved(a).data);
  x.patchFarm(a,data=>{data.plots[0].growthRules=null;delete data.plots[1].growthRules;data.plots[1].seedId=ID;});
  x.reopen();assert.deepEqual(x.rows('farm_data_migrations'),markers);
  const farm=x.store.getFarm(a).farm;
  for(let index=0;index<2;index++){
    assert.equal(farm.plots[index].growthRules.growthMs,NEW_MS);assert.equal(farm.plots[index].plantedAt,original.plots[index].plantedAt);assert.equal(farm.plots[index].readyAt,original.plots[index].readyAt);
  }
  const saved=x.saved(a);x.reopen();assert.deepEqual(x.saved(a),saved);x.cleanup();
});

test('failed farm or new-marker write rolls back every music snapshot; old markers and unrelated business state remain exact',t=>{
  const x=fixture(t),a=x.user('迁移事务甲'),b=x.user('迁移事务乙');prepareLegacyMusic(x,a);prepareLegacyMusic(x,b);x.close();
  const before=x.snapshot(),oldMarkers=x.rows('farm_data_migrations');
  x.inspect(db=>db.exec(`CREATE TRIGGER musicflower_farm_fail BEFORE UPDATE ON farms WHEN OLD.account='${b}' BEGIN SELECT RAISE(ABORT,'musicflower farm write failure'); END;`));
  assert.throws(()=>x.initializeLife(),/musicflower farm write failure/);assert.equal(x.snapshot(),before);
  x.inspect(db=>db.exec(`DROP TRIGGER musicflower_farm_fail; CREATE TRIGGER musicflower_marker_fail BEFORE INSERT ON farm_data_migrations WHEN NEW.id='${migrationId}' BEGIN SELECT RAISE(ABORT,'musicflower marker write failure'); END;`));
  assert.throws(()=>x.initializeLife(),/musicflower marker write failure/);assert.equal(x.snapshot(),before);
  x.inspect(db=>db.exec('DROP TRIGGER musicflower_marker_fail'));x.reopen();assertOldMarkersKept(x,oldMarkers);
  for(const account of [a,b])for(const plot of JSON.parse(x.saved(account).data).plots.slice(0,2))assert.equal(plot.growthRules.growthMs,OLD_MS);
  const after=x.snapshot();x.reopen();assert.equal(x.snapshot(),after);x.cleanup();
});

test('two actual SQLite startups serialize the independent marker with both prior markers already present',async t=>{
  const x=fixture(t),a=x.user();prepareLegacyMusic(x,a);x.close();const oldMarkers=x.rows('farm_data_migrations');
  const start=new SharedArrayBuffer(4),moduleUrl=new URL('../server/store.mjs',import.meta.url).href;
  const code=`const {parentPort,workerData}=require('node:worker_threads');(async()=>{const {createStore}=await import(workerData.moduleUrl);parentPort.postMessage('ready');Atomics.wait(new Int32Array(workerData.start),0,0);const store=createStore({filename:workerData.filename,now:()=>workerData.time});store.close();})().catch(error=>{throw error;});`;
  const workers=[0,1].map(()=>new Worker(code,{eval:true,execArgv:[],workerData:{start,moduleUrl,filename:x.filename,time:x.now()}}));
  const ready=workers.map(worker=>new Promise((resolve,reject)=>{worker.once('message',message=>message==='ready'?resolve():reject(Error('Unexpected worker message')));worker.once('error',reject);}));
  const done=workers.map(worker=>new Promise((resolve,reject)=>{worker.once('exit',code=>code?reject(Error('SQLite startup worker exit '+code)):resolve());worker.once('error',reject);}));
  t.after(async()=>{await Promise.all(workers.map(worker=>worker.terminate()));});
  await Promise.all(ready);Atomics.store(new Int32Array(start),0,1);Atomics.notify(new Int32Array(start),0,workers.length);await Promise.all(done);
  assertOldMarkersKept(x,oldMarkers);const data=JSON.parse(x.saved(a).data);
  assert.deepEqual(data.plots[0].growthRules,oldRules(false));assert.deepEqual(data.plots[1].growthRules,oldRules(true));x.cleanup();
});

test('real two-Cookie HTTP uses21coin purchase and15min future sowing, preserving observed LV5/harvest/sale and auth/owner guards',async t=>{
  const x=fixture(t,'current'),a=x.user('HTTP音乐花甲',100),b=x.user('HTTP音乐花乙',160),low=x.user('本地四级边界',99);
  const sa=x.store.createSession(a),sb=x.store.createSession(b),sl=x.store.createSession(low);
  const api=createApi({store:x.store,now:x.now,rateLimits:false});
  const server=createServer(async(req,res)=>{if(!await api(req,res)){res.writeHead(404);res.end();}});server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${server.address().port}`;
  const closeServer=async()=>{if(server.listening){server.closeAllConnections?.();await new Promise(done=>server.close(done));}};t.after(closeServer);
  async function request(body,token=sa.token,headers={}){const response=await fetch(origin+'/api/farm/action',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(token?{Cookie:'box_session='+token}:{}),...headers},body:JSON.stringify(body)});return {status:response.status,body:await response.json()};}
  const catalogResponse=await fetch(origin+'/api/life/catalog'),catalog=await catalogResponse.json();assert.equal(catalogResponse.status,200);
  const seed=catalog.seeds.find(row=>row.id===ID);assert.equal(seed.seedPrice,21);assert.equal(seed.growthMs,NEW_MS);assert.equal(seed.level,5);
  const before=x.snapshot();assert.equal((await request({action:'buy',cropId:ID,quantity:1},'')).status,401);
  assert.equal((await request({action:'buy',cropId:ID,quantity:1},sa.token,{Origin:'https://other.invalid'})).status,403);
  assert.equal((await request({action:'buy',cropId:ID,quantity:1},sl.token)).body.code,'CROP_LEVEL_REQUIRED');assert.equal(x.snapshot(),before);
  let response=await request({action:'buy',cropId:ID,quantity:1});assert.equal(response.status,200);
  assert.deepEqual(response.body.purchase,{cropId:ID,quantity:1,cost:21});assert.equal(response.body.profile.coins,2979);assert.equal(response.body.farm.seeds[ID],1);
  const bought=x.snapshot();assert.equal((await request({action:'sow',cropId:ID,plot:0},sb.token)).body.code,'SEED_REQUIRED');
  assert.equal((await request({action:'sow',cropId:ID,plot:0,owner:b})).body.code,'UNKNOWN_FIELD');
  assert.equal((await request({action:'buy',seedId:'p20_'+ID,quantity:1})).body.code,'SEED_NOT_FOUND');assert.equal(x.snapshot(),bought);
  response=await request({action:'sow',seedId:ID,plot:0});assert.equal(response.status,200);const plot=response.body.farm.plots[0];
  assert.equal(plot.cropId,ID);assert.equal(plot.seedId,undefined);assert.equal(plot.readyAt-plot.plantedAt,NEW_MS);assert.equal(plot.growthRules.growthMs,NEW_MS);
  assert.equal(plot.growthRules.yield,2);assert.equal(plot.growthRules.xp,18);assert.equal(plot.growthRules.balanceVersion,1);assert.equal(plot.growthRules.careReduction,0.10);assert.equal(plot.growthRules.expectedYield,null);
  const planted=x.snapshot();x.advance(NEW_MS-1);assert.equal((await request({action:'harvest',plot:0})).body.code,'CROP_NOT_READY');assert.equal(x.snapshot(),planted);
  x.advance(1);response=await request({action:'harvest',plot:0});assert.equal(response.status,200);assert.equal(response.body.harvest.quantity,2);assert.equal(response.body.harvest.xp,18);
  response=await request({action:'sell',cropId:ID,quantity:1});assert.equal(response.body.sale.coins,75);assert.equal(response.body.profile.coins,3054);
  assert.equal(x.store.getProfile(b).coins,3000);assert.deepEqual(x.store.getFarm(b).farm.seeds,{});
  await closeServer();x.cleanup();
});

test('new purchase and sow persistence failures roll back wallet, seed stock, planting clocks and receipts together',t=>{
  const x=fixture(t,'current'),a=x.user(),b=x.user('交易回滚旁观账号');buy(x,a,2);const other=x.saved(b);
  x.inspect(db=>db.exec("CREATE TRIGGER musicflower_action_fail BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'musicflower action persistence failure'); END;"));
  let before=x.snapshot();assert.throws(()=>buy(x,a),/musicflower action persistence failure/);assert.equal(x.snapshot(),before);
  assert.throws(()=>sow(x,a),/musicflower action persistence failure/);assert.equal(x.snapshot(),before);
  x.inspect(db=>db.exec('DROP TRIGGER musicflower_action_fail'));x.patchProfile(a,profile=>{profile.revision=Number.MAX_SAFE_INTEGER;});
  before=x.snapshot();rejected(()=>buy(x,a),'REVISION_LIMIT');assert.equal(x.snapshot(),before);rejected(()=>sow(x,a),'REVISION_LIMIT');assert.equal(x.snapshot(),before);assert.deepEqual(x.saved(b),other);x.cleanup();
});

test('study-notes future fee338 coexists with the persisted r25 fee136 job and nonce, and stale new requests cannot debit',t=>{
  const x=fixture(t),a=x.user(),b=x.user('培育旧回执旁观账号');buy(x,a,4);x.patchFarm(a,data=>{data.magicCrystals=30;});
  const oldQuote=legacyRecipes().find(row=>row.id==='study-notes');assert.equal(oldQuote.coinFee,136);
  const oldBody={action:'breed',recipeId:oldQuote.id,pricingVersion:oldQuote.pricingVersion,quoteHash:oldQuote.quoteHash,requestId:'musicflower-r25-original-nonce'};
  // Seed the old in-flight order, debit and signed quote together. The new
  // service must recognise it before checking *today's* more expensive fee.
  const breeding={id:'job-25',recipeId:oldQuote.id,readyAt:x.now()+oldQuote.durationMs,resultId:oldQuote.resultId,
    resultQuantity:oldQuote.resultQuantity,coinFee:136,pricingVersion:1,quoteHash:oldQuote.quoteHash,requestId:oldBody.requestId};
  const oldResult={breeding,receiptId:'receipt-25'};
  x.patchFarm(a,data=>{data.seeds[ID]-=2;data.magicCrystals-=10;});
  x.patchProfile(a,p=>{p.coins-=136;});
  x.inspect(db=>{
    db.prepare('INSERT INTO farm_breeding VALUES(?,?,?,?,?,?,?,?,?,?,NULL)').run(breeding.id,a,oldQuote.id,ID,2,breeding.resultId,2,10,x.now(),breeding.readyAt);
    db.prepare('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)').run(oldResult.receiptId,a,a,'breed',-10,JSON.stringify({requestId:oldBody.requestId,breeding}),x.now());
  });
  const oldJob=x.rows('farm_breeding').find(row=>row.id===oldResult.breeding.id),oldReceipt=x.rows('farm_receipts').find(row=>row.id===oldResult.receiptId);
  const accountBefore=x.profile(a),farmBefore=x.saved(a),otherBefore=x.saved(b);x.reopen();
  assert.deepEqual(x.profile(a),accountBefore);assert.deepEqual(x.saved(a),farmBefore);assert.deepEqual(x.saved(b),otherBefore);
  assert.deepEqual(x.rows('farm_breeding').find(row=>row.id===oldJob.id),oldJob);assert.deepEqual(x.rows('farm_receipts').find(row=>row.id===oldReceipt.id),oldReceipt);
  const quote=x.store.lifeCatalog().recipes.find(row=>row.id==='study-notes');assert.equal(quote.coinFee,338);assert.notEqual(quote.quoteHash,oldQuote.quoteHash);
  let before=x.snapshot(),result=x.store.farmAction(a,oldBody);assert.equal(result.replayed,true);assert.equal(result.receiptId,oldResult.receiptId);assert.equal(result.breeding.coinFee,136);assert.equal(x.snapshot(),before);
  rejected(()=>x.store.farmAction(a,{...oldBody,requestId:'musicflower-r26-stale-new-nonce'}),'FARM_BREED_QUOTE_CHANGED');assert.equal(x.snapshot(),before);
  const newBody={action:'breed',recipeId:quote.id,pricingVersion:quote.pricingVersion,quoteHash:quote.quoteHash,requestId:'musicflower-r26-new-338-nonce'};
  const coins=x.store.getProfile(a).coins;result=x.store.farmAction(a,newBody);assert.equal(result.breeding.coinFee,338);assert.equal(result.profile.coins,coins-338);assert.equal(result.farm.seeds[ID],0);assert.equal(result.farm.magicCrystals,10);
  before=x.snapshot();assert.equal(x.store.farmAction(a,newBody).replayed,true);assert.equal(x.snapshot(),before);
  assert.deepEqual(x.rows('farm_breeding').find(row=>row.id===oldJob.id),oldJob);assert.deepEqual(x.rows('farm_receipts').find(row=>row.id===oldReceipt.id),oldReceipt);
  x.advance(oldJob.ready_at-x.now());result=x.store.farmAction(a,{action:'collectBreed',jobId:oldJob.id});assert.deepEqual(result.bredSeeds,{cropId:'22000051',quantity:2});
  const collected=x.rows('farm_breeding').find(row=>row.id===oldJob.id);assert.equal(collected.ready_at,oldJob.ready_at);assert.equal(collected.collected_at,x.now());assert.deepEqual(x.saved(b),otherBefore);x.cleanup();
});
