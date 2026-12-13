const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-timed-events.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const TIME=Date.UTC(2026,9,6,7,15),DAY='2026-10-06',ICE='local-desert-ice-daily';
const online=(options={})=>({day:DAY,timezone:'Asia/Shanghai',revision:1,onlineMs:13*60000,streakDays:1,rules:{rewardsAvailable:false},tiers:[null,1800000,3600000].map((value,i)=>({id:'local-online-gift-'+(i+1),name:'第'+(i+1)+'份在线礼包',requiredOnlineMs:value,thresholdKnown:value!==null,remainingMs:value===null?null:value-13*60000,reached:value===null?null:false,reward:null,claimed:false,canClaim:false,status:'unavailable',message:'在线礼包暂未开放'})),...options});
const ice=(options={})=>({id:ICE,name:'沙漠每日冰弹',scene:'6',sceneName:'吐哈拉沙漠',startHour:15,endHour:16,dailyLimit:1,item:{id:'12113',name:'冰弹',quantity:200},cost:0,currency:'coins',iconUrl:null,windowStart:TIME-15*60000,windowEnd:TIME+45*60000,active:true,inScene:true,claimed:false,canClaim:true,blockedReason:null,message:'可以领取冰弹',owned:7,remainingMs:45*60000,claim:null,...options});
const events=(options={})=>({day:DAY,timezone:'Asia/Shanghai',rules:{},events:[ice()],...options});
function setup(){
  let profile={account:'1001',name:'测试甲',scene:'6',coins:25,revision:1,inventory:{items:Array.from({length:7},()=>['冰弹','12113'])}},now=TIME,timerId=0;const requests=[],adoptions=[],listeners={},timers=new Map(),intervals=new Map(),ui={stops:0,closes:0};
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  function matches(node,selector){selector=selector.trim();if(selector[0]==='#')return node.id===selector.slice(1);if(selector[0]==='.')return node.className.split(/\s+/).includes(selector.slice(1));const data=selector.match(/^\[data-([\w-]+)(?:="([^"]*)")?\]$/);if(data){const key=data[1].replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase());return data[2]===undefined?node.dataset[key]!==undefined:node.dataset[key]===data[2];}return node.tagName===selector;}
  class Element{
    constructor(tag){this.tagName=tag;this.id='';this.className='';this.children=[];this.parentNode=null;this.attributes={};this.dataset={};this.style={};this.events={};this._text='';this.value='';this.disabled=false;this.hidden=false;}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}set textContent(value){this._text=String(value);this.replaceChildren();}
    get isConnected(){let node=this;while(node.parentNode)node=node.parentNode;return node===body;}
    append(...nodes){for(const child of nodes){child.parentNode=this;this.children.push(child);}}
    replaceChildren(...nodes){for(const child of this.children)child.parentNode=null;this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
    setAttribute(key,value){this.attributes[key]=String(value);}getAttribute(key){return this.attributes[key]??null;}
    addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
    querySelectorAll(selector){return descendants(this).filter(child=>selector.split(',').some(part=>matches(child,part)));}querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    focus(){document.activeElement=this;}fire(type,options={}){for(const fn of this.events[type]||[])fn({target:this,preventDefault(){},stopPropagation(){},...options});}click(){if(!this.disabled)this.fire('click');}
  }
  const body=new Element('body'),map=new Element('div');map.id='mapContainer';body.append(map);
  const document={body,activeElement:body,querySelector:selector=>body.querySelector(selector),createElement:tag=>new Element(tag)};
  function emit(type,detail){for(const fn of listeners[type]||[])fn({detail});}
  const context={document,console,Date,crypto:{randomUUID},performance:{now:()=>now},BoxScenes:{current:'6'},BoxGame:{stop(){ui.stops++;}},BoxHome:{close(){ui.closes++;}},addEventListener(type,fn){(listeners[type]??=[]).push(fn);},
    setTimeout(fn,delay){timers.set(++timerId,{fn,delay});return timerId;},clearTimeout:id=>timers.delete(id),setInterval(fn,delay){intervals.set(++timerId,{fn,delay});return timerId;},clearInterval:id=>intervals.delete(id),
    BoxAPI:{getProfile:()=>profile,adopt(value){if(value.account===profile.account&&Number.isInteger(value.revision)&&value.revision<profile.revision)return profile;profile=value;adoptions.push(value);emit('box:profile',value);return profile;},request:(url,options={})=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}))}};
  context.window=context;vm.runInNewContext(source,context);
  return {context,requests,adoptions,timers,intervals,ui,api:context.BoxTimedEvents,get:selector=>document.querySelector(selector),get profile(){return profile;},get now(){return now;},emit,
    button(text){return map.querySelectorAll('button').find(row=>row.textContent===text);},aria(label){return map.querySelectorAll('button').find(row=>row.getAttribute('aria-label')===label);},
    data(state,p=profile,time=now){return {profile:structuredClone(p),serverTime:time,[Array.isArray(state.events)?'timedEvents':'onlineGifts']:structuredClone(state)};},
    async open(kind='online',state=kind==='online'?online():events()){this.api.init({profile});const task=this.api.open(kind);requests.at(-1).resolve(this.data(state));await task;return this;},
    async refresh(state,p=profile,time=now){const task=this.api.refresh();requests.at(-1).resolve(this.data(state,p,time));await task;},
    receipt(req,options={}){return {id:'receipt-'+requests.indexOf(req),requestId:req.options.body.requestId,eventId:ICE,day:DAY,scene:'6',item:{id:'12113',name:'冰弹',quantity:200},claimedAt:TIME,...options};},
    ack(req,state=events(),p={...profile,revision:profile.revision+1},extra={}){const receipt=extra.receipt||this.receipt(req);if(receipt.day===state.day)state={...state,events:[ice({claimed:true,canClaim:false,owned:207,claim:receipt})]};req.resolve({...this.data(state,p),receipt,replayed:false,message:'获得冰弹200个，已放入背包中。',...extra});},
    tick(ms){now+=ms;for(const {fn}of intervals.values())fn();},runTimer(delay){const rows=[...timers].filter(([,entry])=>entry.delay===delay);for(const [id,entry]of rows){timers.delete(id);entry.fn();}},
    scene(id){context.BoxScenes.current=id;emit('box:scenechanged',{id});},setProfile(p){profile=p;emit('box:profile',p);},lastPost(){return requests.filter(row=>row.options.method==='POST').at(-1);}
  };
}

