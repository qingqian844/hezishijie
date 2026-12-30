import {randomInt,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {MODEL_MATERIALS} from './home-model-catalog.mjs';

// 2012-08-02: 梦想之翼 60020 and the three workshop materials. The
// percentage, one attempt per Beijing day and no charge on a miss are local.
export const FLIGHT=Object.freeze({
  id:'craftsman',name:'家具打造师',currency:'60020',cost:300,chance:90,
  materials:Object.freeze(['31000001','31000003','31000004'].map(id=>{
    const {name,image}=MODEL_MATERIALS.find(m=>m.id===id);
    return Object.freeze({id,name,image,quantity:10});
  }))
});
// 5068 110786 gives a twofold chance for 密使. Apply it to the
// local base chance, with a 100% ceiling. Never double the material pack.
// 7k7k 595311 names the envoy dream. Reuse the local flight economy and
// the shortest city pass. No billing, automatic renewal or second daily roll.
export const ENVOY_FLIGHT=Object.freeze({id:'envoy',name:'密使超能力',currency:FLIGHT.currency,
  cost:FLIGHT.cost,chance:FLIGHT.chance,days:1,reconstructed:true});
// 7k7k 594187 names this dream. Three coins (one ordinary spin)
// and sharing the existing daily attempt are local replay choices.
export const CAPSULE_FLIGHT=Object.freeze({id:'capsule',name:'隐卫扭蛋币',currency:FLIGHT.currency,
  cost:FLIGHT.cost,chance:FLIGHT.chance,quantity:3,reconstructed:true});
const odds=trial=>trial?Math.min(100,FLIGHT.chance*2):FLIGHT.chance;
const dayMs=86400000,offset=8*3600000;
const today=t=>Math.floor((t+offset)/dayMs)*dayMs-offset;
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};

