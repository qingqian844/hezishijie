// Old scene ids, hall names, the Trial, shop and rescue links survive.
// Element guardians, four seals, tactics and thank-you gift are local rules.
import {ApiError} from './auth.mjs';
import {grantMedicines,TASK_KIT} from './spirit-medicines.mjs';

const halls=Object.freeze({
  trialFire:    {id:'numbMonkey', name:'炎王使者', label:'炎王殿', mark:'火', weak:'dropBaby'},
  trialWater:   {id:'dropBaby', name:'水神使者', label:'水神宫', mark:'水', weak:'thunderMice'},
  trialWood:    {id:'seedBaby', name:'木皇使者', label:'木皇宫', mark:'木', weak:'numbMonkey'},
  trialThunder: {id:'thunderMice', name:'雷神使者', label:'雷神殿', mark:'雷', weak:'seedBaby'}
});
const ids=Object.keys(halls);
export const SANCTUARY=Object.freeze(['spriteTrial',...ids,'trialCave']);
export const trialGuardian=scene=>Object.hasOwn(halls,scene)?halls[scene]:null;
export const isTrainingRoom=scene=>scene==='spiritRoom'||scene==='spriteTrial';

export function requireShrine(p,live,scene,server){
  if(!SANCTUARY.includes(scene)||!live||p.scene!==scene||live.scene!==scene||live.server!==server||
     p.server!==server||live.owner!==p.account||p.visitOwner!==p.account)
    throw new ApiError(409,'SHRINE_LOCATION','请回到开战时自己的试炼地图再操作。');
}
export function rescueView(data){
  const marks=data.rescue?.marks||{};
  return {cleared:ids.filter(key=>marks[key]?.fightId),saved:!!data.rescue?.receiptId||!!data.mino?.rescues};
}
export function winSeal(data,f){
  const scene=f.shrine?.scene,guardian=trialGuardian(scene);
  if(!guardian||f.enemy.id!==guardian.id||f.status!=='won'||f.mode!=='trial')return;
  if(f.shrine?.mino&&!f.shrine.mino.leader)return;
  const book=data.rescue??={marks:{}};
  if(!book.marks[scene]){
    book.marks[scene]={fightId:f.fightId,at:f.endedAt};
    f.shrine.acquired=guardian.mark;
  }
}
export function saveMino(data,now){
  const state=rescueView(data);
  if(data.rescue?.receiptId)return {message:'米诺已经获救，谢谢你回来！',items:[]};
  if(data.mino&&!data.mino.priorReward)throw new ApiError(409,'MINO_ACTIVE','请在营救手册里继续，打败四位头领后再开宝箱。');
  const missing=ids.filter(id=>!state.cleared.includes(id));
  if(missing.length)throw new ApiError(409,'SHRINE_SEALS','还要去'+missing.map(k=>halls[k].label).join('、')+'赢得印记。');
  const items=grantMedicines(data,TASK_KIT);
  data.rescue.receiptId='mino:'+data.rescue.marks.trialFire.fightId;
  data.rescue.savedAt=now();
  return {message:'米诺获救了！精灵活力瓶 ×1 已放入精灵背包。',items};
}
