// 2012 fourth summer recruitment, club.hezi.com topic 396902.
// A pay day is the Shanghai date on which a shift actually qualifies.
// Replays use the stored receipt even after a new date or a new medal.
import {playAge} from './growth-store.mjs';
import {trafficStop} from '../public/legacy/canvas/duty/stops.mjs';

const wage=300;
const workDay=time=>new Date(time+28800000).toISOString().slice(0,10);
export function createTrafficPay({db,one,run,seal,fail,activeTrial,persist}){
 db.exec(`CREATE TABLE IF NOT EXISTS traffic_pay(
   account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
   day TEXT NOT NULL,
   post TEXT NOT NULL CHECK(post IN ('1','5','7','dinosaur')),
   qualified_at INTEGER NOT NULL,
   request_id TEXT,
   receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),
   CHECK((request_id IS NULL)=(receipt IS NULL)),
   PRIMARY KEY(account,day),UNIQUE(account,request_id)
 ) STRICT;`);
 function eligiblePost(p,time){
   if(!trafficStop(p.scene)||p.visitOwner||p.visitTeamId!=null)return false;
   return p.scene!=='dinosaur'||!!activeTrial(p.account,time);
 }
 function record(p,time){
   if(playAge(one,p.account).level<16)return;
   run('INSERT INTO traffic_pay(account,day,post,qualified_at) VALUES(?,?,?,?) ON CONFLICT(account,day) DO NOTHING',
     p.account,workDay(time),p.scene,time);
 }
 function summary(p,time){
   const day=workDay(time),{account,server,scene}=p,level=playAge(one,account).level;
   const row=one('SELECT post,qualified_at,receipt FROM traffic_pay WHERE account=? AND day=?',account,day);
   const status=!row?'waiting':row.receipt?'paid':'ready';
   const ticket=status==='ready'&&eligiblePost(p,time)?
     seal('traffic-wage',account,day,server,scene,row.post,row.qualified_at,p.coins,wage):null;
   return {day,amount:wage,level,status,post:row?.post??null,ticket,
     island:scene==='dinosaur'&&!!activeTrial(account,time)};
 }
 function claim(p,input,time){
   const {ticket,day,requestId}=input,{account}=p;
   const prior=one('SELECT receipt FROM traffic_pay WHERE account=? AND request_id=?',account,requestId);
   if(prior){
     const receipt=JSON.parse(prior.receipt);
     if(receipt.day!==day||ticket!==receipt.ticket||receipt.scene!==p.scene||receipt.server!==p.server)
       fail('CONFLICT','请回到原岗位核对工资收据。');
     return {receipt,replayed:true};
   }
   const offer=summary(p,time);
   if(offer.day!==day)fail('DAY','已过北京时间零点，请重新查看今日的值班记录。');
   if(offer.status==='paid')fail('PAID','今天的工资已领过。');
   if(offer.status!=='ready'||!offer.ticket||ticket!==offer.ticket)
     fail('SHIFT','请到工作地点重新核对今天的工资。');
   const before=p.coins;
   if(!Number.isSafeInteger(before)||before<0||!Number.isSafeInteger(before+wage))fail('BALANCE','请核对盒币余额。');
   const receipt={...input,changed:true,scene:p.scene,server:p.server,post:offer.post,
     at:time,coins:wage,before,after:before+wage};
   const result=run('UPDATE traffic_pay SET request_id=?,receipt=? WHERE account=? AND day=? AND receipt IS NULL',
     requestId,JSON.stringify(receipt),account,day);
   if(result.changes!==1)fail('PAID','请重新查看今天的工资收据。');
   p.coins=receipt.after;persist(p);
   return {receipt,replayed:false};
 }
 return {record,summary,claim,eligiblePost};
}
