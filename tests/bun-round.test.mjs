import test from 'node:test';
import assert from 'node:assert/strict';
import {kitchen,advance,replay,hits,TRAY_Y,STUMBLE,FRAMES,pointerMove,FPS}
  from '../public/legacy/canvas/dumplings/bun-round.mjs';
import {activityApi,sceneActivity} from './helpers/scene-activity.mjs';

const until=(r,f,move=pointerMove(880))=>{
  while(!r.ended&&r.frame<f)assert.ok(advance(r,move));
  assert.equal(r.frame,f);
};
const full=()=>Array(FRAMES).fill(pointerMove(880));

test('接包子 · 24 帧计时，首抛和三次加速不会跟屏幕刷新率一起改变',()=>{
  const r=kitchen(0);
  assert.deepEqual([r.x,r.lives,r.buns,r.stage],[462.5,5,0,1]);
  until(r,9,0);assert.equal(r.flying.length,0);
  until(r,10,0);
  const first=r.flying[0];
  assert.equal(first.kind,0);
  assert.ok(Math.abs(first.x-396.4570705369115)<1e-8);
  assert.ok(Math.abs(first.y-42.19533759960905)<1e-8);
  const {x,y,vx,vy}=first;
  advance(r,0);
  assert.equal(first.x,x+vx);assert.equal(first.y,y+vy);
  assert.equal(first.vx,vx*.99);assert.equal(first.vy,vy*.99+.3);
  for(const i of [1,2,3]){
    until(r,i*20*FPS-1);assert.equal(r.stage,i);
    until(r,i*20*FPS);
    assert.equal(r.stage,i+1);
    assert.equal(r.tick,50*i);
    assert.equal(r.flying.at(-1).g,[0,.5,.7,.9][i]);
    assert.notEqual(r.flying[0].g,r.flying.at(-1).g);
  }
  until(r,FRAMES-1);
  assert.equal(r.tick,199);assert.equal(r.ended,'');
  advance(r,0);
  assert.equal(r.tick,200);assert.equal(r.ended,'time');
  assert.equal(r.score,r.buns*100+r.lives*10);
  const saved=structuredClone(r);
  assert.equal(advance(r,0),false);assert.deepEqual(r,saved);
});

test('接包子 · 托盘只接相交的物件，漏掉包子不扣心，三种厨具都会撞晕',()=>{
  const r=kitchen(41);
  const piece=(kind,x=r.x,y=TRAY_Y)=>({kind,x,y,vx:0,vy:0,g:.3});
  assert.equal(hits(piece(0,r.x+40),r.x),true);
  assert.equal(hits(piece(0,r.x+41),r.x),false);
  assert.equal(hits(piece(3,r.x+50),r.x),true);
  assert.equal(hits(piece(2,r.x-60),r.x),true);
  assert.equal(hits(piece(2,r.x+28),r.x),false);
  r.flying.push(piece(0),piece(0,5,601));
  advance(r,0);
  assert.deepEqual([r.score,r.lives,r.flying.length],[100,5,0]);
  r.flying.push(piece(1));advance(r,0);
  assert.deepEqual([r.stun,r.lives],[STUMBLE,4]);
  const x=r.x;
  for(let i=0;i<STUMBLE;i++)advance(r,1);
  assert.equal(r.x,x);
  advance(r,1);assert.ok(r.x>x+16);
  r.drift=0;
  for(const k of [2,3,1,2]){
    r.flying=[piece(k)];advance(r,0);
  }
  assert.equal(r.ended,'lost');assert.equal(r.score,100);assert.equal(r.lives,0);
});

test('接包子 · 键盘惯性、触屏目标和边界，计时结束只加一次余心分',()=>{
  const r=kitchen(123);
  advance(r,-1);
  const left=r.x;assert.ok(left<462.5-16);
  advance(r,0);assert.ok(r.x<left);
  for(let i=0;i<60;i++)advance(r,pointerMove(-9));
  assert.equal(r.x,21);assert.equal(r.drift,0);
  const right=kitchen(123);
  until(right,35,pointerMove(9999));
  assert.equal(right.x,888);
  assert.deepEqual(replay(0,full()),{reason:'time',score:50,buns:0,lives:5,frames:1920});
});

