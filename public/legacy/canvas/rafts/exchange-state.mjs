import {tracks} from './loot.mjs?v=video-791';
import {matches} from './duel-state.mjs?v=video-789';
import {validSpoils,bagAgrees} from './spoils-state.mjs?v=video-791';
import {operation,trade,exchange,shellNames,stalled,requests,slotFields} from './shells.mjs?v=video-792';

const id=v=>typeof v==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(v);
const code=v=>typeof v==='string'&&/^[1-9]\d{4}$/.test(v);
const name=v=>typeof v==='string'&&v.length>0&&v.length<=100;
const n=v=>Number.isSafeInteger(v)&&v>=0;
const positive=v=>n(v)&&v>0;
const fields=(v,keys)=>typeof v==='object'&&v!==null&&!Array.isArray(v)&&
  Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const shells=o=>shellNames.includes(o.give)&&shellNames.includes(o.want)&&o.give!==o.want;
const counts=o=>shells(o)&&positive(o.before)&&n(o.owned)&&o.owned<1000000;
const live=(o,t,span)=>id(o.swapId)&&code(o.code)&&positive(o.expires)&&o.expires>t&&o.expires<=t+span;
const personal=['owner','station','at','swapId','code','pair',...slotFields,'after','received','revision'];
function statement(o,s,t){
  return fields(o,personal)&&id(o.swapId)&&code(o.code)&&id(o.pair)&&o.owner===s.owner&&
    positive(o.station)&&positive(o.at)&&o.at<=t&&counts(o)&&o.before===o.after+1&&o.owned+1===o.received&&
    positive(o.revision)&&o.revision<=s.revision&&
    (o.revision!==s.revision||s.stock[o.give]===o.after&&s.stock[o.want]===o.received);
}
export function validMarket(e,s,t){
  if(!fields(e,['owner','station','can','offers','current','closed','last'])||e.owner!==s.owner||e.station!==s.station||
     !['camp','quest','stock','ready'].includes(e.can)||!Array.isArray(e.offers)||e.offers.length>exchange.maximum)return false;
  const q=tracks[s.camp],ready=e.can==='ready',r=e.current;
  const missing=!q?'camp':s.task==='none'?'quest':null;
  if(missing?e.can!==missing:!['ready','stock'].includes(e.can))return false;
  if(ready&&(!s.stock[q.material]||s.stock[q.need]>=1000000))return false;
  if((!ready||r!==null)&&e.offers.length)return false;
  if(!e.offers.every(o=>fields(o,['swapId','code','expires','peer','give','want'])&&
     live(o,t,exchange.notice)&&name(o.peer)&&o.give===q.need&&o.want===q.material))return false;
  if(['swapId','code'].some(k=>new Set(e.offers.map(o=>o[k])).size!==e.offers.length))return false;
  if(r!==null){
    if(!ready||!fields(r,['swapId','code','expires','peer','stage','hosting','pair',...slotFields])||
       !['posted','asked'].includes(r.stage)||typeof r.hosting!=='boolean'||!counts(r)||r.give!==q.material||r.want!==q.need||
       r.before!==s.stock[r.give]||r.owned!==s.stock[r.want])return false;
    if(r.stage==='asked'?(!live(r,t,exchange.consent)||!id(r.pair)||!name(r.peer)):
       (!live(r,t,exchange.notice)||!r.hosting||r.pair!==null||r.peer!==''))return false;
  }
  const c=e.closed;
  if(c!==null&&(r||!fields(c,['swapId','code','reason','station'])||!id(c.swapId)||!code(c.code)||
    !positive(c.station)||!stalled.includes(c.reason)))return false;
  return e.last===null||statement(e.last,s,t)&&e.last.swapId!==r?.swapId&&e.last.swapId!==c?.swapId;
}
export function validExchange(data,owner,body=null){
  const dealing=trade(body);
  const common=dealing?{...data,profile:undefined,receipt:undefined,replayed:undefined}:data;
  if(!validSpoils(common,owner,dealing?null:body))return false;
  const {exchange:e,spoils:s,duel:d,receipt:o,replayed,serverTime:t}=data;
  if(d.room||d.oldBoat?e!==null:!validMarket(e,s,t))return false;
  if(!dealing)return true;
  if(!matches(owner,data.profile)||!bagAgrees(data.profile,s)||typeof replayed!=='boolean')return false;
  const op=operation(body),read=op==='readSwap',seal=op==='sealSwap';
  const extra=read?['settlement']:seal?['code','settlement']:op==='cancelSwap'?['code']:['swapId','code','expires','pair'];
  const keys=['action','requestId','owner','station',...requests[op]];
  if(!fields(o,[...new Set([...keys,'at',...extra])])||o.action!==op||o.owner!==s.owner||
     !keys.every(k=>k==='action'||o[k]===body[k])||!id(o.requestId)||!id(o.swapId)||!positive(o.at)||o.at>t||
     (!read&&!code(o.code))||(!replayed&&(body.action==='checkSwap'||read||o.station!==s.station||o.at!==t)))return false;
  if(seal||read){
    const bill=o.settlement;
    if(!statement(bill,s,t)||bill.swapId!==o.swapId||bill.at>o.at)return false;
    if(seal&&(!['code','station','pair','at',...slotFields].every(k=>o[k]===bill[k])||
      !replayed&&bill.revision!==s.revision))return false;
    if(e&&(!e.last||bill.revision>e.last.revision||
      bill.revision===e.last.revision&&personal.some(k=>bill[k]!==e.last[k])))return false;
    return replayed||e?.current===null;
  }
  if(op==='cancelSwap')return replayed||e?.closed?.swapId===o.swapId&&e.closed.reason==='cancel';
  const post=op==='postSwap',q=e?.current;
  if(!counts(o)||o.expires!==o.at+(post?exchange.notice:exchange.consent)||(post?o.pair!==null:!id(o.pair)))return false;
  return replayed||!!q&&q.hosting===post&&['code','swapId','pair','expires',...slotFields].every(k=>o[k]===q[k]);
}
export function ticket(s,action,source={},requestId=crypto.randomUUID()){
  const {owner,station}=s;
  return {owner,station,requestId,action,...Object.fromEntries(requests[action].map(k=>[k,source[k]]))};
}
export function query(b){
  return !trade(b)||b.action==='checkSwap'||b.action==='readSwap'?b:{...b,action:'checkSwap',original:b.action};
}
