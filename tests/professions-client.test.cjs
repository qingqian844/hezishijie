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
    animate(frames,options){this.animation={frames,options};}
    contains(node){return node===this||descendants(this).includes(node);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(c=>c!==this);this.parentNode=null;this.isConnected=false;}
    setAttribute(name,value){this.attributes[name]=String(value);}getAttribute(name){return this.attributes[name]??null;}addEventListener(name,fn){(this.events[name]??=[]).push(fn);}focus(){document.activeElement=this;}
    querySelectorAll(selector){return descendants(this).filter(node=>selector.split(',').some(choice=>matches(node,choice)));}querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    click(){if(!this.disabled)this.emit('click');}emit(type,properties={}){for(const fn of this.events[type]||[])fn({stopPropagation(){},preventDefault(){},...properties});}
  }
  const body=new Element('body');body.isConnected=true;const document={body,activeElement:body,createElement:tag=>new Element(tag),querySelector:selector=>body.querySelector(selector)};
  const emit=(type,detail)=>{for(const fn of listeners[type]||[])fn({detail});};
  const context={document,console,Date,performance:{now:()=>now},setInterval(fn){const id=++timerId;intervals.set(id,fn);return id;},clearInterval(id){intervals.delete(id);},addEventListener(type,fn){(listeners[type]??=[]).push(fn);},BoxAPI:{getProfile:()=>profile,adopt(value){if(value.account!==profile.account)return profile;if(Number.isSafeInteger(value.revision)&&value.revision<(profile.revision||0))return profile;profile=value;emit('box:profile',profile);return profile;},request(url,options){return new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));}}};context.window=context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/local-crystal-wearables.js'),'utf8'),context);
  vm.runInNewContext(source,context);
  return {api:context.BoxProfessions,requests,context,document,get profile(){return profile;},switchUser(value){profile=value;emit('box:profile',value);},get:selector=>document.querySelector(selector),state:makeState(catalog),ack(request,state,extra={}){request.resolve({professions:state,profile,serverTime:now,...extra});},tick(ms){now+=ms;for(const fn of intervals.values())fn();},scene(){emit('box:scenechanged',{id:'town'});},async load(state=this.state){const opened=this.api.open();await settle();requests[0].resolve(catalog);await settle();assert.equal(requests[1].url,'/api/professions');this.ack(requests[1],state);await opened;return state;}};
}
function label(e,text){return e.document.body.querySelectorAll('button').find(button=>button.getAttribute('aria-label')===text);}

test('five profession cards and remaining locked cards use actual progress; chef does not claim a police hat',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog());await e.load();assert.equal(e.get('.prof-card-grid').children.length,8);assert.equal(label(e,'未开放职业 1').disabled,true);assert.equal(e.requests.filter(r=>r.options?.method==='POST').length,0);
  label(e,'妙手小厨师').click();assert.equal(e.get('.prof-title-ribbon').textContent,'妙手小厨师Lv1');assert.match(e.get('.prof-skill-fee').textContent,/免费学习.*每段首次完成：18＋9 盒币/);assert.equal(label(e,'学习为何要吃饭').disabled,false);assert.equal(e.get('.prof-skill-list').children.length,3);assert.equal(e.profile.inventory.caps.length,0);assert.equal(e.requests.length,2);
  label(e,'返回职业总览').click();label(e,'游戏达人').click();assert.equal(e.document.body.querySelectorAll('.prof-learn-button').length,1);assert.ok(label(e,'学习五子连珠'));assert.equal(e.requests.length,2);
});

test('a lesson begins only after acknowledgement and elapsed time cannot grant client progress or rewards',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog()),state=await e.load();e.api.showCareer('chef');label(e,'学习为何要吃饭').click();label(e,'开始学习本课').click();label(e,'开始学习本课').click();assert.equal(e.requests.length,3);assert.deepEqual(JSON.parse(JSON.stringify(e.requests[2].options.body)),{action:'start',courseId:'chef-food'});assert.equal(e.profile.coins,3000);assert.equal(e.get('.prof-lesson-tickets').children.length,5);
  const learning={...changed(state,'chef-food',{paid:true}),active:{id:'server-session',courseId:'chef-food',lesson:0,startedAt:100000,readyAt:108000,ready:false,status:'learning'}};e.ack(e.requests[2],learning,{profile:{...e.profile,coins:2982,revision:1}});await settle();assert.equal(e.profile.coins,2982);assert.equal(label(e,'开始学习本课').disabled,true);e.tick(8100);await settle();assert.equal(e.requests[3].options.body.action,'finish');assert.equal(e.get('.prof-lesson-tickets').children.length,5);assert.equal(e.profile.inventory.items.length,0);
  e.ack(e.requests[3],changed({...learning,active:null},'chef-food',{completed:1}));await settle();assert.equal(e.get('.prof-lesson-tickets').children.length,4);assert.equal(e.requests.length,4);assert.equal(label(e,'开始学习本课').textContent,'开始');assert.equal(e.get('.prof-course-progress').textContent.includes('1 / 5'),true);
});

test('continuous cooking has two rounds; each server receipt appears once and rewatch stops without any writes',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),catalog=professionCatalog(),e=setup(catalog);
  const food=catalog.courses.find(item=>item.id==='chef-food');
  let state=await e.load();
  e.api.showCareer('chef');label(e,'学习为何要吃饭').click();label(e,'连看').click();
  assert.deepEqual(JSON.parse(JSON.stringify(e.requests[2].options.body)),{action:'continuous',enabled:true});
  state={...state,continuous:true};e.ack(e.requests[2],state);await settle();
  label(e,'开始学习本课').click();
  for(let part=0;part<10;part++){
    const start=e.requests.at(-1),lesson=food.lessons[part%5];
    assert.equal(start.options.body.action,'start');assert.equal(start.options.body.courseId,'chef-food');
    const startedAt=100000+part*8100;
    state={...state,active:{id:'session-'+part,courseId:'chef-food',lesson:part,startedAt,readyAt:startedAt+8000,ready:false}};
    e.ack(start,state);await settle();
    assert.equal(e.get('.prof-lesson-screen').dataset.clip,lesson.clip);
    assert.equal(e.get('.prof-lesson-tickets').children.length,5-part%5);
    e.tick(4000);await settle();
    assert.equal(e.get('.prof-caption').textContent,lesson.then||lesson.caption);
    assert.equal(e.get('.prof-receipt'),null);
    assert.equal(e.profile.coins,3000+part*27);
    e.tick(4100);await settle();
    const finish=e.requests.at(-1);
    assert.equal(finish.options.body.action,'finish');assert.equal(finish.options.body.sessionId,'session-'+part);
    state=changed({...state,active:null},'chef-food',{completed:part+1,finishedAt:part===9?startedAt+8100:null});
    const items=lesson.item?[lesson.item]:[],earnedStar=(part+1)%5===0?(part+1)/5:null;
    const receiptId='r'+part;
    const rewards={coins:27,honor:15,xp:15,items};
    e.ack(finish,state,{receiptId,outcome:{receiptId,courseId:'chef-food',completed:part+1,courseCompleted:part===9,earnedStar,rewards},
      profile:{...e.profile,coins:e.profile.coins+27,revision:part+1,citizen:{honor:(part+1)*15},
        inventory:{...e.profile.inventory,items:[...e.profile.inventory.items,...items.map(item=>[item.name,item.id,3])]}}});
    await settle();
    const receipts=e.document.body.querySelectorAll('.prof-receipt');assert.equal(receipts.length,1);
    assert.match(receipts[0].textContent,/盒币 \+27荣誉 \+15/);
    assert.equal(receipts[0].textContent.includes('星星 +1'),!!earnedStar);
    assert.equal(e.get('.prof-source-stars').getAttribute('aria-label'),'已点亮 '+Math.floor((part+1)/5)+' / 2 星');
    if(lesson.item)assert.ok(receipts[0].textContent.includes(lesson.item.name+' +1'));
  }
  assert.equal(e.get('.prof-lesson-tickets').children.length,0);
  assert.equal(e.get('.prof-progress').getAttribute('aria-valuenow'),'5');
  assert.equal(e.profile.coins,3270);assert.equal(e.profile.citizen.honor,150);
  assert.equal(e.profile.inventory.items.length,8);
  const count=e.requests.length;assert.equal(count,23);e.tick(30000);await settle();
  assert.equal(e.requests.length,count);assert.equal(label(e,'开始学习本课').disabled,false);
  assert.equal(e.get('.prof-caption').textContent,'学完了');label(e,'开始学习本课').click();
  assert.equal(label(e,'开始学习本课').disabled,true);assert.equal(e.get('.prof-lesson-screen').dataset.playing,'true');
  for(const lesson of food.lessons){
    assert.equal(e.get('.prof-lesson-screen').dataset.clip,lesson.clip);
    e.tick(8000);await settle();
  }
  assert.equal(e.requests.length,count);assert.equal(label(e,'开始学习本课').disabled,false);
  assert.equal(e.get('.prof-caption').textContent,'学完了');
  assert.equal(e.profile.coins,3270);assert.equal(e.profile.inventory.items.length,8);
});

