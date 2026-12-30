const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const source=readFileSync(join(__dirname,'../public/legacy/local-dream.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function setup(wings=[],packs=[],rules={maxTextLength:50},flight,envoyFlight,capsuleFlight){
  let profile={account:'1234561',name:'梦想盒子',coins:3000,revision:0},host=profile.account,next=0,deferReads=false;
  const listeners={},timers=new Map(),requests=[],deferred=[],world=new Map();
  const blank=account=>({owner:{account,name:account===profile.account?profile.name:'好友'},planted:false,text:null,height:0,stage:{id:'seed'},bubble:null,viewer:{account:profile.account,canPlant:account===profile.account,canWater:false,canPop:false,dreamValue:0}});
  world.set(profile.account,blank(profile.account));world.set('1234562',blank('1234562'));
  function all(node){return node.children.flatMap(child=>[child,...all(child)]);}
  function matches(node,s){return s.startsWith('#')?node.id===s.slice(1):s.startsWith('.')?node.className.split(/\s+/).includes(s.slice(1)):node.tagName===s;}
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.parentNode=null;this.className='';this.id='';this._text='';this.attributes={};this.dataset={};this.style={};this.events={};this.disabled=false;this.inert=false;this.value='';this.isConnected=false;this.classList={toggle:(name,yes)=>{const set=new Set(this.className.split(/\s+/).filter(Boolean));if(yes===undefined)yes=!set.has(name);yes?set.add(name):set.delete(name);this.className=[...set].join(' ');}};}
    get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}set textContent(value){this._text=String(value);this.replaceChildren();}
    append(...nodes){for(const node of nodes){node.parentNode=this;node.isConnected=this.isConnected;this.children.push(node);}}
    replaceChildren(...nodes){for(const child of this.children){child.parentNode=null;child.isConnected=false;}this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(x=>x!==this);this.parentNode=null;this.isConnected=false;}
    setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k];}
    contains(node){return this===node||all(this).includes(node);}
    querySelectorAll(selector){return all(this).filter(node=>selector.split(',').some(s=>matches(node,s)));}querySelector(s){return this.querySelectorAll(s)[0]||null;}
    addEventListener(name,fn){(this.events[name]??=[]).push(fn);}focus(){document.activeElement=this;}
    fire(name,data={}){for(const fn of this.events[name]||[])fn({target:this,key:'',preventDefault(){},stopPropagation(){},...data});}
    click(){if(!this.disabled&&!this.inert)this.fire('click');}
  }
  const body=new Element('body');body.isConnected=true;const map=new Element('div');map.id='mapContainer';body.append(map);
  const document={body,hidden:false,activeElement:body,createElement:tag=>new Element(tag),querySelector:s=>body.querySelector(s)};
  const catalog={wings,packs,flight,envoyFlight,capsuleFlight,source:{title:'梦想之藤',subtitle:'每个人都有一个梦想',prompt:'小盒子，写下梦想',confirmation:'梦想写好啦，就不能修改了，确定要提交吗？'},rules};
  const context={document,console,crypto:require('node:crypto'),setInterval(fn){const id=++next;timers.set(id,{kind:'interval',fn});return id;},clearInterval(id){timers.delete(id);},setTimeout(fn,delay){const id=++next;timers.set(id,{kind:'timeout',fn,delay});return id;},clearTimeout(id){timers.delete(id);},addEventListener(name,fn){(listeners[name]??=[]).push(fn);},removeEventListener(name,fn){listeners[name]=(listeners[name]||[]).filter(x=>x!==fn);},BoxScenes:{current:'home'},BoxSocial:{ownerForScene:()=>host}};
  function adopt(p){if(p.revision>=profile.revision)profile=p;return profile;}
  context.BoxAPI={getProfile:()=>profile,adopt,request(url,options={}){
    const req={url,options};requests.push(req);
    if(url==='/api/dream/catalog')return Promise.resolve(catalog);
    if(options.method==='POST'||deferReads){return new Promise((resolve,reject)=>{req.resolve=data=>{if(data.profile&&options.adoptProfile!==false)adopt(data.profile);resolve(data);};req.reject=reject;deferred.push(req);});}
    const owner=new URL(url,'http://local').searchParams.get('owner')||profile.account;return Promise.resolve({profile:{...profile},dream:structuredClone(world.get(owner)),serverTime:1000});
  }};
  context.window=context;vm.runInNewContext(source,context,{filename:'local-dream.js'});
  return {api:context.BoxDream,context,requests,deferred,world,timers,document,get:s=>body.querySelector(s),get profile(){return profile;},setHost(v){host=v;},deferReads(v){deferReads=v;},async init(){context.BoxDream.init();await settle();},async open(){const opened=context.BoxDream.open();await settle();return opened;},ack(req,dream,extra={}){req.resolve({profile:{...profile,revision:profile.revision+1},dream:structuredClone(dream),serverTime:1000,...extra});}};
}

