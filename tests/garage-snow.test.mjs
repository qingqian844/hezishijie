import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';

const names=['雪小鸭','小白熊','雪橇车','高级雪橇车','豪华麋鹿雪橇车'];
const model=i=>String(41000041+i);
const swap=(instanceId,i=0)=>({action:'researchSnow',instanceId,previousTier:i,fromId:model(i),
 toId:model(i+1),confirmed:true,server:1,requestId:randomUUID()});

function setup(t){
 const g=sceneActivity(t,{getPresence:id=>g.actors.get(id)});
 const {store,actors,player,now,db,tick}=g,a=player('夏日雪花','garage'),b=player('冰城小熊','garage');
 store.respondFriend(a.account,store.requestFriend(b.account,a.account).request.id,'accept');
 function visit(p,host=p){
  p.visit('garage');
  Object.assign(actors.get(p.account),{online:true,authenticated:true,owner:host.account});
  store.savePosition(p.account,{scene:'garage',server:1,visitOwner:host.account});
 }
 visit(a);visit(b,a);
 const send=(body,p=a)=>store.garageAction(p.account,body,p.context);
 const market=(body,p=a)=>store.garageWorkshopAction(p.account,body,p.context);
 const original=send({action:'claimStarter'}).garage.selectedCarId;
 const rival=send({action:'claimStarter'},b).garage.selectedCarId;
 const state=()=>store.getGarage(a.account).garage;
 const read=()=>JSON.parse(db.prepare('SELECT data FROM garage_state WHERE account=?').get(a.account).data);
 const save=data=>db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(data),a.account);
 const book=()=>store.getGarageWorkshop(a.account).workshop;
 function order(){
  const {workshop,garage}=market({action:'openMarket',requestId:randomUUID(),expectedVersion:book().version});
  return {action:'buySnow',requestId:randomUUID(),expectedVersion:workshop.version,server:1,
   offerId:model(0),confirmed:true,marketReceiptId:workshop.marketOpenReceiptId,currency:'energy',price:1000,expectedEnergy:garage.energy};
 }
 const buy=()=>market(order()).purchase.instanceId;
 const plan=id=>state().tuning.find(p=>p.instanceId===id);
 function training(id){
  const {trainingId}=send({action:'train',instanceId:id,mode:'basic'}).training;
  tick(60000);send({action:'finishTraining',trainingId});
 }
 function lessons(){
  training(original);send({action:'claimTrainingLesson'});
  const {lessonId}=send({action:'startRaceLesson'});
  tick(4000);send({action:'tapRaceBubble',lessonId});tick(3000);send({action:'claimRaceLesson',lessonId});
 }
 function duel(id,whileActive){
  const act=(p,body)=>store.garagePkAction(p.account,{...body,requestId:randomUUID(),expectedVersion:store.getGaragePk(p.account).garagePk.version});
  const {pkId}=act(b,{action:'invite',garageOwner:a.account,ownCarInstanceId:rival,opponentCarInstanceId:id}).pk;
  const {pk}=act(a,{action:'accept',pkId});
  whileActive?.();
  tick(pk.readyAt-now());store.sweepGaragePk();
 }
 return {...g,a,b,visit,read,save,send,market,state,book,order,buy,plan,training,lessons,duel,original,rival};
}

test('冰雪系列 · 市场只售能量入门车，核对报价与本人站台，仅扣一次',async t=>{
 const x=setup(t),{a,b,store,book,order,state,original}=x;
 const api=await activityApi(t,x),post=(body,p=a)=>api(p,'garage/workshop/action',body);
 const {snowEntry}=store.getGarageWorkshop(a.account).catalog;
 assert.deepEqual([snowEntry.name,snowEntry.price,snowEntry.currency,snowEntry.originalPrice],['雪小鸭',1000,'energy',null]);
 const series=store.getGarage(a.account).catalog.snowSeries;
 assert.deepEqual(series.map(c=>c.name),names);
 for(const [tier,car] of series.entries()){
  assert.equal(car.id,model(tier));assert.equal(car.tier,tier);
  assert.match(readFileSync('public'+car.image,'utf8'),/<svg /);
 }
 const old=order(),q=order(),coins=a.profile().coins;
 for(const patch of [{price:1},{currency:'crystals'},{confirmed:false},{expectedEnergy:'5000'},{quantity:99},{offerId:model(1)},{account:b.account}])
  assert.equal((await post({...q,...patch})).status,400);
 assert.equal((await post({...q,expectedEnergy:4999})).code,'GARAGE_SNOW_CHANGED');
 assert.equal((await post({...q,server:2})).code,'GARAGE_FRIEND_ROOM');
 assert.equal((await post({...q,marketReceiptId:old.marketReceiptId})).code,'GARAGE_MARKET_OPEN_REQUIRED');
 assert.equal((await post(q,b)).status,403);
 assert.equal(book().marketPurchases.length,0);
 const r=await Promise.all([post(q),post(q)]);
 assert.equal(r.filter(v=>v.replayed).length,1);assert.deepEqual(r[0].purchase,r[1].purchase);
 assert.deepEqual([state().energy,state().selectedCarId,state().cars.length,a.profile().coins],[4000,original,2,coins]);
 assert.deepEqual(book().marketPurchases,[r[0].purchase]);
 assert.equal(r[0].purchase.instanceId,state().cars[1].instanceId);
 assert.equal((await post(order())).code,'GARAGE_SNOW_OWNED');
 assert.equal((await post({...q,expectedEnergy:4000})).code,'GARAGE_WORKSHOP_REQUEST_CONFLICT');
 assert.equal(state().energy,4000);
});

