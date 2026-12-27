const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const {setup,canonical,packet,clone,settle}=require('./helpers/tower-client-fixture.cjs');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/yinwei/magic-bottle.js'),'utf8');
const account='1234567',scene='4',server=20;
const last=e=>e.requests.at(-1);
const posts=e=>e.requests.filter(j=>j.url==='/api/magic-bottle/action');
function press(e,...labels){
 let btn;
 for(const label of labels){
  btn=e.button(label);assert.ok(btn,'找不到 '+label+' · '+e.app.textContent);
  assert.equal(btn.disabled,false,label);btn.click();
 }
 return btn;
}
function bottle(patch={}){
 const ids=['white','red','purple','three','five','seven'];
 const rows=['白色','红色','紫色','三色','五色','七色'].map((c,i)=>({
  id:ids[i],name:c+'花粉',held:[0,4,2,1,0,1][i],times:0
 }));
 return {account,scene,server,ticket:'a'.repeat(32),enrolled:true,stones:2,total:0,rows,last:null,...patch};
}
function result(body,prev=bottle()){
 const v=clone(prev),row=v.rows.find(r=>r.id===body.colour);
 const before={stones:v.stones,held:row.held,times:row.times};
 const after={stones:--v.stones,held:--row.held,times:++row.times};
 const number=++v.total,at=Date.parse('2026-12-10T05:18:00Z');
 v.ticket='b'.repeat(32);v.last={at,number,colour:row.id};
 return {bottle:v,replayed:false,receipt:{action:'mix',colour:row.id,ticket:body.ticket,
  requestId:body.requestId,scene,server,at,number,before,after}};
}
async function game({registered=true,failLoad=false,sceneId=scene,noRandom=false}={}){
 const e=setup({script:'canvas/yinwei/expedition.js',scene:sceneId,server,account,search:'?view=campus',
  secureRandomOnly:true,reducedMotion:true,nonceUnavailable:noRandom});
 const loads=[];
 e.document.head={append(tag){
  loads.push(tag.src||tag.href);
  if(tag.src){
   if(failLoad){failLoad=false;tag.onerror();return;}
   vm.runInNewContext(source,e.context,{filename:'magic-bottle.js'});
  }
  tag.onload();
 }};
 const k=registered?{...await canonical({account}),dojo:{},explored:{},
  campus:{available:6,earned:6,rolls:0,steps:0,position:0,last:null,target:null}}:null;
 await e.boot(packet(k));
 assert.equal(loads.length,0);return Object.assign(e,{loads});
}
async function read(e,v){
 const job=last(e);assert.equal(job.url,'/api/magic-bottle');assert.equal(job.options.adoptProfile,false);
 assert.equal(job.options.body,undefined);e.ack(job,{bottle:v});await settle();
}
async function open(v=bottle(),options={}){
 const e=await game(options);press(e,'趣味实验课');await settle();await read(e,v);return e;
}

test('实验课 · 进城东才有按钮，第二课按需加载，失败可重试，再返回不掷骰子',async()=>{
 const other=await game({sceneId:'boxSchool'});assert.equal(other.button('趣味实验课'),undefined);
 const e=await game({failLoad:true});assert.ok(e.button('掷骰子 · 6 张'));
 press(e,'趣味实验课');await settle();assert.ok(e.button('重新加载'));
 press(e,'重新加载');await settle();await read(e,bottle());
 assert.equal(e.loads.length,3);assert.equal(e.all('.mbColour').length,6);
 press(e,'返回课堂');assert.equal(e.all('.cpTile').length,20);
 press(e,'趣味实验课');await settle();await read(e,bottle());assert.equal(e.loads.length,3);
 assert.equal(e.requests.filter(r=>r.options.method==='POST').length,0);
});

test('实验课 · 未登记先去密道，缺料可分别到蝴蝶之家和两处浮石小怪，切站后按钮失效',async()=>{
 const novice=await open(bottle({enrolled:false,stones:0}),{registered:false});
 press(novice,'去取配料','前往密道');assert.equal(novice.messages.at(-1).data.scene,'midao');
 const v=bottle({stones:0});v.rows.forEach(r=>r.held=0);
 const e=await open(v);assert.match(e.app.textContent,/缺恶魔石和花粉/);
 press(e,'去取配料');
 for(const [label,destination] of [['去蝴蝶之家','pollen'],['去迷幻沼泽','illusionSwamp'],['去砂砾荒漠','gravelDesert']]){
  press(e,label);
  assert.deepEqual(e.messages.at(-1).data,{type:'box-world:journey-go',rule:'campus',destination,target:{account,scene,server}});
 }
 const old=e.button('去蝴蝶之家');e.update({server:33});old.click();
 assert.equal(e.messages.length,3);assert.equal(e.app.children.length,0);assert.equal(posts(e).length,0);
});

