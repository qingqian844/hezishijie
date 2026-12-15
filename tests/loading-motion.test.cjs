const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const test=require('node:test');

const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-loading.js'),'utf8');
function harness({fetcher,imageLoader,reducedMotion=false,storage=null,theme=null}={}) {
  let now=0,serial=0,urlSerial=0;
  const timers=new Map(),frames=new Map(),liveURLs=new Set(),objectBlobs=new Map(),requests=[],nodes=[],images=[];
  class Node {
    constructor(tag='div') {
      this.tagName=tag.toUpperCase();this.children=[];this.parentElement=null;this.attributes=new Map();this.listeners=new Map();
      this.dataset={};this.style={setProperty(key,value){this[key]=String(value);}};this.inert=false;this.hidden=false;this.textContent='';
      this.classList={add:(...names)=>{const all=new Set(this.className.split(/\s+/));names.forEach(x=>all.add(x));this.className=[...all].filter(Boolean).join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(x=>!names.includes(x)).join(' ');},contains:name=>this.className.split(/\s+/).includes(name)};
      this.className='';nodes.push(this);
    }
    append(...children){children.forEach(child=>this.appendChild(child));}
    appendChild(child){child.parentElement?.removeChild(child);this.children.push(child);child.parentElement=this;return child;}
    removeChild(child){this.children=this.children.filter(x=>x!==child);child.parentElement=null;}
    remove(){this.parentElement?.removeChild(this);}
    setAttribute(key,value){this.attributes.set(key,String(value));}
    getAttribute(key){return this.attributes.get(key)??null;}
    removeAttribute(key){this.attributes.delete(key);}
    addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(fn);}
    removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);}
    fire(type,extra={}){for(const fn of [...this.listeners.get(type)||[]])fn({target:this,button:0,preventDefault(){},stopPropagation(){},stopImmediatePropagation(){},...extra});}
    closest(selector){return selector==='button'&&this.tagName==='BUTTON'?this:null;}
    focus(){document.activeElement=this;}
    get isConnected(){return this===document.documentElement||!!this.parentElement?.isConnected;}
    get offsetWidth(){return 1024;}
    getBoundingClientRect(){return {left:0,top:0,width:1024,height:630};}
  }
  const document={baseURI:'http://localhost/legacy/login.html',createElement:tag=>new Node(tag),querySelector:()=>host};
  document.getElementById=id=>id==='loginContainer'&&theme?{dataset:{loginTheme:theme}}:null;
  document.documentElement=new Node('html');document.body=new Node('body');document.documentElement.append(document.body);
  const host=new Node(),oldChild=new Node('input');document.body.append(host);host.append(oldChild);document.activeElement=oldChild;
  const media=new Node();media.matches=reducedMotion;
  class LocalURL extends URL {
    static createObjectURL(blob){const url='blob:test-'+(++urlSerial);liveURLs.add(url);objectBlobs.set(url,blob);return url;}
    static revokeObjectURL(url){liveURLs.delete(url);objectBlobs.delete(url);}
  }
  class Image {
    constructor(){this.naturalWidth=100;images.push(this);}
    set src(value){this._src=value;if(value){if(imageLoader)imageLoader(this,objectBlobs.get(value));else queueMicrotask(()=>this.onload?.());}}
    get src(){return this._src;}
  }
  const window=new Node(),top={location:{}};
  const context={document,localStorage:storage,location:{origin:'http://localhost'},top,URL:LocalURL,Image,AbortController,Blob,Uint8Array,
    performance:{now:()=>now},getComputedStyle:()=>({position:'static'}),
    setTimeout(fn,ms){const id=++serial;timers.set(id,{fn,at:now+ms});return id;},
    clearTimeout(id){timers.delete(id);},requestAnimationFrame(fn){const id=++serial;frames.set(id,fn);return id;},cancelAnimationFrame(id){frames.delete(id);},
    fetch(url,options){requests.push({url,options});return fetcher?fetcher(url,options):Promise.resolve(response(url));},
    matchMedia:()=>media,addEventListener:window.addEventListener.bind(window),removeEventListener:window.removeEventListener.bind(window),
    Math:Object.assign(Object.create(Math),{random:()=>.125})};
  vm.runInNewContext(source,context);
  function response(url,{ok=true,status=200,redirected=false,finalURL=url,type=url.endsWith('.html')?'text/html':'image/png',body=null,blob}={}){
    return {ok,status,redirected,url:finalURL,headers:{get:name=>name.toLowerCase()==='content-type'?type:null},body,
      blob:blob||(async()=>new Blob(['{}'],{type}))};
  }
  function advance(ms){now+=ms;let pending;do{pending=[...timers].filter(([,entry])=>entry.at<=now).sort((a,b)=>a[1].at-b[1].at);for(const [id,entry]of pending)if(timers.delete(id))entry.fn();}while(pending.length);}
  function frame(ms){advance(ms);const current=[...frames];frames.clear();current.forEach(([,fn])=>fn(now));}
  return {api:context.BoxLoading,host,oldChild,nodes,images,window,top,media,requests,timers,frames,liveURLs,response,advance,frame,
    find:name=>nodes.findLast(node=>node.classList.contains(name)),flush:async()=>{await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));}};
}

