import {publicMedals,publicHonorWall} from './medals-store.mjs';
import {ApiError,requireAccount} from './auth.mjs';
import {publicOutfit} from './transport-rules.mjs';
import {playAge} from './growth-store.mjs';
import {homeGrowth} from './home-growth.mjs';
import {citizenState,CITIZEN_LEVEL_XP} from './mission-catalog.mjs';
import {chooseBackpackTitle,ownedAthleteTitle,ownedOathTitle,visibleTitle} from './backpack-title.mjs';
import {LIFE_RULES} from './life-catalog.mjs';
import {backpackStock} from './backpack-stock.mjs';
import {recoverWrenches} from './garage-wrenches.mjs';
import {ALL_CHARMS,charmCollection} from './garage-charms.mjs';
import {transportOffer} from './garage-transports.mjs';
import {classicCar} from './garage-models.mjs';
import {GARAGE_STARTER,GARAGE_SPRAY_PAINTS,ICE_CREAM_CARS,GARAGE_RULES,garageBuildingLevel} from './garage-catalog.mjs';
import {PROFESSIONS,PROFESSION_COURSES} from './profession-catalog.mjs';
import {SPIRIT_BY_ID,spiritForm,followedInstance} from './spirit-catalog.mjs';
import {readPublicYinweiAppearance} from './yinwei-public-appearance.mjs';

const publicInt=(value,min=0)=>Number.isSafeInteger(value)&&value>=min?value:null;
const publicNumber=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
const publicText=(value,max=120)=>typeof value==='string'&&value.trim()&&value.length<=max&&!/[\x00-\x1f\x7f]/.test(value)?value:null;
// Public reads must not migrate an old species-only starter, derive growth
// from the species, or pick a different duplicate. Only the exact currently
// followed, carried instance is visible, and no private row objects escape.
export function followingSpirit(profile) {
  const row=followedInstance(profile);if(!row)return null;
  const {instanceId}=row,source=SPIRIT_BY_ID.get(row.id);
  const stats=row.stats&&typeof row.stats==='object'&&!Array.isArray(row.stats)?row.stats:{};
  const maxHp=publicInt(stats.maxHp),maxMp=publicInt(stats.maxMp),hp=publicInt(row.hp),mp=publicInt(row.mp);
  const skills=Array.isArray(row.skills)?row.skills.flatMap(skill=>{
    if(!skill||typeof skill!=='object'||Array.isArray(skill))return [];
    const id=publicText(skill.id,80),name=publicText(skill.name,80),cost=publicInt(skill.mp);
    return id&&name&&cost!==null?[{id,name,mp:cost}]:[];
  }):[];
  return {instanceId,id:source.id,name:spiritForm(source.id,row.evolution).name,element:source.element,
    level:publicInt(row.level,1),xp:publicInt(row.xp),experienceToNextLevel:publicInt(row.experienceToNextLevel),evolutionStage:publicInt(row.evolution),...(row.evolution===1&&row.appearance===2?{appearance:2}:{}),
    temperament:publicText(row.temperament),stars:publicInt(row.stars),catalogueNumber:publicInt(row.catalogueNumber),
    height:publicNumber(row.height),weight:publicNumber(row.weight),hobby:publicText(row.hobby??source.hobby),description:publicText(row.description,1000),
    hp:hp!==null&&(maxHp===null||hp<=maxHp)?hp:null,maxHp,mp:mp!==null&&(maxMp===null||mp<=maxMp)?mp:null,maxMp,
    attack:publicInt(stats.attack),defense:publicInt(stats.defense),speed:publicInt(stats.speed),skills};
}

