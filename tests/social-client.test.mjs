import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import garageHarness from './helpers/garage-client-harness.cjs';

const source=readFileSync(new URL('../public/legacy/local-social.js',import.meta.url),'utf8');
const kuntaCardSource=readFileSync(new URL('../public/legacy/local-kunta-card.js',import.meta.url),'utf8');
const settled=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
function environment(initial={}){
  const requests=[],scenes=[],owners=[],farmOwners=[],garageOwners=[],navigations=[],listeners={},timers=new Map();let timer=0,profile={account:'1001',name:'测试盒子',revision:1,server:1,scene:'coffee2',coins:3000,inventory:{furniture:[]},...initial};
  const descendants=element=>element.children.flatMap(child=>[child,...descendants(child)]);
  function simple(element,selector){if(selector.startsWith('#'))return element.id===selector.slice(1);if(selector.startsWith('.'))return element.className.split(/\s+/).includes(selector.slice(1));return element.tagName===selector;}
  function matches(element,selector){return selector.split(',').some(part=>{const tokens=part.trim().split(/\s+/);if(!simple(element,tokens.pop()))return false;let parent=element.parentNode;while(tokens.length){const token=tokens.pop();while(parent&&!simple(parent,token))parent=parent.parentNode;if(!parent)return false;parent=parent.parentNode;}return true;});}
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.parentNode=null;this.id='';this.className='';this.style={};this.dataset={};this.hidden=false;this.disabled=false;this.value='';this.text='';this.attributes={};this.events={};this.classList={toggle:(name,force)=>{const names=this.className.split(/\s+/).filter(Boolean),found=names.includes(name);if(force===undefined)force=!found;this.className=(force?[...new Set([...names,name])]:names.filter(value=>value!==name)).join(' ');return force;}};}
    get textContent(){return this.text+this.children.map(child=>child.textContent).join('');}
    set textContent(value){this.text=String(value);this.replaceChildren();}
    append(...children){for(const child of children){child.parentNode=this;this.children.push(child);}}
    replaceChildren(...children){this.children.forEach(child=>child.parentNode=null);this.children=[];this.append(...children);}
    insertBefore(child,before){child.parentNode=this;const index=this.children.indexOf(before);if(index<0)this.children.push(child);else this.children.splice(index,0,child);}
    remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
    setAttribute(key,value){this.attributes[key]=String(value);}
    getAttribute(key){return this.attributes[key]??null;}
    addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
    querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
    querySelectorAll(selector){return descendants(this).filter(child=>matches(child,selector));}
    closest(selector){for(let child=this;child;child=child.parentNode)if(matches(child,selector))return child;return null;}
    contains(target){return target===this||descendants(this).includes(target);}
    getBoundingClientRect(){return {left:0,top:0,bottom:100,width:1024,height:630};}
    focus(){document.activeElement=this;}
    click(){if(this.disabled)return;const event={target:this,currentTarget:this,stopPropagation(){},preventDefault(){}};this.onclick?.(event);for(const fn of this.events.click||[])fn(event);}
  }
  const body=new Element('body'),map=new Element('div');map.id='mapContainer';body.append(map);
  function add(tag,className,id,parent=map){const element=new Element(tag);element.className=className||'';element.id=id||'';parent.append(element);return element;}
  const panel=add('div','','maimai');panel.style.display='none';const head=add('div','dragTitle','',panel);add('div','close','',head);const wrap=add('div','mm-wrap','',panel),find=add('div','mm-find','',wrap);add('input','mm-q','',find);add('div','mm-list','',wrap);const foot=add('div','mm-foot','',wrap);add('div','mm-findbtn','',foot);add('span','mm-ico-flower','',foot);add('span','mm-ico-parrot','',foot);
  const toolbar=add('div','','menu');add('span','mm-badge','',toolbar);for(const id of ['doorNo','doorNoE','farmData','garageData'])add('div','',id);
  const document={body,activeElement:null,createElement:tag=>new Element(tag),createTextNode:value=>{const text=new Element('#text');text.text=String(value);return text;},querySelector:selector=>body.querySelector(selector),addEventListener(type,fn){(listeners['document:'+type]??=[]).push(fn);}};
  function emit(type,detail){for(const fn of listeners[type]||[])fn({detail});}
  function adopt(value){if(value.account===profile.account&&value.revision<profile.revision)return profile;profile=value;context.BoxGame.profile=value;emit('box:profile',value);return value;}
  const context={document,console,getComputedStyle:element=>element.style,setTimeout(fn){const id=++timer;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id),addEventListener(type,fn){(listeners[type]??=[]).push(fn);},BoxGame:{profile},BoxHome:{setOwner:owner=>owners.push(owner)},BoxFarm:{setOwner:owner=>farmOwners.push(owner)},BoxGarageGrowth:{setOwner:owner=>garageOwners.push(owner)},BoxOnline:{rejoin(){scenes.push('rejoin');}},BoxScenes:{current:profile.scene,load(scene){this.current=scene;scenes.push(scene);emit('box:scenechanged',{id:scene});}},BoxAPI:{getProfile:()=>profile,adopt,request:(url,options={})=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject})).then(data=>{if(data.profile&&options.adoptProfile!==false)adopt(data.profile);return data;})}};
  context.window=context;vm.runInNewContext(kuntaCardSource,context);
  vm.runInNewContext(source,context);
  return {api:context.BoxSocial,context,requests,scenes,owners,farmOwners,garageOwners,navigations,get profile(){return profile;},emit,adopt,get:selector=>document.querySelector(selector),ack:(request,data)=>request.resolve(data),
    deferScenes(){
      const commit=context.BoxScenes.load.bind(context.BoxScenes);
      const prepare=(scene,options={})=>{let resolve;const job={scene,options,promise:new Promise(done=>resolve=done),finish(success=true){if(job.ended)return false;job.ended=true;const entered=success&&options.beforeCommit?.()!==false;if(entered){commit(scene);options.onReady?.();}resolve(entered);return entered;}};navigations.push(job);return job;};
      context.BoxScenes.navigate=(scene,options)=>prepare(scene,options).promise;
      context.BoxScenes.load=(scene,options)=>{if(!options)return commit(scene);prepare(scene,options);return true;};
    },
    tick(){const pending=[...timers.values()];timers.clear();pending.forEach(fn=>fn());},async init(data={}){await context.BoxSocial.init({profile});const request=requests.at(-1);if(request?.url==='/api/friends')request.resolve({friends:[],incoming:[],outgoing:[],blocks:[],revision:0,limit:200,...data});await settled();}};
}
const user=(account,name,online=false,server=1)=>({account,name,presence:{online,server,scene:'home',owner:account}});
const incoming={id:7,sender:{account:'1002',name:'实际好友'},recipient:{account:'1001',name:'测试盒子'},state:'pending'};
function button(e,label,selector='#maimai'){return e.get(selector).querySelectorAll('button').find(element=>element.textContent===label);}
function expandFriends(e){
  const header=e.get('.mm-list').querySelectorAll('.mm-grp-h').find(b=>b.dataset.group==='f');
  if(header.getAttribute('aria-expanded')!=='true')header.click();
}
const body=request=>JSON.parse(JSON.stringify(request.options.body));

