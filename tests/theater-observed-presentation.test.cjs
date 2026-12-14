const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const legacy=path.resolve(__dirname,'../public/legacy'),source=fs.readFileSync(path.join(legacy,'local-theater.js'),'utf8');
const settle=()=>new Promise(setImmediate),copy=value=>JSON.parse(JSON.stringify(value));

// Run the real controller against manual HTTP acknowledgements and a clock.
// Avatar calls are observed here; their SVG renderer has its separate runtime
// tests. This fixture does not claim browser pixels or actual Cookie transport.
function setup(catalog,{account='1000001',serverClock=100000,native=true}={}){
  let now=0,id=0,profile={account,name:'私有昵称-'+account,server:120,scene:'home',visitOwner:account==='1000001'?'':'1000001',revision:0,coins:3000,skin:'#add8e6',inventory:{caps:[],items:[],spirits:[]}};
  const requests=[],listeners=new Map(),intervals=new Map(),timeouts=new Map(),avatars=[];
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]),dataKey=key=>key.replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase());
  function matches(node,selector){selector=selector.trim();if(selector.startsWith('.'))return node.className.split(/\s+/).includes(selector.slice(1));if(selector.startsWith('#'))return node.id===selector.slice(1);if(selector==='[tabindex="0"]')return node.tabIndex===0;const data=selector.match(/^\[data-([\w-]+)="([^"]+)"\]$/);if(data)return node.dataset[dataKey(data[1])]===data[2];if(selector.endsWith(':not(:disabled)'))return node.tagName===selector.split(':')[0]&&!node.disabled;return node.tagName===selector;}
  class Element{
    constructor(tag){this.tagName=tag;this.className='';this.children=[];this.parentNode=null;this.attributes={};this.dataset={};this.style={};this.events={};this.disabled=false;this.hidden=false;this._text='';this.tabIndex=-1;}
    get isConnected(){return this===document.body||!!this.parentNode?.isConnected;}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}set textContent(value){this.replaceChildren();this._text=String(value);}
    append(...nodes){for(const node of nodes){node.remove();node.parentNode=this;this.children.push(node);}}
    appendChild(node){this.append(node);return node;}
    insertBefore(node,reference){node.remove();const index=this.children.indexOf(reference);assert.ok(index>=0);node.parentNode=this;this.children.splice(index,0,node);return node;}
    replaceChildren(...nodes){for(const child of this.children)child.parentNode=null;this.children=[];this._text='';this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
    contains(node){return node===this||descendants(this).includes(node);}
    setAttribute(key,value){this.attributes[key]=String(value);}getAttribute(key){return this.attributes[key]??null;}removeAttribute(key){delete this.attributes[key];}
    addEventListener(type,fn){(this.events[type]??=[]).push(fn);}removeEventListener(type,fn){this.events[type]=(this.events[type]||[]).filter(item=>item!==fn);}
    querySelectorAll(selector){return descendants(this).filter(node=>selector.split(',').some(choice=>matches(node,choice)));}querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    focus(){document.activeElement=this;}setSelectionRange(start,end,direction='none'){this.selectionStart=start;this.selectionEnd=end;this.selectionDirection=direction;}
    emit(type,properties={}){for(const fn of this.events[type]||[])fn({target:this,currentTarget:this,stopPropagation(){},preventDefault(){},...properties});}click(){if(!this.disabled)this.emit('click');}
  }
  const document={createElement:tag=>new Element(tag),querySelector:selector=>document.body.querySelector(selector),getElementById:id=>document.body.querySelector('#'+id)};document.body=new Element('body');document.activeElement=document.body;
  const map=document.createElement('div');map.id='mapContainer';document.body.append(map);
  const emit=(type,detail)=>{for(const fn of listeners.get(type)||[])fn({detail});};
  const context={document,console,Date,Promise,performance:{now:()=>now},setInterval:fn=>{intervals.set(++id,fn);return id;},clearInterval:timer=>intervals.delete(timer),setTimeout:fn=>{timeouts.set(++id,fn);return id;},clearTimeout:timer=>timeouts.delete(timer),addEventListener:(type,fn)=>listeners.set(type,[...(listeners.get(type)||[]),fn]),removeEventListener:(type,fn)=>listeners.set(type,(listeners.get(type)||[]).filter(item=>item!==fn)),BoxScenes:{current:'home'},fetch(){throw Error('Presentation must reuse existing local media');}};
  context.BoxAPI={getProfile:()=>profile,adopt(value){if(value.account!==profile.account||value.revision<profile.revision)return profile;profile=value;emit('box:profile',value);return profile;},request(url,options={}){return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));}};
  if(native)context.BoxTheaterAvatar={ready:()=>Promise.resolve(true),create(options){const node=new Element('div');node.className='theater-native-avatar';node.dataset.role=options.roleId;avatars.push({node,options,disposed:false});return node;},update(){},dispose(node){const record=avatars.find(row=>row.node===node);if(record)record.disposed=true;}};
  context.window=context;vm.runInNewContext(source,context);
  return {context,document,map,requests,avatars,api:context.BoxTheater,get profile(){return profile;},get clock(){return serverClock+now;},get intervalCount(){return intervals.size;},get:selector=>document.querySelector(selector),all:selector=>document.body.querySelectorAll(selector),button:label=>document.body.querySelectorAll('button').find(node=>node.getAttribute('aria-label')===label),emit,tick(ms){now+=ms;for(const fn of intervals.values())fn();},ack(request,state,extra={}){request.resolve({theater:copy(state),profile:copy(profile),serverTime:serverClock+now,...extra});},async load(state){const opened=this.api.open();await settle();requests[0].resolve(catalog);await settle();this.ack(requests[1],state);await opened;await settle();},async refresh(state,extra={}){const pending=this.api.refresh();await settle();const request=requests.at(-1);assert.equal(request.url,'/api/theater');this.ack(request,state,extra);await pending;await settle();},adopt(patch){context.BoxAPI.adopt({...profile,...patch});}};
}
const membership=(account,generation=1)=>'a1111111-b222-4333-8444-'+String(Number(account)*100+generation).padStart(12,'0');
const leaves=e=>e.requests.filter(request=>request.url==='/api/theater/action'&&request.options.body?.action==='roomLeave');
function assertLeave(request,room,{intent,keepalive=false}={}){
  assert.ok(request,'a real roomLeave request is sent');
  assert.deepEqual(copy(request.options.body),{action:'roomLeave',roomId:room.id,...(room.timelineVersion===4?{membershipId:room.mine.membershipId}:{}),...(intent?{intent}:{})});
  assert.equal(request.options.adoptProfile,false);
  assert.equal(request.options.keepalive,keepalive?true:undefined);
}
function stateFor(account='1000001',{cue,version=4,actors,npcs=[],generation=1,roomId='observed-v4-room'}={}){
  actors??=[{account:'1000001',name:'真实树演员',roleId:'10223',ready:true,position:{x:532,y:408},pose:'stand',text:''},{account:'1000002',name:'真实狼演员',roleId:'10220',ready:true,position:{x:810,y:345},pose:'stand',text:''}];
  return {owner:{account,name:'账号私有资料'},active:null,sharedRules:{pollMs:1000,leaseMs:60000},room:{id:roomId,server:120,owner:{account:'1000001',name:'房主私有昵称'},storyId:'red-riding-hood',phase:'performing',timelineVersion:version,actors,npcs,mine:{account,roleId:actors.find(actor=>actor.account===account)?.roleId||'10223',ready:true,...(version===4?{membershipId:membership(account,generation)}:{})},startedAt:100000,act:0,cueIndex:0,totalCues:22,cue:cue??{id:'tree-forest',roleId:'10223',text:'森林里，每天都在发生着不同的故事。',offsetMs:4000,durationMs:4500,act:0,sceneId:1022,presentation:null},readyAt:108500,endsAt:303000}};
}
const curtain={id:'opening-curtain',roleId:'10223',text:null,offsetMs:0,durationMs:3980,act:0,sceneId:1022,presentation:'opening-curtain'};
const portrait={id:'wolf-portrait',roleId:'10220',text:null,offsetMs:70500,durationMs:4000,act:0,sceneId:1022,presentation:'wolf-portrait'};
const imagination={id:'wolf-imagination',roleId:'10220',text:null,offsetMs:80900,durationMs:10000,act:0,sceneId:1022,presentation:'wolf-imagination'};
const catalogPromise=import('../server/theater-catalog.mjs').then(module=>module.theaterCatalog());

