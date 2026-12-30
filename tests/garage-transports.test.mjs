import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {movementSpeed,effectiveHat,remainingPower} from '../server/transport-rules.mjs';
import {FRIEND_CHARMS} from '../server/garage-charms.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const carId='41000055',vehicleId='40030',name='灵蛇之珠车';
const recipe=r=>r.workshop.transport.recipes.find(p=>p.carId===carId);
const reject=(fn,code)=>assert.throws(fn,{code});
function game(t,{beginner=false}={}){
 let paused=false;
 const x=sceneActivity(t,{getPresence:id=>x.actors.get(id),isDeploymentDraining:()=>paused});
 const {store,db,actors,tick}=x;
 const a=x.player('蛇车车手','garage'),b=x.player('我的车友','garage'),id=a.account;
 function room(who=a,owner=who.account,server=1){
  who.visit('garage',server);
  Object.assign(actors.get(who.account),{owner,online:true,authenticated:true});
  store.savePosition(who.account,{scene:'garage',server,visitOwner:owner});
 }
 room();room(b);
 const book=()=>store.getGarageWorkshop(id);
 const act=(body,context=a.context)=>store.garageWorkshopAction(id,body,context);
 const post=(action,fields)=>act({action,expectedVersion:book().workshop.version,requestId:randomUUID(),...fields});
 const garage=(action,fields)=>store.garageAction(id,{action,...fields},a.context);
 const open=()=>post('openMarket');
 const credit=(quantity=1)=>store.exchangeBoxCrystals(id,{requestId:randomUUID(),quantity,coinsPerCrystal:1000});
 const starter=garage('claimStarter').garage.cars[0].instanceId;
 const opponent=store.garageAction(b.account,{action:'claimStarter'},b.context).garage.cars[0].instanceId;
 const request=store.requestFriend(id,b.account).request;
 store.respondFriend(b.account,request.id,'accept');
 function level(){
  garage('installToolbox');tick(60000);garage('collectEnergy');
  garage('claimTask',{taskId:'garage-first-output'});
 }
 if(!beginner)level();
 function graduate(basicOnly=false){
  a.visit('raceTrack');
  const {ticket}=store.startReward(id,'driving_license');tick(15000);
  store.claimReward(id,ticket,5);
  if(!basicOnly){
   ['FFFFRFFFFF','FFFFLFFFLFFRFFLBB','FFFBBRFFFBLFFFFRFFRFFLFFRBB']
    .forEach((path,i)=>store.drivingAction(id,{stage:i+1,path},a.context));
  }
  room();
 }
 function challenge(ownCarInstanceId=starter){
  room(a,b.account);
  const pk=(who,body)=>store.garagePkAction(who.account,{requestId:randomUUID(),
   expectedVersion:store.getGaragePk(who.account).garagePk.version,...body});
  const {pkId}=pk(a,{action:'invite',garageOwner:b.account,ownCarInstanceId,opponentCarInstanceId:opponent}).pk;
  const race=pk(b,{action:'accept',pkId}).pk;
  tick(race.readyAt-x.now());store.sweepGaragePk();
  const result=store.getGaragePk(id).garagePk.history.find(r=>r.pkId===pkId);
  room();
  return result;
 }
 function buy(){
  const {workshop,boxCrystals,profile}=book();
  return {action:'buyShowcase',offerId:carId,price:1,currency:'crystals',walletRevision:boxCrystals.revision,
   owner:id,server:profile.server,marketReceiptId:workshop.marketOpenReceiptId,
   confirmed:true,requestId:randomUUID(),expectedVersion:workshop.version};
 }
 function make(){
  const r=book(),p=recipe(r);
  return {action:'makeTransport',carId,vehicleId,energy:500,wrenches:30,owner:id,server:r.profile.server,
   instanceId:p.instanceId,charmId:p.charms.find(c=>c.idle)?.id??FRIEND_CHARMS[0].id,
   confirmed:true,requestId:randomUUID(),expectedVersion:r.workshop.version,ticket:p.ticket};
 }
 const check=({requestId})=>({action:'checkTransport',owner:id,server:a.profile().server,requestId});
 function prepare(){
  graduate();challenge();credit();open();act(buy());
  return make();
 }
 function retire(){
  const {garage:g,profile}=book(),index=g.cars.findIndex(c=>c.id===carId);
  return garage('retireCar',{requestId:randomUUID(),server:profile.server,confirmed:true,instanceId:g.cars[index].instanceId,
   ticket:g.retirement.tickets[index],version:g.parking.version,nextId:starter});
 }
 return {...x,a,b,id,room,book,act,post,garage,open,credit,starter,opponent,level,graduate,challenge,
  buy,make,check,prepare,retire,pause:v=>paused=v};
}

