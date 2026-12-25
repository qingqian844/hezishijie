const test=require('node:test');
const assert=require('node:assert/strict');
const {setup,makeFarm,settle,label,catalogue}=require('./farm-progress-harness.cjs');
const post=e=>e.requests.filter(request=>request.options?.method==='POST');
const inputQuantity=(e,value)=>{const input=e.get('.farm-purchase-input');input.value=String(value);input.emit('input');return input;};
const purchase=(e,name='草莓')=>{e.api.showMarket();label(e,'购买'+name+'种子').click();};
async function realCatalog(){return (await import('../server/life-catalog.mjs')).lifeCatalog();}

test('急速前进⑤ · 已种蜂巢先回田里，有种子选库存，没有才定位市场，全程不替玩家购买或操作田地',async()=>{
  const catalog=await realCatalog(),id='22000042';
  for(const mode of ['market','seeds','growing']){
    const e=setup({catalog}),farm=makeFarm();farm.level=6;farm.seeds={'22000002':1};
    if(mode!=='market')farm.seeds[id]=1;
    if(mode==='growing')Object.assign(farm.plots[0],{cropId:id,seedId:id,plantedAt:Date.now()});
    await e.load(farm);assert.ok(e.api.guideHoneycomb());
    if(mode==='market')assert.equal(e.get('.farm-market-target').dataset.crop,id);
    if(mode==='seeds')assert.equal(e.get('[data-crop="22000042"]').getAttribute('aria-pressed'),'true');
    if(mode==='growing')assert.equal(e.api.visible,false);
    assert.equal(post(e).length,0);
  }
});

test('ordinary potato uses its reference jar in market, purchase and owned seed stock without a purchase',async()=>{
  const catalog=await realCatalog(),e=setup({catalog}),farm=makeFarm();farm.level=9;farm.seeds={'22000003':2,'22000002':1};await e.load(farm);
  const potatoJar=node=>{const jar=node.querySelector('.farm-seed-jar');assert.equal(jar.style.backgroundImage,'url("/legacy/life/episode2/seed-potato-v1.png")');assert.equal(jar.style.backgroundSize,'contain');assert.equal(jar.style.backgroundPosition,'center');};
  e.api.showMarket();potatoJar(e.get('[data-crop="22000003"]'));assert.equal(e.get('.farm-market-title').textContent,'农贸市场');
  assert.equal(e.get('[data-crop="22000003"]').querySelector('.farm-market-price').textContent,'21 盒币');
  assert.equal(e.get('[data-crop="22000003"]').querySelector('.farm-market-growth').textContent,'15 分钟');
  assert.equal(e.get('[data-crop="22000002"]').querySelector('.farm-seed-jar').style.backgroundImage,'url("/legacy/life/episode2/seed-ordinary-strawberry-v1.png")');
  label(e,'购买土豆种子').click();potatoJar(e.get('.farm-purchase-dialog'));assert.equal(e.get('.farm-purchase-cost').textContent,'21');
  label(e,'返回农场市场').click();e.api.close();e.api.showDrawer('seeds');potatoJar(e.get('[data-crop="22000003"]'));
  assert.equal(e.get('[data-crop="22000003"]').querySelector('.farm-seed-count').textContent,'2');assert.equal(post(e).length,0);assert.equal(e.profile.coins,3000);
});

