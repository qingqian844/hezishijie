import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import vm from 'node:vm';
import {pandaGuestCases} from './helpers/panda-guest-client.mjs';
const deliverySource=readFileSync(new URL('../public/legacy/local-farm-delivery.js',import.meta.url),'utf8');
const missionSource=readFileSync(new URL('../public/legacy/local-missions.js',import.meta.url),'utf8');
const guideSource=readFileSync(new URL('../public/legacy/local-farm-guide.js',import.meta.url),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const CATALOG={crops:[{id:'22000001',name:'棉花'},{id:'22000002',name:'草莓'}],deliveries:{pages:[{id:'nnxz',name:'妞妞小庄'},{id:'suburb',name:'城郊'},{id:'balabu-west',name:'巴拉布城西'},{id:'balabu-east',name:'巴拉布城东'},{id:'mariana',name:'马里亚纳'}]}};
function environment(){
  const requests=[],events=[],listeners={},documentListeners={},stored=new Map(),timers=new Map();let nextTimer=0,farmRefreshes=0;
  let profile={account:'1001',name:'真实测试盒子',coins:1000,revision:1,scene:'farm'};
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  function matches(node,selector){
    if(selector.startsWith('#'))return node.id===selector.slice(1);
    if(selector.startsWith('.'))return node.className.split(/\s+/).includes(selector.slice(1));
    const data=selector.match(/^\[data-([\w-]+)(?:="([^"]*)")?\]$/);
    if(data){const key=data[1].replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase());return data[2]===undefined?node.dataset[key]!==undefined:node.dataset[key]===data[2];}
    return node.tagName===selector;
  }
  class Element{
    constructor(tag){this.tagName=tag;this.id='';this.className='';this.children=[];this.parentNode=null;this.attributes={};this.dataset={};this.style={};this.events={};this._text='';this.value='';this.disabled=false;this.hidden=false;
      this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(value=>!names.includes(value)).join(' ');}};
    }
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
    set textContent(value){this._text=String(value);this.replaceChildren();}
    get lastChild(){return this.children.at(-1)||null;}
    get isConnected(){let node=this;while(node.parentNode)node=node.parentNode;return node===body;}
    append(...nodes){for(const child of nodes){child.parentNode=this;this.children.push(child);}}
    replaceChildren(...nodes){for(const child of this.children)child.parentNode=null;this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
    setAttribute(key,value){this.attributes[key]=String(value);}
    getAttribute(key){return this.attributes[key]??null;}
    removeAttribute(key){delete this.attributes[key];}
    addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
    querySelectorAll(selector){return descendants(this).filter(child=>selector.split(',').some(part=>matches(child,part)));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    focus(){document.activeElement=this;}
    fire(type,options={}){for(const fn of this.events[type]||[])fn({target:this,preventDefault(){},stopPropagation(){},...options});}
    click(){if(!this.disabled)this.fire('click');}
  }
  const body=new Element('body'),map=new Element('div');map.id='mapContainer';body.append(map);
  const document={body,activeElement:body,querySelector:selector=>body.querySelector(selector),createElement:tag=>new Element(tag),createTextNode:value=>{const text=new Element('#text');text.textContent=value;return text;},addEventListener(type,fn){(documentListeners[type]??=[]).push(fn);},dispatchEvent(event){for(const fn of documentListeners[event.type]||[])fn(event);}};
  const context={document,console,crypto:{randomUUID},BoxScenes:{current:'farm'},BoxFarm:{ownerAccount:'',closeDrawer(){},refresh(){farmRefreshes++;}},localStorage:{getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value)},addEventListener(type,fn){(listeners[type]??=[]).push(fn);},setTimeout(fn,delay){timers.set(++nextTimer,{fn,delay});return nextTimer;},clearTimeout:id=>timers.delete(id),BoxAPI:{getProfile:()=>profile,adopt(value){if(value.account===profile.account&&Number.isInteger(value.revision)&&value.revision<profile.revision)return profile;profile=value;events.push({type:'adopt',profile:value});for(const fn of listeners['box:profile']||[])fn({detail:value});return profile;},request:(url,options={})=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}))}};
  context.window=context;vm.runInNewContext(deliverySource,context);vm.runInNewContext(guideSource,context);
  const e={context,requests,events,stored,timers,delivery:context.BoxFarmDelivery,guide:context.BoxFarmGuide,get:selector=>document.querySelector(selector),get profile(){return profile;},get farmRefreshes(){return farmRefreshes;},fire(type,detail){for(const fn of listeners[type]||[])fn({detail});},setProfile(value){profile=value;this.fire('box:profile',value);},scene(id){context.BoxScenes.current=id;this.fire('box:scenechanged',{id});},button(text,selector='#mapContainer'){return this.get(selector)?.querySelectorAll('button').find(row=>row.textContent===text);},aria(text){return this.get('#mapContainer')?.querySelectorAll('button').find(row=>row.getAttribute('aria-label')===text);},init(){this.delivery.init({profile});this.guide.init({profile});},state({cotton=100,strawberry=80,favor=0,accessible=true}={}){return {owner:{account:profile.account,name:profile.name},accessible,merchants:[{id:'nnxz_1',name:'小妞',pageId:'nnxz',favor},{id:'nongse_1',name:'食神奶奶',pageId:'nnxz',favor}],orders:[{id:'local-niuniu-cotton',merchantId:'nnxz_1',cropId:'22000001',batchQuantity:50,unitPrice:2,coinsPerBatch:100,owned:cotton,maxBatches:Math.min(99,Math.floor(cotton/50)),shortfall:Math.max(0,50-cotton),canSell:cotton>=50},{id:'local-granny-strawberry',merchantId:'nongse_1',cropId:'22000002',batchQuantity:40,unitPrice:4,coinsPerBatch:160,owned:strawberry,maxBatches:Math.min(99,Math.floor(strawberry/40)),shortfall:Math.max(0,40-strawberry),canSell:strawberry>=40}],history:[]};},data(state=this.state(),nextProfile=profile){return {profile:nextProfile,farm:{owner:{account:profile.account}},delivery:state,serverTime:1760000000000};},async open(options){this.init();const opening=this.delivery.open();await settle();if(this.requests.at(-1)?.url==='/api/life/catalog'){this.requests.at(-1).resolve(CATALOG);await settle();}this.requests.at(-1).resolve(this.data(this.state(options)));await opening;return this;},select(id='nnxz_1'){this.get('[data-merchant="'+id+'"]').click();},submit(){this.get('#farmDeliveryOrder').fire('submit');return this.requests.at(-1);},sale(request,{cotton=50,strawberry=80,coins=1100,favor=1,revision=2,orderId=request.options.body.orderId,requestId=request.options.body.requestId}={}){return {...this.data(this.state({cotton,strawberry,favor}),{...profile,coins,revision}),sale:{id:'sale-1',requestId,orderId,batches:request.options.body.batches,quantity:request.options.body.batches*50,coins:100,unitPrice:2,favorDelta:1}};}};
  return e;
}

