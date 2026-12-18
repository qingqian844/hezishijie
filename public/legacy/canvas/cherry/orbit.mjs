// The Flash inventory identifies the game, but not its waves or scoring.
// A five-track, turn-based reconstruction; the server runs the very same turns.
export const waves=3,span=6,tracks=5,capacity=3;
const arrivals=[[1,2,3,4,4,5],[1,2,2,3,4,4,5,5],[0,1,2,2,3,3,4,4,5,5]];
export const validTicket=value=>typeof value==='string'&&/^[0-9a-f]{32}$/.test(value);
export function schedule(ticket){
  if(!validTicket(ticket))return null;
  let seed=parseInt(ticket.slice(0,8),16);
  const draw=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
  return arrivals.flatMap((times,wave)=>{
    let last=-1;
    return times.map(due=>{
      // Spread consecutive arrivals over different tracks. One shot clears
      // the whole selected track, so aiming through two bugs saves a turn.
      const lane=last===-1?draw(tracks):1+(last+draw(tracks-1))%tracks;
      last=lane;const step=wave*span+due;
      return {lane,born:Math.max(wave*span,step-2),due:step};
    });
  });
}
export function replay(ticket,shots){
  if(!Array.isArray(shots)||shots.length>waves*span)return null;
  const all=schedule(ticket);
  if(!all)return null;
  let active=[],turn=0,energy=0,lost=0,hits=0,strikes=0;
  const enter=()=>active.push(...all.filter(b=>b.born===turn));
  enter();
  for(const lane of shots){
    if(turn>=span*waves||lost>=3||!Number.isInteger(lane)||lane<0||lane>tracks||(!lane&&energy!==capacity))return null;
    const keep=active.filter(b=>lane!==0&&b.lane!==lane);
    strikes=active.length-keep.length;hits+=strikes;
    energy=lane===0?0:Math.min(capacity,energy+Number(strikes>0));
    active=keep.filter(b=>b.due>turn);
    lost+=keep.length-active.length;
    // Do not make a perfect player shoot empty sky before the next wave.
    do{
      turn++;
      if(lost<3)enter();
    }while(lost<3&&!active.length&&turn<span*waves);
  }
  const done=lost>=3||turn===span*waves;
  return {turn,energy,hits,strikes,hearts:Math.max(0,3-lost),active,done,won:done&&lost<3};
}
