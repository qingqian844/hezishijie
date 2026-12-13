const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-professions.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
const makeState=catalog=>({owner:{account:'REAL-1',name:'学习盒子'},continuous:false,active:null,careers:catalog.professions.map(row=>({id:row.id,level:1,courses:catalog.courses.filter(course=>course.professionId===row.id).map(course=>({id:course.id,completed:0,paid:false,finishedAt:null,unlocked:!course.prerequisite}))}))});
function changed(state,id,patch){return {...state,careers:state.careers.map(career=>({...career,courses:career.courses.map(course=>course.id===id?{...course,...patch}:course)}))};}
function setup(catalog){
  const requests=[],listeners={},intervals=new Map();let now=100000,timerId=0,profile={account:'REAL-1',name:'学习盒子',coins:3000,revision:0,inventory:{caps:[],items:[]}};
  const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
  function matches(node,selector){if(selector.startsWith('.'))return node.className.split(/\s+/).includes(selector.slice(1));if(selector.startsWith('#'))return node.id===selector.slice(1);const data=selector.match(/^\[data-(\w+)="([^"]+)"\]$/);if(data)return node.dataset[data[1]]===data[2];for(const tag of ['button','input','select'])if(selector===tag+':not(:disabled)')return node.tagName===tag&&!node.disabled;return node.tagName===selector;}
  class Element{
    constructor(tag){this.tagName=tag;this.className='';this.children=[];this.parentNode=null;this.isConnected=false;this._text='';this.attributes={};this.dataset={};this.style={};this.events={};this.disabled=false;this.hidden=false;}
    get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}set textContent(text){this._text=String(text);this.replaceChildren();}
    append(...nodes){for(const node of nodes){node.parentNode=this;node.isConnected=true;this.children.push(node);}}replaceChildren(...nodes){for(const child of this.children){child.parentNode=null;child.isConnected=false;}this.children=[];this.append(...nodes);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(c=>c!==this);this.parentNode=null;this.isConnected=false;}
    setAttribute(name,value){this.attributes[name]=String(value);}getAttribute(name){return this.attributes[name]??null;}addEventListener(name,fn){(this.events[name]??=[]).push(fn);}focus(){document.activeElement=this;}
    querySelectorAll(selector){return descendants(this).filter(node=>selector.split(',').some(choice=>matches(node,choice)));}querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    click(){if(!this.disabled)this.emit('click');}emit(type,properties={}){for(const fn of this.events[type]||[])fn({stopPropagation(){},preventDefault(){},...properties});}
  }
  const body=new Element('body');body.isConnected=true;const document={body,activeElement:body,createElement:tag=>new Element(tag),querySelector:selector=>body.querySelector(selector)};
  const emit=(type,detail)=>{for(const fn of listeners[type]||[])fn({detail});};
  const context={document,console,Date,performance:{now:()=>now},setInterval(fn){const id=++timerId;intervals.set(id,fn);return id;},clearInterval(id){intervals.delete(id);},addEventListener(type,fn){(listeners[type]??=[]).push(fn);},BoxAPI:{getProfile:()=>profile,adopt(value){if(value.account!==profile.account)return profile;if(Number.isSafeInteger(value.revision)&&value.revision<(profile.revision||0))return profile;profile=value;emit('box:profile',profile);return profile;},request(url,options){return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));}}};context.window=context;vm.runInNewContext(source,context);
  return {api:context.BoxProfessions,requests,context,document,get profile(){return profile;},get:selector=>document.querySelector(selector),state:makeState(catalog),ack(request,state,extra={}){request.resolve({professions:state,profile,serverTime:now,...extra});},tick(ms){now+=ms;for(const fn of intervals.values())fn();},scene(){emit('box:scenechanged',{id:'town'});},async load(state=this.state){const opened=this.api.open();await settle();requests[0].resolve(catalog);await settle();assert.equal(requests[1].url,'/api/professions');this.ack(requests[1],state);await opened;return state;}};
}
function label(e,text){return e.document.body.querySelectorAll('button').find(button=>button.getAttribute('aria-label')===text);}

test('four profession cards and locked lower cards use actual progress; chef does not claim a police hat',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog());await e.load();assert.equal(e.get('.prof-card-grid').children.length,8);assert.equal(label(e,'未开放职业 1').disabled,true);assert.equal(e.requests.filter(r=>r.options?.method==='POST').length,0);
  label(e,'妙手小厨师').click();assert.equal(e.get('.prof-title-ribbon').textContent,'妙手小厨师Lv1');assert.match(e.get('.prof-skill-fee').textContent,/免费学习.*学习奖励：27/);assert.equal(label(e,'学习为何要吃饭').disabled,false);assert.equal(e.get('.prof-skill-list').children.length,3);assert.equal(e.profile.inventory.caps.length,0);assert.equal(e.requests.length,2);
  label(e,'返回职业总览').click();label(e,'游戏达人').click();assert.equal(e.document.body.querySelectorAll('.prof-learn-button').length,0);assert.equal(e.requests.length,2);
});

