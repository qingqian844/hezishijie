const assert=require('node:assert/strict'),fs=require('node:fs');
const crypto=require('node:crypto'),vm=require('node:vm'),path=require('node:path');
const settle=async()=>{await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));};
const baseTime=Date.UTC(2026,11,27,1),minute=60000;
const files=name=>fs.readFileSync(path.join(__dirname,'../../public/legacy/',name),'utf8');

// Run both lazily loaded clients against the in-memory server. No timer or
// browser survives the test, and requests can be delayed after settlement.
async function play(t,time=baseTime){
  const {createStore}=await import('../../server/store.mjs');
  const {professionCatalog}=await import('../../server/profession-catalog.mjs');
  let actor=null;
  const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=> '7224401',
    getLiveActor:(a,c)=>actor?.account===a&&actor.sessionId===c?.sessionId?actor:null});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'小星',passwordHash:'scrypt$balls-test'});
  const session=store.createSession(account);
  const move=(x=630,y=295,scene='1',server=1)=>{
    store.savePosition(account,{x,y,scene,server,visitOwner:''});
    actor={account,scene,server,sessionId:session.sessionId,feet:{x:x+25,y:y+65},moving:false};
  };
  move();
  const profile=()=>store.getProfile(account),requests=[],saved=new Map();
  const day=()=>store.getProfessions(account).professions.citizen.activity;
  const get=()=>store.getStationInteractions(account);
  const shift=ms=>time+=ms;
  function fill(n=5){
    for(let i=0;i<n;i++){
      for(const action of ['search','inspect','clean']){
        const targetId='station-trash'+(action==='search'?'':'-'+action);
        store.stationInteractionAction(account,{action,targetId,requestId:crypto.randomUUID(),version:get().station.rules.version});
      }
      shift(minute);
    }
  }
  function page(){
    let user=profile(),flow=result=>result;
    const callbacks={},timers=new Set();
    const emit=(name,detail)=>{for(const f of callbacks[name]||[])f({detail});};
    const all=node=>node.children.flatMap(el=>[el,...all(el)]);
    class Node{
      constructor(tag){Object.assign(this,{tag,disabled:false,dataset:{},className:'',attributes:{},events:{},style:{},children:[],text:''});}
      get textContent(){return this.text+this.children.map(n=>n.textContent).join('');}
      set textContent(s){this.text=String(s);this.children=[];}
      get classList(){return {add:k=>this.className+=' '+k,remove:k=>this.className=this.className.replace(k,'')};}
      get isConnected(){return body.contains(this);}
      append(...list){for(const item of list){this.children.push(item);item.parent=this;}}
      replaceChildren(...list){this.text='';this.children=[];this.append(...list);}
      remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
      setAttribute(k,v){this.attributes[k]=String(v);}
      getAttribute(k){return this.attributes[k]??null;}
      contains(el){return this===el||all(this).includes(el);}
      querySelectorAll(q){return all(this).filter(el=>q.startsWith('.')?el.className.split(/\s+/).includes(q.slice(1)):el.tag===q);}
      querySelector(q){return this.querySelectorAll(q)[0]||null;}
      addEventListener(k,f){(this.events[k]??=[]).push(f);}
      focus(){document.activeElement=this;}
      click(){if(!this.disabled)for(const f of this.events.click||[])f({preventDefault(){},stopPropagation(){}});}
    }
    const body=new Node('body'),find=sel=>body.querySelector(sel);
    const document={body,activeElement:body,createElement:tag=>new Node(tag),getElementById:id=>all(body).find(x=>x.id===id)};
    const btn=label=>all(body).find(el=>el.tag==='button'&&el.getAttribute('aria-label')===label);
    async function request(url,options={}){
      const b=options.body?structuredClone(options.body):null;
      requests.push({url,b});
      assert.equal(options.adoptProfile,false);
      if(url==='/api/professions/catalog')return professionCatalog();
      let value;
      if(url==='/api/professions')value=store.getProfessions(account);
      else if(url==='/api/professions/action')value=store.professionAction(account,b);
      else if(url==='/api/station/interactions')value=b?store.stationInteractionAction(account,b):get();
      else if(url==='/api/station/interactions/coin')value=store.stationCoinAction(account,b,session);
      else if(url==='/api/station/interactions/honor')value=store.stationHonorAction(account,b,session);
      else assert.fail('意外请求 '+url);
      return flow(structuredClone(value),b);
    }
    const c={document,console,crypto,AbortController,Date:class extends Date{static now(){return time;}},performance:{now:()=>time},
      sessionStorage:{setItem:(k,v)=>saved.set(k,v),getItem:k=>saved.get(k),removeItem:k=>saved.delete(k)},
      setInterval(fn){timers.add(fn);return fn;},clearInterval(fn){timers.delete(fn);},setTimeout(){},clearTimeout(){},
      addEventListener:(k,f)=>(callbacks[k]??=[]).push(f),removeEventListener(){},
      BoxAPI:{getProfile:()=>user,adopt(v){user=v;emit('box:profile',v);return v;},request},
      BoxOnline:{flushMovement:async()=>true},BoxScenes:{current:user.scene},
      BoxGame:{closePanels(){},openCitizenStatus:()=>c.BoxProfessions.openStatus(),
        moveTo(x,y,run,opts){move(x,y,user.scene,user.server);queueMicrotask(opts.onArrival);}}};
    c.window=c;
    for(const f of ['local-station-interactions.js','local-professions.js'])
      vm.runInNewContext(files(f),c,{filename:f});
    const pro=c.BoxProfessions,station=c.BoxStationInteractions.init({container:body});
    async function trash(){assert.ok(station.openStation('station-trash'));await settle();}
    async function tick(ms){shift(ms);for(const f of [...timers])f();await settle();}
    return {context:c,find,btn,pro,station,body,trash,tick,emit,api:c.BoxAPI,transform(f){flow=f;}};
  }
  return {store,account,session,requests,fill,page,move,profile,day,get,shift,saved,
    starts:()=>requests.filter(r=>r.b?.action==='boost'),posts:()=>requests.filter(r=>r.b?.targetId)};
}
async function boostPage(u){
  await u.pro.openStatus();u.btn('德智体双倍取材').click();
}
const start=u=>{u.btn('开启双倍').click();u.btn('确认开启双倍').click();};
module.exports={settle,minute,play,boostPage,start};
