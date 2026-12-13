// Shared-wallet contract tests. The isolated DOM/request harness proves neither
// browser acceptance nor a live exchange. ROOT owns the single red/green runs.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const {dom,clone,settle}=require('./helpers/tower-client-fixture.cjs');
const runtimePath=path.join(__dirname,'../public/legacy/local-box-crystals.js');
const RULES={initialBalance:0,coinsPerCrystal:1000,towerSkipCost:2,singlePlayerOnly:true};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function setup({secureRandomOnly=false,nonceUnavailable=false,profilePatch={}}={}){
 const d=dom(),requests=[],adoptions=[];let nonce=0,saveAccess=0;
 let profile={account:'1234567',server:1,scene:'tower1F',visitOwner:null,visitTeamId:null,revision:8,coins:3000,bankCoins:900,magicCrystals:99999,diamond:99999,...profilePatch};
 const root=new d.Events();
 // Reuse the existing DOM fixture, supplying only standard DOM operations used
 // by the shared modal, including a submit button's normal default action.
 d.Element.prototype.appendChild=function(child){this.append(child);return child;};
 d.Element.prototype.focus=function(){d.document.activeElement=this;};
 d.Element.prototype.dispatchEvent=function(event){return !this.emit(event.type,event).defaultPrevented;};
 d.Element.prototype.closest=function(selector){for(let p=this;p;p=p.parentNode){if(selector[0]==='.'&&p.classList.contains(selector.slice(1)))return p;if(p.tagName===selector.toUpperCase())return p;}return null;};
 const normalClick=d.Element.prototype.click;
 d.Element.prototype.click=function(){if(this.disabled)return;const event=normalClick.call(this);if(event?.defaultPrevented)return event;const form=this.closest('form');if(form&&this.tagName==='BUTTON'&&(this.type||this.getAttribute('type')||'submit')==='submit')form.emit('submit',{submitter:this});return event;};
 d.document.activeElement=d.document.body;
 d.document.dispatchEvent=event=>!d.document.emit(event.type,event).defaultPrevented;
 const api={getProfile:()=>profile,adopt(value){adoptions.push(clone(value));profile=clone(value);root.emit('box:profile',{detail:profile});return profile;},request(url,options={}){
  let resolve,reject;const pending=new Promise((yes,no)=>{resolve=yes;reject=no;});
  const req={url,options,body:options.body===undefined?undefined:clone(options.body),resolve,reject,answered:false};requests.push(req);
  return pending.then(value=>{if(value?.profile&&options.adoptProfile!==false)api.adopt(value.profile);return value;});
 }};
 Object.assign(root,{window:root,parent:root,top:root,document:d.document,console,BoxAPI:api,AbortController,URL,URLSearchParams,CustomEvent:class{constructor(type,options={}){this.type=type;this.detail=options.detail;}},location:{origin:'http://localhost:3210',href:'http://localhost:3210/legacy/game.html',search:''},crypto:nonceUnavailable?{}:secureRandomOnly?{getRandomValues:array=>crypto.randomFillSync(array)}:{randomUUID:()=>('00000000-0000-4000-8000-'+String(++nonce).padStart(12,'0'))},setTimeout,clearTimeout,BoxSave:new Proxy({},{get(){saveAccess++;throw Error('No local wallet authority');},set(){saveAccess++;throw Error('No local wallet authority');}})});
 root.dispatchEvent=event=>!root.emit(event.type,event).defaultPrevented;
 // Missing runtime is a public-contract red, never an ENOENT masquerading as
 // a behavioral failure. All tests explicitly require the exposed module.
 if(fs.existsSync(runtimePath))vm.runInNewContext(fs.readFileSync(runtimePath,'utf8'),root,{filename:'local-box-crystals.js'});
 return {...d,context:root,requests,adoptions,get api(){assert.ok(root.BoxCrystals,'window.BoxCrystals must be mounted before wallet UI can be used');return root.BoxCrystals;},get profile(){return profile;},get saveAccess(){return saveAccess;},get:selector=>d.document.querySelector(selector),ack(req,value){assert.ok(req,'expected a captured request');req.answered=true;req.resolve(clone(value));},reject(req,error){assert.ok(req,'expected a captured request');req.answered=true;req.reject(error);},update(patch){profile={...profile,...patch};root.emit('box:profile',{detail:profile});},emit:(type,detail)=>root.emit(type,{detail})};
}
const reads=e=>e.requests.filter(req=>(req.options.method||'GET')==='GET');
const writes=e=>e.requests.filter(req=>req.options.method==='POST');
const pendingReads=e=>reads(e).filter(req=>!req.answered);
const wallet=(balance=0,revision=0)=>({balance,revision,rules:clone(RULES)});
const packet=(e,balance=0,revision=0,profilePatch={})=>({boxCrystals:wallet(balance,revision),profile:{...clone(e.profile),...profilePatch}});
function acknowledgeReads(e,value){for(const req of pendingReads(e))e.ack(req,value);}
async function ready({balance=0,revision=0,...options}={}){
 const e=setup(options);e.api.open();await settle();
 if(!pendingReads(e).length&&e.api.snapshot===null)e.api.refresh();
 await settle();acknowledgeReads(e,packet(e,balance,revision));await settle();
 assert.equal(e.api.status,'ready');assert.ok(e.get('.bc-modal'),'open must expose the exchange modal');return e;
}
async function submit(e,quantity='1'){
 const input=e.get('.bc-quantity'),button=e.get('.bc-submit');assert.ok(input);assert.ok(button);input.value=quantity;input.emit('input');input.emit('change');button.click();await settle();return writes(e).at(-1);
}
// DTO projected by server/box-crystal-store.mjs exchangeReceipt. A replay's
// current wallet can be newer than this original immutable receipt.
function exchangeAck(e,req,{before=0,quantity=req.body.quantity,balance=before+quantity,revision=1,profilePatch={},replayed=false}={}){
 const value=packet(e,balance,revision,{coins:e.profile.coins-quantity*1000,revision:e.profile.revision+1,...profilePatch});
 value.receipt={id:'7a12316e-9fce-4b66-87a5-ef274e5dca00',requestId:req.body.requestId,kind:'exchange',quantity,coinsPerCrystal:1000,coinsSpent:quantity*1000,crystalsAdded:quantity,balanceBefore:before,balanceAfter:before+quantity,walletRevision:revision,createdAt:100000};
 if(replayed)value.replayed=true;return value;
}
function assertUnchanged(e,profile,balance){assert.deepEqual(e.profile,profile);assert.equal(e.api.snapshot?.balance??null,balance);}