async function capsulePage({amount=321,trial=false,offer={},station=3,scene='home'}={}){
  const {flight,envoyFlight,capsuleFlight}=(await import('../server/dream-catalog.mjs')).dreamCatalog();
  const x=setup([],[],{},flight,envoyFlight,offer?{...capsuleFlight,...offer}:undefined);
  const d=x.world.get(x.profile.account),day=Date.UTC(2026,9,6,16),btn=s=>x.get('.dream-flight-'+s);
  Object.assign(x.profile,{scene,server:station,visitOwner:x.profile.account});
  x.context.BoxScenes.current=scene;
  d.viewer.dreamValue=amount;d.viewer.flight={day,nextDay:day+86400000,chance:trial?100:90};
  if(trial)d.viewer.trial={expiresAt:day+3600000,min:5,max:10};
  await x.init();await x.api.openWings();btn('open').click();
  const choose=()=>x.get('.dream-choose-capsule')?.click();
  const commit=()=>{btn('start').click();btn('yes').click();return x.deferred.at(-1);};
  function result(req,won=true){
    const {requestId,chance}=req.options.body,receiptId=require('node:crypto').randomUUID(),t=day+10000;
    const flight={id:'capsule',day,chance,requestId,receiptId,won,before:amount,balance:amount-(won?300:0),
      spent:won?300:0,materials:[],capsuleCoins:won?3:0,...(trial?{usedAt:t,trialUntil:d.viewer.trial.expiresAt}:{})};
    const dream=structuredClone(d);dream.viewer.flight.last={...flight};dream.viewer.dreamValue=flight.balance;
    return {dream,receiptId,flight,serverTime:t,replayed:false,profile:{...x.profile,revision:x.profile.revision+1}};
  }
  return {x,d,btn,day,choose,commit,result};
}
test('梦想放飞 · 扭蛋币预览和取消不写，连按只有一单，密使仍得三枚，仅手点才去道场',async()=>{
  for(const trial of [false,true]){
    const {x,btn,choose,day,result}=await capsulePage({trial,scene:trial?'homeEarly':'home'});
    const trips=[];x.context.BoxGame={openDreamCapsules:p=>!!trips.push({...p})};
    choose();assert.match(btn('shelf').textContent,/本机.*3 枚.*普通 3.*密使 2/);
    assert.match(btn('rules').textContent,trial?/100%/:/90%/);assert.match(btn('rules').textContent,/合计一次/);
    btn('start').click();assert.match(btn('confirm').textContent,/隐卫扭蛋币.*300.*3 枚.*手动/);
    btn('no').click();assert.equal(x.deferred.length,0);
    btn('start').click();const yes=btn('yes');yes.click();yes.click();assert.equal(x.deferred.length,1);
    const req=x.deferred[0],b=req.options.body;
    assert.deepEqual({...b},{action:'fly',id:'capsule',cost:300,day,chance:trial?100:90,requestId:b.requestId,confirmed:true});
    assert.equal(req.options.adoptProfile,false);req.resolve(result(req));await settle();
    assert.equal(x.api.state.viewer.dreamValue,21);assert.equal(trips.length,0);
    assert.match(btn('shelf').textContent,/到账.*3/);assert.match(btn('rules').textContent,/321.*21/);
    for(const id of ['craftsman','envoy']){
      x.get('.dream-choose-'+id).click();assert.equal(btn('start'),null);
      assert.match(btn('result').textContent,/已放飞.*隐卫扭蛋币/);
    }
    choose();btn('drawer').click();assert.equal(x.api.visible,false);
    assert.deepEqual(trips,[{account:x.profile.account,scene:x.profile.scene,server:3}]);x.api.destroy();
  }
});
test('梦想放飞 · 未中保留梦想值，当日不可改选，跨站重开仍能重看，次日开放',async()=>{
  const {x,d,btn,day,choose,commit,result}=await capsulePage();
  choose();const req=commit(),data=result(req,false);req.resolve(data);await settle();
  assert.equal(x.api.state.viewer.dreamValue,321);assert.match(btn('result').textContent,/没有扣除/);
  assert.match(btn('shelf').textContent,/未中.*\+0/);assert.equal(btn('start'),null);
  x.api.close();x.world.set(x.profile.account,data.dream);x.profile.server=5;
  await x.api.open(undefined,'capsule');assert.match(btn('result').textContent,/没有扣除/);
  data.dream.viewer.flight.day=day+86400000;await x.api.refresh();
  assert.equal(btn('start').disabled,false);assert.match(btn('shelf').textContent,/上次放飞未中/);
  assert.equal(x.deferred.length,1);assert.equal(d.viewer.dreamValue,321);x.api.destroy();
});
test('梦想放飞 · 失联只重读，未查到再点复用原号，已查到或换站后不补发',async()=>{
  for(const saved of [false,true]){
    const {x,btn,choose,commit,result}=await capsulePage();
    choose();const req=commit(),data=result(req);req.reject(Error('断线'));await settle();
    assert.equal(btn('start'),null);assert.equal(btn('read').disabled,false);
    assert.equal(x.get('#dreamNotice'),null);
    assert.match(x.get('.dream-status').textContent,/断线|重读|待核对/);
    if(saved)x.world.set(x.profile.account,data.dream);
    btn('read').click();await settle();assert.equal(x.deferred.length,1);
    if(!saved){
      assert.match(x.get('.dream-status').textContent,/未见/);
      const retry=commit();assert.deepEqual({...retry.options.body},{...req.options.body});
      data.replayed=true;data.dream.viewer.dreamValue=26;retry.resolve(data);await settle();
      assert.equal(x.api.state.viewer.dreamValue,26);assert.match(btn('rules').textContent,/321.*21/);
    }
    assert.equal(btn('start'),null);assert.match(btn('shelf').textContent,/到账/);x.api.destroy();
  }
});
test('梦想放飞 · 报价错误、旧目录、余量不足、非本院、过期确认和切站后迟到皆不能扣款或报到账',async()=>{
  for(const offer of [null,{id:'envoy'},{cost:301},{quantity:6},{reconstructed:false}]){
    const {x}=await capsulePage({offer});assert.equal(x.get('.dream-choose-capsule'),null);
    assert.ok(x.get('.dream-choose-envoy'));assert.ok(x.get('.dream-choose-craftsman'));x.api.destroy();
  }
  const poor=await capsulePage({amount:299});poor.choose();assert.equal(poor.btn('start').disabled,true);
  assert.match(poor.btn('result').textContent,/还差 1/);poor.x.api.destroy();
  const {x,btn,choose,commit,result}=await capsulePage();choose();
  x.profile.visitOwner='1234562';btn('start').click();assert.equal(btn('yes'),null);
  x.profile.visitOwner=x.profile.account;btn('start').click();x.profile.server=4;btn('yes').click();
  await settle();assert.equal(x.deferred.length,0);assert.equal(btn('yes'),null);
  x.api.close();await x.api.open(undefined,'capsule');const req=commit(),data=result(req);
  x.profile.server=6;req.resolve(data);await settle();assert.equal(x.profile.revision,0);
  assert.equal(x.api.state.viewer.dreamValue,321);x.api.destroy();
});
test('梦想放飞 · 错奖励、串单、错库存、回显矛盾、错日或错场不采纳',async()=>{
  const {x,btn,choose,commit,result}=await capsulePage();choose();
  for(const patch of [r=>r.flight.capsuleCoins=6,r=>r.flight.materials=[{}],r=>r.flight.trialAward={},
    r=>delete r.flight.capsuleCoins,r=>r.flight.requestId='wrong-receipt',r=>r.flight.spent=0,
    r=>r.dream.viewer.flight.last.requestId='another-key',r=>r.dream.viewer.dreamValue=999,
    r=>r.serverTime+=86400000,r=>r.profile.scene='farm',r=>r.profile.server=7]){
    const req=commit(),data=result(req);patch(data);req.resolve(data);await settle();
    assert.match(x.get('.dream-status').textContent,/核对放飞/);
    assert.equal(x.api.state.viewer.dreamValue,321);assert.equal(x.profile.revision,0);
    btn('read').click();await settle();
  }
  x.api.destroy();
});

test('initialization is explicit and idempotent, and destroy removes polling/listeners/garden',async()=>{
  const x=setup();assert.equal(x.requests.length,0);await x.init();x.api.init();assert.equal([...x.timers.values()].filter(t=>t.kind==='interval').length,1);assert.ok(x.get('#dreamGarden'));x.api.destroy();assert.equal(x.timers.size,0);assert.equal(x.get('#dreamGarden'),null);assert.equal(x.api.visible,false);
});
test('dream editor shows true counter and does not submit before the irreversible confirmation button',async()=>{
  const x=setup();await x.init();await x.open();const input=x.get('textarea');assert.ok(input);input.value='梦想'+ '🌱'.repeat(48);input.fire('input');assert.match(x.get('.dream-counter').textContent,/0 字/);
  x.get('.dream-submit').click();assert.ok(x.get('.dream-confirm'));assert.equal(x.requests.filter(r=>r.options.method==='POST').length,0);assert.equal(x.get('.dream-panel').inert,true);
  x.get('.dream-confirm-yes').click();const write=x.deferred.at(-1);assert.equal(write.options.body.text,input.value);assert.equal(write.options.body.confirmed,true);assert.equal(write.options.body.action,'plant');assert.equal(x.get('.dream-confirm-yes').disabled,true);x.get('.dream-confirm-yes').click();assert.equal(x.requests.filter(r=>r.options.method==='POST').length,1);
  const planted={...x.world.get(x.profile.account),planted:true,text:input.value};x.ack(write,planted,{message:'梦想种下了'});await settle();assert.equal(x.api.visible,false);assert.match(x.get('.dream-garden-sign').textContent,/0米/);assert.equal(x.profile.coins,3000);
});
test('failed submit keeps the draft editable; cancel confirmation sends no request',async()=>{
  const x=setup();await x.init();await x.open();x.get('textarea').value='希望每天开心';x.get('textarea').fire('input');x.get('.dream-submit').click();x.get('.dream-confirm-close').click();assert.equal(x.deferred.length,0);assert.equal(x.get('.dream-panel').inert,false);
  x.get('.dream-submit').click();x.get('.dream-confirm-yes').click();x.deferred.at(-1).reject(Error('连接失败，请重试'));await settle();assert.equal(x.get('.dream-confirm'),null);assert.equal(x.get('textarea').value,'希望每天开心');assert.equal(x.get('.dream-submit').disabled,false);assert.match(x.get('.dream-status').textContent,/连接失败/);assert.equal(x.get('.dream-plant-burst'),null);assert.equal(x.get('.dream-stem'),null);
});
test('oversize dreams cannot reach confirmation or API, including codepoint-counted emoji',async()=>{
  const x=setup();await x.init();await x.open();x.get('textarea').value='🌱'.repeat(51);x.get('textarea').fire('input');x.get('.dream-submit').click();assert.equal(x.get('.dream-confirm'),null);assert.equal(x.deferred.length,0);assert.match(x.get('.dream-status').textContent,/1至50/);
});
test('friend dream is textContent-only, never editable or inspected as the current account',async()=>{
  const x=setup();const other={...x.world.get('1234562'),planted:true,text:'<img src=x onerror=alert(1)>',viewer:{canWater:true,canPop:false}};x.world.set('1234562',other);await x.init();x.setHost('1234562');x.api.setOwner('1234562');await settle();await x.open();assert.equal(x.get('textarea'),null);assert.equal(x.get('.dream-saved-text').textContent,other.text);assert.equal(x.get('img'),null);assert.equal(x.requests.filter(r=>r.options.method==='POST').length,0);
});
test('late read after scene change cannot recreate a garden, and page cleanup invalidates in-flight reads',async()=>{
  const x=setup();await x.init();x.deferReads(true);const reading=x.api.refresh(),req=x.deferred.at(-1);x.api.sceneChanged('coffee');x.ack(req,x.world.get(x.profile.account));await reading;assert.equal(x.get('#dreamGarden'),null);assert.equal(x.api.state,null);
  x.api.sceneChanged('home');const req2=x.deferred.at(-1);x.api.destroy();x.ack(req2,x.world.get(x.profile.account));await settle();assert.equal(x.get('#dreamGarden'),null);assert.equal(x.api.visible,false);assert.equal(x.timers.size,0);
});
test('plant response for the previous house cannot replace the current host and unlocks new controls',async()=>{
  const x=setup();await x.init();await x.open();x.get('textarea').value='我的梦想';x.get('textarea').fire('input');x.get('.dream-submit').click();x.get('.dream-confirm-yes').click();const write=x.deferred.at(-1);
  x.setHost('1234562');x.api.setOwner('1234562');await settle();assert.equal(x.api.state.owner.account,'1234562');assert.equal(x.get('.dream-watering-can').disabled,true);
  x.ack(write,{...x.world.get(x.profile.account),planted:true,text:'我的梦想'});await settle();assert.equal(x.api.state.owner.account,'1234562');assert.equal(x.get('.dream-watering-can').disabled,false);assert.equal(x.api.visible,false);assert.equal(x.get('.dream-plant-burst'),null);
});
test('older read already in flight is invalidated by a successful write',async()=>{
  const x=setup();await x.init();await x.open();x.deferReads(true);const reading=x.api.refresh(),read=x.deferred.at(-1);
  x.get('textarea').value='守护梦想';x.get('textarea').fire('input');x.get('.dream-submit').click();x.get('.dream-confirm-yes').click();const write=x.deferred.at(-1);x.ack(write,{...x.world.get(x.profile.account),planted:true,text:'守护梦想'});await settle();x.ack(read,x.world.get(x.profile.account));await reading;assert.equal(x.api.state.text,'守护梦想');assert.match(x.get('.dream-garden-sign').textContent,/0米/);
});
test('successful watering leaves the server-disabled daily care button disabled',async()=>{
  const x=setup();const other={...x.world.get('1234562'),planted:true,text:'好友的梦想',viewer:{canWater:true,canPop:false}};x.world.set('1234562',other);await x.init();x.setHost('1234562');x.api.setOwner('1234562');await settle();await x.open();
  const water=x.get('.dream-care-actions').querySelector('button');water.click();const req=x.deferred.at(-1);assert.equal(req.options.body.action,'water');x.ack(req,{...other,height:1,viewer:{canWater:false,canPop:false,wateredToday:true}});await settle();assert.equal(x.get('.dream-care-actions').querySelector('button').disabled,true);
});

