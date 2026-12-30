import test from 'node:test';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createLifeStore} from '../server/life-store.mjs';
import {hashPassword} from '../server/auth.mjs';
import {CROPS,lifeCatalog} from '../server/life-catalog.mjs';
import {FARM_DELIVERY_RULES} from '../server/farm-delivery-catalog.mjs';

const cotton='22000001',strawberry='22000002',orderId='local-niuniu-cotton',taskId='local-farm-first-cotton';
let passwordHash;
async function fixture(t,getLiveActor){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'farm-delivery-')),filename=join(directory,'world.sqlite');
  let time=2000000000000,accountNo=5330000,store;const instances=[];
  const open=()=>{const s=createStore({filename,getLiveActor,now:()=>time,accountNumber:()=>String(++accountNo)});instances.push(s);return s;};store=open();
  passwordHash??=await hashPassword('farm-delivery-fixture-12345');
  function user(name='送货盒子'){const account=store.createUser({name,passwordHash}).account;store.savePosition(account,{scene:'farm',x:512,y:420,visitOwner:''});store.getFarm(account);return account;}
  function inspect(fn){const db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON');try{return fn(db);}finally{db.close();}}
  function patchProfile(account,fn){inspect(db=>{const profile=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile);fn(profile);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),account);});}
  function patchFarm(account,fn){store.getFarm(account);inspect(db=>{const farm=JSON.parse(db.prepare('SELECT data FROM farms WHERE account=?').get(account).data);fn(farm);db.prepare('UPDATE farms SET data=? WHERE account=?').run(JSON.stringify(farm),account);});}
  function raw(account){return inspect(db=>({profile:db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile,farm:db.prepare('SELECT data FROM farms WHERE account=?').get(account).data}));}
  const tables=['users','farms','farm_receipts','farm_delivery_relations','farm_delivery_sales','farm_task_sows','farm_task_claims','farm_task_events','farm_sunlight_drops','farm_water_purchases','mission_progress','mission_receipts'];
  const snapshot=()=>inspect(db=>JSON.stringify(tables.map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()])));
  const sale=(account,batches=1,requestId='delivery-request-0001')=>store.farmDeliveryAction(account,{orderId,batches,requestId});
  function plantFour(account){store.farmAction(account,{action:'buy',cropId:cotton,quantity:4});for(let plot=0;plot<4;plot++)store.farmAction(account,{action:'sow',cropId:cotton,plot});}
  function reopen(){store.close();store=open();return store;}
  t.after(()=>{for(const s of instances)s.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {get store(){return store;},filename,open,user,inspect,patchFarm,patchProfile,raw,snapshot,sale,plantFour,reopen,now:()=>time,advance:ms=>time+=ms};
}

test('cotton observations and two confirmed merchants retain explicit source and local-rule boundaries',()=>{
  const crop=CROPS.find(item=>item.id===cotton);assert.deepEqual([crop.seedPrice,crop.growthMs,crop.yield,crop.expectedYield,crop.xp,crop.sellPrice],[12,180000,10,13,2,1]);
  assert.equal(crop.source.seedSkuRecovered,false);assert.equal(crop.source.seedPriceConfirmedByVideo,true);assert.equal(crop.source.sellPriceConfirmedByVideo,false);assert.equal(crop.economyReconstructed,true);
  const catalog=lifeCatalog();assert.deepEqual(catalog.deliveries.pages.map(page=>page.name),['妞妞小庄','城郊','巴拉布城西','巴拉布城东','马里亚纳']);
  const confirmed=catalog.deliveries.orders.filter(o=>o.source.unitPriceConfirmedByVideo);assert.equal(confirmed.length,2);assert.deepEqual(confirmed.map(o=>[o.id,o.merchantId,o.cropId,o.batchQuantity,o.unitPrice,o.coinsPerBatch]),[[orderId,'nnxz_1',cotton,50,2,100],['local-granny-strawberry','nongse_1',strawberry,40,4,160]]);
  assert.equal(catalog.deliveries.orders[0].source.originalOrderIdRecovered,false);assert.equal(catalog.deliveries.rules.relationGifts,false);assert.equal(catalog.farmTasks[0].source.originalTaskIdRecovered,false);
  const fruit=CROPS.find(item=>item.id===strawberry);assert.deepEqual([fruit.seedPrice,fruit.growthMs,fruit.expectedYield,fruit.yield,fruit.xp],[16,540000,9,9,3]);assert.equal(fruit.source.yieldForecastConfirmedByVideo,true);assert.equal(fruit.source.constantYieldReconstructed,true);assert.equal(fruit.source.observedHarvestYield,9);assert.equal(fruit.source.harvestXpConfirmedByVideo,true);
});

test('new accounts have actual empty inventory and zero merchant favor without preview gifts or seeded orders',async t=>{
  const x=await fixture(t),a=x.user(),before=x.store.getProfile(a),r=x.store.getFarmDeliveries(a);
  assert.deepEqual(r.profile,before);assert.equal(r.delivery.owner.account,a);assert.equal(r.delivery.accessible,true);assert.equal(r.delivery.merchants[0].favor,0);
  assert.equal(r.delivery.orders[0].owned,0);assert.equal(r.delivery.orders[0].shortfall,50);assert.equal(r.delivery.orders[0].maxBatches,0);assert.equal(r.delivery.orders[0].canSell,false);assert.deepEqual(r.delivery.history,[]);
  assert.deepEqual(r.farm.produce,{});assert.deepEqual(before.inventory.items,[]);assert.equal(r.farm.tasks[0].current,0);assert.equal(r.farm.tasks[0].status,'active');
});

test('real cotton crops produce stock for one order and the next order rejects a 46-unit shortfall',async t=>{
  const x=await fixture(t),a=x.user();x.plantFour(a);let r=x.store.getFarm(a);assert.equal(r.profile.coins,2952);assert.equal(r.farm.tasks[0].current,4);assert.equal(r.farm.tasks[0].status,'ready');
  const base=r.farm.plots[0].readyAt;assert.equal(base,x.now()+180000);
  r=x.store.farmAction(a,{action:'water',plot:0});assert.equal(r.farm.water,7);assert.equal(r.farm.magicCrystals,1);assert.equal(r.farm.plots[0].readyAt,base-27000);
  r=x.store.farmAction(a,{action:'sun',plot:0});assert.equal(r.farm.sun,7);assert.equal(r.farm.magicCrystals,2);
  const rejected=x.snapshot();assert.throws(()=>x.store.farmAction(a,{action:'sun',plot:0}),{code:'CARE_ALREADY_DONE'});assert.equal(x.snapshot(),rejected);
  x.advance(180000);for(let plot=0;plot<4;plot++)x.store.farmAction(a,{action:'harvest',plot});assert.equal(x.store.getFarm(a).farm.produce[cotton],43);assert.equal(x.store.getFarm(a).farm.xp,8);
  x.store.farmAction(a,{action:'buy',cropId:cotton});x.store.farmAction(a,{action:'sow',cropId:cotton,plot:0});x.store.farmAction(a,{action:'water',plot:0});x.advance(180000);x.store.farmAction(a,{action:'harvest',plot:0});assert.equal(x.store.getFarm(a).farm.produce[cotton],54);
  const before=x.store.getProfile(a),first=x.sale(a);assert.equal(first.sale.quantity,50);assert.equal(first.sale.coins,100);assert.equal(first.profile.coins,before.coins+100);assert.equal(first.profile.revision,before.revision+1);
  assert.equal(first.farm.produce[cotton],4);assert.equal(first.delivery.merchants[0].favor,1);assert.equal(first.delivery.orders[0].shortfall,46);assert.equal(first.sale.crystals,4);assert.equal(first.farm.magicCrystals,7);assert.equal(first.sale.favorDelta,1);
  const snapshot=x.snapshot();assert.throws(()=>x.sale(a,1,'second-delivery-request'),{code:'DELIVERY_PRODUCE_REQUIRED'});assert.equal(x.snapshot(),snapshot);assert.equal(x.store.getFarmDeliveries(a).delivery.history.length,1);
});

test('batch selection uses real quantities and server unit price, retaining unrelated produce and currencies',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.produce={[cotton]:154,[strawberry]:11};f.magicCrystals=5;});x.patchProfile(a,p=>{p.bankCoins=890;p.inventory.gems.push(['fixture','测试保留']);});
  const before=x.store.getProfile(a),r=x.sale(a,3);assert.equal(r.sale.quantity,150);assert.equal(r.sale.coins,300);assert.equal(r.sale.favorDelta,3);assert.equal(r.farm.produce[cotton],4);assert.equal(r.farm.produce[strawberry],11);
  assert.equal(r.profile.coins,before.coins+300);assert.equal(r.profile.bankCoins,890);assert.deepEqual(r.profile.inventory,before.inventory);assert.equal(r.sale.crystals,12);assert.equal(r.farm.magicCrystals,17);assert.equal(r.delivery.merchants[0].favor,3);
  x.patchFarm(a,f=>{f.produce[cotton]=9999;});assert.equal(x.store.getFarmDeliveries(a).delivery.orders[0].maxBatches,99);
});