test('接包子 · 五心耗尽立即停止，缺帧、多帧、小数和界外移动不能结算',()=>{
  const moves=Array(525).fill(0);
  assert.deepEqual(replay(0,moves),{reason:'lost',score:300,buns:3,lives:0,frames:525});
  for(const bad of [undefined,null,{},'0',moves.slice(1),[...moves,0],Array(FRAMES+1).fill(0)])
    assert.equal(replay(0,bad),null);
  for(const bad of [true,'1',-2,913,1.2,NaN,{},null]){
    const copy=moves.slice();copy[32]=bad;
    assert.equal(replay(0,copy),null);
  }
});

test('接包子 · 本机厨房按局重算，收单前后均只可查看本人，公民任务前进一次',async t=>{
  const x=sceneActivity(t),req=await activityApi(t,x);
  const a=x.player('托盘','baozipu'),b=x.player('面粉','baozipu');
  a.mission('1033',2);
  const before=a.profile().coins;
  const start=await req(a,'rewards/start',{gameId:'dumplings',kitchen:true});
  assert.equal(start.status,200);assert.ok(Number.isSafeInteger(start.seed));
  const ticket=start.ticket,bunMoves=full();
  const claim=(body,actor=a)=>req(actor,'rewards/claim',{ticket,...body});
  const read=(actor=a)=>req(actor,'rewards/bun-receipt',{ticket});
  const {score}=replay(start.seed,bunMoves);
  assert.equal((await read()).settled,false);
  assert.equal((await read(b)).status,404);
  assert.equal((await claim({score,bunMoves},b)).status,404);
  assert.equal((await claim({score,bunMoves})).code,'ROUND_TOO_SHORT');
  x.tick(79999);
  assert.equal((await claim({score,bunMoves})).code,'ROUND_TOO_SHORT');
  x.tick(1);
  for(const bad of [{score},{score,bunMoves:null},{score,bunMoves:bunMoves.slice(1)},
    {score:score+100,bunMoves},{score,bunMoves:[...bunMoves,0]}]){
    assert.equal((await claim(bad)).code,'BUN_REPLAY');
  }
  assert.equal((await read()).settled,false);
  assert.equal(a.profile().coins,before);assert.equal(a.progress().stepIndex,2);
  const ok=await claim({score,bunMoves}),amount=Math.min(100,Math.round(score/20));
  assert.equal(ok.status,200);assert.equal(ok.reward.coins,amount);
  assert.equal(ok.taskAdvanced,true);assert.equal(a.progress().stepIndex,3);
  const receipt=await read();
  assert.deepEqual([receipt.settled,receipt.score,receipt.coins],[true,score,amount]);
  assert.equal((await claim({score,bunMoves})).code,'TICKET_USED');
  assert.equal((await read(b)).status,404);assert.equal(a.profile().coins,before+amount);
});

test('接包子 · 本局凭证只配本局，新开会收起未结算的旧局，不影响盒币版',async t=>{
  const x=sceneActivity(t),req=await activityApi(t,x),a=x.player('包子','baozipu');
  const start=(gameId,kitchen)=>req(a,'rewards/start',{gameId,kitchen});
  for(const [id,kind] of [['catchbaozi',true],['dumplings',0],['dumplings','true']])
    assert.equal((await start(id,kind)).code,'BUN_MODE');
  const {ticket}=await start('dumplings',true);
  x.tick(2000);await start('dumplings',true);
  assert.equal((await req(a,'rewards/bun-receipt',{ticket})).status,404);
  assert.equal(x.db.prepare('SELECT COUNT(*) n FROM bun_kitchen').get().n,1);
  const other=await start('catchbaozi');
  x.tick(80000);
  const play={ticket:other.ticket,score:8};
  assert.equal((await req(a,'rewards/claim',{...play,bunMoves:full()})).code,'BUN_REPLAY');
  assert.equal((await req(a,'rewards/claim',play)).status,200);
});

test('接包子 · 旧局保留原有换算，2000 分起封顶，不截断更高分数',t=>{
  const x=sceneActivity(t),a=x.player('蒸笼','baozipu');
  for(const [score,coins]of [[900,45],[1900,95],[1990,99],[1999,99],[2000,100],[2100,100],[10800,100]]){
    const p=x.store.startReward(a.account,'dumplings');x.tick(80000);
    assert.equal(x.store.claimReward(a.account,p.ticket,score).reward.coins,coins);
  }
});
