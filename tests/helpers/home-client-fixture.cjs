const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');
const source=fs.readFileSync(path.join(__dirname,'../../public/legacy/local-home.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const FURNITURE=[
  {id:'14017',name:'梦窝窝小床',price:800,width:180,height:145},
  {id:'14021',name:'木木小凳',price:100,width:70,height:85},
  {id:'14026',name:'绿叶椅',price:80,width:100,height:115},
  {id:'14020',name:'木木抽屉柜',price:300,width:135,height:140},
  {id:'14039',name:'蜜瓜桌',price:300,width:135,height:95},
  {id:'14001',name:'花盆',price:20,width:70,height:90},
  {id:'14196',name:'麋鹿床',price:750,width:225,height:225,image:'/legacy/life/reindeer-bed-v1.png'}
];
const THEMES=[{id:'local-summer-starry',name:'夏日星空',price:1200,currency:'coins',durationDays:30,category:'wallpaper',image:'/legacy/life/summer-starry-thumb.png',sceneImage:'/map/restored/home-summer-starry-v1.png'}];
function setup({rules={},patterns=[],prizes=[],souvenirs=[],stationSouvenirs=[],springFurniture=[],pandaFurniture,showroomPreviews=[],inventory=[],placements=[],themeInventory=[],activeThemes={},themeCatalog=THEMES,furnitureCatalog=FURNITURE,initialScene='home'}={}){
  let profile={account:'1012121',name:'测试小盒子',coins:3000,revision:1,scene:initialScene},state={owner:{account:profile.account,name:profile.name},inventory,placements,themeInventory,activeThemes};
  profile.inventory={furniture:inventory.flatMap(row=>Array.from({length:row.owned},()=>[row.itemId,FURNITURE.find(item=>item.id===row.itemId)?.name||row.itemId,0,'Infinity']))};
  const listeners={},documentListeners={},requests=[],scenes=[],events=[],timers=new Map();let timerId=0;
  function descendants(node){return node.children.flatMap(child=>[child,...descendants(child)]);}
  function matches(node,selector){
    if(selector.startsWith('#'))return node.id===selector.slice(1);
    if(selector.startsWith('.'))return node.className.split(/\s+/).includes(selector.slice(1));
    const data=selector.match(/^\[data-([\w-]+)(?:="([^"]*)")?\]$/);
    if(data){const name=data[1].replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase());return data[2]===undefined?node.dataset[name]!==undefined:node.dataset[name]===data[2];}
    return node.tagName===selector;
  }
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.parentNode=null;this.className='';this.id='';this._text='';this.attributes={};this.dataset={};this.style={};this.disabled=false;this.events={};this.isConnected=false;this.captured=new Set();this.value='';
      this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(name=>!names.includes(name)).join(' ');},toggle:(name,force)=>{if(force===undefined)force=!this.className.split(/\s+/).includes(name);if(force)this.classList.add(name);else this.classList.remove(name);return force;}};
    }
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
    set textContent(value){this._text=String(value);this.replaceChildren();}
    set isConnected(value){this._connected=value;for(const child of this.children)child.isConnected=value;}
    get isConnected(){return !!this._connected;}
    append(...nodes){for(const node of nodes){node.parentNode=this;node.isConnected=this.isConnected;this.children.push(node);}}
    replaceChildren(...nodes){for(const child of this.children){child.parentNode=null;child.isConnected=false;}this.children=[];this.append(...nodes);}
    contains(node){return node===this||descendants(this).includes(node);}
    remove(){if(this.parentNode){this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}this.isConnected=false;}
    setAttribute(name,value){this.attributes[name]=String(value);}
    getAttribute(name){return this.attributes[name]??null;}
    removeAttribute(name){delete this.attributes[name];}
    addEventListener(name,fn){(this.events[name]??=[]).push(fn);}
    querySelectorAll(selector){return descendants(this).filter(node=>selector.split(',').some(part=>matches(node,part)));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    matches(selector){return selector.split(',').some(part=>matches(this,part));}
    closest(selector){for(let node=this;node;node=node.parentNode)if(node.matches(selector))return node;return null;}
    focus(){document.activeElement=this;}
    click(){if(this.disabled)return;this.fire('click');}
    fire(name,data={}){for(const fn of this.events[name]||[])fn({target:this,button:0,pointerId:1,clientX:0,clientY:0,preventDefault(){},stopPropagation(){},...data});}
    getBoundingClientRect(){return {left:0,top:0,width:1024,height:630};}
    setPointerCapture(id){this.captured.add(id);}
    hasPointerCapture(id){return this.captured.has(id);}
    releasePointerCapture(id){this.captured.delete(id);}
  }
  const body=new Element('body');body.isConnected=true;const map=new Element('div');map.id='mapContainer';body.append(map);
  const document={body,activeElement:body,createElement:tag=>new Element(tag),querySelector:selector=>body.querySelector(selector),addEventListener(name,fn){(documentListeners[name]??=[]).push(fn);}};
  function adopt(value){
    if(profile.account===value.account&&Number.isInteger(profile.revision)&&(!Number.isInteger(value.revision)||value.revision<profile.revision))return profile;
    profile=value;for(const fn of listeners['box:profile']||[])fn({detail:profile});return profile;
  }
  const context={document,console,crypto,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},dispatchEvent(event){events.push(event);for(const fn of listeners[event.type]||[])fn(event);},setTimeout(fn,delay){timers.set(++timerId,{fn,delay});return timerId;},clearTimeout(id){timers.delete(id);},addEventListener(name,fn){(listeners[name]??=[]).push(fn);},BoxScenes:{load(id){scenes.push(id);}},BoxAPI:{getProfile:()=>profile,adopt,request:(url,options)=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject})).then(data=>{if(data.profile&&options?.adoptProfile!==false)adopt(data.profile);return data;})}};
  context.window=context;vm.runInNewContext(source,context);
  return {api:context.BoxHome,context,requests,scenes,adopt,events,timers,get:selector=>document.querySelector(selector),get profile(){return profile;},get state(){return state;},
    fireTimer(id){const task=timers.get(id);timers.delete(id);task.fn();},
    ack(request,data){if(data.home)state=data.home;request.resolve(data);},
    key(target,key,extra={}){for(const fn of documentListeners.keydown||[])fn({target,key,shiftKey:false,preventDefault(){},stopPropagation(){},...extra});},
    async open(tab){
      if(tab==='inbox'&&!context.BoxHomeInbox)vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../public/legacy/local-home-inbox.js'),'utf8'),context);
      const task=context.BoxHome.showWarehouse(tab);if(requests.find(row=>row.url==='/api/life/catalog'))this.ack(requests.find(row=>row.url==='/api/life/catalog'),{furniture:furnitureCatalog,themes:themeCatalog,rules,patterns,prizes,souvenirs,stationSouvenirs,springFurniture,pandaFurniture,showroomPreviews});this.ack(requests.at(-1),{home:state});await task;},
    async enter(id='mushroom1'){context.BoxHome.sceneChanged(id);const cat=requests.find(row=>row.url==='/api/life/catalog');if(cat)this.ack(cat,{furniture:furnitureCatalog,themes:themeCatalog,rules,patterns,prizes,souvenirs,stationSouvenirs,springFurniture,pandaFurniture,showroomPreviews});this.ack(requests.at(-1),{home:state});await settle();},
    async friends(list,extra={}){this.ack(requests.at(-1),{friends:list,...extra});await settle();}
  };
}
function button(e,text,selector='#homeLayer'){return e.get(selector)?.querySelectorAll('button').find(row=>row.textContent===text||row.getAttribute('aria-label')===text);}


function shopCard(e,id){return e.get('#homeLayer')?.querySelectorAll('.home-furniture-card').find(row=>row.dataset.itemId===id);}
function preview(e,id='14017'){button(e,'全部商品')?.click();const card=shopCard(e,id);if(!card)throw Error('Shop card missing: '+id);card.click();return e.get('.home-purchase-panel');}
function purchase(e,id='14017'){if(!e.get('.home-purchase-panel'))preview(e,id);e.get('.home-purchase-panel').fire('submit');}
module.exports={setup,button,FURNITURE,THEMES,settle,source,preview,purchase,shopCard};

