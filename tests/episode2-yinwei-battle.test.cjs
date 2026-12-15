const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const directory=path.resolve(__dirname,'../public/legacy/canvas/yinwei'),html=fs.readFileSync(path.join(directory,'index.html'),'utf8'),source=fs.readFileSync(path.join(directory,'yinwei.js'),'utf8');
const copy=value=>JSON.parse(JSON.stringify(value));

function fixture({images='ready'}={}){
 const elements=new Map(),events={},windowEvents={},writes=[],requests=[],pendingImages=[],timers=new Map(),draws=[];let nextTimer=0,now=0,activeElement=null;
 let profile={account:'7110001',name:'演练盒子甲',coins:2381,diamonds:91,inventory:{caps:[],items:[]}};
 class Element{
  constructor(tag='div',attrs={}){this.tagName=tag.toUpperCase();this.attrs={...attrs};this.children=[];this.style={};this.listeners={};this.width=Number(attrs.width)||150;this.height=Number(attrs.height)||190;this.classes=new Set((attrs.class||'').split(/\s+/).filter(Boolean));this.disabled=Object.hasOwn(attrs,'disabled');const self=this;this.classList={add(...xs){xs.forEach(x=>self.classes.add(x));},remove(...xs){xs.forEach(x=>self.classes.delete(x));},contains:x=>self.classes.has(x),toggle(x,force){if(force===undefined)force=!self.classes.has(x);force?self.classes.add(x):self.classes.delete(x);return force;}};}
  set className(x){this.classes=new Set(x.split(/\s+/).filter(Boolean));}get className(){return [...this.classes].join(' ');}
  set innerHTML(x){this._html=x;this.children.forEach(n=>n.parentNode=null);this.children=[];}get innerHTML(){return this._html||'';}
  setAttribute(k,v){this.attrs[k]=String(v);}getAttribute(k){return this.attrs[k]??null;}
  append(...nodes){for(const node of nodes)this.appendChild(node);}remove(){this.parentNode?.removeChild(this);}
  appendChild(n){n.parentNode=n.parentElement=this;this.children.push(n);return n;}removeChild(n){this.children=this.children.filter(x=>x!==n);n.parentNode=n.parentElement=null;}
  matches(s){return s.split(',').some(raw=>{const x=raw.trim();if(x.startsWith('.'))return this.classes.has(x.slice(1));if(x.startsWith('#'))return this.attrs.id===x.slice(1);return x.toUpperCase()===this.tagName;});}
  querySelectorAll(s){return this.children.flatMap(n=>[...(n.matches(s)?[n]:[]),...n.querySelectorAll(s)]);}querySelector(s){return this.querySelectorAll(s)[0]||null;}
  closest(s){for(let n=this;n;n=n.parentElement)if(n.matches(s))return n;return null;}
  addEventListener(k,fn){(this.listeners[k]??=[]).push(fn);}focus(){activeElement=this;}
  getContext(){return new Proxy({},{get:(o,k)=>o[k]||(()=>{}),set:(o,k,v)=>(o[k]=v,true)});}
 }
 for(const match of html.matchAll(/<([\w-]+)\b([^>]*\bid="([^"]+)"[^>]*)>/g)){const attrs={};for(const a of match[2].matchAll(/([\w-]+)="([^"]*)"/g))attrs[a[1]]=a[2];if(/\sdisabled(?:\s|>)/.test(match[0]))attrs.disabled='';elements.set(match[3],new Element(match[1],attrs));}
 const el=id=>{assert.ok(elements.has(id),'real page element '+id);return elements.get(id);};el('bt-me').appendChild(el('bt-me-fx'));el('bt-en').appendChild(el('bt-en-fx'));
 const document={readyState:'loading',getElementById:el,createElement:t=>new Element(t),createTextNode:text=>Object.assign(new Element('#text'),{textContent:String(text)}),addEventListener:(k,f)=>(events[k]??=[]).push(f),querySelector:s=>[...elements.values()].find(n=>n.matches(s))||null,querySelectorAll:s=>[...elements.values()].filter(n=>n.matches(s))};
 const BoxAPI={getProfile:()=>profile,request(...args){requests.push(args);throw Error('battle must not call wallet/network mutations');}},BoxSave={write:async(slot,data)=>writes.push({account:profile.account,slot,data:copy(data)}),flush:async()=>{},status(){}};
 const timeout=(fn,ms)=>{const id=++nextTimer;timers.set(id,{at:now+ms,fn});return id;},clear=id=>timers.delete(id);
 const window={BoxAPI,location:{origin:'http://localhost',search:''},addEventListener:(k,f)=>(windowEvents[k]??=[]).push(f)};window.parent=window;
 const context=vm.createContext({console,window,document,BoxAPI,BoxSave,Image:class{set src(path){this.path=path;if(images==='pending')pendingImages.push(this);else if(images==='failed')this.onerror?.();else this.onload?.();}},Math,Date:class extends Date{static now(){return 123456789+now;}},Set,URL,URLSearchParams,setTimeout:timeout,clearTimeout:clear,setInterval:()=>0,clearInterval(){},localStorage:{getItem(){throw Error('no shared wallet storage');},setItem(){throw Error('no shared wallet storage');}}});
  document.body=new Element('body');
  vm.runInContext(fs.readFileSync(path.join(directory,'battle-loading.js'),'utf8'),context);
  vm.runInContext(fs.readFileSync(path.join(directory,'../../local-kunta-appearance.js'),'utf8'),context);
 const instrumented=source.replace(/if \(document\.readyState === 'loading'\)[\s\S]*?else boot\(\);/,"globalThis.game={Store,Render,Views,Battle,FX,SkipConfirm,bind,tryClose};");assert.notEqual(instrumented,source);vm.runInContext(instrumented,context);
 const api=context.game;api.Store.state=api.Store.defaults();api.Store.state.bag=api.Store.defaultBag();api.Render.to=(canvas,avatar)=>draws.push({id:canvas.attrs.id,avatar:copy(avatar)});api.bind();
 function advance(ms){const until=now+ms;let steps=0;for(;;){const due=[...timers].filter(([,t])=>t.at<=until).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!due)break;assert.ok(++steps<10000,'bounded battle clock');now=due[1].at;timers.delete(due[0]);due[1].fn();}now=until;}
 function click(id){const node=el(id);if(!node.disabled)node.onclick?.({target:node});}
 function key(key){const event={key,preventDefault(){this.prevented=true;}};(events.keydown||[]).forEach(fn=>fn(event));return event;}
 function emit(name){(windowEvents[name]||[]).forEach(fn=>fn());}
 function preview(){return {name:'已选练习对手',level:4,hp:300,hpMax:300,atk:12,strength:5,agility:2,element:'水',avatar:api.Store.defaultAvatar()};}
 function start(arena='temple'){api.Views.go('prepare');api.Views.arena=arena;api.Views.enemyPreview=preview();return api.Views.tryFight();}
 return {api,el,advance,click,key,emit,start,writes,requests,draws,pendingImages,body:document.body,focus:()=>activeElement,profile:()=>profile,account:account=>profile={...profile,account},timerCount:()=>timers.size};
}

