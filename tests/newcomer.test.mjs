import test from 'node:test';
import assert from 'node:assert/strict';
import {createNewcomerStore} from '../server/newcomer.mjs';
import {timedFixture} from './timed-events-fixture.mjs';
import {noon,serverFixture} from './video-room-fixture.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {KNOWLEDGE_QUESTIONS} from '../server/knowledge-catalog.mjs';

const call=(user,action,ticket,target,options={})=>user.post({action,ticket,target,...options},'/api/handbook/map');
test('newcomer map runs in a training room, grants all three prizes exactly once and never moves the real actor',async t=>{
  const {create}=await serverFixture(t),a=create('新蛋');
  assert.equal((await call(a,'start')).status,409);
  const socket=await a.connect();await socket.join('1');
  const before=a.profile,start=await call(a,'start');
  assert.equal(start.status,200);
  assert.equal((await call(a,'start')).ticket,start.ticket);
  assert.equal((await call(a,'finish',start.ticket,'2')).status,400);
  assert.equal((await call(a,'finish',start.ticket,'3',{coins:999})).status,400);
  assert.deepEqual(a.profile,before);
  const responses=await Promise.all([call(a,'finish',start.ticket,'3'),call(a,'finish',start.ticket,'3')]);
  assert.equal(responses.filter(r=>r.prize).length,1);
  assert.equal(responses.filter(r=>r.replayed).length,1);
  const after=a.profile;
  assert.equal(after.scene,before.scene);
  assert.equal(after.coins,before.coins+200);
  assert.equal(after.handbookMapCompleted,true);
  assert.equal(after.outfit.hat,before.outfit.hat);
  assert.deepEqual(after.inventory.items,[['竹蜻蜓','qingteng',3,10]]);
  assert.deepEqual(after.inventory.caps,[['rookie','新手专属盒帽',0,'Infinity']]);
  assert.equal(fleaItemDescriptor('caps',after.inventory.caps[0]),null);
  const next=await call(a,'start');assert.equal(next.completed,true);assert.equal(next.ticket,undefined);
  assert.deepEqual(a.profile,after);
});
test('the map ticket expires, cannot be shared, and rejects forged award fields',async t=>{
  const {create,advance}=await serverFixture(t),a=create('河流'),b=create('浪花');
  const x=await a.connect(),y=await b.connect();await x.join('1');await y.join('1');
  const ticket=(await call(a,'start')).ticket;
  const other=(await call(b,'start')).ticket;
  assert.notEqual(ticket,other);
  assert.equal((await call(b,'finish',ticket,'3')).status,409);
  assert.equal((await call(a,'start',ticket)).status,400);
  assert.equal((await call(b,'finish',other,'3',{hat:'new'})).status,400);
  advance(noon+20*60000);
  assert.equal((await call(a,'finish',ticket,'3')).status,409);
  const fresh=await call(a,'start');
  assert.ok(fresh.ticket);assert.notEqual(fresh.ticket,ticket);
  assert.equal((await call(a,'finish',fresh.ticket,'3')).completed,true);
  assert.equal(b.profile.coins,b.p.coins);
  assert.equal(b.profile.handbookMapCompleted,undefined);
});

test('knowledge deck keeps six recorded questions; every unique question has exactly one valid option key',()=>{
  const rows=KNOWLEDGE_QUESTIONS;
  assert.equal(new Set(rows.map(q=>q.id)).size,rows.length);
  assert.equal(new Set(rows.map(q=>q.prompt)).size,rows.length);
  for(const q of rows){
    assert.equal(q.options.filter(o=>o.id===q.answer).length,1,q.id);
    assert.equal(new Set(q.options.map(o=>o.text)).size,['andes','triangle'].includes(q.id)?2:3,q.id);
  }
  const recorded=rows.filter(q=>/^ep[123]-\d\d:\d\d$/.test(q.source));
  assert.deepEqual(recorded.map(q=>q.options.find(o=>o.id===q.answer).text),['菠菜','奶泡泡','周华健','正义不一定战胜邪恶','李宗盛','2013年暑假']);
});

const practice=(user,lesson,action='start',ticket,target,extra={})=>user.post({lesson,action,ticket,target,...extra},'/api/handbook/practice');
const recorded=[
  ['news','3',200,'百变豆','bianbiandou'],
  ['shop','waterball',300,'聚光灯','spotlight'],
  ['inventory','rookie',100,'泡泡糖','bubblegum'],
  ['help','chat',200,'流星羽毛','feather']
];