test('delivery shows five actual destinations and both real catalogue-driven merchants',async()=>{
  const e=await environment().open({cotton:100,strawberry:80,favor:0});assert.equal(e.get('.fd-tabs').querySelectorAll('button').length,5);assert.equal(e.get('.fd-merchants').querySelectorAll('button').length,2);assert.match(e.get('.fd-merchants').textContent,/好感度 0/);e.select('nongse_1');assert.match(e.get('.fd-order-product').textContent,/草莓×40/);assert.match(e.get('.fd-price').textContent,/4 盒币/);assert.equal(e.get('.fd-total-coins').textContent,'获得金币：160');
  e.button('取消','#farmDeliveryOrder').click();e.get('[data-page="mariana"]').click();assert.match(e.get('.fd-map-empty').textContent,/没有可收购的订单/);assert.equal(e.get('.fd-merchants'),null);
});

test('merchant descriptions use current server favor and every current order without minting requests',async()=>{
  const e=await environment().open({favor:17});const first=e.get('[data-merchant="nnxz_1"]'),tip=e.get('#'+first.getAttribute('aria-describedby'));const before=e.requests.length;
  assert.equal(tip.getAttribute('role'),'tooltip');assert.match(tip.textContent,/小妞好感度：17/);assert.match(tip.textContent,/棉花 · 每批 50 个 · 单价 2 盒币\/个/);
  const granny=e.get('[data-merchant="nongse_1"]'),other=e.get('#'+granny.getAttribute('aria-describedby'));assert.match(other.textContent,/食神奶奶好感度：17/);assert.match(other.textContent,/草莓 · 每批 40 个 · 单价 4 盒币\/个/);assert.notEqual(tip.id,other.id);
  assert.match(e.get('#farmDeliveryAvailability').textContent,/每送一批，商人好感度/);assert.equal(e.get('#farmDeliveryLayer').getAttribute('aria-describedby'),'farmDeliveryAvailability');assert.equal(e.requests.length,before);assert.equal(e.profile.coins,1000);
  const pending=e.delivery.refresh();await settle();const state=e.state({favor:23});state.orders[0].batchQuantity=63;state.orders[0].unitPrice=7;state.orders.push({...state.orders[0],id:'fixture-other-crop',cropId:'22000002',batchQuantity:9,unitPrice:1});e.requests.at(-1).resolve(e.data(state));await pending;
  const updated=e.get('#'+e.get('[data-merchant="nnxz_1"]').getAttribute('aria-describedby'));assert.match(updated.textContent,/好感度：23/);assert.match(updated.textContent,/棉花 · 每批 63 个 · 单价 7/);assert.match(updated.textContent,/草莓 · 每批 9 个 · 单价 1/);assert.equal(updated.querySelectorAll('.fd-merchant-tip-order').length,2);
});

test('legacy deliveries still work across destinations without inventing unlock progress',async()=>{
  const e=await environment().open({favor:999});const before=e.requests.length;
  for(const page of ['suburb','balabu-west','balabu-east','mariana','nnxz']){e.get('[data-page="'+page+'"]').click();assert.match(e.get('#farmDeliveryAvailability').textContent,/每送一批，商人好感度/);assert.equal(e.get('#farmDeliveryAvailability').querySelectorAll('button').length,0);assert.equal(e.get('#farmDeliveryMap').querySelectorAll('.fd-merchant').length,page==='nnxz'?2:0);}
  assert.equal(e.requests.length,before);assert.equal(e.profile.coins,1000);e.scene('home');assert.equal(e.get('#farmDeliveryAvailability'),null);assert.equal(e.get('.fd-merchant-tip'),null);
});