test('冰雪系列 · 五件材料需绑定车型与档次，真实训练和好友完赛可研发四次，原单重查不倒退',t=>{
 const x=setup(t),{store,plan,state,buy,duel,send,training,a,b,market,order}=x;
 const id=buy(),first=swap(id);
 const owned=()=>state().cars.find(c=>c.instanceId===id);
 send({action:'selectCar',instanceId:id});
 assert.throws(()=>send(first),{code:'GARAGE_SNOW_PARTS'});
 assert.throws(()=>send({...first,parts:[]}),{code:'GARAGE_FIELDS'});
 for(const patch of [{confirmed:false},{fromId:model(2)},{previousTier:1},{toId:model(4)},{requestId:''}])
  assert.throws(()=>send({...first,...patch}),{code:'GARAGE_SNOW_ORDER'});
 assert.throws(()=>send(first,b),{code:'GARAGE_SNOW_ROOM'});
 assert.throws(()=>send({...first,server:20}),{code:'GARAGE_SNOW_SERVER'});
 assert.throws(()=>send({...first,instanceId:x.rival}),{code:'GARAGE_SNOW_CHANGED'});
 assert.throws(()=>send({action:'tuneCar',instanceId:id,previousTier:0}),{code:'GARAGE_SNOW_CONFIRM'});
 const materials=[];
 send({action:'buySupply',kind:'wrenches',quantity:30});
 for(let i=0;i<4;i++){
  assert.equal(plan(id).finishes,0);assert.equal(plan(id).parts.filter(p=>p.source).length,0);
  const body=i===0?first:swap(id,i);
  training(id);assert.equal(plan(id).parts[4].source,'训练');
  for(let k=1;k<=4;k++){
   duel(id,()=>assert.throws(()=>send(body),{code:'GARAGE_PK_BUSY'}));
   assert.equal(plan(id).parts.filter(p=>p.source).length,k+1);
  }
  if(!i){
   send({action:'fitCharm',instanceId:id,version:0,charmId:state().charmCase.owned[0]});
   send({action:'paintCar',instanceId:id,previousPaintId:'',paintId:'ocean'});
  }
  assert.equal(plan(id).ready,true);
  const before=owned(),energy=state().energy;
  const {snowReceipt:r}=send(body);
  materials.push(...r.parts);
  assert.deepEqual(r,state().snowHistory[i]);assert.equal(state().energy,energy);
  const after=owned(),guest=store.getGarage(b.account,a.account).garage;
  assert.deepEqual([after.id,after.name,after.quality,after.series],[model(i+1),names[i+1],r.quality,'冰雪系列']);
  assert.equal(after.stats.speed,before.stats.speed+2);
  assert.equal(after.xp,before.xp);assert.equal(after.charmId,before.charmId);assert.equal(after.paintId,'ocean');
  assert.equal(after.receivedAt,before.receivedAt);assert.equal(state().parking.spaces[0].instanceId,id);
  assert.equal(state().cars.length,2);assert.ok(!state().cars.some(c=>c.id===before.id));
  assert.equal(guest.snowHistory,undefined);assert.equal(guest.tuning,undefined);
  assert.equal(guest.cars.find(c=>c.instanceId===id).image,after.image);
  assert.deepEqual(send(body).snowReceipt,r);assert.equal(send(body).replayed,true);
  assert.throws(()=>send(swap(id,i)),{code:'GARAGE_SNOW_CHANGED'});
 }
 assert.deepEqual(materials,Array.from({length:20},(_,i)=>String(43000051+i)));
 assert.equal(plan(id).next,null);
 assert.throws(()=>send(swap(id,4)),{code:'GARAGE_SNOW_ORDER'});
 assert.throws(()=>send({...swap(id,1),requestId:first.requestId}),{code:'GARAGE_SNOW_REQUEST'});
 assert.throws(()=>market(order()),{code:'GARAGE_SNOW_OWNED'});
 const fresh=createStore({filename:x.filename,now:x.now,getLiveActor:p=>x.actors.get(p)});
 try{
  const old=fresh.garageAction(a.account,first,a.context);
  assert.equal(old.replayed,true);assert.equal(old.snowReceipt.toId,model(1));
  assert.equal(old.garage.snowHistory.length,4);
  assert.equal(old.garage.cars.find(c=>c.instanceId===id).id,model(4));
 }finally{fresh.close();}
});

