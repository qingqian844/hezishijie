import test from 'node:test';
import {findSwap} from '../server/kitchen-board.mjs';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createStore} from '../server/store.mjs';
import {createGameServer} from '../server/index.mjs';
import {homeGrowth,yardDay} from '../server/home-growth.mjs';

function fixture(t){
  const root=resolve('work/test-databases');
  mkdirSync(root,{recursive:true});
  const dir=mkdtempSync(join(root,'yard-')),filename=join(dir,'world.sqlite');
  const live=new Map();
  let time=Date.UTC(2026,11,14,4),next=7121000,store;
  function reopen(){
    store?.close();
    store=createStore({filename,now:()=>time,accountNumber:()=>String(++next),getLiveActor:(a,{sessionId}={})=>
      (sessionId===undefined||live.get(a)?.sessionId===sessionId)?live.get(a):null});
  }
  reopen();
  t.after(()=>{
    store.close();
    assert.equal(resolve(dir).startsWith(root+sep),true);rmSync(dir,{recursive:true,force:true});
  });
  const user=(name='院子盒子')=>store.createUser({name,passwordHash:'scrypt$isolated'}).account;
  function friends(a,b){store.respondFriend(b,store.requestFriend(a,b).request.id,'accept');}
  function move(a,owner=a,scene='home',sessionId='test-'+a,server=1){
    store.savePosition(a,{server,scene,visitOwner:owner});
    live.set(a,{server,scene,owner,sessionId});
  }
  function act(a,action,fields={},sessionId=live.get(a)?.sessionId){
    return store.yardAction(a,{action,owner:live.get(a)?.owner,day:yardDay(time),...fields},{sessionId});
  }
  function patch(a,fn){
    const db=new DatabaseSync(filename);
    try{
      const p=store.getProfile(a);fn(p);
      db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a);
    }finally{db.close();}
  }
  return {user,move,friends,act,advance:n=>time+=n,patch,reopen,get store(){return store;},get day(){return yardDay(time);}};
}
test('leaf progress is independent of citizen honor and the own welcome cannot be claimed twice',t=>{
  const f=fixture(t),a=f.user();
  f.move(a);
  const before=f.store.getProfile(a);
  assert.equal(f.store.getYard(a,a).yard.eligible,true);
  assert.deepEqual(f.store.getProfile(a),before);
  const r=f.act(a,'enter');assert.deepEqual(r.homeReward,{leaf:300,happiness:2});
  assert.equal(r.profile.citizen.xp,0);assert.equal(r.profile.citizen.happiness,2);
  assert.equal(r.profile.coins,3000);assert.equal(r.yard.owner.growth.level,2);
  assert.deepEqual(f.store.getPublicPlayer(a,a).user.home,r.yard.owner.growth);
  assert.deepEqual(Object.keys(r.yard.owner.growth).sort(),['growthRules','level','percent']);
  assert.equal(f.act(a,'enter').replayed,true);f.advance(86400000);f.reopen();
  assert.equal(f.act(a,'enter').replayed,true);
  assert.deepEqual(f.store.getProfile(a),r.profile);
  assert.equal(homeGrowth({yardExperience:-12}),null);
  assert.equal(homeGrowth({yardExperience:1000000000}).percent,100);
  assert.equal(homeGrowth({homeLevel:100,home:{level:99}}).level,1);
});
test('sweeping uses a three-second server timer, expires, cancels on leaving and persists one reward',t=>{
  const f=fixture(t),a=f.user();f.move(a);f.act(a,'enter');
  const before=f.store.getProfile(a);
  const {ticket,remainingMs}=f.act(a,'start').sweep;assert.equal(remainingMs,3000);
  f.advance(2500);assert.deepEqual(f.act(a,'start').sweep,{ticket,remainingMs:500});
  assert.throws(()=>f.act(a,'sweep',{ticket}),{code:'YARD_EARLY'});
  assert.throws(()=>f.act(a,'sweep',{ticket:'old'}),{code:'YARD_EXPIRED'});
  assert.deepEqual(f.store.getProfile(a),before);
  f.advance(500);f.move(a,'','coffee2');
  assert.throws(()=>f.act(a,'sweep',{ticket,owner:a}),{code:'YARD_LOCATION'});
  f.move(a);assert.throws(()=>f.act(a,'sweep',{ticket}),{code:'YARD_EXPIRED'});
  const stale=f.act(a,'start').sweep.ticket;f.advance(30000);
  assert.throws(()=>f.act(a,'sweep',{ticket:stale}),{code:'YARD_EXPIRED'});
  const last=f.act(a,'start').sweep;f.advance(last.remainingMs);
  const r=f.act(a,'sweep',{ticket:last.ticket});
  assert.equal(r.yard.dirty,false);assert.equal(r.profile.yardExperience,320);
  assert.deepEqual(r.homeReward,{leaf:20,redFlowers:1});assert.equal(r.profile.citizen.redFlowers,1);
  assert.equal(r.yard.owner.growth.level,3);assert.equal(r.yard.owner.growth.percent,3);
  f.reopen();assert.equal(f.store.getYard(a,a).yard.dirty,false);
  assert.throws(()=>f.act(a,'sweep',{ticket:last.ticket}),{code:'YARD_CLEAN'});
  f.advance(86400000);assert.ok(f.store.getYard(a,a).yard.dirty);
});
test('two helpers can start, but only one can finish the same chore; reward goes to the helper, not the host',t=>{
  const f=fixture(t),a=f.user(),b=f.user(),host=f.user('房主');
  for(const v of [a,b]){f.friends(v,host);f.move(v,host);}
  const original=f.store.getProfile(host);
  const start=v=>({ticket:f.act(v,'start').sweep.ticket}),first=start(a),second=start(b);f.advance(3000);
  const r=f.act(a,'sweep',first);
  assert.deepEqual(r.homeReward,{redFlowers:2,happiness:1});
  assert.equal(r.profile.citizen.redFlowers,2);assert.equal(r.profile.citizen.happiness,1);
  assert.deepEqual(r.notifyAccounts,[host]);
  assert.throws(()=>f.act(b,'sweep',second),{code:'YARD_CLEAN'});
  assert.deepEqual(f.store.getProfile(host),original);
  assert.equal(f.store.getYard(b,host).yard.dirty,false);
});
test('real room, exact caller session, accepted friendship and current day are required even across a pending action',t=>{
  const f=fixture(t),a=f.user(),b=f.user();
  assert.throws(()=>f.store.getYard(a,b),{code:'VISIT_FORBIDDEN'});
  f.move(a,b);
  assert.throws(()=>f.act(a,'enter'),{code:'VISIT_FORBIDDEN'});
  f.friends(a,b);
  const before=f.store.getProfile(a);
  assert.throws(()=>f.act(a,'enter',{},'elsewhere'),{code:'YARD_LOCATION'});
  assert.throws(()=>f.act(a,'enter',{owner:a}),{code:'YARD_LOCATION'});
  assert.throws(()=>f.act(a,'enter',{day:f.day-1}),{code:'YARD_NEW_DAY'});
  for(const field of ['profile','actor','coins','leaf','slot','target','price','reward','sessionId'])
    assert.throws(()=>f.act(a,'enter',{[field]:9999}),{code:'YARD_FIELDS'});
  assert.throws(()=>f.act(a,'__proto__'),{code:'YARD_ACTION'});
  assert.throws(()=>f.act(a,'envelope'),{code:'YARD_EMPTY'});
  assert.throws(()=>f.act(a,'heart',{slot:0}),{code:'YARD_HEART'});
  assert.deepEqual(f.store.getProfile(a),before);
  const {ticket}=f.act(a,'start').sweep;f.advance(3000);f.store.blockFriend(b,a);
  for(const fn of [()=>f.act(a,'enter'),()=>f.act(a,'sweep',{ticket}),()=>f.store.getYard(a,b)])
    assert.throws(fn,{code:'VISIT_FORBIDDEN'});
});
test('two daily hearts at home; the red envelope and individual hearts cannot replay across parallel calls or Shanghai midnight',t=>{
  const f=fixture(t),a=f.user();f.move(a);f.act(a,'enter');
  const day=f.day;
  for(const slot of ['0',1.5,-1,2])assert.throws(()=>f.act(a,'heart',{slot}),{code:'YARD_HEART'});
  for(const slot of [0,1]){
    const r=f.act(a,'heart',{slot});
    assert.equal(r.profile.citizen.love,slot+1);
    assert.throws(()=>f.act(a,'heart',{slot}),{code:'YARD_HEART'});
  }
  assert.equal(f.act(a,'envelope').profile.coins,3001);
  f.reopen();assert.throws(()=>f.act(a,'envelope'),{code:'YARD_EMPTY'});
  f.advance(12*3600000-1);assert.equal(f.day,day);assert.equal(f.store.getYard(a,a).yard.envelope,false);
  f.advance(1);assert.throws(()=>f.act(a,'envelope',{day}),{code:'YARD_NEW_DAY'});
  const view=f.store.getYard(a,a).yard;assert.ok(view.envelope);assert.deepEqual(view.hearts,[0,1]);
  assert.equal(f.act(a,'envelope').profile.coins,3002);
});
test('friend red envelopes share 1+1 and roll back both credits if either wallet is full',t=>{
  const f=fixture(t),a=f.user(),b=f.user('房主');
  f.friends(a,b);f.move(a,b);
  const r=f.act(a,'enter');assert.deepEqual(r.homeReward,{leaf:20});assert.deepEqual(r.yard.hearts,[0,1,2]);
  assert.equal(f.act(a,'enter').replayed,true);
  assert.deepEqual(f.store.getYard(a,b).yard.owner.growth,{level:1,percent:0,growthRules:'local-yard-v1'});
  for(const v of [a,b]){
    f.patch(v,p=>{p.coins=1000000000;});
    assert.throws(()=>f.act(a,'envelope'),{code:'YARD_LIMIT'});
    assert.equal(f.store.getProfile(v===a?b:a).coins,3000);
    assert.equal(f.store.getYard(a,b).yard.envelope,true);
    f.patch(v,p=>{p.coins=3000;});
  }
  const opened=f.act(a,'envelope');assert.equal(opened.profile.coins,3001);
  assert.equal(f.store.getProfile(b).coins,3001);assert.equal(opened.recipientProfile.account,b);
  assert.throws(()=>f.act(a,'envelope'),{code:'YARD_EMPTY'});
  f.reopen();assert.equal(f.store.getProfile(a).coins,3001);
  assert.equal(f.store.getHomeVisitors(b).homeVisitors.activity.total,0);
});
test('room changes, walking, and more than ten addresses cannot repeatedly settle a visit',t=>{
  const f=fixture(t),a=f.user();
  for(let n=0;n<11;n++){
    const host=f.user();f.friends(a,host);f.move(a,host);
    const r=f.act(a,'enter');
    if(n<10)assert.equal(r.homeReward.leaf,20);
    else{assert.equal(r.replayed,true);assert.equal(r.yard.envelope,false);assert.deepEqual(r.yard.hearts,[]);}
    f.move(a);f.move(a,host);assert.equal(f.act(a,'enter').replayed,true);
  }
  assert.equal(f.store.getProfile(a).yardExperience,200);
  f.advance(86400000);assert.equal(f.act(a,'enter').homeReward.leaf,20);
});
test('a first placement in the owned interior rewards leaves, not coins, and re-placing or gifting cannot repeat it',t=>{
  const f=fixture(t),a=f.user(),b=f.user();f.friends(a,b);f.move(a);
  f.act(a,'enter');
  const act=body=>f.store.homeAction(a,body);
  act({action:'buy',itemId:'14369',quantity:1});f.move(a,a,'mushroom1');
  const place={action:'place',itemId:'14369',x:500,y:480,room:'mushroom1'};
  const r=act(place);assert.deepEqual(r.homeReward,{leaf:150,redFlowers:2});
  assert.equal(r.profile.coins,2950);assert.equal(r.profile.citizen.xp,0);
  assert.equal(r.profile.citizen.honor,0);assert.equal(r.profile.yardExperience,450);
  assert.equal(r.profile.citizen.redFlowers,2);
  assert.deepEqual(r.home.growth,f.store.getHome(b,a).home.growth);
  assert.equal(f.store.getHome(b,a).home.rewardedDecor,undefined);
  assert.equal(act({action:'move',placementId:r.placement.id,x:350,y:444}).homeReward,undefined);
  act({action:'store',placementId:r.placement.id});f.reopen();
  assert.equal(act(place).homeReward,undefined);assert.equal(f.store.getProfile(a).yardExperience,450);
});

