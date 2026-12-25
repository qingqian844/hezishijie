const test=require('node:test');
const assert=require('node:assert/strict');
const {setup,button,shopCard,settle}=require('./helpers/home-client-fixture.cjs');

async function open(initial='models',options={},load=true){
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  const {HOME_MODELS}=await import('../server/home-model-catalog.mjs');
  const {rules,furniture,patterns,themes,showroomPreviews}=lifeCatalog();
  const e=setup({rules,furnitureCatalog:furniture,patterns,themeCatalog:themes,showroomPreviews,initialScene:'mushroom1',...options});
  e.state.workshop={day:'2026-12-14',quantities:{},explored:[],collected:{}};
  e.catalog=HOME_MODELS;e.audio=[];
  e.context.BoxMusicWeek={audition:key=>e.audio.push(key)};
  await e.open(initial);
  if(load&&['models','materials'].includes(initial)){
    assert.equal(e.requests.at(-1).url,'/api/home/models');
    e.ack(e.requests.at(-1),HOME_MODELS);await settle();
  }
  return e;
}
const body=e=>JSON.parse(JSON.stringify(e.requests.at(-1).options.body));
const press=(e,name)=>{const btn=button(e,name);assert.ok(btn,name);assert.ok(!btn.disabled,name);btn.click();};
const cards=e=>e.get('.home-model-grid').querySelectorAll('.home-model-card');
const stock=[{itemId:'14254',owned:3,available:2}];

test('4 previews per drawer page, seven filters and a fully interactive final sheet with no extra catalog requests',async()=>{
  const e=await open();
  assert.equal(cards(e).length,4);
  assert.equal(e.get('.home-drawer-page').textContent,'1/8');
  assert.deepEqual(cards(e).map(card=>card.dataset.modelId),['tour-guest','tour-study','tour-bedroom','32000027']);
  const requests=e.requests.length;
  for(const category of ['实景',...e.catalog.categories]){
    press(e,category);
    const seen=[];
    while(true){
      for(const card of cards(e)){
        seen.push(card.dataset.modelId);
        const model=e.catalog.rooms.find(r=>r.id===card.dataset.modelId);
        assert.equal(card.querySelectorAll('.home-model-object').length,model.pieces.length);
      }
      if(e.get('.home-drawer-next').disabled)break;
      e.get('.home-drawer-next').click();
    }
    assert.deepEqual(seen,e.catalog.rooms.filter(r=>category==='实景'?r.video:r.category===category).map(r=>r.id));
  }
  press(e,'全部');for(let i=0;i<7;i++)press(e,'下一页');
  assert.equal(cards(e).length,2);
  cards(e)[1].click();
  assert.match(e.get('#homeTour').getAttribute('aria-label'),/样板房/);
  assert.equal(e.get('.home-warehouse').inert,true);
  e.key(e.get('#homeTour'),'Escape');
  assert.equal(e.get('#homeTour'),null);assert.equal(e.get('.home-warehouse').inert,false);
  assert.equal(e.get('.home-drawer-page').textContent,'8/8');assert.equal(e.requests.length,requests);
});

test('pattern interaction waits for acknowledgement, ignores a second tap, and lands on a matching material',async()=>{
  const e=await open(),n=e.requests.length;
  press(e,'参观音乐客厅');
  assert.equal(e.get('.home-tour-name').textContent,'音响双人沙发');
  assert.match(e.get('.home-pattern-image').style.backgroundImage,/patterns\/32000027\.svg/);
  press(e,'选择多彩架子鼓，2号');assert.deepEqual(e.audio,['drums']);
  const click=button(e,'互动找材料');click.click();click.click();
  assert.equal(e.requests.length,n+1);assert.equal(e.requests.at(-1).url,'/api/home/action');
  assert.deepEqual(body(e),{action:'collectModel',room:'mushroom1',day:'2026-12-14',pieceId:'30010299',modelId:'32000027'});
  assert.equal(e.get('.home-model-stamp'),null);
  const workshop={...e.state.workshop,collected:{30010299:'31000009'},explored:['30010299'],quantities:{31000009:1}};
  e.ack(e.requests.at(-1),{home:{...e.state,workshop},materialId:'31000009',message:'找到了七彩油漆桶 × 1'});
  await settle();assert.equal(button(e,'今日已互动').disabled,true);
  assert.match(e.get('.home-tour-result').textContent,/七彩油漆桶/);
  assert.equal(e.get('.home-tour-strip').querySelectorAll('.home-model-stamp').length,1);
  press(e,'查看材料仓库');assert.equal(e.get('#homeTour'),null);
  assert.equal(e.get('.home-materials').children.length,6);
  press(e,'已有');assert.equal(e.get('.home-materials').children.length,1);
  press(e,'全部');press(e,'下一页');assert.equal(e.get('.home-materials').children.length,4);
  press(e,'小铁钉，已有0，去找电器类家具');
  assert.match(e.get('.home-model-caption').textContent,/寻找电器/);
  cards(e)[0].click();assert.match(e.get('.home-tour-desc').textContent,/电器/);
  assert.match(e.get('.home-tour-rewards').textContent,/小铁钉/);
  assert.equal(e.requests.length,n+1);
});

