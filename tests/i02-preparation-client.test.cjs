const test=require('node:test'),assert=require('node:assert/strict');
const {setup,settle,clone,avatar,combatSnapshot,preparedFighter,preparation,active,pending,packet,fighters}=require('./helpers/yinwei-duel-client-fixture.cjs');
const posts=e=>e.requests.filter(request=>request.options?.method==='POST');
const actions=(e,name)=>posts(e).filter(request=>request.options.body.action===name);
const prepare=e=>{const value=e.get('.yd-preparation');assert.ok(value,'Actual real-friend preparation board must exist');return value;};
function enterPreparation(e){
  const sent=posts(e).length;
  assert.equal(e.get('.yd-preparation'),null,'首次选择好友先进入院主道场');
  const start=e.button('进入战前准备');
  assert.ok(start?.isConnected&&!start.disabled);
  start.click();
  prepare(e);
  assert.equal(posts(e).length,sent,'查看装备和双方属性不应发出邀请');
}
const invite=e=>{const value=e.button('发起好友挑战');assert.ok(value,'Actual gold invite control must exist');return value;};
const a='1234567',b='7654321',c='7777777';
function kuntaPacket({account=a,revision=1,at=100000,current=null,opponents,ownCombat=combatSnapshot(),otherCombat=combatSnapshot({level:4,maxHp:93}),...extra}={}){
  const own=preparedFighter({account,name:account===a?'真正的甲':'真正的乙',combat:ownCombat}),other=preparedFighter({account:account===a?b:a,name:account===a?'真正的乙':'真正的甲',avatar:{...avatar,boxColor:'#123abc'},combat:otherCombat});
  return packet(current,{account,revision,at,preview:preparation(own),opponents:opponents??[{account:other.account,name:other.name,avatar:other.avatar,available:true,preparation:other}],...extra});
}
async function update(e,data){const task=e.api.refresh();e.ack(e.requests.at(-1),data);await task;await settle();}
const noBattle=e=>{assert.equal(e.entered,0);assert.equal(e.keyListenerCount,0);assert.equal(e.get('.yd-controls'),null);};

test('target preselection and refresh remain readonly with the selected-only source preparation until the gold fight control',async()=>{
  const e=setup();await e.load(packet(),{target:b});enterPreparation(e);prepare(e);assert.equal(posts(e).length,0);noBattle(e);
  assert.equal(e.get('.yd-friends'),null);assert.equal(e.get('.yd-mode'),null);assert.equal(e.get('.yd-refresh'),null);assert.equal(posts(e).length,0);noBattle(e);
  await update(e,packet(null,{revision:2,at:100010}));assert.equal(posts(e).length,0);assert.equal(invite(e).disabled,false);
  const before=clone(e.profile);invite(e).click();invite(e).click();assert.equal(actions(e,'invite').length,1);
  const request=actions(e,'invite')[0];assert.deepEqual(Object.keys(clone(request.options.body)).sort(),['action','requestId','target']);
  assert.equal(request.options.body.target,b);assert.match(request.options.body.requestId,/^[A-Za-z0-9_-]{8,80}$/);assert.equal(request.options.adoptProfile,false);
  assert.deepEqual(e.profile,before);noBattle(e);e.ack(request,packet(pending(),{revision:3}));await settle();e.api.close();
});

