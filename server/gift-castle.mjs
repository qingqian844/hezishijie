// 7k7k 174921, 2012-05-31. The station, seven dates, daily quotas and
// extra turn price are documented. The selectable props and manual replay
// are local. Redeem the extra turn in the same transaction as its purchase.
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {magicItem,magicCount,addMagicStack} from './magic-catalog.mjs';

const day=86400000,zone=28800000,price=8;
const midnight=t=>Math.floor((t+zone)/day)*day-zone;
const fields=['action','dayStart','ticket','item','price','confirmed','requestId'];
const gifts=['princessWand','sparkler','spotlight','bubblegum','libao','qingteng','bianbiandou'].map(magicItem);
const ids=new Map(gifts.map(item=>[item.id,item]));
const fail=(code,message,status=409)=>{throw new ApiError(status,'CASTLE_'+code,message);};
const uuid=s=>s.replace(/^([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})$/i,'$1-$2-$3-$4-$5').toLowerCase();
function validate(b){
  if(!b||!['start','claim','extra'].includes(b.action)||b.confirmed!==true||
    !Number.isSafeInteger(b.dayStart)||midnight(b.dayStart)!==b.dayStart||
    typeof b.ticket!=='string'||!/^[0-9a-f]{32}$/.test(b.ticket)||
    typeof b.requestId!=='string'||b.requestId.length>36||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(uuid(b.requestId))||
    (b.action==='start'?b.item!==null:!ids.has(b.item))||b.price!==(b.action==='extra'?price:0)||
    Object.keys(b).some(k=>!fields.includes(k)))fail('FORM','请确认今天的礼物和领取方式。',400);
}

