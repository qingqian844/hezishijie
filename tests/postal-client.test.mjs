import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../public/legacy/local-postal.js',import.meta.url),'utf8');
const VERSION='local-postal-letter-v1',NOW=Date.parse('2026-10-08T13:00:00Z');
const id=n=>'postal-letter:00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const settle=()=>new Promise(resolve=>setImmediate(resolve));

function setup(config={}){
  let profile={account:'1234567',name:'真实寄信人',server:1,scene:'mail',visitOwner:'',revision:4,coins:2718},scene='mail',owner='1234567',refreshes=0,stops=0,closes=0,nonces=0;
  const requests=[],events=new Map(),descendants=el=>el.children.flatMap(child=>[child,...descendants(child)]);
  function matches(el,selector){if(selector[0]==='#')return el.id===selector.slice(1);if(selector[0]==='.')return el.className.split(/\s+/).includes(selector.slice(1));const control=/^(button|select|textarea):not\(:disabled\)$/.exec(selector);if(control)return el.tagName===control[1]&&!el.disabled;return el.tagName===selector;}
  class Element{
    constructor(tag){this.tagName=tag;this.className='';this.children=[];this.parentNode=null;this.attributes={};this.events={};this.dataset={};this.style={};this.disabled=false;this.hidden=false;this.value='';this._text='';}
    get isConnected(){return this===body||!!this.parentNode?.isConnected;}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
    set textContent(value){this._text=String(value);this.replaceChildren();}
    append(...children){for(const child of children){child.remove();child.parentNode=this;this.children.push(child);}}
    replaceChildren(...children){for(const child of this.children)child.parentNode=null;this.children=[];this.append(...children);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
    contains(el){return el===this||descendants(this).includes(el);}
    setAttribute(name,value){this.attributes[name]=String(value);}
    getAttribute(name){return this.attributes[name]??null;}
    addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
    querySelectorAll(selector){return descendants(this).filter(el=>selector.split(',').some(value=>matches(el,value)));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    focus(){document.activeElement=this;}
    emit(type,props={}){for(const fn of this.events[type]||[])fn({target:this,stopPropagation(){},preventDefault(){},...props});}
    click(){if(!this.disabled)this.emit('click');}
  }
  const body=new Element('body'),map=new Element('div');map.id='mapContainer';body.append(map);
  const document={body,activeElement:body,createElement:tag=>new Element(tag),getElementById:id=>body.querySelector('#'+id),querySelector:selector=>body.querySelector(selector)};
  const context={document,Date,Intl,Math,AbortController,console,crypto:{randomUUID:()=>`10000000-0000-4000-8000-${String(++nonces).padStart(12,'0')}`},
    addEventListener(type,fn){if(!events.has(type))events.set(type,new Set());events.get(type).add(fn);},removeEventListener(type,fn){events.get(type)?.delete(fn);},
    BoxAPI:{getProfile:()=>profile,request(url,options){return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));},adopt(){throw Error('postal must not adopt a profile');}},
    BoxScenes:{get current(){return scene;},load(){throw Error('postal must not change scenes');},navigate(){throw Error('postal must not change scenes');}},
    BoxSocial:{get owner(){return {account:owner};},friends:[{account:'9999999',name:'未采纳本地好友'}]},BoxMissions:{refresh(){refreshes++;return Promise.resolve();}},
    BoxGame:{closePanels(){closes++;context.BoxPost.close();},stop(){stops++;}}};context.window=context;
  vm.runInNewContext(source,context);context.BoxPost.init(config);
  const env={api:context.BoxPost,context,document,requests,events,get profile(){return profile;},get refreshes(){return refreshes;},get stops(){return stops;},get closes(){return closes;},
    get:selector=>document.querySelector(selector),button:label=>body.querySelectorAll('button').find(el=>el.getAttribute('aria-label')===label),
    emit(type,detail){for(const fn of events.get(type)||[])fn({detail});},update(value){profile=value;this.emit('box:profile',value);},setScene(value,notify=true){scene=value;if(profile)profile={...profile,scene:value};if(notify)this.emit('box:scenechanged',{id:value});},setOwner(value,notify=true){owner=value;if(profile)profile={...profile,visitOwner:value};if(notify)this.emit('box:profile',profile);},
    common(extra={}){return {owner:{account:profile.account,name:profile.name},version:VERSION,revision:4,unreadCount:1,serverTime:NOW,...extra};},
    catalog(extra={}){return this.common({rules:{maxTextLength:500,perMinute:5,perDay:100,maxPageSize:20,reconstructed:true},friends:[{account:'7654321',name:'真实好友'}],...extra});},
    letter(n=1,extra={}){return {id:id(n),sender:{account:'7654321',name:'真实好友'},recipient:{account:profile.account,name:profile.name},text:'你好\n这是一封信。',createdAt:NOW-3000,readAt:null,version:VERSION,...extra};},
    list(folder='inbox',letters=[],extra={}){return this.common({folder,letters:letters.map(letter=>{const {text,...row}=letter;return {...row,preview:text.slice(0,80)};}),total:letters.length,limit:20,hasMore:false,nextBefore:null,...extra});},
    sent(request,extra={}){const letter=this.letter(90,{sender:{account:profile.account,name:profile.name},recipient:{account:request.options.body.recipient,name:'真实好友'},text:request.options.body.text});return this.common({letter,profile:{...profile,coins:999999},missions:{untrusted:'ignored'},postalSend:{requestId:request.options.body.requestId,version:VERSION,contentHash:'a'.repeat(64),receiptId:'postal-send:20000000-0000-4000-8000-000000000090',context:{account:profile.account,scene:'mail',server:profile.server,visitOwner:profile.visitOwner||profile.account},replayed:false,taskAdvanced:true},...extra});},
    draft(text='真正寄出的信',recipient='7654321'){const select=this.get('.postal-recipient'),textarea=this.get('.postal-text');select.value=recipient;select.emit('change');textarea.value=text;textarea.emit('input');},
    async compose(peer){assert.equal(this.api.openCompose(peer),true);await settle();const request=requests.at(-1);checkRequest(request,'GET','/api/postal/catalog');request.resolve(this.catalog());await settle();return request;},
    async inbox(letters=[this.letter()],extra={}){assert.equal(this.api.open('inbox'),true);await settle();const request=requests.at(-1);checkRequest(request,'GET','/api/postal/letters?folder=inbox&limit=20');request.resolve(this.list('inbox',letters,extra));await settle();return request;},
    async readUnread(){await this.inbox();this.button('阅读信件 '+id(1)).click();await settle();const request=requests.at(-1);checkRequest(request,'GET','/api/postal/letters/'+encodeURIComponent(id(1)));request.resolve(this.common({letter:this.letter()}));await settle();const read=requests.at(-1);checkRequest(read,'POST','/api/postal/read');return read;}
  };return env;
}
function checkRequest(request,method,url){assert.ok(request);assert.equal(request.url,url);assert.equal(request.options.method,method);assert.equal(request.options.adoptProfile,false);assert.ok(request.options.signal instanceof AbortSignal);}

