import {OLD_MULTI,RICE_MULTI_ID} from './farm-rice.mjs';

// Market order is independent of the product and stock-key order. The IDs in
// these rows are the last two digits of our farm product keys. Both varieties
// produce the same item; their prices, stock, growth clocks and XP are separate.
// Fields: product, local key, ordinary price/minutes, multi price/minutes,
// ordinary/multi purchase levels, and optional seed name (not harvested name).
// Negative minutes = unreadable on-screen timer; use a local estimate.
// Grades beyond the clearly visible tooltips are local progression, not claims
// about the original game. In particular keep the potato quest possible at LV4.
const rows=[
  [1,'cotton',12,3,45,120,1,2],
  [25,'glutinous',5,9,25,-240,1,3],
  [2,'strawberry',16,9,82,240,1,3],
  [22,'heartbubble',79,45,400,1200,3,3],
  [16,'dotgrass',11,6,20,180,3,4],
  [3,'potato',21,15,98,360,4,4],
  [24,'balloongrass',20,18,40,480,5,6],
  [12,'bamboo',10,9,75,240,5,7,'斑竹'],
  [50,'musicflower',21,15,98,360,5,8],
  [23,'pumpkin',30,15,60,360,6,8],
  [4,'rice',24,18,113,480,6,8],
  [17,'bookflower',15,12,30,300,6,8],
  [42,'honeycomb',30,15,60,360,6,9],
  [43,'clown',30,15,60,360,7,9],
  [20,'colorflower',30,15,60,360,7,9],
  [5,'apple',28,-12,105,300,9,10],
  [18,'umbrella',19,21,36,540,9,11],
  [6,'tomato',34,15,165,360,10,11],
  [13,'osmanthus',10,15,80,360,10,11,'桂树'],
  [7,'wheat',42,21,195,540,11,12],
  [19,'kite',26,33,49,840,12,12],
  [8,'orange',48,-24,200,600,13,14],
  [14,'pine',10,24,85,600,13,15,'雪松'],
  [29,'pinwheel',33,48,60,1200,14,16],
  [9,'sunflower',57,36,208,900,15,16],
  [10,'corn',62,30,255,720,17,19],
  [21,'rose',43,60,69,1440,18,19],
  [11,'banana',79,-42,300,1080,19,20],
  [15,'ginkgo',10,36,90,900,19,20,'银杏']
];
// Episode 1 34:27 / 44:28, episode 2 20:52–21:16. Negative = crowned jar.
const shelves=[
  [1,25,2,22,-1,-22,-25,-2,16,3,-16,24],
  [12,-3,50,-24,23,4,17,-12,42,43,20,-50],
  [-23,-4,-17,-42,-43,-20,5,18,-5,6,13,-18],
  [-6,-13,7,19,-7,-19,8,14,29,-8,9,-14],
  [-29,-9,10,21,-10,-21,11,15,-11,-15]
];
// Local unit prices for crops with no recorded sale. The previous indexed
// fallbacks paid up to 132 coins per unit for 30-coin seeds. They must not
// multiply into that scale when replacing synthetic yields with real forecasts.
const localPrices=new Map([[3,5],[6,6],[22,10],[24,3],[42,9],[43,65],[50,75]]);
const market=new Map(),productId=n=>'220000'+String(n).padStart(2,'0');
for(const [n,key,price,mins,premium,longMins,minLevel,longLevel,name] of rows){
  const cropId=productId(n);
  market.set(n,{id:cropId,cropId,key,price,mins,minLevel,name});
  market.set(-n,{id:'seed-e2-'+key+'-multi',cropId,key,price:premium,mins:longMins,minLevel:longLevel,name});
}
export const FARM_MARKET_PAGES=Object.freeze(shelves.map(page=>Object.freeze(page.map(n=>market.get(n).id))));
export const FARM_XP_LEVELS=Object.freeze([0,10,30,60,100,160,240,360,500,680,900,1160,1460,1800,2200,2660,3180,3760,4400,5100]);
const position=new Map(shelves.flatMap((page,p)=>page.map((n,i)=>[n,{marketPage:p+1,marketCell:'R'+(i<6?1:2)+'C'+(1+i%6)}])));
const knownArt=new Set([1,2,3,4,12,16,18,20,22,23,24,50,-1,-2,-3,-4,-5,-16,-22,-23]);
const imageFor=n=>'/legacy/life/market/'+(n<0?'multi-':'ordinary-')+market.get(n).key+'.svg';
function itemFacts(item,n){
  const {price,mins,minLevel}=market.get(n),sellPrice=localPrices.get(Math.abs(n))??item.sellPrice;
  const source={...item.source,...position.get(n),seedPriceConfirmedByVideo:true,growthConfirmedByVideo:mins>0,
    marketVideo:'episode2 20:52–21:16',marketLevelReconstructed: ![6,17,42,-10].includes(n)};
  if(localPrices.has(Math.abs(n)))source.sellPriceConfirmedByVideo=false;
  return Object.freeze({...item,seedPrice:price,sellPrice,growthMs:Math.abs(mins)*60000,
    level:Math.min(item.level,minLevel),marketLevel:minLevel,source:Object.freeze(source)});
}
export function marketProduct(row){
  const n=Number(row.id.slice(-2));
  return market.has(n)?itemFacts(row,n):row;
}

