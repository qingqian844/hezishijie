import {onlineGiftDay} from './online-gift-catalog.mjs';

// 7k7k 176419 confirms 3 per day, 2 for an active login, 1 after expiry.
// Count complete 24-hour periods for the free replay and only ONE presence
// bonus per Beijing day. Trial receipts and verified presence are the ledger.
// There is no new counter to sync, no client submission and no paid bonus.
const day=86400000,zone=8*3600000;
const midnight=t=>Math.floor((t+zone)/day)*day-zone;

export function createEnvoyGrowth(db,trialPeriods=()=>[]){
  // The presence store finishes schema setup later during startup.
  let attendance;
  return function growth(account,time){
    const spans=trialPeriods(account).filter(s=>s.from<=time);
    const today=midnight(time),recent=Array.from({length:7},(_,i)=>({
      day:today-(6-i)*day,base:0,login:0
    }));
    const result={startedAt:spans[0]?.from??null,days:0,nextAt:null,
      activeLogins:0,expiredLogins:0,total:0,recent};
    if(!spans.length)return result;

    const activated=new Set();
    for(const {from,expiresAt} of spans){
      const through=Math.min(expiresAt,time);
      const completed=at=>Math.floor(Math.max(0,Math.min(through,at)-from)/day);
      result.days+=completed(time);
      if(through<expiresAt){
        const next=from+(completed(time)+1)*day;
        if(next<=expiresAt)result.nextAt=next;
      }
      for(const row of recent)row.base+=3*(completed(row.day+day-1)-completed(row.day-1));
      // A confirmed activation requires an authenticated live room. If
      // the first connection that day preceded it, count the active rate.
      activated.add(onlineGiftDay(from));
    }

    attendance??=db.prepare(`SELECT day,first_connected_at AS first FROM online_gift_days
      WHERE account=? AND day BETWEEN ? AND ? AND first_connected_at<=?`);
    const byDate=new Map(recent.filter(r=>r.day>=-zone).map(r=>[onlineGiftDay(Math.max(0,r.day)),r]));
    for(const entry of attendance.iterate(account,onlineGiftDay(result.startedAt),onlineGiftDay(time),time)){
      const active=activated.has(entry.day)||spans.some(s=>s.from<=entry.first&&entry.first<s.expiresAt);
      if(active)result.activeLogins++;
      else result.expiredLogins++;
      const row=byDate.get(entry.day);
      if(row)row.login=active?2:1;
    }
    result.total=result.days*3+result.activeLogins*2+result.expiredLogins;
    return result;
  };
}