test('玲珑蛇 · 从工具箱二级、初中级实考到挑战好友，制造后保留赛车、车饰和装扮，背包手动骑乘',t=>{
 const {a,id,act,garage,open,level,book,store,credit,graduate,challenge,buy,make,retire,room}=game(t,{beginner:true});
 credit();open();
 reject(()=>act(buy()),'GARAGE_SHOWCASE_LEVEL');
 level();
 const before=book(),p=recipe(before);
 assert.deepEqual(p.charms.map(c=>c.id),FRIEND_CHARMS.map(c=>c.id));
 assert.equal(p.instanceId,null);assert.equal(p.owned,false);assert.equal(p.last,null);
 assert.equal(before.workshop.transport.basic,false);assert.equal(before.workshop.transport.middle,false);
 const bought=act(buy()),{instanceId}=bought.purchase;
 assert.equal(bought.boxCrystals.balance,0);assert.equal(bought.purchase.server,1);
 assert.equal(recipe(bought).instanceId,instanceId);
 assert.equal(bought.garage.selectedCarId,before.garage.selectedCarId);
 assert.equal(bought.profile.coins,before.profile.coins);
 const car=bought.garage.cars.find(c=>c.instanceId===instanceId);
 assert.equal(car.name,'玲珑蛇');assert.match(car.image,/transport\/41000055-v1\.svg$/);
 assert.equal(car.image,bought.catalog.showcase.find(o=>o.id===carId).image);
 reject(()=>act(make()),'GARAGE_TRANSPORT_LICENSE');
 reject(retire,'GARAGE_RETIRE_TRANSPORT');
 graduate();
 reject(()=>act(make()),'GARAGE_TRANSPORT_CHARM');
 const race=challenge(instanceId);
 assert.equal(race.racers.find(r=>r.car.instanceId===instanceId).car.image,car.image);
 const charmId=race.receipt.charm.id;
 assert.deepEqual(recipe(book()).charms.filter(c=>c.idle).map(c=>c.id),[charmId]);
 garage('selectCar',{instanceId});
 garage('paintCar',{instanceId,paintId:'ocean',previousPaintId:''});
 garage('fitCharm',{instanceId,charmId,version:0});
 assert.equal(recipe(book()).charms.find(c=>c.id===charmId).idle,false);
 reject(()=>act({...make(),charmId}),'GARAGE_TRANSPORT_CHARM');
 garage('fitCharm',{instanceId,charmId:'',version:1});
 const start=book(),body=make(),done=act(body),purchased=recipe(done),r=done.transportReceipt;
 assert.equal(purchased.owned,true);assert.deepEqual(purchased.last,r);
 assert.equal(r.account,id);assert.equal(r.charmId,charmId);assert.equal(r.vehicleId,vehicleId);
 assert.equal(r.instanceId,instanceId);assert.equal(r.name,name);assert.equal(r.version,body.expectedVersion+1);
 assert.equal(r.energyBefore,start.garage.energy);assert.equal(r.wrenchesBefore,start.garage.wrenches);
 assert.equal(done.garage.energy,r.energyAfter);assert.equal(done.garage.wrenches,r.wrenchesAfter);
 assert.equal(r.energyBefore-r.energyAfter,500);assert.equal(r.wrenchesBefore-r.wrenchesAfter,30);
 assert.deepEqual(done.garage.cars,start.garage.cars);
 assert.deepEqual(done.garage.charmCase,start.garage.charmCase);
 assert.deepEqual(done.profile.outfit,start.profile.outfit);
 assert.deepEqual(done.profile.inventory.transports,[...start.profile.inventory.transports,[vehicleId,name,0,'Infinity']]);
 assert.equal(remainingPower(done.profile.inventory.transports.at(-1)),36000000);
 assert.equal(done.profile.coins,start.profile.coins);assert.deepEqual(done.boxCrystals,start.boxCrystals);
 reject(()=>act(make()),'GARAGE_TRANSPORT_OWNED');
 garage('fitCharm',{instanceId,charmId,version:2});
 assert.deepEqual(store.getBackpack(id).book.vehicle,{name:'玲珑蛇',image:car.image,paintId:'ocean',charmId});
 store.updateProfile(id,{outfit:{hat:vehicleId}});
 assert.equal(effectiveHat(a.profile()),vehicleId);assert.equal(movementSpeed(a.profile()),160);
 a.visit('raceTrack');
 const old=store.buyCar(id,{account:id,id:vehicleId,price:100000,server:1},a.context);
 assert.ok(old.replayed);assert.equal(old.receipt.cost,0);
 room();
 assert.equal(retire().retired.instanceId,instanceId);
 const after=book();
 assert.equal(recipe(after).instanceId,null);assert.ok(recipe(after).retired);
 assert.equal(effectiveHat(after.profile),vehicleId);
 reject(()=>act(buy()),'GARAGE_SHOWCASE_OWNED');
});

