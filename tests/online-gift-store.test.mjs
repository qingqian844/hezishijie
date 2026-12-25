import test from 'node:test';
import assert from 'node:assert/strict';
import {createOnlineGiftStore} from '../server/online-gift-store.mjs';
import {ONLINE_GIFT_RULES as R,onlineGiftCatalog,onlineGiftDay} from '../server/online-gift-catalog.mjs';
import {timedFixture} from './timed-events-fixture.mjs';

test('three sequential timers, coin receipts and ordinary day-one bundle are distinct from the startup notice',()=>{
  const c=onlineGiftCatalog();assert.equal(c.rules,R);assert.deepEqual(c.tiers.map(t=>t.requiredOnlineMs),[600000,1800000,3600000]);
  assert.deepEqual(c.tiers.map(t=>t.intervalMs),[600000,1200000,1800000]);assert.deepEqual(c.tiers.map(t=>t.reward.coins),[200,500,1000]);
  assert.equal(R.source.startupNoticeDelayIsRewardThreshold,false);assert.equal(R.rewardsAvailable,true);assert.equal(R.signInRewardsAvailable,true);assert.equal(R.source.normalizedThresholdsReconstructed,false);
  assert.match(R.source.thresholdsConfirmed,/5068[/]109840 .*10, 30 and 60 minutes/);
  assert.deepEqual(c.daily.reward,{seed:{id:'22000022',name:'爱心泡泡种子',quantity:2},item:{id:'60040001',name:'中瓶药水',quantity:1}});
  assert.equal(onlineGiftDay(Date.UTC(2026,9,5,16)),'2026-10-06');for(const time of [-1,NaN,Infinity,1.5,253402272000000])assert.throws(()=>onlineGiftDay(time),RangeError);
});
test('GET cannot start a lease, earn seconds or copy recorded login streaks and claimed video tiers',t=>{
  const x=timedFixture(t),a=x.user(),before=x.snapshot();let r=x.online.getOnlineGifts(a);assert.equal(r.onlineGifts.onlineMs,0);assert.equal(r.onlineGifts.streakDays,0);assert.equal(r.onlineGifts.tiers[0].remainingMs,600000);
  x.advance(4*3600000);r=x.online.getOnlineGifts(a);assert.equal(r.onlineGifts.onlineMs,0);assert.ok(r.onlineGifts.tiers.every(t=>!t.claimed&&!t.canClaim));assert.equal(x.snapshot(),before);
});
test('only successive authenticated presence observations credit elapsed time; disconnect excludes the offline span',t=>{
  const x=timedFixture(t),a=x.user(),p=x.profile(a);x.online.recordOnlinePresence(a,true);assert.equal(x.online.getOnlineGifts(a).onlineGifts.streakDays,1);
  x.advance(15000);assert.equal(x.online.recordOnlinePresence(a,true).addedMs,15000);x.advance(5000);assert.equal(x.online.recordOnlinePresence(a,false).addedMs,5000);
  x.advance(3600000);assert.equal(x.online.recordOnlinePresence(a,true).addedMs,0);x.advance(15000);x.online.recordOnlinePresence(a,true);
  assert.equal(x.online.getOnlineGifts(a).onlineGifts.onlineMs,35000);assert.deepEqual(x.profile(a),p);
});
test('same-account duplicate tab callbacks at one timestamp never multiply time and other accounts have isolated leases',t=>{
  const x=timedFixture(t),a=x.user(),b=x.user('另一个盒子');x.online.recordOnlinePresence(a,true);x.online.recordOnlinePresence(a,true);x.online.recordOnlinePresence(b,true);
  for(let i=0;i<4;i++){x.advance(15000);assert.equal(x.online.recordOnlinePresence(a,true).addedMs,15000);assert.equal(x.online.recordOnlinePresence(a,true).addedMs,0);x.online.recordOnlinePresence(b,true);}
  assert.equal(x.online.getOnlineGifts(a).onlineGifts.onlineMs,60000);assert.equal(x.online.getOnlineGifts(b).onlineGifts.onlineMs,60000);assert.equal(x.db.prepare('SELECT count(*) n FROM online_gift_leases').get().n,2);
});
test('a gap exceeding twenty seconds is discarded rather than capped or counted as verified online time',t=>{
  const x=timedFixture(t),a=x.user();x.online.recordOnlinePresence(a,true);x.advance(20000);assert.equal(x.online.recordOnlinePresence(a,true).addedMs,20000);
  x.advance(20001);assert.equal(x.online.recordOnlinePresence(a,true).addedMs,0);x.advance(19000);x.online.recordOnlinePresence(a,false);assert.equal(x.online.getOnlineGifts(a).onlineGifts.onlineMs,39000);
  x.advance(1000);x.online.recordOnlinePresence(a,false);assert.equal(x.online.getOnlineGifts(a).onlineGifts.onlineMs,39000);
});
test('elapsed intervals split at Shanghai midnight and genuine daily connections define a persistent streak',t=>{
  const x=timedFixture(t),a=x.user();x.setTime(Date.UTC(2026,9,6,15,59,55));x.online.recordOnlinePresence(a,true);x.advance(10000);x.online.recordOnlinePresence(a,true);
  assert.equal(x.online.getOnlineGifts(a).onlineGifts.day,'2026-10-07');assert.equal(x.online.getOnlineGifts(a).onlineGifts.onlineMs,5000);assert.equal(x.online.getOnlineGifts(a).onlineGifts.streakDays,2);
  const rows=x.db.prepare('SELECT day,online_ms,first_connected_at FROM online_gift_days ORDER BY day').all();assert.deepEqual(rows.map(r=>[r.day,r.online_ms]),[['2026-10-06',5000],['2026-10-07',5000]]);assert.equal(rows[1].first_connected_at,Date.UTC(2026,9,6,16));
  x.online.recordOnlinePresence(a,false);x.advance(2*86400000);assert.equal(x.online.getOnlineGifts(a).onlineGifts.streakDays,0);x.online.recordOnlinePresence(a,true);assert.equal(x.online.getOnlineGifts(a).onlineGifts.streakDays,1);
});
test('a disconnect exactly at midnight credits only the previous day and never invents a new sign-in day',t=>{
  const x=timedFixture(t),a=x.user();x.setTime(Date.UTC(2026,9,6,15,59,50));x.online.recordOnlinePresence(a,true);x.advance(10000);x.online.recordOnlinePresence(a,false);
  assert.equal(x.online.getOnlineGifts(a).onlineGifts.onlineMs,0);assert.equal(x.online.getOnlineGifts(a).onlineGifts.streakDays,0);assert.equal(x.db.prepare('SELECT count(*) n FROM online_gift_days').get().n,1);assert.equal(x.db.prepare('SELECT online_ms FROM online_gift_days').get().online_ms,10000);
});
test('restart preserves committed counters while a new boot epoch prevents downtime credit even within twenty seconds',t=>{
  const x=timedFixture(t),a=x.user();x.online.recordOnlinePresence(a,true);x.advance(15000);x.online.recordOnlinePresence(a,true);x.reopen();x.advance(5000);
  assert.equal(x.online.recordOnlinePresence(a,true).addedMs,0);assert.equal(x.online.getOnlineGifts(a).onlineGifts.onlineMs,15000);x.advance(15000);x.online.recordOnlinePresence(a,true);assert.equal(x.online.getOnlineGifts(a).onlineGifts.onlineMs,30000);
  x.reopen();x.advance(86400000);x.online.recordOnlinePresence(a,true);assert.equal(x.online.getOnlineGifts(a).onlineGifts.onlineMs,0);assert.equal(x.online.getOnlineGifts(a).onlineGifts.streakDays,2);
});
test('graceful close clears only its own leases without crediting an unobserved shutdown tail',t=>{
  const x=timedFixture(t),a=x.user(),b=x.user('另一个进程');x.online.recordOnlinePresence(a,true);const second=x.open();second.online.recordOnlinePresence(b,true);x.advance(10000);x.online.closeOnlinePresence();x.online.closeOnlinePresence();
  assert.equal(x.db.prepare('SELECT online FROM online_gift_leases WHERE account=?').get(a).online,0);assert.equal(x.db.prepare('SELECT online FROM online_gift_leases WHERE account=?').get(b).online,1);assert.equal(x.online.getOnlineGifts(a).onlineGifts.onlineMs,0);
  assert.throws(()=>x.online.recordOnlinePresence(a,true),{code:'ONLINE_GIFT_STORE_CLOSED'});assert.equal(second.online.recordOnlinePresence(b,false).addedMs,10000);
});
test('server clock reversal cannot earn the same interval twice, and a reversed disconnect still kills the lease',t=>{
  const x=timedFixture(t),a=x.user(),start=x.now();x.online.recordOnlinePresence(a,true);x.advance(15000);x.online.recordOnlinePresence(a,true);x.setTime(start+10000);
  assert.equal(x.online.recordOnlinePresence(a,true).clockIgnored,true);x.setTime(start+20000);x.online.recordOnlinePresence(a,true);assert.equal(x.online.getOnlineGifts(a).onlineGifts.onlineMs,20000);
  x.setTime(start+18000);x.online.recordOnlinePresence(a,false);x.setTime(start+25000);assert.equal(x.online.recordOnlinePresence(a,true).addedMs,0);assert.equal(x.online.getOnlineGifts(a).onlineGifts.onlineMs,20000);
});
test('cross-connection observations cannot double credit one account interval',async t=>{
  const x=timedFixture(t),a=x.user();x.online.recordOnlinePresence(a,true);const second=x.open();x.advance(15000);
  const results=await Promise.all([Promise.resolve().then(()=>x.online.recordOnlinePresence(a,true)),Promise.resolve().then(()=>second.online.recordOnlinePresence(a,true))]);assert.equal(results.reduce((n,r)=>n+r.addedMs,0),15000);assert.equal(x.online.getOnlineGifts(a).onlineGifts.onlineMs,15000);
});
function earn(x,a,ms){
  for(;ms>0;ms-=15000){x.advance(Math.min(ms,15000));x.online.recordOnlinePresence(a,true);}
}
const order=(tier,day='2026-10-06')=>({tierId:'local-online-gift-'+tier,requestId:'online-tier-'+tier,day});
test('first minute and minute 13 display 08:16/20:00/30:00 then 00:00/16:27/30:00; each tier pays once',t=>{
  const x=timedFixture(t),a=x.user(),b=x.user(),p=x.profile(a);x.online.recordOnlinePresence(a,true);
  const timers=()=>x.online.getOnlineGifts(a).onlineGifts.tiers.map(t=>t.remainingMs);
  earn(x,a,104000);assert.deepEqual(timers(),[496000,1200000,1800000]);
  earn(x,a,495999);assert.throws(()=>x.online.claimOnlineGift(a,order(1)),{code:'ONLINE_GIFT_NOT_READY'});
  earn(x,a,213001);assert.deepEqual(timers(),[0,987000,1800000]);assert.throws(()=>x.online.claimOnlineGift(a,order(2)),{code:'ONLINE_GIFT_NOT_READY'});
  const first=x.online.claimOnlineGift(a,order(1));assert.equal(first.profile.coins,3200);assert.equal(first.replayed,false);
  assert.equal(first.onlineGifts.tiers[0].claimId,first.receipt.id);assert.equal(first.onlineGifts.tiers[0].canClaim,false);
  assert.throws(()=>x.online.claimOnlineGift(b,order(1)),{code:'ONLINE_GIFT_NOT_READY'});
  assert.throws(()=>x.online.claimOnlineGift(a,{...order(2),requestId:order(1).requestId}),{code:'ONLINE_GIFT_REQUEST_CONFLICT'});
  const other=x.open();assert.throws(()=>other.online.claimOnlineGift(a,{...order(1),requestId:'second-window'}),{code:'ONLINE_GIFT_CLAIMED'});
  earn(x,a,987000);assert.deepEqual(timers(),[0,0,1800000]);
  assert.equal(x.online.claimOnlineGift(a,order(2)).profile.coins,3700);
  earn(x,a,1800000);assert.deepEqual(timers(),[0,0,0]);const last=x.online.claimOnlineGift(a,order(3));
  assert.ok(last.onlineGifts.tiers.every(t=>t.claimed&&!t.canClaim&&t.reached));assert.deepEqual(x.profile(a),{...p,coins:4700,revision:p.revision+3});
  x.reopen();x.advance(86400000);const before=x.snapshot(),again=x.online.claimOnlineGift(a,order(1));
  assert.equal(again.replayed,true);assert.deepEqual(again.receipt,first.receipt);assert.equal(again.profile.coins,4700);
  assert.equal(again.onlineGifts.day,'2026-10-07');assert.ok(again.onlineGifts.tiers.every(t=>!t.claimed&&!t.canClaim));
  assert.throws(()=>x.online.claimOnlineGift(a,{...order(1),requestId:'late-order'}),{code:'ONLINE_GIFT_NEW_DAY'});assert.equal(x.snapshot(),before);
});
test('wallet limits and failed persistence roll back the daily ledger, leaving a retryable claim',t=>{
  const x=timedFixture(t),a=x.user();x.online.recordOnlinePresence(a,true);earn(x,a,600000);
  x.patch(a,p=>p.coins=999999801);let before=x.snapshot();
  assert.throws(()=>x.online.claimOnlineGift(a,order(1)),{code:'BALANCE_LIMIT'});assert.equal(x.snapshot(),before);
  x.patch(a,p=>p.coins=999999800);before=x.snapshot();x.failPersist(true);
  assert.throws(()=>x.online.claimOnlineGift(a,order(1)),/injected/);assert.equal(x.snapshot(),before);
  x.failPersist(false);assert.equal(x.online.claimOnlineGift(a,order(1)).profile.coins,1000000000);
});
test('client identity, time, score and reward fields are rejected and missing actors never acquire a lease',t=>{
  const x=timedFixture(t),a=x.user(),body={tierId:'local-online-gift-1',requestId:'online-gift-request'};
  for(const forged of [{account:'7619999'},{onlineMs:9999999},{at:0},{coins:200},{reward:{id:'12113'}},{quantity:200}]){const before=x.snapshot();assert.throws(()=>x.online.claimOnlineGift(a,{...body,...forged}),{code:'UNKNOWN_FIELD'});assert.equal(x.snapshot(),before);}
  for(const requestId of [null,'short',123,'bad nonce'])assert.throws(()=>x.online.claimOnlineGift(a,{...body,requestId}),{code:'INVALID_ONLINE_GIFT_REQUEST'});
  assert.throws(()=>x.online.claimOnlineGift(a,{...body,tierId:'invented'}),{code:'INVALID_ONLINE_GIFT'});assert.throws(()=>x.online.recordOnlinePresence('7619999',true),{code:'ACCOUNT_NOT_FOUND'});assert.throws(()=>x.online.recordOnlinePresence(a,{account:a,at:x.now()}),{code:'INVALID_ONLINE_PRESENCE'});
  assert.equal(x.db.prepare('SELECT count(*) n FROM online_gift_leases').get().n,0);
});
test('invalid server time and counter limits roll back a lease observation atomically',t=>{
  const x=timedFixture(t),a=x.user();x.online.recordOnlinePresence(a,true);const before=x.snapshot();x.setTime(NaN);assert.throws(()=>x.online.recordOnlinePresence(a,true),{code:'ONLINE_GIFT_TIME_INVALID'});assert.equal(x.snapshot(),before);
  x.setTime(Date.UTC(2026,9,6,7,0,15));x.db.prepare('UPDATE online_gift_days SET revision=? WHERE account=?').run(Number.MAX_SAFE_INTEGER,a);const full=x.snapshot();assert.throws(()=>x.online.recordOnlinePresence(a,true),{code:'ONLINE_GIFT_PROGRESS_LIMIT'});assert.equal(x.snapshot(),full);
});
