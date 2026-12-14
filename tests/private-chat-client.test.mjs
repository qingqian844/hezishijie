import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/legacy/local-private-chat.js',import.meta.url),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function environment(){
  const requests=[],listeners={},timers=new Map(),stored=new Map(),events=[];let timer=0,profile={account:'1001',name:'测试盒子',revision:1};
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  function matches(node,selector){return selector.split(',').some(part=>part.startsWith('#')?node.id===part.slice(1):part.startsWith('.')?node.className.split(/\s+/).includes(part.slice(1)):node.tagName===part);}
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.parentNode=null;this.className='';this.id='';this.value='';this.dataset={};this.style={};this.attributes={};this.events={};this._text='';this.disabled=false;this.hidden=false;}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
    set textContent(value){this._text=String(value);this.replaceChildren();}
    append(...nodes){for(const child of nodes){child.parentNode=this;this.children.push(child);}}
    replaceChildren(...nodes){this.children.forEach(child=>child.parentNode=null);this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
    setAttribute(name,value){this.attributes[name]=String(value);}
    getAttribute(name){return this.attributes[name]??null;}
    addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
    querySelectorAll(selector){return descendants(this).filter(child=>matches(child,selector));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    fire(type,data={}){for(const fn of this.events[type]||[])fn({target:this,currentTarget:this,key:'',shiftKey:false,isComposing:false,preventDefault(){},stopPropagation(){},...data});}
    click(){if(!this.disabled)this.fire('click');}
    focus(){document.activeElement=this;}
    setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}
  }
  const body=new Element('body'),map=new Element('div');map.id='mapContainer';body.append(map);
  const document={body,activeElement:null,visibilityState:'visible',createElement:tag=>new Element(tag),createTextNode:value=>{const el=new Element('#text');el.textContent=value;return el;},querySelector:selector=>body.querySelector(selector),addEventListener(type,fn){(listeners['document:'+type]??=[]).push(fn);}};
  const context={document,console,crypto:{randomUUID},CustomEvent:class{constructor(type,{detail}){this.type=type;this.detail=detail;}},dispatchEvent(event){events.push(event);},localStorage:{getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value)},setTimeout(fn,delay){timers.set(++timer,{fn,delay});return timer;},clearTimeout:id=>timers.delete(id),addEventListener(type,fn){(listeners[type]??=[]).push(fn);},BoxSocial:{friends:[{account:'1002',name:'真实好友'},{account:'1003',name:'另一好友'}],close(){},open(){}},BoxAPI:{getProfile:()=>profile,request:(url,options={})=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}))}};
  vm.runInNewContext(source,context);
  const e={api:context.BoxPrivateChat,requests,events,timers,context,get:selector=>document.querySelector(selector),ack:(request,data)=>request.resolve(data),emit(type,detail){for(const fn of listeners[type]||[])fn({detail});},profile(value){profile=value;this.emit('box:profile',value);},visibility(value){document.visibilityState=value;for(const fn of listeners['document:visibilitychange']||[])fn();},tick(delay){const tasks=[...timers].filter(([,task])=>delay===undefined||task.delay===delay);for(const [id,task] of tasks){timers.delete(id);task.fn();}},
    async init(data={}){await this.api.init({profile});this.ack(requests.at(-1),{owner:{account:profile.account,name:profile.name},threads:[],unread:0,revision:0,...data});await settle();},
    async open(peer='1002',messages=[],data={}){const task=this.api.open(peer);this.ack(requests.at(-1),{peer:{account:peer,name:peer==='1002'?'真实好友':'另一好友'},messages,revision:0,readThroughId:Math.max(0,...messages.map(message=>message.id)),peerReadThroughId:0,...data});await task;},
    type(value){const input=this.get('.pc-input');input.value=value;input.fire('input');},enter(extra={}){this.get('.pc-input').fire('keydown',{key:'Enter',...extra});}};
  return e;
}
const message=(id,sender='1001',recipient='1002',text='你好',requestId='recorded-'+id)=>({id,sender:{account:sender,name:sender==='1001'?'测试盒子':'真实好友'},recipient:{account:recipient,name:recipient==='1001'?'测试盒子':'真实好友'},text,createdAt:1760000000000+id,readAt:null,requestId});
const body=request=>JSON.parse(JSON.stringify(request.options.body));