test('catalog errors are recoverable; only server-confirmed workshop changes earn a check mark',async()=>{
  const e=await open('models',{},false);
  e.requests.at(-1).reject(Error('暂时断线'));await settle();
  assert.match(e.get('.home-model-loading').textContent,/暂时断线/);
  press(e,'重试');e.ack(e.requests.at(-1),e.catalog);await settle();
  press(e,'参观音乐客厅');press(e,'互动找材料');
  e.ack(e.requests.at(-1),{home:e.state,materialId:'31000005',message:'不可信回执'});await settle();
  assert.match(e.get('.home-tour-result').textContent,/材料还未确认/);
  assert.equal(e.get('.home-model-stamp'),null);
  press(e,'互动找材料');
  e.requests.at(-1).reject(Object.assign(Error('新的一天到了'),{code:'MODEL_DAY_CHANGED'}));await settle();
  assert.equal(e.requests.at(-1).url,'/api/home');
  e.ack(e.requests.at(-1),{home:{...e.state,workshop:{...e.state.workshop,day:'2026-12-15'}}});await settle();
  press(e,'互动找材料');assert.equal(body(e).day,'2026-12-15');
  e.api.sceneChanged('home');e.requests.at(-1).reject(Error('过期操作'));await settle();
  assert.equal(e.get('#homeTour'),null);assert.equal(e.get('#homeLayer'),null);
});

test('tour-to-shop jump highlights the matching SKU on its actual page and returns to the same seat',async()=>{
  const e=await open('models',{inventory:stock});
  press(e,'参观琴键书房');press(e,'选择浪漫咖啡桌，4号');
  assert.equal(e.get('.home-tour-name').textContent,'浪漫咖啡桌');
  assert.match(e.get('.home-tour-desc').textContent,/可用 2 件.*520/);
  press(e,'在家居店查看');
  assert.match(shopCard(e,'14254').className,/home-highlight/);
  press(e,'返回样板房');assert.equal(e.get('.home-tour-name').textContent,'浪漫咖啡桌');
  e.get('.home-tour-wall-link').click();
  assert.match(shopCard(e,'local-paradise').className,/home-highlight/);
  press(e,'返回样板房');press(e,'返回样板房列表');
  const n=e.requests.length;
  press(e,'参观星空卧室');assert.equal(e.get('.home-tour-strip').children.length,32);
  press(e,'选择章鱼钢琴，18号');assert.equal(e.audio.length,1);
  assert.equal(e.requests.length,n);
});

test('applying a tour is confirmed twice, uses exact stock slots and returns to the room with the drawer folded',async()=>{
  const e=await open('models',{inventory:stock});
  press(e,'参观琴键书房');
  const n=e.requests.length;
  press(e,'摆放已有的 2 件');assert.ok(button(e,'在家居店查看').disabled);
  const stage=e.get('#homeTour').querySelector('.home-tour-stage');
  assert.deepEqual(stage.querySelectorAll('.home-model-object').map(p=>p.dataset.slot),['3','5']);
  assert.equal(stage.querySelector('.home-tour-wall').src,'/map/mushroom1.jpg');
  assert.equal(e.get('#homeTour').querySelectorAll('.home-missing-piece').length,10);
  e.key(e.get('#homeTour'),'Escape');assert.ok(e.get('#homeTour'));
  assert.equal(e.requests.length,n);
  press(e,'摆放已有的 2 件');press(e,'确认摆放 2 件');
  assert.deepEqual(body(e),{action:'applyTour',room:'mushroom1',modelId:'tour-study',slots:[3,5]});
  const placements=[3,5].map(i=>({...e.catalog.rooms[1].pieces[i],id:'p'+i,room:'mushroom1'}));
  const home={...e.state,inventory:[{...stock[0],available:0}],placements};
  e.ack(e.requests.at(-1),{home,modelId:'tour-study',placed:2,message:'已摆好 2 件已有家具。'});
  await settle();
  assert.equal(e.get('#homeTour'),null);
  assert.ok(e.get('.home-drawer-toggle'));
  assert.equal(e.get('#homeFurniture').querySelectorAll('.home-furniture').length,2);
  assert.equal(e.requests.length,n+1);
  e.get('.home-drawer-toggle').click();press(e,'样板房');press(e,'参观琴键书房');
  assert.ok(button(e,'仅可布置空房间').disabled);
});

