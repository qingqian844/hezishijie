import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {defaultProfile} from '../server/store.mjs';
import {createLifeStore} from '../server/life-store.mjs';
import {lifeCatalog,LIFE_RULES} from '../server/life-catalog.mjs';
import {createBoxCrystalStore} from '../server/box-crystal-store.mjs';
import {createSeason} from '../server/sports-season.mjs';
import {SPORTS_TEAMS} from '../server/sports-store.mjs';

const a='7734001',b='7734002',stars='22000026',pudding='22000033',moon='22000034';
const panda='guide-panda-26',sweet='local-panda-guest-33',crescent='local-panda-guest-34';
const bill=(orderId,batches=1)=>({orderId,batches,requestId:randomUUID()});
const merchant=(r,id='panda-guest')=>r.delivery.merchants.find(m=>m.id===id);
const order=(r,id=sweet)=>r.delivery.orders.find(o=>o.id===id);

function farm(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT;'+
    'CREATE TABLE sports_members(account TEXT PRIMARY KEY,team TEXT NOT NULL,joined INTEGER NOT NULL) STRICT;');
  const one=(s,...args)=>db.prepare(s).get(...args),run=(s,...args)=>db.prepare(s).run(...args);
  let time=Date.parse('2026-07-18T02:00:00Z'),life;
  const now=()=>time,live=new Map(),ctx=id=>({sessionId:'session-'+id});
  const requireProfile=id=>JSON.parse(one('SELECT profile FROM users WHERE account=?',id).profile);
  const persist=p=>{p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);};
  const getLiveActor=(id,c)=>live.get(id)?.sessionId===c?.sessionId?live.get(id):null;
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}
  }
  const season=createSeason(db,SPORTS_TEAMS,db.prepare('SELECT team,joined FROM sports_members WHERE account=?'));
  const options={db,one,run,transaction,now,getLiveActor,requireProfile,persist,season};
  const wallet=createBoxCrystalStore(options);
  const open=()=>life=createLifeStore({...options,...wallet});
  open();
  for(const id of [a,b]){
    run('INSERT INTO users VALUES(?,?)',id,JSON.stringify({...defaultProfile(id,'小苗'),scene:'farm',visitOwner:id,server:1}));
    live.set(id,{...ctx(id),owner:id,scene:'farm',server:1});
    life.getFarm(id);
  }
  function fill(fields,id=a){
    const data=JSON.parse(one('SELECT data FROM farms WHERE account=?',id).data);
    run('UPDATE farms SET data=? WHERE account=?',JSON.stringify({...data,...fields}),id);
  }
  const view=(id=a)=>life.getFarmDeliveries(id);
  const sell=(body,id=a,c=ctx(id))=>life.farmDeliveryAction(id,body,c);
  const act=body=>life.farmAction(a,body,ctx(a));
  const change=(fields,id=a)=>persist({...requireProfile(id),...fields});
  const snapshot=()=>JSON.stringify(['users','farms','farm_receipts','farm_delivery_sales','farm_delivery_relations',
    'farm_delivery_legacy','sports_rings','sports_wings'].map(k=>db.prepare('SELECT * FROM '+k+' ORDER BY rowid').all()));
  function reject(code,...args){
    const before=snapshot();assert.throws(()=>sell(...args),{code});assert.equal(snapshot(),before);
  }
  return {db,one,run,view,sell,reject,act,open,fill,change,now,live,snapshot,tick:ms=>time+=ms};
}