test('same friend opens one sidebar, and the sidebar and draft survive scene changes',async()=>{
  const e=environment();await e.init();const first=e.api.open('1002'),read=e.requests.at(-1),second=e.api.open('1002');assert.equal(e.requests.at(-1),read);assert.equal(e.get('#mapContainer').querySelectorAll('.pc-panel').length,1);
  e.ack(read,{peer:{account:'1002',name:'真实好友'},messages:[],revision:0,readThroughId:0});await first;await second;e.type('未发送的草稿');e.emit('box:scenechanged',{id:'farm'});assert.equal(e.api.visible,true);assert.equal(e.get('.pc-input').value,'未发送的草稿');assert.deepEqual(Array.from(e.api.peers),['1002']);
  await e.open('1003');assert.equal(e.get('.pc-input').value,'');await e.open('1002');assert.equal(e.get('.pc-input').value,'未发送的草稿');
});

test('Enter sends only one nonce-bound request and changes history or clears input only after acknowledgement',async()=>{
  const e=environment();await e.init();await e.open();e.type('你好 <img src=x>');e.enter();const request=e.requests.at(-1),count=e.requests.length;assert.equal(request.url,'/api/private-chats/send');assert.equal(body(request).recipient,'1002');assert.match(body(request).requestId,/^[a-f0-9-]{36}$/);assert.equal(e.get('.pc-log').querySelectorAll('.pc-message').length,0);assert.equal(e.get('.pc-input').value,'你好 <img src=x>');e.enter();assert.equal(e.requests.length,count);
  e.ack(request,{message:message(1,'1001','1002',body(request).text,body(request).requestId),revisions:{1001:1}});await settle();assert.equal(e.get('.pc-input').value,'');assert.equal(e.get('.pc-message-text').textContent,'· 你好 <img src=x>');assert.equal(e.get('.pc-log').querySelectorAll('img').length,0);
});

test('failed send retains text and retries the same nonce; changed drafts use a new nonce',async()=>{
  const e=environment();await e.init();await e.open();e.type('保留这句话');e.enter();const first=e.requests.at(-1);first.reject(Error('网络中断'));await settle();assert.equal(e.get('.pc-input').value,'保留这句话');assert.match(e.get('.pc-status').textContent,/网络中断/);assert.equal(e.get('.pc-log').querySelectorAll('.pc-message').length,0);
  e.enter();const retry=e.requests.at(-1);assert.equal(body(retry).requestId,body(first).requestId);retry.reject(Error('网络仍中断'));await settle();e.type('另外一句话');e.enter();assert.notEqual(body(e.requests.at(-1)).requestId,body(first).requestId);
});

test('a user typing during pending send retains the newer draft after the earlier send succeeds',async()=>{
  const e=environment();await e.init();await e.open();e.type('第一句');e.enter();const request=e.requests.at(-1);e.type('下一句正在写');e.ack(request,{message:message(1,'1001','1002','第一句',body(request).requestId),revisions:{1001:1}});await settle();assert.equal(e.get('.pc-input').value,'下一句正在写');assert.equal(e.get('.pc-message-text').textContent,'· 第一句');
});

test('server WS echo and HTTP acknowledgement deduplicate the message; an echo can confirm a lost HTTP response',async()=>{
  const e=environment();await e.init();await e.open();e.type('回执测试');e.enter();const request=e.requests.at(-1),canonical=message(1,'1001','1002','回执测试',body(request).requestId);e.api.onRealtime({type:'private-chat-message',peer:'1002',revision:1,message:canonical});assert.equal(e.get('.pc-log').querySelectorAll('.pc-message').length,1);assert.equal(e.get('.pc-input').value,'回执测试');
  request.reject(Error('HTTP回应丢失'));await settle();assert.equal(e.get('.pc-input').value,'');assert.equal(e.get('.pc-log').querySelectorAll('.pc-message').length,1);e.api.onRealtime({type:'private-chat-message',peer:'1002',revision:1,message:canonical});assert.equal(e.get('.pc-log').querySelectorAll('.pc-message').length,1);
});

