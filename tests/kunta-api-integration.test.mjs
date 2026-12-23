import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {createGameServer} from '../server/index.mjs';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fixture(t){
 const folder=mkdtempSync(join(tmpdir(),'box-kunta-http-')),dataFile=join(folder,'isolated.sqlite');let time=Date.now(),nonce=0;
 const challenge=fixtureChallenge();
 const game=await createGameServer({captchaVerifier:challenge,dataFile,now:()=>time,apiOptions:{rateLimits:false}}),address=await game.listen(0,'127.0.0.1'),origin='http://127.0.0.1:'+address.port,sockets=[];
 const db=new DatabaseSync(dataFile),id=()=>`kunta-real-http-${++nonce}`;
 async function api(path,{cookie,method='GET',body,originHeader=origin}={}){const response=await fetch(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(method!=='GET'&&originHeader!==null?{Origin:originHeader}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
 async function user(name){const password='isolated-kunta-http-12345',r=await api('/api/register',{method:'POST',body:{name,password,confirmPassword:password,captcha:challenge.issue(time)}});assert.equal(r.status,201);return {account:r.data.profile.account,cookie:r.cookie};}
 async function connect(user){
  const socket=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:user.cookie}});sockets.push(socket);const packets=[],waiters=[];socket.on('error',()=>{});socket.on('message',raw=>{const p=JSON.parse(raw.toString());packets.push(p);for(const w of [...waiters])if(w.check(p)){waiters.splice(waiters.indexOf(w),1);clearTimeout(w.timer);w.resolve(p);}});
  function wait(type,predicate=()=>true,from=0){const check=p=>p.type===type&&predicate(p),found=packets.slice(from).find(check);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const w={check,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(w),1);reject(new Error('WS timeout '+type));},4000)};waiters.push(w);});}
  await wait('ready');user.channel={packets,wait,socket,async join(scene='midao'){const from=packets.length;socket.send(JSON.stringify({type:'join',server:1,scene}));return wait('presence',p=>p.self.scene===scene,from);}};await user.channel.join();
 }
 const read=user=>api('/api/kunta',{cookie:user.cookie}),action=(user,body)=>api('/api/kunta/action',{method:'POST',cookie:user.cookie,body:{requestId:id(),...body}}),mission=(user,body)=>api('/api/yinwei/missions/action',{method:'POST',cookie:user.cookie,body}),duel=(user,body)=>api('/api/yinwei/duels/action',{method:'POST',cookie:user.cookie,body:{requestId:id(),...body}});
 async function enroll(user){const guarded=await mission(user,{action:'guard',missionId:1});assert.equal(guarded.status,200);const r=await action(user,{action:'enroll',expectedRevision:0});assert.equal(r.status,200);return r;}
 async function fight(user){const current=await read(user);let r=await action(user,{action:'startPractice',expectedRevision:current.data.kunta.revision});assert.equal(r.status,200);while(r.data.kunta.practice.status==='active'){const b=r.data.kunta.practice;time+=401;r=await action(user,{action:'turn',battleId:b.id,turn:b.turn,move:'attack'});assert.equal(r.status,200);}return r;}
 t.after(async()=>{for(const socket of sockets)socket.terminate();await game.close();db.close();const target=resolve(folder);assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-kunta-http-'));rmSync(target,{recursive:true,force:true});});
 return {game,db,api,user,connect,read,action,mission,duel,enroll,fight,id,advance:ms=>time+=ms};
}
test('actual Cookie/WS API enforces actor, Origin, strict fields, private hints and server-issued growth receipts',async t=>{
 const x=await fixture(t),a=await x.user('昆塔实测甲'),b=await x.user('昆塔实测乙');await x.connect(a);await x.connect(b);
 assert.equal((await x.api('/api/kunta')).status,401);assert.equal((await x.api('/api/kunta/catalog')).status,401);assert.equal((await x.api('/api/kunta?account='+b.account,{cookie:a.cookie})).status,400);assert.equal((await x.api('/api/kunta',{cookie:a.cookie,method:'DELETE',body:{}})).status,405);
 assert.equal((await x.read(a)).data.kunta,null);assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM kunta_state').get().n,0);
 for(const originHeader of ['https://foreign.invalid',null])assert.equal((await x.api('/api/kunta/action',{cookie:a.cookie,method:'POST',originHeader,body:{action:'enroll',requestId:x.id(),expectedRevision:0}})).status,403);
 const aFrom=a.channel.packets.length,bFrom=b.channel.packets.length,enrolled=await x.enroll(a);const hint=await a.channel.wait('kunta-updated',p=>p.account===a.account,aFrom);assert.deepEqual(Object.keys(hint).sort(),['account','revision','type']);assert.equal(hint.revision,enrolled.data.kunta.revision);await pause(20);assert.equal(b.channel.packets.slice(bFrom).some(p=>p.type==='kunta-updated'),false);
 for(const extra of [{account:b.account},{xp:99},{reward:99},{stats:{stamina:99999}},{inventory:[]}])assert.equal((await x.action(a,{action:'enroll',expectedRevision:1,...extra})).status,400);
 const won=await x.fight(a);assert.equal(won.data.growth.xpAdded,25);assert.equal(won.data.kunta.practice.receipt.xpAdded,25);assert.equal(won.data.kunta.practice.growth.itemsGranted[0].name,'体力护符');assert.equal(won.data.kunta.totalXp,25);assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_practice_completions').get().n,1);
 await x.enroll(b);const charm=won.data.kunta.bag.find(v=>v.itemId==='local:stamina-charm');assert.equal((await x.action(b,{action:'equip',instanceId:charm.instanceId,slot:0,expectedRevision:1})).status,403);assert.equal((await x.action(a,{action:'equip',instanceId:charm.instanceId,slot:'0',expectedRevision:won.data.kunta.revision})).status,400);
 const worn=await x.action(a,{action:'equip',instanceId:charm.instanceId,slot:0,expectedRevision:won.data.kunta.revision});assert.equal(worn.status,200);assert.equal(worn.data.kunta.stamina,62);
 assert.equal((await x.api('/api/saves/yinwei',{method:'PUT',cookie:a.cookie,body:{data:{hp:99999,level:99,exp:99999,equipment:{atk:9999}}}})).status,200);assert.equal((await x.read(a)).data.kunta.stamina,62);assert.equal((await x.read(a)).data.kunta.totalXp,25);
 const oldStart=await x.mission(a,{action:'startBattle',missionId:1,weapon:'bamboo',requestId:x.id()});assert.equal(oldStart.status,200);let oldResult=oldStart;while(oldResult.data.yinweiMissions.battle.status==='active'){const battle=oldResult.data.yinweiMissions.battle;x.advance(401);oldResult=await x.mission(a,{action:'turn',battleId:battle.battleId,turn:battle.turn,move:'attack',requestId:x.id()});assert.equal(oldResult.status,200);}
 const ownerFrom=a.channel.packets.length,peerFrom=b.channel.packets.length,completed=await x.mission(a,{action:'complete',missionId:1});assert.equal(completed.status,200);assert.equal(completed.data.kuntaUpdated,undefined);const lessonHint=await a.channel.wait('kunta-updated',p=>p.account===a.account,ownerFrom);assert.equal(lessonHint.revision,(await x.read(a)).data.kunta.revision);assert.equal((await x.read(a)).data.kunta.totalXp,125);await pause(20);assert.equal(b.channel.packets.slice(peerFrom).some(p=>p.type==='kunta-updated'),false);
 const reward=completed.data.yinweiMissions.completed[0].reward;
 assert.equal(reward.xpAdded,100);assert.equal(reward.ordersAdded,20);
 assert.equal(reward.itemsGranted[0].itemId,'local:witch-broom');
 assert.equal((await x.read(a)).data.kunta.secretOrders,20);
 assert.equal((await x.read(b)).data.kunta.secretOrders,0);
 const again=await x.mission(a,{action:'complete',missionId:1});
 assert.equal(again.data.replayed,true);
 assert.deepEqual(again.data.yinweiMissions.completed[0].reward,reward);
 assert.equal((await x.read(a)).data.kunta.bag.filter(row=>row.itemId==='local:witch-broom').length,1);
});
test('actual two-Cookie WS v2 fight freezes real equipment, reaches KO and keeps public projections and XP private',async t=>{
 const x=await fixture(t),a=await x.user('装备实战甲'),b=await x.user('装备实战乙'),c=await x.user('旁观盒子');for(const user of[a,b,c])await x.connect(user);await x.enroll(a);await x.enroll(b);await x.fight(a);let r=await x.fight(a),bamboo=r.data.kunta.bag.find(v=>v.itemId==='local:bamboo');r=await x.action(a,{action:'equip',instanceId:bamboo.instanceId,slot:'weapon',expectedRevision:r.data.kunta.revision});assert.equal(r.status,200);
 const before=[a,b].map(u=>({xp:x.game.store.getKunta(u.account).kunta.totalXp,coins:x.game.store.getProfile(u.account).coins}));const request=await x.api('/api/friends/request',{method:'POST',cookie:a.cookie,body:{target:b.account}});assert.equal(request.status,200);assert.equal((await x.api('/api/friends/respond',{method:'POST',cookie:b.cookie,body:{requestId:request.data.request.id,decision:'accept'}})).status,200);for(const user of[a,b,c])await user.channel.join('meditationRoom');
 const invited=await x.duel(a,{action:'invite',target:b.account,combatMode:'kunta'});assert.equal(invited.status,200);assert.equal(invited.data.duel.rulesVersion,2);assert.equal((await x.mission(a,{action:'startBattle',missionId:1,weapon:'wood',requestId:x.id()})).data.code,'YINWEI_BATTLE_ACTIVE');const accepted=await x.duel(b,{action:'accept',duelId:invited.data.duel.id});assert.equal(accepted.status,200);assert.equal(accepted.data.duel.fighters[0].combat.attackDamage,12);assert.equal(accepted.data.duel.fighters[0].maxHp,60);
 const publicCard=x.game.store.getPublicPlayer(c.account,a.account).user.kunta;assert.equal(publicCard.loadout.weapon.itemId,'local:bamboo');assert.equal(JSON.stringify(publicCard).includes('instanceId'),false);assert.equal(publicCard.bag,undefined);assert.equal(publicCard.practice,undefined);
 const id=invited.data.duel.id;let sequenceA=0,sequenceB=0,done;x.advance(3000);
 for(let n=0;n<100;n++){const ra=await x.duel(a,{action:'input',duelId:id,sequence:++sequenceA,input:{horizontal:1,jump:false,attack:true,skill:null}}),rb=await x.duel(b,{action:'input',duelId:id,sequence:++sequenceB,input:{horizontal:-1,jump:false,attack:false,skill:null}});for(const result of[ra,rb])assert.ok(result.status===200||(result.status===409&&result.data.code==='DUEL_FINISHED'),JSON.stringify(result));x.advance(100);const read=await x.api('/api/yinwei/duels',{cookie:a.cookie});if(!read.data.yinweiDuels.current){done=read.data.yinweiDuels.history.find(d=>d.id===id);break;}}
 assert.equal(done.status,'completed');assert.equal(done.winner,a.account);assert.equal(done.receipt.outcome,'won');assert.equal(done.reward,null);
 assert.deepEqual(done.fortune,{points:2});
 const peer=(await x.api('/api/yinwei/duels',{cookie:b.cookie})).data.yinweiDuels.history.find(d=>d.id===id);
 assert.deepEqual(peer.fortune,{points:1});assert.equal(x.db.prepare('SELECT COUNT(*) n FROM kunta_fortune_marks').get().n,2);
 assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_duel_completions').get().n,2);assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_duel_locks').get().n,0);for(const[index,user]of[a,b].entries()){assert.equal((await x.read(user)).data.kunta.totalXp,before[index].xp);assert.equal(x.game.store.getProfile(user.account).coins,before[index].coins);}
 assert.equal((await x.api('/api/yinwei/duels',{cookie:c.cookie})).data.yinweiDuels.history.length,0);assert.equal((await x.action(c,{action:'turn',battleId:r.data.kunta.practice.id,turn:0,move:'attack'})).data.code,'KUNTA_NOT_ENROLLED');
});
test('actual authenticated WS leave and return without Kunta GET commits a permanent zero-reward NPC terminal receipt',async t=>{
 const x=await fixture(t),a=await x.user('离场实测');await x.connect(a);const enrolled=await x.enroll(a),body={action:'startPractice',requestId:x.id(),expectedRevision:enrolled.data.kunta.revision},start=await x.api('/api/kunta/action',{cookie:a.cookie,method:'POST',body});assert.equal(start.status,200);const b=start.data.kunta.practice;
 await a.channel.join('farm');assert.equal(x.game.store.getProfile(a.account).scene,'farm');assert.equal(x.db.prepare('SELECT outcome FROM yinwei_practice_completions WHERE account=? AND battle_id=?').get(a.account,b.id).outcome,'scope-left');await a.channel.join('midao');assert.equal(x.game.store.getProfile(a.account).scene,'midao');
 // These are real WS room transitions; no intervening Kunta read or mock move.
 const late=await x.action(a,{action:'turn',battleId:b.id,turn:0,move:'attack'});assert.equal(late.status,409);assert.equal(late.data.code,'KUNTA_BATTLE_FINISHED');const replay=await x.api('/api/kunta/action',{cookie:a.cookie,method:'POST',body});assert.equal(replay.status,200);assert.equal(replay.data.replayed,true);assert.equal(replay.data.kunta.practice.status,'scope-left');assert.equal(replay.data.kunta.practice.receipt.xpAdded,0);assert.deepEqual(replay.data.kunta.practice.receipt.itemsGranted,[]);assert.equal(replay.data.kunta.totalXp,0);assert.equal(replay.data.kunta.bag.length,2);assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_practice_completions WHERE account=?').get(a.account).n,1);
});

