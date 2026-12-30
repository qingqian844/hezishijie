import test from 'node:test';
import assert from 'node:assert/strict';
import {challenge,createTracker} from '../public/legacy/canvas/duel-blocks/ticket.mjs';

const owner={account:'7000234',server:20,scene:'gamehall'};
const packet=(step,duel)=>({record:{...owner,step,openThrough:4,goals:{duel:3},progress:{duel}}});
const table={available:true,room:null,last:null,wins:12};
const flush=()=>new Promise(r=>setImmediate(r));

test('第四关 · 从本人的任务簿显示三胜，战绩、他人和别站回包都不能替代',()=>{
  assert.match(challenge(packet(0,0),owner),/未接任务/);
  assert.match(challenge(packet(3,0),owner),/第 3 关/);
  for(let i=0;i<=3;i++){
    const msg=packet(i===3?5:4,i);
    assert.equal(challenge(msg,owner),'第四关 '+i+' / 3 胜');
  }
  for(const [s,n]of [[1,1],[3,1],[4,-1],[4,3],[4,2.5],[5,2],[5,4]])assert.equal(challenge(packet(s,n),owner),null);
  for(const change of [{account:'7000333'},{scene:'2'},{server:1},{goals:{duel:2}},{openThrough:3},{openThrough:null}]){
    const msg=packet(4,1);Object.assign(msg.record,change);
    assert.equal(challenge(msg,owner),null);
  }
});

test('第四关 · 进入牌桌隐藏跳转，终局仅重读一次，迟到的旧回包无法覆盖新胜场',async()=>{
  let visits=0;const shown=[],jobs=[];
  const tracker=createTracker({owner,here:()=>true,read:()=>new Promise(r=>jobs.push(r)),
    update:t=>shown.push(t),visit:()=>visits++});
  tracker.sync(table);tracker.sync(table);assert.equal(jobs.length,1);
  tracker.sync({...table,room:{roomId:'a'}});tracker.go();assert.equal(visits,0);assert.equal(shown.at(-1),null);
  const closed={...table,last:{roomId:'a'}};
  tracker.sync(closed);tracker.sync(closed);assert.equal(jobs.length,2);
  jobs[1](packet(4,2));await flush();
  jobs[0](packet(4,1));await flush();
  assert.equal(shown.at(-1),'第四关 2 / 3 胜');
  tracker.go();assert.equal(visits,1);
});

test('第四关 · 任务读取出错可回乐翻翻，断线或换场后不再响应旧按钮',async()=>{
  let visits=0,here=true;const shown=[];
  const tracker=createTracker({owner,here:()=>here,read:async()=>{throw Error('中断');},
    update:t=>shown.push(t),visit:()=>visits++});
  tracker.sync(table);await flush();assert.match(shown.at(-1),/核对/);
  tracker.go();assert.equal(visits,1);
  tracker.sync(table,true);tracker.go();assert.equal(visits,1);
  tracker.sync(table);here=false;tracker.go();await flush();assert.equal(visits,1);
  assert.doesNotMatch(shown.at(-1),/胜/);
});
