import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtempSync,rmSync} from 'node:fs';
import {createStore} from '../server/store.mjs';
import {lifeCatalog} from '../server/life-catalog.mjs';

const catalogue=lifeCatalog(),all=catalogue.farmSupplies;
const row=id=>all.find(r=>r.id===id);
const buy=(supplyId,quantity=1)=>({action:'buySupply',supplyId,requestId:randomUUID(),currency:row(supplyId).currency,unitPrice:row(supplyId).price,quantity});
const use=(supplyId,{id:plot,plantedAt,cropId})=>({action:'applySupply',requestId:randomUUID(),supplyId,plot,plantedAt,cropId});
const claim=()=>({action:'claimSupplies',requestId:randomUUID()});
const wear=supplyId=>({action:'setLandscape',supplyId,requestId:randomUUID()});
const day=86400000;

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'box-farm-items-')),filename=join(dir,'test.sqlite');
  let time=1900000000000;
  const open=()=>createStore({filename,now:()=>time});let store=open();
  const db=new DatabaseSync(filename);
  t.after(()=>{db.close();store.close();rmSync(dir,{recursive:true,force:true});});
  const create=name=>{
    const {account}=store.createUser({name,passwordHash:'scrypt$fixture'});
    store.savePosition(account,{scene:'farm',x:512,y:420,visitOwner:''});store.getFarm(account);
    return account;
  };
  const a=create('采收'),b=create('好友');
  const act=(body,user=a)=>store.farmAction(user,body);
  const read=(user=a)=>store.getFarm(user).farm;
  const exchange=quantity=>store.exchangeBoxCrystals(a,{requestId:randomUUID(),quantity,coinsPerCrystal:1000});
  const coins=n=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(n,a);
  const level=(xp=100)=>db.prepare("UPDATE farms SET data=json_set(data,'$.xp',?) WHERE account=?").run(xp,a);
  const stock=()=>read().supplies.stock;
  const balance=()=>store.getBoxCrystals(a).boxCrystals.balance;
  const snapshot=()=>JSON.stringify(['users','farms','farm_receipts','farm_sowing_days','farm_sow_thaws','farm_planting_clocks','farm_breeding','box_crystal_shop_receipts','box_crystal_wallets'].map(s=>db.prepare('SELECT * FROM '+s).all()));
  const reject=(input,code,user=a)=>{
    const before=snapshot();
    assert.throws(()=>act(input,user),{code});assert.equal(snapshot(),before,code+' must not write');
  };
  function plant(cropId='22000001',plot=0){
    act({action:'buy',cropId,quantity:1});act({action:'sow',plot,cropId});return read().plots[plot];
  }
  return {a,b,act,read,level,db,reject,balance,stock,exchange,coins,plant,snapshot,get store(){return store;},
    reopen(){store.close();store=open();},advance(ms){time+=ms;},get time(){return time;}};
}

test('supply pages preserve the four durations, 30-day leases, nutrient bottle and coin reagent without duplicating a seed',()=>{
  assert.deepEqual(all.filter(x=>x.days&&x.price).map(x=>[x.days,x.price,x.currency]),Array(4).fill([30,99,'crystals']));
  assert.deepEqual(all.filter(x=>x.days&&!x.price).map(x=>[x.id,x.days,x.price,x.currency,x.exchangeOnly]),[['christmas',1,null,null,true]]);
  assert.deepEqual(all.filter(x=>x.minutes&&x.price).map(x=>[x.minutes,x.price]),[[15,8],[60,29],[180,79],[360,149]]);
  assert.equal(row('food').price,19);
  assert.equal(row('fusion').price,50);assert.equal(row('fusion').currency,'coins');
  assert.equal(all.length,new Set(all.map(i=>i.id)).size);assert.ok(!all.some(item=>catalogue.seeds.some(s=>s.id===item.id)));
});

