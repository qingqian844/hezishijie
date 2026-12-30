import {addProduce} from './farm-rice.mjs';
import {verifyMarketQuote} from './garage-expo.mjs';
import {cabinSeed} from './farm-deer.mjs';
import {fortuneSeed} from './farm-fortune.mjs';
import {talentSeed} from './farm-talent-seeds.mjs';
import {CONTEST,validPkEconomy} from './garage-pk-contest.mjs';
import {GARAGE_PK_RULES} from './garage-pk-catalog.mjs';
import {validPairTime} from './garage-rush.mjs';
import {PAIR,validPairBuild} from './garage-pair.mjs';
import {publicMedals} from './medals-store.mjs';
import {ApiError,requireAccount} from './auth.mjs';
import {createHash} from 'node:crypto';
import {MISSIONS,MISSION_BY_ID,citizenState,missionCatalog} from './mission-catalog.mjs';
import {SNOW_ENTRY,validSnowPayment} from './garage-snow.mjs';
import {parkingOffer,validParkingPayment} from './garage-parking.mjs';
import {machineOffer,validMachinePayment} from './garage-machines.mjs';
import {SHOWCASE,validShowcasePayment} from './garage-showroom.mjs';
import {GARAGE_WORKSHOP_RULES as WORKSHOP_RULES,GARAGE_WORKSHOP_RULES_VERSION as WORKSHOP_VERSION,GARAGE_WORKSHOP_RECIPE as WORKSHOP_RECIPE,GARAGE_WORKSHOP_OFFERS as WORKSHOP_OFFERS} from './garage-workshop-catalog.mjs';
import {magicItem,magicCount} from './magic-catalog.mjs';
import {FLEA_RULES} from './flea-catalog.mjs';
import {CRAFT_RECIPES,CRAFT_MATERIALS,CRAFT_TASK_POLICY} from './craft-catalog.mjs';
import {isTrainingRoom} from './spirit-sanctuary.mjs';
import {verifyPartyResult} from './spirit-party.mjs';
import {SPIRIT_RULES,SPIRIT_BY_ID,spiritLevel,trialLevelCap,trialXp,spiritStats} from './spirit-catalog.mjs';
import {LIBRARY_CONTENT_VERSION,LIBRARY_TASK_POLICY,libraryBook,libraryContentHash} from './library-catalog.mjs';
import {POSTAL_VERSION,POSTAL_TASK_POLICY,postalContentHash} from './postal-catalog.mjs';
import {STATION_INTERACTION_RULES as STATION_RULES,STATION_INTERACTION_TARGETS} from './station-interaction-store.mjs';
import {THEATER_PARTICIPATION_POLICY as THEATER_POLICY} from './theater-participation-policy.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const own=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
const MAX_ITEMS=10000,MAX_COUNTER=1000000000;
function fields(body,allowed){if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!allowed.includes(key)))fail(400,'MISSION_FIELDS','任务请求包含不允许修改的字段');}
function key(value,label='操作记录'){if(typeof value!=='string'||!value||value.length>160||/[\u0000-\u001f\u007f]/.test(value))fail(400,'MISSION_EVIDENCE',label+'无效');return value;}
function positive(value){return Number.isSafeInteger(value)&&value>0;}
const match=(pattern,value)=>pattern===value||(pattern.endsWith('*')&&value.startsWith(pattern.slice(0,-1)));
const initial=()=>({version:1,activeId:null,step:0,dialogueIndex:0,points:{},claimed:[],acceptedAt:null,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}});
const gamePoints=Object.freeze({theater:'game_theater_1',mailhelper:'checkPack_0',catchbaozi:'jieBaozi_0','24point':'dotGame_0',supperzzle:'matchThree_0','supperzzle-food':'matchThree_0',jiaozi:'dumpling_0',dumplings:'jieBaozi_0'});
const sceneActivities=Object.freeze({
  paintingSubmitted:['paintingRoom','doodleBoard_0'],paintingViewed:['paintingRoom','showDoodle_0'],
  storyRead:['book','storypp_0'],storySubmitted:['book','sendStory_0'],mookRead:['book','readMook_0_1'],
  rulesRead:['townHall','readRules_1'],protectionRead:['townHall','1022_4_0_openUrl'],
  carRally:['garage','carRacing_1'],
  spiritTreasure:['spiritRoom','app_spriteTreasure_1'],
  yinweiSale:['3','sellYinWeiGoods_1_1'],
  drawRound:['coffee2','drawGuess_0'],topicChat:['coffee2','themepp_1'],
  helpRead:['townHall','helpChannel_0'],diyRead:['factory','diyBook_0']
});
const specialPoints=Object.freeze({
  dreamSow:'dreamSeed_1',dreamWater:'dreamSeed_2',carPk:'carPK_1',carBuild:'carMake_1',carMarket:'app_carMarket_1',
  stationClean:'liveNess_101_1',stationFeed:'liveNess_101_2',capCraft:'app_gongminCompose_1',
  mailSent:'postPack_1',bookRead:'bookCorner_1_1',
  oath:'oath_0',fleaViewed:'pitch_0'
});

/** Client routes: getMissions(account), missionAction(account, body).
 * account MUST come from the authenticated session, never a request field.
 * missionHooks/recordTrustedAction are server-only business integration points.
 * Do not expose either through HTTP/WS event forwarding.
 * Hooks run inside the caller's transaction using its mutable profile; they do
 * not call persist(). The transaction owner must persist that same profile.
 */
