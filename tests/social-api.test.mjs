import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {WebSocket} from 'ws';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {attachRealtime} from '../server/realtime.mjs';
import {hashPassword} from '../server/auth.mjs';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {reviewReport} from '../scripts/review-reports.mjs';
import {createSocialStore} from '../server/social-store.mjs';

let passwordHash;
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
async function fixture(t,{persistent=false}={}){
  const testRoot=resolve('work/test-databases');mkdirSync(testRoot,{recursive:true});const directory=persistent?mkdtempSync(join(testRoot,'social-')):null;
  const filename=directory?join(directory,'world.sqlite'):':memory:';let number=3456780;
  const store=createStore({filename,getLiveActor:(a,ctx)=>realtime?.getLiveActor(a,ctx),accountNumber:()=>String(++number)}),stores=[store],sockets=[];
  let realtime;
  const api=createApi({store,rateLimits:false,getReportEvidence:(...args)=>realtime.getReportEvidence(...args),onProfile:profile=>realtime.updateProfile(profile),onSocial:(accounts,accepted)=>realtime.notifySocial(accounts,accepted),onHomeChanged:account=>realtime.notifyHomeChanged(account),onSpiritRoomChanged:account=>realtime.notifySpiritRoomChanged(account),getPresence:account=>realtime.getPresence(account)});
  const server=http.createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));
  realtime=attachRealtime({server,store,sceneIds:['coffee2','coffee','home','homeEarly','farm','mushroom1','garden1','bear1','strawberry1','garage','spiritRoom'],origin:undefined});
  server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
  passwordHash??=await hashPassword('local-Social-Test-12345');
  function user(name){const profile=store.createUser({name,passwordHash}),session=store.createSession(profile.account);return {account:profile.account,profile,cookie:'box_session='+session.token};}
  async function request(user,path,{method='GET',body,headers={}}={}){
    const response=await fetch(origin+path,{method,headers:{...(user?{Cookie:user.cookie}:{}),...(method==='GET'?{}:{Origin:origin}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,body:await response.json()};
  }
  function friends(a,b){const request=store.requestFriend(a.account,b.account).request;store.respondFriend(b.account,request.id,'accept');}
  async function connect(user){
    const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:user.cookie}});sockets.push(ws);const log=[],waiters=[];
    ws.on('error',()=>{});ws.on('message',raw=>{const packet=JSON.parse(raw.toString());log.push(packet);for(const waiter of [...waiters])if(waiter.check(packet)){clearTimeout(waiter.timer);waiters.splice(waiters.indexOf(waiter),1);waiter.resolve(packet);}});
    function wait(type,predicate=()=>true,{from=0,timeout=2000}={}){const check=p=>p.type===type&&predicate(p),found=log.slice(from).find(check);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const waiter={check,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(waiter),1);reject(Error('Timed out: '+type));},timeout)};waiters.push(waiter);});}
    await wait('ready');return {ws,log,wait,send:packet=>ws.send(JSON.stringify(packet)),async join(scene='coffee2',server=1,owner=''){const from=log.length;ws.send(JSON.stringify({type:'join',scene,server,...(owner?{owner}:{})}));return wait('presence',p=>p.self.scene===scene&&p.self.server===server&&(!owner||p.self.owner===owner),{from});}};
  }
  t.after(async()=>{sockets.forEach(ws=>ws.terminate());await realtime.close();await new Promise(done=>server.close(done));stores.forEach(s=>s.close());if(directory){const target=resolve(directory);assert.ok(target.startsWith(testRoot+sep));rmSync(target,{recursive:true,force:true});}});
  return {store,user,request,friends,connect,realtime,filename,reopen(){const reopened=createStore({filename});stores.push(reopened);return reopened;}};
}

test('social search uses registered accounts and exposes identities and real presence only',async t=>{
  const f=await fixture(t),a=f.user('搜索盒子'),b=f.user('蓝天盒子');
  assert.equal((await f.request(null,'/api/friends')).status,401);
  assert.equal((await f.request(null,'/api/friends/search?q='+b.account)).status,401);
  let r=await f.request(a,'/api/friends/search?q='+b.account);assert.equal(r.status,200);assert.equal(r.body.users.length,1);assert.equal(r.body.users[0].name,'蓝天盒子');assert.equal(r.body.users[0].relation,'none');assert.equal(r.body.users[0].presence.online,false);
  assert.deepEqual(Object.keys(r.body.users[0]).sort(),['account','name','presence','relation']);
  const online=await f.connect(b);await online.join('coffee2',3);
  r=await f.request(a,'/api/friends/search?q='+encodeURIComponent('蓝天'));assert.equal(r.body.users[0].presence.server,3);assert.equal(r.body.users[0].presence.online,true);
  for(const query of ["%' OR 1=1 --",'_','constructor'])assert.equal((await f.request(a,'/api/friends/search?q='+encodeURIComponent(query))).body.users?.length||0,0);
  assert.equal((await f.request(a,'/api/friends/search?q='+a.account)).body.users.length,0);
  assert.equal((await f.request(a,'/api/friends/search?q=7654321')).body.users.length,0);
});

test('friend requests are pending, duplicate pairs are unique, and only the recipient can accept',async t=>{
  const f=await fixture(t),a=f.user('申请盒子'),b=f.user('接受盒子'),c=f.user('旁观盒子');
  const send=()=>f.request(a,'/api/friends/request',{method:'POST',body:{target:b.account}}),results=await Promise.all(Array.from({length:6},send));
  assert.equal(results.every(r=>r.status===200),true);const requestId=results[0].body.request.id;assert.equal(results.every(r=>r.body.request.id===requestId),true);assert.equal(results.every(r=>r.body.notifyAccounts===undefined),true);
  assert.equal(f.store.getFriends(a.account).friends.length,0);assert.equal(f.store.getFriends(b.account).incoming.length,1);
  assert.equal(f.store.requestFriend(b.account,a.account).request.id,requestId,'opposite request does not auto-accept');
  for(const actor of [a,c])assert.equal((await f.request(actor,'/api/friends/respond',{method:'POST',body:{requestId,decision:'accept'}})).status,404);
  const responded=await f.request(b,'/api/friends/respond',{method:'POST',body:{requestId,decision:'accept'}});assert.equal(responded.status,200);
  assert.equal((await f.request(b,'/api/friends/respond',{method:'POST',body:{requestId,decision:'accept'}})).status,200);
  assert.equal(f.store.getFriends(a.account).friends[0].account,b.account);assert.equal(f.store.getFriends(b.account).friends[0].account,a.account);assert.equal(f.store.getFriends(a.account).outgoing.length,0);
  assert.equal((await f.request(a,'/api/friends/request',{method:'POST',body:{target:a.account}})).status,400);
  assert.equal((await f.request(a,'/api/friends/request',{method:'POST',body:{target:'7654321'}})).status,404);
});

