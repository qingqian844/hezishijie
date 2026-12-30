import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../server/store.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {recordYard} from './helpers/box-record-yard.mjs';

test('仅第三关新取的扫帚有效，自己的院子、好友拿起未扫以及前两关旧票不计',t=>{
  const {p,host,home,enroll,read,sweep,jump,zuma,broom,tick,finish,nextDay}=recordYard(t);
  enroll();home();sweep();assert.equal(read().progress.sweep,0);nextDay();
  p.visit('7');jump();home();const before=broom();
  p.visit('pyramid');zuma(2500);assert.equal(read().step,3);assert.ok(read().openThrough>=3);
  home(host);assert.throws(()=>finish(before),{code:'YARD_EXPIRED'});assert.notEqual(broom(),before);assert.equal(read().progress.sweep,0);
  nextDay();home(p);sweep();assert.equal(read().progress.sweep,0);
  home(host);const ticket=broom();
  assert.equal(broom(),ticket);assert.throws(()=>finish(ticket),{code:'YARD_EARLY'});
  tick(2999);assert.throws(()=>finish(ticket),{code:'YARD_EARLY'});
  assert.equal(read().progress.sweep,0);
  tick(1);finish(ticket);assert.equal(read().progress.sweep,1);
  assert.throws(()=>finish(ticket),{code:'YARD_CLEAN'});assert.equal(read().progress.sweep,1);
});

test('中途解除好友、换站、过期、代扫和失去现场均不能冒领好友打扫进度',t=>{
  const {p,host,player,store,firstTwo,home,actors,read,broom,finish,tick}=recordYard(t);
  firstTwo();const stranger=player('隔壁朋友','1');
  home(stranger);assert.throws(broom,{code:'VISIT_FORBIDDEN'});
  home();const ticket=broom();tick(3000);
  actors.get(p.account).sessionId='连接失效';assert.throws(()=>finish(ticket),{code:'YARD_LOCATION'});
  home(host,2);assert.throws(()=>finish(ticket),{code:'YARD_EXPIRED'});
  const next=broom();tick(30000);
  assert.throws(()=>finish(next),{code:'YARD_EXPIRED'});
  const last=broom();tick(3000);store.removeFriend(p.account,host.account);
  assert.throws(()=>finish(last),{code:'VISIT_FORBIDDEN'});
  assert.equal(read().progress.sweep,0);
  assert.equal(store.getBoxRecord(host.account,host.context).record.progress.sweep,0);
});

test('一百次按真实院子事务逐日完成，换站与重开保留，过关后继续打扫也不越界',t=>{
  const {firstTwo,home,host,p,read,sweep,nextDay,store,db,filename,now}=recordYard(t);
  firstTwo();home();
  for(let n=1;n<=100;n++){
    if(n>1)nextDay();
    if(n===50)home(host,2);
    const result=sweep();
    assert.equal(result.yard.dirty,false);
    assert.equal(read().progress.sweep,n);assert.equal(read().step,n===100?4:3);
  }
  nextDay();sweep();
  assert.equal(db.prepare("SELECT COUNT(*) n FROM yard_events WHERE actor=? AND owner=? AND kind='sweep'").get(p.account,host.account).n,101);
  assert.equal(read().progress.sweep,100);assert.equal(read().progress.duel,0);
  const copy=createStore({filename,now});
  try{assert.deepEqual(copy.getBoxRecord(p.account,p.context).record,read());}
  finally{copy.close();}
  assert.equal(store.getBoxRecord(host.account,host.context).record.step,0);
});

test('院子落账或计数写入中断都保持脏院原票，补交一次不扣原奖励',t=>{
  const {firstTwo,home,host,p,store,db,tick,read,broom,finish}=recordYard(t);
  firstTwo();home();const ticket=broom(),before=p.profile();tick(3000);
  db.exec("CREATE TRIGGER fail_sweep BEFORE UPDATE ON box_records BEGIN SELECT RAISE(IGNORE); END");
  assert.throws(()=>finish(ticket),{code:'RECORD_WRITE'});assert.deepEqual(p.profile(),before);
  assert.equal(store.getYard(p.account,host.account).yard.dirty,true);assert.equal(read().progress.sweep,0);
  db.exec("DROP TRIGGER fail_sweep;CREATE TRIGGER miss_sweep BEFORE INSERT ON yard_events BEGIN SELECT RAISE(IGNORE); END");
  assert.throws(()=>finish(ticket),{code:'YARD_CHANGED'});assert.equal(read().progress.sweep,0);
  db.exec('DROP TRIGGER miss_sweep');
  assert.equal(broom(),ticket);assert.ok(finish(ticket).homeReward);assert.equal(read().progress.sweep,1);
});

test('HTTP 拿扫帚、等待、扫毕丢包和跨站重读，只登记当前操作人一次',async t=>{
  const x=recordYard(t),{p,home,host,firstTwo,read,tick,formYard}=x,request=await activityApi(t,x);
  firstTwo();home();const send=body=>request(p,'yard/action',body);
  const start=await send(formYard('start'));assert.equal(start.status,200);
  const payload=formYard('sweep',{ticket:start.sweep.ticket});
  tick(3000);assert.equal((await send({...payload,count:100})).status,400);
  assert.equal((await send(payload)).status,200);
  assert.equal((await send(payload)).status,409);
  assert.equal((await request(host,'box-record')).record.progress.sweep,0);
  p.visit('2',2);
  const rechecked=await request(p,'box-record');
  assert.equal(rechecked.record.server,2);assert.equal(rechecked.record.progress.sweep,1);
  assert.equal(read().step,3);
});
