import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {saved,valid,recorder} from '../public/legacy/canvas/agua-jump/agua-state.mjs';
import {beatsFor,judge,WINDOW} from '../public/legacy/canvas/agua-jump/beats.mjs';

const owner={account:'100201',scene:'7',server:1};
function sample(){
  const requestId='agua-start-0001',beats=beatsFor(3),roundId=requestId;
  const order={...owner,action:'start',requestId,roundId};
  const empty={...owner,ticket:'a'.repeat(32),best:0,version:0,rounds:0,active:null,last:null};
  const body={action:'start',requestId,ticket:empty.ticket};
  const active={roundId,server:1,scene:'7',seed:3,beats,durationMs:beats.at(-1)+WINDOW,startedAt:10,expiresAt:120010};
  const receipt={...order,at:10,version:1,result:null};
  const jump={...empty,ticket:'b'.repeat(32),version:1,active,last:receipt};
  const start={serverTime:10,receipt,jump,replayed:false};
  const proof={...order,action:'finish',requestId:'agua-finish-0001'};
  const offsets=beats.slice(0,20);
  const finish={action:'finish',ticket:jump.ticket,roundId,requestId:proof.requestId,offsets};
  const last={...proof,at:30000,version:2,result:judge(beats,offsets)};
  const end={...jump,ticket:'c'.repeat(32),version:2,rounds:1,best:1000,active:null,last};
  const packet={serverTime:30000,jump:end,receipt:last,replayed:false};
  return {empty,body,order,start,jump,finish,proof,packet,end};
}
test('湿地 · 24 拍只记实际起跳，去掉同一次触控、长按和过时输入，二十跳到 1000',()=>{
  for(let seed=0;seed<8;seed++){
    const beats=beatsFor(seed),r=recorder({beats,durationMs:beats.at(-1)+WINDOW});
    assert.equal(r.press(-5),false);assert.equal(r.press(Infinity),false);
    for(const [i,b] of beats.entries()){
      const at=b+(i%2?140:-140);
      assert.equal(r.press(at).hit,true);assert.equal(r.press(at+110),false);
      assert.equal(r.progress.score,(i+1)*50);assert.equal(r.progress.cleared,i>=19);
    }
    assert.equal(r.press(beats.at(-1)+530),false);
    assert.equal(r.offsets.length,24);assert.deepEqual(r.progress,judge(beats,r.offsets));
    const saved=r.offsets;saved.pop();assert.equal(r.offsets.length,24);
  }
});
test('湿地 · 窗内边缘有效，早一毫秒仍算起跳，但该次得零分',()=>{
  const beats=beatsFor(0),r=recorder({beats,durationMs:beats.at(-1)+WINDOW});
  assert.equal(r.press(beats[0]-WINDOW-1).hit,false);assert.equal(r.press(beats[0]),false);
  assert.equal(r.press(beats[1]+WINDOW).hit,true);
  assert.equal(r.press(beats[3]-WINDOW).hit,true);
  assert.equal(r.press(beats.at(-1)+WINDOW+1),false);assert.equal(r.progress.score,100);
});
test('湿地 · 开局核本人、站台、节拍和时限，过期局只能重开',()=>{
  const {empty,body,order,start,jump}=sample();
  assert.ok(valid({serverTime:9,jump:empty},owner));
  assert.ok(valid(start,owner,empty,body,order));
  assert.ok(!saved(order,'other'));
  for(const patch of [{account:'x'},{scene:'2'},{server:2}])assert.ok(!valid(start,{...owner,...patch},empty,body,order));
  for(const patch of [{roundId:'other-test-01'},{beats:beatsFor(5)},{expiresAt:120011},{durationMs:1},{server:2}]){
    assert.ok(!valid({...start,jump:{...jump,active:{...jump.active,...patch}}},owner,empty,body,order));
  }
  assert.ok(!valid({serverTime:120010,jump},owner));
  assert.ok(valid({serverTime:120010,jump:{...jump,active:null}},owner));
});
test('湿地 · 只接受与本局按钮记录一致的分数、命中位置、单局最佳和次数',()=>{
  const {packet,jump,finish,proof,end}=sample();
  assert.ok(valid(packet,owner,jump,finish,proof));
  assert.ok(!valid(packet,owner,jump,{...finish,offsets:finish.offsets.slice(1)},proof));
  assert.ok(!valid(packet,owner,jump,finish,{...proof,roundId:'wrong-round-01'}));
  for(const patch of [{best:1200},{rounds:0},{version:3},{ticket:jump.ticket}]){
    assert.ok(!valid({...packet,jump:{...end,...patch}},owner,jump,finish,proof));
  }
  const r=structuredClone(packet);r.receipt.result.marks[7]=6;
  assert.ok(!valid(r,owner,jump,finish,proof));
});
test('湿地 · 跨站只对原单，不把新站算成原站，不把旧单当成新成绩',()=>{
  const {packet,proof,end}=sample();
  const p={...owner,server:20},current={...end,server:20},body={requestId:proof.requestId,action:'check'};
  const data={...packet,replayed:true,jump:current};
  assert.ok(valid(data,p,current,body,proof));
  assert.ok(!valid(data,p,current,body,{...proof,server:20}));
  assert.ok(!valid({...data,replayed:false},p,current,body,proof));
  assert.ok(!valid(data,p,current,{...body,requestId:'wrong-check-1'},proof));
  assert.ok(!valid(data,p,{...current,version:3},body,proof));
});
test('湿地 · 本机入口留在阿瓜原四项后，独立加载，无旧游戏和奖励脚本',()=>{
  const read=f=>readFileSync(new URL('../public/legacy/'+f,import.meta.url),'utf8');
  assert.match(read('local-game.js'),/choices.push\('借还跳绳','踢足球','本机跳绳'\)/);
  const page=read('canvas/agua-jump/index.html'),script=read('canvas/agua-jump/agua.mjs');
  assert.match(page,/map\/npc\/agua.svg/);assert.match(script,/keydown/);assert.match(script,/onpointerdown/);
  assert.doesNotMatch(page+script,/\.swf|heziCoin|local-coin|\/api\/rewards|https?:\/\//);
});
