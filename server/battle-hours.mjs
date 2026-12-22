// 7k7k 501591 (19 July–1 August) and 5068 109835/109848 (August).
// Replay the August hours daily, with the shorter July slot on its
// calendar dates. Only the server decides whether a new battle qualifies.
const hour=3600000,day=24*hour;
export function battleHours(time){
 const beijing=new Date(time+8*hour);
 const monthDay=(beijing.getUTCMonth()+1)*100+beijing.getUTCDate();
 const start=Math.floor((time+8*hour)/day)*day+5*hour;
 const end=start+(monthDay>=719&&monthDay<=801?3:4)*hour;
 return {start,end,active:time>=start&&time<end};
}

// The first version recorded only xpRate and used 17:00 all year.
// Do not reprice those persisted trials or mirror battles.
export function recordedRate(time,xpEndsAt){
 if(!Number.isSafeInteger(time))return null;
 const {start,end}=battleHours(time);
 if(xpEndsAt!==undefined&&xpEndsAt!==end)return null;
 return time>=start&&time<(xpEndsAt??start+4*hour)?2:1;
}

export function summerBattle(time){
 const {start,end,active}=battleHours(time);
 return active?{start,end,at:time}:undefined;
}
