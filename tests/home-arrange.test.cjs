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
  surface.fire('pointerdown',{clientX:64,clientY:22,buttons:1});
  assert.equal(ghost.style.left,'80px');assert.equal(ghost.style.top,'260px');
  surface.fire('pointermove',{clientX:350,clientY:236,buttons:1});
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
  e.get('.home-drawer-toggle').click();
  assert.equal(shopCard(e,'14369'),undefined);
  button(e,'已摆放').click();shopCard(e,'14369').click();
  assert.equal(e.get('#homeDrop'),null);
  assert.ok(e.get('#homeFurnitureControls'));assert.equal(e.requests.length,count+1);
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
  e.get('.home-drawer-toggle').click();
  assert.equal(shopCard(e,'local-ocean'),undefined);
  button(e,'已摆放').click();shopCard(e,'local-ocean').click();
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
  assert.equal(e.get('.home-album-count').textContent,'当前拥有 2 / 120 种');
  for(const [id,name] of [['30010093','活力森林'],['30010012','欢乐草莓园']]){
    const tile=e.get('.home-album-items').querySelector('[data-item-id="'+id+'"]');
    assert.equal(tile.getAttribute('aria-label'),name+'，未拥有，去家居店');
    assert.equal(tile.dataset.owned,'false');
  }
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

