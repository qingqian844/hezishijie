import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {CATALOG} from '../server/catalog.mjs';
import {createMallFixture,settle} from './helpers/mall-dom-fixture.mjs';
import {communityRows as rows} from './helpers/community-video-pages.mjs';
const ids=[1,2,3,4,5,6,7,8,9];

test('claim-only hats remain catalog identities but never occupy shop cards or move the original existing-goods pages',async()=>{
 const catalog={items:JSON.parse(JSON.stringify(CATALOG))},before=JSON.stringify(catalog);
 assert.deepEqual(catalog.items.filter(row=>row.claim).map(row=>[row.id,row.sourceId,row.purchasable]),[
   ['space','10007',false],['shark','10033',false],['konglong',undefined,false],['tuzhu',undefined,false]
 ]);
 const e=await createMallFixture({catalogReady:Promise.resolve(catalog)}),view=await e.context.BoxMallStore.ready;
 assert.equal(JSON.stringify(catalog),before,'the API catalog and inventory aliases remain untouched');
 assert.deepEqual(Array.from(view.items,row=>row.id),catalog.items.filter(row=>!row.claim).map(row=>row.id));
 e.get('#tabSq').click();
 for(const [page,expected] of [['pother1',['10182','mooncake','tiger','cattle','ghost','soul','smile','n95','scarfw']],['pother2',['zztest','diaochan']]]){
  e.get('#'+page).click();assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),expected);
  assert.equal(e.card('space'),undefined);assert.equal(e.card('shark'),undefined);
 }
 for(const tab of ['tabRec','tabSq','tabJt','tabDj']){
  e.get('#'+tab).click();for(const page of e.all('.mallPage')){page.click();assert.equal(e.card('space'),undefined);assert.equal(e.card('shark'),undefined);}
 }
 assert.equal(e.purchases.length,0);assert.equal(e.context.bpCapList.length,0);
});

test('all 75 source cards appear once in recorded order, with independent prices and legacy goods retained',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();
 assert.deepEqual(e.all('.mallPage').map(node=>node.id),[...ids.map(i=>'p'+i),'pother1','pother2']);
 assert.equal(new Set(rows.map(row=>row.id)).size,75);
 assert.equal(CATALOG.filter(row=>row.communityPage).length,rows.length);
 for(const page of ids){
   e.get('#p'+page).click();
   const expected=rows.filter(row=>row.communityPage===page);
   assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),expected.map(row=>row.id));
   assert.equal(e.document.body.dataset.mallCategory,'sq');
   for(const row of expected){
     const card=e.card(row.id),item=CATALOG.find(r=>r.id===row.id);
     for(const key of Object.keys(row))assert.equal(item[key],row[key],row.id+' '+key);
     assert.ok(card.querySelector('img').src,'each card has an image');
     assert.equal(card.querySelectorAll('dd')[0].textContent,row.name);
     assert.equal(card.querySelector('.mall-current-price').textContent,String(row.price??'价格未确认'));
   }
 }
 for(let page=10;page<=16;page++)assert.equal(e.get('#p'+page),null);
 e.get('#pother1').click();assert.ok(e.get('#pother1').textContent.startsWith('已有商品'));
 assert.equal(e.card('10182').querySelector('input').disabled,false);
 assert.equal(e.card('10119'),undefined);assert.equal(e.card('aquarius'),undefined);assert.equal(e.card('10311'),undefined);
});

test('without an available crystal wallet, only known regular coin price cards may be bought, including forced clicks',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();const dialogs=e.dialogs.length;
 for(const page of ids){
  e.get('#p'+page).click();
  for(const row of rows.filter(row=>row.communityPage===page)){
   const card=e.card(row.id),button=card.querySelector('input');
   assert.equal(button.disabled,!row.purchasable||row.currency==='crystals',row.id);
   assert.match(card.querySelector('.mall-price').getAttribute('aria-label'),new RegExp(row.currency==='crystals'?'盒晶':'盒币'));
   if(row.price===null){assert.ok(card.querySelector('.mall-sold-out'));assert.equal(button.value,'已售完');}
   if(row.previewReason==='membership-unavailable'){assert.equal(button.value,'密使专属');assert.ok(card.querySelector('.mall-member-badge'));}
   if(row.purchasable)assert.equal(button.value,'购买');
   if(button.disabled){button.disabled=false;button.fire('click');assert.equal(e.purchases.length,0);}
  }
 }
 assert.equal(e.dialogs.length,dialogs);assert.equal(e.context.bpCapList.length,0);
});

