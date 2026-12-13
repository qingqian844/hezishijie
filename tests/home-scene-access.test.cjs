const test=require('node:test');
const assert=require('node:assert/strict');
const {setup,button,FURNITURE,settle,preview}=require('./helpers/home-client-fixture.cjs');

test('public scenes reject every furniture drawer entry without reading state or travelling',async()=>{
  for(const initialScene of ['peanut3','peanutplanet','peanutmine','station','1']){
    const e=setup({initialScene});
    for(const tab of [undefined,'warehouse','shop','inbox','models','materials','furniture','store']){
      assert.equal(await e.api.showWarehouse(tab),false,initialScene+': '+String(tab));
      assert.equal(e.api.visible,false);assert.equal(e.get('#homeLayer'),null);
    }
    e.api.handleHotspot('homeDecoration');await settle();
    assert.equal(e.requests.length,0,initialScene);assert.deepEqual(e.scenes,[],initialScene);
    assert.equal(e.get('#homeLayer'),null);assert.equal(e.get('#homeGiftLayer'),null);assert.equal(e.get('#homePurchaseLayer'),null);
  }
});

test('both own yards and all four own rooms can open a drawer with real home reads',async()=>{
  for(const initialScene of ['home','homeEarly','mushroom1','garden1','bear1','strawberry1']){
    const e=setup({initialScene});await e.open();
    assert.ok(e.get('#homeLayer'),initialScene);assert.equal(e.api.visible,true,initialScene);
    assert.deepEqual(e.requests.map(row=>row.url),['/api/life/catalog','/api/home'],initialScene);
    assert.deepEqual(e.scenes,[],initialScene);e.api.close();assert.equal(e.api.visible,false);
  }
});

test('owner and profile visit context refuse personal furniture before any home read',async()=>{
  const visitor=setup();visitor.api.setOwner('9001');
  for(const tab of [undefined,'shop','inbox'])assert.equal(await visitor.api.showWarehouse(tab),false);
  visitor.api.handleHotspot('homeDecoration');await settle();
  assert.equal(visitor.requests.length,0);assert.equal(visitor.api.visible,false);assert.deepEqual(visitor.scenes,[]);
  const restoredVisit=setup();restoredVisit.adopt({...restoredVisit.profile,visitOwner:'9001'});
  assert.equal(await restoredVisit.api.showWarehouse(),false);assert.equal(restoredVisit.requests.length,0);assert.equal(restoredVisit.api.visible,false);
});

test('missing scene or authenticated player cannot open a personal furniture drawer',async()=>{
  const unknownScene=setup({initialScene:''});assert.equal(await unknownScene.api.showWarehouse(),false);assert.equal(unknownScene.requests.length,0);assert.equal(unknownScene.api.visible,false);
  const noPlayer=setup();noPlayer.adopt({...noPlayer.profile,account:''});assert.equal(await noPlayer.api.showWarehouse(),false);assert.equal(noPlayer.requests.length,0);assert.equal(noPlayer.api.visible,false);
});

test('a late read after leaving home cannot reopen any furniture layer or adopt stale profile',async()=>{
  const e=setup(),opening=e.api.showWarehouse('inbox');
  assert.ok(e.get('#homeLayer'));assert.equal(e.requests.length,2);
  e.api.sceneChanged('peanut3');assert.equal(e.api.visible,false);
  e.ack(e.requests[0],{furniture:FURNITURE});e.ack(e.requests[1],{home:e.state,profile:{...e.profile,coins:7,revision:10}});await opening;await settle();
  assert.equal(e.api.visible,false);assert.equal(e.get('#homeLayer'),null);assert.equal(e.get('#homeGiftLayer'),null);assert.equal(e.get('#homePurchaseLayer'),null);assert.equal(e.get('#homeFurniture'),null);
  assert.equal(e.requests.length,2);assert.equal(e.profile.coins,3000);assert.equal(e.profile.revision,1);assert.deepEqual(e.scenes,[]);
});

test('switching host while opening closes the drawer and a late own-home read cannot restore it',async()=>{
  const e=setup(),opening=e.api.showWarehouse();assert.ok(e.get('#homeLayer'));
  e.api.setOwner('9001');assert.equal(e.api.visible,false);assert.equal(e.get('#homeLayer'),null);
  e.ack(e.requests[0],{furniture:FURNITURE});e.ack(e.requests[1],{home:e.state,profile:{...e.profile,coins:7,revision:10}});await opening;
  assert.equal(e.api.visible,false);assert.equal(e.get('#homeLayer'),null);assert.equal(e.profile.coins,3000);assert.equal(e.profile.revision,1);
  const before=e.requests.length;assert.equal(await e.api.showWarehouse('shop'),false);e.api.handleHotspot('homeDecoration');await settle();
  assert.equal(e.requests.length,before);assert.deepEqual(e.scenes,[]);
});

