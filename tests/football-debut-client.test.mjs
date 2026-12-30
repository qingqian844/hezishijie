import test from 'node:test';
import assert from 'node:assert/strict';
import {validDebut,validResult} from '../public/legacy/local-football-debut.js';
import {footballDesk} from './helpers/football-desk.mjs';
import {footballBook,unlock} from './helpers/football-book.mjs';

function checked(f,args){
  const before=f.book(),body=f.body(args,before),data=f.act(body);
  assert.ok(validResult(data,body,before),args.op);
  return {before,body,data};
}
test('首发训练册界面 · 只认本人本站的颠球成绩、三种背包材料与复练样本',t=>{
  const f=footballBook(t);
  assert.ok(validDebut(f.state(),f.a.profile()));
  f.course();
  const p=f.a.profile(),state=f.state();
  assert.ok(validDebut(state,p));
  assert.equal(validDebut({...state,careers:{}},p),false);
  assert.equal(validDebut(state,{...p,account:'0000000'}),false);
  assert.equal(validDebut(state,{...p,server:2}),false);
  assert.equal(validDebut(state,{...p,scene:'paintingRoom'}),false);
  assert.equal(validDebut(state,{...p,visitOwner:'0000000'}),false);
  for(const change of [
    v=>v.materials.reverse(),v=>v.materials[0].id='31000004',
    v=>v.materials[1].bag++,v=>v.materials[2].samples++,
    v=>v.materials[0].need++,v=>v.juggles--,v=>v.dribbles++,
    v=>v.stage='dribble',v=>v.serial++,v=>v.ticket='',
  ]){
    const copy=structuredClone(state);change(copy.debut);
    assert.equal(validDebut(copy,p),false);
  }
});
test('首发训练册界面 · 复练核对科目、计时、材料与回单，补记和取消不可混用',t=>{
  const f=footballBook(t);f.course();
  const go={op:'begin',kind:'juggle',materialId:'71000017'};
  let start=checked(f,go),a=start.data.professions.debut.active;
  assert.equal(validResult(start.data,{...start.body,materialId:'71000024'},start.before),false);
  for(const change of [
    x=>x.index=4,x=>x.readyAt--,x=>x.courseId='football-stop',
    x=>x.choices.push('未知'),x=>x.materialId='31000004',
  ]){
    const state=f.state();change(state.debut.active);
    assert.equal(validDebut(state,f.a.profile()),false);
  }
  checked(f,{op:'cancel',sessionId:a.id});
  a=checked(f,go).data.professions.debut.active;f.tick(8000);
  const {before,body,data}=checked(f,{op:'finish',sessionId:a.id});
  assert.equal(validResult(data,{...body,sessionId:'old'},before),false);
  const repeat=f.act(body);
  assert.equal(repeat.replayed,true);assert.ok(validResult(repeat,body,before));
  assert.equal(validResult(data,body,f.book()),false);
  assert.equal(data.professions.debut.materials[0].samples,1);
  for(const change of [
    x=>x.receipt.serial++,x=>x.receipt.ticket='old',x=>x.receipt.result='cancelled',
    x=>x.professions.debut.last.requestId='stale-request',x=>x.profile.server=3,
    x=>{const m=x.professions.debut.materials[0];m.samples--;m.missing++;},
  ]){
    const copy=structuredClone(data);change(copy);
    assert.equal(validResult(copy,body,before),false);
  }
});
test('首发训练册界面 · 八八七解锁要本人确认，选错仍可沿用原计时，答对只推进一招',t=>{
  const f=footballBook(t);f.course();f.supply();
  const {before,body,data}=checked(f,unlock);
  for(const edit of [{confirmed:false},{owner:'0000000'},{materials:unlock.materials.slice(1)}])
    assert.equal(validResult(data,{...body,...edit},before),false);
  const a=checked(f,{op:'begin',kind:'dribble'}).data.professions.debut.active;
  f.tick(8000);
  const wrong=checked(f,{op:'finish',sessionId:a.id,choice:0});
  assert.equal(wrong.data.receipt.result,'retry');
  const r=checked(f,{op:'finish',sessionId:a.id,choice:1});
  assert.equal(r.data.professions.debut.dribbles,1);
  assert.equal(validResult(r.data,wrong.body,r.before),false);
  const stale=structuredClone(r.data);
  stale.professions.debut.dribbles=2;
  assert.equal(validResult(stale,r.body,r.before),false);
});
test('首发训练册界面 · 断线、点两次、丢回包和旧按钮都不会送出第二张训练单',async t=>{
  const f=footballBook(t);f.course();
  const d=footballDesk(f);
  assert.ok(d.find('核对材料').disabled);
  d.online.ready=false;d.press('复练补丝线');
  assert.equal(d.requests.length,0);assert.match(d.text(),/本站/);
  d.online.ready=true;
  const old=d.find('复练补丝线');
  old.click();old.click();
  assert.ok(d.desk.pending);assert.equal(d.requests.length,1);
  const first=d.requests[0];assert.equal(first.options.adoptProfile,false);
  f.act(first.options.body);first.reject(Error('模拟回包丢失'));await d.settle();
  assert.match(d.text(),/核对原单/);d.press('核对原单');
  const again=d.requests[1];assert.deepEqual(again.options.body,first.options.body);
  again.resolve(f.act(again.options.body));await d.settle();
  assert.equal(d.accepted.length,1);assert.match(d.text(),/已核对原单/);
  old.click();assert.equal(d.requests.length,2);assert.ok(d.find('记下丝线样本').disabled);
  f.tick(7999);d.desk.tick();assert.ok(d.find('记下丝线样本').disabled);
  f.tick(1);d.desk.tick();d.press('记下丝线样本');
  const last=d.requests[2];
  d.leave();last.resolve(f.act(last.options.body));await d.settle();
  assert.equal(d.accepted.length,1);assert.equal(f.book().materials[1].samples,1);
});
test('首发训练册界面 · 核对页的再想想不发单，过期回执可重读，无法跨站作答',async t=>{
  const f=footballBook(t);f.course();f.supply();
  const d=footballDesk(f);
  d.press('核对材料');d.press('再想想');
  assert.equal(d.requests.length,0);
  d.press('核对材料');d.press('确认解锁带球');
  const first=d.requests[0],r=f.act(first.options.body);
  r.receipt.ticket='old';
  first.resolve(r);await d.settle();
  assert.equal(d.accepted.length,0);assert.ok(d.find('核对原单'));
  d.press('刷新训练册');
  const next=d.requests[1];assert.equal(next.url,'/api/professions');
  next.resolve(f.store.getProfessions(f.a.account));await d.settle();
  assert.equal(d.accepted.length,1);assert.equal(d.find('核对原单'),undefined);
  d.online.room.scene='paintingRoom';d.press('学带球第 1 招');
  assert.equal(d.requests.length,2);
});
