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

function board(e,scene='farm',options={}){
  const days=options.days??1,claimed=options.claimed===true;
  const prizes=n=>scene==='garage'?[{id:'energy',quantity:500},{id:'wrenches',quantity:1}]:
    [{id:'22000001',quantity:2},...(n>1?[{id:'22000005',quantity:2}]:[])];
  return {profile:{...e.profile,scene,visitOwner:e.profile.account,revision:e.profile.revision+1},serverTime:TIME,
    sceneGifts:{scene,day:DAY,timezone:'Asia/Shanghai',revision:claimed?2:1,streakDays:days,
      inScene:true,claimed,canClaim:!claimed,claimId:claimed?'receipt':null,today:prizes(days),tomorrow:prizes(days+1)}};
}
function ackBoard(e,req,scene='farm',days=1){
  const data=board(e,scene,{days,claimed:true});
  data.receipt={scene,day:DAY,id:'receipt',requestId:req.options.body.requestId,claimedAt:TIME,items:structuredClone(data.sceneGifts.today)};
  return data;
}
async function openBoard(e,scene='farm',days=1){
  e.scene(scene);e.api.init({profile:e.profile});const job=e.api.open(scene+'-gifts');
  e.requests.at(-1).resolve(board(e,scene,{days}));await job;
}
test('garage and farm use independent calendars: preview, submit only the day, stamp after acknowledgement, refresh real stock',async()=>{
  for(const [room,days,title,preview,amount] of [['farm',1,'农场好礼送不停','棉花种子 ×2',1],['farm',2,'农场好礼送不停','苹果种子 ×2',2],['garage',1,'小车礼包来蛋蛋','能量 ×500',2]]){
    const e=setup();let refreshes=0;
    e.context[room==='farm'?'BoxFarm':'BoxGarageGrowth']={active:true,refresh(){refreshes++;}};
    await openBoard(e,room,days);const read=e.requests[0];
    assert.equal(read.url,'/api/'+room+'/gifts');assert.equal(read.options.adoptProfile,false);
    assert.equal(e.api.mode,room+'-gifts');assert.equal(e.get('.timed-scene-gift-title').textContent,title);
    assert.equal(e.get('.timed-scene-gift-days').textContent,String(days));assert.equal(e.get('.timed-scene-gift-date').textContent,'当前日期：'+DAY);
    const all=k=>e.get('#timedEventsLayer').querySelectorAll('.'+k);
    assert.equal(all('timed-scene-gift-picture').length,4);assert.equal(all('timed-scene-gift-badge').length,2);
    assert.equal(all('timed-board-peek').length,2);assert.ok(all('timed-board-tip')[0].textContent.includes(preview));
    assert.ok(all('timed-board-tip')[1].textContent.includes(room==='farm'?'苹果种子':'扳手'));
    assert.equal(e.get('.timed-scene-gift-qualification').textContent,'另一档资格：未知');
    const [ordinary,other]=all('timed-scene-gift-claim');
    assert.equal(other.disabled,true);other.fire('click');assert.equal(e.lastPost(),undefined);
    assert.equal(ordinary.disabled,false);ordinary.click();ordinary.fire('click');
    const req=e.lastPost();assert.equal(e.requests.length,2);assert.equal(req.url,read.url+'/claim');
    assert.deepEqual(Object.keys(req.options.body).sort(),['day','requestId']);assert.equal(req.options.body.day,DAY);
    assert.equal(e.get('.timed-board-stamp'),null);assert.equal(refreshes,0);
    req.resolve(ackBoard(e,req,room,days));await settle();
    assert.equal(e.get('.timed-board-stamp').textContent,'已领取');assert.equal(all('timed-board-plus').length,amount);
    assert.equal(e.get('.timed-scene-gift-claim').disabled,true);assert.equal(refreshes,1);
    assert.equal(e.profile.coins,25);assert.equal(e.profile.inventory.items.length,7);
  }
});
test('bad receipt or lost response keeps same ticket, no false stamp; stale reads cannot undo the stamp',async()=>{
  const e=setup();await openBoard(e);const claim=()=>{e.get('.timed-scene-gift-claim').click();return e.lastPost();};
  const lost=claim();lost.reject(Error('网络连接中断'));await settle();
  const wrong=claim(),data=ackBoard(e,wrong);data.receipt.items[0].quantity=100;
  wrong.resolve(data);await settle();assert.equal(e.get('.timed-board-stamp'),null);
  const retry=claim();assert.equal(retry.options.body.requestId,lost.options.body.requestId);
  retry.resolve({...ackBoard(e,retry),replayed:true});await settle();assert.ok(e.get('.timed-board-stamp'));
  const refresh=e.api.refresh();e.requests.at(-1).resolve(board(e));await settle();
  e.requests.at(-1).resolve(board(e));await refresh;assert.ok(e.get('.timed-board-stamp'));
});
test('foreign visit, old room and stale player cannot turn a late write into an award',async()=>{
  const e=setup();e.context.BoxSocial={ownerForScene:()=> '1002'};await openBoard(e);
  e.get('.timed-scene-gift-claim').fire('click');assert.equal(e.lastPost(),undefined);
  for(const leave of [x=>x.api.close(),x=>x.scene('garage'),x=>x.setProfile({...x.profile,account:'1002'})]){
    const x=setup();await openBoard(x);x.get('.timed-scene-gift-claim').click();
    const req=x.lastPost(),data=ackBoard(x,req);leave(x);req.resolve(data);await settle();
    assert.equal(x.adoptions.length,1);assert.equal(x.api.visible,false);
  }
});

