import {takeProduce} from './farm-rice.mjs';
import {ApiError} from './auth.mjs';
import {FARM_SEEDS,LIFE_RULES,SEED_RECIPES} from './life-catalog.mjs';
import {farmRecipeQuotes} from './farm-balance-catalog.mjs';
import {starView} from './farm-star-study.mjs';
import {pollenStock} from './farm-pollen-store.mjs';

// 7k7k 501628 and 504541: time the research, level up the center, then
// trade pollen. Use the existing five local experiment quotes for the
// costs and colours. Research spends harvested produce instead of seed.
const order=['study-pudding','study-moon','study-cat','study-lotus','study-rabbit'];
// 7k7k 594187 identifies the centre, but does not specify a recipe.
// Keep the local ice cream option out of the ordinary breeding jars.
const scoopRecipe={id:'study-scoop',inputId:'22000002',inputQuantity:1,crystalCost:1,
  pollen:'white',pollenQuantity:1,resultId:'22000049',resultQuantity:1,durationMs:45000,level:1};
const offers=farmRecipeQuotes([...SEED_RECIPES.filter(row=>order.includes(row.id)),scoopRecipe],FARM_SEEDS);
function planFor(recipeId,level){
  const r=offers.find(value=>value.id===recipeId);
  return Object.freeze({recipeId,level,produceId:r.inputId,produce:r.inputQuantity,crystals:r.crystalCost,
    coins:r.coinFee,durationMs:r.durationMs,seedId:r.resultId,seeds:r.resultQuantity,pollen:r.pollen,
    pollenCost:r.pollenQuantity,quoteHash:r.quoteHash});
}
const plans=order.map((id,index)=>planFor(id,index+2));
const scoopPlan=planFor(scoopRecipe.id,scoopRecipe.level);
const fields=['action','server','requestId','recipeId','studyVersion','quoteHash','confirmed'];
export const CENTER_ACTIONS={startSeedStudy:fields,exchangeStudiedSeeds:[...fields,'studyId','round']};
const version=1;
const valid=n=>Number.isSafeInteger(n)&&n>=0;
const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
const fail=(code,message,status=409)=>{throw new ApiError(status,code,message);};
const invalid=()=>fail('SEED_STUDY_DATA','种子培育中心记录无法确认，请重新打开农场。');

function studyCard(plan,job,time,level,previous){
  if(job===undefined)return {...plan,phase:level>=plan.level?'idle':'locked',exchanged:0};
  if(!job||!uuid(job.id)||!valid(job.startedAt)||!valid(previous)||previous>job.startedAt||
     !valid(job.readyAt)||job.readyAt-job.startedAt!==plan.durationMs||
     !valid(job.exchanged)||job.version!==version)invalid();
  return {...plan,phase:level<plan.level?'locked':time>=job.readyAt?'ready':'research',
    id:job.id,startedAt:job.startedAt,readyAt:job.readyAt,exchanged:job.exchanged};
}

// The level is derived inside the farm snapshot, never advanced by polling,
// exchanging pollen, collecting a jar or pressing a client timer.
export function centerView(data,time,star=starView(data,time)){
  const book=data.seedResearch;
  if(book!==undefined&&(!book||typeof book!=='object'||Array.isArray(book)||
    Object.keys(book).some(key=>!order.includes(key))))invalid();
  let previous=star.readyAt,level=star.phase==='ready'?2:1;
  const cards=plans.map(plan=>{
    const row=studyCard(plan,book?.[plan.recipeId],time,level,previous);
    if(row.phase==='ready')level++;
    previous=row.readyAt;
    return row;
  });
  // The five cards and their prerequisites are still a separate progression.
  const scoop=studyCard(scoopPlan,data.scoopStudy,time,level,0);
  return {version,level,cards,scoop,reconstructed:true};
}

