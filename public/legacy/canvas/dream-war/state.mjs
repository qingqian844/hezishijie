// 战局归属、已经同时亮出的回合、玩家自己的订单均以本次服务端答复为准。
export const edition=766;
export const lands={'6':'吐哈拉沙漠','8':'马里亚纳','4':'巴拉布城东','5':'妞妞小庄','3':'巴拉布城西',beach:'恐龙岛海滩'};
export const route=['6','8','4','5','3','beach'];
export const names={red:'红卫队',blue:'蓝卫队'};
export const moves={strike:'出击',guard:'格挡',charge:'蓄势'};
export const beats={strike:'charge',guard:'strike',charge:'guard'};
export const other=side=>side==='red'?'blue':'red';
export const reasons={decline:'提议已撤回或被拒绝',leave:'一方离开了这局',timeout:'等候超时',cancel:'本场已撤回',offline:'一方断线或离开了现场'};
export const players=r=>[r.players.find(p=>p.side===r.side),r.players.find(p=>p.side!==r.side)];
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const station=v=>natural(v)&&v>=1&&v<=120;
const person=v=>typeof v==='string'&&/^[1-9]\d{6}$/.test(v);
const hex=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const known=(group,v)=>typeof v==='string'&&Object.hasOwn(group,v);
const side=v=>known(names,v);
const color=v=>v===null||side(v);
const title=s=>typeof s==='string'&&s.trim().length>0;
const truth=v=>typeof v==='boolean';
const kinds=['first','counter','decider'];
function validRounds(list,score,end){
  if(!Array.isArray(list)||list.length>(end?3:2)||!score)return false;
  const totals={red:0,blue:0};
  for(const [i,x] of list.entries()){
    if(!x||x.round!==i+1||!known(moves,x.red)||!known(moves,x.blue)||totals.red===2||totals.blue===2)return false;
    const result=x.red===x.blue?null:beats[x.red]===x.blue?'red':'blue';
    if(result!==x.winner)return false;
    if(result)totals[result]++;
  }
  return score.red===totals.red&&score.blue===totals.blue&&end===(list.length===3||totals.red===2||totals.blue===2);
}
function validHistory(h){
  if(!h||!known(lands,h.scene)||!kinds.includes(h.kind)||!natural(h.at)||!color(h.before)||!color(h.after)||
    !validRounds(h.rounds,h.score,true))return false;
  const win=h.score.red===h.score.blue?null:h.score.red>h.score.blue?'red':'blue';
  return h.winner===win&&h.after===(h.kind==='decider'?h.before:(win||h.before));
}
function validFlags(r){
  if(!Array.isArray(r.flags)||r.flags.length!==route.length||!r.score||
     r.flags.some((x,i)=>!x||x.scene!==route[i]||!color(x.side)||!natural(x.version)||x.version>2||(x.version===0)!==(x.side===null)))return false;
  return Object.keys(names).every(s=>r.score[s]===r.flags.filter(x=>x.side===s).length);
}
function validFront(r,w,last){
  const won=r.status==='won',o=r.offer;
  if(!r.wins||!Object.keys(names).every(s=>r.wins[s]===r.history.filter(h=>h.winner===s).length))return false;
  if((won||r.status==='proposal')&&r.flags.some(f=>!f.side))return false;
  if(won&&!side(r.winner)||r.qualified!==(!last&&won&&r.winner===r.side))return false;
  if(o!==null&&(!o||r.status!=='proposal'||!known(lands,o.field)||o.expiresAt!==r.expiresAt||
    !natural(o.at)||!natural(o.expiresAt)||!r.players.some(p=>p?.account===o.by&&p.side===o.side)))return false;
  return true;
}
function validQuota(w){
  const q=w.quota;
  return !!q&&truth(q.envoy)&&natural(q.day)&&q.resetAt===q.day+86400000&&natural(q.used)&&
    q.limit===(q.envoy?36:18)&&q.remaining===Math.max(0,q.limit-q.used)&&truth(w.route?.shark)&&truth(w.route?.phantom);
}
function validRoom(r,w,last){
  if(!r||!hex(r.roomId)||!station(r.server)||!side(r.side)||!natural(r.serial)||!natural(r.createdAt)||
     !['waiting','travel','battle','proposal','won','closed'].includes(r.status)||!kinds.includes(r.kind)||
     !known(lands,r.scene)||!color(r.winner)||
     r.expiresAt!==null&&!natural(r.expiresAt)||r.reason!==null&&!known(reasons,r.reason)||
     !validFlags(r)||!Array.isArray(r.history)||!r.history.every(validHistory))return false;
  if((last?!['closed','won'].includes(r.status):r.status==='closed')||!Array.isArray(r.players)||!validFront(r,w,last)||r.players.length<1||r.players.length>2||
    r.players[0]?.account!==r.host||r.players.some(p=>!p||!side(p.side)||!person(p.account)||!title(p.name)||
      !truth(p.here)||!truth(p.ready)||!truth(p.sent)||Object.hasOwn(p,'move')))return false;
  const [mine,peer]=players(r);
  if(!mine||mine.account!==w.account||r.players.length===2&&(!peer||peer.account===mine.account))return false;
  if((r.status==='waiting'&&peer)||(!peer&&!last&&r.status!=='waiting'))return false;
  if(r.status!=='battle')return r.battle===null;
  const b=r.battle;
  return !!b&&[1,2,3].includes(b.round)&&validRounds(b.rounds,b.score,false)&&b.rounds.length===b.round-1&&
    (b.mine===null||known(moves,b.mine))&&mine.sent===(b.mine!==null)&&!(mine.sent&&peer.sent)&&
    Object.keys(b).every(k=>['round','score','rounds','mine'].includes(k));
}
export function validState(data,owner){
  const w=data?.war;
  return !!w&&natural(data.serverTime)&&w.edition===edition&&validQuota(w)&&person(w.account)&&w.account===owner.account&&
    w.scene===owner.scene&&station(w.server)&&w.server===owner.server&&hex(w.ticket)&&
    Array.isArray(w.waiting)&&w.waiting.length<=50&&w.waiting.every(t=>t&&hex(t.roomId)&&t.server===w.server&&
      title(t.name)&&side(t.side)&&person(t.host)&&t.host!==w.account&&natural(t.expiresAt))&&
    (w.room===null||validRoom(w.room,w,false))&&(w.last===null||validRoom(w.last,w,true))&&
    (!w.room||!w.last||w.room.roomId!==w.last.roomId);
}
export function validReply(data,owner,order,check=false){
  if(!validState(data,owner))return false;
  if(!order)return !data.receipt;
  const r=data.receipt;
  return !!r&&truth(data.replayed)&&(!check||data.replayed)&&r.account===owner.account&&r.server===owner.server&&
    r.scene===owner.scene&&r.requestId===order.requestId&&r.action===order.action&&natural(r.at)&&natural(r.serial)&&
    side(r.side)&&(!order.side||order.side===r.side)&&hex(r.roomId)&&(order.action==='create'||order.roomId===r.roomId)&&
    (r.field??null)===(order.field??null)&&r.round===(order.round??null)&&r.move===(order.move??null);
}
// 只发送本人当前选项。房主、旗色、对手按键和胜负没有客户端写入口。
export function command(w,action,choice,id){
  if(!w)return null;
  const r=w.room,atBase=w.scene==='midao',onStation=r?.server===w.server;
  const base={action,roomId:r?.roomId??null,ticket:w.ticket,requestId:id,confirmed:true};
  if(!r){
    if(action==='create'&&atBase&&side(choice))return {...base,side:choice};
    const row=w.waiting.find(q=>q.roomId===choice);
    if(action==='join'&&atBase&&row)return {...base,roomId:row.roomId,side:other(row.side)};
    return null;
  }
  if(action==='leave')return base;
  if(!onStation)return null;
  const [me]=players(r);
  if(r.status==='proposal'&&known(lands,choice)){
    if(action==='offer'&&!r.offer)return {...base,field:choice};
    if(r.offer?.field===choice&&(action==='decline'||action==='accept'&&r.offer.by!==w.account))return {...base,field:choice};
  }
  if(action==='cancel'&&r.status==='travel'&&r.kind==='counter')return base;
  if(action==='side'&&atBase&&r.status==='waiting'&&side(choice)&&choice!==r.side)return {...base,side:choice};
  if(action==='cancel'&&(r.status==='battle'||r.status==='travel'&&r.players.some(p=>p.ready)))return base;
  if(w.scene!==r.scene||!me.here)return null;
  if(action==='ready'&&r.status==='travel'&&!me.ready&&w.quota.remaining>0)return base;
  if(action==='move'&&r.status==='battle'&&!me.sent&&known(moves,choice))
    return {...base,round:r.battle.round,move:choice};
  return null;
}
