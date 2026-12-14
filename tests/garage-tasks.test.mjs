import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {hashPassword} from '../server/auth.mjs';
import {GARAGE_TIRE as tire,GARAGE_TASKS as T,GARAGE_RULES as R,garageXpForLevel} from '../server/garage-catalog.mjs';
const testPasswordHash=await hashPassword('garage-only-temporary-test-password');

function fixture(t){
 const base=resolve('work/test-databases');mkdirSync(base,{recursive:true});const dir=mkdtempSync(join(base,'garage-tasks-')),filename=join(dir,'world.sqlite');
 let time=2000000000000,serial=7200000,store;const open=()=>store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial)});open();
 t.after(()=>{store.close();const target=resolve(dir);assert.ok(target.startsWith(base+sep));rmSync(target,{recursive:true,force:true});});
 const user=()=>store.createUser({name:'车库任务盒子',passwordHash:testPasswordHash}).account;
 const a=user(),b=user(),action=(account,body)=>store.garageAction(account,body);
 const raw=account=>{const db=new DatabaseSync(filename);try{return JSON.parse(db.prepare('SELECT data FROM garage_state WHERE account=?').get(account).data);}finally{db.close();}};
 const put=(account,data)=>{const db=new DatabaseSync(filename);try{db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(data),account);}finally{db.close();}};
 return {a,b,filename,raw,put,get store(){return store;},action,advance(ms){time+=ms;},reopen(){store.close();open();},prepare(account=a){action(account,{action:'claimStarter'});action(account,{action:'installToolbox'});},collect(account=a){time+=R.equipmentMs;return action(account,{action:'collectEnergy'});},claim(id,account=a){return action(account,{action:'claimTask',taskId:id});}};
}
const rejected=(fn,code)=>assert.throws(fn,error=>error.code===code);

