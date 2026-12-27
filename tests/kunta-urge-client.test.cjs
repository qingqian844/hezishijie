const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {setup,settle,clone}=require('./helpers/tower-client-fixture.cjs');
const room='meditationRoom',hour=3600000;

async function game(t){
 const {createStore}=await import('../server/store.mjs');
 let clock=Date.parse('2026-12-31T14:00:30+08:00'),serial=7580600;
 const online=new Map(),storage=new Map();
 const world=createStore({filename:':memory:',now:()=>clock,accountNumber:()=>String(++serial),
  getLiveActor(account,opts={}){
   const live=online.get(account);
   return live&&(!opts.sessionId||live.sessionId===opts.sessionId)?live:null;
  }});
 t.after(()=>world.close());
 function player(name){
  const {account}=world.createUser({name,passwordHash:'scrypt$test-only'});
  const ctx=world.createSession(account);
  const kunta=()=>world.getKunta(account).kunta;
  function enter(scene=room,server=1){
   world.savePosition(account,{scene,server});
   online.set(account,{sessionId:ctx.sessionId,scene,server,owner:account,
    dojoVisit:{id:randomUUID(),until:ctx.expiresAt}});
  }
  const act=b=>world.kuntaAction(account,b,ctx);
  const doAction=(action,extra={})=>act({action,expectedRevision:kunta()?.revision??0,requestId:randomUUID(),...extra});
  enter('midao');world.yinweiMissionAction(account,{action:'guard',missionId:1});doAction('enroll');enter();
  const start=()=>doAction('startTraining',{courseId:1});
  const claim=()=>doAction('claimTraining',{trainingId:kunta().dojo.active.id});
  return {account,name,ctx,kunta,enter,act,start,claim};
 }
 const a=player('青松'),b=player('竹影'),c=player('风铃');
 for(let i=0;i<9;i++){
  a.start();c.start();clock+=hour;a.claim();c.claim();
 }
 assert.ok(a.kunta().level>b.kunta().level);
 b.start();clock+=1200000;
 const read=(user,opts)=>world.getSparring(user.account,opts,user.ctx);
 function open(user=a){
  const server=online.get(user.account).server;
  const e=setup({script:'canvas/yinwei/sparring.js',appId:'sparring',account:user.account,server,
    profilePatch:{name:user.name},scene:room,search:'',motion:true});
  e.host.BoxOnline={ready:true,room:{scene:room,server,owner:user.account},sceneEpoch:'one'};
  e.context.crypto={randomUUID};e.context.AbortController=AbortController;
  e.context.sessionStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
  const last=()=>e.requests.at(-1);
  function answer(){
   const {url,options}=last();
   assert.equal(options.adoptProfile,false);
   if(options.body){
    assert.equal(url,'/api/kunta/action');assert.equal(options.method,'POST');
    return user.act(clone(options.body));
   }
   const path=new URL(url,'http://local.invalid'),q=Object.fromEntries(path.searchParams);
   assert.equal(path.pathname,'/api/kunta/sparring');q.page=+q.page;
   return read(user,q);
  }
  async function ack(data=answer()){e.ack(last(),data);await settle();return data;}
  function pick(label){const b=e.button(label);assert.ok(b&&!b.disabled,'missing '+label+' '+e.app.textContent);b.click();return b;}
  const visit=async()=>{await ack();pick('拜访 竹影 Lv1 的道场');return ack();};
  return {e,last,pick,answer,ack,visit};
 }
 return {a,b,c,open,storage,online,advance:ms=>clock+=ms,now:()=>clock};
}