test('compose reads only authoritative eligible friends, suppresses duplicate opens and honors a preselected friend',async()=>{
  const e=setup();assert.equal(e.api.openCompose({account:'7654321'}),true);e.api.openCompose();e.api.open();await settle();assert.equal(e.requests.length,1);assert.equal(e.closes,1);assert.equal(e.stops,1);assert.match(e.document.body.textContent,/正在读取/);
  e.requests[0].resolve(e.catalog());await settle();assert.equal(e.get('.postal-recipient').value,'7654321');assert.doesNotMatch(e.document.body.textContent,/未采纳本地好友/);assert.equal(e.button('寄出信件').disabled,true);assert.equal(e.api.visible,true);
});

test('an unavailable compose peer and an empty friend catalog cannot become arbitrary recipients',async()=>{
  const e=setup();await e.compose('9999999');assert.equal(e.get('.postal-recipient').value,'');assert.match(e.get('.postal-status').textContent,/不在可收信/);e.draft('信','9999999');assert.equal(e.button('寄出信件').disabled,true);
  e.button('刷新好友').click();await settle();e.requests.at(-1).resolve(e.catalog({friends:[]}));await settle();assert.match(e.document.body.textContent,/暂无可以收信/);assert.equal(e.button('寄出信件').disabled,true);
});

test('catalog failures are retryable and an invalid owner or rules never expose a compose form',async()=>{
  for(const response of [null,{owner:{account:'9999999',name:'他人'}},{rules:{maxTextLength:999,reconstructed:true}},{friends:[{account:'1234567',name:'自己'}]}]){
    const e=setup();e.api.open();await settle();if(response===null)e.requests[0].reject(Error('好友读取失败'));else e.requests[0].resolve(e.catalog(response));await settle();assert.equal(e.get('.postal-recipient'),null);assert.equal(e.get('.postal-status').getAttribute('role'),'alert');e.button('重新读取好友').click();e.button('重新读取好友')?.click();await settle();assert.equal(e.requests.length,2);e.requests[1].resolve(e.catalog());await settle();assert.ok(e.get('.postal-recipient'));
  }
});

test('a successful send uses a single canonical postal body, waits for a receipt and refreshes missions without adopting profile',async()=>{
  const e=setup(),before=JSON.stringify(e.profile);await e.compose();e.draft('  你好\r\n真正的信件  ');const old=e.button('寄出信件');old.click();old.click();e.api.open();await settle();assert.equal(e.requests.length,2);const request=e.requests[1];checkRequest(request,'POST','/api/postal/send');assert.deepEqual(Object.keys(request.options.body).sort(),['recipient','requestId','text','version']);assert.equal(request.options.body.recipient,'7654321');assert.equal(request.options.body.text,'你好\n真正的信件');assert.equal(request.options.body.version,VERSION);assert.match(request.options.body.requestId,/^[A-Za-z0-9_-]{16,80}$/);assert.equal(e.refreshes,0);assert.doesNotMatch(e.get('.postal-status').textContent,/成功/);
  request.resolve(e.sent(request));await settle();assert.match(e.get('.postal-status').textContent,/已成功投递给 真实好友/);assert.equal(e.refreshes,1);assert.equal(e.get('.postal-text').value,'');assert.equal(JSON.stringify(e.profile),before);assert.equal(e.requests.length,2);
});

test('ambiguous send errors reuse one idempotency body; editing the draft creates a new operation',async()=>{
  const e=setup();await e.compose();e.draft();e.button('寄出信件').click();await settle();const first=e.requests[1];first.reject(Error('投递网络中断'));await settle();assert.match(e.get('.postal-status').textContent,/投递网络中断/);assert.equal(e.refreshes,0);e.button('重试投递').click();e.button('重试投递')?.click();await settle();const retry=e.requests[2];assert.deepEqual(retry.options.body,first.options.body);retry.reject(Error('仍未确认'));await settle();e.draft('改为另一封信');assert.equal(e.button('寄出信件').disabled,false);e.button('寄出信件').click();await settle();const changed=e.requests[3];assert.notEqual(changed.options.body.requestId,first.options.body.requestId);changed.resolve(e.sent(changed,{postalSend:{...e.sent(changed).postalSend,replayed:true,taskAdvanced:false},missions:undefined}));await settle();assert.match(e.get('.postal-status').textContent,/成功投递/);assert.equal(e.refreshes,1);
});

test('normalization-only edits preserve an ambiguous delivery requestId',async()=>{
  const e=setup();await e.compose();e.draft('你好\n好友');e.button('寄出信件').click();await settle();const first=e.requests[1];first.reject(Error('投递尚未确认'));await settle();e.draft('  你好\r\n好友  ');e.button('重试投递').click();await settle();assert.deepEqual(e.requests[2].options.body,first.options.body);e.requests[2].resolve(e.sent(e.requests[2]));await settle();assert.equal(e.refreshes,1);
});

test('Unicode point validation permits 500 emoji, rejects 501, blank text, control characters and isolated surrogates',async()=>{
  const e=setup();await e.compose();for(const text of ['   \n','😀'.repeat(501),'坏\u0000字','坏\u0085字','坏\ud800字']){e.draft(text);assert.equal(e.button('寄出信件').disabled,true);e.button('寄出信件').click();assert.equal(e.requests.length,1);}assert.match(e.get('.postal-count').textContent,/3 \/ 500/);
  e.draft('😀'.repeat(500));assert.equal(e.get('.postal-count').textContent,'500 / 500 字');assert.equal(e.button('寄出信件').disabled,false);e.button('寄出信件').click();await settle();assert.equal(Array.from(e.requests[1].options.body.text).length,500);
});

test('non-postal scenes support reading and drafting but sending never navigates or invokes another channel',async()=>{
  const e=setup();e.setScene('home');await e.compose();e.draft();assert.match(e.document.body.textContent,/请前往邮局寄信/);assert.equal(e.button('寄出信件').disabled,true);e.button('寄出信件').click();assert.equal(e.requests.length,1);e.button('收件箱').click();await settle();e.requests[1].resolve(e.list('inbox',[]));await settle();assert.match(e.document.body.textContent,/还没有收到信/);assert.equal(e.requests.filter(row=>row.options.method==='POST').length,0);
});

test('inbox and sent folders display their own empty states and plain text without granting read state',async()=>{
  const e=setup();await e.inbox([]);assert.match(e.document.body.textContent,/还没有收到信/);assert.equal(e.button('下一页').disabled,true);e.button('已寄出').click();await settle();checkRequest(e.requests[1],'GET','/api/postal/letters?folder=sent&limit=20');e.requests[1].resolve(e.list('sent',[]));await settle();assert.match(e.document.body.textContent,/还没有寄出信/);e.button('刷新信箱').click();await settle();const malicious=e.letter(4,{sender:{account:e.profile.account,name:'<img onerror=x>'},recipient:{account:'7654321',name:'好友'},text:'<script>alert(1)</script>'});e.requests[2].resolve(e.list('sent',[malicious]));await settle();assert.equal(e.get('.postal-letter-peer').textContent,'寄给 好友（7654321）');assert.equal(e.get('.postal-letter-preview').textContent,'<script>alert(1)</script>');assert.equal(e.get('.postal-letter-preview').children.length,0);assert.equal(e.requests.filter(row=>row.options.method==='POST').length,0);
});

