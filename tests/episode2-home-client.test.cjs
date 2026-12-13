const test=require('node:test');
const assert=require('node:assert/strict');
const {setup,button,settle,shopCard}=require('./helpers/home-client-fixture.cjs');
const catalog=import('../server/life-catalog.mjs');
const lights=['14398','14397','14396','14389','14388','14379','14369','14350','14342','14341'];
const decoration=['14347','14345','14344','14343','14340','14337','14336','14334','14333','14330'];
const confirmedCoinDecoration=new Set(['14387','14386','14385','14384','14383','14378','14377','14376','14364','14367','14363','14362','14361','14360','14359','14351']);
const decorationPages=[
  [
    ['local-onyx-cat','小黑猫',159,'盒晶'],['14387','龙年年画',260,'盒币'],['14386','红灯笼',150,'盒币'],['14385','窗花',100,'盒币'],['14384','春联',150,'盒币'],
    ['14383','2012年挂历',1,'盒币'],['14382','圣诞快乐树',79,'盒晶'],['14378','黄星闪闪',20,'盒币'],['14377','小雪片',10,'盒币'],['14376','雪花地毯',100,'盒币']
  ],
  [
    ['14375','圣诞祝福窗帘',210,'盒币'],['14374','圣诞挂钟',180,'盒币'],['14367','咕嘟咕嘟锅',245,'盒币'],['14364','面包虫沙发',400,'盒币'],['14363','苦脸南瓜贴',20,'盒币'],
    ['14362','邪恶南瓜贴',20,'盒币'],['14361','笑笑南瓜贴',20,'盒币'],['14360','发光眼球',249,'盒币'],['14359','可爱小骨头',20,'盒币'],['14351','足球',30,'盒币']
  ]
];
async function shop(){const {FURNITURE,lifeCatalog}=await catalog;const e=setup({furnitureCatalog:FURNITURE,showroomPreviews:lifeCatalog().showroomPreviews});await e.open('shop');return e;}
function assertPageNumbersBetweenArrows(e,count){
  const numbers=e.get('.home-shop-paging').querySelectorAll('.home-shop-page');assert.equal(numbers.length,count);let previousRight=81;
  for(const number of numbers){
    const left=Number.parseFloat(number.style.left),width=Number.parseFloat(number.style.width||'23');
    assert.ok(Number.isFinite(left)&&Number.isFinite(width)&&width>0);assert.ok(left>=previousRight,'page number overlaps the preceding button');assert.ok(left+width<=188,'page number overlaps the next-page arrow');previousRight=left+width;
  }
}

test('episode 2 shop starts with ten observed lights, eight source icon categories and the current wallet',async()=>{
  const e=await shop();assert.deepEqual(e.get('.home-shop-grid').querySelectorAll('.home-furniture-card').map(card=>card.dataset.itemId),lights);
  assert.equal(e.get('.home-shop-categories').querySelectorAll('button').length,8);assert.equal(e.get('.home-shop-grid').children.length,10);
  assert.equal(e.get('.home-drawer-page').textContent,'1/1');assert.equal(e.get('.home-drawer-next').disabled,true);
  assert.equal(e.get('.home-shop-coins').textContent,'3000');assert.equal(e.get('.home-shop-coins').getAttribute('aria-label'),'盒币：3000');assert.equal(e.get('.home-shop-crystals').textContent,'—');
  assert.equal(e.get('.home-shop-exchange').disabled,true);assert.match(e.get('.home-shop-exchange').title,/暂不可用/);
  assert.equal(shopCard(e,'14398').getAttribute('aria-label'),'水晶吊灯，79 盒晶，仅预览');
});

test('legacy crystal and VIP previews cannot create a purchase request',async()=>{
  const e=await shop(),before=e.requests.length;
  for(const id of ['14398','14397','14379']){
    shopCard(e,id).click();assert.equal(e.get('.home-purchase-buy').disabled,true);assert.ok(e.get('.home-purchase-buy').title);
    e.get('.home-purchase-panel').fire('submit');assert.equal(e.requests.length,before);e.key(e.get('.home-purchase-panel'),'Escape');assert.equal(e.get('#homePurchaseLayer'),null);
  }
  button(e,'装饰').click();e.get('.home-drawer-next').click();e.get('.home-drawer-next').click();assert.deepEqual(e.get('.home-shop-grid').querySelectorAll('.home-furniture-card').map(card=>card.dataset.itemId),decoration);
  for(const id of ['14343','14333']){
    shopCard(e,id).click();assert.equal(e.get('.home-purchase-buy').disabled,true);e.get('.home-purchase-panel').fire('submit');button(e,'取消','#homePurchaseLayer').click();
  }
  assert.equal(e.requests.length,before);assert.equal(e.profile.coins,3000);assert.equal(e.state.inventory.length,0);
});

