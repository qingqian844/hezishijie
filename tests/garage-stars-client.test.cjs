const test=require('node:test'),assert=require('node:assert/strict');
const {createGarageHarness,settle}=require('./helpers/garage-client-harness.cjs');

async function fixture(t,prepare=true){
 const {drivers}=await import('./helpers/garage-event.mjs');
 const {GARAGE_TASKS:T}=await import('../server/garage-catalog.mjs');
 const x=drivers(t,Date.UTC(2026,11,26,11)),{store,a,b}=x;
 let modify=null,owner=a.account;
 const read=()=>store.getGarage(a.account).garage;
 const collect=n=>{for(let i=0;i<n;i++){x.tick(60000);a.act({action:'collectEnergy'});}};
 const claim=i=>a.act({action:'claimTask',taskId:T[i].id});
 function start(){
  a.act({action:'installToolbox'});collect(1);claim(0);
  a.act({action:'unlockTire'});a.act({action:'collectTire'});claim(1);collect(5);
 }
 if(prepare){start();claim(2);collect(10);}
 const e=createGarageHarness({profile:a.profile(),now:x.now,advance:x.tick,request:(url,options,account)=>{
  assert.equal(a.account,account);
  const result=options.body?a.act(options.body):store.getGarage(account,owner);
  return modify?modify(result,options.body):result;
 }});
 e.context.BoxScenes={current:'garage'};e.context.BoxSocial={ownerForScene:()=>owner};
 await e.api.refresh();
 const press=async(...items)=>{for(const name of items){
  const el=name.startsWith('.')?e.get(name):e.button(name);
  assert.ok(el,name);assert.ok(!el.disabled,name);el.click();await settle();
 }};
 const posts=()=>e.requests.filter(row=>row.options.body?.action==='claimStarTask');
 return {x,e,press,read,start,collect,posts,modify:fn=>modify=fn,
  visit:()=>{owner=b.account;x.go(a,1,b);e.api.setOwner(owner);e.adopt(a.profile());}};
}

test('小车星级面板 · 分开打开入门和星级，锁定时能看奖励，点选或返回不写进度',async t=>{
 const {e,x,press,start,read}=await fixture(t,false);
 const prior=read();
 await press('.garage-floor-stars');assert.equal(e.get('.garage-growth-task-name').textContent,'颗粒归仓[1星]');
 assert.equal(e.get('.garage-growth-task-progress').textContent,'未开启');
 await press('2星');assert.ok(e.get('.garage-task-local').textContent.includes('本机'));
 await press('先完成入门任务');assert.equal(e.get('.garage-growth-task-name').textContent,'初来乍到');
 await press('关闭','.garage-floor-task');assert.equal(e.get('.garage-growth-task-name').textContent,'初来乍到');
 await press('关闭');assert.deepEqual(read(),prior);assert.ok(!e.requests.some(r=>r.options.body));
 start();e.adopt(x.a.profile());await e.api.refresh();
 await press('.garage-floor-stars','2星','先完成一星','完成任务');
 assert.equal(read().tasks.claimed.length,3);assert.ok(e.get('.garage-task-paid'));
 await press('查看二星');assert.equal(e.get('.garage-growth-task-progress').textContent,'0/10');
 assert.ok(e.button('领取二星奖励').disabled);
 await press('前往设备','小车任务','入门任务');assert.match(e.get('.garage-task-slip').textContent,/初来乍到/);
 assert.deepEqual(e.errors,[]);
});

test('小车星级面板 · 取消、在途双击、返回和重开都只认服务端给出的二星收据',async t=>{
 const {e,read,posts,press}=await fixture(t);
 const before=read();await press('.garage-floor-stars','领取二星奖励','再想想');
 assert.equal(posts().length,0);assert.equal(e.api.state.energy,before.energy);
 await press('领取二星奖励');e.defer(true);
 const twice=e.button('确认领取');twice.click();twice.click();
 assert.equal(posts().length,1);assert.equal(e.get('.garage-task-paid'),null);
 const rows=posts();assert.equal(rows[0].options.body.firstReceipt,before.tasks.claimed[2].receiptId);
 rows[0].resolve();await settle();e.defer(false);
 assert.match(e.get('.garage-task-paid').textContent,/二星奖励已到账/);
 assert.equal(e.api.state.energy,before.energy+400);assert.equal(e.api.state.xp,before.xp+40);
 assert.equal(e.api.state.wrenches,before.wrenches+6);
 await press('关闭','.garage-floor-stars','1星','2星','刷新进度');
 assert.match(e.get('.garage-task-paid').textContent,/二星/);
 assert.ok(!e.button('领取二星奖励'));assert.equal(posts().length,1);assert.deepEqual(e.errors,[]);
});

