import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {dirname,join,relative,resolve,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {WebSocket} from 'ws';
import {fixtureChallenge} from './helpers/fixture-challenge.mjs';
import {createGameServer} from '../server/index.mjs';
import {CRAFT_MATERIALS} from '../server/craft-catalog.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP,citizenState} from '../server/mission-catalog.mjs';

const project=resolve(dirname(fileURLToPath(import.meta.url)),'..'),temporary=join(project,'work/test-databases');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function fixture(t){
  mkdirSync(temporary,{recursive:true});const directory=mkdtempSync(join(temporary,'craft-task-http-')),dataFile=join(directory,'world.sqlite');let game,origin;
  const sockets=[],challenge=fixtureChallenge();async function start(){game=await createGameServer({dataFile,captchaVerifier:challenge,apiOptions:{rateLimits:false}});const address=await game.listen(0,'127.0.0.1');origin='http://127.0.0.1:'+address.port;}await start();
  const db=new DatabaseSync(dataFile);db.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000');
  t.after(async()=>{for(const socket of sockets)socket.terminate();db.close();await game.close();const rel=relative(temporary,directory);assert.ok(rel&&!rel.startsWith('..')&&!isAbsolute(rel));rmSync(directory,{recursive:true,force:true});});
  async function request(path,{method='GET',body,cookie,requestOrigin=origin}={}){const response=await fetch(origin+path,{method,headers:{Origin:requestOrigin,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
  async function register(name='真实隔离打造玩家'){const password=randomBytes(24).toString('base64url'),result=await request('/api/register',{method:'POST',body:{name,password,captcha:challenge.issue()}});assert.equal(result.status,201);return {account:result.body.profile.account,cookie:result.cookie};}
  // Only these isolated test preconditions are synthetic. We do not manufacture
  // a craft result, business receipt, current task point or reward claim.
  function prepare(actor,{supply=true,scene='1'}={}){const p=game.store.getProfile(actor.account);p.scene=scene;p.visitOwner='';p.citizen=citizenState({xp:CITIZEN_LEVEL_XP[10],honor:0});p.inventory.items=supply?CRAFT_MATERIALS.flatMap(m=>Array.from({length:10},()=>[m.name,m.id,3])):[];db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),actor.account);
    const claimed=MISSIONS.slice(0,MISSIONS.findIndex(m=>m.id==='1019')).map(m=>m.id),data={version:1,activeId:null,step:0,dialogueIndex:0,points:{},claimed,acceptedAt:null,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}};db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at').run(actor.account,JSON.stringify(data),Date.now());}
  async function connection(actor){const packets=[],socket=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:actor.cookie}});sockets.push(socket);socket.on('message',raw=>packets.push(JSON.parse(raw.toString())));socket.on('error',()=>{});
    async function wait(type,predicate=()=>true,from=0){const until=Date.now()+4000;while(Date.now()<until){const packet=packets.slice(from).find(row=>row.type===type&&predicate(row));if(packet)return packet;await sleep(10);}throw Error('Timed out waiting for '+type);}
    async function join(scene='1'){const from=packets.length;socket.send(JSON.stringify({type:'join',scene,server:1}));return wait('presence',packet=>packet.self.scene===scene&&packet.self.server===1,from);}
    await wait('ready');return {packets,wait,join,socket};}
  const task=(actor,body)=>request('/api/missions/action',{method:'POST',cookie:actor.cookie,body});
  async function acceptAndTalk(actor){const accepted=await task(actor,{action:'accept',missionId:'1019'});assert.equal(accepted.status,200);for(let i=0;i<3;i++){const reply=await task(actor,{action:'dialogue',missionId:'1019',step:1,dialogueIndex:i});assert.equal(reply.status,200);}assert.equal((await request('/api/missions',{cookie:actor.cookie})).body.missions.active.step,2);}
  const snapshot=()=>JSON.stringify(['users','craft_receipts','mission_progress','mission_receipts'].map(table=>db.prepare('SELECT '+(table==='users'?'account,profile,created_at,updated_at':'*')+' FROM '+table+' ORDER BY rowid').all()));
  return {db,request,register,prepare,connection,task,acceptAndTalk,snapshot,get game(){return game;},async restart(){for(const socket of sockets)socket.terminate();await game.close();await start();}};
}

