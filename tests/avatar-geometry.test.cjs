const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');
const publicRoot=path.join(__dirname,'../public/legacy');
// Keep independent contour/PNG seat checks in the standard fidelity command
// without altering runtime package metadata for this frontend-only release.
require('./hat-seat-regression.test.cjs');
const script=fs.readFileSync(path.join(publicRoot,'local-avatar-geometry.js'),'utf8');
class Node{
  constructor(cls='',tag='div'){this.tagName=tag;this.classes=new Set(cls.split(/\s+/).filter(Boolean));this.dataset={};this.children=[];this.parent=null;this._connected=true;this.style={};this.attributes={};this.html='';this.handlers=new Map();this.complete=true;this.naturalWidth=232;this.classList={contains:v=>this.classes.has(v),add:(...v)=>v.forEach(n=>this.classes.add(n)),remove:(...v)=>v.forEach(n=>this.classes.delete(n)),toggle:(v,on)=>on?this.classes.add(v):this.classes.delete(v)};}
  get parentNode(){return this.parent;}
  get firstChild(){return this.children[0]||null;}
  get lastElementChild(){return this.children.at(-1)||null;}
  get nextSibling(){return this.parent?.children[this.parent.children.indexOf(this)+1]||null;}
  insertBefore(node,ref){node.remove();node.parent=this;node.isConnected=true;this.children.splice(this.children.indexOf(ref),0,node);return node;}
  get isConnected(){return this._connected&&(!this.parent||this.parent.isConnected);}
  set isConnected(value){this._connected=value;}
  setAttribute(name,value){this.attributes[name]=String(value);if(name==='class')this.classes=new Set(value.split(/\s+/));}
  getAttribute(name){return this.attributes[name]??null;}
  removeAttribute(name){delete this.attributes[name];if(name==='style')this.style={};}
  set src(value){this.attributes.src=value;}
  replaceChildren(...nodes){[...this.children].forEach(node=>node.remove());nodes.forEach(node=>this.appendChild(node));}
  appendChild(node){node.remove();node.parent=this;node.isConnected=true;this.children.push(node);return node;}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);this.parent=null;this.isConnected=false;}
  addEventListener(name,fn){const list=this.handlers.get(name)||new Set();list.add(fn);this.handlers.set(name,list);}
  removeEventListener(name,fn){this.handlers.get(name)?.delete(fn);}
  load(width=232){this.complete=true;this.naturalWidth=width;this.onload?.();[...(this.handlers.get('load')||[])].forEach(fn=>fn());}
  cloneNode(deep){const node=new Node([...this.classes].join(' '),this.tagName);node.dataset={...this.dataset};node.style={...this.style};node.attributes={...this.attributes};node.html=this.html;node.complete=this.complete;node.naturalWidth=this.naturalWidth;if(deep)this.children.forEach(c=>node.appendChild(c.cloneNode(true)));return node;}
  get innerHTML(){return this.html;}
  set innerHTML(value){this.html=value;this.children=[];if(value.startsWith('<g class="native-avatar"'))this.appendChild(new Node('native-avatar'));}
  querySelector(selector){
    if(selector.includes(','))return selector.split(',').map(s=>this.querySelector(s)).find(Boolean)||null;
    if(selector.includes(' > ')){
      const [parent,child]=selector.split(' > ');
      return this.querySelector(parent)?.children.find(el=>el.classes.has(child.slice(1)))||null;
    }
    if(selector.startsWith('#'))return this.children.find(el=>el.attributes.id===selector.slice(1))||null;
    if(selector.includes(' ')){const [head,...rest]=selector.split(' ');return this.querySelector(head)?.querySelector(rest.join(' '))||null;}
    const cls=selector.startsWith('.')?selector.slice(1):selector;
    for(const c of this.children){if(selector.startsWith('.')?c.classes.has(cls):c.tagName===cls)return c;const deep=c.querySelector(selector);if(deep)return deep;}return null;
  }
  querySelectorAll(selector){if(selector.includes(','))return selector.split(',').flatMap(s=>this.querySelectorAll(s));const cls=selector.slice(1),found=[];for(const c of this.children){if(c.classes.has(cls))found.push(c);found.push(...c.querySelectorAll(selector));}return found;}
}
function sprite(dir=4){
  const el=new Node('sprite spring');el.dataset.dir=String(dir);
  const hat=el.appendChild(new Node('wearBox'));
  const box=el.appendChild(new Node('box','svg')),body=box.appendChild(new Node('native-avatar'));
  box.setAttribute('viewBox','0 0 53 53');
  body.dataset.direction=String(dir);body.style.fill='rgba(173,216,230,.4)';
  const bank=box.appendChild(new Node('native-avatar-foot-bank'));bank.html='<g class="native-avatar-idle"></g><g class="native-avatar-walk-frame" data-index="0"></g>';
  const foot=el.appendChild(new Node('foot'));return{el,box,body,bank,foot,hat};
}
function fixture(initial=[],withInventory=false){
  let time=0,next=0;const frames=new Map(),events=new Map();
  const document={readyState:'complete',hidden:false,documentElement:new Node(),querySelector:()=>null,querySelectorAll:s=>s==='.sprite'?initial.filter(s=>s.el.isConnected).map(s=>s.el):[],createElement:tag=>new Node('',tag),createElementNS:(_,tag)=>new Node('',tag),addEventListener:(n,f)=>events.set(n,f),removeEventListener:n=>events.delete(n)};
  class Observer{constructor(fn){this.fn=fn;Observer.current=this;}observe(target,options){this.options=options;}disconnect(){this.disconnected=true;}}
  const root={document,performance:{now:()=>time},MutationObserver:Observer,requestAnimationFrame:fn=>{frames.set(++next,fn);return next;},cancelAnimationFrame:id=>frames.delete(id),addEventListener:(n,f)=>events.set(n,f),removeEventListener:n=>events.delete(n)};
  const requested=[];
  root.Image=class extends Node{constructor(){super('','img');requested.push(this);if(root.delayImage){this.complete=false;this.naturalWidth=0;}}};
  root.requested=requested;
  root.fetch=async url=>({ok:true,json:async()=>JSON.parse(fs.readFileSync(path.join(publicRoot,url.replace('/legacy/','')),'utf8'))});
  if(withInventory){
    vm.runInNewContext(fs.readFileSync(path.join(publicRoot,'canvas/mall/cap-packs.js'),'utf8'),{window:root});
    vm.runInNewContext(fs.readFileSync(path.join(publicRoot,'local-inventory.js'),'utf8'),{window:root,document,Promise,console});
  }
  vm.runInNewContext(script,{window:root,Date});
  return{root,api:root.BoxAvatarGeometry,document,initial,frames,events,observer:()=>Observer.current,setTime:n=>time=n,tick(n){time=n;const scheduled=[...frames.values()];frames.clear();scheduled.forEach(fn=>fn(time));},mutate(){Observer.current.fn([]);}};
}
function footBody(s){return s.foot.querySelector('.native-avatar');}
test('all eight directions contain complete native standing and 17 source body/foot frames, without a fitted lid',()=>{
  const dirs=JSON.parse(fs.readFileSync(path.join(publicRoot,'avatar-directions.json'),'utf8'));
  const provenance=JSON.parse(fs.readFileSync(path.join(publicRoot,'UI/avatar/native/provenance.json'),'utf8'));
  assert.equal(dirs.length,8);assert.equal(provenance.directions.length,8);
  for(let dir=0;dir<8;dir++){
    assert.match(dirs[dir],new RegExp('data-direction="'+dir+'"'));assert.equal((dirs[dir].match(/native-avatar-walk-frame/g)||[]).length,34);
    assert.equal((dirs[dir].match(/native-avatar-idle/g)||[]).length,2);assert.doesNotMatch(dirs[dir],/spriteLid|spriteMouth/);
    for(const layer of Object.values(provenance.directions[dir].layers))assert.equal(layer.walkFrames,17);
  }
  const source=path.resolve(__dirname,'../../original-flash-assets/source/avatar.swf');
  assert.match(provenance.sourceSHA256,/^[a-f0-9]{64}$/);
  if(fs.existsSync(source))assert.equal(provenance.sourceSHA256,crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex'));
  // A small unchanged native vector fixture lets delivery tests run without
  // requiring the entire separately delivered Flash-source audit directory.
  const shape=fs.readFileSync(path.join(__dirname,'fixtures/avatar/source-shape873.svg'),'utf8');
  const paths=[...shape.matchAll(/<path d="([^"]+)"/g)].map(m=>m[1]);
  assert.ok(paths.length>=4);for(const nativePath of paths)assert.ok(dirs[4].includes('d="'+nativePath+'"'),'full dir4 authored contour/shading retained');
});
test('standing copies one registered native foot layer and keeps actual glass tint untouched',()=>{
  const s=sprite(),f=fixture([s]);assert.equal(s.el.dataset.nativeGeometry,'true');assert.equal(s.el.dataset.nativeFoot,'true');
  assert.equal(s.body.dataset.motion,'idle');assert.equal(footBody(s).dataset.motion,'idle');assert.equal(f.frames.size,0);
  assert.equal(s.body.style.fill,'rgba(173,216,230,.4)');for(let i=0;i<10;i++)f.api.refresh();assert.equal(s.foot.children.length,1);
});
test('source body and spring foot always use the same actual frame, then reset to standing on stop',()=>{
  const s=sprite(),f=fixture([s]);s.el.classList.add('walkani');f.mutate();assert.equal(s.body.dataset.frame,'0');assert.equal(f.frames.size,1);
  f.tick(40);assert.equal(s.body.dataset.frame,'1');assert.equal(footBody(s).dataset.frame,'1');
  f.tick(160);assert.equal(s.body.dataset.frame,'4');assert.equal(footBody(s).dataset.frame,'4');
  s.el.classList.remove('walkani');f.mutate();assert.equal(s.body.dataset.motion,'idle');assert.equal(footBody(s).dataset.motion,'idle');
  f.tick(200);assert.equal(f.frames.size,0);
});
test('turning while already walking replaces native vectors but preserves the ongoing spring phase',()=>{
  const s=sprite(),f=fixture([s]);s.el.classList.add('walkani');f.mutate();f.tick(120);assert.equal(s.body.dataset.frame,'3');
  const oldFooter=s.foot.children[0];s.body.remove();s.bank.remove();s.body=s.box.appendChild(new Node('native-avatar'));s.body.dataset.direction='2';s.bank=s.box.appendChild(new Node('native-avatar-foot-bank'));s.bank.html='<g class="native-avatar-idle"></g>';s.el.dataset.dir='2';f.mutate();
  assert.equal(s.body.dataset.frame,'3');assert.equal(footBody(s).dataset.frame,'3');assert.equal(s.foot.children.length,1);assert.equal(oldFooter.isConnected,false);
  f.tick(160);assert.equal(s.body.dataset.frame,'4');
});
test('native dance wins over walking, and stopping or cancelling the dance reveals current standing vectors',()=>{
  const s=sprite(),f=fixture([s]);s.el.classList.add('walkani');f.mutate();f.tick(120);
  s.el.classList.add('dancing');f.mutate();assert.equal(s.body.dataset.motion,'idle');assert.equal(footBody(s).dataset.motion,'idle');
  s.el.classList.remove('walkani','dancing');f.mutate();assert.equal(s.body.dataset.motion,'idle');f.tick(160);assert.equal(f.frames.size,0);
});
test('remote removal clears its footer and RAF, and a new remote has independent phase',()=>{
  const a=sprite(),f=fixture([a]);a.el.classList.add('walkani');f.mutate();f.tick(120);a.el.isConnected=false;f.mutate();assert.equal(a.foot.children.length,0);
  f.tick(160);assert.equal(f.frames.size,0);const b=sprite(7);f.initial.push(b);b.el.classList.add('walkani');f.mutate();assert.equal(b.body.dataset.frame,'0');f.tick(200);assert.equal(b.body.dataset.frame,'1');
});
test('a realtime clone replaces the copied footer and never displays duplicate native spring layers',()=>{
  const s=sprite();const copied=s.foot.appendChild(new Node('native-avatar-foot-layer'));copied.appendChild(new Node('native-avatar'));
  const f=fixture([s]);assert.equal(copied.isConnected,false);assert.equal(s.foot.children.length,1);assert.equal(footBody(s).dataset.motion,'idle');
  f.mutate();assert.equal(s.foot.children.length,1);
});
test('hat body and foot visibility are not rewritten, and the old foot fallback can be explicitly selected',()=>{
  const s=sprite();s.box.style.visibility='hidden';s.foot.style.display='none';const f=fixture([s]);
  assert.equal(s.box.style.visibility,'hidden');assert.equal(s.foot.style.display,'none');f.api.setNativeFoot(false);assert.equal(s.el.dataset.nativeFoot,'false');assert.equal(s.foot.style.display,'none');
  f.api.setNativeFoot(true);assert.equal(s.el.dataset.nativeFoot,'true');assert.equal(s.box.style.visibility,'hidden');
});
test('pagehide/destroy removes listeners, observer, footer and active RAF; re-init remains possible',()=>{
  const s=sprite(),f=fixture([s]);s.el.classList.add('walkani');f.mutate();assert.equal(f.frames.size,1);f.events.get('pagehide')();
  assert.equal(f.frames.size,0);assert.equal(f.observer().disconnected,true);assert.equal(s.foot.children.length,0);assert.equal(s.el.dataset.nativeGeometry,undefined);assert.equal(f.events.size,0);
  f.api.init();assert.equal(s.foot.children.length,1);assert.equal(s.body.dataset.frame,'0');
});


function seat(s){return s.box.querySelector('.native-avatar-wear-layer');}
function seatImage(s){return seat(s)?.querySelector('image');}
test('堂员头巾 · 七色跟随实际渲染的原生头巾图层，换回白巾无残色',()=>{
  const s=sprite(3),f=fixture([s],true),styles=new Set();
  for(const id of ['10199','10200','10201','10202','10203','10204','10205','scarfw']){
    const cfg=f.root.BoxInventory.applyHat(s.el,id,0);f.mutate();
    const img=seatImage(s);
    assert.equal(seat(s).getAttribute('data-local-hat'),id);
    const colour=img.getAttribute('filter')||'';
    const tint=s.box.querySelector('filter');
    if(id==='scarfw')assert.ok(!tint);
    else{
      assert.equal(colour,'url(#'+tint.getAttribute('id')+')');
      const weights=tint.firstChild.getAttribute('values').split(' ').map(Number);
      assert.deepEqual([weights[0],weights[6],weights[12]].map(v=>Math.round(v*255)),Array.from(cfg.scarfRGB));
      assert.equal(weights[18],1);
    }
    assert.equal(Boolean(colour),id!=='scarfw');
    styles.add(tint?.firstChild.getAttribute('values')||'');
    assert.ok(!s.body.style.filter);
    s.el.classList.add('walkani');f.mutate();
    assert.equal(seatImage(s).getAttribute('filter')||'',colour);
    s.el.classList.remove('walkani');f.mutate();
  }
  assert.equal(styles.size,8);
});
function matrix(s){return seat(s).getAttribute('transform').match(/[-+]?\d*\.?\d+(?:e[-+]?\d+)?/gi).map(Number);}
function cloneSprite(s){const el=s.el.cloneNode(true);return {el,box:el.querySelector('.box'),body:el.querySelector('.native-avatar'),bank:el.querySelector('.native-avatar-foot-bank'),hat:el.querySelector('.wearBox'),foot:el.querySelector('.foot')};}

test('three registered hats share the actual 53px SVG and native seventeen-frame clock while fallback remains still',()=>{
  for(const id of ['10118','10050','10022'])for(let direction=0;direction<8;direction++){
    const s=sprite(direction),f=fixture([s],true),wear=(3-direction+8)%8;
    const cfg=f.root.BoxInventory.applyHat(s.el,id,wear);f.mutate();
    const fallback=s.hat.children[0],g=seat(s),image=seatImage(s),placement=[s.hat.style.width,s.hat.style.marginTop,s.hat.style.marginLeft];
    assert.equal(g.parentNode,s.box);assert.equal(s.box.getAttribute('viewBox'),'0 0 53 53');assert.equal(g.tagName,'g');assert.equal(image.tagName,'image');assert.equal(image.getAttribute('href'),cfg.src);
    assert.equal(s.hat.dataset.seatMounted,'true');assert.equal(s.hat.style.transform,'scale(1)');assert.deepEqual(matrix(s),[1,0,0,1,0,0]);
    assert.ok(f.observer().options.attributeFilter.includes('data-local-hat'));
    s.el.classList.add('walkani');f.mutate();const transforms=new Set();
    for(let index=0;index<17;index++){
      f.tick(index*40);assert.equal(s.body.dataset.frame,String(index));assert.equal(footBody(s).dataset.frame,String(index));assert.equal(g.getAttribute('data-head-frame'),'walk:'+index);assert.equal(s.hat.dataset.frame,String(index));
      assert.equal(s.hat.dataset.motion,'walk');assert.equal(s.hat.dataset.nativeHat,'true');assert.equal(s.hat.dataset.seatMounted,'true');assert.equal(s.hat.style.transform,'scale(1)');
      const values=matrix(s);assert.equal(values.length,6);assert.ok(values.every(Number.isFinite));assert.ok(values[0]*values[3]-values[1]*values[2]>.1,'native attachment stays oriented and nondegenerate through tilt');transforms.add(g.getAttribute('transform'));
      assert.deepEqual([s.hat.style.width,s.hat.style.marginTop,s.hat.style.marginLeft],placement);assert.equal(s.hat.children[0],fallback);assert.equal(seatImage(s),image);assert.equal(image.getAttribute('href'),cfg.src);assert.equal(s.box.querySelectorAll('.native-avatar-wear-layer').length,1);
    }
    assert.ok(transforms.size>8,'body scale and position both vary through real source frames');f.tick(680);assert.equal(g.getAttribute('data-head-frame'),'walk:0');
    s.el.classList.remove('walkani');f.mutate();assert.equal(g.getAttribute('data-head-frame'),'idle');assert.deepEqual(matrix(s),[1,0,0,1,0,0]);f.tick(720);assert.equal(f.frames.size,0);assert.equal(s.box.style.visibility,'');assert.equal(s.foot.style.display,'');
  }
});

test('snow rabbit preserves all eight source PNGs and mirrors while seat-fit uses their actual image aspect',()=>{
  const names=['s','se','e','ne','n','nw','w','sw'],mirrors=[false,true,true,true,false,false,false,false],hashes=[];
  for(let wear=0;wear<8;wear++){
    const s=sprite((3-wear+8)%8),f=fixture([s],true),cfg=f.root.BoxInventory.applyHat(s.el,'10022',wear);f.mutate();
    const bytes=fs.readFileSync(path.join(publicRoot,cfg.src)),width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20),image=seatImage(s);
    assert.equal(cfg.src,'canvas/mall/assets/wear/custom/10022/'+names[wear]+'.png');assert.equal(cfg.mirror,mirrors[wear]);assert.equal(cfg.seatFit,true);assert.equal(cfg.showBody,true);assert.equal(cfg.showFoot,true);assert.equal(cfg.paddingBottom,0);assert.equal(cfg.scale,1);assert.ok(Math.abs(cfg.height-cfg.width*height/width)<0.00001);
    assert.deepEqual([image.getAttribute('x'),image.getAttribute('y'),image.getAttribute('width'),image.getAttribute('height')],[cfg.left,cfg.top,cfg.width,cfg.height].map(String));assert.equal(image.getAttribute('preserveAspectRatio'),'none');
    assert.equal(image.parentNode.getAttribute('transform')||'',cfg.mirror?'translate('+(2*cfg.left+cfg.width)+' 0) scale(-1 1)':'');assert.equal(s.hat.children[0].style.transform,cfg.mirror?'scaleX(-1)':'');
    hashes.push(crypto.createHash('sha256').update(bytes).digest('hex'));assert.equal(f.root.CAP_PACKS['10022'].walker,true);
  }
  assert.equal(new Set(hashes).size,5);assert.equal(hashes[1],hashes[7]);assert.equal(hashes[2],hashes[6]);assert.equal(hashes[3],hashes[5]);
});

