import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {WebSocket} from 'ws';
import {createGameServer} from '../server/index.mjs';

// Every test has its own real HTTP server, sessions and SQLite file under the
// repository work folder. Keep the files as evidence; only close live handles.
const project=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const temporary=resolve(project,'work/native-sit-fixtures-20261007');
async function fixture(t){
  await mkdir(temporary,{recursive:true});
  const folder=await mkdtemp(resolve(temporary,'http-ws-')),publicDir=resolve(folder,'public'),dataFile=resolve(folder,'world.sqlite');
  await mkdir(resolve(publicDir,'legacy'),{recursive:true});
  await writeFile(resolve(publicDir,'legacy/local-scenes.js'),'const scenes = {"coffee2":{},"coffee":{},"home":{}};');
  const game=await createGameServer({publicDir,dataFile,apiOptions:{rateLimits:false}}),address=await game.listen(0,'127.0.0.1'),base=`http://127.0.0.1:${address.port}`,sockets=[];
  t.diagnostic(`isolated fixture: ${folder}`);
  t.after(async()=>{for(const ws of sockets)if(ws.readyState!==WebSocket.CLOSED)ws.terminate();await game.close();});
  async function api(path,{method='GET',cookie,body}={}){
    const response=await fetch(base+path,{method,headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
  }
  // Seed isolated sessions without making a public registration or invoking a real captcha service.
  async function register(name){
    const profile=game.store.createUser({name,passwordHash:'scrypt$isolated-avatar-test-only'});
    const cookie='box_session='+game.store.createSession(profile.account).token;
    const session=await api('/api/session',{cookie});
    assert.equal(session.status,200);assert.equal(session.data.profile.account,profile.account);
    return {account:profile.account,cookie,profile};
  }
  async function connect(user){
    const ws=new WebSocket(base.replace('http:','ws:')+'/ws',{origin:base,headers:{Cookie:user.cookie}}),packets=[],waiters=[];sockets.push(ws);ws.on('error',()=>{});
    ws.on('message',data=>{const packet=JSON.parse(data.toString());packets.push(packet);for(const entry of [...waiters])if(entry.check(packet)){waiters.splice(waiters.indexOf(entry),1);clearTimeout(entry.timer);entry.resolve(packet);}});
    function wait(type,predicate=()=>true,from=0){const check=p=>p.type===type&&predicate(p),found=packets.slice(from).find(check);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const entry={check,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(entry),1);reject(Error(`Timed out waiting for ${type}`));},4000)};waiters.push(entry);});}
    await wait('ready');return {ws,packets,wait,send:p=>ws.send(JSON.stringify(p)),async join(scene='coffee2',server=1,owner){const from=packets.length;ws.send(JSON.stringify({type:'join',scene,server,...(owner===undefined?{}:{owner})}));return wait('presence',p=>p.self.scene===scene&&p.self.server===server,from);},async sit(extra={}){const from=packets.length;ws.send(JSON.stringify({type:'action',kind:'sit',...extra}));return wait('action',p=>p.kind==='sit',from);}};
  }
  async function refused(){return new Promise((resolve,reject)=>{const ws=new WebSocket(base.replace('http:','ws:')+'/ws',{origin:base});sockets.push(ws);ws.on('error',()=>{});ws.on('unexpected-response',(_,response)=>{response.resume();ws.terminate();resolve(response.statusCode);});ws.on('open',()=>{ws.terminate();reject(Error('Anonymous connection accepted'));});});}
  return {game,api,register,connect,refused,dataFile};
}

