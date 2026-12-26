import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {weekends} from '../server/weekend-cards.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'WEEKEND_'+code});
function setup(t){
  let paused=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>paused});
  const {store,player}=x,a=player('雨点','5'),b=player('雪球','volcano');
  const read=(p=a)=>store.getWeekends(p.account,p.context).weekend;
  const send=(q,p=a)=>store.weekendAnswer(p.account,q,p.context);
  function make(choice,p=a){
    const {scene,server,current:{turn,next:question}}=read(p);
    return {scene,server,turn,question,choice,requestId:randomUUID(),owner:p.account};
  }
  return {...x,a,b,read,make,send,pause:v=>paused=v};
}

test('周末活动 · 三场按原公告列出，其他场仅展示进度，未答不透露答案与讲解',t=>{
  const {read,db,a,b}=setup(t);
  assert.deepEqual(read().program.map(r=>[r.host,r.station,r.scene,r.title,r.time]),[
    ['珊珊',33,'5','盒子猜谜','2012 年 11 月 24 日 14:00'],
    ['蜗牛',3,'volcano','爱神知识问答','2012 年 11 月 25 日 11:00'],
    ['点点',6,'4','探秘冰雪天','2012 年 11 月 25 日 14:00']
  ]);
  for(const p of [a,b]){
    const {current:c,program}=read(p);
    assert.ok(program.every(r=>!r.note&&!r.done&&r.first===0&&r.solved===0&&r.total===6));
    assert.equal(c.next,0);assert.equal(c.turn,0);assert.deepEqual(c.done,[]);
    assert.deepEqual(Object.keys(c.note[0]).sort(),['options','solved','text','tries']);
    assert.deepEqual(c.note.slice(1),Array(5).fill(null));
  }
  assert.equal(db.prepare('SELECT count(*) n FROM weekend_answers').get().n,0);
});

test('周末活动 · 答错回到队尾，同一题最多三次。换站、跨月、重读原答卷均不追加次数',t=>{
  const {a,read,make,send,tick}=setup(t);
  const start=make(2),first=send(start);
  assert.equal(first.receipt.correct,false);
  const sheet=first.weekend.current;
  assert.equal(sheet.next,1);assert.ok(sheet.note[0].hint);assert.equal(sheet.note[0].answer,undefined);
  assert.deepEqual(sheet.note[0].tries,[2]);
  const stale=make(0);a.visit('4',20);no(()=>send(stale),'ROOM');
  assert.equal(read().current.next,0);
  a.visit('5',20);tick(86400000*45);no(()=>send(stale),'ROOM');
  for(const pick of [0,2,0,1,2])send(make(pick));
  assert.equal(read().current.first,5);assert.equal(read().current.next,0);
  no(()=>send(make(2)),'REPEAT');
  send(make(0));const fix=send(make(1)).weekend.current;
  assert.deepEqual(fix.note[0].tries,[2,0,1]);assert.equal(fix.note[0].answer,1);
  assert.ok(fix.note[0].why);assert.equal(fix.note[0].hint,undefined);
  assert.deepEqual([fix.turn,fix.next,fix.first,fix.solved],[8,null,5,6]);
  no(()=>send({...make(0),question:0}),'END');
  a.visit('5');const old=send(start);
  assert.equal(old.replayed,true);assert.deepEqual(old.receipt,first.receipt);
  assert.deepEqual(old.weekend.current,fix);
});

test('周末活动 · 六道全对只记首答，三地各有一份答卷，与其他人或普通抢答无关',t=>{
  const {a,b,read,make,send,db}=setup(t);
  for(const [i,session] of weekends.entries()){
    a.visit(session.scene,1);
    const before=a.profile();
    for(const [q,[text,options,answer,hint,why]]of session.cards.entries()){
      assert.equal(new Set(options).size,3);assert.ok(text&&options[answer]&&hint&&why);
      const {receipt,weekend:{current:c}}=send(make(answer));
      assert.equal(receipt.correct,true);assert.equal(c.solved,q+1);
      assert.equal(c.first,q+1);assert.equal(c.note[q].why,why);
    }
    assert.equal(read().program.filter(r=>r.solved===6).length,i+1);
    assert.deepEqual(a.profile(),before);
  }
  assert.ok(read(b).program.every(r=>r.first===0&&r.solved===0));
  send(make(0,b),b);
  assert.ok(read().program.every(r=>r.solved===6));
  assert.ok(!JSON.stringify(read()).includes(b.account));
  assert.equal(db.prepare('SELECT count(*) n FROM weekend_answers').get().n,19);
});

