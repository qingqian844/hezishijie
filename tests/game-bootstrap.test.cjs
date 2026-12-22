const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const assert=require('node:assert/strict');
const directory=path.join(__dirname,'../public/legacy');
const source=fs.readFileSync(path.join(directory,'local-bootstrap.js'),'utf8');
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
function harness({auth,loading=true}={}){
  const profile={account:'1187248',scene:'spiritRoom',revision:7},calls=[],scripts=[],redirects=[],timers=new Map(),timerDelays=new Map(),observers=new Set();
  let serial=0,authCount=0,sockets=0,initializations=0,decode=()=>Promise.resolve();
  function node(tag='div'){
    const listeners=new Map(),classes=new Set();
    return {tagName:tag.toUpperCase(),hidden:false,attributes:new Map(),textContent:'',children:[],
      classList:{add:name=>classes.add(name),remove:name=>classes.delete(name),contains:name=>classes.has(name)},
      setAttribute(key,value){
        const oldValue=this.getAttribute(key);this.attributes.set(key,String(value));
        for(const observer of observers){
          if(observer.target!==this||!observer.options.attributes||observer.options.attributeFilter&&!observer.options.attributeFilter.includes(key))continue;
          observer.records.push({type:'attributes',target:this,attributeName:key,oldValue});
          if(observer.queued)continue;observer.queued=true;
          queueMicrotask(()=>{observer.queued=false;const records=observer.records.splice(0);if(observer.target&&records.length)observer.callback(records,observer);});
        }
      },getAttribute(key){return this.attributes.get(key)??null;},
      append(...nodes){this.children.push(...nodes);},appendChild(child){this.children.push(child);if(child.tagName==='SCRIPT')scripts.push(child);},remove(){this.removed=true;},
      addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},
      removeEventListener(type,fn){listeners.get(type)?.delete(fn);},listenerCount(type){return listeners.get(type)?.size||0;},fire(type){for(const fn of [...listeners.get(type)||[]])fn();}};
  }
  class MutationObserver{
    constructor(callback){this.callback=callback;this.records=[];this.queued=false;}
    observe(target,options){this.target=target;this.options=options;observers.add(this);}
    takeRecords(){return this.records.splice(0);}
    disconnect(){this.target=null;this.records=[];observers.delete(this);}
  }
  const body=node('body'),fallback=node(),image=node('img'),window=node();body.classList.add('box-game-booting');
  image.complete=false;image.naturalWidth=0;image.decode=()=>decode();
  Object.defineProperty(image,'src',{get(){return this.getAttribute('src');},set(value){this.setAttribute('src',value);this.complete=false;}});
  const BoxAPI={requireSession(){authCount++;return auth?auth(authCount):Promise.resolve(profile);},request:async()=>({profile}),adopt(){}};
  const BoxLoading=loading?{run(options){calls.push(options);return new Promise(()=>{});}}:undefined;
  window.BoxLoading=BoxLoading;window.BoxAPI=BoxAPI;window.BoxScenes={current:null,load(){}};window.MutationObserver=MutationObserver;
  window.BoxOnline={start({profile:p}){assert.equal(p.account,profile.account);sockets++;}};
  window.BoxMissions={init(){initializations++;}};window.top={location:{replace:path=>redirects.push(path)}};
  const document={head:node('head'),baseURI:'http://localhost/legacy/game.html',body,createElement:tag=>node(tag),getElementById:id=>id==='mapPic'?image:id==='gameBootFallback'?fallback:null};
  const context={window,document,BoxAPI,location:{reload(){}},setTimeout(fn,delay){const id=++serial;timers.set(id,fn);timerDelays.set(id,delay);return id;},clearTimeout(id){timers.delete(id);timerDelays.delete(id);},Promise,Error,URL,Date};
  vm.runInNewContext(source,context);
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  return {profile,body,head:document.head,fallback,image,window,calls,scripts,redirects,timers,timerDelays,flush,
    get observerCount(){return observers.size;},
    get authCount(){return authCount;},get sockets(){return sockets;},get initializations(){return initializations;},
    setDecode(fn){decode=fn;},loadScript(index=scripts.length-1){window.BoxGame={profile,stop(){},closePanels(){}};window.BoxScenes.current=profile.scene;image.setAttribute('src','/map/restored/spiritRoom-video-v3.png');scripts[index].onload();},
    loaded(){image.complete=true;image.naturalWidth=1024;image.fire('load');}};
}

