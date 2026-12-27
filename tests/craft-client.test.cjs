const test=require('node:test'),assert=require('node:assert/strict');
const {setup,settle}=require('./helpers/craft-client-fixture.cjs');
async function loaded(e,{canCraft=false,revision=e.profile.revision}={}){const {craftCatalog}=await import('../server/craft-catalog.mjs'),catalog=craftCatalog(),state={owner:{account:e.profile.account},materials:Object.fromEntries(catalog.materials.map(m=>[m.id,canCraft?10:0])),recipes:catalog.recipes.map(r=>({id:r.id,owned:false,canCraft}))};const p=e.api.open();await settle();e.requests[0].resolve(catalog);await settle();e.requests[1].resolve({profile:{...e.profile,revision},craft:state});await p;return {catalog,state};}
test('real NodeList semantics render four real empty-inventory recipes without money actions or reload loops',async()=>{const e=setup();await loaded(e);assert.equal(e.api.visible,true);assert.equal(e.requests.length,2);assert.equal(e.get('.craft-message'),null);assert.match(e.document.body.textContent,/0 \/ 2/);assert.equal(e.button('打造黑墨水').disabled,true);assert.equal(e.button('购买黑墨水需39盒晶').disabled,true);assert.equal(e.button('兑换盒晶').disabled,true);assert.equal(e.profile.coins,2718);});
test('pending craft blocks duplicate and detached controls; genuine receipt changes inventory only after acknowledgement',async()=>{const e=setup(),{state}=await loaded(e,{canCraft:true});e.context.BoxAPI.adopt=p=>{e.update(p);return e.profile;};const control=e.button('打造黑墨水');control.click();control.click();assert.equal(e.requests.length,3);const body=e.requests[2].options.body;assert.equal(body.recipeId,'10276');assert.match(body.requestId,/^[a-f0-9-]{36}$/);assert.equal(e.profile.coins,2718);assert.equal(e.button('关闭公民打造').disabled,false);e.requests[2].resolve({requestId:body.requestId,item:{id:'10276',quantity:1},receiptId:'server-receipt',profile:{...e.profile,revision:5,coins:2618,inventory:{...e.profile.inventory,caps:[['10276','黑墨水',0,'Infinity']]}},craft:{...state,recipes:state.recipes.map(r=>r.id==='10276'?{...r,owned:true,canCraft:false}:r)}});await settle();assert.equal(e.profile.coins,2618);assert.equal(e.get('.craft-presentation').dataset.phase,'crafting');assert.equal(e.button('打造黑墨水').disabled,true);e.advance(2450);e.advance(2050);assert.equal(e.button('打造黑墨水'),undefined);assert.match(e.document.body.textContent,/打造成功/);assert.equal(e.requests.length,3);control.click();assert.equal(e.requests.length,3);});

