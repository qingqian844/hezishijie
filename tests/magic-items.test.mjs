import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {MAGIC_ITEMS,magicCount,featherEntrance} from '../server/magic-catalog.mjs';
import {serverFixture,noon} from './video-room-fixture.mjs';
import {createStore} from '../server/store.mjs';

function order(itemId,quantity=1){
  const item=MAGIC_ITEMS.find(row=>row.id===itemId);
  return {itemId,price:item?.price,quantity,requestId:randomUUID(),currency:item?.currency??'coins'};
}
const buy=(a,b,auth)=>a.post(b,'/api/shop/purchase',auth);
const count=(a,id)=>magicCount(a.profile.inventory.items,id);
const cast=(itemId,ticket,target)=>({type:'magic',itemId,ticket,target});
async function result(socket,request){
  const from=socket.events.length;
  socket.send(request);
  return socket.wait('magic-result',()=>true,from);
}

test('第三集商城魔法道具首屏九格、盒晶包、盒币单件与原有第二页均有实际图标',async t=>{
  const {origin}=await serverFixture(t);
  const {items,magicItems}=await (await fetch(origin+'/api/catalog')).json();
  assert.deepEqual(magicItems,MAGIC_ITEMS);
  assert.deepEqual(magicItems.map(it=>[it.sourceId,it.name,it.price,it.currency,it.packSize??1]),[
    ['16049','魔法权杖',79,'crystals',20],['16048','炸弹',79,'crystals',10],['16046','公主魔法棒',40,'coins',1],
    ['16045','水球',40,'coins',1],['16043','礼炮',40,'coins',1],['16020','流星羽毛',40,'coins',1],
    ['16021','无形蘑菇',40,'coins',1],[null,'充电球',40,'coins',1],['12112','火球',5,'coins',1],
    ['16002','竹蜻蜓',10,'coins',1],['16003','聚光灯',20,'coins',1],['16001','泡泡糖',20,'coins',1],
    ['16030','百变豆',20,'coins',1],['16022','烟花棒',10,'coins',1],
    ['16044','魔法汤圆',10,'coins',1],['16050','大大元宝',25,'coins',1],['16051','香香腊八粥',25,'coins',1],
    ['16052','绵绵雪球',25,'coins',1],['16053','红鼻子雪人',25,'coins',1],['16054','小花灯',25,'coins',1],
    ['16010','照相机',10,'coins',1],['12113','冰弹',5,'coins',1]]);
  assert.equal(new Set(magicItems.map(row=>row.id)).size,22);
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
  assert.equal(first.receipt.coinsSpent,120);
  assert.equal((await buy(a,{...b,quantity:1})).status,409);
  assert.equal((await buy(a,{...b,itemId:'spotlight'})).status,409);
  await buy(a,order('waterball',2));
  const ack=await buy(a,b);
  assert.equal(ack.replayed,true);assert.equal(ack.profile.coins,2800);
  assert.deepEqual(ack.profile.inventory.items,[['水球','waterball',3,5]]);
  assert.equal((await buy(a,order('waterball',70))).status,200);
  assert.equal((await buy(a,order('waterball',1))).status,409);
  assert.equal(count(a,'waterball'),75);assert.equal(a.profile.coins,0);
  assert.equal((await buy(a,{...order('waterball'),price:20})).code,'MAGIC_PRICE');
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

test('公主魔法和充电光环按剩余时长同步，火球和冰弹是巨蚊兽专用品，不能在普通地图消耗',async t=>{
  const {create,advance}=await serverFixture(t),a=create('魔法师'),b=create('粉色蝴蝶'),c=create('新来的小盒子');
  for(const itemId of ['princessWand','mushroom','chargeOrb','fireball','icebomb'])assert.equal((await buy(a,order(itemId,2))).status,200);
  const x=await a.connect(),y=await b.connect();
  const {magic}=await x.join('7');await y.join('7');const id=b.p.account;
  assert.equal((await result(x,cast('fireball',magic.ticket,id))).code,'MAGIC_INPUT');
  assert.equal(count(a,'fireball'),2);
  assert.equal((await result(x,cast('icebomb',magic.ticket,id))).code,'MAGIC_INPUT');
  assert.equal(count(a,'icebomb'),2);
  const first=await result(x,cast('princessWand',magic.ticket,id));assert.equal(first.ok,true);
  assert.equal((await y.wait('magic')).duration,10000);
  assert.equal((await result(x,cast('mushroom',first.ticket,id))).code,'MAGIC_ACTIVE');
  assert.equal(count(a,'mushroom'),2);
  const charged=await result(x,cast('chargeOrb',first.ticket,id));assert.equal(charged.ok,true);
  advance(noon+1000);const z=await c.connect(),state=(await z.join('7')).magic;
  assert.deepEqual(state.effects.map(e=>[e.itemId,e.target,e.remaining]),[['princessWand',id,9000],['chargeOrb',id,5900]]);
  assert.equal(count(a,'princessWand'),1);assert.equal(count(a,'chargeOrb'),1);
  assert.equal(b.profile.inventory.items.length,0);
  advance(noon+11000);assert.equal((await result(x,cast('mushroom',charged.ticket,id))).ok,true);
});

test('兑换后购买两种盒晶包，同场施放各消耗一件，回执重放不补回已用数量，兼容原价订单',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'box-magic-packs-')),dataFile=join(dir,'world.sqlite');
  const {create,advance}=await serverFixture(t,{dataFile});
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const a=create('魔法盒子'),b=create('同场盒子'),c=create('后来盒子');
  const db=new DatabaseSync(dataFile),old={...order('waterball',2),price:20},oldReceipt=randomUUID();
  try{
    db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',158000) WHERE account=?").run(a.p.account);
    db.prepare("INSERT INTO magic_purchases VALUES(?,?,?,?,?,?,?,?)").run(a.p.account,old.requestId,old.itemId,2,20,40,oldReceipt,noon-1);
  }finally{db.close();}
  const historic=await buy(a,old);
  assert.equal(historic.status,200);assert.equal(historic.receipt.id,oldReceipt);assert.equal(historic.replayed,true);
  assert.equal(historic.receipt.coinsSpent,40);assert.equal(historic.profile.coins,158000);
  assert.equal((await buy(a,{...old,price:40})).status,409);
  assert.notEqual((await buy(a,{...old,requestId:randomUUID()})).status,200);
  const funds=await a.post({requestId:randomUUID(),coinsPerCrystal:1000,quantity:158},'/api/box-crystals/exchange');
  assert.equal(funds.status,200);assert.equal(funds.profile.coins,0);
  const wand=order('scepter'),pop=order('partyBomb');
  assert.equal((await buy(a,wand)).boxCrystals.balance,79);
  assert.equal((await buy(a,pop)).boxCrystals.balance,0);
  const x=await a.connect(),y=await b.connect(),{magic}=await x.join('7');await y.join('7');
  const req=cast(wand.itemId,magic.ticket,b.p.account);
  const first=await result(x,req);assert.equal(first.ok,true);
  const effect=await y.wait('magic');assert.equal(effect.itemId,wand.itemId);assert.equal(effect.target,b.p.account);
  assert.equal((await result(x,req)).ok,false);
  const second=await result(x,{type:'magic',itemId:pop.itemId,ticket:first.ticket,x:329,y:221});
  assert.equal(second.ok,true);
  const burst=await y.wait('magic',v=>v.itemId===pop.itemId);assert.deepEqual([burst.x,burst.y],[329,221]);
  advance(noon+1500);const z=await c.connect(),state=(await z.join('7')).magic;
  assert.deepEqual(state.effects.map(e=>[e.itemId,e.remaining]),[['scepter',effect.duration-1500]]);
  for(const [order,remaining] of [[wand,19],[pop,9]]){
    const r=await buy(a,order);assert.equal(r.replayed,true);assert.equal(r.boxCrystals.balance,0);
    assert.equal(magicCount(r.profile.inventory.items,order.itemId),remaining);assert.equal(count(a,order.itemId),remaining);
  }
  assert.deepEqual(b.profile.inventory.items,[]);
});

