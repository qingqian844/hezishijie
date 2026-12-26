import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import * as IslandBoard from '../public/legacy/canvas/island/board.mjs';

const start=Date.parse('2012-10-11T00:00:00+08:00'),day=86400000,end=start+7*day;
const ids=['10236','10238','10240','10243','10246','10252','10259','10264'];
const names=['双鱼座','白羊座','金牛座','双子座','巨蟹座','狮子座','处女座','天秤座'];
const usual=[199,199,159,199,159,199,199,199];
const shelf=({gemini,otherStars})=>[...otherStars.slice(0,3),gemini,...otherStars.slice(3)];

function setup(t,when=start,options={}){
  const x=sceneActivity(t,options),{db,store,player,now,tick}=x;
  tick(when-now());
  const p=player('秋日小熊','termitarium'),a=p.account;
  db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',1503000) WHERE account=?").run(a);
  const read=()=>store.getIsland(a,p.context);
  const rows=()=>shelf(read()),prices=()=>rows().map(g=>g.price);
  const order=i=>{
    const {id:item,ticket,price,currency}=rows()[i];
    return {action:'ant-hat',item,ticket,price,currency,scene:'termitarium',server:p.profile().server,
      requestId:randomUUID(),confirmed:true};
  };
  const claim=()=>{
    p.visit('4');const {trial:{day,slot,ticket}}=store.getDreamTrial(a,p.context);
    store.dreamTrialAction(a,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},p.context);
    p.visit('termitarium');
  };
  const buy=body=>store.islandAction(a,body,p.context);
  const fund=()=>store.exchangeBoxCrystals(a,{quantity:1500,requestId:randomUUID(),coinsPerCrystal:1000});
  return {...x,p,a,fund,read,prices,rows,order,buy,claim};
}

test('十月八款 · 北京时间跨两端，旧折扣不累乘，原价不变的旧报价也须核对',t=>{
  const {fund,read,prices,rows,order,buy,tick}=setup(t,start-1);
  fund();assert.deepEqual(prices(),usual);
  const before=order(2);tick();
  assert.throws(()=>buy(before),{code:'ISLAND_QUOTE'});
  const first=rows();
  assert.deepEqual(first.map(g=>g.id),ids);assert.deepEqual(first.map(g=>g.name),names);
  assert.ok(first.every(g=>g.listPrice===199&&g.price===159&&g.expiresAt===end&&g.currency==='crystals'&&g.points===20));
  assert.equal(new Set(first.map(g=>g.ticket)).size,8);
  assert.equal(read().antTrialUntil,null);assert.ok(read().maskHats.every(g=>g.price===10000));
  assert.throws(()=>buy({...order(0),item:'10221'}),{status:400});
  // Scorpio is now on a separate shelf, never at the Pisces discount.
  assert.throws(()=>buy({...order(0),item:'10268'}),{code:'ISLAND_QUOTE'});
  assert.throws(()=>buy({...order(0),item:'10246'}),{code:'ISLAND_QUOTE'});
  assert.throws(()=>buy({...order(0),price:127}),{code:'ISLAND_QUOTE'});
  tick(7*day-1);assert.deepEqual(rows(),first);
  const last=order(4);tick();
  assert.deepEqual(prices(),usual);
  assert.throws(()=>buy(last),{code:'ISLAND_QUOTE'});
  assert.equal(read().boxCrystals.balance,1500);
  tick(358*day);assert.ok(rows().every(g=>g.price===159&&g.expiresAt===end+365*day));
});

test('十月八款 · 体验优惠与八折场独立，三国面具只按密使时段打折',t=>{
  const {read,claim,fund,rows,order,buy,tick,now}=setup(t,end-3600000);fund();
  claim();const x=read(),trial=x.antTrialUntil;assert.ok(trial>end);
  assert.equal(x.gemini.expiresAt,end);assert.equal(x.gemini.price,159);
  assert.ok(x.maskHats.every(g=>g.price===8000&&g.expiresAt===trial));
  const old=order(3);tick(end-now());
  assert.throws(()=>buy(old),{code:'ISLAND_QUOTE'});
  assert.equal(read().gemini.expiresAt,trial);assert.equal(read().gemini.price,159);
  assert.equal(rows()[0].price,199);
  tick(trial-now());assert.equal(read().gemini.price,199);
  assert.ok(read().maskHats.every(g=>g.price===10000));
});

