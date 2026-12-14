const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-oath.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const people=[{account:'1001',name:'真实甲',skin:'yellow',cap:'default',slot:0,ready:false},{account:'1002',name:'真实乙',skin:'lightblue',cap:'default',slot:1,ready:false},{account:'1003',name:'真实丙',skin:'pink',cap:'default',slot:2,ready:false}];
const RULES={scene:'ranch',waitMs:30000,protectionMonths:3,token:{id:'12129',name:'割袍断义',price:5000,currency:'coins'},nameMaxLength:12,experienceSharingAvailable:false};
const lobby=(options={})=>({id:'lobby-1',host:{account:'1001',name:'真实甲'},expiresAt:130000,members:structuredClone(people),canInvite:true,canReady:true,canForm:false,...options});
const group=(options={})=>({id:'group-1',lobbyId:'lobby-1',name:'',title:'桃园结义',createdAt:100000,protectedUntil:8035200000,members:structuredClone(people).map(({ready,slot,...person})=>person),canRename:true,canDissolve:false,requiresToken:true,...options});
const oath=(options={})=>({revision:1,rules:structuredClone(RULES),group:null,lobby:null,invitations:[],candidates:[],tokenOwned:0,...options});
function setup(){
  let profile={account:'1001',name:'真实甲',scene:'ranch',coins:15000,revision:1},now=100000,timerId=0;const requests=[],adoptions=[],listeners={},timers=new Map(),intervals=new Map(),ui={stops:0};
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  function matches(node,selector){selector=selector.trim();if(selector[0]==='#')return node.id===selector.slice(1);if(selector[0]==='.')return node.className.split(/\s+/).includes(selector.slice(1));const data=selector.match(/^\[data-([\w-]+)(?:="([^"]*)")?\]$/);if(data){const key=data[1].replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase());return data[2]===undefined?node.dataset[key]!==undefined:node.dataset[key]===data[2];}if(selector==='[id]')return !!node.id;return node.tagName===selector;}
  class Element{
    constructor(tag){this.tagName=tag;this.id='';this.className='';this.children=[];this.parentNode=null;this.attributes={};this.dataset={};this.style={};this.events={};this._text='';this.value='';this.disabled=false;this.hidden=false;this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(value=>!names.includes(value)).join(' ');}};}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
    set textContent(value){this._text=String(value);this.replaceChildren();}
    get isConnected(){let node=this;while(node.parentNode)node=node.parentNode;return node===body;}
    append(...nodes){for(const child of nodes){child.parentNode=this;this.children.push(child);}}
    replaceChildren(...nodes){for(const child of this.children)child.parentNode=null;this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
    setAttribute(key,value){this.attributes[key]=String(value);}
    getAttribute(key){return this.attributes[key]??null;}
    removeAttribute(key){delete this.attributes[key];if(key==='id')this.id='';}
    addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
    querySelectorAll(selector){return descendants(this).filter(child=>selector.split(',').some(part=>matches(child,part)));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    contains(node){return node===this||descendants(this).includes(node);}
    focus(){document.activeElement=this;}
    fire(type,options={}){for(const fn of this.events[type]||[])fn({target:this,preventDefault(){},stopPropagation(){},...options});}
    click(){if(!this.disabled)this.fire('click');}
  }
  const body=new Element('body'),map=new Element('div');map.id='mapContainer';body.append(map);
  const document={body,activeElement:body,querySelector:selector=>body.querySelector(selector),createElement:tag=>new Element(tag),createTextNode:value=>{const el=new Element('#text');el.textContent=value;return el;}};
  function emit(type,detail){for(const fn of listeners[type]||[])fn({detail});}
  const context={document,console,Date,crypto:{randomUUID},performance:{now:()=>now},BoxScenes:{current:'ranch'},BoxGame:{stop(){ui.stops++;}},addEventListener(type,fn){(listeners[type]??=[]).push(fn);},
    setTimeout(fn,delay){timers.set(++timerId,{fn,delay});return timerId;},clearTimeout:id=>timers.delete(id),setInterval(fn,delay){intervals.set(++timerId,{fn,delay});return timerId;},clearInterval:id=>intervals.delete(id),
    BoxAPI:{getProfile:()=>profile,adopt(value){if(value.account===profile.account&&Number.isInteger(value.revision)&&value.revision<profile.revision)return profile;profile=value;adoptions.push(value);emit('box:profile',value);return profile;},request:(url,options={})=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}))}};
  context.window=context;vm.runInNewContext(source,context);
  const e={context,requests,adoptions,timers,intervals,ui,api:context.BoxOath,get:selector=>document.querySelector(selector),get profile(){return profile;},get now(){return now;},emit,
    button(text){return map.querySelectorAll('button').find(row=>row.textContent===text);},aria(label){return map.querySelectorAll('button').find(row=>row.getAttribute('aria-label')===label);},
    data(state=oath(),p=profile){return {profile:structuredClone(p),serverTime:now,oath:structuredClone(state)};},
    async open(state=oath()){this.api.init({profile});const task=this.api.open();requests.at(-1).resolve(this.data(state));await task;return this;},
    async refresh(state,p=profile){const task=this.api.refresh();requests.at(-1).resolve(this.data(state,p));await task;},
    ack(req,state,p={...profile,revision:profile.revision+1},extra={}){const fields=req.options.body;req.resolve({...this.data(state,p),receipt:{id:'receipt-'+requests.indexOf(req),requestId:fields.requestId,action:fields.action,groupId:fields.groupId,lobbyId:fields.lobbyId,invitationId:fields.invitationId},...extra});},
    tick(ms){now+=ms;for(const {fn} of intervals.values())fn();},runTimer(delay){const rows=[...timers].filter(([,entry])=>entry.delay===delay);for(const [id,entry] of rows){timers.delete(id);entry.fn();}},
    scene(id){context.BoxScenes.current=id;emit('box:scenechanged',{id});},setProfile(p){profile=p;emit('box:profile',p);},lastPost(){return requests.filter(row=>row.options.method==='POST').at(-1);}
  };return e;
}

