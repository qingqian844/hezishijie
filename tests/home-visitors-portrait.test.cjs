'use strict';
// DOM/adapter contract regression, not a browser pixel/layout acceptance.
// Real inventory, geometry, cap registrations and native direction-bank bytes run
// unchanged. This minimal DOM supplies tree/SVG attributes and CSS declarations.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const legacy=path.join(__dirname,'../public/legacy');
const book=fs.readFileSync(path.join(legacy,'local-home-visitors.js'),'utf8');
const css=fs.readFileSync(path.join(legacy,'local-home-visitors.css'),'utf8');
const nativeBank=JSON.parse(fs.readFileSync(path.join(legacy,'avatar-directions.json'),'utf8'));
const script=name=>fs.readFileSync(path.join(legacy,name),'utf8');
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const tick=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
function setup({bankDelayed=false,inventoryDelayed=false,sourceDirection=6}={}){
 let document;
 const dash=k=>k.replace(/[A-Z]/g,m=>'-'+m.toLowerCase());
 class Style{
  setProperty(k,v){this[k]=String(v);}getPropertyValue(k){return this[k]||'';}
  removeProperty(k){const v=this[k];delete this[k];return v;}
 }
 const descendants=n=>n.children.flatMap(c=>[c,...descendants(c)]);
 function simple(n,s){
  s=s.trim();if(!s||s.includes('::')||s.includes(':hover')||s.includes(':focus'))return false;
  if(s.includes(':not(:disabled)')){if(n.disabled)return false;s=s.replace(':not(:disabled)','');}
  const attrs=[...s.matchAll(/\[([\w-]+)(?:=["']?([^\]"']+)["']?)?\]/g)];
  s=s.replace(/\[[^\]]+\]/g,'');
  for(const [,k,v] of attrs)if(n.getAttribute(k)===null||(v!==undefined&&n.getAttribute(k)!==v))return false;
  const id=/#([\w-]+)/.exec(s);if(id&&n.id!==id[1])return false;
  for(const [,c] of s.matchAll(/\.([\w-]+)/g))if(!n.classList.contains(c))return false;
  const tag=/^[\w-]+/.exec(s);return !tag||n.tagName.toLowerCase()===tag[0].toLowerCase();
 }
 function matches(n,selector){
  const parts=selector.trim().replace(/\s*>\s*/g,' ').split(/\s+/);if(!simple(n,parts.pop()))return false;
  let p=n.parentNode;while(parts.length){const part=parts.pop();while(p&&!simple(p,part))p=p.parentNode;if(!p)return false;p=p.parentNode;}return true;
 }
 const rules=[];
 for(const m of css.replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/([^{}]+)\{([^{}]*)\}/g)){
  for(const selector of m[1].split(',')){
   const declarations=[];for(const declaration of m[2].split(';')){const index=declaration.indexOf(':');if(index<0)continue;const k=declaration.slice(0,index).trim(),raw=declaration.slice(index+1).trim();declarations.push([k,raw.replace(/!important\s*$/,''),/!important\s*$/.test(raw)]);}
   rules.push({selector:selector.trim(),declarations,specificity:(selector.match(/#/g)||[]).length*100+(selector.match(/[.\[]/g)||[]).length*10});
  }
 }
 function computed(n){
  const values={},priority={};let order=0;
  for(const r of rules){order++;if(!matches(n,r.selector))continue;for(const [k,v,important] of r.declarations){const rank=(important?100000:0)+r.specificity*100+order;if((priority[k]??-1)<=rank){priority[k]=rank;values[k]=v;}}}
  for(const [k,v] of Object.entries(n.style))if(v!==''&&typeof v!=='function'){const key=k.startsWith('--')?k:dash(k);if((priority[key]||0)<100000)values[key]=v;}
  return new Proxy(values,{get(o,k){if(k==='getPropertyValue')return key=>o[key]||'';return o[dash(String(k))]||'';}});
 }
 function extent(n,axis){const s=computed(n),value=s[axis],parent=n.parentNode?extent(n.parentNode,axis):0;if(/%$/.test(value))return parent*parseFloat(value)/100;if(value&&Number.isFinite(parseFloat(value)))return parseFloat(value);const [a,b]=axis==='width'?['left','right']:['top','bottom'];return s[a]!==''&&s[b]!==''?Math.max(0,parent-(parseFloat(s[a])||0)-(parseFloat(s[b])||0)):0;}
 class Element{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.parentNode=null;this.dataset={};this.attributes={};this.style=new Style();this.events={};this._text='';this._html='';this.disabled=false;this.complete=false;this.naturalWidth=0;this.naturalHeight=0;this.classList={contains:k=>this.className.split(/\s+/).includes(k),add:(...xs)=>this.className=[...new Set(this.className.split(/\s+/).filter(Boolean).concat(xs))].join(' '),remove:(...xs)=>this.className=this.className.split(/\s+/).filter(k=>!xs.includes(k)).join(' '),toggle:(k,on)=>{const value=on===undefined?!this.classList.contains(k):on;value?this.classList.add(k):this.classList.remove(k);return value;}};}
  get id(){return this.attributes.id||'';}set id(v){this.attributes.id=String(v);}
  get className(){return this.attributes.class||'';}set className(v){this.attributes.class=String(v);}
  get isConnected(){return this===document?.body||!!this.parentNode?.isConnected;}
  get firstChild(){return this.children[0]??null;}
  get lastElementChild(){return this.children.at(-1)??null;}
  get nextSibling(){const a=this.parentNode?.children;return a?.[a.indexOf(this)+1]??null;}
  insertBefore(node,before){if(node===before)return node;node.remove();node.parentNode=this;const i=this.children.indexOf(before);this.children.splice(i<0?this.children.length:i,0,node);return node;}
  get clientWidth(){return extent(this,'width');}get clientHeight(){return extent(this,'height');}
  append(...nodes){for(const n of nodes){n.remove();n.parentNode=this;this.children.push(n);}}
  appendChild(n){this.append(n);return n;}replaceChildren(...nodes){for(const n of [...this.children])n.remove();this._text='';this._html='';this.append(...nodes);}
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.parentNode=null;}
  set textContent(v){this.replaceChildren();this._text=String(v);}get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
  set innerHTML(v){this.replaceChildren();this._html=String(v);parse(String(v),this);}get innerHTML(){return this._html;}
  set src(v){this.attributes.src=String(v);const local=path.join(legacy,String(v).replace(/^\/legacy\//,''));if(fs.existsSync(local)){const b=fs.readFileSync(local);if(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))){this.naturalWidth=b.readUInt32BE(16);this.naturalHeight=b.readUInt32BE(20);}else{this.naturalWidth=64;this.naturalHeight=64;}}this.complete=true;}
  get src(){return this.attributes.src||'';}
  setAttribute(k,v){v=String(v);if(k==='style'){for(const d of v.split(';')){const i=d.indexOf(':');if(i>=0)this.style.setProperty(d.slice(0,i).trim(),d.slice(i+1).trim());}}else if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=v;else this.attributes[k]=v;}
  getAttribute(k){if(k.startsWith('data-'))return this.dataset[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]??null;return this.attributes[k]??null;}
  removeAttribute(k){if(k==='style')this.style=new Style();else if(k.startsWith('data-'))delete this.dataset[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())];else delete this.attributes[k];}
  querySelectorAll(s){return descendants(this).filter(n=>s.split(',').some(x=>matches(n,x)));}querySelector(s){return this.querySelectorAll(s)[0]||null;}
  contains(n){return n===this||descendants(this).includes(n);}focus(){document.activeElement=this;}
  addEventListener(k,fn){(this.events[k]??=new Set()).add(fn);}removeEventListener(k,fn){this.events[k]?.delete(fn);}dispatch(k){for(const fn of this.events[k]||[])fn({target:this,preventDefault(){},stopPropagation(){}});}
  cloneNode(deep){const n=new Element(this.tagName);n.attributes={...this.attributes};n.dataset={...this.dataset};Object.assign(n.style,this.style);n._html=this._html;n._text=this._text;n.complete=this.complete;n.naturalWidth=this.naturalWidth;n.naturalHeight=this.naturalHeight;if(deep)n.append(...this.children.map(c=>c.cloneNode(true)));return n;}
 }
 function parse(text,parent){const stack=[parent];for(const m of text.matchAll(/<(\/?)([\w:-]+)([^>]*?)>/g)){if(m[1]){if(stack.length>1)stack.pop();continue;}const n=new Element(m[2]);for(const a of m[3].matchAll(/([\w:-]+)=(?:"([^"]*)"|'([^']*)')/g))n.setAttribute(a[1],a[2]??a[3]);stack.at(-1).append(n);if(!m[3].endsWith('/')&&!['img','br','input'].includes(m[2]))stack.push(n);}}
 const body=new Element('body');document={body,documentElement:body,readyState:'complete',hidden:false,activeElement:null,createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t),querySelector:s=>body.querySelector(s),querySelectorAll:s=>body.querySelectorAll(s),addEventListener(){},removeEventListener(){}};
 const map=new Element();map.id='mapContainer';body.append(map);
 const events=new Map(),requests=[],bank=defer(),inventory=defer(),applyCalls=[],fetches=[];let profile={account:'7121526',name:'owner',server:1,scene:'home',skin:'lightblue',outfit:{hat:'10022'}},scene='home',owner=profile.account;
 const emit=(n,detail)=>{for(const fn of events.get(n)||[])fn({detail});};
 const root={document,console,Promise,URL,Date,Intl,Map,Set,performance:{now:()=>0},getComputedStyle:computed,requestAnimationFrame:()=>1,cancelAnimationFrame(){},MutationObserver:class{observe(){}disconnect(){}},addEventListener(n,fn){if(!events.has(n))events.set(n,new Set());events.get(n).add(fn);},removeEventListener(n,fn){events.get(n)?.delete(fn);},BoxAPI:{getProfile:()=>profile,request(url,options){const d=defer();requests.push({url,options,...d});return d.promise;}},BoxGame:{stop(){},closePanels(){}},BoxSocial:{get owner(){return {account:owner};},openCard(){}},BoxScenes:{get current(){return scene;}},BoxAvatarActions:{stop(){}},fetch(url,options){fetches.push({url,options});
   if(url==='/legacy/UI/avatar/native/body-surfaces.json'){
    const surfaces=JSON.parse(fs.readFileSync(path.join(legacy,'UI/avatar/native/body-surfaces.json'),'utf8'));
    return Promise.resolve({ok:true,json:async()=>surfaces});
   }
   assert.equal(url,'/legacy/avatar-directions.json');
   return bankDelayed?bank.promise:Promise.resolve({ok:true,json:async()=>nativeBank});}};
 root.window=root;
 // Native attachment geometry preloads through Image; exercise the same PNG parser as <img>.
 root.Image=class extends Element{constructor(){super('img');}};
 vm.runInNewContext(script('canvas/mall/cap-packs.js'),root);
 vm.runInNewContext(script('local-inventory.js'),root);
 const source=new Element();source.id='bpAvatar';source.className='sprite spring';source.dataset.dir=String(sourceDirection);const top=new Element();top.className='moveTop';const wear=new Element();wear.className='wearBox';const box=new Element('svg');box.className='box';box.setAttribute('viewBox','0 0 53 53');box.innerHTML=nativeBank[sourceDirection];top.append(wear,box);const bottom=new Element();bottom.className='moveBottom';const foot=new Element();foot.className='foot';bottom.append(foot);source.append(top,bottom);map.append(source);
 root.BoxInventory.applyHat(source,'10022',(3-sourceDirection+8)%8);
 vm.runInNewContext(script('local-avatar-geometry.js'),root);
 root.BoxAvatarGeometry.refresh();
 const originalApply=root.BoxInventory.applyHat;root.BoxInventory.applyHat=function(...args){applyCalls.push(args);return originalApply(...args);};if(inventoryDelayed)root.BoxInventory.ready=inventory.promise;
 vm.runInNewContext(book,root);const api=root.BoxHomeVisitors;
 function packet(hat='default',skin='pink',account=profile.account){const visitor={account:'6597355',name:'actual visitor',skin,outfit:{hat}},entry={visitor,lastVisitedAt:1792446752710,visits:1};return {homeVisitors:{owner:{account,name:'owner'},visitors:{page:1,pageSize:5,total:1,pages:1,items:[entry]},activity:{page:1,pageSize:7,total:1,pages:1,items:[{id:2,type:'visit',visitor,visitedAt:entry.lastVisitedAt}]},messages:{total:0,items:[],writable:false}},serverTime:1792446753000};}
 const snapshot=n=>JSON.stringify({a:n.attributes,d:n.dataset,s:n.style,t:n._text,h:n._html,c:n.children.map(snapshot)});
 return {root,api,source,map,body,requests,fetches,applyCalls,packet,computed,snapshot,get:s=>body.querySelector(s),all:s=>body.querySelectorAll(s),bankReady(){bank.resolve({ok:true,json:async()=>nativeBank});},inventoryReady(){inventory.resolve();},account(account){profile={...profile,account};owner=account;emit('box:profile',profile);},scene(value){scene=value;profile={...profile,scene:value};emit('box:scenechanged',{id:value});},async load(hat='default',skin='pink'){const job=api.open();requests.at(-1).resolve(packet(hat,skin));await job;await tick();return this.get('.home-visitors-avatar');}};
}
function visibleHatRefs(sprite){return sprite.querySelectorAll('img,image').map(n=>n.getAttribute('href')||n.src).filter(Boolean);}
function paintedScale(e,sprite){const transform=e.computed(sprite).transform.replace(/var\((--[\w-]+)(?:,\s*([^)]*))?\)/g,(_,name,fallback)=>e.computed(sprite).getPropertyValue(name)||fallback||'');const match=/scale\(\s*([\d.]+)\s*\)/.exec(transform);return match?Number(match[1]):NaN;}

test('real Inventory/Geometry: A rabbit source -> B default paints only B body, no copied independent hat, source unchanged',async()=>{
 const e=setup();await tick();const before=e.snapshot(e.source);assert.ok(e.source.querySelector('.native-avatar-wear-layer'),'actual source has independently mounted native rabbit');const b=await e.load();assert.ok(b);assert.equal(visibleHatRefs(b).some(s=>s.includes('10022')),false,'default visitor must not inherit source rabbit SVG layer');assert.ok(b.querySelector('.native-avatar-skin'));for(const n of b.querySelectorAll('.native-avatar-skin'))assert.equal(n.style.fill,'pink');assert.equal(e.snapshot(e.source),before,'opening book must not mutate the live inventory avatar');
});
test('real target-owned rabbit and another real catalog hat survive public DTO projection',async()=>{
 for(const hat of ['10022','10045']){const e=setup(),b=await e.load(hat,'lightgreen'),expected=e.root.BoxInventory.describeHat(hat,0);assert.ok(visibleHatRefs(b).includes(expected.src),hat+' keeps its own real direction asset');assert.equal(b.querySelector('.wearBox').dataset.localHat,hat);for(const n of b.querySelectorAll('.native-avatar-skin'))assert.equal(n.style.fill,'lightgreen');}
});
test('portrait always has genuine front3 idle native vectors independent of source direction',async()=>{
 const e=setup({sourceDirection:6}),b=await e.load();const native=b.querySelector('.box .native-avatar');assert.ok(native);assert.equal(native.dataset.direction,'3');assert.equal(native.dataset.motion,'idle');assert.equal(native.dataset.frame,'0');assert.ok(b.querySelector('.box').innerHTML.includes('native-avatar-foot-bank'),'native bank is loaded rather than a synthetic shape');
});
test('book-scoped foot is invisible and portrait region clips without clipping sibling nickname/tooltip',async()=>{
 const e=setup(),b=await e.load(),holder=b.parentNode,foot=b.querySelector('.foot');assert.ok(foot,'geometry placeholder is retained');assert.equal(e.computed(foot).display,'none','native red foot must not paint into activity');assert.ok(['hidden','clip'].includes(e.computed(holder).overflow),'portrait independently clips native overflow');assert.ok(holder.clientWidth>0&&holder.clientHeight>0);const face=holder.parentNode;assert.equal(face.querySelector('.home-visitors-label').parentNode,face);assert.equal(face.querySelector('.home-visitors-tooltip').parentNode,face);
});
test('portrait body and real hat registrations fit bounded holder with ordinary scale not above1.1',async()=>{
 for(const hat of ['default','10022','10045']){const e=setup(),b=await e.load(hat),holder=b.parentNode,cfg=e.root.BoxInventory.describeHat(hat,0),scale=paintedScale(e,b);assert.ok(scale>0&&scale<=1.1,'bounded positive portrait scale');const x=parseFloat(e.computed(b).left)||0,y=parseFloat(e.computed(b).top)||0,sink=cfg?.sourceSink||0,rectangles=[[0,sink,53,53]];if(cfg){const image=b.querySelector('.wearBox img'),w=cfg.width,h=cfg.height||(image?.naturalWidth?w*image.naturalHeight/image.naturalWidth:w),zoom=cfg.scale||1;rectangles.push([(cfg.left||0)+(w-w*zoom)/2,(cfg.top||0)+(h-h*zoom)/2+sink,w*zoom,h*zoom]);}for(const [left,top,width,height] of rectangles){assert.ok(x+left*scale>=-1e-6&&y+top*scale>=-1e-6,'painted body/hat does not start outside holder');assert.ok(x+(left+width)*scale<=holder.clientWidth+1e-6&&y+(top+height)*scale<=holder.clientHeight+1e-6,'painted body/hat does not cross holder bounds');}}
});
test('late native bank after close or account change cannot attach or repaint old private book',async()=>{
 for(const how of ['close','account','scene']){const e=setup({bankDelayed:true});await e.load();assert.equal(e.fetches.filter(r=>r.url==='/legacy/avatar-directions.json').length,1,'actual native bank request is pending, not a vacuous callback case');if(how==='close')e.api.close();else if(how==='account')e.account('1234567');else e.scene('bank');const count=e.applyCalls.length;e.bankReady();await tick();assert.equal(e.api.visible,false);assert.equal(e.all('.home-visitors-avatar').length,0);assert.equal(e.applyCalls.length,count,'late native bank must not invoke old portrait inventory');}
});
test('late inventory readiness and image load cannot revive detached/foreign-account portraits',async()=>{
 for(const how of ['close','account']){const e=setup({inventoryDelayed:true});const b=await e.load('10022'),images=b.querySelectorAll('img');if(how==='close')e.api.close();else e.account('1234567');const count=e.applyCalls.length;e.inventoryReady();for(const image of images)image.dispatch('load');await tick();assert.equal(e.applyCalls.length,count);assert.equal(e.api.visible,false);assert.equal(e.all('.home-visitors-layer').length,0);}
});
test('a pending native-bank response after refresh paints the new DTO only, never detached generation',async()=>{
 const e=setup({bankDelayed:true}),old=await e.load('10022','pink');const refresh=e.api.refresh();e.requests.at(-1).resolve(e.packet('10045','lightgreen'));await refresh;await tick();const current=e.get('.home-visitors-avatar');assert.notEqual(current,old);e.bankReady();await tick();assert.equal(e.all('.home-visitors-avatar').length,1);assert.equal(old.isConnected,false);assert.ok(e.applyCalls.every(args=>args[0]!==old));for(const n of current.querySelectorAll('.native-avatar-skin'))assert.equal(n.style.fill,'lightgreen');assert.ok(visibleHatRefs(current).includes(e.root.BoxInventory.describeHat('10045',0).src));assert.equal(visibleHatRefs(current).some(s=>s.includes('10022')),false);
});
test('portrait and deferred assets perform only authenticated read requests and never mutate profile or source',async()=>{
 const e=setup({inventoryDelayed:true});await tick();const before=e.snapshot(e.source);await e.load('10045');e.inventoryReady();await tick();assert.equal(e.snapshot(e.source),before);assert.ok(e.requests.every(r=>r.url.startsWith('/api/home/visitors?')&&!r.options.body&&(!r.options.method||r.options.method==='GET')));assert.deepEqual(e.fetches.map(r=>r.url).sort(),['/legacy/UI/avatar/native/body-surfaces.json','/legacy/avatar-directions.json']);assert.ok(e.fetches.every(r=>r.options?.credentials==='same-origin'&&!r.options.body&&(!r.options.method||r.options.method==='GET')));
});
