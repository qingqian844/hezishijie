const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {DatabaseSync}=require('node:sqlite');
const source=['entry','growth'].map(part=>fs.readFileSync(path.join(__dirname,'../../public/legacy/local-garage-'+part+'.js'),'utf8')).join('\n'),settle=()=>new Promise(resolve=>setImmediate(resolve));

// The adapter supplies actual request results. This factory adds only the
// DOM/clock harness and can run the same client against a Cookie-authenticated
// HTTP server without creating a database or manufacturing business receipts.
function createGarageHarness({profile:initialProfile,request,now=Date.now,advance}={}){
 if(typeof request!=='function')throw new TypeError('A request adapter is required');
 let profile=initialProfile,deferred=false,intervalId=0,transportCalls=0,stops=0;
 const requests=[],intervals=new Map(),events={},errors=[];
 const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
 function matches(node,selector){if(selector[0]==='.')return node.className.split(/\s+/).includes(selector.slice(1));if(selector[0]==='#')return node.id===selector.slice(1);if(selector==='button:not(:disabled)')return node.tagName==='button'&&!node.disabled;if(selector==='[tabindex="0"]')return node.tabIndex===0;if(selector==='[data-unlock-at]')return node.dataset.unlockAt!==undefined;return node.tagName===selector;}
 class Element{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.parent=null;this.className='';this.dataset={};this.style={};this.attributes={};this.events={};this.disabled=false;this.isConnected=false;this._text='';}
  append(...nodes){for(const n of nodes){n.parent=this;n.isConnected=true;this.children.push(n);}}
  replaceChildren(...nodes){for(const n of this.children){n.isConnected=false;n.parent=null;}this.children=[];this._text='';this.append(...nodes);}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);this.parent=null;this.isConnected=false;}
  set textContent(value){this.replaceChildren();this._text=String(value);}get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
  setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k]??null;}
  addEventListener(k,fn){(this.events[k]??=[]).push(fn);}focus(){document.activeElement=this;}
  querySelectorAll(s){const a=descendants(this).filter(n=>s.split(',').some(x=>matches(n,x)));return{length:a.length,forEach:f=>a.forEach(f),[Symbol.iterator]:function*(){yield*a;}};}
  querySelector(s){return[...this.querySelectorAll(s)][0]||null;}
  click(){if(!this.disabled)for(const f of this.events.click||[])f({preventDefault(){},stopPropagation(){}});}
 }
 const body=new Element('body');body.isConnected=true;const opener=new Element('button');body.append(opener);const map=new Element();map.id='mapContainer';body.append(map);
 const document={body,activeElement:opener,createElement:tag=>new Element(tag),querySelector:s=>body.querySelector(s)};
 const context={document,Date:{now,UTC:Date.UTC},console,setInterval:fn=>{intervals.set(++intervalId,fn);return intervalId;},clearInterval:id=>intervals.delete(id),addEventListener:(n,fn)=>events[n]=fn,BoxAPI:{getProfile:()=>profile,adopt:p=>{profile=p;context.BoxGarageGrowth.onProfile(p);},request:(url,options={})=>{
  const account=profile.account,row={url,options,account};requests.push(row);
  const execute=()=>{try{return Promise.resolve(request(url,options,account));}catch(error){return Promise.reject(error);}};
  if(deferred&&(options.method||deferred==='all'))return new Promise((resolve,reject)=>{row.resolve=()=>execute().then(resolve,reject);row.reject=reject;});return execute();
 }}};context.window=context;
 vm.runInNewContext(source,context);const api=context.BoxGarageGrowth;api.init({profile,onOpenTransport:()=>transportCalls++,stopMovement:()=>stops++,onError:e=>errors.push(e)});
 const get=s=>document.querySelector(s),button=label=>[...body.querySelectorAll('button')].find(n=>n.textContent===label);
 return{api,context,get,button,requests,intervals,events,errors,opener,get profile(){return profile;},get stops(){return stops;},get transportCalls(){return transportCalls;},defer:v=>deferred=v,advance(ms){if(advance)advance(ms);for(const fn of [...intervals.values()])fn();},adopt(p){profile=p;api.onProfile(p);}};
}

async function setup({coins=3000,claimed=false,countGarageRaces,friendCharmCase}={}){
 const {createGarageStore}=await import('../../server/garage-store.mjs'),db=new DatabaseSync(':memory:');db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL);CREATE TABLE claims(account TEXT,claim TEXT,claimed_at INTEGER,PRIMARY KEY(account,claim));');
 let profile={account:'1000001',server:1,name:'车手',scene:'garage',revision:0,coins,inventory:{caps:[],transports:[['f6','交通工具']]},outfit:{hat:'f6'}},time=100000,serial=0;
 db.prepare('INSERT INTO users VALUES(?,?)').run(profile.account,JSON.stringify(profile));
 const one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a),requireProfile=a=>JSON.parse(one('SELECT profile FROM users WHERE account=?',a).profile),transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}},persist=p=>{p.revision=requireProfile(p.account).revision+1;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);};
 const store=createGarageStore({db,one,run,countGarageRaces,friendCharmCase,getLiveActor:owner=>({server:profile.server,owner,scene:profile.scene}),requireProfile,transaction,persist,now:()=>time,uuid:()=> 'garage-'+(++serial),random:min=>min});if(claimed)profile=store.garageAction(profile.account,{action:'claimStarter'}).profile;
 const harness=createGarageHarness({profile,now:()=>time,advance:ms=>time+=ms,request:(url,options,account)=>{
  const parsed=new URL(url,'http://fixture');if(parsed.pathname==='/api/garage/heroes')return store.getGarageHeroes(account,{sessionId:'fixture'});
  return parsed.pathname==='/api/garage'?store.getGarage(account,parsed.searchParams.get('owner')??account):store.garageAction(account,options.body,{sessionId:'fixture'});
 }});
 Object.assign(harness,{store,db});Object.defineProperty(harness,'saved',{get:()=>requireProfile('1000001')});return harness;
}
module.exports={createGarageHarness,setup,settle};