test('empty real state has three-person explanation and create without fabricated players',async()=>{
  const e=await setup().open();assert.equal(e.api.visible,true);assert.equal(e.get('.oath-member'),null);assert.match(e.get('.oath-entry-intro').textContent,/两位真实好友/);assert.match(e.get('.oath-invitations').textContent,/没有收到/);assert.equal(e.ui.stops,1);e.button('召集朋友').click();const req=e.lastPost();assert.equal(req.options.body.action,'create');assert.equal(req.options.adoptProfile,false);assert.equal(e.get('.oath-member'),null);e.ack(req,oath({lobby:lobby({members:[people[0]]})}));await settle();assert.equal(e.get('.oath-members').children.length,3);assert.match(e.get('.oath-members').textContent,/等待朋友加入/);assert.equal(e.get('[data-account="1002"]'),null);
});

test('actual invitation join/decline use invitation IDs and expire by server time',async()=>{
  const e=await setup().open(oath({invitations:[{id:'inv-1',lobbyId:'lobby-1',host:{account:'1002',name:'真实乙'},expiresAt:130000}]}));assert.match(e.get('.oath-invitation').textContent,/真实乙（1002）/);e.button('加入').click();const req=e.lastPost();assert.equal(req.options.body.invitationId,'inv-1');e.ack(req,oath({lobby:lobby({members:[people[1],people[0]],canInvite:false})}));await settle();assert.equal(e.get('.oath-members').querySelectorAll('[data-account]').length,2);assert.equal(e.get('.oath-candidates'),null);
  const declined=await setup().open(oath({invitations:[{id:'expired',host:people[1],expiresAt:99999}]}));assert.equal(declined.button('加入').disabled,true);assert.equal(declined.button('拒绝').disabled,true);assert.equal(declined.requests.length,1);
});

test('waiting shows exactly three real slots, own ready button and passive other status',async()=>{
  const e=await setup().open(oath({lobby:lobby()}));assert.equal(e.get('.oath-members').children.length,3);assert.equal(e.get('.oath-members').querySelectorAll('button').length,1);assert.equal(e.get('#oathReady').textContent,'准备好了');assert.equal(e.get('#oathForm').disabled,true);e.get('#oathReady').click();const req=e.lastPost();assert.deepEqual(Object.keys(req.options.body).sort(),['action','lobbyId','requestId']);assert.equal(req.options.body.action,'ready');assert.equal(e.get('#oathReady').textContent,'准备好了');const members=structuredClone(people);members[0].ready=true;e.ack(req,oath({revision:2,lobby:lobby({members,canReady:false})}));await settle();assert.equal(e.get('#oathReady').textContent,'已确定结义');assert.equal(e.get('#oathReady').disabled,true);assert.equal(e.get('[data-account="1002"]').querySelector('.oath-ready').textContent,'等待确认');
});

test('candidate selector contains only server-provided real eligible accounts',async()=>{
  const e=await setup().open(oath({lobby:lobby({members:[people[0]]}),candidates:[people[1],people[2],people[0]]}));const select=e.get('.oath-candidates');assert.equal(select.querySelectorAll('option').length,3);select.value='1003';select.fire('change');e.button('邀请').click();const req=e.lastPost();assert.equal(req.options.body.recipient,'1003');assert.equal(req.options.body.lobbyId,'lobby-1');assert.equal(e.get('[data-account="1003"]'),null);
});

