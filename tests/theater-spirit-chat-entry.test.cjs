const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const project=path.resolve(__dirname,'..'),settle=()=>new Promise(resolve=>setImmediate(resolve));
const sources=['local-theater.js','local-companions.js','local-spirit-chat.js'].map(file=>[file,fs.readFileSync(path.join(project,'public/legacy',file),'utf8')]);
const creature=(changes={})=>({instanceId:'own-water-instance',id:'dropBaby',name:'水滴宝宝',level:2,xp:40,location:'bag',hp:120,mp:80,stats:{maxHp:132,maxMp:86,attack:17,defense:16,speed:12},skills:[],...changes});

// The actual three controllers share a DOM with capture and bubbling, manual
// HTTP acknowledgements, and server room snapshots. This is flow verification;
// actual pixels and the original recording remain the browser/source QA scope.
function setup(catalog,options={}){
  let now=100000,timerId=0,stops=0,closePanels=0,adoptions=0;
  let profile={account:'1000001',name:'本人',server:120,scene:'home',visitOwner:'',revision:5,coins:2567,bankCoins:80,inventory:{spirits:[creature()],caps:[],items:[],transports:[]},spirit:'dropBaby',spiritInstance:'own-water-instance',...options.profile};
  const requests=[],listeners=new Map(),intervals=new Map(),timeouts=new Map(),effects=[];
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  const dataKey=key=>key.replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase());
  function matches(node,selector){
    selector=selector.trim();
    if(selector.startsWith('.'))return node.className.split(/\s+/).includes(selector.slice(1));
    if(selector.startsWith('#'))return node.id===selector.slice(1);
    if(selector==='[tabindex="0"]')return node.tabIndex===0;
    const data=selector.match(/^\[data-([\w-]+)="([^"]+)"\]$/);if(data)return node.dataset[dataKey(data[1])]===data[2];
    if(selector.endsWith(':not(:disabled)'))return node.tagName===selector.split(':')[0]&&!node.disabled;
    return node.tagName===selector;
  }
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.parentNode=null;this.attributes={};this.dataset={};this.style={setProperty(k,v){this[k]=v;}};this.className='';this._text='';this.events={};this.disabled=false;this.hidden=false;this.value='';this.tabIndex=-1;this._scrollTop=0;this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(x=>!names.includes(x)).join(' ');}};}
    get isConnected(){return this===document.body||Boolean(this.parentNode?.isConnected);}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
    set textContent(value){this.replaceChildren();this._text=String(value);}
    set innerHTML(_){throw Error('Use text nodes');}
    append(...nodes){for(const node of nodes){node.remove();node.parentNode=this;this.children.push(node);}}
    insertBefore(node,reference){node.remove();const index=this.children.indexOf(reference);assert.notEqual(index,-1);node.parentNode=this;this.children.splice(index,0,node);return node;}
    replaceChildren(...nodes){for(const node of this.children)node.parentNode=null;this.children=[];this._text='';this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
    contains(node){return node===this||descendants(this).includes(node);}
    closest(selector){for(let node=this;node;node=node.parentNode)if(selector.split(',').some(s=>matches(node,s)))return node;return null;}
    setAttribute(k,v){this.attributes[k]=String(v);}
    getAttribute(k){return this.attributes[k]??null;}
    addEventListener(type,fn,capture=false){(this.events[type]??=[]).push({fn,capture});}
    removeEventListener(type,fn,capture=false){this.events[type]=(this.events[type]||[]).filter(item=>item.fn!==fn||item.capture!==capture);}
    focus(){document.activeElement=this;}
    setSelectionRange(start,end,direction='none'){this.selectionStart=start;this.selectionEnd=end;this.selectionDirection=direction;}
    querySelectorAll(selector){return descendants(this).filter(node=>selector.split(',').some(s=>matches(node,s)));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    get clientHeight(){return this.className==='spirit-chat-log'?246:0;}
    get scrollHeight(){return this.className==='spirit-chat-log'?Math.max(246,this.children.length*32):0;}
    get scrollTop(){return this._scrollTop;}
    set scrollTop(value){this._scrollTop=Math.min(Math.max(0,this.scrollHeight-this.clientHeight),Math.max(0,Number(value)||0));}
    fire(type,details={}){
      const event={type,target:this,bubbles:true,defaultPrevented:false,stopped:false,immediate:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},stopImmediatePropagation(){this.immediate=true;this.stopped=true;},...details};
      const route=[];for(let node=this;node;node=node.parentNode)route.push(node);
      const dispatch=(node,capture)=>{event.currentTarget=node;for(const item of [...node.events[type]||[]]){if(item.capture===capture)item.fn(event);if(event.immediate)break;}};
      for(const node of [...route].reverse()){dispatch(node,true);if(event.stopped)break;}
      if(!event.stopped)for(const node of route){dispatch(node,false);if(event.stopped||!event.bubbles)break;}
      return event;
    }
    click(){if(!this.disabled)return this.fire('click');}
  }
  const document={activeElement:null,createElement:tag=>new Element(tag),querySelector:s=>document.body.querySelector(s)};document.body=new Element('body');document.activeElement=document.body;
  const emit=(type,detail)=>{for(const fn of [...listeners.get(type)||[]])fn({type,detail});};
  const forbidden=kind=>(...args)=>{effects.push({kind,args});throw Error('Unexpected '+kind);};
  const context={document,console,Date,Promise,performance:{now:()=>now},setTimeout:fn=>{timeouts.set(++timerId,fn);return timerId;},clearTimeout:id=>timeouts.delete(id),setInterval:fn=>{intervals.set(++timerId,fn);return timerId;},clearInterval:id=>intervals.delete(id),addEventListener:(type,fn)=>{if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);},removeEventListener:(type,fn)=>listeners.set(type,(listeners.get(type)||[]).filter(item=>item!==fn)),fetch:forbidden('fetch'),WebSocket:forbidden('WebSocket'),localStorage:{setItem:forbidden('localStorage.setItem')},BoxScenes:{current:'home'}};context.window=context;
  let state={owner:{account:profile.account,name:profile.name},active:null,sharedRules:{pollMs:1000,leaseMs:60000,sharedTimelineReconstructed:true},room:{id:'shared-confirmed-room',server:120,owner:{account:profile.account,name:profile.name},storyId:'red-riding-hood',phase:'performing',mine:{account:profile.account,roleId:'10223',ready:true},actors:[{account:profile.account,name:profile.name,roleId:'10223',ready:true,position:{x:530,y:415},pose:'stand',text:'',followingSpirit:{id:'dropBaby',instanceId:'own-water-instance'}},{account:profile.account==='1000002'?'1000001':'1000002',name:'真实同场好友',roleId:'10220',ready:true,position:{x:560,y:400},pose:'stand',text:'',followingSpirit:{id:'seedBaby',instanceId:'peer-wood-instance'}}],npcs:[{roleId:'10219',visible:true,position:{x:61,y:405},path:{from:{x:61,y:405},to:{x:588,y:405},startedAt:100000,endsAt:110000},pose:'stand'}],startedAt:100000,act:0,cueIndex:0,totalCues:15,cue:{...catalog.stories[0].acts[0].cues[0],act:0,sceneId:1022,durationMs:8000},readyAt:108000,endsAt:303000}};
  context.BoxAPI={getProfile:()=>profile,adopt(value){if(value.account!==profile.account||value.revision<profile.revision)return profile;profile=value;adoptions++;context.BoxCompanions?.onProfile(value);emit('box:profile',value);return value;},request(url,opts={}){
    const request={url,opts};requests.push(request);
    if(url==='/api/theater/catalog')return Promise.resolve(catalog);
    if(url==='/api/theater')return Promise.resolve({profile,theater:state,serverTime:now});
    if(url==='/api/theater/invitations')return Promise.resolve({profile,serverTime:now,invitations:{owner:{account:profile.account,name:profile.name},revision:0,incoming:[],outgoing:[],rules:{ttlMs:60000,source:'local-theater-invite-v1'}}});
    if(url==='/api/spirits'||url==='/api/theater/action')return new Promise((resolve,reject)=>Object.assign(request,{resolve,reject}));
    throw Error('Unexpected request '+url);
  }};
  for(const [filename,source] of sources)vm.runInNewContext(source,context,{filename});
  context.BoxCompanions.init({profile,stopMovement:()=>stops++});context.BoxSpiritChat.init({stopMovement:()=>stops++});
  return {context,document,requests,intervals,listeners,effects,emit,api:context.BoxTheater,get:s=>document.querySelector(s),label:text=>document.body.querySelectorAll('button').find(node=>node.getAttribute('aria-label')===text),spirit:account=>document.body.querySelectorAll('.theater-following-spirit').find(node=>node.dataset.actorAccount===account),get profile(){return profile;},get state(){return state;},get stops(){return stops;},get closePanels(){return closePanels;},get adoptions(){return adoptions;},replace(value,notify=true){profile=value;if(notify){context.BoxCompanions.onProfile(value);emit('box:profile',value);}},async start(){await this.api.init({profile:()=>profile,closePanels(){closePanels++;context.BoxTheater.close();context.BoxCompanions.close();context.BoxSpiritChat.close();},stop:()=>stops++});await this.api.open();await settle();},async update(value){state=value;await this.api.refresh();await settle();},tick(ms){now+=ms;for(const fn of [...intervals.values()])fn();},cardReads(){return requests.filter(row=>row.url==='/api/spirits');},writes(){return requests.filter(row=>row.opts.method==='POST');},cardAck(request=this.cardReads().at(-1),value=profile){request.resolve({profile:value,serverTime:now,catalog:{species:[{id:'dropBaby',name:'水滴宝宝',element:'water',elementName:'水'},{id:'seedBaby',name:'种子娃娃',element:'wood',elementName:'木'}]},spirits:{eggs:[],released:[],training:[],fight:null}});},draft(text){const input=this.get('.spirit-chat-input');input.value=text;input.fire('input');return input;}};
}
async function stage(options){const {theaterCatalog}=await import('../server/theater-catalog.mjs');const e=setup(theaterCatalog(),options);await e.start();return e;}
async function chat(e){e.spirit(e.profile.account).click();e.cardAck();await settle();e.label('聊天').click();return e.get('#spiritChatLayer');}

