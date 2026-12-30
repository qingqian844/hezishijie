import {ALL_CHARMS,charmCollection,readCharmCase} from './garage-charms.mjs';
import {recoverWrenches,saveWrenchClock,wrenchClock} from './garage-wrenches.mjs';
import {snowModel,researchSnow} from './garage-snow.mjs';
import {transportOffer} from './garage-transports.mjs';
import {classicCar} from './garage-models.mjs';
import {advancePaint,createGarageSprays,SPRAY_FIELDS} from './garage-spray.mjs';
import {createGarageGuns} from './garage-guns.mjs';
import {machineView,collectMachine} from './garage-machines.mjs';
import {stationBook,enterStation,recordStation} from './garage-stations.mjs';
import {roadItems,collectRoadItem,payRoadItems} from './garage-road.mjs';
import {GARAGE_COURSE,courseBook,enterCourse,recordCourse,payTrackEnergy} from './garage-course.mjs';
import {raceRibbons} from './sports-season.mjs';
import {randomUUID,randomInt} from 'node:crypto';
import {checkTrainingOrder,sameTrainingOrder,payForTraining} from './garage-training-bill.mjs';
import {createRetirements} from './garage-retirement.mjs';
import {parkingView,arrangeGarageCar,selectGarageCar} from './garage-parking.mjs';
import {createFlowerRanks,flowerRound} from './garage-flowers.mjs';
import {createGarageRanks} from './garage-ranks.mjs';
import {heroesSeason,createHeroMeet} from './garage-hero-meet.mjs';
import {createGarageHeroes} from './garage-heroes.mjs';
import {tuningPlans,quality} from './garage-tuning.mjs';
import {ApiError,requireAccount} from './auth.mjs';
import {trainingIncident,GARAGE_RULES as R,GARAGE_RALLY as B,GARAGE_CHALLENGE as C,ICE_CREAM_CARS,GARAGE_CAPACITY,GARAGE_STARTER as S,GARAGE_TIRE as tire,GARAGE_PAINTS,GARAGE_SPRAY_PAINTS,garageBuildingLevel,GARAGE_LESSONS,GARAGE_MODES,GARAGE_TASKS,GARAGE_TWO_STAR as secondStar,garageXpForLevel,garageCarLevel,carProgress,garageCarStats,garageCatalog} from './garage-catalog.mjs';
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const initial=()=>({version:1,cars:[],selectedCarId:null,xp:0,energy:0,wrenches:0,toolboxes:0,eggCrystals:0,equipment:null,training:null,race:null,tutorial:{dialogueIndex:0,claimed:false,trained:false,raced:false,skipped:false},dailyRace:{day:0,count:0}});
const fields=(body,allowed)=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k)))fail(400,'GARAGE_FIELDS','车库请求包含不允许修改的字段');};
const initialTasks=()=>({version:1,activeId:GARAGE_TASKS[0].id,progress:0,claims:[]});
export function createGarageStore({talent,readWallet,pay,drawGarageGun,dropMapPiece,season,iceCreamStock,blocked,reserved,isDeploymentDraining,db,one,run,transaction,now=Date.now,requireProfile,persist,resolveVisit,partRuns=()=>[],friendCharmCase=()=>readCharmCase([]),countGarageRaces=()=>0,isGaragePkBusy=()=>false,isGarageWorkshopBusy=()=>false,newCarClock,friendResearch,pairResearch,getLiveActor,recordSceneStep,sceneStepKey,uuid=randomUUID,random=randomInt}={}){
 db.exec('CREATE TABLE IF NOT EXISTS garage_state(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,data TEXT NOT NULL CHECK(json_valid(data)),updated_at INTEGER NOT NULL) STRICT;');
 const diamonds=season?.diamonds;
 db.exec(`CREATE TABLE IF NOT EXISTS garage_training_results(
   training_id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   week INTEGER NOT NULL,result TEXT NOT NULL CHECK(json_valid(result))
 ) STRICT;
 CREATE INDEX IF NOT EXISTS garage_weekly_training ON garage_training_results(account,week);`);
 function lastTraining(account){
  const week=diamonds?.slot(account,'training',now());
  if(week==null)return {};
  const row=one('SELECT result FROM garage_training_results WHERE account=? AND week=? ORDER BY rowid DESC LIMIT 1',account,week);
  return row?{trainingResult:JSON.parse(row.result)}:{};
 }
 const retirements=createRetirements(db);
 const spray=createGarageSprays(db);
 const ranking=createGarageRanks({db,blocked,isDeploymentDraining});
 const meet=createHeroMeet({db,blocked,reserved,isDeploymentDraining});
 const flowerRanks=createFlowerRanks({db,blocked,isDeploymentDraining});
 function rankBooks(profile,time){
  const flowers=flowerRanks.read(profile,time),heroMeet=meet.read(profile,time);
  return {...ranking.read(profile),...(flowers&&{flowers}),...(heroMeet&&{heroMeet})};
 }
 const heroes=createGarageHeroes({db,blocked,reserved,isDeploymentDraining});
 const read=account=>{
  const row=one('SELECT data,updated_at FROM garage_state WHERE account=?',account);
  const data=row?recoverWrenches(JSON.parse(row.data),now(),row.updated_at):initial();
  if(!data.tasks)data.tasks=initialTasks();
  return data;
 };
 const write=(account,data)=>{
  const time=now();
  saveWrenchClock(data,time);
  return run('INSERT INTO garage_state VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',account,JSON.stringify(data),time);
 };
 // Old saves have a single task. Keep the oldest live task in that field
 // so existing race, PK, tuning and research locks remain conservative.
 const trainingTasks=data=>data.training?[data.training,...(data.parallelTraining||[])]:[];
 function setTrainingTasks(data,tasks){
  data.training=tasks[0]??null;
  if(tasks.length>1)data.parallelTraining=tasks.slice(1);
  else delete data.parallelTraining;
 }
 function atOwnGarage(profile,context){
  const live=context?.sessionId&&getLiveActor?.(profile.account,{sessionId:context.sessionId});
  return !!live&&live.scene==='garage'&&live.owner===profile.account&&live.server===profile.server&&live.teamId==null&&
    profile.scene==='garage'&&profile.visitOwner===profile.account&&profile.visitTeamId==null;
 }
 function trainingRoom(profile,context){
  if(!atOwnGarage(profile,context))
    fail(409,'GARAGE_TRAINING_ROOM','请回到自己的车库，等场景同步后再训练。');
 }
 const claim=account=>!!one('SELECT claim FROM claims WHERE account=? AND claim=?',account,'garage-starter');
 const icy=id=>ICE_CREAM_CARS.find(c=>c.id===id);
 const model=id=>classicCar(id)??icy(id)??snowModel(id)??transportOffer(id);
 const guns=createGarageGuns({db,read,write,readWallet,pay,now,requireIdle,countGarageRaces,
  supports:car=>[S.car.id,'41000001'].includes(car.id)||!!model(car.id),isDeploymentDraining,drawGarageGun});
 const enrich=({diagramTier,...car})=>({
  // Series and quality are legible at 12:39. Do not derive a power
  // measurement or a medal counter from unrelated racing stats.
  ...(['appleCar','41000001'].includes(car.id)&&garageCarLevel(car.xp)===1?{series:'水果系列',quality:'入门级',medals:0}:{}),
  ...(snowModel(car.id)?{quality:'入门'}:{}),
  ...car,...(quality(car.tuneTier)?{quality:quality(car.tuneTier)}:{}),...carProgress(car.xp),stats:garageCarStats(garageCarLevel(car.xp),car.tuneTier),...(model(car.id)?{image:model(car.id).image,series:model(car.id).series}:{image:S.car.image}),growthRules:R.provenance});
 const owner=(data,id)=>{const car=data.cars.find(c=>c.instanceId===id);if(!car)fail(404,'GARAGE_CAR_NOT_OWNED','你没有这辆赛车');return car;};
 function charge(profile,amount){if(profile.coins<amount)fail(409,'INSUFFICIENT_FUNDS','盒币不足');profile.coins-=amount;}
 function addResource(data,key,amount){if(data[key]+amount>R.maxResource)fail(409,'GARAGE_RESOURCE_LIMIT','车库资源已达到上限');data[key]+=amount;}
 function racing(data){return data.race?.status==='active';}
 function requireIdle(data,account,pkId,allowShared=false){if(account&&isGarageWorkshopBusy(account,allowShared))fail(409,'GARAGE_WORKSHOP_BUSY','请先收取当前研发车辆');if(account&&isGaragePkBusy(account,pkId))fail(409,'GARAGE_PK_BUSY','请先结束当前赛车PK');if(data.training)fail(409,'GARAGE_TRAINING_ACTIVE','请先完成当前训练');if(racing(data)&&now()<data.race.expiresAt)fail(409,'GARAGE_RACE_ACTIVE','当前比赛还没有结束');}
 // Trusted read-only business snapshot: no host-state migration, expiry, write
 // or full foreign profile is performed when PK validates an owned instance.
 function getGarageCarSnapshot(account,instanceId){requireProfile(account);const car=enrich(owner(read(account),instanceId));return structuredClone({instanceId:car.instanceId,id:car.id,name:car.name,xp:car.xp,level:car.level,tuneTier:car.tuneTier??0,stats:car.stats,image:car.image,...(car.paintId?{paintId:car.paintId}:{}),...(car.charmId?{charmId:car.charmId}:{}),growthRules:car.growthRules});}
 function requireGaragePkIdle(account,{pkId}={}){requireProfile(account);requireIdle(read(account),account,pkId);}
 const firstStar=GARAGE_TASKS[2];
 const taskPayment=(log,task)=>log.claims.find(row=>row.taskId===task.id);
 function starTicket(log){
  if(log.activeId!==null)return null;
  const ids=new Set();
  for(const [i,task]of GARAGE_TASKS.entries()){
   const row=log.claims[i];
   if(row?.taskId!==task.id||typeof row.receiptId!=='string'||!row.receiptId||
      ids.has(row.receiptId)||!Number.isSafeInteger(row.claimedAt))return null;
   ids.add(row.receiptId);
  }
  return log.claims[2].receiptId;
 }
 function taskView({tasks:log}){
  const current=GARAGE_TASKS.find(task=>task.id===log.activeId);
  const copy=task=>({...task,reward:{...task.reward}});
  const active=current?{...copy(current),progress:log.progress,ready:log.progress>=current.target}:null;
  const stars=[firstStar,secondStar].map((task,i)=>{
   const receipt=taskPayment(log,task);
   const open=i?!!starTicket(log):current===task;
   const progress=receipt?task.target:!open?0:i?log.starProgress??0:log.progress;
   return {...copy(task),star:i+1,progress,status:receipt?'claimed':!open?'locked':progress>=task.target?'ready':'active'};
  });
  // The initial three-task contract remains readable by older clients.
  return {active,completed:!current,claimed:log.claims.map(row=>({...row})),stars};
 }
 function recordProduction({tasks:log},source,own=true){
  const current=GARAGE_TASKS.find(task=>task.id===log.activeId);
  if(current){
   if(!current.source||source===current.source)log.progress=Math.min(current.target,log.progress+1);
  }else if(own&&starTicket(log)&&!taskPayment(log,secondStar)){
   log.starProgress=Math.min(secondStar.target,(log.starProgress??0)+1);
  }
 }
 function claimSecondStar(profile,data,body,context){
  const log=data.tasks,{server,taskId,firstReceipt}=body;
  if(taskId!==secondStar.id||body.confirmed!==true||!Number.isSafeInteger(server)||
     typeof firstReceipt!=='string'||!firstReceipt)
   fail(400,'GARAGE_STAR_INPUT','请核对二星任务和一星收据。');
  if(!atOwnGarage(profile,context)||profile.server!==server)
   fail(409,'GARAGE_STAR_ROOM','请回到自己的车库再领取星级奖励。');
  const ticket=starTicket(log);
  if(!ticket)fail(409,'GARAGE_TASK_LOCKED','先完成一星任务并领取奖励。');
  if(firstReceipt!==ticket)fail(409,'GARAGE_STAR_CHANGED','一星收据有变化，请刷新任务。');
  const saved=taskPayment(log,secondStar);
  const receipt=(row,replayed)=>({replayed,taskReceipt:{...row,name:secondStar.name,reward:{...secondStar.reward}}});
  if(saved)return receipt(saved,true);
  if(log.starProgress!==secondStar.target)fail(409,'GARAGE_TASK_NOT_READY','二星任务还没有完成。');
  if(isDeploymentDraining?.())fail(503,'GARAGE_STAR_PAUSE','车库更新中，请稍后再试。');
  const {energy,wrenches,xp}=data,r=secondStar.reward;
  if(![energy,wrenches,xp,xp+r.garageXp].every(v=>Number.isSafeInteger(v)&&v>=0))
   fail(409,'GARAGE_RESOURCE_LIMIT','请先核对车库资源。');
  addResource(data,'energy',r.energy);addResource(data,'wrenches',r.wrenches);data.xp+=r.garageXp;
  const row={taskId,receiptId:uuid(),claimedAt:now(),server,firstReceipt,energy,wrenches,xp};
  log.claims.push(row);
  return receipt(row,false);
 }
 function levelChange(before,data){const level=garageBuildingLevel(data);if(level<=before)return null;return {from:before,to:level,unlockedModes:GARAGE_MODES.filter(mode=>mode.garageLevel>before&&mode.garageLevel<=level).map(mode=>({id:mode.id,name:mode.name,garageLevel:mode.garageLevel})),ruleProvenance:R.provenance};}
 function expire(data){if(racing(data)&&now()>=data.race.expiresAt){data.race.status='abandoned';data.race.endedAt=now();return true;}return false;}
 function trainingFunds(account,data){
  if(!readWallet||!pay||!trainingTasks(data).some(task=>task.crystalSpeed))return {};
  const {revision,balance}=readWallet(account);
  return {trainingWallet:{revision,balance}};
 }
 function view(profile,data,{readOnly=false}={}){
  const device=row=>row?{...row,ready:now()>=row.readyAt,remainingMs:Math.max(0,row.readyAt-now())}:null;
  const training=device(data.training);
  const race=data.race?{...data.race,ready:now()>=data.race.readyAt,remainingMs:Math.max(0,data.race.readyAt-now()),racers:data.race.racers.map(c=>({...c,progress:data.race.road?.skipped?1:Math.max(0,Math.min(1,(now()-data.race.startedAt)/c.durationMs))}))}:null;
  if(readOnly&&race){delete race.hero;delete race.summer;delete race.sports;delete race.sportsWeek;delete race.mapDrop;delete race.course;delete race.road;delete race.station;
   if(race.reward){
    race.reward={...race.reward};
    delete race.reward.pickupEnergy;delete race.reward.pickupWrenches;
   }
  }
  const versions=readOnly?null:new Map(data.paintVersions);
  const cars=data.cars.map(({charmVersion,...car})=>{
   const paintVersion=versions?.get(car.instanceId);
   return enrich({...car,...(!readOnly&&charmVersion&&{charmVersion}),...(paintVersion&&{paintVersion})});
  });
  const newCar=!readOnly&&data.cars.length&&newCarClock?.(profile.account);
  const flowerEvent=!readOnly&&flowerRound(now()),meetEvent=!readOnly&&heroesSeason(now());
  return {version:2,owner:{account:profile.account,name:profile.name},readOnly,...(meetEvent&&{meetEvent}),...(flowerEvent&&{flowerEvent}),...(newCar&&{newCar}),
   ...(newCar&&data.newOutput&&!isGarageWorkshopBusy(profile.account,true)&&{incomingPark:data.newOutput}),cars,selectedCarId:data.selectedCarId,...(data.cars.length&&{parking:parkingView(data,readOnly),...(!readOnly&&{retirement:retirements.view(profile,data)})}),xp:data.xp,level:garageBuildingLevel(data),experienceToNextLevel:garageBuildingLevel(data)===R.maxLevel?0:garageXpForLevel(garageBuildingLevel(data)+1)-data.xp,energy:data.energy,wrenches:data.wrenches,toolboxes:data.toolboxes,eggCrystals:data.eggCrystals,equipment:device(data.equipment),tire:device(data.tire),training,race,...(!readOnly&&{racingReputation:data.racingReputation??0,...lastTraining(profile.account),...trainingFunds(profile.account,data),...(data.lastPaidTraining&&{lastPaidTraining:data.lastPaidTraining}),...(data.lastIncident&&{lastIncident:data.lastIncident}),...(data.parallelTraining?.length&&{trainingList:trainingTasks(data).map(device)}),...(season?.slot(profile.account,'race',now())!=null&&{sportsRace:true}),challenge:standings(data),course:courseBook(data),stations:stationBook(data),machines:machineView(data,device),wrenchClock:wrenchClock(data),...(iceCreamStock?{iceCream:iceCreamStock(profile.account)}:{}),tuning:tuningPlans(data,partRuns(profile.account)),...(data.snowHistory?.length&&{snowHistory:data.snowHistory}),completedFriendRaces:countGarageRaces(profile.account),charmCase:charmCollection(data,friendCharmCase(profile.account)),lessons:{training:!!data.lessons?.training,racing:!!data.lessons?.racing}}),...(!readOnly&&{tasks:taskView(data)}),tutorial:{...data.tutorial,claimed:claim(profile.account)},canClaimStarter:!readOnly&&!claim(profile.account),rules:R.provenance};
 }
 const response=(profile,data,extra={})=>({profile,garage:view(profile,data),readOnly:false,serverTime:now(),...extra});
 function getGarage(account,ownerAccount=account){return transaction(()=>{
  const profile=requireProfile(account),owner=requireAccount(ownerAccount);
  // Production uses the same accepted-friend/block policy as HTTP and WS.
  // Standalone own-only callers cannot gain foreign access without that resolver.
  if(typeof resolveVisit==='function')resolveVisit(account,owner,'garage');
  else if(owner!==account)fail(403,'VISIT_FORBIDDEN','只有已同意的好友可以参观车库');
  const readOnly=owner!==account,host=readOnly?requireProfile(owner):profile,data=read(owner);
  // A visitor may observe the saved timers, but never expires or creates host state.
  if(!readOnly&&expire(data))write(owner,data);
  const garage=view(host,data,{readOnly});
  // Only the visitor's own options accompany the existing read-only car list.
  const quote=readOnly&&friendResearch?.(profile,owner,data.cars);
  if(quote)garage.friendResearch=quote;
  const pair=readOnly&&pairResearch?.(profile,owner,data.cars);
  if(pair)garage.pairResearch=pair;
  return {profile,garage,readOnly,serverTime:now(),catalog:garageCatalog()};
 });}
 function completeTraining(data,trainingId,quick,time,payment){
  const tasks=trainingTasks(data),task=tasks.find(row=>row.trainingId===trainingId);
  if(!task)fail(404,'GARAGE_TRAINING_NOT_FOUND','这项训练不存在');
  if(!payment&&time<task.readyAt){if(!quick)fail(409,'GARAGE_TRAINING_NOT_READY','训练还没有完成');if(data.eggCrystals<R.quickCrystals)fail(409,'GARAGE_CRYSTALS_REQUIRED','蛋晶不足，可以在补给处兑换');data.eggCrystals-=R.quickCrystals;}
  const gain=task.incident?trainingIncident(task.xp,random):{xp:task.xp};
  const car=owner(data,task.instanceId);if((car.tuneTier??0)<4)car.diagramTier=car.tuneTier??0;car.xp+=gain.xp;data.xp+=R.trainGarageXp;setTrainingTasks(data,tasks.filter(row=>row!==task));data.tutorial.trained=true;
  return{training:{trainingId:task.trainingId,instanceId:car.instanceId,...gain,garageXp:R.trainGarageXp,quick,...(payment&&{payment}),crystalsUsed:quick&&!payment&&time<task.readyAt?R.quickCrystals:0},message:(gain.incident?.name||'训练完成')+'，经验+'+gain.xp};
 }
 function settleTraining(profile,data,body,context){
  const {account}=profile,paid=body.action==='crystalFinish',quick=paid||body.action==='quickFinish',time=now();
  if(paid){
   trainingRoom(profile,context);
   checkTrainingOrder(body);
  }
  // The car receives its XP once. A lost reply can be recovered even
  // after the next lesson starts, without spending another crystal.
  if(typeof body.trainingId==='string'){
   const last=one('SELECT result FROM garage_training_results WHERE account=? AND training_id=?',account,body.trainingId);
   if(last){
    const training=JSON.parse(last.result);
    if(training.quick!==quick||paid!==!!training.payment||paid&&!sameTrainingOrder(training.payment,body))fail(409,'GARAGE_TRAINING_CONFLICT','这次训练已用另一种方式结算，请刷新车库');
    return {training,replayed:true,message:'已返回原训练结果'};
   }
  }
  const week=diamonds?.slot(account,'training',time);
  if(week!=null||data.parallelTraining?.length||data.training?.incident)
   trainingRoom(profile,context);
  const payment=paid?payForTraining({account,body,time,readWallet,pay,isDeploymentDraining,
   task:trainingTasks(data).find(row=>row.trainingId===body.trainingId)}):null;
  const result=completeTraining(data,body.trainingId,quick,time,payment);
  const {training}=result;
  if(week!=null)
   training.sports=diamonds.award(account,'training',training.trainingId,time,training.xp*10);
  if(training.incident)data.lastIncident=training;
  if(payment)data.lastPaidTraining=training;
  if(week!=null||training.incident||payment){
   // -1 is never a Beijing Thursday boundary. Keep off-season incident and paid
   // receipts for idempotence without including them in a weekly ledger.
   result.replayed=false;
   run('INSERT INTO garage_training_results VALUES(?,?,?,?)',training.trainingId,account,week??-1,JSON.stringify(training));
  }
  return result;
 }
 function driverRoom(profile,context,tune=false){
  const actor=context?.sessionId&&getLiveActor?.(profile.account,{sessionId:context.sessionId});
  if(profile.scene!=='garage'||(profile.visitOwner||profile.account)!==profile.account||
     !actor||actor.owner!==profile.account||actor.scene!=='garage'||actor.server!==profile.server)
    fail(409,tune?'GARAGE_TUNE_ROOM':'GARAGE_RALLY_ROOM','请回到自己的车库，等房间连接好再'+(tune?'改装':'参加比赛'));
 }
 function rankRoom(profile,context){
  if(!atOwnGarage(profile,context))
   fail(409,'GARAGE_RANK_ROOM','请回自己的车库查看排行榜。');
 }
 function getGarageRanks(account,context){
  return transaction(()=>{
   const profile=requireProfile(account);rankRoom(profile,context);
   return rankBooks(profile,now());
  });
 }
 function getGarageHeroes(account,context){
  return transaction(()=>{
   const profile=requireProfile(account);driverRoom(profile,context);
   return heroes.read(profile,now());
  });
 }
 function standings(data){
  const best=data.challengeBest??{};
  return C.drivers.map(({id},i)=>({id,best:best[id]??null,
   unlocked:!i||best[C.drivers[i-1].id]<=C.advancePlace}));
 }
 function finishChallenge(data,race){
  const best=data.challengeBest??={},id=race.opponent,i=C.drivers.findIndex(d=>d.id===id);
  const before=best[id],passed=race.place<=C.advancePlace;
  const record=!before||race.place<before;
  if(record)best[id]=race.place;
  race.challenge={best:best[id],record,passed,next:passed?C.drivers[i+1]?.id??null:null,
   advanced:passed&&(!before||before>C.advancePlace)};
 }
 function startTrack(profile,data,body,context){
  driverRoom(profile,context);
  const account=profile.account;
  if(body.previousRaceId!==(data.race?.raceId??null))fail(409,'GARAGE_RALLY_CHANGED','比赛记录已经变化，请重新打开');
  requireIdle(data,account);
  const car=owner(data,body.instanceId),level=garageCarLevel(car.xp);
  const course=body.action==='startCourse'?enterCourse(data,body.round,garageBuildingLevel(data)):null;
  const station=body.action==='startStation'?enterStation(data,body.stop,garageBuildingLevel(data),level):null;
  const ticket=!!(course||station);
  if(!ticket&&data.energy<R.raceEnergy)fail(409,'GARAGE_ENERGY_REQUIRED','赛车能量不足');
  const challenge=!!course||body.action==='startChallenge',rank=course?.group??C.drivers.findIndex(d=>d.id===body.opponent);
  if(challenge&&!course){
    if(rank<0)fail(400,'GARAGE_CHALLENGE_DRIVER','请选择挑战对手');
    if(!standings(data)[rank].unlocked)fail(409,'GARAGE_CHALLENGE_LOCKED','请先在上一场挑战中进入前三名');
  }
  const startedAt=now(),sportsWeek=challenge?season?.slot(account,'race',startedAt):null;
  const hero=challenge||station?null:heroes.register(profile,body,startedAt);
  // Keep the original local curve up to 25. Higher levels still improve
  // lap times, without putting the last boost/pickup after the finish line.
  const advantageMs=(Math.min(level,25)-1)*140+Math.max(0,level-25)*18;
  const racers=['红轮车',challenge?C.drivers[rank].name:'蓝风车',car.name,'闪电车','小旋风'].map((name,i)=>{
    const player=i===2;
    const advantage=course?(course.round-1)*60:station?(station.stop-1)*85:rank*600;
    const durationMs=player?R.raceMs+1000+random(0,challenge||station?1501:4001)-advantageMs-(car.tuneTier??0)*200:
      challenge||station?R.raceMs+[-400,0,0,2300,4000][i]-advantage+random(0,2001):
      R.raceMs-2300+[0,1400,0,2900,4500][i]+random(0,4001);
    return {instanceId:player?car.instanceId:'rival-'+i,name,player,durationMs};
  });
  if(!ticket)data.energy-=R.raceEnergy;
  if(challenge)delete data.rallyTask;
  else data.rallyTask=sceneStepKey?.(profile,'carRally')||null;
  data.race={raceId:uuid(),instanceId:car.instanceId,mode:challenge?'challenge':'rally',status:'active',startedAt,
    readyAt:startedAt+Math.max(...racers.map(c=>c.durationMs)),expiresAt:startedAt+R.raceExpiryMs,
    racers,reward:null,boosts:[],...(sportsWeek!=null?{sportsWeek}:{}),...(hero?{hero}:{}),
    ...(challenge?{rulesVersion:C.id,opponent:C.drivers[rank].id}:{rulesVersion:B.id}),
    ...(ticket?{road:roadItems(random),...(station?{station}:{course})}:{})};
  return data.race;
 }
 function rallyBoost(profile,data,body,context){
  driverRoom(profile,context);
  const race=data.race,n=body.stage;
  const rules=race?.mode==='challenge'?C:race?.mode==='rally'?B:null;
  if(!racing(data)||!rules||race.raceId!==body.raceId||race.rulesVersion!==rules.id)
    fail(409,'GARAGE_RALLY_INACTIVE','当前没有这场比赛');
  if(!Number.isSafeInteger(n)||n<0||n>=B.stages.length)fail(400,'GARAGE_RALLY_STAGE','请选择有效的赛段');
  if(race.boosts.includes(n))return {replayed:true,message:'本段已经加速'};
  const delay=now()-race.startedAt-B.firstMs-n*B.intervalMs,player=race.racers.find(c=>c.player);
  if(delay<0||delay>=B.windowMs||now()>=race.startedAt+player.durationMs)
    fail(409,'GARAGE_RALLY_TIME','请在赛道上出现闪电气泡时点击');
  race.boosts.push(n);player.durationMs-=B.bonusMs;
  race.readyAt=race.startedAt+Math.max(...race.racers.map(c=>c.durationMs));
  return {message:'加速成功！'};
 }
 function startRace(data,car,mode,account){
  if(!['tutorial','solo'].includes(mode))fail(400,'GARAGE_RACE_MODE','请选择教学比赛或单人比赛');requireIdle(data,account);
  if(data.energy<R.raceEnergy)fail(409,'GARAGE_ENERGY_REQUIRED','赛车能量不足');data.energy-=R.raceEnergy;
  const level=garageCarLevel(car.xp),racers=[{instanceId:car.instanceId,name:car.name,player:true,durationMs:Math.max(18000,R.raceMs+random(0,6001)-3000-(level-1)*300-(car.tuneTier??0)*200)}];
  for(let n=0;n<3;n++)racers.push({instanceId:'npc-'+n,name:['红轮车','蓝风车','闪电车'][n],player:false,durationMs:R.raceMs+random(0,9001)-2000});
  delete data.rallyTask;
  data.race={raceId:uuid(),instanceId:car.instanceId,mode,status:'active',startedAt:now(),readyAt:now()+Math.max(...racers.map(c=>c.durationMs)),expiresAt:now()+R.raceExpiryMs,racers,reward:null};return data.race;
 }
 function roadAction(profile,data,body,context){
  driverRoom(profile,context);
  const race=data.race;
  const ticket=race?.course&&race.mode==='challenge'&&race.rulesVersion===C.id||
   race?.station&&race.mode==='rally'&&race.rulesVersion===B.id&&!race.hero;
  if(!ticket||!race.road||race.raceId!==body.raceId)
   fail(409,'GARAGE_ROAD_INACTIVE','这场比赛没有赛道补给');
  const skip=body.action==='skipTrack';
  if(skip&&race.status==='finished'&&race.road.skipped)
   return {race,replayed:true,message:'已经跳过动画，本场已结算'};
  if(!racing(data))fail(409,'GARAGE_RACE_FINISHED','这场比赛已经结束');
  if(!skip)return collectRoadItem(race,body.slot,now());
  if(now()>=race.readyAt)fail(409,'GARAGE_ROAD_ENDED','赛车已冲线，请查看比赛结果');
  // Preserve every car's server time and boosts. Only the animation ends early.
  race.road.skipped=true;
  race.readyAt=now();
  return finishRace(profile,data,body.raceId,context);
 }
 function finishRace(profile,data,id,context){
  const race=data.race;if(!race||race.raceId!==id)fail(404,'GARAGE_RACE_NOT_FOUND','这场比赛不存在');if(race.status!=='active')fail(409,'GARAGE_RACE_FINISHED','这场比赛已经结束');if(now()<race.readyAt)fail(409,'GARAGE_RACE_NOT_READY','比赛还没有结束');
  if(race.mode==='rally'||race.mode==='challenge')driverRoom(profile,context);
  const car=owner(data,race.instanceId),place=[...race.racers].sort((a,b)=>a.durationMs-b.durationMs||Number(b.player)-Number(a.player)).findIndex(c=>c.player)+1;
  const day=Math.floor(now()/86400000);if(data.dailyRace.day!==day)data.dailyRace={day,count:0};
  const limited=data.dailyRace.count>=R.maxDailyRaceRewards||(race.mode==='tutorial'&&data.tutorial.raced),coins=limited||race.course||race.station?0:[15,10,5,2,2][place-1],xp=limited?0:[20,15,10,5,5][place-1];
  if(!limited){data.dailyRace.count++;car.xp+=xp;data.xp+=R.trainGarageXp;profile.coins+=coins;}
  race.status='finished';race.endedAt=now();race.place=place;race.reward={coins,xp,garageXp:limited?0:R.trainGarageXp,limited};data.tutorial.raced=true;
  if(race.mode==='challenge'){
   if(race.course){
    recordCourse(data,race);
    payTrackEnergy(data,race,limited?0:GARAGE_COURSE.energy[place-1],R.maxResource);
   }else finishChallenge(data,race);
   if(!race.road?.skipped){
    if(talent)race.summer=talent.race(profile.account,race.raceId,race.endedAt,place===1);
    const ribbons=season?.award(profile.account,'race',race.startedAt,race.endedAt,race.sportsWeek,raceRibbons(place));
    if(ribbons)race.sports=ribbons;
    if(dropMapPiece)race.mapDrop=dropMapPiece(profile.account,'race',race.raceId,race.endedAt);
   }
  }
  if(race.mode==='rally'){
   if(race.station){
    const energy=recordStation(data,race);
    payTrackEnergy(data,race,limited?0:energy,R.maxResource);
   }else heroes.record(profile,race);
   race.advanced=!!data.rallyTask&&data.rallyTask===sceneStepKey?.(profile,'carRally')&&
     recordSceneStep(profile,'carRally',race.raceId,race.startedAt);
   delete data.rallyTask;
  }
  if(race.road)payRoadItems(data,race,R.maxResource);
  return {race,message:'比赛完成，第'+place+'名'};
 }
 // The recording uses a real training completion, then a separate five-lane
 // practice race. Only these two receipts carry rewards, never the demo result.
 function lessonStep(data,account,body){
  if(!claim(account))fail(409,'GARAGE_GIFT_REQUIRED','请先领取赛车装备');
  const training=body.action==='claimTrainingLesson',key=training?'training':'racing';
  const lessons=data.lessons??={};
  if(lessons[key])fail(409,'GARAGE_LESSON_CLAIMED','已经领过这项攻略奖励，请重新打开小车攻略');
  const at=now();
  if(training){
   if(!data.tutorial.trained)fail(409,'GARAGE_LESSON_TRAIN','请先完成一次小车训练');
  }else{
   requireIdle(data,account);
   if(body.action==='startRaceLesson'){
    data.lessonRun={id:uuid(),startedAt:at};
    return {lessonId:data.lessonRun.id};
   }
   const run=data.lessonRun;
   if(!run||run.id!==body.lessonId||at-run.startedAt>15*60000)
    fail(409,'GARAGE_LESSON_EXPIRED','教学已失效，请重新打开小车攻略');
   if(body.action==='tapRaceBubble'){
    if(at-run.startedAt<3600)fail(409,'GARAGE_LESSON_WAIT','比赛刚开始，请稍等');
    // A lost acknowledgment may be safely retried without resetting the timer.
    run.tappedAt??=at;
    return {lessonId:run.id};
   }
   if(!Number.isSafeInteger(run.tappedAt)||at-run.tappedAt<2400)
    fail(409,'GARAGE_LESSON_WAIT','请先点击赛道气泡并完成教学');
   delete data.lessonRun;
  }
  const reward=GARAGE_LESSONS[key];
  for(const resource of ['wrenches','energy'])addResource(data,resource,reward[resource]);
  lessons[key]={receiptId:uuid(),claimedAt:at};
  // Both lessons lead straight to the first lightning bubble (11:52).
  // An installed box keeps its exact prior timer, never a free reset.
  if(lessons.training&&lessons.racing&&!data.equipment&&data.toolboxes>0){
   data.toolboxes--;data.equipment={id:'simpleToolbox',name:'简易工具箱',installedAt:at,readyAt:at};
  }
  return {lessonReceipt:{...lessons[key],key,reward:{...reward}},message:'恭喜完成'+(training?'训练':'比赛')+'教程'};
 }
 function equipmentOutput(data,wheel,own){
  const item=wheel?data.tire:data.equipment;
  if(!item)fail(404,'GARAGE_EQUIPMENT_NOT_FOUND',wheel?'请先解锁普通轮胎':'请先安装简易工具箱');
  if(item.id!==(wheel?tire.id:'simpleToolbox'))fail(409,'GARAGE_MACHINE_CHANGED','设备已升级，请重新查看新产出');
  if(now()<item.readyAt)fail(409,'GARAGE_EQUIPMENT_NOT_READY','设备还在运转');
  const energy=wheel?tire.energy:R.equipmentEnergy,garageXp=wheel?tire.garageXp:R.equipmentGarageXp;
  addResource(data,'energy',energy);data.xp+=garageXp;
  item.readyAt=now()+(wheel?tire.intervalMs:R.equipmentMs);
  recordProduction(data,item.id,own);
  return {equipmentId:item.id,energy,garageXp};
 }
 function fitCharm(profile,data,body,context){
  const {account}=profile;
  const live=context?.sessionId&&getLiveActor?.(account,{sessionId:context.sessionId});
  if(profile.scene!=='garage'||(profile.visitOwner||account)!==account||profile.visitTeamId!=null||
     !live||live.scene!=='garage'||live.owner!==account||live.server!==profile.server||live.teamId!=null)
   fail(409,'GARAGE_CHARM_ROOM','请回到自己的车库，等房间连接好再装饰');
  const car=owner(data,body.instanceId);
  requireIdle(data,account);
  if(!model(car.id)&&![S.car.id,'41000001'].includes(car.id))fail(400,'GARAGE_CHARM_CAR','这款车暂不支持车饰');
  if(!Number.isSafeInteger(body.version)||body.version!==(car.charmVersion??0))
   fail(409,'GARAGE_CHARM_CHANGED','车饰已变化，请重新打开小车装饰');
  const item=ALL_CHARMS.find(c=>c.id===body.charmId);
  if(!item&&body.charmId!=='')fail(400,'GARAGE_CHARM_UNKNOWN','请选择已有的车饰');
  if((car.charmId??'')===body.charmId)fail(409,'GARAGE_CHARM_SAME','当前已经是这个外观');
  if(item&&!charmCollection(data,friendCharmCase(account)).owned.includes(item.id))
   fail(409,'GARAGE_CHARM_LOCKED',item.id==='42000032'?'请先在车车商城购买梦想翅膀':'完成好友赛车 PK 有机会获得这件车饰');
  if(item)car.charmId=item.id;
  else delete car.charmId;
  car.charmVersion=body.version+1;
  return {instanceId:car.instanceId,charmId:body.charmId,version:car.charmVersion,name:item?.name??''};
 }
 function paintCar(profile,data,body){
  const account=profile.account;
  if(profile.scene!=='garage'||(profile.visitOwner&&profile.visitOwner!==account))fail(403,'GARAGE_PAINT_SCENE','请回到自己的车库装饰赛车');
  const car=owner(data,body.instanceId);
  requireIdle(data,account);
  const spraying=body.action==='sprayCar';
  if(spraying&&data.cars.filter(row=>row.instanceId===car.instanceId).length!==1)
   fail(409,'GARAGE_PAINT_CHANGED','赛车编号有变化，请重新查看车库。');
  if(!(spraying?classicCar(car.id):model(car.id))&&![S.car.id,'41000001'].includes(car.id))fail(400,'GARAGE_PAINT_CAR','这款车暂不支持装饰');
  if(body.previousPaintId!==(car.paintId||''))fail(409,'GARAGE_PAINT_CHANGED','装饰已变化，请重新打开小车装饰');
  const paint=(spraying?GARAGE_SPRAY_PAINTS:GARAGE_PAINTS).find(p=>p.id===body.paintId);
  if(!paint&&body.paintId!=='')fail(400,'GARAGE_PAINT_UNKNOWN','请选择已有的涂装');
  if(body.previousPaintId===body.paintId)fail(409,'GARAGE_PAINT_SAME','当前已经是这个外观');
  if(paint?.races&&countGarageRaces(account)<paint.races)fail(409,'GARAGE_PAINT_LOCKED','与好友完成 '+paint.races+' 场赛车 PK 后解锁');
  advancePaint(data,car.instanceId,spraying?body.version:undefined);
  if(!paint){delete car.paintId;return '已恢复原色';}
  // Only the chosen instance changes. The selected car and its charm stay put.
  car.paintId=paint.id;
  return '已装饰：'+paint.name;
 }
 // One non-transferable instance per model. The unique model is also the
 // receipt: a lost response or a second device cannot spend the materials twice.
 function exchangeCar(profile,data,body){
  const account=profile.account,offer=icy(body.carId);
  if(!offer||body.energy!==offer.energy||body.scoops!==offer.scoops)
   fail(400,'GARAGE_EXCHANGE_TERMS','车型或兑换条件已变化，请刷新后重试。');
  if(profile.scene!=='garage'||profile.visitTeamId||(profile.visitOwner&&profile.visitOwner!==account))
   fail(403,'GARAGE_EXCHANGE_SCENE','请回到自己的车库兑换。');
  if(!claim(account))fail(409,'GARAGE_GIFT_REQUIRED','请先跟跑跑领取车库装备。');
  const existing=data.cars.find(car=>car.id===offer.id);
  if(existing)return {replayed:true,car:enrich(existing)};
  if(retirements.spent(account,offer.id))fail(409,'GARAGE_EXCHANGE_RETIRED','该款已兑换并退役，不能重复兑换。');
  requireIdle(data,account);
  if(data.cars.length>=GARAGE_CAPACITY)fail(409,'GARAGE_CAR_LIMIT','车库已满，暂时不能兑换。');
  if(!Number.isSafeInteger(data.energy)||data.energy<offer.energy)
   fail(409,'GARAGE_ENERGY_REQUIRED','赛车能量不足，请先补给。');
  if(offer.scoops){
   if(!iceCreamStock)fail(409,'GARAGE_SCOOPS_REQUIRED','暂时无法读取农场仓库，请稍后再试。');
   iceCreamStock(account,offer.scoops);
  }
  const car={id:offer.id,instanceId:uuid(),name:offer.name,xp:0,receivedAt:now()};
  data.energy-=offer.energy;
  data.cars.push(car);
  return {replayed:false,car:enrich(car)};
 }
 function garageAction(account,body,context){
  if(typeof body?.action==='string'&&Object.hasOwn(guns.actions,body.action)){
   fields(body,['action','server','owner',...guns.actions[body.action]]);
   return transaction(()=>{
    const profile=requireProfile(account),data=read(account);
    expire(data);
    const order=guns.handle(profile,data,body,atOwnGarage(profile,context));
    return response(profile,data,order);
   });
  }
  const allowed={sprayCar:SPRAY_FIELDS,claimMeetHat:['action','start','rankServer','hat','rank','points','confirmed'],
   claimEvening:['action','day','rankServer','rank','points','confirmed'],
   flowerVisibility:['action','rankServer','start','version','visible'],researchSnow:['action','server','instanceId','fromId','toId','previousTier','requestId','confirmed'],
   retireCar:['action','sourceJobId','instanceId','nextId','confirmed','ticket','server','version','requestId'],parkCar:['action','version','requestId','space','instanceId','previousId'],crystalFinish:['action','trainingId','confirmed','price','walletRevision','currency','requestId'],rankVisibility:['action','rankServer','version','visible'],claimHeroHat:['action','heroWeek','heroServer','hat'],tuneCar:['action','instanceId','previousTier'],startCourse:['action','instanceId','previousRaceId','round'],startChallenge:['action','instanceId','previousRaceId','opponent'],startRally:['action','instanceId','previousRaceId','heroWeek','heroServer'],startStation:['action','instanceId','previousRaceId','stop'],rallyBoost:['action','raceId','stage'],collectTrackItem:['action','raceId','slot'],skipTrack:['action','raceId'],exchangeCar:['action','carId','energy','scoops'],fitCharm:['action','instanceId','charmId','version'],paintCar:['action','instanceId','paintId','previousPaintId'],claimTrainingLesson:['action'],startRaceLesson:['action'],tapRaceBubble:['action','lessonId'],claimRaceLesson:['action','lessonId'],claimStarter:['action'],claimStarTask:['action','taskId','server','firstReceipt','confirmed'],claimTask:['action','taskId'],selectCar:['action','instanceId'],train:['action','instanceId','mode','lesson','incident'],finishTraining:['action','trainingId'],quickFinish:['action','trainingId'],buySupply:['action','kind','quantity'],unlockTire:['action'],collectTire:['action'],collectMachine:['action','deviceId','readyAt'],installToolbox:['action'],collectEnergy:['action'],startRace:['action','instanceId','mode'],finishRace:['action','raceId'],abandonRace:['action','raceId'],tutorialNext:['action','index'],skipTutorial:['action']};
  if(typeof body?.action!=='string'||!Object.hasOwn(allowed,body.action))fail(400,'GARAGE_ACTION','请选择有效的车库操作');fields(body,allowed[body.action]);
  return transaction(()=>{const profile=requireProfile(account),data=read(account),levelBefore=garageBuildingLevel(data);expire(data);let extra={},message='';
   if(body.action==='sprayCar'){
    const order=spray(profile,body,{here:atOwnGarage(profile,context),now,isDeploymentDraining,apply:()=>paintCar(profile,data,body)});
    if(!order.replayed){data.version=2;write(account,data);persist(profile);}
    return response(profile,data,{catalog:garageCatalog(),...order});
   }
   if(body.action==='claimMeetHat'){
    rankRoom(profile,context);
    const time=now(),receipt=meet.claimHat(profile,body,time);
    if(!receipt.replayed)persist(profile);
    return response(profile,data,{...receipt,heroMeet:meet.read(profile,time)});
   }
   if(body.action==='claimEvening'){
    rankRoom(profile,context);
    const time=now(),gift=meet.claim(profile,data,body,time);
    if(!gift.replayed){
     const levelUp=levelChange(levelBefore,data);
     if(levelUp)gift.levelUp=levelUp;
     data.version=2;write(account,data);persist(profile);
    }
    return response(profile,data,{...gift,heroMeet:meet.read(profile,time)});
   }
   if(body.action==='rankVisibility'||body.action==='flowerVisibility'){
    rankRoom(profile,context);
    const time=now();
    if(body.action==='flowerVisibility'){
     const replayed=flowerRanks.publish(profile,body,time);
     return response(profile,data,{replayed,ranks:rankBooks(profile,time)});
    }
    const result=ranking.publish(profile,body),flowers=flowerRanks.read(profile,time);
    if(flowers)result.ranks.flowers=flowers;
    return response(profile,data,result);
   }
   if(body.action==='claimHeroHat'){
    driverRoom(profile,context);
    const time=now(),receipt=heroes.claim(profile,body,time);
    if(!receipt.replayed)persist(profile);
    return response(profile,data,{...receipt,heroes:heroes.read(profile,time)});
   }
   if(body.action==='retireCar'){
    if(!atOwnGarage(profile,context))fail(409,'GARAGE_RETIRE_ROOM','请回到自己的车库，等场景同步后再退役。');
    extra=retirements.retire(profile,data,body,()=>{
     if(isDeploymentDraining?.())fail(503,'GARAGE_RETIRE_PAUSE','车库更新中，请稍后再试。');
     requireIdle(data,account);
    },now());
    if(extra.replayed)return response(profile,data,extra);
    message=extra.retired.name+(extra.retired.sourceJobId?'已丢弃':'已退役')+'，不可召回。';
   }else if(body.action==='claimStarter'){
    if(claim(account))fail(409,'GARAGE_STARTER_CLAIMED','你已经领取过车库装备');run('INSERT INTO claims VALUES(?,?,?)',account,'garage-starter',now());
    let car=data.cars.find(c=>c.id===S.car.id);if(!car){car={id:S.car.id,instanceId:uuid(),name:S.car.name,xp:0,receivedAt:now()};data.cars.push(car);}data.selectedCarId??=car.instanceId;
    for(const key of ['toolboxes','wrenches','energy'])addResource(data,key,S[key]);data.tutorial.claimed=true;data.tutorial.dialogueIndex=Math.max(2,data.tutorial.dialogueIndex);extra.gift={car:enrich(car),toolboxes:S.toolboxes,wrenches:S.wrenches,energy:S.energy};message='苹果车和装备已放入你的车库';
   }else if(body.action==='claimStarTask'){
    extra=claimSecondStar(profile,data,body,context);
    if(extra.replayed)return response(profile,data,extra);
    message='二星任务奖励已放入车库';
   }else if(body.action==='claimTask'){
    if(body.taskId===firstStar.id&&context&&!atOwnGarage(profile,context))
     fail(409,'GARAGE_STAR_ROOM','请回到自己的车库再领取星级奖励。');
    if(typeof body.taskId!=='string'||!GARAGE_TASKS.some(task=>task.id===body.taskId))fail(400,'GARAGE_TASK_UNKNOWN','请选择有效的小车任务');
    if(data.tasks.claims.some(receipt=>receipt.taskId===body.taskId))fail(409,'GARAGE_TASK_CLAIMED','这个小车任务已经领取过奖励');
    const index=GARAGE_TASKS.findIndex(task=>task.id===body.taskId),task=GARAGE_TASKS[index];
    if(data.tasks.activeId!==task.id)fail(409,'GARAGE_TASK_LOCKED','请先完成当前小车任务');if(data.tasks.progress<task.target)fail(409,'GARAGE_TASK_NOT_READY','请先收取设备产出，完成任务目标');
    for(const key of ['energy','wrenches'])addResource(data,key,task.reward[key]);data.xp+=task.reward.garageXp;
    const receipt={taskId:task.id,receiptId:uuid(),claimedAt:now()};data.tasks.claims.push(receipt);data.tasks.activeId=GARAGE_TASKS[index+1]?.id||null;data.tasks.progress=0;
    extra.taskReceipt={...receipt,name:task.name,reward:{...task.reward}};message=task.name+'已完成，奖励已放入车库';
   }else if(body.action==='exchangeCar'){
    const receipt=exchangeCar(profile,data,body);
    if(receipt.replayed)return response(profile,data,{exchange:receipt,message:'这辆赛车已在车库中，未重复扣除。'});
    extra.exchange=receipt;message=receipt.car.name+'已放入你的车库。';
   }else if(body.action==='researchSnow'){
    if(!atOwnGarage(profile,context))fail(409,'GARAGE_SNOW_ROOM','请在自己的车库研发。');
    extra=researchSnow({profile,body,data,time:now(),uuid,
     getPlan:id=>tuningPlans(data,partRuns(account)).find(p=>p.instanceId===id),
     requireIdle:()=>{
      if(isDeploymentDraining?.())fail(503,'GARAGE_SNOW_PAUSE','车库更新中，请稍后再试。');
      requireIdle(data,account);
     }});
    if(extra.replayed)return response(profile,data,extra);
   }else if(body.action==='tuneCar'){
    driverRoom(profile,context,true);
    const car=owner(data,body.instanceId);
    if(snowModel(car.id))fail(409,'GARAGE_SNOW_CONFIRM','冰雪系列换车前需要确认研发。');
    requireIdle(data,account);
    const plan=tuningPlans(data,partRuns(account)).find(p=>p.instanceId===car.instanceId);
    if(!plan)fail(400,'GARAGE_TUNE_CAR','这款车不支持改装');
    if(plan.tier!==body.previousTier)fail(409,'GARAGE_TUNE_CHANGED','小车品质已变化，请重新查看');
    if(!plan.next)fail(409,'GARAGE_TUNE_MAX','已达到豪华品质');
    if(!plan.ready)fail(409,'GARAGE_TUNE_PARTS','这辆车的改装零件还没集齐');
    car.tuneTier=plan.tier+1;
    delete car.diagramTier;
    extra.tuned={instanceId:car.instanceId,quality:plan.next,parts:plan.parts.map(p=>p.id)};
    message=car.name+'改装成功，品质提升至'+plan.next+'！';
   }else if(body.action==='fitCharm'){
    extra.fitted=fitCharm(profile,data,body,context);
    message=extra.fitted.name?'已装上'+extra.fitted.name:'已取下车饰';
   }else if(body.action==='paintCar'){message=paintCar(profile,data,body);}
   else if(body.action==='parkCar'){
    if(!atOwnGarage(profile,context))fail(409,'GARAGE_PARK_ROOM','请回自己的车库安排车位。');
    extra=arrangeGarageCar(data,body,()=>{
     // Parking the latest arrival must not wait for unrelated friend jobs.
     requireIdle(data,account,undefined,!!data.newOutput&&body.instanceId===data.newOutput);
     if(isDeploymentDraining?.())fail(503,'GARAGE_PARK_PAUSED','正在更新，请稍后再调整。');
    });
    if(extra.replayed)return response(profile,data,extra);
   }
   else if(body.action==='selectCar'){requireIdle(data,account);owner(data,body.instanceId);selectGarageCar(data,body.instanceId);message='已选择赛车';}
   else if(body.action==='train'){
    const tasks=trainingTasks(data);
    if(tasks.some(row=>row.instanceId===body.instanceId))fail(409,'GARAGE_TRAINING_ACTIVE','这辆车正在训练');
    // Preserve the existing portable single-car action against the actor's
    // own inventory. Adding another concurrent car requires the live room.
    requireIdle({...data,training:null},account);
    if(body.incident!==undefined&&(body.incident!==true||body.lesson!==undefined))
     fail(400,'GARAGE_TRAINING_INCIDENT','突发事件仅限非教学训练。');
    if(tasks.length||body.incident)trainingRoom(profile,context);
    const car=owner(data,body.instanceId),mode=GARAGE_MODES.find(m=>m.id===body.mode);if(!mode)fail(400,'GARAGE_TRAINING_MODE','请选择有效的训练模式');if(garageBuildingLevel(data)<mode.garageLevel)fail(409,'GARAGE_LEVEL_REQUIRED','需要车库 LV'+mode.garageLevel);
    // E1 11:52: 30 starter wrenches + 2 + 3 remain after the guided lap.
    // The allowance is consumed on start and cannot discount a normal replay.
    if(body.lesson!==undefined){
     // Losing the last apple must not make the tutorial impossible.
     const substitute=car.instanceId===data.selectedCarId&&!data.cars.some(c=>c.id===S.car.id)&&retirements.lostApple(account);
     if(body.lesson!==true||mode.id!=='basic'||car.id!==S.car.id&&!substitute)fail(400,'GARAGE_LESSON_CAR','教学使用苹果车和基础训练');
     if(!claim(account)||data.tutorial.trained||data.lessons?.freeLap)fail(409,'GARAGE_LESSON_USED','首次训练已经完成');
     (data.lessons??={}).freeLap=true;
    }else{
     if(data.wrenches<mode.wrenches)fail(409,'GARAGE_WRENCHES_REQUIRED','扳手不足，可以在补给处购买');if(data.energy<mode.energy)fail(409,'GARAGE_ENERGY_REQUIRED','赛车能量不足');data.wrenches-=mode.wrenches;data.energy-=mode.energy;
    }
    const startedAt=now(),task={trainingId:uuid(),instanceId:car.instanceId,mode:mode.id,startedAt,readyAt:startedAt+mode.durationMs,xp:mode.xp,...(!body.lesson&&pay&&readWallet&&{crystalSpeed:true}),...(body.incident&&{incident:true})};
    selectGarageCar(data,car.instanceId);setTrainingTasks(data,[...tasks,task]);extra.training=task;message='训练开始';
   }else if(['finishTraining','quickFinish','crystalFinish'].includes(body.action)){
    extra=settleTraining(profile,data,body,context);
    if(extra.replayed)return response(profile,data,extra);
   }
   else if(body.action==='buySupply'){
    if(!Number.isSafeInteger(body.quantity)||body.quantity<1||body.quantity>100)fail(400,'GARAGE_QUANTITY','请输入1至100的补给数量');const offers={wrenches:{resource:'wrenches',amount:1,price:R.wrenchPrice},energy:{resource:'energy',amount:R.energyPack,price:R.energyPrice},eggCrystals:{resource:'eggCrystals',amount:1,price:R.crystalPrice}};if(!Object.hasOwn(offers,body.kind))fail(400,'GARAGE_SUPPLY','请选择扳手、能量或蛋晶');const offer=offers[body.kind];charge(profile,offer.price*body.quantity);addResource(data,offer.resource,offer.amount*body.quantity);message='补给已放入车库';
   }else if(body.action==='installToolbox'){
    if(data.equipment)fail(409,'GARAGE_EQUIPMENT_EXISTS','工具箱已经安装');if(data.toolboxes<1)fail(409,'GARAGE_TOOLBOX_REQUIRED','你没有可安装的简易工具箱');data.toolboxes--;data.equipment={id:'simpleToolbox',name:'简易工具箱',installedAt:now(),readyAt:now()+R.equipmentMs};message='工具箱已安装，正在补充能量';
   }else if(body.action==='unlockTire'){
    if(data.tire)fail(409,'GARAGE_TIRE_EXISTS','普通轮胎已经解锁');
    if(!claim(account))fail(409,'GARAGE_GIFT_REQUIRED','请先领取赛车装备');
    if(levelBefore<tire.level)fail(409,'GARAGE_LEVEL_REQUIRED','需要车库 LV'+tire.level);
    if(data.energy<tire.price)fail(409,'GARAGE_ENERGY_REQUIRED','解锁普通轮胎需要 '+tire.price+' 能量');
    const at=now();data.energy-=tire.price;
    data.tire={id:tire.id,name:tire.name,installedAt:at,readyAt:at};
    extra.unlock={id:tire.id,energySpent:tire.price};message='普通轮胎已解锁，点击闪电气泡收取产出';
   }else if(body.action==='collectMachine'){
    const live=context?.sessionId&&getLiveActor?.(account,{sessionId:context.sessionId});
    if(profile.scene!=='garage'||profile.visitOwner!==account||profile.visitTeamId!=null||
       live?.scene!=='garage'||live.owner!==account||live.server!==profile.server||live.teamId!=null)
     fail(409,'GARAGE_MACHINE_ROOM','请回到自己的车库再收取');
    extra.production=collectMachine(data,body,now(),random,recordProduction);
    message='已收取设备产出';
   }else if(body.action==='collectEnergy'||body.action==='collectTire'){
    extra.production=equipmentOutput(data,body.action==='collectTire',atOwnGarage(profile,context));
    message='获得能量+'+extra.production.energy+'，车库经验+'+extra.production.garageXp;
   }else if(['startRally','startChallenge','startCourse','startStation'].includes(body.action)){
    extra.race=startTrack(profile,data,body,context);message=extra.race.mode==='challenge'?'挑战赛开始':'拉力赛开始';
   }else if(body.action==='collectTrackItem'||body.action==='skipTrack'){
    extra=roadAction(profile,data,body,context);
    if(extra.replayed)return response(profile,data,extra);
   }else if(body.action==='rallyBoost'){
    extra=rallyBoost(profile,data,body,context);
    if(extra.replayed)return response(profile,data,extra);
   }else if(body.action==='startRace'){extra.race=startRace(data,owner(data,body.instanceId),body.mode,account);message='比赛开始';}
   else if(body.action==='finishRace')extra=finishRace(profile,data,body.raceId,context);
   else if(body.action==='abandonRace'){
    if(!racing(data)||data.race.raceId!==body.raceId)fail(404,'GARAGE_RACE_NOT_FOUND','当前没有这场比赛');data.race.status='abandoned';data.race.endedAt=now();delete data.rallyTask;message='已退出比赛';
   }else if(['claimTrainingLesson','startRaceLesson','tapRaceBubble','claimRaceLesson'].includes(body.action)){
    extra=lessonStep(data,account,body);message=extra.message||'比赛教学进行中';
   }else if(body.action==='tutorialNext'){
    if(!Number.isSafeInteger(body.index)||body.index!==data.tutorial.dialogueIndex||body.index<0||body.index>3)fail(409,'GARAGE_TUTORIAL_STEP','教学对白已经变化，请刷新');if(body.index===1&&!claim(account))fail(409,'GARAGE_GIFT_REQUIRED','请先领取赛车装备');data.tutorial.dialogueIndex++;message='继续了解小车玩法';
   }else if(body.action==='skipTutorial'){data.tutorial.skipped=true;message='已关闭教学提示，可在小车攻略继续查看';}
   const levelUp=levelChange(levelBefore,data);if(levelUp)extra.levelUp=levelUp;data.version=2;write(account,data);persist(profile);return response(profile,data,{message,...extra});
  });
 }
 // Only server business modules use this bridge inside their own transaction.
 // Internal only: the gift calendar owns the transaction and receipt.
 function grantGarageGift(account,items){
  const data=read(account);
  for(const {id,quantity} of items)addResource(data,id,quantity);
  write(account,data);
 }
 const garageWorkshopBridge=Object.freeze({read,write,view,claimed:claim,requireIdle,friendCharmCase,isGaragePkBusy,
  takeMachine:(data,body,time)=>collectMachine(data,body,time,random,recordProduction)});
 return{grantGarageGift,garageCatalog,getGarage,getGarageRanks,getGarageHeroes,garageAction,getGarageCarSnapshot,requireGaragePkIdle,garageWorkshopBridge,garagePkBridge:Object.freeze({read,write,finishGuns:guns.finishPk})};
}
