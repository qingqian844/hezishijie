'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createMissionCraftHarness,initialProfile,clone,settle}=require('./helpers/mission-craft-1019-client-harness.cjs');
const catalog=JSON.parse(fs.readFileSync(path.join(__dirname,'../public/legacy/data/mission-catalog.json'),'utf8'));
const mission=id=>catalog.missions.find(row=>row.id===id);
const state=values=>({version:7,active:null,available:{id:'1001',unlocked:true},claimed:[],tutorial:{moved:true,changedScene:true,acknowledged:false},...values});
function active(id,values={}){const step=mission(id).steps[0];return {id,status:'active',step:1,stepIndex:0,dialogueIndex:0,requirements:step.requirements.map(row=>({...row,current:0})),...values};}
const posts=e=>e.calls.filter(call=>call.options?.method==='POST');
const rows=e=>[...e.get('.mission-book-list').querySelectorAll('.mission-entry')];
const ids=e=>rows(e).map(row=>row.dataset.missionId);
async function fixture(t,options={}){
  const e=await createMissionCraftHarness({withCraft:false,catalog:options.catalog,profile:{...initialProfile(),...options.profile}});
  async function open(missions=state(),id){e.missions.open(id);await settle();e.ack(e.requests.at(-1),missions);await settle();}
  t.after(()=>e.pagehide());await open(options.state||state(),options.id);return {...e,open};
}

test('all eight chapters expose their own rows and cover all 46 distinct tasks without reads, actions or profile changes while paging',async t=>{
  const e=await fixture(t),before=clone(e.profile),beforeState=clone(e.missions.state),beforeCalls=e.calls.length,seen=[];
  assert.equal(e.button('上一章').disabled,true);
  for(let index=0;index<catalog.chapters.length;index++){
    const chapter=catalog.chapters[index];assert.equal(e.get('.mission-chapter-name').textContent,chapter.name);assert.equal(e.get('.mission-chapter-page').textContent,(index+1)+' / 8');assert.deepEqual(ids(e),chapter.missionIds);seen.push(...ids(e));
    const selected=rows(e).filter(row=>row.getAttribute('aria-pressed')==='true');assert.equal(selected.length,1);assert.ok(ids(e).includes(selected[0].dataset.missionId));
    if(index<catalog.chapters.length-1)e.button('下一章').click();
  }
  assert.equal(e.button('下一章').disabled,true);assert.equal(new Set(seen).size,46);assert.equal(seen.length,46);
  for(let index=7;index>0;index--)e.button('上一章').click();assert.equal(e.get('.mission-chapter-page').textContent,'1 / 8');assert.equal(e.calls.length,beforeCalls);assert.equal(posts(e).length,0);assert.deepEqual(clone(e.profile),before);assert.deepEqual(clone(e.missions.state),beforeState);
});

test('explicit deep links choose 1019 or 1014 chapters, with active and available fallbacks for an unspecified or unknown task',async t=>{
  for(const [id,missions,expected] of [
    ['1019',state({active:active('1014'),available:null}),4],
    ['1014',state({active:active('1019'),available:null}),3],
    [undefined,state({active:active('1019'),available:null}),4],
    [undefined,state({available:{id:'1005',unlocked:true}}),2],
    ['unknown-task',state({active:{id:'unknown-active'},available:{id:'1005',unlocked:true}}),2]
  ]){const e=await fixture(t,{id,state:missions});assert.equal(e.get('.mission-chapter-page').textContent,expected+' / 8');assert.ok(ids(e).includes(rows(e).find(row=>row.getAttribute('aria-pressed')==='true').dataset.missionId));assert.equal(posts(e).length,0);}
});

test('chapter completion counts only distinct claimed members and ignores ready, foreign and unknown task IDs',async t=>{
  const data=clone(catalog);data.chapters[1].missionIds.push('1006','unknown-task');
  const e=await fixture(t,{catalog:data,id:'1005',state:state({active:active('1005',{status:'ready'}),available:null,claimed:['1006','1006','1019','unknown-task']})});
  assert.deepEqual(ids(e),catalog.chapters[1].missionIds);assert.equal(e.get('.mission-chapter-progress').textContent,'本章完成：1 / 4');assert.match(rows(e).find(row=>row.dataset.missionId==='1005').textContent,/可领奖/);assert.equal(e.get('.mission-receipt'),null);assert.equal(posts(e).length,0);
});

test('detached rows and arrows cannot jump to another chapter, act after a refresh, or survive a close',async t=>{
  const e=await fixture(t,{id:'1014',state:state({active:active('1014'),available:null})}),oldRow=rows(e)[0],oldNext=e.button('下一章');
  oldNext.click();assert.equal(e.get('.mission-chapter-page').textContent,'4 / 8');oldRow.click();oldNext.click();assert.equal(e.get('.mission-chapter-page').textContent,'4 / 8');assert.ok(ids(e).includes(rows(e).find(row=>row.getAttribute('aria-pressed')==='true').dataset.missionId));
  const before=e.button('下一章');e.missions.refresh();await settle();before.click();e.ack(e.requests.at(-1),state({active:active('1014'),available:null}));await settle();before.click();assert.equal(e.get('.mission-chapter-page').textContent,'4 / 8');
  const closed=e.button('下一章');e.missions.close();closed.click();assert.equal(e.missions.visible,false);assert.equal(posts(e).length,0);
});

test('a pending dialogue disables paging and leaves its original mission request intact',async t=>{
  const e=await fixture(t,{id:'1019',state:state({active:active('1019'),available:null})}),oldNext=e.button('下一章');e.button('回应 烦不怕站长').click();const request=e.requests.at(-1);
  assert.deepEqual(request.body,{action:'dialogue',missionId:'1019',step:1,dialogueIndex:0});assert.equal(e.button('下一章').disabled,true);assert.equal(e.button('上一章').disabled,true);oldNext.click();assert.equal(e.get('.mission-chapter-page').textContent,'4 / 8');
  e.ack(request,state({active:active('1019',{dialogueIndex:1}),available:null}),{profile:{...e.profile,revision:6}});await settle();assert.equal(e.missions.state.active.dialogueIndex,1);assert.equal(posts(e).length,1);assert.equal(e.get('.mission-chapter-page').textContent,'4 / 8');
});

test('account, server and scene invalidation clear browsing and citizen drawer state before reopening on the actual task',async t=>{
  for(const kind of ['account','server','scene']){
    const e=await fixture(t,{id:'1019',state:state({active:active('1019'),available:null})});e.button('下一章').click();e.button('公民资料').click();assert.equal(e.get('.mission-citizen').hidden,false);const oldNext=e.button('下一章');
    if(kind==='scene'){e.scene('4');e.adopt({...e.context.BoxAPI.getProfile(),scene:'4',revision:6});}else e.adopt({...e.profile,account:kind==='account'?'2345678':e.profile.account,server:kind==='server'?2:e.profile.server,revision:6});assert.equal(e.missions.visible,false);oldNext.click();
    await e.open(state({available:{id:'1005',unlocked:true}}),undefined);assert.equal(e.get('.mission-chapter-page').textContent,'2 / 8');assert.equal(e.get('.mission-citizen').hidden,true);assert.equal(posts(e).length,0);
  }
});

test('a cancelled late read cannot restore old pages or select an unavailable chapter',async t=>{
  const e=await fixture(t);e.button('下一章').click();e.missions.refresh();await settle();const pending=e.requests.at(-1);e.missions.close();e.ack(pending,state({available:{id:'1046',unlocked:true}}));await settle();assert.equal(e.missions.visible,false);
  await e.open(state({available:{id:'1005',unlocked:true}}),'1005');assert.equal(e.get('.mission-chapter-page').textContent,'2 / 8');assert.equal(posts(e).length,0);
});

