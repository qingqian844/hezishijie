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

test('扳手每十分钟恢复一把，过界读取和好友访问都不写库，训练和市场沿用同一时钟',t=>{
 const x=fixture(t),{a,b}=x,step=600000;
 const enter=account=>x.store.savePosition(account,{scene:'garage',server:1,visitOwner:account});
 const state=()=>x.store.getGarage(a).garage,book=()=>x.store.getBackpack(a).book.stock.equipment.find(r=>r.id==='wrenches')?.count??0;
 const act=fields=>x.action(a,fields);
 enter(a);enter(b);
 x.store.respondFriend(b,x.store.requestFriend(a,b).request.id,'accept');
 x.advance(step*8);assert.equal(state().wrenches,0);assert.equal(state().wrenchClock.nextAt,null);
 const car=act({action:'claimStarter'}).garage.cars[0];
 const task=act({action:'train',instanceId:car.instanceId,mode:'basic'}).training;
 const due=task.startedAt+step;
 assert.deepEqual(state().wrenchClock,{nextAt:due,cap:30,intervalMs:step});
 x.advance(step-1);assert.equal(state().wrenches,15);assert.equal(book(),15);
 const finished=act({action:'finishTraining',trainingId:task.trainingId});
 assert.equal(finished.garage.wrenchClock.nextAt,due);
 x.advance(1);const saved=x.raw(a),revision=x.store.getProfile(a).revision;
 for(let i=0;i<3;i++){
  assert.equal(state().wrenches,16);assert.equal(state().wrenchClock.nextAt,due+step);
  assert.equal(x.store.getGarageWorkshop(a).garage.wrenches,16);assert.equal(book(),16);
  const friend=x.store.getGarage(b,a).garage;
  assert.equal(friend.wrenches,16);assert.equal(friend.wrenchClock,undefined);
 }
 assert.equal(x.store.getProfile(a).revision,revision);assert.deepEqual(x.raw(a),saved);
 x.advance(step*2+12345);x.reopen();
 assert.equal(state().wrenches,18);assert.equal(state().wrenchClock.nextAt,due+3*step);
 const paid=act({action:'buySupply',kind:'wrenches',quantity:1});
 assert.equal(x.raw(a).wrenches,19);assert.equal(paid.garage.wrenchClock.nextAt,due+3*step);
 x.advance(step-12346);assert.equal(book(),19);
 x.advance(1);assert.equal(book(),20);
 x.advance(step*100);assert.equal(state().wrenches,30);assert.equal(state().wrenchClock.nextAt,null);
 const after=act({action:'train',instanceId:car.instanceId,mode:'basic'});
 assert.equal(after.garage.wrenches,15);assert.equal(after.garage.wrenchClock.nextAt,after.training.startedAt+step);
});

test('旧档从车库最后写入开始折算，满额不存余时，商城购买超额的扳手不会丢失',t=>{
 const x=fixture(t),{a}=x,step=600000;
 x.store.savePosition(a,{scene:'garage',server:1,visitOwner:a});
 x.prepare();const data=x.raw(a);
 delete data.nextWrenchAt;data.wrenches=5;x.put(a,data);
 x.advance(2*step+42);x.reopen();
 assert.equal(x.store.getGarage(a).garage.wrenches,7);
 assert.deepEqual(x.raw(a),data);
 const gift=x.action(a,{action:'buySupply',kind:'wrenches',quantity:40});
 assert.equal(gift.garage.wrenches,47);assert.equal(gift.garage.wrenchClock.nextAt,null);
 x.advance(step*200);x.reopen();
 assert.equal(x.store.getGarage(a).garage.wrenches,47);
 const before=x.store.getProfile(a).revision;
 const first=x.action(a,{action:'train',instanceId:gift.garage.cars[0].instanceId,mode:'basic'});
 assert.equal(first.garage.wrenches,32);assert.equal(first.garage.wrenchClock.nextAt,null);
 assert.equal(first.profile.revision,before+1);
 x.advance(step);
 assert.equal(x.store.getGarage(a).garage.wrenches,32);
});

test('自然恢复的扳手用于开工，不接受客户端自行记账或重复使用',t=>{
 const x=fixture(t),{a}=x;
 x.store.savePosition(a,{scene:'garage',server:1,visitOwner:a});x.prepare();
 const row=x.raw(a);row.wrenches=29;x.put(a,row);
 const start=(requestId,version=0)=>x.store.garageWorkshopAction(a,{action:'startResearch',recipeId:'local-apple-car',expectedVersion:version,requestId});
 assert.throws(()=>start('early-research'),/扳手|资源/);
 x.advance(600000);
 assert.equal(x.store.getGarageWorkshop(a).garage.wrenches,30);
 rejected(()=>x.action(a,{action:'selectCar',instanceId:row.cars[0].instanceId,wrenches:300}),'GARAGE_FIELDS');
 const begun=start('recovered-wrench');
 assert.equal(begun.garage.wrenches,0);
 assert.equal(start('recovered-wrench').replayed,true);
 assert.equal(x.store.getGarage(a).garage.wrenches,0);
 assert.equal(x.raw(a).wrenches,0);
});
