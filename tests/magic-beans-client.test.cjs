'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const counter=require('./helpers/scene-counter.cjs');
const tick=()=>new Promise(done=>setImmediate(done));
const start=Date.parse('2012-09-06T00:00:00+08:00'),end=start+7*86400000;
const actor={account:'7512407',scene:'4',server:2},interval=600000;
const pool=[
  {kind:'seed',id:'22000001',name:'棉花种子',quantity:1},
  {kind:'material',id:'71000011',name:'三叶草',quantity:1},
  {kind:'spirit',id:'20001',name:'宠物糖果·甜橙',quantity:1}
];
const profile=()=>({...actor,revision:20,inventory:{items:[['日光石','12151',3],['月光石','12152',3]],caps:[]}});
const copy=value=>JSON.parse(JSON.stringify(value));
function state(ms=interval,time=start+43200000,receipts=[],ticket='a'.repeat(32)){
  const day=new Date(time+28800000).toISOString().slice(0,10);
  const active=day.slice(5)>='09-06'&&day.slice(5)<='09-12';
  const boxes=Array.from({length:5},(_,i)=>{
    const box=i+1,requiredMs=box*interval,ready=active&&ms>=requiredMs;
    const claimed=receipts.find(c=>c.box===box&&c.day===day)??null;
    return {box,requiredMs,ready,canOpen:ready&&!claimed,claimed:copy(claimed)};
  });
  const p=profile();p.revision+=receipts.length;
  for(const {reward} of receipts)if(reward.kind==='material')p.inventory.items.push([reward.name,reward.id,3]);
  return {profile:p,serverTime:time,magicBeans:{...actor,day,active,onlineMs:ms,stepMs:interval,localContents:true,
    ticket,pool:copy(pool),boxes,latest:copy(receipts.at(-1)??null)}};
}
function order(e,index=0,ms=interval,time=start+43200000){
  const {action,requestId,ticket,day,box}=e.requests.at(-1).body;
  return {action,requestId,ticket,day,box,id:randomUUID(),onlineMs:ms,at:time,reward:copy(pool[index])};
}
async function open(snapshot=state()){
  let seq=0;const timers=new Map();
  const e=counter('magic-beans','4','',{
    setTimeout(fn,delay){timers.set(++seq,{fn,delay});return seq;},
    clearTimeout(id){timers.delete(id);}
  },profile());
  e.timers=timers;e.sync=()=>{
    assert.equal(timers.size,1);const [id,job]=[...timers][0];timers.delete(id);
    return job.fn();
  };
  assert.equal(e.requests[0].url,'/api/magic-beans');await e.reply(snapshot);return e;
}
const visible=e=>e.elements.filter(n=>n.isConnected).map(n=>n.textContent).join('\n');
function press(e,label){const b=e.btn(label);assert.ok(b&&!b.disabled,label);b.click();return b;}

test('解咒手记仅在城东展示魔力豆，读信和返回都不调用旧兑换',async()=>{
  for(const scene of ['1','4']){
    const p={...profile(),scene};
    const ui=counter('sun-ritual',scene,'',{},p);
    ui.root.parent.BoxGame={magicBeansUrl:'canvas/magic-beans/index.html'};
    const sunRitual={...actor,scene,year:2012,ticket:'b'.repeat(64),stones:1,turns:0,points:0,goal:1000,cost:5,price:79,
      hat:'sunbottle',hasHat:false,prize:'locked',week:null,space:true,needsStarter:false,latest:null};
    await ui.reply({profile:copy(p),boxCrystals:{balance:0,revision:1},sunRitual,serverTime:start});
    assert.ok(ui.btn('兑换礼物'));assert.ok(ui.btn('兑换超值礼物'));
    if(scene==='1'){assert.ok(!ui.btn('魔力豆的信'));continue;}
    const old=counter('sun-ritual',scene,'',{},p);
    old.root.parent.BoxGame={};
    await old.reply({profile:copy(p),boxCrystals:{balance:0,revision:1},sunRitual,serverTime:start});
    const locked=old.btn('刷新游戏读信');
    assert.ok(locked.disabled);locked.click();assert.equal(old.messages.length,0);
    press(old,'刷新');assert.equal(old.requests.at(-1).method,'GET');assert.equal(old.requests.length,2);
    await old.reply({profile:copy(p),boxCrystals:{balance:0,revision:1},sunRitual,serverTime:start});
    assert.ok(old.btn('兑换礼物'));assert.ok(old.btn('兑换超值礼物'));
    const b=press(ui,'魔力豆的信');b.click();
    assert.deepEqual(copy(ui.messages),[{type:'box-world:journey-go',destination:'beans',rule:'magicBeans',target:actor}]);
    assert.equal(ui.requests.length,1);
  }
  const e=await open();press(e,'回到解咒故事');assert.equal(e.requests.length,1);
  assert.deepEqual(copy(e.messages),[{type:'box-world:journey-go',destination:'story',rule:'magicBeans',target:actor}]);
});