test('catalog reward previews remain separate from actual claim receipts and local confirmation never selects a task outside the chapter',async t=>{
  const e=await fixture(t,{profile:{scene:'farm'},id:'1008',state:state({active:active('1008',{status:'ready',requirements:[]}),available:null})}),preview=e.get('.mission-rewards').textContent;
  for(const reward of mission('1008').rewards)assert.ok(preview.includes(reward.name+' × '+reward.quantity));assert.match(preview,/预览/);assert.equal(e.get('.mission-receipt'),null);
  e.button('领取奖励').click();const request=e.requests.at(-1);assert.deepEqual(request.body,{action:'claim',missionId:'1008'});assert.equal(e.get('.mission-receipt'),null);
  e.ack(request,state({claimed:['1008'],available:{id:'1009',unlocked:true}}),{profile:{...e.profile,revision:6,coins:e.profile.coins+13},reward:{coins:13,honor:50,xp:50,items:[],produce:[]}});await settle();assert.match(e.get('.mission-receipt').textContent,/盒币 \+13/);assert.equal(e.get('.mission-rewards').textContent,preview);
  e.button('知道了').click();assert.equal(e.get('.mission-chapter-page').textContent,'2 / 8');assert.equal(e.get('.mission-name').textContent,mission('1008').name);assert.equal(e.get('.mission-chapter-progress').textContent,'本章完成：1 / 4');assert.equal(posts(e).length,1);
});

test('only the catalog hznc_1 identity shows Grey, intro and reward names stay live, and missing SWF art is never requested',async t=>{
  const e=await fixture(t,{profile:{scene:'farm'},id:'1005',state:state({active:active('1005'),available:null})});assert.equal(e.get('.mission-talk-name').textContent,'稻草人灰灰');assert.match(e.get('.mission-talk-portrait').src,/scarecrow-hznc-1/);e.button('任务书').click();assert.equal(e.get('.mission-intro').textContent,mission('1005').intro);assert.equal(e.get('.mission-npc-card').dataset.npcId,'hznc_1');assert.equal(e.get('.mission-npc-caption').textContent,'稻草人灰灰');assert.equal(e.get('.mission-npc-step').textContent,'1');assert.match(e.get('.mission-rewards').textContent,/粗糙糯米 × 3/);
  assert.equal([...e.context.document.body.querySelectorAll('img')].some(node=>String(node.src).endsWith('.swf')),false);e.button('上一章').click();assert.equal(e.get('.mission-npc-card'),null);
  const data=clone(catalog);data.missions.find(row=>row.id==='1005').steps[0].dialogues[0].npcId='another-npc';const other=await fixture(t,{catalog:data,id:'1005',state:state({active:active('1005'),available:null})});assert.equal(other.get('.mission-npc-card'),null);
});

test('citizen drawer keeps genuine unknown and zero values accessible and toggles without a mission request',async t=>{
  const e=await fixture(t,{profile:{citizen:{},inventory:{items:[],medals:[]}}}),calls=e.calls.length;assert.equal(e.get('.mission-citizen').hidden,true);assert.equal(e.get('.mission-level').textContent,'公民 LV —');assert.equal(e.get('.mission-medals').textContent,'勋章 0');e.button('公民资料').click();assert.equal(e.get('.mission-citizen').hidden,false);assert.equal(e.button('公民资料').getAttribute('aria-expanded'),'true');e.button('公民资料').click();assert.equal(e.get('.mission-citizen').hidden,true);assert.equal(e.calls.length,calls);assert.equal(posts(e).length,0);
});

test('paging, tutorial, keyboard focus trapping and Escape retain local behavior with no accidental task action',async t=>{
  const e=await fixture(t),panel=e.get('.mission-panel'),layer=e.get('#missionLayer');panel.focus();let prevented=false;layer.emit('keydown',{key:'Tab',shiftKey:true,preventDefault(){prevented=true;}});assert.equal(prevented,true);const controls=[...panel.querySelectorAll('button')].filter(node=>!node.disabled);assert.equal(e.context.document.activeElement,controls.at(-1));layer.emit('keydown',{key:'Tab',shiftKey:false});assert.equal(e.context.document.activeElement,controls[0]);
  e.button('下一章').focus();e.button('下一章').click();assert.equal(e.context.document.activeElement,e.button('下一章'));e.button('初来盒子世界').click();assert.equal(e.get('.mission-name').textContent,'初来盒子世界');assert.ok(e.button('我学会了'));e.button('下一章').click();assert.equal(e.get('.mission-chapter-page').textContent,'3 / 8');assert.notEqual(e.get('.mission-name').textContent,'初来盒子世界');layer.emit('keydown',{key:'Escape'});assert.equal(e.missions.visible,false);assert.equal(posts(e).length,0);
});

test('long original dialogue text remains complete and the existing reply and close controls remain reachable',async t=>{
  const data=clone(catalog),text='真实任务长剧情\n'.repeat(90);data.missions.find(row=>row.id==='1005').steps[0].dialogues[0].text=text;
  const e=await fixture(t,{catalog:data,profile:{scene:'farm'},id:'1005',state:state({active:active('1005'),available:null})});assert.equal(e.get('.mission-dialogue-text').textContent,text);assert.ok(e.button('回应 稻草人灰灰'));assert.equal(e.button('关闭任务书').disabled,false);assert.equal(posts(e).length,0);
});

test('current 1002 mission NPC replies send one exact existing request and wait for each authoritative acknowledgement',async t=>{
  const missions=state({active:active('1002'),available:null}),e=await fixture(t,{profile:{scene:'home'},id:'1002',state:missions}),before=clone(e.context.BoxAPI.getProfile());
  assert.ok(e.get('.mission-talk-panel'));assert.equal(e.get('.mission-talk-name').textContent,'嘎嘎');assert.equal(e.get('.mission-talk-portrait').src,'/legacy/map/npc/gaga.png');assert.equal(posts(e).length,0);assert.equal(e.missions.action,undefined);
  e.button('回应 嘎嘎').click();e.button('回应 嘎嘎').click();const first=e.requests.at(-1);
  assert.deepEqual(first.body,{action:'dialogue',missionId:'1002',step:1,dialogueIndex:0});assert.equal(posts(e).length,1);assert.equal(e.missions.state.active.dialogueIndex,0);assert.deepEqual(clone(e.context.BoxAPI.getProfile()),before);assert.equal(e.button('回应 嘎嘎').disabled,true);
  e.ack(first,state({active:active('1002',{dialogueIndex:1}),available:null}),{profile:{...e.context.BoxAPI.getProfile(),revision:6}});await settle();
  assert.equal(e.missions.state.active.dialogueIndex,1);assert.equal(e.get('.mission-talk-text').textContent,mission('1002').steps[0].dialogues[1].text);assert.equal(e.get('.mission-receipt'),null);
  e.button('回应 嘎嘎').click();assert.deepEqual(e.requests.at(-1).body,{action:'dialogue',missionId:'1002',step:1,dialogueIndex:1});assert.equal(posts(e).length,2);
});

test('true 1002 step3 index1 displays the saved source sentence without changing state, wallet, movie points or rewards',async t=>{
  const step=mission('1002').steps.find(row=>row.number===3),missions=state({active:active('1002',{step:3,stepIndex:2,dialogueIndex:1,requirements:step.requirements.map(row=>({...row,current:0}))}),available:null});
  const e=await fixture(t,{profile:{scene:'home'},id:'1002',state:missions}),before=clone(e.context.BoxAPI.getProfile()),beforeState=clone(e.missions.state);
  assert.equal(e.get('.mission-talk-text').textContent,'这次的演出，我会永远记住的，实在是太令人激动了。我从来没有这种感受过。谢谢你，小盒子。');assert.equal(e.button('回应 嘎嘎').textContent,'别客气啦，这才是朋友应该做的呢。');assert.equal(step.dialogues[1].actionIndex,2);assert.equal(step.actions[0].type,'movie');
  assert.equal(posts(e).length,0);assert.deepEqual(clone(e.context.BoxAPI.getProfile()),before);assert.deepEqual(clone(e.missions.state),beforeState);assert.equal(e.button('领取奖励'),undefined);assert.equal(e.get('.mission-receipt'),null);
});

