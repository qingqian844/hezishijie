import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import * as engine from '../server/antguard-engine.mjs';
import {createAntguardClient} from '../public/legacy/canvas/antguard/antguard-client.mjs';
import {fixture} from './antguard-fixture.mjs';
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function harness(t,{imageFailure=false}={}){
  const x=fixture(t),a=x.user(),session=x.session(a),draws=[],raf=new Map(),storage=new Map(),events=new Map();let rafId=0,profile=x.profile(a);
  const gradient={addColorStop(){}};
  const context=new Proxy({createLinearGradient:()=>gradient,createRadialGradient:()=>gradient,createPattern:()=>null,drawImage(...args){draws.push(args);}}, {get(target,key){return key in target?target[key]:()=>{};},set(target,key,value){target[key]=value;return true;}});
  class Element{
    constructor(id='',key=''){this.id=id;this.key=key;this.className='';this.style={};this.hidden=false;this.listeners=new Map();this.width=1024;this.height=630;this.textContent='';this.disabled=false;this.captured=new Set();}
    get classList(){return {contains:value=>this.className.split(' ').includes(value),add:value=>this.className+=' '+value,remove:value=>this.className=this.className.split(' ').filter(x=>x!==value).join(' ')};}
    addEventListener(event,handler){if(!this.listeners.has(event))this.listeners.set(event,[]);this.listeners.get(event).push(handler);}
    dispatch(event,detail={}){for(const f of this.listeners.get(event)||[])f({preventDefault(){},...detail});}
    getContext(){return context;}getAttribute(name){return name==='data-k'?this.key:null;}setPointerCapture(id){this.captured.add(id);}
  }
  const ids=Object.fromEntries(['stage','cardArt','foes','intro','pads','startBtn','howBtn','howClose','howto','howList','toast','prize','serverStatus','pauseBtn','retryBtn','exitBtn'].map(id=>[id,new Element(id)]));
  const pads=['left','right','jump','fire'].map(key=>new Element('',key));
  const document={readyState:'complete',hidden:false,getElementById:id=>ids[id],querySelectorAll:()=>pads,createElement:()=>new Element(),addEventListener(event,fn){events.set('document:'+event,fn);}};
  const box={document,console,structuredClone,Math,Date,navigator:{maxTouchPoints:2},crypto:globalThis.crypto,devicePixelRatio:1,matchMedia:()=>({matches:true}),
    RULE:engine.ANTGUARD_RULES,...engine,createAntguardClient,
    localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,v)=>storage.set(key,v)},
    Image:class{constructor(){this.width=105;this.height=78;}set src(value){this.url=value;queueMicrotask(()=>imageFailure?this.onerror?.():this.onload?.());}},
    setTimeout,clearTimeout,requestAnimationFrame:fn=>{raf.set(++rafId,fn);return rafId;},cancelAnimationFrame:id=>raf.delete(id),location:{origin:'http://isolated.invalid'},
    addEventListener(event,fn){events.set(event,fn);},removeEventListener(){},
    BoxAPI:{getProfile:()=>profile,adopt:p=>profile=p,request:async(path,options={})=>path==='/api/antguard'?x.store.getAntguard(a,session):x.store.antguardAction(a,options.body,session)},
    fetch:async(path,options)=>{const value=x.store.antguardAction(a,JSON.parse(options.body),session);return {ok:true,json:async()=>value};}
  };
  box.window=box;box.parent=box;box.RULE=engine.ANTGUARD_RULES;box.PHYS=engine.PHYS;box.ITEM_SCORE=engine.ITEM_SCORE;box.ITEM_NAME=engine.ITEM_NAME;box.LEVELS=engine.LEVELS;box.ENEMY=engine.ENEMY;box.rng=engine.rng;box.settle=engine.settle;
  const source=readFileSync(new URL('../public/legacy/canvas/antguard/antguard.js',import.meta.url),'utf8').replace(/^import .*;\r?$/gm,'');vm.runInNewContext(source,box);
  let ts=0;
  function frame(){x.advance(17);ts+=17;const callbacks=[...raf.values()];raf.clear();for(const callback of callbacks)callback(ts);}
  return {...x,a,box,ids,pads,events,draws,raf,frame};
}

test('actual source renderer boots, loads original hero pieces, responds to keyboard/touch and pauses on blur',async t=>{
  const h=harness(t);await tick();assert.equal(h.ids.startBtn.disabled,false);h.ids.startBtn.dispatch('click');await tick();assert.equal(h.box.AG.state().phase,'play');
  h.events.get('keydown')({code:'ArrowRight',preventDefault(){}});for(let n=0;n<20;n++)h.frame();assert.ok(h.box.AG.state().game.player.vx>0);assert.ok(h.draws.length>0);
  const frame=h.box.AG.state().game.frame;h.events.get('blur')();for(let n=0;n<15;n++)h.frame();assert.equal(h.box.AG.state().game.frame,frame);assert.equal(h.box.AG.state().pauseReason,'blur');
  h.ids.pauseBtn.dispatch('click');assert.equal(h.box.AG.state().phase,'play');h.pads[0].dispatch('pointerdown',{pointerId:71});h.pads[2].dispatch('pointerdown',{pointerId:72});assert.ok(h.pads[0].captured.has(71));assert.ok(h.pads[2].captured.has(72));
  for(let n=0;n<15;n++)h.frame();assert.ok(h.box.AG.state().game.player.vx<0);h.pads[0].dispatch('pointercancel',{pointerId:71});h.pads[2].dispatch('lostpointercapture',{pointerId:72});
  h.ids.exitBtn.dispatch('click');await tick();assert.equal(h.box.AG.state().phase,'closed');assert.equal(h.raf.size,0);assert.equal(h.profile(h.a).coins,3000);
});

test('missing hero image blocks starting instead of running with an invisible actor',async t=>{
  const h=harness(t,{imageFailure:true});await tick();assert.equal(h.ids.startBtn.disabled,true);h.ids.startBtn.dispatch('click');await tick();assert.equal(h.one('SELECT count(*) n FROM antguard_runs').n,0);assert.match(h.ids.serverStatus.textContent,/素材加载失败/);h.ids.exitBtn.dispatch('click');
});