test('rejection and cancellation are persisted, authorized and idempotent without creating friendships',async t=>{
  const f=await fixture(t),a=f.user('拒绝申请'),b=f.user('拒绝盒子');
  let row=f.store.requestFriend(a.account,b.account).request;
  assert.throws(()=>f.store.cancelFriend(b.account,row.id),{code:'REQUEST_NOT_FOUND'});
  f.store.respondFriend(b.account,row.id,'reject');f.store.respondFriend(b.account,row.id,'reject');
  assert.equal(f.store.getFriends(a.account).friends.length,0);assert.throws(()=>f.store.respondFriend(b.account,row.id,'accept'),{code:'REQUEST_HANDLED'});
  row=f.store.requestFriend(a.account,b.account).request;f.store.cancelFriend(a.account,row.id);f.store.cancelFriend(a.account,row.id);
  assert.equal(f.store.getFriends(b.account).incoming.length,0);assert.throws(()=>f.store.respondFriend(b.account,row.id,'accept'),{code:'REQUEST_HANDLED'});
  assert.throws(()=>f.store.respondFriend(b.account,'1','accept'),{code:'INVALID_REQUEST'});assert.throws(()=>f.store.respondFriend(b.account,row.id,'yes'),{code:'INVALID_DECISION'});
});

test('removal and block act on both sides, cancel requests and never restore friendship merely by unblocking',async t=>{
  const f=await fixture(t),a=f.user('名单盒子'),b=f.user('名单朋友');f.friends(a,b);
  const walletA=f.store.getProfile(a.account),walletB=f.store.getProfile(b.account);
  f.store.removeFriend(a.account,b.account);assert.equal(f.store.getFriends(a.account).friends.length,0);assert.equal(f.store.getFriends(b.account).friends.length,0);
  assert.throws(()=>f.store.resolveVisit(a.account,b.account,'home'),{code:'VISIT_FORBIDDEN'});
  f.store.requestFriend(b.account,a.account);f.store.blockFriend(a.account,b.account);
  assert.equal(f.store.getFriends(b.account).outgoing.length,0);assert.equal(f.store.getFriends(a.account).blocks[0].account,b.account);
  assert.throws(()=>f.store.requestFriend(b.account,a.account),{code:'FRIEND_BLOCKED'});assert.throws(()=>f.store.requestFriend(a.account,b.account),{code:'FRIEND_BLOCKED'});
  f.store.unblockFriend(a.account,b.account);assert.equal(f.store.getFriends(a.account).friends.length,0);assert.equal(f.store.getFriends(a.account).blocks.length,0);
  assert.deepEqual(f.store.getProfile(a.account),walletA);assert.deepEqual(f.store.getProfile(b.account),walletB);
});

test('HTTP home/farm access requires accepted friendship; visitors see real state and cannot mutate the host',async t=>{
  const f=await fixture(t),a=f.user('参观盒子'),b=f.user('小家主人');f.store.homeAction(b.account,{action:'buy',itemId:'14021'});f.store.farmAction(b.account,{action:'buy',cropId:'22000002'});
  for(const path of ['/api/home?owner=','/api/farm?owner=','/api/friends/visit?owner='])assert.equal((await f.request(a,path+b.account)).status,403);
  const row=f.store.requestFriend(a.account,b.account).request;assert.equal((await f.request(a,'/api/home?owner='+b.account)).status,403);f.store.respondFriend(b.account,row.id,'accept');
  let r=await f.request(a,'/api/home?owner='+b.account);assert.equal(r.status,200);assert.equal(r.body.home.owner.name,'小家主人');assert.equal(r.body.home.inventory.find(row=>row.itemId==='14021').owned,1);assert.equal(r.body.profile.account,a.account);assert.equal(r.body.profile.coins,3000);assert.equal(r.body.readOnly,true);
  r=await f.request(a,'/api/farm?owner='+b.account);assert.equal(r.body.farm.seeds['22000002'],1);assert.equal(r.body.readOnly,true);
  assert.equal((await f.request(a,'/api/friends/visit?owner='+b.account+'&scene=garage')).status,200);
  assert.equal((await f.request(a,'/api/friends/visit?owner='+b.account+'&scene=spiritRoom')).status,403);
  assert.equal((await f.request(a,'/api/friends/visit?owner='+b.account+'&scene=mushroom1')).status,200);
  for(const [path,body] of [['/api/home/action',{action:'buy',itemId:'14021',owner:b.account}],['/api/farm/action',{action:'sow',cropId:'22000002',plot:0,owner:b.account}]])assert.equal((await f.request(a,path,{method:'POST',body})).status,400);
  assert.equal((await f.request(a,'/api/profile',{method:'PATCH',body:{visitOwner:b.account}})).status,400);
  f.store.removeFriend(a.account,b.account);assert.equal((await f.request(a,'/api/home?owner='+b.account)).status,403);
});

test('social HTTP mutations preserve Cookie identity, origin and field allowlists',async t=>{
  const f=await fixture(t),a=f.user('安全申请'),b=f.user('安全好友');
  for(const body of [{target:b.account,account:b.account},{target:b.account,state:'accepted'},{target:1234567}])assert.equal((await f.request(a,'/api/friends/request',{method:'POST',body})).status,400);
  assert.equal((await f.request(a,'/api/friends/request',{method:'POST',body:{target:b.account},headers:{Origin:'https://other.invalid'}})).status,403);
  assert.equal((await f.request(null,'/api/friends/request',{method:'POST',body:{target:b.account}})).status,401);
  assert.equal((await f.request(a,'/api/friends/respond',{method:'GET'})).status,405);assert.equal(f.store.getFriends(b.account).incoming.length,0);
});