test('unowned goods, noninteger batches, unknown orders, unsafe nonces and forged fields cannot alter state',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.produce[cotton]=100;});
  const body={orderId,batches:1,requestId:'strict-delivery-request'};
  for(const extra of [{account:a},{owner:a},{merchantId:'nnxz_1'},{cropId:cotton},{quantity:50},{unitPrice:999},{coins:10000},{crystals:123},{crystalsPerBatch:12},{missionReward:{}},{cost:0},{favor:3},{at:0},{inventory:{}}]){const snap=x.snapshot();assert.throws(()=>x.store.farmDeliveryAction(a,{...body,...extra}),{code:'UNKNOWN_FIELD'});assert.equal(x.snapshot(),snap);}
  for(const batches of [0,-1,1.5,100,NaN,'1'])assert.throws(()=>x.store.farmDeliveryAction(a,{...body,batches}),{code:'INVALID_DELIVERY_BATCHES'});
  for(const requestId of [undefined,'short','space request','控制\u0000号码'])assert.throws(()=>x.store.farmDeliveryAction(a,{...body,requestId}),{code:'INVALID_REQUEST_ID'});
  assert.throws(()=>x.store.farmDeliveryAction(a,{...body,orderId:'__proto__'}),{code:'DELIVERY_ORDER_NOT_FOUND'});const before=x.snapshot();assert.throws(()=>x.sale(a,3),{code:'DELIVERY_PRODUCE_REQUIRED'});assert.equal(x.snapshot(),before);
});

test('delivery requires the authenticated owner farm; a friend visit cannot sell either account stock',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('另一农场');x.patchFarm(a,f=>{f.produce[cotton]=100;});x.patchFarm(b,f=>{f.produce[cotton]=99;});
  x.store.savePosition(a,{scene:'coffee2',x:512,y:400});let before=x.snapshot();assert.equal(x.store.getFarmDeliveries(a).delivery.accessible,false);assert.throws(()=>x.sale(a),{code:'DELIVERY_SCENE_REQUIRED'});assert.equal(x.snapshot(),before);
  x.patchProfile(a,p=>{p.scene='farm';p.visitOwner=b;});before=x.snapshot();assert.equal(x.store.getFarmDeliveries(a).delivery.orders[0].canSell,false);assert.throws(()=>x.sale(a),{code:'DELIVERY_SCENE_REQUIRED'});assert.equal(x.snapshot(),before);
  assert.equal(x.store.getFarm(b).farm.produce[cotton],99);
});

