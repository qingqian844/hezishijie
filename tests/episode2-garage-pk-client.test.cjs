const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createGaragePKHarness,settle}=require('./helpers/garage-pk-client-harness.cjs');
const copy=value=>JSON.parse(JSON.stringify(value));

// Formal stores, real friendship and owned cars in an isolated SQLite memory
// database. Only authenticated presence, DOM, clocks and request delivery are
// adapters here; Cookie/WS policy belongs to the separate HTTP suite.
async function fixture(t,{carsA=true,trainA=false}={}){
 const {createStore}=await import('../server/store.mjs');let time=2000000000000,number=9620000,hold='',transform=null,rejectNext=false;
 const presence=new Map(),calls=[],harnesses=[];
 const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=>String(++number),getPresence:account=>presence.get(account)||{online:false,authenticated:false}});
 const a=store.createUser({name:'好友赛车甲',passwordHash:'scrypt$garage-pk-client-isolated'}).account,b=store.createUser({name:'好友赛车乙',passwordHash:'scrypt$garage-pk-client-isolated'}).account,c=store.createUser({name:'另一账户丙',passwordHash:'scrypt$garage-pk-client-isolated'}).account;
 const friendship=store.requestFriend(a,b).request;store.respondFriend(b,friendship.id,'accept');const friendship2=store.requestFriend(a,c).request;store.respondFriend(c,friendship2.id,'accept');
 const own=carsA?store.garageAction(a,{action:'claimStarter'}).garage.cars[0].instanceId:null,opponent=store.garageAction(b,{action:'claimStarter'}).garage.cars[0].instanceId;
 if(trainA)for(let n=0;n<5;n++){store.garageAction(a,{action:'buySupply',kind:'wrenches',quantity:15});const training=store.garageAction(a,{action:'train',instanceId:own,mode:'basic'}).training;time+=60000;store.garageAction(a,{action:'finishTraining',trainingId:training.trainingId});}
 function room(account,owner=b,scene='garage',server=1){store.savePosition(account,{scene,server,visitOwner:owner});presence.set(account,{online:true,authenticated:true,owner,scene,server});}
 room(a);room(b);room(c,c);
 function request(url,options,account){
  const call={url,options,account};calls.push(call);try{if(rejectNext){rejectNext=false;throw Error('本次连接失败');}const parsed=new URL(url,'http://fixture');call.result=copy(parsed.pathname==='/api/garage'?store.getGarage(account,parsed.searchParams.get('owner')||account):parsed.pathname==='/api/garage/pk'?store.getGaragePk(account):store.garagePkAction(account,copy(options.body)));if(transform){call.result=transform(call.result);transform=null;}}catch(error){call.error=error;}
  if(hold==='all'||hold===(options.method||'GET'))return new Promise((resolve,reject)=>{call.deliver=async()=>{call.error?reject(call.error):resolve(call.result);await settle();};});return call.error?Promise.reject(call.error):Promise.resolve(call.result);
 }
 function harness(account,owner=b){const e=createGaragePKHarness({profile:store.getProfile(account),request,owner,now:()=>time,advance:ms=>time+=ms});harnesses.push(e);return e;}
 const e=harness(a),r=harness(b);
 t.after(()=>{for(const h of harnesses)h.dispatch('pagehide');store.close();});
 async function choose(){e.garage.open();await settle();e.garage.openCarDetails(opponent);assert.equal(e.button('训练').disabled,true);e.button('赛车PK').click();await settle();}
 async function invite(){await choose();e.button('发起赛车PK').click();await settle();return e.api.pk;}
 async function start(){const pk=await invite();await r.api.refresh();r.get('#garagePKNotification').click();await settle();r.button('接受邀请').click();await settle();await e.api.refresh();return e.api.pk;}
 const writes=()=>calls.filter(call=>call.options.method==='POST');
 return{store,a,b,c,e,r,own,opponent,calls,harness,choose,invite,start,writes,room,hold:value=>hold=value,transform:fn=>transform=fn,reject:()=>rejectNext=true,now:()=>time,advance:ms=>time+=ms};
}
const racers=e=>e.context.document.body.querySelectorAll('.garage-pk-racer');

