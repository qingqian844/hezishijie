import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,webcrypto} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {CATALOG} from '../server/catalog.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createMallFixture,settle} from './helpers/mall-dom-fixture.mjs';

const hats=[
  ['10075','龙帽',1000,5],['10224','圣诞老人',1000,6],
  ['paopaotun','泡泡豚',1000,8],['10196','微笑斑马',1800,8],
  ['10192','疯狂的兔子',2011,8],['10191','甜蜜的兔子',2011,8]
];
function shop(t,options){
  const g=sceneActivity(t,options),{store,player,db}=g;
  const a=player('笑脸','4'),b=player('风筝','4');
  const read=(p=a)=>store.getEnvoy(p.account,p.context);
  const start=(p=a)=>{
    const {trial:{ticket,slot,day}}=store.getDreamTrial(p.account,p.context);
    return store.dreamTrialAction(p.account,{action:'claim',ticket,slot,day,requestId:randomUUID(),confirmed:true},p.context);
  };
  const order=(n=0,p=a)=>{
    const {week,ticket}=read(p).envoy,[itemId,,price]=hats[n];
    return {action:'buyHat',itemId,price,week,ticket,confirmed:true,requestId:randomUUID()};
  };
  const buy=(body,p=a)=>store.envoyAction(p.account,body,p.context);
  const paid=()=>db.prepare('SELECT count(*) n FROM envoy_hat_sales').get().n;
  return {...g,a,b,read,start,order,buy,paid};
}

test('密使商城 · 录像六款按标价进入自己的盒帽栏，售罄、别名和普通购买入口不放行',t=>{
  const {a,b,read,order,start,buy,store,paid,tick}=shop(t);
  assert.deepEqual(read().envoy.shop,[]);
  assert.throws(()=>buy(order()),{code:'ENVOY_EXPIRED'});
  start();start(b);
  assert.deepEqual(read().envoy.shop,hats.map(([id,name,price])=>({id,name,price})));
  for(const [i,[id,name,price]] of hats.entries()){
    const p=i%2?a:b,initial=p.profile(),o=order(i,p);
    assert.throws(()=>store.purchase(p.account,id),{code:'ITEM_PREVIEW_ONLY'});
    assert.throws(()=>buy({...o,itemId:'10037'},p),{code:'ENVOY_CHANGED'});
    const got=buy(o,p),last=got.profile.inventory.caps.at(-1);
    assert.equal(got.receipt.after,initial.coins-price);
    assert.equal(got.profile.coins,got.receipt.after);
    assert.deepEqual(last,[id,name,0,'Infinity','envoy-shop-v1']);
    assert.equal(fleaItemDescriptor('caps',last),null);
    assert.equal(got.profile.outfit.hat,'default');
    assert.equal(buy(o,p).replayed,true);
    assert.throws(()=>buy(order(i,p),p),{code:'ALREADY_OWNED'});
    const w=store.getBoxCrystals(p.account).boxCrystals;
    assert.equal(w.balance,0);assert.equal(w.mallPoints,0);
    assert.equal(read(p).envoy.wage===null,i<2);
    if(i<2)buy({action:'wage',requestId:randomUUID(),ticket:o.ticket,week:o.week,confirmed:true},p);
  }
  assert.equal(paid(),6);tick(86400000);
  assert.deepEqual(read().envoy.shop,[]);
  for(const p of [a,b])for(const [hat] of p.profile().inventory.caps)
    assert.equal(store.updateProfile(p.account,{outfit:{hat}}).outfit.hat,hat);
});

test('密使商城 · 重提、并发、切服、跨角色与到期，结账后永久佩戴，重启不再扣钱',async t=>{
  const g=shop(t),{a,b,read,start,order,tick,paid,now,filename,actors}=g;
  const api=await activityApi(t,g),post=(body,p=a)=>api(p,'envoy/action',body);
  start();start(b);const body=order(2);
  assert.equal((await post(body,b)).code,'ENVOY_CHANGED');
  for(const change of [{quantity:2},{currency:'coins'},{price:0},{confirmed:false},{coins:0},{itemId:10197}])
    assert.equal((await post({...body,...change})).status,400);
  for(const change of [{price:999},{itemId:'10197'},{itemId:'10038'}])
    assert.equal((await post({...body,...change})).code,'ENVOY_CHANGED');
  a.visit('4',2);assert.equal((await post(body)).code,'ENVOY_CHANGED');
  a.visit('4');assert.equal(paid(),0);
  const both=await Promise.all([post(body),post(body),post({...body,requestId:randomUUID()})]);
  assert.equal(both.filter(x=>x.status===200&&!x.replayed).length,1);
  assert.equal(both.filter(x=>x.status===200||x.code==='ALREADY_OWNED').length,3);
  const got=both.find(r=>r.status===200&&!r.replayed).receipt;
  const orig={...body,requestId:got.requestId};
  assert.equal((await post({...order(0),requestId:orig.requestId})).code,'ENVOY_CONFLICT');
  assert.equal((await post({action:'wage',ticket:body.ticket,week:body.week,confirmed:true,requestId:orig.requestId})).code,'ENVOY_CONFLICT');
  const late=order(1);tick(read().envoy.expiresAt-now());
  assert.equal((await post(late)).code,'ENVOY_EXPIRED');
  assert.deepEqual((await post(orig)).receipt,got);
  const boot=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    const again=boot.envoyAction(a.account,orig,a.context);
    assert.equal(again.replayed,true);assert.equal(again.profile.coins,2000);assert.equal(paid(),1);
    assert.equal(again.profile.inventory.caps.length,1);assert.equal(b.profile().coins,3000);
  }finally{boot.close();}
});

