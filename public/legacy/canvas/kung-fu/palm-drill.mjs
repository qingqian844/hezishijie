// 2012 年玩法文字只说明转盘、秘籍和石块中间偏下。
// 八格盘、白鱼朝上、三块石头、尺寸与击打范围是本机练习规则。
export const arena={width:480,height:244};
export const bookId='iron-palm-practice-v1';
export const validTicket=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
const number=(ticket,start)=>parseInt(ticket.slice(start,start+2),16);
export const initialAngle=ticket=>validTicket(ticket)?1+number(ticket,0)%7:null;
export function rotate(angle,step){
  if(!Number.isInteger(angle)||angle<0||angle>7||(step!==1&&step!==-1))return null;
  return (angle+step+8)%8;
}
export function stone(ticket,i){
  if(!validTicket(ticket)||!Number.isInteger(i)||i<0||i>2)return null;
  const w=[268,232,206][i],h=[178,165,151][i];
  const x=[35,194,92][i]+number(ticket,2+i*4)%34;
  const y=21+number(ticket,4+i*4)%30;
  return {x,y,w,h,cx:x+Math.round(w/2),cy:y+Math.round(h*.66),rx:Math.round(w*.18),ry:Math.round(h*.18)};
}
export function lands(s,point){
  if(!s||!Array.isArray(point)||point.length!==2||!Number.isInteger(point[0])||!Number.isInteger(point[1]))return false;
  const [x,y]=point;
  if(x<0||x>=arena.width||y<0||y>=arena.height)return false;
  return ((x-s.cx)*s.ry)**2+((y-s.cy)*s.rx)**2<=(s.rx*s.ry)**2;
}
export function complete(ticket,turns,hits){
  if(!validTicket(ticket)||!Array.isArray(turns)||turns.length===0||turns.length>16||
     !Array.isArray(hits)||hits.length!==3)return false;
  let slot=initialAngle(ticket);
  for(const step of turns){
    slot=rotate(slot,step);
    if(slot===null)return false;
  }
  if(slot!==0)return false;
  for(let i=0;i<3;i++)if(!lands(stone(ticket,i),hits[i]))return false;
  return true;
}
