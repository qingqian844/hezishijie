import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStore} from '../server/store.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {remainingPower,setPower,BATTERY as B} from '../server/transport-rules.mjs';

function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'car-energy-')),filename=join(root,'world.sqlite');
  const ctx={sessionId:'local-transport-test'},live=new Map();
  let time=Date.parse('2026-01-10T23:00:00+08:00'),id=7732500;
  const start=()=>createStore({filename,now:()=>time,accountNumber:()=>String(++id),
    getLiveActor:(a,auth)=>!auth||auth.sessionId===ctx.sessionId?live.get(a):null});
  let store=start();
  const db=new DatabaseSync(filename);
  t.after(()=>{db.close();store.close();rmSync(root,{recursive:true,force:true});});
  const arrive=(a,scene)=>{live.set(a,{scene,server:1});store.savePosition(a,{scene,server:1});};
  function user(scene='raceTrack'){
    const a=store.createUser({name:'小车测试',passwordHash:'scrypt$test-charge-fixture'}).account;
    db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',90000) WHERE account=?").run(a);
    arrive(a,scene);return a;
  }
  function modify(a,fn){
    const profile=store.getProfile(a);fn(profile);delete profile.movementSpeed;
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a);
  }
  const license=a=>{const r=store.startReward(a,'driving_license');time+=15000;store.claimReward(a,r.ticket,5);};
  const wear=(a,hat)=>store.updateProfile(a,{outfit:{hat}});
  const state=a=>store.getCharge(a,ctx).charge;
  const friend=(a,b)=>store.respondFriend(b,store.requestFriend(a,b).request.id,'accept');
  const help=(a,b)=>({action:'help',friend:b,requestId:randomUUID(),day:state(a).day});
  const charge=(a,carId,energy=300)=>({action:'charge',carId,requestId:randomUUID(),day:state(a).day,energy});
  const act=(a,body)=>store.chargeAction(a,body,ctx);
  function drive(a,ms){
    let result;
    for(let rest=ms;rest>0;rest-=20000){time+=Math.min(20000,rest);result=store.recordDrive(a,true);}
    return result;
  }
  return {arrive,user,friend,help,charge,state,act,license,wear,drive,modify,live,advance:ms=>time+=ms,db,
    get s(){return store;},restart(){store.close();store=start();}};
}

test('两款题库车辆随购买赠一张卡，资格、积分和商城别名互不混用',t=>{
  const x=fixture(t),a=x.user();
  for(const [i,id] of ['40001','falalabaozi','40000'].entries()){
    const buy=x.s.purchase(a,id);
    assert.equal(buy.chargeCards,i<2?1:undefined);
    assert.equal(x.state(a).cards,Math.min(2,i+1));
    assert.equal(x.state(a).cars[i].energy,300);
    assert.throws(()=>x.s.purchase(a,['aomamabanma','40002','snailcar'][i]),{code:'ALREADY_OWNED'});
    assert.throws(()=>x.wear(a,x.state(a).cars[i].id),{code:'DRIVING_LICENSE_REQUIRED'});
  }
  const p=x.s.getProfile(a);
  assert.equal(p.coins,29200);
  assert.equal(p.inventory.items.length,2);
  for(const row of p.inventory.items)assert.equal(fleaItemDescriptor('items',row),null);
  assert.ok(fleaItemDescriptor('items',['充电球','chargeOrb',3,2]));
  const b=x.user();x.modify(b,p=>{p.inventory.items=Array(10000).fill(['素材','12050',3]);});
  assert.throws(()=>x.s.purchase(b,'40001'),{code:'CHARGE_BAG_FULL'});
  assert.equal(x.s.getProfile(b).coins,90000);assert.equal(x.state(b).cars.length,0);
});

