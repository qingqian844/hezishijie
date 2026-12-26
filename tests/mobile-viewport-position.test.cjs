'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-mobile.js'),'utf8');
class Events{
  constructor(){this.listeners=new Map();}
  addEventListener(type,fn){const set=this.listeners.get(type)||new Set();set.add(fn);this.listeners.set(type,set);}
  removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);}
  emit(type,extra={}){for(const fn of [...(this.listeners.get(type)||[])])fn({type,target:this,...extra});}
  count(type){return this.listeners.get(type)?.size||0;}
}
class Element extends Events{
  constructor(tag,doc){super();this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.parentNode=null;this.style={};this.dataset={};this.attributes={};this.id='';this.className='';this.offsetHeight=36;this.scrollLeft=0;this.scrollTop=0;this.isContentEditable=false;this.focusCalls=0;this.blurCalls=0;this.classes=new Set();this.classList={add:(...names)=>names.forEach(name=>this.classes.add(name))};}
  appendChild(child){child.remove();child.parentNode=this;this.children.push(child);return child;}
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
  setAttribute(key,value){this.attributes[key]=String(value);}
  getAttribute(key){return this.attributes[key]??null;}
  querySelector(selector){for(const child of this.children){if(selector.startsWith('#')?child.id===selector.slice(1):child.tagName===selector.toUpperCase())return child;const nested=child.querySelector(selector);if(nested)return nested;}return null;}
  matches(selector){return selector.includes('input')&&this.tagName==='INPUT'&&!selector.includes(':not([type="'+(this.type||'text')+'"])')||selector.includes('textarea')&&this.tagName==='TEXTAREA'||selector.includes('contenteditable')&&this.isContentEditable;}
  focus(){this.focusCalls++;this.ownerDocument.activeElement=this;}
  blur(){this.blurCalls++;this.ownerDocument.activeElement=this.ownerDocument.body;}
}
class Document extends Events{
  constructor(){super();this.documentElement=new Element('html',this);this.head=new Element('head',this);this.body=new Element('body',this);this.documentElement.appendChild(this.head);this.documentElement.appendChild(this.body);this.activeElement=this.body;this.scrollingElement=this.documentElement;this.readyState='complete';this.fullscreenElement=null;}
  createElement(tag){return new Element(tag,this);}
  getElementById(id){return this.documentElement.querySelector('#'+id);}
  querySelector(selector){return this.documentElement.querySelector(selector);}
}
function harness({visual=true,scale=1,insets={left:0,right:0,top:47,bottom:34}}={}){
  const document=new Document(),root=new Events(),frames=[],scrolls=[],childScrolls=[],location=new URL('https://hezi.kuocai.cn/legacy/index.html?mobile=1'),wrapper=document.createElement('div'),frame=document.createElement('iframe'),controls=document.createElement('div');
  wrapper.id='gameWrapper';controls.id='videoControl';wrapper.appendChild(frame);document.body.appendChild(wrapper);document.body.appendChild(controls);
  const buttons=['online_box','fullscreen','logout'].map(id=>{const button=document.createElement('button');button.id=id;controls.appendChild(button);return button;});
  Object.assign(root,{window:root,self:root,top:root,parent:root,document,location,navigator:{userAgent:'iPhone',maxTouchPoints:5},screen:{width:390,height:844,orientation:{type:'portrait-primary'}},innerWidth:390,innerHeight:844,scrollX:0,scrollY:0,URL,URLSearchParams,console,history:{replaceState(){}},getComputedStyle:()=>({paddingLeft:String(insets.left),paddingRight:String(insets.right),paddingTop:String(insets.top),paddingBottom:String(insets.bottom)}),requestAnimationFrame:fn=>(frames.push(fn),frames.length),scrollTo(x,y){scrolls.push({x,y});root.scrollX=x;root.scrollY=y;},fetch(){throw Error('Viewport repair must not request any API');}});
  if(visual){root.visualViewport=new Events();Object.assign(root.visualViewport,{width:390,height:720,offsetLeft:0,offsetTop:12,scale});}
  function child({origin=location.origin,path='/legacy/game.html',offsetX=0,offsetY=0}={}){
    const doc=new Document(),win=new Events();Object.assign(win,{document:doc,location:new URL(path,origin),scrollX:offsetX,scrollY:offsetY,scrollTo(x,y){childScrolls.push({win,x,y});win.scrollX=x;win.scrollY=y;doc.documentElement.scrollLeft=x;doc.documentElement.scrollTop=y;doc.body.scrollLeft=x;doc.body.scrollTop=y;win.emit('scroll');}});doc.documentElement.scrollLeft=offsetX;doc.documentElement.scrollTop=offsetY;doc.body.scrollLeft=offsetX;doc.body.scrollTop=offsetY;return {doc,win};
  }
  const first=child();frame.contentDocument=first.doc;frame.contentWindow=first.win;vm.runInNewContext(source,root);const api=root.BoxMobile,controller=api.mount({frame,wrapper,controls,force:true});
  function flush(){let count=0;while(frames.length){assert.ok(++count<10,'Viewport events must settle without an rAF polling loop');const batch=frames.splice(0);batch.forEach(fn=>fn());}}
  flush();return {api,controller,root,document,frame,wrapper,controls,buttons,scrolls,childScrolls,child,first,flush,pending:()=>frames.length,setChild(next){frame.contentDocument=next.doc;frame.contentWindow=next.win;frame.emit('load');flush();}};
}
function moveRoot(child,x,y){child.win.scrollX=x;child.win.scrollY=y;for(const element of [child.doc.documentElement,child.doc.body]){element.scrollLeft=x;element.scrollTop=y;}}
function rootZero(child){assert.equal(child.win.scrollX,0);assert.equal(child.win.scrollY,0);for(const element of [child.doc.documentElement,child.doc.body]){assert.equal(element.scrollLeft,0);assert.equal(element.scrollTop,0);}}
function completeCanvas(e){const g=e.controller.geometry,v=e.root.visualViewport||{offsetLeft:0,offsetTop:0,width:e.root.innerWidth,height:e.root.innerHeight},ox=v.offsetLeft||0,oy=v.offsetTop||0;for(const p of [{x:0,y:0},{x:1024,y:0},{x:0,y:630},{x:1024,y:630}]){const q=e.api.stageToViewport(p,g);assert.ok(q.x>=ox-1e-8&&q.x<=ox+v.width+1e-8);assert.ok(q.y>=oy-1e-8&&q.y<=oy+v.height+1e-8);const back=e.api.viewportToStage(q,g);assert.ok(Math.abs(back.x-p.x)<1e-6&&Math.abs(back.y-p.y)<1e-6);}assert.ok(g.stageHeight+g.controlsHeight+24<=g.logicalHeight+1e-7);assert.equal(e.buttons.length,3);for(const button of e.buttons)assert.notEqual(button.style.display,'none');}

