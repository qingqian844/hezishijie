'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {setup}=require('./helpers/mining-bank-client-harness.cjs');
const copy=value=>JSON.parse(JSON.stringify(value));
async function fixture(t,stock){const {miningCatalog}=await import('../server/mining-catalog.mjs');const x=setup(t,miningCatalog(),{stock});return x;}
const sale=(items,coins=items.reduce((sum,row)=>sum+row.quantity*2,0))=>({items,coins,receiptId:'isolated-vm-sale-receipt'});
function remaining(x,name,count){assert.ok(x.label('选择'+name+'，剩余'+count+'颗'));}
async function knowSale(x,coins,count){
  await new Promise(resolve=>setTimeout(resolve,0));const modal=x.get('.swal-modal');assert.ok(modal);assert.equal(modal.querySelector('.swal-title')?.textContent||'','');assert.equal(modal.querySelector('.swal-text').textContent,'成功出售矿石，恭喜你获得'+coins+'盒币。');assert.equal(x.get('.mining-bank-total').textContent,String(coins));
  assert.equal(x.get('.mining-bank-staged').querySelector('.mining-stone-count').textContent,String(count));assert.equal(x.label('出售所选矿石').disabled,true);assert.equal(x.label('重选矿石').disabled,true);
  const buttons=modal.querySelectorAll('button');assert.equal(buttons.length,1);assert.equal(buttons[0].textContent,'知道了');buttons[0].click();await x.flush();assert.equal(x.api.visible,false);assert.equal(x.get('#miningLayer'),null);assert.equal(x.context.BoxScenes.current,'bank');
}

test('actual BoxAPI rejects old profiles and a late POST cannot overwrite newer WS bank stock; deferred GET adopts current quantities',async t=>{
  const x=await fixture(t,{'12038':5});await x.open();x.choose('12038',4);x.label('出售所选矿石').click();const post=x.pending('/api/mining/recycle'),old=x.profile({'12038':1},{revision:1,coins:3008}),latest=x.profile({'12038':2},{revision:2,coins:3008});
  x.context.BoxAPI.adopt(latest);assert.equal(x.pending('/api/mining'),undefined);assert.equal(x.context.BoxAPI.adopt(old).revision,2);post.resolve(x.response({'12038':1},old,{sale:sale(post.body.items)}));await x.flush();
  assert.equal(x.current.revision,2);assert.equal(x.current.inventory.gems.length,2);assert.equal(x.current.coins,3008);assert.ok(x.pending('/api/mining'));assert.equal(x.get('.mining-bank-sell').dataset.pending,'false');
  x.pending('/api/mining').resolve(x.response({'12038':2},latest));await x.flush();await knowSale(x,8,4);await x.open({'12038':2});remaining(x,'花生石',2);assert.equal(x.label('选择花生石，剩余1颗'),undefined);assert.equal(x.get('.mining-bank-total').textContent,'0');
  assert.ok(x.requests.every(request=>request.options.credentials==='same-origin'));assert.ok(x.requests.every(request=>request.url.startsWith('/api/')));
});

test('inventory change while busy schedules one current read even when the write profile already equals the latest WS revision',async t=>{
  const x=await fixture(t,{'12038':3});await x.open();x.choose('12038',2);x.label('出售所选矿石').click();const post=x.pending('/api/mining/recycle'),latest=x.profile({'12038':1},{revision:1,coins:3004});x.context.BoxAPI.adopt(latest);assert.equal(x.pending('/api/mining'),undefined);
  post.resolve(x.response({'12038':1},latest,{sale:sale(post.body.items)}));await x.flush();assert.ok(x.pending('/api/mining'));x.pending('/api/mining').resolve(x.response({'12038':1},latest));await x.flush();assert.equal(x.requests.filter(request=>request.url==='/api/mining').length,2);await knowSale(x,4,2);await x.open({'12038':1});remaining(x,'花生石',1);assert.equal(x.requests.filter(request=>request.url==='/api/mining').length,3);
});

