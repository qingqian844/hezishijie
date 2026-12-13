import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../public/legacy/local-travel.js',import.meta.url),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));

function setup(){
  let time=0,timerId=0,current='coffee2',document;
  const timers=new Map(),listeners=new Map(),images=[],events=[];
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  class Element{
    constructor(tag){this.tagName=tag;this.id='';this.children=[];this.parentNode=null;this.attributes=new Map();this.dataset={};this.className='';this.style={setProperty(key,value){this[key]=String(value);}};this.classList={contains:name=>this.className.split(' ').includes(name),add:name=>{if(!this.classList.contains(name))this.className=(this.className+' '+name).trim();},remove:name=>{this.className=this.className.split(' ').filter(value=>value!==name).join(' ');}};}
    get isConnected(){return this===body||!!this.parentNode?.isConnected;}
    append(...children){for(const child of children){child.remove();child.parentNode=this;this.children.push(child);}}
    appendChild(child){this.append(child);return child;}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;if(document?.activeElement===this)document.activeElement=body;}
    contains(node){return this===node||descendants(this).includes(node);}
    setAttribute(key,value){this.attributes.set(key,String(value));}
    getAttribute(key){return this.attributes.get(key)??null;}
    removeAttribute(key){this.attributes.delete(key);}
    focus(){if(this.isConnected)document.activeElement=this;}
  }
  const body=new Element('body'),container=new Element('div'),trigger=new Element('button');container.id='mapContainer';trigger.id='travelTrigger';body.append(container,trigger);
  document={body,activeElement:trigger,createElement:tag=>new Element(tag),getElementById:id=>[body,...descendants(body)].find(node=>node.id===id)||null};
  class Event{
    constructor(type,options={}){this.type=type;Object.assign(this,options);this.defaultPrevented=false;this.stopped=false;}
    preventDefault(){this.defaultPrevented=true;}
    stopImmediatePropagation(){this.stopped=true;}
  }
  class Image{
    constructor(){this.complete=false;this.naturalWidth=0;images.push(this);}
    set src(value){this._src=String(value);}
    get src(){return this._src;}
    load(width=1024){this.complete=true;this.naturalWidth=width;this.onload?.();}
    fail(){this.onerror?.();}
    decode(){return Promise.resolve();}
  }
  function schedule(fn,ms,repeat=false){const id=++timerId;timers.set(id,{id,fn,at:time+Math.max(0,Number(ms)||0),repeat,ms:Math.max(1,Number(ms)||1)});return id;}
  function tick(ms){
    const end=time+ms;
    for(;;){
      const next=[...timers.values()].filter(timer=>timer.at<=end).sort((a,b)=>a.at-b.at||a.id-b.id)[0];
      if(!next)break;time=next.at;
      if(next.repeat)next.at+=next.ms;else timers.delete(next.id);
      next.fn();
    }
    time=end;
  }
  const profile={account:'owned-account',scene:'coffee2',coins:777,inventory:{gems:[],spirits:[]},position:{scene:'coffee2',x:420,y:380}};
  const context={document,Image,CustomEvent:Event,console,performance:{now:()=>time},getComputedStyle:node=>node.computedStyle||node.style,BoxGame:{profile},
    BoxScenes:{scenes:{coffee2:{name:'咖啡馆2楼'},coffee:{name:'咖啡馆'},farm:{name:'农场'},home:{name:'小家'},garage:{name:'车库'},shichang01:{name:'绿岛'}},get current(){return current;},load(){throw Error('Controller must not call BoxScenes.load');}},
    setTimeout:(fn,ms)=>schedule(fn,ms),clearTimeout:id=>timers.delete(id),setInterval:(fn,ms)=>schedule(fn,ms,true),clearInterval:id=>timers.delete(id),
    addEventListener(type,fn,options){const rows=listeners.get(type)||[];rows.push({fn,capture:options===true||!!options?.capture});listeners.set(type,rows);},
    removeEventListener(type,fn){listeners.set(type,(listeners.get(type)||[]).filter(row=>row.fn!==fn));},
    dispatchEvent(event){events.push(event);for(const row of [...(listeners.get(event.type)||[])].sort((a,b)=>Number(b.capture)-Number(a.capture))){row.fn(event);if(event.stopped)break;}return !event.defaultPrevented;}};
  context.window=context;vm.runInNewContext(source,context,{filename:'local-travel.js'});
  return {api:context.BoxTravel,context,document,container,trigger,profile,images,timers,events,tick,get:id=>document.getElementById(id),
    event:(type,options={})=>new Event(type,options),
    setScene(id,dispatch=true){current=id;if(dispatch)context.dispatchEvent(new Event('box:scenechanged',{detail:{id}}));},
    input(type='keydown'){const event=new Event(type,{key:'ArrowRight'});context.dispatchEvent(event);return event;},
    finishEvents:()=>events.filter(event=>event.type==='box:travelfinish').map(event=>event.detail)};
}