test('cotton and musicflower jars are shared by market, purchase and owned stock without changing catalog or submitting a trade',async()=>{
  const catalog=await realCatalog(),before=JSON.stringify(catalog),e=setup({catalog}),farm=makeFarm();farm.level=9;farm.seeds={'22000001':2,'22000050':3};await e.load(farm);
  for(const [id,key,count]of [['22000001','cotton',2],['22000050','musicflower',3]]){
    const row=catalog.seeds.find(seed=>seed.id===id),picture=node=>{
      const jar=node.querySelector('.farm-seed-jar');assert.equal(jar.style.backgroundImage,'url("/legacy/life/episode2/seed-ordinary-'+key+'-v1.png")');assert.equal(jar.style.backgroundSize,'contain');assert.equal(jar.style.backgroundPosition,'center');
    };
    e.api.showMarket();let card=e.get('[data-crop="'+id+'"]');while(!card&&!label(e,'下一页市场').disabled){label(e,'下一页市场').click();card=e.get('[data-crop="'+id+'"]');}assert.ok(card);picture(card);
    const page=e.get('.farm-market-pages').textContent;assert.equal(card.querySelector('.farm-market-price').textContent,row.seedPrice+' 盒币');assert.equal(card.querySelector('.farm-market-growth').textContent,Math.ceil(row.growthMs/60000)+' 分钟');
    card.click();picture(e.get('.farm-purchase-dialog'));assert.equal(e.get('.farm-purchase-cost').textContent,String(row.seedPrice));
    label(e,'返回农场市场').click();assert.equal(e.get('.farm-market-pages').textContent,page);e.api.close();e.api.showDrawer('seeds',null,id);const slot=e.get('[data-crop="'+id+'"]');picture(slot);assert.equal(slot.querySelector('.farm-seed-count').textContent,String(count));e.api.close();
  }
  assert.equal(JSON.stringify(catalog),before);assert.equal(post(e).length,0);assert.equal(e.profile.coins,3000);assert.deepEqual(farm.seeds,{'22000001':2,'22000050':3});
});

test('market hover follows source information bubble, preserves forecast uncertainty and clears stale panes',async()=>{
  const catalog=await realCatalog(),e=setup({catalog});await e.load({...makeFarm(),level:9});e.api.showMarket();
  const cotton=e.get('[data-crop="22000001"]'),potato=e.get('[data-crop="22000003"]'),cottonInfo=cotton.querySelector('.farm-market-info'),potatoInfo=potato.querySelector('.farm-market-info');
  assert.equal(cottonInfo.hidden,true);cotton.emit('pointerenter');assert.equal(cottonInfo.hidden,false);assert.match(cottonInfo.textContent,/预计产量：13/);assert.match(cottonInfo.textContent,/收获经验：2/);
  potato.emit('pointerenter');assert.equal(cottonInfo.hidden,true);assert.equal(potatoInfo.hidden,false);assert.match(potatoInfo.textContent,/成长时间：15分钟/);assert.match(potatoInfo.textContent,/预计产量：8/);
  potato.emit('pointerleave');assert.equal(potatoInfo.hidden,true);cotton.emit('focus');assert.equal(cottonInfo.hidden,false);cotton.emit('blur');assert.equal(cottonInfo.hidden,true);
  e.api.close();cotton.emit('pointerenter');assert.equal(cottonInfo.hidden,true);assert.equal(e.get('.farm-market-dialog'),null);assert.equal(post(e).length,0);
});

test('warehouse contains only real positive inventory, six slots per page, and no recorded quantities',async()=>{
  const catalog=await realCatalog(),farm=makeFarm(),rows=catalog.crops.slice(0,7);farm.level=9;
  farm.seeds=Object.fromEntries(rows.map((row,index)=>[row.id,index+1]));farm.seeds[catalog.crops[7].id]=0;farm.seeds.UNKNOWN=900;
  const e=setup({catalog});await e.load(farm);e.api.showDrawer();
  assert.equal(e.get('.farm-seed-grid').children.length,6);assert.equal(e.get('.farm-crop-pages').textContent,'◀1 / 2▶');
  assert.deepEqual(e.get('.farm-seed-grid').querySelectorAll('.farm-seed-count').map(node=>node.textContent),['1','2','3','4','5','6']);
  label(e,'下一页作物').click();assert.equal(e.get('.farm-crop-pages').textContent,'◀2 / 2▶');assert.equal(e.get('.farm-seed-grid').children.length,6);
  assert.equal(e.get('.farm-seed-grid').querySelectorAll('[data-crop]').length,1);assert.equal(e.get('.farm-seed-count').textContent,'7');assert.equal(label(e,'下一页作物').disabled,true);
  assert.equal(e.get('[data-crop="UNKNOWN"]'),null);assert.equal(post(e).length,0);
});

