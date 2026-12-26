import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import counter from './helpers/scene-counter.cjs';
import * as IslandBoard from '../public/legacy/canvas/island/board.mjs';

const item='10353',name='爱心烛焰',noon=Date.parse('2012-11-22T12:00:00+08:00');
function example(t,options={}){
  const env=sceneActivity(t,options),{now,tick,store,player}=env;
  tick(noon-now());
  const p=player('烛光小屋','termitarium'),a=p.account;
  const read=()=>store.getIsland(a,p.context);
  const order=()=>{
    const {price,currency,ticket}=read().candle;
    return {action:'ant-hat',scene:'termitarium',server:p.profile().server,item,price,currency,ticket,confirmed:true,requestId:randomUUID()};
  };
  const buy=body=>store.islandAction(a,body,p.context);
  return {...env,p,a,read,buy,order};
}

test('爱心烛焰 · 白蚁窝和社区商城第三页共用一顶冠军帽，个人自创帽不占用购买资格',t=>{
  for(const antFirst of [false,true]){
    using sample=example(t);
    const {store,read,a,p,order,buy,db,tick}=sample;
    const paper=['thx_'+'3'.repeat(24),name,0,'Infinity','thanks-v1'];
    db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?)) WHERE account=?").run(JSON.stringify([paper]),a);
    const {price,listPrice,points,currency,expiresAt,name:label,id,owned,listed}=read().candle;
    assert.deepEqual([price,listPrice,points,currency,expiresAt,label,id,owned,listed],[100,100,0,'coins',null,name,item,false,false]);
    const regular=()=>store.purchase(a,item),first=order();
    if(antFirst){
      const result=buy(first),paid=result.receipt.payment;
      assert.equal(result.replayed,false);assert.equal(paid.coinsSpent,100);
      assert.equal(paid.balanceBefore,3000);assert.equal(paid.balanceAfter,2900);
      assert.throws(regular,{code:'ALREADY_OWNED'});
      tick(370*86400000);const replay=buy(first);assert.equal(replay.replayed,true);
      assert.deepEqual(replay.receipt,result.receipt);
    }else{
      regular();assert.throws(()=>buy(first),{code:'ISLAND_QUOTE'});
    }
    assert.throws(()=>buy(order()),{code:'ISLAND_OWNED'});
    const v=read();assert.ok(v.candle.owned);assert.equal(v.profile.coins,2900);
    assert.equal(v.boxCrystals.balance,0);assert.equal(v.boxCrystals.mallPoints,0);
    const {caps}=p.profile().inventory;assert.equal(caps.length,2);
    assert.deepEqual(caps[0],paper);assert.deepEqual(caps[1].slice(0,2),[item,name]);
    assert.equal(fleaItemDescriptor('caps',paper),null);
    assert.deepEqual(fleaItemDescriptor('caps',caps[1]),{category:'caps',name,itemId:item,icon:'/legacy/assets/wear/community/10353-v1.png'});
    assert.equal(p.profile().outfit.hat,'default');
    for(const hat of [item,paper[0]])assert.equal(store.updateProfile(a,{outfit:{hat}}).outfit.hat,hat);
    assert.deepEqual(db.prepare('pragma foreign_key_check').all(),[]);
  }
});

test('爱心烛焰 · 报价跟随站台和随身余额，跨站、寄售、暂停、余额不足均不重扣',t=>{
  let paused=false;
  const {p,a,db,store,read,buy,order}=example(t,{isDeploymentDraining:()=>paused});
  const old=order();
  p.visit('4');assert.equal(read().candle,undefined);assert.throws(()=>buy(old));
  p.visit('termitarium',8);assert.throws(()=>buy(old),{code:'ISLAND_ROOM'});
  p.visit('termitarium');
  paused=true;assert.throws(()=>buy(old),{code:'ISLAND_PAUSE'});paused=false;
  for(const data of [{currency:'crystals'},{confirmed:false},{points:1},{quantity:2},{item:'thx_'+'a'.repeat(24)}])
    assert.throws(()=>buy({...old,...data}),{status:400});
  assert.throws(()=>buy({...old,price:80}),{code:'ISLAND_QUOTE'});
  const balance=n=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(n,a);
  balance(99);assert.throws(()=>buy(old),{code:'ISLAND_QUOTE'});assert.throws(()=>buy(order()),{code:'ISLAND_FUNDS'});
  assert.equal(p.profile().inventory.caps.length,0);assert.equal(p.profile().coins,99);
  balance(3000);const paid=buy(old);
  store.savePosition(a,{scene:'shichang01',server:1,visitOwner:a});
  const trade=body=>store.fleaAction(a,{zone:1,requestId:randomUUID(),expectedVersion:store.getFlea(a,1).flea.version,...body});
  const {stall}=trade({action:'rent',slot:1});
  trade({action:'list',stallId:stall.stallId,category:'caps',itemId:item,quantity:1,unitPrice:100});
  p.visit('termitarium');assert.ok(read().candle.listed);assert.equal(read().candle.owned,false);
  assert.throws(()=>buy(order()),{code:'ISLAND_OWNED'});
  assert.deepEqual(buy(old).receipt,paid.receipt);assert.equal(p.profile().inventory.caps.length,0);
  assert.equal(p.profile().coins,2700);
});

