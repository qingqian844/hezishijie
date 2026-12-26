import test from 'node:test';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,resolve,basename} from 'node:path';
import {createGameServer} from '../server/index.mjs';
import {hashToken,readSessionToken} from '../server/auth.mjs';
import {defaultMissionAvatar} from '../server/yinwei-mission-catalog.mjs';
import {YINWEI_DUEL_RULES as DUEL_RULES} from '../server/yinwei-duels-catalog.mjs';

// Actual HTTP API + actual authenticated WS rooms + actual SQLite hook.
// No route interception, synthetic presence registry or replacement receipt hook.
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fixture(t,now=Date.now){
 const challenge=fixtureChallenge();
 const folder=mkdtempSync(join(tmpdir(),'box-yinwei-integration-')),dataFile=join(folder,'world.sqlite'),game=await createGameServer({captchaVerifier:challenge,dataFile,now});
 const address=await game.listen(0,'127.0.0.1'),origin='http://127.0.0.1:'+address.port,sockets=[];
 let nonce=0;const id=()=>`integration-duel-${++nonce}`;
 async function api(path,{method='GET',cookie,body,originHeader=origin,headers={}}={}){
  const response=await fetch(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(method!=='GET'&&originHeader!==null?{Origin:originHeader}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
  return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0],retryAfter:response.headers.get('retry-after')};
 }
 async function register(name){
  const password='actual-ws-integration-12345',signup=await api('/api/register',{method:'POST',body:{name,password,confirmPassword:password,captcha:challenge.issue()}});assert.equal(signup.status,201);
  await api('/api/logout',{method:'POST',cookie:signup.cookie,body:{}});const login=await api('/api/login',{method:'POST',body:{account:signup.data.profile.account,password,captcha:challenge.issue()}});assert.equal(login.status,200);assert.notEqual(login.cookie,signup.cookie);
  return {account:login.data.profile.account,cookie:login.cookie};
 }
 async function connect(user){
  const socket=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:user.cookie}});sockets.push(socket);
  const packets=[],waiters=[];socket.on('error',()=>{});socket.on('message',raw=>{const packet=JSON.parse(raw.toString());packets.push(packet);for(const w of [...waiters])if(w.test(packet)){waiters.splice(waiters.indexOf(w),1);clearTimeout(w.timer);w.resolve(packet);}});
  function wait(type,predicate=()=>true,from=0){const check=p=>p.type===type&&predicate(p),found=packets.slice(from).find(check);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const w={test:check,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(w),1);reject(new Error('WS timeout '+type));},4000)};waiters.push(w);});}
  await wait('ready');const channel={socket,packets,wait,async join(scene='meditationRoom',server=1){const from=packets.length;socket.send(JSON.stringify({type:'join',scene,server}));return wait('presence',p=>p.self.scene===scene&&p.self.server===server,from);}};user.channel=channel;return channel;
 }
 async function friends(a,b){const request=await api('/api/friends/request',{method:'POST',cookie:a.cookie,body:{target:b.account}});assert.equal(request.status,200);const accepted=await api('/api/friends/respond',{method:'POST',cookie:b.cookie,body:{requestId:request.data.request.id,decision:'accept'}});assert.equal(accepted.status,200);}
 const read=user=>api('/api/yinwei/duels',{cookie:user.cookie});
 const action=(user,body)=>api('/api/yinwei/duels/action',{method:'POST',cookie:user.cookie,body:{requestId:id(),...body}});
 async function pair({third=false,mission=false}={}){
  const a=await register('真实挑战甲'),b=await register('真实挑战乙'),c=third?await register('真实旁观者'):null;
  await connect(a);await connect(b);if(c)await connect(c);await friends(a,b);
  if(mission)await Promise.all([missionTwo(a),missionTwo(b)]);else await Promise.all([a.channel.join(),b.channel.join()]);if(c)await c.channel.join();return {a,b,c};
 }
 async function missionTwo(user){
  await user.channel.join('midao');assert.equal(game.realtime.getPresence(user.account).authenticated,true);
  let result=await api('/api/yinwei/missions/action',{method:'POST',cookie:user.cookie,body:{action:'guard',missionId:1}});assert.equal(result.status,200);
  result=await api('/api/yinwei/missions/action',{method:'POST',cookie:user.cookie,body:{action:'startBattle',missionId:1,weapon:'bamboo',requestId:id()}});assert.equal(result.status,200);
  while(result.data.yinweiMissions.battle.status==='active'){
   const battle=result.data.yinweiMissions.battle;if(battle.turn)await pause(410);
   result=await api('/api/yinwei/missions/action',{method:'POST',cookie:user.cookie,body:{action:'turn',battleId:battle.battleId,turn:battle.turn,move:'attack',requestId:id()}});assert.equal(result.status,200);
  }
  result=await api('/api/yinwei/missions/action',{method:'POST',cookie:user.cookie,body:{action:'complete',missionId:1}});assert.equal(result.status,200);assert.equal(result.data.yinweiMissions.activeId,2);
  result=await api('/api/yinwei/missions/action',{method:'POST',cookie:user.cookie,body:{action:'guard',missionId:2}});assert.equal(result.status,200);assert.equal(result.data.yinweiMissions.ready,false);assert.ok(Number.isSafeInteger(result.data.yinweiMissions.progress.guardAt));
  await user.channel.join('meditationRoom');
 }
 async function invite(a,b){const result=await action(a,{action:'invite',target:b.account});assert.equal(result.status,200);return result.data.duel;}
 async function start(a,b){const invited=await invite(a,b),accepted=await action(b,{action:'accept',duelId:invited.id});assert.equal(accepted.status,200);let state=accepted.data.duel;
  while(state.phase==='countdown'){await pause(Math.max(20,Math.min(150,state.startsAt-Date.now()+20)));state=(await read(a)).data.yinweiDuels.current;}
  assert.equal(state.phase,'fighting');return state;
 }
 function inspect(fn){const db=new DatabaseSync(dataFile,{timeout:5000});try{return fn(db);}finally{db.close();}}
 function row(duelId){return inspect(db=>db.prepare('SELECT * FROM yinwei_duels WHERE id=?').get(duelId));}
 function counts(){return inspect(db=>({duels:db.prepare('SELECT COUNT(*) AS n FROM yinwei_duels').get().n,receipts:db.prepare('SELECT COUNT(*) AS n FROM yinwei_duel_completions').get().n,missionReceipts:db.prepare('SELECT COUNT(*) AS n FROM yinwei_mission_duel_receipts').get().n,locks:db.prepare('SELECT COUNT(*) AS n FROM yinwei_duel_locks').get().n}));}
 let closing;
 async function shutdown(){
  for(const socket of sockets)socket.terminate();
  game.server.closeAllConnections();
  await game.close();
  const target=resolve(folder);
  assert.equal(dirname(target),resolve(tmpdir()));
  assert.ok(basename(target).startsWith('box-yinwei-integration-'));
  rmSync(target,{recursive:true,force:true});
 }
 const close=()=>closing??=shutdown();
 t.after(close);
 return {[Symbol.asyncDispose]:close,game,api,id,register,connect,friends,pair,missionTwo,read,action,invite,start,inspect,row,counts};
}
const economic=profile=>({coins:profile.coins,bankCoins:profile.bankCoins,inventory:profile.inventory});

