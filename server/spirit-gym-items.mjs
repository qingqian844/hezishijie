import {ApiError} from './auth.mjs';

// Forum 397662 identifies both sources and the five-use cap. The drop
// schedule and the fraction per use are local. Not a medicine or a score.
const count=n=>Number.isSafeInteger(n)&&n>=0;
const deny=(code,message)=>{throw new ApiError(409,'GYM_'+code,message);};
export function gymItems(data){
 const stock=data.gymItems??{quantity:0,lastDrop:null};
 if(!count(stock.quantity))deny('DATA','锻炼道具数量不符。');
 return stock;
}
export function awardGymItem(data,source,id,at,floor){
 const before=gymItems(data).quantity;
 if(!count(before+1))deny('DATA','锻炼道具暂时放不下。');
 const lastDrop={source,id,at,before,after:before+1,...(floor&&{floor})};
 data.gymItems={quantity:lastDrop.after,lastDrop};
 return lastDrop;
}
export function gymTimer(t){
 const used=t.uses??0,step=t.minutes*12000;
 const expected=t.startedAt+(5-used)*step;
 return count(t.startedAt)&&count(t.readyAt)&&count(used)&&used<=5&&
  (used===0?t.readyAt===expected&&t.lastBoostAt===undefined:
    count(t.lastBoostAt)&&t.lastBoostAt>=t.startedAt&&t.lastBoostAt<expected+step&&
    t.readyAt===Math.max(t.lastBoostAt,expected));
}
export function useGymItem(data,task,b,time){
 const stock=gymItems(data),before=stock.quantity,previous=task.readyAt,used=task.uses??0;
 if(b.quantity!==before||b.uses!==used||b.readyAt!==previous)
  deny('STALE','道具数量或进度已变化，请重读坐垫。');
 if(used>=5)deny('LIMIT','这次锻炼已经加速五次了。');
 if(time>=previous)deny('READY','锻炼已结束，直接领取经验吧。');
 if(time<(task.lastBoostAt??task.startedAt))deny('TIME','请核对锻炼时间。');
 if(!before)deny('EMPTY','没有锻炼道具，可去试炼之塔或精灵寻宝。');
 task.uses=used+1;task.lastBoostAt=time;
 task.readyAt=Math.max(time,previous-task.minutes*12000);
 stock.quantity--;
 return {before,after:before-1,previous,saved:previous-task.readyAt};
}
