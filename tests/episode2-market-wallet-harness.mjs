// Independent fixture: actual farm/wallet/catalog and actual game Escape handlers.
// DOM, transport, timers and account profiles are synthetic. No HTTP/DB/network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const BASE_CANDIDATE_ROOT=path.resolve(process.env.BASE_CANDIDATE_ROOT||fileURLToPath(new URL('../',import.meta.url)));
export const settle=async()=>{await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));};
export const plain=value=>value==null?value:JSON.parse(JSON.stringify(value));
export const RULES=Object.freeze({initialBalance:0,coinsPerCrystal:1000,towerSkipCost:2,singlePlayerOnly:true});

export async function createMarketWalletFixture({candidateRoot=BASE_CANDIDATE_ROOT,profile:initialProfile,serviceMode='actual',farmSnapshot=null,savedSession=[]}={}){
 const sources=Object.fromEntries(['local-farm-art.js','local-farm-supplies.js','local-farm.js','local-box-crystals.js','local-game.js'].map(name=>[name,path.join(candidateRoot,'public/legacy',name)]));
 const {lifeCatalog}=await import(pathToFileURL(path.join(candidateRoot,'server/life-catalog.mjs')).href);
 const catalog=plain(lifeCatalog()),requests=[],adoptions=[],hostEvents=[],errors=[],registrations=new WeakMap(),intervals=new Map(),timeouts=new Map(),storage=new Map(savedSession);
 let profile={account:'7121526',server:1,scene:'farm',visitOwner:null,visitTeamId:null,name:'市场测试甲',coins:12000,revision:1,...plain(initialProfile||{})},uuid=0,timer=0,now=1780000000000;
 let document,context;
 const listeners=target=>{if(!registrations.has(target))registrations.set(target,new Map());return registrations.get(target);};
 function targetAPI(target){
  target.addEventListener=(type,fn,options={})=>{const capture=typeof options==='boolean'?options:!!options.capture,list=listeners(target).get(type)||[];if(!list.some(row=>row.fn===fn&&row.capture===capture))list.push({fn,capture,once:!!options.once});listeners(target).set(type,list);};
  target.removeEventListener=(type,fn,options={})=>{const capture=typeof options==='boolean'?options:!!options.capture;listeners(target).set(type,(listeners(target).get(type)||[]).filter(row=>row.fn!==fn||row.capture!==capture));};
  target.dispatchEvent=event=>!dispatch(target,event.type,event).defaultPrevented;return target;
 }
 function invoke(target,event,capture){event.currentTarget=target;for(const row of [...(listeners(target).get(event.type)||[])]){if(row.capture!==capture)continue;if(row.once)target.removeEventListener(event.type,row.fn,{capture});row.fn.call(target,event);if(event.immediateStopped)break;}}
 function dispatch(target,type,options={}){
  const event={...options,type,target,bubbles:options.bubbles??!['focus','blur','pointerenter','pointerleave'].includes(type),defaultPrevented:false,stopped:false,immediateStopped:false,
   preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},stopImmediatePropagation(){this.stopped=true;this.immediateStopped=true;}};
  const route=[target];if(target instanceof Element){for(let node=target.parentNode;node;node=node.parentNode)route.push(node);if(target.isConnected)route.push(document,context);}else if(target===document)route.push(context);
  for(const item of route.slice(1).reverse()){invoke(item,event,true);if(event.stopped)return event;}
  invoke(target,event,true);if(!event.immediateStopped)invoke(target,event,false);
  if(event.bubbles&&!event.stopped)for(const item of route.slice(1)){invoke(item,event,false);if(event.stopped)break;}
  return event;
 }
 const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
 function simple(node,selector){
  selector=selector.trim();if(selector==='*')return true;
  if(selector.endsWith(':not(:disabled)')){if(node.disabled)return false;selector=selector.slice(0,-':not(:disabled)'.length);}
  else if(selector.endsWith(':disabled')){if(!node.disabled)return false;selector=selector.slice(0,-9);}
  const attributes=[...selector.matchAll(/\[([\w-]+)(?:=['"]?([^\]'"\s]+)['"]?)?\]/g)];
  selector=selector.replace(/\[[^\]]*\]/g,'');
  for(const [,name,value]of attributes){const actual=name.startsWith('data-')?node.dataset[name.slice(5).replace(/-([a-z])/g,(_,v)=>v.toUpperCase())]:node.getAttribute(name);if(actual==null||value!==undefined&&String(actual)!==value)return false;}
  const id=selector.match(/#([\w-]+)/)?.[1];if(id&&node.id!==id)return false;
  const classes=[...selector.matchAll(/\.([\w-]+)/g)].map(row=>row[1]);if(classes.some(name=>!node.className.split(/\s+/).includes(name)))return false;
  const tag=selector.match(/^[\w-]+/)?.[0];return !tag||node.tagName.toLowerCase()===tag.toLowerCase();
 }
 function matches(node,selector){return selector.split(',').some(choice=>{const parts=choice.trim().split(/\s+/);if(!simple(node,parts.pop()))return false;let ancestor=node.parentNode;while(parts.length){const part=parts.pop();while(ancestor&&!simple(ancestor,part))ancestor=ancestor.parentNode;if(!ancestor)return false;ancestor=ancestor.parentNode;}return true;});}
 class Element{
  constructor(tag){this.tagName=String(tag).toUpperCase();this.id='';this.className='';this.children=[];this.parentNode=null;this.dataset={};this.attributes={};this.style={setProperty(name,value){this[name]=value;}};this._text='';this.disabled=false;this.hidden=false;this.value='';this.tabIndex=-1;targetAPI(this);
   this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(name=>!names.includes(name)).join(' ');},contains:name=>this.className.split(/\s+/).includes(name),toggle:(name,force)=>{const present=this.classList.contains(name),next=force===undefined?!present:!!force;next?this.classList.add(name):this.classList.remove(name);return next;}};
  }
  get isConnected(){return this===document?.body||!!this.parentNode?.isConnected;}
  get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}set textContent(value){this.replaceChildren();this._text=String(value);}
  get innerHTML(){return this.textContent;}set innerHTML(value){this.textContent=value;}
  append(...nodes){for(let node of nodes){if(typeof node==='string'){const text=new Element('#text');text.textContent=node;node=text;}if(node.parentNode)node.remove();node.parentNode=this;this.children.push(node);}}
  appendChild(node){this.append(node);return node;}
  replaceChildren(...nodes){for(const child of this.children)child.parentNode=null;this.children=[];this._text='';this.append(...nodes);}
  remove(){if(this.contains(document.activeElement))document.activeElement=document.body;if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(node=>node!==this);this.parentNode=null;}
  contains(node){return node===this||descendants(this).includes(node);}
  setAttribute(name,value){if(name==='id')this.id=String(value);else if(name==='class')this.className=String(value);else if(name.startsWith('data-'))this.dataset[name.slice(5).replace(/-([a-z])/g,(_,v)=>v.toUpperCase())]=String(value);this.attributes[name]=String(value);}
  getAttribute(name){if(name==='id')return this.id||null;if(name==='class')return this.className||null;if(name.startsWith('data-'))return this.dataset[name.slice(5).replace(/-([a-z])/g,(_,v)=>v.toUpperCase())]??null;return this.attributes[name]??null;}
  removeAttribute(name){delete this.attributes[name];if(name==='inert')this.inert=false;}
  querySelectorAll(selector){return descendants(this).filter(node=>matches(node,selector));}querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  matches(selector){return matches(this,selector);}closest(selector){for(let node=this;node;node=node.parentNode)if(matches(node,selector))return node;return null;}
  getBoundingClientRect(){return {left:0,top:0,width:1024,height:630,right:1024,bottom:630};}
  fire(type,options={}){return dispatch(this,type,options);}click(){if(!this.disabled)return this.fire('click');}
  focus(){if(!this.isConnected||this.disabled||document.activeElement===this)return;const previous=document.activeElement;document.activeElement=this;if(previous){dispatch(previous,'blur',{relatedTarget:this});dispatch(previous,'focusout',{relatedTarget:this});}dispatch(this,'focus',{relatedTarget:previous});dispatch(this,'focusin',{relatedTarget:previous});}
  blur(){if(document.activeElement===this)document.body.focus();}
 }
 document=targetAPI({readyState:'complete',hidden:false,createElement:tag=>new Element(tag),createTextNode:text=>{const node=new Element('#text');node.textContent=text;return node;},querySelector:selector=>document.body.querySelector(selector),querySelectorAll:selector=>document.body.querySelectorAll(selector),getElementById:id=>document.body.querySelector('#'+id)});
 document.body=new Element('body');document.activeElement=document.body;
 context=targetAPI({document,console:{...console,error(...args){errors.push(args);}},Promise,Uint8Array,Date,Math,performance:{now:()=>now},
  crypto:{randomUUID:()=>`12345678-1234-4234-8234-${String(++uuid).padStart(12,'0')}`},
  CustomEvent:class{constructor(type,options={}){this.type=type;this.detail=options.detail;this.bubbles=options.bubbles??false;}},
  sessionStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key)},
  setInterval(fn,delay){const id=++timer;intervals.set(id,{fn,delay});return id;},clearInterval:id=>intervals.delete(id),
  setTimeout(fn,delay){const id=++timer;timeouts.set(id,{fn,delay});return id;},clearTimeout:id=>timeouts.delete(id),
  getComputedStyle:()=>({left:'0',top:'0'}),BoxGame:{stop(){},moveTo(){},openFrame(...args){hostEvents.push({kind:'frame',args});}},
 });context.window=context;context.parent=context;
 const emit=(type,detail)=>context.dispatchEvent(new context.CustomEvent(type,{detail}));
 const api={getProfile:()=>profile,adopt(value){if(!value?.account)return profile;const same=value.account===profile.account&&value.server===profile.server;if(same&&Number.isSafeInteger(value.revision)&&value.revision<profile.revision)return profile;profile=plain(value);adoptions.push(plain(profile));emit('box:profile',profile);return profile;},
  request(url,options={}){const record={url,options:plain(options),scope:plain(profile),settled:false};const promise=new Promise((resolve,reject)=>{record.resolve=value=>{assert.equal(record.settled,false,'response delivered once');record.settled=true;resolve(value);};record.reject=error=>{assert.equal(record.settled,false,'response delivered once');record.settled=true;reject(error);};});requests.push(record);return promise.then(data=>{if(data.profile&&options.adoptProfile!==false)api.adopt(data.profile);return data;});}};
 context.BoxAPI=api;context.BoxScenes={current:'farm',load(id){this.current=id;profile={...profile,scene:id,revision:profile.revision+1};emit('box:profile',profile);emit('box:scenechanged',{id});}};
 const vmContext=vm.createContext(context);
 vm.runInContext(fs.readFileSync(sources['local-box-crystals.js'],'utf8'),vmContext,{filename:sources['local-box-crystals.js']});
 // The same-context operation matters: on this Node VM, deleting only the
 // outer sandbox property leaves the context's window binding installed.
 if(serviceMode==='missing'){assert.equal(vm.runInContext('delete window.BoxCrystals',vmContext),true);assert.equal(vm.runInContext('typeof window.BoxCrystals',vmContext),'undefined');}
 else if(serviceMode==='legacy')context.BoxCrystals={capture(){return {};},open(){hostEvents.push({kind:'legacy-open'});},close(){hostEvents.push({kind:'legacy-close'});}};
 vm.runInContext(fs.readFileSync(sources['local-farm-art.js'],'utf8'),vmContext,{filename:sources['local-farm-art.js']});
 vm.runInContext(fs.readFileSync(sources['local-farm-supplies.js'],'utf8'),vmContext,{filename:sources['local-farm-supplies.js']});
 vm.runInContext(fs.readFileSync(sources['local-farm.js'],'utf8'),vmContext,{filename:sources['local-farm.js']});
 // Execute the actual game callbacks. This preserves document closeAll before
 // wallet window keydown, including an exchange mask that is a farm sibling.
 const gameSource=fs.readFileSync(sources['local-game.js'],'utf8'),lines=gameSource.split(/\r?\n/);
 const closeLine=lines.filter(line=>line.trim().startsWith('function closeAll(){'));
 const keyLine=lines.filter(line=>line.trim().startsWith("document.addEventListener('keydown',")&&line.includes('BoxFarm?.handleKeydown'));
 assert.equal(closeLine.length,1,'one actual game closeAll declaration');assert.equal(keyLine.length,1,'one actual game document keydown registration');
 // 快捷聊天和职业面板不在农场钱包夹具内；仍执行真正的 closeAll。
 context.closeQuick=()=>{};context.cancelCareer=()=>{};
 context.panels=[];context.hide=()=>{};context.invalidateNpcPresentation=()=>{hostEvents.push({kind:'game-closeAll'});};context.npcKeydown=()=>false;context.$=()=>null;context.player=document.body;context.moveTo=(...args)=>{hostEvents.push({kind:'game-move',args});};
 // 来信浮层先接住 Esc。保留真实关闭逻辑，免得测试漏掉优先级或根本没走到农场。
 const first=lines.findIndex(line=>line.trim()==='function closeFeedback(){');
 const end=lines.findIndex(line=>line.trim().startsWith('function openFeedback('));
 assert.ok(first>=0&&end>first,'actual game feedback close declaration');
 context.feedbackSheet=null;
 vm.runInContext([...lines.slice(first,end),closeLine[0],keyLine[0]].join('\n'),vmContext,{filename:sources['local-game.js']+':actual-closeAll-and-document-keydown'});
 const farmFor=(account=profile.account)=>({owner:{account,name:'测试农场'},level:9,xp:500,nextLevelXp:1000,levelStartXp:360,water:8,sun:8,magicCrystals:3,seeds:{},produce:{},breeding:[],butterflies:[],visitors:[],tap:{leaking:false},plots:Array.from({length:12},(_,id)=>({id,unlocked:true,cropId:null,stage:0,ready:false,watered:false,sunned:false}))});
 const h={context,document,requests,adoptions,hostEvents,errors,catalog,sources,farm:context.BoxFarm,get wallet(){return context.BoxCrystals;},plain,settle,
  get profile(){return plain(profile);},get:selector=>document.querySelector(selector),all:selector=>document.querySelectorAll(selector),
  label(text){return document.querySelectorAll('button').find(node=>node.getAttribute('aria-label')===text);},
  posts(){return requests.filter(row=>row.options.method==='POST');},walletReads(){return requests.filter(row=>row.url==='/api/box-crystals'&&row.options.method!=='POST');},pendingWalletReads(){return this.walletReads().filter(row=>!row.settled);},
  walletData(balance=17,{request,revision=1,profile:nextProfile}={}){return {profile:plain(nextProfile||request?.scope||profile),boxCrystals:{balance,revision,rules:plain(RULES)}};},
  async replyWallet(request,data){assert.ok(request,'actual wallet request required');request.resolve(data);await settle();},
  async replyWalletReads(balance=17,revision=1){for(const request of this.pendingWalletReads())request.resolve(this.walletData(balance,{request,revision}));await settle();},
  async seedWallet(balance=17,revision=1){assert.equal(this.wallet.accept(this.walletData(balance,{revision})),true,'actual wallet public accept');await settle();},
  async rejectWalletReads(error=Object.assign(Error('offline fixture read failed'),{status:503})){for(const request of this.pendingWalletReads())request.reject(error);await settle();},
  setProfile(patch){api.adopt({...profile,...plain(patch),revision:patch.revision??profile.revision+1});},
  async loadFarmReads(){for(let pass=0;pass<8;pass++){let count=0;for(const row of requests.filter(r=>!r.settled)){if(row.url==='/api/life/catalog'){row.resolve(plain(catalog));count++;}else if(row.url==='/api/farm'||row.url.startsWith('/api/farm?')){const owner=new URL('http://local.test'+row.url).searchParams.get('owner')||row.scope.account;row.resolve({farm:farmSnapshot&&owner===farmSnapshot.owner?.account?plain(farmSnapshot):farmFor(owner),profile:plain(row.scope),serverTime:now,readOnly:owner!==row.scope.account});count++;}}await settle();if(!count)return;}throw Error('unbounded farm fixture read loop');},
  showMarket(){assert.equal(this.farm.showMarket(),true,'actual public market opens');return this.get('.farm-market-dialog');},
  key(key,target=document.activeElement||document.body,properties={}){return dispatch(target,'keydown',{key,...properties});},
  windowEvent(type,properties={}){return dispatch(context,type,{bubbles:false,...properties});},
  scene(id){context.BoxScenes.load(id);},setOwner(owner){this.farm.setOwner(owner);},
  exchangePosts(){return this.posts().filter(row=>row.url==='/api/box-crystals/exchange');},
  exchangeReply(request,{balanceBefore=17,walletRevision=2,profile:nextProfile,replayed=false}={}){const body=request.options.body,quantity=body.quantity,p=plain(nextProfile||{...request.scope,coins:request.scope.coins-quantity*1000,revision:request.scope.revision+1});return {profile:p,boxCrystals:{balance:balanceBefore+quantity,revision:walletRevision,rules:plain(RULES)},receipt:{id:'fixture-exchange-'+body.requestId,kind:'exchange',requestId:body.requestId,quantity,coinsPerCrystal:1000,coinsSpent:quantity*1000,crystalsAdded:quantity,balanceBefore,balanceAfter:balanceBefore+quantity,walletRevision,createdAt:now},replayed};},
  async replyBuy(request){const body=request.options.body,row=catalog.seeds.find(seed=>String(seed.id)===String(body.seedId||body.cropId));assert.ok(row);const farm=farmFor(request.scope.account);farm.seeds[row.id]=body.quantity;request.resolve({farm,profile:{...request.scope,coins:request.scope.coins-row.seedPrice*body.quantity,revision:request.scope.revision+1},serverTime:now,purchase:{cropId:row.cropId||row.id,seedId:body.seedId,quantity:body.quantity,cost:row.seedPrice*body.quantity}});await settle();},
  cleanup(){this.windowEvent('pagehide');},
 };
 await h.loadFarmReads();return h;
}
