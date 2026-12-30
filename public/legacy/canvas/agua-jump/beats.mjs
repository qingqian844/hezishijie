// 阿瓜的本机节拍。服务端和湿地画面共同使用起跳窗口，不读取旧小游戏的自报成绩。
export const WINDOW=245, GAP=520, POINTS=50, COUNT=24, TARGET=1000;
export function beatsFor(seed){
  if(!Number.isInteger(seed)||seed<0||seed>7)return null;
  let at=3000;
  return Array.from({length:COUNT},(_,i)=>{
    if(i)at+=[1140,1000,860][Math.floor(i/8)]+((seed>>(i>>3))&1)*40;
    return at;
  });
}
export function judge(beats,offsets){
  if(!Array.isArray(beats)||beats.length!==COUNT||!Array.isArray(offsets)||offsets.length>64)return null;
  const marks=Array(COUNT).fill(-1),end=beats[COUNT-1]+WINDOW;
  let previous=-GAP,hits=0;
  for(let i=0;i<offsets.length;i++){
    const at=offsets[i];
    if(!Number.isSafeInteger(at)||at-previous<GAP||at>end)return null;
    previous=at;
    const j=beats.findIndex(beat=>Math.abs(beat-at)<=WINDOW);
    if(j>=0&&marks[j]===-1){marks[j]=i;hits++;}
  }
  const score=hits*POINTS;
  return {hits,score,cleared:score>=TARGET,marks};
}