test('authenticated ordinary yinwei save displays each real owner avatar throughout natural PvP without save stats',async t=>{
 const x=await fixture(t),{a,b}=await x.pair(),own={...defaultMissionAvatar(),hair:27,eye:10,mouth:9,blush:2,deco:7,boxColor:'#A1B2C3'},peer={...defaultMissionAvatar(),hair:4,eye:3,skinColor:'#C0FFEE'},mission={...defaultMissionAvatar(),eye:1,boxColor:'#123456'};
 const beforeA=economic(x.game.store.getProfile(a.account)),beforeB=economic(x.game.store.getProfile(b.account));
 assert.equal((await x.api('/api/yinwei/missions/action',{method:'POST',cookie:a.cookie,body:{action:'appearance',avatar:mission}})).status,200);
 const savedA={avatar:own,hp:99999,hpMax:99999,strength:99999,agility:99999,level:99,wins:999,damage:999,score:999,reward:999,combatStats:{attack:999},loadout:{weapon:{atk:999}},remoteAvatar:peer},savedB={avatar:peer,hp:1,damage:0};
 assert.equal((await x.api('/api/saves/yinwei',{method:'PUT',body:{data:savedA}})).status,401);
 assert.equal((await x.api('/api/saves/yinwei',{method:'PUT',cookie:a.cookie,body:{data:savedA,account:b.account}})).status,400);
 assert.equal((await x.api('/api/saves/yinwei',{method:'PUT',cookie:a.cookie,body:{data:savedA}})).status,200);assert.equal((await x.api('/api/saves/yinwei',{method:'PUT',cookie:b.cookie,body:{data:savedB}})).status,200);
 assert.deepEqual((await x.api('/api/saves/yinwei',{cookie:a.cookie})).data.data,savedA);assert.deepEqual((await x.api('/api/saves/yinwei',{cookie:b.cookie})).data.data,savedB);
 assert.deepEqual((await x.read(b)).data.yinweiDuels.opponents.find(p=>p.account===a.account).avatar,{...own,boxColor:'#a1b2c3'});assert.deepEqual((await x.read(a)).data.yinweiDuels.opponents[0].avatar,{...peer,skinColor:'#c0ffee'});
 const state=await x.start(a,b),duelId=state.id;assert.deepEqual(state.fighters[0].avatar,{...own,boxColor:'#a1b2c3'});assert.deepEqual(state.fighters[1].avatar,{...peer,skinColor:'#c0ffee'});assert.ok(state.fighters.every(f=>f.hp===DUEL_RULES.maxHp&&f.maxHp===DUEL_RULES.maxHp));assert.equal(state.fighters[0].combatStats,undefined);assert.equal(state.fighters[0].loadout,undefined);
 let sequenceA=0,sequenceB=0,done;
 for(let i=0;i<100;i++){
  const results=await Promise.all([x.action(a,{action:'input',duelId,sequence:++sequenceA,input:{horizontal:1,jump:false,attack:i>=17,skill:null}}),x.action(b,{action:'input',duelId,sequence:++sequenceB,input:{horizontal:-1,jump:false,attack:false,skill:null}})]);for(const r of results)assert.ok(r.status===200||(r.status===409&&r.data.code==='DUEL_FINISHED'));
  await pause(100);const result=await x.read(a);if(!result.data.yinweiDuels.current){done=result.data.yinweiDuels.history.find(d=>d.id===duelId);break;}
 }
 assert.equal(done?.status,'completed');assert.equal(done.winner,a.account);assert.equal(done.reward,null);assert.equal(done.fighters[1].hp,0);assert.deepEqual(done.fighters[0].avatar,{...own,boxColor:'#a1b2c3'});assert.deepEqual(done.fighters[1].avatar,{...peer,skinColor:'#c0ffee'});
 assert.ok(done.events.filter(e=>e.type==='attack'&&e.hit).every(e=>e.damage===DUEL_RULES.attackDamage));assert.equal(x.counts().receipts,2);assert.deepEqual(economic(x.game.store.getProfile(a.account)),beforeA);assert.deepEqual(economic(x.game.store.getProfile(b.account)),beforeB);
});

