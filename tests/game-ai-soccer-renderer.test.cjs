const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const canvas=path.resolve(__dirname,'../public/legacy/canvas');
const flush=()=>new Promise(setImmediate);

// Run the unchanged production renderer, its real dynamic local-socket loader,
// and GameAI together. Canvas painting is inert; DOM/protocol/timers are actual.
function renderer({initialScene='7'}={}){
 let now=0,serial=0,parentProfile={account:'7121526',server:'default',scene:initialScene,name:'UI account',coins:2891};
 let resolveSession;const session=new Promise(resolve=>resolveSession=resolve);
 if(initialScene==='7')resolveSession(parentProfile);
 const timers=new Map(),events=new Map(),parentEvents=new Map(),ids=new Map(),requests=[],awards=[],emits=[],storageWrites=[],parentMessages=[];
 const stored=new Map([['box-world-profile',JSON.stringify(parentProfile)]]);
 const ctx=new Proxy({measureText:text=>({width:String(text).length*8}),createLinearGradient:()=>({addColorStop(){}})}, {get:(o,k)=>o[k]||(()=>{}),set:(o,k,v)=>(o[k]=v,true)});
 class Element{
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.style={};this.attributes={};this.dataset={};this.listeners=new Map();this.className='';this.hidden=false;this.value='';this._text='';this._html='';
   this.classList={add:(...x)=>{const s=new Set(this.className.split(/\s+/).filter(Boolean));x.forEach(v=>s.add(v));this.className=[...s].join(' ')},remove:(...x)=>{this.className=this.className.split(/\s+/).filter(v=>!x.includes(v)).join(' ')},contains:x=>this.className.split(/\s+/).includes(x),toggle:(x,on)=>{const v=on===undefined?!this.classList.contains(x):!!on;v?this.classList.add(x):this.classList.remove(x);return v}};
  }
  set textContent(v){this._text=String(v);this.children=[];}get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}
  set innerHTML(v){this._html=String(v);this._text='';this.children=[];}get innerHTML(){return this._html;}
  setAttribute(k,v){this.attributes[k]=String(v);if(k==='id'){this.id=String(v);ids.set(this.id,this);}if(k==='class')this.className=String(v);}
  getAttribute(k){return this.attributes[k]??null;}
  appendChild(el){this.children.push(el);el.parentNode=this;if(el.tagName==='SCRIPT'&&el.src==='local-socket.js?v=video-208')setTimeoutFake(()=>{vm.runInContext(fs.readFileSync(path.join(canvas,'soccer/local-socket.js'),'utf8'),context,{filename:'local-socket.js'});const io=context.io;context.io=(...args)=>{const socket=io(...args);const emit=socket.emit;socket.emit=(name,data)=>{emits.push({name,data});return emit.call(socket,name,data)};return socket};el.onload();},0);return el;}
  querySelector(s){return this.children.flatMap(el=>[el,...el.descendants()]).find(el=>s[0]==='.'?el.classList.contains(s.slice(1)):el.tagName===s.toUpperCase())||null;}
  descendants(){return this.children.flatMap(el=>[el,...el.descendants()]);}
  addEventListener(name,fn){if(!this.listeners.has(name))this.listeners.set(name,new Set());this.listeners.get(name).add(fn);}
  click(){if(this.disabled)return;for(const fn of [...(this.listeners.get('click')||[])])fn({target:this,preventDefault(){}});this.onclick?.({target:this,preventDefault(){}});}
  getContext(){return ctx;}getBoundingClientRect(){return{left:0,top:0,width:1024,height:630};}
 }
 const document={body:new Element('body'),activeElement:null,getElementById:id=>ids.get(id),createElement:tag=>new Element(tag),addEventListener(){},querySelector:s=>s==='.local-mode'?label:s[0]==='#'?ids.get(s.slice(1)):null};
 const label=new Element('span');label.className='local-mode';
 const html=fs.readFileSync(path.join(canvas,'soccer/index.html'),'utf8').replace(/<!--[\s\S]*?-->/g,'');
 const stack=[document.body];for(const match of html.matchAll(/<\/?([a-z][\w-]*)([^>]*)>/gi)){
  const tag=match[1].toLowerCase();if(['html','head','body','script','meta','link','title'].includes(tag))continue;
  if(match[0][1]==='/'){if(stack.length>1)stack.pop();continue;}
  const el=new Element(tag);for(const a of match[2].matchAll(/([\w-]+)="([^"]*)"/g))el.setAttribute(a[1],a[2]);stack.at(-1).appendChild(el);if(!['img','input','br','hr'].includes(tag))stack.push(el);
 }
 function setTimeoutFake(fn,ms=0){const id=++serial;timers.set(id,{fn,at:now+ms});return id;}
 function watch(map,name,fn){if(!map.has(name))map.set(name,new Set());map.get(name).add(fn);}
 class ClockDate extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const context=vm.createContext({console,Math,Date:ClockDate,URLSearchParams,AbortController,structuredClone,frameElement:{isConnected:true},performance:{now:()=>now},navigator:{maxTouchPoints:0},innerWidth:1024,innerHeight:630,document,
  location:{search:'',origin:'http://local.test',protocol:'http:',host:'local.test'},localStorage:{getItem:key=>stored.get(key)||null,setItem:(k,v)=>{stored.set(k,String(v));storageWrites.push({key:k,value:String(v)});},removeItem:k=>stored.delete(k)},
  parent:{BoxAPI:{getProfile:()=>parentProfile,adopt:p=>{if(p.account!==parentProfile.account||p.revision<parentProfile.revision)return parentProfile;parentProfile=p;for(const fn of [...(parentEvents.get('box:profile')||[])])fn({});return p;}},document:{querySelector:()=>null},addEventListener:(n,f)=>watch(parentEvents,n,f),removeEventListener:(n,f)=>parentEvents.get(n)?.delete(f),postMessage:(...args)=>parentMessages.push(args),heziCoin:{sync(){}}},
  CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},dispatchEvent:e=>{for(const fn of [...(events.get(e.type)||[])])fn(e);},heziCoin:{notice(){},add:(...a)=>awards.push(a),claimScore:(...a)=>awards.push(a)},
  Image:class{set src(v){this._src=v;this.onload?.();}},Audio:class{play(){return Promise.resolve();}pause(){}},requestAnimationFrame(){},
  setTimeout:setTimeoutFake,clearTimeout:id=>timers.delete(id),setInterval:(fn,ms)=>{const id=setTimeoutFake(fn,ms);timers.get(id).ms=ms;return id;},clearInterval:id=>timers.delete(id),
  addEventListener:(n,f)=>watch(events,n,f),removeEventListener:(n,f)=>events.get(n)?.delete(f),
  fetch:async(url,options)=>{if(url==='/api/session')return{ok:true,status:200,json:async()=>({profile:await session})};requests.push({url,options,body:JSON.parse(options.body),at:now});return{ok:true,json:async()=>({source:'model',decision:{tactic:'defend'}})}}
 });context.window=context;context.BoxSoccerPitch=require('../public/legacy/canvas/soccer/pitch.mjs').createPitch;
 vm.runInContext(fs.readFileSync(path.join(canvas,'../local-api.js'),'utf8'),context,{filename:'local-api.js'});
 vm.runInContext(fs.readFileSync(path.join(canvas,'game-ai.js'),'utf8'),context,{filename:'game-ai.js'});
 vm.runInContext(fs.readFileSync(path.join(canvas,'soccer/soccer.js'),'utf8'),context,{filename:'soccer.js'});
 function advance(ms){const end=now+ms;let count=0;while(true){const item=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!item)break;if(++count>100000)throw Error('timer loop');const[id,t]=item;now=t.at;timers.delete(id);if(t.ms)timers.set(id,{...t,at:now+t.ms});t.fn();}now=end;}
 function event(name){for(const fn of [...(events.get(name)||[])])fn({});}
 advance(0);
 return{context,document,ids,emits,requests,awards,label,stored,storageWrites,parentMessages,advance,event,async ready(){await flush();advance(0);},parentEvent(name){for(const fn of [...(parentEvents.get(name)||[])])fn({});},profile:()=>parentProfile,confirmSession:p=>resolveSession(p),setProfile(p){parentProfile=p;for(const fn of [...(parentEvents.get('box:profile')||[])])fn({});},click:id=>ids.get(id).click()};
}

