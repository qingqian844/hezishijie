import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import * as engine from '../public/legacy/canvas/antguard/antguard-engine.mjs';
import {createAntguardClient} from '../public/legacy/canvas/antguard/antguard-client.mjs';

const root=new URL('../public/legacy/canvas/antguard/',import.meta.url);
const html=readFileSync(new URL('index.html',root),'utf8');
const code=readFileSync(new URL('antguard.js',root),'utf8').replace(/^import .*;\r?$/gm,'');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const controls=frame=>frame%40<10?12:0; // 每四十帧按住跳和桥十帧。
const seed=42;

// 只在内存中走项目原引擎、原传输和画面代码。旧局由相同的逐帧操作生成。
async function screen(savedFrame=0){
  const profile={account:'7312345',server:1,scene:'termitarium'};
  const packets=[],receipts=new Map(),masks=[],raf=new Map(),timers=new Map(),text=[];
  let replay=engine.createAntguardGame(seed),run=1,next=0,clock=0,gate,drop;
  for(let i=0;i<savedFrame;i++)assert.ok(replay.step(controls(i)));
  function reply(operation=null){
    const current={id:String(run),seed,frame:replay.state().frame,resumable:true,snapshot:replay.snapshot()};
    return {profile,operation,antguard:{owner:profile,rules:engine.ANTGUARD_RULES,current}};
  }
  async function request(path,{body}={}){
    if(path==='/api/antguard'){
      const d=reply();if(!savedFrame)d.antguard.current=null;return d;
    }
    packets.push(structuredClone(body));
    const {action,requestId}=body;
    if(!receipts.has(requestId)){
      let op={action,requestId,runId:String(run)};
      if(action==='start'){replay=engine.createAntguardGame(seed);op.runId=String(++run);}
      if(action==='input'){
        assert.equal(body.fromFrame,replay.state().frame);
        for(const input of body.inputs)assert.ok(replay.step(input));
        const {frame,score,lives,levelIdx,mode,killed}=replay.state();
        Object.assign(op,{frame,score,lives,levelIdx,mode,killed});
      }
      if(action==='settle'){
        const {score,frame,mode}=replay.state();assert.ok(['win','over'].includes(mode));
        Object.assign(op,{score,frames:frame,coins:engine.settle(score).coin});
      }
      receipts.set(requestId,op);
    }
    if(gate?.action===action)await gate.promise;
    if(drop===action){drop=null;throw Error('回包中断');}
    return reply(receipts.get(requestId));
  }
  function hold(action){
    let release;
    gate={action,promise:new Promise(resolve=>{release=resolve;})};
    return ()=>{gate=null;release();};
  }
  const gradient=()=>({addColorStop(){}});
  const drawing=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient,
    fillText:s=>text.push(s)},{get:(obj,key)=>obj[key]??(()=>{})});
  class Element{
    constructor(key){this.key=key;this.captures=new Set();this.handlers={};this.style={};this.className=this.textContent='';}
    get classList(){return {contains:k=>this.className.split(' ').includes(k),
      add:k=>{if(!this.classList.contains(k))this.className+=' '+k;},
      remove:k=>{this.className=this.className.split(' ').filter(x=>x!==k).join(' ');}};}
    getContext(){return drawing;}
    getAttribute(name){return name==='data-k'?this.key:null;}
    addEventListener(name,fn){this.handlers[name]=fn;}
    fire(name,extra={}){this.handlers[name]?.({preventDefault(){},...extra});}
    setPointerCapture(id){this.captures.add(id);}
    hasPointerCapture(id){return this.captures.has(id);}
    releasePointerCapture(id){this.captures.delete(id);this.fire('lostpointercapture',{pointerId:id});}
  }
  const ids=Object.fromEntries(Array.from(html.matchAll(/id="([^"]+)"/g),m=>[m[1],new Element()]));
  const pads=Object.fromEntries(['left','right','jump','fire'].map(k=>[k,new Element(k)]));
  const document=Object.assign(new Element(),{readyState:'complete',hidden:false,getElementById:key=>ids[key],
    createElement:()=>new Element(),querySelectorAll:()=>Object.values(pads)});
  const env=Object.assign(new Element(),engine,{document,navigator:{maxTouchPoints:5},RULE:engine.ANTGUARD_RULES,
    localStorage:{getItem:()=>null,setItem(){}},BoxAudio:{muted:true},
    Image:class{set src(_){queueMicrotask(()=>this.onload());}},
    requestAnimationFrame(fn){raf.set(++next,fn);return next;},cancelAnimationFrame:id=>raf.delete(id),
    setTimeout(fn,ms){timers.set(++next,{fn,at:clock+ms});return next;},clearTimeout:id=>timers.delete(id),
    BoxAPI:{request,getProfile:()=>profile,adopt(){}},
    fetch:async(path,options)=>({ok:true,json:()=>request(path,{body:JSON.parse(options.body)})}),
    createAntguardClient(opts){
      const client=createAntguardClient({...opts,id:()=>String(++next)});
      return {...client,advance(mask){const ok=client.advance(mask);if(ok)masks.push(mask);return ok;}};
    }
  });
  env.parent=env.window=env;
  vm.runInNewContext(code,env);await tick();
  function elapsed(ms){
    clock+=ms;
    for(const [id,t] of timers)if(t.at<=clock){timers.delete(id);t.fn();}
  }
  function paint(){
    elapsed(16.67);text.length=0;
    for(const [id,fn] of [...raf]){raf.delete(id);fn(clock);}
  }
  const state=()=>env.AG.state(),key=(code,repeat=false)=>env.fire('keydown',{code,repeat});
  const pad=(name,pointerId,event='pointerdown')=>pads[name].fire(event,{pointerId});
  function until(frame,play=false){
    for(let n=0;state().game.frame<frame;n++){
      assert.equal(state().phase,'play');assert.ok(n<frame+4);
      const i=state().game.frame;
      if(play)for(const [name,id] of [['jump',11],['fire',12]]){
        if(i%40===0)pad(name,id);
        if(i%40===10)pads[name].releasePointerCapture(id);
      }
      paint();
    }
    assert.equal(state().game.frame,frame);
  }
  return {env,document,state,elapsed,paint,until,ids,key,pad,pads,packets,masks,timers,text,raf,hold,
    lose(action){drop=action;},click:id=>ids[id].fire('click')};
}

