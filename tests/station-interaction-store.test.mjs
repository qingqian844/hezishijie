import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID,createHash} from 'node:crypto';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createStationInteractionStore,STATION_INTERACTION_RULES,STATION_INTERACTION_TARGET_POSITIONS} from '../server/station-interaction-store.mjs';
import {createCraftStore} from '../server/craft-store.mjs';

const version='local-station-interaction-v1';
const request=(targetId='station-trash',patch={})=>({targetId,action:targetId==='station-trash'?'search':'tickle',requestId:randomUUID(),version,...patch});
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function fixture(t,{persistent=false,noHook=false,targetPositions}={}){
  const testRoot=resolve(fileURLToPath(new URL('../work/test-databases/',import.meta.url)));
  let directory=null;if(persistent){mkdirSync(testRoot,{recursive:true});directory=mkdtempSync(resolve(testRoot,'station-interaction-store-'));}
  const filename=directory?resolve(directory,'isolated.sqlite'):':memory:',connections=[],calls=[];
  let time=Math.floor(2000000000000/86400000)*86400000+3600000,broken=false,hook=null;
  function connection(){
    const db=new DatabaseSync(filename);db.exec(`PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY,profile TEXT NOT NULL CHECK(json_valid(profile))) STRICT;
      CREATE TABLE IF NOT EXISTS mission_progress(account TEXT PRIMARY KEY REFERENCES users(account),data TEXT NOT NULL CHECK(json_valid(data)),updated_at INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS test_hook_calls(id TEXT PRIMARY KEY,account TEXT NOT NULL) STRICT;`);
    const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
    const profile=account=>{const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw Error('Unknown isolated account');return JSON.parse(row.profile);};
    const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const value=fn();db.exec('COMMIT');return value;}catch(error){db.exec('ROLLBACK');throw error;}};
    const persist=value=>{value.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(value),value.account);if(broken)throw Error('isolated persist failure');};
    const deps={db,one,run,transaction,now:()=>time,requireProfile:profile,persist,missionHooks:noHook?{}:{stationInteraction(p,event){calls.push(event.receiptId);return hook?.(p,event,{db,one,run})??{changed:false};}},...(targetPositions===undefined?{}:{targetPositions})};
    try{const c={db,one,run,profile,deps,store:createStationInteractionStore(deps)};connections.push(c);return c;}catch(error){db.close();throw error;}
  }
  let active=connection();
  t.after(()=>{for(const c of connections)if(c.db.isOpen)c.db.close();if(directory){const target=resolve(directory);assert.ok(target.startsWith(testRoot+sep)&&target.split(sep).at(-1).startsWith('station-interaction-store-'));rmSync(target,{recursive:true,force:true});}});
  const x={get store(){return active.store;},get db(){return active.db;},get deps(){return active.deps;},get now(){return time;},calls,one:(...args)=>active.one(...args),run:(...args)=>active.run(...args),profile:a=>active.profile(a),newConnection:connection,
    advance:ms=>time+=ms,setTime:value=>time=value,setHook:fn=>hook=fn,failPersist:value=>broken=value,
    close(){active.db.close();},reopen(){active=connection();return active;},
    user(account='1111111',patch={}){const p={account,name:'采集盒子',revision:1,scene:'1',server:1,visitOwner:'',x:630,y:295,direction:5,coins:3000,bankCoins:125,citizen:{level:4,xp:1000,honor:700,love:2,happiness:3,redFlowers:4,nextLevelXp:2400},inventory:{items:[['保留旧物','existing',3]],caps:[],transports:[],furniture:[],photos:[],gems:[],spirits:[]},outfit:{hat:'default'},...patch};active.run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(p));return account;},
    update(account,patch){const p=active.profile(account);Object.assign(p,patch);active.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);return p;},
    move(account,targetId){return this.update(account,STATION_INTERACTION_TARGET_POSITIONS[targetId]);},
    mission(account,data){active.run('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',account,JSON.stringify(data),time);},
    snapshot(){return JSON.stringify(['users','mission_progress','station_interaction_receipts','station_interaction_versions','test_hook_calls'].map(table=>active.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()));}
  };return x;
}
const rejects=(fn,code)=>assert.throws(fn,error=>error.code===code);

