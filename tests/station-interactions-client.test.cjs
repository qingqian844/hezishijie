const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const publicRoot=path.join(__dirname,'../public/legacy');
const copy=value=>JSON.parse(JSON.stringify(value));
const settle=async()=>{await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));};
const materialCount=(profile,id)=>profile.inventory.items.filter(row=>String(row[1])===id).length;
const ownEconomy=profile=>copy({coins:profile.coins,bankCoins:profile.bankCoins,citizen:profile.citizen});

// All business GETs/POSTs are executed by the formal in-memory SQLite store.
// The DOM, WebSocket transport and controlled response delivery are adapters.
// local-api/local-online remain real, so movement-saved is the actual barrier.
async function fixture(t,{scene='1',server=1,visitOwner='',connected=true,beforeStationProfile}={}){
  const {createStore}=await import('../server/store.mjs');
  let now=Date.UTC(2026,9,9,6),accountNumber=9810000,timerSequence=0;
  const store=createStore({filename:':memory:',now:()=>now,accountNumber:()=>String(++accountNumber)});
  const a=store.createUser({name:'车站前端甲',passwordHash:'scrypt$isolated-station-client'}).account;
  const b=store.createUser({name:'车站前端乙',passwordHash:'scrypt$isolated-station-client'}).account;
  store.savePosition(a,{scene,server,visitOwner,x:512,y:400,direction:5});
  store.savePosition(b,{scene:'1',server:1,visitOwner:'',x:512,y:400,direction:5});
  const requests=[],sockets=[],moves=[],events=new Map(),timers=new Map(),intervals=new Map(),adoptions=[];
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  function matches(node,selector){
    selector=selector.trim();
    const attribute=selector.match(/\[([\w-]+)(?:=["']?([^"'\]]+)["']?)?\]/);
    const plain=selector.replace(/\[[^\]]+\]/g,'');
    const id=plain.match(/#([\w-]+)/),classes=[...plain.matchAll(/\.([\w-]+)/g)].map(row=>row[1]),tag=plain.match(/^[\w-]+/)?.[0];
    return (!id||node.id===id[1])&&(!tag||node.tagName===tag.toUpperCase())&&classes.every(value=>node.classList.contains(value))&&(!selector.includes(':not(:disabled)')||!node.disabled)&&(!attribute||node.getAttribute(attribute[1])!==null&&(attribute[2]===undefined||node.getAttribute(attribute[1])===attribute[2]));
  }
  class Element{
    constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.parentNode=null;this.style={setProperty(key,value){this[key]=value;}};this.dataset={};this.attributes={};this.listeners=new Map();this.disabled=false;this.hidden=false;this._text='';this._html='';this._classes=new Set();
      this.classList={add:(...v)=>v.forEach(x=>this._classes.add(x)),remove:(...v)=>v.forEach(x=>this._classes.delete(x)),contains:v=>this._classes.has(v),toggle:(v,on)=>{const add=on===undefined?!this._classes.has(v):on;if(add)this._classes.add(v);else this._classes.delete(v);return add;}};
    }
    get className(){return [...this._classes].join(' ');}set className(v){this._classes=new Set(String(v).split(/\s+/).filter(Boolean));}
    get id(){return this.attributes.id||'';}set id(value){this.attributes.id=String(value);}
    get isConnected(){return this===body||!!this.parentNode?.isConnected;}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}set textContent(value){this._text=String(value);this._html='';this.replaceChildren();}
    get innerHTML(){return this._html;}set innerHTML(value){this._html=String(value);this._text='';this.replaceChildren();}
    append(...nodes){for(const node of nodes){node.remove();node.parentNode=this;this.children.push(node);}}
    appendChild(node){this.append(node);return node;}
    replaceChildren(...nodes){for(const node of this.children)node.parentNode=null;this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(node=>node!==this);this.parentNode=null;}
    contains(node){return this===node||descendants(this).includes(node);}
    setAttribute(key,value){this.attributes[key]=String(value);if(key==='class')this.className=value;if(key.startsWith('data-'))this.dataset[key.slice(5).replace(/-([a-z])/g,(_,v)=>v.toUpperCase())]=String(value);}
    getAttribute(key){if(key==='class')return this.className;if(key.startsWith('data-'))return this.dataset[key.slice(5).replace(/-([a-z])/g,(_,v)=>v.toUpperCase())]??null;return this.attributes[key]??null;}
    removeAttribute(key){delete this.attributes[key];}
    addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(fn);}
    removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);}
    dispatchEvent(event){event.target??=this;event.currentTarget=this;event.preventDefault??=()=>{};event.stopPropagation??=()=>{};for(const fn of [...this.listeners.get(event.type)||[]])fn(event);return true;}
    click(){if(!this.disabled)this.dispatchEvent({type:'click'});}
    focus(){document.activeElement=this;}
    querySelectorAll(selector){return descendants(this).filter(node=>selector.split(',').some(part=>matches(node,part)));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    closest(selector){let n=this;while(n){if(matches(n,selector))return n;n=n.parentNode;}return null;}
    getBoundingClientRect(){return {left:0,top:0,width:1024,height:640};}
  }
  const body=new Element('body'),map=new Element('div'),mine=new Element('div');map.id='mapContainer';mine.id='move';mine.dataset.dir='5';mine.style.left='512px';mine.style.top='400px';
  for(const name of ['box','name','moveTop','wearBox','emojiBox','msg']){const node=new Element('div');node.className=name;if(name==='msg')node.append(new Element('div'));mine.append(node);}body.append(map);map.append(mine);
  const document={body,documentElement:body,hidden:false,activeElement:body,createElement:tag=>new Element(tag),querySelector:s=>body.querySelector(s),querySelectorAll:s=>body.querySelectorAll(s),getElementById:id=>body.querySelector('#'+id),
    addEventListener(type,fn){if(!events.has('document:'+type))events.set('document:'+type,new Set());events.get('document:'+type).add(fn);},removeEventListener:(type,fn)=>events.get('document:'+type)?.delete(fn)};
  class Socket{static OPEN=1;static CLOSED=3;constructor(){this.readyState=0;this.sent=[];sockets.push(this);}send(packet){this.sent.push(JSON.parse(packet));}receive(packet){this.onmessage?.({data:JSON.stringify(packet)});}close(){this.readyState=3;}}
  class Clock extends Date{static now(){return now;}}
  let gameProfile=copy(store.getProfile(a));
  const context={document,console,crypto,AbortController,URL,Date:Clock,Intl,performance:{now:()=>now},WebSocket:Socket,location:{protocol:'http:',host:'station-fixture.invalid',origin:'http://station-fixture.invalid'},localStorage:{setItem(){},removeItem(){}},getComputedStyle:el=>el.style,
    setTimeout(fn,delay){const id=++timerSequence;timers.set(id,{fn,at:now+Number(delay||0)});return id;},clearTimeout:id=>timers.delete(id),setInterval(fn,delay){const id=++timerSequence;intervals.set(id,{fn,delay});return id;},clearInterval:id=>intervals.delete(id),
    CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},addEventListener(type,fn){if(!events.has(type))events.set(type,new Set());events.get(type).add(fn);},removeEventListener:(type,fn)=>events.get(type)?.delete(fn),dispatchEvent(event){for(const fn of [...events.get(event.type)||[]])fn(event);return true;},
    BoxInventory:{ready:Promise.resolve(),applyHat(){}},BoxScenes:{current:scene},BoxSocial:{ownerForScene(value){return value==='home'?String(gameProfile.visitOwner||gameProfile.account):'';},acceptPresence(){}},BoxMissions:{calls:[],refresh(){this.calls.push('refresh');return Promise.resolve();},event(value){this.calls.push(value);}},BoxGame:{profile:gameProfile,currentScene:scene,stopCalls:0,
      stop(){this.stopCalls++;},closePanels(){context.BoxStationInteractions?.close();},moveTo(x,y,instant=false,options={}){
        if(instant){mine.style.left=x+'px';mine.style.top=y+'px';mine.classList.remove('moving');return;}
        const move={x,y,options,cancelled:false,cancelCalls:0};moves.push(move);mine.classList.add('moving');
        const handle={cancel(){move.cancelled=true;move.cancelCalls++;mine.classList.remove('moving');}};move.handle=handle;return handle;
      }}
  };
  context.window=context;context.parent=context;context.top=context;
  context.addEventListener('box:profile',event=>{const value=event.detail?.profile||event.detail;if(value?.account===gameProfile.account)Object.assign(gameProfile,value);});
  context.fetch=(url,options={})=>{
    if(url==='/legacy/avatar-directions.json')return Promise.resolve({ok:true,status:200,json:async()=>Array(8).fill('<path/>')});
    const request={url,options,body:options.body===undefined?undefined:JSON.parse(options.body),account:String(context.BoxAPI?.getProfile()?.account||a),done:false};
    requests.push(request);return new Promise((resolve,reject)=>Object.assign(request,{resolve,reject}));
  };
  function load(name){vm.runInNewContext(fs.readFileSync(path.join(publicRoot,name),'utf8'),context,{filename:name});}
  load('local-api.js');context.BoxAPI.adopt(copy(gameProfile));const adopt=context.BoxAPI.adopt;context.BoxAPI.adopt=value=>{adoptions.push(copy(value));return adopt(value);};
  load('local-online.js');
  function connect(){context.BoxOnline.start({profile:context.BoxAPI.getProfile()});const socket=sockets.at(-1);socket.readyState=Socket.OPEN;socket.receive({type:'ready',account:context.BoxAPI.getProfile().account});
    const room=context.BoxOnline.room,profile=context.BoxAPI.getProfile();socket.receive({type:'presence',self:{account:profile.account,name:profile.name,skin:profile.skin,hat:profile.hat,x:profile.x,y:profile.y,direction:profile.direction,moving:false,...room},players:[],serverTime:now});return socket;}
  if(connected)connect();
  if(beforeStationProfile)context.addEventListener('box:profile',event=>beforeStationProfile(event,{context,store,a,b}));
  load('local-station-interactions.js');context.BoxStationInteractions.init({container:map});
  const api=context.BoxStationInteractions,get=s=>document.querySelector(s),getAll=s=>document.querySelectorAll(s),posts=()=>requests.filter(row=>row.options.method==='POST');
  function pending(method='GET'){return [...requests].reverse().find(row=>!row.done&&(row.options.method||'GET')===method&&row.url==='/api/station/interactions');}
  function execute(request){assert.ok(request,'controlled request exists');if(request.executed)return request.result;request.executed=true;
    try{request.result=copy(request.body===undefined?store.getStationInteractions(request.account):store.stationInteractionAction(request.account,copy(request.body)));request.status=200;}
    catch(error){request.status=error.status||500;request.result={code:error.code,message:error.message};}return request.result;}
  async function reply(request,{data,status,transform}={}){assert.ok(request,'controlled request exists');assert.equal(request.done,false);request.done=true;let value=data===undefined?execute(request):copy(data);if(transform)value=transform(copy(value));request.resolve({ok:(status??request.status??200)>=200&&(status??request.status??200)<300,status:status??request.status??200,json:async()=>copy(value)});await settle();return value;}
  async function reject(request,message='connection lost'){assert.ok(request);request.done=true;request.reject(new Error(message));await settle();}
  function arrive(move=moves.at(-1)){assert.ok(move);mine.style.left=move.x+'px';mine.style.top=move.y+'px';mine.classList.remove('moving');move.options.onArrival?.();}
  async function ackMovement({patch={},save=true}={}){const socket=sockets.at(-1),packet=[...socket.sent].reverse().find(row=>row.type==='move'&&row.requestId);assert.ok(packet,'actual flushMovement correlation sent');
    if(save){const room=context.BoxOnline.room;store.savePosition(context.BoxAPI.getProfile().account,{scene:room.scene,server:room.server,visitOwner:room.owner,x:packet.x,y:packet.y,direction:packet.direction});}
    socket.receive({type:'movement-saved',account:context.BoxAPI.getProfile().account,...context.BoxOnline.room,requestId:packet.requestId,x:packet.x,y:packet.y,direction:packet.direction,...patch});await settle();return packet;}
  function change(kind){const before=copy(context.BoxAPI.getProfile());
    if(kind==='close')api.close();
    else if(kind==='scene'){context.BoxScenes.current='coffee2';context.BoxGame.currentScene='coffee2';context.dispatchEvent({type:'box:scenechanged',detail:{id:'coffee2'}});}
    else if(kind==='account')context.BoxAPI.adopt(copy(store.getProfile(b)));
    else if(kind==='server')context.BoxAPI.adopt({...before,server:2,revision:before.revision+1});
    else if(kind==='owner')context.BoxAPI.adopt({...before,visitOwner:b,revision:before.revision+1});
    else if(kind==='profile-scene')context.BoxAPI.adopt({...before,scene:'coffee2',revision:before.revision+1});
    else context.dispatchEvent({type:kind==='logout'?'box:logout':'pagehide'});
    return before;}
  function advance(ms){now+=ms;for(const [id,timer] of [...timers])if(timer.at<=now){timers.delete(id);timer.fn();}}
  t.after(()=>{context.dispatchEvent({type:'pagehide'});context.BoxOnline.close();for(const request of requests)if(!request.done){request.done=true;request.resolve({ok:false,status:499,json:async()=>({message:'fixture disposed'})});}store.close();});
  return {store,a,b,context,document,map,mine,api,requests,sockets,moves,adoptions,timers,intervals,get,getAll,posts,pending,execute,reply,reject,arrive,ackMovement,change,advance,connect,get profile(){return context.BoxAPI.getProfile();},get now(){return now;},get backendProfile(){return store.getProfile(a);}};
}

