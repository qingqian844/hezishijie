import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {growthTime} from './growth-store.mjs';
import {DAY,QUOTE_MS,earned,isId,price} from '../public/legacy/canvas/diving-inn/rates.mjs';

const fail=(code,message,status=409)=>{throw new ApiError(status,'DIVING_INN_'+code,message);};
const form=()=>fail('FORM','请按潜水客栈的选项操作。',400);
const ensure=r=>{if(r.changes!==1)fail('SAVE','住宿单未能确认，请核对原单。',503);};
const base=['action','owner','scene','server','requestId'];
const actions=new Map([
  ['offer',['plan','days','read']],['cancel',['order']],
  ['pay',['order','plan','days','amount','confirmed']],['checkout',['order','confirmed']]
]);
function validate(body){
  if(!body||typeof body!=='object'||Array.isArray(body)||!actions.has(body.action))form();
  const fields=base.concat(actions.get(body.action));
  if(Object.keys(body).length!==fields.length||fields.some(k=>!Object.hasOwn(body,k))||
     typeof body.owner!=='string'||typeof body.scene!=='string'||!body.scene||
     !Number.isSafeInteger(body.server)||body.server<=0||!isId(body.requestId)||
     'plan'in body&&price(body.plan,body.days)===null||'order'in body&&!isId(body.order)||
     'read'in body&&body.read!==true||'confirmed'in body&&body.confirmed!==true||
     'amount'in body&&body.amount!==price(body.plan,body.days))form();
  return JSON.stringify(fields.map(k=>body[k]));
}
function hasHat(p,t){
  const hat=String(p.outfit?.hat);
  return (hat==='shark'||hat==='10033')&&p.inventory.caps.some(c=>Array.isArray(c)&&String(c[0])===hat&&
    (c[4]!=='quay-rental-v1'||Number.isSafeInteger(c[3])&&c[3]>t));
}
function quoteView(row,t){
  if(!row||row.created_at>t||row.expires_at<=t)return null;
  return {id:row.id,station:row.station,plan:row.plan,days:row.days,amount:row.amount,
    at:row.created_at,expiresAt:row.expires_at};
}
function stayView(row,t){
  if(!row)return null;
  return {id:row.id,station:row.station,plan:row.plan,days:row.days,amount:row.amount,
    from:row.paid_at,until:row.ends_at,closedAt:row.closed_at,offlineMs:row.offline_ms,
    creditMs:earned(row.plan,row.offline_ms),expired:(row.closed_at??t)>=row.ends_at};
}