async function confirmPlant(x){
  await x.open();x.get('textarea').value='希望种下梦想';x.get('textarea').fire('input');x.get('.dream-submit').click();x.get('.dream-confirm-yes').click();
  return x.deferred.at(-1);
}
function plantedState(x){return {...x.world.get(x.profile.account),planted:true,text:'希望种下梦想'};}
test('unplanted state has an empty pot; sprouts and the two-second burst wait for a successful plant acknowledgement',async()=>{
  const x=setup();x.api.init();assert.ok(x.get('.dream-pot'));assert.equal(x.get('.dream-stem'),null);await settle();
  assert.equal(x.get('#dreamGarden').dataset.stage,'empty');assert.equal(x.get('.dream-leaf'),null);assert.equal(x.get('.dream-plant-burst'),null);
  const write=await confirmPlant(x);assert.equal(x.get('.dream-plant-burst'),null);assert.equal(x.get('.dream-stem'),null);
  x.ack(write,plantedState(x));await settle();assert.ok(x.get('.dream-stem'));assert.ok(x.get('.dream-plant-burst'));assert.equal(x.get('.dream-plant-burst').children.length,14);
  const burstTimer=[...x.timers].find(([,t])=>t.kind==='timeout'&&t.delay===2000);assert.ok(burstTimer);burstTimer[1].fn();assert.equal(x.get('.dream-plant-burst'),null);assert.equal(x.timers.has(burstTimer[0]),false);assert.ok(x.get('.dream-stem'));
});
test('opening an existing planted garden never replays the planting burst',async()=>{
  const x=setup();x.world.set(x.profile.account,plantedState(x));await x.init();assert.ok(x.get('.dream-stem'));assert.equal(x.get('.dream-plant-burst'),null);
  const opening=x.api.open();await settle();const inspect=x.deferred.at(-1);assert.equal(inspect.options.body.action,'inspect');x.ack(inspect,plantedState(x));await opening;assert.equal(x.get('.dream-plant-burst'),null);
});
test('close, scene changes and destroy remove active particles and cancel their timeout',async()=>{
  for(const cleanup of [x=>x.api.close(),x=>x.api.sceneChanged('coffee'),x=>x.api.destroy()]){
    const x=setup();await x.init();const write=await confirmPlant(x);x.ack(write,plantedState(x));await settle();assert.ok(x.get('.dream-plant-burst'));
    const id=[...x.timers].find(([,t])=>t.delay===2000)[0];cleanup(x);assert.equal(x.get('.dream-plant-burst'),null);assert.equal(x.timers.has(id),false);
  }
});
test('a plant saved after the panel was closed remains persisted without resurrecting the burst',async()=>{
  const x=setup();await x.init();const write=await confirmPlant(x);x.api.close();x.ack(write,plantedState(x));await settle();
  assert.equal(x.api.state.planted,true);assert.equal(x.api.visible,false);assert.ok(x.get('.dream-stem'));assert.equal(x.get('.dream-plant-burst'),null);
});

function listing(x){
  const pending=[],trips=[],call=x.context.BoxAPI.request;
  x.context.BoxAPI.request=(url,opts)=>{
    if(!url.startsWith('/api/dream/friends'))return call(url,opts);
    return new Promise((resolve,reject)=>pending.push({url,opts,resolve,reject}));
  };
  x.context.BoxSocial.visit=(account,scene,options)=>new Promise(resolve=>trips.push({account,scene,...options,resolve}));
  const rows=Array.from({length:7},(_,i)=>({account:String(1234562+i),name:'好朋友'+(i+1),
    text:i===0?'<img title="梦想"> 喜欢开花':'喜欢去旅行'+i}));
  const page=n=>({page:n,hasNext:n===1,friends:rows.slice(5*(n-1),n*5)});
  return {pending,trips,page,rows};
}
async function openOwn(x){
  x.world.set(x.profile.account,plantedState(x));await x.init();const opening=x.api.open();await settle();
  const req=x.deferred.at(-1);assert.equal(req.options.body.action,'inspect');
  x.ack(req,plantedState(x));await opening;await settle();
}

