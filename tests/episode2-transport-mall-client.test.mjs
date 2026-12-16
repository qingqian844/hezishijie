import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG} from '../server/catalog.mjs';
import {createMallFixture as setup,settle} from './helpers/mall-dom-fixture.mjs';
const ids=['40034','40029','40004','40028','40009','40008','40007','40006','40005'];

test('transport page 01 and all three cars on page 02 retain canonical inventory IDs',async()=>{
 const e=await setup();e.get('#tabJt').click();assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),ids);assert.equal(e.document.body.dataset.mallCategory,'jt');assert.equal(e.get('#p1').textContent,'01');assert.equal(e.get('#p2').textContent,'02');assert.ok(e.get('#p1').className.split(/\s+/).includes('active'));assert.deepEqual(e.all('.mall-source-unavailable').map(node=>Number(node.dataset.sourcePage)),[3,4,5,6,7,8]);assert.ok(e.all('.mall-source-unavailable').every(node=>node.disabled));assert.equal(e.get('#mallPageNext'),null);assert.equal(e.get('#mallSourceGroup1'),null);
 for(const id of ids){const card=e.card(id),row=CATALOG.find(value=>value.id===id),price=card.querySelector('.mall-price'),control=card.querySelector('input');assert.equal(card.querySelector('img').alt,row.name);assert.equal(card.querySelectorAll('dd')[0].textContent,row.name);assert.match(price.getAttribute('aria-label'),new RegExp(row.currency==='crystals'?'盒晶':'盒币'));assert.match(price.textContent,new RegExp(String(row.price)));assert.equal(control.disabled,row.currency==='crystals');if(row.currency==='crystals')assert.equal(control.getAttribute('aria-label'),'购买 '+row.name);}
 const snow=e.card('40029');assert.equal(snow.querySelector('del').textContent,'299');assert.equal(snow.querySelector('.mall-current-price').textContent,'239');assert.equal(snow.querySelector('.mall-discount').textContent,'8折');assert.equal(e.get('#pvWear').querySelector('img').src,'assets/wear/teacup.png');assert.equal(e.get('#pvName').textContent,'飞翔的茶杯');
 e.get('#p2').click();assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),['falalabaozi','aomamabanma','snailcar']);assert.equal(e.card('snailcar').querySelector('.mall-current-price').textContent,'800');assert.equal(e.get('#mallLocalPages'),null);assert.equal(e.get('#mallCurrentPageMarker').style.display,'block');e.get('#p1').click();assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),ids);
 e.get('#tabSq').click();for(const page of e.context.mallPageKeys(e.context.catRows()))assert.ok(e.context.mallRowsForPage(e.context.catRows(),page).every(value=>!ids.includes(value.row.id)&&value.row.id!=='teacup'));e.get('#tabJt').click();assert.equal(e.context.curPage,1);assert.equal(e.get('#pvName').textContent,'飞翔的茶杯');assert.equal(e.purchases.length,0);
});

test('transport selected before catalog readiness opens the source page when authoritative products arrive',async()=>{
 let deliver;const catalogReady=new Promise(resolve=>deliver=resolve),e=await setup({catalogReady});e.get('#tabJt').click();assert.equal(e.document.body.dataset.mallCategory,'jt');assert.equal(e.all('.mallItem').length,0);deliver({items:JSON.parse(JSON.stringify(CATALOG))});await settle();assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),ids);assert.equal(e.get('#pvName').textContent,'飞翔的茶杯');assert.ok(e.get('#p1').className.split(/\s+/).includes('active'));assert.equal(e.purchases.length,0);
});

test('transport source strip tracks two pages and leaves 03–08 inactive',async()=>{
 const e=await setup();e.get('#tabJt').click();const marker=e.get('#mallCurrentPageMarker');assert.ok(marker);assert.ok(e.get('.mall-marker-cover'));
 assert.equal(e.get('#p1').getAttribute('aria-current'),'page');assert.equal(e.get('#p2').textContent,'02');assert.equal(e.document.body.dataset.mallPageGroup,undefined);assert.equal(marker.style.display,'block');assert.ok(Math.abs(parseFloat(marker.style.left)+2.448252)<0.000001);
 const before=e.all('.mallItem').map(node=>node.dataset.itemId),coins=e.profile.coins;for(const unknown of e.all('.mall-source-unavailable'))unknown.fire('click');assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),before);assert.equal(e.context.curPage,1);assert.equal(e.profile.coins,coins);assert.equal(e.purchases.length,0);
 e.get('#p2').click();assert.equal(e.get('#p2').getAttribute('aria-current'),'page');
 assert.ok(Math.abs(parseFloat(e.get('#mallCurrentPageMarker').style.left)-34.653197)<.0001);
 assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),['falalabaozi','aomamabanma','snailcar']);
 e.get('#tabSq').click();e.get('#p9').click();assert.equal(e.document.body.dataset.mallPageGroup,'1');e.get('#tabJt').click();assert.equal(e.all('#mallCurrentPageMarker').length,1);assert.equal(e.get('#p1').getAttribute('aria-current'),'page');assert.equal(e.get('#mallSourceGroup1'),null);assert.equal(e.get('#mallPagePrevious'),null);assert.equal(e.document.body.dataset.mallPageGroup,undefined);assert.equal(e.purchases.length,0);
});