test('persistent request IDs settle once across connections and cannot be reused for another batch count',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.produce[cotton]=100;});const second=x.open(),before=x.store.getProfile(a);
  const replies=await Promise.all([Promise.resolve().then(()=>x.sale(a)),Promise.resolve().then(()=>second.farmDeliveryAction(a,{orderId,batches:1,requestId:'delivery-request-0001'}))]);
  assert.equal(replies.filter(r=>!r.replayed).length,1);assert.equal(replies[0].receiptId,replies[1].receiptId);assert.equal(x.store.getProfile(a).coins,before.coins+100);assert.equal(x.store.getProfile(a).revision,before.revision+1);assert.equal(x.store.getFarm(a).farm.produce[cotton],50);
  const snap=x.snapshot();assert.throws(()=>x.sale(a,2),{code:'DELIVERY_REQUEST_CONFLICT'});assert.equal(x.snapshot(),snap);
  x.store.savePosition(a,{scene:'coffee2',x:512,y:400});const moved=x.store.getProfile(a);assert.equal(x.sale(a).replayed,true);assert.deepEqual(x.sale(a).profile,moved);assert.equal(x.store.getFarmDeliveries(a).delivery.merchants[0].favor,1);
});

test('same nonce and merchant histories remain isolated between actual accounts',async t=>{
  const x=await fixture(t),a=x.user('收购甲'),b=x.user('收购乙');x.patchFarm(a,f=>{f.produce[cotton]=100;});x.patchFarm(b,f=>{f.produce[cotton]=50;});
  const first=x.sale(a),second=x.sale(b);assert.notEqual(first.receiptId,second.receiptId);assert.equal(x.store.getFarmDeliveries(a).delivery.history.length,1);assert.equal(x.store.getFarmDeliveries(b).delivery.history.length,1);
  assert.equal(x.store.getFarm(a).farm.produce[cotton],50);assert.equal(x.store.getFarm(b).farm.produce[cotton],0);assert.equal(x.store.getFarmDeliveries(b).delivery.history[0].id,second.receiptId);
});

test('wallet and profile revision limits roll back crop consumption, favor, nonce and mission receipts together',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.produce[cotton]=100;});
  for(const [patch,code] of [[p=>{p.coins=999999999;},'BALANCE_LIMIT'],[p=>{p.coins=3000;p.revision=Number.MAX_SAFE_INTEGER;},'REVISION_LIMIT']]){x.patchProfile(a,patch);const before=x.snapshot();assert.throws(()=>x.sale(a),{code});assert.equal(x.snapshot(),before);}
  assert.equal(x.store.getFarmDeliveries(a).delivery.merchants[0].favor,0);
});

test('receipt or mission write failures leave no partial delivery or acknowledgement',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.produce[cotton]=100;});
  x.inspect(db=>db.exec("CREATE TRIGGER test_delivery_failure BEFORE INSERT ON farm_delivery_sales BEGIN SELECT RAISE(ABORT,'injected delivery write failure'); END"));let before=x.snapshot();assert.throws(()=>x.sale(a),/injected delivery/);assert.equal(x.snapshot(),before);x.inspect(db=>db.exec('DROP TRIGGER test_delivery_failure'));
  const db=new DatabaseSync(x.filename),one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);db.exec('PRAGMA foreign_keys=ON');
  try{const life=createLifeStore({db,one,run,now:x.now,requireProfile:account=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile),persist:profile=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(profile),profile.account),transaction:fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}},missionHooks:{farmAction:(profile,payload)=>{assert.equal(payload.action,'delivery');const receipt=one('SELECT * FROM farm_delivery_sales WHERE id=? AND account=?',payload.receiptId,profile.account);assert.equal(receipt.quantity,payload.quantity);throw Error('injected mission failure');}}});before=x.snapshot();assert.throws(()=>life.farmDeliveryAction(a,{orderId,batches:1,requestId:'mission-failure-request'}),/injected mission/);assert.equal(x.snapshot(),before);}finally{db.close();}
});

test('merchant favor capacity rejects a transaction without losing crop stock',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.produce[cotton]=100;});x.inspect(db=>db.prepare('INSERT INTO farm_delivery_relations VALUES(?,?,?,?)').run(a,'nnxz_1',FARM_DELIVERY_RULES.maxFavor,x.now()));
  const before=x.snapshot();assert.throws(()=>x.sale(a),{code:'DELIVERY_FAVOR_LIMIT'});assert.equal(x.snapshot(),before);
});

test('orders, inventories, favor and replay receipts survive a real SQLite restart',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.produce[cotton]=104;});const first=x.sale(a),profile=x.store.getProfile(a);x.reopen();
  const state=x.store.getFarmDeliveries(a);assert.equal(state.farm.produce[cotton],54);assert.equal(state.delivery.merchants[0].favor,1);assert.deepEqual(state.delivery.history[0],first.sale);assert.equal(state.farm.magicCrystals,4);assert.deepEqual(x.sale(a).sale,first.sale);assert.deepEqual(state.profile,profile);
  assert.equal(x.sale(a).replayed,true);assert.deepEqual(x.store.getProfile(a),profile);assert.equal(x.sale(a,1,'after-restart-new-request').farm.produce[cotton],4);
});