test('Kunta preparation displays supplied server avatars, equipment and twelve slots without consulting demonstration saves',async()=>{
  const ownCombat=combatSnapshot(),otherCombat=combatSnapshot({level:4,maxHp:93,stats:{base:{stamina:86,strength:7,agility:11},bonus:{stamina:7,strength:2,agility:3},total:{stamina:93,strength:9,agility:14}},equipment:{weapon:{itemId:'local:bamboo',name:'乙的竹剑'},talisman:null,auxiliary:Array(12).fill(null)}});
  ownCombat.equipment.auxiliary[1]={itemId:'local:stamina-charm',name:'甲的体力符'};
  const e=setup(),dto=kuntaPacket({ownCombat,otherCombat}),before=clone(dto);await e.load(dto,{target:b,combatMode:'kunta'});enterPreparation(e);
  const board=prepare(e);for(const text of ['真正的甲','真正的乙','真实木剑','乙的竹剑','甲的体力符'])assert.ok(board.textContent.includes(text)||Array.from(board.querySelectorAll('img')).some(image=>image.alt===text),text);
  assert.equal(board.dataset.mode,'kunta');assert.equal(board.dataset.frozen,'false');
  const me=e.get('.yd-side-me'),other=e.get('.yd-side-en');assert.equal(me.dataset.account,a);assert.equal(other.dataset.account,b);
  assert.deepEqual(Array.from(me.querySelectorAll('dd'),value=>value.textContent),['Lv2','74','普通','9','12']);
  assert.deepEqual(Array.from(other.querySelectorAll('dd'),value=>value.textContent),['Lv4','93','普通','9','14']);
  for(const side of [me,other]){const slots=Array.from(side.querySelectorAll('.yd-preparation-slot'));assert.equal(slots.length,12);assert.deepEqual(slots.map(slot=>slot.dataset.slot),Array.from({length:12},(_,index)=>String(index)));}
  assert.equal(me.querySelector('[data-slot="1"]').getAttribute('aria-label'),'辅助位 2：甲的体力符');assert.equal(me.querySelector('[data-slot="11"]').getAttribute('aria-label'),'辅助位 12：昆塔 Lv20 开放');
  assert.ok(e.draws.some(call=>call.avatar.boxColor==='#123abc'));assert.ok(e.draws.some(call=>call.avatar.boxColor===avatar.boxColor));
  assert.equal(invite(e).disabled,false);assert.equal(posts(e).length,0);assert.deepEqual(dto,before);noBattle(e);e.api.close();
});

test('Kunta unregistered or missing opponent preparation never invents equipment or enables the challenge',async()=>{
  for(const missing of ['own','other']){const dto=kuntaPacket({ownCombat:missing==='own'?null:combatSnapshot(),otherCombat:missing==='other'?null:combatSnapshot()});
    const e=setup();await e.load(dto,{target:b,combatMode:'kunta'});enterPreparation(e);prepare(e);assert.equal(invite(e).disabled,true);invite(e).click();assert.equal(posts(e).length,0);noBattle(e);e.api.close();}
});

test('standard mode chosen before the friend ignores live Kunta equipment without making any request',async()=>{
  const e=setup(),dto=kuntaPacket();await e.load(dto,{combatMode:'kunta'});assert.equal(e.get('.yd-preparation'),null);
  const mode=e.get('.yd-mode');assert.ok(mode);mode.value='standard';mode.emit('change');await settle();
  e.button('挑战真正的乙（7654321）').click();enterPreparation(e);assert.equal(e.get('.yd-mode'),null);assert.equal(e.get('.yd-friends'),null);
  const board=prepare(e);assert.equal(board.querySelectorAll('.kunta-item-icon').length,0);assert.equal(board.textContent.includes('真实木剑'),false);assert.equal(posts(e).length,0);
  assert.equal(board.dataset.mode,'standard');for(const side of [e.get('.yd-side-me'),e.get('.yd-side-en')]){assert.deepEqual(Array.from(side.querySelectorAll('dd'),value=>value.textContent),['—','56','—','—','—']);assert.equal(side.querySelector('[data-slot="1"]').getAttribute('aria-label'),'辅助位 2：标准对战不使用装备');}
  invite(e).click();assert.equal(actions(e,'invite').length,1);assert.equal(Object.hasOwn(actions(e,'invite')[0].options.body,'combatMode'),false);
  e.ack(actions(e,'invite')[0],packet(pending(),{revision:2}));await settle();e.api.close();
});

