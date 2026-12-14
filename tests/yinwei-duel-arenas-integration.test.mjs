import test from 'node:test';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {createGameServer} from '../server/index.mjs';
import {defaultMissionAvatar} from '../server/yinwei-mission-catalog.mjs';
import {YINWEI_DUEL_RULES as R} from '../server/yinwei-duels-catalog.mjs';

// Actual authenticated HTTP, WS rooms and SQLite completion/mission hooks.
// Only the clock is controlled; no seeded progress or replacement presence.
async function fixture(t){
 const folder=mkdtempSync(join(tmpdir(),'box-duel-arenas-http-')),dataFile=join(folder,'isolated.sqlite');let time=Date.now(),nonce=0;
 const challenge=fixtureChallenge();
 const game=await createGameServer({captchaVerifier:challenge,dataFile,now:()=>time,apiOptions:{rateLimits:false}}),address=await game.listen(0,'127.0.0.1'),origin='http://127.0.0.1:'+address.port,sockets=[],db=new DatabaseSync(dataFile);
 const id=()=>`arena-real-http-${++nonce}`;
 async function api(path,{user,method='GET',body}={}){const response=await fetch(origin+path,{method,headers:{...(user?{Cookie:user.cookie}:{}),...(method!=='GET'?{Origin:origin}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
 async function register(name){const password='isolated-arena-integration-12345',signup=await api('/api/register',{method:'POST',body:{name,password,confirmPassword:password,captcha:challenge.issue(time)}});assert.equal(signup.status,201);const account=signup.data.profile.account;
  await api('/api/logout',{user:{cookie:signup.cookie},method:'POST',body:{}});const login=await api('/api/login',{method:'POST',body:{account,password,captcha:challenge.issue(time)}});assert.equal(login.status,200);return {account,cookie:login.cookie};}
 async function connect(user){
  const socket=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:user.cookie}});sockets.push(socket);const packets=[],waiters=[];
  socket.on('error',()=>{});socket.on('message',raw=>{const p=JSON.parse(raw.toString());packets.push(p);for(const w of [...waiters])if(w.check(p)){waiters.splice(waiters.indexOf(w),1);clearTimeout(w.timer);w.resolve(p);}});
  function wait(type,predicate=()=>true,from=0){const check=p=>p.type===type&&predicate(p),found=packets.slice(from).find(check);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const w={check,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(w),1);reject(new Error('WS timeout '+type));},4000)};waiters.push(w);});}
  await wait('ready');user.join=async scene=>{const from=packets.length;socket.send(JSON.stringify({type:'join',server:1,scene}));await wait('presence',p=>p.self.scene===scene,from);};
 }
 const duel=(user,body)=>api('/api/yinwei/duels/action',{user,method:'POST',body:{requestId:id(),...body}}),read=user=>api('/api/yinwei/duels',{user}),mission=(user,body)=>api('/api/yinwei/missions/action',{user,method:'POST',body});
 async function prepare(user,avatar){await user.join('midao');assert.equal((await mission(user,{action:'guard',missionId:1})).status,200);
  assert.equal((await api('/api/kunta/action',{user,method:'POST',body:{action:'enroll',requestId:id(),expectedRevision:0}})).status,200);
  let r=await mission(user,{action:'startBattle',missionId:1,weapon:'bamboo',requestId:id()});assert.equal(r.status,200);
  while(r.data.yinweiMissions.battle.status==='active'){const b=r.data.yinweiMissions.battle;time+=401;r=await mission(user,{action:'turn',battleId:b.battleId,turn:b.turn,move:'attack',requestId:id()});assert.equal(r.status,200);}
  assert.equal((await mission(user,{action:'complete',missionId:1})).status,200);assert.equal((await mission(user,{action:'guard',missionId:2})).status,200);
  assert.equal((await api('/api/saves/yinwei',{user,method:'PUT',body:{data:{avatar,hp:99999,arena:'underwater',equipment:{damage:99999}}}})).status,200);await user.join('meditationRoom');
 }
 t.after(async()=>{for(const socket of sockets)socket.terminate();game.server.closeAllConnections();await game.close();db.close();const target=resolve(folder);assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-duel-arenas-http-'));rmSync(target,{recursive:true,force:true});});
 return {game,db,api,register,connect,duel,read,mission,prepare,id,advance:ms=>time+=ms};
}
const economic=p=>({coins:p.coins,bankCoins:p.bankCoins,inventory:p.inventory});

test('real same-friend Kunta temple then underwater keep both snapshots, private receipts, two mission counts and zero XP/coins',async t=>{
 const x=await fixture(t),a=await x.register('场地真实甲'),b=await x.register('场地真实乙');await x.connect(a);await x.connect(b);
 const avatars=[{...defaultMissionAvatar(),hair:6,eye:5,boxColor:'#123456'},{...defaultMissionAvatar(),hair:3,eye:2,boxColor:'#654321'}];await x.prepare(a,avatars[0]);await x.prepare(b,avatars[1]);
 const requested=await x.api('/api/friends/request',{user:a,method:'POST',body:{target:b.account}});assert.equal(requested.status,200);assert.equal((await x.api('/api/friends/respond',{user:b,method:'POST',body:{requestId:requested.data.request.id,decision:'accept'}})).status,200);
 const before=[a,b].map(user=>({kunta:x.game.store.getKunta(user.account).kunta,economic:economic(x.game.store.getProfile(user.account)),combat:x.game.store.getKuntaCombatSnapshot(user.account),save:x.game.store.getSave(user.account,'yinwei')}));
 assert.ok(before.every(v=>v.kunta.bag.every(item=>/^[0-9a-f-]{36}$/.test(item.instanceId))));assert.notEqual(before[0].kunta.bag[0].instanceId,before[1].kunta.bag[0].instanceId);
 for(const [challenge,arena] of ['temple','underwater'].entries()){
  const challenger=challenge?b:a,recipient=challenge?a:b,body={action:'invite',target:recipient.account,combatMode:'kunta',requestId:x.id()};
  const tampered=await x.duel(challenger,{...body,arena});assert.equal(tampered.status,400);assert.equal(tampered.data.code,'DUEL_FIELDS');
  const invited=await x.duel(challenger,body);assert.equal(invited.status,200);const duelId=invited.data.duel.id;assert.equal(invited.data.duel.arena,arena);assert.equal((await x.read(recipient)).data.yinweiDuels.current.arena,arena);
  const acceptBody={action:'accept',duelId,requestId:x.id()},accepted=await x.duel(recipient,acceptBody);assert.equal(accepted.status,200);assert.equal(accepted.data.duel.arena,arena);assert.equal(accepted.data.duel.rulesVersion,2);
  const retried=await x.duel(recipient,acceptBody);assert.equal(retried.data.replayed,true);assert.equal(retried.data.duel.arena,arena);
  for(const [index,user] of [a,b].entries()){const fighter=accepted.data.duel.fighters.find(f=>f.account===user.account);assert.deepEqual(fighter.avatar,avatars[index]);assert.deepEqual(fighter.combat,before[index].combat);assert.deepEqual(fighter.equipment,before[index].combat.equipment);}
  assert.equal(JSON.parse(x.db.prepare('SELECT data FROM yinwei_duels WHERE id=?').get(duelId).data).arena,arena);x.advance(R.countdownMs);let seqC=0,seqR=0,done;
  for(let i=0;i<100;i++){
   const controls=await Promise.all([x.duel(challenger,{action:'input',duelId,sequence:++seqC,input:{horizontal:1,jump:false,attack:true,skill:null}}),x.duel(recipient,{action:'input',duelId,sequence:++seqR,input:{horizontal:-1,jump:false,attack:false,skill:null}})]);
   for(const result of controls)assert.ok(result.status===200||(result.status===409&&result.data.code==='DUEL_FINISHED'));
   x.advance(100);const fresh=await x.read(challenger);if(!fresh.data.yinweiDuels.current){done=fresh.data.yinweiDuels.history.find(d=>d.id===duelId);break;}assert.equal(fresh.data.yinweiDuels.current.arena,arena);
  }
  assert.equal(done.status,'completed');assert.equal(done.arena,arena);assert.equal(done.missionEligible,true);assert.equal(done.winner,challenger.account);assert.equal(done.receipt.outcome,'won');assert.equal(done.reward,null);
  const loser=(await x.read(recipient)).data.yinweiDuels.history.find(d=>d.id===duelId);assert.equal(loser.arena,arena);assert.equal(loser.receipt.outcome,'lost');assert.notEqual(loser.receipt.id,done.receipt.id);
  const inviteReplay=await x.duel(challenger,body);assert.equal(inviteReplay.data.replayed,true);assert.equal(inviteReplay.data.duel.arena,arena);assert.equal(inviteReplay.data.duel.receipt.id,done.receipt.id);
  for(const [index,user] of [a,b].entries()){const mission=(await x.api('/api/yinwei/missions',{user})).data.yinweiMissions;assert.equal(mission.version,3);assert.equal(mission.activeId,2);assert.equal(mission.progress.friendChallenges,challenge+1);assert.equal(mission.ready,challenge===1);assert.deepEqual(x.game.store.getKunta(user.account).kunta,before[index].kunta);assert.deepEqual(economic(x.game.store.getProfile(user.account)),before[index].economic);assert.deepEqual(x.game.store.getSave(user.account,'yinwei'),before[index].save);}
  assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_duel_completions').get().n,(challenge+1)*2);assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_mission_duel_receipts').get().n,(challenge+1)*2);
 }
 assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_duel_locks').get().n,0);x.game.store.sweepYinweiDuels();for(const user of [a,b])assert.deepEqual((await x.read(user)).data.yinweiDuels.history.map(d=>d.arena),['underwater','temple']);
});
