// 所有计数均取自本人的同站回包。这里只检查、分座和显示，不运行另一个计分器。
export const keys = ['left','right','rotate','back','down','drop'];
export const keyMap = Object.freeze({
  ArrowLeft:'left', ArrowRight:'right', ArrowUp:'rotate', ArrowDown:'down', KeyZ:'back', Space:'drop'
});
const piece=value=>typeof value==='string' && /^[IJLOSTZ]$/.test(value);
const id=value=>typeof value==='string' && /^[a-f0-9]{32}$/.test(value);
const account=value=>typeof value==='string' && /^[1-9]\d{6}$/.test(value);
const nat=value=>Number.isSafeInteger(value) && value>=0;
const title=value=>typeof value==='string' && value.trim().length>0;
const inside=(v,start,end)=>Number.isSafeInteger(v) && v>=start && v<=end;
const reasons={
  top:'方块先堆到顶的一方落败', clock:'时间到，消行更多的一方获胜', draw:'双方消行相同或同时堆顶',
  short:'双方都要实际操作至少三块', left:'有一方主动离桌', idle:'等候或重连超时', away:'有一方离开原站游戏大棚'
};
export function validGame(g){
  if(!g || !['playing','over'].includes(g.status) || !nat(g.score) || !nat(g.lines) ||
    !nat(g.level) || g.level<1 || !inside(g.ghostY,-5,19) ||
    !Array.isArray(g.next) || g.next.length!==5 || !g.next.every(piece) ||
    !Array.isArray(g.board) || g.board.length!==20 ||
    !g.board.every(row=>Array.isArray(row) && row.length===10 && row.every(v=>v===''||piece(v))))return false;
  const a=g.active;
  return a===null ? g.status==='over' : !!a && piece(a.type) && inside(a.rotation,0,3) &&
    inside(a.x,-3,9) && inside(a.y,-5,19) && (g.status==='over'||g.ghostY>=a.y);
}
export function seats(room,who){
  return [room?.players.find(v=>v.account===who),room?.players.find(v=>v.account!==who)];
}
function validRoom(r,d,last){
  if(!r || !id(r.roomId) || !nat(r.server) || r.scene!=='gamehall' ||
      !(last?r.status==='closed':['waiting','playing'].includes(r.status)) ||
      !nat(r.createdAt) || !nat(r.expiresAt) || !Array.isArray(r.players) ||
      r.players[0]?.account!==r.host || !r.players.some(v=>v?.account===d.account))return false;
  const solo=r.players.length===1;
  if(solo ? r.status==='playing'||r.startsAt!==null||r.endsAt!==null :
     r.players.length!==2||r.status==='waiting'||r.players[1]?.account===r.host||
     !nat(r.startsAt)||r.endsAt!==r.startsAt+60000)return false;
  if(!r.players.every(p=>account(p.account)&&title(p.name)&&nat(p.seq)&&nat(p.seenAt)&&nat(p.played)&&
     p.played<=p.seq&&(solo?p.game===null:validGame(p.game))))return false;
  if(!last)return r.closedAt===null && r.reason===null && r.winner===null && (!d.available || r.server===d.server);
  if(!nat(r.closedAt) || !Object.hasOwn(reasons,r.reason))return false;
  const valid=['top','clock','draw'].includes(r.reason);
  if(valid && (solo||r.players.some(p=>p.played<3)))return false;
  if(!valid || r.reason==='draw')return r.winner===null;
  return r.players.some(p=>p.account===r.winner);
}
export function validState(message,owner){
  const d=message?.duel;
  if(!d || !nat(message.serverTime) || !account(d.account) || d.account!==owner.account ||
      d.scene!=='gamehall' || d.scene!==owner.scene || !nat(d.server) || d.server!==owner.server ||
      typeof d.available!=='boolean' || ![d.wins,d.losses,d.draws].every(nat) || !Array.isArray(d.waiting))return false;
  if(!d.waiting.every(v=>v && id(v.roomId) && v.server===d.server && account(v.host) &&
      v.host!==d.account && title(v.name) && nat(v.expiresAt)))return false;
  return (d.room===null||validRoom(d.room,d,false)) && (d.last===null||validRoom(d.last,d,true)) &&
    (!d.room||!d.last||d.room.roomId!==d.last.roomId);
}
export function validReply(message,owner,order,checking=false){
  if(!validState(message,owner))return false;
  if(!order || order.action==='sync')return true;
  const r=message.receipt;
  // 最后一个按键送达前可能已到时。此时只有结局，没有这次按键的回执。
  if(r===null)return !checking && order.action==='key' && message.replayed===false &&
    message.duel.last?.roomId===order.roomId && !message.duel.room;
  return !!r && r.account===owner.account && r.server===owner.server &&
    r.action===order.action && r.requestId===order.requestId && id(r.roomId) &&
    (!order.roomId||r.roomId===order.roomId) && nat(r.at) &&
    r.seq===(order.seq??null) && r.key===(order.key??null) &&
    typeof message.replayed==='boolean' && (!checking||message.replayed);
}
export function result(room,who){
  const outcome=room.winner?(room.winner===who?'获胜':'落败'):(room.reason==='draw'?'平局':'未计胜负');
  return {outcome,reason:reasons[room.reason]};
}
export function phase(room,now){
  if(!room)return 'lobby';
  if(room.status!=='playing')return room.status;
  return now<room.startsAt?'ready':now<room.endsAt?'playing':'settling';
}
export function remaining(t,now){return Math.max(0,Math.ceil((t-now)/1000));}