test('v4 fixed source cue appears automatically above a real actor without sending a speech or business request',async()=>{
  const e=setup(await catalogPromise,{serverClock:105000}),state=stateFor();await e.load(state);
  const line=e.get('[data-cueline="10223"]');assert.equal(line.hidden,false);assert.equal(line.style.left,'532px');assert.equal(line.style.top,'322px');assert.equal(line.dataset.cue,'tree-forest');assert.equal(e.get('.theater-line-copy').textContent,state.room.cue.text);assert.equal(e.get('.theater-chat-bubble'),null);assert.equal(e.requests.length,2);assert.equal(e.profile.coins,3000);assert.deepEqual(e.profile.inventory.caps,[]);
  e.tick(3500);assert.equal(line.hidden,true);assert.equal(e.get('.theater-finished-title'),null);assert.ok(e.requests.every(request=>request.options.method!=='POST'));e.api.destroy();
});

test('actual stage speech takes priority while the fixed cue remains separate; empty observed cues invent no dialogue',async()=>{
  const e=setup(await catalogPromise,{serverClock:105000}),state=stateFor();state.room.actors[0].text='我自己的舞台台词';await e.load(state);
  assert.equal(e.get('[data-cueline="10223"]').hidden,true);assert.equal(e.get('.theater-chat-bubble').textContent,'我自己的舞台台词');assert.equal(e.requests.length,2);
  state.room.actors[0].text='';await e.refresh(state);assert.equal(e.get('[data-cueline="10223"]').hidden,false);assert.equal(e.get('.theater-chat-bubble'),null);
  state.room.cue={...state.room.cue,id:'unreadable-line',text:null};await e.refresh(state);assert.equal(e.get('.theater-line-copy'),null);assert.equal(e.get('.theater-chat-bubble'),null);e.api.destroy();
});

