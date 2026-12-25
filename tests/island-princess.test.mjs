import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import * as IslandBoard from '../public/legacy/canvas/island/board.mjs';

import {magicCount} from '../server/magic-catalog.mjs';
import {createStore} from '../server/store.mjs';

const start=Date.parse('2012-05-31T00:00:00+08:00'),end=Date.parse('2012-06-04T00:00:00+08:00');
const id='princessWand',hat='10244',scene='termitarium';
const ordinary=requestId=>({itemId:id,price:40,currency:'coins',quantity:1,requestId});
function shelf(t,options={}){
 const x=sceneActivity(t,options),{db,store}=x,p=x.player('皇冠花园',scene),a=p.account;
 const credit=n=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(n,a);
 credit(202000);
 const fund=()=>store.exchangeBoxCrystals(a,{quantity:200,requestId:randomUUID(),coinsPerCrystal:1000});
 const at=t=>x.tick(t-x.now());
 const read=()=>store.getIsland(a,p.context);
 const buy=body=>store.islandAction(a,body,p.context);
 const order=(item=id)=>{
  const {island:{server},princess,wand}=read(),{price,currency,ticket}=item===id?wand:princess;
  return {action:item===id?'ant-wand':'ant-hat',item,currency,price,ticket,confirmed:true,requestId:randomUUID(),scene,server};
 };
 const count=table=>db.prepare('SELECT count(*) n FROM '+table+' WHERE account=?').get(a).n;
 return {...x,p,a,credit,at,fund,read,buy,order,count};
}

test('贝贝公主 · 跨月四天 199 降至 179，社区原价不动，结束后核对原单和积分',t=>{
 const {at,fund,order,read,buy,p,a,store,count}=shelf(t);
 at(start-1);fund();
 const early=order(hat);assert.equal(early.price,199);
 at(start);assert.throws(()=>buy(early),{code:'ISLAND_QUOTE'});
 const princess=read().princess;
 assert.deepEqual([princess.id,princess.name,princess.listPrice,princess.price,princess.points,princess.expiresAt],
  [hat,'贝贝公主',199,179,20,end]);
 at(start+86400000);assert.equal(read().princess.expiresAt,end);
 const normal=()=>store.purchase(a,hat,{currency:'crystals',price:179,requestId:randomUUID()});
 assert.throws(normal,{status:409});
 at(end-1);const sale=order(hat);
 assert.throws(()=>buy({...sale,currency:'coins'}),{status:400});
 assert.throws(()=>buy({...sale,price:159}),{code:'ISLAND_QUOTE'});
 const result=buy(sale);assert.equal(result.boxCrystals.balance,21);
 assert.equal(result.boxCrystals.mallPoints,20);assert.equal(result.receipt.payment.crystalsSpent,179);
 assert.deepEqual(result.profile.inventory.caps,[[hat,'贝贝公主',0,'Infinity']]);
 assert.equal(result.profile.outfit.hat,'default');assert.equal(read().wand.count,0);
 store.updateProfile(a,{outfit:{hat}});at(end);
 const old=buy(sale);assert.ok(old.replayed);assert.deepEqual(old.receipt,result.receipt);
 assert.equal(old.princess.price,199);assert.equal(old.princess.expiresAt,null);
 assert.equal(old.profile.outfit.hat,hat);assert.equal(old.boxCrystals.mallPoints,20);
 assert.throws(()=>buy(order(hat)),{code:'ISLAND_OWNED'});
 assert.equal(p.profile().inventory.caps.length,1);assert.equal(count('island_receipts'),1);
 at(end+10*3600000);store.updateProfile(a,{outfit:{hat:'default'}});
 store.savePosition(a,{scene:'shichang01',server:1,visitOwner:a});
 const sell=body=>store.fleaAction(a,{zone:1,expectedVersion:store.getFlea(a,1).flea.version,requestId:randomUUID(),...body});
 const {stall}=sell({action:'rent',slot:1});
 sell({action:'list',stallId:stall.stallId,category:'caps',itemId:hat,quantity:1,unitPrice:20});
 p.visit(scene);assert.ok(read().princess.listed&&!read().princess.owned);
 assert.throws(()=>buy(order(hat)),{code:'ISLAND_OWNED'});
 assert.ok(buy(sale).replayed);assert.equal(read().profile.inventory.caps.length,0);
 assert.equal(count('island_receipts'),1);assert.deepEqual(read().boxCrystals,result.boxCrystals);
});