test('pagination follows opaque server cursors and preserves previous-page cursors',async()=>{
  const e=setup(),first=e.letter(1);await e.inbox([first],{total:21,hasMore:true,nextBefore:first.id});e.button('下一页').click();await settle();checkRequest(e.requests[1],'GET','/api/postal/letters?folder=inbox&before='+encodeURIComponent(first.id)+'&limit=20');e.requests[1].resolve(e.list('inbox',[e.letter(2)],{total:21}));await settle();assert.match(e.get('.postal-list-summary').textContent,/第 2 页/);assert.equal(e.button('下一页').disabled,true);e.button('上一页').click();await settle();checkRequest(e.requests[2],'GET','/api/postal/letters?folder=inbox&limit=20');e.requests[2].resolve(e.list('inbox',[first],{total:21,hasMore:true,nextBefore:first.id}));await settle();assert.match(e.get('.postal-list-summary').textContent,/第 1 页/);
});

test('list failures retain explicit retry and reject cross-owner letters or inconsistent cursors',async()=>{
  for(const bad of [null,{letters:[{...setup().letter(),recipient:{account:'9999999',name:'他人'}}]},{hasMore:true,nextBefore:id(77)}]){const e=setup();e.api.open('inbox');await settle();if(bad===null)e.requests[0].reject(Error('信箱加载失败'));else e.requests[0].resolve(e.list('inbox',[e.letter()],bad));await settle();assert.equal(e.get('.postal-letter-row'),null);assert.equal(e.get('.postal-status').getAttribute('role'),'alert');e.button('重新读取信件').click();await settle();e.requests[1].resolve(e.list('inbox',[]));await settle();assert.match(e.document.body.textContent,/还没有收到信/);}
});

test('reading an inbox letter fetches full text then confirms recipient-owned read state',async()=>{
  const e=setup(),read=await e.readUnread();assert.deepEqual(Object.keys(read.options.body),['id']);assert.equal(read.options.body.id,id(1));assert.equal(e.get('.postal-letter-text').textContent,'你好\n这是一封信。');assert.match(e.get('.postal-read-state').textContent,/正在确认已读/);assert.equal(e.button('重试标记已读').disabled,true);read.resolve(e.common({letter:e.letter(1,{readAt:NOW}),changed:true,unreadCount:0}));await settle();assert.match(e.get('.postal-read-state').textContent,/已读/);assert.equal(e.button('重试标记已读'),undefined);assert.equal(e.api.unread,0);e.button('返回信件列表').click();await settle();assert.equal(e.get('.postal-letter-state').textContent,'已读');
});

test('read errors preserve the letter body and retry the same id without ever marking sender-owned sent letters',async()=>{
  const e=setup(),read=await e.readUnread();read.reject(Error('已读确认失败'));await settle();assert.match(e.get('.postal-status').textContent,/已读确认失败/);assert.ok(e.get('.postal-letter-text'));e.button('重试标记已读').click();await settle();assert.equal(e.requests.at(-1).options.body.id,id(1));e.requests.at(-1).resolve(e.common({letter:e.letter(1,{readAt:NOW}),changed:false,unreadCount:0}));await settle();assert.match(e.get('.postal-read-state').textContent,/已读/);
  e.button('已寄出').click();await settle();const sent=e.letter(5,{sender:{account:e.profile.account,name:e.profile.name},recipient:{account:'7654321',name:'好友'}});e.requests.at(-1).resolve(e.list('sent',[sent]));await settle();e.button('阅读信件 '+id(5)).click();await settle();const count=e.requests.length;e.requests.at(-1).resolve(e.common({letter:sent}));await settle();assert.equal(e.requests.length,count);assert.equal(e.button('重试标记已读'),undefined);
});

test('detail errors require an explicit retry; already-read letters do not send another read mutation',async()=>{
  const e=setup();await e.inbox();e.button('阅读信件 '+id(1)).click();await settle();e.requests[1].reject(Error('正文读取失败'));await settle();assert.equal(e.get('.postal-letter-text'),null);e.button('重新读取正文').click();await settle();checkRequest(e.requests[2],'GET','/api/postal/letters/'+encodeURIComponent(id(1)));e.requests[2].resolve(e.common({letter:e.letter(1,{readAt:NOW})}));await settle();assert.match(e.get('.postal-read-state').textContent,/已读/);assert.equal(e.requests.length,3);
});

test('invalid send receipts cannot claim delivery, adopt wallet state or advance client missions',async()=>{
  for(const kind of ['owner','request','scene','server','visitOwner','letter','receipt','hash']){const e=setup();await e.compose();e.draft();e.button('寄出信件').click();await settle();const request=e.requests[1],result=e.sent(request);if(kind==='owner')result.owner.account='9999999';if(kind==='request')result.postalSend.requestId='wrong';if(kind==='scene')result.postalSend.context.scene='home';if(kind==='server')result.postalSend.context.server=2;if(kind==='visitOwner')result.postalSend.context.visitOwner='9999999';if(kind==='letter')result.letter.text='另一封';if(kind==='receipt')result.postalSend.receiptId='unverified';if(kind==='hash')result.postalSend.contentHash='';request.resolve(result);await settle();assert.doesNotMatch(e.get('.postal-status').textContent,/成功投递/);assert.equal(e.refreshes,0);assert.equal(e.profile.coins,2718);assert.equal(e.get('.postal-text').value,'真正寄出的信');assert.ok(e.button('重试投递'));}
});

test('close, logout, scene, station, visit-owner, reset and destroy invalidate every async postal phase',async()=>{
  const changes=[e=>e.api.close(),e=>e.update(null),e=>e.setScene('home'),e=>e.update({...e.profile,server:2}),e=>e.setOwner('9999999'),e=>e.api.reset(),e=>e.api.destroy()];
  for(const phase of ['catalog','list','detail','read','send'])for(const change of changes){const e=setup();let request,response;if(phase==='catalog'){e.api.open();await settle();request=e.requests[0];response=e.catalog();}if(phase==='list'){e.api.open('inbox');await settle();request=e.requests[0];response=e.list('inbox',[e.letter()]);}if(phase==='detail'){await e.inbox();e.button('阅读信件 '+id(1)).click();await settle();request=e.requests[1];response=e.common({letter:e.letter()});}if(phase==='read'){request=await e.readUnread();response=e.common({letter:e.letter(1,{readAt:NOW}),changed:true,unreadCount:0});}if(phase==='send'){await e.compose();e.draft();e.button('寄出信件').click();await settle();request=e.requests[1];response=e.sent(request);}const count=e.requests.length;change(e);assert.equal(e.api.visible,false);assert.equal(request.options.signal.aborted,true);request.resolve(response);await settle();assert.equal(e.api.visible,false);assert.equal(e.get('#postalLayer'),null);assert.equal(e.requests.length,count);assert.equal(e.refreshes,0);}
});

test('scope guards catch silent context changes before old controls or late responses can do work',async()=>{
  for(const change of [e=>e.setScene('home',false),e=>e.setOwner('9999999',false),e=>{e.context.BoxAPI.getProfile=()=>({...e.profile,server:2});}]){const e=setup();await e.compose();e.draft();const send=e.button('寄出信件');change(e);send.click();await settle();assert.equal(e.requests.length,1);assert.equal(e.api.visible,false);}
  const e=setup();e.api.open('inbox');await settle();const result=e.list('inbox',[e.letter()],{unreadCount:99});e.setScene('home',false);e.requests[0].resolve(result);await settle();assert.equal(e.api.visible,false);assert.equal(e.api.unread,0);
});