test('incoming Kunta invitation uses actual participant identity and stored mode, and only its gold button accepts',async()=>{
  const incoming=pending({combatMode:'kunta',challenger:{account:a,name:'真正的甲'},recipient:{account:b,name:'真正的乙'}}),e=setup({deferPreparationArt:true});
  e.update({account:b},{emit:false});await e.load(kuntaPacket({account:b,current:incoming}),{combatMode:'standard'});
  assert.equal(prepare(e).dataset.mode,'kunta');assert.equal(e.get('.yd-side-me').dataset.account,b);assert.equal(e.get('.yd-side-en').dataset.account,a);assert.equal(posts(e).length,0);noBattle(e);for(const image of e.images)image.load();await settle();assert.equal(posts(e).length,0);noBattle(e);
  const control=e.button('接受好友挑战');assert.ok(control);assert.equal(control.disabled,false);control.click();
  assert.equal(actions(e,'accept').length,1);assert.deepEqual(Object.keys(clone(actions(e,'accept')[0].options.body)).sort(),['action','duelId','requestId']);
  assert.equal(actions(e,'accept')[0].options.body.duelId,incoming.id);assert.equal(posts(e).some(request=>request.options.body.action==='ready'),false);
  e.ack(actions(e,'accept')[0],packet(active({phase:'countdown',startsAt:102700}),{account:b,revision:2}));await settle();e.api.close();
});

test('outgoing waiting preparation never accepts, and explicit cancellation still only names the server duel',async()=>{
  const e=setup();await e.load(packet(pending()));prepare(e);assert.equal(posts(e).length,0);assert.equal(e.button('接受好友挑战'),undefined);
  const fight=e.get('.yd-fight');assert.ok(fight);assert.equal(fight.disabled,true);fight.click();assert.equal(posts(e).length,0);
  e.button('撤回挑战邀请').click();assert.equal(actions(e,'cancel').length,1);assert.deepEqual(Object.keys(clone(actions(e,'cancel')[0].options.body)).sort(),['action','duelId','requestId']);
  e.ack(actions(e,'cancel')[0],packet(null,{revision:2,history:[pending({status:'cancelled'})]}));await settle();e.api.close();
});

test('disconnected former candidate/fight nodes cannot choose a replaced target or write a challenge',async()=>{
  const opponents=[{account:b,name:'真正的乙',avatar,available:true},{account:c,name:'真实第三人',avatar,available:true}],e=setup();await e.load(packet(null,{opponents}));
  const staleCandidate=e.button('挑战真正的乙（7654321）'),staleThird=e.button('挑战真实第三人（7777777）');staleCandidate.click();enterPreparation(e);const staleFight=invite(e);
  assert.equal(staleThird.isConnected,false);staleThird.click();assert.equal(e.get('.yd-side-en').dataset.account,b);assert.equal(posts(e).length,0);
  await update(e,packet(null,{revision:2,opponents:opponents.slice(1)}));e.button('挑战真实第三人（7777777）').click();enterPreparation(e);assert.equal(staleCandidate.isConnected,false);assert.equal(staleFight.isConnected,false);
  staleCandidate.click();staleThird.click();staleFight.click();assert.equal(posts(e).length,0);invite(e).click();assert.equal(actions(e,'invite').length,1);assert.equal(actions(e,'invite')[0].options.body.target,c);
  e.ack(actions(e,'invite')[0],packet(pending({recipient:{account:c,name:'真实第三人'}}),{revision:3,opponents}));await settle();e.api.close();
});

test('authoritative candidate removal disables or removes a selected fight instead of submitting an unavailable target',async()=>{
  const e=setup();await e.load(packet(),{target:b});enterPreparation(e);const stale=invite(e);await update(e,packet(null,{revision:2,opponents:[]}));
  stale.click();const current=e.button('发起好友挑战');assert.ok(!current||current.disabled);current?.click();assert.equal(posts(e).length,0);noBattle(e);e.api.close();
});

test('late preparation GET and old gold nodes cannot revive a closed, departed or switched account panel',async()=>{
  for(const trigger of [e=>e.api.close(),e=>e.update({account:'8888888'}),e=>e.update({server:2}),e=>e.update({scene:'midao'}),e=>e.emit('box:logout'),e=>e.parent.emit('pagehide')]){
    const e=setup();await e.load(packet(),{target:b});enterPreparation(e);const stale=invite(e),task=e.api.refresh(),request=e.requests.at(-1);trigger(e);e.ack(request,kuntaPacket({revision:10}));await task;
    stale.click();for(const image of e.images)image.load();await settle();assert.equal(e.api.visible,false);assert.equal(e.get('.yd-preparation'),null);assert.equal(posts(e).length,0);assert.equal(e.timerCount,0);noBattle(e);
  }
});

