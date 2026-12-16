import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {WebSocket} from 'ws';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {attachRealtime} from '../server/realtime.mjs';

async function fixture(t){
  const root=resolve(import.meta.dirname,'../work/test-databases');mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'transport-permissions-')),filename=join(directory,'world.sqlite');
  let time=Date.now(),serial=7965000,realtime;
  const store=createStore({filename,now:()=>time,getLiveActor:(...args)=>realtime?.getLiveActor(...args),accountNumber:()=>String(++serial)});
  const api=createApi({store,rateLimits:false,onProfile:profile=>realtime.updateProfile(profile)});
  const server=createServer((req,res)=>api(req,res).then(ok=>{if(!ok){res.writeHead(404);res.end('{}');}}));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port,sockets=[];
  realtime=attachRealtime({server,store,origin,sceneIds:['coffee2','raceTrack','volcano'],now:()=>time});
  function user(){const p=store.createUser({name:'驾照速度隔离测试',passwordHash:'scrypt$isolated-transport-permissions'});return {account:p.account,cookie:'box_session='+store.createSession(p.account).token};}
  async function request(who,path,body,method=body===undefined?'GET':'POST'){
    const r=await fetch(origin+path,{method,headers:{...(who?{Cookie:who.cookie}:{}),...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:r.status,body:await r.json()};
  }
  function seed(who,change){assert.ok(resolve(filename).startsWith(root+sep));const db=new DatabaseSync(filename);try{const p=Object.assign(store.getProfile(who.account),change);delete p.movementSpeed;db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),who.account);}finally{db.close();}}
  function raw(who){const db=new DatabaseSync(filename);try{return db.prepare('SELECT profile FROM users WHERE account=?').get(who.account).profile;}finally{db.close();}}
  async function license(who){const start=await request(who,'/api/rewards/start',{gameId:'driving_license'});assert.equal(start.status,200);time+=15000;const claim=await request(who,'/api/rewards/claim',{ticket:start.body.ticket,score:5});assert.equal(claim.status,200);assert.ok(claim.body.profile.inventory.items.some(row=>row[1]==='drivingLicense'));return claim.body.profile;}
  async function connect(who){
    const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:who.cookie}}),log=[],waiters=[];sockets.push(ws);
    ws.on('message',raw=>{const packet=JSON.parse(String(raw));log.push(packet);for(const wait of [...waiters])if(wait.match(packet)){waiters.splice(waiters.indexOf(wait),1);clearTimeout(wait.timer);wait.resolve(packet);}});
    function wait(type,predicate=()=>true,from=0){const match=p=>p.type===type&&predicate(p),old=log.slice(from).find(match);if(old)return Promise.resolve(old);return new Promise((resolve,reject)=>{const entry={match,resolve,timer:setTimeout(()=>reject(Error('Timed out waiting for '+type)),1500)};waiters.push(entry);});}
    await wait('ready');ws.send(JSON.stringify({type:'join',scene:'coffee2',server:1}));const presence=await wait('presence');
    return {log,wait,presence,send:packet=>ws.send(JSON.stringify(packet))};
  }
  t.after(async()=>{sockets.forEach(ws=>ws.terminate());await realtime.close();await new Promise(done=>server.close(done));store.close();assert.ok(resolve(directory).startsWith(root+sep));rmSync(directory,{recursive:true,force:true});});
  return {store,user,request,seed,raw,license,connect,advance:ms=>time+=ms};
}