test('owner and remote seats preserve native phase across actual SVG replacement and source direction changes',()=>{
  const a=sprite(3),b=sprite(5);a.el.id='move';b.el.classList.add('remote-avatar');const f=fixture([a,b],true);
  f.root.BoxInventory.applyHat(a.el,'10022',0);f.root.BoxInventory.applyHat(b.el,'10022',6);a.el.classList.add('walkani');f.mutate();f.tick(40);assert.notDeepEqual(matrix(a),[1,0,0,1,0,0]);assert.equal(seat(b).getAttribute('data-head-frame'),'idle');
  f.tick(120);const oldSeat=seat(a),oldBox=a.box;a.box.remove();a.box=a.el.appendChild(new Node('box','svg'));a.body=a.box.appendChild(new Node('native-avatar'));a.body.dataset.direction='7';a.bank=a.box.appendChild(new Node('native-avatar-foot-bank'));a.bank.html='<g class="native-avatar-idle"></g>';a.el.dataset.dir='7';
  f.root.BoxInventory.applyHat(a.el,'10022',4);b.el.classList.add('walkani');f.mutate();assert.equal(oldSeat.isConnected,false);assert.equal(oldBox.querySelectorAll('.native-avatar-wear-layer').length,0);assert.notEqual(seat(a),oldSeat);
  assert.equal(a.body.dataset.frame,'3');assert.equal(seat(a).getAttribute('data-head-frame'),'walk:3');assert.equal(footBody(a).dataset.frame,'3');assert.equal(seatImage(a).getAttribute('href'),'canvas/mall/assets/wear/custom/10022/n.png');assert.equal(seat(b).getAttribute('data-head-frame'),'walk:0');
  f.tick(160);assert.equal(seat(a).getAttribute('data-head-frame'),'walk:4');assert.equal(seat(b).getAttribute('data-head-frame'),'walk:1');assert.notEqual(seat(a).getAttribute('transform'),seat(b).getAttribute('transform'));
  a.el.classList.remove('walkani');b.el.classList.remove('walkani');f.mutate();assert.deepEqual(matrix(a),[1,0,0,1,0,0]);assert.deepEqual(matrix(b),[1,0,0,1,0,0]);f.tick(200);assert.equal(f.frames.size,0);a.el.classList.add('walkani');f.mutate();assert.equal(seat(a).getAttribute('data-head-frame'),'walk:0');
});