test('actual soccer renderer builds a local room on first ready and starts six-player model practice on second',async()=>{
 const h=renderer();await h.ready();assert.match(h.ids.get('boardRows').textContent,/还没有球场/);
 h.click('readyBtn');assert.match(h.ids.get('tabLobby').textContent,/^\d{4}$/);assert.equal(h.ids.get('tabField').textContent,'1');assert.match(h.ids.get('seats').textContent,/UI account/);
 h.click('readyBtn');assert.equal(h.ids.get('tabField').textContent,'1'); // hidden lobby is unchanged during countdown
 h.advance(3000);await flush();assert.equal(h.requests.length,1);assert.equal(h.requests[0].body.kind,'soccer');assert.equal(h.requests[0].body.input.players.length,6);assert.equal(h.requests[0].body.input.remaining,180);assert.equal(h.ids.get('lob').classList.contains('on'),false);assert.match(h.label.textContent,/模型防守/);assert.equal(h.awards.length,0);h.event('pagehide');
});

test('actual renderer completes by local clock under zero rewards and can prepare another game',async()=>{
 const h=renderer();await h.ready();h.click('readyBtn');h.click('readyBtn');h.advance(3000);await flush();h.advance(181000);await flush();
 assert.match(h.ids.get('resultHead').textContent,/终场/);assert.equal(h.ids.get('clock').textContent,'0:00');assert.equal(h.ids.get('localReturn').hidden,false);assert.equal(h.awards.length,0);
 h.click('localReturn');assert.equal(h.ids.get('localReturn').hidden,true);h.click('readyBtn');h.advance(3000);await flush();assert.equal(h.requests.at(-1).body.input.remaining,180);h.event('pagehide');
});