test('SQLite restart preserves accepted friends, pending requests and real blacklists',async t=>{
  const f=await fixture(t,{persistent:true}),a=f.user('持久好友'),b=f.user('持久主人'),c=f.user('持久申请'),d=f.user('持久黑盒');f.friends(a,b);f.store.requestFriend(c.account,a.account);f.store.blockFriend(a.account,d.account);
  const reopened=f.reopen(),list=reopened.getFriends(a.account);assert.equal(list.friends[0].name,'持久主人');assert.equal(list.incoming[0].sender.account,c.account);assert.equal(list.blocks[0].account,d.account);assert.equal(reopened.resolveVisit(a.account,b.account,'home').owner.name,'持久主人');
});

test('WS visits share the host room but remain isolated by server and by a changed owner in the same scene',async t=>{
  const f=await fixture(t),a=f.user('联机访客'),b=f.user('联机主人'),c=f.user('联机伙伴');f.friends(a,b);f.friends(c,b);
  const wa=await f.connect(a),wb=await f.connect(b),wc=await f.connect(c);await wb.join('home',2);let snapshot=await wa.join('home',2,b.account);
  assert.equal(snapshot.self.owner,b.account);assert.deepEqual(snapshot.players.map(p=>p.account),[b.account]);assert.equal((await wb.wait('joined')).player.account,a.account);
  assert.equal((await wc.join('home',1,b.account)).players.length,0);snapshot=await wc.join('home',2,b.account);assert.deepEqual(snapshot.players.map(p=>p.account).sort(),[a.account,b.account].sort());
  let from=wb.log.length;wa.send({type:'move',x:532,y:405,direction:2,moving:false});assert.equal((await wb.wait('move',p=>p.account===a.account,{from})).owner,b.account);
  from=wb.log.length;snapshot=await wa.join('home',2,a.account);assert.equal(snapshot.players.length,0);assert.equal(snapshot.self.x,512);assert.equal(snapshot.self.owner,a.account);await wb.wait('left',p=>p.account===a.account,{from});
  from=wa.log.length;wb.send({type:'chat',text:'主人小家私聊场景'});await sleep(60);assert.equal(wa.log.slice(from).some(p=>p.type==='chat'),false);
  const list=await f.request(a,'/api/friends');assert.equal(list.body.friends[0].presence.online,true);assert.equal(list.body.friends[0].presence.owner,b.account);
});

test('WS rejects unauthorized owner changes before leaving a valid room and restores an authorized owner on reconnect',async t=>{
  const f=await fixture(t),a=f.user('恢复访客'),b=f.user('恢复主人'),c=f.user('未加好友');f.friends(a,b);
  const wa=await f.connect(a),wb=await f.connect(b);await wa.join();await wb.join();
  for(const [scene,owner] of [['home',c.account],['spiritRoom',b.account],['coffee2',b.account]]){const from=wa.log.length;wa.send({type:'join',scene,server:1,owner});assert.equal((await wa.wait('error',p=>p.code==='visit',{from})).code,'visit');assert.equal(f.realtime.getPresence(a.account).scene,'coffee2');}
  await sleep(1100);await wa.join('home',1,b.account);wa.send({type:'move',x:529,y:410,direction:3,moving:false});await sleep(30);const gone=once(wa.ws,'close');wa.ws.close();await gone;
  const again=await f.connect(a),restored=await again.join('home',1,b.account);assert.equal(restored.self.x,529);assert.equal(restored.self.y,410);assert.equal(f.store.getProfile(a.account).visitOwner,b.account);
  const mine=await again.join('home',1,a.account);assert.equal(mine.self.x,512);assert.equal(mine.self.owner,a.account);
});

test('friend deletion immediately ends a live visit and the periodic check also covers direct database changes',async t=>{
  const f=await fixture(t),a=f.user('权限访客'),b=f.user('权限主人');f.friends(a,b);const wa=await f.connect(a),wb=await f.connect(b);await wb.join('home');await wa.join('home',1,b.account);
  let from=wa.log.length;assert.equal((await f.request(b,'/api/friends/remove',{method:'POST',body:{target:a.account}})).status,200);await wa.wait('visit-revoked',()=>true,{from});assert.equal(f.realtime.getPresence(a.account).online,false);assert.equal(f.store.getProfile(a.account).visitOwner,a.account);assert.equal(f.store.getProfile(a.account).scene,'home');
  from=wa.log.length;wa.send({type:'move',x:540,y:400,direction:2});assert.equal((await wa.wait('error',p=>p.code==='join',{from})).code,'join');
  f.friends(a,b);await sleep(1100);await wa.join('home',1,b.account);from=wa.log.length;f.store.removeFriend(b.account,a.account);await wa.wait('visit-revoked',()=>true,{from,timeout:3500});assert.equal(f.realtime.getPresence(a.account).online,false);
});

test('a real gifted item reaches its recipient before room join, and no other socket receives that private profile',async t=>{
  const f=await fixture(t),a=f.user('礼物送者'),b=f.user('礼物收者'),c=f.user('礼物旁观');const wa=await f.connect(a),wb=await f.connect(b),wc=await f.connect(c);await wa.join();await wc.join();
  assert.equal((await f.request(a,'/api/home/action',{method:'POST',body:{action:'buy',itemId:'14021'}})).status,200);
  const from=wb.log.length,fromC=wc.log.length,result=await f.request(a,'/api/home/gift',{method:'POST',body:{recipient:b.account,itemId:'14021',message:'真实礼物'}});assert.equal(result.status,200);assert.equal(result.body.recipientProfile,undefined);
  const packet=await wb.wait('account-profile',p=>p.profile.inventory.furniture.length===1,{from});assert.equal(packet.profile.account,b.account);assert.equal(packet.profile.inventory.furniture[0][0],'14021');assert.equal(packet.profile.revision,f.store.getProfile(b.account).revision);
  await sleep(50);assert.equal(wc.log.slice(fromC).some(p=>p.type==='account-profile'),false);assert.equal(JSON.stringify(wc.log.slice(fromC)).includes('inventory'),false);
});

