const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-theater.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const makeState=catalog=>({owner:{account:'REAL-1',name:'剧场盒子'},active:null});
function setup(catalog){
  const requests=[],listeners={},intervals=new Map();let now=100000,timerId=0,profile={account:'REAL-1',name:'学习盒子',coins:3000,revision:0,inventory:{caps:[],items:[]}};
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  function matches(node,selector){if(selector.startsWith('.'))return node.className.split(/\s+/).includes(selector.slice(1));if(selector.startsWith('#'))return node.id===selector.slice(1);const data=selector.match(/^\[data-(\w+)="([^"]+)"\]$/);if(data)return node.dataset[data[1]]===data[2];for(const tag of ['button','input','select'])if(selector===tag+':not(:disabled)')return node.tagName===tag&&!node.disabled;return node.tagName===selector;}
  class Element{
    constructor(tag){this.tagName=tag;this.className='';this.children=[];this.parentNode=null;this.isConnected=false;this._text='';this.attributes={};this.dataset={};this.style={};this.events={};this.disabled=false;this.hidden=false;}
    get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}set textContent(text){this._text=String(text);this.replaceChildren();}
    append(...nodes){for(const node of nodes){node.parentNode=this;node.isConnected=true;this.children.push(node);}}replaceChildren(...nodes){for(const child of this.children){child.parentNode=null;child.isConnected=false;}this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(c=>c!==this);this.parentNode=null;this.isConnected=false;}
    setAttribute(name,value){this.attributes[name]=String(value);}getAttribute(name){return this.attributes[name]??null;}addEventListener(name,fn){(this.events[name]??=[]).push(fn);}focus(){document.activeElement=this;}setSelectionRange(start,end,direction='none'){this.selectionStart=start;this.selectionEnd=end;this.selectionDirection=direction;}
    querySelectorAll(selector){return descendants(this).filter(node=>selector.split(',').some(choice=>matches(node,choice)));}querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    click(){if(!this.disabled)this.emit('click');}emit(type,properties={}){for(const fn of this.events[type]||[])fn({stopPropagation(){},preventDefault(){},...properties});}
  }
  const body=new Element('body');body.isConnected=true;const document={body,activeElement:body,createElement:tag=>new Element(tag),querySelector:selector=>body.querySelector(selector)};
  const emit=(type,detail)=>{for(const fn of listeners[type]||[])fn({detail});};
  const context={document,console,Date,performance:{now:()=>now},setInterval(fn){const id=++timerId;intervals.set(id,fn);return id;},clearInterval(id){intervals.delete(id);},addEventListener(type,fn){(listeners[type]??=[]).push(fn);},BoxAPI:{getProfile:()=>profile,adopt(value){if(value.account!==profile.account)return profile;if(Number.isSafeInteger(value.revision)&&value.revision<(profile.revision||0))return profile;profile=value;emit('box:profile',profile);return profile;},request(url,options){return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));}}};context.window=context;vm.runInNewContext(source,context);
  return {api:context.BoxTheater,requests,context,document,get profile(){return profile;},get:selector=>document.querySelector(selector),state:makeState(catalog),ack(request,state,extra={}){request.resolve({theater:state,profile,serverTime:now,...extra});},tick(ms){now+=ms;for(const fn of intervals.values())fn();},scene(){emit('box:scenechanged',{id:'town'});},async load(state=this.state){const opened=this.api.open();await settle();requests[0].resolve(catalog);await settle();assert.equal(requests[1].url,'/api/theater');this.ack(requests[1],state);await opened;return state;}};
}
function label(e,text){return e.document.body.querySelectorAll('button').find(button=>button.getAttribute('aria-label')===text);}

const active=(catalog,index=0,patch={})=>{const story=catalog.stories[0],cues=story.acts.flatMap((act,i)=>act.cues.map(cue=>({...cue,act:i,sceneId:act.sceneId})));return {id:'real-server-session',storyId:story.id,roleId:'10219',cueIndex:index,totalCues:cues.length,act:cues[index]?.act??2,cue:cues[index]||null,readyAt:102000,status:'performing',...patch};};