test('controlled DOM mouse and focus events reveal the same tooltip and keyboard Escape still closes the map',async()=>{
  const e=await environment().open({favor:6}),choice=e.get('[data-merchant="nnxz_1"]'),tip=e.get('#'+choice.getAttribute('aria-describedby'));const before=e.requests.length;
  assert.equal(tip.hidden,true);choice.fire('mouseenter');assert.equal(tip.hidden,false);choice.fire('mouseleave');assert.equal(tip.hidden,true);
  choice.focus();choice.fire('focus');assert.equal(tip.hidden,false);choice.fire('mouseleave');assert.equal(tip.hidden,false);choice.fire('blur');assert.equal(tip.hidden,true);
  choice.fire('mouseenter');choice.fire('focus');choice.fire('blur');assert.equal(tip.hidden,false);choice.fire('mouseleave');assert.equal(tip.hidden,true);assert.equal(e.requests.length,before);
  choice.fire('focus');assert.equal(tip.hidden,false);e.context.document.dispatchEvent({type:'keydown',key:'Escape',stopPropagation(){}});assert.equal(e.delivery.visible,false);assert.equal(e.get('.fd-merchant-tip'),null);assert.equal(e.timers.size,0);assert.equal(e.requests.length,before);assert.equal(e.profile.coins,1000);
});

test('merchant descriptions keep untrusted names as text and stale reads cannot rewrite their values',async()=>{
  const e=environment();e.init();const opening=e.delivery.open();await settle();e.requests.at(-1).resolve({...CATALOG,crops:[{id:'22000001',name:'<img onerror=bad>'}]});await settle();const initial=e.state({favor:8});initial.merchants[0].name='<svg onload=bad>';e.requests.at(-1).resolve(e.data(initial));await opening;
  const tip=()=>e.get('#'+e.get('[data-merchant="nnxz_1"]').getAttribute('aria-describedby'));assert.match(tip().textContent,/<svg onload=bad>好感度：8/);assert.match(tip().textContent,/<img onerror=bad>/);assert.equal(tip().querySelectorAll('img').length,0);assert.equal(tip().querySelectorAll('svg').length,0);
  const oldRead=e.delivery.refresh();await settle();const old=e.requests.at(-1),newRead=e.delivery.refresh();await settle();e.requests.at(-1).resolve(e.data(e.state({favor:12})));await newRead;old.resolve(e.data(e.state({favor:99})));await oldRead;assert.match(tip().textContent,/好感度：12/);assert.doesNotMatch(tip().textContent,/99/);
});

test('an empty inventory shows exact shortage and makes every sale path inert',async()=>{
  const e=await environment().open({cotton:4});e.select();assert.equal(e.get('.fd-order-product').textContent,'棉花×50（缺46）');assert.equal(e.get('.fd-submit').disabled,true);assert.equal(e.get('.fd-batches').disabled,true);const before=e.requests.length;e.submit();assert.equal(e.requests.length,before);assert.match(e.get('.fd-order-status').textContent,/物品不足/);assert.equal(e.profile.coins,1000);
});

test('delivery batches are capped by actual stock and by 99, including malformed input',async()=>{
  const e=await environment().open({cotton:6000});e.select();e.button('最大','#farmDeliveryOrder').click();assert.equal(e.get('.fd-batches').value,'99');assert.equal(e.aria('增加收购批数').disabled,true);assert.equal(e.get('.fd-total-quantity').textContent,'出售总数：4950');assert.equal(e.get('.fd-total-coins').textContent,'获得金币：9900');
  for(const value of ['100','1.5','-1','NaN','']){e.get('.fd-batches').value=value;const before=e.requests.length;e.submit();assert.equal(e.requests.length,before);assert.match(e.get('.fd-order-status').textContent,/请输入/);}
  e.get('.fd-batches').value='2';e.get('.fd-batches').fire('input');assert.equal(e.get('.fd-total-coins').textContent,'获得金币：200');
});

test('successful sale updates inventory and favor only after its canonical server receipt',async()=>{
  const e=await environment().open({cotton:54,favor:2});e.select();const req=e.submit();assert.match(req.options.body.requestId,/^[\da-f-]{36}$/);assert.equal(req.options.adoptProfile,false);assert.equal(e.get('.fd-submit').disabled,true);assert.match(e.get('.fd-stock').textContent,/54/);assert.equal(e.profile.coins,1000);const before=e.requests.length;e.submit();assert.equal(e.requests.length,before);
  req.resolve(e.sale(req,{cotton:4,favor:3}));await settle();assert.equal(e.profile.coins,1100);assert.match(e.get('.fd-favor').textContent,/3/);assert.equal(e.get('.fd-submit').disabled,true);assert.match(e.get('.fd-order-product').textContent,/缺46/);assert.match(e.get('.fd-status').textContent,/出售成功/);assert.equal(e.farmRefreshes,1);
});

test('network failures retain the nonce and stock; a different batch request gets a new nonce',async()=>{
  const e=await environment().open({cotton:150});e.select();const req=e.submit();req.reject(Error('网络暂时中断'));await settle();assert.equal(e.profile.coins,1000);assert.match(e.get('.fd-stock').textContent,/150/);assert.match(e.get('.fd-order-status').textContent,/中断/);const retry=e.submit();assert.equal(retry.options.body.requestId,req.options.body.requestId);retry.reject(Error('仍未收到回执'));await settle();e.aria('增加收购批数').click();const changed=e.submit();assert.equal(changed.options.body.batches,2);assert.notEqual(changed.options.body.requestId,req.options.body.requestId);
});

