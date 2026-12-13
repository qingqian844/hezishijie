import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {dirname,join,relative,resolve,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Worker} from 'node:worker_threads';
import {createStore} from '../server/store.mjs';
import {CRAFT_MATERIALS,CRAFT_TASK_POLICY} from '../server/craft-catalog.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP,citizenState} from '../server/mission-catalog.mjs';

const project=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const temporary=join(project,'work/test-databases');
const rejected=(fn,code)=>assert.throws(fn,error=>error.code===code);

function fixture(t){
  mkdirSync(temporary,{recursive:true});const directory=mkdtempSync(join(temporary,'craft-task-')),filename=join(directory,'world.sqlite');let store=createStore({filename,now:()=>2000000000000});
  const db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=5000');
  t.after(()=>{db.close();store.close();const rel=relative(temporary,directory);assert.ok(rel&&!rel.startsWith('..')&&!isAbsolute(rel));rmSync(directory,{recursive:true,force:true});});
  function user(){return store.createUser({name:'隔离打造盒子',passwordHash:'scrypt$isolated-unused-test-hash'}).account;}
  // Explicit isolated preconditions, not a fresh-player passage through 1001–1018.
  // Materials are real inventory rows in this test DB and must actually be debited.
  function prepare(account,{supply=true,scene='1'}={}){
    const p=store.getProfile(account);p.scene=scene;p.visitOwner='';p.citizen=citizenState({xp:CITIZEN_LEVEL_XP[10],honor:0});
    p.inventory.items=supply?CRAFT_MATERIALS.flatMap(m=>Array.from({length:10},()=>[m.name,m.id,3])):[];
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);
    const prior=MISSIONS.slice(0,MISSIONS.findIndex(m=>m.id==='1019')).map(m=>m.id);
    const data={version:1,activeId:null,step:0,dialogueIndex:0,points:{},claimed:prior,acceptedAt:null,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}};
    db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at').run(account,JSON.stringify(data),2000000000000);
  }
  const snapshot=()=>JSON.stringify(['users','craft_receipts','mission_progress','mission_receipts'].map(table=>db.prepare('SELECT '+(table==='users'?'account,profile,created_at,updated_at':'*')+' FROM '+table+' ORDER BY rowid').all()));
  function accept(account){return store.missionAction(account,{action:'accept',missionId:'1019'});}
  function talk(account,index){return store.missionAction(account,{action:'dialogue',missionId:'1019',step:1,dialogueIndex:index});}
  function readyForCraft(account){accept(account);for(let i=0;i<3;i++)talk(account,i);assert.equal(store.getMissions(account).missions.active.step,2);}
  const craft=(account,recipeId='10276',requestId=randomUUID())=>store.craftItem(account,{recipeId,requestId});
  return {db,filename,user,prepare,snapshot,accept,talk,readyForCraft,craft,get store(){return store;},reopen(){store.close();store=createStore({filename,now:()=>2000000000000});}};
}

