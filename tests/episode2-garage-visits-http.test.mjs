import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync,readFileSync} from 'node:fs';
import {resolve,join,dirname,basename} from 'node:path';
import {WebSocket} from 'ws';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
import {listenActivity} from './helpers/scene-activity.mjs';
import {createGameServer} from '../server/index.mjs';
import garageHarness from './helpers/garage-client-harness.cjs';

// Every account, Cookie, friendship, garage action and WS room below belongs to
// this fixture's actual createGameServer and isolated SQLite file. No running
// application service, existing account or main database is touched. SQL writes
// are limited to explicit synthetic mission/expired-timer setup, never tested
// ownership or business outcomes. HTTP/WS acceptance is not visual acceptance.
const plain=value=>JSON.parse(JSON.stringify(value));
const settle=()=>new Promise(done=>setImmediate(done));
const pause=ms=>new Promise(done=>setTimeout(done,ms));

async function fixture(t){
  const fixtureRoot=resolve('work/test-databases');mkdirSync(fixtureRoot,{recursive:true});
  const directory=mkdtempSync(join(fixtureRoot,'episode2-garage-visits-'));
  const filename=join(directory,'world.sqlite'),sockets=[];
  assert.equal(dirname(resolve(directory)),fixtureRoot);
  const challenge=fixtureChallenge();
  const game=await createGameServer({dataFile:filename,captchaVerifier:challenge,secureCookies:false,apiOptions:{rateLimits:false}});
  t.after(async()=>{
    for(const ws of sockets)ws.terminate();
    game.server.closeAllConnections();await game.close();
    const target=resolve(directory);
    assert.equal(dirname(target),fixtureRoot);
    assert.ok(basename(target).startsWith('episode2-garage-visits-'));
    rmSync(target,{recursive:true,force:true});
  });
  // Filter unsuitable ephemeral ports before the first request, never retry an action.
  await listenActivity(game.server);
  const origin='http://127.0.0.1:'+game.server.address().port;
  async function api(user,path,{method='GET',body}={}){
    const response=await fetch(origin+path,{method,headers:{
      ...(user?.cookie?{Cookie:user.cookie}:{}),
      ...(method!=='GET'?{Origin:origin,'Content-Type':'application/json'}:{})
    },body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
    return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
  }
  async function ok(user,path,options){const result=await api(user,path,options);assert.equal(result.status,path==='/api/register'?201:200,result.data.message);return result.data;}
  async function user(name){
    const password='isolated-garage-visits-only-12345';
    const signup=await api(null,'/api/register',{method:'POST',body:{name,password,confirmPassword:password,captcha:challenge.issue()}});
    assert.equal(signup.status,201,signup.data.message);assert.match(signup.cookie,/^box_session=/);
    await ok({cookie:signup.cookie},'/api/logout',{method:'POST',body:{}});
    const login=await api(null,'/api/login',{method:'POST',body:{account:signup.data.profile.account,password,captcha:challenge.issue()}});
    assert.equal(login.status,200,login.data.message);assert.match(login.cookie,/^box_session=/);
    return {account:login.data.profile.account,cookie:login.cookie,profile:login.data.profile};
  }
  const a=await user('隔离车库访客甲'),b=await user('隔离车库房主乙');
  assert.notEqual(a.account,b.account);assert.notEqual(a.cookie,b.cookie);
  function inspect(fn){const db=new DatabaseSync(filename,{timeout:5000});try{return fn(db);}finally{db.close();}}
  function saved(user){return inspect(db=>({
    profile:JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(user.account).profile),
    garage:db.prepare('SELECT data,updated_at FROM garage_state WHERE account=?').get(user.account)??null,
    claims:db.prepare('SELECT claim,claimed_at FROM claims WHERE account=? ORDER BY claim').all(user.account),
    mission:db.prepare('SELECT data,updated_at FROM mission_progress WHERE account=?').get(user.account)??null,
    missionReceipts:db.prepare('SELECT event_id,kind,created_at FROM mission_receipts WHERE account=? ORDER BY event_id').all(user.account)
  }));}
  function snapshot(){return JSON.stringify([saved(a),saved(b)]);}
  function business(user){const value=saved(user);const {revision,position,scene,server,x,y,direction,visitOwner,visitTeamId,...profile}=value.profile;return {...value,profile};}
  async function friends(){
    const sent=await ok(a,'/api/friends/request',{method:'POST',body:{target:b.account}});
    await ok(b,'/api/friends/respond',{method:'POST',body:{requestId:sent.request.id,decision:'accept'}});
  }
  async function action(user,body){return ok(user,'/api/garage/action',{method:'POST',body});}
  function activeCarPk(user){inspect(db=>{
    const missions=JSON.parse(readFileSync(new URL('../public/legacy/data/mission-catalog.json',import.meta.url),'utf8')).missions;
    const state={version:1,activeId:'1010',step:1,dialogueIndex:0,points:{},claimed:missions.filter(m=>Number(m.id)<1010).map(m=>m.id),acceptedAt:Date.now()-1000,readyAt:null,tutorial:{moved:true,changedScene:true,acknowledged:true}};
    db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at').run(user.account,JSON.stringify(state),Date.now());
  });}
  async function connect(user){
    const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:user.cookie}});sockets.push(ws);
    const log=[],waiters=[];ws.on('error',()=>{});
    ws.on('message',raw=>{const packet=JSON.parse(raw.toString());log.push(packet);for(const waiter of [...waiters])if(waiter.check(packet)){clearTimeout(waiter.timer);waiters.splice(waiters.indexOf(waiter),1);waiter.resolve(packet);}});
    function wait(type,predicate=()=>true,{from=0,timeout=3000}={}){
      const check=p=>p.type===type&&predicate(p),found=log.slice(from).find(check);if(found)return Promise.resolve(found);
      return new Promise((resolve,reject)=>{const waiter={check,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(waiter),1);reject(Error('Timed out waiting for '+type));},timeout)};waiters.push(waiter);});
    }
    await wait('ready');
    return {ws,log,wait,send:packet=>ws.send(JSON.stringify(packet)),async join(owner=user.account){
      const from=log.length;ws.send(JSON.stringify({type:'join',scene:'garage',server:1,owner}));
      return wait('presence',p=>p.self.scene==='garage'&&p.self.server===1&&p.self.owner===owner,{from});
    }};
  }
  async function rejectedSocket(cookie){
    const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:cookie}});sockets.push(ws);ws.on('error',()=>{});
    return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Expired Cookie handshake was not rejected')),3000);ws.once('open',()=>{clearTimeout(timer);reject(Error('Expired Cookie opened WS'));});ws.once('unexpected-response',(_req,res)=>{clearTimeout(timer);res.resume();resolve(res.statusCode);});});
  }
  function client(user){
    assert.equal(typeof garageHarness.createGarageHarness,'function','official garage VM factory supplied by the client integrator');
    let current=user,owner=user.account,hold=false;const requests=[];
    const e=garageHarness.createGarageHarness({profile:saved(user).profile,request(url,options={}){
      const session=current,row={url,options,account:session.account,held:hold,delivered:false};requests.push(row);
      const pending=new Promise((resolve,reject)=>{row.resolve=resolve;row.reject=reject;});
      row.ready=api(session,url,{method:options.method||'GET',body:options.body}).then(result=>{row.result=result;return result;});
      row.deliver=async()=>{
        const result=await row.ready;assert.equal(row.delivered,false);row.delivered=true;
        if(result.status>=200&&result.status<300)row.resolve(result.data);
        else row.reject(Object.assign(Error(result.data.message),{status:result.status,code:result.data.code}));
        await settle();
      };
      if(!row.held)row.delivery=row.deliver();return pending;
    }});
    e.context.BoxSocial={ownerForScene:()=>owner};
    t.after(()=>e.api.close());
    return {e,requests,hold(value=true){hold=value;},owner(value){owner=value;e.api.setOwner(value);},account(user){current=user;owner=user.account;e.adopt(saved(user).profile);e.api.setOwner(owner);},async drain(){
      for(let pass=0;pass<15;pass++){await settle();const active=requests.filter(row=>!row.held&&row.delivery);await Promise.all(active.map(row=>row.delivery));await settle();if(requests.every(row=>row.held||row.delivered))return;}throw Error('Official garage client requests did not settle');
    }};
  }
  return {a,b,game,api,ok,friends,action,inspect,saved,snapshot,business,activeCarPk,connect,rejectedSocket,client};
}

