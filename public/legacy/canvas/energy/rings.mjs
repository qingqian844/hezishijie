// Rebuilt as a turn-based ring: a player can take as long as needed with
// a touch screen or keyboard. The server replays the same two laps.
export const prizes=Object.freeze([
  Object.freeze({action:'shine',name:'亮晶晶',id:'10092',cost:2}),
  Object.freeze({action:'pine',name:'小松果',id:'10093',cost:3})
]);
export const token=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
export const stepsOK=v=>Array.isArray(v)&&v.length<=24&&v.every(n=>Number.isInteger(n)&&n>=0&&n<=8);
const ordinary=r=>r.length===2||r.length===3&&r[2]===3;
export const oilRow=r=>Array.isArray(r)&&(r[1]==='16025'||r[1]===16025)&&ordinary(r);
export function starCount(r){
  if(!Array.isArray(r)||r[1]!=='12102'&&r[1]!==12102)return 0;
  if(ordinary(r))return 1;
  return r.length===4&&r[2]===3&&Number.isSafeInteger(r[3])&&r[3]>0&&r[3]<=1000000?r[3]:0;
}
export function stock(items){
  return {oil:items.filter(oilRow).length,stars:items.reduce((sum,r)=>sum+starCount(r),0)};
}
export function circle(ticket,steps){
  if(!token(ticket)||!stepsOK(steps))return null;
  const pick=i=>parseInt(ticket[i],16);
  const start=pick(0)%8,first=pick(1)%2?1:-1;
  // One alert per pair except for the protected first move. The player
  // must always be able to see the first lamp and the initial direction.
  let lamps=0,hidden=false;
  const lit=[];
  for(let i=0;i<=steps.length;i++){
    const won=lamps===16;
    if(won&&i<steps.length)return null;
    const lap=Math.floor(lamps/8),direction=lap? -first:first;
    const next=(start+lap*4+direction*(lamps%8)+8)%8+1;
    const alert=!hidden&&lamps>0&&lamps%2===pick(2+Math.floor(lamps/2))%2;
    if(i===steps.length)return {done:won,won,alert:!won&&alert,next:won?null:next,direction,lamps,lit};
    if(steps[i]!== (alert?0:next))return i===steps.length-1?
      {done:true,won:false,alert,next,direction,lamps,lit}:null;
    hidden=alert;
    if(!hidden){lit.push(next);lamps++;if(lamps===8)lit.length=0;}
  }
}
