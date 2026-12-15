const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-birth-certificate.js'),'utf8');
const bornAt=Date.parse('2026-10-06T16:01:02Z'),claimedAt=Date.parse('2026-10-08T03:04:05Z');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function assertRequest(request,method,url='/api/citizen/birth'){
  assert.ok(request,'expected an API request');assert.equal(request.url,url);assert.equal(request.options.method,method);assert.equal(request.options.adoptProfile,false);
  const body=request.options.body;assert.ok(body==null||typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).length===0,'birth requests must not supply an owner, profile or grant');
}
function setup(config={}){
  let profile={account:'1234567',name:'真实盒子',coins:2718,revision:4,inventory:{items:[]}},stops=0,panelCloses=0;
  const requests=[],events={},descendants=node=>node.children.flatMap(c=>[c,...descendants(c)]);
  function match(n,s){if(s[0]==='.')return n.className.split(/\s+/).includes(s.slice(1));if(s[0]==='#')return n.id===s.slice(1);if(s==='button:not(:disabled)')return n.tagName==='button'&&!n.disabled;const data=/^\[data-(\w+)="([^"]+)"\]$/.exec(s);if(data)return n.dataset[data[1]]===data[2];return n.tagName===s;}
  class Element{
    constructor(tag){this.tagName=tag;this.className='';this.children=[];this.parentNode=null;this.events={};this.attributes={};this.dataset={};this.style={};this.disabled=false;this.isConnected=false;this._text='';}
    get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}set textContent(v){this._text=String(v);this.replaceChildren();}
    append(...nodes){for(const n of nodes){n.parentNode=this;n.isConnected=true;this.children.push(n);}}replaceChildren(...nodes){for(const n of this.children){n.parentNode=null;n.isConnected=false;}this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.parentNode=null;this.isConnected=false;}
    setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k]??null;}addEventListener(k,fn){(this.events[k]??=[]).push(fn);}focus(){document.activeElement=this;}
    querySelectorAll(s){return descendants(this).filter(n=>s.split(',').some(q=>match(n,q)));}querySelector(s){return this.querySelectorAll(s)[0]||null;}
    emit(type,props={}){for(const fn of this.events[type]||[])fn({target:this,stopPropagation(){},preventDefault(){},...props});}click(){if(!this.disabled)this.emit('click');}
  }
  const body=new Element('body');body.isConnected=true;const map=new Element('div');map.id='mapContainer';body.append(map);
  const document={body,activeElement:body,createElement:tag=>new Element(tag),getElementById:id=>body.querySelector('#'+id),querySelector:s=>body.querySelector(s)};
  const context={document,Date,Intl,console,addEventListener(k,fn){(events[k]??=[]).push(fn);},BoxAPI:{getProfile:()=>profile,request(url,options){return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));}},BoxGame:{closePanels(){panelCloses++;context.BoxBirth.close();},stop(){stops++;}}};context.window=context;vm.runInNewContext(source,context);
  context.BoxBirth.init({profile,...config});
  return {
    api:context.BoxBirth,requests,document,context,get profile(){return profile;},get stops(){return stops;},get panelCloses(){return panelCloses;},
    get:s=>document.querySelector(s),button:label=>body.querySelectorAll('button').find(n=>n.getAttribute('aria-label')===label),
    emit(type,detail){for(const fn of events[type]||[])fn({detail});},update(value){profile=value;this.emit('box:profile',value);},
    response(extra={}){return {birth:{owner:{account:profile.account,name:profile.name},bornAt,timezone:'Asia/Shanghai',timeRule:'local-registration',claimed:false,claimedAt:null,...extra}};},
    async entry(){const opened=this.api.open();await settle();const request=requests.at(-1);assertRequest(request,'GET');request.resolve(this.response());await opened;await settle();assert.ok(this.get('.birth-entry'));return request;},
    async certificate(extra={}){const opened=this.api.openCertificate();await settle();const request=requests.at(-1);assertRequest(request,'GET');request.resolve(this.response(extra));await opened;await settle();return request;}
  };
}

