import {CABIN_SEED} from './farm-deer.mjs';
import {FORTUNE_SEEDS} from './farm-fortune.mjs';
import {TALENT_SEEDS} from './farm-talent-seeds.mjs';
// Names and item IDs come from the recovered itemList.xml/config.xml.
// Most crop/room rules are local reconstruction. Cotton seed price, duration,
// forecast yield and harvest XP are visible in the actual t08 seed shop.
// Exactly the 43 type_homeMateria farm products in the recovered itemList.xml.
// They are product IDs, not evidence of historical seed SKUs. Ordinary seed
// stock preserves its old keys; newer variants have separate local identities.
import {FARM_POLLEN} from './farm-pollen-store.mjs';
import {SPRING_FURNITURE} from './spring-furniture.mjs';
import {GALA_SET,GALA_EXTRAS} from './gala-furniture.mjs';
import {SPRINT_CUPS,SPRINT_FIVE_CUP} from './sprint-cups.mjs';
import {BOX_RECORD_PRIZE} from './box-record-prize.mjs';
import {PATTERN_FURNITURE} from './home-model-catalog.mjs';
import {ROOM_FURNITURE,FOREST_FURNITURE,wallMinimum} from './room-furniture.mjs';
import {VIDEO_FURNITURE,SHOWROOM_PREVIEWS,ENVOY_DECORATIONS} from './video-furniture.mjs';
import {HOME_THEMES,HOME_THEME_RULES} from './home-theme-catalog.mjs';
import {farmDeliveryCatalog} from './farm-delivery-catalog.mjs';
import {FARM_TASKS,FARM_CHALLENGES} from './farm-progress-store.mjs';
import {FARM_SUNLIGHT_RULES} from './farm-sunlight-store.mjs';
import {FARM_WATER_RULES} from './farm-water-store.mjs';
import {FARM_SOW_RULES} from './farm-sow-store.mjs';
import {buildFarmSeedCatalog,FARM_SEED_RULES} from './farm-seed-catalog.mjs';
import {ordinarySeedSourceByProductId} from './farm-ordinary-seed-source.mjs';
import {firstMarketOrdinarySeedSourceByProductId} from './farm-first-market-source.mjs';
import {applyHarvestFootage} from './farm-video-harvest.mjs';
import {marketProduct,buildMarketSeeds,FARM_MARKET_PAGES,FARM_XP_LEVELS} from './farm-video-market.mjs';
import {FARM_BALANCE_RULES,farmRecipeQuotes} from './farm-balance-catalog.mjs';
import {FARM_SUPPLIES,FARM_SUPPLY_RULES} from './farm-supply-catalog.mjs';