test('a malformed receipt neither adopts a profile nor claims sale success',async()=>{
  const e=await environment().open();e.select();const req=e.submit();req.resolve(e.sale(req,{requestId:randomUUID()}));await settle();assert.equal(e.profile.coins,1000);assert.match(e.get('.fd-order-status').textContent,/有效的收购回执/);assert.equal(e.get('.fd-submit').disabled,false);
});

test('a server stock rejection rereads actual inventory and cannot leave a stale sale button enabled',async()=>{
  const e=await environment().open({cotton:100});e.select();const req=e.submit(),error=Error('农产品数量不足，还缺46个');error.code='DELIVERY_PRODUCE_REQUIRED';req.reject(error);await settle();const fresh=e.requests.at(-1);assert.notEqual(fresh,req);assert.equal(fresh.url,'/api/farm/deliveries');fresh.resolve(e.data(e.state({cotton:4}),{...e.profile,revision:2}));await settle();assert.equal(e.get('.fd-submit').disabled,true);assert.match(e.get('.fd-order-product').textContent,/缺46/);assert.equal(e.profile.coins,1000);
});

test('a GET that precedes a sale cannot restore already sold inventory',async()=>{
  const e=await environment().open();e.select();const read=e.delivery.refresh();await settle();const old=e.requests.at(-1),sale=e.submit();sale.resolve(e.sale(sale,{cotton:50}));await settle();assert.match(e.get('.fd-stock').textContent,/50/);old.resolve(e.data(e.state({cotton:100})));await read;assert.match(e.get('.fd-stock').textContent,/50/);assert.equal(e.profile.coins,1100);
});

test('older profile snapshots trigger at most one reread and cannot adopt stale delivery state',async()=>{
  const e=await environment().open();e.setProfile({...e.profile,revision:4,coins:1500});const reading=e.delivery.refresh();await settle();const first=e.requests.at(-1);first.resolve(e.data(e.state({cotton:500}),{...e.profile,revision:2,coins:100}));await settle();const second=e.requests.at(-1);assert.notEqual(second,first);second.resolve(e.data(e.state({cotton:600}),{...e.profile,revision:3,coins:200}));await reading;e.select();assert.match(e.get('.fd-stock').textContent,/100/);assert.equal(e.profile.coins,1500);assert.match(e.get('.fd-status').textContent,/正在更新/);
});

test('leaving during sale or switching farm owner discards late receipts and all timers',async()=>{
  const e=await environment().open();e.select();const pending=e.submit();e.scene('home');assert.equal(e.delivery.visible,false);assert.equal(e.timers.size,0);pending.resolve(e.sale(pending));await settle();assert.equal(e.profile.coins,1000);assert.equal(e.events.filter(row=>row.type==='adopt').length,1);
  e.scene('farm');await e.open();const reading=e.delivery.refresh();await settle();const req=e.requests.at(-1);e.delivery.setOwner('1002');req.resolve(e.data());await reading;assert.equal(e.delivery.visible,false);assert.equal(await e.delivery.open(),false);
});

test('changing accounts cannot adopt a former account sale or revive its map',async()=>{
  const e=await environment().open();e.select();const req=e.submit();const old=e.sale(req);e.setProfile({...e.profile,account:'1002',coins:40,revision:1});assert.equal(e.delivery.visible,false);req.resolve(old);await settle();assert.equal(e.profile.account,'1002');assert.equal(e.profile.coins,40);assert.equal(e.get('#farmDeliveryLayer'),null);
});

test('a foreign or inaccessible delivery owner cannot create usable orders',async()=>{
  const e=environment();e.init();const task=e.delivery.open();await settle();e.requests.at(-1).resolve(CATALOG);await settle();e.requests.at(-1).resolve({...e.data(),delivery:{...e.state(),owner:{account:'1002'}}});await task;assert.equal(e.get('.fd-merchants'),null);assert.match(e.get('.fd-status').textContent,/当前农场不匹配/);
  const other=await environment().open({accessible:false});assert.equal(other.get('.fd-merchants'),null);assert.match(other.get('.fd-map-empty').textContent,/自己的农场/);
});

test('closing an order sends no sale, restores the map and keeps live stock untouched',async()=>{
  const e=await environment().open();e.select();const before=e.requests.length;assert.equal(e.get('#farmDeliveryMap').getAttribute('aria-hidden'),'true');e.button('取消','#farmDeliveryOrder').click();assert.equal(e.get('#farmDeliveryOrder'),null);assert.equal(e.get('#farmDeliveryMap').getAttribute('aria-hidden'),null);assert.equal(e.requests.length,before);assert.equal(e.profile.coins,1000);
});

test('server-provided merchant and crop text is rendered as text without HTML interpretation',async()=>{
  const e=environment();e.init();const task=e.delivery.open();await settle();e.requests.at(-1).resolve({...CATALOG,crops:[{id:'22000001',name:'<img onerror=bad>'}]});await settle();const state=e.state();state.merchants[0].name='<svg onload=bad>';e.requests.at(-1).resolve(e.data(state));await task;e.select();assert.match(e.get('.fd-price').textContent,/<svg onload=bad>/);assert.match(e.get('.fd-order-product').textContent,/<img onerror=bad>/);assert.equal(e.get('#farmDeliveryLayer').querySelectorAll('svg').length,0);assert.equal(e.get('#farmDeliveryLayer').querySelectorAll('img').length,0);
});

