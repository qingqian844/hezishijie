// June 2012, 7k7k 176408 & 176415. Only the amount and weekly
// collection are documented. The free replay and Monday reset are local.
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';

const weekMs=7*86400000,zone=8*3600000,amount=5000;
const monday=Date.UTC(1970,0,5)-zone;
const start=t=>monday+Math.floor((t-monday)/weekMs)*weekMs;
const fail=(code,message,status=409)=>{throw new ApiError(status,'ENVOY_'+code,message);};
const keys=['action','week','ticket','requestId','confirmed'];

export function createEnvoy({db,now,transaction,requireProfile,persist,getLiveActor,activeTrial,isDeploymentDraining,hasKunta}){
  db.exec(`CREATE TABLE IF NOT EXISTS envoy_wages(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    week INTEGER NOT NULL,request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,week),UNIQUE(account,request_id)
  ) STRICT;`);
  const one=db.prepare('SELECT detail FROM envoy_wages WHERE account=? AND week=?');
  const prior=db.prepare('SELECT detail FROM envoy_wages WHERE account=? AND request_id=?');
  const save=db.prepare('INSERT INTO envoy_wages VALUES(?,?,?,?)');
  function getEnvoy(account,ctx){
    const profile=requireProfile(account),session=ctx?.sessionId,live=session&&getLiveActor(account,{sessionId:session});
    const {scene,server}=profile,owner=profile.visitOwner||'',team=profile.visitTeamId??null;
    if(!live||live.scene!==scene||live.server!==server||(live.owner||'')!==owner||(live.teamId??null)!==team)
      fail('ROOM','请等场景连接好再打开密使超能力。');
    const serverTime=now(),week=start(serverTime);
    const expiresAt=activeTrial(account,serverTime)?.expiresAt??null;
    const saved=one.get(account,week),wage=saved?JSON.parse(saved.detail):null;
    const ticket=createHash('sha256').update(JSON.stringify(
      ['weekly',account,session,scene,server,owner,team,week,expiresAt]
    )).digest('hex').slice(0,32);
    return {profile,serverTime,envoy:{account,scene,server,week,resetAt:week+weekMs,expiresAt,
      amount,wage,ticket,enrolled:hasKunta(account),available:expiresAt!==null&&!wage}};
  }
  function envoyAction(account,body,ctx){
    if(!body||body.action!=='wage'||body.confirmed!==true||!Number.isSafeInteger(body.week)||
       typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||
       typeof body.requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(body.requestId)||
       Object.keys(body).some(k=>!keys.includes(k)))fail('FORM','请先确认领取本周密使周薪。',400);
    return transaction(()=>{
      const response=getEnvoy(account,ctx),{profile,serverTime,envoy}=response;
      const {requestId,week,ticket}=body,old=prior.get(account,requestId);
      if(old){
        const receipt=JSON.parse(old.detail);
        if(receipt.week!==week||receipt.ticket!==ticket)fail('CONFLICT','这张收据属于另一次确认。');
        return {...response,receipt,replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后领取。',503);
      if(week!==envoy.week)fail('WEEK','已经换周，请重新查看周薪。');
      if(!envoy.expiresAt)fail('EXPIRED','请先到中央车站或巴拉布城东领取密使体验。');
      if(ticket!==envoy.ticket)fail('CHANGED','场景或体验时间已变化，请重新确认。');
      if(!envoy.available)fail('TAKEN','这周的周薪已经领过了。');
      const before=profile.coins;
      if(!Number.isSafeInteger(before)||before<0||before>1_000_000_000-amount)
        fail('LIMIT','盒币余额将超出上限，请先整理背包。');
      profile.coins+=amount;
      const receipt={id:randomUUID(),action:'wage',requestId,week,ticket,amount,before,after:profile.coins,claimedAt:serverTime};
      save.run(account,week,requestId,JSON.stringify(receipt));
      persist(profile);
      return {profile,serverTime,envoy:{...envoy,available:false,wage:receipt},receipt,replayed:false};
    });
  }
  return {getEnvoy,envoyAction};
}