const SOURCE_CROPS = Object.freeze([
  ['22000001','棉花','盒子农场种棉花。'],['22000002','草莓','盒子农场种植草莓。'],['22000003','土豆','盒子农场种土豆。'],['22000004','水稻','盒子农场种水稻。'],['22000005','苹果','盒子农场种苹果。'],
  ['22000006','西红柿','盒子农场种西红柿。'],['22000007','小麦','盒子农场种小麦。'],['22000008','甜橙','盒子农场种甜橙。'],['22000009','向日葵','盒子农场种向日葵。'],['22000010','玉米','盒子农场种玉米。'],['22000011','香蕉','盒子农场种香蕉。'],
  ['22000012','竹材','盒子农场种斑竹。'],['22000013','桂木','盒子农场种桂树。'],['22000014','松木','盒子农场种雪松。'],['22000015','银杏木','盒子农场种银杏。'],['22000016','点子草','盒子农场种点子草。'],['22000017','书页花','盒子农场种书页花。'],['22000018','蘑菇伞','盒子农场种蘑菇伞。'],['22000019','风筝草','盒子农场种风筝草。'],['22000020','炫彩花','盒子农场种炫彩花。'],['22000021','不死玫瑰','盒子农场种不死玫瑰。'],
  ['22000023','南瓜','盒子农场种南瓜。'],['22000024','气球草','盒子农场种气球草。'],['22000025','糯米','盒子农场种糯米。'],['22000048','雪花','盒子农场种雪花。'],['22000050','音乐花','盒子农场种音乐花。'],['22000026','满天星','盒子农场种满天星。'],['22000027','火龙果','盒子农场种火龙果。'],['22000028','夏日风铃','盒子农场种夏日风铃。'],['22000029','转转扇','盒子农场种转转扇。'],['22000030','棒棒糖','盒子农场种棒棒糖。'],['22000031','抱抱熊','盒子农场种抱抱熊。'],
  ['22000033','果冻布丁','盒子农场种果冻布丁。'],['22000034','月半弯','盒子农场种月半弯。'],['22000035','萌萌猫','盒子农场种萌萌猫。'],['22000036','蓬蓬莲','盒子农场种蓬蓬莲。'],['22000037','兔耳草','盒子农场种兔耳草。'],['22000042','甜蜜蜂巢','盒子农场种甜蜜蜂巢。'],['22000022','爱心泡泡','盒子农场种爱心泡泡。'],['22000043','七彩小丑','盒子农场种七彩小丑。'],['22000044','汽车嘟嘟','农场种子培育获得。'],['22000049','冰淇淋球','盒子农场种冰淇淋球。'],['22000051','七彩音符','盒子农场种七彩音符。']
]);
const FIRST_CROPS = [
  {id:'22000002',key:'strawberry',seedPrice:16,sellPrice:12,growthMs:540000,yield:9,expectedYield:9,xp:3,level:1,
    source:{kind:'farmProduct',seedSkuRecovered:false,seedPriceConfirmedByVideo:true,growthConfirmedByVideo:true,yieldForecastConfirmedByVideo:true,observedHarvestYield:9,constantYieldReconstructed:true,careYieldBonusReconstructed:true,harvestXpConfirmedByVideo:true,sellPriceConfirmedByVideo:false,video:'v23; x20/x11; ad13 55:29 actual strawberry +9/XP3'},economyReconstructed:true},
  {id:'22000001',key:'cotton',seedPrice:12,sellPrice:1,growthMs:180000,yield:10,expectedYield:13,xp:2,level:1,
    source:{kind:'farmProduct',seedSkuRecovered:false,seedPriceConfirmedByVideo:true,growthConfirmedByVideo:true,yieldForecastConfirmedByVideo:true,observedHarvestYield:10,constantYieldReconstructed:true,harvestXpConfirmedByVideo:true,sellPriceConfirmedByVideo:false,ordinarySaleSource:'tutorial s18; implemented as a local rule',video:'t08 34:20; v19/v20 actual harvest'},economyReconstructed:true},
  {id:'22000004',key:'rice',seedPrice:45,sellPrice:30,growthMs:150000,yield:2,xp:10,level:2},
  {id:'22000005',key:'apple',seedPrice:60,sellPrice:45,growthMs:240000,yield:2,xp:12,level:3}
];
const sourced = (item,index) => ({id:item[0],name:item[1],description:item[2],artIndex:index,source:{kind:'farmProduct',seedSkuRecovered:false},economyReconstructed:true});
const catalogRows=SOURCE_CROPS.map((item,index)=>({
  ...sourced(item,index),key:'crop'+item[0],seedPrice:22+index*4,sellPrice:15+index*3,growthMs:60000+index*15000,yield:2,xp:6+Math.floor(index/2),level:Math.min(9,1+Math.floor(index/5)),researchOnly:item[0]==='22000044'
}));
// Snapshot baseline before the later tooltips were reviewed. Do not edit
// these yields or timers when changing the market: old plants need them.
Object.assign(catalogRows.find(row=>row.id==='22000003'),{seedPrice:21,growthMs:900000,
  source:{kind:'farmProduct',seedSkuRecovered:false,seedPriceConfirmedByVideo:true,growthConfirmedByVideo:true,yieldForecastConfirmedByVideo:false,harvestXpConfirmedByVideo:false,sellPriceConfirmedByVideo:false,video:'episode2 21:27 0030-21m27s.jpg'},economyReconstructed:true});
