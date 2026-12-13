import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createApi} from '../server/api.mjs';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';

// Real streaming HTTP + real isolated SQLite. The existing fixture supplies
// trusted presence for duel setup; this is not a browser or real-WS acceptance.
async function fixture(t){
 const x=kuntaFixture(t);let observed=null;
 const store={...x.world,resolveSession(cookie){
  const session=x.world.resolveSession(cookie);
  if(observed&&cookie===observed.cookie&&session){const waiter=observed;observed=null;waiter.resolve();}
  return session;
 }};
 const handler=createApi({store,now:x.now,rateLimits:false});
 const server=http.createServer(async(req,res)=>{if(!await handler(req,res)){res.writeHead(404);res.end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
 function session(account){const value=x.world.createSession(account);return {...value,cookie:'box_session='+value.token};}
 async function api(path,cookie,body){
  const response=await fetch(origin+path,{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  return {status:response.status,data:await response.json()};
 }
 async function slow(path,cookie,body){
  const text=Buffer.from(JSON.stringify(body));let ready;
  const authenticated=new Promise(resolve=>{ready=resolve;});observed={cookie,resolve:ready};
  let request;
  const result=new Promise((resolve,reject)=>{
   request=http.request(origin+path,{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json','Content-Length':text.length}},response=>{
    const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>resolve({status:response.statusCode,data:JSON.parse(Buffer.concat(chunks).toString('utf8'))}));
   });
   request.on('error',reject);request.write(text.subarray(0,1));
  });
  t.after(()=>request.destroy());
  await Promise.race([authenticated,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('Initial Cookie authentication was not observed')),2000);authenticated.finally(()=>clearTimeout(timer));})]);
  return {finish:()=>{request.end(text.subarray(1));return result;}};
 }
 function snapshot(){
  const tables=['kunta_state','kunta_items','kunta_events','kunta_actions','kunta_practices','yinwei_practice_completions','yinwei_chapter_completions','yinwei_mission_state','yinwei_duels','yinwei_duel_locks','yinwei_duel_actions','yinwei_duel_completions','yinwei_duel_versions'];
  return {profiles:x.db.prepare('SELECT account,profile FROM users ORDER BY account').all(),...Object.fromEntries(tables.map(table=>[table,x.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]))};
 }
 async function revoke(kind,login){
  if(kind==='expiry')x.advance(login.expiresAt-x.now()+1);
  else {assert.equal((await api('/api/logout',login.cookie,{})).status,200);if(kind==='replacement')return session(login.account);}
  return null;
 }
 return {...x,session,api,slow,snapshot,revoke};
}

const setup={
 enroll(x){const actor=x.user();x.world.yinweiMissionAction(actor,{action:'guard',missionId:1});return {actor,path:'/api/kunta/action',body:{action:'enroll',expectedRevision:0,requestId:x.id()}};},
 equip(x){const actor=x.user();x.enroll(actor);x.act(actor,{action:'unequip',slot:'talisman',expectedRevision:x.revision(actor)});const item=x.world.getKunta(actor).kunta.bag.find(item=>item.type==='talisman');return {actor,path:'/api/kunta/action',body:{action:'equip',slot:'talisman',instanceId:item.instanceId,expectedRevision:x.revision(actor),requestId:x.id()}};},
 startPractice(x){const actor=x.user();x.enroll(actor);return {actor,path:'/api/kunta/action',body:{action:'startPractice',expectedRevision:x.revision(actor),requestId:x.id()}};},
 turn(x){const actor=x.user();x.enroll(actor);const b=x.act(actor,{action:'startPractice',expectedRevision:x.revision(actor)}).kunta.practice;return {actor,path:'/api/kunta/action',body:{action:'turn',battleId:b.id,turn:0,move:'attack',requestId:x.id()}};},
 terminalTurn(x){const actor=x.user();x.enroll(actor);let value=x.act(actor,{action:'startPractice',expectedRevision:x.revision(actor)});for(let i=0;i<3;i++){x.advance(401);const b=value.kunta.practice;value=x.act(actor,{action:'turn',battleId:b.id,turn:b.turn,move:'attack'});}x.advance(401);const b=value.kunta.practice;return {actor,path:'/api/kunta/action',body:{action:'turn',battleId:b.id,turn:b.turn,move:'attack',requestId:x.id()}};},
 abandon(x){const actor=x.user();x.enroll(actor);const b=x.act(actor,{action:'startPractice',expectedRevision:x.revision(actor)}).kunta.practice;return {actor,path:'/api/kunta/action',body:{action:'abandon',battleId:b.id,requestId:x.id()}};},
 lessonComplete(x){const actor=x.user();x.enroll(actor);x.missionFight(actor);return {actor,path:'/api/yinwei/missions/action',body:{action:'complete',missionId:1}};},
 duelInvite(x){const actor=x.user(),other=x.user();x.enroll(actor);x.enroll(other);x.scene(actor,'meditationRoom');x.scene(other,'meditationRoom');x.friends(actor,other);return {actor,path:'/api/yinwei/duels/action',body:{action:'invite',target:other,combatMode:'kunta',requestId:x.id()}};},
 duelAccept(x){const challenger=x.user(),actor=x.user();x.enroll(challenger);x.enroll(actor);x.scene(challenger,'meditationRoom');x.scene(actor,'meditationRoom');x.friends(challenger,actor);const duel=x.duel(challenger,{action:'invite',target:actor,combatMode:'kunta'}).duel;return {actor,path:'/api/yinwei/duels/action',body:{action:'accept',duelId:duel.id,requestId:x.id()}};},
 duelInput(x){const actor=x.user(),other=x.user();x.enroll(actor);x.enroll(other);x.scene(actor,'meditationRoom');x.scene(other,'meditationRoom');x.friends(actor,other);const duel=x.start(actor,other);return {actor,path:'/api/yinwei/duels/action',body:{action:'input',duelId:duel.id,sequence:1,input:{horizontal:1,jump:false,attack:true,skill:null},requestId:x.id()}};}
};
for(const [name,kind] of [['enroll','logout'],['equip','replacement'],['startPractice','expiry'],['turn','logout'],['terminalTurn','replacement'],['abandon','expiry'],['lessonComplete','replacement'],['duelInvite','expiry'],['duelAccept','replacement'],['duelInput','logout']]){
 test('slow '+name+' body cannot commit after exact original session '+kind,async t=>{
  const x=await fixture(t),operation=setup[name](x),login={account:operation.actor,...x.session(operation.actor)};
  const held=await x.slow(operation.path,login.cookie,operation.body);
  const replacement=await x.revoke(kind,login),before=x.snapshot();
  const result=await held.finish();
  assert.equal(result.status,401,'revoked or expired original Cookie must be rejected before gameplay writes');
  assert.equal(result.data.code,'AUTH_REQUIRED');assert.deepEqual(x.snapshot(),before,'no equipment, battle, nonce, completion ledger or growth changes');
  if(replacement&&name==='equip'){
   assert.equal(x.world.resolveSession(replacement.cookie).account,operation.actor);
   assert.equal((await x.api(operation.path,replacement.cookie,operation.body)).status,200,'new session can issue its own fresh authenticated request');
  }
 });
}
test('valid exact original session can finish a delayed enrollment body',async t=>{
 const x=await fixture(t),operation=setup.enroll(x),login=x.session(operation.actor),held=await x.slow(operation.path,login.cookie,operation.body);
 const result=await held.finish();assert.equal(result.status,200);assert.equal(result.data.kunta.account,operation.actor);assert.equal(result.data.kunta.bag.length,2);assert.equal(x.count('kunta_actions'),1);
});