test('real cookie+WS flow keeps the host wallet private, rechecks membership and pushes only the committed profile',async t=>{
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
  const dir=mkdtempSync(join(root,'yard-api-'));
  let now=Date.UTC(2026,11,14,4);
  const game=await createGameServer({dataFile:join(dir,'world.sqlite'),now:()=>now,secureCookies:false,apiOptions:{rateLimits:false}});
  const sockets=[];
  t.after(async()=>{
    for(const ws of sockets)ws.terminate();
    await game.close();
    assert.ok(resolve(dir).startsWith(root+sep));rmSync(dir,{recursive:true,force:true});
  });
  await game.listen(0,'127.0.0.1');
  const origin='http://127.0.0.1:'+game.server.address().port,store=game.store;
  function user(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$isolated'});
    const cookie='box_session='+store.createSession(account).token;
    return {account,cookie};
  }
  const host=user('房主盒子'),visitor=user('来帮忙的');
  store.respondFriend(host.account,store.requestFriend(visitor.account,host.account).request.id,'accept');
  const post=(action,fields={})=>({action,day:yardDay(now),owner:host.account,...fields});
  async function request(body,{cookie=visitor.cookie,url=body?'/api/yard/action':'/api/yard?owner='+host.account,from=origin}={}){
    const response=await fetch(origin+url,{method:body?'POST':'GET',headers:{Cookie:cookie,
      ...(body?{Origin:from,'Content-Type':'application/json'}:{})},body:body&&JSON.stringify(body)});
    return {status:response.status,...await response.json()};
  }
  const until=async(fn)=>{
    const end=Date.now()+4000;
    while(Date.now()<end){const value=fn();if(value)return value;await new Promise(r=>setTimeout(r,8));}
    assert.fail('expected an authenticated room event');
  };
  async function joinRoom(actor,owner=host.account){
    const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:actor.cookie}}),packets=[];
    ws.on('message',raw=>packets.push(JSON.parse(raw)));ws.on('error',()=>{});sockets.push(ws);
    await once(ws,'open');ws.send(JSON.stringify({type:'join',server:1,scene:'home',owner}));
    await until(()=>packets.find(p=>p.type==='presence'));
    return packets;
  }
  assert.equal((await request(null,{cookie:''})).status,401);
  assert.equal((await request(null,{url:'/api/yard?owner=123&owner=456'})).status,400);
  assert.equal((await request(null,{url:'/api/yard/action'})).status,405);
  assert.equal((await request(post('enter'))).code,'YARD_LOCATION');
  const hp=await joinRoom(host),vp=await joinRoom(visitor);
  assert.equal((await request(post('enter'),{from:'https://example.invalid'})).status,403);
  assert.equal((await request(post('enter'),{cookie:'box_session='+store.createSession(visitor.account).token})).code,'YARD_LOCATION');
  assert.equal((await request(post('enter',{actor:host.account}))).status,400);
  assert.equal((await request(post('enter'),{url:'/api/yard/action?owner=0'})).status,400);
  assert.equal((await request(post('enter'))).homeReward.leaf,20);
  const result=await Promise.all([request(post('envelope')),request(post('envelope'))]);
  assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);
  const paid=result.find(r=>r.status===200);
  assert.equal(paid.profile.account,visitor.account);assert.equal(paid.profile.coins,3001);
  assert.deepEqual(Object.keys(paid.yard.owner).sort(),['account','growth','name']);assert.equal(paid.recipientProfile,undefined);
  assert.equal(paid.notifyAccounts,undefined);
  await until(()=>hp.some(p=>p.type==='account-profile'&&p.profile.coins===3001));
  assert.equal(vp.some(p=>p.type==='account-profile'&&p.profile.account!==visitor.account),false);
  const sweep=await request(post('start'));assert.equal(sweep.sweep.remainingMs,3000);
  now+=3050;
  assert.equal((await request(post('sweep',{ticket:sweep.sweep.ticket}))).homeReward.redFlowers,2);
  assert.equal((await request(null)).yard.dirty,false);
  const {activity}=store.getHomeVisitors(host.account).homeVisitors;
  assert.equal(activity.total,1);assert.equal(activity.items[0].sharedCoins,1);
  assert.equal(activity.items[0].visitor.account,visitor.account);
  store.dreamAction(host.account,{action:'plant',text:'和大家一起看月亮',confirmed:true});
  store.dreamAction(visitor.account,{action:'water',owner:host.account});
  const guestbook=await request(null,{url:'/api/home/visitors',cookie:host.cookie});
  assert.equal(guestbook.status,200);
  assert.deepEqual(guestbook.homeVisitors.activity.items.map(e=>[e.type,e.sharedCoins,e.canVisit]),[['water',undefined,true],['visit',1,true]]);
  assert.equal(guestbook.homeVisitors.visitors.total,1);
  const noteRoute='/api/home/notes/action',noteScope={scene:'home',owner:host.account,server:1};
  const note=await request({...noteScope,action:'post',requestId:'leave_house_note',text:'下次再来帮忙！'},{url:noteRoute});
  assert.equal(note.status,200,note.message);
  const ping=await until(()=>hp.find(p=>p.type==='home-notes-changed'));
  assert.deepEqual(ping,{type:'home-notes-changed',account:host.account});
  assert.equal(vp.some(p=>p.type==='home-notes-changed'),false);
  const leaf=await request(null,{url:'/api/home/visitors?messagePage=1',cookie:host.cookie});
  assert.equal(leaf.homeVisitors.messages.items[0].text,'下次再来帮忙！');
  assert.equal((await request({...noteScope,action:'remove',id:note.id},{url:noteRoute,cookie:host.cookie})).status,200);
  assert.deepEqual(await until(()=>vp.find(p=>p.type==='home-notes-changed')),{type:'home-notes-changed',account:visitor.account});
  const url='/api/yard/hive';
  assert.equal((await request(null,{url,cookie:''})).status,401);
  assert.equal((await request(null,{url:url+'?owner='+host.account})).status,400);
  assert.equal((await request(null,{url})).hive.viewer,visitor.account);
  assert.equal((await request(post('claimShare'))).code,'YARD_NOT_MINE');
  const prize=await request(post('claimShare'),{cookie:host.cookie});
  assert.equal(prize.yard.garden.self.share,'share');
  assert.equal(prize.profile.account,host.account);
  assert.equal((await request(null)).yard.garden.self.share,'');
  store.blockFriend(host.account,visitor.account);
  assert.equal(store.getHomeVisitors(host.account).homeVisitors.activity.total,0);
  assert.equal((await request(null)).status,403);
  assert.equal((await request(post('heart',{slot:0}))).status,403);
});