test('a hat follows the real sit, dance and greeting frames, never replacing the fallback or action foot',()=>{
  const s=sprite(3),f=fixture([s],true);
  f.root.BoxInventory.applyHat(s.el,'10022',0);f.mutate();
  const g=seat(s),fallback=s.hat.children[0];
  const poses=JSON.parse(fs.readFileSync(path.join(publicRoot,'UI/avatar/native/action-poses.json')));
  const foot=s.el.appendChild(new Node('native-action-image','img'));foot.src='original-action.gif';
  for(const [name,kind] of [['dancing','dance'],['sitting','sit'],['greeting','greet']]){
    s.el.classList.add(name);
    const action=s.box.appendChild(new Node(kind==='sit'?'native-sit-body-animation':'native-action-body-animation','svg'));
    const frames=kind==='sit'?poses.sit[3].anchors.map((anchors,i)=>({anchors,bodyClip:poses.sit[3].bodyClips[i]})):poses.actions[kind].frames;
    const transforms=new Set();
    frames.forEach(({anchors,bodyClip},frameIndex)=>{
      f.root.BoxAvatarActions={getHeadPose:()=>({kind,direction:3,frameIndex,anchors,bodyClip})};
      f.mutate();
      assert.equal(s.hat.dataset.seatMounted,'true');assert.equal(s.hat.children[0],fallback);
      assert.equal(g.getAttribute('data-head-frame'),kind+':'+frameIndex);
      assert.equal(g,s.box.lastElementChild);assert.ok(action.getAttribute('clip-path'));
      assert.equal(foot.getAttribute('src'),'original-action.gif');
      transforms.add(g.getAttribute('transform'));
    });
    assert.ok(transforms.size>1,kind);
    s.el.classList.remove(name);action.remove();delete f.root.BoxAvatarActions;f.mutate();
    assert.equal(g.getAttribute('data-head-frame'),'idle');
    assert.deepEqual(matrix(s),[1,0,0,1,0,0]);
  }
});