test('the NPC reads the authenticated claim state before offering a first claim and suppresses duplicate opens',async()=>{
  const e=setup(),before=JSON.stringify(e.profile);assert.equal(e.api.handleHotspot('other'),false);assert.equal(e.api.handleHotspot('kela'),true);
  e.api.open();e.api.handleHotspot('kela');await settle();assert.equal(e.api.visible,true);assert.equal(e.requests.length,1);assertRequest(e.requests[0],'GET');
  assert.equal(e.stops,1);assert.equal(e.panelCloses,1);const pendingClaim=e.button('领出生证');assert.ok(!pendingClaim||pendingClaim.disabled,'claim cannot be submitted before the server answers');assert.equal(e.get('.birth-certificate'),null);
  e.requests[0].resolve(e.response());await settle();assert.ok(e.get('.birth-entry'));assert.equal(e.get('.birth-shell').src,'/legacy/UI/birth/entry-shell-v1.png');assert.equal(e.button('领出生证').disabled,false);assert.equal(e.requests.length,1);assert.equal(JSON.stringify(e.profile),before);
});

test('a first claim sends one empty owner-only POST and shows the certificate only after server confirmation',async()=>{
  const e=setup(),before=JSON.stringify(e.profile);await e.entry();const claim=e.button('领出生证');claim.click();claim.click();e.api.open();await settle();
  assert.equal(e.requests.length,2);assertRequest(e.requests[1],'POST','/api/citizen/birth/claim');assert.equal(claim.disabled,true);assert.equal(e.get('.birth-certificate'),null);
  e.requests[1].resolve(e.response({claimed:true,claimedAt}));await settle();assert.equal(e.get('.birth-entry'),null);assert.ok(e.get('.birth-certificate'));
  assert.equal(e.get('[data-field="account"]').textContent,'1234567');assert.equal(e.get('[data-field="name"]').textContent,'真实盒子');assert.equal(e.get('.birth-clock').textContent,'00:01:02');assert.equal(e.requests.length,2);assert.equal(JSON.stringify(e.profile),before);
});

test('an already claimed NPC visit goes straight to the certificate, including after close and reopen',async()=>{
  const e=setup();for(let visit=0;visit<2;visit++){
    const opened=e.api.open();await settle();const request=e.requests.at(-1);assertRequest(request,'GET');request.resolve(e.response({claimed:true,claimedAt}));await opened;await settle();
    assert.equal(e.get('.birth-entry'),null);assert.equal(e.button('领出生证'),undefined);assert.ok(e.get('.birth-certificate'));assert.equal(e.get('.birth-clock').textContent,'00:01:02');e.api.close();assert.equal(e.api.visible,false);
  }assert.equal(e.requests.length,2);assert.equal(e.requests.filter(r=>r.options.method==='POST').length,0);
});

test('the next NPC visit rereads persisted server state after a successful first claim',async()=>{
  const e=setup();await e.entry();e.button('领出生证').click();await settle();e.requests[1].resolve(e.response({claimed:true,claimedAt}));await settle();e.api.close();
  e.api.handleHotspot('kela');await settle();assert.equal(e.requests.length,3);assertRequest(e.requests[2],'GET');e.requests[2].resolve(e.response({claimed:true,claimedAt}));await settle();
  assert.ok(e.get('.birth-certificate'));assert.equal(e.get('.birth-entry'),null);assert.equal(e.requests.filter(r=>r.options.method==='POST').length,1);
});

test('direct certificate inspection remains GET-only and does not implicitly claim an unclaimed certificate',async()=>{
  const e=setup();await e.certificate();assert.ok(e.get('.birth-certificate'));assert.equal(e.get('.birth-entry'),null);assert.equal(e.requests.length,1);assertRequest(e.requests[0],'GET');
  e.api.close();await e.entry();assert.equal(e.requests.length,2);assert.equal(e.button('领出生证').disabled,false);assert.equal(e.requests.filter(r=>r.options.method==='POST').length,0);
});