test('background reads never mount while open, book return, chapter browsing and active reselection only choose presentation',async t=>{
  const e=await createMissionCraftHarness({withCraft:false,profile:{...initialProfile(),scene:'home'}}),missions=state({active:active('1002'),available:null});t.after(()=>e.pagehide());
  e.missions.refresh();await settle();e.ack(e.requests.at(-1),missions);await settle();assert.equal(e.missions.visible,false);assert.equal(e.get('#missionLayer'),null);
  e.missions.open('1002');await settle();e.ack(e.requests.at(-1),missions);await settle();assert.ok(e.get('.mission-talk-panel'));const calls=e.calls.length,before=clone(e.context.BoxAPI.getProfile()),beforeState=clone(e.missions.state);
  e.button('任务书').click();assert.equal(e.get('.mission-talk-panel'),null);assert.equal(e.get('.mission-chapter-page').textContent,'1 / 8');e.button('下一章').click();e.button('上一章').click();rows(e).find(row=>row.dataset.missionId==='1002').click();assert.ok(e.get('.mission-talk-panel'));
  assert.equal(e.calls.length,calls);assert.equal(posts(e).length,0);assert.deepEqual(clone(e.context.BoxAPI.getProfile()),before);assert.deepEqual(clone(e.missions.state),beforeState);
  e.missions.refresh();await settle();e.ack(e.requests.at(-1),missions);await settle();assert.ok(e.get('.mission-talk-panel'));assert.equal(posts(e).length,0);
});

test('same-index redraws, book return, active reselection, generic replacement and close invalidate earlier NPC reply nodes',async t=>{
  const e=await fixture(t,{profile:{scene:'home'},id:'1002',state:state({active:active('1002'),available:null})});
  const same=e.button('回应 嘎嘎');e.adopt({...e.context.BoxAPI.getProfile()});same.click();assert.equal(posts(e).length,0);
  const npc=e.button('回应 嘎嘎');e.button('任务书').click();npc.click();assert.equal(posts(e).length,0);const book=e.button('回应 嘎嘎');rows(e).find(row=>row.dataset.missionId==='1002').click();book.click();assert.ok(e.get('.mission-talk-panel'));assert.equal(posts(e).length,0);
  const replaced=e.button('回应 嘎嘎');e.context.dispatchEvent({type:'box:hotspot',detail:{id:'gaga',dialogue:{name:'嘎嘎',text:'普通场景对白'}}});replaced.click();assert.equal(e.missions.visible,false);assert.equal(posts(e).length,0);
  await e.open(state({active:active('1002'),available:null}),'1002');const closed=e.button('回应 嘎嘎');e.missions.close();closed.click();assert.equal(e.missions.visible,false);assert.equal(posts(e).length,0);
});

test('failed, lower-revision and foreign-room NPC acknowledgements keep actual progress and wallet intact',async t=>{
  for(const kind of ['failed','low-revision','account','server','scene']){
    const missions=state({active:active('1002'),available:null}),e=await fixture(t,{profile:{scene:'home'},id:'1002',state:missions}),before=clone(e.context.BoxAPI.getProfile());
    e.button('回应 嘎嘎').click();const pending=e.requests.at(-1);
    if(kind==='failed')e.reply(pending,{message:'真实回应未保存'},409);
    else e.ack(pending,state({active:active('1002',{dialogueIndex:1}),available:null}),{profile:{...before,revision:kind==='low-revision'?4:6,account:kind==='account'?'7654321':before.account,server:kind==='server'?2:before.server,scene:kind==='scene'?'4':before.scene,coins:before.coins+200}});
    await settle();assert.equal(e.missions.state.active.dialogueIndex,0);assert.deepEqual(clone(e.context.BoxAPI.getProfile()),before);assert.equal(posts(e).length,1);assert.equal(e.get('.mission-receipt'),null);
    if(kind==='failed'){assert.equal(e.get('.mission-talk-notice').textContent,'真实回应未保存');assert.equal(e.get('.mission-talk-notice').getAttribute('role'),'alert');assert.equal(e.button('回应 嘎嘎').disabled,false);}
    else if(e.requests.at(-1)!==pending){e.ack(e.requests.at(-1),missions);await settle();assert.equal(e.missions.state.active.dialogueIndex,0);}
  }
});

test('room, logout and pagehide invalidation discard pending NPC responses and detached handlers',async t=>{
  for(const kind of ['account','server','scene','logout','pagehide']){
    const e=await fixture(t,{profile:{scene:'home'},id:'1002',state:state({active:active('1002'),available:null})}),old=e.button('回应 嘎嘎'),before=clone(e.context.BoxAPI.getProfile());old.click();const pending=e.requests.at(-1);
    if(kind==='scene')e.scene('4');else if(kind==='logout'||kind==='pagehide')e.context.dispatchEvent({type:kind==='logout'?'box:logout':'pagehide'});else e.adopt({...before,revision:6,account:kind==='account'?'7654321':before.account,server:kind==='server'?2:before.server});
    const current=clone(e.context.BoxAPI.getProfile());old.click();e.ack(pending,state({active:active('1002',{dialogueIndex:1}),available:null}),{profile:{...before,revision:7,coins:before.coins+200}});await settle();assert.equal(e.missions.visible,false);assert.equal(e.get('#missionLayer'),null);assert.deepEqual(clone(e.context.BoxAPI.getProfile()),current);assert.equal(posts(e).length,1);
  }
});

test('visit-owner changes only dispose temporary NPC UI and a submitted same-room action still settles its legitimate acknowledgement',async t=>{
  const e=await fixture(t,{profile:{scene:'home'},id:'1002',state:state({active:active('1002'),available:null})}),old=e.button('回应 嘎嘎');old.click();const pending=e.requests.at(-1);
  assert.deepEqual(pending.body,{action:'dialogue',missionId:'1002',step:1,dialogueIndex:0});e.adopt({...e.context.BoxAPI.getProfile(),visitOwner:'7654321',revision:6});assert.equal(e.missions.visible,false);old.click();
  e.ack(pending,state({active:active('1002',{dialogueIndex:1}),available:null}),{profile:{...e.context.BoxAPI.getProfile(),revision:7,coins:e.context.BoxAPI.getProfile().coins+9}});await settle();assert.equal(e.missions.state.active.dialogueIndex,1);assert.equal(e.context.BoxAPI.getProfile().revision,7);assert.equal(e.context.BoxAPI.getProfile().coins,909);assert.equal(e.missions.visible,false);assert.equal(posts(e).length,1);
  await e.open(state({active:active('1002'),available:null}),'1002');assert.ok(e.get('.mission-talk-panel'));const socialOld=e.button('回应 嘎嘎');e.context.BoxSocial={owner:{account:'2222222'}};socialOld.click();assert.equal(e.missions.visible,false);assert.equal(posts(e).length,1);
});

