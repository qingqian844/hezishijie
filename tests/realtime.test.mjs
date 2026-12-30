import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {attachRealtime} from '../server/realtime.mjs';

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fixture(t,sceneStops={}){
  const profiles=new Map(['A','B','C'].map((id,i)=>[String(1001+i),{account:String(1001+i),name:'Player '+id,skin:'lightblue',outfit:{hat:'default'},server:1,scene:'coffee',x:512,y:400,direction:5}]));
  const sessions=new Map(['a','b','c'].map((id,i)=>['sid='+id,{account:String(1001+i),sessionId:id}])),revoked=new Set();
  const store={resolveSession(cookie){const s=sessions.get(cookie);return s?{...s,profile:{...profiles.get(s.account)}}:null;},getProfile(account){return {...profiles.get(account)};},savePosition(account,p){Object.assign(profiles.get(account),p);return {...profiles.get(account)};},subscribeSessionRevoked(fn){revoked.add(fn);return()=>revoked.delete(fn);}};
  const server=http.createServer((req,res)=>{res.writeHead(404);res.end();});server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port,url=origin.replace('http:','ws:')+'/ws';
  const realtime=attachRealtime({server,store,sceneIds:['1','coffee','coffee2','home','farm',...Object.keys(sceneStops)],sceneStops,origin});
  const sockets=[];
  t.after(async()=>{sockets.forEach(s=>s.terminate());await realtime.close();await new Promise(resolve=>server.close(resolve));assert.equal(revoked.size,0);});
  async function connect(cookie='sid=a'){
    const ws=new WebSocket(url,{origin,headers:{Cookie:cookie}});sockets.push(ws);
    const log=[],waiters=[];let closed=null;
    ws.on('message',raw=>{const packet=JSON.parse(raw.toString());log.push(packet);for(const waiter of [...waiters])if(waiter.test(packet)){waiters.splice(waiters.indexOf(waiter),1);clearTimeout(waiter.timer);waiter.resolve(packet);}});
    ws.on('close',(code,reason)=>closed={code,reason:String(reason)});
    ws.on('error',()=>{});
    function wait(type,predicate=()=>true,{from=0,timeout=1500}={}){
      const test=p=>p.type===type&&predicate(p),found=log.slice(from).find(test);if(found)return Promise.resolve(found);
      return new Promise((resolve,reject)=>{const waiter={test,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(waiter),1);reject(Error('Timed out waiting for '+type));},timeout)};waiters.push(waiter);});
    }
    await wait('ready');
    return {ws,log,wait,get closed(){return closed;},send:p=>ws.send(JSON.stringify(p)),async join(scene='coffee',server=1){const from=log.length;ws.send(JSON.stringify({type:'join',scene,server}));return wait('presence',p=>p.self.scene===scene&&p.self.server===server,{from});}};
  }
  return {origin,url,connect,profiles,sessions,store,realtime,revoke(cookie){const s=sessions.get(cookie);sessions.delete(cookie);for(const fn of revoked)fn(s);}};
}

test('movement confirmation forces the last throttled position into storage and stays private',async t=>{
  const f=await fixture(t),a=await f.connect(),b=await f.connect('sid=b');await a.join();await b.join();
  a.send({type:'move',x:527,y:400,direction:1,moving:true});await b.wait('move',p=>p.x===527);
  assert.equal(f.profiles.get('1001').x,512,'ordinary movement is still save-throttled');
  const from=b.log.length;a.send({type:'move',x:537,y:410,direction:2,moving:false,requestId:'save_position_01'});
  const ack=await a.wait('movement-saved',p=>p.requestId==='save_position_01');
  assert.equal(ack.account,'1001');assert.equal(ack.x,537);assert.equal(ack.y,410);assert.equal(f.profiles.get('1001').x,537);assert.equal(f.profiles.get('1001').y,410);
  await sleep(50);assert.equal(b.log.slice(from).some(p=>p.type==='movement-saved'),false);
  a.send({type:'move',x:999,y:600,direction:1,requestId:'save_position_02'});
  const denied=await a.wait('error',p=>p.requestId==='save_position_02');assert.equal(denied.code,'movement');assert.equal(f.profiles.get('1001').x,537);
});