test('native friend notebook starts empty; actual search and add wait for server acknowledgement',async()=>{
  const e=environment();await e.init();assert.match(e.get('.mm-list').textContent,/默认好友 \[0\/0\]/);assert.equal(e.api.friends.length,0);
  e.get('.mm-q').value='1002';e.get('.mm-findbtn').click();assert.equal(e.requests.at(-1).url,'/api/friends/search?q=1002');
  e.ack(e.requests.at(-1),{users:[{...user('1002','<img src=x>'),relation:'none'}]});await settled();assert.match(e.get('.mm-list').textContent,/<img src=x>/);assert.equal(e.get('.mm-list').querySelectorAll('img').length,0);
  button(e,'加好友').click();const request=e.requests.at(-1);assert.equal(request.url,'/api/friends/request');assert.deepEqual(body(request),{target:'1002'});assert.equal(e.api.friends.length,0);assert.equal(button(e,'加好友').disabled,true);
  e.ack(request,{message:'好友申请已发送'});await settled();assert.equal(e.requests.at(-1).url,'/api/friends');
  e.ack(e.requests.at(-1),{friends:[],incoming:[],outgoing:[{...incoming,sender:incoming.recipient,recipient:incoming.sender}],blocks:[],revision:1});await settled();assert.equal(button(e,'等待同意').disabled,true);assert.equal(e.api.friends.length,0);
});

test('incoming decisions use the request identity and denied acceptance does not manufacture a friend',async()=>{
  const e=environment();await e.init({incoming:[incoming]});assert.equal(e.get('.mm-badge').textContent,'1');button(e,'同意').click();
  const request=e.requests.at(-1);assert.deepEqual(body(request),{requestId:7,decision:'accept'});assert.equal(request.url,'/api/friends/respond');assert.equal(e.api.friends.length,0);
  const before=e.requests.length;button(e,'同意').click();assert.equal(e.requests.length,before);
  request.reject(Error('好友名单已满'));await settled();e.ack(e.requests.at(-1),{friends:[],incoming:[incoming],outgoing:[],blocks:[],revision:0});await settled();
  assert.equal(e.api.friends.length,0);assert.match(e.get('.social-status').textContent,/好友名单已满/);assert.equal(button(e,'同意').disabled,false);
});

test('visiting uses the actual owner and online server; house/farm doors retain owner and going home clears it',async()=>{
  const e=environment();await e.init({friends:[user('1002','实际好友',true,2)],revision:2});expandFriends(e);button(e,'拜访').click();button(e,'参观小家','.social-menu').click();
  const visit=e.requests.at(-1);assert.equal(visit.url,'/api/friends/visit?owner=1002&scene=home');assert.equal(e.api.ownerForScene('home'),'1001');
  e.ack(visit,{owner:{account:'1002',name:'实际好友'},ownerAccount:'1002',readOnly:true,presence:{online:true,server:2,scene:'home',owner:'1002'}});await settled();
  const station=e.requests.at(-1);assert.equal(station.url,'/api/station');assert.deepEqual(body(station),{server:2});assert.equal(e.scenes.length,0,'map waits for server switch');
  e.ack(station,{profile:{...e.profile,server:2,revision:2}});await settled();assert.equal(e.scenes.at(-1),'home');assert.equal(e.api.ownerForScene('home'),'1002');assert.equal(e.owners.at(-1),'1002');assert.equal(e.farmOwners.at(-1),'1002');assert.match(e.get('#socialVisitBanner').textContent,/实际好友/);assert.equal(e.get('#doorNo').textContent,'实际好友');
  e.context.BoxScenes.load('farm');assert.equal(e.api.ownerForScene('farm'),'1002');e.context.BoxScenes.load('mushroom1');assert.equal(e.api.ownerForScene('mushroom1'),'1002');assert.equal(e.api.ownerForScene('garage'),'1002');
  e.api.goHome();assert.equal(e.api.ownerForScene('home'),'1001');assert.equal(e.owners.at(-1),undefined);assert.equal(e.farmOwners.at(-1),undefined);assert.equal(e.get('#socialVisitBanner').hidden,true);
});

