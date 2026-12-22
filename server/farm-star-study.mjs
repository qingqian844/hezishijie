import {ApiError} from './auth.mjs';
import {pollenStock} from './farm-pollen-store.mjs';

// 7k7k 504541: research with harvested idea grass, magic crystals and coins
// for 30 min, then exchange white pollen for six seeds. Unit costs and
// repeat exchanges are local. The ordinary breeding jars remain separate.
const rules=Object.freeze({
  version:1,produceId:'22000016',produce:1,crystals:1,coins:10,durationMs:1800000,
  pollen:'white',pollenCost:1,seedId:'22000026',seeds:6,reconstructedCosts:true
});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const valid=n=>Number.isSafeInteger(n)&&n>=0;
const fail=(code,text)=>{throw new ApiError(409,code,text);};
const invalid=()=>fail('STAR_STUDY_DATA','满天星培育记录无法确认');
const base=['action','requestId','studyVersion'];
export const STAR_ACTIONS=Object.freeze({startStarStudy:base,exchangeStarSeeds:[...base,'studyId','round']});

export function starView(data,time){
  const job=data.starStudy;
  if(job===undefined)return {rules,phase:'idle',exchanged:0};
  if(typeof job?.id!=='string'||!uuid.test(job.id)||!valid(job.startedAt)||!valid(job.readyAt)||
      !valid(job.exchanged)||job.readyAt-job.startedAt!==rules.durationMs)invalid();
  return {rules,phase:time>=job.readyAt?'ready':'research',id:job.id,startedAt:job.startedAt,
    readyAt:job.readyAt,exchanged:job.exchanged};
}

export function createStarStudy({db,one,run,maxSeeds}){
  const where="action IN ('startStarStudy','exchangeStarSeeds')";
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS farm_star_requests
    ON farm_receipts(actor,json_extract(detail,'$.requestId')) WHERE ${where}`);

  // Called by the owner's farm transaction, after the live room check.
  return function act(profile,data,body,time,receiptId){
    const {action,requestId,studyVersion,studyId,round}=body,account=profile.account;
    const start=action==='startStarStudy';
    if(typeof requestId!=='string'||!uuid.test(requestId)||(!start&&
        (typeof studyId!=='string'||!uuid.test(studyId)||!valid(round))))
      throw new ApiError(400,'STAR_STUDY_REQUEST','请重新确认这次满天星操作');
    if(studyVersion!==rules.version)fail('STAR_STUDY_VERSION','请刷新后核对培育所需材料');
    const prior=one(`SELECT id,detail FROM farm_receipts WHERE actor=? AND ${where}
      AND json_extract(detail,'$.requestId')=?`,account,requestId);
    if(prior){
      const saved=JSON.parse(prior.detail),r=saved.starReceipt;
      if(r.action!==action||r.version!==studyVersion||(!start&&(r.id!==studyId||r.round!==round)))
        fail('STAR_STUDY_CONFLICT','这张回执对应另一笔培育操作');
      return {...saved,receiptId:prior.id,replayed:true,message:'已核对原回执，没有重复扣料或发种子'};
    }
    const view=starView(data,time);
    let receipt,message;
    if(start){
      if(view.phase!=='idle')fail('STAR_STUDY_STARTED','满天星已开始研发');
      const crop=data.produce[rules.produceId]??0;
      if(![crop,data.magicCrystals,profile.coins,time,time+rules.durationMs].every(valid))invalid();
      if(crop<rules.produce)fail('STAR_PRODUCE_REQUIRED','先种下点子草，收获后再来研发');
      if(data.magicCrystals<rules.crystals)fail('CRYSTALS_REQUIRED','研发所需的魔法水晶不足');
      if(profile.coins<rules.coins)fail('INSUFFICIENT_FUNDS','研发所需的盒币不足');
      data.produce[rules.produceId]=crop-rules.produce;
      data.magicCrystals-=rules.crystals;
      profile.coins-=rules.coins;
      data.starStudy={id:receiptId,startedAt:time,readyAt:time+rules.durationMs,exchanged:0};
      receipt={...data.starStudy,produceId:rules.produceId,produce:rules.produce,crystals:rules.crystals,coins:rules.coins};
      message='满天星开始研发，30 分钟后可用白色花粉兑换种子';
    }else{
      if(view.id!==studyId||view.exchanged!==round)fail('STAR_STUDY_CHANGED','兑换记录已变化，请重新核对');
      if(view.phase!=='ready')fail('STAR_STUDY_EARLY','满天星还在研发中');
      const stock=pollenStock(data),count=data.seeds[rules.seedId]??0;
      if(!valid(count)||!valid(round+1))invalid();
      if(stock.white<rules.pollenCost)fail('POLLEN_REQUIRED','请先到蝴蝶之家收取白色花粉');
      if(count+rules.seeds>maxSeeds)fail('SEED_CAPACITY','满天星种子仓库放不下 6 颗，请先播种一些');
      stock.white-=rules.pollenCost;data.pollen=stock;
      data.seeds[rules.seedId]=count+rules.seeds;
      data.starStudy.exchanged++;
      receipt={id:view.id,round,pollen:'white',pollenCost:rules.pollenCost,seedId:rules.seedId,seeds:rules.seeds,
        remaining:stock.white,total:data.seeds[rules.seedId]};
      message='满天星种子 × 6 已放入农场仓库';
    }
    const saved={requestId,starReceipt:{action,version:rules.version,...receipt}};
    run('INSERT INTO farm_receipts VALUES(?,?,?,?,?,?,?)',receiptId,account,account,action,start?-rules.crystals:0,JSON.stringify(saved),time);
    return {...saved,receiptId,replayed:false,message};
  };
}
