import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {createApi} from '../server/api.mjs';
import {sceneActivity,activityApi,listenActivity} from './helpers/scene-activity.mjs';
import {effectiveHat,movementSpeed} from '../server/transport-rules.mjs';

const first='41000056',sameName='41000060',snake='41000055',crown='42000031',road='40031';
const cars=['很像驶','真像驶','就是驶','一坨驶','驶坨坨'].map((name,i)=>({name,id:String(41000056+i)}));
const model=(r,id=first)=>r.workshop.transport.models.find(m=>m.carId===id);
const recipe=(r,id=first)=>r.workshop.transport.recipes.find(p=>p.carId===id);
const reject=(fn,code)=>assert.throws(fn,{code});
function game(t){
 const x=sceneActivity(t,{getPresence:id=>x.actors.get(id)});
 const {store,actors,tick,now}=x;
 const a=x.player('搞怪车手','garage'),b=x.player('同场车友','garage'),id=a.account;
 function room(p=a,owner=p.account,server=1){
  p.visit('garage',server);
  Object.assign(actors.get(p.account),{owner,online:true,authenticated:true});
  store.savePosition(p.account,{scene:'garage',server,visitOwner:owner});
 }
 room();room(b);
 const book=()=>store.getGarageWorkshop(id);
 const act=body=>store.garageWorkshopAction(id,body,a.context);
 const garage=(action,fields)=>store.garageAction(id,{action,...fields},a.context);
 const starter=garage('claimStarter').garage.cars[0].instanceId;
 garage('installToolbox');tick(60000);garage('collectEnergy');garage('claimTask',{taskId:'garage-first-output'});
 const open=()=>act({action:'openMarket',requestId:randomUUID(),expectedVersion:book().workshop.version});
 const credit=(quantity=1)=>store.exchangeBoxCrystals(id,{quantity,coinsPerCrystal:1000,requestId:randomUUID()});
 const base=(r,action)=>({action,requestId:randomUUID(),expectedVersion:r.workshop.version,confirmed:true,owner:id,server:r.profile.server});
 function order(offerId=first){
  const r=book(),{price,currency}=r.catalog.showcase.find(o=>o.id===offerId);
  return {...base(r,'buyShowcase'),offerId,price,currency,marketReceiptId:r.workshop.marketOpenReceiptId,
   ...(currency==='energy'?{expectedEnergy:r.garage.energy}:{walletRevision:r.boxCrystals.revision})};
 }
 function make(carId=first){
  const r=book(),{instanceId,vehicleId,ticket}=recipe(r,carId);
  return {...base(r,'makeTransport'),carId,instanceId,vehicleId,ticket,charmId:crown,energy:500,wrenches:30};
 }
 function retire(carId){
  const r=book(),g=r.garage,index=g.cars.findIndex(c=>c.id===carId);
  return garage('retireCar',{requestId:randomUUID(),server:r.profile.server,confirmed:true,instanceId:g.cars[index].instanceId,
   ticket:g.retirement.tickets[index],version:g.parking.version,nextId:starter});
 }
 function graduate(){
  a.visit('raceTrack');const {ticket}=store.startReward(id,'driving_license');
  tick(15000);store.claimReward(id,ticket,5);
  ['FFFFRFFFFF','FFFFLFFFLFFRFFLBB','FFFBBRFFFBLFFFFRFFRFFLFFRBB']
   .forEach((path,i)=>store.drivingAction(id,{stage:i+1,path},a.context));
  room();
 }
 // The first drop is guaranteed, then at most one blank precedes another
 // new charm. Do not seed a crown, patch a completion or assume a draw order.
 function challenge(instanceId=starter){
  const opponent=store.garageAction(b.account,{action:'claimStarter'},b.context).garage.cars[0].instanceId;
  store.respondFriend(b.account,store.requestFriend(id,b.account).request.id,'accept');
  const actPk=(p,fields)=>store.garagePkAction(p.account,{requestId:randomUUID(),
   expectedVersion:store.getGaragePk(p.account).garagePk.version,...fields});
  room(a,b.account);
  for(let i=0;i<15;i++){
   const {pkId}=actPk(a,{action:'invite',garageOwner:b.account,ownCarInstanceId:instanceId,opponentCarInstanceId:opponent}).pk;
   const race=actPk(b,{action:'accept',pkId}).pk;
   tick(race.readyAt-now());store.sweepGaragePk();
   const done=store.getGaragePk(id).garagePk.history.find(p=>p.pkId===pkId);
   if(done.receipt.charm?.id===crown){
    room();return done.receipt;
   }
  }
  assert.fail('八件车饰的保底未兑现');
 }
 return {...x,a,b,id,act,book,room,garage,starter,open,credit,order,make,retire,graduate,challenge};
}

