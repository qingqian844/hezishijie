import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

import {AUGUST,CHRISTMAS,lotKey,requireAuctionStation,createAuctionPrizes} from './auction-august.mjs';

// app_801 / bid_xm and the nine "金字塔拍卖会" entries in config.xml.
// Ordinary rounds award only album entries. Each special series uses its own keys.
// A win is derived from a closed lot, never from a client-supplied clock,
// an inventory mutation, a payment or a recurring settlement job.
const batches=[
  ['10037','10029','10030'],
  ['10031','10032','10034'],
  ['10023','10038','10147']
];
const duration=120000,budget=30;
const fail=(code,message,status=409)=>{throw new ApiError(status,'AUCTION_'+code,message);};
const seal=(...fields)=>createHash('sha256').update(JSON.stringify(fields)).digest('hex').slice(0,32);
const itemsFor=(slot,event)=>event?event.items:batches[slot%batches.length];
function validate(body,event){
  const {item,step,slot,ticket,requestId}=body||{};
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==5||
    !Number.isSafeInteger(slot)||slot<0||!itemsFor(slot,event).includes(item)||
    ![1,3,5].includes(step)||typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||
    typeof requestId!=='string'||!/^[-_a-zA-Z0-9]{12,80}$/.test(requestId))
    fail('FIELDS','请从本场拍品中选择一次加价。',400);
  return {item,step,slot,ticket,requestId};
}