test('actual Cookie start and turn retries at expiry return the persisted terminal receipt without an intervening GET',async t=>{
 const x=await fixture(t),a=await x.user('到期重试实测');await x.connect(a);const enrolled=await x.enroll(a),before=x.game.store.getProfile(a.account);
 const start={action:'startPractice',requestId:x.id(),expectedRevision:enrolled.data.kunta.revision},started=await x.api('/api/kunta/action',{cookie:a.cookie,method:'POST',body:start});assert.equal(started.status,200);const b=started.data.kunta.practice;
 const turn={action:'turn',requestId:x.id(),battleId:b.id,turn:0,move:'attack'},acted=await x.api('/api/kunta/action',{cookie:a.cookie,method:'POST',body:turn});assert.equal(acted.status,200);x.advance(b.expiresAt-started.data.serverTime);
 const nonceCount=x.db.prepare('SELECT COUNT(*) AS n FROM kunta_actions WHERE account=?').get(a.account).n;
 // Conflicting reuse remains read-only even when the practice is due to expire.
 const conflict=await x.api('/api/kunta/action',{cookie:a.cookie,method:'POST',body:{...turn,move:'defend'}});assert.equal(conflict.status,409);assert.equal(conflict.data.code,'KUNTA_REQUEST_CONFLICT');assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_practice_completions WHERE account=?').get(a.account).n,0);
 for(const body of [start,turn]){
  const replay=await x.api('/api/kunta/action',{cookie:a.cookie,method:'POST',body});assert.equal(replay.status,200);assert.equal(replay.data.replayed,true);assert.equal(replay.data.kunta.practice.status,'expired');assert.equal(replay.data.kunta.practice.id,b.id);assert.equal(replay.data.kunta.practice.turn,1);assert.equal(replay.data.kunta.practice.enemyHp,30);
  assert.equal(replay.data.kunta.practice.receipt.kind,'kuntaPractice');assert.equal(replay.data.kunta.practice.receipt.outcome,'expired');assert.equal(replay.data.kunta.practice.receipt.xpAdded,0);assert.deepEqual(replay.data.kunta.practice.receipt.itemsGranted,[]);assert.equal(replay.data.kunta.practice.growth.economicReward,null);assert.equal(replay.data.kunta.totalXp,0);assert.equal(replay.data.kunta.bag.length,2);
 }
 assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM kunta_actions WHERE account=?').get(a.account).n,nonceCount);assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_practice_completions WHERE account=?').get(a.account).n,1);
 const after=x.game.store.getProfile(a.account);for(const key of ['coins','bankCoins','inventory'])assert.deepEqual(after[key],before[key]);
});