test('owned current stage spirit opens the actual card and chat without closeAll or roomLeave',async()=>{
  const e=await stage(),node=e.spirit(e.profile.account),before=JSON.stringify(e.profile),cast=e.get('.theater-stage-cast'),offset=e.closePanels;
  assert.equal(node.dataset.interactive,'true');assert.equal(node.getAttribute('role'),'button');assert.equal(node.getAttribute('aria-hidden'),'false');assert.equal(node.tabIndex,0);assert.equal(node.style.backgroundImage,'url("/legacy/map/spirit/dropBaby.png")');
  node.focus();node.click();assert.equal(e.context.BoxCompanions.mode,'card');assert.equal(e.get('#companionLayer').dataset.theaterSpiritCard,'true');assert.equal(e.label('聊天').disabled,true);assert.equal(e.api.visible,true);assert.equal(e.get('.theater-stage-cast'),cast);assert.equal(e.closePanels,offset);assert.equal(e.cardReads().length,1);assert.equal(e.cardReads()[0].opts.adoptProfile,false);
  e.cardAck();await settle();assert.equal(e.label('聊天').disabled,false);e.label('聊天').click();assert.equal(e.context.BoxSpiritChat.instanceId,'own-water-instance');assert.equal(e.get('.spirit-chat-portrait').src,'map/spirit/dropBaby.png');assert.equal(e.context.BoxCompanions.visible,true);assert.equal(e.api.visible,true);assert.equal(e.writes().length,0);assert.equal(JSON.stringify(e.profile),before);assert.deepEqual(e.effects,[]);
  e.label('关闭精灵聊天').click();assert.equal(e.context.BoxSpiritChat.visible,false);assert.equal(e.context.BoxCompanions.visible,true);e.label('关闭精灵资料').click();assert.equal(e.context.BoxCompanions.visible,false);assert.equal(e.api.visible,true);assert.equal(e.writes().length,0);
});

