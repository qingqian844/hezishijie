import test from 'node:test';
import assert from 'node:assert/strict';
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
