import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {garageXpForLevel} from '../server/garage-catalog.mjs';
import {garageExpo} from '../server/garage-expo.mjs';
import client from './helpers/garage-workshop-client-harness.cjs';

const start=Date.parse('2027-05-09T00:00:00+08:00'),end=start+14*86400000;
function setup(t,time=start){
 let paused=false;
 const g=sceneActivity(t,{getPresence:id=>g.actors.get(id),isDeploymentDraining:()=>paused});
 const {store,actors,player,now,tick,db}=g;
 tick(time-now());
 const a=player('车展小星星','garage'),id=a.account;
 Object.assign(actors.get(id),{online:true,authenticated:true,owner:id});
 store.savePosition(id,{scene:'garage',server:1,visitOwner:id});
 store.garageAction(id,{action:'claimStarter'},a.context);
 const book=()=>store.getGarageWorkshop(id);
 const act=(body,ctx=a.context)=>store.garageWorkshopAction(id,body,ctx);
 const open=()=>act({action:'openMarket',requestId:randomUUID(),expectedVersion:book().workshop.version});
 const order=(action,offerId,fields)=>{
  const {workshop:w}=book();
  return {action,requestId:randomUUID(),offerId,marketReceiptId:w.marketOpenReceiptId,expectedVersion:w.version,...fields};
 };
 const tools=(quantity=5,totalPrice=4,offerId='local-wrench')=>order('buyMarket',offerId,
  {quantity,totalPrice,server:1,confirmed:true,expoYear:2027});
 const snow=()=>order('buySnow','41000041',{price:800,server:1,expectedEnergy:book().garage.energy,confirmed:true,currency:'energy'});
 return {...g,id,a,store,book,act,open,order,tools,snow,pause:value=>paused=value};
}

test('车展 · 北京时间 5 月 9 日零点起，5 月 23 日恢复，2013 年以前无回放',t=>{
 const {store,book,tick}=setup(t,start-1);
 const catalog=()=>store.garageWorkshopCatalog(),base=catalog();
 assert.equal(base.expo,undefined);
 assert.equal(garageExpo(Date.parse('2012-05-18T12:00:00+08:00')),null);
 assert.equal(garageExpo(Date.parse('2013-05-09T00:00:00+08:00')).year,2013);
 tick();
 const sale=catalog();
 assert.deepEqual(sale.expo,{start,end,year:2027,version:1,percent:80});
 assert.deepEqual(sale,book().catalog);
 assert.deepEqual([...sale.offers,sale.snowEntry,...sale.parkingCards,...sale.showcase].map(o=>[o.listPrice,o.price]),
  [[1,1],[20,16],[20,16],[1000,800],[2000,1600],[3000,2400],[1,1],[1,1],[1,1],
   [1000,800],[1,1],[1,1],[1,1],[1,1]]);
 for(const key of ['machines','recipes','pair','rules'])assert.deepEqual(base[key],sale[key]);
 tick(end-start-1);
 assert.deepEqual(catalog(),sale);
 tick();
 assert.deepEqual(catalog(),base);
 assert.equal(garageExpo(Date.parse('2028-05-09T00:00:00+08:00')).year,2028);
});

test('车展 · 跨开场和闭展不接受旧单，不自动提高扣款，闭展后原单重传仍按旧价',t=>{
 const {order,book,open,act,tools,snow,tick}=setup(t,start-1);
 const regular=()=>order('buyMarket','local-energy',{quantity:2});
 open();const early=regular();
 tick();
 assert.throws(()=>act(early),{code:'GARAGE_EXPO_QUOTE'});
 open();const atOpen=tools(),r=act(atOpen);
 assert.equal(r.purchase.totalPrice,4);
 tick(end-start-1);
 assert.equal(act(tools(2,32,'local-energy')).purchase.amount,2000);
 const late=tools(),s=snow(),full=regular();
 tick();
 const before=book();
 for(const body of [late,s,full])assert.throws(()=>act(body),{code:'GARAGE_EXPO_QUOTE'});
 const same=act(atOpen);
 assert.deepEqual(same.purchase,r.purchase);assert.equal(same.replayed,true);
 assert.deepEqual(book(),before);
 open();
 assert.throws(()=>act(tools()),{code:'GARAGE_EXPO_QUOTE'});
 assert.throws(()=>act(snow()),{code:'GARAGE_SNOW_ORDER'});
 const after=act(regular());
 assert.equal(after.purchase.totalPrice,40);
 assert.equal(after.purchase.expo,undefined);
 assert.deepEqual(after.workshop.marketPurchases.map(r=>r.totalPrice),[40,32,4]);
 assert.equal(after.garage.energy,9000);
});