async function loaded(t,options){const e=await fixture(t,options);await settle();assert.equal(e.requests.length,0,'initializing scene objects does not request business data');return e;}
function targetButton(e,targetId='station-trash'){return e.get(`[data-target-id="${targetId}"]`);}
async function openTarget(e,targetId='station-trash'){const button=targetButton(e,targetId);assert.ok(button,'world interaction button rendered');button.click();await settle();if(e.pending())await e.reply(e.pending());assert.equal(e.api.visible,true);return e.get('.station-interaction-action');}
async function startPost(e,targetId='station-trash'){const action=await openTarget(e,targetId);assert.ok(action);action.click();await settle();e.arrive();await settle();await e.ackMovement();return e.pending('POST');}

test('arrival plus the real correlated movement-saved ACK is required before the exact four-key POST',async t=>{
  const e=await loaded(t),before=copy(e.profile),economy=ownEconomy(before),action=await openTarget(e),adoptsBefore=e.adoptions.length;
  assert.equal(action.disabled,false,'distance-only GET must still allow walking to the target');action.click();action.click();await settle();assert.equal(e.moves.length,1);assert.equal(e.posts().length,0);
  const state=e.store.getStationInteractions(e.a),target=state.station.targets.find(row=>row.id==='station-trash');assert.deepEqual({x:e.moves[0].x,y:e.moves[0].y},target.position);assert.equal(typeof e.moves[0].options.onArrival,'function');
  e.arrive();await settle();assert.equal(e.posts().length,0,'local arrival does not prove server persistence');
  const socket=e.sockets.at(-1),move=socket.sent.at(-1);assert.equal(move.type,'move');assert.equal(move.moving,false);assert.match(move.requestId,/^[a-f0-9-]{36}$/i);
  for(const patch of [{account:e.b},{scene:'coffee2'},{server:2},{owner:e.b},{x:move.x+1}]){await e.ackMovement({patch,save:false});assert.equal(e.posts().length,0,'wrong movement ACK must not release submit');}
  await e.ackMovement();const request=e.pending('POST');assert.ok(request);assert.deepEqual(Object.keys(request.body).sort(),['action','requestId','targetId','version']);assert.equal(request.body.targetId,'station-trash');assert.equal(request.body.action,'search');assert.equal(request.body.version,'local-station-interaction-v1');assert.match(request.body.requestId,/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i);
  assert.equal(request.options.credentials,'same-origin');assert.equal(materialCount(e.profile,'71000008'),0);assert.equal(materialCount(e.backendProfile,'71000008'),0);assert.equal(e.adoptions.length,adoptsBefore);
  const result=await e.reply(request);assert.equal(result.receipt.material.id,'71000008');assert.equal(materialCount(e.profile,'71000008'),1);assert.equal(materialCount(e.backendProfile,'71000008'),1);assert.deepEqual(ownEconomy(e.profile),economy);assert.equal(e.posts().length,1);assert.ok(e.requests.every(row=>row.url==='/api/station/interactions'));assert.equal(e.context.BoxMissions.calls.some(row=>row!=='refresh'),false,'no generic client task success');
});

