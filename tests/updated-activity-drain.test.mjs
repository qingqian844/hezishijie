import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync,writeFileSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join,dirname,basename} from 'node:path';
import {WebSocket} from 'ws';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
import {createGameServer} from '../server/index.mjs';
import {createAntguardGame} from '../server/antguard-engine.mjs';

async function fixture(t){
 const directory=mkdtempSync(join(tmpdir(),'box-activity-drain-')),filename=join(directory,'world.sqlite'),marker=join(directory,'deploy-drain.json'),sockets=[];let time=Date.UTC(2026,9,19,4); // Manual summon: noon in Beijing.
 const challenge=fixtureChallenge();t.after(()=>challenge.close());
 const game=await createGameServer({captchaVerifier:challenge,dataFile:filename,now:()=>time,moderation:false,secureCookies:false,apiOptions:{now:()=>time,rateLimits:false}});await game.listen(0,'127.0.0.1');const origin='http://127.0.0.1:'+game.server.address().port,db=new DatabaseSync(filename,{readOnly:true});
 async function api(actor,module,body){const response=await fetch(origin+'/api/'+module,{method:body===undefined?'GET':'POST',headers:{...(actor?{Cookie:actor.cookie}:{}),...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,data:await response.json()};}
 async function user(name,scene){const password='Isolated-drain-20261019',response=await fetch(origin+'/api/register',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({name,password,confirmPassword:password,captcha:challenge.issue(time)})}),body=await response.json();assert.equal(response.status,201);const actor={account:body.profile.account,cookie:response.headers.get('set-cookie').split(';')[0]},socket=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:actor.cookie}}),packets=[];sockets.push(socket);socket.on('error',()=>{});socket.on('message',raw=>packets.push(JSON.parse(raw.toString())));async function wait(type,check=()=>true,from=0){const end=Date.now()+3000;while(Date.now()<end){const p=packets.slice(from).find(p=>p.type===type&&check(p));if(p)return p;await new Promise(r=>setTimeout(r,5));}assert.fail('WS '+type);}
 actor.join=async scene=>{const from=packets.length;socket.send(JSON.stringify({type:'join',scene,server:1}));return wait('presence',p=>p.self.scene===scene,from);};await wait('ready');await actor.join(scene);return actor;}
 const action=(actor,module,body)=>api(actor,module+'/action',{requestId:randomUUID(),...body}),read=(actor,module)=>api(actor,module);
 async function bhBody(actor,action,extra={}){const r=await read(actor,'bhcatch');assert.equal(r.status,200);const v=r.data.bhcatch;return {action,version:v.rules.version,requestId:randomUUID(),contextToken:v.contextToken,...(['start','fire','leave','lock','kick'].includes(action)?{roomId:v.room.id}:{}),...(['start','fire'].includes(action)?{roundId:v.room.roundId||null}:{}),...extra};}
 t.after(async()=>{for(const s of sockets)s.terminate();game.server.closeAllConnections();await game.close();db.close();const target=resolve(directory);assert.equal(dirname(target),resolve(tmpdir()));assert.ok(basename(target).startsWith('box-activity-drain-'));rmSync(target,{recursive:true,force:true});});
 return {game,db,user,api,action,read,bhBody,advance:ms=>time+=ms,profile:a=>game.store.getProfile(a.account),drain(){writeFileSync(marker,JSON.stringify({schema:1,expiresAt:Date.now()+600000}));},undrain(){unlinkSync(marker);},count:(table,where='',...args)=>db.prepare('SELECT COUNT(*) AS n FROM '+table+(where?' WHERE '+where:'')).get(...args).n};
}
const drained=r=>{assert.equal(r.status,503,JSON.stringify(r.data));assert.equal(r.data.code,'DEPLOYMENT_DRAIN');};

