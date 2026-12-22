import {ApiError} from './auth.mjs';

// E1 08:10, 08:19, 08:55, 17:11: bottle colours, quantities and a +20 capsule.
// Names, other effects and starter distribution are local gameplay rules.
const medicines=[
  ['leaf','青草露',20,0,'leaf-v1.svg'],
  ['spring','蓝泉水',0,15,'spring-v1.svg'],
  ['vitality','精灵活力瓶',40,20,'pink-bottle-native-v1.png'],
  ['lemon','柠檬味胶囊',20,0,'lemon-v1.svg'],
  ['berry','草莓味胶囊',40,0,'berry-v1.svg'],
  // config.xml 20001–20003 are all called 宠物糖果. Flavours and modest
  // recovery values distinguish the three local play rewards.
  ['20001','宠物糖果·甜橙',15,0,'candy-20001.svg'],
  ['20002','宠物糖果·薄荷',0,12,'candy-20002.svg'],
  ['20003','宠物糖果·星光',10,8,'candy-20003.svg'],
  ['mousse','又一喜慕丝',70,70,'mousse.svg'],
  ['kaleidoscope','又一喜万花筒',80,80,'kaleidoscope.svg'],
  // July gift names in 7k7k 500583. Per-item effects are local.
  ['summerPower','强力药剂',60,30,'summerPower.svg'],
  ['summerNutrition','小型营养药剂',30,15,'summerNutrition.svg'],
  ['summerFruit','天然果味胶囊',30,0,'summerFruit.svg'],
  ['summerJuice','天然果味饮料',0,25,'summerJuice.svg']
].map(([id,name,hp,mp,file])=>({
  id,name,hp,mp,image:'/legacy/UI/spirit-learning/'+file,
  description:[hp&&'HP +'+hp,mp&&'MP +'+mp].filter(Boolean).join('，')+'。在精灵背包或单人战斗中使用。'
}));
export const SUMMER_KIT=kit({summerPower:1,summerNutrition:1,summerFruit:1,summerJuice:1});
export const LESSON_KIT=kit({leaf:3,spring:3});
export const TASK_KIT=kit({vitality:1});
export const STARTER_KIT=kit({lemon:1,berry:1});

function kit(counts){
  return Object.freeze(medicines.filter(m=>Number.isSafeInteger(counts?.[m.id])&&counts[m.id]>0)
    .map(m=>Object.freeze({...m,count:counts[m.id]})));
}
export function medicineName(id){return medicines.find(row=>row.id===id)?.name;}
export function medicineRows(data){return kit(data?.medicines);}
export function grantMedicines(data,items){
  data.medicines??={};
  for(const {id,count} of items){
    const prior=data.medicines[id]??0;
    if(!Number.isSafeInteger(prior)||prior<0||!Number.isSafeInteger(prior+count))
      throw new ApiError(409,'MEDICINE_LIMIT','药品数量异常，本次未发放');
    data.medicines[id]=prior+count;
  }
  return items;
}
export function useMedicine(data,target,id){
  const medicine=medicines.find(m=>m.id===id);
  if(!medicine)throw new ApiError(400,'MEDICINE_UNKNOWN','请选择精灵药品');
  const count=data.medicines?.[id];
  if(!Number.isSafeInteger(count)||count<1)throw new ApiError(409,'MEDICINE_EMPTY','这件道具已经用完了');
  const hp=Math.max(0,Math.min(medicine.hp,target.stats.maxHp-target.hp));
  const mp=Math.max(0,Math.min(medicine.mp,target.stats.maxMp-target.mp));
  if(!(hp>0||mp>0))throw new ApiError(409,'MEDICINE_FULL','当前不需要恢复，未消耗道具');
  target.hp+=hp;target.mp+=mp;
  data.medicines[id]--;
  return {id,name:medicine.name,hp,mp,remaining:count-1};
}
