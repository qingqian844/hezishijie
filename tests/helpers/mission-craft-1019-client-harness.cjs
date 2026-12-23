const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const clone=value=>JSON.parse(JSON.stringify(value));
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const originalCatalog=JSON.parse(fs.readFileSync(path.join(__dirname,'../../public/legacy/data/mission-catalog.json'),'utf8'));
const source=name=>fs.readFileSync(path.join(__dirname,'../../public/legacy',name),'utf8');
const initialProfile=()=>({account:'1234567',name:'当前盒子',revision:5,server:1,scene:'1',coins:900,inventory:{caps:[],items:[]},citizen:{level:11,xp:4000,honor:0,love:0,happiness:0,redFlowers:0,nextLevelXp:4900}});
function missionState(step=2,dialogueIndex=0,status='active'){
  const definition=originalCatalog.missions.find(row=>row.id==='1019').steps.find(row=>row.number===step);
  return {version:7,available:null,claimed:[],tutorial:{moved:true,changedScene:true,acknowledged:true},active:{id:'1019',status,step,stepIndex:step-1,dialogueIndex,requirements:definition.requirements.map(row=>({...row,current:status==='ready'?1:0}))}};
}
async function createMissionCraftHarness(options={}){
  const catalog=clone(options.catalog||originalCatalog),{craftCatalog}=await import('../../server/craft-catalog.mjs'),craftData=clone(craftCatalog());
  const requests=[],calls=[],events={},timers=new Map();let clock=0,timerId=0,craftOpens=0;
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  const matches=(node,selector)=>selector[0]==='#'?node.id===selector.slice(1):selector[0]==='.'?node.className.split(/\s+/).includes(selector.slice(1)):selector==='button:not(:disabled)'?node.tagName==='button'&&!node.disabled:node.tagName===selector;
  const nodeList=nodes=>{const list={length:nodes.length,item:index=>nodes[index]||null,[Symbol.iterator]:function*(){yield* nodes;}};nodes.forEach((node,index)=>list[index]=node);return list;};
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.parentNode=null;this.className='';this.attributes={};this.dataset={};this.style={setProperty(name,value){this[name]=String(value);}};this.disabled=false;this._text='';this.events={};}
    get isConnected(){return this===body||!!this.parentNode?.isConnected;}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
    set textContent(value){this._text=String(value);this.replaceChildren();}
    append(...nodes){for(const node of nodes){node.parentNode=this;this.children.push(node);}}
    replaceChildren(...nodes){this.children.forEach(node=>node.parentNode=null);this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(node=>node!==this);this.parentNode=null;}
    contains(node){return this===node||descendants(this).includes(node);}
    setAttribute(name,value){this.attributes[name]=String(value);}
    getAttribute(name){return this.attributes[name]??null;}
    addEventListener(type,handler){(this.events[type]??=[]).push(handler);}
    focus(){document.activeElement=this;}
    querySelectorAll(selector){return nodeList(descendants(this).filter(node=>selector.split(',').some(part=>matches(node,part))));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    emit(type,values={}){const event={preventDefault(){},stopPropagation(){},...values};for(const handler of this.events[type]||[])handler(event);}
    click(){if(!this.disabled)this.emit('click');}
  }
  const body=new Element('body'),map=new Element('div');map.id='mapContainer';body.append(map);
  const document={body,activeElement:body,createElement:tag=>new Element(tag),querySelector:selector=>body.querySelector(selector),getElementById:id=>body.querySelector('#'+id)};
  const profile=clone(options.profile||initialProfile()),gameProfile=clone(profile);
  const context={document,console,crypto,AbortController,Date,Intl,location:{origin:'http://local.test'},localStorage:{setItem(){},removeItem(){}},
    setTimeout(handler,ms){const id=++timerId;timers.set(id,{handler,at:clock+ms});return id;},clearTimeout(id){timers.delete(id);},
    CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},addEventListener(type,handler){(events[type]??=[]).push(handler);},dispatchEvent(event){for(const handler of events[event.type]||[])handler(event);},
    fetch(url,fetchOptions){if(url==='/legacy/data/mission-catalog.json')return Promise.resolve({ok:true,json:async()=>clone(catalog)});if(url==='/api/craft/catalog')return Promise.resolve({ok:true,json:async()=>clone(craftData)});return new Promise((resolve,reject)=>requests.push({url,fetchOptions,body:fetchOptions.body?JSON.parse(fetchOptions.body):undefined,resolve,reject}));},
    BoxGame:{profile:gameProfile,currentScene:profile.scene,closePanels(){context.BoxMissions?.close(false);context.BoxCraft?.close();},stop(){}},
    BoxScenes:{current:profile.scene,scenes:{'1':{name:'中央车站'},'4':{name:'巴拉布城东'},home:{name:'小家院子'}},load(id){this.current=id;context.BoxGame.currentScene=id;context.BoxGame.closePanels();context.dispatchEvent({type:'box:scenechanged',detail:{id}});return true;}}
  };
  context.window=context;context.parent=context;
  // Mirrors local-game's earlier listener mutating its captured profile object.
  context.addEventListener('box:profile',event=>{if(event.detail.account===gameProfile.account)Object.assign(gameProfile,event.detail);});
  vm.runInNewContext(source('local-api.js'),context);context.BoxAPI.adopt(profile);
  const request=context.BoxAPI.request;context.BoxAPI.request=(url,requestOptions)=>{calls.push({url,options:requestOptions});return request(url,requestOptions);};
  vm.runInNewContext(source('canvas/looking-glass/chapters.js'),context);
  vm.runInNewContext(source('local-missions.js'),context);context.BoxMissions.init({profile:context.BoxAPI.getProfile(),getProfile:()=>gameProfile,onNavigate:id=>context.BoxScenes.load(id)});
  if(options.withCraft!==false){vm.runInNewContext(source('local-craft.js'),context);context.BoxCraft.init({closePanels:()=>context.BoxGame.closePanels(),stop:()=>context.BoxGame.stop(),container:map});const open=context.BoxCraft.open;context.BoxCraft.open=(...args)=>{craftOpens++;return open(...args);};}
  const get=selector=>document.querySelector(selector),button=label=>[...body.querySelectorAll('button')].find(node=>node.getAttribute('aria-label')===label);
  function reply(pending,data,status=200){pending.resolve({ok:status>=200&&status<300,status,json:async()=>clone(data)});}
  function ack(pending,missions,values={}){reply(pending,{profile:context.BoxAPI.getProfile(),missions:clone(missions),serverTime:1,...values});}
  async function openBook(state=missionState(),id='1019'){context.BoxGame.closePanels();context.BoxMissions.open(id);await settle();ack(requests.at(-1),state);await settle();}
  function craftView(canCraft=true){return {owner:{account:context.BoxAPI.getProfile().account},materials:Object.fromEntries(craftData.materials.map(row=>[row.id,10])),recipes:craftData.recipes.map(row=>({id:row.id,owned:false,canCraft}))};}
  async function loadCraft(){await settle();const state=craftView();reply(requests.at(-1),{profile:context.BoxAPI.getProfile(),craft:state});await settle();return state;}
  return {context,requests,calls,get,button,ack,reply,openBook,loadCraft,craftView,catalog,craftData,get profile(){return context.BoxAPI.getProfile();},get craftOpens(){return craftOpens;},get missions(){return context.BoxMissions;},get craft(){return context.BoxCraft;},adopt(value){context.BoxAPI.adopt(value);},scene(id){context.BoxScenes.load(id);},pagehide(){context.dispatchEvent({type:'pagehide'});},advance(ms){clock+=ms;for(const [id,timer] of timers)if(timer.at<=clock){timers.delete(id);timer.handler();}}};
}
module.exports={createMissionCraftHarness,missionState,initialProfile,clone,settle};
