const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const directory=path.resolve(__dirname,'../public/legacy/canvas/yinwei'),html=fs.readFileSync(path.join(directory,'index.html'),'utf8'),source=fs.readFileSync(path.join(directory,'yinwei.js'),'utf8'),css=fs.readFileSync(path.join(directory,'yinwei.css'),'utf8');
const copy=value=>JSON.parse(JSON.stringify(value));
function recorder(){
  const operations=[];return new Proxy({operations},{get(target,key){if(key in target)return target[key];return (...args)=>operations.push([key,...args]);},set(target,key,value){target[key]=value;operations.push(['set',key,value]);return true;}});
}
class Element{
  constructor(tag='div',attrs={}){
    this.tagName=tag.toUpperCase();this.attrs={...attrs};this.children=[];this.style={};this.listeners={};this.width=Number(attrs.width)||92;this.height=Number(attrs.height)||78;this.context=recorder();this._html='';
    const classes=new Set((attrs.class||'').split(/\s+/).filter(Boolean));this.classList={add:n=>classes.add(n),remove:n=>classes.delete(n),contains:n=>classes.has(n),toggle(n,force){if(force===undefined)force=!classes.has(n);force?classes.add(n):classes.delete(n);return force;}};
  }
  set className(value){this.attrs.class=value;}
  get className(){return this.attrs.class||'';}
  setAttribute(key,value){this.attrs[key]=String(value);}
  getAttribute(key){return this.attrs[key]??null;}
  appendChild(node){node.parentElement=this;this.children.push(node);return node;}
  set innerHTML(value){
    this._html=value;this.children=[];let current=this;const tokens=String(value).match(/<[^>]+>/g)||[];
    for(const token of tokens){if(token.startsWith('</')){current=current.parentElement||this;continue;}const opening=token.match(/^<([\w-]+)/);if(!opening)continue;
      const attrs={};for(const match of token.matchAll(/([\w-]+)="([^"]*)"/g))attrs[match[1]]=match[2];const node=current.appendChild(new Element(opening[1],attrs));
      if(!['input','img','br'].includes(opening[1])&&!token.endsWith('/>'))current=node;
    }
  }
  get innerHTML(){return this._html;}
  matches(selector){
    return selector.split(',').some(raw=>{const query=raw.trim();if(query.startsWith('.'))return this.className.split(/\s+/).includes(query.slice(1));
      const attribute=query.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);if(attribute)return Object.hasOwn(this.attrs,attribute[1])&&(attribute[2]===undefined||this.attrs[attribute[1]]===attribute[2]);
      return query.toLowerCase()===this.tagName.toLowerCase();});
  }
  closest(selector){for(let node=this;node;node=node.parentElement)if(node.matches(selector))return node;return null;}
  querySelectorAll(selector){const matches=[];for(const child of this.children){if(child.matches(selector))matches.push(child);matches.push(...child.querySelectorAll(selector));}return matches;}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
  getContext(){assert.equal(this.tagName,'CANVAS','native guard images must never receive canvas rendering');return this.context;}
}
function fixture(){
  const elements=new Map(),events={},writes=[],saves=new Map();let profile={account:'7110001',name:'编辑盒子甲',coins:2381,inventory:{caps:[],items:[]}};
  for(const match of html.matchAll(/<([\w-]+)\b([^>]*\bid="([^"]+)"[^>]*)>/g)){const attrs={};for(const a of match[2].matchAll(/([\w-]+)="([^"]*)"/g))attrs[a[1]]=a[2];elements.set(match[3],new Element(match[1],attrs));}
  const el=id=>{assert.ok(elements.has(id),'missing real page element '+id);return elements.get(id);};
  el('pm-color-popup').appendChild(el('pm-color-hex'));el('pm-color-popup').appendChild(el('pm-color-palette'));el('pm-color-popup').appendChild(el('pm-color-close'));
  const document={readyState:'loading',getElementById:el,createElement:tag=>new Element(tag),addEventListener:(name,fn)=>(events[name]??=[]).push(fn),querySelector:selector=>[...elements.values()].find(e=>e.matches(selector))||null,querySelectorAll:selector=>[...elements.values()].filter(e=>e.matches(selector))};
  const BoxAPI={getProfile:()=>profile},BoxSave={load:async slot=>copy(saves.get(profile.account+':'+slot)??null),write:async(slot,data)=>{writes.push({account:profile.account,slot,data:copy(data)});saves.set(profile.account+':'+slot,copy(data));},flush:async()=>{},status(){}};
  const context=vm.createContext({console,document,BoxAPI,BoxSave,window:{BoxAPI,location:{origin:'http://localhost'}},Image:class{set src(value){this.url=value;this.onload?.();}},Math,Date,Set,URL,setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},localStorage:{getItem(){throw Error('editor must not read shared wallet storage');},setItem(){throw Error('editor must not write shared wallet storage');}}});
  vm.runInContext(fs.readFileSync(path.join(directory,'../../local-kunta-appearance.js'),'utf8'),context);
  const instrumented=source.replace(/if \(document\.readyState === 'loading'\)[\s\S]*?else boot\(\);/,"globalThis.editor={boot,Store,Render,Views,PARTS,COLORS,COLOR_PALETTE,bind,Tutorial,Battle,FX,tryClose};");assert.notEqual(instrumented,source);vm.runInContext(instrumented,context);
  const api=context.editor;api.Store.state=api.Store.defaults();api.Store.state.bag=api.Store.defaultBag();
  function click(target){const event={target};for(let node=target;node;node=node.parentElement){node.onclick?.(event);for(const fn of node.listeners.click||[])fn(event);}for(const fn of events.click||[])fn(event);}
  function input(target,value){target.value=value;for(const fn of target.listeners.input||[])fn({target});}
  const prepare=()=>{api.Views.renderPapermaker();api.bind();};
  return {api,el,elements,events,context,writes,saves,saveBridge:BoxSave,click,input,prepare,profile:()=>profile,account:value=>{profile={...profile,...value};}};
}