test('task IDs are explicitly local while recorded collection targets and three rewards remain exact',()=>{
 assert.deepEqual(T.map(t=>[t.name,t.target,t.reward.energy,t.reward.garageXp,t.reward.wrenches]),[['初来乍到',1,200,5,3],['白手起家',1,210,6,3],['颗粒归仓[1星]',5,200,20,3]]);
 assert.ok(T.every(t=>t.id.startsWith('garage-')&&t.provenance==='video-i-observed-local-id'));
});
test('only successful mature production advances a task; early, foreign-field and reward injections cannot count or pay',t=>{
 const x=fixture(t);x.prepare();const before=x.store.getGarage(x.a);rejected(()=>x.claim(T[0].id),'GARAGE_TASK_NOT_READY');rejected(()=>x.claim(T[1].id),'GARAGE_TASK_LOCKED');
 rejected(()=>x.action(x.a,{action:'collectEnergy'}),'GARAGE_EQUIPMENT_NOT_READY');
 for(const body of [{action:'collectEnergy',count:5},{action:'collectEnergy',owner:x.b},{action:'claimTask',taskId:T[0].id,progress:1},{action:'claimTask',taskId:T[0].id,reward:{energy:99999}},{action:'claimTask',taskId:T[0].id,account:x.b}])rejected(()=>x.action(x.a,body),'GARAGE_FIELDS');
 assert.deepEqual(x.store.getGarage(x.a),before);x.collect();assert.equal(x.store.getGarage(x.a).garage.tasks.active.progress,1);rejected(()=>x.action(x.a,{action:'collectEnergy'}),'GARAGE_EQUIPMENT_NOT_READY');assert.equal(x.store.getGarage(x.a).garage.tasks.active.progress,1);
});
test('three sequential tasks use fresh collection counters and atomic one-time receipts, with no wallet or old-transport reward',t=>{
 const x=fixture(t);x.prepare();const before=x.store.getProfile(x.a);let final;
 for(const task of T){
  assert.equal(x.store.getGarage(x.a).garage.tasks.active.id,task.id);assert.equal(x.store.getGarage(x.a).garage.tasks.active.progress,0);
  const wheel=task.source===tire.id;
  if(wheel)x.action(x.a,{action:'unlockTire'});
  for(let n=0;n<task.target;n++){const r=wheel?x.action(x.a,{action:'collectTire'}):x.collect();assert.equal(r.garage.tasks.active.progress,n+1);if(n<task.target-1)rejected(()=>x.claim(task.id),'GARAGE_TASK_NOT_READY');}
  const ready=x.store.getGarage(x.a).garage;final=x.claim(task.id);assert.equal(final.garage.energy,ready.energy+task.reward.energy);assert.equal(final.garage.wrenches,ready.wrenches+3);assert.equal(final.garage.xp,ready.xp+task.reward.garageXp);assert.ok(final.taskReceipt.receiptId);
  rejected(()=>x.claim(task.id),'GARAGE_TASK_CLAIMED');
 }
 assert.equal(final.garage.tasks.active,null);assert.equal(final.garage.tasks.completed,true);assert.equal(final.garage.tasks.claimed.length,3);assert.equal(final.garage.energy,5000+6*R.equipmentEnergy+610-tire.price+tire.energy);assert.equal(final.profile.coins,before.coins);assert.deepEqual(final.profile.inventory,before.inventory);assert.deepEqual(final.profile.outfit,before.outfit);
});
test('migration preserves all old progress and gives no retroactive counts; new counts and receipts survive closing the SQLite file',t=>{
 const x=fixture(t);x.prepare();const old=x.raw(x.a);delete old.tasks;old.version=1;old.xp=213;old.energy=8765;old.wrenches=42;old.tutorial.raced=true;old.legacyUnknown={keep:'preserved'};x.put(x.a,old);x.reopen();
 let read=x.store.getGarage(x.a).garage;assert.equal(read.tasks.active.progress,0);assert.equal(read.xp,213);assert.equal(read.energy,8765);assert.equal(read.wrenches,42);assert.equal(read.tutorial.raced,true);
 x.collect();x.reopen();assert.equal(x.store.getGarage(x.a).garage.tasks.active.ready,true);const receipt=x.claim(T[0].id).taskReceipt;x.reopen();read=x.store.getGarage(x.a).garage;assert.equal(read.tasks.active.id,T[1].id);assert.equal(read.tasks.active.progress,0);assert.equal(read.tasks.claimed[0].receiptId,receipt.receiptId);assert.deepEqual(x.raw(x.a).legacyUnknown,old.legacyUnknown);assert.deepEqual(x.raw(x.a).cars,old.cars);rejected(()=>x.claim(T[0].id),'GARAGE_TASK_CLAIMED');
});
test('resource-limit failure rolls back task, XP, energy and receipt together and permits one later retry',t=>{
 const x=fixture(t);x.prepare();x.collect();const raw=x.raw(x.a);raw.wrenches=R.maxResource;x.put(x.a,raw);const before=x.store.getGarage(x.a);rejected(()=>x.claim(T[0].id),'GARAGE_RESOURCE_LIMIT');assert.deepEqual(x.store.getGarage(x.a),before);
 raw.wrenches=20;x.put(x.a,raw);const done=x.claim(T[0].id);assert.equal(done.garage.tasks.claimed.length,1);assert.equal(done.garage.wrenches,23);assert.equal(done.garage.energy,raw.energy+200);
});
test('task progress belongs to the cookie actor and production by one account never advances a second garage',t=>{
 const x=fixture(t);x.prepare(x.a);x.prepare(x.b);x.collect(x.a);assert.equal(x.store.getGarage(x.b).garage.tasks.active.progress,0);rejected(()=>x.claim(T[0].id,x.b),'GARAGE_TASK_NOT_READY');x.claim(T[0].id,x.a);assert.equal(x.store.getGarage(x.b).garage.tasks.claimed.length,0);assert.equal(x.store.getProfile(x.b).coins,3000);
});
test('upgrade notification follows actual server XP and reports only modes which were really unlocked',t=>{
 const x=fixture(t);x.prepare();let raw=x.raw(x.a);raw.xp=garageXpForLevel(2)-R.equipmentGarageXp;x.put(x.a,raw);const up=x.collect();assert.deepEqual(up.levelUp,{from:1,to:2,unlockedModes:[],ruleProvenance:R.provenance});assert.equal(up.garage.level,2);
 raw=x.raw(x.a);raw.xp=garageXpForLevel(4)-5;x.put(x.a,raw);const claim=x.claim(T[0].id);assert.equal(claim.levelUp.to,4);assert.deepEqual(claim.levelUp.unlockedModes.map(m=>m.id),['corner']);assert.equal(claim.garage.level,4);
});
test('existing authenticated HTTP route rejects early/replayed claims and never accepts a caller-supplied account',async t=>{
 const x=fixture(t),api=createApi({store:x.store,rateLimits:false}),server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(done=>server.close(done)));const origin='http://127.0.0.1:'+server.address().port,cookie='box_session='+x.store.createSession(x.a).token;
 const send=async(body,auth=cookie)=>{const r=await fetch(origin+'/api/garage/action',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(auth?{Cookie:auth}:{})},body:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
 assert.equal((await send({action:'claimTask',taskId:T[0].id},'')).status,401);x.prepare();assert.equal((await send({action:'claimTask',taskId:T[0].id})).status,409);x.collect();assert.equal((await send({action:'claimTask',taskId:T[0].id,account:x.b})).status,400);
 const both=await Promise.all([send({action:'claimTask',taskId:T[0].id}),send({action:'claimTask',taskId:T[0].id})]);assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);assert.equal(x.store.getGarage(x.a).garage.tasks.claimed.length,1);assert.equal(x.store.getGarage(x.b).garage.tasks.claimed.length,0);
});