test('catalog distinguishes recovered verbs/materials from local geometry and unknown historical rates',t=>{
  const x=fixture(t),a=x.user(),before=x.snapshot(),data=x.store.getStationInteractions(a);
  assert.equal(x.snapshot(),before);assert.equal(data.station.owner.account,a);assert.equal(data.station.revision,0);
  assert.deepEqual(data.station.targets.map(v=>[v.id,v.action,v.material.id,v.material.name,v.material.quantity]),[['station-trash','search','71000008','彩色玻璃(碎)',1],['station-dog','tickle','71000014','幼毛虫',1]]);
  assert.equal(data.station.targets[0].available,true);assert.equal(data.station.targets[1].unavailableReason,'distance');
  assert.deepEqual({...STATION_INTERACTION_TARGET_POSITIONS['station-trash']},{x:630,y:295});assert.deepEqual({...STATION_INTERACTION_TARGET_POSITIONS['station-dog']},{x:765,y:345});
  assert.equal(data.station.rules.coordinateSystem,'avatar-top-left');assert.equal(data.station.rules.original.dropRate,null);assert.equal(data.station.rules.original.taskTiming,null);assert.ok(Object.isFrozen(STATION_INTERACTION_RULES.original));
});

test('trash search adds one real craft material and leaves every other asset and wallet value unchanged',t=>{
  const x=fixture(t),a=x.user(),before=x.profile(a),body=request(),r=x.store.stationInteractionAction(a,body),after=x.profile(a);
  assert.deepEqual(after.inventory.items,[['保留旧物','existing',3],['彩色玻璃(碎)','71000008',3]]);
  const expected=structuredClone(before);expected.inventory.items.push(['彩色玻璃(碎)','71000008',3]);expected.revision++;
  assert.deepEqual(after,expected);assert.equal(r.replayed,false);assert.equal(r.changed,false);assert.equal(r.receipt.requestId,body.requestId);assert.match(r.receipt.id,/^station-interaction:[a-f0-9-]{36}$/);
  assert.equal(r.station.revision,1);assert.equal(r.station.dailyUsed,1);assert.equal(r.station.targets[0].cooldownUntil,x.now+60000);
  const row=x.one('SELECT * FROM station_interaction_receipts'),proof=JSON.parse(row.detail);
  assert.equal(row.rules_version,version);assert.equal(row.material_id,'71000008');assert.equal(row.quantity,1);assert.equal(proof.before.materialCount,0);assert.equal(proof.after.materialCount,1);
  assert.equal(proof.before.itemsHash,digest(before.inventory.items));assert.equal(proof.after.itemsHash,digest(after.inventory.items));assert.deepEqual(proof.wallet,proof.before.wallet);assert.deepEqual(proof.wallet,proof.after.wallet);
  assert.deepEqual(proof.position,{x:630,y:295});assert.deepEqual(proof.targetPosition,{x:630,y:295});assert.equal(proof.missionContext,null);
});

test('dog tickle produces the original caterpillar identity rather than a feeding or cleaning result',t=>{
  const x=fixture(t),a=x.user();x.move(a,'station-dog');const r=x.store.stationInteractionAction(a,request('station-dog'));
  assert.deepEqual(r.receipt.material,{id:'71000014',name:'幼毛虫',quantity:1});assert.deepEqual(x.profile(a).inventory.items.at(-1),['幼毛虫','71000014',3]);assert.equal(r.receipt.action,'tickle');
});

test('only the exact version, UUID nonce and target/verb pairing are accepted',t=>{
  const x=fixture(t),a=x.user(),before=x.snapshot();
  for(const [patch,code] of [[{version:'original-flash'},'STATION_VERSION'],[{requestId:'short'},'STATION_REQUEST'],[{targetId:'unknown'},'STATION_ACTION'],[{action:'clean'},'STATION_ACTION'],[{targetId:'station-dog',action:'search'},'STATION_ACTION']])rejects(()=>x.store.stationInteractionAction(a,request('station-trash',patch)),code);
  assert.equal(x.snapshot(),before);assert.equal(x.calls.length,0);
});

test('untrusted amount, material, identity, position, point, success and receipt fields cannot create a record',t=>{
  const x=fixture(t),a=x.user(),before=x.snapshot();
  for(const key of ['quantity','materialId','account','owner','server','x','y','taskPoint','success','receiptId','missionContext','price'])rejects(()=>x.store.stationInteractionAction(a,{...request(),[key]:1}),'UNKNOWN_FIELD');
  rejects(()=>x.store.stationInteractionAction(a,Object.assign(Object.create({inherited:true}),request())),'UNKNOWN_FIELD');
  rejects(()=>x.store.stationInteractionAction(a,JSON.parse(JSON.stringify({...request(),__proto__:null}).replace('{','{"__proto__":{},'))),'UNKNOWN_FIELD');
  assert.equal(x.snapshot(),before);
});