test('real friend visit and garage GET expose the host car while Cookie session/profile remain the viewer, without business writes',async t=>{
  const f=await fixture(t);await f.friends();const host=await f.action(f.b,{action:'claimStarter'});f.activeCarPk(f.a);
  const before=f.snapshot();
  const visit=await f.ok(f.a,'/api/friends/visit?scene=garage&owner='+f.b.account);
  assert.equal(visit.ownerAccount,f.b.account);assert.equal(visit.readOnly,true);
  for(let index=0;index<2;index++){
    const data=await f.ok(f.a,'/api/garage?owner='+f.b.account);
    assert.equal(data.profile.account,f.a.account);assert.equal(data.profile.name,f.a.profile.name);
    assert.deepEqual(data.garage.owner,{account:f.b.account,name:f.b.profile.name});
    assert.equal(data.readOnly,true);assert.equal(data.garage.readOnly,true);assert.equal(data.garage.canClaimStarter,false);
    assert.deepEqual(data.garage.cars,host.garage.cars);assert.equal(data.garage.selectedCarId,host.garage.selectedCarId);
  }
  assert.equal((await f.ok(f.a,'/api/session')).profile.account,f.a.account);
  const mine=await f.ok(f.a,'/api/garage');assert.equal(mine.garage.owner.account,f.a.account);assert.equal(mine.readOnly,false);assert.equal(mine.garage.readOnly,false);assert.equal(mine.garage.cars.length,0);
  assert.equal(f.snapshot(),before,'visit/catalog reads do not grant starter, reward, material, or a mission point');
  assert.equal((await f.ok(f.a,'/api/missions')).missions.active.id,'1010');
  assert.equal((await f.ok(f.a,'/api/missions')).missions.active.requirements[0].current,0);
});