test('five warehouse tabs keep unimplemented background and reagent inventories genuinely empty',async()=>{
  const e=setup();await e.load({...makeFarm(),magicCrystals:75});e.api.showDrawer();
  assert.deepEqual(e.get('.farm-tabs').children.map(tab=>tab.textContent),['种子','收获物','农具','背景','合成剂']);
  for(const [tab,text]of [['背景','还没有农场背景'],['合成剂','还没有合成剂']]){label(e,tab).click();assert.equal(e.get('.farm-seed-grid').children.length,6);assert.equal(e.get('.farm-seed-count'),null);assert.equal(e.get('.farm-inventory-empty').textContent,text);}
  assert.equal(post(e).length,0);assert.equal(e.profile.coins,3000);
});

test('market displays 12 catalog slots, real source cotton/strawberry prices, and actual catalog page count',async()=>{
  const catalog=await realCatalog(),e=setup({catalog});await e.load({...makeFarm(),level:9});e.api.showMarket();
  assert.equal(e.get('.farm-drawer'),null);assert.equal(e.get('.farm-market-grid').children.length,12);
  assert.deepEqual(e.get('.farm-market-tabs').children.map(tab=>tab.textContent),['种子','背景','农具','合成剂']);
  const cotton=e.get('[data-crop="22000001"]'),strawberry=e.get('[data-crop="22000002"]');
  assert.equal(cotton.querySelector('.farm-market-price').textContent,'12 盒币');assert.equal(cotton.querySelector('.farm-market-growth').textContent,'3 分钟');
  assert.equal(strawberry.querySelector('.farm-market-price').textContent,'16 盒币');assert.equal(strawberry.querySelector('.farm-market-growth').textContent,'9 分钟');
  for(let n=0;n<3;n++)label(e,'下一页市场').click();assert.equal(e.get('.farm-market-pages').textContent,'◀4 / 5▶');assert.equal(label(e,'下一页市场').disabled,false);
  label(e,'更多种子').click();
  const research=label(e,'购买汽车嘟嘟种子');assert.equal(research.disabled,false);assert.equal(research.getAttribute('aria-disabled'),'true');research.click();assert.equal(e.get('.farm-purchase-input'),null);assert.equal(e.get('.farm-market-grid').children.length,12);assert.equal(post(e).length,0);
});

test('market rejects level-gated and research-only crops without starting a purchase',async()=>{
  const e=setup();await e.load();e.api.showMarket();label(e,'购买棉花种子').click();assert.equal(e.get('.farm-purchase-input'),null);assert.equal(post(e).length,0);
  const catalog=await realCatalog(),other=setup({catalog});await other.load({...makeFarm(),level:9});other.api.showMarket();for(let n=0;n<3;n++)label(other,'下一页市场').click();label(other,'更多种子').click();label(other,'购买汽车嘟嘟种子').click();assert.equal(other.get('.farm-purchase-input'),null);assert.equal(post(other).length,0);
});

test('selecting a product and cancelling cannot purchase or copy market items into stock',async()=>{
  const e=setup(),farm=await e.load();purchase(e);assert.equal(e.get('.farm-purchase-cost').textContent,'12');
  inputQuantity(e,4);assert.equal(e.get('.farm-purchase-cost').textContent,'48');assert.equal(post(e).length,0);
  label(e,'返回农场市场').click();assert.ok(e.get('.farm-market-dialog'));assert.equal(farm.seeds['22000002'],undefined);assert.equal(e.profile.coins,3000);assert.equal(post(e).length,0);
});

