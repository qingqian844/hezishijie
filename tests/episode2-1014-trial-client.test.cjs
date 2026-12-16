'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createTrialHarness,missionState,clone}=require('./helpers/mission-trial-1014-client-harness.cjs');
const posts=e=>e.calls.filter(call=>call.options?.method==='POST');
const elder=e=>e.button('回应 盒子长老');
async function transition(t,options={}){const e=await createTrialHarness(t,options);await e.openBook(missionState(1,1));const control=elder(e);control.click();return {e,control,request:e.pending('/api/missions/action'),before:clone(e.current)};}
function transitioned(e,request,values={}){e.ack(request,missionState(2),{profile:{...e.current,revision:e.current.revision+1},...values});}
function pick(e,index=0){const control=e.get('.storage-grid').children[index];assert.ok(control);control.click();return control.dataset.instance;}
async function pendingStart(t){const e=await createTrialHarness(t);await e.openTrial();const instanceId=pick(e);e.button('开始精灵试炼').click();return {e,instanceId,request:e.pending('/api/spirits/action'),before:clone(e.current)};}

test('1014 requires both elder dialogues and opens the actual owned selection exactly once after the last POST',async t=>{
  const e=await createTrialHarness(t);await e.openBook();assert.equal(e.trialOpens,0);elder(e).click();assert.deepEqual(e.pending('/api/missions/action').body,{action:'dialogue',missionId:'1014',step:1,dialogueIndex:0});e.ack(e.pending('/api/missions/action'),missionState(1,1),{profile:{...e.current,revision:6}});await e.flush();assert.equal(e.trialOpens,0);
  const last=elder(e);last.click();last.click();const request=e.pending('/api/missions/action');assert.deepEqual(request.body,{action:'dialogue',missionId:'1014',step:1,dialogueIndex:1});assert.equal(posts(e).length,2);assert.equal(e.companions.visible,false);transitioned(e,request);await e.flush();last.click();assert.equal(e.trialOpens,1);assert.equal(e.missions.visible,false);assert.equal(e.companions.mode,'trial');assert.equal(e.pending('/api/spirits').fetchOptions.method,'GET');await e.loadTrial();assert.equal(e.all('.storage-slot').length,2);assert.equal(e.button('开始精灵试炼'),undefined);assert.equal(e.current.inventory.spirits.length,2);assert.equal(posts(e).length,2);
});

test('GET refresh and reopen never auto launch; step2 manual entry and detached-control guards remain available',async t=>{
  const e=await createTrialHarness(t);await e.openBook(missionState(2));assert.equal(e.trialOpens,0);const detached=e.button('打开精灵试炼');const reading=e.missions.refresh();await e.flush();e.ack(e.pending('/api/missions'),missionState(2));await reading;detached.click();assert.equal(e.trialOpens,0);await e.openBook(missionState(2));const manual=e.button('打开精灵试炼');manual.click();manual.click();assert.equal(e.trialOpens,1);await e.loadTrial();e.companions.close();await e.openBook(missionState(2));e.button('打开精灵试炼').click();assert.equal(e.trialOpens,2);assert.equal(posts(e).length,0);
});

test('wrong source resources, app identity, action order or last dialogue point suppress auto and manual trial',async t=>{
  for(const tamper of [c=>c.missions.find(m=>m.id==='1014').steps[0].startValue='spriteHome|otherNpc|140|430',c=>c.missions.find(m=>m.id==='1014').steps[0].dialogues[1].point='invented',c=>c.missions.find(m=>m.id==='1014').steps[1].type='app',c=>c.missions.find(m=>m.id==='1014').steps[1].actions.reverse(),c=>c.missions.find(m=>m.id==='1014').steps[1].actions[1].action='spriteTrial2.swf']){
    const raw=JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/legacy/data/mission-catalog.json'),'utf8'));tamper(raw);const {e,request}=await transition(t,{catalog:raw});transitioned(e,request);await e.flush();assert.equal(e.trialOpens,0);if(raw.missions.find(m=>m.id==='1014').steps[1].type!=='auto'||raw.missions.find(m=>m.id==='1014').steps[1].actions[1].action!=='spriteTrial_eagle.swf')assert.equal(e.button('打开精灵试炼'),undefined);
  }
});

test('third step and unchanged successful dialogue cannot open a trial or a treasure module',async t=>{
  const {e,request}=await transition(t);e.ack(request,missionState(1,1),{profile:{...e.current,revision:6}});await e.flush();assert.equal(e.trialOpens,0);elder(e).click();e.ack(e.pending('/api/missions/action'),missionState(3),{profile:{...e.current,revision:7}});await e.flush();assert.equal(e.trialOpens,0);assert.equal(e.button('打开精灵试炼'),undefined);await e.openBook(missionState(3));assert.equal(e.trialOpens,0);assert.equal(e.companions.visible,false);assert.match(e.get('.mission-condition').textContent,/带精灵寻宝/);
});

