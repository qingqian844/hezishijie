import { DatabaseSync } from 'node:sqlite';
import {replay as replayBuns,FPS as BUN_FPS} from '../public/legacy/canvas/dumplings/bun-round.mjs';
import {createBankInterest} from './bank-interest.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomInt, randomUUID } from 'node:crypto';
import { ApiError, SESSION_AGE_MS, hashToken, newToken, readSessionToken, requireName } from './auth.mjs';
import {zodiacPrice,zodiacShow} from './zodiac-sale.mjs';
import { CATALOG, SKIN_COLORS, REWARD_RULES, SAVE_SLOTS, STARTER_SPIRITS } from './catalog.mjs';
import {createCameraStore} from './camera-store.mjs';
import {createKnightStore} from './knight-store.mjs';
import {createDrivingStore} from './driving-store.mjs';
import {createTransportStore,transportBonus} from './transport-store.mjs';
import {vehicleRow,remainingPower,transportRule,hasDrivingLicense,hasMiddleLicense,isMiddleCar,presentTransportProfile} from './transport-rules.mjs';
import {createLifeStore} from './life-store.mjs';
import {createMissionStore} from './mission-store.mjs';
import {createLibraryStore} from './library-store.mjs';
import {createStationInteractionStore} from './station-interaction-store.mjs';
import {createCitizenActivity} from './citizen-activity.mjs';
import {createPostalRelay} from './postal-relay.mjs';
import {createPostalStore} from './postal-store.mjs';
import {createFeedbackStore} from './feedback-store.mjs';
import {createPlayerReports} from './player-reports.mjs';
import {installActivityStarts} from './farm-activity.mjs';
import {createSocialStore} from './social-store.mjs';
import {createSpiritTreasureStore} from './spirit-treasure.mjs';
import {createSpiritStore} from './spirit-store.mjs';
import {SPIRIT_BY_ID} from './spirit-catalog.mjs';
import {createPoint24Store} from './point24-store.mjs';
import {createRedRunStore} from './red-run-store.mjs';
import {createMarbleStore} from './marbles-store.mjs';
import {createWhisperStore} from './whisper-store.mjs';
import {createPuzzleStore} from './puzzle-store.mjs';
import {createBeeKingStore} from './bee-king-store.mjs';
import {createCherryStore} from './cherry-store.mjs';
import {creditHelmet,canEquipHelmet,spaceId} from './cap-medal.mjs';
import {createMedalsStore} from './medals-store.mjs';
import {createMemoryStore} from './memory-store.mjs';
import {createRallyStore} from './rally-store.mjs';
import {createEnergyStore} from './energy-store.mjs';
import {createRingStore} from './leitai-store.mjs';
import {createJurassic} from './jurassic.mjs';
import {createDragonContest} from './dragon-contest.mjs';
import {createDragonField} from './dragon-summon.mjs';
import {createRallyMailStore} from './rally-mail.mjs';
import {createAuctionStore} from './auction-store.mjs';
import {createJumpRope} from './jump-rope.mjs';
import {createAguaJump} from './agua-jump.mjs';
import {createBoxRecord,validateZumaRun} from './box-record.mjs';
import {createDuelBlocks} from './duel-blocks.mjs';
import {createDreamWar} from './dream-war.mjs';
import {createBlessingsStore} from './blessings-store.mjs';
import {createFatherGift} from './father-gift.mjs';
import {frogDeparture} from './frog-story.mjs';
import {createSummerStars} from './summer-stars.mjs';
import {createSportsStore} from './sports-store.mjs';
import {createGratitudePackets} from './gratitude-packets.mjs';
import {createStarRain} from './star-rain.mjs';
import {createSportsTopics} from './tuitui-sports.mjs';
import {createAutumnTopics} from './tuitui-autumn.mjs';
import {createFamilyTopic} from './tuitui-family.mjs';
import {createCoffeeQuiz} from './coffee-quiz.mjs';
import {createCoffeeRally} from './coffee-rally.mjs';
import {createOasisHatQuiz} from './oasis-hat-quiz.mjs';
import {createWeekends} from './weekend-sessions.mjs';
import {createMoonRace} from './moon-race.mjs';
import {createWeekendDesk} from './weekend-desk.mjs';
import {createWeekendParty} from './weekend-party.mjs';
import {createStationBuzz} from './station-buzz.mjs';
import {createScienceWeek} from './science-week.mjs';
import {createDragonHats,normalizeDragonTrial} from './dragon-hats.mjs';
import {createGuideDesk} from './guide-desk.mjs';
import {createDoodleGallery} from './doodle-gallery.mjs';
import {createThemeHonors} from './theme-honors.mjs';
import {createThemeBoards} from './theme-boards.mjs';
import {createThemePay} from './theme-pay.mjs';
import {createThemeStream} from './theme-stream.mjs';
import {createThemes} from './tuitui-themes.mjs';
import {createArtistTalk} from './artist-talk.mjs';
import {createJuniorMeeting} from './junior-meeting.mjs';
import {createJuniorPress} from './junior-press.mjs';
import {createJuniorJune} from './junior-june.mjs';
import {createTeacherTopic} from './tuitui-teacher.mjs';
import {createHomeworkTopic} from './tuitui-homework.mjs';
import {createTrafficRecruit} from './traffic-recruit.mjs';
import {createMaskTopic} from './tuitui-masks.mjs';
import {createSkillTopic} from './tuitui-skills.mjs';
import {createSpiritTopic} from './tuitui-spirits.mjs';
import {createTales} from './tuitui-tales.mjs';
import {createHotPosts} from './tuitui-hot.mjs';
import {createDedications} from './tuitui-dedications.mjs';
import {createTemplates} from './tuitui-templates.mjs';
import {createTuitui} from './tuitui.mjs';
import {createLemonHats} from './lemon-hats.mjs';
import {createSummerSale} from './summer-sale.mjs';
import {createSummerStore} from './summer-store.mjs';
import {createMarianaStore} from './mariana-store.mjs';
import {createReportersStore} from './reporters-store.mjs';
import {createWaterMirrorStore} from './water-mirror-store.mjs';
import {createLightyearStore} from './lightyear-store.mjs';
import {createPhantomStore} from './phantom-store.mjs';
import {createGratitudeStore} from './gratitude-store.mjs';
import {createDartStore} from './dart-store.mjs';
import {createHomeTreeStore} from './home-tree-store.mjs';
import {createTigerCatStore} from './tiger-cat-store.mjs';
import {createKungFuStore} from './kung-fu-store.mjs';
import {createIronPalm} from './iron-palm.mjs';
import {legacyClubScarf} from './club-scarves.mjs';
import {createKuntaClubStore} from './kunta-club-store.mjs';
import {createFestivalStore} from './festival-store.mjs';
import {createHatSkillStore} from './hat-skill-store.mjs';
import {createProfessionStore} from './profession-store.mjs';
import {createYardStore} from './yard-store.mjs';
import {createDreamStore} from './dream-store.mjs';
import {createIslandSleep} from './island-sleep.mjs';
import {createEnvoySale} from './envoy-sale.mjs';
import {createEnvoy} from './envoy.mjs';
import {createCupid} from './cupid-store.mjs';
import {createPandaEggs} from './panda-eggs.mjs';
import {createWinterEggs} from './winter-eggs.mjs';
import {createStationTree} from './station-tree.mjs';
import {createStationBasket} from './station-basket.mjs';
import {createGiftCastle} from './gift-castle.mjs';
import {createDreamTrial} from './dream-trial.mjs';
import {createSchoolStories} from './school-stories.mjs';
import {createBeanStory} from './bean-story.mjs';
import {createSunRitual} from './sun-ritual.mjs';
import {createDreamMap} from './dream-map.mjs';
import {createGarageNeighbors} from './garage-neighbors.mjs';
import {createGarageStore} from './garage-store.mjs';
import {createGaragePkStore} from './garage-pk-store.mjs';
import {createGarageWorkshopStore} from './garage-workshop-store.mjs';
import {createFleaStore} from './flea-store.mjs';
import {fleaItemIdentity} from './flea-catalog.mjs';
import {createOasisStore} from './oasis-store.mjs';
import {createGhostPartyStore} from './ghost-party-store.mjs';
import {createKitchenStore} from './kitchen-store.mjs';
import {createTopicStore} from './topic-store.mjs';
import {createReaderStore} from './reader-store.mjs';
import {createStudioStore} from './studio-store.mjs';
import {createSummerDesign} from './summer-design.mjs';
import {createEchoStore} from './echoes.mjs';
import {createRaftStore} from './rafts.mjs';
import {give as grantIslandItem} from './island-inventory.mjs';
import {createIslandStore} from './island-store.mjs';
import {createGrowthStore} from './growth-store.mjs';
import {createArcade} from './arcade-store.mjs';
import {createCrystalBall,personalFollower} from './crystal-ball.mjs';
import {createPearlStore} from './pearl-store.mjs';
import {createMiningStore} from './mining-store.mjs';
import {createMoodBreadStore} from './mood-bread-store.mjs';
import {createTeamStore} from './team-store.mjs';
import {createCommunityStore,followingSpirit} from './community-store.mjs';
import {createCreativeCup} from './creative-cup.mjs';
import {createTheaterStore} from './theater-store.mjs';
import {createKnowledgeStore} from './knowledge-store.mjs';
import {createKnowledgeBoard} from './knowledge-board.mjs';
import {createBirthStore} from './birth-store.mjs';
import {createCraftStore} from './craft-store.mjs';
import {createAlchemyStore} from './alchemy-store.mjs';
import {createRedFlagStore} from './red-flag-store.mjs';
import {createSprintFive} from './sprint-five.mjs';
import {createSprintStore} from './sprint-store.mjs';
import {createScoreboardStore} from './scoreboard-store.mjs';
import {createDragonTopic} from './tuitui-dragon.mjs';
import {createAntguardStore} from './antguard-store.mjs';
import {createTeamCombatStore} from './team-combat-store.mjs';
import {createBhcatchStore} from './bhcatch-store.mjs';
import {createWorldBattleStore} from './world-battle-store.mjs';
import {createRoomFair} from './room-fair-store.mjs';
import {createHomeNotes} from './home-notes-store.mjs';
import {createHomeVisitorsStore} from './home-visitors-store.mjs';
import {createPrivateChatStore} from './private-chat-store.mjs';
import {createGalaxyPartsStore} from './galaxy-parts-store.mjs';
import {createOathStore} from './oath-store.mjs';
import {createPartyStore} from './party-store.mjs';
import {createStationSweet} from './station-sweet.mjs';
import {createEastSeeds} from './east-seed-gift.mjs';
import {createMagicBeans} from './magic-beans.mjs';
import {createOnlineGiftStore} from './online-gift-store.mjs';
import {createDivingInn} from './diving-inn.mjs';
import {createSceneGiftStore} from './scene-gift-store.mjs';
import {createTimedEventStore} from './timed-event-store.mjs';
import {createSpiritLearningStore} from './spirit-learning-store.mjs';
import {createYinweiMissionStore} from './yinwei-mission-store.mjs';
import {createYinweiDuelsStore} from './yinwei-duels-store.mjs';
import {createMagicBottle} from './magic-bottle.mjs';
import {createYardStories} from './yard-stories.mjs';
import {createDreamMonster} from './dream-monster.mjs';
import {createOtterStory} from './otter-story.mjs';
import {createHoneyStory} from './honey-story.mjs';
import {createDemonSeal} from './demon-seal.mjs';
import {createCaterpillar} from './caterpillar.mjs';
import {createColourStory} from './colour-story.mjs';
import {createKuntaStore} from './kunta-store.mjs';
import {createBoxCrystalStore} from './box-crystal-store.mjs';
import {createModerationStore} from './moderation-store.mjs';
import {createModerationContent} from './moderation-content.mjs';
import {createGomokuStore} from './gomoku-store.mjs';
import {createNewcomerStore} from './newcomer.mjs';
import {createMagicStore} from './magic-store.mjs';
import {createMusicStore} from './music-stage.mjs';
import {createQuayStore,dropExpiredRentals} from './quay.mjs';
import {createGomokuRoomsStore} from './gomoku-rooms.mjs';

