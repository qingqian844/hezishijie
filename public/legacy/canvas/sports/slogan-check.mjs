import {medal,title,nominees,period,roundAt,squad,validCode,voting} from './phrases.mjs';

const natural=n=>Number.isSafeInteger(n)&&n>=0;
const edition=n=>natural(n)&&n>0&&roundAt(n)===n;
const equal=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((n,i)=>n===b[i]);
function posts(v){
  const list=v?.codes;
  return edition(v?.edition)&&Array.isArray(list)&&list.length<=20&&list.every(validCode)&&
    new Set(list).size===list.length&&[0,1,2,3].every(i=>list.filter(n=>squad(n)===i).length<=5)&&
    (v.mine===null||list.includes(v.mine));
}
function board(v,closed){
  if(!posts(v)||!Array.isArray(v.picks)||v.picks.length&&!voting(v.picks))return false;
  const rows=nominees(v.codes);
  if(!closed&&!v.picks.length)return v.counts===null&&v.winner===null;
  if(!Array.isArray(v.counts)||v.counts.length!==20||!v.counts.every(natural)||
    !v.picks.every(n=>v.counts[rows.indexOf(n)]>0))return false;
  const high=closed?Math.max(...v.counts):0;
  return v.winner===(high?v.codes.find(n=>v.counts[rows.indexOf(n)]===high)??null:null);
}
export function verify({profile:p,slogans:v,receipt:r,replayed},body,same){
  if(!same(p)||!v||p.account!==v.account||p.server!==v.server||p.scene!==v.scene||
    p.visitTeamId||p.visitOwner&&p.visitOwner!==p.account||
    typeof v.ticket!=='string'||!/^[a-f0-9]{32}$/.test(v.ticket)||!Array.isArray(p.inventory?.caps)||
    v.owns!==p.inventory.caps.some(row=>String(row?.[0])===medal)||
    !board(v.live,false)||!board(v.past,true)||!posts(v.next)||
    v.next.edition!==v.live.edition+period||v.past.edition!==v.live.edition-period)return false;
  const {claimed,gift,past,live,next}=v;
  if(claimed!==null&&(!edition(claimed?.edition)||claimed.edition>past.edition||!validCode(claimed.code)))return false;
  if(gift!==null&&(claimed||v.owns||!edition(gift?.edition)||gift.edition>past.edition||
    !validCode(gift.code)||!natural(gift.votes)||!gift.votes))return false;
  for(const won of [claimed,gift]){
    if(won?.edition===past.edition&&(won.code!==past.mine||won.code!==past.winner||
      won===gift&&gift.votes!==Math.max(...past.counts)))return false;
  }
  if(!claimed&&!v.owns&&!gift&&past.winner!==null&&past.winner===past.mine)return false;
  if(!body)return r===undefined&&replayed===undefined;
  const {action,edition:when,requestId,ticket,owner,server,code,picks}=body;
  const t=r?.input;
  if(!t||typeof replayed!=='boolean'||!natural(r.at)||!edition(when)||
    r.action!==action||r.requestId!==requestId||owner!==p.account||server!==p.server||ticket!==v.ticket||
    body.confirmed!==true||Object.keys(t).length!==8||Object.keys(body).length!==8||
    !Object.keys(body).every(k=>Object.hasOwn(t,k)&&(k==='picks'?equal(t[k],picks):t[k]===body[k])))return false;
  const at=roundAt(r.at);
  if(at>live.edition||!replayed&&at!==live.edition)return false;
  if(action==='claim')return r.item===medal&&when<at&&claimed?.edition===when&&claimed.code===code&&
    (replayed||p.inventory.caps.some(row=>row?.[0]===medal&&row[1]===title&&row[3]==='Infinity'&&row[4]==='sports-v1'));
  if(r.item!==null)return false;
  if(action==='vote'&&when===at&&voting(picks))
    return when===live.edition?equal(live.picks,picks):when===past.edition?equal(past.picks,picks):replayed;
  if(action==='enter'&&when===at+period&&validCode(code)){
    const round=[next,live,past].find(v=>v.edition===when);
    return round?round.mine===code:replayed;
  }
  return false;
}