test('form requires three distinct individually ready members plus canonical canForm',async()=>{
  const ready=structuredClone(people).map(row=>({...row,ready:true}));const e=await setup().open(oath({lobby:lobby({members:ready,canForm:true,host:people[1],canInvite:false,canReady:false})}));assert.equal(e.get('#oathForm').disabled,false);e.get('#oathForm').click();assert.equal(e.lastPost().options.body.action,'form');assert.equal(e.get('.oath-ceremony'),null);assert.equal(e.profile.oath,undefined);
  const other=await setup().open(oath({lobby:lobby({members:ready,canForm:false})}));assert.equal(other.get('#oathForm').disabled,true);
});

test('formation animates only after a matching real receipt and committed three-person group',async()=>{
  const ready=structuredClone(people).map(row=>({...row,ready:true}));const e=await setup().open(oath({lobby:lobby({members:ready,canForm:true})}));e.get('#oathForm').click();const req=e.lastPost(),g=group();const p={...e.profile,revision:2,oath:{groupId:g.id,title:g.title}};e.ack(req,oath({revision:2,group:g}),p,{formation:{receiptId:'receipt-'+e.requests.indexOf(req),groupId:g.id,createdAt:100000}});await settle();assert.equal(e.get('#oathLayer').dataset.mode,'ceremony');assert.equal(e.get('.oath-ceremony-members').children.length,3);assert.match(e.get('.oath-ceremony-members').textContent,/真实甲真实乙真实丙/);assert.equal(e.profile.coins,15000);assert.equal(e.profile.oath.title,'桃园结义');e.runTimer(2100);assert.equal(e.get('.oath-ceremony').dataset.phase,'bowls');e.runTimer(3980);assert.equal(e.get('.oath-ceremony').dataset.phase,'cheer');e.runTimer(5100);assert.equal(e.get('.oath-ceremony').dataset.phase,'swords');e.runTimer(8750);assert.equal(e.get('#oathLayer').dataset.mode,'success');assert.match(e.get('.oath-success-boundary').textContent,/不发分享经验/);assert.equal(e.requests.filter(row=>row.options.method==='POST').length,1);
});

test('other participants see newly committed group from canonical poll, old groups open in detail',async()=>{
  const e=await setup().open(oath({lobby:lobby()}));await e.refresh(oath({revision:2,group:group()}),{...e.profile,revision:2});assert.equal(e.get('#oathLayer').dataset.mode,'ceremony');e.button('查看关系').click();assert.equal(e.get('#oathLayer').dataset.mode,'detail');await e.refresh(oath({revision:2,group:group()}));assert.equal(e.get('#oathLayer').dataset.mode,'detail');const old=await setup().open(oath({group:group()}));assert.equal(old.get('#oathLayer').dataset.mode,'detail');assert.equal(old.get('.oath-detail-members').children.length,3);assert.equal(old.requests.length,1);
});

test('invalid formation receipt cannot adopt title or animate; retry keeps nonce',async()=>{
  const ready=structuredClone(people).map(row=>({...row,ready:true}));const e=await setup().open(oath({lobby:lobby({members:ready,canForm:true})}));e.get('#oathForm').click();const req=e.lastPost();e.ack(req,oath({group:group()}),{...e.profile,revision:2,oath:{title:'fake'}},{formation:{receiptId:'wrong',groupId:'group-1'}});await settle();assert.equal(e.profile.oath,undefined);assert.equal(e.get('.oath-ceremony'),null);assert.match(e.get('#oathStatus').textContent,/有效的结义回执/);e.get('#oathForm').click();assert.equal(e.lastPost().options.body.requestId,req.options.body.requestId);
});

test('server countdown disables ready/form at zero without locally closing or forming',async()=>{
  const ready=structuredClone(people).map(row=>({...row,ready:true}));const e=await setup().open(oath({lobby:lobby({members:ready,canForm:true})}));assert.equal(e.get('#oathCountdown').textContent,'30');e.tick(29000);assert.equal(e.get('#oathCountdown').textContent,'1');e.tick(1000);assert.equal(e.get('#oathCountdown').textContent,'0');assert.equal(e.get('#oathForm').disabled,true);assert.equal(e.get('#oathReady').disabled,true);assert.equal(e.api.visible,true);assert.equal(e.requests.length,1);assert.match(e.get('#oathExpiry').textContent,/核对服务器/);
});