export function createAuctionStore({db,one,run,transaction,requireProfile,persist,reserved,getLiveActor,blocked,now,isDeploymentDraining}){
  // Each lot has one leader per station and period. Earlier slots become
  // immutable as soon as the time window closes. A removed bidder leaves
  // no personal details or reusable ownership under a recycled account.
  db.exec(`CREATE TABLE IF NOT EXISTS auction_high(
    server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 120),
    slot INTEGER NOT NULL CHECK(slot>=0),
    item TEXT NOT NULL,
    price INTEGER NOT NULL CHECK(price BETWEEN 1 AND 30),
    leader TEXT REFERENCES users(account) ON DELETE SET NULL,
    PRIMARY KEY(server,slot,item)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS auction_album ON auction_high(leader,server,slot,item);
  CREATE TABLE IF NOT EXISTS auction_slips(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL, server INTEGER NOT NULL, slot INTEGER NOT NULL,
    item TEXT NOT NULL, step INTEGER NOT NULL, ticket TEXT NOT NULL, price INTEGER NOT NULL,
    PRIMARY KEY(account,request_id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS auction_slip_age ON auction_slips(account,slot);`);
  const hats=createAuctionPrizes({db,persist,isDeploymentDraining,reserved});
  const album=db.prepare(`SELECT item,count(*) AS wins,max(slot) AS recent FROM auction_high
    WHERE leader=? AND server=? AND slot<? AND instr(item,'/')=0 GROUP BY item ORDER BY recent DESC,item`);
  const rows=db.prepare(`SELECT h.item,h.price,h.leader,json_extract(u.profile,'$.name') AS name
    FROM auction_high h LEFT JOIN users u ON u.account=h.leader
    WHERE h.server=? AND h.slot=?`);
  function current(account,ctx,event=null){
    const p=requireProfile(account),sessionId=ctx?.sessionId,live=sessionId&&getLiveActor(account,{sessionId});
    if(!live||p.scene!=='pyramid'||live.scene!==p.scene||live.server!==p.server||
      p.visitTeamId||live.teamId||p.visitOwner||live.owner)
      fail('ROOM','请先进入吐哈拉沙漠的金字塔，再打开拍卖行。');
    const time=now();
    if(!Number.isSafeInteger(time)||time<0||!Number.isSafeInteger(time+duration))fail('TIME','服务器时间未同步。');
    const slot=Math.floor(time/duration);
    if(event)requireAuctionStation(p.server,event);
    return {account,server:p.server,scene:p.scene,sessionId,time,slot,profile:p,event};
  }
  function page(context){
    const {account,server,scene,sessionId,time,slot,event}=context;
    function show(round){
      if(round<0)return [];
      const leaders=rows.all(server,round);
      return itemsFor(round,event).map(item=>{
        const row=leaders.find(x=>x.item===lotKey(item,event));
        if(!row)return {item,price:0,mine:false,name:null};
        const mine=row.leader===account;
        const name=row.leader&&(mine||!blocked(account,row.leader))?row.name:null;
        return {item,price:row.price,mine,name};
      });
    }
    const lots=show(slot);
    const free=budget-lots.reduce((n,x)=>n+(x.mine?x.price:0),0);
    const prices=lots.map(x=>[x.item,x.price,x.mine]);
    const ticket=seal(account,server,sessionId,slot,prices);
    if(event)return {account,server,scene,time,slot,ends:(slot+1)*duration,budget,free,ticket,lots,
      series:event.id,anniversary:event.start(time),previous:show(slot-1),
      prizes:event.items.map(item=>hats.prize(context,item))};
    return {account,server,scene,time,slot,ends:(slot+1)*duration,budget,free,ticket,lots,
      previous:show(slot-1),album:album.all(account,server,slot).map(r=>({...r}))};
  }
  function getAuction(account,ctx){
    return page(current(account,ctx));
  }
  function bidAuction(account,body,ctx,event=null){
    const input=validate(body,event),{slot,item,step,ticket,requestId}=input,key=lotKey(item,event);
    return transaction(()=>{
      const c=current(account,ctx,event),{server}=c;
      const old=one('SELECT * FROM auction_slips WHERE account=? AND request_id=?',account,requestId);
      if(old){
        if(old.server!==server||old.ticket!==ticket||old.item!==key||old.step!==step||old.slot!==slot)
          fail('CONFLICT','同一张举牌回执不能用于另一次加价。');
        return {...page(c),receipt:{...input,price:old.price},replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','服务器更新中，暂时停止举牌。',503);
      if(c.slot!==slot)fail('ENDED','这组拍品已经落槌，请看新场。');
      const before=page(c);
      if(ticket!==before.ticket)fail('STALE','本场出价已有变化，请重新查看。');
      if(event&&before.prizes.find(p=>p.item===item)?.state!=='open')
        fail('COLLECTED','每顶专场盒帽只能拍得一次，请先查看我的拍品。');
      const lot=before.lots.find(v=>v.item===item);
      if(lot.mine)fail('LEADING','你已领先，不需要自己加价。');
      const price=lot.price+step;
      if(price>before.free)fail('BUDGET','手头的筹码不足以举这次牌。');
      run(`INSERT INTO auction_high(server,slot,item,price,leader) VALUES(?,?,?,?,?)
        ON CONFLICT(server,slot,item) DO UPDATE SET price=excluded.price,leader=excluded.leader`,
        server,slot,key,price,account);
      // Keep recent slips through a boundary for lost replies. Old tickets
      // cannot become current again; prices only go up during a slot.
      run('DELETE FROM auction_slips WHERE account=? AND slot<?',account,slot-2);
      run(`INSERT INTO auction_slips(account,request_id,server,slot,item,step,ticket,price)
        VALUES(?,?,?,?,?,?,?,?)`,account,requestId,server,slot,key,step,ticket,price);
      return {...page(c),receipt:{...input,price},replayed:false};
    });
  }
  function claimAuctionHat(account,body,ctx,event=AUGUST){
    return transaction(()=>{
      const c=current(account,ctx,event),result=hats.claim(c,body);
      return {...page(c),...result};
    });
  }
  return {getAuction,bidAuction,claimAuctionHat,
    getAugustAuction:(account,ctx)=>page(current(account,ctx,AUGUST)),
    bidAugustAuction:(account,body,ctx)=>bidAuction(account,body,ctx,AUGUST),
    getChristmasAuction:(account,ctx)=>page(current(account,ctx,CHRISTMAS)),
    bidChristmasAuction:(account,body,ctx)=>bidAuction(account,body,ctx,CHRISTMAS),
    claimChristmasAuctionHat:(account,body,ctx)=>claimAuctionHat(account,body,ctx,CHRISTMAS)};
}