test('scene, station and foreign-owner checks use the current server profile and never alter it on failure',t=>{
  const x=fixture(t),a=x.user();
  for(const patch of [{scene:'coffee2'},{scene:'101'},{server:0},{server:121},{server:'1'},{visitOwner:'2222222'}]){x.update(a,{scene:'1',server:1,visitOwner:'',...patch});const before=x.snapshot();rejects(()=>x.store.stationInteractionAction(a,request()),'STATION_SCENE');assert.equal(x.snapshot(),before);}
  x.update(a,{scene:'1',server:120,visitOwner:a});const r=x.store.stationInteractionAction(a,request());assert.equal(r.receipt.material.id,'71000008');assert.equal(x.one('SELECT visit_owner FROM station_interaction_receipts').visit_owner,'');
});

test('distance uses top-left coordinates, accepts the 64px boundary and rejects a point beyond it',t=>{
  const x=fixture(t),a=x.user('1111111',{x:694,y:295});x.store.stationInteractionAction(a,request());
  const b=x.user('2222222',{x:694.001,y:295}),before=x.snapshot();rejects(()=>x.store.stationInteractionAction(b,request()),'STATION_DISTANCE');assert.equal(x.snapshot(),before);
  for(const p of [{x:NaN,y:295},{x:630,y:Infinity},{x:-1,y:295},{x:630,y:641}]){x.update(b,p);rejects(()=>x.store.stationInteractionAction(b,request()),'STATION_DISTANCE');}
});

test('same nonce is a confirmation after a later scene/profile change and does not call the hook or consume a second allowance',t=>{
  const x=fixture(t),a=x.user(),body=request(),first=x.store.stationInteractionAction(a,body);
  x.update(a,{scene:'book',coins:3017,revision:9});const before=x.snapshot(),again=x.store.stationInteractionAction(a,body);
  assert.equal(again.receipt.id,first.receipt.id);assert.equal(again.replayed,true);assert.equal(again.changed,false);assert.equal(again.receipt.mission.changed,false);assert.equal(again.profile.scene,'book');assert.equal(again.profile.coins,3017);assert.equal(again.profile.revision,9);
  assert.equal(again.station.dailyUsed,1);assert.equal(x.calls.length,1);assert.equal(x.snapshot(),before);
});

test('same nonce cannot be reassigned to a different target and another account has its own nonce namespace',t=>{
  const x=fixture(t),a=x.user(),b=x.user('2222222'),body=request(),first=x.store.stationInteractionAction(a,body),before=x.snapshot();
  rejects(()=>x.store.stationInteractionAction(a,{...body,targetId:'station-dog',action:'tickle'}),'STATION_REQUEST_CONFLICT');assert.equal(x.snapshot(),before);
  const other=x.store.stationInteractionAction(b,body);assert.notEqual(other.receipt.id,first.receipt.id);assert.equal(other.profile.account,b);assert.equal(x.profile(a).inventory.items.length,2);assert.equal(x.profile(b).inventory.items.length,2);
});

test('per-object cooldown is independent and its exact boundary allows the next real interaction',t=>{
  const x=fixture(t),a=x.user();x.store.stationInteractionAction(a,request());const before=x.snapshot();rejects(()=>x.store.stationInteractionAction(a,request()),'STATION_COOLDOWN');assert.equal(x.snapshot(),before);
  x.move(a,'station-dog');x.store.stationInteractionAction(a,request('station-dog'));x.move(a,'station-trash');x.advance(59999);rejects(()=>x.store.stationInteractionAction(a,request()),'STATION_COOLDOWN');x.advance(1);
  assert.equal(x.store.stationInteractionAction(a,request()).station.dailyUsed,3);
});

test('the UTC daily limit covers both objects, replay is free, and the next UTC day can gather again',t=>{
  const x=fixture(t),a=x.user();let replay;
  for(let i=0;i<20;i++){const id=i%2?'station-dog':'station-trash';x.move(a,id);const body=request(id),r=x.store.stationInteractionAction(a,body);if(i===0)replay={body,id:r.receipt.id};x.advance(60000);}
  x.move(a,'station-trash');const before=x.snapshot();rejects(()=>x.store.stationInteractionAction(a,request()),'STATION_DAILY_LIMIT');assert.equal(x.snapshot(),before);
  const old=x.store.stationInteractionAction(a,replay.body);assert.equal(old.receipt.id,replay.id);assert.equal(old.station.dailyUsed,20);
  x.setTime(old.station.dayResetsAt);const next=x.store.stationInteractionAction(a,request());assert.equal(next.station.dailyUsed,1);assert.equal(x.one('SELECT COUNT(*) AS n FROM station_interaction_receipts').n,21);
});