test('categories paginate only recovered products and preserve ten physical slots on short or empty pages',async()=>{
  const e=await shop();button(e,'装饰').click();assert.equal(e.get('.home-drawer-page').textContent,'1/4');assertPageNumbersBetweenArrows(e,4);e.get('.home-drawer-next').click();e.get('.home-drawer-next').click();e.get('.home-drawer-next').click();
  assert.equal(e.get('.home-drawer-page').textContent,'4/4');assert.equal(e.get('.home-shop-grid').children.length,10);assert.equal(e.get('.home-shop-grid').querySelectorAll('.home-furniture-card').length,1);assert.equal(e.get('.home-drawer-next').disabled,true);
  assert.equal(shopCard(e,'14001').textContent,'花盆永久商品20');assert.equal(shopCard(e,'14001').querySelector('.home-shop-price').getAttribute('aria-label'),'20 盒币');button(e,'床').click();assert.equal(e.get('.home-drawer-page').textContent,'1/2');assert.equal(e.get('.home-shop-grid').querySelectorAll('.home-furniture-card').length,10);
  assert.ok(shopCard(e,'14196'));e.get('.home-drawer-next').click();assert.equal(e.get('.home-drawer-page').textContent,'2/2');assert.ok(shopCard(e,'14017'));
  const before=e.requests.length,profile=JSON.stringify(e.profile),inventory=JSON.stringify(e.state.inventory);
  button(e,'折扣').click();assert.equal(e.get('.home-drawer-page').textContent,'1/1');assert.equal(e.get('.home-shop-grid').children.length,10);
  assert.equal(e.get('.home-shop-grid').querySelectorAll('.home-furniture-card').length,1);assert.equal(e.get('.home-shop-grid').children.filter(slot=>slot.getAttribute('aria-hidden')==='true').length,9);assert.equal(e.get('.home-drawer-next').disabled,true);
  const off=shopCard(e,'preview-off-keyboard'),art=off.querySelector('.home-furniture-image');
  assert.equal(off.querySelector('.home-card-name').textContent,'白色键盘家具');assert.equal(off.querySelector('.home-shop-discount-badge').textContent,'8折');assert.equal(off.querySelector('.home-shop-permanent').textContent,'有效期30天');assert.equal(off.querySelector('.home-shop-price').getAttribute('aria-label'),'191 盒晶');assert.match(off.getAttribute('aria-label'),/仅预览/);
  assert.equal(art.tagName,'img');assert.equal(art.src,'/legacy/life/episode2/shop-off-keyboard-preview-v1.png');assert.equal(art.draggable,false);assert.equal(off.querySelector('.home-furniture-atlas'),null);
  off.click();assert.equal(e.get('.home-purchase-image').src,art.src);assert.equal(e.get('.home-purchase-duration').textContent,'有效期30天');assert.equal(e.get('.home-purchase-price').textContent,'191 盒晶');assert.equal(e.get('.home-purchase-buy').disabled,true);assert.match(e.get('.home-purchase-status').textContent,/暂未上架/);e.get('.home-purchase-panel').fire('submit');button(e,'取消','#homePurchaseLayer').click();
  assert.equal(e.requests.length,before);assert.equal(JSON.stringify(e.profile),profile);assert.equal(JSON.stringify(e.state.inventory),inventory);
  button(e,'全部商品').click();assert.equal(e.get('.home-drawer-page').textContent,'1/8');assertPageNumbersBetweenArrows(e,5);let offCount=shopCard(e,'preview-off-keyboard')?1:0;
  for(let i=0;i<7;i++){e.get('.home-drawer-next').click();assertPageNumbersBetweenArrows(e,5);if(shopCard(e,'preview-off-keyboard'))offCount++;}assert.equal(offCount,1);assert.equal(e.get('.home-drawer-page').textContent,'8/8');assert.equal(e.get('.home-drawer-next').disabled,true);
});

