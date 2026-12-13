import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require=createRequire(import.meta.url);
const {createMissionCraftHarness,initialProfile,clone,settle}=require('./helpers/mission-craft-1019-client-harness.cjs');
const original=JSON.parse(fs.readFileSync(new URL('../public/legacy/data/mission-catalog.json',import.meta.url),'utf8'));
const source=original.missions.find(row=>row.id==='1027');
function postalState(step=1,dialogueIndex=0,status='active'){
  const definition=source.steps.find(row=>row.number===step);
  return {version:7,available:null,claimed:[],tutorial:{moved:true,changedScene:true,acknowledged:true},active:{id:'1027',status,step,stepIndex:step-1,dialogueIndex,requirements:definition.requirements.map(row=>({...row,current:status==='ready'?row.count:0}))}};
}
async function harness(t,options={}){
  const base={...initialProfile(),scene:'mail',visitOwner:'',citizen:{...initialProfile().citizen,level:15}},e=await createMissionCraftHarness({withCraft:false,...options,profile:{...base,...options.profile}});
  let postOpens=0;
  e.context.BoxScenes.scenes.mail={name:'邮局'};
  e.context.BoxPost={busy:false,openCompose(){postOpens++;e.missions.close(false);return true;}};
  if(options.withPost===false)delete e.context.BoxPost;
  const pending=url=>[...e.requests].reverse().find(row=>!row.done&&row.url===url);
  function reply(request,data,status=200){assert.ok(request,'missing controlled request');request.done=true;e.reply(request,data,status);}
  function ack(request,state,values={}){reply(request,{profile:clone(e.profile),missions:clone(state),serverTime:2000000,...values});}
  async function flush(){await settle();await settle();}
  async function openBook(state=postalState(),id='1027'){
    e.context.BoxGame.closePanels();const opening=e.missions.open(id);await flush();ack(pending('/api/missions'),state);await opening;await flush();
  }
  function change(kind){
    const before=clone(e.profile);
    if(kind==='scene')e.scene('coffee2');
    else if(kind==='account')e.adopt({...before,account:'2345678',visitOwner:'',revision:0});
    else if(kind==='server')e.adopt({...before,server:2,revision:before.revision+1});
    else if(kind==='owner'){e.context.BoxSocial={owner:{account:'2345678'}};e.adopt({...before,visitOwner:'2345678',revision:before.revision+1});}
    else if(kind==='close')e.missions.close();
    else if(kind==='logout')e.context.dispatchEvent({type:'box:logout'});
    else if(kind==='pagehide')e.pagehide();
    return before;
  }
  t.after(()=>{e.pagehide();for(const request of e.requests)if(!request.done)reply(request,{message:'isolated VM disposed'},499);});
  return {...e,pending,reply,ack,flush,openBook,change,get profile(){return e.profile;},get postOpens(){return postOpens;}};
}
const responseProfile=e=>({...clone(e.profile),revision:e.profile.revision+1});
const posts=e=>e.requests.filter(row=>row.fetchOptions.method==='POST');

test('1027 ordered original NPC ACK opens source post app once only after a confirmed second-step response',async t=>{
  const e=await harness(t);await e.openBook();
  const reply=e.button('回应 伊妹妹');assert.ok(reply);reply.click();reply.click();
  const request=e.pending('/api/missions/action');assert.deepEqual(request.body,{action:'dialogue',missionId:'1027',step:1,dialogueIndex:0});
  assert.equal(posts(e).length,1);assert.equal(e.postOpens,0);assert.equal(e.missions.busy,true);
  e.ack(request,postalState(2),{profile:responseProfile(e)});await e.flush();
  assert.equal(e.postOpens,1);assert.equal(e.missions.visible,false);assert.equal(e.missions.busy,false);
  reply.click();assert.equal(e.postOpens,1);assert.equal(posts(e).length,1);
  assert.equal(e.calls.some(call=>call.url.includes('/api/post')),false,'opening mission app never sends a letter');
  assert.equal(posts(e).some(row=>row.body.action==='claim'),false);
});