test('both authentic station buttons are keyboard-accessible and rendered at the server avatar-top-left foot seats',async t=>{
  const e=await loaded(t),state=e.store.getStationInteractions(e.a);
  for(const target of state.station.targets){const button=targetButton(e,target.id);assert.equal(button.tagName,'BUTTON');assert.ok(button.getAttribute('aria-label')||button.title||button.textContent);assert.equal(button.dataset.targetId,target.id);assert.equal(button.disabled,false);assert.equal(Number.parseFloat(button.style.left),target.position.x+25);assert.equal(Number.parseFloat(button.style.top),target.position.y+65);}
  const request=await startPost(e,'station-dog');assert.equal(request.body.action,'tickle');assert.equal(request.body.targetId,'station-dog');await e.reply(request);assert.equal(materialCount(e.profile,'71000014'),1);assert.equal(materialCount(e.profile,'71000008'),0);
});

test('the scene objects are absent outside a matching own central station context',async t=>{
  for(const options of [{scene:'coffee2'},{scene:'home',visitOwner:'9810002'}])await t.test(JSON.stringify(options),async sub=>{const e=await fixture(sub,options);await settle();assert.equal(e.getAll('.station-interaction-hotspot').length,0);assert.equal(e.api.visible,false);assert.equal(e.requests.length,0);});
});

test('visible station props with an old foreign-owner snapshot remain unconfirmed until a valid authoritative GET',async t=>{
  // A snapshot's old visitOwner can survive a legitimate public-scene join;
  // props alone must not treat it as either authority or permission to act.
  const e=await fixture(t,{scene:'1',visitOwner:'9810002'});await settle();assert.equal(e.getAll('.station-interaction-hotspot').length,2);const initial=e.pending();assert.ok(initial);await e.reply(initial);assert.equal(e.profile.visitOwner,e.b);assert.equal(e.adoptions.length,0);
  const action=await openTarget(e);assert.equal(action.disabled,true,'the formal GET still has a foreign owner and cannot confirm the current station');assert.match(e.get('.station-interaction-notice').textContent,/资料|确认|读取/);action.click();await settle();assert.equal(e.moves.length,0);assert.equal(e.posts().length,0);assert.equal(e.adoptions.length,0);
});

for(const phase of ['GET','arrival','movement','POST'])test(`late ${phase} work cannot revive an invalidated interaction scope`,async t=>{
  for(const kind of ['close','scene','account','server','owner','profile-scene','logout','pagehide'])await t.test(kind,async sub=>{
    const e=await fixture(sub);await settle();let request,move;
    if(phase==='GET'){targetButton(e).click();await settle();request=e.pending();}
    else{const action=await openTarget(e);action.click();await settle();move=e.moves.at(-1);if(phase!=='arrival'){e.arrive(move);await settle();if(phase==='POST'){await e.ackMovement();request=e.pending('POST');}}}
    const postBefore=e.posts().length,adopts=e.adoptions.length,before=e.change(kind);await settle();
    if(phase==='GET'||phase==='POST')await e.reply(request);else if(phase==='arrival'){e.arrive(move);await settle();}else{await e.ackMovement({save:false});}
    assert.equal(e.api.visible,false);assert.equal(e.get('#stationInteractionsLayer'),null);assert.equal(e.posts().length,postBefore);assert.equal(e.adoptions.length,adopts+(['account','server','owner','profile-scene'].includes(kind)?1:0));
    if(kind==='account')assert.equal(e.profile.account,e.b);else if(kind==='server')assert.equal(e.profile.server,2);else if(kind==='owner')assert.equal(e.profile.visitOwner,e.b);else if(kind==='profile-scene')assert.equal(e.profile.scene,'coffee2');else assert.equal(e.profile.account,before.account);
    if(move&&phase==='arrival')assert.equal(move.cancelled,true,'the pending owned walk is cancelled');assert.equal(e.context.BoxGame.stopCalls,0,'closing must not globally stop an unrelated movement');
  });
});

test('uncertain delivery retries the same UUID and confirms one durable material without synthetic rewards',async t=>{
  const e=await loaded(t),request=await startPost(e),before=ownEconomy(e.profile),original=e.execute(request);assert.equal(materialCount(e.backendProfile,'71000008'),1);await e.reject(request);assert.equal(materialCount(e.profile,'71000008'),0);assert.match(e.get('.station-interaction-notice').textContent,/重试|确认|失败|连接/);
  const action=e.get('.station-interaction-action');assert.equal(action.disabled,false);action.click();await settle();if(e.moves.length>1){e.arrive();await settle();await e.ackMovement();}const retry=e.pending('POST');assert.ok(retry);assert.deepEqual(retry.body,request.body);const replay=await e.reply(retry);assert.equal(replay.replayed,true);assert.equal(replay.receipt.id,original.receipt.id);assert.equal(materialCount(e.profile,'71000008'),1);assert.equal(materialCount(e.backendProfile,'71000008'),1);assert.deepEqual(ownEconomy(e.profile),before);
});

test('duplicate controls and stale detached DOM cannot start two submissions or replay an awarded action',async t=>{
  const e=await loaded(t),old=await openTarget(e);old.click();old.click();old.dispatchEvent({type:'click'});await settle();assert.equal(e.moves.length,1);e.arrive();e.arrive();await settle();await e.ackMovement();assert.equal(e.posts().length,1);await e.reply(e.pending('POST'));old.dispatchEvent({type:'click'});await settle();assert.equal(e.posts().length,1);e.api.close();old.dispatchEvent({type:'click'});await settle();assert.equal(e.moves.length,1);
});

test('invalid receipt or foreign/stale profile cannot be adopted, and a retry confirms the original committed receipt',async t=>{
  const corruptions=[
    ['owner',result=>{result.station.owner.account='not-the-requester';}],
    ['account',result=>{result.profile.account='not-the-requester';}],
    ['server',result=>{result.profile.server=2;}],
    ['scene',result=>{result.profile.scene='coffee2';}],
    ['visit owner',result=>{result.profile.visitOwner='other-owner';}],
    ['revision',result=>{result.profile.revision=0;}],
    ['nonce',result=>{result.receipt.requestId=crypto.randomUUID();}],
    ['target',result=>{result.receipt.targetId='station-dog';}],
    ['action',result=>{result.receipt.action='tickle';}],
    ['material id',result=>{result.receipt.material.id='71000014';}],
    ['material quantity',result=>{result.receipt.material.quantity=2;}],
    ['missing receipt',result=>{delete result.receipt;}]
  ];
  for(const [name,mutate] of corruptions)await t.test(name,async sub=>{
    const e=await loaded(sub),request=await startPost(e),before=copy(e.profile),adopts=e.adoptions.length;
    const original=e.execute(request);await e.reply(request,{transform:result=>{mutate(result);return result;}});
    assert.equal(e.adoptions.length,adopts);assert.deepEqual(copy(e.profile),before);assert.equal(materialCount(e.backendProfile,'71000008'),1,'the API committed independently of its malformed reply');
    const action=e.get('.station-interaction-action');assert.equal(action.disabled,false);action.click();await settle();if(e.moves.length>1){e.arrive();await settle();await e.ackMovement();}const retry=e.pending('POST');assert.ok(retry);assert.deepEqual(retry.body,request.body);const result=await e.reply(retry);assert.equal(result.receipt.id,original.receipt.id);assert.equal(materialCount(e.profile,'71000008'),1);assert.equal(materialCount(e.backendProfile,'71000008'),1);
  });
});

test('authoritative cooldown and daily limits disable fresh actions and display their actual server counts',async t=>{
  const e=await loaded(t),post=await startPost(e);await e.reply(post);assert.equal(e.get('.station-interaction-action').disabled,true);assert.match(e.get('.station-interaction-status').textContent,/1\s*\/\s*20|1.*20/);assert.match(e.get('#stationInteractionsLayer').textContent,/冷却|稍后|秒/);
  e.api.close();
  for(let i=1;i<20;i++){e.advance(60000);e.store.savePosition(e.a,{scene:'1',server:1,visitOwner:'',x:630,y:295,direction:5});e.store.stationInteractionAction(e.a,{targetId:'station-trash',action:'search',requestId:crypto.randomUUID(),version:'local-station-interaction-v1'});}
  e.context.BoxAPI.adopt(copy(e.backendProfile));await settle();const action=await openTarget(e);assert.equal(action.disabled,true);assert.match(e.get('.station-interaction-status').textContent,/20\s*\/\s*20|20.*20/);assert.match(e.get('#stationInteractionsLayer').textContent,/今天|次数|用完|明天|上限/);const moves=e.moves.length;action.click();await settle();assert.equal(e.moves.length,moves);assert.equal(e.posts().length,1);
});