test('unknown NPC identities retain true text without guessed portrait while action mismatches and noncurrent states retain the book',async t=>{
  for(const identity of ['_unknown_1','toString','__proto__','constructor']){
    const data=clone(catalog),step=data.missions.find(row=>row.id==='1002').steps[0],dialogue=step.dialogues[0];dialogue.npcId=identity;dialogue.npcName='真实陌生NPC';dialogue.text='你好，{boxName}。';step.actions[dialogue.actionIndex].action=[dialogue.npcId,dialogue.npcName,dialogue.text,dialogue.reply].join('|');
    const unknown=await fixture(t,{catalog:data,profile:{scene:'home'},id:'1002',state:state({active:active('1002'),available:null})});assert.equal(unknown.get('.mission-talk-name').textContent,'真实陌生NPC');assert.equal(unknown.get('.mission-talk-text').textContent,'你好，当前盒子。');assert.equal(unknown.get('.mission-talk-portrait'),null);assert.equal(posts(unknown).length,0);
  }
  for(const kind of ['type','action','point','count','index']){const malformed=clone(catalog),target=malformed.missions.find(row=>row.id==='1002').steps[0],talk=target.dialogues[0],raw=target.actions[talk.actionIndex];if(kind==='type')raw.type='npcTalk';if(kind==='action')raw.action='other-npc|嘎嘎|不匹配|继续';if(kind==='point')raw.taskPoint='invented-point';if(kind==='count')raw.pointNum='1';if(kind==='index')talk.actionIndex=999;const e=await fixture(t,{catalog:malformed,profile:{scene:'home'},id:'1002',state:state({active:active('1002'),available:null})});assert.equal(e.get('.mission-talk-panel'),null);assert.ok(e.get('.mission-book-pages'));assert.equal(posts(e).length,0);}
  for(const [profileValues,missions,id] of [[{scene:'1'},state({active:active('1002'),available:null}),'1002'],[{scene:'home'},state({available:{id:'1002',unlocked:true}}),'1002'],[{scene:'home'},state({active:active('1002',{status:'ready'}),available:null}),'1002'],[{scene:'home'},state({active:active('1002'),available:null}),'1001'],[{scene:'1'},state({active:active('1005'),available:null}),'1005']]){const e=await fixture(t,{profile:profileValues,id,state:missions});assert.equal(e.get('.mission-talk-panel'),null);assert.equal(posts(e).length,0);}
});

test('NPC long text, focus trapping, busy notice and Escape remain accessible and closing a delayed response never remounts',async t=>{
  const data=clone(catalog),step=data.missions.find(row=>row.id==='1002').steps[0],dialogue=step.dialogues[0];dialogue.text='真实长对白\n'.repeat(90)+'你好，{boxName}。';dialogue.reply='你好，{boxName}。';step.actions[dialogue.actionIndex].action=[dialogue.npcId,dialogue.npcName,dialogue.text,dialogue.reply].join('|');
  const e=await fixture(t,{catalog:data,profile:{scene:'home'},id:'1002',state:state({active:active('1002'),available:null})}),panel=e.get('.mission-talk-panel'),layer=e.get('#missionLayer');assert.equal(e.get('.mission-talk-text').textContent,dialogue.text.replace(/\{boxName\}/g,'当前盒子'));assert.equal(e.button('回应 嘎嘎').textContent,'你好，当前盒子。');assert.equal(panel.getAttribute('role'),'dialog');assert.equal(panel.getAttribute('aria-modal'),'true');assert.match(panel.getAttribute('aria-label'),/嘎嘎/);
  panel.focus();layer.emit('keydown',{key:'Tab',shiftKey:true});const controls=[...panel.querySelectorAll('button')].filter(node=>!node.disabled);assert.equal(e.context.document.activeElement,controls.at(-1));layer.emit('keydown',{key:'Tab',shiftKey:false});assert.equal(e.context.document.activeElement,controls[0]);
  e.button('回应 嘎嘎').focus();e.adopt({...e.context.BoxAPI.getProfile()});assert.equal(e.context.document.activeElement,e.button('回应 嘎嘎'));e.button('回应 嘎嘎').click();const pending=e.requests.at(-1);assert.equal(e.get('.mission-talk-panel').getAttribute('aria-busy'),'true');assert.equal(e.get('.mission-talk-notice').textContent,'正在确认…');assert.equal(e.button('任务书').disabled,true);assert.equal(e.button('关闭对话').disabled,false);
  layer.emit('keydown',{key:'Escape'});assert.equal(e.missions.visible,false);assert.equal(e.context.document.activeElement,e.context.document.body);e.ack(pending,state({active:active('1002',{dialogueIndex:1}),available:null}),{profile:{...e.context.BoxAPI.getProfile(),revision:6}});await settle();assert.equal(e.missions.state.active.dialogueIndex,1);assert.equal(e.missions.visible,false);assert.equal(posts(e).length,1);
});

test('preserved ordinary book replies also reject same-index redraws, closed controls and generic NPC replacement',async t=>{
  const e=await fixture(t,{id:'1019',state:state({active:active('1019'),available:null})});assert.equal(e.get('.mission-talk-panel'),null);
  const old=e.button('回应 烦不怕站长');e.adopt({...e.context.BoxAPI.getProfile()});old.click();assert.equal(posts(e).length,0);const replaced=e.button('回应 烦不怕站长');e.context.dispatchEvent({type:'box:hotspot',detail:{id:'stationMaster',dialogue:{name:'烦不怕',text:'原场景对白'}}});replaced.click();assert.equal(e.missions.visible,false);assert.equal(posts(e).length,0);
  await e.open(state({active:active('1019'),available:null}),'1019');const closed=e.button('回应 烦不怕站长');e.missions.close();closed.click();assert.equal(e.missions.visible,false);assert.equal(posts(e).length,0);
});

test('the four XML movie actions lead into their dialogues without making task writes or replaying on redraw',async t=>{
  for(const [id,number,scene,key] of [['1001',1,'home','night'],['1002',3,'home','applause'],['1005',1,'farm','straw'],['1006',1,'farm','petals']]){
    const e=await fixture(t,{profile:{scene}}),films=[];
    let owner;
    e.context.BoxCinema={story(f,el){owner=el;films.push(f);return true;},dismissStory(el){if(owner===el)owner=null;}};
    await e.open(state({active:active(id,{step:number,stepIndex:number-1}),available:null}),id);
    assert.deepEqual(films,[key]);assert.equal(owner,e.get('#missionLayer'));assert.equal(posts(e).length,0);
    e.adopt({...e.context.BoxAPI.getProfile()});assert.deepEqual(films,[key]);
    e.missions.close();assert.equal(owner,null);
  }
});
test('only a live 1002 participation requirement opens the real theater, without claiming participation',async t=>{
  const e=await fixture(t,{profile:{scene:'home'}});let entered=0;
  e.context.BoxTheater={open(){entered++;}};
  await e.open(state({active:active('1002',{step:2,stepIndex:1,requirements:[{kind:'theater',point:'game_theater_1',count:1,current:0}]}),available:null}),'1002');
  const link=e.button('进入百盒汇剧场');assert.ok(link);link.click();link.click();assert.equal(entered,1);
  assert.equal(e.missions.visible,false);assert.equal(posts(e).length,0);
});

