import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,dirname,basename} from 'node:path';
import {WebSocket} from 'ws';
import {createGameServer} from '../server/index.mjs';

async function fixture(t){
  const directory=mkdtempSync(join(tmpdir(),'box-live-actor-')),sockets=[];
  const game=await createGameServer({dataFile:join(directory,'world.sqlite'),moderation:false,secureCookies:false,apiOptions:{rateLimits:false}});await game.listen(0,'127.0.0.1');
  const origin='http://127.0.0.1:'+game.server.address().port;
  t.after(async()=>{for(const ws of sockets)ws.terminate();await game.close();const target=resolve(directory);assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-live-actor-'));rmSync(target,{recursive:true,force:true});});
  function user(name){const profile=game.store.createUser({name,passwordHash:'scrypt$isolated-live-actor'}),session=game.store.createSession(profile.account);return {account:profile.account,cookie:'box_session='+session.token,sessionId:session.sessionId};}
  async function connect(user){
    const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:user.cookie}}),log=[],waiters=[];sockets.push(ws);ws.on('error',()=>{});
    ws.on('message',raw=>{const p=JSON.parse(raw.toString());log.push(p);for(const w of [...waiters])if(w.check(p)){waiters.splice(waiters.indexOf(w),1);clearTimeout(w.timer);w.resolve(p);}});
    function wait(type,predicate=()=>true,from=0){const check=p=>p.type===type&&predicate(p),found=log.slice(from).find(check);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const w={check,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(w),1);reject(Error('Timed out '+type));},2200)};waiters.push(w);});}
    const actor={ws,log,wait,send:p=>ws.send(JSON.stringify(p)),async join(scene='home',{server=1,owner='',teamId}={}){const from=log.length;this.send({type:'join',scene,server,...(owner?{owner}:{}),...(teamId===undefined?{}:{teamId})});return wait('presence',p=>p.self.scene===scene&&p.self.server===server,from);},async move(body){const from=log.length,requestId='live_actor_'+log.length;this.send({type:'move',x:512,y:400,direction:5,moving:false,...body,requestId});return wait('movement-saved',p=>p.requestId===requestId,from);},async sit(){const from=log.length;this.send({type:'action',kind:'sit'});return wait('action',p=>p.kind==='sit',from);}};
    await wait('ready');return actor;
  }
  return {game,user,connect};
}

test('live actor reads only the joined authenticated WS and accepted movement/pose, with exact optional session scope',async t=>{
  const x=await fixture(t),u=x.user('真实角色甲'),other=x.user('真实角色乙'),a=await x.connect(u),read=options=>x.game.realtime.getLiveActor(u.account,options);
  assert.equal(read(),null,'connected but not joined');assert.equal(x.game.realtime.getLiveActor(other.account),null);await a.join();
  const standing={server:1,scene:'home',owner:u.account,teamId:null,moving:false,pose:null};assert.deepEqual(read({sessionId:u.sessionId}),standing);assert.deepEqual(read(),standing);assert.equal(read({sessionId:other.sessionId}),null);assert.equal(read({sessionId:null}),null);
  const secondSession=x.game.store.createSession(u.account);assert.equal(read({sessionId:secondSession.sessionId}),null,'a valid other login does not own this WS');
  await a.move({account:other.account,owner:other.account,teamId:123,moving:true,pose:{kind:'sit',direction:0,startedAt:1}});assert.equal(read().moving,true);assert.equal(read().pose,null);assert.equal(read().owner,u.account);
  const sitting=await a.sit();assert.equal(read().moving,false);assert.deepEqual(read().pose,sitting.pose);const clone=read();clone.pose.direction=7;assert.equal(read().pose.direction,sitting.pose.direction,'callers cannot mutate the connection pose');
  const from=a.log.length;a.send({type:'move',x:999,y:600,direction:7,moving:true});await a.wait('error',p=>p.code==='movement',from);assert.deepEqual(read().pose,sitting.pose,'rejected movement cannot claim standing');
  await a.move({cancelPose:true});assert.deepEqual(read(),standing);await a.join('coffee2',{server:2});assert.deepEqual(read(),{server:2,scene:'coffee2',owner:'',teamId:null,moving:false,pose:null});
  const closed=once(a.ws,'close');a.ws.close();await closed;assert.equal(read(),null,'CLOSED connection is not a standing actor');
});

test('live actor reports the resolved real hall and becomes unavailable synchronously on replacement, revocation or close',async t=>{
  const x=await fixture(t),u=x.user('驻地角色'),a=await x.connect(u),team=x.game.store.teamAction(u.account,{action:'create',name:'可信角色驻地',announcement:''}).team;await a.join('tang',{server:3,owner:u.account,teamId:team.id});
  assert.deepEqual(x.game.realtime.getLiveActor(u.account,{sessionId:u.sessionId}),{server:3,scene:'tang',owner:u.account,teamId:team.id,moving:false,pose:null});
  const session=x.game.store.createSession(u.account),replacement={account:u.account,cookie:'box_session='+session.token,sessionId:session.sessionId},next=await x.connect(replacement);
  assert.equal(x.game.realtime.getLiveActor(u.account),null,'replacement is not joined');assert.equal(x.game.realtime.getLiveActor(u.account,{sessionId:u.sessionId}),null);await next.join('tang',{server:3,owner:u.account,teamId:team.id});assert.equal(x.game.realtime.getLiveActor(u.account,{sessionId:session.sessionId}).teamId,team.id);
  x.game.store.deleteSession(replacement.cookie);assert.equal(x.game.realtime.getLiveActor(u.account,{sessionId:session.sessionId}),null,'revocation is checked before another WS event');await x.game.close();assert.equal(x.game.realtime.getLiveActor(u.account),null);
});
