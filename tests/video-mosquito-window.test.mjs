import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './updated-site-http-integration-fixture.mjs';
import {ditchWindow,WORLD_BATTLE_RULES as R} from '../server/world-battle-catalog.mjs';

const minute=60000,hour=60*minute;
const begin=Date.parse('2026-10-19T15:00:00+08:00'),evening=begin+4*hour;
const set=(x,t)=>x.advance(t-x.now());
const get=(x,a)=>x.game.store.getWorldBattles(a.account).worldBattles;
const tick=x=>x.game.store.sweepWorldBattles({worldBattleAudience:x.game.realtime.worldBattleAudience});
const count=x=>x.db.prepare("SELECT count(*) n FROM world_battle_rooms WHERE kind='boss'").get().n;
const action=async(x,a,action,data={})=>{
  const response=await x.action(a,'world-battles',{action,...data});
  assert.equal(response.status,200,JSON.stringify(response.data).slice(0,180));
  return response.data;
};
async function player(x,name,server=1){
  const u=await x.user(name);
  await x.connect(u,'stonehenge',server);
  await action(x,u,'camp-choose',{camp:'konglong'});
  await u.channel.join('ditch',server);
  await action(x,u,'boss-supply',{weapon:'fireball'});
  return u;
}
async function report(x,alias=false){
  const res=await fetch(x.origin+(alias?'/hezi/wb.php':'/api/community/mosquitoes'));
  assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/no-store/);
  return res.json();
}

test('episode 3 14:45 sign uses the two half-open Shanghai hours, not the computer timezone',()=>{
  for(const start of [begin,evening]){
    assert.deepEqual(ditchWindow(start-1),{open:false,start,end:start+hour});
    for(const at of [start,start+hour-1])assert.deepEqual(ditchWindow(at),{open:true,start,end:start+hour});
    assert.equal(ditchWindow(start+hour).open,false);
  }
  assert.equal(ditchWindow(evening+hour).start,begin+24*hour);
  assert.equal(ditchWindow(Date.parse('2026-12-31T23:59:59+08:00')).start,Date.parse('2027-01-01T15:00:00+08:00'));
});

test('live ticker starts one shared ditch warning per occupied, equipped station; JSON stays read-only and private',async t=>{
  const x=await fixture(t),a=await player(x,'海贝甲'),b=await player(x,'海贝乙');
  const other=await x.user('海星丙');await x.connect(other,'ditch',2);
  const before=x.profile(a);
  set(x,begin-1);tick(x);
  const none=await report(x);assert.equal(none.nextStatus,'undetermined');assert.deepEqual(none.events,[]);
  assert.equal(get(x,a).encounter.available,false);assert.equal(count(x),0);
  const from=a.channel.packets.length;
  set(x,begin);
  // No manual start: wait for the server's real interval and websocket event.
  await a.channel.wait('world-battle-updated',()=>!!get(x,a).boss,from);
  const first=get(x,a).boss;
  assert.equal(first.state,'warning');assert.equal(first.arrival,'window');
  assert.equal(first.liveAt,begin+5000);assert.equal(first.id,get(x,b).boss.id);
  assert.equal(count(x),1);assert.equal(get(x,other).boss,null);
  assert.deepEqual(x.profile(a),before);
  assert.equal(x.game.store.isWorldBattleBusy(a.account),false);
  const saved=x.db.prepare('SELECT data FROM world_battle_rooms').get().data;
  const next=await report(x);assert.deepEqual(next,await report(x,true));
  assert.equal(next.nextStatus,'scheduled');assert.equal(next.next.length,1);
  const row=next.next[0];assert.equal(row.appearsAtText,'2026-10-19 15:00:05');
  assert.deepEqual(row.location,{server:1,sceneId:'ditch',sceneName:'土鱼沟'});
  assert.match(next.broadcast,/15:00:05.*1号站台.*土鱼沟/);
  assert.equal(x.db.prepare('SELECT data FROM world_battle_rooms').get().data,saved);
  assert.deepEqual(Object.keys(row).sort(),['id','location','state','appearsAt','endsAt','locationText','stateText','appearsAtText','endsAtText'].sort());
  for(const u of (await x.api('/api/community/players')).data.players){
    assert.deepEqual(Object.keys(u).sort(),['name','sceneId','sceneName','server'].sort());
  }
  assert.equal((await x.action(a,'world-battles',{action:'boss-start'})).data.code,'WORLD_BATTLE_BOSS_ACTIVE');
  set(x,first.liveAt);tick(x);
  assert.equal((await report(x)).current[0].id,first.id);
  const hit=await action(x,b,'boss-hit',{weapon:'fireball',bossId:first.id});
  assert.equal(hit.worldBattles.ammo.fireball,9);assert.equal(get(x,a).boss.hp,R.boss.hp-R.boss.damage);
  assert.equal(get(x,a).ammo.fireball,10);assert.equal(get(x,other).boss,null);
  const privateCheck=JSON.stringify(await report(x,true));
  assert.doesNotMatch(privateCheck,/damage|lastHits|revision|profile|account|awards|海贝/);
  set(x,first.endsAt);tick(x);assert.equal(get(x,b).boss.state,'escaped');
  set(x,first.restUntil+1);tick(x);tick(x);
  assert.equal(get(x,b).boss.id,first.id);assert.equal(get(x,a).encounter.taken,true);
  assert.equal((await report(x)).nextStatus,'undetermined');
  assert.equal(x.profile(a).coins,before.coins);
  set(x,evening);tick(x);
  assert.notEqual(get(x,a).boss.id,first.id);
  assert.equal((await report(x)).next[0].appearsAtText,'2026-10-19 19:00:05');
});