test('a battle spends the original local cost only after all artwork is ready and retains its selected opponent',async()=>{
 const x=fixture({images:'pending'}),wallet=copy(x.profile()),started=x.start('classroom');assert.equal(x.api.Battle.phase,'loading');assert.equal(x.api.Store.state.hp,100);assert.equal(x.api.Store.state.energy,100);assert.equal(x.writes.length,0);
 x.pendingImages.forEach(img=>img.onload());assert.equal(await started,true);assert.equal(x.api.Store.state.hp,90);assert.equal(x.api.Store.state.energy,95);assert.equal(x.writes.length,1);assert.equal(x.el('bt-en-name').textContent,'已选练习对手');assert.equal(x.el('bt-en-lv').textContent,'Lv4');assert.equal(x.el('bt-arena').src,'assets/episode2/arena-classroom-v1.png');
 assert.equal(x.draws.filter(v=>v.id.includes('portrait')).length,2);for(const id of ['bt-me-slots','bt-en-slots'])assert.equal(x.el(id).children.length,6);assert.deepEqual(x.profile(),wallet);assert.equal(x.requests.length,0);
 const hp=x.api.Battle.en.hp;assert.equal(x.el('battle-countdown').textContent,'3');x.advance(900);assert.equal(x.el('battle-countdown').textContent,'2');x.advance(900);assert.equal(x.el('battle-countdown').textContent,'1');assert.equal(x.api.Battle.en.hp,hp);x.advance(900);assert.equal(x.el('battle-countdown').classList.contains('hidden'),true);assert.equal(x.api.Battle.phase,'active');assert.equal(x.el('battle-skill').textContent,'急速旋转');
});

