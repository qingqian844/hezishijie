import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import fixture from './helpers/auth-kunta-fixture.cjs';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';

const room='meditationRoom',start=Date.parse('2026-08-02T23:57:00+08:00'),error=code=>({code:'MEDITATION_'+code});
function game(t){
 let serial=7512406,time=start,drain=false;
 const actors=new Map(),now=()=>time,notices=[];
 const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),isDeploymentDraining:()=>drain,
  getLiveActor:(account,o={})=>{
   const c=actors.get(account);
   if(!c||o.sessionId&&o.sessionId!==c.sessionId)return null;
   return {server:c.server,scene:c.scene,owner:c.owner,teamId:c.teamId,...(o.dojoVisit?{dojoVisit:c.visit}:{})};
  }});
 t.after(()=>store.close());
 const api=createApi({store,now,rateLimits:false,onKunta:(a,revision)=>notices.push({a,revision})});
 function person(name='寒竹',enroll=true){
  const {account}=store.createUser({name,passwordHash:'scrypt$meditation-only'});
  const ctx=store.createSession(account);
  const play=b=>store.kuntaAction(account,b,ctx);
  const kunta=()=>store.getKunta(account).kunta;
  function enter(scene=room,server=1,owner=''){
   store.savePosition(account,{scene,server,visitOwner:owner});
   actors.set(account,{sessionId:ctx.sessionId,scene,server,owner,teamId:null,visit:{id:randomUUID(),until:ctx.expiresAt}});
  }
  const old=(action,fields={})=>play({action,expectedRevision:kunta()?.revision??0,requestId:randomUUID(),...fields});
  if(enroll){
   enter('midao');store.yinweiMissionAction(account,{action:'guard',missionId:1});
   old('enroll');
  }
  enter();
  const read=()=>store.getMeditation(account,ctx).meditation;
  const order=(mode='start',v=read())=>({action:'meditate',mode,id:v.active?.id??null,server:v.server,
    expectedRevision:v.revision,ticket:v.ticket,requestId:randomUUID(),confirmed:true});
  const doIt=mode=>play(order(mode));
  const pulse=(leaving=false)=>store.recordMeditation(account,actors.get(account).visit.id,leaving);
  async function http(body,status=200,suffix='',during){
   const raw=Buffer.from(JSON.stringify(body||{}));
   async function* parts(){yield raw.subarray(0,1);during?.();yield raw.subarray(1);}
   const req=Object.assign(Readable.from(parts()),{method:body?'POST':'GET',
    url:'/api/kunta/'+(body?'action':'meditation')+suffix,socket:{remoteAddress:'127.0.0.1'},
    headers:{host:'local.invalid',origin:'http://local.invalid',cookie:'box_session='+ctx.token,
    'content-type':'application/json','content-length':String(raw.length)}});
   let code,value;
   await api(req,{writeHead(n){code=n;},end(raw){value=JSON.parse(raw);this.writableEnded=true;}});
   assert.equal(code,status,value.message);return value;
  }
  return {account,ctx,kunta,enter,play,old,read,order,doIt,pulse,http};
 }
 return {actors,store,now,person,notices,tick:n=>time+=n,drain:b=>drain=b};
}
test('旧版打坐 · 每满 300 秒结 1 点，半小时封顶，跨午夜、同单核对及重复提交不增发',t=>{
 const {store,person,tick}=game(t),p=person(),initial=p.kunta(),profile=store.getProfile(p.account);
 const startOrder=p.order(),a=p.play(startOrder);
 assert.equal(a.meditation.active.running,true);
 assert.equal(p.kunta().dojo.meditating,true);
 assert.equal(p.kunta().busy,true);
 assert.equal(p.read().busy,false);
 assert.deepEqual(p.play(startOrder).meditationReceipt,a.meditationReceipt);
 tick(1799999);assert.equal(p.read().active.seconds,1799);
 tick(1);assert.equal(p.read().active.running,false);
 const ready=p.read();p.pulse();assert.equal(p.read().ticket,ready.ticket);
 tick(3600000);assert.equal(p.read().active.seconds,1800);
 const finish=p.order('finish'),first=p.play(finish),receipt=first.meditationReceipt;
 assert.equal(receipt.xpAdded,6);assert.equal(receipt.seconds,1800);
 assert.equal(first.meditation.totalXp,6);assert.equal(first.meditation.active,null);
 assert.deepEqual(receipt,p.read().last);
 assert.deepEqual(p.kunta().practiceProgress,initial.practiceProgress);
 assert.deepEqual(p.kunta().dojo,initial.dojo);assert.equal(p.kunta().secretOrders,initial.secretOrders);
 assert.deepEqual(store.getProfile(p.account),profile);
 assert.equal(p.play(finish).replayed,true);
 assert.throws(()=>p.play({...finish,requestId:randomUUID()}),error('STALE'));
 const next=p.doIt('start'),ret=p.play(finish);
 assert.equal(ret.replayed,true);assert.deepEqual(ret.meditationReceipt,receipt);
 assert.deepEqual(ret.meditation,next.meditation);
 assert.throws(()=>p.play({...finish,mode:'pause'}),error('CONFLICT'));
});
test('旧版打坐 · 暂停保留不足一秒的进度，收功只记整秒，余秒跨次折入经验',t=>{
 const {person,tick}=game(t),p=person();
 p.doIt('start');tick(299850);
 const stopped=p.doIt('pause');
 assert.equal(stopped.meditation.active.seconds,299);
 tick(86400000);assert.deepEqual(p.read().active,stopped.meditation.active);
 assert.throws(()=>p.doIt('pause'),error('STATE'));
 p.doIt('resume');tick(149);
 const first=p.doIt('finish');
 assert.equal(first.meditationReceipt.seconds,299);
 assert.equal(first.meditationReceipt.xpAdded,0);
 assert.equal(first.meditation.carry,299);
 p.doIt('start');tick(790);p.doIt('pause');tick(1345000);p.doIt('resume');tick(210);
 const second=p.doIt('finish');
 assert.equal(second.meditationReceipt.seconds,1);
 assert.equal(second.meditationReceipt.xpAdded,1);
 assert.equal(second.meditation.carry,0);
 assert.equal(second.meditation.totalXp,1);
 assert.deepEqual(p.read().last,second.meditationReceipt);
});