test('dojo HTTP clocks and training receipts use only this account, WS sends a private revision',async t=>{
 const x=await fixture(t),a=await x.user('道场甲'),b=await x.user('道场乙');
 await x.connect(a);await x.connect(b);await x.enroll(a);await x.enroll(b);
 const body={action:'startTraining',courseId:1,expectedRevision:1,requestId:x.id()};
 assert.equal((await x.action(a,body)).status,409);
 await a.channel.join('meditationRoom');await b.channel.join('meditationRoom');
 const fromA=a.channel.packets.length,fromB=b.channel.packets.length;
 for(const extra of [{account:b.account},{energy:99},{cost:0},{endsAt:1},{courseId:'1'}])
  assert.equal((await x.action(a,{...body,...extra})).status,400);
 const started=await x.action(a,body);assert.equal(started.status,200);
 const job=started.data.kunta.dojo.active;
 assert.equal(job.endsAt,started.data.serverTime+3600000);
 const hint=await a.channel.wait('kunta-updated',p=>p.revision===2,fromA);
 assert.deepEqual(Object.keys(hint).sort(),['account','revision','type']);
 assert.equal((await x.read(b)).data.kunta.dojo.active,null);
 const claim={action:'claimTraining',trainingId:job.id,expectedRevision:2,requestId:x.id()};
 assert.equal((await x.action(a,claim)).status,409);
 x.advance(3600000);
 assert.equal((await x.action(b,{...claim,expectedRevision:1})).status,409);
 const paid=await x.action(a,claim);assert.equal(paid.status,200);
 assert.equal(paid.data.profile.coins,started.data.profile.coins+120);
 assert.equal(paid.data.kunta.dojo.active,null);assert.equal(paid.data.trainingReceipt.ordersAdded,2);
 assert.equal((await x.action(a,claim)).data.replayed,true);
 assert.equal((await x.read(a)).data.kunta.dojo.bands,5);
 await pause(30);
 assert.equal(b.channel.packets.slice(fromB).some(p=>p.type==='kunta-updated'&&p.account===a.account),false);
});

