import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';

const no=(f,code)=>assert.throws(f,{code:'WEEKEND_DESK_'+code});
const active=[1,0,2,0,1,2],winter=[2,0,1,2,1,0];
function setup(t){
  let paused=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>paused});
  const a=x.player('雪团','square'),b=x.player('石榴','1');
  const read=(p=a)=>x.store.getWeekendDesk(p.account,p.context).desk;
  const make=(choice,p=a)=>{
    const {account:owner,scene,server,current}=read(p);
    const base={issue:'75',owner,scene,server,requestId:randomUUID()};
    return scene==='snowMount'?{...base,action:'stamp'}:
      {...base,action:'answer',turn:current?.turn??0,question:current?.next??0,choice};
  };
  const send=(q,p=a)=>x.store.weekendDeskAction(p.account,q,p.context);
  const finish=()=>{a.visit('book',2);return winter.map(i=>send(make(i)));};
  return {...x,a,b,make,read,send,finish,pause:v=>paused=v};
}

test('十二月周末 · 广场为 75 期，原十一月三场和一月抢答保持独立',t=>{
  const {store,a,read,send,make}=setup(t);
  const d=read();
  assert.equal(d.issue,'75');assert.equal(d.current,null);assert.equal(d.activity,null);assert.equal(d.stamp,null);
  assert.deepEqual(d.program.map(r=>[r.slot,r.station,r.scene,r.place,r.time,r.title,r.host,r.byline]),[
    ['active',6,'1','中央车站','2012 年 12 月 8 日 14:00','活跃度up up up','珊珊','姗姗'],
    ['winter',2,'book','盒子书屋','2012 年 12 月 9 日 14:00','冬季旅游景点面面观','点点','点点']]);
  assert.ok(d.program.every(e=>!e.note&&!e.done&&!e.cards&&!e.solved&&e.total===6));
  a.visit('1',6);
  const first=read().current;
  assert.deepEqual(Object.keys(first.note[0]).sort(),['options','solved','text','tries']);
  assert.deepEqual(first.note.slice(1),Array(5).fill(null));
  const q=make(1);
  send(q);
  a.visit('5',33);
  assert.deepEqual(store.getWeekends(a.account,a.context).weekend.program.map(e=>e.host),['珊珊','蜗牛','点点']);
  store.weekendAnswer(a.account,{owner:a.account,server:33,scene:'5',requestId:q.requestId,choice:1,question:0,turn:0},a.context);
  no(()=>read(),'ROOM');
  a.visit('book',2);assert.equal(read().current.turn,0);
  a.visit('1',6);assert.equal(read().current.turn,1);
  assert.deepEqual(send(q).receipt,read().current.done[0]);
});

test('十二月周末 · 必须本人在原场原站，错站仅展示个人日程',t=>{
  const {store,actors,a,b,send,make,read}=setup(t);
  for(const [scene,station]of [['1',6],['book',2]]){
    a.visit(scene,station+1);assert.equal(read().current,null);no(()=>send(make(0)),'ROOM');
    a.visit(scene,station);const q=make(0),saved=actors.get(a.account);
    no(()=>store.getWeekendDesk(a.account,b.context),'ROOM');
    no(()=>store.weekendDeskAction(a.account,q,b.context),'ROOM');
    for(const patch of [{server:5},{scene:'square'},{owner:b.account},{teamId:9}]){
      actors.set(a.account,{...saved,...patch});
      no(()=>read(),'ROOM');no(()=>send(q),'ROOM');
    }
    actors.set(a.account,saved);
    for(const patch of [{owner:b.account},{server:4},{scene:scene==='book'?'1':'book'}])no(()=>send({...q,...patch}),'ROOM');
    for(const patch of [{issue:'108'},{issue:75},{owner:null},{slot:'active'},{turn:'0'},{choice:true},
      {question:null},{action:'stamp'},{scene:'4'},{requestId:'x'},{choice:3},{prize:8}])
      no(()=>send({...q,...patch}),'FORM');
    assert.equal(read().current.turn,0);
  }
});

test('十二月周末 · 同号精确重读，错题回到队尾，重开和跨日不丢进度',t=>{
  const {a,b,send,make,read,pause,tick}=setup(t);
  a.visit('1',6);b.visit('1',6);
  const before=a.profile(),q=make(0),wrong=send(q);
  assert.equal(wrong.receipt.correct,false);assert.ok(wrong.desk.current.note[0].hint);
  assert.equal(wrong.desk.current.note[0].answer,undefined);
  no(()=>send({...q,choice:1}),'CONFLICT');
  no(()=>send({...q,requestId:q.requestId.replaceAll('-','')}),'CONFLICT');
  no(()=>send({...q,requestId:randomUUID()}),'STALE');
  pause(true);assert.equal(send(q).replayed,true);no(()=>send(make(0)),'PAUSE');pause(false);
  for(const choice of active.slice(1))assert.equal(send(make(choice)).receipt.correct,true);
  assert.equal(read().current.next,0);assert.equal(read().current.first,5);
  no(()=>send(make(0)),'REPEAT');
  assert.deepEqual(a.profile(),before);assert.equal(read(b).current.turn,0);
  a.visit('square',4);tick(86400000);assert.equal(read().program[0].solved,5);no(()=>send(q),'ROOM');
  a.visit('1',6);assert.equal(send(make(1)).desk.current.next,null);
  assert.equal(send(q).desk.current.solved,6);no(()=>send(make(1)),'END');
});