test('an unclaimed host garage is genuinely empty and repeated foreign reads never materialize or award either account',async t=>{
  const f=await fixture(t);await f.friends();f.activeCarPk(f.a);const before=f.snapshot();
  assert.equal(f.saved(f.b).garage,null);assert.equal(f.saved(f.a).garage,null);
  for(let index=0;index<3;index++){
    const value=await f.ok(f.a,'/api/garage?owner='+f.b.account);
    assert.equal(value.garage.cars.length,0);assert.equal(value.garage.selectedCarId,null);assert.equal(value.garage.canClaimStarter,false);
    assert.equal(value.garage.owner.account,f.b.account);assert.equal(value.profile.account,f.a.account);
  }
  assert.equal(f.snapshot(),before);assert.equal(f.saved(f.b).garage,null);assert.equal(f.saved(f.a).garage,null);
});

test('visitor reads preserve an expired host race; ordinary POST actions still operate only on the viewer and reject forged owners',async t=>{
  const f=await fixture(t);await f.friends();const host=await f.action(f.b,{action:'claimStarter'}),id=host.garage.cars[0].instanceId;
  await f.action(f.b,{action:'startRace',instanceId:id,mode:'solo'});
  f.inspect(db=>{const value=JSON.parse(db.prepare('SELECT data FROM garage_state WHERE account=?').get(f.b.account).data);value.race.expiresAt=Date.now()-1000;db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(value),f.b.account);});
  f.activeCarPk(f.a);const before=f.snapshot(),hostBefore=f.saved(f.b);
  const foreign=await f.ok(f.a,'/api/garage?owner='+f.b.account);assert.equal(foreign.garage.race.status,'active');
  for(const body of [{action:'claimStarter',owner:f.b.account},{action:'selectCar',owner:f.b.account,instanceId:id},{action:'buySupply',kind:'wrenches',quantity:1,account:f.b.account},{action:'selectCar',instanceId:id}]){
    const result=await f.api(f.a,'/api/garage/action',{method:'POST',body});assert.ok([400,404].includes(result.status));
  }
  assert.equal(f.snapshot(),before);
  const self=await f.action(f.a,{action:'claimStarter'});assert.equal(self.profile.account,f.a.account);assert.equal(self.garage.owner.account,f.a.account);assert.equal(self.readOnly,false);assert.equal(self.garage.readOnly,false);
  assert.notEqual(self.garage.cars[0].instanceId,id);assert.deepEqual(f.saved(f.b),hostBefore);
  assert.equal(f.saved(f.a).profile.coins,JSON.parse(before)[0].profile.coins);
  assert.deepEqual(plain(f.saved(f.a).mission),JSON.parse(before)[0].mission);assert.deepEqual(f.saved(f.a).missionReceipts,[]);
});

