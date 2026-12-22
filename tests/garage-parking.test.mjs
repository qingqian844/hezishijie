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