test('second episode dream sign shows five safe rows, persistent focus across polls, next page and a single GO trip',async()=>{
  const x=setup(),list=listing(x);
  await openOwn(x);
  assert.equal(list.pending.length,1);assert.equal(list.pending[0].url,'/api/dream/friends?page=1');
  assert.equal(list.pending[0].opts.adoptProfile,false);
  list.pending[0].resolve(list.page(1));await settle();
  const layer=x.get('#dreamLayer');
  assert.equal(x.get('.dream-saved-text').textContent,'希望种下梦想');
  assert.equal(layer.querySelectorAll('.dream-go').length,5);
  assert.equal(x.get('.dream-friend-tip').textContent,list.rows[0].name+'：'+list.rows[0].text);
  assert.equal(x.get('img'),null);
  const first=x.get('.dream-go');first.focus();
  const sign=x.get('.dream-garden-sign');
  await x.api.refresh();assert.equal(x.document.activeElement,first);
  assert.equal(x.get('.dream-go'),first);assert.equal(x.get('.dream-garden-sign'),sign);
  assert.equal(list.pending.length,1);
  layer.querySelectorAll('.dream-step')[1].click();
  first.click();assert.equal(list.trips.length,0);
  assert.equal(list.pending[1].url,'/api/dream/friends?page=2');
  list.pending[1].resolve(list.page(2));await settle();
  assert.equal(layer.querySelectorAll('.dream-go').length,2);
  const go=x.get('.dream-go');
  go.click();go.click();
  assert.equal(list.trips.length,1);
  const visit=list.trips[0];assert.equal(visit.account,list.rows[5].account);
  assert.equal(visit.scene,'home');assert.ok(visit.isCurrent());
  visit.resolve(false);await settle();assert.match(x.get('.dream-status').textContent,/不能拜访/);
  list.pending[2].resolve(list.page(2));await settle();
  x.get('.dream-go').click();const retry=list.trips[1];
  assert.ok(retry.isCurrent());x.api.close();assert.equal(retry.isCurrent(),false);
  retry.resolve(false);await settle();assert.equal(x.api.visible,false);
  assert.equal(list.pending.length,3);
});

test('water can shortcuts offer retry and find friends; late pages never appear in another home',async()=>{
  const x=setup(),list=listing(x);let finds=0;
  x.context.BoxSocial.open=()=>finds++;await x.init();x.get('.dream-watering-can').click();
  assert.match(x.get('.dream-another-title').textContent,/浇水/);
  list.pending[0].reject(Error('试试重来'));await settle();assert.match(x.get('.dream-empty').textContent,/试试重来/);
  x.get('.dream-again').click();list.pending[1].resolve({friends:[],page:1,hasNext:false});await settle();
  assert.equal(x.get('.dream-go'),null);x.get('.dream-again').click();assert.equal(finds,1);
  x.get('.dream-watering-can').click();
  const friend=list.rows[0].account;x.setHost(friend);x.api.setOwner(friend);
  list.pending[2].resolve(list.page(1));await settle();
  assert.equal(x.api.visible,false);assert.equal(x.get('.dream-friends'),null);
  assert.equal(x.api.state.owner.account,friend);
});

test('popping a friend bubble opens a different house list only on confirmation and wings show real earned value',async()=>{
  const x=setup(),list=listing(x),host=list.rows[0].account;
  x.setHost(host);
  const other={...x.world.get(host),planted:true,text:'我想飞',height:28,bubble:{id:'cloud'},viewer:{canPop:true,canWater:true,dreamValue:0}};
  x.world.set(host,other);await x.init();
  assert.match(x.get('.dream-garden-sign').textContent,/2\.8米/);
  const bubble=x.get('.dream-bubble');bubble.click();bubble.click();
  assert.equal(x.deferred.length,1);assert.equal(list.pending.length,0);
  assert.equal(x.deferred[0].options.body.bubbleId,'cloud');
  const after={...other,bubble:null,height:29,viewer:{...other.viewer,canPop:false,dreamValue:4}};
  x.world.set(host,after);x.ack(x.deferred[0],after,{dreamValueEarned:4});await settle();
  assert.equal(x.get('.dream-bubble'),null);assert.match(x.get('.dream-garden-sign').textContent,/2\.9米/);
  assert.equal(x.get('#dreamPrize').textContent,'+4');
  assert.match(x.get('.dream-another-title').textContent,/扎过泡泡了/);
  assert.equal(list.pending[0].url,'/api/dream/friends?page=1&skip='+host);
  list.pending[0].resolve({friends:list.rows.slice(1,6),page:1,hasNext:true});await settle();
  const names=x.get('#dreamLayer').querySelectorAll('.dream-friend-name');
  assert.equal(names.length,5);assert.equal(names[0].textContent,list.rows[1].name);
  x.api.close();await x.api.openWings();
  assert.match(x.get('.dream-prompt').textContent,/梦想值：4/);
  assert.equal(x.deferred.length,1);
  x.api.destroy();assert.equal(x.get('#dreamPrize'),null);assert.equal(x.timers.size,0);
});

test('missing, expired or superseded bubble never produces a false prize or opens a delayed picker',async()=>{
  for(const failure of ['conflict','leave','dismiss']){
    const x=setup(),list=listing(x);
    const planted={...plantedState(x),bubble:{id:'cloud'},viewer:{canPop:true}};
    x.world.set(x.profile.account,planted);await x.init();x.get('.dream-bubble').click();
    const req=x.deferred[0];x.world.set(x.profile.account,{...plantedState(x),bubble:null});
    if(failure==='conflict')req.reject(Object.assign(Error('泡泡消失了'),{code:'DREAM_BUBBLE_GONE'}));
    else{
      if(failure==='leave')x.api.sceneChanged('coffee');
      if(failure==='dismiss')x.api.close();
      x.ack(req,plantedState(x),{dreamValueEarned:1});
    }
    await settle();assert.equal(x.get('#dreamPrize'),null);assert.equal(x.get('.dream-bubble'),null);
    assert.equal(x.api.visible,false);assert.equal(list.pending.length,0);
  }
});

test('detached garden controls cannot inspect, spend water or pop in a different yard',async()=>{
  const x=setup(),list=listing(x),[a,b]=list.rows;
  for(const {account} of [a,b])x.world.set(account,{...x.world.get(a.account),owner:{account,name:'朋友'},planted:true,text:'去旅行',height:1,
    bubble:{id:'cloud-'+account},viewer:{canWater:true,canPop:true}});
  x.setHost(a.account);await x.init();
  const buttons=['.dream-garden-sign','.dream-watering-can','.dream-bubble'].map(sel=>x.get(sel));
  x.setHost(b.account);x.api.setOwner(b.account);await settle();
  for(const old of buttons)old.click();
  await settle();assert.equal(x.api.visible,false);assert.equal(x.deferred.length,0);
  x.get('.dream-bubble').click();
  assert.equal(x.deferred[0].options.body.bubbleId,'cloud-'+b.account);
});

test('梦想之翼只按实际余额开放，点击取消零写入，丢失或错误回执沿用原单且不伪造穿戴',async()=>{
  const {dreamCatalog}=await import('../server/dream-catalog.mjs');
  const x=setup(dreamCatalog().wings),d=x.world.get(x.profile.account);
  d.viewer.dreamValue=24;d.viewer.exchanged=[];
  await x.init();await x.api.openWings();
  const gifts=()=>x.get('.dream-wing-gifts').querySelectorAll('.dream-gift');
  assert.deepEqual(gifts().map(b=>b.disabled),[false,false,true,true]);
  gifts()[0].click();assert.match(x.get('.dream-confirm-text').textContent,/12 梦想值.*梦想帽/);
  x.get('.dream-confirm-close').click();assert.equal(x.deferred.length,0);
  gifts()[0].click();x.get('.dream-confirm-yes').click();x.get('.dream-confirm-yes').click();
  assert.equal(x.deferred.length,1);const req=x.deferred[0],body=req.options.body;
  assert.deepEqual({...body},{action:'exchange',itemId:'10239',confirmed:true,cost:12,requestId:body.requestId});
  req.reject(Error('中途断开'));await settle();assert.match(x.get('.dream-status').textContent,/中途断开/);
  gifts()[0].click();x.get('.dream-confirm-yes').click();assert.equal(x.deferred[1].options.body.requestId,body.requestId);
  const next=structuredClone(d);next.viewer.dreamValue=12;next.viewer.exchanged=['10239'];
  const packet={profile:{...x.profile,revision:1,inventory:{caps:[['10239','梦想帽',0,'Infinity']]}},receiptId:'proof',
    exchange:{itemId:'10239',cost:12,requestId:body.requestId},replayed:true};
  x.ack(x.deferred[1],next,{...packet,exchange:{...packet.exchange,cost:1}});await settle();
  assert.match(x.get('.dream-status').textContent,/核对兑换回执/);assert.equal(x.profile.revision,0);assert.equal(x.api.state.viewer.dreamValue,24);
  gifts()[0].click();x.get('.dream-confirm-yes').click();assert.equal(x.deferred[2].options.body.requestId,body.requestId);
  x.ack(x.deferred[2],next,packet);await settle();
  assert.equal(x.api.state.viewer.dreamValue,12);assert.match(gifts()[0].textContent,/已拥有/);
  assert.ok(gifts().every(b=>b.disabled));assert.equal(x.profile.inventory.caps.length,1);
  assert.equal(dreamCatalog().wings[0].cost,12);x.api.destroy();
});