test('injected readers and claim writers receive no caller-selected identity and preserve the first-claim flow',async()=>{
  let resolveRead,resolveClaim;const readArgs=[],claimArgs=[];
  const e=setup({getRecord(...args){readArgs.push(args);return new Promise(resolve=>resolveRead=resolve);},claimRecord(...args){claimArgs.push(args);return new Promise(resolve=>resolveClaim=resolve);}});
  assert.equal(e.api.open(),true);await settle();assert.equal(readArgs.length,1);assert.equal(readArgs[0].length,0);assert.equal(e.requests.length,0);
  resolveRead(e.response());await settle();e.button('领出生证').click();await settle();assert.equal(claimArgs.length,1);assert.equal(claimArgs[0].length,0);assert.equal(e.get('.birth-certificate'),null);
  resolveClaim(e.response({claimed:true,claimedAt}));await settle();assert.ok(e.get('.birth-certificate'));assert.equal(e.requests.length,0);
});

test('an initial state-read error requires an explicit GET retry and cannot become a first claim',async()=>{
  const e=setup(),opened=e.api.open();await settle();e.requests[0].reject(Error('领取状态读取失败'));await opened;await settle();
  assert.equal(e.get('.birth-status').textContent,'领取状态读取失败');const claim=e.button('领出生证');assert.ok(!claim||claim.disabled);assert.equal(e.get('.birth-certificate'),null);
  const retry=e.button('重新读取');assert.equal(retry.disabled,false);retry.click();retry.click();await settle();assert.equal(e.requests.length,2);assertRequest(e.requests[1],'GET');
  e.requests[1].resolve(e.response());await settle();assert.equal(e.button('领出生证').disabled,false);assert.equal(e.requests.filter(r=>r.options.method==='POST').length,0);
});

test('a failed claim keeps the entry retryable and a deliberate retry remains an empty POST',async()=>{
  const e=setup();await e.entry();e.button('领出生证').click();await settle();e.requests[1].reject(Error('领取失败，请重试'));await settle();
  assert.equal(e.get('.birth-status').textContent,'领取失败，请重试');assert.ok(e.get('.birth-entry'));assert.equal(e.get('.birth-certificate'),null);
  const retry=e.button('领出生证');assert.equal(retry.disabled,false);retry.click();retry.click();await settle();assert.equal(e.requests.length,3);assertRequest(e.requests[2],'POST','/api/citizen/birth/claim');
  e.requests[2].resolve(e.response({claimed:true,claimedAt}));await settle();assert.ok(e.get('.birth-certificate'));assert.equal(e.get('.birth-status').textContent,'');
});

test('a failed state refresh after a failed claim disables claiming until an explicit GET retry succeeds',async()=>{
  const e=setup();await e.entry();e.button('领出生证').click();await settle();e.requests[1].reject(Error('领取失败'));await settle();
  e.button('重新读取').click();await settle();assertRequest(e.requests[2],'GET');e.requests[2].reject(Error('状态刷新失败'));await settle();
  const claim=e.button('领出生证');assert.equal(claim.disabled,true);assert.equal(e.get('.birth-status').textContent,'状态刷新失败');claim.click();await settle();assert.equal(e.requests.length,3);
  const retry=e.button('重新读取');assert.equal(retry.disabled,false);retry.click();await settle();assertRequest(e.requests[3],'GET');e.requests[3].resolve(e.response());await settle();
  assert.equal(e.button('领出生证').disabled,false);e.button('领出生证').click();await settle();assert.equal(e.requests.length,5);assertRequest(e.requests[4],'POST','/api/citizen/birth/claim');
  e.requests[4].resolve(e.response({claimed:true,claimedAt}));await settle();assert.ok(e.get('.birth-certificate'));
});

