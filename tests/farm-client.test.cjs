const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=['local-farm-art.js','local-farm-center.js','local-farm-pollen.js','local-farm-prince.js','local-farm-talent.js','local-farm-fortune.js','local-farm-deer.js','local-farm-green.js','local-farm-yam.js','local-farm-neighbors.js','local-farm.js'].map(name=>fs.readFileSync(path.join(__dirname,'../public/legacy',name),'utf8')).join('\n');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const catalogue={crops:[
  {id:'22000002',key:'strawberry',name:'草莓',level:1,seedPrice:12,sellPrice:9,growthMs:45000,yield:2,xp:2},
  {id:'22000001',key:'cotton',name:'棉花',level:2,seedPrice:25,sellPrice:18,growthMs:90000,yield:2,xp:4},
  {id:'22000004',key:'rice',name:'水稻',level:3,seedPrice:30,sellPrice:22,growthMs:150000,yield:2,xp:5},
  {id:'22000005',key:'apple',name:'苹果',level:4,seedPrice:45,sellPrice:32,growthMs:240000,yield:2,xp:7}
],rules:{farm:{maxWater:12,maxSun:12,regenMs:180000}}};
const makeFarm=()=>({owner:{account:'TEST-1',name:'种田小盒子'},level:1,xp:0,nextLevelXp:10,levelStartXp:0,water:8,sun:8,seeds:{},produce:{},plots:Array.from({length:12},(_,id)=>({id,unlocked:id<4,cropId:null,stage:0,ready:false,watered:false,sunned:false}))});
function setup({catalog=catalogue,observePollen}={}){
  const requests=[],listeners={},intervals=new Map(),timeouts=new Map();let now=100000,timerId=0;
  let profile={account:'TEST-1',name:'种田小盒子',coins:3000,scene:'farm'};
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  function matches(node,selector){
    if(selector.startsWith('.'))return node.className.split(/\s+/).includes(selector.slice(1));
    if(selector.startsWith('#'))return node.id===selector.slice(1);
    const data=selector.match(/^\[data-(\w+)="([^"]+)"\]$/);if(data)return node.dataset[data[1]]===data[2];
    const present=selector.match(/^\[data-(\w+)\]$/);if(present)return node.dataset[present[1]]!==undefined;
    if(selector==='button:not(:disabled)')return node.tagName==='button'&&!node.disabled;
    if(selector==='input:not(:disabled)')return node.tagName==='input'&&!node.disabled;
    if(selector==='select:not(:disabled)')return node.tagName==='select'&&!node.disabled;
    return node.tagName===selector;
  }
  class Element{
    constructor(tag){this.tagName=tag;this.className='';this.children=[];this.parentNode=null;this.isConnected=false;this._text='';this.attributes={};this.dataset={};this.style={};this.events={};this.disabled=false;this.hidden=false;
      this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/),...names])].join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(name=>!names.includes(name)).join(' ');}};}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
    set textContent(text){this._text=String(text);this.replaceChildren();}
    append(...nodes){for(const node of nodes){node.parentNode=this;node.isConnected=true;this.children.push(node);}}
    replaceChildren(...nodes){this.children.forEach(node=>{node.parentNode=null;node.isConnected=false;});this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;this.isConnected=false;}
    setAttribute(name,value){this.attributes[name]=String(value);}
    getAttribute(name){return this.attributes[name]??null;}
    addEventListener(name,fn){(this.events[name]??=[]).push(fn);}
    contains(child){return child===this||descendants(this).includes(child);}
    focus(){document.activeElement=this;}
    querySelectorAll(selector){return descendants(this).filter(node=>selector.split(',').some(choice=>matches(node,choice)));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    click(){if(!this.disabled)this.emit('click');}
    emit(type,properties={}){for(const fn of this.events[type]||[])fn({stopPropagation(){},preventDefault(){},...properties});}
  }
  const body=new Element('body');body.isConnected=true;
  const document={body,readyState:'complete',activeElement:body,createElement:tag=>new Element(tag),querySelector:selector=>body.querySelector(selector)};
  const context={document,console,crypto:require('node:crypto').webcrypto,performance:{now:()=>now},Date,encodeURIComponent,
    setInterval(fn){const id=++timerId;intervals.set(id,fn);return id;},clearInterval(id){intervals.delete(id);},setTimeout(fn){const id=++timerId;timeouts.set(id,fn);return id;},clearTimeout(id){timeouts.delete(id);},
    addEventListener(type,fn){(listeners[type]??=[]).push(fn);},
    BoxScenes:{current:'farm',load(id){this.current=id;emit('box:scenechanged',{id});}},
    BoxAPI:{getProfile:()=>profile,adopt(value){if(value?.account===profile.account&&Number.isSafeInteger(value.revision)&&Number.isSafeInteger(profile.revision)&&value.revision<profile.revision)return profile;profile=value;emit('box:profile',profile);return profile;},request(url,options){return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject})).then(data=>{if(data.profile&&options?.adoptProfile!==false)context.BoxAPI.adopt(data.profile);return data;});}}
  };
  context.window=context;function emit(type,detail){for(const fn of listeners[type]||[])fn({detail});}
  if(observePollen){
    let factory;
    Object.defineProperty(context,'createFarmPollen',{get:()=>factory,set:create=>{
      factory=ui=>{observePollen(ui);return create(ui);};
    }});
  }
  vm.runInNewContext(source,context);
  return {api:context.BoxFarm,requests,context,document,emit,get:selector=>document.querySelector(selector),get profile(){return profile;},
    tick(ms=1000){now+=ms;for(const fn of intervals.values())fn();},
    ack(request,farm,extra={}){request.resolve({farm,serverTime:now,profile,...extra});},
    async load(farm=makeFarm()){requests[0].resolve(catalog);await settle();assert.equal(requests[1].url,'/api/farm');this.ack(requests[1],farm);await settle();return farm;},
    scene(id){context.BoxScenes.load(id);}
  };
}
function pollenMemory(){
  const saved=new Map();
  return {saved,getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value),removeItem:key=>saved.delete(key)};
}
async function pollenTrip(t,storage=pollenMemory()){
  let ui;
  const {e,click,snapshot,posts,data}=await iceField(t,{complete:true,level:9,observePollen:api=>{ui=api;}});
  e.context.sessionStorage=storage;
  Object.assign(data.pollen,{purple:0,three:0,five:0,seven:0});
  const panel=()=>e.get('.farm-dialog');
  const friends=()=>{const req=e.requests.at(-1);assert.equal(req.url,'/api/friends');req.resolve({friends:[]});return settle();};
  const start=async(name='兔耳草',colour='七')=>{click('选择'+name+'配方');click('去采'+colour+'色花粉');await friends();};
  t.after(()=>assert.equal(posts().length,0));
  return {e,ui,click,snapshot,panel,storage,friends,data,start};
}

test('采粉目标 · 六色与冰淇淋球使用真实配方，回程先取最新库存，连按也不会扣料',async t=>{
  const {e,ui,panel,snapshot,start,data}=await pollenTrip(t);
  for(const [name,colour,pollen,id] of [['兔耳草','七','seven','study-rabbit'],['萌萌猫','三','three','study-cat'],
    ['蓬蓬莲','五','five','study-lotus'],['月半弯','紫','purple','study-moon'],['果冻布丁','红','red','study-pudding'],
    ['满天星','白','white','star'],['冰淇淋球','白','white','study-scoop']]){
    await start(name,colour);
    const goal=ui.goal();
    assert.deepEqual({...goal},{source:'center',recipeId:id,seedId:goal.seedId,name,pollen,cost:1,stock:data.pollen[pollen],missing:data.pollen[pollen]?0:1});
    const before=e.requests.length,old=panel(),wait=ui.returnGoal(old);
    assert.equal(await ui.returnGoal(old),false);assert.equal(e.requests.length,before+1);
    const req=e.requests[before];assert.equal(req.url,'/api/farm');assert.equal(req.options.adoptProfile,false);
    data.pollen[pollen]=3;e.ack(req,snapshot());
    assert.equal(await wait,true);assert.equal(ui.goal().missing,0);
    assert.equal(label(e,'选择'+name+'配方').getAttribute('aria-pressed'),'true');
    assert.match(e.get('.farm-center-steps').textContent,new RegExp('现有 3 份'+colour+'色花粉'));
    assert.equal(await ui.returnGoal(old),false);
  }
});

test('采粉目标 · 单次培育与独立满天星各回原入口，断线与好友目录晚到不会丢失配方',async t=>{
  const {e,ui,click,panel,snapshot,friends}=await pollenTrip(t);
  e.api.showStudy('study-moon');click('去蝴蝶之家采集紫色花粉');
  const roster=e.requests.at(-1),book=ui.returnGoal(panel());
  assert.equal(ui.goal().source,'study');
  roster.resolve({friends:[]});await settle();
  e.ack(e.requests.at(-1),snapshot());assert.equal(await book,true);
  assert.equal(e.get('.farm-recipe-choice').value,'study-moon');
  ui.star();ui.collect('white','star');await friends();
  const room={owner:e.profile.account,server:20,scene:'farm'};
  const live=e.context.BoxOnline={room,ready:false};
  const before=e.requests.length;
  assert.equal(await ui.returnGoal(panel()),false);assert.equal(e.requests.length,before);
  live.ready=true;
  const lost=ui.returnGoal(panel());e.requests.at(-1).reject(Error('断线'));
  assert.equal(await lost,false);assert.equal(ui.goal().source,'star');
  const retry=ui.returnGoal(panel());e.ack(e.requests.at(-1),snapshot());
  assert.equal(await retry,true);assert.ok(e.get('.farm-star-stock'));
});

test('采粉目标 · 访友只带配方，客场不读他人库存，回家与同站重开能重新核对并取消',async t=>{
  const {e,ui,start,panel,friends,snapshot,storage}=await pollenTrip(t);
  await start();
  const travel=async guest=>{
    const owner=guest?'TEST-2':e.profile.account;
    e.profile.visitOwner=owner;
    e.api.setOwner(owner);await settle();
    const farm=snapshot();farm.owner.account=owner;farm.pollen.stock.seven=guest?98:2;
    if(guest)delete farm.seedCenter;
    e.ack(e.requests.at(-1),farm,{readOnly:guest,viewerResources:{butterflies:[]}});
    await settle();e.api.showButterflies();await friends();
  };
  await travel(true);
  assert.equal(ui.goal().stock,null);assert.equal(ui.goal().missing,null);
  const before=e.requests.length;assert.equal(await ui.returnGoal(panel()),false);assert.equal(e.requests.length,before);
  await travel(false);assert.equal(ui.goal().stock,2);
  const raw=JSON.parse(storage.saved.get('box-farm-pollen-goal-v1'));
  assert.deepEqual(Object.keys(raw).sort(),['account','cost','pollen','recipeId','seedId','server','source']);
  const back=await pollenTrip(t,storage);
  assert.equal(back.ui.goal().name,'兔耳草');assert.equal(back.ui.goal().missing,1);
  back.e.api.showButterflies();await back.friends();
  const old=back.panel(),check=back.ui.returnGoal(old);
  back.ui.forgetGoal(old);back.e.ack(back.e.requests.at(-1),back.snapshot());
  assert.equal(await check,false);assert.equal(back.ui.goal(),null);assert.ok(back.e.get('.farm-flight-house'));
  assert.equal(storage.saved.has('box-farm-pollen-goal-v1'),false);
});

test('采粉目标 · 回程途中关闭再开、离场、换人、换站与登出，不采纳过期读档或抢开配方',async t=>{
  for(const change of ['reopen','home','account','server','logout']){
    const {e,ui,panel,storage,start,snapshot}=await pollenTrip(t);
    await start();const old={...e.profile},wait=ui.returnGoal(panel()),req=e.requests.at(-1);
    if(change==='reopen'){e.api.closeModal();e.api.showButterflies();}
    if(change==='home')e.scene('home');
    if(change==='account')e.context.BoxAPI.adopt({...old,account:'TEST-3',visitOwner:'TEST-3'});
    if(change==='server')e.context.BoxAPI.adopt({...old,server:3});
    if(change==='logout')e.emit('box:logout');
    e.ack(req,snapshot(),{profile:{...old,coins:0}});
    assert.equal(await wait,false);assert.equal(e.profile.coins,old.coins);assert.equal(e.get('.farm-center'),null);
    if(change==='reopen')assert.equal(ui.goal().recipeId,'study-rabbit');
    if(['server','account','logout'].includes(change))assert.equal(storage.saved.has('box-farm-pollen-goal-v1'),false);
  }
});

test('采粉目标 · 错站、错户、缺库存及原配方失效都不打开其他配方，存储被禁用仍可查看',async t=>{
  const blocked={getItem(){throw Error('disabled');},setItem(){throw Error('disabled');}};
  const {e,ui,start,snapshot,panel}=await pollenTrip(t,blocked);await start();
  e.profile.revision=2;
  for(const which of ['server','owner','stock','old','locked']){
    const wait=ui.returnGoal(panel()),profile={...e.profile},farm=snapshot();
    if(which==='server')profile.server++;
    if(which==='owner')farm.owner.account='TEST-2';
    if(which==='stock')delete farm.pollen.stock.seven;
    if(which==='old')profile.revision--;
    if(which==='locked')farm.seedCenter.cards.at(-1).phase='locked';
    e.ack(e.requests.at(-1),farm,{profile});
    assert.equal(await wait,false);assert.equal(e.profile.server,20);assert.ok(e.get('.farm-flight-house'));
  }
  assert.equal(ui.goal(),null);
});

test('采粉目标 · 连线重建或更新轮询先到，晚回旧数据不覆盖当前库存',async t=>{
  const {e,ui,start,panel,snapshot,data}=await pollenTrip(t);await start();
  const room={owner:e.profile.account,server:20,scene:'farm'};
  const live=e.context.BoxOnline={ready:true,room,sceneEpoch:'1:2'};
  let wait=ui.returnGoal(panel());
  live.sceneEpoch='2:3';
  e.ack(e.requests.at(-1),snapshot());assert.equal(await wait,false);
  const old=snapshot();wait=ui.returnGoal(panel());
  const req=e.requests.at(-1);
  e.api.refresh();await settle();
  data.pollen.seven=5;
  e.ack(e.requests.at(-1),snapshot(),{serverTime:110000});await settle();
  e.ack(req,old,{serverTime:100100});assert.equal(await wait,false);
  assert.equal(ui.goal().stock,5);assert.ok(e.get('.farm-flight-house'));
});

function label(e,text){return e.document.body.querySelectorAll('button').find(button=>button.getAttribute('aria-label')===text);}

test('episode2 removal first confirms the exact planted instance, and cancellation cannot issue a farm write',async()=>{
  const e=setup(),farm=makeFarm();farm.plots[0]={...farm.plots[0],cropId:'22000002',plantedAt:100000,readyAt:145000,sowRemaining:7};await e.load(farm);e.get('[data-plot="0"]').click();label(e,'铲除草莓').click();assert.match(e.get('.farm-remove-question').textContent,/无法恢复/);assert.equal(label(e,'确认铲除作物').textContent,'确定');assert.equal(label(e,'取消铲除作物').textContent,'取消');assert.equal(e.requests.length,2);label(e,'取消铲除作物').click();assert.ok(label(e,'铲除草莓'));assert.equal(e.requests.length,2);
});
test('episode2 confirmed removal waits for acknowledgement, sends its frozen plant identity, and blocks duplicates',async()=>{
  const e=setup(),farm=makeFarm();farm.plots[0]={...farm.plots[0],cropId:'22000002',plantedAt:100000,readyAt:145000,sowRemaining:7};await e.load(farm);e.get('[data-plot="0"]').click();label(e,'铲除草莓').click();label(e,'确认铲除作物').click();label(e,'确认铲除作物').click();assert.equal(e.requests.length,3);assert.deepEqual(JSON.parse(JSON.stringify(e.requests[2].options.body)),{action:'remove',plot:0,cropId:'22000002',plantedAt:100000});assert.ok(e.get('.farm-plant'));
  e.ack(e.requests[2],{...farm,plots:farm.plots.map(plot=>plot.id===0?{...plot,cropId:null,plantedAt:null,readyAt:null}:plot)});await settle();assert.equal(e.get('#farmModal'),null);assert.equal(e.get('.farm-plant'),null);assert.match(label(e,'第1块田地 · 点击播种 · 今日剩余播种 7 次').getAttribute('aria-label'),/7 次/);
});
test('episode2 old removal confirmations cannot remove a newly planted crop or remount after leaving',async()=>{
  const e=setup(),farm=makeFarm();farm.plots[0]={...farm.plots[0],cropId:'22000002',plantedAt:100000,readyAt:145000};await e.load(farm);e.get('[data-plot="0"]').click();label(e,'铲除草莓').click();const old=label(e,'确认铲除作物');e.api.refresh();await settle();e.ack(e.requests[2],{...farm,plots:farm.plots.map(plot=>plot.id===0?{...plot,plantedAt:100100}:plot)});await settle();old.click();assert.equal(e.requests.length,3);assert.equal(e.get('#farmModal'),null);
  e.get('[data-plot="0"]').click();label(e,'铲除草莓').click();const detached=label(e,'确认铲除作物');e.scene('home');detached.click();assert.equal(e.requests.length,3);assert.equal(e.get('#farmLayer'),null);
});
test('episode2 a spent sowing slot is refused locally and unchanged stock can be planted only in an available slot',async()=>{
  const e=setup(),farm=makeFarm();farm.seeds={'22000002':2};farm.plots[0].sowRemaining=0;await e.load(farm);e.get('[data-plot="0"]').click();assert.equal(e.get('.farm-drawer'),null);assert.equal(e.requests.length,2);
  e.api.showDrawer('seeds',0);assert.equal(label(e,'播种草莓').disabled,true);assert.match(e.get('.farm-sow-hint').textContent,/剩余播种 0 次/);e.api.showDrawer('seeds',1);assert.equal(label(e,'播种草莓').disabled,false);assert.equal(e.requests.length,2);
});
function beginPurchase(e,name='草莓'){e.api.showMarket();label(e,'购买'+name+'种子').click();label(e,'确认购买'+name+'种子').click();}

test('farm starts with actual empty inventory and purchase waits for one server acknowledgement',async()=>{
  const e=setup(),farm=await e.load();assert.equal(e.get('.farm-owner').textContent,'种田小盒子的农场');assert.equal(e.get('.farm-level').textContent,'农场 LV 1');assert.equal(e.get('.farm-field').children.length,4);
  e.api.showDrawer();assert.equal(e.get('.farm-seed-grid').children.length,6);assert.equal(e.get('.farm-seed-count'),null);assert.equal(e.get('.farm-inventory-empty').textContent,'还没有种子，去市场选购吧');beginPurchase(e);label(e,'确认购买草莓种子').click();
  assert.equal(e.requests.length,3);assert.equal(e.requests[2].url,'/api/farm/action');assert.deepEqual(JSON.parse(JSON.stringify(e.requests[2].options.body)),{action:'buy',cropId:'22000002',quantity:1});
  assert.equal(farm.seeds['22000002'],undefined);assert.equal(e.profile.coins,3000);assert.equal(e.get('.farm-purchase-balance').textContent,'盒币：3000');
  e.ack(e.requests[2],{...farm,seeds:{'22000002':1}},{profile:{...e.profile,coins:2988}});await settle();
  assert.equal(e.get('.farm-seed-count').textContent,'1');assert.equal(e.get('.farm-wallet').textContent,'盒币：2988');assert.equal(label(e,'播种草莓').disabled,false);
});

test('a rejected purchase leaves balances and seeds unchanged and offers deliberate retry',async()=>{
  const e=setup();await e.load();beginPurchase(e);e.requests[2].reject(Error('余额不足'));await settle();
  assert.equal(e.profile.coins,3000);assert.equal(e.get('.farm-seed-count'),null);assert.equal(e.get('.farm-notice').textContent,'余额不足');assert.equal(label(e,'确认购买草莓种子').disabled,false);
  label(e,'确认购买草莓种子').click();assert.equal(e.requests.length,4);
});

test('empty-plot seed choice sends its exact plot and sowing closes only after the server commits',async()=>{
  const e=setup(),farm=makeFarm();farm.seeds={'22000002':2};await e.load(farm);
  e.get('[data-plot="1"]').click();assert.equal(e.get('.farm-sow-hint').textContent,'第2块田地');label(e,'播种草莓').click();label(e,'播种草莓').click();
  assert.equal(e.requests.length,3);assert.deepEqual(JSON.parse(JSON.stringify(e.requests[2].options.body)),{action:'sow',plot:1,cropId:'22000002'});assert.equal(e.api.visible,true);assert.equal(e.get('.farm-plant'),null);
  const grown={...farm,seeds:{'22000002':1},plots:farm.plots.map(plot=>plot.id===1?{...plot,cropId:'22000002',plantedAt:100000,readyAt:145000}:plot)};
  e.ack(e.requests[2],grown);await settle();assert.equal(e.api.visible,false);assert.ok(e.get('.farm-plant'));assert.equal(e.get('.farm-field').children.length,4);
});

test('elapsed display time requests confirmation and cannot grant a harvest before server readiness',async()=>{
  const e=setup(),farm=makeFarm();farm.plots[0]={...farm.plots[0],cropId:'22000002',plantedAt:100000,readyAt:145000};await e.load(farm);
  e.get('[data-plot="0"]').click();assert.equal(label(e,'收获草莓'),undefined);e.tick(46000);await settle();
  assert.equal(e.get('.farm-growing-time').textContent,'正在确认成熟状态…');assert.equal(label(e,'收获草莓'),undefined);assert.equal(e.requests[2].url,'/api/farm');assert.equal(farm.produce['22000002'],undefined);
  const mature={...farm,plots:farm.plots.map(plot=>plot.id===0?{...plot,ready:true,stage:2,seedId:'22000002',growthRules:{yield:2,xp:2}}:plot)};e.ack(e.requests[2],mature);await settle();assert.equal(label(e,'收获草莓').disabled,false);
  label(e,'收获草莓').click();assert.equal(e.requests[3].options.body.action,'harvest');assert.equal(e.get('#farmModal')!==null,true);assert.equal(farm.produce['22000002'],undefined);
  const harvested={...mature,produce:{'22000002':2},plots:mature.plots.map(plot=>plot.id===0?{...plot,cropId:null,ready:false,stage:0}:plot)};e.ack(e.requests[3],harvested,{receiptId:'harvest-1',harvest:{cropId:'22000002',seedId:'22000002',quantity:2,xp:2}});await settle();assert.equal(e.get('#farmModal'),null);e.api.showDrawer('produce');assert.equal(e.get('.farm-seed-count').textContent,'2');
});

test('watering consumes only server resource state and disables repeat care for that crop',async()=>{
  const e=setup(),farm=makeFarm();farm.plots[0]={...farm.plots[0],cropId:'22000002',plantedAt:100000,readyAt:145000};await e.load(farm);
  e.get('[data-plot="0"]').click();label(e,'给草莓浇水').click();assert.equal(farm.water,8);assert.equal(label(e,'给草莓浇水').disabled,true);
  const watered={...farm,water:7,plots:farm.plots.map(plot=>plot.id===0?{...plot,watered:true,readyAt:138250}:plot)};e.ack(e.requests[2],watered);await settle();
  assert.equal(label(e,'给草莓浇水').disabled,true);assert.equal(label(e,'给草莓播撒阳光').disabled,false);assert.equal(e.get('.farm-water').textContent,'7');assert.ok(e.get('.farm-care-effect'));
  label(e,'给草莓浇水').click();assert.equal(e.requests.length,3);
});

test('visiting uses the chosen real owner query and never enables ownership-changing actions',async()=>{
  const e=setup();await e.load();e.api.setOwner('TEST-2');await settle();assert.equal(e.requests[2].url,'/api/farm?owner=TEST-2');
  const friend=makeFarm();friend.owner={account:'TEST-2',name:'好友的名字'};friend.seeds={'22000002':5};friend.produce={'22000002':4};friend.plots[0]={...friend.plots[0],cropId:'22000002',ready:true,stage:2};
  e.ack(e.requests[2],friend,{readOnly:true});await settle();assert.equal(e.get('.farm-owner').textContent,'好友的名字的农场');e.api.showDrawer();assert.equal(label(e,'购买草莓种子').disabled,true);assert.equal(label(e,'播种草莓').disabled,true);
  e.api.closeDrawer();e.get('[data-plot="0"]').click();assert.equal(label(e,'收获草莓').disabled,true);label(e,'收获草莓').click();assert.equal(e.requests.filter(request=>request.options?.method==='POST').length,0);
});

test('pending reads and writes cannot remount UI after leaving the farm',async()=>{
  const e=setup();await e.load();beginPurchase(e);e.scene('home');assert.equal(e.api.active,false);assert.equal(e.get('#farmLayer'),null);assert.equal(e.get('#farmModal'),null);
  e.ack(e.requests[2],makeFarm());await settle();assert.equal(e.api.active,false);assert.equal(e.get('#farmLayer'),null);
  e.scene('farm');assert.ok(e.get('#farmLayer'));await settle();assert.equal(e.requests[3].url,'/api/farm');e.scene('home');e.ack(e.requests[3],makeFarm());await settle();assert.equal(e.get('#farmLayer'),null);
});

test('an unchanged refresh preserves focused plot controls and open drawer controls',async()=>{
  const e=setup(),farm=await e.load();const plot=e.get('[data-plot="0"]');plot.focus();e.api.refresh();await settle();e.ack(e.requests[2],farm);await settle();assert.equal(e.document.activeElement,plot);assert.equal(e.get('[data-plot="0"]'),plot);
  e.api.showDrawer();const buy=label(e,'打开农场市场');buy.focus();e.api.refresh();await settle();const request=e.requests.at(-1);e.ack(request,farm);await settle();assert.equal(e.document.activeElement,buy);assert.equal(label(e,'打开农场市场'),buy);
});

test('plant dialog traps keyboard focus and Escape closes it without a farm action',async()=>{
  const e=setup(),farm=makeFarm();farm.plots[0]={...farm.plots[0],cropId:'22000002',plantedAt:100000,readyAt:145000};await e.load(farm);e.get('[data-plot="0"]').click();
  const modal=e.get('#farmModal'),panel=e.get('.farm-dialog'),last=label(e,'铲除草莓');assert.equal(e.document.activeElement,panel);modal.emit('keydown',{key:'Tab',shiftKey:true});assert.equal(e.document.activeElement,last);
  modal.emit('keydown',{key:'Escape'});assert.equal(e.get('#farmModal'),null);assert.equal(e.requests.filter(request=>request.options?.method==='POST').length,0);
});

test('a late pre-purchase GET cannot replace committed inventory or the global wallet',async()=>{
  const e=setup(),farm=await e.load();e.api.showDrawer();e.api.refresh();await settle();const oldRead=e.requests[2];assert.equal(oldRead.options.adoptProfile,false);
  beginPurchase(e);e.ack(e.requests[3],{...farm,seeds:{'22000002':1}},{profile:{...e.profile,coins:2988}});await settle();assert.equal(e.get('.farm-seed-count').textContent,'1');
  e.ack(oldRead,farm,{profile:{...e.profile,coins:3000}});await settle();assert.equal(e.get('.farm-seed-count').textContent,'1');assert.equal(e.profile.coins,2988);assert.equal(e.get('.farm-wallet').textContent,'盒币：2988');
});

