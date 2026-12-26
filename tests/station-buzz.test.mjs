import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {puzzles} from '../server/station-buzz-cards.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'BUZZ_'+code});
function setup(t){
  let paused=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>paused});
  const {store,now,player}=x,a=player('朝露','1'),b=player('碎玉','1'),c=player('沙果','1');
  for(const p of [a,b,c])p.visit('1',2);
  const read=(p=a)=>store.getStationBuzz(p.account,p.context).buzz;
  const send=(q,p=a)=>store.answerBuzz(p.account,q,p.context);
  function make(p=a,choice=right()){
    const {scene,server,slot}=read(p);
    return {owner:p.account,server,scene,slot,choice,requestId:randomUUID()};
  }
  const right=()=>puzzles[Math.floor(now()/30000)%puzzles.length][2];
  return {...x,a,b,c,read,send,make,right,pause:v=>paused=v};
}

test('车站抢答 · 同站同题，答错不占名次。截止前不显示答案、前后顺序或在场名单',t=>{
  const {a,b,c,read,make,send,tick,right,db,now}=setup(t);
  const before=[a,b,c].map(p=>p.profile());
  assert.equal(now()%30000,0);
  const open=read();
  assert.equal(open.text,read(c).text);assert.deepEqual(open.options,read(b).options);
  assert.equal(open.closes,now()+24000);assert.equal(open.ends,now()+30000);
  assert.equal(db.prepare('SELECT count(*) n FROM station_buzz_answers').get().n,0);
  const miss=make(a,(right()+1)%3),fast=make(b),second=make(c);
  for(const [p,q]of [[a,miss],[b,fast],[c,second]]){
    const res=send(q,p);
    assert.equal(res.buzz.revealed,null);assert.equal(res.replayed,false);
    assert.equal(res.buzz.open,true);assert.equal(res.buzz.score.played,0);
    assert.deepEqual(res.buzz.recent,[]);assert.deepEqual(res.buzz.mine,res.receipt);
    assert.deepEqual(Object.keys(res.receipt).sort(),['at','choice','requestId','server','slot']);
    assert.ok(!Object.hasOwn(res.buzz,'answer'));
  }
  const response=JSON.stringify(read(a));
  for(const s of [b.account,c.account,fast.requestId,second.requestId,'碎玉','沙果'])assert.ok(!response.includes(s));
  tick(23999);assert.equal(read().revealed,null);tick();
  for(const [p,place]of [[a,0],[b,1],[c,2]]){
    const r=read(p);
    assert.equal(r.open,false);
    assert.deepEqual([r.revealed.players,r.revealed.right,r.revealed.place,r.revealed.answer],[3,2,place,right()]);
    assert.equal(r.recent[0].place,place);
    assert.deepEqual({...r.score},{played:1,right:+!!place,first:+(place===1)});
  }
  tick(6000);assert.equal(read().slot,open.slot+1);
  assert.equal(read().mine,null);assert.equal(read().revealed,null);assert.equal(read().recent[0].choice,miss.choice);
  assert.deepEqual([a,b,c].map(p=>p.profile()),before);
});

test('车站抢答 · 每站各有第一个答对的人，同一角色换站不能再抢，也不能看到另一站的名次',t=>{
  const {a,b,c,read,make,send,tick}=setup(t);
  const q=make();send(q);b.visit('1',20);send(make(b),b);
  a.visit('1',20);
  assert.equal(read().elsewhere,true);assert.equal(read().mine,null);
  no(()=>send(q),'ROOM');no(()=>send(make()),'SENT');
  c.visit('1',2);send(make(c),c);tick(24000);
  assert.deepEqual([read().revealed.players,read().revealed.place],[1,null]);
  assert.equal(read().recent[0].server,2);
  assert.equal(read(b).revealed.place,1);assert.equal(read(c).revealed.place,2);
  a.visit('1',2);assert.equal(read().revealed.place,1);assert.equal(send(q).replayed,true);
  tick(6000);a.visit('1',20);assert.equal(send(make()).receipt.server,20);
});