test('certificate displays authenticated real identity and registration instant in Beijing time, never the reference recording identity',async()=>{
  const e=setup();await e.certificate();assert.equal(e.get('[data-field="account"]').textContent,'1234567');assert.equal(e.get('[data-field="name"]').textContent,'真实盒子');
  assert.equal(e.get('.birth-date').textContent,'2026-10-07');assert.equal(e.get('.birth-clock').textContent,'00:01:02');assert.equal(e.get('.birth-date').dateTime,'2026-10-06T16:01:02.000Z');assert.equal(e.get('[data-field="born"]').title,'北京时间，以账号注册时间为准');assert.equal(e.get('.birth-footer').hidden,true);
  assert.equal(e.get('.birth-wish').textContent,'祝小盒子身体棒棒的，快快长大！');assert.doesNotMatch(e.document.body.textContent,/26099949|闪亮的星星|2015-08-09/);assert.equal(e.profile.coins,2718);assert.deepEqual(e.profile.inventory.items,[]);
});

test('duplicate certificate clicks are suppressed while reading; errors never fabricate a birth date and deliberate retry stays GET',async()=>{
  const e=setup(),opened=e.api.openCertificate();void e.api.openCertificate();await settle();assert.equal(e.requests.length,1);assert.equal(e.button('重新读取').disabled,true);e.requests[0].reject(Error('读取失败'));await opened;
  assert.equal(e.get('[data-field="born"]').textContent,'—');assert.equal(e.get('.birth-status').textContent,'读取失败');const retry=e.button('重新读取');assert.equal(retry.disabled,false);retry.click();retry.click();await settle();assert.equal(e.requests.length,2);assertRequest(e.requests[1],'GET');e.requests[1].resolve(e.response());await settle();assert.equal(e.get('.birth-clock').textContent,'00:01:02');
});

test('invalid identities, registration records and claim states cannot disclose another owner or fabricate a certificate',async()=>{
  for(const bad of [{owner:{account:'7654321',name:'其他盒子'}},{bornAt:'2026-10-06'},{bornAt:-1},{timezone:'UTC'},{timeRule:'unconfirmed-historical-rule'},{claimed:'false'},{claimed:true,claimedAt:null},{claimed:false,claimedAt},{claimed:true,claimedAt:-1}]){
    const e=setup(),p=e.api.openCertificate();await settle();e.requests[0].resolve(e.response(bad));await p;assert.equal(e.get('[data-field="account"]').textContent,'—');assert.equal(e.get('[data-field="born"]').textContent,'—');assert.ok(e.get('.birth-status').textContent);assert.doesNotMatch(e.document.body.textContent,/其他盒子/);
  }
});

test('a claim response must confirm the same owner and claimed state before revealing the certificate',async()=>{
  for(const bad of [{claimed:false,claimedAt:null},{owner:{account:'7654321',name:'其他盒子'},claimed:true,claimedAt}]){
    const e=setup();await e.entry();e.button('领出生证').click();await settle();e.requests[1].resolve(e.response(bad));await settle();assert.ok(e.get('.birth-entry'));assert.equal(e.get('.birth-certificate'),null);assert.ok(e.get('.birth-status').textContent);assert.equal(e.button('领出生证').disabled,false);assert.doesNotMatch(e.document.body.textContent,/其他盒子/);
  }
});

test('close, scene changes, pagehide, logout and account switches discard both late reads and late claims',async()=>{
  const changes=[e=>e.api.close(),e=>e.emit('box:scenechanged',{id:'home'}),e=>e.emit('pagehide'),e=>e.update(null),e=>e.update({...e.profile,account:'7654321',name:'另一盒子'})];
  for(const phase of ['npc-read','certificate-read','claim'])for(const change of changes){
    const e=setup();let pending;if(phase==='claim'){await e.entry();e.button('领出生证').click();await settle();pending=e.requests[1];}else{if(phase==='npc-read')e.api.open();else void e.api.openCertificate();await settle();pending=e.requests[0];}
    const old=e.response({claimed:true,claimedAt}),count=e.requests.length;change(e);assert.equal(e.api.visible,false);pending.resolve(old);await settle();assert.equal(e.get('#birthLayer'),null);assert.equal(e.requests.length,count);
  }
});