test('按北京时间每年重温，五盒在活动期外都锁住，达到 50 分钟封顶',async()=>{
  for(const [time,ms,active,lit] of [[start-1,6*interval,false,0],[start,0,true,0],[end-1,6*interval,true,5],
    [end,0,false,0],[Date.parse('2026-09-10T05:00:00Z'),6*interval,true,5]]){
    const e=await open(state(ms,time));
    assert.match(visible(e),/精灵树得救/);
    assert.equal(e.elements.filter(b=>b.isConnected&&b.className==='ready').length,lit);
    assert.equal(e.byId('counts').textContent.includes('今日开放'),active);
    assert.equal(e.requests.length,1);assert.equal(e.adopted.length,0);
    e.events.pagehide();assert.equal(e.timers.size,0);
  }
});

test('先等服务端确认满十分钟，自动更新只读，旧页面的轮询不能覆盖当前礼盒',async()=>{
  const e=await open(state(interval-1));
  assert.ok(e.btn('查看第 1 盒').disabled);e.btn('查看第 1 盒').click();assert.equal(e.requests.length,1);
  const waiting=e.sync();assert.equal(e.requests.at(-1).method,'GET');
  await e.reply(state(interval));await waiting;assert.ok(e.btn('打开第 1 盒'));
  const slow=e.sync();press(e,'刷新进度');assert.equal(e.pending.length,2);
  const stale=e.pending.shift();await e.reply(state(5*interval));
  stale.resolve(state(interval));await slow;
  assert.ok(e.btn('打开第 5 盒'));assert.equal(e.timers.size,1);
  assert.ok(e.requests.every(req=>req.method==='GET'));
});

test('键盘选中礼盒后轮询不丢焦点，午夜锁盒转回刷新，读屏可查还差多久',async()=>{
  const e=await open(state(interval,end-120000));
  assert.equal(e.btn('查看第 2 盒').attrs['aria-description'],'20 分钟 · 还差 10 分钟');
  e.root.document={activeElement:e.btn('打开第 1 盒')};
  const tick=e.sync();await e.reply(state(interval+60000,end-60000));await tick;
  assert.ok(e.btn('打开第 1 盒').focused);
  e.root.document.activeElement=e.btn('打开第 1 盒');
  const rollover=e.sync();await e.reply(state(0,end));await rollover;
  assert.ok(e.btn('刷新进度').focused);
});

test('五个礼盒可任意顺序开，双击只送一份，回看和读信不扣日月石',async()=>{
  const ms=6*interval,e=await open(state(ms)),receipts=[];
  for(const box of [5,2,4,1,3]){
    const req=press(e,'打开第 '+box+' 盒');req.click();assert.equal(e.pending.length,1);
    const {method,url,body}=e.requests.at(-1);
    assert.equal(url,'/api/magic-beans/action');assert.equal(method,'POST');
    assert.deepEqual(copy(body),{action:'open',box,day:'2012-09-06',ticket:'a'.repeat(32),confirmed:true,requestId:body.requestId});
    const receipt=order(e,box%3,ms);receipts.push(receipt);
    await e.reply({...state(ms,undefined,receipts),receipt,replayed:false});
    assert.equal(e.adopted.length,receipts.length);assert.ok(visible(e).includes(receipt.reward.name+' × 1'));
    assert.ok(e.btn('重读来信').focused);
    assert.ok(e.byId('hint').textContent.includes(receipt.reward.name+' × 1，已送入'));
    press(e,'重读来信');assert.ok(e.btn('回看最近一份').focused);
    press(e,'回看第 '+box+' 盒');req.click();
    assert.ok(e.byId('hint').textContent.includes('回看第 '+box+' 盒 · '+receipt.reward.name));
    assert.match(visible(e),/开盒记录/);assert.equal(e.requests.length,1+receipts.length);
    assert.deepEqual(e.owner.inventory.items.slice(0,2),profile().inventory.items);
  }
  press(e,'回看第 5 盒');assert.match(visible(e),/宠物糖果·甜橙 × 1/);
  press(e,'回看最近一份');assert.match(visible(e),/棉花种子 × 1/);
  assert.equal(e.requests.length,6);assert.equal(e.owner.inventory.items.length,4);
  assert.match(visible(e),/五份都开过/);
});

