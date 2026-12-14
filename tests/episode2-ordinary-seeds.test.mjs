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
import {createLifeStore,EPISODE2_ORDINARY_SEED_MIGRATION_ID as migrationId,EPISODE2_FIRST_MARKET_SEED_MIGRATION_ID as firstMarketMigrationId} from '../server/life-store.mjs';
import {CROPS,FARM_SEEDS,lifeCatalog} from '../server/life-catalog.mjs';
import {EPISODE2_ORDINARY_SEED_SOURCE,ordinarySeedSourceByProductId} from '../server/farm-ordinary-seed-source.mjs';

// Independent source expectations, plus the explicitly retained local rules.
const facts=[
  {id:'22000012',name:'斑竹',product:'竹材',price:10,minutes:9,oldMs:225000,xp:11,level:3,sale:48},
  {id:'22000023',name:'南瓜',product:'南瓜',price:30,minutes:15,oldMs:375000,xp:16,level:5,sale:78},
  {id:'22000004',name:'水稻',product:'水稻',price:24,minutes:18,oldMs:150000,xp:10,level:2,sale:30},
  {id:'22000018',name:'蘑菇伞',product:'蘑菇伞',price:19,minutes:21,oldMs:315000,xp:14,level:4,sale:66},
  {id:'22000020',name:'炫彩花',product:'炫彩花',price:30,minutes:15,oldMs:345000,xp:15,level:4,sale:72},
  {id:'22000024',name:'气球草',product:'气球草',price:20,minutes:18,oldMs:390000,oldXp:17,xp:18,level:5,sale:3,forecast:12}
];
const protectedTables=['users','farms','farm_receipts','farm_sowing_days','farm_planting_clocks','farm_task_sows','farm_task_events'];
function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'episode2-ordinary-')),filename=join(directory,'world.sqlite');
  let time=Date.UTC(2026,9,7,3),serial=8600000,store;const instances=[];
  const open=()=>{const next=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});instances.push(next);return next;};store=open();
  function inspect(fn){const db=new DatabaseSync(filename,{timeout:5000});db.exec('PRAGMA foreign_keys=ON');try{return fn(db);}finally{db.close();}}
  function patchFarm(account,fn){inspect(db=>{const data=JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(account).data);fn(data);db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(data),account);});}
  function patchProfile(account,fn){inspect(db=>{const data=store.getProfile(account);fn(data);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(data),account);});}
  function user(name='六项普通种子盒子'){const account=store.createUser({name,passwordHash:'scrypt$isolated-ordinary-seed-fixture'}).account;store.getFarm(account);patchFarm(account,data=>{data.xp=500;data.plotBeds=data.plots.map(p=>p.id);});return account;}
  const rows=table=>inspect(db=>db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all());
  const initialFirstMarketMarker=rows('farm_data_migrations').find(row=>row.id===firstMarketMigrationId);assert.ok(initialFirstMarketMarker);
  const ordinaryMarkers=()=>{const all=rows('farm_data_migrations'),legacy=all.filter(row=>row.id===migrationId);assert.deepEqual(all.find(row=>row.id===firstMarketMigrationId),initialFirstMarketMarker);assert.equal(all.filter(row=>row.id==='episode2-musicflower-growth-v1').length,1);assert.equal(all.length,legacy.length+2);return legacy;};
  const saved=account=>inspect(db=>db.prepare('SELECT * FROM farms WHERE account=?').get(account));
  const snapshot=()=>JSON.stringify(protectedTables.map(table=>[table,rows(table)]));
  const forgetMigration=()=>inspect(db=>db.prepare('DELETE FROM farm_data_migrations WHERE id=?').run(migrationId));
  const close=()=>store.close(),reopen=()=>{close();store=open();return store;};
  // Use the real life-store initializer and the same SQLite transaction shape
  // for failed-startup tests, with a connection the fixture can always close.
  function initializeLife(){return inspect(db=>{
    const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
    const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
    return createLifeStore({db,one,run,transaction,now:()=>time,requireProfile:()=>{throw Error('startup migration must not mutate profiles');},persist:()=>{throw Error('startup migration must not persist profiles');}});
  });}
  t.after(()=>{for(const instance of instances)instance.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {get store(){return store;},filename,inspect,patchFarm,patchProfile,user,rows,ordinaryMarkers,saved,snapshot,forgetMigration,initializeLife,close,reopen,now:()=>time,advance:ms=>time+=ms};
}
const rejected=(fn,code)=>assert.throws(fn,error=>error.code===code);
const buy=(x,a,id,quantity=1)=>x.store.farmAction(a,{action:'buy',cropId:id,quantity});
const sow=(x,a,id,plot=0)=>x.store.farmAction(a,{action:'sow',cropId:id,plot});
function oldPlant(row,id,time,seedId=false){
  return {id,cropId:row.id,...(seedId?{seedId:row.id}:{}),plantedAt:time-12345,readyAt:time+Math.round(row.oldMs*(seedId?0.85:1)),watered:!!seedId,sunned:false,growthRules:null,boostBonus:0,boostAttempts:0};
}

test('six exact ordinary facts retain product identities and local rules, with unknown original rules and independent multi facts',()=>{
  assert.equal(CROPS.length,43);assert.equal(FARM_SEEDS.length,72);assert.equal(EPISODE2_ORDINARY_SEED_SOURCE.length,7);
  assert.equal(Object.isFrozen(EPISODE2_ORDINARY_SEED_SOURCE),true);assert.equal(ordinarySeedSourceByProductId('p20_22000012'),null);
  for(const row of facts){
    const crop=CROPS.find(item=>item.id===row.id),seed=FARM_SEEDS.find(item=>item.id===row.id),source=ordinarySeedSourceByProductId(row.id);
    assert.equal(crop.name,row.product);assert.equal(seed.name,row.name);assert.equal(seed.seedId,row.id);assert.equal(seed.cropId,row.id);assert.equal(seed.variant,'ordinary');
    for(const item of [crop,seed]){
      assert.equal(item.seedPrice,row.price);assert.equal(item.growthMs,row.minutes*60000);assert.equal(item.sellPrice,row.sale);assert.equal(item.yield,row.forecast??2);assert.equal(item.xp,row.xp);assert.equal(item.level,row.level);assert.equal(item.expectedYield,row.forecast??null);
      assert.equal(item.source.seedPriceConfirmedByVideo,true);assert.equal(item.source.growthConfirmedByVideo,true);assert.equal(item.source.seedSkuRecovered,false);
      for(const flag of ['yieldForecastConfirmedByVideo','harvestXpConfirmedByVideo'])assert.equal(item.source[flag],!!row.forecast);
      for(const flag of ['unlockLevelConfirmedByVideo','sellPriceConfirmedByVideo'])assert.equal(item.source[flag],false);
      assert.equal(item.source.expectedYield,row.forecast??null);assert.equal(item.source.harvestXp,row.forecast?row.xp:null);
      for(const key of ['historicalSeedSku','historicalSeedToProductMapping','requiredFarmLevel'])assert.equal(item.source[key],null);
    }
    assert.equal(source.oldLocalGrowthMs,row.oldMs);assert.equal(source.productName,row.product);assert.equal(Object.isFrozen(source),true);
    for(const key of ['historicalSeedSku','historicalSeedToProductMapping','expectedYield','harvestXp','requiredFarmLevel'])assert.equal(source[key],null);
  }
  assert.deepEqual(lifeCatalog().seeds.filter(row=>row.variant==='multi').slice(0,8).map(row=>[row.id,row.cropId,row.seedPrice,row.growthMs]),[
    ['seed-e2-potato-multi','22000003',98,21600000],['seed-e2-pumpkin-multi','22000023',60,21600000],['seed-e2-rice-multi','22000004',113,28800000],['seed-e2-apple-multi','22000005',105,18000000],
    ['seed-e2-cotton-multi','22000001',45,7200000],['seed-e2-strawberry-multi','22000002',82,14400000],['seed-e2-heartbubble-multi','22000022',400,72000000],['seed-e2-dotgrass-multi','22000016',20,10800000]
  ]);
  assert.equal(CROPS.find(row=>row.id==='22000003').seedPrice,21);assert.equal(CROPS.find(row=>row.id==='22000003').growthMs,900000);
});

for(const row of facts)test(`${row.name}: real ordinary purchase uses old stock key and new price; planting/harvest use confirmed duration and current yield/XP`,t=>{
  const x=fixture(t),a=x.user(),b=x.user('受保护的其他盒子'),otherBefore=x.saved(b),beforeCoins=x.store.getProfile(a).coins;
  let result=buy(x,a,row.id,2);assert.equal(result.purchase.cost,row.price*2);assert.equal(result.purchase.cropId,row.id);assert.equal(result.purchase.seedId,undefined);assert.equal(result.profile.coins,beforeCoins-row.price*2);assert.equal(result.farm.seeds[row.id],2);
  result=x.store.farmAction(a,{action:'sow',seedId:row.id,plot:0});let plot=result.farm.plots[0];
  assert.equal(plot.cropId,row.id);assert.equal(plot.seedId,undefined);assert.equal(plot.readyAt-plot.plantedAt,row.minutes*60000);assert.equal(plot.growthRules.growthMs,row.minutes*60000);assert.equal(plot.growthRules.yield,row.forecast??2);assert.equal(plot.growthRules.xp,row.xp);assert.equal(result.farm.seeds[row.id],1);assert.equal(result.message,'种下了'+row.name);
  const snapshot=x.snapshot();rejected(()=>sow(x,b,row.id),'SEED_REQUIRED');rejected(()=>x.store.farmAction(a,{action:'sow',cropId:row.id,plot:1,owner:b}),'UNKNOWN_FIELD');assert.equal(x.snapshot(),snapshot);
  x.advance(row.minutes*60000-1);rejected(()=>x.store.farmAction(a,{action:'harvest',plot:0}),'CROP_NOT_READY');x.advance(1);
  result=x.store.farmAction(a,{action:'harvest',plot:0});assert.equal(result.harvest.cropId,row.id);assert.equal(result.harvest.quantity,row.forecast??2);assert.equal(result.harvest.xp,row.xp);assert.equal(result.farm.produce[row.id],row.forecast??2);
  plot=sow(x,a,row.id).farm.plots[0];assert.equal(plot.readyAt-plot.plantedAt,row.minutes*60000);assert.equal(plot.growthRules.growthMs,row.minutes*60000);assert.equal(x.store.getFarm(a).farm.seeds[row.id],0);
  const beforeSale=x.store.getProfile(a).coins;result=x.store.farmAction(a,{action:'sell',cropId:row.id,quantity:row.forecast??2});assert.equal(result.sale.coins,row.sale*(row.forecast??2));assert.equal(result.profile.coins,beforeSale+row.sale*(row.forecast??2));assert.equal(result.farm.produce[row.id],0);assert.match(result.message,new RegExp(row.product));assert.deepEqual(x.saved(b),otherBefore);
});

test('one versioned startup migrates all six old no-seedId and ordinary-seedId missing snapshots without rescaling already-cared plants or owner state',t=>{
  const x=fixture(t),a=x.user(),b=x.user('另一份旧存档'),c=x.user('完整快照与其他类型');
  for(const account of [a,b])x.patchFarm(account,data=>{data.sun=12;data.seeds={'22000012':7,'seed-e2-rice-multi':3};data.produce={'22000023':8};data.plots=facts.flatMap((row,index)=>[oldPlant(row,index*2,x.now()),oldPlant(row,index*2+1,x.now(),true)]);});
  x.patchFarm(c,data=>{
    for(let i=0;i<facts.length;i++){const row=facts[i];data.plots[i]={...oldPlant(row,i,x.now(),true),growthRules:{version:73,growthMs:123000+i,yield:5,xp:37,expectedYield:null,careReduction:0.1,careYieldBonus:1,keptExtra:{value:'original snapshot'}}};}
    data.plots[6]={...oldPlant(facts[0],6,x.now()),cropId:'22000001'};
    data.plots[7]={...oldPlant(facts[0],7,x.now(),true),cropId:'22000004',seedId:'seed-e2-rice-multi'};
  });
  // These are pre-existing legacy ledgers, so the normal sow-store bootstrap
  // already has their identity clocks and does not populate fixture-only gaps.
  x.inspect(db=>{for(const account of [a,b,c]){const data=JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(account).data);for(const plot of data.plots)if(plot.cropId)db.prepare('INSERT INTO farm_planting_clocks VALUES(?,?,?)').run(account,plot.id,plot.plantedAt);}});
  const before=new Map([a,b,c].map(account=>[account,x.saved(account)])),protectedBefore=JSON.stringify(protectedTables.filter(table=>table!=='farms').map(table=>[table,x.rows(table)]));
  x.forgetMigration();x.reopen();
  const marker=x.ordinaryMarkers();assert.equal(marker.length,1);assert.equal(marker[0].id,migrationId);assert.equal(marker[0].version,1);assert.equal(marker[0].applied_at,x.now());
  for(const account of [a,b]){
    const previous=JSON.parse(before.get(account).data),saved=x.saved(account),data=JSON.parse(saved.data);assert.equal(saved.updated_at,before.get(account).updated_at);
    for(const [index,plot] of data.plots.entries()){
      const row=facts[Math.floor(index/2)],prior=previous.plots[index];assert.equal(plot.growthRules.growthMs,row.oldMs);assert.equal(plot.growthRules.version,index%2?2:1);assert.equal(plot.growthRules.yield,2);assert.equal(plot.growthRules.xp,row.oldXp??row.xp);
      const {growthRules,...rest}=plot;assert.deepEqual(rest,(({growthRules,...other})=>other)(prior));
    }
    const {plots,...rest}=data;assert.deepEqual(rest,(({plots,...other})=>other)(previous));
  }
  assert.deepEqual(x.saved(c),before.get(c));assert.equal(JSON.stringify(protectedTables.filter(table=>table!=='farms').map(table=>[table,x.rows(table)])),protectedBefore);
  const migrated=x.snapshot(),migratedB=x.saved(b);x.reopen();assert.equal(x.snapshot(),migrated);assert.deepEqual(x.ordinaryMarkers(),marker);
  for(const [index,plot] of JSON.parse(x.saved(a).data).plots.entries()){
    const row=facts[Math.floor(index/2)],result=x.store.farmAction(a,{action:plot.watered?'sun':'water',plot:index}).farm.plots[index];
    assert.equal(result.readyAt,plot.readyAt-Math.round(row.oldMs*0.15));assert.equal(result.watered,true);assert.equal(result.sunned,plot.watered);
  }
  assert.deepEqual(x.saved(b),migratedB);
  const unrelated=x.store.getFarm(c).farm;assert.equal(unrelated.plots[6].growthRules.growthMs,90000);assert.equal(unrelated.plots[7].growthRules.version,4);assert.equal(unrelated.plots[7].growthRules.growthMs,28800000);
});

