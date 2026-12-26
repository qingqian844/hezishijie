// 5068 news/115584 and 7k7k 532407. The marker, dates, venue and
// kinds of prize are documented. The ten-day replays outside October,
// one winner per account per round and prize quantities are local.
const day=86400000,zone=8*3600000,opening=year=>Date.UTC(year,9,11)-zone;
export const princessMark='【参赛】';
export function princessRound(t){
  const y=new Date(t+zone).getUTCFullYear(),year=t<opening(y)?y-1:y;
  const first=opening(year),turn=Math.min(35,Math.floor((t-first)/(10*day)));
  const start=first+turn*10*day,end=start+7*day;
  return {start,end,annual:turn===0,next:turn===35?opening(year+1):start+10*day,
    awardsAt:start+9*day+19*3600000+30*60000,station:33,marker:princessMark,coins:1000,
    prop:'princessWand',quantity:1,localAmounts:true};
}
