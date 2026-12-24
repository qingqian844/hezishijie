import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {garageXpForLevel} from '../server/garage-catalog.mjs';
import garageClient from './helpers/garage-client-harness.cjs';

function setup(t,level=1,count=5){
 const g=sceneActivity(t),{db,store,player,actors}=g;
 const a=player('苹果大王','garage'),b=player('鸭梨车手','garage');
 store.respondFriend(a.account,store.requestFriend(b.account,a.account).request.id,'accept');
 function visit(p,host=p){
  p.visit('garage');actors.get(p.account).owner=host.account;
  store.savePosition(p.account,{scene:'garage',server:1,visitOwner:host.account});
 }
 visit(a);visit(b,a);
 const state=(p=a)=>store.getGarage(p.account,a.account).garage;
 const send=(body,p=a)=>store.garageAction(p.account,body,p.context);
 const read=()=>JSON.parse(db.prepare('SELECT data FROM garage_state WHERE account=?').get(a.account).data);
 const save=data=>db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(data),a.account);
 send({action:'claimStarter'});
 const data=read();data.xp=garageXpForLevel(level);
 for(let i=1;i<count;i++)data.cars.push({instanceId:'pear-'+i,id:'41000004',name:'鸭梨车',xp:i*20});
 save(data);
 const request=(space=2,instanceId='pear-1',book=state().parking)=>({action:'parkCar',space,instanceId,
  version:book.version,previousId:book.spaces[space-1].instanceId,requestId:randomUUID()});
 const positions=()=>state().parking.spaces.map(s=>s.instanceId);
 return {...g,a,b,visit,state,send,read,save,request,positions,first:data.selectedCarId};
}
test('车位 · 老车库首读不改档，六十辆同款按实例停放、替换与收回，访客只读',async t=>{
 const g=setup(t,1,60),{a,b,state,send,read,save,first,positions,request}=g;
 const call=await activityApi(t,g),post=(body,p=a)=>call(p,'garage/action',body);
 const before=read(),v=state();
 assert.equal(before.parking,undefined);assert.deepEqual(before,read());
 assert.equal(v.cars.length,60);assert.deepEqual(positions(),[first,'','','','','']);
 assert.deepEqual(v.parking.spaces.map(x=>x.open),[true,true,false,false,false,false]);
 const move=request(2,'pear-59');
 for(const patch of [{space:0},{space:7},{space:1},{instanceId:1},{account:a.account},{version:true},{previousId:0},{open:true},{requestId:''}])
  assert.equal((await post({...move,...patch})).status,400);
 assert.equal((await post(move,b)).code,'GARAGE_PARK_ROOM');
 assert.equal((await post({...move,space:3})).code,'GARAGE_PARK_LOCKED');
 assert.equal((await post({...move,instanceId:'unknown'})).code,'GARAGE_PARK_CAR');
 assert.equal((await post({...move,instanceId:first})).code,'GARAGE_PARK_PRIMARY');
 assert.deepEqual(before,read());
 const results=await Promise.all([post(move),post(move),post(move)]);
 assert.ok(results.every(r=>r.status===200));
 assert.equal(results.filter(r=>!r.replayed).length,1);
 assert.equal(positions()[1],'pear-59');assert.equal(state(b).parking.spaces[1].instanceId,'pear-59');
 assert.deepEqual(Object.keys(state(b).parking),['spaces']);
 assert.equal((await post({...move,instanceId:'pear-1'})).code,'GARAGE_PARK_CONFLICT');
 assert.equal((await post({...move,requestId:randomUUID()})).code,'GARAGE_PARK_CHANGED');
 assert.equal((await post(request(2,'pear-4'))).parked.previousId,'pear-59');
 assert.equal((await post(move)).code,'GARAGE_PARK_CHANGED');
 assert.equal(send(request(2,'')).parked.instanceId,'');
 assert.deepEqual(state().cars,v.cars);assert.equal(state().selectedCarId,first);
 assert.equal(state().energy,v.energy);assert.equal(state().wrenches,v.wrenches);
 const old=read();old.xp=garageXpForLevel(6);save(old);assert.equal(state().parking.spaces.filter(s=>s.open).length,3);
 old.xp=garageXpForLevel(12);save(old);assert.equal(state().parking.spaces.filter(s=>s.open).length,4);
});
test('车位 · 对调、出赛车辆、并行训练和事务回滚不会重复制车或消耗车饰',t=>{
 const {a,db,read,send,positions,request,state,first,tick}=setup(t,30);
 const original=state().cars,slots=state().parking.spaces;
 assert.deepEqual(slots.slice(4).map(s=>[s.level,s.card,s.open]),[[20,'green',false],[30,'red',false]]);
 for(const place of [2,3,4])send(request(place,'pear-'+(place-1)));
 const swap=send(request(3,'pear-1'));assert.equal(swap.parked.prior,2);
 assert.deepEqual(positions(),[first,'pear-2','pear-1','pear-3','','']);
 send({action:'selectCar',instanceId:'pear-3'});
 assert.deepEqual(positions(),['pear-3','pear-2','pear-1',first,'','']);
 const order=request(4,'pear-4');
 const task=send({action:'train',instanceId:'pear-1',mode:'basic'}).training;
 assert.deepEqual(positions(),['pear-1','pear-2','pear-3',first,'','']);
 assert.throws(()=>send(order),{code:'GARAGE_PARK_CHANGED'});
 assert.throws(()=>send(request(3,'')),/训练/);
 const task2=send({action:'train',instanceId:first,mode:'basic'}).training;
 assert.deepEqual(positions(),[first,'pear-2','pear-3','pear-1','','']);
 tick(60000);
 for(const taskRow of [task2,task])send({action:'finishTraining',trainingId:taskRow.trainingId});
 assert.deepEqual(state().cars.map(c=>c.xp),original.map((c,i)=>c.xp+(i<2?20:0)));
 const before=read(),last=request(2,'pear-4');
 db.exec("CREATE TRIGGER stop_parking BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'stop parking'); END");
 assert.throws(()=>send(last),/stop parking/);assert.deepEqual(read(),before);db.exec('DROP TRIGGER stop_parking');
 const race=send(last);assert.equal(race.parked.instanceId,'pear-4');
 assert.deepEqual(positions(),[first,'pear-4','pear-3','pear-1','','']);
 const cars=read().cars;
 a.visit('1');assert.throws(()=>send(request(4,'')),{code:'GARAGE_PARK_ROOM'});
 assert.deepEqual(cars,read().cars);
});