test('a lesson begins only after acknowledgement and elapsed time cannot grant client progress or rewards',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog()),state=await e.load();e.api.showCareer('chef');label(e,'学习为何要吃饭').click();label(e,'开始学习本课').click();label(e,'开始学习本课').click();assert.equal(e.requests.length,3);assert.deepEqual(JSON.parse(JSON.stringify(e.requests[2].options.body)),{action:'start',courseId:'chef-food'});assert.equal(e.profile.coins,3000);assert.equal(e.get('.prof-lesson-tickets').children.length,5);
  const learning={...changed(state,'chef-food',{paid:true}),active:{id:'server-session',courseId:'chef-food',lesson:0,startedAt:100000,readyAt:108000,ready:false,status:'learning'}};e.ack(e.requests[2],learning,{profile:{...e.profile,coins:2982,revision:1}});await settle();assert.equal(e.profile.coins,2982);assert.equal(label(e,'开始学习本课').disabled,true);e.tick(8100);await settle();assert.equal(e.requests[3].options.body.action,'finish');assert.equal(e.get('.prof-lesson-tickets').children.length,5);assert.equal(e.profile.inventory.items.length,0);
  e.ack(e.requests[3],changed({...learning,active:null},'chef-food',{completed:1}));await settle();assert.equal(e.get('.prof-lesson-tickets').children.length,4);assert.equal(e.requests.length,4);assert.equal(label(e,'开始学习本课').textContent,'开始');assert.equal(e.get('.prof-course-progress').textContent.includes('1 / 5'),true);
});

test('continuous learning advances through server-confirmed parts and stops at five with one true reward',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog());let state=await e.load();e.api.showCareer('chef');label(e,'学习为何要吃饭').click();label(e,'连看').click();assert.deepEqual(JSON.parse(JSON.stringify(e.requests[2].options.body)),{action:'continuous',enabled:true});state={...state,continuous:true};e.ack(e.requests[2],state);await settle();label(e,'开始学习本课').click();
  for(let part=0;part<5;part++){
    const start=e.requests.at(-1);assert.equal(start.options.body.action,'start');state={...changed(state,'chef-food',{paid:true}),active:{id:'session-'+part,courseId:'chef-food',lesson:part,startedAt:100000+part*8100,readyAt:108000+part*8100,ready:false,status:'learning'}};e.ack(start,state,{profile:{...e.profile,coins:2982,revision:part*2+1}});await settle();e.tick(8100);await settle();const finish=e.requests.at(-1);assert.equal(finish.options.body.action,'finish');assert.equal(finish.options.body.sessionId,'session-'+part);const count=e.requests.length;e.tick(1);await settle();assert.equal(e.requests.length,count);
    state=changed({...state,active:null},'chef-food',{completed:part+1,finishedAt:part===4?140000:null});if(part===4)state={...state,careers:state.careers.map(c=>c.id==='chef'?{...c,level:2}:c)};
    e.ack(finish,state,{outcome:{completed:part+1,courseCompleted:part===4},profile:{...e.profile,coins:part===4?3009:2982,revision:part*2+2,inventory:{...e.profile.inventory,items:part===4?[['面团','71000030',3]]:[]}}});await settle();
  }
  assert.equal(e.get('.prof-lesson-tickets').children.length,0);assert.equal(e.profile.coins,3009);assert.equal(e.profile.inventory.items.length,1);const count=e.requests.length;e.tick(30000);await settle();assert.equal(e.requests.length,count);assert.equal(label(e,'开始学习本课').disabled,false);
  assert.equal(e.get('.prof-caption').textContent,'学完了');label(e,'开始学习本课').click();assert.equal(label(e,'开始学习本课').disabled,true);assert.equal(e.get('.prof-lesson-screen').dataset.playing,'true');assert.equal(e.requests.length,count);
  e.tick(41000);await settle();assert.equal(e.requests.length,count);assert.equal(label(e,'开始学习本课').disabled,false);assert.equal(e.get('.prof-caption').textContent,'学完了');assert.equal(e.profile.coins,3009);assert.equal(e.profile.inventory.items.length,1);
});

