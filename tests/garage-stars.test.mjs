import test from 'node:test';
import assert from 'node:assert/strict';
import {drivers} from './helpers/garage-event.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {GARAGE_RULES as R,GARAGE_TASKS as T,GARAGE_TWO_STAR as two} from '../server/garage-catalog.mjs';

function setup(t){
 const x=drivers(t,Date.UTC(2026,11,26,6)),{a,b,db,store,tick}=x;
 const read=(p=a)=>store.getGarage(p.account).garage;
 const raw=()=>JSON.parse(db.prepare('SELECT data FROM garage_state WHERE account=?').get(a.account).data);
 const set=row=>db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(row),a.account);
 const collect=(count=1)=>{for(let i=0;i<count;i++){tick(R.equipmentMs);a.act({action:'collectEnergy'});}};
 const claim=i=>a.act({action:'claimTask',taskId:T[i].id});
 function start(){
  a.act({action:'installToolbox'});collect();claim(0);
  a.act({action:'unlockTire'});a.act({action:'collectTire'});claim(1);
 }
 const order=()=>({action:'claimStarTask',taskId:two.id,server:a.profile().server,
  firstReceipt:read().tasks.claimed[2]?.receiptId??'尚未获得',confirmed:true});
 function ready(){start();collect(5);claim(2);collect(10);}
 return {...x,raw,set,read,collect,claim,order,start,ready};
}
const reject=(fn,code)=>assert.throws(fn,e=>e.code===code);

test('小车星级 · 一星沿用第三张录像任务的唯一收据，二星只算此后的设备收取',t=>{
 const x=setup(t),{a,b,read,raw,collect,claim,order,tick}=x;
 assert.deepEqual(read().tasks.stars.map(r=>[r.name,r.target,r.status,r.reward]),[
  ['颗粒归仓[1星]',5,'locked',{energy:200,garageXp:20,wrenches:3}],
  ['颗粒归仓[2星]',10,'locked',{energy:400,garageXp:40,wrenches:6}]]);
 assert.equal(read().tasks.stars[1].provenance,'local-two-star');
 assert.equal(x.store.getGarage(b.account,a.account).garage.tasks,undefined);
 x.start();collect(4);
 const old=raw();assert.equal(old.tasks.progress,4);
 assert.deepEqual(read().tasks.stars.map(r=>r.progress),[4,0]);assert.deepEqual(raw(),old);
 reject(()=>claim(2),'GARAGE_TASK_NOT_READY');
 reject(()=>a.act(order()),'GARAGE_TASK_LOCKED');
 collect(2);
 assert.equal(read().tasks.stars[0].status,'ready');
 const one=claim(2);
 assert.equal(one.taskReceipt.receiptId,order().firstReceipt);
 reject(()=>claim(2),'GARAGE_TASK_CLAIMED');
 assert.equal(one.garage.tasks.completed,true);
 assert.deepEqual(one.garage.tasks.stars.map(r=>r.progress),[5,0]);
 reject(()=>a.act({action:'claimTask',taskId:two.id}),'GARAGE_TASK_UNKNOWN');
 reject(()=>a.act(order()),'GARAGE_TASK_NOT_READY');
 a.act({action:'collectTire'});
 assert.equal(read().tasks.stars[1].progress,1);
 collect(8);tick(R.equipmentMs-1);
 reject(()=>a.act({action:'collectEnergy'}),'GARAGE_EQUIPMENT_NOT_READY');
 assert.equal(read().tasks.stars[1].progress,9);reject(()=>a.act(order()),'GARAGE_TASK_NOT_READY');
 tick();a.act({action:'collectEnergy'});collect();
 const before=read(),body=order(),paid=a.act(body);
 assert.equal(before.tasks.stars[1].progress,10);assert.equal(before.tasks.stars[1].status,'ready');
 assert.equal(paid.replayed,false);assert.equal(paid.garage.tasks.stars[1].status,'claimed');
 assert.equal(paid.garage.energy,before.energy+400);assert.equal(paid.garage.wrenches,before.wrenches+6);
 assert.equal(paid.garage.xp,before.xp+40);assert.equal(paid.profile.coins,3000);
 collect();const later=raw(),rev=a.profile().revision;
 const replay=a.act(body);assert.deepEqual(replay.taskReceipt,paid.taskReceipt);assert.equal(replay.replayed,true);
 assert.equal(replay.garage.energy,paid.garage.energy+R.equipmentEnergy);
 assert.equal(a.profile().revision,rev);assert.deepEqual(raw(),later);
 assert.equal(read(b).tasks.stars[1].status,'locked');
});

