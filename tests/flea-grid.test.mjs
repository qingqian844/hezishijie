import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,settle} from './helpers/flea-market-http-fixture.mjs';

const base='/api/flea/grid?shop=',room=base+'room',gear=base+'gear',props=base+'props';
async function market(t,quantity=1){
 const f=await fixture(t),wa=await f.ready(f.a,'shichang50'),wb=await f.ready(f.b,'shichang');
 await f.furniture(f.a,quantity);
 const stall=await f.rent(f.a,20,50);
 return {...f,wa,wb,stall};
}
async function picker(f,actor=f.b,socket=f.wb){
 const client=await f.client(actor),{e}=client;
 await e.hall.sceneChanged('shichang');await client.drain();
 let target=null;
 e.context.BoxScenes.load=(scene,settings)=>{target={scene,settings};return true;};
 async function arrive(){
  assert.ok(target);const {scene,settings}=target;target=null;
  assert.equal(settings.beforeCommit(),true);
  await socket.join(scene);await e.scene(scene);await e.hall.sceneChanged(scene);
  settings.onReady();await client.drain();
 }
 e.get('#fleaFind').click();await client.drain();
 return {...client,arrive,get target(){return target;}};
}
test('格子铺只在分区图查同服的上架数据，不产生开摊凭据或旧任务进度',async t=>{
 const f=await market(t,3);await f.hat(f.a);
 const listing=await f.list(f.a,f.stall,2,12),cap=await f.list(f.a,f.stall,1,9,'caps','10022');
 const before=f.snapshot();
 assert.equal((await f.api(null,gear)).status,401);
 assert.equal((await f.api(f.a,room)).status,409);
 assert.equal((await f.api(f.b,gear,{method:'POST',body:{}})).status,405);
 for(const query of ['','__proto__','gear&shop=gear','room&page=0','gear&page=2501','room&server=2','room&account=abc',
    'gear&category=items','gear&category=__proto__','props&sort=desc','props&q=%00','props&q='+'x'.repeat(25)]){
  assert.equal((await f.api(f.b,base+query)).status,400,query);
 }
 const product=await f.ok(f.b,gear+'&category=caps');
 assert.equal(product.total,1);assert.equal(product.rows[0].listingId,cap.listingId);
 for(const key of ['data','escrow','owner','seller','account','sign','version','openReceiptId','inventory'])
  assert.ok(!(key in product.rows[0]));
 assert.equal((await f.ok(f.b,props)).total,0);
 assert.equal((await f.ok(f.b,gear+'&category=transports')).total,0);
 const page=await f.ok(f.b,room+'&q=14001');
 assert.equal(page.account,f.b.account);assert.equal(page.rows[0].zone,50);assert.equal(page.rows[0].slot,20);
 assert.equal(page.rows[0].remainingQuantity,2);assert.equal(page.rows[0].unitPrice,12);
 assert.equal(page.rows[0].listingId,listing.listingId);
 assert.equal((await f.ok(f.b,room+'&q='+encodeURIComponent(listing.name))).total,1);
 for(const q of ['%','_',"' OR 1=1",'无此物品'])assert.equal((await f.ok(f.b,room+'&q='+encodeURIComponent(q))).total,0);
 assert.deepEqual(f.snapshot(),before);
 await f.wb.join('shichang',2);assert.equal((await f.ok(f.b,gear)).total,0);
 await f.wb.join('shichang',1);
 await f.command(f.a,'removeListing',{stallId:f.stall.stallId,listingId:cap.listingId},50);
 assert.equal((await f.ok(f.b,gear)).total,0);
});
test('商品按单价分页，查找后到 50 厅 20 号摊自动选中第 2 页家具，仍需本人确认购买',async t=>{
 const f=await market(t,9);
 const listings=[];
 for(let i=0;i<9;i++)listings.push(await f.list(f.a,f.stall,1,10+i));
 const page=await f.ok(f.b,room+'&page=2');
 assert.equal(page.pages,2);assert.equal(page.rows.length,1);assert.equal(page.rows[0].listingId,listings[8].listingId);
 assert.equal((await f.ok(f.b,room+'&sort=new')).rows[0].listingId,listings[8].listingId);
 const c=await picker(f),{e}=c;
 assert.ok(e.get('.flea-grid-panel'));assert.equal(e.all('.flea-grid-offer').length,0);
 e.button('家具').click();await c.drain();assert.equal(e.all('.flea-grid-offer').length,8);
 e.input('.flea-grid-search','没有');e.button('查找').click();await c.drain();assert.ok(e.get('.flea-grid-empty'));
 e.button('清空').click();await c.drain();e.button('下一页').click();await c.drain();
 const row=e.get('.flea-grid-offer'),before=f.snapshot(),balance=f.profile(f.b).coins;
 assert.match(row.textContent,/18 盒币/);assert.match(row.textContent,/50号厅 · 20号摊/);
 row.click();assert.equal(c.target.scene,'shichang50');assert.deepEqual(f.snapshot(),before);
 await c.arrive();assert.ok(e.get('.flea-market-buyer'));assert.equal(e.api.currentSlot,20);
 assert.equal(e.all('.flea-market-shelf').find(el=>el.dataset.located==='true').dataset.listingId,listings[8].listingId);
 assert.equal(f.counts().flea_sales,0);assert.match(e.get('.flea-market-total').textContent,/18/);
 e.get('.flea-market-buy-submit').click();assert.equal(f.counts().flea_sales,0);
 assert.match(e.get('.flea-market-confirmation').textContent,/共 18 盒币/);
 e.get('.flea-market-confirm').click();await c.drain();
 assert.equal(f.counts().flea_sales,1);assert.equal(f.profile(f.b).coins,balance-18);
 e.get('.flea-grid-back').click();assert.equal(c.target.scene,'shichang');await c.arrive();
 assert.equal(e.all('.flea-grid-offer').length,8);assert.match(e.get('.flea-grid-pages').textContent,/1 \/ 1/);
 row.click();assert.equal(c.target,null);assert.equal(f.counts().flea_sales,1);
});
test('定位过程中撤摊、原位再租后绝不打开替代商品；从失效页可返回保留查询',async t=>{
 const f=await market(t),listing=await f.list(f.a,f.stall);
 const c=await picker(f),{e}=c;e.button('家具').click();await c.drain();
 e.input('.flea-grid-search','14001');e.button('查找').click();await c.drain();e.get('.flea-grid-offer').click();
 await f.command(f.a,'removeListing',{stallId:f.stall.stallId,listingId:listing.listingId},50);
 await f.command(f.a,'release',{stallId:f.stall.stallId},50);
 const replacement=await f.rent(f.a,20,50);await f.list(f.a,replacement,1,999);
 const before=f.counts();await c.arrive();
 assert.match(e.get('.flea-market-loading').textContent,/已变/);assert.equal(e.get('.flea-market-buy-submit'),null);
 assert.deepEqual(f.counts(),before);e.get('.flea-grid-back').click();await c.arrive();
 assert.equal(e.get('.flea-grid-search').value,'14001');assert.match(e.get('.flea-grid-offer').textContent,/999 盒币/);
});
test('本人定位打开管理页而不购买；换号、过时请求和退出不能恢复找货层',async t=>{
 const f=await market(t);await f.list(f.a,f.stall);await f.wa.join('shichang');
 const seller=await picker(f,f.a,f.wa),s=seller.e;
 s.button('家具').click();await seller.drain();s.get('.flea-grid-offer').click();await seller.arrive();
 assert.ok(s.get('.flea-market-own'));assert.equal(s.get('.flea-market-own-stock').dataset.located,'true');assert.equal(s.get('.flea-market-confirmation'),null);
 const c=await picker(f),{e}=c;c.hold();e.button('家具').click();const old=c.requests.at(-1);
 c.hold(false);e.button('道具格子铺').click();await c.drain();
 assert.equal(old.options.signal.aborted,true);
 await old.ready;await old.deliver();await settle();assert.equal(e.all('.flea-grid-offer').length,0);
 c.hold();e.button('刷新').click();const late=c.requests.at(-1);
 e.get('#fleaMarketLayer').onkeydown({key:'Escape',stopPropagation(){},preventDefault(){}});
 await late.ready;await late.deliver();await settle();assert.equal(e.api.visible,false);assert.equal(e.get('.flea-grid-panel'),null);
 c.hold(false);e.get('#fleaFind').click();await c.drain();e.button('家具').click();await c.drain();const detached=e.get('.flea-grid-offer');
 c.account(f.a);detached.click();assert.equal(c.target,null);assert.equal(e.api.visible,false);
});