test('断线只核同单，跨日和跨年回看不把旧礼物算进今天',async()=>{
  const e=await open(state(interval,end-1));
  press(e,'打开第 1 盒');const receipt=order(e,1,interval,end-1),old=copy(e.requests.at(-1).body);
  e.pending.shift().reject(new Error('连接中断'));await tick();
  e.owner.revision++;e.events['box:profile']();assert.equal(e.requests.length,2);
  press(e,'核对收据');assert.deepEqual(copy(e.requests.at(-1).body),old);
  const next=state(0,end,[receipt],'b'.repeat(32));next.profile.inventory.items.pop();
  await e.reply({...next,receipt,replayed:true});assert.equal(e.adopted.length,1);
  assert.match(visible(e),/没有重复发放/);assert.match(visible(e),/2012-09-12 · 第 1 盒/);
  assert.equal(e.owner.inventory.items.length,2);assert.ok(e.btn('查看第 1 盒').disabled);
  const again=await open(state(interval,Date.parse('2013-09-06T12:00:00+08:00'),[receipt]));
  press(again,'回看最近一份');assert.match(visible(again),/2012-09-12 · 第 1 盒/);
  assert.ok(again.btn('打开第 1 盒'));assert.equal(again.requests.length,1);
});

test('午夜清空旧亮灯，背包满或当天进度变化时只读刷新，切换账号后不采纳迟到回执',async()=>{
  const e=await open(state(interval,end-1)),old=e.btn('打开第 1 盒');
  const pending=e.sync();await e.reply(state(0,end));await pending;
  old.click();assert.equal(e.requests.length,2);assert.ok(!e.btn('打开第 1 盒'));
  for(const message of ['种子仓库已满','活动日期有变化']){
    const ui=await open();press(ui,'打开第 1 盒');
    ui.pending.shift().reject(Object.assign(Error(message),{status:409}));await tick();
    assert.ok(visible(ui).includes(message));assert.ok(!ui.btn('核对收据'));
    press(ui,'刷新');assert.equal(ui.requests.at(-1).method,'GET');
    await ui.reply(state());assert.ok(ui.btn('打开第 1 盒'));assert.equal(ui.adopted.length,0);
  }
  for(const change of [ui=>ui.events.pagehide(),ui=>ui.owner.server++,ui=>ui.owner.account='99999',ui=>ui.root.parent.BoxScenes.current='1']){
    const ui=await open();press(ui,'打开第 1 盒');const receipt=order(ui);
    change(ui);await ui.reply({...state(interval,undefined,[receipt]),receipt,replayed:false});
    assert.equal(ui.adopted.length,0);
  }
});

test('拒绝错误日期、虚亮、假奖品、错误收据和未入账材料',async()=>{
  for(const edit of [
    v=>v.magicBeans.active=false,v=>v.magicBeans.onlineMs--,v=>v.magicBeans.localContents=false,
    v=>v.magicBeans.boxes[1].canOpen=true,v=>v.magicBeans.boxes[0].requiredMs--,v=>v.magicBeans.boxes.pop(),
    v=>v.magicBeans.pool[0].quantity=5,v=>v.magicBeans.pool[1].id='12151',v=>v.magicBeans.day='2012-09-13',
    v=>v.profile.visitOwner=actor.account,v=>v.magicBeans.server++,v=>v.magicBeans.scene='1'
  ]){
    const initial=state();edit(initial);const e=await open(initial);
    assert.ok(e.btn('刷新'));assert.ok(!e.btn('打开第 1 盒'));assert.equal(e.adopted.length,0);
  }
  for(const edit of [
    v=>v.receipt.box++,v=>v.receipt.ticket='b'.repeat(32),v=>v.receipt.id=randomUUID(),
    v=>v.receipt.requestId=randomUUID(),v=>v.receipt.reward.quantity++,v=>v.receipt.onlineMs--,
    v=>v.magicBeans.latest=null,v=>v.magicBeans.boxes[0].claimed.reward.name='日光石',
    v=>v.profile.inventory.items.pop()
  ]){
    const e=await open();press(e,'打开第 1 盒');const receipt=order(e,1);
    const sent={...state(interval,undefined,[receipt]),receipt,replayed:false};edit(sent);
    await e.reply(sent);assert.equal(e.adopted.length,0);assert.ok(e.btn('核对收据'));
  }
});