test('a failed position write cannot produce a successful movement confirmation',async t=>{
  const f=await fixture(t),a=await f.connect();await a.join();f.store.savePosition=()=>{throw Error('disk unavailable');};
  a.send({type:'move',x:532,y:400,direction:1,moving:false,requestId:'save_position_fail'});
  const denied=await a.wait('error',p=>p.requestId==='save_position_fail');assert.equal(denied.code,'movement-save');assert.equal(f.profiles.get('1001').x,512);assert.equal(a.log.some(p=>p.type==='movement-saved'),false);
});

test('two authenticated users share presence/move/chat/actions; identity comes only from the cookie',async t=>{
  const f=await fixture(t),a=await f.connect(),b=await f.connect('sid=b');
  assert.equal((await a.join()).players.length,0);
  const snapshot=await b.join();assert.deepEqual(snapshot.players.map(p=>p.account),['1001']);
  assert.equal((await a.wait('joined')).player.account,'1002');assert.deepEqual(f.realtime.getCounts(),{total:2,servers:{1:2}});
  a.send({type:'move',account:'1002',x:532,y:405,direction:1,moving:true});
  const move=await b.wait('move');assert.equal(move.account,'1001');assert.equal(move.x,532);assert.equal(move.direction,1);
  a.send({type:'chat',account:'1002',name:'Forged',text:'<img src=x onerror=alert(1)> hello'});
  const chat=await b.wait('chat');assert.equal(chat.account,'1001');assert.equal(chat.name,'Player A');assert.equal(chat.text,'<img src=x onerror=alert(1)> hello');assert.equal((await a.wait('chat')).id,chat.id);
  a.send({type:'action',account:'1002',kind:'greet'});assert.equal((await b.wait('action')).account,'1001');
  f.profiles.get('1001').outfit.hat='n95';a.send({type:'profile',hat:'forged',account:'1002'});assert.equal((await b.wait('profile')).player.hat,'n95');
  a.send({type:'action',kind:'emoji',value:99});assert.equal((await a.wait('error',m=>m.code==='action')).code,'action');
});

test('scene/station/private-home isolation, spawn reset, and invalid positions',async t=>{
  const f=await fixture(t),a=await f.connect(),b=await f.connect('sid=b');await a.join();await b.join();
  let n=a.log.length;assert.equal((await b.join('coffee2')).self.x,512);await a.wait('left',p=>p.account==='1002',{from:n});
  n=b.log.length;a.send({type:'chat',text:'coffee only'});await a.wait('chat');await sleep(80);assert.equal(b.log.slice(n).some(p=>p.type==='chat'),false);
  const bHome=await b.join('home'),aHome=await a.join('home');assert.equal(bHome.players.length,0);assert.equal(aHome.players.length,0);
  n=b.log.length;a.send({type:'chat',text:'private home'});await sleep(80);assert.equal(b.log.slice(n).some(p=>p.type==='chat'),false);
  assert.equal((await a.join('coffee2',1)).players.length,0);assert.equal((await b.join('coffee2',2)).players.length,0);
  assert.deepEqual(f.realtime.getCounts(),{total:2,servers:{1:1,2:1}});
  a.send({type:'move',x:999,y:600,direction:1,moving:true});const corrected=await a.wait('error',p=>p.code==='movement');assert.equal(corrected.position.x,512);
  a.send({type:'move',x:'520',y:400,direction:1});assert.equal((await a.wait('error',p=>p.code==='position')).code,'position');
  a.send({type:'join',server:121,scene:'coffee'});assert.equal((await a.wait('error',p=>p.code==='room')).code,'room');
});

