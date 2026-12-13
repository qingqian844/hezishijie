const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
// DOM/clock/transport only. Inventory, leases and settlement are supplied by
// the actual server adapter; this harness cannot manufacture business records.
function createFleaMarketHarness({profile:initialProfile,request,now=Date.now,advance}={}){
 if(typeof request!=='function')throw TypeError('A request adapter is required');
 let profile=initialProfile,scene=profile?.scene||'shichang01',serial=0,hold=false;
 const requests=[],intervals=new Map(),timeouts=new Map(),frames=new Map(),events={},errors=[],prompts=[];
 const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
 function matches(node,s){if(s[0]==='.')return node.className.split(/\s+/).includes(s.slice(1));if(s[0]==='#')return node.id===s.slice(1);const d=s.match(/^\[data-([\w-]+)(?:="([^"]+)")?\]$/);if(d){const k=d[1].replace(/-([a-z])/g,(_,c)=>c.toUpperCase());return node.dataset[k]!==undefined&&(d[2]===undefined||node.dataset[k]===d[2]);}return node.tagName===s;}
 function connect(node,value){node.isConnected=value;for(const child of node.children)connect(child,value);}
 const drawing={scale(){},clearRect(){},drawImage(){},beginPath(){},arc(){},fill(){},moveTo(){},lineTo(){},stroke(){},fillRect(){},createRadialGradient:()=>({addColorStop(){}})};
 class Element{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.parent=null;this.className='';this.dataset={};this.style={};this.attributes={};this.events={};this.disabled=false;this.hidden=false;this.isConnected=false;this._text='';this.classes=new Set();this.classList={add:(...v)=>v.forEach(x=>this.classes.add(x)),remove:(...v)=>v.forEach(x=>this.classes.delete(x))};}
  append(...nodes){for(const node of nodes){node.parent=this;connect(node,this.isConnected);this.children.push(node);}}appendChild(node){this.append(node);return node;}
  replaceChildren(...nodes){for(const node of this.children){connect(node,false);node.parent=null;}this.children=[];this._text='';this.append(...nodes);}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this);this.parent=null;connect(this,false);}
  set textContent(value){this.replaceChildren();this._text=String(value);}get textContent(){return this._text+this.children.map(node=>node.textContent).join('');}
  setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k]??null;}
  addEventListener(type,fn){(this.events[type]??=[]).push(fn);}removeEventListener(type,fn){this.events[type]=(this.events[type]||[]).filter(v=>v!==fn);}
  focus(){document.activeElement=this;}getContext(){return drawing;}
  querySelectorAll(s){return descendants(this).filter(node=>s.split(',').some(part=>matches(node,part.trim())));}querySelector(s){return this.querySelectorAll(s)[0]||null;}
  click(){if(this.disabled)return;const e={target:this,preventDefault(){},stopPropagation(){}};this.onclick?.(e);for(const fn of this.events.click||[])fn(e);}
 }
 const body=new Element('body');connect(body,true);const map=new Element();map.id='mapContainer';body.append(map);const opener=new Element('button');body.append(opener);
 const document={body,hidden:false,activeElement:opener,createElement:tag=>new Element(tag),querySelector:s=>body.querySelector(s),getElementById:id=>body.querySelector('#'+id)};
 const dispatchEvent=e=>{for(const fn of [...events[e.type]||[]])fn(e);};
 class Image{set src(v){this.value=v;queueMicrotask(()=>this.onload?.());}get src(){return this.value;}}
 const publicRoot=path.join(__dirname,'../../public');
 const context={document,Image,devicePixelRatio:1,Date:{now},performance:{now},console,AbortController,crypto:{randomUUID:()=> 'flea-client-request-'+(++serial)},CustomEvent:class{constructor(type,options={}){this.type=type;this.detail=options.detail;}},
  addEventListener:(type,fn)=>(events[type]??=[]).push(fn),removeEventListener:(type,fn)=>events[type]=(events[type]||[]).filter(v=>v!==fn),dispatchEvent,
  fetch:async url=>({ok:true,redirected:false,json:async()=>JSON.parse(fs.readFileSync(path.join(publicRoot,url.slice(1)),'utf8'))}),
  requestAnimationFrame:fn=>{const id=++serial;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),
  setInterval:(fn,delay)=>{const id=++serial;intervals.set(id,{fn,delay,next:now()+delay});return id;},clearInterval:id=>intervals.delete(id),
  setTimeout:(fn,delay)=>{const id=++serial;timeouts.set(id,{fn,next:now()+delay});return id;},clearTimeout:id=>timeouts.delete(id),
  BoxScenes:{get current(){return scene;},load:value=>{scene=value;}},BoxGame:{stop(){}},swal:c=>{prompts.push(c);return Promise.resolve(false);},
  BoxAPI:{getProfile:()=>profile,adopt:value=>{profile=value;dispatchEvent(new context.CustomEvent('box:profile',{detail:value}));return value;},request:(url,options={})=>{
   const account=profile.account,row={url,options,account};requests.push(row);const execute=()=>{try{return Promise.resolve(request(url,options,account));}catch(e){return Promise.reject(e);}};
   if(hold==='all'||hold===(options.method||'GET'))return new Promise((resolve,reject)=>{row.resolve=()=>execute().then(resolve,reject);row.reject=reject;});return execute();
  }}
 };context.window=context;
 for(const file of ['local-flea.js','local-flea-market.js'])vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../public/legacy',file),'utf8'),context,{filename:file});
 const api=context.BoxFleaMarket;api.init({profile,request:context.BoxAPI.request,onError:e=>errors.push(e)});
 const get=s=>document.querySelector(s),all=s=>body.querySelectorAll(s),button=label=>all('button').find(n=>n.textContent===label);
 return {api,hall:context.BoxFlea,context,map,get,all,button,requests,intervals,timeouts,frames,events,errors,prompts,get profile(){return profile;},get currentScene(){return scene;},defer:value=>hold=value,
  adopt:value=>context.BoxAPI.adopt(value),dispatch:(type,detail)=>dispatchEvent(new context.CustomEvent(type,{detail})),
  async scene(value){dispatchEvent(new context.CustomEvent('box:scenechange',{detail:{id:value}}));scene=value;dispatchEvent(new context.CustomEvent('box:scenechanged',{detail:{id:value}}));await settle();},
  input(selector,value){const el=get(selector);if(!el)throw Error('Input not mounted: '+selector);el.value=String(value);for(const fn of el.events.input||[])fn({target:el});},
  advance(ms){advance?.(ms);for(const [id,row] of [...timeouts])if(row.next<=now()){timeouts.delete(id);row.fn();}for(const row of [...intervals.values()])if(row.next<=now()){row.next=now()+row.delay;row.fn();}}
 };
}
module.exports={createFleaMarketHarness,settle};