test('a late visit response cannot replace a newer host or undo a return to own home',async()=>{
  const e=environment();await e.init();const first=e.api.visit('1002','home'),old=e.requests.at(-1),second=e.api.visit('1003','farm'),latest=e.requests.at(-1);
  e.ack(latest,{owner:{account:'1003',name:'另一好友'},presence:{online:false}});await second;assert.equal(e.api.ownerForScene('farm'),'1003');assert.equal(e.scenes.at(-1),'farm');
  e.ack(old,{owner:{account:'1002',name:'迟到好友'},presence:{online:false}});assert.equal(await first,false);assert.equal(e.api.ownerForScene('farm'),'1003');
  const visiting=e.api.visit('1002','home'),pending=e.requests.at(-1);e.api.goHome();e.ack(pending,{owner:{account:'1002',name:'迟到好友'},presence:{online:false}});assert.equal(await visiting,false);assert.equal(e.api.ownerForScene('home'),'1001');assert.equal(e.scenes.at(-1),'home');
});

test('restored host is checked before bootstrap joins, and an expired friendship restores own ownership',async()=>{
  const e=environment({scene:'farm',visitOwner:'1002'}),initializing=e.api.init({profile:e.profile});
  assert.equal(e.requests.at(-1).url,'/api/friends/visit?owner=1002&scene=farm');e.ack(e.requests.at(-1),{owner:{account:'1002',name:'真实主人'},presence:{online:false}});await initializing;
  assert.equal(e.api.ownerForScene('farm'),'1002');assert.equal(e.owners.at(-1),'1002');e.ack(e.requests.at(-1),{friends:[user('1002','真实主人')],incoming:[],outgoing:[],blocks:[],revision:1});await settled();
  const denied=environment({scene:'farm',visitOwner:'1002'}),loading=denied.api.init({profile:denied.profile});denied.requests.at(-1).reject(Error('只有好友可以拜访'));await loading;assert.equal(denied.api.ownerForScene('farm'),'1001');assert.equal(denied.owners.at(-1),undefined);
});

test('friend notifications debounce reads, unknown presence cannot add a friend, and revocation returns home',async()=>{
  const e=environment();await e.init({friends:[user('1002','实际好友')],revision:2});const before=e.requests.length;
  e.api.onRealtime({type:'social-changed'});e.api.onRealtime({type:'social-changed'});e.tick();assert.equal(e.requests.length,before+1);e.ack(e.requests.at(-1),{friends:[user('1002','实际好友')],incoming:[],outgoing:[],blocks:[],revision:2});await settled();
  e.api.onRealtime({type:'social-presence',user:{account:'9999',online:true,server:1,scene:'home'}});assert.equal(e.api.friends.length,1);
  e.api.onRealtime({type:'social-presence',user:{account:'1002',online:true,server:2,scene:'home',owner:'1002'}});assert.match(e.get('.mm-list').textContent,/默认好友 \[1\/1\]/);
  const visiting=e.api.visit('1002','home');e.ack(e.requests.at(-1),{owner:{account:'1002',name:'实际好友'},presence:{online:false}});await visiting;assert.equal(e.api.ownerForScene('home'),'1002');
  e.api.onRealtime({type:'visit-revoked',owner:'1002',message:'好友关系已变化'});assert.equal(e.api.ownerForScene('home'),'1001');assert.equal(e.scenes.at(-1),'home');assert.equal(e.get('#socialVisitBanner').hidden,true);assert.match(e.get('.social-status').textContent,/好友关系已变化/);assert.equal(e.get('#maimai').style.display,'block','revocation reason remains visible in the native notebook');
});

test('garage menu waits for a real visit acknowledgement and keeps the same host across visitable scenes',async()=>{
  const e=environment();await e.init({friends:[user('1002','车库主人')],revision:2});expandFriends(e);button(e,'拜访').click();button(e,'参观车库','.social-menu').click();
  const request=e.requests.at(-1);assert.equal(request.url,'/api/friends/visit?owner=1002&scene=garage');assert.equal(e.api.ownerForScene('garage'),'1001');
  e.ack(request,{owner:{account:'1002',name:'车库主人'},readOnly:true,presence:{online:false}});await settled();
  assert.equal(e.scenes.at(-1),'garage');assert.equal(e.api.ownerForScene('garage'),'1002');assert.equal(e.garageOwners.at(-1),'1002');assert.equal(e.profile.account,'1001');assert.equal(e.profile.visitOwner,undefined);
  assert.equal(e.get('#garageData').textContent,'车库主人');assert.match(e.get('#socialVisitBanner').textContent,/正在拜访 车库主人 的车库/);
  e.context.BoxScenes.load('farm');assert.equal(e.api.ownerForScene('garage'),'1002');e.context.BoxScenes.load('garage');assert.match(e.get('#socialVisitBanner').textContent,/车库/);
  e.context.BoxScenes.load('coffee2');assert.equal(e.api.ownerForScene('garage'),'1001');assert.equal(e.garageOwners.at(-1),undefined);assert.equal(e.get('#socialVisitBanner').hidden,true);
});

test('garage saved visit restores only after permission check and a rejected restoration keeps the viewer owner',async()=>{
  const e=environment({scene:'garage',visitOwner:'1002'}),loading=e.api.init({profile:e.profile});
  assert.equal(e.requests.at(-1).url,'/api/friends/visit?owner=1002&scene=garage');assert.equal(e.api.ownerForScene('garage'),'1001');
  e.ack(e.requests.at(-1),{owner:{account:'1002',name:'恢复车库'},presence:{online:false}});await loading;e.api.sceneChanged('garage');
  assert.equal(e.api.ownerForScene('garage'),'1002');assert.equal(e.garageOwners.at(-1),'1002');assert.equal(e.get('#garageData').textContent,'恢复车库');
  const denied=environment({scene:'garage',visitOwner:'1002'}),failed=denied.api.init({profile:denied.profile});denied.requests.at(-1).reject(Error('只有好友可以拜访'));await failed;
  assert.equal(denied.api.ownerForScene('garage'),'1001');assert.equal(denied.garageOwners.at(-1),undefined);assert.equal(denied.profile.visitOwner,'1002','no fabricated profile persistence');
});

