// The July treasure guide gives the first place, cost, duration and return
// to storage. The four gift categories and diamond values come from August.
// This predictable rotation, quantities and the fruit are local rules.
import {ApiError} from './auth.mjs';
import {drawSummerEgg} from './summer-eggs.mjs';
import {SPIRIT_RULES as R,SPIRIT_BY_ID,spiritPortrait} from './spirit-catalog.mjs';
import {grantMedicines} from './spirit-medicines.mjs';

const cost=2,durationMs=20*60*1000;
const route=Object.freeze([
 {kind:'medicine',id:'spring',name:'蓝泉水',count:1,diamonds:20},
 {kind:'coins',name:'盒币',count:5,diamonds:10},
 {kind:'experience',id:'fruit',name:'精灵经验果',count:1,diamonds:50},
 {kind:'egg',id:'seedBaby',name:'种子娃娃蛋',count:1,diamonds:200}
].map(Object.freeze));
const fail=(code,message)=>{throw new ApiError(409,'WETLAND_'+code,message);};
const qty=value=>{
 if(value==null)return 0;
 if(!Number.isSafeInteger(value)||value<0)fail('STOCK','寻宝库存异常，请重新读取。');
 return value;
};
const next=data=>route[qty(data.wetlandCount)%route.length];
export const isAway=(data,id)=>!!data.wetland?.members.some(m=>m.instanceId===id);
export const holdsEgg=data=>data.wetland?.reward.kind==='egg';
export function wetlandView(data,time){
 const trip=data.wetland,remainingMs=trip&&Math.max(0,trip.readyAt-time);
 const gift=next(data),previous=data.wetlandReceipt;
 const waitingEgg=!!previous?.eggId&&data.eggs.some(e=>e.eggId===previous.eggId&&e.id===previous.reward.id);
 // No client gets to choose the loot or working clock.
 return {name:'干巴巴湿地',scene:'7',cost,durationMs,maxPets:4,compass:{itemId:'16011',count:qty(data.compasses)},
   fruits:qty(data.treasureFruit),xp:R.trainXp,levelCap:R.maxLevel,route,next:gift,
   summer:!trip&&gift.kind==='egg',waitingEgg,
   active:trip?{id:trip.id,server:trip.server,startedAt:trip.startedAt,readyAt:trip.readyAt,
     members:trip.members,reward:trip.reward,remainingMs,ready:remainingMs===0}:null,
   receipt:previous??null,fed:data.fruitReceipt??null};
}
export function wetlandAction({profile,pets,task,bag:data},body,time,tools){
 const {reserveSpace,egg,addXp,uuid,recordSceneStep,diamonds}=tools;
 const party=profile.inventory.spirits;
 function available(id){
   const p=pets.find(pet=>pet.instanceId===id);
   const row=party.find(pet=>pet.instanceId===id);
   if(!p||p.reason||row?.location!=='bag')fail('PET','请选择随身背包里空闲、有体力的精灵。');
   return row;
 }
 if(body.action==='depart'){
   if(data.wetland)fail('ACTIVE','有一队精灵正在寻宝，请先把它们接回来。');
   const rows=body.instanceIds.map(available),stock=qty(data.compasses);
   if(stock<cost)fail('COMPASS','需要 2 个指南针，可以先去试炼场闯关。');
   let reward=next(data);
   const summer=body.eggPool==='summer';
   if(summer&&reward.kind!=='egg')fail('POOL','本次宝藏不是精灵蛋，请按宝藏说明查看轮换。');
   if(reward.kind==='egg')reserveSpace(profile,data);
   // Choose once, at departure. The stored gift is immutable even when
   // another activity uses the same pool while the party is away.
   if(summer){
     const id=drawSummerEgg();
     reward={...reward,id,name:SPIRIT_BY_ID.get(id).name+'蛋',pool:'summer'};
   }
   const members=rows.map(row=>({
     id:row.id,instanceId:row.instanceId,name:row.name,image:spiritPortrait(row),level:row.level
   }));
   data.wetland={id:uuid(),server:profile.server,startedAt:time,readyAt:time+durationMs,task,members,reward};
   data.compasses=stock-cost;
   for(const row of rows){
     row.location='expedition';
     if(row.instanceId===profile.spiritInstance){profile.spirit=null;profile.spiritInstance=null;}
     if(row.instanceId===data.preferred)data.preferred=null;
   }
   return;
 }
 if(body.action==='feedFruit'){
   const row=available(body.instanceId),stock=qty(data.treasureFruit);
   if(!stock)fail('EMPTY','没有可用的精灵经验果了。');
   if(row.level>=R.maxLevel)fail('LEVEL','这只精灵已满级，未消耗经验果。');
   data.treasureFruit=stock-1;
   const levels=addXp(row,R.trainXp);
   data.fruitReceipt={id:body.requestId,instanceId:row.instanceId,name:row.name,xp:R.trainXp,
     levels,level:row.level,remaining:data.treasureFruit,at:time};
   return;
 }
 const trip=data.wetland;
 if(body.action!=='collect'||!trip||trip.id!==body.tripId)fail('TRIP','这次寻宝已变化，请重新读取。');
 if(profile.server!==trip.server)fail('SERVER','请回到出发时的 '+trip.server+' 号站台领取。');
 if(time<trip.readyAt)fail('EARLY','精灵还在寻找宝藏，请稍后再来。');
 for(const member of trip.members){
   const row=party.find(p=>p.instanceId===member.instanceId&&p.id===member.id);
   if(row?.location!=='expedition')fail('MEMBER','寻宝精灵与出发记录不符，请重新读取。');
   row.location='storage';
 }
 // Release the reserved egg slot only inside the same transaction as the
 // grant. A failed inventory, task or score write restores the whole trip.
 delete data.wetland;
 const {reward:r}=trip;
 const receipt={id:trip.id,server:trip.server,startedAt:trip.startedAt,readyAt:trip.readyAt,
   collectedAt:time,members:trip.members,reward:r};
 if(r.kind==='medicine')grantMedicines(data,[r]);
 else if(r.kind==='coins')profile.coins=qty(qty(profile.coins)+r.count);
 else if(r.kind==='experience')data.treasureFruit=qty(qty(data.treasureFruit)+r.count);
 else if(r.kind==='egg')receipt.eggId=egg(profile,data,r.id,false,'manual').eggId;
 else fail('GIFT','宝藏记录不完整，请重新读取。');
 data.wetlandCount=qty(qty(data.wetlandCount)+1);
 const score=diamonds?.award(profile.account,'treasure',trip.id,time,r.diamonds);
 if(score)receipt.sports=score;
 receipt.advanced=!!task&&task===trip.task&&recordSceneStep(profile,'spiritTreasure',trip.id,trip.startedAt);
 data.wetlandReceipt=receipt;
}
