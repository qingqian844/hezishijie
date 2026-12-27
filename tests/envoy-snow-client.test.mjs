import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import {createStore} from '../server/store.mjs';
import counter from './helpers/scene-counter.cjs';

const start=Date.parse('2026-12-27T00:00:00+08:00'),end=Date.parse('2027-01-17T00:00:00+08:00');
const caption='免费领雪娃娃车';
const text=ui=>ui.elements.filter(e=>e.isConnected).map(e=>e.textContent).join(' ');
const post=ui=>structuredClone(ui.requests.at(-1).body);
const fail=async(ui,err)=>{ui.pending.shift().reject(err);await new Promise(resolve=>setImmediate(resolve));};

function setup(t,time=start){
  let actor;
  const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=>'7643210',
    getLiveActor:(a,c)=>actor?.account===a&&actor.sessionId===c?.sessionId?actor:null});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'雪地快车',passwordHash:'scrypt$test-snow'});
  const ctx=store.createSession(account);
  const visit=(scene,server=1)=>{
    actor={account,scene,server,sessionId:ctx.sessionId};
    return store.savePosition(account,{scene,server,visitOwner:''});
  };
  visit('1');
  const profile=()=>store.getProfile(account);
  const trial=()=>store.getStationTrial(account,ctx);
  const activate=()=>{
    for(const action of ['start','claim']){
      const {ticket,windowStart}=trial().station;
      store.stationTrialAction(account,{action,ticket,windowStart,confirmed:true,requestId:randomUUID()},ctx);
    }
  };
  const read=()=>store.getEnvoy(account,ctx);
  const open=async(hash='#snow',data=read(),initial=profile())=>{
    const ui=counter('envoy',initial.scene,hash,{},initial);
    assert.equal(ui.requests[0].url,'/api/envoy');assert.equal(ui.requests[0].method,'GET');
    await ui.reply(data);return ui;
  };
  return {open,visit,trial,read,activate,profile,at:n=>time=n,send:b=>store.envoyAction(account,b,ctx)};
}

function confirm(ui){
  const btn=ui.btn(caption);assert.ok(btn,text(ui));btn.click();btn.click();
  const yes=ui.btn('确定');assert.ok(yes);yes.click();yes.click();
  const req=ui.requests.at(-1);
  assert.equal(req.url,'/api/envoy/action');assert.equal(req.method,'POST');
  assert.equal(req.adoptProfile,false);return post(ui);
}

test('一月礼包 · 车站体验券和原三个月份独立，城东只指路，密使体验亦须手动确认',async t=>{
  const g=setup(t),locked=await g.open();
  assert.ok(!locked.btn(caption));assert.match(text(locked),/需要有效密使资格/);
  locked.btn('查看车站体验券').click();assert.equal(locked.messages[0].destination,'stationTrial');
  assert.equal(locked.requests.length,1);
  const station=counter('station-trial','1','',{performance:{now:()=>0},setTimeout:()=>{}},g.profile());
  await station.reply(g.trial());
  for(const label of ['十一月礼包','十二月礼包','密使超能力'])assert.ok(station.btn(label));
  station.btn('一月礼包').click();
  assert.equal(station.messages[0].rule,'stationTrial');assert.equal(station.messages[0].destination,'snow');
  assert.equal(station.requests.length,1);
  g.activate();g.visit('4',7);
  const east=await g.open('');
  east.btn('一月礼包').click();assert.ok(!east.btn(caption));east.btn('去中央车站').click();
  assert.deepEqual(structuredClone(east.messages[0]),{type:'box-world:journey-go',rule:'envoy',
    destination:'snow',target:{server:7,scene:'4',account:g.profile().account}});
  assert.equal(east.requests.length,1);
  g.visit('1',7);
  const ui=await g.open('#cherub'),dec=ui.btn('领取爱神之子');
  ui.btn('一月礼包').click();dec.click();assert.ok(!ui.btn('确定'));
  const old=ui.btn(caption);ui.btn('密使最新礼包').click();old.click();
  assert.ok(ui.btn('领取爱神之子'));assert.ok(ui.btn('八月赠帽'));assert.ok(ui.btn('十一月礼包'));
  ui.btn('一月礼包').click();
  assert.match(text(ui),/初级驾驶证/);assert.match(text(ui),/可乐飞船/);assert.match(text(ui),/小车美容器/);
  assert.match(text(ui),/有效密使含体验/);assert.match(text(ui),/不自动上车/);
  ui.btn(caption).click();assert.equal(ui.btn('再想想').focused,true);assert.match(text(ui),/不扣盒币或盒晶/);
  const stale=ui.btn('确定');ui.btn('再想想').click();stale.click();
  ui.btn(caption).click();ui.events.keydown({key:'Escape',preventDefault(){}});
  assert.equal(ui.requests.length,1);assert.equal(g.read().envoy.snow.claim,null);
  const before=g.profile(),{week,snow}=g.read().envoy,body=confirm(ui);
  assert.deepEqual(body,{action:'snow',season:2027,week,ticket:snow.ticket,confirmed:true,requestId:body.requestId});
  assert.equal(ui.requests.length,2);
  await ui.reply(g.send(body));
  assert.equal(ui.adopted.length,1,text(ui));assert.match(text(ui),/免费领取成功/);assert.ok(!ui.btn(caption));
  assert.equal(ui.owner.coins,before.coins);assert.deepEqual(ui.owner.outfit,before.outfit);
  assert.deepEqual(ui.owner.inventory,{...before.inventory,transports:[...before.inventory.transports,['40029','雪娃娃车',0,'Infinity']]});
  ui.btn('密使最新礼包').click();assert.ok(ui.btn('领取周薪'));assert.ok(ui.btn('领取爱神之子'));
  ui.btn('一月礼包').click();assert.match(text(ui),/领取记录/);assert.equal(ui.requests.length,2);
});