test('inbound notice has real text, settings and a chat entry while unread count waits for server summary',async()=>{
  const e=environment();await e.init();const incoming=message(1,'1002','1001','hi <script>');e.api.onRealtime({type:'private-chat-message',peer:'1002',revision:1,message:incoming});assert.equal(e.api.visible,false);assert.equal(e.get('.pc-toast-text').textContent,'hi <script>');assert.equal(e.get('.pc-toast').querySelectorAll('script').length,0);assert.equal(e.api.unread,0);
  e.tick(100);const summary=e.requests.at(-1);assert.equal(summary.url,'/api/private-chats');e.ack(summary,{owner:{account:'1001'},threads:[{peer:{account:'1002',name:'真实好友'},unread:1,lastMessage:incoming}],unread:1,revision:1});await settle();assert.equal(e.api.unread,1);assert.equal(e.get('#privateChatUnread').hidden,false);
  e.get('.pc-toast-foot').querySelectorAll('button')[1].click();assert.equal(e.get('.pc-toast'),null);assert.equal(e.get('.pc-peer-title').textContent,'真实好友（1002）');assert.equal(e.requests.at(-1).url,'/api/private-chats/thread?peer=1002&limit=40');
});

test('notice settings mute future toasts without discarding unread server records',async()=>{
  const e=environment();await e.init();e.api.onRealtime({type:'private-chat-message',peer:'1002',revision:1,message:message(1,'1002','1001')});e.get('.pc-toast-foot').querySelectorAll('button')[0].click();const check=e.get('.pc-toast-options').querySelector('input');check.checked=false;check.fire('change');e.get('.pc-toast-close').click();e.api.onRealtime({type:'private-chat-message',peer:'1002',revision:2,message:message(2,'1002','1001')});assert.equal(e.get('.pc-toast'),null);e.tick(100);e.ack(e.requests.at(-1),{owner:{account:'1001'},threads:[{peer:{account:'1002',name:'真实好友'},unread:2}],unread:2,revision:2});await settle();assert.equal(e.api.unread,2);
});

test('displayed incoming messages send explicit read cursor and only confirmed peer reads mark outgoing messages',async()=>{
  const e=environment();await e.init();await e.open('1002',[message(1,'1002','1001'),message(2)],{readThroughId:0});const read=e.requests.at(-1);assert.equal(read.url,'/api/private-chats/read');assert.deepEqual(body(read),{peer:'1002',throughId:2});assert.equal(e.get('.pc-read'),null);
  e.ack(read,{peer:{account:'1002'},readThroughId:2,readAt:1760000000010,revisions:{1001:1}});await settle();e.api.onRealtime({type:'private-chat-read',actor:'9999',peer:'1002',revision:2,readThroughId:2,readAt:1760000000020});assert.equal(e.get('.pc-read'),null);e.api.onRealtime({type:'private-chat-read',actor:'1002',peer:'1002',revision:2,readThroughId:2,readAt:1760000000020});assert.equal(e.get('.pc-read').textContent,'已读');
});

test('hidden documents do not acknowledge unread messages until the visible chat is viewed',async()=>{
  const e=environment();await e.init();e.visibility('hidden');await e.open('1002',[message(1,'1002','1001')],{readThroughId:0});assert.notEqual(e.requests.at(-1).url,'/api/private-chats/read');e.visibility('visible');assert.ok(e.requests.find(request=>request.url==='/api/private-chats/read'));
});

test('accepted friend removal closes the thread and prevents late load and pending send from resurrecting it',async()=>{
  const e=environment();await e.init();await e.open();e.type('不要送到其他会话');e.enter();const sending=e.requests.at(-1);e.api.reconcileFriends({friends:[],blocks:[],revision:1});assert.equal(e.api.visible,false);assert.equal(e.api.peers.length,0);e.ack(sending,{message:message(1,'1001','1002',body(sending).text,body(sending).requestId),revisions:{1001:1}});await settle();assert.equal(e.api.peers.length,0);assert.equal(await e.api.open('1002'),false);
  const f=environment();await f.init();const opening=f.api.open('1002'),read=f.requests.at(-1);f.api.reconcileFriends({friends:[],blocks:[{account:'1002'}],revision:1});f.ack(read,{peer:{account:'1002',name:'旧好友'},messages:[message(1)],revision:0});await opening;assert.equal(f.api.visible,false);assert.equal(f.api.peers.length,0);
});