test('GET/refresh of pending postal app does not reopen automatically; manual control opens once and detached controls cannot repeat',async t=>{
  const e=await harness(t);await e.openBook(postalState(2));assert.equal(e.postOpens,0);
  const button=e.button('打开邮局寄信');assert.ok(button);assert.equal(button.disabled,false);
  button.click();button.click();assert.equal(e.postOpens,1);assert.equal(posts(e).length,0);assert.equal(e.missions.visible,false);
  await e.openBook(postalState(2));assert.equal(e.postOpens,1);assert.ok(e.button('打开邮局寄信'));
  button.click();assert.equal(e.postOpens,1,'prior view control remains invalid after reopen');
});

test('a refreshed postal step invalidates an old manual button while the current button remains usable',async t=>{
  const e=await harness(t);await e.openBook(postalState(2));const old=e.button('打开邮局寄信');
  const refresh=e.missions.refresh();await e.flush();e.ack(e.pending('/api/missions'),postalState(2));await refresh;await e.flush();
  old.click();assert.equal(e.postOpens,0);e.button('打开邮局寄信').click();assert.equal(e.postOpens,1);
});

for(const kind of ['close','scene','account','server','owner','logout','pagehide']){
  test(`postal ACK arriving after ${kind} cannot open mail UI or adopt another context`,async t=>{
    const e=await harness(t);await e.openBook();e.button('回应 伊妹妹').click();const request=e.pending('/api/missions/action'),before=e.change(kind);
    e.ack(request,postalState(2),{profile:{...before,revision:before.revision+1}});await e.flush();
    assert.equal(e.postOpens,0);assert.equal(e.missions.visible,false);assert.equal(posts(e).length,1);
    if(kind==='account')assert.equal(e.profile.account,'2345678');
    if(kind==='server')assert.equal(e.profile.server,2);
    if(kind==='owner')assert.equal(e.profile.visitOwner,'2345678');
  });
}

test('changing selected mission before postal ACK prevents auto opening and leaves the later view intact',async t=>{
  const e=await harness(t);await e.openBook();e.button('回应 伊妹妹').click();const request=e.pending('/api/missions/action'),p=responseProfile(e);
  const later=e.missions.open('1028');await later;await e.flush();assert.equal(e.pending('/api/missions'),undefined,'busy write defers a subsequent view refresh');
  e.ack(request,postalState(2),{profile:p});await e.flush();const refresh=e.pending('/api/missions');assert.ok(refresh);e.ack(refresh,postalState(2));await e.flush();assert.equal(e.postOpens,0);assert.equal(e.missions.visible,true);
  assert.equal(e.button('打开邮局寄信'),undefined);
});

test('missing, wrong-account, wrong-scene and stale-revision ACK cannot open or fabricate a second-step confirmation',async t=>{
  for(const kind of ['missing','account','scene','server','revision'])await t.test(kind,async sub=>{
    const e=await harness(sub);await e.openBook();e.button('回应 伊妹妹').click();const request=e.pending('/api/missions/action');
    let profile=responseProfile(e);if(kind==='missing')profile=undefined;else if(kind==='account')profile.account='2345678';else if(kind==='scene')profile.scene='coffee2';else if(kind==='server')profile.server=2;else profile.revision=e.profile.revision-1;
    e.ack(request,postalState(2),{profile});await e.flush();assert.equal(e.postOpens,0);assert.equal(e.missions.state.active.step,1);
    assert.equal(e.profile.account,'1234567');assert.equal(e.profile.scene,'mail');assert.equal(e.profile.server,1);
  });
});

test('higher current profile revision blocks a late lower-revision postal ACK',async t=>{
  const e=await harness(t);await e.openBook();e.button('回应 伊妹妹').click();const request=e.pending('/api/missions/action'),old=clone(e.profile);
  e.adopt({...old,revision:old.revision+2});e.ack(request,postalState(2),{profile:{...old,revision:old.revision+1}});await e.flush();
  assert.equal(e.postOpens,0);assert.equal(e.profile.revision,old.revision+2);assert.equal(e.missions.state.active.step,1);
});

test('mission sender reply failure leaves the original dialogue retryable and never opens/sends/claims',async t=>{
  const e=await harness(t);await e.openBook();e.button('回应 伊妹妹').click();
  e.reply(e.pending('/api/missions/action'),{code:'MISSION_STEP',message:'步骤已经变化，请刷新任务书'},409);await e.flush();
  assert.equal(e.postOpens,0);assert.equal(e.missions.busy,false);assert.equal(e.missions.state.active.step,1);
  assert.match(e.get('#missionLayer').textContent,/步骤已经变化/);assert.equal(e.button('回应 伊妹妹').disabled,false);
  assert.deepEqual(posts(e).map(row=>row.body.action),['dialogue']);
});

