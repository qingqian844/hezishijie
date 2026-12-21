import {ApiError} from './auth.mjs';

// June 2012 challenge guide · seven groups of six. The later opponents,
// building gates, rival pace and the exact placement prizes are local.
export const GARAGE_COURSE=Object.freeze({
 size:6,wrenches:3,levels:Object.freeze([1,1,2,2,2,3,3]),
 energy:Object.freeze([50,35,20,10,5])
});

const {size,wrenches,levels}=GARAGE_COURSE;
const count=levels.length*size;
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};

export function courseBook(data){
 const best=Array.from({length:count},(_,n)=>data.courseBest?.[n+1]??0);
 const first=best.findIndex(place=>place!==1);
 return {best,cleared:first<0?count:first,next:first<0?null:first+1};
}

export function enterCourse(data,round,level){
 if(!Number.isSafeInteger(round)||round<1||round>count)
  fail(400,'GARAGE_COURSE_ROUND','请选择已有的挑战赛程');
 const group=Math.floor((round-1)/size);
 if(round>courseBook(data).cleared+1)
  fail(409,'GARAGE_COURSE_LOCKED','请先在上一赛程夺冠');
 if(level<levels[group])
  fail(409,'GARAGE_COURSE_LEVEL','需要车库 LV'+levels[group]);
 if(data.wrenches<wrenches)
  fail(409,'GARAGE_WRENCHES_REQUIRED','需要 '+wrenches+' 把扳手，可到车车商城补给');
 data.wrenches-=wrenches;
 return {round,group,leg:1+(round-1)%size,wrenches};
}

export function recordCourse(data,race){
 const {round}=race.course,results=data.courseBest??={},previous=results[round];
 results[round]=previous?Math.min(previous,race.place):race.place;
 const {cleared,next}=courseBook(data);
 Object.assign(race.course,{best:results[round],first:race.place===1&&previous!==1,cleared,next});
}

export function payTrackEnergy(data,race,amount,limit){
 const energy=Math.min(amount,Math.max(0,limit-data.energy));
 data.energy+=energy;race.reward.energy=energy;
}
