'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),{randomUUID}=require('node:crypto');
const counter=require('./helpers/scene-counter.cjs');
const inventory={};
vm.runInNewContext(fs.readFileSync('public/legacy/local-inventory.js','utf8'),{
  window:inventory,URL,document:{baseURI:'http://local/legacy/game.html'}
});
const {BoxInventory}=inventory;
const read=e=>e.elements.filter(n=>n.isConnected).map(n=>n.textContent).join(' ');
const settle=()=>new Promise(r=>setImmediate(r));
function packet({id='40029',hat=id,permit=true,energy=300,empty=false}={}){
  const actor={account:'7536901',scene:'colaShip',server:2};
  const inventory={items:permit?[['驾驶证','drivingLicense',3]]:[],
    transports:empty?[]:[[id,'雪娃娃车',0,'Infinity']],caps:[]};
  return {profile:{...actor,revision:5,outfit:{hat},inventory},
    charge:{...actor,cars:empty?[]:[{id,name:'雪娃娃车',energy,riding:id===hat}]}};
}
async function open(data=packet(),hash='#ship',before){
  const e=counter('car-paint','colaShip',hash,{BoxInventory},structuredClone(data.profile));
  const {scene,server}=e.owner;
  e.root.parent.BoxOnline={ready:true,room:{scene,server}};
  before?.(e);
  assert.equal(e.requests.length,1);assert.equal(e.requests[0].url,'/api/transport');
  await e.reply(data);return e;
}

test('飞船试色 · 领车、考证、租帽后到场，手动换乘，八向预览与真实改色原单核对',async t=>{
  const {createStore}=await import('../server/store.mjs');
  let time=Date.parse('2027-01-05T11:00:00+08:00'),online;
  const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=>'7536901',
    getLiveActor:(a,c)=>online?.account===a&&(!c?.sessionId||c.sessionId===online.sessionId)?online:null});
  t.after(()=>store.close());
  const {account:a}=store.createUser({name:'小水花',passwordHash:'scrypt$ship-fixture'});
  const ctx=store.createSession(a);
  const visit=scene=>{
    online={account:a,scene,server:2,sessionId:ctx.sessionId};
    store.savePosition(a,{scene,server:2,visitOwner:''});
  };
  visit('4');
  const {trial:{day,slot,ticket}}=store.getDreamTrial(a,ctx);
  store.dreamTrialAction(a,{action:'claim',ticket,day,slot,confirmed:true,requestId:randomUUID()},ctx);
  visit('1');
  const {envoy:{week,snow}}=store.getEnvoy(a,ctx);
  store.envoyAction(a,{action:'snow',week,season:snow.season,ticket:snow.ticket,confirmed:true,requestId:randomUUID()},ctx);
  const wear=hat=>store.updateProfile(a,{outfit:{hat}});
  assert.throws(()=>wear('40029'),{code:'DRIVING_LICENSE_REQUIRED'});
  visit('raceTrack');
  const exam=store.startReward(a,'driving_license',ctx);time+=15000;
  store.claimReward(a,exam.ticket,5,ctx);
  visit('matou');store.rentQuayGear(a,{item:'shark',days:1,requestId:randomUUID()},ctx);
  visit('8');visit('colaShip');
  const desk=await open(store.getCharge(a,ctx));assert.equal(desk.btn('青柠'),undefined);
  desk.btn('打开车库').click();assert.equal(desk.messages[0].target.scene,'colaShip');
  assert.equal(store.getProfile(a).outfit.hat,'shark');wear('40029');
  const first=store.getCharge(a,ctx),e=await open(first);
  assert.equal(first.profile.movementSpeed,160);
  const stand=()=>e.elements.find(n=>n.isConnected&&n.className==='stand');
  for(let i=0;i<8;i++){
    assert.equal(stand().attrs['aria-label'],'雪娃娃车 · 原色 · 方向 '+(i+1));
    assert.match(stand().children[0].style.backgroundImage,/transport\/directions\/40029-v1\.png/);
    e.btn('向右转').click();
  }
  e.btn('青柠').click();assert.ok(stand().children[0].style.filter);
  e.btn('使用说明').click();assert.match(read(e),/恢复原来/);assert.match(read(e),/鲨鱼帽/);
  e.btn('继续试色').click();assert.equal(e.btn('青柠').attrs['aria-pressed'],'true');
  e.btn('确认换色').click();e.btn('再想想').click();assert.equal(e.requests.length,1);
  e.btn('海蓝').click();const choose=e.btn('确认换色');choose.click();choose.click();
  const yes=e.btn('确定');yes.click();yes.click();assert.equal(e.requests.length,2);
  const write=e.requests[1];assert.equal(write.url,'/api/transport/action');
  assert.deepEqual({...write.body},{action:'paint',scene:'colaShip',server:2,carId:'40029',
    before:'factory',paint:'aqua',requestId:write.body.requestId});
  const saved=store.chargeAction(a,write.body,ctx);
  e.pending.shift().reject(Error('未收到回复'));await settle();
  e.btn('核对收据').click();assert.deepEqual(e.requests[2].body,write.body);
  const replay=store.chargeAction(a,e.requests[2].body,ctx);assert.equal(replay.replayed,true);
  assert.deepEqual(replay.receipt,saved.receipt);await e.reply(replay);
  assert.match(read(e),/已换好：海蓝/);assert.equal(e.adopted.length,1);
  assert.equal(replay.profile.coins,first.profile.coins);assert.equal(replay.charge.cars[0].energy,first.charge.cars[0].energy);
  assert.equal(replay.profile.movementSpeed,160);
  e.btn('原色').click();e.btn('恢复原色').click();e.btn('确定').click();
  await e.reply(store.chargeAction(a,e.requests[3].body,ctx));
  assert.equal(BoxInventory.vehiclePaint(store.getProfile(a).inventory.transports[0]),'factory');
  e.btn('返回飞船').click();assert.equal(e.messages.at(-1).type,'box-world-close-game');
  assert.equal(store.getProfile(a).outfit.hat,'40029');wear('shark');
  assert.equal(store.getProfile(a).outfit.hat,'shark');
});

