import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import * as IslandBoard from '../public/legacy/canvas/island/board.mjs';

import {coinHatInfo} from '../server/ant-mall.mjs';

const start=day=>Date.UTC(2012,4,day,11),hour=3600000;
function fixture(t,options={}){
 const x=sceneActivity(t,options),p=x.player('槐花铃铛','termitarium'),a=p.account;
 const credit=coins=>x.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(coins,a);
 credit(350000);
 const fund=()=>x.store.exchangeBoxCrystals(a,{quantity:300,requestId:randomUUID(),coinsPerCrystal:1000});
 const read=()=>x.store.getIsland(a,p.context);
 const goods=()=>{const {heroHats,mayHats}=read();return [mayHats[0],heroHats[0],...mayHats.slice(1)];};
 const order=item=>{
  const {island:{scene,server}}=read(),{price,currency,ticket}=goods().find(g=>g.id===item);
  return {action:'ant-hat',requestId:randomUUID(),item,price,currency,ticket,server,scene,confirmed:true};
 };
 const buy=b=>x.store.islandAction(a,b,p.context);
 return {...x,p,a,credit,read,goods,order,buy,fund,at:t=>x.tick(t-x.now())};
}

function claim({store,p,a}){
 p.visit('4');
 const {trial:{day,slot,ticket}}=store.getDreamTrial(a,p.context);
 const {receipt}=store.dreamTrialAction(a,{action:'claim',day,slot,ticket,confirmed:true,requestId:randomUUID()},p.context);
 p.visit('termitarium');return receipt.expiresAt;
}

test('五月专场 · 两晚各一小时，原价六折，跨时段查单不会重扣盒晶或多给积分',t=>{
 const {p,db,goods,at,fund,order,buy,read}=fixture(t);
 at(start(28)-1);fund();
 assert.deepEqual(goods().map(g=>[g.id,g.name,g.listPrice,g.price,g.points,g.expiresAt]),[
  ['10163','长鼻子大象',199,179,20,null],['liubei','刘备面具',10000,10000,0,null],
  ['huangzhong','黄忠面具',10000,10000,0,null],['10083','响铛铛',99,99,0,null],
  ['taishici','太史慈面具',10000,10000,0,null],['10105','融融雪地靴',199,199,0,null]
 ]);
 const old=order('10163');
 at(start(28));
 assert.throws(()=>buy(old),{code:'ISLAND_QUOTE'});
 assert.deepEqual(goods().map(g=>g.price),[119,6000,6000,99,10000,199]);
 assert.ok(goods().slice(0,3).every(g=>g.expiresAt===start(28)+hour));
 const elephant=order('10163'),huang=order('huangzhong');
 assert.throws(()=>buy({...elephant,currency:'coins'}),{status:400});
 assert.throws(()=>buy({...huang,currency:'crystals'}),{status:400});
 assert.throws(()=>buy({...elephant,price:107}),{code:'ISLAND_QUOTE'});
 const paid=buy(elephant);
 assert.equal(paid.boxCrystals.balance,181);assert.equal(paid.boxCrystals.mallPoints,20);
 assert.equal(paid.receipt.payment.mallPointsAwarded,20);assert.equal(paid.profile.coins,50000);
 assert.throws(()=>buy(order('10163')),{code:'ISLAND_OWNED'});
 assert.equal(buy(huang).receipt.payment.coinsSpent,6000);
 const liu=order('liubei');at(start(28)+hour);
 assert.throws(()=>buy(liu),{code:'ISLAND_QUOTE'});
 assert.deepEqual(buy(elephant).receipt,paid.receipt);
 assert.deepEqual(goods().map(g=>g.price),[179,10000,10000,99,10000,199]);
 at(start(29));assert.ok(goods().every(g=>g.expiresAt===null));
 at(start(30)-1);const boot=order('10105');at(start(30));
 assert.throws(()=>buy(boot),{code:'ISLAND_QUOTE'});
 assert.deepEqual(goods().map(g=>g.price),[179,10000,10000,59,6000,119]);
 assert.ok(goods().slice(3).every(g=>g.expiresAt===start(30)+hour));
 const ring=buy(order('10083'));assert.equal(ring.boxCrystals.balance,122);
 assert.equal(buy(order('taishici')).profile.coins,38000);
 at(start(30)+hour-1);
 const last=order('10105'),boots=buy(last);at(start(30)+hour);
 assert.equal(boots.receipt.payment.crystalsSpent,119);
 assert.equal(boots.boxCrystals.balance,3);assert.deepEqual(buy(last).receipt,boots.receipt);
 assert.equal(read().boxCrystals.mallPoints,20);assert.equal(p.profile().inventory.caps.length,5);
 assert.equal(db.prepare('SELECT count(*) n FROM island_receipts').get().n,5);
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
});