test('a late response cannot replace a new account panel or overwrite its unread count',async()=>{
  const e=setup();e.api.open('inbox');await settle();const old=e.list('inbox',[e.letter()],{unreadCount:77});e.update({...e.profile,account:'5555555',name:'新小盒子'});e.setOwner('5555555');e.api.open('inbox');await settle();e.requests[1].resolve(e.list('inbox',[],{unreadCount:2}));await settle();const panel=e.get('#postalLayer');e.requests[0].resolve(old);await settle();assert.equal(e.get('#postalLayer'),panel);assert.equal(e.api.unread,2);assert.doesNotMatch(e.document.body.textContent,/真实好友/);
});

test('stale rendered controls and a stale send after reopen cannot operate on the new panel',async()=>{
  const e=setup();await e.compose();e.draft();const select=e.get('.postal-recipient'),text=e.get('.postal-text'),send=e.button('寄出信件');e.button('收件箱').click();await settle();select.value='9999999';select.emit('change');text.value='旧正文';text.emit('input');send.click();assert.equal(e.requests.length,2);e.requests[1].resolve(e.list('inbox',[]));await settle();const oldRefresh=e.button('刷新信箱');e.button('已寄出').click();await settle();oldRefresh.click();assert.equal(e.requests.length,3);e.requests[2].resolve(e.list('sent',[]));await settle();e.api.close();await e.compose();e.draft();e.button('寄出信件').click();await settle();const pending=e.requests.at(-1),response=e.sent(pending);e.api.close();await e.compose();const panel=e.get('#postalLayer');pending.resolve(response);await settle();assert.equal(e.get('#postalLayer'),panel);assert.equal(e.refreshes,0);assert.equal(e.get('.postal-text').value,'');assert.doesNotMatch(e.get('.postal-status').textContent,/成功/);
});

test('tab changes discard late list/detail/read responses without resurrecting obsolete content',async()=>{
  for(const phase of ['list','detail','read']){const e=setup();let request,response;if(phase==='list'){e.api.open('inbox');await settle();request=e.requests[0];response=e.list('inbox',[e.letter()]);}else if(phase==='detail'){await e.inbox();e.button('阅读信件 '+id(1)).click();await settle();request=e.requests[1];response=e.common({letter:e.letter()});}else{request=await e.readUnread();response=e.common({letter:e.letter(1,{readAt:NOW}),changed:true,unreadCount:0});}e.button('已寄出').click();await settle();assert.equal(request.options.signal.aborted,true);const latest=e.requests.at(-1);latest.resolve(e.list('sent',[],{unreadCount:3}));await settle();request.resolve(response);await settle();assert.match(e.document.body.textContent,/还没有寄出信/);assert.equal(e.get('.postal-letter-text'),null);assert.equal(e.api.unread,3);}
});

test('Escape, modal focus trap, pagehide and destroy clean up the panel and owned event listeners',async()=>{
  const e=setup();e.api.open();await settle();const layer=e.get('#postalLayer');layer.emit('keydown',{key:'Tab',shiftKey:true});assert.equal(e.document.activeElement.getAttribute('aria-label'),'关闭邮局');layer.emit('keydown',{key:'Escape'});assert.equal(e.api.visible,false);assert.equal(e.requests[0].options.signal.aborted,true);await e.compose();e.emit('pagehide');assert.equal(e.api.visible,false);e.api.destroy();assert.ok([...e.events.values()].every(set=>set.size===0));e.api.init();e.api.init();assert.ok([...e.events.values()].every(set=>set.size===1));assert.equal(e.api.visible,false);
});

test('龙虎邀请 · 只有带邮局标记的来信能打开邀请册，正文和旧按钮都不能直接让玩家入队',async()=>{
  for(const rally of [undefined,true]){
    const e=setup(),opens=[];
    e.context.BoxGame.openRallyMail=()=>opens.push(true);
    const read=await e.readUnread();
    read.resolve(e.common({letter:e.letter(1,{rally,text:'【龙队邀请】',readAt:NOW-100}),changed:true}));
    await settle();const btn=e.button('查看龙虎邀请');
    assert.equal(!!btn,!!rally);
    if(rally){btn.click();btn.click();assert.equal(e.api.visible,false);assert.deepEqual(opens,[true]);}
    assert.equal(e.requests.length,3);
  }
});

const notify=(e,revision,unreadCount,account=e.profile.account)=>e.api.onRealtime({type:'postal-unread',account,revision,unreadCount});

test('小纸条从未读卷轴打开，只看列表或关窗不能消耗未读；倒序响应不能覆盖新信',async()=>{
  const e=setup();e.setScene('7');
  assert.equal(notify(e,4,2,'7654321'),false);
  assert.equal(notify(e,4,-1),false);assert.equal(e.get('#postalNotice'),null);
  assert.equal(notify(e,4,2),true);const notice=e.get('#postalNotice');
  assert.equal(notice.dataset.count,'2');assert.equal(e.requests.length,0);
  notice.click();await settle();assert.equal(e.api.visible,true);
  assert.equal(notify(e,5,3),true);assert.equal(notify(e,4,1),false);
  e.requests[0].resolve(e.list('inbox',[],{revision:4,unreadCount:2}));await settle();
  assert.equal(e.api.unread,3);assert.equal(e.get('.postal-arrived').hidden,false);
  e.button('信箱有变化，点此刷新').click();await settle();
  e.requests[1].resolve(e.list('inbox',[e.letter()],{revision:5,unreadCount:3}));await settle();
  assert.equal(e.get('.postal-arrived').hidden,true);
  e.button('关闭邮局').click();
  assert.equal(e.get('#postalNotice').dataset.count,'3');assert.equal(e.get('#postalNotice').hidden,false);
  assert.ok(e.requests.every(r=>r.options.method==='GET'));
  notify(e,7,0);assert.equal(e.get('#postalNotice'),null);
  notify(e,8,105);assert.equal(e.get('#postalNotice').dataset.count,'99+');
  e.update({...e.profile,account:'7777777'});notice.click();
  assert.equal(e.api.visible,false);assert.equal(e.get('#postalNotice'),null);assert.equal(e.api.unread,0);
});

test('来信不抢焦点、不清空草稿；已读后按回执更新，只有正常收件可回信',async()=>{
  const e=setup();await e.compose();e.draft('半句没有写完');
  const field=e.get('.postal-text');field.focus();notify(e,6,2);
  assert.equal(e.document.activeElement,field);assert.equal(e.get('.postal-text'),field);
  assert.equal(field.value,'半句没有写完');assert.equal(e.get('.postal-unread').textContent,'未读 2');
  assert.ok(e.get('#postalNotice').hidden);
  e.api.close();e.emit('box:logout');assert.equal(e.api.unread,0);
  for(const extra of [{},{rally:true},{text:'[内容已撤回]'}]){
    const x=setup(),read=await x.readUnread();
    read.resolve(x.common({letter:x.letter(1,{...extra,readAt:NOW}),changed:true,revision:5,unreadCount:0}));
    await settle();assert.equal(x.get('#postalNotice'),null);
    assert.equal(!!x.button('回复小纸条'),!extra.rally&&!extra.text);
    if(!extra.text&&!extra.rally){
      x.button('回复小纸条').click();await settle();
      x.requests.at(-1).resolve(x.catalog({revision:5,unreadCount:0}));await settle();
      assert.equal(x.get('.postal-recipient').value,'7654321');
      assert.equal(x.get('.postal-text').value,'');assert.equal(x.button('寄出信件').disabled,true);
    }
  }
});