test('actual box:profile account change resets the Social host, notebook and stale visit/station controls',async()=>{
  const e=environment();await e.init({friends:[user('1002','旧好友')],revision:4});const first=e.api.visit('1002','garage');e.ack(e.requests.at(-1),{owner:{account:'1002',name:'旧好友'},presence:{online:false}});await first;
  assert.equal(e.api.ownerForScene('garage'),'1002');e.api.open();expandFriends(e);button(e,'拜访').click();const stale=button(e,'参观车库','.social-menu');
  const pending=e.api.visit('1003','garage'),visit=e.requests.at(-1);const next={...e.profile,account:'1009',name:'新本人',revision:0,coins:321,scene:'garage'};e.adopt(next);
  assert.equal(e.api.ownerForScene('garage'),'1009');assert.equal(e.api.owner.account,'1009');assert.equal(e.garageOwners.at(-1),undefined);assert.equal(e.api.friends.length,0);assert.equal(e.get('.social-menu'),null);assert.equal(e.get('#socialVisitBanner').hidden,true);assert.equal(e.get('#garageData').textContent,'新本人');
  const count=e.requests.length;stale.click();assert.equal(e.requests.length,count);e.ack(visit,{owner:{account:'1003',name:'迟到好友'},presence:{online:false}});assert.equal(await pending,false);assert.equal(e.api.ownerForScene('garage'),'1009');assert.equal(e.profile.coins,321);

  const stationVisit=e.api.visit('1002','garage'),start=e.requests.at(-1);e.ack(start,{owner:{account:'1002',name:'旧好友'},presence:{online:true,server:2}});await settled();const station=e.requests.at(-1);assert.equal(station.url,'/api/station');assert.equal(station.options.adoptProfile,false);
  e.adopt({...next,account:'1010',name:'另一本人',coins:456});e.ack(station,{profile:{...next,revision:5,server:2,coins:999}});assert.equal(await stationVisit,false);assert.equal(e.profile.account,'1010');assert.equal(e.profile.coins,456);assert.equal(e.api.ownerForScene('garage'),'1010');
});

test('garage visit leaves and revocation invalidate pending destinations and detached menu actions',async()=>{
  const e=environment();await e.init({friends:[user('1002','真实好友')],revision:2});expandFriends(e);button(e,'拜访').click();const stale=button(e,'参观车库','.social-menu');
  const pending=e.api.visit('1002','garage'),request=e.requests.at(-1);e.context.BoxScenes.load('coffee2');const count=e.requests.length;stale.click();assert.equal(e.requests.length,count);
  e.ack(request,{owner:{account:'1002',name:'迟到车库'},presence:{online:false}});assert.equal(await pending,false);assert.equal(e.scenes.at(-1),'coffee2');assert.equal(e.api.ownerForScene('garage'),'1001');
  const active=e.api.visit('1002','garage');e.ack(e.requests.at(-1),{owner:{account:'1002',name:'真实好友'},presence:{online:false}});await active;
  e.api.onRealtime({type:'visit-revoked',owner:'1002',message:'车库拜访关系已撤销'});assert.equal(e.scenes.at(-1),'home');assert.equal(e.api.ownerForScene('garage'),'1001');assert.equal(e.garageOwners.at(-1),undefined);assert.equal(e.get('#socialVisitBanner').hidden,true);assert.match(e.get('.social-status').textContent,/关系已撤销/);
});

test('late saved garage permission cannot restore an old host after an actual account profile event',async()=>{
  const e=environment({scene:'garage',visitOwner:'1002'}),loading=e.api.init({profile:e.profile}),request=e.requests.at(-1);
  e.adopt({...e.profile,account:'1009',name:'新本人',revision:0,visitOwner:'1009'});e.ack(request,{owner:{account:'1002',name:'旧恢复房主'},presence:{online:false}});await loading;
  assert.equal(e.api.ownerForScene('garage'),'1009');assert.equal(e.api.owner.account,'1009');assert.equal(e.garageOwners.at(-1),undefined);assert.equal(e.profile.account,'1009');
});

test('actual Social account event drives the official Garage owner guard and drops a held old-friend GET',async t=>{
  const e=environment({scene:'garage'});await e.init();const reads=[];
  // Both official modules retain their small existing DOM harnesses. Their
  // real owner getter, profile event and setOwner hook are connected here;
  // request payloads are controlled fixtures, not HTTP business acceptance.
  const garage=garageHarness.createGarageHarness({profile:e.profile,request:(url,options)=>new Promise(resolve=>reads.push({url,options,resolve}))});
  t.after(()=>garage.api.close());e.context.BoxGarageGrowth=garage.api;garage.context.BoxSocial=e.api;garage.context.BoxAPI.getProfile=()=>e.profile;garage.context.BoxAPI.adopt=e.adopt;
  e.context.addEventListener('box:profile',event=>garage.api.onProfile(event.detail));
  const visiting=e.api.visit('1002','garage');e.ack(e.requests.at(-1),{owner:{account:'1002',name:'旧好友车库'},presence:{online:false}});await visiting;
  garage.api.openCars();const old=reads.at(-1),oldProfile=e.profile;assert.equal(old.url,'/api/garage?owner=1002');
  e.adopt({...e.profile,account:'1009',name:'新本人',coins:432,revision:0,scene:'garage'});
  assert.equal(e.api.ownerForScene('garage'),'1009');assert.equal(garage.api.visible,false);assert.equal(garage.api.state,null);
  old.resolve({profile:oldProfile,garage:{owner:{account:'1002',name:'旧好友车库'},readOnly:true,cars:[]},readOnly:true});await settled();
  assert.equal(garage.api.visible,false);assert.equal(garage.api.state,null);assert.equal(e.profile.account,'1009');assert.equal(e.profile.coins,432);
  garage.api.openCars();assert.equal(reads.at(-1).url,'/api/garage');assert.equal(reads.at(-1).options.adoptProfile,false);
});

