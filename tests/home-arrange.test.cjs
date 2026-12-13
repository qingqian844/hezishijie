const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setup,button,settle,shopCard}=require('./helpers/home-client-fixture.cjs');

async function room(extra={}){
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  const {rules,themes,furniture}=lifeCatalog();
  const e=setup({
    rules,furnitureCatalog:furniture,themeCatalog:themes,initialScene:'mushroom1',
    inventory:[{itemId:'14369',owned:1,available:1}],
    themeInventory:[{themeId:'local-ocean',id:'ocean-a',status:'owned',remainingMs:2000,expiresAt:2000000000000}],...extra
  });
  await e.open();return e;
}
const json=value=>JSON.parse(JSON.stringify(value));
test('the blue handle folds the drawer without a request and keeps the room isolated until exit',async()=>{
  const e=await room(),count=e.requests.length;
  const body=e.context.document.body;
  assert.match(body.className,/home-arranging/);
  const drawer=e.get('.home-drawer-toggle');
  assert.equal(drawer.getAttribute('aria-expanded'),'true');
  drawer.click();assert.equal(drawer.getAttribute('aria-expanded'),'false');
  assert.match(e.get('#homeLayer').className,/home-drawer-folded/);
  assert.equal(e.get('.home-furniture-grid').inert,true);
  drawer.click();assert.equal(e.get('.home-furniture-grid').inert,false);
  assert.equal(e.requests.length,count);
  e.api.close();assert.doesNotMatch(body.className,/home-arranging/);
  assert.equal(e.get('#homeLayer'),null);
  const yard=await room({initialScene:'home'});assert.equal(yard.get('.home-drawer-toggle'),null);
  shopCard(yard,'14369').click();assert.equal(yard.get('#homeDrop'),null);
});

test('choosing the candle previews and clamps its foot, then commits one exact scaled coordinate and waits for a real placement',async()=>{
  const e=await room(),count=e.requests.length;
  const map=e.get('#mapContainer');
  map.getBoundingClientRect=()=>({left:50,top:24,width:512,height:315});
  const card=shopCard(e,'14369');
  assert.match(card.querySelector('.home-stock-hint').textContent,/蜡烛地灯.*可用 1/);
  card.click();
  const surface=e.get('#homeDrop'),ghost=surface.querySelector('.home-drop-ghost');
  assert.equal(e.get('.home-drawer-toggle').getAttribute('aria-expanded'),'false');
  assert.equal(e.requests.length,count);assert.deepEqual(e.state.placements,[]);
  surface.fire('pointermove',{clientX:64,clientY:22});
  assert.equal(ghost.style.left,'80px');assert.equal(ghost.style.top,'260px');
  surface.fire('pointermove',{clientX:350,clientY:236});
  assert.equal(ghost.style.left,'600px');assert.equal(ghost.style.top,'424px');
  assert.equal(e.requests.length,count);
  surface.fire('click',{clientX:305,clientY:273,detail:1});surface.fire('click',{clientX:312,clientY:286,detail:1});
  e.key(surface,'Enter');
  assert.equal(e.requests.length,count+1);
  const req=e.requests.at(-1),point={itemId:'14369',x:510,y:498,rotation:0,room:'mushroom1'};
  assert.deepEqual(json(req.options.body),{action:'place',...point});
  assert.equal(e.get('[data-placement-id]'),null);
  const placement={...point,id:'new'};
  e.ack(req,{placement,home:{...e.state,placements:[placement],inventory:[{itemId:'14369',owned:1,available:0}]}});
  await settle();
  assert.equal(e.get('#homeDrop'),null);assert.ok(e.get('#homeLayer'));
  assert.equal(e.get('[data-placement-id="new"]').style.top,'498px');
  e.get('.home-drawer-toggle').click();shopCard(e,'14369').click();
  assert.equal(e.get('#homeDrop'),null);
  assert.equal(button(e,'摆放').disabled,true);
});

test('escape, drawer handle, explicit cancel, context menu, stale item and room change discard a preview without spending stock',async()=>{
  for(const type of ['esc','handle','cancel','menu','scene','sync']){
    const e=await room(),count=e.requests.length;shopCard(e,'14369').click();
    const stale=e.get('#homeDrop');
    if(type==='esc')e.key(stale,'Escape');
    if(type==='handle')e.get('.home-drawer-toggle').click();
    if(type==='cancel')e.get('.home-drop-cancel').click();
    if(type==='menu')stale.fire('contextmenu');
    if(type==='scene')e.api.sceneChanged('home');
    if(type==='sync'){
      const task=e.api.refresh();e.ack(e.requests.at(-1),{home:{...e.state,inventory:[]}});await task;
    }
    stale.fire('click',{detail:1,clientX:326,clientY:512});
    assert.equal(e.get('#homeDrop'),null,type);assert.equal(e.requests.length,count+(type==='sync'?1:0));
    assert.equal(e.requests.filter(r=>r.options?.body?.action==='place').length,0);
    if(type!=='scene')assert.equal(e.get('.home-drawer-toggle').getAttribute('aria-expanded'),'true');
  }
});