test('outdoors and another owner never expose a working apply or collect command',async()=>{
  const e=await open('models',{initialScene:'home',inventory:stock});
  press(e,'参观琴键书房');assert.equal(button(e,'摆放已有的 2 件'),undefined);
  press(e,'返回样板房列表');press(e,'参观音乐客厅');
  assert.equal(button(e,'回房间后互动').disabled,true);
  press(e,'进入格子屋');assert.deepEqual(e.scenes,['mushroom1']);assert.equal(e.get('#homeTour'),null);
  e.api.setOwner('1989264');
  assert.equal(await e.api.showWarehouse('models'),false);
});

test('expanded catalog preserves filmed pages and puts all 38 additional SKUs in reachable category pages',async()=>{
  const e=await open('shop'),seen=new Set();
  const {ROOM_FURNITURE}=await import('../server/room-furniture.mjs');
  assert.equal(button(e,'灯具').title,'电器（灯具）');
  for(const label of ['柜子','床','桌椅','灯具','装饰']){
    press(e,label);
    if(label==='灯具')assert.equal(e.get('.home-drawer-page').textContent,'1/2');
    if(label==='装饰')assert.equal(e.get('.home-drawer-page').textContent,'1/5');
    while(true){
      for(const btn of e.get('.home-shop-grid').querySelectorAll('.home-furniture-card'))seen.add(btn.dataset.itemId);
      if(e.get('.home-drawer-next').disabled)break;
      e.get('.home-drawer-next').click();
    }
  }
  for(const item of ROOM_FURNITURE)assert.ok(seen.has(item.id),item.name);
  assert.ok(!e.requests.some(r=>r.url==='/api/home/models'));
});

test('walking leaves both input and view clear; drawer can target each copy in the current room without touching another',async()=>{
  const placements=['a','b','c'].map((id,i)=>({id,room:i===0?'garden1':'mushroom1',itemId:'14254',x:i*50+425,y:474,rotation:0}));
  const e=await open('warehouse',{inventory:[{itemId:'14254',owned:3,available:0}],placements});
  const count=e.requests.length;
  assert.equal(e.get('#homeFurniture').inert,false);
  press(e,'已摆放');press(e,'调整位置');
  assert.equal(e.get('.home-drawer-toggle').getAttribute('aria-expanded'),'false');
  assert.equal(e.get('.selected').dataset.placementId,'b');
  button(e,'定位下一件浪漫咖啡桌','#homeFurniture').click();
  assert.equal(e.get('.selected').dataset.placementId,'c');
  assert.match(e.get('.home-next-copy').textContent,/2\/2/);
  press(e,'展开家具仓库');
  assert.equal(e.get('#homeFurnitureControls'),null);
  press(e,'调整本屋');
  const table=e.get('[data-placement-id="b"]');
  table.click();assert.equal(e.get('.selected').dataset.placementId,'b');
  press(e,'展开家具仓库');press(e,'关闭家具仓库');
  assert.equal(e.get('#homeFurniture').inert,true);
  assert.match(e.get('#homeFurniture').className,/home-walking/);
  table.click();table.fire('pointerdown',{clientX:475,clientY:470});
  table.fire('pointermove',{clientX:800,clientY:450});table.fire('pointerup');
  assert.equal(e.requests.length,count);assert.equal(e.get('#homeFurnitureControls'),null);
});

test('a long-open model house refreshes at server midnight while keeping the current preview',async()=>{
  const e=await open();
  const task=e.api.refresh(),serverTime=Date.parse('2026-12-14T23:59:57+08:00');
  e.ack(e.requests.at(-1),{serverTime,home:{...e.state,workshop:{...e.state.workshop,
    collected:{30010296:'31000005'},quantities:{31000005:1}}}});
  await task;press(e,'参观音乐客厅');
  assert.ok(button(e,'今日已互动').disabled);
  const pending=[...e.timers].filter(([,v])=>v.delay>2000&&v.delay<=3150);
  assert.equal(pending.length,1);
  e.fireTimer(pending[0][0]);
  assert.equal(e.requests.at(-1).url,'/api/home');
  e.ack(e.requests.at(-1),{serverTime:serverTime+3500,home:{...e.state,workshop:{...e.state.workshop,day:'2026-12-15',collected:{}}}});
  await settle();assert.match(e.get('.home-tour-result').textContent,/新的一天/);
  assert.equal(button(e,'互动找材料').disabled,false);
  assert.match(e.get('.home-tour-rewards').textContent,/粉色颜料 × 1/);
  e.api.close();assert.equal([...e.timers].filter(([,v])=>v.delay>=86400000-1000).length,0);
});