test('invalid, current and prototype/path targets cannot start or alter scene/profile',()=>{
  const e=setup(),snapshot=JSON.stringify(e.profile);let commits=0;
  for(const target of ['coffee2','missing','constructor','../farm',{},null,Infinity])assert.equal(e.api.travel(target,{commit:()=>commits++}),false);
  assert.equal(e.api.travel('farm'),false);assert.equal(e.api.travel('farm',null),false);
  assert.equal(e.api.active,false);assert.equal(e.get('travelTransition'),null);assert.equal(e.timers.size,0);assert.equal(e.images.length,0);assert.equal(commits,0);assert.equal(JSON.stringify(e.profile),snapshot);
});

test('successful preload still waits the full duration, locks inputs, and commits exactly once',async()=>{
  const e=setup(),snapshot=JSON.stringify(e.profile);let starts=0,commits=0,gameInputs=0,finish;
  e.context.addEventListener('keydown',()=>gameInputs++);
  assert.equal(e.api.travel('farm',{onStart:()=>starts++,commit:target=>{assert.equal(target,'farm');commits++;e.setScene(target);assert.equal(e.api.active,true,'own synchronous scene event retains transition until commit returns');return true;},onFinish:result=>finish=result}),true);
  assert.equal(starts,1);assert.equal(e.api.active,true);assert.equal(e.get('travelTitle').textContent,'正在前往农场');assert.equal(e.images[0].src,'/map/restored/farm-v2.png');
  assert.equal(e.container.getAttribute('aria-busy'),'true');assert.equal(e.container.classList.contains('travel-active'),true);assert.equal(e.document.activeElement,e.get('travelTransition'));
  assert.equal(e.input().defaultPrevented,true);assert.equal(e.input('click').stopped,true);assert.equal(gameInputs,0);
  e.images[0].load();await flush();e.tick(1999);await flush();assert.equal(commits,0);assert.equal(e.context.BoxScenes.current,'coffee2');assert.equal(JSON.stringify(e.profile),snapshot);
  e.tick(1);await flush();assert.equal(commits,1);assert.equal(e.api.active,false);assert.equal(e.get('travelTransition'),null);assert.equal(e.container.getAttribute('aria-busy'),null);assert.equal(e.container.classList.contains('travel-active'),false);assert.equal(e.document.activeElement,e.trigger);
  assert.equal(finish.committed,true);assert.equal(finish.reason,'completed');assert.equal(e.finishEvents().length,1);assert.equal(e.timers.size,0);assert.equal(e.input().defaultPrevented,false);assert.equal(gameInputs,1);
  e.tick(20000);await flush();assert.equal(commits,1);assert.equal(JSON.stringify(e.profile),snapshot);
});

test('elapsed animation keeps waiting for the real target image and never advances room early',async()=>{
  const e=setup();let commits=0;
  e.api.travel('coffee',{commit:()=>commits++});e.tick(2600);await flush();
  assert.equal(e.api.active,true);assert.equal(commits,0);assert.equal(e.context.BoxScenes.current,'coffee2');assert.equal(e.get('travelProgress').getAttribute('aria-valuenow'),'95');
  e.images[0].load();await flush();assert.equal(commits,1);assert.equal(e.api.active,false);assert.equal(e.timers.size,0);
});

test('same or different reentrant requests do not start another loader or duplicate commit',async()=>{
  const e=setup();let starts=0,commits=0;
  const options={onStart:()=>starts++,commit:target=>{commits++;e.setScene(target);}};
  assert.equal(e.api.travel('farm',options),true);assert.equal(e.api.travel('farm',options),false);assert.equal(e.api.travel('home',options),false);assert.equal(e.images.length,1);assert.equal(starts,1);
  e.images[0].load();await flush();e.tick(2000);await flush();assert.equal(commits,1);assert.equal(e.api.travel('farm',options),false);assert.equal(starts,1);
});

test('configured group artwork and extra assets retain authoritative target image preload',async()=>{
  const e=setup();let commits=0;
  e.api.profiles.train={duration:1200,vehicleSrc:'/legacy/UI/travel/train.png',backdrop:'/map/current/home.png',assets:target=>['/legacy/map/npc/'+target+'.png']};e.api.resolve=()=> 'train';e.context.BoxScenes.assetFor=target=>'/map/current/'+target+'.png';
  e.api.travel('home',{commit:()=>commits++});
  assert.equal(e.get('travelTransition').dataset.profile,'train');assert.equal(e.get('travelTransition').style['--travel-duration'],'1200ms');assert.equal(e.get('travelTransition').style['--travel-backdrop'],'url("/map/current/home.png")');assert.equal(e.get('travelVehicle').src,'/legacy/UI/travel/train.png');assert.deepEqual(e.images.map(image=>image.src),['/map/current/home.png','/legacy/map/npc/home.png']);
  e.images[0].load();await flush();e.tick(1200);await flush();assert.equal(commits,0);e.images[1].load();await flush();assert.equal(commits,1);assert.equal(e.timers.size,0);
});

