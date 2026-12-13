'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
class Node{
  constructor(tag='div',classes=''){this.tagName=tag;this.classes=new Set(classes.split(/\s+/).filter(Boolean));this.dataset={};this.style={};this.attributes={};this.children=[];this.parentNode=null;this.connected=false;}
  get className(){return [...this.classes].join(' ');}set className(value){this.classes=new Set(String(value).split(/\s+/).filter(Boolean));}
  get classList(){const node=this;return {contains:name=>node.classes.has(name),add:(...names)=>names.forEach(name=>node.classes.add(name)),remove:(...names)=>names.forEach(name=>node.classes.delete(name)),toggle(name,force){const use=force??!node.classes.has(name);if(use)node.classes.add(name);else node.classes.delete(name);return use;}};}
  get isConnected(){return this.parentNode?this.parentNode.isConnected:this.connected;}
  get firstChild(){return this.children[0]||null;}get lastElementChild(){return this.children.at(-1)||null;}
  get nextSibling(){if(!this.parentNode)return null;return this.parentNode.children[this.parentNode.children.indexOf(this)+1]||null;}
  setAttribute(name,value){value=String(value);if(name==='class')this.className=value;else if(name.startsWith('data-'))this.dataset[name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=value;else this.attributes[name]=value;}
  getAttribute(name){if(name==='class')return this.className;if(name.startsWith('data-'))return this.dataset[name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]??null;return this.attributes[name]??null;}
  removeAttribute(name){if(name==='style')this.style={};else if(name.startsWith('data-'))delete this.dataset[name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())];else delete this.attributes[name];}
  appendChild(child){child.remove();child.parentNode=this;this.children.push(child);return child;}
  insertBefore(child,before){if(!before)return this.appendChild(child);child.remove();const index=this.children.indexOf(before);if(index<0)throw Error('insertBefore target missing');child.parentNode=this;this.children.splice(index,0,child);return child;}
  replaceChildren(...nodes){for(const child of [...this.children])child.remove();nodes.forEach(child=>this.appendChild(child));}
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;this.connected=false;}
  get src(){return this.attributes.src||'';}set src(value){this.attributes.src=String(value);}
  matches(selector){
    if(selector.startsWith('.'))return selector.slice(1).split('.').every(cls=>this.classes.has(cls));
    if(selector.startsWith('#'))return this.getAttribute('id')===selector.slice(1);
    const attribute=selector.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);if(attribute)return attribute[2]===undefined?this.getAttribute(attribute[1])!==null:this.getAttribute(attribute[1])===attribute[2];
    return this.tagName===selector;
  }
  querySelectorAll(selector){
    const choices=selector.split(',').map(value=>value.trim()),out=[];
    const matches=(node,value)=>{const direct=value.split(/\s*>\s*/);if(direct.length===2)return node.matches(direct[1])&&node.parentNode?.matches(direct[0]);const parts=value.split(/\s+/);if(parts.length===1)return node.matches(value);if(!node.matches(parts.pop()))return false;for(let parent=node.parentNode;parent;parent=parent.parentNode)if(parent.matches(parts.join(' ')))return true;return false;};
    const visit=node=>{for(const child of node.children){if(choices.some(choice=>matches(child,choice)))out.push(child);visit(child);}};visit(this);return out;
  }
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  cloneNode(deep=false){const node=new Node(this.tagName,this.className);node.dataset={...this.dataset};node.style={...this.style};node.attributes={...this.attributes};if(deep)this.children.forEach(child=>node.appendChild(child.cloneNode(true)));return node;}
}
function makeFixture(candidate){
  const legacy=path.join(candidate,'public/legacy'),read=name=>fs.readFileSync(path.join(legacy,name),'utf8');
  const docRoot=new Node('html');docRoot.connected=true;const frames=new Map(),poses=new WeakMap();let clock=0,serial=0;
  const doc={readyState:'loading',hidden:false,documentElement:docRoot,querySelector:selector=>docRoot.querySelector(selector),querySelectorAll:selector=>docRoot.querySelectorAll(selector),createElement:tag=>new Node(tag),createElementNS:(_,tag)=>new Node(tag),addEventListener(){},removeEventListener(){}};
  class ImageStub{constructor(){this.complete=false;this.naturalWidth=0;this.naturalHeight=0;}set src(value){const bytes=fs.readFileSync(path.join(legacy,value));this.naturalWidth=bytes.readUInt32BE(16);this.naturalHeight=bytes.readUInt32BE(20);this.complete=true;}}
  const root={document:doc,Image:ImageStub,performance:{now:()=>clock},MutationObserver:class{observe(){}disconnect(){}},requestAnimationFrame(fn){frames.set(++serial,fn);return serial;},cancelAnimationFrame(id){frames.delete(id);},addEventListener(){},removeEventListener(){},fetch:async()=>({ok:true,json:async()=>JSON.parse(read('UI/avatar/native/body-surfaces.json'))}),BoxAvatarActions:{getHeadPose:sprite=>poses.get(sprite)||null}};
  const context={window:root,document:doc,Promise,Date};
  for(const file of ['canvas/mall/cap-packs.js','local-crystal-wearables.js','local-inventory.js'])vm.runInNewContext(read(file),context);
  const source=read('local-avatar-geometry.js').replace('const api={init,','root.__geometryTest={seatMatrix,seatAnchors}; const api={init,');
  vm.runInNewContext(source,context);
  function addSprite(direction=3,id='10106'){
    const sprite=new Node('div','sprite wear spring'),top=sprite.appendChild(new Node('div','moveTop')),hat=top.appendChild(new Node('div','wearBox')),box=top.appendChild(new Node('svg','box')),body=box.appendChild(new Node('g','native-avatar')),foot=top.appendChild(new Node('div','foot'));
    sprite.dataset.dir=String(direction);body.dataset.direction=String(direction);docRoot.appendChild(sprite);root.BoxInventory.applyHat(sprite,id,(3-direction+8)%8);
    return {sprite,top,hat,box,body,foot};
  }
  const ready=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
  return {root,docRoot,frames,poses,addSprite,ready,seat:sprite=>sprite.querySelector('.native-avatar-wear-layer'),
    matrix:sprite=>(sprite.querySelector('.native-avatar-wear-layer').getAttribute('transform').match(/[-+]?\d*\.?\d+(?:e[-+]?\d+)?/gi)||[]).map(Number),
    tick(time){clock=time;const callbacks=[...frames.values()];frames.clear();callbacks.forEach(fn=>fn(time));},destroy:()=>root.BoxAvatarGeometry.destroy()};
}
module.exports={Node,makeFixture};