test('network retry retains nonce and no optimistic ready; read started before write is discarded',async()=>{
  const e=await setup().open(oath({lobby:lobby()}));const reading=e.api.refresh(),old=e.requests.at(-1);e.get('#oathReady').click();const req=e.lastPost();req.reject(Error('断线'));await settle();assert.equal(e.get('#oathReady').textContent,'准备好了');e.get('#oathReady').click();const retry=e.lastPost();assert.equal(retry.options.body.requestId,req.options.body.requestId);const members=structuredClone(people);members[0].ready=true;e.ack(retry,oath({revision:2,lobby:lobby({members,canReady:false})}));await settle();old.resolve(e.data(oath({lobby:lobby()}),{...e.profile,revision:1}));await reading;assert.equal(e.get('#oathReady').textContent,'已确定结义');
});

test('read profile/relation revisions refuse stale state and retry only once',async()=>{
  const e=await setup().open(oath({group:group()}));e.setProfile({...e.profile,revision:5,coins:20000});const task=e.api.refresh(),first=e.requests.at(-1);first.resolve(e.data(oath({group:group({title:'old'})}),{...e.profile,revision:2,coins:1}));await settle();const second=e.requests.at(-1);assert.notEqual(second,first);second.resolve(e.data(oath({group:group({title:'older'})}),{...e.profile,revision:3,coins:2}));await task;assert.equal(e.profile.coins,20000);assert.match(e.get('.oath-current-title').textContent,/桃园结义/);assert.match(e.get('#oathStatus').textContent,/正在更新/);assert.equal(e.requests.length,3);
});

test('detail rename reads actual three members, validates Unicode length and waits for server title',async()=>{
  const e=await setup().open(oath({group:group()}));assert.equal(e.get('.oath-detail-member').dataset.account,'1001');e.button('修改').click();const input=e.get('#oathRenameInput');input.value='';e.get('.oath-rename-form').fire('submit');assert.equal(e.lastPost(),undefined);input.value='🌟'.repeat(13);e.get('.oath-rename-form').fire('submit');assert.equal(e.lastPost(),undefined);input.value='我们的小队';input.fire('input');e.get('.oath-rename-form').fire('submit');const req=e.lastPost();assert.equal(req.options.body.name,'我们的小队');assert.equal(req.options.body.groupId,'group-1');assert.equal(e.profile.oath,undefined);e.ack(req,oath({revision:2,group:group({name:'我们的小队',title:'结义-我们的小队'})}),{...e.profile,revision:2,oath:{groupId:'group-1',name:'我们的小队',title:'结义-我们的小队'}});await settle();assert.equal(e.get('#oathLayer').dataset.mode,'detail');assert.match(e.get('.oath-current-title').textContent,/结义-我们的小队/);
});

test('three-calendar-month protection and actual token state drive dissolve confirmation',async()=>{
  const e=await setup().open(oath({group:group({protectedUntil:Date.UTC(2027,0,31)})}));e.button('割袍断义').click();assert.equal(e.get('.oath-dissolve-confirm').disabled,true);assert.match(e.get('.oath-protected-date').textContent,/2027年1月31日/);assert.equal(e.lastPost(),undefined);await e.refresh(oath({revision:2,group:group({canDissolve:true}),tokenOwned:1}));e.get('.oath-dissolve-confirm').click();const req=e.lastPost();assert.equal(req.options.body.useToken,true);assert.equal(req.options.body.groupId,'group-1');assert.match(e.get('.oath-token-owned').textContent,/1/);e.ack(req,oath({revision:3}),{...e.profile,revision:2,oath:null});await settle();assert.equal(e.get('#oathLayer').dataset.mode,'entry');assert.equal(e.get('.oath-detail-members'),null);
});

test('server-unprotected relation dissolves without falsely requiring or spending a token',async()=>{
  const e=await setup().open(oath({group:group({requiresToken:false,canDissolve:true})}));e.button('割袍断义').click();assert.equal(e.get('.oath-dissolve-confirm').disabled,false);e.get('.oath-dissolve-confirm').click();assert.equal(e.lastPost().options.body.useToken,false);assert.equal(e.profile.coins,15000);
});

test('buy token validates 1..99, funds and inventory cap, adopting cost only on real receipt',async()=>{
  const e=await setup().open(oath({group:group()}));e.button('割袍断义').click();e.button('购买割袍断义').click();assert.match(e.get('.oath-token-price').textContent,/5000/);const input=e.get('.oath-token-quantity');for(const value of ['0','100','1.5','NaN']){input.value=value;e.button('购买').click();assert.equal(e.lastPost(),undefined);}input.value='2';input.fire('input');assert.equal(e.get('#oathTokenCost').textContent,'合计：10000 盒币');e.button('购买').click();const req=e.lastPost();assert.equal(req.options.body.quantity,2);assert.equal(e.profile.coins,15000);assert.match(e.get('.oath-token-owned').textContent,/0/);e.ack(req,oath({revision:2,group:group({canDissolve:true}),tokenOwned:2}),{...e.profile,revision:2,coins:5000});await settle();assert.equal(e.profile.coins,5000);assert.match(e.get('.oath-token-owned').textContent,/2/);assert.equal(e.get('#oathLayer').dataset.mode,'token');
});