test('preparation image success, error and zero-size success leave text accessible and do not invite or accept',async()=>{
  for(const finish of [image=>image.load(),image=>image.error(),image=>image.load(0,64)]){
    for(const incoming of [false,true]){const e=setup({deferPreparationArt:true}),duel=incoming?pending({challenger:{account:b,name:'真正的乙'},recipient:{account:a,name:'真正的甲'}}):null;
      await e.load(packet(duel),{target:b});if(!duel)enterPreparation(e);const board=prepare(e),text=board.textContent;assert.ok(text.includes('真正的甲')&&text.includes('真正的乙'));
      assert.ok(e.images.length>0,'Preparation art must use controllable actual Image load');for(const image of e.images)finish(image);await settle();
      assert.equal(prepare(e).textContent,text);assert.equal(posts(e).length,0);noBattle(e);e.api.close();}
  }
});

test('old preparation image callbacks after closing do not affect a newly selected account or perform an action',async()=>{
  const e=setup({deferPreparationArt:true});await e.load(packet(),{target:b});enterPreparation(e);const oldImages=[...e.images];e.api.close();e.update({account:c},{emit:false});
  await e.load(packet(null,{account:c,opponents:[{account:a,name:'真正的甲',avatar,available:true}]}),{target:a});enterPreparation(e);const board=prepare(e),text=board.textContent,count=e.requests.length;
  for(const image of oldImages)image.load();await settle();assert.equal(e.api.visible,true);assert.equal(prepare(e).textContent,text);assert.equal(e.requests.length,count);assert.equal(posts(e).length,0);e.api.close();
});

test('an invite rejection refreshes readonly state without retrying the POST or fabricating an accepted battle',async()=>{
  const e=setup();await e.load(packet(),{target:b});enterPreparation(e);invite(e).click();actions(e,'invite')[0].reject(Object.assign(Error('好友已离开道场'),{status:409}));await settle();
  const read=e.requests.at(-1);assert.equal(read.url,'/api/yinwei/duels');assert.equal(read.options.method,undefined);assert.equal(posts(e).length,1);
  e.ack(read,packet(null,{revision:2,opponents:[]}));await settle();assert.equal(actions(e,'invite').length,1);noBattle(e);e.api.close();
});

test('late asset readiness uses remaining server countdown and never restarts three seconds or invents fighting',async()=>{
  const e=setup({deferAssets:true});await e.load(packet(active({phase:'countdown',startsAt:102700})));assert.equal(e.entered,0);e.advance(1800);e.assets[0].resolve();await settle();
  assert.equal(e.entered,1);assert.equal(e.get('#battle-countdown').textContent,'1');assert.equal(actions(e,'input').length,0);
  e.advance(1800);await settle();assert.equal(actions(e,'input').length,0);assert.equal(e.get('#battle-countdown').classList.contains('hidden'),false);
  const read=e.requests.findLast(request=>request.url==='/api/yinwei/duels');e.ack(read,packet(active({phase:'fighting',startsAt:102700}),{revision:2,at:e.now}));await settle();
  assert.equal(e.get('#battle-countdown').classList.contains('hidden'),true);e.advance(100);assert.equal(actions(e,'input').length,1);e.api.close();
});

