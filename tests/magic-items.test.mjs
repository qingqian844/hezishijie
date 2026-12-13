import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {MAGIC_ITEMS,magicCount,featherEntrance} from '../server/magic-catalog.mjs';
import {serverFixture,noon} from './video-room-fixture.mjs';
import {createStore} from '../server/store.mjs';

function order(itemId,quantity=1){
  return {itemId,price:MAGIC_ITEMS.find(row=>row.id===itemId)?.price,quantity,requestId:randomUUID(),currency:'coins'};
}
const buy=(a,b,auth)=>a.post(b,'/api/shop/purchase',auth);
const count=(a,id)=>magicCount(a.profile.inventory.items,id);
const cast=(itemId,ticket,target)=>({type:'magic',itemId,ticket,target});
async function result(socket,request){
  const from=socket.events.length;
  socket.send(request);
  return socket.wait('magic-result',()=>true,from);
}

test('magic catalog has nine real icons and keeps the lesson and alchemy names and prices',async t=>{
  const {origin}=await serverFixture(t);
  const {items,magicItems}=await (await fetch(origin+'/api/catalog')).json();
  assert.deepEqual(magicItems,MAGIC_ITEMS);
  assert.deepEqual(magicItems.map(it=>[it.sourceId,it.name,it.price]),[
    ['16045','水球',20],['16002','竹蜻蜓',10],['16003','聚光灯',20],['16001','泡泡糖',20],
    ['16020','流星羽毛',10],['16030','百变豆',20],['16043','礼炮',10],['16021','无形蘑菇',10],['16022','烟花棒',10]]);
  for(const row of magicItems){
    assert.ok(!items.some(i=>i.id===row.id));
    assert.equal(row.magic,true);assert.equal(row.type,3);
    assert.ok(existsSync(new URL('../public/legacy/'+row.icon,import.meta.url)),row.icon);
  }
});

test('coin order is authenticated, quote and quantity checked, replay returns the latest profile without buying twice',async t=>{
  const {create}=await serverFixture(t),a=create('买水球');
  const b=order('waterball',3);
  assert.equal((await buy(a,b,false)).status,401);
  for(const extra of [{price:0},{quantity:0},{quantity:-1},{quantity:1.2},{quantity:100},{quantity:'2'},{currency:'crystals'},{requestId:'!'}, {account:a.p.account},{name:'测试'}, {coins:1}])
    assert.ok((await buy(a,{...b,...extra})).status>=400,JSON.stringify(extra));
  assert.deepEqual(a.profile.inventory.items,[]);assert.equal(a.profile.coins,3000);
  const [first,retry]=await Promise.all([buy(a,b),buy(a,b)]);
  assert.equal(first.status,200);assert.equal(retry.status,200);
  assert.equal([first,retry].filter(x=>x.replayed).length,1);assert.deepEqual(first.receipt,retry.receipt);
  assert.equal(first.receipt.coinsSpent,60);
  assert.equal((await buy(a,{...b,quantity:1})).status,409);
  assert.equal((await buy(a,{...b,itemId:'spotlight'})).status,409);
  await buy(a,order('waterball',2));
  const ack=await buy(a,b);
  assert.equal(ack.replayed,true);assert.equal(ack.profile.coins,2900);
  assert.deepEqual(ack.profile.inventory.items,[['水球','waterball',3,5]]);
  await buy(a,order('waterball',99));assert.equal((await buy(a,order('waterball',47))).status,409);
  assert.equal(count(a,'waterball'),104);assert.equal(a.profile.coins,920);
});