function readyPair(t){
  const f=fixture(t),a=f.user('小蜜蜂'),b=f.user('小花园');
  f.friends(a,b);
  for(const who of [a,b]){
    f.move(who);
    f.act(who,'claimShare');f.act(who,'claimBee');
  }
  f.store.updateProfile(a,{outfit:{hat:'share'}});f.move(a,b);
  return {f,a,b};
}
test('costumes are personal, free and cannot be sold, reissued or silently equipped',async t=>{
  const {fleaItemDescriptor}=await import('../server/flea-catalog.mjs');
  const f=fixture(t),a=f.user(),b=f.user();f.move(a);f.friends(a,b);
  const before=f.store.getProfile(a);
  for(const action of ['claimShare','claimBee']){
    const first=f.act(a,action),again=f.act(a,action);
    assert.equal(first.profile.coins,before.coins);
    assert.deepEqual(first.profile.outfit,before.outfit);
    assert.equal(again.replayed,true);assert.equal(again.profile,undefined);
    assert.throws(()=>f.act(a,action,{coins:100}),{code:'YARD_FIELDS'});
  }
  assert.deepEqual(f.store.getProfile(a).inventory.caps.map(r=>r[0]),['share','bee']);
  for(const id of ['share','10104','bee','10112'])assert.equal(fleaItemDescriptor('caps',[id,'帽',0,'Infinity']),null);
  f.move(a,b);assert.throws(()=>f.act(a,'claimShare'),{code:'YARD_NOT_MINE'});
  f.move(b);f.patch(b,p=>{p.inventory.caps=[['10104','旧分享使者',0,'Infinity'],['10112','旧蜜蜂',0,'Infinity']];});
  assert.equal(f.act(b,'claimShare').yard.garden.self.share,'10104');
  assert.equal(f.act(b,'claimBee').yard.garden.self.bee,'10112');
  assert.equal(f.store.getProfile(b).inventory.caps.length,2);
});