test('城郊 · 新顾客只认 Panda 神的好感，保留原有第一位、普通商人和每种作物的价格',t=>{
  const {view,sell,fill,reject,snapshot}=farm(t),{deliveries,crops}=lifeCatalog();
  assert.equal(deliveries.merchants.length,15);assert.equal(deliveries.orders.length,36);
  const guest=merchant(view());
  assert.deepEqual([guest.name,guest.pageId,guest.special,guest.reconstructed,guest.introducedBy,guest.introducerName,
    guest.requiredFavor,guest.introducerFavor,guest.remaining,guest.unlocked],['城郊特殊顾客','suburb',true,true,'panda','Panda神',1,0,1,false]);
  assert.equal(guest.source.identityRecovered,false);
  for(const [id,crop,price] of [[sweet,pudding,112],[crescent,moon,115]]){
    const o=order(view(),id);
    assert.equal(o.source.productAssignmentConfirmed,false);
    assert.deepEqual([o.cropId,o.batchQuantity,o.unitPrice,o.coinsPerBatch,o.crystalsPerBatch],[crop,2,price,price*2,0]);
    assert.equal(o.unitPrice,crops.find(c=>c.id===crop).sellPrice+1);
  }
  fill({produce:{22000001:1500,[stars]:12,[pudding]:4}});
  fill({produce:{[stars]:12,[pudding]:4}},b);
  const ordinary=sell(bill('local-niuniu-cotton',30));
  assert.equal(ordinary.delivery.totalFavor,30);
  for(const id of ['agua','qidada','panda'])assert.equal(merchant(ordinary,id).unlocked,true);
  assert.equal(merchant(ordinary).unlocked,false);assert.equal(order(ordinary).canSell,false);
  assert.equal(order(ordinary).maxBatches,0);assert.doesNotMatch(ordinary.message,/城郊特殊顾客/);
  const give=bill(panda),next=bill(sweet,2);
  assert.equal(merchant(sell(give,b)).unlocked,true);
  reject('DELIVERY_MERCHANT_LOCKED',next);
  for(const extra of [{favor:1},{owner:b},{unitPrice:1},{introducedBy:'panda'},{coins:999},{unlocked:true}])
    reject('UNKNOWN_FIELD',{...next,...extra});
  const first=sell(give);
  assert.match(first.message,/城郊特殊顾客/);assert.equal(first.sale.coins,36);
  assert.equal(merchant(first).introducerFavor,1);assert.equal(merchant(first).remaining,0);
  assert.equal(order(first).maxBatches,2);assert.equal(first.delivery.history.length,2);
  const before=snapshot();
  assert.deepEqual(sell(give).sale,first.sale);assert.equal(merchant(view()).favor,0);
  assert.equal(snapshot(),before);
  const done=sell(next);
  assert.equal(done.sale.coins,448);assert.equal(merchant(done).favor,2);
  assert.equal(merchant(done).introducerFavor,1);assert.equal(merchant(view(b)).favor,0);
  assert.equal(view(b).farm.produce[pudding],4);
});

test('城郊 · 满天星研究和白粉换种后播种交货，红紫配方各收一株，介绍不扣种子或另收花粉',t=>{
  const {view,act,tick,now,sell,fill,reject}=farm(t);
  fill({xp:LIFE_RULES.xpLevels[6],magicCrystals:6,produce:{22000016:2,22000002:1},pollen:{white:1,red:1,purple:1}});
  const research=act({action:'startStarStudy',studyVersion:1,requestId:randomUUID()}).farm.starStudy;
  assert.equal(research.readyAt-now(),1800000);
  tick(1800000);
  const ready=act({action:'exchangeStarSeeds',studyVersion:1,studyId:research.id,round:0,requestId:randomUUID()});
  assert.equal(ready.farm.seeds[stars],6);
  function grow(seedId,plot,quantity){
    const planted=act({action:'sow',seedId,plot}).farm.plots[plot];
    tick(planted.readyAt-now());
    assert.equal(act({action:'harvest',plot,cropId:planted.cropId,plantedAt:planted.plantedAt}).harvest.quantity,quantity);
  }
  grow(stars,0,12);
  const delivery=sell(bill(panda));
  assert.equal(merchant(delivery).unlocked,true);assert.equal(delivery.farm.seeds[stars],5);
  assert.equal(order(delivery).shortfall,2);
  for(const [i,id,crop] of [[0,sweet,pudding],[1,crescent,moon]]){
    const plan=view().farm.seedCenter.cards[i];
    assert.equal(plan.phase,'idle');assert.equal(plan.seedId,crop);
    const params={studyVersion:1,recipeId:plan.recipeId,quoteHash:plan.quoteHash,server:1,confirmed:true};
    const study=act({...params,action:'startSeedStudy',requestId:randomUUID()}).farm.seedCenter.cards[i];
    tick(study.readyAt-now());
    const paid=act({...params,action:'exchangeStudiedSeeds',studyId:study.id,round:0,requestId:randomUUID()});
    assert.equal(paid.farm.seeds[crop],1);
    reject('DELIVERY_PRODUCE_REQUIRED',bill(id));
    grow(crop,i+1,2);
    const before=view(),got=sell(bill(id));
    assert.equal(got.sale.quantity,2);assert.equal(got.sale.crystals,0);
    assert.doesNotMatch(got.message,/魔法水晶/);
    assert.equal(got.profile.coins,before.profile.coins+got.sale.coins);
    assert.equal(got.farm.produce[crop],0);assert.equal(got.farm.magicCrystals,before.farm.magicCrystals);
    assert.deepEqual(got.farm.seeds,before.farm.seeds);assert.deepEqual(got.farm.pollen,before.farm.pollen);
    assert.deepEqual(got.farm.seedCenter,before.farm.seedCenter);
  }
  assert.equal(merchant(view()).favor,2);
});