test('wallet starts unknown and captures the exact actor and scene without importing other currencies',()=>{
 const e=setup(),scope=e.api.capture();assert.ok(['unknown','loading'].includes(e.api.status));assert.equal(e.api.snapshot,null);
 for(const [key,value]of Object.entries({account:'1234567',server:1,scene:'tower1F',visitOwner:null,visitTeamId:null}))assert.equal(scope[key],value,key);
 assert.ok(Number.isSafeInteger(scope.generation));assert.equal(writes(e).length,0);assert.equal(e.adoptions.length,0);assert.equal(e.profile.coins,3000);assert.equal(e.profile.magicCrystals,99999);assert.equal(e.saveAccess,0);
});

test('an explicit read disables automatic profile adoption and renders an authoritative zero',async()=>{
 const e=setup();e.api.open();const refresh=e.api.refresh();await settle();const request=pendingReads(e).at(-1);assert.ok(request);assert.equal(request.url,'/api/box-crystals');assert.equal(request.options.adoptProfile,false);assert.equal(e.api.snapshot,null);
 acknowledgeReads(e,packet(e));await refresh;await settle();assert.equal(e.api.status,'ready');assert.equal(e.api.snapshot.balance,0);assert.match(e.get('.bc-balance').textContent,/0/);assert.doesNotMatch(e.get('.bc-balance').textContent,/99999|3000/);assert.equal(e.saveAccess,0);
});

