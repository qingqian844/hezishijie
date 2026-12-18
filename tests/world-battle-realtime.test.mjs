import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,dirname,basename} from 'node:path';
import {createGameServer} from '../server/index.mjs';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function fixture(t){
 const directory=mkdtempSync(join(tmpdir(),'box-world-realtime-')),sockets=[],callbackWorld=[],callbackBh=[];let time=2000000000000;
 const game=await createGameServer({dataFile:join(directory,'world.sqlite'),now:()=>time,moderation:false,secureCookies:false,apiOptions:{rateLimits:false,now:()=>time,onWorldBattles:accounts=>callbackWorld.push([...accounts]),onBhcatch:accounts=>callbackBh.push([...accounts])}});await game.listen(0,'127.0.0.1');const origin='http://127.0.0.1:'+game.server.address().port;
 t.after(async()=>{sockets.forEach(s=>s.terminate());await game.close();const target=resolve(directory);assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-world-realtime-'));rmSync(target,{recursive:true,force:true});});
 async function user(name,scene='boomzone'){
  const profile=game.store.createUser({name,passwordHash:'scrypt$isolated-world-realtime'}),account=profile.account;game.store.savePosition(account,{scene,server:1,visitOwner:'',x:512,y:400,direction:5});const cookie='box_session='+game.store.createSession(account).token,ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:cookie}}),log=[],waiters=[];sockets.push(ws);ws.on('error',()=>{});ws.on('message',raw=>{const p=JSON.parse(raw.toString());log.push(p);for(const w of [...waiters])if(w.test(p)){waiters.splice(waiters.indexOf(w),1);clearTimeout(w.timer);w.resolve(p);}});
  function wait(type,predicate=()=>true,{from=0,timeout=2000}={}){const test=p=>p.type===type&&predicate(p),found=log.slice(from).find(test);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const w={test,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(w),1);reject(Error('Timed out '+type));},timeout)};waiters.push(w);});}
  await wait('ready');const actor={account,cookie,ws,log,wait,send:p=>ws.send(JSON.stringify(p)),async join(scene='boomzone',server=1){const from=log.length;this.send({type:'join',scene,server});return wait('presence',p=>p.self.scene===scene&&p.self.server===server,{from});}};await actor.join(scene);return actor;
 }
 async function request(actor,path,{body,method=body?'POST':'GET',headers={}}={}){const r=await fetch(origin+path,{method,headers:{...(actor?{Cookie:actor.cookie}:{}),...(body?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()};}
 async function action(actor,body){const r=await request(actor,'/api/world-battles/action',{body:{requestId:randomUUID(),...body}});assert.equal(r.status,200,JSON.stringify(r.data));return r.data;}
 async function battle(){const a=await user('扫雷真人甲'),b=await user('扫雷真人乙');await action(a,{action:'saolei-join',suit:'purple'});const started=await action(b,{action:'saolei-join',suit:'red'});return {a,b,started:started.worldBattles.saolei};}
 return {game,origin,user,request,action,battle,callbackWorld,callbackBh,advance:ms=>time+=ms};
}
test('a committed blast leaves the old room before the first await and stale moves, joins and disconnects cannot restore it',async t=>{
 const x=await fixture(t),{a,b,started}=await x.battle(),victim=started.holder===a.account?a:b,survivor=victim===a?b:a,oldFrom=survivor.log.length;x.advance(14000);const result=x.game.store.sweepWorldBattles();const promise=x.game.realtime.notifyWorldBattles(result.notifyAccounts);
 assert.equal(x.game.realtime.getPresence(victim.account).online,false,'synchronous pre-await old-room release');assert.equal(x.game.store.getProfile(victim.account).scene,'volcano');await promise;const handoff=await victim.wait('account-profile',p=>p.positionHandoff===true);assert.equal(handoff.profile.scene,'volcano');await survivor.wait('left',p=>p.account===victim.account,{from:oldFrom});
 let from=victim.log.length;victim.send({type:'move',x:520,y:400,direction:1,moving:false,requestId:'old_world_move_01'});assert.equal((await victim.wait('error',p=>p.code==='join',{from})).code,'join');from=victim.log.length;victim.send({type:'join',scene:'boomzone',server:1});assert.equal((await victim.wait('error',p=>p.code==='handoff',{from})).code,'handoff');assert.equal(x.game.store.getProfile(victim.account).scene,'volcano');
 const fresh=await victim.join('volcano');assert.equal(fresh.self.scene,'volcano');assert.equal(fresh.self.x,512);assert.equal(x.game.realtime.getPresence(victim.account).scene,'volcano');const closed=once(victim.ws,'close');victim.ws.terminate();await closed;await sleep(30);assert.equal(x.game.store.getProfile(victim.account).scene,'volcano');assert.equal(x.game.store.getProfile(victim.account).x,512);assert.ok(!survivor.log.some(p=>p.type==='profile'&&p.player?.inventory));
});
test('the live index timer advances an actual bubble fuse without HTTP polling and sends a private handoff',async t=>{
 const x=await fixture(t),{a,b,started}=await x.battle(),victim=started.holder===a.account?a:b,survivor=victim===a?b:a,from=survivor.log.length;x.advance(14000);await victim.wait('account-profile',p=>p.positionHandoff&&p.profile.scene==='volcano',{timeout:2500});assert.equal(x.game.store.getProfile(victim.account).scene,'volcano');await survivor.wait('world-battle-updated',p=>p.account===survivor.account,{from});assert.equal(survivor.log.slice(from).some(p=>p.type==='account-profile'&&p.profile.account===victim.account),false);assert.ok(x.callbackWorld.length>=2);
});
test('real fruit grants authoritative faster movement and expiration cannot be bypassed by a client speed field',async t=>{
 const x=await fixture(t),{a,b,started}=await x.battle();x.advance(700);if(started.holder!==b.account)await x.action(a,{action:'saolei-pass',roundId:started.id,target:b.account});x.advance(14000);const tick=x.game.store.sweepWorldBattles();await x.game.realtime.notifyWorldBattles(tick.notifyAccounts);const state=x.game.store.getWorldBattles(a.account).worldBattles.saolei,drop=state.drops[0];assert.equal(drop.fruit,'huoluoluo');await x.action(a,{action:'saolei-pick',dropId:drop.id});await x.action(a,{action:'saolei-fruit',fruit:'huoluoluo',target:a.account});assert.equal(x.game.store.getWorldBattleSpeed(a.account),1.5);const observer=await x.user('场外观察者'),presence=await observer.join();assert.equal(presence.players.find(p=>p.account===a.account).movementSpeed,150);await sleep(670);let from=observer.log.length;a.send({type:'move',x:682,y:400,direction:1,moving:false,requestId:'buff_speed_save_01'});const moved=await observer.wait('move',p=>p.account===a.account&&p.x===682,{from});assert.equal(moved.movementSpeed,150);await a.wait('movement-saved',p=>p.requestId==='buff_speed_save_01');
 x.advance(8001);const expired=x.game.store.sweepWorldBattles();await x.game.realtime.notifyWorldBattles(expired.notifyAccounts);assert.equal(x.game.store.getWorldBattleSpeed(a.account),1);from=a.log.length;a.send({type:'move',x:822,y:400,direction:1,moving:true,movementSpeed:9999,requestId:'expired_speed_01'});const denial=await a.wait('error',p=>p.code==='movement'&&p.requestId==='expired_speed_01',{from});assert.equal(denial.position.x,682);assert.equal(x.game.store.getProfile(a.account).x,682);
});
test('a bhcatch room survives same-scope private profile updates and same-room joins, then leaves on a real disconnect',async t=>{
 const x=await fixture(t),a=await x.user('捕捉真人甲','blackHole'),state=await x.request(a,'/api/bhcatch');const created=await x.request(a,'/api/bhcatch/action',{body:{action:'create',version:state.data.bhcatch.rules.version,contextToken:state.data.bhcatch.contextToken,requestId:randomUUID()}});assert.equal(created.status,200);const id=created.data.bhcatch.room.id;x.game.realtime.updateProfile(x.game.store.getProfile(a.account));await a.join('blackHole');assert.equal(x.game.store.getBhcatch(a.account).bhcatch.room.id,id);assert.ok(x.callbackBh.length);const close=once(a.ws,'close');a.ws.terminate();await close;await sleep(35);assert.equal(x.game.store.getBhcatch(a.account).bhcatch.room,null);
});
test('activity notices target only authenticated accounts and game close clears the world sweep timer',async t=>{
 const x=await fixture(t),a=await x.user('通知真人甲'),b=await x.user('通知真人乙'),c=await x.user('通知旁观者');const from=c.log.length;await x.game.realtime.notifyTeamChat([a.account,b.account]);await a.wait('team-chat-updated');await b.wait('team-chat-updated');await sleep(30);assert.equal(c.log.slice(from).some(p=>p.type==='team-chat-updated'),false);let ticks=0;const original=x.game.store.sweepWorldBattles;x.game.store.sweepWorldBattles=()=>{ticks++;return original();};await sleep(550);assert.ok(ticks>0);await x.game.close();const count=ticks;await sleep(600);assert.equal(ticks,count);assert.equal(x.game.realtime.getCounts().total,0);
});

test('雷区英雄榜只能由雷区在线玩家读取，不能提交成绩或带出他人账号及存档',async t=>{
 const x=await fixture(t),{a,b,started}=await x.battle(),victim=started.holder===a.account?a:b,w=victim===a?b:a;
 const path='/api/world-battles/heroes';
 assert.equal((await x.request(null,path)).status,401);
 assert.equal((await x.request(w,path+'?wins=9')).status,400);
 assert.equal((await x.request(w,path,{body:{wins:9}})).status,405);
 assert.deepEqual((await x.request(w,path)).data.top,[]);
 x.advance(14000);x.game.store.sweepWorldBattles();
 const {status,data}=await x.request(w,path);
 assert.equal(status,200);assert.deepEqual(data.scope,{account:w.account,scene:'boomzone',server:1});
 assert.deepEqual(data.me,{wins:1,rank:1});assert.equal(data.top.length,1);
 assert.deepEqual(Object.keys(data.top[0]).sort(),['mine','name','wins']);
 assert.equal(data.teams.purple+data.teams.red,1);
 assert.ok(!('profile' in data)&&!JSON.stringify(data).includes(victim.account));
 assert.equal((await x.request(victim,path)).status,409);
});