test('旧版打坐 · 同一会话的两窗只开一份，切场与换站须手动续坐，走动不把同一秒再记一次',t=>{
 const {person,store,actors,tick}=game(t),p=person(),id=p.account,one=p.order(),two=p.order();
 const started=p.play(one);
 assert.throws(()=>p.play(two),error('STALE'));assert.equal(p.play(one).replayed,true);
 tick(54321);store.savePosition(id,{x:540,y:340,direction:2});
 assert.equal(p.read().active.running,true);
 const stale=p.order('finish');
 tick(14679);p.enter('1');
 assert.equal(p.kunta().busy,false);assert.throws(p.read,error('ROOM'));
 tick(86400000);p.enter(room,2);
 assert.equal(p.read().active.seconds,69);assert.equal(p.read().active.running,false);
 assert.throws(()=>p.play(stale),error('STALE'));
 p.doIt('resume');tick(60000);
 const session=actors.get(id).visit.id;
 p.enter(room,1);tick(5000);assert.equal(p.read().active.seconds,129);
 p.doIt('resume');
 store.recordMeditation(id,session,true);tick(171000);
 const now=p.doIt('finish');assert.equal(now.meditationReceipt.xpAdded,1);
 assert.equal(now.meditationReceipt.id,started.meditation.active.id);
});

