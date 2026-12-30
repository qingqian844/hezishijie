import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createLifeStore} from '../server/life-store.mjs';
import {createApi} from '../server/api.mjs';
import {createStore,defaultProfile} from '../server/store.mjs';

const a='7243001',b='7243002',berry='22000002',cotton='22000001';
const initial=Date.parse('2026-12-21T11:00:00+08:00');
const action=(action,fields)=>({action,...fields});
const ray=(planting,requestId=randomUUID())=>action('boost',{...planting,requestId});
const old=({plot,requestId})=>({action:'boost',plot,requestId});

function garden(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('PRAGMA foreign_keys=ON;CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT;');
  let time=initial,life,rolls=0;
  const now=()=>time,one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  const requireProfile=id=>JSON.parse(one('SELECT profile FROM users WHERE account=?',id).profile);
  const persist=p=>{p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);};
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}
  }
  const open=()=>life=createLifeStore({db,now,one,run,requireProfile,persist,transaction,
    boostRandomIndex:n=>{rolls++;return n-1;}});
  open();
  for(const account of [a,b]){
    const profile={...defaultProfile(account,'小苗'),scene:'farm',visitOwner:account,server:1};
    run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(profile));life.getFarm(account);
  }
  const get=(id=a)=>life.getFarm(id).farm,act=(body,id=a)=>life.farmAction(id,body);
  function sow(plot=0,cropId=berry,id=a){
    act(action('buy',{cropId,quantity:1}),id);
    return act(action('sow',{cropId,plot}),id).planting;
  }
  const snapshot=()=>JSON.stringify([rolls,...['users','farms','farm_receipts','farm_boost_attempts','farm_task_events']
    .map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all())]);
  function reject(body,code,id=a){
    const before=snapshot();assert.throws(()=>act(body,id),{code});
    assert.equal(snapshot(),before,'拒绝前后余额、原株、回执、任务或随机次数发生改变');
  }
  return {db,one,run,open,get,act,sow,snapshot,reject,at:v=>time=v};
}

test('射线 · 要求两项原株信息，旧请求只能核单，半份身份、改价与自报结果均拒绝',t=>{
  const x=garden(t),plant=x.sow(),r=ray(plant);
  x.act(action('water',plant));
  const {boostRules,plots}=x.get();
  assert.equal(boostRules.allowedOnMature,false);
  assert.equal(boostRules.requiresPlantIdentity,true);
  assert.equal(plots[0].canBoost,true);
  x.reject(old(r),'FARM_BOOST_REFRESH');
  x.reject({...r,check:true},'FARM_BOOST_REFRESH');
  x.reject({...old(r),check:true},'INVALID_PLANT_IDENTITY');
  for(const check of [false,0,1,null,'true'])x.reject({...r,check},'INVALID_BOOST_REQUEST');
  for(const extra of [{cropId:berry},{plantedAt:initial},{cropId:berry,plantedAt:String(initial)},
    {cropId:Number(berry),plantedAt:initial},{cropId:'',plantedAt:initial},{cropId:berry,plantedAt:-1}])
    x.reject({...old(r),...extra},'INVALID_PLANT_IDENTITY');
  for(const extra of [{success:true},{crystalCost:0},{owner:b},{amount:12},{seedId:berry},{readyAt:initial}])
    x.reject({...r,...extra},'UNKNOWN_FIELD');
  x.reject({...r,cropId:cotton},'FARM_PLANT_CHANGED');
  x.reject({...r,plantedAt:initial+1},'FARM_PLANT_CHANGED');
  const result=x.act(r);
  assert.equal(result.boost.addedBonus,1);assert.equal(result.farm.magicCrystals,0);
  assert.equal(result.farm.plots[0].canBoost,false);
  for(const extra of [{plot:1},{cropId:cotton},{plantedAt:initial+1}])
    x.reject({...r,...extra},'BOOST_REQUEST_CONFLICT');
  x.reject(old(r),'FARM_BOOST_REFRESH',b);
  const before=x.snapshot();
  for(const retry of [old(r),r,{...r,check:true}]){
    const found=x.act(retry);assert.equal(found.receiptId,result.receiptId);
    assert.equal(found.replayed,true);assert.deepEqual(found.boost,result.boost);
  }
  assert.equal(x.snapshot(),before);
});