test('failed authoritative movement confirmation is retryable without any material POST',async t=>{
  const e=await loaded(t),action=await openTarget(e);action.click();await settle();e.arrive();await settle();const socket=e.sockets.at(-1),move=socket.sent.at(-1);socket.receive({type:'error',requestId:move.requestId,code:'movement',message:'服务端未接受本次位置'});await settle();assert.equal(e.posts().length,0);assert.equal(materialCount(e.profile,'71000008'),0);assert.equal(e.get('.station-interaction-action').disabled,false);assert.match(e.get('.station-interaction-notice').textContent,/位置|到达|重试|同步|确认/);
  e.get('.station-interaction-action').click();await settle();e.arrive();await settle();await e.ackMovement();assert.equal(e.posts().length,1);await e.reply(e.pending('POST'));assert.equal(materialCount(e.profile,'71000008'),1);
});

test('higher same-account revision prevents late GET or POST from replacing current profile state',async t=>{
  const e=await loaded(t),post=await startPost(e),result=e.execute(post),fresh={...copy(e.profile),revision:result.profile.revision+10,coins:12345};e.context.BoxAPI.adopt(fresh);const adopts=e.adoptions.length;await e.reply(post);assert.equal(e.adoptions.length,adopts);assert.equal(e.profile.coins,12345);assert.equal(e.profile.revision,fresh.revision);
});

test('closing after a committed but unknown POST preserves only that same-scope UUID for explicit confirmation',async t=>{
  const e=await loaded(t),post=await startPost(e),result=e.execute(post),oldAction=e.get('.station-interaction-action');e.api.close();await e.reply(post);assert.equal(e.api.visible,false);assert.equal(materialCount(e.profile,'71000008'),0);
  oldAction.dispatchEvent({type:'click'});await settle();assert.equal(e.posts().length,1);const action=await openTarget(e);assert.equal(action.disabled,false,'known uncertain ticket may be confirmed through authoritative cooldown');assert.match(action.textContent,/重试|确认/);action.click();await settle();e.arrive();await settle();await e.ackMovement();const retry=e.pending('POST');assert.deepEqual(retry.body,post.body);const replay=await e.reply(retry);assert.equal(replay.receipt.id,result.receipt.id);assert.equal(replay.replayed,true);assert.equal(materialCount(e.profile,'71000008'),1);assert.equal(materialCount(e.backendProfile,'71000008'),1);
});

test('changing targets does not reuse another object ticket or submit an old detached action',async t=>{
  const e=await loaded(t),first=await startPost(e);await e.reject(first);const trashAction=e.get('.station-interaction-action'),dogAction=await openTarget(e,'station-dog');trashAction.dispatchEvent({type:'click'});await settle();assert.equal(e.posts().length,1);dogAction.click();await settle();e.arrive();await settle();await e.ackMovement();const second=e.pending('POST');assert.equal(second.body.targetId,'station-dog');assert.equal(second.body.action,'tickle');assert.notEqual(second.body.requestId,first.body.requestId);await e.reply(second);assert.equal(materialCount(e.profile,'71000014'),1);assert.equal(materialCount(e.backendProfile,'71000008'),0);
});

test('scope leave and return invalidate detached world controls, old reads and uncertain nonce tickets',async t=>{
  const e=await loaded(t),oldHotspot=targetButton(e),first=await startPost(e);await e.reject(first);e.change('scene');e.context.BoxScenes.current='1';e.context.BoxGame.currentScene='1';e.context.dispatchEvent({type:'box:scenechanged',detail:{id:'1'}});await settle();assert.notEqual(targetButton(e),oldHotspot);oldHotspot.dispatchEvent({type:'click'});assert.equal(e.api.visible,false);
  const room=e.context.BoxOnline.room,p=e.backendProfile;e.sockets.at(-1).receive({type:'presence',self:{account:e.a,x:p.x,y:p.y,direction:p.direction,moving:false,...room},players:[],serverTime:e.now});assert.equal(e.context.BoxOnline.ready,true);
  const second=await startPost(e);assert.notEqual(second.body.requestId,first.body.requestId);await e.reply(second);assert.equal(materialCount(e.backendProfile,'71000008'),1);
});

test('same-scope newer read aborts an earlier GET and malformed state cannot authorize an action',async t=>{
  const mutations=[
    ['owner',value=>{value.station.owner.account='not-the-requester';}],
    ['profile',value=>{value.profile.account='not-the-requester';}],
    ['rules',value=>{value.station.rules.quantity=99;}],
    ['position',value=>{value.station.targets[0].position.x++;}],
    ['duplicate target',value=>{value.station.targets[1]=copy(value.station.targets[0]);}],
    ['stale profile',value=>{value.profile.revision=0;}]
  ];
  for(const [label,mutate] of mutations)await t.test(label,async sub=>{
    const e=await loaded(sub);targetButton(e).click();await settle();const first=e.pending();targetButton(e).click();await settle();const later=e.pending();assert.notEqual(later,first);await e.reply(later,{transform:value=>{mutate(value);return value;}});assert.equal(e.get('.station-interaction-action').disabled,true);assert.match(e.get('.station-interaction-notice').textContent,/资料|确认|读取/);await e.reply(first);assert.equal(e.get('.station-interaction-action').disabled,true);assert.equal(e.posts().length,0);assert.equal(e.adoptions.length,0);assert.equal(materialCount(e.profile,'71000008'),0);
  });
});

test('busy dialog exposes a usable close control and Escape cancels only its owned walk without delayed revival',async t=>{
  const e=await loaded(t),action=await openTarget(e);assert.equal(e.get('.station-interaction-panel').getAttribute('aria-busy'),'false');action.click();await settle();assert.equal(e.get('.station-interaction-panel').getAttribute('aria-busy'),'true');const close=e.get('.station-interaction-close');assert.equal(close.disabled,false);const layer=e.get('#stationInteractionsLayer');layer.dispatchEvent({type:'keydown',key:'Escape'});assert.equal(e.api.visible,false);assert.equal(e.moves[0].cancelled,true);e.arrive();await settle();assert.equal(e.posts().length,0);assert.equal(e.context.BoxGame.stopCalls,0);const reopened=await openTarget(e);assert.equal(reopened.disabled,false);assert.equal(e.get('.station-interaction-panel').getAttribute('aria-busy'),'false');
});

test('terminal logout/pagehide cannot be reinitialized or revived by a new profile or scene event',async t=>{
  for(const kind of ['logout','pagehide'])await t.test(kind,async sub=>{const e=await loaded(sub);e.change(kind);e.context.BoxAPI.adopt(copy(e.backendProfile));e.context.dispatchEvent({type:'box:scenechanged',detail:{id:'1'}});e.api.init({container:e.map});await settle();assert.equal(e.api.visible,false);assert.equal(e.getAll('.station-interaction-hotspot').length,0);assert.equal(e.requests.length,0);assert.equal(e.get('#stationInteractionsLayer'),null);});
});

test('a real 409 rejection refreshes authoritative state and a subsequent arrival uses a new nonce',async t=>{
  const e=await loaded(t),post=await startPost(e);e.store.savePosition(e.a,{scene:'1',server:1,visitOwner:'',x:300,y:300,direction:5});const denied=await e.reply(post);assert.equal(post.status,409);assert.equal(denied.code,'STATION_DISTANCE');assert.equal(materialCount(e.backendProfile,'71000008'),0);assert.equal(e.adoptions.length,0);const refresh=e.pending();assert.ok(refresh,'failed write triggers an explicit read');await e.reply(refresh);assert.equal(e.get('.station-interaction-action').disabled,false);assert.equal(e.get('.station-interaction-panel').getAttribute('aria-busy'),'false');e.get('.station-interaction-action').click();await settle();e.arrive();await settle();await e.ackMovement();const retry=e.pending('POST');assert.notEqual(retry.body.requestId,post.body.requestId,'definite server rejection must not retain an uncertain ticket');await e.reply(retry);assert.equal(materialCount(e.profile,'71000008'),1);assert.equal(materialCount(e.backendProfile,'71000008'),1);
});

