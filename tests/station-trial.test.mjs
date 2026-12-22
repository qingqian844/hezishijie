import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import {createStore} from '../server/store.mjs';

const day=86400000,windowMs=600000,original=Date.parse('2027-07-07T08:00:00Z');
function setup(t,options={}){
  const g=sceneActivity(t,options),{store,player,db}=g;
  const a=player('木星车票','1'),b=player('月台灯','1');
  const read=(p=a)=>store.getStationTrial(p.account,p.context);
  const order=(action='claim',p=a)=>{
    const {station:{ticket,windowStart}}=read(p);
    return {action,requestId:randomUUID(),ticket,windowStart,confirmed:true};
  };
  const send=(body=order(),p=a)=>store.stationTrialAction(p.account,body,p.context);
  const start=()=>send(order('start'));
  const wages=()=>store.getEnvoy(a.account,a.context).envoy;
  const east=()=>store.getDreamTrial(a.account,a.context);
  const august=()=>{
    a.visit('4');const {trial:{day,slot,ticket}}=east();
    const r=store.dreamTrialAction(a.account,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},a.context);
    a.visit('1');return r;
  };
  const rows=()=>db.prepare('SELECT entry,detail FROM station_trials ORDER BY rowid').all();
  return {...g,a,b,read,order,send,start,wages,east,august,rows};
}

test('车站密使 · 7 月 7 日北京时间 16 点至 16 点 10 分，原场恰好十分钟，三天到期',t=>{
  const {tick,now,read,order,send,a,b,rows,wages}=setup(t);
  tick(original-1-now());assert.equal(read().station.mode,'ready');
  const waiting=order('start');tick(1);
  assert.throws(()=>send(waiting),{code:'STATION_TRIAL_OPEN'});
  assert.equal(read().station.mode,'original');assert.deepEqual(rows(),[]);
  assert.equal(read().station.windowEnd,original+windowMs);
  const second=order('claim',b);tick(windowMs-1);
  const result=send(),until=now()+3*day;
  assert.equal(result.receipt.expiresAt,until);assert.equal(result.receipt.mode,'original');
  assert.equal(result.station.claim.days,3);assert.equal(wages().available,true);tick(1);
  assert.equal(read(b).station.mode,'ready');assert.throws(()=>send(second,b),{code:'STATION_TRIAL_TIME'});
  assert.equal(read(b).station.claim,null);assert.equal(rows().length,1);
  tick(until-1-now());assert.equal(wages().expiresAt,until);
  tick(1);assert.equal(wages().expiresAt,null);assert.equal(read(a).station.mode,'claimed');
  assert.throws(()=>send(order('start')),{code:'STATION_TRIAL_TAKEN'});
  assert.equal(rows().length,1);
});

test('车站密使 · 只读不计时，跨日保留原场，错过重温当天不重开，时间和天数不能由客户端传入',t=>{
  const {tick,now,read,start,rows,order,send,wages}=setup(t);
  read();tick(2*day);assert.equal(read().station.mode,'ready');assert.deepEqual(rows(),[]);
  tick(Date.parse('2026-12-12T15:59:30Z')-now());
  const req=order('start');const open=send(req);assert.equal(open.station.mode,'replay');
  assert.equal(wages().available,false);tick(31000);
  assert.equal(read().station.windowStart,open.receipt.at);
  assert.equal(send(req).replayed,true);assert.throws(()=>start(),{code:'STATION_TRIAL_FORM'});
  const take=order();tick(windowMs-31000);
  assert.throws(()=>send(take),{code:'STATION_TRIAL_TIME'});
  assert.equal(read().station.mode,'ready');start();
  const next=order();
  for(const change of [{confirmed:false},{days:3},{expiresAt:now()},{action:'give'},{windowStart:null}]){
    assert.throws(()=>send({...next,...change}),{code:'STATION_TRIAL_FORM'});
  }
  assert.throws(()=>send(take),{code:'STATION_TRIAL_TIME'});tick(windowMs);
  const closed=read().station;assert.equal(closed.mode,'closed');
  assert.throws(()=>start(),{code:'STATION_TRIAL_OPEN'});
  tick(closed.retryAt-now());assert.equal(read().station.mode,'ready');
  assert.equal(wages().available,false);assert.equal(rows().length,2);
});