test('after the marker, new sowing and later missing snapshots use the new duration with or without an ordinary seedId across reopen',t=>{
  const x=fixture(t),a=x.user();
  for(const [index,row] of facts.entries()){buy(x,a,row.id);sow(x,a,row.id,index);}
  const originals=JSON.parse(x.saved(a).data).plots.slice(0,6),marker=x.ordinaryMarkers();
  x.patchFarm(a,data=>{for(let index=0;index<6;index++){data.plots[index].growthRules=null;if(index%2)data.plots[index].seedId=facts[index].id;}});
  x.reopen();assert.deepEqual(x.ordinaryMarkers(),marker);
  let farm=x.store.getFarm(a).farm;
  for(const [index,row] of facts.entries()){assert.equal(farm.plots[index].growthRules.growthMs,row.minutes*60000);assert.equal(farm.plots[index].readyAt,originals[index].readyAt);assert.equal(farm.plots[index].plantedAt,originals[index].plantedAt);}
  // Reading persisted the new missing snapshots; another startup cannot treat
  // these as pre-update plants and replace their duration with the old value.
  x.reopen();farm=x.store.getFarm(a).farm;
  for(const [index,row] of facts.entries())assert.equal(farm.plots[index].growthRules.growthMs,row.minutes*60000);
});