test('好友院子只读自己的点数，不在别人院子确认兑换',async()=>{
  const x=setup((await import('../server/dream-catalog.mjs')).dreamCatalog().wings);x.setHost('1234562');x.world.get('1234562').viewer.dreamValue=100;
  await x.init();await x.api.openWings();
  assert.match(x.get('.dream-wing-info').textContent,/自己的小家/);
  for(const gift of x.get('.dream-wing-gifts').querySelectorAll('button')){assert.ok(gift.disabled);gift.click();}
  assert.equal(x.deferred.length,0);assert.equal(x.get('.dream-confirm'),null);
});

test('梦想礼包与原有盒帽分开，兑换必须核对去向，成功后直达金钱猫蛋',async()=>{
  const {wings,packs}=(await import('../server/dream-catalog.mjs')).dreamCatalog();
  const x=setup(wings,packs),d=x.world.get(x.profile.account);
  d.viewer.dreamValue=48;
  const visits=[];x.context.BoxCompanions={openIncubator:(...args)=>visits.push(args)};
  await x.init();await x.api.openWings();
  assert.equal(x.get('.dream-pack'),null);x.get('.dream-gift-turn').click();
  assert.equal(x.get('.dream-pack').disabled,false);
  x.get('.dream-pack').click();assert.match(x.get('.dream-confirm-text').textContent,/48 梦想值.*稀有精灵蛋.*金钱猫/);
  x.get('.dream-confirm-close').click();assert.equal(x.deferred.length,0);
  x.get('.dream-pack').click();x.get('.dream-confirm-yes').click();x.get('.dream-confirm-yes').click();
  assert.equal(x.deferred.length,1);
  const next=structuredClone(d);next.viewer.dreamValue=0;next.viewer.exchanged=['dream-egg'];
  const {requestId}=x.deferred[0].options.body;
  const order={receiptId:'ticket',exchange:{itemId:'dream-egg',cost:48,requestId}};
  x.ack(x.deferred[0],next,order);await settle();
  assert.match(x.get('.dream-status').textContent,/核对兑换回执/);assert.equal(x.get('.dream-egg-open'),null);
  x.get('.dream-pack').click();x.get('.dream-confirm-yes').click();
  assert.equal(x.deferred[1].options.body.requestId,requestId);
  x.ack(x.deferred[1],next,{...order,exchange:{...order.exchange,destination:'孵化箱'},replayed:true});await settle();
  assert.equal(x.get('.dream-pack').disabled,true);
  assert.equal(x.api.state.viewer.dreamValue,0);
  x.get('.dream-egg-open').click();assert.deepEqual(visits,[[true,'moneyCat']]);
  assert.equal(x.api.visible,false);x.api.destroy();
});
test('好友院子和余额不足不能兑换稀有蛋，关闭重开不会带入礼包页',async()=>{
  const {wings,packs}=(await import('../server/dream-catalog.mjs')).dreamCatalog();
  const x=setup(wings,packs);
  await x.init();await x.api.openWings();x.get('.dream-gift-turn').click();
  assert.equal(x.get('.dream-pack').disabled,true);x.api.close();
  x.setHost('1234562');x.world.get('1234562').viewer.dreamValue=500;
  await x.api.openWings();assert.equal(x.get('.dream-pack'),null);x.get('.dream-gift-turn').click();
  assert.equal(x.get('.dream-pack').disabled,true);x.get('.dream-pack').click();
  assert.equal(x.deferred.length,0);x.api.destroy();
});

test('梦想之翼四个礼包分别查看内容，已兑换的按真实去向指路，不再发单',async()=>{
  const {wings,packs}=(await import('../server/dream-catalog.mjs')).dreamCatalog();
  for(const [index,dest] of [[1,'farm'],[2,'garage'],[3,'meditationRoom']]){
    const x=setup(wings,packs),d=x.world.get(x.profile.account),visits=[];
    d.viewer.dreamValue=0;
    x.context.BoxSocial.goHome=({scene})=>visits.push(scene);
    x.context.BoxScenes.load=scene=>visits.push(scene);
    await x.init();await x.api.openWings();x.get('.dream-gift-turn').click();
    const info=x.get('.dream-pack-links');
    assert.equal(info.children.length,4);
    info.children[index].querySelector('.dream-pack-detail').click();
    assert.match(x.get('.dream-wing-info').textContent,[null,/种子/,/扳手/,/药水/][index]);
    assert.equal(x.deferred.length,0);
    x.api.close();d.viewer.exchanged=[packs[index].id];
    await x.api.openWings();x.get('.dream-gift-turn').click();
    x.get('.dream-open-pack').click();
    assert.deepEqual(visits,[dest]);assert.equal(x.deferred.length,0);x.api.destroy();
  }
});

async function dreamGrowth(){
  const {rules,wings,packs}=(await import('../server/dream-catalog.mjs')).dreamCatalog();
  return setup(wings,packs,rules);
}
test('门牌问号不冒充任务检查，成长说明显示真实阶段、扎泡泡结果、日限和本人的兑换值',async()=>{
  const x=await dreamGrowth(),a=x.profile.account;
  const state={...plantedState(x),height:14,stage:{id:'vine'},bubble:{id:'fresh',expiresAt:540000},popsRemaining:1};
  state.viewer.canPop=true;state.viewer.dreamValue=6;x.world.set(a,state);
  await x.init();x.get('.dream-growth-open').click();await settle();
  assert.equal(x.get('.dream-panel').getAttribute('aria-label'),'梦想之藤成长说明');
  assert.match(x.get('.dream-growth-line').textContent,/1.4米.*再长0.1米/);
  assert.equal(x.get('.dream-growth-trail').querySelectorAll('li').length,5);
  assert.match(x.get('.dream-growth-live').textContent,/剩 1 个.*泡泡还剩/);
  assert.equal(x.deferred.length,0);assert.equal(x.timers.size,2);
  const old=x.get('.dream-growth-pop');old.click();old.click();
  assert.equal(x.deferred.length,1);assert.equal(x.deferred[0].options.body.bubbleId,'fresh');
  const done={...state,height:15,stage:{id:'leafy'},viewer:{...state.viewer,canPop:false,dreamValue:10},popsRemaining:0,bubble:null};
  x.ack(x.deferred[0],done,{dreamValueEarned:4});await settle();
  assert.match(x.get('.dream-growth-line').textContent,/1.5米.*繁茂/);
  assert.match(x.get('.dream-growth-live').textContent,/8 点恢复/);
  assert.equal(x.get('.dream-growth-pop').disabled,true);
  old.click();assert.equal(x.deferred.length,1);
  x.get('.dream-growth-wing').click();assert.match(x.get('.dream-prompt').textContent,/梦想值：10/);
  assert.equal(x.get('.dream-panel').getAttribute('aria-label'),'梦想之翼');
  x.api.destroy();assert.equal(x.timers.size,0);
});
test('成长说明从空盆转到编辑不提交；朋友浇满后按钮消失，不打开过期入口',async()=>{
  const x=await dreamGrowth(),host='1234562';await x.init();
  assert.equal(x.api.handleHotspot('bubbleIntro_kijono.swf'),true);await settle();
  x.get('.dream-growth-plant').click();assert.ok(x.get('textarea'));
  assert.equal(x.deferred.length,0);assert.equal(x.get('.dream-panel').getAttribute('aria-label'),'梦想之藤');
  const other={...x.world.get(host),planted:true,text:'朋友',height:1999,stage:{id:'bloom'},popsRemaining:3,nextBubbleAt:60000};
  other.viewer.canWater=true;x.world.set(host,other);
  x.setHost(host);x.api.setOwner(host);await settle();x.get('.dream-growth-open').click();await settle();
  assert.match(x.get('.dream-growth-live').textContent,/后可冒泡/);
  const water=x.get('.dream-growth-water');water.click();
  const req=x.deferred[0];assert.deepEqual({...req.options.body},{action:'water',owner:host});
  const full={...other,height:2000,popsRemaining:0,viewer:{...other.viewer,canWater:false,wateredToday:true}};
  x.ack(req,full);await settle();
  assert.equal(x.get('.dream-growth-water'),null);assert.equal(x.get('.dream-growth-pop'),null);
  assert.match(x.get('.dream-growth-line').textContent,/已到顶/);assert.equal(x.timers.size,2);
  x.api.sceneChanged('coffee');assert.equal(x.api.handleHotspot('bubbleIntro'),false);
  water.click();assert.equal(x.deferred.length,1);assert.equal(x.api.visible,false);
});
test('成长说明刷新时保留焦点，无新变化不重造按钮，离开后倒计时停止',async()=>{
  const x=await dreamGrowth(),a=x.profile.account;
  const state={...plantedState(x),height:1,stage:{id:'sprout'},popsRemaining:5,nextBubbleAt:61000};
  x.world.set(a,state);await x.init();x.get('.dream-growth-open').click();await settle();
  const wing=x.get('.dream-growth-wing');wing.focus();await x.api.refresh();
  assert.equal(x.get('.dream-growth-wing'),wing);
  state.bubble={id:'new',expiresAt:600000};state.viewer.canPop=true;await x.api.refresh();
  assert.equal(x.document.activeElement,x.get('.dream-growth-wing'));assert.equal(x.get('.dream-growth-pop').disabled,false);
  assert.equal(x.timers.size,2);x.api.close();assert.equal(x.timers.size,1);
});