test('scene boards reject the wrong scene or an absent account before any request',async()=>{
  for(const [room,method]of [['farm','openGarageGifts'],['garage','openFarmGifts'],['6','openGarageGifts']]){const e=setup();e.scene(room);e.api.init({profile:e.profile});assert.equal(await e.api[method](),false);assert.equal(e.requests.length,0);assert.equal(e.api.visible,false);}
  const e=setup();e.scene('farm');e.setProfile({...e.profile,account:''});assert.equal(await e.api.openFarmGifts(),false);assert.equal(e.requests.length,0);assert.equal(e.api.handleHotspot('garageDailyGift'),false);
});

test('read failure has a read-only retry and never replaces unknown status with a success stamp',async()=>{
  const e=setup();e.scene('garage');e.api.init({profile:e.profile});const opening=e.api.openGarageGifts();e.requests.at(-1).reject(Error('连接中断'));await opening;assert.equal(e.get('.timed-scene-gift-days').textContent,'未知');assert.equal(e.get('.timed-scene-gift-date').textContent,'正在核对当前账号…');assert.match(e.get('#timedStatus').textContent,/连接中断/);
  e.button('重新读取').click();assert.equal(e.requests.at(-1).url,'/api/garage/gifts');e.requests.at(-1).resolve(board(e,'garage'));await settle();assert.equal(e.get('.timed-scene-gift-date').textContent,'当前日期：'+DAY);assert.equal(e.get('.timed-scene-gift-retry'),null);assert.equal(e.get('#timedStatus').hidden,true);assert.equal(e.lastPost(),undefined);
});

test('foreign account or fabricated scene reward response is rejected by the scene board',async()=>{
  for(const bad of ['foreign','claimed','reward']){const e=setup();e.scene('farm');e.api.init({profile:e.profile});const opening=e.api.openFarmGifts();const value=board(e);if(bad==='claimed')value.sceneGifts.claimed=true;if(bad==='reward')value.sceneGifts.tomorrow[0].quantity=999;if(bad==='foreign')value.profile.account='1009';e.requests.at(-1).resolve(value);await opening;assert.equal(e.adoptions.length,0);assert.equal(e.get('.timed-scene-gift-date').textContent,'正在核对当前账号…');assert.equal(e.get('.timed-scene-gift-days').textContent,'未知');assert.equal(e.lastPost(),undefined);assert.ok(e.get('#timedStatus').textContent);}
});