test('farm-update or marker-write startup failures roll all six snapshot updates back together; successful retry writes only one marker',t=>{
  const x=fixture(t),a=x.user(),b=x.user('迁移失败注入盒子');
  for(const account of [a,b])x.patchFarm(account,data=>{for(const [index,row] of facts.entries())data.plots[index]=oldPlant(row,index,x.now(),index%2);});
  x.forgetMigration();x.close();const before=x.snapshot();
  x.inspect(db=>db.exec(`CREATE TRIGGER ordinary_migration_fail BEFORE UPDATE ON farms WHEN OLD.account='${b}' BEGIN SELECT RAISE(ABORT,'injected ordinary migration farm failure'); END;`));
  assert.throws(()=>x.initializeLife(),/injected ordinary migration farm failure/);assert.equal(x.snapshot(),before);assert.equal(x.ordinaryMarkers().length,0);
  x.inspect(db=>db.exec('DROP TRIGGER ordinary_migration_fail; CREATE TRIGGER ordinary_marker_fail BEFORE INSERT ON farm_data_migrations BEGIN SELECT RAISE(ABORT,\'injected ordinary marker failure\'); END;'));
  assert.throws(()=>x.initializeLife(),/injected ordinary marker failure/);assert.equal(x.snapshot(),before);assert.equal(x.ordinaryMarkers().length,0);
  x.inspect(db=>db.exec('DROP TRIGGER ordinary_marker_fail'));x.reopen();assert.equal(x.ordinaryMarkers().length,1);
  for(const account of [a,b])for(const [index,row] of facts.entries())assert.equal(JSON.parse(x.saved(account).data).plots[index].growthRules.growthMs,row.oldMs);
  const after=x.snapshot();x.reopen();assert.equal(x.snapshot(),after);assert.equal(x.ordinaryMarkers().length,1);
});