test('unconfirmed token purchase retries same nonce even after current funds/cap change',async()=>{
  const e=await setup().open(oath({group:group(),tokenOwned:98}));e.button('割袍断义').click();e.button('购买割袍断义').click();e.button('购买').click();const req=e.lastPost();req.reject(Error('连接中断'));await settle();e.setProfile({...e.profile,coins:0,revision:3});await e.refresh(oath({revision:3,group:group(),tokenOwned:99}));assert.equal(e.button('购买').disabled,false);e.button('购买').click();assert.equal(e.lastPost().options.body.requestId,req.options.body.requestId);assert.equal(e.lastPost().options.body.quantity,1);
});

test('close does not leave lobby or dissolve relation and late requests cannot revive UI',async()=>{
  const e=await setup().open(oath({lobby:lobby()}));e.get('#oathReady').click();const req=e.lastPost();e.aria('关闭桃园结义').click();assert.equal(e.api.visible,false);assert.equal(e.timers.size,0);assert.equal(e.intervals.size,0);e.ack(req,oath({group:group()}),{...e.profile,revision:2,oath:{title:'old'}});await settle();assert.equal(e.get('#oathLayer'),null);assert.equal(e.profile.oath,undefined);assert.equal(e.requests.filter(row=>row.options.method==='POST').length,1);
});

test('leave lobby is explicit server operation; unrelated scene/account responses are ignored',async()=>{
  const e=await setup().open(oath({lobby:lobby()}));e.button('退出等待').click();const req=e.lastPost();assert.equal(req.options.body.action,'leaveLobby');assert.ok(e.get('.oath-members'));e.scene('5');e.ack(req,oath({revision:2}));await settle();assert.equal(e.api.visible,false);assert.equal(e.profile.revision,1);assert.equal(await e.api.open(),false);
  const other=await setup().open(oath({lobby:lobby()}));other.get('#oathReady').click();const pending=other.lastPost(),response=other.data(oath({group:group()}));other.setProfile({...other.profile,account:'1009',coins:7,revision:1});pending.resolve(response);await settle();assert.equal(other.profile.account,'1009');assert.equal(other.profile.coins,7);assert.equal(other.api.visible,false);
});

test('malformed group/duplicate members and another account data never adopt profile or enable buttons',async()=>{
  const bad=group({members:[people[0],people[0],people[1]]});const e=await setup().open(oath({group:bad}));assert.equal(e.get('.oath-detail-members'),null);assert.equal(e.adoptions.length,0);assert.match(e.get('#oathStatus').textContent,/成员不完整/);const other=setup();other.api.init({profile:other.profile});const opening=other.api.open();other.requests.at(-1).resolve(other.data(oath({group:group()}),{...other.profile,account:'1003'}));await opening;assert.equal(other.adoptions.length,0);assert.match(other.get('#oathStatus').textContent,/当前账号不匹配/);
});

test('untrusted names and message text use textContent, never interpreted HTML',async()=>{
  const members=structuredClone(people);members[1].name='<img src=x onerror=bad>';const e=await setup().open(oath({group:group({name:'<svg onload=bad>',members})}));assert.match(e.get('.oath-detail-members').textContent,/<img/);assert.match(e.get('.oath-group-name').textContent,/<svg/);assert.equal(e.get('#oathLayer').querySelectorAll('img').length,0);assert.equal(e.get('#oathLayer').querySelectorAll('svg').length,0);e.button('重看拜礼').click();assert.match(e.get('.oath-ceremony-members').textContent,/<img/);assert.equal(e.requests.length,1);
});

test('WS notifications only prompt/refetch own canonical state, with no mutation while hidden',async()=>{
  const e=setup();e.api.init({profile:e.profile});e.emit('box:oath-changed',{account:'other'});assert.equal(e.get('#oathNotice'),null);e.emit('box:oath-changed',{account:'1001'});assert.match(e.get('#oathNotice').textContent,/结义消息/);assert.equal(e.requests.length,0);e.get('#oathNotice').click();e.requests.at(-1).resolve(e.data(oath()));await settle();assert.equal(e.get('#oathNotice'),null);e.emit('box:oath-changed',{account:'1001'});e.runTimer(100);assert.equal(e.requests.at(-1).url,'/api/oaths');e.requests.at(-1).resolve(e.data(oath()));await settle();assert.equal(e.requests.filter(row=>row.options.method==='POST').length,0);e.scene('farm');assert.equal(e.api.visible,false);assert.equal(e.api.onChange({account:'1001'}),false);
});

