import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {CATALOG} from '../server/catalog.mjs';
import {createMallFixture,settle} from './helpers/mall-dom-fixture.mjs';
const matrix=JSON.parse(fs.readFileSync(new URL('../art-source/episode2-community-pages/source-matrix.json',import.meta.url),'utf8'));
const ids=[1,2,3,5,9],rows=matrix.rows;

test('claim-only hats remain catalog identities but never occupy shop cards or move the original existing-goods pages',async()=>{
 const catalog={items:JSON.parse(JSON.stringify(CATALOG))},before=JSON.stringify(catalog);
 assert.deepEqual(catalog.items.filter(row=>row.claim).map(row=>[row.id,row.sourceId,row.purchasable]),[['space','10007',false],['shark','10033',false]]);
 const e=await createMallFixture({catalogReady:Promise.resolve(catalog)}),view=await e.context.BoxMallStore.ready;
 assert.equal(JSON.stringify(catalog),before,'the API catalog and inventory aliases remain untouched');
 assert.deepEqual(Array.from(view.items,row=>row.id),catalog.items.filter(row=>!row.claim).map(row=>row.id));
 e.get('#tabSq').click();
 for(const [page,expected] of [['pother1',['10162','10182','mooncake','tiger','cattle','ice','ghost','soul','10119']],['pother2',['smile','n95','scarfw','zztest','diaochan']]]){
  e.get('#'+page).click();assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),expected);
  assert.equal(e.card('space'),undefined);assert.equal(e.card('shark'),undefined);
 }
 for(const tab of ['tabRec','tabSq','tabJt','tabDj']){
  e.get('#'+tab).click();for(const page of e.all('.mallPage')){page.click();assert.equal(e.card('space'),undefined);assert.equal(e.card('shark'),undefined);}
 }
 assert.equal(e.purchases.length,0);assert.equal(e.context.bpCapList.length,0);
});

test('actual community paging renders all 39 cards in exact source order with unknown pages absent and old goods retained',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();assert.deepEqual(e.all('.mallPage').map(node=>node.id),['p1','p2','p3','p5','p9','pother1','pother2']);for(const page of ids){e.get('#p'+page).click();assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),rows.filter(row=>row.communityPage===page).map(row=>row.id));assert.equal(e.document.body.dataset.mallCategory,'sq');for(const row of rows.filter(row=>row.communityPage===page)){const card=e.card(row.id);assert.ok(card.querySelector('img').src,'each actual source card has image bytes');assert.equal(card.querySelectorAll('dd')[0].textContent,row.name);}}
 for(const page of [4,6,7,8])assert.equal(e.get('#p'+page),null);e.get('#pother1').click();assert.ok(e.get('#pother1').textContent.startsWith('已有商品'));assert.equal(e.card('10119').querySelector('input').disabled,false);assert.equal(e.card('aquarius'),undefined);assert.equal(e.card('10311'),undefined);
});

test('null source prices, sold-out stamps, membership and crystal cards stay disabled including forced clicks',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();const dialogs=e.dialogs.length;
 for(const page of ids){e.get('#p'+page).click();for(const row of rows.filter(row=>row.communityPage===page)){const card=e.card(row.id),button=card.querySelector('input');assert.equal(button.disabled,!row.purchasable);assert.match(card.querySelector('.mall-price').getAttribute('aria-label'),new RegExp(row.currency==='crystals'?'盒晶':'盒币'));if(row.price===null){assert.equal(card.querySelector('.mall-current-price').textContent,'价格未确认');assert.ok(card.querySelector('.mall-sold-out'));assert.equal(button.value,'已售完');}if(row.previewReason==='membership-unavailable'){assert.equal(button.value,'密使专属');assert.ok(card.querySelector('.mall-member-badge'));}if(!row.purchasable){button.disabled=false;button.fire('click');assert.equal(e.purchases.length,0);}}}
 assert.equal(e.dialogs.length,dialogs);assert.equal(e.context.bpCapList.length,0);
});