// Apply ordinary facts after FIRST_CROPS has supplied its local rules, including
// the explicit rice row. Harvest product names and inventory keys stay intact.
const mergedCrops=[...FIRST_CROPS.map(row=>({...catalogRows.find(item=>item.id===row.id),...row})),...catalogRows.filter(row=>!FIRST_CROPS.some(item=>item.id===row.id))];
const preVideoCrops=Object.freeze(mergedCrops.map(crop=>{
  const fact=ordinarySeedSourceByProductId(crop.id)??firstMarketOrdinarySeedSourceByProductId(crop.id);
  if(!fact)return Object.freeze(crop);
  return Object.freeze({...crop,seedPrice:fact.seedPrice,growthMs:fact.growthMs,expectedYield:null,
    source:{...crop.source,seedSkuRecovered:false,seedPriceConfirmedByVideo:true,growthConfirmedByVideo:true,
      yieldForecastConfirmedByVideo:false,harvestXpConfirmedByVideo:false,unlockLevelConfirmedByVideo:false,sellPriceConfirmedByVideo:false,
      historicalSeedSku:null,historicalSeedToProductMapping:null,expectedYield:null,harvestXp:null,requiredFarmLevel:null,
      semanticProductMappingReconstructed:true,video:'episode2 continuous/'+fact.frame,page:fact.page,cell:fact.cell,productAssociation:fact.productAssociation,...fact.sourceMetadata},economyReconstructed:true});
}));
const preVideoSeeds=buildFarmSeedCatalog(preVideoCrops);
const preservedPlants=new Map(preVideoSeeds.map(seed=>[seed.id,seed]));
export const priorPlantingSeed=id=>preservedPlants.get(id);
export const CROPS=Object.freeze(preVideoCrops.map(crop=>marketProduct(applyHarvestFootage(crop))));
export const FARM_SEEDS=buildMarketSeeds(preVideoSeeds,CROPS,applyHarvestFootage);