test('recorded two-book library and ten true role names open without posting rewards or copying recording users',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog);await e.load();assert.equal(e.get('.theater-library-title').textContent,'百盒汇小剧场');assert.ok(label(e,'打开小红帽'));assert.ok(label(e,'打开丑小龙的梦想'));label(e,'打开小红帽').click();assert.equal(e.get('.theater-roles').children.length,5);assert.equal(label(e,'开始演出').disabled,true);assert.match(e.get('.theater-synopsis').textContent,/大灰狼/);assert.equal(label(e,'扮演外婆').getAttribute('aria-pressed'),'false');assert.match(label(e,'扮演一棵树').textContent,/森林里最寂寞/);
  label(e,'返回故事目录').click();label(e,'打开丑小龙的梦想').click();assert.equal(e.get('.theater-roles').children.length,5);assert.ok(label(e,'扮演利牙哥'));assert.equal(e.requests.length,2);assert.equal(e.profile.coins,3000);
});
test('cast selection is local until start acknowledgement; duplicate clicks cannot create extra sessions',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog),state=await e.load();e.api.showBook('red-riding-hood');label(e,'扮演小红帽').click();assert.equal(label(e,'扮演小红帽').getAttribute('aria-pressed'),'true');assert.equal(label(e,'开始演出').disabled,false);label(e,'开始演出').click();assert.equal(e.requests.length,2);assert.equal(e.get('.theater-lobby-cards').children.length,5);assert.match(e.get('.theater-lobby-cards').textContent,/学习盒子/);assert.match(e.get('.theater-lobby-cards').textContent,/无扮演者/);label(e,'开始当前剧目').click();label(e,'开始当前剧目').click();assert.equal(e.requests.length,3);assert.deepEqual(JSON.parse(JSON.stringify(e.requests[2].options.body)),{action:'start',storyId:'red-riding-hood',roleId:'10219'});assert.equal(e.get('.theater-stage-backdrop'),null);assert.equal(e.profile.coins,3000);
  e.ack(e.requests[2],{...state,active:active(catalog)},{profile:{...e.profile,revision:1}});await settle();assert.equal(e.get('.theater-act-title').textContent,'第一幕：饥饿的大灰狼');assert.equal(e.get('.theater-stage-cast').children.length,2);assert.equal(e.get('.theater-role-statuses').children.length,4);assert.equal(label(e,'演出这句台词').disabled,true);assert.match(e.get('.theater-line-copy').textContent,/故事开始/);
});
test('elapsed client time does not grant progress; each line needs its exact server-confirmed cue',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog),state={...e.state,active:active(catalog)};await e.load(state);e.tick(2001);assert.equal(e.requests.length,2);assert.equal(label(e,'演出这句台词').disabled,false);label(e,'演出这句台词').click();assert.deepEqual(JSON.parse(JSON.stringify(e.requests[2].options.body)),{action:'advance',sessionId:'real-server-session',cueId:'1022-0'});assert.equal(e.get('.theater-stage-progress').textContent,'0 / 15');e.ack(e.requests[2],{...state,active:active(catalog,1,{readyAt:104001})},{profile:{...e.profile,revision:1}});await settle();assert.equal(e.get('.theater-stage-progress').textContent,'1 / 15');assert.match(e.get('.theater-line-copy').textContent,/肚子好饿/);assert.equal(label(e,'演出这句台词').disabled,true);assert.equal(e.profile.inventory.items.length,0);
});
test('curtain call waits for the server receipt and completion exposes no independent currency or costume reward',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog),state={...e.state,active:active(catalog,15,{readyAt:100000})};await e.load(state);assert.equal(label(e,'演出谢幕').disabled,false);label(e,'演出谢幕').click();assert.equal(e.requests[2].options.body.action,'finish');assert.equal(e.get('.theater-finished-title'),null);e.ack(e.requests[2],{...state,active:null},{profile:{...e.profile,revision:1},receiptId:'server-only-receipt'});await settle();assert.equal(e.get('.theater-finished-title').textContent,'谢谢演出！');assert.equal(e.profile.coins,3000);assert.equal(e.profile.inventory.caps.length,0);label(e,'返回故事目录').click();assert.equal(e.get('.theater-library-title').textContent,'百盒汇小剧场');assert.equal(e.requests.length,3);
});
test('closing an active show waits for real cancellation and failure retains the playable session',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog),state={...e.state,active:active(catalog)};await e.load(state);label(e,'退出当前演出').click();assert.equal(e.requests[2].options.body.action,'stop');assert.equal(e.api.visible,true);e.requests[2].reject(Error('暂时无法退出'));await settle();assert.equal(e.api.visible,true);assert.equal(e.get('.theater-notice').textContent,'暂时无法退出');label(e,'退出当前演出').click();e.ack(e.requests[3],{...state,active:null},{profile:{...e.profile,revision:1}});await settle();assert.equal(e.api.visible,false);assert.equal(e.get('#theaterLayer'),null);
});
test('late pre-write reads cannot replace a new cast and scene cleanup prevents old responses from remounting',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog),state=await e.load();e.api.refresh();await settle();const old=e.requests[2];e.api.showBook('red-riding-hood');label(e,'扮演小红帽').click();label(e,'开始演出').click();label(e,'开始当前剧目').click();const write=e.requests[3];e.ack(write,{...state,active:active(catalog)},{profile:{...e.profile,revision:2}});await settle();e.ack(old,state,{profile:{...e.profile,revision:1}});await settle();assert.ok(e.get('.theater-stage-backdrop'));
  e.tick(2001);label(e,'演出这句台词').click();const advance=e.requests[4];e.scene();e.ack(advance,{...state,active:active(catalog,1)},{profile:{...e.profile,revision:3}});await settle();assert.equal(e.profile.revision,3);assert.equal(e.get('#theaterLayer'),null);assert.equal(e.api.visible,false);
});
test('lower-revision GET retries once and never replaces authoritative cast with stale state',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog),state={...e.state,active:active(catalog,5)};await e.load(state);e.context.BoxAPI.adopt({...e.profile,revision:5});const task=e.api.refresh();await settle();e.ack(e.requests[2],{...state,active:null},{profile:{...e.profile,revision:3}});await settle();assert.equal(e.requests[3].url,'/api/theater');e.ack(e.requests[3],{...state,active:null},{profile:{...e.profile,revision:3}});await task;assert.equal(e.requests.length,4);assert.equal(e.get('.theater-stage-progress').textContent,'5 / 15');assert.equal(e.profile.revision,5);
});
test('keyboard focus traps within theater and Escape closes the library with no business action',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),e=setup(theaterCatalog());await e.load();e.get('.theater-screen').focus();e.get('#theaterLayer').emit('keydown',{key:'Tab',shiftKey:true});assert.equal(e.document.activeElement.getAttribute('aria-label'),'打开丑小龙的梦想');e.get('#theaterLayer').emit('keydown',{key:'Escape'});await settle();assert.equal(e.api.visible,false);assert.equal(e.requests.length,2);
});


