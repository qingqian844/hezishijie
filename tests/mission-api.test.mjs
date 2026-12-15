import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,rmSync,readFileSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {createMissionStore} from '../server/mission-store.mjs';
import {createHomeThemeStore} from '../server/home-theme-store.mjs';
import {MISSIONS,MISSION_CATALOG,CITIZEN_LEVEL_XP} from '../server/mission-catalog.mjs';
import {ApiError} from '../server/auth.mjs';

// The mission module receives the same synchronous SQLite transaction/persist
// contract as createStore. This isolated fixture does not add production routes.
function fixture(t){
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const dir=mkdtempSync(join(root,'mission-')),filename=join(dir,'world.sqlite');let time=2000000000000,id=1234560;
  const base=createStore({filename,now:()=>time,accountNumber:()=>String(++id)});let db,mission;
  function open(){
    db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON');
    const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
    const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
    const requireProfile=account=>{const row=one('SELECT profile FROM users WHERE account=?',account);if(!row)throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在');return JSON.parse(row.profile);};
    const persist=profile=>{if(!Number.isSafeInteger(profile.coins)||profile.coins<0||profile.coins>1e9)throw new ApiError(400,'BALANCE_LIMIT','余额超出允许范围');profile.revision=(requireProfile(profile.account).revision||0)+1;run('UPDATE users SET profile=?,updated_at=? WHERE account=?',JSON.stringify(profile),time,profile.account);};
    mission=createMissionStore({db,one,run,transaction,now:()=>time,requireProfile,persist});return {db,one,run,transaction,requireProfile,persist};
  }
  let context=open();
  function user(name='任务盒子'){const profile=base.createUser({name,passwordHash:'scrypt$test-fixture-not-a-login-hash'});return profile.account;}
  function patch(account,values){const p=base.getProfile(account);Object.assign(p,values);context.run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);return p;}
  function stepFixture(account,id,index,{dialoguesRead=false}={}){
    const item=MISSIONS.find(row=>row.id===id),step=item.steps[index];patch(account,{scene:step?.sceneIds[0]||item.steps.at(-1).sceneIds[0]||'home',citizen:{xp:CITIZEN_LEVEL_XP[item.level-1],honor:0}});
    const state={version:1,activeId:id,step:index,dialogueIndex:dialoguesRead?(step?.dialogues.length||0):0,points:{},claimed:MISSIONS.slice(0,MISSIONS.indexOf(item)).map(row=>row.id),acceptedAt:time,readyAt:index===item.steps.length?time:null,tutorial:{moved:false,changedScene:false,acknowledged:false}};
    context.run('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data',account,JSON.stringify(state),time);
  }
  function talkStep(account){const before=mission.getMissions(account).missions.active;assert.ok(before);const item=MISSIONS.find(row=>row.id===before.id),step=item.steps[before.stepIndex];for(let index=before.dialogueIndex;index<step.dialogues.length;index++)mission.missionAction(account,{action:'dialogue',missionId:item.id,step:step.number,dialogueIndex:index});}
  function firstReady(account){patch(account,{scene:'home'});mission.missionAction(account,{action:'accept',missionId:'1001'});talkStep(account);}
  t.after(()=>{if(db?.isOpen)db.close();base.close();const target=resolve(dir);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
  return {base,user,patch,stepFixture,talkStep,firstReady,get mission(){return mission;},get context(){return context;},advance:ms=>time+=ms,reopen(){db.close();context=open();},filename};
}

test('public catalog preserves all 46 original missions, 125 steps, dialogues, special requirements and rewards',()=>{
  assert.equal(MISSIONS.length,46);assert.equal(MISSIONS.reduce((sum,row)=>sum+row.steps.length,0),125);assert.equal(MISSION_CATALOG.chapters.length,8);
  assert.deepEqual(JSON.parse(readFileSync(new URL('../public/legacy/data/mission-catalog.json',import.meta.url),'utf8')),MISSION_CATALOG);
  const farm=MISSIONS.find(row=>row.id==='1006');assert.deepEqual(farm.steps.slice(1).map(row=>row.requirements[0].point),['sowSeed_*','waterSun_*','gainSeed_*','app_FarmDelivery_*']);assert.equal(farm.rewards.find(row=>row.id==='22000016').category,'produce');
  assert.equal(MISSIONS[0].steps[0].dialogues.length,7);assert.ok(MISSIONS[0].steps[0].dialogues[0].text.includes('小盒子'));assert.equal(MISSIONS.find(row=>row.id==='1017').steps[1].requirements[0].count,2);
  assert.ok(MISSIONS.find(row=>row.id==='1022').steps.some(row=>row.requirements.some(req=>req.kind==='account-security')));assert.equal(MISSION_CATALOG.reconstructedRules.citizenXpFromHonor,true);
});

test('NPC dialogue is ordered and scene-bound; the first original reward updates wallet, material inventory and citizen growth once',t=>{
  const x=fixture(t),a=x.user(),b=x.user('另一盒子');let state=x.mission.getMissions(a);assert.equal(state.profile.citizen.level,1);assert.equal(state.profile.citizen.honor,0);
  assert.throws(()=>x.mission.missionAction(a,{action:'accept',missionId:'1002'}),{code:'MISSION_ORDER'});
  assert.throws(()=>x.mission.missionAction(a,{action:'accept',missionId:'1001'}),{code:'MISSION_SCENE'});x.patch(a,{scene:'home'});x.mission.missionAction(a,{action:'accept',missionId:'1001'});
  assert.throws(()=>x.mission.missionAction(a,{action:'claim',missionId:'1001'}),{code:'MISSION_INCOMPLETE'});
  assert.throws(()=>x.mission.missionAction(a,{action:'dialogue',missionId:'1001',step:1,dialogueIndex:6}),{code:'MISSION_STEP'});
  x.talkStep(a);state=x.mission.missionAction(a,{action:'claim',missionId:'1001'});assert.equal(state.profile.coins,3030);assert.deepEqual(state.reward,{coins:30,honor:100,xp:100,items:[{id:'71000008',name:'彩色玻璃(碎)',quantity:3}],produce:[]});assert.equal(state.profile.citizen.level,2);assert.equal(state.profile.inventory.items.filter(row=>row[1]==='71000008').length,3);
  assert.throws(()=>x.mission.missionAction(a,{action:'claim',missionId:'1001'}),{code:'MISSION_ALREADY_CLAIMED'});assert.throws(()=>x.mission.missionAction(b,{action:'claim',missionId:'1001'}),{code:'MISSION_NOT_ACCEPTED'});assert.equal(x.base.getProfile(b).coins,3000);
});

test('clients cannot inject events, ownership, rewards or skip a theater requirement; only real server theater participation advances it',t=>{
  const x=fixture(t),a=x.user();x.firstReady(a);x.mission.missionAction(a,{action:'claim',missionId:'1001'});x.mission.missionAction(a,{action:'accept',missionId:'1002'});x.talkStep(a);
  for(const body of [{action:'event',missionId:'1002',event:'game_theater_1'},{action:'claim',missionId:'1002',account:'9999999'},{action:'claim',missionId:'1002',reward:{coins:999}},{action:'dialogue',missionId:'1002',step:2,dialogueIndex:0,points:{game_theater_1:1}}])assert.throws(()=>x.mission.missionAction(a,body),{code:'MISSION_FIELDS'});
  assert.throws(()=>x.mission.missionAction(a,{action:'complete',missionId:'1002'}),{code:'MISSION_ACTION'});
  assert.throws(()=>x.mission.recordTrustedAction(a,'specialAction',{action:'constructor',receiptId:'fake',success:true}),{code:'MISSION_EVIDENCE'});
  assert.throws(()=>x.mission.recordTrustedAction(a,'specialAction',{action:'oath',targetAccount:x.user('第二盒子'),receiptId:'fake-oath-formation',success:true}),{code:'MISSION_EVIDENCE'});
  assert.throws(()=>x.mission.missionAction(a,{action:'dialogue',missionId:'1002',step:2,dialogueIndex:0}),{code:'MISSION_ACTION_REQUIRED'});
  assert.equal(x.mission.recordTrustedAction(a,'gameSettled',{gameId:'zuma',roundId:'other-round',score:10,completed:true}).changed,false);
  const beforeTheater=x.mission.getMissions(a),receiptsBefore=x.context.one('SELECT COUNT(*) AS count FROM mission_receipts WHERE account=?',a).count;
  assert.throws(()=>x.mission.recordTrustedAction(a,'gameSettled',{gameId:'theater',roundId:'round-a',score:1,completed:false}),{code:'MISSION_EVIDENCE'});
  assert.throws(()=>x.mission.recordTrustedAction(a,'gameSettled',{gameId:'theater',roundId:'round-a',score:1,completed:true}),{code:'MISSION_EVIDENCE'});
  assert.deepEqual(x.mission.getMissions(a),beforeTheater);
  assert.equal(x.context.one('SELECT COUNT(*) AS count FROM mission_receipts WHERE account=?',a).count,receiptsBefore);
  // Use the real shared store and its injected clock. Polls keep the lease live;
  // no room, participation, completion or receipt is supplied through SQL.
  const room=x.base.theaterAction(a,{action:'roomJoin',storyId:'red-riding-hood',roleId:'10223'}).theater.room;
  const started=x.base.theaterAction(a,{action:'roomStart',roomId:room.id});let completed=started;
  assert.equal(started.theater.room.timelineVersion,4);
  while(completed.serverTime<started.theater.room.endsAt){
    x.advance(Math.min(20000,started.theater.room.endsAt-completed.serverTime));
    completed=x.base.getTheater(a);
  }
  assert.equal(completed.theater.room.phase,'completed');
  const participation=x.context.one('SELECT receipt_id,result_kind,settled_at FROM theater_room_participations WHERE room_id=? AND account=?',room.id,a);
  assert.equal(participation.result_kind,'completed');
  assert.equal(participation.receipt_id,completed.theater.room.receiptId);
  assert.match(participation.receipt_id,/^theater-participation:[a-f0-9-]{36}$/);
  assert.ok(participation.settled_at>=started.theater.room.endsAt);
  assert.equal(x.mission.getMissions(a).missions.active.step,3);
  assert.equal(x.base.getProfile(a).coins,beforeTheater.profile.coins);
  // Natural completion already invoked the genuine typed mission hook. An
  // explicit trusted replay of its persisted proof must not advance twice.
  const replay=x.mission.recordTrustedAction(a,'theaterParticipated',{receiptId:participation.receipt_id});
  assert.equal(replay.changed,false);assert.equal(replay.missions.active.step,3);
  assert.equal(x.context.one('SELECT COUNT(*) AS count FROM mission_receipts WHERE account=? AND event_id=? AND kind=?',a,participation.receipt_id,'theaterParticipated').count,1);
  x.talkStep(a);const reward=x.mission.missionAction(a,{action:'claim',missionId:'1002'});assert.equal(reward.profile.citizen.level,3);assert.equal(reward.profile.coins,3060);
});

test('movement and scene tutorial flags require committed server coordinates and give no fabricated reward',t=>{
  const x=fixture(t),a=x.user();assert.throws(()=>x.mission.missionAction(a,{action:'tutorialAcknowledge'}),{code:'TUTORIAL_INCOMPLETE'});
  assert.throws(()=>x.mission.recordTrustedAction(a,'positionMoved',{scene:'coffee2',from:{x:512,y:400},to:{x:700,y:400}}),{code:'MISSION_EVIDENCE'});
  x.patch(a,{x:522,y:400});let r=x.mission.recordTrustedAction(a,'positionMoved',{scene:'coffee2',from:{x:512,y:400},to:{x:522,y:400}});assert.equal(r.missions.tutorial.moved,true);
  assert.throws(()=>x.mission.recordTrustedAction(a,'sceneJoined',{scene:'home',fromScene:'coffee2'}),{code:'MISSION_EVIDENCE'});x.patch(a,{scene:'home'});x.mission.recordTrustedAction(a,'sceneJoined',{scene:'home',fromScene:'coffee2'});
  r=x.mission.missionAction(a,{action:'tutorialAcknowledge'});assert.equal(r.missions.tutorial.acknowledged,true);assert.equal(r.profile.coins,3000);assert.equal(r.profile.citizen.xp,0);
});

test('special farm requirements stay distinct and match successful farm actions, not dialogue clicks',t=>{
  const x=fixture(t),a=x.user();x.stepFixture(a,'1006',1);
  assert.equal(x.mission.recordTrustedAction(a,'farmAction',{action:'buy',cropId:'22000002',quantity:1,receiptId:'buy'}).changed,false);
  assert.equal(x.mission.recordTrustedAction(a,'farmAction',{action:'water',plot:0,receiptId:'too-early'}).changed,false);
  assert.throws(()=>x.mission.recordTrustedAction(a,'farmAction',{action:'sow',plot:0,cropId:'22000002',owner:'9999999',receiptId:'foreign'}),{code:'MISSION_EVIDENCE'});
  assert.equal(x.mission.recordTrustedAction(a,'farmAction',{action:'sow',plot:0,cropId:'22000002',receiptId:'sow'}).missions.active.step,3);
  assert.equal(x.mission.recordTrustedAction(a,'farmAction',{action:'sun',plot:0,receiptId:'sun'}).missions.active.step,4);
  assert.equal(x.mission.recordTrustedAction(a,'farmAction',{action:'harvest',plot:0,cropId:'22000002',quantity:2,receiptId:'harvest'}).missions.active.step,5);
  assert.equal(x.mission.recordTrustedAction(a,'farmAction',{action:'sell',cropId:'22000002',quantity:2,receiptId:'sell'}).changed,false);
  x.base.getFarm(a);const farm=JSON.parse(x.context.one('SELECT data FROM farms WHERE account=?',a).data);farm.produce['22000001']=52;
  x.context.run('UPDATE farms SET data=? WHERE account=?',JSON.stringify(farm),a);
  x.base.farmAction(a,{action:'sell',cropId:'22000001',quantity:2});assert.equal(x.mission.getMissions(a).missions.active.step,5);
  const receipt=x.base.farmDeliveryAction(a,{orderId:'local-niuniu-cotton',batches:1,requestId:'mission-real-delivery-request'});
  assert.equal(receipt.missionReward.id,'1006');assert.ok(x.mission.getMissions(a).missions.claimed.includes('1006'));
  assert.equal(receipt.missions.available.id,'1007');assert.equal(receipt.farm.produce['22000016'],40);
  x.stepFixture(a,'1007',1,{dialoguesRead:true});assert.throws(()=>x.mission.recordTrustedAction(a,'farmAction',{action:'butterfly',owner:a,receiptId:'self-butterfly'}),{code:'MISSION_EVIDENCE'});
  assert.equal(x.mission.recordTrustedAction(a,'farmAction',{action:'butterfly',owner:'7654321',receiptId:'friend-butterfly'}).missions.active.step,3);
});

test('delivery task rejects made-up, foreign, crop/quantity-mismatched and malformed receipt evidence',t=>{
  const x=fixture(t),a=x.user('送货任务甲'),b=x.user('送货任务乙');
  for(const account of [a,b]){x.patch(account,{scene:'farm'});x.base.getFarm(account);const farm=JSON.parse(x.context.one('SELECT data FROM farms WHERE account=?',account).data);farm.produce['22000001']=50;x.context.run('UPDATE farms SET data=? WHERE account=?',JSON.stringify(farm),account);}
  const foreign=x.base.farmDeliveryAction(b,{orderId:'local-niuniu-cotton',batches:1,requestId:'foreign-mission-delivery'}).receiptId;
  const own=x.base.farmDeliveryAction(a,{orderId:'local-niuniu-cotton',batches:1,requestId:'owned-mission-delivery'}).receiptId;x.stepFixture(a,'1006',4,{dialoguesRead:true});
  for(const payload of [
    {cropId:'22000001',quantity:50,receiptId:'made-up-delivery'},
    {cropId:'22000001',quantity:50,receiptId:foreign},
    {cropId:'22000002',quantity:50,receiptId:own},
    {cropId:'22000001',quantity:100,receiptId:own},
    {cropId:'22000001',quantity:0,receiptId:own}
  ])assert.throws(()=>x.mission.recordTrustedAction(a,'farmAction',{action:'delivery',...payload}),{code:'MISSION_EVIDENCE'});
  assert.equal(x.mission.getMissions(a).missions.active.step,5);
  const saved=x.context.one('SELECT detail FROM farm_receipts WHERE id=?',own).detail;x.context.run('UPDATE farm_receipts SET detail=? WHERE id=?','{}',own);
  assert.throws(()=>x.mission.recordTrustedAction(a,'farmAction',{action:'delivery',cropId:'22000001',quantity:50,receiptId:own}),{code:'MISSION_EVIDENCE'});
  x.context.run('UPDATE farm_receipts SET detail=? WHERE id=?',saved,own);
  const genuine={action:'delivery',cropId:'22000001',quantity:50,receiptId:own};
  assert.equal(x.mission.recordTrustedAction(a,'farmAction',genuine).missions.active.status,'ready');
  assert.equal(x.mission.recordTrustedAction(a,'farmAction',genuine).changed,false);
  assert.equal(x.context.one('SELECT count(*) AS count FROM mission_receipts WHERE account=? AND event_id=?',a,'farm:'+own).count,1);
});

test('two-friend task counts distinct accepted accounts and cannot be replayed with another receipt',t=>{
  const x=fixture(t),a=x.user(),b=x.user('朋友甲'),c=x.user('朋友乙');x.stepFixture(a,'1017',1);
  let r=x.mission.recordTrustedAction(a,'friendAccepted',{otherAccount:b,receiptId:'invite-one'});assert.equal(r.missions.active.requirements[0].current,1);
  r=x.mission.recordTrustedAction(a,'friendAccepted',{otherAccount:b,receiptId:'invite-again'});assert.equal(r.changed,false);assert.equal(r.missions.active.requirements[0].current,1);
  assert.throws(()=>x.mission.recordTrustedAction(a,'friendAccepted',{otherAccount:a,receiptId:'myself'}),{code:'MISSION_EVIDENCE'});assert.equal(x.mission.recordTrustedAction(a,'friendAccepted',{otherAccount:c,receiptId:'invite-two'}).missions.active.status,'ready');
});

test('source auto-scene step uses actual room; furniture purchase requires owned inventory',t=>{
  const x=fixture(t),a=x.user();x.stepFixture(a,'1004',0);x.talkStep(a);assert.equal(x.mission.getMissions(a).missions.active.step,2);
  assert.throws(()=>x.mission.recordTrustedAction(a,'sceneJoined',{scene:'mushroom1',fromScene:'home'}),{code:'MISSION_EVIDENCE'});
  x.patch(a,{scene:'mushroom1'});assert.equal(x.mission.recordTrustedAction(a,'sceneJoined',{scene:'mushroom1',fromScene:'home'}).missions.active.step,3);
  assert.throws(()=>x.mission.recordTrustedAction(a,'homePurchased',{itemId:'14021',quantity:1,receiptId:'fake'}),{code:'MISSION_EVIDENCE'});
  x.base.homeAction(a,{action:'buy',itemId:'14021'});assert.equal(x.mission.recordTrustedAction(a,'homePurchased',{itemId:'14021',quantity:1,receiptId:'owned-purchase'}).missions.active.step,4);
});

test('a timed-theme purchase advances the furniture task from a genuine owned purchase receipt without adding permanent furniture',t=>{
  const x=fixture(t),a=x.user();x.stepFixture(a,'1004',2,{dialoguesRead:true});
  const before=x.base.getProfile(a),result=x.base.homeAction(a,{action:'buyTheme',itemId:'local-summer-starry',requestId:'mission-theme-purchase-1'});
  assert.equal(result.profile.coins,before.coins-1200);
  assert.deepEqual(result.profile.inventory.furniture,before.inventory.furniture);
  assert.equal(x.mission.getMissions(a).missions.active.step,4);
  assert.equal(x.context.one('SELECT COUNT(*) AS n FROM mission_receipts WHERE account=? AND event_id=?',a,'home-theme:'+result.receiptId).n,1);
  const replay=x.base.homeAction(a,{action:'buyTheme',itemId:'local-summer-starry',requestId:'mission-theme-purchase-1'});
  assert.equal(replay.replayed,true);assert.equal(replay.profile.coins,result.profile.coins);
  assert.equal(x.mission.getMissions(a).missions.active.step,4);
});

test('theme task evidence rejects fabricated, foreign and quantity-mismatched receipts',t=>{
  const x=fixture(t),a=x.user(),b=x.user();x.stepFixture(a,'1004',2,{dialoguesRead:true});
  const receipt=x.base.homeAction(b,{action:'buyTheme',itemId:'local-summer-starry'}).receiptId;
  for(const payload of [{itemId:'local-summer-starry',quantity:1,receiptId:'made-up'},{itemId:'local-summer-starry',quantity:1,receiptId:receipt}])assert.throws(()=>x.mission.recordTrustedAction(a,'homeThemePurchased',payload),{code:'MISSION_EVIDENCE'});
  const own=x.base.homeAction(a,{action:'buyTheme',itemId:'local-summer-starry'}).receiptId;
  assert.throws(()=>x.mission.recordTrustedAction(a,'homeThemePurchased',{itemId:'local-summer-starry',quantity:2,receiptId:own}),{code:'MISSION_EVIDENCE'});
  assert.throws(()=>x.mission.missionAction(a,{action:'event',receiptId:own,itemId:'local-summer-starry'}),{code:'MISSION_FIELDS'});
});

test('theme ownership, purchase, wallet and task evidence roll back together when the enclosing purchase fails',t=>{
  const x=fixture(t),a=x.user();x.stepFixture(a,'1004',2,{dialoguesRead:true});const before=x.base.getProfile(a);
  const theme=createHomeThemeStore({db:x.context.db,...x.context,now:()=>2000000000000,missionHooks:x.mission.missionHooks,persist:()=>{throw Error('fixture purchase failure');}});
  assert.throws(()=>theme.homeThemeAction(a,{action:'buyTheme',itemId:'local-summer-starry'}),/fixture purchase failure/);
  assert.deepEqual(x.base.getProfile(a),before);assert.equal(x.mission.getMissions(a).missions.active.step,3);
  assert.equal(x.context.one('SELECT COUNT(*) AS n FROM home_theme_purchases WHERE account=?',a).n,0);
  assert.equal(x.context.one('SELECT COUNT(*) AS n FROM home_theme_inventory WHERE account=?',a).n,0);
  assert.equal(x.context.one('SELECT COUNT(*) AS n FROM mission_receipts WHERE account=?',a).n,0);
});

test('reward balance failure rolls back materials, citizen XP and claim state; successful retry pays once',t=>{
  const x=fixture(t),a=x.user();x.firstReady(a);x.patch(a,{coins:1000000000});const before=x.base.getProfile(a);
  assert.throws(()=>x.mission.missionAction(a,{action:'claim',missionId:'1001'}),{code:'BALANCE_LIMIT'});assert.deepEqual(x.base.getProfile(a),before);assert.equal(x.mission.getMissions(a).missions.active.status,'ready');
  x.patch(a,{coins:3000});x.mission.missionAction(a,{action:'claim',missionId:'1001'});assert.equal(x.base.getProfile(a).coins,3030);assert.deepEqual(x.mission.getMissions(a).missions.claimed,['1001']);
});

test('farm produce rewards and ordinary materials land in their correct stores and roll back together on capacity failure',t=>{
  const x=fixture(t),a=x.user();x.base.getFarm(a);x.stepFixture(a,'1006',5);let row=x.context.one('SELECT data FROM farms WHERE account=?',a),farm=JSON.parse(row.data);farm.produce['22000016']=9970;x.context.run('UPDATE farms SET data=? WHERE account=?',JSON.stringify(farm),a);const before=x.base.getProfile(a);
  assert.throws(()=>x.mission.missionAction(a,{action:'claim',missionId:'1006'}),{code:'PRODUCE_CAPACITY'});assert.deepEqual(x.base.getProfile(a),before);assert.equal(x.base.getFarm(a).farm.produce['22000016'],9970);
  farm.produce['22000016']=0;x.context.run('UPDATE farms SET data=? WHERE account=?',JSON.stringify(farm),a);const result=x.mission.missionAction(a,{action:'claim',missionId:'1006'});assert.equal(result.profile.coins,3050);assert.equal(x.base.getFarm(a).farm.produce['22000016'],40);assert.equal(result.profile.inventory.items.filter(row=>row[1]==='71000015').length,3);assert.equal(result.profile.inventory.items.some(row=>row[1]==='22000016'),false);
});

test('trusted hooks join their caller transaction; a later domain failure rolls back task progress and its dedup receipt',t=>{
  const x=fixture(t),a=x.user();x.stepFixture(a,'1006',1);
  assert.throws(()=>x.context.transaction(()=>{const p=x.context.requireProfile(a);x.mission.missionHooks.farmAction(p,{action:'sow',plot:0,cropId:'22000002',receiptId:'atomic-sow'});throw new Error('domain rollback');}),/domain rollback/);
  assert.equal(x.mission.getMissions(a).missions.active.step,2);assert.equal(x.context.one('SELECT COUNT(*) AS n FROM mission_receipts WHERE account=?',a).n,0);
  x.context.transaction(()=>{const p=x.context.requireProfile(a);x.mission.missionHooks.farmAction(p,{action:'sow',plot:0,cropId:'22000002',receiptId:'atomic-sow'});x.context.persist(p);});assert.equal(x.mission.getMissions(a).missions.active.step,3);
});

test('SQLite restart preserves exact dialogue cursor, tutorial, claims and citizen profile; legacy profile patch cannot edit growth',t=>{
  const x=fixture(t),a=x.user();x.patch(a,{scene:'home'});x.mission.missionAction(a,{action:'accept',missionId:'1001'});for(let i=0;i<3;i++)x.mission.missionAction(a,{action:'dialogue',missionId:'1001',step:1,dialogueIndex:i});x.reopen();assert.equal(x.mission.getMissions(a).missions.active.dialogueIndex,3);x.talkStep(a);x.mission.missionAction(a,{action:'claim',missionId:'1001'});x.reopen();assert.equal(x.mission.getMissions(a).profile.citizen.level,2);assert.deepEqual(x.mission.getMissions(a).missions.claimed,['1001']);assert.throws(()=>x.base.updateProfile(a,{citizen:{xp:999999,level:22}}),{code:'FORBIDDEN_PROFILE_FIELD'});
});

test('嘎嘎依据本人推进任务的真实剧目选择谢幕对白，领奖后不会带入下个任务',t=>{
  const x=fixture(t),a=x.user();
  x.firstReady(a);x.mission.missionAction(a,{action:'claim',missionId:'1001'});
  x.mission.missionAction(a,{action:'accept',missionId:'1002'});x.talkStep(a);
  assert.throws(()=>x.mission.missionAction(a,{action:'dialogue',missionId:'1002',step:3,dialogueIndex:0,theaterStory:'ugly-dragon'}),{code:'MISSION_FIELDS'});
  const room=x.base.theaterAction(a,{action:'roomJoin',storyId:'ugly-dragon',roleId:'10230'}).theater.room;
  let performance=x.base.theaterAction(a,{action:'roomStart',roomId:room.id});
  assert.equal(x.mission.getMissions(a).missions.active.theaterStory,undefined);
  const end=performance.theater.room.endsAt;
  while(performance.serverTime<end){
    x.advance(Math.min(20000,end-performance.serverTime));
    performance=x.base.getTheater(a);
  }
  const {active}=x.mission.getMissions(a).missions;
  assert.equal(active.step,3);assert.equal(active.theaterStory,'ugly-dragon');
  x.talkStep(a);x.mission.missionAction(a,{action:'claim',missionId:'1002'});
  const saved=JSON.parse(x.context.one('SELECT data FROM mission_progress WHERE account=?',a).data);
  assert.equal(saved.theaterStory,undefined);
});