test('Enter and Space open the owned entry; remote same-species actors and NPCs have no private entry',async()=>{
  const e=await stage();e.state.room.actors[1].followingSpirit.id='dropBaby';await e.update(e.state);const remote=e.spirit('1000002');assert.equal(remote.dataset.interactive,'false');assert.equal(remote.tabIndex,-1);assert.equal(remote.getAttribute('aria-hidden'),'true');remote.click();remote.fire('keydown',{key:'Enter'});assert.equal(e.cardReads().length,0);assert.equal(e.document.body.querySelectorAll('.theater-following-spirit').length,2);
  for(const key of ['Enter',' ']){const event=e.spirit(e.profile.account).fire('keydown',{key});assert.equal(event.defaultPrevented,true);assert.equal(event.stopped,true);assert.equal(e.context.BoxCompanions.visible,true);e.context.BoxCompanions.close();}assert.equal(e.cardReads().length,2);assert.equal(e.writes().length,0);
  const other=await stage({profile:{account:'1000002',name:'好友',inventory:{spirits:[creature({instanceId:'own-water-instance'})],caps:[]}}});assert.equal(other.spirit('1000001').dataset.interactive,'false');assert.equal(other.spirit('1000002').dataset.interactive,'true');e.api.destroy();other.api.destroy();
});

