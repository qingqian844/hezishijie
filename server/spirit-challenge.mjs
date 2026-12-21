// The archived August notice specifies the nursery, noon–15:00 and
// a classic egg. Daily rotation, combat tuning and first-win limit are local.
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

export function requireNursery(profile,live,server){
  if(!live||live.scene!=='spiritRoom'||profile.scene!=='spiritRoom'||live.server!==server||
    profile.server!==server||live.owner!==profile.account||(profile.visitOwner||profile.account)!==profile.account)
    throw new ApiError(409,'BOSS_LOCATION','请先回到本人精灵小屋，在原服务器挑战。');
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