test('成长说明倒计时到点立即只读刷新一次，不自动扎泡或重复请求',async()=>{
  const x=await dreamGrowth(),a=x.profile.account;
  const state={...plantedState(x),height:1,stage:{id:'sprout'},popsRemaining:5,nextBubbleAt:61000};
  x.world.set(a,state);
  let now=1000;x.context.Date={now:()=>now};
  await x.init();x.get('.dream-growth-open').click();await settle();
  assert.match(x.get('.dream-growth-live').textContent,/1分00秒/);
  const reads=x.requests.length,clock=[...x.timers.values()].at(-1);
  now+=60000;state.bubble={id:'new',expiresAt:661000};state.viewer.canPop=true;
  clock.fn();clock.fn();await settle();
  assert.equal(x.requests.length,reads+1);assert.equal(x.deferred.length,0);
  assert.equal(x.get('.dream-growth-pop').disabled,false);assert.match(x.get('.dream-growth-live').textContent,/泡泡还剩/);
  x.api.destroy();clock.fn();assert.equal(x.requests.length,reads+1);
});

test('梦想爆爆 · 已封顶的藤可参加活动，第 101 个只显示友谊之钻，旧回包与错单不展示',async()=>{
  for(const mode of ['ok','replayed','wrong','day','room','actor','late']){
    const x=await dreamGrowth(),a=x.profile.account;
    const info={day:0,count:100,extra:true,wings:false,next:5};
    const state={...plantedState(x),height:1000,stage:{id:'bloom'},bubble:{id:'cloud',expiresAt:540000},popsRemaining:0,
      viewer:{account:a,dreamValue:400,canPop:true,bubbles:info}};
    x.world.set(a,state);
    await x.init();x.get('.dream-growth-open').click();await settle();
    assert.match(x.get('.dream-growth-live').textContent,/赛时泡泡.*泡泡还剩/);
    assert.match(x.get('.dream-growth-tips').textContent,/满 100 个.*下个 \+5 钻/);
    x.get('.dream-growth-pop').click();assert.equal(x.deferred.length,1);
    const sports={itemId:'60014',kind:'bubbles',ordinal:101,earned:0,source:'only',bubbleId:'cloud',total:215,plays:101,amount:5};
    const viewer={...state.viewer,canPop:false,bubbles:{...info,count:101,last:sports}};
    if(mode==='wrong')sports.source='another';
    if(mode==='day')sports.ordinal=100;
    if(mode==='actor')viewer.account='1234562';
    if(mode==='room')x.api.setOwner('1234562');
    if(mode==='late')x.api.sceneChanged('farm');
    const reply={...state,bubble:null,nextBubbleAt:61000,viewer};
    x.ack(x.deferred[0],reply,{sports,receiptId:'only',dreamValueEarned:0,replayed:mode==='replayed'});await settle();
    if(['ok','replayed'].includes(mode)){
      const text=x.get('#dreamPrize').textContent;
      assert.match(text,/友谊之钻 \+5.*当周 215 颗/);assert.doesNotMatch(text,/梦想值/);
      assert.match(text,mode==='ok'?/今日第 101 个/:/原收据/);
      assert.match(x.get('.dream-event-next').textContent,/本周共 215 颗/);
    }else assert.equal(x.get('#dreamPrize'),null);
    x.api.destroy();
  }
});


test('家具打造师 · 取消、断线和异常材料收据不扣本地余额，重试同一单后打开材料仓库',async()=>{
  const {flight}= (await import('../server/dream-catalog.mjs')).dreamCatalog();
  const x=setup([],[],{},flight),d=x.world.get(x.profile.account),day=1780070400000;
  d.viewer.dreamValue=321;d.viewer.flight={day,nextDay:day+86400000};
  let destination;
  x.context.BoxHome={showWarehouse:tab=>{destination=tab;}};
  await x.init();await x.api.openWings();
  const btn=s=>x.get('.dream-flight-'+s);
  btn('open').click();
  assert.equal(x.get('.dream-flight-shelf').children.length,3);
  btn('start').click();assert.equal(x.document.activeElement,btn('no'));
  btn('no').click();assert.equal(x.deferred.length,0);
  btn('start').click();btn('yes').click();btn('yes').click();assert.equal(x.deferred.length,1);
  const req=x.deferred[0],cmd=req.options.body;
  assert.deepEqual({...cmd},{action:'fly',id:'craftsman',day,chance:90,cost:300,confirmed:true,requestId:cmd.requestId});
  req.reject(Error('连接中断'));await settle();
  const f={requestId:cmd.requestId,id:'craftsman',receiptId:'flight-one',day,won:true,before:321,balance:21,spent:300,
    materials:flight.materials.map(({id,quantity})=>({id,quantity,before:1,after:11}))};
  const next=structuredClone(d);next.viewer.flight.last=f;next.viewer.dreamValue=21;
  const reply={receiptId:f.receiptId,flight:f,replayed:true};
  for(const patch of [{materials:f.materials.slice(0,2)},{won:false},{spent:299},{requestId:'flight-two'},{day:day-86400000}]){
    btn('start').click();btn('yes').click();
    const retry=x.deferred.at(-1);assert.equal(retry.options.body.requestId,cmd.requestId);
    x.ack(retry,next,{...reply,flight:{...f,...patch}});await settle();
    assert.match(x.get('.dream-status').textContent,/核对放飞/);
    assert.equal(x.api.state.viewer.dreamValue,321);assert.equal(x.profile.revision,0);
  }
  btn('start').click();btn('yes').click();x.ack(x.deferred.at(-1),next,reply);await settle();
  assert.equal(x.api.state.viewer.dreamValue,21);assert.equal(btn('start'),null);
  assert.match(btn('result').textContent,/已入库/);
  btn('drawer').click();assert.equal(destination,'materials');assert.equal(x.api.visible,false);x.api.destroy();
});

test('家具打造师 · 不足、当日未成功和访客都不能再次执行',async()=>{
  const {flight}= (await import('../server/dream-catalog.mjs')).dreamCatalog();
  const x=setup([],[],{},flight),d=x.world.get(x.profile.account),day=1780070400000;
  d.viewer.dreamValue=299;d.viewer.flight={day};
  await x.init();await x.api.openWings();x.get('.dream-flight-open').click();
  assert.equal(x.get('.dream-flight-start').disabled,true);assert.match(x.get('.dream-flight-result').textContent,/还差 1 /);
  d.viewer.dreamValue=310;d.viewer.flight.last={id:flight.id,day,receiptId:'miss',requestId:'miss-order',won:false,before:310,balance:310,spent:0,materials:[]};
  await x.api.refresh();assert.equal(x.get('.dream-flight-start'),null);assert.match(x.get('.dream-flight-result').textContent,/没有扣除/);
  x.api.close();x.setHost('1234562');x.api.setOwner('1234562');await x.api.openWings();assert.equal(x.get('.dream-flight-open'),null);
  assert.equal(x.deferred.length,0);x.api.destroy();
});

