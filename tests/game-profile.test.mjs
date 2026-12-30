import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../public/legacy/local-game.js',import.meta.url),'utf8');
const archiveSrc=source.match(/const newsUrl='(local-news\.html\?v=video-\d+)'/)[1];
const inventoryWindow={};
vm.runInNewContext(fs.readFileSync(new URL('../public/legacy/local-inventory.js',import.meta.url),'utf8'),{window:inventoryWindow});
const routesSource=fs.readFileSync(new URL('../public/legacy/local-travel-routes.js',import.meta.url),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const travelSource=fs.readFileSync(new URL('../public/legacy/local-travel.js',import.meta.url),'utf8');
test('game takes the authenticated server profile and restores its scene, position and direction',()=>{
  const e=setup(),p=e.ctx.BoxGame.profile;assert.equal(p.account,'1001');assert.equal(p.name,'Server Name');assert.equal(p.coins,120);assert.equal(e.ctx.BoxGame.currentScene,'coffee2');assert.equal(e.node('#move').style.left,'600px');assert.equal(e.node('#move').style.top,'420px');assert.equal(e.node('#move').dataset.dir,3);assert.equal(e.node('#coin').textContent,120);
  assert.equal(e.trips.length,0,'initial session restoration must stay immediate');
});

test('main chat keeps failed input and only renders messages after the server echo',()=>{
  const e=setup(),game=e.ctx.BoxGame,input=e.node('#saySomething');input.value='keep me';assert.equal(game.send(input.value),false);assert.equal(input.value,'keep me');assert.equal(game.transcript.length,0);
  e.setCanSend(true);assert.equal(game.send(input.value),true);assert.equal(input.value,'');assert.equal(game.transcript.length,0);
  const packet={id:'same-id',account:'1001',name:'<b>A</b>',text:'<img src=x>'};game.receiveChat(packet);game.receiveChat(packet);assert.equal(game.transcript.length,1);assert.equal(e.node('#chatRecord ul').children[0].children[0].textContent,'<b>A</b>：');assert.equal(e.node('#move .msg span').textContent,'<img src=x>');
});

test('hat changes wait for the server, preserve profile identity and never invent inventory',async()=>{
  const e=setup(),game=e.ctx.BoxGame,original=game.profile;const p=game.equipHat('n95');assert.equal(original.outfit.hat,'default');assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/profile');assert.equal(e.requests[0].options.body.outfit.hat,'n95');
  const saved={...original,outfit:{hat:'n95'},coins:90,name:'Renamed'};e.adopt(saved);e.requests[0].resolve({profile:saved});assert.equal(await p,true);assert.equal(game.profile,original);assert.equal(game.profile.outfit.hat,'n95');assert.equal(e.node('#coin').textContent,90);assert.equal(e.node('#move .name').textContent,'Renamed');
  const denied=game.equipHat('unowned');assert.equal(original.outfit.hat,'n95');e.requests[1].reject(Object.assign(Error('Not owned'),{status:403}));await assert.rejects(denied,/Not owned/);assert.equal(original.outfit.hat,'n95');assert.equal(original.inventory.caps.length,1);
});

test('sound update sends only its boolean field and does not optimistically mutate the profile',async()=>{
  const e=setup(),promise=e.node('#soundDown').onclick();assert.equal(e.ctx.BoxGame.profile.sound,true);assert.deepEqual(Object.keys(e.requests[0].options.body),['sound']);assert.equal(e.requests[0].options.body.sound,false);
  e.adopt({...e.ctx.BoxGame.profile,sound:false});e.requests[0].resolve({profile:e.ctx.BoxGame.profile});await promise;assert.equal(e.ctx.BoxGame.profile.sound,false);
});

function grantedSwim(e){
  const p=e.ctx.BoxGame.profile;
  return {...p,revision:p.revision+1,outfit:{hat:'swim'},inventory:{...p.inventory,caps:[...p.inventory.caps,['swim','救生圈',0,'Infinity']]}};
}
test('quay swim click claims once and adopts the actual server grant before showing success',async()=>{
  const e=setup({scene:'matou'});e.ctx.BoxAPI.adopt=value=>e.adopt(value);
  e.ctx.onSceneHotspot('getSwimCap','领取救生圈',{});
  e.ctx.onSceneHotspot('getSwimCap','领取救生圈',{});
  assert.equal(e.requests.length,1);
  assert.equal(e.requests[0].path,'/api/claims');
  assert.equal(e.requests[0].options.method,'POST');
  assert.deepEqual({...e.requests[0].options.body},{claim:'swim'});
  assert.equal(e.requests[0].options.adoptProfile,false);
  assert.equal(e.ctx.BoxGame.profile.outfit.hat,'default');
  assert.equal(e.ctx.BoxGame.profile.inventory.caps.some(row=>row[0]==='swim'),false);
  e.requests[0].resolve({profile:grantedSwim(e),alreadyOwned:false});await flush();
  assert.equal(e.ctx.BoxGame.profile.outfit.hat,'swim');
  assert.equal(e.ctx.BoxGame.profile.inventory.caps.filter(row=>row[0]==='swim').length,1);
  assert.equal(e.ctx.BoxGame.profile.coins,120);
  assert.equal(e.node('#move').classList.contains('spring'),false);
  assert.match(e.dialogs.at(-1).text,/救生圈已经帮你穿上/);
});
test('quay claim failure keeps inventory unchanged and a later click can retry',async()=>{
  const e=setup({scene:'matou'});e.ctx.BoxAPI.adopt=value=>e.adopt(value);
  const before=JSON.stringify(e.ctx.BoxGame.profile.inventory);
  e.ctx.onSceneHotspot('getSwimCap','领取救生圈',{});
  e.requests[0].reject(Object.assign(Error('暂时无法连接'),{status:503}));await flush();
  assert.equal(JSON.stringify(e.ctx.BoxGame.profile.inventory),before);
  assert.match(e.dialogs.at(-1).text,/暂时无法连接/);
  e.ctx.onSceneHotspot('getSwimCap','领取救生圈',{});assert.equal(e.requests.length,2);
  e.requests[1].resolve({profile:grantedSwim(e)});await flush();
  assert.equal(e.ctx.BoxGame.profile.outfit.hat,'swim');
});
test('a later unequip remains authoritative when an older claim acknowledgement arrives',async()=>{
  const e=setup({scene:'matou'});
  e.ctx.BoxAPI.adopt=value=>{if(value.revision>e.ctx.BoxAPI.getProfile().revision)e.adopt(value);};
  e.ctx.onSceneHotspot('getSwimCap','领取救生圈',{});const result=grantedSwim(e);
  e.adopt({...result,revision:result.revision+1,outfit:{hat:'default'}});
  e.requests[0].resolve({profile:result});await flush();
  assert.equal(e.ctx.BoxGame.profile.outfit.hat,'default');
  assert.equal(e.ctx.BoxGame.profile.inventory.caps.filter(row=>row[0]==='swim').length,1);
  assert.match(e.dialogs.at(-1).text,/已放入背包/);
  assert.doesNotMatch(e.dialogs.at(-1).text,/帮你穿上/);
});
test('leaving the quay keeps a committed grant but suppresses its late dialog and scene jump',async()=>{
  const e=setup({scene:'matou'});e.ctx.BoxAPI.adopt=value=>e.adopt(value);
  e.ctx.onSceneHotspot('getSwimCap','领取救生圈',{});const result=grantedSwim(e);
  e.ctx.BoxScenes.load('coffee2');
  e.requests[0].resolve({profile:result});await flush();
  assert.equal(e.ctx.BoxGame.profile.outfit.hat,'swim');
  assert.equal(e.ctx.BoxGame.currentScene,'coffee2');
  assert.equal(e.dialogs.length,0);
});
test('a quay response cannot adopt into another account or show its late success',async()=>{
  const e=setup({scene:'matou'});e.ctx.BoxAPI.adopt=value=>e.adopt(value);
  e.ctx.onSceneHotspot('getSwimCap','领取救生圈',{});const result=grantedSwim(e);
  e.adopt({...e.ctx.BoxGame.profile,account:'another-account'});
  e.requests[0].resolve({profile:result});await flush();
  assert.equal(e.ctx.BoxAPI.getProfile().account,'another-account');
  assert.equal(e.ctx.BoxGame.profile.outfit.hat,'default');
  assert.equal(e.dialogs.length,0);
});
test('repeat swim claims explain ownership without granting locally or forcing an equipment change',async()=>{
  const e=setup({scene:'matou'});e.ctx.BoxAPI.adopt=value=>e.adopt(value);
  const owned=grantedSwim(e);owned.outfit={hat:'default'};e.adopt(owned);
  e.ctx.onSceneHotspot('getSwimCap','领取救生圈',{});
  e.requests[0].reject(Object.assign(Error('你已经领取过这份礼物'),{status:409,code:'ALREADY_CLAIMED'}));await flush();
  assert.equal(e.ctx.BoxGame.profile.outfit.hat,'default');
  assert.equal(e.ctx.BoxGame.profile.inventory.caps.filter(row=>row[0]==='swim').length,1);
  assert.match(e.dialogs.at(-1).text,/你已经有救生圈了/);
});
test('native 10040 swim alias uses the same floating movement and only the quay accepts its hotspot',()=>{
  const e=setup({scene:'matou',hat:'10040'});e.ctx.BoxGame.moveTo(710,400);
  assert.equal(e.node('#move').classList.contains('spring'),false);
  assert.equal(e.node('#move').classList.contains('walkani'),false);
  e.ctx.BoxScenes.load('coffee2');e.ctx.onSceneHotspot('getSwimCap','领取救生圈',{});
  assert.equal(e.requests.length,0);
});

test('self movement and its companion use the authenticated absolute vehicle speed; walking remains 100',()=>{
  for(const [hat,speed] of [['default',100],['10119',100],['40034',160],['teacup',160],['40004',150],['40006',170],['snailcar',100]]){
    const e=setup({hat,movementSpeed:speed});e.ctx.BoxGame.moveTo(760,420);
    assert.equal(Number.parseFloat(e.node('#move').style.transitionDuration),160/speed);
    assert.equal(e.node('#mySpirit').style.transitionDuration,e.node('#move').style.transitionDuration);
    e.tick(160/speed*1000-1);assert.equal(e.node('#move').classList.contains('moving'),true);
    e.tick(1);assert.equal(e.node('#move').style.left,'760px');
  }
});

test('server dismount mid-trip freezes the visible location and cancels stale doorway arrival',()=>{
  const e=setup({hat:'40034',movementSpeed:160});let arrivals=0;
  e.ctx.BoxGame.moveTo(920,420,false,{exit:true,onArrival:()=>arrivals++});
  const stale=[...e.timers.values()].find(value=>value.at===2000).fn;
  e.node('#move').computedStyle={...e.node('#move').style,left:'664px',top:'420px'};
  e.adopt({...e.ctx.BoxGame.profile,outfit:{hat:'default'},movementSpeed:100});
  delete e.node('#move').computedStyle;
  assert.deepEqual(position(e),['664px','420px']);assert.equal(e.node('#move').style.transitionDuration,'0s');
  stale();e.tick(3000);assert.equal(arrivals,0);assert.deepEqual(position(e),['664px','420px']);
  e.ctx.BoxGame.moveTo(764,420);assert.equal(e.node('#move').style.transitionDuration,'1s');
});

test('dismounting a source 100px per second slow vehicle also cancels its old doorway callback',()=>{
  const e=setup({hat:'snailcar',movementSpeed:100});e.ctx.BoxGame.profile.inventory.transports.push(['snailcar','尼奔奔蜗牛车',0,'Infinity']);
  let arrivals=0;e.ctx.BoxGame.moveTo(800,420,false,{exit:true,onArrival:()=>arrivals++});
  const stale=[...e.timers.values()].find(value=>value.at===2000).fn;
  e.node('#move').computedStyle={...e.node('#move').style,left:'650px',top:'420px'};
  e.adopt({...e.ctx.BoxGame.profile,outfit:{hat:'default'},movementSpeed:100});delete e.node('#move').computedStyle;
  assert.deepEqual(position(e),['650px','420px']);assert.equal(e.node('#move').style.transitionDuration,'0s');
  stale();e.tick(3000);assert.equal(arrivals,0);assert.deepEqual(position(e),['650px','420px']);
});


function setup({scene='coffee2',hat='default',movementSpeed=100}={}){
  const nodes=new Map(),requests=[],timers=new Map(),images=[],trips=[],sceneLoads=[],dialogs=[],listeners=new Map();let now=0,n=0,canSend=false,document;
  const descendants=el=>el.children.flatMap(child=>[child,...descendants(child)]);
  class Element{
    constructor(){this.id='';this.parentNode=null;this.children=[];this.style={left:'512px',top:'400px',display:'none',setProperty(k,v){this[k]=v;}};this.dataset={dir:'5'};this.classes=new Set();this.attrs=new Map();this.value='';this.innerHTML='';this.textContent='';this.classList={contains:x=>this.classes.has(x),add:(...xs)=>xs.forEach(x=>this.classes.add(x)),remove:(...xs)=>xs.forEach(x=>this.classes.delete(x)),toggle:(x,on)=>{on??=!this.classes.has(x);on?this.classes.add(x):this.classes.delete(x);}};}
    get className(){return [...this.classes].join(' ');}set className(v){this.classes.clear();String(v).split(' ').filter(Boolean).forEach(x=>this.classes.add(x));}get isConnected(){return this===document.body||!!this.parentNode?.isConnected;}
    setAttribute(k,v){this.attrs.set(k,String(v));}getAttribute(k){return this.attrs.get(k)??null;}removeAttribute(k){this.attrs.delete(k);}addEventListener(){}querySelector(s){return node(s);}querySelectorAll(){return [];}
    append(...els){for(const el of els){el.remove?.();el.parentNode=this;this.children.push(el);}}appendChild(el){this.append(el);return el;}prepend(el){el.remove?.();el.parentNode=this;this.children.unshift(el);}insertBefore(el){this.prepend(el);}replaceChildren(...els){this.children=[];this.append(...els);}
    remove(){this.removed=true;if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(el=>el!==this);this.parentNode=null;if(document?.activeElement===this)document.activeElement=document.body;}contains(el){return this===el||descendants(this).includes(el);}focus(){document.activeElement=this;}getAnimations(){return [];}getBoundingClientRect(){return {top:0,left:0,width:1024,height:630};}get firstElementChild(){return this.children[0];}get offsetWidth(){return 50;}
  }
  function get(id){return [document.body,...descendants(document.body)].find(el=>el.id===id)||null;}
  function node(s){const found=/^#[\w-]+$/.test(s)&&get(s.slice(1));if(found)return found;if(!nodes.has(s)){const el=new Element();if(/^#[\w-]+$/.test(s))el.id=s.slice(1);nodes.set(s,el);document.body.appendChild(el);}return nodes.get(s);}
  document={body:new Element(),getElementById:get,querySelector:s=>s==='.swal-overlay--show-modal'||s==='#coffee-stair-foreground'?null:node(s),querySelectorAll:()=>[],createElement:()=>new Element(),createTextNode:text=>({textContent:text,children:[]}),addEventListener(){}};
  class Event{constructor(type,options={}){this.type=type;Object.assign(this,options);this.stopped=false;}preventDefault(){this.defaultPrevented=true;}stopImmediatePropagation(){this.stopped=true;}}
  class Image{constructor(){this.complete=false;this.naturalWidth=0;images.push(this);}load(){this.complete=true;this.naturalWidth=1024;this.onload?.();}fail(){this.onerror?.();}decode(){return Promise.resolve();}}
  const serverProfile={account:'1001',name:'Server Name',skin:'lightblue',coins:120,sound:true,outfit:{hat},movementSpeed,inventory:{caps:[['n95','Hat']],items:[],transports:[]},revision:1,server:3,scene,x:600,y:420,direction:3};
  const swal=options=>{dialogs.push(options);return Promise.resolve(false);};swal.close=()=>{};
  function schedule(fn,delay=0,repeat=false){const id=++n;timers.set(id,{fn,at:now+Math.max(0,Number(delay)||0),delay:Number(delay)||0,repeat});return id;}
  const ctx={document,Image,CustomEvent:Event,console,performance:{now:()=>now},location:{origin:'http://local.test',search:''},swal,fetch:async()=>({json:async()=>Array(8).fill('<path></path>')}),getComputedStyle:el=>el.computedStyle||el.style,
    setTimeout:(fn,delay)=>schedule(fn,delay),clearTimeout:id=>timers.delete(id),setInterval:(fn,delay)=>schedule(fn,delay,true),clearInterval:id=>timers.delete(id),requestAnimationFrame(){return 0;},cancelAnimationFrame(){},
    localStorage:new Proxy({},{get(){throw Error('localStorage must not supply game authority');}}),
    addEventListener(name,fn,options){const rows=listeners.get(name)||[];rows.push({fn,capture:!!options?.capture});listeners.set(name,rows);},removeEventListener(name,fn){listeners.set(name,(listeners.get(name)||[]).filter(row=>row.fn!==fn));},dispatchEvent(event){for(const row of [...(listeners.get(event.type)||[])].sort((a,b)=>Number(b.capture)-Number(a.capture))){row.fn(event);if(event.stopped)break;}},
    BoxAPI:{getProfile:()=>serverProfile,request(path,options){return new Promise((resolve,reject)=>requests.push({path,options,resolve,reject}));},refresh:async()=>serverProfile},
    BoxInventory:{usesSpring:typeof inventoryWindow!=='undefined'?inventoryWindow.BoxInventory.usesSpring:undefined,applyHat(){},refresh(){},init(options){this.options=options;}},BoxAudio:{setMuted(){},muted:false},BoxOnline:{sendChat:()=>canSend,action(){},profileChanged(){}},
    BoxScenes:{scenes:{coffee2:{},matou:{},'1':{},'2':{},'3':{},'4':{}},assetFor:id=>'/map/'+id+'.jpg',load(id){sceneLoads.push(id);this.current=id;ctx.onSceneChanged(id,'Scene '+id);ctx.dispatchEvent(new Event('box:scenechanged',{detail:{id}}));}}};
  ctx.window=ctx;ctx.top={location:{replace(){}}};
  // All motion and scene commit logic runs the production controller, routes
  // and game modules. Only DOM, image decoding and the clock are controlled.
  vm.runInNewContext(travelSource,ctx);vm.runInNewContext(routesSource,ctx);const travel=ctx.BoxTravel.travel;ctx.BoxTravel.travel=(target,options)=>{trips.push({target,options});return travel(target,options);};vm.runInNewContext(source,ctx);
  function tick(ms){const end=now+ms;let count=0;for(;;){const next=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!next)break;if(++count>2000)throw Error('Timer loop');now=next[1].at;if(next[1].repeat)next[1].at+=Math.max(1,next[1].delay);else timers.delete(next[0]);next[1].fn();}now=end;}
  return {ctx,node,get,requests,serverProfile,timers,images,trips,sceneLoads,dialogs,tick,startJourney(id='4'){node('#mapSelect').onchange({target:{value:id}});},async loadAssets(){images.forEach(image=>image.load());await flush();},setCanSend:v=>canSend=v,adopt(value){ctx.BoxAPI.getProfile=()=>value;ctx.dispatchEvent(new Event('box:profile',{detail:value}));}};
}
function position(e){return [e.node('#move').style.left,e.node('#move').style.top];}
function still(e,expected){assert.deepEqual(position(e),expected);for(const cls of ['map-travel-boarded','moving','walkani'])assert.equal(e.node('#move').classList.contains(cls),false);assert.notEqual(e.node('#move').style.opacity,'0');}
function motionLength(e){return e.ctx.BoxTravel.profiles['4'].duration;}

function yinweiScene(e,{ready=false}={}){
  e.ctx.BoxAudio.enterGame=()=>{};e.ctx.BoxAudio.leaveGame=()=>{};
  const originalQuery=e.ctx.document.querySelector;e.ctx.document.querySelector=selector=>selector==='#game2 iframe'?e.node('#game2').children.find(child=>typeof child.src==='string')||null:originalQuery(selector);
  const load=e.ctx.BoxScenes.load.bind(e.ctx.BoxScenes);e.ctx.BoxScenes.load=(id,settings={})=>{load(id);settings.onReady?.();return true;};
  e.ctx.BoxAPI.adopt=value=>{e.adopt(value);return value;};e.ctx.BoxOnline.ready=ready;e.ctx.BoxOnline.room={server:3,scene:'meditationRoom',owner:''};e.ctx.BoxScenes.load('meditationRoom');
  return {frame:()=>e.ctx.document.querySelector('#game2 iframe'),signal:()=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('box:online-count',{detail:{}})),saved:()=>({...e.serverProfile,scene:'meditationRoom',revision:2})};
}

async function contributionPage(){
 const e=setup(),scope=yinweiScene(e,{ready:true}),w=e.ctx,p=scope.saved();
 p.inventory={...p.inventory,items:[['昆塔会令牌','12067',3]]};e.adopt(p);
 const visible=w.BoxGame.openKuntaClub('contribution');assert.equal(e.requests[0].path,'/api/session');
 e.requests[0].resolve({profile:p});await visible;await flush();
 const frame=scope.frame();assert.match(frame.src,/^canvas\/kunta-club\/index\.html\?v=video-\d+#contribution$/);
 frame.setAttribute('src',frame.src);frame.contentWindow={};
 const send=(destination,patch={})=>w.dispatchEvent(new w.CustomEvent('message',{
  origin:w.location.origin,source:frame.contentWindow,data:{type:'box-world:journey-go',rule:'kuntaClub',destination,
   target:{account:p.account,server:p.server,scene:p.scene,...patch}}}));
 return {e,scope,frame,p,w,send};
}

test('堂员变色头巾 · 仅从当前手册定位本人的实物，换号、错站和借用旧窗口均不穿戴',async()=>{
 for(const late of [false,true]){
  const {e,w,scope,frame,p,send}=await contributionPage(),seen=[];
  p.inventory.caps.push([10199,'黄色头巾'],['10206','无关帽子']);
  e.node('#backpack').click=()=>seen.push('open');
  w.BoxInventory={locateHat(ids){seen.push(...ids);}};
  send('10199',{server:6});send('10206');send('10199',{scene:'9'});send('10205');
  assert.deepEqual(seen,[]);assert.equal(scope.frame(),frame);
  send('10199');
  if(late)e.adopt({...p,account:'7880123'});
  await flush();
  assert.deepEqual(seen,late?['open']:['open','10199']);
  send('10199');await flush();assert.equal(e.requests.length,1);
  assert.equal(p.outfit.hat,'default');
 }
});

test('手册换药 · 只让当前窗口转到道场行囊，先确认站台位置，绝不替用道具',async()=>{
 const {e,scope,frame,p,send}=await contributionPage();
 send('pack',{server:5});send('war-8',{account:'7300011'});send('war-NaN');
 assert.equal(scope.frame(),frame);assert.equal(e.requests.length,1);
 send('pack');assert.equal(e.requests.length,2);assert.equal(e.requests[1].path,'/api/session');
 e.requests[1].resolve({profile:p});await flush();
 assert.match(scope.frame().src,/^canvas\/yinwei\/training\.html\?view=pack/);
 send('war-8');assert.equal(e.requests.length,2);
});

test('手册换药 · 先到本人所属堂的驻地确认在线位置，再打开堂战，离场或换人不续开',async()=>{
 for(const state of ['ready','away','changed']){
  const {p,w,e,send}=await contributionPage(),seen=[];
  w.BoxTeams={room:null,close(){},ownerForScene(){return this.room?.owner;},
   async visit(id,current){
    assert.ok(current());seen.push(id);this.room={scene:'tang',owner:p.account,teamId:id};
    w.BoxScenes.load('tang');w.BoxOnline.room={...this.room,server:p.server};return true;
   },
   openCombat(current){assert.ok(current());seen.push('war');return true;}};
  w.BoxOnline.ensureSceneProfile=async({isCurrent})=>{
   assert.ok(isCurrent());e.adopt({...p,scene:'tang',visitTeamId:7,visitOwner:p.account,revision:3});
   if(state==='away')w.BoxScenes.load('9');
   if(state==='changed')e.adopt({...p,account:'7123456'});
  };
  send('war-7');await flush();
  assert.deepEqual(seen,state==='ready'?[7,'war']:[7]);
  assert.equal(e.requests.length,1);
 }
});

test('飞船美容器 · 等本人同步，连按只读一次，离船不带回旧窗口',async()=>{
 for(const leave of [false,true]){
  const e=setup(),scope=yinweiScene(e,{ready:true}),tap=()=>e.ctx.onSceneHotspot('shipCarPaint');
  tap();assert.equal(e.requests.length,0);
  e.ctx.BoxScenes.load('colaShip');e.ctx.BoxOnline.room.scene='colaShip';e.ctx.BoxOnline.ready=false;
  tap();tap();assert.equal(e.requests.length,0);
  e.ctx.BoxOnline.ready=true;scope.signal();tap();assert.equal(e.requests.length,1);
  assert.equal(e.requests[0].path,'/api/session');assert.equal(scope.frame(),null);
  if(leave)e.ctx.BoxScenes.load('8');
  e.requests[0].resolve({profile:{...scope.saved(),scene:'colaShip'}});await flush();
  if(leave){assert.equal(scope.frame(),null);continue;}
  const frame=scope.frame();assert.match(frame.src,/^canvas\/car-paint\/index\.html\?v=video-\d+#ship$/);
  tap();assert.equal(scope.frame(),frame);assert.equal(e.requests.length,1);
 }
});

test('飞船美容器 · 只从当前入口去车库，不代替乘车，保留原车库试色入口',()=>{
 const base=source.match(/const shipPaintUrl='([^']+)#ship'/)[1];
 for(const hat of ['shark','f6']){
  const {e,scope,send,frame}=sagaRoute(base+'#ship','colaShip','carPaint'),seen=[];
  e.serverProfile.inventory.transports=[['40029','雪娃娃车'],['f6','直升机']];
  e.serverProfile.outfit.hat=hat;
  e.ctx.BoxCompanions={openGarage:id=>seen.push(id)};
  send('garageBook',{server:1});send('garageBook',{account:'other'});send('garageBook',{scene:'8'});
  send('garageBook',{},{source:{}});send('garageBook',{},{origin:'null'});
  e.ctx.BoxOnline.ready=false;send('garageBook');e.ctx.BoxOnline.ready=true;
  assert.deepEqual(seen,[]);assert.equal(scope.frame(),frame);
  send('garageBook');send('garageBook');
  assert.deepEqual(seen,[hat==='shark'?'40029':hat]);assert.equal(e.requests.length,0);
 }
 const {e,scope,send}=sagaRoute(base+'#40029','1','carPaint');
 let visits=0;e.ctx.BoxCompanions={openGarage(){visits++;}};
 send('garageBook');assert.equal(visits,1);assert.equal(scope.frame(),null);
});

test('Kunta scene entry waits for authenticated room then reads and adopts saved scope before opening its iframe',async()=>{
  const e=setup(),scope=yinweiScene(e);assert.equal(e.ctx.BoxAPI.getProfile().scene,'coffee2');assert.equal(e.ctx.BoxScenes.current,'meditationRoom');
  const opening=e.ctx.onSceneHotspot('meditationRoomData');assert.equal(scope.frame(),null);assert.equal(e.requests.length,0,'decoded room alone cannot prove saved scope');scope.signal();assert.equal(e.requests.length,0);
  e.ctx.BoxOnline.ready=true;scope.signal();assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');assert.equal(e.requests[0].options.adoptProfile,false);scope.signal();assert.equal(e.requests.length,1,'presence wakeups coalesce');assert.equal(scope.frame(),null);
  e.requests[0].resolve({profile:scope.saved()});assert.equal(await opening,true);assert.equal(e.ctx.BoxAPI.getProfile().scene,'meditationRoom');assert.equal(e.ctx.BoxGame.profile.scene,'meditationRoom');assert.equal(scope.frame().src,'canvas/yinwei/kunta.html');assert.equal(e.timers.size,0);
  const {default:kunta}=await import('./helpers/auth-kunta-fixture.cjs'),saved=e.ctx.BoxAPI.getProfile(),inner=kunta.setup({account:saved.account,server:saved.server,scene:saved.scene});await inner.boot(kunta.packet(await kunta.canonical({account:saved.account})));inner.button('道场修炼').click();assert.ok(inner.button('开始修炼'),'the production Kunta script opens practice in the committed room');assert.equal(inner.messages.length,0,'practice must not navigate back into another copy of its own iframe');
});

test('Kunta frame navigation keeps asset onReady separate from saved destination and preserves v2 duel mode',async()=>{
  const e=setup(),scope=yinweiScene(e,{ready:true});e.ctx.BoxGame.openFrame('canvas/yinwei/kunta.html','旧昆塔');scope.frame().contentWindow={};const source=scope.frame().contentWindow;let ready;
  e.ctx.BoxScenes.load=(id,settings)=>{e.ctx.BoxScenes.current=id;e.ctx.onSceneChanged(id,'道场');e.ctx.dispatchEvent(new e.ctx.CustomEvent('box:scenechanged',{detail:{id}}));ready=settings.onReady;return true;};
  e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{origin:e.ctx.location.origin,source,data:{type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'duels',combatMode:'kunta'}}));assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);ready();assert.equal(scope.frame(),null);assert.equal(e.requests.length,1);
  e.requests[0].resolve({profile:scope.saved()});await flush();assert.equal(scope.frame().src,'canvas/yinwei/index.html?view=duels&combatMode=kunta');assert.equal(e.ctx.BoxAPI.getProfile().scene,'meditationRoom');
});

test('late Kunta canonical scope cannot adopt or reopen after account, server, scene, close, replacement, logout or pagehide',async()=>{
  const exits={account:e=>e.adopt({...e.serverProfile,account:'another'}),server:e=>e.adopt({...e.serverProfile,server:4}),scene:e=>e.ctx.BoxScenes.load('coffee2'),close:e=>e.node('#game2 .close').onclick(),replacement:e=>e.ctx.BoxGame.openFrame('local-news.html','盒报'),logout:e=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('box:logout')),pagehide:e=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('pagehide'))};
  for(const [label,exit] of Object.entries(exits)){const e=setup(),scope=yinweiScene(e,{ready:true}),opening=e.ctx.onSceneHotspot('meditationRoomData'),saved=scope.saved();assert.equal(e.requests.length,1);exit(e);const before=e.ctx.BoxAPI.getProfile();e.requests[0].resolve({profile:saved});assert.equal(await opening,false,label);await flush();assert.equal(e.ctx.BoxAPI.getProfile(),before,label);assert.equal(scope.frame()?.src,label==='replacement'?'local-news.html':undefined,label);assert.equal(e.dialogs.length,0,label);assert.equal(e.timers.size,0,label);}
});

test('Kunta opening rejects mismatched saved scope without synthesizing location, and an unconfirmed room can retry after timeout',async()=>{
  for(const patch of [{scene:'coffee2'},{account:'another'},{server:4},{revision:undefined}]){const e=setup(),scope=yinweiScene(e,{ready:true}),opening=e.ctx.onSceneHotspot('meditationRoomData');e.requests[0].resolve({profile:{...scope.saved(),...patch}});assert.equal(await opening,false);assert.equal(scope.frame(),null);assert.equal(e.ctx.BoxAPI.getProfile().scene,'coffee2');assert.match(e.dialogs.at(-1).text,/场景位置尚未同步/);assert.equal(e.timers.size,0);}
  const e=setup(),scope=yinweiScene(e),first=e.ctx.onSceneHotspot('meditationRoomData');e.tick(5000);assert.equal(await first,false);assert.equal(e.requests.length,0);assert.match(e.dialogs.at(-1).text,/场景连接尚未确认/);e.ctx.BoxOnline.ready=true;const retry=e.ctx.onSceneHotspot('meditationRoomData');e.requests[0].resolve({profile:scope.saved()});assert.equal(await retry,true);assert.equal(scope.frame().src,'canvas/yinwei/kunta.html');assert.equal(e.timers.size,0);
});
test('travel start freezes old walking, closes panels and has no avatar readiness hook',()=>{
  const e=setup({scene:'1'}),player=e.node('#move');e.ctx.onSceneExit('3',{clientX:850,pageY:480},{id:'old-door',isConnected:true});const late=[...e.timers.values()][0].fn;
  player.computedStyle={...player.style,left:'701px',top:'401px'};e.node('#worldMap').style.display='block';e.node('#actionPanel').style.display='block';e.ctx.document.body.style.cursor='crosshair';e.startJourney();delete player.computedStyle;
  still(e,['701px','401px']);assert.equal(player.style.transitionDuration,'0s');assert.equal(e.node('#worldMap').style.display,'none');assert.equal(e.node('#actionPanel').style.display,'none');assert.equal(e.node('#sceneTooltip').removed,true);assert.equal(e.ctx.document.body.style.cursor,'');assert.equal(e.trips[0].options.onReady,undefined);late();assert.deepEqual(e.sceneLoads,['1']);e.ctx.BoxTravel.cancel();
});
test('real route 4 completes fixed motion at any avatar position without automatic walking, hiding or boarding',async()=>{
  for(const [x,y] of [[512,400],[950,180],[40,510]]){
    const e=setup({scene:'1'}),snapshot=JSON.stringify(e.ctx.BoxGame.profile);e.node('#move').style.left=x+'px';e.node('#move').style.top=y+'px';const original=position(e);e.ctx.BoxNavigation={plan(){throw Error('Travel must not walk to a door');}};
    e.get('Dot5').onclick({stopPropagation(){}});await e.loadAssets();const layer=e.get('travelTransition');assert.equal(e.trips.length,1);assert.equal(e.trips[0].options.origin,'1');assert.equal(layer.dataset.phase,'travel');assert.equal(e.ctx.BoxTravel.profiles['4'].stages,undefined);still(e,original);
    e.tick(motionLength(e)-1);await flush();assert.equal(e.ctx.BoxGame.currentScene,'1');still(e,original);
    e.tick(1);await flush();assert.equal(e.ctx.BoxGame.currentScene,'4');assert.deepEqual(position(e),['512px','400px']);assert.equal(e.get('travelTransition'),null);assert.equal(e.timers.size,0);assert.deepEqual(e.sceneLoads,['1','4']);assert.equal(e.requests.length,0);assert.equal(JSON.stringify(e.ctx.BoxGame.profile),snapshot);
  }
});
test('world map selections outside the central station load immediately without vehicle animation or avatar walking',async()=>{
  for(const [scene,target,dot] of [['coffee2','4','Dot5'],['coffee2','1','Dot1'],['2','4','Dot5'],['2','1','Dot1'],['3','4','Dot5'],['3','1','Dot1'],['4','1','Dot1']]){
    const e=setup({scene}),snapshot=JSON.stringify(e.ctx.BoxGame.profile);e.node('#move').style.left='778px';e.node('#move').style.top='333px';e.ctx.BoxNavigation={plan(){throw Error('Direct map selection must not walk the avatar');}};
    e.get(dot).onclick({stopPropagation(){}});
    assert.equal(e.ctx.BoxGame.currentScene,target);assert.deepEqual(e.sceneLoads,[scene,target]);assert.equal(e.trips.length,0);assert.equal(e.ctx.BoxTravel.active,false);assert.equal(e.get('travelTransition'),null);assert.equal(e.images.length,0);assert.equal(e.timers.size,0);assert.equal(e.dialogs.length,0);still(e,['512px','400px']);assert.equal(JSON.stringify(e.ctx.BoxGame.profile),snapshot);
    e.tick(20000);await flush();assert.deepEqual(e.sceneLoads,[scene,target]);assert.equal(e.timers.size,0);still(e,['512px','400px']);
  }
});
test('selecting the current world map scene shows a modal without reloading, starting travel or moving the avatar',()=>{
  for(const [scene,dot] of [['1','Dot1'],['4','Dot5']]){
    const e=setup({scene}),original=position(e);e.get(dot).onclick({stopPropagation(){}});
    assert.equal(e.ctx.BoxGame.currentScene,scene);assert.deepEqual(e.sceneLoads,[scene]);assert.equal(e.trips.length,0);assert.equal(e.ctx.BoxTravel.active,false);assert.equal(e.get('travelTransition'),null);assert.equal(e.images.length,0);assert.equal(e.timers.size,0);assert.equal(e.dialogs.length,1);assert.ok(e.dialogs[0].text);still(e,original);
  }
});
test('resource decode delays the animation without starting an avatar move when ready',async()=>{
  const e=setup({scene:'1'}),original=position(e);e.startJourney();let release;e.images.at(-1).decode=()=>new Promise(resolve=>release=resolve);e.images.forEach(image=>image.load());await flush();e.tick(5000);assert.equal(e.get('travelTransition').dataset.phase,'loading');still(e,original);release();await flush();
  assert.equal(e.get('travelTransition').dataset.phase,'travel');still(e,original);e.tick(motionLength(e)-1);await flush();assert.deepEqual(e.sceneLoads,['1']);still(e,original);e.tick(1);await flush();assert.deepEqual(e.sceneLoads,['1','4']);assert.equal(e.timers.size,0);
});
test('cancel preserves the current actor position and old stage callbacks cannot affect a replacement trip',async()=>{
  const e=setup({scene:'1'});e.startJourney();await e.loadAssets();e.tick(1400);const late=[...e.timers.values()].map(t=>t.fn);e.node('#move').style.left='777px';e.node('#move').style.top='333px';e.ctx.BoxTravel.cancel();still(e,['777px','333px']);assert.equal(e.timers.size,0);
  e.startJourney();await e.loadAssets();const layer=e.get('travelTransition'),count=e.timers.size;late.forEach(fn=>fn());assert.equal(e.get('travelTransition'),layer);assert.equal(e.timers.size,count);still(e,['777px','333px']);e.tick(motionLength(e));await flush();assert.deepEqual(e.sceneLoads,['1','4']);assert.deepEqual(position(e),['512px','400px']);assert.equal(e.timers.size,0);
});
test('preload failure reports the error without moving, hiding or restoring actor coordinates',async()=>{
  const e=setup({scene:'1'});e.startJourney();e.node('#move').style.left='888px';e.node('#move').style.top='444px';e.images[0].fail();await flush();assert.equal(e.ctx.BoxTravel.active,false);still(e,['888px','444px']);assert.deepEqual(e.sceneLoads,['1']);assert.ok(e.dialogs.at(-1).text);assert.equal(e.requests.length,0);assert.equal(e.timers.size,0);e.tick(20000);still(e,['888px','444px']);
});
test('external scenechange invalidates the old motion without overwriting normal scene arrival',async()=>{
  const e=setup({scene:'1'});e.startJourney();await e.loadAssets();e.tick(1000);const late=[...e.timers.values()].map(t=>t.fn);e.ctx.BoxScenes.load('2');assert.equal(e.ctx.BoxTravel.active,false);assert.deepEqual(position(e),['512px','400px']);late.forEach(fn=>fn());e.tick(20000);await flush();assert.equal(e.ctx.BoxGame.currentScene,'2');still(e,['512px','400px']);assert.deepEqual(e.sceneLoads,['1','2']);assert.equal(e.timers.size,0);
});
test('pagehide clears travel without moving the actor or refocusing the map',async()=>{
  const e=setup({scene:'1'});e.startJourney();await e.loadAssets();e.tick(1200);e.node('#move').style.left='222px';e.node('#move').style.top='444px';e.ctx.dispatchEvent(new e.ctx.CustomEvent('pagehide'));assert.equal(e.ctx.BoxTravel.active,false);still(e,['222px','444px']);assert.notEqual(e.ctx.document.activeElement,e.node('#openMap'));assert.equal(e.timers.size,0);assert.deepEqual(e.sceneLoads,['1']);
});

test('the red bag opens authenticated inventory directly, with no extra confirmation or duplicated close control',async()=>{
 const e=setup(),scope=yinweiScene(e,{ready:true});
 const opened=e.node('#disabledItem').onclick();assert.equal(scope.frame(),null);
 assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
 e.requests[0].resolve({profile:scope.saved()});assert.equal(await opened,true);
 assert.equal(scope.frame().src,'canvas/yinwei/kunta.html?view=bag');assert.equal(scope.frame().title,'隐卫背包');
 assert.equal(e.node('#game2 .close').style.display,'none');
 const html=fs.readFileSync(new URL('../public/legacy/game.html',import.meta.url),'utf8');
 assert.match(html,/aria-label="隐卫背包" id="disabledItem"/);assert.match(html,/aria-label="堂花名册" id="tangBtn"/);
});

test('E1 55:15 只在本人佩戴后显示称号，完整档案删除结义立即清空',()=>{
  const e=setup(),name=e.node('#move .name'),p=e.ctx.BoxGame.profile;
  const saved={...p,oath:{title:'结义-闪亮',equipped:false}};
  e.adopt(saved);assert.equal(name.dataset.displayTitle,undefined);
  e.adopt({...saved,oath:{...saved.oath,equipped:true}});
  assert.equal(name.dataset.displayTitle,'结义-闪亮');
  assert.equal(name.textContent,'Server Name');assert.equal(e.node('#bpInfo .iTitle').textContent,'结义-闪亮');
  const {oath,...solo}=saved;e.adopt(solo);
  assert.equal(name.dataset.displayTitle,undefined);
  assert.equal(e.node('#bpInfo .iTitle').textContent,'无');
});

test('树屋水晶球等房间确认后打开；个性精灵使用原月份图，切回普通和收回立即换图',async()=>{
  const e=setup(),scope=yinweiScene(e),{ctx}=e;
  ctx.BoxScenes.load('treeHouse');ctx.BoxOnline.room.scene='treeHouse';
  const opening=ctx.onSceneHotspot('summonSprit');
  assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
  ctx.BoxOnline.ready=true;scope.signal();
  const p={...scope.saved(),scene:'treeHouse',personalSpirit:'pkx',spirit:'pkx'};
  ctx.BoxCompanions={onProfile(){},close(){},isPersonalSpirit:id=>id==='pkx'};
  e.requests[0].resolve({profile:p});assert.equal(await opening,true);
  assert.equal(scope.frame().src,'canvas/crystal/index.html');
  const pet=e.node('#mySpirit');assert.equal(pet.hidden,false);
  assert.match(pet.style.backgroundImage,/pkx\.png/);
  e.adopt({...p,revision:3,spirit:'dropBaby',inventory:{...p.inventory,spirits:[{id:'dropBaby'}]}});
  assert.match(pet.style.backgroundImage,/dropBaby\.png/);
  e.adopt({...p,revision:4,spirit:null});assert.equal(pet.hidden,true);
});

test('Hi 快捷聊天 · 原八类与 34 句，选句走同一聊天连接，不覆盖草稿或伪造回显',()=>{
  const e=setup(),shortcut=e.node('#shortcut'),draft=e.node('#saySomething'),sent=[];
  const profile=e.ctx.BoxGame.profile,online=e.ctx.BoxOnline;
  Object.assign(online,{ready:true,room:{server:profile.server,scene:'coffee2'},sceneEpoch:'1:2',
    sendChat:text=>{sent.push(text);return true;}});
  draft.value='我写了一半';
  const types=['三国','打招呼','我回答','太棒了','说再见','找朋友','玩游戏','BOX语'];
  for(const [index,type] of types.entries()){
    const size=[3,6,6,4,4,4,4,3][index];
    for(let i=0;i<size;i++){
      shortcut.onclick();
      const panel=e.get('quickChat');assert.ok(panel);
      assert.equal(shortcut.getAttribute('aria-expanded'),'true');
      const [tabs,items]=panel.children;
      assert.deepEqual(tabs.children.map(b=>b.textContent).reverse(),types);
      tabs.children.find(b=>b.textContent===type).onclick();
      assert.equal(items.children.length,size);
      const selected=items.children[i];selected.onclick();selected.onclick();
      assert.equal(sent.at(-1),selected.textContent);
      assert.equal(shortcut.getAttribute('aria-expanded'),'false');
      assert.equal(e.get('quickChat'),null);
      assert.equal(draft.value,'我写了一半');
    }
  }
  assert.equal(sent.length,34);assert.equal(new Set(sent).size,34);
  assert.ok(sent.includes('不求同年同月同时注册，但求同年同月同时登陆！'));
  assert.ok(sent.includes('来我家做客吧！'));assert.ok(sent.includes('886！'));
  assert.deepEqual(Array.from(e.ctx.BoxGame.transcript),[]);
});
test('Hi 快捷聊天 · 切场、断线重连和按 Esc 都不误发，中文输入法确认不发送',()=>{
  const e=setup(),shortcut=e.node('#shortcut'),sent=[],draft=e.node('#saySomething');
  const online=e.ctx.BoxOnline;
  Object.assign(online,{ready:true,room:{server:e.ctx.BoxGame.profile.server,scene:'coffee2'},
    sceneEpoch:'1:2',sendChat:text=>{sent.push(text);return true;}});
  draft.value='打字中';
  for(const flags of [{isComposing:true},{keyCode:229},{repeat:true}])
    draft.onkeydown({key:'Enter',target:draft,preventDefault(){},...flags});
  assert.equal(sent.length,0);assert.equal(draft.value,'打字中');
  shortcut.onclick();const panel=e.get('quickChat');
  let stopped=false;const key=key=>({key,preventDefault(){},stopPropagation(){stopped=true;}});
  panel.onkeydown(key('ArrowRight'));assert.ok(stopped);assert.equal(e.ctx.document.activeElement.textContent,'大家好！');
  panel.onkeydown(key('Escape'));assert.equal(e.ctx.document.activeElement,shortcut);
  online.ready=false;shortcut.onclick();
  const menu=e.get('quickChat'),next=menu.children[1].children[0];next.onclick();
  assert.match(menu.children[2].textContent,/未发送/);
  online.ready=true;
  online.sceneEpoch='2:3';next.onclick();assert.equal(e.get('quickChat'),null);
  shortcut.onclick();const last=e.get('quickChat').children[1].children[0];
  e.ctx.BoxScenes.load('2');last.onclick();assert.equal(e.get('quickChat'),null);
  assert.equal(sent.length,0);assert.equal(draft.value,'打字中');
});

test('只有当前账号打开的我的面包机可以主动复制聊天草稿，不消费也不自动发送',()=>{
  const e=setup(),game=e.ctx.BoxGame,input=e.node('#saySomething');
  const layer=e.node('#game2'),query=e.ctx.document.querySelector;
  e.ctx.document.querySelector=s=>s==='#game2 iframe'?layer.children.find(c=>typeof c.src==='string')||null:query(s);
  e.ctx.BoxAudio.enterGame=()=>{};e.ctx.BoxAudio.leaveGame=()=>{};
  input.value='  只带入草稿  ';e.node('#myBread').onclick();
  const child=layer.children[0],other={};
  assert.match(child.src,/^canvas\/moodnote\/index\.html(?:\?v=[\w-]+)?#mine$/);
  child.setAttribute('src',child.src);child.contentWindow={};
  const get=(who='1001',frame=child.contentWindow)=>game.breadDraft(frame,who);
  assert.equal(get(),'只带入草稿');assert.equal(get('1002'),'');assert.equal(get('1001',other),'');
  child.setAttribute('src',child.src.split('#')[0]);assert.equal(get(),'');
  child.setAttribute('src',child.src);e.ctx.BoxAPI.getProfile=()=>({account:'1002'});assert.equal(get(),'');
  assert.equal(input.value,'  只带入草稿  ');assert.equal(game.transcript.length,0);assert.equal(e.requests.length,0);
});

test('取票机打开新手手册，单程取票只出发一次，不自动开观光条',async()=>{
 const e=stationGuide();
 e.btn('新手指南').onclick();assert.deepEqual(e.book,['newcomer']);assert.equal(e.get('stationGuidePanel'),null);
 e.open();e.btn('巴拉布城西').onclick();assert.equal(e.trips.length,0);
 const ticket=e.btn('取票去巴拉布城西');ticket.onclick();ticket.onclick();
 assert.equal(e.trips.length,1);assert.equal(e.trips[0].target,'3');
 await e.finish();assert.equal(e.ctx.BoxGame.scene,'3');assert.equal(e.get('stationGuidePanel'),null);
 assert.equal(e.requests.length,0);assert.equal(e.ctx.BoxGame.profile.coins,120);
 e.open();assert.equal(e.get('stationGuidePanel'),null);
});

function stationGuide(){
 const e=setup({scene:'1'}),{ctx}=e;
 const book=[];
 ctx.BoxHandbook={close(){},open:id=>book.push(id)};
 const rooms=JSON.parse(fs.readFileSync(new URL('../public/legacy/scene-data.json',import.meta.url),'utf8'));
 for(const room of rooms)ctx.BoxScenes.scenes[room.id]=room;
 const walk=n=>[n,...n.children.flatMap(walk)];
 const btn=label=>{
   const hit=walk(e.get('stationGuidePanel')).filter(n=>n.textContent===label);
   assert.equal(hit.length,1,label);return hit[0];
 };
 function open(){ctx.onSceneHotspot('stationGuide');}
 open();assert.ok(e.get('stationGuidePanel'));
 return {...e,book,btn,open,async finish(){await e.loadAssets();e.tick(5000);await flush();}};
}

test('车站向导 · 小灰猪的信从本人的当前车站打开，关闭后的按钮失效',async()=>{
 const e=stationGuide(),scope=yinweiScene(e,{ready:true});
 e.ctx.BoxScenes.load('1');e.ctx.BoxOnline.room.scene='1';e.open();
 const open=e.btn('小灰猪的信');open.onclick();
 assert.equal(e.requests[0].path,'/api/session');
 e.requests[0].resolve({profile:{...scope.saved(),scene:'1'}});await flush();
 assert.equal(e.get('stationGuidePanel'),null);
 assert.equal(scope.frame()?.src,'canvas/wish-box/index.html?v=video-795');
 const before=scope.frame();open.onclick();assert.equal(scope.frame(),before);
});

test('观光车逐站停靠、真实换图，票价不写余额，末站可以回车站',async()=>{
 const e=stationGuide();
 e.btn('乘观光车').onclick();
 const ids=['2','3','4','5','6','7','9'];
 for(const [i,id] of ids.entries()){
   assert.equal(e.trips.at(-1).target,id);
   assert.equal(e.get('stationGuidePanel'),null);
   await e.finish();assert.equal(e.ctx.BoxGame.scene,id);
   assert.equal(e.get('stationGuidePanel').dataset.stop,id);
   e.tick(60000);assert.equal(e.trips.length,i+1,'不读秒强制离场');
   e.btn(i===ids.length-1?'返回车站':'下一站').onclick();
 }
 assert.deepEqual(e.sceneLoads,['1',...ids,'1']);assert.equal(e.get('stationGuidePanel'),null);
 assert.equal(e.requests.length,0);
});

test('观光车可随时下车，切服、换图、取消或资源失败都不能续用旧车票',async()=>{
 for(const kind of ['下车','换图','切服','注销','关闭页面','加载失败','中途换号','取消']){
  const e=stationGuide(),{ctx}=e;const old=e.btn('乘观光车');
  old.onclick();
  if(kind==='加载失败')e.images[0].fail();
  if(kind==='中途换号')e.adopt({...e.serverProfile,account:'another'});
  if(kind==='取消')ctx.BoxTravel.cancel();
  await e.finish();
  if(kind==='加载失败'||kind==='中途换号'||kind==='取消'){
   assert.equal(ctx.BoxGame.scene,'1',kind);assert.equal(e.get('stationGuidePanel'),null);continue;
  }
  const next=e.btn('下一站');
  if(kind==='下车')e.btn('下车').onclick();
  if(kind==='换图')ctx.BoxScenes.load('coffee2');
  if(kind==='切服')e.adopt({...e.serverProfile,server:2});
  if(kind==='注销'||kind==='关闭页面')ctx.dispatchEvent(new ctx.CustomEvent(kind==='注销'?'box:logout':'pagehide'));
  assert.equal(e.get('stationGuidePanel'),null,kind);
  next.onclick();old.onclick();assert.equal(e.trips.length,1,kind);assert.equal(e.requests.length,0);
 }
});

test('寻找侏罗纪 · 到场载入发现点，只有当前面板可指路，回营长需同步车站',async()=>{
 const e=setup({scene:'2'}),scope=yinweiScene(e,{ready:true}),w=e.ctx;
 const signal=()=>w.dispatchEvent(new w.CustomEvent('box:room-ready'));
 w.AbortController=AbortController;w.document.head=w.document.createElement('head');
 let loads=0;
 w.BoxSceneLoading={prepareJurassic:async()=>{
  loads++;
  vm.runInNewContext(fs.readFileSync(new URL('../public/legacy/local-jurassic-places.js',import.meta.url),'utf8'),w);
 }};
 signal();assert.equal(loads,0);
 w.BoxScenes.load('2');w.BoxOnline.room.scene='2';signal();await flush();
 assert.equal(loads,1);assert.equal(e.requests[0].path,'/api/jurassic?map=1');
 const map=w.BoxJurassicPlaces,src=map.page('2');
 w.BoxGame.openFrame(src,'寻找侏罗纪');const frame=scope.frame();frame.setAttribute('src',src);
 let closed=0;frame.contentWindow={BoxJurassic:{close:()=>closed++}};
 const send=(destination,patch={},source=frame.contentWindow)=>w.dispatchEvent(new w.CustomEvent('message',{
  origin:w.location.origin,source,data:{type:'box-world:journey-go',rule:'jurassic',destination,
   target:{account:'1001',server:3,scene:'2',...patch}}}));
 send('1',{},{});send('1',{server:5});send('1',{account:'other'});send('1',{scene:'4'});send('dada');
 frame.setAttribute('src',map.page('1'));send('1');frame.setAttribute('src',src);
 assert.equal(closed,0);assert.equal(scope.frame(),frame);
 send('1');assert.equal(closed,1);assert.equal(w.BoxScenes.current,'1');assert.equal(scope.frame(),null);
 assert.ok(e.requests[0].options.signal.aborted);assert.equal(e.requests.length,1);
 w.BoxOnline.room.scene='1';scope.signal();assert.equal(e.requests.length,2);
 assert.equal(e.requests[1].path,'/api/session');e.requests[1].resolve({profile:{...scope.saved(),scene:'1'}});
 await flush();assert.equal(scope.frame()?.src,map.page('1'));
 send('1');assert.equal(e.requests.length,2);
 const camp=scope.frame();camp.setAttribute('src',map.page('1'));camp.contentWindow={};
 send('2',{scene:'1'},camp.contentWindow);
 assert.equal(scope.frame(),null);assert.equal(e.trips.at(-1).target,'2');
 await e.loadAssets();e.tick(5000);await flush();
 assert.equal(w.BoxScenes.current,'2');assert.equal(scope.frame(),null);assert.equal(e.requests.length,2);
 w.BoxOnline.room.scene='2';w.BoxOnline.sceneEpoch='0:3';
 e.adopt({...scope.saved(),scene:'2',revision:3});signal();await flush();
 assert.equal(e.requests.length,3);assert.equal(e.requests[2].path,'/api/jurassic?map=1');
 assert.equal(e.requests[2].options.body,undefined);assert.equal(scope.frame(),null);
});

function lessonRoute(source='canvas/yinwei/index.html?view=lessons'){
 const e=setup({scene:'meditationRoom'}),scope=yinweiScene(e,{ready:true});
 e.ctx.BoxGame.openFrame(source,'昆塔秘籍');
 const frame=scope.frame(),origin=e.ctx.location.origin,actor={account:e.serverProfile.account,server:3,scene:'meditationRoom'};
 frame.setAttribute('src',source);frame.contentWindow={};
 const send=(destination,patch={},overrides={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
  origin,source:frame.contentWindow,data:{type:'box-world:journey-go',rule:'kuntaLessons',destination,target:{...actor,...patch}},...overrides}));
 return {e,scope,frame,send};
}
test('昆塔秘籍 · 六课去向固定，核对落点后才开正式页面，选层不代开战',async()=>{
 for(const [id,to,src] of [
  ['basics','meditationRoom','kunta.html#practice'],['friends','meditationRoom','index.html?view=duels&combatMode=kunta'],
  ['items','meditationRoom','training.html?view=pack'],['combine','meditationRoom','kunta.html?view=bag#forge'],
  ['upgrade','tower1F','trainer.html'],['tower','towerHall',null]]){
  const {e,scope,send}=lessonRoute();
  e.ctx.BoxScenes.scenes[to]={};send(id);assert.equal(scope.frame(),null);
  assert.equal(e.ctx.BoxScenes.current,to);
  if(to!=='meditationRoom'){assert.equal(e.requests.length,0);e.ctx.BoxOnline.room.scene=to;scope.signal();}
  if(src){
   assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
   e.requests[0].resolve({profile:{...scope.saved(),scene:to}});await flush();
   assert.equal(scope.frame()?.src,'canvas/yinwei/'+src);
   if(id==='combine'||id==='items')assert.equal(e.node('#game2 .close').style.display,'none');
  }else assert.equal(e.requests.length,0);
  send(id);assert.equal(e.requests.length,src?1:0);
 }
});
test('昆塔秘籍 · 只接受当前秘籍或手册发出的固定路线，换人、换服、旧消息、非手册来源都不跳转',async()=>{
 const {e,scope,frame,send}=lessonRoute();
 for(const patch of [{account:'0001'},{server:7},{scene:'9'}])send('basics',patch);
 send('book');send('constructor');send('toString');send('basics',{},{origin:'null'});send('tower',{},{source:{}});
 assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
 const rogue=lessonRoute('canvas/yinwei/index.html?view=private');rogue.send('upgrade');
 assert.equal(rogue.scope.frame(),rogue.frame);assert.equal(rogue.e.requests.length,0);
 const b=lessonRoute('canvas/yinwei/index.html?view=lessons#club');b.send('book');
 assert.equal(b.e.requests.length,1);
 b.e.requests[0].resolve({profile:b.scope.saved()});await flush();
 assert.match(b.scope.frame()?.src,/^canvas\/kunta-club\/index\.html/);
});

function sagaRoute(source='canvas/yinwei/saga.html?v=video-233',room='ranch',rule='saga'){
 const e=setup({scene:room}),scope=yinweiScene(e,{ready:true});
 vm.runInNewContext(fs.readFileSync(new URL('../public/legacy/canvas/looking-glass/chapters.js',import.meta.url),'utf8'),e.ctx);
 for(const where of ['midao','ranch','1','6','matou','volcano','oasis','7','forest'])e.ctx.BoxScenes.scenes[where]={};
 e.ctx.BoxScenes.load(room);e.ctx.BoxOnline.room.scene=room;
 e.ctx.BoxGame.openFrame(source,'三国体验任务');
 const frame=scope.frame(),origin=e.ctx.location.origin,actor={account:e.serverProfile.account,server:3,scene:room};
 frame.setAttribute('src',source);frame.contentWindow={};
 const send=(destination,patch={},overrides={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
  origin,source:frame.contentWindow,data:{type:'box-world:journey-go',rule,destination,target:{...actor,...patch}},...overrides}));
 return {e,scope,frame,send};
}
test('盒报 377 热门话题 · 三处可自行接续私稿，离开旧窗、错站与冒名均不跳转',async()=>{
 const game=fs.readFileSync(new URL('../public/legacy/local-game.js',import.meta.url),'utf8');
 const push='canvas/'+game.match(/moodnote:\['心情面包机','([^']+)'/)[1],desk='canvas/topic/index.html';
 for(const [source,room,go,to] of [[push,'7','book','book'],[desk,'book','coffee2','coffee2'],[desk,'coffee2','push','7']]){
  const {e,frame,scope,send}=sagaRoute(source,room,'hotPostcards');
  e.ctx.BoxScenes.scenes[to]={};
  send(go,{scene:'mall'});send(go,{account:'other'});send(go,{server:1});send(go,{},{source:{}});
  send('mall');send(room==='7'?'push':room);
  assert.equal(scope.frame(),frame);assert.equal(e.ctx.BoxScenes.current,room);
  send(go);send(go);await flush();
  assert.equal(e.ctx.BoxScenes.current,to);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
 }
 for(const [source,room] of [[desk,'7'],[push+'x','7'],[desk+'?bad','book'],[push,'dada']]){
  const {e,send,frame,scope}=sagaRoute(source,room,'hotPostcards');
  send('coffee2');await flush();assert.equal(e.ctx.BoxScenes.current,room);assert.equal(scope.frame(),frame);
 }
});
test('乐翻翻 · 小蜜蜂和奖杯两条路都只认本人当前任务窗，不代变身或发家具',async()=>{
 const url='canvas/box-record/index.html?v=video-755';
 const {e,frame,scope,send}=sagaRoute(url,'2','boxRecord'),w=e.ctx,calls=[];
 w.BoxHome={workshopVisit:v=>calls.push(v.itemId),close(){}};
 w.BoxSocial={openFriendsList:()=>calls.push('friends'),close(){}};
 send('flower');send('trophy');send('pollen',{account:'other'});send('pollen',{server:2});
 assert.equal(scope.frame(),frame);assert.deepEqual(calls,[]);
 const p=w.BoxAPI.getProfile();
 p.inventory.furniture=[['local-box-record','吉尼斯纪念奖杯',0,'Infinity']];
 send('trophy');send('trophy');assert.deepEqual(calls,['local-box-record']);assert.equal(scope.frame(),null);
 for(const hat of ['bee','10112']){
  const f=sagaRoute(url,'2','boxRecord'),ctx=f.e.ctx;
  ctx.BoxSocial={openFriendsList:()=>calls.push('friends'),close(){}};
  ctx.BoxAPI.getProfile().outfit={hat};
  f.send('flower');f.send('flower');
  assert.equal(calls.at(-1),'friends');assert.ok(ctx.BoxGame.pollenBoard);
  assert.equal(f.e.requests.length,0);
 }
 const t=sagaRoute(url,'2','boxRecord'),c=t.e.ctx;
 c.BoxScenes.scenes.square={};
 t.send('pollen');await flush();
 assert.equal(c.BoxScenes.current,'square');assert.equal(t.e.requests.length,0);
 assert.equal(c.BoxGame.pollenBoard.server,3);
});

test('盗梦危机 · 海底须持有并戴帽，码头与岛上只指方向，不能越过船程',async()=>{
 const source='canvas/dream-war/index.html?v=video-767';
 for(const [hat,caps] of [['shark',[]],['default',[['10033']]]]){
  const {e,scope,frame,send}=sagaRoute(source,'6','dreamWar'),w=e.ctx,p=w.BoxAPI.getProfile();
  p.outfit=w.BoxGame.profile.outfit={hat};p.inventory.caps=caps;
  for(const choice of ['8','beach','dinosaur','island','walk'])send(choice);
  await flush();assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);assert.equal(w.BoxScenes.current,'6');
 }
 for(const [key,where,dest,id] of [['shark','6','matou','getSharkCap'],['ship','3','matou','getSwimCap'],
    ['walk','dinosaur','dinosaur','dinosaurO'],['walk','tribe','tribe','tribeO'],['walk','forest','forest','forestO']]){
  const {e,scope,send}=sagaRoute(source,where,'dreamWar'),actions=[];
  const spot=e.node('#'+id);spot.focus=()=>actions.push('focus');spot.click=()=>actions.push('click');
  send(key);send(key);await flush();
  assert.equal(scope.frame(),null);assert.equal(e.ctx.BoxScenes.current,dest);
  assert.deepEqual(actions,['focus']);assert.equal(e.requests.length,0);
 }
});

test('盗梦危机 · 只从本人的行动地图进入，战局指路先核对来源、场景和站台',async()=>{
 const war='canvas/dream-war/index.html?v=video-767',map='canvas/whisper/index.html?v=video-765';
 for(const [url,from,dest,to,expected] of [[map,'midao','open','midao',war],[war,'6','map','6',map],
  [war,'midao','6','6',war],[war,'6','midao','midao',war]]){
  const {e,scope,frame,send}=sagaRoute(url,from,'dreamWar'),w=e.ctx;
  let stopped=0;frame.contentWindow.BoxDreamWar={close(){stopped++;}};
  send(dest,{server:1});send(dest,{account:'other'});send(dest,{scene:'3'});
  send(dest,{},{origin:'null'});send(dest,{},{source:{}});
  send('blackHole');send('constructor');
  frame.setAttribute('src',url+'#old');send(dest);frame.setAttribute('src',url);
  assert.equal(scope.frame(),frame);assert.equal(stopped,0);
  send(dest);send(dest);await flush();
  assert.equal(stopped,1);assert.equal(scope.frame(),null);assert.equal(w.BoxScenes.current,to);
  w.BoxOnline.room.scene=to;scope.signal();await flush();
  assert.deepEqual(e.requests.map(q=>q.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:to}});await flush();
  assert.equal(scope.frame()?.src,expected);
 }
});

test('乐翻翻 · 第四关和双人桌双向指路，旧签、错站、错人及非当前窗口不跳转',async()=>{
 const main='canvas/box-record/index.html?v=video-755',duel='canvas/duel-blocks/index.html?v=video-758';
 for(const [url,from,dest,to,expected] of [[main,'2','duel','gamehall',duel],[duel,'gamehall','board','2',main]]){
  const {e,scope,frame,send}=sagaRoute(url,from,'boxRecord'),w=e.ctx;
  w.BoxScenes.scenes[to]={};
  send(dest,{server:2});send(dest,{account:'other'});send(dest,{scene:'1'});
  send(dest,{},{origin:'null'});send(dest,{},{source:{}});
  frame.setAttribute('src',url+'#old');send(dest);frame.setAttribute('src',url);
  assert.equal(scope.frame(),frame);assert.equal(w.BoxScenes.current,from);
  send(dest);send(dest);await flush();
  assert.equal(scope.frame(),null);assert.equal(w.BoxScenes.current,to);
  w.BoxOnline.room.scene=to;scope.signal();await flush();
  assert.deepEqual(e.requests.map(q=>q.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:to}});await flush();
  assert.equal(scope.frame()?.src,expected);
 }
});

test('每日委托 · 任务书与选择页只读位置，三项手记独立核对，旧来源、错角色和错页无效',async()=>{
 const page='canvas/daily/index.html?v=video-693',yard='canvas/yard-errands/index.html?v=video-693#';
 const first=setup({scene:'4'}),ctx=yinweiScene(first,{ready:true});
 first.ctx.BoxScenes.load('4');first.ctx.BoxOnline.room.scene='4';
 first.ctx.BoxGame.openDaily();
 assert.equal(ctx.frame(),null);assert.equal(first.requests.length,1);
 assert.equal(first.requests[0].path,'/api/session');
 first.requests[0].resolve({profile:{...ctx.saved(),scene:'4'}});await flush();
 assert.equal(ctx.frame()?.src,page);
 for(const [to,url] of [['honey','canvas/honey/index.html?v=video-683'],['sweep',yard+'sweep'],['cow',yard+'cow'],['book',null]]){
  const {e,frame,scope,send}=sagaRoute(page,'square','daily');let closed=0,book=0;
  frame.contentWindow.BoxDaily={close:()=>closed++};
  e.ctx.BoxMissions={close(){},open:()=>book++};
  send('constructor');send('agree');send('yard-errands');send('yambean');send(to,{server:4});send(to,{scene:'3'});
  send(to,{account:'other'});send(to,{},{origin:'null'});send(to,{},{source:{}});
  frame.setAttribute('src',page+'#fake');send(to);frame.setAttribute('src',page);
  assert.equal(scope.frame(),frame);assert.equal(closed,0);assert.equal(e.requests.length,0);
  send(to);send(to);assert.equal(closed,1);
  if(!url){assert.equal(book,1);assert.equal(e.requests.length,0);continue;}
  assert.equal(book,0);assert.deepEqual(e.requests.map(x=>x.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:'square'}});await flush();
  assert.equal(scope.frame()?.src,url);assert.equal(e.requests.length,1);
 }
});

test('每日委托 · 只为对应的手记指路，访客可回自家或查好友，途中改站不代点 NPC',async()=>{
 const yard='canvas/yard-errands/index.html?v=video-693#';
 for(const key of ['sweep','cow']){
  const door=key==='sweep'?'yambean':'xiaoniu',room=key==='sweep'?'square':'ranch';
  for(const dest of [door,'daily','friends',...(key==='sweep'?['home']:[])]){
   const {e,scope,frame,send}=sagaRoute(yard+key,dest===door?room:'home','yard-errands'),calls=[];
   let closed=0;frame.contentWindow.BoxYardErrands={close:()=>closed++};
   e.ctx.BoxSocial={close(){},ownerForScene:s=>s==='home'?'4400000':'',findFriends:()=>calls.push('friends'),goHome:o=>calls.push(o.scene)};
   if(dest!==door)e.ctx.BoxOnline.room.owner='4400000';
   e.node('#'+door).click=()=>calls.push(door);
   e.ctx.BoxOnline.ensureSceneProfile=async()=>{};
   send('agree');send('finish');send('sweep');send('weed');send('book');send(key==='sweep'?'xiaoniu':'yambean');
   if(key==='cow')send('home');
   send(dest,{server:2});send(dest,{scene:'3'});send(dest,{account:'other'});
   frame.setAttribute('src',yard+'guest');send(dest);frame.setAttribute('src',yard+key);
   assert.equal(scope.frame(),frame);assert.equal(closed,0);assert.deepEqual(calls,[]);
   send(dest);send(dest);await flush();assert.equal(closed,1);
   if(dest==='daily'){
    assert.deepEqual(calls,[]);assert.deepEqual(e.requests.map(x=>x.path),['/api/session']);
    e.requests[0].resolve({profile:{...scope.saved(),scene:'home',visitOwner:'4400000'}});await flush();
    assert.equal(scope.frame()?.src,'canvas/daily/index.html?v=video-693');
   }else{assert.deepEqual(calls,[dest]);assert.equal(e.requests.length,0);}
  }
  for(const s of ['dada','divingroom']){
   const {scope,frame,send}=sagaRoute(yard+key,s,'yard-errands');
   send(door);send('friends');send('home');assert.equal(scope.frame(),frame);
  }
  const {e,send}=sagaRoute(yard+key,room,'yard-errands');
  let taps=0;e.node('#'+door).click=()=>taps++;e.ctx.BoxOnline.ensureSceneProfile=async()=>{};
  send(door);e.adopt({...e.serverProfile,server:2});await flush();assert.equal(taps,0);
 }
});

test('每日委托 · 从好友院子回访须等广场或牧场同步，等候中重新翻书不抢开对话',async()=>{
 for(const [id,room,door] of [['sweep','square','yambean'],['cow','ranch','xiaoniu']])for(const back of [false,true]){
  const {e,send,scope}=sagaRoute('canvas/yard-errands/index.html?v=video-693#'+id,'home','yard-errands');
  const w=e.ctx,net=w.BoxOnline;let finish,hits=0;
  w.BoxSocial={close(){},ownerForScene:s=>s==='home'?'4400000':''};
  w.BoxScenes.scenes[room]={};net.room.owner='4400000';
  net.ensureSceneProfile=()=>new Promise(resolve=>finish=resolve);
  e.node('#'+door).click=()=>hits++;
  send(door);assert.equal(scope.frame(),null);assert.equal(w.BoxScenes.current,room);
  assert.equal(typeof finish,'function');assert.equal(hits,0);
  if(back)w.dispatchEvent(new w.CustomEvent('pointerdown'));
  net.room={scene:room,server:3,owner:''};finish();await flush();
  assert.equal(hits,back?0:1);assert.equal(e.requests.length,0);
 }
});

test('水獭 · 手记与目录互返，换站、旧页、冒用消息和无关目的地都不能导航',async()=>{
 const url='canvas/otter/index.html?v=video-696';
 const {e,scope,frame,send}=sagaRoute(url,'5','otter'),w=e.ctx;
 let back=0,closed=0;
 frame.contentWindow.BoxOtter={close(){closed++;}};w.BoxMissions={openOtterBook(){back++;},close(){}};
 for(const key of ['__proto__','report','finish','play','123','constructor','trade','hat','home'])send(key);
 send('book',{server:4});send('book',{account:'other'});send('book',{scene:'6'});
 send('book',{},{origin:'null'});send('book',{},{source:{}});
 frame.setAttribute('src',url+'#fake');send('book');frame.setAttribute('src',url);
 assert.equal(scope.frame(),frame);assert.equal(closed,0);assert.equal(w.BoxScenes.current,'5');
 send('missions');send('missions');assert.equal(back,1);assert.equal(closed,1);assert.equal(scope.frame(),null);
 w.BoxGame.openOtter();assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
 e.requests[0].resolve({profile:{...scope.saved(),scene:'5'}});await flush();assert.equal(scope.frame()?.src,url);
 for(const room of ['dada','divingroom']){
  const x=sagaRoute(url,room,'otter');
  for(const key of ['tribe','beach','island','inn','theater','shark'])x.send(key);
  assert.equal(x.scope.frame(),x.frame);assert.equal(x.e.requests.length,0);
 }
});
test('水獭 · 帽子须持有并佩戴，指路到客栈和五个既有玩法均等入场后才点原入口',async()=>{
 const url='canvas/otter/index.html?v=video-696';
 for(const [hat,caps] of [['shark',[]],['default',[['10033']]]]){
  const {e,scope,send}=sagaRoute(url,'square','otter'),p=e.ctx.BoxAPI.getProfile();
  p.outfit=e.ctx.BoxGame.profile.outfit={hat};p.inventory.caps=caps;
  send('inn');await flush();assert.equal(scope.frame(),null);
  assert.equal(e.ctx.BoxScenes.current,'square');assert.match(JSON.stringify(e.dialogs),/鲨鱼帽/);assert.equal(e.requests.length,0);
 }
 for(const owned of [false,true]){
  const {e,scope,send}=sagaRoute(url,'square','otter'),w=e.ctx,actions=[];
  w.BoxAPI.getProfile().inventory.caps=owned?[['10033']]:[];
  e.node('#backpack').click=()=>actions.push('bag');e.node('#getSharkCap').focus=()=>actions.push('stand');
  w.BoxInventory.locateHat=ids=>actions.push(ids.join(','));
  send('shark');await flush();assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
  assert.deepEqual(actions,owned?['bag','shark,10033']:['stand']);
 }
 for(const [room,id] of [['inn','xiaoma'],['coffee2','kitchenPantry'],['nongshe','kitchenCook'],
   ['book','editorBird'],['snowMount','digTreasure'],['5','kela']])for(const changed of [false,true]){
  const {e,scope,send}=sagaRoute(url,'square','otter'),w=e.ctx,p=w.BoxAPI.getProfile();
  p.outfit=w.BoxGame.profile.outfit={hat:'shark'};p.inventory.caps=[['10033']];
  let ready,taps=0;w.BoxScenes.scenes[room]={};w.BoxOnline.ensureSceneProfile=()=>new Promise(r=>ready=r);
  e.node('#'+id).click=()=>taps++;send(room);assert.equal(scope.frame(),null);
  assert.equal(w.BoxScenes.current,room);assert.equal(typeof ready,'function');assert.equal(taps,0);
  w.BoxOnline.room.scene=room;if(changed)w.dispatchEvent(new w.CustomEvent('pointerdown'));ready();await flush();
  assert.equal(taps,changed?0:1);assert.equal(e.requests.length,0);
 }
});
test('水獭 · 走码头和岛上的门，到了码头只定位哒哒号，不代替乘船、交换或收果',async()=>{
 const url='canvas/otter/index.html?v=video-696';
 for(const [room,to,id] of [
  ['4','island','quay'],['matou','beach','dada'],['beach','tribe','dinosaur'],['dinosaur','fruit','tribe'],
  ['tribe','tribe','tribeTrade'],['tribe','fruit','isleFruit'],['tribe','beach','tribeO'],
  ['dinosaur','beach','dinosaurO'],['beach','beach','isleCompass'],['stonehenge','tribe','stonehengeO']
 ]){
  const {e,scope,send}=sagaRoute(url,room,'otter'),calls=[];
  const door=e.node('#'+id);door.click=()=>calls.push('click');door.focus=()=>calls.push('focus');
  e.ctx.BoxOnline.ensureSceneProfile=async()=>{};
  send(to);send(to);await flush();assert.deepEqual(calls,[id==='dada'?'focus':'click'],room+' '+to);
  assert.equal(scope.frame(),null);assert.equal(e.ctx.BoxScenes.current,room);assert.equal(e.requests.length,0);
 }
 for(const id of ['default','10181','10190']){
  const {e,send}=sagaRoute(url,'book','otter'),w=e.ctx,p=w.BoxGame.profile;
  p.outfit={hat:id};p.inventory={...p.inventory,caps:[[id]]};w.BoxScenes.scenes.dinosaur={};
  send('beach');assert.equal(e.requests.length,0);
  if(id==='10181'){
   assert.equal(e.trips.at(-1)?.target,'dinosaur');assert.equal(w.BoxScenes.current,'book');
   p.outfit.hat='default';await e.loadAssets();e.tick(5000);await flush();assert.notEqual(w.BoxScenes.current,'dinosaur');
  }else{assert.equal(w.BoxScenes.current,'4');assert.equal(e.trips.length,0);}
 }
});
test('水獭 · 访客回自己院子再进百盒汇，不在别人家开场，不替玩家选剧或记完成',()=>{
 const url='canvas/otter/index.html?v=video-696';
 for(const [room,own] of [['home',false],['home',true],['homeEarly',true],['beach',false]]){
  const {e,scope,send}=sagaRoute(url,room,'otter'),w=e.ctx,calls=[];
  const owner=room==='beach'?'':own?w.BoxAPI.getProfile().account:'12345001';
  w.BoxOnline.room.owner=owner;w.BoxSocial={close(){},ownerForScene:()=>owner,goHome:o=>calls.push(o.scene)};
  w.BoxTheater={open:()=>calls.push('show'),close(){}};
  send('theater');send('theater');assert.equal(scope.frame(),null);
  assert.deepEqual(calls,[own?'show':'home']);assert.equal(e.requests.length,0);
 }
});

test('梦乡手记 · 同步本人任务后才载入地标，同一步多个事件只载入一次',async()=>{
 const e=setup({scene:'4'}),scope=yinweiScene(e,{ready:true}),w=e.ctx;
 let fetches=0,mounted=0,done;
 const ready=()=>w.dispatchEvent(new w.CustomEvent('box:room-ready'));
 w.BoxScenes.load('4');w.BoxOnline.room.scene='4';
 w.BoxSceneLoading={prepareDream:()=>{fetches++;return new Promise(resolve=>done=resolve);}};
 ready();e.adopt({...scope.saved(),scene:'4',dreamMonster:{step:2,count:0}});ready();assert.equal(fetches,0);
 e.adopt({...scope.saved(),scene:'4',dreamMonster:{step:3,count:0}});ready();ready();assert.equal(fetches,1);
 w.BoxDreamPlaces={mount(){mounted++;}};done();await flush();
 ready();assert.equal(fetches,1);assert.equal(mounted,1);assert.equal(e.requests.length,0);
 w.BoxGame.openDreamMonster();assert.equal(e.requests[0].path,'/api/session');
 e.requests[0].resolve({profile:{...scope.saved(),scene:'4',dreamMonster:{step:3,count:0}}});await flush();
 assert.equal(scope.frame().src,'canvas/dream-monster/index.html?v=video-695');
});
test('梦乡手记 · 仅五地允许拾取页指路，回目录核对本人、站台、房间和当前页',async()=>{
 const page='canvas/dream-monster/index.html?v=video-695';
 for(const [room,suffix,valid] of [['book','',true],['dada','',true],['divingroom','',true],['dada','#pickup',false],['book','#pickup',false],['5','#pick',false],['2','#pickup',true],['7','#pickup',true]]){
  const {e,scope,frame,send}=sagaRoute(page+suffix,room,'dream-monster');
  let close=0,back=0;
  frame.contentWindow.BoxDreamMonster={close:()=>close++};e.ctx.BoxMissions={close(){},openDreamBook(){back++;}};
  send('submit');send('pickup');send('join');send('space');send('3');send('constructor');
  send('missions',{account:'wrong'});send('missions',{scene:'3'});send('missions',{server:4});
  send('missions',{},{origin:'null'});send('missions',{},{source:{}});
  if(room==='dada'||room==='divingroom'){send('book');send('2');send('helmet');}
  assert.equal(scope.frame(),frame);send('missions');send('missions');
  assert.equal(back,Number(valid));assert.equal(close,Number(valid));assert.equal(e.requests.length,0);
 }
});
test('梦乡手记 · 书屋与火焰山等入场，旅途中换站不代点人物。五地只走图',async()=>{
 const page='canvas/dream-monster/index.html?v=video-695';
 for(const [room,id] of [['book','editorBird'],['volcano','qiDada']])for(const change of [false,true]){
  const {e,scope,send}=sagaRoute(page,'square','dream-monster'),w=e.ctx;
  let tap=0,finish;w.BoxScenes.scenes[room]={};
  w.BoxOnline.ensureSceneProfile=()=>new Promise(r=>finish=r);
  e.node('#'+id).click=()=>tap++;send(room);assert.equal(scope.frame(),null);
  assert.equal(w.BoxScenes.current,room);assert.equal(typeof finish,'function');assert.equal(tap,0);
  w.BoxOnline.room.scene=room;
  if(change)e.adopt({...e.serverProfile,server:4});finish();await flush();
  assert.equal(tap,change?0:1);assert.equal(e.requests.length,0);
 }
 for(const room of ['2','4','5','6','7']){
  const {e,scope,send}=sagaRoute(page+'#pickup',room,'dream-monster');send(room);
  assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);assert.equal(e.ctx.BoxScenes.current,room);
 }
});
test('盒帽系列 · 本站公民从荣誉墙去找商城展台或背包，跨站、旧页面和过期目标不能代领或实戴',async()=>{
 const page='canvas/medals/index.html?v=video-800';
 for(const hat of [null,'space','10007',10007]){
  const {e,scope,send}=sagaRoute(page,'volcano','medals'),w=e.ctx,seen=[];
  w.BoxScenes.scenes.mall={};
  w.BoxAPI.getProfile().inventory.caps=hat?[[hat,'太空头盔',0,'Infinity']]:[];
  e.node('#backpack').click=()=>seen.push('bag');
  w.BoxInventory.locateHat=ids=>seen.push(ids.join(','));
  e.node('#getSpaceCap').focus=()=>seen.push('stand');
  const route=hat?'cap-bag':'cap-mall';
  send(route,{server:21});send(route,{scene:'1'});send(route,{account:'6000908'});
  send('cap-other');assert.ok(scope.frame());assert.deepEqual(seen,[]);
  send(route);await flush();assert.equal(scope.frame(),null);
  assert.deepEqual(seen,hat?['bag','space,10007']:['stand']);assert.equal(e.requests.length,0);
  assert.equal(w.BoxScenes.current,hat?'volcano':'mall');
 }
 for(const v of [727,747]){
  const old=sagaRoute('canvas/medals/index.html?v=video-'+v,'volcano','medals');
  old.send('cap-mall');assert.ok(old.scope.frame());assert.equal(old.e.requests.length,0);
 }
 const stale=sagaRoute(page,'volcano','medals');
 stale.send('cap-bag');await flush();assert.equal(stale.e.requests.length,0);
 assert.match(JSON.stringify(stale.e.dialogs),/盒帽栏已变化/);
});
test('梦乡手记 · 沿用商城展台或背包找头盔，戴好再进梦乡，不代领或改变装束',async()=>{
 const page='canvas/dream-monster/index.html?v=video-695';
 const blocked=sagaRoute(page,'volcano','dream-monster');blocked.send('10');await flush();
 assert.equal(blocked.e.ctx.BoxScenes.current,'volcano');assert.match(JSON.stringify(blocked.e.dialogs),/太空头盔/);
 assert.equal(blocked.e.requests.length,0);
 for(const owned of [true,false]){
  const {e,scope,send}=sagaRoute(page,'volcano','dream-monster'),w=e.ctx,actions=[];
  w.BoxScenes.scenes.mall={};
  const p=w.BoxAPI.getProfile();p.inventory.caps=owned?[['space','太空头盔']]:[];
  e.node('#backpack').click=()=>actions.push('bag');w.BoxInventory.locateHat=ids=>actions.push(ids.join(','));
  e.node('#getSpaceCap').focus=()=>actions.push('stand');
  send('helmet');await flush();assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
  assert.deepEqual(actions,owned?['bag','space,10007']:['stand']);assert.equal(w.BoxScenes.current,owned?'volcano':'mall');
 }
 for(const hat of ['space','10007']){
  const {e,scope,send}=sagaRoute(page,'volcano','dream-monster'),w=e.ctx;
  w.BoxScenes.scenes['10']={};w.BoxAPI.getProfile().inventory.caps=[[hat==='space'?'10007':'space','太空头盔']];
  w.BoxGame.profile.outfit=w.BoxAPI.getProfile().outfit={hat};
  send('10');assert.equal(scope.frame(),null);assert.equal(w.BoxScenes.current,'10');assert.equal(e.requests.length,0);
  w.BoxOnline.room.scene='10';scope.signal();assert.equal(e.requests[0].path,'/api/session');
  e.requests[0].resolve({profile:{...scope.saved(),scene:'10',outfit:{hat}}});await flush();
  assert.equal(scope.frame()?.src,page);assert.equal(e.requests.length,1);
 }
});

test('蜂蜜的诱惑 · 只在当前页指向地瓜、聚焦孵化器或打开好友名单，不代领、代访或代授粉',async()=>{
  const url='canvas/honey/index.html?v=video-683';
  for(const [src,to] of [[url,'yambean'],[url+'#yambean','bee'],[url,'friends'],[url+'#yambean','friends']]){
    const {e,scope,frame,send}=sagaRoute(src,'square','honey'),called=[];
    e.ctx.BoxSocial={findFriends:()=>called.push('friends')};
    e.node('#yambean').click=()=>called.push('yambean');
    e.node('#beeIncubator').click=()=>called.push('claimed');
    e.node('#beeIncubator').focus=()=>called.push('bee');
    e.ctx.BoxOnline.ensureSceneProfile=async()=>{};
    for(const wrong of [{account:'other'},{scene:'home'},{server:2}])send(to,wrong);
    send(to,{},{origin:'null'});send(to,{},{source:{}});send('home');send('pollinate');send('constructor');
    assert.equal(scope.frame(),frame);assert.deepEqual(called,[]);
    send(to);send(to);await flush();assert.deepEqual(called,[to]);assert.ok(!scope.frame());
    assert.equal(e.requests.length,0);
  }
  for(const [src,scene] of [[url+'#fake','square'],[url+'#yambean','4'],[url,'dada'],[url,'divingroom'],['canvas/bee-king/index.html','square']]){
    const {frame,scope,send}=sagaRoute(src,scene,'honey');send('friends');assert.equal(scope.frame(),frame);
  }
});

test('封印恶魔蛋 · 手记只引向当前场景的原门，过期、错站或别的页面不能开门',async()=>{
  const url='canvas/demon-seal/index.html?v=video-682';
  for(const [room,id] of [['dinosaur','dinosaurO'],['mouth','dragonMouthO'],['forest','forestO'],
    ['ditch','mosGate'],['volcano','mosLava'],['8','ditch']]){
    const {e,scope,frame,send}=sagaRoute(url,room,'demon-seal');let opened=0;
    if(room==='8')e.adopt({...e.serverProfile,scene:room,outfit:{hat:'10033'},inventory:{caps:[['10033']]}});
    e.node('#'+id).click=()=>opened++;
    e.ctx.BoxOnline.ensureSceneProfile=async()=>{};
    for(const wrong of [{account:'x'},{scene:'home'},{server:20}])send('gate',wrong);
    send('gate',{},{origin:'null'});send('gate',{},{source:{}});send('mos01');send('dinosaur');send('constructor');
    assert.equal(scope.frame(),frame);assert.equal(opened,0);
    send('gate');send('gate');await flush();
    assert.equal(scope.frame(),null);assert.equal(opened,1,room);assert.equal(e.requests.length,0);
  }
  for(const [file,room] of [[url,'1'],['canvas/caterpillar/index.html?v=video-681','ditch'],[url+'#x','volcano']]){
    const {scope,frame,send}=sagaRoute(file,room,'demon-seal');send('gate');assert.equal(scope.frame(),frame);
  }
  const {e,send}=sagaRoute(url,'ditch','demon-seal');let resume,opened=0;
  e.node('#mosGate').click=()=>opened++;
  e.ctx.BoxOnline.ensureSceneProfile=()=>new Promise(done=>{resume=done;});
  send('gate');e.ctx.BoxOnline.sceneEpoch=99;resume();await flush();assert.equal(opened,0);
});

test('三国体验 · 只接受本人当前任务卷发出的导航，不替玩家开战或完成任务',async()=>{
 const {frame,send,e,scope}=sagaRoute();
 for(const wrong of [{server:1},{account:'10002'},{scene:'1'}])send('desert',wrong);
 send('desert',{}, {source:{}});send('desert',{}, {origin:'https://example.com'});
 send('pyramid');send('constructor');
 assert.equal(scope.frame(),frame);assert.equal(e.ctx.BoxScenes.current,'ranch');
 const wrong=sagaRoute('canvas/yinwei/index.html?view=lessons');wrong.send('friends');
 assert.equal(wrong.scope.frame(),wrong.frame);
 let hits=0;e.ctx.BoxSocial={toggle:()=>hits++};
 send('friends');send('friends');assert.equal(hits,1);assert.equal(scope.frame(),null);
 for(const [key,path] of [['sparring','sparring.html'],['duels','index.html?view=duels&combatMode=kunta']]){
  const x=sagaRoute(undefined,'midao');x.send(key);assert.equal(x.scope.frame(),null);
  assert.equal(x.e.ctx.BoxScenes.current,'meditationRoom');assert.equal(x.e.requests.length,0);
  x.e.ctx.BoxOnline.room.scene='meditationRoom';x.scope.signal();
  assert.equal(x.e.requests[0].path,'/api/session');x.e.requests[0].resolve({profile:x.scope.saved()});await flush();
  assert.equal(x.scope.frame().src,'canvas/yinwei/'+path);
 }
 const desert=sagaRoute();desert.send('desert');assert.equal(desert.e.ctx.BoxScenes.current,'6');assert.equal(desert.e.requests.length,0);
});

function shelfControl(e,label){
 const panel=e.get('topShelf');
 assert.ok(panel,'顶栏菜单已打开');
 const results=[...panel.children,...panel.children[0].children].filter(b=>b.getAttribute('aria-label')===label);
 assert.equal(results.length,1,label);return results[0];
}
function toolbarGame(room='coffee2'){
 const e=setup({scene:room}),scope=yinweiScene(e,{ready:true});
 for(const id of ['tbSpring','tbWinter','tbCollege','tbTower','tbMember','tbAdventure','openMall','professionBtn','tangBtn']){
  const node=e.node('#'+id);node.click=()=>node.onclick();
 }
 e.ctx.BoxScenes.load(room);e.ctx.BoxOnline.room.scene=room;
 const click=label=>shelfControl(e,label).onclick();
 const open=id=>e.node('#'+id).click();
 const saga=()=>{open('tbTower');click('大闹三国宝典');};
 const confirm=async(target,path)=>{
  assert.equal(scope.frame(),null);assert.equal(e.ctx.BoxScenes.current,target);
  if(e.ctx.BoxOnline.room.scene!==target){
   assert.equal(e.requests.length,0);e.ctx.BoxOnline.room.scene=target;scope.signal();
  }
  assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:target}});await flush();
  assert.equal(scope.frame()?.src,'canvas/'+path);
 };
 return {e,scope,open,saga,click,confirm};
}

test('顶栏 · 学院、职业、答题和校园复用原入口，切换、键盘关闭和旧按钮失效',async()=>{
 const {e,open,click}=toolbarGame(),hits=[];
 e.ctx.BoxHandbook={open:id=>hits.push(id),close(){}};
 e.ctx.BoxProfessions={open:()=>hits.push('职业'),close(){}};
 e.ctx.BoxKnowledge={open:()=>hits.push('答题'),close(){}};
 e.ctx.BoxTeams={open:()=>hits.push('堂'),close(){}};
 const b=e.node('#tbCollege'),press=key=>({key,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;}});
 for(const id of ['tbCollege','tbTower','tbMember','tbAdventure','openMall']){
  assert.equal(e.node('#'+id).getAttribute('role'),'button');assert.equal(e.node('#'+id).tabIndex,0);
 }
 b.onkeydown({...press('Enter'),repeat:true});b.onkeydown({...press('Enter'),isComposing:true});assert.equal(e.get('topShelf'),null);
 const first=press(' ');b.onkeydown(first);assert.ok(first.stopped&&first.prevented);
 assert.equal(e.ctx.document.activeElement,shelfControl(e,'新蛋上路'));assert.equal(b.getAttribute('aria-expanded'),'true');
 e.get('topShelf').onkeydown(press('ArrowDown'));assert.equal(e.ctx.document.activeElement,shelfControl(e,'盒子职业'));
 const stale=shelfControl(e,'知识大富翁');e.get('topShelf').onkeydown(press('Escape'));stale.onclick();
 assert.equal(e.ctx.document.activeElement,b);assert.equal(b.getAttribute('aria-expanded'),'false');assert.equal(hits.length,0);
 open('tbCollege');click('新蛋上路');open('tbCollege');await click('盒子职业');
 open('tbCollege');click('知识大富翁');open('tbCollege');open('tbTower');click('堂花名册');
 assert.deepEqual(hits,['newcomer','职业','答题','堂']);assert.equal(e.get('topShelf'),null);
 open('tbTower');click('大闹三国宝典');click('返回昆塔');click('使命之塔');
 assert.equal(e.ctx.BoxScenes.current,'towerHall');assert.equal(e.requests.length,0);
 open('tbCollege');click('盒子校园');assert.equal(e.ctx.BoxScenes.current,'boxSchool');
 assert.equal(e.requests.length,0);
});
test('顶栏 · MOOK 确认后前往书屋并等房间就绪，同地直接阅读；取消或切号不得传送',async()=>{
 for(const room of ['book','coffee2']){
  const {e,open,confirm}=toolbarGame(room);
  let calls=0;e.ctx.swal=opts=>{calls++;assert.equal(opts.buttons[1],'去书屋');return Promise.resolve(true);};
  const entering=open('tbMember');await flush();
  assert.equal(calls,room==='book'?0:1);
  await confirm('book','paint/reader.html?v=video-507');await entering;
 }
 const cancel=toolbarGame();await cancel.open('tbMember');assert.equal(cancel.e.ctx.BoxScenes.current,'coffee2');
 for(const change of [
  e=>e.adopt({...e.serverProfile,account:'9876'}),
  e=>e.adopt({...e.serverProfile,server:4}),
  e=>e.ctx.BoxScenes.load('ranch'),
  e=>e.ctx.BoxGame.closePanels(),
  e=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('pagehide'))]){
  const {e,open}=toolbarGame();let resolve;
  e.ctx.swal=()=>new Promise(r=>resolve=r);const pending=open('tbMember');change(e);resolve(true);await pending;
  assert.notEqual(e.ctx.BoxScenes.current,'book');assert.equal(e.requests.length,0);
 }
});
test('顶栏 · 无令牌先去山洞，有令牌原地打开；堂、秘籍与宝典不能代为入会、接任务或战斗',async()=>{
 for(const has of [true,false]){
  const {e,open,click,confirm}=toolbarGame();
  if(has)e.serverProfile.inventory.items.push(['昆塔会令牌','12067','',1]);
  open('tbTower');click('昆塔手册');
  await confirm(has?'coffee2':'9','kunta-club/index.html?v=video-718');
 }
 const k=toolbarGame();k.open('tbTower');k.click('昆塔秘籍');await k.confirm('coffee2','yinwei/index.html?view=lessons');
 for(const [label,to,file] of [
  ['三国体验任务','coffee2','saga.html?v=video-233&guide=1'],
  ['黄巾怪 · 张梁','6','expedition.html?area=2301'],['黄巾怪 · 张角','pyramid','expedition.html?area=2302'],
  ['黄巾怪 · 张宝','termitarium','expedition.html?area=2303'],['大战华雄','9','hunt.html?v=video-202']]){
  const {saga,click,confirm}=toolbarGame();saga();click(label);await confirm(to,'yinwei/'+file);
 }
});
test('顶栏 · 船舱与潜水房不能旅行，换服、离开或改选其他入口后不会补开过期页面',async()=>{
 for(const room of ['dada','divingroom']){
  const {e,open,click}=toolbarGame(room);open('tbTower');assert.equal(e.get('topShelf'),null);
  await open('tbMember');open('tbCollege');click('盒子校园');
  assert.equal(e.dialogs.length,3);assert.equal(e.ctx.BoxScenes.current,room);assert.equal(e.requests.length,0);
 }
 for(const change of [
  e=>e.ctx.BoxScenes.load('ranch'),
  e=>e.adopt({...e.serverProfile,server:2}),
  e=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('box:logout'))]){
  const {e,open}=toolbarGame();open('tbTower');const stale=shelfControl(e,'昆塔手册');
  change(e);assert.equal(e.get('topShelf'),null);stale.onclick();assert.equal(e.requests.length,0);
  assert.notEqual(e.ctx.BoxScenes.current,'9');
 }
 const {e,scope,saga,click,open}=toolbarGame();saga();click('三国体验任务');
 open('tbCollege');e.requests[0].resolve({profile:e.serverProfile});await flush();
 assert.equal(scope.frame(),null);assert.ok(e.get('topShelf'));
});
test('顶栏 · 只有宝典专用的任务卷可跨图指路，普通卷仍限定任务场景，且不能从船上下船',()=>{
 for(const [source,room,allowed] of [
  ['canvas/yinwei/saga.html?v=video-233','coffee2',false],
  ['canvas/yinwei/saga.html?v=video-233&guide=1','coffee2',true],
  ['canvas/yinwei/saga.html?v=video-233&guide=1','dada',false],
  ['canvas/yinwei/saga.html?v=video-233&guide=1','divingroom',false],
  ['canvas/yinwei/saga.html?v=video-233&guide=0','coffee2',false]]){
  const {e,send,scope,frame}=sagaRoute(source,room);
  send('ranch',{server:1});send('ranch',{scene:'1'});send('ranch',{account:'30022'});send('constructor');
  assert.equal(scope.frame(),frame);assert.equal(e.ctx.BoxScenes.current,room);
  send('ranch');assert.equal(e.ctx.BoxScenes.current,allowed?'ranch':room);assert.equal(scope.frame(),allowed?null:frame);
  assert.equal(e.requests.length,0);
 }
});

test('顶栏 · 中央车站搭车到沙漠，预载时留在原场景，到站后再核实在线房间',async()=>{
 const {e,saga,click,confirm}=toolbarGame('1');e.ctx.BoxScenes.scenes['6']={name:'吐哈拉沙漠'};
 saga();click('黄巾怪 · 张梁');
 assert.equal(e.trips.length,1);assert.equal(e.trips[0].target,'6');
 assert.equal(e.requests.length,0);assert.equal(e.ctx.BoxScenes.current,'1');
 await e.loadAssets();e.tick(e.ctx.BoxTravel.profiles['6'].duration+50);await flush();
 await confirm('6','yinwei/expedition.html?area=2301');
});

test('端午比拼 · 只接受当前推推页面发起的六个游戏，入场同步后才能玩',async()=>{
 const page=source.match(/const push=file==='([^']+)'/)[1];
 for(const [id,room,path] of [
  ['catchbaozi','baozipu','catchbaozi/index.html'],['digTreasure','snowMount','digTreasure/index.html'],
  ['mailhelper','mail','swf/index.html?game=mailhelper'],['zuma','pyramid','zuma/index.html'],
  ['antguard','termitarium','antguard/index.html'],['supperzzle','coffee2','supperzzle/index.html']
 ]){
  const {e,send,scope,frame}=sagaRoute(page,'7','dragonTopic');
  assert.equal(e.ctx.BoxGame.dragonTopic,true);
  for(const key of ['constructor','jiaozi','book','push','10157'])send(key);
  for(const wrong of [{server:1},{account:'10002'},{scene:'1'}])send(id,wrong);
  send(id,{}, {source:{}});send(id,{}, {origin:'https://example.com'});
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  e.ctx.BoxScenes.scenes[room]={};send(id);
  assert.ok(frame.removed);assert.equal(scope.frame(),null);assert.equal(e.ctx.BoxScenes.current,room);
  assert.equal(e.requests.length,0);e.ctx.BoxOnline.room.scene=room;scope.signal();
  assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:room}});await flush();
  assert.equal(scope.frame()?.src,'canvas/'+path);
 }
 for(const url of [page+'-old','canvas/scoreboard/index.html?v=video-712','canvas/paint/story.html?v=video-640']){
  const x=sagaRoute(url,'book','dragonTopic');x.send('catchbaozi');assert.equal(x.scope.frame(),x.frame);
 }
});

test('推推小游戏 · 六项均在场景同步后手动开局，关游戏只回所选榜，勋章和风云榜往返不带成绩',async()=>{
 const league=source.match(/const scoreboardUrl='([^']+)'/)[1],six=league+'#mini';
 const wall=source.match(/const medalsPage='(canvas\/medals\/index\.html\?v=video-\d+)'/)[1]+'#minigame';
 const mood=source.match(/'(canvas\/moodnote\/index\.html\?v=video-\d+)#mine'/)[1];
 for(const [page,rule,destination,result] of [
  [mood+'#mine','mini-rank','league',six],[mood,'mini-rank','league',six],
  [league,'mini-rank','wall',wall],[six+'-digTreasure','mini-rank','wall',wall],
  [wall,'medals','mini',six],[wall,'medals','mini-digTreasure',six+'-digTreasure']
 ]){
   const {e,send,scope,frame}=sagaRoute(page,'coffee2',rule);
   send(destination,{account:'old'});send(destination,{scene:'7'});send(destination,{server:6});
   send(destination,{},{source:{}});send(destination,{},{origin:'null'});send('mini-jiaozi');send('mini-unknown');
   assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
   send(destination);send(destination);assert.equal(scope.frame(),null);
   assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
   e.requests[0].resolve({profile:{...scope.saved(),scene:'coffee2'}});await flush();
   assert.equal(scope.frame()?.src,result);
 }
 for(const [id,room,path] of [
  ['catchbaozi','baozipu','catchbaozi/index.html'],['digTreasure','snowMount','digTreasure/index.html'],
  ['mailhelper','mail','swf/index.html?game=mailhelper'],['zuma','pyramid','zuma/index.html'],
  ['antguard','termitarium','antguard/index.html'],['supperzzle','coffee2','supperzzle/index.html']
 ]){
   const {e,send,scope,frame}=sagaRoute(six,'coffee2','scoreboard');
   e.ctx.BoxScenes.scenes[room]={};send('jiaozi');send('constructor');send(id,{server:2});
   frame.setAttribute('src',six+'-bogus');send(id);assert.equal(scope.frame(),frame);
   frame.setAttribute('src',six);send(id);assert.equal(scope.frame(),null);
   assert.equal(e.ctx.BoxScenes.current,room);
   if(room!=='coffee2'){assert.equal(e.requests.length,0);e.ctx.BoxOnline.room.scene=room;scope.signal();}
   assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
   e.requests[0].resolve({profile:{...scope.saved(),scene:room}});await flush();
   assert.equal(scope.frame()?.src,'canvas/'+path);e.node('#game2 .close').onclick();
   assert.deepEqual(e.requests.map(r=>r.path),['/api/session','/api/session']);
   e.requests[1].resolve({profile:{...scope.saved(),scene:room}});await flush();
   assert.equal(scope.frame()?.src,six+'-'+id);
 }
 const late=sagaRoute(six,'coffee2','scoreboard');late.send('supperzzle');
 late.e.requests[0].resolve({profile:late.scope.saved()});await flush();
 late.e.ctx.BoxOnline.ready=false;late.e.node('#game2 .close').onclick();
 assert.equal(late.e.requests.length,1);assert.equal(late.scope.frame(),null);
});

test('推推小游戏 · 本人须有对应勋章才在头像显示，换装、摘下、未知编号不会残留',()=>{
 const e=setup(),p=e.ctx.BoxGame.profile,name=e.node('#move .name');
 for(const id of ['mini-catchbaozi','mini-digtreasure','mini-mailhelper','mini-zuma','mini-antguard','mini-supperzzle']){
  e.adopt({...p,medal:id,inventory:{...p.inventory,medals:[]}});assert.equal(name.dataset.medal,undefined);
  e.adopt({...p,medal:id,inventory:{...p.inventory,medals:[id]}});assert.equal(name.dataset.medal,id);
 }
 e.adopt({...p,medal:'mini-jiaozi',inventory:{...p.inventory,medals:['mini-jiaozi']}});assert.equal(name.dataset.medal,undefined);
});

test('风云榜 · 学院只读入口，七个目标都在到场且服务端位置确认后启动',async()=>{
 const first=toolbarGame();first.open('tbCollege');first.click('小游戏风云榜');
 await first.confirm('coffee2','scoreboard/index.html?v=video-712');
 const cases=[
  ['catchbaozi','baozipu','catchbaozi/index.html'],['digTreasure','snowMount','digTreasure/index.html'],
  ['mailhelper','mail','swf/index.html?game=mailhelper'],['zuma','pyramid','zuma/index.html'],
  ['antguard','termitarium','antguard/index.html'],['supperzzle','coffee2','supperzzle/index.html'],
  ['jiaozi','nongshe','jiaozi/index.html']
 ];
 for(const [id,room,path] of cases){
  const {e,send,scope,frame}=sagaRoute('canvas/scoreboard/index.html?v=video-712','coffee2','scoreboard');
  e.ctx.BoxScenes.scenes[room]={};send(id);
  assert.ok(frame.removed);assert.equal(scope.frame(),null);
  assert.equal(e.ctx.BoxScenes.current,room);
  if(room!=='coffee2'){
   assert.equal(e.requests.length,0);e.ctx.BoxOnline.room.scene=room;scope.signal();
  }
  assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:room}});await flush();
  assert.equal(scope.frame()?.src,'canvas/'+path);
  send('mailhelper');assert.equal(scope.frame().src,'canvas/'+path);
 }
});

test('龙之盛典 · 两处入口只给当前场景的本人引路去铁甲守卫，绝不代报名',async()=>{
 const page=source.match(/const dragonContestUrl='([^']+)'/)[1];
 for(const room of ['1','4']){
  const {e,scope,frame,send}=sagaRoute(page,room,'dragonContest');
  let clicks=0;e.node('#ironGuard').click=()=>clicks++;
  send('join');send('challenge');send('guard',{account:'10002'});send('guard',{server:1});send('guard',{scene:'7'});
  send('guard',{}, {source:{}});send('guard',{}, {origin:'https://else.invalid'});
  assert.equal(scope.frame(),frame);assert.equal(clicks,0);
  send('guard');assert.equal(scope.frame(),null);
  if(room==='1'){
   assert.equal(e.trips[0].target,'midao');assert.equal(clicks,0);
   await e.loadAssets();e.tick(15000);await flush();
  }
  assert.equal(e.ctx.BoxScenes.current,'midao');
  e.ctx.BoxOnline.room.scene='midao';scope.signal();await flush();
  assert.equal(clicks,1);assert.equal(e.requests.length,0);
 }
 for(const [file,room] of [[page,'7'],[page+'#wrong','4'],['canvas/yinwei/leitai.html','1']]){
  const t=sagaRoute(file,room,'dragonContest');t.send('guard');assert.equal(t.scope.frame(),t.frame);
 }
});

test('龙之召唤 · 三地八个场外目标到场后才开原探险，不代开局或代发券，战报回城东',async()=>{
 const page=source.match(/const dragonContestUrl='([^']+)'/)[1];
 for(const [room,targets] of [['boxSchool',[1072,1073,1512,1513]],['illusionSwamp',[1106,1107]],['gravelDesert',[1176,1177]]]){
  for(const id of targets){
   const target='canvas/yinwei/expedition.html?area='+id;
   for(const back of [false,true]){
    const source=back?target:page+(id%2?'#summon':'');
    const {e,send,scope,frame}=sagaRoute(source,back?room:'4','dragonContest');
    const next=back?'4':room,v=back?'summon':String(id);
    e.ctx.BoxScenes.scenes[next]={};
    for(const wrong of ['start','claim','1','5','2401','1241','1072&depth=1','constructor'])send(wrong);
    send(v,{server:1});send(v,{scene:'7'});send(v,{}, {source:{}});send(v,{}, {origin:'https://else.invalid'});
    assert.equal(scope.frame(),frame);send(v);assert.equal(scope.frame(),null);
    assert.equal(e.ctx.BoxScenes.current,next);
    assert.equal(e.requests.length,0);e.ctx.BoxOnline.room.scene=next;scope.signal();
    assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
    e.requests[0].resolve({profile:{...scope.saved(),scene:next}});await flush();
    assert.equal(scope.frame()?.src,back?page+'#summon':target);
   }
  }
 }
 const a=sagaRoute(page,'1','dragonContest');
 a.e.ctx.BoxScenes.scenes.illusionSwamp={};a.send('1106');
 assert.equal(a.e.trips[0].target,'illusionSwamp');assert.equal(a.e.requests.length,0);
 await a.e.loadAssets();a.e.tick(15000);await flush();
 a.e.ctx.BoxOnline.room.scene='illusionSwamp';a.scope.signal();
 a.e.requests[0].resolve({profile:{...a.scope.saved(),scene:'illusionSwamp'}});await flush();
 assert.equal(a.scope.frame()?.src,'canvas/yinwei/expedition.html?area=1106');
 for(const [file,room] of [['canvas/yinwei/expedition.html?area=1072','gravelDesert'],
  ['canvas/yinwei/expedition.html?area=1072&depth=1','boxSchool'],['canvas/yinwei/expedition.html?area=2401','gravelDesert']]){
  const t=sagaRoute(file,room,'dragonContest');t.send('summon');assert.equal(t.scope.frame(),t.frame);
 }
});

test('风云榜 · 其他页面、换服、离开、船舱与未知玩法都不能发起跳转',()=>{
 const page='canvas/scoreboard/index.html?v=video-712';
 for(const [file,room,id,scopePatch,overrides] of [
  [page,'coffee2','zuma',{account:'7654321'}],[page,'coffee2','zuma',{server:2}],
  [page,'coffee2','zuma',{scene:'mail'}],[page,'coffee2','toString'],[page,'coffee2','dumplings'],
  [page,'coffee2','zuma',{}, {source:{}}],[page,'coffee2','zuma',{}, {origin:'https://elsewhere.invalid'}],
  [page,'dada','zuma'],[page,'divingroom','zuma'],['canvas/moodnote/index.html','coffee2','zuma']
 ]){
  const {e,send,frame,scope}=sagaRoute(file,room,'scoreboard');send(id,scopePatch,overrides);
  assert.equal(scope.frame(),frame);assert.equal(e.ctx.BoxScenes.current,room);assert.equal(e.requests.length,0);
 }
});

const houseUrl='canvas/playhouse/index.html?v=video-208';
const tickets=[
 ['capmatching','4','swf/index.html?game=capmatching'],['point24','coffee','24point/index.html?v=video-166'],
 ['sokoban','gamehall','sokoban/index.html'],['tetris','gamehall','tetris/index.html'],
 ['supperzzle','coffee2','supperzzle/index.html'],['zuma','pyramid','zuma/index.html'],
 ['draw','coffee2','drawAndGuess/index.html?v=video-645'],['gomoku','coffee2','gomoku/index.html'],
 ['puzzle','gamehall','puzzle/index.html?v=video-178'],['soccer','7','soccer/index.html?v=video-208'],
 ['tigerCat','gamehall','tiger-cat/index.html?v=video-191'],['studio','2','dreamFactory/index.html'],
 ['catchbaozi','baozipu','catchbaozi/index.html'],['jiaozi','nongshe','jiaozi/index.html'],
 ['mailhelper','mail','swf/index.html?game=mailhelper'],['claw','gamehall','arcade/index.html?v=video-569'],
 ['pinball','gamehall','pinball/index.html'],['frogjump','7','swf/index.html?game=frogjump'],
 ['digTreasure','snowMount','digTreasure/index.html'],['antguard','termitarium','antguard/index.html'],
 ['rain','7','rainmaking/index.html'],['oasis','oasis','oasis/index.html?v=video-244'],
 ['redRun','newYearPlaza','red-run/index.html?v=video-174'],['parking','raceTrack','park_car/index.html']
];
test('城东 · 点玩乐汇先出现选票而不是直接进连连看，其他地图不能开启',async()=>{
 const h=toolbarGame('4');
 const open=h.e.ctx.onSceneHotspot('eastFun','玩乐汇');
 await h.confirm('4','playhouse/index.html?v=video-208');
 assert.equal(await open,true);
 const other=toolbarGame('coffee2');
 other.e.ctx.onSceneHotspot('eastFun','玩乐汇');
 assert.equal(other.e.requests.length,0);assert.equal(other.scope.frame(),null);assert.equal(other.e.dialogs.length,0);
});

test('玩乐汇 · 24 张票都等本人同服到站，不抢先扣费、结算或开房',async()=>{
 const scenes=JSON.parse(fs.readFileSync('public/legacy/local-scenes.js','utf8').match(/const SCENES = (.*);/)[1]);
 const menu=fs.readFileSync('public/legacy/canvas/playhouse/playhouse.js','utf8');
 const shelves=vm.runInNewContext(menu.match(/const shelves=([\s\S]*?);/)[1]);
 assert.deepEqual(Array.from(shelves).flatMap(([,rows])=>Array.from(rows,([key])=>key)),tickets.map(([key])=>key));
 for(const [key,room,path] of tickets){
  const {e,send,scope,frame}=sagaRoute(houseUrl,'4','playhouse');
  e.ctx.BoxScenes.scenes[room]=scenes[room];
  const destination=e.ctx.BoxGame.playDestination(key);
  assert.equal(destination.id,room,key);assert.equal(destination.name,scenes[room].name);
  send(key);send(key);
  assert.ok(frame.removed,key);assert.equal(scope.frame(),null,key);assert.equal(e.ctx.BoxScenes.current,room,key);
  if(room!=='4'){
   assert.equal(e.requests.length,0,key);e.ctx.BoxOnline.room.scene=room;scope.signal();
  }
  assert.deepEqual(e.requests.map(r=>r.path),['/api/session'],key);
  e.requests[0].resolve({profile:{...scope.saved(),scene:room}});await flush();
  assert.equal(scope.frame()?.src,'canvas/'+path,key);
  assert.ok(fs.existsSync('public/legacy/canvas/'+path.split('?')[0]),path);
 }
});
test('玩乐汇 · 串页、离场、已过期消息及非游戏入口均不会跳转',async()=>{
 for(const [file,room,rule] of [[houseUrl,'4','playhouse'],[houseUrl,'mail','playhouse'],[houseUrl,'4','scoreboard'],
   ['canvas/scoreboard/index.html?v=video-712','4','playhouse'],['canvas/scoreboard/index.html?v=video-712','4','scoreboard']]){
  const {send,e,scope,frame}=sagaRoute(file,room,rule);
  send('pinball',{account:'other'});send('puzzle',{server:1});send('draw',{scene:'coffee2'});
  send('catchbaozi',{}, {source:{}});send('catchbaozi',{}, {origin:'http://example.com'});
  for(const key of ['toString','__proto__','constructor','openATM','baozipu','4','digMine','dada','gamehall','towerHall','canvas/mall/mall.html'])send(key);
  if(file!==houseUrl||room!=='4'||rule!=='playhouse')send('claw');
  if(rule==='playhouse'&&room!=='4')send('catchbaozi');
  assert.equal(scope.frame(),frame);assert.equal(e.ctx.BoxScenes.current,room);assert.equal(e.requests.length,0);
 }
 const {send,e,scope}=sagaRoute(houseUrl,'4','playhouse');
 send('capmatching');e.ctx.BoxScenes.load('1');
 e.requests[0].resolve({profile:{...scope.saved(),scene:'4'}});await flush();
 assert.equal(scope.frame(),null);assert.equal(e.ctx.BoxScenes.current,'1');
});

test('聊天记录的举报跟随实际消息编号，自己发出的、已撤回的或无编号的消息不能触发',()=>{
  const e=setup(),g=e.ctx.BoxGame,seen=[],list=e.node('#chatRecord ul');
  e.ctx.BoxSocial={openChatReport:row=>seen.push(row)};
  const packet={id:'sample-received',account:'1002',name:'小苹果',text:'你好',scene:'coffee2',server:3,owner:''};
  g.receiveChat({...packet,account:'1001',id:'self'});g.receiveChat({...packet,id:null});
  for(const row of list.children)assert.equal(row.children.length,2);
  g.receiveChat(packet);const btn=list.children.at(-1).children.at(-1);
  assert.equal(btn.textContent,'举报');btn.onclick({stopPropagation(){}});
  assert.deepEqual(JSON.parse(JSON.stringify(seen)),[{account:'1002',id:packet.id,name:'小苹果',text:'你好'}]);
  e.ctx.dispatchEvent(new e.ctx.CustomEvent('box:chat-retracted',{detail:packet}));
  btn.onclick({stopPropagation(){}});assert.equal(seen.length,1);
});

test('大闹三国宝典可从书屋及普通场景打开穿越图，只走书架入口',()=>{
 for(const room of ['book','coffee2']){
  const {e,saga,click,scope}=toolbarGame(room);let calls=0;
  e.ctx.BoxLibrary={close(){},openAtlas(){calls++;assert.equal(e.ctx.BoxScenes.current,'book');}};
  saga();click('三国穿越图');
  assert.equal(calls,1);assert.equal(e.requests.length,0);assert.equal(scope.frame(),null);
 }
 const v=toolbarGame('coffee2');v.saga();const old=shelfControl(v.e,'三国穿越图');
 v.e.ctx.BoxScenes.load('ranch');old.onclick();
 assert.equal(v.e.ctx.BoxScenes.current,'ranch');assert.equal(v.e.requests.length,0);
});

test('商城出行只定位指定装备，不接受其他子页、过期角色或正在结算的购买单',async()=>{
  const shop='canvas/mall/mall.html';
  for(const [key,where,spot] of [['space','mall','getSpaceCap'],['shark','matou','getSharkCap']]){
    for(const url of [shop,shop+'#mooncake',shop+'#snailcar']){
      const {scope,e,frame,send}=sagaRoute(url,'3','travel-gear');let count=0;
      e.node('#'+spot).focus=()=>count++;
      send(key);assert.equal(scope.frame(),frame);
      const state={ready:true};frame.contentWindow.BoxMallStore={state};
      send(key,{scene:'5'});send(key,{server:1});send(key,{account:'00001'});
      send(key,{}, {source:{}});send(key,{}, {origin:'https://example.com'});
      for(const other of ['mall','matou','getSpaceCap','toString','constructor','__proto__'])send(other);
      state.pending={};send(key);state.pending=null;state.wallet={pending:true};send(key);
      assert.equal(scope.frame(),frame);assert.equal(e.ctx.BoxScenes.current,'3');assert.equal(count,0);
      state.wallet.pending=false;send(key);send(key);
      assert.equal(scope.frame(),null);assert.equal(e.ctx.BoxScenes.current,where);
      assert.equal(count,1);assert.equal(e.requests.length,0);
    }
    for(const file of [shop+'#invalid','canvas/mall/atm/index.html','canvas/scoreboard/index.html?v=video-712']){
      const {scope,e,frame,send}=sagaRoute(file,'3','travel-gear');
      frame.contentWindow.BoxMallStore={state:{ready:true}};send(key);
      assert.equal(scope.frame(),frame);assert.equal(e.ctx.BoxScenes.current,'3');
    }
    const {scope,e,frame,send}=sagaRoute(shop,'3','travel-gear');
    let found=false;frame.contentWindow.BoxMallStore={state:{ready:true}};
    e.adopt({...e.serverProfile,revision:9,inventory:{...e.serverProfile.inventory,caps:[[key,'旧盒帽']]}});
    e.node('#backpack').click=()=>e.node('#backpack').onclick();
    e.ctx.BoxInventory.locateHat=ids=>found=ids.includes(key);
    send(key);await flush();
    assert.equal(found,true);assert.equal(scope.frame(),null);assert.equal(e.ctx.BoxScenes.current,'3');
    assert.equal(e.requests.length,0);
  }
});

test('书屋报柜仅接受当前报期的专题，切换至已确认的书屋再打开，不能直接投稿',async()=>{
 const file=archiveSrc;
 for(const [issue,topic] of [['45','moon'],['46','dream'],['46','holiday'],['20100901','school']]){
   const {scope,e,frame}=sagaRoute(file,'book');
   const data={type:'box-world:story-prompt',issue,topic,target:{account:e.serverProfile.account,server:3,scene:'book'}};
   const send=(patch={},overrides={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
     origin:e.ctx.location.origin,source:frame.contentWindow,data:{...data,...patch},...overrides}));
   send({topic:'constructor'});send({issue:'47'});send({target:{...data.target,scene:'ranch'}});
   send({target:{...data.target,account:'old'}});send({target:{...data.target,server:2}});
   send({},{source:{}});send({},{origin:'https://example.test'});
   assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
   send();assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
   e.requests[0].resolve({profile:{...scope.saved(),scene:'book'}});await flush();
   assert.equal(scope.frame()?.src,'canvas/paint/story.html?v=video-777#'+topic);
   assert.equal(e.requests.length,1);
 }
});

test('往期盒报只能打开真实刊号的神叨叨剪报，须抵达树屋且核对存档',async()=>{
 const catalog=JSON.parse(fs.readFileSync('public/legacy/news-collection/issues.json','utf8')).issues;
 for(const {issue} of catalog){
   const {scope,e,frame}=sagaRoute(archiveSrc,'book');
   const data={type:'box-world:news-quiz',issue,target:{account:e.serverProfile.account,server:3,scene:'book'}};
   const send=(patch={},overrides={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
     origin:e.ctx.location.origin,source:frame.contentWindow,data:{...data,...patch},...overrides}));
   e.ctx.BoxScenes.scenes.treeHouse={};
   send({issue:'44'});send({issue:46});send({issue:'../../other'});send({topic:'moon'});
   send({target:{...data.target,account:'old'}});send({},{source:{}});send({},{origin:'https://example.test'});
   assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
   send();assert.ok(frame.removed);assert.equal(e.ctx.BoxScenes.current,'treeHouse');assert.equal(e.requests.length,0);
   e.ctx.BoxOnline.room.scene='treeHouse';scope.signal();
   assert.equal(e.requests[0].path,'/api/session');
   e.requests[0].resolve({profile:{...scope.saved(),scene:'treeHouse'}});await flush();
   assert.equal(scope.frame()?.src,'canvas/growth/index.html?v=video-796#paper-'+issue);
 }
});
test('同系药架 · 只从本人树屋找炫彩石和捕捉元素，旧页面不能带路到矿场，遵守头盔限制',async()=>{
 const file='canvas/growth/index.html?v=video-796#affinity';
 for(const [room,source] of [['treeHouse',file.replace('#affinity','#lab')],['7',file],['treeHouse',file.replace('796','787')]]){
  const {scope,frame,send}=sagaRoute(source,room,'growth');
  send('mine');assert.equal(scope.frame(),frame);
 }
 for(const [destination,place] of [['mine','10'],['blackHole','blackHole'],['townHall','townHall']]){
  const {e,scope,frame,send}=sagaRoute(file,'treeHouse','growth');
  e.ctx.BoxScenes.scenes[place]={};
  e.ctx.BoxGame.profile.outfit={hat:'space'};
  for(const patch of [{server:1},{scene:'7'},{account:'else'}])send(destination,patch);
  send(destination,{},{source:{}});send('peanutmine');send('10');
  assert.equal(scope.frame(),frame);assert.equal(e.ctx.BoxScenes.current,'treeHouse');
  send(destination);await flush();
  assert.equal(e.ctx.BoxScenes.current,place);assert.ok(frame.removed);
 }
 for(const destination of ['mine','blackHole']){
  const {e,scope,send}=sagaRoute(file,'treeHouse','growth');
  send(destination);await flush();
  assert.equal(e.ctx.BoxScenes.current,'treeHouse');assert.equal(scope.frame(),null);
 }
});
test('神叨叨只允许树屋内五种受限路线，不自动开球或更换装扮',async()=>{
 const src='canvas/growth/index.html?v=video-796#paper-46';
 for(const [place,room] of [['thanks','paintingRoom'],['pitch','7'],['park','2'],['wetland','7'],['library','book']]){
   const {scope,e,frame,send}=sagaRoute(src,'treeHouse','panda');
   e.ctx.BoxScenes.scenes[room]={};
   send('constructor');send('7');send('mall');send('treeHouse');send('mine');
   assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
   send(place);assert.equal(e.ctx.BoxScenes.current,room);assert.ok(frame.removed);assert.equal(e.requests.length,0);
   e.ctx.BoxOnline.room.scene=room;scope.signal();
   if(place!=='pitch'&&place!=='thanks'){assert.equal(e.requests.length,0);continue;}
   assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
   e.requests[0].resolve({profile:{...scope.saved(),scene:room}});await flush();
   assert.equal(scope.frame()?.src,place==='thanks'?'canvas/gratitude/index.html?v=video-226':'canvas/soccer/index.html?v=video-208');
 }
 for(const [where,path] of [['book',src],['treeHouse','canvas/paint/story.html'],['treeHouse',src.replace('video-796','video-226')],['4','canvas/growth/index.html']]){
   const {scope,frame,send}=sagaRoute(path,where,'panda');send('pitch');assert.equal(scope.frame(),frame);
 }
});

test('给盒报留言独立覆在原刊上，关闭保留报页，不响应旧窗口或未知刊号',()=>{
 const {e,scope,frame}=sagaRoute(archiveSrc,'book');
 const map=e.node('#mapContainer'),game=e.node('#game2');
 const compose=()=>map.children.find(c=>c.title==='盒子信箱');
 const send=(issue='46',source=frame.contentWindow)=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
   origin:e.ctx.location.origin,source,data:{type:'box-world:news-letter',issue,
     target:{account:e.serverProfile.account,server:3,scene:'book'}}}));
 send('47');send(46);send('46',{});assert.ok(!compose());
 send();const form=compose();assert.equal(form.src,'canvas/feedback/index.html?v=video-216#46');
 assert.equal(game.inert,true);form.contentWindow={};
 send('42');assert.equal(compose(),form);assert.equal(e.requests.length,0);
 const close=source=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{origin:e.ctx.location.origin,source,data:{type:'box-world:feedback-close'}}));
 close(frame.contentWindow);assert.equal(compose(),form);close(form.contentWindow);
 assert.ok(!compose());assert.ok(!game.inert);assert.equal(scope.frame(),frame);
 send('42');assert.ok(compose());e.ctx.dispatchEvent(new e.ctx.CustomEvent('box:scenechanged',{}));assert.ok(!compose());
});

test('创意工厂画石头和两期盒报的画纸只在真正到达画室时开启，不能自动交稿',async()=>{
 for(const [from,file,issue,mode] of [
  ['factory','canvas/paint/reader.html?v=video-507#diy','','stone'],
  ['book',archiveSrc,'28','stone'],
  ['book',archiveSrc,'46','color']
 ]){
   const {e,scope,frame}=sagaRoute(file,from,'diy');e.ctx.BoxScenes.scenes.paintingRoom={};
   const target={account:e.serverProfile.account,server:3,scene:from};
   const data=issue?{type:'box-world:news-drawing',issue,target}:{type:'box-world:journey-go',rule:'diy',destination:'stone',target};
   const send=(patch={},other={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{origin:e.ctx.location.origin,source:frame.contentWindow,data:{...data,...patch},...other}));
   send({target:{...target,account:'old'}});send({target:{...target,scene:'1'}});send({},{source:{}});
   send(issue?{issue:'27'}:{destination:'gallery'});send({},{origin:'https://elsewhere.invalid'});
   assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
   send();assert.equal(e.ctx.BoxScenes.current,'paintingRoom');assert.equal(e.requests.length,0);
   e.ctx.BoxOnline.room.scene='paintingRoom';scope.signal();
   assert.equal(e.requests[0].path,'/api/session');
   e.requests[0].resolve({profile:{...scope.saved(),scene:'paintingRoom'}});await flush();
   assert.equal(scope.frame().src,'canvas/paint/index.html?v=video-774#'+mode);assert.equal(e.requests.length,1);
 }
});

test('涂鸦推推 · 只接本人当前画室窗口传来的作品编号，不带笔迹，不代发',()=>{
 const id='8e969ec2-12ed-4466-aaa3-1c52be8b1acc';
 for(const src of ['canvas/paint/index.html?v=video-774#color','canvas/paint/index.html?v=video-774#gallery','canvas/paint/index.html?v=video-774#spring','canvas/paint/story.html']){
  const {e,scope,frame}=sagaRoute(src,'paintingRoom','doodle');
  const data={account:e.serverProfile.account,server:3,type:'box-world:share-drawing',id};
  const send=(patch={},other={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{origin:e.ctx.location.origin,source:frame.contentWindow,data:{...data,...patch},...other}));
  send({account:'old'});send({server:1});send({id:'?text=不可代发'});send({},{source:{}});send({},{origin:'null'});
  assert.equal(scope.frame(),frame);
  send();assert.equal(scope.frame().src,src.includes('/index.')?'canvas/moodnote/index.html?v=video-776#drawing-'+id:src);
  assert.equal(e.requests.length,0);
 }
});

test('轮值板定位只标出同一场景真实路牌，名片来源、错服、错图及跨页消息都不跳转；场景变化收起指针',()=>{
 const file='canvas/duty/index.html?v=video-583';
 for(const [room,destination,post] of [['5','flea',true],['7','soccer',true],['dinosaur','tribe',true],['coffee','g24point'],['5','kela'],['8','inn'],['2','gamehall'],['1','isleMail']]){
   const {send,frame,e,scope}=sagaRoute(file+(post?'#traffic':''),room,room==='1'||post?'traffic':'duty');
   const sign=e.node('#'+destination),container=e.node('#mapContainer');
   container.append(sign);sign.dataset.sceneHotspot='true';
   sign.setAttribute('aria-label','测试路牌');
   Object.assign(sign,{offsetLeft:168,offsetTop:192,offsetHeight:76});
   Object.defineProperty(sign,'offsetWidth',{value:68});
   container.getBoundingClientRect=()=>({x:0,y:0,width:512,height:315});
   sign.getBoundingClientRect=()=>({x:84,y:96,width:34,height:38});
   const pin=()=>container.children.find(n=>n.classList.contains('duty-marker'));
   for(const wrong of [{server:2},{account:'10000'},{scene:room==='1'?'2':'1'}])send(destination,wrong);
   send(destination,{}, {source:{}});send(destination,{}, {origin:'https://example.com'});
   send('constructor');send('tower1F');send('rules');
   assert.equal(scope.frame(),frame);assert.equal(pin(),undefined);
   send(destination);assert.equal(scope.frame(),null);assert.equal(e.ctx.BoxScenes.current,room);
   assert.equal(pin().style.left,'202px');assert.match(pin().textContent,/测试路牌/);
   assert.equal(sign.getAttribute('data-duty-mark'),'');assert.equal(e.requests.length,0);
   e.ctx.dispatchEvent(new e.ctx.CustomEvent('box:scenechanged',{detail:{id:'1'}}));
   assert.equal(pin(),undefined);assert.equal(sign.getAttribute('data-duty-mark'),null);
 }
 const foreign=sagaRoute('canvas/medals/index.html?v=video-800','coffee','duty');
 foreign.send('wall');assert.equal(foreign.scope.frame(),foreign.frame);
});

test('顶栏 · 牛盒榜由学院进入，同服本人操作才启动答题，旧面板和跨服消息不发题',async()=>{
  const t=toolbarGame();t.open('tbCollege');t.click('牛盒榜');
  await t.confirm('coffee2','bulls/index.html?v=video-222');
  for(const file of ['bulls','scoreboard']){
    const {e,send,frame,scope}=sagaRoute('canvas/'+file+'/index.html?v=video-222','coffee','bulls');
    let n=0;e.ctx.BoxKnowledge={open(){n++;},close(){}};
    for(const bad of [{server:1},{scene:'5'},{account:'10000'}])send('knowledge',bad);
    send('knowledge',{},{source:{}});send('knowledge',{},{origin:'https://example.invalid'});
    send('app_205');send('answer');assert.equal(n,0);assert.equal(scope.frame(),frame);
    send('knowledge');send('knowledge');
    assert.equal(n,file==='bulls'?1:0);assert.equal(scope.frame(),file==='bulls'?null:frame);
    assert.equal(e.requests.length,0);
  }
});

test('盒报 · 仅第 45 期能开启万题寻兔，返回牛盒榜、答题、城东或书屋都须验证来源',async()=>{
  const file='canvas/bulls/index.html?v=video-222',trip=file+'#moon';
  const {e,frame,scope}=sagaRoute(archiveSrc,'book');
  const data={type:'box-world:news-moon',issue:'45',target:{account:e.serverProfile.account,server:3,scene:'book'}};
  const open=(patch={},overrides={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
    origin:e.ctx.location.origin,source:frame.contentWindow,data:{...data,...patch},...overrides}));
  open({issue:'46'});open({topic:'moon'});open({target:{...data.target,account:'other'}});open({},{source:{}});
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  open();open();assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
  e.requests[0].resolve({profile:{...scope.saved(),scene:'book'}});await flush();assert.equal(scope.frame().src,trip);
  for(const [src,rule,destination,out] of [[file,'bulls','moon',trip],[trip,'moon','board',file],
    [trip,'moon','story','canvas/paint/story.html?v=video-777#moon']]){
    const x=sagaRoute(src,'book',rule);
    x.send('answer');x.send(destination,{server:2});x.send(destination,{scene:'4'});x.send(destination,{account:'other'});
    assert.equal(x.scope.frame(),x.frame);x.send(destination);assert.equal(x.e.requests.length,1);
    x.e.requests[0].resolve({profile:{...x.scope.saved(),scene:'book'}});await flush();assert.equal(x.scope.frame().src,out);
  }
  for(const [src,rule] of [[file,'moon'],[trip,'bulls'],[file+'#other','moon']]){
    const bad=sagaRoute(src,'4',rule);bad.send('sesame');bad.send('knowledge');assert.equal(bad.scope.frame(),bad.frame);
  }
  const here=sagaRoute(trip,'4','moon');let hits=0;
  here.e.node('#npc-sesame').click=()=>hits++;
  here.send('sesame');here.send('sesame');assert.equal(hits,1);
  const q=sagaRoute(trip,'coffee','moon');q.e.ctx.BoxKnowledge={open(){hits++;},close(){}};
  q.send('knowledge');q.send('knowledge');assert.equal(hits,2);assert.equal(q.scope.frame(),null);
});

test('金字塔 · 第四十五期从书屋读到拍卖须知；只允许同场当前拍卖行转去赛特的魔球',async()=>{
  const {e,frame,scope}=sagaRoute(archiveSrc,'book');
  e.ctx.BoxScenes.scenes.pyramid={};
  const data={type:'box-world:news-auction',issue:'45',target:{account:e.serverProfile.account,server:3,scene:'book'}};
  const open=(patch={},overrides={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
    origin:e.ctx.location.origin,source:frame.contentWindow,data:{...data,...patch},...overrides}));
  open({issue:'46'});open({topic:'moon'});open({target:{...data.target,account:'other'}});open({},{source:{}});
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  open();open();assert.equal(e.ctx.BoxScenes.current,'pyramid');
  e.ctx.BoxOnline.room.scene='pyramid';scope.signal();
  assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:'pyramid'}});await flush();
  const url='canvas/auction/index.html?v=video-700';
  assert.equal(scope.frame().src,url);
  const x=sagaRoute(url,'pyramid','auction');
  x.send('claim');x.send('zuma',{server:5});x.send('zuma',{account:'other'});x.send('zuma',{scene:'6'});
  assert.equal(x.scope.frame(),x.frame);
  x.e.ctx.swal=options=>{assert.match(options.text,/赛特的魔球/);return Promise.resolve(true);};
  x.send('zuma');await flush();
  assert.equal(x.scope.frame()?.src,'canvas/zuma/index.html');
  for(const [file,room] of [[url,'book'],[url+'#a','pyramid'],[archiveSrc,'pyramid']]){
    const bad=sagaRoute(file,room,'auction');bad.send('zuma');await flush();assert.equal(bad.scope.frame(),bad.frame);
  }
});

test('绘本 · 只有第四十六期当前读报窗口能把本人送去不死光年，不替玩家解题',()=>{
  const {e,frame,scope}=sagaRoute(archiveSrc,'book');
  e.ctx.BoxScenes.scenes.lightyear={};
  const data={type:'box-world:news-lightyear',issue:'46',target:{account:e.serverProfile.account,server:3,scene:'book'}};
  const emit=(patch={},overrides={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
    origin:e.ctx.location.origin,source:frame.contentWindow,data:{...data,...patch},...overrides}));
  emit({issue:'45'});emit({topic:'moon'});emit({target:{...data.target,account:'other'}});emit({},{source:{}});
  assert.equal(scope.frame(),frame);
  emit();emit();
  assert.equal(e.ctx.BoxScenes.current,'lightyear');assert.equal(e.requests.length,0);
});

test('感恩大合影只允许 28、29 期当页从书屋转到画室，进入不代替报名',async()=>{
 for(const issue of ['28','29']){
  const {e,frame,scope}=sagaRoute(archiveSrc,'book');
  e.ctx.BoxScenes.scenes.paintingRoom={};
  const data={type:'box-world:news-gratitude',issue,target:{account:e.serverProfile.account,server:3,scene:'book'}};
  const emit=(patch={},overrides={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
   origin:e.ctx.location.origin,source:frame.contentWindow,data:{...data,...patch},...overrides}));
  emit({issue:28});emit({issue:'46'});emit({topic:'moon'});emit({target:{...data.target,server:9}});emit({},{source:{}});
  assert.equal(scope.frame(),frame);emit();emit();
  assert.equal(e.ctx.BoxScenes.current,'paintingRoom');assert.equal(e.requests.length,0);
  e.ctx.BoxOnline.room.scene='paintingRoom';scope.signal();
  assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:'paintingRoom'}});await flush();
  assert.equal(scope.frame()?.src,'canvas/gratitude/index.html?v=video-226');
 }
});

test('银行刮刮机与星门只彼此导航，不能代领、让别人起飞或切换站台',async()=>{
 const gate='canvas/lightyear/index.html?v=video-227#gate',bank='canvas/phantom/index.html?v=video-227';
 for(const [room,from,to,key,next] of [['bank',bank,'lightyear','book',gate],['lightyear',gate,'bank','kiosk',bank]]){
  const {e,scope,frame,send}=sagaRoute(from,room,'phantom');
  e.ctx.BoxScenes.scenes[to]={};
  send('flight');send('redeem');send(key,{account:'other'});send(key,{server:9});send(key,{}, {source:{}});
  assert.equal(scope.frame(),frame);
  send(key);send(key);assert.equal(e.ctx.BoxScenes.current,to);assert.equal(e.requests.length,0);
  e.ctx.BoxOnline.room.scene=to;scope.signal();
  assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:to}});await flush();
  assert.equal(scope.frame()?.src,next);
 }
 const x=sagaRoute(gate.replace('#gate','#letter'),'lightyear','phantom');
 x.send('kiosk');assert.equal(x.scope.frame(),x.frame);
});

test('三国体验 · 借箭卷送到码头，码头游戏只准本人回车站，不能借用宝典跳转',async()=>{
 const start=sagaRoute(undefined,'1'),{e}=start;
 e.node('#strawPier').click=()=>e.ctx.onSceneHotspot('strawPier','草船借箭',{});
 start.send('pier');
 assert.equal(e.trips[0].target,'matou');assert.equal(e.ctx.BoxScenes.current,'1');
 await e.loadAssets();e.tick(8000);await flush();
 assert.equal(start.e.ctx.BoxScenes.current,'matou');
 const path='canvas/yinwei/straw.html?v=video-231';
 assert.equal(e.requests.length,0);e.ctx.BoxOnline.room.scene='matou';start.scope.signal();
 assert.equal(e.requests[0].path,'/api/session');
 e.requests[0].resolve({profile:{...e.serverProfile,scene:'matou',revision:2}});await flush();
 assert.equal(start.scope.frame().src,path);
 const wrong=sagaRoute(path,'1');wrong.send('1');assert.equal(wrong.scope.frame(),wrong.frame);
 const pier=sagaRoute(path,'matou');
 for(const destination of ['friends','pier','desert','ranch'])pier.send(destination);
 pier.send('1',{server:2});assert.equal(pier.scope.frame(),pier.frame);
 pier.send('1');assert.equal(pier.e.ctx.BoxScenes.current,'1');assert.equal(pier.scope.frame(),null);
});

test('三国体验 · 人工降雨要等湿地连接好；丛林捕鸟不直飞，只有已到恐龙丛林的宝典可打开',async()=>{
 const wet=sagaRoute(undefined,'1');wet.send('rain');
 assert.equal(wet.e.trips[0].target,'7');await wet.e.loadAssets();wet.e.tick(8000);await flush();
 assert.equal(wet.e.ctx.BoxScenes.current,'7');assert.equal(wet.scope.frame(),null);
 wet.e.ctx.BoxOnline.room.scene='7';wet.scope.signal();
 assert.equal(wet.e.requests[0].path,'/api/session');wet.e.requests[0].resolve({profile:{...wet.scope.saved(),scene:'7'}});await flush();
 assert.equal(wet.scope.frame().src,'canvas/rainmaking/index.html');
 const source='canvas/yinwei/saga.html?v=video-233&guide=1';
 const wrong=sagaRoute(source,'1');wrong.send('bird');assert.equal(wrong.e.ctx.BoxScenes.current,'1');
 assert.equal(wrong.scope.frame(),wrong.frame);assert.equal(wrong.e.requests.length,0);
 const right=sagaRoute(source,'forest');right.send('bird');
 assert.equal(right.e.requests[0].path,'/api/session');right.e.requests[0].resolve({profile:{...right.scope.saved(),scene:'forest'}});await flush();
 assert.equal(right.scope.frame().src,'canvas/island/index.html#bird');
});

test('市长来信只由盒报目录或荣誉墙进入，切换场景和伪造报期不打开',async()=>{
  for(const news of [true,false]){
    const file=news?archiveSrc:'canvas/medals/index.html?v=video-800';
    const {e,frame,scope,send}=sagaRoute(file,'book','medals');
    if(news){
      const data={type:'box-world:news-flag',target:{account:e.serverProfile.account,server:3,scene:'book'}};
      const emit=(patch={},overrides={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
        origin:e.ctx.location.origin,source:frame.contentWindow,data:{...data,...patch},...overrides}));
      emit({issue:'46'});emit({topic:'holiday'});emit({target:{...data.target,scene:'1'}});
      emit({},{source:{}});emit({},{origin:'https://example.org'});assert.equal(scope.frame(),frame);
      emit();emit();
    }else send('flag');
    assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
    e.requests[0].resolve({profile:{...scope.saved(),scene:'book'}});await flush();
    assert.equal(scope.frame()?.src,'canvas/red-flag/index.html?v=video-238');
  }
});

test('红旗宝典只可前往八个游戏、车站、市长和荣誉墙；到场核对后才打开游戏',async()=>{
  const url='canvas/red-flag/index.html?v=video-238';
  for(const [game,room,path] of [
    ['digTreasure','snowMount','digTreasure/index.html'],['zuma','pyramid','zuma/index.html'],
    ['antguard','termitarium','antguard/index.html'],['tetris','gamehall','tetris/index.html'],
    ['catchbaozi','baozipu','catchbaozi/index.html'],['jiaozi','nongshe','jiaozi/index.html'],
    ['supperzzle','coffee2','supperzzle/index.html'],['mailhelper','mail','swf/index.html?game=mailhelper'],
    ['station','1','red-flag/index.html?v=video-238'],['wall','coffee2','medals/index.html?v=video-800']
  ]){
    const {e,scope,frame,send}=sagaRoute(url,'coffee2','red-flag');
    e.ctx.BoxScenes.scenes[room]={};
    send(game,{server:2});send(game,{scene:'townHall'});send(game,{account:'someone'});
    send('pinball');send('constructor');send('point24');send(game,{}, {source:{}});
    assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
    send(game);assert.equal(e.ctx.BoxScenes.current,room);
    if(room!=='coffee2'){assert.equal(e.requests.length,0);e.ctx.BoxOnline.room.scene=room;scope.signal();}
    assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
    e.requests[0].resolve({profile:{...scope.saved(),scene:room}});await flush();
    assert.equal(scope.frame()?.src,'canvas/'+path);send('station');assert.equal(scope.frame().src,'canvas/'+path);
  }
  const {e,send}=sagaRoute(url,'1','red-flag');
  let talks=0;e.ctx.BoxScenes.scenes.townHall={};
  e.node('#mayor').click=()=>talks++;
  send('mayor');send('mayor');assert.equal(e.trips.length,1);assert.equal(talks,0);
  await e.loadAssets();e.tick(e.ctx.BoxTravel.profiles.default.duration+50);await flush();
  assert.equal(e.ctx.BoxScenes.current,'townHall');assert.equal(talks,1);assert.equal(e.requests.length,0);
  const alt=sagaRoute('canvas/playhouse/index.html?v=video-207','4','red-flag');
  alt.send('station');assert.equal(alt.scope.frame(),alt.frame);
});

test('只从红旗宝典出发的本局退出后回到宝典，重复退出、换场、掉线和普通开局均不复开',async()=>{
  const url='canvas/red-flag/index.html?v=video-238';
  for(const mode of ['button','message','disconnect','scene','replaced','normal']){
    const plain=mode==='normal';
    const {e,scope,send}=sagaRoute(plain?'canvas/scoreboard/index.html?v=video-712':url,'coffee2',plain?'scoreboard':'red-flag');
    send('supperzzle');assert.equal(e.requests[0].path,'/api/session');
    e.requests[0].resolve({profile:{...scope.saved(),scene:'coffee2'}});await flush();
    const game=scope.frame();assert.equal(game.src,'canvas/supperzzle/index.html');game.contentWindow={};
    const close=()=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
      origin:e.ctx.location.origin,source:game.contentWindow,data:{type:'box-world-close-game'}}));
    if(mode==='disconnect')e.ctx.BoxOnline.ready=false;
    if(mode==='scene'){e.ctx.BoxScenes.load('1');e.ctx.BoxScenes.load('coffee2');}
    if(mode==='replaced')e.ctx.BoxGame.openFrame('canvas/medals/index.html?v=video-800','荣誉墙');
    if(mode==='button'||mode==='replaced')e.node('#game2 .close').onclick();
    close();close();
    assert.equal(scope.frame(),null);
    if(['button','message'].includes(mode)){
      assert.deepEqual(e.requests.map(r=>r.path),['/api/session','/api/session']);
      e.requests[1].resolve({profile:{...scope.saved(),scene:'coffee2'}});await flush();
      assert.equal(scope.frame()?.src,url);e.node('#game2 .close').onclick();await flush();
      assert.equal(e.requests.length,2);assert.equal(scope.frame(),null);
    }else assert.equal(e.requests.length,1,mode);
  }
});

test('从小家看市长来信先确认，取消、切换主人或关闭面板均不离开',async()=>{
 for(const action of ['cancel','owner','close','yes']){
  const {e,scope,frame}=sagaRoute(archiveSrc,'home','medals');
  let resolve,owner='123456';
  e.ctx.BoxSocial={close(){},ownerForScene:id=>id==='home'?owner:null};
  e.ctx.swal=options=>{assert.equal(options.buttons[1],'去车站');return new Promise(r=>resolve=r);};
  e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{origin:e.ctx.location.origin,source:frame.contentWindow,
   data:{type:'box-world:news-flag',target:{account:e.serverProfile.account,server:3,scene:'home'}}}));
  assert.equal(e.ctx.BoxScenes.current,'home');
  if(action==='owner')owner='222222';
  if(action==='close')e.ctx.BoxGame.closePanels();
  resolve(action!=='cancel');await flush();
  assert.equal(e.ctx.BoxScenes.current,action==='yes'?'1':'home');
  assert.equal(scope.frame(),null);
  assert.equal(e.requests.length,0);
 }
});

test('擂台入口等场景、站点和资料一致才开场；密道不能越过入场旗',async()=>{
 const e=setup({scene:'midao'}),scope=yinweiScene(e);
 for(const id of ['midao','leitai'])e.ctx.BoxScenes.scenes[id]={};
 e.ctx.BoxScenes.load('midao');e.ctx.onSceneHotspot('ringHelp');assert.equal(scope.frame(),null);
 e.ctx.BoxScenes.load('leitai');e.ctx.BoxOnline.room.scene='leitai';
 const open=e.ctx.onSceneHotspot('ringBattle');
 assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
 e.ctx.BoxOnline.ready=true;scope.signal();assert.equal(e.requests[0].path,'/api/session');
 e.requests[0].resolve({profile:{...scope.saved(),scene:'leitai'}});
 assert.equal(await open,true);const frame=scope.frame();
 assert.match(frame.src,/^canvas\/yinwei\/leitai\.html\?v=video-\d+#battle$/);
 assert.equal(frame.title,'隐卫擂台赛');
 let closed=0;frame.contentWindow={BoxRing:{close(){closed++;}}};
 e.ctx.BoxGame.openFrame('canvas/echoes/index.html','另一窗口');assert.equal(closed,1);
});

test('擂台战报与荣誉墙只从对应页面互通，其他场景先指路到车站，不直接进入受限房间',async()=>{
 const board='canvas/yinwei/leitai.html?v=video-304#record',wall='canvas/medals/index.html?v=video-800#ring';
 for(const [url,rule,key,result] of [[board,'leitai','wall',wall],[wall,'medals','arena',board]]){
  const {e,scope,frame,send}=sagaRoute(url,'leitai',rule);
  send('other');send(key,{},{source:{}});send(key,{},{origin:'https://example.com'});
  if(rule==='leitai'){send(key,{account:'10002'});send(key,{scene:'1'});send(key,{server:2});}
  e.ctx.BoxOnline.ready=false;send(key);e.ctx.BoxOnline.ready=true;
  assert.equal(e.requests.length,0);assert.equal(scope.frame(),frame);
  send(key);assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:'leitai'}});await flush();
  assert.equal(scope.frame()?.src,result);
 }
 const {e,send}=sagaRoute(wall,'coffee','medals');
 send('arena');assert.equal(e.ctx.BoxScenes.current,'1');assert.equal(e.requests.length,0);
});

test('送福手册 · 同场找人、潜水换区和城东入广场都点现有入口；异服或旧页面不动身',()=>{
 const file='canvas/blessings/index.html?v=video-249#book';
 for(const [room,key,id] of [['4','yambean','square'],['8','mimi','ballRoom'],['colaShip','mimi','colaShipO'],
  ['ballRoom','zuozuo','ballroomO'],['inn','lonelyGhost','innO'],['ditch','zuozuo','zuozuo'],['colaShip','lonelyGhost','lonelyGhost']]){
   const {send,frame,e,scope}=sagaRoute(file,room,'blessings');
   let used=0;e.node('#'+id).click=()=>{used++;};
   send(key,{server:2});send(key,{scene:'1'});send(key,{account:'another'});send('constructor');send(key,{}, {source:{}});
   assert.equal(used,0);assert.equal(scope.frame(),frame);
   send(key);assert.equal(used,1);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
 }
 const old=sagaRoute(file+'old','1','blessings');old.send('yambean');assert.equal(old.scope.frame(),old.frame);
});

test('马里亚纳告急 · 进议事厅不跨门、站长和市长都走原对话、非当前人和旧窗口不能代领',()=>{
  const file='canvas/mariana/index.html?v=video-251#book';
  for(const [room,key,id] of [['4','mayor','townHall'],['1','stationMaster','stationMaster'],['townHall','mayor','mayor']]){
    const {e,send,scope,frame}=sagaRoute(file,room,'mariana');
    let n=0;e.node('#'+id).click=()=>{n++;};e.node('#'+id).hidden=false;
    send(key,{server:2});send(key,{account:'x'});send(key,{}, {origin:'https://example.com'});send('constructor');
    assert.equal(n,0);assert.equal(scope.frame(),frame);send(key);assert.equal(n,1);
    assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
  }
  const a=sagaRoute(file+'no','1','mariana');a.send('mayor');assert.equal(a.scope.frame(),a.frame);
});

test('通讯员 · 抵达走原场景门，未到取景、交稿环节不能借导航打开相机与推推卡',()=>{
  const file='canvas/reporters/index.html?v=video-251#book';
  for(const [room,next,id] of [['4','mayor','townHall'],['7','pandaGod','treeHouse'],['6','qiDada','volcano'],
    ['1','stationMaster','stationMaster'],['5','kela','kela'],['treeHouse','pandaGod','pandaGod']]){
    const {e,send,scope,frame}=sagaRoute(file,room,'reporters');
    let n=0;e.node('#'+id).click=()=>{n++;};e.node('#'+id).hidden=false;
    send(next,{server:2});send(next,{account:'x'});send(next,{}, {origin:'https://example.com'});
    send('camera');send('draft');send('constructor');
    assert.equal(n,0);assert.equal(scope.frame(),frame);send(next);assert.equal(n,1);
    assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
  }
  const fake=sagaRoute(file+'no','1','reporters');fake.send('shop');assert.equal(fake.scope.frame(),fake.frame);
});

test('通讯员 · 先接收新房间位置再走向门，玩家改道、重连或打开别的界面不被带走',async()=>{
  for(const way of ['keep','click','key','repeat','frame','different']){
    const {e,send}=sagaRoute('canvas/reporters/index.html?v=video-251#album','volcano','reporters');
    const net=e.ctx.BoxOnline;let finish,hits=0;
    net.sceneEpoch=71;net.ensureSceneProfile=()=>new Promise(resolve=>{finish=resolve;});
    const door=e.node('#townHall');door.hidden=false;door.click=()=>{hits++;};
    send('mayor');assert.equal(e.ctx.BoxScenes.current,'4');assert.equal(hits,0);
    net.room.scene='4';
    if(way==='click'||way==='key')e.ctx.dispatchEvent(new e.ctx.CustomEvent(way==='click'?'pointerdown':'keydown',{key:'Escape'}));
    if(way==='repeat')net.sceneEpoch++;
    if(way==='frame')e.ctx.BoxGame.openFrame('other.html','别的窗口');
    if(way==='different')e.ctx.BoxScenes.load('5');
    finish();await flush();assert.equal(hits,Number(way==='keep'),way);
  }
});

test('六关任务卡限定来源和身份，跳转核对房间，小游戏退回当前关',async()=>{
  const url='canvas/sprint/index.html?v=video-254';
  for(const [game,room] of [['digTreasure','snowMount'],['catchbaozi','baozipu'],['tetris','gamehall'],
    ['jiaozi','nongshe'],['rainmaking','7'],['zuma','pyramid']]){
    const {e,scope,frame,send}=sagaRoute(url,'coffee2','sprint');
    e.ctx.BoxScenes.scenes[room]={};
    send(game,{account:'另一个用户'});send(game,{server:2});send(game,{scene:'1'});
    send('mailhelper');send('constructor');send('supperzzle');send('antguard');
    assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
    send(game);assert.equal(e.ctx.BoxScenes.current,room);
    assert.equal(e.requests.length,0);e.ctx.BoxOnline.room.scene=room;scope.signal();
    e.requests[0].resolve({profile:{...scope.saved(),scene:room}});await flush();
    assert.equal(scope.frame().src,'canvas/'+game+'/index.html');
    e.node('#game2 .close').onclick();
    e.requests[1].resolve({profile:{...scope.saved(),scene:room}});await flush();
    assert.equal(scope.frame()?.src,url);
  }
  const alt=sagaRoute('canvas/red-flag/index.html?v=video-238','coffee2','sprint');
  alt.send('zuma');assert.equal(alt.scope.frame(),alt.frame);
});

test('绚丽大变身 · 只定位当前广场作坊里自己持有的新年盒帽，去城东只看海报',async()=>{
 const file='canvas/festival/index.html?v=video-567';
 for(const [src,id] of [[file,'10359'],[file+'#food','10361'],[file+'#special','10364']]){
  const {e,scope,send,frame}=sagaRoute(src,'newYearPlaza','spring'),before=e.ctx.BoxAPI.getProfile(),seen=[];
  e.node('#backpack').click=()=>seen.push('open');
  e.ctx.BoxInventory={locateHat(ids){seen.push(...ids);}};
  send(id);assert.equal(scope.frame(),frame);
  e.ctx.BoxAPI.getProfile=()=>({...before,inventory:{caps:[[id,'年帽'],['10355','爱神之子']]}});
  send('10355');send(id,{server:21});send(id,{account:'wrong'});send(id,{scene:'4'});send(id,{},{source:{}});
  assert.equal(scope.frame(),frame);assert.deepEqual(seen,[]);
  send(id);await flush();assert.deepEqual(seen,['open',id]);assert.equal(e.requests.length,0);
 }
 for(const [src,scene] of [[file,'1'],[file+'#other','newYearPlaza'],['canvas/year-prep/index.html?v=video-551','newYearPlaza']]){
  const {scope,send,frame}=sagaRoute(src,scene,'spring');send('trial');assert.equal(scope.frame(),frame);
 }
});

test('新年特辑 · 广场原摊位与顶栏都能进腊八课，回程只打开本人的手册',async()=>{
 const hub='canvas/festival/index.html?v=video-567',lesson='canvas/laba/index.html?v=video-550';
 const feast='canvas/family-feast/index.html?v=video-567';
 const prep='canvas/year-prep/index.html?v=video-551',book='canvas/lantern-book/index.html?v=video-557';
 const a=toolbarGame('newYearPlaza');a.open('tbSpring');await a.confirm('newYearPlaza',hub.slice(7)+'#special');
 const b=toolbarGame('home');b.open('tbSpring');assert.equal(b.scope.frame(),null);
 for(const [src,dest,next] of [
  [hub,'laba',lesson],[hub+'#special','laba',lesson],[lesson,'festival',hub+'#special'],
  [hub+'#special','family',feast],[feast,'food',hub+'#family'],[hub+'#family','family',feast],[feast,'festival',hub+'#special'],
  [feast,'craft',hub+'#familyHat'],[hub+'#familyHat','family',feast],
  [hub+'#special','prep',prep],[prep,'food',hub+'#food'],[hub+'#food','prep',prep],[prep,'festival',hub+'#special'],
  [hub+'#special','lantern',book],[book,'food',hub+'#lantern'],[hub+'#lantern','lantern',book],[book,'festival',hub+'#special'],
  [hub+'#special','fortune','canvas/spring-fortune/index.html?v=video-563'],
  ['canvas/spring-fortune/index.html?v=video-563','festival',hub+'#special'],
  [hub+'#special','spells','canvas/spring-magic/index.html?v=video-558'],
  ['canvas/spring-magic/index.html?v=video-558','festival',hub+'#special']
 ]){
  const {frame,send,e,scope}=sagaRoute(src,'newYearPlaza','spring');
  send(dest,{account:'wrong'});send('claimHat');send('learn');send(dest,{server:22});
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  send(dest);assert.equal(e.requests[0].path,'/api/session');e.requests[0].resolve({profile:{...scope.saved(),scene:'newYearPlaza'}});await flush();
  assert.equal(scope.frame()?.src,next);
 }
 for(const [src,where] of [[hub,'1'],['canvas/sprint/index.html','newYearPlaza'],[hub+'#else','newYearPlaza']]){
  const {scope,send,frame}=sagaRoute(src,where,'spring');send('laba');send('family');assert.equal(scope.frame(),frame);
 }
});

test('奇妙变变变 · 只在本人新春广场的工坊里返回魔法盒，不替玩家施法',()=>{
 const room='newYearPlaza',file='canvas/spring-magic/index.html?v=video-558';
 for(const [src,scene,opens] of [[file,room,true],[file+'#other',room,false],[file,'1',false],
      ['canvas/festival/index.html?v=video-567#special',room,false]]){
   const {frame,send,e,scope}=sagaRoute(src,scene,'spring');
   let shown=0;
   const button=e.ctx.document.getElementById('magicProps');
   button.click=()=>{shown++;};
   send('box',{server:29});send('16050');send('box',{account:'wrong'});
   assert.equal(shown,0);assert.equal(scope.frame(),frame);
   send('box');assert.equal(shown,opens?1:0);assert.equal(scope.frame(),opens?null:frame);
 }
});

test('急速前进⑤ · 从本人任务卡去样板房找柜架，不接受旧卡、别的场景或未持有的奖杯',()=>{
 const card='canvas/sprint-five/index.html?v=video-549';
 for(const from of [card,'canvas/sprint/index.html?v=video-254','canvas/tetris/index.html']){
  const {e,scope,frame,send}=sagaRoute(from,'1','sprintFive'),visits=[];
  e.ctx.BoxScenes.scenes.mushroom1={};
  e.ctx.BoxHome={workshopVisit:option=>visits.push(JSON.parse(JSON.stringify(option)))};
  send('brush',{account:'wrong'});send('brush',{scene:'4'});send('cup');send('collectModel');
  assert.equal(scope.frame(),frame);assert.deepEqual(visits,[]);
  send('brush');assert.deepEqual(visits,from===card?[{group:'柜架'}]:[]);
 }
});

test('急速前进 · 领奖台限本人当前卡与本人房间，普通小游戏没有回家权限',async()=>{
  const book='canvas/sprint/index.html?v=video-254',prize='canvas/sprint-prizes/index.html?v=video-254';
  for(const [from,to,action] of [[book,prize,'podium'],[prize,book,'card']]){
    const {e,scope,send,frame}=sagaRoute(from,'1','sprint-prize');
    send(action,{server:2});send(action,{scene:'5'});assert.equal(scope.frame(),frame);
    send(action);assert.equal(e.requests[0].path,'/api/session');
    e.requests[0].resolve({profile:{...scope.saved(),scene:'1'}});await flush();
    assert.equal(scope.frame()?.src,to);
  }
  for(const from of [prize,book,'canvas/tetris/index.html']){
    const {e,send}=sagaRoute(from,'1','sprint-prize'),rooms=[];
    e.ctx.BoxScenes.scenes.mushroom1={};e.ctx.BoxSocial={goHome:({scene})=>rooms.push(scene)};
    send('home',{account:'wrong'});send('home');assert.deepEqual(rooms,from===prize?['mushroom1']:[]);
  }
});

test('顶栏 · 每日探险只带到当前会话的六站礼包手册，不自动领取',async()=>{
 const {e,open,click,confirm}=toolbarGame('coffee2');
 open('tbTower');click('每日隐卫探险');
 await confirm('coffee2','trail-gift/index.html?v=video-403');assert.equal(e.requests.length,1);
});

test('梦想放飞 · 只从自己院子到道场，先等同步；过期位置、来客和迟到旧单不弹扭蛋机',async()=>{
 for(const leave of [false,true]){
  const e=setup(),scope=yinweiScene(e,{ready:true}),w=e.ctx,account=e.serverProfile.account;
  const scene=leave?'homeEarly':'home',target={account,server:3,scene};
  let owner='7330909';
  w.BoxSocial={close(){},ownerForScene:id=>id===scene?owner:''};
  w.BoxScenes.scenes.meditationRoom={};w.BoxScenes.load(scene);w.BoxOnline.room={scene,owner,server:3};
  assert.equal(w.BoxGame.openDreamCapsules(target),false);owner=account;
  assert.equal(w.BoxGame.openDreamCapsules(target),false);w.BoxOnline.room.owner=owner;
  assert.equal(w.BoxGame.openDreamCapsules({...target,server:4}),false);
  assert.equal(w.BoxGame.openDreamCapsules(target),true);assert.equal(w.BoxScenes.current,'meditationRoom');
  assert.equal(e.requests.length,0);assert.equal(w.BoxGame.openDreamCapsules(target),false);
  w.BoxOnline.room={server:3,scene:'meditationRoom',owner:''};scope.signal();
  assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
  if(leave)w.BoxScenes.load('1');
  e.requests[0].resolve({profile:scope.saved()});await flush();
  if(leave)assert.equal(scope.frame(),null);
  else assert.match(scope.frame().src,/^canvas\/fortune\/index\.html\?v=video-\d+#dream$/);
  assert.equal(e.requests.length,1);
 }
});
test('梦想放飞 · 只许道场专页回本人院子，入场后换站或离场不重开旧页',async()=>{
 const page=source.match(/canvas\/fortune\/index\.html\?v=video-\d+/)[0];
 for(const [hash,room,leave] of [['#dream','meditationRoom',false],['#dream','meditationRoom',true],
    ['','meditationRoom',false],['#summer','meditationRoom',false],['#dream','1',false]]){
   const {e,send,scope,frame}=sagaRoute(page+hash,room,'fortune'),w=e.ctx,calls=[],returns=[];
   w.BoxSocial={close(){},ownerForScene:s=>s==='home'?e.serverProfile.account:'',goHome:o=>returns.push(o)};
   w.BoxDream={close(){},open:(...args)=>calls.push(args)};
   send('dream',{server:9});assert.equal(scope.frame(),frame);
   send('dream');
   if(hash!=='#dream'||room!=='meditationRoom'){assert.equal(returns.length,0);continue;}
   assert.equal(returns.length,1);assert.equal(returns[0].scene,'home');assert.equal(scope.frame(),null);
   w.BoxScenes.load('home');let done;
   w.BoxOnline.ensureSceneProfile=()=>new Promise(r=>{done=r;});
   const read=returns[0].onReady();assert.equal(calls.length,0);
   if(leave)w.BoxScenes.load('1');
   done();await read;assert.deepEqual(calls,leave?[]:[[undefined,'capsule']]);assert.equal(e.requests.length,0);
 }
});

test('顶栏 · 隐卫运气榜确认本人场景后再开；不能借其他窗口发起切磋或副本跳转',async()=>{
 const {e,open,click,confirm}=toolbarGame('coffee2');
 open('tbTower');click('隐卫运气榜');
 await confirm('coffee2','fortune/index.html?v=video-713');assert.equal(e.requests.length,1);
 for(const from of ['canvas/fortune/index.html?v=video-713','canvas/tetris/index.html']){
   const {e,scope,send,frame}=sagaRoute(from,'1','fortune');
   send('duels',{server:2});send('midao');assert.equal(scope.frame(),frame);
   send('trail');
   if(from.includes('tetris')){assert.equal(scope.frame(),frame);continue;}
   assert.equal(e.requests[0].path,'/api/session');
   e.requests[0].resolve({profile:{...scope.saved(),scene:'1'}});await flush();
   assert.equal(scope.frame()?.src,'canvas/trail-gift/index.html?v=video-403');
 }
});

test('悬赏牌和副本双向指路：验证房间、来源、入口和本人，进副本不自动开战',async()=>{
 const desk='canvas/bounty/index.html?v=video-440',room='meditationRoom';
 const {frame,send,e,scope}=sagaRoute(desk,room,'bounty');
 e.ctx.BoxScenes.scenes.boxSchool={ops:[{expedition:1}]};
 send('1',{server:2});send('5');send('9');send('1',{account:'wrong'});assert.equal(scope.frame(),frame);
 send('1');assert.equal(e.ctx.BoxScenes.current,'boxSchool');assert.equal(scope.frame(),null);
 e.ctx.BoxOnline.room.scene='boxSchool';scope.signal();
 e.requests[0].resolve({profile:{...scope.saved(),scene:'boxSchool'}});await flush();
 const path='canvas/yinwei/expedition.html?area=1&depth=1';
 assert.equal(scope.frame().src,path);assert.equal(e.requests.length,1);
 for(const from of [path,'canvas/fortune/index.html?v=video-713','canvas/yinwei/index.html?view=missions','canvas/tetris/index.html']){
   const x=sagaRoute(from,from===path?'boxSchool':'1','bounty');
   x.e.ctx.BoxScenes.scenes.meditationRoom={};x.send('desk');
   if(from.includes('tetris')){assert.equal(x.scope.frame(),x.frame);continue;}
   if(x.e.ctx.BoxTravel.active){await x.e.loadAssets();x.e.tick(8000);await flush();}
   assert.equal(x.e.ctx.BoxScenes.current,room);x.e.ctx.BoxOnline.room.scene=room;x.scope.signal();
   x.e.requests[0].resolve({profile:x.scope.saved()});await flush();
   assert.equal(x.scope.frame().src,desk);
 }
});

test('我的跟随只用当前随身个体的进化图，收回和换同种个体不会残留',()=>{
  const e=setup(),pet=e.node('#mySpirit'),id='numbMonkey';
  vm.runInNewContext(fs.readFileSync(new URL('../public/legacy/local-companions.js',import.meta.url),'utf8'),e.ctx);
  const one={id,instanceId:'first',location:'bag',evolution:1},two={id,instanceId:'second',location:'bag',evolution:0};
  let rev=1;
  function follow(key,rows=[one,two]){
    e.adopt({...e.ctx.BoxGame.profile,revision:++rev,spirit:id,spiritInstance:key,inventory:{spirits:rows}});
    return pet.style.backgroundImage;
  }
  assert.match(follow('first'),/cool-monkey\.svg/);
  assert.match(follow('second'),/numbMonkey\.png/);
  assert.match(follow('first',[one,one]),/numbMonkey\.png/);
  assert.match(follow('first',[{...one,location:'storage'}]),/numbMonkey\.png/);
  assert.match(follow(null),/numbMonkey\.png/);
  assert.equal(follow('third',[]),'none');
  assert.equal(e.ctx.BoxCompanions.formArt({id:'../not-a-pet',evolution:1}),"");
});

test('春日画展 · 去背包须本人已有画家帽且来自画室，不能越权装备或打开别的物品',async()=>{
 for(const src of ['canvas/paint/index.html?v=video-774#spring','canvas/paint/story.html','canvas/paint/index.html?v=video-774#bad']){
   const {scope,e,frame}=sagaRoute(src,'paintingRoom','doodle');
   const data={account:e.serverProfile.account,server:3,type:'box-world:artist-cap'};
   const send=(patch={},other={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{origin:e.ctx.location.origin,source:frame.contentWindow,data:{...data,...patch},...other}));
   let found=null;
   e.ctx.BoxInventory.locateHat=ids=>found=Array.from(ids);
   e.node('#backpack').click=()=>e.node('#backpack').onclick();
   send();await flush();assert.equal(scope.frame(),frame);
   e.adopt({...e.serverProfile,revision:9,inventory:{...e.serverProfile.inventory,caps:[['springArtist','小画家盒帽']]}});
   send({server:1});send({account:'other'});send({},{origin:'null'});send({},{source:{}});
   assert.equal(scope.frame(),frame);assert.equal(found,null);
   send({id:'not-an-equipment-parameter'});await flush();
   assert.equal(scope.frame(),src.endsWith('#spring')?null:frame);
   assert.deepEqual(found,src.endsWith('#spring')?['springArtist']:null);
   assert.equal(e.requests.length,0);
 }
});

test('荣誉墙的去学职业只接受当前页面的本人指令，不自动消耗活力',async()=>{
 const file='canvas/medals/index.html?v=video-800#career',courses=[];
 const {e,send}=sagaRoute(file,'1','medals');
 e.ctx.BoxProfessions={open(key){courses.push(key);},close(){}};
 send('career-football',{account:'other'});send('career-unknown');send('career-chef',{server:2});
 e.ctx.BoxOnline.ready=false;send('career-angel');e.ctx.BoxOnline.ready=true;
 await Promise.resolve();assert.deepEqual(courses,[]);
 send('career-racer');await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(courses,['racer']);assert.equal(e.requests.length,0);
 const hats=sagaRoute(file,'1','medals'),stale=sagaRoute(file.replace('index.html','other.html'),'1','medals');
 const outdated=sagaRoute(file.replace(/video-\d+(?=#|$)/,'video-712'),'1','medals');
 for(const r of [hats,stale,outdated])r.e.ctx.BoxProfessions={open(key){courses.push(key);},close(){}};
 hats.send('chef-hats',{server:2});hats.send('chef-hats',{account:'peer'});stale.send('chef-hats');outdated.send('chef-hats');
 await flush();assert.deepEqual(courses,['racer']);
 hats.send('chef-hats');await flush();
 assert.deepEqual(courses,['racer','chef-hats']);assert.equal(hats.e.requests.length,0);
});

test('夏日手册 · 咖啡馆和工厂先走真实门，不绕过 NPC、弹窗来源和场景检查',()=>{
  const file='canvas/summer/index.html?v=video-305#book';
  for(const [step,room,key,spot] of [[0,'3','spinach','cafe'],[0,'coffee','spinach','summerSpinach'],
      [1,'4','mayor','townHall'],[3,'termitarium','tao','antMarket'],[4,'3','pail','westSide'],[4,'factory','pail','summerPail'],
      [6,'4','yambean','square'],[6,'square','yambean','yambean']]){
    const {e,scope,frame,send}=sagaRoute(file,room,'summer');
    const base=e.ctx.BoxAPI.getProfile();e.ctx.BoxAPI.getProfile=()=>({...base,summerStories:{rings:{step}}});
    let n=0;const d=e.node('#'+spot);d.click=()=>{n++;};d.hidden=false;
    send('constructor');send('rings');if(step!==6)send('gift');send(key,{account:'another'});send(key,{server:1});
    send(key,{}, {source:{}});send(key,{}, {origin:'https://else.invalid'});
    assert.equal(n,0);assert.equal(scope.frame(),frame);
    send(key);assert.equal(n,1);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
  }
  const old=sagaRoute(file+'old','3','summer');old.send('spinach');assert.equal(old.scope.frame(),old.frame);
});

test('残缺的木板 · 追踪线索从书屋、湿地和车站真实入口走，不接受错页和跨步',()=>{
  const file='canvas/casebook/index.html?v=video-303#plank-book';
  for(const [step,room,key,spot] of [[0,'1','board','summerBoard'],[1,'4','bird','book'],[1,'book','bird','editorBird'],
      [3,'7','panda','treeHouse'],[3,'treeHouse','panda','pandaGod'],[4,'1','board','summerBoard']]){
    const {e,scope,frame,send}=sagaRoute(file,room,'plank');
    const base=e.ctx.BoxAPI.getProfile();e.ctx.BoxAPI.getProfile=()=>({...base,summerStories:{plank:{step}}});
    let n=0;const d=e.node('#'+spot);d.click=()=>{n++;};d.hidden=false;
    send('constructor');send(key==='board'?'bird':'board');send(key,{account:'another'});send(key,{server:1});
    send(key,{}, {source:{}});send(key,{}, {origin:'https://else.invalid'});
    assert.equal(n,0);assert.equal(scope.frame(),frame);
    send(key);assert.equal(n,1);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
  }
  const old=sagaRoute(file+'old','1','plank');old.send('board');assert.equal(old.scope.frame(),old.frame);
});

test('夏日小发明 · 乐园、梦乡、妞妞小庄都从已有场景交互继续，未戴头盔不能直达花生星球',()=>{
  const file='canvas/casebook/index.html?v=video-303#buzz-book';
  for(const [step,room,key,spot] of [[0,'2','snack','parkSnack'],[1,'10','eight','planet'],[1,'peanutplanet','eight','inventor8p'],
      [2,'5','calf','ranch'],[2,'ranch','calf','xiaoniu']]){
    const {e,scope,frame,send}=sagaRoute(file,room,'buzz');
    const base=e.ctx.BoxAPI.getProfile();e.ctx.BoxAPI.getProfile=()=>({...base,summerStories:{buzz:{step}}});
    let n=0;const d=e.node('#'+spot);d.click=()=>{n++;};d.hidden=false;
    send('board');send(key,{account:'another'});send(key,{server:1});send(key,{}, {source:{}});
    assert.equal(n,0);assert.equal(scope.frame(),frame);
    send(key);assert.equal(n,step===1?0:1);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
  }
  const old=sagaRoute(file+'old','2','buzz');old.send('snack');assert.equal(old.scope.frame(),old.frame);
});

test('地瓜纪念套装 · 场景、来源与领取结果都一致才回本人小家',()=>{
  for(const room of ['square','4']){
    const {e,scope,frame,send}=sagaRoute('canvas/gala/index.html?v=video-596',room,'gala');
    const base=e.ctx.BoxAPI.getProfile();
    let count=0;e.ctx.BoxHome={galaVisit:()=>count++};
    send('home');assert.equal(count,0);
    e.ctx.BoxAPI.getProfile=()=>({...base,summerStories:{gala:{step:1}}});
    send('shop');send('home',{account:'other'});send('home',{scene:'1'});send('home',{}, {source:{}});
    assert.equal(scope.frame(),frame);assert.equal(count,0);
    send('home');assert.equal(count,room==='square'?1:0);
    assert.equal(e.requests.length,0);
  }
});

test('湿地手册 · 采集往返必须使用现有门，不允许从手册冒充上岛或替玩家入队',()=>{
  const source='canvas/pond/index.html?v=video-307#book';
  for(const [step,room,key,door] of [[0,'7','agua','frogJump'],[1,'3','west','frogPrincess'],
      [2,'dinosaur','thorn','tribe'],[2,'beach','thorn','dinosaur'],[2,'tribe','thorn','frogBriar'],
      [2,'tribe','exit','tribeO'],[2,'4','thorn','quay'],[5,'blackHole','exit','blackHoleO'],
      [6,'7','pond','frogPond'],[7,'6','tiger','mineField'],[9,'boomzone','tiger','leiTiger']]){
    const {e,scope,frame,send}=sagaRoute(source,room,'pond');
    const base=e.ctx.BoxAPI.getProfile();e.ctx.BoxAPI.getProfile=()=>({...base,summerStories:{frog:{step}}});
    let n=0;const d=e.node('#'+door);d.click=()=>{n++;};d.hidden=false;
    send('constructor');send('wand');send('play');send(key,{account:'other'});send(key,{}, {source:{}});
    assert.equal(scope.frame(),frame);assert.equal(n,0);
    send(key);assert.equal(n,1,door);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
  }
  const old=sagaRoute(source+'-old','7','pond');old.send('agua');assert.equal(old.scope.frame(),old.frame);
});

test('金字塔拍卖 · 只在当前拍卖页把已领到的八月与圣诞盒帽带到背包查看',async()=>{
 for(const id of ['10037','10038','10086','10031']){
  const {e,frame,scope,send}=sagaRoute('canvas/auction/index.html?v=video-700','pyramid','auction');
  const before=e.ctx.BoxAPI.getProfile();const seen=[];
  e.node('#backpack').click=()=>seen.push('open');
  e.ctx.BoxInventory={locateHat(ids){seen.push(...ids);}};
  send(id);assert.equal(scope.frame(),frame);
  e.ctx.BoxAPI.getProfile=()=>({...before,inventory:{caps:[[id,'拍品']]}});
  send(id,{server:1});send('10029');send(id,{scene:'1'});send(id,{},{source:{}});
  assert.deepEqual(seen,[]);assert.equal(scope.frame(),frame);
  send(id);await flush();assert.deepEqual(seen,['open',id]);
  assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
 }
});

test('奥运争霸赛 · 仅当前盒报目录能打开报名处，查看队帽不换装',async()=>{
  const screen='canvas/sports/index.html?v=video-698';
  const {e,frame,scope}=sagaRoute(archiveSrc,'book','sports');
  const target={account:e.serverProfile.account,server:3,scene:'book'};
  const emit=(patch={},overrides={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
    origin:e.ctx.location.origin,source:frame.contentWindow,data:{type:'box-world:news-sports',target,...patch},...overrides}));
  emit({issue:'46'});emit({target:{...target,server:2}});emit({},{source:{}});
  assert.equal(e.requests.length,0);assert.equal(scope.frame(),frame);
  emit();assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:'book'}});await flush();
  assert.equal(scope.frame()?.src,screen);
  const view=sagaRoute(screen,'4','sports');let count=0;
  let opened=0;view.e.node('#backpack').click=()=>opened++;
  view.e.ctx.BoxInventory={locateHat(ids){count++;assert.deepEqual(Array.from(ids),['10250']);}};
  const p=view.e.ctx.BoxAPI.getProfile();view.e.ctx.BoxAPI.getProfile=()=>({...p,inventory:{caps:[['10250','奶泡队队帽']]}});
  view.send('10247');view.send('constructor');view.send('10250',{scene:'7'});view.send('10250',{},{source:{}});
  assert.equal(view.scope.frame(),view.frame);
  view.send('10250');await flush();assert.equal(count,1);assert.equal(opened,1);assert.equal(view.scope.frame(),null);
  assert.equal(view.e.requests.length,0);
});

test('争霸赛分榜 · 只导航到本人比赛，不替玩家打造或开赛，旧页和未同步事件作废',async()=>{
 const url='canvas/sports/index.html?v=video-698#board';
 for(const [destination,to] of [['craft','mushroom1'],['race','garage'],['collectResearch','garage'],['friendship','spiritRoom'],['delivery','farm'],['training','garage']]){
  for(const mode of ['ok','logout','overlay','visit']){
   const {e,scope,send,frame}=sagaRoute(url,'1','sports'),w=e.ctx,opened=[];
   let ready,release,waiting,owner='';
   w.BoxCraft={open:x=>opened.push(x.furniture?'craft':'wrong'),close(){}};
   w.BoxGarageGrowth={open:()=>opened.push('training'),openChallenge:()=>opened.push('race'),close(){}};
   w.BoxGarageWorkshop={openResearch:()=>opened.push('collectResearch'),close(){}};
   w.BoxFarmDelivery={open:()=>opened.push('delivery'),close(){},sceneChanged(){}};
   w.BoxCompanions={openVisits:tab=>opened.push(tab==='friends'?'friendship':'wrong'),onProfile(){},sceneChanged(){},close(){}};
   w.BoxSocial={close(){},ownerForScene:()=>owner,goHome(opt){ready=opt;}};
   w.BoxOnline.ensureSceneProfile=({isCurrent})=>{waiting=isCurrent;return new Promise(done=>{release=done;});};
   send('finishRace');send('craftModel');send(destination,{account:'wrong'});send(destination,{},{source:{}});
   assert.equal(scope.frame(),frame);assert.equal(ready,undefined);
   send(destination);assert.equal(scope.frame(),null);assert.equal(ready.scene,to);
   w.BoxScenes.load(to);w.BoxOnline.room.scene=to;owner=e.serverProfile.account;
   ready.onReady();assert.equal(waiting(),true);assert.deepEqual(opened,[]);
   if(mode==='logout')w.dispatchEvent(new w.CustomEvent('box:logout'));
   if(mode==='overlay')w.BoxGame.openFrame('canvas/mall/mall.html','商城');
   if(mode==='visit')owner='10002';
   assert.equal(waiting(),mode==='ok');
   release();await flush();
   assert.deepEqual(opened,mode==='ok'?[destination]:[]);assert.equal(e.requests.length,0);
  }
 }
 const menu=sagaRoute(url,'1','sports');let opened=0;
 menu.e.ctx.BoxSocial={open:()=>opened++};
 menu.send('research',{account:'wrong'});assert.equal(opened,0);
 menu.send('research');assert.equal(opened,1);assert.equal(menu.e.requests.length,0);
 const x=sagaRoute(url+'-old','1','sports');x.send('mirror');assert.equal(x.scope.frame(),x.frame);
 const intel=sagaRoute(url,'4','sports');let seen=0;
 intel.e.ctx.BoxWorldAtlas={openIntel:()=>seen++};intel.send('mirror');
 assert.equal(seen,1);assert.equal(intel.scope.frame(),null);assert.equal(intel.e.requests.length,0);
});

test('领奖台 · 车站分榜可开上周转盘，异地仅导航，不自动领奖',async()=>{
 const url='canvas/sports/index.html?v=video-698';
 for(const room of ['1','4']){
  const {scope,e,send,frame}=sagaRoute(url+'#board',room,'sports');
  send('wheel-last',{scene:'7'});send('wheel-x');assert.equal(scope.frame(),frame);
  send('wheel-last');assert.equal(scope.frame(),null);
  if(room==='4'){assert.equal(e.ctx.BoxScenes.current,'1');e.ctx.BoxOnline.room.scene='1';scope.signal();}
  assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:'1'}});await flush();
  assert.equal(scope.frame()?.src,url+'#wheel-last');
 }
});

test('快乐之心 · 分榜可导航到自己的农场，旧会话和不属于当前窗体的收获请求无效',()=>{
  for(const hash of ['#board','#happy','#farm']){
    const {scope,e,frame,send}=sagaRoute('canvas/sports/index.html?v=video-698'+hash,'1','sports');
    const targets=[];
    e.ctx.BoxSocial={close(){},goHome:options=>targets.push(options.scene)};
    send('harvest',{server:2});send('harvest',{},{source:{}});send('harvestNow');
    assert.equal(scope.frame(),frame);assert.deepEqual(targets,[]);
    send('harvest');assert.deepEqual(targets,['farm']);assert.equal(scope.frame(),null);
    assert.equal(e.requests.length,0);
  }
});

test('隐卫的使命 · 只接受当前分榜的选层和找守卫导航，不直接开战、登记或跳过',async()=>{
 for(const [key,scene] of [['tower','towerHall'],['towerGuard','midao']]){
  const {e,frame,scope,send}=sagaRoute('canvas/sports/index.html?v=video-698#unity','1','sports');
  e.ctx.BoxScenes.scenes.towerHall={};
  send('startTower');send('skipTower');send(key,{server:2});send(key,{},{source:{}});
  assert.equal(scope.frame(),frame);assert.equal(e.ctx.BoxScenes.current,'1');
  send(key);assert.equal(scope.frame(),null);assert.equal(e.trips.length,1);
  assert.equal(e.trips[0].target,scene);assert.equal(e.ctx.BoxScenes.current,'1');
  await e.loadAssets();e.tick(15000);await flush();
  assert.equal(e.ctx.BoxScenes.current,scene);assert.equal(e.requests.length,0);
 }
});

test('寻宝之旅 · 分榜只引导到自己的精灵小屋，旧窗口、错误站台和代挖指令无效',()=>{
 for(const hash of ['#diamonds','#spiritRoom']){
  const {e,frame,scope,send}=sagaRoute('canvas/sports/index.html?v=video-698'+hash,'1','sports');
  const targets=[];
  e.ctx.BoxSocial={close(){},goHome:options=>targets.push(options.scene)};
  send('dig');send('treasure',{server:2});send('treasure',{},{source:{}});
  assert.equal(scope.frame(),frame);assert.deepEqual(targets,[]);
  send('treasure');assert.deepEqual(targets,['spiritRoom']);
  assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
 }
});

test('梦想爆爆 · 分榜导航到自家院子，拒绝代扎与来自旧页面的指令',()=>{
 const {e,frame,scope,send}=sagaRoute('canvas/sports/index.html?v=video-698#garden','1','sports');
 const targets=[];
 e.ctx.BoxSocial={close(){},goHome:options=>targets.push(options.scene)};
 send('pop');send('bubbles',{server:2});send('bubbles',{},{source:{}});
 assert.equal(scope.frame(),frame);assert.deepEqual(targets,[]);
 send('bubbles');assert.deepEqual(targets,['home']);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
});

test('城东羊皮卷只能到本人车库，不接受错站、旧页面、代开箱或来自分榜的其他指令',async()=>{
 const url='canvas/dream-map/index.html?v=video-569';
 for(const [source,here,ok] of [[url,'4',true],[url+'-old','4',false],[url,'1',false]]){
  const {e,scope,frame,send}=sagaRoute(source,here,'dreamMap'),w=e.ctx;
  let ready,opened=0;
  w.BoxGarageGrowth={openChallenge:()=>opened++,close(){}};
  w.BoxSocial={close(){},goHome:opt=>{ready=opt;}};
  w.BoxOnline.ensureSceneProfile=async()=>{};
  send('training');send('open');send('wheel');send('race',{server:2});send('race',{},{source:{}});
  assert.equal(scope.frame(),frame);assert.equal(ready,undefined);
  send('race');
  if(ok){
   assert.equal(scope.frame(),null);assert.equal(ready.scene,'garage');
   w.BoxScenes.load('garage');w.BoxOnline.room.scene='garage';await ready.onReady();
   assert.equal(opened,1);
  }else{assert.equal(scope.frame(),frame);assert.equal(ready,undefined);}
  assert.equal(e.requests.length,0);
 }
});

test('梦境寻宝 · 城东与昆塔好友对战双向导航，拒绝旧窗口、跨服、异地和错误的对战模式',async()=>{
 const map='canvas/dream-map/index.html?v=video-569',dojo='canvas/yinwei/index.html?view=duels&combatMode=kunta';
 for(const [src,room,to,destination,valid] of [
  [map,'4','meditationRoom','endurance',true],[dojo,'meditationRoom','4','parchment',true],
  [dojo+'&target=7654321','meditationRoom','4','parchment',true],
  [dojo+'&target=abc','meditationRoom','4','parchment',false],
  [dojo,'1','4','parchment',false],[map,'4','4','parchment',false],
  [dojo.replace('kunta','standard'),'meditationRoom','4','parchment',false]]){
   const {e,frame,scope,send}=sagaRoute(src,room,'dreamMap'),w=e.ctx;
   w.BoxScenes.scenes[to]={};
   send(destination,{server:2});send(destination,{},{source:{}});send('invite');
   assert.equal(scope.frame(),frame);send(destination);
   if(!valid){assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);continue;}
   assert.equal(w.BoxScenes.current,to);w.BoxOnline.room.scene=to;scope.signal();
   assert.deepEqual(e.requests.map(q=>q.path),['/api/session']);
   e.requests[0].resolve({profile:{...scope.saved(),scene:to}});await flush();
   assert.equal(scope.frame()?.src,to==='4'?map:dojo);
 }
});

test('第五季公告 · 仅当前目录可选三场比赛，不采纳期号、旧身份和未知选项',async()=>{
 for(const match of ['rush','course','pollen']){
  const {e,frame,scope}=sagaRoute(archiveSrc,'book','sports');
  const target={account:e.serverProfile.account,server:3,scene:'book'};
  const emit=(patch={},source=frame.contentWindow)=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
    origin:e.ctx.location.origin,source,data:{type:'box-world:news-wings',target,match,...patch}}));
  emit({issue:'45'});emit({topic:'dream'});emit({match:'wheel'});emit({match:'constructor'});
  emit({type:'box-world:news-sports'});emit({target:{...target,server:2}});
  emit({target:{...target,account:'2'}});emit({target:{...target,scene:'1'}});emit({},{});
  assert.equal(e.requests.length,0);assert.equal(scope.frame(),frame);
  emit();assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:'book'}});await flush();
  assert.equal(scope.frame()?.src,'canvas/sports/index.html?v=video-698#wings-'+match);
  emit();assert.equal(e.requests.length,1);
 }
});

test('第五季 · 只接受对应塔层或道场的战报返回，核对所在场景后进入勇气之翼',async()=>{
 for(const [source,room,ok] of [
  ['tower.html?target=1000','tower1F',true],['tower.html?target=1044','tower9F',true],
  ['tower.html?target=1005','tower1F',false],['tower.html?target=1000','1',false],
  ['sparring.html','meditationRoom',true],['sparring.html','1',false],['saga.html','meditationRoom',false]
 ]){
  const {e,send,frame,scope}=sagaRoute('canvas/yinwei/'+source,room,'wing-board');
  send('wings',{server:2});send('wings',{},{source:{}});send('tower');send('wings',{scene:'midao'});
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  send('wings');
  if(!ok){assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);continue;}
  assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:room}});await flush();
  assert.equal(scope.frame()?.src,'canvas/sports/index.html?v=video-698#wings-rush');
 }
});

test('隐卫冲冲冲 · 师门、师徒名片和战绩回访的战报可回第五季，仍在战绩页时留在原处',async()=>{
 const history='?records=history&page=3&direction=received&target=7002001';
 const visit=(search,pathname='/legacy/canvas/yinwei/sparring.html',hash='')=>({search,pathname,hash});
 for(const [page,location,ok] of [
  ['sparring.html?school=1',null,true],['sparring.html?target=7002011',null,true],['sparring.html?tab=friends',null,true],
  ['records.html',visit(history),true],
  ['records.html',visit('?records=levels&page=1&direction=all&target=7002012'),true],
  ['records.html',visit('?records=wins&page=6&direction=sent'),true],
  ['records.html',visit('','/legacy/canvas/yinwei/records.html'),false],
  ['records.html',visit(history,'/legacy/canvas/yinwei/records.html'),false],
  ['records.html',visit(history+'&page=2'),false],['records.html',visit(history.replace('page=3','page=0')),false],
  ['records.html',visit(history.replace('received','friends')),false],['records.html',null,false],
  ['sparring.html?school=2',null,false],['sparring.html?target=123',null,false],
  ['sparring.html?target=7002001&school=1',null,false]
 ]){
  const {e,scope,send,frame}=sagaRoute('canvas/yinwei/'+page,'meditationRoom','wing-board');
  if(location)frame.contentWindow.location={...location,origin:e.ctx.location.origin};
  send('wings',{server:4});send('wings',{account:'7002999'});send('wings',{scene:'midao'});
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  send('wings');
  if(!ok){assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);continue;}
  assert.deepEqual(e.requests.map(r=>r.path),['/api/session'],page);
  send('wings');assert.equal(e.requests.length,1);
  e.requests[0].resolve({profile:{...scope.saved(),scene:'meditationRoom'}});await flush();
  assert.equal(scope.frame()?.src,'canvas/sports/index.html?v=video-698#wings-rush');
  send('wings');assert.equal(e.requests.length,1);
 }
});

test('第五季闯关战报 · 从小屋和试炼场回到对应单项，不随当前场次跳转',async()=>{
 for(const room of ['spiritRoom','spriteTrial']){
  const e=setup({scene:room}),scope=yinweiScene(e,{ready:true});
  e.ctx.BoxScenes.scenes[room]={};e.ctx.BoxScenes.load(room);e.ctx.BoxOnline.room.scene=room;
  const opening=e.ctx.BoxGame.openWingBoard();
  assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:room}});
  assert.equal(await opening,true);
  assert.ok(scope.frame()?.src.endsWith('#wings-course'));
 }
});

test('试炼场 · 原地打开闯关，读房间期间切场不执行',async()=>{
 const board=source.match(/const sportsUrl='([^']+)'/)[1];
 for(const move of [false,true]){
  const {e,scope,frame,send}=sagaRoute(board+'#board','spriteTrial','sports'),w=e.ctx;
  let resume,opens=0,trips=0;
  w.BoxCompanions={openCourse:()=>opens++,close(){},sceneChanged(){}};
  w.BoxSocial={close(){},goHome:()=>{trips++;}};
  w.BoxOnline.ensureSceneProfile=()=>new Promise(resolve=>{resume=resolve;});
  send('course',{scene:'spiritRoom'});send('course',{server:2});send('course',{},{source:{}});
  assert.equal(scope.frame(),frame);
  send('course');assert.equal(trips,0);assert.equal(scope.frame(),null);
  assert.equal(opens,0);assert.equal(typeof resume,'function');
  if(move){w.BoxScenes.load('1');w.BoxOnline.room.scene='1';}
  resume();await flush();assert.equal(opens,move?0:1);assert.equal(e.requests.length,0);

 }
});

test('勇闯试炼场 · 分榜先去自己的精灵小屋，房间就绪后只打开闯关页，错站台或代打无效',async()=>{
 for(const file of ['canvas/sports/index.html?v=video-698#wings','canvas/sports/index.html?v=video-698#wings-course',
    'canvas/sports/index.html?v=video-698#wings-rush','canvas/sports/index.html?v=video-698#spiritRoom']){
  const {e,scope,frame,send}=sagaRoute(file,'1','sports'),w=e.ctx;
  let door,opens=0;
  w.BoxCompanions={openCourse:()=>opens++,close(){},sceneChanged(){}};
  w.BoxSocial={close(){},goHome:opt=>{door=opt;}};
  w.BoxOnline.ensureSceneProfile=async()=>{};
  send('course',{server:2});send('course',{},{source:{}});send('fightTurn');send('startFight');
  assert.equal(scope.frame(),frame);assert.equal(door,undefined);
  send('course');assert.equal(scope.frame(),null);assert.equal(door.scene,'spiritRoom');
  await door.onReady();assert.equal(opens,0);
  w.BoxScenes.scenes.spiritRoom={};w.BoxScenes.load('spiritRoom');w.BoxOnline.room.scene='spiritRoom';
  await door.onReady();assert.equal(opens,1);assert.equal(e.requests.length,0);
 }
});

test('快乐过端午 · 手记只可走向当前任务的门或未采的香草，换站、过期页面和旧指引不移动',()=>{
  const file='canvas/duanwu/index.html?v=video-398#book';
  for(const [step,marks,room,key,spot] of [
    [0,0,'5','granny','nongshe'],[1,2,'5','mugwort','duanwuMugwort'],[1,1,'7','calamus','duanwuCalamus'],
    [2,3,'nongshe','granny','gourmand'],[3,3,'4','bird','book'],[3,3,'book','bird','editorBird'],
    [5,3,'5','granny','nongshe']]){
    const {e,scope,frame,send}=sagaRoute(file,room,'duanwu');
    const base=e.ctx.BoxAPI.getProfile();e.ctx.BoxAPI.getProfile=()=>({...base,summerStories:{duanwu:{step,marks}}});
    let n=0;const door=e.node('#'+spot);door.click=()=>{n++;};door.hidden=false;
    send('frog');send('constructor');send(key,{account:'other'});send(key,{server:2});send(key,{scene:'1'});
    send(key,{}, {source:{}});send(key,{}, {origin:'https://else.invalid'});
    send(key==='calamus'?'mugwort':'calamus');assert.equal(scope.frame(),frame);assert.equal(n,0);
    send(key);assert.equal(n,1);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
  }
  const old=sagaRoute(file+'old','5','duanwu');old.send('granny');assert.equal(old.scope.frame(),old.frame);
});

test('恐龙岛的蜃景 · 定位当前入口，不自动交换、答题或把玩家直接送到龙嘴',()=>{
 const file='canvas/mirage/index.html?v=video-466#book';
 for(const [step,scene,key,spot] of [[0,'9','cave','mirageSpinach'],[1,'3','tao','boxMall'],[2,'mall','tao','shopkeeper'],
    [3,'mouth','lens','mirageLook'],[4,'4','bird','book'],[4,'book','bird','editorBird'],[5,'9','cave','mirageSpinach']]){
  const {e,scope,frame,send}=sagaRoute(file,scene,'mirage');
  const base=e.ctx.BoxAPI.getProfile();e.ctx.BoxAPI.getProfile=()=>({...base,summerStories:{mirage:{step}}});
  let n=0;const node=e.node('#'+spot);node.hidden=false;node.click=()=>n++;
  for(const wrong of [{server:2},{scene:'ranch'},{account:'other'}])send(key,wrong);
  send('mouth');send('report');send('exchange');send('observe');send('wrong');
  send(key,{}, {source:{}});send(key,{}, {origin:'https://else.invalid'});
  assert.equal(n,0);assert.equal(scope.frame(),frame);
  send(key);send(key);assert.equal(n,1);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
 }
 const old=sagaRoute(file+'old','9','mirage');old.send('cave');assert.equal(old.scope.frame(),old.frame);
});

test('一盒币秒杀 · 只从当前站台的商城打开自己持有的当期盒帽',async()=>{
 for(const id of ['ice','10160','10161','10162','10163']){
  const {e,scope,frame,send}=sagaRoute('canvas/summer-sale/index.html?v=video-467','mall','summer-sale');
  const before=e.ctx.BoxAPI.getProfile(),seen=[];
  e.node('#backpack').click=()=>seen.push('open');
  e.ctx.BoxInventory={locateHat(ids){seen.push(...ids);}};
  send(id);assert.equal(scope.frame(),frame);
  const key=id==='ice'?'10159':id;
  e.ctx.BoxAPI.getProfile=()=>({...before,inventory:{caps:[[key,'盒帽'],['10038','别的帽子']]}});
  send(id,{server:before.server+1});send('10038');send(id,{scene:'1'});send(id,{},{source:{}});
  assert.deepEqual(seen,[]);assert.equal(scope.frame(),frame);
  send(id);await flush();assert.deepEqual(seen,id==='ice'?['open','ice','10159']:['open',id]);
  assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
 }
});

test('米诺导航 · 只找当前一步的场景和 NPC，过期面板与跨站消息不收',()=>{
 const file='canvas/captain/index.html?v=video-469#book';
 for(const [step,scene,key,spot] of [[0,'5','mino','nongshe'],[1,'ballRoom','mimi','mimi'],[2,'5','xiaoniu','ranch'],
    [3,'ranch','xiaoniu','xiaoniu'],[4,'inn','xiaoma','xiaoma'],[5,'nongshe','mino','captainMino']]){
  const {e,scope,frame,send}=sagaRoute(file,scene,'captain');
  const base=e.ctx.BoxAPI.getProfile();e.ctx.BoxAPI.getProfile=()=>({...base,summerStories:{captain:{step}}});
  e.ctx.BoxGame.profile.outfit=base.outfit={hat:'shark'};
  let n=0;const node=e.node('#'+spot);node.hidden=false;node.click=()=>n++;
  for(const wrong of [{server:2},{scene:'coffee'},{account:'other'}])send(key,wrong);
  send('trade');send('report');send('exchange');send('wrong');
  send(key,{}, {source:{}});send(key,{}, {origin:'https://else.invalid'});
  assert.equal(n,0);assert.equal(scope.frame(),frame);
  send(key);send(key);assert.equal(n,1,scene);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
 }
 const old=sagaRoute(file+'old','5','captain');old.send('mino');assert.equal(old.scope.frame(),old.frame);
});

test('找珍珠 · 手记只可导航到本次食材的地点，不能发放物品或者奖励',()=>{
 const file='canvas/pearls/index.html?v=video-472#guide';
 for(const [id,scene,key,spot] of [['12041','5','nongshe','nongshe'],['12041','6','volcano','volcano'],
    ['12041','3','baozipu','baozipu'],['12041','7','treeHouse','treeHouse'],['12042','8','ditch','ditch'],['12043','4','matou','quay']]){
  const {e,scope,frame,send}=sagaRoute(file,scene,'pearl-search'),base=e.ctx.BoxAPI.getProfile();
  e.ctx.BoxAPI.getProfile=()=>({...base,pearlHunt:{phase:'search',id}});
  e.ctx.BoxGame.profile.outfit=base.outfit={hat:'shark'};
  let n=0;const node=e.node('#'+spot);node.hidden=false;node.click=()=>n++;
  for(const wrong of [{server:2},{scene:'coffee'},{account:'other'}])send(key,wrong);
  send(id==='12041'?'matou':'volcano');send('mimi');send('gather');send('exchange');
  send(key,{}, {source:{}});send(key,{}, {origin:'https://else.invalid'});
  assert.equal(n,0);assert.equal(scope.frame(),frame);
  send(key);send(key);assert.equal(n,1,scene);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
 }
});

test('找珍珠 · 邮局的手册可以退回寄食材页，旧窗口和外来场景不能代寄',()=>{
 const src='canvas/pearls/index.html?v=video-472#guide';
 const {e,send,scope}=sagaRoute(src,'mail','pearl-search'),base=e.ctx.BoxAPI.getProfile(),opened=[];
 e.ctx.BoxPost={open:kind=>opened.push(kind)};
 send('mail');assert.equal(opened.length,0);
 e.ctx.BoxAPI.getProfile=()=>({...base,pearlHunt:{phase:'search',id:'12042'}});
 send('mail',{server:20});send('mail',{account:'else'});send('mail',{}, {source:{}});
 assert.equal(opened.length,0);
 send('mail');send('mail');assert.deepEqual(opened,['parcel']);
 assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
});

test('银河七号路线 · 只能经当前导航窗前往对应大地图的门，不能换人代点或直接起组装机',()=>{
 const route='canvas/galaxy-log/index.html?v=video-473';
 for(const [scene,dest,door] of [['2','gamehall','gamehall'],['3','coffee','cafe'],['5','ranch','ranch'],
   ['8','inn','inn'],['8','colaShip','colaShip'],['10','spaceStation','spaceStation'],['10','peanutplanet','planet']]){
   const {e,send,scope,frame}=sagaRoute(route,scene,'galaxy-trail'),p=e.ctx.BoxAPI.getProfile();
   p.outfit=e.ctx.BoxGame.profile.outfit={hat:scene==='10'?'space':'shark'};
   let n=0;const spot=e.node('#'+door);spot.hidden=false;spot.click=()=>n++;
   send(dest,{account:'other'});send(dest,{server:2});send(dest,{scene:'1'});
   send(dest,{}, {source:{}});send(dest,{}, {origin:'https://other.invalid'});
   send('getno7Cap');send('12024');send('toString');send('mine');
   assert.equal(n,0);assert.equal(scope.frame(),frame);
   send(dest);send(dest);assert.equal(n,1,dest);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
 }
});

test('魔镜指路 · 只认本人的当前步骤，走码头和岛上原入口，不接受过期手册和跨站消息',async()=>{
 const file='canvas/looking-glass/index.html?v=video-477#book';
 for(const [step,scene,key,spot] of [[0,'4','tribe','quay'],[0,'beach','tribe','dinosaur'],[0,'dinosaur','tribe','tribe'],
    [0,'tribe','tribe','glassClue'],[1,'3','coffee','cafe'],[2,'10','10','glassClue'],[3,'10','peanutplanet','planet'],
    [3,'peanutplanet','peanutplanet','glassClue'],[4,'1','1','glassClue']]){
  const {e,scope,frame,send}=sagaRoute(file,scene,'strange'),base=e.ctx.BoxAPI.getProfile();
  e.ctx.BoxAPI.getProfile=()=>({...base,summerStories:{strange:{step}}});
  e.ctx.BoxGame.profile.outfit=base.outfit={hat:'space'};
  let n=0;const node=e.node('#'+spot);node.hidden=false;node.click=()=>n++;
  for(const wrong of [{server:2},{scene:'mall'},{account:'other'}])send(key,wrong);
  send('answer');send('reward');send('compare');send('bad');
  send(key,{}, {source:{}});send(key,{}, {origin:'https://else.invalid'});
  assert.equal(n,0);assert.equal(scope.frame(),frame);
  send(key);send(key);await Promise.resolve();await Promise.resolve();
  assert.equal(n,1,scene);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
 }
 const old=sagaRoute(file+'old','4','strange');old.send('tribe');assert.equal(old.scope.frame(),old.frame);
});

test('第二章魔镜 · 指路只按本章当前地点走原门，不能用第一章或别室目标跳转',()=>{
 const file='canvas/looking-glass/index.html?v=video-477#book';
 for(const [step,scene,key,spot] of [[0,'4','townHall','townHall'],[0,'townHall','townHall','glassClue'],
    [1,'3','coffee','cafe'],[2,'10','peanutplanet','planet'],[3,'10','10','glassClue'],
    [4,'1','1','glassClue'],[5,'7','treeHouse','treeHouse'],[5,'treeHouse','treeHouse','glassClue']]){
  for(const rule of ['strange','pocket']){
   const {e,scope,frame,send}=sagaRoute(file,scene,rule),base=e.ctx.BoxAPI.getProfile();
   e.ctx.BoxAPI.getProfile=()=>({...base,summerStories:{strange:{step:5},pocket:{step}}});
   e.ctx.BoxGame.profile.outfit=base.outfit={hat:'space'};
   let n=0;const node=e.node('#'+spot);node.hidden=false;node.click=()=>n++;
   send('tribe');send('inspect');send(key,{server:2});send(key,{account:'else'});
   assert.equal(n,0);assert.equal(scope.frame(),frame);send(key);send(key);
   assert.equal(n,rule==='pocket'?1:0,scene);assert.equal(e.requests.length,0);
  }
 }
});

test('干粮和魔镜母体 · 缺货走咖啡馆楼梯和食材模式，手册不得代交干粮或触发其他棋盘',async()=>{
 const file='canvas/looking-glass/index.html?v=video-477#book';
 for(const [step,scene,key,spot] of [[0,'6','6','glassClue'],[1,'4','book','book'],[2,'8','inn','inn'],
    [3,'coffee','pantry','cafe2'],[3,'coffee2','pantry','kitchenPantry'],[3,'inn','inn','glassClue'],
    [4,'1','midao','secretWay'],[5,'2','raceTrack','raceTrack'],[6,'3','baozipu','baozipu']]){
  const {e,scope,send,frame}=sagaRoute(file,scene,'secret'),base=e.ctx.BoxAPI.getProfile();
  e.ctx.BoxAPI.getProfile=()=>({...base,summerStories:{strange:{step:5},pocket:{step:6},secret:{step}}});
  e.ctx.BoxGame.profile.outfit=base.outfit={hat:'shark'};
  let n=0;const node=e.node('#'+spot);node.hidden=false;node.click=()=>n++;
  send('food');send('supply');send('peng');send(key,{server:2});send(key,{account:'else'});
  if(step!==3)send('pantry');
  assert.equal(n,0);assert.equal(scope.frame(),frame);send(key);send(key);
  await Promise.resolve();await Promise.resolve();
  assert.equal(n,1,scene);assert.equal(e.requests.length,0);
 }
});

test('唤醒魔镜 · 跨章、旧场景和伪造领奖不引路，魔法树屋与土鱼沟仍沿用原门',()=>{
 const file='canvas/looking-glass/index.html?v=video-477#book';
 for(const [step,scene,key,spot] of [[0,'7','treeHouse','treeHouse'],[1,'8','ditch','ditch'],
    [1,'ditch','ditch','glassClue'],[2,'treeHouse','treeHouse','glassClue'],[3,'1','1','glassClue']]){
  const {e,scope,frame,send}=sagaRoute(file,scene,'awaken'),base=e.ctx.BoxAPI.getProfile();
  e.ctx.BoxAPI.getProfile=()=>({...base,summerStories:{strange:{step:5},pocket:{step:6},secret:{step:7},awaken:{step}}});
  e.ctx.BoxGame.profile.outfit=base.outfit={hat:'shark'};
  let n=0;const node=e.node('#'+spot);node.hidden=false;node.click=()=>n++;
  send('resolve');send('reflect');send('reward');send('pantry');send(key,{server:20});
  send(key,{account:'not-me'});send(key,{}, {source:{}});assert.equal(scope.frame(),frame);assert.equal(n,0);
  send(key);send(key);assert.equal(n,1,scene);assert.equal(e.requests.length,0);
 }
});

test('迷音喇叭 · 手册只引到城东广场门和喇叭，换账号、站台或过期页不会触发',()=>{
 const file='canvas/horn/index.html?v=video-478#book';
 for(const [scene,spot] of [['4','square'],['square','squareHorn']]){
  const {e,scope,frame,send}=sagaRoute(file,scene,'horn');
  let n=0;const node=e.node('#'+spot);node.hidden=false;node.click=()=>n++;
  send('quiet');send('squareHorn');send('reward');send('square',{server:1});send('square',{account:'guest'});
  send('square',{}, {source:{}});assert.equal(scope.frame(),frame);assert.equal(n,0);
  send('square');send('square');assert.equal(n,1);assert.equal(e.requests.length,0);
 }
 const old=sagaRoute(file+'2','4','horn');old.send('square');assert.equal(old.scope.frame(),old.frame);
});

test('MOOK 两处实景仅接收当前书架的赛程选择，拒绝跨站、往期框和其他目的地',async()=>{
 const file='canvas/paint/reader.html?v=video-507';
 for(const scene of ['coffee2','book'])for(const dest of ['first','unity','wings-rush','wings-course','wings-pollen']){
  const {scope,frame,send,e}=sagaRoute(file,scene,'mook');
  send('wheel');send(dest,{scene:'4'});send(dest,{server:2});send(dest,{account:'2'});
  send(dest,{},{source:{}});assert.equal(scope.frame(),frame);
  send(dest);assert.equal(e.requests.length,1);
  e.requests[0].resolve({profile:{...scope.saved(),scene}});await flush();
  assert.equal(scope.frame()?.src,'canvas/sports/index.html?v=video-698#'+dest);
 }
 for(const [src,scene] of [[file,'coffee'],[file+'#diy','book'],[file+'old','coffee2']]){
  const {scope,frame,send}=sagaRoute(src,scene,'mook');
  send('wings-rush');assert.equal(scope.frame(),frame);
 }
});

test('妞妞小庄 · 密使体验导航只接受当前房间的兔子挑战框',async()=>{
 const file='canvas/yinwei/expedition.html?view=rabbit';
 for(const [src,scene] of [[file,'ranch'],[file+'old','5'],[file,'5']]){
  const {scope,frame,send,e}=sagaRoute(src,scene,'pastureRabbit');
  send('envoy',{server:1});send('envoy',{account:'999'});send('envoy',{scene:'1'});send('tower');send('envoy',{},{source:{}});
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  send('envoy');
  if(src!==file||scene!=='5'){assert.equal(scope.frame(),frame);continue;}
  e.requests[0].resolve({profile:{...scope.saved(),scene}});await flush();
  assert.match(scope.frame()?.src,/^canvas\/envoy\/index\.html\?v=video-\d+$/);
 }
});

test('寻找爱心宝宝 · 仅从当前目录或本层战报查看猪比特求助',async()=>{
 for(const [src,scene] of [[archiveSrc,'book'],['canvas/yinwei/tower.html?target=1000','tower1F']]){
  const {e,scope,frame,send}=sagaRoute(src,scene,'cupid');
  if(src===archiveSrc){
   const target={account:e.serverProfile.account,server:3,scene};
   const story=patch=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
    origin:e.ctx.location.origin,source:frame.contentWindow,data:{type:'box-world:news-cupid',target,...patch}}));
   story({issue:'29'});story({match:'rush'});story({target:{...target,server:2}});
   assert.equal(e.requests.length,0);story({});
  }else{
   send('farm');send('progress',{account:'2'});send('progress',{scene:'1'});send('progress',{},{source:{}});
   assert.equal(e.requests.length,0);send('progress');
  }
  assert.equal(e.requests.length,1);e.requests[0].resolve({profile:{...scope.saved(),scene}});await flush();
  assert.match(scope.frame()?.src,/^canvas\/cupid\/index\.html\?v=video-\d+$/);
 }
 const wrong=sagaRoute('canvas/yinwei/tower.html?target=1005','tower1F','cupid');
 wrong.send('progress');assert.equal(wrong.scope.frame(),wrong.frame);
});

test('试炼勋章 · 从守关或探险战报回荣誉墙，核对当前副本、层数、身份和站台',async()=>{
 for(const [file,scene] of [['tower.html?target=1004','tower1F'],['tower.html?target=1044','tower9F'],
  ['expedition.html?area=1','boxSchool'],['expedition.html?area=14','jurassicForest']]){
  const {e,scope,frame,send}=sagaRoute('canvas/yinwei/'+file,scene,'trial-wall');
  send('tower');send('trial',{account:'1'});send('trial',{server:2});send('trial',{scene:'1'});send('trial',{},{source:{}});
  assert.equal(e.requests.length,0);assert.equal(scope.frame(),frame);
  send('trial');assert.equal(e.requests.length,1);
  e.requests[0].resolve({profile:{...scope.saved(),scene}});await flush();
  assert.match(scope.frame()?.src,/^canvas\/medals\/index\.html\?v=video-\d+#trial$/);
 }
 for(const [file,scene] of [['tower.html?target=1000','tower1F'],['tower.html?target=1004','tower2F'],
  ['expedition.html?area=9','boxSchool'],['expedition.html?area=15','jurassicForest']]){
  const {e,scope,frame,send}=sagaRoute('canvas/yinwei/'+file,scene,'trial-wall');
  send('trial');assert.equal(e.requests.length,0);assert.equal(scope.frame(),frame);
 }
});

test('武器勋章 · 荣誉墙与武器配方双向打开，忽略异服、未知和旧窗口消息',async()=>{
 const wall='canvas/medals/index.html?v=video-800#weapon',bag='canvas/yinwei/kunta.html?view=bag#weapon-broom';
 for(const [from,rule,key,to] of [[wall,'medals','weapon-broom',bag],[bag,'weapon-wall','weapon',wall]]){
  const {scope,e,send,frame}=sagaRoute(from,'tower1F',rule);
  send('weapon-61020000');send(key,{account:'234'});send(key,{server:1});send(key,{scene:'1'});send(key,{},{source:{}});
  assert.equal(e.requests.length,0);assert.equal(scope.frame(),frame);
  send(key);assert.equal(e.requests.length,1);e.requests[0].resolve({profile:{...scope.saved(),scene:'tower1F'}});await flush();
  assert.equal(scope.frame()?.src,to);
 }
});

test('面具勋章 · 从战报前往，核对本人、站台、旧窗口和已收录的守将、塔层及副本',async()=>{
 for(const [file,scene] of [['tower.html?target=1004','tower1F'],['tower.html?target=1044','tower9F'],
  ['expedition.html?area=1','boxSchool'],['expedition.html?area=10','deepSea'],['expedition.html?area=7&depth=1','gravelDesert'],
  ['expedition.html?area=2301','6'],['expedition.html?area=2303','termitarium'],['expedition.html?area=2302','pyramid']]){
  const {e,scope,frame,send}=sagaRoute('canvas/yinwei/'+file,scene,'mask-wall');
  send('trial');send('mask',{account:'1'});send('mask',{server:2});send('mask',{scene:'1'});send('mask',{},{source:{}});
  assert.equal(e.requests.length,0);assert.equal(scope.frame(),frame);
  send('mask');assert.equal(e.requests.length,1);
  e.requests[0].resolve({profile:{...scope.saved(),scene}});await flush();
  assert.match(scope.frame()?.src,/^canvas\/medals\/index\.html\?v=video-\d+#mask$/);
 }
 for(const [file,scene] of [['tower.html?target=1000','tower1F'],['tower.html?target=1004','tower2F'],
  ['expedition.html?area=9','boxSchool'],['expedition.html?area=2','illusionSwamp'],['expedition.html?area=2302','6']]){
  const {e,scope,frame,send}=sagaRoute('canvas/yinwei/'+file,scene,'mask-wall');
  send('mask');assert.equal(e.requests.length,0);assert.equal(scope.frame(),frame);
 }
});

test('使命之塔 · 新窗口实际打开才收起上一场的升级提醒，等待入场或取消时保留',async()=>{
 const e=setup({scene:'tower1F'}),scope=yinweiScene(e,{ready:true});
 e.ctx.BoxScenes.load('tower1F');e.ctx.BoxOnline.room.scene='tower1F';
 let count=0;
 e.ctx.BoxSocial={dismissTowerLevel(){count++;},close(){}};
 const opening=()=>e.ctx.BoxGame.openYinweiFrame('canvas/yinwei/tower.html?target=1004','挑战守卫','tower1F');
 const old=opening();
 assert.equal(e.requests.length,1);assert.equal(count,0);
 const latest=opening();assert.equal(await old,false);assert.equal(count,0);
 e.requests[0].resolve({profile:{...scope.saved(),scene:'tower1F'}});await flush();
 assert.equal(scope.frame(),null);assert.equal(count,0);
 e.requests[1].resolve({profile:{...scope.saved(),scene:'tower1F'}});
 assert.equal(await latest,true);assert.equal(count,1);
 assert.equal(scope.frame()?.src,'canvas/yinwei/tower.html?target=1004');
});

test('巨坑之谜 · 依本人当前证词引到对应场景入口，异站、错页和上一份证词不触发',()=>{
 const file='canvas/crater/index.html?v=video-490#book';
 for(const [scene,spot,step,name] of [['4','townHall',0,'mayor'],['townHall','mayor',0,'mayor'],
   ['3','lu88West',1,'louis'],['4','quay',2,'spinach'],['matou','pierSpinach',2,'spinach']]){
  const {e,scope,frame,send}=sagaRoute(file,scene,'crater');
  const base=e.ctx.BoxAPI.getProfile();
  e.ctx.BoxAPI.getProfile=()=>({...base,summerStories:{crater:{step}}});
  let n=0;const node=e.node('#'+spot);node.hidden=false;node.click=()=>n++;
  send('reward');send(step===2?'louis':'spinach');send(name,{server:1});send(name,{account:'guest'});
  send(name,{scene:'1'});send(name,{},{source:{}});assert.equal(scope.frame(),frame);assert.equal(n,0);
  send(name);send(name);assert.equal(n,1);assert.equal(e.requests.length,0);
 }
 const old=sagaRoute(file+'2','4','crater');old.send('mayor');assert.equal(old.scope.frame(),old.frame);
});

test('巨坑之谜 · 集齐证词才可从结尾前往两处救岛野怪',()=>{
 for(const [scene,id] of [['gravelDesert',2401],['illusionSwamp',2402]]){
  const {e,scope,frame,send}=sagaRoute('canvas/crater/index.html?v=video-490#book',scene,'crater');
  const base=e.ctx.BoxAPI.getProfile();let step=2;
  e.ctx.BoxAPI.getProfile=()=>({...base,summerStories:{crater:{step}}});
  e.ctx.BoxScenes.scenes[scene]={ops:[{expedition:id}]};
  send(scene);step=3;send('midao');send(scene,{server:1});send(scene,{account:'guest'});
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  send(scene);send(scene);assert.notEqual(scope.frame(),frame);
  assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
 }
});

test('拯救恐龙岛 · 顶部礼包旁和海滩同一手册，指路限两处野怪、道场行囊和密道',async()=>{
 const url='crater-rescue/index.html?v=video-491';
 for(const spot of ['tbRescue','craterSite']){
  const {e,confirm}=toolbarGame('beach');
  if(spot==='tbRescue')e.node('#tbRescue').onclick();
  else e.ctx.onSceneHotspot(spot,'拯救恐龙岛',{scene:'beach'});
  await confirm('beach',url);
 }
 for(const [dest,scene,to,id] of [
  ['gravelDesert','gravelDesert','expedition.html?area=2401',2401],
  ['illusionSwamp','illusionSwamp','expedition.html?area=2402',2402],
  ['pack','meditationRoom','training.html?view=pack',null]
 ]){
  const {e,send,scope,frame}=sagaRoute('canvas/'+url,scene,'crater-rescue');
  if(id)e.ctx.BoxScenes.scenes[scene]={ops:[{expedition:id}]};
  send('beach');send('draw');send('dada');send(dest,{server:1});send(dest,{account:'other'});
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  send(dest);send(dest);assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
  e.requests[0].resolve({profile:{...scope.saved(),scene}});await flush();
  assert.equal(scope.frame()?.src,'canvas/yinwei/'+to);
 }
 const wrong=sagaRoute('canvas/crater/index.html?v=video-490#book','beach','crater-rescue');
 wrong.send('pack');assert.equal(wrong.scope.frame(),wrong.frame);
});

test('密使月礼包 · 车站地标打开十一月，体验券分月定位，密使页只能定位当前盒号已持有的套装',async()=>{
 const base='envoy/index.html?v=video-697';
 const station=toolbarGame('1');station.e.ctx.onSceneHotspot('stationWitch','十一月、十二月和一月密使礼包',{scene:'1'});
 await station.confirm('1',base+'#witch');
 for(const [action,id,title] of [['witch','10271','女巫套装'],['cherub','10355','爱神之子'],['snow']]){
  const gift=base+'#'+action;
  const pass=sagaRoute('canvas/station-trial/index.html?v=video-697','1','stationTrial');
  pass.send(action,{server:1});assert.equal(pass.scope.frame(),pass.frame);
  pass.send(action);assert.equal(pass.e.requests[0].path,'/api/session');
  pass.e.requests[0].resolve({profile:{...pass.scope.saved(),scene:'1'}});await flush();
  assert.equal(pass.scope.frame()?.src,'canvas/'+gift);
  if(action==='snow'){
   const fromCar=sagaRoute('canvas/'+gift,'1','envoy');
   fromCar.send('stationTrial',{account:'other'});assert.equal(fromCar.scope.frame(),fromCar.frame);
   fromCar.send('stationTrial');assert.equal(fromCar.e.requests[0].path,'/api/session');
   const fromEast=sagaRoute('canvas/'+base,'4','envoy');fromEast.send('snow');
   assert.equal(fromEast.e.ctx.BoxScenes.current,'1');assert.equal(fromEast.e.requests.length,0);
   fromEast.e.ctx.BoxOnline.room.scene='1';fromEast.scope.signal();
   assert.equal(fromEast.e.requests[0].path,'/api/session');
   fromEast.e.requests[0].resolve({profile:{...fromEast.scope.saved(),scene:'1'}});await flush();
   assert.equal(fromEast.scope.frame()?.src,'canvas/'+gift);
   const wrong=sagaRoute('canvas/'+gift,'4','envoy');wrong.send('snow');assert.equal(wrong.scope.frame(),wrong.frame);
   continue;
  }
  for(const page of [gift,base]){
   const {e,frame,scope,send}=sagaRoute('canvas/'+page,'1','envoy');
   const before=e.ctx.BoxAPI.getProfile(),seen=[];
   e.node('#backpack').click=()=>seen.push('open');
   e.ctx.BoxInventory={locateHat(ids){seen.push(...ids);}};
   send(id);assert.equal(scope.frame(),frame);
   e.ctx.BoxAPI.getProfile=()=>({...before,inventory:{caps:[[id,title]]}});
   send(id,{server:1});send(id,{account:'other'});send(id,{scene:'4'});send(id,{},{source:{}});
   assert.deepEqual(seen,[]);assert.equal(scope.frame(),frame);
   send(id);await flush();assert.deepEqual(seen,['open',id]);
  }
  const stale=sagaRoute('canvas/'+gift,'4','envoy');stale.send(action);assert.equal(stale.scope.frame(),stale.frame);
 }
});

test('闭幕纪念 · 只从本人当前分榜引路到广场或地瓜，家具未领取时不能打开仓库',async()=>{
  const file='canvas/sports/index.html?v=video-698';
  for(const [scene,spot] of [['4','square'],['square','yambean']]){
    const {e,scope,frame,send}=sagaRoute(file+'#wings',scene,'sports');
    let clicks=0;const node=e.node('#'+spot);node.hidden=false;node.click=()=>clicks++;
    send('sportsGala',{account:'other'});send('sportsGala',{server:9});send('sportsGala',{scene:'1'});
    send('sportsDecor');send('unpack');assert.equal(scope.frame(),frame);assert.equal(clicks,0);
    send('sportsGala');send('sportsGala');assert.equal(clicks,1);assert.equal(e.requests.length,0);
  }
  const {scope,send,e}=sagaRoute(file+'#board','1','sports');
  send('sportsStory');assert.equal(e.requests.length,1);
  e.requests[0].resolve({profile:{...scope.saved(),scene:'1'}});await flush();
  assert.equal(scope.frame()?.src,'canvas/summer/index.html?v=video-305#book');
  for(const url of [file+'#spiritRoom',file+'#fake','canvas/gala/index.html?v=video-596']){
    const {e,frame,scope,send}=sagaRoute(url,'1','sports'),base=e.ctx.BoxAPI.getProfile();
    let count=0;e.ctx.BoxHome={galaVisit:()=>count++};
    send('sportsDecor');assert.equal(count,0);assert.equal(scope.frame(),frame);
    e.ctx.BoxAPI.getProfile=()=>({...base,summerStories:{gala:{step:1}}});
    send('sportsDecor');send('sportsDecor');assert.equal(count,url.endsWith('#spiritRoom')?1:0);
  }
});

test('画室奥运奖品 · 只定位本人已有创意小画家，不能传任意盒帽或把春日帽当成特等奖',async()=>{
  const {e,scope,frame}=sagaRoute('canvas/paint/index.html?v=video-774#gallery','paintingRoom','doodle');
  const send=(hat,extra={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
    origin:e.ctx.location.origin,source:frame.contentWindow,data:{type:'box-world:artist-cap',account:e.serverProfile.account,server:3,hat,...extra}}));
  let found;e.ctx.BoxInventory.locateHat=ids=>found=Array.from(ids);
  e.node('#backpack').click=()=>e.node('#backpack').onclick();
  const adopt=(id,revision)=>e.adopt({...e.serverProfile,revision,inventory:{...e.serverProfile.inventory,caps:[[id,'画家帽']]}});
  adopt('springArtist',8);send('olympicArtist');await flush();assert.equal(scope.frame(),frame);
  adopt('olympicArtist',9);send('olympicArtist',{account:'other'});send('olympicArtist',{server:1});send('10035');send();
  await flush();assert.equal(scope.frame(),frame);assert.equal(found,undefined);
  send('olympicArtist');await flush();assert.deepEqual(found,['olympicArtist']);assert.equal(scope.frame(),null);
  assert.equal(e.requests.length,0);
});

test('蚂蚁商城 · 试戴限在白蚁窝的本人背包，识别旧冰冰凉编号，禁止代穿未购商品',async()=>{
 for(const id of ['10236','10238','10240','10246','10252','10259','10263','10264','10268','10270','10269','10353','10243','10245','10244','10162','ice','10160','10161','10211','10056','10013','10006','10149','10210','10209','10212','10208','10168','10065','10052','10049','10219','10016','10091','10090','10089','10088','10087','diaochan','zhenji','liubei','zhugeliang','simayi','xiahouyuan','zhoutai','10163','huangzhong','10083','taishici','10105']){
  const {e,scope,frame,send}=sagaRoute('canvas/island/index.html#shop','termitarium','ant-hat');
  const seen=[];e.node('#backpack').click=()=>seen.push('open');e.ctx.BoxInventory.locateHat=ids=>seen.push(...ids);
  send(id);assert.equal(scope.frame(),frame);
  e.adopt({...e.serverProfile,revision:4,inventory:{...e.serverProfile.inventory,caps:[[id==='ice'?'10159':id,'测试帽']]}});
  send(id,{server:1});send(id,{account:'other'});send(id,{scene:'mall'});send(id==='10163'?'10083':'10163');send('10159');send('10213');
  assert.equal(scope.frame(),frame);assert.deepEqual(seen,[]);
  send(id);await flush();assert.deepEqual(seen,id==='ice'?['open','ice','10159']:['open',id]);
  assert.equal(e.requests.length,0);
 }
});

test('公主魔法棒 · 只从本人白蚁窝柜台定位已有魔法棒，不能替人施法',async()=>{
 for(const [src,valid] of [['canvas/island/index.html#shop',true],['canvas/pond/index.html?v=video-307#book',false]]){
  const {e,scope,frame,send}=sagaRoute(src,'termitarium','ant-wand'),seen=[];
  e.node('#backpack').click=()=>seen.push('open');e.ctx.BoxInventory.locateItem=id=>seen.push(id);
  const id='princessWand';send(id);assert.equal(scope.frame(),frame);
  const stock=count=>e.adopt({...e.serverProfile,revision:5+count,inventory:{...e.serverProfile.inventory,items:[['公主魔法棒',id,3,count]]}});
  stock(0);send(id);stock(1);send(id,{server:1});send(id,{account:'other'});send(id,{scene:'mall'});send('16046');send('waterball');
  assert.equal(scope.frame(),frame);assert.deepEqual(seen,[]);
  send(id);await flush();assert.deepEqual(seen,valid?['open',id]:[]);
  assert.equal(e.requests.length,0);
 }
});

test('酷酷王子 · 白蚁窝只引导到自家农场的种子页，端午任务完成后仍可直达礼包',async()=>{
 for(const gift of [false,true]){
  const file=gift?'canvas/duanwu/index.html?v=video-398#book':'canvas/island/index.html#shop';
  const {e,scope,frame,send}=sagaRoute(file,gift?'5':'termitarium',gift?'duanwu':'ant-prince'),w=e.ctx;
  if(gift){const base=w.BoxAPI.getProfile();w.BoxAPI.getProfile=()=>({...base,summerStories:{duanwu:{step:7}}});}
  let door;const opened=[],key=gift?'prince':'seeds';
  w.BoxFarm={active:true,visible:false,refresh:async()=>true,showPrince:tab=>opened.push(tab),close(){},sceneChanged(){}};
  w.BoxSocial={close(){},goHome:opt=>{door=opt;}};
  w.BoxOnline.ensureSceneProfile=async()=>{};
  send(key,{server:2});send(key,{account:'other'});send(key,{},{source:{}});send('claim');send('gift');
  assert.equal(scope.frame(),frame);assert.equal(door,undefined);
  send(key);assert.equal(scope.frame(),null);assert.equal(door.scene,'farm');
  await door.onReady();assert.equal(opened.length,0);
  w.BoxScenes.scenes.farm={};w.BoxScenes.load('farm');w.BoxOnline.room.scene='farm';
  await door.onReady();assert.deepEqual(opened,[gift?'gift':'seeds']);assert.equal(e.requests.length,0);
 }
 for(const [src,room] of [['canvas/island/index.html#shop','7'],['canvas/duanwu/index.html#book','termitarium']]){
  const other=sagaRoute(src,room,'ant-prince');other.send('seeds');assert.equal(other.scope.frame(),other.frame);
 }
});

test('柠檬娃娃 · 书屋和咖啡馆按本人当前房间、礼物页面和背包定位，不从话题泡泡页越过领取',async()=>{
 const src=source.match(/canvas\/lemon-hats\/index\.html\?v=video-\d+/)[0];
 for(const room of ['book','coffee2','square']){
  const {e,scope,frame}=sagaRoute(src,room,'gift');
  let seen;e.ctx.BoxInventory.locateHat=ids=>seen=Array.from(ids);
  e.node('#backpack').click=()=>e.node('#backpack').onclick();
  const send=(extra={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
   origin:e.ctx.location.origin,source:frame.contentWindow,data:{type:'box-world:lemon-bag',account:e.serverProfile.account,
    scene:room,server:3,item:'10374',...extra}}));
  send();await flush();assert.equal(scope.frame(),frame);
  e.adopt({...e.serverProfile,revision:9,inventory:{...e.serverProfile.inventory,caps:[['10374','菠菜的盒帽'],['10035','别的帽子']]}});
  for(const change of [{scene:'4'},{account:'another'},{server:20},{item:'10035'},{item:'10369'}])send(change);
  frame.setAttribute('src','canvas/topic/index.html');send();await flush();
  assert.equal(scope.frame(),frame);assert.equal(seen,undefined);
  frame.setAttribute('src',src);send();await flush();
  if(room==='square'){assert.equal(scope.frame(),frame);assert.equal(seen,undefined);}
  else{assert.equal(scope.frame(),null);assert.deepEqual(seen,['10374']);}
 }
});

test('挑战好友 · 切磋战报、我的战绩、勋章、组合回到好友名单，不代发挑战或领奖',async()=>{
 const page=source.match(/canvas\/achievements\/index\.html\?v=video-\d+/)[0]+'#friends';
 const wall=source.match(/canvas\/medals\/index\.html\?v=video-\d+/)[0]+'#challenge';
 const spar='canvas/yinwei/sparring.html?tab=friends',book='canvas/yinwei/records.html';
 const wings='canvas/sports/index.html';
 for(const [src,rule,dest,to] of [
  [page,'achievements','friend-spar',spar],[page,'achievements','challenge',wall],
  [wall,'medals','friend-collect',page],[wall,'medals','friend-spar',spar],
  [page+'2','achievements','challenge2',wall+'2'],[page,'achievements','challenge2',wall+'2'],
  [wall+'2','medals','friend-collect2',page+'2'],[wall,'medals','friend-collect2',page+'2'],
  [page+'2','achievements','friend-spar',spar],[wall+'2','medals','friend-spar',spar],
  [page+'2','achievements','pack','canvas/yinwei/training.html?view=pack'],
  [page+'2','achievements','equipment','canvas/yinwei/kunta.html?view=bag'],
  [page+'3','achievements','challenge3',wall+'3'],[page+'2','achievements','challenge3',wall+'3'],
  [wall+'3','medals','friend-collect3',page+'3'],[wall,'medals','friend-collect3',page+'3'],
  [page+'3','achievements','friend-spar',spar],[wall+'3','medals','friend-spar',spar],
  [page+'3','achievements','pack','canvas/yinwei/training.html?view=pack'],
  [page+'4','achievements','challenge4',wall+'4'],[page,'achievements','challenge4',wall+'4'],
  [wall+'4','medals','friend-collect4',page+'4'],[wall,'medals','friend-collect4',page+'4'],
  [page+'4','achievements','friend-spar',spar],[wall+'4','medals','friend-spar',spar],
  [spar,'challenge-wall','challenge',wall],[book,'challenge-wall','challenge',wall],
  ['canvas/yinwei/sparring.html?target=1234567','challenge-wall','challenge',wall]
 ]){
  const {e,send,frame,scope}=sagaRoute(src,'meditationRoom',rule);
  send('collect');send('auto-spar');send(dest,{account:'wrong'});send(dest,{server:22});send(dest,{scene:'1'});
  frame.setAttribute('src',wings);send(dest);frame.setAttribute('src',src);
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  send(dest);send(dest);assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
  e.requests[0].resolve({profile:{...scope.saved(),scene:'meditationRoom'}});await flush();
  assert.equal(scope.frame()?.src,to);
 }
 const lost=sagaRoute(spar,'meditationRoom','challenge-wall');
 lost.send('challenge');lost.e.ctx.BoxOnline.ready=false;lost.e.requests[0].resolve({profile:lost.scope.saved()});await flush();
 assert.notEqual(lost.scope.frame()?.src,wall);
 const e=setup(),p=e.ctx.BoxGame.profile,name=e.node('#move .name');
 for(let n=1;n<=17;n++){
  const id='challenge-friend-'+n;
  e.adopt({...p,medal:id,inventory:{...p.inventory,medals:[]}});assert.equal(name.dataset.medal,undefined);
  e.adopt({...p,medal:id,inventory:{...p.inventory,medals:[id]}});assert.equal(name.dataset.medal,n<=16?id:undefined);
 }
});

test('成就达人 · 只从本人组合页定位已持有的大手巴掌，不代用药或代领',async()=>{
 const base=source.match(/canvas\/achievements\/index\.html\?v=video-\d+/)[0],id='local:big-palm';
 for(const suffix of ['#friends3','#friends2','','#award']){
  const {e,scope,frame,send}=sagaRoute(base+suffix,'meditationRoom','achievements'),seen=[];
  e.node('#backpack').click=()=>seen.push('open');e.ctx.BoxInventory.locateItem=value=>seen.push(value);
  send(id);assert.equal(scope.frame(),frame);
  e.adopt({...e.serverProfile,revision:6,inventory:{...e.serverProfile.inventory,items:[['大手巴掌',id,3]]}});
  send(id,{server:1});send(id,{account:'other'});send(id,{scene:'mall'});send('60040010');send('collect');
  assert.equal(scope.frame(),frame);assert.deepEqual(seen,[]);
  send(id);await flush();assert.deepEqual(seen,suffix==='#award'?[]:['open',id]);
  assert.equal(e.requests.length,0);
 }
});
test('成就达人 · 只从本人组合页定位实际持有的隐卫战甲，未持有或错栏不得代穿',async()=>{
 const base=source.match(/canvas\/achievements\/index\.html\?v=video-\d+/)[0];
 for(const [hash,id] of [['#friends4','10373'],['',10373],['#friends3','10373'],['#friends5',10373]]){
  const {e,scope,frame,send}=sagaRoute(base+hash,'meditationRoom','achievements'),seen=[];
  e.node('#backpack').click=()=>seen.push('open');e.ctx.BoxInventory.locateHat=ids=>seen.push(...ids);
  const inventory={...e.serverProfile.inventory,caps:[['10372','英雄套装']],items:[['隐卫战甲',id,3]],transports:[[id,'隐卫战甲']]};
  e.adopt({...e.serverProfile,revision:4,inventory});send('10373');assert.equal(scope.frame(),frame);
  e.adopt({...e.serverProfile,revision:5,inventory:{...inventory,caps:[[id,'隐卫战甲',0,'Infinity']]}});
  send('10372');send('10373',{account:'other'});send('10373',{server:2});send('10373',{scene:'mall'});
  send('auto-equip');assert.equal(scope.frame(),frame);assert.deepEqual(seen,[]);
  send('10373');await flush();assert.deepEqual(seen,hash==='#friends5'?[]:['open','10373']);
  assert.equal(e.requests.length,0);
 }
});
test('成就达人 · 右上角进入本场活动，试炼只接受本人所在页选中的十四处，不越过穿戴和乘船',async()=>{
 const page=source.match(/canvas\/achievements\/index\.html\?v=video-\d+/)[0];
 const opened=toolbarGame('1');opened.e.node('#tbAchievement').onclick();
 await opened.confirm('1',page.slice(7));
 const hubs=['','boxSchool','illusionSwamp','illusionSwamp','gravelDesert','boxSchool','deepSea',
  'gravelDesert','jurassicForest','blackHole','deepSea','illusionSwamp','gravelDesert','deepSea','jurassicForest'];
 for(let id=1;id<hubs.length;id++){
  const scene=hubs[id],dest='trial-area-'+id,{e,send,frame,scope}=sagaRoute(page,scene,'achievements');
  e.ctx.BoxScenes.scenes[scene]={ops:[{expedition:id}]};
  for(const loc of ['trial-tower-1','trial-area-15','trial-area-01','2301','10372','automatic'])send(loc);
  send(dest,{account:'wrong'});send(dest,{server:2});send(dest,{scene:'5'});
  frame.setAttribute('src','canvas/topic/index.html');send(dest);frame.setAttribute('src',page);
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  send(dest);send(dest);assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
  e.requests[0].resolve({profile:{...scope.saved(),scene}});await flush();
  assert.equal(scope.frame()?.src,'canvas/yinwei/expedition.html?area='+id);
 }
 for(const id of [6,8,9,10,13,14]){
  const {e,send}=sagaRoute(page,'1','achievements');
  send('trial-area-'+id);await flush();
  assert.equal(e.requests.length,0);assert.equal(e.ctx.BoxScenes.current,'1');
 }
});
test('成就达人 · 荣誉墙和隐卫背包分别打开，已持有英雄套装才可以定位',async()=>{
 const page=source.match(/canvas\/achievements\/index\.html\?v=video-\d+/)[0];
 for(const destination of ['trial','equipment']){
  const {e,send,scope}=sagaRoute(page,'1','achievements');
  send(destination);assert.equal(e.requests[0].path,'/api/session');
  e.requests[0].resolve({profile:{...scope.saved(),scene:'1'}});await flush();
  if(destination==='trial')assert.match(scope.frame()?.src,/^canvas\/medals\/index\.html\?v=video-\d+#trial$/);
  else assert.equal(scope.frame()?.src,'canvas/yinwei/kunta.html?view=bag');
 }
 const {e,scope,frame,send}=sagaRoute(page,'1','achievements');
 let found;e.ctx.BoxInventory.locateHat=ids=>found=Array.from(ids);
 e.node('#backpack').click=()=>e.node('#backpack').onclick();
 send('10372');await flush();assert.equal(scope.frame(),frame);
 e.adopt({...e.serverProfile,revision:3,inventory:{...e.serverProfile.inventory,caps:[['10372','英雄套装']]}});
 send('10373');send('10372',{account:'wrong'});await flush();assert.equal(found,undefined);
 send('10372');await flush();assert.deepEqual(found,['10372']);assert.equal(scope.frame(),null);
});

test('暑期活跃星 · 只认当前集星页和本人，前往挑战只开车库面板，不代开赛或试戴别的帽子',async()=>{
 const page=source.match(/canvas\/summer-stars\/index\.html\?v=video-\d+/)[0];
 const home=source.match(/canvas\/achievements\/index\.html\?v=video-\d+/)[0];
 for(const room of ['garage','farm']){
  const {e,confirm}=toolbarGame(room),button=e.node('#tbAchievement');
  const me=e.ctx.BoxAPI.getProfile();
  e.adopt({...me,scene:room,visitOwner:me.account,revision:me.revision+1});
  assert.equal(button.textContent,'活跃星');assert.equal(button.dataset.room,room);
  button.onclick();await confirm(room,page.slice(7)+(room==='farm'?'#farm':''));
 }
 for(const from of [page,page+'#farm',home]){
  const {e,send,scope,frame}=sagaRoute(from,'1','summerStars');
  let door;e.ctx.BoxSocial={close(){},goHome:opt=>{door=opt;}};
  send('garden',{account:'other'});send('garden',{server:20});send('garden',{},{source:{}});
  assert.equal(door,undefined);assert.equal(scope.frame(),frame);
  send('garden');
  assert.equal(scope.frame(),from===page?null:frame);
  assert.equal(door?.scene,from===page?'farm':undefined);assert.equal(e.requests.length,0);
 }
 {
  const {e,send,scope}=sagaRoute(home,'1','achievements');
  send('summer');assert.equal(e.requests[0].path,'/api/session');
  e.requests[0].resolve({profile:{...scope.saved(),scene:'1'}});await flush();
  assert.equal(scope.frame()?.src,page);assert.equal(e.requests.length,1);
 }
 for(const from of [page,home]){
  const {e,send,scope,frame}=sagaRoute(from,'1','summerStars'),w=e.ctx;
  let door,opened=0;
  w.BoxGarageGrowth={openChallenge:()=>opened++,setOwner(){},close(){}};
  w.BoxSocial={close(){},goHome:opt=>{door=opt;}};
  w.BoxOnline.ensureSceneProfile=async()=>{};
  for(const goal of ['claim','training','10371','10372','tower','delivery','course'])send(goal);
  send('race',{server:20});send('race',{account:'other'});send('race',{},{source:{}});
  assert.equal(scope.frame(),frame);assert.equal(door,undefined);
  send('race');
  if(from===home){assert.equal(scope.frame(),frame);assert.equal(door,undefined);continue;}
  assert.equal(scope.frame(),null);assert.equal(door.scene,'garage');
  await door.onReady();assert.equal(opened,0);
  w.BoxScenes.scenes.garage={};w.BoxScenes.load('garage');w.BoxOnline.room.scene='garage';
  await door.onReady();assert.equal(opened,1);assert.equal(e.requests.length,0);
 }
 const {e,send,scope}=sagaRoute(page,'1','summerStars');
 let seen;e.ctx.BoxInventory.locateHat=ids=>seen=Array.from(ids);
 e.node('#backpack').click=()=>e.node('#backpack').onclick();
 e.adopt({...e.serverProfile,revision:3,inventory:{...e.serverProfile.inventory,caps:[['10371','活跃星套装']]}});
 send('10372');send('10371',{server:1});await flush();assert.equal(seen,undefined);
 send('10371');await flush();assert.deepEqual(seen,['10371']);assert.equal(scope.frame(),null);
});

test('暑期蛋 · 只有自己的小屋和当前领取页能开孵化箱，导航不代领或孵化',async()=>{
 const url=source.match(/canvas\/summer-pets\/index\.html\?v=video-\d+/)[0];
 const {e,confirm}=toolbarGame('spiritRoom');
 let owner='other';
 e.ctx.BoxSocial={close(){},ownerForScene:()=>owner};
 e.ctx.BoxGame.openActivity('summerEgg','冰冰小不点');assert.equal(e.requests.length,0);
 owner=e.serverProfile.account;
 e.ctx.BoxGame.openActivity('summerEgg','冰冰小不点');await confirm('spiritRoom',url.slice(7));
 for(const dest of ['eggs','storage','album','starter']){
  const {e,scope,frame,send}=sagaRoute(url,'spiritRoom','summerEgg'),w=e.ctx,calls=[];
  let room='other';
  w.BoxSocial={close(){},ownerForScene:()=>room};
  w.BoxCompanions={close(){},openIncubator:(load,id)=>calls.push(['eggs',load,id]),
   openAlbum:id=>calls.push(['album',id]),openSpirits:()=>calls.push(['starter']),openTreasuryStorage:()=>calls.push(['storage'])};
  send(dest);room=e.serverProfile.account;
  send(dest,{server:1});send(dest,{account:'other'});send(dest,{},{source:{}});send(dest,{},{origin:'https://other.test'});
  for(const bad of ['hatch','claim','frostDrop','instantHatch','buyEgg'])send(bad);
  frame.setAttribute('src',url+'#other');send(dest);frame.setAttribute('src',url);
  assert.equal(scope.frame(),frame);assert.deepEqual(calls,[]);
  send(dest);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
  assert.deepEqual(calls,[dest==='eggs'?['eggs',true,'frostDrop']:dest==='album'?['album','frostDrop']:[dest]]);
 }
});

test('吉祥仙境 · 院内按钮只认本人，回家延迟中切场不再弹出，星星册可以往返',async()=>{
 const url=source.match(/canvas\/summer-pets\/paradise\.html\?v=video-\d+/)[0];
 const stars=source.match(/canvas\/summer-stars\/index\.html\?v=video-\d+/)[0];
 for(const exit of [true,false]){
  const {e,confirm}=toolbarGame('home'),w=e.ctx,button=e.node('#tbAchievement');
  let resolve;const wait=new Promise(r=>{resolve=r;});
  w.BoxYard={close(){},afterEntry:()=>wait};
  w.BoxSocial={close(){},ownerForScene:()=>e.serverProfile.account};
  const p=w.BoxAPI.getProfile();
  e.adopt({...p,scene:'home',visitOwner:p.account,revision:p.revision+1});
  assert.equal(button.textContent,'吉祥仙境');assert.equal(button.dataset.room,'home');
  button.onclick();await flush();assert.equal(e.requests.length,0);
  if(exit){w.BoxScenes.scenes['1']={};w.BoxScenes.load('1');}
  resolve();await flush();
  if(exit)assert.equal(e.requests.length,0);else await confirm('home',url.slice(7));
 }
 for(const [from,rule,goal,to] of [[url,'paradise','stars',stars],[stars,'summerStars','paradise',url]]){
  const {e,scope,frame,send}=sagaRoute(from,'home',rule),w=e.ctx;
  let owner='other';w.BoxSocial={close(){},ownerForScene:()=>owner};
  w.BoxOnline.ensureSceneProfile=async()=>{};
  send(goal);owner=e.serverProfile.account;
  send(goal,{account:'someone'});send(goal,{server:2});send(goal,{},{source:{}});
  for(const bad of ['start','collect','cancel','claim','hatch'])send(bad);
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  send(goal);await flush();
  assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
  e.requests[0].resolve({profile:{...scope.saved(),scene:'home',visitOwner:owner}});await flush();
  assert.equal(scope.frame()?.src,to);
 }
});

test('精灵达人榜 · 只从本人院子的仙境指向小屋里的原蛋或萤火虫手电图鉴，不自动孵化',async()=>{
 const url=source.match(/canvas\/summer-pets\/paradise\.html\?v=video-\d+/)[0];
 for(const destination of ['fireflyEgg','fireflyAlbum']){
  const {e,scope,frame}=sagaRoute(url,'home','paradise'),w=e.ctx,seen=[];
  const eggId='earned-firefly-012',target={scene:'home',server:3,account:e.serverProfile.account};
  let door,owner='other';
  w.BoxSocial={close(){},ownerForScene:()=>owner,goHome:options=>door=options};
  w.BoxOnline.ensureSceneProfile=async()=>{};
  w.BoxCompanions={sceneChanged(){},close(){},openAlbum:id=>seen.push(id),openIncubator:(read,focus)=>seen.push([read,focus.eggId])};
  const fire=(props={})=>w.dispatchEvent(new w.CustomEvent('message',{
   origin:w.location.origin,source:frame.contentWindow,data:{type:'box-world:journey-go',rule:'paradise',destination,target,eggId,...props}}));
  fire();owner=target.account;
  fire({target:{...target,server:1}});fire({rule:'summerEgg'});fire({destination:'hatch'});
  if(destination==='fireflyEgg'){fire({eggId:'invalid'});fire({eggId:{id:eggId}});}
  frame.setAttribute('src',url+'#other');fire();frame.setAttribute('src',url);
  assert.equal(scope.frame(),frame);assert.equal(door,undefined);assert.equal(e.requests.length,0);
  fire();assert.equal(scope.frame(),null);assert.equal(door.scene,'spiritRoom');
  await door.onReady();assert.deepEqual(seen,[]);
  w.BoxScenes.scenes.spiritRoom={};w.BoxScenes.load('spiritRoom');w.BoxOnline.room.scene='spiritRoom';
  await door.onReady();assert.deepEqual(seen,[destination==='fireflyEgg'?[true,eggId]:'fireflyTorch']);
  assert.equal(e.requests.length,0);
 }
});

test('战斗达人 · 六处副本场景从星星册到扭蛋机、开备战或返回记录，只导航，不代为付费开战',async()=>{
 const stars=source.match(/canvas\/summer-stars\/index\.html\?v=video-\d+/)[0];
 const machine=source.match(/canvas\/fortune\/index\.html\?v=video-\d+/)[0]+'#summer';
 const fight='canvas/yinwei/expedition.html?view=duoduo';
 for(const [room,from,rule,goal,to] of [
  ['boxSchool',stars,'summerStars','machine',machine],
  ['illusionSwamp',stars+'#battle','summerStars','machine',machine],
  ['gravelDesert',machine,'fortune','duoduo',fight],
  ['deepSea',machine.split('#')[0],'fortune','duoduo',fight],
  ['jurassicForest',fight,'fortune','stars',stars+'#battle'],
  ['blackHole',fight,'fortune','machine',machine]
 ]){
  const {e,scope,frame,send}=sagaRoute(from,room,rule);
  e.ctx.BoxOnline.ensureSceneProfile=async()=>{};
  send(goal,{account:'unknown'});send(goal,{server:1});send(goal,{scene:'1'});send(goal,{},{source:{}});
  for(const bad of ['startDuoduo','collect','spin','victory'])send(bad);
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  send(goal);await flush();assert.equal(e.requests.length,1);
  assert.equal(e.requests[0].path,'/api/session');
  e.requests[0].resolve({profile:{...scope.saved(),scene:room}});await flush();
  assert.equal(scope.frame()?.src,to);assert.equal(e.requests.length,1);
 }
 for(const [from,rule,goal] of [[stars+'#farm','summerStars','machine'],[fight,'fortune','duoduo'],[machine,'fortune','stars']]){
  const {e,scope,frame,send}=sagaRoute(from,'boxSchool',rule);send(goal);await flush();
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
 }
});

test('达人的宝藏 · 只接当前活动页，选择四项均保留入口，返回星星册不代操作',async()=>{
 const book=source.match(/canvas\/summer-stars\/index\.html\?v=video-\d+/)[0];
 const prize=source.match(/canvas\/summer-stars\/treasure\.html\?v=video-\d+#/)[0];
 for(const id of ['goggles','bottles','ties','canes']){
  for(const [from,rule,goal,to] of [[book,'summerStars',id,prize+id],[prize+id,'summerTreasure','stars',book]]){
   const {e,scope,frame,send}=sagaRoute(from,'1',rule);
   e.ctx.BoxOnline.ensureSceneProfile=async()=>{};
   send(goal,{account:'other'});send(goal,{server:1});send(goal,{scene:'farm'});send(goal,{},{source:{}});
   for(const bad of ['claimKey','openGold','__proto__','hatch'])send(bad);
   assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
   send(goal);await flush();assert.equal(e.requests.length,1);
   assert.equal(e.requests[0].path,'/api/session');
   e.requests[0].resolve({profile:{...scope.saved(),scene:'1'}});await flush();
   assert.equal(scope.frame()?.src,to);assert.equal(e.requests.length,1);
  }
 }
});

test('达人的宝藏 · 带上奖蛋编号去自己的小屋，未进房和外来消息不能打开孵化箱',async()=>{
 const url=source.match(/canvas\/summer-stars\/treasure\.html\?v=video-\d+#/)[0]+'ties';
 const {e,scope,frame}=sagaRoute(url,'farm','summerTreasure'),w=e.ctx,seen=[];
 const eggId='summer-gold-1234',target={scene:'farm',server:3,account:e.serverProfile.account};
 let door,owner='someone';
 w.BoxSocial={close(){},ownerForScene:()=>owner,goHome:options=>door=options};
 w.BoxOnline.ensureSceneProfile=async()=>{};
 w.BoxCompanions={sceneChanged(){},close(){},openIncubator:(read,focus)=>seen.push([read,focus.eggId])};
 const fire=(props={})=>w.dispatchEvent(new w.CustomEvent('message',{
  origin:w.location.origin,source:frame.contentWindow,data:{type:'box-world:journey-go',rule:'summerTreasure',destination:'goldEgg',target,eggId,...props}}));
 fire();owner=target.account;
 fire({target:{...target,server:1}});fire({rule:'summerStars'});fire({destination:'hatch'});fire({eggId:{eggId}});fire({eggId:'oops'});
 frame.setAttribute('src',url+'#other');fire();frame.setAttribute('src',url);
 assert.equal(scope.frame(),frame);assert.equal(door,undefined);assert.equal(e.requests.length,0);
 fire();assert.equal(scope.frame(),null);assert.equal(door.scene,'spiritRoom');
 await door.onReady();assert.deepEqual(seen,[]);
 w.BoxScenes.scenes.spiritRoom={};w.BoxScenes.load('spiritRoom');w.BoxOnline.room.scene='spiritRoom';
 await door.onReady();assert.deepEqual(seen,[[true,eggId]]);assert.equal(e.requests.length,0);
});

test('藏宝图 → 孵化箱只从本人小屋的当前地图定位到收据指定的那枚蛋',()=>{
 for(const suffix of ['','#wetland']){
  const path=source.match(/canvas\/treasure\/index\.html\?v=video-\d+/)[0]+suffix;
  const {e,scope,frame}=sagaRoute(path,'spiritRoom'),w=e.ctx,calls=[];
  w.BoxCompanions={close(){},openIncubator:(read,focus)=>calls.push([read,focus.eggId])};
  const {account,server}=e.serverProfile,eggId='test_egg_same_species_02';
  const send=(patch={},opts={})=>w.dispatchEvent(new w.CustomEvent('message',{
   origin:w.location.origin,source:frame.contentWindow,data:{type:'box-world:treasure-exit',account,server,next:'incubator',eggId,...patch},...opts}));
  send({server:99});send({account:'other'});send({eggId:undefined});send({eggId:'seedBaby'});send({eggId:[eggId]});
  send({},{source:{}});send({},{origin:'https://example.com'});
  frame.setAttribute('src',path+'#old');send();frame.setAttribute('src',path);
  e.serverProfile.visitOwner='someone';send();e.serverProfile.visitOwner=account;
  assert.equal(scope.frame(),frame);assert.deepEqual(calls,[]);
  send();assert.equal(scope.frame(),null);assert.deepEqual(calls,[[true,eggId]]);assert.equal(e.requests.length,0);
 }
});

test('精灵寻宝 · 即使同时有第五季试炼场，寻宝收据的分榜仍回到第四季友谊之钻',async()=>{
 for(const suffix of ['','#wetland']){
  const src=source.match(/canvas\/treasure\/index\.html\?v=video-\d+/)[0]+suffix;
  const {e,scope,frame}=sagaRoute(src,'spiritRoom'),w=e.ctx,{account,server}=e.serverProfile;
  w.BoxOnline.ensureSceneProfile=async()=>{};
  w.dispatchEvent(new w.CustomEvent('message',{origin:w.location.origin,source:frame.contentWindow,
    data:{type:'box-world:treasure-exit',account,server,next:'sports'}}));
  await flush();assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
  e.requests[0].resolve({profile:{...scope.saved(),scene:'spiritRoom',visitOwner:account}});await flush();
  assert.match(scope.frame()?.src,/^canvas\/sports\/index\.html\?v=video-\d+#diamonds$/);
  assert.equal(e.requests.length,1);
 }
});

test('五季攻略 · 往期盒报只打开当前玩家的总目录，不代选比赛或领取',async()=>{
 const {e,frame,scope}=sagaRoute(archiveSrc,'book','sports'),w=e.ctx;
 const target={account:e.serverProfile.account,server:3,scene:'book'};
 const emit=(patch={},source=frame.contentWindow)=>w.dispatchEvent(new w.CustomEvent('message',{
   origin:w.location.origin,source,data:{type:'box-world:news-guide',target,...patch}}));
 emit({issue:'45'});emit({match:'pollen'});emit({topic:'dream'});emit({target:{...target,server:2}});
 emit({target:{...target,account:'other'}});emit({target:{...target,scene:'1'}});emit({},{});
 assert.equal(scope.frame(),frame);assert.deepEqual(e.requests,[]);
 emit();assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
 e.requests[0].resolve({profile:{...scope.saved(),scene:'book'}});await flush();
 const path=scope.frame()?.src;
 assert.match(path,/^canvas\/sports\/index\.html\?v=video-\d+#guide$/);
 emit();assert.equal(e.requests.length,1);
 const game=sagaRoute(path,'book','sports'),doors=[];
 game.e.ctx.BoxSocial={close(){},goHome:options=>doors.push(options.scene)};
 game.send('pollen',{server:2});game.send('pollen',{},{source:{}});game.send('unknown');
 assert.deepEqual(doors,[]);game.send('pollen');assert.deepEqual(doors,['farm']);
});

test('吉祥仙境 · 小屋页只开当前本人精灵背包、仓库、院子或指定奖品蛋，不代抽、收取或孵化',()=>{
 const url=source.match(/canvas\/summer-pets\/retreat\.html\?v=video-\d+/)[0];
 for(const dest of ['bag','storage','yard','egg']){
  const {e,scope,frame,send}=sagaRoute(url,'spiritRoom','retreat'),w=e.ctx,calls=[];
  let room='other';
  const eggId='local-firefly-egg',target={scene:'spiritRoom',server:3,account:e.serverProfile.account};
  w.BoxSocial={close(){},ownerForScene:()=>room,goHome:v=>calls.push(v.scene)};
  w.BoxCompanions={close(){},openIncubator:(load,v)=>calls.push([load,v.eggId]),
   openSpirits:()=>calls.push('bag'),openTreasuryStorage:()=>calls.push('storage')};
  const go=(patch={})=>send(dest,{},{data:{type:'box-world:journey-go',rule:'retreat',target,destination:dest,eggId,...patch}});
  go();room=target.account;
  go({rule:'paradise'});go({target:{...target,server:20}});go({target:{...target,scene:'home'}});
  for(const invalid of ['claim','draw','enter','take','hatch'])send(invalid);
  if(dest==='egg'){go({eggId:undefined});go({eggId:3});go({eggId:'wrong id'});}
  frame.setAttribute('src',url+'#other');go();frame.setAttribute('src',url);
  assert.equal(scope.frame(),frame);assert.deepEqual(calls,[]);
  go();assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
  assert.deepEqual(calls,[dest==='egg'?[true,eggId]:dest==='yard'?'home':dest]);
 }
});

test('精灵成长季 · 本人小屋只接收当前手册的四个去处、整理仓库和查看奖励蛋',()=>{
 const url=source.match(/canvas\/summer-pets\/growth\.html\?v=video-\d+/)[0];
 for(const dest of ['mirror','mino','friendship','course','storage','egg']){
  const {e,scope,frame,send}=sagaRoute(url,'spiritRoom','growthSeason'),w=e.ctx,calls=[];
  let owner='visitor';
  const eggId='earned-bear-egg',target={account:e.serverProfile.account,scene:'spiritRoom',server:3};
  w.BoxSocial={close(){},ownerForScene:()=>owner};
  w.BoxWorldAtlas={openIntel:()=>calls.push('mirror')};
  const poster=w.document.createElement('button');poster.id='minoPoster';poster.click=()=>calls.push('mino');
  w.document.body.appendChild(poster);
  w.BoxCompanions={close(){},openCourse:()=>calls.push('course'),openVisits:tab=>calls.push(tab),
   openTreasuryStorage:()=>calls.push('storage'),openIncubator:(open,v)=>calls.push([open,v.eggId])};
  const go=(patch={})=>send(dest,{},{data:{type:'box-world:journey-go',rule:'growthSeason',target,destination:dest,eggId,...patch}});
  go();owner=target.account;
  go({rule:'retreat'});go({target:{...target,server:20}});go({target:{...target,scene:'home'}});
  for(const invalid of ['claim','fight','prize','join','hatch'])send(invalid);
  if(dest==='egg'){go({eggId:'bad'});go({eggId:undefined});go({eggId:3});}
  frame.setAttribute('src',url+'#other');go();frame.setAttribute('src',url);
  assert.equal(scope.frame(),frame);assert.deepEqual(calls,[]);
  go();assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
  assert.deepEqual(calls,[dest==='egg'?[true,eggId]:dest==='friendship'?'friends':dest]);
 }
});

test('奶瓶榜 · 院子内的战斗入口只负责带路，去小屋须验证本人站台，不能在访客院子或其他页唤起',async()=>{
 const url=source.match(/canvas\/summer-pets\/paradise\.html\?v=video-\d+/)[0];
 for(const dest of ['mirror','course','friendship','mino']){
  const {e,scope,frame,send}=sagaRoute(url,'home','paradise'),w=e.ctx,called=[];
  let owner='other',door;
  const poster=w.document.createElement('button');poster.id='minoPoster';poster.click=()=>called.push('mino');
  w.document.body.appendChild(poster);
  w.BoxSocial={close(){},ownerForScene:()=>owner,goHome:v=>door=v};
  w.BoxOnline.ensureSceneProfile=async()=>{};
  w.BoxWorldAtlas={openIntel:()=>called.push('mirror')};
  w.BoxCompanions={close(){},sceneChanged(){},openVisits:tab=>called.push(tab),openCourse:()=>called.push('course')};
  send(dest);owner=e.serverProfile.account;send(dest,{server:20});send(dest,{account:'other'});
  send('claim');send('startFight');send('earn');
  frame.setAttribute('src',url+'#other');send(dest);frame.setAttribute('src',url);
  assert.equal(scope.frame(),frame);assert.equal(door,undefined);assert.deepEqual(called,[]);
  send(dest);assert.equal(scope.frame(),null);
  if(dest!=='mirror'){
   assert.equal(door.scene,'spiritRoom');await door.onReady();assert.deepEqual(called,[]);
   w.BoxScenes.scenes.spiritRoom={};w.BoxScenes.load('spiritRoom');w.BoxOnline.room.scene='spiritRoom';
   await door.onReady();
  }
  assert.deepEqual(called,[dest==='friendship'?'friends':dest]);assert.equal(e.requests.length,0);
 }
});

test('神奇圣诞树 · 车站本人领取后能查帽和回家，异地或旧窗口不能代跳',async()=>{
 const path='station-tree/index.html?v=video-535',src='canvas/'+path;
 const station=toolbarGame('1');station.e.ctx.onSceneHotspot('holidayTree','神奇圣诞树',{scene:'1'});
 await station.confirm('1',path);
 const route=()=>sagaRoute(src,'1','stationTree'),{e,frame,scope,send}=route();
 const before=e.ctx.BoxAPI.getProfile(),seen=[];
 e.node('#backpack').click=()=>seen.push('open');
 e.ctx.BoxInventory={locateHat(ids){seen.push(...ids);}};
 send('10357');assert.equal(scope.frame(),frame);
 e.ctx.BoxAPI.getProfile=()=>({...before,inventory:{caps:[['10357','欢乐圣诞帽']]}});
 send('10084');send('10357',{server:1});send('10357',{account:'other'});send('10357',{scene:'4'});
 send('10357',{},{source:{}});send('home',{},{origin:'null'});
 assert.deepEqual(seen,[]);assert.equal(scope.frame(),frame);
 send('10357');await flush();assert.deepEqual(seen,['open','10357']);
 for(const x of [sagaRoute(src,'4','stationTree'),sagaRoute(src+'#other','1','stationTree')]){
  x.send('home');assert.equal(x.scope.frame(),x.frame);
 }
 const y=route();let home=0;y.e.ctx.BoxSocial={goHome(){home++;}};
 y.send('home');y.send('home');assert.equal(home,1);assert.equal(y.scope.frame(),null);
});

test('圣诞袜 · 配方只带路，按本人和车站确认材料出处与体验页，不代采集或领取',async()=>{
 const src='canvas/station-tree/index.html?v=video-535';
 for(const dest of ['6','7','stationTrial']){
  const {e,scope,frame,send}=sagaRoute(src,'1','stationTree');
  send('christmas');send('5');send(dest,{server:2});send(dest,{scene:'7'});send(dest,{account:'other'});
  send(dest,{},{source:{}});send(dest,{},{origin:'null'});
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  send(dest);
  if(dest==='stationTrial'){
   assert.equal(e.requests[0].path,'/api/session');
   e.requests[0].resolve({profile:{...scope.saved(),scene:'1'}});await flush();
   assert.equal(scope.frame()?.src,'canvas/station-trial/index.html?v=video-697');
   assert.equal(e.requests.length,1);
  }else{
   assert.equal(scope.frame(),null);assert.equal(e.trips.length,1);assert.equal(e.trips[0].target,dest);
   await e.loadAssets();e.tick(8000);await flush();
   assert.equal(e.ctx.BoxScenes.current,dest);assert.equal(e.requests.length,0);
  }
 }
});

test('双诞嘉年华 · 悬停预览，触屏和键盘固定三项菜单，福蛋入口按地点打开',async()=>{
 const path='winter-eggs/index.html?v=video-539';
 const {e,click,confirm}=toolbarGame('1'),tree=e.node('#tbWinter');
 tree.onpointerenter({pointerType:'touch'});assert.equal(tree.getAttribute('aria-expanded'),'false');
 tree.onpointerenter({pointerType:'mouse'});assert.equal(tree.getAttribute('aria-expanded'),'true');
 const old=shelfControl(e,'元旦乐翻天');shelfControl(e,'圣诞树的魔咒');shelfControl(e,'平安果的祝福');
 tree.onpointerleave();e.tick(300);assert.equal(tree.getAttribute('aria-expanded'),'false');
 old.onclick();assert.equal(e.requests.length,0);
 tree.onkeydown({key:'ArrowDown',preventDefault(){},stopPropagation(){}});
 assert.equal(tree.getAttribute('aria-expanded'),'true');click('元旦乐翻天');await confirm('1',path+'#gold');
 for(const [id,room] of [['stationEgg','1'],['villageEgg','5'],['wetlandEgg','7']]){
  const x=toolbarGame(room);x.e.ctx.onSceneHotspot(id,'福蛋',{scene:room});await x.confirm(room,path);
 }
 const outside=toolbarGame('home');outside.open('tbWinter');
 assert.equal(outside.e.node('#tbWinter').getAttribute('aria-expanded'),'false');assert.equal(outside.e.requests.length,0);
});
test('双诞嘉年华 · 只接受本人的福蛋页前往三处公共场景，不代替许愿或跳转到小家',async()=>{
 const src='canvas/winter-eggs/index.html?v=video-539';
 const {e,scope,frame,send}=sagaRoute(src,'1','winterEggs');
 for(const wrong of [{scene:'5'},{server:20},{account:'other'}])send('7',wrong);
 send('7',{},{origin:'null'});send('7',{},{source:{}});send('home');send('4');send('9');
 assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
 send('7');await e.loadAssets();e.tick(8000);await flush();
 assert.equal(e.ctx.BoxScenes.current,'7');assert.equal(scope.frame(),null);
 assert.ok(e.requests.every(r=>!r.path.includes('winter-eggs')));
 for(const x of [sagaRoute(src,'home','winterEggs'),sagaRoute(src+'#other','1','winterEggs')]){
  x.send('7');assert.equal(x.scope.frame(),x.frame);
 }
});

test('金蛋材料 · 跨场景时等站台确认，旧的返回按钮和迟到回复不能影响下一位玩家',async()=>{
 const url='canvas/winter-eggs/index.html?v=video-539#gold';
 for(const stale of [false,true]){
  const {e,frame,scope,send}=sagaRoute(url,'1','winterEggs'),w=e.ctx,opened=[];
  let resolve,goBack;
  w.BoxScenes.scenes['5']={};
  w.BoxOnline.ensureSceneProfile=()=>new Promise(done=>{resolve=done;});
  w.BoxStationInteractions={close(){},openMaterial(id,back){opened.push(id);goBack=back;return true;}};
  send('71000011');assert.equal(scope.frame(),frame);
  send('71000009');await e.loadAssets();e.tick(8000);await flush();
  assert.equal(w.BoxScenes.current,'5');assert.equal(scope.frame(),null);assert.equal(opened.length,0);
  const p={...scope.saved(),scene:'5'};
  w.BoxOnline.room.scene='5';e.adopt(stale?{...p,account:'other'}:p);
  resolve();await flush();assert.deepEqual(opened,stale?[]:['71000009']);
  if(!stale){e.adopt({...p,account:'other'});goBack();await flush();}
  assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
 }
 const {e,send}=sagaRoute(url,'1','winterEggs'),farm=[];
 e.ctx.BoxSocial={goHome(v){farm.push(v.scene);}};
 send('farm',{server:2});send('farm',{},{source:{}});assert.deepEqual(farm,[]);
 send('farm');send('farm');assert.deepEqual(farm,['farm']);
});

test('元旦乐翻天 · 密道雪人和金蛋页双向前往，不代开战。来源和站台不符不跳转',async()=>{
 const target='yinwei/expedition.html?view=snowman';
 const gold='winter-eggs/index.html?v=video-539',src='canvas/'+target;
 const local=toolbarGame('midao');local.e.ctx.onSceneHotspot('winterSnowman','雪人呆呆',{scene:'midao'});
 await local.confirm('midao',target);
 const go=(source=src,room='midao')=>sagaRoute(source,room,'winterGift');
 const {e,scope,frame,send}=go();
 send('home');send('gold',{server:1});send('gold',{account:'guest'});send('gold',{},{source:{}});
 assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
 send('gold');assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
 e.requests[0].resolve({profile:{...scope.saved(),scene:'midao'}});await flush();
 assert.equal(scope.frame().src,'canvas/'+gold+'#gold');
 for(const x of [go(src+'#other'),go(src,'1')]){x.send('gold');assert.equal(x.scope.frame(),x.frame);}
 const trip=sagaRoute('canvas/'+gold,'1','winterEggs');
 trip.send('snowman');await trip.e.loadAssets();trip.e.tick(8000);await flush();
 assert.equal(trip.e.ctx.BoxScenes.current,'midao');assert.equal(trip.scope.frame(),null);
 trip.e.ctx.BoxOnline.room.scene='midao';trip.scope.signal();
 assert.deepEqual(trip.e.requests.map(r=>r.path),['/api/session']);
 trip.e.requests[0].resolve({profile:{...trip.scope.saved(),scene:'midao'}});await flush();
 assert.equal(trip.scope.frame().src,src);
});

test('寻找福蛋 · 只接受同一份任务书的指路，走湿地和沙漠入口，不替玩家答题或拿蛋',()=>{
 const file='canvas/panda-eggs/index.html?v=video-542#book';
 for(const [room,key,spot] of [['7','panda','treeHouse'],['treeHouse','panda','pandaGod'],
      ['6','volcano','volcano'],['volcano','volcano','wisdomEgg'],['treeHouse','knowledge',null]]){
   const {e,scope,frame,send}=sagaRoute(file,room,'pandaEggs');
   const base=e.ctx.BoxAPI.getProfile();let correct=key==='volcano'?2:3;
   e.ctx.BoxAPI.getProfile=()=>({...base,pandaStory:{step:1,correct}});
   let n=0;
   if(spot){const d=e.node('#'+spot);d.click=()=>{n++;};d.hidden=false;}
   else e.ctx.BoxKnowledge={open:()=>{n++;}};
   send('constructor');send(key,{account:'guest'});send(key,{server:1});
   send(key,{}, {source:{}});send(key,{}, {origin:'https://else.invalid'});
   if(key!=='panda')send(key);
   assert.equal(n,0);assert.equal(scope.frame(),frame);
   correct=key==='volcano'?3:2;
   send(key);assert.equal(n,1);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
 }
 for(const src of [file+'old',file.replace('#book','#panda'),file.replace('#book','#wisdom')]){
   const old=sagaRoute(src,'1','pandaEggs');old.send('panda');assert.equal(old.scope.frame(),old.frame);
 }
});

test('寻找幸运蛋 · 任务书只开当前场景原有登船、沉睡器和攀登入口，不能直接传送领蛋',()=>{
 const page='canvas/panda-eggs/index.html?v=video-542#book';
 for(const [room,key,spot] of [['4','quay','quay'],['matou','swim','getSwimCap'],['matou','ship','dada'],
      ['beach','island','dinosaur'],['dinosaur','island','avatarMachine'],['forest','island','dragonMouth'],['mouth','luck','luckyEgg']]){
   const {e,scope,frame,send}=sagaRoute(page,room,'pandaEggs');
   const base=e.ctx.BoxAPI.getProfile();let step=3;
   e.ctx.BoxAPI.getProfile=()=>({...base,pandaStory:{step,passage:{server:3,climbed:room==='mouth'?1:null}}});
   let n=0;const d=e.node('#'+spot);d.click=()=>{n++;};d.hidden=false;
   send(key);step=4;send(key,{server:1});send(key,{scene:'farm'});send('takeLuck');
   send(key,{}, {source:{}});send(key,{}, {origin:'https://else.invalid'});
   assert.equal(n,0);assert.equal(scope.frame(),frame);
   send(key);assert.equal(n,1,room+'/'+key);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
 }
});

test('幸运蛋 · 同场小游戏超过 20000 分才查原局，丢失通关响应会核对原航程，关闭后不传送',async()=>{
 async function prepare(){
   const {e,scope}=toolbarGame('forest');
   const p={...scope.saved(),scene:'forest',pandaStory:{step:4,passage:{departure:810000,server:3,climbed:null,score:null}}};
   e.adopt(p);
   e.ctx.swal=Object.assign(()=>Promise.resolve(true),{close(){}});
   const create=e.ctx.document.createElement;
   e.ctx.document.createElement=tag=>{
     const node=create(tag);
     if(tag==='iframe'){
       node.contentWindow={};
       Object.defineProperty(node,'src',{set:s=>node.setAttribute('src',s),get:()=>node.getAttribute('src')});
     }
     return node;
   };
   e.ctx.onSceneHotspot('dragonMouth','登上龙嘴',{scene:'forest'});await flush();
   assert.equal(e.requests[0].path,'/api/session');e.requests[0].resolve({profile:p});await flush();
   const frame=scope.frame();
   assert.equal(frame.src,'canvas/gotomouth/index.html?v=video-541');
   const say=(score,source=frame.contentWindow)=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
     origin:e.ctx.location.origin,source,data:{type:'box-world-game-scene',scene:'mouth',score}}));
   assert.equal(e.requests[1].path,'/api/rewards/start');assert.equal(e.requests[1].options.body.gameId,'gotomouth');
   const ready=()=>e.requests[1].resolve({ticket:'current-jump',profile:p,gameId:'gotomouth'});
   const saved={...p,pandaStory:{step:4,passage:{...p.pandaStory.passage,climbed:1200000,score:20567}}};
   return {e,scope,frame,say,ready,saved};
 }
 const {e,scope,say,ready,saved}=await prepare();
 for(const score of [null,20000,'20567',1.1,200000])say(score);
 say(20567,{});ready();await flush();assert.equal(e.requests.length,2);
 say(20567);say(20567);
 assert.equal(e.requests.length,3);
 const n=e.requests[2];assert.equal(n.path,'/api/rewards/claim');
 assert.equal(n.options.body.score,20567);assert.equal(n.options.body.ticket,'current-jump');
 n.reject(Error('断线'));await flush();
 assert.equal(e.requests[3].path,'/api/panda-eggs');
 assert.equal(e.ctx.BoxScenes.current,'forest');
 e.requests[3].resolve({profile:saved,panda:saved.pandaStory});await flush();
 assert.equal(e.ctx.BoxScenes.current,'mouth');assert.equal(scope.frame(),null);
 const x=await prepare();x.say(20567);x.ready();await flush();assert.equal(x.e.requests[2].path,'/api/rewards/claim');
 x.e.ctx.BoxGame.openFrame('canvas/mall/mall.html','新界面');
 x.e.requests[2].resolve({profile:x.saved,reward:{coins:0}});await flush();
 assert.equal(x.e.ctx.BoxScenes.current,'forest');assert.equal(x.scope.frame().src,'canvas/mall/mall.html');
});

test('健康蛋 · 仅当前手册可开原场景的阵营、战场、拾取与本人家具入口',()=>{
 const page='canvas/panda-eggs/index.html?v=video-542#book';
 for(const [room,key,spot] of [['matou','ship','dada'],['beach','camp','stonehenge'],['stonehenge','camp','isleJournal'],
    ['beach','isleFight','dinosaur'],['volcano','fight','panel'],['5','health','healthEgg'],['treeHouse','sofa','prize']]){
   const {e,scope,frame,send}=sagaRoute(page,room,'pandaEggs');
   const base=e.ctx.BoxAPI.getProfile();let ok=false,n=0;
   const cap=['isleFight','fight'].includes(key);
   e.ctx.BoxAPI.getProfile=()=>({...base,pandaStory:{step:key==='sofa'?9:key==='health'||ok?7:6,hunt:{won:ok&&key==='health'?1:null}},
     outfit:{hat:cap?'konglong':'swim'},inventory:{caps:cap?[['konglong']]:[],furniture:ok&&key==='sofa'?[['14316']]:[]}});
   const count=()=>{n++;};
   e.ctx.LocalWorldBattles={openBoss:count};e.ctx.BoxHome={pandaVisit:count};
   const d=e.node('#'+spot);d.click=count;d.hidden=false;
   send(key);ok=true;send(key,{server:1});send(key,{scene:'farm'});send('giveHealth');
   send(key,{}, {source:{}});send(key,{}, {origin:'https://else.invalid'});
   assert.equal(n,0);assert.equal(scope.frame(),frame);
   send(key);assert.equal(n,1,room+'/'+key);assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
 }
});

test('家具喜来乐 · 特辑、互动记录与样板房互通，只能从样板房定位本人已入库的家具',async()=>{
 const hub='canvas/festival/index.html?v=video-567',room='canvas/spring-room/index.html?v=video-554',scene='newYearPlaza';
 for(const [src,dest,next] of [[hub+'#special','room',room],[hub+'#toys','room',room],
   [room,'toys',hub+'#toys'],[room,'festival',hub+'#special']]){
  const {e,frame,send,scope}=sagaRoute(src,scene,'spring');
  send(dest,{server:2});send(dest,{account:'wrong'});send(dest,{scene:'1'});send(dest,{},{source:{}});
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  send(dest);assert.equal(e.requests[0].path,'/api/session');
  e.requests[0].resolve({profile:{...scope.saved(),scene}});await flush();assert.equal(scope.frame()?.src,next);
 }
 const bed='local-spring-6';
 for(const [src,where] of [[hub,scene],[hub+'#toys',scene],[room,'1'],[room,scene]]){
  const {e,scope,send,frame}=sagaRoute(src,where,'spring'),visits=[],before=e.ctx.BoxAPI.getProfile();
  e.ctx.BoxScenes.scenes.mushroom1={};
  e.ctx.BoxHome={workshopVisit:option=>visits.push(JSON.parse(JSON.stringify(option)))};
  send(bed);e.ctx.BoxAPI.getProfile=()=>({...before,inventory:{furniture:[[bed,'云朵城堡床'],['14316','派派福熊猫沙发']]}});
  send('14316');send('local-spring-2');send(bed,{account:'wrong'});send(bed,{server:2});send(bed,{scene:'7'});
  assert.equal(scope.frame(),frame);assert.deepEqual(visits,[]);
  send(bed);assert.deepEqual(visits,src===room&&where===scene?[{itemId:bed}]:[]);
 }
});

test('迷糊豆 · 旧手册、旁观窗口、代领奖和错误场景不导航，羊皮卷与娃娃机可以返回手册',async()=>{
 const book='canvas/bean-story/index.html?v=video-569';
 const map='canvas/dream-map/index.html?v=video-569',claw='canvas/arcade/index.html?v=video-569';
 for(const [file,scene,dest,next] of [[map,'4','book',book],[claw,'gamehall','book',book],[book,'gamehall','claw',claw]]){
  const {e,scope,frame,send}=sagaRoute(file,scene,'bean');
  for(const wrong of [{server:2},{account:'2'},{scene:'5'}])send(dest,wrong);
  send(dest,{},{source:{}});send(dest,{},{origin:'https://elsewhere.invalid'});
  send('comfort');send('garage');send('key');assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  send(dest);assert.equal(e.requests.length,1);
  e.requests[0].resolve({profile:{...scope.saved(),scene}});await flush();
  assert.equal(scope.frame()?.src,next);
 }
 for(const [file,scene,dest] of [[book,'2','claw'],[book+'#end','gamehall','4'],[map,'1','book'],[claw,'2','book'],[book,'dada','4']]){
  const {scope,frame,send,e}=sagaRoute(file,scene,'bean');
  send(dest);assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
 }
});

test('幽灵派对 · 城东与农舍仅在本人当前面板跳转种子仓库，背包限已领的女巫帽',async()=>{
 const url='canvas/ghost-party/index.html?v=video-610';
 for(const room of ['4','nongshe']){
  const {e,scope,frame,send}=sagaRoute(url,room,'ghostParty'),seen=[];
  e.node('#backpack').click=()=>seen.push('open');e.ctx.BoxInventory.locateHat=ids=>seen.push(...ids);
  send('10267');assert.equal(scope.frame(),frame);
  e.adopt({...e.serverProfile,revision:4,inventory:{...e.serverProfile.inventory,caps:[['10267','女巫帽'],['10268','天蝎座']]}});
  send('10267',{server:2});send('10267',{account:'other'});send('10268');send('10267',{},{source:{}});
  assert.equal(scope.frame(),frame);assert.deepEqual(seen,[]);
  send('10267');await flush();assert.deepEqual(seen,['open','10267']);
 }
 for(const [src,room,allowed] of [[url,'4',true],[url,'nongshe',true],[url,'1',false],[url.replace('610','260'),'4',false]]){
  const {e,send}=sagaRoute(src,room,'ghostParty'),farm=[];
  e.ctx.BoxSocial={goHome(v){farm.push(v.scene);}};
  send('farm',{server:1});send('farm',{account:'other'});send('farm',{},{source:{}});assert.deepEqual(farm,[]);
  send('farm');send('farm');assert.deepEqual(farm,allowed?['farm']:[]);
 }
});

test('清凉夏天 · 仅由同步的本人面包机去商城预览冠军车，不购买或乘坐',()=>{
 const url='canvas/moodnote/index.html?v=video-776';
 for(const src of [url,url+'#mine','canvas/paint/index.html',url.replace('712','664')]){
  const {scope,frame,e,send}=sagaRoute(src,'7','summerDesign');
  send('40029');send('teacup');send('40034',{scene:'1'});send('40034',{server:2});
  send('40034',{account:'other'});send('40034',{},{source:{}});
  assert.equal(scope.frame(),frame);
  send('40034');
  assert.equal(scope.frame().src,src.split('#')[0]===url?'canvas/mall/mall.html#teacup':src);
  assert.equal(e.requests.length,0);
 }
});

test('推推话题 · 仅从本人的面包机定位面罩、西瓜帽、灵音绕或照相机，选择奖品不触发换装或施法',async()=>{
 const url='canvas/moodnote/index.html?v=video-776';
 for(const [src,id] of [[url,'10034'],[url+'#mine','16040'],[url,'16010'],[url.replace(/\d+$/,'617'),'16010'],[url.replace(/\d+$/,'612'),'16010'],[url.replace(/\d+$/,'601'),'10034'],[url,'10109'],[url,'xigua'],[url.replace(/\d+$/,'601'),'10109']]){
  const {e,scope,frame,send}=sagaRoute(src,'7','autumnTopic'),seen=[];
  e.node('#backpack').click=()=>seen.push('open');e.ctx.BoxInventory.locateHat=ids=>seen.push(...ids);
  e.ctx.BoxInventory.locateItem=id=>seen.push(id);
  send(id);assert.equal(scope.frame(),frame);
  e.adopt({...e.serverProfile,revision:4,inventory:{...e.serverProfile.inventory,caps:[['10034','猫头鹰面罩'],['10109','西瓜帽'],['xigua','西瓜帽']],items:[['灵音绕','16040',3,30],['照相机','16010',3,30]]}});
  send(id,{server:1});send(id,{account:'other'});send(id,{scene:'4'});send('10267');send('16023');send(id,{},{source:{}});
  assert.equal(scope.frame(),frame);assert.deepEqual(seen,[]);
  send(id);await flush();assert.deepEqual(seen,src.split('#')[0]===url?['open',id]:[]);assert.equal(e.requests.length,0);
 }
});

test('感恩盒帽 · 领奖后只从画室打开本人的权杖，不替玩家施法或打开别的道具',async()=>{
 const url='canvas/paint/index.html?v=video-774';
 for(const src of [url,url+'#gallery',url+'#color',url+'#stone',url+'#spring',url+'#wrong',url.replace(/\d+$/,'615')]){
  const {e,scope,frame,send}=sagaRoute(src,'paintingRoom','thanksPrize'),seen=[];
  e.node('#backpack').click=()=>seen.push('open');e.ctx.BoxInventory.locateItem=id=>seen.push(id);
  send('scepter');assert.equal(scope.frame(),frame);
  e.adopt({...e.serverProfile,revision:3,inventory:{...e.serverProfile.inventory,items:[['魔法权杖','scepter',3,5],['公主魔法棒','princessWand',3,1]]}});
  send('scepter',{server:9});send('scepter',{account:'other'});send('scepter',{scene:'book'});
  send('scepter',{},{source:{}});send('princessWand');send('16049');send('other');
  assert.equal(scope.frame(),frame);assert.deepEqual(seen,[]);
  send('scepter');await flush();
  assert.deepEqual(seen,src.includes('#wrong')||src.includes('615')?[]:['open','scepter']);assert.equal(e.requests.length,0);
 }
});

test('感恩盒帽 · 只能从本人的画室跳转到已经领到的自创帽，不会自动戴上',async()=>{
  const url='canvas/paint/index.html?v=video-774',id='thx_'+'e5'.repeat(12);
  for(const src of [url,url+'#gallery',url+'#wrong',url.replace(/\d+$/,'615')]){
    const {e,scope,frame,send}=sagaRoute(src,'paintingRoom','thanksHat'),seen=[];
    e.node('#backpack').click=()=>seen.push('open');e.ctx.BoxInventory.locateHat=ids=>seen.push(...ids);
    send(id);assert.equal(scope.frame(),frame);
    const adopt=(version,kind)=>e.adopt({...e.serverProfile,revision:version,inventory:{...e.serverProfile.inventory,
      caps:[[id,'自创帽',0,'Infinity',kind],['10353','爱心烛焰',0,'Infinity','thanks-v1']]}});
    adopt(3,'festival-v1');send(id);send('10353');assert.deepEqual(seen,[]);
    adopt(4,'thanks-v1');
    send(id,{server:8});send(id,{account:'other'});send(id,{scene:'book'});
    send(id,{},{source:{}});send(id.slice(0,-1)+'3');send('10353');send('scepter');
    assert.equal(scope.frame(),frame);assert.deepEqual(seen,[]);
    send(id);await flush();
    assert.deepEqual(seen,src===url||src===url+'#gallery'?['open',id]:[]);assert.equal(e.requests.length,0);
  }
});

test('魔力豆 · 城东故事与信件双向往返，错页、旧窗口、换人或换站不跳转',async()=>{
  const story=source.match(/const sunRitualUrl='([^']+)'/)[1];
  const beans=source.match(/const magicBeansUrl='([^']+)'/)[1];
  for(const [from,key,to] of [[story,'beans',beans],[beans,'story',story]]){
    for(const [room,url] of [['4',from],['4',from+'#other'],['1',from]]){
      const {e,scope,frame,send}=sagaRoute(url,room,'magicBeans');
      assert.equal(e.ctx.BoxGame.magicBeansUrl,beans);
      send(key,{account:'other'});send(key,{server:2});send(key,{scene:'home'});
      send(key,{},{source:{}});send(key,{},{origin:'https://example.com'});send('open');
      assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
      send(key);send(key);
      if(room!=='4'||url!==from){assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);continue;}
      assert.equal(e.requests.length,1);assert.equal(e.requests[0].path,'/api/session');
      e.requests[0].resolve({profile:{...scope.saved(),scene:'4'}});await flush();
      assert.equal(scope.frame().src,to);assert.equal(e.requests.length,1);
    }
  }
});

test('感恩盒帽 · 从画室海报去白蚁窝看当年冠军，等场景确认，不会自动买下',async()=>{
 const page='canvas/paint/index.html?v=video-774';
 for(const [from,area] of [[page,'paintingRoom'],[page+'#gallery','paintingRoom'],[page+'#wrong','paintingRoom'],
    [page.replace(/\d+$/,'615'),'paintingRoom'],[page,'book']]){
   const {scope,send,frame,e}=sagaRoute(from,area,'candle'),ctx=e.ctx;
   ctx.BoxScenes.scenes.termitarium={};
   send('termitarium',{account:'other'});send('termitarium',{server:4});send('termitarium',{scene:'1'});
   send('termitarium',{},{source:{}});send('termitarium',{},{origin:'https://example.com'});send('10353');send('mall');
   assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
   send('termitarium');
   if(area!=='paintingRoom'||from!==page&&from!==page+'#gallery'){
     assert.equal(scope.frame(),frame);assert.equal(ctx.BoxScenes.current,area);continue;
   }
   assert.equal(ctx.BoxScenes.current,'termitarium');assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
   ctx.BoxOnline.room.scene='termitarium';scope.signal();
   assert.equal(e.requests[0].path,'/api/session');
   e.requests[0].resolve({profile:{...scope.saved(),scene:'termitarium'}});await flush();
   assert.equal(scope.frame().src,'canvas/island/index.html#candle');
   assert.equal(e.requests.length,1);
 }
});
test('最佳口号 · 从报名处进入再返回，旧窗口和旧站台无效，背包只定位本人已有的飞侠帽',async()=>{
  const home='canvas/sports/index.html?v=video-698',poll='canvas/sports/slogans.html?v=video-623';
  const entry=sagaRoute(home,'1','sports');
  entry.send('slogans',{server:4});entry.send('slogans',{},{source:{}});
  assert.equal(entry.scope.frame(),entry.frame);
  entry.send('slogans');
  assert.deepEqual(entry.e.requests.map(r=>r.path),['/api/session']);
  entry.e.requests[0].resolve({profile:{...entry.scope.saved(),scene:'1'}});await flush();
  assert.equal(entry.scope.frame()?.src,poll);
  entry.send('enroll');assert.equal(entry.scope.frame()?.src,poll);
  const vote=sagaRoute(poll,'4','sports');
  vote.send('10125');vote.send('closing');vote.send('10247');
  assert.equal(vote.scope.frame(),vote.frame);
  vote.send('enroll');
  assert.deepEqual(vote.e.requests.map(r=>r.path),['/api/session']);
  vote.e.requests[0].resolve({profile:{...vote.scope.saved(),scene:'4'}});await flush();
  assert.equal(vote.scope.frame()?.src,home);
  const win=sagaRoute(poll,'1','sports'),profile=win.e.ctx.BoxAPI.getProfile(),located=[];
  win.e.ctx.BoxAPI.getProfile=()=>({...profile,inventory:{caps:[['10125','红十字飞侠']]}});
  let opened=0;win.e.node('#backpack').click=()=>opened++;
  win.e.ctx.BoxInventory={locateHat:ids=>located.push(...ids)};
  win.send('10125',{account:'wrong'});win.send('10125');await flush();
  assert.deepEqual(located,['10125']);assert.equal(opened,1);assert.equal(win.scope.frame(),null);
  assert.equal(win.e.requests.length,0);
});
test('教师节竞猜 · 收到草莓帽后只定位自己背包的同款，旧页、错站与空背包都不能打开',async()=>{
 const url='canvas/moodnote/index.html?v=video-776';
 for(const [src,id]of [[url,'10108'],[url+'#mine','caomei'],[url.replace(/\d+$/,'629'),'10108']]){
  const {e,scope,frame,send}=sagaRoute(src,'7','teacherTopic'),seen=[];
  e.node('#backpack').click=()=>seen.push('open');e.ctx.BoxInventory.locateHat=ids=>seen.push(...ids);
  send(id);assert.equal(scope.frame(),frame);
  e.adopt({...e.serverProfile,revision:4,inventory:{...e.serverProfile.inventory,caps:[[id,'草莓帽'],['10109','西瓜帽']]}});
  send(id,{server:1});send(id,{account:'other'});send(id,{scene:'4'});send('10109');send('16010');send(id,{},{source:{}});
  assert.equal(scope.frame(),frame);assert.deepEqual(seen,[]);
  send(id);await flush();assert.deepEqual(seen,src.split('#')[0]===url?['open',id]:[]);assert.equal(e.requests.length,0);
 }
});
test('开学季 · 从当前话题只定位本人已有的两顶帽和两种魔法道具，不施法也不代穿',async()=>{
 const url='canvas/moodnote/index.html?v=video-776';
 for(const [src,id]of [[url,'10107'],[url+'#mine','bohemao'],[url,'10241'],[url,'princessWand'],[url,'partyBomb'],[url.replace(/\d+$/,'631'),'10107']]){
  const {e,scope,frame,send}=sagaRoute(src,'7','schoolTopic'),seen=[];
  e.node('#backpack').click=()=>seen.push('open');e.ctx.BoxInventory.locateHat=ids=>seen.push(...ids);
  e.ctx.BoxInventory.locateItem=item=>seen.push(item);
  send(id);assert.equal(scope.frame(),frame);
  e.adopt({...e.serverProfile,revision:4,inventory:{...e.serverProfile.inventory,
   caps:[['10107','薄荷帽'],['bohemao','薄荷帽'],['10241','可爱小红帽'],['10108','草莓帽']],
   items:[['公主魔法棒','princessWand',3,10],['炸弹','partyBomb',3,10],['照相机','16010',3,5]]}});
  send(id,{server:1});send(id,{account:'other'});send(id,{scene:'4'});send('10108');send('16010');send(id,{},{source:{}});
  assert.equal(scope.frame(),frame);assert.deepEqual(seen,[]);
  send(id);await flush();assert.deepEqual(seen,src.split('#')[0]===url?['open',id]:[]);assert.equal(e.requests.length,0);
 }
});

test('小记者 · 书屋和推推核对当前页面、角色与站台，只能定位已持有的专属盒帽',async()=>{
 const book='canvas/paint/story.html?v=video-777',push='canvas/moodnote/index.html?v=video-776';
 for(const [src,room,ok]of [[book,'book',true],[book+'#junior','book',true],[book,'7',false],
    [push+'#junior','7',true],[push,'book',true],[push.replace(/\d+$/,'632'),'7',false],[book.replace(/\d+$/,'498'),'book',false]]){
  const {e,scope,frame,send}=sagaRoute(src,room,'junior'),seen=[];
  e.node('#backpack').click=()=>seen.push('open');e.ctx.BoxInventory.locateHat=ids=>seen.push(...ids);
  send('10157');assert.equal(scope.frame(),frame);
  e.adopt({...e.serverProfile,revision:4,inventory:{...e.serverProfile.inventory,caps:[['10157','小记者'],['10107','薄荷帽']]}});
  send('10157',{server:2});send('10157',{account:'other'});send('10157',{scene:'4'});
  send('10107');send('10157',{},{source:{}});send('10157',{},{origin:'null'});
  assert.equal(scope.frame(),frame);assert.deepEqual(seen,[]);
  send('10157');await flush();assert.deepEqual(seen,ok?['open','10157']:[]);assert.equal(e.requests.length,0);
 }
});

test('小记者 · 书屋复赛直达推推专题，从推推回到书屋不会进入旧拍照分享活动',async()=>{
 const book='canvas/paint/story.html?v=video-777',push='canvas/moodnote/index.html?v=video-776';
 for(const [from,to,dest]of [[book,push,'push'],[push,book,'book']]){
  const {e,scope,frame,send}=sagaRoute(from+'#junior','book','junior');
  e.ctx.BoxScenes.scenes.book={};
  send(dest,{server:1});send(dest,{account:'guest'});send(dest,{scene:'4'});send(dest,{},{source:{}});
  send(dest==='push'?'book':'push');
  assert.equal(scope.frame(),frame);
  e.ctx.BoxOnline.ready=false;send(dest);assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  e.ctx.BoxOnline.ready=true;send(dest);await flush();
  if(dest==='book'){
   assert.equal(scope.frame(),null);
   scope.signal();assert.equal(e.requests.length,1);
   assert.equal(e.requests[0].path,'/api/session');assert.equal(scope.frame(),null);
   e.requests[0].resolve({profile:{...scope.saved(),scene:'book'}});await flush();
  }else assert.equal(e.requests.length,0);
  assert.equal(scope.frame().src,to+'#junior');
 }
});

test('创意杯 · 从同一院子的工作本回到百盒汇，不接受旧页面、异站或换院的信息',()=>{
 const path='canvas/creative-cup.html?v=video-777';
 const {frame,e,scope,send}=sagaRoute(path,'home','creativeCup');
 const yard=e.serverProfile.account;let visits=0;
 e.ctx.BoxSocial={ownerForScene:()=>yard};
 e.ctx.BoxTheater={open(){visits++;}};
 for(const patch of [{server:1},{scene:'homeEarly'},{account:'101'},{yard:'102'}])send('library',{yard,...patch});
 send('library',{yard},{source:{}});send('library',{yard},{origin:'https://example.org'});send('reward',{yard});
 frame.setAttribute('src','canvas/paint/story.html');send('library',{yard});
 assert.equal(scope.frame(),frame);assert.equal(visits,0);
 frame.setAttribute('src',path);send('library',{yard});send('library',{yard});
 assert.equal(visits,1);assert.equal(scope.frame(),null);
});

test('创意杯 · 领奖台只定位本人的三种装扮，核对院子、站台、角色和当前窗口',async()=>{
 const url='canvas/creative-cup.html?v=video-777';
 for(const [path,id]of [[url,'10100'],[url,'10102'],[url,'cupTeacher'],[url.replace('639','638'),'10100']]){
  const {e,scope,frame,send}=sagaRoute(path,'home','creativeCup'),seen=[],yard=e.serverProfile.account;
  e.ctx.BoxSocial={close(){},ownerForScene:()=>yard};
  e.node('#backpack').click=()=>seen.push('open');e.ctx.BoxInventory.locateHat=ids=>seen.push(...ids);
  send(id,{yard});assert.equal(scope.frame(),frame);
  e.adopt({...e.serverProfile,revision:4,inventory:{...e.serverProfile.inventory,caps:[[id,'奖品'],['10157','小记者']]}});
  for(const patch of [{server:1},{scene:'homeEarly'},{account:'101'},{yard:'102'}])send(id,{yard,...patch});
  send('10157',{yard});send(id,{yard},{source:{}});send(id,{yard},{origin:'null'});
  assert.equal(scope.frame(),frame);assert.deepEqual(seen,[]);
  send(id,{yard});await flush();assert.deepEqual(seen,path===url?['open',id]:[]);assert.equal(e.requests.length,0);
 }
});

test('感恩征文 · 从独立的十一月盒报选择阅读或投稿，不能借旧刊、旧场景或异站操作',async()=>{
 for(const intent of ['read','write']){
  const {e,scope,frame}=sagaRoute(archiveSrc,'book');
  const data={type:'box-world:story-prompt',issue:'20121107',topic:'gratitude',intent,
   target:{account:e.serverProfile.account,server:3,scene:'book'}};
  const send=(patch={},other={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
    origin:e.ctx.location.origin,source:frame.contentWindow,data:{...data,...patch},...other}));
  for(const bad of [{intent:undefined},{intent:'submit'},{issue:'20121108'},{topic:'read-gratitude'},
    {topic:'dream',issue:'46'},{type:'box-world:news-gratitude',issue:'29'},{target:{...data.target,server:4}},
    {target:{...data.target,scene:'paintingRoom'}},{target:{...data.target,account:'other'}}])send(bad);
  send({},{origin:'null'});send({},{source:{}});
  frame.setAttribute('src',archiveSrc.replace(/\d+$/,'605'));send();
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  frame.setAttribute('src',archiveSrc);send();assert.equal(e.requests.length,1);
  assert.equal(e.requests[0].path,'/api/session');
  e.requests[0].resolve({profile:{...scope.saved(),scene:'book'}});await flush();
  assert.equal(scope.frame()?.src,'canvas/paint/story.html?v=video-777#'+(intent==='read'?'read-':'')+'gratitude');
 }
});

test('感恩卡 · 仅十一月目录可打开草稿，不接受收件人、正文或自动投递指令',()=>{
  const {e,scope,frame}=sagaRoute(archiveSrc,'book'),log=[];
  e.ctx.BoxPost={open:(...args)=>log.push(args),close(){}};
  const data={type:'box-world:news-blessing',issue:'20121107',
    target:{account:e.serverProfile.account,server:3,scene:'book'}};
  const send=(patch={},overrides={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
    origin:e.ctx.location.origin,source:frame.contentWindow,data:{...data,...patch},...overrides}));
  for(const bad of [{issue:undefined},{issue:'28'},{topic:'gratitude'},{text:'祝福'},{recipient:'1234567'},
    {intent:'send'},{match:'pollen'},{target:{...data.target,scene:'mail'}},
    {target:{...data.target,server:1}},{target:{...data.target,account:'second'}}])send(bad);
  send({},{origin:'null'});send({},{source:{}});
  frame.setAttribute('src',archiveSrc.replace(/\d+$/,'640'));send();
  assert.equal(scope.frame(),frame);assert.deepEqual(log,[]);
  frame.setAttribute('src',archiveSrc);send();
  assert.deepEqual(log,[['greeting']]);assert.equal(e.requests.length,0);send();
  assert.equal(log.length,1);
});

test('周末活动 · 盒报只允许十一月三处会场，不传答案和身份',async()=>{
  for(const [from,place]of [['book','5'],['5','volcano'],['volcano','4']]){
    const {e,scope,frame}=sagaRoute(archiveSrc,from);
    e.ctx.BoxScenes.scenes[place]={};
    const data={type:'box-world:news-weekend',issue:'20121128',place,
      target:{account:e.serverProfile.account,server:3,scene:from}};
    const send=(patch={},overrides={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
      origin:e.ctx.location.origin,source:frame.contentWindow,data:{...data,...patch},...overrides}));
    for(const bad of [{place:'home'},{issue:'28'},{place:5},{choice:1},{match:'pollen'},{intent:'write'},
      {target:{...data.target,server:1}},{target:{...data.target,account:'nobody'}}])send(bad);
    send({},{source:{}});send({},{origin:'null'});
    frame.setAttribute('src',archiveSrc+'#other');send();
    assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
    frame.setAttribute('src',archiveSrc);send();
    await e.loadAssets();e.tick(8000);await flush();
    assert.equal(e.ctx.BoxScenes.current,place);
    assert.ok(e.requests.every(r=>!r.path.includes('weekends')));
  }
});

test('周末活动 · 只从本人的会场跳到另一处，离开时关闭答题页',async()=>{
  const page=source.match(/const weekendPage='([^']+)'/)[1];
  const {e,scope,frame,send}=sagaRoute(page,'5','weekends');
  let closed=0;frame.contentWindow.BoxWeekends={close(){closed++;}};
  send('5');send('home');send('book');send('volcano',{scene:'4'});send('4',{server:1});
  send('4',{account:'another'});send('4',{},{origin:'null'});send('4',{},{source:{}});
  assert.equal(scope.frame(),frame);assert.equal(closed,0);
  send('volcano');await e.loadAssets();e.tick(8000);await flush();
  assert.equal(e.ctx.BoxScenes.current,'volcano');assert.equal(closed,1);
  for(const x of [sagaRoute(page,'home','weekends'),sagaRoute(page+'#past','5','weekends')]){
    x.send('volcano');assert.equal(x.scope.frame(),x.frame);
  }
});

test('车站抢答 · 一月盒报只去中央车站，冒用十一月场次或附带选项时留在目录',async()=>{
  const {e,scope,frame}=sagaRoute(archiveSrc,'5');
  const data={type:'box-world:news-weekend',issue:'20130109',place:'1',
    target:{account:e.serverProfile.account,server:3,scene:'5'}};
  const send=(patch={},overrides={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
    origin:e.ctx.location.origin,source:frame.contentWindow,data:{...data,...patch},...overrides}));
  for(const patch of [{issue:'20121128'},{issue:'20130106'},{place:1},{place:'5'},{place:'volcano'},
    {place:'4'},{slot:5},{choice:1},{owner:e.serverProfile.account},{target:{...data.target,scene:'book'}}])send(patch);
  send({},{source:{}});send({},{origin:'null'});
  assert.equal(scope.frame(),frame);assert.equal(e.requests.length,0);
  send();await e.loadAssets();e.tick(8000);await flush();
  assert.equal(e.ctx.BoxScenes.current,'1');
  assert.ok(!e.requests.some(r=>r.path.includes('station-buzz')));
});

test('车站抢答 · 车站和三地的页签不能互用，换场必须带当前角色与站台',async()=>{
  const page=source.match(/const weekendPage='([^']+)'/)[1],buzz=source.match(/const buzzPage='([^']+)'/)[1];
  const {e,scope,frame,send}=sagaRoute(buzz,'1','weekends');
  let closed=0;frame.contentWindow.BoxStationBuzz={close(){closed++;}};
  send('1');send('5',{server:1});send('volcano',{scene:'4'});send('4',{account:'other'});
  send('5',{},{origin:'null'});send('4',{},{source:{}});send('home');
  assert.equal(scope.frame(),frame);assert.equal(closed,0);
  send('volcano');await e.loadAssets();e.tick(8000);await flush();
  assert.equal(e.ctx.BoxScenes.current,'volcano');assert.equal(closed,1);
  for(const x of [sagaRoute(page,'1','weekends'),sagaRoute(buzz,'5','weekends'),sagaRoute(buzz+'#answer','1','weekends')]){
    x.send('volcano');assert.equal(x.scope.frame(),x.frame);
  }
  const next=sagaRoute(page,'5','weekends');
  next.send('1');await next.e.loadAssets();next.e.tick(8000);await flush();
  assert.equal(next.e.ctx.BoxScenes.current,'1');
});

test('攻略团 · 报名只从一月盒报当前目录去书屋，换人、错期或夹带奖励不跳转',async()=>{
  const {e,scope,frame}=sagaRoute(archiveSrc,'5');
  const data={type:'box-world:news-desk',issue:'20130109',
    target:{account:e.serverProfile.account,server:3,scene:'5'}};
  const send=(patch={},overrides={})=>e.ctx.dispatchEvent(new e.ctx.CustomEvent('message',{
    origin:e.ctx.location.origin,source:frame.contentWindow,data:{...data,...patch},...overrides}));
  for(const patch of [{issue:'20130104'},{issue:'20121128'},{place:'book'},{award:'10262'},{action:'apply'},
    {target:{...data.target,server:2}},{target:{...data.target,account:'0'}}])send(patch);
  send({},{source:{}});send({},{origin:'null'});assert.equal(scope.frame(),frame);
  send();await e.loadAssets();e.tick(8000);await flush();
  assert.equal(e.ctx.BoxScenes.current,'book');assert.ok(!e.requests.some(r=>r.path.includes('guide-desk/action')));
});

test('攻略团 · 从书屋去第五季赛场或定位自己已有的帽子，其他页不能代办',async()=>{
  const url=source.match(/const guideDeskPage='([^']+)'/)[1];
  for(const dest of ['rush','course','pollen']){
    const {e,scope,frame,send}=sagaRoute(url,'book','guideDesk');
    let n=0;frame.contentWindow.BoxGuideDesk={close(){n++;}};
    send('10262');send('closing');send(dest,{scene:'home'});send(dest,{account:'other'});send(dest,{server:9});
    send(dest,{},{origin:'null'});send(dest,{},{source:{}});assert.equal(scope.frame(),frame);
    send(dest);assert.equal(n,1);assert.equal(e.requests.length,1);
    e.requests[0].resolve({profile:{...scope.saved(),scene:'book'}});await flush();
    assert.ok(scope.frame()?.src.endsWith('#wings-'+dest));
  }
  for(const [path,place]of [[url+'#old','book'],[url,'1']]){
    const {scope,frame,send}=sagaRoute(path,place,'guideDesk');
    send('rush');assert.equal(scope.frame(),frame);
  }
  const {e,scope,frame,send}=sagaRoute(url,'book','guideDesk');
  let found;e.ctx.BoxInventory.locateHat=ids=>found=Array.from(ids);
  e.node('#backpack').click=()=>e.node('#backpack').onclick();
  e.adopt({...e.serverProfile,revision:8,inventory:{...e.serverProfile.inventory,caps:[['10262','攻略团帽']]}});
  send('10157');send('10262',{server:1});assert.equal(scope.frame(),frame);
  send('10262');await flush();assert.deepEqual(found,['10262']);assert.equal(scope.frame(),null);
});

test('攻略专栏 · 只从当前书屋的攻略团页面定位背包已有的炸弹',async()=>{
  const url=source.match(/const guideDeskPage='([^']+)'/)[1];
  const {e,scope,frame,send}=sagaRoute(url,'book','guideDesk');
  let found;e.ctx.BoxInventory.locateItem=id=>found=id;
  e.node('#backpack').click=()=>e.node('#backpack').onclick();
  send('partyBomb');assert.equal(scope.frame(),frame);
  const items=n=>[['炸弹','partyBomb',3,n]];
  e.adopt({...e.serverProfile,revision:5,inventory:{...e.serverProfile.inventory,items:items(0)}});
  send('partyBomb');assert.equal(scope.frame(),frame);
  e.adopt({...e.serverProfile,revision:6,inventory:{...e.serverProfile.inventory,items:items(2)}});
  send('princessWand');send('16048');send('partyBomb',{server:1});send('partyBomb',{},{origin:'null'});
  assert.equal(scope.frame(),frame);send('partyBomb');await flush();
  assert.equal(found,'partyBomb');assert.equal(scope.frame(),null);assert.equal(e.requests.length,0);
});

test('推推访谈 · 当前推推页可回涂鸦板，其他场景消息或持有过期页面不带走角色',async()=>{
 const push='canvas/moodnote/index.html?v=video-776',room='paintingRoom';
 for(const file of [push,push.split('?')[0]+'?v=video-634','canvas/guide-desk.html']){
  const {e,scope,frame,send}=sagaRoute(file,room,'artistTalk');
  e.ctx.BoxScenes.scenes.paintingRoom={};
  send('draw',{server:1});send('draw',{account:'guest'});send('draw',{scene:'book'});
  send('draw',{},{origin:'null'});send('draw',{},{source:{}});send('book');
  assert.equal(scope.frame(),frame);
  e.ctx.BoxOnline.ready=false;send('draw');assert.equal(scope.frame(),frame);
  e.ctx.BoxOnline.ready=true;send('draw');await flush();
  if(file===push){
   assert.equal(scope.frame(),null);
   scope.signal();assert.equal(e.requests.length,1);
   e.requests[0].resolve({profile:{...scope.saved(),scene:room}});await flush();
   assert.match(scope.frame().src,/^canvas\/paint\/index\.html\?v=video-\d+$/);
  }else assert.equal(scope.frame(),frame);
 }
});

test('访谈提问奖 · 只能由当前推推页定位本人已有的照相机，不会自动使用或跨站开背包',async()=>{
 const url='canvas/moodnote/index.html?v=video-776';
 for(const file of [url,url+'#mine',url.replace(/\d+$/,'648'),'canvas/guide-desk.html']){
  const {e,scope,frame,send}=sagaRoute(file,'7','artistTalk'),seen=[];
  e.node('#backpack').click=()=>seen.push('打开');e.ctx.BoxInventory.locateItem=id=>seen.push(id);
  const camera=n=>e.adopt({...e.serverProfile,revision:n+3,inventory:{...e.serverProfile.inventory,items:[['照相机','16010',3,n]]}});
  send('16010');camera(0);send('16010');camera(30);
  send('16010',{server:1});send('16010',{account:'guest'});send('16010',{scene:'4'});
  send('16010',{},{origin:'null'});send('16010',{},{source:{}});send('16040');send('partyBomb');
  e.ctx.BoxOnline.ready=false;send('16010');e.ctx.BoxOnline.ready=true;
  assert.equal(scope.frame(),frame);assert.deepEqual(seen,[]);
  send('16010');await flush();
  assert.deepEqual(seen,file.split('#')[0]===url?['打开','16010']:[]);assert.equal(e.requests.length,0);
 }
});
test('总冠军礼 · 回领奖台重读上周，不自动领取，换人、换站或另开画面时旧回程失效',async()=>{
 const url='canvas/sports/index.html?v=video-698';
 for(const change of ['none','epoch','server','scene','frame','account']){
  const {scope,e,send,frame}=sagaRoute(url+'#wheel-last','1','sports');
  let go;
  e.ctx.BoxCompanions={close(){},onProfile(){},sceneChanged(){},openSpirits(id,options){assert.equal(id,undefined);go=options.podium;}};
  send('sportsStarter',{account:'000001'});assert.equal(scope.frame(),frame);assert.ok(!go);
  send('sportsStarter');assert.ok(go?.here());assert.equal(scope.frame(),null);
  if(change==='epoch')e.ctx.BoxOnline.sceneEpoch=12;
  if(change==='server')e.ctx.BoxOnline.room.server=4;
  if(change==='scene')e.ctx.BoxScenes.current='7';
  if(change==='frame')e.ctx.BoxGame.openFrame(url+'#guide','看攻略');
  if(change==='account')e.ctx.BoxAPI.getProfile=()=>({...e.serverProfile,account:'1006178'});
  const prior=scope.frame();assert.equal(go.here(),change==='none');go.back();
  if(change==='none'){
   assert.deepEqual(e.requests.map(q=>q.path),['/api/session']);
   e.requests[0].resolve({profile:{...scope.saved(),scene:'1'}});await flush();
   assert.equal(scope.frame()?.src,url+'#wheel-last');assert.ok(!go.here());
  }else{assert.equal(scope.frame(),prior);assert.equal(e.requests.length,0);}
 }
});

test('小记者 · 从书屋直点泡泡机或投稿箱，都能从当前页去推推评论',async()=>{
 for(const id of ['storyMachine','storyBox']){
  const {e,scope}=toolbarGame('book'),w=e.ctx;
  w.BoxScenes.scenes.book={};
  w.onSceneHotspot(id,'故事泡泡机',{scene:'book'});
  assert.deepEqual(e.requests.map(r=>r.path),['/api/session']);
  e.requests[0].resolve({profile:{...scope.saved(),scene:'book'}});await flush();
  const frame=scope.frame();
  assert.match(frame.src,/^canvas\/paint\/story\.html\?v=video-\d+(#gallery)?$/);
  assert.equal(frame.src.endsWith('#gallery'),id==='storyMachine');
  frame.setAttribute('src',frame.src);frame.contentWindow={};
  const send=server=>w.dispatchEvent(new w.CustomEvent('message',{
   origin:w.location.origin,source:frame.contentWindow,
   data:{type:'box-world:journey-go',rule:'junior',destination:'push',
    target:{account:e.serverProfile.account,server,scene:'book'}}}));
  send(1);assert.equal(scope.frame(),frame);
  send(3);await flush();
  assert.match(scope.frame().src,/^canvas\/moodnote\/index\.html\?v=video-\d+#junior$/);
  assert.equal(e.requests.length,1);
 }
});
