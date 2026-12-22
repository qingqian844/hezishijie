import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMallFixture,settle} from './helpers/mall-dom-fixture.mjs';
import {CATALOG} from '../server/catalog.mjs';
import {MAGIC_ITEMS} from '../server/magic-catalog.mjs';

async function opened(){
  const data=structuredClone({items:CATALOG,magicItems:MAGIC_ITEMS});
  const e=await createMallFixture({catalogReady:Promise.resolve(data)});
  e.context.crypto={randomUUID};
  return e;
}
function response(profile,body){
  const item=MAGIC_ITEMS.find(it=>it.id===body.itemId),coinsSpent=body.price*body.quantity;
  const p=structuredClone(profile);
  p.revision++;p.coins-=coinsSpent;
  p.inventory.items.push([item.name,item.id,3,body.quantity]);
  return {profile:p,item,receipt:{...body,kind:'magicPurchase',id:randomUUID(),coinsSpent}};
}

test('filmed hot nine stays on top at 10:21; magic lives under community, not points or a hat/vehicle page',async()=>{
  const e=await opened(),ids=()=>e.all('.mallItem').map(el=>el.dataset.itemId);
  assert.deepEqual(ids(),['40034','ice','10031','10086','10163','10055','10179','10254','10265']);
  e.get('#tabSq').click();
  const hats=ids(),tab=e.get('#mallCategoryMagic');
  assert.equal(tab.disabled,false);tab.click();assert.equal(e.document.body.dataset.mallCategory,'magic');
  assert.equal(tab.getAttribute('aria-selected'),'true');assert.equal(e.get('#mallCategoryHats').getAttribute('aria-selected'),'false');
  function checkPage(rows){
    assert.deepEqual(ids(),rows.map(row=>row.id));
    for(const row of rows){
      const card=e.card(row.id);
      assert.equal(card.querySelector('img').src,'/legacy/'+row.icon);
      assert.equal(card.querySelector('input').disabled,row.currency==='crystals','没有就绪钱包时只禁用盒晶商品');
      assert.equal(card.querySelector('.mall-current-price').textContent,String(row.price));
      assert.equal(card.querySelector('.mall-source-description').textContent,row.description);
    }
  }
  checkPage(MAGIC_ITEMS.slice(0,9));
  assert.match(e.card('scepter').textContent,/魔法权杖×20/);assert.match(e.card('partyBomb').textContent,/炸弹×10/);
  assert.ok(e.card('libao').querySelector('.mall-source-hot'));assert.ok(e.card('fireball').querySelector('.mall-source-hot'));
  assert.ok(e.card('scepter').querySelector('.mall-source-points'));assert.equal(e.card('waterball').querySelector('.mall-source-points'),null);
  e.get('#p2').click();checkPage(MAGIC_ITEMS.slice(9,18));assert.equal(e.all('.mall-empty-cell').length,0);
  e.get('#p3').click();checkPage(MAGIC_ITEMS.slice(18));assert.equal(e.all('.mall-empty-cell').length,5);
  assert.deepEqual(ids(),['16053','16054','16010','icebomb']);
  e.get('#p1').click();checkPage(MAGIC_ITEMS.slice(0,9));
  e.get('#tabDj').fire('click');
  e.get('#mallCategoryOrdinary').fire('click');
  assert.equal(e.document.body.dataset.mallCategory,'magic');
  e.get('#mallCategoryHats').click();assert.deepEqual(ids(),hats);
  tab.click();e.get('#tabJt').click();assert.ok(!ids().some(id=>MAGIC_ITEMS.some(row=>row.id===id)));
  e.get('#tabSq').click();assert.deepEqual(ids(),hats);
});

