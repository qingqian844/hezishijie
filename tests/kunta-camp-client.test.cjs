const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {setup,clone,settle}=require('./helpers/tower-client-fixture.cjs');

async function camp(t,{novice=false,offset=0,corrupt}={}){
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),{store}=x,p=x.player('青梅','midao'),{account}=p;
 x.tick(Date.parse('2012-08-10T05:00:00Z')+offset-x.now());
 const read=()=>store.getKunta(account);
 const send=body=>store.kuntaAction(account,clone(body),p.context);
 if(!novice){
  store.yinweiMissionAction(account,{action:'guard',missionId:1});
  send({action:'enroll',requestId:randomUUID(),expectedRevision:0});
 }
 p.visit('9');
 const e=setup({account,scene:'9',script:'canvas/yinwei/camp.js',secureRandomOnly:true,reducedMotion:true});
 const value=read();corrupt?.(value);await e.boot(value);
 const latest=()=>e.requests.at(-1);
 const click=label=>{
  const btn=e.button(label);assert.ok(btn&&!btn.disabled,label+' / '+e.app.textContent);btn.click();
 };
 const respond=async packet=>{e.ack(latest(),packet);await settle();};
 const commit=()=>{
  const q=latest();
  assert.equal(q.url,'/api/kunta/action');assert.equal(q.options.adoptProfile,false);
  assert.match(q.options.body.requestId,/^[a-f0-9]{32}$/);return send(q.options.body);
 };
 const tick=(ms=500)=>{x.tick(ms);e.tick(ms);};
 const start=async()=>{
  click('挑战 · 力量');click('确认挑战');await respond(commit());
 };
 const hit=async label=>{click(label);await respond(commit());tick();};
 return {x,e,click,latest,commit,respond,start,hit,tick,read};
}

test('训练营 · 取消或旧按钮不发单，重击格挡，原单核对后才显示新面具，佩戴需本人确认',async t=>{
 const {e,click,read,latest,commit,respond,hit,start}=await camp(t);
 assert.equal(e.all('.camp-card').length,3);
 click('挑战 · 力量');const stale=e.button('确认挑战');click('再想想');stale.click();
 assert.equal(e.requests.length,1);
 await start();
 for(let i=0;i<2;i++){
  await hit('攻击');await hit('攻击');assert.match(e.get('.camp-round').textContent,/重击 36/);await hit('格挡');
 }
 const btn=e.button('攻击');btn.click();const q=latest(),packet=commit();btn.click();assert.equal(latest(),q);
 const mask=packet.campReceipt.mask;
 packet.campReceipt.mask={...mask,instanceId:'wrong-mask'};
 await respond(packet);assert.ok(e.button('核对原操作'));assert.equal(e.button('戴上面具'),undefined);
 click('核对原操作');assert.deepEqual(clone(latest().options.body),clone(q.options.body));
 const replay=commit();assert.equal(replay.replayed,true);await respond(replay);
 assert.match(e.app.textContent,/获得力量面具/);
 assert.equal(read().kunta.bag.filter(i=>i.type==='mask').length,1);
 assert.equal(read().kunta.loadout.mask,null);
 click('戴上面具');assert.equal(latest().options.body.instanceId,mask.instanceId);await respond(commit());
 assert.match(e.app.textContent,/已佩戴/);assert.equal(e.button('戴上面具'),undefined);
 click('回训练营');assert.equal(e.button('挑战 · 敏捷'),undefined);assert.equal(e.all('.camp-card').length,3);
 assert.equal(e.saveAccess,0);
});
test('训练营 · 练习过开场时刻重新读取，等待收据时断线重发同一笔，离场撤销晚到响应',async t=>{
 const {e,read,respond,click,latest,commit,tick}=await camp(t,{offset:-900});
 click('练习 · 体力');const stale=e.button('开始练习');tick(960);
 assert.equal(latest().url,'/api/kunta');await respond(read());stale.click();
 assert.equal(e.requests.length,2);click('挑战 · 敏捷');click('确认挑战');
 const old=latest(),id=commit().camp.battle.id;
 old.reject(Error('连接中断'));await settle();click('核对原操作');
 assert.deepEqual(clone(latest().options.body),clone(old.options.body));await respond(commit());
 assert.equal(read().camp.battle.id,id);click('收招');click('继续战斗');
 click('凝神');const packet=commit();e.update({server:2});await respond(packet);
 assert.equal(e.app.textContent,'');assert.equal(e.timerCount,0);
});
test('训练营 · 未登记只引导去密道，拿到其他玩家、错误日程或串换的面具不展示挑战',async t=>{
 const {e,click}=await camp(t,{novice:true});click('前往密道');
 assert.equal(e.messages.at(-1).data.scene,'midao');assert.equal(e.requests.length,1);
 for(const corrupt of [r=>r.kunta.account='17777777',r=>r.camp.start--,r=>r.camp.earned={itemId:'mask:tower-fox'},
    r=>r.camp.options[2].mask.itemId='mask:zhangfei',r=>r.camp.options[0].key='unknown']){
  const {e,click,read,respond}=await camp(t,{corrupt});
  assert.equal(e.all('.camp-card').length,0);click('重新读取');await respond(read());assert.equal(e.all('.camp-card').length,3);
 }
});
test('训练营 · 收招先确认，资料刷新后不能借原按钮获得面具，跨站场景停用操作',async t=>{
 const {e,click,latest,start,commit,respond,read}=await camp(t);
 await start();click('收招');const old=e.button('确认收招');
 click('继续战斗');old.click();assert.equal(e.requests.length,2);
 click('收招');click('确认收招');assert.equal(latest().options.body.confirmed,true);await respond(commit());
 assert.match(e.app.textContent,/已收招/);assert.equal(read().camp.earned,null);
 click('回训练营');click('挑战 · 力量');const btn=e.button('确认挑战');
 e.update({scene:'midao'});btn.click();
 assert.equal(e.requests.length,3);assert.equal(e.app.textContent,'');
});