for(const left of [1,0])test('a committed sale with lost response retains its exact nonce/items through inventory clamp to '+left+' and repeated confirmation',async t=>{
  const x=await fixture(t,{'12038':5});await x.open();x.choose('12038',5-left);x.label('出售所选矿石').click();const first=x.pending('/api/mining/recycle'),submitted=copy(first.body);first.reject(Error('isolated lost response after commit'));await x.flush();
  const latest=x.profile({'12038':left},{revision:1,coins:3000+submitted.items[0].quantity*2});x.context.BoxAPI.adopt(latest);await x.flush();x.pending('/api/mining').resolve(x.response({'12038':left},latest));await x.flush();
  assert.equal(x.get('.mining-bank-sell').disabled,false);assert.equal(x.get('.mining-bank-sell').dataset.pending,'true');assert.equal(x.get('.mining-bank-total').dataset.empty,'false');
  x.label('出售所选矿石').click();const second=x.pending('/api/mining/recycle');assert.deepEqual(second.body,submitted);second.reject(Error('isolated second lost response'));await x.flush();x.label('出售所选矿石').click();const third=x.pending('/api/mining/recycle');assert.deepEqual(third.body,submitted);
  third.resolve(x.response({'12038':left},latest,{replayed:true,sale:sale(submitted.items)}));await x.flush();assert.equal(x.get('.mining-bank-sell').disabled,true);assert.equal(x.get('.mining-bank-sell').dataset.pending,'false');await knowSale(x,(5-left)*2,5-left);await x.open({'12038':left});assert.equal(x.get('.mining-bank-total').textContent,'0');assert.equal(x.get('.mining-bank-total').dataset.empty,'true');remaining(x,'花生石',left);
});

test('explicit reselection discards the pending draft identity and submits a fresh nonce for the actual new quantity',async t=>{
  const x=await fixture(t,{'12038':5});await x.open();x.choose('12038',4);x.label('出售所选矿石').click();const first=x.pending('/api/mining/recycle');first.reject(Error('isolated uncertain result'));await x.flush();
  const latest=x.profile({'12038':1},{revision:1,coins:3008});x.context.BoxAPI.adopt(latest);await x.flush();x.pending('/api/mining').resolve(x.response({'12038':1},latest));await x.flush();x.label('重选矿石').click();assert.equal(x.get('.mining-bank-sell').disabled,true);x.choose('12038',1);x.label('出售所选矿石').click();const second=x.pending('/api/mining/recycle');assert.notEqual(second.body.requestId,first.body.requestId);assert.deepEqual(second.body.items,[{itemId:'12038',quantity:1}]);second.resolve(x.response({},x.profile({},{revision:2,coins:3010}),{sale:sale(second.body.items)}));await x.flush();await knowSale(x,2,1);
});

test('selected emerald, white diamond, black diamond and spinel occupy their fixed ORDER slots regardless of selection order',async t=>{
  const stock={'12031':2,'12028':2,'12029':2,'12033':2},x=await fixture(t,stock);await x.open();assert.equal(x.get('.mining-bank-total').dataset.empty,'true');assert.equal(x.get('.mining-bank-preview-name').dataset.empty,'true');assert.equal(x.get('.mining-bank-preview-name').textContent,'选择矿石');for(const id of ['12028','12031','12029','12033'])x.choose(id,1);assert.equal(x.get('.mining-bank-preview-name').dataset.empty,'false');
  const slots=x.get('.mining-bank-staged').children;assert.equal(slots.length,13);assert.equal(slots[12].dataset.itemId,'old-honey-amber');assert.equal(slots[12].style.position,'absolute');const expected=new Map([[5,'12033'],[7,'12031'],[9,'12029'],[10,'12028']]);
  for(let index=0;index<12;index++){const slot=slots[index],id=expected.get(index);if(id){assert.equal(slot.dataset.itemId,id);assert.equal(slot.querySelector('.mining-stone-count').textContent,'1');assert.ok(slot.querySelector('img').src.endsWith('/'+({'12033':'6','12031':'5','12029':'11','12028':'3'}[id])+'.png'));}else{assert.equal(slot.disabled,true);assert.equal(slot.querySelector('img'),null);assert.equal(slot.getAttribute('aria-label'),'空回收槽 '+(index+1));}}
  assert.equal(x.get('.mining-bank-total').textContent,'550');assert.equal(x.get('.mining-bank-total').dataset.empty,'false');assert.equal(x.current.coins,3000);
});

test('a late older response after closing and reopening cannot replace the new bank view or clear its new selection',async t=>{
  const x=await fixture(t,{'12038':4});await x.open();x.choose('12038',1);x.label('出售所选矿石').click();const old=x.pending('/api/mining/recycle');x.emit('pagehide');assert.equal(x.api.visible,false);
  const latest=x.profile({'12038':2},{revision:2,coins:3004});await x.open({'12038':2},latest);x.choose('12038',1);const before=x.get('.mining-bank-total').textContent;
  old.resolve(x.response({'12038':3},x.profile({'12038':3},{revision:9,coins:9999}),{sale:sale(old.body.items),message:'old operation acknowledged'}));await x.flush();assert.equal(x.current.revision,2);assert.equal(x.current.coins,3004);assert.equal(x.get('.mining-bank-total').textContent,before);remaining(x,'花生石',1);assert.equal(x.get('.mining-notice'),null);
});

