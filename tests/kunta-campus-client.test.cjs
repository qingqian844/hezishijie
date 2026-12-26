const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {clone,setup,settle}=require('./helpers/tower-client-fixture.cjs');

const actions=e=>e.requests.filter(r=>r.url==='/api/kunta/action');
function press(e,...labels){
 let button;
 for(const label of labels){
  button=e.button(label);assert.ok(button,'找不到'+label+'　'+e.app.textContent.slice(-140));
  assert.equal(button.disabled,false,label);button.click();
 }
 return button;
}
async function game(t,{earned=12,die=0}={}){
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const {rollCampus}=await import('../server/kunta-campus.mjs');
 const x=sceneActivity(t),p=x.player('小杏','midao'),account=p.account;
 const read=()=>x.store.getKunta(account);
 const act=b=>x.store.kuntaAction(account,clone(b),p.context);
 x.store.yinweiMissionAction(account,{action:'guard',missionId:1});
 act({action:'enroll',requestId:randomUUID(),expectedRevision:0});
 p.visit('4');
 const s={campus:{earned,steps:0,rolls:0,last:null,finds:{}}};
 if(die){
  const r=rollCampus(s,{server:1,requestId:randomUUID(),rolls:0,steps:0},x.now(),()=>0,()=>die);
  s.campus.finds[r.square]={misses:2};
 }
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.campus',json(?)) WHERE account=?")
  .run(JSON.stringify(s.campus),account);
 const boot=async(data=read(),search='?view=campus')=>{
  const e=setup({script:'canvas/yinwei/expedition.js',scene:p.profile().scene,account,server:1,
   search,secureRandomOnly:true,reducedMotion:true});
  return e.boot(data);
 };
 const accept=async(e,edit)=>{
  const req=actions(e).at(-1);
  assert.equal(req.options.method,'POST');assert.equal(req.options.adoptProfile,false);
  const real=act(req.options.body),copy=clone(real);
  edit?.(copy);e.ack(req,copy);await settle();return real;
 };
 const tick=e=>{x.tick(511);e.tick(511);};
 return {x,p,read,act,boot,accept,tick,e:await boot()};
}

test('城东棋盘 · 不满六张只能看说明、去校园，切场景后旧按钮失效',async t=>{
 const {e,p}=await game(t,{earned:5});
 assert.equal(e.all('.cpTile').length,20);assert.equal(e.get('.cpHere').textContent,'起点');
 assert.equal(e.button('掷骰子 · 6 张').disabled,true);assert.match(e.app.textContent,/还差 1 张/);
 press(e,'玩法');assert.match(e.app.textContent,/本机重温/);
 const old=press(e,'返回棋盘','去盒子校园');
 assert.deepEqual(e.messages.at(-1).data,{type:'box-world:journey-go',rule:'campus',destination:'school',
  target:{account:p.account,scene:'4',server:1}});
 const n=e.messages.length;e.emit('box:scenechanged',{id:'boxSchool'});old.click();
 assert.equal(e.messages.length,n);assert.equal(actions(e).length,0);
});

test('城东棋盘 · 确认前不扣券，错误点数和不同请求的回执只能按原单重试',async t=>{
 const {e,read,accept}=await game(t);
 press(e,'掷骰子 · 6 张');
 assert.match(e.app.textContent,/12 张 → 6 张/);
 const discarded=e.button('确认掷骰');press(e,'再想想');discarded.click();
 assert.equal(actions(e).length,0);
 const old=press(e,'掷骰子 · 6 张','确认掷骰');old.click();assert.equal(actions(e).length,1);
 const body=clone(actions(e)[0].options.body);
 assert.deepEqual(body,{action:'rollCampus',scene:'4',server:1,confirmed:true,rolls:0,steps:0,cost:6,
  expectedRevision:read().kunta.revision,requestId:body.requestId});
 const first=await accept(e,d=>d.campusRoll.die=7);
 for(const change of [d=>d.campusRoll.requestId=randomUUID(),d=>d.campusRoll.after++,d=>d.kunta.campus.steps++]){
  assert.equal(e.get('.cpCount b').textContent,'12 张');assert.ok(e.button('确认掷骰').disabled);
  press(e,'重试原操作');assert.deepEqual(clone(actions(e).at(-1).options.body),body);
  await accept(e,change);
 }
 press(e,'重试原操作');const good=await accept(e);
 assert.equal(good.replayed,true);assert.deepEqual(good.campusRoll,first.campusRoll);
 assert.equal(e.get('.cpCount b').textContent,'6 张');assert.equal(e.get('.cpHere').textContent,'第 '+first.campusRoll.die+' 格');
 assert.equal(read().kunta.campus.rolls,1);assert.equal(e.all('.cpMarker').length,1);
});