test('a failed required preload cancels without committing and detaches other pending loads',async()=>{
  const e=setup();let commits=0;e.api.profiles.default.assets=['/legacy/map/npc/required.png'];
  e.api.travel('farm',{commit:()=>commits++});e.images[1].fail();await flush();
  assert.equal(e.api.active,false);assert.equal(commits,0);assert.equal(e.context.BoxScenes.current,'coffee2');assert.equal(e.finishEvents()[0].reason,'preload-error');assert.equal(e.get('travelTransition'),null);assert.equal(e.timers.size,0);
  assert.ok(e.images.every(image=>image.onload===null&&image.onerror===null));e.tick(20000);await flush();assert.equal(commits,0);
});

test('a stalled or empty required image cannot commit and releases its input lock',async()=>{
  for(const mode of ['timeout','empty','decode-failed']){
    const e=setup();let commits=0;e.api.profiles.default.preloadTimeout=500;
    e.api.travel('farm',{commit:()=>commits++});
    if(mode==='empty')e.images[0].load(0);
    else if(mode==='decode-failed'){e.images[0].decode=()=>Promise.reject(Error('Invalid decoded image'));e.images[0].load();}
    else e.tick(500);
    await flush();assert.equal(e.api.active,false,mode);assert.equal(commits,0,mode);assert.equal(e.timers.size,0,mode);assert.equal(e.input().defaultPrevented,false,mode);assert.equal(e.finishEvents()[0].reason,mode==='timeout'?'timeout':'preload-error',mode);
  }
});

test('cancel is idempotent and restores preexisting container state without a scene switch',async()=>{
  const e=setup();e.container.classList.add('travel-active');e.container.setAttribute('aria-busy','false');let commits=0;
  e.api.travel('farm',{commit:()=>commits++});e.images[0].load();await flush();e.tick(400);
  assert.equal(e.api.cancel('new-route'),true);assert.equal(e.api.cancel(),false);assert.equal(e.container.classList.contains('travel-active'),true);assert.equal(e.container.getAttribute('aria-busy'),'false');assert.equal(e.document.activeElement,e.trigger);assert.equal(e.finishEvents()[0].reason,'new-route');
  e.tick(20000);await flush();assert.equal(commits,0);assert.equal(e.context.BoxScenes.current,'coffee2');assert.equal(e.timers.size,0);assert.equal(e.finishEvents().length,1);
});

test('cancelled old image/decode callbacks cannot complete or remove a newer trip',async()=>{
  const e=setup();let commits=0,releaseDecode;
  e.api.travel('farm',{commit:()=>{throw Error('Stale commit');}});const stale=e.images[0],oldLoad=stale.onload,oldError=stale.onerror;
  stale.decode=()=>new Promise(resolve=>releaseDecode=resolve);stale.load();await flush();e.tick(500);e.api.cancel('superseded');
  e.api.travel('home',{commit:()=>commits++});e.images[1].load();await flush();
  oldLoad();oldError();releaseDecode();await flush();assert.equal(e.api.active,true);assert.equal(e.get('travelTransition').dataset.target,'home');assert.equal(commits,0);
  e.tick(1500);await flush();assert.equal(commits,0);e.tick(500);await flush();assert.equal(commits,1);assert.equal(e.api.active,false);assert.equal(e.finishEvents().length,2);assert.equal(e.finishEvents()[1].target,'home');
});

test('any externally emitted scene change cancels a pending trip, including the same destination',async()=>{
  for(const destination of ['home','farm']){
    const e=setup();let commits=0;
    e.api.travel('farm',{commit:()=>commits++});e.images[0].load();await flush();e.tick(1000);e.setScene(destination);
    assert.equal(e.api.active,false);assert.equal(e.finishEvents()[0].reason,'scenechanged');e.tick(20000);await flush();assert.equal(commits,0);assert.equal(e.context.BoxScenes.current,destination);assert.equal(e.timers.size,0);
  }
});

test('an unannounced origin change is rechecked at commit time',async()=>{
  const e=setup();let commits=0;e.api.travel('farm',{commit:()=>commits++});e.images[0].load();await flush();e.setScene('home',false);e.tick(2000);await flush();
  assert.equal(commits,0);assert.equal(e.api.active,false);assert.equal(e.finishEvents()[0].reason,'scenechanged');assert.equal(e.context.BoxScenes.current,'home');
});