function quoteProduce(farm,catalog=catalogue,hash='a'.repeat(64)){
  const items=Object.entries(farm.produce).filter(([,n])=>n>0).map(([cropId,quantity])=>{
    const row=catalog.crops.find(c=>c.id===cropId);
    return {cropId,quantity,name:row.name,unitPrice:row.sellPrice,coins:quantity*row.sellPrice};
  });
  const amount=items.reduce((total,item)=>total+item.quantity,0);
  return {...farm,saleAllQuote:{items,canSellAll:!!amount,quoteHash:hash,ownerAccount:farm.owner.account,typeCount:items.length,
    totalQuantity:amount,coins:items.reduce((total,item)=>total+item.coins,0),crystals:amount}};
}
function quotedSale(e,request,cropId,quantity,hash='a'.repeat(64)){
  const {requestId}=request.options.body;
  assert.match(requestId,/^[0-9a-f-]{36}$/);
  assert.deepEqual(requestBody(request),{action:'sell',cropId,quantity,requestId,quoteHash:hash});
  assert.equal(request.options.adoptProfile,false);return requestId;
}
function ackItem(e,req,farm,coins,extra={}){
  const {requestId,quoteHash,cropId,quantity}=req.options.body;
  e.ack(req,farm,{requestId,quoteHash,sale:{cropId,quantity,coins},receiptId:'a-real-receipt',replayed:false,
    profile:{...e.profile,coins:e.profile.coins+coins},...extra});
}
// 旧档与本次糯米放在同一仓格中，报价说明旧货先出，切换或重查不能改变分摊。
const riceCatalog={...catalogue,crops:catalogue.crops.concat({
  id:'22000025',key:'glutinous',name:'糯米',sellPrice:1,level:1,seedPrice:5,growthMs:240000,yield:10,xp:6
})};
function quoteRice(quantity=12,legacyQuantity=2,hash='a',other=0){
  const common={cropId:'22000025',unitPrice:1,legacyPrice:5,legacyQuantity};
  const produce={'22000025':quantity};
  if(other)produce['22000002']=other;
  const result=quoteProduce({...makeFarm(),produce,ricePrice:common},riceCatalog,hash.repeat(64));
  const quote=result.saleAllQuote;
  const rice=quote.items.find(i=>i.cropId===common.cropId);
  if(rice)Object.assign(rice,common,{coins:legacyQuantity*5+(quantity-legacyQuantity)});
  quote.coins+=legacyQuantity*4;
  return result;
}
test('糯米价签 · 仓格可查价格，单卖先出旧货，跨过旧量后只加一币',async()=>{
  const e=setup({catalog:riceCatalog});await e.load(quoteRice());e.api.showDrawer('produce');
  const slot=label(e,'糯米，数量 12');slot.emit('focus');
  assert.match(slot.querySelector('.farm-market-info').textContent,/出售单价：1盒币/);
  assert.match(slot.querySelector('.farm-market-info').textContent,/先售旧货 2 份，每份 5 盒币/);
  slot.click();
  assert.equal(e.get('.farm-sale-total').textContent,'5');
  label(e,'增加出售数量').click();assert.equal(e.get('.farm-sale-total').textContent,'10');
  label(e,'增加出售数量').click();assert.equal(e.get('.farm-sale-total').textContent,'11');
  assert.match(e.get('.farm-sale-feedback').textContent,/旧 2×5、新 1×1/);
  label(e,'出售糯米').click();
  quotedSale(e,e.requests[2],'22000025',3);
  const sale={cropId:'22000025',quantity:3,coins:11,unitPrice:1,legacyQuantity:2,legacyPrice:5};
  ackItem(e,e.requests[2],quoteRice(9,0,'b'),11,{sale});await settle();
  assert.equal(e.get('.farm-sold-coins').textContent,'11');assert.equal(e.profile.coins,3011);
  label(e,'知道了').click();label(e,'糯米，数量 9').click();
  label(e,'最大出售数量').click();assert.equal(e.get('.farm-sale-total').textContent,'9');
});
test('糯米价签 · 旧份数、单价或总价不吻合，不能拿过时报价单卖或全部出售',async()=>{
  for(const damage of [f=>f.ricePrice.legacyQuantity=1,f=>delete f.ricePrice,
    f=>f.saleAllQuote.items[0].legacyQuantity=0,f=>f.saleAllQuote.items[0].legacyPrice=6,
    f=>f.saleAllQuote.items[0].unitPrice=5,f=>f.saleAllQuote.items[0].coins=12]){
    const e=setup({catalog:riceCatalog}),farm=quoteRice();
    damage(farm);await e.load(farm);e.api.showDrawer('produce');
    assert.equal(label(e,'全部出售').disabled,true);
    label(e,'糯米，数量 12').click();
    assert.equal(e.get('.farm-sale-input'),null);assert.equal(e.profile.coins,3000);
    assert.equal(e.requests.some(r=>r.options?.body?.action==='sell'),false);
  }
});
test('糯米价签 · 单卖回单缺少旧价数量不能入账，重查只用原价原单',async()=>{
  const e=setup({catalog:riceCatalog});await e.load(quoteRice());e.api.showDrawer('produce');
  label(e,'糯米，数量 12').click();label(e,'最大出售数量').click();label(e,'出售糯米').click();
  const orig=e.requests[2],next=quoteRice(3,0,'b');
  ackItem(e,orig,next,20);await settle();
  assert.equal(e.profile.coins,3000);assert.equal(e.requests[3].url,'/api/farm');
  e.ack(e.requests[3],next,{profile:{...e.profile,coins:3020}});await settle();e.api.closeModal();
  label(e,'核对上笔出售').click();assert.equal(e.get('.farm-sale-total').textContent,'20');
  label(e,'核对上笔糯米出售').click();const again=e.requests[4];assert.deepEqual(requestBody(again),{...requestBody(orig),checkOnly:true});
  const sale={quantity:12,coins:20,...quoteRice().ricePrice};
  ackItem(e,again,next,20,{sale,checkOnly:true,replayed:true,profile:{...e.profile,coins:3020}});await settle();
  assert.equal(e.profile.coins,3020);assert.equal(e.get('.farm-sold-coins').textContent,'20');
  assert.equal(e.get('.farm-seed-count').textContent,'3');
});
test('糯米价签 · 全部出售逐行列出新旧金额，回执混入另一份旧数量不能确认',async()=>{
  for(const bad of [true,false]){
    const e=setup({catalog:riceCatalog}),farm=quoteRice(12,2,'c',3);
    await e.load(farm);e.api.showDrawer('produce');label(e,'全部出售').click();
    assert.match(e.get('.farm-sale-coins').textContent,/47 盒币/);
    assert.match(e.get('.farm-sale-items').textContent,/旧 2×5、新 10×1.*20 盒币/);
    label(e,'确认全部出售').click();
    const req=e.requests[2],body=req.options.body;
    assert.equal(body.action,'sellAll');assert.equal(body.quoteHash,'c'.repeat(64));
    const saleAll={...farm.saleAllQuote,items:farm.saleAllQuote.items.map(i=>({...i})),
      id:'rice-bulk',requestId:body.requestId,createdAt:123456};
    if(bad)saleAll.items.find(i=>i.cropId==='22000025').legacyQuantity++;
    e.ack(req,quoteRice(0,0,'d'),{receiptId:'rice-bulk',saleAll,replayed:false,profile:{...e.profile,coins:3047}});
    await settle();assert.equal(e.profile.coins,bad?3000:3047);
    if(bad)assert.equal(e.requests[3].url,'/api/farm');
  }
});


test('请求在送达前断线，单卖与整仓核对即使库存完全相同也只查原单，无单回仓后须重新确认',async()=>{
  for(const all of [true,false]){
    const e=setup({catalog:riceCatalog}),farm=quoteRice(10,0);
    await e.load(farm);e.api.showDrawer('produce');
    const start=()=>{
      if(all)label(e,'全部出售').click();
      else{label(e,'糯米，数量 10').click();label(e,'最大出售数量').click();}
      label(e,all?'确认全部出售':'出售糯米').click();
    };
    start();
    const sent=e.requests[2],initial=requestBody(sent);
    assert.equal(initial.action,all?'sellAll':'sell');assert.ok(!Object.hasOwn(initial,'checkOnly'));
    sent.reject(Error('未送达'));await settle();
    assert.equal(e.requests[3].url,'/api/farm');e.ack(e.requests[3],farm);await settle();
    e.api.closeModal();e.api.showDrawer('produce');
    label(e,all?'核对上笔整仓出售':'核对上笔出售').click();
    const check=label(e,all?'核对上笔全部出售':'核对上笔糯米出售');
    assert.ok(check&&!check.disabled);check.click();
    assert.deepEqual(requestBody(e.requests[4]),{...initial,checkOnly:true});
    e.requests[4].reject(Object.assign(Error('请在自家农场核对'),{code:'FARM_SALE_ROOM',status:403}));await settle();
    e.ack(e.requests[5],farm);await settle();
    assert.ok(!check.disabled);check.click();
    assert.deepEqual(requestBody(e.requests[6]),{...initial,checkOnly:true});
    e.requests[6].reject(Object.assign(Error('未查到原单，没有重新出售'),{code:'FARM_SALE_NOT_FOUND',status:409}));await settle();
    assert.equal(e.get('#farmModal'),null);assert.equal(e.requests[7].url,'/api/farm');
    e.ack(e.requests[7],farm);await settle();
    assert.equal(e.profile.coins,3000);assert.equal(e.get('.farm-sold-coins'),null);
    check.emit('click');assert.equal(e.requests.length,8);
    start();const fresh=requestBody(e.requests[8]);
    assert.equal(fresh.action,initial.action);assert.notEqual(fresh.requestId,initial.requestId);
    assert.ok(!Object.hasOwn(fresh,'checkOnly'));
  }
});

test('第 2 集 · 六级进度按本级起点计算，保留累计读数，升级、满级和旧资料均有显示',async()=>{
  for(const [xp,level,start,next,visible] of [[161,6,160,240,1],[167,6,160,240,7],[173,6,160,240,13],
    [178,6,160,240,18],[240,7,240,360,0],[5200,20,5100,null,5200],[178,6,undefined,240,178]]){
    const e=setup();
    await e.load({...makeFarm(),level,xp,levelStartXp:start,nextLevelXp:next});
    assert.equal(e.get('.farm-xp-value').textContent,String(visible));
    const bar=e.get('.farm-xp');
    assert.ok(bar.title.includes('经验 '+xp));
    if(start&&next){
      assert.match(bar.getAttribute('aria-label'),new RegExp('本级经验 '+visible+' / '+(next-start)+'，累计经验 '+xp));
      assert.equal(e.get('.farm-xp-fill').style.width,visible/(next-start)*100+'%');
    }
    e.api.close();
  }
});

test('single sale limits the largest batch to 99 and confirms the chosen price and stock',async()=>{
  const e=setup(),farm=quoteProduce({...makeFarm(),produce:{'22000002':250}});await e.load(farm);
  e.api.showDrawer('produce');label(e,'草莓，数量 250').click();
  assert.equal(e.get('.farm-sale-input').value,'1');assert.equal(e.get('.farm-sale-total').textContent,'9');
  label(e,'最大出售数量').click();assert.equal(e.get('.farm-sale-input').value,'99');assert.equal(e.get('.farm-sale-total').textContent,'891');
  assert.equal(label(e,'增加出售数量').disabled,true);assert.match(e.get('.farm-sale-feedback').textContent,/99/);
  assert.equal(e.requests.length,2);label(e,'出售草莓').click();quotedSale(e,e.requests[2],'22000002',99);
  assert.equal(e.get('.farm-seed-count').textContent,'250');
  ackItem(e,e.requests[2],quoteProduce({...farm,produce:{'22000002':151}}),891);
  await settle();assert.equal(e.get('.farm-seed-count').textContent,'151');assert.equal(e.get('.farm-sold-coins').textContent,'891');
  label(e,'知道了').click();assert.equal(e.get('#farmModal'),null);assert.ok(e.get('.farm-drawer'));
});

test('farm drawer keeps the newer adopted wallet when a valid farm read contains an older profile revision',async()=>{
  const e=setup(),farm=makeFarm();farm.seeds={'22000002':1};await e.load(farm);e.api.showDrawer();e.context.BoxAPI.adopt({...e.profile,coins:2750,revision:3});
  e.api.refresh();await settle();e.ack(e.requests[2],{...farm,water:9},{profile:{...e.profile,coins:3000,revision:2}});await settle();
  assert.equal(e.profile.coins,2750);assert.equal(e.profile.revision,3);assert.equal(e.get('.farm-wallet').textContent,'盒币：2750');assert.equal(e.get('.farm-water').textContent,'9');
});

test('farm write response also uses the adopted newer wallet instead of retaining its rejected profile',async()=>{
  const e=setup(),farm=await e.load();beginPurchase(e);e.context.BoxAPI.adopt({...e.profile,coins:2500,revision:4});
  e.ack(e.requests[2],{...farm,seeds:{'22000002':1}},{profile:{...e.profile,coins:2988,revision:3}});await settle();
  assert.equal(e.profile.coins,2500);assert.equal(e.profile.revision,4);assert.equal(e.get('.farm-wallet').textContent,'盒币：2500');assert.equal(e.get('.farm-seed-count').textContent,'1');
});

test('seed drawer uses labelled bottle sprites while produce uses harvested artwork and quantity controls stay live',async()=>{
  const e=setup(),farm=makeFarm();farm.seeds={'22000002':1,'22000001':2,'22000004':3,'22000005':4};farm.produce={'22000002':5};await e.load(farm);e.api.showDrawer();
  const seeds=e.get('.farm-seed-grid').querySelectorAll('.farm-seed-picture');assert.equal(seeds.length,4);assert.ok(seeds.every(picture=>picture.className.includes('farm-seed-jar')));
  // Strawberry, cotton and rice use individual reference-led jars. Apple
  // keeps its atlas cell; produce remains the mature crop drawing.
  assert.deepEqual(seeds.map(picture=>picture.style.backgroundImage),['url("/legacy/life/episode2/seed-ordinary-strawberry-v1.png")','url("/legacy/life/episode2/seed-ordinary-cotton-v1.png")','url("/legacy/life/episode2/seed-ordinary-rice-v1.png")','url("/legacy/life/seed-jars.png")']);
  assert.equal(seeds[1].style.backgroundSize,'contain');
  assert.equal(seeds[2].style.backgroundSize,'contain');
  assert.deepEqual(seeds.map(picture=>picture.style.backgroundPosition),['center','center','center','100% 50%']);
  label(e,'增加数量').click();assert.equal(e.get('.farm-quantity-value').textContent,'2');label(e,'减少数量').click();assert.equal(e.get('.farm-quantity-value').textContent,'1');
  e.api.showDrawer('produce');const produce=e.get('.farm-seed-grid').querySelectorAll('.farm-seed-picture');assert.deepEqual(produce.map(picture=>picture.style.backgroundImage),['url("/legacy/life/episode2/produce-strawberry-v1.png")']);assert.ok(produce.every(picture=>!picture.className.includes('farm-seed-jar')&&picture.style.backgroundPosition===undefined&&picture.style.backgroundSize===undefined));assert.equal(e.get('.farm-seed-count').textContent,'5');
});

test('43-crop pagination reaches the actual research-only seed and atlas cell without inventing inventory',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),e=setup({catalog:lifeCatalog()}),farm=makeFarm();farm.level=9;farm.produce={'22000051':4};await e.load(quoteProduce(farm,lifeCatalog()));e.api.showMarket();
  for(let page=0;page<3;page++)label(e,'下一页市场').click();assert.equal(e.get('.farm-market-pages').textContent,'◀4 / 5▶');assert.equal(e.get('.farm-market-grid').children.length,12);assert.equal(label(e,'下一页市场').disabled,false);
  label(e,'更多种子').click();
  const research=label(e,'购买汽车嘟嘟种子');assert.equal(research.disabled,false);assert.equal(research.getAttribute('aria-disabled'),'true');research.click();assert.equal(e.get('.farm-purchase-input'),null);research.emit('focus');assert.equal(research.querySelector('.farm-market-info').hidden,false);assert.match(research.querySelector('.farm-market-info').textContent,/需要研究获得/);assert.ok(e.get('[data-crop="22000044"]').textContent.includes('研究获得'));assert.equal(e.requests.length,2);assert.equal(farm.seeds['22000044'],undefined);
  e.api.showDrawer('produce');e.get('[data-crop="22000051"]').click();assert.equal(label(e,'出售七彩音符').disabled,false);const picture=e.get('[data-crop="22000051"]').querySelector('.farm-seed-picture');assert.ok(picture.style.backgroundImage.includes('extended-crops.png'));assert.equal(picture.style.backgroundPosition,(200/7)+'% 100%');
});

test('seed study waits for committed material consumption and server-ready collection',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),e=setup({catalog:lifeCatalog()}),farm={...makeFarm(),magicCrystals:3,seeds:{'22000002':2},breeding:[],butterflies:[],tap:{leaking:true}};await e.load(farm);e.api.showStudy();
  label(e,'开始培育种子').click();label(e,'开始培育种子').click();assert.equal(e.requests.length,3);const {requestId}=e.requests[2].options.body,{pricingVersion,quoteHash,coinFee}=lifeCatalog().recipes.find(row=>row.id==='study-potato');
  assert.match(requestId,/^[a-f0-9-]{36}$/);assert.deepEqual(JSON.parse(JSON.stringify(e.requests[2].options.body)),{action:'breed',recipeId:'study-potato',pricingVersion,quoteHash,requestId});assert.equal(farm.magicCrystals,3);
  const job={id:'f74e3096-d0d5-471d-8ba2-44dd952b9424',requestId,pricingVersion,quoteHash,coinFee,recipeId:'study-potato',resultId:'22000003',resultQuantity:2,readyAt:130000,ready:false},pending={...farm,magicCrystals:0,seeds:{'22000002':0},breeding:[job]};e.ack(e.requests[2],pending,{requestId,breeding:job,receiptId:'c482370a-72c9-4d7b-bd37-8bde42d3ff14',replayed:false,profile:{...e.profile,coins:e.profile.coins-coinFee}});await settle();assert.equal(e.profile.coins,2990);assert.equal(label(e,'开始培育种子').disabled,true);assert.equal(label(e,'领取培育好的种子').disabled,true);assert.equal(e.get('.farm-magic-balance').textContent,'我的魔法水晶：0');
  e.tick(31000);await settle();assert.equal(e.requests[3].url,'/api/farm');assert.equal(label(e,'领取培育好的种子').disabled,true);assert.equal(pending.seeds['22000003'],undefined);
  const ready={...pending,breeding:[{...job,ready:true}]};e.ack(e.requests[3],ready);await settle();label(e,'领取培育好的种子').click();assert.deepEqual(JSON.parse(JSON.stringify(e.requests[4].options.body)),{action:'collectBreed',jobId:job.id});
  e.ack(e.requests[4],{...ready,breeding:[],seeds:{'22000002':0,'22000003':2}});await settle();assert.equal(label(e,'领取培育好的种子'),undefined);e.api.showDrawer();e.get('[data-crop="22000003"]')?.click();assert.equal(e.get('.farm-magic-balance'),null);
});

test('butterfly home uses real accepted-friend results and the selected owned instance',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),e=setup({catalog:lifeCatalog()}),farm={...makeFarm(),magicCrystals:3,butterflies:[{id:'owned-server-butterfly',createdAt:90000}],breeding:[]};await e.load(farm);e.api.showButterflies();assert.equal(e.requests[2].url,'/api/friends');assert.equal(label(e,'放飞蝴蝶到好友农场').disabled,true);
  e.requests[2].resolve({friends:[{account:'REAL-ACCEPTED',name:'实际好友'}]});await settle();assert.equal(e.get('.farm-friend-choice').children[0].textContent,'实际好友（REAL-ACCEPTED）');label(e,'放飞蝴蝶到好友农场').click();label(e,'确认放飞').click();assert.deepEqual(JSON.parse(JSON.stringify(e.requests[3].options.body)),{action:'butterfly',owner:'REAL-ACCEPTED',butterflyId:'owned-server-butterfly'});
  const target={...makeFarm(),owner:{account:'REAL-ACCEPTED',name:'实际好友'},visitors:[{id:'owned-server-butterfly',sender:{account:'TEST-1',name:'种田小盒子'}}]};e.ack(e.requests[3],{...farm,butterflies:[]},{viewerResources:{magicCrystals:3,butterflies:[]},targetFarm:target});await settle();assert.equal(e.get('.farm-owner').textContent,'种田小盒子的农场');assert.equal(label(e,'放飞蝴蝶到好友农场').disabled,true);assert.equal(e.get('.farm-butterfly-inventory').textContent,'我的蝴蝶：0召唤珍蝶 · 3 水晶');
});

async function visitHouse(friends=[],butterflies=[]){
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  const e=setup({catalog:lifeCatalog()});
  e.profile.server=20;
  await e.load({...makeFarm(),butterflies});
  e.api.showButterflies();e.requests.at(-1).resolve({friends});await settle();
  return e;
}

test('蝴蝶之家 · 空名单只打开唛唛，旧面板不能重复打开或发出好友申请',async()=>{
  const e=await visitHouse();let opens=0;
  e.context.BoxSocial={findFriends(){opens++;},visit(){assert.fail('没有已同意的好友');}};
  e.api.showButterflies();e.requests.at(-1).resolve({friends:[],outgoing:[{account:'2002'}]});await settle();
  const count=e.requests.length,find=label(e,'唛唛找好友');
  assert.equal(label(e,'放飞蝴蝶到好友农场').disabled,true);assert.equal(label(e,'拜访选中的好友农场'),undefined);
  find.click();find.click();assert.equal(e.api.visible,false);assert.equal(opens,1);assert.equal(e.requests.length,count);
});

test('蝴蝶之家 · 选中的农场和本人第二只蝴蝶一起出发，必须入户后主动点放养',async()=>{
  const friends=[{account:'2002',name:'露珠'},{account:'3003',name:'星雨'}];
  const pets=[{id:'one',kind:'pearl'},{id:'two',kind:'blue'}],e=await visitHouse(friends,pets);
  const trips=[];let arrive;
  e.context.BoxSocial={visit(target,scene,options){trips.push({target,scene,options});return new Promise(r=>{arrive=r;});}};
  for(const [key,value] of [['butterfly','two'],['friend','3003']]){
    const pick=e.get('.farm-'+key+'-choice');pick.value=value;pick.emit('change');
  }
  const count=e.requests.length,go=label(e,'拜访选中的好友农场');
  go.click();go.click();
  assert.equal(trips.length,1);assert.equal(e.requests.length,count);
  const {target,scene,options}=trips[0];
  assert.equal(target,'3003');assert.equal(scene,'farm');assert.equal(options.station,20);assert.equal(options.isCurrent(),true);
  e.api.setOwner(target);arrive(true);await settle();
  assert.equal(options.isCurrent(),false);assert.equal(e.requests.at(-1).url,'/api/farm?owner=3003');
  e.ack(e.requests.at(-1),{...makeFarm(),owner:friends[1],butterflies:[{id:'other'}]},{readOnly:true,viewerResources:{butterflies:pets}});
  await settle();assert.equal(e.api.visible,false);label(e,'放养蝴蝶').click();
  assert.equal(e.get('.farm-butterfly-choice').value,'two');assert.equal(e.requests.filter(r=>r.url==='/api/farm/action').length,0);
  label(e,'放飞蝴蝶到好友农场').click();label(e,'确认放飞').click();
  assert.deepEqual({...e.requests.at(-1).options.body},{action:'butterfly',owner:'3003',butterflyId:'two'});
});

test('蝴蝶之家 · 今日放完仍可查看图鉴，自己和朋友家都不能再点放飞',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),e=setup({catalog:lifeCatalog()});
  const friend={account:'2002',name:'露珠'},mine=[{id:'mine',kind:'pearl'}];
  const home={...makeFarm(),butterflies:mine,pollen:{flights:[],stock:{},releasesLeft:0}};
  const host={...makeFarm(),owner:friend,butterflies:[{id:'other',kind:'ring'}]};
  await e.load(home);e.api.showButterflies();e.requests.at(-1).resolve({friends:[friend]});await settle();
  function blocked(){
    const before=e.requests.length,release=label(e,'放飞蝴蝶到好友农场');
    assert.equal(release.disabled,true);release.click();release.emit('click');
    assert.equal(e.requests.length,before);
  }
  blocked();
  e.api.setOwner(friend.account);await settle();
  e.ack(e.requests.at(-1),host,{readOnly:true,viewerResources:{butterflies:mine,releasesLeft:0}});
  await settle();label(e,'放养蝴蝶').click();
  e.requests.at(-1).resolve({friends:[friend]});await settle();
  assert.equal(e.get('.farm-butterfly-choice').value,'mine');
  assert.match(e.get('.farm-flight-actions').textContent,/今日还能放 0 只/);
  assert.equal(e.get('.farm-pollen-stock'),null);
  label(e,'选择绢蝶').click();assert.match(e.get('.farm-flight-preview').textContent,/图鉴 绢蝶/);
  blocked();
  // 跨过早 8 点也不按本地钟恢复按钮，等访客自己的新额度。
  e.tick(86400000);await settle();blocked();
  assert.equal(e.requests.at(-1).url,'/api/farm?owner=2002');
  e.ack(e.requests.at(-1),host,{readOnly:true,viewerResources:{butterflies:mine,releasesLeft:5}});
  await settle();assert.match(e.get('.farm-flight-actions').textContent,/今日还能放 5 只/);
  const ready=label(e,'放飞蝴蝶到好友农场');assert.equal(ready.disabled,false);ready.click();label(e,'确认放飞').click();
  assert.deepEqual({...e.requests.at(-1).options.body},{action:'butterfly',owner:'2002',butterflyId:'mine'});
});

test('蝴蝶之家 · 访客最后一次放飞看本人回执，另一窗口先用完则重读正在拜访的农场',async()=>{
  const friend={account:'3003',name:'星雨'},pets=[{id:'one',kind:'blue'},{id:'two',kind:'ring'}];
  const host={...makeFarm(),owner:friend,butterflies:[]};
  for(const failed of [false,true]){
    const e=await visitHouse([friend],pets);
    e.api.setOwner(friend.account);await settle();
    e.ack(e.requests.at(-1),host,{readOnly:true,viewerResources:{butterflies:pets,releasesLeft:1}});
    await settle();label(e,'放养蝴蝶').click();
    e.requests.at(-1).resolve({friends:[friend]});await settle();
    assert.match(e.get('.farm-flight-actions').textContent,/今日还能放 1 只/);
    const old=label(e,'放飞蝴蝶到好友农场');old.click();label(e,'确认放飞').click();
    const sent=e.requests.at(-1),viewerResources={butterflies:pets.slice(1),releasesLeft:0};
    assert.deepEqual({...sent.options.body},{action:'butterfly',owner:'3003',butterflyId:'one'});
    if(failed){
      sent.reject(Object.assign(Error('次数已用完'),{code:'BUTTERFLY_DAILY_LIMIT',status:409}));await settle();
      assert.equal(label(e,'放飞蝴蝶到好友农场').disabled,true);
      assert.equal(e.requests.at(-1).url,'/api/farm?owner=3003');
      e.ack(e.requests.at(-1),host,{readOnly:true,viewerResources});
    }else e.ack(sent,{...makeFarm(),butterflies:pets.slice(1),pollen:{releasesLeft:0}},
      {receiptId:'last',targetFarm:host,viewerResources});
    await settle();assert.equal(e.get('.farm-butterfly-choice').value,'','不能改选剩余的第二只');
    assert.match(e.get('.farm-flight-actions').textContent,/今日还能放 0 只/);
    assert.equal(label(e,'放飞蝴蝶到好友农场').disabled,true);
    old.click();label(e,'放飞蝴蝶到好友农场').click();
    assert.equal(e.requests.filter(r=>r.url==='/api/farm/action').length,1);
  }
});

test('蝴蝶之家 · 换人、换站、关闭时取消拜访，撤销好友后只重读名单',async()=>{
  const friends=[{account:'2002',name:'落雪'},{account:'3003',name:'晨星'}],e=await visitHouse(friends);
  const trips=[];
  e.context.BoxSocial={visit(target,scene,options){return new Promise(done=>trips.push({target,options,done}));},findFriends(){}};
  function visit(){label(e,'拜访选中的好友农场').click();const trip=trips.at(-1);assert.ok(trip.options.isCurrent());return trip;}
  const choose=e.get('.farm-friend-choice');
  choose.value='3003';choose.emit('change');const first=visit();
  choose.value='2002';choose.emit('change');assert.ok(first.options.isCurrent(),'旧下拉框不能修改目标');
  const next=e.get('.farm-friend-choice');next.value='2002';next.emit('change');
  assert.ok(!first.options.isCurrent());first.done(true);
  const second=visit();e.profile.server=1;assert.ok(!second.options.isCurrent());second.done(false);
  e.api.closeModal();e.profile.server=20;await settle();assert.equal(e.requests.length,3);
  e.api.showButterflies();e.requests.at(-1).resolve({friends});await settle();
  const third=visit();e.api.closeModal();assert.ok(!third.options.isCurrent());third.done(false);await settle();
  e.api.showButterflies();e.requests.at(-1).resolve({friends});await settle();
  const last=visit();last.options.onError('需要先加为好友');last.done(false);await settle();
  assert.equal(e.requests.length,6);assert.equal(e.requests.at(-1).url,'/api/friends');
  e.requests.at(-1).resolve({friends:[]});await settle();
  assert.ok(label(e,'唛唛找好友'));assert.equal(label(e,'拜访选中的好友农场'),undefined);
  assert.equal(e.get('.farm-notice').textContent,'需要先加为好友');
});