test('a current child root scroll restores the full fixed canvas without touching a scrolled inner list',()=>{
  const e=harness(),list=e.first.doc.createElement('div');list.scrollTop=80;e.first.doc.body.appendChild(list);moveRoot(e.first,9,112);e.first.win.emit('scroll');e.flush();rootZero(e.first);assert.equal(list.scrollTop,80);assert.equal(e.childScrolls.length,1);completeCanvas(e);
  e.first.win.emit('scroll');e.first.doc.emit('scroll');e.flush();assert.equal(e.childScrolls.length,1,'Already restored roots must not trigger another scroll');
});

test('focus retains the input and browser pan while editing; focusout restores once after the keyboard closes',()=>{
  const e=harness(),input=e.first.doc.createElement('input');e.first.doc.body.appendChild(input);e.first.doc.activeElement=input;e.document.activeElement=e.frame;moveRoot(e.first,0,112);e.root.innerHeight=280;Object.assign(e.root.visualViewport,{height:250,offsetTop:58});e.first.doc.emit('focusin');e.first.win.emit('scroll');e.root.visualViewport.emit('resize');e.flush();assert.equal(e.first.win.scrollY,112);assert.equal(e.childScrolls.length,0);assert.equal(e.first.doc.activeElement,input);assert.equal(e.controller.geometry.rotated,true);
  e.first.doc.activeElement=e.first.doc.body;e.first.doc.emit('focusout');e.flush();rootZero(e.first);assert.equal(e.controller.geometry.rotated,true,'Portrait screen stays portrait while blur precedes keyboard animation end');Object.assign(e.root.visualViewport,{height:720,offsetTop:12});e.root.innerHeight=844;e.root.visualViewport.emit('resize');e.flush();rootZero(e.first);completeCanvas(e);assert.equal(input.focusCalls,0);assert.equal(input.blurCalls,0);
});