test('a delayed profile notification reads committed inventory instead of losing a gift behind a newer position revision',async t=>{
  const f=await fixture(t),a=f.user('延迟送礼'),b=f.user('延迟收礼');f.store.homeAction(a.account,{action:'buy',itemId:'14021'});const wb=await f.connect(b);await wb.join();
  const old=f.store.getProfile(b.account);f.store.giftHome(a.account,{recipient:b.account,itemId:'14021'});const current=f.store.savePosition(b.account,{scene:'coffee2',server:1,x:540,y:410,direction:2,visitOwner:''});
  f.realtime.updateProfile(current);await wb.wait('account-profile',p=>p.profile.revision===current.revision);const from=wb.log.length;
  f.realtime.updateProfile(old);const packet=await wb.wait('account-profile',()=>true,{from});assert.equal(packet.profile.revision,current.revision);assert.equal(packet.profile.inventory.furniture.length,1);assert.equal(packet.profile.inventory.furniture[0][0],'14021');
});

test('room lock protects all four interiors across restart and does not block the yard, gifts, farm or garage',async t=>{
  const f=await fixture(t,{persistent:true}),a=f.user('房间主人'),b=f.user('房间朋友'),c=f.user('房间邻居');
  f.friends(a,b);
  const control=(who,body)=>f.request(who,'/api/home/action',{method:'POST',body:{action:'lockRooms',...body}});
  const read=(who,owner=a)=>f.request(who,'/api/home?owner='+owner.account);
  const visit=scene=>f.request(b,'/api/friends/visit?owner='+a.account+'&scene='+scene);
  assert.equal((await read(a)).body.home.roomsLocked,false);
  assert.equal((await control(a,{locked:true})).body.code,'HOME_LOCK_OWNER');
  f.store.savePosition(a.account,{server:1,scene:'garden1',visitOwner:a.account,x:512,y:440,direction:5});
  f.store.savePosition(b.account,{server:1,scene:'garden1',visitOwner:a.account,x:512,y:440,direction:5});
  assert.equal((await control(b,{locked:true,owner:a.account})).body.code,'UNKNOWN_FIELD');
  assert.equal((await control(b,{locked:true})).body.code,'HOME_LOCK_OWNER');
  assert.equal((await control(a,{locked:1})).body.code,'INVALID_HOME_LOCK');
  f.store.homeAction(a.account,{action:'buy',itemId:'14021'});
  f.store.homeAction(a.account,{action:'place',itemId:'14021',room:'garden1',x:320,y:442});
  const before=f.store.getProfile(a.account);
  const done=await control(a,{locked:true});assert.equal(done.status,200);assert.equal(done.body.home.roomsLocked,true);
  assert.equal(done.body.home.placements.length,1);assert.equal(done.body.profile.coins,before.coins);
  const duplicate=await control(a,{locked:true});assert.equal(duplicate.body.replayed,true);
  assert.equal(duplicate.body.profile.revision,done.body.profile.revision);
  assert.equal((await read(c)).body.code,'VISIT_FORBIDDEN');
  const denied=await read(b);assert.equal(denied.status,403);assert.equal(denied.body.code,'HOME_LOCKED');assert.equal(denied.body.home,undefined);
  for(const scene of ['mushroom1','garden1','bear1','strawberry1'])assert.equal((await visit(scene)).body.code,'HOME_LOCKED');
  for(const scene of ['home','homeEarly','garage','farm'])assert.equal((await visit(scene)).status,200);
  const again=f.reopen();assert.equal(again.getHome(a.account).home.roomsLocked,true);
  assert.throws(()=>again.resolveVisit(b.account,a.account,'bear1'),{code:'HOME_LOCKED'});
  assert.throws(()=>again.getHome(b.account,a.account),{code:'HOME_LOCKED'});
  const opened=await control(a,{locked:false});assert.equal(opened.body.home.roomsLocked,false);
  assert.equal((await read(b)).body.home.placements.length,1);
  assert.equal((await visit('bear1')).status,200);
  assert.equal((await read(c)).body.code,'VISIT_FORBIDDEN');
});

test('only invited households receive a change signal; locking removes current room visitors immediately, not yard guests',async t=>{
  const f=await fixture(t),a=f.user('灯光房主'),b=f.user('屋内朋友'),c=f.user('院里朋友'),d=f.user('别人家');
  f.friends(a,b);f.friends(a,c);f.friends(a,d);
  const wa=await f.connect(a),wb=await f.connect(b),wc=await f.connect(c),wd=await f.connect(d);
  await wa.join('mushroom1');await wb.join('garden1',3,a.account);await wc.join('home',1,a.account);await wd.join('mushroom1');
  const act=body=>f.request(a,'/api/home/action',{method:'POST',body});
  const n=wb.log.length;
  assert.equal((await act({action:'buy',itemId:'14369'})).status,200);
  assert.equal((await act({action:'place',itemId:'14369',x:410,y:485,room:'garden1'})).status,200);
  const updated=await wb.wait('home-changed',()=>true,{from:n});
  assert.deepEqual(updated,{type:'home-changed',server:3,owner:a.account,scene:'garden1'});
  const from=wb.log.length;
  const locked=await act({action:'lockRooms',locked:true});assert.equal(locked.status,200);
  const revocation=await wb.wait('visit-revoked',p=>p.owner===a.account,{from});
  assert.match(revocation.message,/锁上/);
  const saved=f.store.getProfile(b.account);
  assert.equal(saved.visitOwner,b.account);assert.equal(saved.scene,'home');
  assert.equal(f.realtime.getPresence(c.account).owner,a.account);
  for(const client of [wa,wc,wd])assert.equal(client.log.some(p=>['home-changed','visit-revoked'].includes(p.type)),false);
  const denied=wb.log.length;
  wb.send({type:'join',scene:'bear1',server:1,owner:a.account});
  assert.match((await wb.wait('error',p=>p.code==='visit',{from:denied})).message,/锁门/);
  assert.equal((await act({action:'lockRooms',locked:false})).status,200);
  const accepted=await wb.join('garden1',1,a.account);assert.equal(accepted.self.owner,a.account);
});