test('一藤六泡 · 点击第五颗只替换这一颗，原有点位不可重发，重开显示剩余时间和高度档',async()=>{
  const x=await dreamGrowth(),a=x.profile.account;
  const slots=Array.from({length:6},(_,index)=>({index,id:'pop'+index,readyAt:0}));
  const state={...plantedState(x),height:2000,stage:{id:'bloom'},bubble:{id:'pop0'},popsRemaining:100,
    harvest:{slots,total:0,resetAt:500000},viewer:{account:a,canPop:true,dreamValue:0}};
  x.world.set(a,state);await x.init();
  const buttons=x.get('#dreamGarden').querySelectorAll('.dream-fruit');
  assert.equal(buttons.length,6);assert.match(buttons[4].getAttribute('aria-label'),/5 颗/);
  buttons[4].click();buttons[4].click();assert.equal(x.deferred.length,1);
  assert.deepEqual({...x.deferred[0].options.body},{action:'pop',owner:a,bubbleId:'pop4'});
  const fruit={bubbleId:'pop4',index:4,readyAt:301000,resetAt:500000,ordinal:1,earned:3,currency:'60020',receipt:'first'};
  slots[4]={index:4,readyAt:301000};state.viewer.dreamValue=3;state.harvest.total=1;state.harvest.next=301000;
  x.ack(x.deferred[0],state,{fruit,dreamValueEarned:3,receiptId:'first',replayed:false});await settle();
  assert.match(x.get('#dreamPrize').textContent,/梦想之翼 \+3.*现有 3/);
  assert.deepEqual(x.get('#dreamGarden').querySelectorAll('.dream-fruit').map(b=>b.dataset.slot),['0','1','2','3','5']);
  buttons[4].click();assert.equal(x.deferred.length,1);
  x.get('.dream-growth-open').click();await settle();
  assert.match(x.get('.dream-growth-live').textContent,/5 \/ 6 颗.*今日已扎 1 颗.*分.*长出下一颗/);
  assert.match(x.get('.dream-growth-tips').textContent,/200米6 颗.*本地设定.*5 分钟.*好友家限 1 颗/);
  state.harvest.next=null;slots[4]={index:4,id:'another',readyAt:0};
  await x.api.refresh();assert.match(x.get('.dream-growth-live').textContent,/6 \/ 6 颗/);
  x.api.destroy();assert.equal(x.timers.size,0);
});

test('梦想之翼 · 位置、冷却、数量、币种或归属有误，及换院后到达的收据均不采用',async()=>{
  for(const mode of ['index','reward','currency','ready','ordinal','owner','scene','duplicate','absent','amount']){
    const x=await dreamGrowth(),a=x.profile.account;
    const state={...plantedState(x),height:30,stage:{id:'bloom'},bubble:{id:'fruit'},popsRemaining:100,
      harvest:{slots:[{index:0,id:'fruit',readyAt:0}],total:0},viewer:{account:a,canPop:true,dreamValue:0}};
    x.world.set(a,state);await x.init();x.get('.dream-fruit').click();
    const fruit={bubbleId:'fruit',index:0,readyAt:301000,resetAt:500000,ordinal:1,earned:3,currency:'60020',receipt:'ok'};
    const r={...state,bubble:null,harvest:{slots:[{index:0,readyAt:301000}],next:301000,total:1},viewer:{account:a,canPop:false,dreamValue:3}};
    if(mode==='index')fruit.index=1;
    if(mode==='reward')fruit.earned=5;
    if(mode==='currency')fruit.currency='60015';
    if(mode==='ready')fruit.readyAt++;
    if(mode==='ordinal')fruit.ordinal=2;
    if(mode==='owner')r.owner={account:'1234562'};
    if(mode==='duplicate')r.harvest.slots[0].id='fruit';
    if(mode==='scene')x.api.sceneChanged('farm');
    if(mode==='amount')fruit.earned=10;
    x.ack(x.deferred[0],r,{fruit:mode==='absent'?undefined:fruit,receiptId:'ok',replayed:false,dreamValueEarned:mode==='amount'?10:3});
    await settle();
    assert.equal(x.profile.revision,0);assert.equal(x.get('#dreamPrize'),null);
    if(mode!=='scene')assert.match(x.get('#dreamNotice').textContent,/收据/);
    x.api.destroy();
  }
});

test('密使体验 · 加成须与本人期限、果泡同一收据一致，失效后只允许查看原单',async()=>{
  for(const mode of ['active','wrong','expired','replay','none','excess']){
    const x=await dreamGrowth(),a=x.profile.account;
    const state={...plantedState(x),height:30,stage:{id:'bloom'},bubble:{id:'fruit'},popsRemaining:100,
      harvest:{slots:[{index:0,id:'fruit',readyAt:0}],total:0},viewer:{account:a,canPop:true,dreamValue:0,
        trial:{min:5,max:10,expiresAt:82000}}};
    x.world.set(a,state);await x.init();x.get('.dream-growth-open').click();await settle();
    assert.match(x.get('.dream-growth-tips').textContent,/5 至 10/);
    x.get('.dream-growth-pop').click();
    const earned=mode==='excess'?11:10;
    const fruit={bubbleId:'fruit',index:0,readyAt:301000,resetAt:500000,ordinal:1,earned,currency:'60020',receipt:'ok',trialUntil:82000};
    const r={...state,bubble:null,harvest:{slots:[{index:0,readyAt:301000}],next:301000,total:1},
      viewer:{...state.viewer,canPop:false,dreamValue:earned}};
    if(mode==='none')delete fruit.trialUntil;
    if(mode==='wrong')fruit.trialUntil++;
    if(mode==='expired')fruit.trialUntil=1000;
    if(mode==='replay')delete r.viewer.trial;
    x.ack(x.deferred[0],r,{fruit,receiptId:'ok',replayed:mode==='replay',dreamValueEarned:earned,
      serverTime:mode==='replay'?90000:1000});
    await settle();
    if(mode==='active'||mode==='replay'){
      assert.match(x.get('#dreamPrize').textContent,/梦想之翼 \+10/);
      if(mode==='replay'){
        assert.match(x.get('#dreamPrize').textContent,/原收据/);
        assert.match(x.get('.dream-growth-tips').textContent,/1 至 5/);
      }
    }else{
      assert.equal(x.profile.revision,0);assert.equal(x.get('#dreamPrize'),null);
    }
    x.api.destroy();
  }
});

test('密使放飞 · 撤下状态已变的确认，展示封顶，不接受错概率、过期或不一致的材料回包',async()=>{
  const {flight}=(await import('../server/dream-catalog.mjs')).dreamCatalog();
  const x=setup([],[],{},flight),d=x.world.get(x.profile.account),day=1780070400000;
  d.viewer.dreamValue=321;d.viewer.flight={day,chance:90};
  await x.init();await x.api.openWings();
  const btn=s=>x.get('.dream-flight-'+s);
  btn('open').click();btn('start').click();const detached=btn('yes');
  d.viewer.trial={expiresAt:day+3600000,min:5,max:10};d.viewer.flight.chance=100;
  await x.api.refresh();assert.equal(btn('yes'),null);
  assert.match(btn('rules').textContent,/密使.*100%/);
  btn('start').click();assert.match(btn('confirm').textContent,/密使.*100%/);
  detached.click();assert.equal(x.deferred.length,0);
  btn('yes').click();const req=x.deferred.at(-1),body=req.options.body;
  assert.equal(body.chance,100);assert.equal(body.cost,300);req.reject(Error('断线'));await settle();
  const f={requestId:body.requestId,id:'craftsman',receiptId:'boost-one',day,chance:100,trialUntil:d.viewer.trial.expiresAt,
    usedAt:day+1000,won:true,before:321,balance:21,spent:300,
    materials:flight.materials.map(({id,quantity})=>({id,quantity,before:1,after:11}))};
  const next=structuredClone(d);next.viewer.flight.last=f;next.viewer.dreamValue=21;
  const reply={receiptId:f.receiptId,flight:f,replayed:true};
  for(const patch of [{chance:90},{chance:undefined},{trialUntil:f.usedAt},{usedAt:day-1},{usedAt:f.trialUntil},
    {won:false,spent:0,balance:321,materials:[]},{trialUntil:f.trialUntil+1}]){
    btn('start').click();btn('yes').click();const retry=x.deferred.at(-1);
    assert.equal(retry.options.body.requestId,body.requestId);
    x.ack(retry,next,{...reply,flight:{...f,...patch}});await settle();
    assert.match(x.get('.dream-status').textContent,/核对放飞/);assert.equal(x.api.state.viewer.dreamValue,321);
  }
  btn('start').click();btn('yes').click();
  delete next.viewer.trial;next.viewer.flight.chance=90;
  x.ack(x.deferred.at(-1),next,reply);await settle();
  assert.equal(x.api.state.viewer.dreamValue,21);assert.equal(btn('start'),null);
  assert.match(btn('rules').textContent,/密使 100%/);x.api.destroy();
});

