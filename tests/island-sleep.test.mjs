import test from 'node:test';
import assert from 'node:assert/strict';
import {liveStation} from './helpers/live-station.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {wearingAvatar} from '../server/island-sleep.mjs';

function fixture(t){
  const x=sceneActivity(t),{store,db,actors}=x;
  const a=x.player('石头桥','dinosaur'),b=x.player('红木舟','dinosaur');
  const still=(u=a)=>{actors.get(u.account).still={};};
  still();still(b);
  const start=(u=a)=>store.claimGift(u.account,'avatar',u.context);
  const order=(ticket,action='finish')=>({action,ticket});
  const act=(ticket,action,u=a)=>store.sleepAction(u.account,order(ticket,action),u.context);
  const count=()=>db.prepare('SELECT COUNT(*) n FROM island_sleep_receipts').get().n;
  return {...x,a,b,start,still,act,count,order};
}

test('沉睡器 · 一分钟内重开不重置，刚好到点才变身，失败整笔回滚，重试不重复换帽',t=>{
  const {a,db,start,act,count,tick,now,store,filename}=fixture(t);
  const before=a.profile(),{sleep}=start(),{ticket}=sleep;
  assert.equal(sleep.startedAt,now());assert.equal(sleep.readyAt-now(),60000);
  tick(59999);assert.equal(start().sleep.ticket,ticket);
  assert.throws(()=>act(ticket),{code:'SLEEP_WAIT'});
  assert.equal(count(),0);assert.deepEqual(a.profile(),before);
  tick();
  db.exec("CREATE TRIGGER reject_sleep BEFORE INSERT ON island_sleep_receipts BEGIN SELECT RAISE(ABORT,'stop'); END;");
  assert.throws(()=>act(ticket),/stop/);assert.equal(count(),0);assert.deepEqual(a.profile(),before);
  db.exec('DROP TRIGGER reject_sleep');
  const result=act(ticket);
  assert.equal(result.replayed,false);assert.equal(result.receipt.completedAt-sleep.startedAt,60000);
  assert.equal(result.receipt.alreadyOwned,false);
  assert.equal(wearingAvatar(result.profile),true);
  assert.deepEqual(result.profile.inventory.caps,[['zztest','阿凡达帽',0,'Infinity']]);
  assert.equal(a.profile().coins,before.coins);assert.equal(count(),1);
  assert.throws(()=>start(),{code:'SLEEP_WORN'});
  assert.throws(()=>act(ticket,'cancel'),{code:'SLEEP_DONE'});
  store.updateProfile(a.account,{outfit:{hat:'default'}});
  const reader=createStore({filename,now});
  try{
    const retry=reader.sleepAction(a.account,{ticket,action:'finish'},a.context);
    assert.equal(retry.replayed,true);assert.deepEqual(retry.receipt,result.receipt);
    assert.equal(retry.profile.outfit.hat,'default');
    assert.equal(retry.profile.inventory.caps.length,1);
  }finally{reader.close();}
});

test('沉睡器 · 取消、走动、离场重返、换站、掉线和超时后不能继续上次变身',t=>{
  const {a,b,store,actors,start,still,act,tick,count}=fixture(t);
  const t1=start().sleep.ticket;
  tick(10000);assert.equal(act(t1,'cancel').cancelled,true);
  const t2=start().sleep.ticket;
  assert.notEqual(t2,t1);assert.throws(()=>act(t1),{code:'SLEEP_STOP'});
  assert.throws(()=>act(t2,'finish',b),{code:'SLEEP_STOP'});
  assert.throws(()=>store.claimGift(a.account,'avatar',b.context),{code:'SLEEP_ROOM'});
  actors.get(a.account).moving=true;assert.throws(()=>start(),{code:'SLEEP_MOVE'});
  actors.get(a.account).moving=false;still();tick(60000);
  assert.throws(()=>act(t2),{code:'SLEEP_STOP'});
  for(const server of [1,2]){
    const before=start().sleep.ticket;
    a.visit('beach');assert.throws(()=>start(),{code:'CLAIM_SCENE_REQUIRED'});
    a.visit('dinosaur',server);still();tick(60000);
    assert.throws(()=>act(before),{code:'SLEEP_STOP'});
  }
  const last=start().sleep.ticket;
  tick(360000);assert.throws(()=>act(last),{code:'SLEEP_CHANGED'});
  const lost=start().sleep.ticket;actors.delete(a.account);
  assert.throws(()=>act(lost),{code:'SLEEP_ROOM'});
  assert.equal(a.profile().outfit.hat,'default');assert.equal(a.profile().inventory.caps.length,0);assert.equal(count(),0);
});