test('all six observed lessons navigate through real buttons and keep their own explanations',()=>{
 const x=fixture();x.api.bind();x.click(x.el('go-lessons'));assert.equal(x.api.Views.current,'lessons');assert.equal(x.el('topbar').classList.contains('hidden'),true);
 assert.deepEqual(copy(x.api.Tutorial.lessons.map(v=>v.name)),['战斗基础','挑战好友','使命之塔','装备升级','道具使用','装备合成']);
 for(let n=0;n<6;n++){x.click(x.el('lesson-menu-cards').children[n]);assert.equal(x.api.Views.current,'lesson');assert.equal(x.api.Tutorial.state.id,x.api.Tutorial.lessons[n].id);assert.equal(x.el('lesson-title').textContent,x.api.Tutorial.lessons[n].name);assert.ok(x.el('lesson-copy').textContent.length>20);x.click(x.el('lesson-menu'));assert.equal(x.api.Views.current,'lessons');assert.equal(x.api.Tutorial.state,null);}
 x.click(x.el('lessons-back'));assert.equal(x.api.Views.current,'profile');assert.equal(x.writes.length,0);
});
test('sample 56/5/2 preparation contains two full 12-slot sides and eight locks per side',()=>{
 const x=fixture();x.api.Tutorial.open('basics');assert.equal(x.el('lesson-me-hp').textContent,56);assert.equal(x.el('lesson-enemy-hp').textContent,56);
 for(const id of ['lesson-me-slots','lesson-enemy-slots']){const slots=x.el(id).children;assert.equal(slots.length,12);assert.equal(slots.filter(s=>s.className.includes('is-locked')).length,8);for(const slot of slots){assert.equal(slot.textContent,'');assert.match(slot.getAttribute('aria-label'),/第\d+格/);}}
 assert.equal(x.api.Store.state.hp,100);assert.equal(x.api.Store.state.strength,12);assert.equal(x.api.Store.state.agility,10);assert.equal(x.writes.length,0);
});
test('category buttons select an actual sample, unlocked slots equip/remove it, locks and enemy slots are read-only',()=>{
 const x=fixture();x.api.Tutorial.open('basics');const t=x.api.Tutorial,original=copy(x.api.Store.state);
 x.click(x.el('lesson-cats').children[1]);assert.equal(t.state.cat,'武器');x.click(x.el('lesson-quick').children[0]);assert.equal(t.state.selected,'sword');x.click(x.el('lesson-me-slots').children[0]);assert.equal(t.state.slots[0],'sword');assert.equal(t.state.selected,null);
 x.click(x.el('lesson-me-slots').children[5]);assert.match(t.state.feedback,/未开放/);assert.equal(t.state.slots[5],null);x.click(x.el('lesson-enemy-slots').children[0]);assert.match(t.state.feedback,/不能替对方/);assert.equal(t.state.slots[0],'sword');
 x.click(x.el('lesson-me-slots').children[0]);assert.equal(t.state.slots[0],null);assert.deepEqual(copy(x.api.Store.state),original);assert.equal(x.writes.length,0);
});
test('a sample item cannot occupy two slots or arrive from an invalid category/index',()=>{
 const x=fixture(),t=x.api.Tutorial;t.open('basics');assert.equal(t.choose('sword'),false);assert.equal(t.chooseCategory('forged'),false);assert.equal(t.equip(-1),false);assert.equal(t.equip(1.5),false);assert.equal(t.equip(12),false);
 t.choose('talisman');t.equip(0);t.choose('talisman');t.equip(1);assert.equal(t.state.slots[0],null);assert.equal(t.state.slots[1],'talisman');t.chooseCategory('道具');t.choose('potion');assert.equal(t.equip(2),false);assert.equal(t.state.slots[2],null);assert.equal(x.writes.length,0);
});
test('basic battle practice changes only example HP and never starts Battle, consumes items or settles a reward',()=>{
 const x=fixture(),t=x.api.Tutorial,before=copy(x.api.Store.state),wallet=copy(x.profile());let starts=0,settles=0;x.api.Battle.start=()=>starts++;x.api.Views.showResult=()=>settles++;x.api.bind();t.open('basics');assert.equal(t.primary(),false);t.choose('talisman');t.equip(0);
 for(let i=0;i<7;i++)x.click(x.el('lesson-primary'));assert.equal(t.state.enemyHp,0);assert.equal(t.state.finished,true);assert.match(t.state.feedback,/没有结算奖励/);assert.equal(starts,0);assert.equal(settles,0);assert.equal(x.writes.length,0);assert.deepEqual(copy(x.api.Store.state),before);assert.deepEqual(x.profile(),wallet);x.click(x.el('lesson-primary'));assert.equal(t.state.enemyHp,56);assert.equal(t.state.finished,false);
});
test('friend and tower pages have bounded actionable selections and no messages or permanent floor unlocks',()=>{
 const x=fixture(),t=x.api.Tutorial;t.open('friends');x.click(x.el('lesson-options').children[1]);assert.equal(t.state.opponent,1);assert.equal(x.el('lesson-enemy-name').textContent,'练习对手');assert.equal(t.setOpponent(99),false);assert.equal(t.setFloor(2),false);
 t.open('tower');x.click(x.el('lesson-options').children[2]);assert.equal(t.state.floor,3);assert.match(x.el('lesson-enemy-name').textContent,/练习层3/);assert.equal(t.setFloor(0),false);assert.equal(t.setFloor(4),false);t.menu();t.open('tower');assert.equal(t.state.floor,1);assert.equal(x.writes.length,0);
});
test('upgrade, potion and synthesis lessons perform distinct temporary interactions without changing inventory',()=>{
 const x=fixture(),t=x.api.Tutorial,before=copy(x.api.Store.state);t.open('upgrade');assert.equal(t.primary(),false);t.choose('sword');assert.equal(t.primary(),true);assert.equal(t.state.upgrade,1);assert.match(t.state.feedback,/演练强化/);
 t.open('items');assert.equal(t.state.meHp,32);t.choose('potion');t.primary();assert.equal(t.state.meHp,44);t.choose('potion');t.primary();assert.equal(t.state.meHp,56);t.choose('potion');assert.equal(t.primary(),false);
 t.open('combine');t.choose('ore');assert.equal(t.primary(),false);t.choose('ore');assert.equal(t.state.materials.length,0);t.choose('ore');t.choose('fragment');assert.equal(t.primary(),true);assert.equal(t.state.combined,true);assert.equal(t.state.selected,'talisman');t.equip(0);assert.equal(t.state.slots[0],'talisman');assert.equal(x.writes.length,0);assert.deepEqual(copy(x.api.Store.state),before);
});
test('skip, Escape, reset and close return to usable screens with no retained sample progress',async()=>{
 const x=fixture(),t=x.api.Tutorial;x.api.bind();t.open('basics');t.choose('talisman');t.equip(0);x.click(x.el('lesson-reset'));assert.equal(t.state.slots[0],null);x.click(x.el('lesson-skip'));assert.equal(x.api.Views.current,'lessons');assert.equal(t.state,null);
 t.open('items');for(const fn of x.events.keydown||[])fn({key:'Escape',preventDefault(){}});assert.equal(x.api.Views.current,'lessons');for(const fn of x.events.keydown||[])fn({key:'Escape',preventDefault(){}});assert.equal(x.api.Views.current,'profile');t.open('combine');await x.api.tryClose();assert.equal(x.api.Views.current,'profile');assert.equal(t.state,null);
});
test('first appearance save enters the example lesson without replacing appearance or granting tutorial stats',async()=>{
 const x=fixture();x.api.Store.state.avatar.eye=4;x.api.Store.state.avatar.blush=3;await x.api.Views.finishPapermaker();assert.equal(x.api.Views.current,'lesson');assert.equal(x.api.Tutorial.state.id,'basics');assert.equal(x.api.Store.state.isFirstTime,false);assert.equal(x.api.Store.state.avatar.eye,4);assert.equal(x.api.Store.state.avatar.blush,3);assert.equal(x.api.Store.state.hp,100);assert.equal(x.api.Store.state.trainingPoints,1200);assert.ok(x.writes.length>=1);
 await x.api.Views.finishPapermaker();assert.equal(x.api.Views.current,'profile');assert.equal(x.api.Tutorial.state,null);
});