const MAX_BALANCE = 1_000_000_000;
const SKIN_COLOR_ALIASES=Object.freeze({lightblue:'#add8e6',pink:'#ffc0cb',yellow:'#ffff00',lightgreen:'#90ee90',orange:'#ffa500',violet:'#ee82ee'});
// Compare rendered colors without rewriting the stored source representation.
// Keep alpha in the key: the translucent source glass is not opaque white.
function skinColorKey(value){
  let color=String(value??'').trim().toLowerCase();
  if(Object.hasOwn(SKIN_COLOR_ALIASES,color))color=SKIN_COLOR_ALIASES[color];
  if(/^#[a-f0-9]{3}$/.test(color))color='#'+[...color.slice(1)].map(char=>char+char).join('');
  if(/^#[a-f0-9]{6}$/.test(color))return 'rgba:'+color.slice(1).match(/../g).map(pair=>parseInt(pair,16)).concat(1).join(',');
  const rgba=/^rgba?\(\s*(\d*\.?\d+)\s*,\s*(\d*\.?\d+)\s*,\s*(\d*\.?\d+)\s*(?:,\s*(\d*\.?\d+)\s*)?\)$/.exec(color);
  if(rgba){const channels=rgba.slice(1,4).map(Number),alpha=rgba[4]===undefined?1:Number(rgba[4]);if(channels.every(channel=>channel>=0&&channel<=255)&&alpha>=0&&alpha<=1)return 'rgba:'+channels.concat(alpha).join(',');}
  return 'text:'+color.replace(/\s+/g,'');
}
export function defaultProfile(account, name) {
  return {account,name,revision:0,skin:'lightblue',server:1,scene:'coffee2',x:512,y:400,direction:5,coins:3000,bankCoins:0,
    inventory:{caps:[],transports:[],items:[],furniture:[],photos:[],gems:[],spirits:[]},outfit:{hat:'default'},spirit:null,sound:true};
}
export function createStore({filename, now = Date.now, accountNumber = () => String(randomInt(1000000,10000000)),getPresence=()=>({online:false,authenticated:false}),getLiveActor=()=>null,stationAudience=()=>[],legacyQuayGifts=false,isDeploymentDraining=()=>false,onGaragePkCommitted,drawDreamFlight,drawSpiritAura,drawGrowthStar,drawGarageGun,drawCastle} = {}) {
  if (!filename) throw new TypeError('createStore requires filename');
  if (filename !== ':memory:') mkdirSync(dirname(resolve(filename)), {recursive:true});
  const db = new DatabaseSync(filename, {timeout:5000});
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users(account TEXT PRIMARY KEY, password_hash TEXT NOT NULL, profile TEXT NOT NULL CHECK(json_valid(profile)), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      CHECK(json_extract(profile,'$.coins')>=0),CHECK(json_extract(profile,'$.bankCoins')>=0)) STRICT;
    CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS sessions_account ON sessions(account);
    CREATE TABLE IF NOT EXISTS reward_tickets(token_hash TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,game_id TEXT NOT NULL,started_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,claimed_at INTEGER,score INTEGER,reward INTEGER) STRICT;
    CREATE TABLE IF NOT EXISTS bun_kitchen(
      ticket_hash TEXT PRIMARY KEY REFERENCES reward_tickets(token_hash) ON DELETE CASCADE,
      seed INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS reward_account ON reward_tickets(account,claimed_at);
    CREATE TABLE IF NOT EXISTS claims(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,claim TEXT NOT NULL,claimed_at INTEGER NOT NULL,PRIMARY KEY(account,claim)) STRICT;
    CREATE TABLE IF NOT EXISTS saves(account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,slot TEXT NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),updated_at INTEGER NOT NULL,PRIMARY KEY(account,slot)) STRICT;`);
  let lastCleanup = 0,flea,transport,oasis,kunta,antguard,worldBattles,teamCombat,gomoku,gomokuRooms,rafts,puzzle;const revokedListeners=new Set();
  const one = (sql,...args) => db.prepare(sql).get(...args);
  const run = (sql,...args) => db.prepare(sql).run(...args);
  let transactionDepth=0;
  function transaction(fn) {
    if(transactionDepth)return fn();
    db.exec('BEGIN IMMEDIATE');transactionDepth++;
    try { const result=fn(); db.exec('COMMIT'); return result; }
    catch(error) {
      // SQLite can already have rolled the transaction back on a write failure.
      if(db.isTransaction)db.exec('ROLLBACK');
      throw error;
    }
    finally {transactionDepth--;}
  }
  function getProfile(account) { const row=one('SELECT profile FROM users WHERE account=?',String(account));if(!row)return null;const p=JSON.parse(row.profile);dropExpiredRentals(p,now());if(!Number.isSafeInteger(p.revision)||p.revision<0)p.revision=0;if(!Array.isArray(p.inventory.spirits))p.inventory.spirits=[];if(!personalFollower(p)&&!p.inventory.spirits.some(item=>item.id===p.spirit))p.spirit=null;creditHelmet(p);normalizeDragonTrial(p);return presentTransportProfile(p); }
  function requireProfile(account) { const p=getProfile(account); if(!p)throw new ApiError(404,'ACCOUNT_NOT_FOUND','账号不存在，请先注册账号并设置密码'); return p; }
  const garageNeighbors=createGarageNeighbors({one,now,getLiveActor,blocked:(a,b)=>social.isSocialBlocked(a,b)});
  function persist(p) {
    dropExpiredRentals(p,now());
    // Custody retains unique wearable ownership. Check only newly added rows,
    // preserving historical inventory representations and existing duplicates.
    const saved=flea||oasis?getProfile(p.account):null;
    transport?.switching(p,saved);
    normalizeDragonTrial(p);
    if(flea){for(const category of ['caps','transports'])for(const row of p.inventory[category]){const id=fleaItemIdentity(category,row[0]);if(flea.isFleaReserved(p.account,category,id)){const count=profile=>profile.inventory.caps.concat(profile.inventory.transports).filter(item=>fleaItemIdentity(category,item[0])===id).length;if(count(p)>count(saved))throw new ApiError(409,'FLEA_ITEM_RESERVED','同型帽子或交通工具仍在跳蚤市场托管');}}}
    for(const key of ['coins','bankCoins']) if(!Number.isSafeInteger(p[key]) || p[key]<0 || p[key]>MAX_BALANCE)throw new ApiError(400,'BALANCE_LIMIT','余额超出允许范围');
    // An authenticated client can never supply this field. Read the committed
    // value so each transaction gets a monotonic version independent of clocks.
    const row=one("SELECT json_extract(profile,'$.revision') AS revision FROM users WHERE account=?",p.account);
    const current=Number.isSafeInteger(row?.revision)&&row.revision>=0?row.revision:0;
    if(current>=Number.MAX_SAFE_INTEGER)throw new ApiError(409,'REVISION_LIMIT','角色状态版本已达到上限');
    p.revision=current+1;
    // Movement speed is derived from owned equipment and the real license.
    // Do not persist a stale copy when another gameplay module saves a profile.
    delete p.movementSpeed;
    run('UPDATE users SET profile=?,updated_at=? WHERE account=?',JSON.stringify(p),now(),p.account);
    // All trusted location writes, including savePosition and server-managed
    // room handoffs, settle an active NPC's first departure in this transaction.
    // Cosmetic/coordinate writes in the same server and scene keep it active.
    oasis?.onOasisScopeChanged(p,saved);
    scores.depart(p,saved);
    if(saved?.scene==='gamehall'&&(p.scene!=='gamehall'||p.server!==saved.server||p.visitOwner||p.visitTeamId))departDuelBlocks(p.account);
    if(saved?.scene==='farm'&&saved.visitOwner&&saved.visitOwner!==p.account&&
       (p.scene!=='farm'||p.visitOwner!==saved.visitOwner||p.server!==saved.server||p.visitTeamId!=null))
      leaveFarmVisit(p.account);
    if(saved?.scene==='garage'&&(p.scene!=='garage'||p.visitOwner!==p.account||p.server!==saved.server||p.visitTeamId!=null))
      garageNeighbors.garageNeighborLeft(p.account);
    kunta?.onKuntaScopeChanged(p,saved);antguard?.onAntguardScopeChanged(p);gomokuRooms?.onGomokuRoomsScopeChanged(p);rafts?.depart(p,saved);puzzle?.depart(p,saved);return presentTransportProfile(p);
  }
  function mutate(account,fn) { return transaction(()=>{const p=requireProfile(account);const extra=fn(p);persist(p);return {profile:p,...extra};}); }
  function cleanup() { const time=now(); if(time-lastCleanup<60000)return;lastCleanup=time;run('DELETE FROM sessions WHERE expires_at<=?',time);run('DELETE FROM reward_tickets WHERE expires_at<?',time-86400000); }
  function createUser({name,passwordHash}) {
    requireName(name); if(typeof passwordHash!=='string'||!passwordHash.startsWith('scrypt$'))throw new TypeError('passwordHash required');
    return transaction(()=>{for(let tries=0;tries<20;tries++){const account=String(accountNumber());if(!/^[1-9]\d{6}$/.test(account))throw new Error('Account generator returned invalid value');if(one('SELECT account FROM users WHERE account=?',account))continue;const p=defaultProfile(account,name);run('INSERT INTO users VALUES(?,?,?,?,?)',account,passwordHash,JSON.stringify(p),now(),now());return p;}throw new ApiError(503,'ACCOUNT_BUSY','暂时无法分配账号，请稍后再试');});
  }
  function createSession(account) {
    requireProfile(account);cleanup();const token=newToken(),sessionId=hashToken(token),time=now();
    transaction(()=>{run('INSERT INTO sessions VALUES(?,?,?,?)',sessionId,account,time,time+SESSION_AGE_MS);community.prepareHomeWelcome(account,sessionId,time);run('DELETE FROM sessions WHERE account=? AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE account=? ORDER BY created_at DESC,rowid DESC LIMIT 10)',account,account);});
    return {token,sessionId,expiresAt:time+SESSION_AGE_MS};
  }
  function resolveSession(header) {
    const token=readSessionToken(header);if(!token)return null;const row=one('SELECT account,token_hash,expires_at FROM sessions WHERE token_hash=?',hashToken(token));
    if(!row)return null;if(row.expires_at<=now()){run('DELETE FROM sessions WHERE token_hash=?',row.token_hash);return null;}return {account:row.account,sessionId:row.token_hash,profile:getProfile(row.account),expiresAt:row.expires_at};
  }
  // Public presence reads must not delete expired sessions or parse a private
  // profile. Keep legacy resolveSession and its housekeeping behavior unchanged.
  function readSessionValidity(header) {
    const token=readSessionToken(header);if(!token)return null;
    const row=one('SELECT account,token_hash,expires_at FROM sessions WHERE token_hash=?',hashToken(token));
    if(!row||row.expires_at<=now())return null;
    return {account:row.account,sessionId:row.token_hash,expiresAt:row.expires_at};
  }
  function deleteSession(header) { const token=readSessionToken(header);if(token){const sessionId=hashToken(token),row=one('SELECT account FROM sessions WHERE token_hash=?',sessionId);run('DELETE FROM sessions WHERE token_hash=?',sessionId);if(row)for(const fn of revokedListeners){try{fn({account:row.account,sessionId})}catch(error){console.error('Session revocation listener failed:',error.message)}}} }
  function resetPassword(account,passwordHash) {
    if(typeof passwordHash!=='string'||!/^scrypt\$32768\$8\$1\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(passwordHash))throw new TypeError('A validated password hash is required');
    const sessions=transaction(()=>{requireProfile(account);const rows=db.prepare('SELECT token_hash FROM sessions WHERE account=?').all(account);run('UPDATE users SET password_hash=?,updated_at=? WHERE account=?',passwordHash,now(),account);run('DELETE FROM sessions WHERE account=?',account);run('DELETE FROM reward_tickets WHERE account=? AND claimed_at IS NULL',account);return rows;});
    for(const row of sessions)for(const fn of revokedListeners){try{fn({account,sessionId:row.token_hash})}catch(error){console.error('Session revocation listener failed:',error.message)}}
    return {account,revokedSessions:sessions.length};
  }
  function updateProfile(account,patch) {
    if(!patch||typeof patch!=='object'||Array.isArray(patch)||Object.keys(patch).some(key=>!['sound','skin','outfit','name','spirit'].includes(key)))throw new ApiError(400,'FORBIDDEN_PROFILE_FIELD','只能修改昵称、颜色、声音、已拥有的装扮和跟随精灵');
    return mutate(account,p=>{
      if('name' in patch)p.name=requireName(patch.name);
      if('sound' in patch){if(typeof patch.sound!=='boolean')throw new ApiError(400,'INVALID_SOUND','声音设置必须是布尔值');p.sound=patch.sound;}
      if('spirit' in patch){if(patch.spirit!==null&&(typeof patch.spirit!=='string'||!SPIRIT_BY_ID.has(patch.spirit)))throw new ApiError(400,'INVALID_SPIRIT','请选择支持的精灵');const owned=patch.spirit===null?null:p.inventory.spirits.find(item=>item.id===patch.spirit&&item.instanceId===p.spiritInstance&&item.location!=='storage'&&item.location!=='expedition')||p.inventory.spirits.find(item=>item.id===patch.spirit&&item.location!=='storage'&&item.location!=='expedition');if(patch.spirit!==null&&!owned)throw new ApiError(403,'SPIRIT_NOT_OWNED','请先将这只精灵放入随身背包');p.spirit=patch.spirit;p.spiritInstance=owned?.instanceId||null;}
      if('outfit' in patch){const outfit=patch.outfit;if(!outfit||typeof outfit!=='object'||Array.isArray(outfit)||Object.keys(outfit).some(k=>k!=='hat')||typeof outfit.hat!=='string')throw new ApiError(400,'INVALID_OUTFIT','装扮格式无效');
        // Some old inventories stored the two chef hats as numbers. Keep the
        // original rows intact and only recognise them in the hat compartment.
        const legacyChefHat=(outfit.hat==='10318'||outfit.hat==='10319')&&
          p.inventory.caps.some(row=>Array.isArray(row)&&row[0]===Number(outfit.hat));
        // 成就达人、探戈12和感恩帽的旧数字帽号也认。交通工具和普通道具同号不算。
        const ownsWearable=outfit.hat==='default'||(spaceId(outfit.hat)?canEquipHelmet(p,outfit.hat):['10036','10373','10315','10067'].includes(outfit.hat)
          ?p.inventory.caps.some(row=>Array.isArray(row)&&(row[0]===outfit.hat||row[0]===Number(outfit.hat)))
          :[...p.inventory.caps,...p.inventory.transports].some(row=>row[0]===outfit.hat));
        if(!ownsWearable&&
           !legacyChefHat&&!legacyClubScarf(p.inventory.caps,outfit.hat))throw new ApiError(403,'ITEM_NOT_OWNED','你还没有获得这件装扮');
        if(transportRule(outfit.hat,p)&&!hasDrivingLicense(p))throw new ApiError(403,'DRIVING_LICENSE_REQUIRED','你还没有驾照，不能驾驶交通工具。请先到赛车场参加驾照考试。');
        if(isMiddleCar(outfit.hat)&&(!hasMiddleLicense(p)||!vehicleRow(p,outfit.hat)))throw new ApiError(403,'ROAD_LICENSE','请先在赛车场舞台考取中级驾照，再驾驶这辆车。');
        if(transportRule(outfit.hat,p)&&!remainingPower(vehicleRow(p,outfit.hat)))throw new ApiError(409,'CAR_BATTERY_EMPTY','你的小车没电了！请到火焰山的电霸充电机充电。');
        p.outfit={hat:outfit.hat};
        creditHelmet(p);
      }
      if('skin' in patch){if(typeof patch.skin!=='string')throw new ApiError(400,'INVALID_SKIN','请选择支持的角色颜色');if(patch.skin!==p.skin)throw new ApiError(403,'SKIN_REQUIRES_PAYMENT','请到码头变色屋确认颜色与费用');}
    }).profile;
  }
  function savePosition(account,position,link) {
    const allowed=['server','scene','visitOwner','visitTeamId','x','y','direction']; if(!position||Object.keys(position).some(k=>!allowed.includes(k)))throw new ApiError(400,'INVALID_POSITION','场景位置无效');
    return mutate(account,p=>{const before={scene:p.scene,owner:p.visitOwner,server:p.server,x:p.x,y:p.y};if('server'in position){if(!Number.isInteger(position.server)||position.server<1||position.server>120)throw new ApiError(400,'INVALID_SERVER','服务器无效');p.server=position.server;}
      if('scene'in position){if(typeof position.scene!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(position.scene))throw new ApiError(400,'INVALID_SCENE','场景无效');p.scene=position.scene;}
      // Selection after a new login can restore the same guest cabin on
      // another station. Live party/friend redirects must first check out.
      if(before.scene==='divingroom'&&before.server!==p.server&&getLiveActor(account)?.scene==='divingroom')
        throw new ApiError(409,'INN_CHECKOUT','请先从潜水客栈退房。');
      if('visitOwner'in position){if(typeof position.visitOwner!=='string'||(position.visitOwner!==''&&!/^[1-9]\d{6}$/.test(position.visitOwner)))throw new ApiError(400,'INVALID_OWNER','房主无效');p.visitOwner=position.visitOwner;}
      if('visitTeamId'in position){if(position.visitTeamId!==null&&(!Number.isSafeInteger(position.visitTeamId)||position.visitTeamId<=0))throw new ApiError(400,'INVALID_TEAM','驻地无效');p.visitTeamId=position.visitTeamId;}
      if(before.scene==='coffee'&&(p.scene!=='coffee'||before.server!==p.server))cancelPoint24(account);
      if(before.scene==='home'&&(p.scene!=='home'||p.visitOwner!==before.owner||p.server!==before.server))
        run('DELETE FROM yard_brooms WHERE actor=?',account);
      if(p.scene!=='tang'&&p.scene!=='hmos')delete p.visitTeamId;
      for(const key of ['x','y'])if(key in position){if(!Number.isFinite(position[key]))throw new ApiError(400,'INVALID_POSITION','位置无效');p[key]=Math.round(Math.max(key==='x'?-25:-65,Math.min(key==='x'?1000:620,position[key]))*100)/100;}
      if('direction'in position){if(!Number.isInteger(position.direction)||position.direction<0||position.direction>7)throw new ApiError(400,'INVALID_DIRECTION','方向无效');p.direction=position.direction;}
      if('scene'in position){
        frogDeparture(p,before.scene);
        observeSceneEntry(p);
        if(link?.voyage)pandaTrip.landed(p,before,link);
      }
      if('scene'in position)missions.missionHooks.sceneJoined(p,{scene:p.scene,fromScene:before.scene});
      if('x'in position||'y'in position)missions.missionHooks.positionMoved(p,{scene:p.scene,from:{x:before.x,y:before.y},to:{x:p.x,y:p.y}});
    }).profile;
  }
  function chooseStarterSpirit(account,id) {
    const item=STARTER_SPIRITS.find(item=>item.id===id);if(!item)throw new ApiError(400,'INVALID_SPIRIT','请在四只初始精灵中选择一只');
    return mutate(account,p=>{if(p.inventory.spirits.length||one("SELECT 1 FROM spirit_state WHERE account=? AND json_array_length(data,'$.eggs')>0",account)||one('SELECT claim FROM claims WHERE account=? AND claim=?',account,'starter-spirit'))throw new ApiError(409,'STARTER_ALREADY_CHOSEN','你已经选择过初始精灵');
      run('INSERT INTO claims VALUES(?,?,?)',account,'starter-spirit',now());const owned={id:item.id,name:item.name,element:item.element,level:1};p.inventory.spirits.push(owned);p.spirit=item.id;return {spirit:owned};});
  }
  function changeSkin(account,{mode,color}={}) {
    const standard=SKIN_COLORS.find(row=>row.color===color);
    if(!['standard','custom'].includes(mode)||typeof color!=='string'||(mode==='standard'?!standard:!/^#[a-f0-9]{6}$/i.test(color)))throw new ApiError(400,'INVALID_SKIN','请选择支持的颜色');
    const target=mode==='custom'?color.toUpperCase():standard.color,price=mode==='custom'?2000:100;
    return mutate(account,p=>{
      if(skinColorKey(p.skin)===skinColorKey(target))return {appearance:{changed:false,price:0,gemUsed:false}};
      if(p.coins<price)throw new ApiError(409,'INSUFFICIENT_FUNDS','盒币不足');
      const gemIndex=mode==='custom'?p.inventory.gems.findIndex(row=>['12','12027'].includes(String(row[0]))):-1;
      if(mode==='custom'&&gemIndex<0)throw new ApiError(409,'GEM_REQUIRED','自定义颜色需要一颗炫彩石，请先到花生星球挖矿');
      p.coins-=price;if(gemIndex>=0)p.inventory.gems.splice(gemIndex,1);p.skin=target;
      return {appearance:{changed:true,price,gemUsed:gemIndex>=0}};
    });
  }
  function purchase(account,itemId,crystalInput) {
    if(crystalInput!==undefined)return boxCrystals.purchaseBoxCrystalItem(account,{...crystalInput,itemId},{
      resolveItem:(id,time)=>zodiacPrice(CATALOG.find(row=>row.id===id||row.aliases?.includes(id)),zodiacShow(time)),
      grantItem:(p,item,receiptId)=>{
        const rows=p.inventory[item.category],sameItem=new Set([item.id,...(item.aliases||[])]);
        if(rows.some(row=>sameItem.has(String(row[0]))))throw new ApiError(409,'ALREADY_OWNED','你已经拥有这件商品');
        rows.push([item.id,item.name,0,'Infinity']);missions.missionHooks.shopPurchased(p,{itemId:item.id,receiptId});persist(p);
      }
    });
    const item=CATALOG.find(row=>row.id===itemId||row.aliases?.includes(itemId));if(!item)throw new ApiError(404,'ITEM_NOT_FOUND','商品不存在');
    if(item.purchasable===false||(item.currency&&item.currency!=='coins'))throw new ApiError(409,'ITEM_PREVIEW_ONLY','这件商品目前仅能预览');
    const sameItem=new Set([item.id,...(item.aliases||[])]);
    return mutate(account,p=>{const rows=p.inventory[item.category];if(rows.some(row=>sameItem.has(String(row[0]))))throw new ApiError(409,'ALREADY_OWNED','你已经拥有这件商品');if(p.coins<item.price)throw new ApiError(409,'INSUFFICIENT_FUNDS','盒币不足');p.coins-=item.price;rows.push([item.id,item.name,0,'Infinity']);missions.missionHooks.shopPurchased(p,{itemId:item.id,receiptId:randomUUID()});return {item,...transportBonus(p,item)};});
  }
  // A transformation may be used again after changing hats. Reuse the
  // actual inventory row, even for a legacy save, rather than minting a
  // second wearable or keeping a transient client-only costume.
  function transformAtMachine(account,claim){
    const bee=claim==='bee';
    const item=bee?{id:'bee',name:'小蜜蜂帽',aliases:['10112'],category:'caps',price:0}:CATALOG.find(row=>row.id==='zztest');
    return transaction(()=>{
      const p=requireProfile(account);
      if(p.scene!==(bee?'square':'dinosaur'))throw new ApiError(409,'CLAIM_SCENE_REQUIRED',bee?'请到盒子广场使用蜜蜂孵化器。':'请到恐龙岛使用沉睡器。');
      if(!item?.aliases?.length)throw new ApiError(409,'ITEM_NOT_FOUND','变身装扮暂时不可用。');
      const ids=[item.id,...item.aliases];
      if(ids.some(id=>flea.isFleaReserved(account,'caps',id)))throw new ApiError(409,'FLEA_ITEM_RESERVED','帽子仍在跳蚤市场托管。');
      const owned=p.inventory.caps.find(row=>ids.includes(String(row[0])));
      const id=owned?String(owned[0]):item.id;
      if(!owned){
        if(item.price!==0||item.category!=='caps'||item.purchasable===false||(item.currency&&item.currency!=='coins'))
          throw new ApiError(409,'ITEM_NOT_FREE','请先到盒子商城获得这件装扮。');
        if(p.inventory.caps.length>=10000)throw new ApiError(409,'BAG_FULL','背包已满，先整理盒帽吧。');
        p.inventory.caps.push([id,item.name,0,'Infinity']);
      }
      if(!owned||p.outfit?.hat!==id){p.outfit={hat:id};persist(p);}
      return {profile:p,alreadyOwned:!!owned,item:{id,category:'caps',name:item.name,sourceId:item.aliases[0]}};
    });
  }
  function claimGift(account,claim,context) {
    if(claim==='avatar'&&!legacyQuayGifts)return sleep.startSleep(account,context);
    if(claim==='bee'||claim==='avatar')return transformAtMachine(account,claim);
    // Legacy standalone imports may explicitly use the NW gift contract.
    // The game server never offers permanent items via the old HTTP route.
    if(!legacyQuayGifts&&(claim==='shark'||claim==='swim'))throw new ApiError(409,'QUAY_RENTAL_REQUIRED','请到码头选择天数并确认租借。');
    if(!legacyQuayGifts&&claim==='police')throw new ApiError(409,'PROFESSION_HAT_REQUIRED','请在妙手小厨师的职业帽里领取小帮工。');
    // NW core.js getCap grants scene hats for free; only a newly granted
    // shark/swim cap auto-equips. Preserve source IDs in historical rows.
    const gifts={guard:['guard','绿色小卫士'],christmas:['10084','圣诞帽'],baozi:['baozi','包子帽'],police:['10318','警察帽'],swim:['swim','救生圈'],space:['space','太空头盔'],shark:['shark','鲨鱼帽']};if(typeof claim!=='string'||!Object.hasOwn(gifts,claim))throw new ApiError(404,'CLAIM_NOT_FOUND','赠送物品不存在');const gift=gifts[claim];
    const sceneHatSources={guard:'10024',christmas:'10084',swim:'10040',space:'10007',shark:'10033'},sourceId=sceneHatSources[claim],ids=sourceId?[...new Set([gift[0],sourceId])]:claim==='baozi'?['baozi','10180']:[gift[0]];
    return mutate(account,p=>{
      if(claim==='guard'&&p.scene!=='6')throw new ApiError(409,'CLAIM_SCENE_REQUIRED','请到吐哈拉沙漠领取绿色小卫士。');
      if(claim==='christmas'&&p.scene!=='1')throw new ApiError(409,'CLAIM_SCENE_REQUIRED','请到中央车站领取圣诞帽。');
      if(claim==='space'&&p.scene!=='mall')throw new ApiError(409,'CLAIM_SCENE_REQUIRED','请到盒子商城领取太空头盔。');
      if(claim==='shark'&&p.scene!=='matou')throw new ApiError(409,'CLAIM_SCENE_REQUIRED','请到巴拉布城东码头领取鲨鱼帽。');
      if(one('SELECT claim FROM claims WHERE account=? AND claim=?',account,claim))throw new ApiError(409,'ALREADY_CLAIMED','你已经领取过这份礼物');
      // Check both escrow identities before recording the receipt. A native
      // listing must not be bypassed by granting its NW wearable alias.
      if(sourceId&&ids.some(id=>flea.isFleaReserved(account,'caps',id)))throw new ApiError(409,'FLEA_ITEM_RESERVED','同型帽子或交通工具仍在跳蚤市场托管');
      const existing=p.inventory.caps.find(row=>ids.includes(String(row[0])));
      if(!existing&&p.inventory.caps.length>=10000)throw new ApiError(409,'BAG_FULL','背包已满，先整理盒帽吧。');
      run('INSERT INTO claims VALUES(?,?,?)',account,claim,now());
      // A stale outfit pointer in an old import is not a decision to equip
      // the newly claimed helmet. Receiving it must leave it in the bag.
      if(claim==='space'&&!existing&&spaceId(p.outfit?.hat??p.hat)){
        p.outfit={...p.outfit,hat:'default'};
        if(Object.hasOwn(p,'hat'))p.hat='default';
      }
      if(!existing){p.inventory.caps.push([gift[0],gift[1],0,'Infinity']);if(claim==='swim'||claim==='shark')p.outfit={hat:gift[0]};}
      return {item:{id:existing?String(existing[0]):gift[0],name:gift[1],category:'caps',...(claim==='baozi'?{sourceId:'10180'}:sourceId?{sourceId}:{})},...(sourceId?{alreadyOwned:!!existing}:{})};
    });
  }
  const {transfer:interestTransfer,...bankInterest}=createBankInterest({
    db,transaction,requireProfile,persist,now,getLiveActor,isDeploymentDraining,maxBalance:MAX_BALANCE
  });
  function bank(account,action,amount) {
    if(!['deposit','withdraw'].includes(action)||!Number.isSafeInteger(amount)||amount<=0||amount>MAX_BALANCE)throw new ApiError(400,'INVALID_AMOUNT','请输入有效的正整数金额');
    return mutate(account,p=>{const from=action==='deposit'?'coins':'bankCoins',to=action==='deposit'?'bankCoins':'coins';if(p[from]<amount)throw new ApiError(409,'INSUFFICIENT_FUNDS','可用余额不足');interestTransfer(p,action,amount);p[from]-=amount;p[to]+=amount;missions.missionHooks.bankAction(p,{action,amount,receiptId:randomUUID()});}).profile;
  }
  function startReward(account,gameId,context) {
    const native=context?.kitchen===true;
    if(context?.kitchen!==undefined&&(!native||gameId!=='dumplings')){
      throw new ApiError(400,'BUN_MODE','请从包一笼的怀旧厨房开局。');
    }
    if(gameId==='24point')throw new ApiError(403,'SERVER_GAME_REQUIRED','24 点请从咖啡馆牌桌开始。');
    if(gameId==='gomoku')throw new ApiError(403,'SERVER_GAME_REQUIRED','五子棋改由真实棋局自动结算，请重新进入游戏');
    if(typeof gameId!=='string'||!Object.hasOwn(REWARD_RULES,gameId))throw new ApiError(400,'UNSUPPORTED_GAME','这个游戏暂不提供服务器奖励');const rule=REWARD_RULES[gameId];cleanup();
    const ticket=newToken(),time=now(),expiresAt=time+3600000;
    return mutate(account,p=>{const recent=one('SELECT started_at FROM reward_tickets WHERE account=? AND game_id=? ORDER BY started_at DESC LIMIT 1',account,gameId);if(recent&&time-recent.started_at<1000)throw new ApiError(429,'GAME_START_TOO_FAST','请稍后重新开始游戏');
      if(gameId==='digTreasure'&&p.scene!=='snowMount')throw new ApiError(409,'SNOW_SCENE','请从冰淇淋雪山开始挖宝。');
      if(gameId==='assemble_no7')galaxy.assertGalaxyAssemblyStart(p);
      if(rule.entryCost){if(p.coins<rule.entryCost)throw new ApiError(409,'INSUFFICIENT_FUNDS','盒币不足');p.coins-=rule.entryCost;}
      run('DELETE FROM reward_tickets WHERE account=? AND game_id=? AND claimed_at IS NULL',account,gameId);run('INSERT INTO reward_tickets(token_hash,account,game_id,started_at,expires_at) VALUES(?,?,?,?,?)',hashToken(ticket),account,gameId,time,expiresAt);
      markMissionGame(p,gameId,hashToken(ticket));
      markJourneyGame(p,gameId,hashToken(ticket));
      markSagaGame(p,gameId,hashToken(ticket));
      if(gameId==='gotomouth')pandaTrip.begin(p,hashToken(ticket),time,context);
      scores.mark(p,gameId,hashToken(ticket),context,time);
      if(native){
        const seed=randomInt(0x100000000);
        run('INSERT INTO bun_kitchen(ticket_hash,seed) VALUES(?,?)',hashToken(ticket),seed);
        return {ticket,gameId,seed,minDurationMs:rule.minDurationMs,expiresAt};
      }
      return {ticket,gameId,minDurationMs:rule.minDurationMs,expiresAt};});
  }
  function claimReward(account,ticket,score,context) {
    if(typeof ticket!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(ticket)||!Number.isSafeInteger(score)||score<0)throw new ApiError(400,'INVALID_REWARD','游戏成绩格式无效');
    return mutate(account,p=>{const row=one('SELECT * FROM reward_tickets WHERE token_hash=? AND account=?',hashToken(ticket),account),time=now();if(!row)throw new ApiError(404,'TICKET_NOT_FOUND','游戏结算票据不存在');if(row.claimed_at!==null)throw new ApiError(409,'TICKET_USED','这局游戏已经结算');if(row.expires_at<=time)throw new ApiError(409,'TICKET_EXPIRED','游戏结算票据已过期');
      if(row.game_id==='24point')throw new ApiError(403,'SERVER_GAME_REQUIRED','24 点请从咖啡馆牌桌提交算式。');
      if(row.game_id==='gomoku')throw new ApiError(403,'SERVER_GAME_REQUIRED','五子棋改由真实棋局自动结算，请重新进入游戏');
      if(context?.zumaRun!==undefined)validateZumaRun(row.game_id,context.zumaRun);
      const moves=context?.bunMoves;
      if(row.game_id==='dumplings'||moves!==undefined){
        const game=one('SELECT seed FROM bun_kitchen WHERE ticket_hash=?',row.token_hash);
        if(game||moves!==undefined){
          const result=game&&row.game_id==='dumplings'&&replayBuns(game.seed,moves);
          if(!result||result.score!==score){
            throw new ApiError(400,'BUN_REPLAY','接包子的过程和分数对不上。');
          }
          if((time-row.started_at)*BUN_FPS<result.frames*1000){
            throw new ApiError(409,'ROUND_TOO_SHORT','这局还没有到结算时间。');
          }
        }
      }
      return settleReward(p,row,score,time,context);
    });
  }
  function readBunReward(account,ticket){
    if(typeof ticket!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(ticket)){
      throw new ApiError(400,'INVALID_REWARD','请用本次开局单号核对。');
    }
    const row=one(`SELECT score,reward,claimed_at FROM reward_tickets
      JOIN bun_kitchen ON ticket_hash=token_hash
      WHERE token_hash=? AND account=? AND game_id='dumplings'`,hashToken(ticket),account);
    if(!row)throw new ApiError(404,'TICKET_NOT_FOUND','没有找到这局接包子。');
    return row.claimed_at===null?{settled:false}:
      {settled:true,score:row.score,coins:row.reward,profile:getProfile(account)};
  }
  function settleReward(p,row,score,time,context) {
      const account=p.account;
      const rule=REWARD_RULES[row.game_id];if(!rule)throw new ApiError(400,'UNSUPPORTED_GAME','请从当前场景进入游戏，旧挖矿票据已停用');if(time-row.started_at<rule.minDurationMs)throw new ApiError(409,'ROUND_TOO_SHORT','游戏时间过短，暂不能结算');if(score>rule.maxScore||(rule.allowedScores&&!rule.allowedScores.includes(score)))throw new ApiError(400,'SCORE_LIMIT','成绩超出该游戏允许范围');
      let coins=Math.min(rule.maxCoins,Math[rule.rounding](score/rule.scoreDivisor));
      if(row.game_id==='dumplings'&&score<2000)coins=Math.min(coins,rule.maxCoins-1);
      const day=Math.floor(time/86400000)*86400000,earned=one('SELECT COALESCE(SUM(reward),0) AS total FROM reward_tickets WHERE account=? AND claimed_at>=?',account,day).total;
      if(earned+(gomoku?.getGomokuDailyReward(account,time)||0)+coins>5000)throw new ApiError(429,'DAILY_REWARD_LIMIT','今天的游戏奖励已达到上限');
      const assembly=row.game_id==='assemble_no7'&&score>=rule.requiredScore?galaxy.consumeGalaxyParts(p,{ticketHash:row.token_hash,time}):null;
      const items=[];if(rule.grant&&score>=rule.requiredScore){const cap=rule.grant==='no7',category=cap?'caps':'items',id=rule.grant,name=cap?'银河七号':'驾驶证';if(!p.inventory[category].some(item=>cap?['no7','10020'].includes(String(item[0])):item[1]===id)){p.inventory[category].push(cap?[id,name,0,'Infinity']:[name,id]);items.push({category,id,name});}}
      if(row.game_id==='digTreasure'&&p.scene==='snowMount'&&score>=100){
        grantIslandItem(p.inventory.items,'12099');items.push({category:'items',id:'12099',name:'冰西瓜'});
      }
      p.coins+=coins;run('UPDATE reward_tickets SET claimed_at=?,score=?,reward=? WHERE token_hash=? AND claimed_at IS NULL',time,score,coins,row.token_hash);
      settleJourneyGame(p,row,score);
      if(row.game_id==='gotomouth')pandaTrip.arrive(p,row,score,time,context);
      const sagaStage=settleSagaGame(p,row);
      scores.settle(p,row.game_id,row.token_hash,score,time,context);
      const result=missions.missionHooks.gameSettled(p,{gameId:row.game_id,roundId:row.token_hash,score,completed:true});
      return {reward:{coins,items,...(assembly?assembly:{})},...(result.changed?{taskAdvanced:true}:{}),...(sagaStage?{sagaStage}:{})};
  }
  function getSave(account,slot) { if(!SAVE_SLOTS.includes(slot))throw new ApiError(404,'SAVE_NOT_FOUND','存档类型不存在');const row=one('SELECT data,updated_at FROM saves WHERE account=? AND slot=?',account,slot);return {data:row?JSON.parse(row.data):null,updatedAt:row?.updated_at??null}; }
  function setSave(account,slot,data) {
    if(slot==='moodnote')throw new ApiError(409,'MOOD_BREAD_SHARED','心情面包已全服共享，请刷新后通过面包墙发布');
    if(!SAVE_SLOTS.includes(slot))throw new ApiError(404,'SAVE_NOT_FOUND','存档类型不存在');const text=JSON.stringify(data);if(text===undefined||Buffer.byteLength(text)>65536)throw new ApiError(413,'SAVE_TOO_LARGE','存档不能超过 64 KB');
    function inspect(value,depth=0){if(depth>30)throw new ApiError(400,'INVALID_SAVE','存档层级过深');if(value&&typeof value==='object')for(const[key,child]of Object.entries(value)){if(['account','password','passwordHash','session','token','inventory','bankCoins','coins','coin','savings','__proto__','constructor','prototype'].includes(key))throw new ApiError(400,'FORBIDDEN_SAVE_FIELD','存档不能包含账号、钱包或背包数据');inspect(child,depth+1)}}inspect(data);
    const time=now();run('INSERT INTO saves VALUES(?,?,?,?) ON CONFLICT(account,slot) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',account,slot,text,time);return {data,updatedAt:time};
  }
  const {recordSceneStep,sceneStepKey,markMissionGame,...missions}=createMissionStore({db,one,run,transaction,now,requireProfile,persist});
  const newcomer=createNewcomerStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor});
  const music=createMusicStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining});
  const quay=createQuayStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const citizenActivity=createCitizenActivity({db,isDeploymentDraining,usage:(a,t)=>stationUsage(a,t)});
  const {usage:stationUsage,...stationInteractions}=createStationInteractionStore({db,one,run,transaction,now,requireProfile,persist,missionHooks:missions.missionHooks,citizenActivity,
    coinOptions:{getLiveActor,isDeploymentDraining,maxBalance:MAX_BALANCE}});
  const library=createLibraryStore({db,one,run,transaction,now,requireProfile,persist,missionHooks:missions.missionHooks});
  const {homeMarket,...fleaStore}=createFleaStore({db,one,run,transaction,now,requireProfile,persist,missionHooks:missions.missionHooks});
  flea=fleaStore;
  const {talent,...summerStars}=createSummerStars({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist,
    summerTray:p=>summerTray(p),grantSummerEgg:(p,id)=>grantSummerEgg(p,id),
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const {season,...sports}=createSportsStore({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist,
    starterNeeded:profile=>needsStarter(profile),
    grantChampion:(profile,time)=>({eggId:grantSportsEgg(profile).eggId,copyId:grantSportsTheme(profile.account,time)}),
    credit:(...args)=>boxCrystals.creditSports(...args),readWallet:account=>boxCrystals.getBoxCrystals(account).boxCrystals,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const sleep=createIslandSleep({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining,transformAtMachine,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const {harvest:rescueHarvest,canFight:canRescue,tower:rescueTower,lightBattle,...cupid}=createCupid({
    grantSeeds:(...args)=>grantSeedPack(...args),
    db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const {activeTrial,trialPeriods,...trial}=createDreamTrial({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining});
  const {greet:holidayGreeting,...stationTree}=createStationTree({db,now,run,activeTrial,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const stationBasket=createStationBasket({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const envoy=createEnvoy({trialPeriods,shopPurchased:missions.missionHooks.shopPurchased,reserved:(account,id)=>flea.isFleaReserved(account,'caps',id),
    db,now,transaction,requireProfile,persist,getLiveActor,activeTrial,isDeploymentDraining,
    hasKunta:account=>!!one('SELECT 1 FROM kunta_state WHERE account=?',account)});
  const {advanceSprintFive,...sprintFive}=createSprintFive({db,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining});
  const {leaveFarmVisit,iceCreamStock,partyProduce,grantGrowth,buySaleGrowth,grantSeedPack,grantSignInSeeds,grantDreamMaterials,grantSportsTheme,buySaleTheme,farmDeliveryAction:recordDelivery,...life}=createLifeStore({advanceSprintFive,talent,isDeploymentDraining,rescueHarvest,activeTrial,season,getLiveActor,
    grantPrinceEgg:(...args)=>grantPrinceEgg(...args),princeEggStatus:(...args)=>princeEggStatus(...args),homeMarket,db,one,run,transaction,now,requireProfile,persist,missionHooks:missions.missionHooks,purchaseBoxCrystalItem:(...args)=>boxCrystals.purchaseBoxCrystalItem(...args),getBoxCrystals:(...args)=>boxCrystals.getBoxCrystals(...args),resolveVisit:(...args)=>social.resolveVisit(...args)});
  function farmDeliveryAction(account,body,context) {
    return transaction(()=>{
      const sale=recordDelivery(account,body,context),active=sale.missions?.active;
      // Only the fresh delivery that actually finished the last step can auto-claim it.
      if(sale.replayed||active?.id!=='1006'||active.status!=='ready')return sale;
      // Reuse the ordinary claim, including its anti-replay and capacity checks.
      // A full bag must leave the sale settled and the mission ready to collect.
      db.exec('SAVEPOINT delivery_prize');
      try{
        const claim=missions.missionAction(account,{action:'claim',missionId:active.id});
        const fresh=life.getFarmDeliveries(account);
        db.exec('RELEASE delivery_prize');
        return {...sale,...fresh,missions:claim.missions,missionReward:{id:active.id,...claim.reward}};
      }catch(error){
        db.exec('ROLLBACK TO delivery_prize; RELEASE delivery_prize');
        if(!(error instanceof ApiError)||!['PRODUCE_CAPACITY','MISSION_INVENTORY_FULL','CITIZEN_LIMIT','BALANCE_LIMIT','REVISION_LIMIT'].includes(error.code))throw error;
        return {...sale,missionPending:error.message};
      }
    });
  }
  const reports=createPlayerReports({db,one,run,transaction,now,requireProfile});
  const social=createSocialStore({unity:season.unity,db,one,run,transaction,now,requireProfile,persist,getLiveActor,missionHooks:missions.missionHooks,isHomeLocked:life.isHomeLocked});
  installActivityStarts(db);
  const camera=createCameraStore({db,requireProfile,getLiveActor,now,transaction,persist,isDeploymentDraining});
  const knights=createKnightStore({db,requireProfile,getLiveActor,now,transaction,persist});
  const driving=createDrivingStore({db,one,run,transaction,requireProfile,persist,getLiveActor});
  transport=createTransportStore({db,one,run,now,transaction,requireProfile,persist,getLiveActor});
  const magic=createMagicStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining,
    purchaseBoxCrystalItem:(...args)=>boxCrystals.purchaseBoxCrystalItem(...args),
    missionHooks:missions.missionHooks,blocked:social.isSocialBlocked});
  const privateChats=createPrivateChatStore({db,one,run,transaction,now,requireProfile});
  const {deliverRallyLetter,deliverRingLetter,...postal}=createPostalStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,missionHooks:missions.missionHooks});
  const postalRelay=createPostalRelay({db,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const galaxy=createGalaxyPartsStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor});
  const {wetlandTools,summerTray,grantSummerEgg,grantPrinceEgg,princeEggStatus,grantDreamEgg,grantSportsEgg,grantNutrition,needsStarter,...spirits}=createSpiritStore({
    purchaseBoxCrystalItem:(...args)=>boxCrystals.purchaseBoxCrystalItem(...args),
    getBoxCrystals:(...args)=>boxCrystals.getBoxCrystals(...args),
    talent,drawSpiritAura,drawGrowthStar,isDeploymentDraining,activeTrial,season,visits:social,db,one,run,transaction,now,requireProfile,persist,getLiveActor,missionHooks:missions.missionHooks});
  const {cancelPoint24,...point24}=createPoint24Store({db,one,run,transaction,now,requireProfile,getLiveActor,persist,
    markMissionGame,settleReward,cleanup});
  const redRun=createRedRunStore({db,one,run,requireProfile,persist,transaction,now,getLiveActor});
  const marbles=createMarbleStore({db,one,run,requireProfile,persist,transaction,now,getLiveActor});
  const whisper=createWhisperStore({db,one,run,requireProfile,persist,transaction,getLiveActor,now,
    isReserved:(account,id)=>flea.isFleaPropListed(account,id),isHatReserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  puzzle=createPuzzleStore({db,one,run,transaction,now,requireProfile,getLiveActor,getPresence,blocked:social.isSocialBlocked});
  const beeKing=createBeeKingStore({db,one,run,requireProfile,persist,transaction,now,getLiveActor});
  const cherry=createCherryStore({db,one,run,requireProfile,persist,transaction,now,getLiveActor});
  const memory=createMemoryStore({db,one,run,requireProfile,persist,transaction,now,getLiveActor});
  const rally=createRallyStore({db,one,run,requireProfile,persist,transaction,now,getLiveActor,stationAudience});
  const energy=createEnergyStore({db,one,run,requireProfile,persist,transaction,now,getLiveActor});
  const rallyMail=createRallyMailStore({db,one,run,requireProfile,transaction,now,getLiveActor,deliverRallyLetter});
  const gratitude=createGratitudeStore({db,run,requireProfile,transaction,getLiveActor,blocked:social.isSocialBlocked,isDeploymentDraining});
  const {jump:recordJump,scores:recordScores,sweep:recordSweep,duelReady,duelWon,pollen:recordPollen,...boxRecord}=createBoxRecord({db,transaction,persist,requireProfile,now,getLiveActor,isDeploymentDraining});
  const dreamWar=createDreamWar({db,transaction,activeTrial,requireProfile,now,getLiveActor,isDeploymentDraining,blocked:social.isSocialBlocked});
  const {depart:departDuelBlocks,...duelBlocks}=createDuelBlocks({duelReady,duelWon,db,transaction,requireProfile,now,getLiveActor,isDeploymentDraining,blocked:social.isSocialBlocked});
  const aguaJump=createAguaJump({db,transaction,requireProfile,now,getLiveActor,isDeploymentDraining,recordJump});
  const jumpRope=createJumpRope({db,transaction,requireProfile,persist,now,getLiveActor,isDeploymentDraining});
  const fatherGift=createFatherGift({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining});
  const blessings=createBlessingsStore({db,run,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist});
  const gratitudePackets=createGratitudePackets({db,transaction,requireProfile,now,getLiveActor,isDeploymentDraining,persist});
  const starRain=createStarRain({db,transaction,requireProfile,now,getLiveActor,isDeploymentDraining,persist,
    reserved:(a,id)=>flea.isFleaReserved(a,'caps',id)});
  const scoreTopics=createSportsTopics({db,transaction,getSports:sports.getSports,isDeploymentDraining});
  const juniors=createJuniorPress({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const coffeeQuiz=createCoffeeQuiz({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining});
  const coffeeRally=createCoffeeRally({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining});
  const oasisHatQuiz=createOasisHatQuiz({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining});
  const weekends=createWeekends({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining});
  const moonRace=createMoonRace({db,one,run,transaction,requireProfile,getLiveActor,now,isDeploymentDraining});
  const weekendDesk=createWeekendDesk({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,citizenActivity});
  const weekendParty=createWeekendParty({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining});
  const dragonHats=createDragonHats({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining});
  const scienceWeek=createScienceWeek({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining,
    reserved:(a,kind,id)=>flea.isFleaReserved(a,kind,id)});
  const stationBuzz=createStationBuzz({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining});
  const guideDesk=createGuideDesk({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,persist,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const meeting=createJuniorMeeting({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining});
  const teacherTopic=createTeacherTopic({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const homework=createHomeworkTopic({db,transaction,now,requireProfile,getLiveActor,isDeploymentDraining,trialPeriods});
  const recruitment=createTrafficRecruit({db,one,run,transaction,requireProfile,getLiveActor,now,persist,activeTrial,isDeploymentDraining});
  const maskTopic=createMaskTopic({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining});
  const familyTopic=createFamilyTopic({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const {templateAction,inUse}=createTemplates({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,blocked:social.isSocialBlocked,
    assertCanSpeak:(account,ip)=>moderation.assertCanSpeak(account,ip)});
  const tuitui=createTuitui({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,inUse});
  const lemonHats=createLemonHats({db,transaction,requireProfile,now,getLiveActor,isDeploymentDraining,persist,
    reserved:(a,id)=>flea.isFleaReserved(a,'caps',id)});
  const summerSale=createSummerSale({db,transaction,requireProfile,now,getLiveActor,isDeploymentDraining,persist,
    reserved:(a,id)=>flea.isFleaReserved(a,'caps',id)});
  const summer=createSummerStore({db,now,one,run,transaction,herbs:(p,exchange)=>captainHerbs(p,exchange),
    rations:(p,exchange)=>mirrorRations(p,exchange),requireProfile,getLiveActor,isDeploymentDraining,persist,
    inBattle:account=>worldBattles?.isWorldBattleBusy(account)});
  const mariana=createMarianaStore({db,one,run,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist});
  const reporters=createReportersStore({db,one,run,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist});
  const waterMirror=createWaterMirrorStore({db,run,transaction,requireProfile,getLiveActor,isDeploymentDraining});
  const lightyear=createLightyearStore({db,run,transaction,requireProfile,getLiveActor,isDeploymentDraining});
  const phantom=createPhantomStore({db,run,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining,
    reserved:(a,id)=>flea.isFleaReserved(a,'caps',id)});
  const auction=createAuctionStore({db,one,run,transaction,requireProfile,persist,getLiveActor,now,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id),
    blocked:social.isSocialBlocked,isDeploymentDraining});
  const tigerCat=createTigerCatStore({db,one,run,requireProfile,transaction,now,getLiveActor});
  const kungFu=createKungFuStore({db,one,run,requireProfile,transaction,now,getLiveActor});
  const ironPalm=createIronPalm({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining});
  const kuntaClub=createKuntaClubStore({db,one,run,requireProfile,persist,transaction,getLiveActor,now,isDeploymentDraining,
    getGuard:account=>kunta.getPublicKunta(account),isListed:(account,id)=>flea.isFleaPropListed(account,id),
    hatReserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const {springGreeting,springSummary,footballPair,...hatSkills}=createHatSkillStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,blocked:social.isSocialBlocked});
  const {hammerVitality,...professions}=createProfessionStore({db,one,run,transaction,now,requireProfile,persist,citizenActivity,getLiveActor,
    purchaseBoxCrystalItem:(...args)=>boxCrystals.purchaseBoxCrystalItem(...args),
    isItemReserved:(account,id)=>flea.isFleaReserved(account,'caps',id),
    hasLegacyGift:account=>!!one("SELECT 1 FROM claims WHERE account=? AND claim='police'",account)});
  const {dropMapPiece,beanKey,...dreamMap}=createDreamMap({db,now,transaction,requireProfile,persist,getLiveActor,isDeploymentDraining,
    readWallet:account=>boxCrystals.getBoxCrystals(account).boxCrystals,
    purchaseBoxCrystalItem:(...args)=>boxCrystals.purchaseBoxCrystalItem(...args)});
  let garagePk,garageWorkshop;
  const {grantGarageGift,...garage}=createGarageStore({talent,drawGarageGun,dropMapPiece,season,iceCreamStock,blocked:social.isSocialBlocked,isDeploymentDraining,
    readWallet:account=>boxCrystals.getBoxCrystals(account).boxCrystals,
    pay:(...args)=>boxCrystals.purchaseBoxCrystalItem(...args),
    reserved:(a,id)=>flea.isFleaReserved(a,'caps',id),db,one,run,transaction,now,requireProfile,persist,getLiveActor,recordSceneStep,sceneStepKey,resolveVisit:social.resolveVisit,partRuns:account=>garagePk?.partRuns(account)??[],friendCharmCase:account=>garagePk?.friendCharmCase(account),countGarageRaces:account=>garagePk?.completedFriendRaces(account)??0,isGaragePkBusy:(account,exceptPkId)=>garagePk?.isGaragePkBusy(account,exceptPkId)||false,isGarageWorkshopBusy:(account,allowShared)=>garageWorkshop?.isGarageWorkshopBusy(account,allowShared)||false,newCarClock:account=>garageWorkshop?.newCarClock(account),friendResearch:(...args)=>garageWorkshop?.friendResearch(...args),pairResearch:(...args)=>garageWorkshop?.pairResearch(...args)});
  const {dreamCapsuleIncome,...dream}=createDreamStore({advanceSprintFive,activeTrial,grantDreamMaterials,drawDreamFlight,diamonds:season.diamonds,getLiveActor,grantDreamEgg,grantSignInSeeds,grantGarageGift,db,one,run,transaction,now,requireProfile,
    persist,missionHooks:missions.missionHooks,resolveVisit:social.resolveVisit,isItemReserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  garageWorkshop=createGarageWorkshopStore({db,one,run,transaction,now,isDeploymentDraining,requireProfile,persist,garage:garage.garageWorkshopBridge,missionHooks:missions.missionHooks,
    readWallet:account=>boxCrystals.getBoxCrystals(account).boxCrystals,
    pay:(...args)=>boxCrystals.purchaseBoxCrystalItem(...args),
    happy:season.happy,getLiveActor,resolveVisit:social.resolveVisit,isFriend:(a,b)=>social.friendAccounts(a).some(row=>row.account===b)&&!social.isSocialBlocked(a,b)});
  garagePk=createGaragePkStore({talent,garage:garage.garagePkBridge,db,one,run,transaction,now,requireProfile,persist,getPresence,getGarageCarSnapshot:garage.getGarageCarSnapshot,requireGaragePkIdle:(account,...args)=>{if(worldBattles?.isWorldBattleBusy(account)||teamCombat?.isTeamCombatBusy(account))throw new ApiError(409,'GARAGE_PK_COMBAT_BUSY','请先结束当前战斗');return garage.requireGaragePkIdle(account,...args);},
    isAccountAllowed:account=>!!one('SELECT account FROM users WHERE account=?',account),
    areFriends:(a,b)=>{const [low,high]=[a,b].sort();return a!==b&&!!one('SELECT 1 FROM friendships WHERE account_low=? AND account_high=?',low,high)&&!one('SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)',a,b,b,a);},
    onCarPk:missions.missionHooks.carPk,onCommitted:onGaragePkCommitted});
  oasis=createOasisStore({sagaRound:(...args)=>sagaRound(...args),db,one,run,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining});
  const {otterHooks,...otterStory}=createOtterStory({db,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining});
  const {grantHerb,captainHerbs,mirrorRations,...kitchen}=createKitchenStore({otterHooks,db,one,run,transaction,now,requireProfile,persist,getLiveActor,
    isDeploymentDraining,markMissionGame,missionHooks:missions.missionHooks});
  const echoes=createEchoStore({db,one,run,transaction,now,requireProfile,getLiveActor});
  rafts=createRaftStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,blocked:social.isSocialBlocked,isDeploymentDraining});
  const island=createIslandStore({otterHooks,antMall:{wallet:()=>boxCrystals,activeTrial,isDeploymentDraining,buyMagic:magic.buyMagic,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id),shopPurchased:missions.missionHooks.shopPurchased},sagaRound:(...args)=>sagaRound(...args),db,one,run,transaction,now,requireProfile,persist,getLiveActor});
  const growth=createGrowthStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining});
  const schoolStories=createSchoolStories({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining});
  const {onClaw,followRabbit,...beanStory}=createBeanStory({db,transaction,requireProfile,getLiveActor,beanKey,isDeploymentDraining});
  const arcade=createArcade({db,onClaw,followRabbit,one,run,transaction,now,requireProfile,persist,getLiveActor});
  const ball=createCrystalBall({db,one,run,transaction,requireProfile,persist,getLiveActor});
  const pearls=createPearlStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor});
  const mining=createMiningStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor});
  const teams=createTeamStore({db,one,run,transaction,now,requireProfile,persist,getPresence,getLiveActor,getBattleRecord:id=>teamCombat?.teamBattleRecord(id)});
  const community=createCommunityStore({db,one,run,transaction,now,requireProfile,persist,resolveVisit:social.resolveVisit,countGarageRaces:account=>garagePk?.completedFriendRaces(account)??0,friendCharmCase:account=>garagePk?.friendCharmCase(account),getPublicKunta:account=>kunta?.getPublicKunta(account)??null});
  const {observeSceneEntry,sceneGiftProgress,...sceneGifts}=createSceneGiftStore({
    db,one,run,transaction,now,requireProfile,persist,grantSignInSeeds,grantGarageGift,getLiveActor,activeTrial});
  const onlineGifts=createOnlineGiftStore({db,one,run,transaction,now,requireProfile,persist,grantSignInSeeds,getLiveActor,grantGrowth,grantNutrition,isDeploymentDraining,sceneGiftProgress});
  const divingInn=createDivingInn({db,one,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining,
    observe:onlineGifts.recordOnlinePresence});
  const stationSweet=createStationSweet({db,now,transaction,requireProfile,getLiveActor,persist,activeTrial,isDeploymentDraining});
  const eastSeeds=createEastSeeds({db,now,transaction,requireProfile,getLiveActor,grantSeedPack,isDeploymentDraining});
  const magicBeans=createMagicBeans({db,one,run,now,transaction,requireProfile,persist,getLiveActor,grantSeedPack,isDeploymentDraining});
  const yinweiMissions=createYinweiMissionStore({db,one,run,transaction,now,requireProfile,setSave,
    isKuntaBusy:account=>{if(kunta?.isKuntaBusy(account)||worldBattles?.isWorldBattleBusy(account)||teamCombat?.isTeamCombatBusy(account))return true;const locked=one('SELECT d.data,d.status FROM yinwei_duel_locks l JOIN yinwei_duels d ON d.id=l.duel_id WHERE l.account=?',account);if(!locked)return false;const data=JSON.parse(locked.data);return data.rulesVersion===2&&['pending','active'].includes(locked.status)&&data.expiresAt>now();},
    hasKunta:account=>!!one('SELECT 1 FROM kunta_state WHERE account=?',account),
    onChapterCompleted:(account,receiptId)=>kunta.recordKuntaChapterCompletion(account,receiptId)});
  const boxCrystals=createBoxCrystalStore({db,one,run,transaction,now,requireProfile,persist});
  const castle=createGiftCastle({db,now,transaction,requireProfile,getLiveActor,persist,activeTrial,isDeploymentDraining,
    readWallet:account=>boxCrystals.getBoxCrystals(account).boxCrystals,pay:boxCrystals.purchaseBoxCrystalItem});
  const sunRitual=createSunRitual({db,one,run,now,transaction,requireProfile,persist,getLiveActor,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id),
    readWallet:account=>boxCrystals.getBoxCrystals(account).boxCrystals,
    pay:boxCrystals.purchaseBoxCrystalItem,grantPrinceEgg,princeEggStatus,isDeploymentDraining});
  const {recordRingTitle,grantPartyRelic,grantCutePencils,grantWinterPrize,winterSnow,creditOathExperience,markJourneyGame,settleJourneyGame,markSagaGame,settleSagaGame,sagaRound,sagaDuel,buySaleCard,...kuntaModule}=createKuntaStore({drawCastle,dreamCapsuleIncome,talent,dragonField:createDragonField({db,one,run}),
    reservedHat:(account,id)=>flea.isFleaReserved(account,'caps',id),canRescue,rescueTower,lightBattle,activeTrial,trialPeriods,unity:season.unity,wings:season.wings,db,one,run,transaction,isDeploymentDraining,now,requireProfile,getLiveActor,recordSceneStep,
    bountyFriend:(a,b)=>a!==b&&!!one('SELECT 1 FROM friendships WHERE account_low=? AND account_high=?',...[a,b].sort())&&!social.isSocialBlocked(a,b),
    onLevelEarned:(account,from,to)=>issueOathGifts(account,from,to),
    persist,
    purchaseBoxCrystalItem:boxCrystals.purchaseBoxCrystalItem,
    spendBoxCrystals:boxCrystals.spendBoxCrystals,getBoxCrystals:boxCrystals.getBoxCrystals,
    getTowerMissionScope:yinweiMissions.getYinweiTowerMissionScope,onTowerCompleted:yinweiMissions.recordYinweiTowerVictory,
    isOtherCombatBusy:account=>{
    if(worldBattles?.isWorldBattleBusy(account)||teamCombat?.isTeamCombatBusy(account))return true;
    const locked=one('SELECT d.data,d.status FROM yinwei_duel_locks l JOIN yinwei_duels d ON d.id=l.duel_id WHERE l.account=?',account);
    if(locked&&['pending','active'].includes(locked.status)&&JSON.parse(locked.data).expiresAt>now())return true;
    return yinweiMissions.isYinweiMissionBusy(account);
  }});
  kunta=kuntaModule;
  const {recordSealHit,...demonSeal}=createDemonSeal({db,transaction,requireProfile,getLiveActor,persist,now,isDeploymentDraining});
  const caterpillar=createCaterpillar({db,transaction,requireProfile,getLiveActor,persist,now,isDeploymentDraining});
  const colourStory=createColourStory({db,transaction,requireProfile,getLiveActor,persist,now,isDeploymentDraining});
  const magicBottle=createMagicBottle({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining});
  const festival=createFestivalStore({blocked:social.isSocialBlocked,db,one,run,transaction,now,requireProfile,persist,getLiveActor,activeTrial,springSummary,isDeploymentDraining,
    isItemReserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const envoySale=createEnvoySale({one,transaction,now,getLiveActor,persist,activeTrial,isDeploymentDraining,
    buySaleCard,buySaleGrowth,buySaleTheme,missionHooks:missions.missionHooks,boxCrystals,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const yinweiDuels=createYinweiDuelsStore({db,one,run,transaction,now,requireProfile,getPresence,
    dropMapPiece,onEndurance:season.happy.endurance,onKuntaDuelCompleted:sagaDuel,getKuntaCombatSnapshot:kunta.getKuntaCombatSnapshot,isKuntaBusy:account=>kunta.isKuntaBusy(account)||worldBattles?.isWorldBattleBusy(account)||teamCombat?.isTeamCombatBusy(account),
    isMissionBusy:yinweiMissions.isYinweiMissionBusy,
    isAccountAllowed:account=>!!one('SELECT account FROM users WHERE account=?',account),
    areFriends:(a,b)=>{const [low,high]=[a,b].sort();return a!==b&&!!one('SELECT 1 FROM friendships WHERE account_low=? AND account_high=?',low,high)&&!one('SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)',a,b,b,a);},
    onFriendChallenge:(account,event)=>yinweiMissions.recordYinweiFriendChallenge(account,event)});
  Object.assign(yinweiMissions,yinweiDuels);
  const spiritLearning=createSpiritLearningStore({db,one,run,transaction,now,requireProfile,persist});
  const timedEvents=createTimedEventStore({db,one,run,transaction,now,requireProfile,persist});
  const {issueOathGifts,...oaths}=createOathStore({db,one,run,transaction,now,requireProfile,persist,missionHooks:missions.missionHooks,
    getPublicKunta:kunta.getPublicKunta,grantXp:creditOathExperience});
  const parties=createPartyStore({db,one,run,transaction,now,requireProfile,getLiveActor,resolveVisit:social.resolveVisit});
  const theater=createTheaterStore({otterHooks,db,one,run,transaction,now,requireProfile,persist,missionHooks:missions.missionHooks,resolveVisit:social.resolveVisit,projectFollowingSpirit:(viewer,actor)=>viewer!==actor.account&&one('SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)',viewer,actor.account,actor.account,viewer)?null:followingSpirit(actor)});
  const creativeCup=createCreativeCup({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const {markPandaAnswer,pandaTrip,pandaHunt,...pandaEggs}=createPandaEggs({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining});
  const knowledge=createKnowledgeStore({onAnswer:markPandaAnswer,db,one,run,transaction,now,requireProfile,persist,blocked:social.isSocialBlocked});
  const knowledgeBoard=createKnowledgeBoard({db,requireProfile,getLiveActor});
  const birth=createBirthStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const craft=createCraftStore({db,one,run,transaction,now,requireProfile,persist,boxCrystals,missionHooks:missions.missionHooks,isItemReserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  gomoku=createGomokuStore({db,one,run,transaction,now,requireProfile,award(account,{gameId,coins,score}){
    return mutate(account,p=>{
      const time=now(),day=Math.floor(time/86400000)*86400000;
      const tickets=Number(one('SELECT COALESCE(SUM(reward),0) AS total FROM reward_tickets WHERE account=? AND claimed_at>=?',account,day).total);
      if(tickets+gomoku.getGomokuDailyReward(account,time)+coins>5000)throw new ApiError(429,'DAILY_REWARD_LIMIT','今天的游戏奖励已达到上限');
      if(p.coins+coins>MAX_BALANCE)throw new ApiError(400,'BALANCE_LIMIT','余额超出允许范围');
      p.coins+=coins;missions.missionHooks.gameSettled(p,{gameId:'gomoku',roundId:gameId,score,completed:true});
      return {reward:{coins,items:[]}};
    });
  }});
  gomokuRooms=createGomokuRoomsStore({db,one,run,transaction,now,requireProfile});
  const {recordYardStory,...yardStories}=createYardStories({db,transaction,now,requireProfile,persist,getLiveActor,captainHerbs,isDeploymentDraining});
  const yard=createYardStore({db,recordPollen,recordSweep,recordYardStory,activeTrial,holidayGreeting,springGreeting,footballPair,isDeploymentDraining,one,run,transaction,now,requireProfile,persist,getLiveActor,grantHerb,resolveVisit:social.resolveVisit});
  const honeyStory=createHoneyStory({db,transaction,requireProfile,getLiveActor,persist,getYard:yard.getYard,isDeploymentDraining});
  const dreamMonster=createDreamMonster({db,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining});
  const homeTree=createHomeTreeStore({db,one,run,requireProfile,persist,transaction,now,getLiveActor,reserved:account=>flea.isFleaReserved(account,'caps','10105')});
  const {ownerPage,...homeNotes}=createHomeNotes({db,one,run,now,transaction,requireProfile,getLiveActor,resolveVisit:social.resolveVisit});
  const roomFair=createRoomFair({db,run,requireProfile,getLiveActor,transaction,now,blocked:social.isSocialBlocked,isDeploymentDraining,
    persist,grantCutePencils,reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const homeVisitors=createHomeVisitorsStore({db,transaction,requireProfile,ownerPage,now});
  const alchemy=createAlchemyStore({db,one,run,transaction,now,requireProfile,persist});
  const flags=createRedFlagStore({db,run,transaction,requireProfile,getLiveActor,isDeploymentDraining,persist});
  const winterEggs=createWinterEggs({db,run,requireProfile,getLiveActor,transaction,now,isDeploymentDraining,
    persist,hammerVitality,grantSignInSeeds,grantWinterPrize,winterSnow});
  const ghostParty=createGhostPartyStore({db,one,run,transaction,now,requireProfile,getLiveActor,persist,isDeploymentDraining,partyProduce,grantPartyRelic,grantSeedPack});
  const sprint=createSprintStore({db,transaction,now,requireProfile,getLiveActor,getPresence,persist,isDeploymentDraining});
  const dragonTopic=createDragonTopic({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,
    assertCanSpeak:(account,ip)=>moderation.assertCanSpeak(account,ip)});
  const scores=createScoreboardStore({db,requireProfile,getLiveActor,flags,sprint,dragon:dragonTopic.hooks,recordScores});
  antguard=createAntguardStore({db,one,run,transaction,now,requireProfile,persist,scores});
  const bhcatch=createBhcatchStore({db,one,run,transaction,now,requireProfile,persist,getPresence,isAccountAllowed:account=>!!one('SELECT account FROM users WHERE account=?',account)});
  function combatBusyOutside(account,except){
    if(kunta.isKuntaBusy(account)||yinweiMissions.isYinweiMissionBusy(account)||garagePk.isGaragePkBusy(account))return true;
    if(except!=='world'&&worldBattles?.isWorldBattleBusy(account)||except!=='team'&&teamCombat?.isTeamCombatBusy(account))return true;
    const locked=one('SELECT d.data,d.status FROM yinwei_duel_locks l JOIN yinwei_duels d ON d.id=l.duel_id WHERE l.account=?',account);
    return !!(locked&&['pending','active'].includes(locked.status)&&JSON.parse(locked.data).expiresAt>now());
  }
  worldBattles=createWorldBattleStore({sagaRound,pandaHunt,recordSealHit,getLiveActor,canEnterTeamDen:teams.canEnterTeamDen,db,one,run,transaction,now,requireProfile,persist,getPresence,isAccountAllowed:account=>!!one('SELECT account FROM users WHERE account=?',account),isOtherCombatBusy:account=>combatBusyOutside(account,'world'),isDeploymentDraining});
  teamCombat=createTeamCombatStore({db,one,run,transaction,now,requireProfile,persist,
    readWallet:account=>boxCrystals.getBoxCrystals(account).boxCrystals,pay:boxCrystals.purchaseBoxCrystalItem,
    getKuntaCombatSnapshot:kunta.getKuntaCombatSnapshot,getLiveActor,getTeamGrowth:teams.getTeamGrowth,getTeamRank:teams.getTeamRank,isCombatBusy:account=>combatBusyOutside(account,'team')});
  let moodBread;try{moodBread=createMoodBreadStore({db,one,run,transaction,now,requireProfile});}catch(error){if(db.isOpen)db.close();throw error;}
  const jurassic=createJurassic({db,transaction,now,requireProfile,getLiveActor,isDeploymentDraining});
  const dragonContest=createDragonContest({db,transaction,now,requireProfile,getLiveActor,isDeploymentDraining,persist,boxCrystals,
    project:kunta.getPublicKunta,isBusy:account=>combatBusyOutside(account,'dragon')});
  const {ringAwards,...ring}=createRingStore({db,transaction,now,requireProfile,getLiveActor,isDeploymentDraining,
    project:kunta.getPublicKunta,isBusy:account=>combatBusyOutside(account,'ring'),
    blocked:social.isSocialBlocked,deliverRingLetter,recordRingTitle,persist,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  const {markRulesRead,...medals}=createMedalsStore({db,one,run,requireProfile,persist,transaction,now,getLiveActor,ringAwards,activeTrial});
  const dart=createDartStore({db,one,run,requireProfile,transaction,now,getLiveActor});
  const retract=createModerationContent({db,now,getProfile,persist,retractTeamChat:job=>teams.retractTeamChat(job),retractMoodBread:job=>moodBread.retractMoodBread(job)});
  const moderation=createModerationStore({db,now,getProfile,persist,transaction,onViolation:(result,job)=>retract(job),isHistoricalContent:job=>moodBread.isHistoricalMoodBread(job)});
  const feedback=createFeedbackStore({db,one,run,transaction,now,requireProfile,getLiveActor,assertCanSpeak:moderation.assertCanSpeak});
  const summerDesign=createSummerDesign({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,
    assertCanSpeak:moderation.assertCanSpeak});
  const juniorJune=createJuniorJune({db,transaction,requireProfile,now,getLiveActor,isDeploymentDraining,
    assertCanSpeak:moderation.assertCanSpeak});
  const studio=createStudioStore({db,one,run,transaction,now,isDeploymentDraining,requireProfile,persist,getLiveActor,
    recordSceneStep,assertCanSpeak:moderation.assertCanSpeak,reserved:(a,id)=>flea.isFleaReserved(a,'caps',id)});
  const autumnTopics=createAutumnTopics({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining,
    reserved:(account,id)=>flea.isFleaReserved(account,'caps',id)});
  // Same authority as the other scene tasks: a live player in the saved
  // room and an event derived solely by the server. No draw-guess coin grants.
  function recordDrawGuessRound({roundId,startedAt,server,players}){
    return transaction(()=>{
      const advanced=[];
      for(const {account,sessionId} of players){
        const live=sessionId&&getLiveActor(account,{sessionId});
        if(!live||live.scene!=='coffee2'||live.server!==server)continue;
        const p=getProfile(account);
        if(p?.server!==server||p.scene!=='coffee2')continue;
        if(recordSceneStep(p,'drawRound',roundId,startedAt)){
          persist(p);advanced.push(account);
        }
      }
      return advanced;
    });
  }
  const topic=createTopicStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,recordSceneStep});
  const treasure=createSpiritTreasureStore({wetlandTools,diamonds:season.diamonds,db,one,run,transaction,now,getLiveActor,requireProfile,persist,spirits,sceneStepKey,recordSceneStep});
  const readers=createReaderStore({db,now,markRulesRead,requireProfile,persist,getLiveActor,recordSceneStep,transaction});
  // Import the preserved legacy saves only after their durable moderation
  // outbox exists, synchronously before the store can reach a worker/server.
  try{moodBread.importLegacyMoodBread(input=>moderation.enqueueModeration(input));}catch(error){if(db.isOpen)db.close();throw error;}
  function submitModeratedText({account,ip,write,describe}) {
    moderation.assertCanSpeak(account,ip);
    return transaction(()=>{const result=write();for(const entry of describe(result)){const queued=moderation.enqueueModeration({account,ip,...entry});if(queued.profiles?.some(p=>p.account===account)&&result.profile)result.profile=getProfile(account);}return result;});
  }
  function createModeratedUser({name,passwordHash,ip}) {
    moderation.assertIpAllowed(ip);
    return transaction(()=>{const p=createUser({name,passwordHash});moderation.enqueueModeration({account:p.account,ip,channel:'nickname',text:p.name,eventId:'nickname:register:'+p.account,context:{}});return p;});
  }
  const tales=createTales({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining,moderation});
  const hotPosts=createHotPosts({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,moderation});
  const dedications=createDedications({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,moderation});
  const spiritTopic=createSpiritTopic({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining,
    assertCanSpeak:moderation.assertCanSpeak});
  const skillTopic=createSkillTopic({db,transaction,requireProfile,persist,getLiveActor,now,isDeploymentDraining,
    assertCanSpeak:moderation.assertCanSpeak});
  const themeDesk=createThemes({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,
    beforeRetire:(...args)=>keepThemeWages(...args),
    assertCanSpeak:moderation.assertCanSpeak});
  const topicStream=createThemeStream({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,
    assertCanSpeak:moderation.assertCanSpeak});
  const {themePayAction,keepThemeWages}=createThemePay({db,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,persist});
  const charts=createThemeBoards({db,transaction,requireProfile,getLiveActor,now});
  const themeHonors=createThemeHonors({db,transaction,requireProfile,getLiveActor,now});
  const doodles=createDoodleGallery({db,transaction,requireProfile,getLiveActor,isDeploymentDraining});
  const artistTalk=createArtistTalk({db,persist,transaction,requireProfile,getLiveActor,now,isDeploymentDraining,
    assertCanSpeak:moderation.assertCanSpeak});
  return {readSessionValidity,...bankInterest,...newcomer,...kitchen,...ghostParty,...magic,...camera,...knights,...quay,...music,...gomoku,...gomokuRooms,...echoes,getPuzzle:puzzle.getPuzzle,puzzleAction:puzzle.puzzleAction,getRafts:rafts.getRafts,raftAction:rafts.raftAction,getRaftDuel:rafts.getRaftDuel,raftDuelAction:rafts.raftDuelAction,...moodBread,...tuitui,templateAction,...scoreTopics,...coffeeQuiz,...coffeeRally,...oasisHatQuiz,...weekends,...moonRace,...weekendDesk,...weekendParty,...stationBuzz,...scienceWeek,...dragonHats,...guideDesk,...themeDesk,...topicStream,themePayAction,...charts,...themeHonors,...doodles,...artistTalk,...meeting,...juniors,...juniorJune,...teacherTopic,...homework,...recruitment,...maskTopic,...tales,...hotPosts,...dedications,...spiritTopic,...skillTopic,...familyTopic,...autumnTopics,...moderation,submitModeratedText,createModeratedUser,...life,farmDeliveryAction,...stationInteractions,...library,...studio,...summerDesign,...readers,...topic,recordDrawGuessRound,...postal,...postalRelay,...social,...reports,...feedback,...driving,getCharge:transport.getCharge,chargeAction:transport.chargeAction,recordDrive:transport.recordDrive,...privateChats,...missions,...spirits,...treasure,...professions,...hatSkills,...point24,...redRun,...marbles,...whisper,...beeKing,...cherry,...medals,...memory,...rally,...energy,...rallyMail,...ring,...jurassic,...dragonContest,...auction,getRedFlag:flags.getRedFlag,redFlagAction:flags.redFlagAction,...jumpRope,...aguaJump,...boxRecord,...dreamWar,...duelBlocks,...fatherGift,...blessings,...mariana,...summer,...summerSale,...starRain,...gratitudePackets,...lemonHats,...summerStars,...sports,...sunRitual,...dreamMap,...schoolStories,...beanStory,...trial,...pandaEggs,...winterEggs,...stationTree,...stationBasket,...castle,...cupid,sleepAction:sleep.sleepAction,...envoy,...envoySale,...magicBottle,...colourStory,...caterpillar,...demonSeal,...honeyStory,...otterStory,...dreamMonster,...yardStories,...reporters,getSprint:sprint.getSprint,sprintAction:sprint.sprintAction,...sprint.awards,...sprintFive,...waterMirror,...lightyear,...gratitude,...phantom,...dart,...homeTree,...tigerCat,...kungFu,...ironPalm,...kuntaClub,...festival,...dream,...yard,...garage,...garageNeighbors,...garagePk,...garageWorkshop,...flea,...mining,...island,...growth,...ball,...arcade,...pearls,getOasis:oasis.getOasis,oasisAction:oasis.oasisAction,getOasisFinds:oasis.getOasisFinds,oasisFindAction:oasis.oasisFindAction,...teams,...community,...creativeCup,...theater,...knowledge,...knowledgeBoard,...birth,...craft,...homeVisitors,...roomFair,...homeNotes,...oaths,...parties,...onlineGifts,...divingInn,...stationSweet,...eastSeeds,...magicBeans,...sceneGifts,...timedEvents,...spiritLearning,...yinweiMissions,...kunta,...alchemy,...antguard,...bhcatch,...worldBattles,...teamCombat,getBoxCrystals:boxCrystals.getBoxCrystals,exchangeBoxCrystals:boxCrystals.exchangeBoxCrystals,galaxyCatalog:galaxy.galaxyCatalog,getGalaxyParts:galaxy.getGalaxyParts,pickGalaxyPart:galaxy.pickGalaxyPart,createUser,findAuth:account=>one('SELECT account,password_hash FROM users WHERE account=?',account)||null,createSession,resolveSession,getSession:req=>resolveSession(req?.headers?.cookie||''),deleteSession,resetPassword,subscribeSessionRevoked(fn){revokedListeners.add(fn);return()=>revokedListeners.delete(fn)},getProfile,updateProfile,chooseStarterSpirit,changeSkin,savePosition,purchase,claimGift,bank,startReward,claimReward,readBunReward,getScoreboard:scores.get,getDragonTopic:dragonTopic.getDragonTopic,dragonTopicAction:dragonTopic.dragonTopicAction,getSave,setSave,close:()=>{revokedListeners.clear();if(db.isOpen){onlineGifts.closeOnlinePresence();teams.closeTeamOnlinePresence?.();db.close();}}};
}