test('new observed decoration pages keep their atlas positions and VIPs and legacy crystal items remain preview-only without checkout support',async()=>{
  const e=await shop(),before=e.requests.length,profile=JSON.stringify(e.profile),inventory=JSON.stringify(e.state.inventory);
  button(e,'装饰').click();
  for(let page=0;page<2;page++){
    assert.deepEqual(e.get('.home-shop-grid').querySelectorAll('.home-furniture-card').map(card=>card.dataset.itemId),decorationPages[page].map(row=>row[0]));
    for(let slot=0;slot<10;slot++){
      const [id,name,price,currency]=decorationPages[page][slot],card=shopCard(e,id),art=card.querySelector('.home-furniture-image');
      assert.equal(card.querySelector('.home-card-name').textContent,name);assert.equal(card.querySelector('.home-shop-price').getAttribute('aria-label'),price+' '+currency);
      const verified=confirmedCoinDecoration.has(id);
      if(verified){assert.doesNotMatch(card.getAttribute('aria-label'),/仅预览/);assert.equal(card.title,name);}
      else{assert.match(card.getAttribute('aria-label'),/仅预览/);assert.match(card.title,/暂未上架/);}
      assert.equal(art.style.backgroundImage,'url("/legacy/life/episode2/shop-decoration-page'+(page+1)+'-atlas-v1.png")');
      assert.equal(art.style.backgroundSize,'500% 200%');assert.equal(art.style.backgroundPosition,(slot%5*25)+'% '+(slot<5?0:100)+'%');
      assert.equal(art.style.width,'92px');assert.equal(art.style.height,'92px');assert.equal(art.style.left,'23px');assert.equal(art.style.top,'12px');
      card.click();const modalArt=e.get('.home-purchase-image');assert.equal(modalArt.style.position,'absolute');assert.equal(modalArt.style.left,'64px');assert.equal(modalArt.style.top,'67px');assert.equal(modalArt.style.width,'92px');assert.equal(modalArt.style.height,'92px');
      assert.equal(e.get('.home-purchase-buy').disabled,!verified);if(!verified)e.get('.home-purchase-panel').fire('submit');button(e,'取消','#homePurchaseLayer').click();
    }
    e.get('.home-drawer-next').click();
  }
  assert.deepEqual(e.get('.home-shop-grid').querySelectorAll('.home-furniture-card').map(card=>card.dataset.itemId),decoration);
  decoration.forEach((id,index)=>assert.equal(shopCard(e,id).querySelector('.home-furniture-image').style.backgroundImage,'url("/legacy/life/episode2/shop-decoration-'+String(index).padStart(2,'0')+'-v1.png")'));
  assert.equal(e.requests.length,before);assert.equal(JSON.stringify(e.profile),profile);assert.equal(JSON.stringify(e.state.inventory),inventory);
});

test('candle confirmation waits for an authoritative 50-coin receipt and then places only actual owned stock',async()=>{
  const e=await shop(),before=e.requests.length;shopCard(e,'14369').click();assert.equal(e.get('.home-purchase-price').textContent,'50 盒币');assert.equal(e.get('.home-purchase-duration').textContent,'永不过期');
  assert.equal(e.requests.length,before);e.get('.home-purchase-panel').fire('submit');e.get('.home-purchase-panel').fire('submit');const buy=e.requests.at(-1);
  assert.equal(e.requests.length,before+1);assert.deepEqual(JSON.parse(JSON.stringify(buy.options.body)),{action:'buy',itemId:'14369',quantity:1});assert.equal(e.profile.coins,3000);
  const profile={...e.profile,coins:2950,revision:2,inventory:{furniture:[['14369','蜡烛地灯',0,'Infinity']]}};
  e.ack(buy,{profile,home:{...e.state,inventory:[{itemId:'14369',owned:1,available:1}]}});await settle();assert.equal(e.get('#homePurchaseLayer'),null);button(e,'家具仓库').click();assert.equal(e.get('.home-preview-name').textContent,'蜡烛地灯');
  assert.equal(e.get('.home-furniture-individual').style.backgroundImage,'url("/legacy/life/episode2/candle-floor-v1.png")');await e.enter();await e.open();button(e,'摆放').click();const place=e.requests.at(-1);assert.equal(place.options.body.action,'place');assert.equal(place.options.body.itemId,'14369');assert.equal(e.get('.home-furniture'),null);
  const placement={id:'candle-one',itemId:'14369',room:'mushroom1',x:place.options.body.x,y:place.options.body.y,rotation:0};
  e.ack(place,{profile,home:{...e.state,inventory:[{itemId:'14369',owned:1,available:0}],placements:[placement]},placement});await settle();assert.equal(e.get('.home-furniture').dataset.placementId,'candle-one');assert.equal(e.get('.home-furniture-individual').style.backgroundImage,'url("/legacy/life/episode2/candle-floor-v1.png")');assert.equal(e.profile.coins,2950);
});

test('closing candle preview or changing scene submits no payment and a mismatched server price fails closed',async()=>{
  const {FURNITURE}=await catalog;const e=setup({furnitureCatalog:FURNITURE.map(item=>item.id==='14369'?{...item,price:99}:item)});await e.open('shop');const before=e.requests.length;
  shopCard(e,'14369').click();assert.equal(e.get('.home-purchase-buy').disabled,true);assert.match(e.get('.home-purchase-buy').title,/暂未上架/);e.get('.home-purchase-panel').fire('submit');button(e,'取消','#homePurchaseLayer').click();
  shopCard(e,'14369').click();e.api.sceneChanged('1');assert.equal(e.get('#homePurchaseLayer'),null);assert.equal(e.get('#homeLayer'),null);assert.equal(e.requests.length,before);assert.equal(e.profile.coins,3000);
});

test('ATM opens the existing bank frame, closes the shop and submits no economy request',async()=>{
  const {FURNITURE}=await catalog,e=setup({furnitureCatalog:FURNITURE}),opened=[];e.context.BoxGame={openFrame:(...args)=>opened.push(args)};await e.open('shop');const before=e.requests.length;
  assert.equal(e.get('.home-shop-atm').disabled,false);e.get('.home-shop-atm').click();assert.deepEqual(opened,[['canvas/mall/atm/index.html','ATM提款']]);assert.equal(e.get('#homeLayer'),null);assert.equal(e.requests.length,before);assert.equal(e.profile.coins,3000);
});
