// The leaf is 小家经验 (config item 60006), NOT honor or citizen XP.
// Episodes 1 01:52 and 2 18:25 show the increments, not the original curve.
// A 300-point welcome nearly fills Lv 2; another 20 reaches Lv 3.
import {citizenState} from './mission-catalog.mjs';
import {ApiError} from './auth.mjs';

export const YARD_RULE='local-yard-v1';
export const yardDay=time=>Math.floor((time+8*3600000)/86400000);
const limit=1000000000;
function threshold(level){
  if(level<4)return [0,0,100,309][level];
  return 620+350*(level-4)+25*(level-4)*(level-5);
}
export function homeGrowth(profile){
  const xp=profile?.yardExperience??0;
  if(!Number.isSafeInteger(xp)||xp<0||xp>limit)return null;
  let level=1;
  while(level<100&&xp>=threshold(level+1))level++;
  const floor=threshold(level),next=threshold(level+1);
  const percent=level===100?100:Math.floor(100*(xp-floor)/(next-floor));
  return {level,percent,growthRules:YARD_RULE};
}

export function rewardHome(profile,amounts){
  const citizen=citizenState(profile.citizen);
  for(const [key,n] of Object.entries(amounts)){
    if(!Number.isSafeInteger(n)||n<=0||!['leaf','coins','love','happiness','redFlowers'].includes(key))
      throw new TypeError('Invalid home reward');
    const to=key==='leaf'||key==='coins'?profile:citizen,field=key==='leaf'?'yardExperience':key;
    const value=to[field]??0;
    if(!Number.isSafeInteger(value)||value<0||value>limit-n)throw new ApiError(409,'YARD_LIMIT','小家奖励已达上限');
    to[field]=value+n;
  }
  profile.citizen=citizen;
  return amounts;
}

// Caller passes the server-validated placement, not the submitted coordinates.
// Recording the SKU in the saved house prevents store/re-place and room farming.
export function firstDecoration(profile,data,placement){
  if(profile.scene!==placement.room||(profile.visitOwner&&profile.visitOwner!==profile.account))return null;
  const id=placement.itemId;
  if(data.placements.some(row=>row!==placement&&row.itemId===id))return null;
  const rewarded=data.rewardedDecor??=[];
  if(rewarded.includes(id))return null;
  rewarded.push(id);
  return rewardHome(profile,{leaf:150,redFlowers:2});
}

// Record a crossing in the same transaction as the leaf credit. An existing
// save's XP is not evidence for any past dates or for the friends it had then.
export function recordHomeLevel(run,profile,reward,time){
  if(!reward?.leaf)return;
  const before=homeGrowth({yardExperience:profile.yardExperience-reward.leaf}),after=homeGrowth(profile);
  if(after.level>before.level)run(`INSERT INTO home_level_events(account,level,created_at) VALUES(?,?,?)
    ON CONFLICT(account,level) DO NOTHING`,profile.account,after.level,time);
}