test('one complete curtain rises vertically from the shared clock, without restarting on polls or profile render',async()=>{
  const e=setup(await catalogPromise),state=stateFor('1000001',{cue:curtain});await e.load(state);
  assert.equal(e.all('.theater-curtain-cloth').length,1);assert.equal(e.get('.theater-curtain-cloth').tagName,'img');assert.equal(e.get('.theater-curtain-left'),null);assert.equal(e.get('.theater-curtain-right'),null);assert.equal(e.get('.theater-curtain-cloth').style.transform,'translateY(0px)');assert.equal(e.get('.theater-opening-performance').hidden,true);
  e.tick(1000);assert.equal(e.get('.theater-curtain-cloth').style.transform,'translateY(-267.5px)');const halfway=e.get('.theater-curtain-cloth').style.transform;await e.refresh(state);assert.equal(e.get('.theater-curtain-cloth').style.transform,halfway);e.adopt({revision:1});assert.equal(e.get('.theater-curtain-cloth').style.transform,halfway);
  e.tick(1000);assert.equal(e.get('.theater-observed-presentation').dataset.elapsedMs,'2000');assert.equal(e.get('.theater-curtain-cloth').style.transform,'translateY(-535px)');assert.equal(e.get('.theater-opening-performance').hidden,false);assert.equal(e.get('.theater-opening-count').textContent,'7');assert.equal(e.all('.theater-opening-cube').filter(node=>!node.hidden).length,1);
  e.tick(300);assert.equal(e.all('.theater-opening-cube').filter(node=>!node.hidden).length,2);e.tick(300);assert.equal(e.all('.theater-opening-cube').filter(node=>!node.hidden).length,3);assert.equal(e.get('.theater-opening-count').textContent,'7');e.tick(200);assert.equal(e.get('.theater-opening-count').textContent,'6');assert.equal(e.get('.theater-opening-count').parentNode,e.get('.theater-opening-performance'));assert.equal(e.get('.theater-opening-bubble').tagName,'img');
  e.tick(1180);assert.equal(e.get('.theater-observed-presentation').hidden,true);assert.equal(e.get('.theater-finished-title'),null);assert.ok(e.requests.every(request=>request.options.method!=='POST'));e.api.destroy();
});

test('a later opening mount seeks to the performance cue and incomplete or future cue clocks show no decoration',async()=>{
  const e=setup(await catalogPromise,{serverClock:102800}),state=stateFor('1000001',{cue:curtain});await e.load(state);assert.equal(e.get('.theater-curtain-cloth').style.transform,'translateY(-535px)');assert.equal(e.get('.theater-opening-performance').hidden,false);assert.equal(e.get('.theater-opening-count').textContent,'6');assert.equal(e.all('.theater-opening-cube').filter(node=>!node.hidden).length,3);
  await e.refresh(state);assert.equal(e.get('.theater-observed-presentation').dataset.elapsedMs,'2800');assert.equal(e.get('.theater-opening-count').textContent,'6');delete state.room.cue.offsetMs;await e.refresh(state);assert.equal(e.get('.theater-observed-presentation').hidden,true);e.api.destroy();
  const future=setup(await catalogPromise,{serverClock:99999});await future.load(stateFor('1000001',{cue:curtain}));assert.equal(future.get('.theater-observed-presentation').hidden,true);future.api.destroy();
});