test('keyboard preview and a failed save restore an editable drawer without phantom furniture',async()=>{
  const e=await room();shopCard(e,'14369').click();
  const ghost=e.get('#homeDrop');
  e.key(ghost,'ArrowRight',{shiftKey:true});e.key(ghost,'ArrowUp');e.key(ghost,'Enter');
  const req=e.requests.at(-1);
  assert.deepEqual(json(req.options.body),{action:'place',itemId:'14369',x:375,y:452,rotation:0,room:'mushroom1'});
  req.reject(Error('这个房间的家具数量已达到上限'));await settle();
  assert.equal(e.get('#homeDrop'),null);assert.equal(e.get('[data-placement-id]'),null);
  assert.match(e.get('.home-status').textContent,/达到上限/);assert.equal(e.get('.home-drawer-toggle').getAttribute('aria-expanded'),'true');
  assert.equal(button(e,'摆放').disabled,false);
});

test('wallpaper preview routes to a specific instance, never a purchase or place, and expires safely',async()=>{
  const e=await room(),before=e.requests.length;shopCard(e,'local-ocean').click();
  assert.ok(e.get('.home-drop-wall'));assert.equal(e.requests.length,before);
  e.get('.home-drop-ok').click();
  const req=e.requests.at(-1);
  assert.deepEqual(json(req.options.body),{action:'equipTheme',instanceId:'ocean-a',room:'mushroom1'});
  const active={...e.state.themeInventory[0],sceneImage:'/legacy/UI/music-week/ocean.svg'};
  e.ack(req,{home:{...e.state,activeThemes:{mushroom1:active}}});await settle();
  assert.equal(e.api.activeTheme.id,'ocean-a');assert.equal(e.get('#homeDrop'),null);
  e.get('.home-drawer-toggle').click();shopCard(e,'local-ocean').click();
  assert.equal(e.get('#homeDrop'),null);assert.ok(button(e,'取消使用'));
  const expired=await room({themeInventory:[{themeId:'local-ocean',id:'ocean-b',status:'expired',remainingMs:0,expiresAt:1900000000000}]});
  const n=expired.requests.length;shopCard(expired,'local-ocean').click();
  assert.ok(expired.get('.home-renew-panel'));assert.equal(expired.get('#homeDrop'),null);
  assert.equal(expired.get('.home-purchase-price').textContent,'720 盒币');
  expired.get('.home-renew-close').click();assert.equal(expired.get('#homePurchaseLayer'),null);
  assert.equal(expired.requests.length,n);
});

test('a room change before the placement reply cannot reopen the editor or select foreign furniture',async()=>{
  const e=await room();shopCard(e,'14369').click();
  e.get('.home-drop-ok').click();const req=e.requests.at(-1);
  e.api.sceneChanged('1');
  const placement={...req.options.body,id:'old-room'};
  e.ack(req,{placement,home:{...e.state,placements:[placement]}});await settle();
  assert.equal(e.get('#homeDrop'),null);assert.equal(e.get('#homeFurnitureControls'),null);
  assert.equal(e.get('[data-placement-id]'),null);assert.equal(e.get('#homeLayer'),null);
  assert.doesNotMatch(e.context.document.body.className,/home-arranging/);
});

test('drawer categories follow stock rather than the shop, including the old item without a category',async()=>{
  const e=await room({inventory:['14395','14026','14369','14387','14017','14020','14065'].map(itemId=>({itemId,owned:1,available:1}))});
  const select=name=>{button(e,name).click();return e.get('.home-furniture-grid').querySelectorAll('.home-furniture-card').map(r=>r.dataset.itemId);};
  assert.deepEqual(select('桌椅'),['14026','14395']);
  assert.deepEqual(select('床'),['14017']);assert.deepEqual(select('柜子'),['14020']);
  assert.deepEqual(select('装饰'),['14387']);assert.deepEqual(select('其他'),['14065']);
  assert.deepEqual(select('灯具'),['14369']);assert.deepEqual(select('墙面'),['local-ocean']);
  assert.deepEqual(select('已摆放'),[]);assert.equal(select('可用').length,6);
  assert.equal(select('全部')[0],'local-ocean');assert.equal(e.requests.length,2);
});

test('room tools and album route each color of card to the actual warehouse and shop without a purchase',async()=>{
  const e=await room();e.api.close();
  const buttons=()=>e.get('#homeRoomTools').querySelectorAll('button').map(row=>row.title);
  assert.deepEqual(buttons(),['地图','家居店','图鉴','仓库','礼物箱']);
  e.get('.home-tool-album').click();e.ack(e.requests.at(-1),{home:e.state});await settle();
  assert.match(e.get('.home-album-count').textContent,/2 \/ 115/);
  button(e,'已拥有','#homeAlbum').click();
  const owned=e.get('.home-album-items').querySelectorAll('.home-album-card');
  assert.deepEqual(owned.map(card=>card.dataset.itemId),['local-ocean','14369']);
  owned[1].click();e.ack(e.requests.at(-1),{home:e.state});await settle();
  assert.match(shopCard(e,'14369').className,/home-highlight/);
  assert.equal(e.get('#homeDrop'),null);e.api.close();
  e.get('.home-tool-album').click();e.ack(e.requests.at(-1),{home:e.state});await settle();
  button(e,'未拥有','#homeAlbum').click();
  e.get('.home-album-items').querySelector('[data-item-id="local-spring"]').click();
  e.ack(e.requests.at(-1),{home:e.state});await settle();
  assert.ok(e.get('.home-shop-grid'));assert.match(shopCard(e,'local-spring').className,/home-highlight/);
  assert.equal(e.requests.filter(r=>r.options?.body).length,0);
  e.api.sceneChanged('home');
  assert.deepEqual(buttons(),['礼物箱']);e.api.sceneChanged('1');
  assert.equal(e.get('#homeRoomTools'),null);
});