test('real count packets distinguish world, station and private-room totals and exclude sockets before joining',async t=>{
  const f=await fixture(t),a=await f.connect(),b=await f.connect('sid=b'),c=await f.connect('sid=c');
  assert.deepEqual(f.realtime.getCounts(),{total:0,servers:{}});await a.join();await b.join();await c.join('coffee',120);
  const first=await a.wait('counts',p=>p.total===3);assert.deepEqual(first,{type:'counts',total:3,server:1,online:2,room:2});
  const other=await c.wait('counts',p=>p.total===3);assert.deepEqual(other,{type:'counts',total:3,server:120,online:1,room:1});
  const from=a.log.length;await b.join('home');const privateCount=await a.wait('counts',p=>p.total===3&&p.room===1,{from});assert.equal(privateCount.online,2);
  const disconnected=a.log.length;c.ws.terminate();const last=await a.wait('counts',p=>p.total===2,{from:disconnected});assert.deepEqual(last,{type:'counts',total:2,server:1,online:2,room:1});
});

test('disconnect removes presence; reconnect restores saved position and receives a fresh snapshot',async t=>{
  const f=await fixture(t),a=await f.connect(),b=await f.connect('sid=b');await a.join();await b.join();
  b.send({type:'move',x:537,y:410,direction:2,moving:true});await a.wait('move');const from=a.log.length;b.ws.terminate();await a.wait('left',p=>p.account==='1002',{from});
  const again=await f.connect('sid=b'),snapshot=await again.join();assert.equal(snapshot.self.x,537);assert.equal(snapshot.self.y,410);assert.equal(snapshot.players[0].account,'1001');assert.equal(f.realtime.getCounts().total,2);
});

test('throttled background movement accumulates credit, while map jumps and rapid bursts remain bounded',async t=>{
  const f=await fixture(t),a=await f.connect(),b=await f.connect('sid=b');await a.join();await b.join();
  // A 100px/s CSS transition continues while a background timer runs only once a second.
  await sleep(1100);
  a.send({type:'move',x:622,y:400,direction:2,moving:true});
  assert.equal((await b.wait('move',p=>p.x===622)).x,622);
  let from=a.log.length;
  a.send({type:'move',x:22,y:400,direction:2,moving:true});
  assert.equal((await a.wait('error',p=>p.code==='movement',{from})).position.x,622);
  // Sending packets faster must not refill the elapsed-time budget.
  from=a.log.length;
  for(let i=0;i<10;i++)a.send({type:'move',x:i%2?622:542,y:400,direction:2,moving:true});
  assert.equal((await a.wait('error',p=>p.code==='movement',{from})).code,'movement');
  assert.equal(f.realtime.getCounts().total,2);
});

test('Origin and cookie checks reject upgrades; logout immediately revokes a live socket',async t=>{
  const f=await fixture(t);
  async function refused(cookie,origin,url=f.url){return new Promise((resolve,reject)=>{const ws=new WebSocket(url,{origin,headers:{Cookie:cookie}});ws.on('error',()=>{});ws.on('unexpected-response',(req,res)=>{res.resume();resolve(res.statusCode);ws.terminate();});ws.on('open',()=>{ws.terminate();reject(Error('Unauthenticated upgrade accepted'));});});}
  assert.equal(await refused('sid=a','https://other.example'),403);assert.equal(await refused('sid=missing',f.origin),401);
  assert.equal(await refused('sid=a',f.origin,f.url.replace('/ws','/unknown-upgrade')),404);
  const a=await f.connect();await a.join();const close=once(a.ws,'close');f.revoke('sid=a');assert.equal((await close)[0],4001);assert.equal(f.realtime.getCounts().total,0);
});

test('expired sessions are rechecked without activity; duplicate account tabs cannot create two avatars',async t=>{
  const f=await fixture(t),a=await f.connect();await a.join();const oldClosed=once(a.ws,'close'),again=await f.connect();assert.equal((await oldClosed)[0],4009);await again.join();assert.equal(f.realtime.getCounts().total,1);
  const expiry=once(again.ws,'close');f.sessions.delete('sid=a');assert.equal((await expiry)[0],4001);assert.equal(f.realtime.getCounts().total,0);
});