test('回自己的蝴蝶之家等本人农场到达再打开，中途离场、换人或另开窗口不打断玩家',async()=>{
  for(const interrupt of ['','离场','换人','打开抽屉']){
    const e=await visitHouse();e.api.closeModal();let trip;
    e.context.BoxSocial={goHome(opts){trip=opts;}};
    e.api.setOwner('2002');await settle();
    e.ack(e.requests.at(-1),{...makeFarm(),owner:{account:'2002',name:'露珠'}},{readOnly:true,viewerResources:{butterflies:[]}});
    await settle();label(e,'放养蝴蝶').click();label(e,'回自己的蝴蝶之家').click();
    assert.equal(trip.scene,'farm');e.api.setOwner();await settle();
    const req=e.requests.at(-1);assert.equal(req.url,'/api/farm');const ready=trip.onReady();
    assert.equal(e.api.visible,false);assert.equal(e.get('.farm-flight-house'),null);
    if(interrupt==='离场')e.scene('1');
    if(interrupt==='换人')e.api.setOwner('3003');
    if(interrupt==='打开抽屉')e.api.showDrawer('tools');
    e.ack(req,{...makeFarm(),magicCrystals:12});await ready;await settle();
    if(interrupt)assert.equal(e.get('.farm-flight-house'),null,interrupt);
    else{assert.ok(e.get('.farm-pollen-stock'));assert.equal(e.get('.farm-magic-balance').textContent,'我的魔法水晶：12');}
  }
});

test('visiting releases the viewer butterfly to that real owner while summon and planting stay disabled',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),e=setup({catalog:lifeCatalog()});await e.load();e.api.setOwner('REAL-FRIEND');await settle();
  const farm={...makeFarm(),owner:{account:'REAL-FRIEND',name:'拜访主人'},magicCrystals:99,butterflies:[{id:'host-owned'}],breeding:[],tap:{leaking:true}};e.ack(e.requests[2],farm,{readOnly:true,viewerResources:{magicCrystals:3,butterflies:[{id:'viewer-owned'}]}});await settle();e.api.showButterflies();assert.equal(label(e,'召唤一只蝴蝶').disabled,true);assert.equal(e.get('.farm-magic-balance').textContent,'我的魔法水晶：3');label(e,'放飞蝴蝶到好友农场').click();label(e,'确认放飞').click();assert.deepEqual(JSON.parse(JSON.stringify(e.requests[4].options.body)),{action:'butterfly',owner:'REAL-FRIEND',butterflyId:'viewer-owned'});
  e.ack(e.requests[4],{...makeFarm(),magicCrystals:3,butterflies:[]},{viewerResources:{magicCrystals:3,butterflies:[]},targetFarm:{...farm,visitors:[{id:'viewer-owned',sender:{name:'种田小盒子'}}]}});await settle();assert.equal(e.get('.farm-owner').textContent,'拜访主人的农场');assert.equal(label(e,'放飞蝴蝶到好友农场').disabled,true);assert.equal(e.get('.farm-arriving-butterfly').getAttribute('aria-label'),'种田小盒子放飞的蝴蝶');
  label(e,'关闭').click();label(e,'关闭漏水水龙头').click();assert.deepEqual(JSON.parse(JSON.stringify(e.requests[5].options.body)),{action:'closeWater',owner:'REAL-FRIEND'});
});

test('failed study cannot consume client inventory and owner switches discard the open research dialog',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),e=setup({catalog:lifeCatalog()}),farm={...makeFarm(),magicCrystals:3,seeds:{'22000002':2},breeding:[],tap:{leaking:true}};await e.load(farm);e.api.showStudy();label(e,'开始培育种子').click();e.requests[2].reject(Object.assign(Error('水晶不足'),{status:409}));await settle();assert.equal(e.get('.farm-magic-balance').textContent,'我的魔法水晶：3');assert.equal(label(e,'开始培育种子').disabled,false);assert.equal(e.get('.farm-notice').textContent,'水晶不足');
  label(e,'开始培育种子').click();const oldWrite=e.requests[3];e.api.setOwner('REAL-FRIEND');await settle();assert.equal(e.get('#farmModal'),null);assert.equal(e.get('.farm-features'),null);
  assert.equal(e.requests.length,4);e.ack(oldWrite,{...farm,magicCrystals:0,seeds:{'22000002':0},breeding:[{id:'old-job'}]});await settle();assert.equal(e.requests[4].url,'/api/farm?owner=REAL-FRIEND');assert.equal(e.get('.farm-features'),null);
  const visited={...makeFarm(),owner:{account:'REAL-FRIEND',name:'新主人'},tap:{leaking:true}};e.ack(e.requests[4],visited,{readOnly:true});await settle();assert.equal(e.get('.farm-owner').textContent,'新主人的农场');assert.equal(label(e,'关闭漏水水龙头').disabled,false);assert.equal(e.get('#farmModal'),null);
});

test('drawer and manual refresh cannot start a competing GET during a write',async()=>{
  const e=setup(),farm=await e.load();e.tick(4000);e.api.showDrawer();await settle();const firstRefresh=e.requests[2];e.ack(firstRefresh,farm);await settle();beginPurchase(e);const write=e.requests[3];
  await e.api.refresh();e.api.showDrawer();await settle();assert.equal(e.requests.length,4);assert.equal(e.requests.filter(r=>r.url==='/api/farm').length,2);
  e.ack(write,{...farm,seeds:{'22000002':1}},{profile:{...e.profile,coins:2988}});await settle();assert.equal(e.get('.farm-seed-count').textContent,'1');assert.equal(e.get('.farm-wallet').textContent,'盒币：2988');
});

test('four source-led crop drawings follow acknowledged growth without enabling early harvest or creating produce',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  for(const id of ['22000034','22000030','22000031']){
    const e=setup({catalog:lifeCatalog()}),farm=makeFarm(),name=lifeCatalog().crops.find(c=>c.id===id).name;
    farm.level=9;farm.plots[0]={...farm.plots[0],cropId:id,stage:0,ready:false,progress:0,plantedAt:100000,readyAt:145000};await e.load(farm);
    e.get('[data-plot="0"]').click();assert.equal(e.get('.farm-plant').dataset.sourceStage,'0');assert.equal(label(e,'收获'+name),undefined);
    for(const [progress,stage,picture] of [[.4,0,'1'],[.8,1,'2']]){
      e.api.refresh();await settle();const updated={...farm,plots:farm.plots.map(p=>p.id===0?{...p,progress,stage}:p)};e.ack(e.requests.at(-1),updated);await settle();
      assert.equal(e.get('.farm-plant').dataset.sourceStage,picture);assert.equal(e.get('.farm-detail-picture').dataset.sourceStage,picture);assert.equal(label(e,'收获'+name),undefined);
    }
    e.tick(46000);await settle();assert.equal(e.get('.farm-plant').dataset.sourceStage,'2');assert.equal(label(e,'收获'+name),undefined);assert.equal(farm.produce[id],undefined);
    const mature={...farm,plots:farm.plots.map(p=>p.id===0?{...p,progress:1,stage:2,ready:true}:p)};e.ack(e.requests.at(-1),mature);await settle();
    assert.equal(e.get('.farm-plant').dataset.sourceStage,'3');assert.equal(label(e,'收获'+name).disabled,false);assert.equal(e.requests.filter(r=>r.options?.method==='POST').length,0);assert.equal(e.profile.coins,3000);assert.equal(farm.produce[id],undefined);
  }
});

// Harvested-product UI contracts. Existing setup/DOM/transport fixture above is unchanged.
const warehouseProductURLs = Object.freeze({
  '22000001': '/legacy/life/episode2/produce-cotton-v1.png',
  '22000002': '/legacy/life/episode2/produce-strawberry-v1.png',
  '22000016': '/legacy/life/episode2/produce-dotgrass-v1.png'
});
const warehouseSlot = (e, id) => e.get('.farm-seed-grid').children.find(slot => slot.dataset.crop === id);
const warehousePicture = (e, id) => warehouseSlot(e, id).querySelector('.farm-seed-picture');
const requestBody = request => JSON.parse(JSON.stringify(request.options.body));

// These quantities are isolated acknowledged fixture state, never recording quantities or live account data.
test('warehouse harvested images keep canonical names, actual stock and selection while bookflower and other produce remain available', async () => {
  const { lifeCatalog } = await import('../server/life-catalog.mjs'), catalog = lifeCatalog(), e = setup({ catalog }), farm = makeFarm();
  farm.level = 9; farm.produce = { '22000001': 7, '22000002': 11, '22000016': 4, '22000017': 2, '22000004': 3, '22000005': 6 };
  const original = JSON.stringify(farm); await e.load(quoteProduce(farm,catalog)); e.api.showDrawer('produce');
  for (const [id, url] of Object.entries(warehouseProductURLs)) {
    const row = catalog.crops.find(row => row.id === id), slot = warehouseSlot(e, id), picture = warehousePicture(e, id);
    assert.equal(picture.style.backgroundImage, 'url("' + url + '")'); assert.equal(picture.className.includes('farm-seed-jar'), false);
    assert.equal(slot.querySelector('.farm-seed-name').textContent, row.name); assert.equal(slot.querySelector('.farm-seed-count').textContent, String(farm.produce[id]));
    assert.equal(slot.getAttribute('aria-label'), row.name + '，数量 ' + farm.produce[id]); slot.click();
    assert.equal(warehouseSlot(e, id).getAttribute('aria-pressed'), 'true'); assert.equal(e.get('.farm-sale-input').value, '1'); assert.equal(label(e, '出售' + row.name).disabled, false);
    assert.equal(e.get('.farm-sale-picture').style.backgroundImage,picture.style.backgroundImage);
    e.api.closeModal();
  }
  assert.equal(warehousePicture(e, '22000017').style.backgroundImage, 'url("/legacy/life/episode2/produce-bookflower-v1.png")');
  for (const id of ['22000004', '22000005']) { assert.equal(warehousePicture(e, id).style.backgroundImage, 'url("/legacy/life/crops.png")'); assert.ok(warehousePicture(e, id).style.backgroundPosition.endsWith('100%')); }
  assert.equal(JSON.stringify(farm), original); assert.equal(e.profile.coins, 3000); assert.equal(e.requests.length, 2);
});

test('each new harvested thumbnail sells only the chosen canonical item and quantity after one authoritative acknowledgement', async () => {
  const { lifeCatalog } = await import('../server/life-catalog.mjs'), catalog = lifeCatalog();
  for (const [id, url] of Object.entries(warehouseProductURLs)) {
    const e = setup({ catalog }), farm = makeFarm(), row = catalog.crops.find(row => row.id === id); farm.level = 9; farm.seeds = { [id]: 3 }; farm.produce = { [id]: 5, '22000004': 1 };
    await e.load(quoteProduce(farm,catalog));e.api.showDrawer('produce',null,id);warehouseSlot(e,id).click();
    label(e,'增加出售数量').click();assert.equal(e.get('.farm-sale-input').value,'2');
    const sell = label(e, '出售' + row.name); sell.click(); sell.click();
    assert.equal(e.requests.length, 3); assert.equal(e.requests[2].url, '/api/farm/action'); quotedSale(e,e.requests[2],id,2);
    assert.equal(warehouseSlot(e, id).querySelector('.farm-seed-count').textContent, '5'); assert.equal(e.profile.coins, 3000); assert.equal(farm.produce[id], 5); assert.equal(farm.seeds[id], 3);
    const remaining = quoteProduce({ ...farm, produce: { ...farm.produce, [id]: 3 } },catalog);ackItem(e,e.requests[2],remaining,row.sellPrice*2);await settle();
    assert.equal(warehouseSlot(e, id).querySelector('.farm-seed-count').textContent, '3'); assert.equal(warehousePicture(e, id).style.backgroundImage, 'url("' + url + '")');
    assert.equal(warehouseSlot(e, id).getAttribute('aria-pressed'), 'true');assert.equal(e.get('.farm-sold-coins').textContent,String(row.sellPrice*2));
    assert.equal(e.profile.coins,3000+row.sellPrice*2);assert.equal(remaining.seeds[id],3);
  }
});

test('the three warehouse replacements never substitute seed jars, mature beds, plant details or existing crop task artwork', async () => {
  const { lifeCatalog } = await import('../server/life-catalog.mjs'), catalog = lifeCatalog();
  for (const [id, url] of Object.entries(warehouseProductURLs)) {
    const e = setup({ catalog }), farm = makeFarm(); farm.level = 9; farm.seeds = { [id]: 2 }; farm.produce = { [id]: 3 };
    farm.plots[0] = { ...farm.plots[0], cropId: id, plantedAt: 100000, readyAt: 100000, stage: 2, ready: true };
    // Only existing catalog tasks are used; no dotgrass task identity/reward is invented.
    farm.tasks = catalog.farmTasks.filter(task => task.cropId === id).map(task => ({ ...task, status: 'active', current: 0, canClaim: false }));
    await e.load(farm); const fieldPicture = e.get('[data-plot="0"]').querySelector('.farm-plant'), fieldURL = fieldPicture.style.backgroundImage;
    assert.equal(fieldURL.includes(url), false);assert.ok(fieldURL.includes(id==='22000016'?'field/dot.svg':'crops.png'));
    e.api.showDrawer('seeds', null, id); const seed = warehousePicture(e, id); assert.ok(seed.className.includes('farm-seed-jar')); assert.equal(seed.style.backgroundImage.includes(url), false);
    const originalSeedURL = seed.style.backgroundImage; label(e, '收获物').click(); assert.equal(warehousePicture(e, id).style.backgroundImage, 'url("' + url + '")');
    label(e, '种子').click(); assert.equal(warehousePicture(e, id).style.backgroundImage, originalSeedURL); e.api.closeDrawer(); e.get('[data-plot="0"]').click();
    assert.equal(e.get('.farm-detail-picture').style.backgroundImage, fieldURL); assert.equal(e.get('.farm-detail-picture').style.backgroundImage.includes(url), false); e.api.closeModal();
    if (farm.tasks.length) {
      e.api.showTasks();
      const picture=e.get('.farm-task-picture').style.backgroundImage;
      assert.equal(picture,'url("/legacy/life/field/task-sow.svg")');
      assert.equal(picture.includes(url),false);assert.notEqual(picture,fieldURL);
      assert.equal(e.get('.farm-task-target').textContent,'播种'+catalog.crops.find(row=>row.id===id).name);
    }
    assert.equal(e.requests.length, 2); assert.equal(e.profile.coins, 3000); assert.equal(farm.produce[id], 3);
  }
});

test('unknown and prototype-key product IDs keep their old produce fallback without acquiring a warehouse URL or causing a write', async () => {
  const { lifeCatalog } = await import('../server/life-catalog.mjs'), catalog = JSON.parse(JSON.stringify(lifeCatalog())), ids = ['constructor', '__proto__', '2200000999'];
  catalog.crops.push(...ids.map(id => ({ id, key: 'rice', name: '未知产品 ' + id, artIndex: 2, level: 1, sellPrice: 1 })));
  const e = setup({ catalog }), farm = makeFarm(); farm.produce = Object.fromEntries(ids.map(id => [id, 2])); await e.load(farm); e.api.showDrawer('produce');
  for (const id of ids) { const picture = warehousePicture(e, id); assert.equal(picture.style.backgroundImage, 'url("/legacy/life/crops.png")'); assert.ok(picture.style.backgroundPosition.endsWith('100%')); assert.equal(picture.className.includes('farm-seed-jar'), false); }
  assert.equal(e.requests.length, 2); assert.equal(e.requests.filter(request => request.options?.method === 'POST').length, 0); assert.equal(e.profile.coins, 3000);
});

test('an owner change invalidates old warehouse buttons and an in-flight sale while the visitor receives only that owners real stock', async () => {
  const { lifeCatalog } = await import('../server/life-catalog.mjs'), e = setup({ catalog: lifeCatalog() }), farm = makeFarm(); farm.level = 9; farm.produce = { '22000001': 5 };
  await e.load(quoteProduce(farm,lifeCatalog()));e.api.showDrawer('produce');const oldSlot=warehouseSlot(e,'22000001');oldSlot.click();
  const oldSell=label(e,'出售棉花');oldSell.click();const write=e.requests[2];
  quotedSale(e,write,'22000001',1);e.api.setOwner('REAL-FRIEND');await settle();assert.equal(e.get('.farm-drawer'),null);
  oldSlot.click(); oldSell.click(); assert.equal(e.requests.length, 3);
  e.ack(write, { ...farm, produce: { '22000001': 4 } }, { profile: { ...e.profile, coins: 9999 } }); await settle();
  const read = e.requests[3]; assert.equal(read.url, '/api/farm?owner=REAL-FRIEND'); assert.equal(e.profile.coins, 3000);
  const friend = { ...makeFarm(), owner: { account: 'REAL-FRIEND', name: '当前实际主人' }, level: 9, produce: { '22000002': 2, '22000016': 9 } }; e.ack(read, friend, { readOnly: true }); await settle(); e.api.showDrawer('produce', null, '22000016');
  assert.equal(e.get('.farm-owner').textContent, '当前实际主人的农场'); assert.equal(warehouseSlot(e, '22000001'), undefined); assert.equal(warehouseSlot(e, '22000016').querySelector('.farm-seed-count').textContent, '9');
  assert.equal(warehousePicture(e, '22000016').style.backgroundImage, 'url("/legacy/life/episode2/produce-dotgrass-v1.png")');
  const count=e.requests.length;warehouseSlot(e,'22000016').click();assert.equal(label(e,'出售点子草'),undefined);assert.equal(e.get('.farm-bulk-sell').disabled,true);
  oldSell.click();oldSlot.click();assert.equal(e.requests.length,count);assert.equal(e.profile.coins,3000);assert.equal(friend.produce['22000016'],9);
});

test('a produce popup can be cancelled, rejects invalid quantities and becomes stale on changed stock',async()=>{
  const e=setup(),farm=quoteProduce({...makeFarm(),produce:{'22000002':8}});await e.load(farm);e.api.showDrawer('produce');
  const open=()=>label(e,'草莓，数量 8').click();open();
  const input=e.get('.farm-sale-input'),submit=label(e,'出售草莓');
  label(e,'草莓详情').click();assert.match(e.get('.farm-sale-info').textContent,/单价 9/);
  for(const value of ['','0','-1','1.5','002','0x2','9','1e1',' 4']){
    input.value=value;input.emit('input');assert.equal(submit.disabled,true);submit.emit('click');
  }
  assert.equal(e.requests.length,2);
  label(e,'最大出售数量').click();assert.equal(input.value,'8');assert.equal(submit.disabled,false);
  e.api.closeModal();submit.click();assert.equal(e.requests.length,2);open();
  const next=label(e,'出售草莓');assert.equal(e.get('.farm-sale-input').value,'1');
  e.api.refresh();await settle();e.ack(e.requests[2],quoteProduce({...farm,produce:{'22000002':7}},catalogue,'c'.repeat(64)));await settle();
  assert.equal(next.disabled,true);assert.match(e.get('.farm-sale-feedback').textContent,/价格已变/);
  next.emit('click');assert.equal(e.requests.length,3);assert.equal(e.get('.farm-sold-coins'),null);
});
test('an inconsistent item receipt cannot credit the wallet and checking it later cannot resell stock',async()=>{
  const e=setup(),farm=quoteProduce({...makeFarm(),produce:{'22000002':8}});await e.load(farm);e.api.showDrawer('produce');
  label(e,'草莓，数量 8').click();label(e,'最大出售数量').click();label(e,'出售草莓').click();
  const original=e.requests[2],next=quoteProduce({...farm,produce:{'22000002':0}},catalogue,'e'.repeat(64));
  quotedSale(e,original,'22000002',8);ackItem(e,original,next,99);
  await settle();assert.equal(e.profile.coins,3000);assert.equal(e.get('.farm-sold-coins'),null);assert.equal(e.requests[3].url,'/api/farm');
  e.ack(e.requests[3],next,{profile:{...e.profile,coins:3072}});await settle();e.api.closeModal();
  const retry=label(e,'核对上笔出售');assert.equal(retry.disabled,false);retry.click();
  assert.equal(e.get('.farm-sale-input').disabled,true);assert.equal(e.get('.farm-sale-input').value,'8');
  label(e,'核对上笔草莓出售').click();const again=e.requests[4];assert.deepEqual(requestBody(again),{...requestBody(original),checkOnly:true});
  ackItem(e,again,next,72,{checkOnly:true,replayed:true,profile:{...e.profile,coins:3072}});await settle();
  assert.equal(e.get('.farm-sold-coins').textContent,'72');assert.equal(e.profile.coins,3072);
  assert.equal(e.get('.farm-seed-count').textContent,'0');assert.equal(label(e,'草莓，数量 0').disabled,true);
  label(e,'知道了').click();assert.equal(label(e,'核对上笔出售'),undefined);
  e.api.close();e.api.showDrawer('produce');assert.equal(e.get('.farm-seed-count'),null);
});
test('a late sale response never forces a receipt over another window',async()=>{
  const e=setup(),farm=quoteProduce({...makeFarm(),produce:{'22000002':2}});await e.load(farm);e.api.showDrawer('produce');
  label(e,'草莓，数量 2').click();label(e,'出售草莓').click();const request=e.requests[2];
  e.api.closeModal();ackItem(e,request,quoteProduce({...farm,produce:{'22000002':1}}),9);await settle();
  assert.equal(e.get('#farmModal'),null);assert.equal(e.profile.coins,3009);assert.equal(e.get('.farm-seed-count').textContent,'1');
});

test('花粉大采集只显示与实收入库、放飞编号和分榜一致的勇气之翼，旧单可跨周回查',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),catalog=lifeCatalog();
  const sports={itemId:'60015',kind:'pollen',source:'pollen:first',amount:2,week:1344441600000,total:5,plays:2};
  const wings={week:sports.week,total:5,plays:2};
  for(const delta of [{amount:3},{source:'pollen:second'},{total:6},{week:0},{plays:3},{kind:'trial'},{itemId:'60020'},null,{},'old']){
    const replayed=delta==='old',valid=replayed||!!delta&&!Object.keys(delta).length;
    const e=setup({catalog}),flight={id:'first',kind:'tiger',ready:true,expiresAt:98000};
    let opened=0;
    e.context.BoxGame={openPollenBoard(){opened++;}};
    const field={...makeFarm(),magicCrystals:6,visitors:[],butterflies:[],
      pollen:{flights:[flight],stock:{red:2},releasesLeft:3,wings:{...wings,total:3,plays:1}}};
    await e.load(field);e.api.showButterflies();e.requests[2].resolve({friends:[]});await settle();
    assert.match(label(e,'花粉大采集').textContent,/勇气之翼 3 · 本周 1 次/);
    label(e,'收取第 1 只斑蝶的花粉').click();
    const latest={...field,pollen:{flights:[],stock:{red:4},releasesLeft:3,...!replayed&&{wings}}};
    const pollenHarvest={id:'first',kind:'tiger',gains:{red:2},sports:replayed?sports:delta&&{...sports,...delta}};
    e.ack(e.requests[3],latest,{replayed,receiptId:'take',pollenHarvest});
    await settle();
    if(!valid){
      assert.match(e.get('.farm-notice').textContent,/回执/);
      assert.equal(e.requests[4].url,'/api/farm');
      e.ack(e.requests[4],latest);await settle();
    }else assert.equal(e.requests.length,4);
    assert.match(e.get('.farm-pollen-stock').textContent,/红色4/);
    const board=label(e,'花粉大采集');
    assert.match(board.textContent,replayed?/查看第五季分榜/:/勇气之翼 5 · 本周 2 次/);
    board.click();assert.equal(opened,1);assert.equal(e.get('.farm-flight-house'),null);
  }
});
test('蝴蝶之家按选中的种类召唤，倒计时不能领，成熟后只发一笔并检查回执',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),e=setup({catalog:lifeCatalog()});
  const flight={id:'first',kind:'tiger',expiresAt:180000,ready:false,reduced:false};
  const field={...makeFarm(),magicCrystals:9,butterflies:[],visitors:[],pollen:{flights:[flight],stock:{red:2},releasesLeft:4}};
  await e.load(field);e.api.showButterflies();e.requests[2].resolve({friends:[]});await settle();
  assert.equal(e.document.body.querySelectorAll('.farm-flight-kind').length,8);
  for(const name of ['灰蝶','粉蝶','绢蝶','凤蝶']){
    const btn=label(e,'选择'+name);btn.click();
    assert.equal(label(e,'选择'+name).getAttribute('aria-pressed'),'true');
    assert.match(label(e,'选择'+name).textContent,/白色花粉/);
  }
  label(e,'选择闪蝶').click();
  assert.equal(label(e,'选择闪蝶').getAttribute('aria-pressed'),'true');
  assert.equal(label(e,'收取第 1 只斑蝶的花粉').disabled,true);
  const summon=label(e,'召唤一只蝴蝶');summon.click();summon.click();
  assert.equal(e.requests.length,4);const {requestId}=e.requests[3].options.body;assert.match(requestId,/^[0-9a-f-]{36}$/);
  assert.deepEqual({...e.requests[3].options.body},{action:'summonButterfly',kind:'morpho',requestId});
  const b={id:'new',kind:'morpho'},ready={...field,magicCrystals:6,butterflies:[b],pollen:{...field.pollen,flights:[{...flight,ready:true}]}};
  e.ack(e.requests[3],ready,{butterfly:b,receiptId:'summoned',requestId,cost:3,replayed:false});await settle();
  assert.equal(e.get('.farm-butterfly-choice').value,b.id);
  const take=label(e,'收取第 1 只斑蝶的花粉');take.click();take.click();
  assert.equal(e.requests.length,5);assert.deepEqual({...e.requests[4].options.body},{action:'collectPollen',butterflyId:'first'});
  e.ack(e.requests[4],{...ready,pollen:{stock:{red:500},flights:[]}}, {receiptId:'wrong',pollenHarvest:{id:'other'},replayed:false});
  await settle();assert.match(e.get('.farm-notice').textContent,/回执/);assert.equal(e.requests[5].url,'/api/farm');
  e.ack(e.requests[5],{...ready,pollen:{stock:{red:4},flights:[]}});await settle();
  assert.match(e.get('.farm-pollen-stock').textContent,/红色4/);assert.equal(label(e,'去收花粉'),undefined);
});
test('只有农场主人可以点来访蝴蝶，减速先确认，失效窗口不再发指令',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),e=setup({catalog:lifeCatalog()});
  const trip={id:'f1',sender:{name:'好友'},kind:'ring',expiresAt:130000,reduced:false};
  await e.load({...makeFarm(),visitors:[trip]});
  e.get('.farm-arriving-butterfly').click();const old=label(e,'确认让环蝶减速');
  label(e,'让它继续采粉').click();old.click();assert.equal(e.requests.length,2);
  e.get('.farm-arriving-butterfly').click();label(e,'确认让环蝶减速').click();
  assert.deepEqual({...e.requests[2].options.body},{action:'slowButterfly',butterflyId:'f1'});
  e.ack(e.requests[2],{...makeFarm(),xp:1,visitors:[{...trip,reduced:true}]},{receiptId:'slow1',slowed:{id:'f1',kind:'ring',reduced:true,xp:1,before:0,after:1}});await settle();
  assert.equal(e.get('.farm-arriving-butterfly').tagName,'div');assert.equal(e.get('.farm-flight-dialog'),null);
  e.api.setOwner('REAL-FRIEND');await settle();e.ack(e.requests[3],{...makeFarm(),owner:{account:'REAL-FRIEND',name:'主家'},visitors:[trip]},{readOnly:true});await settle();
  assert.equal(e.get('.farm-arriving-butterfly').tagName,'div');label(e,'放养蝴蝶').click();
  assert.ok(label(e,'召唤一只蝴蝶').disabled);assert.equal(e.get('.farm-pollen-stock'),null);
});

