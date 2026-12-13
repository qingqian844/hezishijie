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

test('garage and farm boards preserve the two source layouts, unknown scene state and no claim writes',async()=>{
  for(const [room,method,title,mode]of [['garage','openGarageGifts','小车礼包来蛋蛋','garage-gifts'],['farm','openFarmGifts','农场好礼送不停','farm-gifts']]){
    const e=setup();e.scene(room);e.api.init({profile:e.profile});const opening=e.api[method]();const read=e.requests.at(-1);assert.equal(read.url,'/api/online-gifts');assert.equal(read.options.adoptProfile,false);read.resolve(e.data(online({streakDays:82})));assert.equal(await opening,true);
    assert.equal(e.api.mode,mode);assert.equal(e.get('.timed-scene-gift-title').textContent,title);assert.equal(e.get('.timed-scene-gift-days').textContent,'未知');assert.equal(e.get('.timed-scene-gift-date').textContent,'当前日期：'+DAY);assert.equal(e.get('#timedEventsLayer').querySelectorAll('.timed-scene-gift-picture').length,4);assert.equal(e.get('#timedEventsLayer').querySelectorAll('.timed-scene-gift-badge').length,2);
    assert.equal(e.get('.timed-scene-gift-qualification').textContent,'另一档资格：未知');for(const claim of e.get('#timedEventsLayer').querySelectorAll('.timed-scene-gift-claim')){assert.equal(claim.disabled,true);claim.click();claim.fire('click');}assert.equal(e.lastPost(),undefined);assert.doesNotMatch(e.get('#timedEventsLayer').textContent,/已领取|82/);assert.equal(e.profile.coins,25);assert.equal(e.profile.inventory.items.length,7);
  }
});

test('scene boards reject the wrong scene or an absent account before any request',async()=>{
  for(const [room,method]of [['farm','openGarageGifts'],['garage','openFarmGifts'],['6','openGarageGifts']]){const e=setup();e.scene(room);e.api.init({profile:e.profile});assert.equal(await e.api[method](),false);assert.equal(e.requests.length,0);assert.equal(e.api.visible,false);}
  const e=setup();e.scene('farm');e.setProfile({...e.profile,account:''});assert.equal(await e.api.openFarmGifts(),false);assert.equal(e.requests.length,0);assert.equal(e.api.handleHotspot('garageDailyGift'),false);
});

test('read failure has a read-only retry and never replaces unknown status with a success stamp',async()=>{
  const e=setup();e.scene('garage');e.api.init({profile:e.profile});const opening=e.api.openGarageGifts();e.requests.at(-1).reject(Error('连接中断'));await opening;assert.equal(e.get('.timed-scene-gift-days').textContent,'未知');assert.equal(e.get('.timed-scene-gift-date').textContent,'正在核对当前账号…');assert.match(e.get('#timedStatus').textContent,/连接中断/);
  e.button('重新读取').click();assert.equal(e.requests.at(-1).url,'/api/online-gifts');e.requests.at(-1).resolve(e.data(online()));await settle();assert.equal(e.get('.timed-scene-gift-date').textContent,'当前日期：'+DAY);assert.equal(e.get('.timed-scene-gift-retry'),null);assert.equal(e.get('#timedStatus').hidden,true);assert.equal(e.lastPost(),undefined);
});

test('foreign account or fabricated online reward response is rejected by the scene board',async()=>{
  for(const bad of ['foreign','claimed','reward']){const e=setup();e.scene('farm');e.api.init({profile:e.profile});const opening=e.api.openFarmGifts();const value=online();if(bad==='claimed')value.tiers[0].claimed=true;if(bad==='reward')value.tiers[1].reward={coins:999};e.requests.at(-1).resolve(e.data(value,bad==='foreign'?{...e.profile,account:'1009'}:e.profile));await opening;assert.equal(e.adoptions.length,0);assert.equal(e.get('.timed-scene-gift-date').textContent,'正在核对当前账号…');assert.equal(e.get('.timed-scene-gift-days').textContent,'未知');assert.equal(e.lastPost(),undefined);assert.ok(e.get('#timedStatus').textContent);}
});

test('switching from garage to farm cannot adopt or display a delayed garage response',async()=>{
  const e=setup();e.scene('garage');e.api.init({profile:e.profile});const first=e.api.openGarageGifts(),old=e.requests.at(-1);e.scene('farm');const second=e.api.openFarmGifts(),current=e.requests.at(-1);old.resolve(e.data(online({day:'2026-10-05',streakDays:999})));await first;assert.equal(e.adoptions.length,0);assert.equal(e.get('.timed-scene-gift-title').textContent,'农场好礼送不停');current.resolve(e.data(online()));await second;assert.equal(e.get('.timed-scene-gift-date').textContent,'当前日期：'+DAY);assert.doesNotMatch(e.get('#timedEventsLayer').textContent,/999/);assert.equal(e.intervals.size,1);assert.equal(e.lastPost(),undefined);
});