test('stopping waits for acknowledgement and keeps completed lesson count without fake refund',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),catalog=professionCatalog(),e=setup(catalog);let state=changed(e.state,'chef-food',{completed:1,paid:true});state={...state,active:{id:'active-lesson',courseId:'chef-food',lesson:1,startedAt:100000,readyAt:108000,ready:false}};await e.load(state);assert.equal(e.get('.prof-title-ribbon').textContent,'为何要吃饭');label(e,'不学了').click();assert.equal(e.requests[2].options.body.action,'stop');assert.equal(e.requests[2].options.body.sessionId,'active-lesson');assert.equal(e.get('.prof-caption')!==null,true);
  e.ack(e.requests[2],{...state,active:null});await settle();assert.equal(e.get('.prof-title-ribbon').textContent,'妙手小厨师Lv1');assert.match(e.get('.prof-skill-fee').textContent,/免费学习.*每段首次完成：18＋9 盒币/);assert.equal(e.profile.coins,3000);assert.equal(e.get('.prof-progress').children.filter(i=>i.dataset.complete==='true').length,1);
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
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog());await e.load();const panel=e.get('.prof-panel'),layer=e.get('#professionsLayer');panel.focus();layer.emit('keydown',{key:'Tab',shiftKey:true});assert.equal(e.document.activeElement.getAttribute('aria-label'),'小赛车手');layer.emit('keydown',{key:'Escape'});await settle();assert.equal(e.get('#professionsLayer'),null);assert.equal(e.requests.filter(r=>r.options?.method==='POST').length,0);
});

test('five cooking tickets use five real divisions and partial playback cannot advance server-owned progress',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog());
  const learning={...e.state,active:{id:'visual-half',courseId:'chef-food',lesson:0,startedAt:100000,readyAt:108000,ready:false}};await e.load(learning);
  const bar=e.get('.prof-progress');assert.equal(bar.children.length,5);assert.equal(bar.getAttribute('aria-valuemax'),'5');assert.equal(bar.getAttribute('aria-valuenow'),'0');assert.equal(e.get('.prof-lesson-tickets').children.length,5);
  e.tick(4000);await settle();assert.equal(e.requests.length,2);assert.ok(Math.abs(parseFloat(bar.children[0].children[0].style.width)-50)<.001);assert.equal(bar.children[0].dataset.complete,'false');assert.equal(bar.getAttribute('aria-valuenow'),'0');assert.equal(e.profile.coins,3000);
  e.tick(4000);await settle();assert.equal(e.requests[2].options.body.action,'finish');assert.equal(e.get('.prof-lesson-tickets').children.length,5);
});

test('observed juggling uses independent football art and source instructions without borrowing cooking footage for later skills',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),catalog=professionCatalog(),e=setup(catalog);let state=changed(e.state,'football-juggle',{completed:2});await e.load(state);e.api.showCourse('football-juggle');
  assert.equal(e.get('.prof-lesson-scene'),null,'the chef kicking atlas is not used');assert.equal(e.get('.prof-football-stage').dataset.juggle,'true');assert.equal(e.get('.prof-football-pitch').src,'/legacy/life/football-juggle/pitch-v1.png');assert.equal(e.get('.prof-football-ball').src,'/legacy/life/football-juggle/stripe-ball-v1.png');assert.equal(e.get('.prof-progress').children.length,6);
  label(e,'开始学习本课').click();state={...state,active:{id:'football-visual',courseId:'football-juggle',lesson:2,startedAt:100000,readyAt:108000,ready:false}};e.ack(e.requests[2],state);await settle();e.tick(2000);await settle();
  assert.equal(e.get('.prof-football-stage').dataset.shot,'group');assert.match(e.get('.prof-football-explanation').textContent,/脚部颠球.*脚背击球/);assert.equal(e.requests.length,3);assert.equal(e.profile.coins,3000);
  e.scene();assert.equal(e.get('.prof-football-stage'),null);e.tick(12000);await settle();assert.equal(e.requests.length,3,'leaving the scene owns no animation or new finish request');
  const other=setup(catalog),unlocked=changed(other.state,'football-stop',{unlocked:true});await other.load(unlocked);other.api.showCourse('football-stop');assert.equal(other.get('.prof-football-stage').dataset.juggle,'false');assert.equal(other.get('.prof-lesson-scene'),null);assert.match(other.get('.prof-football-explanation').textContent,/脚内侧.*停球/);
});

test('center replay uses the existing local replay path and never posts another learning reward',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog()),state=changed(e.state,'football-juggle',{completed:6,finishedAt:90000});await e.load(state);e.api.showCourse('football-juggle');
  const count=e.requests.length;label(e,'重新播放颠球').click();assert.equal(e.requests.length,count);assert.equal(e.get('.prof-football-stage').dataset.playing,'true');e.tick(2400);await settle();assert.equal(e.get('.prof-football-stage').dataset.shot,'group');assert.equal(e.requests.length,count);
  e.tick(49000);await settle();assert.equal(e.get('.prof-football-stage').dataset.playing,'false');assert(label(e,'重新播放颠球'));assert.equal(e.requests.length,count);assert.equal(e.profile.coins,3000);
});

test('小厨师第一级只显示录像可见的下一课，未完成第一项时不能上营养课',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),catalog=professionCatalog(),e=setup(catalog);await e.load();e.api.showCareer('chef');
  const list=e.get('.prof-skill-list');assert.match(list.children[0].textContent,/第1步：为何要吃饭/);assert.match(list.children[1].textContent,/第2步：营养从哪里来/);assert.equal(list.children[1].querySelector('button'),null);assert.equal(e.get('.prof-source-stars').children.length,2);
  assert.match(e.get('.prof-source-rewards').textContent,/15 荣誉.*三叶草.*彩色玻璃/);assert.match(e.get('.prof-skill-fee').textContent,/免费学习.*每段首次完成：18＋9 盒币/);
  assert.equal(e.get('.prof-source-stars').getAttribute('aria-label'),'已点亮 0 / 2 星');
  assert.match(e.get('.prof-recorded-pin').src,/food-pin-v1.png$/);label(e,'学习为何要吃饭').emit('pointerenter');
  assert.equal(catalog.courses.filter(row=>row.professionId==='chef').length,9);assert.match(list.children[2].textContent,/\?\?\?/);e.api.showCourse('chef-nutrition');assert.equal(e.get('.prof-title-ribbon').textContent,'妙手小厨师Lv1');assert.equal(e.requests.length,2);assert.equal(e.profile.coins,3000);assert.equal(e.profile.honor,undefined);
});