test('十月八款 · 八单都入公民背包和商城积分，场外查原单，普通商城和寄售中不可重买',t=>{
  const {store,p,a,fund,order,buy,tick,read,rows}=setup(t);
  assert.throws(()=>buy(order(0)),{code:'BOX_CRYSTAL_INSUFFICIENT'});fund();
  const worn=p.profile().outfit.hat,orders=[];
  for(let i=0;i<8;i++){
    const req=order(i),result=buy(req);orders.push([req,result.receipt]);
    const paid=result.receipt.payment;
    assert.deepEqual([paid.itemId,paid.crystalsSpent,paid.mallPointsAwarded],[ids[i],159,20]);
    assert.equal(p.profile().outfit.hat,worn);assert.equal(rows()[i].owned,true);
    assert.throws(()=>buy(order(i)),{code:'ISLAND_OWNED'});
  }
  assert.deepEqual(p.profile().inventory.caps.map(c=>c[0]),ids);
  assert.equal(p.profile().coins,3000);assert.equal(read().boxCrystals.balance,228);assert.equal(read().boxCrystals.mallPoints,160);
  assert.throws(()=>store.purchase(a,'10264',{currency:'crystals',price:199,requestId:randomUUID()}),{code:'ALREADY_OWNED'});
  assert.equal(store.updateProfile(a,{outfit:{hat:'10264'}}).outfit.hat,'10264');
  tick(day/2); // 白天才可租摊
  store.savePosition(a,{scene:'shichang01',server:1,visitOwner:a});
  const trade=body=>store.fleaAction(a,{zone:1,requestId:randomUUID(),expectedVersion:store.getFlea(a,1).flea.version,...body});
  const {stall}=trade({action:'rent',slot:1});
  trade({action:'list',stallId:stall.stallId,category:'caps',itemId:'10238',quantity:1,unitPrice:20});
  p.visit('termitarium');assert.ok(rows()[1].listed);assert.equal(rows()[1].owned,false);
  assert.throws(()=>buy(order(1)),{code:'ISLAND_OWNED'});
  tick(8*day);
  for(const [req,receipt] of orders){
    const rep=buy(req);assert.equal(rep.replayed,true);assert.deepEqual(rep.receipt,receipt);
  }
  assert.equal(read().boxCrystals.balance,228);assert.equal(read().boxCrystals.mallPoints,160);
});

test('十月八款 · 普通商城已购、换站、余额变化、暂停和同时提交各自核对',async t=>{
  let draining=false;
  const x=setup(t,start,{isDeploymentDraining:()=>draining}),{store,p,a,buy,read,order,fund}=x;
  const call=await activityApi(t,x);const post=body=>call(p,'island/action',body);
  const before=order(0);fund();
  assert.throws(()=>buy(before),{code:'ISLAND_QUOTE'});
  store.purchase(a,'10236',{currency:'crystals',price:199,requestId:randomUUID()});
  assert.throws(()=>buy(order(0)),{code:'ISLAND_OWNED'});
  const cmd=order(7);p.visit('termitarium',20);
  assert.throws(()=>buy({...cmd,server:20}),{code:'ISLAND_QUOTE'});
  p.visit('termitarium');draining=true;
  assert.throws(()=>buy(cmd),{code:'ISLAND_PAUSE'});draining=false;
  const requests=[cmd,order(7)],result=await Promise.all(requests.map(post));
  assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);
  draining=true;
  const again=await post(requests[result.findIndex(r=>r.status===200)]);
  assert.ok(again.replayed);assert.equal(read().boxCrystals.balance,1142);assert.equal(read().boxCrystals.mallPoints,40);
  p.visit('4');assert.equal(read().otherStars,undefined);
});

test('十月八款 · 翻页、取消、跨场核单、试戴，价格与密使状态不混用',async t=>{
  const x=setup(t,end-1),{p,read,fund,tick}=x;
  fund();const call=await activityApi(t,x);
  const client=()=>counter('island','termitarium','#shop',{IslandBoard},p.profile());
  const ui=client();await ui.reply(read());
  assert.ok(ui.btn('三国面具'));assert.ok(!ui.btn('面具八折'));
  ui.btn('星座八折').click();
  assert.ok(names.slice(0,4).every(n=>ui.btn('购买'+n)));
  ui.btn('购买金牛座').click();ui.btn('再想想').click();
  assert.equal(ui.requests.length,1);
  ui.btn('下一页 · 巨蟹到天秤').click();
  assert.ok(names.slice(4).every(n=>ui.btn('购买'+n)));
  ui.btn('购买天秤座').click();const yes=ui.btn('确定');yes.click();yes.click();
  const body=ui.requests.at(-1).body;assert.equal(body.price,159);assert.equal(body.item,'10264');
  assert.equal(ui.requests.length,2);
  const paid=await call(p,'island/action',body);assert.equal(paid.status,200);
  ui.pending.shift().reject(Error('lost'));await new Promise(r=>setImmediate(r));tick();
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,body);
  await ui.reply(await call(p,'island/action',body));
  assert.match(ui.byId('hint').textContent,/原收据/);assert.equal(ui.adopted.length,1);
  assert.equal(ui.adopted[0].inventory.caps.length,1);
  ui.btn('上一页 · 双鱼到双子').click();ui.btn('双子座专柜').click();
  ui.btn('十月八款星座帽').click();ui.btn('下一页 · 巨蟹到天秤').click();ui.btn('试戴天秤座').click();
  const msg=ui.messages.at(-1);assert.equal(msg.rule,'ant-hat');assert.equal(msg.destination,'10264');
  assert.equal(msg.target.account,p.account);
  for(const change of [
    v=>v.otherStars.pop(),v=>v.otherStars.reverse(),v=>v.otherStars[0].name='天蝎座',
    v=>v.otherStars[0].price=159,v=>v.otherStars[1].points=0,v=>v.otherStars[2].price=127,
    v=>v.otherStars[3].expiresAt=end+day,v=>v.otherStars.at(-1).owned=false,
    v=>v.antTrialUntil=end+day,v=>v.gemini.listPrice=159]){
    const bad=read();change(bad);
    const testUI=client();await testUI.reply(bad);
    assert.equal(testUI.adopted.length,0);assert.ok(!testUI.btn('星座盒帽'));assert.ok(testUI.btn('刷新'));
  }
});
