import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
export const FARM_FIRST_COTTON_TASK=Object.freeze({id:'local-farm-first-cotton',name:'初来乍到',action:'sow',cropId:'22000001',target:4,reward:{xp:4,coins:20},
  source:{originalTaskIdRecovered:false,requirementConfirmedByVideo:true,rewardConfirmedByVideo:true,video:'s03/t29/u 36:39'},reconstructed:true});
const task=(id,name,action,target,reward,extra={})=>Object.freeze({id,name,action,target,reward,...extra,source:{originalTaskIdRecovered:false,requirementConfirmedByVideo:true,rewardConfirmedByVideo:!!reward,video:'v/w actual novice farm tasks'},reconstructed:true});
export const FARM_TASKS=Object.freeze([
  FARM_FIRST_COTTON_TASK,
  // Old saves automatically progressed after pickup. Keep the harvest step
  // available, but let the player return to the sun card and claim once.
  Object.freeze({...task('local-farm-first-sunlight','阳光灿烂','collectSun',1,{xp:4,coins:20},{advanceOnTarget:true}),
    source:{originalTaskIdRecovered:false,requirementConfirmedByVideo:true,rewardConfirmedByVideo:true,rewardPaymentObserved:false,video:'01 36:42'}}),
  task('local-farm-harvest-cotton','收获的喜悦','harvest',4,{xp:6,coins:30},{cropId:'22000001'}),
  task('local-farm-sow-strawberry','再种点什么','sow',4,{xp:8,coins:30},{cropId:'22000002'}),
  task('local-farm-buy-water','宝贵的水','buyWater',1,{xp:8,coins:50}),
  task('local-farm-water-dry','干枯的植物','water',1,{xp:12,coins:50},{requiresDry:true,dryStateReconstructed:true}),
  Object.freeze({...task('local-farm-sun-missing','晒晒太阳','sun',1,{xp:12,coins:50},{requiresSun:true,sunStateReconstructed:true}),source:{originalTaskIdRecovered:false,requirementConfirmedByVideo:true,rewardConfirmedByVideo:true,rewardPaymentObserved:false,video:'y18 45:11; ad18 55:54 loaded EXP12/coin50 icons'}}),
  Object.freeze({...task('local-farm-collect-crystals','魔法水晶','collectCrystal',5,{xp:20,coins:70},{progressMode:'careReceipts',phaseStartReconstructed:true}),source:{originalTaskIdRecovered:false,requirementConfirmedByVideo:true,rewardConfirmedByVideo:true,rewardPaymentObserved:false,consumptionDoesNotReduceObservedProgress:true,video:'ad16 55:45/ae25 58:22 same LV8 4/5; ad24 LV3 3/5'}}),
  Object.freeze({...task('local-farm-new-potato','新品上架','buy',2,{xp:30,coins:100},{seedId:'seed-e2-potato-multi',cropId:'22000003',progressMode:'purchasedQuantity'}),
    source:{originalTaskIdRecovered:false,requirementConfirmedByVideo:true,rewardConfirmedByVideo:true,rewardPaymentObserved:false,phaseStartReconstructed:true,video:'02 21:42'}})
]);
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const ownFarm=profile=>profile.scene==='farm'&&(!profile.visitOwner||profile.visitOwner===profile.account);
const claimsSchema=table=>`CREATE TABLE IF NOT EXISTS ${table}(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,task_id TEXT NOT NULL,
    receipt_id TEXT NOT NULL UNIQUE REFERENCES farm_receipts(id),xp INTEGER NOT NULL,coins INTEGER NOT NULL,claimed_at INTEGER NOT NULL CHECK(claimed_at>=0),
    CHECK((task_id='local-farm-first-cotton' AND xp=4 AND coins=20) OR (task_id='local-farm-harvest-cotton' AND xp=6 AND coins=30) OR (task_id='local-farm-sow-strawberry' AND xp=8 AND coins=30) OR (task_id='local-farm-buy-water' AND xp=8 AND coins=50) OR (task_id='local-farm-water-dry' AND xp=12 AND coins=50) OR (task_id='local-farm-sun-missing' AND xp=12 AND coins=50) OR (task_id='local-farm-collect-crystals' AND xp=20 AND coins=70)
      OR (task_id='local-farm-first-sunlight' AND xp=4 AND coins=20)
      OR (task_id='local-farm-new-potato' AND xp=30 AND coins=100)),
    PRIMARY KEY(account,task_id)) STRICT;`;
