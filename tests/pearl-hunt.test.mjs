import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStore} from '../server/store.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {createPearlStore} from '../server/pearl-store.mjs';

function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'pearl-hunt-')),filename=join(root,'world.sqlite');
  const ctx={sessionId:'local-coral-test'},live=new Map();
  let time=Date.parse('2026-01-10T23:00:00+08:00'),id=7732500;
  const start=()=>createStore({filename,now:()=>time,accountNumber:()=>String(++id),
    getLiveActor:(a,auth)=>!auth||auth.sessionId===ctx.sessionId?live.get(a):null});
  let store=start();
  const db=new DatabaseSync(filename);
  t.after(()=>{db.close();store.close();rmSync(root,{recursive:true,force:true});});
  const arrive=(a,scene)=>{live.set(a,{scene,server:1});store.savePosition(a,{scene,server:1});};
  function user(scene='coffee'){
    const a=store.createUser({name:'珊瑚测试',passwordHash:'scrypt$test-charge-fixture'}).account;
    db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',90000) WHERE account=?").run(a);
    arrive(a,scene);return a;
  }
  function modify(a,fn){
    const profile=store.getProfile(a);fn(profile);delete profile.movementSpeed;
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a);
  }
  const seed=(a,items,hat='shark')=>modify(a,p=>{
    p.inventory.items=structuredClone(items);p.inventory.caps.push([hat,hat,0,'Infinity']);p.outfit={hat};
  });
  const pearl=(a,action,requestId=randomUUID(),context=ctx)=>store.pearlAction(a,{action,requestId},context);
  const mine=(a,action,extra={},c=ctx)=>store.miningAction(a,{action,...extra},c);
  const tally=a=>store.getPearls(a,ctx).pearls.items.map(i=>i.quantity);
  return {get store(){return store;},db,arrive,user,seed,pearl,ctx,mine,tally,modify,live,advance:n=>time+=n,reopen(){store.close();store=start();}};
}
const ingredients=[['小力菠菜','xiaolibocai',3,2],['马马哈鱼',12042,3],['木木龙果','mumilongguo',3,3]];
test('三种真实炼金堆栈和原编号共用，珊瑚交付、开壳和重登均只结算一次',t=>{
 const x=fixture(t),a=x.user(),other=x.user(),before=x.store.getProfile(a).coins;
 x.seed(a,ingredients);
 assert.deepEqual(x.tally(a),[2,1,3,0,0,0]);
 const id=randomUUID(),r=x.pearl(a,'exchange',id);
 assert.equal(r.receipt.prize,'12040');assert.deepEqual(x.tally(a),[1,0,2,1,0,0]);
 assert.equal(x.pearl(a,'exchange',id).replayed,true);
 const saved=x.store.getProfile(a);
 assert.throws(()=>x.pearl(a,'exchange'),{code:'PEARL_MISSING'});
 assert.deepEqual(x.store.getProfile(a),saved);
 assert.throws(()=>x.pearl(a,'shell'),{code:'PEARL_ROOM'});
 x.arrive(a,'ditch');assert.throws(()=>x.pearl(a,'shell',id),{code:'PEARL_CONFLICT'});
 const shell=randomUUID(),reply=x.pearl(a,'shell',shell);
 assert.ok(['16013','16014'].includes(reply.receipt.prize));
 assert.equal(x.tally(a)[3],0);assert.equal(x.tally(a)[4]+x.tally(a)[5],1);
 x.reopen();const duplicate=x.pearl(a,'shell',shell);assert.equal(duplicate.replayed,true);
 assert.deepEqual(duplicate.receipt,reply.receipt);
 assert.equal(duplicate.profile.coins,before);assert.deepEqual(x.tally(other),[0,0,0,0,0,0]);
 assert.throws(()=>x.pearl(a,'shell'),{code:'PEARL_MISSING'});
});
test('场景、会话、鲨鱼帽和奖品由服务端校验，收据失败不丢道具',t=>{
 const x=fixture(t),a=x.user();x.seed(a,ingredients);
 assert.throws(()=>x.pearl(a,'exchange',randomUUID(),{}),{code:'PEARL_ROOM'});
 assert.throws(()=>x.pearl(a,'exchange',randomUUID(),{sessionId:'another'}),{code:'PEARL_ROOM'});
 assert.throws(()=>x.store.pearlAction(a,{action:'exchange',prize:'16014',requestId:randomUUID()},x.ctx),{code:'PEARL_FIELDS'});
 x.live.set(a,{scene:'coffee',server:2});assert.throws(()=>x.tally(a),{code:'PEARL_ROOM'});
 x.arrive(a,'coffee');x.pearl(a,'exchange');
 x.store.updateProfile(a,{outfit:{hat:'default'}});x.arrive(a,'ditch');
 assert.throws(()=>x.pearl(a,'shell'),{code:'PEARL_SHARK'});
 x.store.updateProfile(a,{outfit:{hat:'shark'}});
 x.db.exec("CREATE TRIGGER pearl_block BEFORE INSERT ON pearl_receipts BEGIN SELECT RAISE(ABORT,'rollback pearl'); END");
 assert.throws(()=>x.pearl(a,'shell'),/rollback pearl/);
 assert.deepEqual(x.tally(a),[1,0,2,1,0,0]);
});
test('白黑珍珠判定、双方上限和旧行合并',()=>{
 const db=new DatabaseSync(':memory:');
 try{
   db.exec("CREATE TABLE users(account TEXT PRIMARY KEY);INSERT INTO users VALUES('7830111')");
   let roll=0;
   const p={scene:'ditch',account:'7830111',server:1,inventory:{items:[['珊瑚',12040,3,5],['黑珍珠','16014',3]],caps:[['10033','鲨鱼帽']]},outfit:{hat:'10033'}};
   const s=createPearlStore({db,now:()=>1,getLiveActor:()=>p,requireProfile:()=>structuredClone(p),
     persist:q=>Object.assign(p,q),draw:n=>{assert.equal(n,4);return roll++;},transaction:fn=>fn(),
     one:(s,...a)=>db.prepare(s).get(...a),run:(s,...a)=>db.prepare(s).run(...a)});
   const act=()=>s.pearlAction(p.account,{action:'shell',requestId:randomUUID()},{sessionId:'mini-test'});
   for(const id of ['16014','16013','16013','16013'])assert.equal(act().receipt.prize,id);
   assert.deepEqual(p.inventory.items.map(r=>r[3]),[1,2,3]);
   p.inventory.items[2][3]=1000000;roll=2;assert.throws(act,{code:'PEARL_FULL'});
   assert.equal(p.inventory.items[0][3],1);
 }finally{db.close();}
});
for(const [id,ms] of [['16013',100000],['16014',200000]])test('银河七号只在到时补充 '+ms/1000+' 秒，保留原矿坑且不新增挖矿次数限制',t=>{
 const x=fixture(t),a=x.user('peanutmine');x.seed(a,[['白珍珠','16013',3,2],['黑珍珠','16014',3,2]],'no7');
 const start=x.mine(a,'start').mining.active;
 const fill=(itemId=id,ctx)=>x.mine(a,'pearl',{itemId,sessionId:start.id},ctx);
 assert.throws(()=>fill(),{code:'PEARL_NOT_TIRED'});
 const m=x.mine(a,'move',{sessionId:start.id,x:276,y:222}).mining.active;
 x.advance(1000);
 const dig=x.mine(a,'dig',{sessionId:start.id,probeId:m.probe.id}).mining.active.dig;
 x.advance(200000);
 assert.throws(()=>fill(),{code:'MINING_UNSETTLED'});
 x.mine(a,'finish',{sessionId:start.id,digId:dig.id});
 assert.throws(()=>fill(id,{}),{code:'PEARL_ROOM'});
 assert.throws(()=>fill('12040'),{code:'PEARL_ITEM'});
 const used=x.mine(a,'pearl',{itemId:id,sessionId:start.id}),live=used.mining.active;
 assert.equal(live.id,start.id);assert.equal(live.pearlUsed,true);assert.equal(live.expiresAt-used.serverTime,ms);
 assert.deepEqual(live.holes.map(p=>({...p})),[{x:276,y:222}]);assert.equal(live.status,'active');
 x.reopen();assert.equal(fill().replayed,true);assert.throws(()=>fill(id==='16013'?'16014':'16013'),{code:'PEARL_CONFLICT'});
 x.advance(ms+1);assert.equal(fill().replayed,true);
 assert.deepEqual(x.tally(a).slice(-2),id==='16013'?[1,2]:[2,1]);
 const free=x.mine(a,'start').mining.active;assert.notEqual(free.id,start.id);assert.equal(free.expiresAt-free.startedAt,200000);
 assert.equal(x.store.getProfile(a).inventory.gems.length,1);
});
test('无珍珠也能照常免费重开；补充不接受跨局、未拥有、无效装备',t=>{
 const x=fixture(t),a=x.user('peanutmine'),b=x.user('peanutmine');x.seed(a,[],'10020');x.seed(b,[],'no7');
 const sessionId=x.mine(a,'start').mining.active.id;x.advance(200001);
 const args={sessionId,itemId:'16013'};
 assert.throws(()=>x.mine(a,'pearl',args),{code:'PEARL_MISSING'});
 assert.throws(()=>x.mine(b,'pearl',args),{code:'MINING_NOT_FOUND'});
 x.store.updateProfile(a,{outfit:{hat:'default'}});
 assert.throws(()=>x.mine(a,'pearl',args),{code:'MINING_HAT_REQUIRED'});
 x.store.updateProfile(a,{outfit:{hat:'10020'}});
 assert.notEqual(x.mine(a,'start').mining.active.id,sessionId);
 assert.throws(()=>x.mine(a,'pearl',args),{code:'PEARL_NOT_TIRED'});
});
