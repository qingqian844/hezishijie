import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {fixture} from './helpers/garage-workshop-http-fixture.mjs';
import {footballBook,needs,unlock} from './helpers/football-book.mjs';

const begin=(materialId='71000017')=>({op:'begin',kind:'juggle',materialId});
const ready=active=>({op:'finish',sessionId:active.id});
test('首发材料关 · 从真实颠球六节到车站修理、复练补齐、核对与带球，原职业进度和财物不动',t=>{
  const {a,store,db,book,state,run,course,tick,dribble}=footballBook(t);
  assert.equal(book().stage,'juggle');
  course(5);
  assert.equal(book().juggles,5);
  assert.throws(()=>run(begin()),{code:'DEBUT_LOCKED'});
  assert.throws(()=>run(unlock),{code:'DEBUT_LOCKED'});
  course(1);
  assert.equal(book().stage,'collect');
  assert.deepEqual(book().materials.map(m=>[m.id,m.need,m.bag,m.samples,m.missing]),
    needs.map(([id,n])=>[id,n,1,0,n-1]));
  assert.throws(()=>run({op:'begin',kind:'dribble'}),{code:'DEBUT_STEP'});
  store.savePosition(a.account,{scene:'1',server:1,x:630,y:295,visitOwner:''});
  const fix={targetId:'station-trash-repair',action:'repair',requestId:randomUUID(),version:'local-station-interaction-v1'};
  store.stationInteractionAction(a.account,fix);
  assert.ok(store.stationInteractionAction(a.account,fix).replayed);
  assert.equal(book().materials[0].bag,2);
  const meter=()=>db.prepare('SELECT * FROM profession_vitality WHERE account=?').get(a.account);
  const before=a.profile(),original=state(),vitality=meter();
  for(const m of book().materials){
    for(let i=0;i<m.missing;i++){
      const r=run(begin(m.id)),s=r.professions.debut.active;
      assert.equal(s.courseId,'football-juggle');assert.equal(s.materialId,m.id);
      assert.equal(s.readyAt-s.startedAt,8000);assert.equal(s.question,'');assert.deepEqual(s.choices,[]);
      tick(8000);
      const done=run(ready(s));
      assert.equal(done.receipt.result,'sample');
      assert.equal(done.professions.debut.materials.find(row=>row.id===m.id).samples,i+1);
    }
    assert.throws(()=>run(begin(m.id)),{code:'DEBUT_FULL'});
  }
  assert.deepEqual(book().materials.map(m=>m.samples),[6,7,6]);
  dribble();
  const after=state();
  assert.equal(after.debut.unlocked,true);
  assert.throws(()=>run(begin()),{code:'DEBUT_STEP'});
  assert.throws(()=>run(unlock),{code:'DEBUT_STEP'});
  assert.throws(()=>run({op:'begin',kind:'dribble'}),{code:'DEBUT_STEP'});
  assert.deepEqual(after.careers,original.careers);assert.deepEqual(after.hats,original.hats);
  assert.deepEqual(meter(),vitality);assert.deepEqual(a.profile(),before);
  assert.equal(after.vitality.value,original.vitality.value+1,'经过三分钟自然恢复一点');
});

test('首发材料关 · 各差一份不能过，家装棉布、同名和错箱不混用，足数不补发，解锁后不倒扣',t=>{
  const {a,book,run,edit,supply,course,tick}=footballBook(t);
  course();
  for(const [i,[id]] of needs.entries()){
    const counts=[8,8,7];counts[i]--;supply(counts);
    edit(p=>{
      p.inventory.items.push(['棉布','31000004',3],['丝线','71000025',3],[id,'道具号不在这里',3]);
      p.inventory.caps.push([id,'同号帽',0,'Infinity']);
    });
    assert.equal(book().materials[i].missing,1);
    assert.throws(()=>run(unlock),{code:'DEBUT_MATERIALS'});
  }
  const r=run(begin('71000024'));supply();tick(8000);
  const done=run(ready(r.professions.debut.active));
  assert.equal(done.receipt.result,'enough');assert.equal(book().materials[2].samples,0);
  assert.throws(()=>run({...unlock,materials:[needs[0],needs[1],['31000004',7]]}),{code:'DEBUT_FIELDS'});
  assert.throws(()=>run({...unlock,confirmed:false}),{code:'DEBUT_FIELDS'});
  assert.throws(()=>run({...unlock,materials:[needs[1],needs[0],needs[2]]}),{code:'DEBUT_FIELDS'});
  const p=a.profile();run(unlock);assert.deepEqual(a.profile(),p);
  supply([0,0,0]);
  assert.equal(book().stage,'dribble');assert.ok(book().unlocked);
  assert.equal(run({op:'begin',kind:'dribble'}).receipt.result,'began');
});

