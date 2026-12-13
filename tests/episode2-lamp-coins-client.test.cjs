const test=require('node:test');
const assert=require('node:assert/strict');
const {setup,button,settle,shopCard}=require('./helpers/home-client-fixture.cjs');
const catalog=import('../server/life-catalog.mjs');
const lamps=[['14396','春天落地灯','02'],['14389','荷花灯','03']];

test('the two video-priced lamps buy only against an actual 150-coin catalog row and authoritative receipt',async()=>{
  const {FURNITURE}=await catalog;
  for(const [id,name,artIndex] of lamps){
    const row=FURNITURE.find(item=>item.id===id);
    assert.ok(row,'the server must register the approved lamp');assert.equal(row.name,name);assert.equal(row.price,150);assert.equal(row.currency,'coins');
    const e=setup({furnitureCatalog:FURNITURE});await e.open('shop');const card=shopCard(e,id);
    assert.doesNotMatch(card.getAttribute('aria-label'),/仅预览/);assert.equal(card.querySelector('.home-shop-price').getAttribute('aria-label'),'150 盒币');
    const expectedArt='url("/legacy/life/episode2/shop-lights-'+artIndex+'-v1.png")';
    assert.equal(card.querySelector('.home-furniture-image').style.backgroundImage,expectedArt);card.click();
    assert.equal(e.get('.home-purchase-image').style.backgroundImage,expectedArt);assert.equal(e.get('.home-purchase-buy').disabled,false);
    const before=e.requests.length,profile=JSON.stringify(e.profile),stock=JSON.stringify(e.state.inventory);
    e.get('.home-purchase-panel').fire('submit');e.get('.home-purchase-panel').fire('submit');
    assert.equal(e.requests.length,before+1);const buy=e.requests.at(-1);assert.equal(buy.url,'/api/home/action');assert.equal(buy.options.method,'POST');
    assert.deepEqual(JSON.parse(JSON.stringify(buy.options.body)),{action:'buy',itemId:id,quantity:1});
    assert.equal(JSON.stringify(e.profile),profile);assert.equal(JSON.stringify(e.state.inventory),stock,'no optimistic ownership or payment');
    e.ack(buy,{profile:{...e.profile,coins:2850,revision:2,inventory:{furniture:[[id,name,0,'Infinity']]}},home:{...e.state,inventory:[{itemId:id,owned:1,available:1}]}});await settle();
    assert.equal(e.get('#homePurchaseLayer'),null);assert.equal(e.profile.coins,2850);button(e,'家具仓库').click();
    assert.equal(e.get('.home-preview-name').textContent,name);assert.equal(e.get('.home-preview-count').textContent,'可用 1 / 拥有 1');
    assert.equal(e.get('.home-furniture-image').style.backgroundImage,expectedArt);
  }
});

test('missing lamp catalog rows and the obsolete XML price200 cannot submit purchases',async()=>{
  const {FURNITURE}=await catalog,ids=new Set(lamps.map(([id])=>id));
  for(const furnitureCatalog of [FURNITURE.filter(row=>!ids.has(row.id)),FURNITURE.map(row=>ids.has(row.id)?{...row,price:200}:row)]){
    const e=setup({furnitureCatalog});await e.open('shop');const before=e.requests.length,profile=JSON.stringify(e.profile),stock=JSON.stringify(e.state.inventory);
    for(const [id] of lamps){
      shopCard(e,id).click();assert.equal(e.get('.home-purchase-buy').disabled,true);assert.match(e.get('.home-purchase-buy').title,/暂未上架/);
      e.get('.home-purchase-panel').fire('submit');button(e,'取消','#homePurchaseLayer').click();
    }
    assert.equal(e.requests.length,before);assert.equal(JSON.stringify(e.profile),profile);assert.equal(JSON.stringify(e.state.inventory),stock);
  }
});

test('a 150 price with a non-coin server currency still cannot buy either lamp',async()=>{
  const {FURNITURE}=await catalog,ids=new Set(lamps.map(([id])=>id));
  for(const currency of ['crystals','cash']){
    const e=setup({furnitureCatalog:FURNITURE.map(row=>ids.has(row.id)?{...row,currency}:row)});await e.open('shop');
    const before=e.requests.length,profile=JSON.stringify(e.profile),stock=JSON.stringify(e.state.inventory);
    for(const [id] of lamps){
      shopCard(e,id).click();assert.equal(e.get('.home-purchase-buy').disabled,true);
      e.get('.home-purchase-panel').fire('submit');button(e,'取消','#homePurchaseLayer').click();
    }
    assert.equal(e.requests.length,before);assert.equal(JSON.stringify(e.profile),profile);assert.equal(JSON.stringify(e.state.inventory),stock);
  }
});

test('the legacy reindeer bed with omitted server currency retains its existing coin purchase contract',async()=>{
  const {FURNITURE}=require('./helpers/home-client-fixture.cjs');
  const bed=FURNITURE.find(row=>row.id==='14196');assert.ok(bed);assert.equal(bed.currency,undefined);
  const e=setup({furnitureCatalog:FURNITURE});await e.open('shop');button(e,'床').click();shopCard(e,bed.id).click();
  assert.equal(e.get('.home-purchase-buy').disabled,false);assert.equal(e.get('.home-purchase-price').textContent,'750 盒币');
  const before=e.requests.length;e.get('.home-purchase-panel').fire('submit');assert.equal(e.requests.length,before+1);
  assert.deepEqual(JSON.parse(JSON.stringify(e.requests.at(-1).options.body)),{action:'buy',itemId:bed.id,quantity:1});assert.equal(e.profile.coins,3000);
});

test('new lamp ownership participates in profile inventory synchronization and retains the separate cutout',async()=>{
  const {FURNITURE}=await catalog;
  for(const [id,name,artIndex] of lamps){
    const e=setup({furnitureCatalog:FURNITURE});await e.open();const before=e.requests.length;
    e.adopt({...e.profile,revision:2,inventory:{furniture:[[id,name,0,'Infinity']]}});await settle();
    assert.equal(e.requests.length,before+1);const refresh=e.requests.at(-1);assert.equal(refresh.url,'/api/home');
    e.ack(refresh,{profile:e.profile,home:{...e.state,inventory:[{itemId:id,owned:1,available:1}]}});await settle();
    assert.equal(e.get('.home-preview-name').textContent,name);assert.equal(e.get('.home-preview-count').textContent,'可用 1 / 拥有 1');
    assert.equal(e.get('.home-furniture-image').style.backgroundImage,'url("/legacy/life/episode2/shop-lights-'+artIndex+'-v1.png")');
  }
});
