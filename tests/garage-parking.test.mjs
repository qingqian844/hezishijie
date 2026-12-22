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
