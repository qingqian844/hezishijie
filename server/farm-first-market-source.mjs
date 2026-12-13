// Readable facts from episode 1's actual 1/5 market, with limited matching
// quotes on episode 2's obscured 1/5. This is not the tutorial's 1/4 catalog.
// Product associations and seed identities below are explicit local mappings;
// no historical p20_ SKU or full five-page ordering has been recovered.
const evidence=(cell,secondEpisodeQuoteMatches)=>Object.freeze({
  evidenceEpisode:1,video:'episode1 full/2060-t08.jpg actual 1/5',page:1,cell,
  sourceFrameSha256:'c8a7250fb9fda920ce7a0bc192460dcf5a79260b09cc63cb2d1912d73a7c4a5b',
  secondEpisodeVideo:'episode2 continuous/0030-21m27s.jpg partial 1/5',
  secondEpisodeFrameSha256:'dfea947dfbb0d61f5bb33beb1900cb43461cb1fd8b3e649d73bb45567b2d0a2e',
  secondEpisodeSameCellQuoteConfirmed:secondEpisodeQuoteMatches,
  secondEpisodeFullCellIdentityRecovered:false,allFivePagesOrderingRecovered:false,
  historicalSeedSku:null,historicalSeedToProductMapping:null,
  expectedYield:null,harvestXp:null,requiredFarmLevel:null
});
const oldSnapshot=(growthMs,xp,hasSeedId)=>Object.freeze({
  version:hasSeedId?2:1,growthMs,yield:2,expectedYield:hasSeedId?2:null,xp,
  careReduction:0.15,careYieldBonus:1,careWaterYieldBonus:1,careSunYieldBonus:1
});

export const FIRST_MARKET_ORDINARY_SEED_SOURCE=Object.freeze([
  {productId:'22000022',productName:'爱心泡泡',seedName:'爱心泡泡',seedPrice:79,growthMinutes:45,
    oldLocalSeedPrice:174,oldLocalGrowthMs:630000,oldLocalYield:2,oldLocalXp:25,
    oldLocalSnapshots:Object.freeze({withoutSeedId:oldSnapshot(630000,25,false),ordinarySeedId:oldSnapshot(630000,25,true)}),
    sourceMetadata:evidence('R1C4',false)},
  {productId:'22000016',productName:'点子草',seedName:'点子草',seedPrice:11,growthMinutes:6,
    oldLocalSeedPrice:82,oldLocalGrowthMs:285000,oldLocalYield:2,oldLocalXp:13,
    oldLocalSnapshots:Object.freeze({withoutSeedId:oldSnapshot(285000,13,false),ordinarySeedId:oldSnapshot(285000,13,true)}),
    sourceMetadata:evidence('R2C3',true)}
].map(row=>Object.freeze({...row,growthMs:row.growthMinutes*60000,page:1,cell:row.sourceMetadata.cell,
  productAssociation:'readable seed name semantically mapped to the recovered XML farm product; historical seed relation unknown',
  historicalSeedSku:null,historicalSeedToProductMapping:null,expectedYield:null,harvestXp:null,requiredFarmLevel:null})));

export const FIRST_MARKET_MULTI_SEED_SOURCE=Object.freeze([
  {id:'seed-e2-cotton-multi',cropId:'22000001',name:'多产棉花',seedPrice:45,growthMinutes:120,imageKey:'cotton',cell:'R1C5',secondEpisodeQuoteMatches:false},
  {id:'seed-e2-strawberry-multi',cropId:'22000002',name:'多产草莓',seedPrice:82,growthMinutes:240,imageKey:'strawberry',cell:'R2C2',secondEpisodeQuoteMatches:true},
  {id:'seed-e2-heartbubble-multi',cropId:'22000022',name:'多产爱心泡泡',seedPrice:400,growthMinutes:1200,imageKey:'heartbubble',cell:'R1C6',secondEpisodeQuoteMatches:true},
  {id:'seed-e2-dotgrass-multi',cropId:'22000016',name:'多产点子草',seedPrice:20,growthMinutes:180,imageKey:'dotgrass',cell:'R2C5',secondEpisodeQuoteMatches:true}
].map(({secondEpisodeQuoteMatches,...row})=>Object.freeze({...row,sourceMetadata:evidence(row.cell,secondEpisodeQuoteMatches)})));

export function firstMarketOrdinarySeedSourceByProductId(productId){
  return FIRST_MARKET_ORDINARY_SEED_SOURCE.find(row=>row.productId===productId)??null;
}
