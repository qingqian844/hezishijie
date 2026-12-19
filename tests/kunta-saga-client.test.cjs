'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {setup,clone,settle}=require('./helpers/tower-client-fixture.cjs');

async function fixture(t,{enroll=true,scene='ranch',...options}={}){
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const {player,store}=sceneActivity(t),p=player('山间小溪','midao'),a=p.account;
 if(enroll){
  store.yinweiMissionAction(a,{action:'guard',missionId:1});
  store.kuntaAction(a,{action:'enroll',expectedRevision:0,requestId:randomUUID()},p.context);
 }
 p.visit(scene);
 const e=setup({script:'canvas/yinwei/saga.js',account:a,scene,secureRandomOnly:true,profilePatch:p.profile(),...options});
 e.host.BoxAPI.adopt=v=>e.update(v);
 const req=()=>e.requests.at(-1),read=()=>store.getSaga(a);
 const ack=async(data=read())=>{e.ack(req(),data);await settle();};
 const send=()=>store.kuntaAction(a,clone(req().options.body),p.context);
 const friend=name=>{
  const b=player(name,'ranch'),{request}=store.requestFriend(a,b.account);
  store.respondFriend(b.account,request.id,'accept');
  e.emit('box:social',{type:'social-changed'});
 };
 await settle();assert.equal(req().url,'/api/kunta/saga');assert.equal(req().options.adoptProfile,false);
 return {e,p,a,read,send,ack,req,friend,store};
}
test('三国体验 · 从接取、两次同意到领奖，进度只认服务端，弱网按原请求核账',async t=>{
 const {e,p,a,read,ack,send,req,friend}=await fixture(t);
 await ack();
 assert.match(e.app.textContent,/桃园结义/);assert.match(e.app.textContent,/0\s*\/\s*2/);
 const b=e.button('开始任务');b.click();b.click();
 assert.equal(e.requests.length,2);
 const first=clone(req().options.body);
 assert.deepEqual(first,{action:'startSaga',stage:1,server:1,scene:'ranch',requestId:first.requestId,expectedRevision:1});
 assert.match(first.requestId,/^[a-f0-9]{32}$/);assert.equal(req().options.adoptProfile,false);assert.equal(req().url,'/api/kunta/action');
 send();req().reject(Error('lost'));await settle();assert.ok(!e.button('领取奖励'));
 e.button('核对结果').click();assert.deepEqual(clone(req().options.body),first);
 await ack(send());assert.ok(e.button('打开好友册'));
 e.button('打开好友册').click();
 assert.deepEqual(e.messages[0],{data:{type:'box-world:journey-go',rule:'saga',destination:'friends',target:{account:a,scene:'ranch',server:1}},origin:'http://localhost:3210'});
 friend('小雪');assert.equal(req().url,'/api/kunta/saga');
 const one=read();friend('晓月');await ack(one);assert.equal(req().url,'/api/kunta/saga');await ack();
 assert.match(e.app.textContent,/2\s*\/\s*2/);
 const before=e.profile.coins;e.button('领取奖励').click();
 const claim=clone(req().options.body);assert.equal(claim.action,'claimSaga');assert.notEqual(claim.requestId,first.requestId);
 const earned=send();await ack({...earned,profile:{...earned.profile,account:'9999'}});
 assert.equal(e.profile.coins,before);assert.ok(!e.button('领取奖励')||e.button('领取奖励').disabled);
 e.button('核对结果').click();assert.deepEqual(clone(req().options.body),claim);
 await ack(send());assert.equal(e.profile.coins,p.profile().coins);assert.equal(e.profile.coins,before+50);
 assert.match(e.app.textContent,/已领取/);assert.equal(e.saveAccess,0);
 e.button('前往密道').click();assert.equal(e.messages.at(-1).data.destination,'midao');
});
test('三国体验 · 未登记只导向守卫，异地和锁定页不开始任务，切号或关窗后不采纳回包',async t=>{
 const {e,ack}=await fixture(t,{enroll:false});await ack();
 assert.ok(!e.button('开始任务'));e.button('前往密道').click();assert.equal(e.messages[0].data.destination,'midao');
 const f=await fixture(t,{scene:'1'});await f.ack();
 f.e.button('前往妞妞小庄牧场').click();assert.equal(f.e.messages[0].data.destination,'ranch');
 f.e.button('辕门射戟').click();assert.ok(!f.e.button('开始任务'));assert.ok(!f.e.button('前往沙漠'));
 for(const leave of [v=>v.update({account:'99887'}),v=>v.update({scene:'midao'}),v=>v.emit('box:logout'),v=>v.context.BoxSaga.close()]){
  const f=await fixture(t);await f.ack();f.e.button('开始任务').click();const reply=f.send();leave(f.e);
  await f.ack(reply);f.e.emit('box:social',{type:'social-changed'});
  assert.equal(f.e.app.textContent,'');assert.equal(f.e.requests.length,2);
 }
});
test('三国体验 · 无效进度、过期回包、网络故障和缺少随机数均不能假报完成',async t=>{
 const {e,ack,read,req}=await fixture(t);
 const fail=read();fail.steps[0].status='claimed';await ack(fail);
 assert.ok(!e.button('开始任务'));assert.ok(!e.button('领取奖励'));
 e.button('更新进度').click();await ack();
 e.button('开始任务').click();req().reject(Object.assign(Error('版本有变'),{status:409}));await settle();
 assert.equal(req().url,'/api/kunta/saga');await ack();
 e.button('更新进度').click();await ack({...read(),revision:0});
 assert.ok(!e.button('开始任务')||e.button('开始任务').disabled);
 e.button('更新进度').click();req().reject(Error('offline'));await settle();const n=e.requests.length;
 e.tick(60000);assert.equal(e.requests.length,n);
 const u=await fixture(t,{nonceUnavailable:true});await u.ack();u.e.button('开始任务').click();
 assert.equal(u.e.requests.length,1);assert.match(u.e.app.textContent,/编号/);
});