test('switching from garage to farm cannot adopt or display a delayed garage response',async()=>{
  const e=setup();e.scene('garage');e.api.init({profile:e.profile});const first=e.api.openGarageGifts(),old=e.requests.at(-1);e.scene('farm');const second=e.api.openFarmGifts(),current=e.requests.at(-1);old.resolve(e.data(online({day:'2026-10-05',streakDays:999})));await first;assert.equal(e.adoptions.length,0);assert.equal(e.get('.timed-scene-gift-title').textContent,'农场好礼送不停');current.resolve(board(e));await second;assert.equal(e.get('.timed-scene-gift-date').textContent,'当前日期：'+DAY);assert.doesNotMatch(e.get('#timedEventsLayer').textContent,/999/);assert.equal(e.intervals.size,1);assert.equal(e.lastPost(),undefined);
});

test('close, Escape, pagehide, scene and account change clear pending scene-board requests and timers',async()=>{
  for(const leave of [e=>e.api.close(),e=>e.get('#timedEventsLayer').fire('keydown',{key:'Escape'}),e=>e.emit('pagehide'),e=>e.scene('home'),e=>e.setProfile({...e.profile,account:'1009',revision:1,coins:9})]){
    const e=setup();e.scene('garage');e.api.init({profile:e.profile});const original=structuredClone(e.profile),opening=e.api.openGarageGifts(),read=e.requests.at(-1);leave(e);read.resolve(e.data(online(),original));await opening;assert.equal(e.api.visible,false);assert.equal(e.get('#timedEventsLayer'),null);assert.equal(e.timers.size,0);assert.equal(e.intervals.size,0);assert.equal(e.adoptions.length,0);assert.equal(e.lastPost(),undefined);
  }
  const e=setup();e.scene('farm');e.api.init({profile:e.profile});const opening=e.api.openFarmGifts();e.requests.at(-1).resolve(board(e));await opening;e.aria('关闭农场好礼送不停').click();assert.equal(e.api.visible,false);assert.equal(e.intervals.size,0);
});

test('existing generic online gift and desert ice entries retain their separate modes and requests',async()=>{
  const e=setup();e.scene('garage');e.api.init({profile:e.profile});assert.equal(e.api.handleHotspot('gift'),true);assert.equal(e.requests.at(-1).url,'/api/online-gifts');e.requests.at(-1).resolve(e.data(online()));await settle();assert.equal(e.api.mode,'online');assert.equal(e.get('.timed-scene-gift-title'),null);assert.equal(e.get('.timed-online-title').textContent,'每日报到领好礼');
  e.scene('6');const opening=e.api.openIce();assert.equal(e.requests.at(-1).url,'/api/timed-events');e.requests.at(-1).resolve(e.data(events()));await opening;assert.equal(e.api.mode,'ice');assert.equal(e.get('#timedIceClaim').disabled,false);assert.equal(e.get('.timed-scene-gift-title'),null);
});