test('exchange is per unordered friend pair per day, requires outfit, rewards both parties and survives reopening',t=>{
  const {f,a,b}=readyPair(t);
  const third=f.user();f.friends(a,third);
  assert.throws(()=>f.act(a,'exchange',{partner:a}),{code:'YARD_PARTNER'});
  assert.throws(()=>f.act(a,'exchange',{partner:third}),{code:'YARD_PARTNER'});
  f.move(a,third);
  assert.throws(()=>f.act(a,'exchange',{partner:third}),{code:'YARD_GIFT_WAIT'});
  f.move(a,b);f.store.updateProfile(a,{outfit:{hat:'bee'}});
  assert.throws(()=>f.act(a,'exchange',{partner:b}),{code:'YARD_SHARE'});
  f.store.updateProfile(a,{outfit:{hat:'share'}});
  const result=f.act(a,'exchange',{partner:b});
  assert.deepEqual(result.notifyAccounts,[b]);assert.equal(result.yard.garden.self.seeds,1);
  assert.equal(result.yard.garden.exchanged,true);assert.equal(result.yard.garden.self.giftsLeft,9);
  assert.equal(result.yard.garden.self.presents,1);
  assert.throws(()=>f.act(a,'exchange',{partner:b}),{code:'YARD_EXCHANGED'});
  f.reopen();f.move(b,a);f.store.updateProfile(b,{outfit:{hat:'share'}});
  assert.throws(()=>f.act(b,'exchange',{partner:a}),{code:'YARD_EXCHANGED'});
  assert.equal(f.store.getYard(b,b).yard.garden.self.seeds,1);
  f.advance(86400000);
  assert.equal(f.act(b,'exchange',{partner:a}).yard.garden.self.seeds,2);
  assert.equal(f.store.getYard(a,a).yard.garden.self.seeds,2);
  assert.throws(()=>f.act(a,'nurture',{level:0}),{code:'YARD_NOT_MINE'});
  f.move(a);assert.equal(f.act(a,'nurture',{level:0}).yard.garden.level,1);
  assert.throws(()=>f.act(a,'nurture',{level:0}),{code:'YARD_CHANGED'});
  assert.equal(f.act(a,'nurture',{level:1}).yard.garden.level,2);
  assert.throws(()=>f.act(a,'nurture',{level:2}),{code:'YARD_SEED'});
});

