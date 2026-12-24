import {snowModel} from './garage-snow.mjs';
import {classicCar} from './garage-models.mjs';
import {GARAGE_STARTER,ICE_CREAM_CARS,garageCarStats,garageCarLevel} from './garage-catalog.mjs';

// itemList 43000051..70 supplies grades, component order and sources, not
// rates. Local rule: one fixed slot per finish, bound to this car and grade.
const grades=['入门','初级','中级','高级','豪华'];
const slots=['轮胎','车架','电气','引擎','车图纸'];
const apple=car=>[GARAGE_STARTER.car.id,'41000001'].includes(car.id);
export const quality=tier=>tier?grades[tier]:undefined;

export function tuningPlans(data,receipts){
 const starter=data.cars.find(car=>apple(car)&&!car.researchJobId);
 const plans=[];
 for(const car of data.cars){
  const snow=snowModel(car.id);
  if(!snow&&!apple(car)&&!classicCar(car.id)&&!ICE_CREAM_CARS.some(c=>c.id===car.id))continue;
  const tier=car.tuneTier??0,instanceId=car.instanceId;
  if(snow&&snow.tier!==tier||!Number.isInteger(tier)||tier<0||tier>=grades.length)continue;
  const plan={instanceId,tier,current:grades[tier],next:grades[tier+1]??null,parts:[],ready:false};
  plans.push(plan);
  if(!plan.next)continue;
  const rookie=!tier&&(car===starter||!!snow);
  const trained=!!(rookie&&data.lessons?.training&&data.lessons?.racing);
  const count=receipts.find(r=>r.instanceId===instanceId&&r.tier===tier)?.runs??0;
  plan.rookie=rookie;
  plan.finishes=count;
  plan.stats=garageCarStats(garageCarLevel(car.xp),tier+1);
  plan.parts=slots.map((label,i)=>({
   id:String(43000051+tier*5+i),name:plan.next+label,
   source:trained?'新手训练营':i<count?'好友 PK':i===4&&car.diagramTier===tier?'训练':null
  }));
  plan.ready=plan.parts.every(p=>p.source);
 }
 return plans;
}
