'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {inflateSync}=require('node:zlib');

const legacy=path.join(__dirname,'../public/legacy');
const read=file=>fs.readFileSync(path.join(legacy,file),'utf8');
const html=read('login.html');
const settle=()=>new Promise(setImmediate);
// Pin the original v8 geometry without requiring the private art-source tree.
const catalog={window:{}};
vm.runInNewContext(read('local-login-welcome-art.js'),catalog);
const runtimeArt=JSON.parse(JSON.stringify(catalog.window.BoxLoginWelcomeArt));
assert.equal(require('node:crypto').createHash('sha256').update(JSON.stringify(runtimeArt)).digest('hex'),'641fc7fabbef179ea5ea4e47b7b4fe6522713d0f3d9abb162d6e4f23f7c19acf');
const imagePath=src=>path.join(legacy,String(src).split(/[?#]/)[0].replace(/^\/legacy\//,''));
function imageSize(src){
  if(!src||!fs.existsSync(imagePath(src)))return {width:1,height:1};
  const bytes=fs.readFileSync(imagePath(src));
  return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?{width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)}:{width:1,height:1};
}
const alphaCache=new Map();
function pngAlpha(src){
  if(alphaCache.has(src))return alphaCache.get(src);
  const bytes=fs.readFileSync(imagePath(src));assert.ok(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20),idat=[];
  assert.equal(bytes[24],8);assert.equal(bytes[25],6,'real welcome art must preserve RGBA transparency');assert.equal(bytes[28],0);
  for(let at=8;at<bytes.length;){const length=bytes.readUInt32BE(at),kind=bytes.toString('ascii',at+4,at+8);if(kind==='IDAT')idat.push(bytes.subarray(at+8,at+8+length));at+=length+12;}
  const packed=inflateSync(Buffer.concat(idat)),stride=width*4,rgba=Buffer.alloc(stride*height);assert.equal(packed.length,(stride+1)*height);
  const paeth=(a,b,c)=>{const p=a+b-c,da=Math.abs(p-a),db=Math.abs(p-b),dc=Math.abs(p-c);return da<=db&&da<=dc?a:db<=dc?b:c;};
  for(let y=0;y<height;y++){
    const filter=packed[y*(stride+1)];assert.ok(filter<=4);
    for(let x=0;x<stride;x++){
      const index=y*stride+x,a=x>=4?rgba[index-4]:0,b=y?rgba[index-stride]:0,c=y&&x>=4?rgba[index-stride-4]:0;
      const prediction=filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c);
      rgba[index]=(packed[y*(stride+1)+x+1]+prediction)&255;
    }
  }
  const result={width,height,at:(x,y)=>rgba[(y*width+x)*4+3]};alphaCache.set(src,result);return result;
}
const sourceBoxCache=new Map();
function sourceBBox(src,frame){
  const key=[src,frame.x,frame.y,frame.width,frame.height].join('|');if(sourceBoxCache.has(key))return sourceBoxCache.get(key);
  const image=pngAlpha(src);let minX=frame.width,minY=frame.height,maxX=-1,maxY=-1;
  for(let y=0;y<frame.height;y++)for(let x=0;x<frame.width;x++)if(image.at(frame.x+x,frame.y+y)>=64){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
  const result=[minX,minY,maxX+1,maxY+1];sourceBoxCache.set(key,result);return result;
}

class Events {
  constructor(){this.listeners=new Map();}
  addEventListener(type,fn,options={}){
    const values=this.listeners.get(type)||[];
    values.push({fn,once:!!options?.once});this.listeners.set(type,values);
  }
  removeEventListener(type,fn){this.listeners.set(type,(this.listeners.get(type)||[]).filter(row=>row.fn!==fn));}
  fire(type,extra={}){
    const event={type,target:this,currentTarget:this,preventDefault(){this.defaultPrevented=true;},stopPropagation(){},...extra};
    const results=[];
    if(typeof this['on'+type]==='function')results.push(this['on'+type](event));
    for(const row of [...this.listeners.get(type)||[]]){
      if(row.once)this.removeEventListener(type,row.fn);
      results.push(row.fn(event));
    }
    return Promise.all(results);
  }
  count(type){return (this.listeners.get(type)||[]).length;}
}
class Element extends Events {
  constructor(tag,document){
    super();this.tagName=tag.toLowerCase();this.ownerDocument=document;this.children=[];this.parentNode=null;
    this.id='';this.dataset={};this.attributes={};this.style={setProperty(name,value){this[name]=String(value);}};
    this.value='';this.checked=false;this.disabled=false;this.inert=false;this.textContent='';this.className='';
    if(this.tagName==='img'){this.complete=document.assetState==='ready';this.naturalWidth=this.complete?1:0;document.images.push(this);}
  }
  appendChild(node){node.parentNode=this;this.children.push(node);return node;}
  append(...nodes){nodes.forEach(node=>this.appendChild(node));}
  setAttribute(name,value=''){
    this.attributes[name]=String(value);
    if(name==='id')this.id=String(value);
    else if(name==='class')this.className=String(value);
    else if(name.startsWith('data-'))this.dataset[name.slice(5).replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase())]=String(value);
    else if(['checked','disabled','inert'].includes(name))this[name]=true;
    else if(name==='type')this.type=String(value);
    else if(name==='src'&&this.tagName==='img'&&this.complete){const size=imageSize(value);this.naturalWidth=size.width;this.naturalHeight=size.height;}
  }
  set src(value){this.setAttribute('src',value);}
  get src(){return this.getAttribute('src')||'';}
  getAttribute(name){return this.attributes[name]??null;}
  removeAttribute(name){delete this.attributes[name];}
  matches(selector){
    if(selector.startsWith('.'))return this.className.split(/\s+/).includes(selector.slice(1));
    if(selector.startsWith('#'))return this.id===selector.slice(1);
    const attr=/^\[([^=\]]+)(?:=["']?([^"'\]]+)["']?)?\]$/.exec(selector);
    if(attr)return attr[2]===undefined?this.getAttribute(attr[1])!==null:this.getAttribute(attr[1])===attr[2];
    return this.tagName===selector.toLowerCase();
  }
  querySelectorAll(selector){
    const selectors=selector.split(',').map(value=>value.trim());
    const result=[];
    const walk=node=>{for(const child of node.children){if(selectors.some(value=>child.matches(value)))result.push(child);walk(child);}};
    walk(this);return result;
  }
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  focus(){this.ownerDocument.activeElement=this;}
  click(){return this.disabled?Promise.resolve([]):this.fire('click');}
  get isConnected(){return this===this.ownerDocument.documentElement||!!this.parentNode?.isConnected;}
}
class Document extends Events {
  constructor(assetState){
    super();this.assetState=assetState;this.images=[];this.hidden=false;this.activeElement=null;
    this.documentElement=new Element('html',this);this.body=new Element('body',this);this.documentElement.appendChild(this.body);
    this.baseURI='https://fixture.invalid/legacy/login.html';
    const contents=/<body>([\s\S]*?)<\/body>/.exec(html)[1];
    const stack=[this.body];
    for(const match of contents.matchAll(/<\/?([\w-]+)([^>]*)>/g)){
      const [token,tag,attributes]=match;
      if(token.startsWith('</')){if(stack.at(-1)?.tagName===tag.toLowerCase())stack.pop();continue;}
      const node=this.createElement(tag);
      for(const attr of attributes.matchAll(/([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))node.setAttribute(attr[1],attr[2]??attr[3]??attr[4]??'');
      stack.at(-1).appendChild(node);
      if(!['input','img','br','meta','link','hr'].includes(tag.toLowerCase())&&!token.endsWith('/>'))stack.push(node);
    }
  }
  createElement(tag){return new Element(tag,this);}
  getElementById(id){return this.documentElement.querySelector('#'+id);}
  querySelector(selector){return this.documentElement.querySelector(selector);}
  querySelectorAll(selector){return this.documentElement.querySelectorAll(selector);}
}
function illustrationFixture(document){
  const stage=document.getElementById('loginWelcome'),banner=stage.querySelector('.welcome-banner');
  for(const child of stage.children)child.parentNode=null;stage.children=[];
  document.images=document.images.filter(image=>image.isConnected);
  const frames=[{x:0,y:0,width:100,height:140,footY:126},{x:100,y:0,width:108,height:152,footY:137},{x:208,y:0,width:96,height:136,footY:125},{x:304,y:0,width:100,height:148,footY:136,hand:{x:25,y:22}}];
  const art={sheets:{}};
  const layout=[['cast-a',25,100,false],['cast-b',180,95,false],['cast-c',740,120,false],['cast-d',895,100,false],['holder-l',295,155,true],['holder-r',575,155,true]];
  layout.forEach(([id,left,width,holder],order)=>{
    art.sheets[id]={src:'/fixtures/'+id+'.png',width:420,height:160,frames:frames.map(frame=>({...frame}))};
    const image=document.createElement('img');image.setAttribute('src',art.sheets[id].src);image.setAttribute('hidden','');stage.appendChild(image);
    const actor=document.createElement('span');actor.setAttribute('class','welcome-actor');
    for(const [key,value] of Object.entries({sheet:id,left,width,ground:430,side:left<512?'left':'right',order,holder}))actor.setAttribute('data-'+key,value);
    const sprite=document.createElement('span');sprite.setAttribute('class','welcome-sprite');actor.appendChild(sprite);stage.appendChild(actor);
  });
  stage.appendChild(banner);document.images.push(banner);return art;
}
function harness({reduced=false,hidden=false,assetState='ready',mobileHandled=false,withoutStage=false,adjustActors,adjustArt,realArt=false,savedTheme}={}){
  const document=new Document(assetState);document.hidden=hidden;
  const root=new Events(),motion=new Events(),frames=new Map(),timers=new Map(),storage=new Map(),requests=[],loadings=[],routes=[],dialogs=[],createdImages=[];
  if(savedTheme)storage.set('box-world-login-theme',savedTheme);
  let serial=0,now=0;
  motion.matches=reduced;
  const get=id=>document.getElementById(id);
  const art=realArt?JSON.parse(JSON.stringify(runtimeArt)):illustrationFixture(document);
  if(adjustArt)adjustArt(art,get('loginWelcome'));
  if(withoutStage)get('loginWelcome').id='absent-fixture';
  class Image extends Events {
    constructor(){super();this.complete=assetState==='ready';this.naturalWidth=this.complete?1:0;createdImages.push(this);}
    set src(value){this.address=value;if(this.complete){const size=imageSize(value);this.naturalWidth=size.width;this.naturalHeight=size.height;}}
    get src(){return this.address||'';}
    decode(){return this.complete&&this.naturalWidth?Promise.resolve():Promise.reject(Error('fixture image unavailable'));}
  }
  const loading={assetGroups:{login:['login-fixture'],server:['server-fixture']},run(options){loadings.push(options);return new Promise(()=>{});}};
  Object.assign(root,{
    document,Image,BoxLoginWelcomeArt:art,performance:{now:()=>now},matchMedia:()=>motion,
    requestAnimationFrame(fn){const id=++serial;frames.set(id,fn);return id;},cancelAnimationFrame(id){frames.delete(id);},
    setTimeout(fn,delay){const id=++serial;timers.set(id,{fn,due:now+delay});return id;},clearTimeout(id){timers.delete(id);},
    BoxCaptcha:{createGate:()=>({warm:async()=>{},run:async()=>({proof:'local-fixture'}),reset(){}})},
    top:{location:{}},BoxMobile:{navigate(address){routes.push(address);return mobileHandled;}},BoxLoading:loading,
    BoxAPI:{request(endpoint,options){const row={endpoint,options};requests.push(row);return new Promise((resolve,reject)=>Object.assign(row,{resolve,reject}));}},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)},
    swal(...args){dialogs.push(args);return Promise.resolve(null);},console:{warn(){},error(){}},URL,Promise
  });
  root.swal.stopLoading=()=>{};root.window=root;root.self=root;
  const context=vm.createContext(root);
  const execute=file=>vm.runInContext(read(file),context,{filename:file});
  if(realArt)execute('local-login-welcome-art.js');
  root.module={exports:{}};
  vm.runInContext(read('local-login-welcome.js'),context,{filename:'identity/local-login-welcome.js'});
  if(adjustActors)adjustActors(document.querySelectorAll('.welcome-actor'));
  const controller=root.module.exports.createLoginWelcomeMotion(root);
  const allImages=()=>[...document.images,...createdImages];
  const asset=async(image,type='load')=>{const size=imageSize(image.src);image.complete=true;image.naturalWidth=type==='load'?size.width:0;image.naturalHeight=type==='load'?size.height:0;await image.fire(type);};
  return {
    root,document,motion,frames,timers,requests,loadings,routes,dialogs,storage,get,execute,allImages,asset,controller,
    async ready(){await settle();},
    frame(timestamp){now=timestamp;const pending=[...frames.entries()];pending.forEach(([id])=>frames.delete(id));pending.forEach(([,fn])=>fn(timestamp));assert.ok(frames.size<=1,'only one welcome RAF may be pending');},
    async advance(milliseconds){
      const target=now+milliseconds;
      for(;;){const next=[...timers.entries()].filter(([,row])=>row.due<=target).sort((a,b)=>a[1].due-b[1].due)[0];if(!next)break;now=next[1].due;timers.delete(next[0]);next[1].fn();await settle();}
      now=target;await settle();
    },
    async assets(type='load'){
      for(const image of allImages())await asset(image,type);
      await settle();
    }
  };
}
function snapshot(e){
  return JSON.stringify({phase:e.get('loginWelcome').dataset.phase,cast:e.get('loginWelcome').querySelectorAll('.welcome-actor').map(actor=>[actor.style.transform,actor.style.opacity,actor.dataset.pose,actor.querySelector('.welcome-sprite').style.top]),banner:e.get('loginWelcome').querySelector('.welcome-banner').style.transform});
}
function finalWelcome(e){
  const stage=e.get('loginWelcome');assert.equal(stage.dataset.phase,'welcome');
  for(const actor of stage.querySelectorAll('.welcome-actor')){
    assert.equal(actor.style.opacity,'1');assert.match(actor.style.transform,/^translateX\(-?0(?:\.0+)?px\)$/);
    assert.ok(!/NaN|Infinity/.test(actor.style.transform));
    assert.equal(actor.dataset.pose,actor.dataset.holder==='true'?'raised':'idle');
  }
  assert.equal(stage.querySelector('.welcome-banner').style.opacity,'1');
}
function operable(e){
  for(const id of ['loginContainer','login-input','login-btn','accountTxt','passwordTxt','rememberMe','loginBtn','regsiterBtn','findPassword','starBtn']){
    for(let node=e.get(id);node;node=node.parentNode){assert.equal(node.inert,false,id+' must not have an inert ancestor');assert.equal(node.disabled,false,id+' must remain enabled');assert.notEqual(node.getAttribute('aria-busy'),'true',id+' must not be busy for decoration');}
  }
}
const actors=e=>e.get('loginWelcome').querySelectorAll('.welcome-actor');
const poseColumn={idle:0,leftstep:1,rightstep:2,raised:3};
function horizontal(actor){const match=/^translateX\((-?\d+(?:\.\d+)?)px\)$/.exec(actor.style.transform);assert.ok(match,'actor only moves horizontally');return Number(match[1]);}
function grounded(e,actor){
  const sheet=e.root.BoxLoginWelcomeArt.sheets[actor.dataset.sheet],frame=sheet.frames[poseColumn[actor.dataset.pose]],sprite=actor.querySelector('.welcome-sprite'),scale=Number(actor.dataset.width)/(sheet.scaleWidth||sheet.frames[0].width);
  assert.ok(Math.abs(Number.parseFloat(actor.style.top)+Number.parseFloat(sprite.style.top)+frame.footY*scale-Number(actor.dataset.ground))<=1e-9,'real visible sole remains on the fixed ground line');
  assert.equal(Number.parseFloat(sprite.style.width),frame.width*scale);assert.equal(Number.parseFloat(sprite.style.height),frame.height*scale);
  assert.equal(sprite.style.backgroundPosition,(-frame.x*scale)+'px '+(-frame.y*scale)+'px');
  assert.equal(sprite.style.backgroundSize,(sheet.width*scale)+'px '+(sheet.height*scale)+'px');
  assert.equal(Number.parseFloat(sprite.style.left),(Number(actor.dataset.width)-frame.width*scale)/2);
}

