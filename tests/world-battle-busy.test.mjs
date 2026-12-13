import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {createWorldBattleStore} from '../server/world-battle-store.mjs';
import {WORLD_BATTLE_RULES as R} from '../server/world-battle-catalog.mjs';

function fixture(t){
  const directory=mkdtempSync(join(tmpdir(),'box-world-busy-')),db=new DatabaseSync(join(directory,'world.sqlite')),presence=new Map();let time=2000000000000,depth=0,checks=0;
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL CHECK(json_valid(profile))) STRICT; CREATE TABLE other_combat(account TEXT PRIMARY KEY REFERENCES users(account),state INTEGER NOT NULL) STRICT;');
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args),profile=account=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
  const store=createWorldBattleStore({db,one,run,requireProfile:profile,persist:p=>{p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);},getPresence:a=>presence.get(a),now:()=>time,isOtherCombatBusy:account=>{assert.equal(depth,1,'admission sees other combat inside the write transaction');checks++;const state=one('SELECT state FROM other_combat WHERE account=?',account)?.state;if(state===2)throw Error('isolated other combat state failure');return state===1;},transaction:fn=>{db.exec('BEGIN IMMEDIATE');depth++;try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}finally{depth--;}}});
  function user(account,scene='stonehenge'){const p={account,name:'互斥盒子'+account,scene,server:1,x:512,y:400,coins:3000,bankCoins:0,revision:0,inventory:{caps:[],items:[],gems:[],furniture:[],transports:[],spirits:[],photos:[]},outfit:{hat:'default'}};run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(p));presence.set(account,{online:true,authenticated:true,scene,server:1});return account;}
  function move(account,scene){const p=profile(account);p.scene=scene;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);presence.set(account,{online:true,authenticated:true,scene,server:1});}
  const action=(account,body)=>store.worldBattleAction(account,{requestId:randomUUID(),...body});
  function fighter(account){action(account,{action:'camp-choose',camp:'konglong'});move(account,'ditch');action(account,{action:'boss-supply',weapon:'fireball'});}
  t.after(()=>{db.close();const target=resolve(directory);assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-world-busy-'));rmSync(target,{recursive:true,force:true});});
  return {store,db,one,profile,user,move,action,fighter,presence,advance:ms=>time+=ms,busy:(a,state)=>run('INSERT INTO other_combat VALUES(?,?) ON CONFLICT(account) DO UPDATE SET state=excluded.state',a,state),checks:()=>checks};
}
const busy=fn=>assert.throws(fn,{code:'WORLD_BATTLE_BUSY'});

test('other combat rejects boss and saolei admission atomically and the same uncommitted nonce can later enter',t=>{
  const x=fixture(t),a=x.user('1000001'),b=x.user('1000002','boomzone');x.fighter(a);const before=x.profile(a),start={action:'boss-start',requestId:randomUUID()},join={action:'saolei-join',suit:'purple',requestId:randomUUID()};x.busy(a,1);x.busy(b,1);
  busy(()=>x.store.worldBattleAction(a,start));busy(()=>x.store.worldBattleAction(b,join));assert.deepEqual(x.profile(a),before);assert.equal(x.one('SELECT COUNT(*) AS n FROM world_battle_rooms').n,0);for(const body of [start,join])assert.equal(x.one('SELECT COUNT(*) AS n FROM world_battle_requests WHERE request_id=?',body.requestId).n,0);
  assert.equal(x.checks(),2);x.busy(a,0);x.busy(b,0);assert.equal(x.store.worldBattleAction(a,start).worldBattles.boss.state,'warning');assert.equal(x.store.worldBattleAction(b,join).worldBattles.saolei.members.length,1);assert.deepEqual(x.profile(a),before);assert.equal(x.checks(),4);
});

test('busy denial and trusted callback failure roll back timer advancement, ammo and receipts, while committed replay stays recoverable',t=>{
  const x=fixture(t),a=x.user('1000001');x.fighter(a);const id=x.action(a,{action:'boss-start'}).worldBattles.boss.id;x.advance(R.boss.warnMs);const body={action:'boss-hit',bossId:id,weapon:'fireball',requestId:randomUUID()},before=x.profile(a),room=x.one('SELECT data FROM world_battle_rooms').data;
  for(const state of [1,2]){x.busy(a,state);if(state===1)busy(()=>x.store.worldBattleAction(a,body));else assert.throws(()=>x.store.worldBattleAction(a,body),/other combat state failure/);assert.deepEqual(x.profile(a),before);assert.equal(x.one('SELECT data FROM world_battle_rooms').data,room,'pre-check settle is rolled back');assert.equal(x.one('SELECT COUNT(*) AS n FROM world_battle_requests WHERE request_id=?',body.requestId).n,0);}
  x.busy(a,0);const committed=x.store.worldBattleAction(a,body);assert.equal(committed.worldBattles.boss.hp,R.boss.hp-R.boss.damage);assert.equal(x.profile(a).inventory.items.find(i=>i[1]==='fireball')[3],R.boss.supplyQty-1);const after=x.profile(a),checks=x.checks();x.busy(a,2);const replay=x.store.worldBattleAction(a,body);assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,committed.receipt);assert.deepEqual(x.profile(a),after);assert.equal(x.checks(),checks,'receipt recovery does not consult a new combat');
});

test('busy checks never block getters, authoritative sweep, supply or leaving and presence cleanup',t=>{
  const x=fixture(t),a=x.user('1000001'),b=x.user('1000002','boomzone'),c=x.user('1000003','boomzone');x.fighter(a);x.action(b,{action:'saolei-join',suit:'purple'});x.action(c,{action:'saolei-join',suit:'red'});assert.equal(x.store.isWorldBattleBusy(b),true);const checks=x.checks();for(const account of [a,b,c])x.busy(account,2);
  x.store.getWorldBattles(b);x.store.getWorldBattleSpeed(b);x.store.isWorldBattleBusy(b);x.action(a,{action:'boss-supply',weapon:'fireball'});x.store.sweepWorldBattles();x.action(b,{action:'saolei-leave'});assert.equal(x.store.getWorldBattles(c).worldBattles.saolei.phase,'rest');assert.equal(x.store.isWorldBattleBusy(c),false);x.presence.delete(c);x.store.worldBattlePresenceChanged(c);assert.equal(x.store.getWorldBattles(c).worldBattles.saolei.members.length,0);assert.equal(x.checks(),checks);assert.equal(x.one('SELECT COUNT(*) AS n FROM world_battle_awards').n,0);
});
