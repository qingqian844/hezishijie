// June 2012, 7k7k 176408 & 176415. Only the amount and weekly
// collection are documented. The free replay and Monday reset are local.
import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {envoyHats,createEnvoyHats} from './envoy-hats.mjs';
import {createEnvoyLoans} from './envoy-loans.mjs';
import {createEnvoyGrowth} from './envoy-growth.mjs';
import {createEnvoySnow} from './envoy-snow.mjs';

const weekMs=7*86400000,zone=8*3600000,amount=5000;
const monday=Date.UTC(1970,0,5)-zone;
const start=t=>monday+Math.floor((t-monday)/weekMs)*weekMs;
const fail=(code,message,status=409)=>{throw new ApiError(status,'ENVOY_'+code,message);};
const keys=['action','week','ticket','requestId','confirmed'];
// 5068 109838, August 10–29. Active personal trials stand in for opening
// or renewing the pass. Reuse the same unique cap as the crystal shop.
// 5068 117137 and the November 9 issue of 盒报. The November gift
// was collected at Central Station. Claim limits and binding are local.
// November 28, 2012, 盒报 48. The December station gift reused
// the shop's 爱神之子 hat. Keep the three months' existing identities apart.
const gifts=[
  {field:'cap',action:'warrior',hat:'10254',hatName:'超人勇士帽',table:'envoy_warrior_hats'},
  {field:'witch',action:'witch',hat:'10271',hatName:'女巫套装',table:'envoy_witch_gifts',stationGift:'十一月礼包'},
  {field:'cherub',action:'cherub',hat:'10355',hatName:'爱神之子',table:'envoy_cherub_gifts',stationGift:'十二月礼包'}
];