test('actual HTTP rejects stranger, both block directions, removed friendship, invalid/duplicate/unknown owner query, and expired Cookie',async t=>{
  const f=await fixture(t);let before=f.snapshot();
  assert.equal((await f.api(f.a,'/api/garage?owner='+f.b.account)).status,403);
  assert.equal((await f.api(f.a,'/api/friends/visit?scene=garage&owner='+f.b.account)).status,403);assert.equal(f.snapshot(),before);
  await f.friends();
  for(const [blocker,target] of [[f.a,f.b],[f.b,f.a]]){
    await f.ok(blocker,'/api/friends/block',{method:'POST',body:{target:target.account}});before=f.snapshot();
    assert.equal((await f.api(f.a,'/api/garage?owner='+f.b.account)).status,403);
    assert.equal((await f.api(f.b,'/api/garage?owner='+f.a.account)).status,403);assert.equal(f.snapshot(),before);
    await f.ok(blocker,'/api/friends/unblock',{method:'POST',body:{target:target.account}});
    // Blocking intentionally removes the accepted relationship; recreate it.
    await f.friends();
  }
  before=f.snapshot();
  for(const path of ['/api/garage?owner=','/api/garage?owner=not-account','/api/garage?owner='+f.b.account+'&owner='+f.b.account,'/api/garage?owner='+f.b.account+'&account='+f.b.account,'/api/garage?coins=999','/api/garage?readOnly=false'])assert.equal((await f.api(f.a,path)).status,400,path);
  assert.equal(f.snapshot(),before);
  await f.ok(f.b,'/api/friends/remove',{method:'POST',body:{target:f.a.account}});before=f.snapshot();
  assert.equal((await f.api(f.a,'/api/garage?owner='+f.b.account)).status,403);assert.equal(f.snapshot(),before);
  await f.ok(f.a,'/api/logout',{method:'POST',body:{}});
  assert.equal((await f.api(f.a,'/api/garage?owner='+f.b.account)).status,401);
  assert.equal((await f.api(f.a,'/api/friends/visit?scene=garage&owner='+f.b.account)).status,401);
  assert.equal(await f.rejectedSocket(f.a.cookie),401);
});

test('real WS same-server garage presence is scoped by owner and join/position saves do not mutate wallets, inventories, garage or 1010',async t=>{
  const f=await fixture(t);await f.friends();await f.action(f.b,{action:'claimStarter'});f.activeCarPk(f.a);f.activeCarPk(f.b);
  const wa=await f.connect(f.a),wb=await f.connect(f.b),beforeA=f.business(f.a),beforeB=f.business(f.b);
  const joinedA=await wa.join(f.b.account);assert.equal(joinedA.self.account,f.a.account);assert.equal(joinedA.self.owner,f.b.account);
  const joinedB=await wb.join(f.b.account);assert.deepEqual(joinedB.players.map(p=>p.account),[f.a.account]);assert.equal(joinedB.self.account,f.b.account);
  const fromA=wa.log.length,other=await wb.join(f.a.account);assert.equal(other.players.length,0);assert.equal(other.self.owner,f.a.account);
  await wa.wait('left',p=>p.account===f.b.account,{from:fromA});
  const fromSeparated=wa.log.length,fromB=wb.log.length;wb.send({type:'move',x:532,y:400,direction:2,moving:false,requestId:'garage_move_save_1'});
  const saved=await wb.wait('movement-saved',p=>p.requestId==='garage_move_save_1',{from:fromB});assert.equal(saved.owner,f.a.account);assert.equal(saved.account,f.b.account);
  wb.send({type:'chat',text:'isolated room boundary'});await wb.wait('chat',p=>p.text==='isolated room boundary',{from:fromB});await pause(50);
  assert.equal(wa.log.slice(fromSeparated).some(p=>['move','chat'].includes(p.type)&&p.account===f.b.account),false);
  assert.deepEqual(f.business(f.a),beforeA);assert.deepEqual(f.business(f.b),beforeB);
  const current=f.saved(f.a).profile;assert.equal(current.scene,'garage');assert.equal(current.visitOwner,f.b.account);assert.ok(current.revision>f.a.profile.revision,'normal own position revision is explicitly permitted');
  assert.equal((await f.ok(f.a,'/api/session')).profile.account,f.a.account);
  assert.equal((await f.ok(f.a,'/api/garage?owner='+f.b.account)).garage.owner.account,f.b.account);
});

