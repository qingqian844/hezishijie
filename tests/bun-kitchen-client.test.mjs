import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import * as game from '../public/legacy/canvas/dumplings/bun-round.mjs';

const source=f=>readFileSync(new URL('../public/legacy/canvas/dumplings/'+f,import.meta.url),'utf8');
const html=source('index.html');
const js=source('kitchen.mjs').replace(/import\s*\{[^}]*\}\s*from '[^']*bun-round\.mjs[^']*';/,'');
const idle=()=>new Promise(done=>setImmediate(done));
const noop=()=>{};

class Surface extends EventTarget{
  hidden=false;
  disabled=false;
  children=[];
  classList={toggle:noop};
  dataset={};
  setAttribute(){}
  focus(){}
  getContext(){return new Proxy({},{get:(o,k)=>o[k]??noop});}
  getBoundingClientRect(){return {left:55,width:455};}
  setPointerCapture(id){this.finger=id;}
  hasPointerCapture(id){return this.finger===id;}
  releasePointerCapture(){this.finger=undefined;}
  fire(name,data={}){
    this.dispatchEvent(Object.assign(new Event(name,{cancelable:true}),data));
  }
}
async function visit({seed=0,lose=false,request}={}){
  const document=new Surface(),window=new Surface(),frames=new Map(),sent=[],loads=[];
  const nodes={};
  for(const m of html.matchAll(/<[^>]*\sid="([^"]+)"[^>]*>/g)){
    const node=nodes[m[1]]=new Surface();
    node.disabled=m[0].includes(' disabled');
    node.hidden=m[0].includes(' hidden');
  }
  const {floor,play,kitchen,hearts}=nodes;
  hearts.children=Array.from({length:5},()=>new Surface());
  kitchen.dataset.phase='intro';
  document.getElementById=id=>{assert.ok(Object.hasOwn(nodes,id),id);return nodes[id];};
  let now=0,seq=0,paid=null;
  const queue=f=>{frames.set(++seq,f);return seq;};
  function pump(ms=250){
    now+=ms;
    const callbacks=[...frames.values()];frames.clear();
    assert.ok(callbacks.length<=1);
    for(const cb of callbacks)cb(now);
  }
  async function finish(){
    for(let i=0;i<350&&frames.size;i++)pump();
    await idle();
    assert.equal(kitchen.dataset.phase,'ended');assert.equal(frames.size,0);
  }
  window.BoxAPI={requireSession:async()=>({account:'1'}),request:async(path,{body,signal})=>{
    sent.push({path,body,signal});
    if(request)return request(path,body);
    if(path==='/api/rewards/start'){
      assert.equal(body.kitchen,true);
      return {gameId:'dumplings',seed,ticket:'bun-ticket'};
    }
    assert.equal(body.ticket,'bun-ticket');
    if(path==='/api/rewards/claim'){
      const replay=game.replay(seed,body.bunMoves);
      assert.ok(replay);assert.equal(replay.score,body.score);
      paid={score:replay.score,coins:Math.min(100,Math.round(replay.score/20)),settled:true};
      if(lose)throw new Error('回单中断');
      return {reward:{coins:paid.coins}};
    }
    assert.equal(path,'/api/rewards/bun-receipt');
    return paid;
  }};
  class Image{set src(value){loads.push(value);this.onload();}}
  await runInNewContext('(async()=>{'+js+'})()',{
    ...game,window,document,AbortController,Image,matchMedia:()=>({matches:false}),
    requestAnimationFrame:queue,cancelAnimationFrame:id=>frames.delete(id),performance:{now:()=>now}
  });
  assert.equal(play.disabled,false);
  assert.equal(loads.length,5);
  assert.ok(loads.every(url=>url.startsWith('../catchbaozi/images/')));
  assert.equal(sent.length,0);
  async function begin(){
    await Promise.all([play.onclick(),play.onclick()]);
    assert.equal(kitchen.dataset.phase,'ready');pump(2101);
    assert.equal(kitchen.dataset.phase,'playing');
  }
  const pointer=(type,id,x)=>floor.fire(type,{button:0,pointerId:id,clientX:55+x/2});
  return {window,document,...nodes,frames,pump,sent,begin,pointer,finish};
}