export function createGiftCastle({db,now,transaction,requireProfile,getLiveActor,persist,activeTrial,isDeploymentDraining,readWallet,pay}){
  db.exec(`CREATE TABLE IF NOT EXISTS gift_castle_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    day INTEGER NOT NULL,action TEXT NOT NULL CHECK(action IN ('start','claim','extra')),
    slot INTEGER NOT NULL CHECK(slot>=1 AND (action='extra' OR slot<=CASE WHEN action='start' THEN 1 ELSE 2 END)),
    request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,day,action,slot),UNIQUE(account,request_id)
  ) STRICT;`);
  const insert=db.prepare('INSERT INTO gift_castle_receipts VALUES(?,?,?,?,?,?)');
  const prior=db.prepare('SELECT detail FROM gift_castle_receipts WHERE account=? AND request_id=?');
  const replay=db.prepare("SELECT day FROM gift_castle_receipts WHERE account=? AND day BETWEEN ? AND ? AND action='start' ORDER BY day DESC LIMIT 1");
  const totals=db.prepare(`SELECT day,sum(action='claim') AS free,sum(action='extra') AS paid FROM gift_castle_receipts
    WHERE account=? AND day BETWEEN ? AND ? AND action<>'start' GROUP BY day`);
  const newest=db.prepare("SELECT detail FROM gift_castle_receipts WHERE account=? AND day=? AND action<>'start' ORDER BY rowid DESC LIMIT 1");
  function view(profile,time,ctx){
    const {account,server,scene}=profile;
    const dayStart=midnight(time),year=new Date(time+zone).getUTCFullYear();
    const first=Date.UTC(year,4,31)-zone;
    const annual=dayStart>=first&&dayStart<first+7*day;
    const start=annual?first:replay.get(account,dayStart-6*day,dayStart)?.day??null;
    const mode=annual?'annual':start===null?'ready':'replay';
    const days=start===null?[]:Array.from({length:7},(_,i)=>({day:start+i*day,free:0,paid:0}));
    if(days.length){
      for(const row of totals.all(account,start,dayStart))days[(row.day-start)/day]=row;
    }
    const today=start===null?null:days[(dayStart-start)/day],free=today?.free??0,paid=today?.paid??0;
    const trialEnd=activeTrial(account,time)?.expiresAt??null,limit=trialEnd?2:1;
    const left=days.length?Math.max(0,limit-free):0;
    const row=newest.get(account,dayStart),last=row?JSON.parse(row.detail):null;
    if(last?.at>time)fail('CLOCK','今天的礼物收据晚于当前时间，请核对本机时钟后刷新。');
    const boxCrystals=readWallet(account),{balance,revision}=boxCrystals;
    const stock=gifts.map(({id,name,price})=>({id,name,price,count:magicCount(profile.inventory.items,id)}));
    const ticket=createHash('sha256').update(JSON.stringify(
      ['gift-castle',account,server,ctx.sessionId,mode,start,dayStart,free,paid,trialEnd,balance,revision,stock]
    )).digest('hex').slice(0,32);
    return {profile,boxCrystals,serverTime:time,castle:{account,scene,server,ticket,mode,start,dayStart,days,free,paid,
      limit,left,trialEnd,balance,revision,price,stock,last:last&&{item:last.item,action:last.action,at:last.at}}};
  }
  function getGiftCastle(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!=='1'||live.scene!=='1'||live.server!==p.server||
       p.visitOwner||live.owner||p.visitTeamId!=null||live.teamId!=null)
      fail('ROOM','请回到中央车站，等站台连好后再打开礼物城堡。');
    return view(p,now(),ctx);
  }
  function charge(account,c,r){
    const key=uuid(r.requestId);
    const service={id:'giftCastle:'+r.item,name:'六一礼物城堡 · 加领一次',shopChannel:'giftCastle',purchasable:true,currency:'crystals',price};
    let granted=false;
    const result=pay(account,{requestId:key,itemId:service.id,currency:'crystals',price},{
      resolveItem:id=>id===service.id?service:null,
      grantItem(profile,item,id,time){
        if(midnight(time)!==c.dayStart||(activeTrial(account,time)?.expiresAt??null)!==c.trialEnd)
          fail('STALE','领取时间或密使状态已变化，请重新选择。');
        granted=true;
      }
    });
    const {receipt:b,boxCrystals:w}=result;
    if(!granted||result.replayed||b?.kind!=='shopPurchase'||b.requestId!==key||b.itemId!==service.id||
       b.crystalsSpent!==price||b.currency!=='crystals'||b.balanceBefore!==c.balance||b.balanceAfter!==c.balance-price||
       b.walletRevision!==c.revision+1||w.revision!==b.walletRevision||w.balance!==b.balanceAfter||b.mallPointsAwarded)
      fail('PAYMENT','请重新核对盒晶账单。');
    return b;
  }
  function giftCastleAction(account,body,ctx){
    validate(body);
    return transaction(()=>{
      const state=getGiftCastle(account,ctx),{profile,castle:c,serverTime:at}=state;
      const {action,item,ticket,dayStart,requestId}=body;
      const previous=prior.get(account,uuid(requestId));
      if(previous){
        const receipt=JSON.parse(previous.detail);
        if(fields.some(k=>body[k]!==receipt[k]))fail('CONFLICT','请使用原来的礼物收据。');
        return {...state,receipt,replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
      if(c.dayStart!==dayStart||c.ticket!==ticket)fail('STALE','日期、站台、背包或可用次数已变化，请重新查看。');
      if((action==='start')!==(c.mode==='ready'))fail('TIME','请先查看礼物城堡的开放日期。');
      const r={...body,id:randomUUID(),at,mode:c.mode,slot:1,changed:action!=='start'};
      if(action!=='start'){
        const extra=action==='extra';
        if(extra&&c.left)fail('FREE','今天还有免费机会，先免费领取吧。');
        if(!extra&&!c.left)fail('USED','今天的免费机会已用完，明天再来吧。');
        r.slot=1+(extra?c.paid:c.free);
        const rows=profile.inventory.items;
        r.before=magicCount(rows,item);
        addMagicStack(rows,ids.get(item),1,()=>fail('FULL','背包已满，请先整理道具。'));
        r.after=magicCount(rows,item);
        if(extra)r.payment=charge(account,c,r);
        persist(profile);
      }
      insert.run(account,dayStart,action,r.slot,uuid(requestId),JSON.stringify(r));
      return {...view(profile,at,ctx),receipt:r,replayed:false};
    });
  }
  return {getGiftCastle,giftCastleAction};
}