test('oversized websocket payloads and sustained flooding are bounded',async t=>{
  const f=await fixture(t),a=await f.connect();await a.join();const tooBig=once(a.ws,'close');a.ws.send('x'.repeat(5000));assert.equal((await tooBig)[0],1009);
  const b=await f.connect('sid=b');await b.join();const flood=once(b.ws,'close');for(let i=0;i<70;i++)b.send({type:'move',x:512,y:400,direction:5});assert.equal((await flood)[0],1008);
});

test('station write failure never announces an arrival or removes the old room',async t=>{
  const f=await fixture(t),a=await f.connect(),b=await f.connect('sid=b'),c=await f.connect('sid=c');
  await a.join();await b.join();await c.join('1',2);
  const n=b.log.length,m=c.log.length;
  f.store.savePosition=()=>{throw Error('disk unavailable');};
  a.send({type:'switch-station',fromServer:1,fromScene:'coffee',server:2,requestId:'map_12345'});
  const error=await a.wait('error',p=>p.code==='station');
  assert.equal(error.requestId,'map_12345');assert.doesNotMatch(error.message,/disk/);
  a.send({type:'move',x:522,y:400,direction:1,moving:true});await b.wait('move',p=>p.x===522,{from:n});
  assert.ok(!b.log.slice(n).some(p=>p.type==='left'));
  assert.ok(!c.log.slice(m).some(p=>p.type==='joined'));
  assert.equal(f.profiles.get('1001').server,1);
});

test('城西、乐园、城东与沙漠的镜中房间独立，好友见面与落点同步',async t=>{
  const source=(await import('node:fs')).readFileSync(new URL('../public/legacy/local-scenes.js',import.meta.url),'utf8');
  const scenes=JSON.parse(source.match(/const SCENES = (.*);/)[1]);
  const f=await fixture(t,scenes);
  for(const [map,who] of [['oasis','sid=a'],['volcano','sid=b'],['3','sid=a'],['2','sid=b'],['4','sid=a']]){
    const actor=await f.connect(who),observer=await f.connect('sid=c');
    const mirror=scenes[map].mirrorPortal.target;
    await observer.join(map);
    const together=await actor.join(map);assert.equal(together.players.length,1);
    const alone=await actor.join(mirror);
    assert.equal(alone.players.length,0);
    assert.deepEqual([alone.self.x+25,alone.self.y+65],scenes[mirror].mirrorPortal.arrival);
    assert.equal(f.profiles.get(alone.self.account).scene,mirror);
    const visit=await observer.join(mirror);
    assert.equal(visit.players[0].account,alone.self.account);
    const back=await actor.join(map);
    assert.equal(back.players.length,0);assert.deepEqual([back.self.x+25,back.self.y+65],scenes[map].mirrorPortal.arrival);
    observer.ws.close();await once(observer.ws,'close');
    actor.ws.close();await once(actor.ws,'close');
  }
});

test('精灵试炼场、四宫殿、神秘山洞使用各自的私有房间，保留 XML 原坐标并同步可见落点',async t=>{
  const source=(await import('node:fs')).readFileSync(new URL('../public/legacy/local-scenes.js',import.meta.url),'utf8');
  const scenes=JSON.parse(source.match(/const SCENES = (.*);/)[1]);
  for(const [scene,originalX,originalY] of [["spriteTrial",468,475],["trialFire",530,440],["trialWater",85,456],["trialWood",664,373],["trialThunder",800,190],["trialCave",530,117]]){
    assert.deepEqual(scenes[scene].xmlArrival,[originalX,originalY]);
    const [x,y]=scenes[scene].landings.default;
    assert.ok(y>=220&&y<=459);
    const f=await fixture(t,scenes),actor=await f.connect(),other=await f.connect('sid=b');
    await actor.join('spiritRoom');await other.join('spiritRoom');
    const p=await actor.join(scene),q=await other.join(scene);
    assert.equal(q.players.length,0);assert.equal(p.players.length,0);
    assert.equal(p.self.owner,p.self.account);
    assert.deepEqual([p.self.x+25,p.self.y+65],[x,y]);
    const from=other.log.length;
    other.send({type:'join',scene,server:1,owner:p.self.account});
    await other.wait('error',v=>v.code==='visit',{from});
    const home=await actor.join('spiritRoom');
    assert.deepEqual([home.self.x+25,home.self.y+65],scene==='spriteTrial'?[306,375]:[457,422]);
  }
});

