const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};

export const ONLINE_GIFT_RULES=freeze({
  timezone:'Asia/Shanghai',dayMs:86400000,utcOffsetMs:28800000,maxVerifiedGapMs:20000,
  rewardsAvailable:true,signInRewardsAvailable:true,maxItems:10000,
  source:{video:'01 01:43–01:46, 09:34, 25:17, 47:51, 50:44; 02 03:45, 27:25; 03 06:07',
    entry:'BigPackModule.as dailyGift_wwj.swf; shellModule.xml dailyGiftNotic_wwj.swf',
    observedMinutes:[1,10,13,22,30,61],firstThresholdRecovered:true,rewardContentsRecovered:true,
    startupNoticeDelaySeconds:3,startupNoticeDelayIsRewardThreshold:false,
    thirdSequentialCountdownObserved:true,normalizedThresholdsReconstructed:false,
    thresholdsConfirmed:'5068/109840 (2012-08-11): 10, 30 and 60 minutes',
    reconstruction:['Shanghai midnight','verified WebSocket presence only; discard gaps over 20s and across restarts',
      'daily sign-in uses the observed day-one bundle on later days; no inferred premium multiplier']},
  reconstructed:true
});
// The board counts down each leg independently, but eligibility is cumulative.
// Receipt text is legible at 50:45 (200), 25:17 (500) and 47:52 (1000).
export const ONLINE_GIFT_TIERS=freeze([
  {id:'local-online-gift-1',name:'第一份在线礼包',requiredOnlineMs:600000,intervalMs:600000,thresholdKnown:true,reward:{coins:200}},
  {id:'local-online-gift-2',name:'第二份在线礼包',requiredOnlineMs:1800000,intervalMs:1200000,thresholdKnown:true,reward:{coins:500}},
  {id:'local-online-gift-3',name:'第三份在线礼包',requiredOnlineMs:3600000,intervalMs:1800000,thresholdKnown:true,reward:{coins:1000}}
]);
export const DAILY_SIGN_IN=freeze({id:'local-daily-login',name:'今日登录礼包',requiredOnlineMs:0,intervalMs:0,
  reward:{seed:{id:'22000022',name:'爱心泡泡种子',quantity:2},item:{id:'60040001',name:'中瓶药水',quantity:1}}});
export const onlineGiftCatalog=()=>({rules:ONLINE_GIFT_RULES,tiers:ONLINE_GIFT_TIERS,daily:DAILY_SIGN_IN});

// UTC+8 is constant for modern Shanghai dates. Limit to representable four-digit
// local years so both JS date keys and SQLite date checks have identical bounds.
export function onlineGiftDay(time){
  if(!Number.isSafeInteger(time)||time<0||time>253402271999999)throw new RangeError('Invalid online-gift server time');
  return new Date(time+ONLINE_GIFT_RULES.utcOffsetMs).toISOString().slice(0,10);
}
