// Isolated DOM and server-response contract harness. This does not establish
// normal browser acceptance, ownership in a live account or original rules.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const clone=value=>JSON.parse(JSON.stringify(value));
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const source=name=>fs.readFileSync(path.join(__dirname,'../../public/legacy',name),'utf8');
const avatar={hair:0,brow:1,eye:0,mouth:0,blush:1,deco:0,hairColor:'#ffffff',skinColor:'#fff4e2',boxColor:'#e2a13c',blushColor:'#ff9aa2'};
const ids=['c644113a-0479-4cb3-8d63-b3799559a001','c644113a-0479-4cb3-8d63-b3799559a002','c644113a-0479-4cb3-8d63-b3799559a003','c644113a-0479-4cb3-8d63-b3799559a004','c644113a-0479-4cb3-8d63-b3799559a005'];
async function canonical({account='1234567',revision=3,totalXp=0,busy=false,tower=null,practice=null,loadout,rows}={}){
 const {deriveKuntaCombat,kuntaItemProjection}=await import('../../server/kunta-combat.mjs');
 const owned=rows||['wood','training-seal','stamina-charm','agility-charm','bamboo'].map((name,i)=>({account,instance_id:ids[i],item_id:'local:'+name,acquired_receipt_id:'contract-response-receipt-'+(i+1)}));
 const equip=loadout||{weapon:owned[0]?.instance_id??null,talisman:owned[1]?.instance_id??null,auxiliary:Array(12).fill(null)};
 const authority={schemaVersion:1,rulesVersion:1,revision,totalXp,qualifiedWins:0,chapterCount:0,loadout:equip},derived=deriveKuntaCombat(authority,owned);
 const equipped=new Map([['weapon',equip.weapon],['talisman',equip.talisman],...equip.auxiliary.map((id,index)=>[index,id])].filter(([,id])=>id!==null).map(([slot,id])=>[id,slot]));
 return {account,schemaVersion:1,rulesVersion:1,revision,...derived.growth,attribute:'普通',stamina:derived.combat.stats.total.stamina,strength:derived.combat.stats.total.strength,agility:derived.combat.stats.total.agility,stats:derived.combat.stats,loadout:derived.privateLoadout,slots:derived.slots.map(slot=>({...slot,item:derived.privateLoadout.auxiliary[slot.index]})),chapterCount:0,completedLessons:0,avatar:clone(avatar),bag:owned.map(row=>kuntaItemProjection(row,{privateFields:true,equippedSlot:equipped.get(row.instance_id)??null})),tower,practice,practiceProgress:{qualifiedWins:0,dailyXpWins:0,xpWinsRemaining:5},busy,combat:derived.combat};
}
const packet=(kunta,extra={})=>({kunta,enrollment:{eligible:true,scene:'tower1F',guardRequired:false},serverTime:100000,...extra});
async function catalog(){const [{kuntaCatalog}]=await Promise.all([import('../../server/kunta-catalog.mjs')]);return kuntaCatalog();}
async function battle(dto,targetId=1000,patch={}){
 const {TOWER_TARGET_BY_ID,TOWER_RULES}=await import('../../server/tower-catalog.mjs'),target=clone(TOWER_TARGET_BY_ID.get(targetId));
 return {id:'7a12316e-9fce-4b66-87a5-ef274e5dca00',mode:'tower',kind:'kuntaTower',rulesVersion:1,status:'active',server:1,scene:target.scene,returnScene:target.scene,floor:target.floor,target,combat:clone(dto.combat),ownedLoadout:clone(dto.loadout),turn:0,playerHp:dto.combat.maxHp,playerMaxHp:dto.combat.maxHp,enemyHp:target.combat.maxHp,enemyMaxHp:target.combat.maxHp,enemyName:target.name,focusUsed:false,attacks:0,defends:0,startedAt:100000,nextTurnAt:100000,expiresAt:1300000,endedAt:null,qualified:false,receiptId:null,receipt:null,growth:null,rules:{...clone(TOWER_RULES),floor:target.floor,scene:target.scene},log:['合同夹具服务器塔战回执'],...patch};
}
function wearFor(b){
 return ['weapon','mask'].flatMap(slot=>{
  const row=b.ownedLoadout?.[slot];
  if(!row?.maxDurability)return [];
  const {instanceId,itemId,durability:before}=row;
  return [{slot,instanceId,itemId,before,after:before-1,removed:before===1}];
 });
}
function receipt(b,patch={}){
 const wear=['awarded','daily-claimed'].includes(patch.prize)?wearFor(b):[];
 return {...wear.length&&{wear},id:'kunta-tower:'+b.id,kind:'kuntaTower',battleId:b.id,targetId:b.target.targetId,floor:b.floor,returnScene:b.scene,outcome:b.status,qualified:b.qualified,xpAdded:0,itemsGranted:[],worldCoins:0,economicReward:null,rulesVersion:1,...patch};}