test('春日墙面 · 在图鉴点击未拥有的背景，只定位商店第二页，不改变库存或发起支付',async()=>{
  const e=await room();e.api.close();
  for(const id of ['30010093','30010012']){
    e.get('.home-tool-album').click();e.ack(e.requests.at(-1),{home:e.state});await settle();
    button(e,'未拥有','#homeAlbum').click();
    e.get('.home-album-items').querySelector('[data-item-id="'+id+'"]').click();
    e.ack(e.requests.at(-1),{home:e.state});await settle();
    assert.match(shopCard(e,id).className,/home-highlight/);
    assert.equal(e.get('.home-shop-grid').querySelectorAll('.home-shop-card').length,2);
    assert.equal(e.get('#homePurchaseLayer'),null);e.api.close();
  }
  assert.equal(e.requests.filter(r=>r.options?.body).length,0);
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

function carryFromStock(e,id,from,to,pointerId=8){
  const button=shopCard(e,id);
  button.fire('pointerdown',{clientX:from[0],clientY:from[1],pointerId});
  button.fire('pointermove',{clientX:to[0],clientY:to[1],pointerId});
  return button;
}
const release=(card,x,y,pointerId=8)=>card.fire('pointerup',{clientX:x,clientY:y,pointerId});

test('第三集：拖墙面时只压暗房间，松手才写入，原墙可换回，退出才显示一次绿叶',async()=>{
  const e=await room(),before=e.requests.length,rewards=[];
  e.context.BoxYard={reward:items=>rewards.push(json(items))};
  const card=carryFromStock(e,'local-ocean',[164,461],[410,160]);
  assert.equal(card.hasPointerCapture(8),true);
  assert.equal(e.requests.length,before);assert.equal(e.get('.home-drawer-toggle').getAttribute('aria-expanded'),'true');
  const ghost=e.get('.home-carry-wall');
  assert.equal(ghost.querySelector('.home-theme-image').src,'/legacy/UI/music-week/ocean.svg');
  assert.equal(ghost.style.left,'410px');assert.equal(ghost.style.top,'160px');
  release(card,411,152,9);assert.equal(e.requests.length,before);
  release(card,411,152);release(card,445,200);card.fire('click',{detail:1});
  const req=e.requests.at(-1);
  assert.deepEqual(json(req.options.body),{action:'equipTheme',instanceId:'ocean-a',room:'mushroom1'});
  assert.equal(e.requests.length,before+1);
  assert.equal(e.get('.home-carry-wall'),null);assert.equal(e.api.activeTheme,null);assert.deepEqual(rewards,[]);
  const active={...e.state.themeInventory[0],room:'mushroom1',sceneImage:'/legacy/UI/music-week/ocean.svg'};
  e.ack(req,{home:{...e.state,themeInventory:[active],activeThemes:{mushroom1:active}},homeReward:{leaf:150}});
  await settle();
  assert.equal(e.get('.home-drawer-toggle').getAttribute('aria-expanded'),'true');
  assert.equal(shopCard(e,'local-ocean'),undefined);
  assert.equal(e.get('.home-status').textContent,'');
  const original=shopCard(e,'default-wall');
  assert.equal(original.querySelector('.home-theme-image').src,'/map/mushroom1.jpg');
  assert.match(original.getAttribute('aria-label'),/永不过期/);
  assert.equal(e.get('.home-card-renew'),null);assert.deepEqual(rewards,[]);
  const back=carryFromStock(e,'default-wall',[160,458],[240,176]);
  release(back,240,176);
  const req2=e.requests.at(-1);
  assert.deepEqual(json(req2.options.body),{action:'unequipTheme',room:'mushroom1'});
  e.ack(req2,{home:{...e.state,themeInventory:[{...active,room:null}],activeThemes:{mushroom1:null}}});
  await settle();
  assert.ok(shopCard(e,'local-ocean'));assert.equal(shopCard(e,'default-wall'),undefined);
  assert.deepEqual(rewards,[]);button(e,'关闭家具仓库').click();e.api.close();
  assert.deepEqual(rewards,[{leaf:150}]);assert.equal(e.requests.length,before+2);
});

test('第二集：半尺寸舞台从仓库拖入蜡烛，保持抽屉展开，真实余量决定是否仍显示货架卡片',async()=>{
  const e=await room(),before=e.requests.length;
  e.get('#mapContainer').getBoundingClientRect=()=>({left:50,top:24,width:512,height:315});
  const card=carryFromStock(e,'14369',[190,251],[270,170]);
  assert.ok(e.get('.home-carry-ghost'));assert.equal(e.requests.length,before);
  release(card,282,176);
  const req=e.requests.at(-1),point={itemId:'14369',x:464,y:357,rotation:0,room:'mushroom1'};
  assert.deepEqual(json(req.options.body),{action:'place',...point});
  assert.equal(e.get('[data-placement-id]'),null);
  const placement={id:'candle',...point};
  e.ack(req,{placement,home:{...e.state,inventory:[{itemId:'14369',owned:1,available:0}],placements:[placement]}});
  await settle();
  assert.ok(e.get('[data-placement-id="candle"]'));assert.equal(shopCard(e,'14369'),undefined);
  assert.equal(e.get('.home-drawer-toggle').getAttribute('aria-expanded'),'true');
  assert.equal(e.get('#homeFurnitureControls'),null);
  assert.equal(e.get('.home-status').textContent,'');assert.ok(!e.get('#homeNotice')||e.get('#homeNotice').hidden);
  button(e,'已摆放').click();
  assert.match(shopCard(e,'14369').getAttribute('aria-label'),/已摆放1件/);
  assert.match(shopCard(e,'14369').querySelector('.home-stock-hint').textContent,/已摆放 1 件/);
  button(e,'调整位置').click();
  assert.ok(e.get('#homeFurnitureControls'));assert.equal(e.requests.length,before+1);
});

test('拖拽取消、离屏、抽屉内松手、换场景均不花掉库存，也不误触二次点击',async()=>{
  for(const reason of ['Escape','lostpointercapture','pointercancel','outside','drawer','scene','blur','refresh']){
    const e=await room(),before=e.requests.length,card=carryFromStock(e,'local-ocean',[130,470],[350,200]);
    assert.ok(e.get('.home-carry-wall'));
    if(reason==='Escape')e.key(card,'Escape');
    if(reason==='scene')e.api.sceneChanged('1');
    if(reason==='blur')e.context.dispatchEvent({type:'blur'});
    if(reason==='refresh')e.adopt({...e.profile,revision:2,coins:3100});
    if(reason==='outside')release(card,-30,200);
    if(reason==='drawer')release(card,184,425);
    if(reason==='lostpointercapture'||reason==='pointercancel')card.fire(reason,{pointerId:8});
    release(card,188,228);card.fire('click',{detail:1});
    assert.equal(e.get('.home-carry-wall'),null,reason);assert.equal(e.get('#homeDrop'),null,reason);
    assert.equal(e.requests.length,before,reason);assert.equal(e.api.activeTheme,null,reason);
  }
});

test('点击仍可键盘操作；另屋墙面只能在已摆放中主动调整；失败与过期不产生墙面或浮字',async()=>{
  const e=await room({themeInventory:[
    {themeId:'local-spring',id:'b',room:'garden1',remainingMs:100,status:'owned'},
    {themeId:'local-ocean',id:'ocean-a',status:'owned',remainingMs:10}
  ]}),before=e.requests.length,rewards=[];
  e.context.BoxYard={reward:v=>rewards.push(v)};
  assert.equal(shopCard(e,'local-spring'),undefined);
  const card=carryFromStock(e,'local-ocean',[180,430],[182,431]);
  release(card,182,431);card.fire('click',{detail:1});assert.ok(e.get('#homeDrop'));
  e.key(e.get('#homeDrop'),'Escape');assert.equal(e.get('#homeDrop'),null);
  const held=carryFromStock(e,'local-ocean',[150,450],[340,200]);release(held,340,200);
  e.requests.at(-1).reject(Error('墙面已过期'));await settle();
  assert.equal(e.api.activeTheme,null);assert.match(e.get('.home-status').textContent,/已过期/);
  button(e,'已摆放').click();assert.ok(shopCard(e,'local-spring'));
  e.api.close();assert.deepEqual(rewards,[]);assert.equal(e.requests.length,before+1);
});

test('移动中的蜡烛不被工具条遮住；失去指针或按 Esc 恢复原位，松手仅保存一次',async()=>{
  const row={id:'p1',itemId:'14369',x:490,y:445,room:'mushroom1',rotation:0};
  const e=await room({placements:[row],inventory:[{itemId:'14369',owned:1,available:0}]}),before=e.requests.length;
  button(e,'调整本屋').click();
  const piece=e.get('[data-placement-id="p1"]');
  for(const reason of ['pointercancel','lostpointercapture','Escape','blur','pointerup']){
    piece.fire('pointerdown',{pointerId:5,clientX:490,clientY:408});
    piece.fire('pointermove',{pointerId:5,clientX:600,clientY:492});
    assert.equal(piece.style.left,'600px');
    assert.equal(e.get('#homeFurnitureControls'),null);
    assert.match(e.get('#homeFurniture').className,/home-moving/);
    piece.fire('pointercancel',{pointerId:6});
    assert.equal(piece.style.left,'600px');
    if(reason==='Escape')e.key(piece,'Escape');
    else if(reason==='blur')e.context.dispatchEvent({type:'blur'});
    else piece.fire(reason,{pointerId:5});
    piece.fire('pointerup',{pointerId:5});
    assert.doesNotMatch(e.get('#homeFurniture').className,/home-moving/);
    if(reason==='pointerup')break;
    assert.equal(piece.style.left,'490px');assert.equal(piece.style.top,'445px');
    assert.equal(e.requests.length,before);
    assert.ok(button(e,'收回','#homeFurniture'));
  }
  assert.equal(e.requests.length,before+1);
  const req=e.requests.at(-1),moved={...row,x:600,y:529};
  assert.deepEqual(json(req.options.body),{action:'move',placementId:'p1',x:600,y:529,rotation:0,room:'mushroom1'});
  e.ack(req,{placement:moved,home:{...e.state,placements:[moved]}});await settle();
  assert.equal(e.get('.home-status').textContent,'');
  assert.ok(!e.get('#homeNotice')||e.get('#homeNotice').hidden);
  assert.equal(e.get('[data-placement-id="p1"]').style.left,'600px');
  button(e,'收回','#homeFurniture').click();
  const ret=e.requests.at(-1);assert.deepEqual(json(ret.options.body),{action:'store',placementId:'p1'});
  e.ack(ret,{home:{...e.state,placements:[],inventory:[{itemId:'14369',owned:1,available:1}]}});
  await settle();assert.equal(e.get('#homeFurnitureControls'),null);
  assert.equal(e.get('[data-placement-id="p1"]'),null);
});

const desk={maxUnitPrice:1000000,rentStartHour:9,rentEndHour:21,rentCoins:200,
  stall:{zone:3,slot:7,server:1,stallId:'my-stall-123',version:42}};
async function selling(market=desk,extra={}){
  const e=await room(extra);
  e.adopt({...e.profile,server:1});
  const fresh=e.api.refresh();e.ack(e.requests.at(-1),{home:{...e.state,market}});await fresh;
  return e;
}
const saleButton=(e,label)=>button(e,label,'#homePurchaseLayer');

test('家具的出售只通向本人的真摊位；没租摊或摊位在别的站时不能扣款或自动传送',async()=>{
  for(const [stall,label] of [[null,'去跳蚤市场'],[{...desk.stall,server:2},'知道了']]){
    const e=await selling({...desk,stall}),count=e.requests.length;
    assert.ok(button(e,'赠送'));
    button(e,'出售').click();
    const form=e.get('.home-sell-panel');
    assert.match(form.textContent,stall?/2 号服/:/200 盒币/);
    assert.equal(e.get('.home-sell-price'),null);
    assert.equal(e.scenes.length,0);assert.equal(e.requests.length,count);
    saleButton(e,'取消')?.click();
    if(!stall)button(e,'出售').click();
    saleButton(e,label).click();
    assert.equal(e.get('.home-sell-panel'),null);assert.equal(e.requests.length,count);
    assert.deepEqual(e.scenes,stall?[]:['shichang']);
  }
});

test('仓库出售显示位置和实收条件，二次确认前不提交；同一张票重试，响应不符不报上架成功',async()=>{
  const e=await selling(),count=e.requests.length;
  button(e,'出售').click();
  const form=e.get('.home-sell-panel'),input=e.get('.home-sell-price');
  assert.match(form.textContent,/3 号厅.*7 号摊/);
  assert.match(form.textContent,/售出后/);
  for(const invalid of ['0','-1','5.1','1000001','1e3','']){
    input.value=invalid;form.fire('submit');assert.equal(e.requests.length,count);
  }
  input.value='37';form.fire('submit');assert.equal(e.requests.length,count);
  assert.match(form.textContent,/37 盒币/);
  saleButton(e,'返回修改').click();assert.equal(input.value,'37');
  form.fire('submit');form.fire('submit');form.fire('submit');
  const req=e.requests.at(-1),body=json(req.options.body),id=body.requestId;
  assert.equal(req.url,'/api/home/action');assert.equal(e.requests.length,count+1);
  assert.ok(id);assert.deepEqual(body,{action:'sellFurniture',itemId:'14369',room:'mushroom1',stallId:desk.stall.stallId,zone:3,expectedVersion:42,unitPrice:37,requestId:id});
  e.ack(req,{home:e.state,homeListing:{requestId:id,listingId:'bad',unitPrice:11}});
  await settle();assert.match(form.textContent,/回执/);
  assert.ok(shopCard(e,'14369'));assert.doesNotMatch(form.textContent,/上架成功/);
  form.fire('submit');
  const retry=e.requests.at(-1);assert.deepEqual(json(retry.options.body),body);assert.equal(e.requests.length,count+2);
  const homeListing={...body,listingId:'ordered',category:'furniture',quantity:1,currency:'coins',server:1,slot:7};
  e.ack(retry,{home:{...e.state,inventory:[]},homeListing});await settle();
  assert.match(form.textContent,/上架成功/);assert.equal(shopCard(e,'14369'),undefined);
  saleButton(e,'知道了').click();assert.equal(e.get('#homePurchaseLayer'),null);
});

test('点家具上方出售只对选中的一件生效；取消、换场、货架被改，不会丢家具或向别的房间显示成功',async()=>{
  const selected={id:'v-one',itemId:'14369',room:'mushroom1',x:460,y:495,rotation:0};
  const e=await selling(desk,{placements:[selected],inventory:[{itemId:'14369',owned:1,available:0}]}),count=e.requests.length;
  button(e,'调整本屋').click();e.get('[data-placement-id="v-one"]').click();
  const trigger=button(e,'出售','#homeFurniture');
  trigger.click();const canceled=e.get('.home-sell-panel');
  assert.match(canceled.textContent,/收回/);e.key(canceled,'Escape');
  assert.equal(e.get('#homePurchaseLayer'),null);assert.equal(e.requests.length,count);
  trigger.click();const form=e.get('.home-sell-panel');
  e.get('.home-sell-price').value='55';form.fire('submit');form.fire('submit');
  assert.equal(e.requests.at(-1).options.body.placementId,'v-one');
  e.requests.at(-1).reject(Object.assign(Error('货架变化'),{code:'FLEA_STALE'}));
  await settle();assert.ok(e.get('[data-placement-id="v-one"]'));
  assert.equal(e.requests.at(-1).url,'/api/home');
  e.ack(e.requests.at(-1),{home:{...e.state,market:{...desk,stall:{...desk.stall,version:44}}}});await settle();
  assert.equal(e.get('#homePurchaseLayer'),null);
  assert.equal(e.requests.length,count+2);
  button(e,'出售','#homeFurniture').click();
  const newer=e.get('.home-sell-panel');e.get('.home-sell-price').value='50';newer.fire('submit');newer.fire('submit');
  const req=e.requests.at(-1),body=req.options.body;assert.equal(body.expectedVersion,44);
  e.api.sceneChanged('7');
  e.ack(req,{home:{...e.state,inventory:[],placements:[]},homeListing:{...body,listingId:'fresh',category:'furniture',quantity:1,currency:'coins',server:1,slot:7}});await settle();
  assert.equal(e.get('#homePurchaseLayer'),null);assert.equal(e.get('#homeFurniture'),null);
});

test('领回的两座奖杯默认错开，可换位置与键盘微调，移动鼠标到确认栏不让奖杯再跑掉',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  const row={id:'gold',room:'mushroom1',itemId:'14317',x:671,y:467,rotation:180};
  const e=await room({prizes:lifeCatalog().prizes,placements:[row],inventory:[
    {itemId:'14317',owned:1,available:0},{itemId:'14319',owned:1,available:1}]});
  const before=e.requests.length;
  const gold=e.get('[data-placement-id="gold"]');
  assert.equal(gold.querySelector('.home-furniture-image').style.transform,'');
  shopCard(e,'14319').click();
  const preview=e.get('#homeDrop'),ghost=e.get('.home-drop-ghost');
  const x=()=>parseInt(ghost.style.left),y=()=>parseInt(ghost.style.top);
  const first=x();
  assert.ok(Math.abs(first-row.x)>=79);
  button(e,'换个位置').click();
  assert.ok(Math.abs(x()-row.x)>=79);assert.notEqual(x(),first);
  const second=x(),foot=y();
  preview.fire('pointermove',{clientX:488,clientY:120,buttons:0});
  assert.deepEqual([x(),y()],[second,foot]);
  e.key(preview,'ArrowLeft');
  preview.fire('pointermove',{clientX:480,clientY:75,buttons:0});
  assert.deepEqual([x(),y()],[second-10,foot]);assert.equal(e.requests.length,before);
  e.get('.home-drop-ok').click();
  assert.deepEqual(json(e.requests.at(-1).options.body),{action:'place',itemId:'14319',x:second-10,y:foot,rotation:0,room:'mushroom1'});
  assert.equal(e.requests.length,before+1);assert.equal(row.x,671);
});

test('找位置看整件家具，不占别屋的位置，也不强制改掉手动叠放',async()=>{
  const row={id:'bed',room:'mushroom1',itemId:'14196',x:570,y:518,rotation:0};
  const e=await room({placements:[row]});
  shopCard(e,'14369').click();
  const ghost=e.get('.home-drop-ghost');
  assert.ok(Math.abs(parseInt(ghost.style.left)-570)>=(225+70)/2);
  button(e,'换个位置').click();
  e.get('#homeDrop').fire('click',{detail:1,clientX:570,clientY:510});
  assert.deepEqual(json(e.requests.at(-1).options.body),{action:'place',itemId:'14369',x:570,y:510,room:'mushroom1',rotation:0});
  const other=await room({placements:[{...row,room:'garden1',x:350}]});
  shopCard(other,'14369').click();
  assert.equal(other.get('.home-drop-ghost').style.left,'350px');
  other.get('.home-drop-cancel').click();shopCard(other,'local-ocean').click();
  assert.equal(button(other,'换个位置'),undefined);
});

test('墙上挂件在墙上换位，狭小房间优先不重叠，摆满时仍可取消',async()=>{
  const inventory=[{itemId:'14341',owned:1,available:1}];
  const rows=Array.from({length:31},(_,i)=>({id:'bed'+i,itemId:'14196',room:'mushroom1',x:110+i%6*163,y:240+Math.floor(i/6)*59,rotation:0}));
  for(const placements of [[{...rows[0],x:685,y:344}],rows]){
    const e=await room({inventory,placements}),n=e.requests.length;
    shopCard(e,'14341').click();
    const ghost=e.get('.home-drop-ghost');
    if(placements.length===1)assert.ok(Math.abs(parseInt(ghost.style.left)-685)>=165);
    for(let i=0;i<4;i++){
      button(e,'换个位置').click();
      assert.ok(parseInt(ghost.style.top)>=110&&parseInt(ghost.style.top)<=385);
      assert.ok(parseInt(ghost.style.left)>=80&&parseInt(ghost.style.left)<=930);
    }
    e.key(e.get('#homeDrop'),'Escape');assert.equal(e.requests.length,n);
  }
});

test('格子屋地图：四张家具实景，悬停和点按改名，服务器确认后更新，切房失效',async()=>{
  const e=await room({placements:[{id:'p',itemId:'14369',room:'garden1',x:450,y:400,rotation:0}]});
  e.api.close();e.get('.home-tool-map').click();await settle();
  const floor=()=>e.get('#homeFloor'),tool=text=>button(e,text,'#homeFloor');
  assert.equal(e.api.visible,true);assert.equal(floor().querySelectorAll('.rf-picture').length,4);
  assert.equal(floor().querySelectorAll('.rf-object').length,1);
  const before=e.requests.length;
  tool('设置格子 4 名称').fire('mouseenter');tool('娱乐室').click();
  const req=e.requests.at(-1);
  assert.equal(e.requests.length,before+1);
  assert.deepEqual(json(req.options.body),{action:'labelRoom',room:'strawberry1',previous:'',label:'娱乐室'});
  assert.ok(tool('娱乐室').disabled);assert.doesNotMatch(floor().querySelectorAll('.home-floor-name')[3].textContent,/娱乐室/);
  e.ack(req,{home:{...e.state,roomNames:{strawberry1:'娱乐室'}}});await settle();
  assert.equal(floor().querySelectorAll('.home-floor-name')[3].textContent,'娱乐室');
  tool('设置格子 1 名称').click();tool('厨房').click();
  e.ack(e.requests.at(-1),{home:{...e.state,roomNames:{mushroom1:'厨房',strawberry1:'娱乐室'}}});await settle();
  assert.equal(e.api.growth.roomName,'厨房');
  tool('恢复默认').click();assert.equal(e.requests.at(-1).options.body.previous,'厨房');
  e.ack(e.requests.at(-1),{home:{...e.state,roomNames:{strawberry1:'娱乐室'}}});await settle();
  assert.equal(e.api.growth.roomName,'');
  const old=tool('卧室'),n=e.requests.length;
  tool('进入格子 4 娱乐室').click();
  assert.deepEqual(e.scenes,['strawberry1']);assert.equal(floor(),null);
  old.click();assert.equal(e.requests.length,n);
});

test('格子屋改名：过期的房名重新读取，新房主与访客没有前一套地图上的操作权',async()=>{
  const e=await room();e.api.close();e.get('.home-tool-map').click();await settle();
  const tool=text=>button(e,text,'#homeFloor');
  tool('设置格子 1 名称').click();tool('厨房').click();
  e.requests.at(-1).reject(Object.assign(Error('名称已经改变'),{code:'ROOM_NAME_CHANGED'}));await settle();
  assert.equal(e.requests.at(-1).url,'/api/home');
  e.ack(e.requests.at(-1),{home:{...e.state,roomNames:{mushroom1:'卫生间'}}});await settle();
  assert.equal(e.get('.home-floor-name').textContent,'卫生间');
  const old=tool('厨房');e.api.setOwner('6543210');
  const count=e.requests.length;old.click();assert.equal(e.requests.length,count);
  assert.equal(e.get('#homeFloor'),null);assert.equal(e.get('.home-tool-map'),null);
});

test('五彩环家具可以识图摆放和转向，不认外部图片或错误尺寸',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  const {souvenirs}=lifeCatalog(),inventory=souvenirs.map(item=>({itemId:item.id,owned:1,available:1}));
  const e=await room({souvenirs,inventory});
  for(const item of souvenirs)assert.ok(shopCard(e,item.id));
  shopCard(e,souvenirs[2].id).click();
  e.get('.home-drop-ok').click();assert.equal(e.requests.at(-1).options.body.itemId,'30020003');
  const bad=await room({inventory,souvenirs:[{...souvenirs[0],image:'/legacy/local-game.js'},{...souvenirs[1],width:3}]});
  assert.ok(!shopCard(bad,'30020001')&&!shopCard(bad,'30020002'));
  const row={id:'lamp',room:'mushroom1',itemId:'30020003',x:420,y:437,rotation:180};
  const placed=await room({souvenirs,inventory:[{itemId:row.itemId,owned:1,available:0}],placements:[row]});
  const lamp=placed.get('[data-placement-id="lamp"]');
  assert.equal(lamp.querySelector('.home-furniture-image').style.transform,'scaleX(-1)');
});