test('刘备同一笔报价，黄忠与太史慈按各自日期打折，密使不叠加，战斗跟随穿戴',t=>{
 const x=fixture(t),{at,read,buy,order,goods,store,p,a}=x;
 at(start(28)-5000);const expires=claim(x),early=order('liubei');
 assert.equal(early.price,8000);at(start(28));
 const v=read();assert.equal(v.heroHats[0].price,6000);
 assert.equal(v.heroHats[0].ticket,order('liubei').ticket);
 assert.equal(v.heroHats[1].price,8000);
 assert.equal(v.mayHats[3].price,8000);
 assert.equal(v.mayHats[1].expiresAt,start(28)+hour);
 assert.throws(()=>buy(early),{code:'ISLAND_QUOTE'});
 assert.throws(()=>buy({...order('liubei'),price:4800}),{code:'ISLAND_QUOTE'});
 const bought=buy(order('liubei'));assert.equal(bought.receipt.payment.coinsSpent,6000);
 assert.throws(()=>buy(order('liubei')),{code:'ISLAND_OWNED'});
 const late=order('huangzhong');at(start(28)+hour);
 assert.ok(expires>start(28)+hour);assert.throws(()=>buy(late),{code:'ISLAND_QUOTE'});
 assert.equal(goods()[2].price,8000);assert.equal(goods()[2].expiresAt,expires);
 assert.equal(buy(order('huangzhong')).receipt.payment.coinsSpent,8000);
 at(start(30));assert.equal(goods()[2].price,10000);
 const command=order('taishici'),bill=buy(command);assert.equal(bill.receipt.payment.coinsSpent,6000);
 assert.equal(p.profile().coins,330000);assert.equal(p.profile().outfit.hat,'default');
 p.visit('midao');store.yinweiMissionAction(a,{action:'guard',missionId:1},p.context);
 store.kuntaAction(a,{action:'enroll',requestId:randomUUID(),expectedRevision:0},p.context);
 for(const [id,name,power,speed] of [['huangzhong','黄忠面具',1,2],['taishici','太史慈面具',2,1]]){
  const path='/legacy/canvas/island/generals/'+id+'-';
  assert.deepEqual(coinHatInfo(id),{name,icon:path+'0.svg'});
  const art=new Set();
  for(let i=0;i<5;i++){
   const pic=readFileSync(new URL('../public'+path+i+'.svg',import.meta.url),'utf8');
   assert.match(pic,/viewBox="0 0 120 120"/);assert.doesNotMatch(pic,/<(?:script|image|foreignObject)|href=/);art.add(pic);
  }
  assert.equal(art.size,5);
  store.updateProfile(a,{outfit:{hat:id}});
  const k=store.getKunta(a).kunta;
  assert.equal(k.capMask,name);assert.equal(k.combat.capMask,name);assert.equal(k.loadout.mask,null);
  assert.deepEqual(k.stats.total,{stamina:66,strength:6+power,agility:10+speed});
  assert.equal(k.combat.attackDamage,10+power);
 }
});