function rows(e){return Array.from(e.document.body.querySelectorAll('.craft-row')).map(row=>row.dataset.recipeId);}
function acknowledgement(e,state,request,{id=request.options.body.recipeId,receiptId='actual-receipt',quantity=1,revision=5}={}){return {requestId:request.options.body.requestId,item:{id,quantity},receiptId,profile:{...e.profile,revision,coins:e.profile.coins-100,inventory:{...e.profile.inventory,caps:[[id,'实际成品',0,'Infinity']]}},craft:{...state,recipes:state.recipes.map(r=>r.id===id?{...r,owned:true,canCraft:false}:r)}};}
test('five recovered recipes paginate without inventing the unseen source pages',async()=>{const e=setup();await loaded(e,{canCraft:true});assert.deepEqual(rows(e),['10276','10277','10310','10278']);assert.match(e.document.body.textContent,/1 \/ 2/);const detached=e.button('下一页配方');detached.click();assert.deepEqual(rows(e),['10311']);assert.match(e.document.body.textContent,/2 \/ 2/);assert.equal(e.button('下一页配方').disabled,true);assert.equal(e.get('.craft-cap-image').src,'/legacy/life/episode2/craft-icon-10311.png');detached.click();assert.deepEqual(rows(e),['10311']);e.button('上一页配方').click();assert.deepEqual(rows(e),['10276','10277','10310','10278']);assert.equal(e.requests.length,2);});
test('confirmed toilet-paper presentation preserves old rows until +1 then gas mask fills the fourth row',async()=>{const e=setup(),{state}=await loaded(e,{canCraft:true});const oldNext=e.button('下一页配方');e.button('打造卫生纸').click();assert.equal(e.get('.craft-received'),null);const request=e.requests[2];request.resolve(acknowledgement(e,state,request));await settle();assert.equal(e.get('.craft-presentation').dataset.phase,'crafting');assert.deepEqual(rows(e),['10276','10277','10310','10278']);assert.equal(e.profile.inventory.caps.length,1);e.advance(2450);assert.equal(e.get('.craft-presentation').dataset.phase,'complete');assert.equal(e.get('.craft-complete-title').textContent,'打造完成');assert.equal(e.get('.craft-received'),null);e.advance(2050);assert.deepEqual(rows(e),['10276','10310','10278','10311']);assert.match(e.document.body.textContent,/1 \/ 1/);assert.equal(e.button('下一页配方').disabled,true);assert.equal(e.button('打造卫生纸'),undefined);assert.equal(e.get('.craft-received').getAttribute('aria-label'),'卫生纸获得1件');assert.equal(e.get('.craft-received-count').textContent,'+1');oldNext.click();assert.deepEqual(rows(e),['10276','10310','10278','10311']);e.advance(1799);assert.ok(e.get('.craft-received'));e.advance(1);assert.equal(e.get('.craft-received'),null);assert.equal(e.requests.length,3);assert.equal(e.profile.inventory.caps.length,1);});
test('crafting the last recovered-page item clamps the remaining list to page one',async()=>{const e=setup(),{state}=await loaded(e,{canCraft:true});e.button('下一页配方').click();e.button('打造防毒面具').click();const request=e.requests[2];request.resolve(acknowledgement(e,state,request));await settle();e.advance(2450);e.advance(2050);assert.deepEqual(rows(e),['10276','10277','10310','10278']);assert.match(e.document.body.textContent,/1 \/ 1/);assert.equal(e.button('下一页配方').disabled,true);assert.equal(e.button('打造防毒面具'),undefined);assert.equal(e.get('.craft-received').getAttribute('aria-label'),'防毒面具获得1件');});
test('foreign owner invalid quantity and missing receipt never adopt inventory or show a reward',async()=>{for(const defect of ['foreign','quantity','receipt']){const e=setup(),{state}=await loaded(e,{canCraft:true});e.button('打造卫生纸').click();const request=e.requests[2],reply=acknowledgement(e,state,request);if(defect==='foreign')reply.profile.account='9999999';if(defect==='quantity')reply.item.quantity=2;if(defect==='receipt')delete reply.receiptId;request.resolve(reply);await settle();assert.equal(e.profile.coins,2718,defect);assert.deepEqual(e.profile.inventory.caps,[],defect);assert.equal(e.get('.craft-received'),null,defect);assert.match(e.document.body.textContent,/回执还未确认/);e.button('打造卫生纸').click();assert.equal(e.requests[3].options.body.requestId,request.options.body.requestId);e.api.close();assert.equal(e.timerCount,0);}});
test('a delayed successful receipt preserves a newer live profile and reloads current owned state',async()=>{const e=setup(),{state}=await loaded(e,{canCraft:true});e.button('打造卫生纸').click();const request=e.requests[2],reply=acknowledgement(e,state,request,{revision:5});e.update({...e.profile,revision:8,coins:9999});request.resolve(reply);await settle();assert.equal(e.profile.revision,8);assert.equal(e.profile.coins,9999);assert.equal(e.requests.length,4);assert.equal(e.requests[3].url,'/api/craft');e.requests[3].resolve({profile:e.profile,craft:reply.craft});await settle();assert.equal(e.profile.coins,9999);assert.deepEqual(rows(e),['10276','10310','10278','10311']);assert.equal(e.get('.craft-presentation'),null);assert.equal(e.timerCount,0);});
test('leaving and changing accounts clear reward timers and prevent old receipts remounting',async()=>{for(const event of ['box:scenechanged','box:logout','pagehide','account']){const e=setup(),{state}=await loaded(e,{canCraft:true});e.button('打造卫生纸').click();const request=e.requests[2];request.resolve(acknowledgement(e,state,request));await settle();assert.equal(e.timerCount,3);if(event==='account')e.update({...e.profile,account:'7654321'});else e.emit(event,{id:'farm'});assert.equal(e.api.visible,false);assert.equal(e.timerCount,0);e.advance(1800);assert.equal(e.get('#craftLayer'),null);assert.equal(e.requests.length,3);}});
test('unknown network outcome retains the original nonce for deliberate retry, and leaving discards a late response',async()=>{const e=setup();await loaded(e,{canCraft:true});e.button('打造黑墨水').click();const request=e.requests[2];request.reject(Error('网络中断'));await settle();assert.equal(e.profile.coins,2718);e.button('打造黑墨水').click();assert.equal(e.requests[3].options.body.requestId,request.options.body.requestId);e.emit('box:scenechanged',{id:'farm'});assert.equal(e.api.visible,false);e.requests[3].resolve({requestId:request.options.body.requestId,item:{id:'10276'},receiptId:'late'});await settle();assert.equal(e.get('#craftLayer'),null);assert.equal(e.profile.coins,2718);});
test('lower profile revision retries once and cannot replace newer material counts or wallet',async()=>{const e=setup();e.context.BoxAPI.adopt=p=>{e.update(p);return e.profile;};const {state}=await loaded(e,{canCraft:true});const p=e.api.refresh();await settle();e.requests[2].resolve({profile:{...e.profile,revision:2,coins:999},craft:{...state,materials:{}}});await settle();assert.equal(e.requests.length,4);e.requests[3].resolve({profile:{...e.profile,revision:2,coins:999},craft:{...state,materials:{}}});await p;assert.equal(e.profile.coins,2718);assert.equal(e.button('打造黑墨水').disabled,false);assert.match(e.document.body.textContent,/打造资料已更新/);});

