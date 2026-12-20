'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=name=>fs.readFileSync(path.join(__dirname,'../public/legacy',name),'utf8');
const initial=()=>({account:'1234567',name:'当前盒子',revision:5,scene:'home',visitOwner:'7654321',citizen:{level:4,xp:1000,nextLevelXp:2400,love:2,happiness:4,redFlowers:0}});
function fixture(options={}){
  class Target{
    constructor(){this.events=new Map();this.parentNode=null;}
    addEventListener(type,handler){const rows=this.events.get(type)||[];rows.push(handler);this.events.set(type,rows);}
    removeEventListener(type,handler){this.events.set(type,(this.events.get(type)||[]).filter(row=>row!==handler));}
    dispatchEvent(event){
      event.target??=this;event.currentTarget=this;
      event.stopPropagation??=function(){this.stopped=true;};event.preventDefault??=function(){this.defaultPrevented=true;};
      for(const handler of [...(this.events.get(event.type)||[])])handler(event);
      if(event.bubbles&&!event.stopped)this.parentNode?.dispatchEvent(event);
      return !event.defaultPrevented;
    }
  }
  class Element extends Target{
    constructor(tag){super();this.tagName=tag.toUpperCase();this.children=[];this.attributes=new Map();this.style={};this.className='';this._text='';this.classList={add:(...names)=>this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...names])].join(' '),remove:(...names)=>this.className=this.className.split(/\s+/).filter(value=>!names.includes(value)).join(' '),contains:name=>this.className.split(/\s+/).includes(name)};}
    get isConnected(){return this===document||!!this.parentNode?.isConnected;}
    get textContent(){return this._text+this.children.map(node=>node.textContent).join('');}
    set textContent(value){this._text=String(value);for(const child of this.children)child.parentNode=null;this.children=[];}
    set innerHTML(value){throw new Error('HUD must use textContent, not HTML: '+value);}
    append(...nodes){for(const node of nodes){node.remove();node.parentNode=this;this.children.push(node);}}
    remove(){if(this.parentNode?.children)this.parentNode.children=this.parentNode.children.filter(node=>node!==this);this.parentNode=null;}
    setAttribute(name,value){this.attributes.set(name,String(value));}
    getAttribute(name){return this.attributes.get(name)??null;}
    removeAttribute(name){this.attributes.delete(name);}
    querySelectorAll(selector){const matches=node=>selector.startsWith('#')?node.id===selector.slice(1):selector.startsWith('.')?node.classList.contains(selector.slice(1)):node.tagName===selector.toUpperCase();return this.children.flatMap(node=>[...(matches(node)?[node]:[]),...node.querySelectorAll(selector)]);}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  }
  const context=new Target(),document=new Element('document'),body=new Element('body'),map=new Element('div');map.id='mapContainer';map.className='original-container';document.append(body);body.append(map);document.parentNode=context;
  document.body=body;document.createElement=tag=>new Element(tag);document.getElementById=id=>document.querySelector('#'+id);
  let moves=0,keys=0,missionOpens=0,requests=0,storage=0;
  map.addEventListener('click',()=>moves++);document.addEventListener('keydown',event=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d'].includes(event.key))keys++;});
  Object.assign(context,{document,console,AbortController,location:{origin:'http://local.test'},setTimeout,clearTimeout,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},localStorage:{setItem(){storage++;},removeItem(){storage++;}},fetch(){requests++;throw new Error('HUD must not request data');},BoxScenes:{current:options.scene===undefined?'home':options.scene},BoxGame:{currentScene:options.gameScene||'home'},BoxHome:{owner:'7654321',profile:{name:'访问主人',citizen:{love:99}}},BoxMissions:{open(){missionOpens++;}}});
  context.window=context;context.parent=context;
  vm.runInNewContext(source('local-api.js'),context);
  if(options.profile!==null)context.BoxAPI.adopt(options.profile||initial());
  const api=context.BoxAPI;if(options.apiMissing)context.BoxAPI=undefined;
  const startStorage=storage,originalProfile=api.getProfile();
  vm.runInNewContext(source('local-citizen-hud.js'),context);
  const get=selector=>document.querySelector(selector),event=(type,detail)=>context.dispatchEvent({type,detail});
  return{context,document,map,get,event,api,originalProfile,get counts(){return{moves,keys,missionOpens,requests,storage:storage-startStorage};},adopt(value){context.BoxAPI.adopt(value);},scene(id,detail={id}){context.BoxScenes.current=id;event('box:scenechanged',detail);},emit(node,type,values={}){const e={type,bubbles:true,...values};node.dispatchEvent(e);return e;}};
}