test('formal Cookie/HTTP/WS path reads all three 1019 dialogues, crafts away from station, synchronizes private result and claims once across restart',async t=>{
  const x=await fixture(t),a=await x.register('隔离任务打造甲'),b=await x.register('隔离任务打造乙');x.prepare(a);const wa=await x.connection(a),wb=await x.connection(b);await wa.join();await wb.join('coffee2');
  await x.acceptAndTalk(a);await wa.join('coffee2');const before=x.game.store.getProfile(a.account),readBefore=x.snapshot();assert.equal((await x.request('/api/craft',{cookie:a.cookie})).status,200);const catalog=await x.request('/api/craft/catalog');assert.equal(catalog.body.rules.missionPolicy.originalTriggerTiming,null);assert.equal(catalog.body.rules.missionPolicy.trigger,'successful-server-craft');assert.equal(x.snapshot(),readBefore);
  const body={recipeId:'10276',requestId:randomUUID()},first=await x.request('/api/craft/make',{method:'POST',cookie:a.cookie,body});assert.equal(first.status,200);assert.equal(first.body.missions.active.id,'1019');assert.equal(first.body.missions.active.status,'ready');assert.equal(first.body.profile.account,a.account);assert.equal(first.body.profile.scene,'coffee2');assert.equal(first.body.profile.coins,before.coins-100);assert.deepEqual(first.body.profile.citizen,before.citizen);assert.equal(first.body.craft.materials['71000008'],8);assert.equal(first.body.craft.materials['71000014'],7);assert.equal(first.body.craft.materials['71000017'],8);
  await wa.wait('account-profile',packet=>packet.profile.revision>=first.body.profile.revision&&packet.profile.coins===first.body.profile.coins);assert.equal(wb.packets.some(packet=>packet.type==='account-profile'&&packet.profile.account===a.account),false);
  const committed=x.snapshot(),again=await x.request('/api/craft/make',{method:'POST',cookie:a.cookie,body});assert.equal(again.status,200);assert.equal(again.body.replayed,true);assert.equal(again.body.receiptId,first.body.receiptId);assert.equal(again.body.missions,undefined);assert.equal(x.snapshot(),committed);
  const other=await x.request('/api/craft/make',{method:'POST',cookie:b.cookie,body});assert.equal(other.status,409);assert.equal(other.body.code,'CRAFT_MATERIALS_REQUIRED');assert.equal(x.snapshot(),committed);
  const claim=await x.task(a,{action:'claim',missionId:'1019'});assert.equal(claim.status,200);assert.equal(claim.body.reward.coins,120);assert.equal(claim.body.reward.honor,1100);assert.equal(claim.body.reward.xp,1100);assert.deepEqual(claim.body.reward.items,[]);assert.equal(claim.body.profile.coins,before.coins-100+120);
  const claimed=x.snapshot();assert.equal((await x.task(a,{action:'claim',missionId:'1019'})).body.code,'MISSION_ALREADY_CLAIMED');assert.equal(x.snapshot(),claimed);assert.equal(x.db.prepare("SELECT count(*) n FROM mission_receipts WHERE account=? AND kind='capCraft'").get(a.account).n,1);
  const profilesBeforeRestart=x.db.prepare('SELECT account,profile,created_at,updated_at FROM users ORDER BY rowid').all();
  const receiptsBeforeRestart=JSON.stringify(['craft_receipts','mission_progress','mission_receipts'].map(table=>x.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()));
  await x.restart();
  // Both joined sockets close through realtime.remove -> save(c,true). This
  // existing event persists the same position and increments revision once.
  // Permit exactly that increment and updated_at, preserving every other
  // profile field, the wallet/inventory/citizen state and both receipt tables.
  for(const previous of profilesBeforeRestart){const current=x.db.prepare('SELECT profile,created_at,updated_at FROM users WHERE account=?').get(previous.account),beforeProfile=JSON.parse(previous.profile),afterProfile=JSON.parse(current.profile);assert.equal(afterProfile.revision,beforeProfile.revision+1);assert.ok(current.updated_at>=previous.updated_at);assert.equal(current.created_at,previous.created_at);assert.deepEqual({...afterProfile,revision:beforeProfile.revision},beforeProfile);}
  assert.equal(JSON.stringify(['craft_receipts','mission_progress','mission_receipts'].map(table=>x.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all())),receiptsBeforeRestart);
  const restarted=x.snapshot(),session=await x.request('/api/session',{cookie:a.cookie});assert.equal(session.status,200);assert.equal(session.body.profile.coins,claim.body.profile.coins);const missions=await x.request('/api/missions',{cookie:a.cookie});assert.ok(missions.body.missions.claimed.includes('1019'));assert.equal((await x.request('/api/craft/make',{method:'POST',cookie:a.cookie,body})).body.replayed,true);assert.equal(x.snapshot(),restarted);
});

