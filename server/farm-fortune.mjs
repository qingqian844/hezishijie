import {randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';

// Jan 23, 2013, news 129. It names the three crops (including 砖石)
// and says larger bags improve both rare chances. Values below are local.
export const FORTUNE_SEEDS=Object.freeze([
 ['coin','金币'],['ingot','元宝'],['gem','砖石']
].map(([key,fruit])=>{
 const id='fortune-'+key;
 return Object.freeze({id,cropId:id,name:fruit+'摇钱树',fruit,fortune:true,exchangeOnly:true,
  reconstructed:true,growthMs:180000,yield:1,xp:1,level:1});
}));
export const FORTUNE_BAGS=Object.freeze([
 ['small','小福袋',5,[70,25,5]],['medium','中福袋',10,[45,40,15]],['large','大福袋',15,[20,50,30]]
].map(([id,name,cost,chances])=>Object.freeze({id,name,cost,chances:Object.freeze(chances)})));
export const fortuneSeed=id=>FORTUNE_SEEDS.find(row=>row.id===id);
const count=n=>Number.isSafeInteger(n)&&n>=0;
const fail=(code,message,status=409)=>{throw new ApiError(status,'FARM_FORTUNE_'+code,message);};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const version=1;
export function fortuneDraw(bag,roll){
 if(!count(roll)||roll>=100)throw Error('Invalid fortune seed draw');
 const [first,second]=bag.chances;
 return FORTUNE_SEEDS[roll<first?0:roll<first+second?1:2];
}

// Ordinary food, light and boost bonuses are already included once in base.
export function pickFortune(data,crop,base){
 const bonus=randomInt(3),quantity=base+bonus;
 const box=data.fortuneProduce??={},before=box[crop.id]??0,after=before+quantity;
 if(!count(before)||!count(quantity)||!quantity||!count(after))fail('FULL','请核对财气到仓库。');
 box[crop.id]=after;
 return {id:crop.id,fruit:crop.fruit,base,bonus,quantity,before,after};
}
export function createFortuneGarden({db,run,addSeeds,isDeploymentDraining,capacity}){
 db.exec("CREATE UNIQUE INDEX IF NOT EXISTS farm_fortune_seed_order "+
  "ON farm_receipts(actor,json_extract(detail,'$.requestId')) WHERE action='fortuneBag';"+
  "CREATE UNIQUE INDEX IF NOT EXISTS farm_fortune_seed_round "+
  "ON farm_receipts(actor,json_extract(detail,'$.fortune.round')) WHERE action='fortuneBag';");
 const read=db.prepare("SELECT id,detail FROM farm_receipts WHERE actor=? AND action='fortuneBag' "+
  "AND json_extract(detail,'$.requestId')=?");
 const last=db.prepare("SELECT detail FROM farm_receipts WHERE actor=? AND action='fortuneBag' "+
  "ORDER BY json_extract(detail,'$.fortune.round') DESC LIMIT 1");
 function view(account,data){
  const row=last.get(account),saved=row?JSON.parse(row.detail).fortune:null;
  const collected={};
  for(const {id} of FORTUNE_SEEDS)collected[id]=data.fortuneProduce?.[id]??0;
  return {version,round:(saved?.round??0)+1,last:saved,collected,bags:FORTUNE_BAGS};
 }
 function exchange({account,server},data,body,time,receiptId){
  const {requestId,bagId,round,unitPrice,currency,offerVersion}=body;
  const bag=FORTUNE_BAGS.find(row=>row.id===bagId);
  if(!bag||body.confirmed!==true||!count(round)||!round||!count(unitPrice)||currency!=='magic'||!count(offerVersion)||
     typeof requestId!=='string'||!uuid.test(requestId)||!count(body.server))fail('FORM','请确认一种摇钱树福袋。',400);
  if(server!==body.server)fail('STATION','请回到原站台核对福袋。');
  const old=read.get(account,requestId);
  if(old){
   const detail=JSON.parse(old.detail),r=detail.fortune;
   if(r.server!==server||r.version!==offerVersion||r.cost!==unitPrice||r.round!==round||r.bagId!==bagId)
    fail('ORDER','这笔福袋订单与之前的记录不同。');
   return {...detail,receiptId:old.id,replayed:true,message:'已核对原福袋，没有重复抽取或扣除水晶。'};
  }
  if(isDeploymentDraining?.())fail('PAUSED','农场正在维护，请稍后再来。',503);
  if(version!==offerVersion||unitPrice!==bag.cost||view(account,data).round!==round)
   fail('REFRESH','福袋记录或价格已变化，请重新查看。');
  const before=data.magicCrystals;
  if(!count(before)||before<unitPrice)fail('CRYSTALS','魔法水晶不足，照料作物或向市民出售普通作物可以获得。');
  // Check every possible slot before drawing. Full slots must not alter the odds.
  if(FORTUNE_SEEDS.some(({id})=>!count(data.seeds[id]??0)||data.seeds[id]>=capacity))
   fail('SEEDS','摇钱树种子仓库已满，请先播种。');
  const seed=fortuneDraw(bag,randomInt(100));
  addSeeds(data,{id:seed.id,quantity:1});
  data.magicCrystals-=unitPrice;
  const detail={requestId,fortune:{requestId,server,version,round,bagId,cropId:seed.id,quantity:1,
   currency,cost:unitPrice,before,after:data.magicCrystals,total:data.seeds[seed.id],at:time}};
  run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,account,account,'fortuneBag',-unitPrice,JSON.stringify(detail),time);
  return {...detail,receiptId,replayed:false,message:bag.name+'开出一颗'+seed.name+'种子，已存入种子仓库。'};
 }
 return {view,exchange};
}