test('visiting a dojo uses a public snapshot; POST settles for the authenticated visitor only',async t=>{
 const x=await fixture(t),a=await x.user('海风'),b=await x.user('竹影');
 await x.connect(a);await x.connect(b);await x.enroll(a);await x.enroll(b);
 const path='/api/kunta/sparring',cookie=a.cookie;
 assert.equal((await x.api(path)).status,401);
 assert.equal((await x.api(path,{cookie})).status,409);
 await a.channel.join('meditationRoom');
 for(const suffix of ['?viewer='+b.account,'?page=0','?target='+b.account+'&target='+a.account,'?tab=friends&tab=recommended'])
  assert.equal((await x.api(path+suffix,{cookie})).status,400);
 const read=await x.api(path+'?target='+b.account+'&tab=recommended&page=1',{cookie});
 assert.equal(read.status,200);const {visit,kunta}=read.data;
 assert.equal(visit.venue.kunta.account,b.account);assert.doesNotMatch(JSON.stringify(visit),/instanceId|bag|secretOrders|practice|coins|bankCoins/);
 const body={action:'spar',mode:'challenge',expectedRevision:kunta.revision,requestId:x.id(),server:1,
  day:visit.day,target:b.account,opponent:b.account,opponentRevision:visit.venue.kunta.revision};
 const beforeA=a.channel.packets.length,beforeB=b.channel.packets.length;
 assert.equal((await x.api('/api/kunta/action',{method:'POST',cookie,body,originHeader:null})).status,403);
 const result=await x.action(a,body);assert.equal(result.status,200);
 assert.equal(result.data.sparring.enemy.account,b.account);
 await a.channel.wait('kunta-updated',p=>p.revision===result.data.kunta.revision,beforeA);
 assert.ok(!(b.channel.packets.slice(beforeB).some(p=>p.type==='kunta-updated')));
 assert.equal((await x.action(a,body)).data.replayed,true);
 assert.equal((await x.api(path,{cookie})).data.visit.history.length,1);
 assert.equal((await x.read(b)).data.kunta.totalXp,0);
});