test('a failed first read stays unavailable rather than fabricating zero and offers a read retry',async()=>{
 const e=setup();e.api.open();await settle();if(!pendingReads(e).length)e.api.refresh();await settle();
 for(const req of pendingReads(e))e.reject(req,Error('网络不可用'));await settle();assert.equal(e.api.status,'unavailable');assert.equal(e.api.snapshot,null);assert.ok(e.get('.bc-refresh'));assert.equal(e.get('.bc-submit').disabled,true);assert.doesNotMatch(e.get('.bc-balance').textContent,/^\s*0\s*$/);
 const before=reads(e).length;e.get('.bc-refresh').click();await settle();assert.ok(reads(e).length>before);assert.equal(writes(e).length,0);acknowledgeReads(e,packet(e,2,1));await settle();assert.equal(e.api.snapshot.balance,2);assert.equal(e.api.status,'ready');
});

test('accept validates the wallet and any profile before either authority can change',()=>{
 const invalidWallets=[null,{},wallet(-1,1),wallet(1.5,1),wallet('1',1),wallet(1000000001,1),wallet(1,-1),wallet(1,1.5),wallet(1,'1'),wallet(1,Number.MAX_SAFE_INTEGER+1),{...wallet(1,1),rules:{...RULES,coinsPerCrystal:1}},{...wallet(1,1),rules:{...RULES,towerSkipCost:1}},{...wallet(1,1),rules:{...RULES,singlePlayerOnly:false}}];
 for(const bad of invalidWallets){const e=setup(),before=clone(e.profile);e.api.accept({boxCrystals:bad,profile:{...before,coins:1,revision:9}},e.api.capture());assert.equal(e.api.snapshot,null);assert.deepEqual(e.profile,before);assert.equal(e.adoptions.length,0);}
 for(const patch of [{account:'8888888'},{server:2},{scene:'another-scene'},{coins:-1},{coins:'2900'},{revision:-1}]){const e=setup(),before=clone(e.profile);e.api.accept(packet(e,1,1,patch),e.api.capture());assert.equal(e.api.snapshot,null,JSON.stringify(patch));assert.deepEqual(e.profile,before);assert.equal(e.adoptions.length,0);}
 const e=setup();e.api.accept({boxCrystals:wallet(3,1)},e.api.capture());assert.equal(e.api.snapshot.balance,3,'profile is optional for trusted wallet-only projections');assert.equal(e.adoptions.length,0);
});

test('a safe snapshot resists caller mutation and older wallet revisions cannot overwrite it',()=>{
 const e=setup(),scope=e.api.capture();e.api.accept(packet(e,4,4),scope);assert.equal(e.api.snapshot.balance,4);const snapshot=e.api.snapshot;try{snapshot.balance=999;snapshot.rules.coinsPerCrystal=1;}catch(_){}
 assert.equal(e.api.snapshot.balance,4);assert.equal(e.api.snapshot.rules.coinsPerCrystal,1000);const adopted=e.adoptions.length;e.api.accept(packet(e,3,3,{coins:1,revision:99}),scope);assert.equal(e.api.snapshot.balance,4);assert.equal(e.adoptions.length,adopted,'stale wallet must not smuggle a profile update');
});

test('opening and closing only quote the fixed exchange price and never submit payment',async()=>{
 const e=await ready(),before=clone(e.profile);assert.equal(String(e.get('.bc-quantity').value),'1');assert.match(e.get('.bc-cost').textContent,/1000/);assert.equal(writes(e).length,0);
 e.get('.bc-close').click();assert.equal(e.get('.bc-modal'),null);assert.equal(writes(e).length,0);assert.deepEqual(e.profile,before);
 e.api.open();await settle();e.context.emit('keydown',{key:'Escape'});assert.equal(e.get('.bc-modal'),null);assert.equal(writes(e).length,0);assert.deepEqual(e.profile,before);
});

