// The original guide specifies one wrench every ten minutes. Only natural
// recovery stops at the local starter allowance. Bought or earned stock stays.
import {GARAGE_STARTER} from './garage-catalog.mjs';

export const WRENCH_MS=10*60*1000;
const cap=GARAGE_STARTER.wrenches;
const resting=data=>!data?.tutorial?.claimed||!Number.isSafeInteger(data.wrenches)||
 data.wrenches<0||data.wrenches>=cap;

// Always work on the caller's parsed copy. GET (including a friend visit or
// the backpack) does not create a row, change a revision, or write a reward.
export function recoverWrenches(data,time,updatedAt=time){
 if(resting(data))return data;
 const next=Number.isSafeInteger(data.nextWrenchAt)?data.nextWrenchAt:updatedAt+WRENCH_MS;
 const ticks=time>=next?1+Math.floor((time-next)/WRENCH_MS):0;
 data.wrenches+=Math.min(ticks,cap-data.wrenches);
 if(data.wrenches===cap)delete data.nextWrenchAt;
 else data.nextWrenchAt=next+ticks*WRENCH_MS;
 return data;
}

// Start a fresh cycle after spending from a full rack. An action in the
// middle of a partially recovered cycle keeps its original next tick.
export function saveWrenchClock(data,time){
 if(resting(data))delete data.nextWrenchAt;
 else if(!Number.isSafeInteger(data.nextWrenchAt))data.nextWrenchAt=time+WRENCH_MS;
}

export function wrenchClock(data){
 return {cap,intervalMs:WRENCH_MS,nextAt:resting(data)?null:data.nextWrenchAt??null};
}