test('督促 · 双方真实等级与课程，取消不写，双击一次，40 分钟再经两位督促余 36 分 6 秒',async t=>{
 const x=await game(t),a=x.open(),c=x.open(x.c);
 const before=x.a.kunta(),job=x.b.kunta().dojo.active;
 await a.visit();await c.visit();
 assert.match(a.e.app.textContent,/剩余 00:40:00.*01\/01 00:00:30/);
 assert.ok(a.e.button('挑战'));assert.ok(a.e.button('好友'));
 a.pick('督促训练');assert.match(a.e.app.textContent,/减少 2 分 0 秒/);
 a.pick('取消');assert.equal(a.last().options.body,undefined);await a.ack();
 assert.deepEqual(x.b.kunta().dojo.active,job);
 a.pick('督促训练');c.pick('督促训练');
 const confirm=a.pick('确认督促');confirm.click();
 assert.equal(a.e.requests.filter(r=>r.options.body).length,1);
 assert.deepEqual(Object.keys(a.last().options.body).sort(),
  ['action','confirmed','owner','requestId','server','target','ticket','trainingId']);
 const r=await a.ack();assert.equal(r.urge.savedMs,120000);
 assert.match(a.e.app.textContent,/督促成功.*2027\/01\/01 00:00:30.*2026\/12\/31 23:58:30/);
 c.pick('确认督促');const r2=await c.ack();assert.equal(r2.urge.savedMs,114000);
 assert.match(c.e.app.textContent,/提前 1 分 54 秒/);
 const updated=x.b.kunta().dojo.active;
 assert.equal(updated.savedMs,234000);assert.equal(updated.urges,2);assert.equal(updated.scheduledEndsAt,job.endsAt);
 assert.equal(updated.endsAt-x.now(),2166000);
 assert.deepEqual(x.a.kunta(),before);
 a.pick('知道了');await a.ack();assert.match(a.e.app.textContent,/已经督促/);assert.ok(!a.e.button('督促训练'));
 a.pick('上次回执');assert.deepEqual(clone(a.last().options.body),{action:'urgeTraining',mode:'check',requestId:r.urge.requestId});
 await a.ack();assert.match(a.e.app.textContent,/已核对原督促单.*提前 2 分 0 秒/);
});

test('督促 · 第一场丢回执，房主已领奖并另开一场，重登跨站查到旧单不能抵新训练',async t=>{
 const x=await game(t),a=x.open();await a.visit();a.pick('督促训练');a.pick('确认督促');
 const r=a.answer().urge;
 assert.equal(x.storage.size,1);assert.ok(![...x.storage.values()][0].includes(r.ticket));
 a.e.context.BoxSparring.close();assert.ok(a.last().options.signal.aborted);
 await a.ack({urge:r,replayed:false,serverTime:x.now()});assert.equal(a.e.app.textContent,'');
 x.advance(r.endsAt-x.now());x.b.claim();x.b.start();
 const second=x.b.kunta().dojo.active;
 assert.notEqual(second.id,r.trainingId);
 x.a.enter(room,2);x.b.enter(room,2);
 const y=x.open();await y.visit();assert.ok(!y.e.button('督促训练'));
 y.pick('核对原单');assert.deepEqual(clone(y.last().options.body),{action:'urgeTraining',mode:'check',requestId:r.requestId});
 await y.ack();assert.match(y.e.app.textContent,/已核对原督促单.*第 1 站/);
 y.pick('知道了');await y.ack();assert.ok(y.e.button('督促训练'));
 assert.deepEqual(x.b.kunta().dojo.active,second);
 y.pick('督促训练');y.pick('确认督促');assert.equal(y.last().options.body.trainingId,second.id);
 await y.ack();assert.equal(x.b.kunta().dojo.active.urges,1);
});

test('督促 · 掉线未执行只查原号，核空后重新确认，换房换站后旧票不再提交',async t=>{
 const x=await game(t),a=x.open();await a.visit();a.pick('督促训练');a.pick('确认督促');
 const first=clone(a.last().options.body);a.last().reject(Error('offline'));await settle();
 a.pick('核对原单');assert.deepEqual(clone(a.last().options.body),{action:'urgeTraining',mode:'check',requestId:first.requestId});
 await a.ack();assert.match(a.e.app.textContent,/尚未查到.*没有补交/);assert.equal(x.storage.size,0);
 a.pick('回去刷新');await a.ack();a.pick('督促训练');
 a.e.host.BoxOnline.sceneEpoch='two';a.pick('确认督促');
 assert.match(a.e.app.textContent,/连接或余时已变化/);assert.equal(a.e.requests.filter(r=>r.options.body).length,2);
 a.pick('回去刷新');await a.ack();a.pick('督促训练');x.b.enter(room,2);a.pick('确认督促');
 assert.notEqual(a.last().options.body.requestId,first.requestId);
 try{a.answer();assert.fail('expected AWAY');}catch(e){assert.equal(e.code,'KUNTA_URGE_AWAY');a.last().reject(e);}
 await settle();assert.match(a.e.app.textContent,/双方需同站/);assert.equal(x.b.kunta().dojo.active.urges,undefined);
});

