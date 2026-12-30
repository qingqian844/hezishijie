// Historical sequence in 5068, 2011-10-18, 64427, lines 127 and 135–138.
// First mover, distances, clocks, damage and durations are local choices.
// The old simultaneous course and all rooms without a mode remain intact.
import {role,gap,lands} from './course.mjs';

export const turns=r=>r?.mode==='turns';
export const attacker=(r,n=r.round)=>n%2?r.first:1-r.first;
export const acting=(r,seat)=>!turns(r)||(seat>>1)===attacker(r);
export function jobAt(r,seat){
  if(!turns(r))return role(seat,r.round||1);
  // A waiting pair sees its NEXT jobs. An attacking pair sees the current
  // assignments. No one loses a turn by swapping on the other crew's shot.
  const prior=Math.max(0,Math.floor((r.round-((seat>>1)===r.first?0:1))/2));
  return role(seat,prior+1);
}
export function canLaunch(r){
  return r.orders.every((entry,i)=>!!entry===acting(r,i));
}

export function resolveTurn(r){
  const side=attacker(r),target=1-side;
  const seat=jobAt(r,side*2)==='aim'?side*2:side*2+1;
  const {angle,item}=r.orders[seat];
  const hit=lands(angle,gap(r.boats),r.large[target]);
  const power=hit?(item==='12098'?2:1):0;
  const hp=r.hp.slice(),big=r.large.slice(),ice=[false,false],shots=[null,null];
  hp[target]=Math.max(0,hp[target]-power);
  shots[side]={angle,item,hit,power};
  // Ice locks the next move only. Inflation lasts until the affected crew
  // is targeted again, even if the next shot misses.
  ice[target]=hit&&item==='12099';
  big[target]=hit&&item==='12100';
  const sunk=hp[target]===0;
  return {round:r.round,boats:r.boats.slice(),expanded:r.large.slice(),before:r.hp.slice(),
    after:hp,shots,ice,big,reason:sunk?'empty':'',winner:sunk?side:null};
}
