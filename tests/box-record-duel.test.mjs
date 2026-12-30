import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../server/store.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {recordYard} from './helpers/box-record-yard.mjs';
import {blocks} from './helpers/duel-blocks.mjs';

function arrived(t){
  const world=recordYard(t);
  world.firstThree();
  assert.equal(world.read().step,4);assert.ok(world.read().openThrough>=4);
  return blocks(t,world);
}

test('早期胜局、单人消行、重查旧单、操作不足或离场均不占第四关的前三胜',t=>{
  const world=recordYard(t),early=blocks(t,world),old=early.win(early.b,early.a);
  early.win();assert.equal(early.a.get().wins,1);
  world.firstThree();
  const {a,b,match,read,store,tick}=blocks(t,world);
  assert.equal(read().progress.duel,0);
  assert.equal(a.send(old.body).replayed,true);
  const solo=store.startReward(a.account,'tetris',a.context);
  tick(6000);store.claimReward(a.account,solo.ticket,12,a.context);
  assert.equal(read().progress.duel,0);
  match();a.play('drop');a.play('drop');
  for(let i=0;i<24&&b.state();i++)b.play('drop');
  assert.equal(a.get().last.reason,'short');
  match();b.visit('7');assert.equal(a.get().last.reason,'away');
  b.visit('gamehall');match();a.leave();
  match();tick(20000);a.sync();
  assert.equal(read().progress.duel,0);
});

test('只有真实获胜方推进，双方互换房主跨站重赛，第三胜后继续正常对战封顶三场',t=>{
  const {a,b,win,top,read,store,tick,db,now,filename}=arrived(t);
  win(b,a);assert.equal(read().progress.duel,0);
  assert.equal(store.getBoxRecord(b.account,b.context).record.progress.duel,0);
  win();assert.equal(read().progress.duel,1);
  a.visit('gamehall',2);b.visit('gamehall',2);
  const start=a.join(b.create().roomId);
  assert.ok(!JSON.stringify(start).includes('recordPlayers'));
  tick(3000);top();assert.equal(read().progress.duel,2);
  const {body,res}=win();
  assert.equal(res.duel.last.winner,a.account);
  assert.equal(read().progress.duel,3);assert.equal(read().step,5);
  assert.equal(b.send(body).replayed,true);
  win();assert.equal(read().progress.duel,3);assert.equal(read().progress.pollen,0);
  assert.equal(db.prepare("SELECT count(*) n FROM duel_block_members WHERE account=? AND outcome='win'").get(a.account).n,4);
  assert.equal(a.get().wins,4);assert.equal(b.get().wins,1);
  const copy=createStore({filename,now});
  try{assert.deepEqual(copy.getBoxRecord(a.account,a.context).record,read());}
  finally{copy.close();}
});

test('旧版本已开桌未报名不补记，任务写入中断同时撤回胜场与最后按键',t=>{
  const {a,b,match,top,db,read}=arrived(t);
  const opened=match();
  db.prepare("UPDATE duel_block_rooms SET state=json_remove(state,'$.recordPlayers') WHERE id=?").run(opened.roomId);
  top();assert.equal(a.get().wins,1);assert.equal(read().progress.duel,0);
  match();db.exec('CREATE TRIGGER stop_record_win BEFORE UPDATE ON box_records BEGIN SELECT RAISE(IGNORE); END');
  assert.throws(()=>top(),{code:'RECORD_WRITE'});
  assert.equal(read().progress.duel,0);assert.equal(a.get().wins,1);assert.equal(a.state().status,'playing');
  db.exec('DROP TRIGGER stop_record_win');
  const final=b.step('drop'),res=b.send(final);
  assert.equal(res.duel.last.reason,'top');assert.equal(read().progress.duel,1);
  assert.equal(b.send(final).replayed,true);assert.equal(read().progress.duel,1);
});

test('HTTP 真实对战回包丢失，跨站仅查原胜局，双方各自任务互不泄露',async t=>{
  const x=arrived(t),{a,b,match,tick}=x,api=await activityApi(t,x);
  match();
  for(let i=0;i<3;i++){tick(150);await api(a,'duel-blocks/action',a.step('drop'));}
  let end;
  for(let i=0;i<24;i++){
    tick(150);end=await api(b,'duel-blocks/action',b.step('drop'));
    if(!end.duel.room)break;
  }
  assert.equal(end.status,200);assert.equal(end.duel.last.winner,a.account);
  assert.ok(!JSON.stringify(end).includes('recordPlayers'));
  a.visit('2',3);b.visit('2',2);
  const check=await api(b,'duel-blocks/action',{action:'check',requestId:end.receipt.requestId});
  assert.equal(check.receipt.server,1);assert.equal(check.replayed,true);
  assert.equal((await api(a,'box-record')).record.progress.duel,1);
  assert.equal((await api(b,'box-record')).record.progress.duel,0);
  assert.equal((await api(a,'box-record/action',{action:'win',requestId:end.receipt.requestId})).status,400);
});