test('existing cotton plant times and old harvest/care rules survive catalog changes and restart',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.xp=17;f.seeds[cotton]=7;f.produce[cotton]=54;Object.assign(f.plots[0],{cropId:cotton,plantedAt:x.now()-1000,readyAt:x.now()+89000,watered:false,sunned:false});delete f.plots[0].growthRules;});
  const old=x.raw(a),before=JSON.parse(old.farm);x.reopen();let r=x.store.getFarm(a);assert.equal(r.farm.plots[0].readyAt,before.plots[0].readyAt);assert.equal(r.farm.plots[0].plantedAt,before.plots[0].plantedAt);assert.equal(r.farm.seeds[cotton],7);assert.equal(r.farm.produce[cotton],54);assert.equal(r.farm.xp,17);assert.equal(x.raw(a).profile,old.profile);
  assert.deepEqual([r.farm.plots[0].growthRules.version,r.farm.plots[0].growthRules.growthMs,r.farm.plots[0].growthRules.yield,r.farm.plots[0].growthRules.xp],[1,90000,2,8]);
  r=x.store.farmAction(a,{action:'water',plot:0});assert.equal(r.farm.plots[0].readyAt,before.plots[0].readyAt-13500);x.advance(90000);r=x.store.farmAction(a,{action:'harvest',plot:0});assert.equal(r.harvest.quantity,3);assert.equal(r.harvest.xp,8);assert.equal(r.farm.xp,25);assert.equal(r.farm.produce[cotton],57);
  r=x.store.farmAction(a,{action:'sow',cropId:cotton,plot:0});assert.equal(r.farm.plots[0].readyAt,x.now()+180000);assert.equal(r.farm.plots[0].growthRules.yield,10);assert.equal(r.farm.plots[0].growthRules.version,2);
});

test('ordinary cotton sales use the declared local one-coin rule and do not increase NPC favor',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.produce[cotton]=14;});const r=x.store.farmAction(a,{action:'sell',cropId:cotton,quantity:14});
  assert.equal(r.sale.coins,14);assert.equal(r.profile.coins,3014);assert.equal(r.farm.produce[cotton],0);assert.equal(x.store.getFarmDeliveries(a).delivery.merchants[0].favor,0);assert.deepEqual(x.store.getFarmDeliveries(a).delivery.history,[]);
});

test('intro task counts only four committed identified owner-farm cotton sowings and claims real XP/coins once',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('另一任务盒子');assert.throws(()=>x.store.farmAction(a,{action:'claimTask',taskId}),{code:'FARM_TASK_INCOMPLETE'});
  x.store.farmAction(a,{action:'buy',cropId:strawberry});x.store.farmAction(a,{action:'sow',cropId:strawberry,plot:0});assert.equal(x.store.getFarm(a).farm.tasks[0].current,0);x.advance(CROPS.find(row=>row.id===strawberry).growthMs);x.store.farmAction(a,{action:'harvest',plot:0});x.plantFour(a);
  const before=x.store.getProfile(a),xp=x.store.getFarm(a).farm.xp,r=x.store.farmAction(a,{action:'claimTask',taskId});assert.deepEqual(r.reward,{xp:4,coins:20});assert.equal(r.profile.coins,before.coins+20);assert.equal(r.profile.revision,before.revision+1);assert.equal(r.farm.xp,xp+4);assert.equal(r.farm.tasks[0].status,'claimed');
  let snap=x.snapshot();assert.throws(()=>x.store.farmAction(a,{action:'claimTask',taskId}),{code:'FARM_TASK_ALREADY_CLAIMED'});assert.equal(x.snapshot(),snap);assert.throws(()=>x.store.farmAction(b,{action:'claimTask',taskId}),{code:'FARM_TASK_INCOMPLETE'});
  x.reopen();snap=x.snapshot();assert.equal(x.store.getFarm(a).farm.tasks[0].status,'claimed');assert.throws(()=>x.store.farmAction(a,{action:'claimTask',taskId}),{code:'FARM_TASK_ALREADY_CLAIMED'});assert.equal(x.snapshot(),snap);
});

test('intro task ignores demonstration/client counters and old unidentified receipts and enforces scene/owner',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user();
  x.inspect(db=>{for(let i=0;i<4;i++)db.prepare('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)').run('fixture-old-sow-'+i,a,a,'sow',0,'{}',x.now()-1);});assert.equal(x.store.getFarm(a).farm.tasks[0].current,0);
  const before=x.snapshot();for(const extra of [{current:4},{xp:4},{coins:20},{owner:b},{quantity:4},{reward:{coins:20}}])assert.throws(()=>x.store.farmAction(a,{action:'claimTask',taskId,...extra}),{code:'UNKNOWN_FIELD'});assert.equal(x.snapshot(),before);
  x.store.savePosition(a,{scene:'coffee2',x:512,y:400});x.plantFour(a);assert.equal(x.store.getFarm(a).farm.tasks[0].current,0);assert.throws(()=>x.store.farmAction(a,{action:'claimTask',taskId}),{code:'FARM_TASK_SCENE'});
  x.patchProfile(a,p=>{p.scene='farm';p.visitOwner=b;});assert.throws(()=>x.store.farmAction(a,{action:'claimTask',taskId}),{code:'FARM_TASK_SCENE'});
});

test('failed sow/task payout cannot persist progress or consume the one-time claim',async t=>{
  const x=await fixture(t),a=x.user();x.store.farmAction(a,{action:'buy',cropId:cotton,quantity:4});x.patchProfile(a,p=>{p.revision=Number.MAX_SAFE_INTEGER;});let before=x.snapshot();assert.throws(()=>x.store.farmAction(a,{action:'sow',cropId:cotton,plot:0}),{code:'REVISION_LIMIT'});assert.equal(x.snapshot(),before);
  x.patchProfile(a,p=>{p.revision=0;});for(let plot=0;plot<4;plot++)x.store.farmAction(a,{action:'sow',cropId:cotton,plot});x.patchProfile(a,p=>{p.coins=999999999;});before=x.snapshot();assert.throws(()=>x.store.farmAction(a,{action:'claimTask',taskId}),{code:'BALANCE_LIMIT'});assert.equal(x.snapshot(),before);
  x.patchProfile(a,p=>{p.coins=3000;});assert.equal(x.store.farmAction(a,{action:'claimTask',taskId}).farm.tasks[0].status,'claimed');
});

