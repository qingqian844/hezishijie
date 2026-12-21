import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spiritTrialHttpFixture,plain} from './helpers/spirit-trial-http-fixture.mjs';

const project=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const workspace=resolve(project,'../..');
const runStartedAt=Date.now();
const runtimePaths=['server/spirit-store.mjs','server/spirit-catalog.mjs','server/mission-store.mjs','server/store.mjs','server/api.mjs','server/index.mjs','server/realtime.mjs'];
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const before=Object.fromEntries(runtimePaths.map(path=>[path,hash(resolve(project,path))]));
const report={scope:'1014 step 1 ordered dialogues -> actual owned spirit trial victory -> step 3 only',model:'gpt-6.1-sol',reasoningEffort:'ultra',fixturePreconditions:'Only LV9 and thirteen previously claimed missions are seeded; no active 1014, task point, owned spirit, fight/result/receipt or reward is seeded.',clock:'Real server Date.now; actual 5 second egg hatch waits; no clock injection',browserAcceptance:false,fullMission1014ClaimVerified:false,treasureVerified:false,formalClientDomVerified:false,cases:[],naturalHatches:[],scopeLimits:['These cases do not verify original missing spriteTrial_eagle SWF combat rules.','No browser rendering, complete new-user task chain, spirit treasure or full 1014 claim is asserted.','Server rollback is owned by the separate store unit tests.']};
after(()=>{
  const current=Object.fromEntries(runtimePaths.map(path=>[path,hash(resolve(project,path))]));
  report.runtimeSources={before,after:current,unchanged:runtimePaths.every(path=>before[path]===current[path])};
  report.passedCaseCount=report.cases.filter(row=>row.passed).length;
  report.expectedCaseCount=4;
  report.elapsedMs=Date.now()-runStartedAt;
  const directory=resolve(workspace,'work');mkdirSync(directory,{recursive:true});
  writeFileSync(resolve(directory,'episode2-spirit-trial-task-http-report-20261007.json'),JSON.stringify(report,null,2)+'\n');
  assert.equal(report.runtimeSources.unchanged,true,'Runtime sources changed during formal HTTP/WS tests');
});
function record(name,detail){report.cases.push({name,passed:true,...detail});}
async function ready(t,{both=false}={}){
  const x=await spiritTrialHttpFixture(t);x.prepare1014(x.a);
  const wa=await x.connect(x.a),wb=await x.connect(x.b);await wa.join();await wb.join();
  if(both)x.prepare1014(x.b);
  await x.begin1014(x.a);
  if(both)await x.begin1014(x.b);
  return {...x,wa,wb};
}
async function naturalSpirit(x,user=x.a){const born=await x.hatch(user);report.naturalHatches.push({species:born.row.id,elapsedMs:born.elapsedMs,serverStartedAt:born.egg.startedAt,serverReadyAt:born.egg.readyAt,requiredElapsedMs:born.egg.readyAt-born.egg.startedAt});return born.row;}
function completion(data,row){
  const fight=data.spirits.fight,receipt=fight.trialCompletion;
  assert.equal(fight.mode,'trial');assert.equal(fight.status,'won');assert.ok(receipt);
  assert.ok(receipt.receiptId);assert.equal(receipt.fightId,fight.fightId);assert.equal(receipt.instanceId,row.instanceId);
  assert.equal(receipt.result,'won');assert.equal(receipt.rulesVersion,'local-spirit-trial-result-v1');assert.deepEqual(receipt.reward,fight.reward);assert.ok(Number.isSafeInteger(receipt.completedAt));
  const hour=new Date(fight.startedAt+8*3600000).getUTCHours();
  const doubled=['spiritRoom','spriteTrial'].includes(fight.trialOrigin.context.scene)&&hour>=13&&hour<17;
  assert.equal(fight.trialOrigin.xpRate,doubled?2:1);
  // The second real win can now cross LV2, even across an event boundary.
  const xp=doubled?30:15,total=row.xp+xp,level=total>=40?2:1;
  const saved=data.profile.inventory.spirits.find(s=>s.instanceId===row.instanceId);
  assert.equal(saved.xp,total);assert.equal(saved.level,level);
  assert.deepEqual(receipt.reward,{coins:5,xp,levels:level-row.level,limited:false});
  return receipt;
}
function countTrialReceipts(snapshot){return snapshot.missionReceipts.filter(row=>row.kind==='spiritTrial').length;}
const withoutRevision=profile=>{const result=plain(profile);delete result.revision;return result;};