test('picture sequences use only acknowledged progress, including the 3+2 farm page; no implied rewards',async t=>{
  const e=await fixture(t,{profile:{scene:'farm'}}),id='1006',step=mission(id).steps[3];
  const making=state({active:active(id,{step:4,stepIndex:3,requirements:step.requirements.map(r=>({...r,current:0}))}),available:null});
  await e.open(making,id);
  const tiles=()=>[...e.get('.mission-strip').querySelectorAll('.mission-tile')];
  assert.deepEqual(tiles().map(s=>s.dataset.state),['done','done','done','now','later']);
  assert.equal(e.get('.mission-strip').querySelectorAll('.mission-done').length,3);
  assert.equal(tiles()[3].getAttribute('aria-current'),'step');assert.match(tiles()[3].textContent,/学习如何来收获.*0\/1/);
  assert.match(tiles()[4].textContent,/卖种植的农产品/);assert.match(e.get('.mission-conditions').textContent,/0 \/ 1/);
  e.button('上一章').click();assert.equal(e.get('.mission-strip').querySelectorAll('.mission-tile').length,1);
  await e.open(state({claimed:[id]}),id);
  assert.equal(tiles().length,5);assert.ok(tiles().every(s=>s.dataset.state==='done'));assert.equal(posts(e).length,0);
});
test('the illustrated actions open a single matching tool, never sell, harvest, spend or fabricate progress',async t=>{
  for(const [id,number,scene,host,method,args] of [
    ['1003',2,'home','BoxDream','open',[]],['1003',3,'home','BoxDream','openFriends',[]],
    ['1004',3,'mushroom1','BoxHome','showWarehouse',['store']],
    ['1006',2,'farm','BoxFarm','showDrawer',['seeds']],['1006',3,'farm','BoxFarm','showDrawer',['tools']],
    ['1006',4,'farm','BoxFarm','showHarvest',[]],['1006',5,'farm','BoxFarmDelivery','open',[]],
    ['1007',2,'farm','BoxFarm','showButterflies',[]],['1007',3,'farm','BoxFarm','showStudy',[]],['1008',2,'farm','BoxSocial','open',[]]
  ]){
    const e=await fixture(t,{profile:{scene}}),called=[],step=mission(id).steps[number-1];
    e.context[host]={[method](...args){called.push(args);}};
    const progress=state({available:null,active:active(id,{step:number,stepIndex:number-1,dialogueIndex:step.dialogues.length,requirements:step.requirements.map(r=>({...r,current:0}))})});
    await e.open(progress,id);
    const stale=e.get('.mission-route');assert.ok(stale,id+' step '+number);const tile=e.get('.mission-strip').children[number-1];
    assert.equal(tile.dataset.link,'true');
    await e.open(progress,id);stale.click();tile.click();assert.equal(called.length,0);
    const link=e.get('.mission-route');e.get('.mission-strip').children[number-1].click();link.click();
    assert.deepEqual(called,[args]);assert.equal(e.missions.visible,false);assert.equal(posts(e).length,0);
  }
});
test('放蝴蝶 · 对话后在已同步的好友农场可打开放养，第三步只能回自家研究',async t=>{
  const id='1007',friend='7654321',e=await fixture(t,{profile:{scene:'farm',visitOwner:friend}}),calls=[];
  const farm=e.context.BoxFarm={active:true,ownerAccount:friend,missionVisit:true,
    showButterflies:()=>calls.push('放养'),studyAtHome:()=>calls.push('回家'),showStudy:()=>assert.fail('不能操作好友的研究所')};
  e.context.BoxSocial={owner:{account:friend}};
  for(const n of [2,3]){
    const step=mission(id).steps[n-1];
    const progress=state({available:null,active:active(id,{step:n,stepIndex:n-1,dialogueIndex:step.dialogues.length,
      requirements:step.requirements.map(r=>({...r,current:0}))})});
    await e.open(progress,id);
    const button=e.get('.mission-route'),tile=e.get('.mission-strip').children[n-1];
    assert.equal(button.disabled,false);assert.equal(tile.dataset.link,'true');
    farm.missionVisit=false;button.click();assert.equal(calls.length,n-2);
    farm.missionVisit=true;tile.click();assert.equal(e.missions.visible,false);
  }
  assert.deepEqual(calls,['放养','回家']);assert.equal(posts(e).length,0);
});

test('unfinished grey dialogue, other scenes and visits cannot open the farm delivery route',async t=>{
  const id='1007',e=await fixture(t,{profile:{scene:'farm'}}),step=mission(id).steps[1];
  let visits=0;
  e.context.BoxFarm={showButterflies(){visits++;}};
  const current=state({available:null,active:active(id,{step:2,stepIndex:1,requirements:step.requirements.map(r=>({...r,current:0}))})});
  await e.open(current,id);assert.ok(e.button('回应 稻草人灰灰'));assert.equal(e.get('.mission-route'),null);
  e.button('任务书').click();assert.equal(e.get('.mission-route'),null);
  current.active.dialogueIndex=1;await e.open(current,id);const old=e.get('.mission-route');
  e.adopt({...e.context.BoxAPI.getProfile(),visitOwner:'7654321',revision:6});old.click();
  assert.equal(visits,0);assert.equal(posts(e).length,0);
  const other=await fixture(t,{id,profile:{scene:'home'},state:current});assert.equal(other.get('.mission-route'),null);
  assert.ok(other.button('前往任务地点'));
});

test('丑小龙演出不播放小红帽谢幕，对话和任务书均按本人参加的剧目显示',async t=>{
  const e=await fixture(t,{profile:{scene:'home'}}),films=[];
  e.context.BoxCinema={story(id){films.push(id);return true;}};
  for(const i of [0,2]){
    await e.open(state({active:active('1002',{step:3,stepIndex:2,theaterStory:'ugly-dragon',dialogueIndex:i}),available:null}),'1002');
    const text=e.get('.mission-talk-text').textContent;
    assert.match(text,/丑小龙的梦想/);assert.doesNotMatch(text,/小红帽|大灰狼/);
    e.button('任务书').click();assert.equal(e.get('.mission-dialogue-text').textContent,text);
    e.missions.close();
  }
  assert.deepEqual(films,[]);assert.equal(posts(e).length,0);
});

test('任务按钮直接打开本地议事厅、书屋、画室和工厂的实际入口，无自动完成',async t=>{
  for(const [id,number,target] of [
    ['1010',2,'friends'],['1017',2,'search'],['1018',2,'station-trash'],['1018',3,'station-dog'],
    ['1025',2,'openATM'],['1039',2,'canvas/mall/mall.html'],['1044',3,'oath'],['1046',2,'shichang01'],
    ['1010',3,'develop'],['1010',4,'market'],['1011',2,'rally'],['1013',2,'hatch'],['1014',3,'spiritTreasure'],['1022',2,'citizenRules'],['1022',4,'protection'],['1023',3,'help'],['1028',2,'shelf'],['1029',2,'storyMachine'],
    ['1029',3,'storyBox'],['1030',2,'mook'],['1031',2,'doodle'],['1031',3,'doodleShow'],
    ['1026',2,'mailhelper'],['1033',3,'baozi2'],['1035',3,'g24point'],['1042',3,'jiaozihui'],
    ['1032',4,'lu88Sale'],['1036',2,'drawAndGuess'],['1036',3,'peng'],['1036',4,'cafe2-topic'],['1037',3,'diyBook']
  ]){
    const step=mission(id).steps[number-1],scene=step.sceneIds[0]||'townHall';
    const e=await fixture(t,{profile:{scene}}),calls=[];
    e.context.BoxSocial={open:()=>calls.push('friends'),findFriends:()=>calls.push('search')};
    e.context.BoxStationInteractions={openStation:id=>calls.push(id)};
    e.context.BoxOath={open:()=>calls.push('oath')};
    e.context.BoxScenes.load=id=>calls.push(id);
    e.context.BoxGame={openActivity:id=>calls.push(id),openFrame:url=>calls.push(url)};e.context.BoxHandbook={showHelp:()=>calls.push('help')};
    e.context.BoxGarageWorkshop={openResearch:()=>calls.push('develop'),openMarket:()=>calls.push('market')};
    e.context.BoxGarageGrowth={openRally:()=>calls.push('rally')};
    e.context.BoxCompanions={openIncubator:()=>calls.push('hatch')};
    e.context.BoxLibrary={open:()=>calls.push('shelf')};
    const progress=state({available:null,active:active(id,{step:number,stepIndex:number-1,dialogueIndex:step.dialogues.length,requirements:step.requirements.map(r=>({...r,current:0}))})});
    await e.open(progress,id);
    const link=e.get('.mission-route');assert.ok(link,target);link.click();link.click();
    assert.deepEqual(calls,[target]);assert.equal(posts(e).length,0);
    if(target==='protection'){
      const other=await fixture(t,{profile:{scene:'home'},id,state:progress});assert.equal(other.get('.mission-route'),null);
      assert.ok(other.button('前往任务地点'));assert.doesNotMatch(other.get('.mission-step-tip').textContent,/填写/);
    }
  }
});