test('a changed warehouse refuses the old confirmation and recalculates the number of matching chairs',async()=>{
  const e=await open('models',{inventory:stock});
  press(e,'参观琴键书房');press(e,'摆放已有的 2 件');press(e,'确认摆放 2 件');
  e.requests.at(-1).reject(Object.assign(Error('仓库有变化'),{code:'TOUR_STOCK_CHANGED'}));await settle();
  assert.equal(e.requests.at(-1).url,'/api/home');
  e.ack(e.requests.at(-1),{home:{...e.state,inventory:[{...stock[0],available:1}]}});await settle();
  assert.match(e.get('.home-tour-result').textContent,/仓库有变化/);
  assert.ok(button(e,'摆放已有的 1 件'));assert.equal(button(e,'确认摆放 2 件'),undefined);
  assert.equal(e.get('#homeFurniture').children.length,0);
});

test('yard blackboard and music sign respect home ownership and disappear on exit',async()=>{
  const e=await open(),acts=[];
  e.context.BoxHomeVisitors={open:()=>acts.push('visitors')};
  e.context.BoxDream={openWings:()=>acts.push('wing')};
  e.context.BoxSocial={openCard:owner=>acts.push(owner),goHome:()=>acts.push('home')};
  e.api.sceneChanged('home');
  const bell=e.get('#yardBulletin'),music=e.get('#yardMusic');
  bell.click();e.get('#yardWings').click();
  assert.deepEqual(acts,['visitors','wing']);
  e.api.setOwner('7777777');
  assert.ok(music.disabled);
  assert.match(bell.getAttribute('aria-label'),/房主名片/);
  music.click();bell.click();
  assert.deepEqual(acts,['visitors','wing','7777777']);
  e.api.setOwner('');e.api.sceneChanged('home');
  assert.equal(e.get('#mapContainer').querySelectorAll('.yard-details').length,1);
  assert.equal(music.disabled,false);
  e.api.sceneChanged('farm');bell.click();music.click();
  assert.equal(e.get('#homeYardDetails'),null);
  assert.equal(acts.length,3);
});

test('music sign waits for room readiness, shares the arrival read and shows the real four-piece model',async()=>{
  const e=await open();
  e.api.sceneChanged('home');
  let trip;
  e.context.BoxSocial={goHome:options=>{trip=options;}};
  const before=e.requests.length;
  e.get('#yardMusic').click();
  assert.equal(trip.scene,'mushroom1');assert.equal(e.get('#homeLayer'),null);
  e.api.sceneChanged(trip.scene);
  const ready=trip.onReady();
  assert.equal(e.requests.length,before+1);
  assert.equal(e.requests.at(-1).url,'/api/home');
  e.ack(e.requests.at(-1),{home:e.state});await ready;
  const tour=e.get('#homeTour');
  assert.match(tour.getAttribute('aria-label'),/音乐客厅/);
  assert.match(tour.textContent,/音响双人沙发/);
  assert.match(tour.textContent,/0\/4/);
  assert.equal(e.requests.length,before+1);
});

test('a delayed music room response cannot re-open a closed preview or leak it to a different host',async()=>{
  for(const action of ['close','visit','leave']){
    const e=await open('warehouse');
    let trip;e.context.BoxSocial={goHome:options=>{trip=options;}};
    e.api.sceneChanged('home');e.get('#yardMusic').click();
    await e.enter(trip.scene);
    const ready=trip.onReady();await settle();
    const catalog=e.requests.at(-1);
    assert.equal(catalog.url,'/api/home/models');
    if(action==='close')e.api.close();
    if(action==='visit')e.api.setOwner('7777777');
    if(action==='leave')e.api.sceneChanged('home');
    e.ack(catalog,e.catalog);await ready;await settle();
    assert.equal(e.get('#homeTour'),null);
    assert.equal(e.get('#homeLayer'),null);
  }
});