test('城东棋盘 · 遇怪不再扣券，备战返回、开战丢包、错误战斗号与重复末回合',async t=>{
 const {e,read,accept,boot,tick}=await game(t,{die:4});
 assert.equal(e.button('掷骰子 · 6 张'),undefined);assert.match(e.app.textContent,/遇到了知了了/);
 press(e,'前往备战','返回棋盘','前往备战');assert.equal(actions(e).length,0);
 press(e,'战斗');const q=clone(actions(e)[0].options.body);
 assert.equal(q.action,'startCampus');assert.equal(q.rolls,1);assert.equal(q.art,'cicada');
 await accept(e,d=>d.campusBattle.id=randomUUID());
 assert.equal(e.app.dataset.page,'prepare');assert.equal(e.button('战斗').disabled,true);
 for(const change of [d=>d.campusBattle.roll++,d=>d.campusBattle.requestId=randomUUID(),
  d=>d.kunta.expedition.target.combat.maxHp++,d=>d.kunta.campus.last.battle.id=randomUUID()]){
  press(e,'重试原操作');assert.deepEqual(clone(actions(e).at(-1).options.body),q);
  await accept(e,change);assert.equal(e.app.dataset.page,'prepare');
 }
 press(e,'重试原操作');assert.equal((await accept(e)).replayed,true);
 assert.equal(e.app.dataset.page,'battle');
 const next=await boot();assert.equal(next.app.dataset.page,'battle');
 while(read().kunta.expedition.status==='active'){
  press(next,'武器攻击');
  await accept(next,d=>{const r=d.kunta.expedition.receipt;if(r)r.campus.mask.itemId='mask:pulse';});
  tick(next);
 }
 assert.doesNotMatch(next.app.textContent,/挑战成功/);
 press(next,'重试原操作');assert.equal((await accept(next)).replayed,true);
 assert.match(next.app.textContent,/获得知了了面具/);
 assert.equal(read().kunta.bag.filter(i=>i.itemId==='mask:cicada').length,1);
 press(next,'返回棋盘');assert.match(next.app.textContent,/拿到知了了面具/);
 assert.equal(next.get('.cpCount b').textContent,'6 张');assert.ok(next.button('掷骰子 · 6 张'));
 assert.equal(next.button('前往备战'),undefined);assert.equal(next.saveAccess,0);
});

test('城东棋盘 · 退出明确说明当格结束，重新打开不补面具、不退券',async t=>{
 const {e,accept,boot,read}=await game(t,{die:1});
 press(e,'前往备战','战斗');await accept(e);
 press(e,'退出探险');assert.match(e.app.textContent,/本格挑战会结束/);
 press(e,'继续战斗','退出探险','确认退出');await accept(e);
 for(const page of [e,await boot()]){
  assert.match(page.app.textContent,/本次挑战已结束/);
  assert.equal(page.get('.cpCount b').textContent,'6 张');
  assert.equal(page.button('前往备战'),undefined);assert.ok(page.button('掷骰子 · 6 张'));
 }
 assert.equal(read().kunta.campus.last.battle.status,'abandoned');
 assert.equal(read().kunta.bag.some(i=>i.itemId==='mask:pulse'),false);
});

test('城东棋盘 · 跨账号、扣券不符和落点错位不显示棋盘，切站后迟到的回复留给下次读取',async t=>{
 const {e,boot,read,accept}=await game(t,{die:1});
 for(const change of [k=>k.account='another',k=>k.campus.available++,k=>k.campus.last.square='cicada',
  k=>k.campus.position++,k=>k.campus.target.name='知了了',k=>k.campus.last.xpAdded=10]){
  const d=read();change(d.kunta);const other=await boot(d);
  assert.equal(other.get('.cpSheet'),null);assert.ok(other.button('重新读取'));
 }
 press(e,'前往备战','战斗');e.update({server:20});await accept(e);e.tick(2000);
 assert.equal(e.app.children.length,0);assert.equal(actions(e).length,1);
 assert.equal((await boot()).app.dataset.page,'battle');
});

test('校园守卫 · 首胜和重打都能按当次实得券数回城东，异常的余额或回执不生成入口',async t=>{
 const {boot,p,read,act,accept,tick}=await game(t,{earned:0});
 p.visit('boxSchool');
 let count=0;
 for(let i=0;i<2;i++){
  act({action:'startExpedition',areaId:1072,depth:0,gate:0,requestId:randomUUID(),expectedRevision:read().kunta.revision});
  const e=await boot(read(),'?area=1072');
  while(read().kunta.expedition.status==='active'){
   press(e,'武器攻击');
   await accept(e,d=>{const r=d.kunta.expedition.receipt;if(r)r.tickets.quantity=11;});tick(e);
  }
  assert.equal(e.get('.cpTicket'),null);press(e,'重试原操作');await accept(e);
  const d=read(),r=d.kunta.expedition.receipt;count+=r.tickets.quantity;
  assert.equal(r.xpAdded,i?0:10);assert.equal(d.kunta.campus.available,count);
  press(e,'体验券 +'+r.tickets.quantity+'　共 '+count+' 张 · 去城东');
  assert.equal(e.messages.at(-1).data.destination,'east');
  for(const change of [r=>r.tickets.after++,r=>r.tickets.earned++,r=>r.tickets.before++,r=>delete r.tickets]){
   const wrong=clone(d);change(wrong.kunta.expedition.receipt);
   const other=await boot(wrong,'?area=1072');assert.ok(other.button('重新读取'));assert.equal(other.get('.cpTicket'),null);
  }
 }
});

test('校园守卫 · 中途换图的旧战报能重新读取，跨场景不显示城东棋盘',async t=>{
 const {p,boot,read,act}=await game(t,{earned:0});
 p.visit('boxSchool');
 act({action:'startExpedition',areaId:1073,depth:0,gate:0,requestId:randomUUID(),expectedRevision:read().kunta.revision});
 p.visit('illusionSwamp');const d=read();
 assert.equal(d.kunta.expedition.status,'scope-left');
 const page=await boot(d);assert.match(page.app.textContent,/请到巴拉布城东/);
 assert.equal(page.get('.cpSheet'),null);assert.equal(page.button('重新读取'),undefined);
});