for(const boundary of ['viewer-block','host-block','remove-friend'])test('real garage visit is revoked after '+boundary+' and cannot retain room or HTTP access',async t=>{
  const f=await fixture(t);await f.friends();f.activeCarPk(f.a);const wa=await f.connect(f.a);await wa.join(f.b.account);
  const beforeA=f.business(f.a),beforeB=f.business(f.b),from=wa.log.length;
  const actor=boundary==='viewer-block'?f.a:f.b,target=actor===f.a?f.b:f.a;
  await f.ok(actor,boundary==='remove-friend'?'/api/friends/remove':'/api/friends/block',{method:'POST',body:{target:target.account}});
  const revoked=await wa.wait('visit-revoked',p=>p.owner===f.b.account,{from});assert.equal(revoked.owner,f.b.account);
  assert.equal((await f.api(f.a,'/api/garage?owner='+f.b.account)).status,403);
  assert.equal((await f.api(f.a,'/api/friends/visit?scene=garage&owner='+f.b.account)).status,403);
  let start=wa.log.length;wa.send({type:'join',server:1,scene:'garage',owner:f.b.account});await wa.wait('error',p=>p.code==='visit',{from:start});
  start=wa.log.length;wa.send({type:'move',x:520,y:400,direction:2});await wa.wait('error',p=>p.code==='join',{from:start});
  assert.deepEqual(f.business(f.a),beforeA);assert.deepEqual(f.business(f.b),beforeB);
  assert.equal(f.saved(f.a).profile.scene,'home');assert.equal(f.saved(f.a).profile.visitOwner,f.a.account);
});

test('an unaffiliated WS cannot enter a foreign garage and logout invalidates an existing authenticated socket',async t=>{
  const f=await fixture(t),wa=await f.connect(f.a);let from=wa.log.length;
  wa.send({type:'join',scene:'garage',server:1,owner:f.b.account});await wa.wait('error',p=>p.code==='visit',{from});
  await f.friends();await wa.join(f.b.account);const before=f.business(f.a);
  const closed=new Promise(resolve=>wa.ws.once('close',(code)=>resolve(code)));
  await f.ok(f.a,'/api/logout',{method:'POST',body:{}});assert.equal(await closed,4001);
  assert.equal((await f.api(f.a,'/api/garage?owner='+f.b.account)).status,401);
  assert.deepEqual(f.business(f.a),before);assert.equal(await f.rejectedSocket(f.a.cookie),401);
});