test('guide has exactly three playable courses and five empty source slots, with no backend requests',()=>{
  const e=environment();e.init();assert.equal(e.guide.open(),true);assert.equal(e.get('.fg-courses').children.length,8);assert.equal(e.get('.fg-courses').querySelectorAll('button').length,3);assert.equal(e.get('.fg-courses').querySelectorAll('.fg-completed').length,0);assert.equal(e.requests.length,0);assert.equal(e.events.length,0);
});

function next(e){e.get('.fg-next').click();}
function speak(e,count){for(let i=0;i<count;i++)next(e);}
function sowUntilBuy(e){
  e.guide.open('sow');speak(e,6);e.get('.fg-warehouse').click();
  assert.equal(e.get('.fg-demo-item'),null);
  speak(e,2);e.get('.fg-market').click();speak(e,2);
  assert.equal(e.get('.fg-market-grid').children.length,12);
  assert.equal(e.get('.fg-market-grid').querySelectorAll('.fg-locked').length,11);
  e.aria('购买草莓种子').click();assert.equal(e.get('.fg-window'),null);
  e.aria('购买棉花种子').click();
}
function harvestUntilSale(e){
  e.guide.open('harvest');speak(e,5);assert.ok(e.get('.fg-ready'));
  e.aria('收获成熟棉花').click();assert.match(e.get('.fg-gain').textContent,/棉花 \+12.*经验 \+2/);
  e.aria('查看升级结果').click();assert.equal(e.timers.size,0);
  assert.match(e.get('.fg-window-title').textContent,/升级到 2 级/);speak(e,2);
  e.button('知道了','#farmGuideLayer').click();e.get('.fg-warehouse').click();
  assert.equal(e.get('.fg-demo-item'),null);
  e.button('收获物','#farmGuideLayer').click();next(e);
  e.aria('选择收获的棉花').click();
}

test('the sow tutorial only advances along the highlighted actions, and its purchase is isolated',()=>{
  const e=environment();e.init();e.guide.open('sow');
  const first=e.guide.lesson.step,stale=e.get('.fg-next');
  e.get('.fg-market').click();e.get('.fg-demo-plot').click();assert.equal(e.guide.lesson.step,first);
  assert.equal(e.get('.fg-world').querySelectorAll('.fg-empty-plot').length,3);
  sowUntilBuy(e);assert.equal(e.get('.fg-wallet').textContent,'教学余额：20000盒币');
  assert.match(e.get('.fg-window').textContent,/成长时间：3 分钟.*数量：1.*价格：12 盒币/);
  e.button('购买','#farmGuideLayer').click();assert.match(e.get('.fg-window').textContent,/购买成功.*棉花种子 × 1/);
  assert.equal(e.get('.fg-wallet').textContent,'教学余额：19988盒币');
  e.button('知道了','#farmGuideLayer').click();e.aria('关闭市场').click();
  const step=e.guide.lesson.step;stale.click();assert.equal(e.guide.lesson.step,step);
  next(e);e.aria('开始播种').click();assert.equal(e.get('.fg-item-name').textContent,'棉花种子');assert.equal(e.get('.fg-item-count').textContent,'1');
  e.aria('选择棉花种子').click();assert.ok(e.get('.fg-held-jar'));e.aria('播种到种植盆').click();
  assert.ok(e.get('.fg-cotton'));assert.equal(e.get('.fg-ready'),null);assert.equal(e.get('.fg-item-count').textContent,'0');
  speak(e,2);assert.equal(e.get('.fg-done').textContent,'恭喜完成播种教程');
  assert.equal(e.guide.lesson,null);assert.equal(e.get('.fg-completed').textContent,'已完成');assert.equal(e.profile.coins,1000);assert.equal(e.requests.length,0);assert.equal(e.events.length,0);assert.deepEqual(JSON.parse(e.stored.get('box-farm-guide:1001')),['sow']);
});

test('return and skip do not grant course completion, account progress, wallet or mission rewards',()=>{
  const e=environment();e.init();sowUntilBuy(e);e.get('.fg-skip').click();assert.equal(e.guide.lesson,null);assert.equal(e.get('.fg-completed'),null);assert.equal(e.stored.size,0);e.guide.open('harvest');e.get('.fg-back').click();assert.equal(e.get('.fg-completed'),null);assert.equal(e.profile.coins,1000);assert.equal(e.requests.length,0);
});

test('harvest demo has bounded sale quantity and never adds produce to the real inventory',()=>{
  const e=environment();e.init();harvestUntilSale(e);
  assert.match(e.get('.fg-window').textContent,/现有 12 个/);
  const before=e.guide.lesson.step;
  for(const value of ['99','0','-1','0.99','1e1','NaN','']){
    e.get('.fg-sale-quantity').value=value;e.button('出售','#farmGuideLayer').click();
    assert.equal(e.guide.lesson.step,before);
  }
  e.button('最大','#farmGuideLayer').click();assert.equal(e.get('.fg-sale-quantity').value,'12');
  e.button('出售','#farmGuideLayer').click();assert.match(e.get('.fg-window').textContent,/共获得：12/);
  assert.equal(e.get('.fg-item-count').textContent,'0');
  e.button('知道了','#farmGuideLayer').click();speak(e,3);
  assert.equal(e.get('.fg-completed').textContent,'已完成');assert.equal(e.profile.coins,1000);assert.equal(e.profile.inventory,undefined);assert.equal(e.requests.length,0);
});