test('飞船试色 · 未上车、无证、无电和中级车缺证只给说明，不替人换车或充电',async()=>{
  for(const [opts,copy] of [[{empty:true},/还没有小车/],[{hat:'shark'},/车库选中小车/],
    [{permit:false},/赛车场考取驾驶证/],[{energy:0},/电霸充电机/],[{id:'40030'},/中级驾照/]]){
    const e=await open(packet(opts));assert.match(read(e),copy);
    assert.equal(e.btn('确认换色'),undefined);assert.match(read(e),/鲨鱼帽/);
    e.btn('打开车库').click();assert.equal(e.messages.length,1);
    assert.deepEqual({...e.messages[0].target},{account:'7536901',scene:'colaShip',server:2});
    assert.equal(e.messages[0].destination,'garageBook');assert.equal(e.requests.length,1);
  }
});

test('飞船试色 · 其他已乘坐车辆也能试色，旧车库入口仍在，按住回车不能连过两层',async()=>{
  for(const hash of ['#ship','#f6']){
    const data=packet({id:'f6'});data.charge.cars[0].name=data.profile.inventory.transports[0][1]='直升机';
    const e=await open(data,hash);
    assert.match(read(e),/直升机/);e.btn('紫藤').click();e.btn('确认换色').click();
    let blocked=0;
    for(const key of ['Enter',' '])e.events.keydown({key,repeat:true,preventDefault:()=>blocked++});
    assert.equal(blocked,2);assert.equal(e.requests.length,1);
    e.events.keydown({key:'Escape',preventDefault(){}});assert.equal(e.btn('确定'),undefined);
    assert.equal(e.requests.length,1);e.btn('返回车库').click();assert.equal(e.messages[0].rule,'carPaint');
  }
});

test('飞船试色 · 不在公共船舱、离场、重连和旧页面的确认都无效',async()=>{
  for(const patch of [{owner:'7536902'},{teamId:12},{server:3},{scene:'8'}]){
    const e=await open(packet(),'#ship',ui=>Object.assign(ui.root.parent.BoxOnline.room,patch));
    assert.equal(e.btn('确认换色'),undefined);assert.equal(e.requests.length,1);
  }
  const e=await open();e.btn('树莓').click();e.btn('确认换色').click();
  const old=e.btn('确定');e.owner.scene='8';e.events['box:scenechanged']();old.click();
  assert.equal(e.requests.length,1);assert.equal(e.messages[0].type,'box-world-close-game');
  const z=await open();z.btn('海蓝').click();z.btn('确认换色').click();
  z.root.parent.BoxOnline.sceneEpoch=7;
  let stopped=false;
  z.events.click({preventDefault(){},stopImmediatePropagation(){stopped=true;}});
  z.btn('确定').click();assert.equal(stopped,true);assert.equal(z.requests.length,1);
  assert.equal(z.messages[0].type,'box-world-close-game');
});

test('飞船试色 · 换车错单不采用，关窗中断待回请求',async()=>{
  for(const close of [false,true]){
    const e=await open();e.btn('青柠').click();e.btn('确认换色').click();e.btn('确定').click();
    const {body,signal}=e.requests[1];
    if(close){e.root.BoxSceneCounter.close();assert.ok(signal.aborted);}
    const data=packet();data.profile.inventory.transports[0].push('car-paint-v1:mint');data.profile.revision++;
    await e.reply({...data,replayed:false,receipt:{...body,at:1,carId:close?'40029':'f6'}});
    assert.equal(e.adopted.length,0);
    if(!close)assert.equal(e.btn('核对收据')?.isConnected,true);
  }
});

test('飞船试色 · 同场换乘后按当前车辆重画，旧试色键不能提交',async()=>{
  const e=await open(packet({hat:'shark'})),old=e.btn('打开车库');
  const next=packet();next.profile.revision++;
  Object.assign(e.owner,structuredClone(next.profile));e.events['box:profile']();
  await e.reply(next);old.click();assert.equal(e.messages.length,0);
  e.btn('暖阳').click();const submit=e.btn('确认换色');
  const other=packet({id:'f6'});other.profile.revision+=2;
  other.charge.cars[0].name=other.profile.inventory.transports[0][1]='直升机';
  Object.assign(e.owner,structuredClone(other.profile));e.events['box:profile']();
  await e.reply(other);submit.click();assert.equal(e.btn('确定'),undefined);
  assert.match(read(e),/直升机/);assert.equal(e.btn('确认换色').disabled,true);
  assert.equal(e.requests.filter(r=>r.body).length,0);
});