test('home renders authoritative player counters, literal name and a confirmed Lv4 progress point without state or request side effects',()=>{
  const profile=initial();Object.freeze(profile.citizen);Object.freeze(profile);const before=JSON.stringify(profile),e=fixture({profile});
  assert.equal(e.get('.citizen-hud-level').textContent,'LV 4');assert.equal(e.get('.citizen-hud-name').textContent,'当前盒子');assert.equal(e.get('.citizen-hud-love').textContent,'2');assert.equal(e.get('.citizen-hud-happiness').textContent,'4');assert.equal(e.get('.citizen-hud-flowers').textContent,'0');
  assert.equal(e.get('.citizen-hud-home-label').textContent,'我的小家');assert.equal(e.get('.citizen-hud-xp-fill').style.width,'12.5%');assert.equal(e.get('.citizen-hud-xp').getAttribute('aria-valuenow'),'12.5');assert.match(e.get('.citizen-hud-xp').getAttribute('aria-valuetext'),/经验 1000/);assert.equal(e.get('.citizen-hud-art').src,'/legacy/UI/citizen-hud/status-frame-v1.png');assert.equal(e.get('.citizen-hud-art').alt,'');assert.equal(JSON.stringify(profile),before);assert.deepEqual(e.counts,{moves:0,keys:0,missionOpens:0,requests:0,storage:0});
});

test('missing counters and level stay unknown, and a missing next threshold never turns cumulative XP into a ratio',()=>{
  for(const citizen of [{},{level:4,xp:1000},{level:4,xp:1000,nextLevelXp:2500}]){
    const e=fixture({profile:{...initial(),citizen}});assert.equal(e.get('.citizen-hud-love').textContent,'—');assert.equal(e.get('.citizen-hud-flowers').textContent,'—');assert.equal(e.get('.citizen-hud-xp-fill').style.width,'0%');assert.equal(e.get('.citizen-hud-xp').getAttribute('aria-valuenow'),null);assert.match(e.get('.citizen-hud-xp').getAttribute('aria-valuetext'),/本级进度 —/);
  }
});

test('an explicit confirmed level start supports its actual interval, while progress bounds clamp safely',()=>{
  for(const [xp,width] of [[1900,'0%'],[2250,'50%'],[3000,'100%']]){
    const e=fixture({profile:{...initial(),citizen:{...initial().citizen,levelStartXp:2000,nextLevelXp:2500,xp}}});assert.equal(e.get('.citizen-hud-xp-fill').style.width,width);
  }
  for(const levelStartXp of [-1,'800',NaN,Number.MAX_SAFE_INTEGER+1,2400]){
    const e=fixture({profile:{...initial(),citizen:{...initial().citizen,levelStartXp}}});assert.equal(e.get('.citizen-hud-xp').getAttribute('aria-valuenow'),null);
  }
});

test('malformed numeric values stay unknown and a long hostile name is literal text without markup or extra children',()=>{
  const name='<img src=x onerror=alert(1)>长名字'.repeat(150),e=fixture({profile:{...initial(),name,citizen:{level:0,xp:'1000',nextLevelXp:Infinity,love:'2',happiness:-1,redFlowers:Number.MAX_SAFE_INTEGER+1}}});
  assert.equal(e.get('.citizen-hud-name').textContent,name);assert.equal(e.get('.citizen-hud-name').children.length,0);for(const selector of ['.citizen-hud-love','.citizen-hud-happiness','.citizen-hud-flowers'])assert.equal(e.get(selector).textContent,'—');assert.equal(e.get('.citizen-hud-level').textContent,'LV —');assert.equal(e.get('.citizen-hud-xp-fill').style.width,'0%');
});