test('focused nested same-origin fields and inherited contenteditable are never forcibly scrolled or blurred',()=>{
  for(const kind of ['input','textarea','contenteditable','plaintext-only','inherited']){const e=harness(),nested=e.first.doc.createElement('iframe'),doc=new Document(),active=doc.createElement(kind==='input'||kind==='textarea'?kind:'span');if(!['input','textarea'].includes(kind))active.isContentEditable=true;doc.body.appendChild(active);doc.activeElement=active;nested.contentDocument=doc;e.first.doc.body.appendChild(nested);e.first.doc.activeElement=nested;e.document.activeElement=e.frame;moveRoot(e.first,0,112);e.first.win.emit('scroll');e.flush();assert.equal(e.first.win.scrollY,112,kind);assert.equal(e.childScrolls.length,0,kind);assert.equal(active.blurCalls,0);assert.equal(active.focusCalls,0);}
});

test('横屏画室调粗细后恢复外框的 56 像素偏移，保留滑杆焦点、数值和画纸',()=>{
  const e=harness(),nested=e.first.doc.createElement('iframe'),doc=new Document(),input=doc.createElement('input');
  input.type='range';input.value='18';doc.body.appendChild(input);doc.activeElement=input;
  nested.contentDocument=doc;e.first.doc.body.appendChild(nested);e.first.doc.activeElement=nested;e.document.activeElement=e.frame;
  const picture=doc.createElement('canvas');doc.body.appendChild(picture);
  e.wrapper.scrollTop=56;e.wrapper.emit('scroll');e.flush();
  assert.equal(e.wrapper.scrollTop,0);assert.equal(doc.activeElement,input);assert.equal(input.blurCalls,0);
  assert.equal(input.value,'18');assert.equal(picture.parentNode,doc.body);completeCanvas(e);
  input.type='text';e.wrapper.scrollTop=56;e.wrapper.emit('scroll');e.flush();
  assert.equal(e.wrapper.scrollTop,56);assert.equal(input.blurCalls,0);
  doc.activeElement=doc.body;doc.emit('focusout');e.flush();assert.equal(e.wrapper.scrollTop,0);
});

test('a focused nested document blur restores the idle canvas without needing a VisualViewport event and cleans its listeners',()=>{
  const e=harness({visual:false}),nested=e.first.doc.createElement('iframe'),doc=new Document(),input=doc.createElement('textarea');doc.body.appendChild(input);doc.activeElement=input;nested.contentDocument=doc;e.first.doc.body.appendChild(nested);e.first.doc.activeElement=nested;e.document.activeElement=e.frame;moveRoot(e.first,0,112);e.first.win.emit('scroll');e.flush();assert.equal(e.first.win.scrollY,112);assert.ok(doc.count('focusout')>0,'The actual focused child document must be observed');
  const stale=[...(doc.listeners.get('focusout')||[])];doc.activeElement=doc.body;doc.emit('focusout');e.flush();rootZero(e.first);assert.equal(input.blurCalls,0);const next=e.child({path:'/legacy/server.html'});e.setChild(next);assert.equal(doc.count('focusin'),0);assert.equal(doc.count('focusout'),0);moveRoot(next,0,90);for(const fn of stale)fn({type:'focusout'});e.flush();assert.equal(next.win.scrollY,90,'Former nested document callbacks must not schedule recovery on the replacement');
});

test('unknown focused cross-origin iframe and document access exceptions fail closed for root recovery',()=>{
  const e=harness(),nested=e.first.doc.createElement('iframe');Object.defineProperty(nested,'contentDocument',{get(){throw Error('cross-origin document');}});e.first.doc.body.appendChild(nested);e.first.doc.activeElement=nested;e.document.activeElement=e.frame;moveRoot(e.first,0,112);e.first.win.emit('scroll');e.flush();assert.equal(e.first.win.scrollY,112);assert.equal(e.childScrolls.length,0);
});

