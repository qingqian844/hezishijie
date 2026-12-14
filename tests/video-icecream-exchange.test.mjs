import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {resolve,sep,join} from 'node:path';
import {createStore} from '../server/store.mjs';
import {GARAGE_CAPACITY,ICE_CREAM_CARS} from '../server/garage-catalog.mjs';
import {GARAGE_WORKSHOP_RULES} from '../server/garage-workshop-catalog.mjs';
import {FARM_SEEDS,LIFE_RULES} from '../server/life-catalog.mjs';

const crop='22000049',command=({id,energy,scoops})=>({action:'exchangeCar',carId:id,energy,scoops});
const [plain,cone,fruit,cream,special]=ICE_CREAM_CARS.map(command);
const rejects=(fn,code)=>assert.throws(fn,e=>e.code===code);
function garage(t){
 const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
 const dir=mkdtempSync(join(root,'ice-cars-')),file=join(dir,'world.sqlite');
 let next=6100000,time=Date.UTC(2026,10,10,2),store;
 const reopen=()=>{store?.close();store=createStore({filename:file,now:()=>time,accountNumber:()=>String(++next)});};
 reopen();
 const control=new DatabaseSync(file);
 t.after(()=>{
  control.close();store.close();assert.ok(resolve(dir).startsWith(root+sep));
  rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:100});
 });
 const player=name=>store.createUser({name,passwordHash:'scrypt$summer-racing-fixture'}).account;
 const me=player('小车手'),friend=player('夏日好友');
 function scene(scene,owner=me){store.savePosition(me,{server:1,scene,visitOwner:owner});}
 function action(body){return store.garageAction(me,body);}
 function setFarm(scoops=0){
  store.getFarm(me);
  control.prepare("UPDATE farms SET data=json_set(data,'$.xp',?,'$.produce.22000049',?) WHERE account=?").run(LIFE_RULES.xpLevels[8],scoops,me);
 }
 function starter(){scene('garage');return action({action:'claimStarter'}).garage;}
 const snapshot=()=>JSON.stringify(['users','garage_state','claims','farms'].map(table=>control.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()));
 return {get s(){return store;},reopen,me,friend,control,scene,action,setFarm,starter,snapshot,advance:ms=>time+=ms};
}
test('five source ids, named original illustrations, explicit local terms and a single capacity limit',()=>{
 assert.equal(ICE_CREAM_CARS.length,5);assert.equal(GARAGE_CAPACITY,GARAGE_WORKSHOP_RULES.maxCars);
 assert.deepEqual(ICE_CREAM_CARS.map(o=>[o.energy,o.scoops]),[[1000,0],[0,2],[0,4],[0,6],[0,8]]);
 for(const [index,o] of ICE_CREAM_CARS.entries()){
  assert.equal(o.id,String(41000099+index));assert.ok(Object.isFrozen(o));
  const svg=readFileSync(new URL('../public'+o.image,import.meta.url),'utf8');
  assert.ok(svg.includes(o.name));assert.doesNotMatch(svg,/<script|<foreignObject|<image|onload=/i);
 }
});
test('no farm is created from garage views; the energy car keeps the equipped starter and survives reopen without another charge',t=>{
 const g=garage(t),first=g.starter(),before=g.s.getProfile(g.me);
 assert.deepEqual(first.iceCream,{scoops:0,farmLevel:1,seedLevel:9});
 assert.equal(g.control.prepare('SELECT count(*) AS n FROM farms').get().n,0);
 assert.equal(g.s.iceCreamStock,undefined);
 const pay=g.action(plain);
 assert.equal(pay.exchange.replayed,false);assert.equal(pay.garage.energy,4000);
 assert.equal(pay.profile.coins,before.coins);assert.deepEqual(pay.profile.inventory,before.inventory);
 assert.equal(pay.garage.selectedCarId,first.selectedCarId);assert.equal(pay.garage.cars.length,2);
 g.reopen();const old=g.snapshot(),again=g.action(plain);
 assert.equal(again.exchange.replayed,true);assert.equal(again.exchange.car.instanceId,pay.exchange.car.instanceId);
 assert.equal(old,g.snapshot());assert.equal(g.control.prepare('SELECT count(*) AS n FROM farms').get().n,0);
 const id=pay.exchange.car.instanceId;
 const drive=g.action({action:'selectCar',instanceId:id});
 assert.equal(drive.garage.selectedCarId,id);
 const start=g.action({action:'train',instanceId:id,mode:'basic'});g.advance(60001);
 const trained=g.action({action:'finishTraining',trainingId:start.training.trainingId});
 assert.equal(trained.garage.cars[1].xp,20);assert.equal(trained.garage.cars[0].xp,0);
 const race=g.action({action:'startRace',instanceId:id,mode:'solo'});
 assert.equal(race.garage.race.racers[0].name,'冰淇淋');
});
test('real harvest debits produce, not seeds, invalidates a prior sale quote and never projects farm balances to friends',t=>{
 const g=garage(t);g.starter();g.setFarm();g.scene('farm');
 const seed=FARM_SEEDS.find(row=>row.id===crop);
 g.control.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(seed.seedPrice*3,g.me);
 const farm=body=>g.s.farmAction(g.me,body).farm;
 farm({action:'buy',cropId:crop,quantity:2});
 const plot=farm({action:'sow',plot:0,cropId:crop}).plots[0];
 g.advance(seed.growthMs+100);
 const harvest=farm({action:'harvest',plot:0,cropId:crop,plantedAt:plot.plantedAt});
 assert.ok(harvest.produce[crop]>=cone.scoops);assert.equal(harvest.seeds[crop],1);
 const before=harvest.saleAllQuote.quoteHash;
 g.scene('garage');
 const paid=g.action(cone);assert.equal(paid.garage.energy,5000);
 const stock=g.s.getFarm(g.me).farm;
 assert.equal(stock.produce[crop],harvest.produce[crop]-cone.scoops);
 assert.equal(stock.seeds[crop],1);assert.equal(stock.magicCrystals,harvest.magicCrystals);
 assert.notEqual(stock.saleAllQuote.quoteHash,before);
 const req=g.s.requestFriend(g.me,g.friend).request;g.s.respondFriend(g.friend,req.id,'accept');
 const view=g.s.getGarage(g.friend,g.me);
 assert.equal(view.garage.iceCream,undefined);assert.equal(view.garage.cars[1].image,ICE_CREAM_CARS[1].image);
 assert.equal(view.garage.cars[1].series,'冰淇淋系列');assert.equal(view.garage.readOnly,true);
 g.scene('farm');
 rejects(()=>farm({action:'sellAll',requestId:'stale-sale-123',quoteHash:before}),'FARM_SALE_CHANGED');
});
test('scene, ownership, materials, model and price guards reject writes before either inventory changes',t=>{
 const g=garage(t);g.scene('garage');
 rejects(()=>g.action(plain),'GARAGE_GIFT_REQUIRED');
 g.starter();g.setFarm(1);
 let old=g.snapshot();
 for(const body of [{...plain,energy:0},{...fruit,scoops:1},{...fruit,carId:41000101},{...fruit,carId:'appleCar'},{...fruit,carId:'__proto__'},{...cone,scoops:'2'}]){
  rejects(()=>g.action(body),'GARAGE_EXCHANGE_TERMS');
 }
 for(const key of ['owner','image','price','account','coins','instanceId','quantity']){
  rejects(()=>g.action({...plain,[key]:0}),'GARAGE_FIELDS');
 }
 rejects(()=>g.action(cone),'GARAGE_SCOOPS_REQUIRED');assert.equal(g.snapshot(),old);
 g.scene('garage',g.friend);rejects(()=>g.action(plain),'GARAGE_EXCHANGE_SCENE');
 g.scene('farm');rejects(()=>g.action(plain),'GARAGE_EXCHANGE_SCENE');
 g.scene('garage');
 g.control.prepare("UPDATE garage_state SET data=json_set(data,'$.energy',10) WHERE account=?").run(g.me);
 old=g.snapshot();rejects(()=>g.action(plain),'GARAGE_ENERGY_REQUIRED');assert.equal(g.snapshot(),old);
});
test('all dessert models are separate instances and an interrupted garage write rolls back the farm debit',t=>{
 const g=garage(t),first=g.starter();g.setFarm(20);
 const old=g.snapshot();
 g.control.exec("CREATE TRIGGER noGarageWrites BEFORE UPDATE ON garage_state BEGIN SELECT RAISE(ABORT,'test rollback'); END");
 assert.throws(()=>g.action(special),/test rollback/);assert.equal(g.snapshot(),old);
 g.control.exec('DROP TRIGGER noGarageWrites');
 for(const offer of [cream,special,fruit,cone])assert.equal(g.action(offer).exchange.replayed,false);
 const row=g.action(plain).garage;
 assert.equal(row.iceCream.scoops,0);assert.equal(row.cars.length,6);
 assert.equal(row.selectedCarId,first.selectedCarId);
 assert.equal(new Set(row.cars.map(car=>car.instanceId)).size,6);
 assert.equal(new Set(row.cars.map(car=>car.image)).size,6);
 assert.equal(g.action(special).exchange.replayed,true);
});
test('exchange respects a busy training slot and the workshop capacity',t=>{
 const g=garage(t),car=g.starter().cars[0];g.setFarm(10);
 const data=JSON.parse(g.control.prepare('SELECT data FROM garage_state WHERE account=?').get(g.me).data);
 g.action({action:'train',instanceId:car.instanceId,mode:'basic'});
 rejects(()=>g.action(special),'GARAGE_TRAINING_ACTIVE');
 data.cars=Array.from({length:GARAGE_CAPACITY},(_,i)=>({...data.cars[0],instanceId:'car-instance-'+i}));
 g.control.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(data),g.me);
 const before=g.snapshot();rejects(()=>g.action(special),'GARAGE_CAR_LIMIT');assert.equal(g.snapshot(),before);
});