test('旧版打坐 · 心跳不倍计，断线、同号换窗和重登不补离线时间，新会话可以核对旧单',t=>{
 const {actors,person,store,tick}=game(t),p=person(),a=p.account;
 p.doIt('start');tick(15000);p.pulse();p.pulse();tick(2250);
 const old=p.order('finish');
 p.pulse(true);actors.delete(a);tick(610000);
 assert.throws(p.read,error('ROOM'));assert.throws(()=>p.play(old),error('ROOM'));
 p.enter();assert.equal(p.read().active.seconds,17);
 assert.throws(()=>p.play(old),error('STALE'));
 p.doIt('resume');tick(60000);p.pulse();
 // No clean leave: a new room identity may recover only the last saved segment.
 tick(500000);p.enter();
 assert.equal(p.read().active.seconds,77);assert.equal(p.read().active.running,false);
 p.doIt('resume');tick(222750);
 const order=p.order('finish'),final=p.play(order);
 assert.equal(final.meditationReceipt.seconds,300);
 const session={...p.ctx};
 Object.assign(p.ctx,store.createSession(a));p.enter(room,4);
 assert.throws(()=>store.getMeditation(a,session),error('ROOM'));
 const retry=p.play(order);assert.equal(retry.replayed,true);
 assert.deepEqual(retry.meditationReceipt,final.meditationReceipt);
 assert.equal(retry.meditation.server,4);assert.equal(retry.meditation.totalXp,1);
});

test('旧版打坐 · 到会话截止即停，缺席、访客、驻地和更换连接均不能冒领',t=>{
 const {person,actors,store,tick,now}=game(t),p=person(),a=p.account,c=actors.get(a);
 c.visit.until=now()+16300;
 p.doIt('start');tick(1000000);p.pulse(true);p.enter();
 assert.equal(p.read().active.seconds,16);
 const ready=p.order('resume'),original=actors.get(a);
 for(const change of [{scene:'1'},{server:9},{teamId:2},{owner:'8999999'},{sessionId:'different'},{visit:null}]){
  actors.set(a,{...original,...change});
  assert.throws(p.read,error('ROOM'));assert.throws(()=>p.play(ready),error('ROOM'));
 }
 actors.set(a,original);store.savePosition(a,{visitOwner:'8999999'});
 assert.throws(p.read,error('ROOM'));assert.throws(()=>p.play(ready),error('ROOM'));
 p.enter();assert.throws(()=>p.play(ready),error('STALE'));
 assert.throws(()=>store.getMeditation(a),error('ROOM'));
});

test('旧版打坐 · 新版训练开始与未领时均互锁，战斗中不能开坐，收功不代替训练任务',t=>{
 const {person,tick}=game(t),p=person();
 const course=()=>p.old('startTraining',{courseId:1});
 const training=course().kunta.dojo.active;
 assert.equal(p.read().training,true);assert.throws(()=>p.doIt('start'),error('TRAINING'));
 tick(3600000);assert.throws(()=>p.doIt('start'),error('TRAINING'));
 const reward=p.old('claimTraining',{trainingId:training.id});assert.equal(reward.trainingReceipt.xpAdded,12);
 const battle=p.old('startPractice').kunta.practice;
 assert.equal(p.read().busy,true);assert.throws(()=>p.doIt('start'),error('BUSY'));
 p.play({action:'abandon',battleId:battle.id,requestId:randomUUID()});
 const before=p.kunta();
 p.doIt('start');
 assert.throws(course,{code:'KUNTA_BUSY'});
 assert.throws(()=>p.old('startPractice'),{code:'KUNTA_BUSY'});
 tick(200000);p.doIt('pause');
 assert.throws(course,{code:'KUNTA_MEDITATING'});
 p.doIt('resume');tick(1800000);assert.throws(course,{code:'KUNTA_MEDITATING'});
 const atCap=p.kunta().dojo;
 const end=p.doIt('finish');
 assert.equal(end.meditationReceipt.xpAdded,6);
 const after=p.kunta();assert.deepEqual(after.dojo,{...before.dojo,energy:100,nextEnergyAt:null});
 assert.equal(atCap.energy,after.dojo.energy);
 assert.deepEqual(after.practiceProgress,before.practiceProgress);
 assert.equal(after.secretOrders,before.secretOrders);
 assert.ok(course().kunta.dojo.active);
});