test('pagehide clears all listeners, timers and late preload completion without restoring focus',async()=>{
  const e=setup();let commits=0;e.api.travel('farm',{commit:()=>commits++});const image=e.images[0],late=image.onload;
  e.context.dispatchEvent(e.event('pagehide'));assert.equal(e.api.active,false);assert.equal(e.timers.size,0);assert.equal(e.get('travelTransition'),null);assert.notEqual(e.document.activeElement,e.trigger);assert.equal(e.finishEvents()[0].reason,'pagehide');assert.equal(e.input().defaultPrevented,false);
  image.naturalWidth=1024;late();e.tick(20000);await flush();assert.equal(commits,0);assert.equal(e.finishEvents().length,1);
});

test('failed, false or rejected commit cleans up once and never retries',async()=>{
  for(const mode of ['throw','false','reject']){
    const e=setup();let commits=0;
    e.api.travel('farm',{commit:()=>{commits++;if(mode==='throw')throw Error('Scene rejected');return mode==='false'?false:Promise.reject(Error('Scene rejected'));}});e.images[0].load();await flush();e.tick(2000);await flush();
    assert.equal(commits,1,mode);assert.equal(e.api.active,false,mode);assert.equal(e.finishEvents()[0].committed,false,mode);assert.equal(e.finishEvents()[0].reason,mode==='false'?'commit-failed':'commit-error',mode);assert.equal(e.timers.size,0,mode);assert.equal(e.input().defaultPrevented,false,mode);
    e.tick(20000);await flush();assert.equal(commits,1,mode);assert.equal(e.finishEvents().length,1,mode);
  }
});

test('a cancelling or failing start hook leaves no timers, loading requests or input lock',async()=>{
  for(const mode of ['cancel','throw']){
    const e=setup();let commits=0;
    assert.equal(e.api.travel('farm',{onStart:()=>{if(mode==='throw')throw Error('Cannot pause movement');e.api.cancel('start-cancelled');},commit:()=>commits++}),true);
    await flush();assert.equal(e.api.active,false);assert.equal(e.images.length,0);assert.equal(e.timers.size,0);assert.equal(commits,0);assert.equal(e.input().defaultPrevented,false);assert.equal(e.finishEvents()[0].reason,mode==='cancel'?'start-cancelled':'start-error');
  }
});

test('decorative artwork falls back once and its failure never substitutes for target preload',async()=>{
  const e=setup();let commits=0;e.api.profiles.farm={vehicleSrc:'/legacy/UI/travel/train.png'};
  e.api.travel('farm',{commit:()=>commits++});const vehicle=e.get('travelVehicle');vehicle.onerror();
  assert.equal(vehicle.src,e.api.profiles.default.fallbackSrc);assert.equal(vehicle.dataset.fallback,'true');vehicle.onerror();assert.equal(vehicle.hidden,true);
  e.tick(2000);await flush();assert.equal(commits,0);assert.equal(e.api.active,true);e.images[0].load();await flush();assert.equal(commits,1);
  const fallbackOnly=setup();fallbackOnly.api.travel('farm',{commit(){}});const fallback=fallbackOnly.get('travelVehicle');fallback.src='http://travel.test'+fallbackOnly.api.profiles.default.fallbackSrc;fallback.onerror();assert.equal(fallback.hidden,true,'normal browser absolute src does not retry the same fallback');assert.equal(fallback.dataset.fallback,undefined);fallbackOnly.api.cancel();
});

test('waitForAssets waits for target and vehicle decode before starting the full motion duration',async()=>{
  const e=setup(),snapshot=JSON.stringify(e.profile);let commits=0,starts=0,releaseVehicle;
  const vehicleSrc='/legacy/UI/travel/train.png';e.api.profiles.farm={waitForAssets:true,vehicleSrc,assets:[vehicleSrc]};
  e.api.travel('farm',{onStart:()=>starts++,commit:target=>{commits++;e.setScene(target);return true;}});
  const layer=e.get('travelTransition');assert.equal(layer.dataset.phase,'loading');assert.equal(e.get('travelProgress').getAttribute('aria-valuenow'),'0');assert.deepEqual(e.images.map(image=>image.src),['/map/restored/farm-v2.png',vehicleSrc]);assert.equal(e.timers.size,1,'only preload timeout runs in loading phase');
  e.tick(3000);await flush();assert.equal(commits,0);assert.equal(layer.dataset.phase,'loading');assert.equal(e.context.BoxScenes.current,'coffee2');
  e.images[0].load();await flush();assert.equal(e.get('travelProgress').getAttribute('aria-valuenow'),'10');assert.equal(layer.dataset.phase,'loading');
  e.images[1].decode=()=>new Promise(resolve=>releaseVehicle=resolve);e.images[1].load();await flush();e.tick(500);assert.equal(layer.dataset.phase,'loading');assert.equal(e.get('travelProgress').getAttribute('aria-valuenow'),'10','network load alone does not count undecoded vehicle');assert.equal(commits,0);
  releaseVehicle();await flush();assert.equal(layer.dataset.phase,'travel');assert.equal(layer.dataset.waiting,undefined);assert.equal(e.get('travelProgress').getAttribute('aria-valuenow'),'20');assert.equal(e.timers.size,2,'motion interval and complete-duration timer replace preload timeout');assert.equal(e.input().defaultPrevented,true);assert.equal(JSON.stringify(e.profile),snapshot);
  e.tick(1999);await flush();assert.equal(commits,0);assert.equal(e.context.BoxScenes.current,'coffee2');e.tick(1);await flush();assert.equal(commits,1);assert.equal(starts,1);assert.equal(e.api.active,false);assert.equal(e.finishEvents().length,1);assert.equal(e.finishEvents()[0].reason,'completed');assert.equal(e.timers.size,0);assert.equal(JSON.stringify(e.profile),snapshot);
});

