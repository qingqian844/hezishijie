const test=require('node:test'),assert=require('node:assert/strict');
const {setup,settle}=require('./helpers/garage-client-harness.cjs');
async function driver(t,claimed=true){
 const e=await setup({claimed});t.after(()=>e.db.close());
 e.context.BoxScenes={current:'garage'};
 e.cards=()=>[...e.get('.ice-models').querySelectorAll('.ice-card')];
 e.card=i=>e.cards()[i].querySelector('button');
 e.skin=()=>e.get('.garage-growth-panel').textContent;
 return e;
}

test('the five choices show authoritative prices, receipt is not shown until payment, and initial selection stays unchanged',async t=>{
 const e=await driver(t);
 const original=e.store.getGarage(e.profile.account).garage.selectedCarId;
 assert.equal(e.api.openExchange(),true);assert.match(e.skin(),/清点/);await settle();
 assert.equal(e.cards().length,5);assert.match(e.skin(),/1000 能量/);
 assert.match(e.skin(),/2 个冰淇淋球/);
 assert.equal(e.card(1).disabled,true);assert.equal(e.card(0).disabled,false);
 e.card(0).click();assert.match(e.skin(),/将扣除 1000 能量/);assert.match(e.skin(),/剩余 4000/);
 const old=e.button('确认兑换');
 e.button('取消').click();old.click();
 assert.equal(e.requests.length,1);
 e.card(0).click();
 e.get('#garageGrowthLayer').onkeydown({key:'Escape',preventDefault(){},stopPropagation(){}});
 assert.equal(e.cards().length,5);assert.equal(e.requests.length,1);
 e.card(0).click();e.defer(true);const pay=e.button('确认兑换');pay.click();pay.click();
 assert.doesNotMatch(e.skin(),/兑换成功/);assert.equal(e.requests.length,2);
 assert.deepEqual(JSON.parse(JSON.stringify(e.requests[1].options.body)),{action:'exchangeCar',carId:'41000099',energy:1000,scoops:0});
 e.defer(false);await e.requests[1].resolve();await settle();
 assert.match(e.skin(),/兑换成功/);assert.equal(e.api.state.energy,4000);assert.equal(e.api.state.selectedCarId,original);
 e.button('查看赛车').click();assert.equal(e.api.mode,'carDetails');
 assert.match(e.skin(),/冰淇淋系列/);
 assert.match(e.skin(),/速度42加速21操控31/);assert.doesNotMatch(e.skin(),/未知/);
 assert.equal(e.button('装饰').disabled,false);
 assert.ok(e.get('.garage-car-detail-image').src.endsWith('41000099-v1.svg'));
 assert.equal(e.get('.garage-car-growth-previews').querySelectorAll('.garage-car-preview-image').length,5);
 e.button('换成这辆').click();await settle();assert.equal(e.api.visible,false);
 assert.equal(e.api.state.selectedCarId,e.api.state.cars[1].instanceId);
 assert.equal(e.get('.garage-floor-car').src,e.api.state.cars[1].image);
 e.api.openCars();await settle();
 assert.equal(e.get('.garage-parked-flag').parent.dataset.instanceId,e.api.state.selectedCarId);
 e.button('冰淇淋赛车').click();await settle();
 assert.equal(e.card(0).textContent,'查看赛车');
 assert.equal(e.card(1).disabled,true);assert.equal(e.requests.filter(x=>x.options.method).length,2);
});
test('own garage only, never auto-grants starter, never sends a debit from a detached view',async t=>{
 const e=await driver(t,false);
 e.api.openExchange();await settle();
 assert.ok(e.button('跟跑跑领取装备'));assert.ok(e.cards().every(c=>c.querySelector('button').disabled));
 assert.equal(e.requests.length,1);e.api.close();
 e.context.BoxScenes.current='farm';assert.equal(e.api.openExchange(),false);
 e.context.BoxScenes.current='garage';e.api.setOwner('9999999');assert.equal(e.api.openExchange(),false);
 const d=await driver(t);d.api.openExchange();await settle();
 d.card(0).click();const pay=d.button('确认兑换');
 d.adopt({...d.profile,account:'8888888'});pay.click();
 assert.equal(d.requests.length,1);assert.equal(d.api.visible,false);
});
test('a dropped response forces a refresh; late garage and account responses never bring the counter back',async t=>{
 const e=await driver(t);e.api.openExchange();await settle();
 e.card(0).click();e.defer(true);e.button('确认兑换').click();
 e.requests[1].reject(Error('connection interrupted'));await settle();
 assert.match(e.skin(),/connection interrupted/);assert.ok(e.button('刷新车库'));assert.equal(e.button('确认兑换'),undefined);
 e.defer(false);e.button('刷新车库').click();await settle();
 assert.equal(e.card(0).disabled,false);assert.equal(e.api.state.energy,5000);
 e.card(0).click();e.defer(true);e.button('确认兑换').click();e.api.close();
 await e.requests.at(-1).resolve();await settle();assert.equal(e.api.visible,false);
 e.defer('all');e.api.openExchange();e.api.close();await e.requests.at(-1).resolve();await settle();
 assert.equal(e.api.visible,false);
});
test('farm shortcut selects the right seed only when the same actor arrives, with no implicit purchase',async t=>{
 const e=await driver(t);let dest=null;const opened=[];
 e.context.BoxSocial={goHome:opts=>{dest=opts;}};
 e.context.BoxFarm={active:true,visible:false,ownerAccount:e.profile.account,refresh:async()=>({}),showMarket:id=>opened.push(id)};
 e.api.openExchange();await settle();e.button('去农场找种子').click();
 assert.equal(dest.scene,'farm');assert.equal(e.api.visible,false);
 e.context.BoxScenes.current='farm';await dest.onReady();assert.deepEqual(opened,['22000049']);
 e.context.BoxFarm.ownerAccount='1234567';await dest.onReady();assert.equal(opened.length,1);
 assert.equal(e.requests.length,1);
});

test('backpack cars show the active car even on the first day; exchange outside the garage travels before opening',async t=>{
 for(const switched of [false,true]){
  const e=await driver(t);let trip;
  e.context.BoxScenes.current='2';
  e.context.BoxSocial={goHome:opts=>{trip=opts;}};
  e.api.openCars();await settle();
  assert.equal(e.get('.garage-parked-flag').parent.dataset.instanceId,e.api.state.selectedCarId);
  assert.equal(e.get('.garage-cars-parked').src,e.api.state.cars[0].image);
  e.button('冰淇淋赛车').click();assert.equal(trip.scene,'garage');assert.equal(e.api.visible,false);
  e.context.BoxScenes.current='garage';
  if(switched)e.adopt({...e.profile,server:93});
  trip.onReady();await settle();
  assert.equal(e.api.visible,!switched);
  if(!switched)assert.equal(e.cards().length,5);
  assert.equal(e.requests.filter(x=>x.options.method).length,0);
 }
});