test('music-week bulletin from the park opens the model or highlights the current theme, without starting a checkout',async()=>{
  for(const wallpaper of [false,true]){
    const e=await open();
    e.api.sceneChanged('2');
    let trip;e.context.BoxSocial={goHome:options=>{trip=options;}};
    const before=e.requests.length;e.api.musicVisit(wallpaper);
    assert.equal(trip.scene,'mushroom1');
    e.api.sceneChanged(trip.scene);const ready=trip.onReady();
    assert.equal(e.requests.length,before+1);assert.equal(e.requests.at(-1).url,'/api/home');
    e.ack(e.requests.at(-1),{home:e.state});await ready;
    if(wallpaper){
      const card=shopCard(e,'local-paradise');assert.ok(card);assert.match(card.className,/home-highlight/);
      assert.equal(e.context.document.activeElement,card);assert.match(card.textContent,/191/);
      assert.equal(e.get('.home-purchase-panel'),null);
      e.adopt({...e.profile,revision:e.profile.revision+1});
      assert.equal(e.context.document.activeElement,shopCard(e,'local-paradise'));
    }else assert.match(e.get('#homeTour').getAttribute('aria-label'),/音乐客厅/);
    assert.equal(e.requests.length,before+1);
  }
});
test('a bulletin house arrival is invalid after switching stations',async()=>{
  const e=await open();e.api.sceneChanged('2');let trip;
  e.context.BoxSocial={goHome:options=>{trip=options;}};
  e.api.musicVisit();await e.enter('mushroom1');e.adopt({...e.profile,server:93});
  await trip.onReady();assert.equal(e.get('#homeLayer'),null);
});

test('workshop: open a selected recipe from any sample, then return to the requested material or stock',async()=>{
  const e=await open('models',{inventory:[{itemId:'30010296',owned:1,available:1}]});
  const books=[];e.context.BoxCraft={open:({pieceId})=>books.push(pieceId)};
  press(e,'参观音乐客厅');press(e,'选择多彩架子鼓，2号');press(e,'查看配方');
  assert.deepEqual(books,['30010299']);assert.equal(e.api.visible,false);
  const finding=e.api.workshopVisit({group:'休闲',pieceId:'30010299'});
  assert.equal(e.requests.at(-1).url,'/api/home');
  e.ack(e.requests.at(-1),{home:e.state});await finding;
  assert.match(e.get('.home-tour-desc').textContent,/休闲/);
  assert.equal(e.get('.home-tour-name').textContent,'多彩架子鼓');
  e.api.close();
  const stock=e.api.workshopVisit({itemId:'30010296'});
  e.ack(e.requests.at(-1),{home:e.state});await stock;
  const card=e.get('[data-item-id="30010296"]');
  assert.equal(card.getAttribute('aria-pressed'),'true');
  assert.match(card.querySelector('.home-pattern-image').style.backgroundImage,/32000027/);
  assert.equal(button(e,'送礼物'),undefined);assert.equal(button(e,'出售'),undefined);
  assert.ok(button(e,'摆放'));
});
test('workshop: a visitor can see but not edit the owner’s model furniture, and delayed trips are fenced',async()=>{
  const placement={id:'p-sofa',itemId:'30010296',x:430,y:451,rotation:180,room:'mushroom1'};
  const e=await open('warehouse',{placements:[placement]});
  assert.ok(e.get('#homeFurniture').querySelector('.home-pattern-image'));
  e.api.close();
  const look=e.api.workshopVisit({group:'桌椅',pieceId:'30010296'}),slow=e.requests.at(-1);
  e.api.setOwner('1012122');e.ack(slow,{home:e.state});
  e.ack(e.requests.at(-1),{home:{...e.state,owner:{account:'1012122',name:'好友'}}});await look;await settle();
  assert.equal(e.api.visible,false);assert.equal(e.get('#homeTour'),null);
  const placed=e.get('#homeFurniture').querySelector('.home-furniture');
  assert.ok(placed.querySelector('.home-pattern-image'));
  assert.equal(placed.disabled,true);
});

test('workshop: following missing materials in another model can go back to the original recipe',async()=>{
  const e=await open('models'),books=[];
  e.context.BoxCraft={open:opts=>books.push({...opts})};
  e.state.workshop.collected={'30010296':'31000005'};
  e.api.close();
  const trip=e.api.workshopVisit({pieceId:'30010296',group:'桌椅'});
  e.ack(e.requests.at(-1),{home:e.state});await trip;
  assert.equal(e.get('.home-tour-name').textContent,'音乐魔方凳');
  press(e,'返回音响双人沙发配方');
  assert.deepEqual(books,[{pieceId:'30010296'}]);assert.equal(e.api.visible,false);
  await e.open('materials');press(e,'去打造');
  assert.deepEqual(books.at(-1),{furniture:true});assert.equal(e.api.visible,false);
});

