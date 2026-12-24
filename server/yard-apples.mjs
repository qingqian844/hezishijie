import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {rewardHome,recordHomeLevel,yardDay} from './home-growth.mjs';

// 2012 holiday bulletin 100, yard instructions 109 and extension 111.
// Dates recur locally. The presents and preset greetings are local choices.
const dayMs=86400000;
const presents=Object.freeze({
  appleWish:Object.freeze({love:1}),
  appleGift:Object.freeze({leaf:20,happiness:2,redFlowers:1})
});
const wishes=['peace','friends','family','dream'];
export const appleFields={
  appleWish:['season','server','confirmed','wish'],
  appleGift:['season','server','confirmed']
};
export function appleSeason(day){
  const date=new Date(day*dayMs);
  const season=date.getUTCFullYear()-(date.getUTCMonth()===0?1:0);
  if(!Number.isSafeInteger(day)||!Number.isSafeInteger(season)||season<2012)return null;
  const first=Date.UTC(season,11,20)/dayMs,last=Date.UTC(season+1,0,9)/dayMs;
  return day>=first&&day<=last?{season,first,last}:null;
}
const fail=(code,message,status=409)=>{throw new ApiError(status,'YARD_APPLE_'+code,message);};
export function createYardApples({db,run,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS yard_apples(
    actor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    season INTEGER NOT NULL,slot INTEGER NOT NULL,detail TEXT NOT NULL,
    PRIMARY KEY(actor,season,slot)) STRICT;`);
  const rows=db.prepare('SELECT slot,detail FROM yard_apples WHERE actor=? AND season=? ORDER BY slot');
  // One natural key per Beijing date. The extra gift occupies its own slot
  // so it cannot consume a day, even when collected on the fifth day.
  function view(account,day){
    const span=appleSeason(day);
    if(!span)return undefined;
    const days=[];let gift=null;
    for(const row of rows.all(account,span.season)){
      const item=JSON.parse(row.detail);
      if(row.slot===-1)gift=item;
      else days.push(item);
    }
    return {...span,need:5,days,gift,presents};
  }
  function apply(profile,body,time,state){
    const {account,server}=profile,{action,day,confirmed,wish,season}=body;
    if(account!==body.owner)fail('OWNER','请回自己的小家向平安果许愿。',403);
    if(!state||day!==yardDay(time)||season!==state.season)fail('SEASON','平安果的活动日期已变化，请重新打开院子。');
    const gift=action==='appleGift';
    if(confirmed!==true||!gift&&!wishes.includes(wish))fail('FORM','请确认自己的祝福或要领取的礼包。',400);
    if(server!==body.server)fail('STATION','请回当前站台的院子重新确认。');
    const old=gift?state.gift:state.days.find(r=>r.day===day);
    if(old){
      if(old.wish!==(wish??null))fail('DONE','今天已经许过愿，祝福会留在日历中。');
      return {appleReceipt:old,replayed:true,profile};
    }
    if(gift&&state.days.length<state.need)fail('COUNT','收集满五天的平安果后再来领吧。');
    if(isDeploymentDraining())fail('PAUSED','小家正在维护，请稍后再试。',503);
    const homeReward=rewardHome(profile,presents[action]);
    const item={id:randomUUID(),action,day,season,server,wish:wish??null,at:time,
      count:state.days.length+(gift?0:1),reward:homeReward};
    run('INSERT INTO yard_apples VALUES(?,?,?,?)',account,season,gift?-1:day,JSON.stringify(item));
    recordHomeLevel(run,profile,homeReward,time);
    return {appleReceipt:item,homeReward,profile,replayed:false};
  }
  return {view,apply};
}