function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
function abortError(){return Object.assign(new Error('aborted'),{name:'AbortError'});}
function controlledBody(signal){
  const chunks=[],waiting=[];let closed=false,aborted=false,reads=0,released=false;
  function deliver(){while(waiting.length&&(chunks.length||closed||aborted)){const next=waiting.shift();if(aborted)next.reject(abortError());else next.resolve(chunks.length?{done:false,value:chunks.shift()}:{done:true});}}
  signal.addEventListener('abort',()=>{aborted=true;deliver();},{once:true});
  const reader={read(){reads++;const next=deferred();waiting.push(next);deliver();return next.promise;},cancel(){closed=true;deliver();return Promise.resolve();},releaseLock(){released=true;}};
  return {body:{getReader:()=>reader},push(text){chunks.push(Uint8Array.from(Buffer.from(text)));deliver();},close(){closed=true;deliver();},
    get reads(){return reads;},get aborted(){return aborted;},get released(){return released;}};
}
async function advance(h,ms){h.advance(ms);await h.flush();}
async function finish(h,promise){await advance(h,340);await advance(h,400);await advance(h,220);return promise;}
function resourceRequests(h,name){return h.requests.filter(request=>new URL(request.url).pathname.endsWith('/'+name));}
function assertClean(h){
  assert.equal(h.api.active,false);assert.equal(h.oldChild.inert,false);assert.equal(h.liveURLs.size,0);
  assert.equal(h.timers.size,0);assert.equal(h.frames.size,0);
  assert.ok([...h.window.listeners.values()].every(listeners=>listeners.size===0));
}

test('authenticated preload sends same-origin credentials and completes only after interpolation and cleanup',async()=>{
  const h=harness(),promise=h.api.run({container:h.host,assets:['server.html'],minDuration:0});
  await h.flush();
  assert.equal(h.requests.length,5);assert.ok(h.requests.every(request=>request.options.credentials==='same-origin'));
  assert.equal(h.find('box-loading-progress').getAttribute('aria-valuenow'),'5');
  assert.equal(h.find('box-loading-status').textContent,'正在载入 5/5');
  assert.equal(h.oldChild.inert,true);assert.equal(h.api.active,true);
  h.advance(340);assert.equal(h.api.active,true);h.advance(220);
  const result=await promise;assert.equal(result.cancelled,false);assert.equal(result.loaded,5);
  assert.equal(h.api.active,false);assert.equal(h.oldChild.inert,false);assert.equal(h.liveURLs.size,0);
  assert.equal(h.frames.size,0);assert.equal(h.timers.size,0);
  assert.ok([...h.window.listeners.values()].every(listeners=>listeners.size===0));
});