test('pagehide cancels all ceremony/countdown/poll timers and does not grant rewards',async()=>{
  const e=await setup().open(oath({group:group()}));e.button('重看拜礼').click();assert.ok(e.timers.size>=3);e.emit('pagehide');assert.equal(e.timers.size,0);assert.equal(e.intervals.size,0);assert.equal(e.api.visible,false);assert.equal(e.api.initialized,false);assert.equal(e.requests.length,1);assert.equal(e.profile.coins,15000);
});

test('Escape returns from a subdialog and closes only the current oath panel without writes',async()=>{
  const e=await setup().open(oath({group:group()}));e.button('修改').click();e.get('#oathLayer').fire('keydown',{key:'Escape'});assert.equal(e.get('#oathLayer').dataset.mode,'detail');e.get('#oathLayer').fire('keydown',{key:'Escape'});assert.equal(e.api.visible,false);assert.equal(e.requests.length,1);
});

test('registered art assets have real alpha/opaque contracts and provenance, no video players in runtime',()=>{
  // A clone contains the shipped bitmaps and their digests, not local reference images or prompts.
  const manifest=require('./fixtures/oath-asset-digests.json');
  assert.equal(manifest.length,7);
  for(const row of manifest){
    const data=fs.readFileSync(path.join(__dirname,'..',row.asset));
    assert.equal(require('node:crypto').createHash('sha256').update(data).digest('hex'),row.assetSHA256);
    assert.deepEqual([data.readUInt32BE(16),data.readUInt32BE(20)],row.size);
    assert.match(row.promptSHA256,/^[a-f0-9]{64}$/);
    assert.ok(row.references.length>0&&row.references.every(ref=>/^[a-f0-9]{64}$/.test(ref)));
    assert.equal(row.alpha.max,255);assert.equal(row.alpha.min,row.asset.includes('clouds')?255:0);
  }
  assert.deepEqual(manifest.find(row=>row.asset.includes('actors')).size,[1536,512]);
  assert.doesNotMatch(source,/v\.youku|iframe|innerHTML|claimReward/);
});

test('a WS change invalidates pending reads immediately and queues one refresh after a write',async()=>{
  const e=await setup().open(oath({lobby:lobby()}));const oldTask=e.api.refresh(),old=e.requests.at(-1);e.emit('box:oath-changed',{account:'1001'});old.resolve(e.data(oath({revision:2,group:group()})));await oldTask;assert.equal(e.get('.oath-ceremony'),null);e.runTimer(100);const reread=e.requests.at(-1);reread.resolve(e.data(oath({revision:2,lobby:lobby()})));await settle();e.get('#oathReady').click();const write=e.lastPost();e.emit('box:oath-changed',{account:'1001'});assert.equal(e.requests.at(-1),write);const members=structuredClone(people);members[0].ready=true;e.ack(write,oath({revision:3,lobby:lobby({members,canReady:false})}));await settle();const queued=e.requests.at(-1);assert.notEqual(queued,write);assert.equal(queued.options.method,undefined);queued.resolve(e.data(oath({revision:4,lobby:lobby({members,canReady:false})})));await settle();assert.equal(e.get('#oathReady').textContent,'已确定结义');
});

test('oath state revision prevents stale ready/group data even with an equal profile revision',async()=>{
  const members=structuredClone(people);members[0].ready=true;const e=await setup().open(oath({revision:4,lobby:lobby({members,canReady:false})}));const task=e.api.refresh();e.requests.at(-1).resolve(e.data(oath({revision:2,lobby:lobby()})));await settle();const retry=e.requests.at(-1);retry.resolve(e.data(oath({revision:3,lobby:lobby()})));await task;assert.equal(e.get('#oathReady').textContent,'已确定结义');assert.equal(e.get('#oathForm').disabled,true);assert.match(e.get('#oathStatus').textContent,/正在更新/);
});

test('canonical dissolution during a ceremony removes all actors and pending phases',async()=>{
  const e=await setup().open(oath({group:group()}));e.button('重看拜礼').click();assert.equal(e.get('#oathLayer').dataset.mode,'ceremony');await e.refresh(oath({revision:2}),{...e.profile,revision:2,oath:null});assert.equal(e.get('#oathLayer').dataset.mode,'entry');assert.equal(e.get('.oath-ceremony-member'),null);assert.equal([...e.timers.values()].filter(row=>[2100,3980,5100,8750,17300].includes(row.delay)).length,0);e.runTimer(8750);assert.equal(e.get('.oath-success-title'),null);
});