test('HTTP refusal or disconnected elder confirmation never changes progress or launches a panel',async t=>{
  for(const disconnected of [false,true]){const {e,request,before}=await transition(t);if(disconnected){request.done=true;request.reject(Error('isolated disconnected response'));}else e.reply(request,{code:'MISSION_STALE',message:'任务步骤已更新'},409);await e.flush();assert.equal(e.trialOpens,0);assert.equal(e.missions.state.active.step,1);assert.equal(e.current.coins,before.coins);assert.equal(e.get('.mission-receipt'),null);assert.equal(e.missions.busy,false);assert.match(e.get('.mission-notice').textContent,/更新|连接服务器失败/);}
});

test('closing or selecting another mission during elder POST suppresses auto, including a subsequent reopen',async t=>{
  for(const changed of ['close','reopen','selection']){const {e,request}=await transition(t);if(changed==='selection')e.missions.open('1019');else{e.missions.close();if(changed==='reopen')e.missions.open('1014');}transitioned(e,request);await e.flush();assert.equal(e.trialOpens,0);assert.equal(e.companions.visible,false);const read=e.pending('/api/missions');if(read){e.ack(read,missionState(2));await e.flush();}assert.equal(e.trialOpens,0);}
});

test('account/server/scene/owner/logout/pagehide transitions never let the last elder response steal a new view',async t=>{
  for(const changed of ['account','server','scene','owner','logout','pagehide']){const {e,request,before}=await transition(t);e.change(changed);const current=clone(e.current);transitioned(e,request,{profile:{...before,revision:99,coins:1}});await e.flush();assert.equal(e.trialOpens,0);assert.equal(e.companions.visible,false);if(changed!=='owner')assert.deepEqual(clone(e.current),current);}
});

test('lower revision and incomplete or foreign profile acknowledgements cannot auto-launch or invent an accepted transition',async t=>{
  for(const changed of ['stale','missing','invalid','actor','server','scene']){const {e,request,before}=await transition(t);let p={...before,revision:6};if(changed==='stale'){e.adopt({...before,revision:8,coins:800});}else if(changed==='missing')p=undefined;else if(changed==='invalid')p.revision=null;else if(changed==='actor')p.account='2345678';else if(changed==='server')p.server=2;else p.scene='coffee2';e.ack(request,missionState(2),{profile:p});await e.flush();assert.equal(e.trialOpens,0);assert.equal(e.missions.state.active.step,1);if(e.pending('/api/missions')){e.ack(e.pending('/api/missions'),missionState(2));await e.flush();assert.equal(e.trialOpens,0);}}
});

test('no companion module keeps the manual entry disabled and navigation follows the existing spiritRoom callback',async t=>{
  const e=await createTrialHarness(t,{withCompanions:false});await e.openBook(missionState(2));assert.equal(e.button('打开精灵试炼').disabled,true);const elsewhere=await createTrialHarness(t,{profile:{scene:'4'}});await elsewhere.openBook();assert.equal(elder(elsewhere).disabled,true);elsewhere.button('前往任务地点').click();assert.equal(elsewhere.context.BoxScenes.current,'spiritRoom');assert.equal(elsewhere.missions.visible,false);assert.equal(elsewhere.trialOpens,0);assert.equal(posts(elsewhere).length,0);
});

test('explicit choice distinguishes two actual same-species instances and only a server start acknowledgement opens fight',async t=>{
  const {e,instanceId,request,before}=await pendingStart(t);assert.equal(instanceId,before.inventory.spirits[0].instanceId);assert.deepEqual(request.body,{action:'startFight',instanceId,mode:'trial'});assert.equal(posts(e).length,1);assert.equal(e.companions.mode,'trial');assert.equal(e.button('开始精灵试炼').disabled,true);e.button('开始精灵试炼').click();assert.equal(posts(e).length,1);const f=e.fight(before.inventory.spirits[0]);e.reply(request,e.spiritPacket({profile:{...before,revision:6},spirits:{fight:f}}));await e.flush();assert.equal(e.companions.mode,'fight');assert.equal(e.all('.fight-meter').length,4);assert.equal(e.current.inventory.spirits.length,2);assert.equal(e.current.coins,before.coins);assert.equal(e.stops,1);
  const other=await createTrialHarness(t);await other.openTrial();const second=pick(other,1);other.button('开始精灵试炼').click();assert.equal(other.pending('/api/spirits/action').body.instanceId,second);assert.notEqual(second,instanceId);
});