test('E1 11:52–12:42: the right-side tire unlocks for 800 energy, not coins or a second toolbox harvest',t=>{
 const x=fixture(t);x.prepare();
 const act=action=>x.action(x.a,{action});
 const initial=x.raw(x.a);initial.energy=5450;initial.wrenches=35;initial.xp=10;x.put(x.a,initial);
 rejected(()=>act('unlockTire'),'GARAGE_LEVEL_REQUIRED');rejected(()=>act('collectTire'),'GARAGE_EQUIPMENT_NOT_FOUND');
 const first=x.collect();assert.equal(first.garage.energy,5454);
 const done=x.claim(T[0].id);assert.equal(done.garage.energy,5654);assert.equal(done.garage.wrenches,38);
 assert.equal(done.levelUp.to,2);assert.equal(done.garage.xp,16);
 assert.equal(done.garage.tasks.active.source,'ordinaryTire');
 const original=x.raw(x.a);x.put(x.a,{...original,energy:799});
 rejected(()=>act('unlockTire'),'GARAGE_ENERGY_REQUIRED');assert.equal(x.raw(x.a).energy,799);x.put(x.a,original);
 for(const injected of [{price:0},{owner:x.b},{energy:1},{level:3}]){
  rejected(()=>x.action(x.a,{action:'unlockTire',...injected}),'GARAGE_FIELDS');
 }
 const unlocked=act('unlockTire');
 assert.equal(unlocked.garage.tire.ready,true);assert.equal(unlocked.garage.energy,4854);
 rejected(()=>act('unlockTire'),'GARAGE_TIRE_EXISTS');assert.equal(x.raw(x.a).energy,4854);
 const output=act('collectTire');
 assert.deepEqual(output.production,{equipmentId:'ordinaryTire',energy:12,garageXp:3});
 assert.equal(output.garage.energy,4866);assert.equal(output.garage.tasks.active.ready,true);
 const next=x.claim(T[1].id);assert.equal(next.garage.wrenches,41);assert.equal(next.garage.energy,5076);
 assert.equal(next.garage.tasks.active.progress,0);assert.equal(next.profile.coins,3000);
 const at=x.raw(x.a).tire.readyAt;x.reopen();assert.equal(x.raw(x.a).tire.readyAt,at);assert.equal(x.store.getGarage(x.a).garage.level,2);
 x.advance(299999);rejected(()=>act('collectTire'),'GARAGE_EQUIPMENT_NOT_READY');x.advance(1);
 assert.equal(act('collectTire').garage.tasks.active.progress,1);
 assert.equal(act('collectEnergy').garage.tasks.active.progress,2);
 assert.equal(x.store.getGarage(x.b).garage.tire,null);
});
test('second card requires an actual tire output and keeps old already-stamped saves, including rollback at capacity',t=>{
 const x=fixture(t);x.prepare();x.collect();x.claim(T[0].id);const wrong=x.collect();
 assert.equal(wrong.garage.tasks.active.progress,0);rejected(()=>x.claim(T[1].id),'GARAGE_TASK_NOT_READY');
 x.action(x.a,{action:'unlockTire'});
 const active=x.raw(x.a);x.put(x.a,{...active,energy:R.maxResource});
 const before=x.raw(x.a);
 rejected(()=>x.action(x.a,{action:'collectTire'}),'GARAGE_RESOURCE_LIMIT');
 assert.deepEqual(x.raw(x.a),before);
 // An existing v2 ready task must remain claimable when upgrading.
 delete active.tire;active.tasks.progress=1;x.put(x.a,active);x.reopen();const result=x.claim(T[1].id);
 assert.equal(result.garage.tasks.active.id,T[2].id);assert.equal(result.garage.tire,null);
 assert.equal(result.garage.level,2);assert.equal(result.garage.tasks.claimed.length,2);
});