test('pollination grows actual fruit for the owner, honey goes to the helper, spent receipts and full bags never double grant',t=>{
  const {f,a,b}=readyPair(t);
  assert.throws(()=>f.act(a,'pollinate'),{code:'YARD_BEE'});
  f.act(a,'exchange',{partner:b});
  f.store.updateProfile(a,{outfit:{hat:'bee'}});
  assert.throws(()=>f.act(a,'pollinate'),{code:'YARD_BUD'});
  f.act(b,'nurture',{level:0});
  assert.throws(()=>f.act(b,'pollinate'),{code:'YARD_SELF'});
  assert.throws(()=>f.act(b,'harvest',{harvested:0}),{code:'YARD_NO_FRUIT'});
  f.patch(a,p=>{p.inventory.items=Array(10000).fill(['石头','i',3]);});
  assert.throws(()=>f.act(a,'pollinate'),{code:'YARD_BAG_FULL'});
  assert.equal(f.store.getYard(b,b).yard.garden.self.fruit,0);
  f.patch(a,p=>{p.inventory.items=[];});
  const receipt=f.act(a,'pollinate');
  assert.equal(receipt.yard.garden.self.honey,1);
  assert.equal(receipt.yard.garden.self.fruit,0);assert.equal(receipt.yard.garden.level,1);
  assert.equal(receipt.yard.garden.pollinated,true);
  assert.deepEqual(receipt.profile.inventory.items,[['蜂蜜','12139',3]]);
  assert.throws(()=>f.act(a,'pollinate'),{code:'YARD_POLLINATED'});
  assert.throws(()=>f.act(a,'harvest',{harvested:0}),{code:'YARD_NOT_MINE'});
  assert.equal(f.store.getYard(b,b).yard.garden.self.fruit,1);
  f.patch(b,p=>{p.inventory.items=Array(10000).fill(['石头','i',3]);});
  assert.throws(()=>f.act(b,'harvest',{harvested:0}),{code:'YARD_BAG_FULL'});
  f.advance(86400000);f.act(a,'pollinate');
  f.patch(b,p=>{p.inventory.items.pop();});
  const part=f.act(b,'harvest',{harvested:0});assert.equal(part.yard.garden.self.fruit,1);
  f.patch(b,p=>{p.inventory.items=p.inventory.items.slice(-1);});
  assert.throws(()=>f.act(b,'harvest',{harvested:0}),{code:'YARD_CHANGED'});
  const harvest=f.act(b,'harvest',{harvested:1});
  assert.equal(harvest.yard.garden.self.harvested,2);
  assert.deepEqual(harvest.profile.inventory.items,[['果实','12108',3],['果实','12108',3]]);
  f.reopen();assert.equal(f.store.getYard(b,b).yard.garden.self.fruit,0);
  const {records,ranking}=f.store.getYardHive(b).hive;
  assert.equal(records.length,3);assert.equal(records.find(x=>x.kind==='helped').name,'小蜜蜂');
  assert.deepEqual(ranking.map(x=>({...x})),[{account:a,name:'小蜜蜂',pollen:2}]);
  assert.equal(f.store.getYardHive(a).hive.records.filter(r=>r.kind==='helping').length,2);
  f.store.blockFriend(a,b);
  assert.throws(()=>f.act(a,'pollinate'),{code:'VISIT_FORBIDDEN'});
  assert.deepEqual(f.store.getYardHive(b).hive,{viewer:b,records:[],ranking:[]});
  assert.equal(f.store.getYardHive(a).hive.records.length,0);
});