test('带球实习 · 未看完、抢答、错招、重试、取消与原职业课互不冒充',t=>{
  const {book,act,run,body,course,supply,tick}=footballBook(t);
  course();supply();run(unlock);
  const a=run({op:'begin',kind:'dribble'}).professions.debut.active;
  const answer=ready(a);
  assert.deepEqual(a.choices,['用力踢到远处','轻拨一下，马上跟上','站在原地等待']);
  assert.throws(()=>run({...answer,choice:1}),{code:'DEBUT_EARLY'});
  assert.throws(()=>run({...answer,choice:3}),{code:'DEBUT_FIELDS'});
  assert.throws(()=>run({op:'begin',kind:'dribble'}),{code:'DEBUT_BUSY'});
  tick(8000);
  assert.throws(()=>run(answer),{code:'DEBUT_FIELDS'});
  assert.throws(()=>run({...answer,sessionId:randomUUID(),choice:0}),{code:'DEBUT_SESSION'});
  const wrong=body({...answer,choice:2});
  const retry=act(wrong);
  assert.equal(retry.receipt.result,'retry');assert.match(retry.message,/步幅/);
  assert.equal(book().dribbles,0);assert.deepEqual(book().active,a);
  assert.ok(act(wrong).replayed);
  assert.throws(()=>act({...wrong,choice:1}),{code:'DEBUT_CONFLICT'});
  const regular=act({action:'start',courseId:'football-stop'});
  assert.throws(()=>run({...answer,choice:1}),{code:'DEBUT_BUSY'});
  run({op:'cancel',sessionId:a.id});assert.equal(book().active,null);
  assert.throws(()=>run({op:'begin',kind:'dribble'}),{code:'DEBUT_BUSY'});
  act({action:'stop',sessionId:regular.session.id});
  assert.throws(()=>run({...answer,choice:1}),{code:'DEBUT_SESSION'});
  const next=run({op:'begin',kind:'dribble'}).professions.debut.active;
  assert.notEqual(a.id,next.id);assert.equal(next.index,0);assert.equal(next.startedAt,a.readyAt);
});