test('an empty owned list never creates a starter or battle, and training/current-fight/exhaustion lock the real chosen instance',async t=>{
  const empty=await createTrialHarness(t);await empty.openTrial({profile:{...empty.current,inventory:{...empty.current.inventory,spirits:[]}}});assert.equal(empty.all('.storage-slot').length,0);assert.equal(empty.button('开始精灵试炼'),undefined);assert.match(empty.get('.storage-empty-bag').textContent,/还没有精灵/);assert.equal(posts(empty).length,0);
  for(const locked of ['training','fight','hp']){const e=await createTrialHarness(t),p=clone(e.current);if(locked==='hp')p.inventory.spirits[0].hp=0;await e.openTrial({profile:p,spirits:locked==='training'?{training:[{instanceId:p.inventory.spirits[0].instanceId,readyAt:2005000}]}:locked==='fight'?{fight:e.fight()}:{}});pick(e);assert.equal(e.button('开始精灵试炼').disabled,true);e.button('开始精灵试炼').click();assert.equal(posts(e).length,0);}
});

test('pending legacy cultivation blocks trial entry without replacing the old growth panel',async t=>{
  const e=await createTrialHarness(t);e.companions.openGrowth(e.current.inventory.spirits[0].instanceId);await e.flush();e.reply(e.pending('/api/spirits'),e.spiritPacket());await e.flush();e.button('培养 10币').click();const request=e.pending('/api/spirits/action');assert.equal(request.body.action,'train');assert.equal(e.companions.openTrial(),false);assert.equal(e.companions.mode,'growth');e.reply(request,{code:'SPIRIT_BUSY',message:'精灵正在培养'},409);await e.flush();assert.equal(e.companions.mode,'growth');assert.equal(e.companions.busy,false);
});

test('ownership revocation clears selection and a detached choice cannot submit an unowned instance',async t=>{
  const e=await createTrialHarness(t);await e.openTrial();const detached=e.get('.storage-grid').children[0];pick(e);const start=e.button('开始精灵试炼');e.adopt({...e.current,revision:6,inventory:{...e.current.inventory,spirits:[]}});await e.flush();start.click();detached.click();assert.equal(posts(e).length,0);assert.equal(e.button('开始精灵试炼'),undefined);e.reply(e.pending('/api/spirits'),e.spiritPacket());await e.flush();assert.equal(e.all('.storage-slot').length,0);assert.equal(e.companions.mode,'trial');
});

test('failed or lost start remains a selectable trial and a deliberate GET can recover an existing real fight',async t=>{
  const {e,request,before}=await pendingStart(t);request.done=true;request.reject(Error('isolated start response lost'));await e.flush();assert.equal(e.companions.mode,'trial');assert.equal(e.current.coins,before.coins);assert.equal(e.companions.state.fight,null);assert.equal(e.button('开始精灵试炼').disabled,false);e.button('重新读取试炼').click();await e.flush();e.reply(e.pending('/api/spirits'),e.spiritPacket({profile:{...before,revision:6},spirits:{fight:e.fight()}}));await e.flush();assert.equal(e.button('开始精灵试炼').disabled,true);assert.ok(e.button('继续已有试炼'));assert.equal(posts(e).length,1);e.button('继续已有试炼').click();assert.equal(e.companions.mode,'fight');
});

test('wrong start fight mode or instance cannot masquerade as a successful trial',async t=>{
  for(const altered of ['mode','instance']){const {e,request,before}=await pendingStart(t),f=e.fight();if(altered==='mode')f.mode='tutorial';else f.instanceId='isolated-vm-unowned';e.reply(request,e.spiritPacket({profile:{...before,revision:6,coins:1},spirits:{fight:f}}));await e.flush();assert.equal(e.companions.mode,'trial');assert.equal(e.current.coins,before.coins);assert.equal(e.companions.state.fight,null);assert.match(e.get('.companion-status').textContent,/还未确认/);}
});

test('late trial GETs after close/reopen or scope invalidation cannot import an old inventory or replace the new selector',async t=>{
  for(const changed of ['reopen','account','server','scene','owner','logout','pagehide']){const e=await createTrialHarness(t);e.companions.openTrial();await e.flush();const old=e.pending('/api/spirits'),before=clone(e.current);if(changed==='reopen'){e.companions.close();e.companions.openTrial();await e.flush();const fresh=e.requests.find(row=>!row.done&&row!==old&&row.url==='/api/spirits');e.reply(fresh,e.spiritPacket());await e.flush();}else e.change(changed);const current=clone(e.current);e.reply(old,e.spiritPacket({profile:{...before,revision:99,coins:1,inventory:{...before.inventory,spirits:[e.owned(999)]}}}));await e.flush();assert.deepEqual(clone(e.current),current);if(changed==='reopen'){assert.equal(e.companions.mode,'trial');assert.equal(e.get('.storage-grid').children[0].dataset.instance,before.inventory.spirits[0].instanceId);}else assert.equal(e.companions.visible,false);assert.equal(posts(e).length,0);}
});