function clean(h){
  assert.equal(h.ids.toast.textContent,'');
  assert.equal(h.ids.toast.classList.contains('on'),false);
  assert.equal(h.timers.size,0);
  for(const pad of Object.values(h.pads)){
    assert.equal(pad.captures.size,0);assert.equal(pad.classList.contains('down'),false);
  }
}

test('灭蚁 · 1600 分的最后两次受伤仅隔 100 帧，终局当帧清提示，核单后才能再玩',async()=>{
  const h=await screen(2660),release=h.hold('settle');
  h.click('pauseBtn');h.until(2669,true);
  assert.equal(h.state().game.lives,1);assert.match(h.ids.toast.textContent,/还剩 1 条命.*没淹的平台/);
  assert.ok(h.ids.toast.classList.contains('on'));assert.equal(h.timers.size,1);
  h.until(2768,true);assert.ok(h.pads.fire.captures.has(12));assert.match(h.ids.toast.textContent,/还剩 1/);
  h.until(2769,true);assert.equal(h.state().phase,'finishing');clean(h);
  assert.equal(h.state().game.lives,0);assert.equal(h.state().game.score,1600);assert.equal(h.state().game.killed,5);
  assert.ok(h.text.includes('没命了'));assert.doesNotMatch(h.text.join(' '),/再来一局|回到开场|实发/);
  assert.deepEqual(h.masks,Array.from({length:109},(_,i)=>controls(i+2660)));
  await tick();h.key('Enter');h.click('stage');assert.equal(h.state().phase,'finishing');
  release();await tick();h.paint();assert.equal(h.state().phase,'settled');clean(h);
  assert.ok(h.text.includes('实发 13 盒币'));assert.equal(h.packets.filter(p=>p.action==='settle').length,1);
  h.key('Space',true);assert.equal(h.state().phase,'settled');
  h.key('Space');assert.equal(h.state().phase,'intro');h.key('Space',true);
  assert.equal(h.state().phase,'intro');h.key('Enter');await tick();h.until(1);
  assert.equal(h.masks.at(-1),0);assert.equal(h.state().game.lives,3);clean(h);
});