test('loading-phase cancel and late decode cannot start motion or alter a replacement waiting trip',async()=>{
  const e=setup();let commits=0,releaseOld;
  e.api.profiles.default.waitForAssets=true;e.api.profiles.default.vehicleSrc='/legacy/UI/travel/train.png';
  e.api.travel('farm',{commit(){throw Error('Cancelled loading trip committed');}});const oldLayer=e.get('travelTransition'),oldImage=e.images[1],oldLoad=oldImage.onload,oldError=oldImage.onerror;
  e.images[0].load();oldImage.decode=()=>new Promise(resolve=>releaseOld=resolve);oldImage.load();await flush();e.tick(700);assert.equal(oldLayer.dataset.phase,'loading');assert.equal(e.api.cancel('superseded'),true);assert.equal(e.timers.size,0);assert.equal(e.input().defaultPrevented,false);
  e.api.travel('home',{commit:()=>commits++});const newLayer=e.get('travelTransition');oldLoad();oldError();releaseOld();await flush();
  assert.equal(newLayer.dataset.phase,'loading');assert.equal(e.get('travelProgress').getAttribute('aria-valuenow'),'0');assert.equal(oldLayer.dataset.phase,'loading');assert.equal(oldLayer.isConnected,false);assert.equal(e.timers.size,1);
  e.images[2].load();e.images[3].load();await flush();assert.equal(newLayer.dataset.phase,'travel');e.tick(1999);await flush();assert.equal(commits,0);e.tick(1);await flush();assert.equal(commits,1);assert.equal(e.finishEvents().length,2);assert.equal(e.finishEvents()[1].target,'home');assert.equal(e.timers.size,0);
});

test('loading-phase external scene changes and pagehide cancel without leaving timers or input locks',async()=>{
  for(const reason of ['scenechanged','pagehide']){
    const e=setup();let commits=0;e.api.profiles.default.waitForAssets=true;e.api.profiles.default.vehicleSrc='/legacy/UI/travel/train.png';
    e.api.travel('farm',{commit:()=>commits++});const layer=e.get('travelTransition'),late=e.images[1].onload;e.images[0].load();await flush();
    if(reason==='scenechanged')e.setScene('farm');else e.context.dispatchEvent(e.event('pagehide'));
    assert.equal(e.api.active,false,reason);assert.equal(layer.dataset.phase,'loading',reason);assert.equal(layer.isConnected,false,reason);assert.equal(e.finishEvents()[0].reason,reason);assert.equal(e.timers.size,0,reason);assert.equal(e.input().defaultPrevented,false,reason);assert.ok(e.images.every(image=>image.onload===null&&image.onerror===null),reason);
    e.images[1].naturalWidth=1024;late();e.tick(20000);await flush();assert.equal(commits,0,reason);assert.equal(e.finishEvents().length,1,reason);
  }
});

test('loading-phase vehicle preload errors and timeouts retain origin and never begin motion',async()=>{
  for(const mode of ['failed','decode-failed','timeout']){
    const e=setup();let commits=0;e.api.profiles.default.waitForAssets=true;e.api.profiles.default.vehicleSrc='/legacy/UI/travel/train.png';e.api.profiles.default.preloadTimeout=500;
    e.api.travel('farm',{commit:()=>commits++});const layer=e.get('travelTransition');e.images[0].load();await flush();
    if(mode==='failed')e.images[1].fail();else if(mode==='decode-failed'){e.images[1].decode=()=>Promise.reject(Error('Bad vehicle decode'));e.images[1].load();}else e.tick(500);
    await flush();assert.equal(e.api.active,false,mode);assert.equal(e.context.BoxScenes.current,'coffee2',mode);assert.equal(layer.dataset.phase,'loading',mode);assert.equal(layer.isConnected,false,mode);assert.equal(e.finishEvents()[0].reason,mode==='timeout'?'timeout':'preload-error',mode);assert.equal(e.timers.size,0,mode);assert.equal(e.input().defaultPrevented,false,mode);e.tick(20000);await flush();assert.equal(commits,0,mode);
  }
});