test('HTTP identities, fields, premature claim and dialogue order reject fake task success; early craft/replay cannot later grant a task point',async t=>{
  const x=await fixture(t),a=await x.register();x.prepare(a,{scene:'coffee2'});const body={recipeId:'10276',requestId:randomUUID()},before=x.snapshot();
  assert.equal((await x.request('/api/craft/make',{method:'POST',body})).status,401);assert.equal((await x.request('/api/craft/make',{method:'POST',cookie:a.cookie,body,requestOrigin:'https://foreign.invalid'})).status,403);
  for(const extra of [{account:'9999999'},{owner:'9999999'},{coins:0},{success:true},{receiptId:'fake'},{missionId:'1019'}])assert.equal((await x.request('/api/craft/make',{method:'POST',cookie:a.cookie,body:{...body,...extra}})).status,400);
  assert.equal((await x.task(a,{action:'accept',missionId:'1019'})).body.code,'MISSION_SCENE');assert.equal(x.snapshot(),before);
  const early=await x.request('/api/craft/make',{method:'POST',cookie:a.cookie,body});assert.equal(early.status,200);assert.equal(early.body.missions.active,null);const wa=await x.connection(a);await wa.join();
  assert.equal((await x.task(a,{action:'accept',missionId:'1019'})).status,200);assert.equal((await x.task(a,{action:'dialogue',missionId:'1019',step:1,dialogueIndex:2})).body.code,'MISSION_STEP');assert.equal((await x.task(a,{action:'claim',missionId:'1019'})).body.code,'MISSION_INCOMPLETE');assert.equal((await x.task(a,{action:'complete',missionId:'1019',success:true,points:{'app_gongminCompose_1':1}})).status,400);
  for(let i=0;i<3;i++)assert.equal((await x.task(a,{action:'dialogue',missionId:'1019',step:1,dialogueIndex:i})).status,200);const pending=x.snapshot();assert.equal((await x.request('/api/craft/make',{method:'POST',cookie:a.cookie,body})).body.replayed,true);assert.equal((await x.request('/api/missions',{cookie:a.cookie})).body.missions.active.status,'active');assert.equal(x.snapshot(),pending);
  const replies=await Promise.all(Array.from({length:5},()=>x.request('/api/craft/make',{method:'POST',cookie:a.cookie,body:{recipeId:'10277',requestId:body.requestId}})));assert.ok(replies.every(reply=>reply.body.code==='CRAFT_REQUEST_CONFLICT'));assert.equal(x.snapshot(),pending);
  const next={recipeId:'10277',requestId:randomUUID()},duplicates=await Promise.all(Array.from({length:5},()=>x.request('/api/craft/make',{method:'POST',cookie:a.cookie,body:next})));assert.ok(duplicates.every(reply=>reply.status===200));assert.equal(new Set(duplicates.map(reply=>reply.body.receiptId)).size,1);assert.equal(duplicates.filter(reply=>reply.body.replayed).length,4);assert.equal(x.db.prepare("SELECT count(*) n FROM mission_receipts WHERE account=? AND kind='capCraft'").get(a.account).n,1);
});

