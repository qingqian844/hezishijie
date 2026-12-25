const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-timed-events.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const TIME=Date.UTC(2026,9,6,7,15),DAY='2026-10-06',ICE='local-desert-ice-daily';
function online(options={}){
  const s={day:DAY,timezone:'Asia/Shanghai',revision:1,onlineMs:13*60000,streakDays:1,rules:{rewardsAvailable:true,signInRewardsAvailable:true},...options};
  function row(id,requiredOnlineMs,intervalMs,reward){
    const reached=s.streakDays>0&&s.onlineMs>=requiredOnlineMs;
    return {id,requiredOnlineMs,intervalMs,remainingMs:Math.min(intervalMs,Math.max(0,requiredOnlineMs-s.onlineMs)),
      reached,reward,claimed:false,claimId:null,canClaim:reached,status:reached?'available':'waiting'};
  }
  s.tiers=[10,30,60].map((m,i)=>row('local-online-gift-'+(i+1),m*60000,(i+1)*600000,{coins:[200,500,1000][i]}));
  s.daily=row('local-daily-login',0,0,{seed:{id:'22000022',quantity:2},item:{id:'60040001',quantity:1}});
  return s;
}
const ice=(options={})=>({id:ICE,name:'沙漠每日冰弹',scene:'6',sceneName:'吐哈拉沙漠',startHour:15,endHour:16,dailyLimit:1,item:{id:'12113',name:'冰弹',quantity:200},cost:0,currency:'coins',iconUrl:null,windowStart:TIME-15*60000,windowEnd:TIME+45*60000,active:true,inScene:true,claimed:false,canClaim:true,blockedReason:null,message:'可以领取冰弹',owned:7,remainingMs:45*60000,claim:null,...options});
const events=(options={})=>({day:DAY,timezone:'Asia/Shanghai',rules:{},events:[ice()],...options});
function setup(){
  let profile={account:'1001',name:'测试甲',scene:'6',coins:25,revision:1,inventory:{items:Array.from({length:7},()=>['冰弹','12113'])}},now=TIME,timerId=0;const requests=[],adoptions=[],listeners={},timers=new Map(),intervals=new Map(),ui={stops:0,closes:0};
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  function matches(node,selector){selector=selector.trim();if(selector[0]==='#')return node.id===selector.slice(1);if(selector[0]==='.')return node.className.split(/\s+/).includes(selector.slice(1));const data=selector.match(/^\[data-([\w-]+)(?:="([^"]*)")?\]$/);if(data){const key=data[1].replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase());return data[2]===undefined?node.dataset[key]!==undefined:node.dataset[key]===data[2];}return node.tagName===selector;}
  class Element{
    constructor(tag){this.tagName=tag;this.id='';this.className='';this.children=[];this.parentNode=null;this.attributes={};this.dataset={};this.style={};this.events={};this._text='';this.value='';this.disabled=false;this.hidden=false;}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}set textContent(value){this._text=String(value);this.replaceChildren();}
    contains(node){return this===node||descendants(this).includes(node);}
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

test('online panel presents actual verified minutes, streak, the daily pack and separate active and waiting legs',async()=>{
  const e=await setup().open();assert.equal(e.api.visible,true);assert.equal(e.requests[0].url,'/api/online-gifts');assert.equal(e.requests[0].options.adoptProfile,false);
  assert.equal(e.get('.timed-online-title').textContent,'每日报到领好礼');assert.equal(e.get('.timed-online-minutes').textContent,'13');assert.equal(e.get('.timed-streak-days').textContent,'1');
  const buttons=e.get('#timedEventsLayer').querySelectorAll('.timed-tier-claim');assert.equal(buttons.length,3);
  assert.deepEqual(buttons.map(b=>b.textContent),['领取','等待','等待']);assert.deepEqual(buttons.map(b=>b.disabled),[false,true,true]);assert.equal(e.get('.timed-day-claim').disabled,false);
  buttons[1].click();assert.equal(e.lastPost(),undefined);assert.equal(e.ui.stops,1);
});
test('only the active leg displays connected seconds; the browser cannot advance the account or unlock a tier',async()=>{
  const e=await setup().open(),times=()=>e.get('#timedEventsLayer').querySelectorAll('.timed-tier-clock').map(row=>row.textContent);
  assert.deepEqual(times(),['00:00','17:00','30:00']);e.tick(60000);assert.deepEqual(times(),['00:00','17:00','30:00']);
  assert.equal(e.get('.timed-online-minutes').textContent,'13');e.context.BoxOnline={ready:true};
  e.runTimer(15000);assert.equal(e.requests.at(-1).url,'/api/online-gifts');e.requests.at(-1).resolve(e.data(online({onlineMs:1795000})));await settle();
  e.tick(2000);assert.deepEqual(times(),['00:00','00:03','30:00']);e.tick(75000);assert.deepEqual(times(),['00:00','00:01','30:00']);
  assert.equal(e.get('#timedEventsLayer').querySelectorAll('.timed-tier-claim')[1].disabled,true);assert.equal(e.lastPost(),undefined);
});
test('server minute 70 unlocks every leg without auto-claim; GET without a connection earns nothing',async()=>{
  const e=await setup().open('online',online({onlineMs:70*60000}));assert.deepEqual(e.get('#timedEventsLayer').querySelectorAll('.timed-tier-clock').map(row=>row.textContent),['00:00','00:00','00:00']);
  assert.ok(e.get('#timedEventsLayer').querySelectorAll('.timed-claim').every(b=>!b.disabled));assert.equal(e.lastPost(),undefined);
  await e.refresh(online({onlineMs:0,streakDays:0,day:'2026-10-07'}));assert.ok(e.get('#timedEventsLayer').querySelectorAll('.timed-claim').every(b=>b.disabled));
});
function grant(e,req,mutate=()=>{}){
  const state=online({revision:3}),{day,requestId,tierId}=req.options.body,row=[...state.tiers,state.daily].find(r=>r.id===tierId);
  const receipt={id:'receipt-1',requestId,tierId,day,claimedAt:TIME,reward:structuredClone(row.reward)};
  Object.assign(row,{claimed:true,claimId:receipt.id,canClaim:false,status:'claimed'});
  const profile={...e.profile,coins:e.profile.coins+(row.reward.coins||0),revision:2};
  if(row.reward.item)profile.inventory={items:[...e.profile.inventory.items,['中瓶药水','60040001',3]]};
  const result={...e.data(state,profile),receipt,replayed:false};mutate(result);req.resolve(result);
}
test('tier click sends just day, tier and stable ticket and uses only a matching wallet response',async()=>{
  const e=await setup().open();e.get('.timed-tier-claim').click();e.get('.timed-day-claim').click();let req=e.lastPost();
  assert.equal(e.requests.length,2);assert.equal(req.url,'/api/online-gifts/claim');const nonce=req.options.body.requestId;
  assert.deepEqual({...req.options.body},{tierId:'local-online-gift-1',requestId:nonce,day:DAY});assert.equal(e.profile.coins,25);
  req.reject(Error('网络中断'));await settle();e.get('.timed-tier-claim').click();req=e.lastPost();assert.equal(req.options.body.requestId,nonce);
  grant(e,req);await settle();assert.equal(e.profile.coins,225);assert.match(e.get('.timed-ice-message').textContent,/盒币200个/);
  e.get('.timed-confirm').click();assert.equal(e.get('.timed-gift-popup'),null);assert.equal(e.get('.timed-tier-claim').textContent,'已领取');assert.equal(e.get('.timed-tier-claim').disabled,true);
});
test('login present shows seed warehouse and potion receipts in sequence without a second write',async()=>{
  const e=await setup().open();let refreshes=0;e.context.BoxFarm={active:true,refresh(){refreshes++;}};
  e.get('.timed-day-claim').click();const req=e.lastPost();assert.equal(req.options.body.tierId,'local-daily-login');grant(e,req);await settle();
  assert.equal(refreshes,1);assert.match(e.get('.timed-ice-message').textContent,/爱心泡泡种子2个.*农场仓库/);
  e.get('.timed-confirm').click();assert.match(e.get('.timed-ice-message').textContent,/中瓶药水1个.*背包/);e.get('.timed-confirm').click();
  assert.equal(e.get('.timed-day-claim').textContent,'已领取');assert.equal(e.profile.inventory.items.at(-1)[1],'60040001');assert.equal(e.requests.length,2);
});
test('wrong ticket, day, tier, reward, ledger and late scene responses cannot report a fake grant',async()=>{
  for(const mutate of [r=>r.receipt.requestId='wrong',r=>r.receipt.day='2026-10-07',r=>r.receipt.tierId='local-daily-login',r=>r.receipt.reward.coins=500,r=>r.onlineGifts.tiers[0].claimId='other']){
    const e=await setup().open();e.get('.timed-tier-claim').click();grant(e,e.lastPost(),mutate);await settle();
    assert.equal(e.get('.timed-gift-popup'),null);assert.equal(e.profile.coins,25);assert.equal(e.adoptions.length,1);assert.ok(e.get('#timedStatus').textContent);
  }
  const e=await setup().open();e.get('.timed-tier-claim').click();e.scene('farm');grant(e,e.lastPost());await settle();assert.equal(e.api.visible,false);assert.equal(e.profile.coins,25);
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
  const manifest=require('./fixtures/gift-assets.json')['timed-events'];assert.equal(manifest.records.length,5);for(const row of manifest.records){const file=path.join(__dirname,'..',row.asset);assert.ok(fs.existsSync(file));assert.equal(createHash('sha256').update(fs.readFileSync(file)).digest('hex'),row.assetSHA256);assert.deepEqual(row.alpha,row.kind?[255,255]:[0,255]);}const atlas=manifest.records.find(row=>row.asset.endsWith('online-gift-icons.png'));assert.deepEqual(atlas.size,[2560,512]);assert.doesNotMatch(source,/innerHTML|claimReward|localStorage|iframe|wear\/ice\.png/);assert.equal((source.match(/\/api\/online-gifts\/claim/g)||[]).length,1);
});

test('侧栏只解释现有玩法；刷新保留焦点，关闭详情后回到原按钮',async()=>{
  const e=await setup().open(),layer=e.get('#timedEventsLayer'),doc=e.context.document;
  assert.deepEqual(layer.querySelectorAll('.timed-shortcut').map(b=>b.textContent),['农场','精灵','车库','新蛋','小家']);
  assert.ok(!layer.textContent.includes('暂未开放'));
  e.aria('农场好礼送不停说明').click();
  const back=e.button('返回'),go=e.button('去农场');
  assert.equal(doc.activeElement,back);assert.equal(e.get('.timed-panel').inert,true);
  layer.fire('keydown',{key:'Tab',shiftKey:true});assert.equal(doc.activeElement,go);
  await e.refresh(online());assert.equal(doc.activeElement,go);assert.equal(e.button('去农场'),go);
  e.get('.timed-day-claim').click();assert.equal(e.lastPost(),undefined);
  layer.fire('keydown',{key:'Escape'});assert.equal(e.get('.timed-panel').inert,false);
  assert.equal(doc.activeElement,e.aria('农场好礼送不停说明'));assert.equal(e.api.visible,true);
  await e.refresh(online());assert.equal(doc.activeElement,e.aria('农场好礼送不停说明'));
  e.get('.timed-premium').click();assert.ok(layer.textContent.includes('仅供欣赏'));
  assert.equal(e.get('.timed-guide-actions').children.length,1);e.button('知道了').click();
  assert.equal(e.api.visible,true);assert.equal(e.lastPost(),undefined);
});
test('更多礼包 → 农场或车库：切换至本人房间后再读取，不替玩家领取',async()=>{
  for(const [target,label] of [['farm','农场'],['garage','车库']]){
    const e=await setup().open();let trip;
    e.context.BoxSocial={goHome(spec){trip=spec;e.api.close();return true;},ownerForScene:()=>e.profile.account};
    const old=e.button(label);old.click();assert.equal(trip,undefined);
    e.button('去'+label).click();assert.equal(trip.scene,target);assert.equal(e.api.visible,false);
    e.scene(target);trip.onReady();trip.onReady();old.click();
    assert.equal(e.api.mode,target+'-gifts');assert.equal(e.requests.length,2);
    assert.equal(e.requests[1].url,'/api/'+target+'/gifts');assert.equal(e.lastPost(),undefined);
    e.get('.timed-all-gifts').click();assert.equal(e.api.mode,'online');
    e.button(label).click();e.button('去'+label).click();
    assert.equal(e.api.mode,target+'-gifts');assert.equal(e.requests.length,4);assert.equal(e.lastPost(),undefined);
  }
});
test('船上和潜水客房沿用地图限制；失败可返回，未抵达不能拉起场景礼包',async()=>{
  for(const room of ['dada','divingroom']){
    const e=setup();e.scene(room);await e.open();let traveled=false;
    e.context.BoxSocial={goHome(){traveled=true;return true;}};
    e.context.BoxGame.mapPermission=()=>room==='dada'?'船上危险':'请先退房';
    e.button('农场').click();e.button('去农场').click();
    assert.equal(e.get('.timed-guide-hint').textContent,e.context.BoxGame.mapPermission());
    e.button('返回').click();assert.equal(traveled,false);assert.equal(e.requests.length,1);
  }
  for(const interrupted of ['pagehide','other','station','guest','reopen','account']){
    const e=await setup().open();let trip;
    e.context.BoxSocial={goHome(options){trip=options;return true;},ownerForScene:()=>interrupted==='guest'?'1002':'1001'};
    e.button('车库').click();e.button('去车库').click();
    if(interrupted==='pagehide'){e.emit('pagehide');e.api.init({profile:e.profile});}
    if(interrupted==='other')e.scene('home');
    if(interrupted==='station'){const before=e.profile;e.setProfile({...before,server:2});e.setProfile(before);}
    if(interrupted==='account'){const before=e.profile;e.setProfile({...before,account:'1002'});e.setProfile(before);}
    if(interrupted==='reopen'){await e.open();e.api.close();}
    e.scene('garage');trip.onReady();
    assert.equal(e.api.visible,false,interrupted);assert.equal(e.requests.some(r=>r.url==='/api/garage/gifts'),false);
  }
});
test('新蛋、分享使者为真实入口，不合成奖品，不抢占仍在确认的回执',async()=>{
  const e=await setup().open();let seen;
  e.context.BoxHandbook={open(id){seen=id;}};
  e.button('新蛋').click();e.button('翻开手册').click();assert.equal(seen,'newcomer');assert.equal(e.api.visible,false);
  await e.open();e.context.BoxSocial={goHome({scene}){seen=scene;return true;}};
  e.button('小家').click();e.button('回小家').click();assert.equal(seen,'home');assert.equal(e.lastPost(),undefined);
  await e.open();const previous=e.button('车库');e.get('.timed-day-claim').click();
  previous.click();assert.equal(e.button('农场').disabled,true);
  grant(e,e.lastPost());await settle();
  assert.equal(e.button('车库').disabled,true);assert.equal(e.get('.timed-guide'),null);
  e.button('确定').click();e.button('确定').click();
  assert.equal(e.button('车库').disabled,false);
});

test('在线秒数推进保留原按钮；真正到达门槛才更新领取状态',async()=>{
  const e=await setup().open(),second=e.get('#timedEventsLayer').querySelectorAll('.timed-tier-claim')[1];
  const entry=e.button('小家');assert.equal(second.disabled,true);
  await e.refresh(online({onlineMs:14*60000,revision:2}));assert.equal(e.get('.timed-online-minutes').textContent,'14');
  assert.equal(e.button('小家'),entry);assert.equal(second.isConnected,true);
  await e.refresh(online({onlineMs:30*60000,revision:3}));assert.equal(second.isConnected,false);
  assert.equal(e.get('#timedEventsLayer').querySelectorAll('.timed-tier-claim')[1].disabled,false);
  assert.equal(e.lastPost(),undefined);
});
test('另一站台的旧列表不能覆盖已连接玩家的资料',async()=>{
  const e=setup();e.setProfile({...e.profile,server:1});await e.open();const saves=e.adoptions.length;
  await e.refresh(online(),{...e.profile,server:2});
  assert.equal(e.adoptions.length,saves);assert.equal(e.profile.server,1);assert.equal(e.get('.timed-day-claim').disabled,true);
  await e.refresh(online());assert.equal(e.get('.timed-day-claim').disabled,false);
});

function augustFixture(e){
 const start=Date.parse(DAY+'T00:00:00+08:00');
 const rewards=Array.from({length:7},(_,i)=>{
  const [kind,id,name,value]=i<2?['guard','60040002','小瓶药水',19]:i<5?['farm','speed-1h','快速菠菠生长剂',29]:
    ['spirit','summerNutrition','小型营养药剂',79];
  return {kind,id,name,value,quantity:1};
 });
 return {day:DAY,account:e.profile.account,mode:'replay',slot:1,start,end:start+7*86400000,streak:1,
   present:true,claimed:false,records:[],rewards};
}
test('八一赠礼 · 取消和过期按钮不发送，重试同一笔，当前活动的收据必须对应正确日历',async()=>{
 const e=setup();e.setProfile({...e.profile,server:1});
 const august=augustFixture(e);
 await e.open('online',online({august}));
 e.button('八一登录好礼').click();const first=e.button('免费领取');first.click();
 e.button('再想想').click();first.click();assert.equal(e.lastPost(),undefined);
 e.button('免费领取').click();const submit=e.button('确认领取');submit.click();submit.click();
 let req=e.lastPost();assert.equal(req.url,'/api/online-gifts/august');const {body}=req.options;
 assert.deepEqual({...body},{day:DAY,requestId:body.requestId,action:'claim',server:1,start:august.start,streak:1,confirmed:true});
 req.reject(Error('网络中断'));await settle();e.button('核对原单').click();
 req=e.lastPost();assert.deepEqual(req.options.body,body);
 const receipt={id:'hat-day',requestId:body.requestId,day:DAY,account:e.profile.account,server:1,at:TIME,action:'claim',streak:1,
   start:august.start,prize:august.rewards[0],stock:1};
 const profile={...e.profile,revision:2,inventory:{items:[...e.profile.inventory.items,['小瓶药水','60040002',3]]}};
 const reply=()=>({...e.data(online({august:{...august,records:[receipt],claimed:true}}),profile),replayed:true,receipt:structuredClone(receipt)});
 for(const mutate of [d=>d.receipt.stock++,d=>d.receipt.prize.name='大瓶药水',d=>d.onlineGifts.august.records[0].day='2026-10-05',
  d=>d.receipt.requestId='another',d=>d.onlineGifts.august.streak=7]){
  const data=reply();mutate(data);req.resolve(data);await settle();
  assert.equal(e.profile.revision,1);assert.ok(e.button('核对原单'));
  e.button('核对原单').click();req=e.lastPost();assert.deepEqual(req.options.body,body);
 }
 req.resolve(reply());await settle();assert.equal(e.profile.revision,2);
 assert.match(e.get('.august-card').textContent,/已领到小瓶药水/);assert.equal(e.button('免费领取'),undefined);
 e.button('返回每日礼包').click();assert.ok(e.get('.timed-day-claim'));assert.ok(e.get('.timed-tier-claim'));
});

test('八一赠礼 · 周期外先确认，跨零点更新不能沿用原来的确认键',async()=>{
 const e=setup();e.setProfile({...e.profile,server:1});
 const august={...augustFixture(e),mode:'ready',start:null,end:null,slot:0,streak:0};
 await e.open('online',online({august}));e.button('八一登录好礼').click();e.button('开始七天重温').click();
 const old=e.button('确定开始');assert.equal(e.lastPost(),undefined);
 const day='2026-10-07',time=TIME+86400000;
 await e.refresh(online({day,streakDays:2,august:{...august,day}}),e.profile,time);
 old.click();assert.equal(e.lastPost(),undefined);assert.ok(e.button('开始七天重温'));
 e.button('开始七天重温').click();e.button('确定开始').click();
 const body=e.lastPost().options.body;assert.equal(body.day,day);assert.equal(body.start,null);assert.equal(body.streak,0);
 e.scene('5');e.lastPost().reject(Error('断线'));await settle();assert.equal(e.get('.august-panel'),null);
});

test('精灵小屋侧栏读本人进度，静默更新不丢焦点，回到自己的小屋才打开对应面板',async()=>{
  const first={streakDays:1,claimed:false},claimed={...first,claimed:true};
  const sceneGifts={farm:first,garage:claimed,spiritRoom:{streakDays:0,claimed:false}};
  const e=await setup().open('online',online({sceneGifts}));
  assert.equal(e.button('车库').dataset.claimed,'1');
  assert.equal(e.button('农场').dataset.claimed,undefined);
  assert.equal(e.button('精灵').dataset.claimed,undefined);
  e.aria('精灵小屋每日礼包说明').click();
  const back=e.button('返回'),go=e.button('去精灵小屋');
  assert.equal(e.context.document.activeElement,back);
  assert.match(e.get('.timed-room-progress').textContent,/今天还没进过自家的精灵小屋/);
  go.focus();await e.refresh(online({sceneGifts:{...sceneGifts,spiritRoom:claimed}}));
  assert.equal(e.context.document.activeElement,go);
  assert.match(e.get('.timed-room-progress').textContent,/已连进 1 天.*普通礼包已领/);
  assert.equal(e.button('精灵').dataset.claimed,'1');
  let trip;
  e.context.BoxSocial={goHome(v){trip=v;return true;},ownerForScene:()=>e.profile.account};
  go.click();assert.equal(trip.scene,'spiritRoom');assert.equal(e.api.visible,false);
  e.scene('spiritRoom');trip.onReady();trip.onReady();
  assert.equal(e.api.mode,'spirit-gifts');assert.equal(e.requests.at(-1).url,'/api/spirits/gifts');
  assert.equal(e.requests.length,3);assert.equal(e.lastPost(),undefined);
  e.get('.timed-all-gifts').click();e.button('精灵').click();e.button('去精灵小屋').click();
  assert.equal(e.api.mode,'spirit-gifts');assert.equal(e.requests.length,5);assert.equal(e.lastPost(),undefined);
});
test('访友时先回本人精灵小屋，客房或失效的回调不向旧房间请求或代领',async()=>{
  for(const fail of ['owner','account','server','closed']){
    const e=setup();e.scene('spiritRoom');
    await e.open();let trip,owner='1002';
    e.context.BoxSocial={goHome(v){trip=v;return true;},ownerForScene:()=>owner};
    e.button('精灵').click();e.button('去精灵小屋').click();
    assert.equal(trip.scene,'spiritRoom');
    if(fail!=='owner')owner='1001';
    if(fail==='account')e.setProfile({...e.profile,account:'1002'});
    if(fail==='server')e.setProfile({...e.profile,server:20});
    if(fail==='closed')e.emit('pagehide');
    trip.onReady();assert.equal(e.requests.length,1);assert.equal(e.api.visible,false);
  }
});
test('旧在线面板可不带场景摘要，错误的已领标记或天数不能覆盖面板',async()=>{
  for(const row of [undefined,null,{claimed:true,streakDays:0},{claimed:1,streakDays:2},{claimed:false,streakDays:-2}]){
    const e=await setup().open();const ok={streakDays:2,claimed:false};
    await e.refresh(online({sceneGifts:{farm:ok,garage:ok,spiritRoom:row}}));
    assert.equal(e.button('精灵').dataset.claimed,undefined);
    assert.match(e.get('.timed-status').textContent,/状态暂时无法读取/);
    assert.equal(e.lastPost(),undefined);
  }
});
test('同日旧进度不抹掉已领，跨日新日历能清除昨天的礼包记号',async()=>{
  const first={streakDays:1,claimed:false},sceneGifts={farm:first,garage:first,spiritRoom:{...first,claimed:true}};
  const e=await setup().open('online',online({sceneGifts}));
  assert.equal(e.button('精灵').dataset.claimed,'1');
  const missing={...sceneGifts,spiritRoom:{streakDays:0,claimed:false}};
  await e.refresh(online({sceneGifts:missing}));
  assert.equal(e.button('精灵').dataset.claimed,'1');
  assert.match(e.get('.timed-status').textContent,/核对今天/);
  await e.refresh(online({day:'2026-10-07',sceneGifts:missing}),e.profile,TIME+86400000);
  assert.equal(e.button('精灵').dataset.claimed,undefined);
  assert.equal(e.get('.timed-status').hidden,true);
});