test('a failed pending-save flush leaves the lesson usable until exit can be retried',async()=>{
 const x=fixture();x.api.Tutorial.open('basics');x.api.Tutorial.choose('talisman');x.api.Tutorial.equip(0);x.saveBridge.flush=async()=>{throw Error('offline');};await x.api.tryClose();assert.equal(x.api.Views.current,'lesson');assert.equal(x.api.Tutorial.state.slots[0],'talisman');assert.equal(x.api.Tutorial.primary(),true);x.saveBridge.flush=async()=>{};await x.api.tryClose();assert.equal(x.api.Views.current,'profile');assert.equal(x.api.Tutorial.state,null);
});
test('go to my preparation keeps original authenticated save and playable battle path',()=>{
 const x=fixture(),t=x.api.Tutorial;x.api.bind();t.open('basics');x.click(x.el('lesson-real'));assert.equal(x.api.Views.current,'prepare');assert.equal(t.state,null);assert.equal(x.el('prep-me-name').textContent,x.profile().name);assert.equal(x.el('prep-me-lv').textContent,x.api.Store.state.level);
 // Readiness and the unchanged local cost now belong to actual Battle.start.
 // A stubbed start must neither consume training values nor write a save.
 let started=0;x.api.Battle.start=()=>started++;const energy=x.api.Store.state.energy;x.click(x.el('prep-fight'));assert.equal(started,1);assert.equal(x.api.Views.current,'battle');assert.equal(x.api.Store.state.energy,energy);assert.equal(x.api.Store.state.hp,100);assert.equal(x.writes.length,0);
});
test('all new art is local and original 278x214 guard remains native; no original story reward claims are present',()=>{
 for(const file of ['lesson-board-v1.png','preparation-board-v1.png','tutorial-icons-v1.png','tutorial-avatars-v1.png'])assert.ok(fs.existsSync(path.join(directory,'assets',file)),file);
 const x=fixture();assert.equal(x.el('screen-lesson').getAttribute('aria-label'),'隐卫教学练习');const native=path.resolve(directory,'../../map/npc/ironGuard.png');const b=fs.readFileSync(native);assert.equal(b.readUInt32BE(16),278);assert.equal(b.readUInt32BE(20),214);
 for(const lesson of x.api.Tutorial.lessons)assert.doesNotMatch(lesson.copy,/领取.*100|获得.*人参叶|已完成使命/);
});

