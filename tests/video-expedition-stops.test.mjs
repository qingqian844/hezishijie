import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {dom} from './helpers/tower-client-fixture.cjs';
import {expeditionCatalog} from '../server/expedition-catalog.mjs';

const source=readFileSync(new URL('../public/legacy/local-scenes.js',import.meta.url),'utf8');
const catalog=expeditionCatalog();

function world(){
 const {document,Element,Events}=dom(),ctx=new Events(),moves=[],opened=[],exits=[];
 Element.prototype.appendChild=function(child){this.append(child);return child;};
 Element.prototype.prepend=function(child){child.remove();child.parentNode=this;this.children.unshift(child);};
 Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
 document.createElement=tag=>{
  const node=new Element(tag);
  node.style.setProperty=(name,value)=>{node.style[name]=value;};
  return node;
 };
 const get=document.getElementById,root=document.createElement('div'),pic=document.createElement('img');
 root.id='mapContainer';pic.id='mapPic';root.append(pic);document.body.append(root);
 Object.assign(ctx,{window:ctx,document,clearTimeout,getComputedStyle:()=>({backgroundImage:'none'}),
  CustomEvent:class{constructor(type,body){this.type=type;this.detail=body.detail;}},
  dispatchEvent:event=>ctx.emit(event.type,event),
  onSceneExit:(to,{clientX,pageY},node)=>exits.push([to,clientX,pageY,node.id]),
  onSceneHotspot:(id,label,detail)=>opened.push([id,label,detail.scene,detail.expedition]),
  BoxGame:{moveTo:(x,y,now)=>moves.push([x+25,y+65,now])}});
 runInNewContext(source,ctx);
 const api=ctx.BoxScenes;
 return {api,moves,opened,exits,get,load:id=>{
  assert.ok(api.load(id,{immediate:true}));assert.equal(api.current,id);
  assert.equal(pic.alt,api.scenes[id].name);
 }};
}

test('five paired paths walk to the green shell before landing; mirror, map and return destinations remain separate',()=>{
 const {api,load,get,exits,moves,opened}=world();
 for(const [outer,inside] of [['ditch','deepSea'],['square','boxSchool'],['7','illusionSwamp'],['volcano','gravelDesert'],['beach','jurassicForest']]){
  load(outer);
  for(const [origin,to] of [[outer,inside],[inside,outer]]){
   const scene=api.scenes[origin],arrow='trailTo'+to,door=get(arrow);
   assert.ok(door?.isConnected,arrow);
   const mirror=scene.mirrorPortal;
   if(mirror){
    assert.notEqual(arrow,mirror.id);
    get(mirror.id).click();
    assert.equal(exits.at(-1)[0],mirror.target);
   }
   const before=exits.length,trail=scene.ops.find(o=>o.id===arrow).path;
   door.emit('keydown',{key:'Enter',repeat:true});assert.equal(exits.length,before);
   door.emit('keydown',{key:'Enter'});
   assert.deepEqual(exits.at(-1),[to,...trail.foot,arrow]);
   const n=moves.length;load(to);
   assert.equal(moves.length,n+1);
   const target=api.scenes[to].landings[origin];
   assert.deepEqual(moves.at(-1),[...target,true]);
   assert.ok(target[0]>25&&target[0]<1000&&target[1]>225&&target[1]<555);
   assert.equal(door.isConnected,false);door.click();assert.equal(exits.length,before+1);
  }
 }
 assert.deepEqual(opened,[]);
});

test('every visible guard, sign and wreck opens only its own route and is inert once detached',()=>{
 const {api,load,get,opened,exits}=world(),seen=new Set(),markers=new Set(),stale=[];
 for(const [id,name] of Object.entries(catalog.habitats)){
  load(id);
  assert.equal(api.name,name);
  const scene=api.scenes[id],ids=new Set();
  if(id!=='blackHole'){
   assert.equal(api.assetFor(id),'/legacy/world-atlas/assets/scenes/'+id+'.jpg');
   assert.ok(existsSync(new URL('../public'+api.assetFor(id),import.meta.url)));
  }
  for(const op of scene.ops.filter(o=>o.expedition)){
   assert.ok(!ids.has(op.id));ids.add(op.id);
   const row=catalog.areas.find(a=>a.id===op.expedition&&a.scene===id);
   assert.ok(row,op.id);
   const item=get(op.id),kind=op.path.kind;
   assert.equal(item.getAttribute('role'),'button');assert.equal(item.tabIndex,0);
   assert.equal(item.getAttribute('aria-label'),op.label);assert.equal(item.dataset.trail,kind);
   assert.equal(kind==='actor',row.field);
   if(kind==='marker')markers.add(row.id);
   else if(kind==='wreck'){assert.equal(row.id,6);assert.equal(id,'deepSea');}
   const [x,y,w,h]=op.path.rect;
   assert.ok(x>=0&&y>0&&x+w<=1024&&y+h<555);
   item.emit('keydown',{key:' '});assert.deepEqual(opened.at(-1),[op.id,op.label,id,row.id]);
   stale.push(item);seen.add(row.id);
  }
  if(scene.mirrorPortal)assert.ok(get(scene.mirrorPortal.id));
 }
 assert.equal(seen.size,catalog.areas.length);assert.equal(markers.size,14);
 assert.equal(opened.length,stale.length);
 load('ditch');for(const old of stale)old.click();
 assert.equal(opened.length,stale.length);assert.deepEqual(exits,[]);
});

test('all 84 collection portraits and the 12 sentry types resolve to local, self-contained vectors',()=>{
 const stages=catalog.areas.flatMap(row=>row.stages);
 assert.equal(stages.length,96);
 const assets=new Set(stages.map(t=>t.art));assets.add('green-stops');
 for(const art of assets){
  assert.match(art,/^[a-z-]+$/);
  const svg=readFileSync(new URL('../public/legacy/UI/expeditions/'+art+'.svg',import.meta.url),'utf8');
  assert.match(svg,/^<svg[^>]*viewBox=/);assert.match(svg,/<\/svg>\s*$/);
  assert.doesNotMatch(svg,/<(?:script|image|foreignObject)\b|href="(?!#)|\son\w+=/i);
 }
});