test('close, Escape, pagehide, scene and account change clear pending scene-board requests and timers',async()=>{
  for(const leave of [e=>e.api.close(),e=>e.get('#timedEventsLayer').fire('keydown',{key:'Escape'}),e=>e.emit('pagehide'),e=>e.scene('home'),e=>e.setProfile({...e.profile,account:'1009',revision:1,coins:9})]){
    const e=setup();e.scene('garage');e.api.init({profile:e.profile});const original=structuredClone(e.profile),opening=e.api.openGarageGifts(),read=e.requests.at(-1);leave(e);read.resolve(e.data(online(),original));await opening;assert.equal(e.api.visible,false);assert.equal(e.get('#timedEventsLayer'),null);assert.equal(e.timers.size,0);assert.equal(e.intervals.size,0);assert.equal(e.adoptions.length,0);assert.equal(e.lastPost(),undefined);
  }
  const e=setup();e.scene('farm');e.api.init({profile:e.profile});const opening=e.api.openFarmGifts();e.requests.at(-1).resolve(e.data(online()));await opening;e.aria('关闭农场好礼送不停').click();assert.equal(e.api.visible,false);assert.equal(e.intervals.size,0);
});

test('existing generic online gift and desert ice entries retain their separate modes and requests',async()=>{
  const e=setup();e.scene('garage');e.api.init({profile:e.profile});assert.equal(e.api.handleHotspot('gift'),true);assert.equal(e.requests.at(-1).url,'/api/online-gifts');e.requests.at(-1).resolve(e.data(online()));await settle();assert.equal(e.api.mode,'online');assert.equal(e.get('.timed-scene-gift-title'),null);assert.equal(e.get('.timed-online-title').textContent,'每日报到领好礼');
  e.scene('6');const opening=e.api.openIce();assert.equal(e.requests.at(-1).url,'/api/timed-events');e.requests.at(-1).resolve(e.data(events()));await opening;assert.equal(e.api.mode,'ice');assert.equal(e.get('#timedIceClaim').disabled,false);assert.equal(e.get('.timed-scene-gift-title'),null);
});

test('server login streak, browser time and unrelated fields never synthesize scene-entry days or qualification',async()=>{
  const e=setup();e.scene('farm');e.api.init({profile:e.profile});const opening=e.api.openFarmGifts();e.requests.at(-1).resolve(e.data(online({streakDays:400,garageDays:1,farmDays:2,claimed:true,vip:true})));await opening;e.tick(86400000);assert.equal(e.get('.timed-scene-gift-days').textContent,'未知');assert.equal(e.get('.timed-scene-gift-qualification').textContent,'另一档资格：未知');assert.deepEqual(e.get('#timedEventsLayer').querySelectorAll('.timed-scene-gift-claim-state').map(row=>row.textContent),['领取状态：未知','领取状态：未知']);
  e.runTimer(15000);assert.equal(e.requests.at(-1).url,'/api/online-gifts');e.requests.at(-1).resolve(e.data(online({day:'2026-10-07',streakDays:401})));await settle();assert.equal(e.get('.timed-scene-gift-date').textContent,'当前日期：2026-10-07');assert.equal(e.get('.timed-scene-gift-days').textContent,'未知');assert.equal(e.lastPost(),undefined);
});

test('six frozen runtime PNGs match provenance hashes and preserve actual RGBA source crops',()=>{
  const project=path.resolve(__dirname,'..'),provenance=require('./fixtures/gift-assets.json')['scene-gifts'];assert.equal(provenance.records.length,6);
  for(const record of provenance.records){
    const asset=fs.readFileSync(path.join(project,record.asset));assert.equal(createHash('sha256').update(asset).digest('hex'),record.assetSHA256);
    // Original art is intentionally absent from distribution checkouts.
    const raw=path.join(process.env.HEZI_ART_ROOT||project,record.sourceCopy);
    if(process.env.HEZI_ART_ROOT||fs.existsSync(raw))assert.equal(createHash('sha256').update(fs.readFileSync(raw)).digest('hex'),record.sourceSHA256);
    assert.equal(asset.subarray(1,4).toString(),'PNG');assert.equal(asset[25],6);assert.equal(asset.readUInt32BE(16),record.size[0]);assert.equal(asset.readUInt32BE(20),record.size[1]);assert.deepEqual(record.alphaRange,[0,255]);assert.match(record.transform,/no filters/);
  }
  assert.match(provenance.boundary,/not recovered original/);assert.match(provenance.boundary,/no entitlement/);
});
