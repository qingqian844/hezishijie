import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

const parts=['lens','chimes','letter','gate'];
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function setup(t,options){
  const x=sceneActivity(t,options),{store,player}=x;
  const a=player('七喜','lightyear'),b=player('松果','lightyear');
  const read=(p=a)=>store.getLightyear(p.account,p.context);
  const send=(body,p=a)=>store.solveLightyear(p.account,body,p.context);
  return {...x,a,b,read,send};
}

function route(map,at=map.indexOf('S'),visited=[]){
  if(map[at]==='G')return visited.includes(map.indexOf('L'))?visited:null;
  for(const n of [at-5,at+1,at+5,at-1]){
    if(!map[n]||map[n]==='S'||map[n]==='#'||visited.includes(n)||
      Math.abs(n%5-at%5)>1)continue;
    const result=route(map,n,[...visited,n]);if(result)return result;
  }
}
function slip(p,chapter){
  const answer={
    lens:p.lens.flatMap((v,i)=>v===5?[i]:[]),chimes:p.chimes,
    letter:route(p.letter),gate:p.journal.slice(0,3).map(k=>parts.indexOf(k))
  }[chapter];
  return {ticket:p.ticket,chapter,answer};
}

test('绘本 · 星页核对本人、站台、房间和会话，不接受代答、代领和客户端进度',async t=>{
  const x=setup(t),{a,b,actors,store}=x,api=await activityApi(t,x);
  const p=await api(a,'lightyear'),body=slip(p,'lens');
  assert.equal(p.status,200);assert.deepEqual(p.journal,[]);
  const post=(body,actor=a)=>api(actor,'lightyear/solve',body);
  assert.equal((await api(null,'lightyear')).status,401);
  assert.equal((await api(a,'lightyear?scene=book')).status,400);
  assert.equal((await api(a,'lightyear/solve')).status,405);
  assert.equal((await api(a,'lightyear',body)).status,405);
  assert.equal((await post(body,b)).status,409);
  assert.equal((await post({...body,chapter:'gate',answer:[0,1,2]})).status,409);
  for(const patch of [{chapter:'default'},{chapter:'constructor'},{chapter:'claim'},{ticket:'1'},
    {answer:[1,2,3,4]},{answer:[0,'2',8]},{answer:[1,2,16]},{answer:[-1,1,3]},{answer:null},
    {account:b.account},{scene:'lightyear'},{reward:1},{journal:['lens']},{correct:true}]){
    assert.equal((await post({...body,...patch})).status,400,JSON.stringify(patch));
  }
  const actor=actors.get(a.account);
  for(const delta of [{scene:'book'},{server:2},{sessionId:'other'},{owner:'1'},{teamId:3}]){
    actors.set(a.account,{...actor,...delta});
    assert.equal((await post(body)).status,409);
    assert.equal((await api(a,'lightyear')).status,409);
  }
  a.visit('book');actors.set(a.account,actor);
  assert.throws(()=>store.getLightyear(a.account,a.context),{code:'LIGHTYEAR_ROOM'});
  a.visit('lightyear',2);assert.equal((await post(body)).status,409);
  a.visit('lightyear');assert.equal((await post(body)).correct,true);
  assert.deepEqual((await api(a,'lightyear')).journal,['lens']);
  assert.deepEqual((await api(b,'lightyear')).journal,[]);
});

