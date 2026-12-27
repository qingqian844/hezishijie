import {ApiError} from './auth.mjs';

// 5068 (109836) confirms two hats, Aug 11/12 at 14:00 and stations 1–20.
// Timing outside the announced start and the free-token economy are local.
export const AUGUST_HATS=Object.freeze(['10037','10038']);
// 7k7k 166610: Dec 24/25 at 15:00. Both lots share a room for local replay.
const names={'10037':'小龙人','10038':'面包移动城堡','10086':'急速滑板','10031':'雪糕飞行器'};
export const AUGUST=Object.freeze({id:'august',title:'八月',items:AUGUST_HATS,start:augustStart});
export const CHRISTMAS=Object.freeze({id:'christmas',title:'圣诞',items:Object.freeze(['10086','10031']),
  start(time){
    const date=new Date(time+28800000);
    return date.getUTCMonth()===11&&[24,25].includes(date.getUTCDate())&&date.getUTCHours()===15&&date.getUTCMinutes()<2;
  }});
export const lotKey=(item,event)=>event?event.id+'/'+item:item;
const fail=(code,message,status=409)=>{throw new ApiError(status,'AUCTION_'+code,message);};
export function requireAuctionStation(server,event){
  if(!Number.isInteger(server)||server<1||server>20)fail('STATION',event.title+'专场在 1 至 20 号站台举行。',403);
}
export function augustStart(time){
  const date=new Date(time+28800000);
  return date.getUTCMonth()===7&&[11,12].includes(date.getUTCDate())&&date.getUTCHours()===14&&date.getUTCMinutes()<2;
}
export function createAuctionPrizes({db,persist,isDeploymentDraining,reserved}){
  // Keep the original August CHECK and existing claims intact.
  db.exec(`CREATE TABLE IF NOT EXISTS auction_hat_claims(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    item TEXT NOT NULL CHECK(item IN ('10037','10038')),
    server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 20),slot INTEGER NOT NULL CHECK(slot>=0),
    price INTEGER NOT NULL CHECK(price BETWEEN 1 AND 30), request_id TEXT NOT NULL, claimed INTEGER NOT NULL,
    PRIMARY KEY(account,item), UNIQUE(account,request_id), UNIQUE(server,slot,item)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS auction_christmas_claims(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    item TEXT NOT NULL CHECK(item IN ('10086','10031')),
    server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 20),slot INTEGER NOT NULL CHECK(slot>=0),
    price INTEGER NOT NULL CHECK(price BETWEEN 1 AND 30), request_id TEXT NOT NULL, claimed INTEGER NOT NULL,
    PRIMARY KEY(account,item), UNIQUE(account,request_id), UNIQUE(server,slot,item)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS auction_hat_winner ON auction_high(leader,item,slot,server);`);
  const won=db.prepare(`SELECT server,slot,price FROM auction_high
    WHERE leader=? AND item=? AND slot<=? ORDER BY slot,server LIMIT 1`);
  // Each hat belongs to exactly one series. Claim IDs stay unique across both.
  const claims='(SELECT * FROM auction_hat_claims UNION ALL SELECT * FROM auction_christmas_claims)';
  const paid=db.prepare('SELECT * FROM '+claims+' WHERE account=? AND item=?');
  const repeat=db.prepare('SELECT * FROM '+claims+' WHERE account=? AND request_id=?');
  const insert={
    august:db.prepare('INSERT INTO auction_hat_claims VALUES(?,?,?,?,?,?,?)'),
    christmas:db.prepare('INSERT INTO auction_christmas_claims VALUES(?,?,?,?,?,?,?)')
  };
  function prize({profile,account,server,slot,event},item){
    const inBag=profile.inventory.caps.some(r=>String(r[0])===item);
    const row=paid.get(account,item);
    if(row)return {item,state:'claimed',server:row.server,slot:row.slot,price:row.price,inBag};
    if(inBag||reserved?.(account,item))return {item,state:'owned',inBag};
    const best=won.get(account,lotKey(item,event),slot);
    if(best&&best.server!==server)return {item,state:'other',...best};
    if(best&&best.slot<slot)return {item,state:'ready',...best};
    return {item,state:'open'};
  }
  function claim(ctx,body){
    const {profile,account,server,slot,time,event}=ctx;
    requireAuctionStation(server,event);
    const {item,price,requestId}=body||{};
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==6||
       !event.items.includes(item)||!Number.isSafeInteger(price)||price<1||price>30||
       !Number.isSafeInteger(body.slot)||body.slot<0||!Number.isSafeInteger(body.server)||
       typeof requestId!=='string'||!/^[-_a-zA-Z0-9]{12,80}$/.test(requestId)||body.confirmed!==true)
      fail('CLAIM_FIELDS','请确认领取本次拍品。',400);
    if(body.server!==server)fail('STATION','请回到原竞拍站台。');
    const old=repeat.get(account,requestId);
    if(old){
      if(old.item!==item||old.server!==server||old.slot!==body.slot||old.price!==price)
        fail('CONFLICT','这张单据与原拍品不一致。');
    }else{
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后领取。',503);
      const award=prize(ctx,item);
      if(body.slot>=slot||award.state!=='ready'||body.slot!==award.slot||price!==award.price)
        fail('NOT_WON','本场尚未落槌，或拍品已经变化，请核对我的拍品。');
      if(profile.inventory.caps.length>=10000)fail('BAG_FULL','请整理盒帽栏再领取。');
      insert[event.id].run(account,item,server,body.slot,price,requestId,time);
      profile.inventory.caps.push([item,names[item],0,'Infinity','auction-'+event.id+'-v1']);
      persist(profile);
    }
    return {profile,replayed:!!old,claim:{...body,account,name:names[item],claimed:old?.claimed??time}};
  }
  return {prize,claim};
}
