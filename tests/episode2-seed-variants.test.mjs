import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {CROPS,FARM_SEEDS,lifeCatalog} from '../server/life-catalog.mjs';
import {FARM_SEED_RULES} from '../server/farm-seed-catalog.mjs';

const potato='22000003',multi='seed-e2-potato-multi';
function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'seed-variants-')),filename=join(directory,'world.sqlite');
  let time=Date.UTC(2026,9,7,3),serial=8300000,store;const instances=[];
  const open=()=>{const next=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});instances.push(next);return next;};store=open();
  function inspect(fn){const db=new DatabaseSync(filename,{timeout:5000});db.exec('PRAGMA foreign_keys=ON');try{return fn(db);}finally{db.close();}}
  function user(name='种子变体盒子'){const p=store.createUser({name,passwordHash:'scrypt$isolated-seed-variant-fixture'});store.getFarm(p.account);patchFarm(p.account,f=>{f.xp=60;});return p.account;}
  function patchFarm(a,fn){inspect(db=>{const f=JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(a).data);fn(f);db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(f),a);});}
  function patchProfile(a,fn){inspect(db=>{const p=store.getProfile(a);fn(p);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a);});}
  const snapshot=()=>inspect(db=>JSON.stringify(['users','farms','farm_receipts','farm_sowing_days','farm_planting_clocks'].map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()])));
  t.after(()=>{for(const instance of instances)instance.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {get store(){return store;},inspect,user,patchFarm,patchProfile,snapshot,now:()=>time,advance:ms=>time+=ms,reopen:()=>{store.close();store=open();return store;}};
}
const buy=(x,a,seedId,quantity=1)=>x.store.farmAction(a,{action:'buy',seedId,quantity});
const sow=(x,a,seedId,plot=0)=>x.store.farmAction(a,{action:'sow',seedId,plot});
const rejected=(fn,code)=>assert.throws(fn,error=>error.code===code);

test('seed identities preserve all ordinary keys and four separately evidenced multi prices and durations',()=>{
  const catalog=lifeCatalog();assert.equal(CROPS.length,43);assert.equal(catalog.seeds.length,72);
  assert.equal(new Set(catalog.seeds.map(row=>row.id)).size,72);
  for(const crop of CROPS){const seed=FARM_SEEDS.find(row=>row.id===crop.id);assert.equal(seed.cropId,crop.id);assert.equal(seed.variant,'ordinary');assert.equal(seed.seedPrice,crop.seedPrice);assert.equal(seed.growthMs,crop.growthMs);}
  const rows=FARM_SEEDS.filter(row=>row.variant==='multi').slice(0,8);
  assert.deepEqual(rows.map(row=>[row.id,row.cropId,row.seedPrice,row.growthMs]),[
    [multi,potato,98,21600000],['seed-e2-pumpkin-multi','22000023',60,21600000],['seed-e2-rice-multi','22000004',113,28800000],['seed-e2-apple-multi','22000005',105,18000000],
    ['seed-e2-cotton-multi','22000001',45,7200000],['seed-e2-strawberry-multi','22000002',82,14400000],['seed-e2-heartbubble-multi','22000022',400,72000000],['seed-e2-dotgrass-multi','22000016',20,10800000]
  ]);
  for(const row of rows){const shown=({[multi]:38,'seed-e2-strawberry-multi':45,'seed-e2-heartbubble-multi':50})[row.id];assert.equal(row.expectedYield,shown??null);assert.equal(row.source.seedSkuRecovered,false);assert.equal(row.source.harvestXpConfirmedByVideo,!!shown);assert.equal(row.source.semanticProductMappingReconstructed,true);assert.equal(row.source.seedPriceConfirmedByVideo,true);assert.equal(row.source.growthConfirmedByVideo,true);}
  assert.equal(FARM_SEED_RULES.reconstructed,true);assert.equal(catalog.rules.seedVariants.multiYieldMultiplier,4);
});

test('ordinary and multi potato purchase, stock and planting remain distinct while keeping actual coin deductions',t=>{
  const x=fixture(t),a=x.user();let r=x.store.farmAction(a,{action:'buy',cropId:potato,quantity:2});
  assert.deepEqual(r.purchase,{cropId:potato,quantity:2,cost:42});r=buy(x,a,multi,2);
  assert.deepEqual(r.purchase,{cropId:potato,seedId:multi,quantity:2,cost:196});assert.equal(r.profile.coins,2762);
  assert.equal(r.farm.seeds[potato],2);assert.equal(r.farm.seeds[multi],2);
  const ordinary=sow(x,a,potato,0).farm.plots[0],variant=sow(x,a,multi,1).farm.plots[1];
  assert.equal(ordinary.readyAt-ordinary.plantedAt,900000);assert.equal(ordinary.seedId,undefined);assert.equal(ordinary.growthRules.yield,8);
  assert.equal(variant.cropId,potato);assert.equal(variant.seedId,multi);assert.equal(variant.readyAt-variant.plantedAt,21600000);assert.equal(variant.growthRules.version,4);assert.equal(variant.growthRules.yield,38);assert.equal(variant.growthRules.xp,6);assert.equal(variant.expectedYield,38);
  r=x.store.getFarm(a);assert.equal(r.farm.seeds[potato],1);assert.equal(r.farm.seeds[multi],1);assert.equal(r.farm.plots[0].sownToday,1);assert.equal(r.farm.plots[1].sownToday,1);
});

test('server maturity keeps the longer variant timer and only merges actual harvested products for sale',t=>{
  const x=fixture(t),a=x.user();buy(x,a,potato);buy(x,a,multi);sow(x,a,potato);sow(x,a,multi,1);
  x.advance(900000);let r=x.store.farmAction(a,{action:'harvest',plot:0});assert.equal(r.harvest.quantity,8);
  const before=x.snapshot();rejected(()=>x.store.farmAction(a,{action:'harvest',plot:1}),'CROP_NOT_READY');assert.equal(x.snapshot(),before);
  x.advance(20700000);r=x.store.farmAction(a,{action:'harvest',plot:1});assert.equal(r.harvest.seedId,multi);assert.equal(r.harvest.cropId,potato);assert.equal(r.harvest.quantity,38);
  assert.equal(r.farm.produce[potato],46);assert.equal(r.farm.produce[multi],undefined);assert.equal(r.farm.plots[1].seedId,undefined);assert.equal(r.farm.xp,71);
  r=x.store.farmAction(a,{action:'sell',cropId:potato,quantity:46});assert.equal(r.sale.coins,230);assert.equal(r.profile.coins,3111);assert.equal(r.farm.produce[potato],0);
});

test('conflicting selectors, fake historical SKUs, forged prices and another owner cannot substitute ordinary stock',t=>{
  const x=fixture(t),a=x.user(),b=x.user('另一种田盒子');buy(x,a,potato,5);let before=x.snapshot();
  rejected(()=>sow(x,a,multi),'SEED_REQUIRED');assert.equal(x.snapshot(),before);
  for(const action of ['buy','sow']){
    const base={action,seedId:multi,...(action==='sow'?{plot:0}:{quantity:1})};
    rejected(()=>x.store.farmAction(a,{...base,cropId:potato}),'INVALID_SEED_SELECTION');
    rejected(()=>x.store.farmAction(a,{...base,seedId:'p20_22000003'}),'SEED_NOT_FOUND');
    rejected(()=>x.store.farmAction(a,{...base,owner:b}),'UNKNOWN_FIELD');
    rejected(()=>x.store.farmAction(a,{...base,price:0}),'UNKNOWN_FIELD');
    rejected(()=>x.store.farmAction(a,{...base,seedId:undefined,cropId:multi}),'INVALID_SEED_SELECTION');
    rejected(()=>x.store.farmAction(a,{action,cropId:multi,...(action==='sow'?{plot:0}:{quantity:1})}),'CROP_NOT_FOUND');
  }
  rejected(()=>buy(x,a,'seed-e2-rice-multi'),'CROP_LEVEL_REQUIRED');assert.equal(x.snapshot(),before);
  buy(x,a,multi);before=x.snapshot();rejected(()=>sow(x,b,multi),'SEED_REQUIRED');assert.equal(x.snapshot(),before);
  rejected(()=>x.store.farmAction(a,{action:'sell',cropId:multi,quantity:1}),'CROP_NOT_FOUND');assert.equal(x.snapshot(),before);
});

test('variant seed capacity and persistence failures roll back stock, money, sow clocks and receipts together',t=>{
  const x=fixture(t),a=x.user();x.patchFarm(a,f=>{f.seeds[multi]=9998;});let before=x.snapshot();
  rejected(()=>buy(x,a,multi,2),'SEED_CAPACITY');assert.equal(x.snapshot(),before);
  x.patchFarm(a,f=>{f.seeds[multi]=1;});x.inspect(db=>db.exec("CREATE TRIGGER seed_save_failure BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'isolated seed persistence failure'); END;"));
  before=x.snapshot();assert.throws(()=>buy(x,a,multi),/isolated seed persistence failure/);assert.equal(x.snapshot(),before);
  assert.throws(()=>sow(x,a,multi),/isolated seed persistence failure/);assert.equal(x.snapshot(),before);
  x.inspect(db=>db.exec('DROP TRIGGER seed_save_failure'));x.patchProfile(a,p=>{p.revision=Number.MAX_SAFE_INTEGER;});before=x.snapshot();rejected(()=>sow(x,a,multi),'REVISION_LIMIT');assert.equal(x.snapshot(),before);
});

test('ordinary and multi seeds share the ten-sow plot limit and removal clears identity without refunds',t=>{
  const x=fixture(t),a=x.user();buy(x,a,potato,10);buy(x,a,multi,10);
  for(let index=0;index<10;index++){
    const seed=index%2?multi:potato,plot=sow(x,a,seed).farm.plots[0];assert.equal(plot.sownToday,index+1);
    const r=x.store.farmAction(a,{action:'remove',plot:0,cropId:plot.cropId,plantedAt:plot.plantedAt});assert.equal(r.farm.plots[0].seedId,undefined);assert.equal(r.farm.plots[0].cropId,null);
  }
  const before=x.snapshot();for(const seed of [potato,multi]){rejected(()=>sow(x,a,seed),'FARM_SOW_DAILY_LIMIT');assert.equal(x.snapshot(),before);}
  const f=x.store.getFarm(a).farm;assert.equal(f.seeds[potato],5);assert.equal(f.seeds[multi],5);assert.equal(f.plots[0].sowRemaining,0);
});

test('SQLite reopen preserves old ordinary stock and plants plus the new variant snapshot and identity',t=>{
  const x=fixture(t),a=x.user();buy(x,a,potato,3);buy(x,a,multi,3);sow(x,a,potato);sow(x,a,multi,1);
  x.patchFarm(a,f=>{f.plots[0].readyAt=f.plots[0].plantedAt+90000;f.plots[0].growthRules=null;f.plots[1].growthRules={...f.plots[1].growthRules,yield:7,xp:13};});
  const prior=x.store.getFarm(a).farm;x.reopen();const f=x.store.getFarm(a).farm;
  assert.deepEqual(f.seeds,prior.seeds);assert.equal(f.seeds[potato],2);assert.equal(f.seeds[multi],2);
  assert.equal(f.plots[0].readyAt,prior.plots[0].readyAt);assert.equal(f.plots[0].growthRules.growthMs,90000);
  assert.equal(f.plots[1].seedId,multi);assert.deepEqual(f.plots[1].growthRules,prior.plots[1].growthRules);assert.equal(f.plots[1].readyAt,prior.plots[1].readyAt);
  x.patchFarm(a,d=>{d.plots[1].growthRules=null;});const recovered=x.store.getFarm(a).farm.plots[1];assert.equal(recovered.growthRules.version,4);assert.equal(recovered.growthRules.growthMs,21600000);assert.equal(recovered.readyAt,prior.plots[1].readyAt);
});

test('actual two-Cookie HTTP paths enforce variant identity, Origin and one committed concurrent planting',async t=>{
  const x=fixture(t),a=x.user(),b=x.user('HTTP另一个盒子'),sa=x.store.createSession(a),sb=x.store.createSession(b);
  const api=createApi({store:x.store,now:x.now,rateLimits:false}),server=createServer((req,res)=>api(req,res));server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${server.address().port}`;t.after(()=>new Promise(done=>server.close(done)));
  async function request(body,token=sa.token,headers={}){const response=await fetch(origin+'/api/farm/action',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(token?{Cookie:'box_session='+token}:{}),...headers},body:JSON.stringify(body)});return {status:response.status,body:await response.json()};}
  assert.equal((await request({action:'buy',seedId:multi,quantity:1},'')).status,401);
  assert.equal((await request({action:'buy',seedId:multi,quantity:1},sa.token,{Origin:'https://other.invalid'})).status,403);
  assert.equal((await request({action:'buy',seedId:multi,cropId:potato,quantity:1})).status,400);
  let r=await request({action:'buy',seedId:multi,quantity:1});assert.equal(r.status,200);assert.equal(r.body.purchase.cost,98);assert.equal(r.body.purchase.seedId,multi);assert.equal(r.body.farm.seeds[multi],1);assert.equal(r.body.farm.seeds[potato],undefined);
  assert.equal((await request({action:'sow',seedId:multi,plot:0},sb.token)).body.code,'SEED_REQUIRED');
  const results=await Promise.all([request({action:'sow',seedId:multi,plot:0}),request({action:'sow',seedId:multi,plot:0})]);assert.deepEqual(results.map(row=>row.status).sort(),[200,409]);assert.equal(results.find(row=>row.status===409).body.code,'PLOT_OCCUPIED');
  const f=x.store.getFarm(a).farm;assert.equal(f.seeds[multi],0);assert.equal(f.plots[0].seedId,multi);assert.equal(f.plots[0].sownToday,1);assert.equal(x.store.getProfile(a).coins,2902);assert.equal(x.store.getProfile(b).coins,3000);
});