test('silent film follows the server clock, falls back on codec failure and is disposed on scene change',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),catalog=professionCatalog(),e=setup(catalog);
  const make=e.document.createElement;
  e.document.createElement=tag=>{
    const el=make(tag);
    if(tag==='video')Object.assign(el,{duration:8,play(){return Promise.resolve();},pause(){this.paused=true;},
      removeAttribute(key){delete this[key];},load(){this.released=true;}});
    return el;
  };
  const active={id:'film-1',courseId:'football-juggle',lesson:0,startedAt:98000,readyAt:106000,ready:false};
  await e.load({...e.state,active});
  const film=e.get('.prof-lesson-film');
  assert.equal(film.src,'/legacy/life/lessons/circle-v1.mp4');
  assert.ok(film.muted&&film.playsInline&&film.hidden);
  film.emit('loadedmetadata');assert.equal(film.currentTime,2);film.emit('playing');assert.equal(film.hidden,false);
  film.emit('error');assert.equal(e.get('video'),null);assert.ok(film.paused&&film.released&&!film.src);
  assert.equal(e.get('.prof-football-stage').dataset.shot,'group');
  e.tick(6000);await settle();
  assert.equal(e.requests.at(-1).options.body.sessionId,'film-1');
  const completed=changed(e.state,'football-juggle',{completed:1});
  e.ack(e.requests.at(-1),completed,{replayed:true,receiptId:'old',outcome:{receiptId:'old',courseId:active.courseId,rewards:{coins:27}}});
  await settle();
  assert.equal(e.get('.prof-receipt'),null);
  label(e,'重新播放颠球').click();
  const second=e.get('video');assert.ok(second&&second!==film);
  film.emit('error');assert.equal(e.get('video'),second);
  e.scene();second.emit('playing');assert.ok(second.paused&&second.released&&second.hidden);
  assert.equal(e.get('#professionsLayer'),null);assert.equal(e.requests.length,3);
});
test('reduced motion never loads films or loops the fallback animation; wrong receipts never flash',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog());
  e.context.matchMedia=()=>({matches:true});
  const make=e.document.createElement;e.document.createElement=tag=>{assert.notEqual(tag,'video');return make(tag);};
  const active={id:'motion',courseId:'football-juggle',lesson:0,startedAt:100000,readyAt:108000,ready:false};
  await e.load({...e.state,active});
  assert.equal(e.get('.prof-football-stage').dataset.playing,'false');
  e.tick(8500);await settle();
  e.ack(e.requests.at(-1),changed(e.state,active.courseId,{completed:1}),{receiptId:'new',
    outcome:{receiptId:'other',courseId:active.courseId,rewards:{coins:27}}});await settle();
  assert.equal(e.get('.prof-receipt'),null);
  const count=e.requests.length;label(e,'重新播放颠球').click();
  assert.equal(e.get('.prof-lesson-screen').dataset.clip,'circle');
  e.tick(8100);await settle();
  assert.equal(e.get('.prof-lesson-screen').dataset.review,'true');
  assert.equal(e.requests.length,count);
});

test('cropped lessons have local, muted, fast-start H.264 films; no external media or user recordings are required',async()=>{
  const {createHash}=require('node:crypto'),{professionCatalog}=await import('../server/profession-catalog.mjs');
  const dir=path.resolve(__dirname,'../public/legacy/life/lessons');
  const manifest=JSON.parse(fs.readFileSync(path.join(dir,'provenance.json'),'utf8'));
  const clips=new Set(professionCatalog().courses.flatMap(course=>course.lessons.map(item=>item.clip)).filter(Boolean));
  assert.equal(clips.size,9);
  const files=[...Array.from(clips,id=>id+'-v1.mp4'),...['food-pin','food-thumb','juggle-pin','juggle-thumb','ticket','waiting'].map(id=>id+'-v1.png')];
  assert.deepEqual(manifest.assets.map(row=>row.file).sort(),files.sort());
  for(const {file,crop,sha256} of manifest.assets){
    const bytes=fs.readFileSync(path.join(dir,file));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),sha256,file);
    if(file.endsWith('.png')){
      assert.equal(bytes.readUInt32BE(16),crop[2]);assert.equal(bytes.readUInt32BE(20),crop[3]);continue;
    }
    assert.equal(bytes.toString('ascii',4,8),'ftyp');
    const moov=bytes.indexOf('moov'),mdat=bytes.indexOf('mdat');
    assert.ok(moov>0&&mdat>moov&&bytes.includes('avc1')&&bytes.includes('vide'));
    assert.equal(bytes.subarray(moov,mdat).includes('soun'),false);
    const mdhd=bytes.indexOf('mdhd',moov);assert.ok(mdhd>moov&&mdhd<mdat);
    assert.equal(bytes.readUInt32BE(mdhd+20)/bytes.readUInt32BE(mdhd+16),8);
  }
});

test('保留第 1 集首排，五张职业卡展示真实等级，本地实习有说明，三个未知位置锁定',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),catalog=professionCatalog(),e=setup(catalog);
  e.state.careers[0].level=2;await e.load();
  const grid=e.get('.prof-card-grid');
  assert.equal(grid.children.length,8);
  assert.equal(grid.querySelectorAll('.prof-card-level').length,5);
  assert.equal(label(e,'足球小将').querySelector('.prof-card-level').textContent,'Lv2');
  for(const row of catalog.professions){
    const b=label(e,row.name),tip=b.querySelector('.prof-hint');
    assert.equal(b.getAttribute('aria-describedby'),tip.id);
    assert.equal(tip.getAttribute('role'),'tooltip');
    assert.equal(tip.textContent,row.description);
    assert.ok(row.courses.length);assert.equal(b.getAttribute('aria-disabled'),null);
    if(row.artIndex>1)assert.match(tip.textContent,/本地实习/);
    b.click();assert.ok(e.get('.prof-skill-list'));
    assert.equal(e.get('.prof-learn-button').disabled,false);label(e,'返回职业总览').click();
  }
  assert.equal(grid.querySelectorAll('.prof-question').length,3);
  assert.equal(grid.querySelectorAll('.prof-card-locked').filter(el=>el.disabled).length,3);
  assert.equal(e.requests.length,2);
});

test('recorded profession pins report the real first course, not other skills, grants or a second purchase',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog());
  await e.load(changed(changed(e.state,'football-juggle',{completed:5}),'chef-food',{completed:7}));
  for(const [career,title,progress,stars] of [
    ['足球小将','追风少年','颠球 5 / 6 段','已点亮 0 / 1 星'],
    ['妙手小厨师','爱吃饭','为何要吃饭 7 / 10 段','已点亮 1 / 2 星']
  ]){
    label(e,career).click();const pin=label(e,title);pin.click();
    assert.equal(e.document.activeElement,pin);assert.equal(pin.querySelector('.prof-pin-label').textContent,title);
    assert.ok(pin.textContent.includes(progress));assert.ok(pin.textContent.includes(stars));
    assert.equal(e.requests.length,2);assert.equal(e.profile.inventory.caps.length,0);
    label(e,'返回职业总览').click();assert.equal(e.document.activeElement,label(e,career));
  }
});