test('原展台已有灵蛇之珠 · 旧车电量、涂装和装扮别名不变，另购小车只开赛，不再制造',t=>{
 const {a,id,book,garage,act,credit,open,store,graduate,room,buy,make,db,tick}=game(t);
 graduate();a.visit('raceTrack');
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',120000) WHERE account=?").run(id);
 const old=store.buyCar(id,{account:id,id:vehicleId,price:100000,server:1},a.context);
 assert.equal(old.receipt.cost,100000);
 const profile=a.profile();
 profile.inventory.transports.at(-1).push('car-paint-v1:berry','car-power-v1:1200000');
 profile.inventory.caps.push(['shituotuo','旧装扮',0,'Infinity']);
 db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),id);
 store.updateProfile(id,{outfit:{hat:'shituotuo'}});
 room();credit();open();
 assert.equal(recipe(book()).owned,true);
 const initial=act(buy()),instanceId=initial.purchase.instanceId;
 assert.equal(recipe(initial).last,null);
 reject(()=>act(make()),'GARAGE_TRANSPORT_OWNED');
 const after=book();
 assert.deepEqual(after.profile.inventory.transports,profile.inventory.transports);
 assert.equal(after.profile.outfit.hat,'shituotuo');assert.deepEqual(after.garage,initial.garage);
 garage('selectCar',{instanceId});
 const {race}=garage('startStation',{instanceId,stop:1,previousRaceId:null});
 assert.equal(race.racers[2].name,'玲珑蛇');
 tick(40000);
 const done=garage('finishRace',{raceId:race.raceId});
 assert.equal(done.garage.cars.find(c=>c.id===carId).xp,done.race.reward.xp);
 assert.equal(recipe(book()).last,null);
});

