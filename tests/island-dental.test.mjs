import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';

const item='10263',name='利牙八哥',icon='/legacy/canvas/island/dental/10263-0.svg';
const start=Date.parse('2012-09-20T00:00:00+08:00'),end=start+86400000,noon=start+43200000;

function fixture(t,at=noon,options={}){
  const env=sceneActivity(t,options),{store,now,tick,player}=env;
  tick(at-now());
  const p=player('爱牙小盒子','termitarium'),a=p.account;
  const read=()=>store.getIsland(a,p.context);
  const order=()=>{
    const {island:{server,scene},dentalHat:{id,price,currency,ticket}}=read();
    return {action:'ant-hat',item:id,price,currency,ticket,server,scene,confirmed:true,requestId:randomUUID()};
  };
  const buy=body=>store.islandAction(a,body,p.context);
  return {...env,p,a,read,order,buy};
}

test('爱牙日 · 北京时间 9 月 20 日固定 100 盒币，边界旧价失效，本机次年同日重温',t=>{
  const {now,tick,read,order,buy,p}=fixture(t,start-1);
  const full=order();
  assert.equal(full.price,920);assert.equal(read().dentalHat.expiresAt,null);
  tick(1);assert.throws(()=>buy(full),{code:'ISLAND_QUOTE'});
  const {dentalHat,otherStars,antQuotedAt}=read(),special=order();
  assert.equal(antQuotedAt,start);assert.match(special.ticket,/^[a-f0-9]{32}$/);
  assert.deepEqual(dentalHat,{id:item,name,currency:'coins',listPrice:920,price:100,points:0,
    expiresAt:end,owned:false,listed:false,ticket:special.ticket});
  const libra=otherStars.find(h=>h.id==='10264');
  assert.deepEqual([libra.name,libra.currency,libra.price,libra.expiresAt],['天秤座','crystals',199,null]);
  tick(end-1-now());assert.deepEqual(read().dentalHat,dentalHat);
  tick(1);assert.throws(()=>buy(special),{code:'ISLAND_QUOTE'});
  assert.equal(order().price,920);assert.equal(read().dentalHat.expiresAt,null);
  tick(Date.parse('2013-09-20T00:00:00+08:00')-now());
  assert.equal(order().price,100);assert.notEqual(order().ticket,special.ticket);
  assert.throws(()=>buy(special),{code:'ISLAND_QUOTE'});
  assert.equal(p.profile().coins,3000);assert.equal(p.profile().inventory.caps.length,0);
});

test('利牙八哥 · 两档实付均入盒帽栏，自己换装，不占天秤座、不送商城积分',t=>{
  for(const [at,spent,expiresAt] of [[noon,100,end],[end,920,null]]){
    using x=fixture(t,at);
    const {read,order,buy,store,a,p,db}=x,first=read(),b=order();
    assert.throws(()=>store.purchase(a,item),{code:'ITEM_NOT_FOUND'});
    const result=buy(b),{receipt,profile}=result;
    assert.equal(result.replayed,false);assert.equal(receipt.changed,true);
    assert.equal(receipt.coins,-spent);assert.equal(receipt.expiresAt,expiresAt);
    assert.deepEqual(receipt.payment,{kind:'antHatCoins',currency:'coins',itemId:item,requestId:b.requestId,
      balanceBefore:3000,balanceAfter:3000-spent,coinsSpent:spent});
    assert.equal(profile.coins,3000-spent);assert.deepEqual(result.boxCrystals,first.boxCrystals);
    assert.equal(result.dentalHat.owned,true);assert.equal(result.dentalHat.listed,false);
    assert.equal(result.otherStars.find(h=>h.id==='10264').owned,false);
    assert.deepEqual(profile.inventory.caps,[[item,name,0,'Infinity']]);
    assert.deepEqual(fleaItemDescriptor('caps',profile.inventory.caps[0]),{category:'caps',name,itemId:item,icon});
    assert.equal(profile.outfit.hat,'default');
    assert.equal(store.updateProfile(a,{outfit:{hat:item}}).outfit.hat,item);
    assert.equal(p.profile().outfit.hat,item);
    assert.throws(()=>buy(order()),{code:'ISLAND_OWNED'});
    assert.equal(db.prepare('SELECT count(*) n FROM box_crystal_shop_receipts').get().n,0);
  }
});

test('爱牙日 · 原站台、在线会话和明确确认缺一不可，余额变化与旧库存都先核验',t=>{
  const {p,a,db,store,read,buy,order,player}=fixture(t);
  const pending=order(),q=player('另一位买家','termitarium');
  assert.throws(()=>store.islandAction(a,pending,q.context),{code:'ISLAND_ROOM'});
  assert.throws(()=>store.islandAction(q.account,pending,q.context),{code:'ISLAND_QUOTE'});
  p.visit('4');assert.equal(read().dentalHat,undefined);
  assert.throws(()=>buy(pending),{code:'ISLAND_ROOM'});
  p.visit('termitarium',8);assert.throws(()=>buy(pending),{code:'ISLAND_ROOM'});
  assert.throws(()=>buy({...pending,server:8}),{code:'ISLAND_QUOTE'});
  p.visit('termitarium');
  for(const wrong of [{confirmed:false},{item:'10234'},{item:'10264'},{currency:'crystals'},{quantity:1},{points:1}])
    assert.throws(()=>buy({...pending,...wrong}),{status:400});
  for(const wrong of [{price:80},{price:920},{ticket:read().candle.ticket}])
    assert.throws(()=>buy({...pending,...wrong}),{code:'ISLAND_QUOTE'});
  assert.equal(p.profile().coins,3000);assert.equal(q.profile().coins,3000);
  const setCoins=n=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(n,a);
  setCoins(99);assert.throws(()=>buy(pending),{code:'ISLAND_QUOTE'});
  assert.throws(()=>buy(order()),{code:'ISLAND_FUNDS'});
  assert.equal(p.profile().coins,99);assert.deepEqual(p.profile().inventory.caps,[]);
  setCoins(100);
  const current=order();
  db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?)) WHERE account=?")
    .run(JSON.stringify([[10263,name,0,'Infinity']]),a);
  assert.ok(read().dentalHat.owned);
  assert.throws(()=>buy(current),{code:'ISLAND_QUOTE'});
  assert.throws(()=>buy(order()),{code:'ISLAND_OWNED'});
  assert.equal(p.profile().coins,100);assert.equal(p.profile().inventory.caps.length,1);
  assert.equal(db.prepare('SELECT count(*) n FROM island_receipts').get().n,0);
});