test('room lock is owner-only, not speculative, and a failed toggle keeps the previous state',async()=>{
  const e=await room();e.api.close();const task=e.api.refresh();
  e.ack(e.requests.at(-1),{home:{...e.state,roomsLocked:false}});await task;
  const lock=e.get('.home-tool-lock');assert.equal(lock.getAttribute('aria-pressed'),'false');
  const count=e.requests.length;lock.click();lock.click();
  assert.equal(e.requests.length,count+1);assert.equal(lock.getAttribute('aria-pressed'),'false');
  const req=e.requests.at(-1);assert.deepEqual(json(req.options.body),{action:'lockRooms',locked:true});
  e.ack(req,{home:{...e.state,roomsLocked:true}});await settle();
  const unlock=e.get('.home-tool-lock');assert.equal(unlock.getAttribute('aria-pressed'),'true');
  unlock.click();e.requests.at(-1).reject(Error('请求失败'));await settle();
  assert.equal(e.get('.home-tool-lock').getAttribute('aria-pressed'),'true');
  e.api.setOwner('1000002');assert.equal(e.get('#homeRoomTools'),null);
  const home={...e.state,owner:{account:'1000002',name:'房主'},roomsLocked:false};
  e.ack(e.requests.at(-1),{home});await settle();assert.equal(e.get('#homeRoomTools'),null);
  const before=e.requests.length;
  const event={scene:'mushroom1',owner:'1000002'};
  e.api.onRoomUpdate({...event,owner:'1000003'});e.api.onRoomUpdate({...event,scene:'garden1'});
  assert.equal([...e.timers.values()].filter(t=>t.delay===120).length,0);
  e.api.onRoomUpdate(event);e.api.onRoomUpdate(event);
  const updates=[...e.timers].filter(([,t])=>t.delay===120);assert.equal(updates.length,1);
  e.fireTimer(updates[0][0]);assert.equal(e.requests.length,before+1);
  assert.equal(e.requests.at(-1).url,'/api/home?owner=1000002');
  const placement={itemId:'14369',id:'lamp',x:483,y:428,room:'mushroom1',rotation:0};
  e.ack(e.requests.at(-1),{home:{...home,placements:[placement]}});await settle();
  assert.equal(e.get('.home-furniture').dataset.placementId,'lamp');
  e.api.onRoomUpdate(event);e.api.sceneChanged('farm');assert.equal(e.get('#homeFurniture'),null);
  assert.equal([...e.timers.values()].filter(t=>t.delay===120).length,0);
});

test('a single Escape on renewal stops the global handler, preserving the underlying inventory',async()=>{
  const e=await room(),before=e.requests.length;
  button(e,'续期蓝色海洋').click();
  let stopped=false;
  e.key(e.get('.home-renew-panel'),'Escape',{stopImmediatePropagation(){stopped=true;}});
  assert.equal(stopped,true);assert.equal(e.get('#homePurchaseLayer'),null);
  assert.equal(e.get('.home-drawer-toggle').getAttribute('aria-expanded'),'true');
  assert.equal(e.requests.length,before);
});

test('a slow album read cannot reopen a panel dismissed before the response',async()=>{
  const e=await room();e.api.close();e.get('.home-tool-album').click();
  e.api.close();e.ack(e.requests.at(-1),{home:e.state});await settle();
  assert.equal(e.get('#homeAlbum'),null);assert.equal(e.api.visible,false);
});

test('default passage follows actual room links, skips themed walls and preserves the final chain',async()=>{
  const e=await room(),body=e.context.document.body;
  assert.match(body.className,/home-open-passage/);
  const task=e.api.refresh();
  const ocean={...e.state.themeInventory[0],sceneImage:'/legacy/UI/music-week/ocean.svg'};
  e.ack(e.requests.at(-1),{home:{...e.state,activeThemes:{mushroom1:ocean}}});await task;
  assert.doesNotMatch(body.className,/home-open-passage/);
  for(const scene of ['garden1','bear1']){
    await e.enter(scene);assert.match(body.className,/home-open-passage/);
  }
  await e.enter('strawberry1');assert.doesNotMatch(body.className,/home-open-passage/);
  e.api.sceneChanged('home');assert.doesNotMatch(body.className,/home-room|home-open-passage/);
});
