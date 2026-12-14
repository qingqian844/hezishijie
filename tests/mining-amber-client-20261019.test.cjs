'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {setup}=require('./helpers/mining-bank-client-harness.cjs');
test('the source 13 icon, 2000 price and real quantity occupy the existing side well without changing the prior twelve slots',async t=>{
 const {miningCatalog}=await import('../server/mining-catalog.mjs'),x=setup(t,miningCatalog(),{stock:{'old-honey-amber':2,'12038':1}});await x.open();
 const staged=x.get('.mining-bank-staged'),owned=x.get('.mining-bank-owned');assert.equal(staged.children.length,13);assert.equal(owned.children.length,13);assert.deepEqual(staged.children.slice(0,12).map(row=>row.dataset.itemId),['12038','12039','12037','12036','12034','12033','12032','12031','12030','12029','12028','12027']);
 assert.equal(staged.children[12].style.position,'absolute');assert.equal(staged.children[12].style.left,'-84.68px');const cell=owned.children[12];assert.equal(cell.style.position,'absolute');assert.equal(cell.querySelector('img').src,'/legacy/canvas/dig_mine/assets/item/13.png');assert.equal(cell.querySelector('.mining-stone-price').textContent,'2000 盒币');
 x.choose('old-honey-amber',2);assert.equal(x.get('.mining-bank-total').textContent,'4000');assert.equal(staged.children[12].dataset.itemId,'old-honey-amber');assert.ok(x.label('移回老蜜琥珀'));assert.equal(x.current.coins,3000);x.label('出售所选矿石').click();const post=x.pending('/api/mining/recycle');assert.deepEqual(post.body.items,[{itemId:'old-honey-amber',quantity:2}]);assert.ok(post.body.requestId);
 const receipt={items:post.body.items,coins:4000,receiptId:'isolated-amber-receipt'};post.resolve(x.response({},x.profile({},{revision:1,coins:7000}),{sale:receipt}));await x.flush();assert.equal(x.current.coins,7000);assert.equal(x.get('.mining-bank-total').textContent,'4000');assert.ok(x.label('选择老蜜琥珀，剩余0颗'));
 const ack=x.get('.swal-modal');assert.match(ack.textContent,/4000盒币/);
 ack.querySelector('.swal-button--confirm').click();await x.flush();
 assert.equal(x.api.visible,false);await x.open({});
 assert.equal(x.get('.mining-bank-total').textContent,'0');assert.ok(x.label('选择老蜜琥珀，剩余0颗'));
});
test('uncertain amber recycling reuses the frozen quantity and nonce when a later server read reports zero',async t=>{
 const {miningCatalog}=await import('../server/mining-catalog.mjs'),x=setup(t,miningCatalog(),{stock:{'old-honey-amber':1}});await x.open();x.choose('old-honey-amber',1);x.label('出售所选矿石').click();const first=x.pending('/api/mining/recycle'),body=structuredClone(first.body);first.reject(Error('isolated lost reply'));await x.flush();x.context.BoxAPI.adopt(x.profile({},{revision:1,coins:5000}));await x.flush();x.pending('/api/mining').resolve(x.response({},x.current));await x.flush();x.label('出售所选矿石').click();assert.deepEqual(x.pending('/api/mining/recycle').body,body);
});
