import {ApiError} from './auth.mjs';

// The July 11 guide gives names and ties per plant. The local replay uses
// a three-minute cycle and one magic crystal per tie. No cash conversion.
const version=1;
export const TALENT_SEEDS=Object.freeze([
 ['star','闪闪星',5],['melon','顶呱呱',20],['crown','金皇冠',50]
].map(([key,name,ties])=>{
 const id='talent-'+key;
 return Object.freeze({id,cropId:id,name,ties,magic:ties,level:1,exchangeOnly:true,reconstructed:true,
  growthMs:180000,yield:1,xp:1});
}));
export const talentSeed=id=>TALENT_SEEDS.find(item=>item.id===id);
const count=n=>Number.isSafeInteger(n)&&n>=0;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fail=(code,message,status=409)=>{throw new ApiError(status,'TALENT_SEED_'+code,message);};

// Keep special crops out of normal "sell all" until their exchange is known.
export function recordTalentProduce(data,crop,quantity){
 const box=data.talentProduce??={},before=box[crop.id]??0;
 if(!count(before)||!count(before+quantity))fail('FULL','请先核对达人作物仓库。');
 box[crop.id]=before+quantity;
 return {id:crop.id,quantity,before,after:box[crop.id]};
}
export function createTalentGarden({db,run,addSeeds,isDeploymentDraining}){
 db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_talent_seed_order
  ON farm_receipts(actor,json_extract(detail,'$.requestId')) WHERE action='talentSeed';
  CREATE UNIQUE INDEX IF NOT EXISTS farm_talent_seed_round
  ON farm_receipts(actor,json_extract(detail,'$.exchange.round')) WHERE action='talentSeed';`);
 const read=db.prepare(`SELECT id,detail FROM farm_receipts WHERE actor=? AND action='talentSeed'
  AND json_extract(detail,'$.requestId')=?`);
 const last=db.prepare(`SELECT detail FROM farm_receipts WHERE actor=? AND action='talentSeed'
  ORDER BY json_extract(detail,'$.exchange.round') DESC LIMIT 1`);
 function view(account,data){
  const row=last.get(account),exchange=row?JSON.parse(row.detail).exchange:null;
  const collected={};
  for(const {id} of TALENT_SEEDS){
   const amount=data.talentProduce?.[id]??0;
   if(!count(amount))fail('STOCK','达人作物数量有变化，请重新打开。');
   collected[id]=amount;
  }
  return {version,round:(exchange?.round??0)+1,last:exchange,collected};
 }
 function exchange(profile,data,body,time,receiptId){
  const {account,server}=profile;
  const {requestId,round,cropId,offerVersion,unitPrice,currency,confirmed}=body;
  const seed=talentSeed(cropId);
  if(!seed||confirmed!==true||!count(round)||!round||!count(unitPrice)||typeof requestId!=='string'||!uuid.test(requestId)||
     currency!=='magic'||!count(offerVersion))fail('FORM','请在达人种子大兑换中选择一颗种子再确认。',400);
  if(server!==body.server)fail('STATION','请回到同一站台确认兑换。');
  const old=read.get(account,requestId);
  if(old){
   const detail=JSON.parse(old.detail),r=detail.exchange;
   if(r.cropId!==cropId||r.version!==offerVersion||r.round!==round||r.server!==server||r.cost!==unitPrice)
    fail('ORDER','这笔兑换的种子或价格已经变化。');
   return {...detail,receiptId:old.id,replayed:true,message:'核对到原兑换记录，没有再次扣除魔法水晶。'};
  }
  if(isDeploymentDraining?.())fail('PAUSED','农场正在维护，请稍后再来。',503);
  if(offerVersion!==version||unitPrice!==seed.magic||round!==view(account,data).round)
   fail('REFRESH','兑换记录或价格已经变化，请重新打开。');
  if(data.magicCrystals<seed.magic)fail('CRYSTALS','魔法水晶不足，浇水、洒阳光或出售普通作物可获得。');
  const before=data.magicCrystals;
  addSeeds(data,{id:seed.id,quantity:1});
  data.magicCrystals-=seed.magic;
  const detail={requestId,exchange:{requestId,server,version,round,cropId,quantity:1,currency,cost:seed.magic,
   before,after:data.magicCrystals,total:data.seeds[seed.id],at:time}};
  run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,account,account,'talentSeed',-seed.magic,JSON.stringify(detail),time);
  return {...detail,receiptId,replayed:false,message:seed.name+'种子已入仓，魔法水晶 −'+seed.magic+'。'};
 }
 return {view,exchange};
}