test('25 preserved crop thumbnails stay clipped; previews share the wearable frame and fall back to the source on sold-out cards',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();
 const previews=e.context.EPISODE2_PREVIEWS;
 assert.equal(Object.keys(previews).length,25);
 for(const row of rows.filter(row=>Object.hasOwn(previews,row.id))){
  e.get('#p'+row.communityPage).click();
  const card=e.card(row.id),crop=card.querySelector('.mall-crop'),image=crop.querySelector('img');
  assert.equal(crop.getAttribute('aria-label'),row.name);
  assert.ok(parseFloat(image.style.width)>parseFloat(crop.style.width));
  assert.ok(parseFloat(image.style.left)<=0&&parseFloat(image.style.top)<=0);
  assert.equal(image.src,previews[row.id].src);
  if(row.communityPage===3)assert.equal(image.src,'assets/wear/community/preview-page03-source-v1.jpg');
  card.querySelector('dt').click();assert.equal(e.get('#pvName').textContent,row.name);
  const actual=e.context.BoxInventory.describeHat(row.id);
  if(row.purchasable||row.previewReason==='membership-unavailable'){
   assert.ok(actual?.seatFit);assert.equal(e.get('#pvAvatar').style.display,'block');
   assert.equal(e.get('#pvWear').querySelector('img').src,'/legacy/'+actual.src);
   assert.equal(e.get('#pvWear').style.width,actual.width+'px');
  }else{
   assert.equal(e.get('#pvAvatar').style.display,'none');
   assert.equal(e.get('#pvItem').querySelector('img').src,image.src);
  }
 }
 e.get('#p3').click();e.card('10365').querySelector('dt').click();
 assert.equal(e.get('#pvAvatar').style.display,'block');
 assert.equal(e.get('#pvWear').querySelector('img').src,'/legacy/canvas/mall/assets/wear/custom/aquarius/s.png');
 assert.equal(e.card('10365').querySelector('input').disabled,true);
});

test('new buy handlers send canonical IDs at source coin prices and restore eligible/disabled controls across category changes',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();e.get('#p2').click();e.card('10120').querySelector('input').click();await settle();assert.equal(e.purchases.length,1);assert.equal(e.purchases[0].itemId,'10120');assert.ok(e.all('.mallItem input').every(node=>node.disabled));e.get('#p1').click();assert.ok(e.all('.mallItem input').every(node=>node.disabled));e.get('#tabJt').click();assert.ok(e.all('.mallItem input').every(node=>node.disabled));
 const oldCoins=e.profile.coins;e.purchases[0].resolve({profile:{...e.profile,revision:2,coins:oldCoins-313,skin:'lightblue',inventory:{caps:[['10120','向日葵假面',0,'Infinity']],transports:[],items:[]}},item:CATALOG.find(row=>row.id==='10120')});await settle();e.get('#tabSq').click();assert.equal(e.context.coin,oldCoins-313);assert.equal(e.context.bpCapList[0][0],'10120');assert.equal(e.card('10121').querySelector('input').disabled,false);assert.equal(e.card('10037').querySelector('input').disabled,true);assert.equal(e.card('10366').querySelector('input').disabled,true);
 e.get('#p3').click();e.card('10353').querySelector('input').click();await settle();assert.equal(e.purchases.at(-1).itemId,'10353');e.get('#p5').click();e.purchases.at(-1).reject(Error('余额不足'));await settle();assert.equal(e.context.coin,oldCoins-313);assert.equal(e.card('10237').querySelector('input').disabled,false);assert.equal(e.card('10075').querySelector('input').disabled,true);assert.equal(e.card('10034').querySelector('input').disabled,true);
});