test('训练册 · HTTP 只收本人原票，并发与丢单后核查只记一份，换站拒绝旧票且保留旧站结论',async t=>{
  const x=footballBook(t),{a,book,body,player,course,tick}=x;
  const b=player('场边同学','1'),api=await activityApi(t,x);
  const post=(input,user=a)=>api(user,'professions/action',input);
  const get=async()=>(await api(a,'professions')).professions.debut;
  course();const input=body(begin('71000024'));
  assert.equal((await post(input,b)).code,'DEBUT_OWNER');
  assert.equal((await post({...input,owner:b.account},b)).code,'DEBUT_STALE');
  for(const patch of [{coins:1},{quantity:5},{bag:8},{kind:'stop'},{materialId:'31000004'},
    {requestId:'short'},{materials:needs},{sessionId:randomUUID()},{active:true},{ticket:'missing'}])
    assert.equal((await post({...input,...patch})).code,'DEBUT_FIELDS');
  const start=await post(input);assert.equal(start.status,200);assert.equal(start.replayed,false);
  const s=(await get()).active;
  assert.equal(s.id,start.receipt.sessionId);
  const early=body(ready(s));assert.equal((await post(early)).code,'DEBUT_EARLY');
  tick(8000);
  const pair=await Promise.all([post(early),post(early)]);
  assert.deepEqual(pair.map(r=>r.status),[200,200]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
  const receipt=pair[0].receipt;assert.deepEqual(receipt,(await get()).last);
  assert.equal(receipt.server,1);assert.equal(receipt.result,'sample');
  assert.equal(book().materials[2].samples,1);
  const old=body(begin());a.visit('mall',2);
  assert.equal((await post(old)).code,'DEBUT_STALE');
  const checked=await post(early);
  assert.ok(checked.replayed);assert.deepEqual(checked.receipt,receipt);
  assert.equal(checked.profile.server,2);assert.equal(checked.professions.debut.scene,'mall');
  assert.equal(checked.professions.debut.materials[2].samples,1);
  assert.equal((await post(body(begin()))).status,200);
  const replay=await post(early);assert.deepEqual(replay.receipt,receipt);
  assert.equal(replay.professions.debut.serial,3);assert.equal(replay.professions.debut.last.op,'begin');
});

test('训练册 · 访客、不同会话与现场脱节都不能开课，不提前入账，换站重开计时、课程与样本都在',t=>{
  const {a,actors,book,act,body,course,tick,edit,filename,now,db}=footballBook(t);
  course();
  const input=body(begin());
  assert.throws(()=>act(input,{}),{code:'DEBUT_SCENE'});
  assert.throws(()=>act(input,{sessionId:randomUUID()}),{code:'DEBUT_SCENE'});
  const actor=actors.get(a.account);
  for(const patch of [{scene:'mall'},{server:2},{owner:'7777777'},{teamId:1}]){
    actors.set(a.account,{...actor,...patch});assert.throws(()=>act(input),{code:'DEBUT_SCENE'});
  }
  actors.set(a.account,actor);
  edit(p=>{p.visitOwner='7777777';});assert.equal(book().public,false);
  assert.throws(()=>act(input),{code:'DEBUT_SCENE'});
  edit(p=>{p.visitOwner='';});
  assert.equal(db.prepare('SELECT COUNT(*) n FROM football_debut').get().n,0);
  const s=act(input).professions.debut.active;tick(4000);a.visit('mall',2);
  const again=createStore({filename,now,getLiveActor:(account,c)=>actors.get(account)?.sessionId===c?.sessionId?actors.get(account):null});
  try{
    const v=again.getProfessions(a.account).professions.debut;
    assert.equal(v.server,2);assert.deepEqual(v.active,s);assert.equal(v.materials[0].samples,0);
    tick(4000);
    const done=again.professionAction(a.account,body(ready(s),v),a.context);
    assert.equal(done.receipt.server,2);assert.equal(done.receipt.result,'sample');
  }finally{again.close();}
  assert.equal(book().materials[0].samples,1);assert.equal(book().active,null);
});

test('首发材料关 · 核对后材料有变化须再看，数据库故障不吞样本、不越关，同一单修复后可继续',t=>{
  const {db,course,edit,act,body,book,supply,run,tick}=footballBook(t);
  course();supply();
  const quote=body(unlock);edit(p=>p.inventory.items.pop());
  assert.throws(()=>act(quote),{code:'DEBUT_STALE'});
  const a=run(begin('71000024')).professions.debut.active;
  tick(8000);
  for(const op of [ready(a),unlock]){
    const before=book(),order=body(op);
    db.exec("CREATE TRIGGER reject_book AFTER INSERT ON football_debut BEGIN SELECT RAISE(ABORT,'book-failure'); END");
    assert.throws(()=>act(order),/book-failure/);
    db.exec('DROP TRIGGER reject_book');
    assert.deepEqual(book(),before);assert.equal(act(order).replayed,false);assert.equal(act(order).replayed,true);
  }
  assert.equal(book().stage,'dribble');assert.equal(book().materials[2].samples,1);
});

test('首发实地 · 回环服在场账号才能复练，断开场景前的原单在换站后只作核对',async t=>{
  const {a,ok,api,advance,connect}=await fixture(t,{users:1});
  const path='/api/professions/action';
  const post=body=>ok(a,path,{method:'POST',body});
  const get=async()=>(await ok(a,'/api/professions')).professions.debut;
  const order=(v,op)=>({action:'debut',owner:a.account,ticket:v.ticket,requestId:randomUUID(),...op});
  for(let i=0;i<6;i++){
    const {session}=await post({action:'start',courseId:'football-juggle'});
    advance(8000);await post({action:'finish',sessionId:session.id});
  }
  const offline=order(await get(),begin());
  assert.equal((await api(a,path,{method:'POST',body:offline})).data.code,'DEBUT_SCENE');
  const player=await connect(a);
  await player.join('',1,'mall');
  const command=order(await get(),begin()),response=await post(command);
  assert.equal(response.receipt.scene,'mall');
  const s=response.professions.debut.active;
  await player.join('',2,'1');advance(8000);
  const replay=await post(command);
  assert.ok(replay.replayed);assert.equal(replay.receipt.server,1);assert.equal(replay.profile.server,2);
  const current=await get(),done=await post(order(current,ready(s)));
  assert.equal(done.receipt.server,2);assert.equal(done.receipt.result,'sample');
  assert.equal(done.professions.debut.materials[0].samples,1);
});