test('一月礼包 · 北京时间跨年开关、体验过期、背包已有含旧帽栏和寄售都不显示领取',async t=>{
  const g=setup(t,start-1);g.activate();
  const wait=await g.open();assert.ok(!wait.btn(caption));assert.ok(!wait.btn('查看车站体验券'));
  assert.match(text(wait),/2026 年 12 月 27 日至 2027 年 1 月 16 日/);
  g.at(start);wait.btn('刷新一月礼包').click();await wait.reply(g.read());assert.ok(wait.btn(caption));
  for(const bag of ['caps','transports','listed']){
    const data=g.read(),v=data.envoy.snow;
    if(bag==='listed')v.listed=true;
    else {v.owned=true;data.profile.inventory[bag].push([40029,'雪娃娃车',0,'Infinity']);}
    v.available=false;
    const ui=await g.open('#snow',data);assert.ok(!ui.btn(caption));
    assert.match(text(ui),bag==='listed'?/正在寄售/:/已有雪娃娃车/);
  }
  const old=g.read();delete old.envoy.snow;
  const prior=await g.open('#witch',old);assert.ok(prior.btn('领取女巫套装'));assert.ok(!prior.btn('一月礼包'));
  const missing=await g.open('#snow',old);assert.ok(!missing.btn(caption));assert.ok(!missing.btn('免费领帽'));
  assert.match(text(missing),/没读到一月礼包/);missing.btn('密使最新礼包').click();assert.ok(missing.btn('免费领帽'));
  g.at(g.read().envoy.expiresAt);const expired=await g.open();assert.ok(!expired.btn(caption));
  assert.ok(expired.btn('查看车站体验券'));
  const tail=setup(t,end-1);tail.activate();
  const last=await tail.open(),request=confirm(last);tail.at(end);
  assert.throws(()=>tail.send(request),{code:'ENVOY_SEASON'});
  await fail(last,Object.assign(Error('本期已结束'),{status:409}));
  assert.ok(!last.btn('核对收据'));last.btn('刷新').click();await last.reply(tail.read());
  assert.ok(!last.btn(caption));assert.match(text(last),/2027 年 12 月 27 日至 2028 年 1 月 16 日/);
  assert.equal(tail.read().envoy.snow.claim,null);assert.equal(last.requests.filter(v=>v.method==='POST').length,1);
});

test('一月礼包 · 未成交的丢单只查不补发，成交后原单可跨周和体验到期查回',async t=>{
  const g=setup(t);g.activate();
  const ui=await g.open(),miss=confirm(ui);
  await fail(ui,Error('连接中断'));
  assert.match(text(ui),/核对只查原单/);
  const old=ui.btn('核对收据');old.click();old.click();
  assert.deepEqual(post(ui),{...miss,check:true});assert.equal(ui.requests.length,3);
  assert.throws(()=>g.send(post(ui)),{code:'ENVOY_MISSING'});
  await fail(ui,Object.assign(Error('暂未查到原单'),{status:409}));
  assert.equal(g.read().envoy.snow.claim,null);ui.btn('刷新').click();await ui.reply(g.read());
  assert.ok(ui.btn(caption));assert.equal(ui.requests.length,4);
  const body=confirm(ui);assert.notEqual(body.requestId,miss.requestId);
  const ok=g.send(body);await fail(ui,Error('连接中断'));
  Object.assign(ui.owner,structuredClone(ok.profile));ui.events['box:profile']();
  assert.equal(ui.requests.length,5);assert.ok(!ui.btn(caption));
  g.at(end);ui.btn('核对收据').click();assert.deepEqual(post(ui),{...body,check:true});
  const checked=g.send(post(ui));assert.ok(checked.replayed);assert.equal(checked.envoy.expiresAt,null);
  await ui.reply(checked);assert.equal(ui.adopted.length,1,text(ui));assert.match(text(ui),/领取记录/);
  assert.ok(text(ui).includes(body.requestId.slice(-8)));assert.ok(!ui.btn(caption));
  assert.deepEqual(g.profile().inventory.transports,[['40029','雪娃娃车',0,'Infinity']]);
});