test('HTTP transport equip requires the actual exam reward; buying and source hats remain available',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user();
  const purchase=await x.request(a,'/api/shop/purchase',{itemId:'40034'});assert.equal(purchase.status,200);assert.equal(purchase.body.profile.inventory.transports[0][0],'40034');
  const before=x.raw(a),equip=()=>x.request(a,'/api/profile',{outfit:{hat:'40034'}},'PATCH');
  assert.equal((await equip()).body.code,'DRIVING_LICENSE_REQUIRED');assert.equal(x.raw(a),before);
  for(const body of [{movementSpeed:160},{inventory:{items:[['驾驶证','drivingLicense']]}},{outfit:{hat:'40034',movementSpeed:160}}])assert.equal((await x.request(a,'/api/profile',body,'PATCH')).status,400);
  assert.equal(x.raw(a),before);
  const start=await x.request(a,'/api/rewards/start',{gameId:'driving_license'});
  assert.equal((await x.request(a,'/api/rewards/claim',{ticket:start.body.ticket,score:5})).body.code,'ROUND_TOO_SHORT');
  x.advance(15000);const failed=await x.request(a,'/api/rewards/claim',{ticket:start.body.ticket,score:4});assert.equal(failed.status,200);assert.equal(failed.body.profile.inventory.items.length,0);assert.equal((await equip()).status,403);
  await x.license(a);const worn=await equip();assert.equal(worn.status,200);assert.equal(worn.body.profile.outfit.hat,'40034');assert.equal(worn.body.profile.movementSpeed,160);
  assert.equal((await x.request(a,'/api/profile',{outfit:{hat:'default'}},'PATCH')).body.profile.movementSpeed,100);
  await x.request(b,'/api/shop/purchase',{itemId:'10119'});const balloon=await x.request(b,'/api/profile',{outfit:{hat:'10119'}},'PATCH');assert.equal(balloon.status,200);assert.equal(balloon.body.profile.movementSpeed,100);assert.equal(balloon.body.profile.inventory.items.length,0);
});

test('legacy unlicensed canonical/alias outfits cannot restore driving, while inventory and reads stay unchanged',async t=>{
  const x=await fixture(t),a=x.user(),p=x.store.getProfile(a.account);
  p.inventory.transports=[['teacup','飞翔的茶杯',0,'Infinity'],['f6','F6直升机',0,'Infinity'],['snailcar','尼奔奔蜗牛车',0,'Infinity']];p.inventory.caps=[['airballon','七彩热气球',0,'Infinity']];
  x.seed(a,{...p,outfit:{hat:'f6'}});const raw=x.raw(a),before=x.store.getProfile(a.account),session=await x.request(a,'/api/session');
  assert.equal(session.body.profile.outfit.hat,'default');assert.equal(session.body.profile.movementSpeed,100);assert.equal(session.body.profile.revision,before.revision);assert.equal(x.raw(a),raw);assert.deepEqual(session.body.profile.inventory,p.inventory);
  const ws=await x.connect(a);assert.equal(ws.presence.self.hat,'default');assert.equal(ws.presence.self.movementSpeed,100);
  for(const hat of ['teacup','f6','snailcar'])assert.equal((await x.request(a,'/api/profile',{outfit:{hat}},'PATCH')).body.code,'DRIVING_LICENSE_REQUIRED');
  assert.equal((await x.request(a,'/api/profile',{outfit:{hat:'airballon'}},'PATCH')).status,200);
  await x.license(a);for(const [hat,speed] of [['teacup',160],['f6',150],['snailcar',100]]){const r=await x.request(a,'/api/profile',{outfit:{hat}},'PATCH');assert.equal(r.status,200);assert.equal(r.body.profile.movementSpeed,speed);assert.deepEqual(r.body.profile.inventory.transports,p.inventory.transports);}
});

test('catalog publishes source absolute car speeds and excludes the balloon hat from licensing',async t=>{
  const x=await fixture(t),r=await x.request(null,'/api/catalog'),items=r.body.items;
  for(const [id,speed] of [['snailcar',100],['40034',160],['40004',150],['40005',160],['40006',170],['40007',160],['40008',100],['40009',160],['40028',160],['40029',160]]){const item=items.find(item=>item.id===id);assert.equal(item.movementSpeed,speed);assert.equal(item.requiresDrivingLicense,true);}
  assert.equal(items.find(item=>item.id==='10119').requiresDrivingLicense,undefined);
});

test('a licensed legacy profile cannot restore or broadcast a vehicle absent from its actual inventory',async t=>{
  const x=await fixture(t),a=x.user();await x.license(a);
  for(const hat of ['40034','teacup','40004','f6','snailcar']){
    x.seed(a,{outfit:{hat},movementSpeed:9999});const before=x.raw(a),r=await x.request(a,'/api/session');
    assert.equal(r.body.profile.outfit.hat,'default');assert.equal(r.body.profile.movementSpeed,100);assert.equal(r.body.profile.inventory.transports.length,0);assert.equal(x.raw(a),before);
    assert.equal((await x.request(a,'/api/profile',{outfit:{hat}},'PATCH')).body.code,'ITEM_NOT_OWNED');
  }
  const ws=await x.connect(a);assert.equal(ws.presence.self.hat,'default');assert.equal(ws.presence.self.movementSpeed,100);
});