test('车车商城 · 换号、访客、旧站、漏确认、错价、旧余额和排队车位都不能买，车展核实真实支付',t=>{
 const {a,b,id,store,tick,now,credit,post,act,book,buy,open,room,db,pause}=game(t);
 tick(Date.parse('2027-05-09T00:00:00+08:00')-now());
 open();const empty=buy();reject(()=>act(empty),'BOX_CRYSTAL_INSUFFICIENT');
 credit(2);reject(()=>act(empty),'GARAGE_SHOWCASE_BALANCE');
 const order=buy(),previous=book();
 for(const [patch,code] of [
  [{owner:b.account},'GARAGE_TRANSPORT_OWNER'],[{server:2},'GARAGE_FRIEND_ROOM'],
  [{confirmed:false},'GARAGE_TRANSPORT_FIELDS'],[{price:0},'GARAGE_SHOWCASE_PRICE'],
  [{currency:'coins'},'GARAGE_SHOWCASE_PRICE'],[{quantity:2},'GARAGE_WORKSHOP_FIELDS'],
  [{offerId:'41999999'},'GARAGE_WORKSHOP_FIELDS']
 ])reject(()=>act({...order,...patch}),code);
 reject(()=>act(order,{}),'GARAGE_FRIEND_ROOM');
 pause(true);reject(()=>act(order),'GARAGE_TRANSPORT_PAUSED');pause(false);
 assert.deepEqual(book(),previous);
 room(a,b.account);
 reject(()=>act(order),'GARAGE_WORKSHOP_READ_ONLY');
 room();
 assert.deepEqual(book().boxCrystals,previous.boxCrystals);
 const setCars=db.prepare("UPDATE garage_state SET data=json_set(data,'$.cars',json(?)) WHERE account=?");
 const cars=JSON.parse(db.prepare('SELECT data FROM garage_state WHERE account=?').get(id).data).cars;
 setCars.run(JSON.stringify([...cars,...Array.from({length:58},(_,i)=>({...cars[0],instanceId:'old-'+i}))]),id);
 const job=post('startResearch',{recipeId:'local-apple-car'}).workshop.activeResearch;
 reject(()=>act(buy()),'GARAGE_WORKSHOP_CAPACITY');
 tick(job.readyAt-now());
 reject(()=>act(buy()),'GARAGE_WORKSHOP_CAPACITY');
 setCars.run(JSON.stringify(cars),id);
 reject(()=>act(buy()),'GARAGE_WORKSHOP_BUSY');
 assert.equal(book().boxCrystals.balance,2);
 post('finishResearch',{jobId:job.jobId});
 a.mission('1010',4);
 const sale=act(buy());
 assert.equal(sale.purchase.expo.saved,0);assert.equal(sale.purchase.expo.listPrice,1);
 assert.equal(sale.boxCrystals.balance,1);assert.equal(a.progress().status,'ready');
 reject(()=>act(buy()),'GARAGE_SHOWCASE_OWNED');
 assert.equal(store.getGarageWorkshop(id).garage.cars.filter(c=>c.id===carId).length,1);
});

test('制造前核对 · 合成材料、空闲车饰、驾照、本人购车凭证、背包和活动锁均以最新状态为准',t=>{
 const {a,b,id,book,act,prepare,db,make,garage,starter,room,pause}=game(t);
 const order=prepare(),prior=book();
 for(const [patch,code] of [
  [{energy:0},'FIELDS'],[{wrenches:0},'FIELDS'],[{confirmed:false},'FIELDS'],
  [{vehicleId:'40000'},'FIELDS'],[{carId:'appleCar'},'FIELDS'],[{instanceId:starter},'CAR'],
  [{charmId:'42000032'},'FIELDS'],[{ticket:'0'.repeat(32)},'CHANGED'],
  [{charmId:recipe(prior).charms.find(c=>!c.owned).id},'CHARM'],
  [{owner:b.account},'OWNER']
 ])reject(()=>act({...order,...patch}),'GARAGE_TRANSPORT_'+code);
 reject(()=>act({...order,owner:id,price:0}),'GARAGE_WORKSHOP_FIELDS');
 reject(()=>act(order,b.context),'GARAGE_FRIEND_ROOM');
 reject(()=>act({...order,server:2}),'GARAGE_FRIEND_ROOM');
 pause(true);reject(()=>act(order),'GARAGE_TRANSPORT_PAUSED');pause(false);
 assert.deepEqual(book(),prior);
 room(a,b.account);reject(()=>act(order),'GARAGE_WORKSHOP_READ_ONLY');room();
 const old=a.profile(),save=p=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),id);
 for(const code of ['drivingLicense','12072']){
  const p=structuredClone(old);
  p.inventory.items=p.inventory.items.filter(row=>row[1]!==code);save(p);
  reject(()=>act(make()),'GARAGE_TRANSPORT_LICENSE');
 }
 const full=structuredClone(old);
 full.inventory.transports=Array.from({length:10000},(_,i)=>['old-'+i,'旧车',0,'Infinity']);
 save(full);assert.equal(book().workshop.transport.bagFull,true);
 reject(()=>act(make()),'GARAGE_TRANSPORT_FULL');save(old);
 const purchase=prior.workshop.marketPurchases[0],change=db.prepare('UPDATE garage_market_purchases SET detail=? WHERE receipt_id=?');
 change.run(JSON.stringify({...purchase,instanceId:starter}),purchase.receiptId);
 assert.equal(recipe(book()).instanceId,null);
 reject(()=>act(order),'GARAGE_TRANSPORT_CAR');
 change.run(JSON.stringify(purchase),purchase.receiptId);
 const funds=db.prepare("UPDATE garage_state SET data=json_set(data,'$.energy',?,'$.wrenches',?) WHERE account=?");
 funds.run(499,30,id);reject(()=>act(make()),'GARAGE_TRANSPORT_COST');
 funds.run(500,29,id);reject(()=>act(make()),'GARAGE_TRANSPORT_COST');
 funds.run(500,30,id);reject(()=>act(order),'GARAGE_TRANSPORT_CHANGED');
 const exact=make();
 garage('fitCharm',{instanceId:starter,charmId:exact.charmId,version:0});
 reject(()=>act(exact),'GARAGE_TRANSPORT_CHARM');
 garage('fitCharm',{instanceId:starter,charmId:'',version:1});
 const r=act(make());
 assert.equal(r.garage.energy,0);assert.equal(r.garage.wrenches,0);
 assert.equal(r.garage.wrenchClock.nextAt,r.serverTime+600000);
});