test('farm level five grants the trial once on demand; retry after restart and reject a changed request or another scene',t=>{
  const x=fixture(t),ticket=claim();x.reject(ticket,'FARM_TRIAL_LEVEL');x.level();
  assert.deepEqual(x.stock(),{});const result=x.act(ticket);
  assert.deepEqual(result.farm.supplies.stock,{speed:10,'free-speed':1,'free-food':1,food:1});
  x.reopen();const before=x.snapshot(),again=x.act(ticket);assert.equal(again.replayed,true);
  assert.equal(again.receiptId,result.receiptId);assert.equal(x.snapshot(),before);
  x.reject(claim(),'FARM_TRIAL_CLAIMED');x.reject({...buy('speed'),requestId:ticket.requestId},'FARM_SUPPLY_CONFLICT');
  x.reject({...ticket,owner:x.b},'UNKNOWN_FIELD');
  x.db.prepare("UPDATE users SET profile=json_set(profile,'$.visitOwner',?) WHERE account=?").run(x.a,x.b);
  x.reject(buy('fusion'),'FARM_SUPPLY_SCENE',x.b);
  x.reject(use('speed',x.plant()),'FARM_SUPPLY_SCENE',x.b);
  x.store.savePosition(x.a,{scene:'1',x:500,y:400,visitOwner:''});x.reject(buy('fusion'),'FARM_SUPPLY_SCENE');
});

test('four rapid uses on four beds cost four doses; each plant keeps its real XP, yield, care, sow counter and original snapshot',t=>{
  const x=fixture(t);x.level(160);x.act(claim());
  for(const [i,id] of ['22000016','22000016','22000026','22000017'].entries()){
    const plot=x.plant(id,i),intent=use('speed',plot);
    assert.ok(plot.readyAt-x.time<=900000);
    const reply=x.act(intent);
    assert.equal(reply.supply.minutes,15);assert.equal(reply.supply.removedMs,plot.readyAt-x.time);
    const ripe=reply.farm.plots[i];assert.equal(ripe.ready,true);assert.equal(ripe.readyAt,x.time);
    assert.deepEqual(ripe.growthRules,plot.growthRules);assert.equal(ripe.watered,false);
    x.reject({...intent,requestId:randomUUID()},'CROP_ALREADY_READY');
    const result=x.act({action:'harvest',plot:i});assert.equal(result.harvest.quantity,plot.growthRules.yield);
    assert.equal(result.harvest.xp,plot.growthRules.xp);assert.equal(result.farm.plots[i].sowRemaining,9);
    const replay=x.act(intent);assert.equal(replay.replayed,true);assert.equal(replay.farm.plots[i].cropId,null);
    assert.equal(replay.farm.supplies.stock.speed,9-i);
  }
  assert.equal(x.read().magicCrystals,0);
});

test('a bag cannot be spent on stale planting identities; nutrition is separate from magic and clears on harvest and removal',t=>{
  const x=fixture(t);x.level();x.coins(50000);x.exchange(19);x.act(claim());x.act(buy('food'));const plant=x.plant(),first=use('food',plant);
  x.reject({...first,plot:5},'PLOT_LOCKED');x.reject({...first,plot:1},'FARM_PLANT_CHANGED');
  x.reject({...first,plantedAt:'0'},'FARM_SUPPLY_TARGET');
  x.reject({...first,jobId:randomUUID()},'FARM_SUPPLY_TARGET');
  x.reject({...first,bonus:900},'UNKNOWN_FIELD');
  const result=x.act(first);assert.equal(result.supply.bonus,2);assert.equal(result.farm.plots[0].boostBonus,0);
  x.reject(use('food',plant),'FARM_SUPPLY_FED');
  x.act({action:'water',plot:0});
  x.act(use('speed',plant));
  const picked=x.act({action:'harvest',plot:0});
  assert.equal(picked.harvest.quantity,13);assert.equal(picked.harvest.foodBonus,2);
  x.advance(1);const next=x.plant();assert.equal(next.foodBonus,undefined);
  x.reject(use('speed',plant),'FARM_PLANT_CHANGED');
  x.reject(use('free-food',next),'FARM_SUPPLY_TARGET');x.act(use('food',next));
  x.act({action:'remove',plot:0,cropId:next.cropId,plantedAt:next.plantedAt});
  assert.equal(x.read().plots[0].foodBonus,undefined);assert.equal(x.read().magicCrystals,1);
});

