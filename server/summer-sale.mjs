import {ApiError} from './auth.mjs';
import {CATALOG} from './catalog.mjs';

// 2012-08-02 (7k7k 506880) and the official thread list give Aug 6–8,
// 16:00, five rounds and one coin. The lots, one-minute turns, stock
// per station and recurring rehearsals outside that window are local.
const minute=60000,price=1;
const lots=['ice','10160','10161','10162','10163'].map(item=>{
  const {name,aliases=[]}=CATALOG.find(row=>row.id===item);
  return {item,name,ids:[item,...aliases]};
});
const fail=(code,message,status=409)=>{throw new ApiError(status,'SUMMER_SALE_'+code,message);};
const has=(p,lot)=>p.inventory.caps.some(row=>lot.ids.includes(String(row[0])));
function timing(time){
  const date=new Date(time+8*3600000),span=lots.length*minute;
  const start=Math.floor(time/span)*span,index=Math.floor((time-start)/minute);
  const festival=date.getUTCMonth()===7&&date.getUTCDate()>=6&&date.getUTCDate()<=8&&
    date.getUTCHours()===16&&date.getUTCMinutes()<5;
  return {time,start,index,ends:start+(index+1)*minute,festival};
}

export function createSummerSale({db,transaction,requireProfile,now,getLiveActor,isDeploymentDraining,persist,reserved}){
  db.exec(`CREATE TABLE IF NOT EXISTS summer_sale_orders(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    item TEXT NOT NULL,server INTEGER NOT NULL,slot INTEGER NOT NULL,
    request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,item),UNIQUE(account,request_id),UNIQUE(server,slot)
  ) STRICT;`);
  const orders=db.prepare('SELECT detail FROM summer_sale_orders WHERE account=? ORDER BY slot DESC');
  const sold=db.prepare('SELECT slot FROM summer_sale_orders WHERE server=? AND slot>=? AND slot<?');
  const insert=db.prepare('INSERT INTO summer_sale_orders VALUES(?,?,?,?,?,?)');
  function actor(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!=='mall'||live.scene!==p.scene||live.server!==p.server||
       p.visitOwner||live.owner||p.visitTeamId||live.teamId)
      fail('ROOM','请回到盒子商城找淘店长。');
    return p;
  }
  function board(p,time){
    const {account,server,coins}=p,clock=timing(time),{start}=clock;
    const mine=orders.all(account).map(row=>JSON.parse(row.detail));
    const taken=new Set(sold.all(server,start,start+minute*lots.length).map(row=>row.slot));
    const items=lots.map((lot,i)=>{
      const slot=start+minute*i,{item,name}=lot;
      return {slot,item,name,owned:has(p,lot),bought:mine.some(r=>r.item===item),
        listed:reserved(account,item),sold:taken.has(slot)};
    });
    return {account,server,coins,...clock,price,items,mine};
  }
  function getSummerSale(account,ctx){return board(actor(account,ctx),now());}
  function buySummerSale(account,body,ctx){
    const {server,item,slot,confirmed,requestId}=body||{};
    if(!body||Array.isArray(body)||Object.keys(body).length!==5||!Number.isSafeInteger(server)||
       !lots.some(lot=>lot.item===item)||!Number.isSafeInteger(slot)||confirmed!==true||
       typeof requestId!=='string'||!/^[A-Za-z0-9_-]{12,80}$/.test(requestId))
      fail('FORM','请核对当前场次和一盒币价格后确认。',400);
    return transaction(()=>{
      const p=actor(account,ctx),time=now();
      if(server!==p.server)fail('STATION','请回原站台核对。');
      const sale=board(p,time),old=sale.mine.find(r=>r.requestId===requestId);
      if(old){
        if(old.server!==server||old.slot!==slot||old.item!==item)
          fail('REUSED','订单已用于其他场次。');
        return {profile:p,sale,receipt:old,replayed:true};
      }
      const turn=sale.items[sale.index];
      if(turn.slot!==slot||turn.item!==item)fail('TURN','场次已变，请重新选购。');
      if(turn.bought||turn.owned)fail('OWNED','这顶帽子已买过或已在背包里。');
      if(turn.listed)fail('TRADE','同款盒帽还在跳蚤市场。');
      if(turn.sold)fail('SOLD','本场宝贝已被抢走，看看下一场吧！');
      if(p.coins<price)fail('COINS','还需要一枚盒币。');
      if(p.inventory.caps.length>=10000)fail('FULL','请先整理一下背包。');
      if(isDeploymentDraining?.())fail('PAUSE','请稍后再试。',503);
      p.coins-=price;
      p.inventory.caps.push([item,turn.name,0,'Infinity','summer-sale-v1']);
      const receipt={requestId,server,slot,item,price,at:time,balance:p.coins,festival:sale.festival};
      persist(p);
      insert.run(account,item,server,slot,requestId,JSON.stringify(receipt));
      return {profile:p,sale:board(p,time),receipt,replayed:false};
    });
  }
  return {getSummerSale,buySummerSale};
}
