import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {beatsFor,judge,WINDOW,GAP,COUNT} from '../public/legacy/canvas/agua-jump/beats.mjs';

const err=code=>({code:'AGUA_'+code});
function setup(t,options={}){
  const x=sceneActivity(t,options),p=x.player('阿瓜节拍','7'),{account,context}=p;
  const get=()=>x.store.getAguaJump(account,context).jump;
  const send=body=>x.store.aguaJumpAction(account,body,context);
  function make(action,extra={}){
    const {ticket,active}=get();
    return {action,ticket,requestId:randomUUID(),...(action==='start'?{}:{roundId:active?.roundId}),...extra};
  }
  function start(){
    const before=get(),post=make('start'),first=send(post),{active}=first.jump;
    assert.equal(first.replayed,false);assert.equal(first.receipt.version,before.version+1);
    assert.deepEqual(active.beats,beatsFor(active.seed));
    assert.equal(active.roundId,post.requestId);
    assert.equal(active.durationMs,active.beats.at(-1)+WINDOW);
    return active;
  }
  return {...x,p,get,send,make,start};
}

test('键盘触屏共用每拍窗口，提前和延迟边缘可跳，触键冷却和空拍一致',()=>{
  for(let seed=0;seed<8;seed++){
    const beats=beatsFor(seed);
    assert.equal(beats[0],3000);assert.equal(beats.length,COUNT);
    assert.ok(beats.every((v,i)=>!i||v-beats[i-1]>=GAP));
    for(const offset of [-WINDOW,0,WINDOW]){
      const r=judge(beats,beats.map(v=>v+offset));
      assert.equal(r.score,1200);assert.equal(r.hits,24);assert.ok(r.cleared);
      assert.deepEqual(r.marks,beats.map((_,i)=>i));
    }
    assert.equal(judge(beats,[0,beats[0]-WINDOW-1,beats[1]+WINDOW+1]).hits,0);
    assert.equal(judge(beats,beats.slice(0,19)).cleared,false);
    assert.equal(judge(beats,beats.slice(0,20)).cleared,true);
    assert.equal(judge(beats,[]).score,0);
    for(const offsets of [[-1],[1.5],[0,GAP-1],[0,0],[beats.at(-1)+WINDOW+1],['3000'],[3000,2000]])
      assert.equal(judge(beats,offsets),null);
  }
});

test('现场无需借绳，真实起跳按单局计分，游戏票、个人背包和老借还不串',t=>{
  const {p,get,start,send,tick,store,make}=setup(t),{account,context}=p;
  const rope=()=>store.getJumpRope(account,context).rope;
  const original=structuredClone(p.profile()),initial=rope();
  assert.equal(get().rounds,0);assert.equal(get().best,0);
  const legacy=store.startReward(account,'frogjump',context);tick(5001);
  store.claimReward(account,legacy.ticket,5000,context);
  assert.equal(get().best,0);
  for(const [i,count] of [19,20,3,0].entries()){
    const a=start();tick(a.durationMs);
    const body=make('finish',{offsets:a.beats.slice(0,count)}),r=send(body);
    assert.deepEqual(r.receipt.result,judge(a.beats,body.offsets));
    assert.equal(r.jump.best,i===0?950:1000);assert.equal(r.jump.rounds,i+1);
    assert.equal(r.jump.active,null);assert.deepEqual(r.receipt,r.jump.last);
    assert.equal(send(body).replayed,true);assert.equal(get().rounds,i+1);
  }
  assert.deepEqual(initial,rope());
  assert.deepEqual(original.inventory,p.profile().inventory);assert.equal(original.coins,p.profile().coins);
  const loan=store.jumpRopeAction(account,{action:'borrow',requestId:randomUUID(),ticket:rope().ticket,loanId:null,confirmed:true},context);
  const a=start();tick(a.durationMs);send(make('finish',{offsets:a.beats}));
  assert.equal(get().best,1200);assert.deepEqual(loan.rope,rope());
  const back=store.jumpRopeAction(account,{action:'return',requestId:randomUUID(),ticket:rope().ticket,loanId:rope().loanId,confirmed:true},context);
  assert.deepEqual(back.profile.inventory,original.inventory);assert.equal(get().best,1200);
});