test('三国体验 · 推送与读取交叉仅补一次，自己的写入通知不反复刷新',async t=>{
 const {e,p,a,req,read,ack,send}=await fixture(t);
 const before=read();await ack();
 e.button('更新进度').click();
 e.emit('box:kunta-updated',{account:a,revision:2});
 e.emit('box:kunta-updated',{account:a,revision:2});
 await ack(before);assert.equal(e.requests.length,3);await ack(before);assert.equal(e.requests.length,3);
 e.button('开始任务').click();assert.equal(req().options.method,'POST');
 const result=send();e.emit('box:kunta-updated',{account:a,revision:result.saga.revision});await ack(result);
 assert.equal(e.requests.length,4);assert.ok(e.button('打开好友册'));assert.equal(p.profile().scene,'ranch');
});
test('三国体验 · 已领奖回包晚于新钱包时不倒写余额，仍显示服务端回执',async t=>{
 const {e,p,friend,send,ack}=await fixture(t);
 await ack();e.button('开始任务').click();await ack(send());
 friend('春水');await ack();friend('桃花');await ack();
 e.button('领取奖励').click();const result=send();
 const newer=p.profile().coins+200;e.update({revision:p.profile().revision+1,coins:newer});
 await ack(result);assert.equal(e.profile.coins,newer);assert.match(e.app.textContent,/已领取/);
});

test('三国宝典 · 跨图可查真实进度，同图也要找委托人，不能直接接取或领取',async t=>{
 for(const scene of ['ranch','coffee2']){
  const x=await fixture(t,{scene,search:'?v=video-204&guide=1'});await x.ack();
  assert.match(x.e.app.textContent,/宝典只指路/);assert.ok(!x.e.button('开始任务'));
  x.e.button(scene==='ranch'?'找小妞':'前往妞妞小庄牧场').click();
  assert.equal(x.e.messages.at(-1).data.destination,'ranch');
  assert.equal(x.e.requests.length,1);assert.equal(x.read().steps[0].status,'available');
 }
});