test('a five-stage flower stops growing without spending the spare seed; repeated addresses respect the daily gift budget',t=>{
  const {f,a,b}=readyPair(t);
  for(let i=0;i<11;i++){
    const peer=i?f.user():b;
    if(i){f.friends(a,peer);f.move(peer);f.act(peer,'claimShare');f.move(a,peer);}
    if(i<10)f.act(a,'exchange',{partner:peer});
    else assert.throws(()=>f.act(a,'exchange',{partner:peer}),{code:'YARD_GIFT_LIMIT'});
  }
  f.move(a);
  for(let level=0;level<5;level++)assert.equal(f.act(a,'nurture',{level}).yard.garden.level,level+1);
  assert.throws(()=>f.act(a,'nurture',{level:5}),{code:'YARD_BLOOM'});
  assert.equal(f.store.getYard(a,a).yard.garden.self.seeds,5);
  const guest=f.store.getYard(b,a).yard.garden;
  assert.equal(guest.level,5);assert.equal(guest.self.seeds,1);assert.equal(guest.self.level,0);
  assert.deepEqual(Object.keys(guest).sort(),['exchanged','level','pollinated','self']);
});

test('a card in my own yard can exchange only with a present authenticated friend on this shard',t=>{
  const {f,a,b}=readyPair(t),peer=f.user();
  f.move(a);
  const send=partner=>f.act(a,'exchange',{partner});
  for(const stranger of [peer,'7125999'])assert.throws(()=>send(stranger),{code:'YARD_PARTNER'});
  assert.throws(()=>send(b),{code:'YARD_PARTNER'});
  f.move(b,a,'home',undefined,2);
  assert.throws(()=>send(b),{code:'YARD_PARTNER'});
  f.move(b,a);
  assert.equal(send(b).yard.garden.self.seeds,1);
  assert.equal(f.store.getYard(b,a).yard.garden.self.seeds,1);
  assert.throws(()=>send(b),{code:'YARD_EXCHANGED'});
});