test('a real HTTP craft whose final profile persistence fails rolls back the hat, both receipts and ready task; retry uses the same nonce',async t=>{
  const x=await fixture(t),a=await x.register();x.prepare(a);const wa=await x.connection(a);await wa.join();await x.acceptAndTalk(a);const body={recipeId:'10278',requestId:randomUUID()};
  x.db.exec("CREATE TRIGGER fail_craft_profile BEFORE UPDATE ON users WHEN EXISTS(SELECT 1 FROM mission_receipts WHERE kind='capCraft') BEGIN SELECT RAISE(ABORT,'isolated craft persistence failure'); END");const before=x.snapshot(),failed=await x.request('/api/craft/make',{method:'POST',cookie:a.cookie,body});assert.equal(failed.status,500);assert.equal(x.snapshot(),before);assert.equal(x.game.store.getMissions(a.account).missions.active.status,'active');
  x.db.exec('DROP TRIGGER fail_craft_profile');const success=await x.request('/api/craft/make',{method:'POST',cookie:a.cookie,body});assert.equal(success.status,200);assert.equal(success.body.profile.coins,2800);assert.equal(success.body.missions.active.status,'ready');assert.equal(x.db.prepare('SELECT count(*) n FROM craft_receipts').get().n,1);assert.equal(x.db.prepare("SELECT count(*) n FROM mission_receipts WHERE kind='capCraft'").get().n,1);assert.equal(success.body.profile.inventory.caps.filter(row=>row[0]==='10278').length,1);
});

// Fund only the isolated actor's coin balance, then use the real exchange and
// two independent purchase paths. No prebuilt receipt or completed task.
async function fundCraft(x,actor,quantity=300){
  const p=x.game.store.getProfile(actor.account);
  p.coins+=quantity*1000;
  x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),actor.account);
  const exchange=await x.request('/api/box-crystals/exchange',{method:'POST',cookie:actor.cookie,
    body:{quantity,coinsPerCrystal:1000,requestId:randomUUID()}});
  assert.equal(exchange.status,200);
  return exchange.body;
}
const quote=(recipeId,price,requestId=randomUUID())=>({recipeId,price,currency:'crystals',requestId});
const pay=(x,actor,body)=>x.request('/api/craft/buy',{method:'POST',cookie:actor.cookie,body});
const walletLog=x=>JSON.stringify(['box_crystal_wallets','box_crystal_shop_receipts'].map(table=>x.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()));

test('craft counter buys all five finished caps at 39/69 without materials, even after restart or simultaneous retry',async t=>{
  const x=await fixture(t),a=await x.register('打造成品甲'),b=await x.register('打造成品乙');
  x.prepare(a,{supply:false});
  const data=await fundCraft(x,a),firstBody=quote('10276',39);
  const before=await x.request('/api/craft',{cookie:a.cookie});
  assert.equal(before.body.boxCrystals.balance,300);
  assert.equal(before.body.craft.recipes.some(row=>row.canCraft),false);
  const results=await Promise.all(Array.from({length:4},()=>pay(x,a,firstBody)));
  assert.ok(results.every(row=>row.status===200));
  assert.equal(results.filter(row=>!row.body.replayed).length,1);
  const receipt=results[0].body.receipt;
  assert.equal(new Set(results.map(row=>row.body.receipt.id)).size,1);
  assert.equal(receipt.crystalsSpent,39);assert.equal(receipt.balanceAfter,261);
  assert.equal(results[0].body.item.source,'citizenCraft');
  assert.equal((await pay(x,b,firstBody)).body.code,'BOX_CRYSTAL_INSUFFICIENT');
  let remaining=261;
  for(const [id,price] of [['10277',39],['10310',39],['10278',69],['10311',69]]){
    const r=await pay(x,a,quote(id,price));assert.equal(r.status,200);
    remaining-=price;assert.equal(r.body.boxCrystals.balance,remaining);
    assert.equal(r.body.craft.recipes.find(row=>row.id===id).owned,true);
    assert.equal(r.body.profile.coins,data.profile.coins);
    assert.deepEqual(r.body.profile.inventory.items,data.profile.inventory.items);
  }
  assert.equal(remaining,45);assert.equal(x.db.prepare('SELECT count(*) n FROM craft_receipts').get().n,0);
  assert.equal(x.db.prepare('SELECT count(*) n FROM box_crystal_shop_receipts').get().n,5);
  assert.equal(x.game.store.getProfile(a.account).inventory.caps.length,data.profile.inventory.caps.length+5);
  await x.restart();const log=walletLog(x),snap=x.snapshot(),again=await pay(x,a,firstBody);
  assert.equal(again.body.replayed,true);assert.equal(again.body.receipt.id,receipt.id);
  assert.equal(again.body.boxCrystals.balance,45);assert.ok(again.body.craft.recipes.every(row=>row.owned));
  assert.equal((await pay(x,a,quote('10276',39))).body.code,'ALREADY_OWNED');
  assert.equal(walletLog(x),log);assert.equal(x.snapshot(),snap);
});