test('actual friend detail opens only a PK chooser with actor-owned cars and exact authenticated invite fields',async t=>{
 const f=await fixture(t);await settle();const hostBefore=copy(f.store.getGarage(f.b).garage),actorBefore=copy(f.store.getProfile(f.a));await f.choose();
 assert.equal(f.e.garage.visible,false);assert.equal(f.e.api.visible,true);assert.equal(f.e.get('.garage-pk-car-option').dataset.instanceId,f.own);assert.equal(f.e.button('发起赛车PK').disabled,false);assert.equal(f.writes().length,0);
 f.e.button('发起赛车PK').click();await settle();assert.equal(f.e.api.pk.status,'pending');const post=f.writes()[0];assert.deepEqual(Object.keys(post.options.body).sort(),['action','expectedVersion','garageOwner','opponentCarInstanceId','ownCarInstanceId','requestId'].sort());assert.equal(post.options.adoptProfile,false);assert.equal(post.account,f.a);assert.equal(post.options.body.ownCarInstanceId,f.own);assert.equal(post.options.body.opponentCarInstanceId,f.opponent);assert.equal(post.options.body.garageOwner,f.b);
 assert.deepEqual(copy(f.store.getGarage(f.b).garage),hostBefore);assert.equal(f.e.profile.account,f.a);assert.equal(f.e.profile.coins,actorBefore.coins);assert.equal(f.e.profile.inventory.transports.length,actorBefore.inventory.transports.length);assert.equal(f.e.api.pk.racers.length,0);
});

test('two real clients accept the same race, share server countdown and render exactly two actual cars then a draw',async t=>{
 const f=await fixture(t);await settle();const pk=await f.start();assert.equal(pk.status,'active');assert.equal(f.r.api.pk.pkId,pk.pkId);assert.equal(f.e.get('.garage-pk-countdown').textContent,'3');assert.equal(f.r.get('.garage-pk-countdown').textContent,'3');
 assert.equal(racers(f.e).length,2);assert.deepEqual(racers(f.e).map(el=>el.dataset.account).sort(),[f.a,f.b].sort());assert.equal(f.e.context.document.body.querySelectorAll('.garage-pk-racer-image').length,2);assert.equal(f.e.get('.garage-demo-racer'),null);assert.equal(f.e.get('.garage-demo-bubble'),null);
 f.advance(1000);f.e.advance(0);f.r.advance(0);assert.equal(f.e.get('.garage-pk-countdown').textContent,'2');assert.equal(f.r.get('.garage-pk-countdown').textContent,'2');f.advance(2000);f.e.advance(0);f.r.advance(0);assert.equal(f.e.get('.garage-pk-countdown').hidden,true);assert.equal(f.r.get('.garage-pk-countdown').hidden,true);
 f.advance(10000);f.e.advance(0);f.r.advance(0);assert.deepEqual(racers(f.e).map(el=>el.dataset.progress),racers(f.r).map(el=>el.dataset.progress));assert.ok(Number(racers(f.e)[0].dataset.progress)>0);await settle();
 f.advance(pk.readyAt-f.now());await f.e.api.refresh();await f.r.api.refresh();assert.equal(f.e.api.pk.status,'completed');assert.equal(f.r.api.pk.status,'completed');assert.equal(f.e.get('.garage-pk-result').dataset.outcome,'draw');assert.equal(f.r.get('.garage-pk-result').dataset.outcome,'draw');assert.equal(f.e.get('.garage-pk-rank').textContent,'平局');assert.equal(f.e.get('.garage-pk-participated').textContent,'参与完成');assert.match(f.e.get('.garage-pk-paint-note').textContent,/装饰查看涂装/);assert.doesNotMatch(f.e.get('.garage-pk-result').textContent,/1000|能量|奖励/);
 assert.equal(f.e.api.pk.receipt.account,f.a);assert.equal(f.r.api.pk.receipt.account,f.b);assert.notEqual(f.e.api.pk.receipt.id,f.r.api.pk.receipt.id);assert.equal(f.writes().length,2);assert.ok(f.writes().every(row=>['invite','accept'].includes(row.options.body.action)));f.e.button('返回车库').click();await settle();assert.equal(f.e.api.visible,false);assert.equal(f.e.garage.state.owner.account,f.b);
});

