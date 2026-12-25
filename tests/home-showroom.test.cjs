const test=require('node:test');
const assert=require('node:assert/strict');
const {setup,button,settle,shopCard}=require('./helpers/home-client-fixture.cjs');
async function openShop() {
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  const {furniture,themes,rules,showroomPreviews}=lifeCatalog();
  const e=setup({themeCatalog:themes,furnitureCatalog:furniture,rules,showroomPreviews});
  e.wallet=[];
  e.context.BoxCrystals={snapshot:{balance:220},status:'ready',capture:()=>({seq:9}),
    setOperationPending:(id,scope,on)=>e.wallet.push([id,scope.seq,on]),accept:data=>e.wallet.push(data.boxCrystals.balance)};
  await e.open('shop');
  return e;
}
function receipt(req,extra={}){
  const {itemId,quantity,price,currency,requestId}=req.options.body;
  return {receiptId:'paid',purchaseReceipt:{id:'paid',requestId,itemId,price,quantity,cost:price*quantity,currency,...extra}};
}
test('episode 2 first pages: wallpaper order, seats, beds, household, member art and guarded red badges',async()=>{
  const e=await openShop();
  const ids=()=>e.get('.home-shop-grid').querySelectorAll('.home-furniture-card').map(card=>card.dataset.itemId);
  assert.deepEqual(ids(),['paradise','rainbow','garden','magic','spring','orchard','forest','ice','summer-starry','ocean'].map(key=>'local-'+key));
  assert.equal(shopCard(e,'local-magic').querySelector('.home-theme-image').src,'/legacy/UI/music-week/magic.svg');
  assert.equal(e.get('.home-shop-grid').querySelectorAll('.home-shop-star').length,7);
  button(e,'桌椅').click();
  assert.deepEqual(ids(),['14395','14366','14365','14349','14346','14335','14332','14328','14325','14313']);
  assert.match(shopCard(e,'14395').querySelector('.home-furniture-image').style.backgroundImage,/leaf-table\.svg/);
  button(e,'床').click();
  assert.deepEqual(ids(),['local-dragon-bed','14394','14381','14358','14353','14307','14255','14217','14196','14190']);
  const before=e.requests.length;
  for(const id of ['14353','14307']){
    assert.ok(shopCard(e,id).querySelector('.home-shop-member-badge'));
    shopCard(e,id).click();assert.ok(e.get('.home-purchase-buy').disabled);
    assert.equal(e.get('.home-purchase-gift'),null);e.get('.home-purchase-panel').fire('submit');
    e.get('.home-purchase-cancel').click();
  }
  button(e,'其他').click();
  assert.deepEqual(ids(),['local-mop','local-bin','local-vacuum','14329','14309','14065','14064','14063']);
  assert.equal(e.get('.home-shop-grid').children.length,10);
  assert.equal(e.requests.length,before);
  button(e,'全部商品').click();
  // 108 saleable objects, ten themes, seven display-only cards.
  for(let i=1;i<=13;i++){
    assert.equal(e.get('.home-drawer-page').textContent,i+'/13');
    assert.equal(e.get('.home-shop-paging').querySelectorAll('.home-shop-page').filter(row=>row.getAttribute('aria-current')==='page')[0].textContent,String(i));
    e.get('.home-drawer-next').click();
  }
});
test('coins: stepper, replay after lost ACK, success only for the matching receipt, then close to the same category',async()=>{
  const e=await openShop();button(e,'灯具').click();shopCard(e,'14369').click();
  assert.equal(e.get('.home-purchase-minus').disabled,true);
  e.get('.home-purchase-plus').click();e.get('.home-purchase-plus').click();e.get('.home-purchase-minus').click();
  assert.equal(e.get('.home-purchase-price').textContent,'100 盒币');
  const submit=()=>e.get('.home-purchase-panel').fire('submit');
  const before=e.requests.length;submit();submit();assert.equal(e.requests.length,before+1);
  const first=e.requests.at(-1);assert.equal(first.options.body.action,'checkout');assert.equal(first.options.body.quantity,2);
  first.reject(Error('连接断开'));await settle();assert.equal(e.get('.home-shop-success'),null);
  submit();const second=e.requests.at(-1);
  assert.equal(first.options.body.requestId,second.options.body.requestId);
  e.ack(second,{...receipt(second,{cost:1}),home:e.state});await settle();
  assert.match(e.get('.home-purchase-status').textContent,/回执/);assert.equal(e.get('.home-shop-success'),null);
  submit();const third=e.requests.at(-1);
  assert.equal(first.options.body.requestId,third.options.body.requestId);
  e.ack(third,{...receipt(third),replayed:true,home:{...e.state,inventory:[{itemId:'14369',owned:2,available:2}]},
    profile:{...e.profile,coins:2900,revision:2,inventory:{furniture:[['14369'],['14369']]}}});
  await settle();assert.match(e.get('.home-shop-success').textContent,/蜡烛地灯.*2.*仓库/);
  assert.equal(e.get('.home-purchase-panel'),null);e.get('.home-success-ok').click();
  assert.ok(shopCard(e,'14369'));assert.equal(e.get('.home-shop-coins').textContent,'2900');
  shopCard(e,'14369').click();e.get('.home-purchase-plus').click();submit();
  assert.notEqual(e.requests.at(-1).options.body.requestId,third.options.body.requestId);
});
test('direct gift keeps the count, quotes the total and only submits to a friend, without needing existing stock',async()=>{
  const e=await openShop();button(e,'桌椅').click();shopCard(e,'14395').click();
  e.get('.home-purchase-plus').click();e.get('.home-purchase-gift').click();
  assert.equal(e.requests.at(-1).url,'/api/friends');assert.equal(e.get('.home-purchase-panel'),null);
  assert.equal(e.get('.home-gift-count').textContent,'2 个');
  e.get('.home-gift-plus').click();assert.equal(e.get('.home-gift-permanent').textContent,'合计：900 盒币');
  await e.friends([{account:'9001',name:'小花'}]);assert.equal(e.get('.home-gift-confirm').disabled,true);
  e.get('.home-gift-recipient').click();e.get('.home-gift-message').value='一起布置吧';e.get('.home-gift-message').fire('input');
  e.get('.home-gift-panel').fire('submit');const first=e.requests.at(-1);first.reject(Error('断网'));await settle();
  e.get('.home-gift-panel').fire('submit');const req=e.requests.at(-1);
  assert.equal(req.url,'/api/home/gift');assert.deepEqual(JSON.parse(JSON.stringify(req.options.body)),{
    action:'checkoutGift',itemId:'14395',quantity:3,price:300,currency:'coins',requestId:first.options.body.requestId,recipient:'9001',message:'一起布置吧'
  });
  e.ack(req,{...receipt(req,{recipient:'9001',giftId:'gift'}),gift:{id:'gift'},home:e.state,profile:{...e.profile,coins:2100,revision:2}});
  await settle();assert.equal(e.get('.home-gift-panel'),null);assert.equal(e.profile.coins,2100);assert.deepEqual(e.profile.inventory.furniture,[]);
});
test('crystal checkout forwards one wallet revision, never enables the bulk stepper, and keeps the box coin amount',async()=>{
  const e=await openShop();button(e,'灯具').click();shopCard(e,'14398').click();
  assert.equal(e.get('.home-purchase-plus').disabled,true);
  e.get('.home-purchase-panel').fire('submit');const req=e.requests.at(-1),key=req.options.body.requestId;
  assert.equal(req.options.body.currency,'crystals');assert.equal(req.options.body.price,79);
  e.ack(req,{...receipt(req),home:e.state,boxCrystals:{balance:141},profile:{...e.profile,revision:2}});await settle();
  assert.deepEqual(e.wallet,[[key,9,true],141,[key,9,false]]);assert.equal(e.profile.coins,3000);
  e.get('.home-success-ok').click();shopCard(e,'14398').click();e.get('.home-purchase-gift').click();
  assert.equal(e.get('.home-gift-plus').disabled,true);
  await e.friends([{account:'9002',name:'雪花'}]);e.get('.home-gift-recipient').click();e.get('.home-gift-panel').fire('submit');
  const pay=e.requests.at(-1),giftKey=pay.options.body.requestId;
  assert.notEqual(giftKey,key);
  e.ack(pay,{...receipt(pay,{recipient:'9002',giftId:'gift'}),gift:{id:'gift'},home:e.state,boxCrystals:{balance:62},profile:{...e.profile,revision:3}});
  await settle();assert.deepEqual(e.wallet.slice(-3),[[giftKey,9,true],62,[giftKey,9,false]]);
  assert.equal(e.get('.home-gift-panel'),null);
});
test('limited wallpaper quotes multiple copies but cannot be sent as a permanent item',async()=>{
  const e=await openShop();shopCard(e,'local-spring').click();e.get('.home-purchase-plus').click();
  assert.equal(e.get('.home-purchase-gift'),null);assert.equal(e.get('.home-purchase-price').textContent,'2000 盒币');
  e.get('.home-purchase-panel').fire('submit');const req=e.requests.at(-1);
  assert.equal(req.options.body.quantity,2);
  e.ack(req,{...receipt(req,{themeId:'local-spring',currency:'coins',cost:2000}),home:e.state,
    profile:{...e.profile,coins:1000,revision:2}});await settle();
  assert.match(e.get('.home-shop-success').textContent,/春意浓浓.*2/);
});

