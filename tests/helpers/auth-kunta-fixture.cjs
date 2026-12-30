const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const clone=value=>JSON.parse(JSON.stringify(value));
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const source=name=>fs.readFileSync(path.join(__dirname,'../../public/legacy',name),'utf8');
const avatar={hair:0,brow:1,eye:0,mouth:0,blush:1,deco:0,hairColor:'#ffffff',skinColor:'#fff4e2',boxColor:'#e2a13c',blushColor:'#ff9aa2'};
async function canonical({account='1234567',revision=3,totalXp=0,practice=null,busy=false,loadout,rows}={}){
  const {deriveKuntaCombat,kuntaItemProjection}=await import('../../server/kunta-combat.mjs');
  const owned=rows||['wood','training-seal','stamina-charm','agility-charm','bamboo'].map((name,i)=>({account,instance_id:'owned-instance-'+(i+1),item_id:'local:'+name,acquired_receipt_id:'server-owned-receipt-'+(i+1)}));
  const equip=loadout||{weapon:owned[0]?.instance_id??null,talisman:owned[1]?.instance_id??null,auxiliary:Array(12).fill(null)};
  const authority={schemaVersion:1,rulesVersion:1,revision,totalXp,qualifiedWins:0,chapterCount:0,loadout:equip},derived=deriveKuntaCombat(authority,owned);
  const equipped=new Map([['weapon',equip.weapon],['talisman',equip.talisman],...equip.auxiliary.map((id,index)=>[index,id])].filter(([,id])=>id!==null).map(([slot,id])=>[id,slot]));
  return {account,schemaVersion:1,rulesVersion:1,revision,...derived.growth,attribute:'普通',stamina:derived.combat.stats.total.stamina,strength:derived.combat.stats.total.strength,agility:derived.combat.stats.total.agility,stats:derived.combat.stats,loadout:derived.privateLoadout,slots:derived.slots.map(slot=>({...slot,item:derived.privateLoadout.auxiliary[slot.index]})),chapterCount:0,avatar:clone(avatar),bag:owned.map(row=>kuntaItemProjection(row,{privateFields:true,equippedSlot:equipped.get(row.instance_id)??null})),practice,practiceProgress:{qualifiedWins:0,dailyXpWins:0,xpWinsRemaining:5},busy,combat:derived.combat};
}
const packet=(kunta,extra={})=>({kunta,enrollment:{eligible:true,scene:'midao',guardRequired:false},serverTime:100000,...extra});
const battle=(patch={})=>({id:'practice-server-id-0001',mode:'training',rulesVersion:1,status:'active',server:1,scene:'meditationRoom',turn:0,playerHp:60,playerMaxHp:60,enemyHp:40,enemyMaxHp:40,enemyName:'修炼木偶',focusUsed:false,attacks:0,defends:0,startedAt:100000,nextTurnAt:100000,expiresAt:1300000,endedAt:null,qualified:false,receipt:null,log:['真实修炼开始，请选择行动。'],...patch});
function dom(){
  class Events{
    constructor(){this.events={};}
    addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
    removeEventListener(type,fn){this.events[type]=(this.events[type]||[]).filter(item=>item!==fn);}
    emit(type,props={}){const e={type,target:this,preventDefault(){this.defaultPrevented=true;},stopPropagation(){},...props};for(const fn of [...(this.events[type]||[])])fn(e);return e;}
  }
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
    querySelectorAll(s){return descendants(this).filter(child=>matches(child,s));}querySelector(s){return this.querySelectorAll(s)[0]||null;}
    click(){if(!this.disabled)return this.emit('click');}
    getContext(){return {drawImage(){}};}
  }
  const document=new Events();document.body=new Element('body');document.createElement=tag=>new Element(tag);document.getElementById=id=>document.body.querySelector('#'+id);document.querySelector=s=>document.body.querySelector(s);
  return {document,Events,Element};
}
function projection(){
  const d=dom(),draws=[],holder=d.document.createElement('div');d.document.body.append(holder);
  const context={window:null,document:d.document,BoxSave:new Proxy({},{get(){throw Error('BoxSave is not a Kunta authority');}}),BoxKuntaAppearance:{validate:v=>v&&typeof v.boxColor==='string'?v:null,draw:(canvas,value)=>{if(!value)return false;draws.push({canvas,value:clone(value)});return true;}}};context.window=context;
  vm.runInNewContext(source('local-kunta-card.js'),context);
  return {...d,context,api:context.BoxKuntaCard,holder,draws};
}
function setup({account='1234567',scene='meditationRoom',server=1,search='',hash='',nonceUnavailable=false,secureRandomOnly=false}={}){
  const d=dom(),requests=[],draws=[],messages=[],replacements=[],timers=new Map();let now=100000,nextTimer=0,nonce=0,saveAccess=0,profile={account,name:'当前盒子',server,scene,coins:2718,revision:88,progress:{level:20},kunta:{level:999,strength:999999},inventory:{weapons:['unowned-counterfeit']}};
  const app=d.document.createElement('main');app.id='kunta-app';d.document.body.append(app);
  const host=new d.Events(),root=new d.Events();
  const request=(url,options={})=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));
  const api={getProfile:()=>profile,request,requireSession:async()=>profile};
  Object.assign(host,{BoxAPI:api,postMessage:(data,origin)=>messages.push({data:clone(data),origin})});
  Object.assign(root,{window:root,parent:host,document:d.document,console,BoxAPI:api,performance:{now:()=>now},location:{search,hash,origin:'http://localhost:3210',replace:url=>replacements.push(url)},crypto:nonceUnavailable?{}:secureRandomOnly?{getRandomValues:array=>crypto.randomFillSync(array)}:{randomUUID:()=>('00000000-0000-4000-8000-'+String(++nonce).padStart(12,'0'))},BoxSave:new Proxy({},{get(){saveAccess++;throw Error('BoxSave must not be read');},set(){saveAccess++;throw Error('BoxSave must not be written');}}),BoxKuntaAppearance:{validate:value=>value&&value.boxColor?value:null,draw:(canvas,value)=>{if(!value||!value.boxColor)return false;draws.push({canvas,value:clone(value)});return true;}}});
  Object.assign(root,{setTimeout:(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,at:now+ms});return id;},clearTimeout:id=>timers.delete(id)});
  vm.runInNewContext(source('local-kunta-card.js'),root);
  vm.runInNewContext(source('canvas/yinwei/band-shop.js'),root);
  vm.runInNewContext(source('canvas/yinwei/pencil-shop.js'),root);
  vm.runInNewContext(source('canvas/yinwei/kunta.js'),root);
  const e={...d,context:root,host,api:root.BoxAuthKunta,app,requests,draws,messages,replacements,get:s=>d.document.querySelector(s),all:s=>d.document.body.querySelectorAll(s),button:label=>d.document.body.querySelectorAll('button').find(b=>b.textContent===label||b.getAttribute('aria-label')===label),get profile(){return profile;},get now(){return now;},get saveAccess(){return saveAccess;},get timerCount(){return timers.size;},ack:(req,value)=>req.resolve(clone(value)),emit:(type,detail)=>host.emit(type,{detail}),update(patch,{emit=true}={}){profile={...profile,...patch};if(emit)host.emit('box:profile',{detail:profile});},advance(ms){now+=ms;for(const [id,item]of [...timers])if(item.at<=now){timers.delete(id);item.fn();}},async boot(value,{user,publicError,catalog={rules:{slotUnlockLevels:[1,1,8,10,12,14,16,18,20,22,24,26]}}}={}){const own=requests.find(req=>req.url.startsWith('/api/players/'));if(publicError)own.reject(publicError);else e.ack(own,{user:user||{account,name:'服务器盒子',progress:{level:7,honor:444},kuntaAppearance:avatar}});e.ack(requests.find(req=>req.url==='/api/kunta/catalog'),catalog);await settle();const read=requests.at(-1);if(read.url!=='/api/kunta')throw Error('Expected authenticated Kunta GET');e.ack(read,value);await settle();return e;}};
  return e;
}
module.exports={clone,settle,avatar,canonical,packet,battle,dom,projection,setup};