test('接包子 · 触屏只跟踪第一根手指，音效和旧影片不参与开局',async()=>{
  const ui=await visit();
  assert.doesNotMatch(html,/swf|ruffle|audio|\.mp3|local-coin/i);
  await ui.begin();
  assert.equal(ui.sent.length,1);
  ui.pointer('pointerdown',4,850);ui.pointer('pointermove',4,830);
  ui.pointer('pointerdown',8,100);ui.pointer('pointermove',8,50);
  ui.pump();
  assert.equal(ui.floor.finger,4);
  ui.pointer('pointercancel',4,1);
  ui.pump();
  ui.pointer('pointerdown',6,880);ui.pointer('pointerup',6,880);
  await ui.finish();
  const moves=ui.sent[1].body.bunMoves;
  assert.equal(moves.length,1920);
  assert.ok(moves.slice(0,6).every(v=>v===832));
  assert.ok(moves.slice(6,12).every(v=>v===0));
  assert.ok(moves.slice(12).every(v=>v===882));
  assert.match(ui.message.textContent,/入账/);
});

test('接包子 · 计时器暂停和隐藏都停帧，回来不多开局、不沿用按键',async()=>{
  const ui=await visit();
  await ui.begin();
  ui.window.fire('keydown',{key:'ArrowRight'});
  ui.pump();
  const time=ui.clock.value;
  ui.window.fire('keydown',{code:'Space'});
  assert.equal(ui.kitchen.dataset.phase,'paused');
  ui.pump(9000);assert.equal(ui.clock.value,time);
  await ui.play.onclick();ui.pump(400);
  ui.document.hidden=true;ui.document.fire('visibilitychange');
  assert.equal(ui.frames.size,0);ui.document.hidden=false;
  await ui.begin();ui.pump();
  ui.window.fire('blur');
  assert.equal(ui.frames.size,0);
  await ui.begin();
  ui.pointer('pointerdown',4,880);
  await ui.finish();
  assert.equal(ui.sent.length,2);
  assert.deepEqual(Array.from(ui.sent[1].body.bunMoves.slice(0,12)),[1,1,1,1,1,1,0,0,0,0,0,0]);
});

test('接包子 · 回信断开只查同一张回单，快速连点不会重复开局、结算或查账',async()=>{
  const ui=await visit({lose:true});
  await ui.begin();await ui.finish();
  assert.equal(ui.verify.hidden,false);assert.match(ui.message.textContent,/核对/);
  assert.equal(ui.sent[1].body.bunMoves.length,525);
  await Promise.all([ui.verify.onclick(),ui.verify.onclick()]);
  assert.deepEqual(ui.sent.map(x=>x.path.split('/').at(-1)),['start','claim','bun-receipt']);
  assert.equal(ui.verify.hidden,true);assert.match(ui.message.textContent,/15 盒币/);
  await ui.begin();assert.equal(ui.points.textContent,'0');
  ui.window.BoxBunKitchen.close();ui.pump(15000);
  assert.equal(ui.frames.size,0);assert.equal(ui.sent.length,4);
});

test('接包子 · 五颗心在十五秒内耗尽只练习，不提交分数',async()=>{
  const ui=await visit({seed:53});
  await ui.begin();await ui.finish();
  assert.equal(ui.sent.length,1);assert.match(ui.message.textContent,/练习/);
  assert.equal(ui.verify.hidden,true);assert.equal(ui.play.disabled,false);
});

test('接包子 · 开局回信迟到不唤回已退出的厨房，开局失败可重试',async()=>{
  let done;
  const ui=await visit({request:()=>new Promise(r=>done=r)});
  const opening=ui.play.onclick();
  ui.window.fire('pagehide');
  assert.ok(ui.sent[0].signal.aborted);
  done({ticket:'late',gameId:'dumplings',seed:0});
  await opening;
  assert.equal(ui.kitchen.dataset.phase,'closed');assert.equal(ui.frames.size,0);
  const offline=await visit({request:async()=>{throw new Error('断开');}});
  await offline.play.onclick();
  assert.equal(offline.play.disabled,false);assert.match(offline.message.textContent,/重试/);
});

test('接包子 · 请求没到，先查未结，再由本人重交同一套轨迹，连按只交一次',async()=>{
  const sent=[];
  const ui=await visit({request:async(path,body)=>{
    if(path.endsWith('/start'))return {ticket:'same',seed:0,gameId:'dumplings'};
    assert.equal(body.ticket,'same');
    if(path.endsWith('/bun-receipt'))return {settled:false};
    sent.push(structuredClone(body));
    if(sent.length===1)throw new Error('请求未送达');
    assert.deepEqual(sent[1],sent[0]);
    return {reward:{coins:15}};
  }});
  await ui.begin();await ui.finish();
  assert.equal(ui.verify.textContent,'核对本局');
  await Promise.all([ui.verify.onclick(),ui.verify.onclick()]);
  assert.equal(sent.length,1);
  assert.equal(ui.verify.textContent,'重交本局');
  assert.match(ui.message.textContent,/还没入账/);
  await Promise.all([ui.verify.onclick(),ui.verify.onclick()]);
  assert.equal(sent.length,2);
  assert.match(ui.message.textContent,/已入账 15 盒币/);
  assert.equal(ui.verify.hidden,true);
  assert.deepEqual(ui.sent.map(a=>a.path.split('/').at(-1)),['start','claim','bun-receipt','claim']);
});