test('绘本 · 动物暗号、镜中星、送信路线、星门按实际盖印顺序判定，断线重发不会重复，跨站重开保留纪念页',t=>{
  const {read,send,actors,a,b,db,filename,now}=setup(t);
  const profile=a.profile(),p=read(),tune=slip(p,'chimes'),stars=slip(p,'lens'),letter=slip(p,'letter');
  for(const bad of [{...tune,answer:tune.answer.map(v=>(v+1)%4)},
    {...stars,answer:Array(3).fill(stars.answer[0])},
    {...letter,answer:[p.letter.indexOf('G')]},{...letter,answer:[p.letter.indexOf('S'),...letter.answer]},
    {...letter,answer:letter.answer.slice(0,-1)},{...letter,answer:[letter.answer[0],...letter.answer]}]){
    assert.equal(send(bad).correct,false);assert.deepEqual(read().journal,[]);
  }
  const other=createStore({filename,now,getLiveActor:(k,c)=>actors.get(k)?.sessionId===c?.sessionId?actors.get(k):null});
  try{
    assert.equal(send(tune).correct,true);
    assert.equal(other.solveLightyear(a.account,tune,a.context).replayed,true);
    assert.equal(send(letter).correct,true);assert.equal(send(stars).correct,true);
    const gate=slip(read(),'gate');assert.deepEqual(gate.answer,[1,2,0]);
    assert.equal(send({...gate,answer:[0,1,2]}).correct,false);
    assert.equal(send(gate).correct,true);assert.equal(send(gate).replayed,true);
    assert.deepEqual(a.profile(),profile);
    assert.deepEqual(read(b).journal,[]);assert.notEqual(read(b).ticket,p.ticket);
    assert.equal(db.prepare('SELECT count(*) n FROM lightyear_pages').get().n,4);
    a.visit('book');a.visit('lightyear',3);
    const saved=other.getLightyear(a.account,a.context);
    assert.deepEqual(saved.journal,['chimes','letter','lens','gate']);
    assert.equal(saved.letter,p.letter);assert.deepEqual(saved.chimes,p.chimes);
    assert.equal(send(slip(saved,'gate')).replayed,true);
  }finally{other.close();}
});

test('绘本 · 不同盒号的三种路线和镜像、暗号均可完成，维护只允许读已存进度',t=>{
  let paused=false;
  const {player,read,send}=setup(t,{isDeploymentDraining:()=>paused});
  const layouts=new Set();
  for(let i=0;i<42;i++){
    const visitor=player('访客'+String.fromCharCode(65+Math.floor(i/26),65+i%26),'lightyear'),p=read(visitor);
    layouts.add(p.letter);assert.equal(p.lens.filter(v=>v===5).length,3);
    assert.equal(p.chimes.length,5);assert.ok(p.chimes.every((v,i)=>!i||v!==p.chimes[i-1]));
    for(const k of parts)assert.equal(send(slip(read(visitor),k),visitor).correct,true);
  }
  assert.ok(layouts.size>=9);
  paused=true;
  const p=read();
  assert.throws(()=>send(slip(p,'lens')),{code:'LIGHTYEAR_PAUSE'});assert.deepEqual(read().journal,[]);
});

test('绘本 · 在面板逐格走路、取消选择、回听、送信、盖印；错误答案可重试，完成后只重读不自动发请求',async t=>{
  const {read,send,a}=setup(t);
  for(const chapter of ['gate','letter','chimes','lens','gate']){
    const p=read();let timer;
    const {root,btn,byId,requests,pending,reply,elements,messages}=counter('lightyear','lightyear','#'+chapter,
      {setTimeout(fn){timer=fn;return 1;},clearTimeout(){timer=null;}},a.profile());
    assert.equal(requests[0].url,'/api/lightyear');await reply(p);
    const path=slip(p,chapter).answer;
    if(chapter==='gate'&&!path.length){
      assert.match(byId('hint').textContent,/三枚星印/);assert.equal(btn('点亮星门'),undefined);
      btn('返回场景').click();assert.equal(messages[0].type,'box-world-close-game');continue;
    }
    const tiles=()=>elements.filter(e=>e.isConnected&&e.tag==='button'&&/ring|bell|tile|token/.test(e.className));
    const play=route=>route.forEach(v=>tiles()[v].click());
    let submit=chapter==='gate'?'点亮星门':'盖上星印';
    assert.ok(btn(submit).disabled);
    if(chapter==='chimes'){
      btn('听一遍').click();
      for(const i of p.chimes){assert.match(byId('hint').textContent,new RegExp((i+1)+' 号铃'));timer();}
      play([0,0,0,0,0]);btn(submit).click();
      await reply(send(requests.at(-1).body));assert.match(byId('hint').textContent,/没有对上/);
    }
    if(chapter==='letter'){
      play([p.letter.indexOf('G')]);assert.match(byId('hint').textContent,/旁边/);
      play([path[0]]);btn('退一步').click();
    }
    if(chapter==='lens'){play([path[0],path[0]]);play([path[1]]);btn('清空').click();}
    play(path);const submitBtn=btn(submit);
    assert.equal(submitBtn.disabled,false);submitBtn.click();submitBtn.click();
    assert.equal(pending.length,1);
    const request=requests.at(-1);
    assert.equal(request.url,'/api/lightyear/solve');assert.equal(request.method,'POST');
    assert.deepEqual([...request.body.answer],path);await reply(send(request.body));
    assert.ok(btn('再玩一次'));assert.ok(requests.every(r=>r.adoptProfile===false));
    btn('再玩一次').click();assert.ok(btn(submit).disabled);root.BoxSceneCounter.close();
    assert.equal(pending.length,0);
  }
  const c=counter('lightyear','lightyear','#gate',{},a.profile());
  await c.reply(read());assert.match(c.byId('hint').textContent,/纪念页/);
  c.btn('查看魅影卡').click();assert.equal(c.messages.at(-1).destination,'kiosk');c.messages.pop();
  assert.equal(c.requests.length,1);c.events.keydown({key:'Escape',preventDefault(){}});
  assert.deepEqual(c.messages.map(m=>m.type),['box-world-close-game']);
});