test('eight new mall previews and actual inventory share current front placement without changing the native body',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();for(const id of ['10121','10120','10118','10117','10116','10115','10106','10353']){const row=rows.find(value=>value.id===id);e.get('#p'+row.communityPage).click();e.card(id).querySelector('dt').click();const actual=e.context.BoxInventory.describeHat(id);assert.equal(e.get('#pvWear').querySelector('img').src,'/legacy/'+actual.src);assert.equal(e.get('#pvWear').style.width,actual.width+'px');assert.equal(e.get('#pvWear').style['margin-top'],actual.top+'px');assert.equal(e.get('#pvWear').style['margin-left'],actual.left+'px');assert.equal(e.get('#pvAvatar .box').style.visibility,'visible');assert.equal(e.get('#pvAvatar .foot').style.display,'block');}
});

// Pins cover each of the eight shipped directions (S..SW), including the source
// and target contact point. No dependency on a private art-source checkout.
// Pin the deeper seed, blossom and candle seats checked against every walk
// frame in hat-seat-regression.test.cjs. The original pixel pins are unchanged.
const seats={
 '10121':['80339ff2f9646aa9','f3cac5704f015938','surface'],
 '10120':['ecf0989c437c02a9','3bd22256b0e25c25','mask'],
 '10118':['c2076112dce60cc1','de63b53c25437c93','hood'],
 '10117':['9220956452832949','6620fa49bf4c7908','surface'],
 '10116':['eb85442a3ba765a8','594c0767c90325dc','hood'],
 '10115':['00d8cd5953b73793','a1820452c2d13622','hood'],
 '10106':['e05642720a0f96a9','d714020ee556cfc6','hood'],
 '10353':['3dabd95399c0189c','397f3f8384b02bc1','surface']
};
test('sunflower selects a native mask in all directions, with independent body motion and correct direction wrapping',async()=>{
 const e=await createMallFixture(),hat=d=>e.context.BoxInventory.describeHat('10120',d);
 assert.equal(hat(0).src,'canvas/mall/assets/wear/custom/sunflower/s.png');
 assert.equal(hat(-1).src,hat(7).src);assert.equal(hat(9).src,hat(1).src);
 assert.equal(new Set(ids.slice(0,8).map(d=>hat(d-1).src)).size,8);
});
test('native directions preserve measured contacts, registered art, the box and spring below each fitted hat',async()=>{
 const e=await createMallFixture();
 for(const [id,[pixels,registration,strategy]] of Object.entries(seats)){
  const hash=createHash('sha256'),meta=createHash('sha256'),seen=new Set();
  for(let direction=0;direction<8;direction++){
   const cfg=e.context.BoxInventory.applyHat(e.get('#pvAvatar'),id,direction),wear=e.get('#pvWear');
   assert.equal(cfg.seatFit,true);assert.equal(cfg.seatModel,'pixel-contact-native-frame-v3');assert.equal(cfg.seatStrategy,strategy);
   assert.equal(wear.querySelector('img').src,cfg.src);assert.equal(wear.style.marginTop,cfg.top+'px');
   assert.equal(wear.style.marginLeft,cfg.left+'px');assert.equal(wear.querySelector('img').style.transform,cfg.mirror?'scaleX(-1)':'');
   assert.notEqual(e.get('#pvAvatar .box').style.visibility,'hidden');assert.notEqual(e.get('#pvAvatar .foot').style.display,'none');
   assert.equal(cfg.showBody,true);assert.equal(cfg.showFoot,true);
   const bytes=fs.readFileSync(new URL('../public/legacy/'+cfg.src,import.meta.url));
   assert.equal(bytes.readUInt32BE(16),cfg.imageFrame.width);assert.equal(bytes.readUInt32BE(20),cfg.imageFrame.height);
   hash.update(bytes);meta.update(JSON.stringify([cfg.src,cfg.mirror,cfg.width,cfg.height,cfg.left,cfg.top,cfg.headAnchor]));
   const [x,y]=cfg.headAnchor.source,[tx,ty]=cfg.headAnchor.target;
   assert.ok(Math.abs((cfg.mirror?1-x/cfg.imageFrame.width:x/cfg.imageFrame.width)*cfg.width+cfg.left-tx)<0.001);
   assert.ok(Math.abs(y/cfg.imageFrame.height*cfg.height+cfg.top-ty)<0.001);
   seen.add(cfg.src+(cfg.mirror?'!':''));
  }
  assert.equal(seen.size,8);assert.equal(hash.digest('hex').slice(0,16),pixels,id);
  assert.equal(meta.digest('hex').slice(0,16),registration,id);
 }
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
 assert.deepEqual(unavailable.map(node=>Number(node.dataset.sourcePage)),[10,11,12,13,14,15,16]);for(const node of unavailable){assert.equal(node.disabled,true);assert.match(node.getAttribute('aria-label'),/素材尚未恢复/);node.fire('click');}
 assert.equal(e.context.curPage,1);assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),before);assert.equal(e.purchases.length,0);
 const detached=e.get('#mallPageNext');e.get('#p2').click();assert.equal(detached.isConnected,false);detached.fire('click');assert.equal(e.document.body.dataset.mallPageGroup,'0');assert.equal(e.context.curPage,2);
 e.get('#tabJt').click();assert.equal(e.get('#mallPageNext'),null);assert.equal(e.document.body.dataset.mallPageGroup,undefined);detached.fire('click');assert.equal(e.document.body.dataset.mallCategory,'jt');
});

