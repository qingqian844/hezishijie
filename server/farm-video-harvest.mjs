import {RICE_ID,RICE_PRICE} from './farm-rice.mjs';

// Only the quoted totals/forecasts and XP below were visible. These are local
// product keys, not seed SKUs. The old crop list remains available for reading
// incomplete pre-update saves; no retroactive harvest, clock or wallet edits.
const sales = new Map([
  ['22000016', [24,24]], ['22000026', [12,24]],
  ['22000017', [42,84]], ['22000002', [36,72]]
]);
const harvests = new Map([
  [RICE_ID, [10,6,'episode2 25:05–25:08 / 26:05–26:11']],
  ['22000022', [10,15,'episode1 34:20']],
  ['22000024', [12,18,'episode2 20:52']],
  ['22000021', [2,36,'episode2 21:15']],
  ['22000006', [8,12,'episode2 21:02']],
  ['22000003', [8,5,'episode2 21:25']],
  ['22000042', [5,12,'episode2 21:50']],
  ['seed-e2-potato-multi', [38,6,'episode2 21:53']],
  ['seed-e2-corn-multi', [41,33,'episode2 21:14']],
  ['22000016', [12,8,'episode2 19:58 / 22:26']],
  ['22000017', [8,14,'episode2 21:51 / 22:16–22:26']],
  ['22000026', [12,20,'episode2 22:17–22:24']],
  ['seed-e2-strawberry-multi', [45,3,'episode1 34:38']],
  ['seed-e2-heartbubble-multi', [50,75,'episode1 34:37–34:39']]
]);

// A visible *unlocked* tile establishes an upper bound, not the precise
// threshold. Never increase a previous local threshold for an existing seed.
const availableBy = new Map([
  ['22000016',3],['22000022',3],['seed-e2-heartbubble-multi',3],
  ['22000050',5],['22000026',5]
]);

export function applyHarvestFootage(row) {
  const sale=sales.get(row.cropId??row.id), harvest=harvests.get(row.id), level=availableBy.get(row.id);
  const rice=(row.cropId??row.id)===RICE_ID;
  if(!sale && !harvest && !level && !rice)return row;
  const source={...row.source}, item={...row,source};
  if(rice){
    // The warehouse tooltip quotes one coin. No sale or confirmation is visible.
    item.sellPrice=RICE_PRICE;
    Object.assign(source,{sellPriceConfirmedByVideo:true,sellPriceVideo:'episode2 26:03',saleConfirmedByVideo:false});
  }
  if(sale){
    const [quantity,coins]=sale;
    item.sellPrice=coins/quantity;
    Object.assign(source,{sellPriceConfirmedByVideo:true,saleVideo:'episode2 23:25–23:37',saleQuantity:quantity,saleCoins:coins});
  }
  if(harvest){
    const [expectedYield,xp,harvestVideo]=harvest;
    // The game displays a forecast. The local engine still uses a deterministic
    // base plus any individual planting's care and boost bonuses.
    Object.assign(item,{expectedYield,yield:expectedYield,xp});
    Object.assign(source,{expectedYield,harvestXp:xp,harvestVideo,constantYieldReconstructed:true,
      yieldForecastConfirmedByVideo:true,harvestXpConfirmedByVideo:true});
  }
  if(level){
    item.level=Math.min(item.level,level);
    Object.assign(source,{observedAvailableByLevel:level,unlockLevelConfirmedByVideo:false});
  }
  if(row.id==='22000017'){
    // The 21:51 hover confirms 12 minutes despite the covered shelf label.
    Object.assign(item,{seedPrice:15,growthMs:12*60000});
    Object.assign(source,{seedPriceConfirmedByVideo:true,seedPriceVideo:'episode2 20:56 / 21:51',growthConfirmedByVideo:true});
  }else if(row.id==='22000026'){
    // Not on any of the five visible shelves. Keep a supplementary local seed
    // at a feasible price for its now-known 24-coin harvest.
    item.seedPrice=22;
    source.seedPriceConfirmedByVideo=false;
  }else if(row.id==='seed-e2-dotgrass-multi'){
    // No direct quote for this forecast: keep local multipliers, explicitly
    // leaving the two tooltip fields unconfirmed.
    item.yield=4*harvests.get('22000016')[0];
    item.xp=2*harvests.get('22000016')[1];
  }
  Object.freeze(source);
  return Object.freeze(item);
}