test('不接受自报分数、跨局旧单、过快、反序或不合法起跳，终局只入册一次',t=>{
  const {get,send,start,tick,make}=setup(t);
  const a=start(),before=get(),body=make('finish',{offsets:a.beats});
  assert.throws(()=>send(make('start')),err('BUSY'));
  tick(a.durationMs-1);assert.throws(()=>send(body),err('EARLY'));tick(1);
  for(const extra of [{hits:24},{score:1200},{offsets:Array(65).fill(0)},{offsets:'124'},{offsets:[1.5]},{requestId:'x'}])
    assert.throws(()=>send({...body,...extra}),err('FIELDS'));
  for(const offsets of [[-1],[0,519],[3000,2000],[a.durationMs+1]])
    assert.throws(()=>send({...body,offsets}),err('TIMING'));
  assert.throws(()=>send({...body,roundId:randomUUID()}),err('ROUND'));
  assert.throws(()=>send({...body,ticket:'e'.repeat(32)}),err('STALE'));
  assert.deepEqual(get(),before);const r=send(body);
  assert.throws(()=>send({...body,offsets:[]}),err('CONFLICT'));
  assert.throws(()=>send({...body,requestId:randomUUID()}),err('STALE'));
  const b=start(),replay=send(body);
  assert.deepEqual(replay.receipt,r.receipt);assert.equal(replay.jump.active.roundId,b.roundId);
  assert.equal(get().rounds,1);
});

test('同站本人和在线房间双重核对，换站仅可主动放弃旧局，超时可重新开局',t=>{
  const {p,actors,get,make,send,tick,start}=setup(t),live=actors.get(p.account);
  for(const changed of [{owner:'7512444'},{teamId:'1'},{account:'7512451'},{scene:'1'},{server:2},{sessionId:'different'}]){
    actors.set(p.account,{...live,...changed});assert.throws(()=>send(make('start')),err('ROOM'));
  }
  p.visit('1');assert.throws(()=>send(make('start')),err('ROOM'));
  p.visit('7');const a=start();tick(a.durationMs);p.visit('7',2);
  assert.throws(()=>send(make('finish',{offsets:a.beats})),err('STATION'));
  const cancel=make('cancel'),r=send(cancel);
  assert.equal(r.jump.active,null);assert.equal(get().rounds,0);
  assert.equal(r.receipt.server,2);assert.equal(send(cancel).replayed,true);
  const b=start(),late=make('finish',{offsets:b.beats});tick(b.expiresAt-b.startedAt);
  assert.equal(get().active,null);assert.throws(()=>send(late),err('ROUND'));
  assert.notEqual(start().roundId,b.roundId);assert.equal(get().rounds,0);
});

test('合成断线重开沿用开局和成绩，写入中断不丢本局，维护时仍可查单',t=>{
  let draining=false;
  const {start,get,send,make,tick,db,filename,actors,p,now}=setup(t,{isDeploymentDraining:()=>draining});
  const a=start(),body=make('finish',{offsets:a.beats});
  tick(a.durationMs);
  db.exec("CREATE TRIGGER agua_break BEFORE INSERT ON agua_jumps BEGIN SELECT RAISE(IGNORE); END");
  assert.throws(()=>send(body),err('WRITE'));assert.deepEqual(get().active,a);
  db.exec('DROP TRIGGER agua_break');
  draining=true;assert.throws(()=>send(body),err('PAUSE'));
  assert.equal(send({action:'check',requestId:a.roundId}).receipt.action,'start');
  draining=false;
  const again=createStore({filename,now,getLiveActor:key=>actors.get(key)});
  try{
    const read=again.getAguaJump(p.account,p.context).jump;
    assert.deepEqual(read.active,a);
    const done=again.aguaJumpAction(p.account,body,p.context);
    assert.equal(done.jump.best,1200);assert.equal(done.receipt.result.hits,24);
    draining=true;
    assert.deepEqual(send({action:'check',requestId:body.requestId}).receipt,done.receipt);
    assert.deepEqual(get().last,done.receipt);
  }finally{again.close();}
});

test('HTTP 湿地丢回包后从别站只查本人原单，错误时不重复结算',async t=>{
  const x=setup(t),{p,tick,player,get}=x,request=await activityApi(t,x);
  const post=(body,who=p)=>request(who,'agua-jump/action',body);
  const q=player('阿花节拍','7');
  assert.equal((await request(null,'agua-jump')).status,401);
  assert.equal((await request(p,'agua-jump?owner='+q.account)).status,400);
  const read=await request(p,'agua-jump');assert.equal(read.status,200);
  const begin=await post({action:'start',requestId:randomUUID(),ticket:read.jump.ticket});
  assert.equal(begin.status,200);
  const {roundId,beats,durationMs}=begin.jump.active;
  const actual={action:'finish',requestId:randomUUID(),ticket:begin.jump.ticket,roundId,offsets:beats};
  tick(durationMs);
  assert.equal((await request(p,'agua-jump/action',actual,'https://invalid.test')).status,403);
  const r=await post(actual);assert.equal(r.receipt.result.score,1200);
  p.visit('1',2);
  const check={action:'check',requestId:actual.requestId};
  assert.equal((await post(check,q)).status,404);
  const replay=await post(check);assert.equal(replay.status,200);assert.equal(replay.replayed,true);
  assert.deepEqual(replay.receipt,r.receipt);
  assert.equal(replay.receipt.server,1);assert.equal(replay.jump.server,2);
  assert.equal((await post(actual)).replayed,true);assert.equal(get().rounds,1);
});
