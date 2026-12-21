const {randomUUID}=require('node:crypto');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=['local-farm-art.js','local-farm.js'].map(name=>fs.readFileSync(path.join(__dirname,'../public/legacy',name),'utf8')).join('\n');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const catalogue={crops:[
  {id:'22000002',key:'strawberry',name:'草莓',level:1,seedPrice:12,sellPrice:9,growthMs:45000,yield:2,xp:2},
  {id:'22000001',key:'cotton',name:'棉花',level:2,seedPrice:25,sellPrice:18,growthMs:90000,yield:2,xp:4},
  {id:'22000004',key:'rice',name:'水稻',level:3,seedPrice:30,sellPrice:22,growthMs:150000,yield:2,xp:5},
  {id:'22000005',key:'apple',name:'苹果',level:4,seedPrice:45,sellPrice:32,growthMs:240000,yield:2,xp:7}
],rules:{farm:{maxWater:12,maxSun:12,regenMs:180000}}};
const makeFarm=()=>({owner:{account:'TEST-1',name:'种田小盒子'},level:1,xp:0,nextLevelXp:10,levelStartXp:0,water:8,sun:8,seeds:{},produce:{},plots:Array.from({length:12},(_,id)=>({id,unlocked:id<4,cropId:null,stage:0,ready:false,watered:false,sunned:false}))});
function setup({catalog=catalogue}={}){
  const requests=[],listeners={},intervals=new Map(),timeouts=new Map(),moves=[],saves=[],ui={stops:0,guide:0,delivery:0,guideClose:0,deliveryClose:0,social:0};let now=100000,timerId=0;
  let profile={account:'TEST-1',name:'种田小盒子',coins:3000,revision:1,scene:'farm'};
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  function matches(node,selector){
    if(selector.startsWith('.'))return node.className.split(/\s+/).includes(selector.slice(1));
    if(selector.startsWith('#'))return node.id===selector.slice(1);
    const data=selector.match(/^\[data-(\w+)="([^"]+)"\]$/);if(data)return node.dataset[data[1]]===data[2];
    const present=selector.match(/^\[data-(\w+)\]$/);if(present)return node.dataset[present[1]]!==undefined;
    if(selector==='button:not(:disabled)')return node.tagName==='button'&&!node.disabled;
    if(selector==='input:not(:disabled)')return node.tagName==='input'&&!node.disabled;
    if(selector==='select:not(:disabled)')return node.tagName==='select'&&!node.disabled;
    return node.tagName===selector;
  }
  class Element{
    constructor(tag){this.tagName=tag;this.className='';this.children=[];this.parentNode=null;this.isConnected=false;this._text='';this.attributes={};this.dataset={};this.style={};this.events={};this.disabled=false;this.hidden=false;
      this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/),...names])].join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(name=>!names.includes(name)).join(' ');}};}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
    set textContent(text){this._text=String(text);this.replaceChildren();}
    append(...nodes){for(const node of nodes){node.parentNode=this;node.isConnected=true;this.children.push(node);}}
    replaceChildren(...nodes){this.children.forEach(node=>{node.parentNode=null;node.isConnected=false;});this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;this.isConnected=false;}
    setAttribute(name,value){this.attributes[name]=String(value);}
    getAttribute(name){return this.attributes[name]??null;}
    addEventListener(name,fn){(this.events[name]??=[]).push(fn);}
    focus(){document.activeElement=this;}
    querySelectorAll(selector){return descendants(this).filter(node=>selector.split(',').some(choice=>matches(node,choice)));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    click(){if(!this.disabled)this.emit('click');}
    emit(type,properties={}){for(const fn of this.events[type]||[])fn({stopPropagation(){},preventDefault(){},...properties});}
  }
  const body=new Element('body');body.isConnected=true;
  const document={body,readyState:'complete',activeElement:body,createElement:tag=>new Element(tag),querySelector:selector=>body.querySelector(selector)};
  const context={document,console,crypto:{randomUUID},BoxGame:{stop(){ui.stops++;},moveTo(x,y,instant,options){moves.push({x,y,instant,options});}},BoxOnline:{flushMovement(options){return new Promise((resolve,reject)=>saves.push({options,resolve,reject}));}},BoxFarmGuide:{open(){ui.guide++;},close(){ui.guideClose++;}},BoxFarmDelivery:{open(){ui.delivery++;},close(){ui.deliveryClose++;}},BoxSocial:{open(){ui.social++;}},performance:{now:()=>now},Date,encodeURIComponent,
    setInterval(fn){const id=++timerId;intervals.set(id,fn);return id;},clearInterval(id){intervals.delete(id);},setTimeout(fn,delay){const id=++timerId;timeouts.set(id,{fn,delay});return id;},clearTimeout(id){timeouts.delete(id);},
    addEventListener(type,fn){(listeners[type]??=[]).push(fn);},
    BoxScenes:{current:'farm',load(id){this.current=id;emit('box:scenechanged',{id});}},
    BoxAPI:{getProfile:()=>profile,adopt(value){if(value?.account===profile.account&&Number.isSafeInteger(value.revision)&&Number.isSafeInteger(profile.revision)&&value.revision<profile.revision)return profile;profile=value;emit('box:profile',profile);return profile;},request(url,options){return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject})).then(data=>{if(data.profile&&options?.adoptProfile!==false)context.BoxAPI.adopt(data.profile);return data;});}}
  };
  context.window=context;function emit(type,detail){for(const fn of listeners[type]||[])fn({detail});}
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/local-farm-supplies.js'),'utf8'),context);
  vm.runInNewContext(source,context);
  return {api:context.BoxFarm,requests,moves,saves,ui,emit,timeouts,context,document,setProfile(value){context.BoxAPI.adopt(value);},get now(){return now;},arrive(){return moves.at(-1).options.onArrival();},runTimeout(delay){const pending=[...timeouts.entries()].filter(([,timer])=>timer.delay===delay);for(const [id,timer] of pending){timeouts.delete(id);timer.fn();}},get:selector=>document.querySelector(selector),get profile(){return profile;},
    tick(ms=1000){now+=ms;for(const fn of intervals.values())fn();},
    ack(request,farm,extra={}){request.resolve({farm,serverTime:now,profile,...extra});},
    async load(farm=makeFarm()){requests[0].resolve(catalog);await settle();assert.equal(requests[1].url,'/api/farm');this.ack(requests[1],farm);await settle();return farm;},
    scene(id){context.BoxScenes.load(id);}
  };
}
function label(e,text){return e.document.body.querySelectorAll('button').find(button=>button.getAttribute('aria-label')===text);}

module.exports={setup,makeFarm,settle,label,catalogue};
