const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../../public/legacy/local-craft.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function setup({imageMode='auto'}={}){
  let profile={account:'1234567',name:'真实盒子',coins:2718,revision:4,inventory:{caps:[],items:[]}},stops=0,panelCloses=0;
  let clock=0,nextTimer=0;const timers=new Map(),requests=[],images=[],events={},descendants=node=>node.children.flatMap(c=>[c,...descendants(c)]);
  function connect(node,value){node.isConnected=value;for(const child of node.children)connect(child,value);}
  function finishImage(node,type='load'){node.complete=true;node.naturalWidth=type==='load'?512:0;node.naturalHeight=type==='load'?512:0;node.emit(type);}
  function match(n,s){if(s[0]==='.')return n.className.split(/\s+/).includes(s.slice(1));if(s[0]==='#')return n.id===s.slice(1);if(s==='button:not(:disabled)')return n.tagName==='button'&&!n.disabled;const data=/^\[data-(\w+)="([^"]+)"\]$/.exec(s);if(data)return n.dataset[data[1]]===data[2];return n.tagName===s;}
  class Element{
    constructor(tag){this.tagName=tag;this.className='';this.children=[];this.parentNode=null;this.events={};this.attributes={};this.dataset={};this.style={setProperty(name,value){this[name]=String(value);}};this.disabled=false;this.isConnected=false;this._text='';}
    get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}set textContent(v){this._text=String(v);this.replaceChildren();}
    append(...nodes){for(const n of nodes){n.parentNode=this;connect(n,this.isConnected);this.children.push(n);}}replaceChildren(...nodes){for(const n of this.children){n.parentNode=null;connect(n,false);}this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.parentNode=null;connect(this,false);}
    get src(){return this._src;}set src(value){this._src=String(value);if(this.tagName==='img'){images.push(this);if(imageMode==='auto')queueMicrotask(()=>finishImage(this));}}
    setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k]??null;}addEventListener(k,fn){(this.events[k]??=[]).push(fn);}focus(){document.activeElement=this;}
    querySelectorAll(s){const result=descendants(this).filter(n=>s.split(',').some(q=>match(n,q)));Object.defineProperty(result,'find',{value:undefined});return result;}querySelector(s){return this.querySelectorAll(s)[0]||null;}
    emit(type,props={}){const event={stopPropagation(){},preventDefault(){},...props};this['on'+type]?.(event);for(const fn of this.events[type]||[])fn(event);}click(){if(!this.disabled)this.emit('click');}
  }
  const body=new Element('body');body.isConnected=true;const map=new Element('div');map.id='mapContainer';body.append(map);
  const document={body,activeElement:body,hidden:false,addEventListener(k,fn){(events['document:'+k]??=[]).push(fn);},createElement:tag=>new Element(tag),getElementById:id=>body.querySelector('#'+id),querySelector:s=>body.querySelector(s)};
  const context={document,Date,Intl,performance:{now:()=>clock},Image:function(){return new Element('img');},crypto:require('node:crypto'),console,setTimeout(fn,ms){const id=++nextTimer;timers.set(id,{fn,at:clock+ms});return id;},clearTimeout(id){timers.delete(id);},addEventListener(k,fn){(events[k]??=[]).push(fn);},BoxAPI:{getProfile:()=>profile,request(url,options){return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));}},BoxGame:{closePanels(){panelCloses++;context.BoxCraft.close();},stop(){stops++;}}};context.window=context;vm.runInNewContext(source,context);
  context.BoxAPI.adopt=value=>{profile=value;for(const fn of events['box:profile']||[])fn({detail:value});return profile;};
  context.BoxCraft.init({closePanels:()=>context.BoxGame.closePanels(),stop:()=>context.BoxGame.stop(),container:map});
  return {api:context.BoxCraft,requests,images,finishImage,document,context,get profile(){return profile;},get stops(){return stops;},get panelCloses(){return panelCloses;},get timerCount(){return timers.size;},get:s=>document.querySelector(s),button:label=>Array.from(body.querySelectorAll('button')).find(n=>n.getAttribute('aria-label')===label),emit(type,detail){for(const fn of events[type]||[])fn({detail});},update(value){profile=value;this.emit('box:profile',value);},advance(ms){clock+=ms;for(const [id,timer] of timers)if(timer.at<=clock){timers.delete(id);timer.fn();}},};
}
module.exports={setup,settle};