test('quantity controls and total are used for a single confirmed purchase; restocking remains available after success',async()=>{
  const e=await opened(),bodies=[],pending=[];
  e.context.BoxAPI.request=async(path,options)=>{
    assert.equal(path,'/api/shop/purchase');bodies.push(options.body);
    return response(e.profile,options.body);
  };
  e.context.swal=config=>{
    if(config?.buttons)return new Promise(resolve=>pending.push({config,resolve}));
    e.dialogs.push(config);return Promise.resolve();
  };
  e.get('#tabSq').click();e.get('#mallCategoryMagic').click();
  const buy=()=>e.card('waterball').querySelector('input');
  buy().click();
  const {config,resolve}=pending[0],stepper=config.content.querySelector('.mall-magic-quantity');
  const [minus,plus]=stepper.querySelectorAll('button');
  assert.equal(minus.disabled,true);plus.click();plus.click();
  assert.equal(config.content.querySelector('.mall-order-total').textContent,'共 120 盒币');
  assert.equal(stepper.querySelector('output').textContent,'3 件');
  assert.equal(bodies.length,0);resolve(false);await settle();assert.equal(bodies.length,0);
  buy().click();const next=pending[1].config.content.querySelector('.mall-magic-quantity');
  next.querySelectorAll('button')[1].click();
  pending[1].resolve(true);await settle();
  assert.equal(bodies.length,1);
  assert.deepEqual({...bodies[0],requestId:'checked'},{itemId:'waterball',currency:'coins',price:40,quantity:2,requestId:'checked'});
  assert.equal(e.profile.coins,199920);assert.equal(e.profile.inventory.items[0][3],2);
  assert.equal(buy().disabled,false);assert.equal(buy().value,'购买');
  assert.match(e.dialogs.at(-1).content.textContent,/水球 × 2/);
  buy().click();pending[2].resolve(true);await settle();assert.equal(bodies.length,2);
  assert.notEqual(bodies[0].requestId,bodies[1].requestId);assert.equal(e.profile.coins,199880);
});

test('wrong receipt is not adopted, retry keeps immutable quote and UUID, a coin order never enters crystal settlement',async()=>{
  const e=await opened(),store=e.context.BoxMallStore,requests=[];
  let response1;
  e.context.BoxAPI.request=async(path,options)=>{
    requests.push(options.body);
    if(!response1){
      response1=response(e.profile,options.body);
      return {...response1,receipt:{...response1.receipt,quantity:5}};
    }
    return response1;
  };
  await assert.rejects(store.purchase('spotlight',false,100),/99/);
  await assert.rejects(store.purchase('spotlight',false,2),error=>error.pending===true);
  assert.equal(e.profile.coins,200000);assert.equal(store.state.pending.itemId,'spotlight');
  await assert.rejects(store.purchase('libao'),/重试/);
  await store.retry();await settle();
  assert.equal(store.state.pending,null);assert.equal(e.profile.coins,199960);
  assert.equal(requests.length,2);assert.deepEqual(requests[1],requests[0]);
  assert.equal(requests[0].quantity,2);assert.equal(e.profile.inventory.items.length,1);
});