// Only allowlisted public fields leave this module. Visits are recorded after
// authenticated room access, and offline times come from server observations.
export function createCommunityStore({db,one,run,transaction,now=Date.now,requireProfile,persist,resolveVisit,getPublicKunta=()=>null,countGarageRaces=()=>0,friendCharmCase=()=>null}) {
  db.exec(`CREATE TABLE IF NOT EXISTS community_presence(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,last_seen_at INTEGER NOT NULL,last_offline_at INTEGER) STRICT;
    CREATE TABLE IF NOT EXISTS community_home_visits(id INTEGER PRIMARY KEY AUTOINCREMENT,owner TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,visitor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,visited_at INTEGER NOT NULL,CHECK(owner<>visitor)) STRICT;
    CREATE INDEX IF NOT EXISTS community_home_visits_owner ON community_home_visits(owner,visited_at);
    CREATE TABLE IF NOT EXISTS community_welcomes(session_hash TEXT PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,returned_at INTEGER NOT NULL,away_ms INTEGER NOT NULL,visitors INTEGER NOT NULL,first_visit INTEGER NOT NULL,acknowledged_at INTEGER) STRICT;`);
  function publicTeam(account) {
    // profile.team is a compatibility snapshot; only current active membership
    // establishes the public hall number and team name. No membership history,
    // applications, owner profile, role or timestamps leave this projection.
    const row=one('SELECT t.id,t.name FROM team_members m JOIN teams t ON t.id=m.team_id WHERE m.account=? AND t.active=1',account);
    return row?{id:row.id,name:row.name}:null;
  }
  function publicBoxAge(account,time) {
    // Kept for older clients. Newer books show the coarse play level to
    // the owner and accepted friends, not a registration date.
    const createdAt=publicInt(one('SELECT created_at FROM users WHERE account=?',account)?.created_at),serverTime=publicInt(time);
    return {hours:createdAt===null||serverTime===null?null:Math.floor(Math.max(0,serverTime-createdAt)/3600000),rule:'local-elapsed-hours-v1'};
  }
  function publicGarage(account) {
    // Share the existing server garage curve, not a car level or saved cosmetic
    // number. An uninitialized garage has the canonical zero-XP initial state;
    // reading it must not create a row, settle a timer or migrate old data.
    const row=one('SELECT data FROM garage_state WHERE account=?',account),data=row?JSON.parse(row.data):{xp:0},xp=publicInt(data?.xp);
    return {level:xp===null?null:garageBuildingLevel(data),xp,growthRules:GARAGE_RULES.provenance};
  }
  // Read the book without opening the farm or starting garage timers/lessons.
  function farmLevel(xp){
    let level=1;
    for(let i=1;i<LIFE_RULES.xpLevels.length;i++)if(xp>=LIFE_RULES.xpLevels[i])level=i+1;
    return level;
  }
  function getBackpack(account) {
    const p=requireProfile(requireAccount(account)),c=citizenState(p.citizen);
    const savedFarm=one('SELECT data FROM farms WHERE account=?',p.account);
    const farm=savedFarm?JSON.parse(savedFarm.data):null;
    const stored=one('SELECT data,updated_at FROM garage_state WHERE account=?',p.account);
    const garage=stored?recoverWrenches(JSON.parse(stored.data),now(),stored.updated_at):null;
    const car=Array.isArray(garage?.cars)?garage.cars.find(row=>row?.instanceId&&row.instanceId===garage.selectedCarId):null;
    const model=['41000001','appleCar'].includes(car?.id)?GARAGE_STARTER.car:classicCar(car?.id)??ICE_CREAM_CARS.find(row=>row.id===car?.id)??transportOffer(car?.id);
    const vehicle=model?{name:model.name,image:model.image,paintId:car.paintId==='cocoa'?'cocoa':GARAGE_SPRAY_PAINTS.find(row=>row.id===car.paintId)?.id??null,...(ALL_CHARMS.some(c=>c.id===car.charmId)&&{charmId:car.charmId})}:null;
    // 0 (还差9小时升级) and 12 (还差1小时升级) are visible in E1.
    // Reuse confirmed connected play from the daily ledger, never client uptime.
    const floor=CITIZEN_LEVEL_XP[c.level-1];
    return {book:{account:p.account,server:p.server,revision:p.revision,
      age:playAge(one,p.account),
      team:publicTeam(p.account),oath:ownedOathTitle(one,p),athlete:ownedAthleteTitle(one,p),vehicle,
      stock:backpackStock(one,p.account,farm,garage,garage?countGarageRaces(p.account):0,garage?charmCollection(garage,friendCharmCase(p.account)).owned:[]),
      citizen:{level:c.level,xp:c.xp-floor,needed:c.nextLevelXp===null?null:c.nextLevelXp-floor,honor:c.honor},
      homeLevel:homeGrowth(p)?.level??null,
      farmLevel:!farm?0:publicInt(farm.xp)===null?null:farmLevel(farm.xp),
      garageLevel:!garage?0:publicInt(garage.xp)===null?null:garageBuildingLevel(garage)
    }};
  }
  function setBackpackTitle(account,body) {
    return transaction(()=>chooseBackpackTitle(one,persist,requireProfile(requireAccount(account)),body));
  }
  function wornTitle(profile) {
    return visibleTitle(one,profile);
  }
  function getPublicPlayer(viewer,target) {
    const account=requireAccount(viewer),other=requireAccount(target);requireProfile(account);
    if(account!==other&&one('SELECT 1 FROM social_blocks WHERE (actor=? AND target=?) OR (actor=? AND target=?)',account,other,other,account))throw new ApiError(403,'PLAYER_UNAVAILABLE','当前不能查看这个盒子的名片');
    const p=requireProfile(other),c=citizenState(p.citizen),farmRow=one('SELECT data FROM farms WHERE account=?',other);
    const farmData=farmRow?JSON.parse(farmRow.data):{xp:0},xp=Number.isSafeInteger(farmData.xp)&&farmData.xp>=0?farmData.xp:0;
    const level=farmLevel(xp);
    const professions=PROFESSIONS.map(career=>({id:career.id,name:career.name,level:1+PROFESSION_COURSES.filter(course=>course.professionId===career.id&&one('SELECT completed FROM profession_progress WHERE account=? AND course_id=?',other,course.id)?.completed===course.total).length}));
    const kunta=getPublicKunta(other),medals=publicMedals(p),honorWall=publicHonorWall(p);
    const [low,high]=[account,other].sort();
    const showAge=account===other||one('SELECT 1 FROM friendships WHERE account_low=? AND account_high=?',low,high);
    return {user:{account:other,name:p.name,skin:p.skin,outfit:publicOutfit(p),team:publicTeam(other),boxAge:publicBoxAge(other,now()),progress:{...(medals.length?{medals}:{}),...(honorWall?{honorWall}:{}),...(showAge?{playAge:playAge(one,other)}:{}),level:c.level,xp:c.xp,honor:c.honor,love:c.love,happiness:c.happiness,redFlowers:c.redFlowers,title:wornTitle(p),levelStartXp:CITIZEN_LEVEL_XP[c.level-1],nextLevelXp:c.nextLevelXp},home:p.yardExperience===undefined?null:homeGrowth(p),farm:{level,xp},garage:publicGarage(other),professions,kunta,kuntaAppearance:readPublicYinweiAppearance(one,other)||kunta?.avatar||null,followingSpirit:followingSpirit(p)}};
  }
  function recordPresence(account,online=true) {
    requireProfile(account);const time=now();
    run('INSERT INTO community_presence VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET last_seen_at=excluded.last_seen_at,last_offline_at=CASE WHEN excluded.last_offline_at IS NULL THEN last_offline_at ELSE excluded.last_offline_at END',account,time,online?null:time);
  }
  function recordHomeVisit(visitor,owner,scene) {
    if(!['home','homeEarly','mushroom1','garden1','bear1','strawberry1'].includes(scene)||String(owner)===String(visitor))return false;
    const visit=resolveVisit(visitor,owner,scene);if(!visit.readOnly)return false;
    run('INSERT INTO community_home_visits(owner,visitor,visited_at) VALUES(?,?,?)',visit.ownerAccount,visitor,now());return true;
  }
  function prepareHomeWelcome(account,sessionId,returnedAt=now()) {
    requireProfile(account);const session=one('SELECT account,created_at FROM sessions WHERE token_hash=?',sessionId);
    if(!session||session.account!==account)throw new ApiError(401,'AUTH_REQUIRED','请重新登录');
    if(one('SELECT 1 FROM community_welcomes WHERE session_hash=?',sessionId))return;
    const previous=one('SELECT * FROM community_presence WHERE account=?',account),departedAt=previous?Math.max(previous.last_seen_at,previous.last_offline_at||0):returnedAt;
    const visitors=previous?one('SELECT count(DISTINCT visitor) AS count FROM community_home_visits WHERE owner=? AND visited_at>? AND visited_at<=?',account,departedAt,returnedAt).count:0;
    run('INSERT INTO community_welcomes VALUES(?,?,?,?,?,?,NULL)',sessionId,account,returnedAt,Math.max(0,returnedAt-departedAt),visitors,previous?0:1);
  }
  function getHomeWelcome(account,sessionId) {
    return transaction(()=>{const session=one('SELECT account,created_at FROM sessions WHERE token_hash=?',sessionId);if(!session||session.account!==account)throw new ApiError(401,'AUTH_REQUIRED','请重新登录');prepareHomeWelcome(account,sessionId,session.created_at);const row=one('SELECT * FROM community_welcomes WHERE session_hash=?',sessionId);return {welcome:{awayMs:row.away_ms,visitors:row.visitors,firstVisit:!!row.first_visit,returnedAt:row.returned_at,acknowledged:row.acknowledged_at!==null}};});
  }
  function acknowledgeHomeWelcome(account,sessionId) {
    return transaction(()=>{const row=one('SELECT * FROM community_welcomes WHERE session_hash=? AND account=?',sessionId,account);if(!row)throw new ApiError(404,'WELCOME_NOT_FOUND','请先打开回家提示');if(row.acknowledged_at===null)run('UPDATE community_welcomes SET acknowledged_at=? WHERE session_hash=?',now(),sessionId);return {ok:true};});
  }
  return {getBackpack,setBackpackTitle,wornTitle,getPublicPlayer,recordPresence,recordHomeVisit,prepareHomeWelcome,getHomeWelcome,acknowledgeHomeWelcome};
}