test('purchase quantity is integer 1..99 and actual wallet gates the confirmed total',async()=>{
  const e=setup();await e.load();purchase(e);
  for(const quantity of ['',0,-1,1.5,'1e2','02',100,'999999999999999999']){inputQuantity(e,quantity);assert.equal(label(e,'确认购买草莓种子').disabled,true);label(e,'确认购买草莓种子').click();}
  e.setProfile({...e.profile,coins:24,revision:2});inputQuantity(e,3);assert.equal(e.get('.farm-purchase-cost').textContent,'36');assert.equal(label(e,'确认购买草莓种子').disabled,true);
  inputQuantity(e,2);assert.equal(label(e,'确认购买草莓种子').disabled,false);assert.equal(post(e).length,0);
  label(e,'确认购买草莓种子').click();assert.deepEqual(JSON.parse(JSON.stringify(post(e)[0].options.body)),{action:'buy',cropId:'22000002',quantity:2});assert.equal(e.profile.coins,24);
});

test('purchase opens acknowledged inventory on the purchased crop page and remembers a selected empty plot',async()=>{
  const catalog=await realCatalog(),e=setup({catalog}),farm=makeFarm(),rows=catalog.crops.slice(0,7),row=rows[6];farm.level=11;
  farm.seeds=Object.fromEntries(rows.slice(0,6).map(item=>[item.id,1]));await e.load(farm);e.get('[data-plot="2"]').click();label(e,'打开农场市场').click();for(let i=0;i<3;i++)label(e,'下一页市场').click();label(e,'购买'+row.name+'种子').click();inputQuantity(e,4);label(e,'确认购买'+row.name+'种子').click();
  assert.equal(farm.seeds[row.id],undefined);e.ack(post(e)[0],{...farm,seeds:{...farm.seeds,[row.id]:4}},{purchase:{cropId:row.id,quantity:4,cost:row.seedPrice*4},profile:{...e.profile,coins:3000-row.seedPrice*4}});await settle();
  label(e,'去农场仓库').click();
  assert.equal(e.get('.farm-crop-pages').textContent,'◀2 / 2▶');assert.equal(e.get('[data-crop="'+row.id+'"]').getAttribute('aria-pressed'),'true');assert.equal(e.get('.farm-sow-hint').textContent,'第3块田地');assert.equal(e.get('.farm-seed-count').textContent,'4');
});

test('unchanged market reads retain focus; purchase refreshes preserve even an unfinished input while updating funds',async()=>{
  const e=setup(),farm=await e.load();e.api.showMarket();const original=label(e,'购买草莓种子');original.focus();e.api.refresh();await settle();e.ack(e.requests.at(-1),farm);await settle();assert.equal(label(e,'购买草莓种子'),original);assert.equal(e.document.activeElement,original);
  original.click();const input=inputQuantity(e,'1.');input.focus();e.api.refresh();await settle();e.ack(e.requests.at(-1),farm);await settle();assert.equal(e.get('.farm-purchase-input'),input);assert.equal(input.value,'1.');assert.equal(e.document.activeElement,input);assert.equal(label(e,'确认购买草莓种子').disabled,true);
  inputQuantity(e,2);e.setProfile({...e.profile,coins:12,revision:2});assert.equal(e.get('.farm-purchase-input'),input);assert.equal(input.value,'2');assert.equal(e.get('.farm-purchase-balance').textContent,'盒币：12');assert.equal(label(e,'确认购买草莓种子').disabled,true);assert.equal(post(e).length,0);
});

test('detached market buy, tab, modal close and Escape handlers cannot act on a replacement window',async()=>{
  const e=setup();await e.load();e.api.showMarket();const oldModal=e.get('#farmModal'),oldBuy=label(e,'购买草莓种子'),oldTab=label(e,'背景'),oldClose=label(e,'关闭');e.api.close();e.api.showMarket();const current=e.get('#farmModal');
  oldBuy.click();oldTab.click();oldClose.click();oldModal.emit('keydown',{key:'Escape'});assert.equal(e.get('#farmModal'),current);assert.ok(e.get('.farm-market-grid'));assert.equal(e.get('.farm-purchase-input'),null);assert.equal(post(e).length,0);
});

