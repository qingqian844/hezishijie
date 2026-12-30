import {randomUUID,randomInt} from 'node:crypto';
import {inParty,requirePartyRoom,openParty,partyRows,canReplace,replaceFighter,updateParty,partyReward} from './spirit-party.mjs';
import {ApiError} from './auth.mjs';
import {personalFollower} from './crystal-ball.mjs';
import {SPIRIT_RULES as R,ALL_SPECIES,SPIRIT_BY_ID,spiritLevel,trialLevelCap,spiritEvent,spiritQuote,trialXp,spiritForm,spiritStats,WATER_STARTER,followedInstance,xpForLevel,spiritCatalog,soloSkills} from './spirit-catalog.mjs';
import {minoView,minoAction,minoEnemy,settleMino} from './spirit-mino.mjs';
import {SANCTUARY,trialGuardian,isTrainingRoom,requireShrine,rescueView,winSeal,saveMino} from './spirit-sanctuary.mjs';
import {mirrorRibbons} from './sports-season.mjs';
import {mirrorIntel,mirrorView,requireMirror,mirrorAdvantage,openMirror,winMirror,collectMirrorEgg} from './spirit-mirror.mjs';
import {bossView,openBoss,winBoss,towerView,openTower,winTower,requireNursery} from './spirit-challenge.mjs';
import {SUMMER_EGGS} from './summer-eggs.mjs';
import {holdsEgg,isAway} from './spirit-wetland.mjs';
import {courseView,requireCourse,openCourse,winCourse,createCourseChests,createCourseEntries} from './spirit-course.mjs';
import {createFriendPractice} from './spirit-practice.mjs';
import {createParadise,meditating,meditatingId} from './spirit-paradise.mjs';
import {createSundaes} from './spirit-sundaes.mjs';
import {createSpiritGym} from './spirit-gym.mjs';
import {createClassroom,enrolled} from './spirit-classroom.mjs';
import {createSpiritShop} from './spirit-shop.mjs';
import {createSpiritMeet} from './spirit-meet.mjs';
import {markBottleStart} from './spirit-battle-bottles.mjs';
import {createGrowthSeason,markGrowthStart} from './spirit-growth-season.mjs';
import {createSpiritState} from './spirit-state.mjs';
import {createCourseGifts} from './spirit-course-gifts.mjs';
import {medicineRows,grantMedicines,STARTER_KIT,useMedicine} from './spirit-medicines.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const fields=(body,allowed)=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k)))fail(400,'SPIRIT_FIELDS','精灵请求包含不允许修改的字段');};
const safeInt=value=>Number.isSafeInteger(value)&&value>=0;
const TRIAL_RESULT_VERSION='local-spirit-trial-result-v1';
/** Authenticated account comes from the host. Inject existing transactional
 * profile store helpers; never expose internal mission hooks as client events.
 * profile.spirit remains the source species id for multiplayer compatibility;
 * spiritInstance identifies the single followed owned instance. */