test('好友互助按北京日去重，未接受、取消、拉黑、错场景、伪造数量和过期报价都无效',t=>{
  const x=fixture(t),a=x.user(),b=x.user('volcano'),c=x.user(),body=x.help(a,b);
  assert.throws(()=>x.act(a,{...body,friend:a}),{code:'CHARGE_FIELDS'});
  assert.throws(()=>x.act(a,body),{code:'CHARGE_FRIEND'});
  const req=x.s.requestFriend(a,b);
  assert.throws(()=>x.act(a,body),{code:'CHARGE_FRIEND'});
  x.s.respondFriend(b,req.request.id,'accept');
  assert.deepEqual(x.state(a).friends.map(f=>f.account),[b]);assert.deepEqual(x.state(b).friends,[]);
  assert.throws(()=>x.act(a,{...body,cards:99}),{code:'CHARGE_FIELDS'});
  const r=x.act(a,body);
  assert.equal(r.recipientProfile.account,b);assert.equal(r.charge.sent,1);assert.equal(r.charge.friends[0].helped,true);
  assert.equal(x.state(b).cards,1);assert.equal(x.state(a).cards,0);
  assert.equal(x.act(a,body).replayed,true);
  assert.throws(()=>x.act(a,{...body,friend:c}),{code:'CHARGE_CONFLICT'});
  assert.throws(()=>x.act(a,x.help(a,b)),{code:'CHARGE_HELPED'});
  x.advance(3600000);
  assert.throws(()=>x.act(a,{...body,requestId:randomUUID()}),{code:'CHARGE_DAY'});
  assert.equal(x.state(a).sent,0);assert.equal(x.state(b).received,0);
  x.act(a,x.help(a,b));assert.equal(x.state(b).cards,2);
  x.advance(86400000);
  const next=x.help(a,b);
  x.s.removeFriend(b,a);assert.throws(()=>x.act(a,next),{code:'CHARGE_FRIEND'});
  x.friend(a,b);x.s.blockFriend(a,b);
  assert.throws(()=>x.act(a,next),{code:'CHARGE_FRIEND'});
  assert.deepEqual(x.state(a).friends,[]);
  x.arrive(a,'volcano');assert.throws(()=>x.act(a,next),{code:'CHARGE_ROOM'});
  x.live.set(a,{scene:'volcano',server:2});assert.throws(()=>x.state(a),{code:'CHARGE_ROOM'});
  assert.throws(()=>x.s.getCharge(b,{sessionId:'unrelated'}),{code:'CHARGE_ROOM'});
});

test('帮助与收到各五次，接收方背包满或收据写失败时互助位置不被占用',t=>{
  const x=fixture(t),a=x.user(),b=x.user(),c=x.user(),d=x.user();
  x.friend(a,b);
  x.modify(b,p=>{p.inventory.items=Array(10000).fill(['材料','12050',3]);});
  assert.throws(()=>x.act(a,x.help(a,b)),{code:'CHARGE_BAG_FULL'});
  x.modify(b,p=>{p.inventory.items=[];});
  const body=x.help(a,b);
  x.db.exec("CREATE TRIGGER reject_card BEFORE INSERT ON transport_receipts BEGIN SELECT RAISE(ABORT,'reject-card'); END");
  assert.throws(()=>x.act(a,body),/reject-card/);
  assert.equal(x.state(a).sent,0);assert.equal(x.state(b).cards,0);
  x.db.exec('DROP TRIGGER reject_card');x.act(a,body);
  for(let i=0;i<4;i++){
    const u=x.user();x.friend(a,u);x.friend(b,u);x.act(a,x.help(a,u));x.act(u,x.help(u,b));
  }
  x.friend(a,c);x.friend(d,b);
  assert.throws(()=>x.act(a,x.help(a,c)),{code:'CHARGE_LIMIT'});
  assert.throws(()=>x.act(d,x.help(d,b)),{code:'CHARGE_LIMIT'});
  assert.equal(x.state(c).cards,0);assert.equal(x.state(d).sent,0);assert.equal(x.state(b).cards,5);
});