test('bag instance, followed species, room member, server and visible scene must all match before any private read',async()=>{
  for(const mutation of [e=>e.replace({...e.profile,spiritInstance:'other-instance'},false),e=>e.replace({...e.profile,spirit:'seedBaby'},false),e=>e.replace({...e.profile,inventory:{...e.profile.inventory,spirits:[creature({location:'storage'})]}},false),e=>e.replace({...e.profile,inventory:{...e.profile.inventory,spirits:[]}},false),e=>e.replace({...e.profile,server:121},false),e=>e.replace({...e.profile,visitOwner:'1000002'},false),e=>{e.context.BoxScenes.current='town';},e=>{e.state.room.mine=null;},e=>{e.state.room.mine.roleId='10219';},e=>{e.state.room.actors=e.state.room.actors.filter(actor=>actor.account!=='1000001');}]){
    const e=await stage(),node=e.spirit(e.profile.account);mutation(e);node.click();node.fire('keydown',{key:' '});assert.equal(e.cardReads().length,0);assert.equal(e.context.BoxCompanions.visible,false);e.api.destroy();
  }
});

test('card read failure and reopening keep the real stage role; loading and shared writes block duplicate openings',async()=>{
  const e=await stage();e.spirit(e.profile.account).click();const first=e.cardReads()[0];first.reject(Error('精灵资料读取失败'));await settle();assert.match(e.get('.companion-status').textContent,/精灵资料读取失败/);assert.equal(e.api.visible,true);assert.equal(e.writes().length,0);e.spirit(e.profile.account).click();assert.equal(e.cardReads().length,2);assert.equal(e.label('聊天').disabled,true);e.cardAck();await settle();e.label('更多').click();assert.ok(e.get('.spirit-card-more-sheet'));e.label('收起').click();e.label('关闭精灵资料').click();
  e.label('舞台快捷语').click();e.label('舞台招手').click();assert.equal(e.writes().length,1);assert.equal(e.writes()[0].opts.body.action,'roomPose');const reads=e.cardReads().length;e.spirit(e.profile.account).click();assert.equal(e.cardReads().length,reads);e.writes()[0].resolve({profile:e.profile,theater:e.state,serverTime:100000});await settle();e.spirit(e.profile.account).click();assert.equal(e.cardReads().length,reads+1);
});

test('the server heartbeat, NPC path and dialogue continue under the actual card/chat while chat input consumes movement keys',async()=>{
  const e=await stage();await chat(e);const card=e.get('#companionLayer'),dialog=e.get('#spiritChatLayer');let worldKeys=0;e.document.body.addEventListener('keydown',()=>worldKeys++);const input=e.draft('你吃饭了吗？');for(const key of ['ArrowLeft','ArrowUp','w','d',' '])input.fire('keydown',{key});assert.equal(worldKeys,0);assert.equal(e.writes().length,0);
  input.fire('keydown',{key:'Enter',isComposing:true});assert.equal(e.get('.spirit-chat-log').children.length,0);input.fire('keydown',{key:'Enter'});assert.match(e.get('.spirit-chat-log').textContent,/吃了，在食神奶奶那吃的饺子！/);e.draft('未发送的草稿');
  e.state.room.cueIndex=1;e.state.room.cue={...e.state.room.cue,id:'next-source-cue',roleId:'10219'};e.tick(1000);await settle();assert.equal(e.get('#companionLayer'),card);assert.equal(e.get('#spiritChatLayer'),dialog);assert.equal(e.get('.spirit-chat-input').value,'未发送的草稿');assert.equal(e.get('[data-npc="10219"]').style.left,'113.7px');assert.ok(e.requests.filter(row=>row.url==='/api/theater').length>=3);assert.equal(e.writes().length,0);assert.equal(e.state.room.mine.roleId,'10223');
});