test('real deep clones replace copied SVG seats without sharing owner registration or duplicating image downloads',()=>{
  const a=sprite(3),f=fixture([a],true);f.root.BoxInventory.applyHat(a.el,'10050',0);a.el.classList.add('walkani');f.mutate();f.tick(120);const b=cloneSprite(a),copied=seat(b),owner=seat(a);b.el.classList.add('remote-avatar');b.el.classList.remove('walkani');f.initial.push(b);f.mutate();
  assert.equal(copied.isConnected,false);assert.notEqual(seat(b),copied);assert.notEqual(seat(b),owner);assert.equal(b.box.querySelectorAll('.native-avatar-wear-layer').length,1);assert.deepEqual(matrix(b),[1,0,0,1,0,0]);assert.equal(owner.getAttribute('data-head-frame'),'walk:3');assert.equal(f.root.requested.length,1);
  for(let i=0;i<10;i++)f.api.init();assert.equal(b.box.querySelectorAll('.native-avatar-wear-layer').length,1);assert.equal(f.root.requested.length,1);b.el.isConnected=false;f.mutate();assert.equal(b.box.querySelectorAll('.native-avatar-wear-layer').length,0);assert.equal(b.hat.dataset.seatMounted,undefined);assert.equal(b.hat.children[0].handlers.size,0);assert.equal(seat(a),owner);
});