test('zero, fractional, negative, unsafe and blank quantities cannot create an exchange',async()=>{
 const e=await ready(),before=clone(e.profile);for(const quantity of ['0','-1','1.5','',String(Number.MAX_SAFE_INTEGER),'Infinity','abc'])await submit(e,quantity);
 assert.equal(writes(e).length,0);assert.deepEqual(e.profile,before);assert.equal(e.api.snapshot.balance,0);
});

test('exchange is single flight, includes the fixed server quote, quantity and a canonical nonce, and waits for server authority',async()=>{
 const e=await ready(),before=clone(e.profile),request=await submit(e,'3');assert.ok(request);assert.equal(request.url,'/api/box-crystals/exchange');assert.equal(request.options.adoptProfile,false);assert.deepEqual(Object.keys(request.body).sort(),['coinsPerCrystal','quantity','requestId']);assert.equal(request.body.coinsPerCrystal,1000);assert.equal(request.body.quantity,3);assert.match(request.body.requestId,UUID);
 e.get('.bc-submit').click();e.get('.bc-submit').emit('click');await settle();assert.equal(writes(e).length,1);assertUnchanged(e,before,0);assert.equal(e.get('.bc-submit').disabled,true);assert.equal(e.adoptions.length,1,'only the initial GET profile has been accepted');
 e.ack(request,exchangeAck(e,request));await settle();assert.equal(e.api.snapshot.balance,3);assert.equal(e.profile.coins,0);assert.equal(e.profile.bankCoins,900);assert.equal(e.profile.magicCrystals,99999);assert.equal(e.adoptions.length,2);assert.equal(e.saveAccess,0);
});

test('an unknown exchange keeps the exact nonce and quantity through edit, refresh and retry',async()=>{
 const e=await ready(),before=clone(e.profile),first=await submit(e,'2'),body=clone(first.body);e.reject(first,Error('响应丢失，结果未知'));await settle();assertUnchanged(e,before,0);assert.ok(e.get('.bc-retry'));
 await submit(e,'9');assert.equal(writes(e).length,1,'editing quantity cannot start another payment while a result is unknown');
 e.get('.bc-refresh').click();await settle();acknowledgeReads(e,packet(e));await settle();assert.equal(writes(e).length,1);e.get('.bc-retry').click();e.get('.bc-retry').click();await settle();assert.equal(writes(e).length,2);const retry=writes(e).at(-1);assert.deepEqual(retry.body,body);assert.equal(retry.options.adoptProfile,false);assertUnchanged(e,before,0);
 e.ack(retry,exchangeAck(e,retry,{replayed:true}));await settle();assert.equal(e.profile.coins,1000);assert.equal(e.api.snapshot.balance,2);
});

test('closing and reopening an unknown exchange retains the original request rather than creating another',async()=>{
 const e=await ready(),first=await submit(e,'2'),body=clone(first.body);e.reject(first,Error('结果未知'));await settle();e.api.close();assert.equal(e.get('.bc-modal'),null);e.api.open();await settle();acknowledgeReads(e,packet(e));await settle();assert.ok(e.get('.bc-retry'),'an unresolved payment must remain recoverable after reopening');
 await submit(e,'5');assert.equal(writes(e).length,1);e.get('.bc-retry').click();await settle();assert.equal(writes(e).length,2);assert.deepEqual(writes(e).at(-1).body,body);e.ack(writes(e).at(-1),exchangeAck(e,writes(e).at(-1),{replayed:true}));await settle();assert.equal(e.profile.coins,1000);
});

test('a replay accepts current wallet authority even when the original receipt has an older wallet revision',async()=>{
 const e=await ready(),first=await submit(e,'2');e.reject(first,Error('结果未知'));await settle();e.get('.bc-retry').click();await settle();const retry=writes(e).at(-1),value=exchangeAck(e,retry,{replayed:true});value.boxCrystals=wallet(7,6);value.profile.coins=1000;e.ack(retry,value);await settle();assert.equal(e.api.snapshot.balance,7);assert.equal(e.api.snapshot.revision,6);assert.equal(e.profile.coins,1000);
});

