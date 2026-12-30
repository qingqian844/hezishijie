import {randomUUID} from 'node:crypto';
import {ApiError,requireAccount} from './auth.mjs';
import {CROPS,FARM_SEEDS,priorPlantingSeed,FURNITURE,SEED_RECIPES,LIFE_RULES as RULES,PRINCE_SOFA,WISH_BATH,PANDA_SOFA,SWEET_VANITY,placeableFurniture,lifeCatalog} from './life-catalog.mjs';
import {RICE_ID,RICE_MULTI_ID,OLD_MULTI,rememberRice,ricePrice,takeProduce,addProduce,saleTerms,isLegacyRice} from './farm-rice.mjs';
import {FARM_SEED_RULES} from './farm-seed-catalog.mjs';
import {ordinarySeedSourceByProductId} from './farm-ordinary-seed-source.mjs';
import {firstMarketOrdinarySeedSourceByProductId} from './farm-first-market-source.mjs';
import {homeGrowth,firstDecoration,recordHomeLevel} from './home-growth.mjs';
import {springFurniture} from './spring-furniture.mjs';
import {galaFurniture} from './gala-furniture.mjs';
import {sprintCup} from './sprint-cups.mjs';
import {BOX_RECORD_PRIZE} from './box-record-prize.mjs';
import {patternFurniture,PATTERN_FURNITURE} from './home-model-catalog.mjs';
import {craftRibbons} from './sports-season.mjs';
import {envoyFurniture} from './video-furniture.mjs';
import {createModelHouse,workshopView} from './home-model-store.mjs';
import {createModelSet} from './home-model-set.mjs';
import {createHomeCheckout,giftAddress} from './home-checkout.mjs';
import {createHomeGiftInbox} from './home-gift-inbox.mjs';
import {createHomeThemeStore} from './home-theme-store.mjs';
import {createFarmDeliveryStore} from './farm-delivery-store.mjs';
import {createFarmProgressStore} from './farm-progress-store.mjs';
import {createFarmSunlightStore} from './farm-sunlight-store.mjs';
import {createFarmWaterSaving} from './farm-water-saving.mjs';
import {createFarmWaterStore} from './farm-water-store.mjs';
import {createFarmSaleStore} from './farm-sale-store.mjs';
import {createFarmBoostStore} from './farm-boost-store.mjs';
import {FARM_BOOST_RULES} from './farm-boost-catalog.mjs';
import {createFarmFlipStore} from './farm-flip-store.mjs';
import {createFarmSowStore,farmSowClock} from './farm-sow-store.mjs';
import {futureFarmGrowthRules,farmBalanceForPlot,farmRecipeQuotes} from './farm-balance-catalog.mjs';
import {createSpiritBrewing} from './spirit-brewing.mjs';
import {createPumpkinBasket,PUMPKIN_ACTIONS} from './farm-pumpkin-basket.mjs';
import {createWishBox} from './wish-box.mjs';
import {createFarmPrince} from './farm-prince.mjs';
import {CENTER_ACTIONS,centerView,createSeedCenter} from './farm-seed-center.mjs';
import {createStarStudy,starView,STAR_ACTIONS} from './farm-star-study.mjs';
import {createFarmSupplyStore,grantAugustGrowth,grantSaleGrowth,suppliesView,SUPPLY_ACTIONS} from './farm-supply-store.mjs';
import {FRIEND_CARE_ACTIONS,createFarmFriendCare,tendPlant} from './farm-friend-care.mjs';
import {createFarmFriendGifts} from './farm-friend-gifts.mjs';
import {createFarmNeighbors} from './farm-neighbors.mjs';
import {createFarmActivity} from './farm-activity.mjs';
import {createFarmPollen,butterflyKind,butterflyHouse,checkHome as checkButterflyHome,pollenStock,FARM_POLLEN} from './farm-pollen-store.mjs';
import {videoHouse,videoButterflyOrder,checkVideoPrice,checkVideoReceipt} from './farm-video-butterflies.mjs';
import {createFarmYam} from './farm-yam.mjs';
import {createFarmGreen,GREEN_ACTIONS} from './farm-green.mjs';
import {cabinSeed,DEER_ACTIONS,createFarmDeer,pickCabins,CABIN_SEED} from './farm-deer.mjs';
import {fortuneSeed,createFortuneGarden,pickFortune} from './farm-fortune.mjs';
import {createTalentGarden,talentSeed,recordTalentProduce} from './farm-talent-seeds.mjs';
import {createFarmLessons} from './farm-lesson-store.mjs';

const fail = (status,code,message) => {throw new ApiError(status,code,message);};
const cropById = id => cabinSeed(id) || fortuneSeed(id) || talentSeed(id) || CROPS.find(item=>item.id===id) || fail(404,'CROP_NOT_FOUND','请选择农场里的种子');
const seedById = id => cabinSeed(id) || fortuneSeed(id) || talentSeed(id) || FARM_SEEDS.find(item=>item.id===id) || fail(404,'SEED_NOT_FOUND','请选择农场里的种子');
function selectedSeed(body){
  if(Object.hasOwn(body,'seedId')){
    if(Object.hasOwn(body,'cropId'))fail(400,'INVALID_SEED_SELECTION','请只选择一种种子身份');
    return seedById(body.seedId);
  }
  // The older product-key request can select only the ordinary seed.
  cropById(body.cropId);return seedById(body.cropId);
}
const furnitureById = id => FURNITURE.find(item=>item.id===id) || fail(404,'FURNITURE_NOT_FOUND','家具不存在');
const specialPiece=id=>id===BOX_RECORD_PRIZE.id?BOX_RECORD_PRIZE:patternFurniture(id)||sprintCup(id)||galaFurniture(id)||springFurniture(id)||(id===PRINCE_SOFA.id?PRINCE_SOFA:id===WISH_BATH.id?WISH_BATH:id===PANDA_SOFA.id?PANDA_SOFA:id===SWEET_VANITY.id?SWEET_VANITY:undefined);
const placeableById=id=>placeableFurniture(id)||fail(404,'FURNITURE_NOT_FOUND','家具不存在');
function fields(body,allowed) {
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!allowed.includes(key)))fail(400,'UNKNOWN_FIELD','请求包含不允许修改的字段');
}
function quantity(value=1) {
  if(!Number.isSafeInteger(value)||value<1||value>RULES.maxQuantity)fail(400,'INVALID_QUANTITY',`数量必须是 1 至 ${RULES.maxQuantity} 的整数`);
  return value;
}
const identity = profile => ({account:profile.account,name:profile.name});
const emptyPlot = id => ({id,cropId:null,plantedAt:null,readyAt:null,watered:false,sunned:false,growthRules:null,boostBonus:0,boostAttempts:0});
export const EPISODE2_ORDINARY_SEED_MIGRATION_ID='episode2-ordinary-seeds-growth-v1';
export const EPISODE2_FIRST_MARKET_SEED_MIGRATION_ID='episode2-first-market-ordinary-growth-v1';
export const EPISODE2_MUSICFLOWER_SEED_MIGRATION_ID='episode2-musicflower-growth-v1';
function growthRules(crop,legacy=false){
  if(crop.variant==='multi')return {version:4,seedId:crop.id,cropId:crop.cropId,variant:'multi',growthMs:crop.growthMs,yield:crop.yield,expectedYield:crop.expectedYield??null,xp:crop.xp,
    careReduction:FARM_SEED_RULES.multiCareReduction,careYieldBonus:1,careWaterYieldBonus:FARM_SEED_RULES.multiCareWaterYieldBonus,careSunYieldBonus:FARM_SEED_RULES.multiCareSunYieldBonus,reconstructed:true};
  const strawberry=crop.id==='22000002',cotton=crop.id==='22000001',potato=crop.id==='22000003',noYieldBonus=strawberry&&!legacy;
  return {version:legacy?1:strawberry?3:2,growthMs:legacy&&(cotton||potato)?90000:legacy&&strawberry?45000:crop.growthMs,
    yield:legacy&&(cotton||strawberry)?2:crop.yield,expectedYield:legacy?null:crop.expectedYield??crop.yield,xp:legacy&&cotton?8:legacy&&strawberry?5:crop.xp,
    careReduction:RULES.careReduction,careYieldBonus:noYieldBonus?0:RULES.careYieldBonus,careWaterYieldBonus:noYieldBonus?0:1,careSunYieldBonus:noYieldBonus?0:!legacy&&cotton?2:1};
}
function levelFor(xp) {let level=1;for(let i=1;i<RULES.xpLevels.length;i++)if(xp>=RULES.xpLevels[i])level=i+1;return level;}

// Box paper 246/247 (2013). In the local replay the same Shanghai dates
// repeat annually. Only the actual time of a harvest determines the bonus.
function mayDayHarvest(time){
  const hour=3600000,local=new Date(time+8*hour);
  const date=(local.getUTCMonth()+1)*100+local.getUTCDate();
  if(date<425||date>501)return null;
  const day=Math.floor((time+8*hour)/86400000)*86400000-8*hour;
  const windows=[[13,16],[18,20]].map(([a,b])=>({start:day+a*hour,end:day+b*hour}));
  return {day,windows,active:windows.some(w=>time>=w.start&&time<w.end)};
}