test('派派福熊猫沙发 · 选中后给这一件换表情，不改位置和方向，错误回执不显示睡脸',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  const item=lifeCatalog().pandaFurniture;
  const row={id:'panda',room:'mushroom1',itemId:'14316',x:559,y:410,rotation:180};
  const e=await selling(desk,{pandaFurniture:item,placements:[row],inventory:[{itemId:'14316',owned:1,available:0}]});
  const find=()=>e.get('[data-placement-id="panda"]');
  const art=()=>find().querySelector('.home-furniture-image').style.backgroundImage;
  assert.match(art(),/panda-sofa/);assert.doesNotMatch(art(),/panda-nap/);
  find().click();assert.equal(e.get('.home-piece-sell'),null);
  const a=button(e,'睡一觉','#homeFurnitureControls');assert.ok(a);
  const before=e.requests.length;a.click();a.click();
  assert.equal(e.requests.length,before+1);
  const body={action:'frame',placementId:'panda',room:'mushroom1',frame:1};
  assert.deepEqual(json(e.requests.at(-1).options.body),body);
  const sleeping={...row,frame:1};
  e.ack(e.requests.at(-1),{placement:{...sleeping,id:'wrong'},home:{...e.state,placements:[sleeping]}});
  await settle();assert.doesNotMatch(art(),/panda-nap/);
  button(e,'睡一觉','#homeFurnitureControls').click();
  e.ack(e.requests.at(-1),{placement:sleeping,home:{...e.state,placements:[sleeping]}});
  await settle();assert.match(art(),/panda-nap/);assert.match(art(),/panda-sofa/);
  button(e,'叫醒它','#homeFurnitureControls').click();assert.deepEqual(json(e.requests.at(-1).options.body),{...body,frame:0});
  const awake={...row,frame:0};
  e.ack(e.requests.at(-1),{placement:awake,home:{...e.state,placements:[awake]}});
  await settle();assert.doesNotMatch(art(),/panda-nap/);assert.ok(button(e,'睡一觉','#homeFurnitureControls'));
});