test('drain preserves antguard start/input/settlement receipts and existing controls, but admits no new run',async t=>{
 const x=await fixture(t),a=await x.user('灭蚁维护恢复','termitarium'),state=await x.read(a,'antguard'),version=state.data.antguard.rules.version,start={action:'start',version,requestId:randomUUID()},begun=await x.action(a,'antguard',start);assert.equal(begun.status,200);const runId=begun.data.operation.runId,game=createAntguardGame(begun.data.antguard.current.snapshot.seed,begun.data.antguard.current.snapshot),before=x.profile(a);x.drain();const replay=await x.action(a,'antguard',start);assert.equal(replay.status,200);assert.equal(replay.data.replayed,true);assert.equal(replay.data.operation.runId,runId);drained(await x.action(a,'antguard',{action:'start',version}));assert.equal(x.count('antguard_runs'),1);assert.equal((await x.action(a,'antguard',{action:'abandon',version,requestId:start.requestId,runId})).data.code,'ANTGUARD_REQUEST_CONFLICT');
 // Release controls after one burst. Repeating jumps on random layouts can outlive the test bound.
 let frame=0,last;
 while(['play','clear'].includes(game.state().mode)){const inputs=[];for(let i=0;i<state.data.antguard.rules.maxBatch;i++){if(!game.step(frame+i<180&&(frame+i)%30<10?12:0))break;inputs.push(frame+i<180&&(frame+i)%30<10?12:0);}assert.ok(inputs.length);x.advance(inputs.length*17);const body={action:'input',version,requestId:randomUUID(),runId,fromFrame:frame,inputs};last=await x.action(a,'antguard',body);assert.equal(last.status,200,JSON.stringify(last.data));frame=last.data.operation.frame;assert.equal(frame,game.state().frame);assert.equal(last.data.operation.score,game.state().score);assert.ok(frame<22000);}
 const settle={action:'settle',version,requestId:randomUUID(),runId},done=await x.action(a,'antguard',settle);assert.equal(done.status,200);const after=x.profile(a);assert.equal(after.coins,before.coins+done.data.operation.coins);const repeated=await x.action(a,'antguard',settle);assert.equal(repeated.status,200);assert.equal(repeated.data.replayed,true);assert.equal(repeated.data.operation.receiptId,done.data.operation.receiptId);assert.deepEqual(x.profile(a),after);assert.equal(x.count('antguard_runs',"status='settled'"),1);drained(await x.action(a,'antguard',{action:'start',version}));
});

test('drain blocks new bhcatch create/join/start, while exact old receipts, fire, claim and leave remain usable',async t=>{
 const x=await fixture(t),a=await x.user('捕捉维护房主','blackHole'),b=await x.user('捕捉维护队友','blackHole'),c=await x.user('捕捉维护旁观','blackHole'),create=await x.bhBody(a,'create'),room=await x.action(a,'bhcatch',create);assert.equal(room.status,200);const join=await x.bhBody(b,'join',{room:room.data.bhcatch.room.number});assert.equal((await x.action(b,'bhcatch',join)).status,200);const start=await x.bhBody(a,'start'),started=await x.action(a,'bhcatch',start);assert.equal(started.status,200);const before=x.profile(a);x.drain();for(const [actor,body]of [[a,create],[b,join],[a,start]]){const r=await x.action(actor,'bhcatch',body);assert.equal(r.status,200);assert.equal(r.data.replayed,true);}assert.equal(x.count('bhcatch_rooms'),1);
 for(const [actor,body]of [[c,await x.bhBody(c,'create')],[c,await x.bhBody(c,'join',{room:room.data.bhcatch.room.number})],[a,await x.bhBody(a,'start')]])drained(await x.action(actor,'bhcatch',body));
 const shot=await x.bhBody(a,'fire'),fired=await x.action(a,'bhcatch',shot);assert.equal(fired.status,200);assert.equal((await x.action(a,'bhcatch',shot)).data.replayed,true);assert.equal((await x.action(a,'bhcatch',{...shot,action:'start'})).data.code,'BHCATCH_REQUEST_CONFLICT');for(const actor of [b,a]){const left=await x.action(actor,'bhcatch',await x.bhBody(actor,'leave'));assert.equal(left.status,200);}assert.equal(x.count('bhcatch_rooms'),0);assert.equal((await x.action(a,'bhcatch',await x.bhBody(a,'claim'))).status,200);assert.equal(x.profile(a).coins,before.coins);assert.deepEqual(x.profile(a).inventory,before.inventory);
});