test('completed real training produces server winner and loser without forcing first place or granting UI rewards',async t=>{
 const f=await fixture(t,{trainA:true});await settle();const pk=await f.start();assert.ok(pk.racers[0].durationMs<pk.racers[1].durationMs);f.advance(pk.readyAt-f.now());await f.e.api.refresh();await f.r.api.refresh();assert.equal(f.e.get('.garage-pk-result').dataset.outcome,'won');assert.equal(f.r.get('.garage-pk-result').dataset.outcome,'lost');assert.match(f.e.get('.garage-pk-rank').textContent,/第 1 名/);assert.equal(f.r.get('.garage-pk-rank').textContent,'第 2 名');assert.equal(f.r.get('.garage-pk-participated').textContent,'参与完成');assert.equal(f.writes().length,2);
});

test('recipient reject and participant cancel use real transitions; detached and duplicate controls cannot submit twice',async t=>{
 const f=await fixture(t);await settle();let pk=await f.invite();await f.r.api.refresh();f.r.get('#garagePKNotification').click();await settle();const accept=f.r.button('接受邀请'),reject=f.r.button('拒绝邀请');reject.click();reject.click();await settle();accept.click();assert.equal(f.r.api.pk.status,'rejected');assert.equal(f.store.getGaragePk(f.b).garagePk.history[0].receipt,null);assert.equal(f.writes().length,2);
 f.e.api.close();await f.e.api.refresh();pk=await f.invite();const cancel=f.e.button('取消邀请');cancel.click();cancel.click();await settle();assert.equal(f.e.api.pk.status,'cancelled');assert.equal(f.writes().length,4);assert.equal(f.store.getGaragePk(f.a).garagePk.current,null);assert.equal(f.e.get('.garage-pk-rank'),null);
});

test('late old pending GET cannot overwrite newer active state or regress PK version/time',async t=>{
 const f=await fixture(t);await settle();await f.invite();f.hold('GET');const pendingRead=f.e.api.refresh(),old=f.calls.at(-1);assert.equal(old.result.garagePk.current.status,'pending');f.hold('');await f.r.api.refresh();f.r.get('#garagePKNotification').click();await settle();f.r.button('接受邀请').click();await settle();f.e.api.close();f.e.api.open(f.r.api.pk.pkId);await settle();const active=f.e.api.pk,version=f.e.api.state.version;await old.deliver();await pendingRead;assert.equal(f.e.api.pk.status,'active');assert.equal(f.e.api.pk.pkId,active.pkId);assert.equal(f.e.api.state.version,version);assert.equal(f.e.get('.garage-pk-countdown').textContent,'3');
});

test('old GET and invite response cannot reenter the same owner after a leave or alter another account',async t=>{
 const f=await fixture(t);await settle();await f.choose();f.hold('POST');f.e.button('发起赛车PK').click();const post=f.calls.at(-1);assert.equal(post.result.pk.status,'pending');const oldInvite=f.e.button('发起赛车PK');f.e.scene('home');f.e.scene('garage');f.e.setOwner(f.b);await settle();assert.equal(f.e.api.visible,false);f.hold('');await post.deliver();assert.equal(f.e.api.visible,false);oldInvite.click();assert.equal(f.writes().length,1);
 f.hold('GET');f.e.api.open(post.result.pk.pkId);const read=f.calls.at(-1);f.e.setOwner(f.c);f.e.adopt(f.store.getProfile(f.c));await read.deliver();assert.equal(f.e.api.visible,false);assert.equal(f.e.profile.account,f.c);assert.equal(f.e.api.state,null);assert.equal(f.e.get('#garagePKLayer'),null);
});