export function createMissionStore({db,one,run,transaction,now,requireProfile,persist,grantMissionItem}={}){
  db.exec(`CREATE TABLE IF NOT EXISTS mission_progress(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,data TEXT NOT NULL CHECK(json_valid(data)),updated_at INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS mission_receipts(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,event_id TEXT NOT NULL,kind TEXT NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(account,event_id)) STRICT;
    CREATE TABLE IF NOT EXISTS mission_game_starts(
      ticket TEXT PRIMARY KEY REFERENCES reward_tickets(token_hash) ON DELETE CASCADE,
      mission_id TEXT NOT NULL,step INTEGER NOT NULL,accepted_at INTEGER NOT NULL,scene TEXT NOT NULL
    ) STRICT;`);
  // 只关联开局当时正在做的这一步。旧票仍能结算原游戏奖励，不能补做后来才接的任务。
  function markMissionGame(profile,gameId,ticket){
    if(!own(gamePoints,gameId)||gameId==='theater')return;
    const data=read(profile.account),{step}=current(data);
    if(!step?.requirements.some(r=>r.point===gamePoints[gameId])||!inScene(profile,step)||
       data.dialogueIndex<step.dialogues.length||!Number.isSafeInteger(data.acceptedAt))return;
    run('INSERT INTO mission_game_starts VALUES(?,?,?,?,?)',ticket,data.activeId,data.step,data.acceptedAt,profile.scene);
  }
  function read(account){const row=one('SELECT data FROM mission_progress WHERE account=?',account);return row?JSON.parse(row.data):initial();}
  function write(account,data){run('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',account,JSON.stringify(data),now());}
  function validateTheaterParticipation(profile,payload,data){
    const receiptId=key(payload.receiptId);
    const available=one("SELECT COUNT(*) AS n FROM sqlite_schema WHERE type='table' AND name IN ('theater_rooms','theater_room_members','theater_room_participations')");
    const row=available?.n===3&&one(`SELECT p.*,r.server,r.owner,r.story_id,r.phase,r.started_at,r.timeline_version,
      m.role_id,m.left_at,m.joined_at,m.last_seen FROM theater_room_participations p
      JOIN theater_rooms r ON r.id=p.room_id JOIN theater_room_members m ON m.room_id=p.room_id AND m.account=p.account
      WHERE p.receipt_id=? AND p.account=?`,receiptId,profile.account);
    const time=now(),sameScope=row&&['home','homeEarly','story1act1'].includes(profile.scene)&&profile.server===row.server
      &&(profile.scene==='story1act1'?profile.account:(profile.visitOwner||profile.account))===row.owner;
    if(!row||!receiptId.startsWith('theater-participation:')||row.rules_version!==THEATER_POLICY.version||row.timeline_version<4
      ||row.eligible!==1||row.left_at!==null||!sameScope||!['participated','completed'].includes(row.result_kind)
      ||!Number.isSafeInteger(row.started_at)||!Number.isSafeInteger(row.settled_at)||row.settled_at<row.started_at+THEATER_POLICY.minimumMs||row.settled_at>time
      ||row.joined_at>row.started_at||time>=row.last_seen+60000
      ||(row.result_kind==='participated'?row.phase!=='performing':row.phase!=='completed'))fail(400,'MISSION_EVIDENCE','演出参与需要本人当前舞台的真实参与回执');
    let context;try{context=JSON.parse(row.mission_context);}catch{fail(400,'MISSION_EVIDENCE','演出任务上下文无效');}
    const step=MISSION_BY_ID.get(THEATER_POLICY.missionId)?.steps[THEATER_POLICY.stepIndex];
    const eligible=data.activeId===THEATER_POLICY.missionId&&data.step===THEATER_POLICY.stepIndex
      &&data.dialogueIndex>=(step?.dialogues.length??0)&&Number.isSafeInteger(data.acceptedAt)&&row.started_at>=data.acceptedAt
      &&context?.activeId===data.activeId&&context.step===data.step&&context.dialogueIndex===data.dialogueIndex&&context.acceptedAt===data.acceptedAt;
    return {receiptId,eligible,storyId:row.story_id};
  }
  function validateLegacyTheaterCompletion(profile,receiptId){
    // Keep genuine pre-v4 / solo finishes usable. A bare completed:true flag
    // with an invented round ID is never a theater participation proof.
    const tables=new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('theater_sessions','theater_rooms','theater_room_participations')").all().map(row=>row.name));
    const solo=tables.has('theater_sessions')&&one("SELECT ended_at,story_id FROM theater_sessions WHERE account=? AND receipt_id=? AND status='completed'",profile.account,receiptId);
    const shared=tables.has('theater_rooms')&&tables.has('theater_room_participations')&&one(`SELECT p.settled_at,r.story_id FROM theater_room_participations p
      JOIN theater_rooms r ON r.id=p.room_id WHERE p.account=? AND p.receipt_id=? AND p.eligible=1 AND r.timeline_version<4 AND r.phase='completed'`,profile.account,receiptId);
    const at=solo?.ended_at??shared?.settled_at;
    if(!Number.isSafeInteger(at)||at<0||at>now())fail(400,'MISSION_EVIDENCE','剧场任务需要服务器保存的真实完成回执');
    return solo?.story_id??shared?.story_id;
  }
  function validateSpiritTrial(profile,payload,data){
    const fightId=key(payload.fightId),instanceId=key(payload.instanceId),receiptId=key(payload.receiptId),available=one("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name IN ('spirit_trial_starts','spirit_trial_results','spirit_state')");let valid=false,eligible=false;
    if(available?.count===3)try{
      const start=one('SELECT * FROM spirit_trial_starts WHERE fight_id=? AND account=? AND instance_id=?',fightId,profile.account,instanceId),result=start&&one('SELECT * FROM spirit_trial_results WHERE fight_id=? AND receipt_id=? AND account=? AND instance_id=?',fightId,receiptId,profile.account,instanceId),state=result&&one('SELECT data FROM spirit_state WHERE account=?',profile.account);
      if(result&&state){
        const source=JSON.parse(start.detail),detail=JSON.parse(result.detail),f=detail.fight,c=detail.completion,input=detail.before,output=detail.after,origin=source.origin,initial=source.fight,recorded=one('SELECT 1 FROM mission_receipts WHERE account=? AND event_id=? AND kind=?',profile.account,receiptId,'spiritTrial');
        const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),owned=profile.inventory?.spirits?.find(row=>row.instanceId===instanceId),reward=f?.reward;
        const expectedXp=trialXp(origin,start.started_at),cap=trialLevelCap(origin),level=cap&&input?.spirit&&reward?spiritLevel(input.spirit.xp+reward.xp,cap):0;
        const expectedStats=output?.spirit&&SPIRIT_BY_ID.has(output.spirit.id)?spiritStats(output.spirit.id,level,output.spirit.evolution,input?.spirit?.trait):null;
        const missionContext={activeId:data.activeId,step:data.step,dialogueIndex:data.dialogueIndex,acceptedAt:data.acceptedAt};
        const sameRoom=origin?.context?.scene===detail.context?.scene&&origin.context.server===detail.context.server&&(origin.context.visitOwner||origin.context.account)===(detail.context.visitOwner||detail.context.account);
        const eligibleAtCompletion=sameRoom&&isTrainingRoom(detail.context?.scene)&&(!detail.context.visitOwner||detail.context.visitOwner===profile.account)&&detail.missionContext?.activeId==='1014'&&detail.missionContext.step===1&&detail.missionContext.dialogueIndex===0;
        valid=cap!==null&&receiptId==='spirit-trial:'+fightId&&result.rules_version==='local-spirit-trial-result-v1'&&origin?.rulesVersion===result.rules_version&&origin.context?.account===profile.account&&origin.context.scene===start.scene&&origin.context.server===start.server&&typeof origin.context.visitOwner==='string'
          &&start.started_at===result.started_at&&Number.isSafeInteger(start.started_at)&&start.started_at>=0&&result.completed_at>=start.started_at&&result.completed_at<=now()&&result.completed_at<initial.expiresAt&&initial.expiresAt===initial.startedAt+SPIRIT_RULES.fightExpiryMs&&initial.startedAt===start.started_at
          &&initial.fightId===fightId&&initial.instanceId===instanceId&&initial.mode==='trial'&&initial.status==='active'&&initial.turn===0&&initial.reward===null&&initial.player.hp>0&&initial.enemy.hp>0&&same(initial.trialOrigin,origin)
          &&f.fightId===fightId&&f.instanceId===instanceId&&f.mode==='trial'&&f.status==='won'&&f.startedAt===start.started_at&&f.endedAt===result.completed_at&&f.expiresAt===initial.expiresAt&&f.enemy.hp===0&&f.player.hp>0&&positive(f.turn)&&same(f.trialOrigin,origin)&&f.enemy.id===initial.enemy.id&&same(f.enemy.stats,initial.enemy.stats)
          &&Array.isArray(f.log)&&f.log.some(event=>event.turn===f.turn&&event.target==='enemy'&&event.kind==='damage'&&positive(event.amount))
          &&c.receiptId===receiptId&&c.fightId===fightId&&c.instanceId===instanceId&&c.result==='won'&&c.completedAt===result.completed_at&&c.rulesVersion===result.rules_version&&same(c.reward,reward)&&same(f.trialCompletion,c)&&c.taskEligible===eligibleAtCompletion
          &&detail.context.account===profile.account&&detail.context.scene===result.scene&&detail.context.server===result.server&&typeof detail.context.visitOwner==='string'
          &&Number.isSafeInteger(input.revision)&&input.revision>=0&&Number.isSafeInteger(input.coins)&&input.coins>=0&&input.spirit.instanceId===instanceId&&output.coins===input.coins+reward.coins;
        const team=!!(origin?.party||initial.party||f.party);
        if(valid&&team){
          const saved=recorded?null:JSON.parse(one('SELECT profile FROM users WHERE account=?',profile.account).profile);
          valid=verifyPartyResult({initial,f,input,output,cap,expectedXp,saved,profile});
        }else if(valid){
          valid=same(f.player.stats,initial.player.stats)&&f.player.id===initial.player.id&&input.spirit.id===initial.player.id&&SPIRIT_BY_ID.has(input.spirit.id)&&Number.isSafeInteger(input.spirit.xp)&&input.spirit.xp>=0&&input.spirit.level===spiritLevel(input.spirit.xp,cap)&&same(input.spirit.stats,initial.player.stats)
          &&expectedXp!==null&&((reward.coins===5&&reward.xp===expectedXp&&reward.limited===false)||(reward.coins===0&&reward.xp===0&&reward.limited===true))&&reward.levels===level-input.spirit.level
          &&output.spirit.instanceId===instanceId&&output.spirit.id===input.spirit.id&&output.spirit.trait===input.spirit.trait&&output.spirit.evolution===input.spirit.evolution&&output.spirit.xp===input.spirit.xp+reward.xp&&output.spirit.level===level&&output.spirit.growthRules===SPIRIT_RULES.provenance&&same(output.spirit.stats,expectedStats)&&output.spirit.hp===(reward.levels>0?expectedStats.maxHp:f.player.hp)&&output.spirit.mp===(reward.levels>0?expectedStats.maxMp:f.player.mp);
        }
        if(valid&&!recorded){
          const saved=JSON.parse(one('SELECT profile FROM users WHERE account=?',profile.account).profile),savedSpirit=saved.inventory?.spirits?.find(row=>row.instanceId===instanceId);
          valid=same(JSON.parse(state.data).fight,f)&&saved.revision===input.revision&&profile.revision===input.revision&&saved.coins===input.coins&&same(savedSpirit,input.spirit)&&same(owned,output.spirit)&&profile.coins===output.coins&&profile.scene===detail.context.scene&&profile.server===detail.context.server&&(profile.visitOwner||'')===detail.context.visitOwner;
        }
        eligible=valid&&!recorded&&eligibleAtCompletion&&same(detail.missionContext,missionContext);
      }
    }catch{valid=false;}
    if(!valid)fail(400,'MISSION_EVIDENCE','精灵试炼需要同库本人实例的真实开赛、胜利结算和唯一回执');return {receiptId,eligible};
  }
  function validateCapCraft(profile,payload){
    const receiptId=key(payload.receiptId),available=one("SELECT name FROM sqlite_master WHERE type='table' AND name='craft_receipts'");let valid=false;
    if(available)try{
      const receipt=one('SELECT * FROM craft_receipts WHERE id=? AND account=?',receiptId,profile.account),user=receipt&&one('SELECT profile FROM users WHERE account=?',profile.account),detail=receipt&&JSON.parse(receipt.data),saved=user&&JSON.parse(user.profile),recipe=receipt&&CRAFT_RECIPES.find(row=>row.id===receipt.recipe_id),proof=detail?.evidence;
      const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex'),count=(items,id)=>items.filter(row=>Array.isArray(row)&&String(row[1])===id).length;
      const capture=p=>({coins:p.coins,bankCoins:p.bankCoins,materials:Object.fromEntries(CRAFT_MATERIALS.map(row=>[row.id,count(p.inventory.items,row.id)])),itemsHash:hash(p.inventory.items),capsHash:hash(p.inventory.caps),capsCount:p.inventory.caps.length});
      if(recipe&&saved&&proof){
        const revision=Number.isSafeInteger(saved.revision)&&saved.revision>=0?saved.revision:0,expected={...saved,inventory:{...saved.inventory,items:[...saved.inventory.items],caps:[...saved.inventory.caps]}};
        for(const material of recipe.materials){let removed=0;expected.inventory.items=expected.inventory.items.filter(row=>{if(removed<material.quantity&&Array.isArray(row)&&String(row[1])===material.id){removed++;return false;}return true;});}
        expected.coins-=recipe.coins;expected.inventory.caps.push([recipe.id,recipe.name,0,'Infinity']);
        const context={scene:saved.scene??null,server:saved.server??null,visitOwner:saved.visitOwner??''},currentContext={scene:profile.scene??null,server:profile.server??null,visitOwner:profile.visitOwner??''};
        valid=detail.receiptId===receiptId&&detail.requestId===receipt.request_id&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(receipt.request_id)&&Number.isSafeInteger(receipt.created_at)&&receipt.created_at>=0&&receipt.created_at<=now()&&proof.version===1&&proof.account===profile.account&&proof.createdAt===receipt.created_at&&Number.isSafeInteger(proof.revisionBefore)&&proof.revisionBefore===revision&&profile.revision===revision&&typeof context.scene==='string'&&context.scene.length>0&&Number.isSafeInteger(context.server)&&context.server>=1&&context.server<=120&&JSON.stringify(proof.context)===JSON.stringify(context)&&JSON.stringify(currentContext)===JSON.stringify(context)&&JSON.stringify(detail.missionPolicy)===JSON.stringify(CRAFT_TASK_POLICY)&&JSON.stringify(detail.item)===JSON.stringify({id:recipe.id,name:recipe.name,category:'caps',quantity:1})&&JSON.stringify(detail.consumed)===JSON.stringify({coins:recipe.coins,materials:recipe.materials.map(row=>({id:row.id,quantity:row.quantity}))})&&saved.coins>=recipe.coins&&recipe.materials.every(row=>count(saved.inventory.items,row.id)>=row.quantity)&&!saved.inventory.caps.some(row=>String(row[0])===recipe.id)&&JSON.stringify(proof.before)===JSON.stringify(capture(saved))&&JSON.stringify(proof.after)===JSON.stringify(capture(expected))&&JSON.stringify(capture(profile))===JSON.stringify(capture(expected));
      }
    }catch{valid=false;}
    if(!valid)fail(400,'MISSION_EVIDENCE','盒帽打造任务需要同库新制作回执、本人实际材料扣费和真实产帽');return receiptId;
  }
  function validateCarPk(profile,payload){
    const pkId=key(payload.pkId),receiptId=key(payload.receiptId),opponent=requireAccount(payload.opponentAccount);
    const available=one("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name IN ('garage_pk_sessions','garage_pk_completions','garage_state')");
    const session=available?.count===3&&one("SELECT * FROM garage_pk_sessions WHERE pk_id=? AND status='completed'",pkId);
    const completions=session&&db.prepare('SELECT * FROM garage_pk_completions WHERE pk_id=?').all(pkId);
    if(!session||completions.length!==2||opponent===profile.account||session.garage_owner!==session.recipient||session.challenger===session.recipient||![session.challenger,session.recipient].includes(profile.account)||![session.challenger,session.recipient].includes(opponent))fail(400,'MISSION_EVIDENCE','好友赛车PK需要同库完成记录和双方真实赛车参与回执');
    let valid=false;
    try{
      const race=JSON.parse(session.data),racers=race.racers;
      if([GARAGE_PK_RULES.version,CONTEST.version].includes(race.rulesVersion)&&Array.isArray(racers)&&racers.length===2&&new Set(racers.map(r=>r.account)).size===2&&race.endReason==='automatic-finish'&&Number.isSafeInteger(race.acceptedAt)&&Number.isSafeInteger(race.startsAt)&&Number.isSafeInteger(race.readyAt)&&race.acceptedAt<=race.startsAt&&race.startsAt<race.readyAt&&race.endedAt===race.readyAt&&Array.isArray(race.result?.placements)&&race.result.placements.length===2){
        const winner=racers[0].durationMs===racers[1].durationMs?null:racers[0].durationMs<racers[1].durationMs?racers[0].account:racers[1].account;
        valid=race.result.winner===winner&&race.result.draw===(winner===null)&&race.readyAt===race.startsAt+Math.max(...racers.map(r=>r.durationMs))&&completions.every(row=>{
          const detail=JSON.parse(row.detail),own=racers.find(r=>r.account===row.account),peer=racers.find(r=>r.account!==row.account),placement=race.result.placements.find(p=>p.account===row.account);
          const owned=one('SELECT data FROM garage_state WHERE account=?',row.account);
          const outcome=winner===null?'draw':winner===row.account?'won':'lost',expectedCar=row.account===session.challenger?race.cars?.challengerInstanceId:race.cars?.recipientInstanceId;
          return [session.challenger,session.recipient].includes(row.account)&&own&&peer&&Number.isSafeInteger(own.durationMs)&&own.durationMs>0&&own.participatedAt===race.startsAt&&own.car?.instanceId===expectedCar&&row.opponent===peer.account&&row.receipt_id==='garage-pk:'+pkId+':'+row.account&&row.completed_at===race.readyAt&&detail.id===row.receipt_id&&detail.pkId===pkId&&detail.account===row.account&&detail.opponent===peer.account&&detail.garageOwner===session.garage_owner&&detail.sourceKind==='friend-pk'&&detail.rulesVersion===race.rulesVersion&&detail.acceptedAt===race.acceptedAt&&detail.startedAt===race.startsAt&&detail.participatedAt===race.startsAt&&detail.completedAt===race.readyAt&&detail.outcome===outcome&&detail.endReason===race.endReason&&detail.ownCarInstanceId===own.car.instanceId&&detail.opponentCarInstanceId===peer.car?.instanceId&&validPkEconomy(race.rulesVersion,detail,session.challenger,outcome)&&placement?.outcome===outcome&&placement.durationMs===own.durationMs&&placement.place===(winner===null||winner===row.account?1:2)&&owned&&JSON.parse(owned.data).cars?.some(c=>c.instanceId===own.car.instanceId);
        })&&completions.some(row=>row.account===profile.account&&row.receipt_id===receiptId&&row.opponent===opponent);
      }
    }catch{valid=false;}
    if(!valid)fail(400,'MISSION_EVIDENCE','好友赛车PK需要同库完成记录和双方真实赛车参与回执');
    return receiptId;
  }
  function ensureCitizen(profile){const state=citizenState(profile.citizen),changed=JSON.stringify(profile.citizen)!==JSON.stringify(state);profile.citizen=state;return changed;}
  function validateFleaViewed(profile,payload){
    const receiptId=key(payload.receiptId),available=one("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name IN ('flea_open_receipts','flea_stalls')");let valid=false;
    if(available?.count===2)try{const receipt=one('SELECT * FROM flea_open_receipts WHERE receipt_id=? AND account=?',receiptId,profile.account);if(receipt){const detail=JSON.parse(receipt.detail),stall=receipt.stall_id&&one('SELECT * FROM flea_stalls WHERE stall_id=? AND released_at IS NULL',receipt.stall_id),hall='shichang'+String(receipt.zone).padStart(2,'0');valid=receipt.server===profile.server&&receipt.zone>=1&&receipt.zone<=50&&receipt.slot>=1&&receipt.slot<=20&&profile.scene===hall&&(!profile.visitOwner||profile.visitOwner===profile.account)&&receipt.created_at<=now()&&detail.receiptId===receiptId&&detail.account===profile.account&&detail.kind===receipt.kind&&detail.server===receipt.server&&detail.zone===receipt.zone&&detail.slot===receipt.slot&&detail.stallId===receipt.stall_id&&detail.owner===receipt.owner&&detail.scene===hall&&detail.createdAt===receipt.created_at&&detail.rulesVersion===FLEA_RULES.rulesVersion&&/^[A-Za-z0-9_-]{8,80}$/.test(detail.requestId)&&Number.isSafeInteger(detail.versionBefore)&&detail.versionBefore>=0&&(receipt.stall_id?!!stall&&stall.server===receipt.server&&stall.zone===receipt.zone&&stall.slot===receipt.slot&&stall.owner===receipt.owner&&detail.snapshot?.stallId===stall.stall_id&&detail.snapshot.owner?.account===stall.owner&&detail.snapshot.server===stall.server&&detail.snapshot.zone===stall.zone&&detail.snapshot.slot===stall.slot&&Array.isArray(detail.snapshot.listings):receipt.kind==='stall'&&receipt.owner===null&&detail.snapshot===null);}}catch{valid=false;}
    if(!valid)fail(400,'MISSION_EVIDENCE','跳蚤市场任务需要同库真实登记或货架打开回执');return receiptId;
  }
  function validateCarBuild(profile,payload){
    const jobId=key(payload.jobId),receiptId=key(payload.receiptId),available=one("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name IN ('garage_workshop_jobs','garage_workshop_completions','garage_workshop_actions','garage_state','claims')");
    let valid=false;
    if(available?.count===5)try{
      const job=one("SELECT * FROM garage_workshop_jobs WHERE job_id=? AND account=? AND status='completed'",jobId,profile.account),completion=job&&one('SELECT * FROM garage_workshop_completions WHERE receipt_id=? AND job_id=? AND account=?',receiptId,jobId,profile.account),owned=completion&&one('SELECT data FROM garage_state WHERE account=?',profile.account);
      if(job&&completion&&owned){
        const detail=JSON.parse(job.detail),receipt=JSON.parse(completion.detail),input=detail.inputSnapshot,after=detail.afterCost,cars=JSON.parse(owned.data).cars,start=one('SELECT result FROM garage_workshop_actions WHERE account=? AND request_id=?',profile.account,detail.startRequestId),startResult=start&&JSON.parse(start.result),output=cars.filter(car=>car.instanceId===completion.output_instance_id),car=output[0];
        valid=job.recipe_id===PAIR.id?
          !!one('SELECT 1 FROM claims WHERE account=? AND claim=?',profile.account,'garage-starter')&&
          validPairTime(one,profile.account,job,detail,receipt,startResult)&&
          validPairBuild({account:profile.account,job,completion,detail,receipt,cars,startResult,now:now(),rules:WORKSHOP_RULES,version:WORKSHOP_VERSION}):
          job.recipe_id===WORKSHOP_RECIPE.id&&job.ready_at-job.started_at===WORKSHOP_RECIPE.durationMs&&job.completed_at===completion.created_at&&job.completed_at>=job.ready_at&&job.completed_at<=now()&&detail.jobId===jobId&&detail.account===profile.account&&detail.recipeId===WORKSHOP_RECIPE.id&&detail.rulesVersion===WORKSHOP_VERSION&&detail.sourceCarId===WORKSHOP_RECIPE.sourceCarId&&detail.originalTemplateId===null&&detail.originalRecipe===null&&detail.startedAt===job.started_at&&detail.readyAt===job.ready_at&&detail.reward===null&&JSON.stringify(detail.cost)===JSON.stringify(WORKSHOP_RECIPE.cost)&&JSON.stringify(detail.output)===JSON.stringify(WORKSHOP_RECIPE.output)&&input?.starterClaimed===true&&Number.isSafeInteger(input.carCount)&&input.carCount>0&&input.carCount<WORKSHOP_RULES.maxCars&&Number.isSafeInteger(input.wrenches)&&input.wrenches>=WORKSHOP_RECIPE.cost.wrenches&&Number.isSafeInteger(input.energy)&&input.energy>=WORKSHOP_RECIPE.cost.energy&&Number.isSafeInteger(input.coins)&&input.coins>=0&&input.materials?.length===0&&after?.wrenches===input.wrenches-WORKSHOP_RECIPE.cost.wrenches&&after.energy===input.energy-WORKSHOP_RECIPE.cost.energy&&after.coins===input.coins&&after.garageXp===input.garageXp&&detail.startedVersion===input.workshopVersion+1&&startResult?.workshop?.version===detail.startedVersion&&startResult.workshop.activeResearch?.jobId===jobId&&startResult.garage.wrenches===after.wrenches&&startResult.garage.energy===after.energy&&startResult.garage.xp===after.garageXp&&startResult.profile.coins===after.coins&&startResult.garage.cars.length===input.carCount&&startResult.garage.cars.some(c=>c.id==='appleCar'&&c.instanceId===input.car?.instanceId)&&input.car?.id==='appleCar'&&input.car.instanceId!==completion.output_instance_id&&cars.some(c=>c.id==='appleCar'&&c.instanceId===input.car.instanceId)&&output.length===1&&car.id==='appleCar'&&car.name===WORKSHOP_RECIPE.output.name&&car.xp===0&&car.receivedAt===completion.created_at&&car.sourceCarId===WORKSHOP_RECIPE.sourceCarId&&car.researchJobId===jobId&&car.rulesVersion===WORKSHOP_VERSION&&receipt.receiptId===receiptId&&receipt.account===profile.account&&receipt.jobId===jobId&&receipt.recipeId===WORKSHOP_RECIPE.id&&receipt.outputInstanceId===car.instanceId&&receipt.createdAt===completion.created_at&&receipt.rulesVersion===WORKSHOP_VERSION&&receipt.reward===null&&JSON.stringify(receipt.cost)===JSON.stringify(WORKSHOP_RECIPE.cost)&&JSON.stringify(receipt.output)===JSON.stringify({...car,image:WORKSHOP_RECIPE.output.image})&&JSON.stringify(detail.researchCompletion)===JSON.stringify(receipt)&&!!one('SELECT 1 FROM claims WHERE account=? AND claim=?',profile.account,'garage-starter');
      }
    }catch{valid=false;}
    if(!valid)fail(400,'MISSION_EVIDENCE','赛车研发需要同库扣费快照、真实新车和唯一完成回执');return receiptId;
  }
  function validateCarMarket(profile,payload){
    const receiptId=key(payload.receiptId),available=one("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name IN ('garage_market_purchases','garage_market_opens','garage_workshop_actions','garage_state')");let valid=false;
    if(available?.count===4)try{
      const purchase=one('SELECT * FROM garage_market_purchases WHERE receipt_id=? AND account=?',receiptId,profile.account),open=purchase&&one('SELECT * FROM garage_market_opens WHERE receipt_id=? AND account=?',purchase.open_receipt_id,profile.account),owned=open&&one('SELECT data FROM garage_state WHERE account=?',profile.account);
      if(purchase&&open&&owned){
        const detail=JSON.parse(purchase.detail),opening=JSON.parse(open.detail),base=parkingOffer(purchase.offer_id)??machineOffer(purchase.offer_id)??[...WORKSHOP_OFFERS,...SHOWCASE,SNOW_ENTRY].find(offer=>offer.id===purchase.offer_id),start=one('SELECT result FROM garage_workshop_actions WHERE account=? AND request_id=?',profile.account,opening.requestId),startResult=start&&JSON.parse(start.result),data=JSON.parse(owned.data),savedProfile=JSON.parse(one('SELECT profile FROM users WHERE account=?',profile.account).profile);
        const quote=verifyMarketQuote(base,opening,detail,!!machineOffer(purchase.offer_id)),offer=quote?.offer;
        const paid=base===SNOW_ENTRY?validSnowPayment(data,detail,WORKSHOP_RULES.maxResource,offer?.price):
          offer?.card?validParkingPayment(data,detail,offer):SHOWCASE.includes(base)?validShowcasePayment(one,profile.account,detail,offer,data,profile.server):
          offer?.currency==='energy'?validMachinePayment(data,detail,offer):
          detail.currency==='coins'&&Number.isSafeInteger(detail.coinsBefore)&&detail.coinsBefore>=detail.totalPrice&&
          detail.coinsAfter===detail.coinsBefore-detail.totalPrice&&profile.coins===detail.coinsAfter&&
          [detail.coinsBefore,detail.coinsAfter].includes(savedProfile.coins);
        valid=!!offer&&paid&&purchase.quantity>=1&&purchase.quantity<=100&&purchase.total_price===quote.total&&purchase.resource===offer.resource&&purchase.amount===offer.amount*purchase.quantity&&purchase.created_at>=open.created_at&&purchase.created_at<=now()&&opening.receiptId===open.receipt_id&&opening.account===profile.account&&opening.createdAt===open.created_at&&opening.version===open.version&&opening.rulesVersion===WORKSHOP_VERSION&&opening.missionMode==='purchase'&&startResult?.workshop?.marketOpenReceiptId===open.receipt_id&&startResult.workshop.version===open.version&&detail.receiptId===receiptId&&detail.account===profile.account&&detail.marketReceiptId===open.receipt_id&&detail.offerId===offer.id&&detail.quantity===purchase.quantity&&detail.unitPrice===offer.price&&detail.totalPrice===purchase.total_price&&detail.resource===offer.resource&&detail.unitAmount===offer.amount&&detail.amount===purchase.amount&&Number.isSafeInteger(detail.resourceBefore)&&detail.resourceBefore>=0&&detail.resourceAfter===detail.resourceBefore+detail.amount&&detail.resourceAfter<=WORKSHOP_RULES.maxResource&&(offer.currency==='energy'||data[offer.resource]===detail.resourceAfter)&&detail.createdAt===purchase.created_at&&detail.rulesVersion===WORKSHOP_VERSION&&detail.priceProvenance===offer.priceProvenance&&detail.missionMode==='purchase'&&detail.reward===null;
      }
    }catch{valid=false;}
    if(!valid)fail(400,'MISSION_EVIDENCE','小车市场任务需要同库开窗、实际购买报价和支付回执');return receiptId;
  }
  function current(data){const mission=MISSION_BY_ID.get(data.activeId);return {mission,step:mission?.steps[data.step]};}
  function inScene(profile,step){return !step?.sceneIds.length||step.sceneIds.includes(String(profile.scene))||(step.sceneIds.includes('shichang')&&step.requirements.some(req=>req.point==='pitch_0'&&req.kind==='flea-market')&&/^shichang(0[1-9]|[1-4][0-9]|50)$/.test(String(profile.scene)));}
  function requireScene(profile,step){if(!inScene(profile,step))fail(409,'MISSION_SCENE','请先前往这个任务步骤所在的场景');}
  function addPoint(data,step,event){let changed=false;for(const req of step.requirements)if(match(req.point,event)){const count=data.points[req.point]||0;if(count<req.count){data.points[req.point]=count+1;changed=true;}}return changed;}
  function settle(profile,data){
    let advanced=false;
    for(let safety=0;safety<8;safety++){
      const {mission,step}=current(data);if(!mission||!step)break;
      // A scene transition is checked against the committed server profile.
      if(step.requirements.every(req=>req.kind==='scene')&&inScene(profile,step))for(const req of step.requirements)data.points[req.point]=req.count;
      if(data.dialogueIndex<step.dialogues.length||!step.requirements.every(req=>(data.points[req.point]||0)>=req.count))break;
      data.step++;data.dialogueIndex=0;data.points={};advanced=true;
      if(data.step===mission.steps.length){data.readyAt=now();break;}
    }
    return advanced;
  }
  function view(profile,data){
    const {mission,step}=current(data),next=MISSIONS.find(row=>!data.claimed.includes(row.id));
    return {version:1,citizen:citizenState(profile.citizen),medalCount:publicMedals(profile).length,tutorial:{...data.tutorial},active:mission?{
      ...(mission.id===THEATER_POLICY.missionId&&data.theaterStory==='ugly-dragon'?{theaterStory:'ugly-dragon'}:{}),
      id:mission.id,status:step?'active':'ready',step:step?.number??mission.steps.length,stepIndex:data.step,dialogueIndex:data.dialogueIndex,requirements:step?step.requirements.map(req=>({...req,current:data.points[req.point]||0})):[],acceptedAt:data.acceptedAt,readyAt:data.readyAt}:null,
      claimed:[...data.claimed],available:!mission&&next?{id:next.id,level:next.level,unlocked:citizenState(profile.citizen).level>=next.level}:null};
  }
  function getMissions(account){return transaction(()=>{const profile=requireProfile(account),changed=ensureCitizen(profile),data=read(profile.account);if(changed)persist(profile);return {profile,missions:view(profile,data),serverTime:now()};});}
  function grantProduce(profile,reward){
    if(grantMissionItem){grantMissionItem(profile,reward);return;}
    // This reward is harvested produce (the XML icon is heziFarm/gain), not
    // a seed or an ordinary material. Reuse the existing farm row atomically.
    if(!one("SELECT name FROM sqlite_master WHERE type='table' AND name='farms'"))fail(503,'MISSION_REWARD_UNAVAILABLE','农场奖励模块尚未就绪，请稍后领取');
    const row=one('SELECT data FROM farms WHERE account=?',profile.account);if(!row)fail(409,'MISSION_FARM_REQUIRED','请先完成农场种植步骤再领取');
    const farm=JSON.parse(row.data),count=farm.produce?.[reward.id]||0;if(!Number.isSafeInteger(count)||count+reward.quantity>9999)fail(409,'PRODUCE_CAPACITY','农产品仓库已满，请先出售');
    farm.produce??={};addProduce(farm,reward.id,reward.quantity);run('UPDATE farms SET data=?,updated_at=? WHERE account=?',JSON.stringify(farm),now(),profile.account);
  }
  function validateBookRead(profile,payload,data){
    const receiptId=key(payload.receiptId),exists=one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='library_read_receipts'");
    const row=exists&&one('SELECT * FROM library_read_receipts WHERE receipt_id=? AND account=?',receiptId,profile.account),book=row&&libraryBook(row.book_id);
    if(!book||row.content_version!==LIBRARY_CONTENT_VERSION||row.content_hash!==libraryContentHash(book)||row.scene!==LIBRARY_TASK_POLICY.scene||row.scene!==profile.scene||row.server!==profile.server||!Number.isSafeInteger(row.recorded_at)||row.recorded_at<0||row.recorded_at>now())fail(400,'MISSION_EVIDENCE','阅读需要本人书屋的真实内容记录');
    let context;try{context=JSON.parse(row.mission_context);}catch{fail(400,'MISSION_EVIDENCE','阅读任务上下文无效');}
    const step=MISSION_BY_ID.get(LIBRARY_TASK_POLICY.missionId)?.steps[LIBRARY_TASK_POLICY.stepIndex];
    const eligible=data.activeId===LIBRARY_TASK_POLICY.missionId&&data.step===LIBRARY_TASK_POLICY.stepIndex&&data.dialogueIndex>=(step?.dialogues.length??0)&&Number.isSafeInteger(data.acceptedAt)&&row.recorded_at>=data.acceptedAt
      &&context?.activeId===data.activeId&&context.step===data.step&&context.dialogueIndex===data.dialogueIndex&&context.acceptedAt===data.acceptedAt;
    return {receiptId,eligible};
  }
  function validateMailSent(profile,payload,data){
    const receiptId=key(payload.receiptId),exists=one("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('postal_letters','postal_send_receipts')");
    const row=exists?.n===2&&one('SELECT r.*,l.sender AS letter_sender,l.recipient AS letter_recipient,l.text AS letter_text,l.content_version AS letter_version,l.content_hash AS letter_hash,l.request_id AS letter_request,l.created_at AS letter_time FROM postal_send_receipts r JOIN postal_letters l ON l.id=r.letter_id WHERE r.receipt_id=? AND r.sender=?',receiptId,profile.account);
    if(!row||row.sender!==row.letter_sender||row.recipient!==row.letter_recipient||row.sender===row.recipient||row.content_version!==POSTAL_VERSION||row.content_version!==row.letter_version||row.content_hash!==row.letter_hash||row.content_hash!==postalContentHash(row.letter_text)||row.request_id!==row.letter_request||row.created_at!==row.letter_time||row.scene!==POSTAL_TASK_POLICY.scene||row.scene!==profile.scene||row.server!==profile.server||!Number.isSafeInteger(row.created_at)||row.created_at<0||row.created_at>now())fail(400,'MISSION_EVIDENCE','寄信需要本人邮局中真实投递的信件记录');
    let context;try{context=JSON.parse(row.mission_context);}catch{fail(400,'MISSION_EVIDENCE','寄信任务上下文无效');}
    const step=MISSION_BY_ID.get(POSTAL_TASK_POLICY.missionId)?.steps[POSTAL_TASK_POLICY.stepIndex];
    const eligible=data.activeId===POSTAL_TASK_POLICY.missionId&&data.step===POSTAL_TASK_POLICY.stepIndex&&data.dialogueIndex>=(step?.dialogues.length??0)&&Number.isSafeInteger(data.acceptedAt)&&row.created_at>=data.acceptedAt&&context?.activeId===data.activeId&&context.step===data.step&&context.dialogueIndex===data.dialogueIndex&&context.acceptedAt===data.acceptedAt;
    return {receiptId,eligible};
  }
  function validateStationInteraction(profile,payload,data){
    const receiptId=key(payload.receiptId),exists=one("SELECT name FROM sqlite_master WHERE type='table' AND name='station_interaction_receipts'");
    const row=exists&&one('SELECT * FROM station_interaction_receipts WHERE receipt_id=? AND account=?',receiptId,profile.account);
    let detail;try{detail=row&&JSON.parse(row.detail);}catch{}
    const target=row&&STATION_INTERACTION_TARGETS.find(target=>target.id===row.target_id);
    const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
    const items=profile.inventory?.items,previous=Array.isArray(items)?items.slice(0,-1):null;
    const wallet={coins:profile.coins,bankCoins:profile.bankCoins,citizen:profile.citizen===undefined?null:profile.citizen};
    const revision=row&&one('SELECT revision FROM station_interaction_versions WHERE account=?',profile.account)?.revision;
    const valid=row&&detail&&target&&Array.isArray(items)&&items.length>0&&receiptId.startsWith('station-interaction:')
      &&row.account===profile.account&&row.rules_version===STATION_RULES.version&&row.action===target.action&&row.material_id===target.material.id&&row.quantity===1
      &&row.scene===STATION_RULES.scene&&row.scene===profile.scene&&row.server===profile.server&&row.visit_owner===''&&(!profile.visitOwner||profile.visitOwner===profile.account)
      &&Number.isSafeInteger(row.created_at)&&row.created_at>=0&&row.created_at<=now()
      &&detail.version===1&&detail.receiptId===receiptId&&detail.requestId===row.request_id&&detail.account===profile.account&&detail.rulesVersion===row.rules_version
      &&detail.targetId===target.id&&detail.action===target.action&&detail.createdAt===row.created_at
      &&row.body_hash===hash({targetId:target.id,action:target.action,version:STATION_RULES.version})&&detail.bodyHash===row.body_hash
      &&JSON.stringify(detail.material)===JSON.stringify(target.material)&&detail.context?.scene===row.scene&&detail.context.server===row.server&&detail.context.visitOwner===''
      &&detail.targetPosition?.x===target.position.x&&detail.targetPosition.y===target.position.y&&detail.radius===STATION_RULES.radius
      &&Number.isFinite(detail.position?.x)&&Number.isFinite(detail.position?.y)&&detail.position.x===profile.x&&detail.position.y===profile.y
      &&Math.hypot(detail.position.x-target.position.x,detail.position.y-target.position.y)<=STATION_RULES.radius
      &&detail.revisionBefore===profile.revision&&Number.isSafeInteger(detail.versionBefore)&&detail.versionAfter===detail.versionBefore+1&&revision===detail.versionAfter
      &&JSON.stringify(items.at(-1))===JSON.stringify([target.material.name,target.material.id,3])
      &&detail.before?.itemsHash===hash(previous)&&detail.after?.itemsHash===hash(items)&&detail.before.itemsCount===previous.length&&detail.after.itemsCount===items.length
      &&detail.before.materialCount===previous.filter(item=>Array.isArray(item)&&String(item[1])===target.material.id).length&&detail.after.materialCount===detail.before.materialCount+1
      &&JSON.stringify(detail.wallet)===JSON.stringify(wallet)&&JSON.stringify(detail.before.wallet)===JSON.stringify(wallet)&&JSON.stringify(detail.after.wallet)===JSON.stringify(wallet);
    if(!valid)fail(400,'MISSION_EVIDENCE','车站物件需要本人同库材料产出记录');
    const context=detail.missionContext,step=MISSION_BY_ID.get('1018')?.steps[data.step];
    const eligible=data.activeId==='1018'&&data.step===(target.id==='station-trash'?1:2)&&data.dialogueIndex>=(step?.dialogues.length??0)
      &&Number.isSafeInteger(data.acceptedAt)&&row.created_at>=data.acceptedAt&&context?.activeId===data.activeId&&context.step===data.step&&context.dialogueIndex===data.dialogueIndex&&context.acceptedAt===data.acceptedAt;
    return {receiptId,event:eligible?target.sourcePoint:''};
  }
  function grant(profile,mission){
    const receipt={coins:0,honor:0,xp:0,items:[],produce:[]};
    for(const reward of mission.rewards){
      if(reward.category==='coins'){profile.coins+=reward.quantity;receipt.coins+=reward.quantity;}
      else if(reward.category==='honor'){profile.citizen.honor+=reward.quantity;profile.citizen.xp+=reward.quantity;receipt.honor+=reward.quantity;receipt.xp+=reward.quantity;}
      else if(reward.category==='produce'){grantProduce(profile,reward);receipt.produce.push({id:reward.id,name:reward.name,quantity:reward.quantity});}
      else if(reward.category==='items'){
        profile.inventory.items??=[];if(profile.inventory.items.length+reward.quantity>MAX_ITEMS)fail(409,'MISSION_INVENTORY_FULL','道具背包已满');
        for(let i=0;i<reward.quantity;i++)profile.inventory.items.push([reward.name,reward.id,3]);receipt.items.push({id:reward.id,name:reward.name,quantity:reward.quantity});
      }else fail(503,'MISSION_REWARD_UNAVAILABLE','这项任务奖励还没有接入');
    }
    if(profile.citizen.xp>MAX_COUNTER||profile.citizen.honor>MAX_COUNTER)fail(409,'CITIZEN_LIMIT','人物成长数值达到上限');
    profile.citizen=citizenState(profile.citizen);return receipt;
  }
  function missionAction(account,body){
    fields(body,['action','missionId','step','dialogueIndex']);
    if(!['accept','dialogue','claim','tutorialAcknowledge'].includes(body.action))fail(400,'MISSION_ACTION','请选择有效的任务操作');
    fields(body,body.action==='dialogue'?['action','missionId','step','dialogueIndex']:body.action==='tutorialAcknowledge'?['action']:['action','missionId']);
    return transaction(()=>{
      const profile=requireProfile(account);ensureCitizen(profile);const data=read(profile.account);let reward;
      if(body.action==='tutorialAcknowledge'){
        if(!data.tutorial.moved||!data.tutorial.changedScene)fail(409,'TUTORIAL_INCOMPLETE','请先完成移动与换场景操作');data.tutorial.acknowledged=true;
      }else{
        const mission=MISSION_BY_ID.get(body.missionId);if(!mission)fail(404,'MISSION_NOT_FOUND','任务不存在');
        if(data.claimed.includes(mission.id))fail(409,'MISSION_ALREADY_CLAIMED','这项任务奖励已经领取');
        if(body.action==='accept'){
          if(data.activeId)fail(409,'MISSION_ACTIVE','请先完成当前任务');
          const next=MISSIONS.find(row=>!data.claimed.includes(row.id));if(next?.id!==mission.id)fail(409,'MISSION_ORDER','请先完成前面的任务');
          if(profile.citizen.level<mission.level)fail(409,'MISSION_LEVEL','人物等级还没有达到这项任务的要求');
          requireScene(profile,mission.steps[0]);Object.assign(data,{activeId:mission.id,step:0,dialogueIndex:0,points:{},acceptedAt:now(),readyAt:null});settle(profile,data);
        }else{
          if(data.activeId!==mission.id)fail(409,'MISSION_NOT_ACCEPTED','请先接受这项任务');
          if(body.action==='dialogue'){
            const step=mission.steps[data.step];if(!step)fail(409,'MISSION_READY','任务已经完成，可以领取奖励');
            if(body.step!==step.number||body.dialogueIndex!==data.dialogueIndex)fail(409,'MISSION_STEP','任务步骤已变化，请刷新任务面板');
            requireScene(profile,step);const dialogue=step.dialogues[data.dialogueIndex];if(!dialogue)fail(409,'MISSION_ACTION_REQUIRED','请完成本步骤要求的实际操作');
            data.dialogueIndex++;if(dialogue.point)addPoint(data,step,dialogue.point);settle(profile,data);
          }else{
            if(data.step<mission.steps.length)fail(409,'MISSION_INCOMPLETE','请完成全部任务步骤后领取');
            requireScene(profile,mission.steps.at(-1));reward=grant(profile,mission);data.claimed.push(mission.id);delete data.theaterStory;Object.assign(data,{activeId:null,step:0,dialogueIndex:0,points:{},acceptedAt:null,readyAt:null});
          }
        }
      }
      write(profile.account,data);persist(profile);return {profile,missions:view(profile,data),serverTime:now(),...(reward?{reward}:{})};
    });
  }

  function applyEvent(profile,kind,payload){
    if(!profile?.account||typeof profile.account!=='string')throw new TypeError('A server-owned mutable profile is required');
    fields(payload,{
      sceneJoined:['scene','fromScene'],positionMoved:['scene','from','to'],farmAction:['action','plot','cropId','quantity','owner','receiptId'],homePurchased:['itemId','quantity','receiptId'],homeThemePurchased:['itemId','quantity','receiptId'],
      gameSettled:['gameId','roundId','score','completed'],theaterParticipated:['receiptId'],friendAccepted:['otherAccount','receiptId'],bankAction:['action','amount','receiptId'],shopPurchased:['itemId','receiptId'],
      spiritAction:['action','instanceId','receiptId','success'],spiritTrial:['fightId','instanceId','receiptId'],specialAction:['action','receiptId','success','targetAccount'],carPk:['pkId','receiptId','opponentAccount'],carBuild:['jobId','receiptId'],carMarket:['receiptId'],fleaViewed:['receiptId'],capCraft:['receiptId'],bookRead:['receiptId'],mailSent:['receiptId'],stationInteraction:['receiptId']
    }[kind]||fail(400,'MISSION_EVENT','未支持的任务事件'));
    const data=read(profile.account),{step}=current(data);let event='',receipt='',theaterStory='',tutorialChanged=false;
    if(kind==='sceneJoined'){
      if(typeof payload.scene!=='string'||payload.scene!==profile.scene)fail(400,'MISSION_EVIDENCE','场景记录与服务器角色位置不符');
      if(typeof payload.fromScene==='string'&&payload.fromScene&&payload.fromScene!==payload.scene&&!data.tutorial.changedScene){data.tutorial.changedScene=true;tutorialChanged=true;}
      if(step?.requirements.some(req=>req.kind==='scene')&&inScene(profile,step))event=step.requirements.find(req=>req.kind==='scene').point;
    }else if(kind==='positionMoved'){
      const {from,to}=payload;for(const point of [from,to])if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y))fail(400,'MISSION_EVIDENCE','移动记录无效');
      if(payload.scene!==profile.scene||Math.abs(to.x-profile.x)>.2||Math.abs(to.y-profile.y)>.2)fail(400,'MISSION_EVIDENCE','移动记录与服务器角色位置不符');
      if(Math.hypot(to.x-from.x,to.y-from.y)>=8&&!data.tutorial.moved){data.tutorial.moved=true;tutorialChanged=true;}
    }else if(kind==='farmAction'){
      if(payload.owner!==undefined&&payload.owner!==profile.account&&!['butterfly','closeWater'].includes(payload.action))fail(403,'MISSION_EVIDENCE','农场操作房主不符');
      const map={sow:'sowSeed_1',water:'waterSun_1',sun:'waterSun_2',harvest:'gainSeed_1',delivery:'app_FarmDelivery_1',breed:'app_FarmHomeStudy_1',butterfly:'butterFly_1',closeWater:'closeWater_1'};
      if(['buy','sell','claimTask'].includes(payload.action))return {changed:false,missions:view(profile,data)};
      event=own(map,payload.action)?map[payload.action]:'';if(!event)fail(400,'MISSION_EVENT','未支持的农场任务动作');
      if(['sow','water','sun','harvest'].includes(payload.action)&&(!Number.isSafeInteger(payload.plot)||payload.plot<0||payload.plot>11))fail(400,'MISSION_EVIDENCE','田块记录无效');
      if(['sow','harvest','delivery','breed'].includes(payload.action)&&!/^220\d{5}$/.test(payload.cropId||'')&&
         !(['sow','harvest'].includes(payload.action)&&(talentSeed(payload.cropId)||fortuneSeed(payload.cropId)||cabinSeed(payload.cropId))))fail(400,'MISSION_EVIDENCE','作物记录无效');
      if(['harvest','delivery'].includes(payload.action)&&!positive(payload.quantity))fail(400,'MISSION_EVIDENCE','农产品数量无效');
      if(payload.action==='delivery'){
        const saleId=key(payload.receiptId),available=one("SELECT name FROM sqlite_master WHERE type='table' AND name='farm_delivery_sales'");
        const sale=available&&one('SELECT * FROM farm_delivery_sales WHERE id=? AND account=?',saleId,profile.account);
        const record=sale&&one("SELECT * FROM farm_receipts WHERE id=? AND actor=? AND owner=? AND action='delivery'",saleId,profile.account,profile.account);
        if(!sale||sale.crop_id!==payload.cropId||sale.quantity!==payload.quantity||sale.coins<=0||!record)fail(400,'MISSION_EVIDENCE','农场送货回执无效');
        const detail=JSON.parse(record.detail).sale;
        if(!detail||detail.id!==sale.id||detail.cropId!==sale.crop_id||detail.quantity!==sale.quantity||detail.coins!==sale.coins)fail(400,'MISSION_EVIDENCE','农场送货回执内容不符');
      }
      if(payload.action==='butterfly'&&(!payload.owner||payload.owner===profile.account))fail(400,'MISSION_EVIDENCE','请在其他盒子的农场放飞蝴蝶');
      receipt='farm:'+key(payload.receiptId);
    }else if(kind==='homePurchased'){
      if(!positive(payload.quantity)||!profile.inventory?.furniture?.some(row=>row[0]===payload.itemId))fail(400,'MISSION_EVIDENCE','家具购买记录无效');event='app_furnitureShop_1';receipt='home:'+key(payload.receiptId);
    }else if(kind==='homeThemePurchased'){
      const purchaseId=key(payload.receiptId);
      const available=one("SELECT name FROM sqlite_master WHERE type='table' AND name='home_theme_purchases'");
      const purchase=available&&one('SELECT * FROM home_theme_purchases WHERE id=? AND account=?',purchaseId,profile.account);
      const copies=purchase&&one('SELECT COUNT(*) AS count FROM home_theme_inventory WHERE purchase_id=? AND account=? AND theme_id=?',purchaseId,profile.account,payload.itemId);
      const paid=purchase?.currency==='coins'||(purchase?.currency==='crystals'&&purchase.quantity===1&&
        one('SELECT id FROM box_crystal_shop_receipts WHERE id=? AND account=? AND item_id=? AND crystals_spent=?',
          purchaseId,profile.account,payload.itemId,purchase.cost));
      if(!positive(payload.quantity)||!purchase||purchase.theme_id!==payload.itemId||purchase.quantity!==payload.quantity||!paid||purchase.cost<=0||copies?.count!==payload.quantity)fail(400,'MISSION_EVIDENCE','家装购买回执无效');
      event='app_furnitureShop_1';receipt='home-theme:'+purchaseId;
    }else if(kind==='gameSettled'){
      if(typeof payload.gameId!=='string'||payload.completed!==true||!Number.isSafeInteger(payload.score)||payload.score<0)fail(400,'MISSION_EVIDENCE','游戏结算记录无效');
      const roundId=key(payload.roundId);
      event=own(gamePoints,payload.gameId)?gamePoints[payload.gameId]:'';
      if(payload.gameId==='theater')theaterStory=validateLegacyTheaterCompletion(profile,roundId);
      else if(event&&step?.requirements.some(r=>r.point===event)){
        const ticket=one(`SELECT t.score,t.started_at,t.claimed_at,s.mission_id,s.step,s.accepted_at,s.scene
          FROM reward_tickets t LEFT JOIN mission_game_starts s ON s.ticket=t.token_hash
          WHERE t.token_hash=? AND t.account=? AND t.game_id=?`,roundId,profile.account,payload.gameId);
        if(!ticket||ticket.claimed_at===null||ticket.claimed_at>now()||ticket.score!==payload.score)
          fail(400,'MISSION_EVIDENCE','小游戏任务须有已结算的成绩');
        if(ticket.score<1||ticket.mission_id!==data.activeId||ticket.step!==data.step||ticket.accepted_at!==data.acceptedAt||
            ticket.started_at<data.acceptedAt||ticket.scene!==profile.scene)
          return {changed:false,missions:view(profile,data)};
      }
      receipt='game:'+payload.gameId+':'+roundId;
    }else if(kind==='theaterParticipated'){
      const result=validateTheaterParticipation(profile,payload,data);receipt=result.receiptId;theaterStory=result.storyId;
      event=result.eligible?'game_theater_1':'';
    }else if(kind==='friendAccepted'){
      const other=requireAccount(payload.otherAccount);if(other===profile.account)fail(400,'MISSION_EVIDENCE','不能把自己计为好友');key(payload.receiptId);event='makeFriend_1';receipt='friend:'+other;
    }else if(kind==='bankAction'){
      if(!['deposit','withdraw'].includes(payload.action)||!positive(payload.amount))fail(400,'MISSION_EVIDENCE','银行交易记录无效');event='heziAtm_1_1';receipt='bank:'+key(payload.receiptId);
    }else if(kind==='shopPurchased'){
      const owned=[...(profile.inventory?.caps||[]),...(profile.inventory?.transports||[])].some(row=>row[0]===payload.itemId);
      const item=magicItem(payload.itemId);
      const prop=item&&magicCount(profile.inventory.items,payload.itemId)>0&&(
        item.currency==='crystals'
          ? one('SELECT 1 FROM box_crystal_shop_receipts WHERE account=? AND item_id=? AND id=?',profile.account,item.id,payload.receiptId)
          : one('SELECT 1 FROM magic_purchases WHERE account=? AND item_id=? AND receipt_id=?',profile.account,item.id,payload.receiptId)
      );
      if(!owned&&!prop)fail(400,'MISSION_EVIDENCE','商品购买记录无效');
      event='antMall_1_1';receipt='shop:'+key(payload.receiptId);
    }else if(kind==='spiritAction'){
      if(payload.action!=='hatch'||payload.success!==true||!profile.inventory?.spirits?.some(row=>(row.instanceId||row.id)===payload.instanceId))fail(400,'MISSION_EVIDENCE','精灵孵化、试炼和寻宝需要各自的实际完成记录');
      event='app_hatchSprite_0';receipt='spirit:'+key(payload.receiptId);
    }else if(kind==='spiritTrial'){
      const proof=validateSpiritTrial(profile,payload,data);event=proof.eligible?'app_spriteTrial_1':'';receipt=proof.receiptId;
    }else if(kind==='capCraft'){
      event=CRAFT_TASK_POLICY.event;receipt='cap-craft:'+validateCapCraft(profile,payload);
    }else if(kind==='bookRead'){
      const proof=validateBookRead(profile,payload,data);event=proof.eligible?LIBRARY_TASK_POLICY.event:'';receipt=proof.receiptId;
    }else if(kind==='mailSent'){
      const proof=validateMailSent(profile,payload,data);event=proof.eligible?POSTAL_TASK_POLICY.event:'';receipt=proof.receiptId;
    }else if(kind==='stationInteraction'){
      const proof=validateStationInteraction(profile,payload,data);event=proof.event;receipt=proof.receiptId;
    }else if(kind==='carPk'){
      event='carPK_1';receipt='special:'+validateCarPk(profile,payload);
    }else if(kind==='carBuild'){
      event='carMake_1';receipt='special:'+validateCarBuild(profile,payload);
    }else if(kind==='carMarket'){
      event='app_carMarket_1';receipt='special:'+validateCarMarket(profile,payload);
    }else if(kind==='fleaViewed'){
      event='pitch_0';receipt='flea-open:'+validateFleaViewed(profile,payload);
    }else if(kind==='specialAction'){
      event=own(specialPoints,payload.action)?specialPoints[payload.action]:'';if(!event||payload.success!==true)fail(400,'MISSION_EVIDENCE','特殊玩法记录无效');
      if(['stationClean','stationFeed'].includes(payload.action))fail(400,'MISSION_EVIDENCE','车站物件只能使用实际材料产出回执');
      if(payload.action==='carPk')fail(400,'MISSION_EVIDENCE','好友赛车PK只能使用经过完成记录校验的专用任务事件');
      if(['carBuild','carMarket'].includes(payload.action))fail(400,'MISSION_EVIDENCE','赛车研发和市场只能使用经过实际回执校验的专用任务事件');
      if(payload.action==='fleaViewed')fail(400,'MISSION_EVIDENCE','跳蚤市场只能使用经过实际打开回执校验的专用任务事件');
      if(payload.action==='capCraft')fail(400,'MISSION_EVIDENCE','盒帽打造只能使用经过实际新制作回执校验的专用任务事件');
      if(payload.action==='bookRead')fail(400,'MISSION_EVIDENCE','图书阅读只能使用经过真实内容记录校验的专用任务事件');
      if(payload.action==='mailSent')fail(400,'MISSION_EVIDENCE','邮寄信件只能使用经过真实投递记录校验的专用任务事件');
      if(['dreamWater','mailSent','oath'].includes(payload.action)){const other=requireAccount(payload.targetAccount);if(other===profile.account)fail(400,'MISSION_EVIDENCE','这项操作需要其他盒子');}
      if(payload.action==='oath'){
        const available=one("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name IN ('oath_formations','oath_action_receipts','oath_groups','oath_group_members')");
        const formation=available?.count===4&&one('SELECT f.group_id,r.account AS actor FROM oath_formations f JOIN oath_groups g ON g.id=f.group_id AND g.active=1 JOIN oath_action_receipts r ON r.id=f.id AND r.action=? WHERE f.id=?','form',key(payload.receiptId));
        const members=formation&&one('SELECT COUNT(DISTINCT account) AS count FROM oath_group_members WHERE group_id=? AND left_at IS NULL',formation.group_id);
        const current=formation&&one('SELECT 1 FROM oath_group_members WHERE group_id=? AND account=? AND left_at IS NULL',formation.group_id,profile.account);
        const other=formation&&one('SELECT 1 FROM oath_group_members WHERE group_id=? AND account=? AND left_at IS NULL',formation.group_id,payload.targetAccount);
        const actor=formation&&one('SELECT 1 FROM oath_group_members WHERE group_id=? AND account=? AND left_at IS NULL',formation.group_id,formation.actor);
        if(!formation||members?.count!==3||!current||!other||!actor)fail(400,'MISSION_EVIDENCE','结义需要三名真实成员的服务器成立记录');
      }
      receipt='special:'+key(payload.receiptId);
    }
    let advanced=false;
    // Step 2 was entered from the nursery. Only a verified win can also
    // advance it in 1047; dialogue and treasure must still be in the nursery.
    const arenaWin=kind==='spiritTrial'&&event==='app_spriteTrial_1'&&profile.scene==='spriteTrial';
    if(event&&step&&(arenaWin||inScene(profile,step))&&data.dialogueIndex>=step.dialogues.length){
      if(!receipt||!one('SELECT 1 FROM mission_receipts WHERE account=? AND event_id=?',profile.account,receipt)){
        if(addPoint(data,step,event)){
          // Only the performance that actually advances this step selects the curtain call.
          if(event==='game_theater_1'&&data.activeId===THEATER_POLICY.missionId&&theaterStory==='ugly-dragon')data.theaterStory=theaterStory;
          if(receipt)run('INSERT INTO mission_receipts VALUES(?,?,?,?)',profile.account,receipt,kind,now());
          settle(profile,data);advanced=true;
        }
      }
    }
    if(tutorialChanged||advanced)write(profile.account,data);
    return {changed:tutorialChanged||advanced,missions:view(profile,data)};
  }
  // Business stores call this after completing a concrete action, in the same
  // SQLite transaction. Not a generic client event, nor a recordTrustedAction kind.
  // Bind play to the exact active objective *before* rolling a new board.
  function sceneStepKey(profile,action){
    const entry=own(sceneActivities,action)&&sceneActivities[action],data=read(profile.account),{step}=current(data);
    if(!entry||profile.scene!==entry[0]||!step||!inScene(profile,step)||!Number.isSafeInteger(data.acceptedAt)||
      data.dialogueIndex<step.dialogues.length||!step.requirements.some(r=>match(r.point,entry[1])))return null;
    return [data.activeId,data.step,data.acceptedAt].join(':');
  }
  function recordSceneStep(profile,action,source,startedAt){
    const entry=own(sceneActivities,action)&&sceneActivities[action];
    if(!entry||profile.scene!==entry[0])fail(400,'MISSION_EVIDENCE','互动地点不匹配');
    const receipt='scene:'+action+':'+key(source);
    const data=read(profile.account),{step}=current(data);
    if((action==='drawRound'||action==='spiritTreasure'||action==='carRally')&&(!Number.isSafeInteger(startedAt)||!Number.isSafeInteger(data.acceptedAt)||startedAt<data.acceptedAt))return false;
    if(!step||!inScene(profile,step)||data.dialogueIndex<step.dialogues.length||
      one('SELECT 1 FROM mission_receipts WHERE account=? AND event_id=?',profile.account,receipt)||
      !addPoint(data,step,entry[1]))return false;
    run('INSERT INTO mission_receipts VALUES(?,?,?,?)',profile.account,receipt,action,now());
    settle(profile,data);write(profile.account,data);
    return true;
  }
  const missionHooks=Object.freeze(Object.fromEntries(['sceneJoined','positionMoved','farmAction','homePurchased','homeThemePurchased','gameSettled','theaterParticipated','friendAccepted','bankAction','shopPurchased','spiritAction','spiritTrial','specialAction','carPk','carBuild','carMarket','fleaViewed','capCraft','bookRead','mailSent','stationInteraction'].map(kind=>[kind,(profile,payload)=>applyEvent(profile,kind,payload)])));
  function recordTrustedAction(account,kind,payload){
    if(!own(missionHooks,kind))fail(400,'MISSION_EVENT','未支持的任务事件');
    return transaction(()=>{const profile=requireProfile(account),migrated=ensureCitizen(profile),result=missionHooks[kind](profile,payload);if(result.changed||migrated)persist(profile);return {profile,...result,serverTime:now()};});
  }
  return {missionCatalog,getMissions,missionAction,missionHooks,recordTrustedAction,recordSceneStep,sceneStepKey,markMissionGame};
}
