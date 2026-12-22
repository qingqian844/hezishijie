import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {Worker} from 'node:worker_threads';
import {ApiError} from '../server/auth.mjs';
import {createStore} from '../server/store.mjs';
import {createLifeStore} from '../server/life-store.mjs';
import {FARM_FLIP_RULES as R,FARM_FLIP_REWARDS as REWARDS,farmFlipDay} from '../server/farm-flip-catalog.mjs';

function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'farm-flip-')),filename=join(dir,'world.sqlite');
  let time=Date.UTC(2026,9,6,3),number=7790000,rolls=[],randomCalls=0,persistFailure=false,saveFailure=false,life;
  const core=createStore({filename,now:()=>time,accountNumber:()=>String(++number)}),db=new DatabaseSync(filename,{timeout:5000});db.exec('PRAGMA foreign_keys=ON;');
  const one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a),transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
  function open(){return createLifeStore({db,one,run,transaction,now:()=>time,requireProfile:a=>core.getProfile(a)||(()=>{throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');})(),persist:p=>{
    if(persistFailure)throw Error('injected flip profile failure');p.revision=(core.getProfile(p.account).revision??0)+1;run('UPDATE users SET profile=?,updated_at=? WHERE account=?',JSON.stringify(p),time,p.account);
  },flipRandomIndex:()=>{randomCalls++;return rolls.shift()??4;}});}
  life=open();
  function user(name='翻格子盒子'){const a=core.createUser({name,passwordHash:'scrypt$isolated-farm-flip-fixture-not-login'}).account;core.savePosition(a,{scene:'farm',visitOwner:''});life.getFarm(a);return a;}
  function patchProfile(a,fn){const p=core.getProfile(a);fn(p);run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),a);}
  function patchFarm(a,fn){const data=JSON.parse(one('SELECT data FROM farms WHERE account=?',a).data);fn(data);run('UPDATE farms SET data=? WHERE account=?',JSON.stringify(data),a);}
  const snapshot=()=>JSON.stringify(['users','farms','farm_receipts','farm_flip_reveals','farm_task_events','farm_task_claims'].map(table=>[table,db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));
  function failSave(){saveFailure=true;db.exec(`CREATE TEMP TRIGGER fail_flip_farm_save BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'injected flip farm save failure'); END;`);}
  function restoreSave(){if(saveFailure){db.exec('DROP TRIGGER fail_flip_farm_save');saveFailure=false;}}
  t.after(()=>{restoreSave();db.close();core.close();const target=resolve(dir);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {core,db,filename,get life(){return life;},user,patchProfile,patchFarm,snapshot,reopen:()=>{life=open();},now:()=>time,setTime:n=>time=n,advance:ms=>time+=ms,setRolls:r=>rolls=[...r],get randomCalls(){return randomCalls;},failPersist:b=>persistFailure=b,failSave,restoreSave,
    read:a=>life.getFarmFlip(a),reveal:(a,cardIndex=0,requestId=randomUUID())=>life.revealFarmFlip(a,{cardIndex,requestId})};
}
async function race(x,account,requests){
  const start=new SharedArrayBuffer(4),workers=requests.map(r=>new Worker(new URL('./farm-flip-worker.mjs',import.meta.url),{execArgv:[],workerData:{filename:x.filename,now:x.now(),account,start,...r}}));
  const ready=workers.map(w=>new Promise((resolve,reject)=>{w.once('message',m=>m.type==='ready'?resolve():reject(Error('worker not ready')));w.once('error',reject);}));
  const replies=workers.map(w=>new Promise((resolve,reject)=>{w.on('message',m=>{if(m.type==='result')resolve(m);});w.once('error',reject);})),exits=workers.map(w=>new Promise((resolve,reject)=>{w.once('exit',c=>c?reject(Error('worker exit '+c)):resolve());w.once('error',reject);}));
  await Promise.all(ready);Atomics.store(new Int32Array(start),0,1);Atomics.notify(new Int32Array(start),0,workers.length);const results=await Promise.all(replies);await Promise.all(exits);return results;
}
const rejected=(fn,code)=>assert.throws(fn,error=>error.code===code);

test('flip catalog marks the free chance and actual example separately from its rebuilt pool and confirmed price with local wallet rules',()=>{
  assert.equal(R.dailyFreeLimit,1);assert.equal(R.cardCount,9);assert.equal(R.timezone,'Asia/Shanghai');assert.equal(R.source.ordinaryDailyLimitRecovered,true);assert.deepEqual(R.source.observedReward,{name:'火龙果种子',quantity:2});
  assert.equal(R.source.rewardPoolRecovered,false);assert.equal(R.source.probabilityRecovered,false);assert.equal(R.source.seedSkuRecovered,false);assert.equal(R.paid.available,true);assert.equal(R.paid.advertisedPrice,8);assert.equal(R.paid.currency,'boxCrystals');assert.equal(R.envoy.available,true);assert.equal(R.envoy.source,'dreamTrial');assert.equal(R.envoy.advertisedDailyLimit,2);
  assert.deepEqual(REWARDS.map(r=>r.cropId),['22000001','22000002','22000004','22000005','22000027']);assert.ok(REWARDS.every(r=>r.quantity===2));assert.equal(R.rewardProbability,.2);assert.ok(Object.isFrozen(REWARDS[0]));
});

test('first status has nine unflipped cards and one chance but opening never grants or consumes anything',t=>{
  const x=fixture(t),a=x.user(),before=x.snapshot(),res=x.read(a),s=res.farmFlip;
  assert.deepEqual(s.cards,Array(9).fill(null));assert.equal(s.remaining,1);assert.equal(s.limit,1);assert.equal(s.canReveal,true);assert.equal(s.capacityAvailable,true);assert.equal(s.lastResult,null);assert.equal(s.owner.account,a);assert.equal(s.boardId,`farm-flip:${a}:2026-10-06`);
  x.read(a);assert.equal(x.snapshot(),before);assert.equal(x.randomCalls,0);
});

test('a true result consumes one chance and atomically adds exactly two seeds without coins XP or crystals',t=>{
  const x=fixture(t),a=x.user(),before=x.core.getProfile(a),farm=x.read(a).farm,r=x.reveal(a,4,'one-real-flip-01');
  assert.deepEqual(r.result.reward,REWARDS[4]);assert.equal(r.result.cardIndex,4);assert.equal(r.replayed,false);assert.equal(r.receiptId,r.result.receiptId);assert.match(r.receiptId,/^[0-9a-f-]{36}$/);assert.equal(r.requestId,'one-real-flip-01');
  assert.equal(r.farm.seeds['22000027'],2);assert.equal(r.farmFlip.remaining,0);assert.equal(r.farmFlip.canReveal,false);assert.deepEqual(r.farmFlip.cards[4],{cardIndex:4,reward:REWARDS[4]});assert.equal(r.farmFlip.cards.filter(Boolean).length,1);
  assert.equal(r.profile.coins,before.coins);assert.equal(r.profile.bankCoins,before.bankCoins);assert.equal(r.profile.revision,before.revision+1);assert.equal(r.farm.xp,farm.xp);assert.equal(r.farm.magicCrystals,farm.magicCrystals);assert.deepEqual(r.farm.tasks,farm.tasks);
  const receipt=x.db.prepare('SELECT * FROM farm_receipts WHERE id=?').get(r.receiptId);assert.equal(receipt.actor,a);assert.equal(receipt.owner,a);assert.equal(receipt.action,'flip');assert.equal(receipt.crystal_delta,0);assert.equal(x.db.prepare('SELECT count(*) n FROM farm_flip_reveals').get().n,1);
});

test('same nonce returns its original result without reroll or incrementing the profile revision',t=>{
  const x=fixture(t),a=x.user(),r=x.reveal(a,2,'same-flip-request'),before=x.snapshot(),replayed=x.reveal(a,2,'same-flip-request');
  assert.equal(replayed.replayed,true);assert.deepEqual(replayed.result,r.result);assert.equal(replayed.profile.revision,r.profile.revision);assert.equal(x.randomCalls,1);assert.equal(x.snapshot(),before);
  rejected(()=>x.reveal(a,3,'same-flip-request'),'FLIP_REQUEST_CONFLICT');assert.equal(x.snapshot(),before);
});

test('new nonces cannot regrant the same day and caller cannot upgrade itself to envoy or buy extra via reveal',t=>{
  const x=fixture(t),a=x.user();x.reveal(a);const before=x.snapshot();rejected(()=>x.reveal(a,7),'FARM_FLIP_DAILY_LIMIT');
  for(const extra of [{envoy:true},{quantity:2},{paid:true},{coins:8},{boxCrystals:8},{reward:REWARDS[4]},{action:'buyChance'}])rejected(()=>x.life.revealFarmFlip(a,{cardIndex:0,requestId:randomUUID(),...extra}),'UNKNOWN_FIELD');
  assert.equal(x.snapshot(),before);assert.equal(x.read(a).farmFlip.remaining,0);
});

test('server RNG chooses all five local prizes independently of the requested card',t=>{
  const x=fixture(t);for(let i=0;i<5;i++){const a=x.user();x.setRolls([i]);const r=x.reveal(a,8);assert.deepEqual(r.result.reward,REWARDS[i]);assert.equal(r.result.cardIndex,8);assert.equal(r.farm.seeds[REWARDS[i].cropId],2);}
  assert.equal(x.randomCalls,5);
});

test('Shanghai midnight resets the board exactly and missed chances do not accumulate',t=>{
  const x=fixture(t);x.setTime(Date.UTC(2026,9,6,15,59,59,999));const a=x.user(),first=x.reveal(a,1),board=first.farmFlip.boardId;
  assert.equal(first.result.day,'2026-10-06');x.advance(1);const next=x.read(a).farmFlip;assert.equal(next.day,'2026-10-07');assert.equal(next.remaining,1);assert.notEqual(next.boardId,board);assert.deepEqual(next.cards,Array(9).fill(null));assert.equal(next.lastResult,null);
  x.advance(8*86400000);assert.equal(x.read(a).farmFlip.remaining,1);assert.equal(x.reveal(a).farm.seeds['22000027'],4);
});

test('an old nonce across days returns the old reward and current board without consuming today',t=>{
  const x=fixture(t),a=x.user(),first=x.reveal(a,5,'cross-day-flip-01');x.advance(86400000);x.core.savePosition(a,{scene:'coffee2'});const before=x.snapshot(),old=x.reveal(a,5,'cross-day-flip-01');
  assert.deepEqual(old.result,first.result);assert.equal(old.replayed,true);assert.equal(old.farmFlip.remaining,1);assert.equal(old.farmFlip.day,'2026-10-07');assert.equal(old.farmFlip.lastResult,null);assert.deepEqual(old.farmFlip.cards,Array(9).fill(null));assert.equal(old.farmFlip.accessible,false);assert.equal(x.snapshot(),before);assert.equal(x.randomCalls,1);
  x.core.savePosition(a,{scene:'farm'});assert.equal(x.reveal(a).farm.seeds['22000027'],4);
});

test('only the session actor own farm is eligible while a replay may be safely read after leaving',t=>{
  const x=fixture(t),a=x.user(),b=x.user();x.core.savePosition(a,{scene:'farm',visitOwner:b});assert.equal(x.read(a).farmFlip.canReveal,false);const before=x.snapshot();rejected(()=>x.reveal(a),'FARM_FLIP_SCENE_REQUIRED');assert.equal(x.snapshot(),before);
  x.core.savePosition(a,{scene:'coffee2',visitOwner:''});rejected(()=>x.reveal(a),'FARM_FLIP_SCENE_REQUIRED');x.core.savePosition(a,{scene:'farm',visitOwner:a});assert.equal(x.reveal(a).farmFlip.remaining,0);
  assert.equal(x.read(b).farmFlip.remaining,1);assert.deepEqual(x.read(b).farm.seeds,{});
});

test('seed capacity fails before randomness and leaves its chance and nonce free',t=>{
  const x=fixture(t),a=x.user();x.patchFarm(a,f=>{f.seeds[REWARDS[0].cropId]=9998;});const before=x.snapshot();assert.equal(x.read(a).farmFlip.capacityAvailable,false);assert.equal(x.read(a).farmFlip.canReveal,false);rejected(()=>x.reveal(a,0,'capacity-flip-01'),'SEED_CAPACITY');assert.equal(x.snapshot(),before);assert.equal(x.randomCalls,0);
  x.patchFarm(a,f=>{f.seeds[REWARDS[0].cropId]=9997;});x.setRolls([0]);const r=x.reveal(a,0,'capacity-flip-01');assert.equal(r.farm.seeds[REWARDS[0].cropId],9999);assert.equal(r.farmFlip.remaining,0);
});

test('malformed seed inventory is rejected without resetting it or granting seeds',t=>{
  const x=fixture(t),a=x.user();for(const value of [-1,1.5,'4',10000,null]){x.patchFarm(a,f=>{f.seeds[REWARDS[0].cropId]=value;});const before=x.snapshot();rejected(()=>x.reveal(a),'FARM_DATA_INVALID');assert.equal(x.snapshot(),before);}
  x.patchFarm(a,f=>{f.seeds=[];});const before=x.snapshot();rejected(()=>x.read(a),'FARM_DATA_INVALID');rejected(()=>x.reveal(a),'FARM_DATA_INVALID');assert.equal(x.snapshot(),before);
});

test('profile persistence failure rolls back inventory receipt and the daily chance before a retry',t=>{
  const x=fixture(t),a=x.user(),before=x.snapshot();x.failPersist(true);assert.throws(()=>x.reveal(a,3,'persist-fail-flip'),/injected flip profile failure/);assert.equal(x.snapshot(),before);assert.equal(x.read(a).farmFlip.remaining,1);
  x.failPersist(false);const r=x.reveal(a,3,'persist-fail-flip');assert.equal(r.replayed,false);assert.equal(r.farm.seeds['22000027'],2);assert.equal(x.db.prepare('SELECT count(*) n FROM farm_flip_reveals').get().n,1);
});

test('farm save failure rolls back the already persisted profile and receipt in the same transaction',t=>{
  const x=fixture(t),a=x.user(),before=x.snapshot();x.failSave();assert.throws(()=>x.reveal(a,6,'save-fail-flip-01'),/injected flip farm save failure/);assert.equal(x.snapshot(),before);x.restoreSave();assert.equal(x.reveal(a,6,'save-fail-flip-01').farmFlip.remaining,0);
});

test('invalid RNG result is not converted into a fake or fixed prize',t=>{
  const x=fixture(t),a=x.user(),before=x.snapshot();for(const n of [-1,5,1.2,'4']){x.setRolls([n]);rejected(()=>x.reveal(a),'FARM_FLIP_RANDOM_INVALID');assert.equal(x.snapshot(),before);}
});

test('malformed fields, indices, nonces, accounts and clocks cannot occupy a chance',t=>{
  const x=fixture(t),a=x.user(),before=x.snapshot();for(const cardIndex of [-1,9,1.1,'1',null])rejected(()=>x.life.revealFarmFlip(a,{cardIndex,requestId:randomUUID()}),'INVALID_FLIP_CARD');
  for(const requestId of [null,7,'short','has space in nonce','x'.repeat(81)])rejected(()=>x.life.revealFarmFlip(a,{cardIndex:0,requestId}),'INVALID_FLIP_REQUEST');
  rejected(()=>x.life.revealFarmFlip(a,{cardIndex:0,requestId:randomUUID(),account:'9999999'}),'UNKNOWN_FIELD');rejected(()=>x.reveal('9999999'),'ACCOUNT_NOT_FOUND');rejected(()=>x.reveal('bad'),'INVALID_ACCOUNT');
  for(const time of [-1,1.1,NaN,253402272000000]){x.setTime(time);rejected(()=>x.reveal(a),'FARM_FLIP_TIME_INVALID');rejected(()=>x.read(a),'FARM_FLIP_TIME_INVALID');}assert.equal(x.snapshot(),before);
});

test('old planted crop snapshots and unrelated account progress are preserved by the new ledger',t=>{
  const x=fixture(t),a=x.user(),b=x.user();x.life.farmAction(a,{action:'buy',cropId:'22000002',quantity:1});x.life.farmAction(a,{action:'sow',plot:0,cropId:'22000002'});
  x.patchFarm(a,f=>{f.plots[0].growthRules={version:1,growthMs:45000,yield:2,xp:5,careReduction:.15,careYieldBonus:1,careWaterYieldBonus:1,careSunYieldBonus:1};});
  const p=x.core.getProfile(a),plots=x.read(a).farm.plots,other=JSON.stringify(x.core.getProfile(b)),otherFarm=JSON.stringify(x.read(b).farm);
  x.reveal(a);assert.deepEqual(x.read(a).farm.plots,plots);assert.equal(x.core.getProfile(a).coins,p.coins);assert.equal(JSON.stringify(x.core.getProfile(b)),other);assert.equal(JSON.stringify(x.read(b).farm),otherFarm);
});

test('reopening the database retains the actual daily card and once-only inventory grant',t=>{
  const x=fixture(t),a=x.user(),r=x.reveal(a,7,'reopen-flip-0001'),second=createStore({filename:x.filename,now:x.now});
  try{assert.deepEqual(second.getFarmFlip(a).farmFlip.lastResult,r.result);assert.equal(second.getFarmFlip(a).farmFlip.remaining,0);assert.equal(second.revealFarmFlip(a,{cardIndex:7,requestId:'reopen-flip-0001'}).replayed,true);assert.equal(second.getFarm(a).farm.seeds['22000027'],2);}finally{second.close();}
});

test('same nonce in another account is independent and cannot replay the first account reward',t=>{
  const x=fixture(t),a=x.user(),b=x.user();x.setRolls([0,1]);const first=x.reveal(a,0,'shared-nonce-001'),other=x.reveal(b,0,'shared-nonce-001');assert.notEqual(other.receiptId,first.receiptId);assert.deepEqual(other.result.reward,REWARDS[1]);assert.deepEqual(x.read(a).farm.seeds,{'22000001':2});assert.deepEqual(x.read(b).farm.seeds,{'22000002':2});
});

test('simultaneous actual SQLite connections with the same nonce commit once and replay the same prize',async t=>{
  const x=fixture(t),a=x.user(),results=await race(x,a,[{cardIndex:2,requestId:'concurrent-same-1'},{cardIndex:2,requestId:'concurrent-same-1'}]);
  assert.ok(results.every(r=>r.ok));assert.equal(new Set(results.map(r=>r.receiptId)).size,1);assert.deepEqual(results[0].result,results[1].result);assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);assert.equal(Object.values(x.read(a).farm.seeds).reduce((a,b)=>a+b,0),2);assert.equal(x.db.prepare('SELECT count(*) n FROM farm_flip_reveals').get().n,1);
});

test('simultaneous independent nonces cannot award the same account twice on the same day',async t=>{
  const x=fixture(t),a=x.user(),results=await race(x,a,[{cardIndex:1,requestId:'concurrent-other-1'},{cardIndex:5,requestId:'concurrent-other-2'}]);
  assert.equal(results.filter(r=>r.ok).length,1);assert.equal(results.filter(r=>!r.ok)[0].code,'FARM_FLIP_DAILY_LIMIT');assert.equal(Object.values(x.read(a).farm.seeds).reduce((a,b)=>a+b,0),2);assert.equal(x.read(a).farmFlip.remaining,0);
});

test('SQL constraints and the receipt guard reject forged crop quantity day card and foreign receipts',t=>{
  const x=fixture(t),a=x.user(),b=x.user(),first=x.reveal(a),original=x.db.prepare('SELECT * FROM farm_flip_reveals WHERE id=?').get(first.receiptId),seedstock=JSON.stringify(x.read(b).farm.seeds);
  function forged(change={}){const row={...original,id:randomUUID(),account:b,request_id:randomUUID(),...change},detail={requestId:row.request_id,result:{cardIndex:row.card_index,reward:{cropId:row.crop_id,name:'伪造',quantity:row.quantity},receiptId:row.id,requestId:row.request_id,day:row.day,createdAt:row.created_at}};
    x.db.exec('BEGIN IMMEDIATE');try{x.db.prepare('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)').run(row.id,row.account,row.account,'flip',0,JSON.stringify(detail),row.created_at);x.db.prepare('INSERT INTO farm_flip_reveals VALUES(?,?,?,?,?,?,?,?,?,?)').run(row.id,row.account,row.request_id,row.request_hash,row.day,row.card_index,row.prize_index,row.crop_id,row.quantity,row.created_at);x.db.exec('COMMIT');}catch(e){x.db.exec('ROLLBACK');throw e;}}
  for(const fields of [{quantity:3},{card_index:9},{crop_id:'12113'},{day:'2026-10-07'},{prize_index:5},{created_at:-1}])assert.throws(()=>forged(fields));
  assert.throws(()=>x.db.prepare('INSERT INTO farm_flip_reveals VALUES(?,?,?,?,?,?,?,?,?,?)').run(randomUUID(),b,randomUUID(),'f'.repeat(64),original.day,0,4,'22000027',2,original.created_at),/receipt mismatch|FOREIGN KEY/);
  assert.equal(JSON.stringify(x.read(b).farm.seeds),seedstock);assert.equal(x.db.prepare('SELECT count(*) n FROM farm_flip_reveals').get().n,1);assert.equal(farmFlipDay(x.now()),'2026-10-06');
});

function topUp(x,a,n=24){
  x.patchProfile(a,p=>{p.coins=1000*n+123;});
  return x.core.exchangeBoxCrystals(a,{requestId:randomUUID(),quantity:n,coinsPerCrystal:1000});
}
const buyBody=afterId=>({requestId:randomUUID(),afterId,price:8,currency:'boxCrystals'});
const crystalRows=x=>JSON.stringify(['users','farms','farm_receipts','farm_flip_reveals','farm_flip_chances','farm_flip_bonus_reveals','box_crystal_shop_receipts','box_crystal_wallets']
  .map(table=>x.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()));

test('a confirmed paid turn belongs to the exhausted board, not an inventory item, and cannot be consumed as a free turn',t=>{
  const x=fixture(t),a=x.user(),s=x.core;topUp(x,a);const before=s.getFarmFlip(a);
  assert.equal(before.boxCrystals.balance,24);assert.equal(before.farmFlip.canBuy,false);
  rejected(()=>s.buyFarmFlipChance(a,buyBody(randomUUID())),'FLIP_BOARD_CHANGED');
  const free=x.reveal(a,4),intent=buyBody(free.receiptId),p=s.buyFarmFlipChance(a,intent);
  assert.equal(p.profile.coins,123);assert.equal(p.farm.magicCrystals,0);
  assert.deepEqual(p.profile.inventory,free.profile.inventory);assert.deepEqual(p.farm.seeds,free.farm.seeds);
  assert.equal(p.boxCrystals.balance,16);assert.equal(p.farmFlip.remaining,1);assert.equal(p.farmFlip.canBuy,false);
  assert.equal(p.farmFlip.canReveal,true);assert.equal(p.farmFlip.paidReady,true);assert.equal(p.farmFlip.lastResult,null);
  assert.equal(p.farmFlip.chanceId,p.purchase.chanceId);assert.deepEqual(p.farmFlip.cards,Array(9).fill(null));
  assert.deepEqual(p.purchase,p.farmFlip.lastPurchase);assert.equal(p.purchase.afterId,free.receiptId);
  const snapshot=crystalRows(x);
  assert.equal(s.buyFarmFlipChance(a,intent).replayed,true);
  rejected(()=>s.buyFarmFlipChance(a,buyBody(free.receiptId)),'FLIP_BOARD_CHANGED');
  rejected(()=>s.buyFarmFlipChance(a,{...intent,afterId:randomUUID()}),'FLIP_REQUEST_CONFLICT');
  rejected(()=>s.exchangeBoxCrystals(a,{requestId:intent.requestId,quantity:1,coinsPerCrystal:1000}),'BOX_CRYSTAL_REQUEST_REUSED');
  rejected(()=>s.revealFarmFlip(a,{requestId:intent.requestId,cardIndex:2,chanceId:p.purchase.chanceId}),'FLIP_REQUEST_CONFLICT');
  rejected(()=>x.reveal(a,4),'FARM_FLIP_DAILY_LIMIT');
  assert.equal(crystalRows(x),snapshot);
  const body={cardIndex:2,requestId:randomUUID(),chanceId:p.purchase.chanceId};
  const hit=s.revealFarmFlip(a,body),replay=s.revealFarmFlip(a,body);
  assert.equal(hit.farmFlip.canBuy,true);assert.equal(hit.farmFlip.paidReady,false);assert.equal(hit.farmFlip.remaining,0);
  assert.equal(hit.result.chanceId,p.purchase.chanceId);assert.equal(replay.replayed,true);
  assert.equal(replay.receiptId,hit.receiptId);assert.equal(hit.boxCrystals.balance,16);
  assert.equal(Object.values(s.getFarm(a).farm.seeds).reduce((a,b)=>a+b,0),4);
  rejected(()=>s.revealFarmFlip(a,{...body,requestId:randomUUID()}),'FLIP_BOARD_CHANGED');
  rejected(()=>s.revealFarmFlip(a,{...body,chanceId:randomUUID()}),'FLIP_REQUEST_CONFLICT');
  const next=s.buyFarmFlipChance(a,buyBody(hit.receiptId));
  assert.equal(next.boxCrystals.balance,8);assert.notEqual(next.purchase.chanceId,p.purchase.chanceId);
  assert.deepEqual(s.buyFarmFlipChance(a,intent).purchase,p.purchase);
  assert.deepEqual(s.revealFarmFlip(a,body).farmFlip,next.farmFlip);
  rejected(()=>s.revealFarmFlip(a,{...body,requestId:randomUUID()}),'FLIP_BOARD_CHANGED');
});
test('the recorded quote requires 8 real box crystals, own farm, capacity and the specific exhausted round',t=>{
  const x=fixture(t),a=x.user(),other=x.user('另一位小农夫'),s=x.core;
  topUp(x,a,7);x.patchFarm(a,f=>{f.magicCrystals=30;});x.patchProfile(a,p=>{p.coins=99999;});
  const free=x.reveal(a),intent=buyBody(free.receiptId),snapshot=crystalRows(x);
  rejected(()=>s.buyFarmFlipChance(a,intent),'BOX_CRYSTAL_INSUFFICIENT');
  rejected(()=>s.buyFarmFlipChance(other,intent),'FLIP_BOARD_CHANGED');
  for(const fields of [{price:0},{price:7},{price:'8'},{currency:'coins'},{currency:'magicCrystals'}]){
    rejected(()=>s.buyFarmFlipChance(a,{...intent,...fields}),'FLIP_PRICE_CHANGED');
  }
  for(const fields of [{owner:other},{account:a},{quantity:2},{envoy:true},{reward:'seed'}]){
    rejected(()=>s.buyFarmFlipChance(a,{...intent,...fields}),'UNKNOWN_FIELD');
  }
  for(const fields of [{afterId:null},{requestId:'abc'}]){
    rejected(()=>s.buyFarmFlipChance(a,{...intent,...fields}),'INVALID_FLIP_REQUEST');
  }
  assert.equal(crystalRows(x),snapshot);
  s.savePosition(a,{scene:'farm',visitOwner:other});rejected(()=>s.buyFarmFlipChance(a,intent),'FARM_FLIP_SCENE_REQUIRED');
  s.savePosition(a,{scene:'farm',visitOwner:''});x.patchFarm(a,f=>{f.seeds['22000001']=9999;});
  rejected(()=>s.buyFarmFlipChance(a,intent),'SEED_CAPACITY');
  assert.equal(s.getBoxCrystals(a).boxCrystals.balance,7);assert.equal(s.getProfile(a).coins,99999);
});
test('paid turn survives restart and Shanghai midnight, free turns take priority; yesterday’s offer can never debit again',t=>{
  const x=fixture(t),a=x.user(),s=x.core;topUp(x,a,16);const yesterday=x.reveal(a),intent=buyBody(yesterday.receiptId);
  const ticket=s.buyFarmFlipChance(a,intent).purchase,body={requestId:randomUUID(),cardIndex:5,chanceId:ticket.chanceId};
  x.advance(86400000);const fresh=createStore({filename:x.filename,now:x.now});
  try{
    const board=fresh.getFarmFlip(a).farmFlip;
    assert.ok(board.paidReady);assert.equal(board.chanceId,null);assert.equal(board.remaining,1);assert.equal(board.lastResult,null);
    rejected(()=>fresh.revealFarmFlip(a,body),'FLIP_BOARD_CHANGED');
    rejected(()=>fresh.buyFarmFlipChance(a,buyBody(yesterday.receiptId)),'FLIP_BOARD_CHANGED');
    const today=x.reveal(a,3);assert.equal(today.farmFlip.chanceId,body.chanceId);assert.equal(today.farmFlip.remaining,1);
    assert.equal(fresh.buyFarmFlipChance(a,intent).boxCrystals.balance,8);
    const paid=fresh.revealFarmFlip(a,body);
    assert.equal(paid.farmFlip.remaining,0);assert.equal(paid.farmFlip.canBuy,true);assert.equal(paid.boxCrystals.balance,8);
    assert.equal(Object.values(paid.farm.seeds).reduce((a,b)=>a+b,0),6);
    x.advance(86400000);assert.equal(fresh.revealFarmFlip(a,body).farmFlip.remaining,1);
    rejected(()=>fresh.buyFarmFlipChance(a,buyBody(paid.receiptId)),'FLIP_BOARD_CHANGED');
  }finally{fresh.close();}
});
test('failed credit issue or failed seed write rolls back its entire transaction; a retry can still succeed',t=>{
  const x=fixture(t),a=x.user();topUp(x,a,8);
  const free=x.reveal(a),s=x.core,intent=buyBody(free.receiptId),snapshot=crystalRows(x);
  x.db.exec("CREATE TRIGGER fail_credit BEFORE INSERT ON farm_flip_chances BEGIN SELECT RAISE(ABORT,'injected payment failure'); END;");
  assert.throws(()=>s.buyFarmFlipChance(a,intent),/injected payment/);assert.equal(crystalRows(x),snapshot);
  x.db.exec('DROP TRIGGER fail_credit');
  const {chanceId}=s.buyFarmFlipChance(a,intent).purchase,second=crystalRows(x),body={requestId:randomUUID(),cardIndex:6,chanceId};
  x.db.exec("CREATE TRIGGER fail_bonus BEFORE UPDATE ON farms BEGIN SELECT RAISE(ABORT,'injected bonus failure'); END;");
  assert.throws(()=>s.revealFarmFlip(a,body),/injected bonus/);assert.equal(crystalRows(x),second);
  x.db.exec('DROP TRIGGER fail_bonus');assert.equal(s.getFarmFlip(a).farmFlip.chanceId,chanceId);
  assert.equal(s.revealFarmFlip(a,body).farmFlip.remaining,0);assert.equal(s.getBoxCrystals(a).boxCrystals.balance,0);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('two SQLite connections cannot debit the same offer or spend a paid chance twice',async t=>{
  const x=fixture(t),a=x.user(),s=x.core;topUp(x,a);const free=x.reveal(a);
  const offers=await race(x,a,[{buy:buyBody(free.receiptId)},{buy:buyBody(free.receiptId)}]);
  assert.equal(offers.filter(row=>row.ok).length,1);assert.equal(offers.find(row=>!row.ok).code,'FLIP_BOARD_CHANGED');
  assert.equal(s.getBoxCrystals(a).boxCrystals.balance,16);
  const chanceId=offers.find(row=>row.ok).receiptId;
  const hits=await race(x,a,[{cardIndex:0,requestId:randomUUID(),chanceId},{cardIndex:2,requestId:randomUUID(),chanceId}]);
  assert.equal(hits.filter(row=>row.ok).length,1);assert.equal(hits.find(row=>!row.ok).code,'FLIP_BOARD_CHANGED');
  assert.equal(Object.values(s.getFarm(a).farm.seeds).reduce((a,b)=>a+b,0),4);
  assert.equal(x.db.prepare('SELECT count(*) n FROM farm_flip_bonus_reveals').get().n,1);
});
