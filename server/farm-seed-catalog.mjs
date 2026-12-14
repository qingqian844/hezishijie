// Episode 2 exposes different seed variants for the same harvested product.
// These IDs are local identities, not recovered historical p20_ seed SKUs.
import {ordinarySeedSourceByProductId} from './farm-ordinary-seed-source.mjs';
import {FIRST_MARKET_MULTI_SEED_SOURCE} from './farm-first-market-source.mjs';
const MULTI_SEEDS = Object.freeze([
  {id:'seed-e2-potato-multi',cropId:'22000003',name:'多产土豆',seedPrice:98,growthMinutes:360,frame:'0031-21m50s.jpg',cell:'R1C2',imageKey:'potato'},
  {id:'seed-e2-pumpkin-multi',cropId:'22000023',name:'多产南瓜',seedPrice:60,growthMinutes:360,frame:'0029-21m04s.jpg',cell:'R1C1',imageKey:'pumpkin'},
  {id:'seed-e2-rice-multi',cropId:'22000004',name:'多产水稻',seedPrice:113,growthMinutes:480,frame:'0029-21m04s.jpg',cell:'R1C2',imageKey:'rice'},
  {id:'seed-e2-apple-multi',cropId:'22000005',name:'多产苹果',seedPrice:105,growthMinutes:300,frame:'0029-21m04s.jpg',cell:'R2C3',imageKey:'apple'},
  ...FIRST_MARKET_MULTI_SEED_SOURCE
].map(Object.freeze));

export const FARM_SEED_RULES = Object.freeze({
  version:1,
  historicalSeedSkuRecovered:false,
  ordinaryStockKeysPreserved:true,
  multiYieldMultiplier:4,
  multiXpMultiplier:2,
  multiLevelRule:'use marketLevel to buy, level to plant; old stock remains plantable',
  multiCareReduction:0.15,
  multiCareWaterYieldBonus:1,
  multiCareSunYieldBonus:1,
  reconstructed:true,
  source:{seedPriceAndGrowthConfirmedByVideo:true,productMapping:'semantic local mapping by the readable crop name; historical SKU relation not recovered',yield:'recorded forecast when available, otherwise local base with seed cost floor',xp:'recorded XP when available, otherwise local',level:'local ordinary unlock level, not recovered',care:'local existing farm rules, not recovered'}
});

export function buildFarmSeedCatalog(crops){
  const ordinary=crops.map(crop=>Object.freeze({...crop,name:ordinarySeedSourceByProductId(crop.id)?.seedName??crop.name,
    seedId:crop.id,cropId:crop.id,variant:'ordinary',source:{...crop.source,kind:'farmSeed',localSeedId:crop.id,legacyStockKeyPreserved:true}}));
  const multi=MULTI_SEEDS.map(({sourceMetadata,...row})=>{
    const crop=crops.find(item=>item.id===row.cropId);
    if(!crop)throw Error('Missing farm product for local multi seed: '+row.cropId);
    return Object.freeze({...crop,...row,seedId:row.id,variant:'multi',key:'multi-'+row.imageKey,
      growthMs:row.growthMinutes*60000,yield:crop.yield*FARM_SEED_RULES.multiYieldMultiplier,xp:crop.xp*FARM_SEED_RULES.multiXpMultiplier,
      expectedYield:null,image:'/legacy/life/episode2/seed-multi-'+row.imageKey+'-v1.png',researchOnly:false,economyReconstructed:true,
      source:{kind:'farmSeed',localSeedId:row.id,seedSkuRecovered:false,seedPriceConfirmedByVideo:true,growthConfirmedByVideo:true,
        yieldForecastConfirmedByVideo:false,harvestXpConfirmedByVideo:false,unlockLevelConfirmedByVideo:false,semanticProductMappingReconstructed:true,
        video:'episode2 continuous/'+row.frame,cell:row.cell,originalArtRecovered:false,artReconstructed:true,...sourceMetadata}});
  });
  return Object.freeze([...ordinary,...multi]);
}
