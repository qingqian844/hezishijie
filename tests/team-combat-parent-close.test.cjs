const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const legacy=path.resolve(__dirname,'../public/legacy');
const source=fs.readFileSync(path.join(legacy,'local-game.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));

// Execute the complete production parent IIFE and both unchanged team modules.
// The DOM/API fixture supplies no score, winner, reward or combat simulation.
function fixture(){
 const nodes=new Map(),listeners=new Map(),documentListeners=new Map(),timeouts=new Map(),intervals=new Map(),requests=[];let document,serial=0,deferNext=false,socialToggles=0;
 const descendants=n=>n.children.flatMap(c=>[c,...descendants(c)]);
 const match=(e,s)=>s.split(',').some(s=>{s=s.trim();return s[0]==='#'?e.id===s.slice(1):s[0]==='.'?e.classes.has(s.slice(1)):e.tagName===s.toUpperCase();});
 class Element{
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.parentNode=null;this.children=[];this.events={};this.selector='';this.id='';this.dataset={dir:'5'};this.attrs=new Map();this.classes=new Set();this.value='';this.innerHTML='';this._text='';this.style={left:'512px',top:'400px',display:'none',setProperty(k,v){this[k]=v;}};this.classList={contains:v=>this.classes.has(v),add:(...v)=>v.forEach(v=>this.classes.add(v)),remove:(...v)=>v.forEach(v=>this.classes.delete(v)),toggle:(v,on)=>{on??=!this.classes.has(v);on?this.classes.add(v):this.classes.delete(v);}};if(this.tagName==='IFRAME')this.contentWindow={};}
  get className(){return [...this.classes].join(' ');}set className(v){this.classes=new Set(String(v).split(' ').filter(Boolean));}get isConnected(){return this===document.body||!!this.parentNode?.isConnected;}
  get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}set textContent(v){this._text=String(v);this.replaceChildren();}
  setAttribute(k,v){this.attrs.set(k,String(v));}getAttribute(k){return this.attrs.get(k)??null;}removeAttribute(k){this.attrs.delete(k);}addEventListener(k,f){(this.events[k]??=[]).push(f);}
  matches(s){return match(this,s);}closest(s){for(let n=this;n;n=n.parentNode)if(match(n,s))return n;return null;}
  querySelectorAll(s){return descendants(this).filter(n=>match(n,s));}querySelector(s){return this.querySelectorAll(s)[0]||null;}
  append(...elements){for(const e of elements){e.remove?.();e.parentNode=this;this.children.push(e);}}appendChild(e){this.append(e);return e;}prepend(e){e.remove?.();e.parentNode=this;this.children.unshift(e);}
  replaceChildren(...elements){for(const e of this.children)e.parentNode=null;this.children=[];this.append(...elements);}remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(e=>e!==this);this.parentNode=null;if(document.activeElement===this)document.activeElement=document.body;}
  focus(){document.activeElement=this;}contains(e){return this===e||this.children.some(c=>c.contains?.(e));}getAnimations(){return [];}getBoundingClientRect(){return {top:0,left:0,width:1024,height:630};}get offsetWidth(){return 50;}
 }
 function node(s){const found=descendants(document.body).find(e=>match(e,s));if(found)return found;if(!nodes.has(s)){const e=new Element();e.selector=s;if(/^#[\w-]+$/.test(s))e.id=s.slice(1);nodes.set(s,e);document.body.append(e);}return nodes.get(s);}
 document={body:new Element('body'),hidden:false,querySelector:s=>['.swal-overlay--show-modal','#coffee-stair-foreground','#game2 iframe'].includes(s)?null:node(s),querySelectorAll:()=>[],getElementById:id=>descendants(document.body).find(e=>e.id===id)||null,createElement:t=>new Element(t),createTextNode:t=>({textContent:t,children:[]}),addEventListener(k,f){(documentListeners.get(k)||documentListeners.set(k,[]).get(k)).push(f);}};document.activeElement=document.body;
 class Event{constructor(type,options={}){this.type=type;Object.assign(this,options);}preventDefault(){this.defaultPrevented=true;}stopPropagation(){this.stopped=true;}stopImmediatePropagation(){this.stopped=true;}}
 let profile={account:'parent-close-test',name:'Parent Close Test',skin:'lightblue',coins:120,sound:true,outfit:{hat:'default'},inventory:{caps:[],items:[],transports:[],spirits:[]},revision:7,server:3,scene:'coffee2',x:512,y:400,direction:5};
 const swal=()=>Promise.resolve(false);swal.close=()=>{};
 const context={document,CustomEvent:Event,console,crypto:globalThis.crypto,location:{origin:'http://localhost',search:''},swal,performance:{now:()=>0},getComputedStyle:e=>e.style,fetch:async()=>({json:async()=>Array(8).fill('<path></path>')}),setTimeout(f,d){const id=++serial;timeouts.set(id,{f,d});return id;},clearTimeout:id=>timeouts.delete(id),setInterval(f,d){const id=++serial;intervals.set(id,{f,d});return id;},clearInterval:id=>intervals.delete(id),requestAnimationFrame:()=>0,cancelAnimationFrame(){},localStorage:new Proxy({},{get(){throw Error('No localStorage authority');}}),addEventListener(k,f){listeners.set(k,[...(listeners.get(k)||[]),f]);},removeEventListener(k,f){listeners.set(k,(listeners.get(k)||[]).filter(n=>n!==f));},dispatchEvent(e){for(const f of [...(listeners.get(e.type)||[])]){f(e);if(e.stopped)break;}},BoxAudio:{setMuted(){},leaveGame(){},enterGame(){}},BoxInventory:{applyHat(){},refresh(){},init(){}},BoxOnline:{ready:false,room:null,profileChanged(){}},BoxAPI:{getProfile:()=>profile,adopt:p=>(profile=p),refresh:async()=>profile,request(url,options){requests.push({url,options});if(url!=='/api/teams/combat')throw Error('Unexpected request '+url);const result={profile:{...profile},combat:null};if(deferNext){deferNext=false;return new Promise(resolve=>requests.at(-1).resolve=()=>resolve(result));}return Promise.resolve(result);}},BoxScenes:{current:'coffee2',scenes:{coffee2:{}},load(scene){this.current=scene;context.onSceneChanged(scene,scene);context.dispatchEvent(new Event('box:scenechanged',{detail:{id:scene}}));return true;}}};context.window=context;context.top={location:{replace(){throw Error('Unexpected login navigation');}}};
 vm.createContext(context);vm.runInContext(source,context,{filename:'production-local-game.js'});context.BoxSocial={close(){},toggle(){socialToggles++;}};
 for(const file of ['local-teams.js','team-combat-assets/client.js'])vm.runInContext(fs.readFileSync(path.join(legacy,file),'utf8'),context,{filename:file});
 const baselineListeners=()=>[...listeners].reduce((n,[k,v])=>n+v.length,0),initialListeners=baselineListeners();
 return {window:context,node,document,intervals,requests,get socialToggles(){return socialToggles;},pendingListeners:()=>baselineListeners()-initialListeners,
  open:()=>context.BoxTeams.openCombat(),defer(){deferNext=true;},keyboard(key,target=document.body){const e=new Event('keydown',{key,target});for(const f of documentListeners.get('keydown')||[])f(e);return e;},mapClick(target){const e=new Event('click',{target,clientX:800,clientY:450});for(const f of node('#mapContainer').events.click||[])f(e);return e;}};
}
function assertClosed(x){assert.equal(x.window.BoxTeamCombat.visible,false);assert.equal(x.document.getElementById('teamCombatLayer'),null);assert.equal(x.intervals.size,0);assert.equal(x.pendingListeners(),0);}

test('real parent closePanels removes the real lazy team window, poll and listeners; a late read cannot revive it',async()=>{
 const x=fixture();await x.open();assert.equal(x.window.BoxTeamCombat.visible,true);assert.ok(x.document.getElementById('teamCombatLayer'));assert.equal(x.intervals.size,1);x.window.BoxGame.closePanels();assertClosed(x);
 x.defer();const opening=x.open();assert.equal(x.window.BoxTeamCombat.visible,true);x.window.BoxGame.closePanels();assertClosed(x);x.requests.at(-1).resolve();assert.equal(await opening,false);await flush();assertClosed(x);
});

test('actual backpack click closes team combat and preserves both open and close toggle behavior',async()=>{
 const x=fixture();await x.open();x.node('#backpack').onclick();assertClosed(x);assert.equal(x.node('#backpackPic').style.display,'block');x.node('#backpack').onclick();assert.equal(x.node('#backpackPic').style.display,'none');assertClosed(x);
});

test('actual map, action, magic, friends and chat-record controls clean team combat and retain their own toggles',async()=>{
 const x=fixture();for(const [trigger,panel]of [['#openMap','#worldMap'],['#action','#actionPanel'],['#magicProps','#magicPanel'],['#openChatRecord','#chatRecord']]){await x.open();x.node(trigger).onclick();assertClosed(x);assert.equal(x.node(panel).style.display,'block',trigger);x.node(trigger).onclick();assert.equal(x.node(panel).style.display,'none',trigger);}await x.open();x.node('#openMaimai').onclick();assertClosed(x);assert.equal(x.socialToggles,1);
});

test('open team combat blocks parent arrow movement and stage clicks; closing restores normal arrow movement',async()=>{
 const x=fixture(),player=x.node('#move');await x.open();const before={left:player.style.left,top:player.style.top};x.keyboard('ArrowRight');x.mapClick(x.document.getElementById('teamCombatLayer'));assert.deepEqual({left:player.style.left,top:player.style.top},before);x.window.BoxGame.closePanels();assertClosed(x);x.keyboard('ArrowRight');assert.equal(parseFloat(player.style.left),parseFloat(before.left)+40);x.window.BoxGame.stop();
});
