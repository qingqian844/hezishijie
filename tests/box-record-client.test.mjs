import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {tasks,valid,saved} from '../public/legacy/canvas/box-record/record-state.mjs';

const actor={account:'6050212',scene:'2',server:1},ticket='1'.repeat(32);
const receipt={...actor,requestId:'park-enroll-01',action:'enroll',version:1,at:5};
const order={...receipt},enroll={action:'enroll',requestId:order.requestId,ticket,confirmed:true};
const goals={jump:1000,zuma:2500,sweep:100,duel:3,pollen:200};
function packet(step=0,openThrough=2){
  const score=step>=3?2710:0;
  const progress={jump:step>=2?1100:0,zuma:score,sweep:0,duel:0,pollen:0};
  return {serverTime:1000,record:{...actor,ticket:step?'2'.repeat(32):ticket,openThrough,version:step,step,goals,progress,
    history:step?[receipt]:[],series:step>=3?{level:3,won:true,score:810,sum:2710,at:900}:null}};
}
const read=f=>readFileSync(new URL('../public/legacy/'+f,import.meta.url),'utf8');
test('乐翻翻 · 五关目标和顺序来自攻略，先核任务状态，不从本机分数推断进度',()=>{
  assert.deepEqual(Object.fromEntries(tasks.map(t=>[t.key,t.goal])),goals);
  for(let step=0;step<=3;step++)assert.ok(valid(packet(step),actor));
  const data=packet(2);data.record.progress.zuma=2490;
  assert.ok(!valid(data,actor));
  data.record.series={level:2,won:true,score:1210,sum:2490,at:900};
  assert.ok(valid(data,actor));
  data.record.series.sum=2510;assert.ok(!valid(data,actor));
});
test('乐翻翻 · 接任务要核本人当前站、版本号、原票和确认，未入场、过时或同号错人均拒收',()=>{
  const data={...packet(1),receipt,replayed:false},before=packet(0).record;
  assert.ok(valid(data,actor,before,enroll,order));
  for(const bad of [{scene:'7'},{server:2},{account:'7000022'}])assert.ok(!valid(data,{...actor,...bad},before,enroll,order));
  assert.ok(!valid(data,actor,before,{...enroll,confirmed:false},order));
  assert.ok(!valid(data,actor,{...before,ticket:'f'.repeat(32)},enroll,order));
  assert.ok(!valid(data,actor,before,enroll,{...order,requestId:'wrong-saved-1'}));
  assert.ok(!saved({...order,action:'claim'},'999'));
});
test('乐翻翻 · 换站核单读原站，晚到的老单不会把第二关退回第一关',()=>{
  const owner={...actor,server:2},check={action:'check',requestId:order.requestId};
  const data={...packet(2),receipt,replayed:true};data.record.server=2;
  assert.ok(valid(data,owner,data.record,check,order));
  assert.ok(!valid(data,owner,data.record,check,{...order,server:2}));
  assert.ok(!valid({...data,receipt:{...receipt,server:2}},owner,data.record,check,order));
  assert.ok(!valid({...data,replayed:false},owner,data.record,check,order));
  assert.ok(!valid(packet(1),actor,packet(2).record));
});
test('乐翻翻 · 不接受越关、假目标、超上限、缺报名回单或倒退的已过关分数',()=>{
  for(const patch of [{step:4},{history:[]},{goals:{...goals,jump:1}},
      ...[{jump:995},{jump:1250},{sweep:1},{duel:3},{pollen:200}].map(x=>({progress:{...packet(2).record.progress,...x}}))]){
    const d=packet(2);Object.assign(d.record,patch);assert.ok(!valid(d,actor));
  }
  const d=packet(3);d.record.progress.jump=1000;
  assert.ok(!valid(d,actor,packet(2).record));
});
test('金字塔 · 重玩产生新局标识，只有下一关沿用，不上传累计分或关卡目标',async()=>{
  const nodes=Object.fromEntries([...read('canvas/zuma/index.html').matchAll(/id="([^"]+)"/g)].map(m=>[m[1],{style:{}}]));
  nodes.stage.getContext=()=>new Proxy({createRadialGradient:()=>({addColorStop(){}})},{get:(o,k)=>o[k]??(()=>{})});
  nodes.stage.addEventListener=()=>{};
  const claims=[];let game,frame;
  const ctx={Image:class{},performance:{now:()=>0},document:{getElementById:id=>nodes[id]},parent:{},location:{origin:'http://localhost'},
    localStorage:{getItem:()=>null,setItem(){}},addEventListener(){},requestAnimationFrame:f=>frame=f,
    heziCoin:{async claimScore(score,options){claims.push({score,...options});return {reward:{coins:4}};}}};
  ctx.window=ctx;runInNewContext(read('canvas/zuma/zuma-core.js'),ctx);
  ctx.BoxZuma.Game=class extends ctx.BoxZuma.Game{constructor(){super(()=>.15);game=this;}};
  runInNewContext(read('canvas/zuma/zuma-ui.js'),ctx);
  for(const k of ['start','next','start']){
    nodes[k].onclick();game.chain=[1,1];game.insert(1,1);frame(16);await new Promise(r=>setImmediate(r));
  }
  assert.deepEqual(claims.map(c=>[c.score,c.zumaRun.level,c.zumaRun.won]),[[130,1,true],[230,2,true],[130,1,true]]);
  for(const row of claims){
    assert.deepEqual(Object.keys(row.zumaRun).sort(),['level','runId','won']);assert.match(row.zumaRun.runId,/^[-_a-zA-Z0-9]{12,80}$/);
  }
  assert.equal(claims[0].zumaRun.runId,claims[1].zumaRun.runId);assert.notEqual(claims[1].zumaRun.runId,claims[2].zumaRun.runId);
});