test('周末活动 · 只接受当前会话及本人在线场景，不信任客户端进度、答案或奖品',t=>{
  const {store,actors,a,b,read,make,send}=setup(t);
  const q=make(1);
  for(const patch of [{owner:null},{scene:'6'},{server:'1'},{turn:-1},{question:null},{choice:'1'},
    {choice:3},{choice:1.5},{choice:true},{requestId:'a'},{reward:1},{first:3},{answer:1},{at:3}])
    no(()=>send({...q,...patch}),'FORM');
  for(const data of [null,[],{},'ok'])no(()=>send(data),'FORM');
  no(()=>send({...q,question:1}),'STALE');no(()=>send({...q,turn:1}),'STALE');
  no(()=>send({...q,owner:b.account}),'ROOM');
  no(()=>store.weekendAnswer(a.account,q,b.context),'ROOM');
  no(()=>store.getWeekends(a.account,{}),'ROOM');
  const live=actors.get(a.account);
  for(const change of [{scene:'4'},{server:20},{owner:b.account},{teamId:1}]){
    actors.set(a.account,{...live,...change});
    no(()=>read(),'ROOM');no(()=>send(q),'ROOM');
  }
  actors.set(a.account,live);a.visit('7');no(()=>read(),'ROOM');
  a.visit('5');assert.equal(read().current.turn,0);
});

test('周末活动 · 同号改选和旧题冲突。写入失败回退，更新期间仅重读已交记录',t=>{
  const {read,send,make,db,pause}=setup(t);
  const q=make(0),loser=make(1);
  db.exec("CREATE TRIGGER nope AFTER INSERT ON weekend_answers BEGIN SELECT RAISE(ABORT,'no-write');END;");
  assert.throws(()=>send(q),/no-write/);db.exec('DROP TRIGGER nope');
  assert.equal(read().current.turn,0);const ok=send(q);
  no(()=>send(loser),'STALE');no(()=>send({...q,choice:1}),'CONFLICT');
  no(()=>send({...q,requestId:q.requestId.replaceAll('-','')}),'CONFLICT');
  const next=make(0);pause(true);no(()=>send(next),'PAUSE');
  assert.deepEqual(send(q).receipt,ok.receipt);
  pause(false);send(next);
  db.exec('UPDATE weekend_answers SET question=4 WHERE turn=1');
  no(()=>read(),'DATA');
});

test('周末活动 HTTP · 双击、不同选项并发、跨号换站与重开核单',async t=>{
  const x=setup(t),{a,b,make,read,db}=x;
  const call=await activityApi(t,x),path='weekends',answer=path+'/answer';
  assert.equal((await call(null,path)).status,401);
  assert.equal((await call(a,path+'?place=5')).status,400);
  assert.equal((await call(a,path)).weekend.current.title,'盒子猜谜');
  const q=make(1);
  assert.equal((await call(b,answer,q)).status,409);
  assert.equal((await call(a,answer,q,'https://example.org')).status,403);
  const both=await Promise.all([call(a,answer,q),call(a,answer,q)]);
  assert.deepEqual(both.map(x=>x.replayed).sort(),[false,true]);assert.deepEqual(both[0].receipt,both[1].receipt);
  const race=await Promise.all([call(a,answer,make(0)),call(a,answer,make(2))]);
  assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);
  assert.equal(read().current.turn,2);a.visit('5',20);
  assert.equal((await call(a,answer,q)).status,409);
  a.visit('5');const replay=await call(a,answer,q);
  assert.equal(replay.weekend.current.turn,2);assert.deepEqual(replay.receipt,both[0].receipt);
  assert.equal(db.prepare('SELECT count(*) n FROM weekend_answers').get().n,2);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('周末活动 · 历史场次的 33、3、6 站均可答，进度跟随账号回到 1 站',t=>{
  const {a,send,make,read}=setup(t);
  for(const [scene,station,choice]of [['5',33,1],['volcano',3,2],['4',6,0]]){
    a.visit(scene,station);
    const {weekend,receipt}=send(make(choice));
    assert.equal(receipt.server,station);assert.equal(receipt.scene,scene);
    assert.equal(receipt.correct,true);assert.equal(weekend.current.station,station);
    a.visit(scene);
    assert.equal(read().server,1);assert.deepEqual(read().current.done,[receipt]);
  }
  assert.deepEqual(read().program.map(r=>r.first),[1,1,1]);
});