test('接包子 · 旧请求晚到，重交遇已用票只读原单，不会再发第三次结算',async()=>{
  let reads=0,claims=0;
  const ui=await visit({request:async path=>{
    if(path.endsWith('/start'))return {ticket:'same',seed:0,gameId:'dumplings'};
    if(path.endsWith('/bun-receipt'))return ++reads===1?{settled:false}:{settled:true,score:300,coins:15};
    if(++claims===1)throw new Error('超时');
    throw Object.assign(new Error('已用'),{code:'TICKET_USED'});
  }});
  await ui.begin();await ui.finish();
  await ui.verify.onclick();
  assert.equal(ui.verify.textContent,'重交本局');
  await ui.verify.onclick();
  assert.equal(ui.verify.textContent,'核对本局');
  assert.match(ui.message.textContent,/已有结算/);
  await ui.verify.onclick();
  assert.equal(claims,2);assert.equal(reads,2);
  assert.match(ui.message.textContent,/已入账 15 盒币/);
});

test('接包子 · 核对中断、可疑回单或查不到原票都不提供重交',async()=>{
  let seq=0;
  const ui=await visit({request:async path=>{
    if(path.endsWith('/start'))return {ticket:'same',seed:0,gameId:'dumplings'};
    if(path.endsWith('/claim'))throw new Error('未到');
    switch(++seq){
      case 1:throw new Error('查单中断');
      case 2:return {settled:true,score:999,coins:15};
      case 3:return {settled:false,score:999,coins:15};
      case 4:throw Object.assign(new Error('无此票'),{status:404});
    }
  }});
  await ui.begin();await ui.finish();
  for(let i=0;i<4;i++){
    assert.equal(ui.verify.textContent,'核对本局');
    await ui.verify.onclick();
  }
  assert.equal(ui.verify.hidden,true);
  assert.equal(ui.sent.filter(v=>v.path.endsWith('/claim')).length,1);
});

test('接包子 · 新局没开成仍能核对上局，重新开局后不继承旧票和重交状态',async()=>{
  let games=0;
  const ui=await visit({request:async(path,body)=>{
    if(path.endsWith('/start')){
      if(++games===2)throw new Error('新局未开');
      return {ticket:'ticket-'+games,seed:0,gameId:'dumplings'};
    }
    if(path.endsWith('/bun-receipt')){
      assert.equal(body.ticket,'ticket-1');return {settled:false};
    }
    assert.equal(body.ticket,'ticket-'+games);throw new Error('中断');
  }});
  await ui.begin();await ui.finish();
  await ui.verify.onclick();
  assert.equal(ui.verify.textContent,'重交本局');
  await ui.play.onclick();
  assert.equal(ui.kitchen.dataset.phase,'ended');
  assert.equal(ui.verify.hidden,false);
  assert.equal(ui.verify.textContent,'核对本局');
  await ui.verify.onclick();
  assert.equal(ui.verify.textContent,'重交本局');
  await ui.begin();await ui.finish();
  assert.equal(ui.verify.textContent,'核对本局');
});

test('接包子 · 久停后原票到期不再报分，重新开局分数归零',async()=>{
  let games=0;
  const ui=await visit({request:async(path,body)=>{
    if(path.endsWith('/start'))return {ticket:'ticket-'+(++games),seed:0,gameId:'dumplings'};
    assert.equal(body.ticket,'ticket-1');
    throw Object.assign(new Error('原票到期'),{code:'TICKET_EXPIRED'});
  }});
  await ui.begin();ui.pump();
  ui.window.fire('blur');
  const state=ui.clock.value;
  ui.pump(3700000);assert.equal(ui.clock.value,state);
  await ui.begin();await ui.finish();
  assert.match(ui.message.textContent,/失效/);
  assert.equal(ui.verify.hidden,true);
  await ui.begin();assert.equal(ui.points.textContent,'0');assert.equal(games,2);
});