test('white wolf portrait follows the acknowledged wolf foot and server path for both account views without identity copy',async()=>{
  const catalog=await catalogPromise,a=setup(catalog,{serverClock:172500}),b=setup(catalog,{account:'1000002',serverClock:172500}),state=stateFor('1000001',{cue:portrait});state.room.actors[1].path={from:{x:780,y:350},to:{x:860,y:390},startedAt:170500,endsAt:174500};await a.load(state);await b.load(stateFor('1000002',{cue:portrait,actors:copy(state.room.actors)}));
  for(const e of [a,b]){const deco=e.get('.theater-observed-presentation');assert.equal(deco.style.left,'820px');assert.equal(deco.style.top,'344px');assert.equal(deco.hidden,false);assert.equal(deco.textContent,'');assert.equal(deco.getAttribute('aria-hidden'),'true');assert.match(deco.dataset.source,/local-dom-reconstruction/);assert.ok(e.avatars.some(row=>row.options.roleId==='10220'&&row.options.skin==='#fcbf14'));assert.equal(e.get('.theater-line-copy'),null);e.tick(1000);assert.equal(deco.style.left,'840px');assert.equal(deco.style.top,'354px');assert.equal(deco.dataset.elapsedMs,'3000');}
  assert.equal(a.get('.theater-observed-presentation').style.left,b.get('.theater-observed-presentation').style.left);a.tick(1000);assert.equal(a.get('.theater-observed-presentation').hidden,true);a.api.destroy();b.api.destroy();assert.ok(a.avatars.every(row=>row.disposed));
});

test('five PNG thought states follow the same bounded local shared-clock phases for both accounts without replay',async()=>{
  const catalog=await catalogPromise,a=setup(catalog,{serverClock:180900}),b=setup(catalog,{account:'1000002',serverClock:180900});for(const e of [a,b])await e.load(stateFor(e.profile.account,{cue:imagination}));
  const boundaries=[[0,'crying'],[999,'crying'],[1000,'dinner'],[2999,'dinner'],[3000,'wolf-closed'],[3979,'wolf-closed'],[3980,'wolf-open'],[4269,'wolf-open'],[4270,'confrontation'],[4999,'confrontation']];let previous=0;
  for(const [elapsed,phase] of boundaries){for(const e of [a,b]){e.tick(elapsed-previous);const deco=e.get('.theater-observed-presentation'),images=deco.querySelectorAll('.theater-thought-image');assert.equal(deco.hidden,false);assert.equal(deco.dataset.elapsedMs,String(elapsed));assert.equal(deco.dataset.phase,phase);assert.equal(images.length,5);assert.ok(images.every(node=>node.tagName==='img'));assert.deepEqual(images.filter(node=>!node.hidden).map(node=>node.dataset.phase),[phase]);assert.equal(new Set(images.map(node=>node.getAttribute('src'))).size,5);assert.equal(deco.textContent,'');assert.equal(e.get('.theater-thought-crying'),null);assert.equal(e.get('.theater-thought-dinner'),null);await e.refresh(stateFor(e.profile.account,{cue:imagination}));assert.equal(e.get('.theater-observed-presentation').dataset.phase,phase);assert.equal(e.get('.theater-observed-presentation').dataset.elapsedMs,String(elapsed));}previous=elapsed;}
  for(const e of [a,b]){e.tick(1);assert.equal(e.get('.theater-observed-presentation').hidden,true);e.tick(4000);assert.equal(e.get('.theater-observed-presentation').hidden,true);assert.equal(e.profile.coins,3000);assert.ok(e.requests.every(request=>request.options.method!=='POST'));e.api.destroy();}
});

test('a changed cue immediately hides the old portrait and fixed line even while Chinese composition defers a full render',async()=>{
  const e=setup(await catalogPromise,{serverClock:172000}),state=stateFor('1000001',{cue:{...portrait,text:'原来是小红帽。'}});await e.load(state);const input=e.get('.theater-chat-input'),deco=e.get('.theater-observed-presentation'),line=e.get('[data-cueline="10220"]');input.focus();input.emit('compositionstart');
  state.room.cue={...portrait,id:'wolf-return',presentation:null,offsetMs:74500,durationMs:5000,text:'这块肉胖乎乎的，看起来很好吃。'};await e.refresh(state,{serverTime:175000});assert.equal(e.get('.theater-chat-input'),input);assert.equal(deco.hidden,true);assert.equal(line.hidden,true);assert.equal(e.get('.theater-finished-title'),null);input.emit('compositionend');assert.equal(e.get('.theater-observed-presentation'),null);assert.equal(e.get('[data-cueline="10220"]').hidden,false);e.api.destroy();
});

test('v1-v3 keep their existing real-actor speech behavior and NPC lines without observed decorations',async()=>{
  for(const version of [1,2,3]){const e=setup(await catalogPromise,{serverClock:105000}),state=stateFor('1000001',{version, cue:{...curtain,text:'旧剧目'}});await e.load(state);assert.equal(e.get('.theater-observed-presentation'),null);assert.equal(e.get('.theater-line-copy'),null);state.room.cue={id:'old-npc',roleId:'10219',text:'既有NPC台词'};state.room.npcs=[{roleId:'10219',visible:true,position:{x:400,y:400},pose:'stand'}];await e.refresh(state);assert.equal(e.get('[data-npcline="10219"]').textContent,'小红帽既有NPC台词');assert.equal(e.get('[data-cueline="10219"]'),null);e.button('退出当前演出').click();assert.deepEqual(copy(e.requests.at(-1).options.body),{action:'roomLeave',roomId:state.room.id});e.ack(e.requests.at(-1),{...state,room:null});await settle();assert.equal(e.api.visible,false);}
});