test('only exact source/hash/action/scene/requirement enables postal app; arbitrary historical app names do not execute',async t=>{
  const mutations=[
    ['source SHA',m=>m.source.sha256='old-source'],
    ['app',m=>m.steps[1].actions[0].action='untrusted.swf'],
    ['task point',m=>m.steps[1].actions[0].taskPoint='pretend-point'],
    ['point number',m=>m.steps[1].actions[0].pointNum='1'],
    ['scene',m=>m.steps[1].sceneIds=['coffee2']],
    ['start type',m=>m.steps[1].startType='npc'],
    ['requirement',m=>m.steps[1].requirements[0].kind='mail-game'],
    ['extra action',m=>m.steps[1].actions.push({...m.steps[1].actions[0]})],
    ['empty action',m=>m.steps[1].actions=[null]],
    ['empty requirement',m=>m.steps[1].requirements=[null]]
  ];
  for(const [name,mutate] of mutations)await t.test(name,async sub=>{
    const catalog=clone(original);mutate(catalog.missions.find(row=>row.id==='1027'));
    const e=await harness(sub,{catalog});await e.openBook();e.button('回应 伊妹妹').click();e.ack(e.pending('/api/missions/action'),postalState(2),{profile:responseProfile(e)});await e.flush();
    assert.equal(e.postOpens,0);assert.equal(e.button('打开邮局寄信'),undefined);
  });
});

test('a rewritten missionNpcTalk first action is not the original postal npcTalk ACK transition',async t=>{
  const catalog=clone(original);catalog.missions.find(row=>row.id==='1027').steps[0].actions[0].type='missionNpcTalk';
  const e=await harness(t,{catalog});await e.openBook();e.button('回应 伊妹妹').click();
  e.ack(e.pending('/api/missions/action'),postalState(2),{profile:responseProfile(e)});await e.flush();
  assert.equal(e.postOpens,0);assert.ok(e.button('打开邮局寄信'),'a verified second app step remains manually accessible');
});

test('manual app requires current mail room, unsettled requirement and available nonbusy module',async t=>{
  for(const kind of ['scene','complete','wrong-kind','missing-module','busy-module'])await t.test(kind,async sub=>{
    const e=await harness(sub,{withPost:kind!=='missing-module',profile:kind==='scene'?{scene:'coffee2'}:{}}),state=postalState(2);
    if(kind==='complete')state.active.requirements[0].current=1;
    if(kind==='wrong-kind')state.active.requirements[0].kind='mail-game';
    if(kind==='busy-module')e.context.BoxPost.busy=true;
    await e.openBook(state);const button=e.button('打开邮局寄信');if(button){assert.equal(button.disabled,true);button.click();}
    assert.equal(e.postOpens,0);assert.equal(posts(e).length,0);
  });
});

test('real postal progress retains the third original NPC dialogue and explicit one-time mission claim',async t=>{
  const e=await harness(t);await e.openBook(postalState(3));assert.equal(e.button('打开邮局寄信'),undefined);
  const reply=e.button('回应 伊妹妹');assert.ok(reply);assert.equal(e.button('领取奖励'),undefined);reply.click();
  const talk=e.pending('/api/missions/action');assert.deepEqual(talk.body,{action:'dialogue',missionId:'1027',step:3,dialogueIndex:0});
  e.ack(talk,postalState(3,1,'ready'),{profile:responseProfile(e)});await e.flush();assert.equal(e.postOpens,0);
  const claim=e.button('领取奖励');assert.ok(claim);assert.deepEqual(posts(e).map(row=>row.body.action),['dialogue']);
  claim.click();claim.click();const request=e.pending('/api/missions/action');assert.deepEqual(request.body,{action:'claim',missionId:'1027'});
  const state={...postalState(3),active:null,claimed:['1027']};e.ack(request,state,{profile:responseProfile(e),reward:{coins:200,honor:2200,xp:2200}});await e.flush();
  assert.deepEqual(posts(e).map(row=>row.body.action),['dialogue','claim']);assert.equal(e.postOpens,0);assert.match(e.get('#missionLayer').textContent,/奖励已经放进/);
});