test('制造 · 访客向车主发出挑战、训练、单人赛车期间都不打扰原来的业务',t=>{
 const {a,b,id,book,store,act,room,prepare,opponent,starter,garage,tick,make}=game(t);
 const body=prepare();
 room(b,id);
 const pk=(who,fields)=>store.garagePkAction(who.account,{requestId:randomUUID(),
  expectedVersion:store.getGaragePk(who.account).garagePk.version,...fields});
 const {pkId}=pk(b,{action:'invite',garageOwner:id,ownCarInstanceId:opponent,opponentCarInstanceId:starter}).pk;
 assert.ok(book().workshop.transport.pkBusy);
 reject(()=>act(body),'GARAGE_PK_BUSY');
 pk(a,{action:'reject',pkId});
 assert.equal(book().workshop.transport.pkBusy,false);
 const {training}=garage('train',{mode:'basic',instanceId:starter});
 reject(()=>act(make()),'GARAGE_TRAINING_ACTIVE');
 tick(60000);garage('finishTraining',{trainingId:training.trainingId});
 const {race}=garage('startStation',{instanceId:starter,stop:1,previousRaceId:null});
 reject(()=>act(make()),'GARAGE_RACE_ACTIVE');
 assert.equal(book().garage.race.raceId,race.raceId);
 assert.equal(recipe(book()).last,null);
});

test('购车和制造 · 在最后一步回执写入失败时，盒晶、任务、资源、赛车和背包全部回滚，仍能用原单完成',t=>{
 const {a,db,book,act,credit,open,buy,graduate,challenge,make,check}=game(t);
 graduate();challenge();credit();a.mission('1010',4);open();
 const count=table=>db.prepare('SELECT count(*) AS n FROM '+table).get().n;
 const assertRollback=body=>{
  const progress=a.progress(),prior=book(),tables=['box_crystal_shop_receipts','garage_market_purchases','garage_transport_makes',
   'garage_workshop_actions','garage_workshop_versions','mission_receipts'],counts=tables.map(count);
  db.exec("CREATE TRIGGER abort_transport BEFORE INSERT ON garage_workshop_actions BEGIN SELECT RAISE(ABORT,'stop-transport'); END;");
  assert.throws(()=>act(body),/stop-transport/);
  db.exec('DROP TRIGGER abort_transport');
  assert.deepEqual(book(),prior);assert.deepEqual(a.progress(),progress);
  const checked=act(check(body));
  assert.equal(checked.purchase,null);assert.equal(checked.transportReceipt,null);
  assert.deepEqual(tables.map(count),counts);
  return act(body);
 };
 const bought=assertRollback(buy());
 assert.equal(bought.boxCrystals.balance,0);assert.equal(a.progress().status,'ready');
 const made=assertRollback(make());
 assert.equal(count('garage_transport_makes'),1);assert.deepEqual(recipe(made).last,made.transportReceipt);
 assert.equal(count('garage_workshop_jobs'),0);assert.equal(count('garage_workshop_completions'),0);
});