test('real leaf threshold crossings are shared with current friends only, not counted as visits',t=>{
  const f=fixture(t),a=f.user(),b=f.user(),c=f.user(),d=f.user();
  f.friends(a,b);f.move(a);
  const read=account=>f.store.getHomeVisitors(account).homeVisitors;
  const levels=account=>read(account).activity.items.map(row=>[row.type,row.level,row.canVisit]);
  f.act(a,'enter');assert.ok(f.act(a,'enter').replayed);
  assert.deepEqual(levels(a),[]);assert.deepEqual(levels(b),[['level',2,true]]);
  assert.deepEqual(levels(c),[]);assert.equal(read(b).visitors.total,0);
  f.advance(1);f.friends(c,a);assert.deepEqual(levels(c),[]);
  const {ticket}=f.act(a,'start').sweep;f.advance(3000);f.act(a,'sweep',{ticket});
  f.reopen();assert.deepEqual(levels(b),[['level',3,true],['level',2,true]]);
  assert.deepEqual(levels(c),[['level',3,true]]);
  f.store.removeFriend(a,b);assert.deepEqual(levels(b),[]);
  f.advance(1);f.friends(a,b);assert.deepEqual(levels(b),[]);
  f.store.blockFriend(c,a);assert.deepEqual(levels(c),[]);
  f.friends(b,d);f.move(d,d,'mushroom1');
  const act=body=>f.store.homeAction(d,body);
  act({action:'buy',itemId:'14369',quantity:1});
  const place={action:'place',itemId:'14369',x:500,y:480,room:'mushroom1'};
  const r=act(place);
  act({action:'store',placementId:r.placement.id});act(place);
  assert.deepEqual(levels(b),[['level',2,true]]);
  assert.equal(read(b).activity.items[0].visitor.account,d);
  assert.equal(read(b).visitors.total,0);
});

test('好友锄草：一块地只结算一次；花、旧日和自己的院子不结算，柜存与任务相互独立',t=>{
  const f=fixture(t),a=f.user('锄草学徒'),b=f.user('果园房主'),c=f.user('第二位帮手');
  f.friends(a,b);f.friends(b,c);
  f.move(a);assert.throws(()=>f.act(a,'weed',{cell:0}),{code:'WEED_SELF'});
  const view=()=>f.store.getYard(a,b).yard;
  f.move(a,b);
  const cells=view().weeds.cells;
  assert.deepEqual(cells.slice().sort(),[0,0,1,1,2,2,3,3,3]);
  for(const cell of [-1,9,'0',1.5])assert.throws(()=>f.act(a,'weed',{cell}),{code:'WEED_CELL'});
  const cell=cells.indexOf(2);
  assert.throws(()=>f.act(a,'weed',{cell:cells.indexOf(3)}),{code:'WEED_FLOWER'});
  assert.throws(()=>f.act(a,'weed',{cell,kind:0}),{code:'YARD_FIELDS'});
  assert.throws(()=>f.act(a,'weed',{cell,day:f.day-1}),{code:'YARD_NEW_DAY'});
  assert.throws(()=>f.act(a,'weed',{cell},'stale'),{code:'YARD_LOCATION'});
  const wallet=f.store.getProfile(a).coins;
  const r=f.act(a,'weed',{cell});
  assert.equal(r.picked.name,'幸运草');assert.equal(r.picked.id,'12066');
  assert.equal(r.picked.quantity,1);assert.equal(r.yard.weeds.cells[cell],-1);
  assert.equal(f.act(a,'weed',{cell}).replayed,true);
  assert.equal(f.act(a,'weedRank').ranking[0].total,1);
  for(let i=0;i<9;i++)if(cells[i]!==3)f.act(a,'weed',{cell:i});
  assert.equal(view().dirty,true);assert.equal(view().weeds.count,6);
  assert.equal(f.store.getProfile(a).coins,wallet);
  assert.equal(f.store.grantHerb,undefined);
  f.move(c,b);
  const patch=f.store.getYard(c,b).yard.weeds;
  assert.equal(patch.count,0);assert.equal(patch.cells.includes(-1),false);
  f.act(c,'weed',{cell:patch.cells.indexOf(1)});
  assert.deepEqual(f.act(c,'weedRank').ranking,[{name:'第二位帮手',total:1,mine:true}]);
  f.move(b);const rank=()=>f.act(b,'weedRank').ranking;
  assert.deepEqual(rank().map(o=>o.total),[6,1]);
  assert.deepEqual(Object.keys(rank()[0]).sort(),['mine','name','total']);
  f.store.blockFriend(b,c);assert.deepEqual(rank().map(o=>o.total),[6]);
  assert.throws(()=>f.act(c,'weed',{cell:0}),{code:'VISIT_FORBIDDEN'});
  f.reopen();assert.equal(view().weeds.count,6);
  f.move(a,a,'nongshe');
  const kitchen=()=>f.store.getKitchen(a,{sessionId:'test-'+a}).kitchen;
  assert.deepEqual(kitchen().ingredients.map(v=>v.n),[0,0,0,0,0,2,2,2]);
  f.advance(86400000);assert.equal(view().weeds.count,0);assert.equal(rank().length,0);
  assert.equal(kitchen().ingredients[7].n,2);
});