test('pinch zoom and uncertain scale preserve browser pan while still tracking visual viewport offsets',()=>{
  for(const scale of [2,0.8,0,NaN,undefined]){const e=harness({scale}),v=e.root.visualViewport;v.scale=scale;moveRoot(e.first,0,112);Object.assign(v,{width:320,height:620,offsetLeft:14,offsetTop:88});e.first.win.emit('scroll');v.emit('scroll');e.flush();assert.equal(e.first.win.scrollY,112,'Unknown or zoomed scale must not be treated as explicit 1');assert.equal(e.childScrolls.length,0);assert.equal(e.controller.viewport.style.left,'14px');assert.equal(e.controller.viewport.style.top,'88px');completeCanvas(e);v.scale=1;v.emit('resize');e.flush();rootZero(e.first);assert.equal(e.childScrolls.length,1,'Returning to explicit normal zoom restores the fixed canvas');completeCanvas(e);}
});

test('toolbar resize, visual scrollend, outer scroll and pageshow recompute the current full visible region',()=>{
  const e=harness();for(const [target,type,width,height,left,top]of [[e.root.visualViewport,'resize',390,650,0,24],[e.root.visualViewport,'scrollend',390,710,0,7],[e.root,'scroll',390,685,0,30],[e.root,'pageshow',390,720,0,12]]){Object.assign(e.root.visualViewport,{width,height,offsetLeft:left,offsetTop:top});target.emit(type);e.flush();assert.equal(e.controller.viewport.style.top,top+'px');assert.equal(e.controller.viewport.style.height,height+'px');completeCanvas(e);}assert.equal(e.scrolls.length,0,'Outer window scrolling is never forcibly reset');
});

test('real portrait and landscape orientation metadata survives keyboard aspect changes and rotates when the device does',()=>{
  const e=harness();e.root.innerWidth=390;e.root.innerHeight=280;e.root.visualViewport.height=250;e.root.emit('resize');e.flush();assert.equal(e.controller.geometry.rotated,true);e.root.screen.orientation.type='landscape-primary';e.root.innerWidth=844;e.root.innerHeight=390;Object.assign(e.root.visualViewport,{width:720,height:340,offsetTop:0});e.root.emit('orientationchange');e.flush();assert.equal(e.controller.geometry.rotated,false);completeCanvas(e);
  delete e.root.screen.orientation;e.root.orientation=0;e.root.innerWidth=390;e.root.innerHeight=280;Object.assign(e.root.visualViewport,{width:390,height:250});e.root.emit('resize');e.flush();assert.equal(e.controller.geometry.rotated,true);e.root.orientation=90;e.root.emit('orientationchange');e.flush();assert.equal(e.controller.geometry.rotated,false);
});

test('explicit mobile preview in a desktop portrait window follows its viewport instead of the desktop monitor orientation',()=>{
  const e=harness();e.root.navigator={userAgent:'Desktop',maxTouchPoints:0};e.root.screen={width:1440,height:900,orientation:{type:'landscape-primary'}};e.root.innerWidth=390;e.root.innerHeight=844;e.root.emit('resize');e.flush();assert.equal(e.controller.geometry.rotated,true);completeCanvas(e);
});

test('navigation removes former child listeners and a queued former callback cannot restore either wrong document',()=>{
  const e=harness(),former=e.first,oldCallbacks=[...(former.win.listeners.get('scroll')||[])];assert.ok(oldCallbacks.length>0);moveRoot(former,0,112);former.win.emit('scroll');const next=e.child({path:'/legacy/login.html'});e.setChild(next);assert.equal(former.win.count('scroll'),0);assert.equal(former.doc.count('focusin'),0);assert.equal(former.doc.count('focusout'),0);assert.equal(former.win.scrollY,112);moveRoot(former,0,180);for(const fn of oldCallbacks)fn({type:'scroll'});e.flush();assert.equal(former.win.scrollY,180);assert.equal(e.childScrolls.length,0);rootZero(next);
  moveRoot(next,0,90);next.win.emit('pageshow');e.flush();rootZero(next);assert.equal(e.childScrolls.length,1);assert.equal(e.childScrolls[0].win,next.win);
});