test('射线 · 照料提前成熟，最后一毫秒可以增产，截止时刻拒绝新单并原样收获',t=>{
  const x=garden(t),plant=x.sow(),original=x.get().plots[0],r=ray(plant);
  x.act(action('water',plant));x.act(action('sun',plant));
  const {readyAt}=x.get().plots[0];
  assert.ok(readyAt<original.readyAt);
  x.at(readyAt-1);assert.equal(x.get().plots[0].canBoost,true);
  const result=x.act(r);assert.equal(result.farm.magicCrystals,1);
  x.at(readyAt);
  const mature=x.get().plots[0];
  assert.equal(mature.ready,true);assert.equal(mature.canBoost,false);
  x.reject(ray(plant),'FARM_BOOST_MATURE');
  const first=x.act(action('harvest',plant));
  assert.equal(first.harvest.quantity,original.baseYield+1);
  assert.equal(first.harvest.boostBonus,1);
  x.reject(ray(plant),'FARM_PLANT_CHANGED');
  const next=x.sow(),before=x.snapshot(),retry=x.act(r);
  assert.deepEqual(retry.boost,result.boost);assert.equal(retry.replayed,true);
  assert.equal(retry.farm.plots[0].plantedAt,next.plantedAt);assert.equal(retry.farm.plots[0].boostAttempts,0);
  assert.equal(x.snapshot(),before);
});

test('射线 · 同毫秒铲除再种同款、换种及已成单改株不扣后种的水晶',t=>{
  const x=garden(t),first=x.sow(),lost=ray(first);
  x.act(action('water',first));x.act(action('sun',first));
  const issued=ray(first),receipt=x.act(issued);
  x.act(action('remove',first));x.reject(lost,'FARM_PLANT_CHANGED');
  const second=x.sow();assert.equal(second.plantedAt,first.plantedAt+1);
  x.reject(lost,'FARM_PLANT_CHANGED');x.at(second.plantedAt);
  assert.equal(x.get().plots[0].canBoost,true);
  x.reject(lost,'FARM_PLANT_CHANGED');
  x.reject(ray(second,issued.requestId),'BOOST_REQUEST_CONFLICT');
  x.act(action('remove',second));const third=x.sow(0,cotton);x.at(third.plantedAt);
  x.reject(lost,'FARM_PLANT_CHANGED');x.reject(ray(second),'FARM_PLANT_CHANGED');
  const replay=x.act(issued);
  assert.equal(replay.receiptId,receipt.receiptId);assert.equal(replay.farm.magicCrystals,1);
  assert.equal(replay.farm.plots[0].boostAttempts,0);
  const confirmed=x.act(ray(third));assert.equal(confirmed.farm.magicCrystals,0);
  assert.equal(confirmed.boost.cropId,cotton);assert.equal(confirmed.boost.attempts,1);
});

test('射线 · 旧版在成熟后照射的实收快照可重开核单，收获只算一次',t=>{
  const x=garden(t),plant=x.sow(),r=ray(plant),id=randomUUID();
  x.act(action('water',plant));
  const state=JSON.parse(x.one('SELECT data FROM farms WHERE account=?',a).data),plot=state.plots[0];
  // Pre-upgrade fixture: one successful charge at maturity with the old request hash.
  const at=plot.readyAt,hash=createHash('sha256').update(JSON.stringify({action:'boost',plot:plant.plot})).digest('hex');
  const boost={...plant,success:true,rolledBonus:1,addedBonus:1,totalBonus:1,attempts:1,crystalCost:1,crystalDelta:-1};
  plot.boostBonus=1;plot.boostAttempts=1;state.magicCrystals--;
  x.run('UPDATE farms SET data=?,updated_at=? WHERE account=?',JSON.stringify(state),at,a);
  x.run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',id,a,a,'boost',-1,JSON.stringify({boost,requestId:r.requestId}),at);
  x.run('INSERT INTO farm_boost_attempts VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id,a,r.requestId,hash,0,berry,plant.plantedAt,1,1,1,1,1,1,at);
  x.at(at);x.open();const before=x.snapshot();
  for(const body of [old(r),r,{...r,check:true}]){
    const q=x.act(body);
    assert.equal(q.receiptId,id);assert.equal(q.replayed,true);assert.deepEqual(q.boost,boost);
    assert.equal(q.farm.magicCrystals,0);assert.equal(q.farm.plots[0].canBoost,false);
  }
  assert.equal(x.snapshot(),before);
  x.reject(ray(plant),'FARM_BOOST_MATURE');
  const result=x.act(action('harvest',plant));
  assert.equal(result.harvest.quantity,10);
  assert.equal(x.act(old(r)).farm.produce[berry],10);
  assert.equal(x.one('SELECT count(*) n FROM farm_boost_attempts').n,1);
});

function actualFarm(t){
  let time=initial,n=7244000;
  const actors=new Map(),now=()=>time;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++n),
    getLiveActor:(id,ctx)=>actors.get(id)?.sessionId===ctx?.sessionId?actors.get(id):null});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false});
  const user=name=>store.createUser({name,passwordHash:'scrypt$ray-test'}).account;
  const account=user('小紫'),friend=user('小白'),ctx=store.createSession(account);
  store.respondFriend(friend,store.requestFriend(account,friend).request.id,'accept');
  const send=body=>store.farmAction(account,body,ctx),view=()=>store.getFarm(account).farm;
  function visit(owner=account,server=1){
    store.savePosition(account,{scene:'farm',server,visitOwner:owner});
    actors.set(account,{scene:'farm',server,owner,account,sessionId:ctx.sessionId});
  }
  visit();const first=[];
  send(action('buy',{cropId:cotton,quantity:3}));
  for(const plot of [0,1]){
    const {planting}=send(action('sow',{cropId:cotton,plot}));
    send(action('water',planting));send(action('sun',planting));
    first.push(planting);
  }
  async function request(body,status=200,during){
    const bytes=Buffer.from(JSON.stringify(body));
    async function* chunks(){yield bytes.subarray(0,2);during?.();yield bytes.subarray(2);}
    const req=Object.assign(Readable.from(chunks()),{method:'POST',url:'/api/farm/action',
      socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',
      cookie:'box_session='+ctx.token,'content-type':'application/json','content-length':String(bytes.length)}});
    let code,data;
    await api(req,{writeHead(n){code=n;},end(value){data=JSON.parse(value);this.writableEnded=true;}});
    assert.equal(code,status,JSON.stringify(data));return data;
  }
  return {account,friend,view,visit,first,request,send,advance:ms=>time+=ms,at:at=>time=at};
}

