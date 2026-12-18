// game_807: a local, untimed three-lane run. Animation is cosmetic; the
// server checks the entire sequence of lane changes, never a submitted score.
export const distance=12,goal=8;
export const validTicket=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);

export function buildCourse(ticket){
  if(!validTicket(ticket))return [];
  let last=1;
  return Array.from({length:distance},(_,i)=>{
    const roll=parseInt(ticket.slice(2*i,2*i+2),16);
    const hop=last===1?roll%3:last===0?roll%2:1+roll%2;
    const row=['road','road','road'];
    row[hop]='gold';row[(hop+1+((roll>>4)&1))%3]='fire';last=hop;
    return row;
  });
}

export function replay(ticket,lanes){
  if(!validTicket(ticket)||!Array.isArray(lanes)||lanes.length>distance)return null;
  const course=buildCourse(ticket);
  let gold=0,bumps=0,lane=1;
  for(let i=0;i<lanes.length;i++){
    const next=lanes[i];
    if(!Number.isInteger(next)||next<0||next>2||Math.abs(next-lane)>1||bumps>=2)return null;
    lane=next;
    const tile=course[i][lane];
    if(tile==='gold')gold++;
    if(tile==='fire')bumps++;
  }
  const done=bumps===2||lanes.length===distance;
  return {gold,bumps,lane,done,won:done&&bumps<2&&gold>=goal};
}