test('dream directory is a read-only, session-scoped projection; the GO visit still checks the friendship',async t=>{
  const f=await fixture(t),a=f.user('梦里'),b=f.user('小飞'),c=f.user('远星'),endpoint='/api/dream/friends';
  f.friends(a,b);
  const planted=await f.request(b,'/api/dream/action',{method:'POST',body:{action:'plant',text:'撑一片星空',confirmed:true}});
  assert.equal(planted.status,200);
  assert.equal((await f.request(null,endpoint)).status,401);
  assert.equal((await f.request(a,endpoint,{method:'POST',body:{}})).status,405);
  for(const q of ['?page=0','?page=2.5','?page=1&page=1','?owner='+a.account,'?account='+a.account,'?skip=x']){
    assert.equal((await f.request(c,endpoint+q)).status,400,q);
  }
  assert.deepEqual((await f.request(c,endpoint)).body.friends,[]);
  assert.deepEqual((await f.request(a,endpoint+'?page=1')).body,
    {page:1,hasNext:false,friends:[{account:b.account,name:'小飞',text:'撑一片星空'}]});
  assert.deepEqual((await f.request(a,endpoint+'?skip='+b.account)).body.friends,[]);
  f.store.blockFriend(b.account,a.account);
  assert.deepEqual((await f.request(a,endpoint)).body.friends,[]);
  assert.equal((await f.request(a,'/api/friends/visit?scene=home&owner='+b.account)).status,403);
});

test('friends endpoint projects only my active hall summary; inspecting it never reads or acknowledges messages',async t=>{
  const f=await fixture(t),a=f.user('春风堂主'),b=f.user('春风成员'),other=f.user('路过的盒子');
  const teamId=f.store.teamAction(a.account,{action:'create',name:'春风堂'}).team.id;
  const req=f.store.teamAction(b.account,{action:'apply',teamId});
  f.store.teamAction(a.account,{action:'respond',requestId:req.outgoing[0].id,decision:'accept'});
  const sent=f.store.sendTeamChat(a.account,{teamId,requestId:randomUUID(),text:'一起去农场'});
  const list=async person=>{const r=await f.request(person,'/api/friends');assert.equal(r.status,200);return r.body;};
  assert.equal((await list(other)).teamChat,null);
  assert.equal((await list(a)).teamChat.unread,0);
  for(let i=0;i<2;i++){
    const summary=await list(b);
    assert.deepEqual(summary.teamChat,{id:teamId,name:'春风堂',unread:1});
    assert.equal(summary.limit,500);assert.doesNotMatch(JSON.stringify(summary),/一起去农场|春风堂主/);
  }
  f.store.markTeamChatRead(b.account,{teamId,throughId:sent.message.id});
  assert.equal((await list(b)).teamChat.unread,0);
  f.store.teamAction(a.account,{action:'kick',target:b.account});
  assert.equal((await list(b)).teamChat,null);
});

test('large notebook reads both ends without loading 500 profiles and enforces capacity at acceptance',t=>{
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT');
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  let reads=0;
  const s=createSocialStore({db,one,run,transaction:fn=>fn(),requireProfile:account=>{
    reads++;return JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
  }});
  const me='1000250',ids=Array.from({length:504},(_,i)=>String(1000000+i));
  for(const account of ids)run('INSERT INTO users VALUES(?,?)',account,JSON.stringify({account,name:'盒子'+account,coins:999}));
  const other=ids.filter(a=>a!==me);
  for(const peer of other.slice(0,499))run('INSERT INTO friendships VALUES(?,?,?)',...[me,peer].sort(),42);
  const slot=s.requestFriend(other[499],me).request,last=s.requestFriend(other[500],me).request;
  s.respondFriend(me,slot.id,'accept');
  assert.throws(()=>s.respondFriend(me,last.id,'accept'),{code:'FRIEND_LIMIT'});
  assert.throws(()=>s.requestFriend(me,other[501]),{code:'FRIEND_LIMIT'});
  reads=0;
  const list=s.getFriends(me),addresses=s.friendAccounts(me);
  assert.ok(reads<=3,'only self and one pending application should need profiles');
  assert.equal(list.friends.length,500);assert.equal(list.incoming[0].id,last.id);
  assert.deepEqual(list.friends.map(row=>row.account).sort(),other.slice(0,500));
  assert.deepEqual(addresses.map(row=>row.account).sort(),other.slice(0,500));
  assert.ok(addresses.every(row=>Object.keys(row).length===1));
  assert.ok(list.friends.every(row=>row.name==='盒子'+row.account&&Object.keys(row).sort().join()==='account,name,since'));
});

test('the card locator verifies live station and owner and never changes either profile on read',async t=>{
  const f=await fixture(t),a=f.user('出发咯'),b=f.user('海边的星星'),via='/api/friends/visit?owner='+b.account+'&scene=home';
  assert.equal((await f.request(a,via)).status,403);
  f.friends(a,b);
  assert.equal((await f.request(a,via)).body.presence.online,false);
  const peer=await f.connect(b),me=await f.connect(a);
  await me.join('coffee',1);
  await peer.join('coffee2',20);
  const a0=f.store.getProfile(a.account),b0=f.store.getProfile(b.account);
  const reading=(await f.request(a,via)).body;
  assert.deepEqual(reading.owner,{account:b.account,name:b.profile.name});
  assert.deepEqual(reading.presence,{online:true,authenticated:true,server:20,scene:'coffee2',owner:''});
  assert.deepEqual(f.store.getProfile(a.account),a0);assert.deepEqual(f.store.getProfile(b.account),b0);
  const from=me.log.length;
  await peer.join('farm',20,b.account);
  const notice=await me.wait('social-presence',p=>p.user.account===b.account&&p.user.scene==='farm',{from});
  assert.equal(notice.user.owner,b.account);
  assert.equal((await f.request(a,via)).body.presence.scene,'farm');
  f.store.blockFriend(b.account,a.account);assert.equal((await f.request(a,via)).status,403);
});

