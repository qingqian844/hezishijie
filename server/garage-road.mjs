import {ApiError} from './auth.mjs';

// The guides distinguish items released on the road from placement
// prizes. Layout, timings, amounts and the wrench roll are local rules.
export function roadItems(random){
 const slots=[3900,11700,19500].map((opens,slot)=>{
  const wrench=slot===1&&random(0,2)===0;
  return {slot,opens,closes:opens+5000,kind:wrench?'wrenches':'energy',
   amount:wrench?1:random(5,16),caught:false};
 });
 return {slots,skipped:false};
}

export function collectRoadItem(race,slot,at){
 if(!Number.isSafeInteger(slot)||!race.road.slots[slot])
  throw new ApiError(400,'GARAGE_ROAD_SLOT','请选择赛道上的补给');
 const item=race.road.slots[slot],elapsed=at-race.startedAt;
 if(item.caught)return {replayed:true,message:'已经捡到这份补给'};
 if(elapsed<item.opens||elapsed>=item.closes||elapsed>=race.racers.find(c=>c.player).durationMs)
  throw new ApiError(409,'GARAGE_ROAD_TIME','请在补给出现时拾取');
 item.caught=true;
 return {message:'已拾取，完赛后领取'};
}

export function payRoadItems(data,race,limit){
 const {slots,skipped}=race.road;
 const credit=kind=>{
  if(skipped||race.reward.limited)return 0;
  const total=slots.reduce((n,s)=>n+(s.kind===kind&&s.caught?s.amount:0),0);
  const paid=Math.min(total,Math.max(0,limit-data[kind]));
  data[kind]+=paid;
  return paid;
 };
 race.reward.pickupEnergy=credit('energy');
 race.reward.pickupWrenches=credit('wrenches');
}