test('the ditch event cannot be triggered by reads, fake attendance or an unauthenticated, far or unarmed player',async t=>{
  const x=await fixture(t),a=await x.user('小海螺');
  await x.connect(a,'stonehenge');await action(x,a,'camp-choose',{camp:'tuzhu'});
  await a.channel.join('ditch');set(x,begin);tick(x);
  assert.equal(get(x,a).boss,null);assert.equal(get(x,a).encounter.available,true);
  assert.equal((await x.action(a,'world-battles',{action:'boss-start',worldBattleAudience:[a.account]})).data.code,'WORLD_BATTLE_FIELDS');
  await a.channel.join('volcano');
  await action(x,a,'boss-supply',{weapon:'icebomb'});
  x.game.store.sweepWorldBattles({worldBattleAudience:()=>new Map([[1,[a.account]]])});
  assert.equal(count(x),0);
  // A valid offline profile is not a live participant.
  set(x,evening-1);await a.channel.join('ditch');
  const closed=new Promise(resolve=>a.channel.socket.once('close',resolve));
  a.channel.socket.close();await closed;
  set(x,evening);tick(x);
  assert.equal(count(x),0);
  assert.deepEqual((await report(x)).events,[]);
  assert.equal(get(x,a).boss,null);
});

test('no automatic fight when the whole round no longer fits; manual use, rest and the next window remain available',async t=>{
  const x=await fixture(t),a=await player(x,'听潮');
  const latest=begin+hour-R.boss.warnMs-R.boss.liveMs;
  set(x,latest+1);tick(x);
  assert.equal(get(x,a).encounter.available,false);assert.equal(count(x),0);
  const manual=(await action(x,a,'boss-start')).worldBattles.boss;
  set(x,begin+hour);tick(x);assert.equal(get(x,a).boss.id,manual.id);
  set(x,manual.endsAt);tick(x);assert.equal(get(x,a).boss.state,'escaped');
  set(x,evening+hour-R.boss.warnMs-R.boss.liveMs);tick(x);
  assert.equal(get(x,a).boss.endsAt,evening+hour);
  set(x,evening+hour);tick(x);assert.equal(get(x,a).boss.state,'escaped');
  assert.equal(get(x,a).encounter.open,false);
});