test('expedition scenes join real rooms; a quay rental, deep-sea combat, retry and departure use the same saved actor',async t=>{
 const x=await fixture(t),a=await x.user('下潜'),b=await x.user('同游');
 await x.connect(a);await x.connect(b);await x.enroll(a);await x.enroll(b);
 const cookie=a.cookie,catalog=(await x.api('/api/kunta/catalog',{cookie})).data.expeditions;
 assert.equal(catalog.areas.length,31);
 assert.deepEqual(catalog.areas.filter(v=>v.name==='浮石小怪').map(v=>[v.id,v.scene,v.stages[0].stones]),
  [[2401,'gravelDesert',5],[2402,'illusionSwamp',5]]);
 // Split the checks across two explorers to stay within the WS travel budget.
 const c=await x.user('领队');await x.connect(c);
 for(const scene of Object.keys(catalog.habitats).filter(id=>id!=='deepSea')){
  const explorer=['6','blackHole','pyramid','termitarium'].includes(scene)?c:b;
  const {self}=await explorer.channel.join(scene);
  if(scene==='illusionSwamp')assert.deepEqual([self.x,self.y],[272,359],'map arrival is on the bank, not in the water');
  const saved=await x.api('/api/session',{cookie:explorer.cookie});assert.equal(saved.data.profile.scene,scene);
 }
 await pause(1050);await a.channel.join('deepSea');await b.channel.join('deepSea');
 const start=async user=>x.action(user,{action:'startExpedition',areaId:6,depth:1,gate:1,expectedRevision:(await x.read(user)).data.kunta.revision});
 assert.equal((await start(a)).status,409);
 await a.channel.join('matou');
 const rental=await x.api('/api/quay/rent',{cookie,method:'POST',body:{item:'shark',days:1,requestId:x.id()}});
 assert.equal(rental.status,200);assert.equal(rental.data.profile.outfit.hat,'shark');
 assert.equal((await start(a)).status,409);
 await a.channel.join('ditch');
 const arrivalMark=b.channel.packets.length;
 const {self}=await a.channel.join('deepSea');
 assert.deepEqual([self.x,self.y],[826,421]);
 const peerEntry=await b.channel.wait('joined',p=>p.player.account===a.account,arrivalMark);
 assert.deepEqual([peerEntry.player.x,peerEntry.player.y],[826,421]);
 const saved=(await x.api('/api/session',{cookie})).data.profile;
 assert.deepEqual([saved.scene,saved.x,saved.y],['deepSea',826,421]);
 const beforeA=a.channel.packets.length,beforeB=b.channel.packets.length;
 let r=await start(a),last;assert.equal(r.status,200);assert.equal(r.data.kunta.dojo.energy,95);
 const turn=b=>({action:'expeditionTurn',requestId:x.id(),expeditionId:b.id,turn:b.turn,move:'attack'});
 assert.equal((await x.action(b,turn(r.data.kunta.expedition))).status,404);
 while(r.data.kunta.expedition.status==='active'){
  x.advance(401);last=turn(r.data.kunta.expedition);r=await x.action(a,last);assert.equal(r.status,200);
 }
 const k=r.data.kunta;assert.equal(k.expedition.status,'won');assert.equal(k.expedition.receipt.itemId,62072047);
 await a.channel.wait('kunta-updated',p=>p.revision===k.revision,beforeA);
 assert.equal((await x.action(a,last)).data.replayed,true);
 assert.equal((await x.read(a)).data.kunta.totalXp,15);
 assert.equal((await x.read(b)).data.kunta.totalXp,0);
 assert.equal(b.channel.packets.slice(beforeB).some(p=>p.type==='kunta-updated'||JSON.stringify(p).includes('62072047')),false);
 await pause(1100);const second=await start(a);assert.equal(second.status,200);
 const returned=await a.channel.join('ditch');
 assert.deepEqual([returned.self.x,returned.self.y],[106,400]);
 await a.channel.join('deepSea');
 assert.equal((await x.read(a)).data.kunta.expedition.status,'scope-left');
 assert.equal((await x.action(a,turn(second.data.kunta.expedition))).status,409);
});