test('搞怪五车 · 独立确认价格、扣款、选车上场和装饰，同名赛车不算背包的车',t=>{
 const {a,id,store,book,act,order,open,garage,credit,db,retire,tick,challenge}=game(t);
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',6000) WHERE account=?").run(id);
 credit(4);open();const prior=book();
 assert.deepEqual(prior.catalog.showcase.slice(-5).map(({id,name})=>({id,name})),cars);
 assert.deepEqual(prior.workshop.transport.recipes.map(p=>p.vehicleId),['40030',road]);
 assert.deepEqual(prior.workshop.transport.models.map(m=>m.carId),[snake,...cars.map(c=>c.id)]);
 let energy;
 for(const [i,{name,id:carId}] of cars.entries()){
  const before=book(),offer=before.catalog.showcase.find(o=>o.id===carId);
  assert.equal(offer.sourcePriceType,i===0?2:1);assert.equal(offer.originalPrice,null);
  assert.equal(offer.currency,i===0?'energy':'crystals');
  assert.equal(offer.level,2);assert.equal(offer.price,i===0?1000:1);
  const body=order(carId),bought=act(body),r=bought.purchase;
  const car=bought.garage.cars.find(c=>c.id===carId);
  assert.equal(car.name,name);assert.equal(car.image,'/legacy/UI/garage/transport/'+carId+'-v1.svg');
  assert.equal(model(bought,carId).instanceId,car.instanceId);
  assert.equal(r.instanceId,car.instanceId);assert.equal(r.resource,offer.resource);
  assert.equal(r.totalPrice,offer.price);assert.equal(r.currency,offer.currency);
  assert.equal(bought.garage.cars.length,before.garage.cars.length+1);
  assert.equal(bought.profile.coins,before.profile.coins);
  assert.equal(bought.boxCrystals.balance,4-i);
  if(i===0)energy=before.garage.energy-1000;
  assert.equal(bought.garage.energy,energy);
  assert.deepEqual(act(body).purchase,r);
  reject(()=>act(order(carId)),'GARAGE_SHOWCASE_OWNED');
 }
 assert.equal(book().profile.coins,prior.profile.coins);
 assert.equal(db.prepare('SELECT count(*) AS n FROM box_crystal_shop_receipts').get().n,4);
 assert.equal(recipe(book()).owned,false);assert.equal(recipe(book(),sameName),undefined);
 assert.equal(book().profile.inventory.transports.some(row=>row[0]===road),false);
 challenge(model(book(),sameName).instanceId);
 for(const {name,id:carId} of cars){
  const {instanceId}=model(book(),carId);
  garage('selectCar',{instanceId});
  garage('fitCharm',{instanceId,charmId:crown,version:0});
  garage('paintCar',{instanceId,paintId:'ocean',previousPaintId:''});
  const {vehicle}=store.getBackpack(a.account).book;
  assert.equal(vehicle.name,name);assert.equal(vehicle.charmId,crown);assert.equal(vehicle.paintId,'ocean');
  const {race}=garage('startStation',{instanceId,stop:1,previousRaceId:book().garage.race?.raceId??null});
  assert.equal(race.racers[2].name,name);tick(40000);
  garage('finishRace',{raceId:race.raceId});
  garage('fitCharm',{instanceId,charmId:'',version:1});
 }
 reject(()=>retire(first),'GARAGE_RETIRE_TRANSPORT');
 assert.equal(retire(sameName).retired.model,sameName);
 assert.ok(model(book(),sameName).retired);
 reject(()=>act(order(sameName)),'GARAGE_SHOWCASE_OWNED');
});