test('six ordinary purchases and sowing retain same-transaction wallet inventory receipt and sow-ledger rollback',t=>{
  const x=fixture(t),a=x.user(),b=x.user('交易回滚旁观盒子');for(const row of facts)buy(x,a,row.id,2);
  const otherBefore=x.saved(b);
  x.inspect(db=>db.exec("CREATE TRIGGER ordinary_action_fail BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'injected ordinary action save failure'); END;"));
  for(const row of facts){const before=x.snapshot();assert.throws(()=>buy(x,a,row.id),/injected ordinary action save failure/);assert.equal(x.snapshot(),before);assert.throws(()=>sow(x,a,row.id),/injected ordinary action save failure/);assert.equal(x.snapshot(),before);}
  x.inspect(db=>db.exec('DROP TRIGGER ordinary_action_fail'));x.patchProfile(a,profile=>{profile.revision=Number.MAX_SAFE_INTEGER;});
  for(const row of facts){const before=x.snapshot();rejected(()=>buy(x,a,row.id),'REVISION_LIMIT');assert.equal(x.snapshot(),before);rejected(()=>sow(x,a,row.id),'REVISION_LIMIT');assert.equal(x.snapshot(),before);}
  assert.deepEqual(x.saved(b),otherBefore);
});

test('simultaneous actual SQLite startups serialize the migration and persist one version marker',async t=>{
  const x=fixture(t),a=x.user();x.patchFarm(a,data=>{for(const [index,row] of facts.entries())data.plots[index]=oldPlant(row,index,x.now(),index%2);});x.forgetMigration();x.close();
  const start=new SharedArrayBuffer(4),moduleUrl=new URL('../server/store.mjs',import.meta.url).href;
  const code=`const {parentPort,workerData}=require('node:worker_threads');(async()=>{const {createStore}=await import(workerData.moduleUrl);parentPort.postMessage({type:'ready'});Atomics.wait(new Int32Array(workerData.start),0,0);const store=createStore({filename:workerData.filename,now:()=>workerData.time});store.close();parentPort.postMessage({type:'complete'});})().catch(error=>{throw error;});`;
  const workers=[0,1].map(()=>new Worker(code,{eval:true,execArgv:[],workerData:{start,moduleUrl,filename:x.filename,time:x.now()}}));
  const ready=workers.map(worker=>new Promise((resolve,reject)=>{worker.once('message',message=>message.type==='ready'?resolve():reject(Error('worker not ready')));worker.once('error',reject);}));
  const done=workers.map(worker=>new Promise((resolve,reject)=>{worker.once('exit',code=>code?reject(Error('startup worker exit '+code)):resolve());worker.once('error',reject);}));
  await Promise.all(ready);Atomics.store(new Int32Array(start),0,1);Atomics.notify(new Int32Array(start),0,workers.length);await Promise.all(done);
  assert.equal(x.ordinaryMarkers().length,1);const data=JSON.parse(x.saved(a).data);for(const [index,row] of facts.entries())assert.equal(data.plots[index].growthRules.growthMs,row.oldMs);
});