test('灭蚁 · 复活后暂停、失焦、转后台或退出时清提示，并松开各指针',async t=>{
  for(const action of ['pause','blur','hidden','exit','pagehide'])await t.test(action,async()=>{
    const h=await screen(2660);h.click('pauseBtn');h.until(2669,true);
    assert.match(h.ids.toast.textContent,/还剩 1/);
    h.key('ArrowRight');h.pad('left',1);h.pad('left',2);h.pad('fire',3);
    if(action==='hidden'){h.document.hidden=true;h.document.fire('visibilitychange');}
    else if(action==='pause')h.key('KeyP');
    else if(action==='exit')h.click('exitBtn');
    else h.env.fire(action);
    clean(h);assert.equal(h.ids.pads.className,'');
    if(['exit','pagehide'].includes(action)){
      assert.equal(h.state().phase,'closed');assert.equal(h.raf.size,0);await tick();
      assert.deepEqual(h.packets.map(p=>p.action),['abandon']);return;
    }
    assert.equal(h.state().phase,'paused');h.key('ArrowLeft');h.pad('right',7);h.paint();
    assert.equal(h.state().game.frame,2669);
    h.document.hidden=false;h.click('pauseBtn');h.key('ArrowRight',true);h.until(2670);
    assert.equal(h.masks.at(-1),0);clean(h);
    h.key('ArrowRight');h.until(2671);assert.equal(h.masks.at(-1),2);
  });
});

test('灭蚁 · 正常复活保留 2.6 秒提醒，超时后清掉读屏文字',async()=>{
  const h=await screen(2660);h.click('pauseBtn');h.until(2669,true);
  h.elapsed(2599);assert.match(h.ids.toast.textContent,/还剩 1/);
  h.elapsed(1);clean(h);assert.equal(h.state().phase,'play');
});

test('灭蚁 · 开场和等回包时按键不带进首帧，同一动作支持多指和键盘并用',async()=>{
  const h=await screen(),release=h.hold('start');
  h.key('ArrowRight');h.key('Space');h.key('KeyX');h.pad('jump',1);h.key('Space',true);
  assert.equal(h.state().phase,'starting');release();await tick();h.until(1);
  assert.deepEqual(h.masks,[0]);assert.equal(h.ids.pads.className,'on');
  h.key('ArrowRight');h.key('KeyD');h.pad('jump',2);h.pad('jump',3);h.pad('fire',4);h.until(2);
  h.env.fire('keyup',{code:'ArrowRight'});h.pads.jump.releasePointerCapture(2);
  h.until(3);assert.ok(h.pads.jump.classList.contains('down'));
  h.pad('fire',4,'pointercancel');h.until(4);h.pad('jump',3,'pointerup');h.until(5);
  h.env.fire('keyup',{code:'KeyD'});h.until(6);
  assert.deepEqual(h.masks,[0,14,14,6,2,0]);
});

test('灭蚁 · 慢网积满，快捷键也须等保存完；恢复保留已录的 480 帧，旧按键不会继续操作',async()=>{
  const h=await screen(),release=h.hold('input');
  h.click('startBtn');await tick();h.until(478);
  h.key('ArrowRight');h.pad('fire',9);h.until(480);
  assert.equal(h.state().pauseReason,'network');assert.equal(h.ids.pauseBtn.disabled,true);
  clean(h);h.key('KeyP');h.key('Escape');h.key('ArrowLeft');h.pad('jump',1);
  assert.equal(h.state().pauseReason,'network');h.paint();assert.equal(h.state().game.frame,480);
  release();await tick();assert.equal(h.state().phase,'play');
  assert.deepEqual(h.packets.filter(r=>r.action==='input').flatMap(r=>r.inputs),[...Array(478).fill(0),10,10]);
  h.key('ArrowRight',true);h.until(481);assert.equal(h.masks.at(-1),0);
});

test('灭蚁 · 输入回包中断时清复活提示，重试仍用同一张输入单并保持暂停',async()=>{
  const h=await screen(2560);h.lose('input');h.click('pauseBtn');h.until(2679,true);
  assert.match(h.ids.toast.textContent,/还剩 1/);h.key('ArrowRight');h.until(2680,true);
  await tick();assert.equal(h.state().pauseReason,'error');clean(h);
  h.key('KeyP');assert.equal(h.state().phase,'paused');h.click('retryBtn');await tick();
  assert.deepEqual(h.packets[0],h.packets[1]);assert.equal(h.state().pauseReason,'manual');
  h.click('pauseBtn');h.key('ArrowRight',true);h.until(2681);assert.equal(h.masks.at(-1),0);
});

test('灭蚁 · 打开已打完尚未结算的旧局，只显示结算入口，不创建下一局',async()=>{
  const h=await screen(2769);h.paint();
  assert.equal(h.state().phase,'paused');assert.equal(h.ids.pauseBtn.textContent,'结算');
  assert.match(h.ids.serverStatus.textContent,/结算/);assert.doesNotMatch(h.text.join(' '),/再来一局|回到开场/);
  h.key('KeyX');h.pad('jump',5);h.click('pauseBtn');h.click('pauseBtn');await tick();h.paint();
  assert.equal(h.state().phase,'settled');assert.equal(h.state().settled.coins,13);
  assert.deepEqual(h.packets.map(p=>p.action),['settle']);assert.deepEqual(h.masks,[]);clean(h);
});