for(const id of ['16044','16050','16051','16052','16053']){
  test('节庆变身 '+id+'：只能点自己，和旧变身互斥，旁观、迟到、还原与切图',async t=>{
    const {create,advance}=await serverFixture(t);
    const a=create('小团圆'),b=create('看灯人'),c=create('迟来的伙伴');
    const next=id==='16050'?'16044':'16050';
    const purchase=order(id,2),result1=await buy(a,purchase);
    assert.equal(result1.status,200);assert.equal(result1.receipt.coinsSpent,purchase.price*2);
    assert.equal((await buy(a,purchase)).replayed,true);
    await buy(a,order(next));await buy(b,order('bianbiandou'));
    const x=await a.connect(),y=await b.connect(),z=await c.connect();
    const my=(await x.join('newYearPlaza')).magic.ticket,their=(await y.join('newYearPlaza')).magic.ticket;
    const before=a.profile;
    assert.equal((await result(x,cast(id,my,b.p.account))).code,'MAGIC_SELF');
    assert.deepEqual(a.profile,before);
    const used=await result(x,cast(id,my,a.p.account));assert.ok(used.ok);assert.equal(count(a,id),1);
    const live=await y.wait('magic');assert.equal(live.duration,12000);
    assert.equal(live.account,a.p.account);assert.equal(live.target,a.p.account);assert.equal(live.itemId,id);
    assert.equal(live.profile,undefined);assert.equal(live.ticket,undefined);
    assert.equal((await result(x,cast(next,used.ticket,a.p.account))).code,'MAGIC_ACTIVE');
    assert.equal((await result(y,cast('bianbiandou',their,a.p.account))).code,'MAGIC_ACTIVE');
    assert.equal(count(a,next),1);assert.equal(count(b,'bianbiandou'),1);
    const after=a.profile;
    for(const field of ['outfit','scene','x','y','coins','skin','server'])assert.deepEqual(after[field],before[field]);
    advance(noon+7200);const late=(await z.join('newYearPlaza')).magic.effects;
    assert.deepEqual(late,[{itemId:id,account:a.p.account,target:a.p.account,duration:12000,remaining:4800}]);
    advance(noon+12000);assert.deepEqual((await z.join('newYearPlaza')).magic.effects,[]);
    const again=await result(x,cast(next,used.ticket,a.p.account));assert.ok(again.ok);
    await x.join('coffee2');assert.deepEqual((await z.join('coffee2')).magic.effects,[]);
    assert.equal(count(a,next),0);
  });
}