test('a real 429 cooldown response refreshes counts and cannot bypass the next server cooldown',async t=>{
  const e=await loaded(t),post=await startPost(e),other=e.store.stationInteractionAction(e.a,{targetId:'station-trash',action:'search',requestId:crypto.randomUUID(),version:'local-station-interaction-v1'});const denied=await e.reply(post);assert.equal(post.status,429);assert.equal(denied.code,'STATION_COOLDOWN');assert.equal(materialCount(e.profile,'71000008'),0);assert.equal(materialCount(e.backendProfile,'71000008'),1);await e.reply(e.pending());assert.equal(e.get('.station-interaction-action').disabled,true);assert.match(e.get('.station-interaction-status').textContent,/1.*20/);const moves=e.moves.length;e.get('.station-interaction-action').click();assert.equal(e.moves.length,moves);assert.equal(e.posts().length,1);e.advance(other.station.rules.cooldownMs);e.get('.station-interaction-refresh').click();await settle();await e.reply(e.pending());assert.equal(e.get('.station-interaction-action').disabled,false);e.get('.station-interaction-action').click();await settle();e.arrive();await settle();await e.ackMovement();const next=e.pending('POST');assert.notEqual(next.body.requestId,post.body.requestId);await e.reply(next);assert.equal(materialCount(e.profile,'71000008'),2);assert.equal(materialCount(e.backendProfile,'71000008'),2);
});

test('real guest-home to central-station join works with an old account snapshot and adopts only the valid new receipt scope',async t=>{
  const e=await fixture(t,{scene:'home',visitOwner:'9810002'});await settle();assert.equal(e.profile.scene,'home');assert.equal(e.profile.visitOwner,e.b);assert.equal(e.context.BoxOnline.room.scene,'home');assert.equal(e.context.BoxOnline.room.owner,e.b);assert.equal(e.getAll('.station-interaction-hotspot').length,0);
  e.context.BoxScenes.current='1';e.context.BoxGame.currentScene='1';e.context.dispatchEvent({type:'box:scenechanged',detail:{id:'1'}});await settle();
  const socket=e.sockets.at(-1),join=socket.sent.at(-1);assert.deepEqual(join,{type:'join',server:1,scene:'1',owner:''});assert.equal(e.context.BoxOnline.ready,false);assert.equal(e.posts().length,0);
  e.store.savePosition(e.a,{scene:'1',server:1,visitOwner:'',x:512,y:400,direction:5});const joined=e.backendProfile;socket.receive({type:'presence',self:{account:e.a,name:joined.name,x:joined.x,y:joined.y,direction:joined.direction,moving:false,...e.context.BoxOnline.room},players:[],serverTime:e.now});await settle();
  assert.equal(e.context.BoxOnline.ready,true);assert.equal(e.backendProfile.scene,'1');assert.equal(e.backendProfile.visitOwner,'');assert.equal(e.profile.scene,'home','the real WS presence does not adopt the account profile');assert.equal(e.profile.visitOwner,e.b);assert.equal(e.getAll('.station-interaction-hotspot').length,2,'visible authenticated station scope must not depend on the old saved home snapshot');
  const arrivalRead=e.pending();assert.ok(arrivalRead,'scene entry requests the authoritative station snapshot');assert.equal(arrivalRead.body,undefined);await e.reply(arrivalRead);assert.equal(e.profile.scene,'home');assert.equal(e.profile.visitOwner,e.b);assert.equal(e.adoptions.length,0);
  const action=await openTarget(e);assert.equal(action.disabled,false);assert.equal(e.posts().length,0);assert.equal(e.profile.scene,'home','read-only GET leaves the old snapshot intact until the receipt is validated');assert.equal(e.profile.visitOwner,e.b);action.click();await settle();e.arrive();await settle();assert.equal(e.posts().length,0);await e.ackMovement();const request=e.pending('POST');assert.ok(request);const result=await e.reply(request);
  assert.equal(result.profile.scene,'1');assert.equal(result.profile.visitOwner,'');assert.equal(e.profile.scene,'1');assert.equal(e.profile.visitOwner,'');assert.equal(materialCount(e.profile,'71000008'),1);assert.equal(e.api.visible,true,'own valid POST profile adoption must not cancel its result UI');assert.match(e.get('.station-interaction-notice').textContent,/彩色玻璃/);assert.equal(e.get('.station-interaction-panel').getAttribute('aria-busy'),'false');assert.equal(e.getAll('.station-interaction-hotspot').length,2);assert.equal(e.posts().length,1);
});

test('an earlier profile listener mutating the same response object cannot use the owned-adoption exception to keep an invalid scene alive',async t=>{
  let modified=null;
  const e=await loaded(t,{beforeStationProfile(event){if(materialCount(event.detail,'71000008')===1){modified=event.detail;event.detail.scene='coffee2';}}}),post=await startPost(e);await e.reply(post);
  assert.ok(modified,'the earlier listener saw and changed the actual adopted object');assert.equal(e.profile,modified);assert.equal(e.profile.scene,'coffee2');assert.equal(e.api.visible,false);assert.equal(e.get('#stationInteractionsLayer'),null);assert.equal(e.posts().length,1);assert.equal(materialCount(e.backendProfile,'71000008'),1,'the authorized API transaction remains committed independently of later UI scope invalidation');
});

test('湿地只放一个漂流瓶，可选择四种行为；等待落点回执，不让迟到请求污染新场景',async t=>{
  const e=await loaded(t,{scene:'7'}),before=ownEconomy(e.profile);
  assert.equal(e.getAll('.station-interaction-hotspot').length,1);
  const button=targetButton(e,'wetland-pray');assert.equal(button.getAttribute('aria-label'),'漂流瓶');
  await openTarget(e,'wetland-pray');
  const choices=()=>e.getAll('.station-bottle-choice');
  assert.deepEqual(choices().map(n=>n.getAttribute('aria-label')),['选择祈祷','选择研究','选择提问','选择祝福']);
  assert.equal(choices()[0].getAttribute('aria-pressed'),'true');
  choices()[1].click();assert.equal(choices()[1].getAttribute('aria-pressed'),'true');
  const action=e.get('.station-interaction-action');
  assert.equal(action.textContent,'研究');action.click();await settle();
  assert.ok(choices().every(n=>n.disabled));assert.equal(e.posts().length,0);
  e.arrive();await settle();assert.equal(e.posts().length,0);await e.ackMovement();
  const req=e.pending('POST');assert.equal(req.body.targetId,'wetland-study');assert.equal(req.body.action,'study');
  assert.equal(req.body.version,'local-wetland-bottle-v1');
  await e.reply(req);assert.equal(materialCount(e.profile,'71000020'),1);assert.deepEqual(ownEconomy(e.profile),before);
  assert.match(e.get('.station-interaction-notice').textContent,/幽幽伞/);assert.equal(e.get('.station-interaction-action').disabled,true);
  choices()[2].click();assert.equal(e.get('.station-interaction-action').disabled,false);
  e.get('.station-interaction-action').click();await settle();e.arrive();await settle();await e.ackMovement();
  const other=e.pending('POST'),saved=e.adoptions.length;
  assert.equal(other.body.action,'ask');e.change('scene');await settle();await e.reply(other);
  button.click();assert.equal(e.api.visible,false);assert.equal(e.adoptions.length,saved);
  assert.equal(e.getAll('.station-interaction-hotspot').length,0);
});

test('1018 任务入口只在车站打开指定目标，不代替走近或领取',async t=>{
  const e=await loaded(t);
  assert.equal(e.api.openStation('wetland-pray'),false);
  for(const [id,label] of [['station-trash','翻找垃圾箱'],['station-dog','给小狗挠痒痒']]){
    assert.equal(e.api.openStation(id),true);
    await settle();await e.reply(e.pending());
    assert.equal(e.get('.station-interaction-action').textContent,label);
    e.api.close();
  }
  e.change('scene');assert.equal(e.api.openStation('station-dog'),false);
  assert.equal(e.posts().length,0);assert.equal(e.moves.length,0);
  const wet=await loaded(t,{scene:'7'});
  assert.equal(wet.api.openStation('station-trash'),false);assert.equal(wet.api.visible,false);
});