test('loading completion rechecks an unannounced origin change before starting travel animation',async()=>{
  const e=setup();let commits=0;e.api.profiles.default.waitForAssets=true;e.api.profiles.default.vehicleSrc='/legacy/UI/travel/train.png';
  e.api.travel('farm',{commit:()=>commits++});const layer=e.get('travelTransition');e.images[0].load();await flush();e.setScene('home',false);e.images[1].load();await flush();
  assert.equal(commits,0);assert.equal(e.api.active,false);assert.equal(layer.dataset.phase,'loading');assert.equal(layer.isConnected,false);assert.equal(e.context.BoxScenes.current,'home');assert.equal(e.finishEvents()[0].reason,'scenechanged');assert.equal(e.timers.size,0);assert.equal(e.input().defaultPrevented,false);
});

test('in-place travel keeps the actual scene visible, reads computed avatar feet and never moves the avatar itself',async()=>{
  const e=setup(),avatar=e.document.createElement('div'),snapshot=JSON.stringify(e.profile);avatar.id='move';avatar.style.left='90px';avatar.style.top='120px';avatar.computedStyle={left:'321.5px',top:'144.25px'};e.container.appendChild(avatar);
  e.api.profiles.farm={inPlace:true,waitForAssets:true,vehicleSrc:'/legacy/UI/travel/train.png',backdrop:'/map/farm.jpg'};let ready,commits=0,starts=0;
  e.api.travel('farm',{onStart:()=>starts++,onReady:detail=>{ready=detail;assert.equal(e.get('travelTransition').dataset.phase,'travel');assert.equal(e.timers.size,2);},commit:()=>commits++});
  const layer=e.get('travelTransition');assert.equal(layer.classList.contains('travel-in-place'),true);assert.equal(layer.style.background,'transparent');assert.equal(layer.children.find(child=>child.className==='travel-stars').hidden,true);assert.equal(e.get('travelTitle').classList.contains('travel-sr-only'),true);assert.equal(e.get('travelProgress').classList.contains('travel-sr-only'),true);assert.equal(e.get('travelProgress').hidden,undefined,'progress remains in the accessibility tree');assert.equal(e.get('travelProgress').getAttribute('role'),'progressbar');assert.equal(layer.style['--travel-anchor-x'],'346.5px');assert.equal(layer.style['--travel-anchor-y'],'209.25px');assert.equal(ready,undefined);
  e.tick(500);avatar.computedStyle={left:'410.25px',top:'223.5px'};e.images.forEach(image=>image.load());await flush();
  assert.equal(ready.target,'farm');assert.equal(ready.origin,'coffee2');assert.equal(ready.duration,2000);assert.equal(ready.started,500);assert.equal(ready.inPlace,true);assert.equal(ready.anchor.x,435.25);assert.equal(ready.anchor.y,288.5);assert.equal(layer.style['--travel-anchor-x'],'435.25px');assert.equal(layer.style['--travel-anchor-y'],'288.5px');assert.equal(avatar.style.left,'90px');assert.equal(avatar.style.top,'120px');assert.equal(JSON.stringify(e.profile),snapshot);assert.equal(e.input().defaultPrevented,true);
  e.tick(1999);await flush();assert.equal(commits,0);e.tick(1);await flush();assert.equal(commits,1);assert.equal(starts,1);assert.equal(e.api.active,false);assert.equal(avatar.isConnected,true);assert.equal(avatar.style.left,'90px');assert.equal(JSON.stringify(e.profile),snapshot);
});

test('onReady cancellation clears already-started motion and never commits',async()=>{
  const e=setup();let ready=0,commits=0;e.api.profiles.default.waitForAssets=true;
  e.api.travel('farm',{onReady:()=>{ready++;assert.equal(e.timers.size,2);assert.equal(e.api.cancel('boarding-cancelled'),true);},commit:()=>commits++});assert.equal(ready,0);
  e.images.forEach(image=>image.load());await flush();assert.equal(ready,1);assert.equal(e.api.active,false);assert.equal(e.timers.size,0);assert.equal(e.get('travelTransition'),null);assert.equal(e.document.activeElement,e.trigger);assert.equal(e.input().defaultPrevented,false);assert.equal(e.finishEvents()[0].reason,'boarding-cancelled');
  e.tick(20000);await flush();assert.equal(commits,0);assert.equal(ready,1);assert.equal(e.finishEvents().length,1);
});

test('onReady throwing releases the overlay, input and timers without a commit or retry',async()=>{
  const e=setup();let ready=0,commits=0;e.api.profiles.default.waitForAssets=true;
  e.api.travel('farm',{onReady:()=>{ready++;throw Error('Boarding failed');},commit:()=>commits++});e.images.forEach(image=>image.load());await flush();
  assert.equal(ready,1);assert.equal(e.api.active,false);assert.equal(e.timers.size,0);assert.equal(e.input().defaultPrevented,false);assert.equal(e.document.activeElement,e.trigger);assert.equal(e.finishEvents()[0].reason,'ready-error');assert.equal(e.finishEvents()[0].error.message,'Boarding failed');assert.equal(e.finishEvents()[0].committed,false);
  e.tick(20000);await flush();assert.equal(commits,0);assert.equal(e.finishEvents().length,1);assert.equal(ready,1);
});