// Recipes, cost, guaranteed output and durations are explicit local rules. The
// source confirms crystal+seed study and the researched car seed, not a formula.
export const SEED_RECIPES=Object.freeze([
  {id:'study-potato',inputId:'22000002',inputQuantity:2,resultId:'22000003',resultQuantity:2,crystalCost:3,durationMs:30000,level:1},
  {id:'study-tomato',inputId:'22000001',inputQuantity:2,resultId:'22000006',resultQuantity:2,crystalCost:4,durationMs:45000,level:2},
  {id:'study-idea',inputId:'22000004',inputQuantity:2,resultId:'22000016',resultQuantity:2,crystalCost:5,durationMs:60000,level:2},
  {id:'study-book',inputId:'22000016',inputQuantity:2,resultId:'22000017',resultQuantity:2,crystalCost:5,durationMs:60000,level:4},
  {id:'study-umbrella',inputId:'22000017',inputQuantity:2,resultId:'22000018',resultQuantity:2,crystalCost:6,durationMs:75000,level:4},
  {id:'study-bubble',inputId:'22000024',inputQuantity:2,resultId:'22000022',resultQuantity:2,crystalCost:8,durationMs:90000,level:5},
  {id:'study-car',inputId:'22000029',inputQuantity:2,resultId:'22000044',resultQuantity:2,crystalCost:10,durationMs:120000,level:6},
  {id:'study-notes',inputId:'22000050',inputQuantity:2,resultId:'22000051',resultQuantity:2,crystalCost:10,durationMs:120000,level:6},
  // Local optional recipes. They do not replace any shelf item, planting level
  // or existing research quote. All inputs are ordinary, not multi-yield jars.
  {id:'study-pudding',inputId:'22000002',inputQuantity:1,pollen:'red',pollenQuantity:1,resultId:'22000033',resultQuantity:1,crystalCost:1,durationMs:45000,level:1},
  {id:'study-moon',inputId:'22000016',inputQuantity:1,pollen:'purple',pollenQuantity:1,resultId:'22000034',resultQuantity:1,crystalCost:1,durationMs:60000,level:3},
  {id:'study-cat',inputId:'22000025',inputQuantity:1,pollen:'three',pollenQuantity:1,resultId:'22000035',resultQuantity:1,crystalCost:1,durationMs:75000,level:4},
  {id:'study-lotus',inputId:'22000004',inputQuantity:1,pollen:'five',pollenQuantity:1,resultId:'22000036',resultQuantity:1,crystalCost:1,durationMs:90000,level:6},
  {id:'study-rabbit',inputId:'22000001',inputQuantity:1,pollen:'seven',pollenQuantity:1,resultId:'22000037',resultQuantity:1,crystalCost:1,durationMs:120000,level:6}
].map(row=>Object.freeze({...row,reconstructed:true})));
export const FURNITURE = Object.freeze([
  {id:'14017',key:'bed',name:'梦窝窝小床',price:800,width:180,height:145},
  {id:'14021',key:'stool',name:'木木小凳',price:100,width:70,height:85},
  {id:'14026',key:'leafchair',name:'绿叶椅',price:80,width:100,height:115},
  {id:'14020',key:'dresser',name:'木木抽屉柜',price:300,width:135,height:140},
  {id:'14039',key:'melontable',name:'蜜瓜桌',price:300,width:135,height:95},
  {id:'14001',key:'flowerpot',name:'花盆',price:20,width:70,height:90},
  {id:'14196',key:'reindeerbed',name:'麋鹿床',price:750,width:225,height:225,image:'/legacy/life/reindeer-bed-v1.png',
    source:{originalIdRecovered:true,nameRecovered:true,priceRecovered:true,priceSource:'config.xml:1021',permanentConfirmedByVideo:true,appearanceConfirmedByVideo:true,video:'0904-k2 15:04 gift; 1124-l26 18:44 room; episode2 continuous/0022-18m23s placement',originalArtRecovered:false,artReconstructed:true,purchaseNotObserved:true}},
  // These twelve coin rows retain their matching XML/video price evidence.
  // Later rows may prioritize clear video prices over an older XML price;
  // record that conflict per item rather than treating it as a purchase block.
  // Crystal, badge-unknown and unresolved-ID previews stay unregistered.
  ...[
    ['14369','candlefloor','蜡烛地灯',50,70,105,'lights',1189,'0020-17m38s'],
    ['14388','carplight','鲤鱼灯',200,100,125,'lights',1206,'0020-17m38s'],
    ['14350','sharpenlight','转笔刀地灯',120,85,130,'lights',1168,'0020-17m38s'],
    ['14342','pinlamp','图钉台灯',100,95,105,'lights',1160,'0020-17m38s'],
    ['14341','pinwalllight','图钉壁灯',80,105,110,'lights',1159,'0020-17m38s'],
    ['14347','fishhanging','小鱼挂饰',50,110,100,'decoration',1165,'0021-18m00s'],
    ['14345','flowers','鲜花',25,85,115,'decoration',1163,'0021-18m00s'],
    ['14344','watermelon','西瓜',10,105,80,'decoration',1162,'0021-18m00s'],
    ['14340','gridcarpet','田字格地毯',60,180,95,'decoration',1158,'0021-18m00s'],
    ['14337','pinkflower','粉红花',5,90,90,'decoration',1155,'0021-18m00s'],
    ['14336','greenleaf','绿叶子',5,95,75,'decoration',1154,'0021-18m00s'],
    ['14334','appledecor','苹果',10,80,95,'decoration',1152,'0021-18m00s']
  ].map(([id,key,name,price,width,height,category,line,frame])=>Object.freeze({id,key,name,price,width,height,category,currency:'coins',
    source:{originalIdRecovered:true,nameRecovered:true,priceConfirmedByVideo:true,currencyConfirmedByVideo:true,priceSource:'config.xml:'+line,video:'episode2 continuous/'+frame,originalArtRecovered:false,artReconstructed:true,placementSizeReconstructed:true}})),
  // Clear-v2 decoded goods confirm these fourteen ordinary coin rows. The
  // frame names identify visible content, not certified video timecodes.
  // Square placement sizes, permanence and gifting use existing local rules;
  // neither native post values nor historical gift permissions are inferred.
  ...[
    ['14387','dragonnewyear','龙年年画',260,1204,1,2,5],
    ['14386','redlantern','红灯笼',150,1205,1,3,5],
    ['14385','windowpaper','窗花',100,1203,1,4,5],
    ['14384','springcouplet','春联',150,1202,1,5,5],
    ['14383','calendar2012','2012年挂历',1,1201,1,6,5],
    ['14378','yellowstar','黄星闪闪',20,1196,1,8,5],
    ['14377','snowflake','小雪片',10,1188,1,9,5],
    ['14367','bubblingpot','咕嘟咕嘟锅',245,1185,2,3,5],
    ['14363','sadpumpkin','苦脸南瓜贴',20,1181,2,5,5],
    ['14362','evilpumpkin','邪恶南瓜贴',20,1180,2,6,5],
    ['14361','smilingpumpkin','笑笑南瓜贴',20,1179,2,7,5],
    ['14360','glowingeyeball','发光眼球',249,1178,2,8,6],
    ['14359','smallbone','可爱小骨头',20,1177,2,9,5],
    ['14351','soccerball','足球',30,1169,2,10,5]
  ].map(([id,key,name,price,line,page,cell,kind])=>Object.freeze({id,key,name,price,width:100,height:100,category:'decoration',currency:'coins',
    source:{originalIdRecovered:true,nameRecovered:true,priceConfirmedByVideo:true,currencyConfirmedByVideo:true,
      priceSource:'config.xml:'+line,configPath:'outputs/original-flash-assets/source/config.xml',originalConfigKind:kind,
      video:'episode2 source-live-decor-clear-v2/'+(page===1?'04-observed-1069.png':'11-observed-1075.png'),sourceVideoPage:page,sourceVideoCell:cell,videoTimecodeCertified:false,
      originalArtRecovered:false,artReconstructed:true,placementSizeReconstructed:true,placementSizeSource:'local-reconstruction',
      permanenceSource:'existing-local-furniture-rule',giftRuleSource:'existing-local-furniture-transfer',originalPostMeaningRecovered:false,originalGiftPermissionRecovered:false,purchaseNotObserved:true}})),
  // The recording confirms150 coins for these two lamps. Native XML200 is
  // older conflicting evidence, not the authoritative price for this batch.
  // Dimensions, permanence and gifting follow existing local furniture rules;
  // no source duration, post meaning or historical gift permission is inferred.
  ...[
    ['14396','springfloorlight','春天落地灯',1212,3],
    ['14389','lotuslight','荷花灯',1207,4]
  ].map(([id,key,name,line,cell])=>Object.freeze({id,key,name,price:150,width:100,height:112,category:'lights',currency:'coins',
    source:{originalIdRecovered:true,nameRecovered:true,priceConfirmedByVideo:true,currencyConfirmedByVideo:true,
      priceSource:'episode2 continuous/0020-17m38s.jpg',pricePriority:'video',
      configPath:'outputs/original-flash-assets/source/config.xml',configPriceSource:'config.xml:'+line,configPrice:200,priceConflict:true,originalConfigKind:6,
      video:'episode2 continuous/0020-17m38s.jpg',sourceVideoPage:1,sourceVideoCell:cell,videoTimecodeCertified:false,
      originalArtRecovered:false,artReconstructed:true,placementSizeReconstructed:true,placementSizeSource:'local-reconstruction',
      permanenceSource:'existing-local-furniture-rule',giftRuleSource:'existing-local-furniture-transfer',
      originalPostMeaningRecovered:false,originalGiftPermissionRecovered:false,purchaseNotObserved:true}})),
  ...VIDEO_FURNITURE,...ROOM_FURNITURE,...FOREST_FURNITURE
]);
export const LIFE_RULES = Object.freeze({
  reconstructed:true,
  // The field has 20 selectable patches; sowing/boost ledgers still use 12 stable plot IDs.
  plotLevels:[1,1,1,1,2,2,3,3,4,4,5,5],
  plotExpansion:Object.freeze({beds:20,initial:4,cost:100,priceConfirmedFor:5}),
  xpLevels:FARM_XP_LEVELS,
  resourceInitial:8,resourceMax:FARM_WATER_RULES.capacity,resourceRegenMax:12,resourceRegenMs:180000,
  careReduction:0.15,careYieldBonus:1,
  maxCrystals:1000000,crystalRewards:{water:1,sun:1,sellPerItem:1,closeWater:1},
  breedingSlots:3,butterflyCost:3,maxButterflies:4,butterflyDurationMs:300000,maxActiveButterflies:12,
  butterflyCareReduction:0.05,butterflyDailyLimit:5,tapLeakIntervalMs:21600000,
  maxQuantity:99,maxCropInventory:9999,maxFurniture:200,maxRoomPlacements:32,
  homeCheckout:true,homeModels:true,
  homeWallY:Object.freeze(Object.fromEntries(FURNITURE.filter(wallMinimum).map(item=>[item.id,wallMinimum(item)]))),
  homeRooms:['mushroom1','garden1','bear1','strawberry1'],
  homeNameChoices:Object.freeze(['客房','书房','卧室','客厅','厨房','娱乐室','卫生间']),
  homeRoomDefaults:Object.freeze({mushroom1:'客房',garden1:'书房',bear1:'卧室',strawberry1:'格子4'}),
  homeBounds:{minX:80,maxX:930,minY:260,maxY:540},
  farm:{maxWater:FARM_WATER_RULES.capacity,maxSun:FARM_SUNLIGHT_RULES.capacity,resourceRegenMax:12,regenMs:180000,levelXp:FARM_XP_LEVELS,maxCrystals:1000000,crystalRewards:{water:1,sun:1,sellPerItem:1,closeWater:1},breedingSlots:3,butterflyCost:3,maxButterflies:4,butterflyDurationMs:300000,maxActiveButterflies:12,butterflyCareReduction:0.05,butterflyDailyLimit:5,tapLeakIntervalMs:21600000}
});
// The June 2012 notice names the sofa. The identifier, illustration
// and size belong to this local replay, outside the trading catalogue.
// config.xml item 14316, quest 381502. Its catalog price is not a shop offer.
export const PANDA_SOFA=Object.freeze({id:'14316',name:'派派福熊猫沙发',category:'seating',width:178,height:142,
  souvenir:true,reconstructed:true,func:'changeFrame',image:'/legacy/life/showroom/panda-sofa.svg',
  alternate:'/legacy/life/showroom/panda-nap.svg'});