test('accepted fighters replace the live preview with server-frozen avatars and HP rather than caching preview combat',async()=>{
  const e=setup({deferAssets:true}),incoming=pending({combatMode:'kunta',challenger:{account:b,name:'真正的乙'},recipient:{account:a,name:'真正的甲'}});
  await e.load(kuntaPacket({current:incoming}),{combatMode:'kunta'});e.button('接受好友挑战').click();
  const accepted=active({combatMode:'kunta',phase:'countdown',startsAt:102700,challenger:incoming.challenger,recipient:incoming.recipient,fighters:fighters().map((fighter,index)=>({...fighter,hp:index?45:83,maxHp:index?93:83,avatar:{...fighter.avatar,boxColor:index?'#887766':'#112233'},combat:combatSnapshot({maxHp:index?93:83}),equipment:combatSnapshot().equipment,attribute:'普通',slots:preparedFighter({combat:combatSnapshot()}).slots}))});
  e.ack(actions(e,'accept')[0],packet(accepted,{revision:2}));await settle();assert.equal(prepare(e).dataset.frozen,'true');assert.equal(e.entered,0);e.assets[0].resolve();await settle();assert.equal(e.get('#bt-me-num').textContent,'83 体力');assert.equal(e.get('#bt-en-num').textContent,'45 体力');
  assert.ok(e.draws.some(call=>call.id==='bt-me-cv'&&call.avatar.boxColor==='#112233'));assert.ok(e.draws.some(call=>call.id==='bt-en-cv'&&call.avatar.boxColor==='#887766'));
  assert.equal(actions(e,'accept').length,1);assert.equal(actions(e,'invite').length,0);assert.equal(actions(e,'input').length,0);e.api.close();
});

test('either real account owns its left preparation side even when opponent arrays and names differ',async()=>{
  for(const account of [a,b]){const e=setup();e.update({account,name:account===a?'真正的甲':'真正的乙'},{emit:false});const dto=kuntaPacket({account});await e.load(dto,{target:account===a?b:a,combatMode:'kunta'});enterPreparation(e);
    assert.equal(e.get('.yd-side-me').dataset.account,account);assert.equal(e.get('.yd-side-en').dataset.account,account===a?b:a);assert.equal(e.get('.yd-side-me').querySelector('.yd-preparation-name').textContent,e.profile.name);assert.equal(posts(e).length,0);noBattle(e);e.api.close();}
});

test('invalid preview version, kind or own account cannot enable Kunta fighting or populate authority gear',async()=>{
  for(const corrupt of [dto=>dto.yinweiDuels.preparation.version=2,dto=>dto.yinweiDuels.preparation.kind='recorded-demo',dto=>dto.yinweiDuels.preparation.own.account=c]){
    const e=setup(),dto=kuntaPacket();corrupt(dto);await e.load(dto,{target:b,combatMode:'kunta'});enterPreparation(e);assert.equal(invite(e).disabled,true);assert.equal(e.get('.yd-side-me').querySelectorAll('.kunta-item-icon').length,0);invite(e).click();assert.equal(posts(e).length,0);noBattle(e);e.api.close();}
});

test('missing Image and thrown preparation image construction/source preserve usable text without automatically starting',async()=>{
  for(const failure of ['missing','constructor','src']){const e=setup();if(failure!=='missing')e.context.Image=class{constructor(){if(failure==='constructor')throw Error('Preparation Image unavailable');}set src(value){throw Error('Preparation source unavailable');}};
    await e.load(packet(),{target:b});enterPreparation(e);assert.ok(prepare(e).textContent.includes('真正的乙'));assert.equal(invite(e).disabled,false);assert.equal(posts(e).length,0);noBattle(e);e.api.close();}
});

test('an already delayed accepted packet shows only its remaining server countdown without resetting a local three-second start',async()=>{
  const e=setup();await e.load(packet(active({phase:'countdown',startsAt:102700}),{at:101800}));assert.equal(e.get('#battle-countdown').textContent,'1');assert.equal(actions(e,'input').length,0);
  e.advance(1100);await settle();assert.equal(actions(e,'input').length,0);assert.equal(e.get('#battle-countdown').classList.contains('hidden'),false);assert.equal(actions(e,'accept').length,0);assert.equal(actions(e,'invite').length,0);e.api.close();
});