test('stopping waits for acknowledgement and keeps completed lesson count without fake refund',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),catalog=professionCatalog(),e=setup(catalog);let state=changed(e.state,'chef-food',{completed:1,paid:true});state={...state,active:{id:'active-lesson',courseId:'chef-food',lesson:1,startedAt:100000,readyAt:108000,ready:false}};await e.load(state);assert.equal(e.get('.prof-title-ribbon').textContent,'为何要吃饭');label(e,'不学了').click();assert.equal(e.requests[2].options.body.action,'stop');assert.equal(e.requests[2].options.body.sessionId,'active-lesson');assert.equal(e.get('.prof-caption')!==null,true);
  e.ack(e.requests[2],{...state,active:null});await settle();assert.equal(e.get('.prof-title-ribbon').textContent,'妙手小厨师Lv1');assert.match(e.get('.prof-skill-fee').textContent,/免费学习.*学习奖励：27/);assert.equal(e.profile.coins,3000);assert.equal(e.get('.prof-progress').children.filter(i=>i.dataset.complete==='true').length,1);
});

test('failed automatic completion is not repeatedly sent and a deliberate retry still requires server success',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog());let state={...e.state,active:{id:'retry-lesson',courseId:'chef-food',lesson:0,startedAt:100000,readyAt:108000,ready:false}};await e.load(state);e.tick(8100);await settle();e.requests[2].reject(Error('背包满了'));await settle();assert.equal(e.get('.prof-notice').textContent,'背包满了');assert.equal(e.get('.prof-lesson-tickets').children.length,5);e.tick(30000);await settle();assert.equal(e.requests.length,3);
  label(e,'开始学习本课').click();assert.equal(e.requests[3].options.body.sessionId,'retry-lesson');e.ack(e.requests[3],changed({...state,active:null},'chef-food',{completed:1}));await settle();assert.equal(e.get('.prof-lesson-tickets').children.length,4);
});

test('a scene change cannot remount late requests but committed wallet updates remain visible globally',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog()),state=await e.load();e.api.showCourse('chef-food');label(e,'开始学习本课').click();const write=e.requests[2];e.scene();assert.equal(e.api.visible,false);assert.equal(e.get('#professionsLayer'),null);e.ack(write,{...state,active:{id:'away',courseId:'chef-food',lesson:0,readyAt:108000}},{profile:{...e.profile,coins:2982,revision:1}});await settle();assert.equal(e.profile.coins,2982);assert.equal(e.get('#professionsLayer'),null);
  const opened=e.api.open();await settle();const read=e.requests[3];e.scene();e.ack(read,state);await opened;assert.equal(e.api.visible,false);assert.equal(e.get('#professionsLayer'),null);
});

test('reopening during a pending start reads the committed session after the old write completes',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog()),state=await e.load();e.api.showCourse('chef-food');label(e,'开始学习本课').click();const write=e.requests[2];e.scene();await e.api.open();assert.equal(e.requests.length,3);
  const learning={...changed(state,'chef-food',{paid:true}),active:{id:'committed-after-reopen',courseId:'chef-food',lesson:0,startedAt:100000,readyAt:108000,ready:false}};e.ack(write,learning,{profile:{...e.profile,coins:2982,revision:1}});await settle();assert.equal(e.requests[3].url,'/api/professions');e.ack(e.requests[3],learning);await settle();assert.equal(e.get('.prof-title-ribbon').textContent,'为何要吃饭');assert.equal(label(e,'开始学习本课').disabled,true);assert.equal(e.profile.coins,2982);
});

test('late pre-write reads cannot overwrite acknowledged progress and lower revisions cannot roll back the wallet',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog()),state=await e.load();e.api.showCourse('chef-food');e.api.refresh();await settle();const old=e.requests[2];label(e,'开始学习本课').click();const learning={...changed(state,'chef-food',{paid:true}),active:{id:'new-session',courseId:'chef-food',lesson:0,startedAt:100000,readyAt:108000,ready:false}};e.ack(e.requests[3],learning,{profile:{...e.profile,coins:2982,revision:2}});await settle();e.ack(old,state,{profile:{...e.profile,coins:3000,revision:1}});await settle();assert.equal(e.profile.coins,2982);assert.equal(label(e,'开始学习本课').disabled,true);
  e.context.BoxAPI.adopt({...e.profile,coins:2500,revision:4});e.tick(8100);await settle();e.ack(e.requests[4],changed({...learning,active:null},'chef-food',{completed:1}),{profile:{...e.profile,coins:2982,revision:3}});await settle();assert.equal(e.profile.coins,2500);assert.equal(e.get('.prof-lesson-tickets').children.length,4);
});

test('profession dialog traps focus and Escape closes the overview without learning',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog());await e.load();const panel=e.get('.prof-panel'),layer=e.get('#professionsLayer');panel.focus();layer.emit('keydown',{key:'Tab',shiftKey:true});assert.equal(e.document.activeElement.getAttribute('aria-label'),'白衣小天使');layer.emit('keydown',{key:'Escape'});await settle();assert.equal(e.get('#professionsLayer'),null);assert.equal(e.requests.filter(r=>r.options?.method==='POST').length,0);
});