test('冰雪系列 · 新手训练营首档可用，回滚、忙碌与跨会话不改变赛车',async t=>{
 const x=setup(t),{a,b,db,store,read,plan,send}=x,api=await activityApi(t,x);
 x.lessons();const id=x.buy(),q=swap(id);
 assert.ok(plan(id).parts.every(p=>p.source==='新手训练营'));
 assert.throws(()=>store.garageAction(a.account,q,b.context),{code:'GARAGE_SNOW_ROOM'});
 const tr=send({action:'train',instanceId:x.original,mode:'basic'}).training;
 assert.throws(()=>send(q),{code:'GARAGE_TRAINING_ACTIVE'});
 x.tick(60000);send({action:'finishTraining',trainingId:tr.trainingId});
 const old=read();
 db.exec("CREATE TRIGGER block_research BEFORE UPDATE ON garage_state BEGIN SELECT RAISE(ABORT,'cancel snow');END;");
 assert.throws(()=>send(q),/cancel snow/);db.exec('DROP TRIGGER block_research');
 assert.deepEqual(read(),old);
 const post=body=>api(a,'garage/action',body);
 const result=await Promise.all([post(q),post(q)]);
 assert.deepEqual(result.map(v=>v.status),[200,200]);
 assert.equal(result.filter(v=>v.replayed).length,1);
 assert.deepEqual(result[0].snowReceipt,result[1].snowReceipt);
 assert.equal(plan(id).ready,false);assert.equal(plan(id).rookie,false);
 assert.equal(plan(x.original).ready,true);
});

test('冰雪系列 · 车库满、能量不足或入账失败不收费',t=>{
 const x=setup(t),{market,order,db,read,save,book}=x,start=read();
 save({...start,energy:999});assert.throws(()=>market(order()),{code:'GARAGE_SNOW_ENERGY'});
 save({...start,cars:Array.from({length:60},(_,i)=>({...start.cars[0],instanceId:i?'apple-'+i:start.selectedCarId}))});
 assert.throws(()=>market(order()),{code:'GARAGE_SNOW_FULL'});
 save(start);
 const q=order();
 db.exec("CREATE TRIGGER block_order BEFORE INSERT ON garage_market_purchases BEGIN SELECT RAISE(ABORT,'cancel purchase');END;");
 assert.throws(()=>market(q),/cancel purchase/);db.exec('DROP TRIGGER block_order');
 assert.deepEqual(read(),start);assert.deepEqual(book().marketPurchases,[]);
 assert.equal(market(q).garage.energy,4000);
});

test('冰雪系列 · 退役后可重新购买，前车的研发单、零件和车位不会转移',t=>{
 const x=setup(t),{state,plan,send,buy}=x;
 const id=buy(),q=swap(id);
 for(let i=0;i<5;i++)x.duel(id);
 assert.ok(plan(id).ready);
 const ticket=()=>state().retirement.tickets[1];
 const retire=()=>({action:'retireCar',server:1,instanceId:id,nextId:x.original,requestId:randomUUID(),
  ticket:ticket(),version:state().parking.version,confirmed:true});
 const stale=retire();send(q);
 assert.throws(()=>send(stale),{code:'GARAGE_RETIRE_CHANGED'});
 const old=retire();
 assert.equal(send(old).retired.name,'小白熊');
 assert.equal(state().snowHistory,undefined);
 const next=buy();
 assert.notEqual(next,id);assert.equal(plan(next).finishes,0);assert.equal(plan(next).ready,false);
 assert.throws(()=>send(q),{code:'GARAGE_SNOW_CHANGED'});
 assert.equal(send(old).replayed,true);assert.equal(state().cars[1].instanceId,next);
 assert.equal(state().energy,3000);assert.equal(state().parking.spaces[0].instanceId,x.original);
});