async function album(e){
  e.api.close();e.get('.home-tool-album').click();
  e.ack(e.requests.at(-1),{home:e.state});await settle();
  const pick=name=>{
    const el=button(e,name,'#homeAlbum');assert.ok(el,name);assert.ok(!el.disabled,name);el.click();
  };
  pick('样板房');return pick;
}
test('图鉴看全套：30 间均可达，按娱乐室/卫生间筛选，互动、返回保留进度，物品图鉴不混入套间',async()=>{
  const e=await open('warehouse'),pick=await album(e);
  const req=e.requests.at(-1);assert.equal(req.url,'/api/home/models');
  assert.match(e.get('#homeAlbum').textContent,/载入/);
  e.ack(req,e.catalog);await settle();
  const visible=()=>e.get('#homeAlbum').querySelectorAll('.home-set-card');
  const n=e.requests.length,seen=[];
  for(let i=0;i<5;i++){
    const rows=visible();assert.equal(rows.length,6);
    seen.push(...rows.map(c=>c.dataset.modelId));
    if(i<4)pick('下一页');
  }
  assert.deepEqual(seen,e.catalog.rooms.map(r=>r.id));
  pick('娱乐室');assert.deepEqual(visible().map(c=>c.dataset.modelId),['32000007','32000018']);
  pick('卫生间');assert.equal(visible().length,4);pick('参观草莓浴室');
  assert.equal(e.get('#homeAlbum'),null);assert.equal(e.get('.home-tour-name').textContent,'草莓毛巾架');
  assert.equal(e.requests.length,n);
  press(e,'互动找材料');assert.equal(body(e).pieceId,'30010084');
  const workshop={...e.state.workshop,collected:{30010084:'31000006'},explored:['30010084'],quantities:{31000006:1}};
  e.ack(e.requests.at(-1),{home:{...e.state,workshop},materialId:'31000006',message:'小木刷 × 1'});await settle();
  press(e,'返回小家图鉴');assert.equal(e.get('#homeTour'),null);assert.equal(e.get('#homeLayer'),null);
  assert.equal(visible().length,4);
  assert.match(visible()[0].textContent,/已探索 1\/5/);
  assert.equal(e.context.document.activeElement,visible()[0]);
  pick('参观草莓浴室');assert.equal(e.get('.home-tour-name').textContent,'草莓立地柜');
  e.key(e.get('#homeTour'),'Escape');
  assert.equal(visible().length,4);pick('未拥有');
  assert.ok(e.get('.home-album-items'));assert.equal(e.get('.home-set-card'),null);
  assert.equal(e.requests.length,n+1);
});

test('样板房图鉴：目录失败可重试，离开、切页或换主人不能被迟到回执重新打开',async()=>{
  const e=await open('warehouse'),pick=await album(e);
  e.requests.at(-1).reject(Error('目录加载失败'));await settle();
  assert.match(e.get('#homeAlbum').textContent,/目录加载失败/);
  pick('重试');const pending=e.requests.at(-1);pick('已拥有');
  e.ack(pending,e.catalog);await settle();
  assert.ok(e.get('.home-album-items'));assert.equal(e.get('.home-set-card'),null);
  pick('样板房');const old=e.get('.home-set-card');
  pick('下一页');old.click();assert.equal(e.get('#homeTour'),null);
  const stale=e.get('.home-set-card');e.api.setOwner('9000000');stale.click();
  assert.equal(e.get('#homeAlbum'),null);assert.equal(e.get('#homeTour'),null);
  const b=await open('warehouse');await album(b);const req=b.requests.at(-1);
  b.api.close();b.ack(req,b.catalog);await settle();assert.equal(b.api.visible,false);
});

test('图鉴的实景布置进店、返回同一件后还可以回到实景分类；不影响仓库原来的返回',async()=>{
  const e=await open(),pick=await album(e);pick('实景');pick('参观琴键书房');
  press(e,'在家居店查看');press(e,'返回样板房');press(e,'返回小家图鉴');
  assert.equal(e.get('#homeAlbum').querySelectorAll('.home-set-card').length,3);
  e.api.close();await e.open('models');press(e,'参观音乐客厅');press(e,'返回样板房列表');
  assert.ok(e.get('.home-model-grid'));assert.equal(e.get('#homeAlbum'),null);
});

test('格子屋样板房 · 确认前可退出，旧按钮和重复点击无效，重开直达工具箱',async()=>{
 const e=await open(),room='mushroom1',modelId='32000027',books=[];
 e.adopt({...e.profile,server:1,revision:2});e.state.roomsLocked=false;
 e.context.BoxCraft={open:p=>books.push(p.pieceId)};
 press(e,'参观音乐客厅');const count=e.requests.length;
 press(e,'使用');const obsolete=button(e,'确认使用');
 assert.equal(button(e,'互动找材料').disabled,true);
 e.key(e.get('#homeTour'),'Escape');obsolete.click();assert.equal(e.requests.length,count);
 press(e,'使用');press(e,'取消');assert.equal(e.requests.length,count);
 press(e,'使用');press(e,'确认使用');const req=e.requests.at(-1),{requestId}=body(e);
 assert.deepEqual(body(e),{action:'useModel',server:1,room,modelId,planVersion:0,requestId});
 assert.match(requestId,/^[a-f0-9-]{36}$/);
 const modelPlans={[room]:{requestId,modelId,version:1}};
 e.ack(req,{home:{...e.state,modelPlans},room});await settle();
 assert.equal(e.get('#homeTour').querySelectorAll('.home-plan-box').length,4);
 const box=button(e,'打开多彩架子鼓工具箱');assert.ok(box);
 press(e,'停用');box.click();assert.deepEqual(books,[]);press(e,'取消');
 e.api.close();e.get('.home-tool-model').click();e.ack(e.requests.at(-1),{home:e.state});await settle();
 press(e,'打开多彩架子鼓工具箱');assert.equal(e.get('#homeTour'),null);
 assert.deepEqual(books,[e.catalog.rooms.find(r=>r.id===modelId).pieces[1].id]);
 e.api.setOwner('1012122');assert.equal(e.get('.home-tool-model'),null);
});