for(const transition of ['server','scene'])test('same-account '+transition+' transition rejects both late reads and writes from the former scope',async t=>{
  const x=await fixture(t,{'12038':2});await x.open();x.choose('12038',1);x.label('出售所选矿石').click();const old=x.pending('/api/mining/recycle'),oldProfile=copy(x.current);x.moveScope(transition==='server'?2:1,transition==='scene'?'coffee2':'bank',{'12038':2},2);assert.equal(x.api.visible,false);
  if(transition==='scene')x.moveScope(1,'bank',{'12038':2},3);await x.open({'12038':2});const latest=copy(x.current);old.resolve(x.response({'12038':1},{...oldProfile,revision:100,coins:9999},{sale:sale(old.body.items)}));await x.flush();assert.deepEqual(copy(x.current),latest);remaining(x,'花生石',2);assert.equal(x.get('.mining-notice'),null);
  const readPromise=x.api.refresh();await x.flush();const read=x.pending('/api/mining');x.moveScope(transition==='server'?3:1,transition==='scene'?'coffee2':'bank',{'12038':2},latest.revision+1);read.resolve(x.response({},oldProfile));await readPromise;await x.flush();assert.equal(x.api.visible,false);assert.equal(x.current.server,transition==='server'?3:1);
});

test('scene generation from BoxScenes rejects a late write before the profile scene notification arrives',async t=>{
  const x=await fixture(t,{'12038':2});await x.open();x.choose('12038');x.label('出售所选矿石').click();const post=x.pending('/api/mining/recycle');x.context.BoxScenes.current='coffee2';x.emit('box:scenechanged',{id:'coffee2'});post.resolve(x.response({'12038':1},x.profile({'12038':1},{revision:1,coins:3002}),{sale:sale(post.body.items)}));await x.flush();assert.equal(x.current.coins,3000);assert.equal(x.current.revision,0);assert.equal(x.api.visible,false);
});

for(const transition of ['logout','account'])test(transition+' invalidates pending reply adoption and a later bank window is independently usable',async t=>{
  const x=await fixture(t,{'12038':2});await x.open();x.choose('12038');x.label('出售所选矿石').click();const old=x.pending('/api/mining/recycle'),previous=copy(x.current);if(transition==='logout')x.emit('box:logout');else x.context.BoxAPI.adopt(x.profile({'12038':3},{account:'9511002',revision:0}));
  await x.open({'12038':3},x.profile({'12038':3},{revision:2}));const latest=copy(x.current);x.choose('12038');x.label('出售所选矿石').click();const current=x.requests.find(request=>request.url==='/api/mining/recycle'&&!request.done&&request!==old);assert.ok(current);
  old.resolve(x.response({'12038':1},{...previous,revision:100,coins:9999},{sale:sale(old.body.items)}));await x.flush();assert.deepEqual(copy(x.current),latest);assert.equal(x.get('.mining-bank-sell').disabled,true);current.resolve(x.response({'12038':2},x.profile({'12038':2},{revision:3,coins:3002}),{sale:sale(current.body.items)}));await x.flush();await knowSale(x,2,1);await x.open({'12038':2});remaining(x,'花生石',2);assert.equal(x.get('.mining-bank-sell').disabled,true);
});

for(const mismatch of ['owner','server','scene'])test('a foreign response '+mismatch+' is never shown as a successful bank sale',async t=>{
  const x=await fixture(t,{'12038':2});await x.open();x.choose('12038');x.label('出售所选矿石').click();const post=x.pending('/api/mining/recycle'),profile=x.profile({},{revision:1,coins:9999,...(mismatch==='server'?{server:2}:mismatch==='scene'?{scene:'coffee2'}:{})});post.resolve(x.response({},profile,{...(mismatch==='owner'?{mining:x.state({},null,'9511002')}:{ }),sale:sale(post.body.items),message:'forged success'}));await x.flush();assert.equal(x.current.coins,3000);assert.equal(x.get('.mining-bank-sell').dataset.pending,'true');assert.match(x.get('.mining-notice').textContent,/还未确认/);assert.doesNotMatch(x.get('.mining-notice').textContent,/forged success/);
});


