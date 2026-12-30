import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {soldiers} from './helpers/dream-war.mjs';
import {liveStation} from './helpers/live-station.mjs';

const error=key=>({code:'DREAM_WAR_'+key});
const untouched=r=>r.flags.every(f=>f.side===null&&f.version===0);
test('盗梦危机 · 密道明确选队，同站等人，换色、屏蔽、错队、访客、站台、第三人与双报名',t=>{
  const {a,b,enlist,store,actors}=soldiers(t),c=enlist('第三个人');
  const red=()=>a.act('create',{side:'red'});
  a.visit('1');assert.throws(red,error('LOBBY'));a.visit('midao');
  const base=actors.get(a.account);
  for(const patch of [{owner:c.account},{server:2},{scene:'1'},{teamId:1},{sessionId:'old'},{account:b.account}]){
    actors.set(a.account,{...base,...patch});assert.throws(red,error('ROOM'));
  }
  actors.set(a.account,base);
  const {roomId}=red().war.room;
  assert.throws(red,error('BUSY'));
  const join=(p,side='blue')=>p.act('join',{side,roomId});
  assert.throws(()=>join(a),error('BUSY'));
  assert.equal(c.read().waiting[0].side,'red');
  a.act('side',{side:'blue'});
  assert.throws(()=>join(b),error('SIDE'));
  b.visit('midao',2);assert.equal(b.read().waiting.length,0);
  assert.throws(()=>join(b,'red'),error('GONE'));
  b.visit('midao');
  store.blockFriend(a.account,b.account);
  assert.equal(b.read().waiting.length,0);
  assert.throws(()=>join(b,'red'),error('GONE'));
  store.unblockFriend(a.account,b.account);
  const r=join(b,'red').war.room;
  assert.equal(r.status,'travel');assert.equal(r.side,'red');assert.equal(a.room().side,'blue');
  assert.ok(untouched(r));assert.equal(r.scene,'6');
  assert.throws(()=>a.act('side',{side:'red'}),error('SIDE'));
  assert.throws(()=>join(c,'red'),error('GONE'));
  assert.throws(()=>c.act('ready',{roomId}),error('MATCH'));
  assert.equal(c.read().room,null);assert.equal(c.read().last,null);
  assert.doesNotMatch(JSON.stringify(r),/session|ticket|inventory|cookie|password|warVisit/);
});

test('盗梦危机 · 不齐不揭晓，三回合暗选、同分重赛、实际高分插旗并保留归属',t=>{
  const {a,b,match,prepare,step}=soldiers(t);
  match();prepare();
  const first=a.move('strike');
  assert.equal(first.war.room.battle.mine,'strike');
  const observer=b.read();
  assert.equal(observer.room.battle.mine,null);assert.equal(observer.room.players[0].sent,true);
  assert.doesNotMatch(JSON.stringify(observer),/strike|session|warVisit/);
  assert.throws(()=>a.move('guard'),error('ROUND'));
  assert.throws(()=>b.check(first.receipt.requestId),error('MISSING'));
  b.move('charge');
  assert.deepEqual(a.room().battle.score,{red:1,blue:0});
  step('guard','charge');
  const same=step('strike','strike').war.room;
  assert.equal(same.history[0].winner,null);assert.equal(same.history[0].rounds.length,3);
  assert.ok(untouched(same));assert.equal(same.status,'travel');
  prepare();step('guard','strike');step('guard','guard');
  const done=step('strike','strike');
  assert.deepEqual(done.war.room.score,{red:1,blue:0});
  assert.equal(done.war.room.history.at(-1).winner,'red');
  assert.deepEqual(done.war.room.flags[0],{scene:'6',side:'red',version:1});
  assert.equal(done.war.room.status,done.war.edition===765?'complete':'travel');
  assert.equal(done.war.room.qualified,false);assert.deepEqual(b.room().flags,a.room().flags);
  assert.equal(a.check(first.receipt.requestId).war.room.history.length,2);
  assert.equal(a.room().battle,null);
});

test('盗梦危机 · 未确认、错图、异站、掉线重入、主动取消与超时都不落旗',t=>{
  const {a,b,match,actors,tick,arrive,prepare}=soldiers(t);
  match();
  assert.throws(()=>a.act('ready'),error('PLACE'));
  a.visit('6',2);assert.throws(()=>a.act('ready'),error('STATION'));
  arrive();a.act('ready');
  assert.throws(()=>a.act('ready'),error('READY'));
  assert.throws(()=>a.act('move',{move:'guard',round:1}),error('ROUND'));
  b.act('cancel');assert.equal(a.room().reason,'cancel');
  a.act('ready');tick(120000);
  assert.equal(b.room().reason,'timeout');
  prepare();a.move('strike');const stale=b.make('move',{round:1,move:'charge'});
  actors.get(a.account).warVisit='new-visit';
  assert.throws(()=>b.send(stale),error('STALE'));
  assert.equal(b.room().reason,'offline');
  prepare();a.move('strike');actors.delete(a.account);
  assert.equal(b.room().status,'travel');
  prepare();tick(120000);
  assert.equal(a.room().reason,'timeout');
  prepare();a.move('charge');b.act('cancel');
  const r=a.room();assert.ok(untouched(r));assert.deepEqual(r.history,[]);
  a.visit('1',2);a.act('leave');assert.equal(b.room(),null);
  assert.equal(b.read().last.reason,'leave');
  b.visit('midao');b.act('create',{side:'red'});tick(600000);
  assert.equal(b.room(),null);assert.equal(b.read().last.reason,'timeout');
});