test('explicit v4 exit waits for acknowledgement and retries with the same private membership generation',async()=>{
  const e=setup(await catalogPromise,{serverClock:172000}),state=stateFor('1000001',{cue:portrait});await e.load(state);
  e.button('退出当前演出').click();const first=leaves(e)[0];assertLeave(first,state.room,{intent:'exit'});assert.equal(e.api.visible,true);
  e.button('退出当前演出').click();assert.equal(leaves(e).length,1,'busy controls cannot submit a duplicate exit');
  first.reject(Error('尚未确认退出'));await settle();assert.equal(e.api.visible,true);assert.equal(e.get('.theater-observed-presentation').hidden,false);
  e.button('退出当前演出').click();const retry=leaves(e)[1];assertLeave(retry,state.room,{intent:'exit'});assert.deepEqual(copy(retry.options.body),copy(first.options.body));
  e.ack(retry,{...state,room:null});await settle();assert.equal(e.api.visible,false);assert.equal(e.get('.theater-observed-presentation'),null);assert.equal(leaves(e).length,2);assert.equal(e.profile.coins,3000);assert.deepEqual(e.profile.inventory.caps,[]);e.api.destroy();
});

for(const boundary of ['close','box:scenechanged','box:profile','box:logout','pagehide','destroy'])test('v4 '+boundary+' cleanup sends the current membership ID without exit intent and cannot remount from a late read',async()=>{
  const e=setup(await catalogPromise,{serverClock:182000}),state=stateFor('1000001',{cue:imagination,generation:7});await e.load(state);e.tick(1000);await settle();const stale=e.requests.at(-1);assert.equal(stale.url,'/api/theater');
  if(boundary==='close')e.api.close();else if(boundary==='destroy')e.api.destroy();else if(boundary==='box:profile')e.adopt({scene:'1',revision:1});else e.emit(boundary,{});
  assert.equal(e.api.visible,false);assert.equal(e.get('.theater-observed-presentation'),null);assert.equal(e.get('.theater-observed-carryover'),null,'cleanup cannot start the explicit-exit visual continuation');assert.equal(leaves(e).length,1,'cleanup actually sends a roomLeave, rather than only hiding the panel');assertLeave(leaves(e)[0],state.room,{keepalive:true});
  e.ack(stale,state);await settle();assert.equal(e.get('#theaterLayer'),null);assert.equal(leaves(e).length,1);e.api.destroy();assert.equal(leaves(e).length,1,'destroying an already closed theater does not duplicate cleanup');
});

test('confirmed explicit exit carries only the remaining thought time onto the map and disposes it at the absolute cutoff',async()=>{
  const e=setup(await catalogPromise,{serverClock:181900}),state=stateFor('1000001',{cue:imagination});await e.load(state);e.button('退出当前演出').click();assertLeave(leaves(e)[0],state.room,{intent:'exit'});assert.equal(e.get('.theater-observed-carryover'),null,'an unconfirmed exit cannot move the thought onto the map');
  e.tick(800);e.ack(leaves(e)[0],{...state,room:null});await settle();const carry=e.get('.theater-observed-carryover');assert.ok(carry);assert.equal(carry.parentNode,e.map);assert.equal(e.api.visible,false);assert.equal(e.get('#theaterLayer'),null);assert.equal(carry.dataset.elapsedMs,'1800');assert.equal(carry.dataset.phase,'dinner');assert.equal(e.all('.theater-observed-carryover').length,1);assert.equal(e.intervalCount,1);
  const ownedAvatars=e.avatars.filter(record=>carry.contains(record.node));assert.ok(ownedAvatars.length>0,'the continuation uses a real native preview whose resources must be released');assert.ok(ownedAvatars.every(record=>!record.disposed));
  await e.api.showLibrary();e.adopt({revision:1});await e.refresh({...state,room:null});e.tick(0);assert.equal(e.get('.theater-observed-carryover'),carry);assert.equal(carry.dataset.elapsedMs,'1800','unrelated renders and reads cannot replay from zero');
  let previous=1800;for(const [elapsed,phase] of [[3000,'wolf-closed'],[3980,'wolf-open'],[4270,'confrontation'],[4999,'confrontation']]){e.tick(elapsed-previous);assert.equal(e.get('.theater-observed-carryover'),carry);assert.equal(carry.dataset.elapsedMs,String(elapsed));assert.equal(carry.dataset.phase,phase);assert.deepEqual(carry.querySelectorAll('.theater-thought-image').filter(node=>!node.hidden).map(node=>node.dataset.phase),[phase]);previous=elapsed;}
  e.tick(1);assert.equal(e.get('.theater-observed-carryover'),null);assert.equal(carry.isConnected,false);assert.equal(e.intervalCount,0);assert.ok(ownedAvatars.every(record=>record.disposed));const requests=e.requests.length;e.tick(2000);assert.equal(e.requests.length,requests);assert.equal(leaves(e).length,1);assert.equal(e.profile.coins,3000);assert.deepEqual(e.profile.inventory.caps,[]);e.api.destroy();
});