test('写好草稿再去邮局：重核好友、等待已保存位置、失败可回原草稿、永不自动寄出',async()=>{
  for(const kind of ['arrive','cancel','blocked','removed','switch','logout','wait']){
    const e=setup();e.setScene('7');let travel,sync;
    e.context.BoxGame.mapPermission=()=>kind==='blocked'?'不能离开':'';
    e.context.BoxGame.travelTo=(scene,opts)=>{assert.equal(scene,'mail');travel=opts;e.api.close();return true;};
    await e.compose();e.draft('请保留我的草稿');assert.equal(e.button('寄出信件').disabled,true);
    e.button('带草稿去邮局').click();
    if(kind==='blocked'){
      assert.equal(travel,undefined);assert.equal(e.get('.postal-text').value,'请保留我的草稿');continue;
    }
    if(kind==='logout'||kind==='switch'){
      if(kind==='logout')e.emit('box:logout');else e.update({...e.profile,server:2});
      assert.equal(travel.beforeCommit(),false);e.setScene('mail');travel.onReady();await settle();
      assert.equal(e.api.visible,false);assert.equal(e.requests.length,1);continue;
    }
    assert.equal(travel.beforeCommit(),true);
    if(kind==='cancel')travel.onCancel();
    else{
      e.setScene('mail');
      if(kind==='wait')e.context.BoxOnline={ready:false,room:{scene:'mail',server:1},
        ensureSceneProfile:opts=>new Promise(r=>{sync=()=>{assert.ok(opts.isCurrent());e.context.BoxOnline.ready=true;r(e.profile);};})};
      travel.onReady();
      if(kind==='wait'){assert.equal(e.requests.length,1);sync();}
    }
    await settle();assert.equal(e.requests.length,2);
    e.requests[1].resolve(e.catalog(kind==='removed'?{friends:[]}:{}));await settle();
    assert.equal(e.get('.postal-text').value,'请保留我的草稿');
    assert.equal(e.get('.postal-recipient').value,kind==='removed'?'':'7654321');
    assert.equal(e.button('寄出信件').disabled,['cancel','removed'].includes(kind));
    assert.ok(e.requests.every(r=>r.options.method==='GET'));assert.equal(e.refreshes,0);
  }
});

const dishes=[['12041','小力菠菜',3],['12042','马马哈鱼',0],['12043','木木龙果',4]].map(([id,name,quantity])=>({id,name,quantity}));
async function office(){
  const e=setup();e.api.open('parcel');await settle();
  e.requests.at(-1).resolve(e.catalog({ingredients:dishes}));await settle();
  const select=e.get('#parcelFriend');assert.ok(select);
  assert.equal(e.button('寄小力菠菜').disabled,true);
  select.value='7654321';select.emit('change');
  assert.equal(e.button('寄小力菠菜').disabled,false);assert.equal(e.button('寄马马哈鱼').disabled,true);
  return e;
}
function parcelResult(e,r){
  const value=e.sent(r);
  value.letter.ingredient='12041';value.letter.text='寄来小力菠菜';
  value.postalSend.parcel={id:'12041',stock:3};value.postalSend.taskAdvanced=false;
  return value;
}

test('邮局 · 选朋友和食材，取消不会投递。连点确认、丢回包与重试核对同一包裹',async()=>{
  const e=await office();let refresh=0;e.context.BoxAPI.refresh=()=>{refresh++;};
  e.button('寄木木龙果').click();assert.match(e.document.body.textContent,/剩 3 份/);
  e.button('再想想').click();assert.equal(e.requests.length,1);
  e.button('寄小力菠菜').click();const go=e.button('确认寄出');go.click();go.click();
  const r=e.requests.at(-1);checkRequest(r,'POST','/api/postal/ingredients/send');
  assert.equal(e.requests.length,2);
  const body=r.options.body;
  assert.deepEqual({...body},{requestId:body.requestId,id:'12041',version:VERSION,stock:3,recipient:'7654321',server:1,confirmed:true});
  r.reject(Error('未确认'));await settle();
  for(const change of [v=>v.letter.ingredient='12042',v=>v.letter.recipient.account='1234567',
    v=>v.postalSend.parcel.stock=4,v=>v.postalSend.taskAdvanced=true,v=>v.postalSend.context.server=2]){
    e.button('重试原包裹').click();const retry=e.requests.at(-1);
    assert.deepEqual(retry.options.body,body);
    const wrong=parcelResult(e,r);change(wrong);retry.resolve(wrong);await settle();
    assert.equal(e.button('再寄一份'),undefined);assert.equal(refresh,0);
  }
  e.button('重试原包裹').click();const ack=parcelResult(e,r);
  ack.postalSend.replayed=true;e.requests.at(-1).resolve(ack);await settle();
  assert.equal(refresh,1);assert.match(e.document.body.textContent,/没有再次寄出/);
  assert.match(e.document.body.textContent,/剩 2 份/);
  assert.equal(e.profile.coins,2718);assert.equal(e.refreshes,0);
  e.button('再寄一份').click();await settle();assert.equal(e.requests.at(-1).url,'/api/postal/catalog');
});

test('邮局 · 号码、地点、站台变动后回执不复活，正文不能伪造食材记录',async()=>{
  for(const change of [e=>e.setScene('coffee'),e=>e.update({...e.profile,account:'8888888'}),e=>e.update({...e.profile,server:20})]){
    const e=await office();e.button('寄小力菠菜').click();e.button('确认寄出').click();
    const r=e.requests.at(-1);change(e);r.resolve(parcelResult(e,r));await settle();assert.equal(e.api.visible,false);
  }
  for(const ingredient of ['12042',undefined,'12040']){
    const e=setup(),letter=e.letter(1,{text:'给你寄来一份马马哈鱼，一起帮抱抱兔找珍珠吧！',readAt:NOW,ingredient});
    await e.inbox([letter]);
    if(ingredient==='12040'){assert.equal(e.get('.postal-letter-row'),null);continue;}
    e.get('.postal-letter-row').click();await settle();e.requests.at(-1).resolve(e.common({letter}));await settle();
    assert.equal(!!e.get('.postal-delivered'),!!ingredient);
    if(ingredient)assert.match(e.get('.postal-delivered').textContent,/马马哈鱼 × 1 · 已放入你的道具背包/);
  }
});