test('点花粉查看配方与花费，缺货可去采粉，切页后不能用旧按钮开瓶',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),catalog=lifeCatalog(),e=setup({catalog});
  const field={...makeFarm(),level:8,magicCrystals:3,seeds:{'22000002':1,'22000016':1},breeding:[],
    pollen:{stock:{red:1,purple:0},flights:[],releasesLeft:5},visitors:[],butterflies:[]};
  await e.load(field);e.api.showButterflies();e.requests[2].resolve({friends:[]});await settle();
  const red=label(e,'用红色花粉培育果冻布丁');label(e,'用紫色花粉培育月半弯').click();red.click();
  assert.equal(e.get('.farm-recipe-choice').value,'study-moon');
  assert.match(e.get('.farm-recipe-detail').textContent,/点子草种子.*紫色花粉.*1 魔法水晶.*143 盒币.*月半弯种子/);
  assert.equal(label(e,'开始培育种子').disabled,true);assert.match(e.get('.farm-study-pollen').textContent,/花粉不足/);
  label(e,'去蝴蝶之家采集紫色花粉').click();
  assert.equal(label(e,'选择环蝶').getAttribute('aria-pressed'),'true');
  if(e.requests.length===4){e.requests[3].resolve({friends:[]});await settle();}
  label(e,'用红色花粉培育果冻布丁').click();
  const old=label(e,'开始培育种子'),count=e.requests.length;
  assert.equal(old.disabled,false);e.api.showStudy('study-moon');old.click();assert.equal(e.requests.length,count);
  e.api.showStudy('study-pudding');label(e,'开始培育种子').click();
  const request=e.requests[count],quote=catalog.recipes.find(r=>r.id==='study-pudding');
  assert.deepEqual({...request.options.body},{action:'breed',recipeId:quote.id,confirmPollen:'red',pricingVersion:1,quoteHash:quote.quoteHash,requestId:request.options.body.requestId});
  assert.equal(field.pollen.stock.red,1);
});

test('培育瓶显示自己的果冻布丁和月半弯罐子，到零等服务器确认而非自行开放领取',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),catalog=lifeCatalog(),e=setup({catalog});
  const ids=['22000033','22000034'];
  const field={...makeFarm(),level:8,magicCrystals:9,seeds:{},pollen:{stock:{},flights:[]},
    breeding:ids.map((id,i)=>({resultId:id,id:'jar'+i,resultQuantity:1,readyAt:101000+i*15000,ready:false}))};
  await e.load(field);e.api.showStudy('study-pudding');
  const buttons=e.get('.farm-study-jobs').querySelectorAll('.farm-study-slot');
  ids.forEach((id,i)=>assert.equal(buttons[i].querySelector('.farm-seed-picture').style.backgroundImage,'url("'+catalog.seeds.find(r=>r.id===id).jarImage+'")'));
  e.tick(2000);await settle();assert.equal(buttons[0].disabled,true);
  assert.match(buttons[0].textContent,/正在确认/);assert.match(buttons[1].textContent,/剩余/);
});

test('访客只能拆当前好友的礼包；回执不换田，过期按钮与旧回包无效',async()=>{
  const e=setup(),farm={...makeFarm(),magicCrystals:8};
  await e.load(farm);assert.equal(e.get('.farm-visit-gift'),null);
  const host='REAL-FRIEND',items={'free-speed':1,'free-food':1},friendGift={day:0,owner:host,xp:10,items,limit:10,remaining:10,available:true,resetAt:86400000};
  const visited={...farm,owner:{account:host,name:'小农夫'},friendGift};
  const returned=[];e.context.BoxSocial={goHome:options=>returned.push(options)};
  const present='领取友谊礼包，农场经验 +10 和两种免费药剂';
  e.api.setOwner(host);await settle();
  e.ack(e.requests[2],visited,{readOnly:true,viewerResources:{magicCrystals:3}});await settle();
  const first=label(e,present);first.click();first.click();
  assert.equal(e.requests.length,4);assert.deepEqual({...e.requests[3].options.body},{action:'friendGift',day:0,owner:host});
  const paid={...visited,friendGift:{...friendGift,available:false,claimed:true,remaining:9}};
  e.ack(e.requests[3],{...farm,magicCrystals:3,xp:10,supplies:{stock:items}},{targetFarm:paid,viewerResources:{magicCrystals:3},receiptId:'valid',
    friendGift:{owner:host,xp:10,before:0,after:10,items,stock:items,day:0}});
  await settle();assert.ok(label(e,'友谊礼包 · 已领取').disabled);assert.equal(label(e,'种子研究所').disabled,true);
  const back=label(e,'回农场看农具');back.click();assert.equal(returned[0].scene,'farm');
  assert.match(e.get('.farm-visit-receipt').textContent,/农场经验 \+10.*免费生长剂 × 1.*免费营养剂 × 1/);
  assert.equal(e.get('.farm-owner').textContent,'小农夫的农场');first.click();assert.equal(e.requests.length,4);
  e.api.setOwner('NEXT');await settle();
  assert.equal(e.get('.farm-visit-receipt'),null);back.click();returned[0].onReady();
  assert.equal(returned.length,1);assert.equal(e.get('.farm-drawer'),null);
  const other={...visited,owner:{account:'NEXT',name:'新农夫'},friendGift:{...friendGift,owner:'NEXT'}};
  e.ack(e.requests[4],other,{readOnly:true});await settle();first.click();assert.equal(e.requests.length,5);
  label(e,present).click();e.api.setOwner('');await settle();
  e.ack(e.requests[5],farm,{targetFarm:other});await settle();
  e.ack(e.requests[6],farm);await settle();assert.equal(e.get('.farm-visit-gift'),null);assert.equal(label(e,'种子研究所').disabled,false);
});

test('只有当前访客匹配到好友农场才自动领一次，回执错位不能显示，轮询不反复提交',async()=>{
  for(const changes of [{xp:50},{after:5},{stock:{'free-speed':2,'free-food':1}},{items:{'free-food':1}},{day:1}]){
    const e=setup(),mine=makeFarm(),host='OWNER',items={'free-speed':1,'free-food':1};
    const gift={day:0,owner:host,xp:10,items,limit:10,remaining:10,available:true,resetAt:86400000};
    const other={...mine,owner:{account:host,name:'好友'},friendGift:gift};
    const room={scene:'farm',server:1,owner:'WRONG'};
    e.context.BoxOnline={room,ready:true};
    e.profile.server=1;await e.load(mine);
    e.api.setOwner(host);await settle();e.ack(e.requests.at(-1),other,{readOnly:true});await settle();
    const posts=()=>e.requests.filter(r=>r.options?.method==='POST');
    assert.equal(posts().length,0);
    room.owner=host;e.context.BoxOnline.ready=false;
    e.tick(5100);await settle();e.ack(e.requests.at(-1),other,{readOnly:true});await settle();
    assert.equal(posts().length,0);
    e.context.BoxOnline.ready=true;
    e.tick(5100);await settle();e.ack(e.requests.at(-1),other,{readOnly:true});await settle();
    assert.equal(posts().length,1);
    e.ack(posts()[0],{...mine,xp:10,supplies:{stock:items}},{receiptId:'gift-1',
      friendGift:{owner:host,xp:10,items,stock:items,before:0,after:10,day:0,...changes},
      targetFarm:{...other,friendGift:{...gift,claimed:true,available:false,remaining:9}}});
    await settle();assert.equal(e.get('.farm-visit-receipt'),null);assert.match(e.get('.farm-notice').textContent,/未核实/);
    e.ack(e.requests.at(-1),other,{readOnly:true});await settle();
    assert.equal(posts().length,1);e.get('.farm-visit-gift').click();assert.equal(posts().length,2);
    e.scene('1');
  }
});

test('种子研究所与白色花粉通向同一份满天星记录，显示费用，核对回执才允许拿种子',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),e=setup({catalog:lifeCatalog()});
  const {starView}=await import('../server/farm-star-study.mjs');
  const field={...makeFarm(),level:5,produce:{22000016:1},magicCrystals:4,starStudy:starView({},0),
    pollen:{stock:{white:1},flights:[],releasesLeft:4},butterflies:[]};
  await e.load(field);e.api.showStudy();
  label(e,'满天星培育').click();
  assert.match(e.get('.farm-star-steps').textContent,/点子草 × 1.*水晶 × 1.*10 盒币.*30 分钟/);
  const start=label(e,'开始研发满天星');start.click();start.click();
  assert.equal(e.requests.length,3);const first=e.requests[2].options.body;
  assert.ok(first.requestId);assert.equal(first.studyVersion,1);assert.equal(first.action,'startStarStudy');
  const id='study1',job={id,startedAt:1,readyAt:1800001,exchanged:0};
  const next={...field,magicCrystals:3,produce:{22000016:0},starStudy:{...field.starStudy,...job,phase:'research'}};
  e.ack(e.requests[2],next,{receiptId:id,requestId:first.requestId,replayed:false,starReceipt:{...job,
    action:first.action,version:1,produceId:'22000016',produce:1,crystals:1,coins:10}});
  await settle();assert.match(e.get('.farm-star-countdown').textContent,/研发中/);
  assert.equal(label(e,'兑换 6 颗满天星种子'),undefined);
  e.tick(1800200);await settle();assert.equal(e.requests[3].url,'/api/farm');
  const done={...next,starStudy:{...next.starStudy,phase:'ready'}};
  e.ack(e.requests[3],done);await settle();
  const old=label(e,'兑换 6 颗满天星种子');
  label(e,'去采白色花粉').click();old.click();
  e.requests[4].resolve({friends:[]});await settle();assert.equal(e.requests.length,5);
  label(e,'用白色花粉兑换满天星').click();
  const take=label(e,'兑换 6 颗满天星种子');take.click();take.click();
  assert.equal(e.requests.length,6);const body=e.requests[5].options.body;
  assert.equal(body.round,0);assert.equal(body.studyId,id);assert.equal(body.action,'exchangeStarSeeds');
  const paid={...done,starStudy:{...done.starStudy,exchanged:1},seeds:{22000026:6},pollen:{...done.pollen,stock:{white:0}}};
  e.ack(e.requests[5],paid,{receiptId:'paid',requestId:body.requestId,replayed:false,starReceipt:{id,round:0,version:1,
    action:body.action,seedId:'22000026',seeds:60,pollen:'white',pollenCost:1,remaining:0,total:6}});
  await settle();assert.match(e.get('.farm-notice').textContent,/满天星回执/);
  assert.equal(label(e,'去仓库播种满天星'),undefined);assert.equal(e.requests[6].url,'/api/farm');
  e.ack(e.requests[6],paid);await settle();
  assert.equal(label(e,'兑换 6 颗满天星种子').disabled,true);
  label(e,'去仓库播种满天星').click();
  assert.ok(label(e,'播种满天星'));
});

async function envoyButterflies({expiresAt=101000,fastSlot=1,count=2,level=1,old=false,adjust}={}){
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),catalog=structuredClone(lifeCatalog());
  const {butterflyHouse}=await import('../server/farm-pollen-store.mjs');
  if(old)delete catalog.pollen.envoySlots;
  const e=setup({catalog}),friend={account:'3003',name:'海星'};
  function farm(time=100000,n=count,slot=fastSlot){
    const butterflies=catalog.pollen.kinds.slice(0,n).map(({id})=>({id:'owned-'+id,kind:id}));
    const house=butterflyHouse({butterflies,fastSlot:slot},level,{expiresAt},time);
    if(adjust)adjust(house);
    return {...makeFarm(),level,magicCrystals:15,butterflies,pollen:{house,stock:{},flights:[],releasesLeft:5}};
  }
  await e.load(farm());e.api.showButterflies();e.requests.at(-1).resolve({friends:[friend]});await settle();
  return {e,farm,friend,summon:()=>label(e,'召唤一只蝴蝶'),send:()=>label(e,'放飞蝴蝶到好友农场')};
}

// 真实内存农场，页面请求由原有模拟环境逐条送达，以便交错回执、刷新和重登。
async function summonPage(t,limited=false){
  const {createStore}=await import('../server/store.mjs');
  const {randomUUID}=require('node:crypto'),active=new Map(),saved=new Map();
  let time=Date.parse('2026-12-21T13:30:00+08:00'),seq=7216900;
  const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=>String(++seq),
    getLiveActor:(a,c)=>active.get(a)?.sessionId===c?.sessionId?active.get(a):null});
  t.after(()=>store.close());
  const create=name=>store.createUser({name,passwordHash:'scrypt$summon-test'}).account;
  const a=create('初蝶'),friend=create('兰花'),ctx=store.createSession(a);
  store.respondFriend(friend,store.requestFriend(a,friend).request.id,'accept');
  function enter(server=1,scene='farm',owner=scene==='farm'?a:''){
    store.savePosition(a,{server,scene,visitOwner:owner});
    active.set(a,{account:a,server,scene,owner,sessionId:ctx.sessionId});
  }
  const read=()=>store.getFarm(a),send=body=>store.farmAction(a,structuredClone(body),ctx);
  const cropId='22000001',quantity=limited?1:2;
  enter();send({action:'buy',cropId,quantity});
  for(let plot=0;plot<quantity;plot++){
    const {planting}=send({action:'sow',plot,cropId});
    for(const action of ['water','sun'])send({action,...planting});
  }
  time+=180010;
  for(let plot=0;plot<quantity;plot++)send({action:'harvest',plot});
  send({action:'sell',cropId,quantity:limited?1:24});
  enter(1,'4');
  const {day,slot,ticket}=store.getDreamTrial(a,ctx).trial;
  const until=store.dreamTrialAction(a,{action:'claim',day,slot,ticket,requestId:randomUUID(),confirmed:true},ctx).receipt.expiresAt;
  enter();
  async function house(e){
    e.api.showButterflies();e.requests.at(-1).resolve({friends:[{account:friend,name:'兰花'}]});await settle();
  }
  async function open(who=a){
    const e=setup({catalog:store.lifeCatalog()});
    if(who!==a)store.savePosition(who,{server:1,scene:'farm',visitOwner:who});
    const p=store.getProfile(who);
    e.context.BoxAPI.adopt(p);
    e.context.AbortController=AbortController;
    e.context.BoxOnline={ready:true,room:{scene:'farm',owner:who,server:p.server},sceneEpoch:1};
    e.context.sessionStorage={getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};
    const request=e.context.BoxAPI.request;
    e.context.BoxAPI.request=(path,options)=>{
      const b=options?.body;
      if(b?.action==='summonButterfly'){
        assert.deepEqual(JSON.parse(saved.get('farm:summon:'+who)),{kind:b.kind,requestId:b.requestId});
      }
      return request(path,options);
    };
    await e.load(store.getFarm(who).farm);await house(e);
    e.button=name=>label(e,name);
    e.last=()=>e.requests.at(-1);
    e.orders=()=>e.requests.filter(q=>q.options?.body?.action==='summonButterfly');
    e.check=(again=false)=>{
      const b=e.button(again?'再次核对召唤原单':'核对上次召唤');
      assert.ok(b&&!b.disabled);b.click();b.click();
      const q=e.last();assert.equal(q.url,'/api/farm/action');assert.equal(q.options.adoptProfile,false);
      assert.equal(q.options.method,'POST');assert.equal(q.options.body.action,'checkSummonButterfly');
      return q;
    };
    return e;
  }
  function peerSlow(butterflyId){
    const peer=store.createSession(friend);
    store.savePosition(friend,{server:1,scene:'farm',visitOwner:friend});
    active.set(friend,{account:friend,server:1,scene:'farm',owner:friend,sessionId:peer.sessionId});
    return store.farmAction(friend,{action:'slowButterfly',butterflyId},peer);
  }
  return {a,friend,enter,saved,send,read,open,house,peerSlow,advance(ms){time+=ms;},expire(){time=until;Object.assign(ctx,store.createSession(a));enter(37);}};
}


test('蝴蝶之家核单 · 水晶 28 到 25，重读未回也只能核对珍蝶，连点与改选不会开新单',async t=>{
  const g=await summonPage(t),e=await g.open(),old=e.button('召唤一只蝴蝶');
  assert.equal(g.read().farm.magicCrystals,28);
  old.click();old.click();const first=e.last(),body=first.options.body;
  assert.equal(body.kind,'pearl');assert.equal(g.saved.size,1);
  const paid=g.send(body);first.reject(Error('丢失响应'));await settle();
  assert.match(e.get('.farm-notice').textContent,/核对原单/);old.click();
  const read=e.last();assert.equal(read.url,'/api/farm');
  e.button('选择环蝶').click();assert.equal(e.button('召唤一只蝴蝶'),undefined);
  assert.match(e.button('核对上次召唤').textContent,/珍蝶/);
  const q=e.check();assert.deepEqual({...q.options.body},{...body,action:'checkSummonButterfly'});
  assert.equal(e.requests.filter(x=>x.options?.body?.action==='checkSummonButterfly').length,1);
  q.resolve(g.send(q.options.body));await settle();assert.equal(g.saved.size,0);
  assert.equal(e.get('.farm-magic-balance'),null);
  assert.match(e.get('.farm-summon-review').textContent,/已召唤.*原单花费 3 魔法水晶/);
  read.resolve(g.read());await settle();e.button('返回蝴蝶之家').click();
  assert.equal(e.orders().length,1);assert.equal(g.read().farm.magicCrystals,25);
  assert.deepEqual(g.read().farm.butterflies,[paid.butterfly]);
  assert.equal(e.get('.farm-butterfly-choice').value,paid.butterfly.id);
  assert.ok(e.button('召唤一只蝴蝶'));
});

test('蝴蝶之家核单 · 同标签刷新后角色隔离，换站重登、体验到期、满位和空余额均可核单',async t=>{
  const g=await summonPage(t,true),e=await g.open();
  assert.equal(g.read().farm.magicCrystals,3);
  e.button('选择环蝶').click();e.button('召唤一只蝴蝶').click();
  const original=e.last(),answer=g.send(original.options.body);
  e.scene('1');original.resolve(answer);await settle();assert.equal(g.saved.size,1);
  const other=await g.open(g.friend);assert.equal(other.button('核对上次召唤'),undefined);
  assert.equal(other.orders().length,0);other.scene('1');
  g.expire();const fresh=await g.open();
  assert.equal(fresh.profile.server,37);assert.match(fresh.get('.farm-envoy-note').textContent,/体验期间/);
  assert.equal(g.read().farm.magicCrystals,0);assert.equal(g.read().farm.pollen.house.capacity,1);
  assert.equal(fresh.get('.farm-butterfly-choice').value,answer.butterfly.id);
  assert.match(fresh.button('核对上次召唤').textContent,/环蝶/);
  const lookup=fresh.check();assert.equal(lookup.options.body.requestId,original.options.body.requestId);
  const checked=g.send(lookup.options.body);assert.equal(checked.server,37);assert.equal(checked.receiptId,answer.receiptId);
  lookup.resolve(checked);await settle();assert.equal(g.saved.size,0);
  assert.equal(fresh.last().url,'/api/farm');fresh.last().resolve(g.read());await settle();
  fresh.button('返回蝴蝶之家').click();assert.ok(fresh.button('召唤一只蝴蝶').disabled);
  assert.equal(fresh.orders().length,0);
});

test('蝴蝶之家核单 · 关掉农场再进后核已放飞的旧单，不补库存，不让访客核单',async t=>{
  const g=await summonPage(t),e=await g.open();
  e.button('召唤一只蝴蝶').click();const write=e.last(),paid=g.send(write.options.body);
  write.reject(Error('丢回单'));await settle();const oldRead=e.last();e.scene('1');
  g.send({action:'butterfly',owner:g.friend,butterflyId:paid.butterfly.id});
  e.scene('farm');await settle();e.last().resolve(g.read());oldRead.resolve(paid);await settle();
  await g.house(e);assert.match(e.get('.farm-butterfly-inventory').textContent,/我的蝴蝶：0/);
  const old=e.button('核对上次召唤');assert.ok(old);
  e.api.setOwner(g.friend);await settle();
  e.ack(e.last(),{...makeFarm(),owner:{account:g.friend,name:'兰花'}},{readOnly:true,viewerResources:{butterflies:[]}});
  await settle();e.api.showButterflies();
  const n=e.requests.length;old.click();assert.equal(e.requests.length,n);
  assert.equal(e.button('核对上次召唤'),undefined);assert.ok(e.button('召唤一只蝴蝶').disabled);
  e.api.setOwner('');await settle();e.last().resolve(g.read());await settle();await g.house(e);
  const q=e.check();q.resolve(g.send(q.options.body));await settle();
  assert.match(e.get('.farm-summon-review').textContent,/已放飞/);assert.equal(e.last().url,'/api/farm');
  e.last().resolve(g.read());await settle();e.button('返回蝴蝶之家').click();
  assert.equal(e.orders().length,1);assert.equal(g.saved.size,0);
  assert.equal(g.read().farm.butterflies.length,0);assert.equal(g.read().farm.magicCrystals,25);
  assert.match(e.get('.farm-butterfly-inventory').textContent,/我的蝴蝶：0/);
});

test('蝴蝶之家核单 · 查无只提示，确认重试沿用同一单号，原单迟到仍只扣一次',async t=>{
  for(const late of [false,true]){
    const g=await summonPage(t),e=await g.open();
    e.button('选择环蝶').click();e.button('召唤一只蝴蝶').click();
    const first=e.last();first.reject(Error('断线'));await settle();e.last().resolve(g.read());await settle();
    const q=e.check(),missing=g.send(q.options.body);assert.equal(missing.found,false);
    q.resolve(missing);await settle();assert.match(e.get('.farm-summon-review').textContent,/暂未查到.*迟到/);
    assert.equal(g.saved.size,1);assert.equal(e.orders().length,1);assert.equal(g.read().farm.magicCrystals,28);
    assert.equal(e.last().url,'/api/farm');e.last().resolve(g.read());await settle();
    const again=e.check(true);again.resolve(g.send(again.options.body));await settle();
    e.button('返回选蝶').click();assert.equal(e.orders().length,1);assert.ok(e.button('核对上次召唤'));
    if(late)g.send(first.options.body);
    const submit=e.button('原单重试环蝶 · 3 水晶');submit.click();submit.click();
    const second=e.last();assert.deepEqual(second.options.body,first.options.body);
    const paid=g.send(second.options.body);assert.equal(paid.replayed,late);
    second.resolve(paid);await settle();
    assert.equal(e.orders().length,2);assert.equal(g.saved.size,0);assert.equal(g.read().farm.magicCrystals,25);
    assert.equal(g.read().farm.butterflies.length,1);assert.ok(e.button('召唤一只蝴蝶'));
  }
});

test('蝴蝶之家核单 · 错单不当查无，迟到、换站或断开均保留原单，重新核对才解除',async t=>{
  const g=await summonPage(t),e=await g.open();
  e.button('召唤一只蝴蝶').click();const first=e.last(),paid=g.send(first.options.body);
  first.resolve({...paid,requestId:require('node:crypto').randomUUID()});await settle();
  assert.equal(g.saved.size,1);e.last().resolve(g.read());await settle();
  const q=e.check(),right=g.send(q.options.body);e.api.closeModal();assert.ok(q.options.signal.aborted);
  await g.house(e);q.resolve(right);await settle();assert.equal(g.saved.size,1);
  assert.ok(e.button('核对上次召唤'));assert.equal(e.get('.farm-summon-review'),null);
  e.context.BoxOnline.ready=false;const count=e.requests.length;
  e.button('核对上次召唤').click();assert.equal(e.requests.length,count);
  assert.match(e.get('.farm-summon-review').textContent,/连好站台/);
  e.context.BoxOnline.ready=true;const old=e.check(true);e.context.BoxOnline.sceneEpoch++;
  old.resolve(right);await settle();assert.equal(g.saved.size,1);
  for(const patch of [{account:g.friend},{server:2},{scene:'home'},{requestId:require('node:crypto').randomUUID()},
    {action:'summonButterfly'},{kind:'ring'},{replayed:false},{receiptId:'bad'},{cost:6},{found:false},
    {butterfly:{...right.butterfly,id:'bad'}},{butterfly:{...right.butterfly,kind:'ring'}},
    {butterfly:{...right.butterfly,createdAt:-1}},{profile:paid.profile,farm:paid.farm},null]){
    const got=e.check(true);
    if(patch)got.resolve({...right,...patch});else got.reject(Object.assign(Error('核对中断'),{status:409,code:'BUTTERFLY_CONFLICT'}));
    await settle();assert.equal(g.saved.size,1);assert.match(e.get('.farm-summon-review').textContent,/原单待核对/);
    assert.equal(e.button('返回选蝶'),undefined);assert.equal(e.orders().length,1);
  }
  e.check(true).resolve(right);await settle();assert.equal(g.saved.size,0);
  assert.equal(g.read().farm.magicCrystals,25);assert.equal(g.read().farm.butterflies.length,1);
});

test('蝴蝶之家核单 · 未核完关窗保留，查无后另选蝶种仍须手动下单',async t=>{
  const g=await summonPage(t),e=await g.open();
  e.button('召唤一只蝴蝶').click();const first=e.last();first.reject(Error('offline'));await settle();
  e.last().resolve(g.read());await settle();
  const q=e.check();q.resolve(g.send(q.options.body));await settle();e.last().resolve(g.read());await settle();
  assert.match(e.get('.farm-summon-review').textContent,/分别扣款/);
  e.api.closeModal();await g.house(e);assert.equal(e.button('召唤一只蝴蝶'),undefined);
  const repeat=e.check();repeat.resolve(g.send(repeat.options.body));await settle();
  e.button('返回选蝶').click();e.button('选择环蝶').click();
  assert.equal(e.orders().length,1);assert.equal(g.read().farm.magicCrystals,28);
  const buy=e.button('召唤环蝶 · 3 水晶');assert.ok(buy);buy.click();
  const q2=e.last();assert.notEqual(q2.options.body.requestId,first.options.body.requestId);
  assert.equal(q2.options.body.kind,'ring');q2.resolve(g.send(q2.options.body));await settle();
  assert.equal(g.saved.size,0);assert.deepEqual(g.read().farm.butterflies.map(b=>b.kind),['ring']);
});

test('密使蝶位 · 先填已开常规位，再填两格临时位，满位可选本人的蝴蝶放飞',async()=>{
  const {e,summon,send}=await envoyButterflies({count:3});
  assert.equal(e.document.body.querySelectorAll('.farm-perch').length,4);
  assert.equal(e.document.body.querySelectorAll('.farm-envoy-perch').length,2);
  assert.match(e.get('.farm-envoy-note').textContent,/北京时间 1970-01-01 08:01:41 到期.*保留/);
  assert.ok(label(e,'第 1 个蝶位，珍蝶'));
  assert.ok(label(e,'第 2 个蝶位，LV 3，查看提前开启'));
  assert.ok(label(e,'密使临时位 1，环蝶'));
  label(e,'密使临时位 2，斑蝶').click();
  assert.equal(e.get('.farm-butterfly-choice').value,'owned-tiger');
  assert.equal(summon().disabled,true);assert.equal(e.requests.length,3);
  send().click();label(e,'确认放飞').click();
  assert.deepEqual({...e.requests[3].options.body},{action:'butterfly',owner:'3003',butterflyId:'owned-tiger'});
});

test('密使蝶位 · 体验末毫秒重新判断，超出存量保留且所选不变，早先按钮不能扣水晶',async()=>{
  const {e,summon,send,farm}=await envoyButterflies();
  const second=label(e,'密使临时位 1，环蝶');second.click();
  const before=summon();assert.equal(before.disabled,false);
  e.tick(1000);await settle();
  assert.match(e.get('.farm-roost-extra').textContent,/超出 1 只已保留/);
  assert.ok(label(e,'密使临时位 1，未启用').disabled);assert.equal(summon().disabled,true);
  before.click();second.click();assert.equal(e.requests.at(-1).url,'/api/farm');
  e.ack(e.requests.at(-1),farm(101000));await settle();
  assert.equal(e.get('.farm-butterfly-choice').value,'owned-ring');
  assert.equal(e.requests.filter(r=>r.url==='/api/farm/action').length,0);
  send().click();label(e,'确认放飞').click();assert.equal(e.requests.at(-1).options.body.butterflyId,'owned-ring');
});

test('密使蝶位 · 两次刷新之间到期，普通格已满会拦截，尚有空位沿用原召唤单',async()=>{
  for(const count of [1,0]){
    const {e,summon,farm}=await envoyButterflies({count});
    assert.equal(summon().disabled,false);e.context.performance.now=()=>101000;
    summon().click();
    if(count){
      assert.equal(e.requests.length,3);assert.ok(summon().disabled);
      assert.match(e.get('.farm-notice').textContent,/临时位已到期/);
      await settle();assert.equal(e.requests[3].url,'/api/farm');
      const extended=farm();extended.pollen.house.envoyUntil=201000;
      e.ack(e.requests[3],extended,{serverTime:101000});await settle();
      assert.equal(summon().disabled,false);assert.equal(e.document.body.querySelectorAll('.farm-envoy-perch').length,2);
    }else{
      const b=e.requests.at(-1).options.body;
      assert.deepEqual({...b},{action:'summonButterfly',kind:'pearl',requestId:b.requestId});
    }
  }
});