test('三国宝典 · 同地可领奖时仍只指路，关闭后旧导航不能再次触发',async t=>{
 const {e,p,a,store,read,ack,friend}=await fixture(t,{search:'?guide=1'});
 store.kuntaAction(a,{action:'startSaga',stage:1,scene:'ranch',server:1,expectedRevision:1,requestId:randomUUID()},p.context);
 friend('青松');friend('明月');await ack();if(e.requests.length>1)await ack();
 assert.equal(read().steps[0].status,'ready');
 assert.ok(!e.button('领取奖励'));assert.ok(!e.button('开始任务'));
 const before=p.profile().coins,go=e.button('找小妞');go.click();
 assert.equal(e.messages.at(-1).data.destination,'ranch');e.context.BoxSaga.close();go.click();
 assert.equal(e.messages.length,1);assert.equal(p.profile().coins,before);assert.equal(read().steps[0].receipt,null);
 assert.ok(e.requests.every(r=>r.url==='/api/kunta/saga'&&!r.options.method));
});

async function dock({random=true}={}){
 const {document,Events}=require('./helpers/tower-client-fixture.cjs').dom();
 const fs=require('node:fs'),vm=require('node:vm'),at=__dirname+'/../public/legacy/canvas/yinwei/';
 const root=new Events(),host=new Events(),requests=[],messages=[],player={account:'8111',scene:'matou',server:1};
 const api={getProfile:()=>player,request:(url,options)=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}))};
 const id=name=>document.getElementById(name);
 for(const m of fs.readFileSync(at+'straw.html','utf8').matchAll(/<(\w+)\b[^>]* id="(\w+)"/g)){
  const n=document.createElement(m[1]);n.id=m[2];document.body.append(n);
 }
 Object.assign(host,{BoxAPI:api,postMessage:v=>messages.push(clone(v))});
 Object.assign(root,{window:root,parent:host,document,location:{origin:'http://localhost'},crypto:random?require('node:crypto'):{},
  rules:await import('../public/legacy/canvas/yinwei/straw-rules.mjs')});
 const code=fs.readFileSync(at+'straw.mjs','utf8').replace(/^import .+;/,'const {charts,sail}=window.rules;');
 vm.runInNewContext(code,root);
 const req=()=>requests.at(-1);
 const row=(status='active',revision=3)=>({account:'8111',scene:'matou',server:1,revision,
   steps:[{},{},{},{id:4,status,need:1,count:Number(['ready','claimed'].includes(status)),chart:0}]});
 const ack=async body=>{req().resolve(body);await settle();};
 const play=(moves='LLRRRL')=>{for(const m of moves)id(m==='L'?'takeL':'takeR').onclick();};
 return {root,id,requests,req,row,ack,play,player,host,messages};
}
test('码头借箭 · 练习局不写进度，失衡后能回退，任务局丢包按相同六步核账',async()=>{
 const d=await dock();await d.ack(d.row('available'));
 d.play('LLL');assert.match(d.id('status').textContent,/失去平衡/);
 assert.equal(d.id('takeL').disabled,true);d.id('undo').onclick();d.play('RRRL');
 assert.match(d.id('status').textContent,/练习成功/);assert.equal(d.requests.length,1);
 d.host.emit('box:kunta-updated',{detail:{account:d.player.account,revision:4}});
 await d.ack(d.row('active',4));
 assert.equal(d.id('left').textContent,'0');d.play();d.play();
 const body=clone(d.req().options.body);assert.equal(d.requests.length,3);
 assert.deepEqual(body,{action:'sailSaga',stage:4,expectedRevision:4,chart:0,moves:'LLRRRL',scene:'matou',server:1,requestId:body.requestId});
 assert.match(body.requestId,/^[0-9a-f]{32}$/);
 d.req().reject(Error('lost'));await settle();d.id('station').onclick();assert.equal(d.messages.length,0);
 d.id('retry').onclick();assert.deepEqual(clone(d.req().options.body),body);
 await d.ack({saga:d.row('ready',4)});assert.equal(d.id('retry').hidden,false);
 d.id('retry').onclick();await d.ack({saga:d.row('ready',5)});assert.match(d.id('status').textContent,/借箭成功/);
 assert.equal(d.id('retry').hidden,true);d.id('station').onclick();assert.equal(d.messages[0].destination,'1');
 d.root.BoxSaga.close();d.id('station').onclick();assert.equal(d.messages.length,1);
});
test('码头借箭 · 无随机源、切号和版本冲突不提前交付',async()=>{
 const f=await dock({random:false});await f.ack(f.row());f.play();
 assert.match(f.id('status').textContent,/操作编号/);assert.equal(f.requests.length,1);
 const d=await dock();await d.ack(d.row());d.play();
 d.req().reject(Object.assign(Error('请刷新'),{status:409}));await settle();
 assert.equal(d.req().url,'/api/kunta/saga');await d.ack(d.row('active',4));assert.equal(d.id('left').textContent,'0');
 d.play();d.player.account='8222';d.host.emit('box:profile');await d.ack({saga:d.row('ready',5)});
 assert.doesNotMatch(d.id('status').textContent,/借箭成功/);d.id('station').onclick();assert.equal(d.messages.length,0);
});

