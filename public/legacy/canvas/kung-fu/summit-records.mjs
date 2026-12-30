import {mountain as R,validSeed} from './summit-motion.mjs?v=video-788';
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const pos=n=>nat(n)&&n>0;
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&
 Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const key=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const amount=n=>nat(n)&&n<=R.daily&&n%R.points===0;
const zone=n=>nat(n)&&n<R.zones.length;
const results=['credited','full','membership','practice','midnight'];
const skills=['summitStart','summitStep','summitQuit'];
// Landing back on a yellow rabbit is both a boost and a rescue in the same jump.
const counts=a=>nat(a.boosts)&&nat(a.rescues)&&nat(a.jumps)&&a.jumps>=Math.max(a.boosts,a.rescues);
const pathFields=r=>nat(r.phase)&&r.phase<R.period&&pos(r.frames)&&r.frames<=R.maxFrames;
export function proof(body){
 const {action,owner,requestId,server,runId,zone,frames,phase,day,serial}=body;
 return {action,owner,requestId,server,...(action==='summitStart'?{day,serial}:
   {runId,zone,...(action==='summitStep'&&{frames,phase})})};
}
export function readProof(raw,owner){
 try{
  const b=JSON.parse(raw);
  if(b?.owner!==owner||!key(b.requestId)||!pos(b.server)||!skills.includes(b.action)||
    Object.keys(b).length!==Object.keys(proof(b)).length)return null;
  if(b.action==='summitStart')return day(b.day)&&nat(b.serial)?proof(b):null;
  return key(b.runId)&&zone(b.zone)&&(b.action!=='summitStep'||pathFields(b))?proof(b):null;
 }catch{return null;}
}
function validReceipt(r,owner){
 if(!r||r.owner!==owner||!skills.includes(r.action)||!key(r.requestId)||!key(r.runId)||!pos(r.serial)||
    !day(r.day)||!pos(r.server)||!nat(r.at)||!zone(r.zone)||!amount(r.points))return false;
 if(r.action==='summitStart')return r.result==='start'&&r.zone===0&&!r.points;
 if(!pos(r.origin)||!day(r.startDay))return false;
 if(r.action==='summitQuit')return r.result==='quit'&&!r.points;
 if(!pathFields(r)||r.server!==r.origin||!counts(r)||r.boosts<r.zone+1)return false;
 if(r.zone<R.zones.length-1)return r.result==='checkpoint'&&!r.points;
 if(r.source!=='light-summit'||!results.includes(r.result)||!pos(r.finished)||!amount(r.dailyAfter)||
   r.dailyAfter<r.points||(r.startDay!==r.day)!==(r.result==='midnight'))return false;
 if(r.result==='credited')return r.points===R.points&&text(r.teamName)&&nat(r.totalAfter)&&r.totalAfter>=r.points;
 return !r.points&&r.teamName===null&&r.totalAfter===null&&(r.result!=='full'||r.dailyAfter===R.daily);
}
export function validReply(data,{owner,server,action,pending}){
 const {summit:s,summitReceipt:r,profile:p,receipt:ack}=data||{};
 if(!s||s.owner!==owner||s.scene!=='9'||s.server!==server||p?.account!==owner||p.scene!=='9'||p.server!==server||
    p.visitOwner||p.visitTeamId!=null||ack?.owner!==owner||ack.action!==action||ack.changed!==false||
    typeof data.replayed!=='boolean'||!nat(s.time)||!day(s.day)||s.points!==R.points||s.limit!==R.daily||
    !nat(s.serial)||!nat(s.finished)||!nat(s.today?.finished)||s.today.finished>s.finished||
    !amount(s.today?.points)||s.today.points>s.today.finished*R.points||!pos(s.cap))return false;
 const m=s.member,a=s.active,last=s.latest;
 if(m!==null&&(!pos(m?.teamId)||!text(m.name)||!nat(m.total)||!nat(m.daily)||m.daily>s.cap))return false;
 if(a!==null&&(!key(a?.runId)||!validSeed(a.seed)||!zone(a.zone)||!pos(a.server)||!day(a.day)||
    !nat(a.startedAt)||!nat(a.checkpointAt)||a.checkpointAt<a.startedAt||!counts(a)||a.boosts<a.zone||
    !['eligible','midnight','membership','practice','full'].includes(a.eligibility)||
    a.eligibility==='eligible'&&(!m||s.today.points>=R.daily||a.day!==s.day)))return false;
 if(s.finished===0?last!==null:!validReceipt(last,owner)||!results.includes(last.result)||last.finished!==s.finished||
    last.serial>s.serial||last.day===s.day&&last.dailyAfter!==s.today.points)return false;
 if(action==='summitView')return !pending&&r===null&&!data.replayed;
 if(!pending||!readProof(JSON.stringify(pending),owner))return false;
 if(action==='summitCheck'&&r===null)return !data.replayed;
 if(action==='summitCheck'&&!data.replayed)return false;
 if(!validReceipt(r,owner)||r.serial>s.serial||r.at>s.time||r.action!==pending.action||r.server!==pending.server||
    r.requestId!==pending.requestId||action!=='summitCheck'&&action!==r.action)return false;
 if(r.action==='summitStart'){
  if(pending.serial+1!==r.serial||pending.day!==r.day)return false;
 }else if(pending.runId!==r.runId||pending.zone!==r.zone||
   r.action==='summitStep'&&(r.frames!==pending.frames||r.phase!==pending.phase))return false;
 if(r.serial<s.serial)return data.replayed;
 if(r.result==='start'||r.result==='checkpoint'){
  return a?.runId===r.runId&&a.server===r.server&&a.checkpointAt===r.at&&a.zone===(r.result==='start'?0:r.zone+1)&&
    (r.result==='start'?a.day===r.day&&a.startedAt===r.at&&a.jumps===0:a.day===r.startDay&&a.boosts===r.boosts&&a.rescues===r.rescues&&a.jumps===r.jumps);
 }
 if(a!==null)return false;
 return r.result==='quit'||last?.requestId===r.requestId&&Object.keys(r).every(k=>last[k]===r[k]);
}
export function awardLine(r){
 if(r.result==='credited')return r.teamName+' · 堂贡献 +'+r.points+'，当时累计 '+r.totalAfter+' 点。';
 return {
  full:'轻功今日已满 10 点，本次只记登顶。',
  practice:'起跳时未入堂，本次只记登顶。',
  membership:'途中堂籍有变，本次只记登顶。',
  midnight:'途中已过北京时间零点，本次只记登顶。'
 }[r.result]||'';
}