test('射线 · 请求到达时已成熟、收割重播或改在好友农场，不消耗水晶',async t=>{
  const {first,view,request,send,friend,at,visit}=actualFarm(t);
  const r=ray(first[0]),end=view().plots[0].readyAt;
  at(end-1);
  assert.equal((await request(r,409,()=>at(end))).code,'FARM_BOOST_MATURE');
  assert.equal((await request(r,409,()=>{
    send(action('harvest',first[0]));send(action('sow',{cropId:cotton,plot:0}));
  })).code,'FARM_PLANT_CHANGED');
  const planted=view().plots[0];
  assert.equal(planted.canBoost,true);assert.notEqual(planted.plantedAt,r.plantedAt);
  const fresh=ray({plot:0,cropId:cotton,plantedAt:planted.plantedAt});
  assert.equal((await request(fresh,403,()=>visit(friend))).code,'FARM_BOOST_SCENE_REQUIRED');
  visit();assert.equal((await request(old(r),409)).code,'FARM_BOOST_REFRESH');
  assert.equal(view().magicCrystals,4);assert.equal(view().plots[0].boostAttempts,0);
});

test('射线 · 同号并发与换站核单仅扣一颗，剩余三颗可召蝶、放飞并收回花粉',async t=>{
  const {first,view,request,send,visit,account,friend,advance}=actualFarm(t);
  const q=ray(first[0]),results=await Promise.all([request(q),request(q)]);
  assert.equal(results.filter(v=>v.replayed).length,1);
  assert.equal(results[0].receiptId,results[1].receiptId);
  assert.equal(view().magicCrystals,3);assert.equal(view().plots[0].boostAttempts,1);
  visit(account,2);
  const again=await request({...q,check:true});
  assert.equal(again.replayed,true);assert.equal(again.profile.server,2);
  const summon=send(action('summonButterfly',{requestId:randomUUID(),kind:'pearl'}));
  assert.equal(summon.farm.magicCrystals,0);
  const butterflyId=summon.butterfly.id;
  send(action('butterfly',{owner:friend,butterflyId}));
  advance(300001);
  const take=action('collectPollen',{butterflyId}),one=send(take),two=send(take);
  assert.ok(Object.values(one.pollenHarvest.gains).some(n=>n>0));
  assert.equal(one.pollenHarvest.sports,undefined);
  assert.equal(two.replayed,true);assert.deepEqual(two.pollenHarvest,one.pollenHarvest);
  const checked=await request(old(q));assert.equal(checked.receiptId,results[0].receiptId);
  assert.equal(checked.farm.magicCrystals,0);assert.equal(checked.farm.plots[0].boostAttempts,1);
});

test('射线 · 只读核对早于首单到达不补扣，旧式和显式核单无需写入权限',t=>{
  const x=garden(t),plant=x.sow(),r=ray(plant),check={...r,check:true};
  x.act(action('water',plant));
  const changes=()=>x.one('SELECT total_changes() n').n,start=changes();
  x.db.exec('PRAGMA query_only=ON');
  x.reject(check,'FARM_BOOST_REFRESH');x.reject(old(r),'FARM_BOOST_REFRESH');
  assert.equal(changes(),start);
  x.db.exec('PRAGMA query_only=OFF');
  const paid=x.act(r),after=changes();
  x.db.exec('PRAGMA query_only=ON');
  for(const body of [check,old(r)]){
    const v=x.act(body);assert.equal(v.replayed,true);assert.equal(v.receiptId,paid.receiptId);
    assert.equal(v.farm.magicCrystals,0);
  }
  x.reject({...check,plantedAt:initial+1},'BOOST_REQUEST_CONFLICT');
  assert.equal(changes(),after);
});
