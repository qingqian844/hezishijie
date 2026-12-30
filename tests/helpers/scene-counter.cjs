const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
module.exports=function counter(app,scene,hash='',extra={},initial){
  let code=['scene-counter.js',app+'/'+(app==='water-mirror'?'journal':app)+'.js'].map(f=>fs.readFileSync(path.join(__dirname,'../../public/legacy/canvas',f),'utf8')).join('\n');
  if(app==='homework'||app==='teachers-day'||app==='help-desk')code=fs.readFileSync(path.join(__dirname,'../../public/legacy/canvas/school-notebook.js'),'utf8')+'\n'+code;
  if(app==='kunta-club')code=fs.readFileSync(path.join(__dirname,'../../public/legacy/canvas/kunta-club/contribution.js'),'utf8')+'\n'+code;
  if(app==='kunta-club')code=fs.readFileSync(path.join(__dirname,'../../public/legacy/canvas/kunta-club/scarves.js'),'utf8')+'\n'+code;
  if(app==='wishing-light')code=fs.readFileSync(path.join(__dirname,'../../public/legacy/canvas/wishing-light/team.js'),'utf8')+'\n'+code;
  if(app==='looking-glass')code=fs.readFileSync(path.join(__dirname,'../../public/legacy/canvas/looking-glass/chapters.js'),'utf8')+'\n'+code;
  if(app==='gratitude')code=code.replace("import {printPortrait} from '../moodnote/print.js?v=video-226';","const {printPortrait}=window;");
 if(app==='bulls')code=fs.readFileSync(path.join(__dirname,'../../public/legacy/canvas/bulls/moon.js'),'utf8')+'\n'+code;
  if(app==='growth')code=fs.readFileSync(path.join(__dirname,'../../public/legacy/canvas/growth/civic.js'),'utf8')+'\n'+code;
  if(app==='growth')code=fs.readFileSync(path.join(__dirname,'../../public/legacy/canvas/growth/affinity.js'),'utf8')+'\n'+code;
  if(app==='growth')code=fs.readFileSync(path.join(__dirname,'../../public/legacy/canvas/growth/panda-sheets.js'),'utf8')+'\n'+code;
  if(app==='marbles')code=code.replace(/import \{(.+?)\} from '\.\/track\.mjs\?v=video-\d+';/,"const {$1}=window.MarbleTrack;");
  if(app==='whisper')code=code.replace(/import \{(.+?)\} from '\.\/training\.mjs\?v=video-\d+';/,"const {$1}=window.WhisperBoard;");
  if(app==='energy')code=code.replace(/import \{(.+?)\} from '\.\/rings\.mjs\?v=video-\d+';/,"const {$1}=window.EnergyBoard;");
  if(app==='cherry')code=code.replace(/import \{(.+?)\} from '\.\/orbit\.mjs\?v=video-\d+';/,"const {$1}=window.CherryOrbit;");
  if(app==='kung-fu')code=code.replace(/import \{(.+?)\} from '\.\/training\.mjs\?v=video-\d+';/,"const {$1}=window.KungFu;");
  if(app==='tiger-cat')code=code.replace(/import \{(.+?)\} from '\.\/course\.mjs\?v=video-\d+';/,"const {$1}=window.TigerTrack;");
  if(app==='red-run')code=code.replace(/import \{(.+?)\} from '\.\/course\.mjs\?v=video-\d+';/,"const {$1}=window.RedCourse;");
  if(app==='arcade')code=code.replace(/import \{(.+?)\} from '\.\/board\.mjs\?v=video-\d+';/,"const {$1}=window.ArcadeBoard;");
  if(app==='island')code=code.replace("import {play,WIDTH,HEIGHT,replayOuting} from './board.mjs?v=video-137';","const {play,WIDTH,HEIGHT,replayOuting}=window.IslandBoard;");
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const elements=[],byId=id=>elements.find(e=>e.id===id&&e.isConnected);
  class Element {
    constructor(tag){this.tag=tag;this.attrs={};this.style={setProperty(k,v){this[k]=v;}};this.className='';this.textContent='';this.children=[];elements.push(this);}
    get isConnected(){return this.base||!!this.parent?.isConnected;}
    setAttribute(key,value){this.attrs[key]=value;}
    removeAttribute(key){delete this.attrs[key];}
    append(...kids){for(const node of kids){this.children.push(node);node.parent=this;}}
    prepend(node){this.children.unshift(node);node.parent=this;}
    replaceChildren(...kids){this.children.forEach(c=>{c.parent=null;});this.children=[];this.append(...kids);}
    focus(){this.focused=true;}
    querySelector(selector){return this.children.find(node=>'.'+node.className===selector);}
    click(){if(!this.disabled)this.onclick?.();}
  }
  for(const id of ['toolbar','list','nav','title','hint','counts','stock','rules'])Object.assign(new Element('div'),{id,base:true});
  if(app==='sun-ritual')Object.assign(new Element('b'),{id:'place',base:true});
  if(app==='bean-story'||app==='homework'||app==='teachers-day'||app==='help-desk')Object.assign(new Element('ol'),{id:'route',base:true});
  if(app==='looking-glass')Object.assign(new Element('b'),{id:'volume',base:true});
  if(app==='water-mirror'){
    for(const id of ['trail','count','page','notice','actions','leave'])Object.assign(new Element(id==='leave'?'button':'div'),{id,base:true});
  }
  if(app==='summer-sale'){
    for(const id of ['mode','balance','round','clock','station','lots'])Object.assign(new Element('div'),{id,base:true});
  }
  if(app==='scoreboard')Object.assign(new Element('main'),{id:'leagueMain',base:true});
  const pending=[],requests=[],adopted=[],events={},messages=[];
  const owner=initial??{name:'测试公民',scene,account:'7330001',server:1,coins:50,inventory:{items:[],caps:[]},revision:4};
  const host={BoxAPI:{getProfile:()=>owner,adopt:p=>{adopted.push(p);Object.assign(owner,p);events['box:profile']?.();}},BoxScenes:{current:scene},
    addEventListener(n,fn){
      const handler=events[n]??=Object.assign(e=>{for(const listener of handler.listeners)listener(e);},{listeners:new Set()});
      handler.listeners.add(fn);
    },
    removeEventListener(n,fn){
      const listeners=events[n]?.listeners;
      if(listeners&&listeners.delete(fn)&&!listeners.size)delete events[n];
    },postMessage:msg=>messages.push(msg)};
  if(app==='sports'||app==='dream-map'||app==='fortune'||app==='sun-ritual')host.BoxCrystals=extra.BoxCrystals;
  if(app==='car-paint'||app==='kunta-club')host.BoxInventory=extra.BoxInventory;
  if(app==='playhouse')host.BoxGame=extra.BoxGame;
  const document={body:{},getElementById:byId,createElement:t=>new Element(t)};
  const root={parent:host,addEventListener:host.addEventListener,removeEventListener:host.removeEventListener,
    crypto:require('node:crypto').webcrypto,
    ...extra,BoxAPI:{request:(url,opts)=>new Promise((resolve,reject)=>{pending.push({resolve,reject});requests.push({url,...opts});})}};
  vm.runInNewContext(code,{window:root,document,location:{origin:'http://local',hash},AbortController,
    ...(extra.Date?{Date:extra.Date}:{})});
  const btn=label=>elements.find(e=>e.isConnected&&e.tag==='button'&&(e.textContent===label||e.attrs['aria-label']===label));
  const reply=async value=>{pending.shift().resolve(value);await flush();};
  return {byId,owner,btn,requests,pending,adopted,events,messages,reply,root,elements};
};