test('车站密使 · 同一存档多会话重试、换站、事务回滚和重启后都只发一张券',t=>{
  const {store,db,filename,now,actors,a,b,send,order,start,rows,read}=setup(t);
  const snapshot=a.profile();start();
  const first=order(),second=order(),before=rows();
  const other=store.createSession(a.account);
  assert.throws(()=>store.stationTrialAction(a.account,first,other),{code:'STATION_TRIAL_ROOM'});
  const live=actors.get(a.account);live.sessionId=other.sessionId;
  assert.throws(()=>store.stationTrialAction(a.account,first,other),{code:'STATION_TRIAL_STALE'});
  live.sessionId=a.context.sessionId;
  a.visit('1',2);assert.throws(()=>send(first),{code:'STATION_TRIAL_STALE'});
  a.visit('4');assert.throws(()=>send(first),{code:'STATION_TRIAL_ROOM'});
  a.visit('1');assert.deepEqual(rows(),before);
  db.exec("CREATE TRIGGER failPass BEFORE INSERT ON station_trials BEGIN SELECT RAISE(ABORT,'station rollback'); END");
  assert.throws(()=>send(first),/station rollback/);
  db.exec('DROP TRIGGER failPass');assert.deepEqual(rows(),before);assert.equal(read().station.claim,null);
  const got=send(first);assert.equal(got.replayed,false);
  assert.equal(a.profile().coins,snapshot.coins);assert.equal(read(b).station.expiresAt,null);
  assert.throws(()=>send(second),{code:'STATION_TRIAL_TAKEN'});
  assert.throws(()=>send({...first,windowStart:first.windowStart+1}),{code:'STATION_TRIAL_CONFLICT'});
  const boot=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    const again=boot.stationTrialAction(a.account,first,a.context);
    assert.equal(again.replayed,true);assert.deepEqual(again.receipt,got.receipt);
    assert.equal(boot.getEnvoy(a.account,a.context).envoy.expiresAt,got.receipt.expiresAt);
  }finally{boot.close();}
  assert.equal(rows().length,2);
});

test('车站密使 · 七月和八月同一毫秒先后领，不丢天数，不改变八月历，周薪只能领一次',async t=>{
  for(const julyFirst of [true,false]){
    const {a,now,tick,send,start,wages,august,store,read,east}=setup(t);
    const time=now();
    start();
    if(julyFirst){send();august();}else{august();send();}
    assert.equal(wages().expiresAt,time+4*day);
    const station=read().station;
    assert.equal(station.claim.from,time+(julyFirst?0:day));
    const {week,ticket}=wages();
    store.envoyAction(a.account,{action:'wage',week,ticket,confirmed:true,requestId:randomUUID()},a.context);
    assert.equal(wages().available,false);
    for(const n of [2,4]){tick(day);assert.equal(august().receipt.days,n);}
    assert.equal(wages().expiresAt,time+10*day);
    assert.equal(a.profile().coins,8000);
    a.visit('4');const page=counter('dream-trial','4','',{},a.profile());
    await page.reply(east());assert.ok(page.btn('密使最新礼包'));
    assert.equal(east().trial.claims.length,3);
    tick(time+10*day-now());assert.equal(wages().expiresAt,null);
    assert.equal(east().trial.active,false);
  }
});

test('车站密使 · 接口只接受在线车站本人，故障暂停时保留原收据',async t=>{
  let drain=false;
  const g=setup(t,{isDeploymentDraining:()=>drain}),{a,b,order,actors,rows}=g;
  const call=await activityApi(t,g);
  const get=p=>call(p,'station-trial'),post=(body,p=a)=>call(p,'station-trial/action',body);
  assert.equal((await get(null)).status,401);
  assert.equal((await call(a,'station-trial?owner=3')).status,400);
  const req=order('start');
  assert.equal((await call(a,'station-trial/action',req,'https://invalid.example')).status,403);
  assert.equal((await post(req,b)).code,'STATION_TRIAL_STALE');
  const live=actors.get(a.account);
  for(const [field,value] of [['server',2],['owner',b.account],['teamId',1]]){
    const old=live[field];live[field]=value;
    assert.equal((await get(a)).code,'STATION_TRIAL_ROOM');live[field]=old;
  }
  assert.deepEqual(rows(),[]);
  const r=await post(req);assert.equal(r.status,200);assert.equal(r.station.mode,'replay');
  const take=order();drain=true;
  assert.equal((await post(take)).code,'STATION_TRIAL_PAUSE');
  assert.equal((await post(req)).replayed,true);drain=false;
  const [one,two]=await Promise.all([post(take),post({...take,requestId:randomUUID()})]);
  assert.deepEqual([one.status,two.status].sort(),[200,409]);assert.equal(rows().length,2);
});