test('all nine transport book previews hide the rider and changing back to a hat restores it',async()=>{
 const e=await setup();e.openTransportSource();
 for(const id of ids){
  e.card(id).querySelector('dt').click();
  assert.equal(e.get('#pvAvatar .box').style.visibility,'hidden',id);
  assert.equal(e.get('#pvAvatar .foot').style.display,'none',id);
  assert.ok(e.get('#pvWear').querySelector('img').src,id);
 }
 e.get('#tabSq').click();
 e.card('10179').querySelector('dt').click();
 assert.equal(e.get('#pvAvatar .box').style.visibility,'visible');
 assert.equal(e.get('#pvAvatar .foot').style.display,'block');
});

test('with wallet unavailable crystal cars remain previewable but forced clicks cannot charge',async()=>{
 const e=await setup();e.openTransportSource();const count=e.dialogs.length;for(const id of ['40029','40028']){const card=e.card(id);card.querySelector('dt').click();assert.equal(e.get('#pvName').textContent,CATALOG.find(row=>row.id===id).name);assert.equal(e.get('#pvWear').querySelector('img').src,'assets/wear/transport/'+id+'-v1.png');const button=card.querySelector('input');button.disabled=false;button.fire('click');assert.equal(e.purchases.length,0);assert.equal(e.dialogs.length,count);}assert.equal(e.context.bpTransList.length,0);
});

test('actual purchase handler sends only canonical ID and restores coin buttons while previews stay disabled',async()=>{
 const e=await setup();e.get('#tabJt').click();e.card('40034').querySelector('input').click();await settle();assert.equal(e.purchases.length,1);assert.equal(e.purchases[0].itemId,'40034');assert.ok(e.all('.mallItem input').every(node=>node.disabled));e.purchases[0].resolve({profile:{...e.profile,revision:e.profile.revision+1,coins:199900,skin:'lightblue',inventory:{caps:[],transports:[['40034','飞翔的茶杯',0,'Infinity']],items:[]}},item:CATALOG.find(row=>row.id==='40034')});await settle();assert.equal(e.context.coin,199900);assert.deepEqual(JSON.parse(JSON.stringify(e.context.bpTransList)),[['40034','飞翔的茶杯',0,'Infinity']]);assert.deepEqual(JSON.parse(JSON.stringify(e.context.bpCapList)),[]);assert.equal(CATALOG.find(row=>row.id==='40034').price,100);for(const id of ids)assert.equal(e.card(id).querySelector('input').disabled,['40034','40029','40028'].includes(id));assert.match(e.dialogs.at(-1)[0].content.textContent,/已经放入“交通工具”/);
 e.card('40004').querySelector('input').click();await settle();assert.equal(e.purchases.at(-1).itemId,'40004');e.purchases.at(-1).reject(Error('盒币不足'));await settle();assert.equal(e.context.coin,199900);assert.equal(e.card('40004').querySelector('input').disabled,false);assert.equal(e.card('40029').querySelector('input').disabled,true);assert.equal(e.card('40028').querySelector('input').disabled,true);
});

test('changing category while a purchase is pending rebuilds controls without enabling either preview',async()=>{
 const e=await setup();e.openTransportSource();e.card('40008').querySelector('input').click();await settle();e.get('#tabSq').click();assert.equal(e.document.body.dataset.mallCategory,'sq');assert.ok(e.all('.mallItem input').every(node=>node.disabled));e.openTransportSource();assert.ok(e.all('.mallItem input').every(node=>node.disabled));e.purchases[0].reject(Error('读取失败'));await settle();assert.equal(e.card('40008').querySelector('input').disabled,false);assert.equal(e.card('40029').querySelector('input').disabled,true);assert.equal(e.card('40028').querySelector('input').disabled,true);assert.equal(e.context.bpTransList.length,0);
});