test('五月专场 · 购买取消、断线重查和跨柜试戴，拒绝错误的名称、折扣与积分',async t=>{
 const x=fixture(t),call=await activityApi(t,x);
 x.at(start(28)+hour-25);x.fund();
 const first=await call(x.p,'island');
 const view=()=>counter('island','termitarium','#shop',{IslandBoard},structuredClone(first.profile));
 for(const edit of [v=>v.mayHats.pop(),v=>v.mayHats.reverse(),v=>v.mayHats[0].points=0,
  v=>v.mayHats[0].listPrice=179,v=>v.mayHats[1].name='太史慈面具',v=>v.mayHats[1].bonuses.stamina++,
  v=>v.mayHats[2].price=59,v=>v.mayHats[3].expiresAt=start(30)+hour,v=>v.heroHats[0].price=10000,
  v=>v.mayHats[4].currency='coins',v=>delete v.mayHats]){
  const bad=view(),v=structuredClone(first);edit(v);await bad.reply(v);
  assert.ok(bad.btn('刷新')&&!bad.btn('限时六折'));
 }
 const ui=view();await ui.reply(structuredClone(first));ui.btn('限时六折').click();
 ui.btn('购买刘备面具').click();ui.btn('再想想').click();
 assert.equal(ui.requests.length,1);ui.btn('三国群英').click();
 ui.btn('购买刘备面具').click();ui.btn('确定').click();
 const b=ui.requests.at(-1).body;assert.equal(b.price,6000);assert.equal(b.ticket,first.heroHats[0].ticket);
 await ui.reply(await call(x.p,'island/action',b));
 ui.btn('返回蚂蚁商城').click();ui.btn('限时六折').click();assert.ok(ui.btn('试戴刘备面具'));
 ui.btn('购买长鼻子大象').click();ui.btn('确定').click();
 const request=ui.requests.at(-1).body,send=()=>call(x.p,'island/action',request);
 const paid=await send();assert.equal(request.price,119);assert.equal(paid.boxCrystals.mallPoints,20);
 ui.pending.shift().reject(Error('lost'));await new Promise(r=>setImmediate(r));x.tick(25);
 ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,request);
 await ui.reply(await send());assert.match(ui.byId('hint').textContent,/已核对原收据/);
 assert.match(ui.byId('hint').textContent,/商城积分 \+20/);
 ui.btn('5 月 30 日专场').click();assert.ok(ui.btn('购买太史慈面具'));
 ui.btn('5 月 28 日专场').click();ui.btn('试戴长鼻子大象').click();
 assert.equal(ui.messages[0].destination,'10163');assert.equal(x.read().boxCrystals.balance,181);
});

test('五月专场 · 余额不足、换站和跨年旧报价不能结账，已拥有的雪地靴不能再买',t=>{
 const {a,p,db,at,credit,order,buy,read,fund}=fixture(t);at(start(30));
 const early=order('10083');assert.throws(()=>buy(early),{status:409});
 fund();assert.throws(()=>buy(early),{code:'ISLAND_QUOTE'});
 const changed=order('taishici');credit(5999);
 assert.throws(()=>buy(changed),{code:'ISLAND_QUOTE'});assert.throws(()=>buy(order('taishici')),{code:'ISLAND_FUNDS'});
 const ring=order('10083');
 assert.throws(()=>buy({...ring,server:ring.server===1?20:1}),{status:409});
 at(Date.UTC(2013,4,30,11));assert.throws(()=>buy(ring),{code:'ISLAND_QUOTE'});
 assert.equal(order('10083').price,59);
 db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?)) WHERE account=?").run(JSON.stringify([['10105','融融雪地靴',0,'Infinity','tree-v1']]),a);
 assert.equal(read().mayHats[4].owned,true);assert.throws(()=>buy(order('10105')),{code:'ISLAND_OWNED'});
 assert.equal(p.profile().inventory.caps.length,1);assert.equal(read().boxCrystals.balance,300);
 assert.equal(db.prepare('SELECT count(*) n FROM island_receipts').get().n,0);
});