test('delivery tutorial uses four teaching tabs, finishes locally and never enters real delivery APIs',()=>{
  const e=environment();e.init();e.guide.open('delivery');speak(e,2);e.aria('点击小车开始送货').click();
  assert.equal(e.get('.fg-delivery-tabs').children.length,4);next(e);
  e.aria('向小妞出售棉花').click();assert.match(e.get('.fg-demo-order-total').textContent,/50.*100/);
  next(e);e.button('出售','#farmGuideLayer').click();assert.equal(e.get('.fg-demo-favor').textContent,'好感度 3');
  assert.match(e.get('.fg-demo-order-total').textContent,/100 盒币.*魔法水晶 × 2/);
  speak(e,2);e.button('知道了','#farmGuideLayer').click();speak(e,4);
  assert.equal(e.guide.lesson,null);assert.equal(e.get('.fg-completed').textContent,'已完成');assert.equal(e.delivery.visible,false);assert.equal(e.profile.coins,1000);assert.equal(e.requests.length,0);
});

test('tutorial completion is local per account; malformed persisted progress cannot fabricate courses',()=>{
  const e=environment();e.stored.set('box-farm-guide:1001','["delivery","made-up",{"id":"sow"}]');e.init();e.guide.open();assert.equal(e.get('.fg-courses').querySelectorAll('.fg-completed').length,1);e.setProfile({...e.profile,account:'1002'});assert.equal(e.guide.visible,false);e.guide.open();assert.equal(e.get('.fg-completed'),null);assert.equal(e.requests.length,0);
});

test('tutorial and delivery panels are mutually exclusive and close on actual owner/scene changes',async()=>{
  const e=await environment().open();e.guide.open();assert.equal(e.delivery.visible,false);assert.equal(e.guide.visible,true);const task=e.delivery.open();await settle();e.requests.at(-1).resolve(e.data());await task;assert.equal(e.guide.visible,false);e.delivery.close();e.guide.open('sow');e.guide.setOwner('1002');assert.equal(e.guide.visible,false);assert.equal(e.guide.open(),false);e.guide.setOwner('1001');assert.equal(e.guide.open(),true);e.scene('station');assert.equal(e.guide.visible,false);assert.equal(e.get('#farmGuideLayer'),null);
});

test('pagehide clears delivery polling and all local demonstrations without writing progress',async()=>{
  const e=await environment().open();assert.equal(e.timers.size,1);e.fire('pagehide');assert.equal(e.timers.size,0);assert.equal(e.delivery.visible,false);e.init();e.guide.open('sow');e.fire('pagehide');assert.equal(e.guide.visible,false);assert.equal(e.stored.size,0);
});

test('delivery clips open once for each merchant and are replayable without creating an order or selling',async()=>{
 const e=await environment().open({cotton:120,strawberry:90}),calls=[],requests=e.requests.length;
 let owned;
 e.context.BoxCinema={story(id,dialog){calls.push(id);owned=dialog;return true;},dismissStory(layer){if(owned===layer)owned=null;}};
 e.select('nnxz_1');assert.deepEqual(calls,['cotton']);assert.equal(owned,e.get('#farmDeliveryOrder'));
 e.button('取消','#farmDeliveryOrder').click();assert.equal(owned,null);
 e.select('nnxz_1');assert.deepEqual(calls,['cotton']);e.button('重看故事','#farmDeliveryOrder').click();assert.equal(calls.length,2);
 e.button('取消','#farmDeliveryOrder').click();e.select('nongse_1');
 assert.deepEqual(calls,['cotton','cotton','cake']);assert.equal(e.requests.length,requests);
 e.scene('home');assert.equal(owned,null);
});

test('one-unit sale matches the recording and pending farm lesson effects cannot leak past Escape or pagehide',()=>{
  const e=environment();e.init();harvestUntilSale(e);
  e.button('出售','#farmGuideLayer').click();assert.match(e.get('.fg-window').textContent,/共获得：1 盒币/);
  assert.equal(e.get('.fg-item-count').textContent,'11');
  const press=(key,shiftKey=false)=>e.context.document.dispatchEvent({type:'keydown',key,shiftKey,preventDefault(){},stopPropagation(){}});
  press('Escape');assert.equal(e.get('.fg-completed'),null);
  assert.equal(e.context.document.activeElement,e.aria('收获教程'));
  press('Tab',true);assert.equal(e.context.document.activeElement,e.aria('播种教程'));
  assert.match(e.get('.fg-course-tip').textContent,/点子草种子 × 6.*高速生长剂 × 3/);
  e.guide.open('harvest');speak(e,5);e.aria('收获成熟棉花').click();
  const [{fn,delay}]=e.timers.values();assert.ok(delay>0&&delay<2000);
  press('Escape');assert.equal(e.timers.size,0);e.guide.open('harvest');fn();
  assert.equal(e.guide.lesson.step,1);assert.equal(e.stored.size,0);
  speak(e,5);e.aria('收获成熟棉花').click();[...e.timers.values()][0].fn();
  assert.match(e.get('.fg-demo-level').textContent,/02/);e.fire('pagehide');assert.equal(e.timers.size,0);
  assert.equal(e.requests.length,0);
});