test('绘本 · 丢回执时重新读取，换人/换场/关窗清掉个人星页，听铃定时器随窗口销毁',async t=>{
  const {a,read,send}=setup(t);let cleaned=false;
  const u=counter('lightyear','lightyear','#lens',{},a.profile());await u.reply(read());
  for(const b of u.elements.filter(e=>e.isConnected&&e.attrs['aria-label']?.endsWith('双环星星')))b.click();
  u.btn('盖上星印').click();send(u.requests.at(-1).body);
  u.pending.shift().reject(new Error('连接断开'));await flush();
  assert.equal(u.btn('再玩一次'),undefined);u.btn('重新翻开').click();
  assert.equal(u.requests.at(-1).url,'/api/lightyear');await u.reply(read());
  assert.ok(u.btn('再玩一次'));u.owner.account='other';u.events['box:profile']();
  assert.equal(u.byId('toolbar').children.length,0);assert.equal(u.btn('再玩一次'),undefined);
  const v=counter('lightyear','lightyear','#letter',{},a.profile());
  v.events['box:scenechanged']();assert.equal(v.requests[0].signal.aborted,true);
  await v.reply(read());assert.equal(v.byId('list').children.length,0);
  const w=counter('lightyear','lightyear','#chimes',{setTimeout:()=>1},a.profile());
  await w.reply(read());w.btn('听一遍').click();
  w.root.clearTimeout=()=>{cleaned=true;};w.root.BoxSceneCounter.close();assert.equal(cleaned,true);
  const bad=counter('lightyear','lightyear','#gate',{},a.profile());
  await bad.reply({...read(),journal:['gate']});assert.ok(bad.btn('重新翻开'));
  assert.equal(counter('lightyear','lightyear','#wrong',{},a.profile()).requests.length,0);
});