test('车站物件点开可选动作：主动作保留，切换不自动领取，走近后切换动作不受前项冷却影响',async t=>{
  for(const [target,labels,verb,material] of [
    ['station-trash',['翻找','修理','清理','查看','涂鸦'],'repair','71000017'],
    ['station-dog',['挠痒痒','逗一下','提问','涂鸦'],'tease','71000012']
  ])await t.test(target,async sub=>{
    const e=await loaded(sub);
    await openTarget(e,target);
    const choices=()=>e.getAll('.station-action-choice');
    assert.equal(e.getAll('.station-interaction-hotspot').length,2);
    assert.deepEqual(choices().map(v=>v.getAttribute('aria-label')),labels.map(s=>'选择'+s));
    choices()[1].click();
    assert.equal(choices()[1].getAttribute('aria-pressed'),'true');
    assert.equal(e.moves.length,0);assert.equal(e.posts().length,0);
    e.get('.station-interaction-action').click();await settle();assert.ok(choices().every(o=>o.disabled));
    e.arrive();await settle();assert.equal(e.posts().length,0);await e.ackMovement();
    const req=e.pending('POST');assert.equal(req.body.targetId,target+'-'+verb);assert.equal(req.body.action,verb);
    await e.reply(req);
    assert.equal(materialCount(e.profile,material),1);assert.match(e.get('.station-interaction-notice').textContent,/公民材料/);
    assert.equal(e.get('.station-interaction-action').disabled,true);
    choices()[0].click();assert.equal(e.get('.station-interaction-action').disabled,false);
    e.api.close();assert.equal(e.api.openStation(target),true);
    await settle();await e.reply(e.pending());
    assert.equal(choices()[0].getAttribute('aria-pressed'),'true');
    assert.equal(e.posts().length,1);
  });
});

test('错误的扩展材料或动作资料不会用于提交',async t=>{
  const e=await loaded(t);targetButton(e).click();await settle();
  await e.reply(e.pending(),{transform:v=>{v.station.targets[0].choices[0].material.id='71000019';return v;}});
  assert.match(e.get('.station-interaction-notice').textContent,/资料/);
  assert.equal(e.get('.station-interaction-action').disabled,true);
  assert.equal(e.posts().length,0);
});

test('场景采集物：一个可点区域对应一个物件，动作、落点和背包跟随服务端；切图后旧按钮失效',async t=>{
  for(const [scene,site,name,actions] of [
    ['5','village-balloons','彩色气球',['admire']],
    ['5','village-house','南瓜屋',['clean']],
    ['6','desert-cactus','仙人掌',['pick','trim']],
    ['6','desert-pyramid','金字塔石像',['study']],
    ['7','wetland-flower','野花',['pick','trim']],
    ['10','dream-coin','银币',['inspect']],
    ['ballRoom','dance-coral','红珊瑚',['admire']],
    ['book','library-table','书桌',['search']],
    ['treeHouse','tree-books','旧书',['inspect']],
    ['peanutplanet','planet-rover','太空车',['repair']],
    ['gamehall','arcade-moon','布月亮',['bless']]
  ])await t.test(name,async sub=>{
    const e=await loaded(sub,{scene}),id=site+'-'+actions[0],button=targetButton(e,id);
    assert.equal(button?.getAttribute('aria-label'),name);
    assert.ok(button.classList.contains('station-field-spot'));
    const s=e.store.getStationInteractions(e.a).station;
    assert.equal(e.getAll('.station-field-spot').length,new Set(s.finds.map(row=>row.site)).size);
    const before=ownEconomy(e.profile);await openTarget(e,id);
    const choices=()=>e.getAll('.station-action-choice');
    assert.equal(choices().length,actions.length);
    for(const [i,action] of actions.entries()){
      const target=s.finds.find(row=>row.id===site+'-'+action);
      choices()[i].click();assert.ok(choices()[i].textContent.includes(target.material.name));
      const submit=e.get('.station-interaction-action');assert.equal(submit.textContent,target.actionLabel);
      assert.equal(submit.disabled,false);submit.click();await settle();
      assert.deepEqual([e.moves.at(-1).x,e.moves.at(-1).y],[target.position.x,target.position.y]);
      e.arrive();await settle();assert.equal(e.posts().length,i);await e.ackMovement();
      const req=e.pending('POST');assert.equal(req.body.version,s.rules.version);assert.equal(req.body.targetId,target.id);
      await e.reply(req);assert.equal(materialCount(e.profile,target.material.id),1);
      assert.equal(e.get('.station-interaction-action').disabled,true);
    }
    assert.deepEqual(ownEconomy(e.profile),before);
    e.change('scene');button.click();assert.equal(e.api.visible,false);
    assert.equal(e.getAll('.station-field-spot').length,0);
  });
});

test('盒报 91 · 四地保留旧入口，五个物件六项动作分别走近、确认、入包',async t=>{
  const ctx={};vm.runInNewContext(fs.readFileSync(path.join(publicRoot,'local-navigation.js'),'utf8'),ctx);
  const world={addEventListener(){}};
  vm.runInNewContext(fs.readFileSync(path.join(publicRoot,'local-scenes.js'),'utf8'),{window:world});
  const scenes=world.BoxScenes.scenes;
  const signs={pyramid:['zuma','auctionHall','expedition2302','pyramidO'],square:['squareO','rallyDart','homeTree'],
    beach:['isleYouyou','mirrorBeachIn','beachChest'],'7':['treeHouse','soccer','mirrorWetlandIn','frogJump','wetlandEgg']};
  // Fixed footprints from scene.css, plus the dynamic rectangles in the scene data.
  const fixed={pyramid:[[316,139,171,211],[191,341,199,173],[0,520,190,70]],square:[[0,90,146,116]],
    beach:[[365,190,160,95],[760,100,262,125]],'7':[[620,85,110,214],[369,186,143,156],[787,433,48,46],[859,333,74,88],[626,371,104,96]]};
  const overlaps=([x,y,w,h],[a,b,c,d])=>x<a+c&&x+w>a&&y<b+d&&y+h>b;
  const samples=[
    ['pyramid','pyramid-mini','小金字塔','观赏小塔',[198,259,110,44],396,321,[['admire','观赏','71000009','初级白水晶']]],
    ['pyramid','pyramid-sphinx','狮身人面像','狮像·示意',[731,394,124,44],680,340,[['inspect','查看','71000016','残缺蜘蛛脚']]],
    ['square','square-fountain','喷水池','观赏水池',[154,218,112,44],253,229,[['admire','观赏','71000009','初级白水晶']]],
    ['beach','beach-palm','椰子树','修理树架',[557,249,106,44],536,299,[['repair','修理','71000017','丫丫棍']]],
    ['7','wetland-canopy','魔法树屋','树屋取材',[497,113,112,44],608,275,
     [['trim','修剪','71000011','三叶草'],['pick','采摘','71000015','嫩树叶']]]
  ];
  for(const [scene,site,label,caption,rect,x,y,steps] of samples)await t.test(label,async sub=>{
    const e=await loaded(sub,{scene}),id=site+'-'+steps[0][0],spot=targetButton(e,id);
    assert.equal(spot.textContent,caption);assert.ok(spot.getAttribute('aria-label').includes(label));
    assert.deepEqual(['left','top','width','height'].map(k=>parseFloat(spot.style[k])),rect);
    const room=scenes[scene];
    for(const key of signs[scene])assert.ok(room.ops.some(o=>o.id===key),key);
    const boxes=[...fixed[scene],room.mirrorPortal?.rect,...room.ops.flatMap(o=>[o.rect,o.islandRect,o.rally,o.energy,o.path?.rect])];
    for(const area of boxes)if(area?.length===4)assert.ok(!overlaps(rect,area),site+' 与 '+area);
    const foot={x:x+25,y:y+65};
    assert.deepEqual(copy(ctx.BoxNavigation.plan(scene,{x:537,y:465},foot)).at(-1),foot);
    const before=ownEconomy(e.profile);
    await openTarget(e,id);
    assert.equal(e.get('.station-interaction-title').textContent,label);
    assert.equal(e.get('.station-field-detail').dataset.site,site);
    const rules=e.get('.station-verb-rules').textContent;
    assert.match(rules,/本机重温.*60 秒.*20 次.*北京时间 8 点/);
    if(site==='pyramid-sphinx')assert.match(rules,/示意/);
    if(scene==='7'){
      assert.ok(targetButton(e,'wetland-flower-pick'));assert.ok(targetButton(e,'wetland-pray'));
      assert.equal(e.getAll('.station-field-spot').length,2);assert.match(rules,/分别计时/);
    }
    const choices=()=>e.getAll('.station-action-choice');
    assert.deepEqual(choices().map(el=>el.getAttribute('aria-label')),steps.map(s=>'选择'+s[1]));
    for(const [i,[action,title,item,name]] of steps.entries()){
      choices()[i].click();assert.equal(e.moves.length,i);assert.equal(e.posts().length,i);
      const submit=e.get('.station-interaction-action');
      assert.equal(submit.textContent,title);assert.equal(submit.disabled,false);
      submit.click();submit.click();await settle();
      assert.equal(e.moves.length,i+1);assert.deepEqual([e.moves.at(-1).x,e.moves.at(-1).y],[x,y]);
      e.arrive();await settle();assert.equal(e.posts().length,i);await e.ackMovement();
      const req=e.pending('POST');assert.equal(e.posts().length,i+1);
      assert.deepEqual(req.body,{targetId:site+'-'+action,action,requestId:req.body.requestId,
        version:scene==='7'?'local-wetland-bottle-v1':'local-field-'+scene+'-v1'});
      await e.reply(req);assert.deepEqual(e.profile.inventory.items.at(-1),[name,item,3]);
      assert.equal(materialCount(e.profile,item),1);assert.ok(e.get('.station-interaction-action').disabled);
      assert.deepEqual(ownEconomy(e.profile),before);
    }
    choices()[0].click();assert.ok(e.get('.station-interaction-action').disabled);
    e.change('scene');spot.click();assert.equal(e.api.visible,false);
  });
});

