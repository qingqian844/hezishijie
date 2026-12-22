const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {setup,clone,settle}=require('./helpers/tower-client-fixture.cjs');
async function fixture(t,options={}){
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const huntField=await import('../public/legacy/canvas/yinwei/hunt-field.mjs');
 const x=sceneActivity(t),{store}=x,p=x.player('林中射手','midao'),account=p.account;
 const play=body=>store.kuntaAction(account,clone(body),p.context);
 if(!options.novice){
  store.yinweiMissionAction(account,{action:'guard',missionId:1});play({action:'enroll',expectedRevision:0,requestId:randomUUID()});
 }
 if(options.envoy){
  p.visit('4');
  const {day,slot,ticket}=store.getDreamTrial(account,p.context).trial;
  const {trial}=store.dreamTrialAction(account,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},p.context);
  x.tick(trial.expiresAt-x.now()-1000);
 }
 p.visit('9');
 const read=()=>store.getKunta(account);
 const e=setup({account,scene:'9',huntField,script:'canvas/yinwei/hunt.js',secureRandomOnly:true,reducedMotion:true,...options});
 await e.boot(read());
 const click=label=>{const b=e.button(label);assert.ok(b&&!b.disabled,'可点击：'+label+' / '+e.app.textContent);b.click();};
 const latest=()=>e.requests.at(-1),body=()=>latest().options.body;
 const ack=async()=>{const q=latest();assert.equal(q.url,'/api/kunta/action');assert.equal(q.options.method,'POST');
  assert.equal(q.options.adoptProfile,false);assert.match(body().requestId,/^[a-f0-9]{32}$/);
  e.ack(q,play(body()));await settle();};
 const tick=(ms=510)=>{x.tick(ms);e.tick(ms);};
 const begin=async()=>{click('马上擒贼');click('开始挑战');await ack();};
 const key=key=>e.context.emit('keydown',{key,preventDefault(){}});
 const hunt=()=>read().kunta.hunt;
 const dodge=()=>{
  const b=hunt();
  const i=[b.lane-1,b.lane+1].find(i=>i>=0&&i<5&&!huntField.threat(b).includes(i));
  click('第 '+(i+1)+' 路 · 安全');return i;
 };
 return {x,p,store,e,huntField,click,latest,body,read,play,ack,tick,begin,key,hunt,dodge};
}
test('招募帖和玩法不扣精力，按键移动再射箭，结算回执不代替实际授奖',async t=>{
 const {e,click,read,ack,key,huntField,hunt,tick,body,dodge}=await fixture(t);
 const energy=read().kunta.dojo.energy;
 assert.match(e.app.textContent,/招募勇士/);
 assert.match(e.app.textContent,/张绣面具.*徐庶面具/);
 click('马上擒贼');assert.match(e.app.textContent,/开战消耗 5/);assert.equal(e.requests.length,1);
 click('开始挑战');assert.equal(body().expectedRevision,read().kunta.revision);await ack();
 assert.equal(energy-read().kunta.dojo.energy,5);
 assert.equal(e.all('.lane').length,5);assert.equal(e.all('.hot').length,2);
 key('ArrowLeft');key('ArrowLeft');assert.equal(e.get('.selected').getAttribute('aria-label'),'第 2 路 · 安全');
 key(' ');assert.equal(body().lane,1);assert.equal(body().x,huntField.aim(hunt()).x);
 await ack();assert.equal(hunt().hp,5);
 for(let i=1;i<6;i++){
  const n=e.requests.length;
  key(' ');assert.equal(e.requests.length,n);tick();
  const lane=dodge(),q=huntField.aim(hunt());
  click('瞄准华雄射箭');key(' ');
  assert.deepEqual([body().x,body().y,body().lane,body().turn],[q.x,q.y,lane,i]);assert.equal(e.requests.length,n+1);
  await ack();
 }
 assert.match(e.app.textContent,/击败华雄！.*命中 6 次/);assert.equal(hunt().status,'won');
 if(hunt().receipt.mask)assert.ok(e.app.textContent.includes(hunt().receipt.mask.name));
 else assert.match(e.app.textContent,/没有掉落/);
 click('再来一局');click('返回招募帖');click('返回山洞');
 assert.equal(e.messages.at(-1).data.type,'box-world-close-game');assert.equal(e.saveAccess,0);
});
test('落空扣心、连续操作只提交一次，网络丢包沿用编号，退出需确认',async t=>{
 const {e,begin,hunt,body,play,latest,ack,click,tick}=await fixture(t);
 await begin();
 const old=e.button('瞄准华雄射箭');
 e.get('.sky').emit('click',{offsetX:1.6,offsetY:309.8});const saved=clone(body());
 old.click();assert.equal(e.requests.length,3);assert.equal(saved.x,1);assert.equal(saved.y,309);
 play(saved);latest().reject(Error('断线'));await settle();
 assert.match(e.app.textContent,/断线/);assert.equal(e.get('.target'),null);
 click('核对上次操作');assert.deepEqual(clone(body()),saved);await ack();
 assert.equal(hunt().hearts,2);assert.match(e.app.textContent,/射偏.*受伤/);tick();
 click('退出挑战');click('继续战斗');assert.equal(e.requests.length,4);
 click('退出挑战');click('确认退出');assert.equal(body().action,'leaveHunt');await ack();
 assert.match(e.app.textContent,/已退出挑战/);assert.equal(hunt().status,'abandoned');
});
test('刷新续局、遮屏禁止射击、超时由服务端裁定，切场清理所有交互',async t=>{
 const {e,read,latest,begin,key,tick,click}=await fixture(t);
 await begin();e.document.hidden=true;e.document.emit('visibilitychange');key(' ');
 assert.equal(e.requests.length,2);e.document.hidden=false;e.document.emit('visibilitychange');
 assert.equal(latest().url,'/api/kunta');e.ack(latest(),read());await settle();assert.ok(e.get('.target'));
 tick(600001);assert.equal(latest().url,'/api/kunta');e.ack(latest(),read());await settle();
 assert.match(e.app.textContent,/挑战超时/);click('再来一局');click('开始挑战');const q=latest();
 e.update({scene:'midao'});e.ack(q,read());await settle();
 assert.equal(e.timerCount,0);assert.equal(e.app.textContent,'');key(' ');assert.equal(latest(),q);
});
test('逐箭动画不抢下一次移动；后台冲突刷新后不重发',async t=>{
 const {e,read,latest,begin,key,tick,hunt,play,body}=await fixture(t,{reducedMotion:false});
 await begin();key('ArrowRight');key(' ');
 assert.ok(e.get('.arrow'));e.ack(latest(),play(body()));await settle();assert.ok(e.get('.arrow'));
 tick(220);await settle();assert.equal(e.get('.arrow'),null);
 tick();key(' ');latest().reject(Object.assign(Error('战况有变化'),{status:409}));await settle();
 assert.equal(latest().url,'/api/kunta');e.ack(latest(),read());await settle();
 assert.match(e.app.textContent,/战况有变化/);assert.equal(hunt().turn,1);assert.equal(e.requests.length,5);
 e.context.BoxHunt.close();assert.equal(e.timerCount,0);
});
test('未登记可从招募帖前往密道，不会直接开战或自动登记',async t=>{
 const {e,click}=await fixture(t,{novice:true});
 assert.match(e.app.textContent,/铁甲守卫/);click('前往密道');
 assert.equal(e.messages.at(-1).data.scene,'midao');assert.equal(e.requests.length,1);assert.equal(e.saveAccess,0);
});
test('错账号响应不会进入结果页',async t=>{
 const {e,latest,read,begin,key}=await fixture(t);await begin();
 const value=read();value.kunta.account='0000001';key(' ');e.ack(latest(),value);await settle();
 assert.match(e.app.textContent,/战况尚未核对/);assert.equal(e.get('.target'),null);
});