test('charge crystals once for a stack; replay uses the latest supply and wallet, not old inventory',t=>{
  const x=fixture(t);x.coins(100000);x.exchange(40);
  const before=x.store.getProfile(x.a).coins,ticket=buy('speed',3),r=x.act(ticket);
  assert.equal(r.supply.cost,24);assert.equal(r.boxCrystals.balance,16);assert.equal(r.supply.walletReceipt.crystalsSpent,24);
  assert.equal(x.stock().speed,3);assert.equal(x.store.getProfile(x.a).coins,before);
  x.act(use('speed',x.plant()));x.act(buy('speed'));
  x.reopen();const prev=x.snapshot(),replay=x.act(ticket);
  assert.equal(replay.receiptId,r.receiptId);assert.equal(replay.boxCrystals.balance,8);assert.equal(replay.farm.supplies.stock.speed,3);
  assert.equal(x.snapshot(),prev);
  x.reject({...ticket,quantity:2},'FARM_SUPPLY_CONFLICT');
  assert.throws(()=>x.store.exchangeBoxCrystals(x.a,{requestId:ticket.requestId,quantity:1,coinsPerCrystal:1000}),{code:'BOX_CRYSTAL_REQUEST_REUSED'});
  x.reject(buy('food'),'BOX_CRYSTAL_INSUFFICIENT');
  x.reject({...buy('speed'),unitPrice:1},'FARM_SUPPLY_PRICE');
  x.reject({...buy('speed'),currency:'coins'},'FARM_SUPPLY_PRICE');
  x.reject(buy('free-speed'),'FARM_SUPPLY_PRICE');
  for(const q of [0,1.01,-1,100,'2',null])x.reject(buy('fusion',q),'INVALID_QUANTITY');
  x.reject({...ticket,requestId:'a'},'FARM_SUPPLY_REQUEST');
  x.reject({...ticket,supplyId:'__proto__',requestId:randomUUID()},'FARM_SUPPLY_UNKNOWN');
  x.reject({...ticket,action:['buySupply']},'INVALID_FARM_ACTION');
  x.reject({...ticket,price:0},'UNKNOWN_FIELD');
});

test('a failed save rolls back inventory AND crystal debit; the same ID can safely be retried',t=>{
  const x=fixture(t);x.coins(100000);x.exchange(99);const req=buy('snow'),before=x.snapshot();
  x.db.exec("CREATE TRIGGER simulate_failure BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'fixture save failure'); END;");
  assert.throws(()=>x.act(req),/fixture save failure/);assert.equal(x.snapshot(),before);
  x.db.exec('DROP TRIGGER simulate_failure');x.act(req);assert.equal(x.balance(),0);assert.equal(x.read().supplies.leases.snow,x.time+30*day);
});

test('lease purchase does not equip; explicit change visible to friends, extension stacks and expiration restores default',t=>{
  const x=fixture(t);x.coins(2000000);x.exchange(1800);
  x.reject(buy('park',2),'INVALID_QUANTITY');x.reject(wear('park'),'FARM_LANDSCAPE_EXPIRED');
  const sold=x.act(buy('park'));assert.equal(sold.farm.supplies.active,null);assert.equal(sold.supply.expiresAt,x.time+30*day);
  const wearing=wear('park');x.act(wearing);x.advance(5*day);
  const renewed=x.act(buy('park'));assert.equal(renewed.supply.expiresAt,x.time+55*day);
  assert.deepEqual(x.store.getFarm(x.b,x.a).farm.supplies,{active:'park',expiresAt:x.time+55*day});
  x.reopen();assert.equal(x.read().supplies.active,'park');x.act(wear('default'));
  assert.equal(x.act(wearing).farm.supplies.active,null);
  x.act(wear('park'));x.advance(55*day);assert.deepEqual(x.read().supplies.leases,{});assert.equal(x.read().supplies.active,null);
  x.reject(wear('park'),'FARM_LANDSCAPE_EXPIRED');
  for(let i=0;i<12;i++)x.act(buy('snow'));
  x.reject(buy('snow'),'FARM_SUPPLY_LEASE_LIMIT');
});