test('小车星级 · 旧档已领一星从零继续，坏顺序不自动解锁，不改车和历史字段',t=>{
 const x=setup(t);x.start();x.collect(5);x.claim(2);
 const old=x.raw();assert.equal(old.tasks.activeId,null);assert.equal(old.tasks.starProgress,undefined);
 old.kept={car:'old'};x.set(old);
 for(let i=0;i<3;i++)assert.equal(x.read().tasks.stars[1].progress,0);
 assert.deepEqual(x.raw(),old);x.collect(2);const after=x.raw();
 assert.deepEqual(after.tasks.claims,old.tasks.claims);
 assert.deepEqual(after.kept,old.kept);assert.deepEqual(after.cars,old.cars);
 assert.equal(after.tasks.starProgress,2);
 for(const damage of [rows=>rows.shift(),rows=>rows.reverse(),rows=>rows[1].receiptId=rows[0].receiptId]){
  const copy=structuredClone(old);damage(copy.tasks.claims);x.set(copy);x.collect();
  assert.equal(x.read().tasks.stars[1].status,'locked');
  assert.equal(x.raw().tasks.starProgress,undefined);
  reject(()=>x.a.act({...x.order(),firstReceipt:old.tasks.claims[2].receiptId}),'GARAGE_TASK_LOCKED');
 }
});

test('小车星级 · 拜访、换站、离线和借用收据都不能代领或凭空增长',t=>{
 const x=setup(t),{a,b,read,raw,order,go,actors}=x;
 x.start();x.collect(5);go(a,1,b);
 reject(()=>x.claim(2),'GARAGE_STAR_ROOM');go(a);x.claim(2);
 go(a,1,b);x.collect();assert.equal(read().tasks.stars[1].progress,0);
 go(a);x.collect(10);const body=order(),saved=raw();
 for(const patch of [{energy:999},{reward:two.reward},{account:b.account},{progress:10},{owner:b.account}]){
  reject(()=>a.act({...body,...patch}),'GARAGE_FIELDS');
 }
 for(const patch of [{confirmed:false},{firstReceipt:null},{taskId:T[2].id},{server:'1'}]){
  reject(()=>a.act({...body,...patch}),'GARAGE_STAR_INPUT');
 }
 reject(()=>b.act(body),'GARAGE_TASK_LOCKED');
 reject(()=>a.act({...body,firstReceipt:read().tasks.claimed[1].receiptId}),'GARAGE_STAR_CHANGED');
 actors.get(a.account).server=20;reject(()=>a.act(body),'GARAGE_STAR_ROOM');
 go(a,20);reject(()=>a.act(body),'GARAGE_STAR_ROOM');
 go(a,1,b);reject(()=>a.act(body),'GARAGE_STAR_ROOM');
 go(a);actors.delete(a.account);reject(()=>a.act(body),'GARAGE_STAR_ROOM');
 assert.deepEqual(raw(),saved);go(a,20);
 const prize=a.act(order());assert.equal(prize.taskReceipt.server,20);
 go(a);assert.deepEqual(a.act(order()).taskReceipt,prize.taskReceipt);
});