test('HTTP 购车和制造 · 原请求和查询都不重扣，换站及重开取回原单与当前装备',async t=>{
 const x=game(t),{a,b,id,db,store,book,room,credit,open,buy,graduate,challenge,make,check,pause}=x;
 const req=await activityApi(t,x),path='garage/workshop/action';
 const send=(body,who=a)=>req(who,path,body);
 graduate();challenge();credit(2);open();
 const order=buy(),before=book();
 assert.equal((await send(order,null)).status,401);
 const loseReply=async body=>{
  const result=await send(body);
  assert.equal(result.status,200);
  throw Error('回包丢失');
 };
 await assert.rejects(loseReply(order),/回包丢失/);
 const confirmed=await send(check(order));
 assert.equal(confirmed.status,200);assert.ok(confirmed.replayed);
 assert.equal(confirmed.purchase.instanceId,recipe(confirmed).instanceId);
 assert.equal(confirmed.transportReceipt,null);assert.equal(confirmed.boxCrystals.balance,before.boxCrystals.balance-1);
 const body=make();
 await assert.rejects(loseReply(body),/回包丢失/);
 store.updateProfile(id,{outfit:{hat:vehicleId}});open();
 const now=book(),receipt=recipe(now).last;
 const replays=await Promise.all([send(order),send(body),send(body),send(check(body))]);
 for(const [i,r] of replays.entries()){
  assert.equal(r.status,200);assert.ok(r.replayed);
  assert.equal(r.profile.outfit.hat,vehicleId);assert.equal(r.workshop.version,now.workshop.version);
  assert.deepEqual(r.purchase,i===0?confirmed.purchase:null);
  assert.deepEqual(r.transportReceipt,i===0?null:receipt);
 }
 assert.equal((await send({...body,ticket:'0'.repeat(32)})).code,'GARAGE_WORKSHOP_REQUEST_CONFLICT');
 assert.equal((await send({...check(body),confirmed:true})).code,'GARAGE_WORKSHOP_FIELDS');
 assert.equal((await send(check(body),b)).code,'GARAGE_TRANSPORT_OWNER');
 const other=await send({...check(body),owner:b.account},b);
 assert.equal(other.status,200);assert.equal(other.transportReceipt,null);
 room(a,b.account);
 assert.equal((await send(check(body))).code,'GARAGE_WORKSHOP_READ_ONLY');
 room(a,id,2);
 assert.equal((await send(body)).code,'GARAGE_FRIEND_ROOM');
 pause(true);
 for(const target of [order,body]){
  const r=await send(check(target));
  assert.equal(r.status,200);assert.equal(r.profile.server,2);assert.equal(r.workshop.transport.server,2);
  assert.equal((r.purchase??r.transportReceipt).server,1);
 }
 pause(false);
 const again=createStore({filename:x.filename,now:x.now,getLiveActor:account=>x.actors.get(account)});
 try{
  assert.deepEqual(again.garageWorkshopAction(id,check(body),a.context).transportReceipt,receipt);
  assert.deepEqual(again.getGarageWorkshop(id).profile.inventory,now.profile.inventory);
 }finally{again.close();}
 assert.equal(db.prepare('SELECT count(*) AS n FROM garage_transport_makes').get().n,1);
 assert.equal(db.prepare('SELECT count(*) AS n FROM garage_market_purchases').get().n,1);
});