test('第三集 06:11：只有申请人收到一次同意提醒；重复同意、拒绝、旁观和旧请求无提醒',async t=>{
  const f=await fixture(t),a=f.user('申请人'),b=f.user('接受人'),c=f.user('旁观者');
  const [me,peer,other]=await Promise.all([a,b,c].map(f.connect));
  await Promise.all([me,peer,other].map(ws=>ws.join()));
  const post=(actor,path,body)=>f.request(actor,'/api/friends/'+path,{method:'POST',body});
  const requestId=(await post(a,'request',{target:b.account})).body.request.id;
  const response=await post(b,'respond',{requestId,decision:'accept'});
  assert.equal(response.status,200);assert.deepEqual(response.body,{message:'已经成为好友'});
  const {accepted}=await me.wait('social-changed',p=>p.accepted);
  assert.deepEqual(accepted,{peer:b.account,requestId,since:f.store.getFriends(a.account).friends[0].since});
  assert.equal((await post(b,'respond',{requestId,decision:'accept'})).status,200);
  const event={applicant:a.account,...accepted};
  assert.equal(f.store.currentFriendAcceptance(event),true);
  await post(b,'remove',{target:a.account});
  assert.equal(f.store.currentFriendAcceptance(event),false);
  const next=(await post(a,'request',{target:b.account})).body.request.id;
  const from=me.log.length;
  await post(b,'respond',{requestId:next,decision:'reject'});
  await me.wait('social-changed',()=>true,{from});
  f.friends(a,b);assert.equal(f.store.currentFriendAcceptance(event),false);
  const last=me.log.length;
  await f.realtime.notifySocial([a.account],event);await me.wait('social-changed',()=>true,{from:last});
  assert.equal(me.log.filter(p=>p.accepted).length,1);
  assert.equal(peer.log.some(p=>p.accepted),false);assert.equal(other.log.some(p=>p.accepted),false);
});

test('小家梦想之翼真实接口并发兑换只发一顶盒帽，能佩戴、不能寄售，重放不覆盖穿戴状态',async t=>{
  const f=await fixture(t,{persistent:true}),u=f.user('星光'),path='/api/dream/action';
  f.store.savePosition(u.account,{scene:'home',visitOwner:u.account});
  const opts={method:'POST',body:{action:'exchange',itemId:'10060',requestId:randomUUID(),cost:40,confirmed:true}};
  assert.equal((await f.request(null,path,opts)).status,401);
  const source=await f.request(u,'/api/dream/catalog');assert.equal(source.body.wings[2].name,'梦幻天使红');
  const planted=await f.request(u,path,{method:'POST',body:{action:'plant',text:'闪亮星空',confirmed:true}});
  assert.equal(planted.status,200);
  const db=new DatabaseSync(f.filename);
  try{db.prepare("UPDATE dream_gardens SET data=json_set(data,'$.dreamValue',80) WHERE account=?").run(u.account);}finally{db.close();}
  const replies=await Promise.all([f.request(u,path,opts),f.request(u,path,opts)]);
  assert.deepEqual(replies.map(r=>r.status),[200,200]);
  assert.equal(new Set(replies.map(r=>r.body.receiptId)).size,1);
  assert.equal(replies.filter(r=>r.body.replayed===true).length,1);
  assert.equal(replies[0].body.dream.viewer.dreamValue,40);
  const {fleaItemDescriptor}=await import('../server/flea-catalog.mjs');
  const caps=f.store.getProfile(u.account).inventory.caps;
  assert.equal(caps.length,1);assert.equal(fleaItemDescriptor('caps',caps[0]),null);
  f.store.updateProfile(u.account,{outfit:{hat:'10060'}});
  const r=(await f.request(u,path,opts)).body;
  assert.equal(r.profile.outfit.hat,'10060');assert.equal(r.profile.coins,planted.body.profile.coins);
  assert.equal(r.dream.viewer.dreamValue,40);
});

const reportPath='/api/players/report';
const sendReport=(f,user,body,path=reportPath)=>f.request(user,path,{method:'POST',body});

test('名片举报只接受本人提交的说明，不影响好友、钱包或公开名片，人工归档后删除正文',async t=>{
  const f=await fixture(t,{persistent:true}),a=f.user('小红花'),b=f.user('大蓝花');
  const data={target:b.account,description:'公交站遇到骚扰\n 现场：<b>你好</b>',requestId:randomUUID()};
  f.friends(a,b);
  const before=f.store.getFriends(a.account),profile=f.store.getProfile(b.account);
  assert.equal((await sendReport(f,null,data)).status,401);
  assert.equal((await f.request(a,reportPath)).status,405);
  assert.equal((await sendReport(f,a,data,reportPath+'?target=1')).status,400);
  for(const patch of [{account:b.account},{name:'假冒'},{text:'转述'},{messageId:null},{requestId:4},{target:a.account},
    {target:{id:b.account}},{description:'   \n '},{description:'\u200b\u200d'},{description:'\u001b[2J'},{description:'1'.repeat(201)},{description:[]}]){
    assert.equal((await sendReport(f,a,{...data,...patch})).status,400);
  }
  assert.equal((await sendReport(f,a,{...data,target:'9000001'})).status,403);
  assert.match(reviewReport(f.filename,'list'),/暂无/);
  const request=await sendReport(f,a,data);
  assert.deepEqual(request,{status:200,body:{message:'举报成功，等待工作人员处理！',replayed:false}});
  assert.equal((await sendReport(f,a,data)).body.replayed,true);
  assert.equal((await sendReport(f,a,{...data,requestId:randomUUID()})).body.replayed,true);
  assert.equal((await sendReport(f,a,{...data,description:'更改'})).status,409);
  assert.deepEqual(f.store.getFriends(a.account),before);assert.deepEqual(f.store.getProfile(b.account),profile);
  assert.doesNotMatch(JSON.stringify((await f.request(b,'/api/players/'+a.account+'/public')).body),/公交站|player_reports/);
  const pending=reviewReport(f.filename,'list'),id=pending.split(' ')[0];
  assert.doesNotMatch(pending,new RegExp('公交站|'+a.account+'|'+b.account));
  assert.equal(pending.split('\n').length,1);
  const detail=reviewReport(f.filename,'show',id);
  assert.match(detail,/公交站遇到骚扰\\n/);assert.match(detail,/大蓝花/);assert.match(detail,/投递记录：无/);
  assert.throws(()=>reviewReport(f.filename,'close','bad'));
  assert.match(reviewReport(f.filename,'close',id),/清除/);
  assert.throws(()=>reviewReport(f.filename,'show',id));assert.throws(()=>reviewReport(f.filename,'close',id));
  const db=new DatabaseSync(f.filename,{readOnly:true});
  try{
    const row=db.prepare('SELECT * FROM player_reports WHERE id=?').get(id);
    assert.ok(row.reviewed_at);assert.equal(row.description,null);assert.equal(row.evidence,null);
  }finally{db.close();}
  const reopened=f.reopen();
  assert.ok(reopened.reportPlayer(a.account,data).replayed);
  assert.match(reviewReport(f.filename,'list'),/暂无/);
  assert.deepEqual(f.store.getFriends(a.account),before);
});