test('密使放飞 · 体验到时自动关闭旧确认，重按后才发送普通报价',async()=>{
  const {flight}=(await import('../server/dream-catalog.mjs')).dreamCatalog();
  const x=setup([],[],{},flight),d=x.world.get(x.profile.account),day=1780070400000;
  d.viewer.dreamValue=321;d.viewer.flight={day,chance:100};d.viewer.trial={expiresAt:day+5000,min:5,max:10};
  await x.init();await x.api.openWings();
  const btn=s=>x.get('.dream-flight-'+s);
  btn('open').click();btn('start').click();const old=btn('yes');
  delete d.viewer.trial;d.viewer.flight.chance=90;await x.api.refresh();
  assert.equal(btn('yes'),null);assert.match(btn('rules').textContent,/90%/);old.click();assert.equal(x.deferred.length,0);
  btn('start').click();btn('yes').click();assert.equal(x.deferred.at(-1).options.body.chance,90);
  x.deferred.at(-1).reject(Error('断线'));await settle();x.api.destroy();
});

test('放飞密使超能力 · 预览与取消不扣。断线沿用原单，拒收错误时长、奖品或状态，切到材料不另给机会',async()=>{
  const {flight,envoyFlight}=(await import('../server/dream-catalog.mjs')).dreamCatalog();
  const x=setup([],[],{},flight,envoyFlight),d=x.world.get(x.profile.account),day=1780070400000;
  let trips=0;x.context.BoxGame={openEnvoy(){trips++;}};
  d.viewer.dreamValue=321;d.viewer.flight={day,chance:90};
  await x.init();await x.api.openWings();
  const btn=s=>x.get('.dream-flight-'+s),choose=key=>x.get('.dream-choose-'+key).click();
  btn('open').click();const old=btn('start');choose('envoy');old.click();assert.equal(btn('yes'),null);
  assert.match(x.get('.dream-envoy-pass').textContent,/1 天/);
  btn('start').click();assert.match(btn('confirm').textContent,/每天合计一次/);
  btn('no').click();assert.equal(x.deferred.length,0);
  btn('start').click();btn('yes').click();btn('yes').click();assert.equal(x.deferred.length,1);
  const req=x.deferred[0],cmd=req.options.body;
  assert.deepEqual({...cmd},{action:'fly',id:'envoy',day,previousEnd:null,chance:90,cost:300,confirmed:true,requestId:cmd.requestId});
  req.reject(Error('断线'));await settle();
  const time=day+10000,award={claimedAt:time,from:time,expiresAt:time+86400000};
  const f={requestId:cmd.requestId,id:'envoy',receiptId:'first-pass',day,won:true,before:321,balance:21,spent:300,
    materials:[],chance:90,trialAward:award};
  const next=structuredClone(d);next.viewer.flight={day,chance:100,last:f};
  next.viewer.trial={min:5,max:10,expiresAt:award.expiresAt};next.viewer.dreamValue=21;
  const reply={receiptId:f.receiptId,flight:f,replayed:true,serverTime:time};
  for(const change of [
    r=>r.flight.trialAward.expiresAt++,r=>r.flight.trialAward.from--,r=>r.flight.trialAward.claimedAt++,
    r=>r.flight.id='craftsman',r=>r.flight.chance=100,r=>r.flight.spent=0,r=>r.flight.materials=[{id:'31000001'}],
    (r,d)=>delete d.viewer.trial,(r,d)=>d.viewer.flight.last.trialAward.expiresAt--,
    r=>r.flight.requestId='another-pass',r=>r.replayed=false]){
    const packet=structuredClone(reply),copy=structuredClone(next);change(packet,copy);
    if(!packet.replayed)packet.serverTime++;
    btn('start').click();btn('yes').click();
    const retry=x.deferred.at(-1);assert.deepEqual(retry.options.body,cmd);
    x.ack(retry,copy,packet);await settle();assert.match(x.get('.dream-status').textContent,/核对放飞/);
    assert.equal(x.api.state.viewer.dreamValue,321);assert.equal(x.profile.revision,0);
  }
  btn('start').click();btn('yes').click();x.ack(x.deferred.at(-1),next,reply);await settle();
  assert.match(btn('result').textContent,/密使体验增加 1 天/);assert.equal(btn('start'),null);
  assert.equal(x.api.state.viewer.dreamValue,21);choose('craftsman');
  assert.equal(btn('start'),null);assert.match(btn('result').textContent,/已放飞.*密使超能力/);
  choose('envoy');const open=btn('drawer');open.click();open.click();
  assert.equal(trips,1);assert.equal(x.api.visible,false);x.api.destroy();
});

test('放飞密使超能力 · 续期使原确认失效，按更新后的到期时间顺延一天。错价、他人院子均无入口',async()=>{
  const {flight,envoyFlight}=(await import('../server/dream-catalog.mjs')).dreamCatalog();
  const x=setup([],[],{},flight,envoyFlight),d=x.world.get(x.profile.account),day=1780070400000;
  d.viewer.dreamValue=301;d.viewer.flight={day,chance:100};d.viewer.trial={expiresAt:day+12000,min:5,max:10};
  await x.init();await x.api.openWings();
  const btn=s=>x.get('.dream-flight-'+s);btn('open').click();x.get('.dream-choose-envoy').click();
  btn('start').click();const old=btn('yes'),time=day+10000;
  d.viewer.trial.expiresAt+=86400000;
  await x.api.refresh();assert.equal(btn('yes'),null);old.click();assert.equal(x.deferred.length,0);
  btn('start').click();btn('yes').click();
  const req=x.deferred.at(-1),body=req.options.body,from=d.viewer.trial.expiresAt;
  assert.equal(body.previousEnd,from);
  const f={requestId:body.requestId,id:'envoy',receiptId:'extended-pass',day,won:true,before:301,balance:1,
    spent:300,materials:[],chance:100,usedAt:time,trialUntil:from,trialAward:{claimedAt:time,from,expiresAt:from+86400000}};
  const next=structuredClone(d);next.viewer.flight.last=f;next.viewer.trial.expiresAt=from+86400000;next.viewer.dreamValue=1;
  x.ack(req,next,{receiptId:f.receiptId,flight:f,replayed:false,serverTime:time});await settle();
  assert.equal(x.api.state.viewer.trial.expiresAt,from+86400000);
  assert.match(btn('result').textContent,/密使体验增加 1 天/);assert.equal(btn('start'),null);
  x.api.close();x.setHost('1234562');x.api.setOwner('1234562');await x.api.openWings();
  assert.equal(btn('open'),null);x.api.destroy();
  const y=setup([],[],{},flight,{...envoyFlight,cost:1});y.world.get(y.profile.account).viewer.flight={day,chance:90};
  await y.init();await y.api.openWings();y.get('.dream-flight-open').click();
  assert.equal(y.get('.dream-choose-envoy'),null);y.api.destroy();
});