test('the finite movement rounding allowance becomes debt rather than free displacement per packet',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user(),fixed=Date.now();t.mock.method(Date,'now',()=>fixed);
  const mover=await x.connect(a),peer=await x.connect(b);
  mover.send({type:'move',x:592,y:400,direction:1,moving:true});await peer.wait('move',p=>p.x===592);
  mover.send({type:'move',x:594,y:400,direction:1,moving:true});await peer.wait('move',p=>p.x===594);
  const from=mover.log.length;mover.send({type:'move',x:596,y:400,direction:1,moving:true,movementSpeed:9999});
  const denial=await mover.wait('error',p=>p.code==='movement',from);assert.equal(denial.position.x,594);assert.equal(denial.position.serverTime,fixed);
  const repeated=mover.log.length;mover.send({type:'move',x:596,y:400,direction:1,moving:true});
  assert.equal((await mover.wait('error',p=>p.code==='movement',repeated)).position.x,594);
  assert.equal(peer.log.filter(p=>p.type==='move').every(p=>p.x<=594&&p.movementSpeed===100),true);
});

test('realtime publishes authorized speed to peers and rejects forged speed after dismounting',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user();await x.request(a,'/api/shop/purchase',{itemId:'40034'});await x.license(a);await x.request(a,'/api/profile',{outfit:{hat:'40034'}},'PATCH');
  const driver=await x.connect(a),peer=await x.connect(b);assert.equal(driver.presence.self.movementSpeed,160);assert.equal(peer.presence.players.find(p=>p.account===a.account).movementSpeed,160);
  driver.send({type:'move',x:582,y:400,direction:1,moving:true,movementSpeed:9999});const first=await peer.wait('move',p=>p.x===582);assert.equal(first.movementSpeed,160);
  await new Promise(done=>setTimeout(done,600));driver.send({type:'move',x:692,y:400,direction:1,moving:true,movementSpeed:9999});const second=await peer.wait('move',p=>p.x===692);assert.equal(second.movementSpeed,160);
  const from=peer.log.length;await x.request(a,'/api/profile',{outfit:{hat:'default'}},'PATCH');const profile=await peer.wait('profile',p=>p.player.hat==='default',from);assert.equal(profile.player.movementSpeed,100);
  const sent=driver.log.length;driver.send({type:'move',x:782,y:400,direction:1,moving:true,movementSpeed:9999});const denied=await driver.wait('error',p=>p.code==='movement',sent);assert.equal(denied.position.x,692);assert.equal(x.store.getProfile(a.account).outfit.hat,'default');
});

test('交通工具第二页：原编号和八向车包为同一件商品，驾照、余额与车速由服务端核定',async t=>{
  const x=await fixture(t),a=x.user();
  let coins=70000;x.seed(a,{coins});
  const catalog=(await x.request(a,'/api/catalog')).body.items.filter(row=>row.transportPage===2).sort((a,b)=>a.mallOrder-b.mallOrder);
  assert.deepEqual(catalog.map(row=>row.sourceId),['40002','40001','40000']);
  for(const [i,id,canonical,price,speed] of [[0,'40002','falalabaozi',50000,150],[1,'40001','aomamabanma',10000,120],[2,'40000','snailcar',800,100]]){
    const car=catalog[i];
    assert.equal(car.id,canonical);assert.equal(car.movementSpeed,speed);assert.equal(car.requiresDrivingLicense,true);
    const purchase=await x.request(a,'/api/shop/purchase',{itemId:id});
    assert.equal(purchase.status,200);assert.equal(purchase.body.profile.coins,coins-=price);
    assert.equal(purchase.body.profile.inventory.transports.at(-1)[0],canonical);
    const before=x.raw(a);
    assert.equal((await x.request(a,'/api/shop/purchase',{itemId:canonical})).body.code,'ALREADY_OWNED');
    const drive=()=>x.request(a,'/api/profile',{outfit:{hat:canonical}},'PATCH');
    if(!i){
      assert.equal((await drive()).body.code,'DRIVING_LICENSE_REQUIRED');assert.equal(x.raw(a),before);
      await x.license(a);
    }
    const worn=await drive();assert.equal(worn.status,200);
    assert.equal(worn.body.profile.movementSpeed,speed);
  }
});