test('actual saved appearance ignores invalid visual fields and unknown stats with mission/default fallback',async t=>{
 const x=await fixture(t),{a,b}=await x.pair(),fallback={...defaultMissionAvatar(),eye:2,boxColor:'#123456'},malicious={hair:29,brow:-1,eye:'5',mouth:3.5,blush:null,deco:99,hairColor:['#abcdef'],skinColor:{value:'#abcdef'},boxColor:'url(javascript:bad)',blushColor:'#AABBCC',hp:999,winner:b.account,remoteAvatar:{eye:5},unexpected:'x'};
 assert.equal((await x.api('/api/yinwei/missions/action',{method:'POST',cookie:a.cookie,body:{action:'appearance',avatar:fallback}})).status,200);
 assert.equal((await x.api('/api/saves/yinwei',{method:'PUT',cookie:a.cookie,body:{data:{avatar:malicious,damage:999,reward:999}}})).status,200);
 let avatar=(await x.read(b)).data.yinweiDuels.opponents[0].avatar;assert.deepEqual(avatar,{...fallback,blushColor:'#aabbcc'});assert.deepEqual(Object.keys(avatar).sort(),Object.keys(defaultMissionAvatar()).sort());
 for(const color of ['#abcdef\n','#ff000000']){assert.equal((await x.api('/api/saves/yinwei',{method:'PUT',cookie:a.cookie,body:{data:{avatar:{boxColor:color}}}})).status,200);assert.equal((await x.read(b)).data.yinweiDuels.opponents[0].avatar.boxColor,fallback.boxColor);}
 assert.equal((await x.api('/api/saves/yinwei',{method:'PUT',cookie:b.cookie,body:{data:{avatar:{boxColor:['#123456'],eye:-1}}}})).status,200);assert.deepEqual((await x.read(a)).data.yinweiDuels.opponents[0].avatar,defaultMissionAvatar());
 for(const value of [null,42,[],{}, {avatar:[]},{avatar:null}]){assert.equal((await x.api('/api/saves/yinwei',{method:'PUT',cookie:a.cookie,body:{data:value}})).status,200);assert.deepEqual((await x.read(b)).data.yinweiDuels.opponents[0].avatar,fallback);}
 assert.equal((await x.api('/api/saves/yinwei',{method:'PUT',cookie:a.cookie,body:{data:{avatar:{account:b.account}}}})).status,400);assert.equal(x.counts().receipts,0);
});