test('drain preserves committed world boss start/hit and ongoing KO settlement without admitting a new boss',async t=>{
 const x=await fixture(t),a=await x.user('巨蚊维护贡献','stonehenge');assert.equal((await x.action(a,'world-battles',{action:'camp-choose',camp:'konglong'})).status,200);await a.join('ditch');for(let n=0;n<2;n++)assert.equal((await x.action(a,'world-battles',{action:'boss-supply',weapon:'fireball'})).status,200);const start={action:'boss-start',requestId:randomUUID()},started=await x.action(a,'world-battles',start);assert.equal(started.status,200);x.drain();const replay=await x.action(a,'world-battles',start);assert.equal(replay.status,200);assert.equal(replay.data.replayed,true);drained(await x.action(a,'world-battles',{action:'boss-start'}));assert.equal((await x.action(a,'world-battles',{action:'boss-supply',weapon:'fireball',requestId:start.requestId})).data.code,'WORLD_BATTLE_REQUEST_CONFLICT');x.advance(5000);
 const hit={action:'boss-hit',bossId:started.data.worldBattles.boss.id,weapon:'fireball',requestId:randomUUID()},first=await x.action(a,'world-battles',hit);assert.equal(first.status,200);assert.equal((await x.action(a,'world-battles',hit)).data.replayed,true);for(let n=1;n<12;n++){x.advance(600);assert.equal((await x.action(a,'world-battles',{action:'boss-hit',bossId:hit.bossId,weapon:'fireball'})).status,200);}assert.equal((await x.read(a,'world-battles')).data.worldBattles.boss.state,'defeated');assert.equal(x.count('world_battle_awards'),1);assert.equal(x.profile(a).coins,2995);
});

test('drain preserves saolei join receipts and pass/leave cleanup, rejects a fresh player and never repeats an award',async t=>{
 const x=await fixture(t),a=await x.user('扫雷维护紫盔','boomzone'),b=await x.user('扫雷维护红盔','boomzone'),c=await x.user('扫雷维护新客','boomzone'),purple={action:'saolei-join',suit:'purple',requestId:randomUUID()},red={action:'saolei-join',suit:'red',requestId:randomUUID()};assert.equal((await x.action(a,'world-battles',purple)).status,200);const active=await x.action(b,'world-battles',red);assert.equal(active.status,200);const state=active.data.worldBattles.saolei;x.drain();for(const [actor,body]of [[a,purple],[b,red]]){const r=await x.action(actor,'world-battles',body);assert.equal(r.status,200);assert.equal(r.data.replayed,true);}drained(await x.action(c,'world-battles',{action:'saolei-join',suit:'purple'}));x.advance(700);const holder=state.holder===a.account?a:b,target=holder===a?b:a;assert.equal((await x.action(holder,'world-battles',{action:'saolei-pass',roundId:state.id,target:target.account})).status,200);for(const actor of [a,b])assert.equal((await x.action(actor,'world-battles',{action:'saolei-leave'})).status,200);assert.equal(x.count('world_battle_awards'),0);assert.equal((await x.read(a,'world-battles')).data.worldBattles.saolei.members.length,0);
});

