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

// 7k7k 504504. The shorter order drop event overlaps the XP event,
// but ends at 16:00 even when the August XP hour lasts until 17:00.
export function doubleOrdersUntil(time){
 const {start}=battleHours(time);
 const date=new Date(start+8*hour),md=(date.getUTCMonth()+1)*100+date.getUTCDate();
 if(md>=726&&md<=815&&time>=start&&time<start+3*hour)return start+3*hour;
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

// 7k7k 585318 and 585676. Revisit the two June dungeon sessions on
// the original calendar dates, independent of the summer tower schedule.
export function dungeonHours(time){
 const d=new Date(time+8*hour);
 if(d.getUTCMonth()!==5||d.getUTCDate()<6||d.getUTCDate()>19)return [];
 const start=Math.floor((time+8*hour)/day)*day-8*hour;
 return [[13,16],[18,20]].map(([a,b])=>({start:start+a*hour,end:start+b*hour}));
}
export function dungeonSession(time){
 return dungeonHours(time).find(w=>w.start<=time&&time<w.end);
}