test('第一集 22:15 职业入口只等两幅图和已有资料，第二集 12:47 足球小将可退回原卡',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs');
  const catalog=professionCatalog(),e=setup(catalog);
  const art=require('./helpers/paper-loading.cjs')(e.context);
  const launch=e.api.open();
  assert.equal(e.get('.prof-panel').hidden,true);assert.equal(e.get('.box-paper-loading'),null);
  art.paint();
  const meter=e.get('.box-paper-meter');
  assert.equal(meter.getAttribute('aria-label'),'盒子职业');
  assert.equal(art.images.length,2);
  art.loaded();await settle();
  assert.equal(meter.textContent,'67%');assert.equal(e.requests.length,1);
  e.requests[0].resolve(catalog);await settle();
  e.ack(e.requests[1],e.state);await launch;
  assert.equal(e.get('.prof-panel').hidden,false);
  assert.equal(e.get('.box-paper-shade'),null);
  const soccer=label(e,'足球小将');
  soccer.focus();soccer.click();soccer.click();
  assert.equal(art.images.length,5);
  assert.ok(e.get('.prof-card-grid'));assert.ok(e.get('.prof-panel').inert);
  art.paint();art.images[2].resolve();await settle();
  assert.equal(e.get('.box-paper-meter').textContent,'33%');
  assert.equal(e.document.activeElement,label(e,'取消加载足球小将'));
  e.get('.box-paper-shade').emit('keydown',{key:'Escape'});
  await settle();assert.equal(e.document.activeElement,soccer);
  assert.equal(art.tasks.size,0);assert.equal(e.get('.box-paper-loading'),null);
  soccer.click();art.loaded();await settle();art.paint();
  assert.equal(e.get('.box-paper-loading'),null);assert.ok(e.get('.prof-skill-list'));
  assert.equal(e.requests.length,2);assert.equal(e.profile.coins,3000);
  for(const im of art.images)assert.ok(fs.existsSync(path.join(__dirname,'../public',im.src)),im.src);
});

test('取消职业读条后旧请求不污染重开，场景切换不扣课费',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs');
  const catalog=professionCatalog(),e=setup(catalog);
  const art=require('./helpers/paper-loading.cjs')(e.context);
  const first=e.api.open();await settle();
  e.requests[0].resolve(catalog);await settle();art.paint();
  label(e,'取消加载盒子职业').click();await first;
  assert.equal(e.api.visible,false);assert.equal(art.tasks.size,0);
  const second=e.api.open();art.loaded();await settle();
  e.ack(e.requests[1],{...e.state,careers:[]});await settle();art.paint();
  assert.equal(e.get('.box-paper-meter').textContent,'67%');
  e.ack(e.requests[2],e.state);await second;
  label(e,'足球小将').click();art.paint();e.scene();art.loaded();await settle();
  assert.equal(art.tasks.size,0);assert.equal(e.api.visible,false);
  assert.equal(e.requests.length,3);assert.ok(e.requests.every(r=>!r.options.method));
});

test('服务器已返回进行中的课程，等图时取消既不结束课程也不结算',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs');
  const catalog=professionCatalog(),e=setup(catalog);
  const art=require('./helpers/paper-loading.cjs')(e.context);
  const launch=e.api.open();
  await settle();e.requests[0].resolve(catalog);await settle();
  const active={id:'current',courseId:'chef-food',lesson:0,startedAt:100000,readyAt:108000,ready:false};
  e.ack(e.requests[1],{...e.state,active});await settle();
  art.paint();e.tick(9000);await settle();
  await e.api.close();await launch;
  assert.equal(e.api.visible,false);assert.equal(art.tasks.size,0);
  assert.equal(e.requests.length,2);assert.ok(e.requests.every(r=>!r.options.method));
});

test('停球、传球和任意球的三个球场分镜随课程变化，片段重温不写入学习记录',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs');
  const catalog=professionCatalog(),seen=new Set();
  for(const id of ['football-stop','football-pass','football-free-kick']){
    const row=catalog.courses.find(item=>item.id===id);
    const e=setup(catalog),state=changed(e.state,id,{completed:row.total,unlocked:true});
    await e.load(state);e.api.showCareer('football');
    const next=label(e,'重温'+row.title);
    assert.ok(next);assert.ok(row.materials.every(m=>next.parentNode.textContent.includes(m.name)));
    next.click();label(e,'重新播放'+row.title).click();
    for(const [i,lesson] of row.lessons.entries()){
      const stage=e.get('.prof-football-stage');
      assert.equal(stage.dataset.drill,lesson.drill);assert.ok(stage.dataset.drill);
      seen.add(stage.dataset.drill);
      assert.equal(stage.dataset.playing,'true');assert.equal(e.get('video'),null);
      assert.equal(e.get('.prof-football-explanation').textContent,lesson.caption);
      assert.equal(e.get('.prof-drill-name').textContent,(i+1)+' / 5　'+lesson.title);
      assert.equal(!!e.get('.prof-drill-net'),id==='football-free-kick');
      assert.ok(e.get('.prof-drill-target'));
      e.tick(lesson.durationMs);await settle();
    }
    assert.ok(label(e,'重新播放'+row.title));assert.equal(e.requests.length,2);assert.equal(e.profile.coins,3000);
    assert.equal(e.get('.prof-football-stage').dataset.playing,'false');
  }
  assert.equal(seen.size,15);
});
test('后续足球课中途打开按已过时间续播；减弱动态仍保留图示与要领，切场停止计时',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),catalog=professionCatalog();
  for(const reduced of [false,true]){
    const e=setup(catalog);e.context.matchMedia=()=>({matches:reduced});
    const state=changed(e.state,'football-pass',{completed:1,unlocked:true});
    state.active={id:'pass-late',courseId:'football-pass',lesson:1,startedAt:97250,readyAt:105250};
    await e.load(state);
    const stage=e.get('.prof-football-stage');
    assert.equal(stage.dataset.playing,String(!reduced));
    const ball=e.get('.prof-football-ball');
    if(reduced)assert.equal(ball.animation,undefined);
    else assert.equal(ball.animation.options.delay,-2750);
    assert.equal(e.get('.prof-drill-name').textContent,'2 / 5　迎球回传');
    assert.match(e.get('.prof-football-explanation').textContent,/回传/);
    e.scene();e.tick(10000);await settle();
    assert.equal(e.get('.prof-football-stage'),null);assert.equal(e.requests.length,2);
  }
});

test('十五条球路在服务端时间内跑完，停在目标而不是瞬移回起点；减少动态时不启动动画',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs');
  const catalog=professionCatalog();
  for(const row of catalog.courses.filter(row=>row.lessons[0].drill)){
    for(const [lesson,step] of row.lessons.entries()){
      const e=setup(catalog),state=changed(e.state,row.id,{unlocked:true,completed:lesson});
      state.active={id:step.drill,courseId:row.id,lesson,startedAt:98500,readyAt:106500};
      await e.load(state);
      const {frames,options}=e.get('.prof-football-ball').animation;
      assert.equal(options.duration,step.durationMs);assert.equal(options.delay,-1500);
      assert.equal(frames[0].offset,0);assert.equal(frames.at(-1).offset,1);
      assert.ok(frames.some(f=>f.transform!==frames[0].transform));
      assert.equal(frames.at(-2).transform,frames.at(-1).transform);
      const expected=step.drill==='return'; // 迎球回传最终回到传球人脚下
      assert.equal(frames[0].transform===frames.at(-1).transform,expected);
      for(const node of e.get('.prof-football-stage').children.filter(x=>x.animation)){
        let offset=-1;
        for(const frame of node.animation.frames){
          assert.ok(frame.offset>=offset&&frame.offset<=1);offset=frame.offset;
          assert.doesNotMatch(frame.transform,/NaN|undefined/);
        }
      }
      e.scene();assert.equal(e.requests.length,2);
    }
  }
});