for(const change of ['instance','species','inventory','mine','room'])test(change+' change closes only the owned overlays and makes detached nodes inert',async()=>{
  const e=await stage();await chat(e);const old=e.spirit(e.profile.account),oldChat=e.label('聊天'),oldSend=e.label('发送');e.draft('不应再发送');
  if(change==='instance'){e.replace({...e.profile,spiritInstance:'replacement',inventory:{...e.profile.inventory,spirits:[creature(),creature({instanceId:'replacement'})]}});e.state.room.actors[0].followingSpirit.instanceId='replacement';}
  if(change==='species'){e.replace({...e.profile,spirit:'seedBaby',inventory:{...e.profile.inventory,spirits:[creature({id:'seedBaby'})]}});e.state.room.actors[0].followingSpirit.id='seedBaby';}
  if(change==='inventory')e.replace({...e.profile,inventory:{...e.profile.inventory,spirits:[]}});
  if(change==='mine'){e.state.room.mine=null;e.state.room.actors=e.state.room.actors.filter(actor=>actor.account!==e.profile.account);}
  if(change==='room')e.state.room.id='other-confirmed-room';
  await e.update(e.state);assert.equal(e.context.BoxSpiritChat.visible,false);assert.equal(e.context.BoxCompanions.visible,false);const count=e.cardReads().length;old.click();old.fire('keydown',{key:'Enter'});oldChat.click();oldSend.click();assert.equal(e.cardReads().length,count);assert.equal(e.context.BoxSpiritChat.visible,false);assert.equal(e.writes().length,0);if(change==='instance'||change==='species'){assert.notEqual(e.spirit(e.profile.account),old);e.spirit(e.profile.account).click();assert.equal(e.cardReads().length,count+1);}
});

for(const change of ['close','account','server','owner','scene','logout','pagehide','destroy'])test(change+' cancels a pending card read and clears owned listeners without reopening old UI',async()=>{
  const e=await stage(),old=e.spirit(e.profile.account);old.click();const read=e.cardReads()[0],original={...e.profile},node=e.get('#companionLayer'),adoptions=e.adoptions;
  if(change==='close')e.api.close();else if(change==='account')e.replace({...e.profile,account:'1000003',revision:6});else if(change==='server')e.replace({...e.profile,server:121,revision:6});else if(change==='owner')e.replace({...e.profile,visitOwner:'1000002',revision:6});else if(change==='scene'){e.context.BoxScenes.current='town';e.replace({...e.profile,scene:'town',revision:6});e.emit('box:scenechanged',{id:'town'});}else if(change==='logout')e.emit('box:logout');else if(change==='pagehide')e.emit('pagehide');else e.api.destroy();
  assert.equal(e.get('#companionLayer'),null);assert.equal(e.get('#spiritChatLayer'),null);assert.equal((old.events.click||[]).length,0);assert.equal((old.events.keydown||[]).length,0);assert.ok(Object.values(node.events).flat().every(item=>!item.capture));e.cardAck(read,{...original,revision:999});await settle();old.click();old.fire('keydown',{key:'Enter'});assert.equal(e.adoptions,adoptions);assert.equal(e.get('#companionLayer'),null);assert.equal(e.get('#theaterLayer'),null);assert.equal(e.context.BoxSpiritChat.visible,false);
});

test('unnotified scope changes are checked before an old card/chat action can act',async()=>{
  const e=await stage();await chat(e);const log=e.get('.spirit-chat-log'),button=e.label('发送');e.draft('不应留下聊天内容');e.replace({...e.profile,server:121},false);button.click();assert.equal(log.children.length,0);assert.equal(e.context.BoxSpiritChat.visible,false);assert.equal(e.context.BoxCompanions.visible,false);assert.equal(e.writes().length,0);
  const fresh=await stage();fresh.spirit(fresh.profile.account).click();fresh.cardAck();await settle();const entry=fresh.label('聊天');fresh.replace({...fresh.profile,visitOwner:'1000002'},false);entry.click();assert.equal(fresh.context.BoxSpiritChat.visible,false);assert.equal(fresh.context.BoxCompanions.visible,false);
});