test('荣誉墙 · 同场仅同步已拥有且佩戴的勋章，摘下或不属于本人时不发送',async t=>{
  const f=await fixture(t),a=await f.connect(),b=await f.connect('sid=b');
  const p=f.profiles.get('1001');
  p.medal='50004';p.inventory={medals:['50005','50004','50000','50001','ring-all','ring-defenses','career-football','career-angel','career-racer','chef-diet','chef-wash','chef-cut','chef-grain','trial-tower-9','trial-area-14','weapon-broom','weapon-61020004','mask-tower-1','mask-area-10','mask-zhangfei','cap-space']};
  await a.join();const peer=(await b.join()).players[0];
  assert.equal(peer.medal,'50004');assert.equal(peer.inventory,undefined);assert.equal(peer.medals,undefined);
  for(const id of ['50005','50006','50000','50001','50002','ring-all','ring-attacks','ring-defenses','ring-other','career-football','career-angel','career-racer','chef-diet','chef-wash','chef-cut','chef-grain','trial-tower-9','trial-area-14','weapon-broom','weapon-61020004','mask-tower-1','mask-area-10','mask-zhangfei','cap-space','cap-other','career-chef','career-unknown','trial-tower-8','trial-area-15','weapon-61020000','weapon-61020008','mask-tower-9','mask-area-2','mask-camp','']){
    const from=b.log.length;
    p.medal=id;f.realtime.updateProfile({...p});
    const message=await b.wait('profile',()=>true,{from});
    assert.equal(message.player.medal,p.inventory.medals.includes(id)?id:undefined);
    assert.equal(message.player.inventory,undefined);assert.equal(message.player.medals,undefined);
  }
});

test('湿地足球 · 好友从大世界接受邀请，比赛按真实连接同步，不广播给旁观者',async t=>{
  const f=await fixture(t,{'7':[]});
  f.store.isSocialBlocked=()=>false;
  f.store.friendAccounts=id=>[{account:id==='1001'?'1002':'1001'}];
  const a=await f.connect(),b=await f.connect('sid=b'),c=await f.connect('sid=c');
  for(const u of [a,b,c])await u.join('7');
  const packet=(u,event,data={},num='',round=0)=>u.send({type:'soccer',channel:'wetland-1',event:'sc:'+event,data,num,round});
  const wait=(u,event,p=()=>true,opts)=>u.wait('soccer',v=>v.event==='sc:'+event&&p(v.data),opts).then(v=>v.data);
  packet(a,'watch');await wait(a,'roomList');
  packet(a,'create',{name:'别的名字',account:'1003'});
  const {num,pid}=await wait(a,'hello');
  assert.match(num,/^\d{4}$/);
  const one=await wait(a,'state');
  assert.equal(one.players[0].name,'Player A');assert.equal(one.players[0].uid,pid);
  assert.equal(one.players[0].account,undefined);
  packet(a,'friends',{},num);
  assert.deepEqual((await wait(a,'friends')).friends,[{name:'Player B',account:'1002'}]);
  packet(a,'invite',{target:'1002'},num);
  const invite=await wait(b,'invite');
  assert.equal(invite.num,num);assert.equal(invite.name,'Player A');
  packet(b,'watch');
  assert.equal((await wait(b,'roomList')).rooms[0].num,num);
  packet(b,'accept',{id:invite.id});
  const joined=await wait(b,'hello');
  assert.equal(joined.num,num);
  const pair=await wait(a,'state',r=>r.players.length===2);
  assert.deepEqual(pair.players.map(p=>p.team),['A','B']);
  packet(a,'ready',{v:true},num);await wait(b,'state',r=>r.players[0].ready);
  packet(b,'ready',{v:true},num);
  const match=await wait(b,'state',r=>r.phase==='count',{timeout:4500});
  assert.equal(match.players.length,6);assert.equal(match.bots,4);
  assert.equal(match.round,1);assert.equal(match.matchSec,180);
  await wait(a,'state',r=>r.phase==='play',{timeout:6000});
  packet(b,'input',{dx:0,dy:1,uid:pid},num,1);
  const tick=await wait(a,'tick',p=>p.p.find(x=>x[0]===joined.pid)[2]>270);
  assert.deepEqual(tick,await wait(b,'tick',p=>p.t===tick.t));
  assert.equal(tick.p.find(x=>x[0]===pid)[2],270);
  assert.equal(c.log.some(m=>m.type==='soccer'),false);
  const from=a.log.length;await b.join('coffee');
  await wait(a,'state',r=>r.players.filter(p=>p.ai).length===5,{from});
  packet(a,'drop');packet(c,'watch');
  await wait(c,'roomList',r=>!r.rooms.length);
});