test('stage chat preserves failed drafts and shows a bubble only after a matching real chat echo',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog);await e.load({...e.state,active:active(catalog)});
  const writes=e.requests.length,sent=[];e.context.BoxGame={send(text){sent.push(text);return false;}};
  let field=e.get('.theater-chat-input');field.value='一起表演吧';field.emit('input');label(e,'发送舞台发言').click();
  assert.deepEqual(sent,['一起表演吧']);assert.equal(e.get('.theater-chat-input').value,'一起表演吧');assert.equal(e.get('.theater-chat-bubble'),null);assert.equal(e.requests.length,writes);
  e.context.BoxGame.send=text=>{sent.push(text);return true;};label(e,'发送舞台发言').click();assert.equal(e.get('.theater-chat-input').value,'');assert.equal(e.get('.theater-chat-bubble'),null);
  e.api.receiveChat({account:'OTHER',text:'别人的话'});assert.equal(e.get('.theater-chat-bubble'),null);
  e.api.receiveChat({account:e.profile.account,text:'一起表演吧'});assert.equal(e.get('.theater-chat-bubble').textContent,'一起表演吧');assert.equal(e.requests.length,writes);
  e.scene();e.api.receiveChat({account:e.profile.account,text:'迟到的消息'});assert.equal(e.get('#theaterLayer'),null);
});