test('coins fund the pink bottle, not crystals; finish only a paid, active, owned breeding job once; use normal collection',t=>{
  const x=fixture(t),purchase=buy('fusion',2);
  const result=x.act(purchase);assert.equal(result.profile.coins,2900);assert.equal(result.supply.remaining,2);
  assert.equal(x.act(purchase).profile.coins,2900);assert.equal(x.balance(),0);
  const apply=jobId=>({action:'applySupply',supplyId:'fusion',jobId,requestId:randomUUID()});
  x.reject(apply(randomUUID()),'FARM_SUPPLY_JOB_CHANGED');
  x.reject(use('fusion',x.plant()),'FARM_SUPPLY_JOB');
  x.act({action:'water',plot:0});x.act({action:'sun',plot:0});x.act({action:'closeWater'});
  x.act({action:'buy',cropId:'22000002',quantity:2});
  const {id:recipeId,pricingVersion,quoteHash,coinFee}=catalogue.recipes[0],before=x.store.getProfile(x.a).coins;
  const {breeding}=x.act({action:'breed',recipeId,pricingVersion,quoteHash,requestId:randomUUID()});
  assert.equal(x.store.getProfile(x.a).coins,before-coinFee);
  assert.equal(x.read().magicCrystals,0);assert.equal(x.read().seeds['22000002'],0);
  x.act(buy('fusion'),x.b);x.reject(apply(breeding.id),'FARM_SUPPLY_JOB_CHANGED',x.b);
  const request=apply(breeding.id),done=x.act(request);assert.equal(done.farm.breeding[0].ready,true);
  assert.equal(done.farm.seeds['22000003'],undefined);
  assert.equal(x.act(request).supply.remaining,1);x.reject(apply(breeding.id),'FARM_SUPPLY_JOB_CHANGED');
  assert.equal(x.act({action:'collectBreed',jobId:breeding.id}).farm.seeds['22000003'],2);
  x.reject(apply(breeding.id),'FARM_SUPPLY_JOB_CHANGED');
});