test('密使蝶位 · 提前开启只按常规序号和价格，临时位不进账单，错单不更新钱包',async()=>{
  for(const broken of [false,true]){
    const {e,farm}=await envoyButterflies();
    let accepted=0;
    e.context.BoxCrystals={state:{canTrade:true,boxCrystals:{balance:2}},capture:()=>({}),
      reserveOperation:()=>()=>{},accept(){accepted++;return true;},async refresh(){}};
    const quote=()=>label(e,'第 2 个蝶位，LV 3，查看提前开启').click();
    quote();assert.match(e.get('.farm-perch-card').textContent,/3 级可免费开放.*1 盒晶.*常规蝶位.*密使临时位另计/);
    label(e,'返回蝶位').click();assert.equal(e.requests.length,3);quote();
    const pay=label(e,'确认提前开启第 2 个蝶位');assert.equal(pay.disabled,false);
    pay.click();pay.click();assert.equal(e.requests.length,4);
    const req=e.requests[3],b=req.options.body,id=b.requestId;
    assert.deepEqual({...b},{action:'openButterflySlot',slot:2,unitPrice:1,currency:'crystals',requestId:id});
    const paid=farm(100000,2,2);if(broken)paid.pollen.house.regularCapacity=1;
    e.ack(req,paid,{receiptId:'open',requestId:id,replayed:false,boxCrystals:{revision:1,balance:1},
      slotUnlock:{slot:2,price:1,currency:'crystals',level:3,walletReceipt:{itemId:'farm-perch:2',requestId:id,
        kind:'shopPurchase',currency:'crystals',crystalsSpent:1,balanceBefore:2,balanceAfter:1,walletRevision:1}}});
    await settle();
    assert.equal(accepted,broken?0:1);
    if(broken)assert.equal(e.requests[4].url,'/api/farm');
    else{
      assert.ok(label(e,'第 2 个蝶位，环蝶'));assert.ok(label(e,'密使临时位 1，空位').disabled);
      assert.ok(label(e,'第 3 个蝶位，LV 5，查看提前开启'));
    }
  }
});

test('密使蝶位 · 未启用不诱导领取，旧图鉴兼容，访客不展示房主名额或期限',async()=>{
  const {e,summon,friend}=await envoyButterflies({count:1,expiresAt:0});
  assert.equal(summon().disabled,true);
  for(const b of e.document.body.querySelectorAll('.farm-envoy-perch')){
    assert.ok(b.disabled);assert.match(b.textContent,/未启用/);b.click();
  }
  assert.doesNotMatch(e.get('.farm-envoy-note').textContent,/领取|永久|盒晶/);
  const prev=await envoyButterflies({count:1,expiresAt:0,old:true});
  assert.equal(prev.e.get('.farm-envoy-note'),null);
  assert.equal(prev.e.document.body.querySelectorAll('.farm-perch').length,4);
  const x=await envoyButterflies({count:1}),old=x.summon();
  x.e.api.setOwner(friend.account);await settle();
  x.e.ack(x.e.requests.at(-1),{...x.farm(),owner:friend},{readOnly:true,viewerResources:{butterflies:[],releasesLeft:4}});
  await settle();label(x.e,'放养蝴蝶').click();
  const total=x.e.requests.length;old.click();x.summon().click();
  assert.equal(x.e.requests.length,total);assert.ok(x.summon().disabled);
  assert.equal(x.e.get('.farm-envoy-perch'),null);assert.equal(x.e.get('.farm-envoy-note'),null);
  assert.match(x.e.get('.farm-flight-actions').textContent,/今日还能放 4 只/);
});

test('密使蝶位 · 常规四格另加两格，召唤费用和种类不变，断裂的临时数据不能启动扣款',async()=>{
  const {e,summon,farm}=await envoyButterflies({level:7,count:5});
  assert.match(e.get('.farm-flight-actions').textContent,/常规已开 4 \/ 4/);
  assert.equal(e.get('.farm-perch-quick'),null);
  label(e,'选择粉蝶').click();assert.equal(summon().textContent,'召唤粉蝶 · 3 水晶');
  summon().click();const b=e.requests.at(-1).options.body;
  const paid={...farm(100000,6),magicCrystals:12};
  e.ack(e.requests.at(-1),paid,{requestId:b.requestId,replayed:false,receiptId:'new',cost:3,butterfly:paid.butterflies.at(-1)});
  await settle();assert.equal(summon().disabled,true);assert.ok(label(e,'密使临时位 2，粉蝶'));
  for(const adjust of [h=>delete h.regularCapacity,h=>h.envoyUntil='never',h=>h.envoySlots=3,h=>h.capacity=4]){
    const bad=await envoyButterflies({count:1,adjust});
    assert.ok(bad.summon().disabled);assert.equal(bad.e.get('.farm-perch-quick'),null);
    assert.equal(bad.send().disabled,false);assert.match(bad.e.get('.farm-flight-actions').textContent,/待核对/);
  }
});

test('密使蝶位 · 跨期召唤原单可核对，过期后的首单不能让超额库存被误认成新召唤',async()=>{
  for(const replayed of [false,true]){
    const {e,summon,farm}=await envoyButterflies({count:1});
    label(e,'选择环蝶').click();summon().click();
    const req=e.requests.at(-1),paid=farm(101000,2);
    e.ack(req,paid,{serverTime:101000,requestId:req.options.body.requestId,replayed,receiptId:'later',cost:3,
      butterfly:paid.butterflies.at(-1)});
    await settle();
    if(replayed){
      assert.equal(e.requests.length,4);assert.match(e.get('.farm-roost-extra').textContent,/需放飞 2 只/);
      assert.equal(e.get('.farm-butterfly-choice').value,'owned-pearl','核旧召唤单不应替换待放飞的蝶');
      const choice=e.get('.farm-butterfly-choice');choice.value='owned-ring';choice.emit('change');
      assert.equal(e.get('.farm-butterfly-choice').value,'owned-ring','超额蝶仍可手动选择');
    }else{
      assert.equal(e.requests[4].url,'/api/farm');assert.match(e.get('.farm-notice').textContent,/回执未核实/);
    }
  }
});

test('提前开位先给出免费等级和盒晶余额，取消与旧按钮不付款，钱包回执不符时重读',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),e=setup({catalog:lifeCatalog()});
  const field={...makeFarm(),magicCrystals:12,butterflies:[],pollen:{stock:{},flights:[],releasesLeft:5,
    house:{capacity:1,levels:[1,3,5,7],price:1,fastSlot:1,overflow:0}}};
  let adopted=0,locks=0,reads=0;
  const listeners=new Set(),state={canTrade:true,status:'ready',boxCrystals:{balance:2}};
  e.context.BoxCrystals={state,capture:()=>({}),subscribe(fn){listeners.add(fn);fn();return ()=>listeners.delete(fn);},
    reserveOperation(){locks++;return ()=>locks--;},accept(){adopted++;return true;},async refresh(){reads++;}};
  await e.load(field);e.api.showButterflies();e.requests[2].resolve({friends:[]});await settle();
  assert.equal(e.document.body.querySelectorAll('.farm-perch').length,4);
  assert.equal(label(e,'第 3 个蝶位，LV 5').disabled,true);
  const quote=()=>label(e,'第 2 个蝶位，LV 3，查看提前开启').click();
  quote();const first=label(e,'确认提前开启第 2 个蝶位');
  assert.match(e.get('.farm-perch-card').textContent,/3 级可免费开放.*1 盒晶/);
  assert.match(e.get('.farm-perch-wallet').textContent,/开启后剩余 1/);
  label(e,'返回蝶位').click();first.click();assert.equal(e.requests.length,3);assert.equal(listeners.size,0);
  quote();const confirm=label(e,'确认提前开启第 2 个蝶位');
  state.boxCrystals.balance=0;listeners.forEach(fn=>fn());assert.equal(confirm.disabled,true);
  state.boxCrystals.balance=2;listeners.forEach(fn=>fn());confirm.click();confirm.click();
  assert.equal(e.requests.length,4);assert.equal(locks,1);
  const cmd=e.requests[3].options.body,requestId=cmd.requestId;
  assert.deepEqual({...cmd},{action:'openButterflySlot',slot:2,unitPrice:1,currency:'crystals',requestId});
  const paid={...field,pollen:{...field.pollen,house:{...field.pollen.house,capacity:2,fastSlot:2}}};
  e.ack(e.requests[3],paid,{requestId,replayed:false,receiptId:'slot2',boxCrystals:{revision:1,balance:1},
    slotUnlock:{slot:2,price:1,currency:'crystals',level:3,walletReceipt:{itemId:'farm-perch:2',requestId,kind:'shopPurchase',
      currency:'crystals',crystalsSpent:1,balanceBefore:2,balanceAfter:0,walletRevision:1}}});
  await settle();assert.equal(adopted,0);assert.equal(locks,0);assert.equal(reads,1);
  assert.equal(e.requests[4].url,'/api/farm');e.ack(e.requests[4],paid);await settle();
  assert.match(e.get('.farm-perch-wallet').textContent,/蝶位已有变化/);
  assert.ok(label(e,'确认提前开启第 2 个蝶位').disabled);
  label(e,'返回蝶位').click();assert.equal(listeners.size,0);
  assert.match(e.get('.farm-flight-actions').textContent,/已开 2/);
});

test('王子的使命领取前显示种植等级，过期页面、双击和不符的种子回执不能重复发奖',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),e=setup({catalog:lifeCatalog()});
  const items=['22000025','22000012'].map(id=>({id,quantity:2}));
  const prince={day:55,nextAt:110000,canClaim:true,count:0,limit:14,claimed:false,weekend:true,quantity:2,items};
  const field={...makeFarm(),prince,magicCrystals:0};
  await e.load(field);label(e,'王子的使命').click();
  const take=label(e,'领取今日端午种子');
  assert.match(e.get('.farm-prince-gifts').textContent,/糯米种子.*LV 1.*斑竹种子.*LV 3.*竹材/);
  assert.match(e.get('.farm-prince-dialog').textContent,/周末双倍/);
  assert.equal(label(e,'去仓库播种斑竹').disabled,true);
  take.click();take.click();assert.equal(e.requests.length,3);
  assert.deepEqual({...e.requests[2].options.body},{action:'princeSeeds',day:55});
  const paid={...field,seeds:{22000012:2,22000025:2},prince:{...prince,count:1,claimed:true,canClaim:false}};
  e.ack(e.requests[2],paid,{seedGift:{number:1,day:55,weekend:true,items:items.slice(0,1)},receiptId:'gift',replayed:false});
  await settle();assert.match(e.get('.farm-notice').textContent,/回执/);assert.equal(e.requests[3].url,'/api/farm');
  e.ack(e.requests[3],paid);await settle();
  assert.equal(label(e,'领取今日端午种子').disabled,true);
  assert.equal(label(e,'去仓库播种糯米').disabled,false);
  e.tick(10001);await settle();assert.equal(e.requests[4].url,'/api/farm');
  e.ack(e.requests[4],{...paid,prince:{...prince,day:56,nextAt:200000,count:1}});await settle();
  take.click();assert.equal(e.requests.length,5);
  assert.equal(label(e,'领取今日端午种子').disabled,false);
  label(e,'去仓库播种糯米').click();assert.equal(label(e,'播种糯米').disabled,false);
});

test('王子换蛋 · 缺料不交、选蛋可返回、失效按钮与回执不符时重读，按蛋编号去孵化箱',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),e=setup({catalog:lifeCatalog()});
  const items=['22000025','22000012'].map(id=>({id,quantity:2}));
  const egg={choices:[{id:'seedBaby',element:'wood',name:'种子娃娃'},{id:'dropBaby',element:'water',name:'水滴宝宝'}],
    needsStarter:false,space:true,claimed:null,version:1,materials:items};
  const prince={day:55,nextAt:110000,canClaim:true,count:0,limit:14,claimed:false,weekend:true,quantity:2,items,egg};
  const field={...makeFarm(),prince,produce:{22000012:2,22000025:1}};
  await e.load(field);label(e,'王子的使命').click();label(e,'交材料换精灵蛋').click();
  label(e,'选择种子娃娃的蛋').click();assert.equal(label(e,'兑换精灵蛋').disabled,true);
  assert.match(e.get('.farm-prince-stock').textContent,/糯米.*1 \/ 2.*竹材.*2 \/ 2/);
  e.tick(10001);await settle();const ready={...field,produce:{22000012:2,22000025:2},prince:{...prince,nextAt:180000}};
  e.ack(e.requests[2],ready);await settle();
  label(e,'兑换精灵蛋').click();const old=label(e,'确定兑换');
  label(e,'再选选').click();old.click();assert.equal(e.requests.length,3);
  label(e,'选择水滴宝宝的蛋').click();label(e,'兑换精灵蛋').click();
  const yes=label(e,'确定兑换');yes.click();yes.click();assert.equal(e.requests.length,4);
  assert.deepEqual({...e.requests[3].options.body},{action:'princeEgg',speciesId:'dropBaby',offerVersion:1,confirmed:true});
  const claimed={id:'dropBaby',eggId:'mine',claimedAt:110001,version:1,materials:items};
  const paid={...ready,produce:{22000012:0,22000025:0},prince:{...ready.prince,egg:{...egg,claimed,inTray:true}}};
  e.ack(e.requests[3],paid,{princeEgg:{...claimed,eggId:'other'},receiptId:'new',replayed:false});
  await settle();assert.equal(e.requests[4].url,'/api/farm');assert.match(e.get('.farm-notice').textContent,/回执/);
  e.ack(e.requests[4],paid);await settle();
  let received;
  e.context.BoxCompanions={openIncubator:(read,target)=>{received=read&&target.eggId;}};
  e.context.BoxSocial={goHome:({scene,onReady})=>{assert.equal(scene,'spiritRoom');onReady();}};
  label(e,'查看孵化箱').click();assert.equal(received,'mine');assert.equal(e.requests.length,5);
});

test('王子礼包 · 缺蜜枣去任务，有蜜枣核对成本，重复点击、坏收据和刷新后只定位本人沙发',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),catalog=lifeCatalog(),e=setup({catalog});
  const items=['22000025','22000012'].map(id=>({id,quantity:2}));
  const sofa=catalog.princeFurniture,gift={version:1,dates:0,requiredDates:1,materials:items,space:true,owned:false,sofa};
  const prince={day:7,nextAt:150000,canClaim:true,count:0,limit:14,claimed:false,weekend:true,quantity:2,items,gift};
  const field={...makeFarm(),prince,produce:{22000025:4,22000012:2}};
  let walks=0,visits=0;
  e.context.BoxGame={stop(){},openDuanwu(){walks++;}};
  e.context.BoxHome={princeVisit(){visits++;}};
  await e.load(field);e.api.showPrince('gift');label(e,'去找蜜枣').click();
  assert.equal(walks,1);assert.equal(e.requests.length,2);
  const ready={...field,prince:{...prince,gift:{...gift,dates:1}}};
  const read=e.api.refresh();await settle();e.ack(e.requests[2],ready);await read;
  e.api.showPrince('gift');assert.match(e.get('.farm-prince-stock').textContent,/糯米.*4 \/ 2.*竹材.*2 \/ 2.*蜜枣.*1 \/ 1/);
  label(e,'兑换酷炫大礼包').click();const old=label(e,'确定换沙发');
  label(e,'再想想').click();old.click();assert.equal(e.requests.length,3);
  label(e,'兑换酷炫大礼包').click();const yes=label(e,'确定换沙发');yes.click();yes.click();
  assert.equal(e.requests.length,4);assert.deepEqual({...e.requests[3].options.body},{action:'princeGift',confirmed:true,offerVersion:1});
  const claimed={id:sofa.id,version:1,materials:items,dates:1,claimedAt:112200};
  const after={...field,produce:{22000025:2,22000012:0},prince:{...prince,gift:{...gift,claimed,owned:true}}};
  const profile={...e.profile,summerStories:{duanwu:{step:7,marks:3,dates:0}},inventory:{furniture:[[sofa.id,sofa.name,0,'Infinity']]}};
  e.ack(e.requests[3],after,{princeGift:claimed,receiptId:'date',replayed:false,profile:{...profile,inventory:{furniture:[]}}});
  await settle();assert.match(e.get('.farm-notice').textContent,/回执/);assert.equal(e.requests[4].url,'/api/farm');
  e.ack(e.requests[4],after,{profile});await settle();
  assert.equal(visits,0);const home=label(e,'回小家摆放');home.click();home.click();assert.equal(visits,1);
  assert.equal(e.requests.length,5);
});

test('动态按五条翻页，按北京时间分日，断线可重读，关闭后的旧响应无法覆盖新面板',async()=>{
  const e=setup();await e.load();
  const now=Date.parse('2025-06-08T16:01:00Z');
  const growth={kind:'level',direction:'growth',name:null,at:now,value:3};
  const events=[growth,{...growth,name:'小雨',kind:'openPlot',value:5},
    {name:'小雨',kind:'friendGift',direction:'incoming',value:null,at:now},
    {name:'小雨',kind:'butterfly',direction:'outgoing',value:null,at:now},
    {name:'小雨',kind:'closeWater',direction:'incoming',value:null,at:now},
    {...growth,name:'小雨',at:now-120000},{...growth,name:'小云',at:now-172800000}];
  const list=()=>e.get('.farm-activity-list')?.textContent;
  label(e,'动态').click();const stale=e.requests.at(-1);
  assert.equal(stale.url,'/api/farm/activity');assert.equal(stale.options.adoptProfile,false);
  e.get('.farm-close').click();label(e,'动态').click();
  const r=e.requests.at(-1);r.reject(new Error('offline'));await settle();
  assert.match(list(),/暂时读不到/);const read=label(e,'刷新农场动态');read.click();
  assert.ok(read.disabled);read.click();
  e.requests.at(-1).resolve({serverTime:now,events});await settle();
  assert.match(list(),/我的农场升到了 3 级今天 00:01/);assert.match(list(),/小雨开启了第 5 个种植盆/);
  assert.match(list(),/领到了友谊礼包/);assert.match(list(),/我在小雨的农场放飞了蝴蝶/);assert.match(list(),/帮我关好了水龙头/);
  assert.doesNotMatch(list(),/小云/);assert.ok(label(e,'动态上一页').disabled);
  label(e,'动态下一页').click();assert.ok(label(e,'动态下一页').disabled);
  assert.match(list(),/昨天 23:59/);assert.match(list(),/小云的农场升到了 3 级06月07日 00:01/);
  stale.resolve({serverTime:now,events:[]});await settle();assert.match(list(),/小云/);
  label(e,'动态上一页').click();assert.doesNotMatch(list(),/小云/);
  read.click();e.requests.at(-1).resolve({serverTime:now,events:[{...growth,kind:'not-real'}]});await settle();
  assert.match(list(),/暂时读不到/);
  read.click();e.requests.at(-1).resolve({serverTime:now,events:[]});await settle();assert.match(list(),/还没有/);
  assert.ok(e.requests.every(r=>r.options?.method!=='POST'));
});

test('访问朋友农场时隐藏动态，切换场景会丢弃未完成的读取',async()=>{
  const e=setup(),f=await e.load();
  label(e,'动态').click();const pending=e.requests.at(-1);
  e.api.setOwner('HOST');await settle();
  e.ack(e.requests.at(-1),{...f,owner:{account:'HOST',name:'小青'}},{readOnly:true});await settle();
  pending.resolve({serverTime:10000,events:[{kind:'level',name:'小白',value:3,at:9999,direction:'growth'}]});
  await settle();assert.equal(label(e,'动态'),undefined);assert.equal(e.get('.farm-activity-list'),null);
  assert.doesNotMatch(e.document.body.textContent,/小白/);
});

test('邻居先读说明，明确挂牌才展示，过期清空，撤牌和过期木牌不打开名片',async()=>{
  const e=setup();await e.load();
  const cards=[];e.context.BoxSocial={openCard:account=>cards.push(account)};
  const now=100000,own={sign:'a'.repeat(36),level:1,until:0};
  const first={serverTime:now,own,neighbors:[]};
  const shown={serverTime:now,own:{...own,until:now+300000},neighbors:[{sign:'b'.repeat(36),name:'晴日',level:3,until:now+2000}]};
  const last=()=>e.requests.filter(r=>r.url==='/api/farm/neighbors').at(-1);
  label(e,'邻居').click();assert.equal(last().options.method,undefined);
  last().resolve(first);await settle();
  assert.match(e.get('.farm-neighbors-list').textContent,/公开名片/);
  const sign=label(e,'挂牌 5 分钟');sign.click();sign.click();
  assert.equal(e.requests.length,4);assert.deepEqual({...last().options.body},{action:'post',sign:own.sign});
  last().resolve(shown);await settle();assert.match(e.get('.farm-neighbors-status').textContent,/5 分 00 秒/);
  const stale=label(e,'看 晴日 的名片');
  e.tick(2000);stale.click();assert.equal(label(e,'看 晴日 的名片'),undefined);
  assert.equal(last().options.body.action,'post');assert.match(e.get('.farm-neighbors-status').textContent,/4 分 58 秒/);
  e.tick(298000);assert.match(e.get('.farm-neighbors-status').textContent,/已到期/);
  label(e,'刷新农场邻居').click();last().resolve(shown);await settle();
  label(e,'收起邻居木牌').click();assert.deepEqual({...last().options.body},{action:'remove',sign:own.sign});
  last().resolve({...first,own:{...own,sign:'c'.repeat(36)}});await settle();
  assert.ok(label(e,'挂牌 5 分钟'));assert.deepEqual(cards,[]);
});
test('看邻居名片再次核验牌号，离开、回执不符、对方撤牌时不打开，客户端不直接申请好友',async()=>{
  for(const kind of ['leave','wrong','revoked','good']){
    const e=setup();await e.load();
    const cards=[];e.context.BoxSocial={openCard:account=>cards.push(account)};
    const own={sign:'a'.repeat(36),level:2,until:200000},peer='b'.repeat(36);
    label(e,'邻居').click();
    e.requests.at(-1).resolve({own,serverTime:120000,neighbors:[{sign:peer,level:3,name:'星光',until:150000}]});await settle();
    const pick=label(e,'看 星光 的名片');pick.click();pick.click();
    assert.equal(e.requests.length,4);
    const r=e.requests.at(-1);assert.equal(r.url,'/api/farm/neighbors');assert.deepEqual({...r.options.body},{action:'card',sign:own.sign,peer});
    if(kind==='leave')e.scene('2');
    if(kind==='revoked')r.reject({code:'FARM_SIGN_CHANGED'});
    else r.resolve({own,serverTime:120100,card:{account:'3456799',sign:kind==='wrong'?own.sign:peer}});
    await settle();assert.deepEqual(cards,kind==='good'?['3456799']:[]);
    if(kind==='revoked'||kind==='wrong')assert.ok(label(e,'刷新农场邻居'));else assert.equal(e.get('#farmModal'),null);
    assert.ok(e.requests.every(req=>!req.url.startsWith('/api/friends')));
  }
});

test('按色采粉 · 实际待放飞、图鉴和新召唤三者独立。取消、确认、减速及收粉都核对原蝶',async t=>{
  const g=await summonPage(t),e=await g.open();
  const click=name=>e.button(name).click(),current=()=>e.get('.farm-butterfly-choice').value;
  async function summon(name){
    click('选择'+name);click('召唤一只蝴蝶');
    const q=e.last(),answer=g.send(q.options.body);q.resolve(answer);await settle();
    return answer.butterfly;
  }
  const pearl=await summon('珍蝶'),ring=await summon('环蝶');
  assert.equal(current(),pearl.id);
  assert.match(e.get('.farm-flight-plan').textContent,/5分钟.*红色花粉 ×2.*减速后 ×1/);
  click('密使临时位 1，环蝶');click('选择珍蝶');
  e.button('选择灰蝶').emit('pointerenter',{pointerType:'mouse'});
  assert.match(e.get('.farm-flight-preview').textContent,/预览 灰蝶.*白色/);
  assert.equal(current(),ring.id);
  assert.match(e.get('.farm-flight-plan').textContent,/紫色花粉 ×2/);
  const count=e.requests.length;
  click('放飞蝴蝶到好友农场');
  const old=e.button('确认放飞');
  assert.match(e.get('.farm-flight-review').textContent,/第 2 只 · 环蝶.*兰花.*5分钟.*紫色花粉 ×2.*减速后 ×1/);
  click('取消放飞');old.click();
  assert.equal(current(),ring.id);assert.equal(e.requests.length,count);
  click('放飞蝴蝶到好友农场');
  const ok=e.button('确认放飞');ok.click();ok.click();
  assert.equal(e.requests.length,count+1);
  const sent=e.last(),body={...sent.options.body};
  assert.deepEqual(body,{action:'butterfly',owner:g.friend,butterflyId:ring.id});
  const result=g.send(body);sent.resolve(result);await settle();
  assert.equal(current(),'');assert.ok(e.button('放飞蝴蝶到好友农场').disabled);
  assert.match(e.get('.farm-flight-row').textContent,/环蝶紫色花粉 ×25分0秒/);
  assert.doesNotMatch(e.get('.farm-flight-row').textContent,/额外|三色|五色|七色/);
  const read=async()=>{e.api.refresh();await settle();const q=e.last();
    assert.equal(q.url,'/api/farm');q.resolve(g.read());await settle();};
  g.peerSlow(ring.id);g.advance(3000);await read();
  assert.match(e.get('.farm-flight-row').textContent,/环蝶 · 已减速紫色花粉 ×14分57秒/);
  const take='收取第 1 只环蝶的花粉';
  assert.equal(e.button(take).disabled,true);
  g.advance(result.visit.expiresAt-result.visit.createdAt-3000);await read();
  assert.equal(e.button(take).disabled,false);click(take);
  const q=e.last();assert.deepEqual({...q.options.body},{action:'collectPollen',butterflyId:ring.id});
  const picked=g.send(q.options.body);
  assert.equal(picked.pollenHarvest.gains.purple,1);q.resolve(picked);await settle();
  assert.equal(e.get('.farm-flight-row'),null);assert.match(e.get('.farm-pollen-stock').textContent,/紫色1/);
  assert.deepEqual(g.read().farm.butterflies.map(b=>b.id),[pearl.id]);
});

test('按色采粉 · 三、五、七色都是额外可能，按图鉴实时概率显示，回到选中的配方须重新核对',async t=>{
  for(const [name,id,colour,chance] of [['萌萌猫','three','三色',18],['蓬蓬莲','five','五色',9],['兔耳草','seven','七色',3]]){
    const {e,click,snapshot,posts}=await iceField(t,{level:9,complete:true,edit:f=>{
      f.pollen.stock[id]=0;f.butterflies=[{id:'iris',kind:'ring'}];
    }});
    click('选择'+name+'配方');click('去采'+colour+'花粉');
    const list=e.requests.at(-1);assert.equal(list.url,'/api/friends');list.resolve({friends:[]});await settle();
    const goal=e.get('.farm-pollen-goal');
    assert.equal(goal.dataset.pollen,id);
    assert.ok(goal.textContent.includes(name+' · '+colour+'花粉 ×1已存 0 份 · 还缺 1 份'));
    assert.ok(goal.textContent.includes('任何蝴蝶都有 '+chance+'% 机会额外带回 1 份'+colour+'花粉，不保证取得'));
    assert.match(e.get('.farm-flight-plan').textContent,/紫色花粉 ×2/);
    click('选择斑蝶');
    assert.equal(e.get('.farm-butterfly-choice').value,'iris');
    assert.equal(e.document.body.querySelectorAll('[data-match="true"]').length,1,'仅标出目标瓶，不暗示某种蝶必得');
    const go=label(e,'回到原培育配方'),before=e.requests.length;
    go.click();go.click();assert.equal(e.requests.length,before+1);assert.equal(go.disabled,true);
    const req=e.requests.at(-1),field=snapshot();field.pollen.stock[id]=1;
    assert.equal(req.url,'/api/farm');e.ack(req,field);await settle();
    assert.equal(label(e,'选择'+name+'配方').getAttribute('aria-pressed'),'true');
    assert.equal(label(e,'用花粉换'+name+'种子').disabled,false);assert.equal(posts().length,0);
    go.click();assert.equal(e.requests.length,before+1);
  }
});

