const test=require('node:test'),assert=require('node:assert/strict');
const {createMissionCraftHarness,missionState,clone,settle}=require('./helpers/mission-craft-1019-client-harness.cjs');
const dialogue=e=>e.button('回应 烦不怕站长');
const posts=e=>e.calls.filter(row=>row.options?.method==='POST');
async function pendingTransition(){const e=await createMissionCraftHarness();await e.openBook(missionState(1,2));const control=dialogue(e);control.click();return {e,control,pending:e.requests.at(-1),before:clone(e.profile)};}
function transitionResponse(e,pending,values={}){e.ack(pending,missionState(2),{profile:{...e.profile,revision:e.profile.revision+1},...values});}

test('1019 scene101 guidance reaches Central Station through the existing scene callback',async()=>{
  const e=await createMissionCraftHarness({profile:{account:'1234567',name:'当前盒子',revision:5,server:1,scene:'4',coins:900,inventory:{caps:[],items:[]},citizen:{level:11}}});await e.openBook(missionState(1,0));e.button('前往任务地点').click();assert.equal(e.context.BoxScenes.current,'1');assert.equal(e.missions.visible,false);assert.equal(e.craftOpens,0);assert.equal(posts(e).length,0);
});
test('GET, refresh and reopening step2 never auto launch; manual entry opens the real craft module once',async()=>{
  const e=await createMissionCraftHarness();await e.openBook();assert.equal(e.craftOpens,0);e.missions.refresh();await settle();e.ack(e.requests.at(-1),missionState());await settle();assert.equal(e.craftOpens,0);await e.openBook();const control=e.button('打开公民打造');control.click();control.click();await settle();assert.equal(e.craftOpens,1);assert.equal(e.craft.visible,true);assert.equal(e.missions.visible,false);assert.equal(posts(e).length,0);assert.equal(e.requests.at(-1).url,'/api/craft');
});
test('a detached manual entry from an earlier render cannot launch after a fresh task read',async()=>{
  const e=await createMissionCraftHarness();await e.openBook();const old=e.button('打开公民打造');e.missions.refresh();await settle();e.ack(e.requests.at(-1),missionState());await settle();old.click();assert.equal(e.craftOpens,0);e.button('打开公民打造').click();assert.equal(e.craftOpens,1);
});
test('third dialogue waits for real POST acknowledgement and auto opens exactly once on step1 to step2',async()=>{
  const {e,control,pending,before}=await pendingTransition();control.click();assert.equal(posts(e).length,1);assert.deepEqual(pending.body,{action:'dialogue',missionId:'1019',step:1,dialogueIndex:2});assert.equal(e.craftOpens,0);assert.equal(e.profile.coins,before.coins);assert.equal(e.missions.state.active.step,1);transitionResponse(e,pending);await settle();control.click();assert.equal(e.craftOpens,1);assert.equal(e.craft.visible,true);assert.equal(e.missions.visible,false);assert.equal(posts(e).length,1);assert.equal(e.calls.filter(row=>row.url==='/api/missions').length,1);
});
test('earlier dialogue success and unchanged server step cannot auto open craft',async()=>{
  const e=await createMissionCraftHarness();await e.openBook(missionState(1,1));dialogue(e).click();e.ack(e.requests.at(-1),missionState(1,2),{profile:{...e.profile,revision:6}});await settle();assert.equal(e.craftOpens,0);dialogue(e).click();e.ack(e.requests.at(-1),missionState(1,2),{profile:{...e.profile,revision:7}});await settle();assert.equal(e.craftOpens,0);assert.equal(e.missions.visible,true);
});
test('failed dialogue retains current progress and cannot open or show an invented reward',async()=>{
  const {e,pending,before}=await pendingTransition();e.reply(pending,{code:'MISSION_STALE',message:'步骤已更新，请重试'},409);await settle();assert.equal(e.craftOpens,0);assert.equal(e.missions.state.active.step,1);assert.equal(e.profile.coins,before.coins);assert.equal(e.get('.craft-received'),null);assert.match(e.get('.mission-notice').textContent,/步骤已更新/);
});
test('closing a pending write keeps its legitimate server profile settlement but suppresses auto launch',async()=>{
  const {e,pending}=await pendingTransition();e.button('关闭任务书').click();transitionResponse(e,pending);await settle();assert.equal(e.missions.visible,false);assert.equal(e.craftOpens,0);assert.equal(e.missions.busy,false);assert.equal(e.profile.revision,6);assert.equal(e.missions.state.active.step,2);assert.equal(e.calls.filter(row=>row.url==='/api/missions').length,1);
});
test('closing and reopening during a pending write refreshes current counters without auto launch',async()=>{
  const {e,pending}=await pendingTransition();e.missions.close();e.missions.open('1019');transitionResponse(e,pending);await settle();assert.equal(e.craftOpens,0);assert.equal(e.requests.at(-1).url,'/api/missions');e.ack(e.requests.at(-1),missionState());await settle();assert.equal(e.button('打开公民打造').disabled,false);assert.equal(e.craftOpens,0);
});
test('scene change before server room profile arrives discards old-scene POST profile and progress',async()=>{
  const {e,pending,before}=await pendingTransition();e.scene('4');transitionResponse(e,pending,{profile:{...before,revision:6,coins:1}});await settle();assert.equal(e.context.BoxScenes.current,'4');assert.equal(e.profile.revision,before.revision);assert.equal(e.profile.coins,before.coins);assert.equal(e.missions.state.active.step,1);assert.equal(e.missions.visible,false);assert.equal(e.missions.busy,false);assert.equal(e.craftOpens,0);
});
test('same-account server switch invalidates old POST despite local-game mutating its aliased profile first',async()=>{
  const {e,pending,before}=await pendingTransition();e.adopt({...e.profile,server:2,revision:6,coins:800});assert.equal(e.context.BoxGame.profile.server,2);transitionResponse(e,pending,{profile:{...before,revision:7,coins:1}});await settle();assert.equal(e.profile.server,2);assert.equal(e.profile.coins,800);assert.equal(e.missions.state,null);assert.equal(e.missions.visible,false);assert.equal(e.craftOpens,0);
});
test('account switch ignores old POST even when BoxGame retains the old account profile',async()=>{
  const {e,pending,before}=await pendingTransition();e.adopt({...e.profile,account:'2345678',revision:1,coins:700});assert.equal(e.context.BoxGame.profile.account,before.account);transitionResponse(e,pending,{profile:{...before,revision:8,coins:1}});await settle();assert.equal(e.profile.account,'2345678');assert.equal(e.profile.coins,700);assert.equal(e.missions.state,null);assert.equal(e.craftOpens,0);assert.equal(e.missions.visible,false);
});
test('pagehide ignores a pending third dialogue and cannot remount either panel',async()=>{
  const {e,pending,before}=await pendingTransition();e.pagehide();transitionResponse(e,pending);await settle();assert.equal(e.profile.revision,before.revision);assert.equal(e.craftOpens,0);assert.equal(e.missions.visible,false);assert.equal(e.craft.visible,false);
});
test('late lower revision response cannot auto launch and a following fresh GET remains manual',async()=>{
  const {e,pending,before}=await pendingTransition();e.adopt({...e.profile,revision:7,coins:800});transitionResponse(e,pending,{profile:{...before,revision:6}});await settle();assert.equal(e.craftOpens,0);assert.equal(e.profile.coins,800);assert.equal(e.requests.at(-1).url,'/api/missions');e.ack(e.requests.at(-1),missionState());await settle();assert.equal(e.craftOpens,0);assert.equal(e.button('打开公民打造').disabled,false);
});
test('foreign profile acknowledgement cannot adopt or unlock the crafting step',async()=>{
  const {e,pending,before}=await pendingTransition();transitionResponse(e,pending,{profile:{...before,account:'2345678',revision:9}});await settle();assert.equal(e.profile.account,before.account);assert.equal(e.missions.state.active.step,1);assert.equal(e.craftOpens,0);
});
test('exact source application and zero dialogue position are required for the manual entry',async()=>{
  const e=await createMissionCraftHarness();await e.openBook(missionState(2,1));assert.equal(e.button('打开公民打造'),undefined);const bad=clone(e.catalog);bad.missions.find(row=>row.id==='1019').steps[1].actions[0].action='another_app.swf';const wrong=await createMissionCraftHarness({catalog:bad});await wrong.openBook();assert.equal(wrong.button('打开公民打造'),undefined);await wrong.openBook(missionState(1,2));dialogue(wrong).click();transitionResponse(wrong,wrong.requests.at(-1));await settle();assert.equal(wrong.craftOpens,0);assert.equal(wrong.missions.visible,true);
});
test('a missing craft module leaves manual entry disabled and successful transition keeps the book usable',async()=>{
  const e=await createMissionCraftHarness({withCraft:false});await e.openBook(missionState(1,2));dialogue(e).click();transitionResponse(e,e.requests.at(-1));await settle();assert.equal(e.missions.visible,true);assert.equal(e.missions.busy,false);assert.equal(e.button('打开公民打造').disabled,true);assert.equal(e.get('.mission-refresh').disabled,false);
});
test('real craft receipt alone displays one acquired cap; only reopening fetches server task completion',async()=>{
  const e=await createMissionCraftHarness();await e.openBook();e.button('打开公民打造').click();const craft=await e.loadCraft();e.button('打造黑墨水').click();const pending=e.requests.at(-1);assert.equal(pending.url,'/api/craft/make');assert.equal(posts(e).length,1);assert.equal(e.get('.craft-received'),null);assert.equal(e.missions.state.active.requirements[0].current,0);e.reply(pending,{requestId:pending.body.requestId,receiptId:'server-craft-receipt',item:{id:'10276',quantity:1},profile:{...e.profile,revision:6,coins:800,inventory:{...e.profile.inventory,caps:[['10276','黑墨水',0,'Infinity']]}},craft:{...craft,recipes:craft.recipes.map(row=>row.id==='10276'?{...row,owned:true,canCraft:false}:row)}});await settle();assert.equal(e.profile.coins,800);assert.equal(e.profile.inventory.caps.length,1);assert.equal(e.get('.craft-presentation').dataset.phase,'crafting');assert.equal(e.get('.craft-received'),null);e.advance(2450);e.advance(2050);assert.equal(e.get('.craft-received-count').textContent,'+1');assert.equal(e.missions.state.active.requirements[0].current,0);assert.equal(e.calls.filter(row=>row.url==='/api/missions').length,1);assert.equal(posts(e).some(row=>row.url==='/api/missions/action'),false);await e.openBook(missionState(2,0,'ready'));assert.equal(e.get('.mission-primary').textContent,'领取奖励');assert.equal(e.profile.coins,800);assert.equal(e.craftOpens,1);
});
test('same-account server change during craft clears reward and rejects a late receipt without a phantom cap',async()=>{
  const e=await createMissionCraftHarness();await e.openBook();e.button('打开公民打造').click();const craft=await e.loadCraft();e.button('打造黑墨水').click();const pending=e.requests.at(-1),before=clone(e.profile);e.adopt({...before,server:2,revision:6,coins:850});e.reply(pending,{requestId:pending.body.requestId,receiptId:'late-craft-receipt',item:{id:'10276',quantity:1},profile:{...before,revision:7,coins:1,inventory:{...before.inventory,caps:[['10276','黑墨水',0,'Infinity']]}},craft});await settle();assert.equal(e.craft.visible,false);assert.equal(e.profile.server,2);assert.equal(e.profile.coins,850);assert.equal(e.profile.inventory.caps.length,0);assert.equal(e.get('.craft-received'),null);
});
test('a craft acknowledgement from another server cannot adopt or show a cap even before a profile event',async()=>{
  const e=await createMissionCraftHarness();await e.openBook();e.button('打开公民打造').click();const craft=await e.loadCraft();e.button('打造黑墨水').click();const pending=e.requests.at(-1);e.reply(pending,{requestId:pending.body.requestId,receiptId:'wrong-room-receipt',item:{id:'10276',quantity:1},profile:{...e.profile,server:2,revision:6,coins:1},craft});await settle();assert.equal(e.profile.server,1);assert.equal(e.profile.coins,900);assert.equal(e.get('.craft-received'),null);assert.match(e.get('.craft-message').textContent,/回执还未确认/);
});
test('a receipt missing a valid profile revision cannot show a false acquisition acknowledgement',async()=>{
  const e=await createMissionCraftHarness();await e.openBook();e.button('打开公民打造').click();const craft=await e.loadCraft();e.button('打造黑墨水').click();const pending=e.requests.at(-1);e.reply(pending,{requestId:pending.body.requestId,receiptId:'incomplete-receipt',item:{id:'10276',quantity:1},profile:{...e.profile,revision:null,coins:1},craft});await settle();assert.equal(e.profile.coins,900);assert.equal(e.get('.craft-received'),null);assert.match(e.get('.craft-message').textContent,/回执还未确认/);
});