test('1019 uses the three ordered station dialogues then actual cap cost/output, with no hook reward and one original mission claim',t=>{
  const x=fixture(t),a=x.user();x.prepare(a,{scene:'coffee2'});rejected(()=>x.accept(a),'MISSION_SCENE');x.store.savePosition(a,{scene:'1'});x.accept(a);
  rejected(()=>x.talk(a,2),'MISSION_STEP');x.talk(a,0);x.talk(a,1);assert.equal(x.store.getMissions(a).missions.active.step,1);x.talk(a,2);
  // The original app step has sceneIds=[], so crafting away from station is legal.
  x.store.savePosition(a,{scene:'coffee2'});const before=x.store.getProfile(a),result=x.craft(a);
  assert.equal(result.missions.active.status,'ready');assert.equal(result.profile.coins,before.coins-100);assert.deepEqual(result.profile.citizen,before.citizen);
  assert.deepEqual(result.item,{id:'10276',name:'黑墨水',category:'caps',quantity:1});assert.deepEqual(result.consumed,{coins:100,materials:[{id:'71000008',quantity:2},{id:'71000014',quantity:3},{id:'71000017',quantity:2}]});
  assert.equal(result.craft.materials['71000008'],8);assert.equal(result.craft.materials['71000014'],7);assert.equal(result.craft.materials['71000017'],8);assert.equal(result.profile.inventory.caps.filter(row=>row[0]==='10276').length,1);
  const row=x.db.prepare('SELECT * FROM craft_receipts WHERE id=?').get(result.receiptId),detail=JSON.parse(row.data);assert.equal(detail.evidence.account,a);assert.equal(detail.evidence.revisionBefore,before.revision);assert.equal(detail.evidence.context.scene,'coffee2');assert.deepEqual(detail.missionPolicy,CRAFT_TASK_POLICY);
  assert.deepEqual(x.db.prepare('SELECT event_id,kind FROM mission_receipts WHERE account=?').all(a).map(r=>({...r})),[{event_id:'cap-craft:'+result.receiptId,kind:'capCraft'}]);
  const replayBefore=x.snapshot(),replay=x.store.craftItem(a,{recipeId:'10276',requestId:result.requestId});assert.equal(replay.replayed,true);assert.equal(replay.missions,undefined);assert.equal(x.snapshot(),replayBefore);
  const claim=x.store.missionAction(a,{action:'claim',missionId:'1019'});assert.equal(claim.reward.coins,120);assert.equal(claim.reward.honor,1100);assert.equal(claim.reward.xp,1100);assert.deepEqual(claim.reward.items,[]);assert.equal(claim.profile.coins,before.coins-100+120);
  const claimed=x.snapshot();rejected(()=>x.store.missionAction(a,{action:'claim',missionId:'1019'}),'MISSION_ALREADY_CLAIMED');assert.equal(x.snapshot(),claimed);
  x.reopen();assert.ok(x.store.getMissions(a).missions.claimed.includes('1019'));assert.equal(x.store.craftItem(a,{recipeId:'10276',requestId:result.requestId}).replayed,true);assert.equal(x.snapshot(),claimed);
});

test('reads, an earlier successful craft and its replay cannot retroactively complete the later 1019 app step',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);const before=x.snapshot();x.store.getCraft(a);x.store.craftCatalog();assert.equal(x.snapshot(),before);
  const early=x.craft(a);assert.equal(early.missions.active,null);assert.equal(x.db.prepare('SELECT count(*) n FROM mission_receipts WHERE kind=?').get('capCraft').n,0);
  x.readyForCraft(a);const pending=x.snapshot();assert.equal(x.store.craftItem(a,{recipeId:'10276',requestId:early.requestId}).replayed,true);assert.equal(x.snapshot(),pending);assert.equal(x.store.getMissions(a).missions.active.status,'active');
  rejected(()=>x.store.recordTrustedAction(a,'capCraft',{receiptId:early.receiptId}),'MISSION_EVIDENCE');assert.equal(x.snapshot(),pending);
  assert.equal(x.craft(a,'10277').missions.active.status,'ready');
});

test('crafting before the third dialogue creates a real hat but no task point; replay after dialogue does not repair it',t=>{
  const x=fixture(t),a=x.user();x.prepare(a);x.accept(a);x.talk(a,0);const early=x.craft(a);assert.equal(early.missions.active.step,1);assert.equal(early.missions.active.dialogueIndex,1);
  x.talk(a,1);x.talk(a,2);const before=x.snapshot();x.store.craftItem(a,{recipeId:'10276',requestId:early.requestId});assert.equal(x.snapshot(),before);assert.equal(x.store.getMissions(a).missions.active.step,2);
  assert.equal(x.craft(a,'10277').missions.active.status,'ready');
});

test('failed recipes, mismatched replay bodies and generic capCraft success cannot debit or advance 1019',t=>{
  const x=fixture(t),a=x.user();x.prepare(a,{supply:false});x.readyForCraft(a);const empty=x.snapshot();rejected(()=>x.craft(a),'CRAFT_MATERIALS_REQUIRED');assert.equal(x.snapshot(),empty);
  rejected(()=>x.store.recordTrustedAction(a,'specialAction',{action:'capCraft',receiptId:'pretend-craft',success:true}),'MISSION_EVIDENCE');assert.equal(x.snapshot(),empty);
  x.prepare(a);x.readyForCraft(a);const p=x.store.getProfile(a);p.coins=99;x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a);const poor=x.snapshot();rejected(()=>x.craft(a),'INSUFFICIENT_FUNDS');assert.equal(x.snapshot(),poor);
  p.coins=3000;x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a);const result=x.craft(a),committed=x.snapshot();rejected(()=>x.store.craftItem(a,{recipeId:'10277',requestId:result.requestId}),'CRAFT_REQUEST_CONFLICT');rejected(()=>x.craft(a),'ALREADY_OWNED');assert.equal(x.snapshot(),committed);
});

