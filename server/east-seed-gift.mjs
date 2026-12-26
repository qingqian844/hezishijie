// 5068 news/115586 names the newspaper, East Town and ten online minutes.
// 110237 groups these five plants. The exact pack and one per account are
// marked local. Only the existing server-observed presence ledger gives time.
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {onlineGiftDay} from './online-gift-catalog.mjs';
import {FARM_SEEDS} from './life-catalog.mjs';

const goal=600000,zone=28800000;
const pack=['22000033','22000034','22000035','22000036','22000037'].map(id=>{
  const {name,level,jarImage}=FARM_SEEDS.find(s=>s.id===id);
  return Object.freeze({id,name,level,jarImage,quantity:1});
});
const fail=(code,msg,status=409)=>{throw new ApiError(status,'EAST_SEEDS_'+code,msg);};
export function createEastSeeds({db,now,transaction,requireProfile,getLiveActor,grantSeedPack,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS east_seed_packs(
    account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
    detail TEXT NOT NULL CHECK(json_valid(detail))
  ) STRICT;`);
  const read=db.prepare('SELECT detail FROM east_seed_packs WHERE account=?');
  const grant=db.prepare('INSERT INTO east_seed_packs VALUES(?,?)');
  const timeOn=db.prepare('SELECT online_ms FROM online_gift_days WHERE account=? AND day=?');
  function getEastSeeds(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!=='4'||live.scene!=='4'||p.server!==live.server||p.visitOwner||live.owner||p.visitTeamId!=null||live.teamId!=null)
      fail('ROOM','请先回到巴拉布城东，等场景连接后再试。');
    const serverTime=now(),day=onlineGiftDay(serverTime),row=read.get(account);
    const claimed=row?JSON.parse(row.detail):null;
    const onlineMs=timeOn.get(account,day)?.online_ms??0;
    const ticket=createHash('sha256').update(JSON.stringify(['east-seeds',day,account,p.server,ctx.sessionId])).digest('hex').slice(0,32);
    const d=new Date(serverTime+zone),annual=d.getUTCMonth()===9&&d.getUTCDate()>=11&&d.getUTCDate()<=17;
    return {profile:p,serverTime,seeds:{day,goal,onlineMs,ticket,claimed,annual,localContents:true,
      canClaim:!claimed&&onlineMs>=goal,items:pack.map(v=>({...v}))}};
  }
  function eastSeedsAction(account,body,ctx){
    if(body?.action!=='claim'||body.confirmed!==true||typeof body.day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(body.day)||
       typeof body.requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(body.requestId)||
       typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||Object.keys(body).length!==5)
      fail('FORM','请在城东确认领取萌萌种子礼包。',400);
    return transaction(()=>{
      const result=getEastSeeds(account,ctx),{seeds:s,serverTime}=result;
      const {day,ticket,requestId}=body;
      if(s.claimed){
        if(s.claimed.requestId!==requestId)fail('TAKEN','每人一份，你已经领过了。');
        if(s.claimed.day!==day||s.claimed.ticket!==ticket)fail('CONFLICT','请核对最初的种子礼包收据。');
        return {...result,receipt:s.claimed,replayed:true};
      }
      if(day!==s.day||ticket!==s.ticket)fail('STALE','日期或站台有变化，请重新打开。');
      if(!s.canClaim)fail('TIME','当天累计在线满十分钟才能领取。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再来。',503);
      grantSeedPack(account,pack,serverTime);
      const receipt={id:randomUUID(),action:'claim',day,requestId,ticket,at:serverTime,onlineMs:s.onlineMs,
        items:pack.map(({id,quantity})=>({id,quantity}))};
      grant.run(account,JSON.stringify(receipt));
      return {...result,seeds:{...s,claimed:receipt,canClaim:false},receipt,replayed:false};
    });
  }
  return {getEastSeeds,eastSeedsAction};
}