test('visit owner, stale event detail and lower revisions cannot replace the adopted player data',()=>{
  const e=fixture();e.context.BoxHome.owner='9999999';e.event('box:profile',{account:'9999999',name:'访问主人',citizen:{level:20,love:999}});assert.equal(e.get('.citizen-hud-name').textContent,'当前盒子');assert.equal(e.get('.citizen-hud-love').textContent,'2');
  e.adopt({...initial(),revision:4,name:'低版本',citizen:{love:88}});assert.equal(e.get('.citizen-hud-name').textContent,'当前盒子');assert.equal(e.get('.citizen-hud-love').textContent,'2');
  e.adopt({...initial(),revision:6,name:'真实采纳',visitOwner:'9999999',citizen:{...initial().citizen,love:0,happiness:7}});assert.equal(e.get('.citizen-hud-name').textContent,'真实采纳');assert.equal(e.get('.citizen-hud-love').textContent,'0');assert.equal(e.get('.citizen-hud-happiness').textContent,'7');assert.equal(e.counts.requests,0);
});

test('scene visibility follows actual scene getters, ignores profile and event scene guesses and keeps the old container classes',()=>{
  const e=fixture({profile:{...initial(),scene:'farm'}});assert.ok(e.get('#citizenStatusHud'));e.event('box:scenechanged',{id:'farm'});assert.ok(e.get('#citizenStatusHud'));
  e.scene('farm');assert.equal(e.get('#citizenStatusHud'),null);assert.equal(e.map.classList.contains('citizen-hud-home'),false);assert.ok(e.map.classList.contains('original-container'));
  e.scene('homeEarly');assert.ok(e.get('#citizenStatusHud'));e.scene('home');assert.equal(e.map.querySelectorAll('#citizenStatusHud').length,1);
  e.scene('unknown');assert.equal(e.get('#citizenStatusHud'),null);
});

test('missing BoxAPI profile hides the HUD until the actual profile is adopted, with BoxGame only a scene fallback',()=>{
  const e=fixture({profile:null,scene:'',gameScene:'homeEarly'});assert.equal(e.get('#citizenStatusHud'),null);e.event('box:profile',initial());assert.equal(e.get('#citizenStatusHud'),null);e.adopt(initial());assert.ok(e.get('#citizenStatusHud'));
  e.context.BoxAPI=undefined;e.event('box:profile',initial());assert.equal(e.get('#citizenStatusHud'),null);assert.equal(e.map.classList.contains('citizen-hud-home'),false);
  const boot=fixture({profile:null,apiMissing:true});assert.equal(boot.get('#citizenStatusHud'),null);boot.context.BoxAPI=boot.api;boot.adopt(initial());assert.ok(boot.get('#citizenStatusHud'));
});

test('an account switch removes the former node and clears former counters before showing new player data',()=>{
  const e=fixture(),old=e.get('#citizenStatusHud');e.adopt({account:'2345678',name:'另一本人',revision:1,visitOwner:'1234567',citizen:{}});assert.equal(old.isConnected,false);assert.notEqual(e.get('#citizenStatusHud'),old);assert.equal(e.get('.citizen-hud-name').textContent,'另一本人');assert.equal(e.get('.citizen-hud-love').textContent,'—');assert.equal(e.get('.citizen-hud-xp').getAttribute('aria-valuenow'),null);assert.equal(e.map.querySelectorAll('#citizenStatusHud').length,1);
});