test('valid but older purchase acknowledgement clears its nonce and rereads canonical funds',async()=>{
  const e=await setup().open(oath({group:group()}));e.button('割袍断义').click();e.button('购买割袍断义').click();e.button('购买').click();const first=e.lastPost();e.setProfile({...e.profile,revision:5,coins:10000});e.ack(first,oath({revision:2,group:group(),tokenOwned:1}),{...e.profile,revision:2,coins:10000});await settle();const read=e.requests.at(-1);assert.equal(read.url,'/api/oaths');read.resolve(e.data(oath({revision:5,group:group(),tokenOwned:1})));await settle();assert.equal(e.profile.revision,5);assert.equal(e.profile.coins,10000);e.button('购买').click();assert.notEqual(e.lastPost().options.body.requestId,first.options.body.requestId);
});

test('canonical polling preserves rename draft and focus without forging title',async()=>{
  const e=await setup().open(oath({group:group()}));e.button('修改').click();const input=e.get('#oathRenameInput');input.value='正在输入';input.fire('input');input.focus();await e.refresh(oath({revision:2,group:group()}));assert.equal(e.get('#oathRenameInput').value,'正在输入');assert.equal(e.context.document.activeElement,e.get('#oathRenameInput'));assert.equal(e.profile.oath,undefined);assert.equal(e.lastPost(),undefined);
});

const gift={id:'gift-1',level:2,earner:'1002',xp:25};
function sharingState({offers=[gift],level=1,revision=1,name='真实乙',groupId='group-1'}={}){
  const members=structuredClone(people).map((p,i)=>({
    ...p,name:i===1?name:p.name,
    guard:i!==0||level?{level:i===0?level:2,avatar:{id:p.account},stamina:60,strength:6,agility:10}:null
  }));
  return oath({revision,rules:{...RULES,experienceSharingAvailable:true,experiencePerLevel:25,maxGuardLevel:26},
    group:group({id:groupId,members,experienceGifts:offers})});
}

test('ranch detail draws enrolled guards, validates offers, and claims only with a matching server receipt',async()=>{
  const e=setup(),draws=[];
  e.context.BoxKuntaAppearance={draw(canvas,avatar){draws.push(avatar.id);assert.equal(canvas.tagName,'canvas');return true;}};
  await e.open(sharingState({offers:[gift,{...gift},{...gift,id:'<bad>'},{...gift,id:'fake',earner:'unknown'},null]}));
  assert.deepEqual(draws,people.map(p=>p.account));
  assert.equal(e.get('.oath-guard-level').textContent,'Lv1');
  assert.match(e.get('#oathPortrait0').getAttribute('aria-label'),/体力 60，力量 6，敏捷 10/);
  assert.equal(e.get('.oath-guard-stats').textContent,'体力60力量6敏捷10');
  const original=e.get('#oathPortrait0');
  await e.refresh(sharingState({offers:[gift,{...gift},{...gift,id:'<bad>'},{...gift,id:'fake',earner:'unknown'},null]}));
  assert.equal(e.get('#oathPortrait0'),original);
  assert.equal(e.get('.oath-gifts-open').textContent,'领取经验 (1)');
  e.get('.oath-gifts-open').click();
  const stale=e.get('.oath-claim');
  assert.match(e.get('.oath-gift').textContent,/真实乙 升到 Lv2\+25 经验/);
  stale.click();stale.click();
  const req=e.lastPost(),body=req.options.body;
  assert.deepEqual(Object.keys(body).sort(),['action','giftId','groupId','requestId']);
  assert.equal(body.action,'claimExperience');assert.equal(body.giftId,gift.id);
  assert.equal(body.groupId,'group-1');assert.equal(e.get('.oath-claim').disabled,true);
  assert.equal(e.requests.filter(r=>r.options.method==='POST').length,1);
  assert.equal(e.get('.oath-gift-receipt').textContent,'');
  req.resolve({...e.data(sharingState({offers:[],revision:2,level:2}),{...e.profile,revision:2}),
    receipt:{id:'ok',...body,xpAdded:25,level:2}});
  await settle();
  assert.equal(e.profile.revision,2);
  assert.equal(e.get('.oath-gift'),null);assert.match(e.get('.oath-gift-receipt').textContent,/经验 \+25.*Lv2/);
  stale.click();assert.equal(e.lastPost(),req);
  e.button('返回关系').click();assert.equal(e.get('.oath-gifts-open').textContent,'结义经验');
  e.get('.oath-token-open').click();
  assert.match(e.get('.oath-dissolve-warning').textContent,/所有成员/);
});

