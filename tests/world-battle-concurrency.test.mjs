import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {createWorldBattleStore} from '../server/world-battle-store.mjs';
import {WORLD_BATTLE_RULES as R} from '../server/world-battle-catalog.mjs';

function connect(filename,clock){const db=new DatabaseSync(filename,{timeout:5000});db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,profile TEXT NOT NULL CHECK(json_valid(profile))) STRICT;');const one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a),requireProfile=a=>JSON.parse(one('SELECT profile FROM users WHERE account=?',a).profile),store=createWorldBattleStore({db,one,run,requireProfile,now:clock,persist:p=>{p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);},getPresence:a=>{const p=requireProfile(a);return {online:true,authenticated:true,scene:p.scene,server:p.server};},transaction:fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}});return {db,one,run,requireProfile,store};}
if(!isMainThread){const x=connect(workerData.filename,()=>workerData.now);parentPort.postMessage({ready:true});const signal=new Int32Array(workerData.signal);Atomics.wait(signal,0,0);try{const result=x.store.worldBattleAction(workerData.account,workerData.body);parentPort.postMessage({result:{replayed:result.replayed,receipt:result.receipt}});}catch(e){parentPort.postMessage({error:{code:e.code,message:e.message}});}finally{x.db.close();}}
else{
 function fixture(t){const dir=mkdtempSync(join(tmpdir(),'box-world-battle-race-')),filename=join(dir,'world.sqlite');let time=2000000000000;const x=connect(filename,()=>time);for(const account of ['1000001','1000002']){const p={account,name:'并发盒子',server:1,scene:'stonehenge',coins:3000,bankCoins:0,revision:0,inventory:{items:[],caps:[],gems:[],transports:[],furniture:[],spirits:[],photos:[]},outfit:{hat:'default'}};x.run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(p));x.store.worldBattleAction(account,{action:'camp-choose',camp:'konglong',requestId:randomUUID()});p.outfit.hat='konglong';p.inventory.caps=[['konglong','恐龙',0,0]];p.scene='ditch';x.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);}t.after(()=>{x.db.close();const target=resolve(dir);assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-world-battle-race-'));rmSync(target,{recursive:true,force:true});});return {...x,filename,get now(){return time;},advance:ms=>time+=ms,action:(a,b)=>x.store.worldBattleAction(a,{requestId:randomUUID(),...b})};}
 async function race(x,attempts){const signal=new SharedArrayBuffer(4),workers=attempts.map(([account,body])=>new Worker(new URL(import.meta.url),{workerData:{filename:x.filename,now:x.now,signal,account,body}}));const exits=workers.map(worker=>new Promise(resolve=>worker.on('exit',resolve))),results=workers.map(worker=>new Promise((resolve,reject)=>{worker.on('error',reject);worker.on('message',message=>{if(message.result||message.error)resolve(message);});}));await Promise.all(workers.map(worker=>new Promise((resolve,reject)=>{worker.on('error',reject);worker.on('message',message=>{if(message.ready)resolve();});})));Atomics.store(new Int32Array(signal),0,1);Atomics.notify(new Int32Array(signal),0,workers.length);const messages=await Promise.all(results);await Promise.all(exits);return messages;}
 test('two SQLite worker connections submitting the same purchase nonce debit once',async t=>{const x=fixture(t),body={action:'boss-supply',weapon:'fireball',requestId:randomUUID()},results=await race(x,[['1000001',body],['1000001',body]]);assert.ok(results.every(x=>x.result));assert.deepEqual(results.map(x=>x.result.replayed).sort(),[false,true]);const p=x.requireProfile('1000001');assert.equal(p.coins,2990);assert.equal(p.inventory.items.find(r=>r[1]==='fireball')[3],10);assert.equal(x.one('SELECT packs FROM world_battle_supply WHERE account=?','1000001').packs,1);});
 test('two SQLite worker connections purchasing different packets preserve both inventory and wallet updates',async t=>{const x=fixture(t),results=await race(x,[['1000001',{action:'boss-supply',weapon:'fireball',requestId:randomUUID()}],['1000001',{action:'boss-supply',weapon:'icebomb',requestId:randomUUID()}]]);assert.ok(results.every(x=>x.result));const p=x.requireProfile('1000001');assert.equal(p.coins,2980);assert.deepEqual(p.inventory.items.map(r=>r[1]).sort(),['fireball','icebomb']);assert.equal(x.one('SELECT packs FROM world_battle_supply WHERE account=?','1000001').packs,2);});
 test('simultaneous final boss hits produce one KO, one debit and one durable reward',async t=>{const x=fixture(t);for(const a of ['1000001','1000002'])for(let i=0;i<2;i++)x.action(a,{action:'boss-supply',weapon:'fireball'});const bossId=x.action('1000001',{action:'boss-start'}).worldBattles.boss.id;x.advance(R.boss.warnMs);x.store.sweepWorldBattles();for(let i=0;i<11;i++){if(i)x.advance(R.boss.hitMs);x.action('1000001',{action:'boss-hit',bossId,weapon:'fireball'});}const count=p=>p.inventory.items.filter(r=>r[1]==='fireball').reduce((n,r)=>n+r[3],0),before=count(x.requireProfile('1000001'))+count(x.requireProfile('1000002'));x.advance(R.boss.hitMs);const results=await race(x,['1000001','1000002'].map(a=>[a,{action:'boss-hit',bossId,weapon:'fireball',requestId:randomUUID()}]));assert.equal(results.filter(x=>x.result).length,1);assert.equal(results.filter(x=>x.error?.code==='WORLD_BATTLE_BOSS_NOT_LIVE').length,1);assert.equal(count(x.requireProfile('1000001'))+count(x.requireProfile('1000002')),before-1);assert.equal(x.store.getWorldBattles('1000001').worldBattles.boss.hp,0);const awards=x.db.prepare('SELECT * FROM world_battle_awards').all();assert.equal(awards.filter(a=>a.account==='1000001').length,1);assert.ok(awards.length<=2);assert.ok(awards.every(a=>a.coins===R.boss.rewardCoins));
  for(const a of ['1000001','1000002']){
   const won=awards.some(w=>w.account===a);
   const stones=x.requireProfile(a).inventory.items.filter(row=>row[1]==='12125');
   assert.deepEqual(stones,won?[['填海石','12125',3,1]]:[]);
   const b=x.store.getWorldBattles(a).worldBattles.boss;
   assert.equal(b.myStone,won?true:null);assert.ok(!('stones' in b));
  }});
 test('two concurrent basket clicks share one daily receipt even with different nonces',async t=>{
  const x=fixture(t),a='1000001',p=x.requireProfile(a);p.scene='beach';x.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),a);
  x.advance(Date.parse('2033-06-01T15:00:00+08:00')-x.now);
  const claim=()=>({action:'basket-claim',weapon:'fireball',server:1,scene:'beach',requestId:randomUUID()});
  const replies=await race(x,[[a,claim()],[a,claim()]]);
  assert.equal(replies.filter(x=>x.result).length,1);
  assert.equal(replies.find(x=>x.error).error.code,'WORLD_BATTLE_ALREADY_CLAIMED');
  assert.equal(x.one('SELECT count(*) n FROM world_ammo_claims').n,1);
  assert.deepEqual(x.requireProfile(a).inventory.items,[['火球','fireball',3,200]]);
 });
}
