import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG} from '../server/catalog.mjs';
import {createMallFixture,settle} from './helpers/mall-dom-fixture.mjs';

const itemId='40034';
const item=CATALOG.find(row=>row.id===itemId);

// Only the new test controls the existing fixture's modal responses. The shared
// DOM and purchase transport remain unchanged and never contact a real account.
function controlConfirmation(e){
  const pending=[];
  e.context.swal=(...args)=>{
    e.dialogs.push(args);
    if(args[0]&&typeof args[0]==='object'&&args[0].buttons){
      return new Promise(resolve=>pending.push({options:args[0],resolve}));
    }
    return Promise.resolve(true);
  };
  return pending;
}
const successes=e=>e.dialogs.filter(args=>args[0]?.className==='mall-purchase-success');
function successCopy(e){
  const options=successes(e).at(-1)?.[0];
  assert.ok(options?.content,'success must provide a real DOM content node');
  assert.equal(options.button.text,'知道了');
  assert.equal(options.button.className,'mall-purchase-success-confirm');
  const node=options.content;
  const copy=node.className.split(/\s+/).includes('mall-purchase-success-copy')?node:node.querySelector('.mall-purchase-success-copy');
  assert.ok(copy,'success must expose the item receipt as readable text');
  return copy;
}
function acknowledge(e,name=item.name,withItem=true){
  const profile={...e.profile,coins:e.profile.coins-item.price,inventory:{...e.profile.inventory,transports:[[itemId,name,0,'Infinity']]}};
  const data={profile};
  if(withItem)data.item={...item,name};
  e.purchases[0].resolve(data);
  return profile;
}
async function start(e,pending){
  e.openTransportSource();
  e.card(itemId).querySelector('input').click();
  assert.equal(e.purchases.length,0,'confirmation alone must not purchase');
  pending.at(-1).resolve(true);
  await settle();
  assert.equal(e.purchases.length,1);
  assert.equal(e.purchases[0].itemId,itemId);
}

test('mall purchase confirmation and pending request cannot show success before the actual acknowledgement',async()=>{
  const e=await createMallFixture(),pending=controlConfirmation(e),coins=e.profile.coins;
  e.openTransportSource();e.card(itemId).querySelector('input').click();
  assert.equal(pending.length,1);const {options}=pending[0];assert.equal(options.title,'购买');
  assert.equal(options.className,'mall-purchase-confirm');
  assert.equal(options.content.querySelector('.mall-order-name').textContent,item.name);
  assert.equal(options.content.querySelector('.mall-order-total').textContent,'价格　100 盒币');
  assert.equal(options.content.querySelector('img').src,'assets/wear/teacup.png');
  assert.match(options.content.textContent,/确定要购买该物品吗？/);
  assert.deepEqual(Array.from(options.buttons),['取消','购买']);
  assert.equal(e.purchases.length,0);assert.equal(successes(e).length,0);
  pending[0].resolve(true);await settle();
  assert.equal(e.purchases.length,1);assert.equal(e.purchases[0].itemId,itemId);
  assert.equal(successes(e).length,0);assert.equal(e.context.coin,coins);
  assert.equal(e.context.bpTransList.length,0);assert.ok(e.all('.mallItem input').every(node=>node.disabled));
  const actualName='实际回执的茶杯名称',profile=acknowledge(e,actualName);await settle();
  assert.equal(successes(e).length,1);assert.equal(successCopy(e).textContent,'“'+actualName+'”已经放入“交通工具”');
  assert.equal(e.context.coin,profile.coins);assert.equal(e.context.bpTransList[0][0],itemId);
  const owned=e.card(itemId).querySelector('input');
  assert.equal(owned.disabled,true);assert.equal(owned.value,'已拥有');
  owned.fire('click');await settle();assert.equal(e.purchases.length,1);
});

test('mall purchase success falls back to the selected product name when its acknowledgement has no item name',async()=>{
  const e=await createMallFixture(),pending=controlConfirmation(e);await start(e,pending);
  acknowledge(e,item.name,false);await settle();
  assert.equal(successes(e).length,1);assert.equal(successCopy(e).textContent,'“'+item.name+'”已经放入“交通工具”');
  assert.equal(e.purchases.length,1);assert.equal(e.context.bpTransList[0][0],itemId);
});

test('mall purchase receipt treats an HTML-looking authoritative item name as text',async()=>{
  const e=await createMallFixture(),pending=controlConfirmation(e);await start(e,pending);
  const name='<img src=x onerror="alert(1)"> & <script>unsafe()</script>';
  acknowledge(e,name);await settle();const copy=successCopy(e);
  assert.equal(copy.textContent,'“'+name+'”已经放入“交通工具”');
  assert.equal(copy.querySelector('img'),null);assert.equal(copy.querySelector('script'),null);
  assert.equal(copy.children.length,0);assert.equal(successes(e).length,1);
});

test('a rejected mall purchase keeps the original system message and cannot show a success receipt',async()=>{
  const e=await createMallFixture(),pending=controlConfirmation(e),before=JSON.stringify(e.profile);await start(e,pending);
  e.purchases[0].reject(Error('服务器拒绝购买'));await settle();
  assert.equal(successes(e).length,0);assert.equal(e.dialogs.at(-1)[0],'系统提示');
  assert.equal(e.dialogs.at(-1)[1],'购买未完成');assert.equal(JSON.stringify(e.profile),before);
  assert.equal(e.context.bpTransList.length,0);assert.equal(e.card(itemId).querySelector('input').disabled,false);
  e.card(itemId).querySelector('input').click();pending.at(-1).resolve(false);await settle();
  assert.equal(e.purchases.length,1);assert.equal(successes(e).length,0);
});

test('cancelled and repeated mall confirmations preserve a single purchase and one success acknowledgement',async()=>{
  const e=await createMallFixture(),pending=controlConfirmation(e),coins=e.profile.coins;e.openTransportSource();
  const control=e.card(itemId).querySelector('input');control.click();pending[0].resolve(false);await settle();
  assert.equal(e.purchases.length,0);assert.equal(successes(e).length,0);assert.equal(e.profile.coins,coins);
  control.click();control.click();assert.equal(pending.length,2,'repeated click cannot open a second confirmation');
  pending[1].resolve(true);await settle();
  assert.equal(e.purchases.length,1);assert.equal(e.purchases[0].itemId,itemId);assert.equal(successes(e).length,0);
  control.fire('click');control.click();assert.equal(pending.length,2);assert.equal(e.purchases.length,1);
  acknowledge(e);await settle();assert.equal(e.purchases.length,1);assert.equal(successes(e).length,1);
  assert.equal(successCopy(e).textContent,'“'+item.name+'”已经放入“交通工具”');
});