test('只有收到这条公开发言的原连接可附证，换图和拉黑后仍能举报，但不接受伪造、撤回或私聊',async t=>{
  const f=await fixture(t,{persistent:true}),a=f.user('目击盒子'),b=f.user('发言盒子'),c=f.user('外地盒子');
  const [wa,wb,wc]=await Promise.all([f.connect(a),f.connect(b),f.connect(c)]);
  await wa.join();await wb.join();await wc.join('coffee');
  wb.send({type:'chat',text:'一条现场消息'});
  const chat=await wa.wait('chat',v=>v.account===b.account);
  const payload={messageId:chat.id,target:b.account,description:'请核对第一句',requestId:randomUUID()};
  assert.equal((await sendReport(f,c,payload)).body.code,'REPORT_EXPIRED');
  assert.equal((await sendReport(f,a,{...payload,target:c.account})).body.code,'REPORT_EXPIRED');
  assert.equal((await sendReport(f,a,{...payload,messageId:randomUUID()})).body.code,'REPORT_EXPIRED');
  assert.equal((await sendReport(f,a,{...payload,evidence:'他没有说过的话'})).status,400);
  assert.equal(f.realtime.getReportEvidence(a.account,'other-session',chat.id),null);
  wb.send({type:'chat',text:'事后撤回'});
  const recalled=await wa.wait('chat',v=>v.text==='事后撤回');
  await wa.join('coffee');
  await f.realtime.notifyModeration({applied:true},{channel:'chat',account:b.account,eventId:recalled.id,context:{server:1,scene:'coffee2',owner:''}});
  assert.equal((await sendReport(f,a,{...payload,messageId:recalled.id})).body.code,'REPORT_EXPIRED');
  f.store.blockFriend(a.account,b.account);
  assert.equal((await sendReport(f,a,{...payload,messageId:undefined})).status,403);
  const got=await sendReport(f,a,payload);
  assert.equal(got.status,200);assert.equal(got.body.replayed,false);
  assert.doesNotMatch(JSON.stringify(got.body),/第一句|现场消息/);
  assert.equal((await sendReport(f,a,payload)).body.replayed,true);
  const list=reviewReport(f.filename,'list');assert.match(list,/聊天记录/);
  const id=list.split(' ')[0],show=reviewReport(f.filename,'show',id);
  assert.match(show,/一条现场消息/);assert.match(show,/coffee2/);
  assert.doesNotMatch(show,/cookie|owner|127\.0\.0\.1|事后撤回/);
  assert.ok(wb.log.every(v=>!JSON.stringify(v).includes('请核对第一句')));
  assert.match(reviewReport(f.filename,'close',id),/清除/);
  assert.equal((await sendReport(f,a,payload)).body.replayed,true);
});

test('举报频率按提交人和对象计数，重复发送只产生一条，不能靠重启或人工处理重置',async t=>{
  const f=await fixture(t,{persistent:true}),a=f.user('河边'),b=f.user('小鱼');
  const msg=i=>({target:b.account,description:'记录'+i,requestId:randomUUID()});
  const same=msg(0),twice=await Promise.all([sendReport(f,a,same),sendReport(f,a,same)]);
  assert.deepEqual(twice.map(r=>r.body.replayed).sort(),[false,true]);
  for(let i=1;i<3;i++)assert.equal((await sendReport(f,a,msg(i))).status,200);
  const id=reviewReport(f.filename,'list').split(' ')[0];reviewReport(f.filename,'close',id);
  assert.equal((await sendReport(f,a,msg(3))).status,429);
  const reopened=f.reopen();
  assert.throws(()=>reopened.reportPlayer(a.account,msg(4)),{code:'REPORT_LIMIT'});
  assert.equal((await sendReport(f,b,{...msg(1),target:a.account})).status,200);
});