export function createSeedCenter({db}){
  const where="action IN ('startSeedStudy','exchangeStudiedSeeds')";
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_center_requests
    ON farm_receipts(actor,json_extract(detail,'$.requestId')) WHERE ${where}`);
  const prior=db.prepare(`SELECT id,detail FROM farm_receipts WHERE actor=? AND ${where}
    AND json_extract(detail,'$.requestId')=?`);
  const save=db.prepare('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)');
  return function study(profile,data,body,time,receiptId){
    const {account}=profile,{action,requestId,server,recipeId,studyVersion,quoteHash,studyId,round}=body;
    const start=action==='startSeedStudy',scoop=recipeId===scoopPlan.recipeId;
    if(!uuid(requestId)||!Number.isSafeInteger(server)||body.confirmed!==true||(!scoop&&!order.includes(recipeId))||
        typeof quoteHash!=='string'||!start&&(!uuid(studyId)||!valid(round)))
      fail('SEED_STUDY_INPUT','请选择要研发或兑换的种子，核对材料后再确认。',400);
    if(server!==profile.server)fail('SEED_STUDY_ROOM','请在原站台自己的农场操作。');
    const old=prior.get(account,requestId);
    if(old){
      const saved=JSON.parse(old.detail),r=saved.centerReceipt;
      if(r.action!==action||r.recipeId!==recipeId||r.server!==server||r.version!==studyVersion||
         r.quoteHash!==quoteHash||!start&&(r.id!==studyId||r.round!==round))
        fail('SEED_STUDY_CONFLICT','这张收据对应另一笔培育。');
      return {...saved,receiptId:old.id,replayed:true,message:'已核对原收据，没有重复消耗材料或发放种子。'};
    }
    const center=centerView(data,time),p=scoop?center.scoop:center.cards.find(row=>row.recipeId===recipeId);
    if(studyVersion!==version||p.quoteHash!==quoteHash)
      fail('SEED_STUDY_QUOTE','配方已经更新，请重看材料清单。');
    if(p.phase==='locked')fail('SEED_STUDY_LEVEL','请先完成上一款研发。');
    const receipt={action,requestId,server,recipeId,version,quoteHash,level:center.level};
    if(start){
      if(p.phase!=='idle')fail('SEED_STUDY_STARTED','这款种子已经开始研发。');
      const goods=data.produce[p.produceId]??0,readyAt=time+p.durationMs;
      if(![goods,data.magicCrystals,profile.coins,time,readyAt].every(valid))invalid();
      if(goods<p.produce)fail('SEED_STUDY_PRODUCE','请先收获清单上的作物。');
      if(data.magicCrystals<p.crystals)fail('CRYSTALS_REQUIRED','研发所需的魔法水晶不足。');
      if(profile.coins<p.coins)fail('INSUFFICIENT_FUNDS','研发所需的盒币不足。');
      takeProduce(data,p.produceId,p.produce);
      data.magicCrystals-=p.crystals;profile.coins-=p.coins;
      const job={id:receiptId,version,startedAt:time,readyAt,exchanged:0};
      if(scoop)data.scoopStudy=job;
      else (data.seedResearch??={})[recipeId]=job;
      Object.assign(receipt,{id:receiptId,startedAt:time,readyAt,produceId:p.produceId,produce:p.produce,
        crystals:p.crystals,coins:p.coins,left:data.produce[p.produceId],balance:profile.coins,magic:data.magicCrystals});
    }else{
      if(p.phase!=='ready')fail('SEED_STUDY_EARLY','等研发完成再来兑换吧。');
      if(p.id!==studyId||p.exchanged!==round)fail('SEED_STUDY_CHANGED','兑换记录有变化，请重新确认。');
      const stock=pollenStock(data),before=data.seeds[p.seedId]??0;
      if(!valid(before)||!valid(round+1))invalid();
      if(stock[p.pollen]<p.pollenCost)fail('POLLEN_REQUIRED','请先到蝴蝶之家采集这种花粉。');
      if(before+p.seeds>LIFE_RULES.maxCropInventory)fail('SEED_CAPACITY','种子仓库放不下，请先播种一些。');
      stock[p.pollen]-=p.pollenCost;data.pollen=stock;
      data.seeds[p.seedId]=before+p.seeds;
      (scoop?data.scoopStudy:data.seedResearch[recipeId]).exchanged++;
      Object.assign(receipt,{id:p.id,round,pollen:p.pollen,pollenCost:p.pollenCost,remaining:stock[p.pollen],
        seedId:p.seedId,seeds:p.seeds,total:data.seeds[p.seedId]});
    }
    const detail={requestId,centerReceipt:receipt};
    save.run(receiptId,account,account,action,start?-p.crystals:0,JSON.stringify(detail),time);
    return {...detail,receiptId,replayed:false,message:start?'已扣取材料，研发完成后就能用花粉换种子。':'种子已放进仓库，可以去播种了。'};
  };
}