test('a manual fight keeps priority and a finished window never replays a second award',async t=>{
  const x=await fixture(t),u=await player(x,'海鹦');
  await action(x,u,'boss-supply',{weapon:'fireball'});
  const initial=x.profile(u);
  const {boss}= (await action(x,u,'boss-start')).worldBattles;
  assert.equal(boss.arrival,undefined);
  set(x,boss.liveAt);tick(x);
  const observer=await x.user('旁观人');await x.connect(observer,'ditch');
  for(let n=0;n<12;n++){
    const hit=await action(x,u,'boss-hit',{weapon:'fireball',bossId:boss.id});
    if(n===11){
      const view=hit.worldBattles.boss;
      assert.equal(view.state,'defeated');
      assert.equal(view.myDamage,180);assert.equal(view.myReward,15);
      for(const key of ['lastHits','damage','awards'])assert.equal(Object.hasOwn(view,key),false);
      const other=get(x,observer).boss;
      assert.equal(other.myDamage,0);assert.equal(other.myReward,null);
    }
    x.advance(600);
  }
  assert.equal(x.profile(u).coins,initial.coins+15);
  set(x,begin);tick(x);
  const timed=get(x,u).boss;
  assert.equal(timed.arrival,'window');assert.notEqual(timed.id,boss.id);
  set(x,timed.restUntil+1);tick(x);tick(x);
  assert.equal(get(x,u).boss.id,timed.id);assert.equal(get(x,u).boss.state,'escaped');
  assert.equal(x.profile(u).coins,initial.coins+15);
  // Manual summons remain usable after cooldown, without a second auto start.
  const again=(await action(x,u,'boss-start')).worldBattles.boss;
  tick(x);assert.equal(get(x,u).boss.id,again.id);assert.equal(again.arrival,undefined);
  set(x,again.restUntil+1);tick(x);assert.equal(get(x,u).boss.id,again.id);
  assert.equal((await report(x)).next.length,0);
});

async function resumeCave(x,a,scene){
  const closed=new Promise(resolve=>a.channel.socket.once('close',resolve));
  a.channel.socket.close();await closed;
  return x.connect(a,scene);
}

test('巢穴需从火焰山或土鱼沟进入，编号洞只接受当站选洞；抢跑与跨站不改位置',async t=>{
  const x=await fixture(t),a=await x.user('巨蚊探路员');let ws=await x.connect(a,'1',1);
  const denied=async(scene,server=1)=>{
    const from=ws.packets.length,at=x.profile(a).scene;
    ws.send({type:'join',scene,server});
    const e=await ws.wait('error',p=>p.code==='den',from);
    assert.deepEqual(e.requested,{scene,server});assert.equal(e.resume,'ditch');
    assert.equal(x.profile(a).scene,at);
  };
  await denied('mosNest');await denied('mos12');
  await ws.join('ditch');await ws.join('mosNest');
  ws=await resumeCave(x,a,'mosNest');await denied('mos12',2);
  await ws.join('mos12');await denied('mos01');
  assert.equal((await x.action(a,'world-battles',{action:'boss-start',den:'mos12',station:1})).data.code,'WORLD_BATTLE_CAMP');
  ws=await resumeCave(x,a,'mos12');await ws.join('mosNest');await ws.join('ditch');
  assert.equal(count(x),0);
});

test('火焰山可进出同站巢穴，不可直接进编号洞或跨站进入',async t=>{
  const x=await fixture(t),a=await x.user('山脚探路员');
  const ws=await x.connect(a,'volcano',1);
  for(const [scene,server] of [['mos12',1],['mosNest',2]]){
    const from=ws.packets.length;
    ws.send({type:'join',scene,server});
    const e=await ws.wait('error',p=>p.code==='den',from);
    assert.deepEqual(e.requested,{scene,server});assert.equal(x.profile(a).scene,'volcano');
  }
  await ws.join('mosNest');assert.equal(x.profile(a).scene,'mosNest');
  await ws.join('volcano');assert.equal(x.profile(a).scene,'volcano');
  assert.equal(count(x),0);
});