test('实验课 · 预览取消不扣料，确认后核对配方及余量，换色重温不发请求，不改棋盘和人物',async()=>{
 const e=await open();assert.equal(e.button('预览配料').disabled,true);
 press(e,'白色花粉');assert.match(e.app.textContent,/这种花粉用完/);
 press(e,'红色花粉','预览配料');assert.match(e.app.textContent,/2 → 1.*4 → 3/);
 const stale=e.button('确认投入');press(e,'再想想');stale.click();assert.equal(posts(e).length,0);
 const btn=press(e,'七色花粉','预览配料','确认投入');btn.click();
 assert.equal(posts(e).length,1);assert.ok(e.button('确认投入').disabled);
 const job=last(e),q=clone(job.options.body);assert.equal(job.options.method,'POST');
 assert.equal(job.options.adoptProfile,false);assert.match(q.requestId,/^[a-f0-9]{32}$/);
 assert.deepEqual(q,{action:'mix',colour:'seven',confirmed:true,ticket:bottle().ticket,requestId:q.requestId});
 press(e,'关闭');assert.equal(e.messages.length,0);
 const ok=result(q);e.ack(job,ok);await settle();
 assert.match(e.app.textContent,/第 1 次实验成功.*七色花粉.*1 → 0/);
 assert.equal(e.get('.mbBench').dataset.flask,'mixed');
 assert.equal(e.get('.mbBench').dataset.colour,'seven');
 press(e,'查看记录');assert.match(e.app.textContent,/共 1 次.*2026-12-10 13:18/);
 assert.equal(e.button('红色花粉').disabled,true);press(e,'七色花粉');
 assert.equal(posts(e).length,1);press(e,'返回课堂');assert.match(e.app.textContent,/6 张/);
 const newer=clone(ok.bottle);newer.rows[1].times++;newer.total++;newer.last={...newer.last,number:2,colour:'red'};
 press(e,'趣味实验课');await settle();await read(e,newer);
 press(e,'实验记录');assert.equal(e.get('.mbBench').dataset.colour,'red');
 press(e,'七色花粉');assert.equal(e.get('.mbBench').dataset.colour,'seven');
 assert.equal(posts(e).length,1);assert.equal(e.saveAccess,0);
});

test('实验课 · 错误的库存、时间、颜色或其他站台记录不能用来预览，断线后可重新读取',async()=>{
 const e=await game();press(e,'趣味实验课');await settle();
 const first=last(e);first.reject(Error('断线'));await settle();
 for(const patch of [v=>v.account='另一个',v=>v.scene='book',v=>v.server=21,v=>v.ticket='无效',v=>v.stones=-1,
  v=>v.enrolled=false,v=>v.rows.pop(),v=>v.rows[1].id='white',v=>v.rows[0].held=1.5,
  v=>v.rows[2].times++,v=>v.total++,v=>v.last={number:1,colour:'red',at:0},
  v=>{v.total=1;v.rows[1].times=1;v.last={number:1,colour:'purple',at:3};},
  v=>{v.total=1;v.rows[1].times=1;v.last={number:1,colour:'red',at:-1};}]){
  const v=bottle();patch(v);press(e,'重新核对');await read(e,v);
  assert.equal(e.button('红色花粉'),undefined);
 }
 press(e,'重新核对');await read(e,bottle());press(e,'红色花粉');
 assert.equal(e.button('预览配料').disabled,false);assert.equal(posts(e).length,0);
});

test('实验课 · 回信丢失、少扣错扣或串单只准原单核对，更新的实验记录不被旧回单覆盖',async()=>{
 const e=await open();press(e,'紫色花粉','预览配料','确认投入');
 const q=clone(last(e).options.body);
 last(e).reject(Error('回信中断'));await settle();
 for(const patch of [r=>r.requestId='错单',r=>r.colour='red',r=>r.ticket='f'.repeat(32),
  r=>r.scene='7',r=>r.server=8,r=>r.number=2,r=>r.before.held++,r=>r.after.stones++,r=>r.after.times++,
  (r,v)=>v.stones++,(r,v)=>v.rows[0].held++,(r,v)=>v.rows[2].held++,
  (r,v)=>v.ticket=q.ticket,(r,v)=>v.last.at++,(r,v)=>v.last.colour='red']){
  assert.equal(e.button('确认投入'),undefined);assert.equal(e.button('实验桌').disabled,true);
  press(e,'重试原操作');assert.deepEqual(clone(last(e).options.body),q);
  const bad=result(q);patch(bad.receipt,bad.bottle);e.ack(last(e),bad);await settle();
  assert.doesNotMatch(e.app.textContent,/实验成功/);
 }
 press(e,'重试原操作');assert.deepEqual(clone(last(e).options.body),q);
 const reply=result(q),v=reply.bottle;
 reply.replayed=true;v.total=2;v.stones=0;v.rows[1].times++;v.rows[1].held--;
 v.last={at:reply.receipt.at+4000,number:2,colour:'red'};
 e.ack(last(e),reply);await settle();
 assert.match(e.app.textContent,/第 1 次实验成功.*原回单/);
 assert.equal(e.get('.mbBench').dataset.colour,'purple');
 press(e,'查看记录');assert.equal(e.get('.mbBench').dataset.colour,'red');
 assert.match(e.app.textContent,/实验记录 · 共 2 次/);
});