test('material capacity rejects a full backpack without a receipt or cooldown; invalid inventory also fails closed',t=>{
  const x=fixture(t),a=x.user();x.update(a,{inventory:{...x.profile(a).inventory,items:Array.from({length:9999},()=>['旧材料','existing',3])}});
  x.store.stationInteractionAction(a,request());assert.equal(x.profile(a).inventory.items.length,10000);x.advance(60000);const before=x.snapshot();rejects(()=>x.store.stationInteractionAction(a,request()),'STATION_INVENTORY_FULL');assert.equal(x.snapshot(),before);
  x.update(a,{inventory:{items:{}}});assert.equal(x.store.getStationInteractions(a).station.targets[0].unavailableReason,'inventory');rejects(()=>x.store.stationInteractionAction(a,request()),'STATION_INVENTORY');
});

test('typed hook sees the uncommitted receipt, saved input and mutable output with actual current mission context',t=>{
  const x=fixture(t),a=x.user(),context={activeId:'1018',step:1,dialogueIndex:0,acceptedAt:x.now-100};x.mission(a,context);
  x.setHook((p,event,{one,run})=>{const row=one('SELECT * FROM station_interaction_receipts WHERE receipt_id=? AND account=?',event.receiptId,a),proof=JSON.parse(row.detail),saved=JSON.parse(one('SELECT profile FROM users WHERE account=?',a).profile);
    assert.deepEqual(proof.missionContext,context);assert.equal(saved.inventory.items.length,1);assert.equal(p.inventory.items.length,2);assert.equal(proof.revisionBefore,saved.revision);assert.deepEqual(proof.wallet.citizen,saved.citizen);
    run('INSERT INTO test_hook_calls VALUES(?,?)',event.receiptId,a);return {changed:true,missions:{active:{id:'1018',step:3}}};});
  const r=x.store.stationInteractionAction(a,request());assert.equal(r.changed,true);assert.equal(r.receipt.mission.changed,true);assert.equal(r.missions.active.step,3);assert.equal(x.one('SELECT COUNT(*) AS n FROM test_hook_calls').n,1);
});

test('early interaction context remains null and replay after later task acceptance cannot re-enter the typed hook',t=>{
  const x=fixture(t),a=x.user(),body=request();x.store.stationInteractionAction(a,body);x.mission(a,{activeId:'1018',step:1,dialogueIndex:0,acceptedAt:x.now+1});x.advance(2);
  const before=x.snapshot(),r=x.store.stationInteractionAction(a,body);assert.equal(r.changed,false);assert.equal(x.calls.length,1);assert.equal(JSON.parse(x.one('SELECT detail FROM station_interaction_receipts').detail).missionContext,null);assert.equal(x.snapshot(),before);
});

test('hook failure rolls back the receipt, version, hook writes and inventory, then the same nonce can succeed once',t=>{
  const x=fixture(t),a=x.user(),body=request(),before=x.snapshot();x.setHook((p,event,{run})=>{run('INSERT INTO test_hook_calls VALUES(?,?)',event.receiptId,a);throw Error('isolated task failure');});
  assert.throws(()=>x.store.stationInteractionAction(a,body),/isolated task failure/);assert.equal(x.snapshot(),before);x.setHook(null);x.store.stationInteractionAction(a,body);assert.equal(x.profile(a).inventory.items.length,2);assert.equal(x.one('SELECT COUNT(*) AS n FROM station_interaction_receipts').n,1);
});

test('persistence failure rolls back all earlier writes and leaves no consumed nonce or allowance',t=>{
  const x=fixture(t),a=x.user(),body=request(),before=x.snapshot();x.failPersist(true);assert.throws(()=>x.store.stationInteractionAction(a,body),/isolated persist failure/);assert.equal(x.snapshot(),before);
  x.failPersist(false);assert.equal(x.store.stationInteractionAction(a,body).station.dailyUsed,1);assert.equal(x.profile(a).revision,2);
});