test('勇斗黄巾怪 · 在沙漠上线后才能开战，途中进塔不结胜或发面具',async t=>{
 const x=await fixture(t),a=await x.user('沙漠行者');
 await x.connect(a);await x.enroll(a);await a.channel.join('6');
 const start=async areaId=>x.action(a,{action:'startExpedition',areaId,depth:0,gate:0,expectedRevision:(await x.read(a)).data.kunta.revision});
 assert.equal((await start(2302)).status,409);
 const result=await start(2301);assert.equal(result.status,200);
 const b=result.data.kunta.expedition;assert.equal(b.target.name,'张梁');assert.equal(result.data.kunta.dojo.energy,95);
 await a.channel.join('pyramid');
 const after=(await x.read(a)).data.kunta;
 assert.equal(after.expedition.status,'scope-left');assert.equal(after.bag.some(i=>i.type==='mask'),false);
 assert.equal((await start(2302)).data.kunta.expedition.target.name,'张角');
});

test('大战华雄 · HTTP 需要在昆塔山洞实际上线，换图结算离场不发奖',async t=>{
 const x=await fixture(t),u=await x.user('羽林');
 await x.connect(u);await x.enroll(u);
 const start=async()=>x.action(u,{action:'startHunt',expectedRevision:(await x.read(u)).data.kunta.revision});
 assert.equal((await start()).status,409);await u.channel.join('9');
 const r=await start();assert.equal(r.status,200);assert.equal(r.data.kunta.hunt.status,'active');
 await u.channel.join('midao');const k=(await x.read(u)).data.kunta;
 assert.equal(k.hunt.status,'scope-left');assert.equal(k.busy,false);assert.equal(k.bag.length,2);
});

