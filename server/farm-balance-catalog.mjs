import {createHash} from 'node:crypto';

const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
export const FARM_BALANCE_RULES=freeze({
  version:1,reconstructed:true,
  ordinary:{careReduction:0.10,careWaterYieldBonus:0,careSunYieldBonus:0},
  overrides:{
    '22000001':{yield:10,careReduction:0.15,careWaterYieldBonus:1,careSunYieldBonus:2},
    '22000002':{yield:9,careReduction:0.04,careWaterYieldBonus:0,careSunYieldBonus:0},
    '22000003':{careReduction:0.15,careWaterYieldBonus:1,careSunYieldBonus:1},
    '22000004':{yield:2,careReduction:0.15,careWaterYieldBonus:1,careSunYieldBonus:1},
    '22000012':{yield:2,careReduction:0.05,careWaterYieldBonus:0,careSunYieldBonus:0},
    '22000018':{yield:2,careReduction:0.15,careWaterYieldBonus:0,careSunYieldBonus:0},
    '22000022':{careReduction:0.15,careWaterYieldBonus:0,careSunYieldBonus:1}
  },
  boost:{maxAttempts:2,maxBonus:1,successBonusValues:[1]},
  butterflyMaxReduction:0.10,
  target:{plots:12,normalCycleCoinsPerHour:[5000,8000],includes:'market opportunity-cost seeds and normal water/sun care',excludes:'fertilizer, friends, finite existing inventory, guaranteed continuous resource supply'},
  legacyPlants:'keep their complete existing snapshot and boost/butterfly rules',
  researchCoins:'positive result seed catalogue value minus input seed catalogue value; future jobs only'
});

// The original factory remains the only missing-snapshot/legacy backfill path.
// This wrapper is called exclusively by a new, successfully admitted sow.
export function futureFarmGrowthRules(seed,legacyRules){
  const changes=seed.variant==='multi'?{}:{...FARM_BALANCE_RULES.ordinary,...FARM_BALANCE_RULES.overrides[seed.id]};
  const rules={...legacyRules,...changes,balanceVersion:1,boostMaxAttempts:2,boostMaxBonus:1,butterflyMaxReduction:0.10};
  if(seed.variant!=='multi'){
    rules.careYieldBonus=0;
    rules.expectedYield=seed.expectedYield===null?null:(seed.expectedYield??rules.yield);
  }
  return rules;
}

export function farmBalanceForPlot(plot){
  const rules=plot?.growthRules;
  if(rules?.balanceVersion===undefined)return null;
  if(rules.balanceVersion!==1||rules.boostMaxAttempts!==2||rules.boostMaxBonus!==1||rules.butterflyMaxReduction!==0.10)throw new TypeError('Invalid farm balance snapshot');
  return FARM_BALANCE_RULES;
}

function value(quantity,price){
  if(!Number.isSafeInteger(quantity)||quantity<1||!Number.isSafeInteger(price)||price<0||!Number.isSafeInteger(quantity*price))throw new TypeError('Invalid farm recipe catalogue value');
  return quantity*price;
}
export function farmRecipeQuotes(recipes,seeds){
  const byId=new Map(seeds.map(seed=>[seed.id,seed]));
  return recipes.map(recipe=>{
    const input=byId.get(recipe.inputId),output=byId.get(recipe.resultId);
    if(!input||!output)throw new TypeError('Missing farm recipe seed');
    const inputValue=value(recipe.inputQuantity,input.seedPrice),outputValue=value(recipe.resultQuantity,output.seedPrice);
    const coinFee=Math.max(0,outputValue-inputValue);
    const quote={pricingVersion:1,recipeId:recipe.id,inputId:recipe.inputId,inputQuantity:recipe.inputQuantity,inputSeedPrice:input.seedPrice,
      resultId:recipe.resultId,resultQuantity:recipe.resultQuantity,resultSeedPrice:output.seedPrice,coinFee,
      crystalCost:recipe.crystalCost,durationMs:recipe.durationMs,level:recipe.level};
    // Keep legacy quote hashes byte-for-byte stable; bind both new inputs.
    if(recipe.pollen!==undefined||recipe.pollenQuantity!==undefined){
      if(typeof recipe.pollen!=='string'||!recipe.pollen||!Number.isSafeInteger(recipe.pollenQuantity)||recipe.pollenQuantity<=0)
        throw new TypeError('Invalid farm recipe pollen');
      Object.assign(quote,{pollen:recipe.pollen,pollenQuantity:recipe.pollenQuantity});
    }
    const quoteHash=createHash('sha256').update(JSON.stringify(quote)).digest('hex');
    return {...recipe,pricingVersion:1,coinFee,coinCurrency:'coins',quoteHash,feeReconstructed:true};
  });
}