test('材料卡只展示真实来源，取消、旧控件和受限地图不能发起领取',async()=>{
  const e=setup();
  e.update({...e.profile,scene:'1',server:3});
  const calls=[];
  e.context.BoxGame.travelTo=(id,callbacks)=>{calls.push({id,callbacks});return true;};
  e.context.BoxGame.mapPermission=()=> '船上危险！不能使用地图！';
  await loaded(e);
  const route=e.button('卫生纸：查看三叶草来源');
  route.click();
  assert.match(e.get('.craft-confirm').textContent,/三叶草.*0.*3/);
  assert.equal(e.button('前往干巴巴湿地·修剪野花').disabled,true);
  assert.match(e.get('.craft-confirm').textContent,/船上危险/);
  assert.equal(e.button('前往吐哈拉沙漠·修剪仙人掌').disabled,true);
  e.button('返回配方').click();route.click();
  assert.equal(e.get('.craft-confirm'),null);
  assert.equal(calls.length,0);assert.equal(e.requests.length,2);
  e.button('黑墨水：查看丫丫棍来源').click();
  assert.match(e.get('.craft-confirm').textContent,/花生星球/);
  assert.equal(e.button('前往花生星球·修理太空车'),undefined);
});

test('本地采集预选垃圾箱的正确动作，返回配方重读库存，不替玩家执行',async()=>{
  const e=setup(),calls=[];
  e.update({...e.profile,scene:'1',server:2});
  e.context.BoxStationInteractions={openMaterial(...args){calls.push(args);return true;}};
  e.context.BoxGame.travelTo=()=>assert.fail('同场景不应切图');
  const {state}=await loaded(e);
  e.button('牛皮纸帽：查看丫丫棍来源').click();
  const inspect=e.button('就在这里·修理车站垃圾箱');inspect.click();inspect.click();
  await settle();
  assert.equal(e.api.visible,false);assert.equal(calls.length,1);
  const [materialId,returnToBook]=calls[0];
  assert.equal(materialId,'71000017');assert.equal(e.requests.length,2);
  returnToBook();await settle();
  assert.equal(e.requests.at(-1).url,'/api/craft');
  e.requests.at(-1).resolve({profile:e.profile,craft:{...state,materials:{...state.materials,[materialId]:1}}});
  await settle();assert.equal(e.api.visible,true);
  assert.match(e.button('牛皮纸帽：查看丫丫棍来源').textContent,/1 \/ 5/);
  assert.equal(e.requests.some(r=>r.options?.method==='POST'),false);
});