function attachWallet(e){
  const w={status:'ready',state:{canTrade:true,pending:false},capture:()=>({}),
    snapshot:{balance:200,revision:1,rules:{coinsPerCrystal:1000,initialBalance:0,towerSkipCost:2,singlePlayerOnly:true}},
    setOperationPending(id,scope,value){w.state.pending=value;return true;},
    accept(data){w.snapshot=data.boxCrystals;return true;}};
  e.context.BoxCrystals=w;
  return w;
}
function pack(e,w,body){
  const item=MAGIC_ITEMS.find(row=>row.id===body.itemId);
  const p=structuredClone(e.profile);p.revision++;p.inventory.items.push([item.name,item.id,3,item.packSize]);
  const balance=w.snapshot.balance-body.price,revision=w.snapshot.revision+1;
  return {item,profile:p,boxCrystals:{...w.snapshot,balance,revision},receipt:{id:randomUUID(),kind:'shopPurchase',currency:'crystals',
    requestId:body.requestId,itemId:item.id,quantity:1,units:item.packSize,balanceBefore:w.snapshot.balance,balanceAfter:balance,
    crystalsSpent:item.price,walletRevision:revision,createdAt:1234567}};
}
test('盒晶商品按包确认：选中、取消、付款、成功数量、余额不足的兑换入口',async()=>{
  const e=await opened(),w=attachWallet(e),operations=[],questions=[],success=[];
  e.context.BoxAPI.request=async(path,opts)=>{assert.equal(path,'/api/shop/purchase');operations.push(opts.body);return pack(e,w,opts.body);};
  e.context.swal=config=>{
    if(config.buttons)return new Promise(resolve=>questions.push({config,resolve}));
    success.push(config);return Promise.resolve();
  };
  e.get('#tabSq').click();e.get('#mallCategoryMagic').click();
  const buy=id=>e.card(id).querySelector('input').click();
  buy('scepter');const sheet=questions[0].config.content;
  assert.equal(sheet.querySelector('.mall-order-name').textContent,'魔法权杖×20');
  assert.match(sheet.querySelector('.mall-order-total').textContent,/79 盒晶/);
  assert.equal(sheet.querySelector('.mall-magic-quantity'),null);
  questions[0].resolve(false);await settle();assert.equal(operations.length,0);
  buy('scepter');questions[1].resolve(true);await settle();
  assert.deepEqual({...operations[0],requestId:'checked'},{itemId:'scepter',quantity:1,price:79,currency:'crystals',requestId:'checked'});
  assert.equal(w.snapshot.balance,121);assert.equal(e.profile.coins,200000);assert.equal(w.state.pending,false);
  assert.deepEqual([...e.profile.inventory.items[0]],['魔法权杖','scepter',3,20]);
  assert.match(success[0].content.textContent,/魔法权杖 × 20/);
  assert.equal(e.card('scepter').querySelector('input').disabled,false);
  buy('partyBomb');questions[2].resolve(true);await settle();assert.equal(w.snapshot.balance,42);
  assert.match(success[1].content.textContent,/炸弹 × 10/);
  buy('partyBomb');assert.equal(questions[3].config.title,'盒晶不足');questions[3].resolve(false);await settle();assert.equal(operations.length,2);
});
test('盒晶包回执发放件数不匹配不采纳，重试沿用原订单，即使已经消耗也不强行补发',async()=>{
  const e=await opened(),w=attachWallet(e),s=e.context.BoxMallStore,ops=[];let data;
  e.context.BoxAPI.request=async(path,{body})=>{
    ops.push(body);
    if(!data){data=pack(e,w,body);return {...data,receipt:{...data.receipt,units:1}};}
    data.profile.inventory.items=[];data.profile.revision++;return {...data,replayed:true};
  };
  await assert.rejects(s.purchase('partyBomb',false,2));assert.equal(ops.length,0);
  await assert.rejects(s.purchase('partyBomb'),err=>err.pending===true);
  assert.equal(w.snapshot.balance,200);assert.equal(e.profile.inventory.items.length,0);assert.equal(s.state.pending.itemId,'partyBomb');
  await s.retry();assert.deepEqual(ops[0],ops[1]);assert.equal(w.snapshot.balance,121);assert.equal(w.state.pending,false);
  assert.equal(e.profile.inventory.items.length,0);assert.equal(s.state.pending,null);
});

test('买火球后让当前巨蚊兽战斗栏重读弹药，普通魔法不触发额外刷新',async()=>{
  const e=await opened(),store=e.context.BoxMallStore,events=[];
  e.context.CustomEvent=class{constructor(type){this.type=type;}};
  e.context.dispatchEvent=event=>{if(event.type==='box:world-battle-updated')events.push(e.profile.coins);};
  e.context.BoxAPI.request=async(path,options)=>response(e.profile,options.body);
  await store.purchase('fireball',false,3);await settle();
  assert.deepEqual(events,[199985]);assert.equal(e.profile.inventory.items[0][3],3);
  await store.purchase('princessWand');await settle();assert.equal(events.length,1);
});

test('通讯员补货直接预览照相机；按目录实际位置翻页，不自动买，不覆盖玩家先选的分类',async()=>{
  const data=structuredClone({items:CATALOG,magicItems:MAGIC_ITEMS});
  const open=items=>createMallFixture({hash:'#camera',catalogReady:Promise.resolve(items)});
  for(const list of [data.magicItems,Array.from(data.magicItems).reverse()]){
    const e=await open({...data,magicItems:list});
    assert.equal(e.document.body.dataset.mallCategory,'magic');assert.equal(e.card('16010').dataset.spotlight,'true');
    assert.equal(e.get('#pvName').textContent,'照相机');
    assert.equal(e.purchases.length,0);assert.equal(e.dialogs.length,0);
  }
  const other=await open({...data,magicItems:[]});assert.equal(other.document.body.dataset.mallCategory,'rec');
  let done;const slow=await createMallFixture({hash:'#camera',catalogReady:new Promise(r=>done=r)});
  slow.get('#tabJt').click();done(data);await settle();
  assert.equal(slow.document.body.dataset.mallCategory,'jt');assert.equal(slow.purchases.length,0);
});
