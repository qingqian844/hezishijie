// Independent timed giveaways at the central station. Their live
// dates, rewards, tickets and stored receipts never cross over.
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

const day=86400000,zone=8*3600000;
const midnight=t=>Math.floor((t+zone)/day)*day-zone;
const fields=['action','confirmed','requestId','ticket','windowStart'];


export function createStationWindow({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining},
    {event,month,date,hour=16,span=600000,taken,summary=()=>({}),grant}){
  const events=new Map([
    ['station-trial',['station_trials','STATION_TRIAL_']],
    ['station-basket',['station_baskets','STATION_BASKET_']],
    ['station-game-hat',['station_game_hats','STATION_GAME_HAT_']],
    ['station-dino',['station_dinos','STATION_DINO_']]
  ]);
  if(!events.has(event))throw Error('车站活动尚未登记');
  const [table,prefix]=events.get(event);
  const fail=(code,text,status=409)=>{throw new ApiError(status,prefix+code,text);};
  db.exec(`CREATE TABLE IF NOT EXISTS ${table}(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    entry TEXT NOT NULL,request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,entry),UNIQUE(account,request_id)
  ) STRICT;`);
  const earned=db.prepare(`SELECT detail FROM ${table} WHERE account=? AND entry='claim'`);
  const recent=db.prepare(`SELECT detail FROM ${table} WHERE account=? AND entry<>'claim' ORDER BY rowid DESC LIMIT 1`);
  const prior=db.prepare(`SELECT detail FROM ${table} WHERE account=? AND request_id=?`);
  const insert=db.prepare(`INSERT INTO ${table} VALUES(?,?,?,?)`);
  const read=row=>row?JSON.parse(row.detail):null;
  const getClaim=account=>read(earned.get(account));
  function state({account,scene,server},time,ctx){
    const claim=getClaim(account),opening=read(recent.get(account));
    const dayStart=midnight(time),d=new Date(time+zone);
    const anniversary=Date.UTC(d.getUTCFullYear(),month-1,date,hour)-zone;
    const info=summary(account,claim);
    let mode='ready',windowStart=null;
    if(claim)mode='claimed';
    else if(time>=anniversary&&time<anniversary+span){
      mode='original';windowStart=anniversary;
    }else if(opening&&time>=opening.at&&time<opening.at+span){
      mode='replay';windowStart=opening.at;
    }else if(opening&&opening.at>=dayStart)mode='closed';
    const ticket=createHash('sha256').update(JSON.stringify(
      [event,account,server,ctx.sessionId,mode,windowStart??dayStart,info.expiresAt??null]
    )).digest('hex').slice(0,32);
    return {account,scene,server,mode,windowStart,windowEnd:windowStart===null?null:windowStart+span,
      retryAt:mode==='closed'?dayStart+day:null,claim,...info,ticket};
  }
  function get(account,ctx){
    const profile=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||profile.scene!=='1'||live.scene!=='1'||live.server!==profile.server||
       profile.visitOwner||live.owner||profile.visitTeamId!=null||live.teamId!=null)
      fail('ROOM','请回到中央车站，等站台连好后再打开。');
    const serverTime=now();
    return {profile,serverTime,station:state(profile,serverTime,ctx)};
  }
  function write(account,body,ctx){
    if(!body||!['start','claim'].includes(body.action)||body.confirmed!==true||
       typeof body.requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(body.requestId)||
       typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||
       (body.action==='start'?body.windowStart!==null:!Number.isSafeInteger(body.windowStart))||
       Object.keys(body).some(k=>!fields.includes(k)))fail('FORM','请确认车站活动和领取时段。',400);
    return transaction(()=>{
      const response=get(account,ctx),{profile,serverTime,station}=response;
      const {action,requestId,ticket,windowStart}=body,old=read(prior.get(account,requestId));
      if(old){
        if(old.action!==action||old.ticket!==ticket||old.windowStart!==windowStart)
          fail('CONFLICT','请核对原来的车站活动收据。');
        return {...response,receipt:old,replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      if(station.claim)fail('TAKEN',taken);
      if(action==='start'&&station.mode!=='ready')fail('OPEN','本场已开始或已结束，请刷新查看。');
      if(action==='claim'&&station.windowStart!==windowStart)
        fail('TIME','领取时间已经变化，请刷新查看本场时间。');
      if(station.ticket!==ticket)fail('STALE','活动时间或站台已变化，请重新查看。');
      const receipt={id:randomUUID(),action,requestId,ticket,windowStart,at:serverTime};
      if(action==='claim')Object.assign(receipt,{mode:station.mode,claimedAt:serverTime},grant(response,fail));
      insert.run(account,action==='start'?'start:'+midnight(serverTime):'claim',requestId,JSON.stringify(receipt));
      return {profile,serverTime,station:state(profile,serverTime,ctx),receipt,replayed:false};
    });
  }
  return {get,write,getClaim};
}