test('all 25 reconstructed/source-frame previews use clipped source viewports; native water bottle keeps its own original layer',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();for(const row of rows.filter(value=>!value.purchasable&&value.id!=='10365')){e.get('#p'+row.communityPage).click();const card=e.card(row.id);assert.ok(card.querySelector('.mall-crop'));assert.equal(card.querySelector('.mall-crop').getAttribute('aria-label'),row.name);card.querySelector('dt').click();const crop=e.get('#pvItem').querySelector('.mall-crop'),image=crop.querySelector('img');assert.equal(e.get('#pvAvatar').style.display,'none');assert.equal(e.get('#pvName').textContent,row.name);assert.ok(parseFloat(image.style.width)>parseFloat(crop.style.width));assert.ok(parseFloat(image.style.left)<=0&&parseFloat(image.style.top)<=0);assert.equal(image.src,e.context.EPISODE2_PREVIEWS[row.id].src);if(row.communityPage===3)assert.equal(image.src,'assets/wear/community/preview-page03-source-v1.jpg');}
 e.get('#p3').click();e.card('10365').querySelector('dt').click();assert.equal(e.get('#pvAvatar').style.display,'block');assert.equal(e.get('#pvWear').querySelector('img').src,'assets/wear/aquarius.png');assert.equal(e.card('10365').querySelector('input').disabled,true);
});

test('new buy handlers send canonical IDs at source coin prices and restore eligible/disabled controls across category changes',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();e.get('#p2').click();e.card('10120').querySelector('input').click();await settle();assert.equal(e.purchases.length,1);assert.equal(e.purchases[0].itemId,'10120');assert.ok(e.all('.mallItem input').every(node=>node.disabled));e.get('#p1').click();assert.ok(e.all('.mallItem input').every(node=>node.disabled));e.get('#tabJt').click();assert.ok(e.all('.mallItem input').every(node=>node.disabled));
 const oldCoins=e.profile.coins;e.purchases[0].resolve({profile:{coins:oldCoins-313,skin:'lightblue',inventory:{caps:[['10120','向日葵假面',0,'Infinity']],transports:[],items:[]}},item:CATALOG.find(row=>row.id==='10120')});await settle();e.get('#tabSq').click();assert.equal(e.context.coin,oldCoins-313);assert.equal(e.context.bpCapList[0][0],'10120');assert.equal(e.card('10121').querySelector('input').disabled,false);assert.equal(e.card('10037').querySelector('input').disabled,true);assert.equal(e.card('10366').querySelector('input').disabled,true);
 e.get('#p3').click();e.card('10353').querySelector('input').click();await settle();assert.equal(e.purchases.at(-1).itemId,'10353');e.get('#p5').click();e.purchases.at(-1).reject(Error('余额不足'));await settle();assert.equal(e.context.coin,oldCoins-313);assert.equal(e.card('10237').querySelector('input').disabled,false);assert.equal(e.card('10075').querySelector('input').disabled,true);assert.equal(e.card('10034').querySelector('input').disabled,true);
});

test('eight new mall previews and actual inventory share current front placement without changing the native body',async()=>{
 const e=await createMallFixture();vm.runInNewContext(fs.readFileSync(new URL('../public/legacy/local-inventory.js',import.meta.url),'utf8'),e.context);e.get('#tabSq').click();for(const id of ['10121','10120','10118','10117','10116','10115','10106','10353']){const row=rows.find(value=>value.id===id);e.get('#p'+row.communityPage).click();e.card(id).querySelector('dt').click();const actual=e.context.BoxInventory.describeHat(id);assert.equal(e.get('#pvWear').querySelector('img').src,'/legacy/'+actual.src);assert.equal(e.get('#pvWear').style.width,actual.width+'px');assert.equal(e.get('#pvWear').style['margin-top'],actual.top+'px');assert.equal(e.get('#pvWear').style['margin-left'],actual.left+'px');assert.equal(e.get('#pvAvatar .box').style.visibility,'visible');assert.equal(e.get('#pvAvatar .foot').style.display,'block');}
});

test('sunflower live wear selects eight independent views, preserves its front preview, and wraps game directions without mirroring the body',async()=>{
 const e=await createMallFixture();vm.runInNewContext(fs.readFileSync(new URL('../public/legacy/local-inventory.js',import.meta.url),'utf8'),e.context);
 const map=JSON.parse(fs.readFileSync(new URL('../art-source/episode2-community-directions/10120-direction-map-v2.json',import.meta.url),'utf8'));
 const loading={};vm.runInNewContext(fs.readFileSync(new URL('../public/legacy/local-loading.js',import.meta.url),'utf8'),loading);
 const selected=[];for(let bodyDirection=0;bodyDirection<8;bodyDirection++){
  const wearDirection=(3-bodyDirection+8)%8,cfg=e.context.BoxInventory.describeHat('10120',wearDirection),expected=map.dirs[wearDirection];selected.push(cfg.src);
  assert.equal('/legacy/'+cfg.src,expected.runtimeUrl);assert.equal(cfg.width,expected.width);assert.equal(cfg.left,expected.left);assert.equal(cfg.top,expected.top);assert.equal(cfg.mirror,false);assert.equal(cfg.showBody,true);assert.equal(cfg.showFoot,true);assert.ok(loading.BoxLoading.assetGroups.game.includes('/legacy/'+cfg.src));assert.ok(fs.existsSync(new URL('../public/legacy/'+cfg.src,import.meta.url)));
 }
 assert.equal(new Set(selected).size,8);assert.equal(e.context.BoxInventory.describeHat('10120').src,'assets/wear/community/10120-v1.png');assert.equal(e.context.BoxInventory.describeHat('10120',-1).src,map.dirs[7].runtimeUrl.slice('/legacy/'.length));assert.equal(e.context.BoxInventory.describeHat('10120',9).src,map.dirs[1].runtimeUrl.slice('/legacy/'.length));
 for(const invalid of [NaN,Infinity,'unknown'])assert.equal(e.context.BoxInventory.describeHat('10120',invalid).src,'assets/wear/community/10120-v1.png');
});