test('page 02 shows matching body-free previews, three recent views and sale price before charging',async()=>{
  const e=await setup();e.openTransportSource();e.card('40004').querySelector('dt').click();
  e.get('#p2').click();assert.equal(e.all('.mall-recent-line').length,1);
  for(const [id,title,price] of [['falalabaozi','法拉拉豹子车',50000],['aomamabanma','奥马马斑马车',10000],['snailcar','尼奔奔蜗牛车',800]]){
    const row=e.card(id);
    row.querySelector('dt').click();assert.equal(e.get('#pvName').textContent,title);
    assert.equal(e.get('#pvWear').querySelector('img').src,'assets/wear/custom/'+id+'/s.png');
    assert.equal(e.get('#pvAvatar .box').style.visibility,'hidden');
    assert.equal(row.querySelector('.mall-current-price').textContent,String(price));
  }
  assert.equal(e.all('.mall-source-hot').length,2);
  assert.equal(e.card('snailcar').querySelector('del').textContent,'1000');
  e.card('snailcar').querySelector('dt').click();
  assert.deepEqual(e.all('.mall-recent-preview').map(el=>el.textContent),['尼奔奔蜗牛车','奥马马斑马车','法拉拉豹子车']);
  e.get('#p1').click();e.get('.mall-recent-preview').click();
  assert.equal(e.get('#pvName').textContent,'尼奔奔蜗牛车');assert.equal(e.purchases.length,0);
  const first=e.get('.mall-recent-buy');first.click();first.fire('click');await settle();
  const ask=e.dialogs[0][0];assert.match(ask.content.textContent,/800 盒币原价 1000 盒币 · 8折/);
  assert.ok(e.all('.mall-recent-buy').every(button=>button.disabled));assert.equal(e.purchases.length,1);
  assert.equal(e.purchases[0].itemId,'snailcar');
  e.purchases[0].resolve({profile:{...e.profile,coins:199200,revision:2,inventory:{...e.profile.inventory,transports:[['snailcar','尼奔奔蜗牛车',0,'Infinity']]}}});
  await settle();assert.equal(e.get('.mall-recent-buy').textContent,'已拥有');assert.equal(e.get('.mall-recent-buy').disabled,true);
  e.get('#p2').click();assert.equal(e.card('snailcar').querySelector('input').disabled,true);
  e.get('.mall-recent-buy').fire('click');assert.equal(e.purchases.length,1);
});

test('retired offer opens exactly the current transport preview without granting, remembering or buying it',async()=>{
 const e=await setup({hash:'#snailcar'});
 assert.equal(e.document.body.dataset.mallCategory,'jt');
 assert.equal(e.get('#p2').getAttribute('aria-current'),'page');
 assert.equal(e.get('#pvName').textContent,'尼奔奔蜗牛车');
 assert.equal(e.get('#pvWear').querySelector('img').src,'assets/wear/custom/snailcar/s.png');
 assert.equal(e.card('snailcar').dataset.spotlight,'true');
 assert.equal(e.card('snailcar').querySelector('.mall-current-price').textContent,'800');
 assert.equal(e.all('.mall-recent-line').length,0);assert.equal(e.purchases.length,0);assert.equal(e.dialogs.length,0);
 e.card('falalabaozi').querySelector('dt').click();
 assert.equal(e.card('snailcar').dataset.spotlight,undefined);
 assert.equal(e.get('#pvName').textContent,'法拉拉豹子车');
});
test('a stale bulletin target, a missing item or a changed tab cannot override the current shop',async()=>{
 const invalid=await setup({hash:'#snailcar?price=0'});
 assert.equal(invalid.document.body.dataset.mallCategory,'rec');
 const none=await setup({hash:'#snailcar',catalogReady:Promise.resolve({items:CATALOG.filter(row=>row.id!=='snailcar')})});
 assert.equal(none.document.body.dataset.mallCategory,'rec');assert.equal(none.purchases.length,0);
 let done;const slow=await setup({hash:'#snailcar',catalogReady:new Promise(resolve=>done=resolve)});
 slow.get('#tabSq').click();done({items:CATALOG});await settle();
 assert.equal(slow.document.body.dataset.mallCategory,'sq');assert.equal(slow.purchases.length,0);
});

test('中秋邀请按现有社区目录定位月饼帽，只预览不购买，切换分类优先于慢响应',async()=>{
 const e=await setup({hash:'#mooncake'});
 assert.equal(e.document.body.dataset.mallCategory,'sq');assert.equal(e.get('#pvName').textContent,'月饼帽');
 assert.equal(e.card('mooncake').dataset.spotlight,'true');assert.equal(e.all('.mall-recent-line').length,0);
 assert.equal(e.purchases.length,0);assert.equal(e.dialogs.length,0);
 const missing=await setup({hash:'#mooncake',catalogReady:Promise.resolve({items:CATALOG.filter(row=>row.id!=='mooncake')})});
 assert.equal(missing.document.body.dataset.mallCategory,'rec');
 let done;const slow=await setup({hash:'#mooncake',catalogReady:new Promise(resolve=>done=resolve)});
 slow.get('#tabJt').click();done({items:CATALOG});await settle();
 assert.equal(slow.document.body.dataset.mallCategory,'jt');assert.equal(slow.purchases.length,0);
});