test('failed artwork, closing during readiness and account changes during readiness consume no training state',async()=>{
 const failed=fixture({images:'failed'});assert.equal(await failed.start(),false);assert.equal(failed.api.Views.current,'prepare');assert.equal(failed.api.Store.state.energy,100);assert.equal(failed.writes.length,0);
 for(const method of ['close','account']){const x=fixture({images:'pending'}),pending=x.start();if(method==='close')x.click('battle-close');else x.account('7110002');x.pendingImages.forEach(img=>img.onload());assert.equal(await pending,false);assert.equal(x.api.Views.current,'prepare');assert.equal(x.api.Battle.phase,'idle');assert.equal(x.api.Store.state.hp,100);assert.equal(x.writes.length,0);x.advance(20000);assert.equal(x.el('result-mask').classList.contains('hidden'),true);}
});

test('skip opens the observed two-diamond quote with payment disabled while the battle clock continues',async()=>{
 const x=fixture();await x.start();x.api.Battle.calc=()=>({dmg:8,crit:true,factor:1});const wallet=copy(x.profile()),hp=x.api.Battle.en.hp,turn=x.api.Battle.turn,writes=x.writes.length;x.click('battle-skip');assert.equal(x.api.SkipConfirm.visible,true);assert.equal(x.el('battle-skip-pay').disabled,true);assert.match(x.el('battle-skip-pay').getAttribute('title'),/尚未恢复/);assert.equal(x.focus(),x.el('battle-skip-cancel'));assert.equal(x.api.Battle.en.hp,hp);assert.equal(x.api.Battle.turn,turn);x.click('battle-skip-pay');assert.equal(x.writes.length,writes);
 x.advance(3280);assert.equal(x.api.SkipConfirm.visible,true);assert.equal(x.api.Battle.en.hp,hp-8);assert.equal(x.el('bt-en-fx').children.length,1);assert.match(x.el('bt-en-fx').children[0].textContent,/暴击 -8/);assert.match(x.el('bt-en').style.transform,/translateX/);assert.equal(x.writes.length,writes);assert.deepEqual(x.profile(),wallet);assert.equal(x.requests.length,0);
 assert.equal(x.key('Tab').prevented,true);assert.equal(x.focus(),x.el('battle-skip-cancel'));x.key('Escape');assert.equal(x.api.Views.current,'battle');assert.equal(x.api.SkipConfirm.visible,false);assert.equal(x.focus(),x.el('battle-skip'));x.click('battle-skip');x.click('battle-skip-cancel');assert.equal(x.api.SkipConfirm.visible,false);assert.equal(x.api.Battle.running,true);
});

test('victory and defeat show tears, settle the existing local reward once, and return to a clean reusable screen',async()=>{
 for(const win of [true,false]){const x=fixture();await x.start();x.advance(2700);x.api.FX.flush();x.api.Battle.me.hp=win?45:0;x.api.Battle.en.hp=win?0:12;const wallet=copy(x.profile()),diamond=x.api.Store.state.diamond,exp=x.api.Store.state.exp,points=x.api.Store.state.trainingPoints;x.api.Battle.finish();x.api.Battle.finish();assert.equal(x.el(win?'bt-en':'bt-me').classList.contains('has-tears'),true);assert.equal(x.el(win?'bt-en':'bt-me').classList.contains('defeated'),true);x.advance(1300);assert.equal(x.el('result-mask').classList.contains('hidden'),false);assert.equal(x.api.Store.state[win?'wins':'loses'],1);assert.ok(x.api.Store.state.exp>exp);assert.ok(x.api.Store.state.trainingPoints>points);assert.equal(x.api.Store.state.diamond,diamond);assert.deepEqual(x.profile(),wallet);assert.equal(x.requests.length,0);const saves=x.writes.length;x.advance(20000);x.api.Battle.finish();assert.equal(x.writes.length,saves);x.click('result-ok');assert.equal(x.api.Views.current,'profile');assert.equal(x.api.Battle.phase,'idle');assert.equal(x.el(win?'bt-en':'bt-me').classList.contains('has-tears'),false);assert.equal(x.el('result-mask').classList.contains('hidden'),true);assert.equal(x.api.FX.timers.length,0);}
});

