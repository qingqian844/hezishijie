const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-missions.js'),'utf8');
const catalog=JSON.parse(fs.readFileSync(path.join(__dirname,'../public/legacy/data/mission-catalog.json'),'utf8'));
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const clone=value=>JSON.parse(JSON.stringify(value));
const mission=id=>catalog.missions.find(row=>row.id===id);
function mainProfile(values={}){return {account:'TEST-CITIZEN',name:'当前小盒子',revision:1,scene:'home',coins:3000,inventory:{items:[]},citizen:{level:1,xp:0,honor:0,love:0,happiness:0,redFlowers:0,nextLevelXp:100},...values};}
function state(values={}){return {version:1,active:null,available:{id:'1001',level:1,unlocked:true},claimed:[],tutorial:{moved:false,changedScene:false,acknowledged:false},...values};}
function activeState(id='1001',step=1,dialogueIndex=0,values={}){
  const definition=mission(id).steps.find(row=>row.number===step);
  return state({available:null,active:{id,status:'active',step,stepIndex:step-1,dialogueIndex,requirements:definition.requirements.map(row=>({...row,current:0})),...values}});
}
function setup(initial=mainProfile()){
  let profile=initial;const requests=[],events={},navigations=[];
  function descendants(el){return el.children.flatMap(child=>[child,...descendants(child)]);}
  function nodeList(nodes){const list={length:nodes.length,item:index=>nodes[index]||null,[Symbol.iterator]:function*(){yield* nodes;}};nodes.forEach((node,index)=>list[index]=node);return list;}
  function matches(el,selector){if(selector.startsWith('#'))return el.id===selector.slice(1);if(selector.startsWith('.'))return el.className.split(/\s+/).includes(selector.slice(1));return el.tagName===selector;}
  class Element{
    constructor(tag='div'){this.tagName=tag;this.children=[];this.parentNode=null;this.attributes={};this.className='';this._text='';this.dataset={};this.style={};this.disabled=false;this.listeners={};}
    get isConnected(){return this===body||!!this.parentNode?.isConnected;}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
    set textContent(value){this._text=String(value);this.replaceChildren();}
    append(...nodes){for(const el of nodes){el.parentNode=this;this.children.push(el);}}
    replaceChildren(...nodes){this.children.forEach(el=>el.parentNode=null);this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(el=>el!==this);this.parentNode=null;}
    contains(el){return this===el||descendants(this).includes(el);}
    setAttribute(name,value){this.attributes[name]=String(value);}
    getAttribute(name){return this.attributes[name]??null;}
    addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
    focus(){document.activeElement=this;}
    querySelectorAll(selector){return nodeList(descendants(this).filter(el=>selector.split(',').some(s=>matches(el,s))));}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    emit(type,values={}){const event={prevented:false,stopped:false,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;},...values};for(const fn of this.listeners[type]||[])fn(event);return event;}
    click(){if(!this.disabled)this.emit('click');}
  }
  const body=new Element('body'),container=new Element('div');container.id='mapContainer';body.append(container);
  const opener=new Element('button');opener.id='openMap';container.append(opener);
  const document={body,activeElement:opener,createElement:tag=>new Element(tag),querySelector:selector=>body.querySelector(selector)};
  const context={document,console,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},
    addEventListener(name,fn){(events[name]??=[]).push(fn);},dispatchEvent(event){for(const fn of events[event.type]||[])fn(event);},
    BoxScenes:{current:initial.scene,scenes:Object.fromEntries(['home','homeEarly','farm','1','mushroom1'].map(id=>[id,{name:id}])),load(id){navigations.push(id);this.current=id;}},
    BoxAPI:{getProfile:()=>profile,adopt(value){if(value.revision<profile.revision)return profile;profile=value;context.dispatchEvent({type:'box:profile',detail:value});return profile;},request(url,options){if(url==='/legacy/data/mission-catalog.json')return Promise.resolve(clone(catalog));return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));}}};
  context.window=context;vm.runInNewContext(source,context);const api=context.BoxMissions;api.init({profile});
  const get=selector=>document.querySelector(selector),label=text=>[...body.querySelectorAll('button')].find(el=>el.getAttribute('aria-label')===text);
  function ack(request,missions,values={}){request.resolve({profile,missions:clone(missions),serverTime:1,...values});}
  async function open(missions=state(),id){api.open(id);await settle();ack(requests.at(-1),missions);await settle();}
  return {api,requests,context,document,opener,get,label,ack,open,navigations,get profile(){return profile;},adopt(value){context.BoxAPI.adopt(value);},scene(id){context.BoxScenes.current=id;profile={...profile,scene:id};context.dispatchEvent({type:'box:scenechanged',detail:{id}});}};
}

