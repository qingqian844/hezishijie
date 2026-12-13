const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const source=readFileSync(join(__dirname,'../public/legacy/local-dream.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function setup(){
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
    querySelectorAll(selector){return all(this).filter(node=>selector.split(',').some(s=>matches(node,s)));}querySelector(s){return this.querySelectorAll(s)[0]||null;}
    addEventListener(name,fn){(this.events[name]??=[]).push(fn);}focus(){document.activeElement=this;}
    fire(name,data={}){for(const fn of this.events[name]||[])fn({target:this,key:'',preventDefault(){},stopPropagation(){},...data});}
    click(){if(!this.disabled&&!this.inert)this.fire('click');}
  }
  const body=new Element('body');body.isConnected=true;const map=new Element('div');map.id='mapContainer';body.append(map);
  const document={body,hidden:false,activeElement:body,createElement:tag=>new Element(tag),querySelector:s=>body.querySelector(s)};
  const catalog={source:{title:'梦想之藤',subtitle:'每个人都有一个梦想',prompt:'小盒子，写下梦想',confirmation:'梦想写好啦，就不能修改了，确定要提交吗？'},rules:{maxTextLength:50}};
  const context={document,console,setInterval(fn){const id=++next;timers.set(id,{kind:'interval',fn});return id;},clearInterval(id){timers.delete(id);},setTimeout(fn,delay){const id=++next;timers.set(id,{kind:'timeout',fn,delay});return id;},clearTimeout(id){timers.delete(id);},addEventListener(name,fn){(listeners[name]??=[]).push(fn);},removeEventListener(name,fn){listeners[name]=(listeners[name]||[]).filter(x=>x!==fn);},BoxScenes:{current:'home'},BoxSocial:{ownerForScene:()=>host}};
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