test('missing or mismatched exchange receipts cannot commit a wallet or profile',async()=>{
 for(const mode of ['missing','requestId','quantity','coinsSpent']){const e=await ready(),before=clone(e.profile),req=await submit(e,'2'),value=exchangeAck(e,req);if(mode==='missing')delete value.receipt;else value.receipt[mode]=mode==='requestId'?'00000000-0000-4000-8000-999999999999':999;e.ack(req,value);await settle();assertUnchanged(e,before,0);assert.equal(e.adoptions.length,1,mode);}
});

test('a definite server rejection cannot debit profile or fabricate a new wallet balance',async()=>{
 const e=await ready(),before=clone(e.profile),req=await submit(e,'2'),error=Object.assign(Error('盒币不足'),{status:409,code:'BOX_CRYSTAL_COINS_INSUFFICIENT'});e.reject(req,error);await settle();assertUnchanged(e,before,0);assert.equal(writes(e).length,1);assert.equal(e.adoptions.length,1);
});

test('getRandomValues fallback produces a 36-character UUID v4 and missing secure entropy disables exchange',async()=>{
 const e=await ready({secureRandomOnly:true}),req=await submit(e);assert.ok(req);assert.equal(req.body.requestId.length,36);assert.match(req.body.requestId,UUID);e.ack(req,exchangeAck(e,req));await settle();
 const unavailable=await ready({nonceUnavailable:true}),before=clone(unavailable.profile);await submit(unavailable);assert.equal(writes(unavailable).length,0);assert.deepEqual(unavailable.profile,before);assert.equal(unavailable.api.snapshot.balance,0);
});

test('close and Escape invalidate in-flight exchange acknowledgements and detached controls',async()=>{
 for(const leave of [e=>e.api.close(),e=>e.context.emit('keydown',{key:'Escape'})]){const e=await ready(),before=clone(e.profile),req=await submit(e,'2'),button=e.get('.bc-submit'),adopted=e.adoptions.length;leave(e);assert.equal(e.get('.bc-modal'),null);const snapshot=e.api.snapshot?.balance??null;button.emit('click');e.ack(req,exchangeAck(e,req));await settle();assert.equal(e.get('.bc-modal'),null);assert.equal(e.adoptions.length,adopted);assertUnchanged(e,before,snapshot);assert.equal(writes(e).length,1);}
});

test('account, server, scene, visit, logout and page lifecycle changes reject stale GET and POST responses',async()=>{
 const leave={account:e=>e.update({account:'8888888'}),server:e=>e.update({server:2}),scene:e=>e.update({scene:'towerHall'}),visitOwner:e=>e.update({visitOwner:'8888888'}),visitTeamId:e=>e.update({visitTeamId:'foreign-team'}),sceneEvent:e=>e.emit('box:scenechanged',{id:'towerHall'}),logout:e=>e.emit('box:logout'),pagehide:e=>e.emit('pagehide')};
 for(const [name,depart]of Object.entries(leave)){
  const e=await ready(),scope=e.api.capture(),req=await submit(e,'2'),response=exchangeAck(e,req),button=e.get('.bc-submit');depart(e);const before=clone(e.profile),adopted=e.adoptions.length;assert.equal(e.get('.bc-modal'),null,name);assert.equal(e.api.snapshot,null,name);button.emit('click');e.ack(req,response);e.api.accept(response,scope);await settle();assert.equal(e.get('.bc-modal'),null,name);assert.equal(e.api.snapshot,null,name);assert.deepEqual(e.profile,before,name);assert.equal(e.adoptions.length,adopted,name);assert.equal(writes(e).length,1,name);
  const reader=setup();reader.api.open();await settle();if(!pendingReads(reader).length)reader.api.refresh();await settle();const old=packet(reader,5,5,{coins:1,revision:99});depart(reader);const current=clone(reader.profile),count=reader.adoptions.length;acknowledgeReads(reader,old);await settle();assert.equal(reader.api.snapshot,null,name+' GET');assert.deepEqual(reader.profile,current,name+' GET');assert.equal(reader.adoptions.length,count,name+' GET');assert.equal(reader.get('.bc-modal'),null,name+' GET');
 }
});