test('opening the source catalog displays real citizen values and the current chapter without an automatic action',async()=>{
  const e=setup();assert.equal(e.requests.length,0);await e.open();assert.equal(e.requests[0].url,'/api/missions');assert.equal(e.get('.mission-level').textContent,'公民 LV 1');assert.equal(e.get('.mission-honor-total').textContent,'荣誉 0');assert.equal(e.get('.mission-medals').textContent,'勋章 —');assert.equal(e.get('.mission-book-list').querySelectorAll('.mission-entry').length,4);assert.equal(e.profile.coins,3000);assert.equal(e.requests.filter(row=>row.options.method==='POST').length,0);
});
test('unknown citizen fields remain unknown while explicitly returned zeros and medals are shown accurately',async()=>{
  const e=setup(mainProfile({citizen:{},inventory:{items:[],medals:[]}}));await e.open();assert.equal(e.get('.mission-level').textContent,'公民 LV —');assert.equal(e.get('.mission-xp').textContent,'经验 —');assert.equal(e.get('.mission-love').textContent,'♥ —');assert.equal(e.get('.mission-medals').textContent,'勋章 0');assert.equal(e.get('.mission-xp-track').getAttribute('aria-valuenow'),null);assert.equal(e.api.getCitizen().xp,null);
});
test('accept submits one exact allowlisted action and a denial leaves progress and wallet unchanged',async()=>{
  const e=setup();await e.open();e.label('接受任务').click();e.label('接受任务').click();assert.equal(e.requests.length,2);assert.deepEqual(clone(e.requests[1].options.body),{action:'accept',missionId:'1001'});assert.equal(e.profile.coins,3000);assert.equal(e.api.state.active,null);e.requests[1].reject(Error('请先完成当前任务'));await settle();assert.equal(e.api.busy,false);assert.equal(e.get('.mission-notice').textContent,'请先完成当前任务');assert.equal(e.label('接受任务').disabled,false);e.label('接受任务').click();assert.equal(e.requests.length,3);
});
test('NPC replies submit the 1-based current step and 0-based dialogue index without skipping the next line',async()=>{
  const e=setup();await e.open(activeState());e.label('回应 嘎嘎').click();e.label('回应 嘎嘎').click();assert.deepEqual(clone(e.requests[1].options.body),{action:'dialogue',missionId:'1001',step:1,dialogueIndex:0});assert.equal(e.api.state.active.dialogueIndex,0);e.ack(e.requests[1],activeState('1001',1,1),{profile:{...e.profile,revision:2}});await settle();assert.equal(e.api.state.active.dialogueIndex,1);assert.match(e.get('.mission-dialogue-text').textContent,/这就是你的小家吗/);assert.equal(e.label('领取奖励'),undefined);e.label('回应 嘎嘎').click();assert.equal(e.requests[2].options.body.dialogueIndex,1);
});
test('actual-action steps expose server counters and cannot be completed through dialogue or client point reporting',async()=>{
  const sow=mission('1006').steps.find(step=>step.requirements.some(row=>row.kind==='farm-sow'));
  const e=setup(mainProfile({scene:'farm'}));await e.open(activeState('1006',sow.number,0), '1006');assert.match(e.get('.mission-conditions').textContent,/播种作物　0 \/ 1/);assert.equal(e.get('.mission-dialogue'),null);assert.equal(e.label('领取奖励'),undefined);assert.equal(e.label('接受任务'),undefined);assert.equal(e.api.action,undefined);assert.equal(e.requests.length,1);
  e.api.refresh();await settle();const newer=activeState('1006',sow.number,0);newer.active.requirements[0].current=1;e.ack(e.requests[1],newer,{profile:{...e.profile,revision:2}});await settle();assert.match(e.get('.mission-conditions').textContent,/1 \/ 1/);assert.equal(e.requests.filter(row=>row.options.method==='POST').length,0);
});
test('wrong-scene accept and dialogue controls are disabled; navigation only changes the scene',async()=>{
  const e=setup(mainProfile({scene:'1'}));await e.open();assert.equal(e.label('接受任务').disabled,true);e.label('接受任务').click();assert.equal(e.requests.length,1);e.label('前往任务地点').click();assert.deepEqual(e.navigations,['home']);assert.equal(e.api.visible,false);
  e.context.BoxScenes.current='1';await e.open(activeState());assert.equal(e.label('回应 嘎嘎').disabled,true);e.label('回应 嘎嘎').click();assert.equal(e.requests.filter(row=>row.options.method==='POST').length,0);
});
test('claim waits for the authoritative reward and profile, and reward confirmation is a local acknowledgement',async()=>{
  const e=setup();await e.open(activeState('1001',1,7,{status:'ready',requirements:[]}));e.label('领取奖励').click();e.label('领取奖励').click();assert.deepEqual(clone(e.requests[1].options.body),{action:'claim',missionId:'1001'});assert.equal(e.profile.coins,3000);assert.equal(e.profile.citizen.level,1);assert.equal(e.get('.mission-receipt'),null);
  const updated={...e.profile,coins:3030,revision:2,citizen:{...e.profile.citizen,level:2,xp:100,honor:100,nextLevelXp:400}};
  e.ack(e.requests[1],state({claimed:['1001'],available:{id:'1002',level:2,unlocked:true}}),{profile:updated,reward:{coins:30,honor:100,xp:100,items:[{id:'71000008',name:'彩色玻璃(碎)',quantity:3}],produce:[]}});await settle();assert.equal(e.profile.coins,3030);assert.equal(e.get('.mission-level').textContent,'公民 LV 2');assert.match(e.get('.mission-receipt').textContent,/荣誉 \+100/);assert.match(e.get('.mission-receipt').textContent,/彩色玻璃\(碎\) × 3/);e.label('知道了').click();assert.equal(e.requests.length,2);assert.equal(e.get('.mission-name').textContent,'一起当主角');
});
test('out-of-order GETs cannot replace a newer mission state or adopted wallet',async()=>{
  const e=setup();await e.open();e.api.refresh();await settle();const old=e.requests[1];e.api.refresh();await settle();const current=e.requests[2];e.ack(current,activeState('1001',1,1),{profile:{...e.profile,coins:3030,revision:3}});await settle();e.ack(old,state(),{profile:mainProfile()});await settle();assert.equal(e.profile.coins,3030);assert.equal(e.api.state.active.dialogueIndex,1);assert.match(e.get('.mission-dialogue-text').textContent,/这就是你的小家吗/);
});
test('a real profile event updates current citizen data and requests fresh task counters',async()=>{
  const e=setup();await e.open();e.adopt({...e.profile,revision:2,citizen:{...e.profile.citizen,honor:27,love:3,happiness:4,redFlowers:5},inventory:{items:[],medals:['50005']}});await settle();assert.equal(e.get('.mission-love').textContent,'♥ 3');assert.equal(e.get('.mission-happiness').textContent,'☺ 4');assert.equal(e.get('.mission-flowers').textContent,'✿ 5');assert.equal(e.get('.mission-medals').textContent,'勋章 1');assert.equal(e.requests.length,2);assert.equal(e.requests[1].url,'/api/missions');e.ack(e.requests[1],state());await settle();
});
test('closing pending reads or leaving during a write cannot reopen a task dialog',async()=>{
  const e=setup();e.api.open();await settle();e.api.close();e.ack(e.requests[0],state());await settle();assert.equal(e.api.visible,false);assert.equal(e.get('#missionLayer'),null);
  await e.open(activeState());e.label('回应 嘎嘎').click();const pending=e.requests.at(-1);e.scene('1');e.ack(pending,activeState('1001',1,1),{profile:{...e.profile,revision:2}});await settle();assert.equal(e.api.visible,false);assert.equal(e.get('#missionLayer'),null);assert.equal(e.api.busy,false);assert.equal(e.profile.scene,'1');
});
test('Escape and focus trapping isolate the task book keyboard without a mission request',async()=>{
  const e=setup();await e.open();const panel=e.get('.mission-panel'),layer=e.get('#missionLayer');panel.focus();const controls=[...panel.querySelectorAll('button')].filter(el=>!el.disabled);let event=layer.emit('keydown',{key:'Tab',shiftKey:true});assert.equal(event.stopped,true);assert.equal(event.prevented,true);assert.equal(e.document.activeElement,controls.at(-1));event=layer.emit('keydown',{key:'Tab',shiftKey:false});assert.equal(e.document.activeElement,controls[0]);layer.emit('keydown',{key:'Escape'});assert.equal(e.api.visible,false);assert.equal(e.document.activeElement,e.opener);assert.equal(e.requests.length,1);
});
test('tutorial acknowledgement requires both server-recorded movement and scene change',async()=>{
  const e=setup();await e.open();e.label('初来盒子世界').click();assert.equal(e.label('我学会了').disabled,true);e.label('我学会了').click();assert.equal(e.requests.length,1);e.api.refresh();await settle();e.ack(e.requests[1],state({tutorial:{moved:true,changedScene:true,acknowledged:false}}),{profile:{...e.profile,revision:2}});await settle();e.label('我学会了').click();assert.deepEqual(clone(e.requests[2].options.body),{action:'tutorialAcknowledge'});assert.equal(e.api.state.tutorial.acknowledged,false);e.ack(e.requests[2],state({tutorial:{moved:true,changedScene:true,acknowledged:true}}),{profile:{...e.profile,revision:3}});await settle();assert.equal(e.label('我学会了'),undefined);assert.match(e.get('.mission-complete').textContent,/你已经学会啦/);
});
test('an account switch clears old progress and ignores the old pending response',async()=>{
  const e=setup();await e.open(activeState());e.label('回应 嘎嘎').click();const old=e.requests.at(-1);e.adopt(mainProfile({account:'TEST-OTHER',revision:2}));assert.equal(e.api.visible,false);assert.equal(e.api.state,null);e.ack(old,activeState('1001',1,1),{profile:mainProfile({revision:3})});await settle();assert.equal(e.api.state,null);assert.equal(e.profile.account,'TEST-OTHER');assert.equal(e.api.busy,false);
});
test('source popup paper has no sample text, external images, or historical account values',()=>{
  const svg=fs.readFileSync(path.join(__dirname,'../public/legacy/UI/missions/paper.svg'),'utf8');assert.ok(svg.includes('shape0')&&svg.includes('shape1'));assert.ok(!svg.includes('<text'));assert.ok(!/https?:\/\/(?!www.w3.org)/.test(svg));assert.ok(!svg.includes('txt_thisScore'));assert.ok(!source.includes('localStorage'));
});

test('公民资料里的勋章数来自当前任务回执，仅主动点击能进入荣誉墙',async()=>{
  const e=setup(),opens=[];
  e.context.BoxGame={openMedals:()=>opens.push(1)};await e.open(state({medalCount:2}));
  e.label('公民资料').click();
  const b=e.get('.mission-medals');assert.equal(b.textContent,'勋章 2');assert.equal(opens.length,0);
  b.click();b.click();assert.equal(opens.length,1);assert.equal(e.api.visible,false);
  assert.equal(e.requests.length,1);
});

test('公民资料的等级牌只在展开时进入本人状态，过期控件不能再开',async()=>{
  const e=setup(),opens=[];e.context.BoxGame={openCitizenStatus:()=>opens.push(1)};
  await e.open(state({medalCount:2}));
  e.get('.mission-level').click();assert.equal(opens.length,0);
  e.label('公民资料').click();const button=e.get('.mission-status-open');
  assert.equal(button.textContent,'公民 LV 1');button.click();button.click();
  assert.equal(opens.length,1);assert.equal(e.api.visible,false);
});