test('profile visit changes close an already open personal warehouse',async()=>{
  const e=setup();await e.open();assert.ok(e.get('#homeLayer'));
  const before=e.requests.length;e.adopt({...e.profile,visitOwner:'9001'});assert.equal(e.api.visible,false);assert.equal(e.get('#homeLayer'),null);
  assert.equal(await e.api.showWarehouse('inbox'),false);assert.equal(e.requests.length,before);assert.deepEqual(e.scenes,[]);
});

test('profile visit changes invalidate a pending drawer read before it can adopt old account state',async()=>{
  const e=setup(),opening=e.api.showWarehouse();assert.ok(e.get('#homeLayer'));
  const oldProfile={...e.profile,coins:7,revision:10};e.adopt({...e.profile,visitOwner:'9001'});assert.equal(e.api.visible,false);
  e.ack(e.requests[0],{furniture:FURNITURE});e.ack(e.requests[1],{home:e.state,profile:oldProfile});await opening;
  assert.equal(e.api.visible,false);assert.equal(e.get('#homeLayer'),null);assert.equal(e.profile.coins,3000);assert.equal(e.profile.visitOwner,'9001');assert.equal(e.requests.length,2);
});

test('profile visit changes also dismiss direct furniture editing and prevent a stale keyboard save',async()=>{
  const e=setup({inventory:[{itemId:'14017',owned:1,available:0}],placements:[{id:'my-bed',itemId:'14017',x:360,y:400,rotation:0,room:'mushroom1'}]});await e.enter();
  const furniture=e.get('.home-furniture');furniture.click();assert.ok(e.get('#homeFurnitureControls'));const before=e.requests.length;
  e.adopt({...e.profile,visitOwner:'9001'});assert.equal(e.get('#homeFurnitureControls'),null);
  e.key(furniture,'ArrowRight');furniture.click();furniture.fire('pointerdown',{clientX:360,clientY:400});furniture.fire('pointermove',{clientX:500,clientY:470});furniture.fire('pointerup',{clientX:500,clientY:470});
  assert.equal(e.requests.length,before);assert.equal(e.get('#homeFurnitureControls'),null);assert.equal(furniture.style.left,'360px');assert.equal(furniture.style.top,'400px');
});

test('changing host closes gift and purchase confirmations without submitting a transaction',async()=>{
  for(const mode of ['gift','purchase']){
    const e=setup({inventory:[{itemId:'14017',owned:1,available:1}]});await e.open(mode==='purchase'?'shop':undefined);
    if(mode==='gift'){button(e,'送礼物').click();assert.ok(e.get('#homeGiftLayer'));}else{preview(e);assert.ok(e.get('#homePurchaseLayer'));}
    const before=e.requests.length,pendingFriends=mode==='gift'?e.requests.at(-1):null;e.api.setOwner('9001');
    assert.equal(e.get('#homeLayer'),null);assert.equal(e.get('#homeGiftLayer'),null);assert.equal(e.get('#homePurchaseLayer'),null);assert.equal(e.api.visible,false);
    if(pendingFriends){e.ack(pendingFriends,{friends:[{account:'9002',name:'真实好友'}]});await settle();}
    assert.equal(e.api.visible,false);assert.equal(e.requests.length,before);assert.equal(e.profile.coins,3000);assert.ok(e.requests.every(row=>!row.options?.method||row.options.method==='GET'));assert.deepEqual(e.scenes,[]);
  }
});

test('drawer and hotspot entries remain blocked when clicked again after a scene exit',async()=>{
  const e=setup();await e.open();button(e,'家居店').click();assert.equal(e.get('#homeLayer').querySelector('.home-shop').getAttribute('aria-label'),'家居店');
  e.api.sceneChanged('station');const before=e.requests.length;
  for(const tab of [undefined,'shop','inbox'])assert.equal(await e.api.showWarehouse(tab),false);
  e.api.handleHotspot('homeDecoration');await settle();assert.equal(e.requests.length,before);assert.equal(e.api.visible,false);assert.deepEqual(e.scenes,[]);
});

test('an opening abandoned on exit cannot replace or close a newer own-home drawer',async()=>{
  const e=setup(),oldOpening=e.api.showWarehouse(),catalog=e.requests[0],oldHome=e.requests[1];
  e.api.sceneChanged('peanut3');e.api.sceneChanged('home');const latestOpening=e.api.showWarehouse();const latestHome=e.requests.at(-1),latestPanel=e.get('#homeLayer');
  e.ack(catalog,{furniture:FURNITURE});e.ack(latestHome,{home:{...e.state,inventory:[{itemId:'14017',owned:2,available:2}]}});await latestOpening;
  assert.equal(e.get('.home-preview-count').textContent,'可用 2 / 拥有 2');
  e.ack(oldHome,{home:{...e.state,inventory:[]}});await oldOpening;
  assert.equal(e.get('#homeLayer'),latestPanel);assert.equal(e.api.visible,true);assert.equal(e.get('.home-preview-count').textContent,'可用 2 / 拥有 2');assert.equal(e.requests.length,3);assert.deepEqual(e.scenes,[]);
});