test('fitted community hats apply all eight PNG layers with live native body retained',async()=>{
 const e=await createMallFixture();vm.runInNewContext(fs.readFileSync(new URL('../public/legacy/local-inventory.js',import.meta.url),'utf8'),e.context);
 const loading={};vm.runInNewContext(fs.readFileSync(new URL('../public/legacy/local-loading.js',import.meta.url),'utf8'),loading);
 for(const [id,version] of [['10121',2],['10118',1],['10117',2],['10116',1],['10115',1],['10106',1],['10353',1]]){
  const map=JSON.parse(fs.readFileSync(new URL('../art-source/episode2-community-'+id+'-directions/'+id+'-direction-map-v'+version+'.json',import.meta.url),'utf8')),seen=new Set();
  for(let body=0;body<8;body++){
   const direction=(3-body+8)%8,expected={...map.dirs[direction]},cfg=e.context.BoxInventory.applyHat(e.get('#pvAvatar'),id,direction),wear=e.get('#pvWear');
   // The art-source table is historical registration. The new worn seat is
   // independently checked against native contours/PNG openings in geometry.
   if(id==='10118'){
    const registered=e.context.BoxInventory.describeHat(id,direction);
    [expected.width,expected.top,expected.left]=[registered.width,registered.top,registered.left];
    assert.equal(cfg.seatFit,true);assert.equal(cfg.seatModel,'contour-three-point-v2');
    assert.equal(cfg.seatStrategy,direction>=3&&direction<=5?'rear-hood':'face-window');
   }
   assert.equal('/legacy/'+cfg.src,expected.runtimeUrl);assert.equal(cfg.top,expected.top);assert.equal(cfg.left,expected.left);assert.equal(cfg.width,expected.width);
   assert.equal(wear.querySelector('img').src,cfg.src);assert.equal(wear.style.marginTop,expected.top+'px');assert.equal(wear.style.marginLeft,expected.left+'px');assert.equal(wear.querySelector('img').style.transform,'');
   assert.notEqual(e.get('#pvAvatar .box').style.visibility,'hidden');assert.notEqual(e.get('#pvAvatar .foot').style.display,'none');assert.equal(cfg.showBody,true);assert.equal(cfg.showFoot,true);
   assert.ok(loading.BoxLoading.assetGroups.game.includes(expected.runtimeUrl));assert.ok(fs.existsSync(new URL('../public'+expected.runtimeUrl,import.meta.url)));seen.add(cfg.src);
  }
  assert.equal(seen.size,8);assert.equal(e.context.BoxInventory.describeHat(id,0).src,'assets/wear/community/'+id+'-v1.png');
 }
 assert.equal(e.context.BoxInventory.describeHat('10121',0).top,-29.281);assert.equal(e.context.BoxInventory.describeHat('10117',0).top,-28.339);
});