test('close, scene changes, owner changes and pagehide cancel reads/animation without old buttons or automatic reopen',async t=>{
 const f=await fixture(t);await settle();await f.start();const exit=f.e.button('退出比赛'),before=f.writes().length;f.e.api.close();assert.equal(f.e.get('#garagePKLayer'),null);assert.equal([...f.e.intervals.values()].filter(row=>row.delay===50).length,0);assert.equal(f.e.intervals.size,1,'only the current garage invitation watcher remains');exit.click();assert.equal(f.writes().length,before);
 await f.e.api.refresh();assert.equal(f.e.api.visible,false);f.e.scene('home');assert.equal(f.e.intervals.size,0);assert.equal(f.e.get('#garagePKNotification'),null);f.e.scene('garage');await settle();f.e.setOwner(f.c);await settle();assert.equal(f.e.api.visible,false);assert.equal(f.e.get('#garagePKNotification'),null);f.e.dispatch('pagehide');assert.equal(f.e.intervals.size,0);assert.equal(f.e.timeouts.size,0);
});

test('account/server revision guards discard old wallets and foreign owner or participant state',async t=>{
 const f=await fixture(t);await settle();await f.choose();const currentProfile=copy(f.e.profile);f.e.adopt({...currentProfile,revision:currentProfile.revision+100,coins:9876});await f.e.api.refresh();assert.equal(f.e.profile.coins,9876);assert.equal(f.e.profile.revision,currentProfile.revision+100);
 f.e.adopt({...f.store.getProfile(f.a),revision:currentProfile.revision+101,server:2});assert.equal(f.e.api.visible,false);assert.equal(f.e.get('#garagePKLayer'),null);assert.equal(f.e.get('#garagePKNotification'),null);f.e.dispatch('pagehide');assert.equal(f.e.intervals.size,0);
});

test('malformed PK account/room/version cannot replace accepted real state and empty self cars cannot invite',async t=>{
 const f=await fixture(t);await settle();await f.invite();const pk=f.e.api.pk;
 for(const corrupt of [value=>({...value,garagePk:{...value.garagePk,account:f.b}}),value=>({...value,garagePk:{...value.garagePk,version:-1}}),value=>({...value,garagePk:{...value.garagePk,current:{...value.garagePk.current,garageOwner:f.c}}}),value=>({...value,garagePk:{...value.garagePk,current:{...value.garagePk.current,server:2}}})]){f.transform(corrupt);await f.e.api.refresh();assert.equal(f.e.api.pk.pkId,pk.pkId);assert.match(f.e.get('.garage-pk-status').textContent,/资料无效/);f.e.button('重新读取').click();await settle();assert.equal(f.e.get('.garage-pk-status').textContent,'');}
 const empty=await fixture(t,{carsA:false});await settle();await empty.choose();assert.equal(empty.e.button('发起赛车PK').disabled,true);assert.match(empty.e.get('.garage-pk-empty').textContent,/还没有赛车/);assert.equal(empty.writes().length,0);assert.equal(empty.e.api.openChallenge(empty.a,empty.opponent),false);
});