test('old accept replies never terminate a duel under a newly opened second participant Cookie identity',async()=>{
  const incoming=pending({challenger:{account:b,name:'真正的乙'},recipient:{account:a,name:'真正的甲'}}),e=setup();await e.load(packet(incoming));e.button('接受好友挑战').click();const oldAccept=actions(e,'accept')[0];
  e.update({account:b,name:'真正的乙'});assert.equal(e.api.visible,false);assert.equal(posts(e).length,1);
  await e.load(packet(null,{account:b,opponents:[{account:a,name:'真正的甲',avatar,available:true}]}),{target:a});enterPreparation(e);const board=prepare(e),text=board.textContent;
  e.ack(oldAccept,packet(active({challenger:incoming.challenger,recipient:incoming.recipient}),{account:a,revision:2,duel:active({challenger:incoming.challenger,recipient:incoming.recipient})}));await settle();
  assert.equal(posts(e).length,1,'Old account response must not issue leave/reject/cancel using the replacement Cookie');assert.equal(e.api.visible,true);assert.equal(prepare(e).textContent,text);noBattle(e);e.api.close();
});

test('a displayed preparation board image error after preload restores the existing readable layout without submitting or retrying',async()=>{
  const e=setup({deferPreparationArt:false});await e.load(kuntaPacket(),{target:b,combatMode:'kunta'});enterPreparation(e);
  const boardImage=e.get('.yd-preparation-art'),panel=e.get('.yd-panel'),imageCount=e.images.length,text=prepare(e).textContent;
  assert.ok(boardImage?.isConnected);assert.equal(panel.classList.contains('yd-board-ready'),true);assert.equal(invite(e).disabled,false);
  boardImage.emit('error');await settle();
  assert.equal(panel.classList.contains('yd-board-ready'),false,'Failed actual board must remove the blue-layout readiness gate');
  assert.equal(e.get('.yd-preparation-art'),null);assert.equal(prepare(e).textContent,text);assert.equal(invite(e).disabled,false);
  assert.equal(e.get('.yd-side-me').querySelectorAll('.yd-preparation-slot').length,12);assert.equal(e.get('.yd-side-en').querySelectorAll('.yd-preparation-slot').length,12);
  assert.equal(e.images.length,imageCount,'Display failure must not start a retry preload');assert.equal(posts(e).length,0);noBattle(e);
  const fallback=prepare(e);boardImage.emit('error');assert.equal(prepare(e),fallback,'Detached failed image must not render again');
  invite(e).click();assert.equal(actions(e,'invite').length,1);assert.deepEqual(Object.keys(clone(actions(e,'invite')[0].options.body)).sort(),['action','combatMode','requestId','target']);
  e.ack(actions(e,'invite')[0],kuntaPacket({current:pending({combatMode:'kunta'}),revision:2}));await settle();e.api.close();
});

test('an actual gold image error after preload restores visible fight text for both invite and recipient accept without auto actions',async()=>{
  for(const incoming of [false,true]){
    const current=incoming?pending({combatMode:'kunta',challenger:{account:b,name:'真正的乙'},recipient:{account:a,name:'真正的甲'}}):null;
    const e=setup({deferPreparationArt:false});await e.load(kuntaPacket({current}),{target:b,combatMode:'kunta'});if(!current)enterPreparation(e);
    const image=e.get('.yd-fight-art'),oldFight=e.get('.yd-fight'),imageCount=e.images.length;
    assert.ok(image?.isConnected);assert.equal(oldFight.classList.contains('yd-fight-art-ready'),true);image.emit('error');await settle();
    const fight=e.get('.yd-fight');assert.equal(fight.classList.contains('yd-fight-art-ready'),false,'Ready CSS must no longer hide readable fight text');
    assert.equal(fight.textContent,'战斗');assert.equal(e.get('.yd-fight-art'),null);assert.equal(fight.disabled,false);
    assert.equal(e.get('.yd-panel').classList.contains('yd-board-ready'),true);assert.equal(posts(e).length,0);assert.equal(e.images.length,imageCount);noBattle(e);
    image.emit('error');oldFight.click();assert.equal(e.get('.yd-fight'),fight);assert.equal(posts(e).length,0);
    fight.click();fight.click();const action=incoming?'accept':'invite';assert.equal(actions(e,action).length,1);
    assert.deepEqual(Object.keys(clone(actions(e,action)[0].options.body)).sort(),incoming?['action','duelId','requestId']:['action','combatMode','requestId','target']);
    e.ack(actions(e,action)[0],kuntaPacket({current:incoming?active({combatMode:'kunta',phase:'countdown',startsAt:102700}):pending({combatMode:'kunta'}),revision:2}));await settle();e.api.close();
  }
});