for(const boundary of ['close','box:scenechanged','box:logout','pagehide','destroy','open'])test('post-exit thought '+boundary+' clears its map decoration, private avatar and timer immediately',async()=>{
  const e=setup(await catalogPromise,{serverClock:181900}),state=stateFor('1000001',{cue:imagination});await e.load(state);e.button('退出当前演出').click();e.ack(leaves(e)[0],{...state,room:null});await settle();const carry=e.get('.theater-observed-carryover');assert.ok(carry);const avatars=e.avatars.filter(record=>carry.contains(record.node));assert.ok(avatars.length>0);
  let reopened;if(boundary==='close')e.api.close();else if(boundary==='destroy')e.api.destroy();else if(boundary==='open')reopened=e.api.open();else e.emit(boundary,{});
  assert.equal(e.get('.theater-observed-carryover'),null);assert.equal(carry.isConnected,false);assert.ok(avatars.every(record=>record.disposed));assert.equal(leaves(e).length,1,'clearing a visual-only continuation cannot send another leave');
  if(reopened){await settle();e.ack(e.requests.at(-1),{...state,room:null});await reopened;await settle();assert.equal(e.get('.theater-observed-carryover'),null);assert.equal(e.api.visible,true);e.api.close();}
  assert.equal(e.intervalCount,0);e.tick(10000);assert.equal(e.get('.theater-observed-carryover'),null);assert.equal(leaves(e).length,1);e.api.destroy();
});

test('failed or too-late explicit thought exits never create or restart a map continuation',async()=>{
  const failed=setup(await catalogPromise,{serverClock:181900}),state=stateFor('1000001',{cue:imagination});await failed.load(state);failed.button('退出当前演出').click();leaves(failed)[0].reject(Error('退出尚未提交'));await settle();assert.equal(failed.api.visible,true);assert.equal(failed.get('.theater-observed-carryover'),null);assert.equal(failed.get('.theater-observed-presentation').dataset.elapsedMs,'1000');failed.api.close();assertLeave(leaves(failed)[1],state.room,{keepalive:true});assert.equal(failed.get('.theater-observed-carryover'),null);failed.api.destroy();
  const late=setup(await catalogPromise,{serverClock:181900});await late.load(state);late.button('退出当前演出').click();late.tick(4000);late.ack(leaves(late)[0],{...state,room:null});await settle();assert.equal(late.api.visible,false);assert.equal(late.get('.theater-observed-carryover'),null,'network acknowledgement at the absolute 5000ms cutoff leaves no remaining time');assert.equal(late.intervalCount,0);assert.equal(leaves(late).length,1);late.api.destroy();
});

test('real SceneLoading preparation clears the post-exit thought before images decode, without inventing a preparing event',async()=>{
  const e=setup(await catalogPromise,{serverClock:181900}),state=stateFor('1000001',{cue:imagination});await e.load(state);e.button('退出当前演出').click();e.ack(leaves(e)[0],{...state,room:null});await settle();const carry=e.get('.theater-observed-carryover'),avatars=e.avatars.filter(record=>carry.contains(record.node));assert.ok(carry);const images=[];
  e.context.BoxGame={closePanels(){e.api.close();},stop(){}};e.context.Image=class{constructor(){this.naturalWidth=1024;this.naturalHeight=630;images.push(this);}set src(value){this.url=value;}decode(){return Promise.resolve();}};
  vm.runInNewContext(fs.readFileSync(path.join(legacy,'local-scene-loading.js'),'utf8'),e.context);const loader=e.context.BoxSceneLoading.create({current:()=>e.context.BoxScenes.current,name:()=> '中央车站',assets:()=>['/legacy/map/1.jpg'],commit(){assert.fail('unconfirmed scene artwork must not commit');}}),pending=loader.start('1');
  assert.equal(loader.active,true);assert.equal(images.length,1);assert.equal(e.get('.theater-observed-carryover'),null);assert.ok(avatars.every(record=>record.disposed));assert.equal(e.intervalCount,0);assert.equal(leaves(e).length,1);assert.equal(loader.cancel(),true);assert.equal(await pending,false);images[0].onload();await settle();assert.equal(loader.active,false);assert.equal(e.get('.theater-observed-carryover'),null);e.api.destroy();
});