test('adding delivery/progress tables does not rewrite an existing profile/farm or mark historical work complete',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.xp=44;f.produce[cotton]=71;f.water=2;f.sun=3;f.resourceAt=x.now();});const before=x.raw(a);x.store.close();
  x.inspect(db=>db.exec('DROP TABLE farm_task_claims; DROP TABLE farm_task_sows; DROP TABLE farm_delivery_sales; DROP TABLE farm_delivery_relations;'));
  x.reopen();assert.deepEqual(x.raw(a),before);const r=x.store.getFarmDeliveries(a);assert.equal(r.farm.produce[cotton],71);assert.equal(r.delivery.merchants[0].favor,0);assert.equal(r.farm.tasks[0].current,0);assert.equal(r.farm.water,2);assert.equal(r.farm.sun,3);
});

test('granny strawberry order consumes forty at four coins and preserves independent merchant favor',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.produce[strawberry]=53;f.produce[cotton]=200;});
  x.sale(a,4);
  const r=x.store.farmDeliveryAction(a,{orderId:'local-granny-strawberry',batches:1,requestId:'granny-strawberry-request'});assert.equal(r.sale.quantity,40);assert.equal(r.sale.coins,160);assert.equal(r.profile.coins,3560);assert.equal(r.farm.produce[strawberry],13);
  assert.equal(r.sale.crystals,6);assert.equal(r.farm.magicCrystals,22);assert.match(r.message,/食神奶奶好感增加 1/);
  const order=r.delivery.orders.find(item=>item.merchantId==='nongse_1');assert.equal(order.shortfall,27);assert.equal(order.canSell,false);assert.equal(r.delivery.merchants.find(item=>item.id==='nongse_1').favor,1);assert.equal(r.delivery.merchants.find(item=>item.id==='nnxz_1').favor,4);
  const snap=x.snapshot();assert.throws(()=>x.store.farmDeliveryAction(a,{orderId:'local-granny-strawberry',batches:1,requestId:'granny-second-request'}),{code:'DELIVERY_PRODUCE_REQUIRED'});assert.equal(x.snapshot(),snap);
});

test('one-order ledger schema upgrades to two orders without changing old sales, nonce, wallet or inventory',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.produce[cotton]=100;f.produce[strawberry]=40;});const receipt=x.sale(a).receiptId,before=x.snapshot();
  x.inspect(db=>{const rows=db.prepare('SELECT * FROM farm_delivery_sales').all();db.exec('DROP TABLE farm_delivery_sales; CREATE TABLE farm_delivery_sales(id TEXT PRIMARY KEY REFERENCES farm_receipts(id),account TEXT NOT NULL REFERENCES users(account),request_id TEXT NOT NULL,order_id TEXT NOT NULL,merchant_id TEXT NOT NULL,crop_id TEXT NOT NULL,batches INTEGER NOT NULL CHECK(batches BETWEEN 1 AND 99),quantity INTEGER NOT NULL CHECK(quantity=batches*50),unit_price INTEGER NOT NULL CHECK(unit_price=2),coins INTEGER NOT NULL CHECK(coins=quantity*unit_price),favor_delta INTEGER NOT NULL,favor_before INTEGER NOT NULL,favor_after INTEGER NOT NULL,created_at INTEGER NOT NULL,UNIQUE(account,request_id)) STRICT;');for(const row of rows)db.prepare('INSERT INTO farm_delivery_sales VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(...['id','account','request_id','order_id','merchant_id','crop_id','batches','quantity','unit_price','coins','favor_delta','favor_before','favor_after','created_at'].map(key=>row[key]));});
  x.reopen();assert.equal(x.snapshot(),before);assert.equal(x.sale(a).receiptId,receipt);assert.equal(x.sale(a).replayed,true);
  const next=x.store.farmDeliveryAction(a,{orderId:'local-granny-strawberry',batches:1,requestId:'after-ledger-upgrade'});assert.equal(next.sale.coins,160);assert.equal(next.farm.produce[strawberry],0);
});

test('pre-update strawberry plant retains its forty-five-second care snapshot while new plant uses nine minutes',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.seeds[strawberry]=1;Object.assign(f.plots[0],{cropId:strawberry,plantedAt:x.now(),readyAt:x.now()+45000,watered:false,sunned:false});delete f.plots[0].growthRules;});
  x.reopen();let r=x.store.getFarm(a);assert.equal(r.farm.plots[0].growthRules.growthMs,45000);assert.equal(r.farm.plots[0].readyAt,x.now()+45000);
  r=x.store.farmAction(a,{action:'water',plot:0});assert.equal(r.farm.plots[0].readyAt,x.now()+38250);x.advance(38250);r=x.store.farmAction(a,{action:'harvest',plot:0});assert.deepEqual(r.harvest,{cropId:strawberry,quantity:3,xp:5});
  r=x.store.farmAction(a,{action:'sow',cropId:strawberry,plot:0});assert.equal(r.farm.plots[0].growthRules.growthMs,540000);assert.equal(r.farm.plots[0].readyAt,x.now()+540000);
});

test('new strawberry snapshot uses observed nine produce and three XP without adding forecast or care bonuses',async t=>{
  const x=await fixture(t),a=x.user();x.store.farmAction(a,{action:'buy',cropId:strawberry});let r=x.store.farmAction(a,{action:'sow',cropId:strawberry,plot:0});
  const rules=r.farm.plots[0].growthRules;assert.deepEqual([rules.version,rules.yield,rules.xp,rules.careYieldBonus,rules.careWaterYieldBonus,rules.careSunYieldBonus],[3,9,3,0,0,0]);
  // The current balance table gives new strawberry crops 4% per care event (9 min × .92).
  assert.equal(rules.careReduction,0.04);
  x.store.farmAction(a,{action:'water',plot:0});r=x.store.farmAction(a,{action:'sun',plot:0});assert.equal(r.farm.plots[0].readyAt,x.now()+496800);assert.equal(r.farm.magicCrystals,2);
  x.reopen();x.advance(496800);r=x.store.farmAction(a,{action:'harvest',plot:0});assert.deepEqual(r.harvest,{cropId:strawberry,quantity:9,xp:3});assert.equal(r.farm.produce[strawberry],9);assert.equal(r.farm.xp,3);
});

