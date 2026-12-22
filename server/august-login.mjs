// 7k7k 504515, July 26 – August 1, Beijing time. Count days with verified
// presence, not claims. A player may start one personal seven-day showing
// outside the event. The first successful action fixes this account's dates.
import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {onlineGiftDay,ONLINE_GIFT_RULES as rules} from './online-gift-catalog.mjs';

const {dayMs,utcOffsetMs}=rules;
const midnight=t=>Math.floor((t+utcOffsetMs)/dayMs)*dayMs-utcOffsetMs;
const fail=(code,message,status=409)=>{throw new ApiError(status,'AUGUST_LOGIN_'+code,message);};
const prizes=[
 {kind:'guard',id:'60040002',name:'小瓶药水',value:19},
 {kind:'farm',id:'speed-1h',name:'快速菠菠生长剂',value:29},
 {kind:'spirit',id:'summerNutrition',name:'小型营养药剂',value:79}
];
const reward=days=>prizes[days<3?0:days<6?1:2];
const fields=['action','requestId','confirmed','day','start','server','streak'];

export function createAugustLogin({db,transaction,now,requireProfile,getLiveActor,persist,grantGrowth,grantNutrition,
  isDeploymentDraining,view}){
 db.exec(`CREATE TABLE IF NOT EXISTS august_login_events(
   account TEXT NOT NULL,day TEXT NOT NULL,action TEXT NOT NULL CHECK(action IN ('start','claim')),
   request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
   PRIMARY KEY(account,day,action),UNIQUE(account,request_id),
   FOREIGN KEY(account,day) REFERENCES online_gift_days(account,day) ON DELETE CASCADE
 ) STRICT;`);
 const list=db.prepare('SELECT detail FROM august_login_events WHERE account=? ORDER BY day,action DESC');
 const prior=db.prepare('SELECT detail FROM august_login_events WHERE account=? AND request_id=?');
 const seen=db.prepare('SELECT 1 FROM online_gift_days WHERE account=? AND day=?');
 const insert=db.prepare('INSERT INTO august_login_events VALUES(?,?,?,?,?)');
 function board(account,time){
  const history=list.all(account).map(row=>JSON.parse(row.detail)),first=history[0];
  const today=midnight(time),day=onlineGiftDay(time);
  const july=Date.UTC(new Date(time+utcOffsetMs).getUTCFullYear(),6,26)-utcOffsetMs;
  const inJuly=today>=july&&today<july+7*dayMs;
  const start=first?.start??(inJuly?july:null);
  const end=start===null?null:start+7*dayMs;
  const mode=start===null?'ready':today>=end||today<start?'closed':first?.action==='start'?'replay':'original';
  const slot=mode==='replay'||mode==='original'?1+(today-start)/dayMs:0;
  const records=history.filter(r=>r.action==='claim');
  const present=!!seen.get(account,day);
  let streak=0;
  while(streak<slot&&seen.get(account,onlineGiftDay(today-streak*dayMs)))streak++;
  return {account,day,mode,start,end,slot,streak,present,records,claimed:records.some(r=>r.day===day),
   rewards:Array.from({length:7},(_,i)=>({...reward(i+1),quantity:1}))};
 }
 function grant(profile,prize,time){
  if(prize.kind==='guard'){
   const items=profile.inventory.items;
   if(items.length>=rules.maxItems)fail('FULL','背包已满，先整理一下再领取吧。');
   items.push([prize.name,prize.id,3]);
   return items.filter(row=>row[1]===prize.id).length;
  }
  if(prize.kind==='farm')return grantGrowth(profile.account,time);
  return grantNutrition(profile.account);
 }
 function augustLoginAction(account,body,context){
  if(!body||Array.isArray(body)||typeof body!=='object'||!['start','claim'].includes(body.action)||
     body.confirmed!==true||!Number.isSafeInteger(body.server)||body.server<1||
     typeof body.day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(body.day)||
     typeof body.requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(body.requestId)||
     !Number.isInteger(body.streak)||body.streak<0||body.streak>7||
     (body.action==='start'?body.start!==null||body.streak!==0:!Number.isSafeInteger(body.start)||!body.streak)||
     Object.keys(body).some(k=>!fields.includes(k)))fail('FORM','请重新确认八一登录日历。',400);
  return transaction(()=>{
   const p=requireProfile(account),actor=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
   if(!actor||actor.scene!==p.scene||actor.server!==p.server||body.server!==p.server)
    fail('ROOM','请等自己连上原来的站台再确认。');
   const time=now(),{action,requestId,server,day,streak}=body;
   const saved=prior.get(account,requestId);
   if(saved){
    const receipt=JSON.parse(saved.detail);
    if(receipt.action!==action||receipt.day!==day||receipt.streak!==streak||receipt.server!==server||
       action==='claim'&&receipt.start!==body.start)fail('CONFLICT','请核对原来的登录收据。');
    return {...view(p,time),receipt,replayed:true};
   }
   if(isDeploymentDraining?.())fail('PAUSE','更新中，请稍后再试。',503);
   const a=board(account,time);
   if(a.day!==day)fail('DAY','已经过零点，请刷新今日进度。');
   if(!a.present)fail('PRESENCE','尚未记录今日登录，请连上站台再试。');
   if(a.claimed)fail('TAKEN','今日八一礼包已经领过了。');
   if(a.mode==='closed'||(action==='start')!==(a.mode==='ready')||a.start!==body.start||a.streak!==streak)
    fail('STALE','活动日期或连续登录进度已变化，请刷新日历。');
   const receipt={id:randomUUID(),account,requestId,server,action,day,at:time,streak,start:a.start??midnight(time)};
   if(action==='claim'){
    const prize=a.rewards[streak-1],stock=grant(p,prize,time);
    Object.assign(receipt,{prize,stock});persist(p);
   }
   insert.run(account,day,action,requestId,JSON.stringify(receipt));
   return {...view(p,time),receipt,replayed:false};
  });
 }
 return {board,augustLoginAction};
}