test('crystal checkout is not an alternative proof for 1019; the later material recipe alone qualifies',async t=>{
  const x=await fixture(t),a=await x.register();x.prepare(a);await fundCraft(x,a);
  const wa=await x.connection(a);await wa.join();await x.acceptAndTalk(a);
  const original=x.game.store.getProfile(a.account),body=quote('10276',39),shop=await pay(x,a,body);
  assert.equal(shop.status,200);
  await wa.wait('account-profile',packet=>packet.profile.inventory.caps.some(row=>row[0]==='10276'));
  assert.deepEqual(shop.body.profile.inventory.items,original.inventory.items);
  assert.equal(x.game.store.getMissions(a.account).missions.active.status,'active');
  assert.equal(x.db.prepare("SELECT count(*) n FROM mission_receipts WHERE kind='capCraft'").get().n,0);
  const make=requestId=>x.request('/api/craft/make',{method:'POST',cookie:a.cookie,body:{recipeId:'10277',requestId}});
  assert.equal((await make(body.requestId)).body.code,'CRAFT_REQUEST_CONFLICT');
  const forged=await pay(x,a,quote('10277',39,body.requestId));assert.equal(forged.status,409);
  const real=await make(randomUUID());assert.equal(real.status,200);assert.equal(real.body.missions.active.status,'ready');
  assert.equal(real.body.profile.coins,original.coins-100);
  assert.equal((await pay(x,a,quote('10310',39,real.body.requestId.toUpperCase()))).body.code,'CRAFT_REQUEST_CONFLICT');
  assert.equal((await pay(x,a,quote('10277',39))).body.code,'ALREADY_OWNED');
  assert.equal(x.game.store.getBoxCrystals(a.account).boxCrystals.balance,261);
});

test('direct cap price, currency and actor cannot be supplied by visitors; persistence failure rolls back charge and retry identity',async t=>{
  const x=await fixture(t),a=await x.register();x.prepare(a);
  const exchange=await fundCraft(x,a),body=quote('10278',69),before=x.snapshot(),log=walletLog(x);
  for(const extra of [{currency:'coins'},{price:39},{price:'69'},{price:0},{recipeId:'10053'},
      {requestId:'bad'},{requestId:exchange.receipt.requestId},{account:a.account},{materials:[]},{itemId:'10278'}]){
    const failed=await pay(x,a,{...body,...extra});assert.ok([400,404,409].includes(failed.status));
  }
  assert.equal((await x.request('/api/craft/buy?price=1',{method:'POST',cookie:a.cookie,body})).status,400);
  x.db.exec("CREATE TRIGGER deny_finish BEFORE INSERT ON box_crystal_shop_receipts BEGIN SELECT RAISE(ABORT,'test shop write failure'); END");
  assert.equal((await pay(x,a,body)).status,500);
  assert.equal(x.snapshot(),before);assert.equal(walletLog(x),log);
  x.db.exec('DROP TRIGGER deny_finish');
  const success=await pay(x,a,body);assert.equal(success.status,200);assert.equal(success.body.boxCrystals.balance,231);
});