export function createDreamFlight({db,getLiveActor,grantDreamMaterials,drawDreamFlight=()=>randomInt(100)}){
  if(!grantDreamMaterials)return null;
  db.exec(`CREATE TABLE IF NOT EXISTS dream_flights(
    receipt TEXT PRIMARY KEY REFERENCES dream_receipts(id) ON DELETE CASCADE,
    actor TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    day INTEGER NOT NULL,request_id TEXT NOT NULL,detail TEXT NOT NULL CHECK(json_valid(detail)),
    UNIQUE(actor,day),UNIQUE(actor,request_id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS dream_flight_awards ON dream_flights(actor,day)
    WHERE json_type(detail,'$.trialAward')='object';
  CREATE INDEX IF NOT EXISTS dream_flight_capsules ON dream_flights(actor)
    WHERE json_type(detail,'$.capsuleCoins')='integer';`);
  // Lifetime gross income. The capsule book already accounts for spend.
  // Sum actual saved payouts, never multiply a receipt by today's offer.
  const coins=db.prepare(`SELECT coalesce(sum(json_extract(detail,'$.capsuleCoins')),0) AS n
    FROM dream_flights WHERE actor=? AND json_type(detail,'$.capsuleCoins')='integer'
      AND json_extract(detail,'$.id')='capsule' AND json_type(detail,'$.won')='true'
      AND json_extract(detail,'$.receiptId')=receipt AND json_extract(detail,'$.capsuleCoins')>0`);
  const latest=db.prepare('SELECT detail FROM dream_flights WHERE actor=? ORDER BY day DESC LIMIT 1');
  const existing=db.prepare('SELECT detail FROM dream_flights WHERE actor=? AND request_id=?');
  const log=db.prepare("INSERT INTO dream_receipts VALUES(?,?,?,'flight',?,NULL,?)");
  const save=db.prepare('INSERT INTO dream_flights VALUES(?,?,?,?,?)');
  function state(account,time,trial){
    const day=today(time),row=latest.get(account);
    return {day,nextDay:day+dayMs,chance:odds(trial),...(row&&{last:JSON.parse(row.detail)})};
  }
  // Called only inside the dream transaction. A retry looks up the receipt
  // before checking today's balance, capacity or the daily allowance.
  function take(profile,data,body,context,time,trial){
    const {account}=profile;
    const envoy=body.id===ENVOY_FLIGHT.id,capsule=body.id===CAPSULE_FLIGHT.id;
    if((!envoy&&!capsule&&body.id!==FLIGHT.id)||body.confirmed!==true||body.cost!==FLIGHT.cost||
        envoy&&body.previousEnd!==null&&(!Number.isSafeInteger(body.previousEnd)||body.previousEnd<0)||
        ![odds(false),odds(true)].includes(body.chance)||!Number.isSafeInteger(body.day))
      fail(409,'DREAM_FLIGHT_QUOTE','放飞条件有变化，请重新核对。');
    if(typeof body.requestId!=='string'||!/^[a-zA-Z0-9_-]{8,80}$/.test(body.requestId))
      fail(400,'INVALID_REQUEST_ID','请重新确认放飞梦想。');
    const actor=context?.sessionId&&getLiveActor?.(account,{sessionId:context.sessionId});
    if(!actor||!['home','homeEarly'].includes(profile.scene)||actor.scene!==profile.scene||
       actor.server!==profile.server||actor.owner!==account||(profile.visitOwner||account)!==account||
       actor.teamId!=null||profile.visitTeamId!=null)
      fail(403,'DREAM_FLIGHT_ROOM','请回到自己的小家院子，等房间连好再放飞。');
    const row=existing.get(account,body.requestId);
    if(row){
      const flight=JSON.parse(row.detail);
      if(flight.id!==body.id||flight.day!==body.day||(flight.chance??FLIGHT.chance)!==body.chance||
         envoy&&body.previousEnd!==(flight.trialUntil??null))fail(409,'DREAM_FLIGHT_CONFLICT','这次确认已经用过，请重新查看。');
      return {flight,replayed:true,receiptId:flight.receiptId};
    }
    const {day,last,chance}=state(account,time,trial);
    if(chance!==body.chance||envoy&&body.previousEnd!==(trial?.expiresAt??null))
      fail(409,'DREAM_FLIGHT_QUOTE','密使状态已变化，请查看新的成功率和体验期限再确认。');
    if(body.day!==day)fail(409,'DREAM_FLIGHT_DAY','已过零点，请重新查看今天的梦想。');
    if(last?.day===day)fail(409,'DREAM_FLIGHT_DONE','今天已经放飞过了，请查看结果。');
    if(!Number.isSafeInteger(data.dreamValue)||data.dreamValue<FLIGHT.cost||data.dreamValue>1000000)
      fail(409,'DREAM_POINTS_REQUIRED','还没有攒够 300 梦想值，去扎梦想泡泡吧。');
    const draw=drawDreamFlight();
    if(!Number.isInteger(draw)||draw<0||draw>=100)throw new Error('Invalid dream draw');
    const won=draw<chance,spent=won?FLIGHT.cost:0;
    const materials=won&&body.id===FLIGHT.id?grantDreamMaterials(account,FLIGHT.materials,time):[];
    const from=trial?.expiresAt??time;
    const trialAward=envoy&&won?{claimedAt:time,from,expiresAt:from+ENVOY_FLIGHT.days*dayMs}:null;
    const receiptId=randomUUID(),before=data.dreamValue;
    data.dreamValue-=spent;
    const flight={receiptId,requestId:body.requestId,id:body.id,day,chance,...(trialAward?{trialAward}:{}),
      ...(capsule&&{capsuleCoins:won?CAPSULE_FLIGHT.quantity:0}),
      ...(trial?{trialUntil:trial.expiresAt,usedAt:time}:{}),won,spent,materials,before,balance:data.dreamValue};
    log.run(receiptId,account,account,Math.floor(time/dayMs),time);
    save.run(receiptId,account,day,body.requestId,JSON.stringify(flight));
    return {flight,replayed:false,receiptId};
  }
  return {take,state,capsuleIncome:account=>coins.get(account).n};
}