test('a trip started after onReady cancels its predecessor keeps its own loading phase and timers',async()=>{
  const e=setup();let oldReady=0,newReady=0,commits=0;e.api.profiles.default.waitForAssets=true;
  e.api.travel('farm',{onReady:()=>{oldReady++;e.api.cancel('new-trip');assert.equal(e.api.travel('home',{onReady:()=>newReady++,commit:()=>commits++}),true);},commit(){throw Error('Cancelled predecessor committed');}});
  e.images[0].load();e.images[1].load();await flush();assert.equal(oldReady,1);assert.equal(newReady,0);assert.equal(e.api.active,true);assert.equal(e.get('travelTransition').dataset.target,'home');assert.equal(e.get('travelTransition').dataset.phase,'loading');assert.equal(e.timers.size,1);
  e.images[2].load();e.images[3].load();await flush();assert.equal(newReady,1);assert.equal(e.get('travelTransition').dataset.phase,'travel');e.tick(2000);await flush();assert.equal(commits,1);assert.equal(e.api.active,false);assert.equal(e.timers.size,0);assert.equal(e.finishEvents().length,2);
});

test('parallel default mode notifies onReady once after decoding without restarting its original duration',async()=>{
  const e=setup();let ready=0,commits=0,detail;
  e.api.travel('farm',{onReady:value=>{ready++;detail=value;},commit:()=>commits++});assert.equal(ready,0);e.tick(800);e.images[0].load();await flush();assert.equal(ready,1);assert.equal(detail.started,0);assert.equal(detail.duration,2000);assert.equal(detail.inPlace,false);assert.equal(detail.anchor,null);assert.equal(e.get('travelTransition').classList.contains('travel-in-place'),false);
  e.tick(1199);await flush();assert.equal(commits,0);e.tick(1);await flush();assert.equal(commits,1);assert.equal(ready,1);assert.equal(e.timers.size,0);
});

test('cancelling or rejecting the loading phase never invokes onReady through late resource callbacks',async()=>{
  for(const outcome of ['cancel','error']){
    const e=setup();let ready=0,commits=0;e.api.profiles.default.waitForAssets=true;
    e.api.travel('farm',{onReady:()=>ready++,commit:()=>commits++});const late=e.images[1].onload;
    if(outcome==='cancel')e.api.cancel();else e.images[0].fail();await flush();e.images[1].naturalWidth=1024;late();e.tick(20000);await flush();assert.equal(ready,0,outcome);assert.equal(commits,0,outcome);assert.equal(e.timers.size,0,outcome);assert.equal(e.api.active,false,outcome);assert.equal(e.input().defaultPrevented,false,outcome);
  }
});