test('first paint conceals legacy placeholders before any deferred startup script runs',()=>{
  const html=fs.readFileSync(path.join(directory,'game.html'),'utf8');
  assert.match(html,/<body class="box-game-booting">/);
  assert.match(html,/body\.box-game-booting #mapContainer\{visibility:hidden\}/);
  assert.ok(html.indexOf('local-loading.css')<html.indexOf('<body'));
  const scripts=[...html.matchAll(/<script\s+defer\s+src="([^"?]+)(?:\?[^"]*)?"/g)].map(match=>match[1]);
  const loading=scripts.indexOf('local-loading.js'),bootstrap=scripts.indexOf('local-bootstrap.js');
  assert.ok(loading>=0&&bootstrap>loading,'deferred loading script must exist and precede bootstrap, including versioned URLs');
});

test('shared startup waits for authenticated profile, actual scene image and decode before uncovering',async()=>{
  const auth=deferred(),decoded=deferred(),h=harness({auth:()=>auth.promise});h.setDecode(()=>decoded.promise);
  const prepared=h.calls[0].prepare();let ready=false;prepared.then(()=>ready=true);
  assert.equal(h.authCount,1);assert.equal(h.scripts.length,0);assert.equal(h.body.classList.contains('box-game-booting'),true);
  auth.resolve(h.profile);await h.flush();assert.equal(h.scripts.length,1);h.loadScript();await h.flush();
  assert.equal(h.sockets,1);assert.equal(ready,false);h.loaded();await h.flush();assert.equal(ready,false);
  decoded.resolve();await prepared;assert.equal(h.body.classList.contains('box-game-booting'),true);
  h.calls[0].onComplete();assert.equal(h.body.classList.contains('box-game-booting'),false);assert.equal(h.fallback.removed,true);
  assert.equal(h.timers.size,0);assert.deepEqual(Array.from(h.calls[0].assets),[]);
});

test('failed script loading can retry authentication and startup, without revealing the old scene',async()=>{
  const h=harness(),first=h.calls[0].prepare();await h.flush();h.scripts[0].onerror();await assert.rejects(first,/游戏程序载入失败/);
  assert.equal(h.body.classList.contains('box-game-booting'),true);assert.equal(h.sockets,0);assert.equal(h.scripts[0].removed,true);
  const second=h.calls[0].prepare();await h.flush();assert.equal(h.authCount,2);assert.equal(h.scripts.length,2);
  h.loadScript();await h.flush();h.loaded();await second;assert.equal(h.sockets,1);assert.equal(h.initializations,1);
});

test('image error stays covered; retry reuses the initialized game and one online connection',async()=>{
  const h=harness(),first=h.calls[0].prepare();await h.flush();h.loadScript();await h.flush();h.image.fire('error');
  await assert.rejects(first,/场景图片载入失败/);assert.equal(h.body.classList.contains('box-game-booting'),true);
  h.image.complete=true;h.image.naturalWidth=1024;await h.calls[0].prepare();
  assert.equal(h.authCount,1);assert.equal(h.scripts.length,1);assert.equal(h.sockets,1);assert.equal(h.initializations,1);
  assert.equal(h.timers.size,0);
});

test('expired authentication returns to login and never starts a game or online session',async()=>{
  const h=harness({auth:()=>Promise.reject(Object.assign(new Error('expired'),{status:401}))});
  await assert.rejects(h.calls[0].prepare(),/expired/);assert.deepEqual(h.redirects,['/legacy/login.html']);
  assert.equal(h.scripts.length,0);assert.equal(h.sockets,0);assert.equal(h.body.classList.contains('box-game-booting'),true);
});

test('retry refetches a previously failed scene image while preserving initialized modules',async()=>{
  const h=harness(),first=h.calls[0].prepare();await h.flush();h.loadScript();await h.flush();
  h.image.complete=true;h.image.fire('error');await assert.rejects(first,/场景图片载入失败/);
  const next=h.calls[0].prepare();assert.match(h.image.src,/loadingRetry=\d+/);assert.equal(h.image.complete,false);
  h.loaded();await next;assert.equal(h.sockets,1);assert.equal(h.scripts.length,1);assert.equal(h.initializations,1);
});

test('leaving while an image is pending releases its listeners and prevents successful preparation',async()=>{
  const h=harness(),first=h.calls[0].prepare();await h.flush();h.loadScript();await h.flush();h.window.fire('pagehide');
  await assert.rejects(first,/页面已关闭/);assert.equal(h.timers.size,0);assert.equal(h.body.classList.contains('box-game-booting'),true);
  h.loaded();await h.flush();assert.equal(h.body.classList.contains('box-game-booting'),true);
});

test('a replaced scene image can reject its old decode without failing startup for the new image',async()=>{
  const h=harness(),oldDecoded=deferred(),themeDecoded=deferred();
  h.setDecode(()=>h.image.src.includes('home-summer-starry')?themeDecoded.promise:oldDecoded.promise);
  const prepared=h.calls[0].prepare();let outcome='pending';prepared.then(()=>outcome='ready',()=>outcome='failed');
  await h.flush();h.loadScript();await h.flush();h.loaded();await h.flush();
  h.image.src='/map/restored/home-summer-starry-v1.png';oldDecoded.reject(new Error('old image request replaced'));
  await h.flush();assert.equal(outcome,'pending','an obsolete decode rejection must not fail the current image');
  h.loaded();await h.flush();assert.equal(outcome,'pending','the new image must finish its own decode');
  themeDecoded.resolve();await prepared;assert.equal(outcome,'ready');assert.equal(h.sockets,1);assert.equal(h.timers.size,0);assert.equal(h.observerCount,0);
});

test('late success from the old scene decode cannot uncover a replacement whose decode is still pending',async()=>{
  const h=harness(),oldDecoded=deferred(),themeDecoded=deferred();
  h.setDecode(()=>h.image.src.includes('home-summer-starry')?themeDecoded.promise:oldDecoded.promise);
  const prepared=h.calls[0].prepare();let outcome='pending';prepared.then(()=>outcome='ready',()=>outcome='failed');
  await h.flush();h.loadScript();await h.flush();h.loaded();await h.flush();
  h.image.src='/map/restored/home-summer-starry-v1.png';h.loaded();await h.flush();
  oldDecoded.resolve();await h.flush();assert.equal(outcome,'pending','only the latest image decode may complete preparation');
  themeDecoded.resolve();await prepared;assert.equal(outcome,'ready');assert.equal(h.timers.size,0);
});

test('reassigning the same scene URL starts a new image generation even before its load event',async()=>{
  const h=harness(),oldDecoded=deferred(),newDecoded=deferred();let decodes=0;
  h.setDecode(()=>++decodes===1?oldDecoded.promise:newDecoded.promise);
  const prepared=h.calls[0].prepare();let outcome='pending';prepared.then(()=>outcome='ready',()=>outcome='failed');
  await h.flush();h.loadScript();await h.flush();h.loaded();await h.flush();
  h.image.src=h.image.src;await h.flush();oldDecoded.resolve();await h.flush();
  assert.equal(outcome,'pending','same-URL reassignment must invalidate a previous decode');
  h.loaded();await h.flush();assert.equal(outcome,'pending');newDecoded.resolve();await prepared;assert.equal(outcome,'ready');
});

test('a real decode failure for the current replacement stays covered and remains retryable',async()=>{
  const h=harness(),decoded=deferred();h.setDecode(()=>decoded.promise);
  const prepared=h.calls[0].prepare();await h.flush();h.loadScript();await h.flush();
  h.image.src='/map/restored/home-summer-starry-v1.png';h.loaded();await h.flush();decoded.reject(new Error('invalid current image'));
  await assert.rejects(prepared,/场景图片载入失败/);assert.equal(h.body.classList.contains('box-game-booting'),true);
  assert.equal(h.timers.size,0);assert.equal(h.image.listenerCount('load'),0);assert.equal(h.image.listenerCount('error'),0);assert.equal(h.observerCount,0);
  h.setDecode(()=>Promise.resolve());await h.calls[0].prepare();assert.equal(h.sockets,1);assert.equal(h.initializations,1);
});

test('pagehide during decode rejects preparation and ignores later decode settlement',async()=>{
  const h=harness(),decoded=deferred();h.setDecode(()=>decoded.promise);
  const prepared=h.calls[0].prepare();let outcome='pending';prepared.then(()=>outcome='ready',()=>outcome='failed');
  await h.flush();h.loadScript();await h.flush();h.loaded();await h.flush();h.window.fire('pagehide');
  await assert.rejects(prepared,/页面已关闭/);decoded.resolve();await h.flush();assert.equal(outcome,'failed');
  assert.equal(h.timers.size,0);assert.equal(h.image.listenerCount('load'),0);assert.equal(h.image.listenerCount('error'),0);assert.equal(h.window.listenerCount('pagehide'),0);assert.equal(h.observerCount,0);
});

test('changing the scene image preserves the original startup timeout and cleans up when it expires',async()=>{
  const h=harness(),decoded=deferred();h.setDecode(()=>decoded.promise);
  const prepared=h.calls[0].prepare();await h.flush();h.loadScript();await h.flush();h.loaded();await h.flush();
  h.image.src='/map/restored/home-summer-starry-v1.png';await h.flush();
  assert.deepEqual([...h.timerDelays.values()],[60000],'a source change must not reset or extend startup timeout');
  for(const callback of [...h.timers.values()])callback();await assert.rejects(prepared,/场景图片载入超时/);
  decoded.resolve();await h.flush();assert.equal(h.timers.size,0);assert.equal(h.observerCount,0);assert.equal(h.image.listenerCount('load'),0);assert.equal(h.image.listenerCount('error'),0);
});

test('missing loading runtime offers refresh and login while keeping the map hidden',()=>{
  const h=harness({loading:false});assert.equal(h.authCount,0);assert.equal(h.scripts.length,0);
  assert.equal(h.fallback.getAttribute('role'),'alert');assert.match(h.fallback.textContent,/刷新后重试/);
  assert.equal(h.fallback.children[0].textContent,'重新载入');assert.equal(h.fallback.children[1].href,'login.html');
  assert.equal(h.fallback.children[1].target,'_top');assert.equal(h.body.classList.contains('box-game-booting'),true);
});

test('yard scripts load only at the first home scene and a missing stylesheet can be retried without a second socket',async()=>{
  const h=harness(),boot=h.calls[0].prepare();await h.flush();h.loadScript();await h.flush();h.loaded();await boot;
  assert.equal(h.scripts.length,1);assert.equal(h.head.children.length,0);
  h.window.BoxScenes.current='home';h.window.fire('box:scenechanged');h.window.fire('box:scenechanged');
  assert.equal(h.scripts.length,2);assert.match(h.scripts[1].src,/^local-yard\.js\?v=/);
  assert.equal(h.head.children.length,1);assert.match(h.head.children[0].href,/^local-yard\.css\?v=/);
  let starts=0;h.window.BoxYard={init(){starts++;}};h.scripts[1].onload();assert.equal(starts,0);
  h.head.children[0].onerror();h.window.fire('box:scenechanged');
  assert.equal(h.scripts.length,2);assert.equal(h.head.children.length,2);
  h.head.children[1].sheet={};h.head.children[1].onload();h.window.fire('box:scenechanged');
  assert.equal(starts,1);assert.equal(h.sockets,1);
});

test('restoring a room from a save waits for its styles and retries after an error before booting gameplay',async()=>{
  const h=harness(),styles=deferred(),rooms=[];h.profile.scene='dada';
  h.window.BoxSceneLoading={prepareStyles:scene=>{rooms.push(scene);if(rooms.length===1)throw Error('航海样式载入失败');return styles.promise;}};
  await assert.rejects(h.calls[0].prepare(),/航海/);assert.equal(h.scripts.length,0);
  const task=h.calls[0].prepare();await h.flush();assert.deepEqual(rooms,['dada','dada']);assert.equal(h.scripts.length,0);
  styles.resolve();await h.flush();assert.equal(h.scripts.length,1);
  h.loadScript();await h.flush();h.loaded();await task;assert.equal(h.sockets,1);
});

test('物件互动按首次正式进场初始化，预加载、取消或重复进场不重复绑定',async()=>{
  for(const initial of ['1','coffee2']){
    const h=harness();h.profile.scene=initial;
    let count=0;
    const install=()=>{h.window.BoxStationInteractions={supports:id=>['1','7'].includes(id),init(){count++;}};};
    if(initial==='1')install();
    const task=h.calls[0].prepare();await h.flush();h.loadScript();await h.flush();h.loaded();await task;
    if(initial!=='1'){
      install();h.window.fire('box:scenechanged');assert.equal(count,0);
      h.window.BoxScenes.current='7';h.window.fire('box:scenechanged');
    }
    assert.equal(count,1);
    h.window.BoxScenes.current='1';h.window.fire('box:scenechanged');assert.equal(count,1);
  }
});

test('首屏或切图才启用矿场、出生证、银河零件、结义与梦想之藤，未提交的预载不绑定也不读目录',async()=>{
  for(const initial of ['1','5','10','bank','peanutmine','peanutplanet','home','homeEarly','ranch','gamehall','coffee','inn','colaShip','spaceStation']){
    const h=harness();h.profile.scene=initial;const entries=[];
    const inRoom={BoxDream:['home','homeEarly'],BoxOath:['ranch'],BoxBirth:['5'],BoxMining:['10','bank','peanutmine'],BoxGalaxyParts:['10','peanutplanet','gamehall','coffee','ranch','inn','colaShip','spaceStation']};
    let latest={...h.profile,revision:42};
    h.window.BoxAPI.getProfile=()=>latest;
    for(const key in inRoom)h.window[key]={init(options){
      entries.push({key,room:h.window.BoxScenes.current,options});
      if(key==='BoxMining')return Promise.reject(Error('预读失败'));
    }};
    const task=h.calls[0].prepare();await h.flush();h.loadScript();await h.flush();h.loaded();await task;
    assert.equal(entries.length,Object.values(inRoom).filter(v=>v.includes(initial)).length);
    const original=entries.length;
    for(const room of ['1','coffee2','peanutplanet','10','bank','5','peanutmine','5','homeEarly','ranch','home','ranch']){
      h.window.BoxScenes.current=room;latest={...latest,scene:room,revision:latest.revision+1};
      h.window.fire('box:scenechanged');
    }
    assert.equal(entries.length,Object.keys(inRoom).length);assert.equal(new Set(entries.map(e=>e.key)).size,entries.length);
    entries.forEach(({key,room,options},i)=>{
      assert.ok(inRoom[key].includes(room));assert.equal(options.profile.scene,room);
      if(i>=original)assert.ok(options.profile.revision>42);
      if(key==='BoxBirth')assert.equal(typeof options.getRecord,'function');
    });
    await h.flush();
  }
});