const cardSource=fs.readFileSync(new URL('../public/legacy/canvas/greeting.js',import.meta.url),'utf8');
function cardSetup(failOnce=false){
  const e=setup(),assets=[];
  e.document.head={append(el){
    assets.push(el.src||el.href);
    if(el.tagName==='script'){
      if(failOnce){failOnce=false;el.onerror();return;}
      vm.runInNewContext(cardSource,e.context);
    }
    el.onload();
  }};
  const load=async(friends)=>{
    await settle();
    const req=e.requests.at(-1);
    checkRequest(req,'GET','/api/postal/catalog');
    req.resolve(e.catalog(friends?{friends}:{}));await settle();
  };
  const open=async()=>{assert.equal(e.api.open('greeting'),true);await load();};
  const write=(text='谢谢你在我跌倒时扶了我一把。',recipient='7654321')=>{
    const select=e.get('.greeting-select');select.value=recipient;select.emit('change');
    const edit=e.get('.greeting-text');edit.value=text;edit.emit('input');
  };
  const receipt=(req,fields={})=>{
    const r=e.sent(req),greeting=req.options.body.greeting;
    r.postalSend.taskAdvanced=false;r.postalSend.greeting=greeting;r.letter.greeting=greeting;
    Object.assign(r.postalSend,fields);return r;
  };
  return {e,open,assets,load,write,receipt};
}
test('感恩卡页面 · 四个称呼和独立草稿，确认后只投给选定的好友，丢回信沿用原单',async()=>{
  const {e,open,assets,load,write,receipt}=cardSetup();
  await e.compose();e.draft('保留这封普通信');assert.equal(assets.length,0);
  await open();assert.equal(assets.length,2);
  assert.equal(e.button('预览感恩卡').disabled,true);
  for(const bad of ['🌷'.repeat(121),'   ','\u0000']){write(bad);assert.equal(e.button('预览感恩卡').disabled,true);}
  write('🌷'.repeat(120));assert.equal(e.button('预览感恩卡').disabled,false);
  for(const who of ['父母','老师','同学','朋友']){
    e.button('给'+who).click();
    assert.equal(e.button('给'+who).getAttribute('aria-pressed'),'true');
    assert.equal(e.get('.greeting-text').value,'🌷'.repeat(120));
    assert.equal(e.get('.greeting-select').value,'7654321');
  }
  write('  送给同学\r\n明天一起去看花。  ');e.button('给同学').click();
  e.button('预览感恩卡').click();assert.match(e.get('.greeting-address').textContent,/真实好友/);
  e.button('返回修改').click();assert.equal(e.requests.length,2);
  e.button('写信').click();await load();assert.equal(e.get('.postal-text').value,'保留这封普通信');
  e.button('送感恩祝福').click();await load();
  assert.equal(e.get('.greeting-text').value.trim(),'送给同学\r\n明天一起去看花。');
  e.button('预览感恩卡').click();const yes=e.button('确认寄出');
  yes.click();yes.click();await settle();assert.equal(e.requests.length,5);
  const r=e.requests.at(-1);checkRequest(r,'POST','/api/postal/send');
  assert.deepEqual({...r.options.body},{requestId:r.options.body.requestId,server:1,confirmed:true,version:VERSION,
    recipient:'7654321',text:'送给同学\n明天一起去看花。',greeting:'classmate'});
  r.reject(Error('回信中断'));await settle();e.button('核对原单').click();await settle();
  const retry=e.requests.at(-1);
  assert.deepEqual(retry.options.body,r.options.body);retry.resolve(receipt(retry,{replayed:true}));await settle();
  assert.match(e.get('.postal-status').textContent,/没有重复/);
  assert.equal(e.get('.greeting-salute').textContent,'给同学');
  assert.equal(e.refreshes,0);assert.equal(e.profile.coins,2718);
  e.button('再写一张').click();assert.equal(e.get('.greeting-text').value,'');
});
test('感恩卡页面 · 收据和正文或卡面不符不报成功，改卡后新开投递单，离场作废旧回信',async()=>{
  const {e,open,write,receipt}=cardSetup();await open();write();
  e.button('预览感恩卡').click();e.button('确认寄出').click();await settle();
  const first=e.requests.at(-1);
  for(const field of ['text','greeting','recipient','ingredient','receipt','mission','station']){
    const req=e.requests.at(-1);assert.deepEqual(req.options.body,first.options.body);
    const r=receipt(req);
    if(field==='text')r.letter.text='其他内容';
    if(field==='recipient')r.letter.recipient.account='3333333';
    if(field==='greeting')r.letter.greeting='classmate';
    if(field==='ingredient')r.letter.ingredient='12042';
    if(field==='receipt')r.postalSend.greeting='teacher';
    if(field==='mission')r.postalSend.taskAdvanced=true;
    if(field==='station')r.postalSend.context.server=2;
    req.resolve(r);await settle();assert.equal(e.get('.postal-status').getAttribute('role'),'alert');
    assert.equal(e.button('再写一张'),undefined);
    if(field!=='station'){e.button('核对原单').click();await settle();}
  }
  e.button('返回修改').click();e.button('给老师').click();e.button('预览感恩卡').click();
  e.button('确认寄出').click();await settle();
  const last=e.requests.at(-1);assert.notEqual(last.options.body.requestId,first.options.body.requestId);
  e.setScene('book');last.resolve(receipt(last));await settle();assert.equal(e.api.visible,false);
});
test('感恩卡页面 · 从书屋带稿去邮局，途中好友关系改变时清除收件人并保留称呼和正文',async()=>{
  const {e,open,assets,load,write}=cardSetup(true);
  e.setScene('book');let trip;
  e.context.BoxGame.travelTo=(target,opts)=>{assert.equal(target,'mail');trip=opts;e.api.close();return true;};
  await open();e.button('重新打开感恩卡').click();await settle();
  assert.equal(assets.length,3);
  assert.equal(e.button('预览感恩卡'),undefined);
  write('我记得那晚的灯光。');e.button('给父母').click();
  e.button('带感恩卡去邮局').click();assert.equal(trip.beforeCommit(),true);
  e.setScene('mail');trip.onReady();await load([]);
  assert.equal(e.get('.greeting-text').value,'我记得那晚的灯光。');
  assert.equal(e.get('.greeting-select').value,'');assert.equal(e.get('.greeting-salute').textContent,'给父母');
  assert.equal(e.button('预览感恩卡').disabled,true);assert.equal(e.requests.length,2);
  e.button('刷新好友').click();await load();assert.equal(e.get('.greeting-select').value,'');
});
test('感恩卡页面 · 收件箱看称呼、读回执与撤回，纯文字不能当作卡面',async()=>{
  const {e}=cardSetup(),letter=e.letter(1,{text:'写给老师的一句话',greeting:'teacher'});
  await e.inbox([letter,e.letter(2,{text:'【感恩卡】给老师'})]);
  assert.match(e.get('.postal-letter-preview').textContent,/感恩卡/);
  e.button('阅读信件 '+id(1)).click();await settle();
  e.requests.at(-1).resolve(e.common({letter}));await settle();
  assert.equal(e.get('.greeting-salute').textContent,'给老师');
  const read=e.requests.at(-1);checkRequest(read,'POST','/api/postal/read');
  read.resolve(e.common({letter:{...letter,readAt:NOW},changed:true}));await settle();
  assert.equal(e.get('.greeting-words').textContent,letter.text);
  e.api.onRealtime({type:'moderation-retracted',channel:'postal',account:e.profile.account,context:{id:letter.id,peer:'7654321'}});
  await settle();e.requests.at(-1).resolve(e.common({letter:{...letter,readAt:NOW}}));await settle();
  assert.equal(e.get('.greeting-salute'),null);assert.equal(e.get('.postal-letter-text').textContent,'[内容已撤回]');
});
test('感恩卡页面 · 撤回消息先于投递回执到达时只留下原草稿，旧卡和状态不能恢复',async()=>{
  for(const realtime of [true,false]){
    const {e,open,write,receipt}=cardSetup();await open();write('需要修改的祝福。');
    e.button('预览感恩卡').click();e.button('确认寄出').click();await settle();
    const req=e.requests.at(-1),r=receipt(req,{replayed:!realtime});
    if(realtime)e.api.onRealtime({type:'moderation-retracted',channel:'postal',account:e.profile.account,
      context:{id:r.letter.id,peer:r.letter.recipient.account}});
    else r.letter.text='[内容已撤回]';
    req.resolve(r);await settle();
    assert.match(e.get('.postal-status').textContent,/已被撤回/);assert.equal(e.get('.greeting-text').value,'需要修改的祝福。');
    assert.equal(e.button('再写一张'),undefined);
    write('重新写一句谢谢。');e.button('预览感恩卡').click();e.button('确认寄出').click();await settle();
    assert.notEqual(e.requests.at(-1).options.body.requestId,req.options.body.requestId);
  }
});