test('小厨师课堂选材：有图可点、答错能改，只有服务器能开课结算；到时自动揭晓',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),catalog=professionCatalog(),e=setup(catalog);
  const row=catalog.courses.find(c=>c.id==='chef-nutrition');
  const state=changed(changed(e.state,'chef-food',{completed:10}),row.id,{unlocked:true});
  await e.load(state);e.api.showCareer('chef');
  label(e,'学习营养从哪里来').click();
  assert.equal(e.get('.prof-lesson-film'),null);assert.equal(e.get('.prof-lesson-scene'),null);
  const choices=e.document.body.querySelectorAll('.prof-ingredient');
  assert.equal(choices.length,3);assert.equal(e.requests.length,2);
  const right=choices.find(c=>c.textContent===row.lessons[0].answer),wrong=choices.find(c=>c!==right);
  wrong.click();assert.equal(wrong.dataset.result,'retry');
  assert.match(e.get('.prof-chef-note').textContent,/再试试/);
  right.click();assert.equal(right.dataset.result,'right');
  assert.equal(e.get('.prof-chef-note').textContent,row.lessons[0].caption);
  assert.equal(e.requests.length,2);
  label(e,'开始学习本课').click();assert.equal(e.requests[2].options.body.action,'start');
  const active={id:'kitchen',courseId:row.id,lesson:0,startedAt:100000,readyAt:108000};
  e.ack(e.requests[2],{...state,active});await settle();
  assert.equal(e.get('.prof-lesson-tickets').children.length,5);
  const note=e.get('.prof-chef-note');wrong.click();assert.doesNotMatch(note.textContent,/再试试/);
  e.tick(6000);assert.equal(note.textContent,row.lessons[0].caption);
  e.tick(2001);await settle();assert.equal(e.requests[3].options.body.action,'finish');
  e.ack(e.requests[3],changed(state,row.id,{completed:1}));await settle();
  assert.equal(e.get('.prof-chef-question').textContent,row.lessons[1].title);
  assert.equal(e.profile.coins,3000);assert.equal(e.requests.length,4);
});

test('第九步可滚动到；重温全部四十道选材练习有图有字，重播无写入',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),catalog=professionCatalog(),e=setup(catalog);
  const rows=catalog.courses.filter(c=>c.professionId==='chef');
  await e.load(rows.reduce((s,row)=>changed(s,row.id,{completed:row.total,unlocked:true}),e.state));
  e.api.showCareer('chef');assert.equal(e.get('.prof-skill-list').children.length,9);
  assert.ok(e.get('.prof-skill-list').scrollTop>0);
  for(const row of rows.slice(1)){
    label(e,'重温'+row.title).click();
    assert.equal(e.get('.prof-ingredient'),null);label(e,'重新播放'+row.title).click();
    assert.equal(e.get('.prof-receipt'),null);
    for(const [i,lesson] of row.lessons.entries()){
      assert.equal(e.get('.prof-chef-question').textContent,lesson.title);
      const choices=e.document.body.querySelectorAll('.prof-ingredient');
      assert.equal(choices.length,3);
      for(const c of choices)assert.ok(c.children[0].style.backgroundImage);
      choices.find(c=>c.textContent===lesson.answer).click();
      assert.equal(e.get('.prof-chef-note').textContent,lesson.caption);
      assert.equal(e.get('.prof-lesson-tickets').children.length,5-i);
      e.tick(8000);
    }
    label(e,'学完了').click();
  }
  assert.equal(e.requests.length,2);assert.equal(e.profile.coins,3000);
});