for(const boundary of ['close','box:scenechanged','box:logout','pagehide','reopen'])test('a late successful exit after '+boundary+' cannot resurrect its previously captured thought',async()=>{
  const e=setup(await catalogPromise,{serverClock:181900}),state=stateFor('1000001',{cue:imagination});await e.load(state);e.button('退出当前演出').click();const delayed=leaves(e)[0];let reopened;
  if(boundary==='close')e.api.close();else if(boundary==='reopen'){e.api.close();reopened=e.api.open();}else e.emit(boundary,{});e.ack(delayed,{...state,room:null});await settle();assert.equal(e.get('.theater-observed-carryover'),null);
  if(reopened){await reopened;await settle();const read=e.requests.at(-1);assert.equal(read.url,'/api/theater');e.ack(read,{...state,room:null});await settle();assert.equal(e.api.visible,true);e.api.close();}else assert.equal(e.api.visible,false);
  e.tick(1000);assert.equal(e.get('.theater-observed-carryover'),null);assert.ok(leaves(e).slice(1).every(request=>request.options.body.intent===undefined));assert.equal(e.profile.coins,3000);e.api.destroy();
});

test('a pre-close v4 read cannot replace a newer same-room membership used by the next exit',async()=>{
  const e=setup(await catalogPromise,{serverClock:172000}),old=stateFor('1000001',{cue:portrait,generation:1}),fresh=stateFor('1000001',{cue:portrait,generation:2});await e.load(old);
  const oldRead=e.api.refresh();await settle();const delayed=e.requests.at(-1);e.api.close();assertLeave(leaves(e)[0],old.room,{keepalive:true});
  const reopened=e.api.open();await settle();const current=e.requests.at(-1);assert.equal(current.url,'/api/theater');assert.notEqual(current,delayed);e.ack(current,fresh);await reopened;await settle();
  e.ack(delayed,old);await oldRead;await settle();assert.equal(e.api.visible,true);assert.equal(leaves(e).length,1);
  e.button('退出当前演出').click();assertLeave(leaves(e)[1],fresh.room,{intent:'exit'});e.ack(leaves(e)[1],{...fresh,room:null});await settle();assert.equal(e.api.visible,false);e.api.destroy();
});

test('a late v4 role-change reply cannot issue cleanup in a newer membership epoch',async()=>{
  const e=setup(await catalogPromise),old=stateFor('1000001',{generation:1}),fresh=stateFor('1000001',{generation:2});old.room.phase='lobby';fresh.room.phase='lobby';fresh.room.mine.roleId='10221';fresh.room.actors[0].roleId='10221';await e.load(old);
  e.button('改演猎人').click();const delayed=e.requests.at(-1);assert.deepEqual(copy(delayed.options.body),{action:'roomJoin',storyId:old.room.storyId,roleId:'10221'});e.api.close();assertLeave(leaves(e)[0],old.room,{keepalive:true});
  e.ack(delayed,fresh);await settle();assert.equal(e.api.visible,false);assert.equal(leaves(e).length,1,'an older action epoch cannot release the new membership from its late reply');
  const reopened=e.api.open();await settle();e.ack(e.requests.at(-1),fresh);await reopened;await settle();e.button('退出角色准备').click();assertLeave(leaves(e)[1],fresh.room,{intent:'exit'});e.ack(leaves(e)[1],{...fresh,room:null});await settle();assert.equal(e.api.visible,false);e.api.destroy();
});

test('returning to the library after v4 completion releases the current generation without participation intent',async()=>{
  const e=setup(await catalogPromise),state=stateFor('1000001',{generation:4});state.room.phase='completed';state.room.cue=null;await e.load(state);
  const pending=e.api.showLibrary();assertLeave(leaves(e)[0],state.room);e.ack(leaves(e)[0],{...state,room:null});await pending;await settle();assert.ok(e.get('.theater-library'));assert.equal(e.profile.coins,3000);assert.deepEqual(e.profile.inventory.caps,[]);e.api.destroy();
});

