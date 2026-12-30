import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import fixture from './helpers/tower-client-fixture.cjs';
import {sceneActivity} from './helpers/scene-activity.mjs';

const script=readFileSync(new URL('../public/legacy/local-star-rain.js',import.meta.url),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function room(t,scene='4',at='16:00:00'){
 const x=sceneActivity(t),{store,db,player,tick,now}=x;
 tick(Date.parse('2026-08-14T'+at+'+08:00')-now());
 const a=player('云杉',scene),{account,context}=a;
 if(scene==='square'){
  const p=a.profile();p.inventory.items.push(['黄星星','yellowStar',3,100]);
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);
 }
 const {document,Events,Element}=fixture.dom();
 Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
 Object.defineProperty(Element.prototype,'firstElementChild',{get(){return this.children[0];}});
 Element.prototype.focus=function(){document.activeElement=this;};
 Element.prototype.prepend=function(el){el.remove();el.parentNode=this;this.children.unshift(el);};
 document.createElement=tag=>{
  const e=new Element(tag);
  e.style.setProperty=(k,v)=>e.style[k]=v;return e;
 };
 const pin=new Element('button'),map=new Element('div');
 map.id='mapContainer';pin.id=scene==='square'?'starHatStand':scene==='4'?'eastStarRain':'villageStarRain';
 map.append(pin);document.body.append(map);
 const root=new Events(),calls=[],log=[],timers=new Set();
 let p=a.profile();
 Object.assign(root,{window:root,document,crypto:{randomUUID},AbortController,queueMicrotask,
  setTimeout:(fn,ms)=>{const job={fn,ms};timers.add(job);return job;},clearTimeout:job=>timers.delete(job),
  performance:{now},BoxScenes:{current:scene},BoxGame:{stop(){},handbookAction:k=>log.push(k),visitStarRain:id=>log.push(id)},
  BoxInventory:{locateHat:([id])=>log.push(id),locateItem:id=>log.push(id)},
  BoxAPI:{getProfile:()=>p,adopt:value=>{p=value;root.emit('box:profile');},
   request:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}))}});
 runInNewContext(script,root);const api=root.BoxStarRain;
 assert.equal(calls.length,0);const leave=api.mount(scene);
 const get=s=>document.querySelector(s);
 const buttons=()=>document.body.querySelectorAll('button');
 function press(label){
  const b=buttons().find(el=>el.textContent===label||el.getAttribute('aria-label')===label);
  assert.ok(b&&!b.disabled,label);b.click();return b;
 }
 const play=(job=[...timers].at(-1))=>{assert.ok(job);timers.delete(job);job.fn();};
 async function reply(mode='correct'){
  const q=calls.at(-1);
  let result;
  if(q.url==='/api/star-rain')result=store.getStarRain(account,context);
  else if(q.url==='/api/session')result={profile:a.profile()};
  else if(q.url==='/api/star-rain/action'){
   if(mode==='never'){q.reject(Error('未发出'));await flush();return;}
   result=store.starRainAction(account,q.options.body,context);
   if(mode==='lost'){q.reject(Error('没有收到回包'));await flush();return;}
   if(mode==='wrong')result.receipt.requestId=randomUUID();
   if(mode==='extra')result.profile.inventory.items.push(['黄星星','yellowStar',3,5]);
  }else assert.fail(q.url);
  if(mode==='shape')result.rain.offers[0].price=10;
  q.resolve(result);await flush();
 }
 const drops=()=>document.body.querySelectorAll('.star-drop');
 const posts=()=>calls.filter(row=>row.options.method==='POST');
 const open=async()=>{
  play();await reply();
  if(scene==='square'){api.open();await reply();}
 };
 t.after(()=>leave());
 return {[Symbol.dispose]:x[Symbol.dispose],root,api,get,open,drop:drops,play,reply,timers,press,posts,log,leave,calls,document,a,tick,now,profile:()=>p};
}
test('星星雨 · 城东五颗星的落点避开萌萌种子、日光值、药水手记和其他活动',async t=>{
 const read=file=>readFileSync(new URL('../public/legacy/'+file,import.meta.url),'utf8');
 const ctx={addEventListener(){}};ctx.window=ctx;
 runInNewContext(read('local-scenes.js'),ctx);
 const scene=ctx.BoxScenes.scenes['4'];
 function dimensions(file,selector,keys){
  const rule=read(file).split(selector+'{')[1]?.split('}')[0];assert.ok(rule,selector);
  return keys.map(key=>{
   const value=rule.match(new RegExp('(?:^|[;\\s])'+key+'\\s*:\\s*(\\d+)px'));
   assert.ok(value,selector+' '+key);return Number(value[1]);
  });
 }
 const [width,height]=dimensions('local-star-rain.css','#mapContainer .star-drop',['width','height']);
 const obstacles=new Map(scene.ops.filter(op=>op.op==='sign'&&(op.rect||op.starRain))
   .map(op=>[op.id,op.rect||op.starRain]));
 obstacles.set('eastSeeds',dimensions('css/scene.css','#mapContainer>#eastSeeds',['left','top','width','height']));
 obstacles.set('mirrorEastIn',scene.mirrorPortal.rect);
 for(const id of ['eastStarRain','sunRitualStand','eastCampus','potionClue'])assert.ok(obstacles.has(id),id);
 using e=room(t,'4','16:00:05');await e.open();
 assert.equal(e.drop().length,5);
 for(const button of e.drop()){
  const x=parseFloat(button.style.left),y=parseFloat(button.style.top);
  const name=button.getAttribute('aria-label');
  assert.ok(x>=0&&x+width<=1024&&y>=0&&y+height<=630,name);
  for(const [id,[a,b,w,h]] of obstacles)
   assert.ok(x+width<=a||a+w<=x||y+height<=b||b+h<=y,name+' 与 '+id+' 重叠');
  obstacles.set(name,[x,y,width,height]);
 }
 for(const i of [1,5]){
  const old=e.press('拾取黄星星 '+i);await e.reply();old.click();
  assert.equal(e.posts().at(-1).options.body.spot,i-1);
 }
 assert.equal(e.posts().length,2);assert.equal(e.drop().length,3);
 assert.equal(e.profile().inventory.items.find(r=>r[1]==='yellowStar')?.[3],2);
});
test('星星雨页面 · 一波五颗，连按与旧按钮不多领，计时器、切图和迟到回复不改下一张图',async t=>{
 const e=room(t);await e.open();
 assert.equal(e.drop().length,5);
 const old=e.press('拾取黄星星 1');old.click();assert.equal(e.posts().length,1);
 await e.reply();assert.equal(e.drop().length,4);old.click();assert.equal(e.posts().length,1);
 assert.equal(e.profile().inventory.items.at(-1)[3],1);
 const previous=e.drop()[0];
 e.tick(12080);e.play();await e.reply();assert.equal(e.drop().length,5);
 previous.click();assert.equal(e.posts().length,1);
 e.press('拾取黄星星 3');e.leave();assert.equal(e.drop().length,0);
 assert.equal(e.timers.size,0);assert.equal(e.calls.at(-1).options.signal.aborted,true);
 await e.reply();assert.equal(e.profile().inventory.items.at(-1)[3],1);
 assert.equal(e.api.open(),false);assert.equal(e.api.visible,false);
});
test('星星雨页面 · 隐藏标签不轮询，回到前台再读时段，午夜预报为当天十六点',async t=>{
 const e=room(t,'5','00:00:00');await e.open();e.api.open();await e.reply();
 assert.match(e.get('.rain-info').textContent,/下一场 16:00/);assert.equal(e.drop().length,0);
 e.api.close();e.tick(16*3600000);e.document.hidden=true;e.play();assert.equal(e.calls.length,2);
 e.document.hidden=false;e.document.emit('visibilitychange');await e.reply();
 assert.equal(e.drop().length,5);
 e.tick(3600000);e.play();await e.reply();assert.equal(e.drop().length,0);
 e.api.open();await e.reply();assert.match(e.get('.rain-info').textContent,/下一场 19:00/);
 e.press('去盒帽兑换');assert.equal(e.log[0],'square');
});
test('星星雨页面 · 取消兑换、确认后原单重读、未送达不重发、错单不换戴',async t=>{
 for(const mode of ['correct','lost','wrong','extra','never']){
  using e=room(t,'square');await e.open();
  e.press('兑换盒帽 · 奶泡泡盒帽');
  const prior=e.get('footer').children[1];e.press('再想想');prior.click();assert.equal(e.posts().length,0);
  e.press('兑换盒帽 · 嘎嘎的盒帽');
  const yes=e.press('确认兑换');yes.click();assert.equal(e.posts().length,1);
  await e.reply(mode);
  if(mode!=='correct'){
   assert.equal(e.profile().inventory.items.at(-1)[3],100);
   assert.match(e.get('.rain-body').textContent,/不会再次提交/);
   e.press('核对记录');await e.reply();assert.equal(e.calls.at(-1).url,'/api/session');await e.reply();
   assert.equal(e.posts().length,1);
  }
  if(mode==='never'){
   assert.equal(e.a.profile().inventory.items.at(-1)[3],100);
   assert.match(e.get('.rain-note').textContent,/未核实/);continue;
  }
  assert.equal(e.profile().coins,3000);assert.equal(e.profile().outfit.hat,'default');
  e.press('去试戴 · 嘎嘎的盒帽');await flush();assert.deepEqual(e.log,['inventory','10370']);
  assert.equal(e.api.visible,false);
 }
});
test('星星雨页面 · 场次断线、领取成功回单遗失，仅以原格记录和背包核对，账号切换后清场',async t=>{
 const e=room(t);await e.open();e.press('拾取黄星星 2');await e.reply('lost');
 assert.ok(e.api.visible);e.press('核对记录');await e.reply();await e.reply();
 assert.equal(e.posts().length,1);assert.equal(e.drop().length,4);
 assert.match(e.get('.rain-note').textContent,/已收集 1 颗/);
 e.press('黄星星 1');await flush();assert.deepEqual(e.log,['inventory','yellowStar']);
 e.root.BoxAPI.adopt({account:'other',server:1});assert.equal(e.drop().length,0);
 assert.equal(e.api.visible,false);assert.equal(e.timers.size,0);
});