test('bank selection is a draft: owned total stays visible when fully selected while add-choice stays disabled',async t=>{
  const x=await fixture(t,{'12038':2});await x.open();x.choose('12038',2);
  const owned=()=>x.get('.mining-bank-owned').children[0].querySelector('button');
  const staged=()=>x.get('.mining-bank-staged').children[0];
  assert.equal(owned().querySelector('.mining-stone-count').textContent,'2');
  assert.equal(owned().dataset.owned,'true');assert.equal(owned().disabled,true);
  assert.equal(owned().getAttribute('aria-label'),'选择花生石，剩余0颗');
  assert.equal(staged().querySelector('.mining-stone-count').textContent,'2');
  const requestCount=x.requests.length;owned().click();assert.equal(x.get('.mining-quantity-number'),null);assert.equal(x.requests.length,requestCount);
  staged().click();const input=x.get('.mining-quantity-number');input.value='1';input.emit('input');x.label('确定矿石数量').click();
  assert.equal(owned().querySelector('.mining-stone-count').textContent,'2');assert.equal(owned().disabled,false);remaining(x,'花生石',1);
  assert.equal(staged().querySelector('.mining-stone-count').textContent,'1');x.choose('12038',100);
  assert.equal(staged().querySelector('.mining-stone-count').textContent,'2');assert.equal(owned().disabled,true);
  assert.equal(owned().querySelector('.mining-stone-count').textContent,'2');
  x.label('重选矿石').click();assert.equal(owned().disabled,false);remaining(x,'花生石',2);
  assert.equal(x.current.inventory.gems.length,2);assert.equal(x.current.coins,3000);assert.equal(x.requests.filter(r=>r.options.method==='POST').length,0);
});

for(const left of [1,0])test('bank owned total changes only with acknowledged real inventory; busy locking does not mark held stock empty, left='+left,async t=>{
  const x=await fixture(t,{'12038':5});await x.open();x.choose('12038',5-left);x.label('出售所选矿石').click();
  const owned=()=>x.get('.mining-bank-owned').children[0].querySelector('button'),post=x.pending('/api/mining/recycle');
  assert.equal(owned().querySelector('.mining-stone-count').textContent,'5');assert.equal(owned().dataset.owned,'true');assert.equal(owned().disabled,true);
  assert.deepEqual(copy(post.body.items),[{itemId:'12038',quantity:5-left}]);
  post.resolve(x.response({'12038':left},x.profile({'12038':left},{revision:1,coins:3000+(5-left)*2}),{sale:sale(post.body.items)}));await x.flush();
  assert.equal(owned().querySelector('.mining-stone-count').textContent,String(left));assert.equal(owned().dataset.owned,String(left>0));assert.equal(owned().disabled,true);
  assert.equal(x.current.inventory.gems.length,left);assert.equal(x.current.coins,3000+(5-left)*2);assert.equal(x.get('.mining-bank-sell').dataset.pending,'false');
  await knowSale(x,(5-left)*2,5-left);await x.open({'12038':left});assert.equal(owned().disabled,left===0);remaining(x,'花生石',left);assert.equal(x.get('.mining-bank-total').textContent,'0');
});

test('a preview keeps the same pointer target, focus changes only the preview and resetting removes selection and preview',async t=>{
  const x=await fixture(t,{'12038':3,'12029':3});await x.open();
  const a=x.label('选择花生石，剩余3颗'),b=x.label('选择黑金刚，剩余3颗');
  a.emit('pointerenter');assert.equal(x.get('.mining-bank-preview-name').textContent,'花生石');
  assert.equal(x.label('选择花生石，剩余3颗'),a);assert.equal(x.get('.mining-bank-preview').dataset.facet,'false');
  b.emit('focus');assert.equal(x.get('.mining-bank-preview-name').textContent,'黑金刚');
  assert.equal(x.get('.mining-bank-preview').dataset.facet,'true');assert.equal(x.label('选择黑金刚，剩余3颗'),b);
  b.click();x.label('确定矿石数量').click();x.choose('12038',1);
  const top=x.label('移回黑金刚');top.emit('pointerenter');
  assert.equal(x.label('移回黑金刚'),top);assert.equal(x.get('.mining-bank-preview-name').textContent,'黑金刚');
  assert.equal(x.get('.mining-bank-total').textContent,'202');
  x.label('重选矿石').click();assert.equal(x.get('.mining-bank-total').textContent,'0');
  assert.equal(x.get('.mining-bank-preview-name').dataset.empty,'true');
  assert.equal(x.get('.mining-bank-preview').children.length,0);assert.equal(x.pending('/api/mining/recycle'),undefined);
});
test('a committed sale leaves the final quantity in the bag, even while its original tray is visible',async t=>{
  const x=await fixture(t,{'12038':5});await x.open();x.choose('12038',2);
  remaining(x,'花生石',3);x.label('出售所选矿石').click();
  const req=x.pending('/api/mining/recycle');
  req.resolve(x.response({'12038':3},x.profile({'12038':3},{revision:1,coins:3004}),{sale:sale(req.body.items,4)}));
  await x.flush();remaining(x,'花生石',3);
  assert.equal(x.get('.mining-bank-owned').children[0].querySelector('.mining-stone-count').textContent,'3');
  await knowSale(x,4,2);
});