test('foreign child frames receive no scroll mutations and no document event hooks',()=>{
  const e=harness(),foreign=e.child({origin:'https://other.example',offsetY:112});e.setChild(foreign);foreign.win.emit('scroll');e.root.emit('resize');e.flush();assert.equal(foreign.win.scrollY,112);assert.equal(foreign.win.count('scroll'),0);assert.equal(foreign.doc.count('focusout'),0);assert.equal(e.childScrolls.length,0);
});

test('a WindowProxy becoming inaccessible during navigation cannot prevent guarded child cleanup',()=>{
  const e=harness(),old=e.first;Object.defineProperty(old.win,'removeEventListener',{get(){throw Error('WindowProxy no longer same origin');}});const foreign=e.child({origin:'https://other.example',offsetY:112});assert.doesNotThrow(()=>e.setChild(foreign));assert.equal(old.doc.count('focusin'),0);assert.equal(old.doc.count('focusout'),0);e.root.emit('pageshow');e.flush();assert.equal(foreign.win.scrollY,112);assert.equal(e.childScrolls.length,0);
});

test('without VisualViewport the fixed stage still recovers idle root offsets and fits the layout fallback',()=>{
  const e=harness({visual:false});moveRoot(e.first,0,112);e.first.win.emit('scroll');e.flush();rootZero(e.first);completeCanvas(e);assert.equal(e.scrolls.length,0);
});

test('the mobile child style preserves a clipping fallback and no viewport action changes routes or fullscreen',()=>{
  const e=harness(),styles=e.first.doc.head.children.filter(node=>node.dataset.boxMobileChild==='1');assert.equal(styles.length,1);assert.match(styles[0].textContent,/overflow:clip!important/);assert.match(styles[0].textContent,/overflow:hidden!important/);assert.match(styles[0].textContent,/scroll-behavior:auto!important/);assert.equal(e.document.fullscreenElement,null);assert.equal(e.controller.frame,e.frame);assert.equal(e.frame.dataset.boxMobileFrame,'1');assert.equal(e.frame.style.width,'1024px');assert.equal(e.frame.style.height,'630px');
});

test('移动端 · 唛唛菜单聚焦使缩放层右移，下一帧恢复完整画布，好友列表保留滚动',()=>{
  const e=harness(),menu=e.first.doc.createElement('button'),list=e.first.doc.createElement('div');
  list.appendChild(menu);e.first.doc.body.appendChild(list);list.scrollTop=124;
  e.document.activeElement=e.frame;menu.focus();
  e.wrapper.scrollLeft=211;e.wrapper.scrollTop=17;
  e.wrapper.emit('scroll');e.wrapper.emit('scroll');
  assert.equal(e.pending(),1);e.flush();
  assert.equal(e.wrapper.scrollLeft,0);assert.equal(e.wrapper.scrollTop,0);
  assert.equal(list.scrollTop,124);assert.equal(e.first.doc.activeElement,menu);
  assert.equal(e.scrolls.length+e.childScrolls.length,0);
  assert.equal(e.pending(),0);completeCanvas(e);
});

test('移动端 · 键盘输入、手势缩放和切换文档时不强制移动游戏外框',()=>{
  const e=harness(),edit=e.first.doc.createElement('textarea');
  e.document.activeElement=e.frame;e.first.doc.body.appendChild(edit);edit.focus();
  e.wrapper.scrollLeft=150;e.wrapper.emit('scroll');e.flush();assert.equal(e.wrapper.scrollLeft,150);
  e.root.visualViewport.scale=1.6;e.first.doc.activeElement=e.first.doc.body;e.first.doc.emit('focusout');e.flush();
  assert.equal(e.wrapper.scrollLeft,150);assert.equal(edit.blurCalls,0);
  e.root.visualViewport.scale=1;e.root.visualViewport.emit('resize');e.flush();
  assert.equal(e.wrapper.scrollLeft,0);assert.equal(e.wrapper.count('scroll'),1);
  e.setChild(e.child({origin:'https://example.invalid'}));assert.equal(e.wrapper.count('scroll'),0);
  e.wrapper.scrollTop=99;e.wrapper.emit('scroll');e.flush();assert.equal(e.wrapper.scrollTop,99);
  e.setChild(e.child());assert.equal(e.wrapper.scrollTop,0);assert.equal(e.wrapper.count('scroll'),1);
});