export function createLifeStore({advanceSprintFive,talent,isDeploymentDraining,rescueHarvest,grantPrinceEgg,princeEggStatus,activeTrial,season,getLiveActor,homeMarket,db,one,run,transaction,now,requireProfile,persist,missionHooks,purchaseBoxCrystalItem,getBoxCrystals,resolveVisit,boostRandomIndex,flipRandomIndex}) {
  const themes=createHomeThemeStore({db,one,run,transaction,now,requireProfile,persist,missionHooks,purchaseBoxCrystalItem});
  db.exec(`CREATE TABLE IF NOT EXISTS farms(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,data TEXT NOT NULL CHECK(json_valid(data)),updated_at INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS homes(account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,data TEXT NOT NULL CHECK(json_valid(data)),updated_at INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS home_level_events(
      id INTEGER PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      level INTEGER NOT NULL CHECK(level BETWEEN 2 AND 100),created_at INTEGER NOT NULL,
      UNIQUE(account,level)) STRICT;
    CREATE TABLE IF NOT EXISTS home_gifts(id TEXT PRIMARY KEY,sender TEXT NOT NULL REFERENCES users(account),recipient TEXT NOT NULL REFERENCES users(account),sender_name TEXT NOT NULL,recipient_name TEXT NOT NULL,item_id TEXT NOT NULL,item_name TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity>0),message TEXT NOT NULL,created_at INTEGER NOT NULL,read_at INTEGER) STRICT;
    CREATE INDEX IF NOT EXISTS home_gifts_recipient ON home_gifts(recipient,created_at);
    CREATE TABLE IF NOT EXISTS farm_breeding(id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,recipe_id TEXT NOT NULL,input_id TEXT NOT NULL,input_quantity INTEGER NOT NULL,result_id TEXT NOT NULL,result_quantity INTEGER NOT NULL,crystal_cost INTEGER NOT NULL,started_at INTEGER NOT NULL,ready_at INTEGER NOT NULL,collected_at INTEGER) STRICT;
    CREATE INDEX IF NOT EXISTS farm_breeding_owner ON farm_breeding(account,collected_at);
    CREATE TABLE IF NOT EXISTS farm_butterflies(id TEXT PRIMARY KEY,sender TEXT NOT NULL REFERENCES users(account),recipient TEXT NOT NULL REFERENCES users(account),created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS farm_butterflies_recipient ON farm_butterflies(recipient,expires_at);
    CREATE INDEX IF NOT EXISTS farm_butterflies_sender ON farm_butterflies(sender,created_at);
    CREATE TABLE IF NOT EXISTS farm_receipts(id TEXT PRIMARY KEY,actor TEXT NOT NULL REFERENCES users(account),owner TEXT NOT NULL REFERENCES users(account),action TEXT NOT NULL,crystal_delta INTEGER NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),created_at INTEGER NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS farm_receipts_actor ON farm_receipts(actor,created_at);
    CREATE TABLE IF NOT EXISTS farm_data_migrations(id TEXT PRIMARY KEY,version INTEGER NOT NULL CHECK(version>0),applied_at INTEGER NOT NULL CHECK(applied_at>=0)) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS farm_scored_harvest ON farm_receipts(
      actor,json_extract(detail,'$.sports.plot'),json_extract(detail,'$.sports.plantedAt'))
      WHERE action='harvest' AND json_type(detail,'$.sports')='object';
    CREATE UNIQUE INDEX IF NOT EXISTS farm_summer_harvest ON farm_receipts(
      actor,json_extract(detail,'$.summer.plot'),json_extract(detail,'$.summer.plantedAt'))
      WHERE action='harvest' AND json_extract(detail,'$.summer.kind')='ties';
    CREATE UNIQUE INDEX IF NOT EXISTS farm_breed_request_nonce ON farm_receipts(actor,json_extract(detail,'$.requestId'))
      WHERE action='breed' AND json_type(detail,'$.requestId')='text';`);
  // Backfill the pre-update plants once, under the same write lock as the
  // marker. Future missing snapshots must use the new catalog, not these old
  // durations. Do not infer a duration from already-shortened readyAt values.
  transaction(()=>{
    if(one('SELECT id FROM farm_data_migrations WHERE id=?',EPISODE2_ORDINARY_SEED_MIGRATION_ID))return;
    const time=now();farmSowClock(time);
    for(const row of db.prepare('SELECT account,data FROM farms ORDER BY account').all()){
      const data=JSON.parse(row.data);let changed=false;
      for(const plot of Array.isArray(data.plots)?data.plots:[]){
        if(!plot||plot.growthRules!=null)continue;
        const fact=ordinarySeedSourceByProductId(plot.cropId);
        if(!fact||(plot.seedId!=null&&plot.seedId!==fact.productId))continue;
        const hasSeedId=plot.seedId!=null,seed=priorPlantingSeed(plot.cropId)??cropById(plot.cropId);
        plot.growthRules=growthRules({...seed,growthMs:fact.oldLocalGrowthMs},!hasSeedId);changed=true;
      }
      // Keep the saved timestamps, wallet, stock, care flags and ledgers. This
      // startup migration only adds the missing growthRules field.
      if(changed)run('UPDATE farms SET data=? WHERE account=?',JSON.stringify(data),row.account);
    }
    run('INSERT INTO farm_data_migrations(id,version,applied_at) VALUES(?,1,?)',EPISODE2_ORDINARY_SEED_MIGRATION_ID,time);
  });
  // This later source update has its own marker: an already-applied six-seed
  // migration must not suppress it. Only rows that exist before this startup
  // are eligible. Preserve prior rule snapshots; never estimate the base
  // duration from readyAt/plantedAt, which may already include care reductions.
  transaction(()=>{
    if(one('SELECT id FROM farm_data_migrations WHERE id=?',EPISODE2_FIRST_MARKET_SEED_MIGRATION_ID))return;
    const time=now();farmSowClock(time);
    for(const row of db.prepare('SELECT account,data FROM farms ORDER BY account').all()){
      const data=JSON.parse(row.data);let changed=false;
      for(const plot of Array.isArray(data.plots)?data.plots:[]){
        if(!plot||plot.growthRules!=null)continue;
        const fact=firstMarketOrdinarySeedSourceByProductId(plot.cropId);
        if(!fact||(plot.seedId!=null&&plot.seedId!==fact.productId))continue;
        plot.growthRules={...fact.oldLocalSnapshots[plot.seedId==null?'withoutSeedId':'ordinarySeedId']};changed=true;
      }
      if(changed)run('UPDATE farms SET data=? WHERE account=?',JSON.stringify(data),row.account);
    }
    run('INSERT INTO farm_data_migrations(id,version,applied_at) VALUES(?,1,?)',EPISODE2_FIRST_MARKET_SEED_MIGRATION_ID,time);
  });
  // Formal r25 already has both earlier markers. This independent marker must
  // preserve its pre-update musicflower plants even when those migrations skip.
  // Keep complete snapshots and the stored clocks; never derive base growth
  // from readyAt-plantedAt because care may already have shortened that clock.
  transaction(()=>{
    if(one('SELECT id FROM farm_data_migrations WHERE id=?',EPISODE2_MUSICFLOWER_SEED_MIGRATION_ID))return;
    const time=now();farmSowClock(time);
    const fact=ordinarySeedSourceByProductId('22000050');
    if(!fact?.oldLocalSnapshots)throw new TypeError('Missing musicflower preservation facts');
    for(const row of db.prepare('SELECT account,data FROM farms ORDER BY account').all()){
      const data=JSON.parse(row.data);let changed=false;
      for(const plot of Array.isArray(data.plots)?data.plots:[]){
        if(!plot||plot.cropId!==fact.productId||plot.growthRules!=null||(plot.seedId!=null&&plot.seedId!==fact.productId))continue;
        plot.growthRules={...fact.oldLocalSnapshots[plot.seedId==null?'withoutSeedId':'ordinarySeedId']};changed=true;
      }
      if(changed)run('UPDATE farms SET data=? WHERE account=?',JSON.stringify(data),row.account);
    }
    run('INSERT INTO farm_data_migrations(id,version,applied_at) VALUES(?,1,?)',EPISODE2_MUSICFLOWER_SEED_MIGRATION_ID,time);
  });
  const progress=createFarmProgressStore({db,one,run,transaction});
  const sowing=createFarmSowStore({db,run});
  const neighbors=createFarmNeighbors({one,now,requireProfile,requireFarmRoom,levelFor,getLiveActor,fields});
  const activity=createFarmActivity({db,run,levelFor,now,requireProfile,requireFarmRoom});
  const helpPlant=createFarmFriendCare({db,getLiveActor});
  const friendGifts=createFarmFriendGifts({db,one,getLiveActor});
  const pollen=createFarmPollen({db,one,run,rules:RULES,purchaseBoxCrystalItem,getBoxCrystals,wings:season?.wings});
  const lessons=createFarmLessons({db,run,addSeeds});
  const pumpkin=createPumpkinBasket({db,run,addSeeds,requireFarmRoom,isDeploymentDraining});
  const prince=createFarmPrince({db,one,run,addSeeds,grantPrinceEgg,princeEggStatus});
  const yam=createFarmYam({db,run,getLiveActor,isDeploymentDraining});
  const green=createFarmGreen({db,run,requireFarmRoom,isDeploymentDraining});
  const reindeer=createFarmDeer({db,run,addSeeds,isDeploymentDraining});
  const moneyTrees=createFortuneGarden({db,run,addSeeds,isDeploymentDraining,capacity:RULES.maxCropInventory});
  const garden=createTalentGarden({db,run,addSeeds,isDeploymentDraining});
  const changeCenter=createSeedCenter({db});
  const changeStar=createStarStudy({db,one,run,maxSeeds:RULES.maxCropInventory});
  const changeSupply=createFarmSupplyStore({db,one,run,activeTrial,thaw:sowing.thaw,purchaseBoxCrystalItem,getBoxCrystals,trialLeft:lessons.trialLeft});
  const sunlight=createFarmSunlightStore({db,one,run,getLiveActor});
  const waterPurchases=createFarmWaterStore({db,one,run});
  const waterSaving=createFarmWaterSaving({db,getLiveActor});
  const bulkSales=createFarmSaleStore({db,one,run,crops:CROPS,rules:RULES});
  const boosts=createFarmBoostStore({db,one,run,isUnlocked:(data,plot)=>plot.id<data.plotBeds.length,...(boostRandomIndex?{randomIndex:boostRandomIndex}:{})});
  const deliveries=createFarmDeliveryStore({unity:season?.unity,requireFarmRoom,db,one,run,transaction,now,requireProfile,persist,readFarm,saveFarm,farmView,missionHooks});
  const flips=createFarmFlipStore({readHome,grantMaterials:grantDreamMaterials,activeTrial,db,one,run,transaction,now,requireProfile,persist,readFarm,saveFarm,farmView,purchaseBoxCrystalItem,getBoxCrystals,...(flipRandomIndex?{randomIndex:flipRandomIndex}:{})});

  // Plot IDs key existing planting/boost histories. Ground positions are a
  // separate, append-only selection so moving the fifth bed never resets a timer.
  function normalizeBeds(data){
    const rules=RULES.plotExpansion;
    if(data.plotBeds===undefined){
      // Freeze previously accessible ground once, including any occupied slot.
      const last=data.plots.findLastIndex(plot=>plot.cropId||RULES.plotLevels[plot.id]<=levelFor(data.xp));
      data.plotBeds=Array.from({length:Math.max(last+1,rules.initial)},(_,id)=>id);
    }
    const ids=data.plotBeds;
    if(!Array.isArray(ids)||ids.length<rules.initial||ids.length>RULES.plotLevels.length||
      new Set(ids).size!==ids.length||ids.some((id,i)=>!Number.isSafeInteger(id)||id<0||id>=rules.beds||i<rules.initial&&i!==id)||
      data.plots.some((plot,i)=>plot.id!==i||i>=ids.length&&plot.cropId))fail(409,'FARM_DATA_INVALID','种植盆位置资料无效');
  }
  function nextPlot(data){
    const plot=data.plotBeds.length;
    return plot>=RULES.plotLevels.length?null:{plot,level:RULES.plotLevels[plot],cost:RULES.plotExpansion.cost};
  }
  function readFarm(account,time) {
    farmSowClock(time);
    const row=one('SELECT data FROM farms WHERE account=?',account);
    const data=row?JSON.parse(row.data):{xp:0,water:RULES.resourceInitial,sun:RULES.resourceInitial,resourceAt:time,seeds:{},produce:{},plots:RULES.plotLevels.map((_,id)=>emptyPlot(id))};
    rememberRice(data);
    normalizeBeds(data);
    if(data.magicCrystals===undefined)data.magicCrystals=0;
    if(!Number.isSafeInteger(data.magicCrystals)||data.magicCrystals<0||data.magicCrystals>RULES.maxCrystals)fail(409,'FARM_DATA_INVALID','农场魔法水晶资料无效');
    if(!Array.isArray(data.butterflies))data.butterflies=[];
    if(!data.tap)data.tap={leaking:true,since:time,nextLeakAt:null,totalClosed:0};
    // Capture the old planting rules without rescaling its persisted readyAt.
    // New planting has its own snapshot, so later catalog edits cannot rewrite
    // an already planted crop's harvest or care effects.
    for(const plot of data.plots)if(plot.cropId&&!plot.growthRules){
      const seed=plot.seedId?seedById(plot.seedId):cropById(plot.cropId);
      const original=seed.id===RICE_MULTI_ID?{...seed,...OLD_MULTI}:priorPlantingSeed(seed.id)??seed;
      plot.growthRules=growthRules(original,!plot.seedId);
    }
    for(const plot of data.plots){
      boosts.normalizePlot(plot);
      if(plot.foodBonus!==undefined&&(!plot.cropId||![1,2].includes(plot.foodBonus)))fail(409,'FARM_SUPPLY_DATA','营养剂资料无效');
      let balance;try{balance=farmBalanceForPlot(plot);}catch{fail(409,'FARM_BALANCE_DATA_INVALID','农场成长规则暂时无法确认');}
      if(balance&&(!Number.isSafeInteger(plot.butterflyReductionMs)||plot.butterflyReductionMs<0||plot.butterflyReductionMs>Math.round(plot.growthRules.growthMs*balance.butterflyMaxReduction)))fail(409,'FARM_BALANCE_DATA_INVALID','作物蝴蝶加速资料无效');
    }
    if(!data.tap.leaking&&Number.isFinite(data.tap.nextLeakAt)&&time>=data.tap.nextLeakAt){data.tap.leaking=true;data.tap.since=data.tap.nextLeakAt;data.tap.nextLeakAt=null;}
    const periods=Math.max(0,Math.floor((time-data.resourceAt)/RULES.resourceRegenMs));
    // Purchases and pickups can be banked beyond the free regeneration
    // ceiling. Never truncate an existing paid balance on the next timer tick.
    const cap=RULES.resourceRegenMax;
    if(data.water>=cap&&data.sun>=cap)data.resourceAt=time;
    else if(periods){
      if(data.water<cap)data.water=Math.min(cap,data.water+periods);
      if(data.sun<cap)data.sun=Math.min(cap,data.sun+periods);
      data.resourceAt+=periods*RULES.resourceRegenMs;
    }
    activity.remember(data);
    return data;
  }
  function saveFarm(account,data,time) {
    rememberRice(data);
    activity.saved(account,data,time);
    run('INSERT INTO farms VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',account,JSON.stringify(data),time);
  }
  // The caller owns the enclosing transaction and receipt.
  function addSeeds(data,seed){
    const id=seedById(seed.id).id,current=data.seeds[id]??0;
    if(!Number.isSafeInteger(current)||current<0||current+quantity(seed.quantity)>RULES.maxCropInventory)
      fail(409,'SEED_CAPACITY','种子仓库已满，请先使用一些种子');
    data.seeds[id]=current+seed.quantity;
  }
  function buySaleGrowth(account,time){
    const data=readFarm(account,time),stock=grantSaleGrowth(data);
    saveFarm(account,data,time);return stock;
  }
  function grantGrowth(account,time){
    const data=readFarm(account,time),stock=grantAugustGrowth(data);
    saveFarm(account,data,time);return stock;
  }
  function grantSeedPack(account,pack,time){
    const data=readFarm(account,time);
    for(const seed of pack)addSeeds(data,seed);
    saveFarm(account,data,time);
  }
  function grantSignInSeeds(account,seed,time){
    grantSeedPack(account,[seed],time);
  }
  // Private bridge for the garage. A quote never creates a farm, advances a
  // crop or marks any tasks. The garage already owns the write transaction.
  const scoopId='22000049',scoopSeed=seedById(scoopId);
  // Spend only already harvested produce. Do not run growth or normalize
  // legacy plot/seed records as a side effect of opening the party.
  function partyProduce(account,ids,spend=0){
    if(!Number.isSafeInteger(spend)||spend<0||(spend&&ids.length!==1))throw TypeError('Invalid harvest quantity');
    const saved=one('SELECT data FROM farms WHERE account=?',account);
    const farm=saved?JSON.parse(saved.data):null;
    return Object.fromEntries(ids.map(id=>{
      const count=farm?.produce?.[id]??0;
      const valid=Number.isSafeInteger(count)&&count>=0&&count<=RULES.maxCropInventory;
      if(spend){
        if(!valid||count<spend)fail(409,'GHOST_PARTY_SHORT','仓库里的收成不够，请先在自己的农场收获。');
        takeProduce(farm,id,spend);
        saveFarm(account,farm,now());
      }
      return [id,valid?count-spend:null];
    }));
  }
  function iceCreamStock(account,spend=0){
    if(!Number.isSafeInteger(spend)||spend<0)throw TypeError('Invalid scoop quantity');
    const saved=one('SELECT data FROM farms WHERE account=?',account);
    const farm=saved?JSON.parse(saved.data):null;
    const stock=farm?.produce?.[scoopId]??0,valid=Number.isSafeInteger(stock)&&stock>=0&&stock<=RULES.maxCropInventory;
    if(spend){
      if(!valid||stock<spend)fail(409,'GARAGE_SCOOPS_REQUIRED','仓库里的冰淇淋球不足，请先去自己的农场收获。');
      farm.produce[scoopId]=stock-spend;
      saveFarm(account,farm,now());
    }
    return {scoops:valid?stock-spend:null,farmLevel:levelFor(farm?.xp??0),seedLevel:scoopSeed.marketLevel??scoopSeed.level};
  }
  function farmView(profile,data,time,viewerAccount=profile.account,friendGift=null) {
    const level=levelFor(data.xp),sowStatus=sowing.view(profile.account,time);
    const starStudy=viewerAccount===profile.account?starView(data,time):undefined;
    const trial=viewerAccount===profile.account?activeTrial?.(profile.account,time):null;
    const seeds={...data.seeds};
    if(viewerAccount!==profile.account)delete seeds[CABIN_SEED.id];
    return {owner:identity(profile),level,xp:data.xp,levelStartXp:RULES.xpLevels[level-1],nextLevelXp:RULES.xpLevels[level]??null,water:data.water,sun:data.sun,resourceMax:RULES.resourceMax,sowing:sowStatus.sowing,
      resourceRegenMax:RULES.resourceRegenMax,
      resourceNextAt:data.water<RULES.resourceRegenMax||data.sun<RULES.resourceRegenMax?data.resourceAt+RULES.resourceRegenMs:null,seeds,produce:{...data.produce},ricePrice:ricePrice(data),saleAllQuote:bulkSales.quote(profile,data,viewerAccount),
      magicCrystals:data.magicCrystals,boostRules:FARM_BOOST_RULES,butterflies:data.butterflies.map(item=>({...item})),tap:{...data.tap},tasks:progress.tasks(profile.account),sunDrops:viewerAccount===profile.account?sunlight.drops(profile.account,time):[],
      supplies:suppliesView(data,time,viewerAccount===profile.account,trial),
      ...(viewerAccount===profile.account?{green:green.view(profile,time),deer:reindeer.view(profile.account,data,time),fortuneGarden:moneyTrees.view(profile.account,data),talentGarden:garden.view(profile.account,data),mayDay:mayDayHarvest(time),...(profile.scene==='farm'&&profile.visitOwner===profile.account&&profile.visitTeamId==null?{pumpkinBasket:pumpkin.view(profile.account,time)}:{}),prince:prince.view(profile,time),starStudy,seedCenter:centerView(data,time,starStudy),challengeTasks:progress.challenges(profile.account,data.xp),lessons:lessons.view(profile.account)}:{}),
      breeding:db.prepare('SELECT * FROM farm_breeding WHERE account=? AND collected_at IS NULL ORDER BY started_at,id').all(profile.account).map(row=>({id:row.id,recipeId:row.recipe_id,inputId:row.input_id,inputQuantity:row.input_quantity,resultId:row.result_id,resultQuantity:row.result_quantity,crystalCost:row.crystal_cost,startedAt:row.started_at,readyAt:row.ready_at,ready:time>=row.ready_at})),
      visitors:pollen.visitors(profile.account,time,actor=>identity(requireProfile(actor))),
      ...(viewerAccount===profile.account?{pollen:{...pollen.view(profile.account,data,time,level,trial),videoHouse:videoHouse(profile,data,time,level,trial,RULES.xpLevels.length),...season?.wings?.farm(profile.account,time)}}:{}),
      ...(friendGift?{friendGift}:{}),
      nextPlot:viewerAccount===profile.account?nextPlot(data):null,
      plots:data.plots.map(plot=>{const ready=!!plot.cropId&&time>=plot.readyAt;const progress=plot.cropId?Math.max(0,Math.min(1,(time-plot.plantedAt)/Math.max(1,plot.readyAt-plot.plantedAt))):0;return {...plot,...(isLegacyRice(plot)?{riceLegacy:true}:{}),...boosts.plotView(profile,data,plot,viewerAccount,time),...sowStatus.plot(plot.id),baseYield:plot.cropId?plot.growthRules.yield:null,expectedYield:plot.cropId?plot.growthRules.expectedYield??null:null,bed:data.plotBeds[plot.id]??null,unlocked:plot.id<data.plotBeds.length,unlockLevel:RULES.plotLevels[plot.id],ready,needsWater:!!plot.cropId&&!plot.watered&&!ready,needsSun:!!plot.cropId&&!plot.sunned&&!ready,stage:ready?2:progress>=.45?1:0,progress};})};
  }
  function getFarm(account,owner=account,context) {
    return transaction(()=>{
      const profile=requireProfile(account),self=owner===account;
      const ownerProfile=self?profile:requireProfile(requireAccount(owner));
      const time=now(),data=readFarm(ownerProfile.account,time),viewer=self?data:readFarm(account,time);
      if(!self&&context?.sessionId)friendFarm(account,owner);
      sunlight.ensureDrop(profile,time,ownerProfile.account,context);
      saveFarm(ownerProfile.account,data,time);
      return {farm:farmView(ownerProfile,data,time,profile.account,friendGifts.view(profile,ownerProfile.account,viewer,time)),
        viewerResources:viewerResources(viewer,profile,ownerProfile.account,time),serverTime:time,profile,readOnly:!self};
    });
  }
  function viewerResources(data,profile,owner,time){
    const visit=owner&&yam.view(profile,owner,data,time);
    return {water:data.water,sun:data.sun,magicCrystals:data.magicCrystals,
      butterflies:data.butterflies.map(item=>({...item})),...(visit?{yam:visit}:{}),
      // 拜访期间只补访客本人的剩余次数，好友的花粉记录仍留在自家农场。
      ...(profile&&owner&&owner!==profile.account?{releasesLeft:pollen.left(profile.account,time),
        ...pollen.calendar(profile.account,time),waterSaving:waterSaving.view(profile.account,owner),
        ...(profile.scene==='farm'&&profile.visitOwner===owner&&profile.visitTeamId==null?
          {visitSun:{owner,server:profile.server,drops:sunlight.visitDrops(profile.account,owner,profile.server,time)}}:{})}:{})};
  }
  function friendFarm(account,owner){
    const target=requireAccount(owner);if(target===account)fail(400,'BUTTERFLY_SELF','请到已接受好友的农场放飞蝴蝶');
    if(typeof resolveVisit!=='function')fail(403,'VISIT_FORBIDDEN','需要已接受的好友才能协助农场');
    resolveVisit(account,target,'farm');return requireProfile(target);
  }
  const previousHarvest=db.prepare(`SELECT id,detail FROM farm_receipts
    WHERE action='harvest' AND json_type(detail,'$.sports')='object' AND actor=?
      AND json_extract(detail,'$.sports.plot')=? AND json_extract(detail,'$.sports.plantedAt')=?`);
  const previousSummer=db.prepare(`SELECT id,detail FROM farm_receipts
    WHERE action='harvest' AND json_extract(detail,'$.summer.kind')='ties' AND actor=?
      AND json_extract(detail,'$.summer.plot')=? AND json_extract(detail,'$.summer.plantedAt')=?`);
  function inFarmRoom(profile,context){
    const {account,server}=profile;
    const actor=context?.sessionId&&getLiveActor?.(account,{sessionId:context.sessionId});
    return profile.scene==='farm'&&profile.visitOwner===account&&profile.visitTeamId==null&&
      actor?.scene==='farm'&&actor.server===server&&actor.owner===account&&actor.teamId==null;
  }
  function requireFarmRoom(profile,context,action='收获',code='SPORTS_FARM_ROOM'){
    if(!inFarmRoom(profile,context))fail(409,code,'请回到自己的农场，等场景同步后再'+action+'。');
  }
  function priorSummon(account,requestId){
    if(typeof requestId!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(requestId))
      fail(400,'BUTTERFLY_REQUEST','请重新确认本次召唤');
    return one(`SELECT id,owner,created_at,crystal_delta,detail FROM farm_receipts
      WHERE actor=? AND action='summonButterfly' AND json_extract(detail,'$.requestId')=?`,account,requestId);
  }
  // 只核本人旧单。即使同页的第一次请求仍在路上，此处也不会补召或另写流水。
  function checkSummon(account,body,context){
    fields(body,['action','kind','requestId']);
    if(Object.keys(body).length!==3)fail(400,'BUTTERFLY_REQUEST','请带上原来的蝶种和召唤单号');
    const profile=requireProfile(account);
    requireFarmRoom(profile,context,'核对召唤单','BUTTERFLY_ROOM');
    const {action,requestId}=body,kind=butterflyKind(body.kind).id;
    const result={action,account,scene:profile.scene,server:profile.server,kind,requestId};
    const video=action==='checkVideoButterfly';
    if(video)result.mode='video';
    const row=priorSummon(account,requestId);
    if(!row)return {...result,found:false};
    const saved=JSON.parse(row.detail),b=saved?.butterfly;
    if(video)return {...result,found:true,replayed:true,...checkVideoReceipt(row,saved,account,kind,requestId)};
    if(saved?.mode==='video')fail(409,'BUTTERFLY_CONFLICT','请按录像版核对这张召唤单。');
    const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s);
    if(row.owner!==account||!uuid(row.id)||!uuid(b?.id)||!Number.isSafeInteger(row.created_at)||
       row.created_at<0||b.createdAt!==row.created_at||saved.requestId!==requestId||
       saved.cost!==RULES.butterflyCost||row.crystal_delta!==-saved.cost||!FARM_POLLEN.kinds.some(k=>k.id===b.kind))
      fail(409,'BUTTERFLY_RECEIPT','原召唤单需要核对，请勿重复召唤');
    if(b.kind!==kind)fail(409,'BUTTERFLY_CONFLICT','本次召唤已选择其他蝴蝶');
    return {...result,found:true,receiptId:row.id,butterfly:{id:b.id,kind,createdAt:b.createdAt},cost:saved.cost,replayed:true};
  }
  function farmAction(account,body,context) {
    // Read the original sale before the ordinary write dispatcher. No
    // transaction, new sale, mission, inventory or saved profile update.
    if((body?.action==='sell'||body?.action==='sellAll')&&Object.hasOwn(body,'checkOnly')){
      fields(body,['action','requestId','quoteHash','checkOnly',...(body.action==='sell'?['cropId','quantity']:[])]);
      const profile=requireProfile(account);
      if(!inFarmRoom(profile,context))fail(403,'FARM_SALE_ROOM','请回到自己的农场，等场景同步后再核对出售单。');
      const receipt=bulkSales.check(profile,body);
      const time=now(),data=readFarm(account,time);
      return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...receipt};
    }
    if(body?.action==='checkSummonButterfly'||body?.action==='checkVideoButterfly')return checkSummon(account,body,context);
    // 两版共用旧召唤账、库存和幂等编号，录像版须先核实完整的确认表单。
    const video=body?.action==='summonVideoButterfly'?videoButterflyOrder(body,account):null;
    if(video)body={action:'summonButterfly',kind:video.kind,requestId:video.requestId};
    const keys={yamStone:['action','server','owner','round','kind','quantity','quoteHash','requestId','confirmed'],
      ...FRIEND_CARE_ACTIONS,...PUMPKIN_ACTIONS,...GREEN_ACTIONS,...DEER_ACTIONS,...SUPPLY_ACTIONS,...STAR_ACTIONS,...CENTER_ACTIONS,fortuneBag:['action','bagId','currency','unitPrice','round','offerVersion','server','requestId','confirmed'],talentSeed:['action','cropId','currency','unitPrice','round','offerVersion','server','requestId','confirmed'],princeSeeds:['action','day'],princeGift:['action','offerVersion','confirmed'],princeEgg:['action','speciesId','offerVersion','confirmed'],openButterflySlot:['action','slot','requestId','currency','unitPrice'],lessonStep:['action','courseId','step'],openPlot:['action','plot','bed'],buy:['action','cropId','seedId','quantity'],sell:['action','cropId','quantity','quoteHash','requestId'],sellAll:['action','requestId','quoteHash'],sow:['action','plot','cropId','seedId'],remove:['action','plot','cropId','plantedAt'],water:['action','plot','cropId','plantedAt'],sun:['action','plot','cropId','plantedAt'],harvest:['action','plot','cropId','plantedAt'],breed:['action','recipeId','pricingVersion','quoteHash','requestId','confirmPollen'],collectBreed:['action','jobId'],summonButterfly:['action','kind','requestId'],collectPollen:['action','butterflyId'],slowButterfly:['action','butterflyId'],friendGift:['action','owner','day'],butterfly:['action','butterflyId','owner'],closeWater:['action','owner','server','round','requestId'],claimTask:['action','taskId'],collectSun:['action','dropId'],collectVisitSun:['action','dropId','owner','server'],buyWater:['action','quantity','requestId'],boost:['action','plot','requestId','cropId','plantedAt','check']};
    fields(body,['action','server','bagId','courseId','check','step','plot','bed','cropId','seedId','plantedAt','quantity','recipeId','jobId','butterflyId','kind','owner','day','sownToday','slot','speciesId','offerVersion','confirmed','studyVersion','studyId','round','taskId','dropId','requestId','quoteHash','pricingVersion','confirmPollen','supplyId','unitPrice','currency','trialUntil','leaseUntil']);
    if(typeof body.action!=='string'||!Object.hasOwn(keys,body.action))fail(400,'INVALID_FARM_ACTION','请选择农场操作');fields(body,keys[body.action]);
    if(body.action==='boost'){
      // A lookup never opens a write transaction, even if the first tap is still in flight.
      const perform=()=>{
        const profile=requireProfile(account),time=now(),data=readFarm(account,time);
        const result=boosts.boost(profile,data,body,time);
        if(!result.replayed){persist(profile);saveFarm(account,data,time);}
        return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...result};
      };
      return boosts.readOnly(body)?perform():transaction(perform);
    }
    return transaction(()=>{
      const profile=requireProfile(account),time=now(),data=readFarm(account,time),level=levelFor(data.xp),receiptId=randomUUID();let detail={},message,otherProfile=null,otherData=null,crystalDelta=0,hook=null;
      if(body.action==='yamStone'){
        otherProfile=friendFarm(account,body.owner);
        otherData=readFarm(otherProfile.account,time);
        const trade=yam.trade(profile,context,body,data,time,receiptId);
        if(!trade.replayed){persist(profile);saveFarm(account,data,time);}
        return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data,profile,body.owner,time),
          targetFarm:farmView(otherProfile,otherData,time,account,friendGifts.view(profile,body.owner,data,time)),
          serverTime:time,...trade};
      }
      if(body.action==='lessonStep'){
        const result=lessons.advance(profile,data,body,time);
        // Partial steps are tiny receipts. Do not rewrite farms or broadcast
        // a profile each time the player follows a teaching prompt.
        const info={...result,actor:account,server:profile.server,serverTime:time};
        if(body.step!=='finish')return info;
        if(!result.replayed)saveFarm(account,data,time);
        return {...info,farm:farmView(profile,data,time),viewerResources:viewerResources(data)};
      }
      if(body.action==='princeEgg'||body.action==='princeGift'){
        const gift=body.action==='princeGift';
        requireFarmRoom(profile,context,gift?'兑换南瓜车沙发':'兑换精灵蛋','PRINCE_ROOM');
        const result=(gift?prince.gift:prince.exchange)(profile,data,body,time,receiptId);
        if(!result.replayed){persist(profile);saveFarm(account,data,time);}
        return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...result};
      }
      if(body.action==='pumpkinSeeds'){
        const result=pumpkin.claim(profile,context,data,body,time,receiptId);
        if(!result.replayed)saveFarm(account,data,time);
        return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...result};
      }
      if(body.action==='princeSeeds'){
        requireFarmRoom(profile,context,'领取王子送的种子','PRINCE_ROOM');
        const result=prince.claim(profile,data,body,time,receiptId);
        if(!result.replayed)saveFarm(account,data,time);
        return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...result};
      }
      if(body.action==='openButterflySlot'){
        requireFarmRoom(profile,context,'开启蝶位','BUTTERFLY_ROOM');
        const result=pollen.openSlot(profile,data,body,level,time,receiptId);
        if(!result.replayed)saveFarm(account,data,time);
        return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...result};
      }
      if(body.action==='greenHat'){
        const result=green.exchange(profile,context,body,time,receiptId);
        if(!result.replayed)persist(profile);
        return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...result};
      }
      const deer=Object.hasOwn(DEER_ACTIONS,body.action);
      if(deer||body.action==='talentSeed'||body.action==='fortuneBag'){
        const fortune=body.action==='fortuneBag';
        if(deer)requireFarmRoom(profile,context,'帮助麋鹿','FARM_DEER_ROOM');
        else requireFarmRoom(profile,context,fortune?'兑换摇钱树福袋':'兑换达人种子',fortune?'FARM_FORTUNE_ROOM':'TALENT_SEED_ROOM');
        const result=(deer?reindeer:fortune?moneyTrees:garden).exchange(profile,data,body,time,receiptId);
        if(!result.replayed)saveFarm(account,data,time);
        return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...result};
      }
      if(Object.hasOwn(CENTER_ACTIONS,body.action)){
        requireFarmRoom(profile,context,'使用种子培育中心','SEED_STUDY_ROOM');
        const result=changeCenter(profile,data,body,time,receiptId);
        if(!result.replayed){
          if(body.action==='startSeedStudy')persist(profile);
          saveFarm(account,data,time);
        }
        return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...result};
      }
      if(Object.hasOwn(STAR_ACTIONS,body.action)){
        requireFarmRoom(profile,context,'培育满天星','STAR_STUDY_ROOM');
        const result=changeStar(profile,data,body,time,receiptId);
        if(!result.replayed){
          if(body.action==='startStarStudy')persist(profile);
          saveFarm(account,data,time);
        }
        return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...result};
      }
      if(Object.hasOwn(SUPPLY_ACTIONS,body.action)){
        if(body.action==='claimPark')requireFarmRoom(profile,context,'领取乐园背景','FARM_PARK_ROOM');
        const result=changeSupply(profile,data,body,time,level);
        if(!result.replayed){
          if(body.action==='buySupply'&&body.currency==='coins')persist(profile);
          saveFarm(account,data,time);
        }
        return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...result};
      }
      if(body.action==='claimTask'){
        const result=progress.claimTask(profile,data,body.taskId,time);persist(profile);saveFarm(account,data,time);
        return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...result};
      }
      if(body.action==='collectSun'||body.action==='collectVisitSun'){
        const visiting=body.action==='collectVisitSun';
        if(visiting){
          otherProfile=friendFarm(account,body.owner);otherData=readFarm(otherProfile.account,time);
        }
        const result=sunlight.collect(profile,data,body.dropId,time,visiting?body:null,context);
        if(!result.replayed){
          // Existing task and challenge receipts are for work at home.
          if(!visiting)progress.recordSunPickup(profile,{receiptId:result.receiptId,time,xp:data.xp});
          persist(profile);saveFarm(account,data,time);
        }
        return {profile,farm:farmView(profile,data,time),
          viewerResources:viewerResources(data,profile,otherProfile?.account,time),
          ...(otherProfile?{targetFarm:farmView(otherProfile,otherData,time,account,friendGifts.view(profile,otherProfile.account,data,time))}:{}),
          serverTime:time,...result};
      }
      if(body.action==='buyWater'){
        const result=waterPurchases.buy(profile,data,body,time);
        if(!result.replayed){progress.recordWaterPurchase(profile,{receiptId:result.receiptId,time});persist(profile);saveFarm(account,data,time);}
        return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...result};
      }
      if(body.action==='sellAll'){
        const result=bulkSales.sell(profile,data,body,time);
        if(!result.replayed){persist(profile);saveFarm(account,data,time);}
        return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...result};
      }
      function crystals(change){if(!Number.isSafeInteger(change)||data.magicCrystals+change<0)fail(409,'CRYSTALS_REQUIRED','魔法水晶不足，可以浇水、播撒阳光或出售农产品获得');if(data.magicCrystals+change>RULES.maxCrystals)fail(409,'CRYSTAL_CAPACITY','魔法水晶已达到上限');data.magicCrystals+=change;crystalDelta+=change;}
      if(body.action==='breed'){
        if(typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(body.requestId)||!Number.isSafeInteger(body.pricingVersion)||body.pricingVersion<1||typeof body.quoteHash!=='string'||!/^[a-f0-9]{64}$/.test(body.quoteHash))fail(409,'FARM_BREED_QUOTE_REQUIRED','请刷新种子研究所，确认培育费用后再开始');
        const prior=one("SELECT id,detail FROM farm_receipts WHERE actor=? AND action='breed' AND json_type(detail,'$.requestId')='text' AND json_extract(detail,'$.requestId')=?",account,body.requestId);
        if(prior){
          const saved=JSON.parse(prior.detail),breeding=saved.breeding;
          if(!breeding||breeding.recipeId!==body.recipeId||breeding.pricingVersion!==body.pricingVersion||breeding.quoteHash!==body.quoteHash)fail(409,'FARM_BREED_REQUEST_CONFLICT','这个编号已用于另一笔培育');
          return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,receiptId:prior.id,requestId:body.requestId,breeding,replayed:true,message:'已返回原培育结果，没有再次扣费'};
        }
        const recipe=SEED_RECIPES.find(row=>row.id===body.recipeId);if(!recipe)fail(404,'RECIPE_NOT_FOUND','请选择种子培育配方');
        // An older tab can fetch the new catalogue but cannot display pollen
        // costs. Do not spend any pollen unless that client saw the ingredient.
        if(recipe.pollen!==body.confirmPollen)fail(409,'POLLEN_CONFIRM_REQUIRED','请刷新研究所，确认花粉材料后再培育');
        const quote=farmRecipeQuotes([recipe],FARM_SEEDS)[0];
        if(body.pricingVersion!==quote.pricingVersion||body.quoteHash!==quote.quoteHash)fail(409,'FARM_BREED_QUOTE_CHANGED','培育报价已变化，请刷新后重新确认');
        if(level<recipe.level)fail(409,'RESEARCH_LEVEL_REQUIRED',`这个配方需要农场 ${recipe.level} 级`);
        if(one('SELECT count(*) AS count FROM farm_breeding WHERE account=? AND collected_at IS NULL',account).count>=RULES.breedingSlots)fail(409,'BREEDING_CAPACITY','培育瓶已经用完，请先领取培育好的种子');
        const inputStock=data.seeds[recipe.inputId]??0,outputStock=data.seeds[recipe.resultId]??0;
        if(![inputStock,outputStock].every(value=>Number.isSafeInteger(value)&&value>=0&&value<=RULES.maxCropInventory))fail(409,'FARM_DATA_INVALID','种子库存暂时无法确认');
        if(inputStock<recipe.inputQuantity)fail(409,'SEED_REQUIRED','培育所需的种子不足');
        if(outputStock+recipe.resultQuantity>RULES.maxCropInventory)fail(409,'SEED_CAPACITY','目标种子仓库已满');
        if(!Number.isSafeInteger(profile.coins)||profile.coins<0)fail(409,'BALANCE_LIMIT','盒币余额暂时无法确认');
        if(profile.coins<quote.coinFee)fail(409,'INSUFFICIENT_FUNDS',`培育还需要 ${quote.coinFee} 盒币`);
        const spent={};
        if(recipe.pollen){
          const stock=pollenStock(data),colour=FARM_POLLEN.colours.find(row=>row.id===recipe.pollen);
          if(!colour||stock[recipe.pollen]<recipe.pollenQuantity)
            fail(409,'POLLEN_REQUIRED',(colour?.name||'花粉')+'不足，请先去蝴蝶之家收取');
          stock[recipe.pollen]-=recipe.pollenQuantity;data.pollen=stock;
          spent.pollen=recipe.pollen;spent.pollenQuantity=recipe.pollenQuantity;
        }
        crystals(-recipe.crystalCost);data.seeds[recipe.inputId]-=recipe.inputQuantity;profile.coins-=quote.coinFee;
        const jobId=randomUUID();run('INSERT INTO farm_breeding VALUES(?,?,?,?,?,?,?,?,?,?,NULL)',jobId,account,recipe.id,recipe.inputId,recipe.inputQuantity,recipe.resultId,recipe.resultQuantity,recipe.crystalCost,time,time+recipe.durationMs);
        detail={requestId:body.requestId,breeding:{id:jobId,recipeId:recipe.id,...spent,readyAt:time+recipe.durationMs,resultId:recipe.resultId,resultQuantity:recipe.resultQuantity,coinFee:quote.coinFee,pricingVersion:quote.pricingVersion,quoteHash:quote.quoteHash,requestId:body.requestId}};message=`开始培育${cropById(recipe.resultId).name}种子，消耗 ${quote.coinFee} 盒币`;hook={action:'breed',cropId:recipe.resultId};
      }else if(body.action==='collectBreed'){
        if(typeof body.jobId!=='string'||body.jobId.length>80)fail(400,'INVALID_BREEDING','请选择自己的培育瓶');
        const job=one('SELECT * FROM farm_breeding WHERE id=? AND account=?',body.jobId,account);if(!job)fail(404,'BREEDING_NOT_FOUND','没有找到这次培育');if(job.collected_at!==null)fail(409,'BREEDING_COLLECTED','这瓶种子已经领取');if(time<job.ready_at)fail(409,'BREEDING_NOT_READY','种子还在培育中');
        if((data.seeds[job.result_id]||0)+job.result_quantity>RULES.maxCropInventory)fail(409,'SEED_CAPACITY','种子仓库已满，请先使用一些种子');
        data.seeds[job.result_id]=(data.seeds[job.result_id]||0)+job.result_quantity;run('UPDATE farm_breeding SET collected_at=? WHERE id=?',time,job.id);detail={bredSeeds:{cropId:job.result_id,quantity:job.result_quantity}};message=`领取了 ${job.result_quantity} 颗${cropById(job.result_id).name}种子`;
      }else if(body.action==='collectPollen'){
        const result=pollen.collect(profile,data,body.butterflyId,time,receiptId,(sent,gains,eligible)=>{
          const wings=season?.wings,week=wings?.slot(account,'pollen',time);
          if(week==null||week!==wings.pollenSlot(account,sent,eligible))return null;
          requireFarmRoom(profile,context,'收花粉');
          return wings.pollen(account,body.butterflyId,sent,time,gains);
        });
        if(result.replayed)return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...result};
        detail={pollenHarvest:result.pollenHarvest,replayed:false};message=result.message;
      }else if(body.action==='slowButterfly'){
        detail={slowed:pollen.slow(profile,data,body.butterflyId,time)};
        message='蝴蝶慢下来了，这次会少采一份普通花粉。农场经验 +'+detail.slowed.xp;
      }else if(body.action==='summonButterfly'){
        const kind=butterflyKind(body.kind===undefined?'pearl':body.kind);
        checkButterflyHome(profile);
        const {requestId}=body;
        // Older clients supplied only a kind. New requests are replayable even
        // after the butterfly has left home, without summoning a replacement.
        if(requestId!==undefined){
          requireFarmRoom(profile,context,'召唤蝴蝶','BUTTERFLY_ROOM');
          const prior=priorSummon(account,requestId);
          if(prior){
            const saved=JSON.parse(prior.detail);
            if(video){
              checkVideoReceipt(prior,saved,account,kind.id,requestId,video);
              delete saved.ticket;
            }else if(saved.mode==='video'||saved.butterfly.kind!==kind.id)
              fail(409,'BUTTERFLY_CONFLICT','请按原来的版本和蝶种核对召唤。');
            return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,
              ...saved,receiptId:prior.id,replayed:true,message:'已核对原回执，未重复召唤'};
          }
        }
        const trial=activeTrial?.(account,time);
        const house=video?videoHouse(profile,data,time,level,trial,RULES.xpLevels.length):butterflyHouse(data,level,trial,time);
        if(video)checkVideoPrice(video,profile,house,isDeploymentDraining?.());
        if(data.butterflies.length>=house.capacity)fail(409,'BUTTERFLY_CAPACITY',house.overflow?
          '蝶位已满，现有蝴蝶都会保留。当前可同时容纳 '+house.capacity+' 只，还需放飞 '+(house.overflow+1)+' 只才能再次召唤。':
          '蝶位已满，放飞一只再来召唤吧');
        const cost=video?.unitPrice??RULES.butterflyCost,before=data.magicCrystals;
        crystals(-cost);
        const butterfly={id:randomUUID(),kind:kind.id,createdAt:time};
        data.butterflies.push(butterfly);
        detail={butterfly,...(requestId?{requestId,cost,replayed:false}:{}),
          ...(video?{mode:'video',server:profile.server,before,after:data.magicCrystals}:{})};
        message='召唤了'+kind.name+'，可以前往好友的农场放飞';
      }else if(body.action==='butterfly'){
        otherProfile=friendFarm(account,body.owner);otherData=readFarm(otherProfile.account,time);
        if(typeof body.butterflyId!=='string'||body.butterflyId.length>80)fail(400,'INVALID_BUTTERFLY','请选择自己的蝴蝶');
        const index=data.butterflies.findIndex(item=>item.id===body.butterflyId);if(index<0)fail(409,'BUTTERFLY_NOT_OWNED','没有这只蝴蝶，请先召唤');
        if(!pollen.left(account,time))fail(409,'BUTTERFLY_DAILY_LIMIT','放飞次数已用完，每天北京时间早上 8 点恢复。');
        if(one('SELECT count(*) AS count FROM farm_butterflies WHERE recipient=? AND expires_at>?',otherProfile.account,time).count>=RULES.maxActiveButterflies)fail(409,'BUTTERFLY_VISIT_CAPACITY','好友农场里的蝴蝶太多了，请稍后再来');
        const wingEligible=season?.wings?.slot(account,'pollen',time)!=null;
        if(wingEligible){
          const actor=context?.sessionId&&getLiveActor?.(account,{sessionId:context.sessionId});
          if(profile.scene!=='farm'||actor?.scene!=='farm'||profile.server!==actor.server||
             profile.visitTeamId!=null||actor.teamId!=null||profile.visitOwner!==actor.owner||
             ![account,otherProfile.account].includes(actor.owner))
            fail(409,'SPORTS_FARM_ROOM','请在自己或这位好友的农场等待同步后再放飞。');
        }
        const butterfly=data.butterflies.splice(index,1)[0],expiresAt=time+RULES.butterflyDurationMs;
        for(const plot of otherData.plots)if(plot.cropId&&time<plot.readyAt){
          const balance=farmBalanceForPlot(plot),remaining=balance?Math.max(0,Math.round(plot.growthRules.growthMs*balance.butterflyMaxReduction)-plot.butterflyReductionMs):Infinity;
          const before=plot.readyAt;plot.readyAt=Math.max(time+1,before-Math.min(remaining,Math.round(plot.growthRules.growthMs*RULES.butterflyCareReduction)));
          if(balance)plot.butterflyReductionMs+=before-plot.readyAt;
        }
        run('INSERT INTO farm_butterflies VALUES(?,?,?,?,?)',butterfly.id,account,otherProfile.account,time,expiresAt);
        const kind=pollen.depart(butterfly,wingEligible);
        detail={visit:{id:butterfly.id,kind:kind.id,owner:identity(otherProfile),createdAt:time,expiresAt}};
        message=kind.name+'飞到了'+otherProfile.name+'的农场，采粉完成后回蝴蝶之家收取';
        hook={action:'butterfly',owner:otherProfile.account};
      }else if(Object.hasOwn(FRIEND_CARE_ACTIONS,body.action)){
        if(body.owner===account)fail(403,'FARM_VISIT_REQUIRED','请到好友农场帮忙。');
        otherProfile=friendFarm(account,body.owner);
        otherData=readFarm(otherProfile.account,time);
        const helped=helpPlant(profile,context,body,data,otherData,time,crystals);
        if(helped.id)return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data,profile,body.owner,time),
          targetFarm:farmView(otherProfile,otherData,time,account,friendGifts.view(profile,body.owner,data,time)),
          serverTime:time,receiptId:helped.id,replayed:true,...helped.detail,message:'已核对原收据，没有重复照料。'};
        detail=helped.detail;
        message=(detail.friendCare.kind==='water'?'帮好友浇了水':'帮好友播撒了阳光')+'，魔法水晶 +1';
      }else if(body.action==='friendGift'){
        if(body.owner===account)fail(403,'FARM_VISIT_REQUIRED','请到好友农场领取友谊礼包');
        otherProfile=friendFarm(account,body.owner);
        const gift=friendGifts.grant(profile,otherProfile.account,data,time,body.day,context);
        otherData=readFarm(otherProfile.account,time);
        detail={friendGift:gift};message='友谊礼包 · 农场经验 +'+gift.xp+'，免费生长剂和免费营养剂各 1 件已放入仓库';
      }else if(body.action==='closeWater'){
        const target=body.owner===undefined?account:requireAccount(body.owner);
        if(target!==account){otherProfile=friendFarm(account,target);otherData=readFarm(target,time);}
        const tapData=otherData||data;
        // Legacy clients close the tap for the existing crystal. A visitor using
        // the new control supplies the current closure count and a replay key.
        const signed=['server','round','requestId'].some(k=>Object.hasOwn(body,k));
        if(signed&&!otherProfile)fail(400,'FARM_TAP_ORDER','只能在好友农场使用节水单。');
        const order=signed&&waterSaving.check(profile,context,body,data,otherData);
        if(order?.replay)return {profile,farm:farmView(profile,data,time),
          viewerResources:viewerResources(data,profile,target,time),
          targetFarm:farmView(otherProfile,otherData,time,account,friendGifts.view(profile,target,data,time)),
          serverTime:time,...order.replay};
        if(!tapData.tap.leaking)fail(409,'TAP_ALREADY_CLOSED','这个水龙头已经关好了');
        tapData.tap={leaking:false,since:null,nextLeakAt:time+RULES.tapLeakIntervalMs,totalClosed:(tapData.tap.totalClosed||0)+1};
        crystals(RULES.crystalRewards.closeWater);
        detail={tap:{...tapData.tap},owner:target,...(order&&{requestId:body.requestId,savedDrop:order.savedDrop})};
        message=!order?'关好了漏水的水龙头，节约用水':order.savedDrop.quantity?'帮好友节水，水 +1，魔法水晶 +1':
          '关好水龙头，魔法水晶 +1。'+(order.savedDrop.reason==='claimed'?'这位好友的水已领过。':'节水已集满 20 滴。');
        hook={action:'closeWater',owner:target};
      }else if(body.action==='openPlot'){
        if(profile.scene!=='farm'||profile.visitOwner&&profile.visitOwner!==account)fail(403,'FARM_PLOT_SCENE_REQUIRED','请回到自己的农场开启种植盆');
        if(!Number.isSafeInteger(body.bed)||body.bed<0||body.bed>=RULES.plotExpansion.beds||!Number.isSafeInteger(body.plot))fail(400,'INVALID_PLOT','请选择空草地');
        const offer=nextPlot(data);
        // Compare the expected ordinal as well as the bed. Two simultaneous
        // choices (even of different patches) cannot spend the same quote twice.
        if(!offer||offer.plot!==body.plot||data.plotBeds.includes(body.bed))fail(409,'FARM_PLOT_CHANGED','种植盆已变化，请重新选择空草地');
        if(level<offer.level)fail(409,'PLOT_LOCKED',`农场达到 ${offer.level} 级后才能开启`);
        if(!Number.isSafeInteger(profile.coins)||profile.coins<offer.cost)fail(409,'INSUFFICIENT_FUNDS','盒币不足，无法开启');
        profile.coins-=offer.cost;data.plotBeds.push(body.bed);
        detail={expansion:{plot:offer.plot,bed:body.bed,cost:offer.cost}};
        message=`已开启第 ${offer.plot+1} 个种植盆，花费 ${offer.cost} 盒币`;
      }else if(body.action==='buy'||body.action==='sell') {
        const seed=body.action==='buy'?selectedSeed(body):null,crop=seed?cropById(seed.cropId):cropById(body.cropId),amount=quantity(body.quantity);
        if(crop.cabin)fail(409,'FARM_DEER_ONLY','请在麋鹿的心愿领取种子或兑换背景。');
        if(crop.fortune)fail(409,'FARM_FORTUNE_ONLY','请在财气到中兑换摇钱树种子。');
        if(crop.exchangeOnly)fail(409,'TALENT_SEED_ONLY','请到达人种子大兑换查看特殊种子和收获物。');
        if(body.action==='buy') {
          if(seed.researchOnly)fail(409,'RESEARCH_ONLY','这种种子需要在种子研究所培育');
          // Only purchases use the shelf lock. Existing stock, gifts and
          // recipe output keep their planting level after the catalogue update.
          const requiredLevel=seed.marketLevel??seed.level;
          if(level<requiredLevel)fail(409,'CROP_LEVEL_REQUIRED',`${seed.name}需要农场 ${requiredLevel} 级`);
          if((data.seeds[seed.id]||0)+amount>RULES.maxCropInventory)fail(409,'SEED_CAPACITY','种子仓库已满');
          const cost=seed.seedPrice*amount;if(profile.coins<cost)fail(409,'INSUFFICIENT_FUNDS','盒币不足');profile.coins-=cost;data.seeds[seed.id]=(data.seeds[seed.id]||0)+amount;
          detail={purchase:{cropId:crop.id,...(seed.variant==='multi'?{seedId:seed.id}:{}),quantity:amount,cost}};message=`购买了 ${amount} 份${seed.name}种子`;
        } else {
          const quoted=Object.hasOwn(body,'requestId')||Object.hasOwn(body,'quoteHash');
          if(quoted){
            const previous=bulkSales.checkItem(profile,data,body);
            if(previous)return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data),serverTime:time,...previous};
          }
          if(crop.id===RICE_ID&&!quoted)fail(409,'INVALID_SALE_QUOTE','糯米按新旧两种单价出售，请先核对报价');
          if((data.produce[crop.id]||0)<amount)fail(409,'PRODUCE_NOT_OWNED','仓库里的作物数量不足');
          const terms=saleTerms(data,crop,amount),coins=terms.coins;
          if(!Number.isSafeInteger(profile.coins)||profile.coins<0||!Number.isSafeInteger(profile.coins+coins))fail(400,'BALANCE_LIMIT','余额超出允许范围');
          takeProduce(data,crop.id,amount,true);profile.coins+=coins;crystals(amount*RULES.crystalRewards.sellPerItem);
          detail={sale:{cropId:crop.id,quantity:amount,...terms},...(quoted?{requestId:body.requestId,quoteHash:body.quoteHash}:{})};
          message=`售出 ${amount} 份${crop.name}，获得 ${coins} 盒币`;hook={action:'sell',cropId:crop.id,quantity:amount};
        }
      } else {
        if(!Number.isSafeInteger(body.plot)||body.plot<0||body.plot>=data.plots.length)fail(400,'INVALID_PLOT','请选择有效的田块');
        const plot=data.plots[body.plot];if(plot.id>=data.plotBeds.length)fail(409,'PLOT_LOCKED','请先点击空草地开启种植盆');
        if(body.action==='sow') {
          const seed=selectedSeed(body),crop=cropById(seed.cropId);if(level<seed.level)fail(409,'CROP_LEVEL_REQUIRED',`${seed.name}需要农场 ${seed.level} 级`);
          if(seed.cabin)requireFarmRoom(profile,context,'播种圣诞小屋','FARM_DEER_ROOM');
          else if(seed.fortune)requireFarmRoom(profile,context,'播种摇钱树','FARM_FORTUNE_ROOM');
          else if(seed.exchangeOnly)requireFarmRoom(profile,context,'播种达人种子','TALENT_SEED_ROOM');
          if(seed.cabin&&!data.seeds[seed.id])fail(409,'SEED_REQUIRED','请先找麋鹿领取圣诞小屋种子。');
          if(plot.cropId)fail(409,'PLOT_OCCUPIED','这块田已经种了作物');if((data.seeds[seed.id]||0)<1)fail(409,'SEED_REQUIRED','还没有这种种子，请先到种子商店购买');
          const plantedAt=sowing.consume(account,plot.id,time);
          data.seeds[seed.id]--;Object.assign(plot,{cropId:crop.id,plantedAt,readyAt:plantedAt+seed.growthMs,watered:false,sunned:false,growthRules:futureFarmGrowthRules(seed,growthRules(seed)),boostBonus:0,boostAttempts:0,butterflyReductionMs:0});
          if(crop.id===RICE_ID)plot.growthRules.ricePriceVersion=1;
          if(seed.variant==='multi')plot.seedId=seed.id;else delete plot.seedId;
          detail={planting:{plot:plot.id,cropId:crop.id,...(seed.variant==='multi'?{seedId:seed.id}:{}),plantedAt}};message=`种下了${seed.name}`;hook={action:'sow',plot:plot.id,cropId:crop.id};
        } else {
          // Direct field clicks carry the planting identity; legacy detail
          // actions without either field still follow the original contract.
          if(body.action==='remove'||'cropId'in body||'plantedAt'in body) {
            if(typeof body.cropId!=='string'||!body.cropId.length||body.cropId.length>64||!Number.isSafeInteger(body.plantedAt)||body.plantedAt<0)fail(400,'INVALID_PLANT_IDENTITY','请携带确认时的作物和播种时间');
            // A confirmation is bound to this planting, even across tabs or
            // after a harvest/replant. Neither value can alter the stored crop.
            if(body.action==='harvest'&&plot.plantedAt!==body.plantedAt){
              const old=previousHarvest.get(account,body.plot,body.plantedAt)??
                previousSummer.get(account,body.plot,body.plantedAt)??
                green.previous(account,body.plot,body.plantedAt);
              if(old){
                requireFarmRoom(profile,context);
                const original=JSON.parse(old.detail);
                if(original.harvest.cropId===body.cropId)return {profile,farm:farmView(profile,data,time),
                  viewerResources:viewerResources(data),receiptId:old.id,serverTime:time,...original,
                  replayed:true,message:'已核对收获记录，没有重复入库或记分。'};
              }
            }
            if(plot.cropId!==body.cropId||plot.plantedAt!==body.plantedAt)fail(409,'FARM_PLANT_CHANGED',body.action==='remove'?'这块田的作物已经变化，请重新确认铲除':'这块田的作物已经变化，请刷新后重试');
          }
          if(!plot.cropId)fail(409,'PLOT_EMPTY','这块田还没有作物');const crop=cropById(plot.cropId),ready=time>=plot.readyAt;
          if(crop.cabin){
            requireFarmRoom(profile,context,'照看圣诞小屋','FARM_DEER_ROOM');
            if(body.cropId!==crop.id||body.plantedAt!==plot.plantedAt)fail(409,'FARM_DEER_PLOT','请重新选择这株圣诞小屋。');
          }else if(crop.fortune){
            requireFarmRoom(profile,context,'照看摇钱树','FARM_FORTUNE_ROOM');
            if(body.cropId!==crop.id||body.plantedAt!==plot.plantedAt)fail(409,'FARM_FORTUNE_PLOT','请重新选择这株摇钱树。');
          }else if(crop.exchangeOnly){
            requireFarmRoom(profile,context,'照看达人作物','TALENT_SEED_ROOM');
            if(body.cropId!==crop.id||body.plantedAt!==plot.plantedAt)fail(409,'TALENT_SEED_PLOT','请重新选择这株达人作物。');
          }
          if(body.action==='remove') {
            detail={removal:{plot:plot.id,cropId:crop.id}};Object.assign(plot,emptyPlot(plot.id));delete plot.seedId;delete plot.foodBonus;delete plot.butterflyReductionMs;message=`铲除了${crop.name}，种子不返还`;
          } else if(body.action==='harvest') {
            if(!ready)fail(409,'CROP_NOT_READY','作物还没有成熟');
            let amount=plot.growthRules.yield+(plot.watered?plot.growthRules.careWaterYieldBonus??plot.growthRules.careYieldBonus:0)+(plot.sunned?plot.growthRules.careSunYieldBonus??plot.growthRules.careYieldBonus:0)+plot.boostBonus+(plot.foodBonus??0);
            if(!crop.exchangeOnly&&(data.produce[crop.id]||0)+amount>RULES.maxCropInventory)fail(409,'PRODUCE_CAPACITY','作物仓库已满，请先出售');
            const baseXp=plot.growthRules.xp;
            const double=profile.scene==='farm'&&mayDayHarvest(time)?.active;
            if(double)requireFarmRoom(profile,context);
            const earnedXp=double?2*baseXp:baseXp;
            if(crop.cabin)detail.cabins=pickCabins(data,amount);
            else if(crop.fortune){
              detail.fortuneProduce=pickFortune(data,crop,amount);
              amount=detail.fortuneProduce.quantity;
            }else if(crop.exchangeOnly)detail.talentProduce=recordTalentProduce(data,crop,amount);
            else addProduce(data,crop.id,amount,plot);
            data.xp+=earnedXp;
            detail.harvest={cropId:crop.id,...(plot.seedId?{seedId:plot.seedId}:{}),quantity:amount,xp:earnedXp,
              ...(plot.foodBonus?{foodBonus:plot.foodBonus}:{}),...(plot.boostBonus?{boostBonus:plot.boostBonus}:{})};
            hook={action:'harvest',plot:plot.id,cropId:crop.id,quantity:amount};
            message=`收获 ${amount} 份${crop.name}，获得 ${earnedXp} 点经验`;
            const leaf=green.pick(profile,context,body,plot,time);
            if(leaf){
              detail.greenLeaf=leaf;
              message+='，小绿叶 +1';
            }
            if(crop.cabin)message+='，可以找麋鹿兑换欢乐圣诞农场';
            else if(crop.fortune)message='摇钱树收获 '+crop.fruit+' × '+amount+'，获得 '+earnedXp+' 点经验，已存入财气到仓库';
            else if(crop.exchangeOnly)message+='，已存入达人作物仓库';
            if(double){
              // The live harvest below also records the planting identity in
              // the existing summer receipt index, including for non-members.
              detail.harvest.mayDay={source:receiptId,plot:plot.id,plantedAt:plot.plantedAt,at:time,
                baseXp,bonus:baseXp,before:data.xp-earnedXp,after:data.xp};
              message+='（五一双倍）';
            }
            const baby=rescueHarvest?.(profile,context,receiptId,time);
            if(baby?.amount){
              detail.lights=baby;
              message+='，爱心宝宝 +'+baby.amount+'（共 '+baby.babies+' 颗，十颗到城东放飞）';
            }else if(baby){
              detail.cupid=baby;
              message+='，找到爱心宝宝！第 '+baby.slot+' 瓶已点亮';
            }
            // One mature plant, independent of the actual yield or care bonuses.
            if(talent&&inFarmRoom(profile,context)){
              detail.summer=talent.harvest(account,receiptId,time,plot);
              message+='，嘎嘎的头绳 +'+detail.summer.amount;
            }
            // Harvest time determines the event, even if the crop grew last week.
            // Keep ordinary farming outside the event independent of sports.
            if(profile.scene==='farm'&&season?.happy?.slot(account,'harvest',time)!=null){
              requireFarmRoom(profile,context);
              const points=season.happy.award(account,'harvest',receiptId,time,amount*10);
              detail.sports={...points,plot:plot.id,plantedAt:plot.plantedAt};
              message+='，快乐之心 +'+points.amount;
            }
            Object.assign(plot,emptyPlot(plot.id));
            delete plot.seedId;delete plot.foodBonus;delete plot.butterflyReductionMs;
          } else {
            const resource=body.action;
            tendPlant(data,plot,resource,time,crystals);
            detail={care:{plot:plot.id,cropId:crop.id,kind:resource,wasDry:resource==='water',wasNeedsSun:resource==='sun'}};message=resource==='water'?'浇水完成，作物长得更快了':'阳光照料完成，作物长得更快了';hook={action:resource,plot:plot.id};
          }
        }
      }
      run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,account,otherProfile?.account||account,body.action,crystalDelta,JSON.stringify(video?{...detail,ticket:video.ticket}:detail),time);
      if(body.action==='buy')progress.recordSeedPurchase(profile,{cropId:detail.purchase.cropId,receiptId,time});
      if(body.action==='sow')progress.recordSow(profile,{cropId:detail.planting.cropId,plot:body.plot,receiptId,time});
      if(body.action==='harvest'&&detail.harvest.cropId==='22000042'){
        const fifth=advanceSprintFive?.(profile,context,'honeycomb',receiptId,time);
        if(fifth)message+=' · 急速⑤ '+fifth.count+' / 51';
      }
      if(body.action==='harvest')progress.recordHarvest(profile,{cropId:detail.harvest.cropId,plot:body.plot,receiptId,time,xp:data.xp});
      if(['water','sun'].includes(body.action))progress.recordCare(profile,{action:body.action,cropId:detail.care.cropId,plot:body.plot,receiptId,time});
      if(hook)missionHooks?.farmAction?.(profile,{...hook,receiptId});
      persist(profile);saveFarm(account,data,time);
      if(otherProfile&&body.action!=='friendGift')saveFarm(otherProfile.account,otherData,time);
      return {profile,farm:farmView(profile,data,time),viewerResources:viewerResources(data,profile,otherProfile?.account,time),...(otherProfile?{targetFarm:farmView(otherProfile,otherData,time,profile.account,friendGifts.view(profile,otherProfile.account,data,time))}:{}),receiptId,serverTime:time,message,...(detail.savedDrop||detail.friendCare||body.action==='breed'||body.action==='sell'&&detail.requestId?{replayed:false}:{}),...detail};
    });
  }

  function readHome(account) {const row=one('SELECT data FROM homes WHERE account=?',account);return row?JSON.parse(row.data):{placements:[]};}
  // Internal dream and farm rewards share the owner's actual pattern stock.
  // Callers validate capacity and settle this grant within their transaction.
  function grantDreamMaterials(account,materials,time){
    const data=readHome(account),state=workshopView(data,time);
    const added=materials.map(({id,quantity})=>{
      const before=state.quantities[id],after=before+quantity;
      if(!Number.isSafeInteger(before)||before<0||!Number.isSafeInteger(after))
        fail(409,'DREAM_MATERIAL_LIMIT','请核对材料仓库，梦想值没有扣除。');
      state.quantities[id]=after;
      return {id,quantity,before,after};
    });
    data.workshop=state;
    saveHome(account,data,time);
    return added;
  }
  function saveHome(account,data,time) {run('INSERT INTO homes VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at',account,JSON.stringify(data),time);}
  function furnitureCount(profile,itemId) {return profile.inventory.furniture.filter(row=>Array.isArray(row)&&row[0]===itemId).length;}
  function available(profile,data,itemId) {return furnitureCount(profile,itemId)-data.placements.filter(row=>row.itemId===itemId).length;}
  // Hosts pick a caption, never a new scene id. Older homes have no overrides.
  function roomNames(data){
    return Object.fromEntries(RULES.homeRooms.flatMap(room=>{
      const label=data.roomNames?.[room];
      return RULES.homeNameChoices.includes(label)?[[room,label]]:[];
    }));
  }
  function homeView(profile,data,time=now(),readOnly=false) {
    const crafted=readOnly?[]:profile.inventory.furniture.map(row=>specialPiece(row?.[0])).filter(Boolean);
    const redItems=new Set(profile.inventory.furniture.map(row=>envoyFurniture(row?.[0])).filter(Boolean));
    const envoyUntil=!readOnly?activeTrial?.(profile.account,time)?.expiresAt:null;
    return {owner:identity(profile),growth:homeGrowth(profile),roomsLocked:data.roomsLocked===true,roomNames:roomNames(data),
      ...(!readOnly?{workshop:workshopView(data,time)}:{}),
      ...(envoyUntil>time?{envoyUntil}:{}),
      ...(!readOnly&&data.modelPlans?{modelPlans:structuredClone(data.modelPlans)}:{}),
      ...(!readOnly&&RULES.homeRooms.includes(profile.scene)&&(!profile.visitOwner||profile.visitOwner===profile.account)&&
        season?.slot(profile.account,'craft',time)!=null?{
          sportsForge:Object.fromEntries(PATTERN_FURNITURE.map(p=>[p.id,craftRibbons(p)]))
        }:{}),
      ...(!readOnly&&homeMarket&&RULES.homeRooms.includes(profile.scene)&&(!profile.visitOwner||profile.visitOwner===profile.account)
        ?{market:homeMarket.view(profile.account)}:{}),
      inventory:[...FURNITURE,...crafted,...redItems].map(item=>({itemId:item.id,owned:furnitureCount(profile,item.id),available:available(profile,data,item.id)})),
      placements:data.placements.map(row=>({...row})),...themes.getHomeThemes(profile.account,time)};
  }
  // One front-door lock protects the connected rooms, not the yard, farm,
  // or garage. It is applied both when reading decor and joining via WS.
  function isHomeLocked(owner) {
    return one("SELECT json_extract(data,'$.roomsLocked') AS locked FROM homes WHERE account=?",owner)?.locked===1;
  }
  function getHome(account,owner=account) {
    const profile=requireProfile(account),readOnly=owner!==account,time=now();
    if(readOnly)resolveVisit(account,owner,RULES.homeRooms[0]);
    const ownerProfile=readOnly?requireProfile(requireAccount(owner)):profile;
    return {profile,home:homeView(ownerProfile,readHome(owner),time,readOnly),serverTime:time,readOnly};
  }
  function labelRoom(account,body){
    fields(body,['action','room','label','previous']);
    const {room,label,previous}=body;
    if(!RULES.homeRooms.includes(room)||![label,previous].every(v=>v===''||RULES.homeNameChoices.includes(v)))
      fail(400,'INVALID_ROOM_NAME','请在格子屋地图中选择房间和名称。');
    return transaction(()=>{
      const profile=requireProfile(account);
      if(!RULES.homeRooms.includes(profile.scene)||(profile.visitOwner&&profile.visitOwner!==account))
        fail(403,'HOME_NAME_OWNER','请在自己的格子屋里设置名称。');
      const data=readHome(account),names=roomNames(data),time=now();
      const current=names[room]||'',changed=current!==label;
      if(changed){
        if(current!==previous)fail(409,'ROOM_NAME_CHANGED','这个格子的名称已经改变，请重新选择。');
        if(label)names[room]=label;else delete names[room];
        data.roomNames=names;
        saveHome(account,data,time);persist(profile);
      }
      return {profile,home:homeView(profile,data,time),serverTime:time,replayed:!changed,
        message:label?'房间改名为「'+label+'」了。':'已恢复原来的名称。'};
    });
  }
  function lockRooms(account,body) {
    fields(body,['action','locked']);
    if(typeof body.locked!=='boolean')fail(400,'INVALID_HOME_LOCK','请选择锁门或开门');
    return transaction(()=>{
      const profile=requireProfile(account),data=readHome(account),time=now();
      if(!RULES.homeRooms.includes(profile.scene)||(profile.visitOwner&&profile.visitOwner!==account))
        fail(403,'HOME_LOCK_OWNER','请在自己的房间里操作门锁');
      const changed=(data.roomsLocked===true)!==body.locked;
      if(changed){
        data.roomsLocked=body.locked;saveHome(account,data,time);persist(profile);
      }
      return {profile,home:homeView(profile,data,time),serverTime:time,
        message:body.locked?'门已锁上，好友仍可到访院子。':'门已打开，好友可以进屋了。',replayed:!changed};
    });
  }
  function coordinates(body,item,defaultRoom='mushroom1') {
    const {minX,maxX,maxY}=RULES.homeBounds;
    const minY=item.wallMinY??RULES.homeWallY[item.id]??Math.max(RULES.homeBounds.minY,item.height);
    if(!Number.isFinite(body.x)||body.x<minX||body.x>maxX||!Number.isFinite(body.y)||body.y<minY||body.y>maxY)fail(400,'INVALID_HOME_POSITION','请将家具放在房间内');
    const rotation=body.rotation??0,room=body.room??defaultRoom;if(![0,180].includes(rotation))fail(400,'INVALID_HOME_ROTATION','请选择支持的家具朝向');if(!RULES.homeRooms.includes(room))fail(400,'INVALID_HOME_ROOM','只能在自己的房间里装修');
    return {x:Math.round(body.x*100)/100,y:Math.round(body.y*100)/100,rotation,room};
  }
  const checkout=createHomeCheckout({activeTrial,getLiveActor,db,one,run,transaction,now,requireProfile,persist,missionHooks,
    purchaseBoxCrystalItem,getBoxCrystals,resolveVisit,readHome,homeView,giftView});
  const modelSet=createModelSet({one,run,now,transaction,fields,requireProfile,getLiveActor,readFarm,saveFarm,
    readHome,saveHome,homeView,persist,season});
  const models=createModelHouse({advanceSprintFive,season,getLiveActor,db,one,run,transaction,fields,now,requireProfile,persist,readHome,saveHome,homeView,
    available,coordinates,placeableById});
  function sellFurniture(account,body) {
    fields(body,['action','room','itemId','placementId','stallId','zone','unitPrice','requestId','expectedVersion']);
    return transaction(()=>{
      const profile=requireProfile(account),time=now(),data=readHome(account);
      if(!homeMarket||!RULES.homeRooms.includes(body.room)||profile.scene!==body.room||(profile.visitOwner&&profile.visitOwner!==account))
        fail(403,'HOME_SELL_ROOM','请在自己的房间里选择要出售的家具');
      const item=furnitureById(body.itemId);
      const result=homeMarket.list(profile,body,time,()=>{
        if(!Object.hasOwn(body,'placementId'))return;
        const index=data.placements.findIndex(row=>row.id===body.placementId&&row.itemId===item.id&&row.room===body.room);
        if(index<0)fail(404,'PLACEMENT_NOT_FOUND','请重新选择房间内的家具');
        data.placements.splice(index,1);
        saveHome(account,data,time);
      });
      return {...result,profile,home:homeView(profile,data,time),message:'上架成功，售出后收到盒币。',serverTime:time};
    });
  }
  function homeAction(account,body,context) {
    if(body?.action==='craftSet')return modelSet.craft(account,body,context);
    if(body?.action==='sellFurniture')return sellFurniture(account,body);
    if(body?.action==='collectModel'||body?.action==='applyTour'||body?.action==='craftModel'||body?.action==='useModel'||body?.action==='applyModel')return models(account,body,context);
    if(body?.action==='labelRoom')return labelRoom(account,body);
    if(body?.action==='lockRooms')return lockRooms(account,body);
    if(body?.action==='checkout')return checkout(account,body,context);
    if(['buyTheme','equipTheme','unequipTheme','renewTheme'].includes(body?.action)) {const result=themes.homeThemeAction(account,body);return {...result,home:homeView(result.profile,readHome(account),result.serverTime)};}
    fields(body,['action','itemId','quantity','placementId','x','y','rotation','room','frame']);
    if(!['buy','place','move','store','frame'].includes(body.action))fail(400,'INVALID_HOME_ACTION','请选择家具操作');
    fields(body,{buy:['action','itemId','quantity'],place:['action','itemId','x','y','rotation','room'],move:['action','placementId','x','y','rotation','room'],store:['action','placementId'],frame:['action','placementId','room','frame']}[body.action]);
    return transaction(()=>{
      const profile=requireProfile(account),data=readHome(account),time=now(),receiptId=randomUUID();let message,placement;
      if(body.action==='buy') {
        const item=furnitureById(body.itemId),amount=quantity(body.quantity),cost=item.price*amount;
        if((item.currency||'coins')!=='coins')fail(409,'HOME_CHECKOUT_REQUIRED','请使用家居店的盒晶购买确认框');
        if(profile.inventory.furniture.length+amount>RULES.maxFurniture)fail(409,'FURNITURE_CAPACITY','家具仓库已满');if(profile.coins<cost)fail(409,'INSUFFICIENT_FUNDS','盒币不足');
        profile.coins-=cost;for(let i=0;i<amount;i++)profile.inventory.furniture.push([item.id,item.name,0,'Infinity']);message=`购买了 ${amount} 件${item.name}`;missionHooks?.homePurchased?.(profile,{itemId:item.id,quantity:amount,receiptId});
      } else if(body.action==='place') {
        const item=placeableById(body.itemId),position=coordinates(body,item);
        if(available(profile,data,item.id)<1)fail(409,'FURNITURE_UNAVAILABLE','仓库里没有可摆放的这件家具');
        if(data.placements.filter(row=>row.room===position.room).length>=RULES.maxRoomPlacements)fail(409,'ROOM_CAPACITY','这个房间的家具数量已达到上限');
        placement={id:randomUUID(),itemId:item.id,...position};data.placements.push(placement);message=`摆放了${item.name}`;
      } else {
        if(typeof body.placementId!=='string')fail(400,'INVALID_PLACEMENT','请选择自己的家具');const index=data.placements.findIndex(row=>row.id===body.placementId);
        if(index<0)fail(404,'PLACEMENT_NOT_FOUND','这件家具不在你的房间里');placement=data.placements[index];
        if(body.action==='frame'){
          if(placement.itemId!==PANDA_SOFA.id||![0,1].includes(body.frame))fail(400,'HOME_FRAME','请选择熊猫沙发的表情');
          if(placement.room!==body.room||profile.scene!==body.room||profile.visitOwner&&profile.visitOwner!==account)
            fail(409,'HOME_FRAME_ROOM','回到自己的房间再给沙发换表情');
          placement.frame=body.frame;message=body.frame?'小熊猫睡着了':'小熊猫醒啦';
        }else if(body.action==='store'){data.placements.splice(index,1);message='家具已收回仓库';}
        else {const position=coordinates(body,placeableById(placement.itemId),placement.room);if(position.room!==placement.room&&data.placements.filter(row=>row.room===position.room).length>=RULES.maxRoomPlacements)fail(409,'ROOM_CAPACITY','这个房间的家具数量已达到上限');Object.assign(placement,position);message='家具摆放已保存';}
      }
      const homeReward=body.action==='place'?firstDecoration(profile,data,placement):null;
      recordHomeLevel(run,profile,homeReward,time);
      persist(profile);saveHome(account,data,time);
      return {profile,home:homeView(profile,data,time),receiptId,serverTime:time,message,
        ...(placement?{placement}:{}),...(homeReward?{homeReward}:{})};
    });
  }
  function lookupLifeUser(account) {const profile=requireProfile(requireAccount(account));return {user:identity(profile)};}
  function giftView(row) {return {id:row.id,sender:{account:row.sender,name:row.sender_name},recipient:{account:row.recipient,name:row.recipient_name},itemId:row.item_id,itemName:row.item_name,quantity:row.quantity,message:row.message,createdAt:row.created_at,readAt:row.read_at};}
  const {homeInbox,readHomeGift,returnHomeGift}=createHomeGiftInbox({db,transaction,now,requireProfile,getLiveActor,
    resolveVisit,isDeploymentDraining,readHome,homeView,giftView,transfer:transferHomeGift});
  function giftHome(account,body,context) {
    if(body?.action==='checkoutGift')return checkout(account,body);
    if(body?.action==='returnGift')return returnHomeGift(account,body,context);
    return transaction(()=>transferHomeGift(account,body));
  }
  // 原仓库赠送与回赠共享库存检查和入库。调用者负责整笔事务。
  function transferHomeGift(account,body) {
    fields(body,['recipient','itemId','quantity','message']);
    const {recipient,message}=giftAddress(account,body),item=furnitureById(body.itemId),amount=quantity(body.quantity);
    const profile=requireProfile(account),receiver=requireProfile(recipient),home=readHome(account),time=now();
    if(available(profile,home,item.id)<amount)fail(409,'FURNITURE_UNAVAILABLE','可赠送的家具不足，请先将摆放中的家具收回');
    if(receiver.inventory.furniture.length+amount>RULES.maxFurniture)fail(409,'RECIPIENT_CAPACITY','对方的家具仓库已满');
    for(let i=0;i<amount;i++){const index=profile.inventory.furniture.findIndex(row=>Array.isArray(row)&&row[0]===item.id);profile.inventory.furniture.splice(index,1);receiver.inventory.furniture.push([item.id,item.name,0,'Infinity']);}
    persist(profile);persist(receiver);const id=randomUUID();
    if(run('INSERT INTO home_gifts VALUES(?,?,?,?,?,?,?,?,?,?,NULL)',id,account,recipient,profile.name,receiver.name,item.id,item.name,amount,message.trim(),time).changes!==1)
      fail(409,'GIFT_CHANGED','礼物没有保存，请重新核对。');
    const gift=giftView(one('SELECT * FROM home_gifts WHERE id=?',id));return {profile,home:homeView(profile,home,time),gift,recipientProfile:receiver,serverTime:time,message:`已向${receiver.name}送出 ${amount} 件${item.name}`};
  }
  const brewing=createSpiritBrewing({db,one,run,now,requireProfile,getLiveActor,transaction,persist,
    readFarm,saveFarm,cropById,maxProduce:RULES.maxCropInventory});
  const wish=createWishBox({db,one,run,transaction,now,requireProfile,getLiveActor,readFarm,saveFarm,
    persist,purchaseBoxCrystalItem,getBoxCrystals,isDeploymentDraining});
  return {...brewing,...wish,leaveFarmVisit:sunlight.leave,getModelSet:modelSet.preview,iceCreamStock,partyProduce,grantGrowth,buySaleGrowth,grantSignInSeeds,grantSeedPack,grantDreamMaterials,grantSportsTheme:themes.grantSportsTheme,buySaleTheme:themes.buySaleTheme,lifeCatalog:()=>{const catalog=lifeCatalog();return {...catalog,rules:{...catalog.rules,boost:FARM_BOOST_RULES}};},getFarm,...neighbors,getFarmActivity:activity.getFarmActivity,farmAction,...deliveries,...flips,getHome,isHomeLocked,homeAction,lookupLifeUser,giftHome,homeInbox,readHomeGift};
}
