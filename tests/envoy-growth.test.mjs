import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

const day=86400000;
function setup(t,options){
  const g=sceneActivity(t,options),{store,player}=g;
  const a=player('盒子小舟','4'),b=player('树叶','4');
  const read=(p=a)=>store.getEnvoy(p.account,p.context);
  const points=(p=a)=>read(p).envoy.growth;
  const sign=(p=a)=>store.recordOnlinePresence(p.account,true);
  const calendar=(p=a)=>{
    p.visit('4');
    const {trial:{day,slot,ticket}}=store.getDreamTrial(p.account,p.context);
    return store.dreamTrialAction(p.account,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},p.context);
  };
  const station=()=>{
    a.visit('1');
    const enter=action=>{
      const {station:{ticket,windowStart}}=store.getStationTrial(a.account,a.context);
      return store.stationTrialAction(a.account,{action,requestId:randomUUID(),ticket,windowStart,confirmed:true},a.context);
    };
    enter('start');
    return enter('claim');
  };
  return {...g,a,b,read,points,sign,calendar,station};
}

test('密使积分 · 领取前不累积，满二十四小时加三分，过期日登录按首次在线时刻判断',t=>{
  const {a,b,read,points,sign,calendar,tick,now,store}=setup(t);
  sign();sign(b);tick(day);sign();sign(b);
  assert.equal(points().total,0);
  const {receipt}=calendar();const t0=now();
  assert.equal(receipt.from,t0);assert.equal(points().nextAt,t0+day);
  const revision=a.profile().revision;
  for(let i=0;i<3;i++){
    sign();assert.equal(points().total,2);
    assert.equal(points().recent.at(-1).login,2);
  }
  tick(day-1);assert.equal(points().days,0);
  sign();assert.equal(points().total,4);
  tick(1);sign();assert.equal(read().envoy.expiresAt,null);
  assert.deepEqual(points().recent.slice(-2).map(r=>[r.login,r.base]),[[2,0],[2,3]]);
  assert.equal(points().total,7);assert.equal(points().nextAt,null);
  tick(day);sign();sign();assert.equal(points().total,8);
  assert.equal(points().expiredLogins,1);assert.equal(points().activeLogins,2);
  assert.equal(a.profile().revision,revision);assert.equal(points(b).total,0);
  assert.equal(store.getBoxCrystals(a.account).boxCrystals.balance,0);
});

test('密使积分 · 北京零点跨年，未满一天不发成长，到期那一刻才登录只得一分',t=>{
  const {points,sign,calendar,tick,now}=setup(t);
  tick(Date.parse('2026-12-31T15:59:59.999Z')-now());
  sign();calendar();
  tick(1);assert.equal(points().recent.at(-1).day,Date.parse('2026-12-31T16:00:00Z'));
  assert.equal(points().recent.at(-2).login,2);assert.equal(points().total,2);
  tick(day-1);assert.equal(points().total,5);sign();
  assert.equal(points().recent.at(-1).base,3);assert.equal(points().recent.at(-1).login,1);
  assert.equal(points().total,6);assert.equal(points().expiredLogins,1);
});

test('密使积分 · 车站和城东同刻开始，后续体验连续合并，离线十天无额外登录分，重启保留',t=>{
  const {a,points,read,sign,calendar,station,tick,now,filename,actors}=setup(t);
  const first=now();sign();station();calendar();
  assert.equal(points().total,2);
  tick(day);sign();calendar();assert.equal(points().total,7);
  tick(day);sign();calendar();assert.equal(points().total,12);
  assert.equal(read().envoy.expiresAt,first+10*day);assert.equal(points().nextAt,first+3*day);
  tick(10*day);const result=points();
  assert.equal(result.days,10);assert.equal(result.total,36);assert.equal(result.nextAt,null);
  assert.deepEqual(result.recent.map(r=>r.base),[3,3,3,3,3,0,0]);
  assert.ok(result.recent.every(r=>r.login===0));
  const boot=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    assert.deepEqual(boot.getEnvoy(a.account,a.context).envoy.growth,result);
    boot.recordOnlinePresence(a.account);assert.equal(points().total,37);
  }finally{boot.close();}
});