function dom(){
 class Events{constructor(){this.events={};}addEventListener(type,fn){(this.events[type]??=[]).push(fn);}removeEventListener(type,fn){this.events[type]=(this.events[type]||[]).filter(item=>item!==fn);}emit(type,props={}){const e={type,target:this,preventDefault(){this.defaultPrevented=true;},stopPropagation(){},...props};for(const fn of [...(this.events[type]||[])])fn(e);return e;}}
 const descendants=e=>e.children.flatMap(child=>[child,...descendants(child)]);
 function simple(e,s){if(s.startsWith('.'))return e.className.split(/\s+/).includes(s.slice(1));if(s.startsWith('#'))return e.id===s.slice(1);const data=/^\[data-([a-z-]+)="([^"]+)"\]$/.exec(s);if(data)return e.dataset[data[1].replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase())]===data[2];return e.tagName===s.toUpperCase();}
 function matches(e,selector){return selector.split(',').some(choice=>{const parts=choice.trim().split(/\s+/);if(!simple(e,parts.pop()))return false;let p=e.parentNode;while(parts.length){const part=parts.pop();while(p&&!simple(p,part))p=p.parentNode;if(!p)return false;p=p.parentNode;}return true;});}
 class Element extends Events{
  constructor(tag){super();this.tagName=tag.toUpperCase();this.children=[];this.parentNode=null;this.className='';this.dataset={};this.attributes={};this.disabled=false;this._text='';this.style={};}
  get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}set textContent(value){this._text=String(value);this.replaceChildren();}
  append(...children){for(const child of children){child.remove();child.parentNode=this;this.children.push(child);}}
  replaceChildren(...children){for(const child of this.children)child.parentNode=null;this.children=[];this.append(...children);}
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
  contains(target){return target===this||descendants(this).includes(target);}
  setAttribute(key,value){this.attributes[key]=String(value);}getAttribute(key){return this.attributes[key]??null;}
  removeAttribute(key){delete this.attributes[key];}
  get classList(){const element=this;return {add(...names){element.className=[...new Set([...element.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove(...names){element.className=element.className.split(/\s+/).filter(name=>!names.includes(name)).join(' ');},contains(name){return element.className.split(/\s+/).includes(name);},toggle(name,force){const has=this.contains(name),add=force===undefined?!has:!!force;if(add)this.add(name);else this.remove(name);return add;}};}
  querySelectorAll(s){return descendants(this).filter(child=>matches(child,s));}querySelector(s){return this.querySelectorAll(s)[0]||null;}
  click(){if(!this.disabled)return this.emit('click');}getContext(){return {drawImage(){}};}
 }
 const document=new Events();document.body=new Element('body');document.createElement=tag=>new Element(tag);document.getElementById=id=>document.body.querySelector('#'+id);document.querySelector=s=>document.body.querySelector(s);
 return {document,Events,Element};
}
function setup({account='1234567',scene='tower1F',server=1,search='?target=1000',script='canvas/yinwei/tower.js',appId='tower-app',nonceUnavailable=false,secureRandomOnly=false,profilePatch={},motion=false,reducedMotion=false,holdBattleArt=false,huntField=null}={}){
 const d=dom(),requests=[],draws=[],messages=[],replacements=[],timers=new Map();let now=100000,nextTimer=0,nonce=0,saveAccess=0;
 let profile={account,name:'当前盒子',server,scene,coins:2718,bankCoins:900,revision:88,progress:{level:20},kunta:{level:999,strength:999999},inventory:{weapons:['unowned-counterfeit']},...profilePatch};
 const app=d.document.createElement('main');app.id=appId;d.document.body.append(app);
 const host=new d.Events(),root=new d.Events(),request=(url,options={})=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));
 const boxApi={getProfile:()=>profile,request,requireSession:async()=>profile};
 Object.assign(host,{BoxAPI:boxApi,postMessage:(data,origin)=>messages.push({data:clone(data),origin})});
 Object.assign(root,{window:root,parent:host,document:d.document,console,BoxAPI:boxApi,URLSearchParams,URL,performance:{now:()=>now},location:{origin:'http://localhost:3210',search,href:'http://localhost:3210/legacy/canvas/yinwei/tower.html'+search,replace:url=>replacements.push(url)},crypto:nonceUnavailable?{}:secureRandomOnly?{getRandomValues:array=>crypto.randomFillSync(array)}:{randomUUID:()=>('00000000-0000-4000-8000-'+String(++nonce).padStart(12,'0'))},BoxSave:new Proxy({},{get(){saveAccess++;throw Error('BoxSave must not be read');},set(){saveAccess++;throw Error('BoxSave must not be written');}}),BoxKuntaAppearance:{validate:value=>value&&value.boxColor?value:null,draw:(canvas,value)=>{if(!value||!value.boxColor)return false;draws.push({canvas,value:clone(value)});return true;}}});
 Object.assign(root,{setTimeout:(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,at:now+ms});return id;},clearTimeout:id=>timers.delete(id)});
 root.matchMedia=()=>({matches:reducedMotion});
 vm.runInNewContext(source('local-kunta-card.js'),root);
 const battleImages=[];
 root.Image=class {
  constructor(){this.naturalWidth=32;this.naturalHeight=16;}
  set src(url){this.url=url;battleImages.push(this);if(!holdBattleArt)this.onload?.();}
 };
 vm.runInNewContext(source('canvas/yinwei/battle-loading.js'),root,{filename:'canvas/yinwei/battle-loading.js'});
 if(motion)vm.runInNewContext(source('canvas/yinwei/tower-motion.js'),root,{filename:'canvas/yinwei/tower-motion.js'});
 vm.runInNewContext(source('canvas/yinwei/battle-board.js'),root,{filename:'canvas/yinwei/battle-board.js'});
 if(script==='canvas/yinwei/expedition.js')vm.runInNewContext(source('canvas/yinwei/campus.js'),root,{filename:'canvas/yinwei/campus.js'});
 if(script==='canvas/yinwei/expedition.js')vm.runInNewContext(source('canvas/yinwei/expedition-forks.js'),root,{filename:'canvas/yinwei/expedition-forks.js'});
 if(script==='canvas/yinwei/sparring.js')vm.runInNewContext(source('canvas/yinwei/training-urge.js'),root,{filename:'canvas/yinwei/training-urge.js'});
 if(script==='canvas/yinwei/sparring.js')vm.runInNewContext(source('canvas/yinwei/spar-drops.js'),root,{filename:'canvas/yinwei/spar-drops.js'});
 let program=source(script);
 if(huntField){
  root.huntField=huntField;
  program=program.replace(/import \{(.+?)\} from '\.\/hunt-field\.mjs\?v=video-\d+';/,'const {$1}=window.huntField;');
 }
 vm.runInNewContext(program,root,{filename:script});
 const acknowledged=new Set(),e={...d,context:root,host,app,battleImages,requests,draws,messages,replacements,get api(){return root.BoxTowerBattle;},get:s=>d.document.querySelector(s),all:s=>d.document.body.querySelectorAll(s),button:label=>d.document.body.querySelectorAll('button').find(b=>b.textContent===label||b.getAttribute('aria-label')===label),get profile(){return profile;},get now(){return now;},get saveAccess(){return saveAccess;},get timerCount(){return timers.size;},ack(req,value){if(!req)throw Error('Missing fixture request');acknowledged.add(req);req.resolve(clone(value));},emit:(type,detail)=>host.emit(type,{detail}),update(patch,{emit=true}={}){profile={...profile,...patch};if(emit)host.emit('box:profile',{detail:profile});},advance(ms){now+=ms;for(const [id,item]of [...timers])if(item.at<=now){timers.delete(id);item.fn();}},tick(ms){const end=now+ms;let count=0;while(true){const due=[...timers].filter(([,item])=>item.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;if(++count>10000)throw Error('Unbounded fixture timer loop');now=due[1].at;timers.delete(due[0]);due[1].fn();}now=end;},async boot(value,{user,catalog:cat,publicError}={}){
  cat=cat||await catalog();for(let wave=0;wave<4;wave++){await settle();const pending=requests.filter(req=>!acknowledged.has(req));if(!pending.length)break;for(const req of pending){if(req.url.startsWith('/api/players/')){acknowledged.add(req);if(publicError)req.reject(publicError);else req.resolve(clone({user:user||{account,name:'服务器盒子',progress:{level:7,honor:444},kuntaAppearance:avatar}}));}else if(req.url==='/api/kunta/catalog')e.ack(req,cat);else if(req.url==='/api/kunta')e.ack(req,value);else throw Error('Unexpected boot request '+req.url);}}await settle();return e;
 }};
 return e;
}
module.exports={wearFor,clone,settle,avatar,ids,canonical,packet,catalog,battle,receipt,dom,setup};