async function missionDelivery({reduced=false}={}){
  const e=await environment().open({cotton:100});
  e.context.matchMedia=()=>({matches:reduced});
  e.context.CustomEvent=class{constructor(type,init){this.type=type;this.detail=init.detail;}};
  e.context.dispatchEvent=event=>e.fire(event.type,event.detail);
  vm.runInNewContext(missionSource,e.context);e.context.BoxMissions.init({profile:e.profile});e.select();
  const request=e.submit(),sale=e.sale(request);
  sale.sale.crystals=4;
  const reply={...sale,replayed:false,receiptId:sale.sale.id,missions:{claimed:['1006'],active:null,available:{id:'1007',unlocked:true}},
    missionReward:{id:'1006',honor:600,coins:50,produce:[{id:'22000016',name:'点子草',quantity:40}],items:[{id:'71000015',name:'嫩树叶',quantity:3}]}};
  return {e,request,reply};
}

test('七色花奖励复用任务书四格，从送货回执更新灰灰入口，不二次发起领奖',async()=>{
  const {e,request,reply}=await missionDelivery(),sent=e.requests.length;
  assert.equal(e.get('.fd-prize'),null);request.resolve(reply);await settle();
  assert.equal(e.get('.mission-prize-title').textContent,'任务完成');
  assert.deepEqual(e.get('.mission-prizes').children.map(row=>row.textContent),['600荣誉','50盒币','40点子草','3嫩树叶']);
  assert.equal(e.get('.mission-reward-material').dataset.materialId,'71000015');
  assert.equal(e.get('.fd-payout').textContent,'♥+1+100+4');
  assert.equal(e.get('#farmDeliveryOrder').inert,true);assert.ok(e.aria('稻草人灰灰 · 放蝴蝶'));
  e.submit();await e.delivery.refresh();assert.equal(e.requests.length,sent);
  const timer=[...e.timers.values()].find(row=>row.delay===2650);timer.fn();
  assert.equal(e.get('.fd-prize'),null);assert.equal(e.get('#farmDeliveryOrder').inert,false);
  assert.equal(e.get('.fd-winnings').textContent,'+600+50+40+3');assert.equal(e.events.filter(item=>item.type==='adopt'&&item.profile.revision===2).length,1);
  assert.equal(e.requests.length,sent);e.delivery.close();assert.equal(e.timers.size,0);
});

test('减少动态效果时手动收起，离场或切换账号清理弹卡和飘字',async()=>{
  const {e,request,reply}=await missionDelivery({reduced:true});request.resolve(reply);await settle();
  assert.equal(e.get('.fd-payout'),null);assert.equal(e.timers.size,0);e.button('知道了').click();
  assert.equal(e.get('.fd-prize'),null);assert.equal(e.get('#farmDeliveryOrder').inert,false);
  const again=await missionDelivery();again.request.resolve(again.reply);await settle();again.e.scene('home');
  assert.equal(again.e.get('.mission-prize-card'),null);assert.equal(again.e.timers.size,0);
  const other=await missionDelivery();other.e.setProfile({...other.e.profile,account:'2015'});other.request.resolve(other.reply);await settle();
  assert.equal(other.e.get('.mission-prize-card'),null);assert.equal(other.e.timers.size,0);
});

test('重放、待领取、收据号不匹配和未结算的任务不显示中奖',async()=>{
  for(const change of [{replayed:true},{receiptId:'other'},{missions:{claimed:[]}},{missionPending:'农产品仓库已满',missionReward:undefined,missions:{claimed:[],active:{id:'1006',status:'ready'}}}]){
    const {e,request,reply}=await missionDelivery();request.resolve({...reply,...change});await settle();
    assert.equal(e.get('.mission-prize-card'),null);assert.equal(e.requests.filter(req=>req.options.method==='POST').length,1);
    if(change.replayed||change.receiptId)assert.equal(e.get('.fd-payout'),null);
    if(change.receiptId)assert.equal(e.profile.coins,1000);
    if(change.missionPending)assert.match(e.get('.fd-status').textContent,/已送货。农产品仓库已满.*任务书/);
    e.delivery.close();assert.equal(e.timers.size,0);
  }
});

pandaGuestCases(environment,settle);