test('six visual divisions retain five actual lessons and partial playback cannot advance server-owned progress',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog());
  const learning={...e.state,active:{id:'visual-half',courseId:'chef-food',lesson:0,startedAt:100000,readyAt:108000,ready:false}};await e.load(learning);
  const bar=e.get('.prof-progress');assert.equal(bar.children.length,6);assert.equal(bar.getAttribute('aria-valuemax'),'5');assert.equal(bar.getAttribute('aria-valuenow'),'0');assert.equal(e.get('.prof-lesson-tickets').children.length,5);
  e.tick(4000);await settle();assert.equal(e.requests.length,2);assert.ok(Math.abs(parseFloat(bar.children[0].children[0].style.width)-60)<.001);assert.equal(bar.children[0].dataset.complete,'false');assert.equal(bar.getAttribute('aria-valuenow'),'0');assert.equal(e.profile.coins,3000);
  e.tick(4000);await settle();assert.equal(e.requests[2].options.body.action,'finish');assert.equal(e.get('.prof-lesson-tickets').children.length,5);
});

test('observed juggling uses independent football art and source instructions while missing skill movies stay static',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),catalog=professionCatalog(),e=setup(catalog);let state=changed(e.state,'football-juggle',{completed:2});await e.load(state);e.api.showCourse('football-juggle');
  assert.equal(e.get('.prof-lesson-scene'),null,'the chef kicking atlas is not used');assert.equal(e.get('.prof-football-stage').dataset.juggle,'true');assert.equal(e.get('.prof-football-pitch').src,'/legacy/life/football-juggle/pitch-v1.png');assert.equal(e.get('.prof-football-ball').src,'/legacy/life/football-juggle/stripe-ball-v1.png');assert.equal(e.get('.prof-progress').children.length,6);
  label(e,'开始学习本课').click();state={...state,active:{id:'football-visual',courseId:'football-juggle',lesson:2,startedAt:100000,readyAt:108000,ready:false}};e.ack(e.requests[2],state);await settle();e.tick(2000);await settle();
  assert.equal(e.get('.prof-football-stage').dataset.shot,'group');assert.match(e.get('.prof-football-explanation').textContent,/几个小盒子围成一圈/);assert.equal(e.requests.length,3);assert.equal(e.profile.coins,3000);
  e.scene();assert.equal(e.get('.prof-football-stage'),null);e.tick(12000);await settle();assert.equal(e.requests.length,3,'leaving the scene owns no animation or new finish request');
  const other=setup(catalog),unlocked=changed(other.state,'football-stop',{unlocked:true});await other.load(unlocked);other.api.showCourse('football-stop');assert.equal(other.get('.prof-football-stage').dataset.juggle,'false');assert.equal(other.get('.prof-lesson-scene'),null);assert.match(other.get('.prof-football-explanation').textContent,/学习停球/);
});

test('center replay uses the existing local replay path and never posts another learning reward',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog()),state=changed(e.state,'football-juggle',{completed:5,finishedAt:90000});await e.load(state);e.api.showCourse('football-juggle');
  const count=e.requests.length;label(e,'重新播放颠球').click();assert.equal(e.requests.length,count);assert.equal(e.get('.prof-football-stage').dataset.playing,'true');e.tick(2400);await settle();assert.equal(e.get('.prof-football-stage').dataset.shot,'group');assert.equal(e.requests.length,count);
  e.tick(41000);await settle();assert.equal(e.get('.prof-football-stage').dataset.playing,'false');assert(label(e,'重新播放颠球'));assert.equal(e.requests.length,count);assert.equal(e.profile.coins,3000);
});

test('observed chef titles and reward preview never register or unlock a course or grant source honor',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),catalog=professionCatalog(),e=setup(catalog);await e.load();e.api.showCareer('chef');
  const list=e.get('.prof-skill-list');assert.match(list.children[0].textContent,/第1步：为何要吃饭/);assert.match(list.children[1].textContent,/第2步：营养从哪里来/);assert.equal(list.children[1].querySelector('button'),null);assert.equal(e.get('.prof-source-stars').children.length,2);
  assert.match(e.get('.prof-source-rewards').textContent,/原片奖励预览：18盒币＋9盒币.*15荣誉/);assert.match(e.get('.prof-source-rewards').title,/首次完成实际奖励27盒币，不发15荣誉/);assert.match(e.get('.prof-reward-rules').textContent,/原片预览不是领取承诺/);assert.match(e.get('.prof-skill-fee').textContent,/免费学习.*学习奖励：27/);
  assert.equal(catalog.courses.filter(row=>row.professionId==='chef').length,1);assert.equal(catalog.courses.some(row=>row.title==='营养从哪里来'),false);e.api.showCourse('chef-nutrition');assert.equal(e.get('.prof-title-ribbon').textContent,'妙手小厨师Lv1');assert.equal(e.requests.length,2);assert.equal(e.profile.coins,3000);assert.equal(e.profile.honor,undefined);
});