test('real Cookie/HTTP/own WS dialogues and naturally hatched spirit win a trial, persist one typed result and only advance 1014 to step 3 across restart',async t=>{
  const x=await ready(t),otherBefore=x.snapshot(x.b),row=await naturalSpirit(x);
  const beforeFight=x.profile(x.a),started=await x.startFight(x.a,row.instanceId);
  assert.equal(started.spirits.fight.status,'active');assert.equal(x.missionState(x.a).step,1);
  const beforeAlias=x.snapshot(x.a),alias=await x.wa.join('spiritRoom','');assert.equal(alias.self.owner,x.a.account);assert.deepEqual(x.snapshot(x.a),beforeAlias);
  const result=await x.win(x.a,started),receipt=completion(result.data,row);
  assert.equal(receipt.taskEligible,true);
  assert.ok(result.moves.includes('attack'));assert.ok(result.moves.includes('heal'));assert.ok(result.moves.includes('element'));
  const mission=await x.ok(x.a,'/api/missions');assert.equal(mission.missions.active.id,'1014');assert.equal(mission.missions.active.step,3);assert.equal(mission.missions.active.status,'active');
  assert.equal(mission.missions.active.requirements.find(p=>p.point==='app_spriteTreasure_*').current,0);
  const committed=x.snapshot(x.a);assert.equal(committed.trialStarts.length,1);assert.equal(committed.trialResults.length,1);assert.equal(countTrialReceipts(committed),1);
  assert.equal(committed.trialStarts[0].account,x.a.account);assert.equal(committed.trialStarts[0].fight_id,receipt.fightId);assert.equal(committed.trialResults[0].account,x.a.account);assert.equal(committed.trialResults[0].instance_id,row.instanceId);assert.equal(committed.trialResults[0].receipt_id,receipt.receiptId);assert.deepEqual(JSON.parse(committed.trialResults[0].detail).completion,receipt);
  assert.equal(committed.missionReceipts.find(r=>r.kind==='spiritTrial').event_id,receipt.receiptId);
  assert.equal(committed.profile.coins,beforeFight.coins+receipt.reward.coins);assert.equal(committed.profile.inventory.spirits.find(s=>s.instanceId===row.instanceId).xp,row.xp+receipt.reward.xp);
  assert.deepEqual(committed.profile.citizen,beforeFight.citizen);assert.deepEqual(x.snapshot(x.b),otherBefore);
  await x.wa.wait('account-profile',packet=>packet.profile.account===x.a.account&&packet.profile.revision>=result.data.profile.revision&&packet.profile.coins===committed.profile.coins);
  assert.equal(x.wb.log.some(packet=>packet.type==='account-profile'&&packet.profile.account===x.a.account),false);
  const premature=await x.task(x.a,{action:'claim',missionId:'1014'});assert.equal(premature.status,409);assert.equal(premature.data.code,'MISSION_INCOMPLETE');assert.deepEqual(x.snapshot(x.a),committed);
  const read=await x.ok(x.a,'/api/spirits');assert.deepEqual(read.spirits.fight.trialCompletion,receipt);assert.deepEqual(x.snapshot(x.a),committed);
  const otherCommitted=x.snapshot(x.b);await x.restart();
  const restarted=x.snapshot(x.a),otherRestarted=x.snapshot(x.b);
  assert.equal(restarted.profile.revision,committed.profile.revision+1);assert.deepEqual(withoutRevision(restarted.profile),withoutRevision(committed.profile));
  assert.equal(otherRestarted.profile.revision,otherCommitted.profile.revision+1);assert.deepEqual(withoutRevision(otherRestarted.profile),withoutRevision(otherCommitted.profile));
  for(const key of ['spiritState','trialStarts','trialResults','missionProgress','missionReceipts']){assert.deepEqual(restarted[key],committed[key]);assert.deepEqual(otherRestarted[key],otherCommitted[key]);}
  assert.equal((await x.ok(x.a,'/api/session')).profile.account,x.a.account);
  assert.deepEqual((await x.ok(x.a,'/api/spirits')).spirits.fight.trialCompletion,receipt);
  assert.equal((await x.ok(x.a,'/api/missions')).missions.active.step,3);assert.deepEqual(x.snapshot(x.a),restarted);
  record('normal-flow-and-persistence',{typedResultVerified:true,ownedNaturalHatchVerified:true,step3Verified:true,otherAccountUnchanged:true,privateWsProfileVerified:true,explicitBlankOwnerWsJoinVerified:true,realSqliteRestartVerified:true,reward:receipt.reward,attackHealElementVerified:true});
});