test('城郊 · 访客、失联、换站未同步、缺货、重发和历史原单按本人分开',t=>{
  const {view,sell,fill,change,live,reject,snapshot,open}=farm(t);
  fill({produce:{[stars]:12,[pudding]:3,[moon]:1}});
  sell(bill(panda));
  const cmd=bill(sweet);
  change({visitOwner:b});assert.equal(order(view()).canSell,false);
  reject('DELIVERY_SCENE_REQUIRED',cmd);
  change({visitOwner:a});
  reject('DELIVERY_ROOM',cmd,a,{sessionId:'closed'});
  for(const diff of [{server:2},{owner:b},{scene:'1'},{teamId:'elsewhere'}]){
    const here=live.get(a);
    live.set(a,{...here,...diff});reject('DELIVERY_ROOM',cmd);live.set(a,here);
  }
  change({server:8});reject('DELIVERY_ROOM',cmd);
  live.get(a).server=8;
  for(const batches of [0,100,1.1,'1'])reject('INVALID_DELIVERY_BATCHES',{...cmd,batches});
  assert.equal(order(view(),crescent).shortfall,1);
  reject('DELIVERY_PRODUCE_REQUIRED',bill(crescent));
  reject('DELIVERY_PRODUCE_REQUIRED',bill(sweet,2));
  fill({magicCrystals:LIFE_RULES.maxCrystals});
  const first=sell(cmd);
  assert.equal(first.farm.produce[pudding],1);assert.equal(first.farm.magicCrystals,LIFE_RULES.maxCrystals);
  assert.equal(first.delivery.history[0].requestId,cmd.requestId);
  assert.equal(first.delivery.history[0].crystals,0);assert.equal(first.delivery.history.length,2);
  reject('DELIVERY_PRODUCE_REQUIRED',bill(sweet));
  reject('DELIVERY_REQUEST_CONFLICT',{...cmd,orderId:crescent});
  reject('DELIVERY_REQUEST_CONFLICT',{...cmd,batches:2});
  reject('DELIVERY_MERCHANT_LOCKED',cmd,b);
  change({scene:'1',visitOwner:'',server:3,coins:12});live.delete(a);open();
  const before=snapshot(),r=sell(cmd);
  assert.equal(r.replayed,true);assert.deepEqual(r.sale,first.sale);assert.equal(r.profile.coins,12);
  assert.equal(r.delivery.accessible,false);assert.equal(merchant(r).favor,1);
  assert.equal(snapshot(),before);
});