test('车展 · 整单向上取整，HTTP 重传同一收据，不消耗设备、盒晶或其他资源',async t=>{
 const x=setup(t),{open,book,a,tools}=x,api=await activityApi(t,x);
 const post=b=>api(a,'garage/workshop/action',b);
 const first=open(),q=tools();
 const results=await Promise.all([post(q),post(q)]);
 assert.deepEqual(results.map(r=>r.status),[200,200]);
 assert.deepEqual(results[0].purchase,results[1].purchase);
 assert.deepEqual(results.filter(r=>r.replayed).length,1);
 assert.deepEqual(results[0].purchase.expo,{version:1,year:2027,percent:80,listPrice:1,original:5,saved:1});
 assert.equal((await post({...q,quantity:10,totalPrice:8})).code,'GARAGE_WORKSHOP_REQUEST_CONFLICT');
 for(const [n,price] of [[1,1],[4,4],[6,5],[100,80]]){
  const r=await post(tools(n,price));
  assert.equal(r.purchase.totalPrice,price);
  assert.equal(r.purchase.amount,n);
 }
 const r=await post(tools(3,48,'local-egg-crystal'));
 assert.equal(r.purchase.unitPrice,16);
 const latest=book();
 assert.equal(latest.profile.coins,first.profile.coins-142);
 assert.equal(latest.garage.wrenches,first.garage.wrenches+116);
 assert.equal(latest.garage.eggCrystals,first.garage.eggCrystals+3);
 assert.equal(latest.garage.energy,first.garage.energy);
 assert.deepEqual(latest.boxCrystals,first.boxCrystals);
 assert.deepEqual(latest.garage.machines,first.garage.machines);
});

test('车展 · 拒绝未确认、旧年、外站、错价、离场和维护，写入失败整单回滚',t=>{
 const {open,tools,order,book,act,pause,db}=setup(t);
 const first=open(),q=tools();
 for(const change of [{totalPrice:0},{totalPrice:'4'},{confirmed:false},{server:'1'}])
  assert.throws(()=>act({...q,...change}),{code:'GARAGE_EXPO_FIELDS'});
 for(const change of [{expoYear:2026},{totalPrice:5},{totalPrice:3},{quantity:100}])
  assert.throws(()=>act({...q,...change}),{code:'GARAGE_EXPO_QUOTE'});
 assert.throws(()=>act(order('buyMarket','local-wrench',{quantity:5})),{code:'GARAGE_EXPO_QUOTE'});
 assert.throws(()=>act({...q,server:20}),{code:'GARAGE_FRIEND_ROOM'});
 assert.throws(()=>act(q,{}),{code:'GARAGE_FRIEND_ROOM'});
 pause(true);assert.throws(()=>act(q),{code:'GARAGE_EXPO_PAUSED'});pause(false);
 db.exec("CREATE TRIGGER cancel_sale BEFORE INSERT ON garage_market_purchases BEGIN SELECT RAISE(ABORT,'cancel sale');END");
 assert.throws(()=>act(q),/cancel sale/);db.exec('DROP TRIGGER cancel_sale');
 const after=book();
 for(const key of ['garage','profile','workshop','boxCrystals'])assert.deepEqual(first[key],after[key]);
 assert.equal(act(q).purchase.totalPrice,4);
});