test('家具喜来乐 · 仓库能预览两组图纸，外部路径、错名和错尺寸不采用',async()=>{
 const {lifeCatalog}=await import('../server/life-catalog.mjs');
 const {springFurniture}=lifeCatalog(),inventory=springFurniture.map(item=>({itemId:item.id,owned:1,available:1}));
 const e=await room({springFurniture,inventory});
 const found=()=>springFurniture.filter(it=>shopCard(e,it.id)).map(it=>it.id);
 const first=found();
 assert.equal(first.length,5);e.get('.home-drawer-next').click();
 const second=found();
 assert.deepEqual([...first,...second].sort(),springFurniture.map(it=>it.id));
 if(!shopCard(e,'local-spring-6'))e.get('.home-drawer-prev').click();
 shopCard(e,'local-spring-6').click();e.get('.home-drop-ok').click();
 assert.equal(e.requests.at(-1).options.body.itemId,'local-spring-6');
 const bad=await room({inventory,springFurniture:[{...springFurniture[0],image:'https://example.com/other.svg'},
  {...springFurniture[1],width:23},{...springFurniture[2],name:'其他'}]});
 for(const item of springFurniture)assert.ok(!shopCard(bad,item.id));
 const row={id:'seat',room:'mushroom1',itemId:'local-spring-5',x:440,y:436,rotation:180};
 const placed=await room({springFurniture,inventory:[{itemId:row.itemId,owned:1,available:0}],placements:[row]});
 const seat=placed.get('[data-placement-id="seat"]');
 assert.equal(seat.querySelector('.home-furniture-image').style.transform,'scaleX(-1)');
 assert.match(seat.querySelector('.home-furniture-image').style.backgroundImage,/spring-5[.]svg/);
});

