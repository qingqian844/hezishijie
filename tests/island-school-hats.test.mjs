import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import * as IslandBoard from '../public/legacy/canvas/island/board.mjs';

function fixture(t,options={}){
 const x=sceneActivity(t,options),p=x.player('开学第一课','termitarium'),a=p.account;
 const read=()=>x.store.getIsland(a,p.context);
 const order=item=>{
  const {island:{scene,server},schoolHats}=read();
  const {price,currency,ticket}=schoolHats.find(g=>g.id===item);
  return {action:'ant-hat',requestId:randomUUID(),item,price,currency,ticket,server,scene,confirmed:true};
 };
 const buy=b=>x.store.islandAction(a,b,p.context);
 return {...x,p,a,read,order,buy};
}

const start=Date.parse('2012-08-22T16:00:00Z'),end=Date.parse('2012-08-29T16:00:00Z');
test('开学五顶 · 按北京时间起止毫秒核价，过期票不扣款，收据跨过活动结束仍可查',t=>{
 const {now,tick,buy,order,read,p}=fixture(t);
 tick(start-now()-1);
 const before=order('10210');
 assert.deepEqual(read().schoolHats.map(g=>[g.name,g.listPrice,g.price,g.expiresAt]),[
  ['钢笔帽',140,140,null],['疯狂卷笔刀',140,140,null],['顶顶棒',140,140,null],
  ['强力橡皮擦',140,140,null],['铅笔帽',100,100,null]
 ]);
 tick(1);assert.equal(read().antQuotedAt,start);
 assert.throws(()=>buy(before),{code:'ISLAND_QUOTE'});
 assert.equal(p.profile().coins,3000);assert.deepEqual(read().schoolHats.map(g=>g.price),[112,112,112,112,80]);
 assert.ok(read().schoolHats.every(g=>g.expiresAt===end&&g.currency==='coins'));
 assert.throws(()=>buy({...order('10210'),currency:'crystals'}),{status:400});
 assert.throws(()=>buy({...order('10210'),price:80}),{code:'ISLAND_QUOTE'});
 tick(end-now()-1);const first=order('10210'),last=buy(first),pencil=order('10168');
 assert.equal(last.receipt.payment.coinsSpent,112);assert.equal(last.receipt.expiresAt,end);
 assert.equal(last.profile.coins,2888);
 tick(1);assert.equal(read().antQuotedAt,end);
 assert.throws(()=>buy(pencil),{code:'ISLAND_QUOTE'});
 assert.ok(read().schoolHats.every(g=>g.expiresAt===null));
 assert.deepEqual(buy(first).receipt,last.receipt);
 const ordinary=buy(order('10168'));assert.equal(ordinary.receipt.payment.coinsSpent,100);
 assert.equal(ordinary.profile.coins,2788);assert.equal(ordinary.sportsHats[0].price,112);
 assert.equal(ordinary.boxCrystals.mallPoints,0);
 tick(Date.parse('2013-08-22T16:00:00Z')-now());assert.equal(read().schoolHats[1].price,112);
 assert.throws(()=>buy(order('10168')),{code:'ISLAND_OWNED'});
});

test('铅笔帽在社区商城和蚂蚁商城共用持有资格，不改变另一柜台的平日价格',t=>{
 for(const antFirst of [false,true]){
  const {read,buy,order,store,p,a,now,tick}=fixture(t);
  tick(start-now()+100);
  const regular=()=>store.purchase(a,'10168');
  if(antFirst){
   buy(order('10168'));assert.throws(regular,{code:'ALREADY_OWNED'});
  }else{
   regular();assert.throws(()=>buy(order('10168')),{code:'ISLAND_OWNED'});
  }
  const v=read();assert.ok(v.schoolHats.at(-1).owned);
  assert.equal(v.profile.coins,antFirst?2920:2900);
  assert.equal(p.profile().inventory.caps.filter(c=>c[0]==='10168').length,1);
 }
});

test('原单已过零点 · 核对旧实付、重新显示正价，拒绝过期日期、错误原价和缺页数据',async t=>{
 const x=fixture(t),call=await activityApi(t,x);
 x.tick(end-x.now()-25);
 const first=await call(x.p,'island');
 const ui=counter('island','termitarium','#shop',{IslandBoard},structuredClone(first.profile));
 await ui.reply(first);ui.btn('开学八折').click();ui.btn('购买疯狂卷笔刀').click();ui.btn('确定').click();
 const b=ui.requests.at(-1).body,post=()=>call(x.p,'island/action',b);
 assert.equal(b.price,112);const sale=await post();assert.equal(sale.profile.coins,2888);
 ui.pending.shift().reject(Error('断开'));await new Promise(r=>setImmediate(r));x.tick(25);
 ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,b);await ui.reply(await post());
 assert.equal(ui.adopted.length,1);assert.match(ui.byId('hint').textContent,/原收据/);
 ui.btn('运动八折').click();ui.btn('开学盒帽').click();ui.btn('购买钢笔帽').click();
 ui.btn('确定').click();assert.equal(ui.requests.at(-1).body.price,140);await ui.reply(await call(x.p,'island/action',ui.requests.at(-1).body));
 assert.equal(ui.owner.coins,2748);
 for(const corrupt of [v=>v.schoolHats.pop(),v=>v.schoolHats[0].listPrice++,v=>v.schoolHats[4].price=79,
  v=>v.schoolHats[2].expiresAt=end+1,v=>v.antQuotedAt=end,v=>delete v.antQuotedAt]){
  const copy=structuredClone(first);corrupt(copy);
  const bad=counter('island','termitarium','#shop',{IslandBoard},structuredClone(first.profile));
  await bad.reply(copy);assert.ok(bad.btn('刷新')&&!bad.btn('开学八折'));
 }
});