test('盗梦危机 · 同单原操作重放，换站核对、冒填旗色比分、旧票与异账号被区分',t=>{
  const {a,b,match,prepare,step}=soldiers(t);
  match();prepare();step('guard','strike');
  const old=b.make('move',{move:'charge',round:2});
  for(const patch of [{score:2},{side:'blue'},{confirmed:1},{round:4},{move:'win'},{action:'win'},{requestId:'x'}])
    assert.throws(()=>b.send({...old,...patch}),error('FIELDS'));
  assert.throws(()=>a.send(old),error('STALE'));
  a.move('strike');const won=b.send(old);
  assert.equal(won.replayed,false);
  const again=b.send(old);assert.equal(again.replayed,true);
  assert.deepEqual(again.receipt,won.receipt);
  assert.throws(()=>b.send({...old,move:'strike'}),error('CONFLICT'));
  assert.throws(()=>b.send({...old,requestId:randomUUID()}),error('STALE'));
  b.visit('4',2);
  const checked=b.check(old.requestId);
  assert.equal(checked.war.server,2);assert.equal(checked.receipt.server,1);
  assert.deepEqual(checked.war.room.score,{red:1,blue:0});
  assert.equal(checked.war.room.flags[0].version,1);
  a.act('leave');assert.equal(b.room(),null);assert.equal(b.read().last.flags[0].side,'red');
  match('blue','red');
  assert.equal(b.check(old.requestId).receipt.roomId,old.roomId);
  assert.notEqual(b.room().roomId,old.roomId);assert.ok(untouched(b.room()));
});

test('盗梦危机 · 落旗回单异常整场回滚，重开不碰旧背包和场景战绩',t=>{
  const x=soldiers(t),{a,b,match,prepare,step,db,filename,now,actors}=x;
  match('blue','red');prepare();
  const before=[a.profile(),b.profile()];
  step('guard','strike');
  a.move('guard');const last=b.make('move',{round:2,move:'strike'});
  db.exec("CREATE TRIGGER no_order BEFORE INSERT ON dream_war_orders BEGIN SELECT RAISE(IGNORE);END");
  assert.throws(()=>b.send(last),error('WRITE'));
  assert.throws(()=>b.check(last.requestId),error('MISSING'));
  assert.ok(untouched(a.room()));assert.equal(b.room().battle.round,2);
  db.exec('DROP TRIGGER no_order');
  const result=b.send(last);
  assert.equal(result.war.room.flags[0].side,'blue');
  assert.deepEqual([a.profile(),b.profile()],before);
  const reopened=createStore({filename,now,getLiveActor:a=>actors.get(a)});
  try{
    assert.deepEqual(reopened.getDreamWar(a.account,a.context).war.room.flags,a.room().flags);
    assert.deepEqual(reopened.dreamWarAction(b.account,last,b.context).receipt,result.receipt);
  }finally{reopened.close();}
});

test('盗梦危机 · 回环 HTTP 与同场实时连接，中途重新入场失效，双方重新确认才能落旗',async t=>{
  const {actor,store}=await liveStation(t),a=await actor('旧城守卫','midao'),b=await actor('新城守卫','midao');
  const read=async p=>(await p.request('dream-war')).war;
  const command=async(p,action,extras={})=>{
    const w=await read(p);
    return {action,ticket:w.ticket,requestId:randomUUID(),roomId:w.room?.roomId??null,confirmed:true,...extras};
  };
  const post=(p,body,status)=>p.request('dream-war/action',body,status);
  const send=async(p,...args)=>post(p,await command(p,...args));
  async function visit(p,scene){
    const from=p.log.length;
    store.savePosition(p.account,{scene,server:1,visitOwner:''});
    p.send({type:'join',server:1,scene});
    await p.wait('presence',e=>e.self.scene===scene,from);
  }
  const room=(await send(a,'create',{side:'red'})).war.room;
  await send(b,'join',{roomId:room.roomId,side:'blue'});
  await visit(a,'6');await visit(b,'6');
  async function ready(){await send(a,'ready');await send(b,'ready');}
  await ready();await send(a,'move',{round:1,move:'guard'});
  const stale=await command(b,'move',{round:1,move:'strike'});
  await visit(a,'5');await visit(a,'6');
  await post(b,stale,409);
  const reset=await read(b);
  assert.equal(reset.room.reason,'offline');assert.ok(untouched(reset.room));
  await ready();
  for(const round of [1,2]){
    const pair=await Promise.all([command(a,'move',{round,move:'charge'}),command(b,'move',{round,move:'guard'})]);
    await Promise.all([post(a,pair[0]),post(b,pair[1])]);
  }
  const done=await read(b);
  assert.equal(done.room.score.red,1);assert.equal(done.room.history.length,1);
});