test('城郊 · 第五版只迁订单约束，Panda 神好感和同刻收据保序，不回补旧资格',t=>{
  const {db,run,one,view,sell,fill,open,reject,snapshot}=farm(t);
  fill({produce:{[stars]:12,22000001:150,[moon]:2,[pudding]:2}});
  const prior=bill(panda),old=sell(prior);
  sell(bill('local-niuniu-cotton',3));
  const schema=()=>one("SELECT sql FROM sqlite_master WHERE name='farm_delivery_sales'").sql;
  const previous=schema().replace('farm_delivery_sales','before_guest').replace('delivery_catalog_v6','delivery_catalog_v5')
    .replace(/ OR \(order_id='local-panda-guest-3[34]'[^)]+\)/g,'');
  assert.match(previous,/delivery_catalog_v5/);assert.doesNotMatch(previous,/panda-guest/);
  db.exec(previous+'; INSERT INTO before_guest SELECT * FROM farm_delivery_sales ORDER BY rowid; '+
    'DROP TABLE farm_delivery_sales; ALTER TABLE before_guest RENAME TO farm_delivery_sales;');
  const legacy=snapshot(),pending=view().delivery.history;
  open();assert.match(schema(),/delivery_catalog_v6/);assert.equal(snapshot(),legacy);
  assert.deepEqual(view().delivery.history,pending);
  assert.deepEqual(sell(prior).sale,old.sale);assert.equal(snapshot(),legacy);
  assert.equal(merchant(view()).unlocked,true);assert.equal(merchant(view(b)).unlocked,false);
  for(const id of [a,b]){
    assert.equal(merchant(view(id),'nongse_1').unlocked,false);
    assert.equal(merchant(view(id),'kela').unlocked,false);
    assert.equal(merchant(view(id),'wangfu').unlocked,false);
  }
  reject('DELIVERY_MERCHANT_LOCKED',bill(crescent),b);
  const cmd=bill(crescent),sale=sell(cmd).sale;
  assert.equal(sale.coins,230);
  for(const patch of ["merchant_id='panda'","crop_id='22000033'","unit_price=112,coins=224","batches=2"])
    assert.throws(()=>run('UPDATE farm_delivery_sales SET '+patch+' WHERE id=?',sale.id),/constraint/i);
  const latest=snapshot();open();assert.deepEqual(sell(cmd).sale,sale);assert.equal(snapshot(),latest);
  assert.ok(one("SELECT sql FROM sqlite_master WHERE name='farm_delivery_history'"));
  assert.equal(one('PRAGMA foreign_key_check'),undefined);
});

test('城郊 · 入账故障不挂空单或提前解锁，正常货款只走团结圈圈，不发勇气之翼',t=>{
  const {db,run,one,view,sell,fill,tick,now,snapshot}=farm(t);
  run('INSERT INTO sports_members VALUES(?,?,?)',a,SPORTS_TEAMS[0].id,now()-1000);
  fill({produce:{[stars]:12,[pudding]:4,[moon]:2}});
  const give=bill(panda),cmd=bill(sweet,2);
  const failWrite=(body,table,when)=>{
    const before=snapshot();
    db.exec('CREATE TRIGGER no_write BEFORE '+when+' ON '+table+" BEGIN SELECT RAISE(ABORT,'failed delivery'); END");
    assert.throws(()=>sell(body),/failed delivery/);
    db.exec('DROP TRIGGER no_write');
    assert.equal(snapshot(),before);
  };
  failWrite(give,'farm_delivery_sales','INSERT');
  assert.equal(merchant(view()).unlocked,false);
  assert.equal(sell(give).sale.sports.amount,36);
  failWrite(cmd,'farms','UPDATE');
  assert.equal(merchant(view()).favor,0);
  const [first,again]=[sell(cmd),sell(cmd)];
  assert.equal(first.replayed,false);assert.equal(again.replayed,true);assert.deepEqual(again.sale,first.sale);
  assert.equal(first.sale.sports.source,first.receiptId);assert.equal(first.sale.sports.amount,448);
  assert.equal(first.sale.sports.total,484);assert.equal(first.sale.sports.plays,2);
  assert.equal(one('SELECT count(*) AS n FROM sports_rings').n,2);
  tick(3*86400000);
  const tuesday=view().farm.pollen.wings;
  assert.equal(tuesday.total,0);assert.equal(tuesday.plays,0);
  const late=sell(bill(crescent));assert.equal(late.sale.sports,undefined);
  assert.deepEqual(sell(cmd).sale,first.sale);
  assert.equal(one('SELECT count(*) AS n FROM sports_rings').n,2);
  assert.equal(one('SELECT count(*) AS n FROM sports_wings').n,0);
  assert.deepEqual(view().farm.pollen.wings,tuesday);
});