test('小车星级 · 二星奖励达上限或写入失败时回滚所有资源，旧收据在维护中仍可重读',t=>{
 const x=setup(t),{a,db,set,raw,order,pause}=x;x.ready();
 const old=raw(),body=order(),before=a.profile();
 for(const key of ['energy','wrenches']){
  const full={...old,[key]:R.maxResource};set(full);
  reject(()=>a.act(body),'GARAGE_RESOURCE_LIMIT');assert.deepEqual(raw(),full);
 }
 set(old);pause(true);reject(()=>a.act(body),'GARAGE_STAR_PAUSE');pause(false);
 db.exec("CREATE TRIGGER stop_star BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'stop-star'); END");
 assert.throws(()=>a.act(body),/stop-star/);
 db.exec('DROP TRIGGER stop_star');assert.deepEqual(raw(),old);assert.deepEqual(a.profile(),before);
 const won=a.act(body);pause(true);
 assert.deepEqual(a.act(body).taskReceipt,won.taskReceipt);
 assert.equal(raw().tasks.claims.length,4);assert.equal(a.profile().revision,before.revision+1);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('小车星级 HTTP · 两次确认只发一份奖励，换人看不到车主收据',async t=>{
 const x=setup(t);x.ready();const send=await activityApi(t,x),{a,b}=x;
 const post=(who,body=x.order())=>send(who,'garage/action',body);
 const before=x.read(),body=x.order();
 assert.equal((await post(null)).status,401);assert.equal((await post(b)).status,409);
 const foreign=await send(b,'garage?owner='+a.account);
 assert.equal(foreign.status,200);assert.ok(!foreign.garage.tasks);
 assert.equal((await post(a,{...body,owner:b.account})).status,400);
 const replies=await Promise.all([post(a,body),post(a,body)]);
 assert.deepEqual(replies.map(r=>r.status),[200,200]);
 assert.deepEqual(replies.map(r=>r.replayed).sort(),[false,true]);
 assert.deepEqual(replies[0].taskReceipt,replies[1].taskReceipt);
 const fresh=(await send(a,'garage')).garage;
 assert.equal(fresh.tasks.claimed.length,4);
 assert.equal(fresh.energy,before.energy+400);assert.equal(fresh.wrenches,before.wrenches+6);
 assert.equal(fresh.xp,before.xp+40);
 assert.equal((await send(b,'garage?owner='+a.account)).garage.tasks,undefined);
});

test('小车星级 · 同一件市场设备从两个入口收取，过期气泡和旧收据不会补记进度',t=>{
 const x=setup(t),{a,store,now,read}=x;
 x.start();x.collect(5);x.claim(2);
 const current=()=>store.getGarageWorkshop(a.account);
 let i=0;
 const request=body=>({requestId:'garage-stars-ws-'+(++i),expectedVersion:current().workshop.version,...body});
 const act=q=>store.garageWorkshopAction(a.account,q,a.context);
 const opened=act(request({action:'openMarket'}));
 const offerId='garage-fire-1';
 act(request({action:'buyMachine',offerId,previousId:null,server:1,
  marketReceiptId:opened.workshop.marketOpenReceiptId,expectedEnergy:read().energy}));
 const order=()=>({action:'collectMachine',deviceId:offerId,readyAt:read().machines.fire.readyAt});
 const progress=()=>read().tasks.stars[1].progress;
 assert.equal(progress(),0);const first=order();
 x.tick(first.readyAt-now()-1);
 reject(()=>a.act(first),'GARAGE_MACHINE_WAIT');x.tick();
 a.act(first);assert.equal(progress(),1);
 reject(()=>act(request({...first,server:1})),'GARAGE_MACHINE_CHANGED');
 const second=order();x.tick(second.readyAt-now());
 const post=request({...second,server:1});
 act(post);assert.equal(progress(),2);assert.equal(act(post).replayed,true);
 assert.equal(progress(),2);reject(()=>a.act(second),'GARAGE_MACHINE_CHANGED');
});