test('厨师帽 · 从勋章回到有进行中课程的账号，优先恢复学习，不自动交卷或领帽',async()=>{
  const catalog=(await import('../server/profession-catalog.mjs')).professionCatalog(),e=setup(catalog);
  const opening=e.api.open('chef-hats');await settle();e.requests[0].resolve(catalog);await settle();
  e.ack(e.requests[1],{...e.state,hats:[{id:'10318',status:'locked'}],
    active:{id:'active-class',courseId:'chef-food',lesson:0,startedAt:100000,readyAt:108000,ready:false}});
  await opening;assert.equal(e.get('.prof-title-ribbon').textContent,'为何要吃饭');
  assert.equal(e.get('.prof-rack'),null);assert.equal(e.requests.length,2);
});
function kitchenShelf(e){
  label(e,'妙手小厨师').click();label(e,'查看妙手小厨师职业帽').click();
}
function stitch(e,names=['面团']){
  for(const name of names)label(e,'选'+name).click();
  label(e,'核对选材').click();
  for(const side of ['左','中','右'])label(e,'拼入'+side+'片').click();
}
async function chefModel(status='ready',name='小帮工'){
  const catalog=(await import('../server/profession-catalog.mjs')).professionCatalog(),e=setup(catalog);
  const hat=catalog.hats.find(h=>h.name===name);
  const state={...changed(e.state,hat.courseId,{completed:status==='locked'?0:catalog.courses.find(c=>c.id===hat.courseId).total}),
    hats:[{id:hat.id,status}]};
  if(status==='owned')e.profile.inventory.caps.push([Number(hat.id),name]);
  await e.load(state);kitchenShelf(e);label(e,(status==='ready'?'手工打造':'试拼帽样 · ')+name).click();
  return {e,hat,state};
}
test('厨师帽 · 从真实课程到职业勋章，再从工坊领同一顶帽。选错、拼错和取消不耗物，去背包只定位',async t=>{
  const {createStore}=await import('../server/store.mjs');
  const catalog=(await import('../server/profession-catalog.mjs')).professionCatalog();
  let now=Date.parse('2013-01-01T09:00:00+08:00');
  const store=createStore({filename:':memory:',now:()=>now,accountNumber:()=> '7123499'});t.after(()=>store.close());
  const {account}=store.createUser({name:'奶糖',passwordHash:'scrypt$test-only-sewing'});
  const act=b=>store.professionAction(account,b);
  for(let i=0;i<10;i++){
    const {session}=act({action:'start',courseId:'chef-food'});now+=180000;
    act({action:'finish',sessionId:session.id});
  }
  const initial=store.getProfessions(account),e=setup(catalog),seen=[];
  e.switchUser(initial.profile);
  e.context.BoxGame={openMedals:id=>seen.push(id)};
  const bag=e.document.createElement('button');bag.id='backpack';bag.addEventListener('click',()=>seen.push('bag'));e.document.body.append(bag);
  e.context.BoxInventory={locateHat:ids=>seen.push(...ids),materialPicture:(id,name)=>{
    const tile=e.document.createElement('span');tile.className='ingredient-'+id;return tile;
  }};
  await e.load(initial.professions);label(e,'妙手小厨师').click();label(e,'查看厨师职业勋章').click();
  assert.deepEqual(seen,['career']);assert.equal(e.api.visible,false);
  const arrival=e.api.open('chef-hats');await settle();e.ack(e.requests.at(-1),initial.professions);await arrival;
  assert.ok(e.get('.prof-rack'));assert.ok(label(e,'领取小帮工'));
  const open=label(e,'手工打造小帮工');open.click();open.click();
  assert.ok(e.get('.ingredient-71000030'));assert.ok(label(e,'核对选材').disabled);
  label(e,'选夸奖').click();assert.match(e.get('.prof-atelier-tip').textContent,/伙伴学厨/);
  label(e,'选盐').click();label(e,'核对选材').click();assert.match(e.get('.prof-atelier-tip').textContent,/面团/);
  label(e,'选盐').click();label(e,'选面团').click();label(e,'核对选材').click();
  assert.equal(e.get('.prof-fabric').style.backgroundSize,'300% 100%');
  label(e,'拼入右片').click();assert.match(e.get('.prof-atelier-tip').textContent,/先找左片/);
  label(e,'拼入左片').click();assert.ok(label(e,'拼入左片').disabled);
  label(e,'拼入中片').click();label(e,'拼入右片').click();
  label(e,'再想想').click();assert.ok(e.requests.every(r=>!r.options.method));
  label(e,'手工打造小帮工').click();stitch(e);
  const yes=label(e,'确认免费领取');yes.click();yes.click();
  const cmd=e.requests.at(-1),body=structuredClone(cmd.options.body);
  assert.equal(e.requests.filter(r=>r.options.method==='POST').length,1);
  assert.deepEqual(body,{action:'craftChefHat',owner:account,hatId:'10318',materials:['71000030'],parts:['left','center','right'],confirmed:true});
  const data=act(body);cmd.resolve(data);await settle();
  assert.equal(label(e,'确认免费领取'),undefined);assert.equal(e.profile.inventory.caps.at(-1)[0],'10318');
  assert.deepEqual(e.profile.inventory.items,initial.profile.inventory.items);assert.equal(e.profile.coins,initial.profile.coins);
  label(e,'去背包找帽子').click();await settle();
  assert.deepEqual(seen,['career','bag','10318']);assert.deepEqual(e.profile.outfit,initial.profile.outfit);
});
test('厨师帽 · 小小厨师帽先做也行，四料任意顺序，掉线后只核原单，旧回复不覆盖当前余额',async()=>{
  const {e,hat,state}=await chefModel('ready','小小厨师帽');
  label(e,'选香油').click();label(e,'核对选材').click();assert.match(e.get('.prof-atelier-tip').textContent,/还少 3 种/);
  stitch(e,['盐','面团','鲫鱼']);
  assert.equal(e.get('.prof-fabric').style.backgroundSize,'1500% 100%');
  label(e,'确认免费领取').click();const write=e.requests.at(-1);
  assert.deepEqual([...write.options.body.materials],['71000032','71000031','71000030','71000033']);
  write.reject(Error('掉线'));await settle();assert.ok(label(e,'核对原单'));
  label(e,'返回帽架').click();assert.equal(label(e,'领取小小厨师帽'),undefined);
  label(e,'核对小小厨师帽原单').click();const check=e.requests.at(-1);
  assert.deepEqual({...check.options.body},{action:'checkChefHat',owner:'REAL-1',hatId:'10319'});
  const owned={...state,hats:[{id:hat.id,status:'owned'}]};
  const profile={...e.profile,inventory:{items:[],caps:[[hat.id,hat.name,0,'Infinity','career-v1']]},revision:1};
  e.switchUser({...profile,coins:9000,revision:2});
  e.ack(check,owned,{hat,profile,replayed:true,receiptId:require('node:crypto').randomUUID()});await settle();
  assert.equal(e.profile.coins,9000);assert.match(e.get('.prof-atelier-tip').textContent,/核对原领取记录/);
  assert.equal(e.requests.filter(r=>r.options.body?.action==='craftChefHat').length,1);
});
test('厨师帽 · 旧帽、旧赠礼、寄售和未毕业可以试拼，无法补发，满包也拦截',async()=>{
  for(const state of ['owned','claimed','reserved','locked']){
    const {e}=await chefModel(state);stitch(e);
    assert.equal(label(e,'确认免费领取'),undefined);
    assert.equal(!!label(e,'去背包找帽子'),state==='owned');
    if(state==='locked'){label(e,'继续学习').click();assert.equal(e.get('.prof-title-ribbon').textContent,'为何要吃饭');}
    assert.equal(e.requests.length,2);
  }
  const {e}=await chefModel();e.profile.inventory.caps=Array(10000).fill(['other','旧帽']);stitch(e);
  assert.ok(label(e,'确认免费领取').disabled);assert.match(e.get('.prof-atelier-tip').textContent,/背包已满/);
});
test('厨师帽 · 错帽、冒用他号或没有实物的首单只能核对，查无不代发',async()=>{
  for(const problem of ['id','owner','bag','received']){
    const {e,hat,state}=await chefModel();stitch(e);label(e,'确认免费领取').click();
    const p={...e.profile,revision:1,inventory:{caps:[[hat.id,hat.name,0,'Infinity','career-v1']],items:[]}};
    if(problem==='bag')p.inventory.caps=[];
    if(problem==='owner')p.account='another';
    const issued={...state,hats:[{id:hat.id,status:'owned'}]};
    e.ack(e.requests.at(-1),issued,{hat:problem==='id'?{...hat,id:'10319'}:hat,profile:p,replayed:false,
       receiptId:problem==='received'?'bad':require('node:crypto').randomUUID()});await settle();
    assert.equal(e.profile.revision,0);label(e,'核对原单').click();
    e.requests.at(-1).reject(Object.assign(Error('尚未领帽'),{status:409,code:'CHEF_HAT_MISSING'}));await settle();
    assert.match(e.get('.prof-atelier-tip').textContent,/没有查到/);assert.equal(e.requests.length,4);
    label(e,'重读帽架').click();await settle();const refresh=e.requests.at(-1);
    assert.equal(refresh.url,'/api/professions');e.ack(refresh,state);await settle();
    assert.ok(label(e,'领取小帮工'));assert.equal(e.requests.length,5);
  }
});
test('厨师帽 · 关窗或切场后的迟到回复不重开、换站可查原单，换号不见他人请求',async()=>{
  for(const switched of [false,true]){
    const {e,hat,state}=await chefModel();stitch(e);label(e,'确认免费领取').click();const first=e.requests.at(-1);
    e.scene();assert.equal(e.api.visible,false);
    const p={...e.profile,server:2,scene:'town',account:switched?'REAL-2':'REAL-1'};
    e.switchUser(p);
    const again=e.api.open('chef-hats');await settle();
    const next={...state,owner:{...state.owner,account:p.account}};
    e.ack(e.requests.at(-1),next);await again;
    e.ack(first,state,{hat,replayed:true,alreadyOwned:true});await settle();
    assert.ok(e.get('.prof-rack'));assert.equal(!!label(e,'核对小帮工原单'),!switched);
    if(switched)continue;
    label(e,'核对小帮工原单').click();assert.equal(e.requests.at(-1).options.body.action,'checkChefHat');
    e.ack(e.requests.at(-1),{...next,hats:[{id:hat.id,status:'claimed'}]},{hat,profile:p,replayed:true,alreadyOwned:true});await settle();
    assert.match(e.get('.prof-atelier-tip').textContent,/旧帽或赠礼/);assert.equal(label(e,'去背包找帽子'),undefined);
  }
});

test('职业帽衣架：主动查看与领取、服务器确认、重复点击与换号保护，未完成提示具体课程',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),cat=professionCatalog(),e=setup(cat);
  const state={...changed(e.state,'chef-food',{completed:10}),hats:[
    {id:'10318',status:'ready'},{id:'10319',status:'locked'}
  ]};
  await e.load(state);label(e,'妙手小厨师').click();assert.equal(e.requests.length,2);
  label(e,'查看妙手小厨师职业帽').click();assert.equal(e.get('.prof-skill-list'),null);
  assert.match(e.get('.prof-rack').textContent,/小帮工.*小小厨师帽.*小厨师开餐啦/);
  assert.equal(label(e,'领取小小厨师帽'),undefined);assert.equal(e.requests.length,2);
  const pictures=e.document.body.querySelectorAll('.prof-hat-art');
  assert.match(pictures[0].style.backgroundImage,/custom\/10318\/s\.png/);
  assert.equal(pictures[1].style.backgroundSize,'500% 100%');
  const [w,h]=[pictures[1].style.width,pictures[1].style.height].map(parseFloat);
  assert.ok(Math.abs(w/h-78/66)<1e-6&&w<=146&&h<=84);
  const get=label(e,'领取小帮工');get.click();get.click();
  assert.equal(e.requests.length,3);assert.deepEqual({...e.requests[2].options.body},{action:'claimHat',hatId:'10318'});
  assert.equal(e.profile.inventory.caps.length,0);
  const accepted={...state,hats:[{id:'10318',status:'owned'},state.hats[1]]};
  const profile={...e.profile,revision:1,inventory:{caps:[['10318','小帮工',0,'Infinity','career-v1']],items:[]}};
  e.ack(e.requests[2],accepted,{profile,hat:{id:'10318'},message:'小帮工已放入背包'});await settle();
  assert.equal(label(e,'领取小帮工'),undefined);assert.match(e.get('.prof-rack').textContent,/已拥有/);
  assert.equal(e.profile.inventory.caps.length,1);
  label(e,'返回妙手小厨师课程').click();assert.ok(e.get('.prof-skill-list'));
  get.click();assert.equal(e.requests.length,3);
  e.switchUser({...profile,account:'REAL-2'});assert.equal(e.api.visible,false);
});
test('职业帽衣架：足球三款都有单独图标和领取状态；寄售和已领不能再领',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),cat=professionCatalog(),e=setup(cat);
  await e.load({...e.state,hats:['reserved','ready','claimed'].map((status,i)=>({status,id:String(10315+i)}))});
  label(e,'足球小将').click();label(e,'查看足球小将职业帽').click();
  const rows=e.document.body.querySelectorAll('.prof-hat');
  assert.equal(rows.length,3);
  assert.ok(rows.every(r=>r.querySelector('.prof-hat-art').style.backgroundImage));
  assert.equal(label(e,'领取探戈12'),undefined);assert.equal(label(e,'领取飞火流星'),undefined);
  assert.ok(label(e,'领取巴萨队服'));assert.equal(e.requests.length,2);
  label(e,'关闭职业窗口').click();assert.equal(e.api.visible,false);
  label(e,'领取巴萨队服')?.click();assert.equal(e.requests.length,2);
});