test('沉睡器 · 保留旧编号与旧名称，换装后不擅自换回；通过本人确认才结算',async t=>{
  const g=fixture(t),{a,b,db,store,tick,order,count}=g;
  const old=['10110','海岛旧帽',0,'Infinity'];
  const p=a.profile();p.inventory.caps.push(old);
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  const post=await activityApi(t,g),claim=u=>post(u,'claims',{claim:'avatar'});
  const finish=(u,body)=>post(u,'claims/avatar',body);
  assert.equal((await claim(null)).status,401);
  assert.equal((await post(a,'claims',{claim:'avatar',readyAt:1})).status,400);
  const first=await claim(a);assert.equal(first.status,200);assert.equal(first.profile.outfit.hat,'default');
  const body=order(first.sleep.ticket);
  assert.equal((await finish(null,body)).status,401);
  for(const change of [{action:'wear'},{readyAt:0},{account:b.account},{server:1},{hat:'zztest'},{ticket:12}])
    assert.equal((await finish(a,{...body,...change})).code,'SLEEP_FORM');
  assert.equal((await finish(b,body)).code,'SLEEP_STOP');
  store.updateProfile(a.account,{outfit:{hat:'10110'}});
  tick(60000);
  assert.equal((await finish(a,body)).code,'SLEEP_CHANGED');
  assert.equal(count(),0);store.updateProfile(a.account,{outfit:{hat:'default'}});
  const fresh=order((await claim(a)).sleep.ticket);tick(60000);
  const pair=await Promise.all([finish(a,fresh),finish(a,fresh)]);
  assert.equal(pair.filter(x=>x.replayed).length,1);
  assert.deepEqual(pair[0].receipt,pair[1].receipt);
  assert.equal(pair[0].receipt.alreadyOwned,true);
  assert.equal(a.profile().outfit.hat,'10110');assert.equal(wearingAvatar(a.profile()),true);
  assert.deepEqual(a.profile().inventory.caps,[old]);assert.equal(count(),1);
  assert.equal(wearingAvatar({outfit:{hat:'zztest'},inventory:{caps:[old]}}),false);
});

test('沉睡器 · 真实房间移动后原计时作废，完成只广播变身，丛林入口复核且不拦龙嘴回程',async t=>{
  const {actor,setTime,now}=await liveStation(t);
  const a=await actor('睡莲','dinosaur'),b=await actor('清风','dinosaur');
  const enter=scene=>a.send({type:'join',scene,server:1});
  const mine=p=>p.player?.account===a.account;
  const start=()=>a.request('claims',{claim:'avatar'});
  const finish=(ticket,status)=>a.request('claims/avatar',{action:'finish',ticket},status);
  enter('forest');
  const no=await a.wait('error',p=>p.code==='forest');
  assert.equal(no.requested.scene,'forest');assert.equal(no.resume,'dinosaur');
  const {sleep:first}=await start(),{x,y}=a.arrival.self;
  a.send({type:'move',x:x+4,y,direction:1,moving:false,requestId:'sleep_move_1'});
  await a.wait('movement-saved',p=>p.requestId==='sleep_move_1');
  setTime(now()+60000);
  assert.equal((await finish(first.ticket,409)).code,'SLEEP_STOP');
  const {sleep}=await start();
  assert.notEqual(first.ticket,sleep.ticket);
  assert.equal(b.log.filter(p=>p.type==='profile'&&mine(p)).length,0);
  setTime(sleep.readyAt);
  const r=await finish(sleep.ticket);
  assert.equal(r.replayed,false);assert.equal(r.profile.outfit.hat,'zztest');
  const {player}=await b.wait('profile',p=>mine(p)&&p.player.hat==='zztest');
  for(const k of ['still','startedAt','readyAt','sleep','receipt','ticket','inventory'])
    assert.equal(Object.hasOwn(player,k),false,k);
  const mark=b.log.length;
  assert.equal((await finish(sleep.ticket)).replayed,true);
  enter('forest');await a.wait('presence',p=>p.self.scene==='forest');
  await b.wait('left',p=>p.account===a.account,mark);
  assert.equal(b.log.slice(mark).some(p=>p.type==='profile'&&mine(p)),false);
  await a.request('profile',{outfit:{hat:'default'}});
  enter('mouth');await a.wait('presence',p=>p.self.scene==='mouth');
  const next=a.log.length;
  enter('forest');
  assert.equal((await a.wait('presence',p=>p.self.scene==='forest',next)).self.hat,'default');
});

test('沉睡器 · 旧丛林存档可以原地重连，回岛后重新进林需先变身',async t=>{
  const {actor}=await liveStation(t);
  const a=await actor('树梢','forest');
  assert.equal(a.arrival.self.hat,'default');
  a.send({type:'join',scene:'dinosaur',server:1});await a.wait('presence',p=>p.self.scene==='dinosaur');
  a.send({type:'join',scene:'forest',server:1});
  assert.equal((await a.wait('error',p=>p.code==='forest')).resume,'dinosaur');
});