test('很像驶 · 真实好友挑战取得指定闲置皇冠，保留同名小车及旧装扮，与灵蛇配方分别记账',t=>{
 const x=game(t),{a,id,db,store,book,act,open,order,credit,garage,graduate,challenge,make,retire}=x;
 const old=a.profile();
 old.inventory.caps.push(['shituotuo','旧装扮',0,'Infinity']);
 db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(old),id);
 store.updateProfile(id,{outfit:{hat:'shituotuo'}});
 credit(2);open();
 const bought=act(order()),car=bought.purchase.instanceId;
 assert.deepEqual(recipe(bought).charms,[{id:crown,name:'皇冠',owned:false,idle:false}]);
 reject(()=>act(make()),'GARAGE_TRANSPORT_LICENSE');
 graduate();
 const second=act(order(sameName)).purchase.instanceId;
 act(order(snake));
 const before=make();
 reject(()=>act(before),'GARAGE_TRANSPORT_CHARM');
 const race=challenge(car);
 assert.equal(race.charm.id,crown);
 const prior=book(),p=recipe(prior);
 assert.deepEqual(p.charms,[{id:crown,name:'皇冠',owned:true,idle:true}]);
 reject(()=>act(before),'GARAGE_TRANSPORT_CHANGED');
 for(const patch of [{charmId:'42000024'},{charmId:'42000032'},{vehicleId:'40030'},{carId:sameName},
  {carId:snake},{energy:499},{wrenches:29},{confirmed:false}])
  reject(()=>act({...make(),...patch}),'GARAGE_TRANSPORT_FIELDS');
 reject(()=>act({...make(),instanceId:second}),'GARAGE_TRANSPORT_CAR');
 reject(()=>act({...make(),ticket:recipe(prior,snake).ticket}),'GARAGE_TRANSPORT_CHANGED');
 assert.deepEqual(book(),prior);
 garage('fitCharm',{instanceId:second,charmId:crown,version:0});
 assert.equal(recipe(book()).charms[0].idle,false);
 reject(()=>act(make()),'GARAGE_TRANSPORT_CHARM');
 garage('fitCharm',{instanceId:second,charmId:'',version:1});
 const start=book(),body=make(),result=act(body),receipt=result.transportReceipt;
 assert.equal(receipt.charmName,'皇冠');assert.equal(receipt.charmId,crown);
 assert.equal(receipt.carId,first);assert.equal(receipt.instanceId,car);
 assert.equal(receipt.vehicleId,road);assert.equal(receipt.name,'驶坨坨');
 assert.equal(result.garage.energy,start.garage.energy-500);
 assert.equal(result.garage.wrenches,start.garage.wrenches-30);
 assert.deepEqual(result.garage.cars,start.garage.cars);
 assert.deepEqual(result.garage.charmCase,start.garage.charmCase);
 assert.equal(result.profile.outfit.hat,'shituotuo');
 assert.deepEqual(result.profile.inventory.caps,start.profile.inventory.caps);
 assert.deepEqual(result.profile.inventory.transports.at(-1),[road,'驶坨坨',0,'Infinity']);
 assert.equal(recipe(result).owned,true);assert.equal(recipe(result,snake).owned,false);
 assert.equal(recipe(result).charms[0].idle,true);
 reject(()=>act(make()),'GARAGE_TRANSPORT_OWNED');
 garage('buySupply',{kind:'wrenches',quantity:30});
 const snakeOrder=make(snake);
 reject(()=>act({...snakeOrder,requestId:body.requestId}),'GARAGE_WORKSHOP_REQUEST_CONFLICT');
 const both=act(snakeOrder);
 assert.equal(recipe(both,snake).last.vehicleId,'40030');
 assert.deepEqual(recipe(both).last,receipt);
 assert.deepEqual(act(body).transportReceipt,receipt);
 assert.deepEqual(act(body).profile.inventory.transports,both.profile.inventory.transports);
 assert.equal(both.profile.outfit.hat,'shituotuo');
 store.updateProfile(id,{outfit:{hat:road}});
 assert.equal(effectiveHat(a.profile()),road);assert.equal(movementSpeed(a.profile()),160);
 assert.equal(retire(first).retired.instanceId,car);
 assert.equal(model(book(),sameName).instanceId,second);
 assert.equal(effectiveHat(a.profile()),road);
});

