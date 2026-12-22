import {historicalTowerWin} from './helpers/tower-history.mjs';
import test from 'node:test';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,writeFileSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {createGameServer} from '../server/index.mjs';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fixture(t,hour=11){
 const folder=mkdtempSync(join(tmpdir(),'box-tower-http-')),dataFile=join(folder,'isolated.sqlite');let time=Date.UTC(2026,11,10,hour-8),nonce=0;
 const challenge=fixtureChallenge();
 const game=await createGameServer({captchaVerifier:challenge,dataFile,now:()=>time,apiOptions:{rateLimits:false}}),address=await game.listen(0,'127.0.0.1'),origin='http://127.0.0.1:'+address.port,sockets=[];
 const db=new DatabaseSync(dataFile),id=()=>`tower-http-${++nonce}`;
 async function api(path,{cookie,method='GET',body,requestOrigin=origin}={}){const response=await fetch(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(method!=='GET'&&requestOrigin!==null?{Origin:requestOrigin}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,data:await response.json(),retryAfter:response.headers.get('retry-after'),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
 async function user(name){const password='isolated-tower-http-12345',r=await api('/api/register',{method:'POST',body:{name,password,confirmPassword:password,captcha:challenge.issue(time)}});assert.equal(r.status,201);return {account:r.data.profile.account,cookie:r.cookie};}
 async function connect(user){
  const socket=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:user.cookie}});sockets.push(socket);const packets=[],waiters=[];socket.on('error',()=>{});socket.on('message',raw=>{const p=JSON.parse(raw.toString());packets.push(p);for(const w of [...waiters])if(w.check(p)){waiters.splice(waiters.indexOf(w),1);clearTimeout(w.timer);w.resolve(p);}});
  function wait(type,predicate=()=>true,from=0){const check=p=>p.type===type&&predicate(p),found=packets.slice(from).find(check);if(found)return Promise.resolve(found);return new Promise((resolve,reject)=>{const w={check,resolve,timer:setTimeout(()=>{waiters.splice(waiters.indexOf(w),1);reject(new Error('WS timeout '+type));},4000)};waiters.push(w);});}
  await wait('ready');user.channel={packets,wait,socket,async join(scene='midao'){const from=packets.length;socket.send(JSON.stringify({type:'join',server:1,scene}));await wait('presence',p=>p.self.scene===scene,from);}};await user.channel.join();
 }
 const read=user=>api('/api/kunta',{cookie:user.cookie}),action=(user,body)=>api('/api/kunta/action',{method:'POST',cookie:user.cookie,body:{requestId:id(),...body}});
 async function enroll(user){assert.equal((await api('/api/yinwei/missions/action',{cookie:user.cookie,method:'POST',body:{action:'guard',missionId:1}})).status,200);const r=await action(user,{action:'enroll',expectedRevision:0});assert.equal(r.status,200);return r;}
 const snapshot=()=>Object.fromEntries(['kunta_state','kunta_items','kunta_events','kunta_actions','kunta_practices','yinwei_practice_completions','kunta_tower_battles','yinwei_tower_completions'].map(table=>[table,db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));
 t.after(async()=>{for(const socket of sockets)socket.terminate();await game.close();db.close();const target=resolve(folder);assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-tower-http-'));rmSync(target,{recursive:true,force:true});});
 return {game,db,api,user,connect,read,action,enroll,id,snapshot,folder,advance:ms=>time+=ms};
}

for(const rate of [1,2])test('real Cookie/WS target, gear, private hints and wallet paid once without auto-claiming the mission, XP ×'+rate,async t=>{
 const x=await fixture(t,rate===2?14:11),a=await x.user('塔战接口甲'),b=await x.user('塔战接口乙');await x.connect(a);await x.connect(b);await x.enroll(a);await x.enroll(b);
 assert.equal((await x.api('/api/kunta')).status,401);assert.equal((await x.api('/api/kunta/catalog')).status,401);assert.equal((await x.api('/api/kunta?account='+b.account,{cookie:a.cookie})).status,400);
 const revision=(await x.read(a)).data.kunta.revision;assert.equal((await x.action(a,{action:'startTower',targetId:1000,expectedRevision:revision})).data.code,'KUNTA_TOWER_SCENE');
 await a.channel.join('tower1F');const beforeProfile=x.game.store.getProfile(a.account),beforeMission=x.game.store.getYinweiMissions(a.account).yinweiMissions;
 const body={action:'startTower',targetId:1000,expectedRevision:revision,requestId:x.id()},unchanged=x.snapshot();
 for(const requestOrigin of ['https://foreign.invalid',null])assert.equal((await x.api('/api/kunta/action',{cookie:a.cookie,method:'POST',body,requestOrigin})).status,403);
 assert.deepEqual(x.snapshot(),unchanged);const from=a.channel.packets.length,peerFrom=b.channel.packets.length,r=await x.api('/api/kunta/action',{cookie:a.cookie,method:'POST',body});assert.equal(r.status,200);
 const hint=await a.channel.wait('kunta-updated',p=>p.account===a.account,from);assert.deepEqual(Object.keys(hint).sort(),['account','revision','type']);assert.equal(hint.revision,r.data.kunta.revision);
 await pause(20);assert.equal(b.channel.packets.slice(peerFrom).some(p=>p.type==='kunta-updated'),false);
 const initial=r.data.kunta.tower;assert.equal(initial.target.targetId,1000);assert.equal(initial.target.level,2);assert.ok(initial.ownedLoadout.weapon.instanceId);assert.equal(initial.returnScene,'tower1F');
 const wrong=await x.action(a,{action:'towerTurn',battleId:initial.id,targetId:1001,turn:0,move:'attack'});assert.equal(wrong.status,409);assert.equal(wrong.data.code,'KUNTA_TOWER_TARGET_CONFLICT');
 assert.equal((await x.action(b,{action:'abandonTower',battleId:initial.id,targetId:1000})).status,404);
 let result=r;while(result.data.kunta.tower.status==='active'){const battle=result.data.kunta.tower;x.advance(401);result=await x.action(a,{action:'towerTurn',battleId:battle.id,targetId:1000,turn:battle.turn,move:'attack'});assert.equal(result.status,200);}
 const final=result.data.kunta.tower;assert.equal(final.status,'won');assert.equal(final.receipt.kind,'kuntaTower');assert.equal(final.receipt.targetId,1000);assert.equal(final.receipt.qualified,true);assert.equal(final.receipt.worldCoins,15);assert.equal(final.receipt.xpAdded,104*rate);assert.equal(final.receipt.summerXp,rate===2?2:undefined);assert.deepEqual(final.receipt.itemsGranted,[]);
 assert.deepEqual(final.ownedLoadout,initial.ownedLoadout);assert.deepEqual(final.combat,initial.combat);assert.deepEqual((await x.read(a)).data.kunta.tower,final);
 assert.equal(x.game.store.getProfile(a.account).coins,beforeProfile.coins+15);assert.equal(x.game.store.getProfile(a.account).bankCoins,beforeProfile.bankCoins);assert.deepEqual(x.game.store.getProfile(a.account).inventory,beforeProfile.inventory);assert.deepEqual(x.game.store.getYinweiMissions(a.account).yinweiMissions,beforeMission);
 const publicCard=await x.api('/api/players/'+a.account+'/public',{cookie:b.cookie});assert.equal(publicCard.status,200);assert.equal(publicCard.data.user.kunta.tower,undefined);assert.equal(JSON.stringify(publicCard.data.user.kunta).includes('instanceId'),false);assert.equal(publicCard.data.user.kunta.towerPrizes,undefined);assert.equal(publicCard.data.user.kunta.dojo,undefined);
 const replay=await x.api('/api/kunta/action',{cookie:a.cookie,method:'POST',body});assert.equal(replay.data.replayed,true);assert.deepEqual(replay.data.kunta.tower,final);assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_tower_completions').get().n,1);
});

test('deployment drain covers new tower start while authenticated turns and abandonment finish, with no nonce consumption for denied admission',async t=>{
 const x=await fixture(t),a=await x.user('塔战更新关口');await x.connect(a);await x.enroll(a);await a.channel.join('tower1F');
 const revision=(await x.read(a)).data.kunta.revision,r=await x.action(a,{action:'startTower',targetId:1001,expectedRevision:revision});assert.equal(r.status,200);const b=r.data.kunta.tower;
 const marker=join(x.folder,'deploy-drain.json');writeFileSync(marker,JSON.stringify({schema:1,token:'isolated-tower-drain',expiresAt:Date.now()+900000}));
 const before=x.snapshot(),body={action:'startTower',targetId:1000,expectedRevision:r.data.kunta.revision,requestId:x.id()},denied=await x.api('/api/kunta/action',{cookie:a.cookie,method:'POST',body});assert.equal(denied.status,503);assert.equal(denied.data.code,'DEPLOYMENT_DRAIN');assert.equal(denied.retryAfter,'30');assert.deepEqual(x.snapshot(),before);
 assert.equal((await x.api('/api/kunta/action',{method:'POST',body})).status,401);x.advance(401);const turn=await x.action(a,{action:'towerTurn',battleId:b.id,targetId:1001,turn:0,move:'attack'});assert.equal(turn.status,200);assert.equal(turn.data.kunta.tower.enemyHp,14);
 const ended=await x.action(a,{action:'abandonTower',battleId:b.id,targetId:1001});assert.equal(ended.status,200);assert.equal(ended.data.kunta.tower.status,'abandoned');assert.equal(ended.data.kunta.tower.receipt.kind,'kuntaTower');
 const currentRevision=ended.data.kunta.revision;assert.equal((await x.action(a,{action:'startTower',targetId:1000,expectedRevision:currentRevision})).status,503);unlinkSync(marker);
 const next=await x.action(a,{action:'startTower',targetId:1000,expectedRevision:currentRevision});assert.equal(next.status,200);assert.notEqual(next.data.kunta.tower.id,b.id);assert.equal(next.data.kunta.tower.target.targetId,1000);assert.equal(x.db.prepare('SELECT COUNT(*) AS n FROM yinwei_tower_completions').get().n,1);
 await a.channel.join('towerHall');assert.equal((await x.read(a)).data.kunta.tower.status,'scope-left');assert.equal((await x.action(a,{action:'towerTurn',battleId:next.data.kunta.tower.id,targetId:1000,turn:0,move:'attack'})).data.code,'KUNTA_BATTLE_FINISHED');
});

test('live room join and authenticated API share all nine floor ids, close an abandoned challenge and keep the next room playable',async t=>{
 const x=await fixture(t),a=await x.user('塔楼游历');await x.connect(a);await x.enroll(a);
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',540) WHERE account=?").run(a.account);
 historicalTowerWin(x.db,a.account,8);
 const directory=await x.api('/api/kunta/catalog',{cookie:a.cookie});assert.equal(directory.data.tower.targets.length,45);
 for(let floor=1;floor<=9;floor++){
  // Walk at a human pace after the initial joins; keep the real WS join limiter enabled.
  if(floor>=4)await new Promise(resolve=>setTimeout(resolve,1050));
  const scene='tower'+floor+'F',id=999+floor*5;await a.channel.join(scene);
  const k=(await x.read(a)).data.kunta;if(floor>1)assert.equal(k.tower.status,'scope-left');
  const start=targetId=>x.action(a,{action:'startTower',expectedRevision:k.revision,targetId});
  assert.equal((await start(floor===1?1005:1000)).data.code,'KUNTA_TOWER_SCENE');
  const reply=await start(id);assert.equal(reply.status,200);
  assert.equal(reply.data.kunta.secretOrders,k.secretOrders-10*(floor+1));
  assert.equal(reply.data.kunta.dojo.energy,k.dojo.energy-10);
  const b=reply.data.kunta.tower;assert.equal(b.scene,scene);assert.equal(b.target.targetId,id);
 }
 await a.channel.join('towerHall');assert.equal((await x.read(a)).data.kunta.tower.status,'scope-left');
});

test('a locked tower join preserves the previous room and wallet; a normal keeper win admits only the next floor',async t=>{
 const x=await fixture(t),a=await x.user('入塔检验');
 await x.connect(a);
 const failJoin=async scene=>{
  const {wait,socket,packets}=a.channel,from=packets.length;
  const prior=x.game.store.getProfile(a.account);
  socket.send(JSON.stringify({type:'join',server:1,scene}));
  const denied=await wait('error',p=>p.code==='tower',from);
  assert.deepEqual(denied.requested,{server:1,scene});assert.equal(denied.resume,'towerHall');
  const after=x.game.store.getProfile(a.account);
  assert.equal(after.scene,prior.scene);assert.equal(after.coins,prior.coins);return denied.message;
 };
 assert.match(await failJoin('tower1F'),/铁甲守卫/);await x.enroll(a);
 assert.match(await failJoin('tower2F'),/护目战神/);
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',13875,'$.secretOrders',20) WHERE account=?").run(a.account);
 await a.channel.join('tower1F');const me=(await x.read(a)).data.kunta;
 let b=(await x.action(a,{action:'startTower',targetId:1004,expectedRevision:me.revision})).data.kunta.tower;
 while(b.status==='active'){
  x.advance(401);
  b=(await x.action(a,{action:'towerTurn',battleId:b.id,targetId:1004,turn:b.turn,move:'attack'})).data.kunta.tower;
 }
 assert.equal(b.status,'won');await new Promise(resolve=>setTimeout(resolve,1100));
 await a.channel.join('tower2F');assert.match(await failJoin('tower3F'),/钢甲螺蛳/);
 assert.equal(x.game.store.getProfile(a.account).scene,'tower2F');
});