test('实习需亲自答题，连看和长时间等待不作答，棋盘落子、换答案、暂停和退出可用',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog()),s=await e.load({...e.state,continuous:true});
  label(e,'游戏达人').click();label(e,'学习五子连珠').click();
  assert.equal(e.requests[2].options.body.courseId,'gamer-grid');
  const active={...s,active:{id:'lesson-one',courseId:'gamer-grid',lesson:0,readyAt:100000,startedAt:100000,ready:true}};
  e.ack(e.requests[2],active);await settle();e.tick(99999);await settle();
  assert.equal(e.requests.length,3);assert.equal(label(e,'连看'),undefined);
  assert.equal(e.get('.prof-practice-grid').children.length,49);
  const stale=label(e,'选择A');stale.click();stale.click();
  assert.equal(e.requests.length,4);assert.equal(e.requests[3].options.body.choice,0);
  e.ack(e.requests[3],active,{practiceCorrect:false,message:'再试试'});await settle();
  assert.match(e.get('.prof-practice-status').textContent,/再试试/);stale.click();assert.equal(e.requests.length,4);
  label(e,'落子 B，第4行第4列').click();
  assert.deepEqual({...e.requests[4].options.body},{action:'finish',sessionId:'lesson-one',choice:1});
  const passed=changed(s,'gamer-grid',{completed:1});
  e.ack(e.requests[4],passed,{outcome:{courseId:'gamer-grid',completed:1,lesson:0,choice:1,why:'横向连线'}});await settle();
  e.tick(5000);await settle();assert.equal(e.requests.length,5);
  assert.match(e.get('.prof-practice-status').textContent,/横向连线/);assert.ok(label(e,'选择B').disabled);
  label(e,'下一题').click();e.ack(e.requests[5],{...passed,active:{...active.active,id:'two',lesson:1}});await settle();
  label(e,'暂停实习').click();assert.deepEqual({...e.requests[6].options.body},{action:'stop',sessionId:'two'});
  e.ack(e.requests[6],passed);await settle();assert.match(e.get('.prof-skill-copy').textContent,/1 \/ 5/);
  label(e,'返回职业总览').click();label(e,'白衣小天使').click();assert.ok(label(e,'学习陪伴精灵'));
});
test('实习在重开时恢复本人题，毕业后只翻阅解法，不再次开课',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),catalog=professionCatalog(),e=setup(catalog);
  await e.load({...e.state,active:{id:'answer',courseId:'angel-care',lesson:0,ready:true}});
  assert.ok(label(e,'选择放入背包'));e.tick(10000);assert.equal(e.requests.length,2);
  e.scene();assert.equal(e.api.visible,false);
  const r=setup(catalog),review=[0,1,2,1,0].map((choice,i)=>({choice,why:'解法'+i}));
  await r.load(changed(r.state,'angel-care',{completed:5,review}));
  label(r,'白衣小天使').click();label(r,'重温陪伴精灵').click();assert.ok(label(r,'上一题').disabled);
  label(r,'下一题').click();assert.match(r.get('.prof-practice-status').textContent,/解法1/);
  assert.equal(label(r,'选择5 个').dataset.right,'true');label(r,'上一题').click();assert.match(r.get('.prof-practice-status').textContent,/解法0/);
  for(let i=0;i<4;i++)label(r,'下一题').click();assert.equal(label(r,'下一题').disabled,true);
  label(r,'返回课程').click();assert.ok(label(r,'重温陪伴精灵'));assert.equal(r.requests.length,2);
});

test('五子连珠的棋子图形固定在对应格内，不被文字行高挤到下一行',()=>{
  const css=fs.readFileSync(path.join(__dirname,'../public/legacy/local-professions.css'),'utf8');
  assert.match(css,/\.prof-practice-grid \[data-cell=X\],\.prof-practice-grid \[data-cell=O\]\{position:relative;[^}]*line-height:0/);
  assert.match(css,/\[data-cell=X\]:after,\.prof-practice-grid \[data-cell=O\]:after\{[^}]*position:absolute;left:3px;top:3px/);
});

test('活力独立倒数，零点补满，片段不中断；连看耗尽后不偷偷续课',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog());
  const vitality={value:1,max:20,perLesson:1,recoveryMs:180000,nextAt:280000,resetAt:360000};
  const state=await e.load({...e.state,continuous:true,vitality});
  assert.match(e.get('.prof-vitality').textContent,/活力 1\/20.*3:00/);
  e.api.showCareer('football');assert.match(e.get('.prof-skill-fee').textContent,/活力 1/);
  label(e,'学习颠球').click();const start=e.requests.at(-1);
  assert.equal(start.options.body.lesson,0);
  const inClass={...state,vitality:{...vitality,value:0},active:{courseId:'football-juggle',id:'juggle',lesson:0,startedAt:100000,readyAt:108000}};
  e.ack(start,inClass);await settle();
  const screen=e.get('.prof-lesson-screen');e.tick(3000);assert.equal(screen,e.get('.prof-lesson-screen'));
  assert.match(e.get('.prof-vitality').textContent,/2:57/);e.tick(5000);await settle();
  assert.equal(e.requests.at(-1).options.body.action,'finish');
  e.ack(e.requests.at(-1),changed({...inClass,active:null},'football-juggle',{completed:1}));await settle();
  assert.equal(e.requests.length,4);assert.match(e.get('.prof-notice').textContent,/连看已暂停/);
  e.tick(172000);assert.match(e.get('.prof-vitality').textContent,/活力 1\/20.*1:20 补满/);
  e.tick(80000);assert.match(e.get('.prof-vitality').textContent,/活力 20\/20.*已满/);
  assert.equal(e.requests.length,4);
  label(e,'开始学习本课').click();assert.equal(e.requests.at(-1).options.body.lesson,1);
  e.requests.at(-1).reject(Object.assign(Error('进度变化'),{code:'LESSON_CHANGED'}));
  await settle();assert.equal(e.requests.at(-1).url,'/api/professions');
});

