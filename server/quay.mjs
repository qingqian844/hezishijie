import {isKnightLease} from './knight-store.mjs';
import {ApiError} from './auth.mjs';

// 第三集 07:47、14:15–14:20。有效期按实际租用时刻起算，不动旧版永久装备。
const gear={
  swim:{name:'救生圈',sourceId:'10040'},
  shark:{name:'鲨鱼帽',sourceId:'10033'}
};
const marker='quay-rental-v1';
// Common expiry path for time-limited equipment. The marker and id must agree;
// never expire a permanent outfit just because it has a numeric field.
export const isRental=row=>isKnightLease(row)||(Array.isArray(row)&&(
  row[4]===marker&&Object.hasOwn(gear,row[0])||
  row[4]==='memory-loan-v1'&&row[0]==='10122'||
  row[4]==='phantom-book-v1'&&row[0]==='10181'||
  row[4]==='envoy-purple-v1'&&row[0]==='10273'||
  row[4]==='envoy-whistle-v1'&&row[0]==='10190'||
  row[4]==='envoy-cloak-v1'&&row[0]==='10080'||
  row[4]==='traffic-term-v1'&&row[0]==='10035'||
  row[4]==='garage-hero-v1'&&['10260','10261'].includes(row[0])||
  row[4]==='whisper-rental-v1'&&['10193','10194'].includes(row[0])
));
export function dropExpiredRentals(p,time){
  const caps=p.inventory.caps;
  if(!caps?.some(row=>isRental(row)&&!(row[3]>time)))return false;
  const expired=caps.filter(row=>isRental(row)&&!(row[3]>time));
  p.inventory.caps=caps.filter(row=>!expired.includes(row));
  if(expired.some(row=>row[0]===p.outfit?.hat)&&!p.inventory.caps.some(row=>row[0]===p.outfit.hat)){
    p.outfit={...p.outfit,hat:'default'};
    if(Object.hasOwn(p,'hat'))p.hat='default';
  }
  return true;
}
export function wearingRing(p){
  const id=String(p?.outfit?.hat||'');
  return (id==='swim'||id==='10040')&&!!p.inventory?.caps?.some(row=>String(row[0])===id);
}

export function createQuayStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,reserved}){
  db.exec(`CREATE TABLE IF NOT EXISTS quay_rentals(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL, item TEXT NOT NULL CHECK(item IN ('swim','shark')),
    days INTEGER NOT NULL CHECK(days BETWEEN 1 AND 7),
    started INTEGER NOT NULL, expires INTEGER NOT NULL,
    PRIMARY KEY(account,request_id)
  ) STRICT`);
  function rentQuayGear(account,{item,days,requestId},{sessionId}={}){
    if(typeof item!=='string'||!Object.hasOwn(gear,item)||!Number.isInteger(days)||days<1||days>7||
      typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)){
      throw new ApiError(400,'QUAY_ORDER','请选择码头装备和 1 到 7 天的租期。');
    }
    return transaction(()=>{
      const p=requireProfile(account),time=now(),price=50*days;
      const prior=one('SELECT * FROM quay_rentals WHERE account=? AND request_id=?',account,requestId);
      if(prior){
        if(prior.item!==item||prior.days!==days)throw new ApiError(409,'QUAY_CONFLICT','请重新确认租借内容。');
        return {profile:p,rental:{item,days,price,expiresAt:prior.expires},replayed:true};
      }
      const live=sessionId&&getLiveActor(account,{sessionId});
      if(p.scene!=='matou'||live?.scene!=='matou'||live.server!==p.server)throw new ApiError(409,'QUAY_LOCATION','请在码头连接成功后再租借。');
      const {name,sourceId}=gear[item],ids=[item,sourceId];
      if(ids.some(id=>reserved(account,id)))throw new ApiError(409,'FLEA_ITEM_RESERVED','这件装备还在跳蚤市场寄售。');
      if(p.inventory.caps.some(row=>ids.includes(String(row[0]))))throw new ApiError(409,'QUAY_OWNED','背包里已有'+name+'，直接戴上就好。');
      if(p.coins<price)throw new ApiError(409,'INSUFFICIENT_FUNDS','盒币不足，请缩短租期或先去取款。');
      const expiresAt=time+days*86400000;
      run('INSERT INTO quay_rentals VALUES(?,?,?,?,?,?)',account,requestId,item,days,time,expiresAt);
      p.coins-=price;
      p.inventory.caps.push([item,name,0,expiresAt,marker]);
      p.outfit={hat:item};persist(p);
      return {profile:p,rental:{item,days,price,expiresAt},replayed:false};
    });
  }
  return {rentQuayGear};
}
