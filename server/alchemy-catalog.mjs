import {MINERALS} from './mining-catalog.mjs';

// Rules recovered from the updated reference's public alchemy.js, 2026-10-19.
// Randomness, ownership, consumption and issuance run on this server.
export const ALCHEMY_RULES=Object.freeze({version:'alchemy-v1',scene:'treeHouse',durationMs:1584,basePercent:15,materialPercent:5,maxMaterials:3,maxGems:5,rainbowPercent:2,maxItems:10000});
export const ALCHEMY_MATERIALS=Object.freeze([['tudou','土豆'],['shuicong','水葱'],['fengmi','风蜜'],['huoji','火鸡']].map(([id,name])=>Object.freeze({id,name})));
export const ALCHEMY_RECIPES=Object.freeze([
  [['tudou','shuicong'],'bianbiandou','百变豆'],
  [['tudou','fengmi'],'qingteng','竹蜻蜓'],
  [['shuicong','fengmi'],'waterball','水球'],
  [['huoji','fengmi'],'feather','流星羽毛'],
  [['huoji','tudou'],'libao','礼炮'],
  [['huoji','shuicong'],'waterball','水球'],
  [['tudou','shuicong','fengmi'],'mumilongguo','木木龙果'],
  [['shuicong','fengmi','huoji'],'mamahayu','马马哈鱼'],
  [['tudou','shuicong','huoji'],'xiaolibocai','小力菠菜']
].map(([materials,id,name])=>Object.freeze({materials:Object.freeze([...materials].sort()),id,name})));
const bonuses={2:3,10:10,50:18,100:28,200:40};
export const ALCHEMY_GEMS=Object.freeze(MINERALS.filter(item=>item.legacyId!=='13').map(item=>Object.freeze({...item,allowed:item.legacyId!=='2',bonusPercent:item.legacyId==='12'?100:bonuses[item.price]||0,sure:item.legacyId==='12'})));
export function alchemyRecipe(materials){const key=[...materials].sort().join('+');return ALCHEMY_RECIPES.find(recipe=>recipe.materials.join('+')===key)||null;}
export function alchemyRate(materials,gems){return gems.some(gem=>gem.sure)?100:Math.min(100,ALCHEMY_RULES.basePercent+materials.length*ALCHEMY_RULES.materialPercent+gems.reduce((n,gem)=>n+gem.bonusPercent*gem.quantity,0));}