test('十二洞按站台独立开战，目录不披露身份，合击只结算一次且不改野外播报',async t=>{
  const x=await fixture(t),a=await player(x,'洞内火球甲'),b=await player(x,'洞内火球乙');
  const c=await player(x,'洞口等候者'),d=await player(x,'远方等候者',2);
  const wild=await report(x,true);
  await a.channel.join('volcano');
  for(const u of [a,b,c,d])await u.channel.join('mosNest',u===d?2:1);
  assert.equal(new Set([a,b,c].map(u=>x.profile(u).x)).size,3);
  const initial=get(x,c).dens;
  assert.deepEqual(initial,Array.from({length:12},(_,i)=>({scene:'mos'+String(i+1).padStart(2,'0'),state:'open'})));
  for(const u of [a,b])await u.channel.join('mos04');
  const req={den:'mos04',station:1},before=x.profile(a);
  assert.equal(before.x+25,808);assert.ok(Math.abs(before.x-x.profile(b).x)>=100);
  for(const override of [{den:'mos03',station:1},{station:2,den:'mos04'},{}]){
    const bad=await x.action(a,'world-battles',{action:'boss-supply',weapon:'icebomb',...override});
    assert.equal(bad.data.code,'WORLD_BATTLE_SCOPE');
  }
  assert.deepEqual(x.profile(a),before);
  const result=await action(x,a,'boss-start',req),boss=result.worldBattles.boss;
  assert.equal(get(x,b).boss.id,boss.id);assert.equal(get(x,c).boss,null);
  assert.equal(get(x,a).dens,undefined);
  assert.deepEqual(get(x,c).dens[3],{scene:'mos04',state:'warning',until:boss.liveAt});
  assert.deepEqual(get(x,d).dens,initial);
  assert.deepEqual(await report(x,true),wild);
  x.advance(R.boss.warnMs);tick(x);
  const hit={...req,weapon:'fireball',bossId:boss.id};
  for(let i=0;i<R.boss.hp/R.boss.damage;i++){
    const u=i%2?b:a;
    const body={...hit,requestId:crypto.randomUUID()};
    await action(x,u,'boss-hit',body);
    if(!i){
      assert.deepEqual(get(x,c).dens[3],{scene:'mos04',state:'live',hp:165,until:boss.endsAt});
      assert.equal((await action(x,u,'boss-hit',body)).worldBattles.ammo.fireball,9);
      assert.equal((await report(x,true)).current.length,0);
    }
    x.advance(R.boss.hitMs);
  }
  for(const u of [a,b]){
    const v=get(x,u);
    assert.equal(v.ammo.fireball,4);assert.equal(v.boss.myDamage,90);
    assert.deepEqual(v.boss.myStanding,{place:1,players:2,leaders:[{rank:1,damage:90,count:2}]});
    assert.equal(v.boss.myReward,15);assert.equal(x.profile(u).coins,before.coins+15);
    assert.equal(v.boss.state,'defeated');
  }
  const rest=get(x,c).dens[3];
  assert.deepEqual(rest,{scene:'mos04',state:'rest',until:get(x,b).boss.restUntil});
  assert.deepEqual(get(x,d).dens,initial);
  assert.equal(count(x),1);assert.equal(get(x,c).dens[4].state,'open');
  await resumeCave(x,a,'mos04');await a.channel.join('mosNest');await a.channel.join('mos05');
  assert.equal(get(x,a).boss,null);
  assert.equal((await x.action(a,'world-battles',{action:'boss-start',...req})).data.code,'WORLD_BATTLE_SCOPE');
  await action(x,a,'boss-start',{den:'mos05',station:1});
  assert.equal(get(x,b).boss.state,'defeated');assert.equal(count(x),2);
  set(x,rest.until);tick(x);assert.equal(get(x,c).dens[3].state,'open');
});