test('actual API validates methods, strict query/fields/Origin and authentic room presence; WS hints stay private',async t=>{
 const x=await fixture(t),{a,b,c}=await x.pair({third:true});
 assert.equal((await x.api('/api/yinwei/duels/catalog')).status,200);assert.equal((await x.api('/api/yinwei/duels')).status,401);
 for(const path of ['/api/yinwei/duels?account='+b.account,'/api/yinwei/duels?duelId=abcdefgh','/api/yinwei/duels/catalog?owner='+b.account])assert.equal((await x.api(path,{cookie:a.cookie})).status,400,path);
 assert.equal((await x.api('/api/yinwei/duels',{method:'DELETE',cookie:a.cookie,body:{}})).status,405);
 for(const originHeader of ['https://foreign.invalid',null])assert.equal((await x.api('/api/yinwei/duels/action',{method:'POST',cookie:a.cookie,originHeader,body:{action:'invite',target:b.account,requestId:x.id()}})).status,403);
 for(const extra of [{account:b.account},{actor:b.account},{online:true},{server:1},{scene:'meditationRoom'},{winner:a.account},{damage:99},{score:99},{reward:99},{complete:true},{state:{}},{remoteAvatar:{}}])assert.equal((await x.action(a,{action:'invite',target:b.account,...extra})).status,400);
 assert.deepEqual(x.game.realtime.getPresence(a.account),{online:true,authenticated:true,server:1,scene:'meditationRoom',owner:''});
 const fromA=a.channel.packets.length,fromB=b.channel.packets.length,fromC=c.channel.packets.length,invited=await x.invite(a,b);
 await Promise.all([a.channel.wait('yinwei-duel-updated',p=>p.account===a.account,fromA),b.channel.wait('yinwei-duel-updated',p=>p.account===b.account,fromB)]);await pause(80);assert.equal(c.channel.packets.slice(fromC).some(p=>p.type==='yinwei-duel-updated'),false);
 const other=await x.read(c);assert.equal(other.data.yinweiDuels.current,null);assert.equal(other.data.yinweiDuels.history.length,0);assert.equal((await x.action(c,{action:'accept',duelId:invited.id})).status,404);
 assert.equal((await x.action(a,{action:'accept',duelId:invited.id})).status,403);assert.equal((await x.action(b,{action:'cancel',duelId:invited.id})).status,403);
 assert.equal((await x.action(b,{action:'reject',duelId:invited.id})).status,200);assert.equal(x.counts().receipts,0);
});