// Official post of 2012-06-05 names both presents. The bath ID, art and size are local.
export const WISH_BATH=Object.freeze({id:'local-wish-bath',name:'水晶鞋浴缸',category:'other',width:182,height:128,
  souvenir:true,reconstructed:true,image:'/legacy/life/showroom/wish-bath.svg'});
export const PRINCE_SOFA=Object.freeze({id:'30030001',name:'南瓜车沙发',category:'seating',width:164,height:132,
  souvenir:true,reconstructed:true,image:'/legacy/life/showroom/pumpkin-coach.svg'});
// A piece can be placed and shown at the fair without being ordinary shop stock.
// config.xml 14138, kind 1. Local illustration and gift selection.
// This piece is only awarded at the station, never sold as retail stock.
export const SWEET_VANITY=Object.freeze({id:'14138',name:'甜心梳妆台',category:'cabinet',
  width:148,height:182,souvenir:true,reconstructed:true,image:'/legacy/life/showroom/sweet-vanity.svg'});
const placeable=new Map([...FURNITURE,...PATTERN_FURNITURE,...SPRINT_CUPS,SPRINT_FIVE_CUP,BOX_RECORD_PRIZE,...GALA_SET,...GALA_EXTRAS,...SPRING_FURNITURE,
  PRINCE_SOFA,WISH_BATH,PANDA_SOFA,SWEET_VANITY,...SHOWROOM_PREVIEWS,...ENVOY_DECORATIONS].map(item=>[item.id,item]));