test('a hook cannot award extra coins or add extra materials and async hooks cannot escape the transaction',t=>{
  const x=fixture(t),a=x.user(),before=x.snapshot();
  for(const hook of [p=>{p.coins++;return {changed:true};},p=>{p.inventory.items.push(['额外物品','forged',3]);return {};},()=>Promise.resolve({changed:true})]){x.setHook(hook);assert.throws(()=>x.store.stationInteractionAction(a,request()),error=>error.code==='STATION_HOOK_MUTATION'||/synchronously/.test(error.message));assert.equal(x.snapshot(),before);}
});

test('missing optional task hook still produces the real material without claiming task progress',t=>{
  const x=fixture(t,{noHook:true}),a=x.user();const r=x.store.stationInteractionAction(a,request());assert.equal(r.changed,false);assert.equal(r.missions,undefined);assert.equal(r.profile.inventory.items.at(-1)[1],'71000008');
});

test('real SQLite STRICT and target pairing constraints reject corrupted durable evidence',t=>{
  const x=fixture(t),a=x.user(),body=request();x.store.stationInteractionAction(a,body);const before=x.snapshot();
  assert.throws(()=>x.run("UPDATE station_interaction_receipts SET action='tickle' WHERE account=?",a),/CHECK/);assert.equal(x.snapshot(),before);
  assert.throws(()=>x.run("UPDATE station_interaction_receipts SET quantity='not-an-integer' WHERE account=?",a));assert.equal(x.snapshot(),before);
});

test('persistent reopen preserves real output, receipt, cooldown and versions',t=>{
  const x=fixture(t,{persistent:true}),a=x.user(),body=request(),first=x.store.stationInteractionAction(a,body);x.close();x.reopen();
  assert.equal(x.store.stationInteractionAction(a,body).receipt.id,first.receipt.id);assert.equal(x.profile(a).inventory.items.length,2);assert.equal(x.store.getStationInteractions(a).station.revision,1);rejects(()=>x.store.stationInteractionAction(a,request()),'STATION_COOLDOWN');
  x.advance(60000);assert.equal(x.store.stationInteractionAction(a,request()).station.revision,2);
});

test('two independent SQLite connections confirm the same nonce and serialize cooldown without duplicate output',t=>{
  const x=fixture(t,{persistent:true}),a=x.user(),other=x.newConnection(),body=request(),first=x.store.stationInteractionAction(a,body),second=other.store.stationInteractionAction(a,body);
  assert.equal(second.receipt.id,first.receipt.id);assert.equal(second.replayed,true);assert.equal(other.profile(a).inventory.items.length,2);rejects(()=>other.store.stationInteractionAction(a,request()),'STATION_COOLDOWN');assert.equal(x.one('SELECT COUNT(*) AS n FROM station_interaction_receipts').n,1);
});

test('gathered glass and caterpillars are consumed by the existing real cap recipe, without substituting synthetic gather receipts',t=>{
  const x=fixture(t,{noHook:true}),a=x.user();x.update(a,{inventory:{...x.profile(a).inventory,items:[['丫丫棍','71000017',3],['丫丫棍','71000017',3]]}});
  for(let i=0;i<3;i++){if(i<2){x.move(a,'station-trash');x.store.stationInteractionAction(a,request());}x.move(a,'station-dog');x.store.stationInteractionAction(a,request('station-dog'));x.advance(60000);}
  assert.equal(x.profile(a).coins,3000);assert.equal(x.one('SELECT COUNT(*) AS n FROM station_interaction_receipts').n,5);
  const craft=createCraftStore(x.deps),r=craft.craftItem(a,{recipeId:'10276',requestId:randomUUID()});assert.equal(r.item.name,'黑墨水');assert.equal(r.profile.coins,2900);assert.equal(r.profile.inventory.items.length,0);assert.equal(r.profile.inventory.caps[0][0],'10276');
  assert.equal(x.one('SELECT COUNT(*) AS n FROM craft_receipts').n,1);assert.equal(x.one('SELECT COUNT(*) AS n FROM station_interaction_receipts').n,5);
});

test('only complete server-owned fixture positions may override catalog placement',t=>{
  assert.throws(()=>fixture(t,{targetPositions:{'station-trash':{x:1,y:1}}}),/Every station interaction target/);
  const x=fixture(t,{targetPositions:{'station-trash':{x:100,y:200},'station-dog':{x:300,y:400}}}),a=x.user('1111111',{x:100,y:200});assert.equal(x.store.getStationInteractions(a).station.targets[0].available,true);assert.equal(x.store.stationInteractionAction(a,request()).receipt.material.id,'71000008');
});
