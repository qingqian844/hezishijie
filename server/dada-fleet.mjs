import {wearingRing} from './quay.mjs';

// One departure per station. These times model episode 03, not a client game clock.
// Empty stations are lazy. Only the last valid horn can settle a crossing.
const MIN=60000;
export const DADA=Object.freeze({
  boarding:2*MIN, travel:5*MIN, interval:10*MIN, warning:50000, warningDuration:8000,
  strike:9400, hornGap:1100, blows:60, aftermath:13000
});
const {boarding,travel,interval,warning,warningDuration,strike,hornGap,blows,aftermath}=DADA;
const dayWatch=time=>((Math.floor(time/3600000)+8)%24)>=6;
const here=(p,server,scene)=>p?.server===server&&p.scene===scene;

export function createDadaFleet(onVictory){
  const stations=new Map();
  function timeline(v,time){
    const elapsed=time-v.departure;
    const battle=elapsed-warning-warningDuration;
    const damage=v.monster?Math.max(0,Math.floor(((v.wonAt??time)-v.departure-warning-warningDuration)/strike)):0;
    const shipHp=Math.max(0,100-5*damage),monsterHp=Math.ceil(100*(blows-v.count)/blows);
    let phase='boarding',destination='',deadline=v.departure;
    if(shipHp===0){
      deadline=v.departure+warning+warningDuration+20*strike+aftermath;
      phase=time<deadline?'lost':'arrived';
      destination='matou';
    }else if(elapsed>=0){
      deadline=v.departure+travel;
      if(time>=deadline){phase='arrived';destination='beach';}
      else if(!v.monster||elapsed<warning)phase='sailing';
      else if(battle<0)phase='warning';
      else if(v.wonAt!==null)phase='won';
      else phase='battle';
    }
    return {id:v.departure,departure:v.departure,arrival:v.departure+travel,phase,
      destination,deadline,monster:v.monster,monsterHp,shipHp,horns:v.count,wonAt:v.wonAt,
      battleAt:v.departure+warning+warningDuration,serverTime:time};
  }
  function dock(server,time){
    const v=stations.get(server);
    let departure=v?.departure??null;
    if(v&&time>=departure){
      // A missed run never starts a second battle. After a quiet interval
      // there will be a fresh two-minute window for the first new passenger.
      if(time>=departure+interval)departure=null;
      else departure+=interval;
    }
    return {available:departure===null||time>=departure-boarding,departure,serverTime:time};
  }
  function board({account,server,profile,previous,previousServer},time){
    let v=stations.get(server);
    // Reconnects (including after an equipment change) resume only their own
    // voyage, never a later one, and never a different station's voyage.
    if(v&&v.people.has(account)&&here(profile,server,'dada')&&(!previous||previous==='dada'&&previousServer===server)){
      return {ok:true,id:v.departure};
    }
    if(previous!=='matou'||previousServer!==server||!here(profile,server,'matou')||!wearingRing(profile)){
      return {ok:false,message:'请在码头戴好救生圈，再登上哒哒号。'};
    }
    const state=dock(server,time);
    if(!state.available)return {ok:false,message:'这班船已开，请在码头等候下一班。'};
    const departure=state.departure??time+boarding;
    if(v?.departure!==departure){
      v={departure,monster:dayWatch(departure),people:new Map(),count:0,wonAt:null};
      stations.set(server,v);
    }
    if(!v.people.has(account))v.people.set(account,-Infinity);
    return {ok:true,id:departure};
  }
  function read({account,server,voyageId},time){
    const v=stations.get(server);
    if(!v||v.departure!==voyageId||!v.people.has(account))return null;
    const state=timeline(v,time);
    if(v.rewards?.has(account))state.seaReward=v.rewards.get(account);
    return state;
  }
  function horn(rider,id,time){
    const state=read(rider,time);
    if(!state||state.id!==id||state.phase!=='battle')return false;
    const v=stations.get(rider.server),last=v.people.get(rider.account);
    if(time-last<hornGap)return false;
    if(v.count+1===blows){
      // Leave the last blow retryable if the database transaction fails.
      const helpers=[...v.people].filter(([a,t])=>a===rider.account||Number.isFinite(t)).map(([a])=>a);
      v.rewards=onVictory?.(rider.server,id,helpers);
      v.wonAt=time;
    }
    v.people.set(rider.account,time);
    ++v.count;
    return true;
  }
  return {board,read,horn,dock};
}