test('repeated init and same-scene profile changes reuse one HUD and one listener per event',()=>{
  const e=fixture(),node=e.get('#citizenStatusHud');for(let i=0;i<6;i++){e.context.BoxCitizenHud.init();e.event('box:scenechanged',{id:'home'});e.event('box:profile',initial());}
  assert.equal(e.get('#citizenStatusHud'),node);assert.equal(e.map.querySelectorAll('#citizenStatusHud').length,1);for(const name of ['box:profile','box:scenechanged','box:logout','pagehide'])assert.equal(e.context.events.get(name).length,1);assert.equal(e.counts.storage,0);
});

test('close releases nodes and listeners, ignores queued old callbacks and only explicit init starts a new lifecycle',()=>{
  const e=fixture(),old=e.get('#citizenStatusHud'),queued=e.context.events.get('box:profile')[0];e.context.BoxCitizenHud.close();assert.equal(old.isConnected,false);assert.equal(e.get('#citizenStatusHud'),null);assert.equal(e.map.classList.contains('citizen-hud-home'),false);
  queued({detail:initial()});e.scene('home');e.adopt({...initial(),revision:6});assert.equal(e.get('#citizenStatusHud'),null);for(const name of ['box:profile','box:scenechanged'])assert.equal(e.context.events.get(name).length,0);for(const name of ['box:logout','pagehide'])assert.equal(e.context.events.get(name).length,1);
  e.context.BoxCitizenHud.init();assert.ok(e.get('#citizenStatusHud'));assert.notEqual(e.get('#citizenStatusHud'),old);
});

test('logout and pagehide are terminal, so late adopted data, old callbacks and init cannot revive the old page HUD',()=>{
  for(const type of ['box:logout','pagehide']){
    for(const closed of [false,true]){const e=fixture(),queued=e.context.events.get('box:profile')[0];if(closed)e.context.BoxCitizenHud.close();e.event(type);e.adopt({...initial(),revision:6});e.scene('home');queued();e.context.BoxCitizenHud.init();assert.equal(e.get('#citizenStatusHud'),null);assert.equal(e.map.classList.contains('citizen-hud-home'),false);for(const name of ['box:profile','box:scenechanged','box:logout','pagehide'])assert.equal(e.context.events.get(name).length,0);}
  }
});

test('all HUD pointer and click targets are isolated from scene movement, with no task action, navigation or storage',()=>{
  const e=fixture(),hud=e.get('#citizenStatusHud');assert.equal(hud.querySelectorAll('button').length,0);assert.equal(hud.querySelectorAll('a').length,0);
  for(const node of [hud,...hud.children,e.get('.citizen-hud-xp-fill')])for(const type of ['pointerdown','pointerup','mousedown','mouseup','click','dblclick','contextmenu'])assert.equal(e.emit(node,type).stopped,true);
  assert.deepEqual(e.counts,{moves:0,keys:0,missionOpens:0,requests:0,storage:0});e.emit(e.map,'click');assert.equal(e.counts.moves,1);
});