test('一月礼包 · 离场、换站和换人不接迟到回包，重开按本人永久收据同步，售出后仍可查',async t=>{
  const g=setup(t);g.activate();const before=g.profile();
  const ui=await g.open(),body=confirm(ui),ok=g.send(body);
  ui.root.BoxSceneCounter.close();assert.ok(ui.requests.at(-1).signal.aborted);
  await ui.reply(ok);assert.equal(ui.adopted.length,0);
  const resumed=await g.open('#snow',g.read(),before);
  assert.equal(resumed.adopted.length,1);assert.equal(resumed.requests.length,1);
  assert.deepEqual(resumed.owner.inventory,g.profile().inventory);
  assert.match(text(resumed),/领取记录/);assert.ok(!resumed.btn(caption));
  g.at(end);g.visit('1',8);const next=await g.open();
  assert.match(text(next),/第 1 站/);assert.ok(!next.btn(caption));assert.equal(next.requests.length,1);
  const sold=g.read();sold.profile.inventory.transports=[];sold.envoy.snow.owned=false;
  const later=await g.open('#snow',sold,sold.profile);
  assert.match(text(later),/当前未持有/);assert.ok(!later.btn(caption));
  for(const field of [{account:'7334298'},{server:3},{scene:'4'}]){
    const stale=counter('envoy','1','#snow',{},g.profile());
    Object.assign(stale.owner,field);stale.events['box:profile']();
    await stale.reply(g.read());
    assert.equal(stale.adopted.length,0);assert.ok(!stale.btn(caption));
    assert.equal(stale.messages[0].type,'box-world-close-game');
  }
});

test('一月礼包 · 拒错期、错单、错物、异常扣款、直接穿戴及核单冒作首领',async t=>{
  const g=setup(t);g.activate();
  for(const change of [v=>v.season++,v=>v.startsAt--,v=>v.endsAt++,v=>v.ticket='bad',
    v=>v.owned=true,v=>v.listed=true,v=>v.available=false]){
    const bad=g.read();change(bad.envoy.snow);const ui=await g.open('#snow',bad);
    assert.ok(!ui.btn(caption));assert.ok(ui.btn('刷新'));assert.equal(ui.adopted.length,0);
  }
  const pending=await g.open(),req=confirm(pending),ok=g.send(req);
  const bad=structuredClone(ok);bad.profile.coins++;await pending.reply(bad);
  assert.equal(pending.adopted.length,0);
  for(const change of [v=>v.receipt.week++,v=>v.receipt.id='x',v=>v.receipt.scene='4',
    v=>v.receipt.requestId=randomUUID(),v=>v.receipt.itemId='10355',v=>v.receipt.name='雪人车',
    v=>v.receipt.server=2,v=>v.receipt.ticket='a'.repeat(32),v=>v.receipt.season++,
    v=>v.receipt.claimedAt++,v=>v.envoy.snow.claim={...v.receipt,id:randomUUID()},
    v=>v.replayed=false]){
    pending.btn('核对收据').click();assert.deepEqual(post(pending),{...req,check:true});
    const response=g.send(post(pending));change(response);await pending.reply(response);
    assert.equal(pending.adopted.length,0);assert.ok(pending.btn('核对收据'),text(pending));
  }
  pending.btn('核对收据').click();await pending.reply(g.send(post(pending)));assert.equal(pending.adopted.length,1);
  for(const change of [v=>v.profile.outfit.hat='40029',v=>v.profile.inventory.transports[0][3]=900,
    v=>v.profile.inventory.transports.push(v.profile.inventory.transports[0])]){
    const player=setup(t);player.activate();const ui=await player.open(),response=player.send(confirm(ui));
    change(response);await ui.reply(response);assert.equal(ui.adopted.length,0);assert.ok(ui.btn('核对收据'));
  }
});

test('一月礼包 · 无关礼包丢单仍沿用原体，四个月份可切换，沿用商城雪娃娃车图',async t=>{
  const g=setup(t);g.activate();
  const ui=await g.open('#witch');ui.btn('领取女巫套装').click();ui.btn('确定').click();
  const body=post(ui);await fail(ui,Error('网络暂时不可用'));ui.btn('核对收据').click();
  assert.deepEqual(post(ui),body);await ui.reply(g.send(post(ui)));assert.ok(ui.btn('去背包试戴'));
  ui.btn('领取周薪').click();ui.btn('确定').click();
  const wage=g.send(post(ui));await ui.reply(wage);
  ui.btn('一月礼包').click();const snow=confirm(ui);
  assert.equal(snow.ticket,wage.envoy.snow.ticket);await ui.reply(g.send(snow));
  assert.match(text(ui),/免费领取成功/);assert.equal(ui.owner.coins,wage.profile.coins);
  ui.btn('返回场景').click();
  assert.equal(ui.messages[0].type,'box-world-close-game');
  const base=new URL('../public/legacy/canvas/envoy/',import.meta.url);
  const css=fs.readFileSync(new URL('envoy.css',base),'utf8');
  assert.ok(fs.existsSync(new URL('../mall/assets/wear/transport/40029-v1.png',base)));
  assert.match(css,/40029-v1\.png/);assert.match(css,/\.snow-action[^{]+\{min-height:44px/);
  assert.match(css,/\.months:has\(\.snow-tab\)\{display:grid;grid-template-columns:1fr 1fr/);
});