test('取材指路 · 野花和树屋按所选物件打开，异地另列白水晶与丫丫棍路线',async()=>{
  for(const label of ['魔法树屋','野花']){
    const e=setup(),calls=[];
    e.update({...e.profile,scene:'7',server:3});e.context.BoxScenes={current:'7'};
    e.context.BoxStationInteractions={openMaterial(...args){calls.push(args);return true;}};
    await loaded(e);
    e.button('红兔兔：查看初级白水晶来源').click();
    const text=e.get('.craft-confirm').textContent;
    assert.match(text,/吐哈拉沙漠 → 金字塔 · 观赏小金字塔/);
    assert.match(text,/巴拉布城东 → 盒子广场 · 观赏喷水池/);
    e.button('返回配方').click();
    e.button('黑墨水：查看丫丫棍来源').click();
    assert.match(e.get('.craft-confirm').textContent,/码头乘船 → 海滩 · 修理椰子树/);
    e.button('返回配方').click();
    e.button('红兔兔：查看嫩树叶来源').click();
    e.button('就在这里·采摘'+label).click();await settle();
    assert.equal(calls.length,1);
    assert.equal(calls[0][0],'71000015');assert.equal(calls[0][2],label);
    assert.equal(typeof calls[0][1],'function');
  }
});
test('从车站出发：等到场景及资料都就绪才选野花，返回恢复原来的第二页',async()=>{
  const e=setup(),trips=[],actions=[];let confirm;
  e.update({...e.profile,scene:'1',server:2});
  e.context.BoxScenes={current:'1'};
  e.context.BoxGame.travelTo=(id,callbacks)=>{trips.push({id,callbacks});return true;};
  e.context.BoxOnline={ensureSceneProfile:()=>new Promise(resolve=>{confirm=resolve;})};
  e.context.BoxStationInteractions={openMaterial(...args){actions.push(args);return true;}};
  const {state}=await loaded(e);
  e.button('下一页配方').click();e.button('防毒面具：查看嫩树叶来源').click();
  e.button('前往干巴巴湿地·采摘野花').click();
  assert.equal(trips.length,1);assert.equal(trips[0].id,'7');
  assert.equal(e.api.visible,false);assert.equal(actions.length,0);
  e.context.BoxScenes.current='7';e.emit('box:scenechanged');
  trips[0].callbacks.onReady();await settle();
  assert.equal(actions.length,0);
  e.update({...e.profile,scene:'7',revision:5});confirm(e.profile);await settle();
  assert.equal(actions.length,1);assert.equal(actions[0][0],'71000015');
  actions[0][1]();await settle();
  e.requests.at(-1).resolve({profile:e.profile,craft:state});await settle();
  assert.deepEqual(rows(e),['10311']);assert.equal(e.get('.craft-pages').textContent,'2 / 2');
});

test('资料同步中换场、换号或另开面板，迟到的采集入口都不重开',async()=>{
  for(const mode of ['scene','account','close','pagehide']){
    const e=setup(),trips=[];let resolve;
    e.update({...e.profile,scene:'1',server:3});e.context.BoxScenes={current:'1'};
    e.context.BoxOnline={ensureSceneProfile:()=>new Promise(done=>{resolve=done;})};
    e.context.BoxStationInteractions={openMaterial(){assert.fail('stale trip');}};
    e.context.BoxGame.travelTo=(id,c)=>trips.push(c);
    await loaded(e);
    e.button('红兔兔：查看初级白水晶来源').click();
    e.button('前往妞妞小庄·观赏彩色气球').click();
    e.context.BoxScenes.current='5';e.emit('box:scenechanged');trips[0].onReady();await settle();
    if(mode==='scene'){e.context.BoxScenes.current='6';e.emit('box:scenechanged');}
    if(mode==='account')e.update({...e.profile,account:'1000022'});
    if(mode==='close')e.context.BoxGame.closePanels();
    if(mode==='pagehide')e.emit('pagehide');
    e.update({...e.profile,scene:'5',revision:5});resolve(e.profile);await settle();
    assert.equal(e.api.visible,false);assert.equal(e.requests.length,2);
  }
});

test('来源卡可用 Esc 退回材料；地图加载拒绝或超时不误入其他互动、不扣款',async()=>{
  const e=setup(),messages=[];
  e.update({...e.profile,scene:'1',server:1});
  e.context.BoxGame.travelTo=()=>false;
  e.context.swal=o=>messages.push(o.text);
  e.context.BoxStationInteractions={openMaterial:()=>assert.fail('资料没有同步，不得预选')};
  e.context.BoxOnline={ensureSceneProfile:()=>Promise.reject(Error('未连接'))};
  await loaded(e);
  const label='黑墨水：查看幼毛虫来源';
  e.button(label).click();
  e.get('.craft-layer').emit('keydown',{key:'Escape'});
  assert.equal(e.document.activeElement,e.button(label));
  assert.equal(e.get('.craft-confirm'),null);
  e.button('卫生纸：查看三叶草来源').click();
  e.button('前往干巴巴湿地·修剪野花').click();
  assert.equal(e.api.visible,true);
  e.button('返回配方').click();
  e.button(label).click();
  e.button('就在这里·给车站小狗挠痒痒').click();await settle();
  assert.equal(e.api.visible,false);
  assert.match(messages[0],/车站小狗.*挠痒痒/);
  assert.equal(e.requests.length,2);
});