test('车库 PK 只有在房主相符时才可查看好友赛车，不能替好友发出邀请',async t=>{
  const owner='7432165',id='1010',step=mission(id).steps[1];
  const e=await fixture(t,{profile:{scene:'garage',visitOwner:owner}});
  let viewed=0;
  e.context.BoxSocial={owner:{account:owner},ownerForScene:()=>owner};
  e.context.BoxGarageGrowth={openCars(){viewed++;}};
  const current=state({active:active(id,{step:2,stepIndex:1,requirements:step.requirements})});
  await e.open(current,id);const old=e.get('.mission-route');assert.match(old.textContent,/好友赛车/);
  e.context.BoxSocial.ownerForScene=()=>'7654321';old.click();assert.equal(viewed,0);
  e.context.BoxSocial.ownerForScene=()=>owner;await e.open(current,id);
  e.get('.mission-route').click();assert.equal(viewed,1);assert.equal(posts(e).length,0);
});

test('跳蚤市场 01–50 号厅能从任务书查看摊位并领取已完成的任务，错误号厅和过期按钮不算',async t=>{
  const id='1046',step=mission(id).steps[1];
  for(const [scene,zone,slot] of [['shichang01',1,1],['shichang50',50,8],['shichang51',0,0]]){
    const e=await fixture(t,{profile:{scene}}),calls=[];
    e.context.BoxFleaMarket={state:{zone:50,slots:[{slot:8,stall:{}}]},openStall(...args){calls.push(args);}};
    const current=state({active:active(id,{step:2,stepIndex:1,requirements:step.requirements})});
    await e.open(current,id);
    const link=e.get('.mission-route');
    if(!zone){assert.equal(link,null);assert.ok(e.button('前往任务地点'));continue;}
    assert.equal(link.disabled,false);link.click();link.click();
    assert.deepEqual(calls,[[zone,slot]]);assert.equal(posts(e).length,0);
    current.active.status='ready';await e.open(current,id);
    assert.equal(e.button('领取奖励').disabled,false);
  }
});

test('剧情任务独立分页并保留公民章进度，旧入口不能启动告急',async t=>{
  const e=await fixture(t),seen=[];
  e.context.BoxGame.openMariana=()=>seen.push('mariana');
  await e.open();const before=ids(e),active=clone(e.missions.state),writes=posts(e).length;
  e.button('剧情任务').click();
  assert.equal(e.get('.mission-chapter-name').textContent,'剧情任务');
  const stale=e.button('马上去');e.button('返回公民任务').click();stale.click();
  assert.deepEqual(ids(e),before);assert.deepEqual(seen,[]);
  e.button('剧情任务').click();e.button('马里亚纳告急').click();e.button('马上去').click();
  assert.deepEqual(seen,['mariana']);assert.deepEqual(clone(e.missions.state),active);assert.equal(posts(e).length,writes);
});

test('剧情任务 · 通讯员手册不占用已接公民任务',async t=>{
  const e=await fixture(t),seen=[];
  e.context.BoxGame.openReporters=()=>seen.push('press');
  await e.open();const held=clone(e.missions.state),writes=posts(e).length;
  e.button('剧情任务').click();e.button('盒子通讯员').click();e.button('查看手册').click();
  assert.deepEqual(seen,['press']);assert.equal(posts(e).length,writes);
  assert.deepEqual(clone(e.missions.state),held);
});

test('剧情任务 · 五彩环使用自己的手册，不替换公民任务或重复触发',async t=>{
  const e=await fixture(t),opened=[];
  e.context.BoxGame.openSummer=()=>opened.push(1);
  await e.open();const initial=clone(e.missions.state),writes=posts(e).length;
  e.button('剧情任务').click();e.button('五彩环的秘密').click();
  const book=e.button('查看手册');book.click();book.click();
  assert.deepEqual(opened,[1]);assert.equal(posts(e).length,writes);assert.deepEqual(clone(e.missions.state),initial);
});

test('剧情任务 · 木板案打开独立调查手册，不改公民章节',async t=>{
  const e=await fixture(t),opened=[];
  e.context.BoxGame.openPlank=()=>opened.push(1);
  await e.open();const initial=clone(e.missions.state),writes=posts(e).length;
  e.button('剧情任务').click();e.button('残缺的木板').click();
  const book=e.button('查看手册');book.click();book.click();
  assert.deepEqual(opened,[1]);assert.equal(posts(e).length,writes);assert.deepEqual(clone(e.missions.state),initial);
});

test('剧情任务 · 防蚊小妙招打开独立调查手册，不改公民章节',async t=>{
  const e=await fixture(t),opened=[];
  e.context.BoxGame.openBuzz=()=>opened.push(1);
  await e.open();const initial=clone(e.missions.state),writes=posts(e).length;
  e.button('剧情任务').click();e.button('防蚊小妙招').click();
  const book=e.button('查看手册');book.click();book.click();
  assert.deepEqual(opened,[1]);assert.equal(posts(e).length,writes);assert.deepEqual(clone(e.missions.state),initial);
});