test('旧版打坐 · 只用本人当前道场的服务端账本，不信客户端时长、奖励和换号请求',async t=>{
 const {person,store,drain,notices,tick}=game(t),p=person(),q=person('细雨'),newbie=person('小苗',false);
 assert.equal((await newbie.http()).meditation.enrolled,false);
 assert.throws(()=>newbie.doIt('start'),error('ENROLL'));
 assert.equal((await p.http(null,400,'?seconds=30')).code,'UNKNOWN_FIELD');
 const v=(await p.http()).meditation,b=p.order('start',v);
 assert.throws(()=>q.play(b),error('STALE'));
 for(const patch of [{seconds:1},{xpAdded:2},{account:p.account},{confirmed:false},{server:0},{mode:'claim'},{id:randomUUID()}])
  assert.throws(()=>p.play({...b,...patch}),error('FIELDS'));
 drain(true);assert.equal((await p.http(b,503)).code,'MEDITATION_PAUSE');drain(false);
 const sent=await p.http(b);assert.equal(sent.meditation.active.running,true);
 assert.equal(sent.kuntaUpdated,undefined);assert.equal(sent.profile,undefined);assert.equal(sent.kunta,undefined);
 assert.equal((await p.http(b)).replayed,true);
 assert.equal(notices.length,1);tick(310999);
 const finish=p.order('finish');
 assert.equal((await p.http(finish,401,'',()=>store.deleteSession('box_session='+p.ctx.token))).code,'AUTH_REQUIRED');
 assert.equal(p.kunta().totalXp,0);
});

test('旧版打坐 · 掉回单后只查不重发，缺单不代为开始，换号查不到他人记录',async t=>{
 const {person,notices,tick,drain}=game(t),p=person(),q=person('飞鸟');
 const order=p.order(),lookup=b=>({action:'meditate',mode:'check',requestId:b.requestId});
 assert.equal((await p.http(lookup(order))).meditationReceipt,null);
 assert.equal(p.read().active,null);assert.equal(notices.length,0);
 const a=await p.http(order);
 assert.deepEqual((await p.http(lookup(order))).meditationReceipt,a.meditationReceipt);
 assert.equal((await q.http(lookup(order))).meditationReceipt,null);
 assert.throws(()=>p.play({...lookup(order),seconds:30}),error('FIELDS'));
 tick(301000);const finish=p.order('finish');drain(true);
 assert.equal((await p.http(lookup(finish))).meditationReceipt,null);
 const ended=await p.http(finish);assert.equal(ended.meditationReceipt.xpAdded,1);
 p.enter(room,3);
 const latest=await p.http(lookup(finish));
 assert.equal(latest.meditation.server,3);
 assert.deepEqual(latest.meditationReceipt,ended.meditationReceipt);assert.equal(latest.meditation.totalXp,1);
 assert.equal(notices.length,2);
});

test('旧版打坐 · 经验封顶且不触发其他礼包，写回单失败时回滚，重试只结算一次',async t=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {createKuntaStore}=await import('../server/kunta-store.mjs');
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 const account='7512407',profile={account,scene:room,server:1,visitOwner:''},
       context={sessionId:'unit-only'},visit={id:randomUUID(),until:start+86400000};
 db.exec("CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT);INSERT INTO users VALUES('7512407','{}')");
 const one=(sql,...a)=>db.prepare(sql).get(...a),run=(sql,...a)=>db.prepare(sql).run(...a);
 let time=start;
 const school=createKuntaStore({db,one,run,now:()=>time,requireProfile:()=>profile,onLevelEarned:assert.fail,
  getLiveActor:()=>({scene:room,server:1,owner:'',dojoVisit:visit}),transaction:fn=>{
   db.exec('BEGIN IMMEDIATE');
   try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}
  }});
 const read=()=>school.getMeditation(account,context).meditation;
 const order=mode=>{const v=read();return {action:'meditate',mode,id:v.active?.id??null,server:1,
  requestId:randomUUID(),expectedRevision:v.revision,ticket:v.ticket,confirmed:true};};
 const play=body=>school.kuntaAction(account,body,context);
 const max=read().maxXp;
 run('INSERT INTO kunta_state VALUES(?,?,?)',account,JSON.stringify({revision:1,totalXp:max-1}),time);
 play(order('start'));time+=1800000;
 const claim=order('finish');
 db.exec("CREATE TRIGGER hold BEFORE INSERT ON kunta_actions BEGIN SELECT raise(abort,'pending'); END");
 assert.throws(()=>play(claim),/pending/);
 assert.equal(read().totalXp,max-1);assert.equal(read().active.seconds,1800);
 assert.equal(one('SELECT count(*) n FROM kunta_events').n,0);
 db.exec('DROP TRIGGER hold');const r=play(claim);
 assert.equal(r.meditationReceipt.xpAdded,1);assert.equal(read().totalXp,max);
 assert.equal(play(claim).replayed,true);
 assert.equal(one("SELECT count(*) n FROM kunta_events WHERE source_kind='meditation'").n,1);
 assert.equal(one('SELECT count(*) n FROM kunta_events').n,1);
 assert.throws(()=>play(order('start')),error('MAX'));
});