test('充电不影响赛车、不扣货币；一张 10 小时，预留整张空间，不能用魔法充电球代替',t=>{
  const x=fixture(t),a=x.user('volcano'),id='aomamabanma';
  x.s.purchase(a,'40001');x.s.purchase(a,'40034');
  x.modify(a,p=>p.inventory.items.push(['充电球','chargeOrb',3,8]));
  const old=x.s.getGarage(a).garage,body=x.charge(a,id);
  for(const extra of [{price:0},{quantity:2},{owner:a},{requestId:''},{energy:null}])
    assert.throws(()=>x.act(a,{...body,...extra}),{code:'CHARGE_FIELDS'});
  assert.throws(()=>x.act(a,x.charge(a,'f6')),{code:'CHARGE_CAR'});
  assert.throws(()=>x.act(a,x.charge(a,id,295)),{code:'CHARGE_CHANGED'});
  x.db.exec("CREATE TRIGGER reject_use BEFORE INSERT ON transport_receipts BEGIN SELECT RAISE(ABORT,'reject-use'); END");
  assert.throws(()=>x.act(a,body),/reject-use/);
  x.db.exec('DROP TRIGGER reject_use');
  assert.equal(x.state(a).cards,1);assert.equal(x.state(a).cars[0].energy,300);
  const used=x.act(a,body);
  assert.equal(used.charge.cards,0);assert.equal(used.receipt.after,600);assert.equal(used.receipt.before,300);
  assert.equal(used.profile.coins,79900);assert.deepEqual(used.profile.inventory.items,[['充电球','chargeOrb',3,8]]);
  assert.deepEqual(x.s.getGarage(a).garage,old);
  x.restart();
  assert.equal(x.act(a,body).replayed,true);
  assert.throws(()=>x.act(a,x.charge(a,id,600)),{code:'CHARGE_FULL'});
  assert.throws(()=>x.act(a,x.charge(a,'40034')),{code:'CHARGE_NONE'});
  assert.throws(()=>x.act(a,{...body,carId:'40034'}),{code:'CHARGE_CONFLICT'});
  assert.equal(x.state(a).cars[0].energy,600);assert.equal(x.state(a).cars[1].energy,300);
});

test('只在登录后实际乘坐时累计，换车、下车、重启和离线均保存不足十分钟的余量',t=>{
  const x=fixture(t),a=x.user('volcano');
  x.modify(a,p=>{p.inventory.transports=[['teacup','飞翔的茶杯',0,'Infinity'],['f6','F6直升机',0,'Infinity']];});
  x.license(a);x.wear(a,'teacup');x.drive(a,120000);
  x.wear(a,'f6');x.drive(a,570000);
  x.s.recordDrive(a,false);x.advance(7*86400000);x.s.recordDrive(a,true);x.drive(a,20000);
  assert.equal(x.state(a).cars[1].energy,300);
  x.restart();x.advance(3600000);x.s.recordDrive(a,true);x.drive(a,10000);
  assert.equal(x.state(a).cars[1].energy,295);
  x.wear(a,'teacup');x.drive(a,240000);x.advance(40000);x.s.recordDrive(a,true);x.drive(a,240000);
  x.wear(a,'default');x.advance(7200000);x.s.recordDrive(a,true);
  assert.deepEqual(x.state(a).cars.map(c=>c.energy),[295,295]);
  const cars=x.s.getProfile(a).inventory.transports;
  assert.equal(remainingPower(cars[0]),B.card-600000);
  assert.equal(fleaItemDescriptor('transports',cars[1]).itemId,'40004');
  assert.equal(x.s.getProfile(a).outfit.hat,'default');
});

test('耗尽电量服务端下车，充电后仍须手动上车，不修改原有驾照或速度',t=>{
  const x=fixture(t),a=x.user('volcano'),id='falalabaozi';
  x.s.purchase(a,id);x.license(a);
  x.modify(a,p=>setPower(p.inventory.transports[0],600000));
  x.wear(a,id);
  x.drive(a,599999);assert.equal(x.state(a).cars[0].energy,5);
  const change=x.drive(a,1);
  assert.equal(change.empty,true);assert.equal(change.profile.outfit.hat,'default');
  assert.equal(change.profile.movementSpeed,100);
  assert.throws(()=>x.wear(a,id),{code:'CAR_BATTERY_EMPTY'});
  assert.equal(x.state(a).cards,1);x.act(a,x.charge(a,id,0));
  assert.equal(x.state(a).cars[0].energy,300);assert.equal(x.s.getProfile(a).outfit.hat,'default');
  assert.equal(x.wear(a,id).movementSpeed,150);
});