test('an old account read cannot replace the certificate loaded for the new account',async()=>{
  const e=setup();e.api.open();await settle();const old=e.response();e.update({...e.profile,account:'7654321',name:'另一盒子'});e.api.open();await settle();
  assert.equal(e.requests.length,2);e.requests[1].resolve(e.response({claimed:true,claimedAt}));await settle();const currentLayer=e.get('#birthLayer');assert.equal(e.get('[data-field="account"]').textContent,'7654321');
  e.requests[0].resolve(old);await settle();assert.equal(e.get('#birthLayer'),currentLayer);assert.equal(e.get('.birth-entry'),null);assert.equal(e.get('[data-field="account"]').textContent,'7654321');assert.equal(e.get('[data-field="name"]').textContent,'另一盒子');
});

test('a late successful claim cannot replace a reopened panel or block its new claim',async()=>{
  const e=setup();await e.entry();e.button('领出生证').click();await settle();const old=e.response({claimed:true,claimedAt});e.api.close();await e.entry();const currentLayer=e.get('#birthLayer');
  e.requests[1].resolve(old);await settle();assert.equal(e.get('#birthLayer'),currentLayer);assert.ok(e.get('.birth-entry'));assert.equal(e.get('.birth-certificate'),null);assert.equal(e.button('领出生证').disabled,false);
  e.button('领出生证').click();await settle();assert.equal(e.requests.length,4);assertRequest(e.requests[3],'POST','/api/citizen/birth/claim');e.requests[3].resolve(e.response({claimed:true,claimedAt}));await settle();assert.ok(e.get('.birth-certificate'));
});

test('nickname changes during reads, claims and certificate viewing remain DOM text without changing birth time',async()=>{
  for(const phase of ['read','claim']){
    const e=setup();let pending;if(phase==='read'){void e.api.openCertificate();await settle();pending=e.requests[0];}else{await e.entry();e.button('领出生证').click();await settle();pending=e.requests[1];}
    const old=e.response({claimed:true,claimedAt});e.update({...e.profile,name:'读取中改名'});pending.resolve(old);await settle();assert.equal(e.get('[data-field="name"]').textContent,'读取中改名');
    const requests=e.requests.length;e.update({...e.profile,name:'<img onerror=alert(1)>'});assert.equal(e.get('[data-field="name"]').textContent,'<img onerror=alert(1)>');assert.equal(e.get('[data-field="name"]').children.length,0);assert.equal(e.get('.birth-clock').textContent,'00:01:02');assert.equal(e.requests.length,requests);
  }
});

test('Escape and focus trap work during a read; closePanels can include BoxBirth.close before mounting',async()=>{
  const e=setup(),p=e.api.openCertificate();await settle();assert.equal(e.api.visible,true);const layer=e.get('#birthLayer');layer.emit('keydown',{key:'Tab',shiftKey:true});assert.equal(e.document.activeElement.getAttribute('aria-label'),'关闭出生证');layer.emit('keydown',{key:'Escape'});assert.equal(e.api.visible,false);e.requests[0].resolve(e.response());await p;assert.equal(e.api.visible,false);assert.equal(e.panelCloses,1);
});