test('sit uses authenticated identity and the accepted direction, stops moving and stays out of SQLite private state',async t=>{
  const f=await fixture(t),a=await f.register('坐下甲'),b=await f.register('坐下乙'),wa=await f.connect(a),wb=await f.connect(b);await wa.join();await wb.join();
  wa.send({type:'move',x:530,y:410,direction:2,moving:true});const moved=await wb.wait('move');assert.equal(moved.pose,null);
  const before=Date.now(),action=await wa.sit({requestId:'sit_test_001',account:b.account,skin:'red',x:999,y:999,direction:7,moving:true,startedAt:1,pose:{kind:'sit',direction:7,startedAt:1},body:{account:b.account}}),after=Date.now();
  assert.equal(action.account,a.account);assert.equal(action.direction,2);assert.equal(action.moving,false);assert.equal(action.requestId,'sit_test_001');
  assert.ok(action.startedAt>=before&&action.startedAt<=after);assert.equal(action.serverTime,action.startedAt);assert.deepEqual(action.pose,{kind:'sit',direction:2,startedAt:action.startedAt});
  const echo=await wb.wait('action',p=>p.kind==='sit');assert.deepEqual(echo,action);
  const snapshot=await wa.join();assert.deepEqual(snapshot.self.pose,action.pose);assert.equal(snapshot.self.x,530);assert.equal(snapshot.self.skin,a.profile.skin);assert.equal(snapshot.self.serverTime,snapshot.serverTime);
  const from=wa.packets.length;wa.send({type:'move',x:999,y:600,direction:7,moving:true});const rejected=await wa.wait('error',p=>p.code==='movement',from);assert.deepEqual(rejected.position.pose,action.pose);assert.equal(rejected.position.direction,2);assert.ok(rejected.position.serverTime>=action.startedAt);
  const profile=(await f.api('/api/session',{cookie:a.cookie})).data.profile;assert.equal('pose' in profile,false);assert.equal('startedAt' in profile,false);assert.equal(profile.coins,a.profile.coins);assert.deepEqual(profile.inventory,a.profile.inventory);
  const db=new DatabaseSync(f.dataFile,{readOnly:true});try{const saved=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(a.account).profile);assert.equal('pose' in saved,false);assert.equal('startedAt' in saved,false);assert.equal(saved.coins,a.profile.coins);assert.deepEqual(saved.inventory,a.profile.inventory);}finally{db.close();}
});

test('stationary heartbeats, same-room joins, chat, emoji and real profile commits keep the original pose time',async t=>{
  const f=await fixture(t),a=await f.register('保姿甲'),b=await f.register('保姿乙'),wa=await f.connect(a),wb=await f.connect(b);await wa.join();await wb.join();const action=await wa.sit();
  let from=wb.packets.length;wa.send({type:'move',x:512,y:400,direction:5,moving:false});assert.deepEqual((await wb.wait('move',()=>true,from)).pose,action.pose);
  assert.deepEqual((await wa.join()).self.pose,action.pose);
  from=wb.packets.length;wa.send({type:'chat',text:'仍然坐着'});await wb.wait('chat',()=>true,from);wa.send({type:'action',kind:'emoji',value:3});assert.deepEqual((await wb.wait('action',p=>p.kind==='emoji',from)).pose,action.pose);
  from=wb.packets.length;const edited=await f.api('/api/profile',{method:'PATCH',cookie:a.cookie,body:{name:'保姿改名'}});assert.equal(edited.status,200);const profile=await wb.wait('profile',p=>p.player.account===a.account,from);assert.equal(profile.player.name,'保姿改名');assert.deepEqual(profile.player.pose,action.pose);assert.equal(profile.player.serverTime,profile.serverTime);
  const c=await f.register('后来玩家'),wc=await f.connect(c),late=await wc.join(),player=late.players.find(p=>p.account===a.account);assert.deepEqual(player.pose,action.pose);assert.ok(late.serverTime>action.startedAt);assert.equal(player.serverTime,late.serverTime);
});

test('turning, real movement and replacement actions broadcast an explicit pose reset',async t=>{
  const f=await fixture(t),a=await f.register('移动甲'),b=await f.register('移动乙'),wa=await f.connect(a),wb=await f.connect(b);await wa.join();await wb.join();await wa.sit();
  let from=wb.packets.length;wa.send({type:'move',x:512,y:400,direction:3,moving:false});assert.equal((await wb.wait('move',()=>true,from)).pose,null);
  await wa.sit();from=wb.packets.length;wa.send({type:'move',x:515,y:400,direction:3,moving:false});assert.equal((await wb.wait('move',()=>true,from)).pose,null);
  await wa.sit();from=wb.packets.length;wa.send({type:'move',x:515,y:400,direction:3,moving:true});assert.equal((await wb.wait('move',()=>true,from)).pose,null);
  assert.equal((await wa.join()).self.pose,null);
});