test('格子屋样板房 · 另一张图纸的回执不能点亮工具箱，重读当前图纸再换用',async()=>{
 const e=await open(),room='mushroom1';
 e.adopt({...e.profile,server:1,revision:2});
 e.context.BoxCraft={open:()=>assert.fail('旧图纸')};
 press(e,'参观音乐客厅');press(e,'使用');press(e,'确认使用');
 const req=e.requests.at(-1),modelPlans={[room]:{requestId:body(e).requestId,modelId:'32000011',version:1}};
 e.ack(req,{home:{...e.state,modelPlans},room});await settle();
 assert.match(e.requests.at(-1).url,/^\/api\/home/);assert.notEqual(e.requests.at(-1),req);
 e.ack(e.requests.at(-1),{home:e.state});await settle();
 assert.equal(e.get('#homeTour').querySelectorAll('.home-plan-box').length,0);
 assert.match(e.get('.home-tour-result').textContent,/核对最新/);
 press(e,'使用');assert.match(e.get('.home-tour-result').textContent,/换用/);
 press(e,'确认使用');assert.equal(body(e).planVersion,1);
});

async function musicPlan(){
 const e=await open(),modelId='32000027',room='mushroom1',pieces=e.catalog.rooms.find(r=>r.id===modelId).pieces;
 e.adopt({...e.profile,server:1,revision:2});e.context.BoxCraft={open:()=>assert.fail('布置不应打造')};
 e.state.modelPlans={[room]:{modelId,version:2,requestId:'old'}};
 e.state.inventory=pieces.slice(1).map((p,i)=>({itemId:p.id,owned:1,available:i===1?0:1}));
 press(e,'参观音乐客厅');press(e,'摆放已有的 2 件');
 const ack=(bad=false)=>{
  const {requestId}=body(e),layout=[{slot:1,id:'a'},{slot:3,id:'b'}];
  const placements=layout.map(({slot,id})=>{
   const {id:itemId,x,y,rotation}=pieces[slot];return {id,itemId,x,y,rotation,room};
  });
  if(bad)placements[0].x++;
  const home={...e.state,modelPlans:{[room]:{modelId,version:3,requestId,layout}},placements};
  e.ack(e.requests.at(-1),{room,home,placed:2,modelId,message:'已摆好 2 件。'});
 };
 return {e,ack,modelId,room};
}

test('使用中的图纸 · 只预览可用家具，取消、旧按钮、确认和仓库返回',async()=>{
 const {e,ack,modelId,room}=await musicPlan();
 const stale=button(e,'确认摆放 2 件'),count=e.requests.length;
 assert.equal(e.get('#homeTour').querySelectorAll('.home-model-object').length,2);
 assert.equal(e.get('#homeTour').querySelectorAll('.home-plan-box').length,0);
 assert.ok(button(e,'互动找材料').disabled);assert.ok(!button(e,'停用'));
 press(e,'取消');assert.equal(e.get('#homeTour').querySelectorAll('.home-plan-box').length,1);
 press(e,'摆放已有的 2 件');stale.click();assert.equal(e.requests.length,count);
 const yes=button(e,'确认摆放 2 件');yes.click();yes.click();assert.equal(e.requests.length,count+1);
 const {requestId}=body(e);
 assert.deepEqual(body(e),{action:'applyModel',modelId,room,requestId,slots:[1,3],server:1,planVersion:2});
 assert.match(requestId,/^[0-9a-f-]{36}$/);
 ack();await settle();assert.equal(e.get('#homeTour'),null);
 assert.equal(e.get('#homeFurniture').querySelectorAll('.home-furniture').length,2);
 e.get('.home-drawer-toggle').click();press(e,'样板房');press(e,'参观音乐客厅');
 assert.equal(button(e,'仅可布置空房间').disabled,true);
});