test('an asset failure stays visible with its real partial count and the same loading run can retry',async()=>{
  let healthy=false,h;
  h=harness({fetcher:async url=>h.response(url,{ok:healthy||!url.endsWith('/scene.html'),status:404})});
  const promise=h.api.run({container:h.host,assets:['scene.html'],minDuration:0});await h.flush();
  assert.equal(h.find('box-loading-error').hidden,false);assert.equal(h.find('box-loading-retry').disabled,false);
  assert.ok(Number(h.find('box-loading-progress').getAttribute('aria-valuenow'))<5);
  assert.equal(h.api.active,true);h.advance(600);assert.equal(h.api.active,true);
  healthy=true;h.find('box-loading-retry').fire('click');await h.flush();
  assert.equal(h.find('box-loading-error').hidden,true);assert.equal(h.find('box-loading-progress').getAttribute('aria-valuenow'),'5');
  h.advance(340);h.advance(220);assert.equal((await promise).loaded,5);
});

test('a protected page redirected to login is not accepted as a successfully loaded game page',async()=>{
  let h;h=harness({fetcher:async url=>h.response(url,url.endsWith('/game.html')?{redirected:true,finalURL:'http://localhost/legacy/login.html'}:{})});
  const promise=h.api.run({container:h.host,assets:['game.html'],minDuration:0});await h.flush();
  assert.equal(h.find('box-loading-error').hidden,false);
  assert.match(h.find('box-loading-error').children[0].textContent,/登录状态已失效/);
  h.api.cancel();assert.equal((await promise).cancelled,true);assert.equal(h.api.active,false);
});