function sharedState(catalog,{phase='lobby',other=true,patch={}}={}){
  const cue={...catalog.stories[0].acts[0].cues[0],act:0,sceneId:1022,durationMs:8000,offsetMs:0};
  const actors=[{account:'REAL-1',name:'学习盒子',roleId:'10223',ready:true,position:{x:530,y:415},path:{from:{x:530,y:415},to:{x:530,y:415},startedAt:100000,endsAt:100000},pose:'stand',text:''}];if(other)actors.push({account:'REAL-2',name:'真正的狼演员',roleId:'10220',ready:true,position:{x:560,y:400},pose:'stand',text:''});
  return {...makeState(catalog),sharedRules:{pollMs:1000,leaseMs:60000,sharedTimelineReconstructed:true},room:{id:'shared-real-room',server:1,owner:{account:'REAL-1',name:'学习盒子'},storyId:'red-riding-hood',phase,actors,npcs:[{roleId:'10219',visible:false,position:{x:590,y:415},pose:'stand'},{roleId:'10221',visible:false,position:{x:700,y:400},pose:'stand'},{roleId:'10222',visible:false,position:{x:750,y:405},pose:'stand'}],mine:{account:'REAL-1',roleId:'10223',ready:true},startedAt:100000,act:0,cueIndex:0,totalCues:15,cue,readyAt:108000,endsAt:303000,receiptId:null,...patch}};
}
test('shared cast is confirmed by the server before lobby entry; source card order retains costume atlas mapping and actual names',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog);await e.load({...e.state,sharedRules:{pollMs:1000},room:null});e.api.showBook('red-riding-hood');label(e,'扮演一棵树').click();label(e,'开始演出').click();assert.equal(e.get('.theater-lobby-cards'),null);assert.deepEqual(JSON.parse(JSON.stringify(e.requests[2].options.body)),{action:'roomJoin',storyId:'red-riding-hood',roleId:'10223'});e.ack(e.requests[2],sharedState(catalog));await settle();const cards=e.get('.theater-lobby-cards').children;assert.deepEqual(cards.map(node=>node.dataset.role),['10219','10220','10221','10222','10223']);assert.match(cards[1].textContent,/真正的狼演员/);assert.match(cards[0].textContent,/无扮演者/);assert.ok(label(e,'邀请伙伴扮演小红帽'));label(e,'邀请伙伴扮演小红帽').click();assert.equal(e.requests.length,3);assert.match(e.get('.theater-notice').textContent,/好友卡拜访/);assert.equal(label(e,'开始当前剧目').disabled,false);label(e,'开始当前剧目').click();assert.deepEqual(JSON.parse(JSON.stringify(e.requests[3].options.body)),{action:'roomStart',roomId:'shared-real-room'});
});
test('shared stage renders only actual acknowledged chat, own cue actions and server paths; every shared write keeps the existing strict body contract',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog),state=sharedState(catalog,{phase:'performing'});await e.load(state);assert.equal(e.get('.theater-line-copy'),null);assert.equal(label(e,'演出这句台词').disabled,false);assert.equal(e.get('.theater-advance'),null);assert.equal(e.get('.theater-stage-progress'),null);assert.equal(e.get('.theater-actor-label').textContent,'大灰狼');assert.match(e.get('.theater-stage-cast').textContent,/一棵树/);label(e,'演出这句台词').click();assert.deepEqual(JSON.parse(JSON.stringify(e.requests[2].options.body)),{action:'roomAct',roomId:'shared-real-room',cueId:'1022-0'});e.ack(e.requests[2],state);await settle();let field=e.get('.theater-chat-input');field.value='真实台词';field.emit('input');label(e,'发送舞台发言').click();assert.equal(e.get('.theater-chat-bubble'),null);assert.deepEqual(JSON.parse(JSON.stringify(e.requests[3].options.body)),{action:'roomSpeak',roomId:'shared-real-room',text:'真实台词'});e.requests[3].reject(Error('发言失败'));await settle();assert.equal(e.get('.theater-chat-input').value,'真实台词');label(e,'发送舞台发言').click();const said=sharedState(catalog,{phase:'performing'});said.room.actors[0].text='真实台词';said.room.actors[0].pose='wave';e.ack(e.requests[4],said);await settle();assert.equal(e.get('.theater-chat-bubble').textContent,'真实台词');assert.equal(e.get('.theater-chat-input').value,'');assert.equal(label(e,'舞台招手'),undefined);label(e,'舞台快捷语').click();label(e,'舞台招手').click();assert.deepEqual(JSON.parse(JSON.stringify(e.requests[5].options.body)),{action:'roomPose',roomId:'shared-real-room',pose:'wave'});
});
test('shared poll refreshes once per interval without profile-adoption loops and cannot infer cue advancement from elapsed client time',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog),state=sharedState(catalog,{phase:'performing'});await e.load(state);e.context.BoxAPI.adopt({...e.profile,revision:1});await settle();assert.equal(e.requests.length,2);e.tick(1000);await settle();assert.equal(e.requests.length,3);assert.equal(e.requests[2].url,'/api/theater');e.tick(9000);await settle();assert.equal(e.requests.length,3);assert.equal(label(e,'演出这句台词').disabled,false);assert.equal(e.get('.theater-my-status').textContent,'正在表演!');const next=sharedState(catalog,{phase:'performing',patch:{cueIndex:1,cue:{...catalog.stories[0].acts[0].cues[1],act:0,durationMs:65000},readyAt:173000}});e.ack(e.requests[2],next);await settle();assert.equal(label(e,'演出这句台词').disabled,true);assert.equal(e.get('.theater-my-status').textContent,'等待表演!');assert.equal(e.requests.length,3);e.tick(1000);await settle();assert.equal(e.requests.length,4);
});
test('shared scene/global closure releases membership, ignores late reads, and leaves no further heartbeat timer',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog),state=sharedState(catalog,{phase:'performing'});await e.load(state);e.tick(1000);await settle();const read=e.requests[2];e.api.close();assert.equal(e.api.visible,false);assert.equal(e.requests[3].options.body.action,'roomLeave');assert.equal(e.requests[3].options.body.roomId,state.room.id);e.ack(read,state);e.ack(e.requests[3],{...state,room:null});await settle();assert.equal(e.get('#theaterLayer'),null);e.tick(60000);await settle();assert.equal(e.requests.length,4);
});
test('a late shared join acknowledgement after scene departure releases the newly created role instead of remounting',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog);await e.load({...e.state,sharedRules:{pollMs:1000},room:null});e.api.showBook('red-riding-hood');label(e,'扮演一棵树').click();label(e,'开始演出').click();e.scene();e.ack(e.requests[2],sharedState(catalog));await settle();assert.equal(e.get('#theaterLayer'),null);assert.equal(e.requests[3].options.body.action,'roomLeave');assert.equal(e.requests[3].options.body.roomId,'shared-real-room');
});
test('bootstrap mutual exclusion closes other panels before constructing theater and its own close callback cannot cancel a fresh open',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog);const order=[];const initialized=e.api.init({profile:()=>e.context.BoxAPI.getProfile(),closePanels(){order.push(e.get('#theaterLayer')?'layer-exists':'before-layer');e.api.close();},stop(){order.push('stop');}});await settle();e.requests[0].resolve(catalog);await settle();e.ack(e.requests[1],{...e.state,sharedRules:{pollMs:1000},room:null});await initialized;const opened=e.api.open();await settle();e.ack(e.requests[2],{...e.state,sharedRules:{pollMs:1000},room:null});await opened;assert.deepEqual(order,['before-layer','stop']);assert.equal(e.api.visible,true);assert.ok(e.get('#theaterLayer'));const bootstrap=fs.readFileSync(path.join(__dirname,'../public/legacy/local-bootstrap.js'),'utf8');assert.match(bootstrap,/BoxTheater\?\.init\(\{profile:profile,closePanels:\(\)=>window\.BoxGame\.closePanels\(\),stop:\(\)=>window\.BoxGame\.stop\(\)\}\)/);
});
test('shared polls preserve the focused chat draft, caret and selection, and never replace an active Chinese composition',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog),state=sharedState(catalog,{phase:'performing'});await e.load(state);let input=e.get('.theater-chat-input');input.value='尚未发送的台词';input.emit('input');input.focus();input.setSelectionRange(2,5,'backward');e.tick(1000);await settle();e.ack(e.requests[2],state);await settle();input=e.get('.theater-chat-input');assert.equal(e.document.activeElement,input);assert.equal(input.value,'尚未发送的台词');assert.equal(input.selectionStart,2);assert.equal(input.selectionEnd,5);assert.equal(input.selectionDirection,'backward');input.emit('compositionstart');input.value='中文正在输入';input.setSelectionRange(3,3);e.tick(1000);await settle();e.ack(e.requests[3],state);await settle();assert.equal(e.get('.theater-chat-input'),input);assert.equal(e.document.activeElement,input);input.emit('keydown',{key:'Enter',isComposing:true});assert.equal(e.requests.length,4);input.emit('compositionend');const after=e.get('.theater-chat-input');assert.equal(after.value,'中文正在输入');assert.equal(e.document.activeElement,after);assert.equal(after.selectionStart,3);assert.equal(after.selectionEnd,3);
});