test('冰雪系列 · 确认页可取消，双击、错单和回包丢失后按原订单核对，不补扣',async t=>{
 const {default:client}=await import('./helpers/garage-workshop-client-harness.cjs');
 for(const outcome of ['ok','lost','wrong','notSent']){
  const {store,a,now,tick,state}=setup(t);
  const writes=[];
  const e=client.createGarageWorkshopHarness({profile:a.profile(),owner:a.account,now,advance:tick,
   request:(url,options)=>{
    if(url==='/api/garage/workshop/action'){
     const body=structuredClone(options.body);
     writes.push(body.action);
     if(outcome==='notSent'&&body.action==='buySnow')throw Error('未发送');
     const r=store.garageWorkshopAction(a.account,body,a.context);
     if(body.action==='buySnow'){
      if(outcome==='lost')throw Error('收据遗失');
      if(outcome==='wrong')r.purchase.instanceId='wrong-car';
     }
     return r;
    }
    return url==='/api/garage/workshop'?store.getGarageWorkshop(a.account):store.getGarage(a.account);
   }});
  await e.api.openMarket();await client.settle();
  e.button('小车').click();
  e.context.document.body.querySelectorAll('.garage-workshop-offer').find(c=>c.getAttribute('aria-label')==='雪小鸭').click();
  e.button('购买雪小鸭').click();
  const cancel=e.button('确认购买');
  e.button('取消').click();cancel.click();await client.settle();
  assert.deepEqual(writes,['openMarket']);assert.equal(state().energy,5000);
  e.button('购买雪小鸭').click();
  const confirm=e.button('确认购买');
  confirm.click();confirm.click();await client.settle();
  assert.deepEqual(writes,['openMarket','buySnow']);
  if(outcome==='notSent'){
   assert.equal(state().energy,5000);assert.ok(e.button('购买雪小鸭'));assert.equal(e.button('查看小车'),undefined);
   assert.equal(e.get('.garage-workshop-status').getAttribute('role'),'alert');
  }else{
   assert.equal(state().energy,4000);assert.equal(state().cars[1].id,model(0));assert.ok(e.button('查看小车'));
   assert.equal(e.get('.garage-workshop-status').getAttribute('role'),'status');
   if(outcome!=='ok')assert.match(e.get('.garage-workshop-status').textContent,/已查到雪小鸭/);
  }
  e.api.close();e.dispatch('pagehide');
 }
});

test('冰雪系列 · 确认替换时锁定原车和五件材料，取消、旧按钮和中断不触发下一档',async t=>{
 const {default:client}=await import('./helpers/garage-client-harness.cjs');
 for(const outcome of ['ok','lost','wrong','notSent']){
  const x=setup(t),{store,a,now,tick,send,state,plan}=x;
  x.lessons();const id=x.buy(),writes=[];
  const e=client.createGarageHarness({profile:a.profile(),now,advance:tick,request:(_,options)=>{
   if(!options.method)return store.getGarage(a.account);
   const body=structuredClone(options.body);
   writes.push(body);
   if(outcome==='notSent')throw Error('未发送');
   const result=send(body);
   if(outcome==='wrong')result.snowReceipt.parts=[model(1)];
   if(outcome==='lost')throw Error('没有收到研发结果');
   return result;
  }});
  e.context.BoxScenes={current:'garage'};
  await e.events['box:scenechanged']({detail:{id:'garage'}});
  e.api.openCarDetails(id,'cars');e.button('研发').click();await client.settle();
  const first=e.button('开始研发');first.click();
  assert.match(e.get('.garage-snow-warning').textContent,/五件材料.*雪小鸭将被替换/);
  const stale=e.button('确认换车');e.button('再想想').click();stale.click();await client.settle();
  assert.equal(writes.length,0);assert.equal(plan(id).ready,true);
  e.button('开始研发').click();
  const confirm=e.button('确认换车');confirm.click();confirm.click();await client.settle();
  if(outcome==='notSent'){
   assert.equal(state().cars[1].id,model(0));assert.equal(plan(id).ready,true);
   assert.doesNotMatch(e.get('.garage-tune-note').textContent,/上次研发|成功/);
  }else{
   assert.equal(state().cars[1].id,model(1));assert.equal(plan(id).ready,false);
   assert.equal(e.button('开始研发').disabled,true);
   assert.match(e.get('.garage-tune-note').textContent,/小白熊/);
   if(outcome==='wrong')assert.ok(e.errors.some(error=>/结果和车型/.test(error.message)));
  }
  first.click();confirm.click();await client.settle();
  assert.equal(writes.length,1);assert.equal(writes[0].toId,model(1));
  e.api.close();
 }
});
