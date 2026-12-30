import {validPacket,matches} from './duel-state.mjs?v=video-789';
import {tracks,finds,lootDay,prizeAction} from './loot.mjs?v=video-791';

const fields=['owner','station','camp','day','revision','stock','task','active','match','material','token','pending','offer','latest'];
const parcel=['roomId','code','port','day','kind','camp','item','at'];
const receiptFields=[...parcel,'action','requestId','owner','station','claimedAt','before','after','revision'];
const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const id=v=>typeof v==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(v);
const num=(n,limit=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=limit;
const positive=n=>num(n)&&n>0;
const kinds=['token','material'];
function isParcel(o,t){
  return id(o.roomId)&&typeof o.code==='string'&&/^[1-9]\d{4}$/.test(o.code)&&positive(o.port)&&
    positive(o.at)&&o.at<=t&&o.day===lootDay(o.at)&&kinds.includes(o.kind)&&Object.hasOwn(tracks,o.camp)&&
    tracks[o.camp][o.kind]===o.item;
}
function validReceipt(o,s,t){
  return exact(o,receiptFields)&&isParcel(o,t)&&o.action==='claimSpoils'&&id(o.requestId)&&o.owner===s.owner&&
    positive(o.station)&&num(o.claimedAt,t)&&o.claimedAt>=o.at&&num(o.before,999999)&&o.after===o.before+1&&
    positive(o.revision)&&o.revision<=s.revision;
}
export function bagAgrees(p,s){
  const items=p?.inventory?.items;
  if(p?.revision!==s.revision||!Array.isArray(items)||items.length>10000)return false;
  const stock={};
  for(const row of items){
    if(!Array.isArray(row)||!['number','string'].includes(typeof row[1])||!Object.hasOwn(finds,row[1]))continue;
    const id=String(row[1]),n=row[3]===undefined?1:row[3];
    if(positive(n)&&n<=1000000)stock[id]=(stock[id]||0)+n;
  }
  return Object.keys(finds).every(k=>(stock[k]||0)===s.stock[k]);
}
export function validSpoils(data,owner,body=null){
  const prize=prizeAction(body);
  if(!validPacket(prize?{...data,receipt:undefined,replayed:undefined}:data,owner,prize?null:body))return false;
  const {spoils:s,serverTime:t,duel:d}=data,r=d.room;
  if(t>8640000000000000-28800000||!exact(s,fields)||s.owner!==d.account||s.station!==d.server||s.camp!==d.camp||
     s.day!==lootDay(t)||!num(s.revision)||!num(s.pending)||typeof s.token!=='boolean'||typeof s.material!=='boolean'||
     !exact(s.stock,Object.keys(finds))||!Object.values(s.stock).every(n=>num(n))||
     !['none','today','past'].includes(s.task)||!s.camp&&s.task!=='none')return false;
  if(s.active!==null&&(!kinds.includes(s.active)||!r||r.mode!=='turns'||!['orders','countdown'].includes(r.phase)||
     s.active==='material'&&s.task!=='today'))return false;
  const m=s.match;
  if(m!==null&&(!exact(m,['kind','issued','claimed'])||!kinds.includes(m.kind)||typeof m.issued!=='boolean'||
    typeof m.claimed!=='boolean'||!m.issued&&m.claimed||m.issued&&!m.claimed&&!s.pending||
    !r||r.mode!=='turns'||r.reason!=='empty'||r.winner!==(r.seat>>1)))return false;
  const q=s.offer;
  if((s.pending===0)!==(q===null)||q!==null&&(!exact(q,parcel)||!isParcel(q,t)||q.day===s.day&&!s[q.kind]||
    q.roomId===r?.id&&(!m?.issued||m.claimed||m.kind!==q.kind||q.port!==s.station||q.code!==r.code)))return false;
  if(s.latest!==null&&(!validReceipt(s.latest,s,t)||s.latest.roomId===q?.roomId))return false;
  if(!prize)return data.profile===undefined;
  const o=data.receipt;
  if(!validReceipt(o,s,t)||typeof data.replayed!=='boolean'||body.action==='checkSpoils'&&!data.replayed||
    !Object.entries(body).every(([k,v])=>k==='action'||v===o[k])||
    !matches(owner,data.profile)||!bagAgrees(data.profile,s)||q?.roomId===o.roomId)return false;
  if(!s.latest||o.revision>s.latest.revision||o.revision===s.latest.revision&&receiptFields.some(k=>s.latest[k]!==o[k]))return false;
  return data.replayed||s.station===o.station&&o.revision===s.revision&&o.after===s.stock[o.item];
}
export function claimParcel(s,requestId=crypto.randomUUID()){
  const {owner,station,offer:{roomId,item,at}}=s;
  return {owner,station,requestId,action:'claimSpoils',roomId,item,at};
}