test('an explicit same-position stop clears only the authenticated connection pose while ordinary heartbeats keep it',async t=>{
  const f=await fixture(t),a=await f.register('停姿甲'),b=await f.register('停姿乙'),wa=await f.connect(a),wb=await f.connect(b);await wa.join();await wb.join();const action=await wa.sit();
  let from=wb.packets.length;wa.send({type:'move',x:512,y:400,direction:5,moving:false,cancelPose:'true'});assert.deepEqual((await wb.wait('move',()=>true,from)).pose,action.pose);
  from=wb.packets.length;wa.send({type:'move',account:b.account,x:512,y:400,direction:5,moving:false,cancelPose:true});const cleared=await wb.wait('move',()=>true,from);assert.equal(cleared.account,a.account);assert.equal(cleared.pose,null);assert.equal((await wa.join()).self.pose,null);
});

for(const kind of ['greet','dance'])test(`${kind} replaces sit without leaving a pose for later profile redraw`,async t=>{
  const f=await fixture(t),a=await f.register('换动作甲'),b=await f.register('换动作乙'),wa=await f.connect(a),wb=await f.connect(b);await wa.join();await wb.join();await wa.sit();
  const from=wb.packets.length;wa.send({type:'action',kind});const action=await wb.wait('action',p=>p.kind===kind,from);assert.equal(action.pose,null);wa.send({type:'profile'});assert.equal((await wb.wait('profile',p=>p.player.account===a.account,from)).player.pose,null);
});

test('changing room, disconnecting and HTTP logout clear temporary pose; other stations never receive it',async t=>{
  const f=await fixture(t),a=await f.register('离场甲'),b=await f.register('离场乙'),wa=await f.connect(a),wb=await f.connect(b);await wa.join();await wb.join('coffee2',2);await wa.sit();assert.equal(wb.packets.some(p=>p.type==='action'&&p.kind==='sit'),false);
  assert.equal((await wa.join('coffee')).self.pose,null);await wa.sit();const closed=once(wa.ws,'close');wa.ws.close();await closed;
  const again=await f.connect(a);assert.equal((await again.join('coffee')).self.pose,null);await again.sit();const revoked=once(again.ws,'close');assert.equal((await f.api('/api/logout',{method:'POST',cookie:a.cookie,body:{}})).status,200);assert.equal((await revoked)[0],4001);assert.equal(await f.refused(),401);
});

test('removing a friend revokes the visit and a new authorized room cannot retain the previous sit',async t=>{
  const f=await fixture(t),a=await f.register('坐下访客'),b=await f.register('小家主人');
  const request=await f.api('/api/friends/request',{method:'POST',cookie:a.cookie,body:{target:b.account}});assert.equal(request.status,200);assert.equal((await f.api('/api/friends/respond',{method:'POST',cookie:b.cookie,body:{requestId:request.data.request.id,decision:'accept'}})).status,200);
  const wa=await f.connect(a),wb=await f.connect(b);await wb.join('home');await wa.join('home',1,b.account);await wa.sit();
  const from=wa.packets.length;assert.equal((await f.api('/api/friends/remove',{method:'POST',cookie:b.cookie,body:{target:a.account}})).status,200);await wa.wait('visit-revoked',()=>true,from);await wb.wait('left',p=>p.account===a.account);assert.equal(f.game.realtime.getPresence(a.account).online,false);
  const own=await wa.join('home',1,a.account);assert.equal(own.self.pose,null);assert.equal(own.self.owner,a.account);
});

test('invalid sit correlation and emoji values cannot install a pose',async t=>{
  const f=await fixture(t),a=await f.register('校验玩家'),wa=await f.connect(a);await wa.join();
  let from=wa.packets.length;wa.send({type:'action',kind:'sit',requestId:'x'});assert.equal((await wa.wait('error',p=>p.code==='action',from)).code,'action');
  from=wa.packets.length;wa.send({type:'action',kind:'emoji',value:'sit',pose:{kind:'sit',direction:5,startedAt:1}});await wa.wait('error',p=>p.code==='action',from);assert.equal((await wa.join()).self.pose,null);
});