export function buildMarketSeeds(original,products,applyHarvest){
  const existing=new Map(original.map(s=>[s.id,s])),all=new Map();
  for(const row of original){
    const seed=applyHarvest(row);
    if(!market.has(Number(seed.cropId.slice(-2)))){
      all.set(row.id,Object.freeze({...seed,jarImage:'/legacy/life/market/extra-'+row.id+'.svg',
        source:Object.freeze({...seed.source,originalArtRecovered:false,artReconstructed:true})}));
    }else all.set(row.id,seed);
  }
  for(const [n,card] of market){
    const crop=products.find(row=>row.id===card.cropId);
    if(!crop||!position.has(n)||crop.researchOnly)throw Error('Invalid farm shelf: '+card.id);
    const base=existing.get(card.id);
    if(base && (base.cropId!==card.cropId||base.variant!==(n<0?'multi':'ordinary')))throw Error('Farm stock conflict: '+card.id);
    const name=(n<0?'多产':'')+(card.name??crop.name);
    // Do not inherit ordinary tooltip evidence when the multi jar is new.
    const seed=base??{...crop,id:card.id,seedId:card.id,cropId:card.cropId,key:'multi-'+card.key,variant:'multi',
      imageKey:card.key,level:card.minLevel,researchOnly:false,economyReconstructed:true,
      yield:crop.yield*4,xp:crop.xp*2,expectedYield:null,
      source:{kind:'farmSeed',localSeedId:card.id,seedSkuRecovered:false,semanticProductMappingReconstructed:true,
        yieldForecastConfirmedByVideo:false,harvestXpConfirmedByVideo:false,unlockLevelConfirmedByVideo:false}};
    const item={...seed,name};
    // 多产糯米沿用本机 34 经验。保本下限只作用于新播的多产种子。
    if(card.id===RICE_MULTI_ID)Object.assign(item,OLD_MULTI);
    // Unobserved multi varieties use a conservative floor: one harvest can
    // at least pay for its jar. Never turn this into a sourced forecast.
    if(n<0 && !item.source.yieldForecastConfirmedByVideo){
      item.yield=Math.max(item.yield,Math.ceil(card.price/crop.sellPrice));
    }
    if(n<0)item.growthMinutes=Math.abs(card.mins);
    if(!knownArt.has(n)){
      item.jarImage=imageFor(n);
      if(n<0)item.image=item.jarImage;
      item.source={...seed.source,originalArtRecovered:false,artReconstructed:true};
    }
    all.set(card.id,itemFacts(applyHarvest(item),n));
  }
  if(new Set(FARM_MARKET_PAGES.flat()).size!==market.size)throw Error('Repeated or missing shelf slot');
  return Object.freeze([...all.values()]);
}