test('按色采粉 · 配方只提示匹配的品种，选择权仍在本人。触摸、退回、访客及清除目标互不改蝶',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),catalog=structuredClone(lifeCatalog());
  catalog.pollen.normal=5;catalog.pollen.reduced=3;catalog.rules.farm.butterflyDurationMs=127000;
  catalog.pollen.colours.find(c=>c.id==='seven').chance=7;
  const e=setup({catalog}),peer={account:'3141592',name:'兰花'};
  e.profile.server=7;
  const pets=[{id:'one',kind:'pearl'},{id:'two',kind:'ring'}];
  const home={...makeFarm(),level:9,butterflies:pets,magicCrystals:8,
    pollen:{stock:{purple:0,seven:1},flights:[],releasesLeft:4,
      house:{levels:[1,3,5,7],capacity:4,fastSlot:1,overflow:0,price:1}}};
  const click=name=>label(e,name).click(),last=()=>e.requests.at(-1);
  const sync=async()=>{assert.equal(last().url,'/api/friends');last().resolve({friends:[peer]});await settle();};
  const goal=()=>e.get('.farm-pollen-goal').textContent;
  await e.load(home);e.api.showStudy('study-moon');
  click('去蝴蝶之家采集紫色花粉');await sync();
  assert.match(goal(),/月半弯.*还缺 1 份.*珍蝶不采紫色花粉.*可选环蝶、闪蝶/);
  assert.equal(label(e,'选择环蝶').getAttribute('aria-pressed'),'true');
  assert.equal(label(e,'第 2 个蝶位，环蝶').dataset.match,'true');
  assert.equal(e.get('.farm-butterfly-choice').value,'one');
  click('放飞蝴蝶到好友农场');
  assert.match(e.get('.farm-flight-review').textContent,/第 1 只 · 珍蝶.*红色花粉 ×5.*减速后 ×3.*珍蝶不采紫色/);
  click('取消放飞');click('第 2 个蝶位，环蝶');
  assert.match(goal(),/环蝶主采紫色花粉.*3 份/);
  assert.equal(e.get('.farm-butterfly-choice').value,'two');
  e.api.closeModal();e.api.showStudy('study-rabbit');click('去蝴蝶之家采集七色花粉');await sync();
  assert.match(goal(),/七色花粉 ×1.*花粉已够.*回原配方核对，无需再放飞.*7% 机会/);
  const red=label(e,'选择珍蝶');red.emit('pointerenter',{pointerType:'touch'});red.click();
  assert.match(e.get('.farm-flight-preview').textContent,/珍蝶.*红色花粉/);
  assert.match(e.get('.farm-flight-plan').textContent,/2分7秒.*紫色花粉 ×5.*减速后 ×3/);
  const old=label(e,'回到原培育配方');
  e.api.setOwner(peer.account);await settle();
  e.ack(last(),{...home,owner:peer,butterflies:[{id:'host',kind:'tiger'}],pollen:{stock:{seven:998}}},
    {readOnly:true,viewerResources:{butterflies:pets,releasesLeft:4}});
  await settle();click('放养蝴蝶');await sync();
  const n=e.requests.length;old.click();
  assert.match(goal(),/兔耳草.*回自己的农场核对库存/);
  assert.doesNotMatch(goal(),/已存|已够|还缺|998/);assert.equal(e.get('.farm-pollen-stock'),null);
  assert.equal(label(e,'回到原培育配方'),undefined);assert.equal(e.get('.farm-butterfly-choice').value,'two');
  click('选择凤蝶');click('放飞蝴蝶到好友农场');
  assert.match(e.get('.farm-flight-review').textContent,/环蝶.*兰花.*3141592.*2分7秒.*紫色花粉 ×5.*7%/);
  click('取消放飞');click('取消采粉目标');
  assert.equal(e.get('.farm-pollen-goal'),null);assert.equal(e.get('.farm-butterfly-choice').value,'two');
  assert.equal(e.requests.length,n);
});

test('按色采粉 · 失去所选实例、好友或站台后，旧确认不替换目标，不代为发送',async()=>{
  for(const change of ['库存','好友','旧页','站台','离场']){
    const friends=[{account:'2200220',name:'露珠'},{account:'3200320',name:'晨露'}];
    const pets=[{id:'one',kind:'ring'},{id:'two',kind:'ring'}],e=await visitHouse(friends,pets);
    const pick=e.get('.farm-butterfly-choice');pick.value='two';pick.emit('change');
    label(e,'放飞蝴蝶到好友农场').click();
    const old=label(e,'确认放飞');
    assert.match(e.get('.farm-flight-review').textContent,/第 2 只 · 环蝶.*露珠/);
    if(change==='库存'){
      e.api.refresh();await settle();
      e.ack(e.requests.at(-1),{...makeFarm(),butterflies:[pets[0],{id:'other',kind:'ring'}]});await settle();
      assert.equal(e.get('.farm-butterfly-choice').value,'');
      assert.equal(label(e,'放飞蝴蝶到好友农场').disabled,true);
      assert.match(e.get('.farm-notice').textContent,/重新核对/);
      const next=e.get('.farm-butterfly-choice');next.value='other';next.emit('change');
      assert.equal(label(e,'放飞蝴蝶到好友农场').disabled,false);
    }
    if(change==='好友'){
      e.api.closeModal();e.api.showButterflies();
      e.requests.at(-1).resolve({friends:friends.slice(1)});await settle();
      assert.equal(e.get('.farm-friend-choice').value,'3200320');
    }
    if(change==='旧页'){e.api.closeModal();e.api.showButterflies();}
    if(change==='站台')e.profile.server=17;
    if(change==='离场')e.scene('4');
    old.click();assert.equal(e.requests.filter(q=>q.options?.method==='POST').length,0);
  }
});

test('按色采粉 · 同标签重开仅记本人同站手选的实例，不记确认、好友、库存或已猜结果',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  const saved=new Map(),friend={account:'2400002',name:'荷叶'};
  const pets=[{id:'one',kind:'tiger'},{id:'two',kind:'ring'}];
  async function home(server=20,items=pets){
    const e=setup({catalog:lifeCatalog()});e.profile.server=server;
    e.context.sessionStorage={getItem:k=>saved.get(k),removeItem:k=>saved.delete(k),setItem:(k,v)=>saved.set(k,v)};
    await e.load({...makeFarm(),butterflies:items});e.api.showButterflies();
    e.requests.at(-1).resolve({friends:[friend]});await settle();
    assert.equal(label(e,'确认放飞'),undefined);
    assert.equal(e.requests.filter(r=>r.options?.method==='POST').length,0);
    return e;
  }
  function pick(e){
    const select=e.get('.farm-butterfly-choice');select.value='two';select.emit('change');
    label(e,'放飞蝴蝶到好友农场').click();
    assert.deepEqual(JSON.parse(saved.get('farm:release-choice-v1')),{actor:'TEST-1',server:20,id:'two'});
  }
  pick(await home());
  const resumed=await home();assert.equal(resumed.get('.farm-butterfly-choice').value,'two');
  const gone=await home(20,[pets[0]]);
  assert.equal(gone.get('.farm-butterfly-choice').value,'');
  assert.ok(label(gone,'放飞蝴蝶到好友农场').disabled);
  pick(await home());const other=await home(21);
  assert.equal(other.get('.farm-butterfly-choice').value,'one');
  assert.equal(saved.has('farm:release-choice-v1'),false);
  const back=await home();pick(back);back.emit('box:logout');
  assert.equal(saved.has('farm:release-choice-v1'),false);
});

test('蝴蝶图鉴 · 悬停和聚焦预览时间、主色与减速产量，浏览不会换掉待召唤种类',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),catalog=lifeCatalog();
  const field={...makeFarm(),magicCrystals:12,visitors:[],butterflies:[],pollen:{flights:[],stock:{red:4},releasesLeft:5}};
  const e=setup({catalog});
  await e.load(field);e.api.showButterflies();e.requests[2].resolve({friends:[]});await settle();
  const card=()=>e.get('.farm-flight-preview'),summon=()=>label(e,'召唤一只蝴蝶');
  assert.match(card().textContent,/已选 珍蝶 · 5分钟红色花粉 ×2 · 减速后 ×1/);
  assert.equal(card().getAttribute('role'),'status');
  for(const k of catalog.pollen.kinds){
    const b=label(e,'选择'+k.name),base=catalog.pollen.colours.find(c=>c.id===k.base);
    b.emit('pointerenter',{pointerType:'mouse'});
    assert.equal(card().dataset.base,k.base);
    assert.ok(card().textContent.includes(k.name+' · 5分钟'+base.name+' ×2'));
    assert.match(b.getAttribute('aria-description'),/5分钟.*减速后 ×1/);
    assert.equal(summon().textContent,'召唤珍蝶 · 3 水晶');
    assert.equal(label(e,'选择珍蝶').getAttribute('aria-pressed'),'true');
    b.emit('pointerleave');assert.match(card().textContent,/已选 珍蝶/);
  }
  const ring=label(e,'选择环蝶');ring.emit('focus');
  assert.match(card().textContent,/预览 环蝶.*紫色花粉 ×2/);
  ring.emit('blur');assert.match(card().textContent,/已选 珍蝶/);
  const blue=label(e,'选择灰蝶');blue.emit('pointerenter',{pointerType:'touch'});
  assert.match(card().textContent,/已选 珍蝶/);blue.click();
  assert.match(card().textContent,/已选 灰蝶.*白色花粉 ×2/);
  assert.equal(summon().textContent,'召唤灰蝶 · 3 水晶');
  assert.equal(label(e,'选择珍蝶').getAttribute('aria-pressed'),'false');
  ring.emit('pointerenter',{pointerType:'pen'});
  assert.match(card().textContent,/预览 环蝶/);
  assert.equal(e.requests.length,3);assert.equal(field.magicCrystals,12);
  assert.deepEqual(field.pollen.stock,{red:4});assert.equal(field.butterflies.length,0);
  summon().click();assert.equal(e.requests[3].options.body.kind,'blue');
  assert.equal(e.requests[3].options.body.action,'summonButterfly');
});

test('蝴蝶图鉴 · 读取当前图鉴的时间与份数，满位可查，访客可查看但不能替农场主召唤',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),catalog=structuredClone(lifeCatalog());
  catalog.rules.farm.butterflyDurationMs=127000;
  catalog.pollen.normal=4;catalog.pollen.reduced=2;
  const e=setup({catalog}),field={...makeFarm(),magicCrystals:30,visitors:[],
    butterflies:[{kind:'pearl',id:'b1'}],pollen:{stock:{},flights:[],releasesLeft:5,
      house:{capacity:1,levels:[1,3,5,7],price:1,fastSlot:1,overflow:0}}};
  await e.load(field);e.api.showButterflies();e.requests[2].resolve({friends:[]});await settle();
  label(e,'选择闪蝶').click();
  assert.match(e.get('.farm-flight-preview').textContent,/已选 闪蝶 · 2分7秒紫色花粉 ×4 · 减速后 ×2/);
  const button=label(e,'召唤一只蝴蝶');assert.equal(button.disabled,true);assert.equal(button.textContent,'蝶位已满');
  const old=label(e,'选择环蝶');
  e.api.setOwner('REAL-FRIEND');await settle();
  e.ack(e.requests[3],{...makeFarm(),owner:{account:'REAL-FRIEND',name:'好友家'},visitors:[]},{readOnly:true});await settle();
  label(e,'放养蝴蝶').click();
  const before=e.requests.length;
  label(e,'选择绢蝶').click();old.click();
  assert.match(e.get('.farm-flight-preview').textContent,/图鉴 绢蝶.*白色花粉 ×4/);
  assert.equal(e.get('.farm-pollen-stock'),null);assert.ok(label(e,'召唤一只蝴蝶').disabled);
  label(e,'召唤一只蝴蝶').click();assert.equal(e.requests.length,before);
});

test('达人种子大兑换 · 确认前不发单，变价回执要重读，断线后重用同一单并从库存播种',async()=>{
 const {lifeCatalog}=await import('../server/life-catalog.mjs'),catalog=lifeCatalog(),e=setup({catalog});
 const [row]=catalog.talentSeeds;
 Object.assign(e.profile,{server:7,visitOwner:'TEST-1'});
 const g={version:1,round:1,last:null,collected:Object.fromEntries(catalog.talentSeeds.map(r=>[r.id,0]))};
 const field={...makeFarm(),talentGarden:g,magicCrystals:9};
 await e.load(field);label(e,'达人种子大兑换').click();
 assert.equal(label(e,'兑换顶呱呱种子').disabled,true);assert.equal(label(e,'去播种闪闪星').disabled,true);
 label(e,'兑换闪闪星种子').click();const stale=label(e,'确认兑换');label(e,'再想想').click();
 stale.click();assert.equal(e.requests.length,2);
 label(e,'兑换闪闪星种子').click();const go=label(e,'确认兑换');go.click();go.click();
 assert.equal(e.requests.length,3);const b=e.requests[2].options.body;
 assert.deepEqual({...b},{action:'talentSeed',round:1,cropId:row.id,unitPrice:5,currency:'magic',server:7,
  confirmed:true,requestId:b.requestId,offerVersion:1});assert.match(b.requestId,/^[0-9a-f-]{36}$/);
 e.requests[2].reject(Error('回执中断'));await settle();
 assert.equal(e.requests[3].url,'/api/farm');e.ack(e.requests[3],field);await settle();
 label(e,'重试原兑换').click();assert.deepEqual({...e.requests[4].options.body},{...b});
 const r={server:7,requestId:b.requestId,version:1,round:1,cropId:row.id,quantity:1,currency:'magic',
  cost:5,before:9,after:4,total:1,at:100000};
 const paid={...field,magicCrystals:4,seeds:{[row.id]:1},talentGarden:{...g,round:2,last:r}};
 e.ack(e.requests[4],paid,{requestId:r.requestId,receiptId:'s1',exchange:{...r,cost:1},replayed:true});
 await settle();assert.equal(e.requests[5].url,'/api/farm');
 assert.match(e.get('.farm-notice').textContent,/回执/);
 e.ack(e.requests[5],paid);await settle();
 assert.match(e.get('.talent-confirm').textContent,/闪闪星种子 \+1/);
 assert.equal(label(e,'重试原兑换'),undefined);assert.equal(label(e,'兑换闪闪星种子').disabled,true);
 label(e,'去播种闪闪星').click();assert.equal(label(e,'播种闪闪星').disabled,false);
 assert.match(e.get('.farm-drawer-info').textContent,/5 根头绳/);
 go.click();assert.equal(e.requests.length,6);
});

test('达人种子大兑换 · 老目录、少一项、异常价格与不符的作物记录都不能发单',async()=>{
 const {lifeCatalog}=await import('../server/life-catalog.mjs');
 for(const change of [x=>delete x.talentSeeds,x=>x.talentSeeds.pop(),x=>x.talentSeeds[0].magic=0,
  x=>x.talentSeeds[2].ties=500,(_,g)=>g.collected['talent-star']=-1,(_,g)=>g.round=2]){
  const catalog=structuredClone(lifeCatalog());
  const g={version:1,round:1,last:null,collected:Object.fromEntries(catalog.talentSeeds.map(r=>[r.id,0]))};
  change(catalog,g);const e=setup({catalog});
  Object.assign(e.profile,{server:7,visitOwner:'TEST-1'});
  await e.load({...makeFarm(),talentGarden:g,magicCrystals:90});
  assert.equal(label(e,'达人种子大兑换'),undefined);assert.equal(e.requests.length,2);
 }
});

async function springField(){
 const {lifeCatalog}=await import('../server/life-catalog.mjs');
 const {FORTUNE_BAGS}=await import('../server/farm-fortune.mjs');
 const catalog=structuredClone(lifeCatalog());
 const g={version:1,round:1,last:null,bags:structuredClone(FORTUNE_BAGS),
  collected:Object.fromEntries(catalog.fortuneSeeds.map(r=>[r.id,0]))};
 return {catalog,g,field:{...makeFarm(),magicCrystals:9,fortuneGarden:g}};
}

test('财气到 · 看公示再确认，断线保留原订单，开出的种子从农场种子仓库播种',async()=>{
 const {catalog,g,field}=await springField(),e=setup({catalog});
 const row=catalog.fortuneSeeds[2];
 Object.assign(e.profile,{server:7,visitOwner:'TEST-1'});
 await e.load(field);label(e,'财气到').click();
 assert.equal(label(e,'兑换中福袋').disabled,true);assert.equal(label(e,'去播种砖石摇钱树').disabled,true);
 assert.match(e.get('.fortune-odds').textContent,/70%.*25%.*5%/);
 label(e,'兑换小福袋').click();const stale=label(e,'确认开袋');label(e,'再想想').click();
 stale.click();assert.equal(e.requests.length,2);
 label(e,'兑换小福袋').click();const go=label(e,'确认开袋');go.click();go.click();
 assert.equal(e.requests.length,3);const b=e.requests[2].options.body;
 assert.deepEqual({...b},{action:'fortuneBag',round:1,bagId:'small',unitPrice:5,currency:'magic',server:7,
  confirmed:true,requestId:b.requestId,offerVersion:1});
 assert.match(b.requestId,/^[0-9a-f-]{36}$/);
 e.requests[2].reject(Error('回执中断'));await settle();assert.equal(e.requests[3].url,'/api/farm');
 e.ack(e.requests[3],field);await settle();
 label(e,'重试原订单').click();assert.deepEqual({...e.requests[4].options.body},{...b});
 const r={server:7,requestId:b.requestId,version:1,round:1,bagId:'small',cropId:row.id,
  quantity:1,currency:'magic',cost:5,before:9,after:4,total:1,at:100000};
 const paid={...field,magicCrystals:4,seeds:{[row.id]:1},fortuneGarden:{...g,round:2,last:r}};
 e.ack(e.requests[4],paid,{requestId:r.requestId,receiptId:'f1',fortune:{...r,cropId:'fortune-ingot'},replayed:true});
 await settle();assert.equal(e.requests[5].url,'/api/farm');assert.match(e.get('.farm-notice').textContent,/回执/);
 e.ack(e.requests[5],paid);await settle();
 assert.match(e.get('.fortune-confirm').textContent,/上次开出 砖石摇钱树种子/);
 assert.equal(label(e,'重试原订单'),undefined);assert.equal(label(e,'兑换小福袋').disabled,true);
 label(e,'去播种砖石摇钱树').click();assert.equal(label(e,'播种砖石摇钱树').disabled,false);
 assert.match(e.get('.farm-drawer-info').textContent,/砖石 1 至 3 份/);
 go.click();assert.equal(e.requests.length,6);
});

test('财气到 · 旧目录、串价、错种、概率变更和缺失库存不显示兑换入口',async()=>{
 for(const change of [x=>delete x.fortuneSeeds,x=>x.fortuneSeeds.reverse(),x=>x.fortuneSeeds[0].fruit='盒币',
  (_,g)=>g.bags[0].cost=1,(_,g)=>g.bags[1].chances[0]++,(_,g)=>delete g.collected['fortune-ingot'],
  (_,g)=>g.round=2,(_,g)=>g.collected['fortune-coin']=-1]){
  const {catalog,g,field}=await springField();change(catalog,g);const e=setup({catalog});
  Object.assign(e.profile,{server:7,visitOwner:'TEST-1'});
  await e.load(field);assert.equal(label(e,'财气到'),undefined);assert.equal(e.requests.length,2);
 }
});

async function cabinField(){
 const {lifeCatalog}=await import('../server/life-catalog.mjs');
 const catalog=structuredClone(lifeCatalog());
 const at=Date.parse('2013-12-24T12:00:00+08:00'),day=Math.floor((at+28800000)/86400000);
 const v={day,window:{season:2013,first:day-4,last:day+16},claimed:false,stock:0,collected:3,
  leaseUntil:null,round:1,last:null,available:360,maxDays:360};
 return {catalog,at,v,field:{...makeFarm(),deer:v,supplies:{leases:{},stock:{},active:null}}};
}

test('麋鹿的心愿 · 领种取消、连点、回包错误和重试，领到后从种子仓库选中圣诞小屋',async()=>{
 const {catalog,field,at,v}=await cabinField(),e=setup({catalog});
 Object.assign(e.profile,{server:7,visitOwner:'TEST-1'});
 await e.load(field);label(e,'麋鹿的心愿').click();
 assert.equal(label(e,'去种子仓库').disabled,true);
 label(e,'领取圣诞小屋种子').click();const stale=label(e,'确定');
 label(e,'再想想').click();stale.click();assert.equal(e.requests.length,2);
 label(e,'领取圣诞小屋种子').click();const yes=label(e,'确定');yes.click();yes.click();
 assert.equal(e.requests.length,3);
 const b=e.requests.at(-1).options.body;
 assert.deepEqual({...b},{action:'deerSeed',confirmed:true,server:7,day:v.day,requestId:b.requestId});
 const {confirmed,...rest}=b;
 const r={...rest,at,cropId:catalog.cabinSeed.id,quantity:1,before:0,after:1};
 const after={...field,seeds:{[r.cropId]:1},deer:{...v,stock:1,claimed:true}};
 const ok={serverTime:at,deer:r,receiptId:'holiday-seed',requestId:b.requestId,replayed:false};
 e.ack(e.requests[2],after,{...ok,deer:{...r,quantity:2}});
 await settle();assert.equal(e.requests[3].url,'/api/farm');
 e.ack(e.requests[3],after,{serverTime:at});await settle();
 label(e,'核对原收据').click();assert.deepEqual({...e.requests[4].options.body},{...b});
 e.ack(e.requests[4],after,{...ok,replayed:true});await settle();
 assert.equal(label(e,'核对原收据'),undefined);assert.equal(label(e,'领取圣诞小屋种子').disabled,true);
 label(e,'去种子仓库').click();assert.equal(label(e,'播种圣诞小屋').disabled,false);
 assert.match(e.get('.farm-drawer-info').textContent,/收获小屋换背景/);
 assert.match(e.get('.farm-drawer-info').textContent,/已收获.*3 间小屋/);
 assert.doesNotMatch(e.get('.farm-drawer-info').textContent,/魔法水晶|头绳|undefined/);
});

test('麋鹿的心愿 · 兑换数量不能超过小屋数，校验天数和到期时间，换背景另行确认',async()=>{
 const {catalog,field,at,v}=await cabinField(),e=setup({catalog});
 Object.assign(e.profile,{server:7,visitOwner:'TEST-1'});
 await e.load(field);label(e,'麋鹿的心愿').click();
 label(e,'全部兑换').click();assert.equal(label(e,'增加一间').disabled,true);
 label(e,'减少一间').click();label(e,'兑换欢乐圣诞农场').click();
 assert.match(e.get('.deer-prompt').textContent,/2 间.*2 天/);
 assert.equal(e.requests.length,2);label(e,'确定').click();
 const b=e.requests[2].options.body;
 assert.deepEqual({...b},{action:'deerDays',round:1,quantity:2,confirmed:true,leaseUntil:null,server:7,requestId:b.requestId});
 const {confirmed,...rest}=b,expiresAt=at+2*86400000;
 const r={...rest,before:3,after:1,at,supplyId:'christmas',from:at,expiresAt};
 const after={...field,deer:{...v,collected:1,leaseUntil:expiresAt,round:2,last:r,available:358},
  supplies:{...field.supplies,leases:{christmas:expiresAt}}};
 const ok={serverTime:at,deer:r,receiptId:'holiday-days',requestId:b.requestId,replayed:false};
 e.ack(e.requests[2],after,{...ok,deer:{...r,expiresAt:expiresAt+100}});
 await settle();assert.equal(e.requests[3].url,'/api/farm');
 e.ack(e.requests[3],after,{serverTime:at});await settle();
 label(e,'核对原收据').click();assert.deepEqual({...e.requests[4].options.body},{...b});
 e.ack(e.requests[4],after,{...ok,replayed:true});await settle();
 assert.equal(label(e,'核对原收据'),undefined);
 assert.match(e.get('.deer-prompt').textContent,/上次用 2 间小屋换了 2 天/);
 assert.equal(label(e,'去背景仓库').disabled,false);
 assert.equal(e.requests.length,5);
});

test('麋鹿的心愿 · 不完整的配方、日期、库存或期限不显示入口',async()=>{
 for(const change of [c=>delete c.cabinSeed,c=>c.cabinSeed.growthMs=1,c=>c.cabinSeed.seedPrice=5,
  (_,v)=>v.window.first--,(_,v)=>v.stock=2,(_,v)=>v.leaseUntil=100,(_,v)=>v.collected=-1,(_,v)=>v.round=2]){
  const {catalog,field,v}=await cabinField();change(catalog,v);const e=setup({catalog});
  Object.assign(e.profile,{server:7,visitOwner:'TEST-1'});
  await e.load(field);assert.equal(label(e,'麋鹿的心愿'),undefined);assert.equal(e.requests.length,2);
 }
});

async function enterForCare({water=1,sun=0,live=true,yam,saving,visitorDrop}={}){
  const e=setup(),host='TEST-2',owner={account:host,name:'小农夫'},server=20;
  const room={scene:'farm',owner:host,server};
  const bag={water,sun,magicCrystals:2,butterflies:[],...(yam?{yam}:{})};
  e.context.BoxOnline={ready:live,room};Object.assign(e.profile,{server,visitOwner:host});
  const field={...makeFarm(),owner,magicCrystals:777};
  if(visitorDrop){
    bag.visitSun={owner:host,server,drops:[visitorDrop]};
    field.sun=99;field.sunDrops=[{...visitorDrop,id:'host-private'}];
  }
  if(saving){bag.waterSaving=saving;field.tap={leaking:true,totalClosed:0};}
  const cropId='22000002',plantedAt=99000,readyAt=144000;
  Object.assign(field.plots[0],{cropId,plantedAt,readyAt,needsWater:true,needsSun:true});
  await e.load({...makeFarm(),...bag});e.api.setOwner(host);await settle();
  e.ack(e.requests.at(-1),field,{readOnly:true,viewerResources:bag});await settle();
  const posts=()=>e.requests.filter(r=>r.options?.method==='POST');
  const answer=request=>{
    const viewerResources={...bag,water:water-1,magicCrystals:3};
    const targetFarm=structuredClone(field);
    Object.assign(targetFarm.plots[0],{watered:true,needsWater:false,readyAt:140000});
    return {profile:{...e.profile},farm:{...makeFarm(),...viewerResources},viewerResources,targetFarm,
      serverTime:100001,receiptId:'help-1',requestId:request.options.body.requestId,replayed:false,
      message:'帮好友浇了水，魔法水晶 +1',
      friendCare:{owner:host,server,plot:0,cropId,plantedAt,kind:'water',before:water,after:water-1,
        crystalsBefore:2,crystalsAfter:3,readyBefore:readyAt,readyAt:140000}};
  };
  return {e,room,host,posts,answer,bag,field,click:()=>e.get('.farm-quick-water').click(),
    waterButton:()=>label(e,'帮好友给草莓浇水'),sunButton:()=>label(e,'帮好友给草莓播撒阳光')};
}

test('公民任务 1007 · 返回后只打开自己的种子研究所，房间失配、切场或另开任务书则取消',async()=>{
  for(const interrupt of ['','离场','任务书','换站']){
    const {e,host,room,posts}=await enterForCare();let trip,owner=host;
    e.context.BoxSocial={ownerForScene:()=>owner,goHome:opts=>{trip=opts;}};
    room.owner='TEST-3';assert.equal(e.api.missionVisit,false);e.api.studyAtHome();assert.equal(trip,undefined);
    room.owner=host;assert.equal(e.api.missionVisit,true);e.api.studyAtHome();assert.equal(trip.scene,'farm');
    assert.equal(e.get('#farmModal'),null);
    room.owner=owner=e.profile.visitOwner=e.profile.account;
    e.api.setOwner();await settle();
    const req=e.requests.at(-1),ready=trip.onReady();assert.equal(req.url,'/api/farm');
    if(interrupt==='离场')e.scene('1');
    if(interrupt==='任务书')e.context.BoxMissions={visible:true};
    if(interrupt==='换站')e.profile.server=1;
    e.ack(req,makeFarm());await ready;await settle();
    assert.equal(e.get('#farmModal')?.dataset.mode,interrupt?undefined:'study');
    assert.equal(posts().length,0);
  }
});

