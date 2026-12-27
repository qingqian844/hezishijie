import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createStore} from '../server/store.mjs';
import {randomUUID} from 'node:crypto';
const source=file=>fs.readFileSync('public/legacy/'+file,'utf8');
const script=source('local-jurassic-places.js'),rooms=JSON.parse(source('local-scenes.js').split('const SCENES = ')[1].split(/;\r?\n/)[0]);
const scenes=['2','3','4','5','6','7','matou','square','townHall','treeHouse'];
const year=2010,startsAt=Date.UTC(year,6,9,16),endsAt=Date.UTC(year,7,10,16);
const wait=()=>new Promise(r=>setImmediate(r));
function app(id='1'){
 const p={account:'1234567',scene:id,server:2},listeners=new Map(),queue=[],timers=new Map(),frames=[];
 let serial=0,scale=1,frame=null;
 function node(tag){
  const events={};
  return {tag,children:[],dataset:{},style:{},attrs:{},isConnected:false,
   setAttribute(key,val){this.attrs[key]=val;},
   addEventListener(type,fn){events[type]=fn;},
   click(){let stopped=false;events.click({stopPropagation(){stopped=true;}});assert.ok(stopped);},
   appendChild(el){this.append(el);return el;},
   append(...els){for(const el of els){this.children.push(el);el.parent=this;el.isConnected=true;}},
   remove(){this.isConnected=false;this.parent.children=this.parent.children.filter(k=>k!==this);},
   querySelectorAll(){return this.children;},
   getBoundingClientRect(){
    const [x,y,w,h]=this.rect||['left','top','width','height'].map(k=>parseFloat(this.style[k]));
    return {left:x*scale+10,top:y*scale+19,right:(x+w)*scale+10,bottom:(y+h)*scale+19,width:w*scale,height:h*scale};
   }};
 }
 const host=node('div');host.rect=[0,0,1024,630];
 const on=(type,f)=>listeners.set(type,[...listeners.get(type)||[],f]);
 const doc={hidden:false,head:node('head'),addEventListener:on,createElement:node,getElementById:()=>host,querySelector:()=>frame};
 const online={ready:true,room:{server:p.server,scene:id,owner:''},sceneEpoch:'0:1'};
 const api={getProfile:()=>p,request:(path,options)=>new Promise((resolve,reject)=>queue.push({path,options,resolve,reject}))};
 const ctx={matchMedia:()=>({matches:scale<1}),document:doc,AbortController,BoxAPI:api,BoxOnline:online,BoxScenes:{current:id},
  BoxGame:{scene:id,stop(){},openYinweiFrame(url,title,scene){frames.push({url,title,scene});return Promise.resolve(true);}},
  addEventListener:on,setTimeout(f,ms){timers.set(++serial,{f,ms});return serial;},clearTimeout(k){timers.delete(k);}};
 ctx.window=ctx;vm.runInNewContext(script,ctx);vm.runInNewContext(script,ctx);
 const map=ctx.BoxJurassicPlaces;
 function emit(type,detail={}){for(const f of listeners.get(type)||[])f({type,detail});}
 function obstacle(id,rect){
  const n=node('div');n.dataset.sceneHotspot='true';n.id=id;n.rect=rect;host.append(n);return n;
 }
 function value(patch={}){return {mark:{...p,year,now:startsAt,startsAt,endsAt,school:'fern',found:false,visible:true,...patch}};}
 async function answer(patch={}){queue.at(-1).resolve(value(patch));await wait();}
 function move(scene){
  p.scene=ctx.BoxGame.scene=ctx.BoxScenes.current=online.room.scene=scene;
  online.sceneEpoch+='n';emit('box:scenechanged');
 }
 function tick(ms){
  assert.equal(timers.size,1);const [key,{f,ms:delay}]=[...timers][0];assert.equal(delay,ms);timers.delete(key);f();
 }
 return {ctx,p,online,map,host,queue,frames,emit,move,answer,value,tick,timers,obstacle,
  setScale:n=>scale=n,frame:v=>frame=v,button:()=>host.children.find(el=>el.tag==='button')};
}
test('侏罗纪 · 车站营长常驻，十地都只读可见性，点中只开确认页',async()=>{
 const e=app();e.map.mount();e.map.mount();
 assert.equal(e.queue.length,0);assert.equal(e.ctx.document.head.children.length,1);
 const camp=e.button();assert.equal(camp.id,'jurassicCamp');assert.match(camp.title,/闪电又又/);
 camp.click();camp.click();await wait();
 assert.equal(e.frames.length,1);assert.match(e.frames[0].url,/^canvas\/jurassic\/index\.html\?v=video-\d+#camp$/);
 for(const s of scenes){
  e.move(s);assert.equal(e.button(),undefined);e.map.mount();e.emit('box:profile');e.emit('box:online-count');
  const q=e.queue.at(-1);assert.equal(q.path,'/api/jurassic?map=1');
  assert.equal(q.options.adoptProfile,false);assert.equal(q.options.method,undefined);assert.equal(q.options.body,undefined);
  await e.answer();assert.equal(e.button().id,'jurassicEgg');assert.match(e.button().title,/确认拾取/);
  e.frame({});e.button().click();e.frame(null);e.button().click();await wait();
  const f=e.frames.at(-1);assert.equal(f.scene,s);assert.match(f.url,/#egg$/);
  assert.ok(e.map.route(s,f.url,'1'));assert.ok(e.map.route('1',e.frames[0].url,s));
  assert.ok(!e.map.route('1',f.url,s));assert.ok(!e.map.route(s,f.url,'dada'));
 }
 assert.equal(e.frames.length,11);assert.equal(e.queue.length,10);
 e.move('beach');e.map.mount();assert.equal(e.button(),undefined);assert.equal(e.timers.size,0);
});
test('侏罗纪 · 非赛期、未报名、已找到、错账号站台与不相符的数据不显蛋',async()=>{
 for(const patch of [
  {now:startsAt-1,visible:false},{now:endsAt,visible:false},{school:null,visible:false},
  {found:true,visible:false},{scene:'3'},{account:'3333333'},{server:4},{year:2020},
  {found:true},{school:'other'},{school:null},{now:endsAt},{visible:1},{endsAt:endsAt+1}
 ]){
  const e=app('2');e.map.mount();await e.answer(patch);assert.equal(e.button(),undefined,JSON.stringify(patch));
 }
 const e=app('treeHouse');e.map.mount();await e.answer({now:startsAt-1,visible:false});e.tick(1);
 await e.answer({now:endsAt-5});assert.ok(e.button());e.tick(5);assert.equal(e.button(),undefined);
 await e.answer({now:endsAt,visible:false});assert.equal(e.timers.size,0);
});
test('侏罗纪 · 队友先拾、本人回执与断线重入不会让旧查询复活恐龙蛋',async()=>{
 const e=app('4');e.map.mount();await e.answer();const old=e.button();
 e.tick(30000);const poll=e.queue.at(-1);
 e.emit('box:jurassic-changed',{...e.p,server:1});assert.equal(e.queue.length,2);
 e.emit('box:jurassic-changed',e.p);assert.ok(poll.options.signal.aborted);
 await e.answer({found:true,visible:false});poll.resolve(e.value());await wait();
 assert.equal(e.button(),undefined);old.click();assert.equal(e.frames.length,0);assert.equal(e.timers.size,0);
 e.emit('box:jurassic-changed',e.p);e.online.ready=false;e.emit('box:online-count');
 await e.answer();assert.equal(e.button(),undefined);e.online.ready=true;e.map.mount();
 e.queue.at(-1).reject(Error('offline'));await wait();e.tick(5000);await e.answer();assert.ok(e.button());
 e.ctx.document.hidden=true;e.emit('visibilitychange');assert.equal(e.button(),undefined);
 e.ctx.document.hidden=false;e.emit('visibilitychange');await e.answer({found:true,visible:false});assert.equal(e.button(),undefined);
});
test('侏罗纪 · 旧服务器和登录失效不反复拉取，限流时延后，重新入场可恢复',async()=>{
 for(const status of [401,403,404]){
  const e=app('2');e.map.mount();e.queue[0].reject({status});await wait();
  assert.equal(e.button(),undefined);assert.equal(e.timers.size,0);
  e.move('3');e.map.mount();await e.answer();assert.ok(e.button());
 }
 const e=app('5');e.map.mount();e.queue[0].reject({status:429});await wait();
 e.tick(30000);await e.answer();assert.ok(e.button());
});
test('侏罗纪 · 旧房间、作客、换线和换人不沿用过期发现',async()=>{
 for(const change of [
  e=>e.move('3'),e=>e.p.account='2222222',e=>e.p.server=e.online.room.server=4,
  e=>e.online.sceneEpoch='other',e=>e.online.room.owner='1234567',e=>e.p.visitTeamId=23,
  e=>e.emit('pagehide'),e=>e.emit('box:logout')
 ]){
  const e=app('2');e.map.mount();const reply=e.value();change(e);e.queue[0].resolve(reply);await wait();
  assert.equal(e.button(),undefined);assert.equal(e.timers.size,0);
 }
 const e=app('7');e.p.scene='6';e.map.mount();assert.equal(e.queue.length,0);
 e.p.scene='7';e.emit('box:profile');await e.answer();assert.ok(e.button());e.online.sceneEpoch='other';
 e.button().click();assert.equal(e.frames.length,0);
});
test('侏罗纪 · 避开静态活动位置，缩放后也会为临时路牌让位',async()=>{
 for(const scale of [1,.58])for(const id of ['1',...scenes]){
  const e=app(id);e.setScale(scale);
  const spots=[];
  for(const op of rooms[id].ops){
   const box=op.rect||op.rally||op.islandRect||op.starRain;
   if(box?.length===4)spots.push(e.obstacle(op.id,box));
  }
  if(id==='1')for(const [name,r] of [['giftCastle',[12,351,118,156]],['stationSweet',[144,321,93,68]],
    ['augustBasket',[759,410,106,97]],['trailStart',[121,61,145,107]]])spots.push(e.obstacle(name,r));
  if(id==='4')spots.push(e.obstacle('extra',[298,397,100,90]));
  e.map.mount();if(id!=='1')await e.answer();
  const b=e.button().getBoundingClientRect();
  assert.ok(b.width>=44&&b.height>=44&&b.left>=10&&b.top>=19+scale*90&&b.bottom<=19+scale*530);
  for(const s of spots){const r=s.getBoundingClientRect();assert.ok(b.right<=r.left||b.left>=r.right||b.bottom<=r.top||b.top>=r.bottom,id+' '+s.id);}
 }
});
test('侏罗纪 · 发现脚本延迟加载，冷缓存失败可重试，不改变首屏清单',async()=>{
 const files=[],ctx={setTimeout,clearTimeout,document:{createElement:()=>({remove(){}}),head:{appendChild:s=>files.push(s)}}};
 ctx.window=ctx;vm.runInNewContext(source('local-loading.js'),ctx);vm.runInNewContext(source('local-scene-loading.js'),ctx);
 const {prepareJurassic}=ctx.BoxSceneLoading,{gameEntry,game}=ctx.BoxLoading.assetGroups;
 assert.deepEqual(files,[]);assert.equal(gameEntry.some(u=>u.includes('jurassic')),false);
 const loading=prepareJurassic();assert.equal(prepareJurassic(),loading);assert.equal(files.length,1);
 assert.ok(game.includes('/legacy/'+files[0].src));files[0].onerror();await assert.rejects(loading,/载入失败/);
 const retry=prepareJurassic();assert.equal(files.length,2);ctx.BoxJurassicPlaces={mount(){}};
 files[1].onload();await retry;await prepareJurassic();assert.equal(files.length,2);
});

test('侏罗纪 · 联用本机服务端走十地，逐处核对领取后显隐',async t=>{
 const active=new Map(),now=()=>startsAt+1000,store=createStore({filename:':memory:',now,accountNumber:()=> '1234567',getLiveActor:(a,c)=>active.get(a)?.sessionId===c?.sessionId?active.get(a):null});
 t.after(()=>store.close());
 const {account}=store.createUser({name:'南瓜',passwordHash:'scrypt$mock'}),ctx=store.createSession(account);
 const e=app('1');e.p.account=account;
 function enter(scene){
  active.set(account,{scene,server:e.p.server,owner:'',sessionId:ctx.sessionId});
  store.savePosition(account,{scene,server:e.p.server,visitOwner:''});
  e.move(scene);e.map.mount();
 }
 function event(action){
  const v=store.getJurassic(account,ctx).jurassic;
  return store.jurassicAction(account,{owner:v.account,server:v.server,scene:v.scene,year:v.year,school:'fern',ticket:v.ticket,action,requestId:randomUUID(),confirmed:true},ctx);
 }
 enter('1');assert.equal(e.button().id,'jurassicCamp');
 event('join');
 for(const s of scenes){
  enter(s);e.queue.at(-1).resolve(store.getJurassic(account,ctx,true));await wait();
  assert.equal(e.button()?.id,'jurassicEgg',s);e.button().click();assert.equal(e.frames.at(-1).scene,s);
  event('pick');e.emit('box:jurassic-changed',e.p);
  e.queue.at(-1).resolve(store.getJurassic(account,ctx,true));await wait();assert.equal(e.button(),undefined);
 }
 enter('1');assert.equal(store.getJurassic(account,ctx).jurassic.team.eggs.length,10);
});