export const placeableFurniture=id=>placeable.get(id);

export const lifeCatalog = () => ({cabinSeed:CABIN_SEED,fortuneSeeds:FORTUNE_SEEDS,talentSeeds:TALENT_SEEDS,pollen:FARM_POLLEN,crops:CROPS,seeds:FARM_SEEDS,farmMarketPages:FARM_MARKET_PAGES,farmSupplies:FARM_SUPPLIES,furniture:FURNITURE,patterns:PATTERN_FURNITURE,prizes:SPRINT_CUPS,sprintFivePrize:SPRINT_FIVE_CUP,boxRecordPrize:BOX_RECORD_PRIZE,souvenirs:GALA_SET,stationSouvenirs:GALA_EXTRAS,springFurniture:SPRING_FURNITURE,princeFurniture:PRINCE_SOFA,wishFurniture:WISH_BATH,pandaFurniture:PANDA_SOFA,sweetVanity:SWEET_VANITY,showroomPreviews:SHOWROOM_PREVIEWS,envoyDecorations:ENVOY_DECORATIONS,themes:HOME_THEMES,recipes:farmRecipeQuotes(SEED_RECIPES,FARM_SEEDS),deliveries:farmDeliveryCatalog(),farmTasks:FARM_TASKS,farmChallenges:FARM_CHALLENGES,rules:{...LIFE_RULES,farmSupplies:FARM_SUPPLY_RULES,homeThemes:HOME_THEME_RULES,sunlight:FARM_SUNLIGHT_RULES,waterPurchase:FARM_WATER_RULES,sowing:FARM_SOW_RULES,seedVariants:FARM_SEED_RULES,futurePlanting:FARM_BALANCE_RULES}});
