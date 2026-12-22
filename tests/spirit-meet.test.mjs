import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';

function start(t){
 const g=sceneActivity(t),{store,player,actors,db}=g;
 const seats=['dropBaby','seedBaby'].map((id,i)=>{
  const p=player(i?'蓝豆子':'香草果','2'),{account}=p;
  const {egg}=store.chooseStarterEgg(account,id);
  const {hatched:{instanceId}}=store.spiritAction(account,{action:'instantHatch',eggId:egg.eggId});
  store.spiritAction(account,{action:'follow',instanceId});
  return {account,instanceId,sessionId:p.context.sessionId,level:1};
 });
 const [a,b]=seats.map(s=>s.account);
 const connect=()=>store.respondFriend(b,store.requestFriend(a,b).request.id,'accept');
 const snapshots=()=>seats.map(s=>store.getProfile(s.account));
 const offer=()=>store.spiritMeetOffer(a,b);
 const count=()=>db.prepare('SELECT count(*) AS n FROM spirit_meet_results').get().n;
 connect();
 const settle=(id=randomUUID(),pair=seats,date=offer()?.day)=>store.settleSpiritMeet(id,pair,date);
 return {...g,a,b,actors,seats,snapshots,connect,offer,count,settle};
}

test('联谊 · 一天一对好友一次，反向邀请、删友后加回、重启和跨日重发不重复加经验',t=>{
 const g=start(t),id=randomUUID(),day=g.offer().day,before=g.snapshots();
 const result=g.settle(id,[...g.seats].reverse());
 assert.deepEqual(result.map(r=>r.profile.account),[g.b,g.a]);
 for(const [i,p] of g.snapshots().entries()){
  const old=before[i],pet=old.inventory.spirits[0];assert.equal(p.coins,old.coins);
  assert.deepEqual(p.inventory.spirits[0],{...pet,xp:pet.xp+10,experienceToNextLevel:pet.experienceToNextLevel-10});
 }
 assert.equal(g.count(),1);assert.deepEqual(g.offer(),{day,xp:0});
 const reopen=createStore({filename:g.filename,now:g.now});
 try{assert.deepEqual(reopen.spiritMeetOffer(g.b,g.a),g.offer());}finally{reopen.close();}
 const reject=fn=>assert.throws(fn,{code:'SPIRIT_MEET_CHANGED'});
 reject(()=>g.settle(id));reject(()=>g.settle());
 g.store.removeFriend(g.a,g.b);assert.equal(g.offer(),null);g.connect();assert.equal(g.offer().xp,0);
 g.tick(Date.parse('2026-12-10T15:59:59.999Z')-g.now());assert.equal(g.offer().xp,0);
 g.tick();assert.deepEqual(g.offer(),{day:'2026-12-11',xp:10});
 reject(()=>g.settle(randomUUID(),g.seats,day));reject(()=>g.settle(id));assert.equal(g.count(),1);
 g.settle();assert.equal(g.count(),2);assert.deepEqual(g.snapshots().map(p=>p.inventory.spirits[0].xp),[20,20]);
});

test('联谊 · 两人各自核对会话、场景、房主、个体、好友关系和等级',t=>{
 const g=start(t),[a,b]=g.seats;
 const reject=fn=>{const old=g.snapshots();assert.throws(fn,{code:'SPIRIT_MEET_CHANGED'});assert.equal(g.count(),0);assert.deepEqual(g.snapshots(),old);};
 for(const patch of [{sessionId:'other'},{instanceId:a.instanceId},{level:2},{account:a.account}])
  reject(()=>g.settle(randomUUID(),[a,{...b,...patch}]));
 const live=g.actors.get(g.b);
 for(const patch of [{scene:'1'},{server:2},{owner:g.a},{teamId:22}]){
  g.actors.set(g.b,{...live,...patch});reject(()=>g.settle());
 }
 g.actors.set(g.b,live);
 g.store.removeFriend(g.a,g.b);reject(()=>g.settle());g.connect();
 g.store.blockFriend(g.b,g.a);assert.equal(g.offer(),null);reject(()=>g.settle());
});

test('联谊 · 第二份资料写入失败时回滚两人经验和记录，重试后各自判定升级，不补血魔',t=>{
 const g=start(t),id=randomUUID(),p=g.snapshots()[0];
 Object.assign(p.inventory.spirits[0],{xp:35,experienceToNextLevel:5,hp:20,mp:3});
 g.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),g.a);
 const old=g.snapshots();
 g.db.exec(`CREATE TRIGGER fail_meet BEFORE UPDATE ON users WHEN OLD.account='${g.b}'
   BEGIN SELECT RAISE(ABORT,'fail meet'); END`);
 assert.throws(()=>g.settle(id),/fail meet/);assert.deepEqual(g.snapshots(),old);
 assert.equal(g.count(),0);g.db.exec('DROP TRIGGER fail_meet');
 assert.deepEqual(g.settle(id).map(row=>row.reward),[{xp:10,fromLevel:1,level:2},{xp:10,fromLevel:1,level:1}]);
 const row=g.snapshots()[0].inventory.spirits[0];
 assert.deepEqual([row.xp,row.hp,row.mp],[45,20,3]);
});