test('社区购买同款、不同年份或不同站台的报价不能再结算公主帽',t=>{
 const {at,fund,order,read,buy,p,a,store}=shelf(t);
 at(start);fund();
 const sale=order(hat);at(end);
 assert.throws(()=>buy(sale),{code:'ISLAND_QUOTE'});
 at(Date.UTC(2013,4,31));assert.equal(read().princess.price,179);
 assert.throws(()=>buy(sale),{code:'ISLAND_QUOTE'});
 const again=order(hat);p.visit(scene,20);
 assert.throws(()=>buy(again),{code:'ISLAND_ROOM'});
 store.purchase(a,hat,{currency:'crystals',price:199,requestId:randomUUID()});
 assert.equal(read().princess.owned,true);assert.equal(read().boxCrystals.balance,1);
 assert.throws(()=>buy(order(hat)),{code:'ISLAND_OWNED'});assert.equal(p.profile().inventory.caps.length,1);
});

test('公主魔法棒 · 与社区共用订单和一叠道具，施法后重查不补发，自己和同站台对象都可使用',t=>{
 const {p,a,db,read,order,buy,store,actors,player,count,now,filename}=shelf(t);
 const peer=player('水晶鞋',scene);
 const room={scene,server:1,owner:''};
 for(const q of [p,peer])Object.assign(actors.get(q.account),room);
 // A target lookup by the live room has no caller session.
 const roomStore=createStore({filename,now,getLiveActor:(id,ctx)=>{
  const actor=actors.get(id);
  return !ctx||actor?.sessionId===ctx.sessionId?actor:null;
 }});
 t.after(()=>roomStore.close());
 const cast=target=>roomStore.castMagic(a,{sessionId:p.context.sessionId,room,itemId:id,target});
 const request=order(),paid=buy(request);
 assert.deepEqual([paid.receipt.coins,paid.receipt.balanceBefore,paid.receipt.balanceAfter,paid.receipt.countBefore,paid.receipt.countAfter],[-40,202000,201960,0,1]);
 assert.deepEqual(paid.profile.inventory.items,[['公主魔法棒',id,3,1]]);
 const same=store.buyMagic(a,ordinary(request.requestId));assert.equal(same.replayed,true);
 assert.deepEqual(same.receipt,paid.receipt.payment);assert.equal(read().wand.count,1);
 const another=order(),standard=ordinary(randomUUID());
 store.buyMagic(a,standard);assert.throws(()=>buy(another),{code:'ISLAND_QUOTE'});
 assert.throws(()=>buy({...order(),requestId:standard.requestId}),{code:'ISLAND_CONFLICT'});
 assert.equal(read().wand.count,2);assert.equal(p.profile().inventory.items.length,1);
 peer.visit(scene,2);assert.throws(()=>cast(peer.account),{code:'MAGIC_TARGET'});
 assert.equal(read().wand.count,2);
 peer.visit(scene);Object.assign(actors.get(peer.account),room);
 const friend=peer.profile();cast(peer.account);assert.deepEqual(peer.profile(),friend);
 assert.equal(magicCount(cast(a).inventory.items,id),0);
 assert.throws(()=>cast(a),{code:'MAGIC_EMPTY'});
 assert.equal(buy(request).wand.count,0);assert.equal(count('island_receipts'),1);
 assert.equal(count('magic_purchases'),2);assert.equal(read().boxCrystals.mallPoints,0);
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 const reopened=createStore({filename,now,getLiveActor:k=>actors.get(k)});
 try{
  const replay=reopened.islandAction(a,request,p.context);
  assert.ok(replay.replayed);assert.deepEqual(replay.receipt,paid.receipt);
  assert.equal(replay.profile.coins,201920);assert.equal(replay.wand.count,0);
 }finally{reopened.close();}
});