test('losing delivery of the already committed final HTTP response and retrying it or GET never repeat coins, XP or task evidence',async t=>{
  const x=await ready(t),row=await naturalSpirit(x),beforeFight=x.profile(x.a);
  const pending=await x.fightUntilLast(x.a,await x.startFight(x.a,row.instanceId));
  // Actual HTTP commits the final move; its body is cancelled before parsing.
  // No fake completion or fabricated game ticket is used.
  await x.discardTurnResponse(x.a,pending.finalBody);
  const committed=x.snapshot(x.a);assert.equal(committed.trialResults.length,1);assert.equal(countTrialReceipts(committed),1);
  const response=await x.api(x.a,'/api/spirits');assert.equal(response.status,200);const receipt=completion(response.data,row);
  assert.equal(receipt.taskEligible,true);
  assert.equal(committed.profile.coins,beforeFight.coins+receipt.reward.coins);
  for(let i=0;i<3;i++){
    const retry=await x.action(x.a,pending.finalBody);assert.equal(retry.status,409);assert.equal(retry.data.code,'FIGHT_FINISHED');
    assert.deepEqual((await x.ok(x.a,'/api/spirits')).spirits.fight.trialCompletion,receipt);
    assert.equal((await x.ok(x.a,'/api/missions')).missions.active.step,3);assert.deepEqual(x.snapshot(x.a),committed);
  }
  record('discarded-final-response-and-idempotency',{actualHttpBodyDiscarded:true,discardedDeliveryVerified:true,retryCount:3,snapshotUnchanged:true,receiptId:receipt.receiptId});
});

