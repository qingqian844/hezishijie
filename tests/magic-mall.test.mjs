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
  assert.deepEqual(ids(),MAGIC_ITEMS.map(row=>row.id));
  for(const row of MAGIC_ITEMS){
    const card=e.card(row.id);
    assert.equal(card.querySelector('img').src,'/legacy/'+row.icon);
    assert.equal(card.querySelector('input').disabled,false);
    assert.equal(card.querySelector('.mall-current-price').textContent,String(row.price));
    assert.equal(card.querySelector('.mall-source-description').textContent,row.description);
  }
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
  assert.equal(config.content.querySelector('.mall-order-total').textContent,'共 60 盒币');
  assert.equal(stepper.querySelector('output').textContent,'3 件');
  assert.equal(bodies.length,0);resolve(false);await settle();assert.equal(bodies.length,0);
  buy().click();const next=pending[1].config.content.querySelector('.mall-magic-quantity');
  next.querySelectorAll('button')[1].click();
  pending[1].resolve(true);await settle();
  assert.equal(bodies.length,1);
  assert.deepEqual({...bodies[0],requestId:'checked'},{itemId:'waterball',currency:'coins',price:20,quantity:2,requestId:'checked'});
  assert.equal(e.profile.coins,199960);assert.equal(e.profile.inventory.items[0][3],2);
  assert.equal(buy().disabled,false);assert.equal(buy().value,'购买');
  assert.match(e.dialogs.at(-1).content.textContent,/水球 × 2/);
  buy().click();pending[2].resolve(true);await settle();assert.equal(bodies.length,2);
  assert.notEqual(bodies[0].requestId,bodies[1].requestId);assert.equal(e.profile.coins,199940);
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