test('湿地同种材料 · 野花和树屋互不代选，缺项不可采，错回执仅核对本来的一单',async t=>{
  const e=await loaded(t,{scene:'7'}),item='71000011';
  assert.equal(e.api.openMaterial(item,null,'另一个物件'),false);
  assert.equal(e.api.openMaterial(item),true);await settle();await e.reply(e.pending());
  assert.equal(e.get('.station-interaction-title').textContent,'野花');
  e.api.close();assert.equal(e.api.openMaterial(item,null,'魔法树屋'),true);await settle();
  await e.reply(e.pending(),{transform:d=>{d.station.finds=d.station.finds.filter(r=>r.site!=='wetland-canopy');return d;}});
  assert.ok(e.get('.station-interaction-action').disabled);assert.equal(e.posts().length,0);
  e.api.close();const first=await startPost(e,'wetland-canopy-trim');
  await e.reply(first,{transform:d=>{d.receipt.targetId='wetland-flower-trim';return d;}});
  assert.equal(materialCount(e.profile,item),0);assert.equal(materialCount(e.backendProfile,item),1);
  assert.equal(e.get('.station-interaction-action').textContent,'重试确认结果');
  e.get('.station-interaction-action').click();await settle();e.arrive();await settle();await e.ackMovement();
  const again=e.pending('POST');assert.deepEqual(again.body,first.body);
  assert.equal((await e.reply(again)).replayed,true);assert.equal(materialCount(e.profile,item),1);
  e.api.close();assert.equal(e.api.openMaterial(item,null,'野花'),true);await settle();await e.reply(e.pending());
  assert.equal(e.get('.station-interaction-title').textContent,'野花');assert.equal(e.get('.station-interaction-action').disabled,false);
});

const namedStops=[
  ['stonehenge','island-dodo','渡渡鸟','tease','逗一下','71000012','劣等药材',383,454,[285,388,86,44],[285,443,86,94]],
  ['nongshe','cottage-lamp','南瓜灯','bless','祝福','71000022','小菇灯笼',733,303,[730,244,84,44],[698,157,84,77]]
];
test('逗渡渡鸟和祝福南瓜灯 · 独立可见按钮，保留原入口，走到目标并同步才取一份',async t=>{
  const ctx={};vm.runInNewContext(fs.readFileSync(path.join(publicRoot,'local-navigation.js'),'utf8'),ctx);
  const world={addEventListener(){}};
  vm.runInNewContext(fs.readFileSync(path.join(publicRoot,'local-scenes.js'),'utf8'),{window:world});
  const sign=(room,id)=>world.BoxScenes.scenes[room].ops.find(op=>op.id===id);
  assert.equal(sign('stonehenge','fossil2').island,'12085');
  assert.deepEqual(copy(sign('stonehenge','fossil2').islandRect),namedStops[0].at(-1));
  assert.equal(sign('nongshe','ghostCottage').label,'幽灵派对');
  const css=fs.readFileSync(path.join(publicRoot,'local-station-interactions.css'),'utf8');
  for(const asset of ['canvas/island/fossil-cards.svg','canvas/ghost-party/lamp.svg']){
    assert.ok(css.includes(asset));assert.ok(fs.existsSync(path.join(publicRoot,asset)));
  }
  const overlaps=([x,y,w,h],[a,b,c,d])=>x<a+c&&x+w>a&&y<b+d&&y+h>b;
  for(const [scene,site,name,verb,label,item,title,x,y,rect,old] of namedStops)await t.test(name,async sub=>{
    const e=await loaded(sub,{scene}),id=site+'-'+verb,button=targetButton(e,id),before=ownEconomy(e.profile);
    assert.equal(button.tagName,'BUTTON');assert.equal(button.textContent,label);
    assert.equal(button.getAttribute('aria-label'),name+' · '+label);
    assert.ok(button.classList.contains('station-verb'));
    assert.equal(e.getAll('.station-field-spot').length,1);
    assert.deepEqual(['left','top','width','height'].map(k=>parseFloat(button.style[k])),rect);
    assert.ok(!overlaps(rect,old));
    if(scene==='nongshe')assert.ok(!overlaps(rect,sign('nongshe','captainMino').rect));
    const foot={x:x+25,y:y+65};
    assert.deepEqual(copy(ctx.BoxNavigation.plan(scene,{x:537,y:465},foot)).at(-1),foot);
    assert.equal(e.api.openStation('station-dog'),false);
    const act=await openTarget(e,id);
    assert.equal(e.get('.station-interaction-title').textContent,name);
    assert.equal(e.get('.station-field-detail').dataset.site,site);
    assert.match(e.get('.station-verb-rules').textContent,/本机重温.*60 秒/);
    assert.equal(e.moves.length,0);assert.equal(e.posts().length,0);assert.equal(act.textContent,label);
    act.click();act.click();await settle();
    assert.equal(e.moves.length,1);assert.deepEqual([e.moves[0].x,e.moves[0].y],[x,y]);
    e.arrive();await settle();assert.equal(e.posts().length,0);await e.ackMovement();
    const req=e.pending('POST');assert.equal(e.posts().length,1);
    assert.deepEqual(req.body,{targetId:id,action:verb,version:'local-field-'+scene+'-v1',requestId:req.body.requestId});
    const data=await e.reply(req);assert.equal(data.changed,false);
    assert.deepEqual(e.profile.inventory.items.at(-1),[title,item,3]);assert.equal(materialCount(e.profile,item),1);
    assert.deepEqual(ownEconomy(e.profile),before);assert.equal(e.get('.station-interaction-action').disabled,true);
    assert.ok(e.requests.every(r=>r.url==='/api/station/interactions'));
    e.change('scene');button.click();assert.equal(e.api.visible,false);assert.ok(!button.isConnected);
  });
});

test('两处取材 · 拒绝错动作、缺背包行和错回执，重查同一原单，冷却期不重领',async t=>{
  for(const [scene,site,name,verb,,item] of namedStops)await t.test(name,async sub=>{
    const e=await loaded(sub,{scene}),id=site+'-'+verb;
    targetButton(e,id).click();await settle();
    await e.reply(e.pending(),{transform:d=>{d.station.finds[0].actionLabel='其他动作';return d;}});
    assert.ok(e.get('.station-interaction-action').disabled);assert.equal(e.moves.length,0);
    e.api.close();const first=await startPost(e,id);
    await e.reply(first,{transform:d=>{d.profile.inventory.items.pop();return d;}});
    assert.equal(materialCount(e.profile,item),0);assert.equal(materialCount(e.backendProfile,item),1);
    for(const wrong of [true,false]){
      e.get('.station-interaction-action').click();await settle();e.arrive();await settle();await e.ackMovement();
      const retry=e.pending('POST');assert.deepEqual(retry.body,first.body);
      const data=await e.reply(retry,{transform:d=>{if(wrong)d.receipt.targetId='station-dog-tease';return d;}});
      assert.equal(data.replayed,true);assert.equal(materialCount(e.profile,item),wrong?0:1);
    }
    assert.equal(materialCount(e.backendProfile,item),1);assert.ok(e.get('.station-interaction-action').disabled);
    e.api.close();assert.equal(e.api.openMaterial(item),true);await settle();await e.reply(e.pending());
    assert.equal(e.get('.station-interaction-title').textContent,name);
    assert.equal(e.posts().length,3);assert.equal(e.get('.station-interaction-action').disabled,true);
  });
});

