// Double holiday carnival, bulletins 100 and 111. Input is a Beijing day.
const dayMs=86400000;
export function winterCarnival(day){
  const date=new Date(day*dayMs);
  const season=date.getUTCFullYear()-(date.getUTCMonth()===0?1:0);
  if(!Number.isSafeInteger(day)||!Number.isSafeInteger(season)||season<2012)return null;
  const first=Date.UTC(season,11,20)/dayMs,last=Date.UTC(season+1,0,9)/dayMs;
  return day>=first&&day<=last?{season,first,last}:null;
}
