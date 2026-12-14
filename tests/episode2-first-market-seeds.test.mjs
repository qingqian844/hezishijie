import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {mkdirSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {createLifeStore,EPISODE2_ORDINARY_SEED_MIGRATION_ID as oldMigrationId,EPISODE2_FIRST_MARKET_SEED_MIGRATION_ID as migrationId} from '../server/life-store.mjs';
import {priorPlantingSeed,CROPS,FARM_SEEDS,lifeCatalog} from '../server/life-catalog.mjs';
import {FIRST_MARKET_ORDINARY_SEED_SOURCE,FIRST_MARKET_MULTI_SEED_SOURCE,firstMarketOrdinarySeedSourceByProductId} from '../server/farm-first-market-source.mjs';

const ordinary=[
  {id:'22000022',name:'爱心泡泡',price:79,minutes:45,oldPrice:174,oldMs:630000,oldXp:25,yield:10,xp:15,level:3,sale:10,forecast:10},
  {id:'22000016',name:'点子草',price:11,minutes:6,oldPrice:82,oldMs:285000,oldXp:13,yield:12,xp:8,level:3,sale:1,forecast:12}
];
const variants=[
  {id:'seed-e2-cotton-multi',cropId:'22000001',key:'cotton',price:45,minutes:120,yield:45,xp:4,level:1,ordinaryPrice:12,ordinaryMinutes:3,ordinaryYield:10,ordinaryXp:2},
  {id:'seed-e2-strawberry-multi',cropId:'22000002',key:'strawberry',price:82,minutes:240,yield:45,forecast:45,xp:3,level:1,ordinaryPrice:16,ordinaryMinutes:9,ordinaryYield:9,ordinaryXp:3},
  {id:'seed-e2-heartbubble-multi',cropId:'22000022',key:'heartbubble',price:400,minutes:1200,yield:50,forecast:50,xp:75,level:3,ordinaryPrice:79,ordinaryMinutes:45,ordinaryYield:10,ordinaryXp:15},
  {id:'seed-e2-dotgrass-multi',cropId:'22000016',key:'dotgrass',price:20,minutes:180,yield:48,xp:16,level:4,ordinaryPrice:11,ordinaryMinutes:6,ordinaryYield:12,ordinaryXp:8}
];
const oldMultiIds=['seed-e2-potato-multi','seed-e2-pumpkin-multi','seed-e2-rice-multi','seed-e2-apple-multi'];
const protectedTables=['users','farms','farm_receipts','farm_sowing_days','farm_planting_clocks','farm_task_sows','farm_task_events','farm_data_migrations'];
function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'first-market-')),filename=join(directory,'world.sqlite');
  let time=Date.UTC(2026,9,7,3),serial=8800000,store;const instances=[];
  const open=()=>{const next=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});instances.push(next);return next;};store=open();
  function inspect(fn){const db=new DatabaseSync(filename,{timeout:5000});db.exec('PRAGMA foreign_keys=ON');try{return fn(db);}finally{db.close();}}
  const rows=table=>inspect(db=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
  const saved=account=>inspect(db=>db.prepare('SELECT * FROM farms WHERE account=?').get(account));
  const snapshot=()=>JSON.stringify(protectedTables.map(table=>[table,rows(table)]));
  function patchFarm(account,fn){inspect(db=>{const data=JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(account).data);fn(data);db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(data),account);});}
  function patchProfile(account,fn){inspect(db=>{const data=store.getProfile(account);fn(data);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(data),account);});}
  function user(name='实际第一页隔离盒子',highLevel=true){const account=store.createUser({name,passwordHash:'scrypt$isolated-first-market-fixture'}).account;store.getFarm(account);if(highLevel)patchFarm(account,data=>{data.xp=500;});return account;}
  const forgetNewMigration=()=>inspect(db=>db.prepare('DELETE FROM farm_data_migrations WHERE id=?').run(migrationId));
  const close=()=>store.close(),reopen=()=>{close();store=open();return store;};
  function initializeLife(){return inspect(db=>{
    const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
    const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
    return createLifeStore({db,one,run,transaction,now:()=>time,requireProfile:()=>{throw Error('startup must not mutate profiles');},persist:()=>{throw Error('startup must not persist profiles');}});
  });}
  // Preserve fixture planting clocks before testing startup, so unrelated
  // sow-store bootstrap cannot be mistaken for this migration's mutation.
  function seedClocks(){inspect(db=>{for(const row of db.prepare('SELECT account,data FROM farms').all())for(const plot of JSON.parse(row.data).plots)if(plot.cropId)db.prepare('INSERT OR REPLACE INTO farm_planting_clocks VALUES(?,?,?)').run(row.account,plot.id,plot.plantedAt);});}
  t.after(()=>{for(const instance of instances)instance.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {get store(){return store;},filename,inspect,rows,saved,snapshot,patchFarm,patchProfile,user,forgetNewMigration,initializeLife,seedClocks,close,reopen,now:()=>time,advance:ms=>time+=ms};
}
const rejected=(fn,code)=>assert.throws(fn,error=>error.code===code);
const buy=(x,a,seedId,quantity=1)=>x.store.farmAction(a,{action:'buy',seedId,quantity});
const sow=(x,a,seedId,plot=0)=>x.store.farmAction(a,{action:'sow',seedId,plot});
const oldRules=(row,hasSeedId)=>({version:hasSeedId?2:1,growthMs:row.oldMs,yield:2,expectedYield:hasSeedId?2:null,xp:row.oldXp??row.xp,careReduction:0.15,careYieldBonus:1,careWaterYieldBonus:1,careSunYieldBonus:1});
function oldPlant(row,id,time,{seedId=false,snapshot='null',cared=false}={}){
  const plot={id,cropId:row.id,...(seedId?{seedId:row.id}:{}),plantedAt:time-54321-id,readyAt:time+123456+id,watered:cared,sunned:cared,boostBonus:0,boostAttempts:0,keptField:'old-plant-'+id};
  if(snapshot==='null')plot.growthRules=null;
  return plot;
}
function prepareOldFarm(x,account){
  x.patchFarm(account,data=>{data.seeds={'22000022':7,'22000016':9,'seed-e2-potato-multi':2};data.produce={'22000022':11,'22000016':13};data.water=5;data.sun=6;
    data.plots=ordinary.flatMap((row,index)=>[
      oldPlant(row,index*4,x.now(),{snapshot:'missing'}),
      oldPlant(row,index*4+1,x.now(),{cared:true}),
      oldPlant(row,index*4+2,x.now(),{seedId:true,snapshot:'missing',cared:true}),
      oldPlant(row,index*4+3,x.now(),{seedId:true})
    ]);
  });
}

test('43 products / 72 distinct local seeds preserve exact four-variant planting baseline and expose source-qualified new facts',()=>{
  const catalog=lifeCatalog();assert.equal(CROPS.length,43);assert.equal(FARM_SEEDS.length,72);assert.equal(new Set(FARM_SEEDS.map(s=>s.id)).size,72);
  assert.equal(FARM_SEEDS.filter(s=>s.variant==='ordinary').length,43);assert.equal(FARM_SEEDS.filter(s=>s.variant==='multi').length,29);
  assert.deepEqual(catalog.farmMarketPages.map(page=>page.length),[12,12,12,12,10]);
  // Hash of the full old four-row contract recorded before this change,
  // including original fields, source qualifiers, ordinary mapping and order.
  const oldRows=oldMultiIds.map(priorPlantingSeed);
  assert.equal(createHash('sha256').update(JSON.stringify(oldRows)).digest('hex'),'5b597943a678e8c4c96bb9aef33a598b2df1030ab41bceb650abba6c5f293610');
  assert.equal(createHash('sha256').update(readFileSync(new URL('../server/farm-ordinary-seed-source.mjs',import.meta.url),'utf8').replace(/\r\n/g,'\n')).digest('hex'),'da1f43f88a204a7a8db1cf7578e7f064dc44eec9fb48434c0d7e20b31b7b8593');
  assert.equal(oldMigrationId,'episode2-ordinary-seeds-growth-v1');assert.notEqual(oldMigrationId,migrationId);
  assert.equal(FIRST_MARKET_ORDINARY_SEED_SOURCE.length,2);assert.equal(FIRST_MARKET_MULTI_SEED_SOURCE.length,4);
  assert.equal(firstMarketOrdinarySeedSourceByProductId('p20_22000022'),null);
  for(const row of variants){const seed=FARM_SEEDS.find(s=>s.id===row.id),crop=CROPS.find(c=>c.id===row.cropId);
    assert.equal(seed.seedId,row.id);assert.equal(seed.cropId,row.cropId);assert.equal(seed.variant,'multi');assert.equal(seed.seedPrice,row.price);assert.equal(seed.growthMs,row.minutes*60000);
    assert.equal(seed.yield,row.yield);assert.equal(seed.xp,row.xp);assert.equal(seed.level,row.level);if(!row.forecast){assert.equal(seed.yield,Math.max(crop.yield*4,Math.ceil(row.price/crop.sellPrice)));assert.equal(seed.xp,crop.xp*2);}
    assert.equal(seed.expectedYield,row.forecast??null);assert.equal(seed.image,'/legacy/life/episode2/seed-multi-'+row.key+'-v1.png');
    assert.equal(seed.source.evidenceEpisode,1);assert.equal(seed.source.video,'episode1 full/2060-t08.jpg actual 1/5');
    assert.equal(seed.source.secondEpisodeFullCellIdentityRecovered,false);assert.equal(seed.source.allFivePagesOrderingRecovered,false);
    assert.equal(seed.source.secondEpisodeSameCellQuoteConfirmed,row.key!=='cotton');
    for(const flag of ['seedSkuRecovered','unlockLevelConfirmedByVideo'])assert.equal(seed.source[flag],false);
    for(const key of ['historicalSeedSku','historicalSeedToProductMapping','requiredFarmLevel'])assert.equal(seed.source[key],null);
    assert.equal(seed.source.expectedYield,row.forecast??null);assert.equal(seed.source.harvestXp,row.forecast?row.xp:null);
    for(const flag of ['yieldForecastConfirmedByVideo','harvestXpConfirmedByVideo'])assert.equal(seed.source[flag],!!row.forecast);
    assert.equal(seed.source.seedPriceConfirmedByVideo,true);assert.equal(seed.source.growthConfirmedByVideo,true);
  }
  for(const row of ordinary){const crop=CROPS.find(c=>c.id===row.id),seed=FARM_SEEDS.find(s=>s.id===row.id),fact=firstMarketOrdinarySeedSourceByProductId(row.id);
    for(const item of [crop,seed]){assert.equal(item.name,row.name);assert.equal(item.seedPrice,row.price);assert.equal(item.growthMs,row.minutes*60000);assert.equal(item.yield,row.yield);assert.equal(item.xp,row.xp);assert.equal(item.level,row.level);assert.equal(item.sellPrice,row.sale);assert.equal(item.expectedYield,row.forecast??null);
      assert.equal(item.source.unlockLevelConfirmedByVideo,false);
      for(const flag of ['yieldForecastConfirmedByVideo','harvestXpConfirmedByVideo'])assert.equal(item.source[flag],!!row.forecast);
      assert.equal(item.source.sellPriceConfirmedByVideo,row.id==='22000016');
      for(const key of ['historicalSeedSku','historicalSeedToProductMapping','requiredFarmLevel'])assert.equal(item.source[key],null);
      assert.equal(item.source.expectedYield,row.forecast??null);assert.equal(item.source.harvestXp,row.forecast?row.xp:null);
    }
    assert.equal(fact.oldLocalSeedPrice,row.oldPrice);assert.equal(fact.oldLocalGrowthMs,row.oldMs);assert.deepEqual(fact.oldLocalSnapshots.withoutSeedId,oldRules(row,false));assert.deepEqual(fact.oldLocalSnapshots.ordinarySeedId,oldRules(row,true));
  }
});

for(const row of variants)test(row.key+': actual SQLite buy / separate stock / maturity / care / restart / same-product harvest',t=>{
  const x=fixture(t),a=x.user(),b=x.user('其他账号'),otherBefore=x.saved(b),coins=x.store.getProfile(a).coins;
  let result=buy(x,a,row.cropId,2);assert.equal(result.purchase.cost,row.ordinaryPrice*2);assert.equal(result.purchase.seedId,undefined);
  const untouched=x.snapshot();rejected(()=>sow(x,a,row.id,1),'SEED_REQUIRED');assert.equal(x.snapshot(),untouched);
  result=buy(x,a,row.id,2);assert.deepEqual(result.purchase,{cropId:row.cropId,seedId:row.id,quantity:2,cost:row.price*2});assert.equal(result.profile.coins,coins-row.ordinaryPrice*2-row.price*2);
  assert.equal(result.farm.seeds[row.cropId],2);assert.equal(result.farm.seeds[row.id],2);
  const plain=sow(x,a,row.cropId).farm.plots[0];let variant=sow(x,a,row.id,1).farm.plots[1];
  assert.equal(plain.seedId,undefined);assert.equal(plain.readyAt-plain.plantedAt,row.ordinaryMinutes*60000);
  assert.equal(variant.cropId,row.cropId);assert.equal(variant.seedId,row.id);assert.equal(variant.readyAt-variant.plantedAt,row.minutes*60000);assert.equal(variant.growthRules.version,4);
  assert.equal(variant.growthRules.yield,row.yield);assert.equal(variant.growthRules.xp,row.xp);assert.equal(variant.expectedYield,row.forecast??null);
  const initialReady=variant.readyAt,reduction=Math.round(row.minutes*60000*0.15);
  result=x.store.farmAction(a,{action:'water',plot:1});assert.equal(result.farm.plots[1].readyAt,initialReady-reduction);assert.equal(result.farm.magicCrystals,1);
  result=x.store.farmAction(a,{action:'sun',plot:1});variant=result.farm.plots[1];assert.equal(variant.readyAt,initialReady-2*reduction);assert.equal(result.farm.magicCrystals,2);
  assert.equal(variant.growthRules.careWaterYieldBonus,1);assert.equal(variant.growthRules.careSunYieldBonus,1);
  let before=x.snapshot();rejected(()=>x.store.farmAction(a,{action:'water',plot:1}),'CARE_ALREADY_DONE');rejected(()=>sow(x,b,row.id),'SEED_REQUIRED');assert.equal(x.snapshot(),before);
  x.reopen();assert.deepEqual(x.store.getFarm(a).farm.plots[1].growthRules,variant.growthRules);
  x.advance(row.ordinaryMinutes*60000);result=x.store.farmAction(a,{action:'harvest',plot:0});assert.equal(result.harvest.quantity,row.ordinaryYield);assert.equal(result.harvest.xp,row.ordinaryXp);
  before=x.snapshot();rejected(()=>x.store.farmAction(a,{action:'harvest',plot:1}),'CROP_NOT_READY');assert.equal(x.snapshot(),before);
  x.advance(variant.readyAt-x.now()-1);rejected(()=>x.store.farmAction(a,{action:'harvest',plot:1}),'CROP_NOT_READY');x.advance(1);
  result=x.store.farmAction(a,{action:'harvest',plot:1});assert.deepEqual(result.harvest,{cropId:row.cropId,seedId:row.id,quantity:row.yield+2,xp:row.xp});
  assert.equal(result.farm.produce[row.cropId],row.ordinaryYield+row.yield+2);assert.equal(result.farm.produce[row.id],undefined);assert.equal(result.farm.seeds[row.cropId],1);assert.equal(result.farm.seeds[row.id],1);assert.equal(result.farm.plots[1].seedId,undefined);
  assert.equal(result.farm.xp,500+row.ordinaryXp+row.xp);assert.deepEqual(x.saved(b),otherBefore);
  const receipts=x.rows('farm_receipts').filter(r=>r.actor===a);assert.equal(receipts.filter(r=>r.action==='sow').length,2);assert.equal(receipts.filter(r=>r.action==='harvest').length,2);
});

for(const row of ordinary)test(row.name+': new ordinary price/timer, old product stock and local harvest/sale rules stay authoritative',t=>{
  const x=fixture(t),a=x.user();const coins=x.store.getProfile(a).coins;let r=x.store.farmAction(a,{action:'buy',cropId:row.id,quantity:2});
  assert.deepEqual(r.purchase,{cropId:row.id,quantity:2,cost:row.price*2});assert.equal(r.profile.coins,coins-row.price*2);
  const plot=sow(x,a,row.id).farm.plots[0];assert.equal(plot.seedId,undefined);assert.equal(plot.growthRules.version,2);assert.equal(plot.growthRules.growthMs,row.minutes*60000);assert.equal(plot.growthRules.yield,row.yield);assert.equal(plot.growthRules.xp,row.xp);
  x.advance(row.minutes*60000-1);rejected(()=>x.store.farmAction(a,{action:'harvest',plot:0}),'CROP_NOT_READY');x.advance(1);
  r=x.store.farmAction(a,{action:'harvest',plot:0});assert.equal(r.harvest.quantity,row.yield);assert.equal(r.harvest.xp,row.xp);assert.equal(r.farm.produce[row.id],row.yield);
  r=x.store.farmAction(a,{action:'sell',cropId:row.id,quantity:row.yield});assert.equal(r.sale.coins,row.sale*row.yield);assert.equal(r.farm.seeds[row.id],1);assert.equal(r.farm.produce[row.id],0);
});

test('independent startup marker upgrades missing/null old two-ID snapshots once, preserving full/v2/multi/other-ID data and all timestamps/ledgers',t=>{
  const x=fixture(t),a=x.user(),b=x.user('第二份旧两类'),c=x.user('完整与不相关存档');for(const account of [a,b])prepareOldFarm(x,account);
  x.patchFarm(c,data=>{
    data.plots[0]={...oldPlant(ordinary[0],0,x.now()),growthRules:{...oldRules(ordinary[0],false),keptExtra:'full version1'}};
    data.plots[1]={...oldPlant(ordinary[1],1,x.now(),{seedId:true}),growthRules:{...oldRules(ordinary[1],true),growthMs:123456,yield:7,xp:37,keptExtra:'full version2'}};
    data.plots[2]={...oldPlant(ordinary[0],2,x.now()),seedId:'seed-e2-heartbubble-multi'};
    data.plots[3]={...oldPlant(ordinary[1],3,x.now()),seedId:'seed-e2-dotgrass-multi'};delete data.plots[3].growthRules;
    data.plots[4]={...oldPlant(ordinary[1],4,x.now()),cropId:'22000012'};
    data.plots[5]={...oldPlant(ordinary[1],5,x.now()),cropId:'22000001'};
    data.plots[6]={...oldPlant(ordinary[1],6,x.now()),cropId:'22000002'};
    data.plots[7]={...oldPlant(ordinary[1],7,x.now()),cropId:'22000003'};
    data.plots[8]={...oldPlant(ordinary[1],8,x.now()),cropId:'22000004',seedId:'seed-e2-rice-multi'};
  });
  x.seedClocks();x.forgetNewMigration();const oldMarker=x.rows('farm_data_migrations');assert.deepEqual(oldMarker.map(r=>r.id),[oldMigrationId,'episode2-musicflower-growth-v1']);
  const before=new Map([a,b,c].map(account=>[account,x.saved(account)]));const untouched=JSON.stringify(protectedTables.filter(t=>!['farms','farm_data_migrations'].includes(t)).map(t=>[t,x.rows(t)]));
  x.reopen();const markers=x.rows('farm_data_migrations');assert.equal(markers.length,3);assert.deepEqual(markers.find(r=>r.id===oldMigrationId),oldMarker[0]);assert.equal(markers.filter(r=>r.id===migrationId).length,1);assert.equal(markers.find(r=>r.id===migrationId).version,1);
  for(const account of [a,b]){const prior=JSON.parse(before.get(account).data),saved=x.saved(account),data=JSON.parse(saved.data);assert.equal(saved.updated_at,before.get(account).updated_at);
    for(const [index,plot] of data.plots.entries()){const row=ordinary[Math.floor(index/4)];assert.deepEqual(plot.growthRules,oldRules(row,index%4>=2));const {growthRules,...rest}=plot;assert.deepEqual(rest,(({growthRules,...rest})=>rest)(prior.plots[index]));}
    const {plots,...rest}=data;assert.deepEqual(rest,(({plots,...rest})=>rest)(prior));
  }
  assert.deepEqual(x.saved(c),before.get(c));assert.equal(JSON.stringify(protectedTables.filter(t=>!['farms','farm_data_migrations'].includes(t)).map(t=>[t,x.rows(t)])),untouched);
  const frozen=x.snapshot();x.reopen();assert.equal(x.snapshot(),frozen);
});

test('both independent migrations ignore all eight multi identities including missing snapshots when both markers were absent',t=>{
  const x=fixture(t),a=x.user(),all=FARM_SEEDS.filter(seed=>seed.variant==='multi').slice(0,8);
  x.patchFarm(a,data=>{data.xp=680;data.plotBeds=all.map((_,i)=>i);});
  for(const [index,seed] of all.entries()){buy(x,a,seed.id);sow(x,a,seed.id,index);}
  x.patchFarm(a,data=>{for(const [index,plot] of data.plots.entries())if(plot.seedId&&index%2)index===5?delete plot.growthRules:plot.growthRules=null;});
  x.inspect(db=>{for(const id of [oldMigrationId,migrationId])db.prepare('DELETE FROM farm_data_migrations WHERE id=?').run(id);});
  const before=x.saved(a),ledgers=JSON.stringify(protectedTables.filter(name=>!['farms','farm_data_migrations'].includes(name)).map(name=>[name,x.rows(name)]));
  x.reopen();assert.deepEqual(x.saved(a),before);assert.deepEqual(x.rows('farm_data_migrations').map(row=>row.id).sort(),[oldMigrationId,migrationId,'episode2-musicflower-growth-v1'].sort());
  assert.equal(JSON.stringify(protectedTables.filter(name=>!['farms','farm_data_migrations'].includes(name)).map(name=>[name,x.rows(name)])),ledgers);
  const farm=x.store.getFarm(a).farm;for(const [index,seed] of all.entries()){assert.equal(farm.plots[index].seedId,seed.id);assert.equal(farm.plots[index].growthRules.version,4);assert.equal(farm.plots[index].growthRules.growthMs,seed.growthMs);const [qty,xp]=({5:[36,6],7:[8,26]})[index]??[seed.yield,seed.xp];assert.equal(farm.plots[index].growthRules.yield,qty);assert.equal(farm.plots[index].growthRules.xp,xp);}
});

test('post-marker future missing snapshots never become old plants; API planting also keeps the new two durations across restart',t=>{
  const x=fixture(t),a=x.user();const markers=x.rows('farm_data_migrations');
  x.patchFarm(a,data=>{data.plots[0]={...oldPlant(ordinary[0],0,x.now()),plantedAt:x.now(),readyAt:x.now()+999999};data.plots[1]={...oldPlant(ordinary[1],1,x.now(),{seedId:true,snapshot:'missing'}),plantedAt:x.now(),readyAt:x.now()+999999};});
  x.seedClocks();x.reopen();assert.deepEqual(x.rows('farm_data_migrations'),markers);let f=x.store.getFarm(a).farm;
  for(const [i,row] of ordinary.entries()){assert.equal(f.plots[i].growthRules.growthMs,row.minutes*60000);assert.equal(f.plots[i].readyAt,x.now()+999999);}
  x.reopen();f=x.store.getFarm(a).farm;for(const [i,row] of ordinary.entries())assert.equal(f.plots[i].growthRules.growthMs,row.minutes*60000);
  for(const [i,row] of ordinary.entries()){buy(x,a,row.id);const p=sow(x,a,row.id,i+2).farm.plots[i+2];assert.equal(p.growthRules.growthMs,row.minutes*60000);}
  const saved=x.saved(a);x.reopen();assert.deepEqual(x.saved(a),saved);
});

test('failed farm or new-marker write rolls back all old-two snapshots while leaving old-six marker untouched; retry commits once',t=>{
  const x=fixture(t),a=x.user(),b=x.user('第二个失败账号');for(const account of [a,b])prepareOldFarm(x,account);x.seedClocks();x.forgetNewMigration();x.close();const before=x.snapshot(),oldMarker=x.rows('farm_data_migrations');
  x.inspect(db=>db.exec("CREATE TRIGGER first_market_farm_fail BEFORE UPDATE ON farms WHEN OLD.account='"+b+"' BEGIN SELECT RAISE(ABORT,'first market farm save failure'); END;"));
  assert.throws(()=>x.initializeLife(),/first market farm save failure/);assert.equal(x.snapshot(),before);assert.deepEqual(x.rows('farm_data_migrations'),oldMarker);
  x.inspect(db=>db.exec("DROP TRIGGER first_market_farm_fail; CREATE TRIGGER first_market_marker_fail BEFORE INSERT ON farm_data_migrations WHEN NEW.id='"+migrationId+"' BEGIN SELECT RAISE(ABORT,'first market marker write failure'); END;"));
  assert.throws(()=>x.initializeLife(),/first market marker write failure/);assert.equal(x.snapshot(),before);assert.deepEqual(x.rows('farm_data_migrations'),oldMarker);
  x.inspect(db=>db.exec('DROP TRIGGER first_market_marker_fail'));x.reopen();
  assert.equal(x.rows('farm_data_migrations').filter(r=>r.id===migrationId).length,1);assert.deepEqual(x.rows('farm_data_migrations').find(r=>r.id===oldMigrationId),oldMarker[0]);
  for(const account of [a,b])for(const [index,p] of JSON.parse(x.saved(account).data).plots.entries())assert.equal(p.growthRules.growthMs,ordinary[Math.floor(index/4)].oldMs);
  const after=x.snapshot();x.reopen();assert.equal(x.snapshot(),after);
});

test('two real SQLite workers serialize the new startup migration on one file when the old-six marker already exists',async t=>{
  const x=fixture(t),a=x.user();prepareOldFarm(x,a);x.seedClocks();x.forgetNewMigration();x.close();const oldMarker=x.rows('farm_data_migrations')[0],start=new SharedArrayBuffer(4),moduleUrl=new URL('../server/store.mjs',import.meta.url).href;
  const code="const {parentPort,workerData}=require('node:worker_threads');(async()=>{const {createStore}=await import(workerData.moduleUrl);parentPort.postMessage({type:'ready'});Atomics.wait(new Int32Array(workerData.start),0,0);const store=createStore({filename:workerData.filename,now:()=>workerData.time});store.close();parentPort.postMessage({type:'complete'});})().catch(error=>{throw error;});";
  const workers=[0,1].map(()=>new Worker(code,{eval:true,execArgv:[],workerData:{start,moduleUrl,filename:x.filename,time:x.now()}}));
  const ready=workers.map(w=>new Promise((resolve,reject)=>{w.once('message',m=>m.type==='ready'?resolve():reject(Error('worker not ready')));w.once('error',reject);}));
  const done=workers.map(w=>new Promise((resolve,reject)=>{w.once('exit',code=>code?reject(Error('worker exit '+code)):resolve());w.once('error',reject);}));
  await Promise.all(ready);Atomics.store(new Int32Array(start),0,1);Atomics.notify(new Int32Array(start),0,workers.length);await Promise.all(done);
  assert.equal(x.rows('farm_data_migrations').filter(r=>r.id===migrationId).length,1);assert.deepEqual(x.rows('farm_data_migrations').find(r=>r.id===oldMigrationId),oldMarker);
  for(const [index,p] of JSON.parse(x.saved(a).data).plots.entries())assert.deepEqual(p.growthRules,oldRules(ordinary[Math.floor(index/4)],index%4>=2));
});

test('local levels, independent stock, fake SKUs/selectors, another owner and inventory capacities reject without side effects',t=>{
  const x=fixture(t),a=x.user(),b=x.user('其他库存账号'),low=x.user('低等级账号',false);for(const row of variants){buy(x,a,row.cropId,2);const before=x.snapshot();
    rejected(()=>sow(x,a,row.id),'SEED_REQUIRED');rejected(()=>sow(x,b,row.id),'SEED_REQUIRED');
    for(const action of ['buy','sow']){const args={action,seedId:row.id,...(action==='buy'?{quantity:1}:{plot:0})};
      rejected(()=>x.store.farmAction(a,{...args,cropId:row.cropId}),'INVALID_SEED_SELECTION');rejected(()=>x.store.farmAction(a,{...args,seedId:'p20_'+row.cropId}),'SEED_NOT_FOUND');
      rejected(()=>x.store.farmAction(a,{...args,owner:b}),'UNKNOWN_FIELD');rejected(()=>x.store.farmAction(a,{...args,price:1}),'UNKNOWN_FIELD');
      rejected(()=>x.store.farmAction(a,{action,cropId:row.id,...(action==='buy'?{quantity:1}:{plot:0})}),'CROP_NOT_FOUND');
    }
    assert.equal(x.snapshot(),before);
  }
  for(const row of variants.filter(r=>r.level>1)){const before=x.snapshot();rejected(()=>buy(x,low,row.id),'CROP_LEVEL_REQUIRED');assert.equal(x.snapshot(),before);}
  x.patchProfile(a,profile=>{profile.coins=0;});for(const row of variants){const before=x.snapshot();rejected(()=>buy(x,a,row.id),'INSUFFICIENT_FUNDS');rejected(()=>buy(x,a,row.id,0),'INVALID_QUANTITY');rejected(()=>buy(x,a,row.id,100),'INVALID_QUANTITY');assert.equal(x.snapshot(),before);}
  x.patchProfile(a,profile=>{profile.coins=3000;});
  const row=variants[0];x.patchFarm(a,d=>{d.seeds[row.id]=9999;});let before=x.snapshot();rejected(()=>buy(x,a,row.id),'SEED_CAPACITY');assert.equal(x.snapshot(),before);
  x.patchFarm(a,d=>{d.seeds[row.id]=1;});sow(x,a,row.id);x.advance(row.minutes*60000);x.patchFarm(a,d=>{d.produce[row.cropId]=9999;});before=x.snapshot();rejected(()=>x.store.farmAction(a,{action:'harvest',plot:0}),'PRODUCE_CAPACITY');assert.equal(x.snapshot(),before);
});

test('every new seed buy/sow/care/harvest persistence failure rolls back wallet, stock, clocks, resources, receipts and other account',t=>{
  const x=fixture(t),a=x.user(),b=x.user('回滚保护账号');x.patchFarm(a,data=>{data.plotBeds=data.plots.map(p=>p.id);});for(const [i,row] of variants.entries()){buy(x,a,row.id,2);sow(x,a,row.id,i);}
  const other=x.saved(b);x.inspect(db=>db.exec("CREATE TRIGGER first_market_action_fail BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'first market action save failure'); END;"));
  for(const [i,row] of variants.entries()){const before=x.snapshot();assert.throws(()=>buy(x,a,row.id),/first market action save failure/);assert.equal(x.snapshot(),before);
    assert.throws(()=>sow(x,a,row.id,i+4),/first market action save failure/);assert.equal(x.snapshot(),before);
    assert.throws(()=>x.store.farmAction(a,{action:'water',plot:i}),/first market action save failure/);assert.equal(x.snapshot(),before);
  }
  x.advance(variants[2].minutes*60000);for(let i=0;i<variants.length;i++){const before=x.snapshot();assert.throws(()=>x.store.farmAction(a,{action:'harvest',plot:i}),/first market action save failure/);assert.equal(x.snapshot(),before);}
  x.inspect(db=>db.exec('DROP TRIGGER first_market_action_fail'));x.patchProfile(a,p=>{p.revision=Number.MAX_SAFE_INTEGER;});
  for(const [i,row] of variants.entries()){const before=x.snapshot();rejected(()=>buy(x,a,row.id),'REVISION_LIMIT');assert.equal(x.snapshot(),before);rejected(()=>sow(x,a,row.id,i+4),'REVISION_LIMIT');assert.equal(x.snapshot(),before);}
  assert.deepEqual(x.saved(b),other);
});

test('actual two-Cookie HTTP buys all four and rejects spoofing/owner substitution; concurrent requests commit exactly one planting each',async t=>{
  const x=fixture(t),a=x.user(),b=x.user('HTTP隔离另一账号'),sa=x.store.createSession(a),sb=x.store.createSession(b),api=createApi({store:x.store,now:x.now,rateLimits:false});
  const server=createServer((req,res)=>api(req,res));server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;t.after(()=>new Promise(done=>server.close(done)));
  async function request(body,token=sa.token,headers={}){const response=await fetch(origin+'/api/farm/action',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(token?{Cookie:'box_session='+token}:{}),...headers},body:JSON.stringify(body)});return {status:response.status,body:await response.json()};}
  const untouched=x.snapshot();assert.equal((await request({action:'buy',seedId:variants[0].id},'')).status,401);assert.equal((await request({action:'buy',seedId:variants[0].id},sa.token,{Origin:'https://other.invalid'})).status,403);assert.equal(x.snapshot(),untouched);
  for(const [i,row] of variants.entries()){const coins=x.store.getProfile(a).coins;let result=await request({action:'buy',seedId:row.id,quantity:1});assert.equal(result.status,200);assert.equal(result.body.purchase.cost,row.price);assert.equal(result.body.purchase.seedId,row.id);assert.equal(result.body.profile.coins,coins-row.price);
    const before=x.snapshot();assert.equal((await request({action:'sow',seedId:row.id,plot:i},sb.token)).body.code,'SEED_REQUIRED');assert.equal((await request({action:'buy',seedId:row.id,owner:b})).body.code,'UNKNOWN_FIELD');assert.equal(x.snapshot(),before);
    const results=await Promise.all([request({action:'sow',seedId:row.id,plot:i}),request({action:'sow',seedId:row.id,plot:i})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(results.find(r=>r.status===409).body.code,'PLOT_OCCUPIED');
    const p=results.find(r=>r.status===200).body.farm.plots[i];assert.equal(p.seedId,row.id);assert.equal(p.cropId,row.cropId);assert.equal(p.growthRules.version,4);assert.equal(p.readyAt-p.plantedAt,row.minutes*60000);
    assert.equal((await request({action:'water',plot:i,owner:a},sb.token)).body.code,'UNKNOWN_FIELD');
  }
  const farm=x.store.getFarm(a).farm;for(const [i,row] of variants.entries()){assert.equal(farm.seeds[row.id],0);assert.equal(farm.seeds[row.cropId],undefined);assert.equal(farm.plots[i].sownToday,1);}
  assert.equal(x.store.getProfile(a).coins,3000-variants.reduce((n,r)=>n+r.price,0));assert.equal(x.store.getProfile(b).coins,3000);assert.deepEqual(x.store.getFarm(b).farm.seeds,{});
});

test('episode 2 22:16–23:37: four forecasts, visible XP and all four exact sale receipts',t=>{
  const x=fixture(t),a=x.user(),rows=[
    ['22000016',11,12,8,24,24],
    ['22000026',22,12,20,12,24],
    ['22000017',15,8,14,42,84],
    ['22000002',16,9,3,36,72]
  ];
  x.patchFarm(a,f=>{f.xp=160;});
  let balance=x.store.getProfile(a).coins;
  for(const [i,[id,price,amount]] of rows.entries()){
    const receipt=buy(x,a,id,1);
    assert.equal(receipt.profile.coins,balance-=price);
    const plot=sow(x,a,id,i).farm.plots[i];
    assert.equal(plot.growthRules.yield,amount);assert.equal(plot.expectedYield,amount);
  }
  x.advance(20*60000);x.reopen();
  for(const [i,[id,,amount,xp]] of rows.entries()){
    const result=x.store.farmAction(a,{action:'harvest',plot:i});
    assert.equal(result.harvest.xp,xp);assert.equal(result.harvest.quantity,amount);assert.equal(result.harvest.cropId,id);
  }
  x.patchFarm(a,f=>{f.produce=Object.fromEntries(rows.map(([id,,,,qty])=>[id,qty]));});
  x.store.savePosition(a,{scene:'farm',x:480,y:408});
  let quote=x.store.getFarm(a).farm.saleAllQuote;
  assert.equal(quote.coins,204);
  for(const [id,,,,quantity,coins] of rows){
    const order={action:'sell',cropId:id,quantity,quoteHash:quote.quoteHash,requestId:'sale-ep2-'+id};
    const result=x.store.farmAction(a,order);quote=result.farm.saleAllQuote;
    assert.equal(result.profile.coins,balance+=coins);assert.equal(result.sale.coins,coins);
    assert.equal(result.farm.produce[id],0);
    assert.equal(x.store.farmAction(a,order).profile.coins,balance);
  }
});

test('catalog changes affect new sowing only, not prior timers, harvests, or incomplete multi snapshots',t=>{
  const x=fixture(t),a=x.user();
  const time=x.now(),id=ordinary[1].id;
  x.patchFarm(a,data=>{
    data.plots[0]={...oldPlant(ordinary[1],0,time),growthRules:{...oldRules(ordinary[1],true),growthMs:360000,yield:1}};
    data.plots[1]={...oldPlant(ordinary[1],1,time),seedId:'seed-e2-dotgrass-multi'};
    data.plots[2]={...oldPlant(ordinary[1],2,time),cropId:'22000017'};
  });
  x.reopen();const plots=x.store.getFarm(a).farm.plots;
  for(const [i,qty,xp,ms] of [[0,1,13,360000],[1,8,26,10800000],[2,2,14,300000]]){
    const p=plots[i];assert.equal(p.readyAt,time+123456+i);
    assert.equal(p.growthRules.yield,qty);assert.equal(p.growthRules.xp,xp);assert.equal(p.growthRules.growthMs,ms);
  }
  x.advance(200000);x.reopen();
  assert.equal(x.store.farmAction(a,{action:'harvest',plot:0}).harvest.quantity,1);
  buy(x,a,id,1);assert.equal(sow(x,a,id,0).farm.plots[0].growthRules.yield,12);
});