test('很像驶能量款 · 旧报价、访客和缺材料不可成交，折扣及任务查实能量明细，不碰盒晶账户',t=>{
 const {a,b,book,act,order,open,db,id,tick,now,room}=game(t);
 const start=Date.parse('2027-05-09T00:00:00+08:00');
 tick(start-now()-1);
 open();const old=order();
 reject(()=>act({...old,price:800}),'GARAGE_SHOWCASE_PRICE');
 tick(1);
 reject(()=>act(old),'GARAGE_EXPO_QUOTE');
 a.mission('1010',4);a.progress();open();
 const sale=order(),initial=book();
 assert.equal(sale.price,800);
 reject(()=>act({...sale,price:1000}),'GARAGE_EXPO_QUOTE');
 reject(()=>act({...sale,confirmed:false}),'GARAGE_TRANSPORT_FIELDS');
 reject(()=>act({...sale,currency:'crystals'}),'GARAGE_SHOWCASE_PRICE');
 reject(()=>act({...sale,walletRevision:0}),'GARAGE_WORKSHOP_FIELDS');
 reject(()=>act({...sale,expectedEnergy:sale.expectedEnergy-1}),'GARAGE_SHOWCASE_CHANGED');
 reject(()=>act({...sale,owner:b.account}),'GARAGE_TRANSPORT_OWNER');
 assert.deepEqual(book(),initial);
 room(a,b.account);reject(()=>act(sale),'GARAGE_WORKSHOP_READ_ONLY');room();
 const energy=value=>db.prepare("UPDATE garage_state SET data=json_set(data,'$.energy',?) WHERE account=?").run(value,id);
 energy(799);reject(()=>act(order()),'GARAGE_SHOWCASE_ENERGY');
 energy(sale.expectedEnergy);const before=book();
 for(const field of ['energyAfter','energyBefore','server','instanceId','expo.saved']){
  db.exec("CREATE TRIGGER wrong_cost AFTER INSERT ON garage_market_purchases BEGIN "+
   "UPDATE garage_market_purchases SET detail=json_set(detail,'$."+field+"',-1) WHERE receipt_id=NEW.receipt_id; END");
  reject(()=>act(sale),'MISSION_EVIDENCE');
  db.exec('DROP TRIGGER wrong_cost');
  assert.deepEqual(book(),before);assert.equal(a.progress().step,4);
 }
 const after=act(sale),r=after.purchase;
 assert.equal(r.totalPrice,800);assert.equal(r.expo.saved,200);
 assert.equal(r.energyBefore,before.garage.energy);assert.equal(r.energyAfter,after.garage.energy);
 assert.equal(r.energyBefore-r.energyAfter,800);assert.equal(a.progress().status,'ready');
 assert.deepEqual(after.boxCrystals,before.boxCrystals);
 assert.equal(db.prepare('SELECT count(*) AS n FROM box_crystal_shop_receipts').get().n,0);
 tick(14*86400000);
 assert.deepEqual(act(sale).purchase,r);
 assert.equal(book().catalog.showcase.find(o=>o.id===first).price,1000);
});

test('中级旧车主 · 100000 盒币原车保留，双证齐全也不重复制造',t=>{
 const {id,a,db,store,room,book,act,order,open,make,retire,graduate}=game(t);
 graduate();a.visit('raceTrack');
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',110000) WHERE account=?").run(id);
 const car=store.buyCar(id,{id:road,account:id,price:100000,server:1},a.context);
 assert.equal(car.receipt.cost,100000);
 room();open();assert.ok(recipe(book()).owned);
 act(order());const bought=book();
 assert.equal(recipe(bought).last,null);
 reject(()=>act(make()),'GARAGE_TRANSPORT_OWNED');
 assert.deepEqual(book(),bought);retire(first);
 assert.deepEqual(book().profile.inventory.transports,car.profile.inventory.transports);
 assert.equal(book().profile.coins,10000);
});