async function manual({member=true,hash='#club',failure=false}={}){
 const e=fixture(),scope={account:e.profile().account,scene:'9',server:1},calls=[],sent=[];
 e.account(scope);
 const host={postMessage:(d,o)=>sent.push([copy(d),o]),BoxAPI:e.context.BoxAPI};
 e.context.URLSearchParams=URLSearchParams;
 const frame=new Element('iframe');frame.parentElement={id:'game2'};
 e.context.document.documentElement=new Element('html');
 Object.assign(e.context.window,{parent:host,frameElement:frame,location:{origin:'http://localhost',search:'?view=lessons',hash}});
 Object.assign(e.context.BoxAPI,{
  requireSession:async()=>{calls.push('session');return e.profile();},
  request:async(path,options)=>{calls.push(path);assert.equal(options?.adoptProfile,false);if(failure)throw Error('离线');
    return {serverTime:10000,kunta:member?{account:scope.account,level:2,revision:3}:null,enrollment:{guardRequired:!member}};}
 });
 e.api.Store.state=null;
 e.api.Store.load=()=>{throw Error('不能进入私人演练');};
 e.saveBridge.flush=async()=>{throw Error('没有待保存的私人演练');};
 await e.api.boot();return {...e,scope,calls,sent};
}
test('昆塔秘籍 · 六门课从真实目录进入，示范不改存档，每堂课均有自己的正式入口',async()=>{
 for(const [index,id,caption] of [[0,'basics','去道场修炼'],[1,'friends','好友对战'],[2,'tower','前往选层厅'],[3,'upgrade','找小强升级'],[4,'items','打开行囊'],[5,'combine','查看配方']]){
  const e=await manual();assert.equal(e.api.Views.current,'lessons');assert.equal(e.el('lessons-back').textContent,'返回昆塔手册');
  for(const key of ['go-kunta','go-missions','guide-confirm','topbar'])assert.ok(e.el(key).classList.contains('hidden'));
  assert.ok(e.context.window.frameElement.classList.contains('lesson-menu-open'));
  assert.ok(!e.el('lessons-back').classList.contains('hidden'));
  e.click(e.el('lesson-menu-cards').children[index]);assert.equal(e.api.Tutorial.state.id,id);
  assert.ok(!e.context.window.frameElement.classList.contains('lesson-menu-open'));
  e.click(e.el('lesson-primary'));e.click(e.el('lesson-reset'));assert.equal(e.el('lesson-real').textContent,caption);
  e.click(e.el('lesson-real'));e.click(e.el('lesson-real'));
  assert.deepEqual(e.calls,['session','/api/kunta']);
  assert.deepEqual(e.sent,[[{type:'box-world:journey-go',rule:'kuntaLessons',destination:id,target:e.scope},'http://localhost']]);
  assert.equal(e.api.Store.state,null);assert.equal(e.writes.length,0);
 }
});
test('昆塔秘籍 · 未登记只引导去守卫，失联或换号不能直接转场，退出和返回分开',async()=>{
 const e=await manual({member:false,hash:''});assert.ok(e.el('lessons-back').classList.contains('hidden'));e.click(e.el('lesson-menu-cards').children[1]);
 assert.equal(e.el('lesson-real').textContent,'找铁甲守卫');e.click(e.el('lesson-real'));
 assert.equal(e.sent[0][0].destination,'guard');assert.equal(e.writes.length,0);
 const b=await manual();b.click(b.el('lessons-back'));assert.equal(b.sent[0][0].destination,'book');
 const f=await manual({failure:true});assert.equal(f.api.Views.current,'lessons');f.click(f.el('lesson-menu-cards').children[2]);
 assert.equal(f.el('lesson-real').disabled,true);f.click(f.el('lesson-real'));assert.equal(f.sent.length,0);
 const x=await manual({hash:''});x.click(x.el('lesson-menu-cards').children[0]);
 x.account({account:'7000007'});x.click(x.el('lesson-real'));assert.equal(x.sent.length,0);
 const esc=()=>x.events.keydown.forEach(fn=>fn({key:'Escape',preventDefault(){this.defaultPrevented=true;}}));
 esc();assert.equal(x.api.Views.current,'lessons');assert.ok(x.context.window.frameElement.classList.contains('lesson-menu-open'));esc();assert.equal(x.sent[0][0].type,'box-world-close-game');
});