test('督促 · 错人、错站、错场、错票及时间差不符时核原号，错回执不更新画面',async t=>{
 const x=await game(t),a=x.open();await a.visit();a.pick('督促训练');a.pick('确认督促');
 const first=a.answer(),original=first.urge;
 await a.ack({...first,urge:{...original,ticket:original.ticket==='a'.repeat(32)?'b'.repeat(32):'a'.repeat(32)}});
 assert.match(a.e.app.textContent,/未取得相符/);
 for(const patch of [{owner:x.c.account},{target:x.c.account},{server:2},{trainingId:'next-round'},
  {savedMs:original.savedMs+1},{endsAt:original.endsAt-1},{confirmed:false},{at:original.beforeEndsAt},
  {ticket:'bad'},{ticket:original.ticket==='0'.repeat(32)?'1'.repeat(32):'0'.repeat(32)},{requestId:randomUUID()}]){
  a.pick('核对原单');
  assert.deepEqual(clone(a.last().options.body),{action:'urgeTraining',mode:'check',requestId:original.requestId});
  await a.ack({...a.answer(),urge:{...original,...patch}});
  assert.match(a.e.app.textContent,/未取得相符/);assert.doesNotMatch(a.e.app.textContent,/督促成功|已核对原督促单/);
 }
 a.pick('核对原单');await a.ack();assert.match(a.e.app.textContent,/已核对原督促单/);
 assert.equal(x.b.kunta().dojo.active.urges,1);assert.equal(a.e.saveAccess,0);
});

test('督促 · 资格原因、旧接口与异常资料不暴露他人训练号，切磋入口保留',async t=>{
 const x=await game(t),a=x.open();await a.visit();
 for(const [state,text] of [['master',/师父不能督促/],['level',/等级更高/],['away',/同站在线/],
  ['idle',/旧版打坐/],['used',/每人每场一次/],['ended',/已结束/],['unknown',/暂时无法确认/],['ready',/暂时无法确认/]]){
  a.pick('刷新资格');
  const d=a.answer();Object.assign(d.visit.venue.urge,{state,ticket:'invalid',trainingId:'private-id'});
  await a.ack(d);assert.match(a.e.app.textContent,text);
  assert.doesNotMatch(a.e.app.textContent,/private-id|剩余|收功|01\/01/);
  assert.ok(!a.e.button('督促训练'));assert.ok(a.e.button('挑战'));assert.equal(a.e.timerCount,0);
 }
 a.pick('刷新资格');const d=a.answer();delete d.visit.venue.urge;await a.ack(d);
 assert.equal(a.e.get('.urge-panel'),null);assert.ok(a.e.button('挑战'));assert.ok(a.e.button('收徒弟'));
 assert.equal(a.e.requests.filter(r=>r.options.body).length,0);
});

test('督促 · 切换画面、倒计时到点、离场换人不可复用旧确认，计时器随窗口销毁',async t=>{
 const x=await game(t),a=x.open();await a.visit();a.pick('督促训练');
 const old=a.e.button('确认督促');a.e.context.emit('keydown',{key:'Escape'});await a.ack();old.click();
 assert.ok(!a.last().options.body);assert.equal(a.e.timerCount,1);
 a.pick('好友');assert.equal(a.e.timerCount,0);await a.ack();
 a.pick('收起道场名单');a.pick('督促训练');const pending=a.e.button('确认督促');
 a.e.advance(2400000);assert.ok(pending.disabled);assert.equal(a.e.timerCount,0);
 assert.match(a.e.app.textContent,/余时不足/);pending.click();assert.ok(!a.last().options.body);
 a.pick('取消');await a.ack();a.pick('督促训练');a.pick('确认督促');
 const r=a.answer();a.e.update({account:x.c.account});await a.ack(r);
 assert.equal(a.e.app.children.length,0);assert.equal(a.e.timerCount,0);
});

test('督促 · 未交单离场后从道场名单核对，换角色不会看到原单',async t=>{
 const x=await game(t),a=x.open();await a.visit();a.pick('督促训练');a.pick('确认督促');
 a.e.context.BoxSparring.close();
 const c=x.open(x.c);await c.ack();assert.ok(!c.e.button('核对上次督促'));
 const y=x.open();await y.ack();y.pick('刷新');await y.ack();
 y.pick('核对上次督促');assert.equal(y.last().options.body.mode,'check');
 await y.ack();assert.match(y.e.app.textContent,/尚未查到/);
 y.pick('回去刷新');await y.ack();assert.ok(!y.e.button('核对上次督促'));
 assert.equal(x.b.kunta().dojo.active.urges,undefined);
});