test('shared NPC entry interpolates the server path while a read is in flight and never moves a real actor',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog),state=sharedState(catalog,{phase:'performing'});
  state.room.npcs[0]={roleId:'10219',visible:true,position:{x:61,y:398},path:{from:{x:61,y:398},to:{x:588,y:397},startedAt:140000,endsAt:160000},pose:'stand'};
  await e.load(state);const red=e.get('[data-npc="10219"]'),real=e.get('[data-account="REAL-1"]');assert.equal(red.style.left,'61px');assert.equal(red.dataset.moving,'false');
  e.tick(45000);await settle();assert.equal(red.style.left,'192.75px');assert.equal(red.dataset.moving,'true');assert.equal(real.style.left,'530px');assert.equal(e.requests.length,3);
  e.tick(5000);await settle();assert.equal(red.style.left,'324.5px');assert.equal(e.requests.length,3);e.tick(10000);await settle();assert.equal(red.style.left,'588px');assert.equal(red.dataset.moving,'false');assert.ok(e.requests.every(request=>request.options.method!=='POST'));
});

test('an observed active role without readable source dialogue shows no invented NPC bubble and focuses real stage chat',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs'),catalog=theaterCatalog(),e=setup(catalog),state=sharedState(catalog,{phase:'performing'});
  state.room.cue={id:'1022-red-entry-observed',roleId:'10219',text:null,act:0,sceneId:1022,offsetMs:32000,durationMs:20000};state.room.mine.roleId='10219';state.room.actors[0].roleId='10219';state.room.npcs=[];
  await e.load(state);assert.equal(e.get('.theater-line-copy'),null);assert.equal(e.get('.theater-chat-bubble'),null);const own=label(e,'填写舞台台词');assert.equal(own.disabled,false);assert.equal(own.textContent,'正在表演!');own.click();assert.equal(e.document.activeElement,e.get('.theater-chat-input'));assert.equal(e.requests.length,2);
  const input=e.get('.theater-chat-input');input.value='我来演小红帽';input.emit('input');label(e,'发送舞台发言').click();assert.deepEqual(JSON.parse(JSON.stringify(e.requests[2].options.body)),{action:'roomSpeak',roomId:state.room.id,text:'我来演小红帽'});
});