test('cancel aborts in-flight fetches, restores focus and inert state, and releases all listeners and scheduled work',async()=>{
  const h=harness({fetcher:(_url,options)=>new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'})),{once:true}))});
  const promise=h.api.run({container:h.host,assets:['game.html']});
  assert.equal(h.api.run({container:h.host}),promise);assert.equal(h.requests.length,4);
  h.api.cancel();assert.equal((await promise).cancelled,true);await h.flush();
  assert.ok(h.requests.every(request=>request.options.signal.aborted));assert.equal(h.oldChild.inert,false);
  assert.equal(h.timers.size,0);assert.equal(h.frames.size,0);assert.equal(h.liveURLs.size,0);
  assert.ok(h.nodes.filter(node=>node.classList.contains('box-loading')).every(node=>!node.isConnected));
});

test('a mouse hit recoils in place for 300 ms, then darts away and pauses; hammer follows both horizontal directions',async()=>{
  const h=harness(),promise=h.api.run({container:h.host,minDuration:10000});await h.flush();
  const mouse=h.find('box-loading-mouse'),hammer=h.find('box-loading-hammer'),stage=h.find('box-loading-stage');
  assert.equal(mouse.style.left,'540px');assert.equal(mouse.style.top,'555px');
  stage.fire('pointermove',{clientX:540,clientY:555});stage.fire('pointerdown',{clientX:540,clientY:555});
  assert.equal(mouse.dataset.motion,'stunned');assert.equal(mouse.classList.contains('is-stunned'),true);
  assert.equal(h.find('box-loading-spark').children.filter(child=>child.classList.contains('box-loading-particle')).length,7);
  assert.ok(h.find('box-loading-impact'));assert.ok(h.find('box-loading-hit-dot'));
  assert.ok(h.find('box-loading-spark').children.filter(child=>child.classList.contains('box-loading-particle')).every(child=>Number.parseFloat(child.style['--px'])>0&&Number.parseFloat(child.style['--py'])>0));
  h.frame(150);assert.equal(mouse.style.left,'540px');assert.notEqual(mouse.style.top,'555px');
  h.frame(150);assert.equal(mouse.classList.contains('is-stunned'),false);assert.equal(mouse.dataset.motion,'dart');
  h.frame(40);assert.ok(Number.parseFloat(mouse.style.left)>550);assert.equal(mouse.dataset.motion,'dart');
  h.frame(240);assert.equal(mouse.dataset.motion,'idle');
  stage.fire('pointermove',{clientX:500,clientY:550});assert.equal(hammer.style['--hammer-facing'],'-1');
  stage.fire('pointermove',{clientX:560,clientY:550});assert.equal(hammer.style['--hammer-facing'],'1');
  h.api.cancel();await promise;
});

test('reduced motion keeps the mouse still and clears hit feedback without starting animation frames',async()=>{
  const h=harness({reducedMotion:true}),promise=h.api.run({container:h.host,minDuration:10000});await h.flush();
  const stage=h.find('box-loading-stage'),mouse=h.find('box-loading-mouse');
  assert.equal(h.frames.size,0);stage.fire('pointerdown',{clientX:540,clientY:555});
  h.advance(300);assert.equal(mouse.style.left,'540px');assert.equal(mouse.style.top,'555px');assert.equal(mouse.dataset.motion,'idle');
  h.advance(120);assert.equal(h.find('box-loading-spark').isConnected,false);assert.equal(h.frames.size,0);
  h.api.cancel();await promise;
});

test('resource completion does not uncover a game while its authenticated preparation is pending',async()=>{
  const h=harness();let ready,completed=0;
  const preparation=new Promise(resolve=>ready=resolve);
  const promise=h.api.run({container:h.host,minDuration:0,prepare:()=>preparation,onComplete:()=>completed++});
  await h.flush();h.advance(10000);
  assert.equal(completed,0);assert.equal(h.api.active,true);assert.equal(h.oldChild.inert,true);
  assert.equal(h.find('box-loading-progress').getAttribute('aria-valuenow'),'4');
  assert.match(h.find('box-loading-status').textContent,/资源已载入 4\/4/);
  ready();await h.flush();h.advance(340);assert.equal(completed,1);h.advance(400);h.advance(220);
  assert.equal((await promise).cancelled,false);assert.equal(h.oldChild.inert,false);
});

test('failed game preparation stays covered and retries the failed work without resolving success',async()=>{
  const h=harness();let attempts=0;
  const promise=h.api.run({container:h.host,minDuration:0,prepare:async()=>{if(++attempts===1)throw new Error('scene failed');}});
  await h.flush();assert.equal(h.find('box-loading-error').hidden,false);assert.equal(h.api.active,true);
  assert.equal(h.oldChild.inert,true);h.find('box-loading-retry').fire('click');await h.flush();
  assert.equal(attempts,2);assert.equal(h.find('box-loading-error').hidden,true);
  h.advance(340);h.advance(220);assert.equal((await promise).cancelled,false);
});

test('cancelling while preparation is pending prevents a later callback from revealing the page',async()=>{
  const h=harness();let ready,completed=0;
  const promise=h.api.run({container:h.host,minDuration:0,prepare:()=>new Promise(resolve=>ready=resolve),onComplete:()=>completed++});
  await h.flush();h.api.cancel();assert.equal((await promise).cancelled,true);
  ready();await h.flush();h.advance(10000);
  assert.equal(completed,0);assert.equal(h.api.active,false);assert.equal(h.oldChild.inert,false);
  assert.equal(h.liveURLs.size,0);assert.equal(h.timers.size,0);
});

for(const failure of ['network',503,408,429])test(`a transient ${failure} failure recovers automatically while other resources remain completed`,async t=>{
  let h,attempts=0;const healthy=deferred();
  h=harness({fetcher:async url=>{
    if(url.endsWith('/flaky.txt')&&++attempts===1){if(failure==='network')throw new TypeError('network unavailable');return h.response(url,{ok:false,status:failure});}
    if(url.endsWith('/healthy.txt'))return healthy.promise;
    return h.response(url);
  }});t.after(()=>h.api.cancel());
  const promise=h.api.run({container:h.host,assets:['flaky.txt','healthy.txt'],minDuration:0});await h.flush();
  assert.equal(h.find('box-loading-error').hidden,true);assert.equal(h.find('box-loading-progress').getAttribute('aria-valuenow'),'4');
  assert.equal(resourceRequests(h,'healthy.txt').length,1);assert.equal(resourceRequests(h,'healthy.txt')[0].options.signal.aborted,false);
  await advance(h,700);assert.equal(attempts,2);assert.equal(h.find('box-loading-progress').getAttribute('aria-valuenow'),'5');
  assert.equal(resourceRequests(h,'healthy.txt')[0].options.signal.aborted,false);
  healthy.resolve(h.response('http://localhost/legacy/healthy.txt'));await h.flush();assert.equal(h.find('box-loading-progress').getAttribute('aria-valuenow'),'6');
  assert.equal(resourceRequests(h,'healthy.txt').length,1);assert.equal((await finish(h,promise)).cancelled,false);assertClean(h);
});

test('exhausted retries retain successful work and manual retry resumes the honest partial progress',async t=>{
  let h,healthy=false,preparations=0;
  h=harness({fetcher:async url=>h.response(url,!healthy&&url.endsWith('/flaky.txt')?{ok:false,status:503}:{})});t.after(()=>h.api.cancel());
  const promise=h.api.run({container:h.host,assets:['flaky.txt','healthy.txt'],minDuration:0,prepare:()=>{preparations++;}});await h.flush();
  await advance(h,700);await advance(h,1400);
  assert.equal(resourceRequests(h,'flaky.txt').length,3);assert.equal(h.find('box-loading-error').hidden,false);
  assert.equal(h.find('box-loading-progress').getAttribute('aria-valuenow'),'5');assert.equal(preparations,0);
  assert.equal(h.api.lastError.resource,'/legacy/flaky.txt');assert.equal(h.api.lastError.attempts,3);assert.equal(h.api.lastError.loaded,5);assert.equal(h.api.lastError.total,6);
  assert.equal(resourceRequests(h,'healthy.txt').length,1);assert.equal(h.liveURLs.size,4);
  const count=h.requests.length;healthy=true;h.find('box-loading-retry').fire('click');
  assert.equal(h.find('box-loading-progress').getAttribute('aria-valuenow'),'5');await h.flush();
  assert.equal(h.requests.length,count+1);assert.equal(h.find('box-loading-progress').getAttribute('aria-valuenow'),'6');
  assert.equal(preparations,1);assert.equal(h.liveURLs.size,4);assert.equal((await finish(h,promise)).loaded,6);assertClean(h);
});

test('a missing resource fails once rather than spending time on automatic retries',async t=>{
  let h;h=harness({fetcher:async url=>h.response(url,url.endsWith('/missing.txt')?{ok:false,status:404}:{})});t.after(()=>h.api.cancel());
  const promise=h.api.run({container:h.host,assets:['missing.txt'],minDuration:0});await h.flush();
  assert.equal(h.find('box-loading-error').hidden,false);assert.equal(resourceRequests(h,'missing.txt').length,1);
  await advance(h,10000);assert.equal(resourceRequests(h,'missing.txt').length,1);assert.equal(h.api.active,true);
  h.api.cancel();assert.equal((await promise).cancelled,true);assertClean(h);
});

for(const status of [401,403])test(`HTTP ${status} requires login without retrying or entering the game`,async t=>{
  let h,completed=0;h=harness({fetcher:async url=>h.response(url,url.endsWith('/game.html')?{ok:false,status}:{})});t.after(()=>h.api.cancel());
  const promise=h.api.run({container:h.host,assets:['game.html'],minDuration:0,onComplete:()=>completed++});await h.flush();
  assert.equal(h.find('box-loading-error').hidden,false);assert.match(h.find('box-loading-error').children[0].textContent,/登录状态已失效/);
  await advance(h,10000);assert.equal(resourceRequests(h,'game.html').length,1);assert.equal(completed,0);
  assert.equal(h.find('box-loading-retry').textContent,'重新登录');h.find('box-loading-retry').fire('click');
  assert.equal(h.top.location.href,'/legacy/login.html');assert.equal(resourceRequests(h,'game.html').length,1);
  h.api.cancel();assert.equal((await promise).cancelled,true);assertClean(h);
});

test('successful protected pages are checked again in a later loading run',async t=>{
  let h,expired=false;h=harness({fetcher:async url=>h.response(url,expired&&url.endsWith('/game.html')?{ok:false,status:401}:{})});t.after(()=>h.api.cancel());
  const first=h.api.run({container:h.host,assets:['game.html'],minDuration:0});await h.flush();await finish(h,first);
  expired=true;const second=h.api.run({container:h.host,assets:['game.html'],minDuration:0});await h.flush();
  assert.equal(resourceRequests(h,'game.html').length,2);assert.match(h.find('box-loading-error').children[0].textContent,/登录状态已失效/);
  h.api.cancel();assert.equal((await second).cancelled,true);assertClean(h);
});

test('preparation retries reuse finished resources and artwork URLs until the run is cleaned up',async t=>{
  const h=harness();t.after(()=>h.api.cancel());let preparations=0;
  const promise=h.api.run({container:h.host,assets:['healthy.txt'],minDuration:0,prepare:async()=>{if(++preparations<4)throw new Error('scene not ready');}});await h.flush();
  const urls=[...h.liveURLs];assert.equal(urls.length,4);
  for(let attempt=0;attempt<3;attempt++){
    h.find('box-loading-retry').fire('click');await h.flush();
    assert.equal(h.requests.length,5);assert.equal(h.find('box-loading-progress').getAttribute('aria-valuenow'),'5');assert.deepEqual([...h.liveURLs],urls);
  }
  assert.equal(preparations,4);assert.equal((await finish(h,promise)).cancelled,false);assertClean(h);
});

test('a slow response can make progress for longer than a minute without being restarted',async t=>{
  let h,stream;
  h=harness({fetcher:async(url,options)=>{if(url.endsWith('/slow.txt')){stream=controlledBody(options.signal);return h.response(url,{type:'text/plain',body:stream.body});}return h.response(url);}});t.after(()=>h.api.cancel());
  const promise=h.api.run({container:h.host,assets:['slow.txt'],minDuration:0});await h.flush();
  assert.ok(stream);assert.equal(h.find('box-loading-progress').getAttribute('aria-valuenow'),'4');
  for(let i=0;i<4;i++){await advance(h,45000);stream.push('download part '+i);await h.flush();assert.equal(stream.aborted,false);assert.equal(resourceRequests(h,'slow.txt').length,1);}
  stream.close();await h.flush();assert.equal(h.find('box-loading-progress').getAttribute('aria-valuenow'),'5');
  assert.equal((await finish(h,promise)).cancelled,false);assertClean(h);
});

test('a response with no body progress times out, then automatically retries the stalled resource',async t=>{
  let h,stream,attempts=0;
  h=harness({fetcher:async(url,options)=>{if(url.endsWith('/stalled.txt')&&++attempts===1){stream=controlledBody(options.signal);return h.response(url,{type:'text/plain',body:stream.body});}return h.response(url);}});t.after(()=>h.api.cancel());
  const promise=h.api.run({container:h.host,assets:['stalled.txt'],minDuration:0});await h.flush();
  await advance(h,59000);assert.equal(stream.aborted,false);assert.equal(attempts,1);
  await advance(h,1000);assert.equal(stream.aborted,true);assert.equal(h.find('box-loading-error').hidden,true);
  await advance(h,700);assert.equal(attempts,2);assert.equal((await finish(h,promise)).loaded,5);assertClean(h);
});

test('a continuously progressing response still has a bounded maximum attempt duration',async t=>{
  let h,stream,attempts=0;
  h=harness({fetcher:async(url,options)=>{if(url.endsWith('/endless.txt')&&++attempts===1){stream=controlledBody(options.signal);return h.response(url,{type:'text/plain',body:stream.body});}return h.response(url);}});t.after(()=>h.api.cancel());
  const promise=h.api.run({container:h.host,assets:['endless.txt'],minDuration:0});await h.flush();
  for(let i=0;i<6;i++){await advance(h,45000);stream.push('part '+i);await h.flush();assert.equal(stream.aborted,false);}
  await advance(h,30000);assert.equal(stream.aborted,true);await advance(h,700);
  assert.equal(attempts,2);assert.equal((await finish(h,promise)).loaded,5);assertClean(h);
});

test('fetch headers may arrive after the former fifteen second limit without losing the run',async t=>{
  const headers=deferred();let h;
  h=harness({fetcher:(url,options)=>{if(url.endsWith('/slow-headers.txt')){options.signal.addEventListener('abort',()=>headers.reject(abortError()),{once:true});return headers.promise;}return Promise.resolve(h.response(url));}});t.after(()=>h.api.cancel());
  const promise=h.api.run({container:h.host,assets:['slow-headers.txt'],minDuration:0});await h.flush();await advance(h,30000);
  assert.equal(resourceRequests(h,'slow-headers.txt')[0].options.signal.aborted,false);assert.equal(h.find('box-loading-error').hidden,true);
  headers.resolve(h.response('http://localhost/legacy/slow-headers.txt'));await h.flush();
  assert.equal(resourceRequests(h,'slow-headers.txt').length,1);assert.equal((await finish(h,promise)).loaded,5);assertClean(h);
});

test('a transient image decode failure retries without retaining its failed object URL',async t=>{
  let h,decodes=0;
  h=harness({fetcher:async url=>h.response(url,{type:url.endsWith('/flaky.png')?'image/x-flaky':'image/png'}),
    imageLoader(image,blob){queueMicrotask(()=>{if(blob.type==='image/x-flaky'&&++decodes===1)image.onerror?.();else image.onload?.();});}});t.after(()=>h.api.cancel());
  const promise=h.api.run({container:h.host,assets:['flaky.png'],minDuration:0});await h.flush();assert.equal(h.liveURLs.size,4);
  await advance(h,700);assert.equal(decodes,2);assert.equal(resourceRequests(h,'flaky.png').length,2);assert.equal(h.liveURLs.size,4);
  assert.equal((await finish(h,promise)).loaded,5);assertClean(h);
});

test('image readiness may take longer than fifteen seconds while the cover remains visible',async t=>{
  let h,pendingImage,prepared=0;
  h=harness({fetcher:async url=>h.response(url,{type:url.endsWith('/slow.png')?'image/x-slow':'image/png'}),
    imageLoader(image,blob){if(blob.type==='image/x-slow')pendingImage=image;else queueMicrotask(()=>image.onload?.());}});t.after(()=>h.api.cancel());
  const promise=h.api.run({container:h.host,assets:['slow.png'],minDuration:0,prepare:()=>prepared++});await h.flush();
  await advance(h,30000);assert.equal(h.find('box-loading-error').hidden,true);assert.equal(prepared,0);
  assert.equal(h.oldChild.inert,true);assert.equal(h.find('box-loading-progress').getAttribute('aria-valuenow'),'4');
  pendingImage.onload();await h.flush();assert.equal(resourceRequests(h,'slow.png').length,1);assert.equal(prepared,1);
  assert.equal((await finish(h,promise)).loaded,5);assertClean(h);
});

for(const invalid of [
  {name:'empty resource',file:'empty.txt',blob:()=>new Blob([],{type:'text/plain'})},
  {name:'malformed JSON',file:'broken.json',blob:()=>new Blob(['{'],{type:'application/json'})},
  {name:'HTML in place of a stylesheet',file:'broken.css',blob:()=>new Blob(['<html>temporary failure</html>'],{type:'text/html'})}
])test(`a temporary ${invalid.name} is retried and never counted as loaded`,async t=>{
  let h,attempts=0;
  h=harness({fetcher:async url=>url.endsWith('/'+invalid.file)&&++attempts===1?h.response(url,{blob:async()=>invalid.blob()}):h.response(url)});t.after(()=>h.api.cancel());
  const promise=h.api.run({container:h.host,assets:[invalid.file],minDuration:0});await h.flush();
  assert.equal(h.find('box-loading-progress').getAttribute('aria-valuenow'),'4');assert.equal(h.find('box-loading-error').hidden,true);
  await advance(h,700);assert.equal(resourceRequests(h,invalid.file).length,2);
  assert.equal((await finish(h,promise)).loaded,5);assertClean(h);
});

for(const phase of ['backoff','body','image'])test(`cancelling during ${phase} releases work and ignores late completion`,async t=>{
  let h,stream,pendingImage,lateLoad,prepared=0,completed=0;
  h=harness({fetcher:async(url,options)=>{
    if(url.endsWith('/pending.png')){
      if(phase==='backoff')throw new TypeError('offline');
      if(phase==='body'){stream=controlledBody(options.signal);return h.response(url,{type:'image/png',body:stream.body});}
      return h.response(url,{type:'image/x-pending'});
    }
    return h.response(url);
  },imageLoader(image,blob){if(blob.type==='image/x-pending'){pendingImage=image;lateLoad=image.onload;}else queueMicrotask(()=>image.onload?.());}});t.after(()=>h.api.cancel());
  const promise=h.api.run({container:h.host,assets:['pending.png'],minDuration:0,prepare:()=>prepared++,onComplete:()=>completed++});await h.flush();
  assert.equal(resourceRequests(h,'pending.png').length,1);if(phase==='body')assert.ok(stream);if(phase==='image')assert.ok(pendingImage);
  h.api.cancel();assert.equal((await promise).cancelled,true);await h.flush();
  if(stream){stream.push('late image bytes');stream.close();}if(lateLoad)lateLoad();await advance(h,400000);
  assert.equal(resourceRequests(h,'pending.png').length,1);assert.equal(prepared,0);assert.equal(completed,0);assertClean(h);
  if(pendingImage){assert.equal(pendingImage.src,'');assert.equal(pendingImage.onload,null);assert.equal(pendingImage.onerror,null);}
});

test('01 00:30: the movie poster follows music week, using only decoded local assets and real counts',async()=>{
  const saved={getItem(name){assert.equal(name,'box-world-login-theme');return 'music';}};
  const h=harness({storage:saved}),pending=deferred();
  const run=h.api.run({container:h.host,minDuration:0,prepare:()=>pending.promise});
  await h.flush();
  const stage=h.find('box-loading-stage');
  assert.ok(stage.classList.contains('loading-kunta'));
  assert.match(h.find('loading-poster-line').textContent,/昆塔：盒子总动员》2013暑期上映/);
  assert.match(stage.style.backgroundImage,/blob:test-/);
  assert.equal(h.find('box-loading-status').textContent,'正在进入盒子世界……');
  assert.equal(h.find('loading-count').textContent,'100%  [3/3]');
  assert.equal(h.find('box-loading-progress').getAttribute('aria-valuenow'),'3');
  assert.equal(h.requests.length,3);
  for(const file of ['music-week-kunta-v1.webp','mouse-v2.png','hammer.png']){
    assert.equal(resourceRequests(h,file).length,1);
    assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy/UI/loading',file)));
  }
  assert.equal(h.api.active,true);
  stage.fire('pointerdown',{clientX:540,clientY:555});
  assert.equal(h.find('box-loading-mouse').dataset.motion,'stunned');
  pending.resolve();await h.flush();await finish(h,run);assertClean(h);
});
test('a login theme switch takes precedence; blocked storage never interrupts a plaza login',async()=>{
  for(const theme of [null,'music','plaza']){
    const h=harness({theme,storage:{getItem(){throw Error('storage disabled');}}});
    const run=h.api.run({container:h.host,minDuration:0});await h.flush();
    assert.equal(h.find('box-loading-stage').classList.contains('loading-kunta'),theme==='music');
    assert.equal(resourceRequests(h,'reference-frame.png').length,theme==='music'?0:1);
    assert.equal(resourceRequests(h,'background-v3.png').length,theme==='music'?0:1);
    await finish(h,run);assertClean(h);
  }
});
test('a failed music load keeps its honest count and retry hides the error without forcing another login',async()=>{
  let ready=false,h;
  h=harness({theme:'music',fetcher:async url=>h.response(url,{ok:ready||!url.endsWith('/blocked.html'),status:404})});
  const run=h.api.run({container:h.host,minDuration:0,assets:['blocked.html']});await h.flush();
  assert.equal(h.find('box-loading-stage').classList.contains('load-failed'),true);
  assert.equal(h.find('box-loading-error').hidden,false);
  assert.match(h.find('loading-count').textContent,/^(?:0|25|50|75)%  \[[0-3]\/4\]$/);
  ready=true;h.find('box-loading-retry').fire('click');await h.flush();
  assert.equal(h.find('box-loading-stage').classList.contains('load-failed'),false);
  assert.equal(h.find('loading-count').textContent,'100%  [4/4]');
  await finish(h,run);assertClean(h);
});