test('the four later tutorials plus map grant exactly 1000 coins and five ten-stacks, not a real purchase or equipment change',async t=>{
  const {create}=await serverFixture(t),a=create('报童'),b=create('同桌');
  assert.equal((await practice(a,'news')).status,409);
  const ws=await a.connect();await ws.join('1');
  const before=a.profile;
  for(const [lesson,target,coins,name,item] of recorded){
    const {ticket}=await practice(a,lesson);assert.ok(ticket);
    assert.equal((await practice(a,lesson)).ticket,ticket);
    const balance=a.profile.coins;
    const finish=()=>practice(a,lesson,'finish',ticket,target);
    const responses=await Promise.all([finish(),finish()]);
    assert.equal(responses.filter(r=>r.replayed).length,1);
    assert.deepEqual(responses.filter(r=>r.prize).map(r=>r.prize),[{coins,item,quantity:10}]);
    for(const r of responses){
      assert.equal(r.status,200);assert.equal(r.completed,true);assert.equal(r.lesson,lesson);
      assert.equal(r.profile.coins,balance+coins);assert.ok(r.profile.handbookPracticed.includes(lesson));
      assert.deepEqual(r.profile.inventory.items.at(-1),[name,item,3,10]);
    }
    const replay=await practice(a,lesson);assert.equal(replay.completed,true);
    assert.equal(replay.ticket,undefined);assert.equal(replay.prize,undefined);
  }
  const lessons=recorded.map(row=>row[0]),items=recorded.map(row=>[row[3],row[4],3,10]);
  assert.deepEqual(a.profile,{...before,coins:before.coins+800,inventory:{...before.inventory,items},revision:before.revision+4,handbookPracticed:lessons});
  assert.equal(b.profile.handbookPracticed,undefined);
  const ticket=(await call(a,'start')).ticket;assert.ok(ticket);
  await call(a,'finish',ticket,'3');assert.deepEqual(a.profile.handbookPracticed,lessons);assert.equal(a.profile.coins,before.coins+1000);
  assert.deepEqual(a.profile.inventory.items,[...items,['竹蜻蜓','qingteng',3,10]]);
  assert.deepEqual(a.profile.outfit,before.outfit);
});

test('attempts are account and lesson scoped, expire, and cannot specify prize fields, a price, or a forged target',async t=>{
  const {create,advance}=await serverFixture(t),a=create('新芽'),b=create('飞鱼');
  await (await a.connect()).join('1');await (await b.connect()).join('1');
  const before=a.profile,{ticket}=await practice(a,'news');
  const {ticket:shop}=await practice(a,'shop');
  assert.notEqual(ticket,shop);
  for(const lesson of ['map','unknown','constructor',null,['news']])assert.equal((await practice(a,lesson)).status,400);
  assert.equal((await practice(a,'news','start',ticket)).status,400);
  assert.equal((await practice(a,'news','finish',ticket,'2')).status,400);
  assert.equal((await practice(a,'shop','finish',ticket,'waterball')).status,409);
  assert.equal((await call(a,'finish',ticket,'3')).status,409);
  assert.equal((await practice(b,'news','finish',ticket,'3')).status,409);
  for(const extra of [{price:0},{coins:500},{item:'waterball'},{quantity:99},{hat:'rookie'},{account:b.profile.account}]){
    assert.equal((await practice(a,'shop','finish',shop,'waterball',extra)).status,400);
  }
  advance(noon+20*60000);
  assert.equal((await practice(a,'news','finish',ticket,'3')).code,'LESSON_EXPIRED');
  const again=await practice(a,'news');assert.notEqual(again.ticket,ticket);
  assert.equal((await practice(a,'news','finish',ticket,'3')).code,'LESSON_SESSION');
  assert.deepEqual(a.profile,before);
  assert.equal((await practice(a,'news','finish',again.ticket,'3')).prize.coins,200);
});

test('backpack, balance and persistence failures roll back both the award and its receipt; reopening cannot duplicate it',t=>{
  const x=timedFixture(t),account=x.user();
  const open=()=>createNewcomerStore({...x.open().deps,getLiveActor:()=>({server:1,scene:'6'})});
  const invoke=(store,body={action:'start'})=>store.handbookPractice(account,{lesson:'news',...body},{sessionId:'local'});
  const server=open(),{ticket}=invoke(server),finish={action:'finish',ticket,target:'3'};
  x.patch(account,p=>{
    p.handbookPracticed=['news']; // earlier stamp-only client
    p.inventory.items=Array.from({length:10000},()=>['土豆','tudou',3]);
  });
  const reject=(code)=>{
    const before=x.snapshot();assert.throws(()=>invoke(server,finish),code);assert.equal(x.snapshot(),before);assert.equal(invoke(server).ticket,ticket);
  };
  reject({code:'LESSON_CAPACITY'});
  x.patch(account,p=>p.inventory.items=[['百变豆','bianbiandou',3,999999]]);
  reject({code:'LESSON_CAPACITY'});
  x.patch(account,p=>{p.inventory.items=[['百变豆','bianbiandou',3]];p.coins=999999999;});
  reject({code:'BALANCE_LIMIT'});
  x.patch(account,p=>p.coins=230);x.failPersist(true);reject(/persistence failure/);x.failPersist(false);
  const result=invoke(open(),finish);
  assert.equal(result.profile.coins,430);assert.deepEqual(result.profile.inventory.items,[['百变豆','bianbiandou',3,11]]);
  assert.deepEqual(result.profile.handbookPracticed,['news']);
  x.patch(account,p=>p.inventory.items=[]);
  const restarted=open();assert.equal(invoke(restarted,finish).replayed,true);assert.equal(invoke(restarted).completed,true);
  assert.deepEqual(x.profile(account).inventory.items,[]);assert.equal(x.profile(account).coins,430);
});