test('编号洞毒气按各自实时脚底判定，未参战和异站无预警，躲开能继续，中招五秒不扣弹',async t=>{
 const x=await fixture(t),a=await player(x,'原地射击'),b=await player(x,'及时走开');
 const c=await player(x,'洞内观众'),d=await player(x,'远处观众',2);
 const den='mos09',scope={den,station:1};
 for(const u of [a,b,c,d]){
  const station=u===d?2:1;
  await u.channel.join('mosNest',station);await u.channel.join(den,station);
 }
 const {boss}= (await action(x,a,'boss-start',scope)).worldBattles;
 for(const u of [a,b])await action(x,u,'boss-supply',{...scope,weapon:'icebomb'});
 set(x,boss.liveAt);tick(x);
 const hit={...scope,weapon:'fireball',auto:true,bossId:boss.id};
 const first={...hit,requestId:x.id()};
 await action(x,a,'boss-hit',first);await action(x,b,'boss-hit',hit);
 set(x,boss.liveAt+11999);tick(x);assert.equal(get(x,a).boss.myGas,null);
 x.advance(1);tick(x);
 const warn=get(x,a).boss.myGas,other=get(x,b).boss.myGas;
 assert.equal(warn.state,'warning');assert.equal(warn.until-x.now(),4000);
 assert.equal(warn.x,x.profile(a).x+25);assert.equal(warn.y,x.profile(a).y+65);
 assert.notEqual(warn.x,other.x);
 assert.equal(get(x,c).boss.myGas,null);assert.equal(get(x,d).boss,null);
 assert.ok(!('gas' in get(x,c).boss));assert.ok(!('marks' in warn));
 const keys=Object.keys(get(x,a).boss);
 assert.ok(!keys.includes('gas')&&!keys.includes('lastHits')&&!keys.includes('damage'));
 const move={type:'move',x:other.x-25-76,y:other.y-65,direction:7,moving:false,requestId:x.id()};
 b.channel.send(move);
 await b.channel.wait('movement-saved',p=>p.requestId===move.requestId);
 assert.equal(get(x,b).boss.myGas.x,other.x);
 set(x,warn.until);tick(x);
 const state=get(x,a),block=state.boss.myGas;
 assert.equal(block.state,'caught');assert.equal(block.until-warn.until,5000);
 assert.equal(get(x,b).boss.myGas.state,'dodged');
 const repeat=await action(x,a,'boss-hit',first);assert.ok(repeat.replayed);
 assert.deepEqual(repeat.worldBattles.ammo,state.ammo);
 const denied=async extra=>(await x.action(a,'world-battles',{action:'boss-hit',...hit,...extra})).data.code;
 assert.equal(await denied({}),'WORLD_BATTLE_GAS');
 assert.equal(await denied({feet:{x:0,y:0}}),'WORLD_BATTLE_FIELDS');
 assert.equal(get(x,a).boss.hp,330);assert.deepEqual(get(x,a).ammo,state.ammo);
 await action(x,b,'boss-hit',hit);assert.equal(get(x,a).boss.hp,315);
 a.channel=await resumeCave(x,a,den);assert.deepEqual(get(x,a).boss.myGas,block);
 set(x,block.until-1);tick(x);assert.equal(await denied({}),'WORLD_BATTLE_GAS');
 assert.deepEqual(get(x,a).ammo,state.ammo);
 x.advance(1);tick(x);assert.equal(get(x,a).boss.myGas,null);
 const next=await action(x,a,'boss-hit',hit);assert.equal(next.receipt.damage,15);
 assert.equal(next.worldBattles.ammo.icebomb,state.ammo.icebomb-1);
 set(x,boss.liveAt+32000);tick(x);assert.equal(get(x,a).boss.myGas.state,'warning');
 await a.channel.join('mosNest');x.advance(4000);tick(x);
 await a.channel.join(den);assert.equal(get(x,a).boss.myGas,null);
 assert.equal(get(x,b).boss.myGas.state,'caught');
 assert.equal(get(x,c).boss.myGas,null);
});

