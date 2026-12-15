import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {serverFixture,noon} from './video-room-fixture.mjs';

const start=noon+3*3600000;
const post=(u,p)=>u.post({requestId:randomUUID(),...p},'/api/world-battles/action');
const basket=(weapon='icebomb',scene='8')=>({action:'basket-claim',scene,server:1,weapon,requestId:randomUUID()});
const desert=u=>u.post({eventId:'local-desert-ice-daily',requestId:randomUUID()},'/api/timed-events/claim');

test('episode 3 14:37–14:40: rent a shark hat, take both free baskets and actually use them in a fight',async t=>{
  const g=await serverFixture(t),u=g.create('海螺'),a=await u.connect();
  await a.join('matou');
  const cost=await u.post({item:'shark',days:1,requestId:randomUUID()});
  assert.equal(cost.status,200);assert.equal(u.profile.outfit.hat,'shark');
  await a.join('8');
  const before=u.profile;
  g.advance(start-1);
  const req=basket();
  assert.equal((await post(u,req)).status,409);
  assert.deepEqual(u.profile,before);
  g.advance(start);
  const ice=await post(u,req);
  assert.equal(ice.status,200,ice.message);assert.deepEqual(ice.worldBattles.ammo,{fireball:0,icebomb:200});
  assert.equal(ice.receipt.cost,0);assert.equal(ice.receipt.quantity,200);
  assert.equal(ice.worldBattles.pickups.baskets.icebomb,true);
  const retry=await post(u,req);
  assert.ok(retry.replayed);assert.deepEqual(retry.receipt,ice.receipt);
  assert.equal((await post(u,basket())).status,409);
  const fire=await post(u,basket('fireball'));
  assert.equal(fire.status,200);assert.deepEqual(fire.worldBattles.ammo,{icebomb:200,fireball:200});
  assert.equal(u.profile.coins,before.coins);assert.equal(u.profile.bankCoins,before.bankCoins);
  assert.equal(u.profile.revision,before.revision+2);
  // Exercise the manual summon outside the two automatic attendance windows.
  g.advance(start+3600000);
  await a.join('stonehenge');
  const camp=await post(u,{action:'camp-choose',camp:'tuzhu'});assert.equal(camp.status,200);
  await a.join('ditch');
  const call=await post(u,{action:'boss-start'});assert.equal(call.status,200);
  const {id:bossId,liveAt}=call.worldBattles.boss;
  g.advance(liveAt);
  const hit=await post(u,{action:'boss-hit',bossId,weapon:'icebomb'});
  assert.equal(hit.status,200,hit.message);assert.equal(hit.worldBattles.ammo.icebomb,199);
  g.advance(liveAt+10000);
  const hit2=await post(u,{action:'boss-hit',bossId,weapon:'fireball'});
  assert.equal(hit2.status,200);assert.deepEqual(hit2.worldBattles.ammo,{icebomb:199,fireball:199});
  assert.equal(u.profile.coins,before.coins);
  assert.equal((await post(u,req)).replayed,true);
  assert.deepEqual(u.profile.inventory.items.filter(v=>v[1]==='icebomb'),[['冰弹','icebomb',3,199]]);
});

test('desert and both seas have one free ice grant per Shanghai day, with backwards-compatible consumption',async t=>{
  const g=await serverFixture(t),u=g.create('糖球'),a=await u.connect();
  await a.join('6');g.advance(start);
  const r=await desert(u);assert.equal(r.status,200);
  assert.equal(r.profile.inventory.items.filter(row=>row[1]==='12113').length,200);
  await a.join('beach');
  const before=u.profile;
  assert.equal((await post(u,basket('icebomb','beach'))).status,409);
  assert.deepEqual(u.profile,before);
  g.advance(start+3600000-1);
  const result=await post(u,basket('fireball','beach'));
  assert.equal(result.status,200);assert.deepEqual(result.worldBattles.ammo,{icebomb:200,fireball:200});
  await a.join('stonehenge');await post(u,{action:'camp-choose',camp:'konglong'});
  await a.join('volcano');
  const boss=(await post(u,{action:'boss-start'})).worldBattles.boss;
  g.advance(boss.liveAt);
  const used=await post(u,{action:'boss-hit',bossId:boss.id,weapon:'icebomb'});
  assert.equal(used.status,200);assert.equal(used.worldBattles.ammo.icebomb,199);
  assert.equal(used.profile.inventory.items.some(i=>i[1]==='12113'),false);
  g.advance(start+86400000);
  const b=await u.connect();await b.join('beach');
  const next=await post(u,basket('icebomb','beach'));
  assert.equal(next.worldBattles.ammo.icebomb,399);
  await b.join('6');const saved=u.profile;
  assert.equal((await desert(u)).status,409);assert.deepEqual(u.profile,saved);
});

test('presence, server, exact room, rental expiry, clock and allowed request fields are server-owned',async t=>{
  const g=await serverFixture(t),u=g.create('小雨'),a=await u.connect();
  g.advance(start);await a.join('8');
  assert.equal((await post(u,basket())).status,403);
  await a.join('matou');await u.post({item:'shark',days:1,requestId:randomUUID()});
  await a.join('8');
  const state=u.profile;
  for(const extra of [{quantity:201},{day:'2026-06-01'},{actor:'8888888'},{weapon:'12113'},{approved:true},{server:2},{scene:'beach'},{bucket:1}]){
    const r=await post(u,{...basket(),...extra});assert.ok([400,409].includes(r.status),JSON.stringify(extra));
  }
  assert.equal((await u.post(basket(),'/api/world-battles/action',false)).status,401);
  assert.deepEqual(u.profile,state);
  g.advance(start+3600000);
  assert.equal((await post(u,basket())).status,409);
  g.advance(start+86400000);
  assert.equal((await post(u,basket())).status,403);
  assert.equal(u.profile.inventory.items.length,0);
});
