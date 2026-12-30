const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
// Preserve the five original local seed indices. The May 10 guide (170794)
// shows three sheets of cardboard. Neither the full pool nor odds are known.
export const FARM_FLIP_REWARDS=freeze([
  {cropId:'22000001',name:'棉花',quantity:2},
  {cropId:'22000002',name:'草莓',quantity:2},
  {cropId:'22000004',name:'水稻',quantity:2},
  {cropId:'22000005',name:'苹果',quantity:2},
  {cropId:'22000027',name:'火龙果',quantity:2},
  {materialId:'31000001',name:'纸板',quantity:3}
]);
export const FARM_FLIP_RULES=freeze({version:4,scene:'farm',cardCount:9,dailyFreeLimit:1,timezone:'Asia/Shanghai',utcOffsetMs:28800000,dayMs:86400000,
  maxSeedInventory:9999,rewardProbability:1/FARM_FLIP_REWARDS.length,unusedAttemptsCarryOver:false,
  envoy:{available:true,source:'dreamTrial',advertisedDailyLimit:2},paid:{available:true,unusedCarryOver:true,oneOutstanding:true,advertisedPrice:8,currency:'boxCrystals'},
  ruleNotice:'普通账号每天免费翻 1 次，密使体验期间每天 2 次。用完后每次 8 盒晶，未使用的付费机会保留。本机设定为五种种子各 2 颗或纸板 3 张，六项等概率。',
  source:{video:'Episode 1 37:20–38:00 (confirmation, cancelled)',
    entrance:'play/xmls/scene/1032.xml:11 showCard_jjy.swf, x744/y246/z318',
    trialSource:'2012-05-10 7k7k 170794',ordinaryDailyLimitRecovered:true,observedReward:{name:'火龙果种子',quantity:2},observedMaterial:{name:'纸板',quantity:3},rewardPoolRecovered:false,probabilityRecovered:false,
    seedSkuRecovered:false,membershipEntitlementRecovered:false,paidPurchaseObserved:false,paidBalanceContractRecovered:false,
    reconstruction:['one outstanding paid credit, free turn first after midnight','five seed prizes and cardboard, all equally likely','Shanghai calendar-day reset without carry-over','server RNG independent of card index','all prize stocks need capacity before revealing','nonce and account/day SQL ledger']}});
export const farmFlipCatalog=()=>({rules:FARM_FLIP_RULES,rewards:FARM_FLIP_REWARDS});
export function farmFlipDay(time){
  if(!Number.isSafeInteger(time)||time<0||time>253402271999999)throw new RangeError('Invalid farm flip server time');
  return new Date(time+FARM_FLIP_RULES.utcOffsetMs).toISOString().slice(0,10);
}