test('detached purchase confirmation and input cannot buy for a new modal or account',async()=>{
  const e=setup(),farm=await e.load();purchase(e);const oldConfirm=label(e,'确认购买草莓种子'),oldInput=e.get('.farm-purchase-input');e.api.close();purchase(e);inputQuantity(e,3);oldInput.value='99';oldInput.emit('input');oldConfirm.click();assert.equal(post(e).length,0);assert.equal(e.get('.farm-purchase-input').value,'3');
  e.setProfile({account:'TEST-NEW',name:'新盒子',coins:4000,revision:1,scene:'farm'});await settle();e.ack(e.requests.at(-1),{...farm,owner:{account:'TEST-NEW',name:'新盒子'}});await settle();oldConfirm.click();assert.equal(post(e).length,0);assert.equal(e.profile.coins,4000);
});

test('detached warehouse sell, tabs, paging and close controls cannot touch a replacement owner inventory',async()=>{
  const e=setup(),farm={...makeFarm(),produce:{'22000002':8}};await e.load(farm);e.api.showDrawer('produce');const oldSell=label(e,'草莓，数量 8'),oldTab=label(e,'背景'),oldClose=label(e,'收起农场仓库');
  e.setProfile({account:'TEST-NEW',name:'新盒子',coins:4000,revision:1,scene:'farm'});await settle();e.ack(e.requests.at(-1),{...farm,owner:{account:'TEST-NEW',name:'新盒子'},produce:{'22000002':2}});await settle();e.api.showDrawer('produce');const current=e.get('.farm-drawer');
  oldSell.click();oldTab.click();oldClose.click();assert.equal(e.get('.farm-drawer'),current);assert.equal(e.get('.farm-seed-count').textContent,'2');assert.equal(post(e).length,0);
});

test('quantity purchase cannot double-submit and late account/owner results cannot adopt another wallet',async()=>{
  const e=setup(),farm=await e.load();purchase(e);inputQuantity(e,4);const confirm=label(e,'确认购买草莓种子');confirm.click();confirm.click();assert.equal(post(e).length,1);assert.equal(e.get('.farm-purchase-input').disabled,true);
  e.api.setOwner('REAL-FRIEND');e.ack(post(e)[0],{...farm,seeds:{'22000002':4}},{profile:{...e.profile,coins:2952,revision:2}});await settle();assert.equal(e.profile.coins,3000);assert.equal(e.get('#farmModal'),null);assert.equal(e.requests.at(-1).url,'/api/farm?owner=REAL-FRIEND');
});

test('market tools use the real water confirmation; unavailable categories never invent products',async()=>{
  const catalog={...catalogue,rules:{...catalogue.rules,waterPurchase:{unitPrice:100,maxWater:12}}},e=setup({catalog});await e.load();e.api.showMarket();label(e,'背景').click();assert.equal(e.get('.farm-market-empty').textContent,'农场背景暂未开放');assert.equal(e.get('.farm-market-grid'),null);
  label(e,'合成剂').click();assert.equal(e.get('.farm-market-empty').textContent,'合成剂暂未开放');label(e,'农具').click();label(e,'购买清水').click();assert.ok(e.get('.farm-water-dialog'));assert.equal(e.get('.farm-market-dialog'),null);assert.equal(post(e).length,0);
});

test('lucky square entry closes farm windows and is denied for visitors, pending purchases and departed scenes',async()=>{
  const e=setup(),farm=await e.load(),calls={open:0,close:0};e.context.BoxFarmFlip={open(){calls.open++;},close(){calls.close++;}};
  e.api.showDrawer();label(e,'幸运格子').click();assert.equal(calls.open,1);assert.equal(e.api.visible,false);assert.ok(e.ui.stops>0&&e.ui.guideClose>0&&e.ui.deliveryClose>0);assert.ok(calls.close>0);
  purchase(e);label(e,'确认购买草莓种子').click();label(e,'幸运格子').click();assert.equal(calls.open,1);e.ack(post(e)[0],{...farm,seeds:{'22000002':1}});await settle();
  e.api.setOwner('REAL-FRIEND');await settle();e.ack(e.requests.at(-1),{...farm,owner:{account:'REAL-FRIEND',name:'实际好友'}},{readOnly:true});await settle();assert.equal(e.api.handleHotspot('farmFlip'),true);label(e,'幸运格子').click();assert.equal(calls.open,1);assert.equal(e.api.showMarket(),false);
  const oldButton=label(e,'幸运格子');e.scene('home');oldButton.click();assert.equal(calls.open,1);assert.equal(e.api.handleHotspot('farmFlip'),false);
});


