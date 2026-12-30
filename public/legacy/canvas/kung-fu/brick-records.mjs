import {bricks as R,validPoint,hit} from './brick-rule.mjs?v=video-793';
import {validTicket} from './palm-drill.mjs?v=video-763';
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const pos=n=>nat(n)&&n>0;
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&
 Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
function dated(stamp,value){
 if(!nat(stamp)||!day(value))return false;
 const d=new Date(stamp+8*3600000);
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
}
const key=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
const amount=n=>nat(n)&&n<=R.daily&&n%R.points===0;
const zone=n=>nat(n)&&n<R.count;
const results=['credited','full','membership','practice','midnight'];
const skills=['brickStart','brickStep','brickQuit'];
const samePoint=(a,b)=>validPoint(a)&&validPoint(b)&&a[0]===b[0]&&a[1]===b[1];
export function proof(body){
 const {action,owner,requestId,server,runId,zone,point,day,serial}=body;
 return {action,owner,requestId,server,...(action==='brickStart'?{day,serial}:
   {runId,zone,...(action==='brickStep'&&{point})})};
}
export function readProof(raw,owner){
 try{
  const b=JSON.parse(raw);
  if(b?.owner!==owner||!key(b.requestId)||!pos(b.server)||!skills.includes(b.action)||
    Object.keys(b).length!==Object.keys(proof(b)).length)return null;
  if(b.action==='brickStart')return day(b.day)&&nat(b.serial)?proof(b):null;
  return key(b.runId)&&zone(b.zone)&&(b.action!=='brickStep'||validPoint(b.point))?proof(b):null;
 }catch{return null;}
}
function validReceipt(r,owner){
 if(!r||r.owner!==owner||!skills.includes(r.action)||!key(r.requestId)||!key(r.runId)||!pos(r.serial)||
    !dated(r.at,r.day)||!pos(r.server)||!zone(r.zone)||!amount(r.points))return false;
 if(r.action==='brickStart')return r.result==='start'&&r.zone===0&&!r.points;
 if(!pos(r.origin)||!day(r.startDay))return false;
 if(r.action==='brickQuit')return r.result==='quit'&&!r.points;
 if(r.server!==r.origin||!hit(r.pattern,r.zone,r.point))return false;
 if(r.zone<R.count-1)return r.result==='checkpoint'&&!r.points;
 if(r.source!==R.source||!results.includes(r.result)||!pos(r.finished)||!amount(r.dailyAfter)||
   r.dailyAfter<r.points||(r.startDay!==r.day)!==(r.result==='midnight'))return false;
 if(r.result==='credited')return r.points===R.points&&text(r.teamName)&&nat(r.totalAfter)&&r.totalAfter>=r.points;
 return !r.points&&r.teamName===null&&r.totalAfter===null&&(r.result!=='full'||r.dailyAfter===R.daily);
}
export function validReply(data,{owner,server,action,pending,pattern}){
 const {brick:s,brickReceipt:r,profile:p,receipt:ack}=data||{};
 if(!s||s.owner!==owner||s.scene!=='9'||s.server!==server||p?.account!==owner||p.scene!=='9'||p.server!==server||
    p.visitOwner||p.visitTeamId!=null||ack?.owner!==owner||ack.action!==action||ack.changed!==false||
    typeof data.replayed!=='boolean'||!dated(s.time,s.day)||s.points!==R.points||s.limit!==R.daily||
    s.count!==R.count||s.title!==R.title||![0,5,10].includes(s.lightDaily)||
    !nat(s.serial)||!nat(s.finished)||s.serial<s.finished*(R.count+1)||!nat(s.today?.finished)||s.today.finished>s.finished||
    !amount(s.today?.points)||s.today.points>s.today.finished*R.points||!pos(s.cap))return false;
 const m=s.member,a=s.active,last=s.latest;
 if(m!==null&&(!pos(m?.teamId)||!text(m.name)||!nat(m.total)||!nat(m.daily)||m.daily>s.cap))return false;
 if(a!==null&&(!key(a?.runId)||!validTicket(a.pattern)||!zone(a.zone)||!pos(a.server)||!dated(a.startedAt,a.day)||
    !nat(a.checkpointAt)||a.checkpointAt<a.startedAt||a.checkpointAt>s.time||
    !a.zone&&a.checkpointAt!==a.startedAt||(a.day!==s.day)!==(a.eligibility==='midnight')||
    !['eligible','midnight','membership','practice','full'].includes(a.eligibility)||
    a.eligibility==='eligible'&&(!m||s.today.points>=R.daily||a.day!==s.day)))return false;
 if(s.finished===0?last!==null:!validReceipt(last,owner)||!results.includes(last.result)||last.finished!==s.finished||
    last.serial>s.serial||last.at>s.time||(last.day===s.day)!==(s.today.finished>0)||last.day===s.day&&last.dailyAfter!==s.today.points)return false;
 if(action==='brickView')return !pending&&r===null&&!data.replayed;
 if(!pending||!readProof(JSON.stringify(pending),owner))return false;
 if(action==='brickCheck'&&r===null)return !data.replayed;
 if(action==='brickCheck'&&!data.replayed)return false;
 if(!validReceipt(r,owner)||r.serial>s.serial||r.at>s.time||r.action!==pending.action||r.server!==pending.server||
    r.requestId!==pending.requestId||action!=='brickCheck'&&action!==r.action)return false;
 if(r.action==='brickStart'){
  if(pending.serial+1!==r.serial||pending.day!==r.day)return false;
 }else if(pending.runId!==r.runId||pending.zone!==r.zone||
   r.action==='brickStep'&&(!samePoint(r.point,pending.point)||pattern!==undefined&&r.pattern!==pattern))return false;
 if(r.serial<s.serial)return data.replayed;
 if(r.result==='start'||r.result==='checkpoint'){
  return a?.runId===r.runId&&a.server===r.server&&a.checkpointAt===r.at&&a.zone===(r.result==='start'?0:r.zone+1)&&
    (r.result==='start'?a.day===r.day&&a.startedAt===r.at:a.day===r.startDay&&a.pattern===r.pattern);
 }
 if(a!==null||!data.replayed&&r.result==='credited'&&
    (!m||m.name!==r.teamName||m.total!==r.totalAfter||s.day!==r.day))return false;
 return r.result==='quit'||last?.requestId===r.requestId&&Object.keys(r).every(k=>k==='point'?samePoint(last[k],r[k]):last[k]===r[k]);
}
export function awardLine(r,currentDay=r.day){
 if(r.result==='credited')return r.teamName+' · 堂贡献 +'+r.points+'，当时累计 '+r.totalAfter+' 点。';
 return {
  full:'硬功'+(currentDay===r.day?'今天':'当天')+'已满 4 点，这轮只记练习。',
  practice:'开始时没有入堂，这轮只记练习。',
  membership:'堂籍已变，这轮只记练习。',
  midnight:'练到一半过了北京零点，这轮只记练习。'
 }[r.result]||'';
}