test('leaving an active round or pending result clears every callback, caption and confirmation without a late reward',async()=>{
 for(const method of ['close','pagehide','account','exit','pending-result']){const x=fixture();await x.start();x.advance(2700);x.click('battle-skip');if(method==='pending-result'){x.api.Battle.en.hp=0;x.api.Battle.finish();}const saved=x.writes.length,exp=x.api.Store.state.exp;if(method==='pagehide')x.emit('pagehide');else if(method==='account'){x.account('7110002');x.emit('box:profile');}else if(method==='exit')await x.api.tryClose();else x.click('battle-close');assert.equal(x.api.Battle.phase,'idle');assert.equal(x.api.FX.timers.length,0);assert.equal(x.api.SkipConfirm.visible,false);assert.equal(x.el('battle-countdown').classList.contains('hidden'),true);assert.equal(x.el('battle-skill').classList.contains('hidden'),true);assert.equal(x.el('bt-me').style.transform,'');x.advance(20000);assert.equal(x.api.Store.state.exp,exp);assert.equal(x.writes.length,saved);assert.equal(x.el('result-mask').classList.contains('hidden'),true);}
});

test('each restored arena can be selected for the next round without callbacks from the prior round',async()=>{
 const x=fixture();for(const arena of ['temple','classroom','fortress','underwater']){await x.start(arena);x.advance(950);assert.equal(x.el('bt-arena').src,'assets/episode2/arena-'+arena+'-v1.png');x.click('battle-close');assert.equal(x.api.Battle.running,false);assert.equal(x.api.Battle.phase,'idle');assert.equal(x.api.FX.timers.length,0);}assert.equal(x.writes.length,4);assert.equal(x.api.Store.state.energy,80);assert.equal(x.api.Store.state.hp,60);
});

test('all battle artwork ships locally at the agreed size and restored payment has no click handler',()=>{
 for(const [name,width,height] of [['arena-temple-v1',1024,630],['arena-classroom-v1',1024,630],['arena-fortress-v1',1024,630],['arena-underwater-v1',1024,630],['battle-hud-v1',1024,150],['skip-notebook-v1',340,250],['skip-button-v1',125,53],['defeat-tears-v1',143,48]]){const file=path.join(directory,'assets/episode2',name+'.png');assert.ok(fs.existsSync(file),name);const b=fs.readFileSync(file);assert.equal(b.readUInt32BE(16),width,name+' width');assert.equal(b.readUInt32BE(20),height,name+' height');}
 const x=fixture();assert.equal(x.el('battle-skip-pay').onclick,undefined);assert.match(html,/本地演练/);assert.doesNotMatch(source,/while\s*\(this\.me\.hp.*this\.en\.hp/);
});

test('preparation uses the existing clean dojo without changing the other scene routes',()=>{
 const x=fixture();assert.equal(x.api.Views.sceneUrl('meditationRoom'),'/map/restored/meditation-room-clean-v1.png');assert.equal(x.api.Views.sceneUrl('midao'),'/map/midao.jpg');
 const file=path.resolve(directory,'../../../map/restored/meditation-room-clean-v1.png'),b=fs.readFileSync(file);assert.equal(b.readUInt32BE(16),1024);assert.equal(b.readUInt32BE(20),645);
 const provenance=JSON.parse(fs.readFileSync(file.replace(/\.png$/,'.provenance.json'),'utf8'));assert.match(provenance.scope,/remove generator corner text/);
});

test('练习加载按已完成素材计数，取消后晚到的图片不扣体力也不覆盖新画面',async()=>{
 const x=fixture({images:'pending'}),pending=x.start('classroom');
 x.advance(90);assert.equal(x.body.querySelector('.kb-loading'),null);
 const art=x.pendingImages.filter(img=>img.path.startsWith('assets/episode2/'));
 assert.equal(art.length,5,'另有一张练习对手画像，备战预览不算战斗进度');
 art[0].onload();art[2].onload();await Promise.resolve();
 x.advance(50);
 const bar=x.body.querySelector('.kb-track');
 assert.equal(bar.getAttribute('aria-valuenow'),'33');
 assert.equal(x.body.querySelector('.kb-fill').style.width,'33%');
 const back=x.body.querySelector('.kb-cancel');back.listeners.click[0]();
 assert.equal(x.body.querySelector('.kb-loading'),null);
 for(const img of x.pendingImages)img.onload();
 assert.equal(await pending,false);
 assert.equal(x.writes.length,0);assert.equal(x.api.Store.state.energy,100);assert.equal(x.api.Store.state.hp,100);
 assert.equal(x.api.Views.current,'prepare');
});