test('real invitation polling and account-only WS invalidation load server state without granting task actions',async t=>{
 const f=await fixture(t);await settle();await f.invite();assert.equal(f.r.get('#garagePKNotification'),null);f.r.advance(1200);await settle();assert.match(f.r.get('#garagePKNotification').textContent,/收到.*邀请/);const count=f.calls.length;f.r.dispatch('box:garage-pk',{account:f.a});await settle();assert.equal(f.calls.length,count);f.r.dispatch('box:garage-pk',{account:f.b});await settle();assert.equal(f.calls.at(-1).url,'/api/garage/pk');assert.equal(f.r.api.visible,false);assert.equal(f.writes().length,1);assert.ok(f.calls.every(row=>!row.url.includes('/missions')));
});

test('old completed race response cannot replace a newly invited PK or resurrect a closed result',async t=>{
 const f=await fixture(t);await settle();const first=await f.start();f.advance(first.readyAt-f.now());f.hold('GET');const completionRead=f.e.api.refresh(),old=f.calls.at(-1);assert.equal(old.result.garagePk.history[0].status,'completed');f.hold('');f.e.api.close();await f.e.api.refresh();const second=await f.invite();assert.notEqual(second.pkId,first.pkId);await old.deliver();await completionRead;assert.equal(f.e.api.pk.pkId,second.pkId);assert.equal(f.e.api.pk.status,'pending');assert.equal(f.e.get('.garage-pk-result'),null);f.e.api.close();f.e.dispatch('box:garage-pk',{account:f.a});await settle();assert.equal(f.e.api.visible,false);
});

test('same-scope lower PK version or older server timestamp cannot rewind an accepted snapshot',async t=>{
 const f=await fixture(t);await settle();await f.start();const accepted=f.e.api.state,pk=f.e.api.pk;
 f.transform(value=>({...value,garagePk:{...value.garagePk,version:value.garagePk.version-1}}));await f.e.api.refresh();assert.equal(f.e.api.state,accepted);assert.equal(f.e.api.pk.pkId,pk.pkId);assert.match(f.e.get('.garage-pk-status').textContent,/资料无效/);
 f.e.button('重新读取').click();await settle();const state=f.e.api.state;f.transform(value=>({...value,serverTime:value.serverTime-1000}));await f.e.api.refresh();assert.equal(f.e.api.state,state);assert.equal(f.e.get('.garage-pk-countdown').textContent,'3');
});

test('server expiry and active cancellation end participation without a result receipt or fake finish action',async t=>{
 const f=await fixture(t);await settle();const invite=await f.invite();f.advance(invite.expiresAt-f.now());await f.e.api.refresh();assert.equal(f.e.api.pk.status,'expired');assert.equal(f.e.api.pk.receipt,null);assert.equal(f.e.get('#garagePKNotification'),null);assert.equal(f.e.get('.garage-pk-result'),null);
 f.e.api.close();const active=await f.start();f.r.button('退出比赛').click();await settle();await f.e.api.refresh();assert.equal(f.r.api.pk.status,'cancelled');assert.equal(f.e.api.pk.status,'cancelled');assert.equal(f.e.api.pk.pkId,active.pkId);assert.equal(f.e.api.pk.receipt,null);assert.match(f.r.get('.garage-pk-ended').textContent,/取消/);assert.equal(f.writes().at(-1).options.body.action,'cancel');assert.ok(f.writes().every(row=>!['finish','finishRace','input'].includes(row.options.body.action)));
});