async function openCasting(title='小红帽'){
  const {theaterCatalog}=await import('../server/theater-catalog.mjs');
  const catalog=theaterCatalog(),e=setup(catalog);
  const empty=await e.load({...e.state,sharedRules:{pollMs:1000},room:null});
  label(e,'打开'+title).click();
  const start=label(e,'开始演出');
  assert.equal(start.disabled,false);
  start.click();
  assert.equal(e.get('.theater-casting').getAttribute('aria-label'),title+' · 选择角色');
  assert.equal(e.requests.length,2);
  return {e,catalog,empty,start};
}

async function castPoll(e,view){
  const count=e.requests.length;
  e.tick(1001);await settle();
  assert.equal(e.requests.length,count+1);
  assert.equal(e.requests.at(-1).url,'/api/theater');
  e.ack(e.requests.at(-1),view);await settle();
}

test('第一集：候场返回剧本，合上剧本仍在书架，可再选另一部；退出书架才离场',async()=>{
  const {e,start}=await openCasting('丑小龙的梦想');
  assert.equal(e.get('.theater-lobby-alt-title').textContent,'丑小龙的梦想');
  assert.ok(label(e,'扮演利牙哥'));
  const exit=label(e,'退出选角，返回剧本');
  exit.click();
  assert.ok(e.get('.theater-book'));
  assert.equal(e.document.activeElement,label(e,'开始演出'));
  exit.click();start.click(); // 已经翻页的按钮不能替这一页退出或参演
  assert.ok(e.get('.theater-book'));
  const close=label(e,'合上剧本，返回书架');
  close.click();
  assert.equal(e.document.activeElement,label(e,'打开丑小龙的梦想'));
  label(e,'打开小红帽').click();
  close.click();
  assert.ok(label(e,'扮演小红帽'));
  e.get('#theaterLayer').emit('keydown',{key:'Escape'});
  assert.equal(e.document.activeElement,label(e,'打开小红帽'));
  e.get('#theaterLayer').emit('keydown',{key:'Escape'});
  assert.equal(e.api.visible,false);
  assert.equal(e.requests.length,2);
});