test('new stock defaults to the floor; hangings do not sink to ground level',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  const {furniture,rules}=lifeCatalog();
  for(const [itemId,y] of [['14395',462],['14394',462],['14369',462],['14387',300],['14379',300]]){
    const e=setup({furnitureCatalog:furniture,initialScene:'mushroom1',inventory:[{itemId,owned:1,available:1}],rules});
    await e.open();
    button(e,'摆放').click();
    const body=e.requests.at(-1).options.body;
    assert.equal(body.action,'place');assert.equal(body.itemId,itemId);assert.equal(body.y,y);
  }
});

async function redShop(expiresAt){
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  const e=setup({initialScene:'mushroom1'}),loading=e.api.showWarehouse('shop');
  e.ack(e.requests.find(r=>r.url==='/api/life/catalog'),lifeCatalog());
  e.ack(e.requests.at(-1),{home:{...e.state,envoyUntil:expiresAt},serverTime:9000});
  await loading;
  return e;
}
test('家居店红标 · 七个原位和会员图章，未开通只看，开通后只能自己买',async()=>{
  for(const active of [false,true]){
    const e=await redShop(active?99000:9000),before=e.requests.length;
    for(const [category,page,items] of [
      ['床',1,['14353','14307']],['其他',1,['14309']],
      ['装饰',2,['14375','14374']],['装饰',3,['14343','14333']]
    ]){
      button(e,category).click();
      for(let n=1;n<page;n++)e.get('.home-drawer-next').click();
      for(const id of items){
        const card=shopCard(e,id);
        assert.ok(card.querySelector('.home-shop-member-badge'));
        card.click();
        assert.equal(e.get('.home-purchase-buy').disabled,!active);
        assert.equal(e.get('.home-purchase-gift'),null);
        if(!active){
          assert.match(e.get('.home-purchase-status').textContent,/密使/);
          e.get('.home-purchase-panel').fire('submit');
        }
        e.get('.home-purchase-cancel').click();
      }
    }
    assert.equal(e.requests.length,before);
  }
});