test('actual renderer waits for late real soccer session instead of permanently closing on initial scene adoption',async()=>{
 const h=renderer({initialScene:'coffee2'});h.setProfile({...h.profile(),scene:'7',revision:159});h.confirmSession(h.profile());await flush();h.advance(0);
 h.click('readyBtn');assert.match(h.ids.get('tabLobby').textContent,/^\d{4}$/);assert.equal(h.ids.get('tabField').textContent,'1');assert.match(h.ids.get('seats').textContent,/UI account/);
 h.click('readyBtn');h.advance(3000);await flush();assert.equal(h.requests.length,1);assert.equal(h.requests[0].body.input.players.length,6);assert.equal(h.ids.get('lob').classList.contains('on'),false);assert.equal(h.awards.length,0);h.event('pagehide');
});

test('pending session disables actual ready clicks and does not create, start or call a model automatically',async()=>{
 const h=renderer({initialScene:'coffee2'});assert.equal(h.ids.get('readyBtn').disabled,true);assert.match(h.label.textContent,/正在确认球场/);h.click('readyBtn');h.click('readyBtn');assert.equal(h.ids.get('tabLobby').textContent,'');assert.equal(h.requests.length,0);assert.equal(h.emits.filter(e=>e.name==='sc:create').length,0);
 const canonical={...h.profile(),scene:'7',revision:159};h.confirmSession(canonical);await h.ready();
 assert.equal(h.profile().scene,'7');assert.equal(h.ids.get('readyBtn').disabled,false);assert.equal(h.ids.get('tabLobby').textContent,'');assert.equal(h.ids.get('tabField').textContent,'0');assert.equal(h.requests.length,0);h.advance(6000);assert.equal(h.ids.get('lob').classList.contains('on'),true);assert.equal(h.requests.length,0);
 h.click('readyBtn');assert.match(h.ids.get('tabLobby').textContent,/^\d{4}$/);h.click('readyBtn');h.advance(3000);await flush();assert.equal(h.requests.length,1);assert.equal(h.requests[0].body.input.players.length,6);h.event('pagehide');
});

test('late session cannot revive a pending renderer after logout, account switch, other scene or close',async()=>{
 for(const action of ['logout','parent-logout','account','server','in-place-account','scene','pagehide']){
  const h=renderer({initialScene:'coffee2'}),old={...h.profile(),scene:'7',revision:159};h.click('readyBtn');
  if(action==='logout')h.event('box:logout');else if(action==='parent-logout')h.parentEvent('box:logout');else if(action==='account')h.setProfile({...h.profile(),account:'6597355'});else if(action==='server')h.setProfile({...h.profile(),server:'other'});else if(action==='in-place-account'){h.profile().account='6597355';h.setProfile(h.profile());}else if(action==='scene')h.setProfile({...h.profile(),scene:'home'});else h.event('pagehide');
  h.confirmSession(old);await h.ready();h.click('readyBtn');h.advance(10000);await flush();assert.equal(h.ids.get('tabLobby').textContent,'');assert.equal(h.ids.get('tabField').textContent,'0');assert.equal(h.requests.length,0);assert.equal(h.awards.length,0);if(action==='account')assert.equal(h.profile().account,'6597355');if(action==='scene')assert.equal(h.profile().scene,'home');
 }
});

test('wrong cookie DTO identity or scene never creates a room or overwrites the parent account',async()=>{
 for(const field of ['account','server','scene']){
  const h=renderer({initialScene:'coffee2'}),saved={...h.profile(),scene:'7',revision:159,[field]:field==='account'?'6597355':field==='server'?'other':'home'};h.click('readyBtn');h.confirmSession(saved);await h.ready();h.click('readyBtn');h.advance(5000);await flush();assert.equal(h.profile().account,'7121526');assert.equal(h.profile().scene,'coffee2');assert.equal(h.ids.get('tabLobby').textContent,'');assert.equal(h.requests.length,0);
 }
});

test('real local-api late JSON after same-account logout or account switch never writes old storage or parent notification',async()=>{
 for(const action of ['logout','parent-logout','account','server','scene','pagehide','detach']){
  const h=renderer({initialScene:'coffee2'}),old={...h.profile(),scene:'7',revision:159};await flush();
  if(action==='logout')h.event('box:logout');else if(action==='parent-logout')h.parentEvent('box:logout');else if(action==='account')h.setProfile({...h.profile(),account:'6597355'});else if(action==='server')h.setProfile({...h.profile(),server:'other'});else if(action==='scene')h.setProfile({...h.profile(),scene:'home'});else if(action==='detach')h.context.frameElement.isConnected=false;else h.event('pagehide');
  const baseline=[...h.stored];h.confirmSession(old);await h.ready();assert.deepEqual([...h.stored],baseline,action+': late canonical must not rewrite shared storage');assert.equal(h.storageWrites.length,0,action);assert.equal(h.parentMessages.length,0,action);assert.equal(h.context.BoxAPI.getProfile(),null,action);assert.equal(h.ids.get('readyBtn').disabled,true);assert.equal(h.requests.length,0);
 }
});