test('actual two-Cookie HTTP buys and sows all six values while enforcing authentication, Origin and owner permissions',async t=>{
  const x=fixture(t),a=x.user(),b=x.user('HTTP另一账号'),sa=x.store.createSession(a),sb=x.store.createSession(b),api=createApi({store:x.store,now:x.now,rateLimits:false});
  const server=createServer((req,res)=>api(req,res));server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;t.after(()=>new Promise(done=>server.close(done)));
  async function request(body,token=sa.token,headers={}){const response=await fetch(origin+'/api/farm/action',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(token?{Cookie:'box_session='+token}:{}),...headers},body:JSON.stringify(body)});return {status:response.status,body:await response.json()};}
  const untouched=x.snapshot();assert.equal((await request({action:'buy',cropId:facts[0].id},'')).status,401);assert.equal((await request({action:'buy',cropId:facts[0].id},sa.token,{Origin:'https://other.invalid'})).status,403);assert.equal(x.snapshot(),untouched);
  for(const [index,row] of facts.entries()){
    const before=x.store.getProfile(a).coins;let result=await request({action:'buy',cropId:row.id,quantity:1});assert.equal(result.status,200);assert.equal(result.body.purchase.cost,row.price);assert.equal(result.body.profile.coins,before-row.price);
    const ownSnapshot=x.snapshot();result=await request({action:'sow',seedId:row.id,plot:index},sb.token);assert.equal(result.body.code,'SEED_REQUIRED');assert.equal(x.snapshot(),ownSnapshot);
    result=await request({action:'sow',seedId:row.id,plot:index});assert.equal(result.status,200);const plot=result.body.farm.plots[index];assert.equal(plot.cropId,row.id);assert.equal(plot.readyAt-plot.plantedAt,row.minutes*60000);
    const planted=x.snapshot();result=await request({action:'harvest',plot:index,owner:a},sb.token);assert.equal(result.body.code,'UNKNOWN_FIELD');assert.equal(x.snapshot(),planted);
  }
  assert.equal(x.store.getProfile(b).coins,3000);assert.deepEqual(x.store.getFarm(b).farm.seeds,{});
});