test('第二集：扮演弹窗可取消；轮询不会打断确认，服务端回执前不邀请、不开始、也不重复占位',async()=>{
  const {e,catalog,empty}=await openCasting();
  const cards=e.get('.theater-lobby-cards');
  assert.equal(cards.children.length,5);
  assert.equal(e.document.body.querySelectorAll('.theater-cast-open').length,5);
  assert.equal(label(e,'开始当前剧目'),undefined);
  assert.equal(label(e,'邀请伙伴扮演小红帽'),undefined);
  const tree=label(e,'扮演一棵树');
  tree.click();
  assert.equal(e.get('.theater-cast-confirm').getAttribute('role'),'alertdialog');
  assert.match(e.get('.theater-cast-confirm').textContent,/你确定要扮演此角色吗/);
  assert.equal(e.get('.theater-casting').inert,true);
  const cancelled=label(e,'确定扮演一棵树'),no=label(e,'取消扮演');
  assert.equal(e.document.activeElement,cancelled);
  e.get('.theater-cast-shade').emit('keydown',{key:'Tab'});
  assert.equal(e.document.activeElement,no);
  no.click();cancelled.click();
  assert.equal(e.document.activeElement,tree);
  assert.equal(e.get('.theater-casting').inert,false);
  tree.click();e.get('.theater-cast-shade').emit('keydown',{key:'Escape'});
  assert.equal(e.get('.theater-cast-confirm'),null);
  assert.equal(e.document.activeElement,tree);
  tree.click();
  const yes=label(e,'确定扮演一棵树');
  assert.equal(e.requests.length,2);
  await castPoll(e,empty);
  assert.equal(e.get('.theater-lobby-cards'),cards);
  assert.equal(yes,label(e,'确定扮演一棵树'));
  yes.click();yes.click();tree.click();
  assert.equal(e.requests.length,4);
  assert.equal(e.get('.theater-cast-confirm'),null);
  assert.equal(label(e,'扮演一棵树').disabled,true);
  assert.equal(label(e,'开始当前剧目'),undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(e.requests[3].options.body)),{action:'roomJoin',storyId:'red-riding-hood',roleId:'10223'});
  e.ack(e.requests[3],sharedState(catalog));await settle();
  assert.equal(e.get('.theater-casting'),null);
  assert.ok(label(e,'邀请伙伴扮演小红帽'));
  assert.equal(e.document.activeElement,label(e,'开始当前剧目'));
  assert.equal(e.requests.length,4);
});

test('同院有人先参演：未被选的角色还能选，被抢占的角色或换场后遗留的确认不能提交',async()=>{
  const {e,catalog,empty}=await openCasting();
  label(e,'扮演一棵树').click();
  const yes=label(e,'确定扮演一棵树');
  const other=sharedState(catalog,{patch:{mine:null}});
  const wolf=other.room.actors[1],tree={...other.room.actors[0],account:'REAL-3',name:'第三个伙伴'};
  await castPoll(e,{...other,room:{...other.room,actors:[wolf]}});
  assert.equal(yes,label(e,'确定扮演一棵树'));
  assert.match(e.get('.theater-lobby-cards').textContent,/真正的狼演员/);
  await castPoll(e,{...other,room:{...other.room,actors:[wolf,tree]}});
  assert.equal(e.get('.theater-cast-confirm'),null);
  assert.match(e.get('.theater-notice').textContent,/重新选择角色/);
  assert.equal(label(e,'角色一棵树已参演').disabled,true);
  yes.click();
  label(e,'扮演小红帽').click();
  const beforeRelease=label(e,'确定扮演小红帽');
  await castPoll(e,empty);
  beforeRelease.click();
  assert.equal(e.get('.theater-cast-confirm'),null);
  await castPoll(e,{...other,room:{...other.room,actors:[wolf],phase:'performing'}});
  assert.equal(label(e,'扮演小红帽').disabled,true);
  assert.match(e.get('.theater-lobby-instructions').textContent,/演出已经开始/);
  await castPoll(e,{...other,room:{...other.room,actors:[wolf],storyId:catalog.stories[1].id}});
  assert.match(e.get('.theater-lobby-instructions').textContent,/另一部剧目/);
  assert.equal(e.get('.theater-cast-open'),null);
  assert.ok(e.requests.every(req=>!req.options?.body));
});