test('旧版打坐 · 心跳失联不补最后一段静默时间，计时回退不重复折算',t=>{
 const {person,tick}=game(t),p=person();p.doIt('start');
 tick(15000);p.pulse();tick(30000);p.pulse('lost');
 p.enter();assert.equal(p.read().active.seconds,15);
 p.doIt('resume');tick(29000);p.pulse();tick(-10000);
 assert.throws(()=>p.doIt('finish'),error('CLOCK'));
 tick(11000);assert.equal(p.doIt('finish').meditationReceipt.seconds,45);
});

const source=readFileSync(new URL('../public/legacy/canvas/yinwei/meditation.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../public/legacy/canvas/yinwei/meditation.html',import.meta.url),'utf8');
const {dom,settle}=fixture;
async function ui(game,p,storage=new Map()){
 const {document,Element,Events}=dom(),root=new Events(),host=new Events(),calls=[],posts=[],opened=[];
 const id=n=>document.getElementById(n);
 for(const match of html.matchAll(/<(\w+) [^>]*?id="(\w+)"/g)){
  const e=new Element(match[1]);e.id=match[2];(id('rest')||document.body).append(e);
 }
 const profile={...game.store.getProfile(p.account),name:'<青松>'};
 let timer,loss=false,transform,latency;
 host.BoxAPI={getProfile:()=>profile,async request(url,opts){
  const order=opts.body&&JSON.parse(JSON.stringify(opts.body));calls.push([url,order]);
  assert.equal(opts.adoptProfile,false);
  const r=order?p.play(order):game.store.getMeditation(p.account,p.ctx);
  if(loss){loss=false;throw Error('丢回单');}
  if(transform){const f=transform;transform=null;f(r);}
  if(latency)await new Promise(resolve=>{latency=resolve;});
  return r;
 }};
 host.BoxOnline={ready:true,sceneEpoch:'1',room:{scene:room,server:profile.server,owner:''}};
 host.BoxScenes={current:room};host.postMessage=e=>posts.push(e);
 host.BoxGame={openYinweiFrame:(...args)=>opened.push(args)};
 Object.assign(root,{parent:host,window:root,location:{origin:'http://local.invalid'},document,AbortController,crypto:{randomUUID},
  performance:{now:game.now},setInterval:f=>(timer=f,1),clearInterval:()=>{timer=null;},
  sessionStorage:{getItem:k=>storage.get(k),removeItem:k=>storage.delete(k),setItem:(k,v)=>storage.set(k,v)}});
 vm.runInNewContext(source,root);await settle();
 const find=label=>id('actions')?.querySelectorAll('button').find(e=>e.textContent===label);
 function click(label){const b=find(label);assert.ok(b,label+' / '+id('rest').textContent);b.click();return b;}
 return {host,root,id,profile,calls,posts,opened,find,click,drop:()=>{loss=true;},alter:f=>{transform=f;},
  delay:()=>{latency=true;},resolve(){const f=latency;latency=null;f();},
  tick(n){game.tick(n);timer?.();},closed:()=>!timer};
}