test('隐卫战绩 HTTP 只接受本人只读查询，回访切磋不替对方写入奖励',async t=>{
 const x=await fixture(t),a=await x.user('明月'),b=await x.user('青山'),path='/api/kunta/records';
 await x.connect(a);await x.connect(b);await x.enroll(a);await x.enroll(b);
 const read=(who,suffix='')=>x.api(path+suffix,{cookie:who.cookie});
 assert.equal((await x.api(path)).status,401);
 assert.equal((await read(a)).status,409);
 await a.channel.join('meditationRoom');await b.channel.join('meditationRoom');
 for(const query of ['?account='+b.account,'?target='+b.account,'?tab=wins&tab=levels','?tab=all','?direction=wrong','?page=0','?page=01','?page=1000000','?tab=wins&direction=all'])
  assert.equal((await read(a,query)).status,400,query);
 assert.equal((await x.api(path,{cookie:a.cookie,method:'POST',body:{}})).status,405);
 const view=await x.api('/api/kunta/sparring?target='+b.account,{cookie:a.cookie});
 const {visit,kunta}=view.data;
 const cmd={action:'spar',mode:'challenge',expectedRevision:kunta.revision,requestId:x.id(),server:1,
  day:visit.day,target:b.account,opponent:b.account,opponentRevision:visit.venue.kunta.revision};
 const result=await x.action(a,cmd);assert.equal(result.status,200);
 assert.equal((await x.action(a,cmd)).data.replayed,true);
 const sent=await read(a,'?tab=history&direction=sent&page=1'),back=await read(b,'?direction=received');
 assert.equal(sent.status,200);assert.equal(back.status,200);
 assert.deepEqual(Object.keys(sent.data).sort(),['records','serverTime']);
 const rec=sent.data.records.rows[0],arrived=back.data.records.rows[0];
 assert.equal(sent.data.records.total,1);assert.equal(back.data.records.total,1);
 assert.equal(rec.account,b.account);assert.equal(rec.rewards.coins,result.data.growth.worldCoins);
 assert.equal(arrived.account,a.account);assert.equal(arrived.rewards.coins,0);
 assert.notEqual(rec.outcome,arrived.outcome);
 assert.equal((await read(b,'?tab=levels')).status,200);
 assert.equal((await read(b,'?tab=wins')).data.records.rows.reduce((n,r)=>n+r.wins,0),1);
 await a.channel.join('midao');assert.equal((await read(a)).status,409);
});