test('pending purchases stay guarded across source groups and existing goods remain separate from unknown source pages',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();e.get('#p2').click();e.card('10120').querySelector('input').click();await settle();const selected=e.get('#mallPageNext');selected.querySelector('img').fire('click');e.get('#p9').click();assert.ok(e.all('.mallItem input').every(node=>node.disabled));assert.equal(e.purchases.length,1);
 const previousCoins=e.profile.coins;e.purchases[0].reject(Error('余额不足'));await settle();assert.equal(e.profile.coins,previousCoins);assert.ok(e.all('.mallItem input').every(node=>!node.disabled));
 e.get('#pother1').click();assert.equal(e.get('#mallLocalPages').open,true);assert.equal(e.get('#mallCurrentPageMarker').style.display,'none');assert.equal(e.card('10182').querySelector('input').disabled,false);assert.ok(e.get('#p4'));assert.equal(e.get('#p10'),null);assert.equal(e.purchases.length,1);
 e.get('#tabRec').click();e.get('#tabSq').click();assert.equal(e.context.curPage,1);assert.equal(e.document.body.dataset.mallPageGroup,'0');assert.equal(e.get('#mallLocalPages').open,false);
});

test('actual source subcategory markup and points tab cannot open unknown transactions',async()=>{
 const e=await createMallFixture();e.get('#tabSq').click();const coins=e.profile.coins,before=e.all('.mallItem').map(node=>node.dataset.itemId);
 assert.equal(e.get('#mallCategoryHats').getAttribute('aria-label'),'帽子');assert.equal(e.get('#mallCategoryHats').getAttribute('aria-selected'),'true');
 for(const [id,label] of [['mallCategoryMagic','魔法道具'],['mallCategoryOrdinary','普通道具']]){const control=e.get('#'+id);assert.equal(control.textContent,label);assert.equal(control.getAttribute('aria-label'),label);assert.equal(control.disabled,true);control.disabled=false;control.fire('click');}
 const points=e.get('#tabDj');assert.equal(points.getAttribute('aria-label'),'积分商品');assert.equal(points.getAttribute('aria-disabled'),'true');assert.match(points.querySelector('img').src,/mall-community-0058-original\.jpg$/);points.setAttribute('aria-disabled','false');points.fire('click');
 assert.equal(e.document.body.dataset.mallCategory,'sq');assert.equal(e.context.curPage,1);assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),before);assert.equal(e.profile.coins,coins);assert.equal(e.purchases.length,0);assert.equal(e.context.bpCapList.length,0);
 e.get('#tabJt').click();e.get('#p2').click();e.get('#tabSq').click();assert.equal(e.context.curPage,1);assert.deepEqual(e.all('.mallItem').map(node=>node.dataset.itemId),before);
});