const stages={enter:750,open:1200,depart:2100,close:250,leave:900};
function stagedProfile(extra={}){return {duration:3250,inPlace:true,vehicleSrc:'/legacy/UI/travel/train.png',stages:{...stages},...extra};}
test('invalid stage schedules cannot request assets or lock inputs',()=>{
  for(const bad of [{},[],{...stages,enter:-1},{...stages,open:700},{...stages,depart:1000},{...stages,close:NaN},{...stages,leave:Infinity}]){
    const e=setup();e.api.profiles.farm=stagedProfile({stages:bad});assert.equal(e.api.travel('farm',{commit(){}}),false);assert.equal(e.images.length,0);assert.equal(e.timers.size,0);assert.equal(e.input().defaultPrevented,false);
  }
});
test('decoded staged motion follows fixed arrival, parking, open, close and departure times',async()=>{
  const e=setup();e.api.profiles.farm=stagedProfile({waitForAssets:false});let detail,commits=0,decode;
  e.api.travel('farm',{onReady(value){detail=value;},commit:()=>commits++});
  const layer=e.get('travelTransition');e.images[0].load();e.images[1].decode=()=>new Promise(resolve=>decode=resolve);e.images[1].load();await flush();e.tick(5000);
  assert.equal(layer.dataset.phase,'loading');assert.equal(detail,undefined);assert.equal(layer.dataset.stage,undefined);decode();await flush();
  assert.equal(detail.staged,true);assert.deepEqual({...detail.stages},stages);assert.equal(layer.dataset.stage,'arriving');
  e.tick(749);assert.equal(layer.dataset.stage,'arriving');e.tick(1);assert.equal(layer.dataset.stage,'boarding');
  e.tick(449);assert.equal(layer.classList.contains('travel-door-open'),false);e.tick(1);assert.equal(layer.classList.contains('travel-door-open'),true);
  e.tick(899);assert.equal(layer.dataset.stage,'boarding');e.tick(1);assert.equal(layer.dataset.stage,'closing');assert.equal(layer.classList.contains('travel-door-open'),false);
  e.tick(249);assert.equal(layer.dataset.stage,'closing');e.tick(1);assert.equal(layer.dataset.stage,'departing');
  e.tick(899);await flush();assert.equal(commits,0);e.tick(1);await flush();assert.equal(commits,1);assert.equal(e.timers.size,0);assert.equal(e.api.active,false);
});
test('a pending onReady promise and any avatar position never delay fixed staged departure or commit',async()=>{
  for(const coordinates of [[5,155],[970,490]]){
    const e=setup(),avatar=e.document.createElement('div');avatar.id='move';avatar.style.left=coordinates[0]+'px';avatar.style.top=coordinates[1]+'px';e.container.appendChild(avatar);
    e.api.profiles.farm=stagedProfile();let commits=0,resolve;e.api.travel('farm',{onReady:()=>new Promise(done=>resolve=done),commit:()=>commits++});e.images.forEach(image=>image.load());await flush();
    e.tick(2100);assert.equal(e.get('travelTransition').dataset.stage,'closing');assert.equal(avatar.style.left,coordinates[0]+'px');assert.equal(avatar.style.top,coordinates[1]+'px');
    e.tick(1149);await flush();assert.equal(commits,0);e.tick(1);await flush();assert.equal(commits,1);assert.equal(e.timers.size,0);assert.equal(e.get('travelTransition'),null);
    resolve();await flush();assert.equal(e.finishEvents().length,1);
  }
});
test('onReady rejection propagates a ready error without unhandled rejection or a scene commit',async()=>{
  const e=setup();e.api.profiles.farm=stagedProfile();let commits=0;
  e.api.travel('farm',{onReady:()=>Promise.reject(Error('Ready failed')),commit:()=>commits++});e.images.forEach(image=>image.load());await flush();
  assert.equal(e.finishEvents()[0].reason,'ready-error');assert.equal(e.timers.size,0);assert.equal(e.input().defaultPrevented,false);e.tick(20000);assert.equal(commits,0);
});
test('cancel in every stage clears timers and queued callbacks cannot alter the next trip',async()=>{
  for(const [at,stage] of [[100,'arriving'],[800,'boarding'],[1300,'boarding'],[2150,'closing'],[2400,'departing']]){
    const e=setup();e.api.profiles.farm=stagedProfile();let old=0,commits=0;e.api.travel('farm',{commit:()=>old++});e.images.forEach(image=>image.load());await flush();e.tick(at);assert.equal(e.get('travelTransition').dataset.stage,stage);
    const late=[...e.timers.values()].map(timer=>timer.fn);e.api.cancel();assert.equal(e.timers.size,0);e.api.travel('home',{commit:()=>commits++});const layer=e.get('travelTransition'),count=e.timers.size;late.forEach(fn=>fn());
    assert.equal(e.get('travelTransition'),layer);assert.equal(e.timers.size,count);e.images.at(-1).load();await flush();e.tick(2000);await flush();assert.equal(old,0);assert.equal(commits,1);assert.equal(e.timers.size,0);
  }
});
test('a rejected old readiness promise cannot cancel a replacement trip or cause an unhandled rejection',async()=>{
  const e=setup();e.api.profiles.farm=stagedProfile();let reject,commits=0;
  e.api.travel('farm',{onReady:()=>new Promise((_,no)=>reject=no),commit(){throw Error('Old commit');}});e.images.forEach(image=>image.load());await flush();e.api.cancel();
  e.api.travel('home',{commit:()=>commits++});const layer=e.get('travelTransition');reject(Error('Old failure'));await flush();assert.equal(e.get('travelTransition'),layer);assert.equal(e.api.active,true);
  e.images.at(-1).load();await flush();e.tick(2000);await flush();assert.equal(commits,1);assert.equal(e.finishEvents().length,2);
});
test('staged scene changes and pagehide stop all phases without committing stale targets',async()=>{
  for(const outcome of ['scenechanged','pagehide','silent']){
    const e=setup();e.api.profiles.farm=stagedProfile();let commits=0;e.api.travel('farm',{commit:()=>commits++});e.images.forEach(image=>image.load());await flush();e.tick(1300);
    if(outcome==='pagehide')e.context.dispatchEvent(e.event('pagehide'));else e.setScene('home',outcome!=='silent');e.tick(20000);await flush();
    assert.equal(commits,0);assert.equal(e.api.active,false);assert.equal(e.timers.size,0);assert.equal(e.input().defaultPrevented,false);assert.equal(e.finishEvents()[0].reason,outcome==='pagehide'?'pagehide':'scenechanged');
  }
});