test('节庆花灯：只发落点和时长，错误目标不扣，重放不消耗，别的房间和后来者不播放',async t=>{
  const {create}=await serverFixture(t),a=create('点花灯'),b=create('来赏灯'),c=create('在别处');
  const id='16054';await buy(a,order(id,2));
  const x=await a.connect(),y=await b.connect(),z=await c.connect(),{magic}=await x.join('1');
  await y.join('1');await z.join('3');
  const req={type:'magic',itemId:id,ticket:magic.ticket,x:321,y:485};
  for(const patch of [{x:-1},{y:630},{x:1.5},{target:b.p.account},{duration:30000}])
    assert.equal((await result(x,{...req,...patch})).code,'MAGIC_INPUT');
  assert.equal(count(a,id),2);
  const ok=await result(x,req);assert.ok(ok.ok);assert.equal(count(a,id),1);
  const packet=await y.wait('magic');assert.equal(packet.itemId,id);assert.equal(packet.duration,5600);
  assert.deepEqual([packet.x,packet.y,packet.target],[321,485,undefined]);
  assert.equal((await result(x,req)).code,'MAGIC_STALE');assert.equal(count(a,id),1);
  assert.deepEqual((await z.join('1')).magic.effects,[]);assert.ok(!z.events.some(p=>p.type==='magic'));
});

test('照相机不走房间魔法施放通道，也不扣库存或广播',async t=>{
  const {create}=await serverFixture(t),a=create('摄影小盒');
  await buy(a,order('16010'));const x=await a.connect();
  const {magic}=await x.join('1');
  assert.equal((await result(x,cast('16010',magic.ticket,a.p.account))).code,'MAGIC_INPUT');
  assert.equal(count(a,'16010'),1);assert.ok(!x.events.some(p=>p.type==='magic'));
});

test('小交警 · 真实车站领旗、戴旗后他人魔法不扣，摘旗能重用原凭据',async t=>{
  const {create}=await serverFixture(t),a=create('小风'),b=create('领旗人');
  await buy(a,order('bubblegum',2));
  const x=await a.connect(),y=await b.connect();
  const {magic}=await x.join('1');await y.join('1');
  const action=async(action,patch={})=>b.post({id:'10035',action,...patch,
    ticket:(await b.request('/api/medals')).wall.ticket,requestId:randomUUID()},'/api/medals/action');
  assert.equal((await action('signup',{answers:['queue','kind','guide']})).status,200);
  assert.equal((await action('uniform')).status,200);
  const req=cast('bubblegum',magic.ticket,b.p.account);
  assert.equal((await result(x,req)).code,'TRAFFIC_MAGIC');assert.equal(count(a,'bubblegum'),2);
  assert.equal((await b.request('/api/profile',{outfit:{hat:'default'}})).status,200);
  assert.equal((await result(x,req)).ok,true);assert.equal(count(a,'bubblegum'),1);
});
