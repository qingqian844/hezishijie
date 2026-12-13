const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};

export const ONLINE_GIFT_RULES=freeze({
  timezone:'Asia/Shanghai',dayMs:86400000,utcOffsetMs:28800000,maxVerifiedGapMs:20000,
  rewardsAvailable:false,signInRewardsAvailable:false,unavailableMessage:'在线礼包暂未开放',
  source:{video:'2871-z28 47:50; 3043-aa26 50:43; 1847-r14 30:47',
    entry:'BigPackModule.as dailyGift_wwj.swf; shellModule.xml dailyGiftNotic_wwj.swf',
    observedMinutes:[61,13,22],firstThresholdRecovered:false,rewardContentsRecovered:false,
    startupNoticeDelaySeconds:3,startupNoticeDelayIsRewardThreshold:false,
    thirdSequentialCountdownObserved:true,normalizedThresholdsReconstructed:true,
    reconstruction:['daily Shanghai boundary','second and third normalized cumulative milestones of 30 and 60 minutes','only authenticated current WebSocket presence observations count','gaps over 20 seconds are discarded','shutdown and new process epochs never bridge offline time','observed daily connections define the sign-in streak']},
  reconstructed:true
});
export const ONLINE_GIFT_TIERS=freeze([
  {id:'local-online-gift-1',name:'第一份在线礼包',requiredOnlineMs:null,thresholdKnown:false,reward:null},
  {id:'local-online-gift-2',name:'第二份在线礼包',requiredOnlineMs:1800000,thresholdKnown:true,thresholdReconstructed:true,reward:null},
  {id:'local-online-gift-3',name:'第三份在线礼包',requiredOnlineMs:3600000,thresholdKnown:true,thresholdReconstructed:true,reward:null}
]);
export const onlineGiftCatalog=()=>({rules:ONLINE_GIFT_RULES,tiers:ONLINE_GIFT_TIERS});

// UTC+8 is constant for modern Shanghai dates. Limit to representable four-digit
// local years so both JS date keys and SQLite date checks have identical bounds.
export function onlineGiftDay(time){
  if(!Number.isSafeInteger(time)||time<0||time>253402271999999)throw new RangeError('Invalid online-gift server time');
  return new Date(time+ONLINE_GIFT_RULES.utcOffsetMs).toISOString().slice(0,10);
}