test('小纸条：上线补读、异地收信与已读只推收件人的计数，不广播信件或发信人',async t=>{
  const f=await fixture(t);
  let revision=3,unreadCount=1;
  f.store.getPostalNotice=account=>({account,revision,unreadCount,other:'不应发送'});
  const a=await f.connect(),b=await f.connect('sid=b'),c=await f.connect('sid=c');
  assert.deepEqual(await b.wait('postal-unread'),{type:'postal-unread',account:'1002',revision,unreadCount});
  await a.join('coffee');await b.join('1',2);await c.join('1',2);
  const event={type:'postal-letter',accounts:['1001','1002'],actor:'1001',letter:{
    sender:{account:'1001',name:'发件人'},recipient:{account:'1002',name:'收件人'},text:'信件正文'}};
  const count=p=>p.log.filter(m=>m.type==='postal-unread').length;
  revision++;unreadCount++;
  await f.realtime.notifyPostal({...event,actor:'1003'});
  await f.realtime.notifyPostal({...event,accounts:['1001','1003']});
  await f.realtime.notifyPostal(event);
  assert.deepEqual(await b.wait('postal-unread',p=>p.revision===4),{type:'postal-unread',account:'1002',revision,unreadCount});
  assert.deepEqual([a,b,c].map(count),[1,2,1]);
  revision++;unreadCount--;
  await f.realtime.notifyPostal({...event,actor:'1002',type:'postal-read'});
  assert.equal((await b.wait('postal-unread',p=>p.revision===5)).unreadCount,1);
  assert.deepEqual([a,b,c].map(count),[1,3,1]);
  f.revoke('sid=b');await f.realtime.notifyPostal(event);assert.equal(count(b),3);
});

test('发言凭据只限接收连接的十分钟窗口，离开连接立即失效',async t=>{
  const f=await fixture(t),a=await f.connect(),b=await f.connect('sid=b');
  await a.join();await b.join();
  b.send({type:'chat',text:'显示十分钟'});
  const packet=await a.wait('chat'),get=()=>f.realtime.getReportEvidence('1001','a',packet.id);
  assert.deepEqual(get(),{id:packet.id,account:'1002',text:packet.text,scene:'coffee',server:1,at:packet.at});
  assert.equal(f.realtime.getReportEvidence('1002','b',packet.id),null);
  const old=Date.now;
  try{
    Date.now=()=>packet.at+599999;assert.ok(get());
    Date.now=()=>packet.at+600000;assert.equal(get(),null);
  }finally{Date.now=old;}
  f.revoke('sid=a');assert.equal(get(),null);
});