test('密使积分 · 体验空档不计时，当天先过期再开通按两分覆盖一分，只看证实的上线日',t=>{
  const {points,sign,calendar,station,tick,now}=setup(t);
  calendar();assert.equal(points().total,0);
  tick(day*5);sign();assert.equal(points().total,4);
  tick(5);station();assert.equal(points().total,5);
  assert.equal(points().expiredLogins,0);assert.equal(points().activeLogins,1);
  assert.equal(points().nextAt,now()+day);
  tick(3*day);assert.equal(points().total,14);
  assert.equal(points().days,4);
  assert.deepEqual(points().recent.map(r=>r.base),[0,0,0,0,3,3,3]);
});

test('密使积分 · 只读本人，跨站台不重计，维护和周薪重试均不改分',async t=>{
  let paused=false;
  const g=setup(t,{isDeploymentDraining:()=>paused}),{a,b,sign,calendar,points,actors,db}=g;
  const request=await activityApi(t,g);
  sign();calendar();sign(b);
  const read=()=>request(a,'envoy');
  const {envoy}=await read();assert.equal(envoy.growth.total,2);
  const {week,ticket}=envoy;
  const req={action:'wage',week,ticket,requestId:randomUUID(),confirmed:true};
  assert.equal((await request(a,'envoy/action',{...req,total:100})).code,'ENVOY_FORM');
  assert.equal((await request(a,'envoy/action',{...req,action:'points'})).code,'ENVOY_FORM');
  assert.equal((await request(a,'envoy?account='+b.account)).status,400);
  paused=true;
  assert.equal((await request(a,'envoy/action',req)).code,'ENVOY_PAUSE');
  assert.deepEqual((await read()).envoy.growth,envoy.growth);
  paused=false;
  const concurrent=await Promise.all([request(a,'envoy/action',req),request(a,'envoy/action',req)]);
  assert.deepEqual(concurrent.map(r=>r.replayed).sort(),[false,true]);
  assert.ok(concurrent.every(r=>r.envoy.growth.total===2&&r.profile.coins===8000));
  a.visit('1',2);sign();assert.deepEqual(points(),envoy.growth);
  assert.equal((await request(b,'envoy')).envoy.growth.total,0);
  const rows=()=>db.prepare('SELECT * FROM online_gift_days ORDER BY account,day').all();
  const before=rows();await read();await read();
  assert.deepEqual(rows(),before);
  actors.delete(a.account);assert.equal((await read()).code,'ENVOY_ROOM');
});

test('密使积分 · 入口、刷新和返回只读，合计或日期错误不显示，离场后不接收迟到的明细',async t=>{
  const {a,sign,calendar,read,tick}=setup(t);sign();calendar();
  const panel=()=>counter('envoy','4','',{},a.profile());
  const ui=panel();await ui.reply(read());ui.btn('密使积分').click();
  assert.ok(ui.btn('刷新积分'));assert.equal(ui.btn('领取周薪'),undefined);
  assert.equal(ui.requests.length,1);
  ui.btn('刷新积分').click();tick(day);sign();await ui.reply(read());
  assert.equal(ui.requests.length,2);assert.equal(ui.requests[1].body,undefined);
  const score=()=>ui.elements.find(e=>e.isConnected&&e.className==='score')?.textContent;
  assert.equal(score(),'6 分');ui.btn('密使最新礼包').click();
  assert.equal(ui.btn('领取周薪').disabled,true);
  ui.btn('密使积分').click();ui.btn('刷新积分').click();
  ui.root.parent.BoxScenes.current='1';await ui.reply(read());
  assert.equal(ui.btn('刷新积分'),undefined);
  for(const tamper of [
    g=>g.total++,g=>g.days--,g=>g.recent.reverse(),g=>g.recent.pop(),
    g=>g.recent.at(-1).login=2,g=>g.recent.at(-1).base=1,g=>g.expiredLogins=-1
  ]){
    const x=panel(),data=read();tamper(data.envoy.growth);await x.reply(data);
    assert.equal(x.btn('密使积分'),undefined);assert.equal(x.adopted.length,0);
  }
});
