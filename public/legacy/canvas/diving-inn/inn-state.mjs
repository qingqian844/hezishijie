import {HOUR,DAY,YEAR,QUOTE_MS,price,isId,earned} from './rates.mjs';

const whole=x=>Number.isSafeInteger(x)&&x>=0;
const bool=x=>typeof x==='boolean';
const obj=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const keys=(o,list)=>obj(o)&&Object.keys(o).length===list.length&&list.every(k=>Object.hasOwn(o,k));
const same=(o,p)=>obj(o)&&obj(p)&&Object.keys(o).every(k=>o[k]===p[k]);
export const matches=(o,p)=>!!(o&&p&&typeof o.account==='string'&&o.account&&o.account===p.account&&
  o.scene&&o.scene===p.scene&&whole(o.server)&&o.server>0&&o.server===p.server);

const validSale=o=>obj(o)&&isId(o.id)&&whole(o.station)&&o.station>0&&whole(o.amount)&&o.amount===price(o.plan,o.days);
function offer(o,t){
  return o===null||validSale(o)&&keys(o,['id','station','plan','days','amount','at','expiresAt'])&&
    whole(o.at)&&o.at<=t&&o.expiresAt===o.at+QUOTE_MS&&o.expiresAt>t;
}
function stay(s,t,closed){
  if(s===null)return true;
  if(!validSale(s)||!keys(s,['id','station','plan','days','amount','from','until','closedAt','offlineMs','creditMs','expired'])||
    !whole(s.from)||s.from>t||s.until!==s.from+s.days*DAY||
    (closed?!whole(s.closedAt)||s.closedAt<s.from||s.closedAt>t:s.closedAt!==null))return false;
  const at=s.closedAt??t;
  return whole(s.offlineMs)&&s.offlineMs<=Math.min(s.until,at)-s.from&&s.creditMs===earned(s.plan,s.offlineMs)&&s.expired===(at>=s.until);
}
export function validAge(a){
  if(!keys(a,['online','credit','inn','total','level','remainingHours','issuedAt','nextDose'])||
    ![a.online,a.credit,a.inn,a.total].every(whole)||a.credit>16*YEAR||a.total!==a.online+a.credit+a.inn||
    a.issuedAt!==null&&!whole(a.issuedAt))return false;
  return a.level===Math.floor(a.total/YEAR)&&a.remainingHours===Math.floor((YEAR-a.total%YEAR)/HOUR)&&
    a.nextDose===Math.max(0,Math.min(5*HOUR,16*YEAR-a.total));
}
function correctReceipt(body,rec,t){
  const extra={offer:['order','amount','expiresAt'],cancel:[],pay:['before','after','until'],checkout:['early','creditMs','offlineMs']}[body.action];
  if(!Array.isArray(extra)||!keys(rec,[...Object.keys(body),'at',...extra])||!same(body,rec)||
    !whole(rec.at)||rec.at>t||!isId(rec.order)||!isId(rec.requestId))return false;
  if(rec.action==='offer')return rec.expiresAt===rec.at+QUOTE_MS&&whole(rec.amount)&&rec.amount===price(rec.plan,rec.days);
  if(rec.action==='pay')return whole(rec.before)&&whole(rec.after)&&rec.amount===price(rec.plan,rec.days)&&
    rec.after===rec.before-rec.amount&&rec.until===rec.at+rec.days*DAY;
  if(rec.action==='checkout')return bool(rec.early)&&whole(rec.creditMs)&&whole(rec.offlineMs)&&
    rec.offlineMs<=7*DAY&&rec.creditMs<=Math.floor(rec.offlineMs/2);
  return rec.action==='cancel';
}
export function validPacket(packet,owner,body=null){
  if(!obj(packet)||!whole(packet.serverTime)||!matches(owner,packet.inn)||!matches(owner,packet.profile))return false;
  const {inn:d,profile:p,serverTime:t,receipt:r,replayed}=packet;
  if(!keys(d,['version','account','server','scene','coins','hat','age','offer','stay','last'])||d.version!==1||
    !whole(p.revision)||!whole(d.coins)||d.coins!==p.coins||!bool(d.hat)||!validAge(d.age)||
    !offer(d.offer,t)||!stay(d.stay,t,false)||!stay(d.last,t,true)||d.offer&&d.stay||
    d.last&&(d.last.creditMs>d.age.inn||d.last.id===d.stay?.id||d.last.id===d.offer?.id))return false;
  if(!body)return r===undefined&&replayed===undefined;
  if(!bool(replayed)||!correctReceipt(body,r,t))return false;
  if(owner.account!==r.owner)return false;
  if(replayed){
    // The current room, money and age may have changed since the original
    // request. Any row still identifiable by that order must agree exactly.
    const order=[d.offer,d.stay,d.last].find(x=>x?.id===r.order);
    if(r.action==='cancel')return !order;
    if(r.action==='checkout')return order?order===d.last&&order.closedAt===r.at&&
      order.offlineMs===r.offlineMs&&order.creditMs===r.creditMs&&r.early===!order.expired:
      !!d.last&&d.last.closedAt>=r.at;
    if(!order)return r.action==='offer'||!!d.last&&d.last.closedAt>=r.at;
    if(order.station!==r.server||order.amount!==r.amount||order.days!==r.days||order.plan!==r.plan)return false;
    if(r.action==='offer')return order===d.offer?order.at===r.at&&order.expiresAt===r.expiresAt:
      order.from>=r.at&&order.from<r.expiresAt;
    return order!==d.offer&&order.from===r.at&&order.until===r.until;
  }
  if(owner.scene!==r.scene||owner.server!==r.server)return false;
  if(r.action==='cancel')return !d.offer&&!d.stay;
  if(r.action==='checkout')return !d.stay&&d.last?.id===r.order&&d.last.closedAt===r.at&&
    d.last.offlineMs===r.offlineMs&&d.last.creditMs===r.creditMs&&r.early===!d.last.expired;
  const q=r.action==='offer'?d.offer:d.stay;
  if(!q||q.station!==r.server||q.id!==r.order||q.amount!==r.amount||q.days!==r.days||q.plan!==r.plan)return false;
  return r.action==='offer'?q.at===r.at&&q.expiresAt===r.expiresAt:q.from===r.at&&q.until===r.until&&d.coins===r.after;
}
export function command(d,action,fields={},requestId=crypto.randomUUID()){
  const common={action,requestId,owner:d.account,scene:d.scene,server:d.server};
  if(action==='offer')return {...common,plan:fields.plan,days:fields.days,read:true};
  if(action==='cancel')return {...common,order:d.offer.id};
  if(action==='pay'){
    const {id,plan,days,amount}=d.offer;
    return {...common,order:id,plan,days,amount,confirmed:true};
  }
  if(action==='checkout')return {...common,order:d.stay.id,confirmed:true};
  throw Error('未知的客栈操作。');
}
export function duration(ms){
  const h=Math.floor(ms/HOUR),m=Math.floor(ms/60000)%60,s=Math.floor(ms/1000)%60;
  if(!ms)return '0 小时';
  if(h)return h+' 小时'+(m?' '+m+' 分':'');
  if(m)return m+' 分'+(s?' '+s+' 秒':'');
  return s?s+' 秒':'不足 1 秒';
}
export function stamp(ms){
  const time=new Date(ms+8*HOUR).toISOString();
  return time.slice(5,10).replace('-',' 月 ')+' 日 '+time.slice(11,16);
}
export const advance=ms=>Math.floor(ms/YEAR)+' 岁，余 '+duration(ms%YEAR);