test('星印投影 · 进场连线确认后才读，闯关成功即点亮，不让旧回执和其他窗口盖过进度',async t=>{
  const {a,read,send}=setup(t),p=a.profile(),base=read(),events={},nodes=new Map();
  const sender={},frame={contentWindow:sender,getAttribute:()=> 'canvas/lightyear/index.html?v=video-227#chimes'};
  function getElementById(id){
    const el=nodes.get(id)||{dataset:{},attrs:{},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];},
      classList:{toggle(k,on){this[k]=on;},remove(...keys){for(const k of keys)delete this[k];}}};
    nodes.set(id,el);return el;
  }
  let resolve,pending=0,signal;
  const root={BoxAPI:{getProfile:()=>p,request:(url,opts)=>new Promise(r=>{
    assert.equal(url,'/api/lightyear');assert.equal(opts.adoptProfile,false);signal=opts.signal;
    resolve=r;pending++;
  })},BoxOnline:{ready:false},BoxScenes:{current:'lightyear'},
    addEventListener:(e,fn)=>events[e]=fn,removeEventListener:e=>delete events[e]};
  const document={getElementById,querySelector:()=>frame};
  runInNewContext(readFileSync(new URL('../public/legacy/local-lightyear.js',import.meta.url),'utf8'),
    {window:root,document,AbortController});
  const board=root.BoxLightyear,exit=board.mount(),gate=nodes.get('starGate');
  assert.equal(pending,0);root.BoxOnline.ready=true;root.BoxOnline.room={server:p.server,scene:p.scene};
  events['box:online-count']();events['box:online-count']();assert.equal(pending,1);
  const first=send(slip(base,'chimes'));
  board.update(first,{});board.update({...first,account:'other'},sender);
  assert.equal(gate.dataset.progress,undefined);
  board.update(first,sender);assert.equal(gate.dataset.progress,'星印 1 / 3');
  resolve(base);await flush();assert.equal(gate.dataset.progress,'星印 1 / 3');
  assert.equal(nodes.get('starChimes').classList.collected,true);
  assert.equal(nodes.get('starLetter').classList.collected,false);
  for(const part of ['lens','letter'])board.update(send(slip(base,part)),sender);
  assert.equal(gate.classList.unlocked,true);assert.equal(gate.dataset.progress,'开启星门');
  board.update(send(slip(read(),'gate')),sender);assert.equal(gate.dataset.progress,'星河旅人');
  p.account='other';events['box:profile']();assert.equal(gate.dataset.progress,undefined);
  exit();assert.ok(signal.aborted);assert.deepEqual(Object.keys(events),[]);
});

test('星门 · 四步实玩到银行确认、召唤、首飞，过期收起且不再放行；海滩步行不受影响',async t=>{
  const {serverFixture,noon}=await import('./video-room-fixture.mjs');
  const f=await serverFixture(t),a=f.create('星空旅伴'),b=f.create('海边朋友'),w=await a.connect(),peer=await b.connect();
  const read=()=>a.request('/api/lightyear'),p=await w.join('lightyear');
  assert.equal(p.self.scene,'lightyear');
  let journal=await read();
  for(const key of ['letter','lens','chimes','gate']){
    journal=await a.post(slip(journal,key),'/api/lightyear/solve');
    assert.equal(journal.correct,true);
  }
  assert.equal((await a.request('/api/phantom')).status,409);
  await w.join('bank');await peer.join('bank');
  const {ticket,state}=await a.request('/api/phantom');assert.equal(state,'ready');
  assert.equal((await b.request('/api/phantom')).state,'locked');
  const gift=await a.post({ticket,confirm:true},'/api/phantom/redeem');
  assert.equal(gift.status,200);assert.equal(gift.card.worn,false);
  assert.equal((await w.join('dinosaur','error')).code,'island');
  const from=peer.events.length;
  const worn=await a.request('/api/profile',{outfit:{hat:'10181'}});
  assert.equal(worn.profile.movementSpeed,260);
  await peer.wait('profile',e=>e.player?.account===a.p.account&&e.player.hat==='10181'&&e.player.movementSpeed===260,from);
  assert.equal((await w.join('dinosaur')).self.hat,'10181');
  assert.ok(gift.card.expires>noon);
  // The month-long pass survives the seven-day sign-in. Reconnect the day before expiry.
  w.ws.terminate();peer.ws.terminate();f.advance(gift.card.expires-86400000);
  a.signIn();b.signIn();
  const back=await a.connect(),walk=await b.connect();
  assert.equal((await back.join('dinosaur')).self.hat,'10181');
  f.advance(gift.card.expires);
  const expired=await back.wait('account-profile',e=>e.profile?.outfit?.hat==='default'&&!e.profile.inventory.caps.some(r=>r[0]==='10181'));
  assert.equal(expired.profile.movementSpeed,100);
  await back.join('bank');
  assert.equal((await a.request('/api/phantom')).state,'expired');
  assert.equal((await a.request('/api/profile',{outfit:{hat:'10181'}})).status,403);
  const refused=await back.join('dinosaur','error');
  assert.equal(refused.code,'island');assert.equal(refused.resume,'matou');
  assert.equal((await walk.join('beach')).self.scene,'beach');
  assert.equal((await walk.join('dinosaur')).self.scene,'dinosaur');
});