test('real login markup retains native auth controls and excludes decoration from pointer and focus paths',()=>{
  const e=harness({reduced:true}),stage=e.get('loginWelcome'),form=e.get('loginContainer');
  assert.equal(form.tagName,'form');assert.equal(stage.parentNode,form);assert.equal(stage.getAttribute('aria-hidden'),'true');
  assert.equal(e.get('loginBtn').getAttribute('type'),'submit');assert.equal(e.get('loginWelcomeReplay').getAttribute('type'),'button');
  assert.equal(e.get('accountTxt').parentNode,e.get('login-input'));assert.equal(e.get('login-input').parentNode,form);assert.equal(e.get('login-btn').parentNode,form);
  assert.equal(e.get('passwordTxt').getAttribute('autocomplete'),'current-password');assert.equal(e.get('accountTxt').getAttribute('autocomplete'),'username');
  assert.equal(form.querySelectorAll('#accountTxt').length,1);assert.equal(form.querySelectorAll('#passwordTxt').length,1);
  assert.equal(form.querySelectorAll('label').find(label=>label.getAttribute('for')==='rememberMe').parentNode,e.get('login-input'));
  for(const id of ['regsiterBtn','starBtn']){assert.equal(e.get(id).getAttribute('role'),'button');assert.equal(e.get(id).getAttribute('tabindex'),'0');}
  assert.equal(stage.querySelectorAll('button,input,a').length,0);
  assert.match(read('local-login-welcome.css'),/#loginWelcome\s*\{[^}]*pointer-events\s*:\s*none/);
  assert.match(read('css/login.css'),/#loginContainer\s*\{[^}]*width\s*:\s*1024px[^}]*height\s*:\s*630px/);
  operable(e);
});

test('welcome advances on nonnegative time, finishes once and replays without mutating login inputs or focus',async()=>{
  const e=harness();await e.ready();
  e.get('accountTxt').value='1012121';e.get('passwordTxt').value='fixture-only-credential';e.get('passwordTxt').focus();
  e.frame(0);e.frame(1200);const forward=snapshot(e);e.frame(1000);assert.equal(snapshot(e),forward,'a backwards RAF timestamp must not reverse the animation');
  e.frame(1100);assert.equal(snapshot(e),forward,'a backwards clock must not later count the same time twice');
  e.frame(8000);finalWelcome(e);assert.equal(e.frames.size,0,'completed welcome must stop requesting frames');
  assert.equal(e.document.activeElement,e.get('passwordTxt'));assert.equal(e.get('accountTxt').value,'1012121');assert.equal(e.get('passwordTxt').value,'fixture-only-credential');operable(e);
  await e.get('loginWelcomeReplay').click();assert.equal(e.get('loginWelcome').dataset.phase,'arriving');assert.equal(e.frames.size,1);
  await e.get('loginWelcomeReplay').click();assert.equal(e.frames.size,1,'rapid replay must replace its previous RAF');
  await e.root.fire('pagehide',{persisted:false});assert.equal(e.frames.size,0);
});

test('the entire cast enters horizontally on fixed ground at every sampled arrival, pose and cloth stage',async()=>{
  const e=harness();await e.ready();
  const stage=e.get('loginWelcome'),cast=actors(e);assert.equal(cast.filter(actor=>actor.dataset.holder==='true').length,2);
  const placements=new Map(cast.map(actor=>[actor,{left:actor.style.left,top:actor.style.top,height:actor.style.height,width:actor.style.width}]));
  for(const timestamp of [0,137,537,1100,1950,2750,3400,3550,3800,4200,4800,6000]){
    e.frame(timestamp);
    for(const actor of cast){
      assert.match(actor.style.transform,/^translateX\(-?\d+(?:\.\d+)?px\)$/,'actor '+actor.dataset.order+' at '+timestamp+'ms must have only horizontal translation');
      assert.deepEqual({left:actor.style.left,top:actor.style.top,height:actor.style.height,width:actor.style.width},placements.get(actor),'arrival and raised poses must not move actor feet');grounded(e,actor);
    }
    assert.match(stage.querySelector('.welcome-banner').style.transform,/^scaleY\(\d+(?:\.\d+)?\)$/,'cloth must unfold at its anchored grip without translating');operable(e);
  }
  finalWelcome(e);assert.equal(e.frames.size,0);
  await e.root.fire('pagehide',{persisted:false});
});

test('each actor enters from its nearest edge at a real bounded pace and alternates both grounded walking poses',async()=>{
  const e=harness();await e.ready();e.frame(0);const histories=new Map();
  for(const actor of actors(e)){
    const sheet=e.root.BoxLoginWelcomeArt.sheets[actor.dataset.sheet],width=Number(actor.dataset.width),left=Number(actor.dataset.left),scale=width/sheet.frames[0].width;
    const maximum=Math.max(...sheet.frames.map(frame=>frame.width))*scale,initial=horizontal(actor);
    const leftDistance=left+(width+maximum)/2+28,rightDistance=1052-left+(maximum-width)/2;
    assert.ok(Math.abs(Math.abs(initial)-Math.min(leftDistance,rightDistance))<=0.001,'start distance uses the nearest full sprite extent');
    assert.ok(initial<0?left+(width+maximum)/2+initial<=-28+0.001:left+(width-maximum)/2+initial>=1052-0.001,'all poses start fully outside the stage');
    histories.set(actor,{previous:initial,peak:0,poses:new Set(),stopped:false});
  }
  for(let time=16;time<=20000&&e.frames.size;time+=16){
    e.frame(time);
    for(const actor of actors(e)){
      const history=histories.get(actor),x=horizontal(actor),speed=Math.abs(x-history.previous)/0.016;
      assert.ok(speed<=220.1,'measured displacement is at most 220 stage px/s');history.peak=Math.max(history.peak,speed);
      assert.ok(Math.abs(x)<=Math.abs(history.previous)+0.001,'entry never reverses or overshoots');history.previous=x;grounded(e,actor);
      if(actor.dataset.pose==='leftstep'||actor.dataset.pose==='rightstep')history.poses.add(actor.dataset.pose);
      if(x===0){history.stopped=true;assert.equal(actor.dataset.pose,actor.dataset.holder==='true'&&e.get('loginWelcome').dataset.phase!=='arriving'?'raised':'idle');}
      if(history.stopped)assert.equal(x,0,'a finished actor stays still');
    }
  }
  for(const history of histories.values()){assert.ok(history.peak>=190);assert.deepEqual([...history.poses].sort(),['leftstep','rightstep']);assert.equal(history.stopped,true);}
  finalWelcome(e);assert.equal(e.frames.size,0);e.controller.destroy();
});

test('the longest real travel determines the intro clock and all arrivals precede banner raising by 350ms',async()=>{
  function layout(left){return cast=>cast.forEach((actor,index)=>{Object.assign(actor.dataset,{left:String(index===0?left:0),width:'100',order:'0'});});}
  const near=harness({adjustActors:layout(0)}),far=harness({adjustActors:layout(400)});await near.ready();await far.ready();
  for(const e of [near,far]){e.frame(0);e.frame(2500);}finalWelcome(near);assert.equal(near.frames.size,0);assert.equal(far.get('loginWelcome').dataset.phase,'arriving');
  assert.ok(far.controller.snapshot().duration>near.controller.snapshot().duration);
  const raiseAt=far.controller.snapshot().raiseAt,lastArrival=raiseAt-350;
  far.frame(lastArrival);for(const actor of actors(far)){assert.equal(horizontal(actor),0);assert.equal(actor.dataset.pose,'idle');}assert.equal(far.get('loginWelcome').querySelector('.welcome-banner').style.opacity,'0');
  far.frame(raiseAt-0.01);for(const actor of actors(far))assert.equal(actor.dataset.pose,'idle');
  far.frame(raiseAt);assert.equal(far.get('loginWelcome').dataset.phase,'raising');for(const actor of actors(far)){assert.equal(actor.dataset.pose,actor.dataset.holder==='true'?'raised':'idle');grounded(far,actor);}
  far.frame(raiseAt+250);assert.equal(far.get('loginWelcome').querySelector('.welcome-banner').style.opacity,'1');assert.notEqual(far.get('loginWelcome').querySelector('.welcome-banner').style.transform,'scaleY(1.0000)');
  far.frame(raiseAt+900);finalWelcome(far);assert.equal(far.frames.size,0);near.controller.destroy();far.controller.destroy();
});

test('cloth corners anchor to both unequal frame3 hand rectangles and layout is written only on init and replay',async()=>{
  const writes=new Map(),e=harness({adjustArt(art,stage){
    art.sheets['holder-l'].frames[3]={x:304,y:10,width:92,height:142,footY:130,hand:{x:18,y:18}};
    art.sheets['holder-r'].frames[3]={x:304,y:18,width:105,height:140,footY:126,hand:{x:80,y:14}};
    const style=stage.querySelector('.welcome-banner').style;
    for(const key of ['left','top','width','height','transformOrigin']){let value;Object.defineProperty(style,key,{get:()=>value,set:next=>{value=next;writes.set(key,(writes.get(key)||0)+1);},configurable:true});}
  }});await e.ready();const banner=e.get('loginWelcome').querySelector('.welcome-banner');
  function grip(actor){const frame=e.root.BoxLoginWelcomeArt.sheets[actor.dataset.sheet].frames[3],scale=Number(actor.dataset.width)/100;return {x:Number(actor.dataset.left)+(Number(actor.dataset.width)-frame.width*scale)/2+frame.hand.x*scale,y:Number(actor.dataset.ground)-(frame.footY-frame.hand.y)*scale};}
  const left=grip(actors(e).find(actor=>actor.dataset.holder==='true'&&actor.dataset.side==='left')),right=grip(actors(e).find(actor=>actor.dataset.holder==='true'&&actor.dataset.side==='right'));
  const x=Number.parseFloat(banner.style.left),y=Number.parseFloat(banner.style.top),width=Number.parseFloat(banner.style.width),height=Number.parseFloat(banner.style.height);
  assert.ok(Math.abs(x+0.037*width-left.x)<=1e-9);assert.ok(Math.abs(x+0.963*width-right.x)<=1e-9);
  assert.ok(Math.abs(y+0.232*height-left.y)<=1e-9);assert.ok(Math.abs(y+0.232*height-right.y)<=1e-9);assert.equal(height,width/3);assert.equal(banner.style.transformOrigin,'50% 23.2%');assert.equal(banner.dataset.layout,'anchored');
  e.frame(0);e.frame(700);assert.equal(banner.style.visibility,'hidden');
  e.frame(e.controller.snapshot().raiseAt-0.001);assert.equal(banner.style.visibility,'hidden');e.frame(e.controller.snapshot().raiseAt);assert.equal(banner.style.visibility,'visible');
  for(const count of writes.values())assert.equal(count,1,'RAF cannot chase or repeatedly position the grips');
  e.frame(10000);finalWelcome(e);await e.get('loginWelcomeReplay').click();assert.equal(banner.style.visibility,'hidden');for(const count of writes.values())assert.equal(count,2,'a replay recalculates final anchor geometry once');e.controller.destroy();
});

test('missing, nonfinite or reversed holder grips leave the cloth hidden without invalid positioning',async()=>{
  for(const invalid of ['missing','nonfinite','reversed']){
    const e=harness({reduced:true,adjustArt(art){
      if(invalid==='missing')delete art.sheets['holder-l'].frames[3].hand;
      else if(invalid==='nonfinite')art.sheets['holder-r'].frames[3].hand={x:NaN,y:22};
      else art.sheets['holder-l'].frames[3].hand={x:1000,y:22};
    }});await e.ready();const banner=e.get('loginWelcome').querySelector('.welcome-banner');assert.equal(banner.dataset.layout,'unavailable');assert.equal(banner.style.visibility,'hidden');
    for(const key of ['left','top','width','height'])assert.equal(banner.style[key],undefined,'invalid grip coordinates cannot produce CSS positions');operable(e);e.controller.destroy();
  }
});

test('one failed real sheet retries only that URL and recovers the final ensemble without an automatic entrance',async()=>{
  const e=harness({realArt:true,assetState:'pending'});await e.ready();const images=e.allImages(),failed=images.find(image=>image.src===runtimeArt.sheets.hero.src);
  assert.ok(failed);e.get('accountTxt').value='1012121';e.get('passwordTxt').value='fixture-only-credential';e.get('passwordTxt').focus();
  for(const image of images)if(image!==failed)await e.asset(image);
  await e.asset(failed,'error');finalWelcome(e);assert.equal(e.get('loginWelcome').dataset.artState,'fallback');assert.equal(e.get('loginWelcomeReplay').disabled,true);assert.equal(e.controller.replay(),false);operable(e);
  const before=snapshot(e);await e.advance(499);assert.equal(e.allImages().length,images.length);await e.advance(1);
  const retry=e.allImages().at(-1);assert.equal(e.allImages().length,images.length+1);assert.equal(retry.src,failed.src+'?welcomeRetry=1');
  assert.equal(failed.count('load'),0);assert.equal(failed.count('error'),0);await e.asset(failed);assert.equal(e.get('loginWelcome').dataset.artState,'fallback','an old failed request cannot settle its replacement');
  e.motion.matches=true;await e.motion.fire('change');await e.asset(retry);
  assert.equal(e.get('loginWelcome').dataset.artState,'ready');assert.equal(e.controller.snapshot().status,'complete');assert.equal(snapshot(e),before);assert.equal(e.frames.size,0);assert.equal(e.timers.size,0);
  for(const actor of actors(e)){assert.equal(actor.style.visibility,'visible');grounded(e,actor);}
  assert.equal(actors(e).find(actor=>actor.dataset.sheet==='hero').querySelector('.welcome-sprite').style.backgroundImage,'url("'+retry.src+'")','the visible sprite must use the successfully retried resource');
  assert.equal(e.get('loginWelcomeReplay').disabled,true,'recovery still respects reduced motion');e.motion.matches=false;await e.motion.fire('change');assert.equal(e.get('loginWelcomeReplay').disabled,false);assert.equal(e.frames.size,0);
  assert.equal(e.document.activeElement,e.get('passwordTxt'));assert.equal(e.get('accountTxt').value,'1012121');assert.equal(e.get('passwordTxt').value,'fixture-only-credential');operable(e);
  for(const image of e.allImages()){assert.equal(image.count('load'),0);assert.equal(image.count('error'),0);}
  await e.get('loginWelcomeReplay').click();assert.equal(e.get('loginWelcome').dataset.phase,'arriving');assert.equal(e.frames.size,1);e.controller.destroy();
});

test('permanent decorative failures make at most three attempts per URL and leave a finite static fallback',async()=>{
  const e=harness({assetState:'pending'});await e.ready();const images=e.get('loginWelcome').querySelectorAll('img'),initialCount=e.allImages().length;
  await e.assets('error');finalWelcome(e);assert.equal(e.get('loginWelcome').style.visibility,'visible');assert.equal(e.frames.size,0);assert.equal(e.timers.size,images.length);operable(e);
  await e.advance(500);assert.equal(e.allImages().length,initialCount+images.length);await e.assets('error');await e.advance(1500);assert.equal(e.allImages().length,initialCount+images.length*2);await e.assets('error');
  assert.equal(e.timers.size,0);assert.equal(e.get('loginWelcome').dataset.artState,'fallback');assert.equal(e.controller.snapshot().status,'fallback');assert.equal(e.get('loginWelcomeReplay').disabled,true);
  const retries=e.allImages().slice(initialCount);for(const image of images)for(const attempt of [1,2])assert.equal(retries.filter(retry=>retry.src===image.src+'?welcomeRetry='+attempt).length,1);
  for(const actor of actors(e))assert.equal(actor.style.visibility,'hidden');
  const before=snapshot(e),count=e.allImages().length;await e.advance(60000);await e.assets();await e.get('loginWelcomeReplay').click();assert.equal(snapshot(e),before);assert.equal(e.allImages().length,count);assert.equal(e.frames.size,0);assert.equal(e.timers.size,0);
  e.motion.matches=true;await e.motion.fire('change');e.motion.matches=false;await e.motion.fire('change');assert.equal(e.get('loginWelcomeReplay').disabled,true);
  for(const image of e.allImages()){assert.equal(image.count('load'),0);assert.equal(image.count('error'),0);}operable(e);e.controller.destroy();
});

test('a successfully retried banner remains visible when another decorative sheet permanently fails',async()=>{
  const e=harness({realArt:true,assetState:'pending'});await e.ready();const banner=e.get('loginWelcome').querySelector('.welcome-banner'),bannerSrc=banner.getAttribute('src'),failedSrc=runtimeArt.sheets.hero.src;
  const images=e.allImages(),failed=images.find(image=>image.src===failedSrc);
  for(const image of images)await e.asset(image,image===banner||image===failed?'error':'load');
  finalWelcome(e);assert.equal(banner.style.visibility,'hidden');assert.equal(e.timers.size,2);
  await e.advance(500);const bannerRetry=e.allImages().find(image=>image.src===bannerSrc+'?welcomeRetry=1'),sheetRetry=e.allImages().find(image=>image.src===failedSrc+'?welcomeRetry=1');
  assert.ok(bannerRetry);assert.ok(sheetRetry);await e.asset(bannerRetry);assert.equal(banner.getAttribute('src'),bannerRetry.src,'the DOM attribute must follow its native src property after retry');
  assert.equal(e.get('loginWelcome').dataset.artState,'fallback');assert.equal(banner.style.visibility,'visible');await e.asset(sheetRetry,'error');await e.advance(1500);await e.asset(e.allImages().find(image=>image.src===failedSrc+'?welcomeRetry=2'),'error');
  assert.equal(e.get('loginWelcome').dataset.artState,'fallback');assert.equal(banner.style.visibility,'visible');assert.equal(e.get('loginWelcomeReplay').disabled,true);assert.equal(e.frames.size,0);assert.equal(e.timers.size,0);
  for(const actor of actors(e))assert.equal(actor.style.visibility,runtimeArt.sheets[actor.dataset.sheet].src===failedSrc?'hidden':'visible','all actors sharing the failed atlas stay hidden');
  const before=snapshot(e);await e.advance(60000);assert.equal(snapshot(e),before);assert.equal(banner.style.visibility,'visible');operable(e);e.controller.destroy();
});

test('preloading reuses one existing image for each sheet and shows the ensemble only after every asset succeeds',async()=>{
  const e=harness({assetState:'pending'});await e.ready();const images=e.get('loginWelcome').querySelectorAll('img');
  assert.equal(e.allImages().length,e.document.images.length,'existing hidden sheet preloaders must not create a second image');
  for(const image of images.slice(0,-1)){image.complete=true;image.naturalWidth=1;await image.fire('load');assert.equal(e.get('loginWelcome').style.visibility,'hidden');assert.equal(e.frames.size,0);}
  images.at(-1).complete=true;images.at(-1).naturalWidth=1;await images.at(-1).fire('load');assert.equal(e.get('loginWelcome').style.visibility,'visible');assert.equal(e.get('loginWelcome').dataset.artState,'ready');assert.equal(e.frames.size,1);e.controller.destroy();
});

test('the 2500ms deadline shows partial art and late all-ready completion enables only a user-requested replay',async()=>{
  const e=harness({assetState:'pending'});await e.ready();const images=e.get('loginWelcome').querySelectorAll('img'),first=images[0];
  first.complete=true;first.naturalWidth=1;await first.fire('load');await e.advance(2500);assert.equal(e.get('loginWelcome').dataset.artState,'fallback');assert.equal(e.frames.size,0);
  assert.equal(actors(e)[0].style.visibility,'visible');for(const actor of actors(e).slice(1))assert.equal(actor.style.visibility,'hidden');
  const before=snapshot(e);assert.equal(images[1].count('load'),1,'pending art keeps only its eventual static completion listener');
  for(const image of images.slice(1)){image.complete=true;image.naturalWidth=1;await image.fire('load');assert.equal(e.frames.size,0);assert.equal(snapshot(e),before,'late art cannot change the completed motion or pose clock');}
  for(const actor of actors(e)){assert.equal(actor.style.visibility,'visible');assert.equal(horizontal(actor),0);grounded(e,actor);}finalWelcome(e);assert.equal(e.get('loginWelcome').dataset.artState,'ready');assert.equal(e.get('loginWelcomeReplay').disabled,false);assert.equal(e.timers.size,0);
  for(const image of images){assert.equal(image.count('load'),0);assert.equal(image.count('error'),0);}
  e.document.hidden=true;await e.document.fire('visibilitychange');await e.root.fire('pagehide',{persisted:true});await e.advance(60000);await e.root.fire('pageshow',{persisted:true});e.document.hidden=false;await e.document.fire('visibilitychange');assert.equal(e.frames.size,0);assert.equal(snapshot(e),before);
  await e.get('loginWelcomeReplay').click();assert.equal(e.get('loginWelcome').dataset.phase,'arriving');assert.equal(e.frames.size,1);operable(e);e.controller.destroy();
});

test('destroy cancels both queued decorative retries and their active replacement listeners',async()=>{
  for(const active of [false,true]){
    const e=harness({assetState:'pending'});await e.ready();await e.asset(e.get('loginWelcome').querySelectorAll('img')[0],'error');assert.equal(e.timers.size,1);
    if(active){await e.advance(500);assert.equal(e.allImages().at(-1).count('load'),1);}
    const count=e.allImages().length,before=snapshot(e);await e.root.fire('pagehide',{persisted:false});assert.equal(e.controller.snapshot().status,'destroyed');assert.equal(e.frames.size,0);assert.equal(e.timers.size,0);
    for(const image of e.allImages()){assert.equal(image.count('load'),0);assert.equal(image.count('error'),0);}await e.assets();await e.advance(60000);assert.equal(e.allImages().length,count);assert.equal(snapshot(e),before);operable(e);
  }
});

test('different actors can use different nonuniform source rows in one shared PNG without a duplicate preload',async()=>{
  const e=harness({adjustArt(art,stage){
    const ids=['cast-a','cast-b','cast-c','cast-d'];
    ids.forEach((id,row)=>{const sheet=art.sheets[id];sheet.src='/fixtures/shared.png';sheet.height=640;sheet.frames=sheet.frames.map(frame=>({...frame,y:row*160}));});
    for(const image of stage.querySelectorAll('img'))if(ids.some(id=>image.getAttribute('src')==='/fixtures/'+id+'.png'))image.setAttribute('src','/fixtures/shared.png');
  }});await e.ready();e.frame(0);e.frame(800);
  const shared=actors(e).slice(0,4);assert.equal(new Set(shared.map(actor=>actor.querySelector('.welcome-sprite').style.backgroundImage)).size,1);
  assert.equal(new Set(shared.map(actor=>actor.querySelector('.welcome-sprite').style.backgroundPosition)).size,4);
  for(const actor of shared)grounded(e,actor);assert.equal(e.allImages().length,e.document.images.length);
  e.frame(8000);finalWelcome(e);e.controller.destroy();
});

test('hidden document time never counts toward arrival and repeated visibility events keep one clock',async()=>{
  const e=harness();await e.ready();e.frame(0);e.frame(900);const before=snapshot(e);
  e.document.hidden=true;await e.document.fire('visibilitychange');assert.equal(e.frames.size,0);
  await e.advance(60000);assert.equal(snapshot(e),before);
  e.document.hidden=false;await e.document.fire('visibilitychange');await e.document.fire('visibilitychange');assert.equal(e.frames.size,1);
  e.frame(60900);assert.equal(snapshot(e),before,'first visible frame must establish the new clock without counting hidden time');
  e.frame(61100);assert.notEqual(snapshot(e),before);assert.equal(e.get('loginWelcome').dataset.phase,'arriving');
  await e.root.fire('pagehide',{persisted:false});
});

test('BFCache preserves the same welcome state while a permanent page exit releases lifecycle and replay listeners',async()=>{
  const e=harness();await e.ready();e.frame(0);e.frame(1000);const before=snapshot(e);
  await e.root.fire('pagehide',{persisted:true});assert.equal(e.frames.size,0);await e.advance(30000);
  await e.root.fire('pageshow',{persisted:true});assert.equal(e.frames.size,1);e.frame(31000);assert.equal(snapshot(e),before);
  e.frame(31200);assert.notEqual(snapshot(e),before);
  await e.root.fire('pagehide',{persisted:false});assert.equal(e.frames.size,0);assert.equal(e.timers.size,0);
  assert.equal(e.document.count('visibilitychange'),0);assert.equal(e.root.count('pagehide'),0);assert.equal(e.root.count('pageshow'),0);assert.equal(e.motion.count('change'),0);assert.equal(e.get('loginWelcomeReplay').count('click'),0);
  const destroyed=snapshot(e);await e.root.fire('pageshow',{persisted:true});await e.get('loginWelcomeReplay').click();assert.equal(snapshot(e),destroyed);assert.equal(e.frames.size,0);
});

test('reduced motion starts or changes directly to the final welcome without a running frame or decorative asset delay',async()=>{
  const initial=harness({reduced:true,assetState:'pending'});await initial.ready();finalWelcome(initial);assert.equal(initial.frames.size,0);assert.equal(initial.get('loginWelcomeReplay').disabled,true);operable(initial);
  const changed=harness();await changed.ready();changed.frame(0);changed.frame(500);changed.motion.matches=true;await changed.motion.fire('change');finalWelcome(changed);assert.equal(changed.frames.size,0);assert.equal(changed.get('loginWelcomeReplay').disabled,true);
  changed.motion.matches=false;await changed.motion.fire('change');assert.equal(changed.get('loginWelcomeReplay').disabled,false);assert.equal(changed.frames.size,0,'leaving reduced motion must not automatically replay a finished welcome');
  await changed.get('loginWelcomeReplay').click();assert.equal(changed.get('loginWelcome').dataset.phase,'arriving');assert.equal(changed.frames.size,1);
  await initial.root.fire('pagehide',{persisted:false});await changed.root.fire('pagehide',{persisted:false});
});

for(const mobileHandled of [false,true])test(`real authentication remains available during pending illustration assets, then waits for station preload (${mobileHandled?'mobile host':'desktop fallback'})`,async()=>{
  const e=harness({assetState:'pending',mobileHandled});e.execute('local-auth.js');await e.ready();operable(e);assert.equal(e.loadings.length,0);
  e.get('accountTxt').value='1012121';e.get('passwordTxt').value='fixture-only-credential';
  const first=e.get('loginContainer').fire('submit');await e.get('loginContainer').fire('submit');assert.equal(e.requests.length,1);assert.equal(e.loadings.length,0);assert.notEqual(e.get('loginWelcome').dataset.phase,'welcome');
  assert.equal(e.requests[0].endpoint,'/api/login');assert.equal(e.requests[0].options.method,'POST');assert.deepEqual(JSON.parse(JSON.stringify(e.requests[0].options.body)),{account:'1012121',password:'fixture-only-credential',captcha:{proof:'local-fixture'}});
  e.requests[0].reject(Object.assign(Error('fixture wrong password'),{code:'INVALID_PASSWORD'}));await first;assert.equal(e.loadings.length,0);operable(e);
  const retry=e.get('loginContainer').fire('submit');await settle();assert.equal(e.requests.length,2);e.requests[1].resolve({profile:{account:'1012121'}});await retry;
  assert.equal(e.loadings.length,1);assert.equal(e.loadings[0].assets,e.root.BoxLoading.assetGroups.server);assert.equal(e.root.top.location.href,undefined);assert.deepEqual(e.routes,[]);
  await e.get('loginContainer').fire('submit');assert.equal(e.requests.length,2,'busy authenticated navigation must reject duplicate login');
  assert.equal(e.storage.get('box-world-remember-account'),'1012121');assert.equal(e.storage.has('box-world-profile'),false);assert.ok(![...e.storage.values()].includes('fixture-only-credential'));
  e.loadings[0].onComplete();assert.deepEqual(e.routes,['index.html?select=1']);assert.equal(e.root.top.location.href,mobileHandled?undefined:'index.html?select=1');
  await e.root.fire('pagehide',{persisted:false});assert.equal(e.frames.size,0);assert.equal(e.timers.size,0);
});

test('failed or stalled decorative images never prevent password recovery, bookmarking or eventual welcome',async()=>{
  for(const outcome of ['error','timeout']){
    const e=harness({assetState:'pending'});e.execute('local-auth.js');await e.ready();
    await e.get('findPassword').click();await e.get('starBtn').fire('keydown',{key:'Enter'});assert.equal(e.dialogs.length,2);operable(e);assert.equal(e.loadings.length,0);
    if(outcome==='error')await e.assets('error');else await e.advance(10000);
    e.frame(10000);e.frame(20000);finalWelcome(e);assert.equal(e.frames.size,0);operable(e);
    await e.root.fire('pagehide',{persisted:false});assert.equal(e.timers.size,0);
  }
});

test('decorative readiness starts one animation after every image settles and removes temporary listeners',async()=>{
  const e=harness({assetState:'pending'});await e.ready();assert.equal(e.frames.size,0);assert.equal(e.timers.size,1);operable(e);
  const images=e.get('loginWelcome').querySelectorAll('img');assert.ok(images.length>1);
  for(const image of images.slice(0,-1)){image.complete=true;image.naturalWidth=1;await image.fire('load');await image.fire('error');}
  assert.equal(e.frames.size,0,'one pending image must hold only the decorative entrance');operable(e);
  images.at(-1).complete=true;images.at(-1).naturalWidth=1;await images.at(-1).fire('load');assert.equal(e.frames.size,1);assert.equal(e.timers.size,0);
  for(const image of images){assert.equal(image.count('load'),0);assert.equal(image.count('error'),0);await image.fire('load');}
  assert.equal(e.frames.size,1);await e.root.fire('pagehide',{persisted:false});
});

test('asset completion during BFCache or an initially hidden document cannot start a hidden animation',async()=>{
  for(const hidden of [false,true]){
    const e=harness({assetState:'pending',hidden});await e.ready();
    if(!hidden)await e.root.fire('pagehide',{persisted:true});
    await e.assets();assert.equal(e.frames.size,0);assert.equal(e.timers.size,0);operable(e);
    if(hidden){e.document.hidden=false;await e.document.fire('visibilitychange');}else await e.root.fire('pageshow',{persisted:true});
    assert.equal(e.frames.size,1);e.frame(50000);assert.equal(e.get('loginWelcome').dataset.phase,'arriving');
    await e.root.fire('pagehide',{persisted:false});
  }
});

test('permanent departure during illustration loading cancels its deadline and ignores late image callbacks',async()=>{
  const e=harness({assetState:'pending'});await e.ready();assert.equal(e.timers.size,1);
  const before=snapshot(e);await e.root.fire('pagehide',{persisted:false});assert.equal(e.timers.size,0);assert.equal(e.frames.size,0);
  for(const image of e.get('loginWelcome').querySelectorAll('img')){assert.equal(image.count('load'),0);assert.equal(image.count('error'),0);}
  await e.assets();await e.advance(10000);assert.equal(snapshot(e),before);assert.equal(e.frames.size,0);
});

test('pages without the welcome stage remain a no-op',()=>{
  const e=harness({withoutStage:true});assert.equal(e.frames.size,0);assert.equal(e.timers.size,0);assert.equal(e.document.count('visibilitychange'),0);assert.equal(e.root.count('pagehide'),0);assert.equal(e.motion.count('change'),0);
});

test('all 68 deployed source rectangles preserve complete alpha64 characters and their independently measured exclusive footline',()=>{
  assert.deepEqual(Object.keys(runtimeArt.sheets).sort(),['blueBall','cat','creamHorn','deer','dragon','emeimei','fish','frog','gourmand','hero','kela','longbeak','mayor','morgan','pinkRabbit','sailor','snowMan'].sort());
  assert.equal(new Set(Object.values(runtimeArt.sheets).map(sheet=>sheet.src)).size,15);
  for(const [id,sheet] of Object.entries(runtimeArt.sheets)){
    const image=pngAlpha(sheet.src);assert.equal(image.width,sheet.width);assert.equal(image.height,sheet.height);assert.equal(sheet.frames.length,4);
    for(const [col,frame] of sheet.frames.entries()){
      for(const value of [frame.x,frame.y,frame.width,frame.height])assert.ok(Number.isInteger(value),id+' frame '+col+' requires exact integer source rectangle');
      assert.ok(frame.x>=0&&frame.y>=0&&frame.width>0&&frame.height>0&&frame.x+frame.width<=image.width&&frame.y+frame.height<=image.height);
      const bbox=sourceBBox(sheet.src,frame);assert.ok(bbox[2]>bbox[0]&&bbox[3]>bbox[1],id+' frame '+col+' must contain visible art');
      assert.equal(frame.footY,bbox[3],id+' frame '+col+' footY must be alpha64 maxY+1, never the last pixel index');
      assert.deepEqual(frame.bbox64,bbox,id+' frame '+col+' advertised bbox must match independent PNG alpha');
      assert.ok(bbox[0]>0&&bbox[1]>0&&bbox[2]<frame.width&&bbox[3]<frame.height,id+' frame '+col+' needs a transparent border so the rectangle cannot cut a foot or neighboring body');
      if(frame.hand){assert.ok(Number.isFinite(frame.hand.x)&&Number.isFinite(frame.hand.y));assert.ok(image.at(frame.x+Math.floor(frame.hand.x),frame.y+Math.floor(frame.hand.y))>=64,id+' actual grip must lie on opaque artwork');}
    }
  }
});

test('real login loads the published art script and all seventeen intended actors with fifteen unique sheet preload requests',async()=>{
  const scripts=Array.from(html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/g),match=>match[1]);
  assert.ok(scripts.indexOf('local-login-welcome-art.js')>=0&&scripts.indexOf('local-login-welcome-art.js')<scripts.indexOf('local-login-welcome.js'));
  const e=harness({realArt:true});await e.ready();assert.deepEqual(JSON.parse(JSON.stringify(e.root.BoxLoginWelcomeArt)),runtimeArt);
  assert.equal(actors(e).length,17);assert.deepEqual(actors(e).map(actor=>actor.dataset.sheet).sort(),Object.keys(runtimeArt.sheets).sort());
  assert.deepEqual(actors(e).filter(actor=>actor.dataset.holder==='true').map(actor=>actor.dataset.sheet).sort(),['gourmand','kela']);
  const sheets=e.allImages().filter(image=>!e.document.images.includes(image));assert.equal(sheets.length,15);assert.equal(new Set(sheets.map(image=>image.src)).size,15);
  for(const sheet of Object.values(runtimeArt.sheets)){const image=sheets.find(image=>image.src===sheet.src);assert.ok(image);assert.equal(image.naturalWidth,sheet.width);assert.equal(image.naturalHeight,sheet.height);}
  operable(e);e.controller.destroy();
});

test('all seventeen real actors keep their PNG-measured feet on the authored ground and enter below 220px/s before standing and raising',async()=>{
  const e=harness({realArt:true});await e.ready();e.frame(0);const histories=new Map();
  for(const actor of actors(e)){
    const sheet=e.root.BoxLoginWelcomeArt.sheets[actor.dataset.sheet],width=Number(actor.dataset.width),left=Number(actor.dataset.left),scale=width/(sheet.scaleWidth||sheet.frames[0].width),maxWidth=Math.max(...sheet.frames.map(frame=>frame.width))*scale;
    const x=horizontal(actor);assert.ok(Math.abs(Math.abs(x)-Math.min(left+(width+maxWidth)/2+28,1052-left+(maxWidth-width)/2))<=0.001);
    histories.set(actor,{x,peak:0,poses:new Set(),placement:[actor.style.left,actor.style.top,actor.style.width,actor.style.height]});
  }
  for(let time=16;time<20000&&e.frames.size;time+=16){
    e.frame(time);for(const actor of actors(e)){
      const history=histories.get(actor),x=horizontal(actor),speed=Math.abs(x-history.x)/0.016;assert.ok(speed<=220.1,actor.dataset.sheet+' real speed is bounded');assert.ok(Math.abs(x)<=Math.abs(history.x)+0.001);history.x=x;history.peak=Math.max(history.peak,speed);
      const sheet=e.root.BoxLoginWelcomeArt.sheets[actor.dataset.sheet],frame=sheet.frames[poseColumn[actor.dataset.pose]],foot=sourceBBox(sheet.src,frame)[3],scale=Number(actor.dataset.width)/(sheet.scaleWidth||sheet.frames[0].width),sprite=actor.querySelector('.welcome-sprite');
      assert.ok(Math.abs(Number.parseFloat(actor.style.top)+Number.parseFloat(sprite.style.top)+foot*scale-Number(actor.dataset.ground))<=1e-9,actor.dataset.sheet+' actual PNG sole is grounded in every sampled pose');grounded(e,actor);
      assert.deepEqual([actor.style.left,actor.style.top,actor.style.width,actor.style.height],history.placement);
      if(actor.dataset.pose==='leftstep'||actor.dataset.pose==='rightstep')history.poses.add(actor.dataset.pose);
      if(actor.dataset.pose==='raised')assert.ok(actors(e).every(member=>horizontal(member)===0));
      if(x===0)assert.equal(actor.dataset.pose,actor.dataset.holder==='true'&&e.get('loginWelcome').dataset.phase!=='arriving'?'raised':'idle');
    }
  }
  for(const [actor,history] of histories){assert.ok(history.peak>=190,actor.dataset.sheet+' reaches a walking pace');assert.deepEqual([...history.poses].sort(),['leftstep','rightstep']);}
  finalWelcome(e);assert.equal(e.frames.size,0);operable(e);e.controller.destroy();
});

test('actual kela and gourmand frame3 fists align both canvas grip corners throughout folding without moving their ground',async()=>{
  const e=harness({realArt:true});await e.ready();e.frame(0);const banner=e.get('loginWelcome').querySelector('.welcome-banner'),raiseAt=e.controller.snapshot().raiseAt;
  const grips=actors(e).filter(actor=>actor.dataset.holder==='true').map(actor=>{const sheet=runtimeArt.sheets[actor.dataset.sheet],frame=sheet.frames[3],scale=Number(actor.dataset.width)/(sheet.scaleWidth||sheet.frames[0].width);return {side:actor.dataset.side,x:Number(actor.dataset.left)+(Number(actor.dataset.width)-frame.width*scale)/2+frame.hand.x*scale,y:Number(actor.dataset.ground)+(frame.hand.y-sourceBBox(sheet.src,frame)[3])*scale};});
  const left=grips.find(grip=>grip.side==='left'),right=grips.find(grip=>grip.side==='right');assert.ok(Math.abs(left.y-right.y)<=1e-9,'both real fists use the same authored height');
  const layout=[banner.style.left,banner.style.top,banner.style.width,banner.style.height,banner.style.transformOrigin];
  e.frame(raiseAt-350);for(const actor of actors(e)){assert.equal(horizontal(actor),0);assert.equal(actor.dataset.pose,'idle');}assert.equal(banner.style.visibility,'hidden');
  e.frame(raiseAt-0.001);assert.equal(banner.style.visibility,'hidden');
  for(const offset of [0,100,350,600,900]){
    e.frame(raiseAt+offset);assert.equal(banner.style.visibility,'visible');assert.deepEqual([banner.style.left,banner.style.top,banner.style.width,banner.style.height,banner.style.transformOrigin],layout);
    const x=Number.parseFloat(banner.style.left),y=Number.parseFloat(banner.style.top),width=Number.parseFloat(banner.style.width),height=Number.parseFloat(banner.style.height),factor=Number(/^scaleY\(([\d.]+)\)$/.exec(banner.style.transform)?.[1]);assert.ok(Number.isFinite(factor));
    assert.ok(Math.abs(x+width*0.037-left.x)<=1e-9);assert.ok(Math.abs(x+width*0.963-right.x)<=1e-9);
    const transformedGrip=y+height*0.232+(height*0.232-height*0.232)*factor;assert.ok(Math.abs(transformedGrip-left.y)<=1e-9);assert.ok(Math.abs(transformedGrip-right.y)<=1e-9);
    for(const actor of actors(e).filter(actor=>actor.dataset.holder==='true')){assert.equal(actor.dataset.pose,'raised');grounded(e,actor);}operable(e);
  }
  finalWelcome(e);assert.equal(e.frames.size,0);e.controller.destroy();
});

test('the real seventeen-actor page authenticates while its fifteen PNGs are pending and preserves one lifecycle clock',async()=>{
  const e=harness({realArt:true,assetState:'pending'});e.execute('local-auth.js');await e.ready();assert.equal(e.get('loginWelcome').style.visibility,'hidden');operable(e);
  e.get('accountTxt').value='1012121';e.get('passwordTxt').value='fixture-only-credential';const login=e.get('loginContainer').fire('submit');await settle();assert.equal(e.requests.length,1);assert.equal(e.requests[0].endpoint,'/api/login');assert.equal(e.frames.size,0);assert.equal(e.loadings.length,0);
  e.requests[0].reject(Object.assign(Error('fixture auth failure'),{code:'INVALID_PASSWORD'}));await login;operable(e);await e.assets();assert.equal(e.frames.size,1);e.frame(0);e.frame(600);const before=snapshot(e);
  e.document.hidden=true;await e.document.fire('visibilitychange');await e.advance(10000);assert.equal(snapshot(e),before);e.document.hidden=false;await e.document.fire('visibilitychange');e.frame(10600);assert.equal(snapshot(e),before);e.frame(10800);assert.notEqual(snapshot(e),before);
  const restored=snapshot(e);await e.root.fire('pagehide',{persisted:true});await e.root.fire('pageshow',{persisted:true});e.frame(20800);assert.equal(snapshot(e),restored);
  e.motion.matches=true;await e.motion.fire('change');finalWelcome(e);assert.equal(e.frames.size,0);await e.root.fire('pagehide',{persisted:false});assert.equal(e.controller.snapshot().status,'destroyed');assert.equal(e.frames.size,0);assert.equal(e.timers.size,0);
  for(const image of e.allImages()){assert.equal(image.count('load'),0);assert.equal(image.count('error'),0);}operable(e);
});

test('music week uses the same working form, remembers only the theme and pauses the plaza while hidden',async()=>{
  const e=harness();await e.ready();
  const form=e.get('loginContainer'),button=e.get('loginTheme'),a=e.get('accountTxt'),p=e.get('passwordTxt');
  assert.equal(button.getAttribute('type'),'button');assert.equal(form.dataset.loginTheme,'plaza');
  a.value='1012121';p.value='fixture';p.focus();e.frame(0);e.frame(100);const before=snapshot(e);
  await button.click();assert.equal(e.get('musicWelcome').getAttribute('aria-hidden'),'true');
  assert.equal(form.dataset.loginTheme,'music');assert.equal(e.storage.get('box-world-login-theme'),'music');
  assert.deepEqual([...e.storage.values()],['music']);assert.equal(e.frames.size,0);
  await e.root.fire('pagehide',{persisted:true});await e.root.fire('pageshow',{persisted:true});assert.equal(e.frames.size,0);
  assert.equal(e.get('loginBtn').value,'开始');assert.equal(e.get('loginBtn').getAttribute('type'),'submit');operable(e);
  await button.click();assert.equal(form.dataset.loginTheme,'plaza');assert.equal(e.frames.size,1);
  assert.equal(e.document.activeElement,p);assert.equal(p.value,'fixture');assert.equal(a.value,'1012121');
  assert.equal(snapshot(e),before);assert.equal(e.requests.length,0);e.controller.destroy();
});
test('saved theme can return to the plaza in reduced motion even if writing preferences is blocked',async()=>{
  const e=harness({savedTheme:'music',reduced:true});await e.ready();
  assert.equal(e.get('loginContainer').dataset.loginTheme,'music');assert.equal(e.frames.size,0);
  e.root.localStorage.setItem=()=>{throw Error('unavailable');};
  await e.get('loginTheme').click();assert.equal(e.get('loginContainer').dataset.loginTheme,'plaza');
  finalWelcome(e);operable(e);e.controller.destroy();assert.equal(e.get('loginTheme').count('click'),0);
});