test('车站密使 · 从超能力前往车站，确认和取消不能重新计时，核对断线收据后可返回',async t=>{
  const {store,a,read,send,tick,wages}=setup(t);
  const home=counter('envoy','1','',{},a.profile());await home.reply(store.getEnvoy(a.account,a.context));
  home.btn('车站领三天').click();assert.equal(home.messages[0].destination,'stationTrial');
  assert.equal(home.messages[0].target.scene,'1');assert.equal(home.messages[0].rule,'envoy');
  let time=0;const timers=[];
  const ui=counter('station-trial','1','',{performance:{now:()=>time},setTimeout:f=>timers.push(f)},a.profile());
  await ui.reply(read());
  const start=ui.btn('开始十分钟重温');start.click();ui.btn('再想想').click();start.click();
  assert.equal(ui.requests.length,1);assert.equal(ui.btn('确定'),undefined);
  ui.btn('开始十分钟重温').click();ui.btn('确定').click();
  await ui.reply(send(ui.requests.at(-1).body));
  const clock=()=>ui.elements.find(e=>e.isConnected&&e.className==='digits').textContent;
  assert.equal(clock(),'10 : 00');ui.btn('免费领取三天').click();
  time+=61000;tick(61000);timers.shift()();ui.btn('再想想').click();
  assert.equal(clock(),'08 : 59');
  ui.btn('免费领取三天').click();const yes=ui.btn('确定');yes.click();yes.click();
  assert.equal(ui.requests.length,3);
  const req=ui.requests.at(-1).body;send(req);
  ui.pending.shift().reject(Error('断线'));await new Promise(resolve=>setImmediate(resolve));
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,req);
  await ui.reply(send(req));assert.match(ui.byId('hint').textContent,/原收据/);
  assert.equal(ui.btn('免费领取三天'),undefined);assert.equal(ui.adopted.length,0);
  ui.btn('密使超能力').click();
  assert.equal(ui.messages[0].destination,'envoy');assert.equal(ui.messages[0].rule,'stationTrial');
  assert.equal(wages().available,true);
});

test('车站密使 · 过整点自动更新说明，旧按钮、错误天数、别人的回包不能显示可领取或成功',async t=>{
  const {a,b,read,send,tick,now}=setup(t);
  tick(original-2000-now());
  const timers=[],fake={setTimeout:f=>timers.push(f)};
  const ui=counter('station-trial','1','',fake,a.profile());
  await ui.reply(read());const old=ui.btn('开始十分钟重温');
  tick(2000);timers.shift()();await ui.reply(read());old.click();
  assert.equal(ui.btn('确定'),undefined);ui.btn('免费领取三天').click();ui.btn('确定').click();
  const reply=send(ui.requests.at(-1).body);
  await ui.reply(reply);assert.ok(ui.btn('密使超能力'));
  for(const change of [{account:b.account},{windowStart:now()},{expiresAt:now()},{claim:{...reply.receipt,days:4}}]){
    const other=counter('station-trial','1','',fake,a.profile()),packet=read();
    Object.assign(packet.station,change);await other.reply(packet);
    assert.equal(other.btn('密使超能力'),undefined);assert.ok(other.btn('刷新'));
  }
});

test('车站密使 · 续在两次城东领取之间，精力按一个连续区间恢复，到期不跨空白补发',t=>{
  const {store,a,now,tick,send,start,august,read,wages}=setup(t),time=now();
  const energy=()=>store.getKunta(a.account).kunta.dojo;
  a.visit('midao');store.yinweiMissionAction(a.account,{action:'guard',missionId:1});
  store.kuntaAction(a.account,{action:'enroll',requestId:randomUUID(),expectedRevision:0},a.context);
  a.visit('1');start();const first=august();
  assert.equal(first.receipt.expiresAt,time+day);
  tick(179999);assert.equal(energy().energy,100);
  send();assert.equal(energy().nextEnergyAt,time+180000);tick(1);assert.equal(energy().energy,102);
  tick(day);assert.equal(august().receipt.from,time+4*day);
  assert.equal(read().station.expiresAt,time+6*day);assert.equal(energy().maxEnergy,200);
  tick(time+6*day-now());assert.equal(wages().expiresAt,null);assert.equal(energy().maxEnergy,100);
  const h=setup(t);h.august();h.tick(2*day);h.start();
  assert.equal(h.send().receipt.from,h.now());
  assert.equal(h.wages().expiresAt,h.now()+3*day);
});