test('使用中的图纸 · 收据坐标不符时重新读房间，不提前提示成功',async()=>{
 const {e,ack}=await musicPlan(),unchanged=e.state;
 press(e,'确认摆放 2 件');ack(true);await settle();
 assert.equal(e.requests.at(-1).url,'/api/home');
 e.ack(e.requests.at(-1),{home:unchanged});await settle();
 assert.match(e.get('.home-tour-result').textContent,/重新核对/);
 assert.ok(button(e,'摆放已有的 2 件'));
 assert.equal(e.get('#homeFurniture').querySelectorAll('.home-furniture').length,0);
});

function springWalls(e){
  const script=require('node:fs').readFileSync('public/legacy/local-spring-walls.js','utf8');
  require('node:vm').runInNewContext(script,e.context);
}

test('春日试搭 · 蘑菇客厅保留六件家具、原选中格和图库，三张预览只读，联动定位两页商品',async()=>{
  const e=await open();springWalls(e);
  press(e,'客厅');
  while(!cards(e).some(c=>c.dataset.modelId==='32000009')){
    assert.ok(!e.get('.home-drawer-next').disabled);e.get('.home-drawer-next').click();
  }
  cards(e).find(c=>c.dataset.modelId==='32000009').click();
  const requests=e.requests.length;
  const tour=()=>e.get('#homeTour'),wall=()=>tour().querySelector('.home-tour-wall').src;
  const base=wall();tour().querySelectorAll('.home-tour-small')[2].click();
  for(const [name,key,id] of [['欢乐草莓园','berry','30010012'],['活力森林','grove','30010093'],['春意浓浓','spring','local-spring']]){
    press(e,'试搭春日背景');
    assert.equal(tour().querySelectorAll('.home-spring-chip').length,3);
    press(e,'试搭'+name);assert.ok(wall().endsWith('/'+key+'.svg'));
    assert.equal(tour().querySelectorAll('.home-model-object').length,6);
    assert.ok(!e.get('.home-spring-card').textContent.includes('魔力森林'));
    const old=button(e,'在家居店查看');press(e,'返回蘑菇客厅');old.click();
    assert.equal(wall(),base);assert.equal(tour().querySelectorAll('.home-tour-small')[2].getAttribute('aria-pressed'),'true');
    press(e,'试搭春日背景');press(e,'试搭'+name);press(e,'在家居店查看');
    assert.match(shopCard(e,id).className,/home-highlight/);
    shopCard(e,id).click();assert.equal(e.get('.home-purchase-price').textContent,'1000 盒币');
    assert.equal(!!e.get('.home-purchase-status').textContent,id!=='local-spring');
    e.get('.home-purchase-cancel').click();press(e,'返回样板房');
    assert.equal(wall(),base);assert.equal(e.requests.length,requests);
  }
});

test('春日试搭 · 商店第二页入口只在本页有效，换分类后迟到的目录不擅自开窗',async()=>{
  const e=await open('shop');springWalls(e);
  assert.ok(!e.get('.home-spring-poster'));press(e,'下一页');
  assert.ok(shopCard(e,'30010012')&&shopCard(e,'30010093'));
  const link=button(e,'去蘑菇客厅试搭');link.click();link.click();
  assert.equal(e.requests.filter(row=>row.url==='/api/home/models').length,1);
  const pending=e.requests.at(-1);press(e,'床');
  e.ack(pending,e.catalog);await settle();assert.ok(!e.get('#homeTour'));
  assert.ok(!e.get('.home-spring-poster'));press(e,'墙面');press(e,'下一页');
  press(e,'去蘑菇客厅试搭');await settle();
  assert.ok(e.get('.home-spring-card'));assert.equal(e.get('#homeTour').querySelectorAll('.home-model-object').length,6);
  assert.equal(e.requests.at(-1),pending);assert.equal(e.profile.coins,3000);
});

test('春日试搭 · 初次读取失败可直接重试，不必退出商店，试搭不发购买请求',async()=>{
  const e=await open('shop');springWalls(e);press(e,'下一页');
  press(e,'去蘑菇客厅试搭');const job=e.requests.at(-1);
  assert.equal(job.url,'/api/home/models');job.reject(Error('暂时断开'));await settle();
  assert.match(e.get('.home-spring-poster').textContent,/重试/);
  press(e,'去蘑菇客厅试搭');
  assert.notEqual(e.requests.at(-1),job);assert.equal(e.requests.at(-1).url,'/api/home/models');
  e.ack(e.requests.at(-1),e.catalog);await settle();
  press(e,'试搭欢乐草莓园');assert.ok(e.get('.home-spring-card'));
  assert.equal(e.requests.filter(r=>r.options?.method==='POST').length,0);
});