// Unidentified historical receipts cannot prove previous task completions.
export function createFarmProgressStore({db,one,run,transaction}){
  db.exec(`CREATE TABLE IF NOT EXISTS farm_task_sows(
    receipt_id TEXT PRIMARY KEY REFERENCES farm_receipts(id),account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    crop_id TEXT NOT NULL CHECK(crop_id='22000001'),plot INTEGER NOT NULL CHECK(plot BETWEEN 0 AND 11),
    created_at INTEGER NOT NULL CHECK(created_at>=0)) STRICT;
    CREATE INDEX IF NOT EXISTS farm_task_sows_owner ON farm_task_sows(account);
    CREATE TABLE IF NOT EXISTS farm_task_events(
    receipt_id TEXT PRIMARY KEY REFERENCES farm_receipts(id),account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    task_id TEXT NOT NULL,action TEXT NOT NULL,crop_id TEXT,plot INTEGER,created_at INTEGER NOT NULL CHECK(created_at>=0)) STRICT;
    CREATE INDEX IF NOT EXISTS farm_task_events_owner ON farm_task_events(account,task_id);`);
  const existing=one("SELECT sql FROM sqlite_master WHERE type='table' AND name='farm_task_claims'");
  if(existing&&(!existing.sql.includes('local-farm-first-sunlight')||!existing.sql.includes('local-farm-new-potato')))transaction(()=>{db.exec(claimsSchema('farm_task_claims_upgrade'));run('INSERT INTO farm_task_claims_upgrade SELECT * FROM farm_task_claims');db.exec('DROP TABLE farm_task_claims; ALTER TABLE farm_task_claims_upgrade RENAME TO farm_task_claims;');});
  db.exec(claimsSchema('farm_task_claims'));
  const claimed=(account,id)=>one('SELECT * FROM farm_task_claims WHERE account=? AND task_id=?',account,id);
  function current(account,task){
    // The phase-specific event is the admission ticket; count bottles in its
    // original server receipt, not number of clicks or current seed inventory.
    if(task.action==='buy'){
      const {count}=one(`SELECT coalesce(sum(json_extract(r.detail,'$.purchase.quantity')),0) AS count
        FROM farm_task_events e JOIN farm_receipts r ON r.id=e.receipt_id
        WHERE e.account=? AND e.task_id=? AND r.actor=e.account AND r.owner=e.account AND r.action='buy'
          AND json_extract(r.detail,'$.purchase.seedId')=?`,account,task.id,task.seedId);
      return Math.min(task.target,count);
    }
    return Math.min(task.target,task.id===FARM_FIRST_COTTON_TASK.id?one('SELECT count(*) AS count FROM farm_task_sows WHERE account=?',account).count:one('SELECT count(*) AS count FROM farm_task_events WHERE account=? AND task_id=?',account,task.id).count);
  }
  function tasks(account){let unlocked=true;return FARM_TASKS.map(task=>{
    const record=claimed(account,task.id),count=current(account,task),complete=task.reward?!!record:count>=task.target;
    const result={...task,current:count,status:!unlocked?'locked':record?'claimed':!task.reward&&complete?'complete':count>=task.target?'ready':'active',canClaim:unlocked&&!!task.reward&&!record&&count>=task.target,claimedAt:record?.claimed_at??null};
    unlocked=unlocked&&(complete||task.advanceOnTarget===true&&count>=task.target);return result;
  });}
  function validateReceipt(profile,receiptId,action,expectedCrystalDelta){const receipt=one('SELECT * FROM farm_receipts WHERE id=? AND actor=? AND owner=? AND action=?',receiptId,profile.account,profile.account,action);if(!receipt||expectedCrystalDelta!==undefined&&receipt.crystal_delta!==expectedCrystalDelta)fail(409,'FARM_TASK_EVIDENCE','农场操作回执无效');return JSON.parse(receipt.detail);}
  function recordEvent(profile,{action,cropId,plot,receiptId,time}){
    if(!ownFarm(profile))return;
    const active=tasks(profile.account).find(item=>item.status==='active');
    const collectCrystals=active?.action==='collectCrystal'&&['water','sun'].includes(action);
    if(!active||!collectCrystals&&active.action!==action||active.cropId&&active.cropId!==cropId)return;
    const detail=validateReceipt(profile,receiptId,action,collectCrystals?1:undefined);
    if(action==='sow'&&(detail.planting?.cropId!==cropId||detail.planting?.plot!==plot))fail(409,'FARM_TASK_EVIDENCE','播种回执与作物不符');
    if(action==='harvest'&&(detail.harvest?.cropId!==cropId||detail.harvest?.quantity<1))fail(409,'FARM_TASK_EVIDENCE','收获回执与作物不符');
    if(action==='collectSun'&&detail.sunPickup?.quantity!==1)fail(409,'FARM_TASK_EVIDENCE','阳光拾取回执无效');
    if(action==='buy'){
      const purchase=detail.purchase;
      if(!purchase||purchase.cropId!==cropId||!Number.isSafeInteger(purchase.quantity)||purchase.quantity<1)fail(409,'FARM_TASK_EVIDENCE','种子购买回执无效');
      if(purchase.seedId!==active.seedId)return;
    }
    if(action==='buyWater'&&detail.waterPurchase?.quantity<1)fail(409,'FARM_TASK_EVIDENCE','购水回执无效');
    if(['water','sun'].includes(action)&&(detail.care?.plot!==plot||detail.care?.cropId!==cropId||detail.care?.kind!==action))fail(409,'FARM_TASK_EVIDENCE','植物照料回执与田块或作物不符');
    if(action==='water'&&detail.care?.wasDry!==true)fail(409,'FARM_TASK_EVIDENCE','缺水照料回执无效');
    if(action==='sun'&&detail.care?.wasNeedsSun!==true)fail(409,'FARM_TASK_EVIDENCE','缺阳光照料回执无效');
    run('INSERT INTO farm_task_events VALUES(?,?,?,?,?,?,?)',receiptId,profile.account,active.id,action,cropId??null,plot??null,time);
  }
  function recordSow(profile,{cropId,plot,receiptId,time}){
    if(cropId==='22000001'&&ownFarm(profile)&&current(profile.account,FARM_FIRST_COTTON_TASK)<4){
      const detail=validateReceipt(profile,receiptId,'sow');if(detail.planting?.cropId!==cropId||detail.planting?.plot!==plot)fail(409,'FARM_TASK_EVIDENCE','播种回执与作物不符');
      run('INSERT INTO farm_task_sows VALUES(?,?,?,?,?)',receiptId,profile.account,cropId,plot,time);
    }else recordEvent(profile,{action:'sow',cropId,plot,receiptId,time});
  }
  const recordSunPickup=(profile,payload)=>recordEvent(profile,{action:'collectSun',...payload});
  const recordHarvest=(profile,payload)=>recordEvent(profile,{action:'harvest',...payload});
  const recordSeedPurchase=(profile,{cropId,receiptId,time})=>recordEvent(profile,{action:'buy',cropId,receiptId,time});
  const recordWaterPurchase=(profile,payload)=>recordEvent(profile,{action:'buyWater',...payload});
  const recordCare=(profile,payload)=>recordEvent(profile,{action:'water',...payload});
  function claimTask(profile,data,taskId,time){
    const task=FARM_TASKS.find(item=>item.id===taskId);if(!task)fail(404,'FARM_TASK_NOT_FOUND','农场任务不存在');
    if(!ownFarm(profile))fail(403,'FARM_TASK_SCENE','请回到自己的农场领取任务奖励');
    if(!task.reward)fail(409,'FARM_TASK_REWARD_UNCONFIRMED','此任务奖励尚未恢复，不发放未经确认的奖励');
    if(claimed(profile.account,taskId))fail(409,'FARM_TASK_ALREADY_CLAIMED','这个农场任务的奖励已经领取');
    if(!tasks(profile.account).find(item=>item.id===taskId).canClaim)fail(409,'FARM_TASK_INCOMPLETE','请按顺序完成农场任务的真实操作');
    const {xp,coins}=task.reward;if(!Number.isSafeInteger(data.xp)||data.xp<0||data.xp+xp>1000000000)fail(409,'FARM_XP_LIMIT','农场经验达到上限');
    const receiptId=randomUUID(),reward={xp,coins};data.xp+=xp;profile.coins+=coins;
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,profile.account,profile.account,'claimTask',0,JSON.stringify({taskId,reward}),time);
    run('INSERT INTO farm_task_claims VALUES(?,?,?,?,?,?)',profile.account,taskId,receiptId,xp,coins,time);
    return {receiptId,reward,taskId,message:`完成${task.name}，获得 ${xp} 点农场经验和 ${coins} 盒币`};
  }
  return {tasks,recordSow,recordSunPickup,recordSeedPurchase,recordHarvest,recordWaterPurchase,recordCare,claimTask};
}
