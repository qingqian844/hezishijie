'use strict';
// Controlled fetch and DOM only. Load the actual BoxAPI revision/adoption code;
// this does not render a page, call HTTP, or manufacture production receipts.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{randomUUID}=require('node:crypto');
const project=path.resolve(__dirname,'../..'),settle=()=>new Promise(resolve=>setImmediate(resolve));
function setup(t,catalog,{account='9511001',server=1,scene='bank',stock={}}={}){
  const listeners=new Map(),requests=[],intervals=new Map(),timeouts=new Set(),storage=new Map();let now=100000,timerId=0;
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  function matches(node,selector){if(selector.startsWith('.'))return node.className.split(/\s+/).includes(selector.slice(1));if(selector.startsWith('#'))return node.id===selector.slice(1);const control=/^(button|input)(?::not\(:disabled\))?$/.exec(selector);return control?node.tagName===control[1]&&(!selector.includes(':not')||!node.disabled):node.tagName===selector;}
  class Element{
    constructor(tag){this.tagName=tag;this.className='';this.children=[];this.parentNode=null;this.isConnected=false;this._text='';this.attributes={};this.dataset={};this.style={};this.events={};this.disabled=false;}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}set textContent(value){this._text=String(value);this.replaceChildren();}
    append(...nodes){for(const node of nodes){node.parentNode=this;node.isConnected=this.isConnected;this.children.push(node);}}
    replaceChildren(...nodes){for(const child of this.children){child.parentNode=null;child.isConnected=false;}this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;this.isConnected=false;}
    setAttribute(name,value){this.attributes[name]=String(value);}getAttribute(name){return this.attributes[name]??null;}
    addEventListener(type,fn){(this.events[type]??=[]).push(fn);}focus(){document.activeElement=this;}
    querySelectorAll(selector){return descendants(this).filter(node=>selector.split(',').some(part=>matches(node,part)));}querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    emit(type,extra={}){for(const fn of this.events[type]||[])fn({stopPropagation(){},preventDefault(){},target:this,currentTarget:this,...extra});}
    click(){if(!this.disabled)this.emit('click');}closest(selector){return matches(this,selector)?this:this.parentNode?.closest(selector)||null;}
    getBoundingClientRect(){return {left:270,top:155,width:500,height:370};}
  }
  const body=new Element('body');body.isConnected=true;const document={body,activeElement:body,createElement:tag=>new Element(tag),querySelector:selector=>body.querySelector(selector)};
  const context={document,console,Date,Map,Object,Number,JSON,AbortController,performance:{now:()=>now},crypto:{randomUUID},location:{origin:'http://isolated-mining.invalid'},BoxScenes:{current:scene},localStorage:{setItem(key,value){storage.set(key,String(value));},getItem:key=>storage.get(key)??null},CustomEvent:class{constructor(type,{detail}={}){this.type=type;this.detail=detail;}},
    addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);},dispatchEvent(event){for(const fn of listeners.get(event.type)||[])fn(event);return true;},
    setInterval(fn){const id=++timerId;intervals.set(id,fn);return id;},clearInterval(id){intervals.delete(id);},
    setTimeout(fn,ms){const id=setTimeout(()=>{timeouts.delete(id);fn();},ms);id.unref();timeouts.add(id);return id;},clearTimeout(id){clearTimeout(id);timeouts.delete(id);},
    fetch(url,options){return new Promise((resolve,reject)=>{const request={url,options,body:options.body===undefined?undefined:JSON.parse(options.body),done:false,resolve(data,status=200){if(this.done)return;this.done=true;resolve({ok:status>=200&&status<300,status,json:async()=>structuredClone(data)});},reject(error){if(this.done)return;this.done=true;reject(error);}};options.signal?.addEventListener('abort',()=>request.reject(Object.assign(Error('aborted'),{name:'AbortError'})),{once:true});requests.push(request);});}
  };
  context.window=context;context.parent=context;context.top=context;vm.createContext(context);
  require('./mining-sale-modal.cjs').installSaleModal(context);
  vm.runInContext(fs.readFileSync(path.join(project,'public/legacy/local-api.js'),'utf8'),context,{filename:'local-api.js'});
  const gems=quantities=>catalog.minerals.flatMap(row=>Array.from({length:quantities[row.id]||0},()=>[row.id,row.name]));
  context.BoxAPI.adopt({account,name:'隔离VM矿石玩家',revision:0,coins:3000,bankCoins:0,server,scene,sound:false,inventory:{caps:[['no7','银河七号']],gems:gems(stock)},outfit:{hat:'no7'}});
  vm.runInContext(fs.readFileSync(path.join(project,'public/legacy/local-mining.js'),'utf8'),context,{filename:'local-mining.js'});
  const state=(quantities=stock,active=null,owner=account)=>({owner:{account:owner,name:'隔离VM矿石玩家'},inventory:catalog.minerals.map(row=>({itemId:row.id,quantity:quantities[row.id]||0})),dailyMined:0,active});
  const response=(quantities=stock,profile=context.BoxAPI.getProfile(),extra={})=>({profile,mining:state(quantities,null,profile.account),serverTime:now,...extra});
  const pending=url=>requests.find(request=>!request.done&&request.url===url);
  const label=text=>document.body.querySelectorAll('button').find(node=>node.getAttribute('aria-label')===text);
  function choose(id,count=1){const row=catalog.minerals.find(value=>value.id===id),button=document.body.querySelectorAll('button').find(node=>node.getAttribute('aria-label')?.startsWith('选择'+row.name+'，'));if(!button||button.disabled)throw Error('No available stock button for '+id);button.click();const input=document.querySelector('.mining-quantity-number');input.value=String(count);input.emit('input');label('确定矿石数量').click();}
  async function open(quantities=stock,profile=context.BoxAPI.getProfile()){const promise=context.BoxMining.openBank();await settle();if(pending('/api/mining/catalog')){pending('/api/mining/catalog').resolve(catalog);await settle();}const read=pending('/api/mining');if(!read)throw Error('Missing current mining read');read.resolve(response(quantities,profile));await promise;await settle();}
  function profile(quantities,changes={}){return {...context.BoxAPI.getProfile(),...changes,inventory:{...context.BoxAPI.getProfile().inventory,gems:gems(quantities)}};}
  function emit(type,detail){context.dispatchEvent(new context.CustomEvent(type,{detail}));}
  function moveScope(server,scene,quantities=stock,revision=context.BoxAPI.getProfile().revision+1){context.BoxScenes.current=scene;context.BoxAPI.adopt(profile(quantities,{server,scene,revision}));emit('box:scenechanged',{id:scene});}
  t.after(()=>{emit('pagehide');for(const id of timeouts)clearTimeout(id);timeouts.clear();intervals.clear();for(const request of requests)if(!request.done)request.resolve({message:'isolated VM disposed'},499);});
  return {api:context.BoxMining,context,requests,state,response,pending,label,choose,open,profile,emit,moveScope,get:selector=>document.querySelector(selector),get current(){return context.BoxAPI.getProfile();},async flush(){await settle();await settle();},tick(ms){now+=ms;for(const fn of intervals.values())fn();}};
}
module.exports={setup,settle};
