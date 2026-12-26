import {createHash,randomUUID} from 'node:crypto';
import {createStationTrial} from './station-trial.mjs';
import {ApiError} from './auth.mjs';

// 7k7k, 2012-08-02 (506879): the three dated buttons gave 1, 2, 4
// days. This local replay starts on the first confirmed collection.
// It has no payment, automatic renewal or permanent membership flag.
const days=Object.freeze([1,2,4]),dayMs=86400000,offset=8*3600000;
const today=t=>Math.floor((t+offset)/dayMs)*dayMs-offset;
function fail(code,message,status=409){throw new ApiError(status,'DREAM_TRIAL_'+code,message);}

export function createDreamTrial({db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS dream_trials(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    slot INTEGER NOT NULL CHECK(slot BETWEEN 0 AND 2),
    request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,slot),UNIQUE(account,request_id)
  ) STRICT;`);
  const list=db.prepare('SELECT detail FROM dream_trials WHERE account=? ORDER BY slot');
  const last=db.prepare('SELECT detail FROM dream_trials WHERE account=? ORDER BY slot DESC LIMIT 1');
  const insert=db.prepare('INSERT INTO dream_trials VALUES(?,?,?,?)');
  // Only a winning flight issues a 24-hour pass. Read the saved receipt,
  // so a rollback, retry or restart cannot award an extra day. The garden
  // creates this table later during store initialization.
  let awards,awardEnd;
  function flights(account){
    awards??=db.prepare(`SELECT json_extract(detail,'$.trialAward') AS award FROM dream_flights
      WHERE actor=? AND json_type(detail,'$.trialAward')='object' ORDER BY day`);
    return awards.all(account).map(row=>JSON.parse(row.award));
  }
  function lastFlightEnd(account){
    awardEnd??=db.prepare(`SELECT json_extract(detail,'$.trialAward.expiresAt') AS expires FROM dream_flights
      WHERE actor=? AND json_type(detail,'$.trialAward')='object' ORDER BY day DESC LIMIT 1`);
    return awardEnd.get(account)?.expires??null;
  }
  // The writing contest grants its own three-day slices. They cannot
  // use a station claim, an August slot or a flight a second time.
  let writing;
  function homeworkPasses(account){
    writing??=db.prepare(`SELECT json_extract(receipt,'$.at') AS claimedAt,
      json_extract(receipt,'$.from') AS "from",json_extract(receipt,'$.expiresAt') AS expiresAt
      FROM homework_prizes WHERE account=? ORDER BY "from"`);
    return writing.all(account).map(row=>({...row}));
  }
  const {stationClaim,...station}=createStationTrial({
    db,now,transaction,requireProfile,getLiveActor,isDeploymentDraining,
    lastFlightEnd,lastHomeworkEnd:account=>homeworkPasses(account).at(-1)?.expiresAt??null,
    lastAugust:account=>{const row=last.get(account);return row?JSON.parse(row.detail):null;}
  });
  // Both posters and successful flights extend a single pass. Use the origin of each slice rather
  // than its claim time. Two clicks can have identical millisecond stamps.
  function trialPeriods(account){
    const slices=list.all(account).map(row=>JSON.parse(row.detail)),july=stationClaim(account);
    if(july)slices.push(july);
    slices.push(...flights(account),...homeworkPasses(account));
    const spans=[];
    for(const {from,expiresAt} of slices.sort((a,b)=>a.from-b.from)){
      const prev=spans.at(-1);
      if(prev&&prev.expiresAt>=from)prev.expiresAt=Math.max(prev.expiresAt,expiresAt);
      else spans.push({from,expiresAt});
    }
    return spans;
  }
  function activeTrial(account,time){
    const span=trialPeriods(account).find(r=>time>=r.from&&time<r.expiresAt);
    return span?{expiresAt:span.expiresAt,min:5,max:10}:null;
  }
  function here(account,ctx){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!=='4'||live.scene!==p.scene||live.server!==p.server||p.visitOwner||live.owner||
       p.visitTeamId!=null||live.teamId!=null)fail('ROOM','请先到巴拉布城东，等连好房间再打开海报。');
    return p;
  }
  function state(p,time,ctx){
    const {account,scene,server}=p,day=today(time);
    const claims=list.all(account).map(row=>JSON.parse(row.detail));
    const start=claims[0]?.day??null,slot=start===null?0:Math.min(3,(day-start)/dayMs);
    const july=stationClaim(account),flightPasses=flights(account);
    const flightEnd=flightPasses.at(-1)?.expiresAt,homework=homeworkPasses(account);
    const homeworkEnd=homework.at(-1)?.expiresAt;
    const expiresAt=Math.max(claims.at(-1)?.expiresAt??0,july?.expiresAt??0,flightEnd??0,homeworkEnd??0)||null;
    const ticket=createHash('sha256').update(JSON.stringify(['trial',account,server,ctx.sessionId,day,slot,july?.expiresAt,...(flightEnd?[flightEnd]:[]),...(homeworkEnd?['homework',homeworkEnd]:[])])).digest('hex').slice(0,32);
    return {account,scene,server,day,start,slot,days,expiresAt,claims,ticket,
      ...(flightEnd?{flightPasses}:{}),...(homeworkEnd?{homework}:{}),
      ...(july?{station:{claimedAt:july.claimedAt,from:july.from,expiresAt:july.expiresAt}}:{}),
      active:!!expiresAt&&time<expiresAt,
      available:slot>=0&&slot<3&&!claims.some(r=>r.slot===slot)};
  }
  function getDreamTrial(account,ctx){
    const profile=here(account,ctx),serverTime=now();
    return {profile,serverTime,trial:state(profile,serverTime,ctx)};
  }
  function dreamTrialAction(account,body,ctx){
    if(!body||body.action!=='claim'||body.confirmed!==true||
       !Number.isSafeInteger(body.day)||!Number.isSafeInteger(body.slot)||!days[body.slot]||
       typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||
       typeof body.requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(body.requestId)||
       Object.keys(body).some(k=>!['action','slot','day','ticket','confirmed','requestId'].includes(k)))
      fail('FORM','请确认海报上今天的体验天数。',400);
    return transaction(()=>{
      const {profile,serverTime,trial}=getDreamTrial(account,ctx);
      const {slot,day,requestId}=body,prior=trial.claims.find(r=>r.requestId===requestId);
      if(prior){
        if(prior.slot!==slot||prior.day!==day||prior.ticket!==body.ticket)fail('CONFLICT','这次确认已领过另一天的体验。');
        return {profile,serverTime,trial,receipt:prior,replayed:true};
      }
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      if(day!==trial.day||slot!==trial.slot)fail('DAY','已跨日，请重新打开海报。');
      if(body.ticket!==trial.ticket)fail('STALE','请用自己的账号重新查看海报。');
      if(!trial.available)fail('TAKEN','今天的体验已经领取，请查看领取记录。');
      const from=Math.max(serverTime,trial.expiresAt??0);
      const receipt={id:randomUUID(),requestId,ticket:body.ticket,action:'claim',day,slot,days:days[slot],changed:true,
        claimedAt:serverTime,from,expiresAt:from+days[slot]*dayMs};
      insert.run(account,slot,requestId,JSON.stringify(receipt));
      return {profile,serverTime,trial:state(profile,serverTime,ctx),receipt,replayed:false};
    });
  }
  return {activeTrial,trialPeriods,getDreamTrial,dreamTrialAction,...station};
}
