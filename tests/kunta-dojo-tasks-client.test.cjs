'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {setup,clone,settle}=require('./helpers/tower-client-fixture.cjs');
const scene='meditationRoom';
async function fixture(t,{enroll=true,...options}={}){
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const {player,store,tick}=sceneActivity(t),p=player('火苗','midao'),a=p.account;
 const act=body=>store.kuntaAction(a,{requestId:randomUUID(),...body},p.context);
 if(enroll){
  store.yinweiMissionAction(a,{action:'guard',missionId:1});
  act({action:'enroll',expectedRevision:0});
 }
 p.visit(scene);
 const e=setup({script:'canvas/yinwei/tasks.js',account:a,scene,secureRandomOnly:true,profilePatch:p.profile(),...options});
 const req=()=>e.requests.at(-1),read=()=>store.getDojoTasks(a,p.context);
 const ack=async(data=read())=>{e.ack(req(),data);await settle();};
 const send=()=>act(clone(req().options.body));
 const click=s=>{const b=e.button(s);assert.ok(b&&!b.disabled,s);b.click();};
 const win=()=>{
  let b=act({action:'startPractice',expectedRevision:read().revision}).kunta.practice;
  while(b.status==='active'){
   tick(550);b=act({action:'turn',turn:b.turn,battleId:b.id,move:'attack'}).kunta.practice;
  }
  assert.equal(b.status,'won');
 };
 await settle();assert.equal(req().url,'/api/kunta/tasks');assert.equal(req().options.adoptProfile,false);
 return {e,a,req,read,ack,click,send,win};
}
test('隐卫任务 · 预览和取消无写入，丢回执后核对关卡和密令再显示奖励',async t=>{
 const {e,a,req,ack,read,click,send,win}=await fixture(t);
 await ack();
 const tabs=e.all('.tab');assert.equal(tabs.length,3);tabs[2].click();
 assert.ok(!e.button('接取任务'));click('查看上一关');click('查看上一关');
 click('接取任务');click('再想想');assert.equal(e.requests.length,1);
 click('接取任务');const submit=e.button('确认接取');submit.click();submit.click();assert.equal(e.requests.length,2);
 const started=clone(req().options.body);
 assert.deepEqual(started,{action:'startDojoTask',stage:1,owner:a,scene,server:1,requestId:started.requestId,expectedRevision:1,confirmed:true});
 assert.equal(req().url,'/api/kunta/action');assert.match(started.requestId,/^[a-f0-9]{32}$/);
 send();req().reject(Error('lost'));await settle();assert.match(e.app.textContent,/接取任务还没确认/);
 click('核对原收据');assert.deepEqual(clone(req().options.body),started);await ack(send());
 click('去修炼');assert.deepEqual(e.messages.at(-1).data,{type:'box-world:journey-go',rule:'kuntaLessons',destination:'basics',
  target:{account:a,scene,server:1}});
 win();e.emit('box:kunta-updated',{account:a,revision:read().revision});await ack();
 click('领取奖励');click('再想想');click('领取奖励');click('确认领取');
 const claim=clone(req().options.body);assert.equal(claim.action,'claimDojoTask');
 const packet=send();
 for(const edit of [v=>v.tasks.account='other',v=>v.tasks.server=2,v=>v.taskReceipt.stage=2,
  v=>v.taskReceipt.requestId=randomUUID(),v=>v.taskReceipt.added++,v=>v.taskReceipt.after++,
  v=>v.tasks.steps[0].claimed=null,v=>v.tasks.orders++,v=>v.tasks.steps[1].status='ready']){
  const bad=clone(packet);edit(bad);await ack(bad);
  assert.ok(!e.button('看下一关'));assert.match(e.app.textContent,/领取密令还没确认/);
  click('核对原收据');assert.deepEqual(clone(req().options.body),claim);
 }
 await ack(send());assert.match(e.app.textContent,/已领密令 × 1/);click('看下一关');
 click('接取任务');click('确认接取');await ack(send());click('去使命之塔');
 assert.equal(e.messages.at(-1).data.destination,'tower');
 click('返回道场');assert.equal(e.messages.at(-1).data.type,'box-world-close-game');assert.equal(e.saveAccess,0);
});
test('隐卫任务 · 登记指路、断开后刷新、旧页及缺少随机编号的按钮',async t=>{
 const f=await fixture(t,{enroll:false});await f.ack();
 assert.ok(!f.e.button('接取任务'));f.click('找铁甲守卫');assert.equal(f.e.messages[0].data.destination,'guard');
 const {e,ack,click,req}=await fixture(t,{nonceUnavailable:true});
 req().reject(Error('offline'));await settle();click('刷新进度');await ack();
 const old=e.button('接取任务');click('接取任务');click('确认接取');assert.match(e.app.textContent,/无法生成收据/);
 old.click();assert.equal(e.requests.length,2);
});
test('隐卫任务 · 切站、切角色、换场、关闭和退出后拒绝迟来的回包',async t=>{
 for(const leave of [e=>e.update({server:20}),e=>e.update({account:'99887'}),e=>e.update({scene:'midao'}),
  e=>e.context.BoxDojoTasks.close(),e=>e.emit('box:logout')]){
  const {e,ack,send,click}=await fixture(t);
  await ack();click('接取任务');click('确认接取');const result=send();
  leave(e);await ack(result);assert.ok(!e.button('去修炼'));assert.equal(e.messages.length,0);
 }
});