test('三国体验 · 巧借东风和火烧赤壁共用前置，MOMO 接取按钮与站长各引向自己的任务',async t=>{
 function branch(v){
  for(const s of v.steps.slice(0,4)){
   s.status='claimed';s.count=s.need;s.receipt={stage:s.id,at:1,coins:s.coins,xpAdded:s.xp,feathers:s.feathers};
  }
  v.steps[4].status='available';v.steps[5].status='available';return v;
 }
 for(const [scene,id,route,key] of [['oasis',5,'风沙怪算术战','sand'],['1',6,'前往火焰山','volcano']]){
  const d=await fixture(t,{scene}),v=branch(d.read());await d.ack(v);
  d.e.button('开始任务').click();assert.equal(d.req().options.body.stage,id);
  v.steps[id-1].status='active';v.revision++;await d.ack({saga:v});
  d.e.button(route).click();assert.equal(d.e.messages.at(-1).data.destination,key);
  d.e.button('草船借箭').click();assert.ok(d.e.button('查看巧借东风'));assert.ok(d.e.button('查看火烧赤壁'));
 }
 const locked=await fixture(t,{scene:'oasis'});await locked.ack();
 assert.match(locked.e.app.textContent,/先完成「草船借箭」/);assert.ok(!locked.e.button('开始任务'));
 const bad=await fixture(t,{scene:'1'}),v=branch(bad.read());v.steps[5].after=5;
 await bad.ack(v);assert.ok(!bad.e.button('开始任务'));
});

test('三国体验 · 七八两关从站长接取，宝典在丛林才有捕鸟按钮，未做东风不挡任务',async t=>{
 function advance(v,id,status){
  for(const s of v.steps.slice(0,id-1)){
   if(s.id===5){s.status='available';continue;}
   s.status='claimed';s.count=s.need;s.receipt={stage:s.id,at:1,coins:s.coins,xpAdded:s.xp,feathers:s.feathers};
  }
  v.steps[id-1].status=status;
  return v;
 }
 for(const [id,route,key] of [[7,'前往湿地','rain'],[8,'去码头乘船','quay']]){
  const d=await fixture(t,{scene:'1'}),v=advance(d.read(),id,'available');await d.ack(v);
  d.e.button('开始任务').click();assert.equal(d.req().options.body.stage,id);
  v.steps[id-1].status='active';v.revision++;await d.ack({saga:v});
  assert.ok(!d.e.button('丛林捕鸟'));d.e.button(route).click();
  assert.equal(d.e.messages.at(-1).data.destination,key);
 }
 const d=await fixture(t,{scene:'forest',search:'?guide=1'});await d.ack(advance(d.read(),8,'active'));
 d.e.button('丛林捕鸟').click();assert.equal(d.e.messages.at(-1).data.destination,'bird');
});
