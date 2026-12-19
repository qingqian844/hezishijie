const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-library.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function setup(){
 const descend=node=>node.children.flatMap(child=>[child,...descend(child)]);
 const matches=(node,s)=>s.startsWith('.')?node.className.split(/\s+/).includes(s.slice(1)):s.startsWith('#')?node.id===s.slice(1):s==='button:not(:disabled)'?node.tagName==='button'&&!node.disabled:node.tagName===s;
 class Element{
  constructor(tag){this.tagName=tag;this.className='';this.children=[];this.parent=null;this.isConnected=false;this.attributes={};this.events={};this.disabled=false;this._text='';}
  connect(v){this.isConnected=v;this.children.forEach(n=>n.connect(v));}
  append(...nodes){for(const n of nodes){n.parent=this;n.connect(this.isConnected);this.children.push(n);}}
  replaceChildren(...nodes){this.children.forEach(n=>{n.connect(false);n.parent=null;});this.children=[];this._text='';this.append(...nodes);}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;this.connect(false);}
  get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}set textContent(v){this.replaceChildren();this._text=String(v);}
  setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k]??null;}
  addEventListener(name,fn){(this.events[name]??=[]).push(fn);}focus(){document.activeElement=this;}
  querySelectorAll(s){return descend(this).filter(n=>matches(n,s));}querySelector(s){return this.querySelectorAll(s)[0]||null;}
  fire(name,extra={}){for(const fn of this.events[name]||[])fn({key:'',preventDefault(){},stopPropagation(){},...extra});}click(){if(!this.disabled)this.fire('click');}
 }
 const body=new Element('body');body.connect(true);const opener=new Element('button');body.append(opener);const document={body,activeElement:opener,createElement:t=>new Element(t),querySelector:s=>body.querySelector(s)};
 let profile={account:'test-account-one',revision:1,coins:200,inventory:{caps:[]},outfit:{hat:'default'}},stops=0;
 const listeners=new Map(),requests=[];const context={document,console,addEventListener:(n,fn)=>{if(!listeners.has(n))listeners.set(n,new Set());listeners.get(n).add(fn);},removeEventListener:(n,fn)=>listeners.get(n)?.delete(fn),localStorage:{getItem(){throw Error('No client authority');},setItem(){throw Error('No client authority');}}};context.window=context;
 function emit(n,detail){for(const fn of listeners.get(n)||[])fn({detail});}
 function adopt(value){profile=value;emit('box:profile',value);}
 const claim=()=>new Promise((resolve,reject)=>requests.push({resolve,reject}));
 vm.runInNewContext(source,context);const api=context.BoxLibrary;api.init({getProfile:()=>profile,claimBaozi:claim,stopMovement:()=>stops++});
 function end(id=api.books[0].id){api.open();api.read(id);for(let i=0;i<7;i++)api.turn(1);}
 return {api,context,document,listeners,requests,opener,adopt,emit,end,claim,get profile(){return profile;},get stops(){return stops;},get:s=>body.querySelector(s),all:s=>body.querySelectorAll(s),button:label=>body.querySelectorAll('button').find(n=>n.getAttribute('aria-label')===label),async accept(index=0,id='baozi'){adopt({...profile,revision:profile.revision+1,inventory:{...profile.inventory,caps:[[id,'包子帽',0,'Infinity']]}});requests[index].resolve({profile});await settle();}};
}
test('two shelf pages and all seven original stories are usable without automatic requests or mutations',()=>{
 const x=setup(),before=JSON.stringify(x.profile);x.api.open();assert.equal(x.stops,1);assert.equal(x.all('.library-book-entry').length,1);assert.equal(x.api.shelfPage,1);assert.equal(x.api.turnShelf(-1),false);x.button('下一页书架').click();assert.equal(x.api.shelfPage,2);assert.equal(x.all('.library-book-entry').length,3);assert.equal(x.api.turnShelf(1),false);
 for(const book of x.api.books){assert.equal(x.api.read(book.id),true);assert.match(x.get('.library-panel').textContent,/原创短篇/);assert.equal(x.all('.library-paper').length,2);assert.equal(x.api.turn(-1),false);for(let n=1;n<=7;n++){assert.equal(x.api.turn(1),true);assert.equal(x.api.spread,n);}assert.equal(x.api.turn(1),false);assert.deepEqual(x.all('.library-folio').map(n=>n.textContent),['14','15']);assert.ok(x.button('免费领取包子帽'));}
 assert.equal(x.requests.length,0);assert.equal(JSON.stringify(x.profile),before);assert.equal(x.api.read('invented'),false);
});
test('reward is gated to an explicit final-page click and repeated clicks share one request',async()=>{
 const x=setup();x.api.open();assert.equal(await x.api.claimHat(),false);x.api.read(x.api.books[0].id);assert.equal(await x.api.claimHat(),false);assert.equal(x.requests.length,0);x.end();const promise=x.api.claimHat();assert.equal(x.api.busy,true);assert.equal(await x.api.claimHat(),false);assert.equal(x.requests.length,1);assert.equal(x.get('.library-success'),null);await x.accept();assert.equal(await promise,true);assert.ok(x.get('.library-success'));assert.match(x.get('.library-success').textContent,/获得包子帽，已放入背包中/);assert.equal(x.profile.coins,200);assert.equal(x.api.ownsHat(),true);x.button('确定').click();assert.ok(x.button('已拥有包子帽').disabled);assert.equal(await x.api.claimHat(),false);assert.equal(x.requests.length,1);
});
test('failed claims retain the same last spread and are safely retryable; server errors are literal text',async()=>{
 const x=setup();x.end();const a=x.api.claimHat();x.requests[0].reject(Error('<img src=x onerror=bad()>'));assert.equal(await a,false);assert.equal(x.api.spread,7);assert.equal(x.get('.library-success'),null);assert.equal(x.get('.library-notice').textContent,'<img src=x onerror=bad()>');assert.equal(x.get('.library-notice').children.length,0);assert.equal(x.profile.inventory.caps.length,0);const b=x.api.claimHat();await x.accept(1,'10180');assert.equal(await b,true);assert.equal(x.requests.length,2);
});
test('an unaccepted result profile does not display fake success or write inventory',async()=>{
 const x=setup();x.end();const a=x.api.claimHat();x.requests[0].resolve({profile:{...x.profile,inventory:{caps:[['baozi','包子帽']]}}});assert.equal(await a,false);assert.equal(x.get('.library-success'),null);assert.equal(x.profile.inventory.caps.length,0);assert.match(x.get('.library-notice').textContent,/尚未确认/);
});
test('a callback acknowledging someone else never claims success even when current inventory refreshes',async()=>{
 const x=setup();x.end();const a=x.api.claimHat();x.adopt({...x.profile,inventory:{caps:[['baozi','包子帽']]}});x.requests[0].resolve({profile:{account:'someone-else'}});assert.equal(await a,false);assert.equal(x.get('.library-success'),null);
});
test('existing native and compatibility hat aliases are all recognized without requesting a duplicate gift',async()=>{
 for(const patch of [{inventory:{caps:[['10180','原帽']]}},{inventory:{caps:[['baozi','包子帽']]}},{inventory:{caps:[['legacy-id','包子帽']]}},{inventory:{caps:[{id:'10180',name:'原帽'}]}},{cap:'包子帽'},{cap:{id:'10180'}},{hat:'baozi'},{outfit:{hat:'10180'}}]){const x=setup();x.adopt({...x.profile,...patch});x.end();assert.equal(x.api.ownsHat(),true);assert.ok(x.button('已拥有包子帽').disabled);assert.equal(await x.api.claimHat(),false);assert.equal(x.requests.length,0);}
});
test('closing, scene changes and pagehide invalidate late receipts without reopening or flashing success',async()=>{
 for(const exit of [x=>x.api.close(),x=>x.emit('box:scenechanged',{id:'coffee'}),x=>x.emit('pagehide')]){const x=setup();x.end();const a=x.api.claimHat();exit(x);assert.equal(x.api.visible,false);await x.accept();assert.equal(await a,false);assert.equal(x.get('#libraryLayer'),null);assert.equal(x.document.activeElement,x.opener);}
});
test('new account never sees an old claim, while its own claim can run independently',async()=>{
 const x=setup();x.end();const old=x.api.claimHat();x.adopt({account:'test-account-two',revision:1,coins:5,inventory:{caps:[]}});assert.equal(x.api.visible,false);x.end();assert.equal(x.api.busy,false);const next=x.api.claimHat();x.requests[0].resolve({profile:{account:'test-account-one',inventory:{caps:[['baozi','包子帽']]}}});assert.equal(await old,false);assert.equal(x.api.busy,true);assert.equal(x.get('.library-success'),null);await x.accept(1);assert.equal(await next,true);assert.equal(x.profile.account,'test-account-two');
});
test('navigating away during a claim suppresses its old dialog and releases controls after completion',async()=>{
 const x=setup();x.end();const a=x.api.claimHat();x.api.turn(-1);assert.equal(x.api.spread,6);await x.accept();assert.equal(await a,false);assert.equal(x.get('.library-success'),null);assert.equal(x.api.busy,false);x.api.turn(1);assert.ok(x.button('已拥有包子帽').disabled);
});
test('keyboard navigation, focus trap, event isolation and destroy/init listener lifecycle work',()=>{
 const x=setup();x.api.init();assert.equal(x.listeners.get('box:scenechanged').size,1);x.api.open();let stops=0,prevented=0;const key=k=>x.get('.library-layer').fire('keydown',{key:k,stopPropagation(){stops++;},preventDefault(){prevented++;}});key('Tab');assert.equal(x.document.activeElement,x.button('关闭书房阅读'));key('ArrowRight');assert.equal(x.api.shelfPage,2);x.api.read(x.api.books[1].id);key('ArrowRight');assert.equal(x.api.spread,1);key('Escape');assert.equal(x.api.book,'');key('Escape');assert.equal(x.api.visible,false);assert.ok(stops>=5&&prevented>=5);x.api.destroy();assert.equal(x.listeners.get('box:profile').size,0);x.api.init();assert.equal(x.listeners.get('box:profile').size,1);assert.equal(x.api.handleHotspot('no-such-place'),false);assert.equal(x.api.handleHotspot('book-shelf'),true);
});
test('all declared assets exist locally and missing callback or session cannot produce a receipt',async()=>{
 const x=setup();for(const url of Object.values(x.api.assets)){assert.match(url,/^\/legacy\//);assert.ok(fs.existsSync(path.join(__dirname,'../public',url)),url);}x.api.init({claimBaozi:null});x.end();assert.equal(await x.api.claimHat(),false);assert.match(x.get('.library-notice').textContent,/暂时不可用/);x.api.init({claimBaozi:x.claim,getProfile:()=>({inventory:{caps:[]}})});x.end();assert.equal(await x.api.claimHat(),false);assert.match(x.get('.library-notice').textContent,/登录/);assert.equal(x.requests.length,0);
});

// Reading requests use the existing DOM fixture; its account data is adopted
// through the same BoxAPI interface as the game, never through event.detail.
function readingSetup(){
 const x=setup(),reads=[],adoptions=[];x.adopt({...x.profile,account:'7110001',scene:'book',server:1,visitOwner:'7110001'});
 x.context.BoxScenes={current:'book'};x.context.BoxAPI={getProfile:()=>x.profile,adopt:p=>{adoptions.push(p);x.adopt(p);}};
 x.api.init({readBook:body=>new Promise((resolve,reject)=>reads.push({body,resolve,reject,scope:{account:x.profile.account,scene:'book',server:x.profile.server,visitOwner:x.profile.visitOwner||x.profile.account}}))});
 function response(index=0){const request=reads[index],book=JSON.parse(JSON.stringify(x.api.books.find(b=>b.id===request.body.bookId)));return {profile:{...x.profile,...request.scope,revision:x.profile.revision+1},book,libraryRead:{...request.body,contentHash:require('node:crypto').createHash('sha256').update(JSON.stringify(book)).digest('hex'),receiptId:'library-read:'+index,context:{...request.scope}}};}
 return Object.assign(x,{reads,adoptions,response,async acceptRead(index=0,patch){reads[index].resolve(patch||response(index));await settle();},readFirst(){x.api.open();x.button('阅读风铃邮局').click();}});
}

test('real book selection sends one scoped read, while shelf open, page turns, return and existing hat entry stay separate',async()=>{
 const x=readingSetup(),before=JSON.stringify(x.profile);x.api.open();x.api.turnShelf(1);x.api.turnShelf(-1);assert.equal(x.reads.length,0);x.button('阅读风铃邮局').click();assert.equal(x.reads.length,1);assert.deepEqual(Object.keys(x.reads[0].body).sort(),['bookId','nonce','version']);assert.equal(x.reads[0].body.bookId,'wind-post');assert.equal(x.reads[0].body.version,'local-library-book-read-v1');assert.match(x.reads[0].body.nonce,/^[A-Za-z0-9_-]{16,80}$/);assert.equal(JSON.stringify(x.profile),before);assert.equal(x.api.busy,true);assert.equal(x.get('.library-panel').getAttribute('aria-busy'),'true');x.api.read('wind-post');assert.equal(x.reads.length,1);await x.acceptRead();assert.equal(x.api.busy,false);assert.equal(x.adoptions.length,1);assert.equal(x.profile.coins,200);x.api.turn(1);x.api.turn(-1);x.button('返回书架').click();assert.equal(x.reads.length,1);assert.equal(x.requests.length,0);x.api.read('wind-post');await x.acceptRead(1);for(let i=0;i<7;i++)x.api.turn(1);assert.ok(x.button('免费领取包子帽'));assert.equal(x.requests.length,0);
});

test('invalid books and absent or off-scene accounts cannot produce trusted reading requests',()=>{
 const x=readingSetup();x.api.open();assert.equal(x.api.read('made-up'),false);assert.equal(x.reads.length,0);x.context.BoxScenes.current='coffee';x.api.read('wind-post');assert.equal(x.reads.length,0);x.api.close();x.context.BoxScenes.current='book';x.adopt({...x.profile,account:'',revision:2});x.api.open();x.api.read('wind-post');assert.equal(x.reads.length,0);assert.equal(x.requests.length,0);
});

test('real DOM NodeLists are iterable but need no includes method to activate a book',()=>{
 const x=readingSetup();x.api.open();const panel=x.get('.library-panel'),query=panel.querySelectorAll.bind(panel);panel.querySelectorAll=s=>{const values=query(s);return {length:values.length,[Symbol.iterator]:values[Symbol.iterator].bind(values)};};x.button('阅读风铃邮局').click();assert.equal(x.reads.length,1);
});

test('same-book repaint, close, return, scene changes and account/server changes invalidate retained old book buttons',()=>{
 for(const alter of [x=>x.emit('box:profile',x.profile),x=>{x.api.close();x.api.open();},x=>{x.api.read('wind-post');x.api.close();x.api.open();},x=>{x.context.BoxScenes.current='coffee';x.emit('box:scenechanged',{id:'coffee'});},x=>x.adopt({...x.profile,account:'7110002',visitOwner:'7110002'}),x=>x.adopt({...x.profile,server:2})]){const x=readingSetup();x.api.open();const old=x.button('阅读风铃邮局');alter(x);const n=x.reads.length;old.fire('click');assert.equal(x.reads.length,n);assert.equal(x.requests.length,0);}
 const x=readingSetup();x.readFirst();x.button('返回书架').click();const retained=x.button('阅读风铃邮局');x.api.turnShelf(1);retained.fire('click');assert.equal(x.reads.length,1);
});

test('reading errors stay literal, retain the real text, and explicit retry reuses the same nonce without duplicate pending clicks',async()=>{
 const x=readingSetup();x.readFirst();const request=x.reads[0],copy=x.get('.library-paper').textContent;x.reads[0].reject(Error('<img src=x onerror=bad()>'));await settle();assert.equal(x.api.busy,false);assert.equal(x.get('.library-paper').textContent,copy);assert.match(x.get('.library-notice').textContent,/^<img src=x onerror=bad\(\)>重试$/);assert.equal(x.get('.library-notice').querySelectorAll('img').length,0);const retry=x.button('重试打开书本');retry.click();retry.fire('click');assert.equal(x.reads.length,2);assert.equal(x.reads[1].body.nonce,request.body.nonce);await x.acceptRead(1);assert.equal(x.get('.library-notice'),null);assert.equal(x.requests.length,0);
});

test('a delayed valid same-room read can adopt an already committed profile after close without resurrecting the panel',async()=>{
 const x=readingSetup();x.readFirst();x.api.close();await x.acceptRead();assert.equal(x.api.visible,false);assert.equal(x.get('#libraryLayer'),null);assert.equal(x.adoptions.length,1);assert.equal(x.document.activeElement,x.opener);assert.equal(x.requests.length,0);
});

test('old reading callbacks never overwrite other accounts, rooms, servers or lower revisions and reject changed book text',async()=>{
 for(const alter of [r=>r.profile.account='7110002',r=>r.profile.server=2,r=>r.profile.scene='coffee',r=>r.profile.revision=0,r=>r.libraryRead.context.account='7110002',r=>r.libraryRead.context.visitOwner='7110002',r=>r.book.paragraphs[0]='伪造的内容',r=>r.libraryRead.version='future',r=>r.libraryRead.nonce='wrong']){const x=readingSetup();x.readFirst();const r=x.response();alter(r);await x.acceptRead(0,r);assert.equal(x.adoptions.length,0);assert.equal(x.profile.account,'7110001');assert.match(x.get('.library-notice').textContent,/尚未确认/);assert.equal(x.api.busy,false);assert.equal(x.requests.length,0);}
});

test('an account round trip and scene/server/owner departures cannot revive or adopt their former read response',async()=>{
 for(const alter of [x=>{x.adopt({...x.profile,account:'7110002',visitOwner:'7110002'});x.adopt({...x.profile,account:'7110001',visitOwner:'7110001'});},x=>{x.context.BoxScenes.current='coffee';x.emit('box:scenechanged',{id:'coffee'});},x=>x.adopt({...x.profile,server:2}),x=>x.adopt({...x.profile,visitOwner:'7110002'})]){const x=readingSetup();x.readFirst();const result=x.response();alter(x);await x.acceptRead(0,result);assert.equal(x.api.visible,false);assert.equal(x.adoptions.length,0);assert.equal(x.get('#libraryLayer'),null);assert.equal(x.requests.length,0);}
});

test('profile event details that BoxAPI has not adopted cannot supply another reader or replace the accepted revision',async()=>{
 const x=readingSetup();x.readFirst();x.emit('box:profile',{account:'7110002',server:2,scene:'coffee',revision:999});assert.equal(x.api.visible,true);assert.equal(x.profile.account,'7110001');await x.acceptRead();assert.equal(x.adoptions.length,1);assert.equal(x.profile.account,'7110001');assert.equal(x.profile.revision,2);
});

test('logout and pagehide release listeners, reject late reads and prevent old nodes or re-init from restoring UI',async()=>{
 for(const event of ['box:logout','pagehide']){const x=readingSetup();x.api.open();const entry=x.button('阅读风铃邮局');entry.click();const result=x.response();x.emit(event);assert.equal(x.listeners.get('box:profile').size,0);assert.equal(x.listeners.get('box:scenechanged').size,0);entry.fire('click');x.api.init({readBook:()=>{throw Error('must not run');}});x.api.open();assert.equal(x.api.handleHotspot('book-shelf'),false);await x.acceptRead(0,result);assert.equal(x.api.visible,false);assert.equal(x.reads.length,1);assert.equal(x.adoptions.length,0);assert.equal(x.requests.length,0);}
});

test('reading keeps focus trap, Escape and pointer isolation without triggering the independent final-page hat claim',async()=>{
 const x=readingSetup();x.readFirst();const layer=x.get('.library-layer');let blocked=0,prevented=0;for(const name of ['pointerdown','pointerup','click','wheel'])layer.fire(name,{stopPropagation(){blocked++;}});layer.fire('keydown',{key:'Tab',stopPropagation(){blocked++;},preventDefault(){prevented++;}});assert.equal(x.document.activeElement,x.button('关闭书房阅读'));for(let i=0;i<7;i++)x.api.turn(1);assert.ok(x.button('免费领取包子帽'));assert.equal(x.requests.length,0);layer.fire('keydown',{key:'Escape',stopPropagation(){blocked++;},preventDefault(){prevented++;}});assert.equal(x.api.book,'');layer.fire('keydown',{key:'Escape',stopPropagation(){blocked++;},preventDefault(){prevented++;}});assert.equal(x.api.visible,false);assert.ok(blocked>=7&&prevented>=3);await x.acceptRead();assert.equal(x.get('#libraryLayer'),null);
 const current=readingSetup();current.readFirst();await current.acceptRead();for(let i=0;i<7;i++)current.api.turn(1);assert.equal(current.button('免费领取包子帽').disabled,false);assert.equal(current.requests.length,0);
});

test('adventure covers are previews, the last spread grants one real hat only after server acceptance',async()=>{
 const x=readingSetup();x.api.open();assert.equal(x.all('.library-stack-title').length,3);
 x.button('下一页书架').click();
 for(const title of ['白毛富人的烦恼','寻找日光水镜','恐龙岛危机']){
   x.button('阅读'+title).click();assert.ok(x.button('翻开'+title));assert.equal(x.api.book,'');
   assert.equal(x.api.turnShelf(-1),false);x.button('返回书架').click();
 }
 assert.equal(x.reads.length,0);x.button('阅读恐龙岛危机').click();x.button('翻开恐龙岛危机').click();
 assert.equal(x.reads[0].body.bookId,'island-signal');
 x.button('阅读给灯塔的回信').click();assert.equal(x.api.spread,5);
 x.button('下一页故事').click();x.button('下一页故事').click();assert.equal(x.button('免费领取包子帽').disabled,true);
 assert.equal(x.reads.length,1);assert.equal(x.requests.length,0);await x.acceptRead();
 assert.equal(x.api.spread,7);assert.equal(x.button('免费领取包子帽').disabled,false);
 const grant=x.api.claimHat();assert.equal(x.get('.library-success'),null);assert.equal(await x.api.claimHat(),false);
 await x.accept();assert.equal(await grant,true);assert.ok(x.get('.library-transfer'));assert.equal(x.requests.length,1);
 x.button('确定').click();assert.ok(x.button('已拥有包子帽').disabled);
 x.button('回到历险记书架').click();assert.equal(x.api.shelfPage,2);assert.equal(x.api.book,'');
});
test('rapid navigation cannot lose a reading failure or start a duplicate receipt',async()=>{
 const x=readingSetup();x.readFirst();x.api.turn(1);x.api.read('wind-post');assert.equal(x.reads.length,1);
 x.reads[0].reject(Error('稍后重试'));await settle();x.api.turn(1);assert.equal(x.api.spread,2);
 x.button('重试打开书本').click();assert.deepEqual(x.reads[1].body,x.reads[0].body);
 await x.acceptRead(1);assert.equal(x.api.busy,false);assert.equal(x.api.spread,2);
});

test('cover and reader keep keyboard navigation scoped after replacing a focused control',()=>{
 const x=setup();x.api.open();x.button('下一页书架').click();
 const b=x.button('阅读恐龙岛危机');b.focus();b.click();
 assert.equal(x.document.activeElement,x.button('翻开恐龙岛危机'));
 const key=key=>x.get('.library-layer').fire('keydown',{key});
 key('ArrowRight');assert.equal(x.document.activeElement,x.get('.library-panel'));
 assert.equal(x.api.book,'island-signal');key('ArrowRight');assert.equal(x.api.spread,1);
 key('Escape');assert.equal(x.api.book,'');assert.equal(x.api.shelfPage,2);
 x.button('阅读寻找日光水镜').click();key('ArrowLeft');assert.ok(x.button('阅读寻找日光水镜'));
});

test('藏在两页书架上的穿越图保留页码，不当成打开故事、不能自动确认阅读或领取包子帽',()=>{
 const x=readingSetup();x.context.location={origin:'http://local'};x.api.open();const old=x.button('打开三国穿越图');
 x.button('下一页书架').click();old.click();assert.equal(x.get('.library-map-frame'),null);
 x.button('打开三国穿越图').click();const chart=x.get('.library-map-frame');
 assert.equal(chart.title,'三国穿越图');assert.equal(chart.src,'canvas/big_img/index.html?v=video-212');
 assert.equal(x.api.turnShelf(-1),false);assert.equal(x.api.read(x.api.books[0].id),false);
 x.adopt({...x.profile,revision:2});assert.equal(x.get('.library-map-frame'),chart);
 chart.contentWindow={};
 const event={source:chart.contentWindow,data:{type:'box-world:return-bookshelf'},origin:x.context.location.origin};
 const dispatch=data=>{for(const fn of x.listeners.get('message'))fn(data);};
 dispatch({...event,source:{}});dispatch({...event,origin:'null'});
 dispatch({...event,data:{type:'box-world-close-game'}});
 assert.equal(x.get('.library-map-frame'),chart);
 dispatch(event);assert.equal(x.api.shelfPage,2);assert.equal(x.get('.library-map-frame'),null);
 assert.equal(x.document.activeElement,x.button('打开三国穿越图'));
 x.button('打开三国穿越图').click();dispatch(event);
 assert.ok(x.get('.library-map-frame'));x.button('合上穿越图').click();
 x.button('上一页书架').click();x.button('打开三国穿越图').click();x.get('.library-layer').fire('keydown',{key:'Escape'});
 assert.equal(x.api.visible,true);assert.equal(x.api.shelfPage,1);
 assert.equal(x.requests.length+x.reads.length+x.adoptions.length,0);assert.equal(x.api.book,'');
 x.button('阅读风铃邮局').click();assert.equal(x.reads.length,1);assert.equal(x.api.openAtlas(),false);
});
test('书屋外、换服后及过期对话不能再展开旧地图',()=>{
 const x=setup();assert.equal(x.api.openAtlas(),false);
 const e=readingSetup();assert.equal(e.api.openAtlas(),true);
 e.adopt({...e.profile,server:2});assert.equal(e.api.visible,false);
 e.context.BoxScenes.current='paintingRoom';assert.equal(e.api.openAtlas(),false);
 e.context.BoxScenes.current='book';e.api.openAtlas();e.emit('box:scenechanged');
 assert.equal(e.api.visible,false);assert.equal(e.reads.length,0);
 e.emit('pagehide');assert.equal(e.api.openAtlas(),false);
});

test('书屋 · 两页书架都能进入不死光年；换人、旧页、旅行未接受不关书架',()=>{
  const x=setup(),targets=[];x.context.BoxScenes={current:'book'};
  x.context.BoxGame={travelTo:id=>{targets.push(id);return targets.length>1;}};
  x.api.open();const prev=x.button('前往不死光年');prev.click();
  assert.ok(x.button('下一页书架'));
  x.api.turnShelf(1);prev.click();assert.deepEqual(targets,['lightyear']);
  const next=x.button('前往不死光年');next.click();next.click();
  assert.deepEqual(targets,['lightyear','lightyear']);assert.equal(x.get('.library-shelf'),null);
  x.api.open();const stale=x.button('前往不死光年');x.adopt({...x.profile,account:'another'});stale.click();
  assert.equal(targets.length,2);assert.equal(x.requests.length,0);
});