test('公主魔法棒 · 取消资格、金额不符、停止写入、异站与背包满都不能扣款，写收据出错可重试',t=>{
 let paused=false;
 const {order,buy,p,db,a,count,read,credit}=shelf(t,{isDeploymentDraining:()=>paused});
 const first=order();
 for(const change of [{item:'16046'},{item:'scepter'},{action:'ant-hat'},{quantity:2},{currency:'crystals'},{confirmed:false}])
  assert.throws(()=>buy({...first,...change}),{status:400});
 assert.throws(()=>buy({...first,price:20}),{code:'ISLAND_QUOTE'});
 paused=true;assert.throws(()=>buy(first),{status:503});paused=false;
 p.visit('4');assert.throws(()=>buy(first),{code:'ISLAND_ROOM'});
 p.visit(scene,20);assert.throws(()=>buy(first),{code:'ISLAND_ROOM'});p.visit(scene);
 credit(39);assert.throws(()=>buy(first),{code:'ISLAND_QUOTE'});
 assert.throws(()=>buy(order()),{code:'INSUFFICIENT_FUNDS'});credit(202000);
 const stock=n=>db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.items',json(?)) WHERE account=?")
  .run(JSON.stringify(n?[['公主魔法棒',id,3,n]]:[]),a);
 stock(1000000);assert.throws(()=>buy(order()),{code:'MAGIC_CAPACITY'});stock(0);
 assert.equal(count('magic_purchases'),0);
 db.exec("CREATE TRIGGER no_island_receipt BEFORE INSERT ON island_receipts BEGIN SELECT RAISE(ABORT,'receipt offline'); END");
 assert.throws(()=>buy(first),/receipt offline/);
 assert.equal(count('island_receipts'),0);assert.equal(count('magic_purchases'),0);
 assert.equal(p.profile().coins,202000);assert.equal(read().wand.count,0);
 db.exec('DROP TRIGGER no_island_receipt');
 assert.equal(buy(first).wand.count,1);assert.ok(buy(first).replayed);
 assert.throws(()=>buy({...order(),requestId:first.requestId}),{code:'ISLAND_CONFLICT'});
 assert.equal(count('magic_purchases'),1);assert.equal(count('island_receipts'),1);
});

test('公主驾到 · 柜台分别核对盒晶与盒币，核单后定位魔法棒，错误的付款和库存不能更新背包',async t=>{
 const x=shelf(t),call=await activityApi(t,x);
 x.at(end-25);x.fund();
 const first=await call(x.p,'island');
 const view=()=>counter('island',scene,'#shop',{IslandBoard},structuredClone(first.profile));
 for(const bad of [v=>v.princess.expiresAt++,v=>v.princess.price=159,v=>v.princess.listPrice=299,
  v=>v.princess.points=0,v=>v.wand.price=20,v=>v.wand.count=1,v=>v.wand.currency='crystals',v=>delete v.wand]){
  const c=view(),v=structuredClone(first);bad(v);await c.reply(v);assert.ok(c.btn('刷新')&&!c.btn('公主九折'));
 }
 const ui=view();await ui.reply(first);ui.btn('公主九折').click();
 ui.btn('购买贝贝公主帽').click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
 ui.btn('购买贝贝公主帽').click();ui.btn('确定').click();
 const bill=ui.requests.at(-1).body,send=()=>call(x.p,'island/action',bill);
 assert.equal(bill.price,179);assert.equal(bill.item,hat);
 const paid=await send();assert.equal(paid.boxCrystals.mallPoints,20);
 ui.pending.shift().reject(Error('lost'));await new Promise(r=>setImmediate(r));x.tick(25);
 ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,bill);
 await ui.reply(await send());assert.ok(ui.btn('试戴贝贝公主帽'));assert.match(ui.byId('hint').textContent,/原收据/);
 const after=await call(x.p,'island');
 ui.btn('买一支').click();ui.btn('确定').click();
 const wand=ui.requests.at(-1).body;assert.equal(wand.price,40);assert.equal(wand.action,'ant-wand');
 const got=await call(x.p,'island/action',wand);
 for(const bad of [v=>v.receipt.countAfter++,v=>v.receipt.payment.coinsSpent++,v=>v.receipt.balanceAfter++,
  v=>v.receipt.payment.quantity++,v=>v.receipt.payment.itemId='scepter',v=>v.profile.inventory.items[0][3]++]){
  const test=counter('island',scene,'#shop',{IslandBoard},structuredClone(after.profile));
  await test.reply(structuredClone(after));test.btn('五月专场').click();test.btn('公主驾到').click();
  test.btn('买一支').click();test.btn('确定').click();
  const c=structuredClone(got);
  c.receipt.payment.requestId=c.receipt.requestId=test.requests.at(-1).body.requestId;
  bad(c);await test.reply(c);
  assert.equal(test.adopted.length,0);assert.ok(!test.btn('去背包施法'));
 }
 ui.pending.shift().reject(Error('lost'));await new Promise(r=>setImmediate(r));
 ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,wand);
 await ui.reply(await call(x.p,'island/action',wand));
 assert.equal(ui.owner.coins,1960);assert.match(ui.byId('hint').textContent,/已核对原收据/);
 ui.btn('去背包施法').click();assert.equal(ui.messages[0].destination,id);
 assert.equal(x.read().wand.count,1);assert.equal(x.read().boxCrystals.balance,21);
});