test('formal local-online bridges only its authenticated actor PK notification while the room is still joining',async t=>{
 const f=await fixture(t);await settle();await f.invite();const context=f.r.context,sockets=[];
 class Socket{static OPEN=1;static CLOSED=3;constructor(){this.readyState=0;this.sent=[];sockets.push(this);}send(body){this.sent.push(JSON.parse(body));}receive(packet){this.onmessage?.({data:JSON.stringify(packet)});}close(){this.readyState=3;}}
 context.WebSocket=Socket;context.location={protocol:'http:',host:'fixture.invalid',origin:'http://fixture.invalid'};context.fetch=async()=>({ok:true,json:async()=>Array(8).fill('<path/>')});context.BoxGame.moveTo=()=>{};context.parent=context;context.top=context;
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/local-online.js'),'utf8'),context,{filename:'local-online.js'});context.BoxOnline.start({profile:f.r.profile});t.after(()=>context.BoxOnline.close());const socket=sockets[0];socket.readyState=Socket.OPEN;socket.receive({type:'ready',account:f.b});assert.equal(context.BoxOnline.ready,false);
 const count=f.calls.length;socket.receive({type:'garage-pk-updated',account:f.a});await settle();assert.equal(f.calls.length,count);assert.equal(f.r.get('#garagePKNotification'),null);socket.receive({type:'garage-pk-updated',account:f.b});await settle();assert.equal(f.calls.at(-1).account,f.b);assert.equal(f.calls.at(-1).url,'/api/garage/pk');assert.match(f.r.get('#garagePKNotification').textContent,/收到.*邀请/);assert.equal(f.r.api.visible,false);
});

test('好友赛车 · 两端按每车进度播放五种表情，关闭重开跟上当前路段，不产生表情写入',async t=>{
 const f=await fixture(t);await settle();const pk=await f.start();
 const faces=e=>racers(e).map(el=>el.querySelector('.garage-pk-expression'));
 const read=e=>faces(e).map(el=>{
  assert.ok(el&&!el.hidden);
  const id=Number(el.dataset.face),icon=el.querySelector('.garage-pk-emoji');
  assert.equal(icon.src,'UI/emoji/emoji'+id+'.svg');assert.ok(icon.alt.includes(' · '));
  assert.ok(fs.existsSync(path.join(__dirname,'../public/legacy',icon.src)));return id;
 });
 assert.ok(faces(f.e).every(el=>el.hidden));assert.ok(faces(f.r).every(el=>el.hidden));
 const sequence=[[1,4],[4,2],[2,3],[3,5],[5,1]];
 for(const [i,want] of sequence.entries()){
  f.advance(pk.startsAt+Math.round(pk.racers[0].durationMs*(i+.5)/5)-f.now());
  f.e.advance(0);f.r.advance(0);await settle();
  if(i===2){
   f.e.api.close();assert.equal(racers(f.e).length,0);
   f.e.get('#garagePKNotification').click();await settle();
  }
  assert.deepEqual(read(f.e),want);assert.deepEqual(read(f.r),want);
 }
 f.advance(pk.readyAt-f.now());await f.e.api.refresh();await f.r.api.refresh();await settle();
 assert.equal(f.e.api.pk.status,'completed');
 for(const e of [f.e,f.r])assert.ok(faces(e).every(el=>!el));
 assert.deepEqual(f.writes().map(row=>row.options.body.action),['invite','accept']);
});

test('好友赛车 · 两车不同速，先过线的赛车先收起表情，取消比赛一并清除',async t=>{
 const f=await fixture(t,{trainA:true});await settle();const pk=await f.start();
 f.advance(pk.startsAt+pk.racers[0].durationMs-f.now());f.e.advance(0);await settle();
 const bubbles=racers(f.e).map(el=>el.querySelector('.garage-pk-expression'));
 assert.ok(bubbles[0].hidden);assert.equal(bubbles[1].hidden,false);
 f.e.button('退出比赛').click();await settle();await f.r.api.refresh();
 assert.equal(f.e.get('.garage-pk-expression'),null);assert.equal(f.r.get('.garage-pk-expression'),null);
 assert.equal(f.e.api.pk.receipt,null);
});

