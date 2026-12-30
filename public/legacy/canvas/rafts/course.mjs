// 2011-10-18 5068 /webgame/hzsj/zl/64427.html + config.xml game_503.
//
// The two crews each have a rower and a thrower. The original control guide
// gives no dimensions, launch speeds, clocks, HP or damage. These choices
// belong to this local course only. One carried crab is enough for a match.
export const CAMPS=Object.freeze(['konglong','tuzhu']);
export const ITEMS=Object.freeze(['12098','12099','12100']);
export const ANGLES=Object.freeze([10,13,17,21,26,31,45]);
export const RACE=Object.freeze({hp:4,rounds:6,countdown:4000,orders:150000,
  board:300000,grace:90000,fresh:15000,history:900000});
// One unit of range is one lane. The angle scale is marked at integral
// landing distances, using the equal-height ballistic range equation.
export const range=angle=>9*Math.sin(2*angle*Math.PI/180);
export const tile=angle=>Math.round(range(angle));
export const gap=boats=>9-boats[0]-boats[1];
export const rower=(side,round)=>side*2+(round-1)%2;
export const thrower=(side,round)=>side*2+round%2;
// A pending exit confirmation must not silently change from leaving a
// waiting seat to ending a live match, or from ending a match to closing its report.
export const exitStage=phase=>phase==='board'?'board':phase==='result'?'result':'active';
export const role=(seat,round)=>rower(Math.floor(seat/2),round)===seat?'row':'aim';
export const canRow=(start,step,frozen)=>[-1,0,1].includes(step)&&start+step>=0&&start+step<=3&&(!frozen||step===0);
export const lands=(angle,dist,large)=>Math.abs(tile(angle)-dist)<=(large?1:0);
// The two throws share the same positions and effects at launch, even if
// one of them would sink its opponent. No write occurs here.
export function resolveVolley({round,boats,hp,large,orders}){
  const dist=gap(boats),after=hp.slice(),ice=[false,false],big=[false,false];
  const shots=[0,1].map(side=>{
    const target=1-side,{angle,item}=orders[thrower(side,round)];
    const hit=lands(angle,dist,large[target]),power=hit?(item==='12098'?2:1):0;
    after[target]=Math.max(0,after[target]-power);
    ice[target]=hit&&item==='12099';
    big[target]=hit&&item==='12100';
    return {angle,item,hit,power};
  });
  const reason=after.includes(0)?'empty':round===RACE.rounds?'limit':'';
  const winner=!reason||after[0]===after[1]?null:Number(after[1]>after[0]);
  return {round,boats:boats.slice(),expanded:large.slice(),before:hp.slice(),after,shots,ice,big,reason,winner};
}