test('a missing, mismatched, exaggerated or still-pending reward does not mutate local state; retry reuses the nonce',async()=>{
  const e=await setup().open(sharingState());
  e.get('.oath-gifts-open').click();
  let nonce;
  for(const bad of [{giftId:'gift-2'},{groupId:'g'},{requestId:'other'},{xpAdded:26},{level:3},{xpAdded:0},{}]){
    e.get('.oath-claim').click();
    const req=e.lastPost(),body=req.options.body;
    nonce??=body.requestId;
    assert.equal(nonce,body.requestId);
    const offers=Object.keys(bad).length?[]:[gift];
    const receipt={id:'receipt',...body,xpAdded:25,level:1,...bad};
    req.resolve({...e.data(sharingState({offers,revision:2}),{...e.profile,revision:2}),receipt});
    await settle();
    assert.equal(e.get('#oathStatus').dataset.error,'true');assert.equal(e.get('.oath-gift-receipt').textContent,'');
    assert.notEqual(e.profile.revision,2);assert.ok(e.get('.oath-claim'));
  }
  e.get('.oath-claim').click();
  const req=e.lastPost();
  assert.equal(req.options.body.requestId,nonce);
  req.resolve({...e.data(sharingState({revision:2,offers:[],level:26})),receipt:{id:'ok',...req.options.body,xpAdded:1,level:26}});
  await settle();assert.match(e.get('.oath-gift-receipt').textContent,/经验 \+1.*Lv26/);
});

test('unregistered and capped players keep gifts; stale controls cannot claim for a replaced group or after logout',async()=>{
  const e=await setup().open(sharingState({level:0}));
  e.get('.oath-gifts-open').click();
  assert.match(e.get('.oath-reward-intro').textContent,/登记隐卫/);
  assert.equal(e.get('.oath-claim').disabled,true);
  await e.refresh(sharingState({level:26,revision:2}));
  assert.match(e.get('.oath-reward-intro').textContent,/最高级/);
  assert.equal(e.get('.oath-claim').disabled,true);
  await e.refresh(sharingState({level:2,revision:3}));
  const claim=e.get('.oath-claim');assert.ok(!claim.disabled);
  await e.refresh(sharingState({revision:4,groupId:'group-2'}));
  claim.click();assert.equal(e.lastPost(),undefined);
  e.get('.oath-gifts-open').click();e.get('.oath-claim').click();const req=e.lastPost();
  e.emit('box:logout');assert.equal(e.get('#oathLayer'),null);
  req.resolve({...e.data(sharingState({revision:5,groupId:'group-2',offers:[]}),{...e.profile,revision:5}),
    receipt:{id:'ok',...req.options.body,xpAdded:25,level:1}});
  await settle();assert.notEqual(e.profile.revision,5);assert.equal(e.get('#oathLayer'),null);
});

test('poll keeps the same bow animation, replays through the ranch hint and returns to relationships without a write',async()=>{
  const e=await setup().open(sharingState({name:'名字很长的好友'}));
  e.button('重看拜礼').click();
  const actors=e.get('.oath-ceremony-members');
  await e.refresh(sharingState({revision:2}));
  assert.equal(e.get('.oath-ceremony-members'),actors);
  e.runTimer(2100);assert.equal(e.get('.oath-banner'),null);
  assert.match(e.get('.oath-ceremony-verse').textContent,/忠肝义胆/);
  e.runTimer(3980);assert.ok(e.get('.oath-actor'));e.runTimer(5100);
  assert.equal(e.get('.oath-actor'),null);assert.ok(e.get('.oath-pledge'));
  e.runTimer(8750);
  assert.match(e.get('.oath-success-copy').textContent,/一人隐卫升级，三人分享经验/);
  assert.match(e.get('.oath-success-boundary').textContent,/牧场/);
  e.runTimer(17300);assert.ok(e.get('.oath-gifts-open'));assert.equal(e.lastPost(),undefined);
});

test('a ranch poll during IME input does not remove the active input or submit the unfinished name',async()=>{
  const e=await setup().open(sharingState());
  e.button('修改').click();const input=e.get('#oathRenameInput');
  input.fire('compositionstart');input.value='桃';input.fire('input');
  await e.refresh(sharingState({revision:2}));
  assert.equal(e.get('#oathRenameInput'),input);
  e.get('.oath-rename-form').fire('submit');assert.equal(e.lastPost(),undefined);
  assert.equal(e.get('.oath-detail-members').children.length,3);
  assert.equal(e.get('.oath-gifts-open').disabled,true);assert.equal(e.get('.oath-token-open').disabled,true);
  input.value='桃花岛';input.fire('compositionend');
  await e.refresh(sharingState({revision:3}));assert.equal(e.get('#oathRenameInput').value,'桃花岛');
  e.get('.oath-rename-form').fire('submit');assert.equal(e.lastPost().options.body.name,'桃花岛');
});