test('毒气以预警圈为准，边界内外、离线与停机错过的波次分别处理',async()=>{
 const {advanceDenGas,myDenGas}=await import('../server/world-den-gas.mjs');
 const b={state:'live',liveAt:0,endsAt:600000,damage:{a:15,b:15,c:15,d:15,e:15},lastHits:{a:10,b:10,c:10,d:10,e:10}};
 const positions=new Map(Object.keys(b.damage).map(a=>[a,{server:1,scene:'mos01',feet:{x:520,y:420}}]));
 const tickAt=t=>advanceDenGas(b,1,'mos01',t,a=>positions.get(a));
 assert.ok(tickAt(12100));
 const before=myDenGas(b,'a',13000);assert.equal(before.until,16100);assert.equal(before.radius,68);
 positions.get('a').feet.x+=68;positions.get('b').feet.x+=69;
 positions.get('c').scene='mos02';positions.get('d').server=2;positions.delete('e');
 assert.equal(tickAt(15999),false);assert.equal(myDenGas(b,'a',16000).x,520);
 assert.ok(tickAt(16100));assert.equal(myDenGas(b,'a',16100).state,'caught');
 assert.equal(myDenGas(b,'b',16100).state,'dodged');
 for(const a of ['c','d','e'])assert.equal(myDenGas(b,a,16100),null);
 assert.equal(myDenGas(b,'b',18100),null);assert.equal(myDenGas(b,'a',21100),null);
 assert.equal(tickAt(21099),false);assert.ok(tickAt(21100));assert.equal(b.gas,undefined);
 b.lastHits.a=31000;assert.ok(tickAt(32000));assert.ok(tickAt(41000));assert.equal(myDenGas(b,'a',41000),null);
 assert.equal(b.gas,undefined);
 b.lastHits.a=51500;assert.equal(tickAt(55300),false);
 assert.equal(myDenGas(b,'a',55300),null);
});

test('洞内战报按有效伤害列前三档，未入围看自己名次，离场与旁观者无榜，重登不重发',async t=>{
 const x=await fixture(t),users=[];
 for(const name of ['青木先锋','茶糖勇士','南瓜探险员','绿豆冲锋','临时搭档','在旁观战']){
  const u=await player(x,name);users.push(u);await u.channel.join('mosNest');await u.channel.join('mos06');
 }
 const [a,b,c,d,left,watch]=users,scope={den:'mos06',station:1};
 const {boss}= (await action(x,a,'boss-start',scope)).worldBattles;
 set(x,boss.liveAt);tick(x);
 const hit={...scope,weapon:'fireball',bossId:boss.id},last={...hit,requestId:crypto.randomUUID()};
 for(const u of [a,left,b,c,d,left,a,b,c,b,a]){
  await action(x,u,'boss-hit',hit);x.advance(R.boss.hitMs);
 }
 assert.equal(get(x,d).boss.myStanding,null);
 await left.channel.join('mosNest');
 const balance=x.profile(a).coins;
 const victory=await action(x,a,'boss-hit',last);
 const leaders=[{rank:1,damage:60,count:1},{rank:2,damage:45,count:1},{rank:3,damage:30,count:1}];
 for(const [i,u] of [a,b,c,d].entries()){
  const v=get(x,u).boss;
  assert.deepEqual(v.myStanding,{place:i+1,players:4,leaders});
  assert.equal(v.myReward,15);assert.equal(v.myDamage,60-15*i);
  for(const k of ['damage','awards','lastHits','stones','gas'])assert.equal(k in v,false);
 }
 assert.equal(get(x,watch).boss.myStanding,null);
 assert.equal(get(x,left).dens[5].state,'rest');
 // 第六次进图需要等实时连接恢复一个切图名额。游戏时钟仍在本场休息期。
 await new Promise(resolve=>setTimeout(resolve,1100));
 await left.channel.join('mos06');
 assert.equal(get(x,left).boss.myStanding,null);assert.equal(get(x,left).boss.myReward,null);
 await resumeCave(x,a,'mos06');
 assert.equal(get(x,a).boss.myStanding.place,1);
 const replay=await action(x,a,'boss-hit',last);
 assert.deepEqual(replay.worldBattles.boss.myStanding,victory.worldBattles.boss.myStanding);
 assert.equal(x.profile(a).coins,balance+15);
 set(x,victory.worldBattles.boss.restUntil);tick(x);
 assert.equal(get(x,d).boss?.myStanding??null,null);
});