test('official garage VM reads real friend-owned cars and details as read-only without emitting action POSTs',async t=>{
  const f=await fixture(t);await f.friends();const host=await f.action(f.b,{action:'claimStarter'});f.activeCarPk(f.a);
  const visit=await f.ok(f.a,'/api/friends/visit?scene=garage&owner='+f.b.account),socket=await f.connect(f.a);
  const room=await socket.join(visit.ownerAccount);assert.equal(room.self.account,f.a.account);assert.equal(room.self.owner,f.b.account);
  // The official Social menu DOM is covered by the client integrator's suite.
  // Here its real visit result flows through an actual WS join into the formal
  // garage script; the owner context is the only DOM integration stub.
  const before=f.snapshot(),c=f.client(f.a),e=c.e;c.owner(visit.ownerAccount);e.api.openCars();await c.drain();
  assert.equal(c.requests.at(-1).url,'/api/garage?owner='+f.b.account);assert.equal(c.requests.at(-1).result.status,200);
  assert.equal(e.profile.account,f.a.account);assert.equal(e.api.state.owner.account,f.b.account);assert.equal(e.api.state.readOnly,true);
  assert.equal(e.api.state.cars[0].instanceId,host.garage.cars[0].instanceId);
  assert.ok(e.get('.garage-cars-owned'));e.get('.garage-cars-owned').click();assert.equal(e.api.mode,'carDetails');
  assert.equal(e.get('.garage-growth-title').textContent,host.garage.cars[0].name);
  for(const label of ['训练','挑战赛']){const button=e.button(label);if(button){assert.equal(button.disabled,true);button.click();}}
  await c.drain();assert.equal(c.requests.filter(row=>row.options.method==='POST').length,0);
  assert.equal(f.snapshot(),before,'real read-only details cannot grant goods/resources or advance 1010');
});

test('official garage VM rejects a delayed real foreign-owner GET after returning to its own garage',async t=>{
  const f=await fixture(t);await f.friends();await f.action(f.b,{action:'claimStarter'});const before=f.snapshot(),c=f.client(f.a),e=c.e;
  c.owner(f.b.account);c.hold();e.api.openCars();const foreign=c.requests.at(-1);await foreign.ready;
  assert.equal(foreign.result.data.garage.owner.account,f.b.account);assert.equal(foreign.result.data.profile.account,f.a.account);
  c.owner(f.a.account);c.hold(false);e.api.openCars();await c.drain();
  assert.equal(e.api.state.owner.account,f.a.account);assert.equal(e.api.state.cars.length,0);assert.equal(e.api.state.readOnly,false);
  await foreign.deliver();assert.equal(e.api.state.owner.account,f.a.account);assert.equal(e.api.state.cars.length,0);
  assert.equal(e.profile.account,f.a.account);assert.equal(e.api.state.canClaimStarter,true);assert.equal(f.snapshot(),before);
});

test('official garage VM rejects a delayed authenticated viewer reply after the session/account switches',async t=>{
  const f=await fixture(t);await f.friends();await f.action(f.b,{action:'claimStarter'});const before=f.snapshot(),c=f.client(f.a),e=c.e;
  c.owner(f.b.account);c.hold();e.api.openCars();const pending=c.requests.at(-1);await pending.ready;
  c.account(f.b);c.hold(false);e.api.openCars();await c.drain();assert.equal(e.profile.account,f.b.account);assert.equal(e.api.state.owner.account,f.b.account);assert.equal(e.api.state.readOnly,false);
  await pending.deliver();assert.equal(e.profile.account,f.b.account);assert.equal(e.api.state.owner.account,f.b.account);assert.equal(e.api.state.readOnly,false);
  assert.equal(f.snapshot(),before);assert.equal(c.requests.filter(row=>row.options.method==='POST').length,0);
});

test('an old own-garage VM training control cannot submit after owner change to a real friend garage',async t=>{
  const f=await fixture(t);await f.friends();await f.action(f.a,{action:'claimStarter'});await f.action(f.b,{action:'claimStarter'});
  const before=f.snapshot(),c=f.client(f.a),e=c.e;e.api.openCars();await c.drain();e.get('.garage-cars-owned').click();e.button('训练').click();await c.drain();
  const stale=e.button('训练');assert.ok(stale);assert.equal(stale.disabled,false);
  c.owner(f.b.account);e.api.openCars();await c.drain();stale.click();await c.drain();
  assert.equal(e.api.state.owner.account,f.b.account);assert.equal(e.api.state.readOnly,true);
  assert.equal(c.requests.filter(row=>row.options.method==='POST').length,0);assert.equal(f.snapshot(),before);
});