test('声望赛 · 规则预览不发邀请，双方确认后只接收本人的能量和声望',async t=>{
 const f=await fixture(t);await settle();await f.choose();
 f.e.button('声望赛 · 查看规则').click();
 assert.match(f.e.get('.garage-contest-terms').textContent,/你消耗 2 把扳手/);
 f.e.button('返回选车').click();await settle();assert.equal(f.writes().length,0);
 f.e.button('声望赛 · 查看规则').click();f.e.button('确认发起声望赛').click();await settle();
 await f.r.api.refresh();f.r.get('#garagePKNotification').click();await settle();
 assert.match(f.r.get('.garage-pk-free').textContent,/受邀者免费/);
 assert.equal(f.r.button('接受邀请'),undefined);f.r.button('接受声望赛').click();await settle();
 await f.e.api.refresh();assert.ok(f.writes().every(w=>w.options.body.contest===true));
 const pk=f.e.api.pk;f.advance(pk.readyAt-f.now());
 const damage=v=>{
  const row=v.garagePk.history[0];row.receipt.account=f.b;return v;
 };
 f.transform(damage);await f.e.api.refresh();
 assert.equal(f.e.get('.garage-contest-totals'),null);
 f.transform(null);await f.e.api.refresh();await f.r.api.refresh();
 assert.match(f.e.get('.garage-pk-participated').textContent,/能量 \+15 · 声望 \+2 · 扳手 −2/);
 assert.match(f.e.get('.garage-contest-totals').textContent,/声望 2 · 能量 5015 · 扳手 28/);
 assert.match(f.r.get('.garage-contest-totals').textContent,/声望 2 · 能量 5015 · 扳手 30/);
 assert.equal(f.writes().length,2);
});

test('赛车达人 · 战报只显示和北京时间、名次、数量相符的防风镜收据',()=>{
 const ctx={window:{}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/legacy/local-garage-entry.js'),'utf8'),ctx);
 const line=ctx.window.BoxGarageEntry.summerRaceLine;
 const time=Date.parse('2013-07-03T16:00:00Z');
 const row={kind:'goggles',day:Math.floor((time+28800000)/86400000),amount:5,stars:1,lit:true};
 assert.equal(line(row,true,time),'防风镜 +5 · 点亮第 1 颗星');
 assert.equal(line(row,true,time-1),'');assert.equal(line(row,false,time),'');
 assert.equal(line({...row,amount:3,lit:false},false,time),'防风镜 +3 · 活跃星 1/30');
 assert.equal(line({...row,amount:10},true,time),'防风镜 +10 · 点亮第 1 颗星');
 for(const p of [{stars:31},{stars:0},{amount:11},{amount:4},{amount:6.2},{lit:1},{kind:'other'}])
  assert.equal(line({...row,...p},true,time),'');
});

test('寻找日光石 · 好友赛车在选车和结果页给本人提示，日期、代领人、奖品或数量不符则不显示',async t=>{
 const f=await fixture(t);await settle();
 f.advance(Date.parse('2034-08-23T12:00:00+08:00')-f.now());
 const pk=await f.start();f.advance(pk.readyAt-f.now());
 for(const breakIt of [r=>r.account=f.b,r=>r.sunStone.start--,r=>r.sunStone.year++,
  r=>r.sunStone.itemId='12152',r=>r.sunStone.amount=2,r=>r.sunStone.after=-1,
  r=>r.sunStone.full=1,r=>{r.sunStone.full=true;r.sunStone.amount=1;},r=>r.completedAt++]){
  f.transform(v=>{breakIt(v.garagePk.history[0].receipt);return v;});
  await f.e.api.refresh();assert.equal(f.e.get('.garage-sun-result'),null);
 }
 f.transform(null);await f.e.api.refresh();await f.r.api.refresh();
 for(const side of [f.e,f.r]){
  const receipt=side.api.pk.receipt;
  assert.equal(receipt.account,side.profile.account);
  const note=side.get('.garage-sun-result');assert.ok(note);
  assert.equal(note.querySelector('strong').textContent,receipt.sunStone.amount?'日光石 +1':'本场未找到');
  assert.equal(side.profile.inventory.items.filter(row=>row[1]==='12151').length,receipt.sunStone.after);
  assert.equal(side.get('.garage-pk-flowers'),null);
 }
 assert.equal(f.writes().length,2);
});