for(const change of ['account','server','owner','scene','logout','destroy'])test(change+' while chatting clears both owned overlays and rejects their old controls',async()=>{
  const e=await stage();await chat(e);const card=e.get('#companionLayer'),dialog=e.get('#spiritChatLayer'),entry=e.label('聊天'),send=e.label('发送'),log=e.get('.spirit-chat-log');e.draft('不能送入旧会话');
  if(change==='account')e.replace({...e.profile,account:'1000003',revision:6});else if(change==='server')e.replace({...e.profile,server:121,revision:6});else if(change==='owner')e.replace({...e.profile,visitOwner:'1000002',revision:6});else if(change==='scene'){e.context.BoxScenes.current='town';e.replace({...e.profile,scene:'town',revision:6});e.emit('box:scenechanged',{id:'town'});}else if(change==='logout')e.emit('box:logout');else e.api.destroy();
  entry.click();send.click();assert.equal(log.children.length,0);assert.equal(e.get('#companionLayer'),null);assert.equal(e.get('#spiritChatLayer'),null);assert.ok(Object.values(card.events).flat().every(item=>!item.capture));assert.ok(Object.values(dialog.events).flat().every(item=>!item.capture));assert.equal(e.cardReads().length,1);
});

test('loss of the authenticated API profile cannot open a private card from a stale theater snapshot',async()=>{
  const e=await stage();e.context.BoxAPI.getProfile=()=>null;e.spirit('1000001').click();assert.equal(e.cardReads().length,0);assert.equal(e.context.BoxCompanions.visible,false);
  const current=await stage();current.spirit('1000001').click();const read=current.cardReads()[0],original=current.profile,adoptions=current.adoptions;current.context.BoxAPI.getProfile=()=>null;current.emit('box:profile',null);assert.equal(current.get('#companionLayer'),null);current.cardAck(read,original);await settle();assert.equal(current.adoptions,adoptions);assert.equal(current.get('#companionLayer'),null);
});

test('scope cleanup never closes a later unrelated companion card or chat',async()=>{
  const e=await stage();await chat(e);e.context.BoxCompanions.openCard({account:'1000001',instanceId:'own-water-instance'});const unrelatedCard=e.get('#companionLayer');e.context.BoxSpiritChat.open('own-water-instance');const unrelatedChat=e.get('#spiritChatLayer');e.state.room.mine=null;await e.update(e.state);assert.equal(e.get('#companionLayer'),unrelatedCard);assert.equal(e.get('#spiritChatLayer'),unrelatedChat);assert.equal(unrelatedCard.dataset.theaterSpiritCard,undefined);assert.equal(e.writes().length,0);
});

test('the scoped actual card CSS is above the stage and below existing chat, leaving source sprite geometry unchanged',()=>{
  const theater=fs.readFileSync(path.join(project,'public/legacy/local-theater.css'),'utf8'),cards=fs.readFileSync(path.join(project,'public/legacy/local-companions.css'),'utf8'),chat=fs.readFileSync(path.join(project,'public/legacy/local-spirit-chat.css'),'utf8');
  const z=(css,selector)=>Number(css.match(new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\{[^}]*z-index:(\\d+)'))?.[1]);
  assert.equal(z(cards,'.box-companion-layer'),880);assert.ok(z(theater,'#theaterLayer')<z(theater,'#companionLayer[data-theater-spirit-card=true]'));assert.ok(z(theater,'#companionLayer[data-theater-spirit-card=true]')<z(chat,'.box-spirit-chat-layer'));assert.match(theater,/\.theater-stage-cast>\.theater-following-spirit\{[^}]*width:40px;height:50px[^}]*pointer-events:none/);assert.match(theater,/\.theater-stage-cast>\.theater-following-spirit\[data-interactive=true\]\{pointer-events:auto;cursor:pointer\}/);
});