test('公民任务 1007 · 任务书比好友农场资料先到时，恢复后两步入口立即可用',async()=>{
  const {createMissionCraftHarness}=require('./helpers/mission-craft-1019-client-harness.cjs');
  for(const n of [2,3]){
    const {e,host,field,bag,posts}=await enterForCare();let trip;
    const book=await createMissionCraftHarness({withCraft:false,profile:{...e.profile,revision:7}});
    const social={owner:{account:host},ownerForScene:()=>host,goHome:o=>trip=o};
    e.context.BoxSocial=book.context.BoxSocial=social;
    book.context.BoxFarm=e.api;e.context.BoxMissions=book.missions;
    e.api.setOwner();e.api.setOwner(host);await settle();
    const req=e.requests.at(-1),id='1007',step=book.catalog.missions.find(m=>m.id===id).steps[n-1];
    const query=e.document.querySelector;
    e.document.querySelector=s=>s==='.mission-route'?book.get(s):query(s);
    const active={id,status:'active',step:n,stepIndex:n-1,dialogueIndex:step.dialogues.length,
      requirements:step.requirements.map(r=>({...r,current:0}))};
    await book.openBook({version:1,active,available:null,claimed:[],tutorial:{}},id);
    assert.equal(book.get('.mission-route').disabled,true);
    if(n===3)e.context.BoxOnline.ready=false;
    e.ack(req,field,{readOnly:true,viewerResources:bag});await settle();
    if(n===3){
      assert.equal(book.get('.mission-route').disabled,true);
      e.context.BoxOnline.ready=true;e.emit('box:room-ready',{scene:'farm'});
    }
    assert.equal(e.api.missionVisit,true);
    assert.equal(book.get('.mission-route').disabled,false);
    assert.equal(book.get('.mission-strip').children[n-1].dataset.link,'true');
    book.get('.mission-route').click();assert.equal(book.missions.visible,false);
    if(n===3)assert.equal(trip.scene,'farm');else assert.equal(e.get('#farmModal').dataset.mode,'butterfly');
    assert.equal(posts().length,0);book.pagehide();
  }
});

test('公民任务 1007 · 农场读取早于房间同步时不能先开研究所，同步后只在自家打开',async()=>{
  for(const stop of ['','断线','换站','访客','户主','换场','组队','超时']){
    const {e,host,room,posts}=await enterForCare();
    let trip,owner=host,confirm,fail;
    e.context.BoxSocial={ownerForScene:()=>owner,goHome:o=>trip=o};
    e.context.BoxOnline.ensureSceneProfile=()=>new Promise((ok,no)=>{confirm=ok;fail=no;});
    e.api.studyAtHome();
    room.owner=owner=e.profile.account;e.context.BoxOnline.ready=false;
    e.api.setOwner();await settle();
    const loaded=trip.onReady();
    e.ack(e.requests.at(-1),makeFarm());await settle();
    assert.equal(e.get('#farmModal')?.dataset.mode,undefined);
    e.context.BoxOnline.ready=stop!=='断线';e.profile.visitOwner=stop==='访客'?host:owner;
    if(stop==='换站')room.server=1;
    if(stop==='户主')room.owner=host;
    if(stop==='换场')e.scene('1');
    if(stop==='组队')room.teamId=3;
    if(stop==='超时')fail(Error());else confirm(e.profile);
    await loaded;await settle();
    assert.equal(e.get('#farmModal')?.dataset.mode,stop?undefined:'study',stop);
    assert.equal(posts().length,0);
  }
});

test('公民任务 1007 · 手动重开又关掉任务书后，迟到的回家资料不能代开研究所',async()=>{
  const {e,room,host,posts}=await enterForCare();let trip,owner=host;
  const {createMissionCraftHarness}=require('./helpers/mission-craft-1019-client-harness.cjs');
  const book=await createMissionCraftHarness({withCraft:false});
  e.context.BoxMissions=book.missions;
  e.context.BoxSocial={ownerForScene:()=>owner,goHome:o=>trip=o};
  e.api.studyAtHome();
  room.owner=owner=e.profile.visitOwner=e.profile.account;
  e.api.setOwner();await settle();
  const loaded=trip.onReady();
  book.missions.open('1007');assert.equal(book.missions.visible,true);
  book.missions.close();assert.equal(book.missions.visible,false);
  e.ack(e.requests.at(-1),makeFarm());await loaded;await settle();
  assert.equal(e.get('#farmModal')?.dataset.mode,undefined);assert.equal(posts().length,0);
  book.pagehide();
});

test('好友农场 · 先看消耗再浇水，访客资源与主人分开显示，回执前不扣水不加水晶',async()=>{
  const {e,click,waterButton,sunButton,posts,answer}=await enterForCare();
  assert.equal(e.get('.farm-crystals').textContent,'2');assert.equal(e.get('.farm-water').textContent,'1');
  click();assert.equal(posts().length,0);assert.ok(e.get('.farm-help-note').textContent.includes('自己的水'));
  assert.equal(sunButton().disabled,true);assert.equal(waterButton().disabled,false);
  assert.equal(e.get('.farm-remove'),null);assert.equal(e.get('.farm-boost'),null);
  const control=waterButton();control.click();control.click();
  assert.equal(posts().length,1);const req=posts()[0],{requestId}=req.options.body;
  assert.match(requestId,/^[0-9a-f-]{36}$/);
  assert.deepEqual({...req.options.body},{action:'friendWater',owner:'TEST-2',server:20,
    plot:0,cropId:'22000002',plantedAt:99000,requestId});
  assert.equal(e.get('.farm-water').textContent,'1');assert.ok(waterButton().disabled);
  req.resolve(answer(req));await settle();
  assert.equal(e.get('.farm-crystals').textContent,'3');assert.equal(e.get('.farm-water').textContent,'0');
  assert.equal(e.get('.farm-owner').textContent,'小农夫的农场');
  assert.ok(e.get('.farm-care-effect'));assert.ok(waterButton().disabled);
  assert.equal(e.get('.farm-quick-water'),null);assert.match(e.get('.farm-notice').textContent,/水晶 \+1/);
});

test('好友农场 · 断线、过期按钮和中途换主人均不能把照料带到下一家',async()=>{
  const disconnected=await enterForCare({live:false});
  assert.equal(disconnected.e.get('.farm-quick-water'),null);
  disconnected.e.get('[data-plot="0"]').click();assert.equal(disconnected.waterButton(),undefined);
  const {e,click,waterButton,posts,answer,room}=await enterForCare();
  click();const old=waterButton();
  room.server=1;old.click();assert.equal(posts().length,0);
  room.server=20;old.click();const req=posts()[0],response=answer(req);
  e.profile.visitOwner='TEST-3';e.api.setOwner('TEST-3');await settle();
  req.resolve(response);await settle();
  e.ack(e.requests.at(-1),{...makeFarm(),owner:{account:'TEST-3',name:'另一家'}},{readOnly:true});await settle();
  old.click();assert.equal(posts().length,1);
  assert.equal(e.get('.farm-owner').textContent,'另一家的农场');assert.equal(e.get('.farm-care-effect'),null);
  assert.equal(e.get('.farm-help-stock'),null);assert.equal(e.profile.visitOwner,'TEST-3');
});

test('好友农场 · 丢回执只补发同一订单，旧收据可以显示主人已经采摘的最新田地',async()=>{
  const {e,click,waterButton,posts,answer}=await enterForCare();
  click();waterButton().click();posts()[0].reject(new Error('掉线'));await settle();
  assert.equal(posts().length,2);assert.deepEqual(posts()[0].options.body,posts()[1].options.body);
  const response=answer(posts()[1]);response.replayed=true;
  response.targetFarm.plots=makeFarm().plots;response.farm.magicCrystals=response.viewerResources.magicCrystals=4;
  posts()[1].resolve(response);await settle();
  assert.equal(e.get('.farm-crystals').textContent,'4');
  assert.equal(e.get('#farmModal'),null);assert.equal(e.get('.farm-care-effect'),null);
  assert.match(e.get('.farm-notice').textContent,/核对原收据/);
});

test('好友农场 · 错位回执或数额不符不能显示成功，只读回查，不重复消费',async()=>{
  for(const alter of [r=>r.requestId='other',r=>r.friendCare.kind='sun',r=>r.friendCare.plantedAt++,
    r=>r.targetFarm.plots[0].watered=false,r=>r.friendCare.crystalsAfter++,r=>r.farm.water++,
    r=>r.profile.server=1,r=>r.friendCare.owner='TEST-4',r=>delete r.receiptId]){
    const {e,click,waterButton,posts,answer}=await enterForCare();
    click();waterButton().click();const req=posts()[0],r=answer(req);alter(r);req.resolve(r);await settle();
    assert.equal(posts().length,1);assert.equal(e.requests.at(-1).url,'/api/farm?owner=TEST-2');
    assert.equal(e.get('.farm-care-effect'),null);assert.equal(e.get('.farm-crystals').textContent,'2');
    assert.match(e.get('.farm-notice').textContent,/未核实/);
  }
});

async function careFeed(){
  const e=setup(),farm=makeFarm(),at=100000;
  const plant={cropId:'22000002',plantedAt:96000,watered:true,sunned:true,readyAt:125000};
  Object.assign(farm.plots[0],plant);
  Object.assign(e.profile,{visitOwner:'TEST-1',server:20});
  await e.load(farm);
  const event={kind:'friendWater',direction:'incoming',value:1,name:'春雨',at,cropId:plant.cropId,plantedAt:plant.plantedAt};
  async function open(events){
    label(e,'动态').click();e.requests.at(-1).resolve({serverTime:at,events});await settle();
  }
  const clicks=()=>e.document.body.querySelectorAll('.farm-activity-plant');
  const noWrite=()=>assert.ok(!e.requests.some(req=>req.options?.method==='POST'));
  return {e,event,farm,open,clicks,noWrite};
}
test('农场动态 · 只有自家收到的照料能看原株，点开时重读，成熟也不代收',async()=>{
  const {e,event,farm,open,clicks,noWrite}=await careFeed();
  const out={...event,direction:'outgoing',name:'小叶',value:2};delete out.plantedAt;
  await open([event,{...event,kind:'friendSun'},out,{...out,kind:'friendSun'}]);
  const list=e.get('.farm-activity-list').textContent;
  assert.match(list,/春雨给我的第 1 盆草莓浇了水/);
  assert.match(list,/春雨给我的第 1 盆草莓播撒了阳光/);
  assert.match(list,/我给小叶的第 2 盆草莓浇了水/);
  assert.equal(clicks().length,2);
  const see=clicks()[1],n=e.requests.length;see.click();see.click();await settle();
  assert.equal(e.requests.length,n+1);assert.equal(e.requests.at(-1).url,'/api/farm');
  assert.equal(e.get('#farmModal').dataset.mode,'activity');
  const ripe=structuredClone(farm);Object.assign(ripe.plots[0],{ready:true,stage:2});
  e.ack(e.requests.at(-1),ripe);await settle();
  assert.equal(e.get('#farmModal').dataset.mode,'plant');assert.equal(e.get('#farmModal').dataset.plot,'0');
  assert.ok(label(e,'收获草莓'));assert.equal(e.get('.farm-activity-list'),null);
  noWrite();
});
test('农场动态 · 重种同种作物、实际未浇水或空盆均不代开，关闭和网络失败可保留原页面',async()=>{
  for(const change of [{plantedAt:97000},{cropId:null},{watered:false},{unlocked:false}]){
    const {e,event,farm,open,clicks,noWrite}=await careFeed();
    await open([event,{...event,kind:'friendSun'},{...event,value:2}]);const button=clicks()[0];button.click();await settle();
    e.requests.at(-1).reject(new Error('离线'));await settle();
    assert.equal(button.textContent,'再试一次');assert.equal(button.disabled,false);
    button.click();await settle();const fresh=structuredClone(farm);Object.assign(fresh.plots[0],change);
    e.ack(e.requests.at(-1),fresh);await settle();
    assert.equal(e.get('#farmModal').dataset.mode,'activity');
    assert.equal(button.textContent,change.watered===false?'暂未核实':'原株已不在');assert.equal(button.disabled,true);
    assert.equal(clicks()[1].textContent,change.watered===false?'看这盆':'原株已不在');
    assert.equal(clicks()[2].textContent,'看这盆');
    noWrite();
  }
  const {e,event,farm,open,clicks,noWrite}=await careFeed();
  await open([event]);const old=clicks()[0];old.click();await settle();const pending=e.requests.at(-1);
  e.get('.farm-close').click();await open([{...event,name:'新一页'}]);
  e.ack(pending,farm);await settle();old.click();
  assert.equal(e.get('#farmModal').dataset.mode,'activity');assert.match(e.get('.farm-activity-list').textContent,/新一页/);
  noWrite();
});
test('农场动态 · 照料缺少盆号、品种、原株或来客时不生成操作',async()=>{
  for(const bad of [{value:0},{value:13},{value:1.5},{cropId:'未知'},{plantedAt:undefined},{name:null},{direction:'growth'}]){
    const {e,event,open,clicks,noWrite}=await careFeed();
    await open([{...event,...bad}]);assert.equal(clicks().length,0);
    assert.match(e.get('.farm-activity-list').textContent,/暂时读不到/);
    noWrite();
  }
});

test('农场动态 · 打开前的旧轮询不能把已经换掉的作物带到详情页',async()=>{
  const {e,event,farm,open,clicks,noWrite}=await careFeed();
  await open([event]);e.tick(5000);await settle();
  const poll=e.requests.at(-1);assert.equal(poll.url,'/api/farm');
  clicks()[0].click();await settle();assert.equal(e.requests.at(-1),poll);
  e.ack(poll,farm);await settle();
  const confirm=e.requests.at(-1);assert.notEqual(confirm,poll);assert.equal(confirm.url,'/api/farm');
  assert.equal(e.get('#farmModal').dataset.mode,'activity');
  const fresh=structuredClone(farm);fresh.plots[0].plantedAt+=1;
  e.ack(confirm,fresh);await settle();
  assert.equal(clicks()[0].textContent,'原株已不在');noWrite();
});

async function seedCenterField(phase='idle'){
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  const {centerView}=await import('../server/farm-seed-center.mjs');
  const {starView}=await import('../server/farm-star-study.mjs');
  const {randomUUID}=require('node:crypto');
  const e=setup({catalog:lifeCatalog()}),start=2000000,id=randomUUID();
  Object.assign(e.profile,{server:20,visitOwner:'TEST-1'});
  const first={id:randomUUID(),startedAt:10,readyAt:1800010,exchanged:0};
  const field=(step=phase,n=0)=>{
    const data=step==='locked'?{}:{starStudy:first};
    const started=['research','ready'].includes(step);
    if(started)data.seedResearch={'study-pudding':{id,version:1,startedAt:start,readyAt:start+45000,exchanged:n}};
    const time=step==='ready'?start+45000:start;
    return {...makeFarm(),level:8,produce:{22000002:started?1:2},seeds:{22000033:n},magicCrystals:started?8:9,
      starStudy:starView(data,time),seedCenter:centerView(data,time),pollen:{stock:{white:2,red:2-n},flights:[],releasesLeft:4},butterflies:[]};
  };
  const open=()=>{e.api.showStudy();label(e,'种子培育中心').click();};
  const posts=()=>e.requests.filter(req=>req.options?.method==='POST');
  const send=()=>{
    const exchange=phase==='ready';
    label(e,exchange?'用花粉换果冻布丁种子':'研发果冻布丁').click();
    label(e,exchange?'确认兑换果冻布丁种子':'确认研发果冻布丁').click();
  };
  function ack(req,exchange=false){
    const body=req.options.body,p=field().seedCenter.cards[0],profile={...e.profile,coins:2866};
    const centerReceipt={action:body.action,recipeId:p.recipeId,server:20,requestId:body.requestId,
      quoteHash:p.quoteHash,version:1,id,level:exchange?3:2,...(exchange?
        {round:0,pollen:p.pollen,pollenCost:1,remaining:1,seedId:p.seedId,seeds:1,total:1}:
        {produce:1,produceId:p.produceId,crystals:1,coins:134,left:1,balance:2866,magic:8,startedAt:start,readyAt:start+45000})};
    return {farm:exchange?field('ready',1):field('research'),profile,centerReceipt,serverTime:start+(exchange?45000:0),
      requestId:body.requestId,replayed:false,receiptId:exchange?randomUUID():id};
  }
  await e.load(field());open();
  return {e,open,posts,field,send,ack,id,start};
}

async function iceField(t,{level=1,complete=false,edit=()=>{},coins=3000,observePollen}={}){
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  const {centerView,createSeedCenter}=await import('../server/farm-seed-center.mjs');
  const {starView}=await import('../server/farm-star-study.mjs');
  const {randomUUID}=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('CREATE TABLE farm_receipts(id TEXT PRIMARY KEY,actor TEXT,owner TEXT,action TEXT,crystals INTEGER,detail TEXT,at INTEGER)');
  const catalog=lifeCatalog(),e=setup({catalog,observePollen}),study=createSeedCenter({db});
  Object.assign(e.profile,{server:20,visitOwner:'TEST-1',coins});
  const profile={...e.profile},data={produce:{22000002:1},seeds:{},magicCrystals:2,pollen:{white:2,red:1}};
  let time=2000000000;
  if(complete){
    let at=1000;
    data.starStudy={id:randomUUID(),startedAt:at,readyAt:at+=1800000,exchanged:1};
    data.seedResearch=Object.fromEntries(centerView(data,time).cards.map(p=>[p.recipeId,
      {id:randomUUID(),version:1,startedAt:at,readyAt:at+=p.durationMs,exchanged:2}]));
  }
  const snapshot=()=>({...makeFarm(),level,produce:{...data.produce},seeds:{...data.seeds},magicCrystals:data.magicCrystals,
    starStudy:starView(data,time),seedCenter:centerView(data,time),butterflies:[],
    pollen:{stock:{...data.pollen},flights:[],releasesLeft:4}});
  const result=req=>({...study(profile,data,req.options.body,time,randomUUID()),farm:snapshot(),profile:{...profile},serverTime:time});
  const posts=()=>e.requests.filter(q=>q.options?.method==='POST');
  const click=s=>label(e,s).click();
  const farm=snapshot();edit(farm,catalog);await e.load(farm);
  e.api.showStudy();click('种子培育中心');
  async function wait(){
    time+=45000;e.tick(45000);await settle();
    const q=e.requests.at(-1);assert.equal(q.url,'/api/farm');
    e.ack(q,snapshot(),{serverTime:time});await settle();
  }
  return {e,click,posts,result,snapshot,wait,data};
}

test('冰淇淋球 · 中心一级与七级都能研发，计时只读，丢单重查后看库存和播种',async t=>{
  for(const complete of [false,true]){
    const {e,click,posts,result,wait,snapshot,data}=await iceField(t,{complete,level:complete?9:1});
    const initial=snapshot().seedCenter;
    assert.equal(e.get('.farm-center-rail').children.length,6);
    assert.equal(label(e,'选择果冻布丁配方').disabled,!complete);
    assert.match(e.get('.farm-center-level').textContent,/常规已研发/);
    if(complete)assert.match(e.get('.farm-center-notice').textContent,/六款常规配方/);
    const tile=label(e,'选择冰淇淋球配方');
    assert.match(tile.querySelector('.farm-seed-picture').style.backgroundImage,/extra-22000049\.svg/);
    tile.click();
    assert.equal(label(e,'选择冰淇淋球配方').getAttribute('aria-pressed'),'true');
    assert.match(e.get('.farm-center-steps').textContent,/草莓 × 1、水晶 × 1、170 盒币.*白色花粉换 1 颗冰淇淋球种子.*农场 9 级/);
    assert.match(e.get('.farm-center-tip').textContent,/本机设定.*跑跑车库.*我的赛车.*冰淇淋赛车/);
    click('研发冰淇淋球');
    const stale=label(e,'确认研发冰淇淋球');click('取消本次培育');stale.click();
    click('研发冰淇淋球');const switched=label(e,'确认研发冰淇淋球');
    click('选择满天星配方');switched.click();assert.equal(posts().length,0);
    click('选择冰淇淋球配方');click('研发冰淇淋球');
    assert.match(e.get('.farm-center-notice').textContent,/确认扣除草莓 × 1、水晶 × 1、170 盒币/);
    const ok=label(e,'确认研发冰淇淋球');ok.click();ok.click();assert.equal(posts().length,1);
    const req=posts()[0],b=req.options.body;
    assert.deepEqual({...b},{action:'startSeedStudy',recipeId:'study-scoop',requestId:b.requestId,server:20,
      studyVersion:1,confirmed:true,quoteHash:initial.scoop.quoteHash});
    assert.equal(e.profile.coins,3000);
    const paid=result(req);assert.equal(paid.centerReceipt.level,complete?7:1);
    req.resolve(paid);await settle();
    assert.equal(e.profile.coins,2830);assert.ok(e.get('.farm-center-timer'));
    assert.doesNotMatch(e.get('.farm-center-notice').textContent,/升级/);
    assert.equal(label(e,'用花粉换冰淇淋球种子'),undefined);
    if(!complete)click('选择满天星配方');
    await wait();
    assert.match(label(e,'选择冰淇淋球配方').textContent,/可换种子/);
    if(!complete)click('选择冰淇淋球配方');
    assert.equal(posts().length,1);assert.deepEqual(snapshot().seedCenter.cards,initial.cards);
    assert.equal(snapshot().seedCenter.level,initial.level);
    click('用花粉换冰淇淋球种子');
    const no=label(e,'确认兑换冰淇淋球种子');click('取消本次培育');no.click();assert.equal(posts().length,1);
    click('用花粉换冰淇淋球种子');click('确认兑换冰淇淋球种子');
    const pay=posts()[1];assert.equal(pay.options.body.round,0);assert.equal(pay.options.body.studyId,paid.centerReceipt.id);
    result(pay);pay.reject(Error('断线'));await settle();
    const retry=posts()[2];assert.deepEqual(retry.options.body,pay.options.body);
    const check=result(retry);assert.equal(check.replayed,true);retry.resolve(check);await settle();
    assert.match(e.get('.farm-center-notice').textContent,/核对原收据/);
    assert.match(e.get('.farm-center-steps').textContent,/已兑换 1 次.*现有 1 份白色花粉.*1 颗种子/);
    assert.equal(data.pollen.white,1);assert.equal(data.seeds[22000049],1);
    click('用花粉换冰淇淋球种子');click('确认兑换冰淇淋球种子');
    const again=posts()[3];assert.equal(again.options.body.round,1);again.resolve(result(again));await settle();
    assert.match(e.get('.farm-center-notice').textContent,/冰淇淋球种子 × 1 已放入仓库/);
    assert.equal(label(e,'用花粉换冰淇淋球种子').disabled,true);
    click(complete?'去仓库播种冰淇淋球':'查看冰淇淋球种子');
    const slot=e.get('[data-crop="22000049"]');assert.ok(slot);assert.match(slot.textContent,/冰淇淋球种子.*2/);
    slot.click();
    if(!complete){assert.ok(e.get('.farm-seed-lock'));assert.equal(e.get('.farm-carried-seed'),null);continue;}
    assert.equal(e.get('.farm-carried-seed').dataset.seed,'22000049');
    e.get('[data-plot="0"]').click();
    const sow=posts()[4];assert.deepEqual({...sow.options.body},{action:'sow',cropId:'22000049',plot:0});
    const crop=(await import('../server/life-catalog.mjs')).lifeCatalog().crops.find(c=>c.id==='22000049');
    const field=snapshot(),plantedAt=paid.serverTime+45000,readyAt=plantedAt+crop.growthMs;
    field.seeds[crop.id]=1;
    Object.assign(field.plots[0],{cropId:crop.id,seedId:crop.id,plantedAt,readyAt,ready:false,growthRules:{yield:crop.yield,xp:crop.xp}});
    e.ack(sow,field,{serverTime:plantedAt});await settle();
    e.api.refresh();await settle();
    const mature=structuredClone(field);Object.assign(mature.plots[0],{ready:true,stage:2});
    e.ack(e.requests.at(-1),mature,{serverTime:readyAt});await settle();
    e.get('[data-plot="0"]').click();click('收获冰淇淋球');
    const harvest=posts()[5];
    assert.equal(harvest.options.body.action,'harvest');assert.equal(harvest.options.body.cropId,crop.id);
    const stored=snapshot();stored.seeds[crop.id]=1;stored.produce[crop.id]=crop.yield;
    e.ack(harvest,stored,{serverTime:readyAt,receiptId:'scoop-picked',harvest:{cropId:crop.id,seedId:crop.id,
      quantity:crop.yield,xp:crop.xp}});await settle();
    assert.equal(posts().length,6);assert.equal(e.requests.at(-1),harvest);
    e.api.showDrawer('produce');assert.ok(e.get('[data-crop="22000049"]'));
  }
});

test('冰淇淋球 · 旧缓存与异样配方仍可看常规六项，缺料、满仓及错误回执不误发',async t=>{
  for(const edit of [f=>delete f.seedCenter.scoop,f=>f.seedCenter.scoop.pollen='red',
    f=>f.seedCenter.scoop.seedId='22000048',f=>f.seedCenter.scoop.coins=0]){
    const {e,posts}=await iceField(t,{edit});
    assert.equal(label(e,'选择冰淇淋球配方'),undefined);assert.equal(e.get('.farm-center-rail').children.length,6);
    assert.ok(label(e,'查看满天星培育'));assert.equal(posts().length,0);
  }
  for(const cfg of [{edit:f=>f.produce={}},{edit:f=>f.magicCrystals=0},{coins:169}]){
    const {e,click,posts}=await iceField(t,cfg);click('选择冰淇淋球配方');
    const b=label(e,'研发冰淇淋球');assert.equal(b.disabled,true);b.click();assert.equal(posts().length,0);
  }
  for(const alter of [r=>r.farm.seedCenter.level++,r=>r.centerReceipt.coins=0,r=>r.centerReceipt.recipeId='study-pudding',
    r=>r.farm.seedCenter.scoop.startedAt++,r=>r.farm.seedCenter.scoop.seedId='22000048']){
    const {e,click,posts,result}=await iceField(t);
    click('选择冰淇淋球配方');click('研发冰淇淋球');click('确认研发冰淇淋球');
    const q=posts()[0],ack=result(q);alter(ack);q.resolve(ack);await settle();
    assert.equal(e.profile.coins,3000);assert.equal(e.requests.at(-1).url,'/api/farm');assert.equal(posts().length,1);
  }
  const {e,click,posts,wait,data,result}=await iceField(t);
  click('选择冰淇淋球配方');click('研发冰淇淋球');click('确认研发冰淇淋球');
  const q=posts()[0];q.resolve(result(q));await settle();
  data.seeds[22000049]=(await import('../server/life-catalog.mjs')).LIFE_RULES.maxCropInventory;
  await wait();const trade=label(e,'用花粉换冰淇淋球种子');
  assert.equal(trade.disabled,true);assert.match(trade.textContent,/种子已满/);
  click('去采白色花粉');assert.equal(e.requests.at(-1).url,'/api/friends');assert.equal(posts().length,1);
});

test('冰淇淋球 · 兑换回执串种子、错花粉、错轮数或错中心等级时只读回查',async t=>{
  for(const alter of [r=>r.centerReceipt.seedId='22000048',r=>r.centerReceipt.pollen='red',
    r=>r.centerReceipt.round++,r=>r.centerReceipt.level++,r=>r.farm.seedCenter.scoop.exchanged++,
    r=>r.farm.pollen.stock.white++,r=>r.farm.seeds[22000049]++]){
    const {e,click,posts,wait,result}=await iceField(t);
    click('选择冰淇淋球配方');click('研发冰淇淋球');click('确认研发冰淇淋球');
    const q=posts()[0];q.resolve(result(q));await settle();await wait();
    click('用花粉换冰淇淋球种子');click('确认兑换冰淇淋球种子');
    const claim=posts()[1],r=result(claim);alter(r);claim.resolve(r);await settle();
    assert.equal(e.requests.at(-1).url,'/api/farm');assert.equal(posts().length,2);
    assert.equal(label(e,'查看冰淇淋球种子'),undefined);
    assert.doesNotMatch(e.get('.farm-center-notice').textContent,/已放入仓库/);
  }
});