test('小车星级面板 · 收据有误或回信丢失时不提前报喜，刷新后从本人的旧单恢复',async t=>{
 for(const broken of ['lost','order','amount','progress','balance']){
  const {e,read,posts,press,modify}=await fixture(t);
  await press('.garage-floor-stars','领取二星奖励');const before=read();
  modify((r,body)=>{
   if(!body)return r;
   if(broken==='lost')throw Error('收不到回信');
   if(broken==='order')r.taskReceipt.firstReceipt='other';
   if(broken==='amount')r.taskReceipt.reward.energy=900;
   if(broken==='progress')r.garage.tasks.stars[1].progress=1;
   if(broken==='balance')r.garage.wrenches++;
   return r;
  });
  await press('确认领取');assert.equal(e.errors.length,1,broken);
  assert.match(e.get('.garage-growth-status').textContent,/刷新进度/);
  assert.equal(e.get('.garage-task-paid'),null);assert.equal(e.get('.garage-growth-task-receipt'),null);
  assert.equal(e.api.state.energy,before.energy);assert.equal(read().energy,before.energy+400);
  modify(null);e.defer('all');const n=e.requests.length;
  await press('刷新进度');
  assert.ok(e.button('刷新进度').disabled);assert.equal(e.button('领取二星奖励'),undefined);
  e.button('刷新进度').click();assert.equal(e.requests.length,n+1);
  e.defer(false);await e.requests.at(-1).resolve();await settle();
  assert.equal(e.api.state.energy,read().energy);assert.ok(e.get('.garage-task-paid'));
  assert.equal(posts().length,1);e.api.close();
 }
});

test('小车星级面板 · 过期按钮、拜访和迟到的收据不能改写好友窗口',async t=>{
 const {e,visit,read,press,posts}=await fixture(t);
 await press('.garage-floor-stars','领取二星奖励');const old=e.button('确认领取');
 await press('关闭');old.click();assert.equal(posts().length,0);
 await press('.garage-floor-stars','领取二星奖励');e.defer(true);
 e.button('确认领取').click();const job=posts()[0],pending=job.resolve();visit();await pending;await settle();
 e.defer(false);await e.api.refresh();assert.equal(e.api.state.readOnly,true);
 assert.equal(e.api.state.tasks,undefined);assert.equal(e.get('.garage-floor-stars'),null);
 assert.equal(e.api.openTasks(),false);assert.equal(e.get('.garage-growth-task-receipt'),null);
 assert.equal(read().tasks.claimed.length,4);assert.equal(posts().length,1);
});

test('小车星级面板 · 一星领奖后回信丢失，刷新恢复收据并从零开始二星',async t=>{
 const {e,x,start,read,press,modify}=await fixture(t,false);
 start();e.adopt(x.a.profile());await e.api.refresh();
 await press('.garage-floor-stars');
 const before=read();
 modify((r,body)=>{if(body)throw Error('回信丢失');return r;});
 await press('完成任务');
 assert.equal(e.api.state.energy,before.energy);assert.equal(read().energy,before.energy+200);
 assert.equal(e.get('.garage-task-paid'),null);
 assert.match(e.get('.garage-growth-status').textContent,/刷新进度/);
 assert.equal(e.button('完成任务').disabled,true);
 modify(null);await press('刷新进度');
 assert.equal(e.api.state.energy,read().energy);
 assert.equal(e.get('.garage-growth-task-progress').textContent,'0/10');
 await press('1星');assert.match(e.get('.garage-task-paid').textContent,/一星奖励已到账/);
 assert.equal(e.requests.filter(q=>q.options.body?.action==='claimTask').length,1);
 assert.equal(read().tasks.claimed.length,3);
});

test('小车星级面板 · 车库资源不足以容纳奖励时保留原提示，刷新不补发',async t=>{
 const {e,press,read}=await fixture(t);
 const before=read();
 await press('.garage-floor-stars','领取二星奖励');e.defer(true);
 e.button('确认领取').click();
 e.requests.at(-1).reject(Object.assign(Error('车库资源已达到上限'),{status:409}));await settle();
 assert.equal(e.get('.garage-growth-status').textContent,'车库资源已达到上限');
 e.defer(false);await press('刷新进度');
 assert.equal(e.button('领取二星奖励').disabled,false);assert.deepEqual(read(),before);
});