test('prepared visits retain the current host until commit and expose the destination owner before room listeners run',async()=>{
  const e=environment({scene:'farm'});await e.init();e.deferScenes();const joined=[];e.context.addEventListener('box:scenechanged',event=>joined.push(e.api.ownerForScene(event.detail.id)));
  const visiting=e.api.visit('1002','garage');e.ack(e.requests.at(-1),{owner:{account:'1002',name:'目标好友'},presence:{online:false}});await settled();
  assert.equal(e.navigations.length,1);assert.equal(e.context.BoxScenes.current,'farm');assert.equal(e.api.ownerForScene('farm'),'1001');assert.equal(e.garageOwners.at(-1),undefined);assert.equal(e.scenes.length,0);
  assert.equal(e.navigations[0].finish(),true);assert.equal(await visiting,true);assert.equal(e.context.BoxScenes.current,'garage');assert.equal(e.api.ownerForScene('garage'),'1002');assert.deepEqual(joined,['1002']);assert.equal(e.get('#garageData').textContent,'目标好友');
});

test('goHome prepares only its requested destination and opens a guide after committing own ownership',async()=>{
  const e=environment();await e.init();const visiting=e.api.visit('1002','garage');e.ack(e.requests.at(-1),{owner:{account:'1002',name:'好友'},presence:{online:false}});await visiting;e.deferScenes();let opened=0;
  assert.equal(e.api.goHome({scene:'spiritRoom',onReady(){opened++;assert.equal(e.context.BoxScenes.current,'spiritRoom');assert.equal(e.api.owner.account,'1001');}}),true);
  assert.equal(e.navigations.length,1);assert.equal(e.navigations[0].scene,'spiritRoom');assert.equal(e.context.BoxScenes.current,'garage');assert.equal(e.api.owner.account,'1002');assert.equal(opened,0);
  e.navigations[0].finish();assert.equal(opened,1);assert.equal(e.api.owner.account,'1001');assert.equal(e.scenes.filter(id=>id==='home').length,0);assert.equal(e.get('#socialVisitBanner').hidden,true);
});

test('failed preparation preserves a visited host and never opens a destination guide',async()=>{
  const e=environment();await e.init();const visiting=e.api.visit('1002','garage');e.ack(e.requests.at(-1),{owner:{account:'1002',name:'好友'},presence:{online:false}});await visiting;e.deferScenes();let opened=0;
  e.api.goHome({scene:'farm',onReady:()=>opened++});e.navigations[0].finish(false);assert.equal(e.context.BoxScenes.current,'garage');assert.equal(e.api.owner.account,'1002');assert.equal(opened,0);
  const next=e.api.visit('1003','home');e.ack(e.requests.at(-1),{owner:{account:'1003',name:'下一好友'},presence:{online:false}});await settled();e.navigations[1].finish(false);assert.equal(await next,false);assert.equal(e.api.owner.account,'1002');assert.equal(e.context.BoxScenes.current,'garage');
});

test('late prepared visits cannot change a newer destination, switched identity, server or hidden page',async()=>{
  for(const invalidate of [e=>e.api.goHome(),e=>e.adopt({...e.profile,account:'1009',name:'新本人',revision:0}),e=>e.adopt({...e.profile,server:2,revision:2}),e=>e.emit('pagehide'),e=>e.emit('box:logout')]){
    const e=environment();await e.init();e.deferScenes();const visiting=e.api.visit('1002','garage');e.ack(e.requests.at(-1),{owner:{account:'1002',name:'迟到好友'},presence:{online:false}});await settled();
    const old=e.navigations[0];invalidate(e);assert.equal(old.finish(),false);assert.equal(await visiting,false);assert.equal(e.context.BoxScenes.current,'coffee2');assert.notEqual(e.api.owner.account,'1002');assert.equal(e.get('#garageData').textContent,'');
    if(e.navigations[1]){assert.equal(e.navigations[1].finish(),true);assert.equal(e.context.BoxScenes.current,'home');}
  }
});

test('a newer prepared visit wins while the old readiness callback cannot repaint its owner',async()=>{
  const e=environment();await e.init();e.deferScenes();const first=e.api.visit('1002','garage');e.ack(e.requests.at(-1),{owner:{account:'1002',name:'旧好友'},presence:{online:false}});await settled();
  const second=e.api.visit('1003','farm');e.ack(e.requests.at(-1),{owner:{account:'1003',name:'新好友'},presence:{online:false}});await settled();e.navigations[1].finish();assert.equal(await second,true);assert.equal(e.navigations[0].finish(),false);assert.equal(await first,false);
  assert.equal(e.context.BoxScenes.current,'farm');assert.equal(e.api.owner.account,'1003');assert.equal(e.get('#farmData').textContent,'新好友');assert.doesNotMatch(e.get('#socialVisitBanner').textContent,/旧好友/);
});