test('account switch and pagehide discard private records and ignore all old-owner responses',async()=>{
  const e=environment();await e.init();await e.open();e.type('旧账号私密草稿');e.enter();const oldSend=e.requests.at(-1);e.profile({account:'1003',name:'新盒子',revision:1});assert.equal(e.api.visible,false);assert.equal(e.api.peers.length,0);assert.equal(e.api.unread,0);e.ack(oldSend,{message:message(1,'1001','1002',body(oldSend).text,body(oldSend).requestId)});await settle();assert.equal(e.api.peers.length,0);assert.equal(e.get('.pc-toast'),null);
  e.emit('pagehide');assert.equal(e.api.visible,false);assert.equal(e.api.peers.length,0);assert.equal(e.timers.size,0);
});

test('foreign participant records and malformed acknowledgements never enter private history',async()=>{
  const e=environment();await e.init();await e.open();e.api.onRealtime({type:'private-chat-message',peer:'1002',revision:1,message:message(1,'9999','1003','别人的消息')});assert.equal(e.get('.pc-log').querySelectorAll('.pc-message').length,0);
  e.type('需要正确确认');e.enter();const request=e.requests.at(-1);e.ack(request,{message:message(2,'1001','1003','需要正确确认',body(request).requestId)});await settle();assert.equal(e.get('.pc-log').querySelectorAll('.pc-message').length,0);assert.equal(e.get('.pc-input').value,'需要正确确认');assert.match(e.get('.pc-status').textContent,/没有返回/);
});

test('message length is measured in Unicode code points and IME or Shift+Enter never submits',async()=>{
  const e=environment();await e.init();await e.open();const before=e.requests.length;e.type('😀'.repeat(121));e.enter();assert.equal(e.requests.length,before);assert.match(e.get('.pc-status').textContent,/120/);e.type('😀'.repeat(120));e.enter({isComposing:true});e.enter({shiftKey:true});assert.equal(e.requests.length,before);e.enter();assert.equal(body(e.requests.at(-1)).text,'😀'.repeat(120));
});

test('late initial history cannot overwrite newer WS messages or erase a confirmed read mark',async()=>{
  const e=environment();await e.init();const opening=e.api.open('1002'),read=e.requests.at(-1);const canonical=message(2,'1001','1002','新消息');e.api.onRealtime({type:'private-chat-message',peer:'1002',revision:2,message:canonical});e.api.onRealtime({type:'private-chat-read',actor:'1002',peer:'1002',revision:3,readThroughId:2,readAt:1760000000020});e.ack(read,{peer:{account:'1002',name:'真实好友'},messages:[message(1,'1002','1001','旧消息'),canonical],revision:1,readThroughId:2});await opening;assert.equal(e.get('.pc-log').querySelectorAll('.pc-message').length,2);assert.equal(e.get('.pc-read').textContent,'已读');assert.match(e.get('.pc-log').textContent,/新消息/);
});

test('a pending summary retries once after a newer WS revision and friend revocation invalidates old summaries',async()=>{
  const e=environment();await e.init({threads:[{peer:{account:'1002',name:'真实好友'},unread:1}],unread:1,revision:1});const reading=e.api.refresh(),old=e.requests.at(-1);e.api.onRealtime({type:'private-chat-message',peer:'1002',revision:2,message:message(2,'1002','1001')});e.ack(old,{owner:{account:'1001'},threads:[],unread:0,revision:1});await settle();assert.equal(e.api.unread,1);assert.notEqual(e.requests.at(-1),old);
  e.ack(e.requests.at(-1),{owner:{account:'1001'},threads:[{peer:{account:'1002',name:'真实好友'},unread:2}],unread:2,revision:2});await reading;assert.equal(e.api.unread,2);
  const stale=e.api.refresh(),pending=e.requests.at(-1);e.api.reconcileFriends({friends:[],blocks:[],revision:3});assert.equal(e.api.unread,0);e.ack(pending,{owner:{account:'1001'},threads:[{peer:{account:'1002',name:'已删除'},unread:2}],unread:2,revision:2});await stale;assert.equal(e.api.unread,0);assert.equal(e.get('#privateChatUnread').hidden,true);
});