test('车位 · 同款按编号分辨，取消不写入，错配或中断后重读已停的同一辆车',async t=>{
 for(const kind of ['ok','wrong','swapped','offline']){
  const {a,store,now,tick,send,read,positions}=setup(t,6,9);
  const e=garageClient.createGarageHarness({profile:a.profile(),now,advance:tick,request:(_,options)=>{
   if(!options.method)return store.getGarage(a.account);
   const result=send(options.body);
   if(kind==='wrong')result.parked.requestId=randomUUID();
   if(kind==='swapped')result.garage.parking.spaces[1].instanceId='pear-1';
   if(kind==='offline')throw Error('车位响应中断');
   return result;
  }});
  e.context.BoxScenes={current:'garage'};
  await e.events['box:scenechanged']({detail:{id:'garage'}});
  e.get('.garage-floor-parking').click();await garageClient.settle();
  e.button('下一页').click();assert.match(e.get('.garage-bay-pick').textContent,/#05/);
  e.get('.garage-bay-pick').click();e.button('再想想').click();assert.equal(read().parking,undefined);
  e.get('.garage-bay-pick').click();e.button('确认停放').click();await garageClient.settle();
  if(kind==='ok')assert.match(e.get('.garage-bay-notice').textContent,/#05已停/);
  else{
   assert.ok(e.errors.length>0);
   assert.equal(e.get('.garage-bay-notice'),null);
   e.button('重读车位').click();await garageClient.settle();
  }
  assert.equal(positions()[1],'pear-4');
  e.button('返回车库').click();
  assert.equal(e.get('.garage-floor-parked').dataset.space,'2');
  assert.equal(e.get('.garage-floor-fleet').dataset.moved,'yes');
  e.get('.garage-floor-parked').click();
  assert.equal(e.api.mode,'carDetails');
  assert.equal(e.requests.filter(row=>row.options.body?.action==='parkCar').length,1);
  e.api.close();
 }
});

test('车位卡 · 两档等级、本人实时市场、能量与版本核对，购入即用且重发不重复扣款',async t=>{
 const g=setup(t,19,8),{a,b,state,store,db,send,request,read,save}=g;
 const call=await activityApi(t,g),post=(body,p=a)=>call(p,'garage/workshop/action',body);
 const market=()=>store.getGarageWorkshop(a.account);
 const opened=await post({action:'openMarket',requestId:randomUUID(),expectedVersion:0});
 const offer=opened.catalog.parkingCards;
 assert.deepEqual(offer.map(c=>[c.name,c.level,c.price,c.originalPrice]),[['绿色车位卡',20,2000,null],['红色车位卡',30,3000,null]]);
 const order=item=>{
  const {garage,workshop}=market();
  return {action:'buyParkingCard',requestId:randomUUID(),expectedVersion:workshop.version,server:1,
    offerId:item.id,price:item.price,confirmed:true,currency:'energy',expectedEnergy:garage.energy,
    parkingVersion:garage.parking.version,marketReceiptId:workshop.marketOpenReceiptId};
 };
 const start=order(offer[0]),before=read();
 for(const patch of [{confirmed:false},{space:3},{card:'red'},{parkingVersion:-1},{currency:'coins'},{account:b.account},{price:'2000'}])
  assert.equal((await post({...start,...patch})).status,400);
 assert.equal((await post(start,b)).status,403);
 assert.equal((await post({...start,server:2})).code,'GARAGE_FRIEND_ROOM');
 assert.equal((await post({...start,price:1})).code,'GARAGE_PARK_PRICE');
 assert.equal((await post(start)).code,'GARAGE_PARK_LEVEL');
 assert.deepEqual(read(),before);assert.equal(market().workshop.marketPurchases.length,0);
 save({...read(),xp:garageXpForLevel(20)});
 assert.equal((await post(order(offer[1]))).code,'GARAGE_PARK_LEVEL');
 send(request(2,'pear-1'));assert.equal((await post(start)).code,'GARAGE_PARK_QUOTE');
 const green=order(offer[0]),old=read();
 assert.equal((await post({...green,expectedEnergy:1000})).code,'GARAGE_PARK_QUOTE');
 db.exec("CREATE TRIGGER no_card_receipt BEFORE INSERT ON garage_market_purchases BEGIN SELECT RAISE(ABORT,'cancel test card'); END");
 assert.throws(()=>store.garageWorkshopAction(a.account,green,a.context),/cancel test card/);
 assert.deepEqual(read(),old);db.exec('DROP TRIGGER no_card_receipt');
 const all=await Promise.all([post(green),post(green),post(green)]);
 assert.ok(all.every(r=>r.status===200));
 assert.equal(all.filter(r=>!r.replayed).length,1);
 const {purchase,garage}=all[0];
 assert.equal(purchase.space,5);assert.equal(purchase.energyBefore,5000);assert.equal(purchase.energyAfter,3000);
 assert.equal(garage.parking.spaces[4].open,true);assert.equal(garage.parking.spaces[5].open,false);
 assert.equal((await post(order(offer[0]))).code,'GARAGE_PARK_OWNED');
 assert.equal((await post({...green,price:9})).code,'GARAGE_WORKSHOP_REQUEST_CONFLICT');
 send(request(5,'pear-4'));assert.equal(state(b).parking.spaces[4].instanceId,'pear-4');
 save({...read(),xp:garageXpForLevel(30),energy:2999});
 assert.equal((await post(order(offer[1]))).code,'GARAGE_PARK_ENERGY');
 save({...read(),energy:3000});
 const red=order(offer[1]);const r=await post(red);
 assert.equal(r.purchase.energyAfter,0);assert.equal(r.purchase.space,6);
 assert.equal((await post(red)).replayed,true);assert.equal(state().energy,0);
 assert.equal(state().parking.spaces.every(s=>s.open),true);
 assert.equal(state().parking.spaces[4].instanceId,'pear-4');
 assert.equal(market().workshop.marketPurchases.length,2);
 assert.equal(a.profile().coins,3000);assert.equal(state().wrenches,30);
});

test('车位卡 · 红卡可独立购买，不能借用旧市场凭证或在训练中调整',t=>{
 const {store,a,b,send,state,tick,first}=setup(t,30);
 const open=()=>store.garageWorkshopAction(a.account,{action:'openMarket',requestId:randomUUID(),
  expectedVersion:store.getGarageWorkshop(a.account).workshop.version},a.context).workshop;
 const old=open(),latest=open();
 const body={action:'buyParkingCard',offerId:'parking-red',price:3000,currency:'energy',confirmed:true,
  expectedVersion:latest.version,marketReceiptId:latest.marketOpenReceiptId,parkingVersion:0,
  requestId:randomUUID(),expectedEnergy:5000,server:1};
 const buy=(order=body,ctx=a.context)=>store.garageWorkshopAction(a.account,order,ctx);
 assert.throws(()=>buy({...body,marketReceiptId:old.marketOpenReceiptId}),{code:'GARAGE_MARKET_OPEN_REQUIRED'});
 assert.throws(()=>buy(body,b.context),{code:'GARAGE_FRIEND_ROOM'});
 const lesson=send({action:'train',mode:'basic',instanceId:first}).training;
 assert.throws(()=>buy(),/训练/);assert.equal(state().energy,5000);
 tick(60000);send({action:'finishTraining',trainingId:lesson.trainingId});buy();
 const [green,red]=state().parking.spaces.slice(4);
 assert.equal(green.open,false);assert.equal(red.open,true);assert.equal(state().energy,2000);
});

test('车位卡 · 取消、重复点击、购买回执丢失或错位后按真实车位重读',async t=>{
 const {default:client}=await import('./helpers/garage-workshop-client-harness.cjs');
 for(const kind of ['ok','stale','lost']){
  const {store,a,now,tick,state}=setup(t,20,4);
  const writes=[];
  const e=client.createGarageWorkshopHarness({profile:a.profile(),owner:a.account,now,advance:tick,
   request:(url,options)=>{
    if(url.startsWith('/api/garage/workshop/action')){
     writes.push(options.body.action);
     const result=store.garageWorkshopAction(a.account,structuredClone(options.body),a.context);
     if(options.body.action==='buyParkingCard'){
      if(kind==='lost')throw Error('未接到购买结果');
      if(kind==='stale')result.purchase.space=6;
     }
     return result;
    }
    return url.startsWith('/api/garage/workshop')?store.getGarageWorkshop(a.account):store.getGarage(a.account);
   }});
  await e.api.openMarket();await client.settle();
  e.button('车位卡').click();
  assert.equal(e.button('需要 30 级').disabled,true);
  e.button('购买绿色车位卡').click();e.button('再想想').click();
  assert.deepEqual(writes,['openMarket']);assert.equal(state().energy,5000);
  e.button('购买绿色车位卡').click();
  const submit=e.button('确认购买并使用');
  submit.click();submit.click();await client.settle();
  assert.equal(state().energy,3000);assert.equal(state().parking.spaces[4].open,true);
  assert.deepEqual(writes,['openMarket','buyParkingCard']);
  assert.equal(e.button('已开放').disabled,true);
  assert.equal(e.get('.garage-workshop-status').getAttribute('role'),kind==='ok'?'status':'alert');
  e.get('.garage-card-park').click();await client.settle();
  assert.equal(e.garage.mode,'parking');
  assert.equal(e.api.visible,false);
  e.garage.close();e.dispatch('pagehide');
 }
});

test('新车 · 计时只供车主查看，等满一分钟仍需亲自收车，读取访客资料不增加车辆',async t=>{
 const g=setup(t,1,2),{a,b,store,state,tick,now,request,send}=g;
 const call=await activityApi(t,g),route=(body)=>call(a,'garage/workshop/action',body);
 const time=now(),before=state();
 assert.equal(before.newCar,undefined);
 const work=await route({action:'startResearch',recipeId:'local-apple-car',requestId:randomUUID(),expectedVersion:0});
 assert.equal(work.status,200);
 assert.deepEqual(work.garage.newCar,{startedAt:time,readyAt:time+60000});
 assert.equal(state(b).newCar,undefined);
 const finish={action:'finishResearch',expectedVersion:1,requestId:randomUUID(),jobId:work.workshop.activeResearch.jobId};
 tick(59999);assert.equal((await route(finish)).status,409);
 assert.deepEqual(state().newCar,work.garage.newCar);tick(1);
 assert.deepEqual(state().cars,before.cars);
 assert.throws(()=>send(request(2,'pear-1')),{code:'GARAGE_WORKSHOP_BUSY'});
 const r=await route(finish);
 assert.equal(r.status,200);assert.equal(r.garage.newCar,undefined);
 const id=r.researchCompletion.outputInstanceId;
 assert.equal(state().parking.spaces[1].instanceId,'');
 assert.equal(state().cars.find(c=>c.instanceId===id).researchJobId,finish.jobId);
 send(request(2,id));assert.equal(state().parking.spaces[1].instanceId,id);
 assert.equal(state().selectedCarId,before.selectedCarId);assert.equal(state().cars.length,3);
 assert.equal(state().energy,before.energy-500);
 assert.equal(store.getGarageWorkshop(a.account).workshop.researchHistory.length,1);
});

test('新车 · 从工坊建议空车位前重读，另一窗口先停的车不会被换下',async t=>{
 const {a,send,request,state,store,positions,now}=setup(t,1,6);
 let count=0;
 const e=garageClient.createGarageHarness({profile:a.profile(),now,request:(_,options)=>{
  if(options.method)return send(options.body);
  if(++count===2)send(request(2,'pear-1'));
  return store.getGarage(a.account);
 }});
 e.context.BoxScenes={current:'garage'};
 await e.events['box:scenechanged']({detail:{id:'garage'}});await garageClient.settle();
 const version=state().parking.version;
 e.api.openParking(2,{version,instanceId:'pear-5'});await garageClient.settle();
 assert.equal(e.get('.garage-bay-go'),null);
 assert.match(e.get('.garage-bay-notice').textContent,/状态已变/);
 assert.equal(positions()[1],'pear-1');assert.equal(state().parking.version,version+1);
 assert.equal(e.requests.filter(row=>row.options.body?.action==='parkCar').length,0);
 e.api.close();
});

function retire(g,instanceId,nextId=g.state().selectedCarId){
 const {parking,retirement,cars}=g.state();
 return {action:'retireCar',server:1,instanceId,nextId,ticket:retirement.tickets[cars.findIndex(c=>c.instanceId===instanceId)],version:parking.version,
  confirmed:true,requestId:randomUUID()};
}
test('退役 · 同款按编号清车位，保留未选车辆、等级与收藏，最后一辆不能退',async t=>{
 const g=setup(t,6,4),{a,b,read,save,state,send,request,positions,first}=g;
 const d=read();d.cars[1].paintId='red';d.cars[1].tuneTier=2;d.cars[2].xp=21;d.dreamWings=1;
 d.cars[1].charmId='42000032';save(d);send(request(2,'pear-1'));send(request(3,'pear-2'));
 const before=state(),coins=a.profile().coins,order=retire(g,'pear-1');
 assert.equal(state(b).retirement,undefined);
 const api=await activityApi(t,g),post=(body,p=a)=>api(p,'garage/action',body);
 for(const patch of [{server:'1'},{confirmed:false},{version:-1},{instanceId:2},{nextId:''},{ticket:[]},{bonus:0},{requestId:''}])
  assert.equal((await post({...order,...patch})).status,400);
 assert.equal((await post(order,b)).code,'GARAGE_RETIRE_ROOM');
 assert.equal((await post({...order,server:20})).code,'GARAGE_RETIRE_ROOM');
 assert.equal((await post({...order,instanceId:'not-my-car'})).code,'GARAGE_RETIRE_CHANGED');
 assert.equal((await post({...order,instanceId:'pear-2'})).code,'GARAGE_RETIRE_CHANGED');
 assert.equal((await post({...order,nextId:'pear-3'})).code,'GARAGE_RETIRE_NEXT');
 assert.deepEqual(state(),before);
 const replies=await Promise.all([post(order),post(order),post(order)]);
 assert.ok(replies.every(r=>r.status===200));assert.equal(replies.filter(r=>!r.replayed).length,1);
 const after=state(),receipt=after.retirement.last;
 assert.equal(receipt.instanceId,'pear-1');assert.equal(receipt.space,2);assert.equal(receipt.reward,null);
 assert.ok(replies.every(r=>r.retired.requestId===receipt.requestId));
 assert.deepEqual(after.cars,before.cars.filter(c=>c.instanceId!=='pear-1'));
 assert.deepEqual(positions(),[first,'','pear-2','','','']);
 for(const key of ['level','energy','wrenches','xp','toolboxes','eggCrystals','tasks','charmCase','tutorial'])assert.deepEqual(after[key],before[key]);
 assert.equal(a.profile().coins,coins);assert.equal(state(b).retirement,undefined);
 assert.throws(()=>send({...order,instanceId:'pear-2'}),{code:'GARAGE_RETIRE_REUSED'});
 assert.throws(()=>send({...order,requestId:randomUUID()}),{code:'GARAGE_RETIRE_CHANGED'});
 const removed=send(retire(g,first,'pear-3'));
 assert.equal(removed.retired.space,1);assert.deepEqual(positions(),['pear-3','','pear-2','','','']);
 send(retire(g,'pear-3','pear-2'));assert.deepEqual(positions(),['pear-2','','','','','']);
 const last=read();assert.equal(last.cars.length,1);
 assert.throws(()=>send(retire(g,'pear-2')),{code:'GARAGE_RETIRE_LAST'});assert.deepEqual(read(),last);
 const old=send(order);assert.equal(old.replayed,true);assert.deepEqual(old.retired,receipt);assert.deepEqual(old.garage.cars,state().cars);
 assert.throws(()=>send({action:'selectCar',instanceId:first}),{code:'GARAGE_CAR_NOT_OWNED'});
 assert.throws(()=>send({action:'claimStarter'}),{code:'GARAGE_STARTER_CLAIMED'});
 assert.ok(send({action:'train',instanceId:'pear-2',mode:'basic',lesson:true}).training);
});

test('退役 · 旧车位、改装、训练中途、离开本房间和存档写入失败不能导致误退',t=>{
 const g=setup(t,1,3),{a,actors,read,save,db,send,request,state,first,tick}=g;
 const original=retire(g,'pear-2');send(request(2));
 assert.throws(()=>send(original),{code:'GARAGE_RETIRE_CHANGED'});
 const sorted=retire(g,'pear-2'),d=read();d.cars[2].xp+=1;save(d);
 assert.throws(()=>send(sorted),{code:'GARAGE_RETIRE_CHANGED'});
 const start=send({action:'train',mode:'basic',instanceId:first}).training;
 const during=retire(g,'pear-2');assert.throws(()=>send(during),{code:'GARAGE_TRAINING_ACTIVE'});
 tick(60000);assert.throws(()=>send(during),{code:'GARAGE_TRAINING_ACTIVE'});
 send({action:'finishTraining',trainingId:start.trainingId});
 assert.throws(()=>send(during),{code:'GARAGE_RETIRE_CHANGED'});
 const cmd=retire(g,'pear-2'),before=state(),room=actors.get(a.account);
 for(const patch of [{scene:'home'},{server:2},{owner:g.b.account},{teamId:6},{sessionId:'another'}]){
  actors.set(a.account,{...room,...patch});assert.throws(()=>send(cmd),{code:'GARAGE_RETIRE_ROOM'});
 }
 actors.set(a.account,room);
 db.exec("CREATE TRIGGER refuse_retire BEFORE UPDATE ON garage_state BEGIN SELECT RAISE(ABORT,'retire write'); END");
 assert.throws(()=>send(cmd),/retire write/);assert.deepEqual(state(),before);
 assert.equal(db.prepare('SELECT count(*) n FROM garage_retirements').get().n,0);
 db.exec('DROP TRIGGER refuse_retire');
 assert.equal(send(cmd).retired.space,0);assert.equal(state().cars.length,2);
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('退役 · 兑换车的资格不返还，重放旧兑换不扣能量，另一次双车研发不占首兑',t=>{
 const g=setup(t,1,1),{read,save,send,state}=g;
 const deal={action:'exchangeCar',carId:'41000099',energy:1000,scoops:0};
 const d=read();d.cars.push({id:deal.carId,instanceId:'pair-new',name:'冰淇淋',xp:0,researchJobId:'from-pair'});
 save(d);send(retire(g,'pair-new'));assert.deepEqual(state().retirement.spent,[]);
 const before=state().energy;send(deal);const car=state().cars.at(-1);
 send(retire(g,car.instanceId));assert.deepEqual(state().retirement.spent,[deal.carId]);
 assert.throws(()=>send(deal),{code:'GARAGE_EXCHANGE_RETIRED'});
 assert.equal(state().energy,before-1000);assert.equal(state().cars.length,1);
});

test('退役 · 研发中或尚未收车不可退，退掉新车后原收据与车间进度保留，重试不召回',async t=>{
 const g=setup(t,1,2),{a,store,send,state,tick}=g;
 const call=await activityApi(t,g),post=body=>call(a,'garage/workshop/action',body);
 const work=await post({action:'startResearch',recipeId:'local-apple-car',expectedVersion:0,requestId:randomUUID()});
 const pending=retire(g,'pear-1');assert.throws(()=>send(pending),{code:'GARAGE_WORKSHOP_BUSY'});
 tick(60000);assert.throws(()=>send(pending),{code:'GARAGE_WORKSHOP_BUSY'});
 const order={action:'finishResearch',jobId:work.workshop.activeResearch.jobId,expectedVersion:1,requestId:randomUUID()};
 const received=await post(order),done=received.researchCompletion,id=done.outputInstanceId;
 assert.equal(received.status,200);
 assert.throws(()=>send(pending),{code:'GARAGE_RETIRE_CHANGED'});
 send(retire(g,id));const after=state();
 const book=store.getGarageWorkshop(a.account).workshop,original=book.researchHistory[0];
 assert.deepEqual(original.researchCompletion,done);assert.equal(original.retired.instanceId,id);
 assert.equal(original.retired.jobId,done.jobId);assert.equal(original.retired.model,done.output.id);
 assert.equal((await post(order)).replayed,true);assert.deepEqual(state(),after);
 assert.ok(!after.cars.some(c=>c.instanceId===id));assert.equal(after.energy,4500);
});

function newOutput(g){
 const {a,store,tick}=g;
 const work=store.getGarageWorkshop(a.account).workshop;
 const post=body=>store.garageWorkshopAction(a.account,{...body,requestId:randomUUID()},a.context);
 const active=post({action:'startResearch',recipeId:'local-apple-car',expectedVersion:work.version});
 tick(60000);
 const jobId=active.workshop.activeResearch.jobId;
 const {researchCompletion:r}=post({action:'finishResearch',jobId,expectedVersion:work.version+1});
 return {...retire(g,r.outputInstanceId),sourceJobId:jobId};
}

test('新车丢弃 · 原单核对、同名错车、只结一次和两种请求不能混用',async t=>{
 const g=setup(t,1,2),{a,b,state,store,read,db}=g;
 const call=await activityApi(t,g),post=(body,p=a)=>call(p,'garage/action',body);
 const cmd=newOutput(g),before=state(),original=read();
 assert.deepEqual(before.retirement.discardable,{jobId:cmd.sourceJobId,instanceId:cmd.instanceId});
 assert.equal(state(b).retirement,undefined);
 for(const sourceJobId of ['',false,12,null,{},'x'.repeat(161)])assert.equal((await post({...cmd,sourceJobId})).status,400);
 assert.equal((await post({...cmd,sourceJobId:randomUUID()})).code,'GARAGE_RETIRE_OUTPUT');
 assert.equal((await post({...retire(g,'pear-1'),sourceJobId:cmd.sourceJobId})).code,'GARAGE_RETIRE_OUTPUT');
 assert.equal((await post(cmd,b)).code,'GARAGE_RETIRE_ROOM');
 assert.equal((await post({...cmd,confirmed:false})).code,'GARAGE_RETIRE_FIELDS');
 assert.deepEqual(read(),original);
 const results=await Promise.all([post(cmd),post(cmd),post(cmd)]);
 assert.equal(results.filter(r=>r.replayed===true).length,2);
 assert.ok(results.every(r=>r.status===200&&r.retired.sourceJobId===cmd.sourceJobId&&r.retired.reward===null));
 const {sourceJobId,...generic}=cmd;
 assert.equal((await post(generic)).code,'GARAGE_RETIRE_REUSED');
 assert.equal((await post({...cmd,sourceJobId:randomUUID()})).code,'GARAGE_RETIRE_REUSED');
 assert.deepEqual(state().cars,before.cars.slice(0,-1));assert.equal(state().energy,before.energy);
 assert.equal(db.prepare('SELECT count(*) n FROM garage_retirements').get().n,1);
 assert.equal(state().retirement.discardable,undefined);assert.equal(read().newOutput,undefined);
 assert.equal(store.getGarageWorkshop(a.account).workshop.researchHistory[0].retired.discarded,true);
});

test('新车丢弃 · 停放后收回、换车后切回、升级、改装或旧存档均不可从收车页丢弃',t=>{
 for(const mode of ['park','select','xp','tune','old','later']){
  const g=setup(t,1,1),{send,request,first,state,read,save}=g;
  const order=newOutput(g),{instanceId,sourceJobId}=order;
  if(mode==='park'){
   send(request(2,instanceId));send(request(2,''));
  }else if(mode==='select'){
   send({action:'selectCar',instanceId});send({action:'selectCar',instanceId:first});
  }else{
   const d=read();
   if(mode==='xp')d.cars[1].xp++;
   if(mode==='tune')d.cars[1].tuneTier=1;
   if(mode==='old')delete d.newOutput;
   if(mode==='later')d.wrenches=30;
   save(d);
   if(mode==='later'){newOutput(g);const stale=read();stale.newOutput=instanceId;save(stale);}
  }
  const before=read();
  assert.equal(state().retirement.discardable,undefined,mode);
  assert.throws(()=>send({...retire(g,instanceId),sourceJobId}),{code:'GARAGE_RETIRE_OUTPUT'});
  assert.throws(()=>send(order),/车库有变化|刚收取的新车/);
  assert.deepEqual(read(),before);
 }
});

test('新车丢弃页面 · 重新读取同辆车，返回、跨站、车位变化和原单不符都不误退',async t=>{
 for(const mode of ['cancel','old','new','wrong','lost','gone']){
  const g=setup(t,1,1),{a,store,now,tick,send,state,request}=g;
  const order=newOutput(g),{instanceId,sourceJobId:jobId,version,ticket}=order;
  const proposal={jobId,instanceId,version,ticket,account:a.account,server:1};
  let opens=0,posts=0;
  const e=garageClient.createGarageHarness({profile:a.profile(),now,advance:tick,request:(_,options)=>{
   if(!options.method)return store.getGarage(a.account);
   posts++;
   assert.equal(options.body.sourceJobId,jobId);assert.equal(options.body.instanceId,instanceId);
   if(mode==='gone')throw Error('未送达');
   const result=send(options.body);
   if(mode==='wrong')delete result.retired.sourceJobId;
   if(mode==='lost')throw Error('已保存，未收到回复');
   return result;
  }});
  e.context.BoxScenes={current:'garage'};
  e.context.BoxGarageWorkshop={openResearch:()=>{opens++;}};
  await e.events['box:scenechanged']({detail:{id:'garage'}});await garageClient.settle();
  const open=()=>e.api.openNewDiscard(proposal);
  assert.equal(e.api.openNewDiscard({...proposal,server:2}),false);
  assert.equal(e.api.openNewDiscard({...proposal,account:g.b.account}),false);
  if(mode==='old')send(request(2,instanceId));
  assert.equal(open(),true);await garageClient.settle();
  if(mode==='old'){
   assert.equal(e.button('确认丢弃'),undefined);e.button('返回研发').click();
   assert.equal(posts,0);assert.equal(opens,1);e.api.close();continue;
  }
  assert.equal(e.button('确认退役'),undefined);
  const button=e.button('确认丢弃');assert.ok(button);assert.equal(posts,0);
  if(mode==='cancel'){
   e.button('再想想').click();button.click();assert.equal(opens,1);
   assert.equal(posts,0);assert.equal(state().cars.length,2);e.api.close();continue;
  }
  if(mode==='new')send(request(2,instanceId));
  button.click();button.click();await garageClient.settle();assert.equal(posts,1);
  assert.equal(e.get('.retire-stamp'),null);assert.equal(e.button('确认丢弃'),undefined);
  e.button('核对丢弃记录').click();await garageClient.settle();
  if(mode==='gone'||mode==='new'){
   assert.equal(state().cars.length,2);assert.equal(e.get('.retire-stamp'),null);
   e.button('返回研发').click();
  }else{
   assert.equal(state().cars.length,1);assert.equal(e.get('.retire-stamp').textContent,'已丢弃');
   e.button('查看研发记录').click();
  }
  assert.equal(opens,1);assert.equal(posts,1);e.api.close();
 }
});

test('退役页面 · 二次确认、同名赛车换号、重复点击、中断与错单，重读只查不退',async t=>{
 for(const kind of ['ok','wrong','detached','lost','neverSent','stale']){
  const g=setup(t,1,3),{a,store,now,tick,send,read,positions,request}=g;
  send(request(2));
  const e=garageClient.createGarageHarness({profile:a.profile(),now,advance:tick,request:(_,options)=>{
   if(!options.method)return store.getGarage(a.account);
   if(kind==='neverSent')throw Error('退役请求未送达');
   const result=send(options.body);
   if(kind==='wrong')result.retired.instanceId='pear-2';
   if(kind==='detached')result.garage.retirement.last.number=1;
   if(kind==='lost')throw Error('已保存，未收到回复');
   return result;
  }});
  e.context.BoxScenes={current:'garage'};
  await e.events['box:scenechanged']({detail:{id:'garage'}});
  e.get('.garage-floor-parked').click();e.button('退役').click();
  assert.match(e.get('.retire-vehicle').textContent,/#02/);
  assert.match(e.get('.retire-slot').textContent,/腾出 2/);
  const stale=e.button('确认退役');e.button('再想想').click();stale.click();
  assert.equal(positions()[1],'pear-1');assert.equal(read().cars.length,3);
  e.button('退役').click();
  if(kind==='stale')send(request(2,'pear-2'));
  const yes=e.button('确认退役');yes.click();yes.click();await garageClient.settle();
  if(kind!=='ok'){
   assert.equal(e.get('.retire-stamp'),null);assert.equal(e.button('确认退役'),undefined);
   e.button('核对退役记录').click();await garageClient.settle();
  }
  const changed=['neverSent','stale'].includes(kind);
  assert.equal(read().cars.length,changed?3:2);
  assert.equal(e.requests.filter(q=>q.options.body?.action==='retireCar').length,1);
  if(changed){assert.equal(e.get('.retire-stamp'),null);assert.ok(e.button('返回我的赛车'));continue;}
  assert.match(e.get('.retire-stamp').textContent,/已退役/);
  e.button('我的赛车').click();await garageClient.settle();
  e.button('最近退役').click();assert.match(e.get('.garage-retire-card').textContent,/原编号 #02/);
  e.button('返回车库').click();assert.equal(e.get('.garage-floor-parked'),null);
  assert.equal(e.requests.filter(q=>q.options.body?.action==='retireCar').length,1);
 }
});
test('退役页面 · 最后一辆提示，车库外的便携图册不能发起退役',async t=>{
 const {a,store,now,tick}=setup(t,1,1);
 const e=garageClient.createGarageHarness({profile:a.profile(),now,advance:tick,request:()=>store.getGarage(a.account)});
 e.context.BoxScenes={current:'garage'};await e.events['box:scenechanged']({detail:{id:'garage'}});
 e.get('.garage-floor-apple').click();e.button('退役').click();
 assert.equal(e.button('确认退役'),undefined);
 assert.match(e.get('.garage-retire-card').textContent,/最后一辆小车了，不能退役/);
 e.api.close();e.context.BoxScenes.current='home';e.api.openCars();await garageClient.settle();
 e.get('.garage-cars-owned').click();assert.equal(e.button('退役'),undefined);
 assert.equal(e.requests.filter(q=>q.options.body?.action==='retireCar').length,0);
});