test('missing, foreign, legacy and committed new receipts cannot bypass the live same-database craft transaction',t=>{
  const x=fixture(t),a=x.user(),b=x.user();x.prepare(a);x.prepare(b);x.readyForCraft(a);const foreign=x.craft(b),before=x.snapshot();
  for(const receiptId of [randomUUID(),foreign.receiptId]){rejected(()=>x.store.recordTrustedAction(a,'capCraft',{receiptId}),'MISSION_EVIDENCE');assert.equal(x.snapshot(),before);}
  const own=x.craft(a);const committed=x.snapshot();rejected(()=>x.store.recordTrustedAction(a,'capCraft',{receiptId:own.receiptId}),'MISSION_EVIDENCE');assert.equal(x.snapshot(),committed);
  const detail=JSON.parse(x.db.prepare('SELECT data FROM craft_receipts WHERE id=?').get(own.receiptId).data);delete detail.evidence;delete detail.missionPolicy;x.db.prepare('UPDATE craft_receipts SET data=? WHERE id=?').run(JSON.stringify(detail),own.receiptId);
  const legacy=x.snapshot();x.store.getCraft(a);assert.equal(x.store.craftItem(a,{recipeId:'10276',requestId:own.requestId}).replayed,true);assert.equal(x.snapshot(),legacy);rejected(()=>x.store.recordTrustedAction(a,'capCraft',{receiptId:own.receiptId}),'MISSION_EVIDENCE');assert.equal(x.snapshot(),legacy);
});

test('tampered live recipe, actor, cost, input or output snapshots abort the real craft and leave all four stores intact',async t=>{
  const mutations=[
    ['receipt identity',"data=json_set(data,'$.receiptId','foreign-receipt')"],
    ['request identity',"data=json_set(data,'$.requestId','foreign-request')"],
    ['recipe identity',"recipe_id='10277'"],
    ['actor',"data=json_set(data,'$.evidence.account','9999999')"],
    ['currency cost',"data=json_set(data,'$.consumed.coins',0)"],
    ['material cost',"data=json_set(data,'$.consumed.materials[0].quantity',0)"],
    ['input revision',"data=json_set(data,'$.evidence.revisionBefore',999999)"],
    ['input material',"data=json_set(data,'$.evidence.before.materials.71000008',0)"],
    ['output digest',"data=json_set(data,'$.evidence.after.capsHash','not-the-produced-cap')"],
    ['output quantity',"data=json_set(data,'$.item.quantity',2)"],
    ['context',"data=json_set(data,'$.evidence.context.scene','garage')"],
    ['policy',"data=json_set(data,'$.missionPolicy.originalTriggerTiming','original-success')"]
  ];
  for(const [name,mutation] of mutations)await t.test(name,sub=>{const x=fixture(sub),a=x.user();x.prepare(a);x.readyForCraft(a);x.db.exec('CREATE TRIGGER tamper_craft AFTER INSERT ON craft_receipts BEGIN UPDATE craft_receipts SET '+mutation+' WHERE id=NEW.id; END');const before=x.snapshot();rejected(()=>x.craft(a),'MISSION_EVIDENCE');assert.equal(x.snapshot(),before);});
});