test('密使商城 · 维护暂停、余额不足、旧版数字编号和写盘失败不吞购买机会',t=>{
  let paused=true;
  const {a,db,start,order,buy,paid}=shop(t,{isDeploymentDraining:()=>paused});
  paused=false;start();const o=order(2),orig=a.profile();
  paused=true;assert.throws(()=>buy(o),{code:'ENVOY_PAUSE'});paused=false;
  const set=p=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  set({...orig,coins:999});assert.throws(()=>buy(o),{code:'INSUFFICIENT_FUNDS'});
  const old=structuredClone(orig);old.inventory.caps.push(['10197','泡泡豚',0,'Infinity']);
  set(old);assert.throws(()=>buy(o),{code:'ALREADY_OWNED'});set(orig);
  db.exec("CREATE TRIGGER block_receipt BEFORE UPDATE ON users BEGIN SELECT raise(ABORT,'pause write'); END");
  assert.throws(()=>buy(o),/pause write/);db.exec('DROP TRIGGER block_receipt');
  assert.deepEqual(a.profile(),orig);assert.equal(paid(),0);
  assert.equal(buy(o).profile.coins,2000);assert.equal(paid(),1);
});

async function market(g,respond){
  let elapsed=0,expire;
  const orders=[];
  const ui=await createMallFixture({envoy:{
    crypto:webcrypto,performance:{now:()=>elapsed},profile:g.a.profile(),
    setTimeout:(fn,ms)=>{expire=()=>{elapsed+=ms;fn();};return 1;},
    request:async(path,options)=>{
      assert.equal(options.adoptProfile,false);
      if(path==='/api/envoy')return g.read();
      assert.equal(path,'/api/envoy/action');assert.equal(options.method,'POST');
      orders.push(structuredClone(options.body));return respond(options.body,orders.length);
    }
  }});
  const view=n=>{ui.get('#tabSq').click();ui.get('#p'+hats[n][3]).click();return ui.card(hats[n][0]);};
  return Object.assign(ui,{view,orders,expire:()=>expire(),store:ui.context.BoxMallStore});
}

test('密使商城 · 六款试戴，核对八向、原有售罄格、计时截止和保留的原版泡泡豚',async t=>{
  const g=shop(t);g.start();const {view,get,card,context,expire,orders}=await market(g,g.buy);
  for(const [i,[id]] of hats.entries()){
    const card=view(i);assert.equal(card.querySelector('input').disabled,false);
    assert.equal(card.querySelector('.mall-member-badge').textContent,'密使');
    card.querySelector('dt').click();
    assert.equal(get('#pvAvatar').style.display,'block');
    for(let d=0;d<8;d++){
      const hat=context.BoxInventory.describeHat(id,d);
      assert.ok(hat.src);
      if(id==='paopaotun'){
        assert.equal(hat.src,context.BoxInventory.describeHat('10197',d).src);
        assert.match(hat.src,/custom\/paopaotun\/\w+\.png$/);
        assert.equal(hat.showBody,false);
      }else assert.equal(hat.src,'canvas/envoy/hats/'+id+'-'+Math.min(d,8-d)+'.svg');
    }
  }
  get('#p1').click();
  assert.equal(card('10037').querySelector('input').disabled,true);
  card('10037').querySelector('dt').click();
  assert.equal(get('#pvAvatar').style.display,'none');
  expire();assert.equal(view(5).querySelector('input').disabled,true);
  assert.equal(orders.length,0);
  assert.equal(CATALOG.find(r=>r.id==='10191').purchasable,false);
});

test('密使商城 · 错位回执和丢包都保留原请求，过期后仍可查回，不能错付另一顶',async t=>{
  const g=shop(t);g.start();
  const ui=await market(g,(o,n)=>{
    const got=g.buy(o);
    if(n===1)throw Error('中断');
    if(n===2)got.receipt.name='龙帽';
    if(n===3)got.profile.inventory.caps=[];
    return got;
  });
  const btn=ui.view(3).querySelector('input');btn.click();await settle();
  assert.equal(g.paid(),1);assert.equal(ui.orders.length,1);assert.equal(ui.profile.coins,3000);
  assert.ok(ui.store.state.pending);
  const q=ui.orders[0];assert.equal(q.price,1800);assert.equal(q.itemId,'10196');
  await assert.rejects(ui.store.purchase('10075'),/待确认/);
  ui.expire();g.tick(86400000);
  for(let i=0;i<2;i++){
    await assert.rejects(ui.store.retry(),e=>e.pending===true);
    assert.equal(ui.profile.coins,3000);
  }
  const data=await ui.store.retry();assert.equal(data.replayed,true);
  assert.equal(ui.store.state.pending,null);assert.equal(ui.profile.coins,1200);
  assert.equal(ui.profile.inventory.caps[0][0],'10196');assert.equal(g.paid(),1);
  assert.equal(ui.orders.length,4);for(const r of ui.orders)assert.deepEqual(r,q);
});