test('existing nine-minute strawberry snapshot keeps its earlier two-produce five-XP rules across restart',async t=>{
  const x=await fixture(t),a=x.user(),rules={version:2,growthMs:540000,yield:2,xp:5,careReduction:0.15,careYieldBonus:1,careWaterYieldBonus:1,careSunYieldBonus:1};
  x.patchFarm(a,f=>Object.assign(f.plots[0],{cropId:strawberry,plantedAt:x.now()-1000,readyAt:x.now()+539000,watered:false,sunned:false,growthRules:rules}));
  const before=x.raw(a);x.reopen();let r=x.store.getFarm(a);assert.deepEqual(r.farm.plots[0].growthRules,rules);assert.equal(r.farm.plots[0].readyAt,x.now()+539000);assert.equal(x.raw(a).profile,before.profile);
  x.store.farmAction(a,{action:'water',plot:0});x.store.farmAction(a,{action:'sun',plot:0});x.advance(540000);r=x.store.farmAction(a,{action:'harvest',plot:0});assert.deepEqual(r.harvest,{cropId:strawberry,quantity:4,xp:5});assert.equal(r.farm.produce[strawberry],4);
});

test('送货水晶达到上限时整笔回滚，旧收据按原记录重放，不补发水晶',async t=>{
  const x=await fixture(t),a=x.user(),limit=lifeCatalog().rules.maxCrystals;
  x.patchFarm(a,f=>{f.produce[cotton]=100;f.magicCrystals=limit-4;});
  const before=x.snapshot();assert.throws(()=>x.sale(a,2),{code:'CRYSTAL_CAPACITY'});assert.equal(x.snapshot(),before);
  const sale=x.sale(a);assert.equal(sale.farm.magicCrystals,limit);
  assert.deepEqual(x.sale(a).sale,sale.sale);assert.equal(x.sale(a).farm.magicCrystals,limit);
  x.inspect(db=>db.prepare("UPDATE farm_receipts SET crystal_delta=0,detail=json_remove(detail,'$.sale.crystals') WHERE id=?").run(sale.receiptId));
  x.patchFarm(a,f=>{f.magicCrystals=limit-4;});
  const old=x.sale(a);assert.equal(old.replayed,true);assert.equal(old.sale.crystals,0);
  assert.equal(old.delivery.history[0].crystals,0);assert.equal(old.farm.magicCrystals,limit-4);
});

test('保留原有二十九单，克拉妈妈收气球草，旺福大叔收三种产品且高于普通卖价',()=>{
  const {deliveries:d,farmMarketPages,crops}=lifeCatalog();
  assert.equal(d.merchants.length,15);assert.equal(d.orders.length,36);
  const listed=new Set(farmMarketPages.flat());
  const buyable=crops.filter(c=>listed.has(c.id)).map(c=>c.id);
  assert.deepEqual(d.orders.slice(0,29).map(o=>o.cropId).sort(),buyable.sort());
  for(const page of d.pages)assert.ok(d.merchants.filter(m=>m.pageId===page.id).length>=2);
  assert.equal(new Set(d.orders.map(o=>o.id)).size,d.orders.length);
  assert.deepEqual(d.orders.slice(29).map(row=>[row.merchantId,row.cropId]),[
    ['kela','22000024'],['wangfu','22000025'],['wangfu','22000016'],['wangfu','22000023'],['panda','22000026'],
    ['panda-guest','22000033'],['panda-guest','22000034']]);
  for(const order of d.orders.slice(2)){
    assert.equal(order.source.unitPriceConfirmedByVideo,false);
    const warehouse=crops.find(c=>c.id===order.cropId).sellPrice;
    if(order.cropId==='22000025'){
      // 两份已有配送合约以旧仓价 5 为基数。仓库改价不能改写专属配送回执。
      assert.equal(warehouse,1);
      assert.equal(order.unitPrice,5+(order.merchantId==='wangfu'?2:1));
      assert.ok(order.unitPrice>warehouse);
    }else assert.equal(order.unitPrice,warehouse+(order.merchantId==='wangfu'?2:1));
    assert.equal(order.coinsPerBatch,order.batchQuantity*order.unitPrice);
    assert.equal(d.merchants.find(m=>m.id===order.merchantId).source.pageConfirmedByVideo,false);
  }
});