function printer(){
  const fixture=cardSetup(),{e}=fixture;
  const requests=[],jobs=[],saves=[],images=[],delays=[],gone=[];
  const create=e.document.createElement;
  e.document.createElement=tag=>{
    const el=create(tag);
    if(tag==='canvas'){
      const ink={calls:[],save(){},restore(){},translate(){},rotate(){},beginPath(){},arc(){},stroke(){},
        lineTo(){},moveTo(){},strokeRect(){},fillRect(){},setLineDash(){},ellipse(){},fill(){},
        drawImage(img){this.calls.push(img.src);},fillText(s){this.calls.push(s);},
        measureText(s){return {width:Array.from(s).length*parseInt(this.font,10)};}};
      el.getContext=()=>ink;el.toBlob=(accept,type)=>jobs.push({accept,type,ink});el.ink=ink;
    }
    if(tag==='img')images.push(el);
    if(tag==='a')el.click=()=>saves.push([el.download,el.href]);
    return el;
  };
  e.context.URL={createObjectURL:data=>{requests.push(data);return 'blob:local-image';},revokeObjectURL:u=>gone.push(u)};
  e.context.setTimeout=fn=>delays.push(fn);
  const load=async(count=3)=>{
    assert.equal(images.length,count);
    for(const img of images.splice(0))img.onload();
    await settle();
  };
  return {...fixture,loadImages:load,images,jobs,saves,requests,delays,gone};
}
test('生活送祝福 · 空好友名单也能制作花生星球明信片，不传文字、好友或投递资料',async()=>{
  const {e,write,load,loadImages,jobs,saves,requests,delays,gone}=printer();
  e.setScene('book');e.api.open('greeting');await load([]);
  e.button('生活送祝福').click();assert.match(e.get('.postal-status').textContent,/先写/);
  e.button('给老师').click();write('谢谢您。\n还记得那棵树吗？','');
  e.button('生活送祝福').click();assert.equal(e.button('保存明信片').disabled,true);
  await loadImages();
  const paper=e.get('.greeting-proof');
  assert.deepEqual([paper.width,paper.height],[1800,1200]);
  const words=paper.ink.calls;
  assert.ok(words.includes('给老师')&&words.includes('谢谢您。')&&words.includes('还记得那棵树吗？'));
  assert.deepEqual(words.slice(0,3),['/map/peanutplanet.jpg','canvas/summer/spinach.svg','map/npc/restored/park-snack.svg']);
  assert.doesNotMatch(words.join(''),/1234567|真实寄信人|7654321/);
  const save=e.button('保存明信片');save.click();save.click();assert.equal(jobs.length,1);
  const {accept,type}=jobs.shift();assert.equal(type,'image/png');accept({type,size:360});
  assert.deepEqual(saves,[['感恩月-给老师.png','blob:local-image']]);assert.equal(requests.length,1);
  assert.match(e.get('.greeting-note').textContent,/交给浏览器/);
  assert.deepEqual(gone,[]);delays.shift()();assert.deepEqual(gone,['blob:local-image']);
  e.button('换称呼插画').click();await loadImages(1);
  const next=e.get('.greeting-proof');
  assert.ok(next.ink.calls.includes('窗前的书'));assert.notEqual(paper,next);
  e.button('回去写卡').click();assert.equal(e.get('.greeting-text').value,'谢谢您。\n还记得那棵树吗？');
  assert.equal(e.requests.length,1);
});
test('生活送祝福 · 满行换行无丢字，过多段落不输出残片，卡面和编码失败均可重试',async()=>{
  const {e,write,open,loadImages,images,jobs,saves}=printer();
  await open();write('叶\n'.repeat(30));e.button('生活送祝福').click();await loadImages();
  assert.match(e.get('.greeting-note').textContent,/减少换行/);assert.equal(e.button('保存明信片').hidden,true);
  e.button('回去写卡').click();const content='秋天🍁'.repeat(40);write(content);e.button('生活送祝福').click();
  images.splice(0)[0].onerror();await settle();
  assert.equal(e.button('重新排版').hidden,false);e.button('重新排版').click();await loadImages();
  const rows=e.get('.greeting-proof').ink.calls.filter(s=>/^[秋天🍁]+$/u.test(s));
  assert.equal(rows.join(''),content);assert.ok(rows.length>5);
  const save=e.button('保存明信片');save.click();jobs.shift().accept(null);
  assert.match(e.get('.greeting-note').textContent,/重新保存/);assert.equal(save.disabled,false);
  save.click();jobs.shift().accept({type:'text/plain',size:10});
  assert.equal(saves.length,0);e.button('回去写卡').click();
  assert.equal(e.get('.greeting-text').value,content);assert.equal(e.get('.greeting-select').value,'7654321');
});
test('生活送祝福 · 切换卡面、换站、离场、关窗或关闭会话后不下载旧图',async()=>{
  for(const kind of ['switch','station','scene','close','logout','retire']){
    const {e,open,write,loadImages,jobs,saves,requests}=printer();
    await open();write('给你的一句话');e.button('生活送祝福').click();await loadImages();
    e.button('保存明信片').click();
    if(kind==='switch')e.button('换称呼插画').click();
    if(kind==='station')e.update({...e.profile,server:20});
    if(kind==='scene')e.setScene('book');
    if(kind==='close')e.api.close();
    if(kind==='logout')e.emit('box:logout');
    if(kind==='retire')e.button('回去写卡').click();
    jobs.shift().accept({type:'image/png',size:30});
    assert.equal(saves.length,0);assert.equal(requests.length,0);
  }
});
test('生活送祝福 · 制卡返回后确认原来的投递单，保存图片不重寄',async()=>{
  const {e,open,write,loadImages,jobs}=printer();
  await open();write();e.button('预览感恩卡').click();e.button('确认寄出').click();await settle();
  const req=e.requests.at(-1);req.reject(Error('回信中断'));await settle();
  e.button('返回修改').click();e.button('生活送祝福').click();await loadImages();
  e.button('保存明信片').click();jobs.shift().accept({type:'image/png',size:60});
  e.button('回去写卡').click();assert.equal(e.requests.length,2);
  e.button('预览感恩卡').click();e.button('核对原单').click();await settle();
  assert.deepEqual(e.requests.at(-1).options.body,req.options.body);
});
test('生活送祝福 · 中文引号与句号换行，组合表情、空行和全段正文保持一致',async()=>{
  const {e,open,write,loadImages}=printer();await open();
  const content='秋'.repeat(14)+'。风起了。\n\n'+'风'.repeat(13)+'「树叶」🍁\n'+'纸'.repeat(12)+'👨‍👩‍👧‍👦一起去看花。';
  write(content);e.button('生活送祝福').click();await loadImages();
  const draws=e.get('.greeting-proof').ink.calls,lines=draws.slice(draws.indexOf('十一月')+1);
  assert.equal(lines.join(''),content.replaceAll('\n',''));
  assert.ok(lines.includes(''));assert.ok(lines.some(s=>s.includes('👨‍👩‍👧‍👦')));
  for(const row of lines)assert.doesNotMatch(row,/^。|「$/);
});