test('打坐界面 · 预览取消无写，倒计时仅作预估，暂停和提前收功都核对真实回单',async t=>{
 const x=game(t),p=x.person(),u=await ui(x,p);
 assert.equal(u.calls[0][0],'/api/kunta/meditation');
 assert.equal(u.id('clock').textContent,'30:00');
 assert.match(u.id('who').textContent,/^<青松>/);
 u.click('开始打坐');u.click('取消');assert.equal(u.calls.length,1);
 u.click('开始打坐');const begin=u.click('确认开始');begin.click();await settle();
 assert.equal(u.calls.length,2);const [url,b]=u.calls[1];assert.equal(url,'/api/kunta/action');
 assert.deepEqual(Object.keys(b).sort(),['action','confirmed','expectedRevision','id','mode','requestId','server','ticket']);
 u.tick(4600);assert.equal(u.id('clock').textContent,'29:56');
 assert.match(u.id('known').textContent,/已核对 0 /);
 u.click('暂停');await settle();u.tick(600000);assert.equal(u.id('clock').textContent,'29:56');
 u.click('继续打坐');await settle();u.tick(295400);await settle();
 assert.match(u.id('estimate').textContent,/经验 \+1/);
 u.click('提前收功');u.root.emit('keydown',{key:'Escape'});assert.equal(p.kunta().totalXp,0);
 u.click('提前收功');u.click('确认收功');await settle();
 assert.match(u.id('last').textContent,/300 秒 · 经验 \+1/);
 assert.equal(p.kunta().totalXp,1);
 u.id('leave').click();assert.equal(u.posts[0].type,'box-world-close-game');assert.ok(u.closed());
});

test('打坐界面 · 丢回单后重开只查单，损坏的经验回执不展示，坐满不会自动领两次',async t=>{
 const x=game(t),p=x.person(),cache=new Map(),u=await ui(x,p,cache);
 u.click('开始打坐');u.drop();u.click('确认开始');await settle();
 assert.ok(u.find('核对上次操作'));assert.equal(cache.size,1);
 u.root.BoxDojo.close();const y=await ui(x,p,cache);
 assert.equal(y.calls[0][1].mode,'check');assert.equal(cache.size,0);
 y.tick(1800000);await settle();assert.ok(y.find('收功入账'));assert.equal(p.kunta().totalXp,0);
 y.click('收功入账');y.alter(d=>d.meditationReceipt.xpAdded=999);y.click('确认收功');await settle();
 assert.ok(y.find('核对上次操作'));assert.doesNotMatch(y.id('rest').textContent,/999/);
 y.click('核对上次操作');await settle();
 assert.equal(y.calls.at(-1)[1].mode,'check');
 assert.equal(y.calls.filter(([,q])=>q?.mode==='finish').length,1);
 assert.match(y.id('last').textContent,/1800 秒 · 经验 \+6/);assert.equal(p.kunta().totalXp,6);
});

test('打坐界面 · 离线冻结，重接手动续坐，切号丢弃迟到响应，新版训练与未登记有去处',async t=>{
 const x=game(t),p=x.person(),u=await ui(x,p);
 u.click('开始打坐');u.click('确认开始');await settle();u.tick(3000);
 p.pulse(true);u.host.BoxOnline.ready=false;u.tick(160000);
 assert.equal(u.id('stage').textContent,'已断开');assert.equal(u.find('提前收功'),undefined);
 p.enter();Object.assign(u.host.BoxOnline,{ready:true,sceneEpoch:'2'});u.tick(100);await settle();
 assert.equal(u.id('clock').textContent,'29:57');assert.ok(u.find('继续打坐'));
 u.delay();u.click('核对进度');u.profile.account='8990001';u.host.emit('box:profile');u.resolve();await settle();
 assert.ok(u.closed());assert.equal(u.id('rest').textContent,'');
 const guest=await ui(x,x.person('蓝草',false));guest.click('前往密道');assert.equal(guest.posts[0].scene,'midao');
 const modern=x.person('竹林');modern.old('startTraining',{courseId:1});
 const m=await ui(x,modern);m.click('去太极鼓');
 assert.equal(m.opened[0][0],'canvas/yinwei/training.html');assert.equal(m.find('开始打坐'),undefined);
});