test('锄草的食材可与实玩快餐组合成多宝锅锅，在潜水客栈只售出一次',t=>{
  const f=fixture(t),a=f.user('小当家'),b=f.user('农家朋友');
  const ctx={sessionId:'test-'+a},read=()=>f.store.getKitchen(a,ctx).kitchen;
  let serial=0;
  const send=(action,more={})=>{
    const m=read();
    return f.store.kitchenAction(a,{action,scene:m.scene,server:1,expectedRevision:m.revision,
      requestId:'yard-kitchen-'+(++serial),...more},ctx);
  };
  f.friends(a,b);f.move(a,a,'coffee2');send('start');
  const before=read();f.move(a,b);
  const patch=f.store.getYard(a,b).yard.weeds;
  for(const kind of [0,1,2])f.act(a,'weed',{cell:patch.cells.indexOf(kind)});
  f.move(a,a,'coffee2');
  assert.equal(read().round.id,before.round.id);
  assert.equal(read().revision,before.revision+3);
  const roundId=read().round.id;
  for(let i=0;i<600&&read().round.gains.some(n=>n<4);i++){
    f.advance(300);
    const [x,y]=findSwap(read().round.cells);
    send('swap',{roundId,a:x,b:y});
  }
  send('pack',{roundId});
  f.move(a,a,'nongshe');send('cook',{id:'12069'});
  assert.equal(read().recipes[2].n,1);
  assert.deepEqual(read().ingredients.slice(5).map(n=>n.n),[0,0,0]);
  f.move(a,a,'inn');const coins=f.store.getProfile(a).coins;
  const received=send('sell',{id:'12069'});assert.equal(received.profile.coins,coins+40);
  assert.throws(()=>send('sell',{id:'12069'}),{code:'KITCHEN_MEAL'});
  assert.equal(f.store.getProfile(a).coins,coins+40);
});

test('每日锄草上限不吞掉未采的地，排行榜最多五人，次日清零',t=>{
  const f=fixture(t),a=f.user('田园达人'),owner=f.user('草坪主人');
  for(let i=0;i<11;i++){
    const b=f.user('花花'+String.fromCharCode(65+i));f.friends(a,b);f.move(a,b);
    const field=f.store.getYard(a,b).yard.weeds;
    if(i===10){
      assert.equal(field.count,field.limit);const cell=field.cells.indexOf(0);
      assert.throws(()=>f.act(a,'weed',{cell}),{code:'WEED_LIMIT'});
      assert.equal(f.store.getYard(a,b).yard.weeds.cells[cell],0);
    }else field.cells.forEach((kind,cell)=>{if(kind!==3)f.act(a,'weed',{cell});});
    f.friends(b,owner);f.move(b,owner);
    f.act(b,'weed',{cell:f.store.getYard(b,owner).yard.weeds.cells.indexOf(0)});
  }
  f.move(a);const rank=f.act(a,'weedRank').ranking;
  assert.equal(rank.length,5);assert.equal(rank[0].mine,true);assert.equal(rank[0].total,60);
  f.advance(86400000);assert.equal(f.act(a,'weedRank').ranking.length,0);
});