test('real two-Cookie WS dojo needs two natural KOs and credits guarded mission2 for winner and loser once per duel',async t=>{
 const x=await fixture(t),{a,b,c}=await x.pair({third:true,mission:true}),beforeA=economic(x.game.store.getProfile(a.account)),beforeB=economic(x.game.store.getProfile(b.account));
 for(let challenge=0;challenge<2;challenge++){
  const state=await x.start(a,b),duelId=state.id;let sequenceA=0,sequenceB=0,done;const hints=[a,b,c].map(user=>user.channel.packets.length);
  for(let i=0;i<100;i++){
   const results=await Promise.all([x.action(a,{action:'input',duelId,sequence:++sequenceA,input:{horizontal:1,jump:false,attack:i>=17,skill:null}}),x.action(b,{action:'input',duelId,sequence:++sequenceB,input:{horizontal:-1,jump:false,attack:false,skill:null}})]);
   for(const result of results)assert.ok(result.status===200||(result.status===409&&result.data.code==='DUEL_FINISHED'),JSON.stringify(result));
   await pause(100);const read=await x.read(a);assert.equal(read.status,200);if(!read.data.yinweiDuels.current){done=read.data.yinweiDuels.history.find(d=>d.id===duelId);break;}
   if(i===2)for(let j=0;j<3;j++)assert.equal([a,b,c][j].channel.packets.slice(hints[j]).some(p=>p.type==='yinwei-duel-updated'),false,'ordinary input must not push WS hints');
  }
  assert.equal(done?.status,'completed');assert.equal(done.missionEligible,true);assert.equal(done.winner,a.account);assert.equal(done.receipt.outcome,'won');assert.equal(done.reward,null);
  const loser=await x.read(b);assert.equal(loser.data.yinweiDuels.history[0].receipt.outcome,'lost');assert.notEqual(loser.data.yinweiDuels.history[0].receipt.id,done.receipt.id);
  assert.equal(c.channel.packets.slice(hints[2]).some(p=>p.type==='yinwei-duel-updated'),false);assert.equal((await x.read(c)).data.yinweiDuels.history.length,0);
  const after=x.counts();assert.equal(after.receipts,(challenge+1)*2);assert.equal(after.missionReceipts,(challenge+1)*2);assert.equal(after.locks,0);
  for(const user of [a,b]){const mission=await x.api('/api/yinwei/missions',{cookie:user.cookie});assert.equal(mission.data.yinweiMissions.activeId,2);assert.equal(mission.data.yinweiMissions.progress.friendChallenges,challenge+1);assert.equal(mission.data.yinweiMissions.ready,challenge===1);
   if(challenge===0){const early=await x.api('/api/yinwei/missions/action',{method:'POST',cookie:user.cookie,body:{action:'complete',missionId:2}});assert.equal(early.status,409);assert.equal(early.data.code,'YINWEI_NOT_READY');}
  }
 }
 for(const user of [a,b]){const completed=await x.api('/api/yinwei/missions/action',{method:'POST',cookie:user.cookie,body:{action:'complete',missionId:2}});assert.equal(completed.status,200);assert.equal(completed.data.yinweiMissions.activeId,3);assert.equal((await x.api('/api/yinwei/missions/action',{method:'POST',cookie:user.cookie,body:{action:'complete',missionId:2}})).data.replayed,true);}
 x.game.store.sweepYinweiDuels();assert.equal(x.counts().missionReceipts,4);assert.deepEqual(economic(x.game.store.getProfile(a.account)),beforeA);assert.deepEqual(economic(x.game.store.getProfile(b.account)),beforeB);
});

test('actual WS departure, friend removal, either-direction block and logout immediately terminate with zero receipts',async t=>{
 for(const mode of ['scene','remove','block-a','block-b','logout']){
  await using x=await fixture(t);
  const {a,b}=await x.pair(),invited=await x.invite(a,b);assert.equal((await x.action(b,{action:'accept',duelId:invited.id})).status,200);
  if(mode==='scene')await b.channel.join('midao');
  if(mode==='remove')assert.equal((await x.api('/api/friends/remove',{method:'POST',cookie:a.cookie,body:{target:b.account}})).status,200);
  if(mode==='block-a')assert.equal((await x.api('/api/friends/block',{method:'POST',cookie:a.cookie,body:{target:b.account}})).status,200);
  if(mode==='block-b')assert.equal((await x.api('/api/friends/block',{method:'POST',cookie:b.cookie,body:{target:a.account}})).status,200);
  if(mode==='logout')assert.equal((await x.api('/api/logout',{method:'POST',cookie:b.cookie,body:{}})).status,200);
  await pause(30);const ended=x.row(invited.id);assert.ok(['cancelled','disconnected'].includes(ended.status),mode+': expected immediate authoritative termination before GET');assert.equal(x.counts().receipts,0);assert.equal(x.counts().missionReceipts,0);assert.equal(x.counts().locks,0);
  if(mode==='logout')assert.equal(x.game.realtime.getPresence(b.account).authenticated,false);
 }
});

test('actual getPresence synchronously rejects an expired WS session before its 2s sweeper',async t=>{
 const x=await fixture(t),{a,b}=await x.pair(),invited=await x.invite(a,b);assert.equal(x.game.realtime.getPresence(b.account).authenticated,true);
 const digest=hashToken(readSessionToken(b.cookie));x.inspect(db=>db.prepare('UPDATE sessions SET expires_at=? WHERE token_hash=?').run(Date.now()-1,digest));
 assert.equal(x.game.realtime.getPresence(b.account).online,false);assert.equal(x.game.realtime.getPresence(b.account).authenticated,false);
 assert.equal((await x.action(b,{action:'accept',duelId:invited.id})).status,401);const state=await x.read(a);assert.equal(state.data.yinweiDuels.current,null);assert.equal(state.data.yinweiDuels.history[0].status,'disconnected');assert.equal(x.counts().receipts,0);
});