test('同服按分类分别展示装备、材料与矿石，新旧驾驶证件不在货单中，商品文字不会变成网页元素',async t=>{
 const f=await market(t);
 f.inspect(db=>{
  const p=f.profile(f.a);
  p.inventory.gems.push(['12039','鹅卵石']);
  p.inventory.transports.push(['40005','欧雷雷鲨鱼车',0,'Infinity']);
  p.inventory.items.push(['蜂蜜','12139',3],['自制<道具>','custom_229',3]);
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),f.a.account);
 });
 for(const [category,itemId] of [['gems','12039'],['transports','40005'],['items','12139'],['items','custom_229']])
  await f.list(f.a,f.stall,1,20,category,itemId);
 // An old, now non-transferable item is kept only for the seller to reclaim.
 f.inspect(db=>{
  const insert=db.prepare("INSERT INTO flea_listings VALUES(?,?,?,?,?,?,1,1,9,1,'active','{}',?)");
  for(const [category,id] of [['items','12072'],['items','drivingLicense'],['transports','40030']])
   insert.run('old-'+id,f.stall.stallId,category,id,'旧物',null,Date.now());
 });
 const c=await picker(f),{e}=c;
 assert.equal(e.all('.flea-grid-offer').length,1);assert.match(e.get('.flea-grid-offer').textContent,/鲨鱼车/);
 e.button('道具格子铺').click();await c.drain();assert.equal(e.all('.flea-grid-offer').length,3);
 e.button('矿石').click();await c.drain();assert.equal(e.all('.flea-grid-offer').length,1);
 assert.match(e.get('.flea-grid-offer').textContent,/鹅卵石/);
 e.button('道具').click();await c.drain();assert.equal(e.all('.flea-grid-offer').length,2);
 e.input('.flea-grid-search','CUSTOM_');e.button('查找').click();await c.drain();
 assert.equal(e.all('.flea-grid-offer').length,1);assert.match(e.get('.flea-grid-offer').textContent,/自制<道具>/);
 assert.equal(e.get('.flea-grid-offer').querySelector('道具'),null);
 assert.equal(f.counts().flea_open_receipts,0);
});
