const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const settle=()=>new Promise(resolve=>setImmediate(resolve));

// Only DOM, clock and transport adapters. Business results come from request;
// this factory never creates a PK, chooses a winner, or manufactures a receipt.
function createGaragePKHarness({profile:initialProfile,request,now=Date.now,advance,owner:initialOwner}={}){
 if(typeof request!=='function')throw new TypeError('A request adapter is required');
 let profile=initialProfile,owner=initialOwner||profile?.visitOwner||profile?.account,scene=profile?.scene||'garage',serial=0,hold=false;
 const requests=[],intervals=new Map(),timeouts=new Map(),events={},errors=[];
 const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
 function matches(node,selector){
  if(selector[0]==='.')return node.className.split(/\s+/).includes(selector.slice(1));if(selector[0]==='#')return node.id===selector.slice(1);
  if(selector==='button:not(:disabled)')return node.tagName==='button'&&!node.disabled;
  if(selector==='[tabindex="0"]')return node.tabIndex===0;
  const data=selector.match(/^\[data-([\w-]+)(?:="([^"]+)")?\]$/);if(data){const key=data[1].replace(/-([a-z])/g,(_,c)=>c.toUpperCase());return node.dataset[key]!==undefined&&(data[2]===undefined||node.dataset[key]===data[2]);}
  return node.tagName===selector;
 }
 function connect(node,value){node.isConnected=value;for(const child of node.children)connect(child,value);}
 class Element{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.parent=null;this.className='';this.dataset={};this.style={};this.attributes={};this.events={};this.disabled=false;this.hidden=false;this.isConnected=false;this._text='';}
  append(...nodes){for(const node of nodes){node.parent=this;connect(node,this.isConnected);this.children.push(node);}}
  appendChild(node){this.append(node);return node;}
  replaceChildren(...nodes){for(const node of this.children){connect(node,false);node.parent=null;}this.children=[];this._text='';this.append(...nodes);}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this);this.parent=null;connect(this,false);}
  set textContent(value){this.replaceChildren();this._text=String(value);}get textContent(){return this._text+this.children.map(node=>node.textContent).join('');}
  setAttribute(key,value){this.attributes[key]=String(value);}getAttribute(key){return this.attributes[key]??null;}
  addEventListener(type,callback){(this.events[type]??=[]).push(callback);}removeEventListener(type,callback){this.events[type]=(this.events[type]||[]).filter(fn=>fn!==callback);}
  focus(){document.activeElement=this;}
  querySelectorAll(selector){return descendants(this).filter(node=>selector.split(',').some(part=>matches(node,part.trim())));}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  click(){if(!this.disabled)for(const callback of this.events.click||[])callback({preventDefault(){},stopPropagation(){}});}
 }
 const body=new Element('body');body.isConnected=true;const opener=new Element('button');body.append(opener);const map=new Element();map.id='mapContainer';body.append(map);
 const document={body,activeElement:opener,createElement:tag=>new Element(tag),querySelector:selector=>body.querySelector(selector),getElementById:id=>body.querySelector('#'+id),addEventListener:(type,callback)=>(events['document:'+type]??=[]).push(callback),removeEventListener:(type,callback)=>events['document:'+type]=(events['document:'+type]||[]).filter(fn=>fn!==callback)};
 const eventTarget={addEventListener:(type,callback)=>(events[type]??=[]).push(callback),removeEventListener:(type,callback)=>events[type]=(events[type]||[]).filter(fn=>fn!==callback),dispatchEvent:event=>{for(const callback of [...events[event.type]||[]])callback(event);}};
 const context={...eventTarget,document,Date:class extends Date{static now(){return now();}},performance:{now},console,AbortController,crypto:{randomUUID:()=> 'pk-client-request-'+(++serial)},CustomEvent:class{constructor(type,options={}){this.type=type;this.detail=options.detail;}},
  setInterval:(callback,delay)=>{const id=++serial;intervals.set(id,{callback,delay,next:now()+delay});return id;},clearInterval:id=>intervals.delete(id),
  setTimeout:(callback,delay)=>{const id=++serial;timeouts.set(id,{callback,next:now()+delay});return id;},clearTimeout:id=>timeouts.delete(id),
  BoxScenes:{get current(){return scene;}},BoxSocial:{ownerForScene:()=>owner},BoxGame:{stop(){}},
  BoxAPI:{getProfile:()=>profile,adopt:value=>{profile=value;context.dispatchEvent(new context.CustomEvent('box:profile',{detail:value}));return value;},request:(url,options={})=>{
   const account=profile.account,row={url,options,account};requests.push(row);
   const execute=()=>{try{return Promise.resolve(request(url,options,account));}catch(error){return Promise.reject(error);}};
   if(hold==='all'||hold===(options.method||'GET'))return new Promise((resolve,reject)=>{row.resolve=()=>execute().then(resolve,reject);row.reject=reject;});return execute();
  }}
 };context.window=context;
 for(const file of ['local-garage-entry.js','local-garage-growth.js','local-garage-pk.js'])vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../public/legacy',file),'utf8'),context,{filename:file});
 const garage=context.BoxGarageGrowth,api=context.BoxGaragePK;garage.init({profile,applyProfile:value=>context.BoxAPI.adopt(value)});api.init({profile,request:context.BoxAPI.request,onError:error=>errors.push(error)});
 const get=selector=>document.querySelector(selector),button=label=>body.querySelectorAll('button').find(node=>node.textContent===label);
 return{api,garage,context,get,button,requests,intervals,timeouts,events,errors,opener,get profile(){return profile;},get owner(){return owner;},get currentScene(){return scene;},defer:value=>hold=value,
  adopt(value){context.BoxAPI.adopt(value);},setOwner(value){owner=value;garage.setOwner(value);api.setOwner(value);},
  scene(value){context.dispatchEvent(new context.CustomEvent('box:scenechange',{detail:{id:value}}));scene=value;context.dispatchEvent(new context.CustomEvent('box:scenechanged',{detail:{id:value}}));},
  dispatch(type,detail){context.dispatchEvent(new context.CustomEvent(type,{detail}));},
  advance(ms){if(advance)advance(ms);for(const [id,row] of [...timeouts])if(row.next<=now()){timeouts.delete(id);row.callback();}for(const row of [...intervals.values()])if(row.next<=now()){row.next=now()+row.delay;row.callback();}}
 };
}
module.exports={createGaragePKHarness,settle};
