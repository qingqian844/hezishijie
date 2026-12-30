import {allowed,card} from './hot-lines.mjs?v=video-776';
const count=v=>Number.isSafeInteger(v)&&v>=0;
const server=v=>count(v)&&v>0&&v<=120;
const tag=v=>typeof v==='string'&&/^[0-9a-f]{32}$/.test(v);
const id=v=>tag(v)||typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const exact=(row,keys)=>!!row&&typeof row==='object'&&!Array.isArray(row)&&
  Object.keys(row).length===keys.length&&keys.every(k=>Object.hasOwn(row,k));
const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===2&&b.length===2&&a.every((v,i)=>v===b[i]);
const identity=(p,q)=>p.account===q.account&&p.scene===q.scene&&p.server===q.server;
const keys=['account','server','scene','origin','topic','action','requestId'];
export function saved(r,owner,topic){
  return exact(r,keys)&&r.account===owner&&r.topic===topic&&typeof r.origin==='string'&&allowed(r.topic,r.origin)&&
    (r.origin==='push'||r.origin===r.scene)&&typeof r.scene==='string'&&!!r.scene&&server(r.server)&&id(r.requestId)&&
    ['save','erase','publish','withdraw'].includes(r.action);
}
function validPage(v,owner,b){
  if(!exact(v,['account','scene','server','origin','topic','ticket','draft','places','entry','posts','page','pages','total'])||
     !identity(v,owner)||v.topic!==b.topic||v.origin!==b.origin||!allowed(v.topic,v.origin)||
     v.origin!=='push'&&v.origin!==v.scene||!tag(v.ticket)||!server(v.server))return false;
  if(!Array.isArray(v.places)||new Set(v.places).size!==v.places.length||
     v.places.some(k=>typeof k!=='string'||!allowed(v.topic,k))||
     (v.draft===null?v.places.length:!card(v.topic,v.draft)||!v.places.length))return false;
  const e=v.entry;
  if(e!==null&&(!exact(e,['parts','server','state'])||!server(e.server)||
     !['pending','approved','rejected','removed'].includes(e.state)||
     (['rejected','removed'].includes(e.state)?e.parts!==null:
       !card(v.topic,e.parts)||e.state==='pending'&&card(v.topic,e.parts).preset)))return false;
  if(!count(v.total)||v.pages!==Math.max(1,Math.ceil(v.total/3))||!count(v.page)||!v.page||v.page>v.pages||
     v.page!==Math.min(b.page??1,v.pages)||!Array.isArray(v.posts)||
     v.posts.length!==Math.min(3,v.total-3*(v.page-1)))return false;
  const publicHere=e?.state==='approved'&&e.server===v.server;
  if(v.posts.some(p=>!exact(p,['parts','mine'])||typeof p.mine!=='boolean'||!card(v.topic,p.parts)||
     p.mine&&(!publicHere||!same(e.parts,p.parts))))return false;
  const own=v.posts.filter(p=>p.mine).length;
  return own<2&&(!publicHere||v.pages>1||own===1);
}
export function validPacket(d,owner,b,order){
  const v=d?.hot;
  if(!validPage(v,owner,b)||d.profile)return false;
  if(b.action==='read')return !d.preview&&!d.receipt;
  if(b.action==='preview')return !v.entry&&v.ticket===b.ticket&&!d.receipt&&
    exact(d.preview,['parts','stamp'])&&tag(d.preview.stamp)&&same(d.preview.parts,b.parts)&&!!card(v.topic,b.parts);
  const check=b.action==='check',r=d.receipt;
  if(!saved(order,owner.account,v.topic)||b.requestId!==order.requestId||d.preview||typeof d.replayed!=='boolean'||
     check&&!d.replayed||!check&&(b.action!==order.action||!identity(order,owner)||b.owner!==owner.account||
       b.origin!==order.origin||b.confirmed!==true))return false;
  if(check&&r===null)return true;
  if(!exact(r,[...keys,'at',...order.action==='publish'?['state']:[]])||!count(r.at)||keys.some(k=>r[k]!==order[k])||
     r.action==='publish'&&!['pending','approved'].includes(r.state))return false;
  if(d.replayed)return true;
  if(r.action==='save')return same(v.draft,b.parts)&&v.places.includes(v.origin);
  if(r.action==='erase')return !v.draft;
  if(r.action==='withdraw')return !v.entry;
  return b.anonymous===true&&tag(b.stamp)&&v.entry?.state===r.state&&v.entry.server===v.server&&same(v.entry.parts,b.parts)&&
    r.state===(card(v.topic,b.parts)?.preset?'approved':'pending');
}
