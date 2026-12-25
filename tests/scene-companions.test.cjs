const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-scene-companions.js'),'utf8');
function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
function setup(initial={account:'1012121',name:'小盒子',inventory:{spirits:[]},spirit:null},scene='spiritRoom'){
  let profile=freeze(initial);const listeners={},events=[],requests=[];
  function descendants(node){return node.children.flatMap(child=>[child,...descendants(child)]);}
  class Element{
    constructor(tag){this.tagName=tag;this.className='';this.id='';this.textContent='';this.children=[];this.parentNode=null;this.dataset={};this.attributes={};this.events={};this.style={setProperty(k,v){this[k]=v;}};this.isConnected=false;this.hidden=false;}
    get offsetParent(){return this===body?null:body;}
    get offsetWidth(){return this.className==='scene-spirit-tooltip'?180:120;}
    appendChild(node){node.parentNode=this;node.isConnected=this.isConnected;this.children.push(node);return node;}
    append(...nodes){nodes.forEach(node=>this.appendChild(node));}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(node=>node!==this);this.parentNode=null;this.isConnected=false;descendants(this).forEach(node=>node.isConnected=false);}
    setAttribute(k,v){this.attributes[k]=String(v);}
    getAttribute(k){return this.attributes[k]??null;}
    addEventListener(k,fn){(this.events[k]??=[]).push(fn);}
    removeEventListener(k,fn){this.events[k]=(this.events[k]||[]).filter(listener=>listener!==fn);}
    fire(k,event={}){event.stopped=false;event.stopPropagation=()=>event.stopped=true;(this.events[k]||[]).forEach(fn=>fn(event));return event;}
    click(){return this.fire('click');}
    focus(){document.activeElement=this;this.fire('focus');}
    querySelectorAll(selector){return descendants(this).filter(node=>selector.startsWith('.')?node.className.split(/\s+/).includes(selector.slice(1)):selector==='img'?node.tagName==='img':selector.startsWith('#')?node.id===selector.slice(1):/^\[data-scene-spirit="[A-Za-z]+"\]$/.test(selector)?node.dataset.sceneSpirit===selector.match(/"([A-Za-z]+)"/)[1]:false);}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    getBoundingClientRect(){if(this.id==='mapPic')return {left:0,top:-15,width:1024,height:645};return {left:0,top:0,width:parseFloat(this.style.width)||1024,height:parseFloat(this.style.height)||630};}
  }
  const body=new Element('body');body.isConnected=true;
  const container=new Element('div');container.id='mapContainer';body.appendChild(container);
  const pic=new Element('img');pic.id='mapPic';container.appendChild(pic);
  const title=new Element('div');title.id='mapName';title.textContent='精灵小屋';container.appendChild(title);
  const following=new Element('div');following.id='mySpirit';following.style.backgroundImage='url(original-following)';container.appendChild(following);
  const document={body,activeElement:body,createElement:tag=>new Element(tag),getElementById:id=>[body,...descendants(body)].find(node=>node.id===id)||null};
  const context={document,console,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},
    BoxAPI:{getProfile:()=>profile,request(...args){requests.push(args);throw Error('Scene display cannot make requests');}},BoxScenes:{current:scene},
    addEventListener(k,fn){(listeners[k]??=[]).push(fn);},removeEventListener(k,fn){listeners[k]=(listeners[k]||[]).filter(listener=>listener!==fn);},dispatchEvent(event){events.push(event);[...(listeners[event.type]||[])].forEach(fn=>fn(event));return true;}};
  context.window=context;vm.runInNewContext(source,context);
  return {context,document,title,following,pic,events,requests,api:context.BoxSceneCompanions,get profile(){return profile;},
    slots:()=>document.getElementById('sceneCompanions')?.querySelectorAll('.scene-owned-spirit')||[],
    tooltip:()=>document.getElementById('sceneSpiritTooltip'),
    adopt(value){profile=freeze(value);context.dispatchEvent(new context.CustomEvent('box:profile',{detail:value}));},
    load(id){context.BoxScenes.current=id;title.textContent=id==='home'?'小家院子':'精灵小屋';context.dispatchEvent(new context.CustomEvent('box:scenechanged',{detail:{id}}));}
  };
}
test('empty and unowned following state do not fabricate room companions or inventory',()=>{
  const e=setup({account:'1012121',name:'Owner',inventory:{spirits:[]},spirit:'seedBaby'});
  assert.equal(e.api.count,0);assert.equal(e.api.visible,false);assert.equal(e.title.textContent,'Owner的精灵小屋');assert.deepEqual(e.requests,[]);
  assert.equal(e.profile.inventory.spirits.length,0);assert.equal(e.profile.spirit,'seedBaby');assert.equal(e.following.style.backgroundImage,'url(original-following)');
});
test('owned spirits use actual levels and elements, existing images, and the blue-plinth positions',()=>{
  const e=setup({account:'1012121',name:'Owner',inventory:{spirits:[{id:'dropBaby',name:'水精灵',level:1,element:'water'},{id:'seedBaby',name:'木精灵',level:7,element:'wood'}]},spirit:'dropBaby'});
  const slots=e.slots();assert.equal(slots.length,2);assert.deepEqual(slots.map(node=>node.dataset.sceneSpirit),['dropBaby','seedBaby']);
  assert.deepEqual(slots.map(node=>node.querySelector('.scene-spirit-level').textContent),['Lv1','Lv7']);
  assert.ok(slots[0].getAttribute('aria-label').includes('水属性'));assert.ok(slots[1].getAttribute('aria-label').includes('木属性'));
  assert.ok(Math.abs(parseFloat(slots[0].style.left)+60-1120*1024/1580)<.001);
  assert.ok(Math.abs(parseFloat(slots[0].style.top)+110-(466*645/996-15))<.001);
  for(const node of slots){const src=node.querySelector('img').src;assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy',src)));assert.ok(node.style.zIndex>=100&&node.style.zIndex<=179);}
  assert.equal(e.profile.spirit,'dropBaby');assert.deepEqual(e.requests,[]);
});
test('profile events read the adopted BoxAPI profile, add/remove real records, and do not use forged event details',()=>{
  const e=setup();
  e.context.dispatchEvent(new e.context.CustomEvent('box:profile',{detail:{account:'another',inventory:{spirits:[{id:'thunderMice',level:20}]}}}));assert.equal(e.api.count,0);
  e.adopt({...e.profile,name:'Updated',inventory:{spirits:[{id:'numbMonkey',name:'火精灵',level:2,element:'fire'}]}});assert.equal(e.api.count,1);assert.equal(e.title.textContent,'Updated的精灵小屋');
  const existing=e.slots()[0];e.adopt({...e.profile,spirit:'numbMonkey'});assert.equal(e.slots()[0],existing); // Following edits leave the room's focus target intact.
  e.adopt({...e.profile,inventory:{spirits:[]}});assert.equal(e.api.visible,false);assert.equal(existing.isConnected,false);assert.deepEqual(e.requests,[]);
});
test('unknown paths and malformed metadata never become image URLs or invented levels/attributes',()=>{
  const e=setup({account:'1012121',name:'Owner',inventory:{spirits:[{id:'../../secret',level:999},{id:'dropBaby',name:'Actual',level:'20'}]},spirit:null});
  const slots=e.slots();assert.equal(slots.length,1);assert.equal(slots[0].querySelector('img').src,'map/spirit/dropBaby.png');assert.equal(slots[0].querySelector('.scene-spirit-level'),null);
  slots[0].focus();assert.equal(e.tooltip().textContent,'Actual');assert.equal(e.tooltip().hidden,false);assert.equal(e.tooltip().getAttribute('role'),'tooltip');
});
test('pointer/focus tooltip and inspection event use current ownership without equipping or making requests',()=>{
  const e=setup({account:'1012121',name:'Owner',inventory:{spirits:[{id:'thunderMice',name:'雷精灵',level:3,element:'thunder'}]},spirit:null});
  const slot=e.slots()[0];slot.fire('pointerenter',{clientX:760,clientY:225});assert.match(e.tooltip().textContent,/Lv3.*雷属性/);assert.equal(e.tooltip().hidden,false);
  slot.fire('pointerleave');assert.equal(e.tooltip().hidden,true);slot.focus();assert.equal(e.tooltip().hidden,false);
  assert.equal(slot.click().stopped,true);assert.equal(e.tooltip().hidden,true);const inspect=e.events.filter(event=>event.type==='box:spiritinspect');assert.equal(inspect.length,1);assert.equal(inspect[0].detail.id,'thunderMice');
  e.adopt({...e.profile,inventory:{spirits:[]}});slot.click();assert.equal(e.events.filter(event=>event.type==='box:spiritinspect').length,1);
  assert.deepEqual(e.requests,[]);assert.equal(e.profile.spirit,null);
});
test('leaving the room removes scene sprites and tooltip, preserves following, and reentry uses current inventory',()=>{
  const e=setup({account:'1012121',name:'Owner',inventory:{spirits:[{id:'seedBaby',name:'木精灵',level:1,element:'wood'}]},spirit:'seedBaby'});
  const old=e.slots()[0];old.focus();e.load('home');assert.equal(e.api.visible,false);assert.equal(old.isConnected,false);assert.equal(e.tooltip(),null);assert.equal(e.title.textContent,'小家院子');
  e.adopt({...e.profile,name:'Renamed'});assert.equal(e.api.visible,false);assert.equal(e.title.textContent,'小家院子');assert.equal(e.following.style.backgroundImage,'url(original-following)');
  e.load('spiritRoom');assert.equal(e.api.count,1);assert.equal(e.title.textContent,'Renamed的精灵小屋');assert.equal(e.profile.spirit,'seedBaby');
  e.api.destroy();assert.equal(e.api.visible,false);e.load('spiritRoom');assert.equal(e.api.visible,false);
});
test('six blue display slots do not populate orange hatch platforms with historical screenshot values',()=>{
  const ids=['seedBaby','dropBaby','numbMonkey','thunderMice','yk','hmz','ppg'];
  const e=setup({account:'1012121',name:'Owner',inventory:{spirits:ids.map((id,index)=>({id,name:id,level:index+1,element:'wood'}))},spirit:null});
  assert.equal(e.api.count,6);assert.equal(e.profile.inventory.spirits.length,7);assert.equal(e.slots()[5].dataset.sceneSpirit,'hmz');assert.equal(e.slots().some(node=>node.dataset.sceneSpirit==='ppg'),false);
});

test('bag spirits do not leave a second model on a plinth and identical species keep distinct inspection targets',()=>{
  const pet=(instanceId,location)=>({instanceId,location,id:'dropBaby',name:'水滴宝宝',level:1,element:'water'});
  const e=setup({account:'1012121',name:'Owner',inventory:{spirits:[pet('a','bag'),pet('b','storage'),pet('c','storage')]},spirit:'dropBaby',spiritInstance:'a'});
  assert.equal(e.slots().length,2);
  const button=e.slots()[1];button.click();
  assert.equal(e.events.filter(event=>event.type==='box:spiritinspect')[0].detail.instanceId,'c');
  e.adopt({...e.profile,inventory:{spirits:[pet('b','storage'),pet('a','storage'),pet('c','bag')]}});
  button.click();assert.equal(e.events.filter(event=>event.type==='box:spiritinspect').length,1);
  e.slots()[1].click();assert.equal(e.events.filter(event=>event.type==='box:spiritinspect')[1].detail.instanceId,'a');
});

test('小屋同一站台成长刷新，旧个体和其他同种精灵不串图',()=>{
  const pet={id:'numbMonkey',instanceId:'1',location:'storage',level:5,evolution:0};
  const e=setup({account:'1012121',inventory:{spirits:[pet]}});
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/local-companions.js'),'utf8'),e.context);
  const art=i=>e.slots()[i].querySelector('.scene-spirit-image').src;
  assert.match(art(0),/numbMonkey\.png$/);
  e.adopt({...e.profile,inventory:{spirits:[{...pet,evolution:1}]}});
  assert.match(art(0),/cool-monkey\.svg$/);
  e.adopt({...e.profile,inventory:{spirits:[{...pet,evolution:1},{...pet,instanceId:'2'}]}});
  assert.match(art(1),/numbMonkey\.png$/);
});

test('访客只显示当前房主的六个展台，无快照、离线或换房都不能拿自己的精灵补位',()=>{
  const me={account:'1012121',name:'访客',inventory:{spirits:[{id:'seedBaby',instanceId:'mine',location:'storage'}]}};
  const e=setup(me),old=e.slots()[0];
  let host='2323232';e.context.BoxSocial={ownerForScene:()=>host,owner:{account:host,name:'天天'}};
  e.context.BoxOnline={ready:true,room:{scene:'spiritRoom',server:1,owner:host}};
  e.load('spiritRoom');assert.equal(e.api.visible,false);assert.equal(e.title.textContent,'天天的精灵小屋');
  old.click();assert.equal(e.events.filter(v=>v.type==='box:spiritinspect').length,0);
  const packet={...e.context.BoxOnline.room,displaySpirits:Array(8).fill({id:'dropBaby',name:'水滴宝宝',element:'water',level:12})};
  assert.equal(e.api.acceptVisit({...packet,server:2}),false);assert.equal(e.api.visible,false);
  assert.equal(e.api.acceptVisit(packet),true);assert.equal(e.api.count,6);
  const item=e.slots()[0];item.click();assert.equal(e.tooltip().hidden,false);assert.match(e.tooltip().textContent,/水滴宝宝.*Lv12/);
  assert.equal(e.events.filter(v=>v.type==='box:spiritinspect').length,0);
  e.api.clearVisit();assert.equal(e.api.visible,false);e.api.acceptVisit(packet);assert.equal(e.api.count,6);
  e.context.BoxOnline.ready=false;e.api.refresh();assert.equal(e.api.visible,false);
  e.context.BoxOnline.ready=true;host='2323233';e.api.refresh();assert.equal(e.api.acceptVisit(packet),false);
  host=me.account;e.api.refresh();assert.equal(e.slots()[0].dataset.sceneSpirit,'seedBaby');
});

test('友谊赛 · 只有当前好友主动分享的展台能开选人页，旧按钮和普通展台不发起挑战',()=>{
  const e=setup({account:'1012121',name:'访客',inventory:{spirits:[]}}),host='2323232',opened=[];
  e.context.BoxSocial={ownerForScene:()=>host,owner:{account:host,name:'天天'}};
  e.context.BoxOnline={ready:true,room:{scene:'spiritRoom',server:1,owner:host}};
  e.context.BoxCompanions={openFriendPractice:(owner,row)=>opened.push([owner,row.challenge])};
  e.load('spiritRoom');
  const pet={id:'dropBaby',name:'水滴宝宝',element:'water',level:12};
  const show=rows=>e.api.acceptVisit({...e.context.BoxOnline.room,displaySpirits:rows});
  show([pet,{...pet,challenge:'public-session'}]);
  const [plain,live]=e.slots();plain.click();assert.deepEqual(opened,[]);
  live.click();assert.deepEqual(opened,[[host,'public-session']]);
  show([pet,pet]);live.click();e.slots()[1].click();assert.equal(opened.length,1);
  assert.equal(e.events.filter(v=>v.type==='box:spiritinspect').length,0);
});

test('小屋锻炼和库存共用六块展台，外出精灵不留在家里，访客不能代开锻炼单',()=>{
 const item=(instanceId,location='storage')=>({id:'dropBaby',name:'水滴宝宝',level:2,element:'water',instanceId,location});
 const e=setup({account:'1012121',name:'小橙',inventory:{spirits:[item('travel','expedition'),item('a'),item('b')]}});
 const opened=[];
 assert.equal(e.api.count,2);
 e.context.BoxSpiritGym={arrange:(_,items)=>[{row:items[1],index:1,training:true},{row:items[0],index:2}],open:n=>opened.push(n)};
 e.api.refresh();
 assert.equal(e.api.count,2);const [mat,ordinary]=e.slots();
 assert.equal(mat.dataset.plinth,'2');assert.equal(mat.dataset.training,'true');assert.equal(mat.querySelector('.scene-spirit-level'),null);
 mat.click();ordinary.click();assert.deepEqual(opened,[2]);
 assert.equal(e.events.find(event=>event.type==='box:spiritinspect').detail.instanceId,'a');
 e.context.BoxSocial={ownerForScene:()=> '3434343'};mat.click();
 assert.deepEqual(opened,[2]);e.api.refresh();assert.equal(e.api.count,0);
 assert.deepEqual(e.requests,[]);
});