test('真实连接：赛车场赠卡即时通知已接受好友，火焰山充电只变更本人的交通工具',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user();
  const root='/api/transport',action=root+'/action';
  const gift={action:'help',day:'2000-01-01',requestId:'track-help-request-01',friend:b.account};
  assert.equal((await x.request(null,root)).status,401);
  assert.equal((await x.request(a,root)).body.code,'CHARGE_ROOM');
  const driver=await x.connect(a),friend=await x.connect(b);
  assert.equal((await x.request(a,root+'?owner='+b.account)).status,400);
  assert.equal((await x.request(a,action,gift)).body.code,'CHARGE_ROOM');
  x.store.respondFriend(b.account,x.store.requestFriend(a.account,b.account).request.id,'accept');
  driver.send({type:'join',scene:'raceTrack',server:1});await driver.wait('presence',p=>p.self.scene==='raceTrack');
  const read=await x.request(a,root);assert.equal(read.status,200);
  const other={account:a.account,cookie:'box_session='+x.store.createSession(a.account).token};
  assert.equal((await x.request(other,root)).body.code,'CHARGE_ROOM');
  gift.day=read.body.charge.day;
  assert.equal((await x.request(a,action+'?award=1',gift)).status,400);
  assert.equal((await x.request(a,action,{...gift,amount:2})).status,400);
  const from=friend.log.length;
  const [one,two]=await Promise.all([x.request(a,action,gift),x.request(a,action,gift)]);
  assert.equal(one.status,200);assert.equal(two.status,200);
  assert.notEqual(one.body.replayed,two.body.replayed);
  assert.ok(!('recipientProfile' in one.body)&&!('recipientProfile' in two.body));
  assert.deepEqual(Object.keys(one.body.charge.friends[0]).sort(),['account','helped','name']);
  const message=await friend.wait('account-profile',p=>p.profile.inventory.items.some(row=>row[1]==='12053'),from);
  assert.deepEqual(message.profile.inventory.items,[['充电卡','12053',3]]);
  assert.equal(x.store.getProfile(a.account).inventory.items.length,0);
  assert.equal((await x.request(b,'/api/shop/purchase',{itemId:'40034'})).status,200);
  friend.send({type:'join',scene:'volcano',server:1});await friend.wait('presence',p=>p.self.scene==='volcano');
  const charge={action:'charge',day:gift.day,carId:'40034',energy:300,requestId:'real-use-request-002'};
  const use=await x.request(b,action,charge);
  assert.equal(use.status,200);assert.equal(use.body.charge.cars[0].energy,600);
  assert.equal(use.body.profile.inventory.items.length,0);
  assert.equal((await x.request(b,action,charge)).body.replayed,true);
  assert.equal(driver.log.some(m=>m.type==='account-profile'&&m.profile.account===b.account),false);
  assert.equal(friend.log.some(m=>m.type==='profile'&&(m.player.inventory||m.player.charge)),false);
});

test('行驶中正常换场触发电量耗尽：通知本人下车、速度恢复且不能重新装备空车',async t=>{
  const x=await fixture(t),a=x.user();
  await x.license(a);
  x.store.purchase(a.account,'40034');
  const p=x.store.getProfile(a.account);
  p.inventory.transports[0].push('car-power-v1:500');
  x.seed(a,{inventory:p.inventory,outfit:{hat:'40034'}});
  const driver=await x.connect(a);
  assert.equal(x.store.getProfile(a.account).movementSpeed,160);
  x.advance(601);
  driver.send({type:'join',scene:'raceTrack',server:1});
  await driver.wait('error',p=>p.code==='CAR_BATTERY_EMPTY');
  const end=await driver.wait('account-profile',p=>p.profile.outfit.hat==='default');
  assert.equal(end.profile.movementSpeed,100);
  assert.equal(end.profile.inventory.transports[0].at(-1),'car-power-v1:0');
  const use=await x.request(a,'/api/profile',{outfit:{hat:'40034'}},'PATCH');
  assert.equal(use.body.code,'CAR_BATTERY_EMPTY');
});
