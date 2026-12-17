// Logical pixels, independent of page zoom, device scale and animation speed.
// Old material names the machine and its four prizes. These are local rules.
export const FRUIT=Object.freeze(['16006','16007','16008','16009']);
export const names=Object.freeze({'16006':'香蕉','16007':'西红柿','16008':'葡萄','16009':'西瓜'});
export const STEPS=132;
export const clawX=aim=>52+4*aim;
export const validRound=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
export const validAim=value=>Number.isInteger(value)&&value>=0&&value<=STEPS;

// Four distinct, reachable toys. The offset and order stay put on refresh.
// Aiming is the only player input; the client never nominates a prize.
export function layout(round){
  if(!validRound(round))throw new RangeError('机器编号无效');
  const byte=i=>parseInt(round.slice(i*2,i*2+2),16);
  const deck=[...FRUIT];
  return FRUIT.map((_,i)=>({
    id:deck.splice(byte(i)%deck.length,1)[0],
    x:88+152*i+4*(byte(4+i)%11-5)
  }));
}
export function grab(round,aim){
  if(!validAim(aim))throw new RangeError('抓手超出轨道');
  const x=clawX(aim);
  return layout(round).find(toy=>Math.abs(toy.x-x)<=20)?.id??null;
}