test('receipt insert, task receipt and final profile persistence failures all roll back; the same request can subsequently succeed',async t=>{
  for(const failure of ['business-receipt','mission-receipt','profile'])await t.test(failure,sub=>{
    const x=fixture(sub),a=x.user();x.prepare(a);x.readyForCraft(a);const body={recipeId:'10276',requestId:randomUUID()};
    const trigger=failure==='business-receipt'?"BEFORE INSERT ON craft_receipts":failure==='mission-receipt'?"BEFORE INSERT ON mission_receipts WHEN NEW.kind='capCraft'":"BEFORE UPDATE ON users WHEN EXISTS(SELECT 1 FROM mission_receipts WHERE kind='capCraft')";
    x.db.exec("CREATE TRIGGER fail_craft "+trigger+" BEGIN SELECT RAISE(ABORT,'injected craft transaction failure'); END");const before=x.snapshot();assert.throws(()=>x.store.craftItem(a,body),/injected craft transaction failure/);assert.equal(x.snapshot(),before);
    x.db.exec('DROP TRIGGER fail_craft');const result=x.store.craftItem(a,body);assert.equal(result.missions.active.status,'ready');assert.equal(x.db.prepare('SELECT count(*) n FROM craft_receipts').get().n,1);assert.equal(x.db.prepare("SELECT count(*) n FROM mission_receipts WHERE kind='capCraft'").get().n,1);
  });
});

async function twoWorkers(filename,account,bodies){
  const gate=new SharedArrayBuffer(4),view=new Int32Array(gate),moduleUrl=new URL('../server/store.mjs',import.meta.url).href;
  const code=`const {workerData,parentPort}=require('node:worker_threads');(async()=>{const {createStore}=await import(workerData.moduleUrl);const store=createStore({filename:workerData.filename,now:()=>2000000000000});parentPort.postMessage({ready:true});Atomics.wait(new Int32Array(workerData.gate),0,0);try{const result=store.craftItem(workerData.account,workerData.body);parentPort.postMessage({ok:true,receiptId:result.receiptId,replayed:result.replayed===true});}catch(error){parentPort.postMessage({ok:false,code:error.code,message:error.message});}finally{store.close();}})().catch(error=>{parentPort.postMessage({fatal:error.message});process.exitCode=1;});`;
  const workers=bodies.map(body=>new Worker(code,{eval:true,workerData:{filename,account,body,gate,moduleUrl}}));
  const timers=[];
  const jobs=workers.map(worker=>{let readyResolve,readyReject;const ready=new Promise((resolve,reject)=>{readyResolve=resolve;readyReject=reject;});const result=new Promise((resolve,reject)=>{const failure=error=>{readyReject(error);reject(error);};timers.push(setTimeout(()=>failure(Error('craft worker timed out')),10000));worker.on('message',message=>{if(message.ready)readyResolve();else if(message.fatal)failure(Error(message.fatal));else resolve(message);});worker.on('error',failure);worker.on('exit',code=>{if(code)failure(Error('craft worker exited '+code));});});result.catch(()=>{});return {ready,result};});
  try{await Promise.all(jobs.map(job=>job.ready));Atomics.store(view,0,1);Atomics.notify(view,0);return await Promise.all(jobs.map(job=>job.result));}finally{for(const timer of timers)clearTimeout(timer);await Promise.all(workers.map(worker=>worker.terminate()));}
}

test('two SQLite workers racing the same cap create one actual output, task receipt and debit',async t=>{
  const x=fixture(t),a=x.user();x.prepare(a);x.readyForCraft(a);const before=x.store.getProfile(a);const results=await twoWorkers(x.filename,a,[{recipeId:'10276',requestId:randomUUID()},{recipeId:'10276',requestId:randomUUID()}]);
  assert.equal(results.filter(row=>row.ok).length,1);assert.equal(results.filter(row=>row.code==='ALREADY_OWNED').length,1);assert.equal(x.store.getProfile(a).coins,before.coins-100);assert.equal(x.db.prepare('SELECT count(*) n FROM craft_receipts').get().n,1);assert.equal(x.db.prepare("SELECT count(*) n FROM mission_receipts WHERE kind='capCraft'").get().n,1);assert.equal(x.store.getMissions(a).missions.active.status,'ready');
});

test('two SQLite workers replaying the same request share the durable result without a later task hook',async t=>{
  const x=fixture(t),a=x.user();x.prepare(a);x.readyForCraft(a);const body={recipeId:'10276',requestId:randomUUID()},results=await twoWorkers(x.filename,a,[body,body]);assert.ok(results.every(row=>row.ok));assert.equal(results[0].receiptId,results[1].receiptId);assert.equal(results.filter(row=>row.replayed).length,1);assert.equal(x.db.prepare('SELECT count(*) n FROM craft_receipts').get().n,1);assert.equal(x.db.prepare("SELECT count(*) n FROM mission_receipts WHERE kind='capCraft'").get().n,1);
});
