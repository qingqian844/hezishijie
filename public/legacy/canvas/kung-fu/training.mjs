// 813/814/815: original activity names and attribute pairs; these drills
// are local games. No client-reported experience or real-time input needed.
export const lessons={
  breath:{name:'内功',stats:['修为','声望'],choices:['吸气','吐气','调息']},
  brick:{name:'硬功',stats:['体质','抵抗力'],choices:['轻掌','双掌','重掌']},
  step:{name:'轻功',stats:['动手能力','反应力'],choices:['左移','直行','右移']}
};
export const validTicket=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
const safe=n=>Number.isInteger(n)&&n>=0&&n<3;
const inGauge=n=>n>=0&&n<=5;
const inside=x=>x>=0&&x<5;
const digit=(ticket,i)=>parseInt(ticket[i],16);
function pattern(kind,ticket){
  if(kind==='brick')return Array.from({length:3},(_,i)=>3+digit(ticket,i+8)%3);
  if(kind==='breath'){
    // Every target has a valid two-beat path inside the gauge.
    let current=1;
    return Array.from({length:3},(_,i)=>{
      const valid=[-2,-1,1,2,4].filter(delta=>inGauge(current+delta));
      current+=valid[digit(ticket,i)%valid.length];
      return current;
    });
  }
  // Generate a safe path first, then a second possible foothold per row.
  // Not every tempting stone has an exit into the next row.
  let x=2;
  return Array.from({length:7},(_,i)=>{
    const valid=[x-1,x,x+1].filter(inside);
    x=valid[digit(ticket,i+12)%valid.length];
    const side=(x+1+digit(ticket,i+20)%4)%5;
    return Math.min(x,side)===x?[x,side]:[side,x];
  });
}
export function replay(kind,ticket,moves){
  if(typeof kind!=='string'||!Object.hasOwn(lessons,kind)||!validTicket(ticket)||
    !Array.isArray(moves)||moves.length>(kind==='step'?7:6))return null;
  const board=pattern(kind,ticket);
  let value=kind==='breath'?1:kind==='brick'?board[0]:2,failed=false;
  for(let i=0;i<moves.length;i++){
    const n=moves[i],pair=i>>1;
    if(failed||!safe(n))return null;
    if(kind==='breath'){
      value+=[2,-1,0][n];
      if(!inGauge(value))return null;
      failed=i%2===1&&value!==board[pair];
    }else if(kind==='brick'){
      if(moves[i-1]===n)return null;
      value-=n+1;
      if(value<0)return null;
      if(i%2){
        failed=value!==0;
        if(!failed)value=board[pair+1]??0;
      }else if(value===0)failed=true;
    }else{
      value+=n-1;
      if(!inside(value))return null;
      failed=!board[i].includes(value);
    }
  }
  const done=failed||moves.length===(kind==='step'?7:6);
  return {value,board,done,won:done&&!failed};
}
