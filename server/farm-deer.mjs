import {ApiError} from './auth.mjs';
import {yardDay} from './home-growth.mjs';
import {winterCarnival} from './winter-carnival.mjs';
import {addCabinDays} from './farm-supply-store.mjs';
import {FARM_SUPPLY_RULES} from './farm-supply-catalog.mjs';

// Bulletins 100, 109 and 111 name the crop, the background, increasing
// duration and the last event day. Local rates: one seed a day, three
// minutes to maturity, one day per harvested cabin, no expiry on stock.
const id='christmas-cabin',dayMs=86400000;
export const CABIN_SEED=Object.freeze({id,cropId:id,name:'圣诞小屋',cabin:true,exchangeOnly:true,
  growthMs:180000,yield:1,xp:1,level:1,reconstructed:true});
export const cabinSeed=key=>key===id?CABIN_SEED:undefined;
const base=['action','server','confirmed','requestId'];
export const DEER_ACTIONS=Object.freeze({
  deerSeed:[...base,'day'],deerDays:[...base,'quantity','leaseUntil','round']
});
const maxDays=FARM_SUPPLY_RULES.maxDays;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const whole=n=>Number.isSafeInteger(n)&&n>=0;
const fail=(code,message,status=409)=>{throw new ApiError(status,'FARM_DEER_'+code,message);};
function houses(data){
  const amount=data.deerHouses??0;
  if(!whole(amount))fail('COUNT','请核对已收获的圣诞小屋。');
  return amount;
}
export function pickCabins(data,quantity){
  const before=houses(data),after=before+quantity;
  if(!whole(quantity)||!quantity||!whole(after))fail('COUNT','请核对这次收获的圣诞小屋。');
  data.deerHouses=after;
  return {id,before,quantity,after};
}

export function createFarmDeer({db,run,addSeeds,isDeploymentDraining}){
  const requests="action IN ('deerSeed','deerDays')";
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_deer_requests
    ON farm_receipts(actor,json_extract(detail,'$.requestId')) WHERE ${requests};
    CREATE UNIQUE INDEX IF NOT EXISTS farm_deer_day
    ON farm_receipts(actor,json_extract(detail,'$.deer.day')) WHERE action='deerSeed';
    CREATE UNIQUE INDEX IF NOT EXISTS farm_deer_round
    ON farm_receipts(actor,json_extract(detail,'$.deer.round')) WHERE action='deerDays';`);
  const old=db.prepare(`SELECT id,detail FROM farm_receipts WHERE actor=? AND ${requests} AND json_extract(detail,'$.requestId')=?`);
  const today=db.prepare("SELECT 1 FROM farm_receipts WHERE actor=? AND action='deerSeed' AND json_extract(detail,'$.deer.day')=?");
  const recent=db.prepare("SELECT detail FROM farm_receipts WHERE actor=? AND action='deerDays' ORDER BY json_extract(detail,'$.deer.round') DESC LIMIT 1");
  function view(account,data,time){
    const day=yardDay(time),window=winterCarnival(day),claimed=!!window&&!!today.get(account,day);
    const row=recent.get(account),last=row?JSON.parse(row.detail).deer:null;
    const lease=data.supplies?.leases?.christmas??0,leaseUntil=lease>time?lease:null;
    const available=Math.max(0,Math.floor((time+maxDays*dayMs-(leaseUntil||time))/dayMs));
    return {day,window,claimed,stock:data.seeds[id]??0,collected:houses(data),leaseUntil,
      round:(last?.round??0)+1,last,available,maxDays};
  }
  function exchange({account,server},data,body,time,receiptId){
    const {action,requestId,day,quantity,leaseUntil,round}=body,seed=action==='deerSeed';
    if(!Object.hasOwn(DEER_ACTIONS,action)||body.confirmed!==true||!whole(body.server)||typeof requestId!=='string'||
       !uuid.test(requestId)||(seed?!whole(day):!whole(quantity)||!quantity||quantity>maxDays||!whole(round)||!round||
       !(leaseUntil===null||whole(leaseUntil))))fail('FORM','请先确认麋鹿的心愿。',400);
    if(body.server!==server)fail('STATION','站台已变化，请回原站台核对。');
    const saved=old.get(account,requestId);
    if(saved){
      const result=JSON.parse(saved.detail),r=result.deer;
      if(r.action!==action||r.server!==server||(seed?r.day!==day:r.round!==round||r.quantity!==quantity||r.leaseUntil!==leaseUntil))
        fail('ORDER','请按原记录核对圣诞小屋。');
      return {...result,receiptId:saved.id,replayed:true,message:'已核对原收据，没有重复领取或兑换。'};
    }
    if(isDeploymentDraining?.())fail('PAUSED','农场正在整理，请稍后再来。',503);
    const state=view(account,data,time);
    const deer={action,server,requestId,at:time};
    let message;
    if(seed){
      if(!state.window||day!==state.day)fail('DAY','领种日期已变，请重新查看。');
      if(state.claimed)fail('CLAIMED','今天的圣诞小屋种子已经领过了。');
      addSeeds(data,{id,quantity:1});
      Object.assign(deer,{day,cropId:id,quantity:1,before:state.stock,after:data.seeds[id]});
      message='圣诞小屋种子 1 颗已放入种子仓库。';
    }else{
      if(round!==state.round||leaseUntil!==state.leaseUntil)fail('REFRESH','背景到期时间或兑换记录已变化，请重新确认。');
      if(quantity>state.collected)fail('SHORT','圣诞小屋不够，请先种植并收获。');
      const lease=addCabinDays(data,quantity,time);
      data.deerHouses=state.collected-quantity;
      Object.assign(deer,{round,leaseUntil,quantity,before:state.collected,after:data.deerHouses,supplyId:'christmas',...lease});
      message='欢乐圣诞农场增加 '+quantity+' 天，可到背景仓库查看。';
    }
    const detail={requestId,deer};
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,account,account,action,0,JSON.stringify(detail),time);
    return {...detail,receiptId,replayed:false,message};
  }
  return {view,exchange};
}
