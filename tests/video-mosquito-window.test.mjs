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