test('车展 · 绿色、红色车位卡和雪小鸭扣实际能量，原有车辆与盒币不变',t=>{
 const {book,open,act,a,db,order,snow}=setup(t);
 db.prepare("UPDATE garage_state SET data=json_set(data,'$.xp',?) WHERE account=?").run(garageXpForLevel(30),a.account);
 const before=open(),old=before.garage.selectedCarId;
 const card=(name,price)=>order('buyParkingCard','parking-'+name,{price,currency:'energy',confirmed:true,server:1,
  expectedEnergy:book().garage.energy,parkingVersion:book().garage.parking.version});
 for(const [name,price,index] of [['green',1600,4],['red',2400,5]]){
  assert.throws(()=>act(card(name,price*5/4)),{code:'GARAGE_EXPO_QUOTE'});
  const body=card(name,price),r=act(body);
  assert.equal(r.purchase.totalPrice,price);
  assert.equal(r.garage.parking.spaces[index].open,true);
  assert.equal(act(body).replayed,true);
  assert.equal(r.purchase.expo.saved,price/4);
 }
 assert.throws(()=>act({...snow(),price:1000}),{code:'GARAGE_EXPO_QUOTE'});
 const body=snow(),after=act(body);
 assert.equal(after.garage.energy,200);assert.equal(after.garage.selectedCarId,old);
 assert.equal(after.garage.cars.at(-1).id,'41000041');
 assert.equal(after.purchase.expo.saved,200);assert.equal(act(body).replayed,true);
 assert.equal(book().profile.coins,before.profile.coins);
});

test('车展 · 一盒晶车饰和赛车取整后仍需确认，独立设备维持原价',t=>{
 const {book,store,open,act,a,db,order}=setup(t);
 db.prepare("UPDATE garage_state SET data=json_set(data,'$.xp',?) WHERE account=?").run(garageXpForLevel(30),a.account);
 const funds=store.exchangeBoxCrystals(a.account,{coinsPerCrystal:1000,requestId:randomUUID(),quantity:2});
 open();
 for(const id of ['42000032','41000005']){
  const r=act(order('buyShowcase',id,{currency:'crystals',price:1,walletRevision:book().boxCrystals.revision,server:1}));
  assert.equal(r.purchase.totalPrice,1);assert.equal(r.purchase.expo.saved,0);
  assert.equal(r.purchase.expo.listPrice,1);
 }
 assert.equal(book().boxCrystals.balance,0);
 assert.equal(book().profile.coins,funds.profile.coins);
 const r=act(order('buyMachine','garage-fire-1',{server:1,previousId:null,expectedEnergy:5000}));
 assert.equal(r.purchase.expo,undefined);
 assert.equal(r.purchase.totalPrice,300);
});

test('车展 · 1010 任务只接受同库购买和真实折扣凭证，伪造节省金额会撤销本次交易',t=>{
 for(const kind of ['tools','snow','machine']){
  const {open,act,tools,snow,order,book,db,a}=setup(t);
  a.mission('1010',4);const before=open();
  assert.equal(a.progress().step,4);
  const body=kind==='tools'?tools():kind==='snow'?snow():
   order('buyMachine','garage-fire-1',{server:1,previousId:null,expectedEnergy:5000});
  db.exec("CREATE TRIGGER wrong_bill AFTER INSERT ON garage_market_purchases BEGIN "+
   "UPDATE garage_market_purchases SET detail=json_set(detail,'$.expo.saved',-1) WHERE receipt_id=NEW.receipt_id; END");
  assert.throws(()=>act(body),{code:'MISSION_EVIDENCE'});
  db.exec('DROP TRIGGER wrong_bill');
  assert.deepEqual(book().workshop,before.workshop);assert.deepEqual(book().garage,before.garage);
  assert.equal(book().profile.coins,before.profile.coins);
  act(body);
  assert.equal(a.progress().status,'ready');assert.equal(act(body).replayed,true);
  assert.equal(book().workshop.marketPurchases.length,1);
 }
});

