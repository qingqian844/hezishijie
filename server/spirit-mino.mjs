import {ApiError} from './auth.mjs';
import {trialGuardian,requireShrine} from './spirit-sanctuary.mjs';
import {grantMedicines,TASK_KIT} from './spirit-medicines.mjs';

// 5068 110782: four leaders, three attempts per day, chest and escort.
// Box News 61 (2012-12-05) gives four guards and a level 20 leader.
// Scale factors, progress after a loss and the chest item are local rules.
// A rescue in progress keeps its original format until Mino is home.
const dayMs=86400000,shift=28800000;
const dayOf=time=>Math.floor((time+shift)/dayMs)*dayMs-shift;
const halls=['trialFire','trialWater','trialWood','trialThunder'];
const revision=save=>save?save.revision??1:2;
const guards=['小喽喽甲','小喽喽乙','小喽喽丙','小喽喽丁'];
const scales={1:[.55,.75,1],2:[.55,.75,.82,.90,1]};
const total=save=>scales[revision(save)].length;
const leaders=['炎王','水神','木皇','雷神'];
const fail=(code,message)=>{throw new ApiError(409,'MINO_'+code,message);};
const current=(save,time)=>({day:dayOf(time),used:save?.day===dayOf(time)?save.used:0});
const room=scene=>scene==='trialCave'||halls.includes(scene);
// Uncollected seals from a completed practice route must remain redeemable
// even if the player starts a rescue before collecting the original gift.
const priorReward=data=>!data.rescue?.receiptId&&(data.mino?.priorReward??
  halls.every(key=>!!data.rescue?.marks?.[key]?.fightId));
const phase=(save,scene)=>save?.path?.[scene]?.length??0;
function next(save,scene){
  const step=phase(save,scene),index=halls.indexOf(scene);
  if(step>=total(save))return null;
  const boss=leaders[index],leader=step===total(save)-1;
  return {title:leader?boss:boss+'的'+guards[step],leader,
    ...(leader&&revision(save)===2&&{level:20}),
    ...(save?.state==='active'&&{ticket:save.id+'/'+scene+'/'+step})};
}

export function minoView(data,scene,time){
  if(!room(scene))return;
  const save=data.mino,{day,used}=current(save,time);
  const gates=halls.map(key=>{
    const {label,id,mark,weak}=trialGuardian(key);
    return {scene:key,label,id,mark,weak,name:leaders[halls.indexOf(key)],
      count:phase(save,key),total:total(save),next:next(save,key)};
  });
  return {revision:revision(save),day,used,remaining:3-used,resetAt:day+dayMs,id:save?.id??null,state:save?.state??'ready',
    gates,priorReward:priorReward(data),cleared:gates.filter(g=>!g.next).length,saved:save?.rescues??0,
    ...(save?.chest&&{chest:save.chest})};
}

export function minoAction(p,data,body,live,time,uuid,available){
  requireShrine(p,live,'trialCave',p.server);
  const save=data.mino,prior=save?.id??null;
  if(body.server!==p.server||body.confirmed!==true)fail('CONFIRM','请回到当前站台重新确认。');
  if(body.action==='startMino'){
    const {day,used}=current(save,time);
    if(save&&body.day===save.day&&body.used===save.used-1&&body.previous===save.previous)
      return {replayed:true,message:'已经登记了这次营救。'};
    if(day!==body.day||used!==body.used||prior!==body.previous)
      fail('STALE','营救记录已变化，请重新查看机会。');
    if(save&&!['paused','home'].includes(save.state))fail('BUSY','请继续本次营救。');
    if(used>=3)fail('LIMIT','今天的三次机会用完了，明天再来吧。');
    if(data.fight?.status==='active')fail('FIGHT','还有一场精灵战斗没有结束。');
    if(!p.inventory.spirits.some(available))fail('SPIRIT','先准备一只有体力、可以出战的精灵吧。');
    data.mino={id:uuid(),previous:prior,priorReward:priorReward(data),day,used:used+1,state:'active',startedAt:time,
      revision:save?.state==='paused'?revision(save):2,
      path:save?.state==='paused'?save.path:{},rescues:save?.rescues??0};
    return {message:save?.state==='paused'?'接着上次的进度出发！':'营救开始，任选一位头领。'};
  }
  if(!save||prior!==body.id)fail('STALE','请查看这次营救的记录。');
  if(body.action==='openMinoChest'){
    if(save.chest)return {replayed:true,message:'大宝箱已经打开，精灵活力瓶已领过。'};
    if(save.state!=='chest'||halls.some(scene=>phase(save,scene)!==total(save)))
      fail('LOCKED','四位头领还没有全部打败。');
    const medicinesGranted=grantMedicines(data,TASK_KIT);
    save.state='escort';save.chest={id:save.id,openedAt:time,item:'vitality',quantity:1};
    return {medicinesGranted,message:'精灵活力瓶 ×1 已放入精灵背包，送米诺回家吧！'};
  }
  if(save.state==='home')return {replayed:true,message:'已经救出米诺了。'};
  if(!save.chest||save.state!=='escort')fail('CHEST','先打开神奇的大宝箱。');
  save.state='home';save.rescues++;save.returnedAt=time;
  // The classic seal reward stays available to old saves but cannot also
  // be paid for the four marks earned on this rescue.
  if(!data.rescue.receiptId&&!save.priorReward){
    data.rescue.receiptId='mino:'+save.id;data.rescue.savedAt=time;
  }
  return {message:'米诺获救！一起回精灵小屋吧。'};
}

export function minoEnemy(data,scene,ticket,playerLevel){
  const save=data.mino;
  const entry=save?.state==='active'&&halls.includes(scene)&&next(save,scene);
  if(!entry){
    if(ticket!==undefined)fail('ORDER','这场营救已变化，请重新选精灵。');
    return null;
  }
  if(ticket!==entry.ticket)fail('ORDER','请按顺序挑战当前的敌人。');
  const index=phase(save,scene);
  const rule=revision(save);
  return {name:entry.title,scale:scales[rule][index],
    ...(rule===2&&{level:entry.leader?20:Math.min(playerLevel,20)}),
    encounter:{id:save.id,index,leader:entry.leader}};
}

// Only the stored fight can advance a gate. Expiry, retreat and defeat each
// close the attempt once. Finished battles never alter a new rescue.
export function settleMino(data,fight){
  const {scene,mino}=fight.shrine||{};
  if(!mino)return;
  const save=data.mino;
  if(save?.state!=='active'||save.id!==mino.id||mino.index!==phase(save,scene)||
     fight.mode!=='trial'||!halls.includes(scene)||trialGuardian(scene)?.id!==fight.enemy.id||
     mino.index>=total(save)||mino.leader!==(mino.index===total(save)-1)||
     (revision(save)===2&&mino.leader&&fight.enemy.level!==20))
    fail('ORDER','营救进度与当前战斗不一致。');
  if(fight.status!=='won'){
    save.state='paused';return;
  }
  (save.path[scene]??=[]).push(fight.fightId);
  if(halls.every(hall=>phase(save,hall)===total(save)))save.state='chest';
}