test('收购地图按服务端进度展示解锁和多订单，锁定商户只能预览，刷新后才可出售',async()=>{
  const {lifeCatalog}=await import('../server/life-catalog.mjs');
  const catalog=lifeCatalog(),e=environment();e.init();
  const withFavor=totalFavor=>{
    const merchants=catalog.deliveries.merchants.map(m=>m.id==='panda-guest'?
      {...m,favor:0,introducerName:'Panda神',introducerFavor:0,remaining:1,unlocked:false}:
      ({...m,favor:m.id==='nnxz_1'?totalFavor:0,
      unlocked:totalFavor>=(m.requiredFavor||0),remaining:Math.max(0,(m.requiredFavor||0)-totalFavor)}));
    const orders=catalog.deliveries.orders.map(row=>{
      const unlocked=merchants.find(m=>m.id===row.merchantId).unlocked;
      return {...row,owned:row.batchQuantity*2,unlocked,maxBatches:unlocked?2:0,shortfall:0,canSell:unlocked};
    });
    return e.data({...e.state(),totalFavor,merchants,orders});
  };
  const opening=e.delivery.open();await settle();e.requests.at(-1).resolve(catalog);await settle();
  e.requests.at(-1).resolve(withFavor(6));await opening;
  assert.equal(e.get('.fd-merchants').querySelectorAll('button').length,5);
  assert.match(e.get('#farmDeliveryAvailability').textContent,/总好感 6再送 1 批解锁城郊 · 阿瓜/);
  e.button('城郊').click();assert.equal(e.get('.fd-merchants').querySelectorAll('button').length,4);
  assert.equal(e.get('[data-merchant="panda-guest"]').dataset.locked,'true');
  assert.match(e.get('#farmDeliveryAvailability').textContent,/Panda神收购满天星.*库存 24 份.*可送 2 批/);
  e.select('panda');assert.match(e.get('.fd-offer-note').textContent,/本地收购价/);
  assert.match(e.get('.fd-price').textContent,/Panda神.*3/);
  assert.equal(e.requests.length,2);e.button('取消','#farmDeliveryOrder').click();
  e.select('agua');const choices=e.get('.fd-order-choices');
  assert.match(choices.textContent,/总好感达到 7 解锁/);
  assert.equal(choices.querySelectorAll('.fd-pick').length,3);
  for(const row of choices.querySelectorAll('.fd-pick')){assert.ok(row.disabled);row.click();}
  assert.equal(e.get('#farmDeliveryOrder'),null);assert.equal(e.requests.length,2);
  e.button('返回').click();assert.equal(e.get('.fd-order-choices'),null);
  const refresh=e.delivery.refresh();await settle();e.requests.at(-1).resolve(withFavor(7));await refresh;
  e.select('agua');const unlocked=e.get('.fd-pick');assert.equal(unlocked.disabled,false);
  assert.match(unlocked.textContent,/气球草 × 48每批 192 盒币 · 5 魔法水晶库存 96/);unlocked.click();
  assert.equal(e.get('.fd-order-choices'),null);assert.equal(e.get('#farmDeliveryOrder').dataset.route,'true');
  assert.match(e.get('#farmDeliveryOrder').querySelector('.fd-atlas').style.backgroundImage,/agua-classic/);
  assert.match(e.get('.fd-price').textContent,/阿瓜.*4 盒币/);
  e.button('最大').click();assert.match(e.get('.fd-total-coins').textContent,/384/);
  assert.match(e.get('.fd-stock').textContent,/魔法水晶 \+10/);
  const req=e.submit();assert.equal(req.options.body.orderId,'route-agua-24');assert.equal(req.options.body.batches,2);
  req.resolve({...withFavor(9),sale:{...req.options.body,id:'new-sale'},receiptId:'new-sale',replayed:true});
  await settle();e.button('取消').click();
  for(const dest of ['巴拉布城西','巴拉布城东','马里亚纳']){
    e.button(dest).click();assert.equal(e.get('.fd-merchants').querySelectorAll('.fd-atlas').length,2);
  }
  e.select('mimi');assert.match(e.get('.fd-choices-legend').textContent,/还差 21 批/);
  e.scene('home');assert.equal(e.get('.fd-order-choices'),null);assert.equal(e.timers.size,0);
});

test('宅急送 · 首次送货和重试均凭本单回执显示团结圈圈，任务待领奖不遮掉计分',async()=>{
  for(const mode of ['new','replay','pending']){
    const e=await environment().open();e.select();
    const req=e.submit(),data=e.sale(req);
    data.sale.createdAt=2*86400000;
    data.sale.sports={week:0,kind:'delivery',source:data.sale.id,itemId:'60013',amount:100,total:300,plays:3};
    req.resolve({...data,receiptId:data.sale.id,replayed:mode==='replay',...(mode==='pending'&&{missionPending:'农产品仓库已满'})});
    await settle();
    const message=e.get('.fd-status').textContent;
    if(mode==='replay'){assert.match(message,/原单已记团结圈圈 100 个/);assert.doesNotMatch(message,/圈圈 \+/);}
    else assert.match(message,/团结圈圈 \+100/);
    assert.match(e.get('.fd-order-status').textContent,mode==='replay'?/原单已送达 · 团结圈圈 已记 100/:/已送达 1 批 · 团结圈圈 \+100/);
    if(mode==='pending')assert.match(message,/任务书补领/);
    assert.equal(e.profile.coins,1100);
  }
});

test('宅急送 · 积分与订单、赛季、货款或累计不符时保留原编号重读',async()=>{
  for(const change of [{week:1},{itemId:'60011'},{kind:'harvest'},{source:'other'},{amount:101},{total:0},{plays:0}]){
    const e=await environment().open();e.select();
    const req=e.submit(),data=e.sale(req);
    data.sale.createdAt=2*86400000;
    data.sale.sports={week:0,kind:'delivery',source:data.sale.id,itemId:'60013',amount:100,total:300,plays:3,...change};
    req.resolve({...data,receiptId:data.sale.id,replayed:false});await settle();
    assert.equal(e.profile.coins,1000);
    assert.match(e.get('.fd-order-status').textContent,/团结圈圈回执/);
    assert.equal(e.submit().options.body.requestId,req.options.body.requestId);
  }
});