async function cardFixture(){
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog()),orders=[],receipts=[];
  const id='6ef6c6e3-abfc-408a-b332-b8ee5c14cd9f',ticket='1500000-370000-2-18',balance={balance:3};
  const validity={value:18,max:20,perLesson:1,recoveryMs:180000,nextAt:280000,resetAt:370000,refill:{ticket,price:1,quantity:2}};
  const state={...e.state,vitality:validity,citizen:{level:3,xp:475,levelStartXp:400,nextLevelXp:800,daily:{sport:2,skill:0,care:0}}};
  let pending=0,counter=0;
  e.context.BoxCrystals={capture:()=>({account:'REAL-1'}),state:{canTrade:true},refresh:async()=>balance,
    uuid(){counter++;return id;},reserveOperation(key){orders.push(key);pending++;return ()=>pending--;},
    accept(data){receipts.push(data.receipt);return true;}};
  const opened=e.api.openStatus();await settle();e.requests[0].resolve(professionCatalog());await settle();
  e.ack(e.requests[1],state);await opened;
  async function quote(){e.get('.prof-status-buy').click();assert.equal(e.requests.at(-1).url,'/api/professions');e.ack(e.requests.at(-1),state);await settle();}
  return {e,id,ticket,balance,state,quote,orders,receipts,get pending(){return pending;},get counter(){return counter;}};
}
test('公民卡显示实际等级、进度和今日状态。帮助与取消不发购买请求，恢复后旧报价作废',async()=>{
  const {e,quote,state,balance,orders}=await cardFixture();
  assert.match(e.get('.prof-status-name').textContent,/Lv3/);
  assert.equal(e.get('.prof-status-track').textContent,'475/800');assert.equal(e.get('.prof-status-track').children[0].style.width,'18.75%');
  assert.match(e.get('.prof-status-grade').textContent,/初露身手/);
  assert.match(e.get('.prof-status-count').textContent,/18\/20/);
  label(e,'活力帮助').click();assert.match(e.get('.prof-status-detail').textContent,/不重复扣/);label(e,'知道了').click();
  label(e,'状态帮助').click();assert.match(e.get('.prof-status-detail').textContent,/本地规则/);label(e,'知道了').click();
  assert.equal(e.requests.length,2);balance.balance=0;await quote();
  assert.match(e.get('.prof-status-detail').textContent,/盒晶不足/);assert.equal(e.get('.prof-status-confirm'),null);
  label(e,'取消购买').click();balance.balance=2;await quote();const prior=e.get('.prof-status-confirm');
  e.tick(180000);prior.click();assert.equal(e.requests.at(-1).url,'/api/professions');assert.equal(e.get('.prof-status-confirm'),null);
  e.ack(e.requests.at(-1),{...state,vitality:{...state.vitality,value:19,nextAt:370000,refill:null}});await settle();
  assert.match(e.get('.prof-status-count').textContent,/19\/20/);
  assert.equal(orders.length,0);assert.equal(e.requests.filter(r=>r.options.method==='POST').length,0);
});
test('从公民卡补充活力须明确确认、只扣一次；超时后核对同一请求，不接受过期身份的回包',async()=>{
  const x=await cardFixture(),{e,quote,state,orders,ticket,id,receipts}=x;
  await quote();const click=e.get('.prof-status-confirm');click.click();click.click();
  assert.equal(x.pending,1);assert.equal(orders.length,1);
  const request=e.requests.at(-1);
  assert.deepEqual({...request.options.body},{action:'refill',ticket,currency:'crystals',price:1,requestId:id});
  request.reject(Error('暂时无法连接'));await settle();assert.equal(x.pending,0);
  assert.equal(e.requests.at(-1).url,'/api/professions');e.ack(e.requests.at(-1),state);await settle();
  await quote();label(e,'确认花 1 盒晶').click();assert.equal(x.counter,1);
  const result={message:'活力已补满',boxCrystals:{balance:2},receipt:{kind:'shopPurchase',requestId:id,itemId:'profession:vitality:'+ticket,currency:'crystals',crystalsSpent:1,balanceBefore:3,balanceAfter:2}};
  e.ack(e.requests.at(-1),{...state,vitality:{...state.vitality,value:20,nextAt:null,refill:null}},result);await settle();
  assert.equal(receipts.length,1);assert.equal(x.pending,0);assert.equal(e.get('.prof-status-buy').disabled,true);
  assert.match(e.get('.prof-status-count').textContent,/20\/20/);
  label(e,'关闭公民状态').click();assert.equal(e.api.visible,false);
  const second=await cardFixture();await second.quote();second.e.get('.prof-status-confirm').click();
  second.e.scene();second.e.ack(second.e.requests.at(-1),state,result);await settle();
  assert.equal(second.e.api.visible,false);assert.equal(second.pending,0);assert.equal(second.receipts.length,0);
});

test('足球后四步共二十课，轨迹和终点各异，带球过桩、拦截、争顶和补射均可整段重看',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs');
  const catalog=professionCatalog(),names=new Set(),paths=new Set();
  for(const skill of ['dribble','tackle','header','shoot']){
    const e=setup(catalog),id='football-'+skill,row=catalog.courses.find(c=>c.id===id);
    await e.load(changed(e.state,id,{completed:5,unlocked:true}));e.api.showCareer('football');
    label(e,'重温'+row.title).click();label(e,'重新播放'+row.title).click();
    for(const [i,lesson] of row.lessons.entries()){
      const stage=e.get('.prof-football-stage');
      assert.equal(stage.dataset.skill,skill);assert.equal(stage.dataset.drill,lesson.drill);
      assert.equal(e.get('.prof-football-explanation').textContent,lesson.caption);
      assert.equal(e.get('.prof-drill-name').textContent,(i+1)+' / 5　'+lesson.title);
      assert.equal(!!e.get('.prof-drill-net'),skill==='shoot'||lesson.drill==='glance');
      if(lesson.drill==='weave')assert.equal(stage.querySelectorAll('.prof-drill-cone').length,3);
      assert.equal(!!e.get('.prof-tackle-track'),skill==='tackle');
      assert.equal(!!e.get('.prof-header-spot'),skill==='header');
      names.add(lesson.title);const frames=e.get('.prof-football-ball').animation.frames;
      paths.add(JSON.stringify(frames));
      for(const actor of [e.get('.prof-football-hero'),e.get('.prof-football-ball'),e.get('.prof-drill-shadow')]){
        const {frames,options}=actor.animation;assert.equal(options.duration,8000);
        assert.equal(frames[0].offset,0);assert.equal(frames.at(-1).offset,1);
        for(const [k,f] of frames.entries()){
          assert.ok(!k||f.offset>frames[k-1].offset);assert.doesNotMatch(f.transform,/NaN|undefined/);
        }
      }
      e.tick(lesson.durationMs);await settle();
    }
    assert.equal(e.requests.length,2);assert.equal(e.get('.prof-football-stage').dataset.playing,'false');
  }
  assert.equal(names.size,20);assert.equal(paths.size,20);
});

test('职业勋章往返，去学只选中课程不自动开课，旧入口不重复打开',async()=>{
  const catalog=(await import('../server/profession-catalog.mjs')).professionCatalog();
  const e=setup(catalog),calls=[];e.context.BoxGame={openMedals:page=>calls.push(page)};
  const state=await e.load();const wall=label(e,'查看职业勋章');wall.click();wall.click();
  assert.deepEqual(calls,['career']);assert.equal(e.api.visible,false);
  const opened=e.api.open('chef');await settle();e.ack(e.requests.at(-1),state);await opened;
  assert.equal(e.get('.prof-title-ribbon').textContent,'妙手小厨师Lv1');
  assert.ok(e.requests.every(r=>!r.options.method));assert.ok(label(e,'学习为何要吃饭'));
});

test('第二排小赛车手保留八格布局与本地实习说明；去车库只跳一次，不提交学习进度',async()=>{
  const {professionCatalog}=await import('../server/profession-catalog.mjs'),e=setup(professionCatalog()),visits=[];
  e.context.BoxSocial={goHome:opts=>visits.push(opts.scene)};
  await e.load();
  const grid=e.get('.prof-card-grid'),card=label(e,'小赛车手');
  assert.equal(grid.children[4],card);assert.equal(grid.children.length,8);
  assert.ok(card.querySelector('.prof-racer-art'));assert.equal(card.querySelector('.prof-racer-tag').textContent,'本地实习');
  assert.ok(label(e,'未开放职业 3').disabled);assert.equal(label(e,'未开放职业 4'),undefined);
  card.click();assert.ok(label(e,'学习车库报到'));
  const garage=label(e,'前往我的跑跑车库');garage.click();garage.click();
  assert.deepEqual(visits,['garage']);assert.equal(e.requests.length,2);assert.equal(e.api.visible,false);
});