test('商城头套试戴对齐游戏正脸，换下盒帽后恢复原始比例',async()=>{
 const e=await createMallFixture(),face=e.get('#pvAvatar .box');
 for(const id of ['10050','10115','10116']){
  e.context.pvShow({id,name:'试戴',type:0});
  assert.equal(face.style['transform-origin'],'0 0');
  const [a,, ,d,x,y]=face.style.transform.slice(7,-1).split(',').map(Number);
  assert.ok(Math.abs(0.8*a+x-7.4)<0.5&&Math.abs(49*a+x-45.5)<0.5,id);
  assert.ok(Math.abs(1.6*d+y-9.9)<0.5&&Math.abs(49.1*d+y-49)<0.5,id);
 }
 e.context.pvShow({id:'40034',name:'飞翔的茶杯',type:2});
 assert.equal(face.style.transform,'none');
});

test('全包面具在商城中不露盒角，换回开脸帽或交通工具就恢复',async()=>{
 const e=await createMallFixture(),face=e.get('#pvAvatar .box');
 for(const [id,closed] of [['10106',true],['10163',false],['10195',true],['10050',false],['10141',true],['n95',false],['10120',true],['40034',false]]){
  e.context.pvShow({id,name:'试戴',type:id==='40034'?2:0});
  assert.equal(face.style['clip-path'],closed?'inset(50%)':'none',id);
  if(id==='10163')assert.equal(e.context.EPISODE2_PREVIEWS[id].width,406);
 }
 assert.equal(e.purchases.length,0);
});

test('商城仅为已加载的当前头套补内衬，切回普通帽和载具不留轮廓',async()=>{
 const e=await createMallFixture(),wall=e.get('#pvWall'),face=e.get('#pvAvatar .box');
 const show=id=>{
   e.context.pvShow({id,name:'试戴',type:id==='40034'?2:0});
   return e.get('#pvWear').querySelector('img');
 };
 for(const id of ['10264','10268','10270','10355','tiger','cattle','10158','touzi','10310']){
   const art=show(id);
   assert.equal(wall.getAttribute('d'),'');
   assert.equal(face.style['clip-path'],'none');
   art.fire('load');
   const fit=e.context.BoxInventory.describeHat(id,0);
   const [color,path,transform,opening]=e.context.BoxVideoWear.liningFor(fit,0);
   assert.equal(wall.getAttribute('d'),path);
   assert.equal(wall.getAttribute('fill'),color);
   assert.equal(wall.getAttribute('transform'),transform);
   assert.equal(face.style['clip-path'],opening?'url(#pvWindow)':'none',id);
 }
 const slow=show('tiger');
 show('10050');slow.fire('load');
 assert.equal(wall.getAttribute('d'),'');
 assert.equal(face.style['clip-path'],'none');
 show('cattle').fire('load');show('40034');
 assert.equal(face.style['clip-path'],'none');
 assert.equal(wall.getAttribute('d'),'');
 assert.equal(e.purchases.length,0);
});

test('出行装备不占商城货位：商城给出方向，已拥有改为去背包，购买期间不可跳转',async()=>{
 const messages=[],gearParent={postMessage:(msg,origin)=>messages.push([msg,origin])};
 const M=await createMallFixture({gearParent}),dock=M.get('#mallTravelGear');
 assert.equal(dock.hidden,false);const [space,shark]=dock.children;
 assert.match(space.textContent,/免费领取/);assert.match(shark.textContent,/码头租借/);
 space.click();shark.click();
 assert.deepEqual(messages.map(([m])=>m.destination),['space','shark']);
 for(const [m,origin] of messages){
  assert.equal(origin,'http://local.test');assert.equal(m.rule,'travel-gear');
  assert.deepEqual({...m.target},{account:M.profile.account,server:M.profile.server,scene:M.profile.scene});
 }
 assert.equal(M.purchases.length,0);assert.equal(M.dialogs.length,0);
 M.profile.inventory.caps=[['10007','太空头盔']];
 M.get('#tabSq').click();M.get('#p1').click();await settle();
 assert.match(space.textContent,/在背包里/);assert.equal(M.card('space'),undefined);
 const coinItem=M.all('.mallItem input').find(b=>!b.disabled);
 coinItem.click();await settle();assert.ok(M.purchases.length);
 for(const button of [shark,space]){assert.equal(button.disabled,true);button.fire('click');}
 assert.equal(messages.length,2);
});