test('a closed dream picker cannot send the visitor to a different house or station on a delayed reply',async()=>{
  const e=environment();await e.init();let showing=true;
  const trip=e.api.visit('1002','home',{isCurrent:()=>showing}),pending=e.requests.at(-1);
  showing=false;
  e.ack(pending,{owner:{account:'1002',name:'好友'},presence:{online:true,server:2}});
  assert.equal(await trip,false);assert.equal(e.api.ownerForScene('home'),'1001');
  assert.equal(e.requests.at(-1),pending);assert.equal(e.scenes.length,0);
  assert.equal(await e.api.visit('1002','home',{isCurrent:()=>false}),false);
  assert.equal(e.requests.at(-1),pending);
});

test('episode 3 friend notebook puts online first, preserves card access and shows confirmed unread per friend',async()=>{
  const e=environment(),peers=[];let count=2;
  e.context.BoxPrivateChat={open:peer=>peers.push(peer),unreadFor:peer=>peer==='1002'?count:0};
  await e.init({friends:[user('1002','小松鼠'),user('1003','星星',true)],incoming:[incoming]});
  expandFriends(e);
  const rows=e.get('.mm-list').querySelectorAll('.mm-friend');
  assert.deepEqual(rows.map(row=>row.dataset.account),['1003','1002']);
  const name=rows[1].querySelector('.social-person-name');
  assert.equal(name.getAttribute('aria-label'),'与 小松鼠 发起聊天，2 条未读');
  assert.equal(rows[0].querySelector('.mm-chat-count').hidden,true);
  name.click();const face=rows[0].querySelector('.mm-dot');
  assert.equal(face.tagName,'button');assert.equal(face.getAttribute('aria-label'),'查看 星星 的名片');
  face.click();assert.equal(e.requests.at(-1).url,'/api/players/1003/public');
  assert.ok(e.get('.social-card-book'));e.api.closeCard();rows[0].querySelector('.social-person-name').click();
  for(const key of ['Enter',' '])for(const fn of name.events.keydown)fn({key,preventDefault(){},stopPropagation(){}});
  assert.deepEqual(peers,['1002','1003','1002','1002']);assert.equal(e.get('.social-card-book'),null);
  count=0;e.emit('box:privatechatunread',{account:'9999'});assert.equal(rows[1].querySelector('.mm-chat-count').hidden,false);
  e.emit('box:privatechatunread',{account:'1001'});assert.equal(rows[1].querySelector('.mm-chat-count').hidden,true);
  assert.equal(name.getAttribute('aria-label'),'与 小松鼠 发起聊天');
  rows[0].querySelector('.mm-add').click();button(e,'查看名片','.social-menu').click();
  assert.equal(e.requests.at(-1).url,'/api/players/1003/public');
  e.api.closeCard();e.api.onRealtime({type:'social-presence',user:{account:'1002',online:true,server:1,scene:'home',owner:'1002'}});
  button(e,'发起聊天','.social-online-toast').click();assert.equal(e.get('.social-online-toast'),null);
  assert.equal(peers.length,5);assert.equal(peers.at(-1),'1002');
  name.click();assert.equal(peers.length,5,'stale friend hit area must not trigger another chat');
  const applicant=e.get('.mm-list').querySelectorAll('.social-person-name').find(el=>el.closest('.social-person').querySelector('.social-request-buttons'));
  assert.ok(applicant);
  applicant.click();assert.equal(e.requests.at(-1).url,'/api/players/1002/public');assert.equal(peers.length,5);
});

test('three folded notebook headers, 12/449 real friends; online peers first without remount on travel',async()=>{
  const e=environment(),opened=[];
  const friends=Array.from({length:449},(_,i)=>user(String(2000+i),'好友'+(449-i),i>=437));
  e.context.BoxPrivateChat={open:id=>opened.push(id),unreadFor:id=>id==='2448'?1:0};
  await e.init({friends,blocks:[{account:'3000',name:'免打扰'}],revision:3,limit:500});
  assert.equal(e.api.isBlocked('3000'),true);assert.equal(e.api.isBlocked('2448'),false);
  const list=e.get('.mm-list'),heads=list.querySelectorAll('.mm-grp-h');
  assert.deepEqual(heads.map(h=>h.textContent),['唛群 [0]','默认好友 [12/449]','黑名单 [0/1]']);
  assert.ok(heads.every(h=>h.getAttribute('aria-expanded')==='false'));
  assert.equal(list.querySelectorAll('.social-person').length,0);
  expandFriends(e);
  const rows=list.querySelectorAll('.mm-friend');
  assert.equal(rows.length,449);
  assert.deepEqual(rows.slice(0,12).map(el=>el.dataset.account),Array.from({length:12},(_,i)=>String(2448-i)));
  assert.equal(rows[0].dataset.unread,'true');
  assert.equal(rows[12].querySelector('.mm-dot').className.split(' ').includes('off'),true);
  list.scrollTop=444;
  e.api.onRealtime({type:'social-presence',user:{account:'2448',online:true,scene:'farm',server:3}});
  assert.equal(e.get('.mm-friend')===rows[0],true);
  e.api.onRealtime({type:'social-presence',user:{account:'2448',online:false}});
  assert.equal(list.scrollTop,444);
  assert.ok(button(e,'默认好友 [11/449]'));
  e.get('.mm-friend .social-person-name').click();
  assert.deepEqual(opened,['2447']);
});