test('same room shares one targeted effect, no wallet or replay ticket is public; no repeat debit or charge for a missing target',async t=>{
  const {create,advance}=await serverFixture(t),a=create('泡泡糖'),b=create('长高了'),d=create('隔壁站台');
  await buy(a,order('bubblegum',4));
  const x=await a.connect(),y=await b.connect(),z=await d.connect(),id=b.p.account;
  const {magic}=await x.join('1');await y.join('1');
  z.send({type:'join',scene:'1',server:2});await z.wait('presence');
  assert.deepEqual(magic.effects,[]);
  const request=cast('bubblegum',magic.ticket,id);
  const first=await result(x,request);assert.equal(first.ok,true);
  assert.notEqual(first.ticket,magic.ticket);
  const effect=await y.wait('magic');assert.equal(effect.target,id);assert.equal(effect.account,a.p.account);
  assert.equal(effect.duration,10000);
  assert.deepEqual(Object.keys(effect).sort(),['account','duration','itemId','owner','scene','server','target','type']);
  assert.equal((await x.wait('account-profile',e=>e.profile.inventory?.items?.[0]?.[3]===3)).profile.coins,2920);
  assert.equal((await result(x,request)).code,'MAGIC_STALE');
  assert.equal((await result(x,{...request,ticket:first.ticket})).code,'MAGIC_ACTIVE');
  assert.equal((await result(x,cast('bubblegum',first.ticket,d.p.account))).code,'MAGIC_TARGET');
  assert.equal(count(a,'bubblegum'),3);assert.equal(count(b,'bubblegum'),0);
  assert.ok(!z.events.some(p=>p.type==='magic'));
  assert.ok(!y.events.some(e=>e.type==='account-profile'&&e.profile.account===a.p.account));
  advance(noon+3400);
  const later=await z.join('1');
  assert.equal(later.magic.effects.length,1);assert.equal(later.magic.effects[0].remaining,6600);
  assert.ok(!('ticket' in later.magic.effects[0]));
  advance(noon+10000);
  assert.deepEqual((await z.join('1')).magic.effects,[]);
  assert.equal((await result(x,{...request,ticket:first.ticket})).ok,true);assert.equal(count(a,'bubblegum'),2);
  assert.equal(y.events.filter(e=>e.type==='magic').length<=2,true);
});

test('handbook stacks are consumable by the holder, cosmetics can coexist and cannot impersonate another player',async t=>{
  const {create}=await serverFixture(t),a=create('道具练习'),b=create('看魔法');
  const x=await a.connect(),y=await b.connect();
  const {magic}=await x.join('1');const bTicket=(await y.join('1')).magic.ticket;
  const path='/api/handbook/map',start=await a.post({action:'start'},path);
  await a.post({action:'finish',ticket:start.ticket,target:'3'},path);
  await buy(a,order('qingteng',2));
  assert.equal(count(a,'qingteng'),12);
  const req=cast('qingteng',magic.ticket,a.p.account);
  assert.equal((await result(y,{...req,ticket:bTicket})).code,'MAGIC_EMPTY');
  for(const bad of [{account:b.p.account},{price:1},{duration:50000},{x:20},{scene:'1'},{target:1}])
    assert.equal((await result(x,{...req,...bad})).code,'MAGIC_INPUT');
  const ack=await result(x,req);assert.equal(ack.ok,true);
  assert.equal((await y.wait('magic')).duration,9000);
  assert.equal(count(a,'qingteng'),11);assert.equal(count(b,'qingteng'),0);
  await buy(a,order('bianbiandou'));await buy(a,order('mushroom'));
  const second=await result(x,cast('bianbiandou',ack.ticket,b.p.account));assert.equal(second.ok,true);
  const bean=await y.wait('magic',m=>m.itemId==='bianbiandou');
  assert.ok(Number.isInteger(bean.form)&&bean.form>=0&&bean.form<6);
  assert.equal((await result(x,cast('mushroom',second.ticket,b.p.account))).code,'MAGIC_ACTIVE');
  assert.equal(count(a,'mushroom'),1);assert.equal(count(a,'bianbiandou'),0);
  assert.deepEqual(b.profile.outfit,{hat:'default'});
});

test('changing maps invalidates pending casts and private owners remain isolated, including across a reconnect',async t=>{
  const {create}=await serverFixture(t),a=create('主人甲'),b=create('主人乙');
  await buy(a,order('waterball',2));const x=await a.connect(),y=await b.connect();
  const old=await x.join('1');await y.join('home');
  const {magic}=await x.join('home');
  assert.equal((await result(x,cast('waterball',old.magic.ticket,a.p.account))).code,'MAGIC_STALE');
  assert.equal((await result(x,cast('waterball',magic.ticket,b.p.account))).code,'MAGIC_TARGET');
  const ok=await result(x,cast('waterball',magic.ticket,a.p.account));assert.equal(ok.ok,true);
  assert.equal(count(a,'waterball'),1);
  assert.equal((await x.wait('magic')).owner,a.p.account);assert.ok(!y.events.some(row=>row.type==='magic'));
  const other=await a.connect();await other.join('home');
  assert.equal((await result(other,cast('waterball',ok.ticket,a.p.account))).code,'MAGIC_STALE');
  assert.equal(count(a,'waterball'),1);
});