test('小家图鉴 · 未拥有的蘑菇课桌凳定位到森林系列，购买前没有扣费请求',async()=>{
  const e=await room();e.api.close();
  e.get('.home-tool-album').click();e.ack(e.requests.at(-1),{home:e.state});await settle();
  button(e,'未拥有','#homeAlbum').click();
  const desk=()=>e.get('.home-album-items').querySelector('[data-item-id="local-forest-desk"]');
  for(let n=0;n<10&&!desk();n++)button(e,'下一页','#homeAlbum').click();
  assert.ok(desk());desk().click();e.ack(e.requests.at(-1),{home:e.state});await settle();
  assert.ok(e.get('.home-forest-scene'));
  assert.match(shopCard(e,'local-forest-desk').className,/home-highlight/);
  assert.equal(e.get('.home-purchase-panel'),null);
  assert.equal(e.requests.filter(r=>r.options?.body).length,0);
});

test('五彩环家具 · 领到地毯时仓库直达地毯，已摆放的座钟也能定位，忽略错误的图样和尺寸',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  const {souvenirs,stationSouvenirs}=lifeCatalog();
  const [clock,rug]=stationSouvenirs;
  const inventory=[...souvenirs,...stationSouvenirs].map(item=>({itemId:item.id,owned:1,available:item===clock?0:1}));
  const placements=[{id:'clock1',room:'mushroom1',itemId:clock.id,x:533,y:421,rotation:180}];
  const e=await room({souvenirs,stationSouvenirs,inventory,placements});
  for(const item of [rug,clock,souvenirs[1]]){
    e.api.close();const trip=e.api.workshopVisit({itemId:item.id});
    e.ack(e.requests.at(-1),{home:e.state});await trip;
    const card=shopCard(e,item.id);
    assert.equal(card.getAttribute('aria-pressed'),'true');assert.match(card.className,/home-highlight/);
    assert.equal(e.get('.home-preview-name').textContent,item.name);
  }
  const bad=await room({inventory,stationSouvenirs:[{...clock,image:'/legacy/local-game.js'},{...rug,height:2}]});
  assert.ok(!shopCard(bad,rug.id));assert.ok(!bad.get('[data-item-id="30020004"]'));
});