test('格子屋地图：只准主人在屋内选名，不动家具、不收费，访客读到同一房名，旧页面不能覆盖新选择',async t=>{
  const f=await fixture(t,{persistent:true}),a=f.user('厨房主人'),b=f.user('格子好友'),c=f.user('邻家');
  f.friends(a,b);
  const name=(user,patch={})=>f.request(user,'/api/home/action',{method:'POST',body:{action:'labelRoom',room:'mushroom1',label:'厨房',previous:'',...patch}});
  const visit=user=>f.request(user,'/api/home?owner='+a.account);
  assert.equal((await name(a)).body.code,'HOME_NAME_OWNER');
  for(const who of [a,b])f.store.savePosition(who.account,{server:1,scene:'garden1',visitOwner:a.account,x:512,y:440,direction:5});
  assert.equal((await name(b)).body.code,'HOME_NAME_OWNER');
  assert.equal((await name(b,{owner:a.account})).body.code,'UNKNOWN_FIELD');
  for(const patch of [{room:'home'},{room:'__proto__'},{label:'新厨房'},{label:1},{label:['厨房']},{previous:null},{previous:'abc'}]){
    assert.equal((await name(a,patch)).body.code,'INVALID_ROOM_NAME');
  }
  f.store.homeAction(a.account,{action:'buy',itemId:'14021'});
  f.store.homeAction(a.account,{action:'place',itemId:'14021',room:'garden1',x:320,y:442});
  const before=f.store.getHome(a.account);
  assert.deepEqual(before.home.roomNames,{});
  const saved=await name(a);
  assert.equal(saved.status,200);assert.deepEqual(saved.body.home.roomNames,{mushroom1:'厨房'});
  assert.deepEqual(saved.body.home.placements,before.home.placements);
  assert.deepEqual(saved.body.home.growth,before.home.growth);
  assert.equal(saved.body.profile.coins,before.profile.coins);
  const replay=await name(a);assert.equal(replay.body.replayed,true);
  assert.equal(replay.body.profile.revision,saved.body.profile.revision);
  assert.equal((await name(a,{label:'书房'})).body.code,'ROOM_NAME_CHANGED');
  assert.equal((await name(a,{room:'strawberry1',label:'娱乐室'})).status,200);
  const pair={mushroom1:'厨房',strawberry1:'娱乐室'};
  assert.deepEqual((await visit(b)).body.home.roomNames,pair);
  assert.deepEqual(f.reopen().getHome(a.account).home.roomNames,pair);
  assert.deepEqual(f.store.getHome(b.account).home.roomNames,{});
  assert.equal((await visit(c)).body.code,'VISIT_FORBIDDEN');
  f.store.homeAction(a.account,{action:'lockRooms',locked:true});
  assert.equal((await visit(b)).body.code,'HOME_LOCKED');
  const reset=await name(a,{label:'',previous:'厨房'});
  assert.deepEqual(reset.body.home.roomNames,{strawberry1:'娱乐室'});
  assert.equal(reset.body.home.roomsLocked,true);
});

test('精灵小屋：房主自愿开门，好友实际到访才留足迹，只同步六个展台，关门与解除好友即时结束',async t=>{
  const f=await fixture(t,{persistent:true}),a=f.user('养成来访'),b=f.user('展示房主'),c=f.user('路过的人');
  f.friends(a,b);
  const path='/api/spirits/visits',book=async (who=b)=>f.request(who,path),door=(who,body)=>f.request(who,path+'/door',{method:'POST',body});
  const visit=who=>f.request(who,'/api/friends/visit?scene=spiritRoom&owner='+b.account);
  assert.equal((await book()).status,409);
  const pets=Array.from({length:8},(_,i)=>({instanceId:randomUUID(),id:['seedBaby','dropBaby','numbMonkey','thunderMice'][i%4],xp:3300+i,location:i?'storage':'bag',evolution:i===1?1:0,stars:4}));
  const db=new DatabaseSync(f.filename);
  try{db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.spirits',json(?)) WHERE account=?").run(JSON.stringify(pets),b.account);}finally{db.close();}
  f.store.getSpirits(b.account);
  const wa=await f.connect(a),wb=await f.connect(b);
  await wa.join('spiritRoom',1,a.account);
  const first=await wb.join('spiritRoom',1,b.account);
  assert.equal('displaySpirits' in first,false);
  const {body:init}=await book();
  assert.deepEqual(init,{account:b.account,revision:0,enabled:false,friends:[{account:a.account,name:a.profile.name,enabled:false,visitedAt:null}]});
  assert.equal((await visit(a)).status,403);
  assert.equal((await door(b,{enabled:1,revision:0})).status,400);
  assert.equal((await door(b,{enabled:true,revision:0,owner:a.account})).status,400);
  const enabled=await door(b,{enabled:true,revision:0});
  assert.equal(enabled.status,200);assert.equal(enabled.body.revision,1);
  assert.equal((await door(b,{enabled:false,revision:0})).status,409);
  assert.equal((await visit(c)).status,403);
  assert.equal((await visit(a)).status,200);
  assert.equal((await book(a)).body.friends[0].enabled,true);
  assert.equal((await book()).body.friends[0].visitedAt,null);
  const seen=await wa.join('spiritRoom',1,b.account);
  assert.deepEqual(seen.displaySpirits.map(row=>row.id),pets.slice(1,7).map(row=>row.id));
  for(const row of seen.displaySpirits)assert.deepEqual(Object.keys(row).sort(),['element','evolution','id','level','name']);
  assert.ok(seen.displaySpirits[0].level>1);assert.equal(seen.displaySpirits[0].evolution,1);
  assert.equal((await book(a)).status,409);
  assert.equal((await door(a,{enabled:true,revision:0})).status,409);
  assert.ok((await book()).body.friends[0].visitedAt>0);
  let from=wa.log.length;
  const moved=await f.request(b,'/api/spirits/action',{method:'POST',body:{action:'carry',instanceId:pets[1].instanceId}});
  assert.equal(moved.status,200);
  const next=await wa.wait('spirit-display',p=>p.owner===b.account,{from});
  assert.deepEqual(next.displaySpirits.map(row=>row.id),pets.slice(2).map(row=>row.id));
  from=wa.log.length;
  assert.equal((await door(b,{enabled:false,revision:1})).status,200);
  await wa.wait('visit-revoked',()=>true,{from});
  assert.equal(f.store.getProfile(a.account).scene,'home');
  assert.equal((await visit(a)).status,403);
  assert.equal((await door(b,{enabled:true,revision:2})).status,200);
  await wa.join('spiritRoom',1,b.account);
  from=wa.log.length;
  assert.equal((await f.request(b,'/api/friends/remove',{method:'POST',body:{target:a.account}})).status,200);
  await wa.wait('visit-revoked',()=>true,{from});
  assert.deepEqual((await book()).body.friends,[]);
  f.friends(a,b);assert.equal((await book()).body.friends[0].visitedAt,null);
});