test('车站抢答 · 站钟边界、换题、同号核对、停写与落盘失败',t=>{
  const {b,read,make,send,tick,pause,db}=setup(t);
  const q=make(),late=make(b);
  db.exec("CREATE TRIGGER deny_buzz AFTER INSERT ON station_buzz_answers BEGIN SELECT RAISE(ABORT,'buzz-stopped');END;");
  assert.throws(()=>send(q),/buzz-stopped/);db.exec('DROP TRIGGER deny_buzz');
  assert.equal(read().mine,null);tick(23999);const submitted=send(q);
  no(()=>send({...q,choice:(q.choice+1)%3}),'CONFLICT');
  no(()=>send({...q,requestId:q.requestId.replaceAll('-','')}),'CONFLICT');
  no(()=>send(make()),'SENT');pause(true);no(()=>send(late,b),'PAUSE');
  assert.deepEqual(send(q).receipt,submitted.receipt);pause(false);
  tick();no(()=>send(late,b),'TIME');assert.equal(read().revealed.place,1);
  tick(5999);assert.equal(read().open,false);tick();assert.equal(read().open,true);
  no(()=>send(late,b),'TIME');no(()=>send({...make(),slot:q.slot+2}),'TIME');
  const old=send(q);assert.equal(old.replayed,true);assert.equal(old.buzz.slot,q.slot+1);
  assert.deepEqual(old.receipt,submitted.receipt);assert.equal(old.buzz.mine,null);
});

test('车站抢答 · 二十四题完整轮转，保留最近六道已揭晓的个人答案，跨日核单不增加成绩',t=>{
  const {read,make,send,tick,db}=setup(t);
  const seen=new Set(),q=make();
  for(let i=0;i<24;i++){
    const {text,options,slot}=read();
    assert.ok(text&&options.length===3&&new Set(options).size===3);
    seen.add(text);send(i===0?q:make());tick(24000);
    const done=read();
    assert.ok(done.revealed.why&&done.revealed.right===1);
    assert.equal(done.recent.length,Math.min(i+1,6));assert.equal(done.recent[0].slot,slot);
    assert.ok(done.recent.every((r,n)=>r.slot===slot-n&&r.place===1&&r.answer===r.choice));
    tick(6000);
  }
  assert.equal(seen.size,24);tick(86400000*12);
  const old=send(q);
  assert.equal(old.replayed,true);assert.equal(old.buzz.recent.length,6);
  assert.deepEqual({...old.buzz.score},{played:24,right:24,first:24});
  assert.equal(db.prepare('SELECT count(*) n FROM station_buzz_answers').get().n,24);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('车站抢答 · 只接受车站本人的当轮选择，拒绝代答、访客和自报名次',t=>{
  const {a,b,actors,store,read,send,make}=setup(t);
  const q=make();
  for(const data of [null,[],true,{},'x'])no(()=>send(data),'FORM');
  for(const patch of [{owner:0},{scene:1},{server:0},{choice:-1},{choice:null},{choice:1.1},{choice:3},
    {requestId:'x'},{slot:'3'},{slot:-1},{place:1},{answer:1},{reward:3},{at:10},{time:1}])
    no(()=>send({...q,...patch}),'FORM');
  no(()=>send({...q,server:1}),'ROOM');no(()=>send({...q,owner:b.account}),'ROOM');
  no(()=>store.getStationBuzz(a.account,b.context),'ROOM');
  no(()=>store.answerBuzz(a.account,q,{}),'ROOM');
  const live=actors.get(a.account);
  for(const change of [{scene:'5'},{server:1},{owner:b.account},{teamId:22}]){
    actors.set(a.account,{...live,...change});no(()=>read(),'ROOM');no(()=>send(q),'ROOM');
  }
  a.visit('book',2);no(()=>send(q),'ROOM');a.visit('1',2);assert.equal(read().mine,null);
});

test('车站抢答 HTTP · 三人同场并发、相同编号与改选竞争，揭晓后才出现顺序',async t=>{
  const x=setup(t),{a,b,c,make,tick}=x;
  const call=await activityApi(t,x),path='station-buzz',post=path+'/answer';
  assert.equal((await call(null,path)).status,401);
  assert.equal((await call(a,path+'?slot=1')).status,400);
  assert.equal((await call(a,path)).buzz.server,2);
  const [one,two,three]=[a,b,c].map(p=>make(p));
  assert.equal((await call(b,post,one)).status,409);
  assert.equal((await call(a,post,one,'https://example.org')).status,403);
  const replies=await Promise.all([call(a,post,one),call(b,post,two),call(a,post,one),call(c,post,three)]);
  assert.equal(replies.filter(r=>r.replayed).length,1);
  assert.ok(replies.every(r=>r.status===200&&r.buzz.revealed===null));
  assert.deepEqual(replies[0].receipt,replies[2].receipt);
  tick(24000);
  const results=await Promise.all([a,b,c].map(p=>call(p,path)));
  assert.deepEqual(results.map(r=>r.buzz.revealed.place).sort(),[1,2,3]);
  tick(6000);const q=make();
  const race=await Promise.all([call(a,post,q),call(a,post,{...q,choice:(q.choice+1)%3,requestId:randomUUID()})]);
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  const original=await call(a,post,one);
  assert.equal(original.replayed,true);assert.equal(original.buzz.slot,q.slot);
  assert.equal(original.receipt.slot,one.slot);
});
