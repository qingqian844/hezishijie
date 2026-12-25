import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import * as IslandBoard from '../public/legacy/canvas/island/board.mjs';

function fixture(t,budget=200){
 const x=sceneActivity(t),p=x.player('红果与彩带','termitarium'),a=p.account;
 const read=()=>x.store.getIsland(a,p.context);
 const order=item=>{
  const {island:{scene,server},girlsHats}=read();
  const {price,currency,ticket}=girlsHats.find(g=>g.id===item);
  return {action:'ant-hat',requestId:randomUUID(),item,price,currency,ticket,server,scene,confirmed:true};
 };
 const buy=b=>x.store.islandAction(a,b,p.context);
 x.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(budget*1000+3000,a);
 const fund=()=>x.store.exchangeBoxCrystals(a,{quantity:budget,requestId:randomUUID(),coinsPerCrystal:1000});
 return {...x,p,a,read,order,buy,fund};
}

const start=Date.parse('2012-08-15T16:00:00Z'),end=Date.parse('2012-08-22T16:00:00Z');
test('女孩系列 · 两档八折在北京时间周四切换，盒币与盒晶分开核算',t=>{
 const {tick,now,order,read,buy,fund,p}=fixture(t);
 tick(start-now()-1);
 assert.deepEqual(read().girlsHats.map(g=>[g.id,g.name,g.price,g.currency,g.expiresAt]),[
  ['10065','小甜甜',300,'coins',null],['10052','红粉佳人',600,'coins',null],['10049','小红阿拉',400,'coins',null],
  ['10219','小红帽',400,'coins',null],['10016','黑妞妞',199,'crystals',null]
 ]);
 const first=order('10065');tick(1);
 assert.throws(()=>buy(first),{code:'ISLAND_QUOTE'});
 const v=read();assert.ok(v.girlsHats.every(g=>g.expiresAt===end&&g.points===0));
 assert.deepEqual(v.girlsHats.map(g=>g.price),[240,480,320,320,159]);assert.equal(v.schoolHats[0].price,140);
 assert.throws(()=>buy({...order('10016'),currency:'coins'}),{status:400});
 assert.throws(()=>buy({...order('10065'),currency:'crystals'}),{status:400});
 assert.throws(()=>buy({...order('10016'),price:160}),{code:'ISLAND_QUOTE'});
 const empty=order('10016');assert.throws(()=>buy(empty),{status:409});
 assert.equal(p.profile().coins,203000);assert.equal(p.profile().inventory.caps.length,0);
 fund();assert.throws(()=>buy(empty),{code:'ISLAND_QUOTE'});
 tick(end-now()-1);
 const saved=order('10016'),later=order('10049'),r=buy(saved);
 assert.equal(r.receipt.expiresAt,end);assert.equal(r.receipt.payment.crystalsSpent,159);
 assert.equal(r.boxCrystals.balance,41);assert.equal(r.boxCrystals.mallPoints,0);assert.equal(r.profile.coins,3000);
 assert.throws(()=>buy({...order('10065'),requestId:saved.requestId}),{code:'ISLAND_CONFLICT'});
 const berry=buy(order('10065'));assert.equal(berry.receipt.payment.coinsSpent,240);assert.equal(berry.boxCrystals.balance,41);
 tick(1);const after=buy(saved);assert.deepEqual(after.receipt,r.receipt);assert.equal(after.profile.coins,2760);
 assert.equal(after.boxCrystals.balance,41);assert.ok(after.girlsHats.every(g=>g.expiresAt===null&&g.price===g.listPrice));
 assert.equal(after.schoolHats[4].price,80);assert.throws(()=>buy(later),{code:'ISLAND_QUOTE'});
 assert.equal(buy(order('10049')).profile.coins,2360);
 tick(Date.parse('2013-08-15T16:00:00Z')-now());assert.equal(read().girlsHats[4].price,159);
});

test('黑妞妞 · 按社区商城第六页原价上架，两种购买顺序都不能重复拥有',t=>{
 for(const antFirst of [true,false]){
  const {fund,p,a,store,read,order,buy,tick,now}=fixture(t,400);
  tick(start-now());fund();
  const regular=()=>store.purchase(a,'10016',{currency:'crystals',price:199,requestId:randomUUID()});
  if(antFirst){
   buy(order('10016'));
   assert.throws(regular,{code:'ALREADY_OWNED'});
  }else{
   regular();assert.throws(()=>buy(order('10016')),{code:'ISLAND_OWNED'});
  }
  const v=read();assert.ok(v.girlsHats.at(-1).owned);assert.equal(v.boxCrystals.balance,antFirst?241:201);
  assert.equal(v.boxCrystals.mallPoints,0);assert.equal(p.profile().inventory.caps.filter(r=>r[0]==='10016').length,1);
 }
});

test('八折收据跨档重查 · 对照原盒晶实付，换页、混币种或伪造优惠都不显示有效报价',async t=>{
 const x=fixture(t),call=await activityApi(t,x);x.tick(end-x.now()-25);x.fund();
 const first=await call(x.p,'island'),ui=counter('island','termitarium','#shop',{IslandBoard},structuredClone(first.profile));
 await ui.reply(first);ui.btn('女孩八折').click();ui.btn('购买黑妞妞').click();ui.btn('确定').click();
 const b=ui.requests.at(-1).body,post=()=>call(x.p,'island/action',b);
 assert.equal(b.price,159);assert.equal(b.currency,'crystals');const sale=await post();assert.equal(sale.boxCrystals.balance,41);
 assert.equal(Object.hasOwn(sale.receipt.payment,'mallPointsAwarded'),false);
 for(const points of [undefined,20,0,null]){
  const other=counter('island','termitarium','#shop',{IslandBoard},structuredClone(first.profile));
  await other.reply(first);other.btn('女孩八折').click();other.btn('购买黑妞妞').click();other.btn('确定').click();
  const original=other.requests.at(-1).body;
  const bad=structuredClone(sale);bad.receipt.requestId=original.requestId;
  bad.receipt.payment.requestId=original.requestId;
  if(points!==undefined)bad.receipt.payment.mallPointsAwarded=points;
  await other.reply(bad);assert.equal(other.adopted.length,points===undefined?1:0);
 }
 ui.pending.shift().reject(Error('断开'));await new Promise(r=>setImmediate(r));x.tick(25);
 ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,b);await ui.reply(await post());
 assert.equal(ui.adopted.length,1);assert.match(ui.byId('hint').textContent,/原收据.*200 → 41 盒晶/);
 ui.btn('开学八折').click();ui.btn('女孩系列').click();ui.btn('购买小红帽').click();ui.btn('确定').click();
 const next=ui.requests.at(-1).body;assert.equal(next.price,400);assert.equal(next.currency,'coins');
 await ui.reply(await call(x.p,'island/action',next));assert.equal(ui.owner.coins,2600);
 for(const corrupt of [v=>v.girlsHats.shift(),v=>v.girlsHats.reverse(),v=>v.girlsHats[4].price=160,
  v=>v.girlsHats[3].id='10241',v=>v.girlsHats[4].currency='coins',v=>v.girlsHats[0].expiresAt+=86400000,
  v=>v.girlsHats[4].points=20,v=>v.girlsHats[1].listPrice=500]){
  const copy=structuredClone(first);corrupt(copy);
  const bad=counter('island','termitarium','#shop',{IslandBoard},structuredClone(first.profile));
  await bad.reply(copy);assert.ok(bad.btn('刷新')&&!bad.btn('女孩八折'));
 }
});