test('冷却解除时保留正在按下的路牌；不完整的终局回执不能冒充掉落',async t=>{
 const {e,begin,key,ack,tick,latest,read}=await fixture(t);
 await begin();key('ArrowLeft');key(' ');await ack();
 const step=e.button('第 1 路 · 安全');assert.ok(step);tick();
 assert.equal(e.button('第 1 路 · 安全'),step);step.click();
 assert.equal(e.get('.selected').getAttribute('aria-label'),'第 1 路 · 安全');
 key(' ');const packet=read();Object.assign(packet.kunta.hunt,{status:'won',receipt:{outcome:'won',maskResult:'won'}});
 e.ack(latest(),packet);await settle();
 assert.match(e.app.textContent,/战况尚未核对/);assert.equal(e.get('.result'),null);
});

test('招募帖显示密使加心，过期后新局恢复三颗，旧局余心和战报仍按开战资格',async t=>{
 const {e,click,read,ack,hunt,tick,body,dodge}=await fixture(t,{envoy:true});
 click('马上擒贼');assert.match(e.app.textContent,/多一颗心.*四颗心/);
 click('开始挑战');assert.deepEqual(Object.keys(body()).sort(),['action','expectedRevision','requestId']);await ack();
 assert.equal(e.get('.heart').textContent,'♥♥♥♥');
 assert.match(e.get('.heart').getAttribute('aria-label'),/密使加成.*4 \/ 4/);
 for(let i=0;i<6;i++){
  if(i>=3)dodge();
  click('瞄准华雄射箭');await ack();tick();
  if(i===2)assert.equal(e.get('.heart').textContent,'♥♡♡♡');
 }
 assert.equal(hunt().status,'won');assert.match(e.app.textContent,/密使多一颗心.*剩余 1 \/ 4/);
 assert.equal(read().kunta.dojo.envoyUntil,undefined);
 click('再来一局');assert.match(e.app.textContent,/三颗心/);
 click('开始挑战');await ack();assert.equal(e.get('.heart').textContent,'♥♥♥');
});
test('只看操作指南经过到期时间，更新开战条件但不自动开战',async t=>{
 const {e,click,tick,read}=await fixture(t,{envoy:true});
 click('马上擒贼');assert.match(e.app.textContent,/四颗心/);
 tick(1010);assert.match(e.app.textContent,/三颗心/);
 assert.equal(e.requests.length,1);assert.equal(read().kunta.hunt,undefined);
});
test('当轮的心数、有效期或结算标志矛盾时要求复核，不展示虚假胜利',async t=>{
 for(const patch of [b=>b.hearts=5,b=>b.envoyUntil=b.startedAt,b=>b.hearts=1,b=>b.receipt={envoyHeart:1}]){
  const {e,latest,begin,key,play,body}=await fixture(t,{envoy:true});
  await begin();key(' ');const value=play(body());patch(value.kunta.hunt);
  e.ack(latest(),value);await settle();
  assert.match(e.app.textContent,/战况尚未核对/);assert.equal(e.get('.result'),null);
 }
});