test('本机 HTTP · 购车与制造写入后连接断开，旧站请求、并发重试和新站核单都不重复扣费',async t=>{
 const x=game(t),{a,b,id,db,store,room,book,credit,open,order,make,graduate,challenge}=x;
 const request=await activityApi(t,x),path='garage/workshop/action';
 const send=(body,who=a)=>request(who,path,body);
 const check=body=>({action:'checkTransport',owner:id,server:a.profile().server,requestId:body.requestId});
 const api=createApi({store,now:x.now,rateLimits:false}),sent=[];
 // The handler has already committed before writing response headers.
 // Only this second loopback listener drops the socket before the body.
 const drop=createServer((req,res)=>{
  res.end=()=>{sent.push(res.statusCode);res.destroy();return res;};
  return api(req,res);
 });
 await listenActivity(drop);
 t.after(()=>new Promise(done=>drop.close(done)));
 const origin='http://127.0.0.1:'+drop.address().port;
 const lose=body=>assert.rejects(fetch(origin+'/api/'+path,{
  method:'POST',headers:{Cookie:'box_session='+a.context.token,Origin:origin,'Content-Type':'application/json'},
  body:JSON.stringify(body),signal:AbortSignal.timeout(5000)
 }),{name:'TypeError'});
 graduate();challenge();credit(2);open();
 const before=book(),energyOrder=order();
 await lose(energyOrder);
 const checked=await send(check(energyOrder));
 assert.equal(checked.status,200);assert.equal(checked.purchase.energyAfter,before.garage.energy-1000);
 assert.equal(checked.purchase.instanceId,recipe(checked).instanceId);
 assert.equal(checked.transportReceipt,null);
 const crystalOrder=order(sameName),twice=await Promise.all([send(crystalOrder),send(crystalOrder)]);
 assert.equal(twice.filter(r=>r.replayed).length,1);
 assert.deepEqual(twice[0].purchase,twice[1].purchase);
 assert.equal(twice[0].purchase.balanceAfter,1);
 const body=make();await lose(body);
 assert.deepEqual(sent,[200,200]);
 const after=book(),last=recipe(after).last;
 assert.equal(last.charmId,crown);assert.equal(last.vehicleId,road);
 assert.equal(after.garage.energy,before.garage.energy-1500);
 assert.equal(after.garage.wrenches,before.garage.wrenches-30);
 assert.equal(after.boxCrystals.balance,1);
 assert.equal((await send({...body,charmId:'42000028'})).code,'GARAGE_TRANSPORT_FIELDS');
 assert.equal((await send({...order(snake),requestId:crystalOrder.requestId})).code,'GARAGE_WORKSHOP_REQUEST_CONFLICT');
 for(const retry of [energyOrder,crystalOrder,body]){
  const reply=await send(retry);
  assert.equal(reply.status,200);assert.ok(reply.replayed);
  assert.equal(reply.workshop.version,after.workshop.version);
  assert.equal(reply.garage.energy,after.garage.energy);
 }
 room(a,id,2);assert.equal((await send(energyOrder)).code,'GARAGE_FRIEND_ROOM');
 for(const retry of [energyOrder,crystalOrder,body]){
  const r=await send(check(retry)),old=r.purchase??r.transportReceipt;
  assert.equal(r.status,200);assert.equal(r.profile.server,2);assert.equal(old.server,1);
  assert.equal(old.requestId,retry.requestId);
 }
 assert.equal((await send(check(body),b)).code,'GARAGE_TRANSPORT_OWNER');
 assert.equal(db.prepare('SELECT count(*) AS n FROM garage_market_purchases').get().n,2);
 assert.equal(db.prepare('SELECT count(*) AS n FROM garage_transport_makes').get().n,1);
});