test('actual default API allows >300 valid same-IP inputs but retains finite account, control and IP budgets',async t=>{
 // Keep the 60-second budget deterministic even on a saturated build host.
 // Registration and countdown still use the normal wall clock.
 let frozen=null;
 const x=await fixture(t,()=>frozen??Date.now()),{a,b}=await x.pair(),state=await x.start(a,b),duelId=state.id;let sequenceA=0,sequenceB=0;
 frozen=Date.now();
 for(let i=0;i<160;i++){const results=await Promise.all([x.action(a,{action:'input',duelId,sequence:++sequenceA,input:{horizontal:0,jump:false,attack:false,skill:null}}),x.action(b,{action:'input',duelId,sequence:++sequenceB,input:{horizontal:0,jump:false,attack:false,skill:null}})]);assert.ok(results.every(r=>r.status===200),'320 legal same-IP inputs must bypass legacy 300 budget');}
 let denied;for(let i=0;i<850;i++){const result=await x.action(a,{action:'input',duelId,sequence:++sequenceA,input:{horizontal:0,jump:false,attack:false,skill:null}});if(result.status===429){denied=result;break;}assert.equal(result.status,200);}assert.equal(denied?.data.code,'RATE_LIMITED');assert.ok(Number(denied.retryAfter)>0);
 // The other actor still has a separate account budget; its non-input controls
 // remain bounded even while input traffic has a separate high-volume budget.
 let controlDenied;for(let i=0;i<70;i++){const result=await x.action(b,{action:'invite',target:a.account});if(result.status===429){controlDenied=result;break;}assert.equal(result.status,409);}assert.equal(controlDenied?.data.code,'RATE_LIMITED');
 let ipDenied;for(let i=0;i<2500;i++){const result=await x.api('/api/yinwei/duels/catalog');if(result.status===429){ipDenied=result;break;}assert.equal(result.status,200);}assert.equal(ipDenied?.data.code,'RATE_LIMITED');assert.ok(Number(ipDenied.retryAfter)>0);assert.equal(x.counts().receipts,0);
});

test('actual server tick advances and stops motion, then settles natural KO without a final client poll',async t=>{
 const x=await fixture(t),{a,b}=await x.pair(),state=await x.start(a,b),duelId=state.id;let sequenceA=0,sequenceB=0;
 const submit=(user,sequence,input)=>x.action(user,{action:'input',duelId,sequence,input:{horizontal:0,jump:false,attack:false,skill:null,...input}});
 assert.equal((await submit(a,++sequenceA,{horizontal:1})).status,200);assert.equal((await submit(b,++sequenceB,{horizontal:-1})).status,200);
 await pause(180);const moving=JSON.parse(x.row(duelId).data).fighters;assert.ok(moving[0].x>224+10);assert.ok(moving[1].x<800-10);
 await pause(850);const stopped=JSON.parse(x.row(duelId).data).fighters;assert.ok(stopped[0].x<=224+48);assert.ok(stopped[1].x>=800-48);await pause(200);assert.deepEqual(JSON.parse(x.row(duelId).data).fighters.map(f=>f.x),stopped.map(f=>f.x));
 let prepared;
 for(let i=0;i<100;i++){
  const results=await Promise.all([submit(a,++sequenceA,{horizontal:1,attack:true}),submit(b,++sequenceB,{horizontal:-1})]);assert.ok(results.every(r=>r.status===200));
  const d=results[0].data.duel;if(d.fighters[1].hp===6){prepared=d;break;}await pause(100);
 }
 assert.equal(prepared?.fighters[1].hp,6);await pause(Math.max(0,prepared.fighters[0].attackReadyAt-Date.now())+25);
 // This is the final HTTP input; the following assertions read SQLite only.
 assert.equal((await submit(a,++sequenceA,{attack:true})).status,200);await pause(260);
 const row=x.row(duelId),data=JSON.parse(row.data);assert.equal(row.status,'completed');assert.equal(data.endReason,'knockout');assert.equal(data.winner,a.account);assert.equal(data.missionEligible,true);assert.equal(x.counts().receipts,2);assert.equal(x.counts().locks,0);
});