test('reconnect reads persistent server messages into the current chat without clearing an unsent draft',async()=>{
  const e=environment();await e.init();await e.open();e.type('断线时保留的草稿');const task=e.api.reconnect(),summary=e.requests.at(-1);e.ack(summary,{owner:{account:'1001'},threads:[{peer:{account:'1002',name:'真实好友'},unread:1}],unread:1,revision:1});await settle();const read=e.requests.at(-1);assert.equal(read.url,'/api/private-chats/thread?peer=1002&limit=40');e.ack(read,{peer:{account:'1002',name:'真实好友'},messages:[message(1,'1002','1001','离线期间发来的记录')],revision:1,readThroughId:1});await task;assert.match(e.get('.pc-log').textContent,/离线期间/);assert.equal(e.get('.pc-input').value,'断线时保留的草稿');
});

test('the source forty-message log keeps the newest canonical records in order',async()=>{
  const e=environment();await e.init();await e.open('1002',Array.from({length:40},(_,i)=>message(i+1)),{readThroughId:40});for(let id=41;id<=43;id++)e.api.onRealtime({type:'private-chat-message',peer:'1002',revision:id,message:message(id)});
  const rows=e.get('.pc-log').querySelectorAll('.pc-message');assert.equal(rows.length,40);assert.equal(rows[0].dataset.messageId,'4');assert.equal(rows.at(-1).dataset.messageId,'43');
});

async function historyResponse(e,peer,options={}){
  const request=e.requests.at(-1);
  assert.equal(request.url,'/api/private-chats/thread?peer='+peer+'&limit=40');
  e.ack(request,{peer:{account:peer,name:peer==='1002'?'真实好友':'另一好友'},messages:[],revision:0,readThroughId:0,...options});
  await settle();
}

test('episode 3 notebook switches by tab, arrows and keyboard; closing a page is not deleting it',async()=>{
  const e=environment(),calls=[];
  Object.assign(e.context.BoxSocial,{openCard:peer=>calls.push(peer),open:()=>calls.push('friends'),findFriends:()=>calls.push('find')});
  await e.init();await e.open();e.type('在码头等你');await e.open('1003');e.type('我在车站');
  const pages=()=>e.get('.pc-tabs').querySelectorAll('.pc-tab');
  assert.deepEqual(pages().map(x=>x.dataset.peer),['1003','1002']);
  assert.equal(pages()[0].getAttribute('aria-selected'),'true');
  e.get('.pc-next').click();await historyResponse(e,'1002');assert.equal(e.get('.pc-input').value,'在码头等你');
  e.get('.pc-peer-title').click();assert.deepEqual(calls,['1002']);
  pages()[1].fire('keydown',{key:'ArrowRight'});await historyResponse(e,'1003');
  assert.equal(e.get('.pc-input').value,'我在车站');
  pages()[1].click();await historyResponse(e,'1002');
  e.get('.pc-tab-close').click();await historyResponse(e,'1003');
  assert.equal(e.get('.pc-next').disabled,true);assert.equal(e.get('.pc-previous').disabled,true);
  assert.equal(pages().length,1);assert.equal(e.get('.pc-input').value,'我在车站');
  e.get('.pc-tab-close').click();assert.equal(e.api.visible,false);assert.deepEqual(calls,['1002','friends']);
  await e.open('1002');assert.equal(e.get('.pc-input').value,'在码头等你');
  e.get('.pc-find').click();assert.equal(e.api.visible,false);
  assert.deepEqual(calls,['1002','friends','find']);
  await e.open('1003');e.get('.pc-close').click();assert.equal(e.api.visible,false);
  await e.open('1002');assert.equal(pages().length,2);
  e.emit('box:logout');await e.init();await e.open();
  assert.equal(pages().length,1);assert.equal(e.get('.pc-input').value,'');
});