test('红标家具错单或断线不宣称已入库，同一笔重查还要对上购买人、房间、截止时间和仓库',async()=>{
  const e=await redShop(99000);
  button(e,'床').click();shopCard(e,'14307').click();e.get('.home-purchase-plus').click();
  const send=()=>{e.get('.home-purchase-panel').fire('submit');return e.requests.at(-1);};
  const first=send(),{account}=e.profile;
  const order={...first.options.body};
  assert.deepEqual(order,{action:'checkout',itemId:'14307',price:600,currency:'coins',quantity:2,room:'mushroom1',envoyUntil:99000,requestId:order.requestId});
  assert.ok(order.requestId);assert.equal(first.options.adoptProfile,false);
  first.reject(Error('断线'));await settle();
  const items=[['14307'],['14307']];
  const matched={account,purchasedAt:9699,envoyUntil:99000,room:'mushroom1'};
  const home={...e.state,inventory:[{itemId:'14307',owned:2,available:2}]};
  const profile={...e.profile,revision:2,coins:1800,inventory:{furniture:items}};
  for(const change of [{account:'另一个人'},{room:'home'},{envoyUntil:99001},{price:100},{purchasedAt:99000},{itemId:'14353'},null]){
    const req=send();assert.equal(req.options.body.requestId,order.requestId);
    e.ack(req,{...receipt(req,{...matched,...change}),serverTime:11200,home,profile:change?profile:{...profile,inventory:{furniture:[]}}});
    await settle();assert.equal(e.get('.home-shop-success'),null);assert.equal(e.profile.coins,3000);
    assert.match(e.get('.home-purchase-status').textContent,/回执/);
  }
  const req=send();assert.equal(req.options.body.requestId,order.requestId);
  e.ack(req,{...receipt(req,matched),replayed:true,serverTime:100000,home:{...home,envoyUntil:undefined},profile});
  await settle();
  assert.match(e.get('.home-shop-success').textContent,/茸茸床.*2.*仓库/);
  e.get('.home-success-ok').click();
  assert.equal(e.profile.coins,1800);
  shopCard(e,'14353').click();
  assert.equal(e.get('.home-purchase-buy').disabled,true);
});