test('灭蚁 · 终局正好遇到积压上限时，补传后等待结算期间仍不开放暂停和玩法按键',async()=>{
  const h=await screen(2289),release=h.hold('input');
  h.click('pauseBtn');h.until(2769,true);
  assert.equal(h.state().game.mode,'over');assert.equal(h.state().pauseReason,'network');
  release();const paid=h.hold('settle');await tick();h.paint();
  assert.equal(h.state().settled,null);assert.equal(h.ids.pads.className,'');clean(h);
  assert.equal(h.state().phase,'finishing');assert.ok(h.ids.pauseBtn.hidden);
  assert.match(h.ids.serverStatus.textContent,/校验|保存/);
  h.key('KeyP');h.key('Space');h.pad('jump',7);
  assert.equal(h.state().game.frame,2769);clean(h);paid();await tick();
  assert.equal(h.state().phase,'settled');assert.equal(h.state().settled.coins,13);
  assert.equal(h.packets.filter(p=>p.action==='settle').length,1);
});

test('灭蚁 · 末包重试成功自动提交结算，等回执时不再叫玩家继续',async()=>{
  const h=await screen(2760);h.lose('input');h.click('pauseBtn');h.until(2769,true);await tick();
  assert.equal(h.state().pauseReason,'error');assert.equal(h.ids.retryBtn.hidden,false);clean(h);
  assert.equal(h.ids.retryBtn.textContent,'核对结算');assert.equal(h.ids.pauseBtn.hidden,true);
  const release=h.hold('settle');h.click('retryBtn');await tick();
  assert.deepEqual(h.packets[0],h.packets[1]);assert.equal(h.packets.at(-1).action,'settle');
  assert.equal(h.state().phase,'finishing');assert.ok(h.ids.pauseBtn.hidden);
  release();await tick();assert.equal(h.state().settled.coins,13);
  assert.equal(h.packets.filter(p=>p.action==='settle').length,1);
});

test('灭蚁 · 旧局上一帧按着跳和桥，继续后忽略旧连发，新的手指按下仍能入帧',async()=>{
  const h=await screen(1);assert.equal(h.state().phase,'paused');
  h.key('ArrowLeft');h.key('KeyS');h.pad('jump',9);h.paint();assert.equal(h.masks.length,0);
  h.click('pauseBtn');h.key('KeyS',true);h.key('ArrowLeft',true);h.key('Space',true);
  h.until(2);h.pad('right',10);h.pad('jump',11);h.pad('fire',12);h.until(3);
  assert.deepEqual(h.masks,[0,14]);assert.equal(h.state().game.frame,3);
});

async function leaveFrame(h){
  const sent=[];
  h.env.location={origin:'http://127.0.0.1'};
  h.env.parent={postMessage(message,where){sent.push([message.type,where]);}};
  h.click('exitBtn');h.click('exitBtn');await tick();
  return sent;
}

test('小卫士退出 · 先暂停操作，收到放弃回执再关内嵌页，重复点只发一单',async()=>{
  const h=await screen(120),release=h.hold('abandon');
  const sent=await leaveFrame(h);
  assert.equal(h.state().phase,'closed');assert.equal(h.ids.exitBtn.disabled,true);
  assert.equal(h.ids.serverStatus.textContent,'正在退出本局…');
  assert.equal(h.raf.size,0);assert.equal(h.packets.length,1);
  assert.equal(h.packets[0].action,'abandon');assert.deepEqual(sent,[]);
  h.elapsed(1500);assert.deepEqual(sent,[]);
  release();await tick();h.elapsed(5000);clean(h);
  assert.deepEqual(sent,[['box-world-close-game',h.env.location.origin]]);
});

test('小卫士退出 · 回信太慢最多等两秒，迟到的回信不再关窗',async()=>{
  const h=await screen(120),release=h.hold('abandon');
  const sent=await leaveFrame(h);
  h.elapsed(1999);assert.deepEqual(sent,[]);h.elapsed(1);assert.equal(sent.length,1);
  release();await tick();assert.equal(sent.length,1);clean(h);
});

test('小卫士退出 · 断线仍能离开，开场时不发放弃请求',async()=>{
  const h=await screen(120);h.lose('abandon');
  assert.equal((await leaveFrame(h)).length,1);assert.equal(h.packets.length,1);clean(h);
  const idle=await screen();
  assert.equal((await leaveFrame(idle)).length,1);assert.deepEqual(idle.packets,[]);clean(idle);
});