test('late trial POSTs after close/reopen or scene/account/server/owner/logout cannot open a stale fight',async t=>{
  for(const changed of ['reopen','account','server','scene','owner','logout','pagehide']){const {e,request,before}=await pendingStart(t);if(changed==='reopen'){e.companions.close();await e.openTrial();}else e.change(changed);const current=clone(e.current);e.reply(request,e.spiritPacket({profile:{...before,revision:99,coins:1},spirits:{fight:e.fight(before.inventory.spirits[0])}}));await e.flush();assert.deepEqual(clone(e.current),current);assert.notEqual(e.companions.mode,'fight');assert.equal(e.get('.fight-result'),null);assert.equal(posts(e).length,1);}
});

test('a low-revision start reply cannot replace newer profile ownership and is recovered only through a fresh GET',async t=>{
  const {e,request,before}=await pendingStart(t);e.adopt({...before,revision:8,coins:800});e.reply(request,e.spiritPacket({profile:{...before,revision:6,coins:1},spirits:{fight:e.fight()}}));await e.flush();assert.equal(e.current.revision,8);assert.equal(e.current.coins,800);assert.equal(e.companions.mode,'trial');assert.ok(e.pending('/api/spirits'));e.reply(e.pending('/api/spirits'),e.spiritPacket());await e.flush();assert.equal(e.companions.mode,'trial');assert.equal(e.companions.state.fight,null);assert.equal(e.button('开始精灵试炼').disabled,false);
});

test('trial fight turn sends only server fight/turn/move and a won receipt never becomes a client task point',async t=>{
  const {e,request,before}=await pendingStart(t),f=e.fight();e.reply(request,e.spiritPacket({profile:{...before,revision:6},spirits:{fight:f}}));await e.flush();const old=e.button('普攻');old.click();old.click();const turn=e.pending('/api/spirits/action');assert.deepEqual(turn.body,{action:'fightTurn',fightId:f.fightId,expectedTurn:0,move:'attack'});assert.equal(posts(e).length,2);assert.equal(e.get('.fight-result'),null);
  const completion={receiptId:'isolated-vm-typed-trial',fightId:f.fightId,instanceId:f.instanceId,result:'won',completedAt:2001000,rulesVersion:'local-spirit-trial-result-v1',reward:{coins:5,xp:15,levels:0,limited:false}};e.reply(turn,e.spiritPacket({profile:{...e.current,revision:7,coins:905},spirits:{fight:{...f,status:'won',turn:1,reward:completion.reward,trialCompletion:completion}}}));await e.flush();old.click();assert.equal(posts(e).length,2);assert.match(e.get('.fight-result').textContent,/战斗胜利/);assert.equal(e.calls.some(call=>call.options?.body?.taskPoint||call.options?.body?.action==='specialAction'),false);await e.openBook(missionState(3));assert.equal(e.trialOpens,1);assert.equal(e.button('打开精灵试炼'),undefined);assert.equal(e.current.coins,905);
});

test('1019 original final-dialogue auto remains the actual craft entry and never selects the new trial module',async t=>{
  const e=await createTrialHarness(t,{profile:{scene:'1'}});await e.openBook(missionState(1,2,'1019'),'1019');e.button('回应 烦不怕站长').click();e.ack(e.pending('/api/missions/action'),missionState(2,0,'1019'),{profile:{...e.current,revision:6}});await e.flush();assert.equal(e.craftOpens,1);assert.equal(e.craft.visible,true);assert.equal(e.trialOpens,0);assert.equal(e.pending('/api/craft').url,'/api/craft');assert.equal(posts(e).length,1);
});

test('开战时先看到新存档再收到同版本回执，换到战斗页后不一直灰着',async t=>{
  const {e,request,before}=await pendingStart(t);
  const profile={...before,revision:before.revision+1},fight=e.fight();
  e.adopt(clone(profile));await e.flush();
  const reply=e.spiritPacket({profile,spirits:{fight}});
  e.reply(request,reply);await e.flush();
  assert.equal(e.companions.mode,'fight');
  for(let i=0;i<2&&e.pending('/api/spirits');i++){
    e.reply(e.pending('/api/spirits'),reply);await e.flush();
  }
  assert.equal(e.button('普攻').disabled,false);
  e.button('普攻').click();assert.equal(e.pending('/api/spirits/action').body.expectedTurn,0);
  assert.equal(posts(e).length,2);
});
