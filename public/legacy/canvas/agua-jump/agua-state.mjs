import {beatsFor,judge,COUNT,WINDOW,GAP,POINTS,TARGET} from './beats.mjs?v=video-754';

const number=n=>Number.isSafeInteger(n)&&n>=0;
const station=n=>number(n)&&n>0;
const array=(a,b)=>Array.isArray(a)&&a.length===b.length&&b.every((x,i)=>a[i]===x);
const score=n=>number(n)&&n<=COUNT*POINTS&&n%POINTS===0;
const id=v=>typeof v==='string'&&/^[-_a-zA-Z0-9]{12,80}$/.test(v);
const actions=['start','cancel','finish'];
export function saved(p,account){
  return !!p&&p.account===account&&actions.includes(p.action)&&id(p.requestId)&&id(p.roundId)&&
    station(p.server)&&(p.action==='start')===(p.roundId===p.requestId);
}
function result(r){
  if(!r||!score(r.score)||r.hits!==r.score/POINTS||r.cleared!==(r.score>=TARGET)||
     !Array.isArray(r.marks)||r.marks.length!==COUNT)return false;
  let prev=-1,hits=0;
  for(const at of r.marks){
    if(at===-1)continue;
    if(!number(at)||at>=64||at<=prev)return false;
    prev=at;hits++;
  }
  return hits===r.hits;
}
function receipt(r,v,now){
  return saved(r,v.account)&&r.scene==='7'&&number(r.at)&&r.at<=now&&number(r.version)&&r.version>0&&
    r.version<=v.version&&(r.action==='finish'?result(r.result)&&r.result.score<=v.best&&v.rounds>0:r.result===null);
}
function sameReceipt(a,b){
  return a.action===b.action&&a.requestId===b.requestId&&a.roundId===b.roundId&&a.server===b.server&&a.at===b.at&&
    a.result?.score===b.result?.score&&(!a.result||array(a.result.marks,b.result.marks));
}
export function valid(data,owner,old,body,order){
  const {jump:v,receipt:r,serverTime:now}=data||{};
  if(!v||!owner||v.account!==owner.account||v.server!==owner.server||v.scene!=='7'||owner.scene!=='7'||
     !number(now)||!number(v.version)||v.version<(old?.version||0)||!number(v.rounds)||2*v.rounds>v.version||
     !score(v.best)||(!v.rounds&&v.best!==0)||v.rounds<(old?.rounds||0)||v.best<(old?.best||0)||
     typeof v.ticket!=='string'||!/^[0-9a-f]{32}$/.test(v.ticket))return false;
  const a=v.active,l=v.last;
  if(v.version===0?l!==null:!receipt(l,v,now)||l.version!==v.version)return false;
  if(l?.action==='start'&&now<l.at+120000){
    const beats=beatsFor(a?.seed);
    if(!beats||!array(a.beats,beats)||a.roundId!==l.requestId||a.scene!=='7'||a.server!==l.server||
       a.startedAt!==l.at||a.expiresAt!==l.at+120000||a.durationMs!==beats.at(-1)+WINDOW)return false;
  }else if(a!==null)return false;
  if(!body)return !r;
  if(!receipt(r,v,now)||!saved(order,owner.account)||r.action!==order.action||r.requestId!==body.requestId||
     body.requestId!==order.requestId||r.server!==order.server||r.roundId!==order.roundId||
     r.version===v.version&&!sameReceipt(r,l))return false;
  if(body.action==='check')return data.replayed===true;
  if(!old||body.action!==r.action||order.server!==owner.server||body.ticket!==old.ticket||
     r.version!==old.version+1||r.version!==v.version||data.replayed!==false||v.ticket===old.ticket)return false;
  if(body.action!=='start'&&(body.roundId!==old.active?.roundId||r.roundId!==body.roundId))return false;
  if(body.action!=='finish')return v.rounds===old.rounds&&v.best===old.best&&(body.action!=='start'||!!a);
  const expected=judge(old.active.beats,body.offsets);
  return !!expected&&r.result.score===expected.score&&array(r.result.marks,expected.marks)&&
    v.rounds===old.rounds+1&&v.best===Math.max(old.best,expected.score);
}

// 界面和服务端都只按起跳时刻计分。浏览器只交这一局的时刻，断开后不续播。
export function recorder(round){
  const {durationMs,beats}=round;
  const offsets=[];
  let progress=judge(beats,offsets);
  return {
    get progress(){return progress;},
    get offsets(){return offsets.slice();},
    press(ms){
      const at=Math.round(ms);
      if(!number(at)||at>durationMs||at-(offsets.at(-1)??-GAP)<GAP||offsets.length>=64)return false;
      const hits=progress.hits;
      offsets.push(at);progress=judge(beats,offsets);
      return {at,hit:progress.hits>hits};
    }
  };
}