test('HUD key events cannot walk the avatar while Tab and normal key defaults remain available outside the panel',()=>{
  const e=fixture(),name=e.get('.citizen-hud-name');for(const key of ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d']){const event=e.emit(name,'keydown',{key});assert.equal(event.stopped,true);assert.equal(event.defaultPrevented,true);}
  for(const key of ['Tab','Enter',' ','Escape']){const event=e.emit(name,'keydown',{key});assert.equal(event.stopped,true);assert.equal(event.defaultPrevented,undefined);}
  assert.equal(e.emit(name,'keyup',{key:'w'}).stopped,true);assert.equal(e.counts.keys,0);e.emit(e.document,'keydown',{key:'w'});assert.equal(e.counts.keys,1);
});

test('replacing the scene container detaches the old HUD and restores its class without duplicating the new node',()=>{
  const e=fixture(),old=e.get('#citizenStatusHud'),oldMap=e.map,newMap=e.document.createElement('div');newMap.id='mapContainer';newMap.className='replacement';oldMap.remove();e.document.body.append(newMap);e.event('box:scenechanged',{id:'home'});assert.equal(old.isConnected,false);assert.equal(oldMap.classList.contains('citizen-hud-home'),false);assert.equal(newMap.querySelectorAll('#citizenStatusHud').length,1);assert.ok(newMap.classList.contains('replacement'));e.context.BoxCitizenHud.close();assert.equal(newMap.classList.contains('citizen-hud-home'),false);
});

test('interiors show the room name; visiting changes only the title, never the HUD counters',()=>{
  const e=fixture();
  for(const [scene,label] of [['mushroom1','客房'],['garden1','书房'],['bear1','卧室'],['strawberry1','格子4']]){
    e.scene(scene);assert.equal(e.get('.citizen-hud-home-label').textContent,label);
    assert.equal(e.get('.citizen-hud-name').textContent,initial().name+'的');
    assert.equal(e.get('.citizen-hud-title').textContent,initial().name+'的'+label);
    assert.equal(e.get('.citizen-hud-xp').getAttribute('data-percent'),'12%');
    assert.ok(e.get('#citizenStatusHud').classList.contains('citizen-hud-room'));
  }
  e.context.BoxSocial={owner:{account:'9999999',name:'小可',citizen:{love:200}}};
  e.context.BoxHome.owner='9999999';e.scene('mushroom1');
  assert.equal(e.get('.citizen-hud-name').textContent,'小可的');
  assert.equal(e.get('.citizen-hud-love').textContent,'2');
  e.scene('home');assert.equal(e.get('.citizen-hud-home-label').textContent,'我的小家');
  assert.equal(e.get('#citizenStatusHud').classList.contains('citizen-hud-room'),false);
  assert.equal(e.get('.citizen-hud-name').textContent,initial().name);
});

test('the leaf is house growth, not citizen honor; unrelated owners and malformed growth cannot overwrite the panel',()=>{
  const e=fixture(),ctx=e.context,owner={account:'9999999',name:'小可'};
  ctx.BoxSocial={owner,ownerForScene:()=>owner.account};
  ctx.BoxYard={growth:{...owner,growth:{level:13,percent:7,growthRules:'local-yard-v1'}}};
  e.scene('home');
  const hud=e.get('#citizenStatusHud'),xp=e.get('.citizen-hud-xp');
  assert.equal(e.get('.citizen-hud-level').textContent,'LV 13');
  assert.equal(e.get('.citizen-hud-title').textContent,'小可的小家');
  assert.equal(xp.getAttribute('aria-valuenow'),'7');
  assert.equal(xp.getAttribute('aria-label'),'小家经验');
  assert.ok(hud.classList.contains('citizen-hud-visit'));
  const reset=()=>{
    ctx.BoxCitizenHud.render();
    assert.equal(xp.getAttribute('aria-label'),'公民经验');
    assert.equal(e.get('.citizen-hud-level').textContent,'LV 4');
    assert.equal(e.get('.citizen-hud-love').textContent,'2');
    assert.equal(hud.classList.contains('citizen-hud-visit'),false);
  };
  ctx.BoxYard.growth.account='0000000';reset();
  ctx.BoxYard.growth.account=owner.account;ctx.BoxYard.growth.growth.percent=101;reset();
  ctx.BoxYard.growth.growth.percent=0;ctx.BoxYard.growth.growth.growthRules='unknown';reset();
});

test('房间标题只接收当前房主、当前格子的名称；移步、换主人、恢复默认都不残留',()=>{
  const e=fixture(),title=()=>e.get('.citizen-hud-title').textContent;
  const guest={account:'9999999',name:'小可',room:'mushroom1',roomName:'厨房',
    growth:{growthRules:'local-yard-v1',level:3,percent:35}};
  Object.assign(e.context.BoxHome,{owner:guest.account,growth:guest});
  e.scene('mushroom1');assert.equal(title(),'小可的厨房');
  e.scene('garden1');assert.equal(title(),'小可的书房');
  e.context.BoxHome.owner='8888888';e.scene('mushroom1');assert.equal(title(),initial().name+'的客房');
  guest.roomName='';e.context.BoxHome.owner=guest.account;e.scene('mushroom1');assert.equal(title(),'小可的客房');
});