test('hat switches remove only owned SVG layers and preserve original cap, vehicle, body and foot contracts',()=>{
  const s=sprite(3),f=fixture([s],true);f.root.BoxInventory.applyHat(s.el,'10118',0);s.el.classList.add('walkani');f.mutate();f.tick(120);
  for(const [id,parts,body,foot] of [['airballon',2,'','none'],['40034',0,'hidden','none'],['10114',1,'',''],['10040',0,'','none'],['f6',0,'hidden','none']]){
    const prev=s.box.querySelectorAll('.native-avatar-wear-layer');
    f.root.BoxInventory.applyHat(s.el,id,0);f.mutate();
    for(const node of prev)assert.equal(node.isConnected,false);
    assert.equal(s.box.querySelectorAll('.native-avatar-wear-layer').length,parts,id);
    assert.equal(s.hat.dataset.seatMounted,parts?'true':undefined);
    assert.equal(s.hat.dataset.nativeHat,parts?'true':undefined);
    assert.equal(s.hat.style.transform,'scale(1)');
    assert.equal(s.box.style.visibility,body);assert.equal(s.foot.style.display,foot);
    assert.equal(s.body.parentNode,s.box);
    if(parts===2){
      assert.equal(s.box.firstChild.nextSibling,s.body);
      assert.equal(s.box.lastElementChild.getAttribute('data-seat-fit'),'cabin');
    }
  }
  f.root.BoxInventory.applyHat(s.el,'10022',0);f.mutate();assert.ok(seat(s));const image=s.hat.children[0];f.root.BoxInventory.applyHat(s.el,'default',0);f.mutate();assert.equal(seat(s),null);assert.equal(s.hat.children.length,0);assert.equal(s.hat.dataset.nativeHat,undefined);assert.equal(image.handlers.size,0);
});