test('累计旧好感按真实商户解锁，不能越级、跨账号或伪造等级；全部订单扣相应库存并可重放',async t=>{
  const x=await fixture(t,account=>({scene:'farm',server:1,owner:account})),a=x.user(),b=x.user('另一个农场');
  const {orders}=lifeCatalog().deliveries;
  const order=orders[2],body={orderId:order.id,batches:1,requestId:'route-first-sale'};
  x.patchFarm(a,f=>{for(const row of orders)f.produce[row.cropId]=row.batchQuantity*36;});
  x.inspect(db=>{
    const put=db.prepare('INSERT INTO farm_delivery_relations VALUES(?,?,?,?)');
    put.run(a,'nnxz_1',1,x.now());put.run(a,'nongse_1',1,x.now());
    put.run(a,'ghost',800,x.now());put.run(b,'nnxz_1',40,x.now());
  });
  const view=()=>x.store.getFarmDeliveries(a).delivery;
  assert.equal(view().totalFavor,2);assert.equal(view().orders[2].maxBatches,0);assert.equal(view().merchants[2].remaining,9);
  assert.equal(view().orders[2].shortfall,0);assert.equal(view().orders[2].canSell,false);
  const snap=x.snapshot();assert.throws(()=>x.store.farmDeliveryAction(a,body),{code:'DELIVERY_MERCHANT_LOCKED'});
  for(const extra of [{totalFavor:40},{unlocked:true},{requiredFavor:0}])assert.throws(()=>x.store.farmDeliveryAction(a,{...body,...extra}),{code:'UNKNOWN_FIELD'});
  assert.equal(x.snapshot(),snap);
  const threshold=x.sale(a,3);assert.equal(threshold.delivery.totalFavor,5);assert.match(threshold.message,/新解锁：食神奶奶/);
  assert.equal(threshold.delivery.merchants[2].unlocked,false);assert.equal(threshold.delivery.orders[2].canSell,false);
  const rest=x.sale(a,25,'route-open-rest');assert.equal(rest.delivery.totalFavor,30);assert.match(rest.message,/咪咪美人鱼/);
  assert.deepEqual(view().merchants.filter(m=>!m.unlocked).map(m=>m.id),['kela','wangfu','panda-guest']);
  const sell=(orderId,batches)=>x.store.farmDeliveryAction(a,{orderId,batches,requestId:randomUUID()});
  const unlock=sell('local-granny-strawberry',9);
  assert.match(unlock.message,/新解锁：克拉妈妈/);assert.ok(unlock.delivery.orders[2].canSell);
  const first=x.store.farmDeliveryAction(a,body);assert.equal(first.delivery.totalFavor,40);
  x.reopen();assert.deepEqual(x.store.farmDeliveryAction(a,body).sale,first.sale);
  assert.equal(view().totalFavor,40);assert.equal(view().merchants.find(m=>m.id==='wangfu').remaining,17);
  const full=sell('guide-kela-24',17);assert.match(full.message,/旺福大叔/);
  assert.deepEqual(full.delivery.merchants.filter(m=>!m.unlocked).map(m=>m.id),['panda-guest']);
  const context=x.store.createSession(a);
  x.store.savePosition(a,{scene:'farm',server:1,visitOwner:a});
  assert.equal(x.store.getFarmDeliveries(b).delivery.totalFavor,40);
  assert.equal(x.store.getFarmDeliveries(b).delivery.merchants[2].unlocked,false);
  let prev=full;
  for(const row of orders.slice(2)){
    const args={orderId:row.id,batches:2,requestId:'test-'+row.id};
    const r=x.store.farmDeliveryAction(a,args,context);assert.equal(r.sale.merchantId,row.merchantId);
    assert.equal(r.farm.produce[row.cropId],prev.farm.produce[row.cropId]-2*row.batchQuantity);
    assert.equal(r.profile.coins,prev.profile.coins+2*row.coinsPerBatch);
    assert.equal(r.farm.magicCrystals,prev.farm.magicCrystals+2*row.crystalsPerBatch);
    assert.equal(r.delivery.totalFavor,prev.delivery.totalFavor+2);assert.equal(r.sale.favorDelta,2);
    assert.deepEqual(x.store.farmDeliveryAction(a,args).sale,r.sale);prev=r;
  }
  assert.ok(prev.delivery.merchants.every(m=>m.unlocked&&m.remaining===0));
  const before=x.snapshot();
  for(const col of ["merchant_id='nnxz_1'","crop_id='22000001'","quantity=1,coins=unit_price","unit_price=1,coins=quantity"])
    assert.throws(()=>x.inspect(db=>db.prepare('UPDATE farm_delivery_sales SET '+col+' WHERE id=?').run(first.sale.id)),/constraint/i);
  assert.equal(x.snapshot(),before);
  x.reopen();assert.deepEqual(view().history,prev.delivery.history);
});

test('从两订单版账本升级，保留已有收据及好感，不重复迁移也不改变余额',async t=>{
  const x=await fixture(t),a=x.user();x.patchFarm(a,f=>{f.produce[cotton]=200;f.produce[strawberry]=40;f.produce['22000025']=10;});
  x.sale(a,4);const args={orderId:'local-granny-strawberry',batches:1,requestId:'old-granny-strawberry'};
  const old=x.store.farmDeliveryAction(a,args),before=x.snapshot();
  x.inspect(db=>db.exec(`CREATE TABLE previous AS SELECT * FROM farm_delivery_sales;
    DROP TABLE farm_delivery_sales;
    CREATE TABLE farm_delivery_sales(
       id TEXT PRIMARY KEY REFERENCES farm_receipts(id),account TEXT NOT NULL REFERENCES users(account),
       request_id TEXT NOT NULL,order_id TEXT NOT NULL CHECK(order_id IN('local-niuniu-cotton','local-granny-strawberry')),merchant_id TEXT NOT NULL,crop_id TEXT NOT NULL,
       batches INTEGER NOT NULL, quantity INTEGER NOT NULL CHECK(quantity=batches*CASE order_id WHEN 'local-niuniu-cotton' THEN 50 ELSE 40 END),
       unit_price INTEGER NOT NULL,coins INTEGER NOT NULL,favor_delta INTEGER NOT NULL,favor_before INTEGER NOT NULL,favor_after INTEGER NOT NULL,created_at INTEGER NOT NULL,
       UNIQUE(account,request_id)) STRICT;
    INSERT INTO farm_delivery_sales SELECT * FROM previous; DROP TABLE previous;`));
  x.reopen();assert.deepEqual(x.snapshot(),before);
  assert.deepEqual(x.store.farmDeliveryAction(a,args).sale,old.sale);
  const next=x.store.farmDeliveryAction(a,{orderId:'route-kela-25',batches:1,requestId:'route-after-upgrade'});
  assert.equal(next.delivery.totalFavor,6);assert.equal(next.sale.coins,60);
  x.reopen();assert.deepEqual(x.store.getFarmDeliveries(a).delivery.history,next.delivery.history);
});