test('十二月周末 · 三球读同一份真实取材账，答题和换站不增加活跃度',t=>{
  const {store,a,read,make,send,tick}=setup(t);
  a.visit('1',6);
  const zero={care:0,skill:0,sport:0};
  for(const choice of active)send(make(choice));
  assert.deepEqual(read().activity.daily,zero);
  const version=store.getStationInteractions(a.account).station.rules.version;
  for(const [targetId,action]of [['station-dog','tickle'],['station-trash','search'],['station-trash-inspect','inspect']]){
    const [x,y]=action==='tickle'?[765,345]:[630,295];
    store.savePosition(a.account,{scene:'1',server:6,x,y,visitOwner:''});
    store.stationInteractionAction(a.account,{requestId:randomUUID(),version,targetId,action});
  }
  assert.deepEqual(read().activity.daily,{care:1,skill:1,sport:1});
  assert.deepEqual(read().activity.daily,store.getProfessions(a.account).professions.citizen.activity.daily);
  a.visit('1',4);assert.equal(read().activity,null);a.visit('1',6);
  tick(86400000);assert.deepEqual(read().activity.daily,zero);assert.equal(read().current.solved,6);
});

test('十二月周末 · 书屋全对后到 2 站雪山手动盖印，原单可查，不动背包和余额',t=>{
  const {db,a,b,read,send,make,finish,pause}=setup(t);
  a.visit('snowMount',2);no(()=>send(make()),'BOOK');
  const rows=finish();assert.ok(rows.every(row=>row.receipt.correct));
  const original=rows[0].receipt;
  no(()=>send({...make(1),action:'stamp'}),'FORM');
  a.visit('snowMount',6);no(()=>send(make()),'ROOM');a.visit('snowMount',2);
  assert.equal(read().stamp,null);
  const p=a.profile(),q=make();
  no(()=>send({...q,requestId:original.requestId}),'CONFLICT');
  no(()=>send({...q,turn:0}),'FORM');
  db.exec("CREATE TRIGGER pause_stamp BEFORE INSERT ON weekend_desk BEGIN SELECT RAISE(ABORT,'paused'); END;");
  assert.throws(()=>send(q),/paused/);assert.equal(read().stamp,null);
  db.exec('DROP TRIGGER pause_stamp');
  const {receipt,replayed}=send(q);assert.equal(replayed,false);assert.equal(receipt.slot,'snow');
  assert.deepEqual(a.profile(),p);
  assert.equal(read(b).stamp,null);
  no(()=>send(make()),'END');pause(true);assert.deepEqual(send(q).receipt,receipt);
  a.visit('book',2);assert.deepEqual(read().stamp,receipt);assert.equal(read().current.solved,6);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('十二月周末 HTTP · 双击同号一次落库，其他选项冲突，重读须同人同站',async t=>{
  const x=setup(t),{a,b,db,read,make}=x;
  const call=await activityApi(t,x),path='weekend-desk',action=path+'/action';
  assert.equal((await call(null,path)).status,401);
  assert.equal((await call(a,path+'?issue=108')).status,400);
  assert.equal((await call(a,path)).desk.issue,'75');
  a.visit('book',2);const q=make(2);
  assert.equal((await call(b,action,q)).status,409);
  const both=await Promise.all([call(a,action,q),call(a,action,q)]);
  assert.deepEqual(both.map(x=>x.replayed).sort(),[false,true]);
  assert.deepEqual(both[0].receipt,both[1].receipt);
  const race=await Promise.all([call(a,action,make(0)),call(a,action,make(2))]);
  assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);
  assert.equal(read().current.turn,2);a.visit('book',1);
  assert.equal((await call(a,action,q)).status,409);
  a.visit('book',2);assert.deepEqual((await call(a,action,q)).receipt,both[0].receipt);
  assert.equal(db.prepare('SELECT count(*) AS n FROM weekend_desk').get().n,2);
});

test('十二月周末 · 同一临时库重新打开后保留两期答卷和雪山印',t=>{
  const {a,read,send,make,finish,store,filename,actors,now}=setup(t);
  a.visit('5',33);
  const old=store.weekendAnswer(a.account,{owner:a.account,server:33,scene:'5',requestId:randomUUID(),choice:1,question:0,turn:0},a.context);
  a.visit('1',6);
  const q=make(1),station=send(q);
  finish();a.visit('snowMount',2);const seal=make();send(seal);
  const before=read();
  const next=createStore({filename,now,getLiveActor:(id,ctx)=>actors.get(id)?.sessionId===ctx.sessionId?actors.get(id):null});
  try{
    const ctx=next.createSession(a.account);
    const room=(scene,server)=>{
      actors.set(a.account,{account:a.account,scene,server,sessionId:ctx.sessionId});
      next.savePosition(a.account,{scene,server,visitOwner:''});
    };
    room('snowMount',2);
    assert.deepEqual(next.getWeekendDesk(a.account,ctx).desk,before);
    assert.equal(next.weekendDeskAction(a.account,seal,ctx).replayed,true);
    room('1',6);
    const kept=next.weekendDeskAction(a.account,q,ctx);
    assert.deepEqual(kept.receipt,station.receipt);assert.deepEqual(kept.desk.stamp,before.stamp);
    assert.equal(kept.desk.program[1].solved,6);
    room('5',33);
    assert.deepEqual(next.getWeekends(a.account,ctx).weekend,old.weekend);
  }finally{next.close();}
});
