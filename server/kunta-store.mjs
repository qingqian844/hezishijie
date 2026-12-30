import {battleHours,summerBattle,doubleOrdersUntil,dungeonHours} from './battle-hours.mjs';
import {randomUUID} from 'node:crypto';
import {PILLOW,pillowView,claimPillow,ENVOY_CARD,claimEnvoyCard,stockWinterCard,stockSaleCard,provision,supplyView,freezeCard,settleCard,multiplier} from './kunta-supplies.mjs';
import {createAchievements} from './kunta-achievements.mjs';
import {ApiError,requireAccount} from './auth.mjs';
import {HONEY_AMBER,mineralFor} from './mining-catalog.mjs';
import {KUNTA_RULES as R,KUNTA_ITEM_BY_ID,KUNTA_STARTER,KUNTA_TEMPER,KUNTA_STARS,KUNTA_WIN_ITEMS,kuntaCatalog,kuntaLessonReward} from './kunta-catalog.mjs';
import {deriveKuntaCombat,kuntaGrowth,kuntaItemProjection} from './kunta-combat.mjs';
import {readPublicYinweiAppearance,projectYinweiAppearance} from './yinwei-public-appearance.mjs';
import {caseProgress,awardSummerCase} from './kunta-summer-case.mjs';
import {awardTowerGear} from './tower-gear.mjs';
import {TOWER_RULES as T,TOWER_TARGET_BY_ID} from './tower-catalog.mjs';
import {towerRings} from './sports-season.mjs';
import {advanceTowerCombat} from './tower-combat-step.mjs';
import {DOJO_ACTION_FIELDS,dojoView,dojoAction,spendEnergy,awardDojoMaterials,materialOffers,sellDojoMaterial} from './kunta-dojo.mjs';
import {createDurability,repairFields,repairPrice,validateRepair} from './kunta-durability.mjs';
import {PAY_FIELDS,validateMentorReward} from './kunta-mentor-rewards.mjs';
import {AID_FIELDS,validateAid,validAidId} from './kunta-mentor-aid.mjs';
import {createTrainingUrges} from './kunta-urge.mjs';
import {createPupilTraining} from './kunta-coach.mjs';
import {createSparring,SPARRING_FIELDS,validateSparring,DISMISS_FIELDS,validateDismissal,COLLECT_FIELDS,validateCollection} from './kunta-sparring.mjs';
import {createMeditation} from './kunta-meditation.mjs';
import {createDojoTasks,TASK_FIELDS} from './dojo-tasks.mjs';
import {createSaga,SAGA_FIELDS,validateSaga} from './kunta-saga.mjs';
import {createCamp,CAMP_FIELDS,validateCamp} from './kunta-camp.mjs';
import {createHunt,HUNT_FIELDS,validateHunt} from './kunta-hunt.mjs';
import {createSnowman,snowmanTarget} from './kunta-snowman.mjs';
import {duoduoPasses,duoduoTarget,duoduoScenes} from './kunta-duoduo.mjs';
import {nianTarget,nianBonus,nianScenes} from './kunta-nian.mjs';
import {expeditionTarget} from './expedition-catalog.mjs';
import {createExpeditionForks,FORK_FIELDS,validateFork} from './expedition-forks.mjs';
import {MUSHROOM_FIELDS,mushroomView,doMushroom} from './kunta-mushroom.mjs';
import {checkLabRoom} from './kunta-lab-brave.mjs';
import {createBountyHelp} from './bounty-help.mjs';
import {createBounties,currentBounty} from './bounty-store.mjs';
import {createFortune} from './fortune-store.mjs';
import {createCraterRescue} from './crater-store.mjs';
import {createTrailGifts} from './trail-gift-store.mjs';
import {checkCastleOrder,castleCardLookup,payCastleCard} from './kunta-castle-card.mjs';
import {CASTLE_FIELDS,castleView} from './kunta-ghost-castle.mjs';
import {CAMPUS_FIELDS,campusView} from './kunta-campus.mjs';
import {createExpeditions,EXPEDITION_FIELDS,validateExpedition,pastureRabbit} from './kunta-expeditions.mjs';
import {pencilShop,pencilFields,checkPencilIntent,pencilLookup,buyPencil} from './kunta-pencil-shop.mjs';
import {bandShop,bandFields,checkBandIntent,bandLookup,buyBands} from './kunta-band-shop.mjs';
import {makeRelic,relicStock,weaponRecipes,makeWeapon,forgedWeapons} from './kunta-relics.mjs';
import {createJourney} from './yinwei-journey.mjs';
import {ONLINE_GIFT_RULES} from './online-gift-catalog.mjs';
import {defaultMissionAvatar,YINWEI_MISSIONS,CHAPTER_BONUS} from './yinwei-mission-catalog.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const clone=value=>structuredClone(value);
const token=value=>{if(typeof value!=='string'||value.length<8||value.length>80||/[^A-Za-z0-9_-]/.test(value))fail(400,'KUNTA_REQUEST','操作编号无效');return value;};
const day=time=>Math.floor((time+R.dayOffsetMinutes*60000)/86400000);
const maxXp=Array.from({length:R.maxLevel-1},(_,index)=>R.xpBase+R.xpPerLevel*index).reduce((a,b)=>a+b,0);
const initial=avatar=>({schemaVersion:1,rulesVersion:R.version,revision:0,totalXp:0,secretOrders:0,qualifiedWins:0,chapterCount:0,avatar,
 loadout:{weapon:null,talisman:null,mask:null,auxiliary:Array(12).fill(null)},practiceId:null});
