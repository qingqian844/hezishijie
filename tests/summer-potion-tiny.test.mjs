import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {activityApi} from './helpers/scene-activity.mjs';
import {potionGame} from './helpers/summer-potion.mjs';

test('迷你小绿仙 · 必须完成前章并有本人终章回执，转场须重新到城东取票',t=>{
  const {p,db,id,store,page,act,step,order,shadow,count}=potionGame(t);
  p.visit('4');
  const cached=order('tiny','mino');
  assert.equal(page('tiny').previous,'shadow');assert.equal(page('tiny').locked,true);
  assert.throws(()=>act(cached),{code:'SUMMER_CHAPTER'});
  const end=shadow(),{shadow:first,tiny:second}=end.summer.books;
  assert.equal(first.next,'tiny');assert.equal(second.locked,false);assert.equal(second.place,'4');
  assert.deepEqual(first.last,end.receipt);assert.equal(p.profile().scene,'matou');
  assert.throws(()=>step('tiny','mino'),{code:'SUMMER_PLACE'});
  p.visit('4');
  assert.throws(()=>act(cached),{code:'SUMMER_ORDER'});
  const body=order('tiny','mino'),last=end.receipt;
  // Simulate an incomplete old import in an isolated file.
  db.prepare('DELETE FROM summer_receipts WHERE account=? AND request_id=?').run(id,last.requestId);
  assert.ok(page('tiny').locked);
  assert.throws(()=>act(body),{code:'SUMMER_CHAPTER'});
  db.prepare('INSERT INTO summer_receipts VALUES(?,?,?)').run(id,last.requestId,JSON.stringify(last));
  assert.equal(act(body).receipt.step,1);assert.equal(count(),10);
  assert.throws(()=>store.updateProfile(id,{summerStories:{tiny:{step:5}}}));
  assert.equal(page('tiny').step,1);
});

test('迷你小绿仙 · 实际宠物、未孵蛋、真实战斗、手册外的库存和钱均不随剧情改变',t=>{
  const {p,id,actors,db,store,shadow,step,page,order,act,reopened,count}=potionGame(t);
  p.visit('spiritRoom');actors.get(id).owner=id;
  store.savePosition(id,{scene:'spiritRoom',server:1,visitOwner:id});
  store.chooseStarterSpirit(id,'seedBaby');
  const pet=body=>store.spiritAction(id,body,p.context);
  const {eggId}=pet({action:'claimSummerEgg',confirmed:true,server:1,requestId:randomUUID(),
    expectedRevision:p.profile().revision}).claimed;
  const {instanceId}=store.getSpirits(id).spirits.owned.find(r=>r.id==='seedBaby');
  const {fightId}=pet({action:'startFight',mode:'trial',instanceId}).spirits.fight;
  const active=store.getSpirits(id).spirits;
  assert.equal(active.fight.status,'active');assert.equal(active.eggs[0].eggId,eggId);
  shadow();p.visit('4');
  const old=p.profile();
  const snapshot=()=>['spirit_state','spirit_trial_starts','spirit_trial_results','world_battle_rooms','world_battle_awards']
    .map(key=>db.prepare('SELECT * FROM '+key+' ORDER BY rowid').all());
  const baseline=snapshot();
  const mino=order('tiny','mino');
  for(const patch of [{eggId},{instanceId},{amount:1},{reward:{}},{fightId},{answer:'green'}])
    assert.throws(()=>act({...mino,...patch}),{code:'SUMMER_FIELDS'});
  act(mino);
  assert.throws(()=>step('tiny','inspect','big'),{code:'SUMMER_ANSWER'});
  step('tiny','inspect','tiny');step('tiny','carry','green');
  assert.equal(page('tiny').place,'oasis');
  assert.throws(()=>step('tiny','trial','guard'),{code:'SUMMER_PLACE'});
  p.visit('oasis');
  assert.throws(()=>step('tiny','trial','strike'),{code:'SUMMER_ANSWER'});
  const guard=step('tiny','trial','guard');
  assert.equal(guard.receipt.step,3);assert.equal(guard.receipt.marks,1);
  assert.throws(()=>step('tiny','trial','guard'),{code:'SUMMER_ANSWER'});
  const wrong=order('tiny','trial','strike');
  p.visit('oasis',2);
  assert.throws(()=>act(wrong),{code:'SUMMER_ORDER'});
  const pending=reopened().summer.books.tiny;
  assert.equal(pending.marks,1);assert.deepEqual(pending.last,guard.receipt);
  const second=step('tiny','trial','strike');
  assert.equal(second.receipt.step,4);assert.equal(second.receipt.marks,0);
  assert.equal(page('tiny').done,false);
  assert.throws(()=>step('tiny','trial','strike'),{code:'SUMMER_ORDER'});
  step('tiny','aid','potion');
  assert.equal(page('tiny').done,true);assert.equal(page('tiny').step,5);
  assert.deepEqual(reopened().summer.books.tiny,page('tiny'));
  const after=p.profile();
  assert.deepEqual(snapshot(),baseline);
  for(const key of ['coins','spirit','inventory','outfit'])assert.deepEqual(after[key],old[key]);
  const real=store.getSpirits(id).spirits;
  assert.deepEqual(real.fight,active.fight);assert.deepEqual(real.eggs,active.eggs);
  assert.equal(count(),15);
});

test('迷你小绿仙 HTTP · 没有真实精灵也能试招，丢回包重发、写入失败和错站不多走一步',async t=>{
  const x=potionGame(t),{p,shadow,step,order,act,count,db,page,pause}=x;
  const request=await activityApi(t,x),send=body=>request(p,'summer/action',body);
  shadow();p.visit('4');
  step('tiny','mino');step('tiny','inspect','tiny');step('tiny','carry','green');
  p.visit('oasis');
  const guard=order('tiny','trial','guard');
  assert.equal((await send({...guard,facet:0})).status,400);
  const both=await Promise.all([send(guard),send(guard)]);
  assert.equal(both.filter(r=>r.replayed).length,1);
  assert.equal(both[0].receipt.marks,1);assert.deepEqual(both[0].receipt,both[1].receipt);
  assert.equal((await send({...guard,answer:'strike'})).code,'SUMMER_CONFLICT');
  const attack=order('tiny','trial','strike'),prior=page('tiny');
  pause(true);assert.equal((await send(attack)).code,'SUMMER_PAUSE');pause(false);
  db.exec("CREATE TRIGGER abort_strike BEFORE INSERT ON summer_receipts BEGIN SELECT RAISE(ABORT,'stop-strike'); END");
  assert.throws(()=>act(attack),/stop-strike/);db.exec('DROP TRIGGER abort_strike');
  assert.deepEqual(page('tiny'),prior);
  assert.equal((await send(attack)).receipt.step,4);
  p.visit('oasis',3);
  assert.equal((await send(attack)).code,'SUMMER_CONFLICT');
  const done=await send(order('tiny','aid','potion'));
  assert.ok(done.summer.books.tiny.done);assert.equal(done.profile.spirit,null);
  assert.equal(done.receipt.reward,undefined);assert.equal(count(),15);
});
