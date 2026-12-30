import {theme,week,period,story,prizes,sameParts} from './tale-book.mjs?v=video-772';

const num=n=>Number.isSafeInteger(n)&&n>=0;
const when=n=>num(n)&&n<=8e15;
const round=n=>when(n)&&n>0&&period(n)===n;
const account=x=>typeof x==='string'&&/^[1-9][0-9]{6}$/.test(x);
const tag=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
export const orderId=x=>typeof x==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(x);
const actor=x=>x&&account(x.account)&&num(x.server)&&x.server>=1&&x.server<=120&&typeof x.scene==='string'&&x.scene;
const identity=(x,y)=>!!actor(x)&&x.account===y?.account&&x.server===y.server&&x.scene===y.scene;
const keys=['account','server','scene','action','period','requestId'];
const exact=(row,list)=>row&&Object.keys(row).length===list.length&&list.every(k=>Object.hasOwn(row,k));
export function saved(x,who){
  return !!actor(x)&&x.account===who&&round(x.period)&&orderId(x.requestId)&&
    ['enter','withdraw','claim'].includes(x.action)&&exact(x,keys);
}
function validReceipt(r,who){
  if(!actor(r)||r.account!==who||!round(r.period)||!when(r.at)||!orderId(r.requestId))return false;
  if(r.action!=='claim')return ['enter','withdraw'].includes(r.action)&&period(r.at)===r.period&&exact(r,[...keys,'at']);
  const gift=prizes[r.award];
  return ['chosen','joined'].includes(r.award)&&r.at>=r.period+week&&gift.item===r.item&&
    gift.sourceId===r.sourceId&&gift.quantity===r.quantity&&num(r.before)&&r.after===r.before+r.quantity&&
    r.after<=1000000&&exact(r,[...keys,'at','award','item','sourceId','quantity','before','after']);
}
function sameReceipt(a,b){
  return !!a&&!!b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);
}
function validPage(v,owner){
  if(v?.theme!==theme||!identity(v,owner)||!when(v.now)||period(v.now)!==v.current||!round(v.period)||
     v.period>v.current||v.end!==v.period+week||v.open!==(v.period===v.current)||
     !num(v.total)||!tag(v.ticket)||!Array.isArray(v.past)||!Array.isArray(v.picks)||
     v.entry!==null&&(!story(v.entry)||!v.total))return false;
  let before=v.current;
  for(const p of v.past){
    if(!exact(p,['period','claimed'])||!round(p.period)||p.period>=before||typeof p.claimed!=='boolean')return false;
    before=p.period;
  }
  if(v.open)return !v.picks.length&&v.award===null&&v.claim===null;
  const row=v.past.find(x=>x.period===v.period);
  if(!row||!v.entry||!v.total||row.claimed!==!!v.claim||!['chosen','joined'].includes(v.award)||
     v.picks.length!==Math.min(v.total,5)||v.picks.some(x=>!story(x)))return false;
  if(v.award==='chosen'?!v.picks.some(x=>sameParts(x,v.entry)):v.total<=5)return false;
  return v.claim===null||validReceipt(v.claim,v.account)&&v.claim.action==='claim'&&
    v.claim.at<=v.now&&v.claim.period===v.period&&v.claim.award===v.award;
}
export function validPacket(d,owner,body,order){
  const v=d?.tales;
  if(!validPage(v,owner))return false;
  if(!body||body.action==='read')
    return !d.preview&&!d.profile&&!d.receipt&&(!body?v.open:v.period===body.period);
  if(body.action==='preview')return v.open&&!v.entry&&v.period===body.period&&v.ticket===body.ticket&&
    !d.receipt&&!d.profile&&sameParts(body.parts,d.preview?.parts)&&tag(d.preview.stamp);
  const r=d.receipt,check=body.action==='check';
  if(!saved(order,owner.account)||d.preview||order.requestId!==body.requestId||typeof d.replayed!=='boolean'||
     check&&!d.replayed||!check&&(body.action!==order.action||!identity(order,owner)||
       body.confirmed!==true||body.owner!==owner.account||body.period!==order.period))return false;
  if(check&&r===null)return !d.profile;
  if(!validReceipt(r,owner.account)||r.at>v.now||!keys.every(k=>r[k]===order[k]))return false;
  if(r.action!=='claim'){
    if(d.profile)return false;
    return d.replayed||v.period===r.period&&(r.action==='enter'?sameParts(v.entry,body.parts):v.entry===null);
  }
  const p=d.profile;
  if(v.period!==r.period||!sameReceipt(v.claim,r)||!identity(p,owner)||!num(p.revision)||
     !Array.isArray(p.inventory?.items)||!Array.isArray(p.inventory?.caps))return false;
  let count=0;
  for(const row of p.inventory.items){
    if(!Array.isArray(row))return false;
    if(row[1]===r.item){
      const amount=row[3]===undefined?1:row[3];
      if(!num(amount)||!amount||amount>1000000)return false;
      count+=amount;
    }
  }
  return count<=1000000&&(d.replayed||count===r.after);
}