test('recorded community page groups navigate without changing the selected goods or issuing purchase requests',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();e.get('#p5').click();const before=e.all('.mallItem').map(node=>node.dataset.itemId),preview=e.get('#pvName').textContent,coins=e.profile.coins;
 assert.equal(e.get('#mallSourceGroup0').style.display,'block');assert.equal(e.get('#mallSourceGroup1').style.display,'none');assert.equal(e.get('#mallPagePrevious').disabled,true);
 e.get('#mallPageNext').click();assert.equal(e.document.body.dataset.mallPageGroup,'1');assert.equal(e.get('#mallSourceGroup0').style.display,'none');assert.equal(e.get('#mallSourceGroup1').style.display,'block');assert.equal(e.get('#mallPageNext').disabled,true);assert.equal(e.get('#mallCurrentPageMarker').style.display,'none');
 assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),before);assert.equal(e.get('#pvName').textContent,preview);assert.equal(e.context.curPage,5);assert.equal(e.profile.coins,coins);assert.equal(e.purchases.length,0);
 e.get('#p9').click();assert.equal(e.context.curPage,9);assert.equal(e.get('#mallCurrentPageMarker').style.display,'block');assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),rows.filter(row=>row.communityPage===9).map(row=>row.id));
 e.get('#mallPagePrevious').click();assert.equal(e.context.curPage,9);assert.equal(e.document.body.dataset.mallPageGroup,'0');assert.equal(e.get('#mallCurrentPageMarker').style.display,'none');e.get('#p2').click();assert.equal(e.context.curPage,2);assert.equal(e.get('#p2').getAttribute('aria-current'),'page');
});

test('unrecovered community slots and detached group controls cannot select invented pages or perform transactions',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();const before=e.all('.mallItem').map(node=>node.dataset.itemId),unavailable=e.all('.mall-source-unavailable');
 assert.deepEqual(unavailable.map(node=>Number(node.dataset.sourcePage)),[4,6,7,8,10,11,12,13,14,15,16]);for(const node of unavailable){assert.equal(node.disabled,true);assert.match(node.getAttribute('aria-label'),/素材尚未恢复/);node.fire('click');}
 assert.equal(e.context.curPage,1);assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),before);assert.equal(e.purchases.length,0);
 const detached=e.get('#mallPageNext');e.get('#p2').click();assert.equal(detached.isConnected,false);detached.fire('click');assert.equal(e.document.body.dataset.mallPageGroup,'0');assert.equal(e.context.curPage,2);
 e.get('#tabJt').click();assert.equal(e.get('#mallPageNext'),null);assert.equal(e.document.body.dataset.mallPageGroup,undefined);detached.fire('click');assert.equal(e.document.body.dataset.mallCategory,'jt');
});

test('pending purchases stay guarded across source groups and existing goods remain separate from unknown source pages',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();e.get('#p2').click();e.card('10120').querySelector('input').click();await settle();const selected=e.get('#mallPageNext');selected.querySelector('img').fire('click');e.get('#p9').click();assert.ok(e.all('.mallItem input').every(node=>node.disabled));assert.equal(e.purchases.length,1);
 const previousCoins=e.profile.coins;e.purchases[0].reject(Error('余额不足'));await settle();assert.equal(e.profile.coins,previousCoins);assert.ok(e.all('.mallItem input').every(node=>!node.disabled));
 e.get('#pother1').click();assert.equal(e.get('#mallLocalPages').open,true);assert.equal(e.get('#mallCurrentPageMarker').style.display,'none');assert.equal(e.card('10119').querySelector('input').disabled,false);assert.equal(e.get('#p4'),null);assert.equal(e.get('#p10'),null);assert.equal(e.purchases.length,1);
 e.get('#tabRec').click();e.get('#tabSq').click();assert.equal(e.context.curPage,1);assert.equal(e.document.body.dataset.mallPageGroup,'0');assert.equal(e.get('#mallLocalPages').open,false);
});

test('actual source subcategory markup and points tab cannot open unknown transactions',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();const coins=e.profile.coins,before=e.all('.mallItem').map(node=>node.dataset.itemId);
 assert.equal(e.get('#mallCategoryHats').getAttribute('aria-label'),'帽子');assert.equal(e.get('#mallCategoryHats').getAttribute('aria-selected'),'true');
 for(const [id,label] of [['mallCategoryMagic','魔法道具'],['mallCategoryOrdinary','普通道具']]){const control=e.get('#'+id);assert.equal(control.textContent,label);assert.equal(control.getAttribute('aria-label'),label);assert.equal(control.disabled,true);control.disabled=false;control.fire('click');}
 const points=e.get('#tabDj');assert.equal(points.getAttribute('aria-label'),'积分商品');assert.equal(points.getAttribute('aria-disabled'),'true');assert.match(points.querySelector('img').src,/mall-community-0058-original\.jpg$/);points.setAttribute('aria-disabled','false');points.fire('click');
 assert.equal(e.document.body.dataset.mallCategory,'sq');assert.equal(e.context.curPage,1);assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),before);assert.equal(e.profile.coins,coins);assert.equal(e.purchases.length,0);assert.equal(e.context.bpCapList.length,0);
 e.get('#tabJt').click();e.get('#pother1').click();e.get('#tabSq').click();assert.equal(e.context.curPage,1);assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),before);
});
