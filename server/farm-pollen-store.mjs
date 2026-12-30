import {randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 5068 109837 and 110237 name two groups of four. 7k7k 504541 confirms
// white pollen; the individual matches and quantities are local choices.
// Keep pearl first so older untyped butterflies and active trips never change.
const kinds=Object.freeze([
  {id:'pearl',name:'珍蝶',base:'red'},
  {id:'ring',name:'环蝶',base:'purple'},
  {id:'tiger',name:'斑蝶',base:'red'},
  {id:'morpho',name:'闪蝶',base:'purple'},
  {id:'blue',name:'灰蝶',base:'white'},
  {id:'pieris',name:'粉蝶',base:'white'},
  {id:'apollo',name:'绢蝶',base:'white'},
  {id:'swallowtail',name:'凤蝶',base:'white'}
].map(Object.freeze));
const colours=Object.freeze([
  {id:'white',name:'白色花粉'},{id:'red',name:'红色花粉'},{id:'purple',name:'紫色花粉'},
  {id:'three',name:'三色花粉',chance:18},{id:'five',name:'五色花粉',chance:9},{id:'seven',name:'七色花粉',chance:3}
].map(Object.freeze));
// The July 19 guide shows one initial berth and three level unlocks.
// The precise level thresholds are local. Keep overflow in the old array.
const slotLevels=Object.freeze([1,3,5,7]);
// 盒报 214 mentions two envoy places. Stacking them on the older four
// preserves existing permanent purchases and is a local replay decision.
const envoySlots=2;
export function butterflyHouse(data,level,trial,time){
  const fastSlot=data.fastSlot??1;
  if(!Number.isInteger(fastSlot)||fastSlot<1||fastSlot>slotLevels.length)fail('BUTTERFLY_SLOT_DATA','蝶位记录需要核对');
  const regularCapacity=Math.max(fastSlot,slotLevels.filter(n=>level>=n).length);
  const envoyUntil=trial?.expiresAt;
  const active=Number.isSafeInteger(time)&&Number.isSafeInteger(envoyUntil)&&time<envoyUntil;
  const capacity=regularCapacity+(active?envoySlots:0);
  // The original option used box crystals. One per slot is a local price.
  return {capacity,levels:slotLevels,fastSlot,price:1,overflow:Math.max(0,data.butterflies.length-capacity),
    ...(active?{regularCapacity,envoySlots,envoyUntil}:{})};
}
export const FARM_POLLEN=Object.freeze({kinds,colours,slotLevels,envoySlots,reconstructed:true,capacity:9999,normal:2,reduced:1,driveXp:1});
const fail=(code,message)=>{throw new ApiError(409,code,message);};
export function butterflyKind(id){
  const kind=kinds.find(row=>row.id===id);
  if(!kind)throw new ApiError(400,'BUTTERFLY_KIND','请选择蝴蝶的种类');
  return kind;
}
export function pollenStock(data){
  const stock={};
  for(const {id} of colours){
    const value=data.pollen?.[id]??0;
    if(!Number.isSafeInteger(value)||value<0||value>FARM_POLLEN.capacity)fail('POLLEN_INVALID','花粉库存需要核对');
    stock[id]=value;
  }
  return stock;
}
function bonus(){
  let roll=randomInt(100);
  for(const row of colours)if(row.chance){
    if(roll<row.chance)return row.id;
    roll-=row.chance;
  }
  return null;
}
export function checkHome(profile){
  if(profile.scene!=='farm'||profile.visitOwner&&profile.visitOwner!==profile.account)
    throw new ApiError(403,'POLLEN_OWNER','请回自己的农场操作');
}
function idOf(value){
  if(typeof value!=='string'||!value||value.length>80)throw new ApiError(400,'INVALID_BUTTERFLY','请选择一只蝴蝶');
  return value;
}
export function createFarmPollen({db,one,run,rules,purchaseBoxCrystalItem,getBoxCrystals,wings}){
  // Keep the existing visit ledger and harvest times intact. Flights begun
  // before the new rule still expire normally but have no retroactive reward.
  db.exec(`CREATE TABLE IF NOT EXISTS farm_pollen_trips(
      id TEXT PRIMARY KEY REFERENCES farm_butterflies(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,bonus TEXT,reduced_at INTEGER,collected_at INTEGER,
      receipt TEXT UNIQUE, CHECK((collected_at IS NULL)=(receipt IS NULL))) STRICT;`);
  // NULL identifies a legacy flight. New departures record eligibility in
  // the same transaction, even if sign-up shares the exact millisecond.
  if(!db.prepare('PRAGMA table_info(farm_pollen_trips)').all().some(c=>c.name==='wing_eligible'))
    db.exec('ALTER TABLE farm_pollen_trips ADD COLUMN wing_eligible INTEGER CHECK(wing_eligible IN (0,1))');
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_summon_requests
    ON farm_receipts(actor,json_extract(detail,'$.requestId')) WHERE action='summonButterfly'`);
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_butterfly_slot_requests
    ON farm_receipts(actor,json_extract(detail,'$.requestId')) WHERE action='openButterflySlot'`);
  function openSlot(profile,data,body,level,time,receiptId){
    const {slot,unitPrice,currency,requestId}=body,account=profile.account;
    if(!Number.isInteger(slot)||slot<2||slot>slotLevels.length||typeof requestId!=='string'||
        !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(requestId))
      throw new ApiError(400,'BUTTERFLY_SLOT_INPUT','请选择要提前开启的蝶位');
    const prior=one(`SELECT id,detail FROM farm_receipts WHERE actor=? AND action='openButterflySlot'
      AND json_extract(detail,'$.requestId')=?`,account,requestId);
    if(prior){
      const saved=JSON.parse(prior.detail),r=saved.slotUnlock;
      if(slot!==r.slot||unitPrice!==r.price||currency!==r.currency)
        fail('BUTTERFLY_SLOT_CONFLICT','请按原来的蝶位和价格查询购买结果');
      return {...saved,receiptId:prior.id,boxCrystals:getBoxCrystals(account).boxCrystals,replayed:true,
        message:'已核对第 '+slot+' 个蝶位的回执，不重复扣除盒晶'};
    }
    // Quote only permanent berths, never the two temporary places.
    const house=butterflyHouse(data,level);
    if(currency!=='crystals'||unitPrice!==house.price)fail('BUTTERFLY_SLOT_PRICE','请重新核对开启蝶位的盒晶价格');
    if(slot<=house.capacity)fail('BUTTERFLY_SLOT_OPEN','这个蝶位已经开放，不需要再花盒晶');
    if(slot!==house.capacity+1)fail('BUTTERFLY_SLOT_ORDER','请按次序开放蝶位');
    const itemId='farm-perch:'+slot,price=house.price;
    const payment=purchaseBoxCrystalItem(account,{itemId,price,currency,requestId},{
      resolveItem:()=>({id:itemId,name:'提前开启第 '+slot+' 个蝶位',price,currency,purchasable:true}),
      grantItem:()=>{} // The enclosing farm transaction saves the permanent slot.
    });
    const w=payment.receipt;
    if(payment.replayed||w?.itemId!==itemId||w.requestId!==requestId||w.crystalsSpent!==price)
      fail('BUTTERFLY_SLOT_RECEIPT','蝶位和支付记录不一致');
    data.fastSlot=slot;
    const saved={requestId,slotUnlock:{slot,price,currency,level:slotLevels[slot-1],walletReceipt:w}};
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,account,account,'openButterflySlot',0,JSON.stringify(saved),time);
    return {...saved,receiptId,boxCrystals:payment.boxCrystals,replayed:false,message:'已提前开启第 '+slot+' 个蝶位，扣除 '+price+' 盒晶'};
  }
  const sentToday=(actor,time)=>one('SELECT count(*) AS n FROM farm_butterflies WHERE sender=? AND created_at>=?',actor,Math.floor(time/86400000)*86400000).n;
  const left=(actor,time)=>Math.max(0,rules.butterflyDailyLimit-sentToday(actor,time));
  function depart(butterfly,wingEligible){
    const kind=butterflyKind(butterfly.kind??kinds[0].id);
    run('INSERT INTO farm_pollen_trips(id,kind,bonus,wing_eligible) VALUES(?,?,?,?)',butterfly.id,kind.id,bonus(),wingEligible?1:0);
    return kind;
  }
  function calendar(account,time){
    const wingWindow=wings?.pollenWindow?.(account,time,rules.butterflyDurationMs);
    return wingWindow?{wingWindow}:{};
  }
  function view(account,data,time,level,trial){
    const schedule=calendar(account,time),window=schedule.wingWindow;
    function wingUntil(row){
      if(!window?.joined||time<window.opensAt||time>=window.closesAt||
         row.created_at>time||row.expires_at>=window.closesAt)return null;
      return wings.pollenSlot(account,row.created_at,row.wing_eligible)===window.week?window.closesAt:null;
    }
    // Do not return the destination's identity or the bonus roll. Always
    // include the oldest unclaimed flights first so nothing times out.
    const rows=db.prepare(`SELECT v.id,v.created_at,v.expires_at,p.kind,p.reduced_at,p.wing_eligible
      FROM farm_butterflies v JOIN farm_pollen_trips p ON p.id=v.id
      WHERE v.sender=? AND p.collected_at IS NULL ORDER BY v.created_at,v.id LIMIT 11`).all(account);
    return {...schedule,house:butterflyHouse(data,level,trial,time),stock:pollenStock(data),releasesLeft:left(account,time),more:rows.length>10,
      flights:rows.slice(0,10).map(row=>({id:row.id,kind:row.kind,reduced:row.reduced_at!==null,
        ...(window?{wingUntil:wingUntil(row)}:{}),expiresAt:row.expires_at,ready:time>=row.expires_at}))};
  }
  function visitors(account,time,identity){
    return db.prepare(`SELECT v.id,v.sender,v.created_at,v.expires_at,p.kind,p.reduced_at
      FROM farm_butterflies v LEFT JOIN farm_pollen_trips p ON p.id=v.id
      WHERE v.recipient=? AND v.expires_at>? ORDER BY v.created_at,v.id`).all(account,time)
      .map(row=>({id:row.id,sender:identity(row.sender),createdAt:row.created_at,expiresAt:row.expires_at,
        ...(row.kind?{kind:row.kind,reduced:row.reduced_at!==null}:{})}));
  }
  function slow(profile,data,id,time){
    checkHome(profile);
    const trip=one(`SELECT p.kind,p.reduced_at FROM farm_butterflies v JOIN farm_pollen_trips p ON v.id=p.id
      WHERE v.id=? AND v.recipient=? AND v.expires_at>? AND p.collected_at IS NULL`,idOf(id),profile.account,time);
    if(!trip)fail('BUTTERFLY_LEFT','这只蝴蝶已经飞走了');
    if(trip.reduced_at!==null)fail('BUTTERFLY_SLOWED','这只蝴蝶已经减速了');
    run('UPDATE farm_pollen_trips SET reduced_at=? WHERE id=? AND reduced_at IS NULL',time,id);
    // 7k7k 501628: the host earns farm XP for chasing a visiting butterfly.
    const before=data.xp,xp=FARM_POLLEN.driveXp;
    if(!Number.isSafeInteger(before)||before<0||before+xp>1000000000)fail('FARM_XP_LIMIT','农场经验达到上限');
    data.xp+=xp;
    return {id,kind:trip.kind,reduced:true,xp,before,after:data.xp};
  }
  function collect(profile,data,id,time,receiptId,score){
    checkHome(profile);
    const row=one(`SELECT v.created_at,v.expires_at,p.* FROM farm_butterflies v JOIN farm_pollen_trips p ON v.id=p.id
      WHERE v.id=? AND v.sender=?`,idOf(id),profile.account);
    if(!row)fail('POLLEN_TRIP','请收取自己放飞的蝴蝶带回的花粉');
    if(row.receipt){
      const receipt=one("SELECT detail FROM farm_receipts WHERE id=? AND actor=? AND action='collectPollen'",row.receipt,profile.account);
      if(!receipt)fail('POLLEN_RECEIPT','请刷新查看花粉库存');
      const {pollenHarvest}=JSON.parse(receipt.detail);
      return {replayed:true,receiptId:row.receipt,pollenHarvest,
        message:pollenHarvest.sports?'已核对原记录，花粉和勇气之翼都没有重复增加':'花粉已收取，没有再加一份'};
    }
    if(time<row.expires_at)fail('POLLEN_PENDING','还在采粉中，请稍等');
    const kind=butterflyKind(row.kind),stock=pollenStock(data),reduced=row.reduced_at!==null;
    const gains={[kind.base]:reduced?FARM_POLLEN.reduced:FARM_POLLEN.normal};
    if(row.bonus&&colours.some(c=>c.chance&&c.id===row.bonus))gains[row.bonus]=1;
    for(const [key,n] of Object.entries(gains)){
      if(stock[key]+n>FARM_POLLEN.capacity)fail('POLLEN_FULL','花粉瓶装满了，请先用掉一些再收取');
      stock[key]+=n;
    }
    data.pollen=stock;
    run('UPDATE farm_pollen_trips SET collected_at=?,receipt=? WHERE id=? AND collected_at IS NULL',time,receiptId,id);
    const label=colours.filter(c=>gains[c.id]).map(c=>c.name+' ×'+gains[c.id]).join('、');
    const sports=score?.(row.created_at,gains,row.wing_eligible);
    return {replayed:false,receiptId,pollenHarvest:{id,kind:row.kind,gains,reduced,...(sports&&{sports})},
      message:kind.name+'带回了'+label+(sports?'，勇气之翼 +'+sports.amount:'')};
  }
  return {left,depart,calendar,view,visitors,slow,collect,openSlot};
}
