// Six continuous-frame facts plus the newly readable official-web musicflower.
// Product IDs are recovered XML product identities, not historical seed SKUs.
// The bamboo/竹材 association comes from the explicit XML description.
const musicflowerOldSnapshot=(version,expectedYield)=>Object.freeze({
  version,growthMs:435000,yield:2,expectedYield,xp:18,
  careReduction:0.15,careYieldBonus:1,careWaterYieldBonus:1,careSunYieldBonus:1
});
export const EPISODE2_ORDINARY_SEED_SOURCE=Object.freeze([
  {productId:'22000012',productName:'竹材',seedName:'斑竹',seedPrice:10,growthMinutes:9,oldLocalSeedPrice:66,oldLocalGrowthMs:225000,page:2,cell:'R1C1',frame:'0031-21m50s.jpg',productAssociation:'XML description says 盒子农场种斑竹。'},
  {productId:'22000023',productName:'南瓜',seedName:'南瓜',seedPrice:30,growthMinutes:15,oldLocalSeedPrice:106,oldLocalGrowthMs:375000,page:2,cell:'R1C5',frame:'0031-21m50s.jpg',productAssociation:'readable name matches XML farm product'},
  {productId:'22000004',productName:'水稻',seedName:'水稻',seedPrice:24,growthMinutes:18,oldLocalSeedPrice:45,oldLocalGrowthMs:150000,page:2,cell:'R1C6',frame:'0031-21m50s.jpg',productAssociation:'readable name matches XML farm product'},
  {productId:'22000018',productName:'蘑菇伞',seedName:'蘑菇伞',seedPrice:19,growthMinutes:21,oldLocalSeedPrice:90,oldLocalGrowthMs:315000,page:3,cell:'R2C2',frame:'0029-21m04s.jpg',productAssociation:'readable name matches XML farm product'},
  {productId:'22000020',productName:'炫彩花',seedName:'炫彩花',seedPrice:30,growthMinutes:15,oldLocalSeedPrice:98,oldLocalGrowthMs:345000,page:2,cell:'R2C5',frame:'0031-21m50s.jpg',productAssociation:'readable name matches XML farm product'},
  {productId:'22000024',productName:'气球草',seedName:'气球草',seedPrice:20,growthMinutes:18,oldLocalSeedPrice:110,oldLocalGrowthMs:390000,page:1,cell:'R2C6',frame:'0030-21m27s.jpg',productAssociation:'readable name matches XML farm product'},
  {productId:'22000050',productName:'音乐花',seedName:'音乐花',seedPrice:21,growthMinutes:15,
    oldLocalSeedPrice:122,oldLocalGrowthMs:435000,page:2,cell:'R1C3',frame:'market-page2-1255_284.png',
    productAssociation:'readable seed name semantically matches the recovered XML musicflower product; historical seed relation unknown',
    oldLocalSnapshots:Object.freeze({withoutSeedId:musicflowerOldSnapshot(1,null),ordinarySeedId:musicflowerOldSnapshot(2,2)}),
    sourceMetadata:Object.freeze({
      video:'episode2 official Youku web 20:55.284',
      sourceFrame:'work/episode2-web-source-20261025/frames/market-page2-1255_284.png',
      sourceFrameSha256:'bcc21711870317a7ba8f9a2e6110b2c30202f1a4b1c12fd67d5a92f5b395f247',
      sourceTimeSeconds:1255.283722,sourceLockOverlayVisible:false,
      nearbyFarmLevelObservation:Object.freeze({level:5,timeSeconds:1292.003076,
        sourceFrame:'work/episode2-web-source-20261025/frames/farm-unlock-dialog-1292_003.png',
        sourceFrameSha256:'3702a4cb8fb5f201fe4c5946172a41d840d7e695af673a54f72f6f5e692fa2fa'}),
      localLevelBoundary:'Local level6 is retained; the source has no visible lock and a nearby farmLV5 observation. Exact original requiredFarmLevel remains unknown.'
    })}
].map(row=>Object.freeze({...row,growthMs:row.growthMinutes*60000,historicalSeedSku:null,historicalSeedToProductMapping:null,expectedYield:null,harvestXp:null,requiredFarmLevel:null})));

export function ordinarySeedSourceByProductId(productId){
  return EPISODE2_ORDINARY_SEED_SOURCE.find(row=>row.productId===productId)??null;
}