test('利牙八哥 · 回信丢失后跨零点查原单，未成交报价过期，同单改价冲突',async t=>{
  const x=fixture(t,end-1),{p,player,tick,order,db}=x,api=await activityApi(t,x);
  const second=player('零点后再买','termitarium'),b=order(),post=(who,body)=>api(who,'island/action',body);
  assert.equal((await post(null,b)).status,401);
  assert.equal((await api(p,'island/action',b,'https://example.invalid')).status,403);
  const before=await api(second,'island');
  const pending={...b,requestId:randomUUID(),ticket:before.dentalHat.ticket};
  const first=await post(p,b);assert.equal(first.status,200);assert.equal(first.replayed,false);
  tick(1);
  const replay=await post(p,b);assert.equal(replay.status,200);assert.ok(replay.replayed);
  assert.deepEqual(replay.receipt,first.receipt);assert.equal(replay.receipt.payment.coinsSpent,100);
  assert.equal(replay.dentalHat.price,920);assert.equal(replay.dentalHat.owned,true);
  assert.equal((await post(second,pending)).status,409);
  assert.equal((await post(p,{...b,price:920})).status,409);
  assert.throws(()=>x.buy({...b,price:920}),{code:'ISLAND_CONFLICT'});
  assert.equal(p.profile().coins,2900);assert.equal(p.profile().inventory.caps.length,1);
  assert.equal(second.profile().coins,3000);assert.equal(second.profile().inventory.caps.length,0);
  assert.equal(db.prepare('SELECT count(*) n FROM island_receipts').get().n,1);
});

test('利牙八哥 · 暂停和收据落盘中断都不扣款，恢复后原单可成交一次',t=>{
  let paused=true;
  const {db,a,p,order,buy}=fixture(t,noon,{isDeploymentDraining:()=>paused});
  db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',100) WHERE account=?").run(a);
  const b=order();
  assert.throws(()=>buy(b),{code:'ISLAND_PAUSE'});paused=false;
  db.exec("CREATE TRIGGER stop_dental AFTER INSERT ON island_receipts BEGIN SELECT RAISE(ABORT,'模拟写单中断'); END;");
  assert.throws(()=>buy(b),/模拟写单中断/);
  assert.equal(p.profile().coins,100);assert.deepEqual(p.profile().inventory.caps,[]);
  assert.equal(db.prepare('SELECT count(*) n FROM island_receipts').get().n,0);
  db.exec('DROP TRIGGER stop_dental');
  const paid=buy(b);assert.equal(paid.receipt.payment.balanceAfter,0);
  paused=true;
  const retry=buy(b);assert.ok(retry.replayed);assert.deepEqual(retry.receipt,paid.receipt);
  assert.equal(p.profile().coins,0);assert.deepEqual(p.profile().inventory.caps,[[item,name,0,'Infinity']]);
  assert.equal(db.prepare('SELECT count(*) n FROM island_receipts').get().n,1);
});

test('爱牙日 · 托管期间不能重复买，售出后原单只供核对，持有人能换装',t=>{
  const {store,p,a,read,buy,order,player}=fixture(t);
  const original=order(),paid=buy(original);
  const trade=(user,body)=>store.fleaAction(user,{zone:1,requestId:randomUUID(),
    expectedVersion:store.getFlea(user,1).flea.version,...body});
  p.visit('shichang01');
  const {stall:{stallId}}=trade(a,{action:'rent',slot:1});
  const {listing}=trade(a,{action:'list',stallId,category:'caps',itemId:item,quantity:1,unitPrice:220});
  assert.equal(listing.icon,icon);p.visit('termitarium');
  assert.ok(read().dentalHat.listed);assert.equal(read().dentalHat.owned,false);
  assert.throws(()=>buy(order()),{code:'ISLAND_OWNED'});
  const q=player('新主人','shichang01'),b=q.account,opened=trade(b,{action:'openShelf',stallId});
  trade(b,{action:'buy',stallId,listingId:listing.listingId,quantity:1,quotedUnitPrice:220,
    expectedListingVersion:listing.version,openReceiptId:opened.openReceipt.receiptId});
  q.visit('termitarium');assert.ok(store.getIsland(b,q.context).dentalHat.owned);
  assert.deepEqual(q.profile().inventory.caps,[[item,name,0,'Infinity']]);
  assert.equal(store.updateProfile(b,{outfit:{hat:item}}).outfit.hat,item);
  const balance=p.profile().coins,replay=buy(original);
  assert.ok(replay.replayed);assert.deepEqual(replay.receipt,paid.receipt);
  assert.equal(p.profile().coins,balance);assert.deepEqual(p.profile().inventory.caps,[]);
  assert.ok(!read().dentalHat.owned&&!read().dentalHat.listed);
  assert.equal(buy(order()).profile.coins,balance-100);
});