test('爱心烛焰 · 八面预览不下单，取消不扣费，遗失回信核对原单后去背包',async t=>{
  const x=example(t),{p,read,db,a}=x,api=await activityApi(t,x);
  const open=(route='#shop')=>counter('island','termitarium',route,{IslandBoard},p.profile());
  const ui=open();await ui.reply(read());ui.btn('冠军盒帽').click();
  assert.equal(ui.byId('title').textContent,'蚂蚁商城 · 感恩盒帽');
  const view=ui.elements.find(e=>e.tag==='img'&&e.alt===name+' · 正面');
  const front='../../assets/wear/community/10353-v1.png';
  assert.equal(view.src,front);
  for(const side of ['se','e','ne','n','nw','w','sw']){
    ui.btn('向右转').click();
    assert.equal(view.src,'../../assets/wear/community/directions/10353/'+side+'-v1.png');
  }
  ui.btn('向右转').click();assert.equal(view.src,front);
  ui.btn('向左转').click();assert.match(view.src,/sw-v1\.png$/);
  ui.btn('购买爱心烛焰').click();ui.btn('再想想').click();
  assert.equal(ui.requests.length,1);assert.equal(p.profile().coins,3000);
  ui.btn('十月上新').click();ui.btn('冠军盒帽').click();
  ui.btn('购买爱心烛焰').click();const yes=ui.btn('确定');yes.click();yes.click();
  assert.equal(ui.requests.length,2);const req=ui.requests.at(-1).body;
  assert.equal(req.item,item);assert.equal(req.price,100);assert.equal(req.currency,'coins');
  const original=await api(p,'island/action',req);
  assert.equal(original.status,200);assert.equal(original.profile.coins,2900);
  ui.pending.shift().reject(Error('lost'));await new Promise(resolve=>setImmediate(resolve));
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,req);
  const paid=await api(p,'island/action',req);
  assert.equal(paid.replayed,true);await ui.reply(paid);
  assert.match(ui.byId('hint').textContent,/原收据.*3000 → 2900/);
  assert.equal(ui.adopted.length,1);assert.equal(ui.adopted[0].inventory.caps.length,1);
  ui.btn('试戴爱心烛焰').click();const msg=ui.messages.at(-1);
  assert.equal(msg.rule,'ant-hat');assert.equal(msg.destination,item);assert.equal(msg.target.account,a);
  for(const edit of [
    v=>delete v.candle,v=>v.candle.id='10269',v=>v.candle.name='别的帽子',v=>v.candle.price=80,
    v=>v.candle.listPrice=120,v=>v.candle.expiresAt=noon+100,v=>v.candle.points=20,
    v=>v.candle.currency='crystals',v=>v.candle.owned=false]){
    const input=read();edit(input);const other=open('#candle');await other.reply(input);
    assert.equal(other.adopted.length,0);assert.ok(other.btn('刷新'));assert.ok(!other.btn('试戴爱心烛焰'));
  }
  db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json('[]'),'$.coins',99) WHERE account=?").run(a);
  const noMoney=open('#candle');await noMoney.reply(read());
  assert.equal(noMoney.btn('购买爱心烛焰').disabled,true);assert.match(noMoney.byId('hint').textContent,/还差 1 盒币/);
});
