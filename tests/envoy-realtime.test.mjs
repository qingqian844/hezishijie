import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {liveStation as fixture} from './helpers/live-station.mjs';

function appearance(player,active){
  assert.equal(player.redName,active?true:undefined);
  for(const field of ['envoy','activeTrial','expiresAt','redNameUntil','growth','inventory','coins','trialPeriods','wage'])
    assert.equal(Object.hasOwn(player,field),false,field);
}

test('密使红名 · 车站领取后只在本房间改变盒名，原单重发不广播，到期静止也会复原',async t=>{
  const {actor,setTime,store}=await fixture(t);
  const a=await actor('红色纸伞','1'),b=await actor('月季','1'),c=await actor('蓝天','4');
  appearance(a.arrival.self,false);appearance(b.arrival.players[0],false);
  const mine=p=>p.player?.account===a.account;
  b.send({type:'profile',redName:true});
  appearance((await a.wait('profile',p=>p.player?.account===b.account)).player,false);
  const {station}=await a.request('station-trial');
  const body={action:'claim',ticket:station.ticket,windowStart:station.windowStart,confirmed:true,requestId:randomUUID()};
  const result=await a.request('station-trial/action',body);
  assert.equal(result.replayed,false);
  for(const u of [a,b])appearance((await u.wait('profile',mine)).player,true);
  const mark=b.log.length;
  assert.equal((await a.request('station-trial/action',body)).replayed,true);
  const d=await actor('落日','1');
  appearance(d.arrival.players.find(p=>p.account===a.account),true);
  appearance(d.arrival.players.find(p=>p.account===b.account),false);
  a.send({type:'action',kind:'sit',direction:3});
  await b.wait('action',p=>p.account===a.account,mark);
  assert.equal(b.log.slice(mark).filter(p=>p.type==='profile'&&mine(p)).length,0);
  setTime(result.receipt.expiresAt);
  for(const u of [a,b,d]){
    const {player}=await u.wait('profile',p=>mine(p)&&p.player.redName===undefined);
    appearance(player,false);assert.equal(player.pose.kind,'sit');
  }
  assert.equal(c.log.some(mine),false);
  const profile=store.getProfile(a.account);
  assert.equal(Object.hasOwn(profile,'redName'),false);
  assert.equal(Object.hasOwn(profile,'redNameUntil'),false);
});

test('密使红名 · 城东续领延长外观，第一次到期时不回黑，站台隔离并能重读',async t=>{
  const {actor,setTime}=await fixture(t);
  const a=await actor('青青河草','4'),b=await actor('葡萄树','4');
  async function claim(){
    const {trial:{day,slot,ticket}}=await a.request('dream-trial');
    const body={action:'claim',ticket,day,slot,requestId:randomUUID(),confirmed:true};
    const from=b.log.length;
    const r=await a.request('dream-trial/action',body);
    appearance((await b.wait('profile',p=>p.player.account===a.account,from)).player,true);
    return r.receipt;
  }
  const one=await claim();setTime(one.expiresAt-1);
  const two=await claim();
  assert.equal(two.from,one.expiresAt);
  setTime(one.expiresAt);
  const mark=a.log.length;
  a.send({type:'join',scene:'4',server:1});
  appearance((await a.wait('presence',()=>true,mark)).self,true);
  b.send({type:'join',scene:'4',server:2});
  const other=await b.wait('presence',p=>p.self.server===2);
  assert.equal(other.players.length,0);
  const away=b.log.length;
  setTime(two.expiresAt);
  appearance((await a.wait('profile',p=>p.player.account===a.account&&!p.player.redName)).player,false);
  assert.equal(b.log.slice(away).some(p=>p.type==='profile'&&p.player.account===a.account),false);
});

test('密使灵哨 · 同场能看到佩戴和到期收回，收据和租期只给本人',async t=>{
  const {actor,setTime}=await fixture(t);
  const a=await actor('灵哨骑手','1'),b=await actor('白纸船','1');
  const {station}=await a.request('station-trial');
  const {receipt}=await a.request('station-trial/action',{
    action:'claim',ticket:station.ticket,windowStart:station.windowStart,confirmed:true,requestId:randomUUID()
  });
  for(const u of [a,b]){
    u.send({type:'join',server:1,scene:'mouth'});
    await u.wait('presence',p=>p.self.scene==='mouth');
  }
  const {envoy:{ticket,week}}=await a.request('envoy');
  await a.request('envoy/action',{action:'whistle',ticket,week,confirmed:true,requestId:randomUUID()});
  await a.request('profile',{outfit:{hat:'10190'}});
  const mine=p=>p.player?.account===a.account;
  const {player}=await b.wait('profile',p=>mine(p)&&p.player.hat==='10190');
  appearance(player,true);
  for(const field of ['receipt','whistle','heldUntil'])assert.equal(Object.hasOwn(player,field),false);
  const mark=b.log.length;
  setTime(receipt.expiresAt);
  appearance((await b.wait('profile',p=>mine(p)&&p.player.hat==='default',mark)).player,false);
});

test('隐身斗篷 · 本人换装，同场只见外观，新加入能看到，到期自动脱下',async t=>{
 const {actor,setTime}=await fixture(t);
 const a=await actor('紫丁香','1'),b=await actor('浅草','1');
 const {station}=await a.request('station-trial');
 const {receipt}=await a.request('station-trial/action',{
  action:'claim',ticket:station.ticket,windowStart:station.windowStart,confirmed:true,requestId:randomUUID()
 });
 const {envoy:{ticket,week}}=await a.request('envoy');
 await a.request('envoy/action',{action:'cloak',ticket,week,confirmed:true,requestId:randomUUID()});
 const mine=p=>p.player?.account===a.account;
 await a.request('profile',{outfit:{hat:'10080'}});
 const {player}=await b.wait('profile',p=>mine(p)&&p.player.hat==='10080');
 appearance(player,true);
 for(const field of ['receipt','cloak','whistle','heldUntil'])assert.equal(Object.hasOwn(player,field),false);
 const c=await actor('初夏','1');
 assert.equal(c.arrival.players.find(p=>p.account===a.account).hat,'10080');
 const mark=b.log.length;setTime(receipt.expiresAt);
 appearance((await b.wait('profile',p=>mine(p)&&p.player.hat==='default',mark)).player,false);
});
