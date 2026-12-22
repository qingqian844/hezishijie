// Shared local board geometry, in logical pixels; never trust the browser's hit test.
export const huntRules=Object.freeze({width:880,height:370,energy:5,hp:6,arrows:10,hearts:3,envoyHearts:4,cooldown:450,expiry:600000});
export const archer=lane=>120+160*lane;
export const aim=b=>({x:archer(b.target),y:85+(b.turn%2)*22});
export function threat(b){
 // Never block both escape routes. At the edges the *inside* lane stays open.
 const other=b.lane===0?3:b.lane===4?1:(b.lane+(b.turn%2?2:3))%5;
 return [b.lane,other];
}
export function shotHits(b,x,y){
 const center=aim(b);
 return Math.abs(center.x-x)<=63&&Math.abs(center.y-y)<=68;
}
