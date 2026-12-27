import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read=file=>fs.readFileSync(new URL('../public/legacy/'+file,import.meta.url),'utf8');
const source=read('local-dream-places.js'),page='canvas/dream-monster/index.html?v=video-695';
const scenes=JSON.parse(read('local-scenes.js').match(/const SCENES\s*=\s*(\{[^\r\n]+\});/)[1]);
const locations=['2','4','5','6','7'];
function fixture(scene='2',scale=1){
 const events=new Map(),opened=[];
 const on=(t,f)=>events.set(t,[...events.get(t)||[],f]),emit=t=>events.get(t)?.forEach(f=>f({type:t}));
 let frame=null;
 function node(){
  return {style:{},dataset:{},children:[],setAttribute(k,v){this[k]=v;},addEventListener(k,f){this['on'+k]=f;},
   click(){let stopped=false;this.onclick({stopPropagation(){stopped=true;}});assert.ok(stopped);},
   append(e){this.children.push(e);e.parent=this;e.isConnected=true;},querySelectorAll(){return this.children;},
   remove(){this.parent.children=this.parent.children.filter(e=>e!==this);this.isConnected=false;},
   getBoundingClientRect(){
    const [x,y,w,h]=this.bounds||['left','top','width','height'].map(k=>parseFloat(this.style[k]));
    return {left:x*scale+24,right:(x+w)*scale+24,top:y*scale+31,bottom:(y+h)*scale+31,width:w*scale,height:h*scale};
   }};
 }
 const host=node();host.bounds=[0,0,1024,630];
 const head=node();head.appendChild=e=>head.append(e);
 const doc={hidden:false,head,createElement:node,addEventListener:on,getElementById:id=>id==='mapContainer'?host:null,querySelector:()=>frame};
 const p={scene,account:'2001',server:2,inventory:{caps:[['10007']]},outfit:{hat:'space'},dreamMonster:{step:3,count:0}};
 const net={ready:true,room:{scene,server:2},sceneEpoch:'s1'};
 const ctx={document:doc,addEventListener:on,BoxOnline:net,BoxAPI:{getProfile:()=>p},
  BoxScenes:{current:scene},BoxGame:{scene,stop(){},openFrame(src){frame={src};opened.push(src);}},
  matchMedia:()=>({matches:scale<1})};
 ctx.window=ctx;vm.runInNewContext(source,ctx);vm.runInNewContext(source,ctx);
 function obstacle(id,box){
  const e=node();e.id=id;e.bounds=box;e.dataset.sceneHotspot='yes';host.append(e);return e;
 }
 const marker=()=>host.children.find(e=>e.id==='dreamMonster'||e.id==='dreamBundle');
 return {ctx,p,net,doc,host,opened,emit,obstacle,marker,mount:ctx.BoxDreamPlaces.mount,close(){frame=null;}};
}
test('梦乡 · 五地各能原地十束，交替显示。旧按钮、双击和重读事件不代拾',()=>{
 for(const scene of locations){
  const e=fixture(scene);e.mount();assert.equal(e.doc.head.children.length,1);
  const pair=[];
  for(let i=0;i<10;i++){
   const b=e.marker();assert.equal(b.id,'dreamBundle');assert.equal(b.dataset.spot,String(i%2));assert.match(b.title,new RegExp(' '+i*5+' / 50'));
   const r=b.getBoundingClientRect();
   if(i<2)pair.push(r);else assert.deepEqual(r,pair[i%2]);
   e.emit('box:profile');e.emit('box:room-ready');assert.equal(e.marker(),b);
   b.click();b.click();assert.equal(e.opened.length,i+1);assert.equal(e.opened[i],page+'#pickup');
   assert.equal(e.p.dreamMonster.count,i*5);
   e.p.dreamMonster={step:i===9?4:3,count:(i+1)*5};e.emit('box:profile');
   assert.equal(b.isConnected,false);e.marker()?.click();e.close();b.click();assert.equal(e.opened.length,i+1);
  }
  assert.ok(Math.abs(pair[0].left-pair[1].left)>pair[0].width||Math.abs(pair[0].top-pair[1].top)>pair[0].height);
  assert.equal(e.marker(),undefined);
 }
});
test('梦乡 · 作客、离线、换站、旧房间与不整束的进度均不接受旧点位',()=>{
 for(const bad of [
  e=>e.net.ready=false,e=>e.net.room.owner='9001',e=>e.p.visitOwner='9001',e=>e.net.room.teamId=5,
  e=>e.p.visitTeamId=5,e=>e.net.room.server++,e=>e.p.scene='3',e=>e.net.room.scene='3',
  e=>e.ctx.BoxScenes.current='2',e=>e.ctx.BoxGame.scene='2',e=>e.doc.hidden=true,
  e=>delete e.p.dreamMonster,e=>e.p.dreamMonster.step=2,e=>e.p.dreamMonster.count=50,
  e=>e.p.dreamMonster.count=3,e=>e.p.dreamMonster.count=-5,e=>e.p.dreamMonster.count='5'
 ]){
  const e=fixture('7');e.mount();const old=e.marker();bad(e);old.click();e.emit('box:online-count');
  assert.equal(e.marker(),undefined);assert.deepEqual(e.opened,[]);
 }
 for(const change of [e=>e.p.account='2002',e=>e.net.sceneEpoch='s2',e=>e.p.server=e.net.room.server=3]){
  const e=fixture();e.mount();const old=e.marker();change(e);old.click();e.emit('box:room-ready');
  assert.notEqual(e.marker(),old);old.click();assert.equal(e.opened.length,0);
  e.emit('box:logout');assert.equal(e.marker(),undefined);
 }
 const e=fixture('3');e.mount();assert.equal(e.marker(),undefined);
});
test('梦乡 · 第五步在梦乡持有且戴上头盔才见七大大。只打开手记，不直接赶怪兽',()=>{
 const e=fixture('10');e.mount();assert.equal(e.marker(),undefined);
 for(const [hat,cap] of [['space','10007'],['10007','space']]){
  e.p.dreamMonster={step:5,count:50};e.p.outfit.hat=hat;e.p.inventory.caps=[[cap]];e.mount();
  const b=e.marker();assert.equal(b.id,'dreamMonster');b.click();assert.equal(e.opened.at(-1),page);e.close();
  e.p.inventory.caps=[];e.emit('box:profile');assert.equal(e.marker(),undefined);
  e.p.inventory.caps=[[cap]];e.p.outfit.hat='default';e.mount();assert.equal(e.marker(),undefined);
  e.p.outfit.hat=hat;e.p.dreamMonster.step=6;e.mount();assert.equal(e.marker(),undefined);
 }
});
test('梦乡 · 实际场景固定入口、侏罗纪恐龙蛋和名牌留白，缩放后指尖仍能点中',()=>{
 for(const scene of [...locations,'10'])for(const scale of [1,.6]){
  const e=fixture(scene,scale),taken=[];
  for(const op of scenes[scene].ops){
   const box=op.rect||op.rally||op.islandRect||op.starRain;
   if(box?.length===4)taken.push(e.obstacle(op.id,box));
  }
  const egg={2:[641,302],4:[316,423],5:[737,303],6:[220,366],7:[687,327]}[scene];
  if(egg)taken.push(e.obstacle('jurassicEgg',[...egg,76,76]));
  if(scene==='4')taken.push(e.obstacle('east',[255,195,125,102]));
  for(const count of scene==='10'?[50]:[0,5]){
   e.p.dreamMonster={step:scene==='10'?5:3,count};e.mount();
   const r=e.marker().getBoundingClientRect();assert.ok(r.width>=44&&r.height>=44&&r.top>=31+104*scale&&r.bottom<=31+516*scale);
   for(const other of taken){const o=other.getBoundingClientRect();assert.ok(r.left>=o.right||r.right<=o.left||r.top>=o.bottom||r.bottom<=o.top,scene+' '+other.id);}
  }
 }
});
test('梦乡 · 发现脚本只按需载入。合并并发请求，冷缓存出错后可重试',async()=>{
 const files=[],ctx={setTimeout,clearTimeout,document:{createElement:()=>({remove(){}}),head:{appendChild:e=>files.push(e)}}};
 ctx.window=ctx;for(const file of ['local-loading.js','local-scene-loading.js'])vm.runInNewContext(read(file),ctx);
 const {gameEntry,game}=ctx.BoxLoading.assetGroups,load=ctx.BoxSceneLoading.prepareDream;
 assert.deepEqual(files,[]);assert.ok(!gameEntry.some(u=>u.includes('local-dream-places')));
 const one=load();assert.equal(one,load());assert.equal(files.length,1);assert.ok(game.includes('/legacy/'+files[0].src));
 files[0].onerror();await assert.rejects(one,/载入失败/);
 const next=load();assert.equal(files.length,2);ctx.BoxDreamPlaces={mount(){}};files[1].onload();await next;await load();assert.equal(files.length,2);
});
test('梦乡 · 侏罗纪与鞭炮以任意次序载入，换束后仍各有独立入口',async()=>{
 for(const scene of locations)for(const eggFirst of [false,true]){
  const e=fixture(scene,.64),{ctx}=e;let reads=0;
  const startsAt=Date.UTC(2010,6,9,16);
  Object.assign(ctx,{AbortController,setTimeout:()=>1,clearTimeout(){}});
  ctx.BoxAPI.request=async path=>{
   reads++;assert.equal(path,'/api/jurassic?map=1');
   return {mark:{scene,account:e.p.account,server:e.p.server,year:2010,now:startsAt,
    startsAt,endsAt:Date.UTC(2010,7,10,16),school:'sun',found:false,visible:true}};
  };
  vm.runInNewContext(read('local-jurassic-places.js'),ctx);
  if(!eggFirst)e.mount();
  await ctx.BoxJurassicPlaces.mount();
  if(eggFirst)e.mount();
  const egg=e.host.children.find(el=>el.id==='jurassicEgg');assert.ok(egg);
  for(const count of [0,5]){
   e.p.dreamMonster.count=count;e.emit('box:profile');
   const a=e.marker().getBoundingClientRect(),b=egg.getBoundingClientRect();
   assert.ok(egg.isConnected);assert.ok(a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom);
  }
  assert.equal(reads,1);assert.deepEqual(e.opened,[]);
 }
});