export function createSpiritStore({talent,drawSpiritAura,drawGrowthStar,isDeploymentDraining,purchaseBoxCrystalItem,getBoxCrystals,activeTrial=()=>null,season,visits,db,one,run,transaction,now=Date.now,requireProfile,persist,missionHooks={},getLiveActor=()=>null,uuid=randomUUID,random=randomInt}={}){
  const {read,write}=createSpiritState({db,one,run,now});
  const openCourseChest=createCourseChests(db);
  const courseGifts=createCourseGifts({db,transaction,now,requireProfile,getLiveActor,isDeploymentDraining,
    read,write,expired,migrate,persist,needsStarter,hasEggSpace,egg,response});
  const courseEntries=createCourseEntries({db,purchaseBoxCrystalItem,getBoxCrystals});
  const practice=createFriendPractice({unity:season?.unity,visits,uuid,getLiveActor,now});
  db.exec(`
    CREATE TABLE IF NOT EXISTS spirit_duel_results(
      pair_id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      instance_id TEXT NOT NULL,completed_at INTEGER NOT NULL,xp INTEGER NOT NULL CHECK(xp=50),
      from_level INTEGER NOT NULL,level INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS spirit_trial_starts(fight_id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,instance_id TEXT NOT NULL,scene TEXT NOT NULL,server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),started_at INTEGER NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail))) STRICT;
    CREATE TABLE IF NOT EXISTS spirit_trial_results(fight_id TEXT PRIMARY KEY REFERENCES spirit_trial_starts(fight_id) ON DELETE CASCADE,receipt_id TEXT NOT NULL UNIQUE,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,instance_id TEXT NOT NULL,scene TEXT NOT NULL,server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),started_at INTEGER NOT NULL,completed_at INTEGER NOT NULL,rules_version TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail))) STRICT;`);
  function species(id){const row=SPIRIT_BY_ID.get(id);if(!row)fail(400,'INVALID_SPIRIT','请选择有效的精灵');return row;}
  function starter(id){
    if(species(id).gift)fail(400,'INVALID_SPIRIT','小绿芽精灵蛋可在本人精灵小屋的精灵商城领取。');
    if(species(id).classic)fail(400,'INVALID_SPIRIT',id==='bookworm'?'小书虫精灵蛋在自己的精灵小屋商城用盒晶购买。':id==='fireflyTorch'?'萤火虫手电可从精灵达人昨日榜、达人金宝箱、小屋藏宝图或吉祥仙境灵气抽奖获得。':id==='frostDrop'?'冰冰小不点在自己的精灵小屋免费领，也可从达人金宝箱或小屋藏宝图获得。':id==='iceBeard'?'冰胡子来自盒子奥运争霸赛。':id==='moneyCat'?'金钱猫来自小家院子的梦想礼包。':'老精灵蛋来自小屋首领和镜像挑战。');
  }
  function enrich(row,cap=R.maxLevel){
    const source=species(row.id);let changed=false;
    const set=(key,value)=>{if(JSON.stringify(row[key])!==JSON.stringify(value)){row[key]=value;changed=true;}};
    if(typeof row.instanceId!=='string'||!row.instanceId)set('instanceId',uuid());
    // Existing starter records have only level1. They receive documented local
    // growth, without replacing source/sample statistics with guessed values.
    if(!safeInt(row.xp))set('xp',xpForLevel(Math.max(1,Math.min(cap,safeInt(row.level)?row.level:1))));
    if(source.classic||!safeInt(row.evolution)||row.evolution>1)set('evolution',0);
    const level=spiritLevel(row.xp,cap),stats=spiritStats(row.id,level,row.evolution,row.trait);set('level',level);set('stats',stats);
    if(!safeInt(row.hp))set('hp',stats.maxHp);else if(row.hp>stats.maxHp)set('hp',stats.maxHp);
    if(!safeInt(row.mp))set('mp',stats.maxMp);else if(row.mp>stats.maxMp)set('mp',stats.maxMp);
    if(!['bag','storage','expedition'].includes(row.location))set('location','storage');
    const form=spiritForm(row.id,row.evolution);
    if(source.classic||source.gift||form!==source||(row.id==='dropBaby'&&row.trait===WATER_STARTER)){
      for(const key of ['height','weight','hobby','description']){
        if(row[key]===undefined&&form[key]!=null)set(key,form[key]);
      }
    }
    set('name',form.name);set('element',source.element);set('skills',source.skills);set('experienceToNextLevel',level===cap?0:xpForLevel(level+1)-row.xp);
    set('growthRules',R.provenance);set('evolutionLevel',source.classic?null:R.evolutionLevel);return changed;
  }
  function migrate(profile,data){profile.inventory??={};profile.inventory.spirits??=[];let changed=false;
    const f=data.fight;
    for(const row of profile.inventory.spirits)if(SPIRIT_BY_ID.has(row?.id)){
      // Keep the start record valid while an old trial is in progress.
      const cap=f?.status==='active'&&f.trialOrigin&&f.instanceId===row.instanceId?trialLevelCap(f.trialOrigin):R.maxLevel;
      changed=enrich(row,cap||R.maxLevel)||changed;
      if(row.location==='expedition'&&!isAway(data,row.instanceId)){row.location='storage';changed=true;}
    }
    let slots=0;for(const row of profile.inventory.spirits){if(row.location==='bag'&&++slots>R.bagSlots){row.location='storage';changed=true;}}
    // A crystal-ball follower is not a fighting instance. Opening the
    // warehouse, hatching or training a different pet must not recall it.
    if(personalFollower(profile)){
      if(profile.spiritInstance){profile.spiritInstance=null;changed=true;}
      return changed;
    }
    const here=profile.inventory.spirits.filter(row=>row.location!=='expedition');
    const current=here.find(row=>row.instanceId===profile.spiritInstance&&row.id===profile.spirit)||here.find(row=>row.id===profile.spirit);
    if(current){if(current.location!=='bag'&&profile.inventory.spirits.filter(row=>row.location==='bag').length<R.bagSlots){current.location='bag';changed=true;}if(current.location==='bag'){if(profile.spiritInstance!==current.instanceId){profile.spiritInstance=current.instanceId;changed=true;}}else{profile.spirit=null;profile.spiritInstance=null;changed=true;}}
    else if(profile.spiritInstance||profile.spirit){profile.spirit=null;profile.spiritInstance=null;changed=true;}
    return changed;
  }
  function owned(profile,id){if(typeof id!=='string')fail(400,'INVALID_SPIRIT_INSTANCE','请选择自己拥有的一只精灵');const row=profile.inventory.spirits.find(row=>row.instanceId===id&&SPIRIT_BY_ID.has(row.id));if(!row)fail(404,'SPIRIT_NOT_OWNED','你没有这只精灵');return row;}
  function locked(data,id){return meditating(data,id)||enrolled(data,id)||isAway(data,id)||data.training.some(row=>row.instanceId===id)||(data.fight?.status==='active'&&(data.fight.instanceId===id||inParty(data.fight,id)));}
  function charge(profile,amount){if(profile.coins<amount)fail(409,'INSUFFICIENT_FUNDS','盒币不足');profile.coins-=amount;}
  function addXp(row,amount,cap=R.maxLevel){const before=row.level;row.xp+=amount;enrich(row,cap);if(row.level>before){row.hp=row.stats.maxHp;row.mp=row.stats.maxMp;}return row.level-before;}
  function expired(data){if(data.fight?.status==='active'&&now()>=data.fight.expiresAt){data.fight.status='abandoned';data.fight.endedAt=now();settleMino(data,data.fight);return true;}return false;}
  // Discovery is per species, not per copy. Older saves can also contain
  // authenticated creatures in storage or in the reversible release box.
  function discoveries(profile,data){
    const ids=new Set([...(data.discovered||[]),...profile.inventory.spirits.map(row=>row.id),...data.released.map(row=>row.id)]);
    return ALL_SPECIES.map(row=>row.id).filter(id=>ids.has(id));
  }
  function eggView(row){
    if(row.manual&&row.startedAt===null)return {...row,remainingMs:null,ready:false};
    const remainingMs=Math.max(0,row.readyAt-now());
    return {...row,remainingMs,ready:remainingMs===0};
  }
  // Only non-default solo attacks need storage. Keep the instance key
  // through storage, release and return, but never in public appearances.
  function quickIds(data){return Array.isArray(data.quickSpirits)?data.quickSpirits:[];}
  function changeSkill(profile,data,row,id){
    if(!['element','quick'].includes(id))fail(400,'SPIRIT_SKILL','请先选择要装备的技能');
    const ids=new Set(quickIds(data)),quick=id==='quick';
    if(ids.has(row.instanceId)===quick)fail(409,'SPIRIT_SKILL_EQUIPPED','已经装备了这项技能');
    charge(profile,R.changeSkillPrice);
    if(quick)ids.add(row.instanceId);
    else ids.delete(row.instanceId);
    data.quickSpirits=[...ids];
    return soloSkills(row.id,quick)[0];
  }
  // A read-only preview of *our* growth curve. The warehouse screenshot
  // has separate aptitude values, but no way of deriving those rolls.
  // Never grant points, apply a sample or write projections into a profile.
  function growthSteps(row,data){
    const fight=data.fight,legacy=fight?.status==='active'&&fight.instanceId===row.instanceId&&fight.trialOrigin;
    const cap=legacy?trialLevelCap(legacy):R.maxLevel;
    if(!cap||row.level<1||row.level>cap)return [];
    const targets=[...new Set([row.level+1,row.level+5,cap].filter(n=>n>row.level&&n<=cap))];
    const steps=targets.map(level=>({level,needed:Math.max(0,xpForLevel(level)-row.xp),stats:spiritStats(row.id,level,row.evolution,row.trait)}));
    return [{instanceId:row.instanceId,level:row.level,xp:row.xp,evolution:row.evolution,cap,steps}];
  }
  // June 21–July 4, 2012: an owner with a level 10 spirit can choose a
  // second egg. Replay the event once, independently of the starter claim.
  function levelGift(profile,data,owned){
    if(profile.scene!=='spiritRoom'||(profile.visitOwner||profile.account)!==profile.account)return undefined;
    const threshold=10;
    const highest=owned.reduce((n,p)=>Math.max(n,p.level),0);
    return {threshold,highest,claimed:data.levelGift??null,space:hasEggSpace(profile,data),
      eligible:!data.levelGift&&highest>=threshold};
  }
  function claimLevelGift(profile,data,body,session){
    const live=getLiveActor(profile.account,session);
    requireNursery(profile,live,body.server,'请回到原站台的本人精灵小屋领取成长礼。');
    if(body.confirmed!==true||!safeInt(body.expectedRevision))
      fail(400,'LEVEL_EGG_CONFIRM','请确认选中的精灵蛋。');
    starter(body.id);
    if(data.levelGift){
      if(body.id!==data.levelGift.id)fail(409,'LEVEL_EGG_TAKEN','成长礼已经选好，请查看领取记录。');
      return {replayed:true,claimed:data.levelGift};
    }
    if(profile.revision!==body.expectedRevision)fail(409,'SPIRIT_CHANGED','精灵资料已变化，请重新确认。');
    const owned=profile.inventory.spirits.filter(r=>SPIRIT_BY_ID.has(r.id));
    const offer=levelGift(profile,data,owned);
    if(!offer?.eligible)fail(409,'LEVEL_EGG_REQUIRED','先把一只精灵培养到 10 级吧！');
    const row=egg(profile,data,body.id,false,'manual');
    data.levelGift={id:row.id,eggId:row.eggId,level:offer.highest,claimedAt:now()};
    return {replayed:false,claimed:data.levelGift};
  }
  // 2013-07-04: the nursery offers a free pet. Locally the player gets
  // one manual egg after choosing a starter. It has no timer or currency cost.
  function summerEgg(profile,data){
    if(profile.scene!=='spiritRoom'||profile.visitOwner!==profile.account||profile.visitTeamId)return;
    return {id:'frostDrop',starter:needsStarter(profile,data),space:hasEggSpace(profile,data),
      claimed:data.summerEgg??null};
  }
  function claimSummerEgg(profile,data,body,session){
    if(!safeInt(body.server)||body.server<1||!safeInt(body.expectedRevision)||body.confirmed!==true||
       typeof body.requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(body.requestId))
      fail(400,'SUMMER_EGG_FORM','请重新确认领取冰冰小不点。');
    const live=session?.sessionId&&getLiveActor(profile.account,session);
    requireNursery(profile,live,body.server,'请回到原站台的本人精灵小屋领冰冰小不点。');
    const offer=summerEgg(profile,data);
    if(!offer||live.teamId)fail(409,'SUMMER_EGG_ROOM','请先回到自己的精灵小屋。');
    if(offer.claimed){
      const {requestId,server,expectedRevision}=offer.claimed;
      if(requestId!==body.requestId||server!==body.server||expectedRevision!==body.expectedRevision)
        fail(409,'SUMMER_EGG_TAKEN','这枚暑期蛋已领取，请查看记录。');
      return {replayed:true,claimed:offer.claimed};
    }
    if(profile.revision!==body.expectedRevision)fail(409,'SPIRIT_CHANGED','精灵资料已变化，请重新确认。');
    if(offer.starter)fail(409,'SUMMER_EGG_STARTER','请先选好初始精灵蛋。');
    const row=egg(profile,data,offer.id,false,'manual');
    data.summerEgg={id:row.id,eggId:row.eggId,claimedAt:now(),server:profile.server,
      requestId:body.requestId,expectedRevision:body.expectedRevision};
    return {replayed:false,claimed:data.summerEgg};
  }
  function restOffer(account,time){
    const trialUntil=activeTrial(account,time)?.expiresAt??null;
    return {price:trialUntil===null?R.restPrice:0,trialUntil};
  }
  function restoreVitals(profile,row,body){
    const {price,trialUntil}=restOffer(profile.account,now());
    // Pre-confirmation clients only know the regular 5 coin price. Never
    // charge a changed price for a new client's outstanding confirmation.
    const quoted=['expectedRevision','confirmed','price','trialUntil'].some(k=>Object.hasOwn(body,k));
    if(quoted){
      if(body.confirmed!==true||!safeInt(body.expectedRevision)||!safeInt(body.price)||
         (body.trialUntil!==null&&!safeInt(body.trialUntil)))
        fail(400,'REST_CONFIRM','请先确认恢复费用。');
      if(body.price!==price||body.trialUntil!==trialUntil)
        fail(409,'REST_PRICE','密使资格或恢复费用已变化，本次未扣费，请重新确认。');
      if(body.expectedRevision!==profile.revision)
        fail(409,'SPIRIT_CHANGED','精灵资料已变化，请重新确认。');
    }
    if(row.hp===row.stats.maxHp&&row.mp===row.stats.maxMp)
      fail(409,'SPIRIT_ALREADY_RESTED','精灵状态已经恢复');
    const coinsBefore=profile.coins,hpBefore=row.hp,mpBefore=row.mp;
    charge(profile,price);
    row.hp=row.stats.maxHp;row.mp=row.stats.maxMp;
    return {instanceId:row.instanceId,price,trialUntil,coinsBefore,coinsAfter:profile.coins,
      hpBefore,mpBefore,hp:row.hp,mp:row.mp};
  }
  function view(profile,data){
    const preferred=profile.inventory.spirits.find(row=>row.instanceId===data.preferred&&row.location==='bag'&&SPIRIT_BY_ID.has(row.id));
    const owned=profile.inventory.spirits.filter(row=>SPIRIT_BY_ID.has(row.id));
    const quickSpirits=owned.filter(row=>quickIds(data).includes(row.instanceId)).map(row=>row.instanceId);
    // Only an owner sees projections. Reuse the stat calculation (including
    // the starter's temperament), never write those values into the save.
    const evolutions=owned.filter(row=>!species(row.id).classic&&!row.evolution&&row.level>=R.evolutionLevel&&!locked(data,row.instanceId))
      .map(row=>({instanceId:row.instanceId,level:row.level,name:spiritForm(row.id,1).name,stats:spiritStats(row.id,row.level,1,row.trait)}));
    const time=now(),day=Math.floor(time/86400000),count=data.trialRewards?.day===day?data.trialRewards.count:0;
    const event={...spiritEvent(time,profile.scene),remaining:Math.max(0,R.maxDailyTrialRewards-count),resetAt:(day+1)*86400000};
    const gift=levelGift(profile,data,owned);
    const course=isTrainingRoom(profile.scene)?courseView(data,time,activeTrial(profile.account,time)):null;
    if(course){
      const week=season?.wings?.slot(profile.account,'course',time);
      if(week!=null)course.wingWeek=week;
      courseGifts.annotate(profile.account,data,course);
    }
    const mirror=mirrorView(data,profile.scene,time);
    if(mirror){
      const week=season?.slot(profile.account,'mirror',time);
      if(week!=null){
        mirror.sportsWeek=week;
        for(const point of mirror.entries)point.rematch=point.won&&canRepeat(data,point.key,week);
      }
    }
    return {version:1,event,...(gift&&{levelGift:gift}),summerEgg:summerEgg(profile,data),restOffer:restOffer(profile.account,time),...(course&&{course}),...practice.options(profile,data,time),...(mirror&&{mirror}),...(profile.scene==='spiritRoom'&&{boss:bossView(data,time),tower:towerView(data,time)}),rescue:rescueView(data),mino:minoView(data,profile.scene,time),quickSpirits,evolutions,growth:owned.flatMap(row=>growthSteps(row,data)),preferred:preferred?.instanceId??null,medicines:medicineRows(data),owned,eggs:data.eggs.map(eggView),
      ...(meditatingId(data)&&{meditating:meditatingId(data)}),
      ...(data.classroom?.active&&{classmate:data.classroom.active.instanceId}),
      ...(data.classroom?.seats?.length&&{classmates:data.classroom.seats.map(l=>l.instanceId)}),
      training:data.training.map(row=>({...row,remainingMs:Math.max(0,row.readyAt-now()),ready:now()>=row.readyAt})),
      released:data.released.map(row=>({...row})),discovered:discoveries(profile,data),fight:data.fight,tutorial:{...data.tutorial},
      canChooseStarter:needsStarter(profile,data)};
  }
  function response(profile,data,extra={}){
    const spirits=view(profile,data);
    const wallet=courseEntries.quote(profile.account,spirits.course,data);
    return {profile,spirits,serverTime:now(),...wallet,...extra};
  }
  function getSpirits(account){return transaction(()=>{const profile=requireProfile(account),data=read(account),stale=expired(data),changed=migrate(profile,data);if(changed)persist(profile);if(stale)write(account,data);return response(profile,data,{catalog:spiritCatalog()});});}
  // Old clients start the timer at purchase. E1 09:17–09:28 keeps the
  // claimed egg in the tray until the player explicitly starts incubation.
  // A tray stack holds unstarted eggs only. Running and completed eggs
  // occupy individual nests until collection (including pre-manual clients).
  function requireNest(data){
    if(data.eggs.filter(row=>!row.manual||row.startedAt!==null).length>=R.incubatorSlots)fail(409,'INCUBATOR_FULL','九个孵化槽已经满了，请先取回已孵化的精灵');
  }
  function hasEggSpace(profile,data){
    return profile.inventory.spirits.length+data.eggs.length+Number(holdsEgg(data))+
      Number(data.fight?.status==='active'&&data.fight.mode==='boss')<R.maxOwned;
  }
  function reserveSpace(profile,data){
    if(!hasEggSpace(profile,data))fail(409,'SPIRIT_CAPACITY','精灵仓库已满（含孵化箱预留位置）');
  }
  function egg(profile,data,id,starter,incubation){
    species(id);
    if(incubation!==undefined&&incubation!=='manual')fail(400,'INVALID_INCUBATION','请使用有效的孵化方式');
    if(incubation!=='manual')requireNest(data);
    reserveSpace(profile,data);
    const startedAt=incubation==='manual'?null:now();
    const result={eggId:uuid(),id,startedAt,readyAt:startedAt===null?null:startedAt+R.hatchMs,starter,...(startedAt===null&&{manual:true})};
    data.eggs.push(result);return result;
  }
  function depositMirrorEgg(profile,data,drop){
    if(!hasEggSpace(profile,data))return null;
    const row=egg(profile,data,drop.id,false,'manual');
    row.mirror=true;
    row.hatchMs=drop.hatchMs;
    return row.eggId;
  }
  // Called only inside an earned reward transaction. Never accept species, capacity
  // or a starter flag from the request. Don't lock a new player out of
  // their free first egg, even when they have already grown the vine.
  function needsStarter(profile,data=read(profile.account)){
    return !profile.inventory.spirits.length&&!data.eggs.length&&
      !one('SELECT 1 FROM claims WHERE account=? AND claim=?',profile.account,'starter-spirit');
  }
  function summerTray(profile){
    const data=read(profile.account);
    const eggs=data.eggs.filter(e=>SUMMER_EGGS.includes(e.id)).map(e=>e.eggId);
    return {needsStarter:needsStarter(profile,data),space:hasEggSpace(profile,data),eggs};
  }
  function grantSummerEgg(profile,id){
    if(!SUMMER_EGGS.includes(id))throw Error('Unknown summer treasure');
    return rewardEgg(profile,id,'SUMMER_GOLD_STARTER');
  }
  function princeEggStatus(profile,eggId){
    const data=read(profile.account);
    return {needsStarter:needsStarter(profile,data),space:hasEggSpace(profile,data),
      inTray:!!eggId&&data.eggs.some(egg=>egg.eggId===eggId)};
  }
  function grantPrinceEgg(profile,id){
    starter(id);return rewardEgg(profile,id,'PRINCE_CHOOSE_STARTER');
  }
  const grantDreamEgg=p=>rewardEgg(p,'moneyCat','DREAM_CHOOSE_STARTER');
  function grantNutrition(account){
    const data=read(account);
    grantMedicines(data,[{id:'summerNutrition',count:1}]);write(account,data);
    return data.medicines.summerNutrition;
  }
  const grantSportsEgg=p=>rewardEgg(p,'iceBeard','SPORTS_CHOOSE_STARTER');
  function rewardEgg(profile,id,starterCode){
    const data=read(profile.account);
    if(needsStarter(profile,data))
      fail(409,starterCode,'请先到精灵小屋领取初始精灵蛋。');
    expired(data);
    const result=egg(profile,data,id,false,'manual');
    write(profile.account,data);
    return result;
  }
  function myEgg(data,eggId){
    const row=data.eggs.find(egg=>egg.eggId===eggId);
    if(!row)fail(404,'EGG_NOT_FOUND','孵化箱没有这颗蛋');
    return row;
  }
  function chooseStarterEgg(account,id,incubation){return transaction(()=>{const profile=requireProfile(account),data=read(account);migrate(profile,data);
    if(profile.inventory.spirits.length||data.eggs.length||one('SELECT claim FROM claims WHERE account=? AND claim=?',account,'starter-spirit'))fail(409,'STARTER_ALREADY_CHOSEN','你已经选择过初始精灵');
    starter(id);run('INSERT INTO claims VALUES(?,?,?)',account,'starter-spirit',now());const result=egg(profile,data,id,true,incubation);write(account,data);persist(profile);return response(profile,data,{egg:result,message:'精灵蛋已放入孵化箱'});
  });}
  function notify(profile,action,row,receiptId){missionHooks.spiritAction?.(profile,{action,instanceId:row.instanceId,receiptId,success:true});}
  const context=profile=>({account:profile.account,scene:profile.scene,server:profile.server,visitOwner:profile.visitOwner||''});
  function trialResult(profile,data,row,before){
    const f=data.fight;
    // Old active fights have no newly recorded start. Preserve their normal
    // combat/reward behavior, without manufacturing historical task evidence.
    if(!f.trialOrigin)return;
    const start=one('SELECT * FROM spirit_trial_starts WHERE fight_id=? AND account=? AND instance_id=?',f.fightId,profile.account,row.instanceId);
    if(!start)fail(400,'SPIRIT_TRIAL_EVIDENCE','试炼缺少服务器开赛记录');
    const missionTable=one("SELECT name FROM sqlite_master WHERE type='table' AND name='mission_progress'"),saved=missionTable&&one('SELECT data FROM mission_progress WHERE account=?',profile.account),mission=saved?JSON.parse(saved.data):null;
    const missionContext=mission?{activeId:mission.activeId,step:mission.step,dialogueIndex:mission.dialogueIndex,acceptedAt:mission.acceptedAt}:null;
    const end=context(profile),origin=f.trialOrigin.context,sameRoom=end.account===origin.account&&end.scene===origin.scene&&end.server===origin.server&&(end.visitOwner||end.account)===(origin.visitOwner||origin.account),taskEligible=sameRoom&&isTrainingRoom(end.scene)&&(!end.visitOwner||end.visitOwner===profile.account)&&missionContext?.activeId==='1014'&&missionContext.step===1&&missionContext.dialogueIndex===0;
    const completion={receiptId:'spirit-trial:'+f.fightId,fightId:f.fightId,instanceId:row.instanceId,result:'won',completedAt:f.endedAt,rulesVersion:TRIAL_RESULT_VERSION,reward:{...f.reward},taskEligible};
    f.trialCompletion=completion;
    const after={coins:profile.coins,spirit:structuredClone(row)};
    if(f.party)after.members=f.party.members.map(m=>structuredClone(owned(profile,m.instanceId)));
    const detail={completion,context:end,missionContext,before,after,fight:structuredClone(f)};
    run('INSERT INTO spirit_trial_results VALUES(?,?,?,?,?,?,?,?,?,?)',f.fightId,completion.receiptId,profile.account,row.instanceId,end.scene,end.server,f.startedAt,f.endedAt,TRIAL_RESULT_VERSION,JSON.stringify(detail));
  }
  function canRepeat(data,key,week){
    return week!=null&&(data.sportsMirror?.week!==week||!data.sportsMirror.keys.includes(key));
  }
  function startFight(profile,data,row,body,session){
    const {mode}=body;
    if(!['tutorial','trial','boss','tower','mirror','friendship','course'].includes(mode))fail(400,'FIGHT_MODE','请选择有效的战斗方式');
    if(data.fight?.status==='active')fail(409,'FIGHT_ACTIVE','当前战斗尚未结束');if(locked(data,row.instanceId))fail(409,'SPIRIT_BUSY','这只精灵正在培养');if(row.hp<1)fail(409,'SPIRIT_EXHAUSTED','请先恢复精灵体力');
    let party;
    if(Object.hasOwn(body,'team')){
      if(mode!=='mirror')requirePartyRoom(profile,session?.sessionId&&getLiveActor(profile.account,session),profile);
      party=openParty(profile,row,body.team,r=>!locked(data,r.instanceId),r=>soloSkills(r.id,quickIds(data).includes(r.instanceId)));
    }
    const shrine=mode==='trial'&&SANCTUARY.includes(profile.scene)&&profile.scene!=='trialCave';
    if(shrine)requireShrine(profile,getLiveActor(profile.account,session),profile.scene,profile.server);
    const special=mode==='tower'||mode==='boss',course=mode==='course';
    const foe=shrine&&trialGuardian(profile.scene),id=foe?.id||'seedBaby';
    const mission=mode==='trial'&&minoEnemy(data,profile.scene,body.mino,row.level);
    const enemyLevel=mission?.level??row.level;
    const factor=mode==='tutorial'?.55:mission?.scale??1,base=(special||course||mode==='mirror'||mode==='friendship')?null:spiritStats(id,enemyLevel,0);
    const enemy=base&&{id,name:mode==='tutorial'?'教学种子娃娃':mission?.name||foe?.name||'试炼种子娃娃',level:enemyLevel,stats:{...base,maxHp:Math.floor(base.maxHp*factor),attack:Math.max(1,Math.floor(base.attack*factor)),defense:Math.floor(base.defense*factor)},hp:Math.floor(base.maxHp*factor),mp:base.maxMp};
    // The persisted trial receipt validates this interval exactly, even if
    // a clock tick lands between constructing the two properties.
    const startedAt=now();
    let challenge;
    if(course){
      requireCourse(profile,session?.sessionId&&getLiveActor(profile.account,session));
      challenge=openCourse(profile,data,row,startedAt,body);
      // The competition guide specifies five entries per day. The separate
      // shop pass remains usable for the regular stage and compass rewards.
      const week=season?.wings?.slot(profile.account,'course',startedAt);
      if(week!=null&&!challenge.course.chanceId)challenge.course.wingWeek=week;
    }
    if(special)requireNursery(profile,getLiveActor(profile.account,session),profile.server);
    if(mode==='friendship')challenge=practice.open(profile,session,row,body,startedAt);
    if(mode==='mirror'){
      const hunt=body.hunt===true;
      const week=hunt?null:season?.slot(profile.account,'mirror',startedAt);
      const live=(!party||session?.sessionId)&&getLiveActor(profile.account,session);
      challenge=openMirror(profile,live,data,row,body.point,startedAt,canRepeat(data,body.point,week),hunt,party);
      if(week!=null)challenge.mirror.sportsWeek=week;
    }
    if(mode==='tower')challenge=openTower(profile,data,row,startedAt,body);
    if(mode==='boss'){
      challenge=openBoss(profile,data,row,startedAt);
      // Other eggs and returns from release must leave one slot for the win.
      reserveSpace(profile,data);
    }
    data.fight={fightId:uuid(),instanceId:row.instanceId,mode,status:'active',turn:0,player:{id:row.id,name:row.name,level:row.level,stats:{...row.stats},hp:row.hp,mp:row.mp,skills:soloSkills(row.id,quickIds(data).includes(row.instanceId))},enemy,...challenge,log:[],startedAt,expiresAt:startedAt+R.fightExpiryMs,reward:null};
    if(shrine)data.fight.shrine={scene:profile.scene,server:profile.server,advantage:foe?.weak===row.id};
    if(mission)data.fight.shrine.mino=mission.encounter;
    markGrowthStart(data.fight);
    if(talent?.duel)markBottleStart(data.fight);
    if(mode==='trial'&&typeof profile.scene==='string'&&profile.scene&&Number.isSafeInteger(profile.server)&&profile.server>=1&&profile.server<=120){
      if(party)data.fight.party=party;
      const hours=spiritEvent(startedAt,profile.scene);
      data.fight.trialOrigin={rulesVersion:TRIAL_RESULT_VERSION,...(party&&{party:1}),levelCap:R.maxLevel,context:context(profile),...spiritQuote(startedAt,hours)};
      run('INSERT INTO spirit_trial_starts VALUES(?,?,?,?,?,?,?)',data.fight.fightId,profile.account,row.instanceId,profile.scene,profile.server,data.fight.startedAt,JSON.stringify({origin:data.fight.trialOrigin,fight:data.fight}));
    }
    return data.fight;
  }
  function finishFight(profile,data,row,result,before){
    const f=data.fight;
    f.status=result;f.endedAt=now();settleMino(data,f);
    if(result!=='won')return;
    grantVictory(profile,data,row,f);
    recordGrowth(profile.account,f);
    talent?.duel?.(profile.account,f);
    // Freeze the complete reward before the trial mission verifies its copy.
    if(f.mode==='trial')trialResult(profile,data,row,before);
  }
  function grantPartyXp(profile,f,xp,cap){
    const reward=partyReward(f,xp,cap);
    for(const part of reward.shares)addXp(owned(profile,part.instanceId),part.xp,cap);
    return reward;
  }
  function grantVictory(profile,data,row,f){
    if(f.mode==='friendship')return practice.win(profile.account,f,xp=>addXp(row,xp));
    if(f.mode==='mirror'){
      winMirror(data,f,base=>{
        if(!f.party)return {xp:base,levels:addXp(row,base)};
        const {xp,levels,shares}=grantPartyXp(profile,f,base,R.maxLevel);
        return {xp,levels,base,shares};
      },random,drop=>depositMirrorEgg(profile,data,drop));
      if(f.mirror.hunt)return;
      const {key,sportsWeek:week}=f.mirror;
      if(canRepeat(data,key,week)){
        const ribbons=season?.award(profile.account,'mirror',f.startedAt,f.endedAt,week,mirrorRibbons(f.enemy.level));
        if(ribbons){
          if(data.sportsMirror?.week!==week)data.sportsMirror={week,keys:[]};
          data.sportsMirror.keys.push(key);
          f.reward.sports=ribbons;
        }
      }
      return;
    }
    if(f.mode==='course'){
      winCourse(data,f,xp=>addXp(row,xp),activeTrial(profile.account,f.endedAt));
      courseGifts.record(profile.account,f);
      if(!f.course.chanceId){
        const score=season?.wings?.course(profile.account,f);
        if(score)f.reward.sports=score;
      }
      return;
    }
    if(f.mode==='tower')return winTower(data,f,xp=>addXp(row,xp));
    if(f.mode==='boss')return winBoss(data,f,id=>egg(profile,data,id,false,'manual'));
    const day=Math.floor(f.endedAt/86400000);if(data.trialRewards?.day!==day)data.trialRewards={day,count:0};
    let coins=0,xp=0;if(f.mode==='tutorial'){if(!data.tutorial.battle){xp=20;data.tutorial.battle=true;}}
    else if(data.trialRewards.count<R.maxDailyTrialRewards){
      coins=5;xp=trialXp(f.trialOrigin,f.startedAt);
      if(xp===null)fail(409,'SPIRIT_TRIAL_EVIDENCE','本次试炼加成与开战时间不符。');
      data.trialRewards.count++;
    }
    const cap=f.trialOrigin?trialLevelCap(f.trialOrigin):R.maxLevel;
    if(f.party){
      f.reward=grantPartyXp(profile,f,xp,cap);
    }else{
      const levels=addXp(row,xp,cap||R.maxLevel);
      f.reward={coins,xp,levels,limited:f.mode==='trial'&&coins===0};
    }
    profile.coins+=coins;
    if(f.mode==='trial')winSeal(data,f);
  }
  function turn(profile,data,body){
    const f=data.fight;if(!f||f.fightId!==body.fightId)fail(404,'FIGHT_NOT_FOUND','这场战斗不存在');if(f.status!=='active')fail(409,'FIGHT_FINISHED','这场战斗已经结束');if(body.expectedTurn!==f.turn)fail(409,'FIGHT_TURN','回合已变化，请刷新战斗');
    const team=f.party?partyRows(profile,f):null;
    if(body.move==='switch'){
      const events=replaceFighter(f,body.nextId);
      if(f.mode==='mirror')f.mirror.advantage=mirrorAdvantage(f);
      return events;
    }
    if(team&&f.player.hp<=0)fail(409,'PARTY_DOWN','请先换上还能出战的精灵。');
    const row=owned(profile,f.party?.activeId??f.instanceId),enemyHp=f.enemy.hp;
    if(!['attack','element','heal','medicine'].includes(body.move))fail(400,'FIGHT_MOVE','请选择普通攻击、技能或道具');const events=[],before={revision:profile.revision,coins:profile.coins,spirit:structuredClone(team?.[0]??row)};
    if(team)before.members=structuredClone(team);
    if(body.move!=='medicine'&&Object.hasOwn(body,'medicineId'))fail(400,'SPIRIT_FIELDS','本回合不是道具操作');
    if(body.move==='medicine'){
      const used=useMedicine(data,f.player,body.medicineId);
      if(used.hp)events.push({target:'player',kind:'heal',amount:used.hp,text:used.name+' HP +'+used.hp});
      if(used.mp)events.push({target:'player',kind:'mana',amount:used.mp,text:used.name+' MP +'+used.mp});
    }
    else if(body.move==='heal'){
      const cost=f.player.skills?.find(skill=>skill.id==='heal')?.mp??15;
      if(f.player.mp<cost)fail(409,'SPIRIT_MP','魔法值不足');
      f.player.mp-=cost;
      const amount=Math.min(f.player.stats.maxHp-f.player.hp,Math.max(12,Math.floor(f.player.stats.maxHp*.25)));
      f.player.hp+=amount;events.push({target:'player',kind:'heal',amount,text:'+'+amount});
    }
    else {
      // The opening snapshot is authoritative for this entire fight.
      // Ongoing fights from before skill changes have no power field.
      const skill=body.move==='element'?f.player.skills?.[0]:null;
      const cost=body.move==='element'?(skill?.mp??12):0;
      if(f.player.mp<cost)fail(409,'SPIRIT_MP','魔法值不足');
      f.player.mp-=cost;
      const attack=f.player.stats.attack*(cost?(100+(skill?.power??65))/100:1)*(cost&&(f.course?.advantage||f.shrine?.advantage||f.boss?.advantage||f.tower?.advantage||f.mirror?.advantage)?1.25:1);
      const damage=Math.max(1,Math.floor(attack-f.enemy.stats.defense*.45)+random(0,4));
      f.enemy.hp=Math.max(0,f.enemy.hp-damage);
      const inflicted=team?enemyHp-f.enemy.hp:damage;
      events.push({target:'enemy',kind:'damage',amount:inflicted,text:'-'+inflicted});
    }
    if(f.enemy.hp>0){const damage=Math.max(1,Math.floor(f.enemy.stats.attack-f.player.stats.defense*.45)+random(0,3));f.player.hp=Math.max(0,f.player.hp-damage);events.push({target:'player',kind:'damage',amount:damage,text:'-'+damage});}
    row.hp=f.player.hp;row.mp=f.player.mp;f.turn++;f.log=[...f.log,...events.map(event=>({...event,turn:f.turn}))].slice(-40);
    if(team)updateParty(f,enemyHp-f.enemy.hp);
    if(f.enemy.hp===0)finishFight(profile,data,team?.[0]??row,'won',before);
    else if(f.player.hp===0&&!canReplace(f))finishFight(profile,data,row,'lost',before);
    return events;
  }
  function spiritAction(account,body,session={}){
    const allow={claimSummerEgg:['action','server','confirmed','expectedRevision','requestId'],claimLevelEgg:['action','id','server','confirmed','expectedRevision'],collectMirrorEgg:['action','point'],buyCourseEntry:['action','requestId','day','stage','entries','confirmed','price','currency','walletRevision'],
      openCourseChest:['action','fightId','choice'],buyEgg:['action','id','incubation'],startHatch:['action','eggId'],hatch:['action','eggId'],instantHatch:['action','eggId'],carry:['action','instanceId'],store:['action','instanceId'],follow:['action','instanceId'],train:['action','instanceId'],shareTraining:['action','instanceId','startedAt','week','door','enabled','previous','audience'],finishTraining:['action','instanceId'],rest:['action','instanceId','confirmed','expectedRevision','price','trialUntil'],evolve:['action','instanceId','expectedRevision'],changeLook:['action','instanceId','appearance','expectedRevision'],release:['action','instanceId'],restore:['action','instanceId'],startFight:['action','instanceId','mode'],fightTurn:['action','fightId','expectedTurn','move','medicineId'],changeSkill:['action','instanceId','skillId','expectedRevision'],prefer:['action','instanceId','preferred','expectedRevision'],useMedicine:['action','instanceId','medicineId','expectedRevision'],abandonFight:['action','fightId'],tutorialBag:['action'],rescueMino:['action'],
      startMino:['action','previous','day','used','server','confirmed'],
      openMinoChest:['action','id','server','confirmed'],escortMino:['action','id','server','confirmed']};
    if(typeof body?.action!=='string'||!Object.hasOwn(allow,body.action))fail(400,'SPIRIT_ACTION','请选择有效的精灵操作');const accepted=allow[body.action];
    if(body.action==='startFight'&&body.mode==='trial')accepted.push('team','mino');
    if(body.action==='fightTurn'&&body.move==='switch'){
      if(Object.hasOwn(body,'medicineId'))fail(400,'SPIRIT_FIELDS','换将时不能用药。');
      accepted.push('nextId');
    }
    if(body.action==='startFight'&&body.mode==='course')accepted.push('day','stage','entries','chanceId');
    if(body.action==='startFight'&&body.mode==='tower')accepted.push('week','floor');
    if(body.action==='startFight'&&body.mode==='mirror'){
      accepted.push('point');
      if(body.hunt===true)accepted.push('hunt');
      else if(typeof body.point==='string'&&body.point)accepted.push('team');
    }
    if(body.action==='startFight'&&body.mode==='friendship')accepted.push('owner','challenge');
    fields(body,accepted);
    return transaction(()=>{const profile=requireProfile(account),data=read(account);expired(data);migrate(profile,data);let extra={},message='';
      if(body.action==='claimSummerEgg'){
        extra=claimSummerEgg(profile,data,body,session);
        message=extra.replayed?'已核对原来的暑期蛋。':'冰冰小不点的蛋已放入孵化箱。';
        if(extra.replayed)return response(profile,data,{message,...extra});
      }else if(body.action==='claimLevelEgg'){
        extra=claimLevelGift(profile,data,body,session);
        message=extra.replayed?'已领过这枚成长礼。':'成长礼已放入孵化箱。';
        if(extra.replayed)return response(profile,data,{message,...extra});
      }else if(body.action==='collectMirrorEgg'){
        extra=collectMirrorEgg(profile,getLiveActor(account,session),data,body.point,drop=>depositMirrorEgg(profile,data,drop));
        message=extra.replayed?'这枚蛋已经领取。':extra.drop.name+'已放入孵化箱。';
        if(extra.replayed)return response(profile,data,{message,...extra});
      }else if(body.action==='buyEgg'){
        starter(body.id);charge(profile,R.eggPrice);extra.egg=egg(profile,data,body.id,false,body.incubation);message='精灵蛋已放入孵化箱';
      }else if(body.action==='startHatch'){
        const source=myEgg(data,body.eggId);
        if(!source.manual||source.startedAt!==null)fail(409,'EGG_IN_PROGRESS','这颗蛋已经开始孵化');
        requireNest(data);
        source.startedAt=now();source.readyAt=source.startedAt+(source.mirror?source.hatchMs:R.hatchMs);
        extra.egg=eggView(source);message='开始孵化';
      }else if(['hatch','instantHatch'].includes(body.action)){
        const source=myEgg(data,body.eggId);
        if(source.manual&&source.startedAt===null)fail(409,'EGG_NOT_STARTED','请先选择精灵蛋并确认孵化');
        if(now()<source.readyAt){
          if(body.action!=='instantHatch')fail(409,'EGG_NOT_READY','精灵蛋还没有孵化完成');
          charge(profile,R.instantHatchPrice);
        }
        if(profile.inventory.spirits.length>=R.maxOwned)fail(409,'SPIRIT_CAPACITY','精灵仓库已满');
        const seen=discoveries(profile,data);
        const location=!source.manual&&profile.inventory.spirits.filter(row=>row.location==='bag').length<R.bagSlots?'bag':'storage';
        const row={id:source.id,instanceId:uuid(),xp:0,evolution:0,location,bornAt:now()};
        if(source.manual&&source.starter&&row.id==='dropBaby'){
          row.trait=WATER_STARTER;row.temperament='浮躁（速度+10%，防御-10%）';row.stars=1;
        }
        enrich(row);profile.inventory.spirits.push(row);data.eggs.splice(data.eggs.indexOf(source),1);
        data.tutorial.hatch=true;data.discovered=discoveries(profile,data);
        extra.hatched=row;extra.firstDiscovery=!seen.includes(row.id);
        notify(profile,'hatch',row,source.eggId);message=row.name+'孵化成功';
        if(source.starter){
          extra.medicinesGranted=grantMedicines(data,STARTER_KIT);
          message+='，获得柠檬味和草莓味胶囊各1粒';
        }
      }else if(body.action==='tutorialBag'){if(!profile.inventory.spirits.some(row=>row.location==='bag'))fail(409,'SPIRIT_BAG_EMPTY','请先将精灵放入背包');data.tutorial.bag=true;message='精灵背包教学已完成';}
      else if(['startMino','openMinoChest','escortMino'].includes(body.action)){
        const report=minoAction(profile,data,body,getLiveActor(account,session),now(),uuid,
          row=>row.hp>0&&!locked(data,row.instanceId));
        if(report.replayed)return response(profile,data,report);
        message=report.message;
        if(report.medicinesGranted)extra.medicinesGranted=report.medicinesGranted;
      }
      else if(body.action==='rescueMino'){
        requireShrine(profile,getLiveActor(account,session),'trialCave',profile.server);
        const rescued=saveMino(data,now);
        if(!rescued.items.length)return response(profile,data,{message:rescued.message});
        message=rescued.message;extra.medicinesGranted=rescued.items;
      }else if(body.action==='buyCourseEntry'){
        requireCourse(profile,session?.sessionId&&getLiveActor(account,session));
        extra=courseEntries.buy(account,data,now(),body);
        if(extra.replayed)return response(profile,data,{message:'已查到原购买收据',...extra});
        message='已用 79 盒晶增加一次闯关机会';
      }else if(body.action==='openCourseChest'){
        requireCourse(profile,session?.sessionId&&getLiveActor(account,session));
        extra=openCourseChest(account,data,body);
        message=(extra.replayed?'原收据 · ':'已领取')+extra.opened.name+' ×1';
        if(extra.replayed)return response(profile,data,{message,...extra});
      }else if(body.action==='shareTraining'){
        message=practice.share(profile,data,session,body);
      }else if(body.action==='fightTurn'){
        if(data.fight?.status==='active'&&data.fight.mode==='course')
          requireCourse(profile,session?.sessionId&&getLiveActor(account,session),data.fight.course);
        if(data.fight?.status==='active'&&data.fight.mode==='friendship')
          practice.check(profile,session,data.fight.friendship,now());
        if(data.fight?.status==='active'&&['boss','tower'].includes(data.fight.mode))
          requireNursery(profile,getLiveActor(account,session),data.fight[data.fight.mode].server);
        if(data.fight?.status==='active'&&data.fight.mode==='mirror'){
          const {mirror,party}=data.fight;
          requireMirror(profile,(!party||session?.sessionId)&&getLiveActor(account,session),mirror,party);
        }else if(data.fight?.status==='active'&&data.fight.party)
          requirePartyRoom(profile,session?.sessionId&&getLiveActor(account,session),data.fight.party);
        const shrine=data.fight?.shrine;
        if(shrine&&data.fight.status==='active')requireShrine(profile,getLiveActor(account,session),shrine.scene,shrine.server);
        extra.events=turn(profile,data,body);message=data.fight.status==='active'?'第'+data.fight.turn+'回合':data.fight.status==='won'?'战斗胜利':'战斗结束';}
      else if(body.action==='abandonFight'){if(data.fight?.fightId!==body.fightId)fail(404,'FIGHT_NOT_FOUND','战斗不存在');if(data.fight.status!=='active')fail(409,'FIGHT_FINISHED','战斗已经结束');data.fight.status='abandoned';data.fight.endedAt=now();settleMino(data,data.fight);message='已离开战斗';}
      else if(body.action==='restore'){const index=data.released.findIndex(row=>row.instanceId===body.instanceId);if(index<0)fail(404,'SPIRIT_NOT_RELEASED','放生箱里没有这只精灵');reserveSpace(profile,data);const row=data.released.splice(index,1)[0];row.location='storage';delete row.releasedAt;enrich(row);profile.inventory.spirits.push(row);message='精灵已返回仓库';}
      else {
        const row=owned(profile,body.instanceId);
        if(meditating(data,row.instanceId))fail(409,'SPIRIT_BUSY',data.paradise?.retreat?.active?'这只精灵正在吸收灵气，请先回精灵小屋的吉祥仙境。':'这只精灵正在修炼，请先回小家院子的吉祥仙境。');
        if(enrolled(data,row.instanceId))fail(409,'SPIRIT_BUSY','这只精灵正在上课，请先回精灵教室。');
        if(isAway(data,row.instanceId))fail(409,'SPIRIT_AWAY','这只精灵正在湿地寻宝，请先回藏宝图领取宝藏。');
        if(body.action!=='finishTraining'&&locked(data,row.instanceId))fail(409,'SPIRIT_BUSY','这只精灵正在培养或战斗');
        if(['useMedicine','prefer','changeSkill'].includes(body.action)){
          if(row.location!=='bag')fail(409,'SPIRIT_NOT_IN_BAG','请先把精灵放入随身背包');
          if(!safeInt(body.expectedRevision)||body.expectedRevision!==profile.revision)
            fail(409,'SPIRIT_CHANGED','精灵资料已变化，请重新确认');
          if(body.action==='prefer'){
            if(typeof body.preferred!=='boolean')fail(400,'SPIRIT_PREFERENCE','请明确设置或取消首选');
            if((data.preferred===row.instanceId)===body.preferred)fail(409,'SPIRIT_CHANGED','首选状态已变化，请重新确认');
            data.preferred=body.preferred?row.instanceId:null;
            message=body.preferred?row.name+'将优先出战':'已取消首选';
          }else if(body.action==='changeSkill'){
            const skill=changeSkill(profile,data,row,body.skillId);
            extra.changedSkill={instanceId:row.instanceId,skill,price:R.changeSkillPrice};
            message='已为'+row.name+'装备'+skill.name+'，消耗 '+R.changeSkillPrice+' 盒币';
          }else{
            const used=useMedicine(data,row,body.medicineId);
            extra.medicineUsed=used;
            message='已使用'+used.name+'，'+[used.hp&&'HP +'+used.hp,used.mp&&'MP +'+used.mp].filter(Boolean).join('，');
          }
        }
        else if(body.action==='carry'){if(row.location!=='bag'&&profile.inventory.spirits.filter(row=>row.location==='bag').length>=R.bagSlots)fail(409,'SPIRIT_BAG_FULL','随身背包只有五个位置');row.location='bag';message='精灵已放入背包';}
        else if(body.action==='store'){row.location='storage';if(profile.spiritInstance===row.instanceId){profile.spirit=null;profile.spiritInstance=null;}message='精灵已返回仓库';}
        else if(body.action==='follow'){if(row.location!=='bag')fail(409,'SPIRIT_NOT_IN_BAG','请先把精灵放入随身背包');if(profile.spiritInstance===row.instanceId){profile.spirit=null;profile.spiritInstance=null;message='已收回跟随精灵';}else{profile.spirit=row.id;profile.spiritInstance=row.instanceId;message='精灵正在跟随';}}
        else if(body.action==='train'){
          if(row.level>=R.maxLevel)fail(409,'SPIRIT_MAX_LEVEL','这只精灵已满级，无需再付费培养');
          charge(profile,R.trainPrice);data.training.push({instanceId:row.instanceId,startedAt:now(),readyAt:now()+R.trainMs,xp:R.trainXp});message='培养开始';
        }
        else if(body.action==='finishTraining'){const index=data.training.findIndex(task=>task.instanceId===row.instanceId);if(index<0)fail(404,'TRAINING_NOT_FOUND','这只精灵没有培养任务');const task=data.training[index];if(task.kind==='gym')fail(409,'GYM_ORDER','请在精灵小屋点坐垫上的精灵，核对这次锻炼。');if(now()<task.readyAt)fail(409,'TRAINING_NOT_READY','培养还没有完成');extra.training={xp:task.xp,levels:addXp(row,task.xp)};data.training.splice(index,1);message='培养完成，获得'+task.xp+'经验';}
        else if(body.action==='rest'){
          extra.restored=restoreVitals(profile,row,body);
          message='体力和魔法值已恢复 · '+(extra.restored.price?'花费 '+extra.restored.price+' 盒币':'密使免费');
        }
        else if(body.action==='changeLook'){
          if(row.evolution!==1)fail(409,'SPIRIT_EVOLUTION_REQUIRED','精灵进化后才可以更换形象。');
          if(!safeInt(body.expectedRevision)||body.expectedRevision!==profile.revision)
            fail(409,'SPIRIT_CHANGED','精灵资料已变化，请重新确认。');
          if(![1,2].includes(body.appearance))fail(400,'SPIRIT_APPEARANCE','请选择已有的进化形象。');
          if((row.appearance===2?2:1)===body.appearance)fail(409,'SPIRIT_CHANGED','已经是这个形象。');
          if(profile.spiritInstance===row.instanceId&&getLiveActor(account,session)?.spiritInteraction)
            fail(409,'SPIRIT_BUSY','请等好友互动结束后再更换形象。');
          if(body.appearance===2)row.appearance=2;else delete row.appearance;
          message='已为'+row.name+'换好形象。';
        }
        else if(body.action==='evolve'){
          if(species(row.id).classic)fail(409,'SPIRIT_NO_EVOLUTION','这只精灵没有进化形态。');
          if(row.evolution)fail(409,'SPIRIT_ALREADY_EVOLVED','这只精灵已经完成成长进化');
          if(Object.hasOwn(body,'expectedRevision')&&(!safeInt(body.expectedRevision)||body.expectedRevision!==profile.revision))
            fail(409,'SPIRIT_CHANGED','精灵资料已变化，请重新确认');
          if(row.level<R.evolutionLevel)fail(409,'SPIRIT_LEVEL_REQUIRED','精灵需要达到'+R.evolutionLevel+'级');
          charge(profile,R.evolutionPrice);row.evolution=1;delete row.appearance;enrich(row);row.hp=row.stats.maxHp;row.mp=row.stats.maxMp;
          message=row.name+'进化完成，生命和魔法已恢复';
        }
        else if(body.action==='release'){if(data.released.length>=R.maxReleased)fail(409,'RELEASE_BOX_FULL','放生箱已满，请先接回精灵');profile.inventory.spirits=profile.inventory.spirits.filter(item=>item.instanceId!==row.instanceId);data.released.push({...row,releasedAt:now()});if(profile.spiritInstance===row.instanceId){profile.spirit=null;profile.spiritInstance=null;}message='精灵已移到放生箱，可接回';}
        else if(body.action==='startFight'){extra.fight=startFight(profile,data,row,body,session);message='战斗开始';}
        if(data.preferred===row.instanceId&&['store','release'].includes(body.action))data.preferred=null;
      }
      write(account,data);
      if(body.action==='fightTurn'&&data.fight?.trialCompletion)missionHooks.spiritTrial?.(profile,{fightId:data.fight.fightId,instanceId:data.fight.instanceId,receiptId:data.fight.trialCompletion.receiptId});
      persist(profile);return response(profile,data,{message,...extra});
    });
  }
  // Read-only check for a room challenge. Expire only the local copy here;
  // a presence check must not migrate, charge, or persist either profile.
  function spiritAvailable(account,instanceId){
    const data=read(account);expired(data);
    return !locked(data,instanceId);
  }
  // Only the live room's final, legal knockout can call this. The duel's
  // working HP/MP never enter the profile, even when the 50 XP levels it up.
  function settleSpiritDuel(account,instanceId,pairId){
    return transaction(()=>{
      const profile=requireProfile(account),row=followedInstance(profile),xp=50;
      if(!row||row.instanceId!==instanceId||!row.hp||!spiritAvailable(account,instanceId)||
          !safeInt(row.xp)||!safeInt(row.xp+xp)||!safeInt(row.level)||row.level!==spiritLevel(row.xp))
        fail(409,'SPIRIT_CHANGED','跟随精灵已发生变化');
      const fromLevel=row.level;
      row.xp+=xp;enrich(row);
      const result=run(`INSERT INTO spirit_duel_results(pair_id,account,instance_id,completed_at,xp,from_level,level)
        VALUES(?,?,?,?,?,?,?) ON CONFLICT(pair_id) DO NOTHING`,pairId,account,instanceId,now(),xp,fromLevel,row.level);
      if(result.changes!==1)fail(409,'DUEL_ALREADY_SETTLED','这场切磋已结算');
      persist(profile);
      return {profile,reward:{xp,fromLevel,level:row.level}};
    });
  }
  function getSpiritIntel(account){
    const data=read(account);
    expired(data);
    return {account,...mirrorIntel(data)};
  }
  const meet=createSpiritMeet({db,one,run,transaction,now,requireProfile,persist,getLiveActor,visits,spiritAvailable,enrich});
  const sundaes=createSundaes({db,one,run,transaction,requireProfile,getLiveActor,read,write,persist,now});
  const shop=createSpiritShop({activeTrial,egg,needsStarter,hasEggSpace,purchaseBoxCrystalItem,getBoxCrystals,db,one,run,transaction,requireProfile,getLiveActor,read,write,persist,now});
  const {record:recordGrowth,...growthSeason}=createGrowthSeason({db,transaction,requireProfile,getLiveActor,
    read,write,migrate,expired,persist,now,roll:drawGrowthStar??random,hasEggSpace,egg,isDeploymentDraining});
  const paradise=createParadise({db,now,transaction,requireProfile,persist,read,write,expired,migrate,
    locked,getLiveActor,uuid,talent,activeTrial,isDeploymentDraining,hasEggSpace,egg,addXp,drawSpiritAura:drawSpiritAura??random});
  const classroom=createClassroom({db,one,run,now,uuid,requireProfile,getLiveActor,read,write,transaction,persist,migrate,expired,locked,addXp,hasEggSpace,egg,random,blocked:visits?.isSocialBlocked,isDeploymentDraining});
  const gym=createSpiritGym({db,now,transaction,uuid,read,write,requireProfile,getLiveActor,persist,migrate,expired,addXp,locked,activeTrial,isDeploymentDraining});
  return {getCourseGifts:courseGifts.getCourseGifts,claimCourseGift:courseGifts.claimCourseGift,...meet,...sundaes,...gym,...classroom,...growthSeason,...paradise,...shop,wetlandTools:{egg,addXp,reserveSpace,uuid},summerTray,grantSummerEgg,grantPrinceEgg,princeEggStatus,grantDreamEgg,grantSportsEgg,grantNutrition,needsStarter,spiritCatalog,getSpiritIntel,getSpirits,chooseStarterEgg,spiritAction,spiritAvailable,settleSpiritDuel};
}