test('Cookie, Origin, account and instance isolation reject forged trial success without changing either account',async t=>{
  const x=await ready(t,{both:true}),[aSpirit,bSpirit]=await Promise.all([naturalSpirit(x,x.a),naturalSpirit(x,x.b)]);
  const started=await x.startFight(x.a,aSpirit.instanceId),beforeA=x.snapshot(x.a),beforeB=x.snapshot(x.b);
  const attack=x.turnBody(started.spirits.fight,'attack');
  const anonymous=await x.action(null,attack);assert.equal(anonymous.status,401);
  const foreign=await x.action(x.a,attack,{headers:{Origin:'https://foreign.invalid'}});assert.equal(foreign.status,403);
  for(const extra of [{success:true},{result:'won'},{reward:{coins:999999}},{instanceId:bSpirit.instanceId},{account:x.b.account},{trialCompletion:{receiptId:'fake'}}]){
    const forged=await x.action(x.a,{...attack,...extra});assert.equal(forged.status,400);assert.equal(forged.data.code,'SPIRIT_FIELDS');
  }
  const foreignOwned=await x.action(x.b,{action:'startFight',instanceId:aSpirit.instanceId,mode:'trial'});assert.equal(foreignOwned.status,404);assert.equal(foreignOwned.data.code,'SPIRIT_NOT_OWNED');
  const foreignFight=await x.action(x.b,attack);assert.equal(foreignFight.status,404);assert.equal(foreignFight.data.code,'FIGHT_NOT_FOUND');
  for(const action of ['trial','treasure']){
    const madeUpReceipt=randomUUID();
    const generic=await x.action(x.a,{action,instanceId:aSpirit.instanceId,receiptId:madeUpReceipt,success:true});assert.equal(generic.status,400);assert.equal(generic.data.code,'SPIRIT_ACTION');
    const injection=await x.task(x.a,{action:'event',missionId:'1014',event:action==='trial'?'app_spriteTrial_1':'app_spriteTreasure_1',success:true,receiptId:madeUpReceipt});assert.equal(injection.status,400);
  }
  assert.deepEqual(x.snapshot(x.a),beforeA);assert.deepEqual(x.snapshot(x.b),beforeB);assert.equal(countTrialReceipts(beforeA),0);assert.equal(countTrialReceipts(beforeB),0);
  record('identity-origin-forgery-isolation',{twoOwnedInstances:true,unknownUuidOrClientSuccessCannotProducePublicEvent:true,bothSnapshotsUnchanged:true});
});

test('an off-scene real victory retains ordinary combat rewards but grants no 1014 point; GET on returning cannot backfill it and a fresh own-room trial advances once',async t=>{
  const x=await ready(t),row=await naturalSpirit(x),pending=await x.fightUntilLast(x.a,await x.startFight(x.a,row.instanceId));
  await x.wa.join('coffee2');const outside=x.snapshot(x.a),other=x.snapshot(x.b);
  const outsideResult=await x.act(x.a,pending.finalBody),outsideReceipt=completion(outsideResult,row);
  assert.equal(outsideReceipt.taskEligible,false);assert.equal(outsideResult.profile.coins,outside.profile.coins+outsideReceipt.reward.coins);
  const offScene=x.snapshot(x.a);assert.equal(offScene.trialResults.length,1);assert.equal(countTrialReceipts(offScene),0);assert.deepEqual(x.snapshot(x.b),other);assert.equal((await x.ok(x.a,'/api/missions')).missions.active.step,2);
  await x.wa.join();const returning=x.snapshot(x.a);
  assert.deepEqual((await x.ok(x.a,'/api/spirits')).spirits.fight.trialCompletion,outsideReceipt);assert.equal((await x.ok(x.a,'/api/missions')).missions.active.step,2);assert.deepEqual(x.snapshot(x.a),returning);
  const replay=await x.action(x.a,pending.finalBody);assert.equal(replay.status,409);assert.equal(replay.data.code,'FIGHT_FINISHED');assert.deepEqual(x.snapshot(x.a),returning);
  await x.act(x.a,{action:'rest',instanceId:row.instanceId});const beforeFresh=x.profile(x.a),fresh=await x.win(x.a,await x.startFight(x.a,row.instanceId)),receipt=completion(fresh.data,beforeFresh.inventory.spirits.find(s=>s.instanceId===row.instanceId));
  assert.notEqual(receipt.receiptId,outsideReceipt.receiptId);assert.equal(receipt.taskEligible,true);assert.equal(fresh.data.profile.coins,beforeFresh.coins+receipt.reward.coins);assert.equal((await x.ok(x.a,'/api/missions')).missions.active.step,3);
  const completed=x.snapshot(x.a);assert.equal(completed.trialResults.length,2);assert.equal(countTrialReceipts(completed),1);assert.deepEqual(x.snapshot(x.b),other);
  record('leave-scene-and-return',{offSceneVictoryBusinessRetained:true,noOffSceneTaskPoint:true,returnGetCannotBackfill:true,freshOwnRoomTrialVerified:true});
});