test('online panel displays actual server duration/streak and three permanently unavailable rewards',async()=>{
  const e=await setup().open();assert.equal(e.api.visible,true);assert.equal(e.requests[0].url,'/api/online-gifts');assert.equal(e.requests[0].options.adoptProfile,false);assert.equal(e.get('.timed-online-title').textContent,'每日报到领好礼');assert.equal(e.get('.timed-online-minutes').textContent,'13');assert.equal(e.get('.timed-streak-days').textContent,'1');assert.equal(e.get('.timed-online-unavailable').textContent,'在线礼包暂未开放');assert.equal(e.get('.timed-online-tiers').querySelectorAll('.timed-tier').length,3);for(const button of e.get('#timedEventsLayer').querySelectorAll('.timed-claim')){assert.equal(button.disabled,true);button.click();}assert.equal(e.lastPost(),undefined);assert.equal(e.ui.stops,1);assert.equal(e.ui.closes,1);
});
test('unknown first threshold remains --:-- while the real server counters never advance using browser time',async()=>{
  const e=await setup().open();const times=()=>e.get('#timedEventsLayer').querySelectorAll('.timed-tier-clock').map(row=>row.textContent);assert.deepEqual(times(),['--:--','17:00','47:00']);e.tick(60000);assert.deepEqual(times(),['--:--','17:00','47:00']);assert.equal(e.get('.timed-online-minutes').textContent,'13');e.runTimer(15000);assert.equal(e.requests.at(-1).url,'/api/online-gifts');const next=online({onlineMs:14*60000,streakDays:2,revision:2});next.tiers[1].remainingMs=16*60000;next.tiers[2].remainingMs=46*60000;e.requests.at(-1).resolve(e.data(next));await settle();assert.equal(e.get('.timed-online-minutes').textContent,'14');assert.equal(e.get('.timed-streak-days').textContent,'2');assert.deepEqual(times(),['--:--','16:00','46:00']);
});
test('zero server remaining does not enable unrecovered rewards or synthesize claimed values',async()=>{
  const state=online({onlineMs:70*60000,streakDays:0});state.tiers[1].remainingMs=state.tiers[2].remainingMs=0;state.tiers[1].reached=state.tiers[2].reached=true;const e=await setup().open('online',state);assert.deepEqual(e.get('#timedEventsLayer').querySelectorAll('.timed-tier-clock').map(row=>row.textContent),['--:--','00:00','00:00']);assert.equal(e.get('.timed-streak-days').textContent,'0');assert.equal(e.get('#timedEventsLayer').querySelectorAll('button').filter(row=>!row.disabled).length,1);assert.doesNotMatch(e.get('#timedEventsLayer').textContent,/已领取/);
});
test('malformed gifts with fabricated rewards or guessed first timer are never adopted',async()=>{
  for(const mutation of [state=>state.tiers[0].remainingMs=600000,state=>state.tiers[0].claimed=true,state=>state.tiers[1].reward={coins:99},state=>state.tiers[2].canClaim=true]){const value=online();mutation(value);const e=await setup().open('online',value);assert.equal(e.adoptions.length,0);assert.equal(e.get('.timed-online-minutes').textContent,'—');assert.equal(e.lastPost(),undefined);assert.equal(e.get('.timed-tier-claim').disabled,true);assert.ok(e.get('#timedStatus').textContent);}
});
test('ice open is scene-limited and canonical free 200 claim has no client quantity or wallet mutation',async()=>{
  const e=await setup().open('ice');assert.equal(e.requests[0].url,'/api/timed-events');assert.equal(e.get('#timedIceClaim').disabled,false);assert.match(e.get('.timed-ice-owned').textContent,/7 个/);assert.match(e.get('.timed-ice-time').textContent,/45:00/);e.get('#timedIceClaim').click();const req=e.lastPost();assert.deepEqual(Object.keys(req.options.body).sort(),['eventId','requestId']);assert.equal(req.options.body.eventId,ICE);assert.equal(e.profile.coins,25);assert.equal(e.profile.inventory.items.length,7);assert.equal(e.get('#timedIceConfirm'),null);assert.equal(e.get('#timedIceClaim').disabled,true);
  const other=setup();other.scene('5');other.api.init({profile:other.profile});assert.equal(await other.api.openIce(),false);assert.equal(other.requests.length,0);
});
test('ice success requires matching receipt plus matching current-day canonical claim',async()=>{
  const e=await setup().open('ice');e.get('#timedIceClaim').click();const req=e.lastPost(),p={...e.profile,revision:2,inventory:{items:Array.from({length:207},()=>['冰弹','12113'])}};e.ack(req,events(),p);await settle();assert.equal(e.get('.timed-ice-panel').dataset.successDay,'current');assert.equal(e.get('.timed-ice-message').textContent,'获得冰弹200个，已放入背包中。');assert.equal(e.profile.inventory.items.length,207);assert.equal(e.profile.coins,25);assert.equal(e.get('#timedIceConfirm').textContent,'确定');e.get('#timedIceConfirm').click();assert.equal(e.api.visible,false);assert.equal(e.requests.length,2);
});
test('invalid item/quantity/nonce/claim/date receipts never show success or adopt inventory',async()=>{
  for(const mutation of [receipt=>receipt.requestId='wrong',receipt=>receipt.item={id:'12112',quantity:200},receipt=>receipt.item.quantity=999,receipt=>receipt.scene='7',receipt=>receipt.day='2026-10-07',receipt=>receipt.claimedAt=TIME-86400000]){const e=await setup().open('ice');e.get('#timedIceClaim').click();const req=e.lastPost(),receipt=e.receipt(req);mutation(receipt);e.ack(req,events(),{...e.profile,revision:2,coins:0},{receipt});await settle();assert.equal(e.profile.coins,25);assert.equal(e.get('#timedIceConfirm'),null);assert.match(e.get('#timedStatus').textContent,/有效的冰弹领取回执/);e.get('#timedIceClaim').click();assert.equal(e.lastPost().options.body.requestId,req.options.body.requestId);}
  const e=await setup().open('ice');e.get('#timedIceClaim').click();const req=e.lastPost();req.resolve({...e.data(events(),{...e.profile,revision:2}),receipt:e.receipt(req),replayed:false});await settle();assert.equal(e.get('#timedIceConfirm'),null);assert.equal(e.profile.revision,1);
});
test('lost response retry reuses its operation ID even after canonical state says already claimed',async()=>{
  const e=await setup().open('ice');e.get('#timedIceClaim').click();const first=e.lastPost();first.reject(Error('连接中断'));await settle();const receipt=e.receipt(first);await e.refresh(events({events:[ice({claimed:true,canClaim:false,claim:receipt,message:'今天已经领取过冰弹'})]}),{...e.profile,revision:2});assert.equal(e.get('#timedIceClaim').disabled,false);assert.equal(e.get('#timedIceClaim').textContent,'核对领取结果');e.get('#timedIceClaim').click();const retry=e.lastPost();assert.equal(retry.options.body.requestId,first.options.body.requestId);e.ack(retry,events(),e.profile,{receipt,replayed:true});await settle();assert.equal(e.get('.timed-ice-message').textContent,'获得冰弹200个，已放入背包中。');assert.equal(e.profile.coins,25);
});
test('cross-day replay shows prior date, not new-day success, then a new daily claim gets a new nonce',async()=>{
  const e=await setup().open('ice');e.get('#timedIceClaim').click();const old=e.lastPost();old.reject(Error('连接中断'));await settle();e.tick(86400000);const next=events({day:'2026-10-07',events:[ice({windowStart:TIME-15*60000+86400000,windowEnd:TIME+45*60000+86400000})]});await e.refresh(next);e.get('#timedIceClaim').click();const retry=e.lastPost();assert.equal(retry.options.body.requestId,old.options.body.requestId);e.ack(retry,next,{...e.profile,revision:2},{receipt:e.receipt(old),replayed:true});await settle();assert.equal(e.get('.timed-ice-panel').dataset.successDay,'previous');assert.match(e.get('.timed-ice-message').textContent,/2026-10-06 的冰弹领取已确认/);assert.doesNotMatch(e.get('.timed-ice-message').textContent,/已放入背包/);e.get('#timedIceConfirm').click();const refresh=e.requests.at(-1);assert.equal(refresh.url,'/api/timed-events');refresh.resolve(e.data(next));await settle();e.get('#timedIceClaim').click();assert.notEqual(e.lastPost().options.body.requestId,old.options.body.requestId);
});
test('prior-date receipt without explicit replay is invalid',async()=>{
  const e=await setup().open('ice');e.get('#timedIceClaim').click();const req=e.lastPost(),receipt=e.receipt(req,{day:'2026-10-05',claimedAt:TIME-86400000});e.ack(req,events(),{...e.profile,revision:2},{receipt,replayed:false});await settle();assert.equal(e.get('#timedIceConfirm'),null);assert.equal(e.profile.revision,1);
});
test('closed/full/other-visitor/already claimed states disable fresh claim',async()=>{
  for(const blocked of [ice({active:false,canClaim:false,message:'每天15:00至16:00可以领取冰弹',windowStart:TIME+3600000,windowEnd:TIME+7200000}),ice({canClaim:false,message:'背包空间不足'}),ice({inScene:false,canClaim:false,message:'请前往吐哈拉沙漠'}),ice({claimed:true,canClaim:false,message:'今天已经领取过冰弹'})]){const e=await setup().open('ice',events({events:[blocked]}));assert.equal(e.get('#timedIceClaim').disabled,true);assert.equal(e.get('#timedIceHint').textContent,blocked.message);e.get('#timedIceClaim').click();assert.equal(e.lastPost(),undefined);}
});
test('server window clock disables at 16:00, never enables before refreshed active state',async()=>{
  const e=await setup().open('ice',events({events:[ice({windowEnd:TIME+1000})]}));assert.equal(e.get('#timedIceClaim').disabled,false);e.tick(1000);assert.equal(e.get('#timedIceClaim').disabled,true);assert.match(e.get('#timedIceCountdown').textContent,/已结束/);assert.equal(e.lastPost(),undefined);
  const before=await setup().open('ice',events({events:[ice({active:false,canClaim:false,windowStart:TIME+1000,windowEnd:TIME+2000})]}));before.tick(1000);assert.equal(before.get('#timedIceClaim').disabled,true);assert.equal(before.lastPost(),undefined);
});
test('definitive server rejection clears pending retry and rechecks current state',async()=>{
  const e=await setup().open('ice');e.get('#timedIceClaim').click();const req=e.lastPost();req.reject(Object.assign(Error('今天已经领取过冰弹'),{code:'TIMED_EVENT_ALREADY_CLAIMED'}));await settle();const read=e.requests.at(-1);assert.equal(read.url,'/api/timed-events');assert.equal(read.options.method,undefined);read.resolve(e.data(events({events:[ice({claimed:true,canClaim:false})]})));await settle();assert.equal(e.get('#timedIceClaim').disabled,true);assert.equal(e.get('#timedIceClaim').textContent,'今日已领取');assert.equal(e.get('#timedIceConfirm'),null);assert.equal(e.profile.inventory.items.length,7);
});
test('a read started before claim cannot overwrite a new committed receipt',async()=>{
  const e=await setup().open('ice');const reading=e.api.refresh(),old=e.requests.at(-1);e.get('#timedIceClaim').click();const req=e.lastPost();e.ack(req);await settle();old.resolve(e.data(events()));await reading;assert.equal(e.get('.timed-ice-panel').dataset.successDay,'current');assert.equal(e.profile.revision,2);
});
test('lower profile or online state revision is reread at most once without reverting wallet or duration',async()=>{
  const e=await setup().open('online',online({revision:5}));e.setProfile({...e.profile,revision:8,coins:250});const pending=e.api.refresh(),old=e.requests.at(-1);old.resolve(e.data(online({revision:4,onlineMs:1}),{...e.profile,revision:2,coins:0}));await settle();const retry=e.requests.at(-1);assert.notEqual(retry,old);retry.resolve(e.data(online({revision:3,onlineMs:2}),{...e.profile,revision:3,coins:1}));await pending;assert.equal(e.profile.coins,250);assert.equal(e.get('.timed-online-minutes').textContent,'13');assert.match(e.get('#timedStatus').textContent,/正在更新/);assert.equal(e.requests.length,3);
});
test('same profile revision with lower online counter revision is rejected',async()=>{
  const e=await setup().open('online',online({revision:5}));const pending=e.api.refresh();e.requests.at(-1).resolve(e.data(online({revision:3,onlineMs:1})));await settle();e.requests.at(-1).resolve(e.data(online({revision:4,onlineMs:2})));await pending;assert.equal(e.get('.timed-online-minutes').textContent,'13');assert.equal(e.requests.length,3);
});
test('valid receipt paired with stale profile triggers canonical reread without false success',async()=>{
  const e=await setup().open('ice');e.get('#timedIceClaim').click();const req=e.lastPost();e.setProfile({...e.profile,revision:4,coins:99});e.ack(req,events(),{...e.profile,revision:2,coins:0});await settle();assert.equal(e.get('#timedIceConfirm'),null);assert.equal(e.profile.coins,99);const read=e.requests.at(-1);assert.equal(read.url,'/api/timed-events');read.resolve(e.data(events({events:[ice({claimed:true,canClaim:false,owned:207,claim:e.receipt(req)})]})));await settle();assert.equal(e.get('#timedIceClaim').disabled,true);assert.equal(e.get('#timedIceConfirm'),null);
});
test('close/scene/account changes dispose pending reads and claims without adoption or reopening',async()=>{
  for(const leave of [e=>e.api.close(),e=>e.scene('5'),e=>e.setProfile({...e.profile,account:'1009',revision:1,coins:9})]){const e=await setup().open('ice');e.get('#timedIceClaim').click();const req=e.lastPost(),p=structuredClone(e.profile);leave(e);e.ack(req,events(),{...p,revision:2,coins:0});await settle();assert.equal(e.api.visible,false);assert.equal(e.timers.size,0);assert.equal(e.intervals.size,0);assert.notEqual(e.profile.coins,0);assert.equal(e.get('#timedIceConfirm'),null);}
  const e=setup();e.api.init({profile:e.profile});const task=e.api.openOnline(),req=e.requests.at(-1);e.scene('5');req.resolve(e.data(online()));await task;assert.equal(e.api.visible,false);assert.equal(e.adoptions.length,0);
});
test('modal switching discards old response and preserves only the new panel',async()=>{
  const e=setup();e.api.init({profile:e.profile});const one=e.api.openOnline(),req=e.requests.at(-1);const two=e.api.openIce(),next=e.requests.at(-1);req.resolve(e.data(online()));await one;assert.equal(e.adoptions.length,0);next.resolve(e.data(events()));await two;assert.equal(e.get('.timed-online-title'),null);assert.ok(e.get('#timedIceClaim'));assert.equal(e.intervals.size,1);
});
test('untrusted source strings use textContent and cannot inject markup',async()=>{
  const e=await setup().open('ice',events({events:[ice({message:'<img src=x onerror=bad>',canClaim:false})]}));assert.equal(e.get('#timedIceHint').textContent,'<img src=x onerror=bad>');assert.equal(e.get('#timedEventsLayer').querySelectorAll('img').length,0);assert.equal(e.get('#timedEventsLayer').querySelectorAll('svg').length,0);
});
test('profile inventory change refetches visible ice only, without reading during own accepted write',async()=>{
  const e=await setup().open('ice');e.setProfile({...e.profile,revision:2,inventory:{items:[...e.profile.inventory.items,['其他','1']]}});e.runTimer(100);assert.equal(e.requests.at(-1).url,'/api/timed-events');e.requests.at(-1).resolve(e.data(events()));await settle();e.get('#timedIceClaim').click();const req=e.lastPost();e.ack(req,events(),{...e.profile,revision:3,inventory:{items:Array.from({length:207},()=>['冰弹','12113'])}});await settle();assert.equal(e.requests.at(-1),req);assert.equal(e.get('.timed-ice-panel').dataset.successDay,'current');
  const onlineOnly=await setup().open();onlineOnly.setProfile({...onlineOnly.profile,revision:2,inventory:{items:[]}});onlineOnly.runTimer(100);assert.equal(onlineOnly.requests.length,1);
});
test('private event notification invalidates pending read and queues a single read after write',async()=>{
  const e=await setup().open('ice');const pending=e.api.refresh(),old=e.requests.at(-1);e.emit('box:timed-event-changed');old.resolve(e.data(events({events:[ice({owned:999})]})));await pending;assert.match(e.get('.timed-ice-owned').textContent,/7 个/);e.runTimer(100);e.requests.at(-1).resolve(e.data(events()));await settle();e.get('#timedIceClaim').click();const req=e.lastPost();e.emit('box:timed-event-changed');assert.equal(e.requests.at(-1),req);e.ack(req);await settle();const read=e.requests.at(-1);assert.notEqual(read,req);read.resolve(e.data(events({events:[ice({claimed:true,canClaim:false,claim:e.receipt(req),owned:207})]})));await settle();assert.ok(e.get('#timedIceConfirm'));
});
test('Escape/pagehide clean timers and only close the UI, never emit gameplay writes',async()=>{
  const e=await setup().open();e.get('#timedEventsLayer').fire('keydown',{key:'Escape'});assert.equal(e.api.visible,false);assert.equal(e.timers.size,0);assert.equal(e.intervals.size,0);assert.equal(e.lastPost(),undefined);await e.open('ice');e.emit('pagehide');assert.equal(e.api.visible,false);assert.equal(e.api.initialized,false);assert.equal(e.timers.size,0);assert.equal(e.intervals.size,0);assert.equal(e.lastPost(),undefined);
});
test('hotspots recognize supported gift/ice aliases without enabling ice outside desert',async()=>{
  const e=setup();e.api.init({profile:e.profile});assert.equal(e.api.handleHotspot('unknown'),false);assert.equal(e.api.handleHotspot('online-gifts'),true);e.requests.at(-1).resolve(e.data(online()));await settle();e.api.close();e.scene('5');assert.equal(e.api.handleHotspot('ice-200'),false);assert.equal(e.api.visible,false);
});
test('art provenance confirms installed hashes, fixed atlas and original crop-only native parts',()=>{
  const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'../art-source/timed-events/provenance.json'),'utf8'));assert.equal(manifest.records.length,5);for(const row of manifest.records){const file=path.join(__dirname,'..',row.asset);assert.ok(fs.existsSync(file));assert.equal(createHash('sha256').update(fs.readFileSync(file)).digest('hex'),row.assetSHA256);assert.deepEqual(row.alpha,row.kind?[255,255]:[0,255]);}const atlas=manifest.records.find(row=>row.asset.endsWith('online-gift-icons.png'));assert.deepEqual(atlas.size,[2560,512]);assert.doesNotMatch(source,/innerHTML|claimReward|localStorage|iframe|wear\/ice\.png/);assert.equal((source.match(/\/api\/online-gifts\/claim/g)||[]).length,0);
});