test('旧收购地图只迁一次。保留奶奶和已解锁的克拉妈妈，不凭总好感介绍旺福大叔',async t=>{
  const x=await fixture(t),a=x.user('老农场'),b=x.user('小田');
  for(const id of [a,b])x.patchFarm(id,f=>{f.produce[cotton]=1500;f.produce[strawberry]=40;});
  const sale=x.sale(a,30),view=id=>x.store.getFarmDeliveries(id).delivery;
  const before=x.snapshot();
  x.inspect(db=>{
    // A saved pre-introduction ledger, with its own database constraint name.
    const old=db.prepare("SELECT sql FROM sqlite_master WHERE name='farm_delivery_sales'").get().sql
      .replace('farm_delivery_sales','earlier_sales').replace('delivery_catalog_v6','delivery_catalog_v3');
    db.exec(old+'; INSERT INTO earlier_sales SELECT * FROM farm_delivery_sales; DROP TABLE farm_delivery_sales; ALTER TABLE earlier_sales RENAME TO farm_delivery_sales');
  });
  x.reopen();
  assert.equal(x.snapshot(),before);
  const m=(id,key)=>view(id).merchants.find(m=>m.id===key);
  assert.equal(m(a,'nongse_1').unlocked,true);assert.equal(m(a,'kela').legacyAccess,true);
  assert.equal(m(a,'wangfu').unlocked,false);
  assert.equal(m(b,'nongse_1').legacyAccess,true);assert.equal(m(b,'kela').unlocked,false);
  assert.deepEqual(x.sale(a,30).sale,sale.sale);
  assert.equal(x.store.farmDeliveryAction(b,{orderId:'local-granny-strawberry',batches:1,requestId:randomUUID()}).sale.coins,160);
  const c=x.user('新农场');x.reopen();
  assert.equal(m(c,'nongse_1').unlocked,false);assert.equal(m(c,'kela').unlocked,false);
  assert.equal(m(b,'nongse_1').legacyAccess,true);assert.equal(m(a,'kela').legacyAccess,true);
});

test('介绍前一批和最后一批分开结算，重试不能越过介绍人，旺福订单失败整笔回滚',async t=>{
  const x=await fixture(t),a=x.user('小红花');
  x.patchFarm(a,f=>{f.produce={22000001:200,22000002:400,22000024:864,22000025:10};});
  const send=(orderId,batches,requestId=randomUUID())=>x.store.farmDeliveryAction(a,{orderId,batches,requestId});
  for(const [from,target,name,threshold,next] of [
    ['local-niuniu-cotton','nongse_1','小妞',4,'local-granny-strawberry'],
    ['local-granny-strawberry','kela','食神奶奶',10,'guide-kela-24'],
    ['guide-kela-24','wangfu','克拉妈妈',18,'guide-wangfu-25']]){
    const before=send(from,threshold-1);
    const m=before.delivery.merchants.find(m=>m.id===target);
    assert.equal(m.introducerName,name);assert.equal(m.remaining,1);assert.equal(m.unlocked,false);
    assert.doesNotMatch(before.message,new RegExp(m.name));
    const snap=x.snapshot();assert.throws(()=>send(next,1),{code:'DELIVERY_MERCHANT_LOCKED'});assert.equal(x.snapshot(),snap);
    const req=randomUUID(),r=send(from,1,req);
    assert.match(r.message,new RegExp(m.name));assert.equal(r.delivery.merchants.find(m=>m.id===target).unlocked,true);
    assert.deepEqual(send(from,1,req).sale,r.sale);
  }
  const req=randomUUID(),snap=x.snapshot();
  x.inspect(db=>db.exec("CREATE TRIGGER fail_introduction BEFORE INSERT ON farm_delivery_sales BEGIN SELECT RAISE(ABORT,'no sale'); END"));
  assert.throws(()=>send('guide-wangfu-25',1,req),/no sale/);assert.equal(snap,x.snapshot());
  x.inspect(db=>db.exec('DROP TRIGGER fail_introduction'));
  assert.equal(send('guide-wangfu-25',1,req).sale.coins,70);
});

test('升级城郊收购表保留第四版的介绍进度，不给新农场额外开通奶奶或克拉妈妈',async t=>{
  const x=await fixture(t),a=x.user();
  x.patchFarm(a,f=>{f.produce[cotton]=150;f.produce[22000026]=12;});x.sale(a,3);
  const before=x.snapshot();
  x.inspect(db=>{
    const old=db.prepare("SELECT sql FROM sqlite_master WHERE name='farm_delivery_sales'").get().sql
      .replace('farm_delivery_sales','prior_orders').replace('delivery_catalog_v6','delivery_catalog_v4')
      .replace(/ OR \(order_id='(?:guide-panda-26|local-panda-guest-3[34])'[^)]+\)/g,'');
    assert.ok(!old.includes('guide-panda-26'));
    db.exec(old+'; INSERT INTO prior_orders SELECT * FROM farm_delivery_sales; DROP TABLE farm_delivery_sales; ALTER TABLE prior_orders RENAME TO farm_delivery_sales');
  });
  x.reopen();assert.equal(x.snapshot(),before);
  const view=x.store.getFarmDeliveries(a).delivery;
  assert.equal(view.merchants.find(m=>m.id==='nongse_1').remaining,1);
  assert.equal(view.merchants.find(m=>m.id==='kela').remaining,10);
  const cmd={orderId:'guide-panda-26',batches:1,requestId:randomUUID()};
  const sale=x.store.farmDeliveryAction(a,cmd);assert.equal(sale.sale.coins,36);
  assert.equal(sale.delivery.merchants.find(m=>m.id==='nongse_1').remaining,1);
  x.reopen();assert.deepEqual(x.store.farmDeliveryAction(a,cmd).sale,sale.sale);
});