test('notebook sends only current hall identity, refreshes its unread count, and forgets it on account change',async()=>{
  const e=environment(),opened=[];
  const data={teamChat:{id:17,name:'<b>春风</b>',unread:1},revision:1};
  e.context.BoxTeams={open:async()=>true,openChat:async id=>{opened.push(id);return true;}};
  await e.init(data);e.api.open();e.ack(e.requests.at(-1),data);await settled();
  button(e,'唛群 [1]').click();
  assert.equal(e.get('.mm-team-name').textContent,data.teamChat.name);
  assert.equal(e.get('.mm-team-name b'),null);
  const first=e.requests.length;
  e.emit('box:team-chat-update',{account:'9999'});e.tick();assert.equal(e.requests.length,first);
  e.emit('box:team-chat-update',{account:e.profile.account});e.emit('box:team-chat-update',{account:e.profile.account});e.tick();
  assert.equal(e.requests.length,first+1);assert.equal(e.requests.at(-1).url,'/api/friends');
  e.ack(e.requests.at(-1),{...data,teamChat:{...data.teamChat,unread:111}});await settled();
  const entry=e.get('.mm-team-chat');
  assert.equal(e.get('.mm-team-count').textContent,'99+');assert.match(entry.getAttribute('aria-label'),/111 条未读/);
  entry.click();await settled();assert.deepEqual(opened,[17]);assert.equal(e.get('#maimai').style.display,'none');
  e.api.open();e.get('.mm-q').value='前一位';e.adopt({...e.profile,account:'9000',revision:0});
  e.ack(e.requests.at(-1),data);await settled();
  entry.click();assert.deepEqual(opened,[17]);assert.equal(e.get('.mm-q').value,'');
  assert.ok(button(e,'唛群 [0]'));assert.equal(e.get('.mm-team-chat'),null);
  assert.doesNotMatch(e.get('.mm-list').textContent,/春风/);
});

async function locate({source='inn',scene='inn',server=20,owner='',friend=true}={}){
  const e=environment({server:20,scene:source}),calls=[],dialogs=[],mail=[];
  const presence={online:true,scene,server,owner},peer={account:'1002',name:'小海星'};
  const {BoxOnline:live,BoxGame:game,BoxScenes:maps}=e.context;
  maps.scenes={inn:{name:'潜水客栈'},dada:{name:'哒哒号船'},ballRoom:{name:'歌舞城'},divingroom:{name:'潜水客栈'},
    '1':{name:'中央车站'},coffee:{name:'咖啡馆'},farm:{name:'农场'},home:{name:'小家院子'},mushroom1:{name:'格子屋'},
    beach:{name:'海滩'},tang:{name:'堂'},mirrorOasis:{name:'反转绿洲',mirrorFrom:'oasis'},mirrorVolcano:{name:'反转火焰山',mirrorFrom:'volcano'},mirrorDitch:{name:'反转落水沟'},peanutmine:{name:'花生星球矿场'}};
  Object.assign(live,{sceneEpoch:'a',ready:true,room:{server:20,scene:source}});
  game.stop=()=>{};game.mapPermission=id=>source==='dada'?'不能使用地图':id==='10'?'要戴太空头盔':'';
  game.travelTo=(id,options)=>calls.push({id,options});
  e.context.swal=options=>{dialogs.push(options);return Promise.resolve(false);};
  e.context.BoxPost={openCompose:id=>mail.push(id)};
  e.context.BoxPrivateChat={open(){},close(){},unreadFor(){return 0;}};
  const row={...peer,presence};
  await e.init({friends:friend?[row]:[]});
  const opening=e.api.openCard(peer.account);
  // An untrusted presence nested in a public response must not be used.
  e.ack(e.requests.at(-1),{user:{...peer,presence:{...presence,scene:'dada'}}});
  assert.equal(await opening,true);
  const find=e.get('.social-place-find'),letter=e.get('.social-place-letter');
  return {e,live,maps,game,calls,dialogs,find,letter,mail,
    move(changes){e.api.onRealtime({type:'social-presence',user:{account:peer.account,...presence,...changes}});},
    async lookup(changes={}){
      const count=e.requests.length;
      find.click();find.click();assert.equal(e.requests.length,count+1);
      const request=e.requests.at(-1);
      assert.equal(request.url,'/api/friends/visit?owner=1002&scene='+(['farm','mushroom1'].includes(scene)?scene:'home'));
      assert.equal(request.options.adoptProfile,false);
      e.ack(request,{owner:peer,presence:{...presence,...changes}});await settled();
    }};
}

test('15:11–15:16: locate a friend at 20站台潜水客栈 without opening a duplicate room',async()=>{
  const p=await locate();
  assert.equal(p.find.textContent,'20站台潜水客栈');assert.equal(p.find.disabled,false);
  assert.equal(p.e.get('.social-card-name').hidden,true);
  await p.lookup();
  assert.equal(p.calls.length,0);assert.equal(p.e.scenes.length,0);
  assert.equal(p.e.get('.social-card-book'),null);
  assert.equal(p.dialogs[0].title,'系统提示');
  assert.equal(p.dialogs[0].content.textContent,'已经在潜水客栈了！不用转换场景。');
  assert.equal(p.dialogs[0].content.querySelector('b').textContent,'潜水客栈');
  p.letter.click();assert.deepEqual(p.mail,[]);
});

test('only accepted friends get a live locator; no stale room or mail after an account change or removal',async()=>{
  const stranger=await locate({friend:false});
  assert.equal(stranger.find.disabled,true);assert.equal(stranger.e.get('.social-card-place').hidden,true);
  assert.equal(stranger.e.get('.social-card-name').hidden,false);assert.equal(stranger.letter.disabled,true);
  const p=await locate();
  p.move({scene:'ballRoom'});assert.equal(p.find.textContent,'20站台歌舞城');
  p.move({online:false});assert.equal(p.find.disabled,true);assert.equal(p.find.textContent,'好友不在线');
  for(const value of [{server:121},{server:'1'},{scene:'constructor'},{scene:'<b>站台</b>'}]){
    p.move(value);assert.equal(p.find.disabled,true);assert.equal(p.find.querySelector('b'),null);
    assert.equal(p.find.textContent,'位置暂不可用');
  }
  p.move({scene:'coffee',server:2});assert.equal(p.find.textContent,'2站台咖啡馆');
  const refresh=p.e.api.refresh();p.e.ack(p.e.requests.at(-1),{friends:[],revision:2});await refresh;
  assert.equal(p.e.get('.social-card-place').hidden,true);p.letter.click();assert.deepEqual(p.mail,[]);
  const visits=p.e.requests.length;button(p.e,'拜访小家','.social-card-book').click();assert.equal(p.e.requests.length,visits);
  const q=await locate();q.move({online:false});q.letter.click();q.letter.click();
  assert.deepEqual(q.mail,['1002']);assert.equal(q.e.get('.social-card-book'),null);
});