// Source purchase-window anatomy changes presentation only. The unchanged
// shared harness executes the full production farm and queues real handlers.
test('source four-row purchase form keeps real ordinary and multi seed names, jars, growth and dynamic price',async()=>{
  const catalog=await realCatalog();
  for(const [id,jar] of [
    ['22000003','/legacy/life/episode2/seed-potato-v1.png'],
    ['22000012','/legacy/life/episode2/seed-ordinary-bamboo-v1.png'],
    ['seed-e2-potato-multi','/legacy/life/episode2/seed-multi-potato-v1.png']
  ]){
    const row=catalog.seeds.find(seed=>seed.id===id),e=setup({catalog});assert.ok(row);await e.load({...makeFarm(),level:9});e.api.showMarket();
    let card=e.get('[data-crop="'+id+'"]');while(!card&&!label(e,'下一页市场').disabled){label(e,'下一页市场').click();card=e.get('[data-crop="'+id+'"]');}assert.ok(card);card.click();
    const dialog=e.get('.farm-purchase-dialog'),rows=dialog.querySelector('.farm-purchase-detail').querySelectorAll('.farm-purchase-row');
    assert.equal(rows.length,4);assert.equal(e.get('.farm-purchase-name').textContent,row.name+'种子');assert.equal(e.get('.farm-purchase-growth').textContent,row.growthMs/60000+' 分钟');
    assert.equal(rows[0].querySelector('.farm-purchase-name'),e.get('.farm-purchase-name'));assert.equal(rows[1].querySelector('.farm-purchase-growth'),e.get('.farm-purchase-growth'));
    const input=e.get('.farm-purchase-input');assert.equal(rows[2].querySelector('.farm-purchase-input'),input);assert.equal(input.value,'1');assert.equal(dialog.querySelectorAll('.farm-purchase-input').length,1);
    assert.equal(rows[3].querySelector('.farm-purchase-cost'),e.get('.farm-purchase-cost'));assert.equal(e.get('.farm-purchase-cost').textContent,String(row.seedPrice));
    assert.equal(dialog.querySelector('.farm-seed-jar').style.backgroundImage,'url("'+jar+'")');assert.equal(e.get('.farm-purchase-balance').textContent,'盒币：3000');
    inputQuantity(e,2);assert.equal(e.get('.farm-purchase-cost').textContent,String(row.seedPrice*2));assert.equal(e.profile.coins,3000);assert.equal(post(e).length,0);
    label(e,'返回农场市场').click();assert.ok(e.get('.farm-market-dialog'));assert.equal(post(e).length,0);
  }
});