test('trusted deployment drain prevents automatic saolei admission after timeout even through no-context sweep and presence hooks',async t=>{
 const x=await fixture(t),a=await x.user('扫雷自动维护紫','boomzone'),b=await x.user('扫雷自动维护红','boomzone');await x.action(a,'world-battles',{action:'saolei-join',suit:'purple'});const active=await x.action(b,'world-battles',{action:'saolei-join',suit:'red'});assert.equal(active.data.worldBattles.saolei.phase,'active');x.drain();x.advance(180001);x.game.store.sweepWorldBattles();assert.equal((await x.read(a,'world-battles')).data.worldBattles.saolei.phase,'rest');x.advance(5001);x.game.store.worldBattlePresenceChanged(a.account);let state=(await x.read(a,'world-battles')).data.worldBattles.saolei;assert.equal(state.phase,'waiting');assert.equal(state.members.length,2);assert.equal(state.id,null);x.game.realtime.updateProfile(x.profile(a));x.game.store.sweepWorldBattles();state=(await x.read(a,'world-battles')).data.worldBattles.saolei;assert.equal(state.phase,'waiting');assert.equal(x.count('world_battle_awards'),0);x.undrain();x.game.store.sweepWorldBattles();assert.equal((await x.read(a,'world-battles')).data.worldBattles.saolei.phase,'active','ordinary automatic start resumes only after the trusted marker ends');
});

test('drain is trusted context, never a body override, and does not bypass real sessions, scene or identity checks',async t=>{
 const x=await fixture(t),a=await x.user('维护认证灭蚁','termitarium'),b=await x.user('维护认证捕捉','blackHole'),c=await x.user('维护认证世界','stonehenge'),av=(await x.read(a,'antguard')).data.antguard.rules.version,bh=await x.bhBody(b,'create');assert.equal((await x.action(c,'world-battles',{action:'camp-choose',camp:'konglong'})).status,200);x.drain();
 assert.throws(()=>x.game.store.antguardAction(a.account,{action:'start',version:av,requestId:randomUUID()},{sessionId:x.game.store.resolveSession(b.cookie).sessionId,draining:true}),{code:'ANTGUARD_SESSION'});
 assert.equal((await x.action(a,'antguard',{action:'start',version:av,draining:false})).status,400);await a.join('coffee2');assert.equal((await x.action(a,'antguard',{action:'start',version:av})).data.code,'ANTGUARD_SCENE');assert.equal((await x.action(b,'bhcatch',{...bh,contextToken:randomUUID()})).data.code,'BHCATCH_IDENTITY_CHANGED');assert.equal((await x.action(b,'bhcatch',{...bh,draining:false})).status,400);assert.equal((await x.action(c,'world-battles',{action:'boss-start'})).data.code,'WORLD_BATTLE_SCOPE');assert.equal((await x.action(c,'world-battles',{action:'boss-start',draining:false})).status,400);assert.equal(x.count('antguard_runs'),0);assert.equal(x.count('bhcatch_rooms'),0);assert.equal(x.count('world_battle_rooms'),0);
});

test('draining suppresses the timed ditch encounter even with a verified equipped player; the same slot resumes after drain',async t=>{
 const x=await fixture(t),u=await x.user('海底维护','stonehenge');
 assert.equal((await x.action(u,'world-battles',{action:'camp-choose',camp:'tuzhu'})).status,200);
 await u.join('ditch');
 assert.equal((await x.action(u,'world-battles',{action:'boss-supply',weapon:'icebomb'})).status,200);
 const before=x.profile(u),feed={worldBattleAudience:x.game.realtime.worldBattleAudience};
 x.drain();x.advance(3*3600000);x.game.store.sweepWorldBattles(feed);
 assert.equal(x.game.store.getWorldBattles(u.account).worldBattles.boss,null);assert.deepEqual(before,x.profile(u));
 x.undrain();x.game.store.sweepWorldBattles(feed);
 const first=x.game.store.getWorldBattles(u.account).worldBattles.boss;
 assert.equal(first.state,'warning');assert.equal(first.arrival,'window');
 x.drain();x.advance(5000);x.game.store.sweepWorldBattles(feed);
 assert.equal(x.game.store.getWorldBattles(u.account).worldBattles.boss.state,'live');
 x.advance(180000);x.game.store.sweepWorldBattles(feed);
 assert.equal(x.game.store.getWorldBattles(u.account).worldBattles.boss.state,'escaped');
 assert.deepEqual(before,x.profile(u));assert.equal(x.count('world_battle_awards'),0);
});