test('轮值板的真实房间：接班、问路、指到正确路牌与换图自动交班，未开板者不收消息',async t=>{
  const f=await fixture(t),credit=[];
  Object.assign(f.store,{readSessionValidity:cookie=>f.sessions.get(cookie),hasDutyCredit:()=>false,
    isSocialBlocked:()=>false,recordDutyCredit:(a,ctx)=>credit.push([a,ctx.scene,ctx.server,ctx.sessionId])});
  const a=await f.connect(),b=await f.connect('sid=b'),v=await f.connect('sid=c');
  for(const peer of [a,b,v])await peer.join();
  const post=(peer,op,params={})=>peer.send({type:'duty',scene:'coffee',server:1,channel:'noticeBoard12',op,...params});
  for(const peer of [a,b]){
    post(peer,'watch');assert.ok((await peer.wait('duty')).duty.open);
  }
  post(a,'serve');const offer=await b.wait('duty',p=>p.duty?.officer==='Player A');
  assert.equal(offer.account,'1002');assert.equal(offer.scene,'coffee');
  post(b,'ask',{target:'g24point',shift:offer.duty.shift});
  const q=(await a.wait('duty',p=>p.duty?.task?.name==='Player B')).duty.task;
  post(a,'point',{target:'g24point',id:q.id});
  const out=await b.wait('duty',p=>p.duty?.answer==='g24point');
  assert.equal(out.duty.task,null);assert.equal(out.duty.mine,false);
  assert.deepEqual(credit,[['1001','coffee',1,'a']]);
  const from=b.log.length;
  await a.join('coffee2');await b.wait('duty',p=>p.duty?.open,{from});
  assert.equal(v.log.some(m=>m.type==='duty'),false);
});

test('only the exact followed pet contributes its evolved look, not its id, stats or other pets',async t=>{
  const f=await fixture(t),p=f.profiles.get('1001');
  const base={id:'numbMonkey',location:'bag',instanceId:'ordinary',evolution:0};
  const changed={...base,instanceId:'evolved',evolution:1,xp:700,trait:'private'};
  Object.assign(p,{spirit:'numbMonkey',spiritInstance:base.instanceId,inventory:{spirits:[changed,base]}});
  const a=await f.connect(),b=await f.connect('sid=b');
  await a.join();
  const entry=(await b.join()).players[0];
  assert.equal(entry.spirit,'numbMonkey');assert.equal(entry.spiritStage,undefined);
  async function update(expected,look){
    const from=b.log.length;
    f.realtime.updateProfile(p);
    const row=(await b.wait('profile',msg=>msg.player.account===p.account,{from})).player;
    assert.equal(row.spiritStage,expected);assert.equal(row.spiritLook,look);
    for(const key of ['spiritInstance','evolution','inventory','xp','nameOfPet','trait'])assert.ok(!Object.hasOwn(row,key));
    assert.doesNotMatch(JSON.stringify(row),/ordinary|evolved|private/);
  }
  p.spiritInstance=changed.instanceId;await update(1);
  assert.equal((await b.join()).players[0].spiritStage,1);
  changed.appearance=2;await update(1,2);
  changed.appearance='2';await update(1);changed.appearance=2;
  changed.location='storage';await update(undefined);
  changed.location='bag';changed.evolution='1';await update(undefined);
  changed.evolution=1;p.inventory.spirits.push({...changed});await update(undefined);
  p.inventory.spirits.pop();delete p.spiritInstance;await update(undefined);
  p.spirit=null;await update(undefined);
});

test('道场擂台 · 同站道场和密道可以入场，重连仍在擂台，其他场景与跨站跳转不入场',async t=>{
 const f=await fixture(t,{meditationRoom:{},leitai:{},midao:{}});
 const a=await f.connect(),b=await f.connect('sid=b'),c=await f.connect('sid=c');
 await a.join('meditationRoom');
 await b.join('midao');
 await c.join('1');
 await a.join('leitai');await b.join('leitai');
 c.send({type:'join',scene:'leitai',server:1});
 const denied=await c.wait('error',p=>p.code==='ring');
 assert.equal(denied.resume,'midao');assert.match(denied.message,/道场/);
 assert.equal(f.profiles.get('1003').scene,'1');
 await c.join('meditationRoom');c.send({type:'join',scene:'leitai',server:2});
 await c.wait('error',p=>p.code==='ring'&&p.requested?.server===2);
 assert.equal(f.profiles.get('1003').scene,'meditationRoom');
 assert.equal(f.profiles.get('1001').scene,'leitai');
 a.ws.close();await once(a.ws,'close');
 const again=await f.connect();await again.join('leitai');
 await again.join('meditationRoom');await b.join('midao');
 assert.equal(f.profiles.get('1001').scene,'meditationRoom');
 assert.equal(f.profiles.get('1002').scene,'midao');
});