const relayOpen=Date.UTC(2026,10,27,8);
function relaySheet(data={},serverTime=relayOpen){
  return {serverTime,relay:{year:2026,from:Date.UTC(2026,10,21,16),until:Date.UTC(2026,10,28,16),
    account:'1234567',server:1,opens:relayOpen,closes:relayOpen+600000,count:3,
    held:false,listed:false,room:true,ready:true,ticket:'a'.repeat(32),receipt:null,...data}};
}
const relayResult=(requestId,replayed=true)=>({
  ...relaySheet({held:true,ready:false,ticket:null,receipt:{id:'70000000-0000-4000-8000-000000000004',
    itemId:'10067',name:'感恩帽',year:2026,server:1,claimedAt:relayOpen,requestId}}),
  replayed,profile:{account:'1234567',coins:999998}
});
async function startRelay(env,sheet=relaySheet()){
  await env.compose();env.button('感恩接力').click();
  const request=env.requests.at(-1);
  checkRequest(request,'GET','/api/postal/relay');
  if(sheet){request.resolve(sheet);await settle();}
  return request;
}

test('感恩接力仅在邮局查阅，集戳可跳回原感恩卡，寄信前不提交领取',async()=>{
  const e=setup();e.setScene('station1');await e.compose();
  assert.equal(e.button('感恩接力'),undefined);e.setScene('mail');
  await startRelay(e,relaySheet({count:2,ready:false,ticket:null}));
  assert.equal(e.get('.relay-count').textContent,'2 / 3');
  assert.equal(e.button('领取感恩帽'),undefined);e.button('寄感恩卡').click();
  assert.equal(e.requests.at(-1).url,'/api/postal/catalog');
  e.requests.at(-1).resolve(e.catalog());await settle();
  assert.equal(e.button('送感恩祝福').getAttribute('aria-pressed'),'true');
  assert.equal(e.requests.filter(r=>r.options.method==='POST').length,0);
});

test('感恩接力先确认可撤销，过期按钮与双击不加单，已领只刷新资料',async()=>{
  const e=setup();let refreshed=0;e.context.BoxAPI.refresh=async()=>{refreshed++;};
  await startRelay(e);e.button('领取感恩帽').click();
  const old=e.button('确认领帽');e.button('先不领').click();old.click();
  assert.equal(e.requests.length,2);e.button('领取感恩帽').click();
  const claim=e.button('确认领帽');claim.click();claim.click();
  assert.equal(e.requests.length,3);const q=e.requests.at(-1),body=q.options.body;
  checkRequest(q,'POST','/api/postal/relay/action');
  assert.deepEqual({...body},{action:'claim',owner:'1234567',year:2026,server:1,ticket:'a'.repeat(32),confirmed:true,requestId:body.requestId});
  q.resolve(relayResult(body.requestId,false));await settle();
  assert.equal(refreshed,1);assert.equal(e.profile.coins,2718);
  assert.match(e.get('.relay-result').textContent,/已领取/);assert.equal(e.button('领取感恩帽'),undefined);
});

test('感恩接力断线单在重开后只查原单，回执身份错误不写账号或背包',async()=>{
  const e=setup(),store=new Map();
  e.context.sessionStorage={setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k),removeItem:k=>store.delete(k)};
  await startRelay(e);e.button('领取感恩帽').click();e.button('确认领帽').click();
  const first=e.requests.at(-1),requestId=first.options.body.requestId;
  assert.deepEqual([...store.values()],[requestId]);e.api.close();assert.equal(first.options.signal.aborted,true);
  first.resolve(relayResult(requestId,false));await settle();assert.equal(e.api.visible,false);
  await e.compose();e.button('感恩接力').click();const check=e.requests.at(-1);
  assert.deepEqual({...check.options.body},{action:'check',owner:'1234567',requestId});
  check.resolve(relayResult('10000000-0000-4000-8000-000000000088'));await settle();
  assert.equal(store.size,1);assert.equal(e.button('领取感恩帽'),undefined);
  e.button('核对原单').click();e.requests.at(-1).resolve(relayResult(requestId));await settle();
  assert.equal(store.size,0);assert.match(e.get('.postal-status').textContent,/原单已核对/);
  assert.equal(e.profile.coins,2718);
});

test('感恩接力在路上换号、换站或切场景，旧进度和即将领取的按钮失效',async()=>{
  for(const swap of [e=>e.update({...e.profile,account:'2345678'}),e=>e.update({...e.profile,server:2}),e=>e.setScene('station1')]){
    const e=setup(),q=await startRelay(e,null);swap(e);q.resolve(relaySheet());await settle();
    assert.equal(e.api.visible,false);assert.equal(e.button('领取感恩帽'),undefined);
    const f=setup();await startRelay(f);f.button('领取感恩帽').click();const claim=f.button('确认领帽');
    swap(f);claim.click();assert.equal(f.requests.length,2);
  }
});

test('感恩接力核对时间和身份，提前、截止、其他账号、进度不符均不出现可领按钮',async()=>{
  for(const sheet of [relaySheet({},relayOpen-1),relaySheet({},relayOpen+600000),
    relaySheet({count:2}),relaySheet({account:'0000000'}),relaySheet({year:2027}),relaySheet({listed:true}),relaySheet({room:false})]){
    const e=setup();await startRelay(e,sheet);
    assert.equal(e.button('领取感恩帽'),undefined);assert.equal(e.get('.postal-status').getAttribute('role'),'alert');
  }
});

test('感恩接力收到撤回时作废确认，单号确实未提交时重读进度，不自动发奖',async()=>{
  const e=setup();await startRelay(e);e.button('领取感恩帽').click();
  const old=e.button('确认领帽');
  assert.equal(e.api.onRealtime({type:'moderation-retracted',account:e.profile.account,channel:'postal',context:{id:id(99),peer:'7654321'}}),true);
  old.click();assert.equal(e.requests.length,2);assert.equal(e.button('确认领帽'),undefined);
  e.button('重读接力卡').click();e.requests.at(-1).resolve(relaySheet());await settle();
  e.button('领取感恩帽').click();e.button('确认领帽').click();
  e.requests.at(-1).reject(new Error('offline'));await settle();
  e.button('核对原单').click();e.requests.at(-1).reject(Object.assign(new Error('无此单'),{code:'THANKS_RELAY_MISSING'}));await settle();
  e.button('重读接力卡').click();checkRequest(e.requests.at(-1),'GET','/api/postal/relay');
  e.requests.at(-1).resolve(relaySheet({count:2,ready:false,ticket:null}));await settle();
  assert.equal(e.button('领取感恩帽'),undefined);assert.equal(e.requests.filter(q=>q.options.body?.action==='claim').length,1);
});