test('feather returns only the caster to this scene entry, updates both clients and survives a reconnect',async t=>{
  const {create}=await serverFixture(t),a=create('归来'),b=create('看客');
  await buy(a,order('feather',2));
  const x=await a.connect(),y=await b.connect(),{magic}=await x.join('3');await y.join('3');
  const req=cast('feather',magic.ticket,a.p.account);
  assert.equal((await result(x,{...req,target:b.p.account})).code,'MAGIC_SELF');
  assert.equal((await result(x,{...req,x:900,y:200})).code,'MAGIC_INPUT');
  assert.equal((await result(x,req)).ok,true);
  const {destination,from}=await y.wait('magic');assert.deepEqual(from,{x:537,y:430});
  assert.deepEqual(destination,{x:245,y:395,direction:5,moving:false,pose:null});
  assert.equal(a.profile.x,245);assert.equal(a.profile.y,395);
  assert.equal(count(a,'feather'),1);assert.equal(b.profile.x,512);assert.equal(b.profile.y,400);
  const z=await a.connect(),saved=await z.join('3');
  assert.equal(saved.self.x,245);assert.equal(saved.self.y,395);
  assert.deepEqual(saved.magic.effects,[]);
  const room=await z.join('boomzone');
  assert.equal((await result(z,cast('feather',room.magic.ticket,a.p.account))).code,'MAGIC_NO_JUMP');
  assert.equal(count(a,'feather'),1);assert.equal(featherEntrance('volcano'),null);
  assert.deepEqual(featherEntrance('midao'),{x:72,y:155});
});

test('fireworks take bounded stage coordinates only and work without an avatar',async t=>{
  const {create}=await serverFixture(t),a=create('放礼炮'),b=create('看烟花');
  await buy(a,order('libao'));await buy(a,order('sparkler'));
  const x=await a.connect(),y=await b.connect(),{magic}=await x.join('5');await y.join('5');
  const req={type:'magic',itemId:'libao',ticket:magic.ticket,x:433,y:216};
  for(const extra of [{x:1024},{y:-1},{x:'1'},{target:b.p.account},{y:630},{x:4.5}])
    assert.equal((await result(x,{...req,...extra})).code,'MAGIC_INPUT');
  const ok=await result(x,req);assert.equal(ok.ok,true);
  const effect=await y.wait('magic');assert.equal(effect.x,433);assert.equal(effect.y,216);
  assert.equal(count(a,'libao'),0);
  assert.equal((await result(x,{...req,ticket:ok.ticket,itemId:'sparkler'})).ok,true);
  assert.equal((await y.wait('magic',e=>e.itemId==='sparkler')).itemId,'sparkler');
  assert.equal(count(a,'sparkler'),0);
});

test('no stale scope, blocked player, interrupted deployment or mismatched session can spend a stack',t=>{
  const actors=new Map();
  let draining=false;
  const s=createStore({filename:':memory:',getLiveActor:(account,auth)=>!auth||auth.sessionId==='ok'?actors.get(account):null,
    isDeploymentDraining:()=>draining});
  t.after(()=>s.close());
  const create=name=>s.createUser({name,passwordHash:'scrypt$fixture-only'}).account;
  const a=create('朋友甲'),b=create('朋友乙');
  const room={server:1,scene:'coffee2',owner:''};actors.set(a,room);actors.set(b,room);
  const purchase=order('spotlight',2);
  s.buyMagic(a,purchase);
  const params={room,sessionId:'ok',itemId:'spotlight',target:b};
  assert.throws(()=>s.castMagic(a,{...params,sessionId:'other'}),{code:'MAGIC_SCENE'});
  assert.throws(()=>s.castMagic(a,{...params,room:{...room,owner:b}}),{code:'MAGIC_SCENE'});
  assert.throws(()=>s.castMagic(a,{...params,room:{...room,teamId:9}}),{code:'MAGIC_SCENE'});
  s.blockFriend(a,b);
  assert.throws(()=>s.castMagic(a,params),{code:'MAGIC_TARGET'});
  s.unblockFriend(a,b);
  draining=true;
  assert.throws(()=>s.castMagic(a,params),{code:'MAGIC_SCENE'});
  assert.throws(()=>s.buyMagic(a,order('spotlight')),{code:'DEPLOYMENT_DRAIN'});
  assert.equal(s.buyMagic(a,purchase).replayed,true);
  draining=false;
  assert.equal(magicCount(s.castMagic(a,params).inventory.items,'spotlight'),1);
});