test('森林系列 · 同页预览墙面和三件家具，分别按盒晶与盒币确认，取消和切类不发单',async()=>{
  const e=await openShop(),count=e.requests.length;
  button(e,'森林系列').click();
  const ids=()=>e.get('.home-shop-grid').querySelectorAll('.home-furniture-card').map(c=>c.dataset.itemId);
  assert.deepEqual(ids(),['local-forest','local-forest-hippo','local-forest-dragonfly','local-forest-desk']);
  assert.match(e.get('.home-forest-scene').textContent,/分开购买/);
  assert.equal(e.get('.home-drawer-page').textContent,'1/1');
  shopCard(e,'local-forest').click();
  assert.equal(e.get('.home-purchase-price').textContent,'239 盒晶');
  assert.match(e.get('.home-purchase-duration').textContent,/30天/);
  e.get('.home-purchase-cancel').click();
  for(const [key,price] of [['hippo',180],['dragonfly',65],['desk',280]]){
    const card=shopCard(e,'local-forest-'+key);
    assert.ok(card.querySelector('.home-furniture-image').style.backgroundImage.includes('/legacy/life/showroom/forest-'+key+'.svg'));
    card.click();
    assert.equal(e.get('.home-purchase-duration').textContent,'本机价 · 永久');
    assert.equal(e.get('.home-purchase-price').textContent,price+' 盒币');
    assert.equal(e.get('.home-purchase-buy').disabled,false);
    e.get('.home-purchase-cancel').click();
  }
  button(e,'床').click();assert.equal(e.get('.home-forest-scene'),null);
  assert.equal(ids().length,10);assert.equal(e.requests.length,count);
  button(e,'森林系列').click();shopCard(e,'local-forest-desk').click();
  e.get('.home-purchase-panel').fire('submit');const req=e.requests.at(-1);
  assert.equal(req.options.body.itemId,'local-forest-desk');assert.equal(req.options.body.price,280);
  assert.equal(req.options.body.currency,'coins');req.reject(Error('模拟断网'));await settle();
  e.get('.home-purchase-panel').fire('submit');
  assert.deepEqual(e.requests.at(-1).options.body,req.options.body);
});

test('森林系列 · 不接收图名错配或未知编号，未上架时不显示搭配入口',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  const {furniture,themes,rules}=lifeCatalog(),other=furniture.filter(r=>!r.id.startsWith('local-forest-'));
  const desk=furniture.find(r=>r.id==='local-forest-desk');
  const e=setup({themeCatalog:themes,rules,furnitureCatalog:[...other,{...desk,id:'local-forest-tree',image:'/legacy/life/showroom/forest-tree.svg'},
    {...desk,image:'/legacy/life/showroom/forest-hippo.svg'}]});
  await e.open('shop');assert.equal(e.get('.home-forest'),null);
  button(e,'桌椅').click();
  for(let n=0;n<13;n++){
    assert.equal(shopCard(e,'local-forest-desk'),undefined);assert.equal(shopCard(e,'local-forest-tree'),undefined);
    const next=e.get('.home-drawer-next');if(next.disabled)break;next.click();
  }
});