test('冰淇淋球 · 市场第二页另列雪花种子，五级前锁定，十二格和更多种子沿用旧货架与价格',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),catalog=lifeCatalog();
  const snow=catalog.crops.find(c=>c.id==='22000048');
  for(const level of [4,5]){
    const e=setup({catalog}),farm={...makeFarm(),level};await e.load(farm);e.api.showMarket();
    assert.equal(e.get('.farm-market-snow'),null);
    label(e,'下一页市场').click();
    assert.equal(e.get('.farm-market-grid').children.length,12);
    const quick=label(e,'购买雪花种子');assert.ok(quick);
    assert.match(quick.querySelector('.farm-seed-picture').style.backgroundImage,/extra-22000048\.svg/);
    assert.equal(quick.disabled,level<5);assert.match(quick.textContent,level<5?/5 级可购/:new RegExp(snow.seedPrice+' 盒币'));
    label(e,'更多种子').click();
    assert.equal(e.get('.farm-market-snow'),null);
    assert.ok(label(e,'购买雪花种子'));label(e,'下一页市场').click();assert.ok(label(e,'购买冰淇淋球种子'));
    quick.click();assert.equal(e.get('.farm-purchase-input'),null);assert.equal(e.requests.length,2);
    label(e,'返回农贸市场').click();label(e,'下一页市场').click();label(e,'购买雪花种子').click();
    if(level<5){assert.equal(e.get('.farm-purchase-input'),null);continue;}
    assert.equal(e.requests.length,2);
    label(e,'确认购买雪花种子').click();
    assert.deepEqual({...e.requests[2].options.body},{action:'buy',cropId:'22000048',quantity:1});
    e.ack(e.requests[2],{...farm,seeds:{22000048:1}},{purchase:{cropId:'22000048',quantity:1,cost:snow.seedPrice},
      profile:{...e.profile,coins:3000-snow.seedPrice}});await settle();
    assert.equal(e.profile.coins,3000-snow.seedPrice);
  }
});

test('培育中心 · 首研与灰色配方、取消和二次确认，研究到时只做回查',async()=>{
  const locked=await seedCenterField('locked');
  assert.equal(label(locked.e,'选择果冻布丁配方').disabled,true);
  assert.ok(label(locked.e,'查看满天星培育'));assert.equal(locked.posts().length,0);
  const {e,posts,field,ack,start}=await seedCenterField();
  assert.match(e.get('.farm-center-level').textContent,/中心等级 2.*已研发 1/);
  assert.equal(label(e,'选择月半弯配方').disabled,true);
  assert.match(e.get('.farm-center-steps').textContent,/草莓 × 1、水晶 × 1、134 盒币/);
  label(e,'研发果冻布丁').click();const stale=label(e,'确认研发果冻布丁');
  label(e,'取消本次培育').click();stale.click();assert.equal(posts().length,0);
  label(e,'研发果冻布丁').click();const ok=label(e,'确认研发果冻布丁');ok.click();ok.click();
  assert.equal(posts().length,1);
  const req=posts()[0],body=req.options.body;
  assert.deepEqual({...body},{action:'startSeedStudy',recipeId:'study-pudding',requestId:body.requestId,
    server:20,studyVersion:1,confirmed:true,quoteHash:field().seedCenter.cards[0].quoteHash});
  assert.equal(e.profile.coins,3000);
  req.resolve(ack(req));await settle();
  assert.equal(e.profile.coins,2866);assert.ok(e.get('.farm-center-timer'));
  assert.equal(label(e,'选择月半弯配方').disabled,true);
  e.tick(45000);await settle();
  assert.equal(e.requests.at(-1).url,'/api/farm');assert.equal(label(e,'用花粉换果冻布丁种子'),undefined);
  e.ack(e.requests.at(-1),field('ready'),{serverTime:start+45000});await settle();
  assert.equal(label(e,'选择月半弯配方').disabled,false);
  assert.equal(label(e,'用花粉换果冻布丁种子').disabled,false);assert.equal(posts().length,1);
  assert.match(e.get('.farm-center-notice').textContent,/月半弯/);
});

test('培育中心 · 用同一请求核对丢失的兑换，回执后才更新花粉和种子',async()=>{
  const {e,posts,send,ack,id}=await seedCenterField('ready');
  label(e,'选择果冻布丁配方').click();send();
  const first=posts()[0],body=first.options.body;
  assert.equal(body.round,0);assert.equal(body.studyId,id);assert.equal(body.action,'exchangeStudiedSeeds');
  assert.equal(label(e,'去仓库播种果冻布丁'),undefined);
  first.reject(new Error('断线'));await settle();
  assert.equal(posts().length,2);const second=posts()[1];
  assert.deepEqual(second.options.body,body);
  const reread=ack(second,true);reread.replayed=true;second.resolve(reread);await settle();
  assert.match(e.get('.farm-center-notice').textContent,/核对原收据/);
  assert.match(e.get('.farm-center-steps').textContent,/已兑换 1 次.*现有 1 份红色花粉.*1 颗种子/);
  assert.ok(label(e,'去仓库播种果冻布丁'));assert.equal(posts().length,2);
});

test('培育中心 · 回执的作物、费用、站台、兑换数量或库存错位时只读核对',async()=>{
  for(const exchange of [false,true]){
    const changes=exchange?[r=>r.centerReceipt.seeds=6,r=>r.centerReceipt.round=2,r=>r.farm.seeds[22000033]=3,
      r=>r.centerReceipt.pollen='white',r=>r.farm.pollen.stock.red=9]:
      [r=>r.centerReceipt.produceId='22000016',r=>r.centerReceipt.coins=0,r=>r.centerReceipt.readyAt++,
        r=>r.farm.magicCrystals=9,r=>r.profile.coins=3000,r=>r.profile.server=1,r=>r.centerReceipt.level=7];
    for(const alter of changes){
      const {e,send,posts,ack}=await seedCenterField(exchange?'ready':'idle');
      if(exchange)label(e,'选择果冻布丁配方').click();
      send();const req=posts()[0],r=ack(req,exchange);alter(r);req.resolve(r);await settle();
      assert.equal(posts().length,1);assert.equal(e.requests.at(-1).url,'/api/farm');
      assert.equal(e.profile.coins,3000);assert.match(e.get('.farm-notice').textContent,/培育中心回执未核实/);
      assert.equal(label(e,'去仓库播种果冻布丁'),undefined);
    }
  }
});

async function openYam(options={}){
  const yam={owner:'TEST-2',server:20,actor:'TEST-1',present:true,round:0,until:600000,end:14400000,stones:1,
    limit:99,quoteHash:'a'.repeat(64),stock:{white:2,red:0,purple:0,three:0,five:1,seven:0},...options};
  const state=await enterForCare({yam}),{e,bag,field}=state;
  const respond=req=>{
    const {action,confirmed,requestId,...body}=req.options.body;
    const stock={...yam.stock,white:1};
    return {profile:{...e.profile,inventory:{items:[['日光石','12151',3],['日光石','12151',3]]}},
      receiptId:'receipt',requestId,replayed:false,serverTime:100002,
      yamExchange:{...body,actor:'TEST-1',before:2,after:1,itemId:'12151',stonesBefore:1,stonesAfter:2},
      targetFarm:field,farm:{...makeFarm(),pollen:{stock}},
      viewerResources:{...bag,yam:{...yam,stock,stones:2,quoteHash:'b'.repeat(64)}}};
  };
  return {...state,respond,pick:text=>label(e,text).click()};
}

test('地瓜 · 只列访客花粉，五色可取消，白粉单确认和断线重试使用同一收据',async()=>{
  const {e,respond,pick,posts}=await openYam();
  pick('迷路的地瓜');assert.ok(label(e,'七色花粉').disabled);
  pick('五色花粉');assert.ok(label(e,'＋').disabled);pick('换 1 颗日光石');
  assert.match(e.get('.farm-yam-review').textContent,/五色花粉/);
  pick('再想想');pick('白色花粉');pick('最多');pick('换 2 颗日光石');
  assert.match(e.get('.farm-yam-left').textContent,/2 → 0/);pick('再想想');pick('−');
  pick('换 1 颗日光石');assert.equal(posts().length,0);
  const btn=label(e,'确认兑换');btn.click();btn.click();
  assert.equal(posts().length,1);const req=posts()[0],body=req.options.body;
  assert.deepEqual({...body},{action:'yamStone',kind:'white',quantity:1,confirmed:true,owner:'TEST-2',
    server:20,round:0,quoteHash:'a'.repeat(64),requestId:body.requestId});
  assert.match(body.requestId,/^[a-f0-9-]{36}$/);
  req.reject(new Error('断线'));await settle();assert.equal(posts().length,2);
  assert.deepEqual(posts()[1].options.body,body);
  posts()[1].resolve({...respond(req),replayed:true});await settle();
  assert.match(e.get('.farm-yam-received').textContent,/核对原收据.*日光石 \+1/);
  pick('继续兑换');assert.match(e.get('.farm-yam-head').textContent,/日光石 2 颗/);
});

test('地瓜 · 空库存与错过相遇只提示，切场景和过期时作废确认按钮',async()=>{
  for(const state of [{present:false},{limit:0},{stock:{white:0,red:0,purple:0,three:0,five:0,seven:0}}]){
    const {pick,e,posts}=await openYam(state);pick('迷路的地瓜');
    assert.ok(!label(e,'换 1 颗日光石'));assert.ok(!posts().length);
  }
  for(const cause of ['expired','room','owner']){
    const {pick,e,posts,room}=await openYam();
    pick('迷路的地瓜');pick('换 1 颗日光石');const old=label(e,'确认兑换');
    if(cause==='expired')e.tick(500000);
    if(cause==='room')room.server=1;
    if(cause==='owner')e.api.setOwner('TEST-3');
    old.click();assert.equal(posts().length,0);
  }
});

test('地瓜 · 回执换色、少入背包或当前花粉数量不符时不报成功',async()=>{
  for(const change of [r=>r.yamExchange.kind='red',r=>r.profile.inventory.items.pop(),r=>r.farm.pollen.stock.white=2,r=>r.yamExchange.after=0,r=>r.requestId='old']){
    const {e,pick,respond,posts}=await openYam();
    pick('迷路的地瓜');pick('换 1 颗日光石');pick('确认兑换');
    const result=respond(posts()[0]);change(result);posts()[0].resolve(result);await settle();
    assert.ok(!e.get('.farm-yam-received'));assert.match(e.requests.at(-1).url,/farm\?owner=TEST-2/);
  }
});

async function greenGarden(data={}){
 const {lifeCatalog}=await import('../server/life-catalog.mjs');
 const e=setup({catalog:structuredClone(lifeCatalog())});
 const at=Date.parse('2013-06-21T10:09:08+08:00'),hatId='10368',name='绿色精灵帽',cropId='22000043';
 const green={hatId,name,cropId,leaves:3,active:true,redeemed:null,owned:false,inferred:true,need:3,...data};
 const field={...makeFarm(),green,level:9,xp:517};
 Object.assign(e.profile,{server:7,visitOwner:'TEST-1',inventory:{caps:[]}});
 await e.load(field);
 return {e,at,field,green,cropId,name,hatId};
}

test('绿色小能手 · 刷新后原入口仍可用，取消、双击、坏收据和重查不会代为戴帽',async()=>{
 const {e,at,field,green,cropId,name,hatId}=await greenGarden();
 const entry=label(e,'绿色小能手');
 const read=e.api.refresh();await settle();
 e.ack(e.requests[2],structuredClone(field),{serverTime:at});await read;
 entry.click();label(e,'兑换盒帽').click();
 const stale=label(e,'确定兑换');label(e,'再想想').click();stale.click();
 assert.equal(e.requests.length,3);
 label(e,'兑换盒帽').click();const yes=label(e,'确定兑换');yes.click();yes.click();
 assert.equal(e.requests.length,4);
 const b=e.requests[3].options.body,requestId=b.requestId;
 assert.deepEqual({...b},{action:'greenHat',server:7,cropId,quantity:3,requestId,confirmed:true});
 const profile={...e.profile,inventory:{caps:[[hatId,name,0,'Infinity']]},outfit:{hat:'default'}};
 const after={...field,green:{...green,leaves:0,redeemed:at,owned:true}};
 const greenHat={server:7,cropId,hatId,name,before:3,after:0,at,requestId};
 const reply={profile,serverTime:at,greenHat,receiptId:'leaf-3',requestId,replayed:false};
 e.ack(e.requests[3],after,{...reply,greenHat:{...greenHat,before:1}});await settle();
 assert.equal(e.requests[4].url,'/api/farm');assert.deepEqual(e.profile.inventory.caps,[]);
 e.ack(e.requests[4],after,{profile,serverTime:at+10});await settle();
 label(e,'核对原收据').click();assert.deepEqual({...e.requests[5].options.body},{...b});
 e.ack(e.requests[5],after,{...reply,replayed:true,serverTime:at+13});await settle();
 assert.equal(label(e,'核对原收据'),undefined);
 assert.equal(label(e,'兑换盒帽'),undefined);
 assert.equal(label(e,'去背包试戴').disabled,false);assert.equal(e.profile.outfit.hat,'default');
 const calls=[];
 e.context.BoxGame={handbookAction:s=>{calls.push(s);return true;}};
 e.context.BoxInventory={locateHat:ids=>calls.push(...ids)};
 label(e,'去背包试戴').click();await settle();
 assert.deepEqual(calls,['inventory','10368']);assert.equal(e.requests.length,6);
});

test('绿色小能手 · 叶子不足时只指向普通市场或自己的仓库，过期后保留集叶卡',async()=>{
 const {e}=await greenGarden({leaves:1,active:false});
 label(e,'绿色小能手').click();
 assert.equal(label(e,'兑换盒帽').disabled,true);
 assert.match(e.get('.green-prompt').textContent,/留到下一次/);
 label(e,'去市场看看').click();
 assert.ok(label(e,'购买七彩小丑种子'));
 assert.equal(e.requests.length,2);
 for(const data of [{leaves:0,active:false},{leaves:4},{leaves:-1},{need:1},{hatId:'10237'},
     {owned:true,redeemed:10},{cropId:'22000001'},{inferred:false}]){
  const {e}=await greenGarden(data);assert.equal(label(e,'绿色小能手'),undefined);
 }
});
async function helpTap({water=1,collected=0,claimed=false,live=true}={}){
  const saving={owner:'TEST-2',claimed,collected,limit:20,capacity:99};
  const {e,room,field,host,posts,bag}=await enterForCare({water,live,saving});
  const answer=(req,replayed=false)=>{
    const quantity=claimed||collected>=20?0:1;
    const tap={leaking:false,totalClosed:1},targetFarm={...field,tap},after=water+quantity;
    const viewerResources={...bag,water:after,magicCrystals:3,
      waterSaving:{...saving,claimed:claimed||!!quantity,collected:collected+quantity}};
    return {requestId:req.options.body.requestId,receiptId:'saved-water-1',owner:host,replayed,serverTime:100001,
      tap,targetFarm,viewerResources,farm:{...makeFarm(),water:after,magicCrystals:3},profile:{...e.profile},
      savedDrop:{server:20,round:0,reason:claimed?'claimed':quantity?'first':'limit',quantity,before:water,
        after,collected:collected+quantity,limit:20},message:quantity?'帮好友节水，水 +1，魔法水晶 +1':'关好了水龙头，魔法水晶 +1'};
  };
  return {e,room,host,answer,posts,tap:()=>e.get('.farm-faucet')};
}
test('访友节水 · 核对回执才给自己加水，元件更新后不能再点上次的水龙头',async()=>{
  const {e,tap,answer,posts}=await helpTap();
  const old=tap();assert.match(e.get('.farm-tap-sign').children[0].textContent,/得水/);
  old.click();assert.equal(posts().length,1);
  const req=posts()[0],b=req.options.body;
  assert.deepEqual({...b},{action:'closeWater',owner:'TEST-2',round:0,server:20,requestId:b.requestId});
  assert.ok(b.requestId);assert.equal(e.get('.farm-water').textContent,'1');
  req.resolve(answer(req));await settle();
  assert.equal(e.get('.farm-water').textContent,'2');assert.equal(e.get('.farm-crystals').textContent,'3');
  assert.equal(tap().disabled,true);assert.match(e.get('.farm-tap-sign').children[0].textContent,/已领过/);
  old.click();assert.equal(posts().length,1);
});
test('访友节水 · 满水保留机会，领过和满 20 家还可以帮忙关水得水晶',async()=>{
  const full=await helpTap({water:99});
  full.tap().click();assert.equal(full.posts().length,0);assert.match(full.e.get('.farm-notice').textContent,/水已满/);
  full.e.api.setOwner('TEST-2');
  assert.match(full.e.get('.farm-notice').textContent,/水已满/);
  full.e.api.setOwner('TEST-3');
  assert.equal(full.e.get('.farm-notice'),null);
  for(const opt of [{claimed:true,collected:1},{collected:20}]){
    const {e,tap,answer,posts}=await helpTap({water:99,...opt});
    assert.match(e.get('.farm-tap-sign').children[0].textContent,/已领过|已集满/);
    tap().click();const req=posts()[0];req.resolve(answer(req));await settle();
    assert.equal(e.get('.farm-water').textContent,'99');assert.equal(e.get('.farm-crystals').textContent,'3');
  }
});
test('访友节水 · 中断复用原编号，核对旧单时显示当前水量，不替已经再漏的龙头关水',async()=>{
  const {e,tap,posts,answer}=await helpTap();
  tap().click();posts()[0].reject(new Error('掉线'));await settle();
  assert.equal(posts().length,2);assert.deepEqual(posts()[1].options.body,posts()[0].options.body);
  const response=answer(posts()[1],true);response.viewerResources.water=response.farm.water=0;
  response.targetFarm.tap={leaking:true,totalClosed:1};
  posts()[1].resolve(response);await settle();
  assert.equal(tap().disabled,false);assert.equal(e.get('.farm-water').textContent,'0');
  assert.match(e.get('.farm-notice').textContent,/核对原单/);assert.equal(posts().length,2);
});
test('访友节水 · 错站、错数量、错主人不能显示成功，掉线或换房间后不能提交',async()=>{
  for(const edit of [r=>r.savedDrop.server++,r=>r.savedDrop.quantity++,r=>r.viewerResources.waterSaving.owner='TEST-4',
    r=>r.requestId+='b',r=>r.viewerResources.water++,r=>r.targetFarm.tap={leaking:true,totalClosed:0}]){
    const {e,tap,posts,answer}=await helpTap();tap().click();const req=posts()[0],r=answer(req);edit(r);req.resolve(r);await settle();
    assert.equal(posts().length,1);assert.equal(e.requests.at(-1).url,'/api/farm?owner=TEST-2');
    assert.equal(e.get('.farm-water').textContent,'1');assert.match(e.get('.farm-notice').textContent,/未核实/);
  }
  const x=await helpTap();x.room.owner='TEST-3';x.tap().click();assert.equal(x.posts().length,0);
  const y=await helpTap({live:false});y.tap().click();assert.equal(y.posts().length,0);
});
async function meetSun({sun=1,ready=true}={}){
  const drop={id:'2bb45c90-a4bb-4670-b875-8d3dd764875a',x:682,y:435,expiresAt:220000};
  const {e,host,room,bag,posts,field}=await enterForCare({sun,live:ready,visitorDrop:drop});
  const moves=[],acks=[];
  e.context.BoxGame={moveTo(x,y,instant,options){moves.push({x,y,instant,...options});},cancelMove(){}};
  e.context.BoxOnline.flushMovement=options=>new Promise(resolve=>acks.push({resolve,wait:options?.wait}));
  const answer=(replayed=false)=>({targetFarm:structuredClone(field),farm:{...makeFarm(),sun:sun+1},
    viewerResources:{...bag,sun:sun+1,visitSun:{owner:host,server:20,drops:[]}},
    profile:{...e.profile},receiptId:'friend-sun-1',sunPickup:{id:drop.id,quantity:1,owner:host,server:20,createdAt:100008},
    replayed,serverTime:100008,message:replayed?'这份已领过':'在好友农场拾取了 1 点阳光'});
  const control=()=>e.get('.farm-sun-drop');
  const reach=async()=>{control().click();const p=moves[0].onArrival();acks[0].resolve(true);await settle();return {p};};
  return {e,host,room,posts,drop,moves,acks,control,reach,answer};
}

test('访友阳光 · 只画自己的球，走到再等位置回执，确认后加在自己名下',async()=>{
  const {e,control,posts,moves,acks,drop,answer}=await meetSun();
  assert.equal(control().dataset.dropId,drop.id);
  control().click();assert.equal(moves.length,1);
  const m=moves[0];assert.deepEqual([m.x,m.y,m.instant],[657,370,false]);
  const done=m.onArrival();assert.equal(acks[0].wait,true);assert.equal(posts().length,0);
  acks[0].resolve(true);await settle();const req=posts()[0];
  assert.deepEqual({...req.options.body},{action:'collectVisitSun',owner:'TEST-2',dropId:drop.id,server:20});
  assert.equal(e.get('.farm-sun').textContent,'1');
  req.resolve(answer());await done;await settle();
  assert.equal(e.get('.farm-sun').textContent,'2');assert.equal(control(),null);
  assert.equal(e.get('.farm-owner').textContent,'小农夫的农场');
});
test('访友阳光 · 位置没保存、取消走路、换站和阳光已满均不拾取',async()=>{
  for(const kind of ['cancel','server','failed']){
    const {e,control,room,posts,moves,acks}=await meetSun();control().click();
    if(kind==='cancel')e.get('.farm-sun-cancel').click();
    const p=moves[0].onArrival();
    if(kind==='server')room.server=1;
    if(acks[0])acks[0].resolve(kind!=='failed');
    await p;await settle();assert.equal(posts().length,0);assert.equal(e.get('.farm-sun').textContent,'1');
  }
  const full=await meetSun({sun:99});full.control().click();assert.equal(full.moves.length,0);
  const joining=await meetSun({ready:false});assert.equal(joining.control(),null);
});
test('访友阳光 · 失联只重试同一球，错主人或回执仍有原球不认账',async()=>{
  const x=await meetSun(),{p}=await x.reach();x.posts()[0].reject(new Error('模拟中断'));await settle();
  assert.equal(x.posts().length,2);assert.deepEqual(x.posts()[0].options.body,x.posts()[1].options.body);
  x.posts()[1].resolve(x.answer(true));await p;await settle();
  assert.equal(x.e.get('.farm-sun').textContent,'2');assert.equal(x.control(),null);
  for(const alter of [r=>r.sunPickup.owner='TEST-3',r=>r.viewerResources.visitSun.drops=[x.drop],
    r=>r.sunPickup.server=1,r=>r.farm.sun=21,r=>r.sunPickup.quantity=9]){
    const y=await meetSun(),wait=await y.reach(),response=y.answer();alter(response);
    y.posts()[0].resolve(response);await wait.p;await settle();
    assert.equal(y.posts().length,1);assert.equal(y.e.get('.farm-sun').textContent,'1');
    assert.equal(y.e.requests.at(-1).url,'/api/farm?owner=TEST-2');
    assert.match(y.e.get('.farm-notice').textContent,/还没核实/);
  }
});
const pollenSchedule=(extra={})=>({week:0,opensAt:90000,sendBefore:160000,closesAt:460000,joined:true,...extra});
async function watchPollenWindow(window=pollenSchedule(),flights=[]){
  const {lifeCatalog}=await import('../server/life-catalog.mjs'),e=setup({catalog:lifeCatalog()});
  e.profile.server=20;
  const butterfly={id:'my-trip',kind:'tiger'};
  const farm={...makeFarm(),butterflies:[butterfly],pollen:{stock:{},flights,releasesLeft:1,wingWindow:window}};
  await e.load(farm);e.api.showButterflies();e.requests.at(-1).resolve({friends:[{account:'2002',name:'露珠'}]});await settle();
  return e;
}
test('采粉赶赛 · 自家按同一份日程提示，取消与重看不放飞，仍只提交动作、好友和蝶号',async()=>{
  for(const [w,re] of [[{},/预计能赶上本轮/],[{joined:false},/尚未入队/],[{opensAt:100001},/尚未开始/],
      [{sendBefore:110000,closesAt:410000},/时间很紧/],[{sendBefore:100000,closesAt:400000},/只收花粉/]]){
    const e=await watchPollenWindow(pollenSchedule(w));
    const count=e.requests.length;
    const open=()=>label(e,'放飞蝴蝶到好友农场').click();
    open();assert.match(e.get('.farm-flight-deadline').textContent,re);
    label(e,'取消放飞').click();assert.equal(e.requests.length,count);open();
    const send=label(e,'确认放飞');send.click();send.click();
    assert.equal(e.requests.length,count+1);
    assert.deepEqual({...e.requests.at(-1).options.body},{action:'butterfly',owner:'2002',butterflyId:'my-trip'});
  }
});
test('采粉赶赛 · 确认时跨过截止区间，先返回重看再选择，仍可正常采粉',async()=>{
  const e=await watchPollenWindow();
  label(e,'放飞蝴蝶到好友农场').click();
  const old=label(e,'确认放飞');
  assert.match(e.get('.farm-flight-deadline').textContent,/08:07/);
  e.tick(60000);await settle();
  assert.match(e.get('.farm-flight-deadline').textContent,/只收花粉/);
  old.click();old.click();
  assert.equal(e.requests.filter(r=>r.url==='/api/farm/action').length,0);
  label(e,'放飞蝴蝶到好友农场').click();
  label(e,'确认放飞').click();
  assert.equal(e.requests.filter(r=>r.url==='/api/farm/action').length,1);
});
test('采粉赶赛 · 每趟独立看赛段和回程，截止后改为仅收粉，按钮仍按对应蝶号',async()=>{
  const row={id:'waiting',kind:'ring',expiresAt:200000,ready:false,wingUntil:460000};
  const e=await watchPollenWindow(pollenSchedule(),[row,
    {...row,id:'previous',expiresAt:99000,ready:true,wingUntil:null},
    {...row,id:'not-yet',expiresAt:460000},
    {...row,id:'old',wingUntil:123456}]);
  const marks=()=>e.document.body.querySelectorAll('.farm-wing-tag').map(t=>t.textContent);
  assert.deepEqual(marks(),['可计翼','仅收粉','仅收粉','仅收粉']);
  e.tick(360000);await settle();
  assert.deepEqual(marks(),Array(4).fill('仅收粉'));
  label(e,'收取第 2 只环蝶的花粉').click();
  assert.deepEqual({...e.requests.at(-1).options.body},{action:'collectPollen',butterflyId:'previous'});
});
test('采粉赶赛 · 老版本无日程、错误时长与残缺数据不臆测资格',async()=>{
  for(const w of [null,{},pollenSchedule({closesAt:459999}),pollenSchedule({joined:'1'}),pollenSchedule({opensAt:180000})]){
    const e=await watchPollenWindow(w);
    label(e,'放飞蝴蝶到好友农场').click();
    assert.equal(e.get('.farm-flight-deadline'),null);
    label(e,'确认放飞').click();
    assert.equal(e.requests.at(-1).options.body.action,'butterfly');
  }
});
test('采粉赶赛 · 访友放飞只看访客自己那份赛程，好友入队不代表自己也入队',async()=>{
  const friend={account:'2002',name:'露珠'};
  for(const joined of [false,true]){
    const e=await watchPollenWindow(pollenSchedule({joined}));
    e.api.setOwner(friend.account);await settle();
    const resources={butterflies:[{id:'my-trip',kind:'tiger'}],releasesLeft:2,wingWindow:pollenSchedule({joined})};
    const other={...makeFarm(),owner:friend,pollen:{wingWindow:pollenSchedule({joined:!joined})}};
    e.ack(e.requests.at(-1),other,{readOnly:true,viewerResources:resources});
    await settle();label(e,'放养蝴蝶').click();
    e.requests.at(-1).resolve({friends:[friend]});await settle();
    assert.equal(e.get('.farm-butterfly-choice').value,'my-trip');
    assert.equal(label(e,'放飞蝴蝶到好友农场').disabled,false);
    label(e,'放飞蝴蝶到好友农场').click();
    assert.ok(e.get('.farm-flight-deadline'),e.get('#farmModal').textContent);
    assert.equal(e.get('.farm-pollen-stock'),null);
    assert.match(e.get('.farm-flight-deadline').textContent,joined?/预计能赶上/:/尚未入队/);
    label(e,'确认放飞').click();
    assert.deepEqual({...e.requests.at(-1).options.body},{action:'butterfly',owner:'2002',butterflyId:'my-trip'});
  }
});