test('local source reconstruction uses real PNG media and scoped non-intercepting decorations, with no independent animations',()=>{
  const css=fs.readFileSync(path.join(legacy,'local-theater.css'),'utf8'),tail=css.slice(css.indexOf('/* Saved 803.758'));
  assert.match(tail,/\.theater-observed-presentation\{[^}]*pointer-events:none/);assert.match(tail,/\.theater-observed-presentation \*\{pointer-events:none\}/);assert.match(tail,/\.theater-observed-presentation\[hidden\][^{]*\{display:none!important\}/);assert.doesNotMatch(tail,/@keyframes|animation:/);assert.doesNotMatch(tail,/theater-(?:leave|chat|stage-toolbar)\s*\{/);
  for(const file of ['life/episode2/theater-wolf-head-front-v1.png','life/episode2/theater-red-hood-front-v1.png','avatar-directions.json'])assert.ok(fs.statSync(path.join(legacy,file)).size>0);
  for(const filename of ['curtain-first-act','opening-performance-blank','thought-crying-red','thought-wolf-dinner','thought-wolf-closed','thought-wolf-open','thought-wolf-red-confrontation']){const png=fs.readFileSync(path.join(legacy,'UI/theater-observed-v4',filename+'-v1.png'));assert.deepEqual(png.subarray(0,8),Buffer.from([137,80,78,71,13,10,26,10]));assert.equal(png.toString('ascii',12,16),'IHDR');assert.ok(png.readUInt32BE(16)>0&&png.readUInt32BE(20)>0);}
  assert.match(tail,/img\.theater-curtain-cloth\{[^}]*width:1024px!important;[^}]*height:535px!important/);assert.match(tail,/\.theater-opening-count\{[^}]*top:-\d+px/);assert.doesNotMatch(tail,/\.theater-curtain-(?:half|left|right)\{/);
});

const treeLine={id:'1022-tree-opening-v4',roleId:'10223',offsetMs:8500,durationMs:10500,act:0,sceneId:1022,presentation:null,text:'我们的故事开始了~~'};
test('13:32 line and 13:38 mark follow the shared clock and require a click from the tree actor',async()=>{
  const e=setup(await catalogPromise,{serverClock:108500}),state=stateFor('1000001',{cue:treeLine});
  await e.load(state);
  const prompt=e.get('.theater-cue-action');
  assert.equal(prompt.dataset.phase,'say');
  assert.equal(e.get('[data-cueline="10223"]').hidden,true);
  assert.equal(prompt.style.left,'532px');
  assert.equal(e.get('.theater-cue-timer').textContent,'8');
  assert.equal(e.requests.length,2);
  prompt.click();prompt.click();
  assert.deepEqual(copy(e.requests[2].options.body),{action:'roomAct',roomId:state.room.id,cueId:treeLine.id});
  assert.equal(e.requests.length,3);
  Object.assign(state.room.actors[0],{speechAt:108550,text:treeLine.text});
  e.ack(e.requests[2],state,{serverTime:108550});await settle();
  assert.equal(e.get('.theater-cue-action'),null);
  assert.equal(e.get('.theater-chat-bubble').textContent,treeLine.text);
  assert.equal(e.get('.theater-chat-bubble').hidden,false);
  await e.refresh(state,{serverTime:113900});
  const mark=e.get('.theater-cue-action');
  assert.equal(mark.dataset.phase,'walk');
  assert.equal(e.get('.theater-chat-bubble').hidden,true);
  assert.ok(e.get('.theater-mark-box'));
  assert.equal(e.get('.theater-cue-timer').textContent,'8');
  prompt.click();assert.equal(e.requests.length,4);
  mark.click();
  assert.deepEqual(copy(e.requests[4].options.body),{action:'roomMove',roomId:state.room.id,x:874,y:310});
  state.room.actors[0].path={from:{x:532,y:408},to:{x:874,y:310},startedAt:114000,endsAt:116000};
  e.ack(e.requests[4],state,{serverTime:114000});await settle();
  assert.equal(e.get('.theater-cue-action'),null);
  assert.equal(e.requests.length,5);
  assert.ok(e.requests.slice(2).every(row=>row.options.adoptProfile===false));e.api.destroy();
});

test('cue markers time out or disappear after a generation change and never play for the audience',async()=>{
  const e=setup(await catalogPromise,{serverClock:108500});
  const state=stateFor('1000001',{cue:treeLine});
  await e.load(state);
  const old=e.get('.theater-cue-action');
  await e.refresh(stateFor('1000001',{cue:treeLine,generation:2}),{serverTime:114950});
  assert.equal(e.get('.theater-cue-timer').textContent,'7');old.click();
  const late=e.get('.theater-cue-action');e.tick(1000);late.click();
  assert.equal(e.get('.theater-cue-action'),null);
  assert.ok(e.requests.every(row=>row.options.method!=='POST'));e.api.destroy();
  for(const [account,version] of [['1000002',4],['1000001',3]]){
    const other=setup(await catalogPromise,{account,serverClock:108500});
    await other.load(stateFor(account,{cue:treeLine,version}));
    assert.equal(other.get('.theater-cue-action'),null);
    assert.equal(other.requests.length,2);other.api.destroy();
  }
});