test('public travel checks the original room again before arrival and never follows a moved or closed card',async()=>{
  const p=await locate({scene:'ballRoom'});await p.lookup();
  assert.equal(p.calls.length,1);assert.equal(p.calls[0].id,'ballRoom');
  assert.equal(p.calls[0].options.beforeCommit(),true);
  p.move({scene:'coffee'});assert.equal(p.calls[0].options.beforeCommit(),false);
  const stale=await locate({scene:'coffee'});await stale.lookup({scene:'inn'});
  assert.equal(stale.calls.length,0);assert.match(stale.e.get('.social-card-status').textContent,/变了/);
  stale.e.tick();assert.equal(stale.e.requests.at(-1).url,'/api/friends');
  for(const reason of ['close','move','replace','logout','reconnect']){
    const q=await locate({scene:'coffee'});
    const hold=q.lookup(); // settle() permits the card to change before a reply resumes
    if(reason==='close')q.e.api.closeCard();
    if(reason==='move')q.move({scene:'ballRoom'});
    if(reason==='logout')q.e.emit('box:logout',{});
    if(reason==='replace')q.e.adopt({...q.e.profile,account:'1009'});
    if(reason==='reconnect')q.live.sceneEpoch='next';
    await hold;assert.equal(q.calls.length,0,reason);
  }
});

test('follow a verified house owner, never a different host, locked room, cabin or restricted itinerary',async()=>{
  const p=await locate({scene:'farm',owner:'1002'});p.e.deferScenes();await p.lookup();
  assert.equal(p.e.api.ownerForScene('farm'),'1001');assert.equal(p.e.navigations[0].scene,'farm');
  assert.equal(p.e.navigations[0].finish(),true);assert.equal(p.e.api.ownerForScene('farm'),'1002');
  const locked=await locate({scene:'mushroom1',owner:'1002'});locked.find.click();
  assert.match(locked.e.requests.at(-1).url,/scene=mushroom1/);
  locked.e.requests.at(-1).reject(Error('主人已经锁门'));await settled();
  assert.match(locked.e.get('.social-card-status').textContent,/锁门/);assert.equal(locked.e.api.ownerForScene('mushroom1'),'1001');
  for(const settings of [{scene:'farm',owner:'1003'},{scene:'beach'},{scene:'dada'},{scene:'divingroom'},
      {scene:'peanutmine'},{scene:'mirrorDitch'},{scene:'mirrorOasis'},{scene:'mirrorVolcano'},{scene:'tang',owner:'1002'},{source:'dada'},{source:'divingroom'}]){
    const q=await locate(settings);await q.lookup();
    assert.equal(q.calls.length,0);assert.equal(q.e.scenes.length,0);assert.ok(q.e.get('.social-card-status').textContent,JSON.stringify(settings));
  }
});

test('switching stations requires explicit confirmation and verified landing before a second hop',async()=>{
  for(const reason of ['cancel','yes','switched','disconnect','abandoned','busy','already']){
    const p=await locate({server:2,scene:reason==='already'?'1':'coffee'}),stations=[];
    p.e.context.swal=async options=>{assert.match(options.text,/2站台/);return reason!=='cancel';};
    p.maps.prepare=async id=>{assert.equal(id,'1');if(reason==='abandoned')p.e.api.closeCard();};
    p.live.switchStation=async server=>{
      stations.push(server);p.e.adopt({...p.e.profile,server,scene:'1',revision:2});
      p.live.sceneEpoch='b';p.live.room={server,scene:'1'};p.maps.load('1');
      if(reason==='switched')p.maps.load('ballRoom');
      if(reason==='disconnect')p.live.ready=false;
    };
    if(reason==='busy'){p.live.ready=false;p.find.click();}else await p.lookup();
    await settled();
    assert.deepEqual(stations,['cancel','abandoned','busy'].includes(reason)?[]:[2],reason);
    assert.deepEqual(p.calls.map(c=>c.id),reason==='yes'?['coffee']:[],reason);
    if(reason==='yes')assert.equal(p.calls[0].options.beforeCommit(),true);
    assert.equal(p.e.requests.some(req=>req.url==='/api/station'),false);
  }
});

test('a late roster refresh can revoke a friend but cannot move them back or bring them online',async()=>{
  const p=await locate({scene:'coffee'}),snapshot={account:'1002',name:'小海星',presence:{online:true,scene:'coffee',server:20}};
  for(const [i,change] of [{scene:'ballRoom'},{online:false},{online:true,scene:'inn'}].entries()){
    const read=p.e.api.refresh();p.move(change);
    p.e.ack(p.e.requests.at(-1),{revision:i+2,friends:i===2?[]:[snapshot]});await read;
    if(i===0)assert.equal(p.find.textContent,'20站台歌舞城');
    if(i===1)assert.equal(p.find.textContent,'好友不在线');
    if(i===2)assert.equal(p.e.get('.social-card-place').hidden,true);
  }
});
