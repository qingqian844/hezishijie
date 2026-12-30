import {ANGLES,ITEMS,CAMPS,RACE,role,gap,lands,canRow,rower,exitStage} from './course.mjs';

const id=s=>typeof s==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s);
const code=s=>typeof s==='string'&&/^[1-9]\d{4}$/.test(s);
const num=(n,hi=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=hi;
const bool=x=>typeof x==='boolean';
const line=s=>typeof s==='string'&&s.length>0&&s.length<=100;
const vec=(v,len,test)=>Array.isArray(v)&&v.length===len&&v.every(test);
const pair=(v,max)=>vec(v,2,n=>num(n,max));
const flags=v=>vec(v,2,bool);
const record=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const exactly=(o,fields)=>record(o)&&Object.keys(o).length===fields.length&&fields.every(f=>Object.hasOwn(o,f));
const item=o=>exactly(o,['angle','item'])&&ANGLES.includes(o.angle)&&ITEMS.includes(o.item);
const ready=p=>p===null||exactly(p,['name','ready','online','locked'])&&line(p.name)&&bool(p.ready)&&bool(p.online)&&bool(p.locked);
const open=p=>exactly(p,['id','code','names','due'])&&id(p.id)&&code(p.code)&&num(p.due)&&
  vec(p.names,4,n=>n===null||line(n))&&p.names.includes(null)&&p.names.some(Boolean);
const roomFields=['id','code','phase','lineup','round','due','paused','hp','boats','ice','large','last','reason','winner','seat','crew','orders'];
const duelFields=['version','account','server','scene','camp','items','oldBoat','waiting','room'];
const finished=['empty','limit','timeout','left','kit'];
const samePair=(a,b)=>a[0]===b[0]&&a[1]===b[1];
export const matches=(owner,p)=>!!(owner&&p&&line(owner.account)&&num(owner.server)&&owner.server>0&&p.account===owner.account&&p.server===owner.server&&p.scene==='beach'&&owner.scene==='beach');

function lastValid(v,r,t){
  if(v===null)return r.round<=1&&r.hp.every(n=>n===RACE.hp)&&!r.ice.some(Boolean)&&!r.large.some(Boolean);
  if(!exactly(v,['round','boats','expanded','before','after','shots','ice','big','reason','winner','at'])||!num(v.at,t)||!num(v.round,RACE.rounds)||!v.round||
     !pair(v.boats,3)||!flags(v.expanded)||!pair(v.before,RACE.hp)||v.before.includes(0)||!pair(v.after,RACE.hp)||!samePair(v.after,r.hp)||
     !flags(v.ice)||!flags(v.big)||!samePair(v.ice,r.ice)||!samePair(v.big,r.large)||
     !vec(v.shots,2,o=>exactly(o,['angle','item','hit','power'])&&ANGLES.includes(o.angle)&&ITEMS.includes(o.item)&&bool(o.hit)&&o.power===(o.hit?(o.item==='12098'?2:1):0)))return false;
  for(let side=0;side<2;side++){
    const shot=v.shots[1-side];
    if(shot.hit!==lands(shot.angle,gap(v.boats),v.expanded[side])||v.after[side]!==Math.max(0,v.before[side]-shot.power)||
      v.ice[side]!==!!(shot.hit&&shot.item==='12099')||v.big[side]!==!!(shot.hit&&shot.item==='12100'))return false;
  }
  const reason=v.after.includes(0)?'empty':v.round===RACE.rounds?'limit':'';
  const winner=!reason||v.after[0]===v.after[1]?null:Number(v.after[1]>v.after[0]);
  return v.reason===reason&&v.winner===winner&&(reason?r.phase==='result'&&r.reason===reason&&r.winner===winner&&r.round===v.round:r.round===v.round+1);
}

export function validRoom(r,camp,t){
  if(!exactly(r,roomFields)||!id(r.id)||!code(r.code)||!num(r.seat,3)||!num(r.lineup)||!r.lineup||!num(r.round,RACE.rounds)||
     !num(r.due)||!['board','orders','countdown','result'].includes(r.phase)||!bool(r.paused)||r.paused&&r.phase!=='countdown'||
     !vec(r.crew,4,ready)||!r.crew[r.seat]||!pair(r.hp,RACE.hp)||!pair(r.boats,3)||!flags(r.ice)||!flags(r.large)||
     !lastValid(r.last,r,t))return false;
  if(r.phase==='result'&&r.crew.some(m=>m?.locked))return false;
  if(r.phase!=='result'&&(CAMPS[r.seat>>1]!==camp||r.reason!==''||r.winner!==null||r.due<=t))return false;
  if(r.phase==='result'&&(!finished.includes(r.reason)||!['empty','limit'].includes(r.reason)&&r.winner!==null||
     ['empty','limit'].includes(r.reason)&&(!r.last||r.last.reason!==r.reason)))return false;
  if(r.phase==='board'&&(r.round!==0||r.last!==null||r.crew.every(p=>p?.ready)||
    r.crew.some(p=>p?.locked)||r.crew.includes(null)&&r.crew.some(p=>p?.ready)))return false;
  if(['orders','countdown'].includes(r.phase)&&(!r.round||!r.crew.every(p=>p?.ready)||r.crew.every(p=>p.locked)!==(r.phase==='countdown')))return false;
  if(['orders','countdown','board'].includes(r.phase))for(let side=0;side<2;side++){
    const start=r.last?.boats[side]??1,delta=r.boats[side]-start;
    if(!canRow(start,delta,r.ice[side])||delta!==0&&!r.crew[rower(side,r.round||1)]?.locked)return false;
  }
  return vec(r.orders,4,(o,i)=>{
    if((i>>1)!==(r.seat>>1)||!r.crew[i]?.locked)return o===null;
    return role(i,r.round)==='row'?exactly(o,['step'])&&[-1,0,1].includes(o.step)&&
      o.step===r.boats[i>>1]-(r.last?.boats[i>>1]??1):item(o);
  });
}
export function validPacket(data,owner,body=null){
  if(!record(data)||!num(data.serverTime)||!matches(owner,data.duel))return false;
  const t=data.serverTime,d=data.duel;
  if(!exactly(d,duelFields)||d.version!==1||!(d.camp===''||CAMPS.includes(d.camp))||!exactly(d.items,ITEMS)||!ITEMS.every(k=>num(d.items[k]))||
     !bool(d.oldBoat)||!Array.isArray(d.waiting)||d.waiting.length>50||!d.waiting.every(open)||
     new Set(d.waiting.map(w=>w.id)).size!==d.waiting.length||d.room&&d.waiting.length||
     d.room!==null&&!validRoom(d.room,d.camp,t))return false;
  if(!body)return data.receipt===undefined&&data.replayed===undefined;
  const o=data.receipt;
  if(!record(o)||!num(o.at,t)||!num(o.seat,3)||!id(o.roomId)||!bool(data.replayed)||
    !exactly(o,[...new Set([...Object.keys(body),'roomId','at','seat'])])||
    !Object.entries(body).every(([k,v])=>o[k]===v))return false;
  if(data.replayed)return true;
  const r=d.room;
  if(body.action==='leave')return r===null;
  if(!r||o.roomId!==r.id||o.seat!==r.seat)return false;
  if(body.action==='row')return r.round===body.round&&r.orders[r.seat]?.step===body.step;
  if(body.action==='aim')return r.round===body.round&&r.orders[r.seat]?.angle===body.angle&&r.orders[r.seat]?.item===body.item;
  if(body.action==='ready')return r.lineup===body.lineup&&r.crew[r.seat].ready;
  return (body.action==='create'||body.action==='join')&&r.phase==='board'&&d.camp===body.camp;
}

export function command(d,action,fields={},requestId=crypto.randomUUID()){
  const r=d.room;
  const fixed=action==='create'||action==='join'?{camp:d.camp}:
    {roomId:r.id,...action==='ready'?{lineup:r.lineup}:action==='leave'?{stage:exitStage(r.phase)}:{round:r.round}};
  const extra=action==='join'?{roomId:fields.roomId}:action==='row'?{step:fields.step}:
    action==='aim'?{angle:fields.angle,item:fields.item}:{};
  return {action,owner:d.account,station:d.server,requestId,...fixed,...extra};
}
export function orderKey(d){
  const r=d?.room;
  return r?[r.id,r.round,r.seat,r.phase,r.lineup,Number(r.crew[r.seat].locked)].join('/'):'';
}