function spendSlot(x,plot=0,leaveLast=false){
  for(let i=0;i<10;i++){
    const {cropId,plantedAt}=x.plant('22000001',plot);
    if(i<9||!leaveLast)x.act({action:'remove',plot,cropId,plantedAt});
  }
}
function thawDose(x,plot=0){
  const farm=x.read();
  return {action:'applySupply',requestId:randomUUID(),supplyId:'free-food',plot,
    day:farm.sowing.day,sownToday:farm.plots[plot].sownToday};
}
test('免费营养剂只能解冻耗尽的空种植盆，重开、跨天及迟到的旧操作不多给',t=>{
  const x=fixture(t);x.level();x.act(claim());spendSlot(x,0,true);
  const dose=thawDose(x),p=x.read().plots[0];
  x.reject(dose,'FARM_THAW_OCCUPIED');x.reject(use('free-food',p),'FARM_SUPPLY_TARGET');
  x.reject({...dose,cropId:p.cropId},'FARM_SUPPLY_TARGET');
  x.reject({...dose,sowRemaining:1},'UNKNOWN_FIELD');
  x.act({action:'remove',plot:0,cropId:p.cropId,plantedAt:p.plantedAt});
  x.reject({...dose,day:'1999-01-01'},'FARM_THAW_CHANGED');
  x.reject({...dose,sownToday:9},'FARM_THAW_CHANGED');
  x.reject({...dose,plot:5},'PLOT_LOCKED');x.reject(thawDose(x,1),'FARM_THAW_AVAILABLE');
  x.db.prepare(`UPDATE farms SET data=json_set(data,'$.supplies.stock."free-food"',3) WHERE account=?`).run(x.a);
  const r=x.act(dose);
  assert.equal(r.supply.sowRemaining,1);assert.equal(r.supply.remaining,2);
  assert.equal(r.farm.plots[0].sownToday,10);
  assert.equal(r.farm.plots[1].sowRemaining,10);
  x.reopen();assert.equal(x.read().plots[0].sowRemaining,1);
  assert.equal(x.act(dose).replayed,true);x.reject({...dose,requestId:randomUUID()},'FARM_THAW_AVAILABLE');
  const next=x.plant();assert.equal(next.sownToday,11);assert.equal(next.sowRemaining,0);
  x.act({action:'remove',plot:0,cropId:next.cropId,plantedAt:next.plantedAt});
  x.reject({...dose,requestId:randomUUID()},'FARM_THAW_CHANGED');
  assert.equal(x.act(dose).farm.plots[0].sowRemaining,0);
  x.act({action:'buy',cropId:'22000001',quantity:1});
  x.reject({action:'sow',plot:0,cropId:'22000001'},'FARM_SOW_DAILY_LIMIT');
  const second=thawDose(x);assert.equal(x.act(second).supply.remaining,1);
  x.reopen();assert.equal(x.read().plots[0].sownToday,11);assert.equal(x.read().plots[0].sowRemaining,1);
  x.advance(x.read().sowing.nextResetAt-x.time);
  x.reject({...second,requestId:randomUUID()},'FARM_THAW_CHANGED');
  assert.equal(x.act(second).farm.plots[0].sowRemaining,10);
  assert.equal(x.stock()['free-food'],1);assert.equal(x.read().plots[0].sownToday,0);
});
test('免费生长剂按三分钟扣减，临近成熟不倒推，已发的旧版药效仍可核对',t=>{
  const x=fixture(t);x.level();x.act(claim());const p=x.plant('22000002'),dose=use('free-speed',p);
  const result=x.act(dose);assert.equal(result.supply.minutes,3);assert.equal(result.supply.removedMs,180000);
  assert.equal(result.farm.plots[0].readyAt,p.readyAt-180000);
  assert.equal(x.act(dose).replayed,true);assert.equal(x.stock()['free-speed'],0);
  const y=fixture(t);y.level();y.act(claim());const last=y.plant();y.advance(170000);
  assert.equal(y.act(use('free-speed',last)).supply.removedMs,10000);
  // Original server receipts use the canonical SUPPLY_ACTIONS field order.
  const old={action:'applySupply',requestId:randomUUID(),supplyId:'free-food',plot:0,cropId:last.cropId,plantedAt:last.plantedAt};
  y.db.prepare('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)').run(randomUUID(),y.a,y.a,old.action,0,
    JSON.stringify({requestId:old.requestId,supply:{intent:old,plot:0,cropId:last.cropId,plantedAt:last.plantedAt,bonus:1,remaining:0}}),y.time);
  const receipt=y.act(old);assert.equal(receipt.replayed,true);assert.equal(receipt.supply.bonus,1);
  assert.equal(receipt.farm.plots[0].sowRemaining,9);
});
test('保存失败同时回滚解冻、库存与回执',t=>{
  const x=fixture(t);x.level();x.act(claim());spendSlot(x);
  const dose=thawDose(x),before=x.snapshot();
  x.db.exec("CREATE TRIGGER refuse_thaw BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'interrupted'); END");
  assert.throws(()=>x.act(dose),/interrupted/);assert.equal(x.snapshot(),before);
  x.db.exec('DROP TRIGGER refuse_thaw');
  assert.equal(x.act(dose).farm.plots[0].sowRemaining,1);assert.equal(x.stock()['free-food'],0);
});
