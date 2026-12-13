const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
export const TIMED_EVENT_RULES=freeze({timezone:'Asia/Shanghai',utcOffsetMs:28800000,dayMs:86400000,maxItems:10000,
  source:{config:'config.xml items 12113 冰弹; scene 141 吐哈啦沙漠',
    logic:'GreenCampManager.as _get200IceBall; PhpPick.as hezi.Pick.getIceFireBullet(currentRoomName,ice)',
    video:'1388-n17 23:05 获得冰弹200个; native state -1 15:00–16:00, -2 already claimed today',
    ordinaryCatalogPrice:5,freeClaimPrice:0,originalSceneId:'141',localSceneId:'6',
    hotspotCoordinatesRecovered:false,
    reconstruction:['Shanghai timezone and day boundary','local event identifier','scene 6 without an invented pickup distance','account nonce replay and daily SQL receipt','10000 item capacity; failed persistence rolls back receipt and grant']},reconstructed:true});
export const TIMED_EVENTS=freeze([{id:'local-desert-ice-daily',name:'领取每日冰弹',scene:'6',sceneName:'吐哈拉沙漠',startHour:15,endHour:16,
  dailyLimit:1,item:{id:'12113',name:'冰弹',quantity:200},cost:0,currency:'coins',iconUrl:null,
  source:{itemIdRecovered:true,quantityRecovered:true,windowRecovered:true,sceneMappingReconstructed:true,hotspotCoordinatesRecovered:false}}]);
export const timedEventCatalog=()=>({rules:TIMED_EVENT_RULES,events:TIMED_EVENTS});
export function timedEventDay(time){
  if(!Number.isSafeInteger(time)||time<0||time>253402271999999)throw new RangeError('Invalid timed-event server time');
  return new Date(time+TIMED_EVENT_RULES.utcOffsetMs).toISOString().slice(0,10);
}
