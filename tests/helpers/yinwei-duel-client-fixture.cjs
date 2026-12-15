const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const source=fs.readFileSync(path.join(__dirname,'../../public/legacy/canvas/yinwei/yinwei-duels.js'),'utf8');
const cardSource=fs.readFileSync(path.join(__dirname,'../../public/legacy/local-kunta-card.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const clone=value=>JSON.parse(JSON.stringify(value));
const avatar={hair:0,brow:1,eye:0,mouth:0,blush:1,deco:0,hairColor:'#ffffff',skinColor:'#fff4e2',boxColor:'#e2a13c',blushColor:'#ff9aa2'};
const rules={inputHoldMs:250,countdownMs:2700,maxHp:56,attackDamage:10,spinDamage:14,wheelDamage:18,moveSpeed:180,attackCooldownMs:500,reward:null};
const catalog={rules,skillNames:{spin:'急速旋转',wheel:'无敌风火轮'}};
// Server DTO examples. These deliberately supplied values are not a second
// client combat formula, an owned-instance seed or recorded-player statistics.
const combatSnapshot=(patch={})=>({rulesVersion:1,kuntaRevision:7,level:2,
  stats:{base:{stamina:66,strength:6,agility:10},bonus:{stamina:8,strength:3,agility:2},total:{stamina:74,strength:9,agility:12}},
  maxHp:74,attackDamage:13,spinDamage:17,wheelDamage:21,moveSpeed:186,attackCooldownMs:480,
  equipment:{weapon:{itemId:'local:wood',name:'真实木剑'},talisman:{itemId:'local:training-seal',name:'真实修炼印'},auxiliary:Array(12).fill(null)},...patch});
const preparedFighter=(patch={})=>{const combat=patch.combat??null;return {account:'1234567',name:'真正的甲',avatar:clone(avatar),combat,attribute:combat?'普通':null,
  slots:combat?Array.from({length:12},(_,index)=>({index,unlocked:index<6,unlockLevel:index<6?1:index<9?10:20,item:combat.equipment.auxiliary[index]})):[],...patch};};
const preparation=(own=preparedFighter(),patch={})=>({version:1,kind:'live-preview',frozen:false,combatMode:'kunta',own,...patch});
const fighters=(patch={})=>[{account:'1234567',name:'真正的甲',avatar:clone(avatar),x:256,y:510,facing:1,onGround:true,hp:56,maxHp:56,lastInputSequence:0,skillReadyAt:{spin:0,wheel:0},...patch},{account:'7654321',name:'真正的乙',avatar:{...avatar,boxColor:'#123abc'},x:768,y:510,facing:-1,onGround:true,hp:56,maxHp:56,skillReadyAt:{spin:0,wheel:0}}];
function active(patch={}){return {id:'duel-real-server-1',status:'active',phase:'fighting',challenger:{account:'1234567',name:'真正的甲'},recipient:{account:'7654321',name:'真正的乙'},server:1,scene:'meditationRoom',createdAt:100000,expiresAt:130000,startsAt:100000,endedAt:null,endReason:null,winner:null,missionEligible:false,fighters:fighters(),events:[],simulationAt:100000,receipt:null,reward:null,...patch};}
const pending=(patch={})=>active({status:'pending',phase:'invited',startsAt:null,...patch});
function packet(current=null,{revision=1,at=100000,history=[],account='1234567',opponents=[{account:'7654321',name:'真正的乙',avatar:clone(avatar),available:true}],duel,preview,...extra}={}){return {yinweiDuels:{account,revision,current,history,opponents,rules,reward:null,
  preparation:preview??preparation(preparedFighter({account,name:account==='7654321'?'真正的乙':'真正的甲'}))},serverTime:at,...(duel?{duel}:{}),...extra};}
function setup({scene='meditationRoom',view:initialView='prepare',deferAssets=false,nonceUnavailable=false,deferPreparationArt}={}){
  let now=100000,nextTimer=0,profile={account:'1234567',name:'真正的甲',server:1,scene,coins:2718,revision:0},view=initialView,entered=0,left=0,legacyEscapes=0,legacyClicks=0;
  const requests=[],timers=new Map(),draws=[],assets=[],images=[],listTargets=[],leaveOptions=[];
  class Events{
    constructor(){this.events={};listTargets.push(this);}
    addEventListener(type,fn,options){(this.events[type]??=[]).push({fn,capture:options===true||options?.capture===true});}
    removeEventListener(type,fn,options){const capture=options===true||options?.capture===true;this.events[type]=(this.events[type]||[]).filter(item=>item.fn!==fn||item.capture!==capture);}
    emit(type,props={}){const event={type,target:this,defaultPrevented:false,immediateStopped:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},stopImmediatePropagation(){this.immediateStopped=true;},...props};const callbacks=[...(this.events[type]||[])].sort((a,b)=>Number(b.capture)-Number(a.capture));for(const item of callbacks){if(event.immediateStopped)break;item.fn(event);}return event;}
    count(type){return (this.events[type]||[]).length;}
  }
  const descendants=value=>value.children.flatMap(child=>[child,...descendants(child)]);
  function matches(value,selector){selector=selector.trim();if(selector.startsWith('.'))return value.className.split(/\s+/).includes(selector.slice(1));if(selector.startsWith('#'))return value.id===selector.slice(1);if(selector==='button:not(:disabled)')return value.tagName==='BUTTON'&&!value.disabled;const match=/^\[data-([\w-]+)="([^"]+)"\]$/.exec(selector);if(match)return value.dataset[match[1].replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase())]===match[2];return value.tagName===selector.toUpperCase();}
  class Element extends Events{
    constructor(tag){super();this.tagName=tag.toUpperCase();this.className='';this.children=[];this.parentNode=null;this.attributes={};this.dataset={};this.disabled=false;this._text='';this.style={setProperty(key,value){this[key]=String(value);},removeProperty(key){delete this[key];}};const that=this;this.classList={contains(name){return that.className.split(/\s+/).includes(name);},add(...names){that.className=[...new Set([...that.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove(...names){that.className=that.className.split(/\s+/).filter(name=>name&&!names.includes(name)).join(' ');},toggle(name,on){on=on??!this.contains(name);this[on?'add':'remove'](name);return on;}};}
    get isConnected(){return this===document.body||!!this.parentNode?.isConnected;}
    get childNodes(){return this.children;}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}set textContent(value){this._text=String(value);this.replaceChildren();}
    append(...nodes){for(const child of nodes){child.remove();child.parentNode=this;this.children.push(child);}}replaceChildren(...nodes){for(const child of this.children)child.parentNode=null;this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
    contains(value){return value===this||descendants(this).includes(value);}matches(selector){return matches(this,selector);}closest(selector){let value=this;while(value){if(matches(value,selector))return value;value=value.parentNode;}return null;}
    setAttribute(key,value){this.attributes[key]=String(value);}getAttribute(key){return this.attributes[key]??null;}
    focus(){document.activeElement=this;}
    querySelectorAll(selector){const values=descendants(this).filter(value=>selector.split(',').some(choice=>matches(value,choice)));Object.defineProperty(values,'find',{value:undefined});return values;}querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    click(){if(!this.disabled)return this.emit('click');}getContext(){return {drawImage(){}};}setPointerCapture(){}
  }
  const document=new Events();document.body=new Element('body');document.activeElement=document.body;document.createElement=tag=>new Element(tag);document.getElementById=id=>document.body.querySelector('#'+id);document.querySelector=selector=>document.body.querySelector(selector);
  const create=(tag,id,cls,parent=document.body)=>{const element=new Element(tag);element.id=id;element.className=cls||'';parent.append(element);return element;};
  const app=create('div','app'),battle=create('section','screen-battle','',app),result=create('div','result-mask','hidden',app);create('img','bt-arena','',battle);
  for(const side of ['me','en']){const holder=create('div','bt-'+side,'fighter-holder '+(side==='en'?'enemy':'me'),battle),canvas=create('canvas','bt-'+side+'-cv','fighter-cv',holder);canvas.width=150;canvas.height=190;create('div','bt-'+side+'-fx','fx-layer',holder);create('canvas','bt-'+side+'-portrait','',battle);for(const suffix of ['name','lv','hp','num','slots'])create('div','bt-'+side+'-'+suffix,'',battle);}
  for(const id of ['battle-log','battle-countdown','battle-skill'])create('div',id,'hidden',battle);
  for(const id of ['battle-close','battle-skip'])create('button',id,'btn',battle).addEventListener('click',()=>legacyClicks++);
  create('div','battle-skip-dialog','hidden',battle);create('p','','episode2-mode-note',battle).textContent='原演练说明';
  for(const id of ['result-title','rs-me-name','rs-en-name','rs-me-hp','rs-en-hp','result-rewards'])create('div',id,'',result);create('button','result-ok','',result).addEventListener('click',()=>legacyClicks++);create('div','','result-reward-hd',result).textContent='原演练奖励';create('p','','episode2-result-note',result).textContent='原演练结算';
  document.addEventListener('keydown',event=>{if(event.key==='Escape')legacyEscapes++;});
  const parent=new Events(),root=new Events();Object.assign(root,{document,console,crypto:nonceUnavailable?{}:crypto,performance:{now:()=>now},BoxSave:new Proxy({},{get(){throw Error('Do not inspect local BoxSave');}}),Store:new Proxy({},{get(){throw Error('Do not inspect local demonstration Store');}}),Battle:new Proxy({},{get(){throw Error('Do not inspect local Battle');}}),confirm(){throw Error('Real duel preparation must not call native confirm');},alert(){throw Error('Real duel preparation must not call native alert');}});root.window=root;
  if(deferPreparationArt!==undefined)root.Image=class{constructor(){this.naturalWidth=0;this.naturalHeight=0;images.push(this);}set src(value){this._src=String(value);if(!deferPreparationArt)queueMicrotask(()=>this.load());}get src(){return this._src;}load(width=64,height=64){this.naturalWidth=width;this.naturalHeight=height;this.onload?.();}error(){this.onerror?.();}decode(){return this.naturalWidth>0?Promise.resolve():Promise.reject(Error('Image not ready'));}};
  function timer(fn,ms,repeat){const id=++nextTimer;timers.set(id,{fn,at:now+ms,ms,repeat});return id;}Object.assign(root,{setTimeout:(fn,ms)=>timer(fn,ms,false),clearTimeout:id=>timers.delete(id),setInterval:(fn,ms)=>timer(fn,ms,true),clearInterval:id=>timers.delete(id)});
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../public/legacy/canvas/yinwei/battle-loading.js'),'utf8'),root);
  vm.runInNewContext(cardSource,root);vm.runInNewContext(source,root);const api=root.BoxYinweiDuels;
  const options={container:app,eventTarget:parent,getProfile:()=>profile,getView:()=>view,request(url,opts){return new Promise((resolve,reject)=>requests.push({url,options:opts,resolve,reject}));},drawAvatar(canvas,value){draws.push({id:canvas?.id,avatar:clone(value)});},prepareAssets(arena,advance){return new Promise((resolve,reject)=>{assets.push({arena,advance,resolve,reject});if(!deferAssets)resolve();});},enterBattle(){api.onRoute('battle');view='battle';entered++;},leaveBattle(options){const next=options?.keepOpen?'dojo':'prepare';leaveOptions.push(options?clone(options):null);api.onRoute(next);view=next;left++;}};
  api.init(options);
  const fixture={api,context:root,parent,document,requests,draws,assets,images,leaveOptions,options,get:s=>document.querySelector(s),button:label=>Array.from(document.body.querySelectorAll('button')).find(value=>value.getAttribute('aria-label')===label),get profile(){return profile;},get now(){return now;},get entered(){return entered;},get left(){return left;},get view(){return view;},get legacyEscapes(){return legacyEscapes;},get legacyClicks(){return legacyClicks;},get timerCount(){return timers.size;},get keyListenerCount(){return document.count('keydown')+document.count('keyup')-1;},emit(type,detail){parent.emit(type,{detail});},update(patch,{emit=true}={}){profile={...profile,...patch};if(emit)parent.emit('box:profile',{detail:profile});},route(name){api.onRoute(name);view=name;},key(type,key,code=key,target=document.body){return document.emit(type,{key,code,target});},ack(request,value){request.resolve(clone(value));},advance(ms){const limit=now+ms;for(;;){const first=[...timers].filter(([,item])=>item.at<=limit).sort((a,b)=>a[1].at-b[1].at)[0];if(!first)break;const [id,item]=first;now=item.at;if(item.repeat)item.at+=item.ms;else timers.delete(id);item.fn();}now=limit;},async load(value=packet(),options={}){const task=api.open(options);await settle();const cat=requests.find(req=>req.url.endsWith('/catalog'));if(cat&&!cat.answered){cat.answered=true;fixture.ack(cat,catalog);await settle();}const read=requests.at(-1);if(read.url!=='/api/yinwei/duels')throw Error('Expected private duel read');fixture.ack(read,value);await task;await settle();return value;}};
  return fixture;
}
module.exports={setup,settle,clone,avatar,rules,catalog,combatSnapshot,preparedFighter,preparation,fighters,active,pending,packet};