test('unloaded or failed images keep the fallback and mounting waits for the actual load event',()=>{
  const s=sprite(3),f=fixture([s],true);f.root.delayImage=true;
  f.root.BoxInventory.applyHat(s.el,'10022',0);f.mutate();
  const [image]=f.root.requested;
  assert.equal(s.hat.dataset.seatMounted,undefined);assert.equal(seat(s),null);
  image.load(0);assert.equal(s.hat.dataset.seatMounted,undefined);
  image.load();assert.equal(s.hat.dataset.seatMounted,'true');assert.ok(seat(s));
  f.root.BoxInventory.applyHat(s.el,'10050',0);f.mutate();
  assert.equal(s.hat.dataset.seatMounted,undefined);assert.equal(seatImage(s),undefined);
  image.load();assert.equal(seat(s),null,'stale load cannot display another hat');
  f.root.requested[1].load(590);assert.equal(s.hat.dataset.seatMounted,'true');
  assert.equal(seatImage(s).getAttribute('href'),'assets/wear/10050.png');
});

test('pagehide and missing body clear SVG seats, copied flags, load listeners and RAF without late revival',()=>{
  const s=sprite(3),f=fixture([s],true);f.root.BoxInventory.applyHat(s.el,'10050',0);s.el.classList.add('walkani');f.mutate();const [image]=f.root.requested;assert.ok(seat(s));f.events.get('pagehide')();assert.equal(seat(s),null);assert.equal(s.hat.dataset.nativeHat,undefined);assert.equal(s.hat.dataset.seatMounted,undefined);assert.equal(image.handlers.size,0);assert.equal(f.frames.size,0);image.load();assert.equal(seat(s),null);
  f.api.init();assert.ok(seat(s));s.body.remove();f.mutate();assert.equal(seat(s),null);assert.equal(image.handlers.size,0);assert.equal(s.hat.style.transform,'scale(1)');f.api.destroy();assert.equal(f.frames.size,0);
});

test('换帽时不会把旧图撑到新帽口大小，同款重复绘制不换节点',()=>{
  const s=sprite(3),f=fixture([s],true);
  f.root.delayImage=true;
  const wear=id=>{f.root.BoxInventory.applyHat(s.el,id,0);f.mutate();return s.hat.children[0];};
  const old=wear('10050'),next=wear('10115');
  assert.notEqual(next,old);
  assert.equal(old.getAttribute('src'),'assets/wear/10050.png');
  assert.match(next.getAttribute('src'),/10115/);
  assert.equal(wear('10115'),next);
  assert.equal(s.hat.children.length,1);
});
