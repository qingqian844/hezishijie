// game_804 only supplies the name and popup flag. Each Beijing day has
// one route for everybody; no timers or scores are supplied by the player.
export const turns=12;
export const validTicket=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
export function course(day){
  if(!Number.isSafeInteger(day)||day<0)return [];
  let seed=(day^0x3c6ef372)>>>0;
  function next(n){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return (seed>>>12)%n;
  }
  const track=[];
  for(let i=0;i<3;i++){
    const part=['straight','spring','log','fish'];
    while(part.length)track.push(...part.splice(next(part.length),1));
  }
  return track;
}
// 小跑、冲刺、跳跃、橘猫、蓝猫，各跑多少米。
export const stride={
  straight:[3,7,2,6,4],spring:[3,9,5,6,5],log:[1,1,7,2,7],fish:[4,5,2,5,4]
};
export const steps=['pace','dash','leap'];
export function replay(day,moves){
  const track=course(day);
  if(!track.length||!Array.isArray(moves)||moves.length>turns)return null;
  let energy=4;
  const scores=[0,0,0];
  for(let i=0;i<moves.length;i++){
    const foot=steps.indexOf(moves[i]),tile=track[i],dist=stride[tile];
    if(foot<0||foot===1&&energy<2)return null;
    if(foot===0)energy=Math.min(4,energy+(tile==='fish'?3:1));
    if(foot===1)energy-=2;
    scores[0]+=dist[foot];scores[1]+=dist[3];scores[2]+=dist[4];
  }
  return {energy,scores,place:1+Number(scores[1]>scores[0])+Number(scores[2]>scores[0]),done:moves.length===turns};
}
