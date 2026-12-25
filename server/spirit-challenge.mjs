// The archived August notice specifies the nursery, noon–15:00 and
// a classic egg. Daily rotation, combat tuning and first-win limit are local.
import {awardGymItem} from './spirit-gym-items.mjs';
import {grantMedicines,TASK_KIT} from './spirit-medicines.mjs';
import {ApiError} from './auth.mjs';
import {CLASSICS,SPIRIT_BY_ID,spiritStats} from './spirit-catalog.mjs';

const hour=3600000,dayMs=24*hour;
const counter={wood:'fire',fire:'water',water:'thunder',thunder:'wood'};

export function bossView(data,time){
  const day=Math.floor((time+8*hour)/dayMs);
  const start=day*dayMs+4*hour,end=start+3*hour;
  const pet=CLASSICS[((day%CLASSICS.length)+CLASSICS.length)%CLASSICS.length];
  const claimed=data.bossWin?.day===day;
  return {day,start,end,claimed,id:pet.id,name:pet.name,weak:counter[pet.element]};
}

export function requireNursery(profile,live,server,message='请先回到本人精灵小屋，在原服务器挑战。'){
  if(!live||live.scene!=='spiritRoom'||profile.scene!=='spiritRoom'||live.server!==server||
    profile.server!==server||live.owner!==profile.account||(profile.visitOwner||profile.account)!==profile.account)
    throw new ApiError(409,'BOSS_LOCATION',message);
  if(live.spiritInteraction)throw new ApiError(409,'SPIRIT_BUSY','请先结束精灵互动。');
}

export function openBoss(profile,data,row,time){
  const event=bossView(data,time);
  if(time<event.start||time>=event.end)throw new ApiError(409,'BOSS_TIME','每天北京时间 12:00–15:00 可以挑战首领。');
  if(event.claimed)throw new ApiError(409,'BOSS_CLAIMED','今天已获得老精灵蛋，明天再来吧。');
  const {day,id,name,weak}=event;
  const stats=spiritStats(id,row.level);
  stats.maxHp=Math.floor(stats.maxHp*1.25);
  stats.attack=Math.floor(stats.attack*1.08);
  return {
    boss:{day,server:profile.server,advantage:SPIRIT_BY_ID.get(row.id).element===weak},
    enemy:{id,name:'首领·'+name,level:row.level,stats,hp:stats.maxHp,mp:stats.maxMp}
  };
}

export function winBoss(data,f,makeEgg){
  const event=bossView(data,f.startedAt);
  if(event.claimed||f.boss?.day!==event.day||event.id!==f.enemy.id||f.status!=='won')
    throw new ApiError(409,'BOSS_RESULT','本场挑战记录已变化，请重新读取。');
  const {eggId,id}=makeEgg(event.id);
  data.bossWin={day:event.day,at:f.endedAt,fightId:f.fightId,eggId,id};
  f.reward={eggId,id,name:event.name};
}

// The old announcement names a trial tower but supplies no floor count,
// timer or loot table. The seven-stage route and the weekly reset are local.
const route=Object.freeze(['seedBaby','dropBaby','numbMonkey','thunderMice','teddyBear','luckyCat','iceCone'].map((id,i)=>{
  const {name,element}=SPIRIT_BY_ID.get(id);
  return Object.freeze({id,name,element,floor:i+1,weak:counter[element],xp:12+i*3,bottle:i===2||i===6});
}));
function weekStart(t){
  const day=Math.floor((t+8*hour)/dayMs);
  // Unix day 0 was Thursday. Local Monday 00:00 is Sunday 16:00 UTC.
  return (Math.floor((day+3)/7)*7-3)*dayMs-8*hour;
}
export function towerView(data,t){
  const start=weekStart(t),book=data.towerRun;
  const cleared=book?.start===start?book.cleared:0;
  return {start,resetAt:start+7*dayMs,cleared,record:book?.record||0,floors:route};
}
export function openTower(profile,data,row,time,expected){
  const {start,cleared}=towerView(data,time);
  if(cleared>=route.length)throw new ApiError(409,'SPIRIT_TOWER_DONE','本周已经登顶，下周一再来吧。');
  const gate=route[cleared];
  if(expected.week!==start||expected.floor!==gate.floor)
    throw new ApiError(409,'SPIRIT_TOWER_CHANGED','层数已更新，请刷新试炼之塔。');
  const stats=spiritStats(gate.id,row.level);
  stats.maxHp=Math.round(stats.maxHp*(.85+.08*cleared));
  stats.attack=Math.round(stats.attack*(.77+.06*cleared));
  return {
    tower:{start,floor:gate.floor,server:profile.server,advantage:SPIRIT_BY_ID.get(row.id).element===gate.weak},
    enemy:{id:gate.id,name:gate.name,level:row.level,stats,hp:stats.maxHp,mp:stats.maxMp}
  };
}
export function winTower(data,f,earn){
  const {start,cleared,record}=towerView(data,f.startedAt),gate=route[cleared];
  if(!gate||f.tower?.start!==start||f.tower.floor!==gate.floor||gate.id!==f.enemy.id||f.status!=='won')
    throw new ApiError(409,'SPIRIT_TOWER_RESULT','试炼之塔进度不符，请重新读取。');
  const {floor,xp,bottle}=gate;
  if(bottle)grantMedicines(data,TASK_KIT);
  data.towerRun={start,cleared:floor,record:Math.max(record,floor),fightId:f.fightId,lastWin:f.endedAt};
  const gymDrop=awardGymItem(data,'tower',f.fightId,f.endedAt,floor);
  f.reward={floor,xp,levels:earn(xp),bottle,top:floor===route.length,gymDrop};
}