function fields(body,allowed){if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==allowed.length||Object.keys(body).some(key=>!allowed.includes(key)))fail(400,'KUNTA_FIELDS','请求包含不允许修改的字段');}
function slotValue(slot){if(slot!=='weapon'&&slot!=='talisman'&&slot!=='mask'&&(!Number.isInteger(slot)||slot<0||slot>=12))fail(400,'KUNTA_SLOT','请选择有效的装备位置');return slot;}
// Only this module issues owned instances and growth. Callbacks are synchronous
// and share the host transaction; public GET projection performs no writes.
export function createKuntaStore({drawCastle,dreamCapsuleIncome,talent,dragonField,reservedHat=()=>false,canRescue,rescueTower,lightBattle,bountyFriend,activeTrial=()=>null,trialPeriods,unity,wings,db,one,run,transaction,requireProfile,now=Date.now,uuid=randomUUID,isOtherCombatBusy=()=>false,getTowerMissionScope=()=>null,onTowerCompleted=()=>({recorded:false}),onLevelEarned=()=>[],persist=null,getLiveActor=()=>null,recordSceneStep=()=>false,spendBoxCrystals=null,getBoxCrystals=null,purchaseBoxCrystalItem=null,isDeploymentDraining,drawPupilPrize}={}){
 db.exec(`CREATE TABLE IF NOT EXISTS kunta_state(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,data TEXT NOT NULL CHECK(json_valid(data)),updated_at INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS kunta_items(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,instance_id TEXT NOT NULL,item_id TEXT NOT NULL,acquired_receipt_id TEXT NOT NULL,PRIMARY KEY(account,instance_id),UNIQUE(instance_id)) STRICT;
 CREATE TABLE IF NOT EXISTS kunta_item_ranks(
  account TEXT NOT NULL,instance_id TEXT NOT NULL,rank INTEGER NOT NULL CHECK(rank BETWEEN 1 AND 3),
  PRIMARY KEY(account,instance_id),FOREIGN KEY(account,instance_id) REFERENCES kunta_items(account,instance_id) ON DELETE CASCADE
 ) STRICT;
 CREATE TABLE IF NOT EXISTS kunta_events(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,source_kind TEXT NOT NULL,source_id TEXT NOT NULL,effect_version INTEGER NOT NULL,payload TEXT NOT NULL CHECK(json_valid(payload)),created_at INTEGER NOT NULL,PRIMARY KEY(account,source_kind,source_id,effect_version)) STRICT;
 CREATE TABLE IF NOT EXISTS kunta_actions(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,fingerprint TEXT NOT NULL,result TEXT NOT NULL CHECK(json_valid(result)),created_at INTEGER NOT NULL,PRIMARY KEY(account,request_id)) STRICT;
 CREATE TABLE IF NOT EXISTS kunta_practices(id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,data TEXT NOT NULL CHECK(json_valid(data)),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS yinwei_practice_completions(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,battle_id TEXT NOT NULL REFERENCES kunta_practices(id) ON DELETE CASCADE,receipt_id TEXT NOT NULL UNIQUE,kind TEXT NOT NULL CHECK(kind='kuntaPractice'),outcome TEXT NOT NULL CHECK(outcome IN('won','lost','expired','abandoned','scope-left')),qualified INTEGER NOT NULL CHECK(qualified IN(0,1)),rules_version INTEGER NOT NULL,started_at INTEGER NOT NULL,completed_at INTEGER NOT NULL,PRIMARY KEY(account,battle_id)) STRICT;
 CREATE INDEX IF NOT EXISTS kunta_events_day ON kunta_events(account,source_kind,created_at);`);
 db.exec(`CREATE TABLE IF NOT EXISTS kunta_tower_battles(id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,data TEXT NOT NULL CHECK(json_valid(data)),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS yinwei_tower_completions(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,battle_id TEXT NOT NULL REFERENCES kunta_tower_battles(id) ON DELETE CASCADE,receipt_id TEXT NOT NULL UNIQUE,kind TEXT NOT NULL CHECK(kind='kuntaTower'),target_id INTEGER NOT NULL CHECK(target_id BETWEEN 1000 AND 1004),floor INTEGER NOT NULL CHECK(floor=1),outcome TEXT NOT NULL CHECK(outcome IN('won','lost','expired','abandoned','scope-left')),qualified INTEGER NOT NULL CHECK(qualified IN(0,1)),rules_version INTEGER NOT NULL,started_at INTEGER NOT NULL,completed_at INTEGER NOT NULL,PRIMARY KEY(account,battle_id)) STRICT;
 -- Keep the historic one-floor CHECK constraint and mission proof table intact.
 CREATE TABLE IF NOT EXISTS yinwei_upper_tower_completions(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,battle_id TEXT NOT NULL REFERENCES kunta_tower_battles(id) ON DELETE CASCADE,receipt_id TEXT NOT NULL UNIQUE,kind TEXT NOT NULL CHECK(kind='kuntaTower'),target_id INTEGER NOT NULL CHECK(target_id BETWEEN 1005 AND 1044),floor INTEGER NOT NULL CHECK(floor BETWEEN 2 AND 9 AND floor=1+(target_id-1000)/5),outcome TEXT NOT NULL CHECK(outcome IN('won','lost','expired','abandoned','scope-left')),qualified INTEGER NOT NULL CHECK(qualified IN(0,1)),rules_version INTEGER NOT NULL,started_at INTEGER NOT NULL,completed_at INTEGER NOT NULL,PRIMARY KEY(account,battle_id)) STRICT;`);
 const all=(sql,...args)=>db.prepare(sql).all(...args);
 function read(account){
  const row=one('SELECT data FROM kunta_state WHERE account=?',account);
  if(!row)return null;
  const state=JSON.parse(row.data);
  if(state.dojo?.active)Object.defineProperty(state,'urgeProgress',{get:()=>urges.total(account,state.dojo.active.id)});
  // Every writer (sparring, tower, training and material prizes) uses the
  // same private clock. Keep its source out of saves and public cards.
  if(trialPeriods)Object.defineProperty(state,'energyHistory',{get(){
    const spans=trialPeriods(account);
    if(!spans.length||state.dojo?.energyAt!=null)return {spans};
    const enrolled=one("SELECT created_at FROM kunta_events WHERE account=? AND source_kind='enroll' AND source_id='starter'",account);
    return {spans,enrolledAt:enrolled?.created_at};
  }});
  return state;
 }
 const items=account=>all(`SELECT i.*,coalesce(r.rank,0) AS rank,w.remaining AS durability
   FROM kunta_items i LEFT JOIN kunta_item_ranks r USING(account,instance_id)
   LEFT JOIN kunta_item_wear w USING(account,instance_id) WHERE i.account=? ORDER BY i.rowid`,account);
 const write=(account,state)=>run('INSERT INTO kunta_state VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',account,JSON.stringify(state),now());
 const upkeep=createDurability({db,one,run,event,persist,write,activeTrial,now});
 const readPractice=(account,id)=>{const row=id?one('SELECT data FROM kunta_practices WHERE account=? AND id=?',account,id):null;return row?JSON.parse(row.data):null;};
 const writePractice=(account,b)=>run('INSERT INTO kunta_practices VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',b.id,account,JSON.stringify(b),b.startedAt,now());
 const readTower=(account,id)=>{const row=id?one('SELECT data FROM kunta_tower_battles WHERE account=? AND id=?',account,id):null;return row?JSON.parse(row.data):null;};
 const currentTower=(account,state)=>readTower(account,state?.towerId);
 const writeTower=(account,b)=>run('INSERT INTO kunta_tower_battles VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',b.id,account,JSON.stringify(b),b.startedAt,now());
 const actor=account=>{requireAccount(account);return requireProfile(account);};
 function eligibility(profile){
  const row=one('SELECT data FROM yinwei_mission_state WHERE account=?',profile.account);let mission=null;try{mission=row?JSON.parse(row.data):null;}catch{}
  const guarded=profile.scene===R.enrollScene&&mission?.index===0&&mission.progress?.guard===true&&Number.isSafeInteger(mission.progress.guardAt);
  const completed=Array.isArray(mission?.completed)&&mission.completed.some(value=>value.id===1&&typeof value.receiptId==='string'&&value.receiptId.length>=8&&Number.isSafeInteger(value.completedAt));
  return {eligible:R.allowedScenes.includes(profile.scene)&&(guarded||completed),scene:R.enrollScene,guardRequired:!completed&&!guarded};
 }
 function currentPractice(account,state){return readPractice(account,state?.practiceId);}
 function activeInScope(account,b){if(!b||b.status!=='active'||now()>=b.expiresAt)return false;const profile=actor(account);return profile.server===b.server&&profile.scene===b.scene;}
 function towerInScope(profile,b){
  const target=TOWER_TARGET_BY_ID.get(b?.target?.targetId);
  return !!target&&b.floor===target.floor&&b.scene===target.scene&&b.returnScene===target.scene&&
   b.target.floor===target.floor&&b.target.scene===target.scene&&profile.server===b.server&&
   profile.scene===target.scene&&!profile.visitOwner&&!profile.visitTeamId;
 }
 function requireContestFloor(account,b,context){
  const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
  if(!live||live.scene!==b.scene||live.server!==b.server||live.owner||live.teamId!=null)
   fail(409,'SPORTS_TOWER_ROOM','请回到原站台和楼层，等待场景同步后重试。');
 }
 function activeTower(account,b){return !!b&&b.status==='active'&&now()<b.expiresAt&&towerInScope(actor(account),b);}
 const meditation=createMeditation({now,uuid,one,run,transaction,actor,read,write,getLiveActor,addXp,maxXp,event,isDeploymentDraining,
   combatBusy:(account,state)=>isFighting(account,state)||isOtherCombatBusy(account)});
 function isKuntaBusy(account){const state=read(account);return isFighting(account,state)||meditation.running(account,state);}
 function isFighting(account,state){return activeInScope(account,state?.camp)||activeInScope(account,state?.hunt)||activeInScope(account,state?.expedition)||activeInScope(account,currentPractice(account,state))||activeTower(account,currentTower(account,state));}
 function dailyXpWins(account){return one("SELECT COUNT(*) AS n FROM kunta_events WHERE account=? AND source_kind='practice' AND json_extract(payload,'$.day')=? AND json_extract(payload,'$.xpQuotaUsed')=1",account,day(now())).n;}
 function grant(account,state,itemId,sourceId,slot=null){
  if(!KUNTA_ITEM_BY_ID.has(itemId))throw new TypeError('Unknown trusted Kunta item');const instanceId=uuid();
  run('INSERT INTO kunta_items VALUES(?,?,?,?)',account,instanceId,itemId,sourceId);if(slot!==null)state.loadout[slot]=instanceId;
  return {...kuntaItemProjection({instance_id:instanceId,item_id:itemId},{privateFields:true,equippedSlot:slot}),instanceId,itemId};
 }
 function addXp(state,amount){const added=Math.min(amount,Math.max(0,maxXp-state.totalXp));state.totalXp+=added;return added;}
 function event(account,kind,sourceId,payload,time=now()){return Number(run('INSERT OR IGNORE INTO kunta_events VALUES(?,?,?,?,?,?)',account,kind,sourceId,R.version,JSON.stringify(payload),time).changes)>0;}
 // Pass only levels earned by verified play to the oath hook. A gift
 // can itself finish a level, but must never create a chain of new gifts.
 function levelNotifications(account,state,amount){
  if(!amount)return {};
  const from=kuntaGrowth(state.totalXp-amount).level,to=kuntaGrowth(state.totalXp).level;
  const members=to>from?onLevelEarned(account,from,to):[];
  return members.length?{notifyOathMembers:members}:{};
 }
 // The competition grants actual weapon copies. Before enrollment these
 // rows stay unassigned, and appear alongside the newly granted starter kit.
 function grantCutePencils(account,number,quantity,time){
  if(!Number.isSafeInteger(number)||number<1||![50,80].includes(quantity))throw Error('Invalid exhibition award');
  const state=read(account),itemId='relic:61020013',source='cute-home:'+number;
  if(state){
   idle(account);deriveKuntaCombat(state,items(account));
   if(state.revision>=Number.MAX_SAFE_INTEGER)fail(409,'KUNTA_STATE_INVALID','隐卫资料需要核对。');
  }
  if(!event(account,'cute-home',String(number),{itemId,quantity},time))
   fail(409,'CUTE_HOME_TAKEN','本轮铅笔已经领取。');
  for(let i=0;i<quantity;i++)grant(account,state,itemId,source);
  if(state){state.revision++;write(account,state);}
  return !!state;
 }
 function grantPartyRelic(account,itemId){
  const state=read(account);
  if(!state)fail(409,'KUNTA_NOT_ENROLLED','请先到密道登记成为隐卫，再回来选装备。');
  idle(account);
  const bag=items(account);
  deriveKuntaCombat(state,bag);
  if(bag.some(r=>r.item_id===itemId))fail(409,'KUNTA_RELIC_OWNED','已经拥有这件装备。');
  if(state.revision>=Number.MAX_SAFE_INTEGER)fail(409,'KUNTA_STATE_INVALID','隐卫资料需要核对。');
  const made=grant(account,state,itemId,'ghost-party:'+itemId);
  if(!event(account,'ghost-party',itemId,{itemId,instanceId:made.instanceId}))fail(409,'GHOST_PARTY_OWNED','已经兑换过这件装备。');
  state.revision++;write(account,state);
  return {revision:state.revision};
 }
 // Private callback. The ticket and the three rolls belong to the hammer,
 // never to the client. A null result means the farm receives the prize.
 function grantWinterPrize(account,hammer,roll,time){
  const state=read(account);
  if(!state)return null;
  idle(account);
  const bag=items(account);
  deriveKuntaCombat(state,bag);
  const rare=['relic:61020007','relic:61020012','relic:61020042'].filter(id=>!bag.some(r=>r.item_id===id));
  let reward;
  if(roll<10&&rare.length){
   const itemId=rare[roll%rare.length],item=KUNTA_ITEM_BY_ID.get(itemId);
   const made=grant(account,state,itemId,'winter-gold:'+hammer);
   reward={kind:'relic',itemId,name:item.name,quantity:1,instanceId:made.instanceId,level:item.levelReq};
  }else if(roll<50&&(state.cardStock?.[ENVOY_CARD]??0)<100){
   const left=stockWinterCard(state);
   reward={kind:'card',itemId:ENVOY_CARD,name:'1次双倍经验卡',quantity:1,left};
  }else return null;
  if(!Number.isSafeInteger(state.revision+1))fail(409,'KUNTA_STATE_INVALID','请核对隐卫记录。');
  if(!event(account,'winter-gold',hammer,reward,time))fail(409,'KUNTA_WINTER_PRIZE','请核对原来的金蛋收据。');
  state.revision++;write(account,state);
  return {reward,revision:state.revision};
 }
 function creditOathExperience(account,giftId,amount){
  const state=read(account);
  if(!state)fail(409,'KUNTA_NOT_ENROLLED','请先到密道登记成为隐卫，再回牧场领奖');
  idle(account);
  deriveKuntaCombat(state,items(account));
  if(!Number.isSafeInteger(amount)||amount<1||state.revision>=Number.MAX_SAFE_INTEGER)fail(409,'KUNTA_STATE_INVALID','隐卫资料异常，请稍后重试');
  const xpAdded=addXp(state,amount);
  if(!xpAdded)fail(409,'KUNTA_MAX_LEVEL','你已经达到隐卫等级上限');
  if(!event(account,'oath',giftId,{kind:'oathExperience',xpAdded,itemsGranted:[],rulesVersion:R.version,economicReward:null})){
   fail(409,'OATH_GIFT_TAKEN','这份结义经验已经领取');
  }
  state.revision++;write(account,state);
  return {xpAdded,level:kuntaGrowth(state.totalXp).level,revision:state.revision};
 }
 function recordKuntaPracticeCompletion(account,battleId){
  const receipt=one("SELECT * FROM yinwei_practice_completions WHERE account=? AND battle_id=? AND kind='kuntaPractice'",account,battleId),battle=readPractice(account,battleId),state=read(account);
  if(!receipt||!state||!battle||receipt.rules_version!==R.version||battle.rulesVersion!==R.version||receipt.outcome!==battle.status||receipt.started_at!==battle.startedAt||receipt.completed_at!==battle.endedAt)fail(400,'KUNTA_RECEIPT','修炼回执无法核对');
  const existing=one("SELECT payload FROM kunta_events WHERE account=? AND source_kind='practice' AND source_id=? AND effect_version=?",account,battleId,R.version);if(existing)return {...JSON.parse(existing.payload),replayed:true};
  const qualified=receipt.outcome==='won'&&receipt.qualified===1&&battle.attacks>0&&battle.enemyHp===0;
  const xpQuotaUsed=qualified&&dailyXpWins(account)<R.dailyXpWins,xpAdded=xpQuotaUsed?addXp(state,R.practiceXp):0,itemsGranted=[];
  if(qualified){state.qualifiedWins++;const itemId=KUNTA_WIN_ITEMS[state.qualifiedWins-1];if(itemId)itemsGranted.push(grant(account,state,itemId,receipt.receipt_id));}
  const effect={kind:'kuntaPracticeGrowth',receiptId:receipt.receipt_id,battleId,outcome:receipt.outcome,qualified,day:day(now()),xpQuotaUsed,xpAdded,itemsGranted,rulesVersion:R.version,economicReward:null};
  if(!event(account,'practice',battleId,effect))throw new Error('Kunta practice effect collision');
  tasks.observe(account,1,battleId,effect);
  state.revision++;write(account,state);return {...effect,...levelNotifications(account,state,xpAdded)};
 }
 function finishPractice(account,state,b,status){
  if(b.status!=='active')return null;b.status=status;b.endedAt=now();b.qualified=status==='won'&&b.attacks>0;b.receiptId='kunta-practice:'+b.id;
  writePractice(account,b);run('INSERT INTO yinwei_practice_completions VALUES(?,?,?,?,?,?,?,?,?)',account,b.id,b.receiptId,'kuntaPractice',status,b.qualified?1:0,b.rulesVersion,b.startedAt,b.endedAt);
  // The ledger, snapshot, growth and owned item inserts share one transaction.
  const growth=recordKuntaPracticeCompletion(account,b.id);Object.assign(state,read(account));return growth;
 }
 // One bonus for each target/outcome per local day. Read only immutable
 // settlement events; abandoning, timed-out and old zero-reward fights do not
 // consume the slot. Both visual skip and paced turns call finishTower.
 function paidTowerResults(account,time){
  const start=day(time)*86400000-R.dayOffsetMinutes*60000;
  return all(`SELECT json_extract(payload,'$.targetId') AS targetId,json_extract(payload,'$.outcome') AS outcome
   FROM kunta_events WHERE account=? AND source_kind='tower' AND created_at>=? AND created_at<?
   AND json_extract(payload,'$.prize')='awarded'`,account,start,start+86400000);
 }
 function applyTowerPrize(account,state,b,growth){
  // Old saves retain their frozen HP, damage and pre-reward contract.
  if(b.rules?.growth?.policy!==T.growth.policy||b.rules.growth.version!==T.growth.version)return;
  growth.prize='unfinished';
  if(!['won','lost'].includes(b.status))return;
  if(!b.attacks){growth.prize='needs-attack';return;}
  if(!b.qualified&&!(b.status==='lost'&&b.playerHp===0&&b.enemyHp>0))return;
  const targetId=b.target.targetId,terms=b.target.prizes?.[b.status];
  if(!terms||!TOWER_TARGET_BY_ID.has(targetId))throw Error('Missing frozen tower prize');
  if(paidTowerResults(account,b.endedAt).some(r=>r.targetId===targetId&&r.outcome===b.status)){
   growth.prize='daily-claimed';return;
  }
  if(typeof persist!=='function')throw Error('No tower wallet writer');
  const p=actor(account),gear=items(account);
  const before=deriveKuntaCombat(state,gear,p).combat;
  // 7k7k 176415 grants double XP for defeating tower monsters. Locally
  // use the higher rate, preserving an XP card if it adds nothing.
  const cardRate=multiplier(b,'xp');
  const freeRate=b.qualified&&b.envoyUntil>b.startedAt?2:1;
  // Active combat stacks the summer bonus with an XP card (4×/6×).
  // Envoy and summer are both free and never stack with each other.
  const offer=b.summer&&summerBattle(b.startedAt);
  if(b.summer&&(!offer||offer.at!==b.summer.at||offer.start!==b.summer.start||offer.end!==b.summer.end))
   fail(409,'KUNTA_TOWER_HOURS','活动时间与开战记录不符，请重新读取战报。');
  // A battle without this marker keeps its original order payout.
  const ordersEnd=b.summer?.ordersEnd;
  if(ordersEnd!==undefined&&ordersEnd!==doubleOrdersUntil(b.startedAt))
   fail(409,'KUNTA_TOWER_HOURS','密令活动与开战记录不符，请重新读取战报。');
  const ordersAdded=terms.orders*(ordersEnd?2:1);
  if(ordersEnd&&ordersAdded>0)growth.summerOrders=2;
  const rate=offer?2*cardRate:Math.max(freeRate,cardRate);
  const xpAdded=addXp(state,terms.xp*rate),bandsAdded=terms.bands*multiplier(b,'drop');
  if(offer&&xpAdded>0)growth.summerXp=2;
  else if(freeRate===2&&xpAdded>0&&xpAdded<=terms.xp*2)growth.envoyXp=2;
  awardDojoMaterials(state,b.endedAt,{bands:bandsAdded,orders:ordersAdded});
  p.coins+=terms.coins;persist(p);
  Object.assign(growth,{prize:'awarded',day:day(b.endedAt),xpAdded,bandsAdded,ordersAdded,
   worldCoins:terms.coins,economicReward:{coins:terms.coins}});
  const give=id=>grant(account,state,id,b.receiptId);
  awardTowerGear(state,gear,b,growth,give);
  awardSummerCase(state,gear,b,growth,give);
  const after=deriveKuntaCombat(state,gear,p).combat;
  if(after.level>before.level)growth.promotion={from:{level:before.level,...before.stats.total},to:{level:after.level,...after.stats.total}};
 }
 function finishTower(account,state,b,status,context){
  if(b.status!=='active')return null;b.status=status;b.endedAt=now();b.qualified=status==='won'&&b.attacks>0&&b.enemyHp===0;b.receiptId='kunta-tower:'+b.id;
  const growth={kind:'kuntaTowerSettlement',receiptId:b.receiptId,battleId:b.id,targetId:b.target.targetId,floor:b.target.floor,outcome:status,qualified:b.qualified,
   rulesVersion:b.rulesVersion,xpAdded:0,itemsGranted:[],worldCoins:0,economicReward:null};
  // The same normal combat result governs paced play and paid animation
  // skipping. Use the frozen levels before a daily reward can promote anyone.
  if(b.qualified&&Number.isSafeInteger(b.sportsWeek)&&b.endedAt>=b.startedAt&&
     unity?.slot(account,'tower',b.startedAt)===b.sportsWeek&&unity.slot(account,'tower',b.endedAt)===b.sportsWeek){
   growth.sports=unity.award(account,'tower',b.id,b.endedAt,towerRings(b.combat.level,b.target.level));
  }
  if(b.cupid&&b.qualified){
   const baby=rescueTower?.(actor(account),context,b);
   if(baby)growth.cupid=baby;
  }
  applyTowerPrize(account,state,b,growth);
  if(growth.xpAdded>0&&Number.isSafeInteger(b.wingWeek)){
   const score=wings?.rush(account,'tower:'+b.id,b.startedAt,b.endedAt,b.wingWeek,growth.xpAdded);
   if(score)growth.sports=score;
  }
  settleCard(state,b,growth,growth.summerXp?b.target.prizes[status].xp*2:0);
  if((growth.prize==='awarded'||growth.prize==='daily-claimed')&&b.attacks>0){
   const effects=upkeep.wear(account,state,b.ownedLoadout);
   if(effects.length)growth.wear=effects;
  }
  // Independent typed ledger: a private practice can never become tower proof.
  const proof=b.floor===1?'yinwei_tower_completions':'yinwei_upper_tower_completions';
  writeTower(account,b);run('INSERT INTO '+proof+' VALUES(?,?,?,?,?,?,?,?,?,?,?)',account,b.id,b.receiptId,'kuntaTower',b.target.targetId,b.target.floor,status,b.qualified?1:0,b.rulesVersion,b.startedAt,b.endedAt);
  if(!event(account,'tower',b.id,growth,b.endedAt))throw new Error('Kunta tower effect collision');
  tasks.observe(account,2,b.id,growth);
  state.revision++;write(account,state);const mission=b.floor===1?onTowerCompleted(account,b.id):null;
  if(mission&&typeof mission.then==='function')throw new TypeError('Tower completion hook must be synchronous');
  return {...growth,...levelNotifications(account,state,growth.xpAdded),...(mission?.recorded?{yinweiMissionsUpdated:{account,revision:mission.revision}}:{})};
 }
 function expire(account,state){const b=currentPractice(account,state);if(b?.status!=='active')return;
  const p=actor(account);if(now()>=b.expiresAt)finishPractice(account,state,b,'expired');else if(p.server!==b.server||p.scene!==b.scene)finishPractice(account,state,b,'scope-left');
 }
 // Previous versions allowed free floor selection. Preserve a proven upper
 // win on its own floor and a keeper win through the following floor.
 // Never infer progress from the saved position, avatar level or an invite.
 function towerProgress(account){
  const row=one(`SELECT max(floor+(target_id=999+5*floor)) AS reached FROM (
    SELECT floor,target_id FROM yinwei_tower_completions WHERE account=? AND outcome='won' AND qualified=1
    UNION ALL
    SELECT floor,target_id FROM yinwei_upper_tower_completions WHERE account=? AND outcome='won' AND qualified=1
  )`,account,account);
  const reached=row?.reached??1,floor=Math.min(9,reached);
  const {name,level,targetId,scene,fee}=TOWER_TARGET_BY_ID.get(999+5*floor);
  return {floor,complete:reached>9,keeper:{name,level,targetId,scene,fee:{...fee}}};
 }
 function towerDoorMessage(account,scene){
  if(!/^tower[1-9]F$/.test(scene))return '';
  const state=read(account);
  if(!state)return '请先到中央车站密道找铁甲守卫，登记成为隐卫。';
  const {floor,keeper}=towerProgress(account);
  if(Number(scene[5])<=floor)return '';
  // Allow an in-progress legacy fight to reconnect. Opening another fight
  // still requires the normal floor check once this one ends.
  const b=currentTower(account,state);
  if(b?.scene===scene&&activeTower(account,b))return '';
  return '请先战胜第 '+floor+' 层的'+keeper.name+' Lv'+keeper.level+'，才能进入下一层。';
 }
 function expireTower(account,state){const b=currentTower(account,state);if(b?.status!=='active')return;const p=actor(account);
  if(now()>=b.expiresAt)finishTower(account,state,b,'expired');else if(!towerInScope(p,b))finishTower(account,state,b,'scope-left');
 }
 const tasks=createDojoTasks({one,all,getLiveActor,now,idle,event,write,isDeploymentDraining});
 function getDojoTasks(account,context){
  return transaction(()=>{
   const p=actor(account);
   tasks.check(p,context);
   return tasks.view(p,read(account));
  });
 }
 const saga=createSaga({db,one,run,all,now,getLiveActor,addXp,idle,persist,event,write});
 function getSaga(a){return transaction(()=>saga.view(actor(a),read(a)));}
 const camp=createCamp({one,now,day,uuid,grant,event,write,items,getLiveActor});
 const hunt=createHunt({activeTrial,event,grant,items,uuid,write,now,getLiveActor});
 // Private checkout hook. Never auto-equip or change a frozen battle.
 function buySaleCard(account,id,itemId){
  const state=read(account);
  if(!state)fail(409,'SALE_ENROLL','请先到密道成为隐卫。');
  idle(account);
  if(!Number.isSafeInteger(state.revision+1))fail(409,'SALE_VERSION','请核对隐卫档案。');
  const left=stockSaleCard(state,itemId);
  if(!event(account,'envoy-sale',id,{itemId,left}))fail(409,'SALE_ORDER','请核对上一次购买结果。');
  state.revision++;write(account,state);
  return {left,revision:state.revision};
 }
 const crater=createCraterRescue({now,transaction,actor,read,write,persist,one,run,getLiveActor,event,idle,isDeploymentDraining});
 const trailGifts=createTrailGifts({now,transaction,actor,read,write,items,grant,one,all,run,getLiveActor,event,idle,isDeploymentDraining});
 const {getFortune,fortuneAction,record:markFortune,yearBonus}=createFortune({dreamCapsuleIncome,activeTrial,walletProjection,purchaseBoxCrystalItem,trialPeriods,grant,db,one,all,run,read,write,now,transaction,actor,idle,event,getLiveActor,isDeploymentDraining});
 const bountyHelp=createBountyHelp({db,actor,read,write,event,friend:bountyFriend});
 const bounties=createBounties({bountyHelp,actor,getLiveActor,one,run,now,read,write,transaction,event,idle,isDeploymentDraining});
 const snowman=createSnowman({db});
 const forks=createExpeditionForks({one,all,event,now,write,persist,getLiveActor});
 const expeditions=createExpeditions({drawCastle,lightBattle,
  buyCastle:(account,b)=>payCastleCard(account,b,walletProjection(account),purchaseBoxCrystalItem),
  snowman,dragonField,talent,bountyHelp,activeTrial,yearBonus,markFortune,event,grant,items,addXp,levelNotifications,uuid,write,now});
 const journey=createJourney({towerProgress,db,one,all,run,now,getLiveActor,items,addXp,event,write,persist,idle});
 function getJourney(account){return transaction(()=>journey.view(actor(account),read(account)));}
 function expireCombat(account,state){
  expire(account,state);expireTower(account,state);
  if(state.camp?.status==='active')camp.expire(actor(account),state);
  if(state.hunt?.status==='active')hunt.expire(actor(account),state);
  if(state.expedition?.status==='active')expeditions.expire(actor(account),state);
 }
 function onKuntaScopeChanged(profile,saved){
  if(saved&&(profile.scene!==saved.scene||profile.server!==saved.server||profile.visitOwner!==saved.visitOwner||profile.visitTeamId!==saved.visitTeamId))
   saga.depart(profile.account);
  const account=requireAccount(profile?.account),state=read(account),b=currentPractice(account,state),tower=currentTower(account,state);
  if(saved?.scene==='meditationRoom'&&(profile.scene!==saved.scene||profile.server!==saved.server||
     (profile.visitOwner||'')!==(saved.visitOwner||'')||profile.visitTeamId!=null))meditation.depart(account,state);
  if(camp.expire(profile,state))return {recorded:true,revision:state.revision};
  if(hunt.expire(profile,state))return {recorded:true,revision:state.revision};
  const closed=expeditions.expire(profile,state);
  if(closed)return {recorded:true,revision:state.revision,growth:closed};
  if(tower?.status==='active'&&!towerInScope(profile,tower)){const growth=finishTower(account,state,tower,'scope-left');return {recorded:true,revision:state.revision,growth};}
  if(b?.status!=='active')return {recorded:false};
  // profile is the host's validated, just-written canonical location. No
  // browser close, client outcome, cosmetic change or movement is evidence.
  if(profile.server===b.server&&profile.scene===b.scene)return {recorded:false};
  const growth=finishPractice(account,state,b,'scope-left');return {recorded:true,revision:state.revision,growth};
 }
 function projection(account,state,{privateFields=false}={}){
  if(!state)return null;const rows=items(account),derived=deriveKuntaCombat(state,rows,actor(account)),loadout=privateFields?derived.privateLoadout:derived.publicLoadout;
  const dto={account,...(derived.combat.capMask&&{capMask:derived.combat.capMask}),schemaVersion:state.schemaVersion,rulesVersion:state.rulesVersion,revision:state.revision,...derived.growth,attribute:derived.privateLoadout.mask?.attribute??'普通',
   stamina:derived.combat.stats.total.stamina,strength:derived.combat.stats.total.strength,agility:derived.combat.stats.total.agility,stats:clone(derived.combat.stats),
   loadout,slots:derived.slots.map(value=>({...value,item:privateFields?loadout.auxiliary[value.index]:value.item})),chapterCount:state.chapterCount,completedLessons:state.chapterCount,avatar:readPublicYinweiAppearance(one,account)||projectYinweiAppearance({data:JSON.stringify({avatar:state.avatar})},null)||defaultMissionAvatar()};
  if(privateFields){const equipped=new Map([['weapon',state.loadout.weapon],['talisman',state.loadout.talisman],['mask',state.loadout.mask??null],...state.loadout.auxiliary.map((id,index)=>[index,id])].filter(([,id])=>id!==null).map(([slot,id])=>[id,slot]));
   dto.secretOrders=state.secretOrders??0;
   const clock=now();
   const aid=sparring.aid.available(account,clock);
   if(aid)dto.mentorAid=aid;
   dto.battleHours=battleHours(clock);
   const sessions=dungeonHours(clock);
   if(sessions.length)dto.dungeonHours=sessions;
   const ordersEnd=doubleOrdersUntil(dto.battleHours.start);
   if(ordersEnd)dto.battleHours.ordersEnd=ordersEnd;
   dto.relicStock=relicStock(state);
   dto.forgedWeapons=forgedWeapons(db,account);
   dto.supplies=supplyView(state);
   dto.bag=rows.map(row=>kuntaItemProjection(row,{privateFields:true,equippedSlot:equipped.get(row.instance_id)??null}));
   dto.dojo=dojoView(state,actor(account),now());
   if(state.meditation?.active)dto.dojo.meditating=true;
   const b=currentPractice(account,state),effect=b?.receiptId?one("SELECT payload FROM kunta_events WHERE account=? AND source_kind='practice' AND source_id=? AND effect_version=?",account,b.id,R.version):null,growth=effect?JSON.parse(effect.payload):null;
   dto.practice=b?{...clone(b),growth,receipt:b.receiptId?{id:b.receiptId,kind:'kuntaPractice',outcome:b.status,qualified:b.qualified,xpAdded:growth?.xpAdded??0,itemsGranted:clone(growth?.itemsGranted??[]),rulesVersion:b.rulesVersion}:null}:null;
   dto.practiceProgress={qualifiedWins:state.qualifiedWins,dailyXpWins:dailyXpWins(account),xpWinsRemaining:Math.max(0,R.dailyXpWins-dailyXpWins(account))};
   const tower=currentTower(account,state),towerEffect=tower?.receiptId?one("SELECT payload FROM kunta_events WHERE account=? AND source_kind='tower' AND source_id=? AND effect_version=?",account,tower.id,R.version):null,towerGrowth=towerEffect?JSON.parse(towerEffect.payload):null;
   const trial=activeTrial(account,now());
   if(trial)dto.towerEnvoyUntil=trial.expiresAt;
   dto.pillow=pillowView(state);
   dto.envoyCard={itemId:ENVOY_CARD,claimed:state.envoyCard??null,available:!!trial&&!state.envoyCard};
   dto.towerProgress=towerProgress(account);
   dto.towerMisses={...state.towerMisses};
   dto.summerCase=caseProgress(state,rows);
   dto.towerPrizes=paidTowerResults(account,now()).map(({targetId,outcome})=>({targetId,outcome}));
   dto.tower=tower?{...Object.fromEntries(Object.entries(clone(tower)).filter(([key])=>key!=='missionScope'&&key!=='sportsWeek'&&key!=='wingWeek'&&key!=='cupid')),growth:towerGrowth,receipt:tower.receiptId?{id:tower.receiptId,kind:'kuntaTower',battleId:tower.id,targetId:tower.target.targetId,floor:tower.target.floor,returnScene:tower.returnScene,outcome:tower.status,qualified:tower.qualified,
    xpAdded:towerGrowth?.xpAdded??0,itemsGranted:clone(towerGrowth?.itemsGranted??[]),worldCoins:towerGrowth?.worldCoins??0,economicReward:clone(towerGrowth?.economicReward??null),
    ...(towerGrowth?.cupid?{cupid:clone(towerGrowth.cupid)}:{}),
    ...(towerGrowth?.summerCase?{summerCase:clone(towerGrowth.summerCase)}:{}),
    ...(towerGrowth?.wear?{wear:clone(towerGrowth.wear)}:{}),
    ...(towerGrowth?.treasure?{treasure:towerGrowth.treasure}:{}),
    ...(towerGrowth?.towerMask?{towerMask:towerGrowth.towerMask}:{}),
    ...(towerGrowth?.sports?{sports:clone(towerGrowth.sports)}:{}),
    ...(towerGrowth?.summerOrders?{summerOrders:towerGrowth.summerOrders}:{}),
    ...(towerGrowth?.summerXp?{summerXp:towerGrowth.summerXp}:{}),
    ...(towerGrowth?.envoyXp?{envoyXp:towerGrowth.envoyXp}:{}),
    ...(towerGrowth?.cardUsed?{cardUsed:clone(towerGrowth.cardUsed)}:{}),
    ...(towerGrowth?.prize?{prize:towerGrowth.prize,bandsAdded:towerGrowth.bandsAdded??0,ordersAdded:towerGrowth.ordersAdded??0,
      promotion:clone(towerGrowth.promotion??null)}:{}),rulesVersion:tower.rulesVersion}:null}:null;
   const bounty=currentBounty(state,now());if(bounty)dto.bounty=bounty;
   if(state.rabbit||actor(account).scene==='5'||state.expedition?.target?.key==='event:rabbit')
    dto.rabbit={target:pastureRabbit(),first:state.rabbit?clone(state.rabbit):null};
   if(actor(account).scene==='midao'||state.expedition?.target?.key==='event:snowman')
    dto.snowman={...snowman.read(account,now()),target:snowmanTarget()};
   if(state.capsules?.draws||state.duoduoUsed){
    const scene=actor(account).scene;
    dto.duoduo={...duoduoPasses(state),nearby:duoduoScenes.includes(scene),target:duoduoTarget(scene)};
   }
   if(state.nian){
    const scene=actor(account).scene;
    dto.nian={tickets:state.nian.tickets,target:nianTarget(scene),nearby:nianScenes.includes(scene),bonus:nianBonus(loadout)};
   }
   dto.castle=castleView(state,actor(account),rows,clock);
   if(state.campus||state.expedition?.earnsTickets||['4','boxSchool'].includes(actor(account).scene))dto.campus=campusView(state);
   if(actor(account).scene==='illusionSwamp')dto.mushroom=mushroomView(state);
   if(state.raids)dto.raids=clone(state.raids);
   if(state.expedition)dto.expedition=clone(state.expedition);
   if(state.hunt){
    dto.hunt=clone(state.hunt);
    dto.hunt.misses=state.huntProgress?.misses??0;
   }
   dto.explored=clone(state.explored??{});
   dto.forks=forks.view(account,state);
   dto.craterStones=state.craterStones??0;
   dto.craterDonated=state.craterDonated??0;
   dto.busy=isKuntaBusy(account)||isOtherCombatBusy(account);dto.combat=clone(derived.combat);
  }return dto;
 }
 function getPublicKunta(account){try{return projection(account,read(account));}catch(error){if(error.code==='KUNTA_STATE_INVALID')return null;throw error;}}
 function getCombatSnapshot(account){const state=read(account);if(!state)fail(409,'KUNTA_NOT_ENROLLED','请先成为隐卫再使用当前装备挑战');return clone(deriveKuntaCombat(state,items(account),actor(account)).combat);}
 function walletProjection(account){
  if(typeof getBoxCrystals!=='function')return null;
  const response=getBoxCrystals(account),w=response?.boxCrystals;
  if(response?.then||!w||!Number.isSafeInteger(w.balance)||w.balance<0||w.balance>1e9||!Number.isSafeInteger(w.revision)||w.revision<0||w.rules?.initialBalance!==0||w.rules?.coinsPerCrystal!==1000||w.rules?.towerSkipCost!==2||w.rules?.singlePlayerOnly!==true)throw new TypeError('Invalid synchronous box crystal projection');
  // The wallet's profile is intentionally ignored. It cannot overwrite the
  // current battle or any profile changed by its synchronous completion hook.
  return clone(w);
 }
 function view(account,extra={}){
  const profile=actor(account),wallet=walletProjection(account),state=read(account);
  const kunta=projection(account,state,{privateFields:true}),serverTime=now();
  const inCave=state&&profile.scene==='9'&&!profile.visitOwner&&!profile.visitTeamId;
  return {kunta,enrollment:eligibility(profile),serverTime,...(wallet?{boxCrystals:wallet}:{}),
   ...(kunta&&{pencilShop}),
   ...(kunta&&wallet&&typeof purchaseBoxCrystalItem==='function'?{bandShop}:{}),
   ...(inCave?{camp:camp.view(account,state,serverTime)}:{}),...extra};
 }
 function getKunta(account){
  return transaction(()=>{
   const p=actor(account),state=read(account);
   if(state)expireCombat(account,state);
   return view(account,state&&p.scene==='meditationRoom'?{dojoVisitors:sparring.ownTitles(account)}:{});
  });
 }
 const urges=createTrainingUrges({db,one,run,transaction,read,write,actor,day,now,getLiveActor,isDeploymentDraining});
 const coaching=createPupilTraining({db,one,run,transaction,read,write,actor,now,getLiveActor,isDeploymentDraining,
  persist,addXp,levelNotifications,draw:drawPupilPrize,busy:(a,s)=>isFighting(a,s)||isOtherCombatBusy(a)});
 const sparring=createSparring({db,one,run,all,actor,read,project:getPublicKunta,day,now,uuid,persist,addXp,event});
 function getKuntaRecords(account,options){
  return transaction(()=>({records:sparring.records(actor(account),options),serverTime:now()}));
 }
 function getSparring(account,options,context){
  return transaction(()=>{
   const visit=sparring.get(actor(account),options);
   if(context?.sessionId)urges.offer(account,visit.venue,context);
   const result=view(account,{visit});
   if(context?.sessionId)coaching.offer(account,visit.venue,context,result);
   return result;
  });
 }
 function idle(account){if(isKuntaBusy(account)||isOtherCombatBusy(account))fail(409,'KUNTA_BUSY','请先结束当前修炼或好友挑战');}
 function atMerchant(p,context,request=p){
  const live=context?.sessionId&&getLiveActor(p.account,{sessionId:context.sessionId});
  if(!live||!['3','beach','matou'].includes(p.scene)||p.visitOwner||p.visitTeamId||
    p.scene!==live.scene||p.server!==live.server||p.scene!==request.scene||p.server!==request.server)
   fail(409,'KUNTA_MERCHANT_SCENE','请在城西、码头或海滩重新找路易88');
 }
 // 12115 是矿石，不是隐卫材料。使用矿场同一份库存和定价，不能推进 1032。
 const honey=row=>Array.isArray(row)&&mineralFor(row[0])===HONEY_AMBER;
 const honeyCount=p=>p.inventory.gems.filter(honey).length;
 function merchantView(p,state){
  return {account:p.account,scene:p.scene,server:p.server,enrolled:!!state,coins:p.coins,
   revision:state?.revision??0,offers:materialOffers(state,now()),
   amber:{itemId:HONEY_AMBER.id,name:HONEY_AMBER.name,price:HONEY_AMBER.price,count:honeyCount(p)}};
 }
 function getMerchant(account,context){
  return transaction(()=>{
   const p=actor(account);atMerchant(p,context);
   return merchantView(p,read(account));
  });
 }
 // Scene 1007..1015 calls guidUpModify. Costs and ranks below are local, not Flash prices.
 function atTrainer(p,context,request=p){
  const live=context?.sessionId&&getLiveActor(p.account,{sessionId:context.sessionId});
  if(!live||!/^tower[1-9]F$/.test(p.scene)||p.visitOwner||p.visitTeamId||
    p.scene!==live.scene||p.server!==live.server||p.scene!==request.scene||p.server!==request.server)
   fail(409,'KUNTA_TRAINER_SCENE','请回到本人所在的使命之塔楼层，再找小强训练师');
 }
 function trainingBench(p,state){
  const account=p.account,k=projection(account,state,{privateFields:true}),gear=[],envoy=!!activeTrial(account,now());
  for(const item of k?.bag??[]){
   if(!Object.hasOwn(KUNTA_STARS,item.type))continue;
   const rank=item.rank??0,cost=KUNTA_TEMPER[rank],star=KUNTA_STARS[item.type];
   const next=cost?{...cost,level:Math.max(cost.level,item.levelReq)}:null;
   gear.push({instanceId:item.instanceId,itemId:item.itemId,name:item.name,type:item.type,rank,
    equipped:item.equippedSlot===item.type,strength:item.bonuses.strength,stamina:item.bonuses.stamina,
    increase:star.amount,next,durability:item.durability,maxDurability:item.maxDurability,
    repair:repairPrice(item.durability,envoy)});
  }
  return {account,server:p.server,scene:p.scene,revision:k?.revision??0,enrolled:!!k,busy:k?.busy??false,
   coins:p.coins,orders:k?.secretOrders??0,bands:k?.dojo?.bands??0,level:k?.level??0,limit:KUNTA_TEMPER.length,gear};
 }
 function getTrainer(account,context){
  return transaction(()=>{
   const p=actor(account);atTrainer(p,context);
   const state=read(account);if(state)expireCombat(account,state);
   return trainingBench(p,state);
  });
 }
 function temper(account,p,state,body){
  idle(account);
  const bench=trainingBench(p,state),gear=bench.gear.find(g=>g.instanceId===body.instanceId);
  if(!gear)fail(403,'KUNTA_ITEM_NOT_OWNED','请从自己的武器或面具中选择');
  if(!gear.next)fail(409,'KUNTA_RANK_MAX','这件装备已经升到最高星了');
  const {level,bands,orders}=gear.next;
  if(bench.level<level)fail(409,'KUNTA_ITEM_LEVEL','需要昆塔等级 Lv'+level);
  if(bench.orders<orders||bench.bands<bands)fail(409,'KUNTA_RANK_SUPPLIES','密令或橡皮筋不足，到道场训练或挑战塔怪吧');
  // Do not rebuild an inventory or overwrite a running training timer.
  state.secretOrders-=orders;state.dojo.bands-=bands;
  const rank=gear.rank+1,receipt={kind:'temper',instanceId:gear.instanceId,itemId:gear.itemId,rank,bands,orders};
  run('INSERT INTO kunta_item_ranks VALUES(?,?,?) ON CONFLICT(account,instance_id) DO UPDATE SET rank=excluded.rank',account,gear.instanceId,rank);
  if(!event(account,'temper',body.requestId,receipt))throw Error('Kunta upgrade effect collision');
  state.revision++;write(account,state);
  return {upgrade:receipt};
 }
 function kuntaAction(account,body,context){
  if(body?.action==='meditate')return meditation.act(account,body,context);
  if(body?.action==='urgeTraining')return urges.act(account,body,context);
  if(body?.action==='coachPupil')return coaching.act(account,body,context);
  if(body?.action==='checkPencil'){
   fields(body,['action','owner','requestId']);token(body.requestId);
   checkPencilIntent(account,body);
   return transaction(()=>view(account,{replayed:true,pencilPurchase:pencilLookup(one,account,body.requestId)}));
  }
  if(body?.action==='checkCastleCard'){
   fields(body,['action','owner','requestId']);
   checkCastleOrder(account,body);
   return transaction(()=>view(account,{replayed:true,castleRoll:castleCardLookup(one,account,body.requestId)}));
  }
  if(body?.action==='checkBands'){
   fields(body,['action','owner','requestId']);
   checkBandIntent(account,body);
   return transaction(()=>view(account,{replayed:true,bandPurchase:bandLookup(one,account,body.requestId)}));
  }
  const allowed={buyPencil:pencilFields,buyBands:bandFields,sellAmber:['action','itemId','scene','server','requestId','expectedCount'],
   sellMaterial:['action','itemId','scene','server','requestId','expectedRevision'],
   repair:repairFields,
   temper:['action','instanceId','scene','server','requestId','expectedRevision'],
   exchangeSupply:['action','itemId','requestId','expectedRevision','scene','server'],
   claimPillow:['action','itemId','requestId','expectedRevision','scene','server','confirmed'],
   claimEnvoyCard:['action','itemId','requestId','expectedRevision','scene','server','confirmed'],
   switchCard:['action','itemId','requestId','expectedRevision','scene','server'],
   craftWeapon:['action','itemId','instanceId','confirmed','requestId','expectedRevision','scene','server'],
   craftRelic:['action','itemId','requestId','expectedRevision','scene','server'],
   journeyLesson:['action','lesson','requestId','expectedRevision','scene','server'],
   ...DOJO_ACTION_FIELDS,...TASK_FIELDS,...SAGA_FIELDS,...CAMP_FIELDS,...HUNT_FIELDS,...EXPEDITION_FIELDS,...FORK_FIELDS,spar:SPARRING_FIELDS,dismissPupil:DISMISS_FIELDS,claimMentor:AID_FIELDS,claimMasterReward:PAY_FIELDS,sparCollect:COLLECT_FIELDS,enroll:['action','requestId','expectedRevision'],equip:['action','requestId','expectedRevision','instanceId','slot'],unequip:['action','requestId','expectedRevision','slot'],startPractice:['action','requestId','expectedRevision'],turn:['action','requestId','battleId','turn','move'],abandon:['action','requestId','battleId'],
   startTower:['action','requestId','expectedRevision','targetId'],towerTurn:['action','requestId','battleId','targetId','turn','move'],abandonTower:['action','requestId','battleId','targetId'],skipTower:['action','requestId','battleId','targetId','turn','expectedRevision']};
  if(body?.action==='startTower'&&Object.hasOwn(body,'mentorAidId')){
   if(!validAidId(body.mentorAidId))fail(400,'KUNTA_MENTOR_FIELDS','请重新选择本场助战。');
   allowed.startTower=[...allowed.startTower,'mentorAidId'];
  }
  if(body?.action==='spar'&&Object.hasOwn(body,'seat'))allowed.spar=[...allowed.spar,'seat'];
  if(body?.action==='startCastleBook'&&body.scene==='blackHole')
   allowed.startCastleBook=[...allowed.startCastleBook,'areaId','clockId'];
  if(body?.action==='startRaid'&&Object.hasOwn(body,'airMs'))allowed.startRaid=[...allowed.startRaid,'airMs'];
  if(body?.action==='startRaid'&&Object.hasOwn(body,'braveHp'))allowed.startRaid=[...allowed.startRaid,'braveHp'];
  if(typeof body?.action!=='string'||!Object.hasOwn(allowed,body.action))fail(400,'KUNTA_ACTION','请选择有效的昆塔操作');fields(body,allowed[body.action]);token(body.requestId);
  if('expectedRevision'in body&&(!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0))fail(400,'KUNTA_REVISION','昆塔状态版本无效');
  const bands=body.action==='buyBands',pencil=body.action==='buyPencil',purchase=bands||pencil;
  if(body.action==='useCastleCard')checkCastleOrder(account,body);
  if(pencil)checkPencilIntent(account,body);
  if(bands)checkBandIntent(account,body);
  const amber=body.action==='sellAmber';
  if(amber&&(body.itemId!==HONEY_AMBER.id||!Number.isSafeInteger(body.expectedCount)||body.expectedCount<1||
    typeof body.scene!=='string'||!Number.isSafeInteger(body.server)||body.server<=0))
   fail(400,'MERCHANT_AMBER','请选择要出售的老蜜琥珀');
  const freeCard=body.action==='claimEnvoyCard',pillow=body.action==='claimPillow';
  const usePillow=body.action==='useTonic'&&body.itemId===PILLOW.itemId;
  if((pillow||usePillow)&&(!Number.isSafeInteger(body.expectedRevision)||
     pillow&&(body.confirmed!==true||body.itemId!==PILLOW.itemId)))
   fail(400,'KUNTA_SUPPLY_CONFIRM','请核对塑型枕和当前背包');
  if(freeCard&&(body.confirmed!==true||body.itemId!==ENVOY_CARD||!Number.isSafeInteger(body.expectedRevision)))
   fail(400,'KUNTA_SUPPLY_CONFIRM','请确认领取一张单次双倍经验卡');
  const supply=pillow||freeCard||['exchangeSupply','switchCard'].includes(body.action);
  if(supply&&(!Number.isSafeInteger(body.server)||body.server<1||typeof body.scene!=='string'||body.scene.length>64||
     typeof body.itemId!=='string'||!pillow&&body.itemId.length!==8))fail(400,'KUNTA_FIELDS','请选择有效的隐卫补给');
  if(body.action==='craftWeapon'&&(!Number.isSafeInteger(body.server)||body.server<1||typeof body.scene!=='string'||!body.scene||body.scene.length>64||
     !weaponRecipes.some(r=>r.itemId===body.itemId)||body.confirmed!==true||!Number.isSafeInteger(body.expectedRevision)||
     body.instanceId!==null&&(typeof body.instanceId!=='string'||!body.instanceId||body.instanceId.length>100)))
    fail(400,'KUNTA_FIELDS','请确认要合成的武器和材料');
  if(body.action==='craftRelic'&&(!Number.isSafeInteger(body.server)||body.server<1||typeof body.scene!=='string'||body.scene.length>64||
     typeof body.itemId!=='string'||body.itemId.length!==14))fail(400,'KUNTA_FIELDS','请选择隐卫法宝配方');
  if(body.action==='journeyLesson'&&(!Number.isSafeInteger(body.lesson)||body.lesson<9||body.lesson>133||
     !Number.isSafeInteger(body.server)||body.server<1||typeof body.scene!=='string'||body.scene.length>64))
    fail(400,'KUNTA_FIELDS','请选择使命册中的章节和任务');
  if(body.action==='spar')validateSparring(body);
  if(body.action==='dismissPupil')validateDismissal(body);
  if(body.action==='claimMentor')validateAid(body);
  if(body.action==='claimMasterReward')validateMentorReward(body);
  if(body.action==='sparCollect')validateCollection(body,token);
  if(body.action==='repair')validateRepair(body);
  const inTasks=Object.hasOwn(TASK_FIELDS,body.action);
  const inSaga=Object.hasOwn(SAGA_FIELDS,body.action);
  if(inSaga)validateSaga(body);
  const inCamp=Object.hasOwn(CAMP_FIELDS,body.action);
  if(inCamp)validateCamp(body,token);
  if(Object.hasOwn(HUNT_FIELDS,body.action))validateHunt(body,token);
  if(Object.hasOwn(EXPEDITION_FIELDS,body.action))validateExpedition(body,token);
  const mushroom=Object.hasOwn(MUSHROOM_FIELDS,body.action);
  const inFork=Object.hasOwn(FORK_FIELDS,body.action);
  if(inFork)validateFork(body);
  if(body.action==='claimTraining')token(body.trainingId);
  if('courseId'in body&&!Number.isSafeInteger(body.courseId)||'itemId'in body&&typeof body.itemId!=='string')fail(400,'KUNTA_FIELDS','训练项目或道具编号无效');
  if(['equip','unequip'].includes(body.action))slotValue(body.slot);
  if(['equip','temper','repair'].includes(body.action)&&(typeof body.instanceId!=='string'||!body.instanceId.length||body.instanceId.length>80))fail(400,'KUNTA_ITEM','装备编号无效');
  if(['turn','abandon','towerTurn','abandonTower','skipTower'].includes(body.action))token(body.battleId);
  if(body.action==='skipTower'&&(!Number.isSafeInteger(body.turn)||body.turn<0))fail(400,'KUNTA_TURN','塔战回合无效');
  if(body.action==='skipTower'){
   const uuidPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
   if(!uuidPattern.test(body.requestId)||!uuidPattern.test(body.battleId))fail(400,'KUNTA_REQUEST','跳过操作需要有效的战斗和请求编号');
   body={...body,requestId:body.requestId.toLowerCase(),battleId:body.battleId.toLowerCase()};
  }
  if(['turn','towerTurn'].includes(body.action)&&(!Number.isSafeInteger(body.turn)||body.turn<0||!['attack','defend','focus'].includes(body.move)))fail(400,'KUNTA_TURN','请选择有效的战斗行动');
  if('targetId'in body&&(!Number.isSafeInteger(body.targetId)||!TOWER_TARGET_BY_ID.has(body.targetId)))fail(400,'KUNTA_TOWER_TARGET','请选择塔内已有的目标');
  const fingerprint=JSON.stringify(Object.fromEntries(allowed[body.action].map(key=>[key,body[key]])));
  return transaction(()=>{
   const profile=actor(account),replay=one('SELECT fingerprint,result FROM kunta_actions WHERE account=? AND request_id=?',account,body.requestId);
   if(amber||body.action==='sellMaterial')atMerchant(profile,context,body);
   if(['temper','repair'].includes(body.action))atTrainer(profile,context,body);
   if(['sparCollect','dismissPupil','claimMentor','claimMasterReward'].includes(body.action)||body.action==='spar'&&body.mode==='graduate')sparring.checkCollection(profile,body);
   if(inTasks)tasks.check(profile,context,body);
   if(inSaga)saga.check(profile,body,context);
   if(inCamp)camp.check(profile,body,context);
   if(body.action==='journeyLesson')journey.check(profile,context,body);
   const raidAction=body.action==='startRaid'||body.action==='openRaidChest';
   const campus=Object.hasOwn(CAMPUS_FIELDS,body.action);
   if(campus||raidAction||body.action==='takeOxygen'){
    const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    if(!live||live.scene!==profile.scene||live.server!==profile.server||live.owner||live.teamId!=null||
       profile.scene!==body.scene||profile.server!==body.server||profile.visitOwner||profile.visitTeamId)
     fail(409,'EXPEDITION_PRESENCE',campus?'请在巴拉布城东连接后重试。':'请回到副本所在的公共场景并连接后重试。');
   }
   if(usePillow){
    const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    if(!live||profile.scene!=='meditationRoom'||live.scene!==profile.scene||live.server!==profile.server||
       live.owner&&live.owner!==account||live.teamId!=null||profile.visitOwner&&profile.visitOwner!==account||profile.visitTeamId!=null)
     fail(409,'KUNTA_SUPPLY_LOCATION','请回自己的隐卫道场连接后再使用');
   }
   if(supply||purchase||body.action==='craftRelic'||body.action==='craftWeapon'){
    const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    if(!live||profile.scene!==live.scene||profile.server!==live.server||body.scene!==profile.scene||body.server!==profile.server||
      (purchase||body.action==='craftWeapon')&&((live.owner||'')!==(profile.visitOwner||'')||live.teamId!=null)||
      purchase&&(live.account!=null&&live.account!==account||profile.visitTeamId!=null)||
      pillow&&(live.owner||profile.visitOwner||live.teamId!=null||profile.visitTeamId!=null)||
      profile.visitOwner&&profile.visitOwner!==account||profile.visitTeamId||['dada','divingroom'].includes(profile.scene))
     fail(409,supply?'KUNTA_SUPPLY_LOCATION':'KUNTA_RELIC_LOCATION','请回自己的场景，连接成功后再操作');
   }
   if(replay){
    if(replay.fingerprint!==fingerprint)fail(409,'KUNTA_REQUEST_CONFLICT','操作编号已用于其他请求');
    // A matching retry returns current lifecycle state without redoing its
    // original action. Conflicting fingerprints must reject before settlement.
    const state=read(account);if(state)expireCombat(account,state);
    const prior=JSON.parse(replay.result);
    if(amber||body.action==='sellMaterial')return {replayed:true,merchant:merchantView(profile,state),profile,...prior};
    if(body.action==='repair')return {replayed:true,trainer:trainingBench(profile,state),profile,...prior};
    if(body.action==='temper')return {replayed:true,trainer:trainingBench(profile,state),...prior};
    if(inTasks)return {replayed:true,...prior,tasks:tasks.view(profile,state)};
    if(inSaga)return {replayed:true,...prior,saga:saga.view(profile,state),...(prior.sagaReceipt?{profile}:{})};
    if(body.action==='journeyLesson')return {replayed:true,...prior,journey:journey.view(profile,state),
      ...(prior.lessonReceipt?.bonus?.id==='60040005'?{profile}:{})};
    return view(account,{replayed:true,...(Object.hasOwn(DOJO_ACTION_FIELDS,body.action)||prior.fork?.action==='openForkChest'||prior.pickup||prior.mentorReward||prior.supply?.tonic||prior.growth?.prize==='awarded'?{profile:actor(account)}:{}),...prior});
   }
   const castle=Object.hasOwn(CASTLE_FIELDS,body.action);
   if(castle&&isDeploymentDraining?.())fail(503,'DEPLOYMENT_DRAIN','正在更新，请稍后再来幽灵古堡。');
   if(mushroom&&isDeploymentDraining?.())fail(503,'DEPLOYMENT_DRAIN','服务器正在更新，请稍后再进迷宫。');
   if(inFork&&isDeploymentDraining?.())fail(503,'DEPLOYMENT_DRAIN','服务器正在更新，请稍后再回路口。');
   if(campus&&isDeploymentDraining?.())fail(503,'DEPLOYMENT_DRAIN','服务器正在更新，请稍后再来城东。');
   let state=read(account),result={message:'',growth:null};
   if(body.action==='skipTower'){
    const paid=readTower(account,body.battleId);
    if(paid?.skipPayment&&['won','lost'].includes(paid.status)){
     if(body.targetId!==paid.target.targetId)fail(409,'KUNTA_TOWER_TARGET_CONFLICT','请求目标与已付费塔战不一致');
     result={message:'已返回这场塔战的原结算，不会再次消耗盒晶',growth:null,skipPayment:clone(paid.skipPayment)};
     // Bind a new retry UUID in the existing permanent action ledger, without
     // another wallet alias/spend or replacing a newer current tower battle.
     run('INSERT INTO kunta_actions VALUES(?,?,?,?,?)',account,body.requestId,fingerprint,JSON.stringify(result),now());
     return view(account,{replayed:true,...result,...(paid.id===state?.towerId?{profile:actor(account)}:{})});
    }
   }else if(state)expireCombat(account,state);
   if('expectedRevision'in body&&body.expectedRevision!==(state?.revision??0))fail(409,'KUNTA_REVISION','昆塔状态已经变化，请刷新后再操作');
   if(amber){
    idle(account);
    if(honeyCount(profile)!==body.expectedCount)fail(409,'MERCHANT_GEMS','矿石数量已经变化，请刷新后重新确认');
    const {id:itemId,name,price:coinsAdded}=HONEY_AMBER;
    profile.inventory.gems.splice(profile.inventory.gems.findIndex(honey),1);
    profile.coins+=coinsAdded;
    const sale={itemId,name,quantity:1,coinsAdded,scene:profile.scene};
    if(!event(account,'merchant',body.requestId,sale))throw Error('Merchant receipt collision');
    persist(profile);
    result={sale,advanced:false};
   }else if(body.action==='enroll'){
    if(!state){if(!eligibility(profile).eligible)fail(409,'KUNTA_GUARD_REQUIRED','请先到密道与铁甲守卫完成第一节交谈');idle(account);
     state=initial(readPublicYinweiAppearance(one,account)||defaultMissionAvatar());const receiptId='kunta-enroll:'+uuid(),itemsGranted=KUNTA_STARTER.map((id,index)=>grant(account,state,id,receiptId,index?'talisman':'weapon'));
     state.revision=1;event(account,'enroll','starter',{kind:'kuntaEnrollment',receiptId,itemsGranted,xpAdded:0,economicReward:null});write(account,state);
    }result.message='隐卫登记已保存';
   }else{
    if(!state)fail(409,'KUNTA_NOT_ENROLLED','请先成为隐卫');
    const currentGear=deriveKuntaCombat(state,items(account),profile);
    if(castle||campus||raidAction||Object.hasOwn(DOJO_ACTION_FIELDS,body.action)||['spar','equip','unequip','startPractice','startTower','startExpedition','startTurban','startNian','startSnowman','startDuoduo','startRabbit','startLight','startHunt','startCamp'].includes(body.action))idle(account);
    if(body.action==='sellMaterial'){
     idle(account);
     const receipt=sellDojoMaterial(state,profile,body.itemId,now());
     const advanced=profile.scene==='3'&&recordSceneStep(profile,'yinweiSale',body.requestId);
     if(!event(account,'merchant',body.requestId,receipt))throw new Error('Kunta merchant receipt collision');
     state.revision++;write(account,state);persist(profile);
     result={sale:receipt,advanced};
    }else if(supply){
     idle(account);
     if(pillow)result=claimPillow(state,body,now());
     else if(freeCard){
      const time=now();
      result=claimEnvoyCard(state,body,activeTrial(account,time),time);
     }else result=provision(state,profile,body,persist);
     if(!event(account,'supply',body.requestId,result.supply))throw Error('Supply receipt collision');
     state.revision++;write(account,state);
    }else if(purchase){
     if(isDeploymentDraining?.())fail(503,'DEPLOYMENT_DRAIN','更新期间暂不补购，请稍后重新核对');
     idle(account);
     if(pencil){
      const pencilPurchase=buyPencil(state,items(account),body,currentGear.growth.level,grant,now());
      if(!event(account,'buyPencil',body.requestId,pencilPurchase,pencilPurchase.at))throw Error('Pencil receipt collision');
      result={message:'2B 铅笔已放入隐卫背包，请手动装入辅助格。',pencilPurchase};
     }else{
      const bandPurchase=buyBands(db,account,state,items(account),body,currentGear.growth.level,walletProjection(account),purchaseBoxCrystalItem);
      result={message:'橡皮筋已放入隐卫背包，请核对材料后另行合成。',bandPurchase};
     }
     state.revision++;write(account,state);
    }else if(body.action==='craftWeapon'){
     idle(account);
     const costs=makeWeapon(db,account,state,items(account),body,kuntaGrowth(state.totalXp).level);
     // Reforging a gift uses the same recipe once and preserves its
     // original instance, upgrades, wear, slot and acquisition record.
     const {itemId}=body,reforged=body.instanceId!==null;
     const instanceId=body.instanceId??grant(account,state,itemId,'weapon:'+body.requestId).instanceId;
     const crafted={itemId,instanceId,reforged,costs,scene:profile.scene,server:profile.server};
     if(!event(account,'craftWeapon',itemId,crafted))fail(409,'KUNTA_FORGED','已经合成过这件武器');
     state.revision++;write(account,state);
     result={message:KUNTA_ITEM_BY_ID.get(itemId).name+(reforged?'重铸成功，原有装备已保留。':'合成成功，已放入隐卫背包。'),crafted};
    }else if(body.action==='craftRelic'){
     idle(account);
     const costs=makeRelic(state,items(account),body.itemId,kuntaGrowth(state.totalXp).level);
     const made=grant(account,state,body.itemId,'relic:'+body.requestId);
     const crafted={itemId:made.itemId,instanceId:made.instanceId,costs};
     if(!event(account,'craftRelic',body.itemId,crafted))throw Error('Duplicate relic receipt');
     state.revision++;write(account,state);
     result={message:'合成成功：'+made.name+'，已放入隐卫背包。',crafted};
    }else if(inTasks){
     result=tasks.act(profile,state,body);
    }else if(inSaga){
     result=saga.act(profile,state,body);
    }else if(body.action==='journeyLesson'){
     result=journey.complete(profile,state,body);
    }else if(body.action==='temper'){
     result=temper(account,profile,state,body);
    }else if(inFork){
     idle(account);
     result=forks.act(profile,state,body,context);
    }else if(inCamp){
     result=camp.act(profile,state,body,currentGear.combat);
    }else if(Object.hasOwn(HUNT_FIELDS,body.action)){
     hunt.act(profile,state,body,context);
    }else if(Object.hasOwn(EXPEDITION_FIELDS,body.action)){
     const target=body.action==='startTurban'?expeditionTarget(body.areaId,0):body.action==='startExpedition'?expeditionTarget(body.areaId,body.depth):
      body.action==='expeditionTurn'&&state.expedition?.status==='active'?state.expedition.target:null;
     const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
     const present=!!live&&profile.scene===live.scene&&profile.server===live.server&&!live.owner&&!live.teamId;
     if(campus||body.action==='expeditionTurn'&&(state.expedition?.earnsTickets||state.expedition?.campusRoll)||
        target?.key==='event:snowman'||body.action==='startSnowman'||
        target?.key==='event:duoduo'||body.action==='startDuoduo'||
        target?.key==='event:light'||body.action==='startLight'||
        target?.key==='event:rabbit'||body.action==='startRabbit'||target?.raid||target?.maskPool||target?.stones||target?.key==='event:nian'||body.action==='startNian'||
        body.action==='expeditionTurn'&&target?.bossMask&&state.expedition.bossTrial){
      if(!present)
       fail(409,'EXPEDITION_PRESENCE','请回到挑战所在的房间并连接后重试。');
     }
     const fieldSession=present&&(live.account===undefined||live.account===account)&&
       (live.sessionId===undefined||live.sessionId===context.sessionId)?context.sessionId:null;
     const onCastle=state.expedition?.castle&&['expeditionTurn','leaveExpedition'].includes(body.action);
     if((castle||onCastle)&&(!fieldSession||profile.visitOwner||profile.visitTeamId!=null||
        castle&&(body.server!==profile.server||body.scene!==profile.scene)))
      fail(409,'CASTLE_ROOM','请回到这次古堡行动的公共场景，等连接恢复后重读。');
     checkLabRoom(db,account,state,body,fieldSession);
     if(mushroom){
      idle(account);
      result=doMushroom({db,p:profile,state,body,gear:currentGear,fieldSession,time:now(),uuid,event,write});
     }else result=expeditions.act(profile,state,body,()=>deriveKuntaCombat(state,items(account),profile),present,fieldSession);
    }else if(body.action==='repair'){
     idle(account);
     const gear=trainingBench(profile,state).gear.find(g=>g.instanceId===body.instanceId);
     result=upkeep.repair(profile,state,body,gear);
    }else if(body.action==='claimMasterReward'){
     idle(account);
     result=sparring.rewards.claim(profile,body);
     state.revision++;write(account,state);
    }else if(body.action==='claimMentor'){
     idle(account);
     result=sparring.aid.claim(profile,body);
     state.revision++;write(account,state);
    }else if(body.action==='dismissPupil'){
     idle(account);
     result=sparring.dismiss(profile,body);
     state.revision++;write(account,state);
    }else if(body.action==='sparCollect'){
     idle(account);
     result=sparring.collect(profile,state,body);
     if(result.pickup.ordersAdded){state.revision++;write(account,state);}
    }else if(body.action==='spar'){
     result=sparring.settle(profile,state,body,(id,time,xp)=>{
      const week=wings?.slot(account,'rush',time);
      if(week==null)return null;
      const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
      if(!live||live.scene!==profile.scene||live.server!==profile.server||live.owner||live.teamId!=null)
       fail(409,'SPORTS_RUSH_ROOM','请回到同一站台的隐卫道场，等待场景同步后重试。');
      return wings.rush(account,'spar:'+id,time,time,week,xp);
     });
     if(body.mode==='challenge'){
      const {id,enemy,me,outcome}=result.sparring;
      saga.duel(account,me.level,enemy.level);
      const bonus=markFortune(account,'spar',id,outcome,now(),enemy.account);
      if(bonus)result.growth.fortune=bonus;
     }
     state.revision++;write(account,state);
     Object.assign(result.growth,levelNotifications(account,state,result.growth.xpAdded));
    }else if(Object.hasOwn(DOJO_ACTION_FIELDS,body.action)){
     const {message,receipt}=dojoAction(state,profile,body,{now,uuid,persist,addXp});
     if(!event(account,'dojo',body.requestId,receipt))throw new Error('Kunta dojo effect collision');
     if(body.action==='claimTraining')tasks.observe(account,3,receipt.trainingId,receipt);
     state.revision++;write(account,state);
     result={message,trainingReceipt:receipt,growth:receipt.xpAdded?{xpAdded:receipt.xpAdded,...levelNotifications(account,state,receipt.xpAdded)}:null};
    }else if(body.action==='equip'||body.action==='unequip'){
     const growth=deriveKuntaCombat(state,items(account)).growth;if(typeof body.slot==='number'&&growth.level<R.slotUnlockLevels[body.slot])fail(409,'KUNTA_SLOT_LOCKED','这个装备位置尚未开放');
     if(body.action==='equip'){const row=one('SELECT * FROM kunta_items WHERE account=? AND instance_id=?',account,body.instanceId),template=KUNTA_ITEM_BY_ID.get(row?.item_id);
      if(!row||!template)fail(403,'KUNTA_ITEM_NOT_OWNED','你没有持有这件装备');if(template.type!==(typeof body.slot==='number'?'auxiliary':body.slot))fail(409,'KUNTA_ITEM_TYPE','这件装备不能装在所选位置');
      upkeep.requireUsable(account,body.instanceId);
      if(template.levelReq>growth.level)fail(409,'KUNTA_ITEM_LEVEL','昆塔等级还不能使用这件装备');
      const occupied=[state.loadout.weapon,state.loadout.talisman,state.loadout.mask??null,...state.loadout.auxiliary];const current=typeof body.slot==='number'?state.loadout.auxiliary[body.slot]:state.loadout[body.slot];
      if(occupied.includes(body.instanceId)&&current!==body.instanceId)fail(409,'KUNTA_ITEM_EQUIPPED','这件装备已装在另一个位置');
     }
     const value=body.action==='equip'?body.instanceId:null;if(typeof body.slot==='number')state.loadout.auxiliary[body.slot]=value;else state.loadout[body.slot]=value;
     state.revision++;write(account,state);result.message=body.action==='equip'?'装备已穿戴':'装备已卸下';
    }else if(body.action==='startPractice'){
     if(!R.allowedScenes.includes(profile.scene))fail(409,'KUNTA_SCENE','请先前往密道或隐卫道场修炼');const combat=getCombatSnapshot(account),id=uuid();
     spendEnergy(state,now(),R.combatEnergy);
     const b={id,mode:'training',rulesVersion:R.version,status:'active',server:profile.server,scene:profile.scene,turn:0,playerHp:combat.maxHp,playerMaxHp:combat.maxHp,enemyHp:R.practice.enemyHp,enemyMaxHp:R.practice.enemyHp,enemyName:'修炼木偶',combat,
      focusUsed:false,attacks:0,defends:0,startedAt:now(),nextTurnAt:now(),expiresAt:now()+R.practice.expiryMs,endedAt:null,qualified:false,receiptId:null,log:['真实修炼开始，请选择行动。']};
     writePractice(account,b);state.practiceId=id;state.revision++;write(account,state);result.message='修炼已开始';
    }else if(body.action==='startTower'){
     const target=clone(TOWER_TARGET_BY_ID.get(body.targetId));
     if(profile.scene!==target.scene||profile.visitOwner||profile.visitTeamId)fail(409,'KUNTA_TOWER_SCENE','请在目标所在的公共塔层发起挑战');
     const gear=items(account),derived=deriveKuntaCombat(state,gear,profile),id=uuid();
     const locked=towerDoorMessage(account,target.scene);
     if(locked)fail(409,'KUNTA_TOWER_LOCKED',locked);
     const {energy,orders,minimum}=target.fee;
     if(orders&&(!Number.isSafeInteger(state.secretOrders)||state.secretOrders<orders))
      fail(409,'KUNTA_TOWER_ORDERS','挑战'+target.name+'需要 '+orders+' 个密令，可先挑战小怪或去道场训练。');
     const startedAt=now();
     spendEnergy(state,startedAt,energy,minimum);
     if(orders)state.secretOrders-=orders;
     const b={id,mode:'tower',kind:'kuntaTower',rulesVersion:T.version,status:'active',server:profile.server,scene:target.scene,returnScene:target.scene,floor:target.floor,target,combat:clone(derived.combat),ownedLoadout:clone(derived.privateLoadout),
      missionScope:target.floor===1?getTowerMissionScope(account):null,
      turn:0,playerHp:derived.combat.maxHp,playerMaxHp:derived.combat.maxHp,enemyHp:target.combat.maxHp,enemyMaxHp:target.combat.maxHp,enemyName:target.name,
      focusUsed:false,attacks:0,defends:0,startedAt,nextTurnAt:startedAt,expiresAt:startedAt+T.expiryMs,endedAt:null,qualified:false,receiptId:null,
      rules:{...clone(T),floor:target.floor,scene:target.scene},log:[target.name+' Lv'+target.level+'：正式塔战开始，数值为本地规则。']};
     if(body.mentorAidId)sparring.aid.attach(account,b,body.mentorAidId);
     const trial=activeTrial(account,b.startedAt);
     if(trial)b.envoyUntil=trial.expiresAt;
     const summer=summerBattle(startedAt);
     if(summer){
      b.summer=summer;
      const ordersEnd=doubleOrdersUntil(startedAt);
      if(ordersEnd)b.summer.ordersEnd=ordersEnd;
      const progress=caseProgress(state,gear);
      if(!progress.owned)b.summer.caseStart=progress.wins;
     }
     freezeCard(state,b);
     if(canRescue?.(profile,context))b.cupid=true;
     const week=unity?.slot(account,'tower',b.startedAt);
     if(week!=null){requireContestFloor(account,b,context);b.sportsWeek=week;}
     const wingWeek=wings?.slot(account,'rush',b.startedAt);
     if(wingWeek!=null){requireContestFloor(account,b,context);b.wingWeek=wingWeek;}
     writeTower(account,b);state.towerId=id;state.revision++;write(account,state);result.message='已开始挑战 '+target.name+' Lv'+target.level;
    }else if(['towerTurn','abandonTower','skipTower'].includes(body.action)){
     const b=readTower(account,body.battleId);if(!b||state.towerId!==b.id)fail(404,'KUNTA_TOWER_BATTLE','没有找到自己的当前塔战');
     if(body.targetId!==b.target.targetId)fail(409,'KUNTA_TOWER_TARGET_CONFLICT','请求目标与当前塔战不一致');
     if(b.status!=='active')fail(409,'KUNTA_BATTLE_FINISHED','这场塔战已经结束');
     if(body.action!=='abandonTower'&&(
        Number.isSafeInteger(b.sportsWeek)&&unity?.slot(account,'tower',now())===b.sportsWeek||
        Number.isSafeInteger(b.wingWeek)&&wings?.slot(account,'rush',now())===b.wingWeek))
      requireContestFloor(account,b,context);
     if(body.action==='skipTower'){
      if(typeof spendBoxCrystals!=='function'||typeof getBoxCrystals!=='function')fail(503,'KUNTA_SKIP_UNAVAILABLE','盒晶跳过暂不可用，请继续正常战斗');
      if(b.kind!=='kuntaTower'||b.mode!=='tower'||!towerInScope(profile,b))fail(409,'KUNTA_TOWER_SCENE','只能跳过本人当前公共塔层的单人战斗');
      if(now()>=b.expiresAt)fail(409,'KUNTA_BATTLE_FINISHED','这场塔战已经到期，请重新读取');
      if(body.turn!==b.turn)fail(409,'KUNTA_TURN','塔战回合已经变化，请刷新');
      if(isOtherCombatBusy(account))fail(409,'KUNTA_BUSY','请先结束其他正在进行的战斗');
      if(b.rulesVersion!==T.version||b.rules.maxTurns!==T.maxTurns||!Number.isSafeInteger(b.turn)||b.turn<0||b.turn>=T.maxTurns||b.playerHp<=0||b.enemyHp<=0)fail(409,'KUNTA_TOWER_STATE','当前塔战状态无法核对');
      const paid=spendBoxCrystals({account,amount:2,sourceId:b.id,requestId:body.requestId}),r=paid?.receipt,w=paid?.boxCrystals;
      if(paid?.then||paid?.replayed||!r||r.kind!=='spend'||r.sourceKind!=='kuntaTowerSkip'||r.sourceId!==b.id||r.requestId!==body.requestId||r.amount!==2||typeof r.id!=='string'||!r.id||!Number.isSafeInteger(r.balanceBefore)||r.balanceBefore<2||r.balanceAfter!==r.balanceBefore-2||!Number.isSafeInteger(r.walletRevision)||r.walletRevision<1||!Number.isSafeInteger(r.createdAt)||!w||w.balance!==r.balanceAfter||w.revision!==r.walletRevision)throw new TypeError('Invalid synchronous tower payment receipt');
      const initialTurn=b.turn;let outcome=null;
      // Exactly the existing UI auto policy, from the current frozen battle.
      // No wall-clock fast-forward, new stats, guaranteed win or extra reward.
      for(let remaining=T.maxTurns-b.turn;remaining>0;remaining--){
       const step=advanceTowerCombat(b,'attack',now());outcome=step.outcome;
       if(outcome)break;state.revision++;
      }
      if(!outcome)throw new Error('Authoritative tower skip failed to terminate');
      b.skipPayment={receipt:clone(r),strategy:'attack',turnsSimulated:b.turn-initialTurn};
      result.growth=finishTower(account,state,b,outcome,context);b.log.push(b.status==='won'?'胜利，服务器已保存正式塔战回执。':'本次塔战结束。');writeTower(account,b);
      result.skipPayment=clone(b.skipPayment);result.message=b.status==='won'?'已消耗2盒晶，按正常战斗计算获得胜利':'已消耗2盒晶，按正常战斗计算本次落败';
     }else if(body.action==='abandonTower'){result.growth=finishTower(account,state,b,'abandoned');result.message='已结束塔战，返回使命之塔 '+b.floor+' 层';}
     else{
      if(!activeTower(account,b))fail(409,'KUNTA_TOWER_SCENE','塔战场景已经变化');if(body.turn!==b.turn)fail(409,'KUNTA_TURN','塔战回合已经变化，请刷新');if(now()<b.nextTurnAt)fail(429,'KUNTA_TURN_FAST','请等待当前行动结束');
       if(body.move==='focus'&&b.focusUsed)fail(409,'KUNTA_FOCUS_USED','每场塔战只能凝神一次');const {line,outcome}=advanceTowerCombat(b,body.move,now());
       if(outcome){result.growth=finishTower(account,state,b,outcome,context);b.log.push(b.status==='won'?'胜利，服务器已保存正式塔战回执。':'本次塔战结束。');writeTower(account,b);}
      else{writeTower(account,b);state.revision++;write(account,state);}result.message=line;
     }
    }else{
     const b=readPractice(account,body.battleId);if(!b||state.practiceId!==b.id)fail(404,'KUNTA_BATTLE','没有找到自己的当前修炼');
     if(b.status!=='active')fail(409,'KUNTA_BATTLE_FINISHED','这场修炼已经结束');
     if(body.action==='abandon'){result.growth=finishPractice(account,state,b,'abandoned');result.message='已结束这场修炼';}
     else{
      if(!activeInScope(account,b))fail(409,'KUNTA_SCENE','修炼场景已经变化');if(body.turn!==b.turn)fail(409,'KUNTA_TURN','修炼回合已经变化，请刷新');if(now()<b.nextTurnAt)fail(429,'KUNTA_TURN_FAST','请等待当前行动结束');
      if(body.move==='focus'&&b.focusUsed)fail(409,'KUNTA_FOCUS_USED','每场修炼只能凝神一次');let line='';
      if(body.move==='attack'){b.attacks++;b.enemyHp=Math.max(0,b.enemyHp-b.combat.attackDamage);line='武器攻击造成'+b.combat.attackDamage+'点伤害。';}
      else if(body.move==='defend'){b.defends++;b.enemyHp=Math.max(0,b.enemyHp-R.practice.defendDamage);line='格挡反击造成'+R.practice.defendDamage+'点伤害。';}
      else{b.focusUsed=true;b.playerHp=Math.min(b.playerMaxHp,b.playerHp+R.practice.focusHeal);line='凝神恢复'+R.practice.focusHeal+'点体力。';}
      if(b.enemyHp>0){const damage=body.move==='defend'?R.practice.defendedDamage:R.practice.enemyDamage;b.playerHp=Math.max(0,b.playerHp-damage);line+=' 木偶造成'+damage+'点伤害。';}
      b.turn++;b.nextTurnAt=now()+R.practice.minTurnMs;b.log=[...b.log.slice(-5),line];
      if(b.enemyHp===0||b.playerHp===0||b.turn>=R.practice.maxTurns){result.growth=finishPractice(account,state,b,b.enemyHp===0?'won':'lost');b.log.push(b.status==='won'?'胜利，服务器已保存修炼回执。':'本次修炼结束。');writePractice(account,b);}
      else{writePractice(account,b);state.revision++;write(account,state);}result.message=line;
     }
    }
   }
   if(result.growth?.yinweiMissionsUpdated){result.yinweiMissionsUpdated=result.growth.yinweiMissionsUpdated;delete result.growth.yinweiMissionsUpdated;}
   const notifyOathMembers=result.growth?.notifyOathMembers;
   if(notifyOathMembers)delete result.growth.notifyOathMembers;
   run('INSERT INTO kunta_actions VALUES(?,?,?,?,?)',account,body.requestId,fingerprint,JSON.stringify(result),now());
   if(body.action==='repair')return {replayed:false,trainer:trainingBench(profile,state),profile:actor(account),
    ...result,kuntaUpdated:{revision:state.revision}};
   if(body.action==='temper')return {replayed:false,trainer:trainingBench(profile,state),...result,kuntaUpdated:{revision:state.revision}};
   if(inTasks)return {replayed:false,...result,tasks:tasks.view(profile,state),kuntaUpdated:{revision:state.revision}};
   if(inSaga)return {replayed:false,...result,saga:saga.view(profile,state),
     kuntaUpdated:{revision:state.revision,...levelNotifications(account,state,result.sagaReceipt?.xpAdded)},
     ...(result.sagaReceipt?{profile:actor(account)}:{})};
   if(body.action==='journeyLesson')return {replayed:false,journey:journey.view(profile,state),...result,
     kuntaUpdated:{revision:state.revision,...levelNotifications(account,state,result.lessonReceipt.xpAdded)},
     ...(result.lessonReceipt.bonus?.id==='60040005'?{profile:actor(account)}:{})};
   if(amber)return {replayed:false,merchant:merchantView(profile,state),profile:actor(account),...result};
   if(body.action==='sellMaterial')return {replayed:false,merchant:merchantView(profile,state),profile:actor(account),...result,
    kuntaUpdated:{revision:state.revision}};
   const changed=Object.hasOwn(DOJO_ACTION_FIELDS,body.action)||result.fork?.action==='openForkChest'||result.pickup||result.mentorReward||result.supply?.tonic||result.growth?.prize==='awarded';
   return view(account,{replayed:false,...(changed?{profile:actor(account)}:{}),...result,...(notifyOathMembers?{notifyOathMembers}:{})});
  });
 }
 function recordKuntaChapterCompletion(account,receiptId){
  const row=one('SELECT * FROM yinwei_chapter_completions WHERE account=? AND receipt_id=? AND growth_eligible=1',account,receiptId),state=read(account);
  if(!row||!state)return {recorded:false};if(one("SELECT 1 FROM kunta_events WHERE account=? AND source_kind='chapter' AND source_id=? AND effect_version=?",account,receiptId,R.version))return {recorded:false};
  idle(account);
  const {xp,orders,coins,item}=kuntaLessonReward(row.mission_id);
  const balance=(state.secretOrders??0)+orders;
  if(!Number.isSafeInteger(balance)||balance<orders)fail(409,'KUNTA_ORDERS_LIMIT','密令余额异常，请稍后重试');
  const kept=item?.itemId==='local:witch-broom'&&one('SELECT 1 FROM kunta_items WHERE account=? AND item_id=?',account,item.itemId);
  const xpAdded=addXp(state,xp),items=item&&!kept?[grant(account,state,item.itemId,receiptId)]:[];
  state.secretOrders=balance;
  const reward={xpAdded,ordersAdded:orders,coinsAdded:coins,...(kept?{retainedItem:item}:{}),itemsGranted:items.map(({itemId,name})=>({itemId,name}))};
  let profile;
  if(row.mission_id===YINWEI_MISSIONS.at(-1).id){
   const n=one('SELECT COUNT(*) AS n FROM yinwei_chapter_completions WHERE account=? AND mission_id BETWEEN 1 AND ?',account,row.mission_id).n;
   if(n===YINWEI_MISSIONS.length){
    profile=actor(account);const bag=profile.inventory.items;
    if(bag.length+CHAPTER_BONUS.quantity>ONLINE_GIFT_RULES.maxItems)fail(409,'KUNTA_BAG_FULL','背包还要 5 个空位，请整理后再完成本章');
    for(let i=0;i<CHAPTER_BONUS.quantity;i++)bag.push([CHAPTER_BONUS.name,CHAPTER_BONUS.id,3]);
    reward.chapterBonus={...CHAPTER_BONUS};
   }
  }
  if(!event(account,'chapter',receiptId,{kind:'kuntaLessonGrowth',receiptId,missionId:row.mission_id,...reward,itemsGranted:items,
   rulesVersion:R.version,economicReward:coins?{coins}:null}))throw new Error('Kunta chapter effect collision');
  if(coins||profile){
   profile??=actor(account);profile.coins+=coins;persist(profile);
  }
  state.chapterCount++;state.revision++;write(account,state);
  return {recorded:true,xpAdded,reward,revision:state.revision,...levelNotifications(account,state,xpAdded)};
 }
 // 只在擂台夺位的同一事务中记录第一次，不发道场奖励、不改账号数值。
 function recordRingTitle(account,at){
   event(account,'leitai','first',{kind:'ringTitle',titleWon:true},at);
 }
 function completeDuel(account,self,other,event){
  saga.duel(account,self,other);
  return markFortune(account,'duel',event.duelId,event.outcome,event.completedAt,event.opponentAccount);
 }
 const achievements=createAchievements({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining,
  read,write,items,idle,grant,persist,reserved:reservedHat});
 return {...achievements,getFortune,fortuneAction,...bounties,...trailGifts,...crater,buySaleCard,recordRingTitle,grantPartyRelic,grantCutePencils,grantWinterPrize,winterSnow:snowman.read,getDojoTasks,getSaga,sagaDuel:completeDuel,markSagaGame:saga.mark,settleSagaGame:saga.settled,sagaRound:saga.round,creditOathExperience,getJourney,markJourneyGame:journey.mark,settleJourneyGame:journey.settled,towerDoorMessage,getMeditation:meditation.getMeditation,recordMeditation:meditation.recordMeditation,getKunta,getSparring,getKuntaRecords,getMerchant,getTrainer,kuntaAction,kuntaCatalog,getPublicKunta,getKuntaCombatSnapshot:getCombatSnapshot,isKuntaBusy,onKuntaScopeChanged:(profile,saved)=>transaction(()=>onKuntaScopeChanged(profile,saved)),recordKuntaPracticeCompletion:(account,battleId)=>transaction(()=>recordKuntaPracticeCompletion(account,battleId)),recordKuntaChapterCompletion:(account,receiptId)=>transaction(()=>recordKuntaChapterCompletion(account,receiptId))};
}