test('梦乡惊现怪兽 · 第四页和手记返回共用本章，旧按钮不重复打开，不推进公民任务',async t=>{
  const e=await fixture(t,{profile:{dreamMonster:{step:3,count:15}}}),opened=[];
  e.context.BoxGame.openDreamMonster=()=>opened.push(1);
  await e.open();const before=clone(e.missions.state),writes=posts(e).length;
  e.button('剧情任务').click();rows(e)[0].emit('keydown',{key:'End'});
  assert.equal(e.get('.tale-selected'),e.button('父亲节礼物'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  e.button('梦乡惊现怪兽').click();assert.match(e.get('.tale-selected').textContent,/捡鞭炮 15\/50/);
  const open=e.button('查看手册');open.click();open.click();
  e.missions.openDreamBook();await settle();e.ack(e.requests.at(-1),before);await settle();
  assert.equal(e.get('.tale-selected'),e.button('梦乡惊现怪兽'));open.click();
  assert.deepEqual(opened,[1]);assert.equal(posts(e).length,writes);assert.deepEqual(clone(e.missions.state),before);
});

test('科学明星赛 · 第四页键盘选中后只开一次，翻页不代报名、不推进公民任务',async t=>{
  const e=await fixture(t),calls=[];
  e.context.BoxGame.openScienceWeek=()=>calls.push('science');
  await e.open();const before=clone(e.missions.state),writes=posts(e).length;
  e.button('剧情任务').click();rows(e)[0].emit('keydown',{key:'End'});
  assert.equal(e.get('.tale-selected'),e.button('父亲节礼物'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.get('.tale-selected'),e.button('科学明星赛'));
  const stale=e.button('查看手册');
  e.button('上一页剧情').click();stale.click();assert.equal(calls.length,0);
  e.button('下一页剧情').click();e.button('科学明星赛').click();
  const open=e.button('查看手册');open.click();open.click();
  assert.deepEqual(calls,['science']);assert.equal(posts(e).length,writes);assert.deepEqual(clone(e.missions.state),before);
});

test('水獭 · 第四页可回看，读手册不扣冰西瓜、不推进公民任务',async t=>{
  const e=await fixture(t,{profile:{otterStory:{step:7}}}),calls=[];
  e.context.BoxGame.openOtter=()=>calls.push('otter');
  await e.open();const before=clone(e.missions.state),writes=posts(e).length;
  e.button('剧情任务').click();rows(e)[0].emit('keydown',{key:'End'});
  assert.equal(e.get('.tale-selected'),e.button('父亲节礼物'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  e.button('寂寞的水獭').click();
  assert.match(e.get('.tale-selected').textContent,/带 5 块冰西瓜/);
  const old=e.button('查看手册');old.click();old.click();
  e.missions.openOtterBook();await settle();e.ack(e.requests.at(-1),before);await settle();
  assert.equal(e.get('.tale-selected'),e.button('寂寞的水獭'));old.click();
  assert.deepEqual(calls,['otter']);assert.equal(posts(e).length,writes);assert.deepEqual(clone(e.missions.state),before);
});

test('父亲节礼物 · 翻到第五页和跨页移动都能找到手记，退出后旧按钮不再执行',async t=>{
  const e=await fixture(t),opened=[];
  e.context.BoxGame.openFatherGift=()=>opened.push('gift');
  await e.open();const before=clone(e.missions.state),writes=posts(e).length;
  e.button('剧情任务').click();
  for(let i=0;i<3;i++)e.button('下一页剧情').click();
  assert.equal(rows(e).length,8);assert.equal(rows(e).at(-1),e.button('科学明星赛'));
  e.button('下一页剧情').click();
  assert.equal(e.get('.tale-selected'),e.button('父亲节礼物'));assert.equal(rows(e).length,1);
  const stale=e.button('查看手册');
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});stale.click();
  assert.equal(e.context.document.activeElement,e.button('科学明星赛'));assert.deepEqual(opened,[]);
  e.get('.tale-selected').emit('keydown',{key:'ArrowDown'});
  assert.equal(e.context.document.activeElement,e.button('父亲节礼物'));
  const open=e.button('查看手册');open.click();open.click();stale.click();
  assert.deepEqual(opened,['gift']);assert.equal(posts(e).length,writes);assert.deepEqual(clone(e.missions.state),before);
});

test('剧情目录整页翻看，光标跟随选择且不改变公民章节',async t=>{
  const e=await fixture(t),chosen=[];
  e.context.BoxGame.openBuzz=()=>chosen.push('buzz');
  await e.open();e.button('下一章').click();
  const old=ids(e),writes=e.calls.length;
  e.button('剧情任务').click();
  const first=rows(e)[0],last=rows(e).at(-1);
  assert.equal(rows(e).length,8);assert.equal(e.button('上一页剧情').disabled,true);
  const more=e.button('下一页剧情');assert.equal(more.disabled,false);
  first.emit('keydown',{key:'End'});
  assert.equal(e.context.document.activeElement,e.button('父亲节礼物'));
  assert.equal(rows(e).length,1);assert.equal(e.button('下一页剧情').disabled,true);
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('科学明星赛'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('寂寞的水獭'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('梦乡惊现怪兽'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('封印恶魔蛋'));
  assert.equal(rows(e).length,8);assert.equal(e.button('下一页剧情').disabled,false);
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('爱美的毛毛虫'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('特别的交易'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('迷你小绿仙'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('黑衣人的阴谋'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('黑白的盒子世界'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('帮助中心'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('奇怪的教师节礼物'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('赶作业的奶泡'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('急速前进⑤个人赛'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('迷糊豆'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('寻找福蛋'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('巨坑之谜'));
  assert.equal(rows(e).length,8);assert.equal(e.button('下一页剧情').disabled,false);
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('迷音喇叭'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('古怪的米诺'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('银河七号'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('找珍珠'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('小黑妞米诺'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('恐龙岛的蜃景'));
  assert.equal(rows(e).length,8);assert.equal(e.button('下一页剧情').disabled,false);
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('快乐过端午'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.context.document.activeElement,e.button('青蛙公主'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});more.click();
  assert.equal(e.context.document.activeElement,e.button('防蚊小妙招'));
  assert.equal(e.get('.tale-selected').getAttribute('aria-pressed'),'true');
  last.click();first.emit('keydown',{key:'Home'});
  assert.equal(e.get('.tale-selected'),e.button('防蚊小妙招'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowUp'});
  assert.equal(e.get('.tale-selected'),e.button('残缺的木板'));
  e.get('.tale-selected').emit('keydown',{key:'ArrowDown'});
  assert.equal(e.get('.tale-selected'),e.button('防蚊小妙招'));
  e.button('返回公民任务').click();assert.deepEqual(ids(e),old);
  e.button('剧情任务').click();assert.equal(e.get('.tale-selected'),e.button('防蚊小妙招'));
  assert.deepEqual(chosen,[]);assert.equal(e.calls.length,writes);
  e.button('查看手册').click();assert.deepEqual(chosen,['buzz']);
});

test('青蛙公主 · 翻第二页进湿地，旧页按钮不会开错故事',async t=>{
  const e=await fixture(t),events=[];
  e.context.BoxGame.openFrog=()=>events.push('frog');
  await e.open();e.button('剧情任务').click();
  const count=e.calls.length;e.button('下一页剧情').click();
  const stale=e.button('查看手册');
  e.button('上一页剧情').click();stale.click();
  assert.deepEqual(events,[]);e.button('马里亚纳告急').emit('keydown',{key:'PageDown'});
  assert.equal(e.get('.tale-selected'),e.button('青蛙公主'));
  e.button('查看手册').click();assert.deepEqual(events,['frog']);
  assert.equal(e.calls.length,count);
});

test('剧情目录 · 蜃景在第二页，续读不提交公民任务，不消费炫彩石',async t=>{
 const e=await fixture(t,{profile:{summerStories:{mirage:{step:3,marks:0}}}}),shown=[];
 e.context.BoxGame.openMirage=()=>shown.push('mirage');
 await e.open();const held=clone(e.missions.state),writes=posts(e).length;
 e.button('剧情任务').click();e.button('下一页剧情').click();e.button('恐龙岛的蜃景').click();
 assert.equal(e.get('.tale-picture').src,'canvas/mirage/lens.svg');
 e.button('查看手册').click();assert.deepEqual(shown,['mirage']);
 assert.equal(posts(e).length,writes);assert.deepEqual(clone(e.missions.state),held);
});

test('队长手记 · 从剧情任务查看，面板不代扣食材',async t=>{
 const e=await fixture(t,{profile:{summerStories:{captain:{step:3,marks:0}}}}),shown=[];
 e.context.BoxGame.openCaptain=()=>shown.push('captain');
 await e.open();const initial=clone(e.missions.state);
 e.button('剧情任务').click();e.button('下一页剧情').click();e.button('小黑妞米诺').click();
 assert.equal(e.get('.tale-picture').src,'UI/spirit-learning/mino-v1.svg');
 e.button('查看手册').click();assert.deepEqual(shown,['captain']);assert.deepEqual(clone(e.missions.state),initial);
});

test('公民手册的找珍珠可查看地点，翻页不会代选食材',async t=>{
 const e=await fixture(t,{profile:{pearlHunt:{phase:'search',id:'12041'}}}),shown=[];
 e.context.BoxGame.openPearlBook=()=>shown.push('guide');
 await e.open();const initial=clone(e.missions.state);
 e.button('剧情任务').click();e.button('下一页剧情').click();e.button('找珍珠').click();
 assert.equal(e.get('.tale-picture').src,'canvas/pearls/shell.svg');
 e.button('查看手册').click();assert.deepEqual(shown,['guide']);assert.deepEqual(clone(e.missions.state),initial);
});

test('公民手册 · 银河七号有对应插图，打开寻宝路线不代领零件',async t=>{
 const e=await fixture(t),shown=[];
 e.context.BoxGame.openGalaxyBook=()=>shown.push('routes');
 await e.open();const initial=clone(e.missions.state);
 e.button('剧情任务').click();e.button('下一页剧情').click();e.button('银河七号').click();
 assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy',e.get('.tale-picture').src)));
 e.button('查看手册').click();assert.deepEqual(shown,['routes']);assert.deepEqual(clone(e.missions.state),initial);
});

test('公民手册 · 魔镜调查从第二页打开，打开时不传送也不代答',async t=>{
 const e=await fixture(t),shown=[];
 e.context.BoxGame.openGlass=()=>shown.push('book');
 await e.open();const initial=clone(e.missions.state);
 e.button('剧情任务').click();e.button('下一页剧情').click();e.button('古怪的米诺').click();
 assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy',e.get('.tale-picture').src)));
 assert.deepEqual(shown,[]);
 e.button('查看手册').click();assert.deepEqual(shown,['book']);assert.deepEqual(clone(e.missions.state),initial);
});

test('公民手册 · 第一章通关后同一书签续到米诺的古怪魔镜，不增加空白页',async t=>{
 const e=await fixture(t,{profile:{summerStories:{strange:{step:5},pocket:{step:3}}}}),shown=[];
 e.context.BoxGame.openGlass=()=>shown.push('book');
 await e.open();const initial=clone(e.missions.state);
 e.button('剧情任务').click();e.button('下一页剧情').click();e.button('米诺的古怪魔镜').click();
 assert.equal(rows(e).length,8);assert.equal(e.button('下一页剧情').disabled,false);
 e.button('查看手册').click();assert.deepEqual(shown,['book']);assert.deepEqual(clone(e.missions.state),initial);
});

test('公民手册 · 迷音喇叭排在魔镜之后，第二页末尾的金喇叭只负责指路',async t=>{
 const e=await fixture(t),calls=[];e.context.BoxGame.openHorn=()=>calls.push('horn');
 await e.open();const before=clone(e.missions.state);
 e.button('剧情任务').click();e.button('下一页剧情').click();e.button('迷音喇叭').click();
 assert.equal(rows(e).length,8);assert.equal(e.button('下一页剧情').disabled,false);
 assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy',e.get('.tale-picture').src)));
 const open=e.button('查看手册');open.click();open.click();assert.deepEqual(calls,['horn']);
 assert.deepEqual(clone(e.missions.state),before);
});

test('剧情任务第三页 · 急速前进⑤打开独立任务卡，翻页不触发报名',async t=>{
 const e=await fixture(t),calls=[];e.context.BoxGame.openSprintFive=()=>calls.push('card');
 await e.open();const before=clone(e.missions.state);
 e.button('剧情任务').click();e.button('下一页剧情').click();e.button('下一页剧情').click();
 e.button('急速前进⑤个人赛').click();
 assert.equal(e.get('.tale-picture').src,'life/showroom/sprint-five.svg');
 const old=e.button('打开任务卡');e.button('上一页剧情').click();old.click();assert.equal(calls.length,0);
 e.button('下一页剧情').click();e.button('急速前进⑤个人赛').click();
 const show=e.button('打开任务卡');show.click();show.click();assert.deepEqual(calls,['card']);
 assert.deepEqual(clone(e.missions.state),before);
});

test('剧情任务第三页 · 巨坑之谜的摘要只开调查手册，回第二页后旧按钮不代选',async t=>{
 const e=await fixture(t),calls=[];e.context.BoxGame.openCrater=()=>calls.push('crater');
 await e.open();const before=clone(e.missions.state);
 e.button('剧情任务').click();e.button('下一页剧情').click();e.button('下一页剧情').click();
 assert.equal(rows(e).length,8);
 assert.equal(e.button('下一页剧情').disabled,false);assert.equal(e.get('.tale-selected'),e.button('巨坑之谜'));
 assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy',e.get('.tale-picture').src)));
 const stale=e.button('查看手册');e.button('上一页剧情').click();stale.click();
 assert.equal(calls.length,0);
 e.button('下一页剧情').click();const open=e.button('查看手册');open.click();open.click();
 assert.deepEqual(calls,['crater']);assert.deepEqual(clone(e.missions.state),before);
});

test('剧情任务书 · 直达寻找福蛋，右上和公民入口共用一页。摘要和旧按钮不领取',async t=>{
 const e=await fixture(t,{profile:{pandaStory:{step:1,correct:2,nextAt:0}}});
 const calls=[];e.context.BoxGame.openPandaEggs=()=>calls.push('book');
 const before=clone(e.missions.state);
 e.missions.close();e.missions.openPandaBook();await settle();e.ack(e.requests.at(-1),before);await settle();
 assert.equal(e.get('.tale-selected'),e.button('寻找福蛋'));
 assert.equal(e.get('.tale-picture').src,'UI/item/12801.svg');
 assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy',e.get('.tale-picture').src)));
 const old=e.button('查看手册');e.button('巨坑之谜').click();old.click();assert.equal(calls.length,0);
 e.button('寻找福蛋').click();const open=e.button('查看手册');open.click();open.click();
 assert.deepEqual(calls,['book']);assert.deepEqual(clone(e.missions.state),before);
});

test('剧情任务第三页 · 迷糊豆从郊游日记续读，不占公民任务',async t=>{
 const e=await fixture(t),calls=[];e.context.BoxGame.openBeanStory=()=>calls.push('bean');
 await e.open();const before=clone(e.missions.state);
 e.button('剧情任务').click();e.button('下一页剧情').click();e.button('下一页剧情').click();e.button('迷糊豆').click();
 assert.equal(e.get('.tale-picture').src,'canvas/bean-story/bean.svg');
 const open=e.button('查看手册');open.click();open.click();
 assert.deepEqual(calls,['bean']);assert.deepEqual(clone(e.missions.state),before);
});

test('剧情任务第三页 · 奶泡的回执与已接公民任务互不影响，旧手册入口不再触发',async t=>{
 const e=await fixture(t),opens=[];e.context.BoxGame.openHomework=()=>opens.push('homework');
 await e.open();const before=clone(e.missions.state);
 e.button('剧情任务').click();e.button('下一页剧情').click();e.button('下一页剧情').click();
 e.button('赶作业的奶泡').click();
 assert.equal(e.get('.tale-picture').src,'map/npc/restored/park-snack.svg');
 const first=e.button('查看手册');e.button('迷糊豆').click();first.click();assert.deepEqual(opens,[]);
 e.button('赶作业的奶泡').click();const current=e.button('查看手册');current.click();current.click();
 assert.deepEqual(opens,['homework']);assert.deepEqual(clone(e.missions.state),before);
});

test('剧情任务第三页 · 奇怪的教师节礼物独立开册，重新选书后旧按钮无效',async t=>{
 const e=await fixture(t),opens=[];e.context.BoxGame.openTeachersDay=()=>opens.push('teachers-day');
 await e.open();const before=clone(e.missions.state);
 e.button('剧情任务').click();e.button('下一页剧情').click();e.button('下一页剧情').click();
 e.button('奇怪的教师节礼物').click();
 assert.equal(e.get('.tale-picture').src,'canvas/teachers-day/squirrel.svg');
 assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy',e.get('.tale-picture').src)));
 const first=e.button('查看手册');e.button('赶作业的奶泡').click();first.click();assert.deepEqual(opens,[]);
 e.button('奇怪的教师节礼物').click();const current=e.button('查看手册');current.click();current.click();
 assert.deepEqual(opens,['teachers-day']);assert.deepEqual(clone(e.missions.state),before);
});

test('剧情任务第三页 · 帮助中心独立开册，重新选书后旧按钮无效',async t=>{
 const e=await fixture(t),opens=[];e.context.BoxGame.openHelpDesk=()=>opens.push('help-desk');
 await e.open();const before=clone(e.missions.state);
 e.button('剧情任务').click();e.button('下一页剧情').click();e.button('下一页剧情').click();
 e.button('帮助中心').click();
 assert.equal(e.get('.tale-picture').src,'canvas/help-desk/letter.svg');
 assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy',e.get('.tale-picture').src)));
 const first=e.button('查看手册');e.button('赶作业的奶泡').click();first.click();assert.deepEqual(opens,[]);
 e.button('帮助中心').click();const current=e.button('查看手册');current.click();current.click();
 assert.deepEqual(opens,['help-desk']);assert.deepEqual(clone(e.missions.state),before);
});
