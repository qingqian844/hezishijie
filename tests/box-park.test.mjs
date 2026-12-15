import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {dom} from './helpers/tower-client-fixture.cjs';
import {validateCatalog} from '../public/legacy/world-atlas/catalogue.js';
import * as model from '../public/legacy/canvas/dreamFactory/story.js';
import {paint} from '../public/legacy/canvas/dreamFactory/picture.js';

const file=path=>readFileSync(new URL('../'+path,import.meta.url));
const source=name=>file('public/legacy/canvas/dreamFactory/'+name).toString();
const hash=path=>createHash('sha256').update(file(path)).digest('hex');
test('park guide, snack host and motion picture sets are real local files with catalogue provenance',()=>{
  const raw='public/legacy/world-atlas/catalog.json';
  const catalog=validateCatalog(JSON.parse(file(raw)));
  const provenance=JSON.parse(file('public/legacy/world-atlas/provenance.json'));
  assert.equal(hash(raw),provenance.catalogueSha256);
  assert.equal(catalog.sourceRecordCount,provenance.inventory.appearances);
  assert.equal(catalog.characters.length,provenance.inventory.characterNames);
  for(const entry of provenance.parkAdditions){
    assert.equal(hash(entry.path),entry.sha256);
    assert.equal(catalog.characters.find(c=>c.id===entry.id).variants[0].src,entry.path.slice(6));
  }
  for(const [label,path] of [...model.places,...model.cast]){
    assert.ok(file('public'+path).length>200,label);
  }
  assert.ok(file('public/legacy/map/sea.webp').length>1000);
  assert.match(source('index.html'),/type="module" src="studio.js/);
  const js=source('studio.js')+source('picture.js');
  assert.doesNotMatch(js,/getDisplayMedia|getUserMedia|innerHTML|localStorage|sessionStorage|\/api\/|XMLHttpRequest/);
  assert.deepEqual([...js.matchAll(/fetch\(([^)]+)\)/g)].map(m=>m[1]),["'/legacy/avatar-directions.json'"]);
  assert.match(js,/\.native-avatar-foot-bank'\).setAttribute\('transform','translate\(26.5 56\)'/);
});

test('filmstrip: bounded add, independent captions, reorder, remove and exact end-of-roll selection',()=>{
  const roll=model.album(),first=roll[0];
  assert.deepEqual(model.at(roll,0),{index:0,progress:0});
  assert.deepEqual(model.at(roll,3),{index:1,progress:0});
  assert.deepEqual(model.at(roll,9),{index:2,progress:1});
  assert.deepEqual(model.at(roll,-1),model.at(roll,0));
  assert.deepEqual(model.at(roll,10),model.at(roll,9));
  assert.equal(model.changeRoll(roll,0,'prev'),0);
  assert.equal(model.changeRoll(roll,0,'add'),1);
  assert.notEqual(roll[1],first);assert.equal(roll[1].words,'');
  roll[1].seconds=5;roll[1].words='今晚不见不散';
  assert.equal(model.start(roll),14);
  assert.equal(model.changeRoll(roll,1,'prev'),0);
  assert.equal(model.start(roll,1),5);assert.equal(roll[1],first);
  assert.equal(model.changeRoll(roll,0,'next'),1);assert.equal(roll[0],first);
  for(let i=0;i<10;i++)model.changeRoll(roll,0,'add');
  assert.equal(roll.length,6);assert.equal(model.changeRoll(roll,5,'next'),5);
  for(let i=0;i<10;i++)model.changeRoll(roll,roll.length-1,'remove');
  assert.deepEqual(roll,[first]);assert.equal(model.start(roll),3);
  assert.notEqual(first.words,'今晚不见不散');assert.notEqual(model.album()[0],first);
});

test('cardinal edges, captions, direction and movement stay inside the actual capture canvas',()=>{
  const shot=model.album()[2];
  assert.equal(model.caption('🌟'.repeat(21)),'🌟'.repeat(20));
  assert.equal(model.caption('<em>\n中文</em>'),'<em> 中文</em>');
  const labels=[],images=[];
  const p=new Proxy({drawImage:(img,...a)=>images.push(img.name),measureText:t=>({width:t.length*29}),
    fillText:(...a)=>labels.push(a)}, {get:(t,k)=>t[k]||(()=>{})});
  const canvas={width:960,height:576,getContext:()=>p};
  const bitmap=name=>({name,naturalWidth:1024,naturalHeight:645});
  const art={actors:[bitmap('actor')],back:model.places.map(([name])=>bitmap(name)),sea:bitmap('sea')};
  for(const flip of [true,false])for(const edge of [-1000,4000]){
    shot.flip=flip;model.locate(shot,edge,edge);
    for(const progress of [0,.25,.5,1]){
      const pos=model.pose(shot,progress);
      assert.ok(pos.x>=80&&pos.x<=880&&pos.y>222&&pos.y<=556);
      shot.words=model.caption('一起去探险吧'.repeat(6));paint(canvas,art,shot,progress);
      assert.deepEqual(images.splice(0),['sea','哒哒号','actor']);
      const [text,x,y,w]=labels.pop();assert.equal(text,shot.words);
      assert.ok(x-w/2>=0&&x+w/2<=960&&y>24);
    }
    assert.equal(model.pose(shot,0).x<model.pose(shot,1).x,!flip);
  }
});

// Run the actual editor handlers with deterministic frame times and a canvas-only recorder.
async function studio({support=true}={}){
  const {document,Events}=dom(),frames=new Map(),labels=[],messages=[],released=[],streams=[];
  const window=new Events(),parent={postMessage:(...args)=>messages.push(args)};
  let now=0,serial=0;
  for(const [,tag,id] of source('index.html').matchAll(/<([\w]+) [^>]*?\bid="([a-z]+)"/gi)){
    const node=document.createElement(tag);node.id=id;document.body.append(node);
  }
  const get=document.getElementById,stage=get('stage');
  stage.width=960;stage.height=576;stage.getBoundingClientRect=()=>({left:20,top:10,width:480,height:288});
  class Recorder{
    constructor(stream,{mimeType}){this.stream=stream;this.mimeType=mimeType;}
    static isTypeSupported(s){return /vp8/.test(s);}
    start(){this.state='recording';}
    stop(){this.state='inactive';queueMicrotask(()=>{this.ondataavailable({data:new Blob(['movie'])});this.onstop();});}
  }
  if(support)stage.captureStream=fps=>{
    const stream={fps,n:0,getTracks(){return [{stop:()=>stream.n++}];}};streams.push(stream);return stream;
  };
  const ctx={...model,window,document,parent,location:{origin:'http://localhost'},performance:{now:()=>now},
    artwork:async()=>({back:model.places.map(([,src])=>({src})),actors:model.cast.map(([,src])=>({src}))}),
    paint:(c,_,s,p)=>{if(c===stage)labels.push({...s,p});},Blob,MediaRecorder:Recorder,
    requestAnimationFrame:fn=>{frames.set(++serial,fn);return serial;},cancelAnimationFrame:k=>frames.delete(k),
    URL:{createObjectURL:()=> 'blob:movie',revokeObjectURL:link=>released.push(link)}};
  window.MediaRecorder=Recorder;
  runInNewContext(source('studio.js').replace(/^import .*;$/gm,''),ctx);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(get('tools').disabled,false);assert.equal(get('strip').children.length,4);
  return {document,get,frames,streams,released,messages,last:()=>labels.at(-1),
    tick(ms){now+=ms;for(const [id,fn] of [...frames]){frames.delete(id);fn(now);}}};
}

test('editor handles scaled touch, IME, re-ordering, scrubbing, paused previews, and return without video support',async()=>{
  const {get,last,frames,messages,tick}=await studio({support:false});
  assert.equal(get('record').hidden,true);
  get('strip').children[3].onclick();assert.equal(get('strip').children.length,5);
  get('places').children[2].onclick();get('cast').children[4].onclick();
  get('lengths').children[0].onclick();get('motions').children[2].onclick();
  assert.equal(get('time').max,11);
  const words=get('words'),stage=get('stage');
  words.oncompositionstart();words.value='老朋友'.repeat(8);words.oninput();
  assert.equal(last().words,'');words.oncompositionend();assert.equal(last().words.length,20);
  stage.onpointerdown({button:0,pointerId:1,clientX:280,clientY:239});
  stage.onpointermove({pointerId:2,clientX:30,clientY:3});assert.equal(last().x,520);assert.equal(last().y,458);
  stage.onpointerup({pointerId:1});stage.onkeydown({key:'ArrowLeft',preventDefault(){}});
  assert.equal(last().x,515);assert.equal(last().actor,4);assert.equal(last().place,2);
  get('prev').onclick();assert.equal(get('time').value,0);get('play').onclick();tick(2000);
  assert.equal(last().place,1);get('play').onclick();assert.equal(frames.size,0);
  get('time').value='11';get('time').oninput();assert.match(get('play').textContent,/重播/);
  get('play').onclick();tick(11000);assert.equal(last().p,1);assert.equal(frames.size,0);
  get('leave').onclick();assert.equal(messages[0][0].type,'box-world-close-game');
  assert.equal(messages[0][1],'http://localhost');
});

test('explicit film export stops the canvas stream, discards interrupted takes, and retires stale downloads',async()=>{
  const {document,get,frames,streams,released,tick}=await studio();
  assert.equal(streams.length,0);get('record').onclick();
  assert.equal(streams[0].fps,25);assert.equal(get('tools').disabled,true);
  document.hidden=true;document.emit('visibilitychange');await new Promise(resolve=>setImmediate(resolve));
  assert.equal(frames.size,0);assert.equal(get('download').hidden,true);assert.ok(streams[0].n>0);
  document.hidden=false;get('record').onclick();tick(9000);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(get('download').hidden,false);assert.equal(get('download').download,'白日梦工厂.webm');
  assert.equal(get('tools').disabled,false);assert.ok(streams[1].n>0);
  get('flip').onclick();assert.equal(get('download').hidden,true);assert.deepEqual(released,['blob:movie']);
});
