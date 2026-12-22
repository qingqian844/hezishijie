import {randomInt} from 'node:crypto';
import {GARAGE_STARTER,ICE_CREAM_CARS,garageLevel,garageXpForLevel} from './garage-catalog.mjs';
import {CLASSIC_CARS,classicCar} from './garage-models.mjs';

// June 12, 2012. The guide says 20 minutes, 50% for identical cars,
// near-equal odds for different parents and a smaller chance of another
// type. The 45/45/10 split, cost, XP distribution and scores are local.
export const PAIR=Object.freeze({id:'garage-pair-v1',durationMs:1200000,
 cost:Object.freeze({energy:500,wrenches:0}),same:50,each:45,other:10});
const apple=GARAGE_STARTER.car;
const pool=[apple,...CLASSIC_CARS];
export const pairModel=id=>id===apple.id||id==='41000001'?apple:classicCar(id)??ICE_CREAM_CARS.find(c=>c.id===id);
export const pairPoints=id=>id===apple.id?10:classicCar(id)?.series==='机械系列'?25:
 classicCar(id)?.series==='动物系列'?20:15;

export function pairOptions(cars){
 return cars.flatMap(c=>{
  const offer=pairModel(c.id);
  return offer?[{id:offer.id,name:offer.name,image:offer.image,instanceId:c.instanceId,level:garageLevel(c.xp)}]:[];
 });
}

export function pairDraw(mine,theirs,random=randomInt){
 const first=pairModel(mine.id),second=pairModel(theirs.id);
 const roll=random(0,100);
 let model=first.id===second.id?roll<PAIR.same?first:null:
  roll<PAIR.each?first:roll<PAIR.each*2?second:null;
 if(!model){
  const other=pool.filter(c=>c.id!==first.id&&c.id!==second.id);
  model=other[random(0,other.length)];
 }
 const level=random(1,Math.min(30,garageLevel(mine.xp))+1);
 return {id:model.id,name:model.name,image:model.image,level,xp:garageXpForLevel(level)};
}

export function validPairDraw(output,own,other){
 const model=pairModel(output?.id);
 return !!model&&model.id===output.id&&model.name===output.name&&model.image===output.image&&
  (pool.includes(model)||[own.id,other.id].includes(model.id))&&Number.isSafeInteger(output.level)&&
  output.level>=1&&output.level<=Math.min(30,garageLevel(own.xp))&&output.xp===garageXpForLevel(output.level);
}

// Both templates, the charge, job ID and resulting car must agree with
// the original start action and the completion saved in this transaction.
export function validPairBuild({account,job,completion,detail,receipt,cars,startResult,now,rules,version}){
 const {inputSnapshot:input,afterCost:after,pair,output}=detail,jobId=job.job_id;
 const boot=startResult?.workshop?.activeResearch;
 const [car,...duplicates]=cars.filter(c=>c.instanceId===completion.output_instance_id);
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 return job.recipe_id===PAIR.id&&job.ready_at===job.started_at+PAIR.durationMs&&
  job.completed_at===completion.created_at&&job.completed_at>=job.ready_at&&job.completed_at<=now&&
  detail.startedAt===job.started_at&&detail.readyAt===job.ready_at&&detail.account===account&&
  detail.recipeId===PAIR.id&&detail.jobId===jobId&&detail.rulesVersion===version&&detail.reward===null&&
  same(detail.cost,PAIR.cost)&&input?.starterClaimed===true&&Number.isSafeInteger(input.carCount)&&
  input.carCount>0&&input.carCount<rules.maxCars&&Number.isSafeInteger(input.energy)&&
  input.energy>=PAIR.cost.energy&&after?.energy===input.energy-PAIR.cost.energy&&
  Number.isSafeInteger(input.wrenches)&&input.wrenches>=0&&after.wrenches===input.wrenches&&
  Number.isSafeInteger(input.coins)&&input.coins>=0&&after.coins===input.coins&&after.garageXp===input.garageXp&&
  detail.startedVersion===input.workshopVersion+1&&startResult?.workshop?.version===detail.startedVersion&&
  boot?.jobId===jobId&&boot.recipeId===PAIR.id&&same(boot.pair,pair)&&
  startResult.garage.energy===after.energy&&startResult.garage.wrenches===after.wrenches&&
  startResult.garage.xp===after.garageXp&&startResult.profile.coins===after.coins&&
  startResult.garage.cars.length===input.carCount&&pair?.owner&&pair.owner!==account&&
  pair.instanceId===input.car.instanceId&&pairModel(input.car.id)?.id===pair.ownId&&
  pairModel(pair.hostId)&&pair.hostCarId&&detail.sourceCarId===pair.ownId&&
  [startResult.garage.cars,cars].every(list=>list.some(c=>c.instanceId===pair.instanceId&&c.id===input.car.id))&&
  validPairDraw(output,input.car,{id:pair.hostId})&&car&&!duplicates.length&&car.id===output.id&&
  car.name===output.name&&car.xp===output.xp&&car.instanceId!==pair.instanceId&&car.sourceCarId===pair.ownId&&
  car.receivedAt===job.completed_at&&car.researchJobId===jobId&&car.rulesVersion===version&&
  receipt.receiptId===completion.receipt_id&&receipt.account===account&&receipt.jobId===jobId&&
  receipt.recipeId===PAIR.id&&receipt.outputInstanceId===car.instanceId&&receipt.createdAt===job.completed_at&&
  receipt.rulesVersion===version&&receipt.reward===null&&same(receipt.cost,PAIR.cost)&&
  same(receipt.output,{...car,image:output.image})&&same(detail.researchCompletion,receipt);
}