test('a closed tab cannot hijack focus or overwrite another peer with a late acknowledgement',async()=>{
  const e=environment();await e.init();await e.open();e.type('先送我去车站');
  await e.open('1003');e.type('在船上见');e.enter();const send=e.requests.at(-1);
  e.type('船几点开？');e.get('.pc-tab-close').click();await historyResponse(e,'1002');
  const current=e.get('.pc-input');
  const reply=message(5,'1001','1003','在船上见',body(send).requestId);
  e.ack(send,{message:reply,revision:5});await settle();
  assert.equal(e.get('.pc-input'),current);assert.equal(current.value,'先送我去车站');
  assert.equal(e.get('.pc-message-text'),null);
  await e.open('1003',[reply]);assert.equal(e.get('.pc-input').value,'船几点开？');
  assert.equal(e.get('.pc-log').querySelectorAll('.pc-message-text').length,1);
  e.api.reconcileFriends({friends:[{account:'1003',name:'新昵称'}],revision:1});
  assert.equal(e.get('.pc-tabs').children.length,1);assert.equal(e.get('.pc-previous').disabled,true);
  assert.equal(e.get('.pc-input'),e.context.document.activeElement);
  assert.match(e.get('.pc-peer-title').textContent,/新昵称/);
});

test('incoming message during IME keeps candidates, selection and draft; waits to send a read cursor',async()=>{
  const e=environment();await e.init();await e.open();
  const before=e.requests.length,input=e.get('.pc-input');input.focus();
  input.fire('compositionstart');e.type('去ma');
  const incoming=message(7,'1002','1001','一起去吗？');
  e.api.onRealtime({type:'private-chat-message',peer:'1002',revision:1,message:incoming});
  e.enter();e.get('.pc-compose').fire('submit');
  assert.equal(e.requests.length,before);assert.equal(e.get('.pc-input'),input);assert.equal(e.get('.pc-message-text'),null);
  input.value='去码头';input.setSelectionRange(1,2);input.fire('compositionend');
  assert.equal(e.get('.pc-input'),input);assert.equal(input.value,'去码头');assert.equal(input.selectionStart,1);assert.equal(input.selectionEnd,2);
  assert.match(e.get('.pc-message-text').textContent,/一起去吗/);
  assert.deepEqual(body(e.requests.at(-1)),{peer:'1002',throughId:7});
  assert.equal(e.requests.length,before+1);
  e.api.onRealtime({type:'private-chat-read',actor:'1001',peer:'1002',revision:2,readThroughId:7});
  assert.equal(e.get('.pc-input'),input);assert.equal(e.context.document.activeElement,input);
  e.enter();assert.equal(body(e.requests.at(-1)).text,'去码头');
});

test('reading older messages or viewing a card defers the read receipt until the bottom is visible',async()=>{
  const e=environment();await e.init();await e.open();
  const log=e.get('.pc-log'),before=e.requests.length;
  Object.assign(log,{scrollHeight:900,clientHeight:240,scrollTop:236});log.fire('scroll');
  assert.equal(e.get('.pc-latest').hidden,false);
  e.api.onRealtime({type:'private-chat-message',peer:'1002',revision:1,message:message(8,'1002','1001')});
  assert.equal(e.get('.pc-log').scrollTop,236);assert.equal(e.requests.length,before);
  const card=e.context.document.createElement('div');card.className='social-card-overlay';e.get('#mapContainer').append(card);
  e.get('.pc-latest').click();assert.equal(e.get('.pc-latest').hidden,true);
  assert.equal(e.requests.length,before);card.remove();e.api.resumeReading();
  assert.equal(e.requests.length,before+1);assert.deepEqual(body(e.requests.at(-1)),{peer:'1002',throughId:8});
});

test('incoming chats update unread badges only after server summary and never create or select a tab',async()=>{
  const e=environment();await e.init();await e.open();await e.open('1003');e.type('等我回来');
  const input=e.get('.pc-input');e.api.onRealtime({type:'private-chat-message',peer:'1002',revision:2,message:message(20,'1002','1001')});
  assert.equal(e.api.unreadFor('1002'),0);assert.equal(e.get('.pc-tab-unread'),null);
  e.tick(100);e.ack(e.requests.at(-1),{owner:{account:'1001'},threads:[{peer:{account:'1002'},unread:3},{peer:{account:'1004'},unread:1}],unread:4,revision:2});
  await settle();assert.equal(e.api.unreadFor('1002'),3);assert.equal(e.api.unreadFor('1004'),1);
  assert.equal(e.get('.pc-tabs').children.length,2);assert.equal(e.get('.pc-tab-unread').textContent,'3');
  assert.equal(e.get('.pc-input'),input);assert.equal(input.value,'等我回来');
  assert.equal(e.get('.pc-log').dataset.peer,'1003');
});
