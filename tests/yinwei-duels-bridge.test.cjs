const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../public/legacy/local-game.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(deferred=false){
  const actions=[],requests=[],dialogs=[],nodes=new Map(),listeners=new Map(),timers=new Map();let document,nextEntered=true,ready=null,timerId=0;
  class Element{
    constructor(tag='div'){
      this.tagName=tag.toUpperCase();this.parentNode=null;this.children=[];this.selector='';this.id='';this.dataset={dir:'5'};this.attrs=new Map();this.classes=new Set();this.value='';this.innerHTML='';this.textContent='';
      let display='none';const element=this;this.style={left:'512px',top:'400px',setProperty(key,value){this[key]=value;},get display(){return display;},set display(value){display=value;if(element.selector==='#game2')actions.push(value==='none'?'hide':'show');}};
      this.classList={contains:value=>this.classes.has(value),add:(...values)=>values.forEach(value=>this.classes.add(value)),remove:(...values)=>values.forEach(value=>this.classes.delete(value)),toggle:(value,on)=>{on??=!this.classes.has(value);on?this.classes.add(value):this.classes.delete(value);}};
      if(this.tagName==='IFRAME')this.contentWindow={};
    }
    get className(){return [...this.classes].join(' ');}set className(value){this.classes=new Set(String(value).split(' ').filter(Boolean));}get isConnected(){return this===document.body||!!this.parentNode?.isConnected;}
    setAttribute(key,value){this.attrs.set(key,String(value));}getAttribute(key){return this.attrs.get(key)??null;}removeAttribute(key){this.attrs.delete(key);}addEventListener(){}querySelector(selector){return node(selector);}querySelectorAll(){return [];}
    append(...elements){for(const element of elements){element.remove?.();element.parentNode=this;this.children.push(element);}}appendChild(element){this.append(element);return element;}prepend(element){element.remove?.();element.parentNode=this;this.children.unshift(element);if(this.selector==='#game2'&&element.tagName==='IFRAME')actions.push('open:'+element.src);}
    remove(){if(this.parentNode){if(this.tagName==='IFRAME')actions.push('remove');this.parentNode.children=this.parentNode.children.filter(element=>element!==this);}this.parentNode=null;if(document.activeElement===this)document.activeElement=document.body;}
    focus(){document.activeElement=this;}contains(element){return this===element||this.children.some(child=>child.contains?.(element));}getAnimations(){return [];}getBoundingClientRect(){return {top:0,left:0,width:1024,height:630};}get offsetWidth(){return 50;}
  }
  function node(selector){if(!nodes.has(selector)){const element=new Element();element.selector=selector;if(/^#[\w-]+$/.test(selector))element.id=selector.slice(1);nodes.set(selector,element);document.body.append(element);}return nodes.get(selector);}
  const frame=()=>node('#game2').children.find(element=>element.tagName==='IFRAME')||null;
  document={body:new Element(),querySelector:selector=>selector==='#game2 iframe'?frame():['.swal-overlay--show-modal','#coffee-stair-foreground'].includes(selector)?null:node(selector),querySelectorAll:()=>[],getElementById:id=>[...nodes.values()].find(element=>element.id===id)||null,createElement:tag=>new Element(tag),createTextNode:text=>({textContent:text,children:[]}),addEventListener(){}};
  class Event{constructor(type,options={}){this.type=type;Object.assign(this,options);}preventDefault(){this.defaultPrevented=true;}stopPropagation(){}stopImmediatePropagation(){this.stopped=true;}}
  let profile={account:'bridge-player',name:'Bridge Player',skin:'lightblue',coins:120,sound:true,outfit:{hat:'default'},inventory:{caps:[],items:[],transports:[],spirits:[]},revision:1,server:3,scene:'coffee2',x:600,y:420,direction:3};
  const swal=options=>{dialogs.push(options);return Promise.resolve(false);};swal.close=()=>{};
  const context={document,CustomEvent:Event,console,location:{origin:'http://localhost',search:''},swal,performance:{now:()=>0},getComputedStyle:element=>element.style,fetch:async()=>({json:async()=>Array(8).fill('<path></path>')}),
    setTimeout(fn,delay){const id=++timerId;timers.set(id,{fn,delay});return id;},clearTimeout:id=>timers.delete(id),requestAnimationFrame:()=>0,cancelAnimationFrame(){},
    localStorage:new Proxy({},{get(){throw Error('localStorage must not supply bridge authority');}}),
    addEventListener(type,callback,options){const rows=listeners.get(type)||[];rows.push({callback,capture:!!options?.capture});listeners.set(type,rows);},removeEventListener(type,callback){listeners.set(type,(listeners.get(type)||[]).filter(row=>row.callback!==callback));},dispatchEvent(event){for(const row of [...(listeners.get(event.type)||[])].sort((a,b)=>Number(b.capture)-Number(a.capture))){row.callback(event);if(event.stopped)break;}},
    BoxAudio:{setMuted(){},leaveGame:()=>actions.push('audio-leave'),enterGame:()=>actions.push('audio-enter')},BoxInventory:{applyHat(){},refresh(){},init(){}},BoxOnline:{ready:false,room:null,profileChanged(){}},
    BoxAPI:{getProfile:()=>profile,request(path,options){actions.push('request:'+path);return new Promise((resolve,reject)=>requests.push({path,options,resolve,reject}));},adopt(value){actions.push('adopt:'+value.scene);profile=value;context.dispatchEvent(new Event('box:profile',{detail:value}));return profile;},refresh:async()=>profile},
    BoxScenes:{current:'coffee2',scenes:{coffee2:{}},load(scene,options={}){actions.push('scene:'+scene);if(nextEntered){this.current=scene;context.onSceneChanged(scene,'Scene '+scene);context.dispatchEvent(new Event('box:scenechanged',{detail:{id:scene}}));if(deferred)ready=options.onReady;else options.onReady?.();}return nextEntered;}}};
  context.window=context;context.top={location:{replace(){throw Error('bridge must not navigate to login');}}};
  // Execute the production IIFE so scene, frameEpoch, yinweiOpening and the
  // asynchronous canonical-entry helper keep their genuine shared closure.
  // Only the DOM, room presence, authenticated API responses and clock are controlled.
  vm.runInNewContext(source,context);
  const initialListeners=new Map([...listeners].map(([type,rows])=>[type,rows.length]));
  const pendingListeners=()=>[...listeners].reduce((total,[type,rows])=>total+rows.length-(initialListeners.get(type)||0),0);
  const initial=document.createElement('iframe');initial.src='canvas/yinwei/index.html';initial.contentWindow.BoxYinweiDuels={close:()=>actions.push('duel-close')};node('#game2').prepend(initial);actions.length=0;
  return {actions,requests,dialogs,timers,pendingListeners,window:context,frame,profile:()=>profile,ready:()=>ready?.(),close:()=>node('#game2 .close').onclick(),entered:value=>nextEntered=value,
    join(){context.BoxOnline.ready=true;context.BoxOnline.room={server:profile.server,scene:context.BoxScenes.current};context.dispatchEvent(new Event('box:online-count'));},
    ack(patch={}){assert.equal(requests.length,1);requests[0].resolve({profile:{...profile,scene:context.BoxScenes.current,revision:profile.revision+1,...patch}});},
    send:(data,extra={})=>context.dispatchEvent(new Event('message',{origin:context.location.origin,source:frame()?.contentWindow,data,...extra}))};
}
test('closing an embedded real duel requests cancellation before removing its iframe',()=>{
  const x=fixture();x.close();assert.deepEqual(x.actions,['duel-close','audio-leave','hide','remove']);
  const kunta=fixture();kunta.frame().contentWindow.BoxAuthKunta={close:()=>kunta.actions.push('kunta-close')};kunta.close();assert.deepEqual(kunta.actions,['duel-close','kunta-close','audio-leave','hide','remove']);
});
test('only the current same-origin game frame can navigate and open the dojo challenge',async()=>{
  for(const combatMode of [undefined,'kunta']){
    const x=fixture(),message={type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'duels',combatMode};
    x.send(message,{origin:'https://other.invalid'});x.send(message,{source:{}});assert.deepEqual(x.actions,[]);
    x.send(message);assert.equal(x.actions[0],'duel-close');assert.ok(x.actions.indexOf('remove')<x.actions.indexOf('scene:meditationRoom'));assert.equal(x.requests.length,0);assert.equal(x.frame(),null);assert.equal(x.profile().scene,'coffee2');
    x.join();assert.equal(x.requests.length,1);assert.equal(x.requests[0].path,'/api/session');assert.equal(x.requests[0].options.adoptProfile,false);assert.equal(x.frame(),null);assert.equal(x.pendingListeners(),5);
    x.ack();await flush();const url='canvas/yinwei/index.html?view=duels'+(combatMode==='kunta'?'&combatMode=kunta':'');assert.ok(x.actions.includes('open:'+url));assert.equal(x.frame().src,url);assert.equal(x.profile().scene,'meditationRoom');assert.ok(x.actions.indexOf('adopt:meditationRoom')<x.actions.indexOf('open:'+url));assert.equal(x.timers.size,0);assert.equal(x.pendingListeners(),0);
  }
});
test('completed duel close reveals the canonical saved dojo without loading, joining or adopting a different room',async()=>{
 const x=fixture(),oldFrame=x.frame().contentWindow;x.send({type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'duels',combatMode:'kunta'});x.join();x.ack();await flush();const before=JSON.parse(JSON.stringify(x.profile())),room=x.window.BoxOnline.room,currentFrame=x.frame().contentWindow,requestCount=x.requests.length;x.actions.length=0;
 for(const extra of [{origin:'https://other.invalid'},{source:{}},{source:oldFrame}])x.send({type:'box-world-close-game'},extra);assert.deepEqual(x.actions,[]);assert.equal(x.frame().contentWindow,currentFrame);
 x.send({type:'box-world-close-game'});assert.equal(x.frame(),null);assert.deepEqual(x.actions,['audio-leave','hide','remove']);assert.deepEqual(JSON.parse(JSON.stringify(x.profile())),before);assert.equal(x.profile().scene,'meditationRoom');assert.equal(x.window.BoxOnline.room,room);assert.equal(x.requests.length,requestCount);assert.equal(x.pendingListeners(),0);assert.equal(x.timers.size,0);x.send({type:'box-world-close-game'},{source:currentFrame});assert.equal(x.actions.length,3);
});
test('failed and unrelated scene routes cannot launch an arbitrary challenge frame',async()=>{
  for(const [scene,entered] of [['meditationRoom',false],['midao',true],['towerHall',true],['not-a-scene',true]]){const x=fixture();x.entered(entered);x.send({type:'box-world:yinwei-mission-nav',scene,view:'duels'});x.join();assert.equal(x.requests.length,0);assert.equal(x.actions.some(value=>value.startsWith('adopt:')||value.startsWith('open:')),false);assert.equal(x.timers.size,0);assert.equal(x.pendingListeners(),0);}
  for(const patch of [{scene:'coffee2'},{account:'another-player'},{server:4},{revision:undefined}]){
    const x=fixture();x.send({type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'duels'});x.join();x.ack(patch);await flush();assert.equal(x.frame(),null);assert.equal(x.profile().scene,'coffee2');assert.equal(x.actions.some(value=>value.startsWith('adopt:')||value.startsWith('open:')),false);assert.match(x.dialogs.at(-1).text,/场景位置尚未同步/);assert.equal(x.timers.size,0);assert.equal(x.pendingListeners(),0);
  }
});

test('dojo challenge frame opens only after a prepared scene commits',async()=>{
 const x=fixture(true);x.send({type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'duels'});
 assert.ok(x.actions.includes('scene:meditationRoom'));assert.equal(x.actions.some(v=>v.startsWith('open:')),false);x.join();assert.equal(x.requests.length,0);
 x.ready();assert.equal(x.requests.length,1);assert.equal(x.frame(),null);assert.equal(x.profile().scene,'coffee2');x.ack();await flush();assert.ok(x.actions.includes('open:canvas/yinwei/index.html?view=duels'));assert.equal(x.profile().scene,'meditationRoom');assert.equal(x.timers.size,0);assert.equal(x.pendingListeners(),0);
 const closed=fixture(true);closed.send({type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'duels'});closed.join();closed.close();closed.ready();await flush();assert.equal(closed.requests.length,0);assert.equal(closed.frame(),null);assert.equal(closed.timers.size,0);assert.equal(closed.pendingListeners(),0);
 const pending=fixture(true);pending.send({type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'duels'});pending.join();pending.ready();assert.equal(pending.requests.length,1);assert.equal(pending.pendingListeners(),5);assert.equal(pending.timers.size,1);pending.close();assert.equal(pending.pendingListeners(),0);assert.equal(pending.timers.size,0);pending.ack();await flush();assert.equal(pending.frame(),null);assert.equal(pending.profile().scene,'coffee2');assert.equal(pending.actions.some(value=>value.startsWith('adopt:')||value.startsWith('open:')),false);
});

test('third tree navigation opens fixed target 1000 only after artwork, own room and canonical first-floor location agree',async()=>{
 const x=fixture(true),oldFrame=x.frame().contentWindow,message={type:'box-world:yinwei-mission-nav',scene:'tower1F',targetId:1001,view:'generic'};x.send(message,{origin:'https://other.invalid'});x.send(message,{source:{}});assert.deepEqual(x.actions,[]);x.send(message);assert.ok(x.actions.includes('scene:tower1F'));assert.equal(x.frame(),null);x.join();assert.equal(x.requests.length,0);x.ready();assert.equal(x.requests.length,1);assert.equal(x.requests[0].path,'/api/session');assert.equal(x.profile().scene,'coffee2');x.ack();await flush();assert.equal(x.profile().scene,'tower1F');assert.equal(x.frame().src,'canvas/yinwei/tower.html?target=1000');assert.ok(x.actions.indexOf('adopt:tower1F')<x.actions.indexOf('open:canvas/yinwei/tower.html?target=1000'));assert.equal(x.timers.size,0);assert.equal(x.pendingListeners(),0);const before=x.actions.length;x.send({type:'box-world:yinwei-mission-nav',scene:'midao'},{source:oldFrame});assert.equal(x.actions.length,before);assert.equal(x.frame().src,'canvas/yinwei/tower.html?target=1000');
});
test('third tower entry rejects foreign canonical scope and cannot open from a cancelled scene or closed iframe',async()=>{
 for(const patch of [{account:'another-player'},{server:4},{scene:'towerHall'},{revision:undefined}]){const x=fixture(true);x.send({type:'box-world:yinwei-mission-nav',scene:'tower1F'});x.join();x.ready();x.ack(patch);await flush();assert.equal(x.frame(),null,JSON.stringify(patch));assert.equal(x.profile().scene,'coffee2');assert.equal(x.actions.some(value=>value.startsWith('open:')),false);assert.equal(x.timers.size,0);assert.equal(x.pendingListeners(),0);}
 for(const when of ['before-ready','pending-read']){const x=fixture(true);x.send({type:'box-world:yinwei-mission-nav',scene:'tower1F'});x.join();if(when==='pending-read')x.ready();x.close();if(when==='before-ready')x.ready();else x.ack();await flush();assert.equal(x.frame(),null,when);assert.equal(x.actions.some(value=>value.startsWith('open:')),false,when);assert.equal(x.profile().scene,'coffee2');assert.equal(x.timers.size,0);assert.equal(x.pendingListeners(),0);}
});
test('mission refresh hints cross only the current own-account iframe and carry a revision rather than client wins',()=>{
 const x=fixture(),hints=[],oldFrame=x.frame().contentWindow;x.window.addEventListener('box:yinwei-missions-updated',event=>hints.push(event.detail));const valid={type:'box-world:yinwei-missions-updated',account:'bridge-player',revision:14,towerWins:1,ready:true};for(const extra of [{origin:'https://other.invalid'},{source:{}}])x.send(valid,extra);for(const patch of [{account:'another-player'},{revision:'14'},{revision:-1}])x.send({...valid,...patch});assert.deepEqual(hints,[]);x.send(valid);assert.deepEqual(JSON.parse(JSON.stringify(hints)),[{account:'bridge-player',revision:14}]);x.close();x.send({...valid,revision:15},{source:oldFrame});x.send({...valid,revision:15});const before=x.actions.length;x.send({type:'box-world:yinwei-mission-nav',scene:'tower1F'});assert.equal(x.actions.length,before);assert.equal(hints.length,1);assert.equal(x.requests.length,0);assert.equal(x.profile().coins,120);
});

test('solo recommendation navigation uses a fixed URL after joining the saved dojo, not a message-provided opponent',async()=>{
 const x=fixture(),message={type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'sparring',target:'9991234'};
 x.send(message,{source:{}});assert.deepEqual(x.actions,[]);
 x.send(message);assert.equal(x.frame(),null);
 x.join();x.ack();await flush();
 assert.equal(x.frame().src,'canvas/yinwei/sparring.html');assert.equal(x.pendingListeners(),0);
});
