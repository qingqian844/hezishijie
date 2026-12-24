import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 7k7k 592136, 594170 and 595296. Local replay uses the same two hours
// throughout the year. Five stars per twelve seconds and one point per
// click are local. Never consume the old Longhu star (12102).
const minute=60000,hour=60*minute,day=24*hour,offset=8*hour,interval=12000;
const hats=[['10369','奶泡泡盒帽'],['10370','嘎嘎的盒帽']];
const price=100,star='yellowStar';
const fail=(code,message,status=409)=>{throw new ApiError(status,'STAR_RAIN_'+code,message);};
function calendar(time){
  const d=new Date(time+offset),md=(1+d.getUTCMonth())*100+d.getUTCDate();
  const base=Math.floor((time+offset)/day)*day-offset;
  const windows=[16,19].map(h=>base+h*hour);
  const start=windows.find(t=>t<=time&&time<t+hour);
  const next=windows.find(t=>t>time)??windows[0]+day;
  return {time,season:md>=711&&md<=814,next,...(start!==undefined&&{
    start,end:start+hour,wave:Math.floor(time/interval)*interval
  })};
}
function pocket(p){
  const items=p.inventory.items,rows=items.filter(row=>row[1]===star);
  const row=rows[0];
  if(rows.length>1||row&&(!Number.isSafeInteger(row[3])||row[3]<1||row[3]>1000000))
    fail('BAG','黄星星记录需要重新核对。');
  return {items,row,balance:row?.[3]??0};
}
function change(p,n){
  const {items,row,balance}=pocket(p),next=balance+n;
  if(next<0)fail('LACK','黄星星还不够，去城东或妞妞小庄收集吧。');
  if(next>1000000||!row&&items.length>=500)fail('FULL','请整理道具栏后再收集。');
  if(!next)items.splice(items.indexOf(row),1);
  else if(row)row[3]=next;
  else items.push(['黄星星',star,3,next]);
  return next;
}
const ticket=(p,...fields)=>createHash('sha256').update(JSON.stringify([
  'yellow-star',p.account,p.server,p.scene,...fields
])).digest('hex').slice(0,32);
function check(body){
  const pick=body?.action==='pick';
  const fields=['action','requestId','server','scene','ticket',...(pick?['wave','spot']:['item','balance','confirmed'])];
  if(!body||Array.isArray(body)||!fields.every(k=>Object.hasOwn(body,k))||fields.length!==Object.keys(body).length||
     !['pick','exchange'].includes(body.action)||!Number.isSafeInteger(body.server)||body.server<1||
     !['4','5','square'].includes(body.scene)||typeof body.requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(body.requestId)||
     typeof body.ticket!=='string'||!/^[0-9a-f]{32}$/.test(body.ticket)||
     (pick?!Number.isSafeInteger(body.wave)||body.wave<0||!Number.isInteger(body.spot)||body.spot<0||body.spot>=5:
       !hats.some(h=>h[0]===body.item)||!Number.isSafeInteger(body.balance)||body.balance<0||body.confirmed!==true))
    fail('FORM','请重新核对黄星星和场次。',400);
  return fields;
}
export function createStarRain({db,transaction,requireProfile,now,getLiveActor,persist,reserved,isDeploymentDraining}){
  db.exec('CREATE TABLE IF NOT EXISTS star_rain_receipts('+
    'account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,'+
    'action TEXT NOT NULL,slot INTEGER NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),'+
    'PRIMARY KEY(account,request_id),UNIQUE(account,action,slot)) STRICT;');
  const prior=db.prepare('SELECT detail FROM star_rain_receipts WHERE account=? AND request_id=?');
  const picked=db.prepare("SELECT slot,detail FROM star_rain_receipts WHERE account=? AND action='pick' AND slot BETWEEN ? AND ? ORDER BY rowid");
  const redeemed=db.prepare("SELECT detail FROM star_rain_receipts WHERE account=? AND action='exchange' ORDER BY rowid");
  const last=db.prepare('SELECT detail FROM star_rain_receipts WHERE account=? ORDER BY rowid DESC LIMIT 1');
  const insert=db.prepare('INSERT INTO star_rain_receipts VALUES(?,?,?,?,?)');
  function player(account,ctx){
    const p=requireProfile(account),actor=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!actor||!['4','5','square'].includes(p.scene)||p.scene!==actor.scene||p.server!==actor.server||
       actor.owner||actor.teamId||p.visitOwner||p.visitTeamId)fail('ROOM','请等人物进入城东、妞妞小庄或盒子广场。');
    return p;
  }
  function view(p,time){
    const {account,server,scene}=p,{balance}=pocket(p),clock=calendar(time),mine=last.get(account);
    const orders=redeemed.all(account).map(row=>JSON.parse(row.detail));
    const offers=hats.map(([item,name])=>{
      const owned=p.inventory.caps.some(row=>String(row[0])===item),listed=reserved(account,item);
      const receipt=orders.find(r=>r.item===item);
      return {item,name,price,owned,listed,receipt,...(scene==='square'&&!owned&&!listed&&!receipt&&balance>=price&&
        {ticket:ticket(p,'exchange',item,price,balance)})};
    });
    const field={account,server,scene,revision:p.revision,balance,...clock,offers,...(mine&&{last:JSON.parse(mine.detail)})};
    if(scene!=='square'&&clock.wave!==undefined){
      const {wave}=clock;
      // Same wave on both maps and every station. Do not respawn on relog.
      const taken=picked.all(account,wave,wave+4);
      field.drops=Array.from({length:5},(_,spot)=>{
        const row=taken.find(s=>s.slot===wave+spot);
        return row?{spot,receipt:JSON.parse(row.detail)}:{spot,ticket:ticket(p,'pick',wave,spot)};
      });
      field.expires=wave+interval;
    }
    return field;
  }
  function getStarRain(account,ctx){
    return {rain:view(player(account,ctx),now())};
  }
  function starRainAction(account,body,ctx){
    const fields=check(body);
    return transaction(()=>{
      const p=player(account,ctx),time=now();
      if(body.scene!==p.scene||body.server!==p.server)fail('PLACE','请在原站台和场景重新核对。');
      const saved=prior.get(account,body.requestId);
      if(saved){
        const receipt=JSON.parse(saved.detail);
        if(fields.some(k=>body[k]!==receipt[k]))fail('REUSED','这笔记录属于另一次拾取或兑换。');
        return {rain:view(p,time),receipt,profile:p,replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','请稍后再试。',503);
      const before=view(p,time);
      let slot,delta;
      if(body.action==='pick'){
        if(p.scene==='square')fail('FIELD','请到巴拉布城东或妞妞小庄摘星星。');
        if(!before.drops||before.wave!==body.wave)fail('WAVE','这阵星星雨已过，看看下一阵吧。');
        const drop=before.drops[body.spot];
        if(drop.receipt)fail('TAKEN','这颗黄星星已经收好了。');
        if(drop.ticket!==body.ticket)fail('STAR','请重新选一颗黄星星。');
        slot=body.wave+body.spot;delta=1;
      }else{
        if(p.scene!=='square')fail('SQUARE','请到盒子广场的盒帽兑换中心。');
        const offer=before.offers.find(row=>row.item===body.item);
        if(offer.owned||offer.receipt)fail('OWNED','这顶盒帽已拥有或已经兑换过了。');
        if(offer.listed)fail('LISTED','同款盒帽还在跳蚤市场。');
        if(before.balance<price)fail('LACK','还需要收集更多黄星星。');
        if(body.balance!==before.balance||body.ticket!==offer.ticket)fail('CHANGED','库存或兑换条件有变化，请重新确认。');
        if(p.inventory.caps.length>=10000)fail('CAPS','请整理盒帽栏后再来兑换。');
        p.inventory.caps.push([offer.item,offer.name,0,'Infinity','star-rain-v1']);
        slot=Number(offer.item);delta=-price;
      }
      const receipt={...body,at:time,before:before.balance,after:change(p,delta),delta};
      insert.run(account,body.requestId,body.action,slot,JSON.stringify(receipt));
      persist(p);
      return {rain:view(p,time),profile:p,receipt,replayed:false};
    });
  }
  return {getStarRain,starRainAction};
}