test('确认被拒时只重读候场，不自动重试；换地图后遗留的确认不生效',async()=>{
  const {e,empty}=await openCasting();
  label(e,'扮演一棵树').click();label(e,'确定扮演一棵树').click();
  e.requests[2].reject(new Error('这个角色刚被选走了'));await settle();
  assert.match(e.get('.theater-notice').textContent,/刚被选走/);
  assert.equal(e.requests[3].url,'/api/theater');
  e.ack(e.requests[3],empty);await settle();
  label(e,'扮演小红帽').click();
  const stale=label(e,'确定扮演小红帽');
  e.scene();stale.click();
  assert.equal(e.requests.length,4);
  assert.equal(e.api.visible,false);
  assert.equal(e.get('#theaterLayer'),null);
});

test('扮演请求在换场后才成功时释放刚占的角色，不重新打开剧场',async()=>{
  const {e,catalog}=await openCasting();
  label(e,'扮演一棵树').click();label(e,'确定扮演一棵树').click();
  e.scene();
  e.ack(e.requests[2],sharedState(catalog));await settle();
  assert.equal(e.requests.length,4);
  assert.equal(e.requests[3].options.body.action,'roomLeave');
  assert.equal(e.requests[3].options.body.roomId,'shared-real-room');
  assert.equal(e.api.visible,false);
  assert.equal(e.get('#theaterLayer'),null);
});

test('准备室只在普通心跳保留按钮；准备状态变化或主动刷新让旧操作失效',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs');
  const catalog=theaterCatalog(),e=setup(catalog),state=sharedState(catalog);
  await e.load(state);
  const start=label(e,'开始当前剧目'),switchRole=label(e,'改演小红帽');
  await castPoll(e,sharedState(catalog));
  assert.equal(label(e,'开始当前剧目'),start);
  const waiting=sharedState(catalog);
  waiting.room.actors[1].ready=false;
  await castPoll(e,waiting);
  assert.equal(label(e,'开始当前剧目').disabled,true);
  start.click();switchRole.click();
  assert.equal(e.requests.length,4);
  const staleInvite=label(e,'邀请伙伴扮演小红帽');
  e.tick(1001);await settle();
  const manual=e.api.refresh();
  e.ack(e.requests[4],waiting);await manual;
  assert.notEqual(label(e,'邀请伙伴扮演小红帽'),staleInvite);
  staleInvite.click();
  assert.equal(e.get('#theaterInvitationsLayer'),null);
  assert.equal(e.requests.length,5);
});

test('创意杯 · 由百盒汇书架开工作本，旧按钮和好友选角不会进入排练',async()=>{
  const {theaterCatalog}=await import('../server/theater-catalog.mjs');
  const e=setup(theaterCatalog()),calls=[];
  e.context.BoxGame={openFrame:(...fields)=>calls.push(fields)};
  await e.load();
  const old=label(e,'创意杯话剧大赛');
  label(e,'打开小红帽').click();old.click();
  assert.equal(calls.length,0);assert.ok(label(e,'开始演出'));
  label(e,'返回故事目录').click();label(e,'创意杯话剧大赛').click();
  assert.deepEqual(calls,[['canvas/creative-cup.html?v=video-639','创意杯话剧大赛']]);
  assert.equal(e.requests.length,2);
  e.api.close();old.click();assert.equal(calls.length,1);
});
