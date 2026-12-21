import {readFileSync} from 'node:fs';
import {ALCHEMY_RULES} from './alchemy-catalog.mjs';

// Keep the filmed first page and the next five legacy goods in place.
// Six seasonal props follow config.xml 16044, 16050–54; self-only
// transformations, duration and year-round shop availability are local.
// The waterball and the five handbook prizes share the actual inventory
// IDs used by the training desk and the alchemy pot. sourceId is never a second
// way of buying or consuming one of them.
const items=JSON.parse(readFileSync(new URL('../public/legacy/data/magic-items.json',import.meta.url),'utf8'));
export const MAGIC_ITEMS=Object.freeze(items.filter(row=>!row.awardOnly).map(row=>Object.freeze({
  currency:'coins',...row,type:3,category:'items',magic:true,purchasable:true
})));
const byId=new Map(MAGIC_ITEMS.map(item=>[item.id,item]));
// 活动谢礼可施放，不能出现在商城、订单或跳蚤市场。
for(const item of items)if(item.awardOnly)
  byId.set(item.id,Object.freeze({...item,type:3,category:'items',magic:true,purchasable:false}));
export const magicItem=id=>byId.get(id);
export const propUnits=row=>row[3]===undefined?1:
  Number.isSafeInteger(row[3])&&row[3]>0&&row[3]<=1_000_000?row[3]:0;

export function magicCount(rows,id){
  return rows.reduce((count,row)=>count+(Array.isArray(row)&&row[1]===id?propUnits(row):0),0);
}

// Share the actual non-battle magic stack between shop purchases and
// story rewards. A reward must not trigger a purchase mission.
export function addMagicStack(rows,item,quantity,full){
  const stack=rows.find(row=>Array.isArray(row)&&row[1]===item.id);
  if(magicCount(rows,item.id)>1_000_000-quantity||(stack?!propUnits(stack):rows.length>=ALCHEMY_RULES.maxItems))
    return full();
  if(stack)stack[3]=propUnits(stack)+quantity;
  else rows.push([item.name,item.id,3,quantity]);
}

// config.xml scene.xy values are foot coordinates; web avatars use top left.
// Only the owner's own position can change. No user-supplied destination.
const entrances=new Map(Object.entries({
  1:[500,360],2:[546,369],3:[270,460],4:[360,320],5:[402,397],8:[570,410],10:[480,280],
  bank:[332,268],midao:[97,208],coffee2:[320,370],book:[280,350],paintingRoom:[150,290],
  townHall:[670,353],colaShip:[530,380],termitarium:[818,281],spaceStation:[360,333],
  mouth:[490,359],home:[508,413],homeEarly:[508,413],spiritRoom:[316,290],
  spriteTrial:[468,475],trialFire:[530,440],trialWater:[85,456],trialWood:[664,373],trialThunder:[800,190],trialCave:[530,117],
  meditationRoom:[468,475],
  mushroom1:[140,435],garden1:[140,435],bear1:[140,435],strawberry1:[140,435],
  towerHall:[107,370],tower1F:[686,365],garage:[92,401]
}));
const fallback=new Set(['farm','tang','newYearPlaza','mirrorWetland','mirrorDitch','reverseBlackHole','mirrorBeach','mirrorOasis','mirrorVolcano','mirrorWest','mirrorPark','mirrorEast','townHall2']);
const noJump=new Set(['volcano','ditch','dinosaur','boomzone','blackHole']);
export function featherEntrance(scene){
  if(noJump.has(scene))return null;
  const [x,y]=entrances.get(scene)||(fallback.has(scene)?[427,441]:[400,300]);
  // Match local-game.moveTo's non-café instant positioning. In particular
  // the tunnel's old Flash foot anchor is above the web walkable area.
  return {x:Math.max(5,Math.min(970,x-25)),y:Math.max(155,Math.min(490,y-65))};
}