test('relocated purchase quantity retains focus boundaries, Enter single commit and cancel/close stale-input guards',async()=>{
  const e=setup(),farm=await e.load();purchase(e);const modal=e.get('#farmModal'),panel=e.get('.farm-purchase-dialog'),input=e.get('.farm-purchase-input');
  assert.equal(e.get('.farm-purchase-growth').textContent,'45秒','non-minute fixture duration still uses existing timeText');
  assert.equal(panel.querySelector('.farm-purchase-detail').querySelectorAll('.farm-purchase-row')[2].querySelector('.farm-purchase-input'),input);
  const controls=panel.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)');assert.ok(controls.includes(input));assert.equal(e.document.activeElement,panel);
  controls.at(-1).focus();modal.emit('keydown',{key:'Tab'});assert.equal(e.document.activeElement,controls[0]);modal.emit('keydown',{key:'Tab',shiftKey:true});assert.equal(e.document.activeElement,controls.at(-1));
  label(e,'增加购买种子数量').click();assert.equal(input.value,'2');label(e,'减少购买种子数量').click();assert.equal(input.value,'1');inputQuantity(e,2);input.focus();input.emit('keydown',{key:'Enter'});
  assert.equal(post(e).length,1);assert.deepEqual(JSON.parse(JSON.stringify(post(e)[0].options.body)),{action:'buy',cropId:'22000002',quantity:2});assert.equal(post(e)[0].options.adoptProfile,false);
  assert.equal(e.profile.coins,3000);assert.equal(input.disabled,true);assert.equal(label(e,'确认购买草莓种子').disabled,true);const cancel=label(e,'返回农场市场');assert.equal(cancel.disabled,true);cancel.click();input.emit('keydown',{key:'Enter'});assert.equal(post(e).length,1);assert.equal(e.get('#farmModal'),modal);
  label(e,'关闭').click();assert.equal(e.get('#farmModal'),null);e.ack(post(e)[0],{...farm,seeds:{'22000002':2}},{profile:{...e.profile,coins:2976,revision:2}});await settle();
  assert.equal(e.profile.coins,2976);assert.equal(e.get('#farmModal'),null);assert.equal(e.get('.farm-drawer'),null,'committed ACK does not reopen explicitly closed stock');
  purchase(e);const current=inputQuantity(e,3);input.value='99';input.emit('input');input.emit('keydown',{key:'Enter'});assert.equal(e.get('.farm-purchase-input'),current);assert.equal(current.value,'3');assert.equal(e.get('.farm-purchase-cost').textContent,'36');assert.equal(post(e).length,1);
  label(e,'返回农场市场').click();assert.ok(e.get('.farm-market-dialog'));assert.equal(post(e).length,1);purchase(e);e.get('#farmModal').emit('keydown',{key:'Escape'});assert.equal(e.get('#farmModal'),null);assert.equal(post(e).length,1);
});

test('purchase keeps the actual catalog page as an inert backdrop with no stale market actions',async()=>{
  const e=setup();await e.load();e.api.showMarket();
  const oldMarket=e.get('#farmModal'),oldBuy=label(e,'购买草莓种子'),oldClose=label(e,'关闭'),oldTab=label(e,'背景');
  oldBuy.click();const current=e.get('#farmModal'),backdrop=e.get('#farmMarketBackdrop');
  assert.equal(backdrop,oldMarket);assert.notEqual(current,backdrop);
  assert.equal(backdrop.getAttribute('aria-hidden'),'true');assert.equal(backdrop.getAttribute('inert'),'');
  assert.ok(backdrop.querySelector('.farm-market-grid'));assert.ok(current.querySelector('.farm-purchase-dialog'));
  oldBuy.click();oldClose.click();oldTab.click();oldMarket.emit('keydown',{key:'Escape'});
  assert.equal(e.get('#farmModal'),current);assert.equal(e.get('#farmMarketBackdrop'),backdrop);assert.equal(post(e).length,0);
  const controls=current.querySelector('.farm-purchase-dialog').querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)');
  assert.equal(controls.includes(oldBuy),false);controls.at(-1).focus();current.emit('keydown',{key:'Tab'});assert.equal(e.document.activeElement,controls[0]);
  label(e,'返回农场市场').click();assert.equal(e.get('#farmMarketBackdrop'),null);assert.ok(e.get('#farmModal').querySelector('.farm-market-grid'));
});

