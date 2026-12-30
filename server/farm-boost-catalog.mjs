const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
export const FARM_BOOST_RULES=freeze({
  scene:'farm',crystalCost:1,currency:'magicCrystals',resourceItemId:'60036',
  successProbability:0.5,successBonusValues:[1,2,3,5],maxBonus:10,maxAttempts:5,allowedOnMature:false,requiresPlantIdentity:true,
  source:{video:'3407-ae02/3411-ae03; 3432-ae08; 3449-ae12/3472-ae18; 3468-ae17; 3485-ae21',
    crystalNameConfig:'config.xml 60036 魔法水晶',costConfirmedByVideo:true,failureConsumesCrystalConfirmedByVideo:true,
    probabilityRecovered:false,singleSuccessIncreaseRecovered:false,attemptLimitRecovered:false,bonusLimitRecovered:false,
    growthSource:'https://news.7k7k.com/content/20120719/501613.html',matureEligibilityRecovered:true,harvestFormulaRecovered:false,
    observedCumulativeStates:[{crop:'书页花',expectedYield:8,bonus:2},{crop:'多产草莓',expectedYield:45,bonus:3},{crop:'多产爱心泡泡',expectedYield:50,bonus:5},{crop:'水稻',expectedYield:7,bonus:1}],
    reconstruction:['server random success probability one half','successful increments uniformly selected from 1,2,3,5','each plant allows at most five attempts and ten total extra produce','read the planting and its current maturity at server time before spending a crystal','bonus is added once to the existing growth and care harvest snapshot','current authenticated owner must be in their own farm','nonce replay returns original result with current farm state']},
  reconstructed:true
});
export const farmBoostCatalog=()=>({rules:FARM_BOOST_RULES});