async function kela(e){
 assert.ok(e.api.handleHotspot('kela'));await settle();
 e.requests.at(-1).resolve(e.response({claimed:true,claimedAt}));await settle();
 assert.ok(e.get('.birth-certificate'));
}
function hatReceipt(e){
 return {gift:{id:'kucha',sourceId:'10026',claimedAt},profile:{...e.profile,revision:e.profile.revision+1,
   inventory:{...e.profile.inventory,caps:[['kucha','小裤衩帽',0,'Infinity']]}}};
}
test('Kela: closing the real certificate starts one gift, then the two blue notices show only local data',async()=>{
 const e=setup();e.context.BoxAPI.adopt=p=>e.update(p);
 e.api.handleHotspot('kela');await settle();e.requests[0].resolve(e.response());await settle();
 e.button('领出生证').click();await settle();e.requests[1].resolve(e.response({claimed:true,claimedAt}));await settle();
 const close=e.button('关闭出生证');close.click();close.click();await settle();
 assert.equal(e.requests.length,3);assertRequest(e.requests[2],'POST','/api/citizen/birth/gift');
 assert.equal(e.get('.birth-hat'),null);assert.equal(e.profile.inventory.caps,undefined);
 e.requests[2].resolve(hatReceipt(e));await settle();
 assert.equal(e.get('.birth-shell'),null); // blue note paints its own background over the baked-in button
 assert.ok(e.get('.birth-hat').src.endsWith('/kucha/sw.png'));assert.equal(e.profile.inventory.caps.length,1);
 assert.match(e.get('.birth-note-text').textContent,/小裤衩帽/);
 const first=e.button('知道了');first.click();first.click();assert.equal(e.get('.birth-note-account').textContent,'盒号：1234567');
 e.update({...e.profile,name:'<i>新名字</i>'});assert.equal(e.get('.birth-note-name').textContent,'姓名：<i>新名字</i>');
 assert.equal(e.get('.birth-note-name').children.length,0);
 e.button('知道了').click();assert.equal(e.api.visible,false);await kela(e);
 e.button('关闭出生证').click();assert.equal(e.api.visible,false);assert.equal(e.requests.length,4);
});
test('direct views, scene changes, dismissal, and native hats cannot start a new Kela write',async()=>{
 for(const path of ['direct','scene','escape','native']){
  const e=setup();if(path==='native')e.update({...e.profile,inventory:{caps:[['10026','小裤衩帽',0,'Infinity']]}});
  if(path==='direct')await e.certificate({claimed:true,claimedAt});else await kela(e);
  const old=e.button('关闭出生证');
  if(path==='scene')e.emit('box:scenechanged');else if(path==='escape')e.get('#birthLayer').emit('keydown',{key:'Escape'});
  old.click();await settle();assert.equal(e.api.visible,false);assert.equal(e.requests.length,1);
 }
});
test('birth gift never invents success on refusal, retry or a late foreign receipt',async()=>{
 const e=setup(),adopted=[];e.context.BoxAPI.adopt=p=>adopted.push(p);
 await kela(e);e.button('关闭出生证').click();await settle();e.requests[1].reject(Error('重连后领取'));await settle();
 assert.match(e.get('.birth-status').textContent,/重连/);assert.equal(e.get('.birth-hat'),null);
 e.button('重试领取').click();await settle();assertRequest(e.requests[2],'POST','/api/citizen/birth/gift');
 const foreign=hatReceipt(e);foreign.profile.account='7654321';e.requests[2].resolve(foreign);await settle();
 assert.equal(e.get('.birth-hat'),null);assert.equal(adopted.length,0);assert.match(e.get('.birth-status').textContent,/确认/);
 e.button('重试领取').click();await settle();const ok=hatReceipt(e);e.update({...e.profile,account:'7654321'});
 e.requests[3].resolve(ok);await settle();assert.equal(adopted.length,0);assert.equal(e.api.visible,false);
});

test('closing a pending direct read does not reopen the certificate',async()=>{
 const e=setup(),p=e.api.openCertificate();await settle();e.button('关闭出生证').click();
 assert.equal(e.api.visible,false);e.requests[0].resolve(e.response({claimed:true,claimedAt}));await p;
 assert.equal(e.api.visible,false);assert.equal(e.requests.length,1);
});