test('detached and prior-account displayed image errors cannot redraw a refreshed or reopened preparation page',async()=>{
  for(const replace of ['refresh','account']){
    const e=setup({deferPreparationArt:false});await e.load(kuntaPacket(),{target:b,combatMode:'kunta'});enterPreparation(e);
    const images=[e.get('.yd-preparation-art'),e.get('.yd-fight-art')];assert.ok(images.every(image=>image?.isConnected));
    if(replace==='refresh')await update(e,kuntaPacket({revision:2,at:100010}));
    else{e.api.close();e.update({account:b,name:'真正的乙'},{emit:false});await e.load(kuntaPacket({account:b}),{target:a,combatMode:'kunta'});enterPreparation(e);}
    const board=prepare(e),fight=e.get('.yd-fight'),text=board.textContent,requestCount=e.requests.length;
    assert.ok(images.every(image=>!image.isConnected));for(const image of images)image.emit('error');await settle();
    assert.equal(prepare(e),board);assert.equal(e.get('.yd-fight'),fight);assert.equal(prepare(e).textContent,text);
    assert.equal(e.get('.yd-panel').classList.contains('yd-board-ready'),true);assert.equal(fight.classList.contains('yd-fight-art-ready'),true);
    assert.equal(e.requests.length,requestCount);assert.equal(posts(e).length,0);assert.equal(e.api.visible,true);e.api.close();
  }
});

test('actual preparation display failures do not move the accepted server countdown or grant early inputs',async()=>{
  const e=setup({deferPreparationArt:false,deferAssets:true}),current=active({phase:'countdown',startsAt:102700}),before=clone(current);
  await e.load(packet(current));assert.equal(e.entered,0);e.advance(1800);assert.equal(e.get('#battle-countdown').textContent,'','Battle HUD is not mounted before source assets are ready');
  e.get('.yd-preparation-art').emit('error');await settle();assert.equal(e.get('.yd-panel').classList.contains('yd-board-ready'),false);
  e.get('.yd-fight-art').emit('error');await settle();assert.equal(e.get('.yd-fight').classList.contains('yd-fight-art-ready'),false);
  assert.equal(e.get('#battle-countdown').textContent,'');assert.equal(posts(e).length,0);assert.equal(e.entered,0);assert.deepEqual(current,before);
  e.assets[0].resolve();await settle();assert.equal(e.entered,1);assert.equal(e.get('#battle-countdown').textContent,'1');assert.equal(posts(e).length,0);
  e.advance(1100);await settle();assert.equal(actions(e,'input').length,0);assert.equal(e.get('#battle-countdown').classList.contains('hidden'),false);
  const read=e.requests.findLast(request=>request.url==='/api/yinwei/duels');e.ack(read,packet(active({phase:'fighting',startsAt:102700}),{revision:2,at:e.now}));await settle();
  assert.equal(e.get('#battle-countdown').classList.contains('hidden'),true);e.advance(100);assert.equal(actions(e,'input').length,1);e.api.close();
});

test('好友挑战异步加载不重置服务器倒计时，离场、出错和旧回调都能撤下遮罩',async()=>{
 for(const mode of ['ready','close','error']){
  const e=setup({deferAssets:true});
  await e.load(packet(active({phase:'countdown',startsAt:102700})));
  const asset=e.assets[0];asset.advance();e.advance(1800);
  assert.equal(e.get('.kb-track').getAttribute('aria-valuenow'),'33');
  assert.equal(e.entered,0);
  if(mode==='close')e.api.close({sendLeave:false});
  if(mode==='error')asset.reject(Error('载入失败'));else asset.resolve();
  await settle();asset.advance();
  assert.equal(e.get('.kb-loading'),null);
  assert.equal(e.entered,mode==='ready'?1:0);
  if(mode==='ready')assert.equal(e.get('#battle-countdown').textContent,'1');
  assert.equal(actions(e,'accept').length,0);
  e.api.close({sendLeave:false});
 }
});