test('purchase backdrop is removed on successful commit, explicit close, scene and account change',async()=>{
  for(const action of ['commit','close','scene','account']){
    const e=setup(),farm=await e.load();purchase(e);assert.ok(e.get('#farmMarketBackdrop'));
    if(action==='commit'){label(e,'确认购买草莓种子').click();e.ack(post(e)[0],{...farm,seeds:{'22000002':1}},{profile:{...e.profile,coins:2988,revision:2}});await settle();assert.ok(e.get('.farm-drawer'));}
    else if(action==='close')label(e,'关闭').click();
    else if(action==='scene')e.scene('home');
    else e.setProfile({account:'BACKDROP-NEW',name:'新盒子',coins:4000,revision:1,scene:'farm'});
    assert.equal(e.get('#farmMarketBackdrop'),null);assert.equal(e.get('#farmModal'),null);
  }
});

test('a matching purchase returns to the original market page; polling, duplicate clicks and stale controls cannot re-order',async()=>{
  for(const action of ['okay','escape','close']){
    const catalog=await realCatalog(),e=setup({catalog}),farm={...makeFarm(),level:5};
    await e.load(farm);
    const seedId='seed-e2-potato-multi',cropId='22000003';
    e.api.showMarket(seedId);
    label(e,'购买多产土豆种子').click();inputQuantity(e,2);
    const order=e.get('.farm-purchase-confirm');
    order.click();order.click();
    assert.equal(post(e).length,1);assert.equal(e.get('.farm-seed-receipt'),null);
    const after={...farm,seeds:{[seedId]:2}},profile={...e.profile,coins:2804,revision:2};
    e.ack(post(e)[0],after,{purchase:{cropId,seedId,quantity:2,cost:196},profile});await settle();
    const receipt=e.get('.farm-seed-receipt'),ok=label(e,'知道了'),use=label(e,'去农场仓库');
    assert.ok(receipt);assert.equal(e.document.activeElement,ok);
    assert.equal(receipt.querySelector('.farm-bought-count').textContent,'×2');
    assert.equal(receipt.querySelector('.farm-bought-message').textContent,'已经放入农场仓库！');
    assert.match(receipt.querySelector('.farm-seed-jar').style.backgroundImage,/multi-potato/);
    assert.equal(e.get('#farmMarketBackdrop').querySelector('.farm-market-coin-balance').textContent,'2804');
    assert.equal(e.get('.farm-drawer'),null);
    e.api.refresh();await settle();e.ack(e.requests.at(-1),after,{profile});await settle();
    assert.equal(e.get('.farm-seed-receipt'),receipt);
    if(action==='escape')e.get('#farmModal').emit('keydown',{key:'Escape'});
    else if(action==='close')receipt.querySelector('.farm-close').click();
    else ok.click();
    use.click();ok.click();order.click();
    assert.equal(e.get('#farmMarketBackdrop'),null);assert.equal(e.get('.farm-seed-receipt'),null);
    assert.equal(e.get('.farm-market-pages').textContent,'◀2 / 5▶');
    assert.equal(e.get('.farm-drawer'),null);assert.equal(post(e).length,1);
  }
});

test('ordinary receipt cannot falsely announce a mismatched jar, price, owner, quantity or missing stock',async()=>{
  const catalog=await realCatalog(),id='22000003';
  for(const mutate of [d=>d.purchase.cost++,d=>d.purchase.quantity++,d=>d.purchase.seedId='seed-e2-potato-multi',
    d=>d.purchase.cropId='22000002',d=>delete d.purchase,d=>delete d.farm.seeds[id],d=>d.readOnly=true,d=>d.profile.account='other']){
    const e=setup({catalog}),farm={...makeFarm(),level:5};
    await e.load(farm);purchase(e,'土豆');e.get('.farm-purchase-confirm').click();
    const reply={farm:{...farm,seeds:{[id]:1}},profile:{...e.profile,coins:2979,revision:2},purchase:{cropId:id,cost:21,quantity:1}};
    mutate(reply);e.ack(post(e)[0],reply.farm,reply);await settle();
    assert.equal(e.profile.coins,3000);assert.equal(e.get('.farm-seed-receipt'),null);
    assert.match(e.get('.farm-purchase-error').textContent,/回执/);assert.equal(post(e).length,1);
  }
});