test('server login streak, browser time and unrelated fields never synthesize scene-entry days or qualification',async()=>{
  const e=setup();e.scene('farm');e.api.init({profile:e.profile});const opening=e.api.openFarmGifts();e.requests.at(-1).resolve(e.data(online({streakDays:400,garageDays:1,farmDays:2,claimed:true,vip:true})));await opening;e.tick(86400000);assert.equal(e.get('.timed-scene-gift-days').textContent,'未知');assert.equal(e.get('.timed-scene-gift-qualification').textContent,'另一档资格：未知');assert.deepEqual(e.get('#timedEventsLayer').querySelectorAll('.timed-scene-gift-claim-state').map(row=>row.textContent),['领取状态：未知','领取状态：未知']);
  e.runTimer(15000);assert.equal(e.requests.at(-1).url,'/api/farm/gifts');e.requests.at(-1).resolve(e.data(online({day:'2026-10-07',streakDays:401})));await settle();assert.equal(e.get('.timed-scene-gift-date').textContent,'正在核对当前账号…');assert.equal(e.get('.timed-scene-gift-days').textContent,'未知');assert.equal(e.lastPost(),undefined);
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

test('快速切进农场先等场景对齐，离开则不启动旧房间的读取',async()=>{
  for(const interruption of ['none','close','away','station','disconnect']){
    const e=setup();let finish,cancel,current;
    e.context.BoxOnline={ensureSceneProfile({isCurrent}){
      current=isCurrent;return new Promise((resolve,reject)=>{finish=resolve;cancel=reject;});
    }};
    e.scene('farm');e.api.init({profile:e.profile});const opening=e.api.openFarmGifts();
    assert.equal(current(),true);assert.equal(e.requests.length,0);
    if(interruption==='close')e.api.close();
    if(interruption==='away')e.scene('2');
    if(interruption==='station')e.setProfile({...e.profile,server:2});
    if(interruption==='disconnect')cancel(Error('站台断开'));else finish();
    await settle();
    if(interruption==='none'){
      assert.equal(e.requests[0].url,'/api/farm/gifts');e.requests[0].resolve(board(e));await opening;
      assert.equal(e.get('.timed-scene-gift-claim').disabled,false);
    }else{
      await opening;assert.equal(e.requests.length,0);
      if(interruption==='disconnect')assert.ok(e.get('.timed-scene-gift-retry'));
      else assert.equal(e.api.visible,false);
    }
  }
});

function farmGift(e,{claimed=false,extra=false,day=1}={}){
 const data=board(e,'farm',{claimed,days:day});
 data.sceneGifts.envoy={claimed:extra,canClaim:!extra,claimId:extra?'star':null,expiresAt:TIME+3600000,
  today:[{id:'22000022',quantity:day}],tomorrow:[{id:'22000022',quantity:day+1}]};
 return data;
}
async function openFarmGift(e){
 e.setProfile({...e.profile,server:1,scene:'farm'});e.scene('farm');e.api.init({profile:e.profile});
 const show=e.api.openFarmGifts();e.requests.at(-1).resolve(farmGift(e));await show;
}
test('密使礼包单独预览与确认，亚毫秒浏览器时钟不阻止领取，两档重发不串单',async()=>{
 const e=setup();await openFarmGift(e);
 const list=()=>e.get('#timedEventsLayer').querySelectorAll('.timed-scene-gift-claim');
 assert.equal(e.get('#timedEventsLayer').querySelectorAll('.timed-board-peek').length,4);
 e.tick(15.625);list()[1].click();const first=e.lastPost();assert.ok(first);
 assert.deepEqual({...first.options.body},{day:DAY,tier:'envoy',server:1,requestId:first.options.body.requestId});
 first.reject(Error('offline'));await settle();
 list()[0].click();const second=e.lastPost();assert.notEqual(second.options.body.requestId,first.options.body.requestId);
 assert.equal(second.options.body.tier,undefined);
 const result=ackBoard(e,second);result.sceneGifts.envoy=farmGift(e).sceneGifts.envoy;
 second.resolve(result);await settle();
 assert.ok(list()[0].disabled&&!list()[1].disabled);assert.equal(list()[1].textContent,'核对领取');
 list()[1].click();assert.equal(e.lastPost().options.body.requestId,first.options.body.requestId);
 const paid=farmGift(e,{claimed:true,extra:true});
 paid.receipt={id:'star',day:DAY,tier:'envoy',server:1,scene:'farm',requestId:first.options.body.requestId,
  items:paid.sceneGifts.envoy.today,claimedAt:TIME};
 e.lastPost().resolve(paid);await settle();
 assert.equal(e.get('#timedEventsLayer').querySelectorAll('.timed-board-stamp').length,2);
 assert.ok(list().every(el=>el.disabled));
});
test('密使到期暂停领取，跨站回执、普通档回执和虚报种子均不能盖章',async()=>{
 const expired=setup();await openFarmGift(expired);expired.tick(3600000);
 assert.equal(expired.get('.timed-envoy-claim').disabled,true);assert.equal(expired.lastPost(),undefined);
 for(const patch of [{tier:undefined},{server:2},{items:[{id:'22000022',quantity:5}]},{id:'receipt'}]){
  const e=setup();await openFarmGift(e);
  e.get('.timed-envoy-claim').click();const req=e.lastPost(),data=farmGift(e,{extra:true});
  data.receipt={id:'star',day:DAY,tier:'envoy',server:1,scene:'farm',requestId:req.options.body.requestId,
   items:data.sceneGifts.envoy.today,claimedAt:TIME,...patch};
  req.resolve(data);await settle();assert.equal(e.get('.timed-board-stamp'),null);
  assert.equal(e.get('.timed-envoy-claim').textContent,'核对领取');
 }
});

function nurseryBoard(e,{extra=false,claimed=false}={}){
 const data=board(e,'spiritRoom',{claimed}),g=data.sceneGifts;
 g.today=[{id:'spring',quantity:1}];g.tomorrow=[...g.today,{id:'leaf',quantity:1}];
 g.envoy={claimed:extra,canClaim:!extra,expiresAt:TIME+1000,claimId:extra?'envoy':null,
  today:[{id:'berry',quantity:1}],tomorrow:[{id:'berry',quantity:1},{id:'vitality',quantity:1}]};
 return data;
}
async function openNursery(e,change=()=>{}){
 e.setProfile({...e.profile,server:1,scene:'spiritRoom',inventory:{spirits:[{location:'bag'}]}});
 e.scene('spiritRoom');e.api.init({profile:e.profile});
 const show=e.api.openSpiritGifts(),data=nurseryBoard(e);change(data.sceneGifts);
 assert.equal(e.requests.at(-1).url,'/api/spirits/gifts');
 e.requests.at(-1).resolve(data);await show;
}
test('精灵小屋预览药品、当日回执与药品背包互通，不打开车库或使用旧按钮',async()=>{
 const e=setup(),opened=[];let garage=0;
 e.context.BoxGarageGrowth={refresh(){garage++;}};
 e.context.BoxCompanions={openMedicines:id=>opened.push(id)};
 await openNursery(e);
 assert.match(e.get('.timed-scene-gift-title').textContent,/精灵小屋/);
 assert.match(e.get('.timed-board-tip').textContent,/蓝泉水/);
 const take=e.aria('领取今日礼包');
 take.click();const req=e.lastPost();assert.equal(req.url,'/api/spirits/gifts/claim');
 const body=req.options.body;assert.deepEqual({...body},{requestId:body.requestId,day:DAY,server:1});
 const data=nurseryBoard(e,{claimed:true});
 data.receipt={...body,id:'receipt',scene:'spiritRoom',items:data.sceneGifts.today,claimedAt:TIME};req.resolve(data);await settle();
 assert.equal(garage,0);assert.equal(e.get('.timed-status').hidden,true);
 take.fire('click');assert.equal(e.lastPost(),req);assert.equal(e.get('.timed-board-stamp').textContent,'已领取');
 e.button('查看药品').click();assert.deepEqual(opened,['spring']);assert.equal(e.api.visible,false);
});
test('药品礼包缺密使档、混进种子、数量不符或回传站台不一致时不显示成功',async()=>{
 for(const corrupt of [g=>delete g.envoy,g=>g.today[0].id='22000022',g=>g.envoy.today[0].quantity=3]){
  const e=setup();await openNursery(e,corrupt);assert.equal(e.get('.timed-scene-gift-days').textContent,'未知');
  assert.equal(e.get('.timed-board-stamp'),null);assert.equal(e.get('.timed-scene-gift-claim').disabled,true);
 }
 const e=setup();await openNursery(e);e.aria('领取今日礼包').click();const req=e.lastPost(),data=nurseryBoard(e,{claimed:true});
 data.receipt={...req.options.body,id:'receipt',scene:'spiritRoom',items:data.sceneGifts.today,claimedAt:TIME,server:2};
 req.resolve(data);await settle();assert.equal(e.get('.timed-board-stamp'),null);
});

function carBoard(e,{claimed=false,extra=false,legacy=false}={}){
  const data=board(e,'garage',{days:2,claimed}),g=data.sceneGifts;
  const prize=(energy,n)=>[{id:'energy',quantity:energy},{id:'wrenches',quantity:n}];
  g.today=prize(500,legacy?1:2);g.tomorrow=prize(500,3);
  g.envoy={claimed:extra,canClaim:!extra,expiresAt:TIME+60000,claimId:extra?'gold':null,
    today:prize(1000,3),tomorrow:prize(1000,4)};
  return data;
}
async function openCar(e,options){
  e.setProfile({...e.profile,server:20,scene:'garage'});e.scene('garage');e.api.init({profile:e.profile});
  const read=e.api.openGarageGifts();e.requests.at(-1).resolve(carBoard(e,options));await read;
}
test('车库连续两天预览四份物品，密使礼带站台，普通礼仍兼容旧请求',async()=>{
  const e=setup();let visits=0;e.context.BoxGarageGrowth={refresh(){visits++;}};await openCar(e);
  const all=k=>e.get('#timedEventsLayer').querySelectorAll('.'+k);
  assert.match(e.get('.timed-scene-gift-note').textContent,/本机规则/);
  assert.deepEqual(all('timed-board-tip').map(el=>el.textContent.match(/扳手 ×(\d)/)[1]),['2','3','3','4']);
  e.get('.timed-envoy-claim').click();const req=e.lastPost();
  assert.equal(req.url,'/api/garage/gifts/claim');
  assert.deepEqual({...req.options.body},{requestId:req.options.body.requestId,day:DAY,tier:'envoy',server:20});
  const reply=carBoard(e,{extra:true});
  reply.receipt={...req.options.body,claimedAt:TIME,id:'gold',scene:'garage',items:reply.sceneGifts.envoy.today};
  req.resolve(reply);await settle();
  assert.equal(visits,1);assert.equal(all('timed-envoy-stamp').length,1);
  assert.equal(e.get('.timed-scene-gift-claim').disabled,false);
  e.get('.timed-scene-gift-claim').click();const plain=e.lastPost();
  assert.deepEqual(Object.keys(plain.options.body).sort(),['day','requestId']);
  const paid=carBoard(e,{extra:true,claimed:true});
  paid.receipt={...plain.options.body,claimedAt:TIME,id:'receipt',scene:'garage',items:paid.sceneGifts.today};
  plain.resolve(paid);await settle();
  assert.equal(visits,2);assert.equal(all('timed-board-stamp').length,2);
  assert.ok(all('timed-scene-gift-claim').every(el=>el.disabled));
});

test('车库旧档只允许已领的历史数量，普通新回执少扳手、密使串站或少能量都不盖章',async()=>{
  const old=setup();await openCar(old,{claimed:true,legacy:true});
  assert.match(old.get('.timed-board-tip').textContent,/扳手 ×1/);assert.ok(old.get('.timed-board-stamp'));
  assert.equal(old.get('.timed-envoy-claim').disabled,false);
  const wrong=setup();await openCar(wrong,{legacy:true});assert.ok(wrong.button('重新读取'));
  for(const bad of ['ordinary','energy','station']){
    const e=setup();await openCar(e);
    const plain=bad==='ordinary';
    e.get(plain?'.timed-scene-gift-claim':'.timed-envoy-claim').click();const req=e.lastPost();
    const reply=carBoard(e,{claimed:plain,legacy:plain,extra:!plain});
    const row=plain?reply.sceneGifts:reply.sceneGifts.envoy;
    reply.receipt={...req.options.body,claimedAt:TIME,id:row.claimId,scene:'garage',items:structuredClone(row.today)};
    if(bad==='energy')reply.receipt.items[0].quantity=500;
    if(bad==='station')reply.receipt.server=1;
    req.resolve(reply);await settle();assert.equal(e.get('.timed-board-stamp'),null);
  }
});
