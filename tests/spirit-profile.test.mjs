import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStore} from '../server/store.mjs';
import {hashPassword} from '../server/auth.mjs';
import {createGameServer} from '../server/index.mjs';
import {WebSocket} from 'ws';

const passwordHash=await hashPassword('unit-fixture-only');
function user(store,name='Tester'){return store.createUser({name,passwordHash});}
const errorStatus=(fn,status)=>assert.throws(fn,error=>error.status===status);

test('starter choice grants only one allowed spirit without changing wallet or equipment',()=>{
  const s=createStore({filename:':memory:'});try{
    const p=user(s);errorStatus(()=>s.chooseStarterSpirit(p.account,'mll'),400);
    assert.equal(s.getProfile(p.account).inventory.spirits.length,0);
    const result=s.chooseStarterSpirit(p.account,'seedBaby');
    assert.deepEqual(result.profile.inventory.spirits,[{id:'seedBaby',name:'木精灵',element:'wood',level:1}]);
    assert.equal(result.profile.spirit,'seedBaby');assert.equal(result.profile.coins,p.coins);assert.deepEqual(result.profile.outfit,p.outfit);
    errorStatus(()=>s.chooseStarterSpirit(p.account,'dropBaby'),409);assert.equal(s.getProfile(p.account).inventory.spirits.length,1);
  }finally{s.close();}
});
test('following and withdrawal require an owned spirit, reject forged profile inventory, and remain atomic',()=>{
  const s=createStore({filename:':memory:'});try{
    const p=user(s);errorStatus(()=>s.updateProfile(p.account,{spirit:'seedBaby'}),403);
    s.chooseStarterSpirit(p.account,'dropBaby');
    assert.equal(s.updateProfile(p.account,{spirit:null}).spirit,null);
    assert.equal(s.updateProfile(p.account,{spirit:'dropBaby'}).spirit,'dropBaby');
    errorStatus(()=>s.updateProfile(p.account,{skin:'pink',spirit:'seedBaby'}),403);
    assert.equal(s.getProfile(p.account).skin,'lightblue');assert.equal(s.getProfile(p.account).spirit,'dropBaby');
    errorStatus(()=>s.updateProfile(p.account,{inventory:{spirits:[{id:'seedBaby'}]}}),400);
    errorStatus(()=>s.updateProfile(p.account,{spirit:'../bad'}),400);
  }finally{s.close();}
});
test('owned companion and follow state survive reopening the SQLite database',()=>{
  const dir=mkdtempSync(join(tmpdir(),'box-spirit-')),filename=join(dir,'world.sqlite');
  let s=createStore({filename});try{
    const p=user(s);s.chooseStarterSpirit(p.account,'thunderMice');s.close();s=createStore({filename});
    assert.equal(s.getProfile(p.account).spirit,'thunderMice');assert.equal(s.getProfile(p.account).inventory.spirits[0].level,1);
    s.updateProfile(p.account,{spirit:null});s.close();s=createStore({filename});assert.equal(s.getProfile(p.account).spirit,null);
  }finally{s.close();rmSync(dir,{recursive:true,force:true});}
});
async function fixture(t,apiOptions={}){const game=await createGameServer({dataFile:':memory:',apiOptions:{rateLimits:false,...apiOptions}});const address=await game.listen(0);const origin='http://127.0.0.1:'+address.port;t.after(()=>game.close());
  async function request(path,body,cookie,method=body?'POST':'GET'){const r=await fetch(origin+path,{method,headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
  async function register(name){return request('/api/register',{name,password:'unit-fixture-only'});}
  return {game,origin,request,register};
}
test('starter API is authenticated, validates body, and concurrent requests cannot duplicate the claim',async t=>{
  const f=await fixture(t);assert.equal((await f.request('/api/spirits/starter',{id:'seedBaby'})).status,401);
  const a=await f.register('Starter');assert.equal(a.status,201);assert.equal((await f.request('/api/spirits/starter',{id:'seedBaby',coins:99999},a.cookie)).status,400);
  const results=await Promise.all([f.request('/api/spirits/starter',{id:'seedBaby'},a.cookie),f.request('/api/spirits/starter',{id:'dropBaby'},a.cookie)]);
  assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);const p=(await f.request('/api/session',null,a.cookie)).body.profile;
  assert.equal(p.inventory.spirits.length,1);assert.equal(p.coins,3000);
});
function connection(origin,cookie){const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{headers:{Origin:origin,Cookie:cookie}}),packets=[],waiters=[];
  ws.on('message',data=>{const p=JSON.parse(data);packets.push(p);for(const w of [...waiters])if(w.predicate(p)){waiters.splice(waiters.indexOf(w),1);clearTimeout(w.timer);w.resolve(p);}});
  function wait(predicate,{after=0}={}){const found=packets.slice(after).find(predicate);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const w={predicate,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(w),1);reject(Error('Companion packet timed out'));},3000)};waiters.push(w);});}
  return {ws,wait,packets};
}
test('realtime presence and profile packets expose only the server-owned following companion',async t=>{
  const f=await fixture(t),a=await f.register('Owner'),b=await f.register('Observer');
  await f.request('/api/spirits/starter',{id:'seedBaby'},a.cookie);
  const owner=connection(f.origin,a.cookie),observer=connection(f.origin,b.cookie);t.after(()=>{owner.ws.terminate();observer.ws.terminate();});
  await owner.wait(p=>p.type==='ready');owner.ws.send(JSON.stringify({type:'join',server:1,scene:'coffee2'}));await owner.wait(p=>p.type==='presence');
  await observer.wait(p=>p.type==='ready');observer.ws.send(JSON.stringify({type:'join',server:1,scene:'coffee2'}));
  const presence=await observer.wait(p=>p.type==='presence');assert.equal(presence.players[0].spirit,'seedBaby');assert.equal(presence.self.spirit,null);
  owner.ws.send(JSON.stringify({type:'profile',spirit:'dropBaby',inventory:{spirits:[{id:'dropBaby'}]}}));
  const packet=await observer.wait(p=>p.type==='profile');assert.equal(packet.player.spirit,'seedBaby');assert.equal(packet.player.coins,undefined);
  f.game.store.updateProfile(a.body.profile.account,{spirit:null});owner.ws.send(JSON.stringify({type:'profile'}));
  assert.equal((await observer.wait(p=>p.type==='profile'&&p.player.spirit===null)).player.spirit,null);
});
test('HTTP spirit and appearance edits reach live peers without client profile notices and keep live position',async t=>{
  const notifications=[],f=await fixture(t,{onProfile:p=>notifications.push(p)});
  const a=await f.register('Owner'),b=await f.register('Observer'),d=await f.register('NewObserver');
  const owner=connection(f.origin,a.cookie),observer=connection(f.origin,b.cookie);let newcomer;
  t.after(()=>{owner.ws.terminate();observer.ws.terminate();newcomer?.ws.terminate();});
  async function joinRoom(c){await c.wait(p=>p.type==='ready');c.ws.send(JSON.stringify({type:'join',server:1,scene:'coffee2'}));return c.wait(p=>p.type==='presence');}
  await joinRoom(owner);await joinRoom(observer);
  owner.ws.send(JSON.stringify({type:'move',x:532,y:404,direction:3,moving:true}));
  await observer.wait(p=>p.type==='move'&&p.account===a.body.profile.account);
  const expectedKeys=['account','name','skin','hat','outfit','spirit','movementSpeed','server','scene','owner','x','y','direction','moving','pose','serverTime'].sort();
  async function edit(path,body,method,expected){
    const cursors=[owner.packets.length,observer.packets.length];
    const response=await f.request(path,body,a.cookie,method);assert.equal(response.status,200);
    const packets=await Promise.all([owner,observer].map((c,i)=>c.wait(p=>p.type==='profile'&&p.player.account===a.body.profile.account,{after:cursors[i]})));
    for(const packet of packets){
      assert.deepEqual(Object.keys(packet.player).sort(),expectedKeys);assert.equal(packet.player.pose,null);assert.equal(packet.player.serverTime,packet.serverTime);assert.ok(Number.isSafeInteger(packet.serverTime)&&packet.serverTime>0&&packet.serverTime<=Date.now()+1000);
      assert.equal(packet.player.x,532);assert.equal(packet.player.y,404);assert.equal(packet.player.direction,3);
      assert.equal(packet.player.server,1);assert.equal(packet.player.scene,'coffee2');assert.equal(packet.player.moving,true);
      for(const [key,value]of Object.entries(expected))assert.deepEqual(packet.player[key],value);
    }
    return response.body.profile;
  }
  // No type:'profile' is sent: even three consecutive edits must be authoritative.
  await edit('/api/spirits/starter',{id:'seedBaby'},'POST',{spirit:'seedBaby'});
  await edit('/api/profile',{spirit:null},'PATCH',{spirit:null});
  await edit('/api/profile',{spirit:'seedBaby'},'PATCH',{spirit:'seedBaby'});
  await edit('/api/claims',{claim:'baozi'},'POST',{spirit:'seedBaby'});
  await edit('/api/appearance/color',{mode:'standard',color:'#FFC2E2'},'POST',{spirit:'seedBaby',skin:'#FFC2E2'});
  await edit('/api/profile',{name:'Changed',outfit:{hat:'baozi'}},'PATCH',{spirit:'seedBaby',name:'Changed',skin:'#FFC2E2',hat:'baozi',outfit:{hat:'baozi'}});
  const stored=await edit('/api/station',{server:2},'POST',{spirit:'seedBaby',name:'Changed',skin:'#FFC2E2',hat:'baozi'});
  assert.equal(stored.server,2);assert.equal(stored.x,512); // An older saved position must not overwrite live movement.
  assert.deepEqual(notifications.slice(0,3).map(p=>p.spirit),['seedBaby',null,'seedBaby']);
  assert.equal(notifications.at(-1).name,'Changed');assert.equal(notifications.at(-1).outfit.hat,'baozi');
  newcomer=connection(f.origin,d.cookie);const presence=await joinRoom(newcomer),visible=presence.players.find(p=>p.account===a.body.profile.account);
  assert.ok(visible);assert.equal(visible.spirit,'seedBaby');assert.equal(visible.name,'Changed');assert.equal(visible.skin,'#FFC2E2');assert.equal(visible.hat,'baozi');
  assert.equal(visible.server,1);assert.equal(visible.scene,'coffee2');assert.equal(visible.x,532);assert.equal(visible.y,404);
  assert.deepEqual(Object.keys(visible).sort(),expectedKeys);assert.equal(visible.pose,null);assert.equal(visible.serverTime,presence.serverTime);assert.ok(Number.isSafeInteger(visible.serverTime)&&visible.serverTime>0&&visible.serverTime<=Date.now()+1000);
});