async function shop(t,time=start,delivery='ok'){
 const x=setup(t,time),writes=[];
 const e=client.createGarageWorkshopHarness({profile:x.a.profile(),owner:x.id,now:x.now,advance:x.tick,
  request(url,options){
   if(url!=='/api/garage/workshop/action')return url==='/api/garage/workshop'?x.book():x.store.getGarage(x.id);
   const body=structuredClone(options.body);
   writes.push(body);
   const r=x.act(body);
   if(body.action==='buyMarket'){
    if(delivery==='lost'&&!r.replayed)throw Error('回包遗失');
    if(delivery==='balance')e.adopt(r.profile);
    if(delivery==='wrong')r.purchase.expo.saved=99;
   }
   return r;
  }});
 const prior=[...e.intervals.keys()];
 await e.api.openMarket();await client.settle();
 return {...x,e,writes,prior};
}

test('车展 · 实际客户端五把扳手四币，取消不买，先同步扣后余额也能验单，双击只发一份',async t=>{
 const {e,writes,book}=await shop(t,start,'balance');
 e.setQuantity(5);
 assert.match(e.get('.garage-workshop-quote').textContent,/原价 5 盒币，共 4 盒币/);
 e.button('购买').click();const stale=e.button('确认购买');
 e.button('取消').click();stale.click();
 assert.equal(writes.length,1);
 e.button('购买').click();
 const commit=e.button('确认购买');commit.click();commit.click();await client.settle();
 assert.equal(writes.length,2);assert.equal(writes[1].confirmed,true);assert.equal(writes[1].totalPrice,4);
 assert.match(e.get('.garage-workshop-purchase-completed').textContent,/车展省 1 盒币/);
 assert.equal(book().profile.coins,2996);assert.deepEqual(e.errors,[]);
});

test('车展 · 停在确认页到截止时撤销旧报价，手动核价后按原价，历史收据不过期',async t=>{
 for(const auto of [true,false]){
  const {e,book,writes,tick,prior}=await shop(t,end-600);
  e.setQuantity(5);e.button('购买').click();e.button('确认购买').click();await client.settle();
  e.button('购买').click();const old=e.button('确认购买');
  if(auto)e.advance(600);
  else tick(600);
  old.click();await client.settle();
  assert.equal(writes.length,auto?2:3);
  assert.equal(book().profile.coins,2996);
  assert.match(e.get('.garage-workshop-status').textContent,/重新核价/);
  e.button('重新核价').click();await client.settle();
  assert.match(e.get('.garage-workshop-quote').textContent,/共 5 盒币/);
  assert.match(e.get('.garage-workshop-purchase-completed').textContent,/车展省 1 盒币/);
  e.button('购买').click();e.button('确认购买').click();await client.settle();
  assert.equal(book().profile.coins,2991);
  e.api.close();assert.deepEqual([...e.intervals.keys()],prior);
 }
});

test('车展 · 异常收据不报成功，丢单后重试沿用原请求号',async t=>{
 for(const delivery of ['wrong','lost']){
  const {e,writes,book}=await shop(t,start,delivery);
  e.setQuantity(5);e.button('购买').click();e.button('确认购买').click();await client.settle();
  assert.equal(book().profile.coins,2996);
  assert.ok(!e.get('.garage-workshop-purchase-completed'));
  assert.match(e.get('.garage-workshop-status').textContent,/收据|遗失/);
  if(delivery==='lost'){
   e.button('确认购买').click();await client.settle();
   assert.deepEqual(writes[1],writes[2]);assert.equal(book().profile.coins,2996);
   assert.match(e.get('.garage-workshop-purchase-completed').textContent,/车展省 1 盒币/);
  }
  await e.api.openMarket();await client.settle();
  assert.match(e.get('.garage-workshop-purchase-completed').textContent,/车展省 1 盒币/);
  assert.equal(book().workshop.marketPurchases.length,1);
 }
});
