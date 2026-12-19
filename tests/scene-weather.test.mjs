import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {dom} from './helpers/tower-client-fixture.cjs';
import {serverFixture,noon} from './video-room-fixture.mjs';

const read=name=>readFileSync(new URL('../public/legacy/'+name,import.meta.url),'utf8');
const scenes=read('local-scenes.js'),H=3600000;

function weather(id){
 const {document,Events,Element}=dom(),window=new Events(),timers=new Map();
 let counter=0,elapsed=0;
 const box=document.createElement('div');box.id='mapContainer';document.body.append(box);
 const image=document.createElement('img');image.id='mapPic';box.append(image);
 Element.prototype.appendChild=function(node){this.append(node);return node;};
 const make=document.createElement;
 document.createElement=tag=>{const el=make(tag);el.style.setProperty=(k,v)=>el.style[k]=v;return el;};
 Object.assign(window,{window,document,CustomEvent:class{constructor(type,data){this.type=type;this.detail=data.detail;}},
  dispatchEvent:e=>window.emit(e.type,e),performance:{now:()=>elapsed},
  setTimeout(fn,delay){timers.set(++counter,{fn,delay});return counter;},clearTimeout:key=>timers.delete(key),
  getComputedStyle:()=>({backgroundImage:'none'}),BoxOnline:{ready:true},BoxGame:{moveTo(){}}});
 runInNewContext(scenes,window);
 function load(target){assert.ok(window.BoxScenes.load(target,{immediate:true}));}
 load(id);
 function ready(gameTime,scene=window.BoxScenes.current){
  window.emit('box:room-ready',{detail:{gameTime,server:1,scene}});
 }
 function tick(){
  assert.equal(timers.size,1);
  const [key,{delay,fn}]=[...timers][0];timers.delete(key);
  assert.ok(delay>=1&&delay<=H);
  elapsed+=delay;fn();
 }
 return {ready,tick,load,window,document,timers,box,get fx(){return box.querySelector('#sceneWeather');}};
}

test('客厅和镜像不套用天气；三处奇观随北京时间七点出现，换房未回执前不继承旧房间',()=>{
 for(const [id,kind,label] of [['10','meteor','流星雨'],['coffee','latte','咖啡'],['6','sand','金沙']]){
   const w=weather(id);
   assert.equal(w.fx,null);
   w.ready('invalid');w.ready(noon+7*H,'coffee2');assert.equal(w.timers.size,0);
   w.ready(noon+7*H-10);assert.equal(w.fx,null);
   w.tick();assert.equal(w.fx.dataset.kind,kind);assert.match(w.fx.getAttribute('aria-label'),new RegExp(label));
   assert.ok(w.fx.children.length>2&&w.fx.children.length<=36);
   w.ready(noon+7*H);assert.equal(w.timers.size,1);assert.equal(w.box.querySelectorAll('#sceneWeather').length,1);
   w.tick();assert.equal(w.fx,null);
   w.ready(noon+7*H);w.load('coffee2');assert.equal(w.fx,null);assert.equal(w.timers.size,0);
   w.ready(noon+7*H,id);w.ready(noon+7*H);assert.equal(w.timers.size,0);
   w.load('mirrorWetland');w.ready(noon+7*H);assert.equal(w.fx,null);
 }
});

test('湿地阵雨在同服同刻一致；后台暂停、注销和关闭页面不残留粒子或时钟',()=>{
 const a=weather('7'),b=weather('7');let rain=0;
 for(let minute=0;minute<60;minute++){
   a.ready(noon+minute*60000);b.ready(noon+minute*60000);
   assert.equal(a.fx?.dataset.kind,b.fx?.dataset.kind);
   if(a.fx){assert.equal(a.fx.dataset.kind,'rain');rain++;}
 }
 assert.equal(rain,10);a.ready(noon);a.tick();assert.equal(a.fx.dataset.kind,'rain');
 a.tick();assert.equal(a.fx,null);
 for(const quit of ['box:logout','pagehide']){
   const w=weather('coffee');w.ready(noon+7*H);assert.ok(w.fx);
   w.document.hidden=true;w.document.emit('visibilitychange');assert.equal(w.timers.size,0);
   w.document.hidden=false;w.document.emit('visibilitychange');assert.ok(w.fx);assert.equal(w.timers.size,1);
   w.window.emit(quit);assert.equal(w.fx,null);assert.equal(w.timers.size,0);
   w.document.emit('visibilitychange');assert.equal(w.fx,null);
 }
});

test('有天空的三张场景随晚七点至次日五点自然明暗切换，其他地图不蒙黑',()=>{
 for(const id of ['3','home','gravelDesert']){
   const w=weather(id);w.ready(noon+7*H);
   assert.equal(w.fx.dataset.kind,'night');
   w.ready(noon+17*H-5);w.tick();assert.equal(w.fx,null);
   w.load('1');w.ready(noon+7*H);assert.equal(w.fx,null);assert.equal(w.timers.size,0);
 }
 const css=read('local-game.css');
 assert.match(css,/#sceneWeather\s*\{[^}]*pointer-events:\s*none/);
 assert.match(css,/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*#sceneWeather/);
});

test('上线获得服务端游戏钟，换图重校，不把本地浏览器时间当成活动时间',async t=>{
 const s=await serverFixture(t);
 const a=await s.create('晚霞').connect(),b=await s.create('流萤').connect();
 s.advance(noon+7*H);
 for(const c of [a,b])assert.equal((await c.join('coffee')).gameTime,noon+7*H);
 s.advance(noon+8*H);assert.equal((await a.join('6')).gameTime,noon+8*H);
});

test('路易88按北京时间轮换城西、码头、海滩，另两处寄售箱可用，跨日刷新标签且不重绘整图',()=>{
 const booths=[['3','lu88West'],['matou','lu88Pier'],['beach','lu88Beach']].map(([id,key])=>{
  const w=weather(id),node=w.box.querySelector('#'+key);assert.ok(node,key);
  return {...w,key,node,id};
 });
 const midnight=Date.parse('2026-12-19T00:00:00+08:00');
 const days=new Set();
 for(let day=0;day<3;day++){
  let hosts=0,destination;
  for(const w of booths){
   const time=midnight+(day+1)*24*H-10;
   w.ready(time);
   const trunk=w.node.classList.contains('lu-trunk');
   if(!trunk){days.add(w.id);hosts++;}
   assert.equal(w.node.getAttribute('aria-label'),trunk?'路易88的寄售箱':'路易88');
   assert.equal(w.node.querySelector('.npcSceneName').textContent,trunk?'寄售箱':'路易88');
   destination??=w.node.dataset.destination;assert.equal(w.node.dataset.destination,destination);
   w.tick();assert.equal(w.box.querySelector('#'+w.key),w.node);
   if(!trunk)assert.equal(w.node.getAttribute('aria-label'),'路易88的寄售箱');
  }
  assert.equal(hosts,1);
 }
 assert.equal(days.size,3);
 for(const w of booths){w.load('coffee2');assert.equal(w.timers.size,0);}
});