export function createDivingInn({db,one,transaction,now,requireProfile,persist,getLiveActor,isDeploymentDraining,observe}){
  db.exec(`CREATE TABLE IF NOT EXISTS diving_inn_offers(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    id TEXT NOT NULL UNIQUE,station INTEGER NOT NULL,plan TEXT NOT NULL CHECK(plan IN('A','B','C')),
    days INTEGER NOT NULL CHECK(days IN(1,3,7)),amount INTEGER NOT NULL CHECK(amount>0),
    created_at INTEGER NOT NULL CHECK(created_at>=0),expires_at INTEGER NOT NULL CHECK(expires_at>created_at)) STRICT;
    CREATE TABLE IF NOT EXISTS diving_inn_stays(
    id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    station INTEGER NOT NULL,plan TEXT NOT NULL CHECK(plan IN('A','B','C')),
    days INTEGER NOT NULL CHECK(days IN(1,3,7)),amount INTEGER NOT NULL CHECK(amount>0),
    paid_at INTEGER NOT NULL CHECK(paid_at>=0),ends_at INTEGER NOT NULL CHECK(ends_at=paid_at+days*86400000),
    offline_at INTEGER CHECK(offline_at IS NULL OR offline_at>=paid_at AND offline_at<ends_at),
    offline_ms INTEGER NOT NULL DEFAULT 0 CHECK(offline_ms BETWEEN 0 AND days*86400000),
    seen_at INTEGER NOT NULL CHECK(seen_at>=paid_at),
    closed_at INTEGER CHECK(closed_at IS NULL OR closed_at>=paid_at AND offline_at IS NULL)) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS diving_inn_one_active ON diving_inn_stays(account) WHERE closed_at IS NULL;
    CREATE INDEX IF NOT EXISTS diving_inn_previous ON diving_inn_stays(account,closed_at DESC);
    CREATE TABLE IF NOT EXISTS diving_inn_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,
    signature TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id)) STRICT;`);
  const sql=s=>db.prepare(s);
  const offer=sql('SELECT * FROM diving_inn_offers WHERE account=?');
  const active=sql('SELECT * FROM diving_inn_stays WHERE account=? AND closed_at IS NULL');
  const last=sql('SELECT * FROM diving_inn_stays WHERE account=? AND closed_at IS NOT NULL ORDER BY closed_at DESC,rowid DESC LIMIT 1');
  const lease=sql('SELECT online,last_observed_at FROM online_gift_leases WHERE account=?');
  const old=sql('SELECT signature,receipt FROM diving_inn_receipts WHERE account=? AND request_id=?');
  const record=sql('INSERT INTO diving_inn_receipts VALUES(?,?,?,?)');
  const prepare=sql(`INSERT INTO diving_inn_offers VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET
    id=excluded.id,station=excluded.station,plan=excluded.plan,days=excluded.days,amount=excluded.amount,
    created_at=excluded.created_at,expires_at=excluded.expires_at`);
  const clear=sql('DELETE FROM diving_inn_offers WHERE account=? AND id=?');
  const checkIn=sql(`INSERT INTO diving_inn_stays(id,account,station,plan,days,amount,paid_at,ends_at,seen_at)
    VALUES(?,?,?,?,?,?,?,?,?)`);
  const finish=sql('UPDATE diving_inn_stays SET closed_at=? WHERE id=? AND closed_at IS NULL AND offline_at IS NULL');
  const credit=sql('INSERT INTO diving_inn_credits(stay,account,credit_ms,settled_at) VALUES(?,?,?,?)');
  const clock=sql(`UPDATE diving_inn_stays SET offline_ms=offline_ms+?,offline_at=?,seen_at=max(seen_at,?)
    WHERE id=? AND closed_at IS NULL`);
  const cabin=sql("SELECT json_extract(profile,'$.scene') AS scene FROM users WHERE account=?");

  // The ordinary online clock runs first and is authoritative. Never modify
  // its counters, heartbeats, maximum gap, boot epoch or close semantics.
  // Only an explicit 1 -> 0 edge in the cabin starts a sleeping interval.
  // In particular, a long gap between two live pulses is not an offline stay.
  function recordOnlinePresence(account,online=true,edge){
    const stay=db.isOpen&&typeof account==='string'&&active.get(account);
    const previous=stay&&lease.get(account);
    const result=observe(account,online);
    if(!stay)return result;
    const next=lease.get(account),time=next?.last_observed_at;
    if(result.clockIgnored||!next||time<stay.seen_at){
      if(stay.offline_at!==null)clock.run(0,null,stay.seen_at,stay.id);
      return result;
    }
    if(online){
      if(stay.offline_at!==null){
        const start=stay.offline_at,end=Math.min(time,stay.ends_at);
        // Conservative after a missed/failed transition. A verified offline
        // lease must still have preceded this first successful live pulse.
        const delta=previous?.online===0&&previous.last_observed_at>=start&&next.online===1?Math.max(0,end-start):0;
        ensure(clock.run(delta,null,time,stay.id));
      }
    }else if(previous?.online===1&&next.online===0){
      // Replacing an existing socket is one continuous visit, never a nap.
      const start=!edge?.replaced&&time<stay.ends_at&&cabin.get(account)?.scene==='divingroom'?time:null;
      ensure(clock.run(0,start,time,stay.id));
    }
    return result;
  }

  function current(account,ctx){
    const p=requireProfile(account),actor=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!actor||actor.scene!==p.scene||actor.server!==p.server||actor.account!=null&&actor.account!==account||
       actor.sessionId!=null&&actor.sessionId!==ctx.sessionId||
       ctx.scene!=null&&ctx.scene!==p.scene||ctx.server!=null&&ctx.server!==p.server)
      fail('HERE','请等本人在当前场景连好再查看住宿单。');
    return p;
  }
  function view(p,t){
    const {account,scene,server,coins}=p,age=growthTime(one,account);
    return {profile:p,serverTime:t,inn:{version:1,account,scene,server,coins,hat:hasHat(p,t),
      age:{...age,inn:age.inn||0},offer:quoteView(offer.get(account),t),
      stay:stayView(active.get(account),t),last:stayView(last.get(account),t)}};
  }
  function work(p,b,t){
    const {account,server,scene}=p,st=active.get(account);
    const receipt={...b,at:t};
    if(b.action==='checkout'){
      if(!st||st.id!==b.order)fail('ORDER','当前没有这笔住宿，请重看订单。');
      if(st.offline_at!==null||t<st.seen_at)fail('CHECK','请等离线记录核对完再退房。');
      const bonus=earned(st.plan,st.offline_ms);
      ensure(finish.run(t,st.id));
      ensure(credit.run(st.id,account,bonus,t));
      return {...receipt,offlineMs:st.offline_ms,creditMs:bonus,early:t<st.ends_at};
    }
    if(st)fail('STAY','已有住店记录，请先查看或退房。');
    if(b.action==='cancel'){
      if(offer.get(account)?.id!==b.order)fail('ORDER','待核价订单已变动。');
      ensure(clear.run(account,b.order));return receipt;
    }
    if(isDeploymentDraining?.())fail('PAUSE','正在更新，稍后请核对原单。',503);
    const where=b.action==='offer'?'inn':'divingroom';
    if(scene!==where||p.visitOwner||p.visitTeamId)fail('PLACE',where==='inn'?'请在大海马旁的柜台选套餐。':'请进本人的客房核对房费。');
    if(!hasHat(p,t))fail('HAT','要戴着有效的鲨鱼帽才能新办住宿，退房不受影响。');
    const amount=price(b.plan,b.days);
    if(b.action==='offer'){
      const id=randomUUID();
      ensure(prepare.run(account,id,server,b.plan,b.days,amount,t,t+QUOTE_MS));
      return {...receipt,order:id,amount,expiresAt:t+QUOTE_MS};
    }
    const q=quoteView(offer.get(account),t);
    if(!q||q.id!==b.order||q.station!==server||q.plan!==b.plan||q.days!==b.days||q.amount!==amount)
      fail('QUOTE','核价已变动、过期或换站，请回柜台重新选择。');
    const online=lease.get(account);
    if(!online?.online||online.last_observed_at>t)fail('CLOCK','请等客房连好再确认付款。');
    if(!Number.isSafeInteger(p.coins)||p.coins<amount)fail('FUNDS','随身盒币不足，请先回柜台选别的套餐。');
    const until=t+b.days*DAY;
    ensure(clear.run(account,q.id));
    ensure(checkIn.run(q.id,account,server,b.plan,b.days,amount,t,until,t));
    const before=p.coins;p.coins-=amount;persist(p);
    return {...receipt,before,after:p.coins,until};
  }
  function divingInnAction(account,body,ctx){
    const signature=validate(body);
    return transaction(()=>{
      const p=current(account,ctx),t=now();
      if(account!==body.owner)fail('OWNER','当前角色已变，请重新查看本人的订单。');
      const prior=old.get(account,body.requestId);
      if(prior){
        if(prior.signature!==signature)fail('REUSE','这张原单内容不同，请重新核对。');
        return {...view(p,t),receipt:JSON.parse(prior.receipt),replayed:true};
      }
      if(p.scene!==body.scene||p.server!==body.server)fail('PLACE','场景或站台已变，请重新确认。');
      const receipt=work(p,body,t);
      ensure(record.run(account,body.requestId,signature,JSON.stringify(receipt)));
      return {...view(p,t),receipt,replayed:false};
    });
  }
  function getDivingInn(account,ctx){return view(current(account,ctx),now());}
  return {getDivingInn,divingInnAction,recordOnlinePresence};
}