test('实验课 · 材料变化须重新核对，缺少编号不发请求，离开后迟到的回信无效',async()=>{
 const e=await open();press(e,'红色花粉','预览配料','确认投入');
 last(e).reject(Object.assign(Error('库存变化'),{status:409,code:'BOTTLE_STALE'}));await settle();
 assert.match(e.app.textContent,/配料或记录有变化/);assert.equal(e.button('重试原操作'),undefined);
 press(e,'重新核对');const updated=bottle({stones:0});await read(e,updated);
 assert.equal(e.button('预览配料'),undefined);assert.match(e.app.textContent,/缺 1 颗恶魔石/);
 press(e,'刷新配料');await read(e,bottle());press(e,'三色花粉','预览配料','确认投入');
 const old=last(e);e.update({account:'另一位'});e.ack(old,result(old.options.body));await settle();
 assert.equal(e.app.children.length,0);assert.equal(posts(e).length,2);
 const offline=await open(bottle(),{noRandom:true});
 press(offline,'红色花粉','预览配料','确认投入');
 assert.equal(posts(offline).length,0);assert.match(offline.app.textContent,/没有生成实验编号/);
 const reenter=await game();press(reenter,'趣味实验课');await settle();
 const earlier=last(reenter);press(reenter,'返回课堂','趣味实验课');await settle();
 await read(reenter,updated);reenter.ack(earlier,{bottle:bottle()});await settle();
 assert.match(reenter.app.textContent,/缺 1 颗恶魔石/);
});

test('实验课 · 两处浮石小怪各按回单显示一颗恶魔石，可回城东，旧砂砾石战报不补发',async()=>{
 const catalog=await require('./helpers/tower-client-fixture.cjs').catalog();
 for(const id of [2401,2402]){
  const t=catalog.expeditions.areas.find(a=>a.id===id).stages[0];
  const create=()=>setup({script:'canvas/yinwei/expedition.js',scene:t.scene,server,account,
   search:'?area='+id,secureRandomOnly:true,reducedMotion:true});
  const k={...await canonical({account}),dojo:{energy:95,maxEnergy:100},explored:{},craterStones:0,craterDonated:0};
  const win=clone(k);win.revision++;win.craterStones=5;
  const r={areaId:id,scene:t.scene,key:t.key,depth:0,xpAdded:10,first:true,outcome:'won',
   stones:{before:0,quantity:5,after:5},demonStone:{quantity:1}};
  win.expedition={id:'trial-'+id,scene:t.scene,server,target:t,status:'won',turn:3,attacks:3,
   playerMaxHp:k.stamina,playerHp:18,enemyHp:0,expiresAt:200000,nextTurnAt:100000,
   combat:k.combat,ownedLoadout:k.loadout,log:[],receipt:r};
  const e=create();await e.boot(packet(k));press(e,'前往备战','战斗');
  const bad=clone(win);bad.expedition.receipt.demonStone.quantity=2;
  e.ack(last(e),packet(bad));await settle();
  assert.equal(e.get('.cpTicket'),null);press(e,'重试原操作');
  e.ack(last(e),packet(win));await settle();assert.match(e.app.textContent,/砂砾石 \+5/);
  press(e,'恶魔石 +1 · 回城东');
  assert.deepEqual(e.messages.at(-1).data,{type:'box-world:journey-go',rule:'campus',destination:'east',
   target:{account,scene:t.scene,server}});
  const old=create();await old.boot(packet(k));press(old,'前往备战','战斗');
  delete r.demonStone;old.ack(last(old),packet(win));await settle();
  assert.match(old.app.textContent,/砂砾石 \+5/);assert.equal(old.get('.cpTicket'),null);
 }
});
