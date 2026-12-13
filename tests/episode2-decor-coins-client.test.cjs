const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {setup,button,settle,shopCard}=require('./helpers/home-client-fixture.cjs');
const catalog=import('../server/life-catalog.mjs');
// Approved ordinary-coin rows, with their existing source-atlas page and cell.
const confirmed=[['14387',260,1,1],['14386',150,1,2],['14385',100,1,3],['14384',150,1,4],['14383',1,1,5],['14378',20,1,7],['14377',10,1,8],['14367',245,2,2],['14363',20,2,4],['14362',20,2,5],['14361',20,2,6],['14360',249,2,7],['14359',20,2,8],['14351',30,2,9],['14376',100,1,9],['14364',400,2,3]];
const unconfirmed=[['local-onyx-cat',159],['14382',79],['14375',210],['14374',180]];
async function findInShop(e,id){
  button(e,'装饰').click();
  for(let page=0;page<4;page++){
    const card=shopCard(e,id);if(card)return card;
    const next=e.get('.home-drawer-next');if(next.disabled)break;next.click();
  }
  assert.fail('Expected decoration item '+id);
}
function assertCell(art,page,slot){
  assert.equal(art.style.backgroundImage,'url("/legacy/life/episode2/shop-decoration-page'+page+'-atlas-v1.png")');
  assert.equal(art.style.backgroundSize,'500% 200%');
  assert.equal(art.style.backgroundPosition,(slot%5*25)+'% '+(slot<5?0:100)+'%');
}
function assertSquareWithinPlacement(furniture,art){
  const w=Number.parseFloat(furniture.style.width),h=Number.parseFloat(furniture.style.height),size=Number.parseFloat(art.style.width),height=Number.parseFloat(art.style.height),x=Number.parseFloat(art.style.left),y=Number.parseFloat(art.style.top);
  assert.ok([w,h,size,height,x,y].every(Number.isFinite));assert.equal(size,height,'an atlas cell must retain its square ratio');
  assert.ok(size>0&&x>=0&&y>=0&&x+size<=w&&y+size<=h,'atlas viewport must stay inside the actual furniture bounds');
  assert.equal(x+size/2,w/2,'cell must remain centered on the furniture flip axis');assert.equal(y+size,h,'cell shares the furniture ground anchor');
}
const css=fs.readFileSync(path.join(__dirname,'../public/legacy/local-home.css'),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
function declarations(selector){
  const rules=[...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].filter(match=>match[1].trim().split(',').map(s=>s.trim()).includes(selector));
  assert.ok(rules.length,'Missing scoped atlas rule for '+selector);
  return Object.fromEntries(rules.flatMap(match=>match[2].split(';').filter(Boolean).map(value=>{const colon=value.indexOf(':');return [value.slice(0,colon).trim(),value.slice(colon+1).trim()];})));
}

test('all sixteen coin rows submit one owner buy and wait for the authoritative wallet and warehouse receipt',async()=>{
  const {FURNITURE}=await catalog;
  for(const [id,price] of confirmed){
    const item=FURNITURE.find(row=>row.id===id);assert.ok(item);assert.equal(item.price,price);assert.equal(item.currency,'coins');
    const e=setup({furnitureCatalog:FURNITURE});await e.open('shop');const card=await findInShop(e,id);card.click();
    assert.equal(e.get('.home-purchase-price').textContent,price+' 盒币');assert.equal(e.get('.home-purchase-buy').disabled,false);
    const before=e.requests.length,profile=JSON.stringify(e.profile),home=JSON.stringify(e.state);
    e.get('.home-purchase-panel').fire('submit');e.get('.home-purchase-panel').fire('submit');
    assert.equal(e.requests.length,before+1);const buy=e.requests.at(-1);assert.equal(buy.url,'/api/home/action');assert.equal(buy.options.method,'POST');
    assert.deepEqual(JSON.parse(JSON.stringify(buy.options.body)),{action:'buy',itemId:id,quantity:1});
    assert.equal(JSON.stringify(e.profile),profile);assert.equal(JSON.stringify(e.state),home,'no optimistic owned count before receipt');
    e.ack(buy,{profile:{...e.profile,coins:3000-price,revision:2,inventory:{furniture:[[id,item.name,0,'Infinity']]}},home:{...e.state,inventory:[{itemId:id,owned:1,available:1}]}});await settle();
    assert.equal(e.get('#homePurchaseLayer'),null);assert.equal(e.profile.coins,3000-price);button(e,'家具仓库').click();
    assert.equal(e.get('.home-preview-count').textContent,'可用 1 / 拥有 1');assert.equal(e.get('.home-preview-name').textContent,item.name);
  }
});

test('missing or mismatched catalog prices keep all sixteen coins disabled without requests or asset changes',async()=>{
  const {FURNITURE}=await catalog,ids=new Set(confirmed.map(row=>row[0]));
  for(const furnitureCatalog of [FURNITURE.filter(row=>!ids.has(row.id)),FURNITURE.map(row=>ids.has(row.id)?{...row,price:row.price+1}:row)]){
    const e=setup({furnitureCatalog});await e.open('shop');const before=e.requests.length,profile=JSON.stringify(e.profile);
    for(const [id] of confirmed){
      (await findInShop(e,id)).click();assert.equal(e.get('.home-purchase-buy').disabled,true);assert.match(e.get('.home-purchase-buy').title,/暂未上架/);
      e.get('.home-purchase-panel').fire('submit');button(e,'取消','#homePurchaseLayer').click();
    }
    assert.equal(e.requests.length,before);assert.equal(JSON.stringify(e.profile),profile);assert.equal(e.state.inventory.length,0);
  }
});

test('the crystal and membership items remain preview-only in legacy mode even when a catalog offers their source price',async()=>{
  const {FURNITURE}=await catalog;
  const e=setup({furnitureCatalog:[...FURNITURE,...unconfirmed.map(([id,price])=>({id,name:id,price,currency:'coins',category:'decoration',width:100,height:100}))]});
  await e.open('shop');const before=e.requests.length;
  for(const [id] of unconfirmed){
    const card=await findInShop(e,id);assert.match(card.getAttribute('aria-label'),/仅预览/);card.click();assert.equal(e.get('.home-purchase-buy').disabled,true);
    e.get('.home-purchase-panel').fire('submit');button(e,'取消','#homePurchaseLayer').click();
  }
  assert.equal(e.requests.length,before);assert.equal(e.profile.coins,3000);assert.equal(e.state.inventory.length,0);
});

test('actual sixteen catalog placements keep square source cells inside their server bounds and flip on the furniture axis',async()=>{
  const {FURNITURE}=await catalog;
  const placements=confirmed.map(([itemId],index)=>({id:'decor-'+itemId,itemId,room:'mushroom1',x:200+index*10,y:400,rotation:index%2?180:0}));
  const e=setup({furnitureCatalog:FURNITURE,inventory:confirmed.map(([itemId])=>({itemId,owned:1,available:0})),placements});await e.enter();
  assert.equal(e.get('#homeFurniture').querySelectorAll('.home-furniture').length,confirmed.length);
  for(const [index,[id,,page,slot]] of confirmed.entries()){
    const item=FURNITURE.find(row=>row.id===id);assert.equal(item.width,['14376','14364'].includes(id)?118:100);assert.equal(item.height,item.width,'new placement dimensions are a local square reconstruction');
    const furniture=e.get('[data-placement-id="decor-'+id+'"]'),art=furniture.querySelector('.home-furniture-image');
    assert.ok(art.className.split(/\s+/).includes('home-furniture-atlas-placement'));assertSquareWithinPlacement(furniture,art);assertCell(art,page,slot);
    assert.equal(art.style.transform,index%2?'scaleX(-1)':'');assert.equal(art.style.left,'0px');assert.equal(art.style.top,'0px');
  }
  assert.equal(declarations('.home-furniture>.home-furniture-atlas-placement').right,'auto');assert.equal(declarations('.home-furniture-atlas').overflow,'hidden');
});

test('a rectangular future furniture frame contains a square cell without stretching or shifting its ground anchor',async()=>{
  const {FURNITURE}=await catalog;
  for(const [width,height] of [[100,160],[180,90]]){
    const e=setup({furnitureCatalog:FURNITURE.map(row=>row.id==='14387'?{...row,width,height}:row),placements:[{id:'wide-or-tall',itemId:'14387',room:'mushroom1',x:450,y:440,rotation:180}]});await e.enter();
    const furniture=e.get('.home-furniture'),art=furniture.querySelector('.home-furniture-image');assertSquareWithinPlacement(furniture,art);assertCell(art,1,1);assert.equal(art.style.transform,'scaleX(-1)');
  }
});

test('warehouse, gift and inbox use their own square atlas surfaces and retain the existing friend-gift gate',async()=>{
  const {FURNITURE}=await catalog,item=FURNITURE.find(row=>row.id==='14387');
  const e=setup({furnitureCatalog:FURNITURE,inventory:[{itemId:item.id,owned:2,available:2}]});await e.open();
  const warehouse=e.get('.home-furniture-atlas-warehouse');assert.ok(warehouse);assertCell(warehouse,1,1);
  const warehouseCss=declarations('.home-furniture-card .home-furniture-atlas-warehouse');assert.equal(warehouseCss.width,warehouseCss.height);assert.equal(warehouseCss.height,'87px');assert.equal(warehouseCss.top,'2px');assert.match(warehouseCss.left,/50%/);
  button(e,'送礼物').click();const gift=e.get('.home-gift-preview').querySelector('.home-furniture-atlas-gift');assert.ok(gift);assertCell(gift,1,1);
  const giftCss=declarations('.home-gift-preview .home-furniture-atlas-gift');assert.equal(giftCss.width,giftCss.height);assert.ok(parseFloat(giftCss.left)>=0&&parseFloat(giftCss.left)+parseFloat(giftCss.width)<=122);assert.ok(parseFloat(giftCss.top)+parseFloat(giftCss.height)<=105);
  const before=e.requests.length;e.get('.home-gift-panel').fire('submit');assert.equal(e.requests.length,before,'a new SKU cannot bypass friend selection');
  await e.friends([{account:'2020202',name:'好友'}]);e.get('.home-gift-recipient').click();e.get('.home-gift-panel').fire('submit');
  const send=e.requests.at(-1);assert.equal(send.url,'/api/home/gift');assert.equal(send.options.body.itemId,item.id);assert.equal(send.options.body.recipient,'2020202');assert.equal(send.options.body.quantity,1);
  e.ack(send,{home:{...e.state,inventory:[{itemId:item.id,owned:1,available:1}]},profile:{...e.profile,revision:2,inventory:{furniture:[[item.id,item.name,0,'Infinity']]}}});await settle();assert.equal(e.get('#homeGiftLayer'),null);
  e.api.close();await e.open('inbox');e.ack(e.requests.at(-1),{gifts:[{id:'new-atlas-gift',sender:{account:'2020202',name:'好友'},itemId:item.id,itemName:item.name,quantity:1,createdAt:1720000000000,readAt:null}]});await settle();
  const inbox=e.get('.home-inbox-gift').querySelector('.home-furniture-atlas-inbox');assert.ok(inbox);assertCell(inbox,1,1);
  const inboxCss=declarations('.home-inbox-gift>.home-furniture-atlas-inbox');assert.equal(inboxCss.width,inboxCss.height);assert.ok(parseFloat(inboxCss.left)+parseFloat(inboxCss.width)<=100);assert.ok(parseFloat(inboxCss.top)+parseFloat(inboxCss.height)<=88);
});

test('each new coin SKU participates in profile inventory signatures and fetches authoritative warehouse stock',async()=>{
  const {FURNITURE}=await catalog;
  for(const [id] of confirmed){
    const item=FURNITURE.find(row=>row.id===id),e=setup({furnitureCatalog:FURNITURE});await e.open();const before=e.requests.length;
    e.adopt({...e.profile,revision:2,inventory:{furniture:[[id,item.name,0,'Infinity']]}});await settle();assert.equal(e.requests.length,before+1);assert.equal(e.requests.at(-1).url,'/api/home');
    e.ack(e.requests.at(-1),{profile:e.profile,home:{...e.state,inventory:[{itemId:id,owned:1,available:1}]}});await settle();
    assert.equal(e.get('.home-preview-name').textContent,item.name);assert.equal(e.get('.home-preview-count').textContent,'可用 1 / 拥有 1');
    const after=e.requests.length;e.adopt({...e.profile,revision:3});await settle();assert.equal(e.requests.length,after,'same stock signature does not refetch');
  }
});