export function createEnvoy({db,now,transaction,requireProfile,persist,getLiveActor,activeTrial,trialPeriods,isDeploymentDraining,hasKunta,reserved,shopPurchased}){
  db.exec(`CREATE TABLE IF NOT EXISTS envoy_wages(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    week INTEGER NOT NULL,request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,week),UNIQUE(account,request_id)
  ) STRICT;
  `);
  const releases=gifts.map(spec=>{
    const {table}=spec;
    db.exec(`CREATE TABLE IF NOT EXISTS ${table}(
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
      request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail))
    ) STRICT;`);
    return {...spec,read:db.prepare(`SELECT detail FROM ${table} WHERE account=?`),
      insert:db.prepare(`INSERT INTO ${table} VALUES(?,?,?)`)};
  });
  const hats=createEnvoyHats({db,reserved,persist,shopPurchased});
  const {whistle,cloak,purple}=createEnvoyLoans({db,reserved,persist});
  const growth=createEnvoyGrowth(db,trialPeriods);
  const snow=createEnvoySnow({db,reserved,persist});
  const one=db.prepare('SELECT detail FROM envoy_wages WHERE account=? AND week=?');
  const prior=db.prepare('SELECT detail FROM envoy_wages WHERE account=? AND request_id=?');
  const save=db.prepare('INSERT INTO envoy_wages VALUES(?,?,?,?)');
  const station=p=>p.scene==='1'&&!p.visitOwner&&!p.visitTeamId;
  function capView(profile,ticket,expiresAt,spec){
    const {action,hat}=spec;
    const {account}=profile;
    const gift=spec.read.get(account),claim=gift?JSON.parse(gift.detail):null;
    const owned=profile.inventory.caps.some(row=>String(row[0])===hat);
    const listed=!!reserved?.(account,hat);
    const hatTicket=createHash('sha256').update(JSON.stringify([action,ticket,owned,listed])).digest('hex').slice(0,32);
    return {owned,listed,claim,ticket:hatTicket,available:expiresAt!==null&&!owned&&!claim&&!listed&&(!spec.stationGift||station(profile))};
  }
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
    const points=growth(account,serverTime);
    const monthly=Object.fromEntries(releases.map(spec=>[spec.field,capView(profile,ticket,expiresAt,spec)]));
    return {profile,serverTime,envoy:{account,scene,server,week,resetAt:week+weekMs,expiresAt,...monthly,
      snow:snow.view(profile,ticket,expiresAt,serverTime),
      whistle:whistle.view(profile,expiresAt),cloak:cloak.view(profile,expiresAt),
      purple:purple.view(profile,expiresAt,points.total),
      amount,wage,ticket,shop:expiresAt?envoyHats:[],growth:points,enrolled:hasKunta(account),available:expiresAt!==null&&!wage}};
  }
  function envoyAction(account,body,ctx){
    const sale=body?.action==='buyHat',gift=releases.find(spec=>spec.action===body?.action);
    const january=body?.action==='snow';
    if(!body||Array.isArray(body)||!gift&&!january&&!['wage','buyHat','whistle','cloak','purple'].includes(body.action)||
       january&&(!Number.isSafeInteger(body.season)||Object.hasOwn(body,'check')&&body.check!==true)||
       sale&&(typeof body.itemId!=='string'||!Number.isSafeInteger(body.price)||body.price<1)||body.confirmed!==true||!Number.isSafeInteger(body.week)||
       typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||
       typeof body.requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(body.requestId)||
       Object.keys(body).some(k=>!keys.includes(k)&&!(sale&&(k==='itemId'||k==='price'))&&!(january&&(k==='season'||k==='check'))))fail('FORM','请先确认领取密使礼包。',400);
    const issue=()=>{
      const response=getEnvoy(account,ctx),{profile,serverTime,envoy}=response;
      const {action,requestId,week,ticket}=body,old=prior.get(account,requestId);
      for(const spec of releases){
        const receipt=envoy[spec.field].claim;
        if(receipt?.requestId!==requestId)continue;
        if(action!==spec.action||receipt.week!==week||receipt.ticket!==ticket)
          fail('CONFLICT','请核对原来的领取记录。');
        if(spec.stationGift&&(!station(profile)||receipt.server!==profile.server))
          fail('STATION','请回到原站台的中央车站核对'+spec.stationGift+'。');
        return {...response,receipt,replayed:true};
      }
      if(old){
        const receipt=JSON.parse(old.detail);
        if(action!=='wage'||receipt.week!==week||receipt.ticket!==ticket)fail('CONFLICT','这张收据属于另一次确认。');
        return {...response,receipt,replayed:true};
      }
      const savedSale=whistle.replay(response,body)||cloak.replay(response,body)||purple.replay(response,body)||hats.replay(response,body)||snow.replay(response,body);
      if(savedSale)return savedSale;
      if(january&&body.check)fail('MISSING','暂未查到这张一月礼包收据，请稍后再核对。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后领取。',503);
      if(week!==envoy.week)fail('WEEK','已经换周，请重新查看礼包。');
      if(!envoy.expiresAt)fail('EXPIRED','请先到中央车站或巴拉布城东领取密使体验。');
      if(january)return snow.collect(response,body);
      if(action==='whistle')return whistle.borrow(response,body);
      if(action==='purple')return purple.borrow(response,body);
      if(action==='cloak')return cloak.borrow(response,body);
      if(sale)return hats.buy(response,body);
      if(gift){
        const {hat,hatName,field,stationGift}=gift,cap=envoy[field];
        if(stationGift&&!station(profile))fail('STATION','请到中央车站领取'+stationGift+'。');
        if(cap.claim||cap.owned)fail('TAKEN','已经领过或持有'+hatName+'。');
        if(cap.listed)fail('TRADE','请先收回市场上的'+hatName+'。');
        if(ticket!==cap.ticket)fail('CHANGED','场景或体验时间已变化，请重新确认。');
        if(profile.inventory.caps.length>=10000)fail('LIMIT','请先为'+hatName+'留出一个盒帽位置。');
        const receipt={id:randomUUID(),action,requestId,week,ticket,claimedAt:serverTime,itemId:hat,name:hatName,changed:true};
        if(stationGift){receipt.server=profile.server;receipt.scene=profile.scene;}
        profile.inventory.caps.push([hat,hatName,0,'Infinity','envoy-'+action+'-v1']);
        gift.insert.run(account,requestId,JSON.stringify(receipt));persist(profile);
        // Use the same server instant even if persistence crosses a millisecond or a week.
        return {profile,serverTime,envoy:{...envoy,[field]:capView(profile,envoy.ticket,envoy.expiresAt,gift)},receipt,replayed:false};
      }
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
    };
    // 核单只读，不能补领，也不占用写事务。
    if(january&&body.check)return issue();
    return transaction(()=>{
      const result=issue();
      // 同页的周薪、赠帽和领用也会更新角色版本，保留本次确认时刻，换发新车票。
      if(result.envoy&&!january&&!result.replayed){
        const {profile,serverTime,envoy}=result;
        envoy.snow=snow.view(profile,envoy.ticket,envoy.expiresAt,serverTime);
      }
      return result;
    });
  }
  // Private lookup used only by the authenticated room. Do not put the
  // pass, expiry or points on a public profile.
  function redNameUntil(account,time){return activeTrial(account,time)?.expiresAt??null;}
  return {getEnvoy,envoyAction,redNameUntil};
}
