import {randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {FARM_SUPPLIES,FARM_SUPPLY_RULES as rules} from './farm-supply-catalog.mjs';

const DAY=86400000,uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const invalid=()=>fail(409,'FARM_SUPPLY_DATA','农具资料暂时无法确认，请稍后再试');
const itemById=id=>FARM_SUPPLIES.find(row=>row.id===id);
const whole=(n,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const base=['action','requestId','supplyId'];
export const SUPPLY_ACTIONS=Object.freeze({
  buySupply:[...base,'quantity','currency','unitPrice'],
  applySupply:[...base,'plot','cropId','plantedAt','jobId','day','sownToday'],
  setLandscape:base,
  claimPark:[...base,'confirmed','trialUntil','leaseUntil'],
  claimSupplies:['action','requestId']
});
function inventory(data){
  if(data.supplies===undefined)return {stock:{},leases:{},selected:null,claimed:false};
  const state=data.supplies;
  if(!record(state)||!record(state.stock)||!record(state.leases)||typeof state.claimed!=='boolean')invalid();
  for(const [id,count]of Object.entries(state.stock)){
    const row=itemById(id);
    if(!row||row.days||!whole(count,rules.maxStock))invalid();
  }
  for(const [id,expiry]of Object.entries(state.leases)){
    if(!itemById(id)?.days||!whole(expiry)||!Number.isFinite(new Date(expiry).getTime()))invalid();
  }
  if(state.selected!==null&&(typeof state.selected!=='string'||!Object.hasOwn(state.leases,state.selected)))invalid();
  const gift=state.parkGift;
  if(gift!==undefined&&(!record(gift)||!whole(gift.claimedAt)||!whole(gift.from)||gift.from<gift.claimedAt||
    gift.expiresAt!==gift.from+itemById('park').days*DAY||!(state.leases.park>=gift.expiresAt)))invalid();
  return state;
}

export function suppliesView(data,time,isOwner,trial=null){
  const {stock,leases,selected,claimed,parkGift}=inventory(data);
  const active=selected&&leases[selected]>time?selected:null;
  const appearance={active,expiresAt:active?leases[active]:null};
  if(!isOwner)return appearance;
  return {...appearance,stock:{...stock},claimed,parkGift:{trialUntil:trial?.expiresAt??null,claim:parkGift??null},leases:Object.fromEntries(Object.entries(leases).filter(([,expiry])=>expiry>time))};
}

function add(state,id,count){
  const next=(state.stock[id]??0)+count;
  if(!whole(next,rules.maxStock))fail(409,'FARM_SUPPLY_CAPACITY','农具仓库放不下了，请先使用一些');
  state.stock[id]=next;return next;
}
// The visit bundle is separate from the lesson/trial allowance.
export const VISIT_TOOLS=Object.freeze({'free-speed':1,'free-food':1});
export function visitToolsFull(data){
  const {stock}=inventory(data);
  return Object.keys(VISIT_TOOLS).some(id=>(stock[id]||0)>=rules.maxStock);
}
export function grantVisitTools(data){
  const state=inventory(data),stock={};
  for(const [id,count]of Object.entries(VISIT_TOOLS))stock[id]=add(state,id,count);
  data.supplies=state;
  return stock;
}
// Owned by the November shop transaction. The promotional bottle uses
// the fastest local growth tool, independent of free tutorial supplies.
export function grantSaleGrowth(data){
  const state=inventory(data),count=add(state,'speed-6h',1);
  data.supplies=state;return count;
}
// August sign-in gives one hour of growth, independent of tutorial supplies.
export function grantAugustGrowth(data){
  const state=inventory(data),count=add(state,'speed-1h',1);
  data.supplies=state;return count;
}
// Called only by the server's fixed lesson table, never with client-provided items.
export function addLessonSupply(data,id,count){
  const state=inventory(data);
  if(state.claimed)return 0;
  add(state,id,count);data.supplies=state;return count;
}

function grow(data,body,item,time){
  if(Object.hasOwn(body,'jobId')||!whole(body.plot,data.plots.length-1)||!whole(body.plantedAt)||typeof body.cropId!=='string')
    fail(400,'FARM_SUPPLY_TARGET','请选择一株正在生长的作物');
  const plot=data.plots[body.plot];
  if(plot.id>=data.plotBeds.length)fail(409,'PLOT_LOCKED','这块田还没有解锁');
  if(!plot.cropId||plot.cropId!==body.cropId||plot.plantedAt!==body.plantedAt)fail(409,'FARM_PLANT_CHANGED','田里的作物已变化，请重新选择');
  if(!whole(plot.readyAt)||plot.readyAt<plot.plantedAt||time<plot.plantedAt)invalid();
  if(plot.readyAt<=time)fail(409,'CROP_ALREADY_READY','作物已经成熟，别浪费农具啦');
  const target={plot:plot.id,cropId:plot.cropId,plantedAt:plot.plantedAt};
  if(item.effect==='grow'){
    const before=plot.readyAt;
    plot.readyAt=Math.max(time,before-item.minutes*60000);
    return {...target,minutes:item.minutes,removedMs:before-plot.readyAt,readyAt:plot.readyAt};
  }
  if(plot.foodBonus)fail(409,'FARM_SUPPLY_FED','这株作物已经喷过营养剂了');
  plot.foodBonus=item.bonus;
  return {...target,bonus:item.bonus};
}

function finishJob(run,account,body,time){
  if(typeof body.jobId!=='string'||!uuid.test(body.jobId)||['plot','cropId','plantedAt'].some(key=>Object.hasOwn(body,key)))
    fail(400,'FARM_SUPPLY_JOB','请选择一瓶正在培育的种子');
  const changed=run('UPDATE farm_breeding SET ready_at=? WHERE id=? AND account=? AND collected_at IS NULL AND started_at<=? AND ready_at>?',
    time,body.jobId,account,time,time).changes;
  if(changed!==1)fail(409,'FARM_SUPPLY_JOB_CHANGED','没有这瓶正在培育的种子，请重新查看研究所');
  return {jobId:body.jobId,readyAt:time};
}

// Called inside life-store's write transaction. Inventory, farm receipt, any
// wallet debit and any change to a breeding job are committed together.
function extendLandscape(state,item,time){
  const from=Math.max(time,state.leases[item.id]||0),expiresAt=from+item.days*DAY;
  if(!whole(expiresAt)||!Number.isFinite(new Date(expiresAt).getTime())||expiresAt-time>rules.maxDays*DAY)
    fail(409,'FARM_SUPPLY_LEASE_LIMIT','同一背景剩余时间不能超过 '+rules.maxDays+' 天');
  // An expired selection must not turn itself back on.
  if(state.selected===item.id&&state.leases[item.id]<=time)state.selected=null;
  state.leases[item.id]=expiresAt;
  return {from,expiresAt};
}

// The fixed holiday background is never for sale. Only the farm's
// redemption transaction supplies a checked number of harvested cabins.
export function addCabinDays(data,days,time){
  if(!whole(days,rules.maxDays)||!days)invalid();
  const state=inventory(data);
  const period=extendLandscape(state,{...itemById('christmas'),days},time);
  data.supplies=state;
  return period;
}

export function createFarmSupplyStore({db,one,run,thaw,purchaseBoxCrystalItem,getBoxCrystals,trialLeft,activeTrial}){
  const existing="action IN ('buySupply','applySupply','setLandscape','claimSupplies')";
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_supply_requests ON farm_receipts(actor,json_extract(detail,'$.requestId')) WHERE ${existing};
    CREATE UNIQUE INDEX IF NOT EXISTS farm_park_gifts ON farm_receipts(actor) WHERE action='claimPark';`);
  const where=`(${existing} OR action='claimPark')`;

  function buy(profile,state,item,body,time){
    const {currency,unitPrice,quantity}=body;
    if(!item.price||currency!==item.currency||unitPrice!==item.price)
      fail(409,'FARM_SUPPLY_PRICE','商品价格已变化，请刷新后再购买');
    if(!whole(quantity,item.days?1:99)||quantity===0)fail(400,'INVALID_QUANTITY',item.days?'每次购买 30 天':'每次购买 1 至 99 件');
    const cost=unitPrice*quantity,detail={cost},account=profile.account;
    let boxCrystals;
    if(currency==='coins'){
      if(!whole(profile.coins))invalid();
      if(profile.coins<cost)fail(409,'INSUFFICIENT_FUNDS','盒币不足');
      profile.coins-=cost;
    }else{
      const itemId='farm-supply:'+item.id+':'+quantity;
      const payment=purchaseBoxCrystalItem(account,{itemId,requestId:body.requestId,currency,price:cost},{
        resolveItem:()=>({id:itemId,name:item.name,currency,price:cost,purchasable:true}),
        // The farm grant below shares the same enclosing transaction.
        grantItem:()=>{}
      });
      if(payment.replayed||payment.receipt?.itemId!==itemId||payment.receipt.crystalsSpent!==cost)invalid();
      detail.walletReceipt=payment.receipt;boxCrystals=payment.boxCrystals;
    }
    if(item.days){
      detail.expiresAt=extendLandscape(state,item,time).expiresAt;
    }else detail.remaining=add(state,item.id,quantity);
    return {detail,boxCrystals};
  }

  return function change(profile,data,body,time,level){
    const {action,requestId,supplyId}=body,account=profile.account;
    if(profile.scene!=='farm'||profile.visitOwner&&profile.visitOwner!==account)
      fail(403,'FARM_SUPPLY_SCENE','请回到自己的农场操作');
    if(typeof requestId!=='string'||!uuid.test(requestId))fail(400,'FARM_SUPPLY_REQUEST','操作编号不正确');
    const intent=Object.fromEntries(SUPPLY_ACTIONS[action].filter(k=>Object.hasOwn(body,k)).map(k=>[k,body[k]]));
    const old=one(`SELECT id,detail FROM farm_receipts WHERE actor=? AND ${where} AND json_extract(detail,'$.requestId')=?`,account,requestId);
    if(old){
      const saved=JSON.parse(old.detail);
      if(JSON.stringify(intent)!==JSON.stringify(saved.supply.intent))fail(409,'FARM_SUPPLY_CONFLICT','这张回执已经用于另一笔操作');
      return {...saved,receiptId:old.id,replayed:true,message:'已核对上一次操作，没有重复扣除',
        ...(saved.supply.walletReceipt?{boxCrystals:getBoxCrystals(account).boxCrystals}:{})};
    }
    const state=inventory(data),item=itemById(supplyId);
    if(action!=='claimSupplies'&&!item&&!(action==='setLandscape'&&supplyId==='default'))
      fail(404,'FARM_SUPPLY_UNKNOWN','请选择有效的农场物品');
    let message,boxCrystals,detail={};
    if(action==='buySupply'){
      ({detail,boxCrystals}=buy(profile,state,item,body,time));
      message=item.name+(item.days?'已存入背景仓库':' × '+body.quantity+' 已放入仓库');
    }else if(action==='claimPark'){
      // 7k7k 174958: personal activation, never a gift to another player.
      // Locally replayed once with a free pass and the existing 30-day park.
      if(supplyId!=='park'||body.confirmed!==true||!whole(body.trialUntil)||
         body.leaseUntil!==null&&!whole(body.leaseUntil))
        fail(400,'FARM_PARK_CONFIRM','请核对乐园背景和赠送天数');
      if(state.parkGift)fail(409,'FARM_PARK_TAKEN','这份乐园背景已经领取过了');
      const trial=activeTrial?.(account,time);
      if(!trial)fail(409,'FARM_PARK_TRIAL','请先领取免费的密使体验');
      const lease=state.leases.park>time?state.leases.park:null;
      if(body.trialUntil!==trial.expiresAt||body.leaseUntil!==lease)
        fail(409,'FARM_PARK_CHANGED','体验或背景期限已变化，请重新确认');
      const gift={claimedAt:time,...extendLandscape(state,item,time)};
      state.parkGift=gift;detail={cost:0,...gift};
      message='主题乐园已存入背景仓库，未扣盒晶';
    }else if(action==='claimSupplies'){
      if(level<rules.trialLevel)fail(409,'FARM_TRIAL_LEVEL','农场达到 '+rules.trialLevel+' 级后可以领取');
      if(state.claimed)fail(409,'FARM_TRIAL_CLAIMED','你已经领取过试用农具啦');
      const items=trialLeft(account);
      for(const [id,count]of Object.entries(items))add(state,id,count);
      state.claimed=true;detail.items=items;message='试用农具已放入仓库';
    }else if(action==='setLandscape'){
      if(supplyId!=='default'&&(!item.days||!(state.leases[supplyId]>time)))
        fail(409,'FARM_LANDSCAPE_EXPIRED','还没有这款背景或有效期已过');
      state.selected=supplyId==='default'?null:supplyId;
      detail.active=state.selected;message='已换成'+(item?.name||'原来的农场')+'背景';
    }else{
      if(item.days||!(state.stock[item.id]>0))fail(409,'FARM_SUPPLY_EMPTY','仓库没有这种道具了');
      if(item.effect==='thaw'){
        if(!whole(body.plot,data.plots.length-1)||!whole(body.sownToday)||typeof body.day!=='string'||
            ['jobId','cropId','plantedAt'].some(k=>Object.hasOwn(body,k)))
          fail(400,'FARM_SUPPLY_TARGET','请重新选择一个已冻结的空种植盆');
        if(body.plot>=data.plotBeds.length)fail(409,'PLOT_LOCKED','这块田还没有解锁');
        if(data.plots[body.plot].cropId)fail(409,'FARM_THAW_OCCUPIED','请先清空种植盆');
        detail=thaw(account,body.plot,body.day,body.sownToday,time);
      }else{
        if(Object.hasOwn(body,'day')||Object.hasOwn(body,'sownToday'))fail(400,'FARM_SUPPLY_TARGET','农具目标不正确');
        detail=item.effect==='finishJob'?finishJob(run,account,body,time):grow(data,body,item,time);
      }
      detail.remaining=--state.stock[item.id];
      message=item.effect==='thaw'?'种植盆已解冻，今天可以再播种 1 次':item.name+'使用成功';
    }
    data.supplies=state;
    const receiptId=randomUUID(),saved={requestId,supply:{intent,...detail}};
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,account,account,action,0,JSON.stringify(saved),time);
    return {...saved,receiptId,replayed:false,message,...(boxCrystals?{boxCrystals}:{})};
  };
}