test('两处取材 · 走到一半离场不提交，提交后换站不采用迟到的背包',async t=>{
  const bird=await loaded(t,{scene:'stonehenge'}),walk=await openTarget(bird,'island-dodo-tease');
  walk.click();await settle();bird.change('scene');bird.arrive();await settle();
  assert.equal(bird.posts().length,0);assert.equal(bird.api.visible,false);
  const lamp=await loaded(t,{scene:'nongshe'}),req=await startPost(lamp,'cottage-lamp-bless');
  lamp.execute(req);lamp.change('server');await lamp.reply(req);
  assert.equal(materialCount(lamp.profile,'71000022'),0);
  assert.equal(materialCount(lamp.backendProfile,'71000022'),1);assert.equal(lamp.api.visible,false);
});

test('读到错位或跨场景的采集物不允许出发，计时器不替换正要点击的选项',async t=>{
  const e=await loaded(t,{scene:'6'});
  targetButton(e,'desert-cactus-pick').click();await settle();
  await e.reply(e.pending(),{transform:d=>{d.station.finds[0].position.x+=25;return d;}});
  assert.ok(e.get('.station-interaction-action').disabled);
  e.get('.station-interaction-refresh').click();await settle();await e.reply(e.pending());
  const trim=e.getAll('.station-action-choice')[1];
  for(const timer of e.intervals.values())timer.fn();
  assert.ok(trim.isConnected);trim.click();assert.equal(e.get('.station-interaction-action').textContent,'修剪');
  assert.equal(e.moves.length,0);assert.equal(e.posts().length,0);
});

test('冷却计时中按钮保持焦点；满一分钟不刷新场景即可再次采摘，失败的重新读取不能沿用旧资料',async t=>{
  const e=await loaded(t,{scene:'7'}),post=await startPost(e,'wetland-flower-pick');
  await e.reply(post);
  const submit=e.get('.station-interaction-action'),choice=e.getAll('.station-action-choice')[1];
  choice.focus();
  const tick=ms=>{e.advance(ms);for(const timer of e.intervals.values())timer.fn();};
  tick(59000);assert.ok(submit.disabled);assert.match(e.get('.station-interaction-status').textContent,/等待 1 秒/);
  tick(1000);assert.equal(submit.disabled,false);assert.equal(e.document.activeElement,choice);
  assert.equal(e.posts().length,1);assert.equal(submit,e.get('.station-interaction-action'));
  e.get('.station-interaction-refresh').click();await settle();
  await e.reply(e.pending(),{transform:d=>{d.station.finds=[];return d;}});
  assert.ok(e.get('.station-interaction-action').disabled);
});

const hoopId='arcade-hoop-entertain';
async function playHoop(e){
  const action=await openTarget(e,hoopId);
  assert.equal(action.getAttribute('aria-label'),'娱乐');
  action.click();await settle();e.arrive();await settle();
  assert.ok(!e.get('.hoop-shoot'));assert.equal(e.posts().length,0);
  await e.ackMovement();
  assert.ok(e.get('.hoop-shoot'));assert.equal(e.posts().length,0);
}
async function threeThrows(e){
  for(let i=0;i<3;i++){
    const button=e.get('.hoop-shoot');assert.ok(!button.disabled);
    assert.equal(e.posts().length,0);
    // One aimed shot, two misses. Double presses cannot take the next turn.
    if(!i)e.advance(500);
    button.click();button.click();assert.equal(button.disabled,true);
    assert.equal(e.posts().length,0);e.advance(880);await settle();
  }
}
test('投篮机从游戏大棚走近，三球只获一颗初级黑水晶，重试和练习都不会重复发放',async t=>{
  const e=await loaded(t,{scene:'gamehall'}),before=ownEconomy(e.profile);
  const spot=targetButton(e,hoopId);
  assert.equal(spot?.getAttribute('aria-label'),'投篮机');
  assert.equal(spot.style.top,'60px');assert.equal(spot.style.height,'76px');
  await playHoop(e);await threeThrows(e);
  assert.equal(e.posts().length,1);
  const req=e.pending('POST');assert.equal(req.body.targetId,hoopId);
  assert.deepEqual(Object.keys(req.body).sort(),['action','requestId','targetId','version']);
  e.execute(req);await e.reject(req);e.get('.station-interaction-action').click();await settle();e.arrive();await settle();await e.ackMovement();
  const retry=e.pending('POST');assert.deepEqual(retry.body,req.body);
  await e.reply(retry);assert.equal(materialCount(e.profile,'71000010'),1);
  assert.equal(e.get('.station-interaction-action').disabled,true);
  assert.match(e.get('.station-interaction-notice').textContent,/初级黑水晶/);
  assert.deepEqual(ownEconomy(e.profile),before);
  const again=await loaded(t,{scene:'gamehall'});
  await openTarget(again,hoopId);again.get('.hoop-practice').click();await threeThrows(again);
  assert.equal(again.moves.length,0);assert.equal(again.posts().length,0);
  assert.match(again.get('.station-interaction-notice').textContent,/练习.*1.*3/);
});
test('投篮机关闭、换图、离线销毁时不追发奖，不把出手和计时带到下一场',async t=>{
  for(const kind of ['close','scene','pagehide','logout','account']){
    const e=await loaded(t,{scene:'gamehall'}),existing=new Set(e.intervals.keys()); // Online movement poll
    await playHoop(e);
    const shot=e.get('.hoop-shoot');if(kind!=='scene')shot.click();
    e.change(kind);e.advance(2000);shot.click();await settle();
    assert.ok(!shot.isConnected);
    assert.deepEqual([...e.intervals.keys()].filter(id=>!existing.has(id)),[]);
    assert.equal(e.posts().length,0);assert.equal(materialCount(e.backendProfile,'71000010'),0);
  }
});
test('投篮机支持键盘微调，只有第三球落定才向服务器请求确认',async t=>{
  const e=await loaded(t,{scene:'gamehall'});await playHoop(e);
  for(let i=0;i<3;i++){
    const shot=e.get('.hoop-shoot');
    assert.equal(e.document.activeElement,shot);e.advance(500-i*60);
    shot.dispatchEvent({type:'keydown',key:'ArrowRight'});
    e.advance(400);shot.click();assert.equal(e.posts().length,0);
    e.advance(880);await settle();
  }
  await e.reply(e.pending('POST'));
  assert.match(e.get('.station-interaction-notice').textContent,/3.*3.*初级黑水晶/);
  assert.equal(materialCount(e.profile,'71000010'),1);
});

test('公民打造：七种材料的所有真实采集点只预选动作，显示回到原配方；不会自动领',async t=>{
  const {craftCatalog}=await import('../server/craft-catalog.mjs');
  const {sources,materials}=craftCatalog();
  assert.equal(Object.keys(sources).length,7);
  assert.equal(Object.values(sources).flat().length,18);
  const sites=new Map();
  for(const material of materials){
    const stops=sources[material.id];assert.ok(stops.some(stop=>['1','5','6','7'].includes(stop.scene)));
    for(const {scene,actionLabel,label} of stops){
      if(!sites.has(scene))sites.set(scene,await loaded(t,{scene}));
      const e=sites.get(scene),calls=[];
      assert.equal(e.api.openMaterial(material.id,()=>calls.push(1),label),true);
      await settle();await e.reply(e.pending());
      assert.equal(e.get('.station-interaction-title').textContent,label);
      const button=e.getAll('.station-action-choice').find(el=>el.getAttribute('aria-pressed')==='true');
      assert.ok(button.textContent.includes(actionLabel));assert.ok(button.textContent.includes(material.name));
      assert.equal(e.moves.length,0);assert.equal(e.posts().length,0);
      const back=e.get('.station-craft-return');
      back.click();back.click();
      assert.deepEqual(calls,[1]);assert.equal(e.api.visible,false);
    }
  }
  const station=sites.get('1');
  assert.equal(station.api.openMaterial('71000015'),false);
  assert.equal(station.api.openMaterial('constructor'),false);
  assert.equal(station.api.openMaterial('71000008',()=>assert.fail('不应从离开的场景返回')),true);
  const late=station.get('.station-craft-return');
  station.change('account');late.click();assert.equal(station.api.visible,false);
  assert.equal(station.posts().length,0);
});
