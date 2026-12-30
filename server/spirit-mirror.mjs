// Six rooms contain real type=11 keys; the three later city echoes are
// puzzle-only. Opponent assignments, scaling and first-clear rewards are local.
import {mirrors} from './echoes.mjs';
import {SPIRIT_BY_ID,spiritStats,spiritHours,spiritQuote,spiritRecordedRate} from './spirit-catalog.mjs';
import {grantMedicines,medicineName,TASK_KIT} from './spirit-medicines.mjs';
import {ApiError} from './auth.mjs';

const rivals={
  mirrorWetland:['seedBaby','dropBaby','numbMonkey','seedBaby','thunderMice','teddyBear'],
  mirrorOasis:['dropBaby','thunderMice','seedBaby','numbMonkey','dropBaby','iceCone'],
  mirrorVolcano:['numbMonkey','seedBaby','teddyBear','thunderMice','numbMonkey','teddyBear'],
  mirrorDitch:['dropBaby','iceCone','thunderMice','seedBaby','dropBaby','luckyCat'],
  mirrorBeach:['seedBaby','numbMonkey','dropBaby','iceCone','thunderMice','luckyCat'],
  reverseBlackHole:['teddyBear','iceCone','luckyCat']
};
// The June 5 combat guide says XP varies by enemy. Its table has not
// survived as text. These local amounts apply to new first wins only.
const experience=Object.freeze({
  seedBaby:12,dropBaby:14,numbMonkey:16,thunderMice:18,teddyBear:20,iceCone:22,luckyCat:24
});
const previousXp=12;
// July 27: a harder enemy improves the odds of getting that species' egg.
// The distribution and the four elemental medicines are local choices.
const chances=Object.freeze({eggBase:10,medicine:30,minutes:30});
const medicines={wood:'leaf',fire:'berry',water:'spring',thunder:'lemon'};
function earnedEgg(record){
  return record?.drop?.kind==='egg'?record.drop:record?.hunt?.drop;
}
function bonus(id,level,hunt=false){
  const row=SPIRIT_BY_ID.get(id),med=medicines[row.element];
  return {eggChance:chances.eggBase+level,medicineChance:hunt?0:chances.medicine,
    egg:{kind:'egg',id,name:(id==='numbMonkey'?'呆呆猴':row.name)+'蛋',hatchMs:chances.minutes*60000},
    ...(!hunt&&{medicine:{kind:'medicine',id:med,name:medicineName(med)}})};
}
function draw(data,f,random,deposit){
  const offer=f.mirror.bonus;
  if(!offer)return {}; // in progress before this feature
  const roll=random(0,100);
  if(roll<offer.eggChance){
    const eggId=deposit(offer.egg);
    return {drop:{...offer.egg,...(eggId?{eggId}:{pending:true})}};
  }
  if(roll<offer.eggChance+offer.medicineChance){
    grantMedicines(data,[{id:offer.medicine.id,count:1}]);
    return {drop:{...offer.medicine}};
  }
  return {drop:null};
}
const defeat={wood:'fire',fire:'water',water:'thunder',thunder:'wood'};
const fields=new Map();
const spots=new Map();
for(const mirror of mirrors){
  const {scene,name,keys}=mirror,ids=rivals[scene];
  if(!ids)continue;
  if(ids.length!==keys.length)throw Error('Mirror roster does not match '+scene);
  const entries=keys.map((key,i)=>{
    const {id,name,element}=SPIRIT_BY_ID.get(ids[i]);
    if(!Number.isSafeInteger(experience[id]))throw Error('Missing mirror XP');
    const entry=Object.freeze({key,id,name,element,weak:defeat[element],number:i+1,firstXp:experience[id]});
    if(spots.has(key))throw Error('Duplicate mirror point');
    spots.set(key,entry);return entry;
  });
  fields.set(scene,{scene,name,entries});
}
function wins(data){return new Set((data.mirrorWins||[]).filter(key=>spots.has(key)));}
// The map needs only the keys, not a second profile or a battle transcript.
export function mirrorIntel(data){
  const cleared=[...wins(data)];
  const f=data.fight,gate=f?.status==='active'&&f.mode==='mirror'&&f.mirror;
  const active=gate&&fields.get(gate.scene)?.entries.some(row=>row.key===gate.key)
    ?{key:gate.key,server:gate.server}:null;
  return {cleared,active,total:spots.size};
}
export function mirrorView(data,scene,time){
  const field=fields.get(scene);
  if(!field)return undefined;
  const done=wins(data),window=spiritHours(time);
  const next=time<window.start?window.start:time<window.end?window.end:window.start+86400000;
  const refreshAt=window.june?Math.min(next,time<window.june.start?window.june.start:window.june.end):next;
  const f=data.fight,active=f?.status==='active'&&f.mode==='mirror'&&f.mirror?.scene===scene?f.mirror:null;
  const entries=field.entries.map(row=>{
    const won=done.has(row.key);
    const earnedXp=won?(data.mirrorRewards?.[row.key]?.xp??previousXp):0;
    const record=won?data.mirrorRewards?.[row.key]:undefined;
    const playing=active?.key===row.key;
    const xpRate=won?record?.xpRate??1:playing?active.xpRate??1:window.active?2:1;
    const xp=won?0:playing?(active.xp??previousXp):row.firstXp*xpRate;
    const {drop,hunt}=record||{};
    const canHunt=won&&!earnedEgg(record);
    const eligible=!won&&(active?.key!==row.key||!!active.bonus);
    const xpEvent=won?record?.xpEvent:playing?active.xpEvent:undefined;
    return {...row,won,xp,xpRate,...(xpEvent&&{xpEvent}),earnedXp,eligible,medicine:medicineName(medicines[row.element]),
      canHunt,...(hunt&&{hunt}),...(drop!==undefined&&{drop})};
  });
  const earnedXp=entries.reduce((n,e)=>n+e.earnedXp,0),remainingXp=entries.reduce((n,e)=>n+e.xp,0);
  return {scene,name:field.name,partyVersion:1,chances,double:window.active,refreshAt,total:spots.size,won:done.size,earnedXp,remainingXp,entries};
}
export function mirrorAdvantage(f){
  return SPIRIT_BY_ID.get(f.player.id).element===spots.get(f.mirror.key).weak;
}
export function requireMirror(profile,live,where,party){
  const scene=where?.scene;
  if(!fields.has(scene)||!live||live.scene!==scene||profile.scene!==scene||
    live.server!==where.server||profile.server!==where.server||
    party&&(party.scene!==scene||party.server!==where.server||!Number.isSafeInteger(where.server)||
      where.server<1||where.server>120||live.owner||profile.visitOwner||live.teamId||profile.visitTeamId))
    throw new ApiError(409,'MIRROR_ROOM','请回到原站台的镜像场景，等房间连接好再挑战。');
  if(live.spiritInteraction)throw new ApiError(409,'SPIRIT_BUSY','请先结束精灵互动。');
}
export function openMirror(profile,live,data,row,key,startedAt,allowRepeat=false,hunt=false,party){
  const {server,scene}=profile;
  requireMirror(profile,live,profile,party);
  const gate=fields.get(scene).entries.find(e=>e.key===key);
  if(!gate)throw new ApiError(400,'MIRROR_POINT','请选择本场景的精灵光点。');
  const repeat=wins(data).has(key);
  if(party&&(repeat||hunt))throw new ApiError(409,'MIRROR_PARTY','轮换只开放给还未战胜的镜像光点。');
  if(hunt&&(!repeat||earnedEgg(data.mirrorRewards?.[key])))
    throw new ApiError(409,'MIRROR_HUNT','只有已经战胜、还没获得精灵蛋的光点可以寻蛋。');
  if(repeat&&!allowRepeat&&!hunt)throw new ApiError(409,'MIRROR_CLEARED','这里的邪恶精灵已被打败。');
  const {id,name,number,weak}=gate,stats=spiritStats(id,row.level);
  const quote=spiritQuote(startedAt);
  stats.maxHp=Math.round(stats.maxHp*(.87+.035*number));
  stats.attack=Math.round(stats.attack*(.76+.04*number));
  return {
    ...(party&&{party}),
    mirror:{scene,server,key,number,...(repeat?{xp:0,repeat:true}:{xp:gate.firstXp*quote.xpRate,...quote}),
      ...(hunt&&{hunt:true}),...((!repeat||hunt)&&{bonus:bonus(id,row.level,hunt)}),
      advantage:SPIRIT_BY_ID.get(row.id).element===weak},
    enemy:{id,name,level:row.level,stats,hp:stats.maxHp,mp:stats.maxMp}
  };
}
export function winMirror(data,f,earn,random,deposit){
  const {scene,key}=f.mirror;
  const view=mirrorView(data,scene,f.endedAt),point=view?.entries.find(g=>g.key===key);
  if(!point||point.won!==!!f.mirror.repeat||point.id!==f.enemy.id||f.status!=='won')
    throw new ApiError(409,'MIRROR_RESULT','镜像战斗进度已改变，请刷新。');
  if(f.mirror.hunt){
    if(!point.canHunt||!f.mirror.bonus||f.mirror.bonus.medicineChance!==0||f.mirror.bonus.egg.id!==point.id)
      throw new ApiError(409,'MIRROR_HUNT','寻蛋进度已改变，请重新读取光点。');
    // One saved counter per point. Never rewrite the original drop or XP.
    data.mirrorRewards??={};
    const record=data.mirrorRewards[key]??={xp:point.earnedXp};
    const {drop}=draw(data,f,random,deposit);
    const wins=(record.hunt?.wins??0)+1;
    record.hunt={wins,level:f.enemy.level,drop};
    f.reward={xp:0,levels:0,bottle:false,hunt:true,wins,drop,won:view.won,total:view.total};
    return;
  }
  if(f.mirror.repeat){
    f.reward={xp:0,levels:0,bottle:false,repeat:true,won:view.won,total:view.total};
    return;
  }
  // Older in-flight fights have no frozen quote. Their 12 XP remain
  // intact even if the same species earns a different amount today.
  const {xp=previousXp,xpRate}=f.mirror;
  // Untimed species quotes predate the August event. A restored battle
  // keeps that quote even when its timestamp falls inside today's window.
  const timed=xpRate!==undefined,rate=spiritRecordedRate(f.startedAt,f.mirror);
  if(timed?(!rate||xpRate!==rate||f.mirror.xp!==point.firstXp*rate):
     f.mirror.xpEndsAt!==undefined||f.mirror.xpEvent!==undefined||f.mirror.xp!==undefined&&xp!==point.firstXp)
    throw new ApiError(409,'MIRROR_REWARD','光点经验与开战信息不符。');
  const done=wins(data);
  done.add(key);
  const bottle=view.entries.every(entry=>done.has(entry.key));
  if(bottle)grantMedicines(data,TASK_KIT);
  data.mirrorWins=[...done];
  data.mirrorRewards??={};
  const extra=draw(data,f,random,deposit);
  // The quote belongs to the whole battle. Only actual XP goes in the mirror register.
  const gain=earn(xp);
  const receipt={xp:gain.xp,...(timed&&{xpRate}),...(f.mirror.xpEvent&&{xpEvent:f.mirror.xpEvent}),...extra};
  data.mirrorRewards[key]=receipt;
  f.reward={...receipt,...gain,bottle,won:done.size,total:view.total};
}
// An egg reserved at a full warehouse belongs to this point until delivery.
// The receipt outlives the egg, even after incubation or release.
export function collectMirrorEgg(profile,live,data,key,deposit){
  requireMirror(profile,live,profile);
  const point=fields.get(profile.scene).entries.find(e=>e.key===key);
  const drop=point&&wins(data).has(key)&&earnedEgg(data.mirrorRewards?.[key]);
  if(drop?.kind!=='egg'||drop.id!==point.id)
    throw new ApiError(409,'MIRROR_EGG','这个光点没有留下精灵蛋。');
  if(drop.eggId)return {replayed:true,point:key,drop};
  if(!drop.pending)throw new ApiError(409,'MIRROR_EGG','请重新读取光点进度。');
  const eggId=deposit(drop);
  if(!eggId)throw new ApiError(409,'SPIRIT_CAPACITY','请先腾出一个精灵仓库位置。蛋会留在原光点。');
  delete drop.pending;
  drop.eggId=eggId;
  if(data.fight?.mirror?.key===key&&data.fight.reward?.drop?.pending)data.fight.reward.drop={...drop};
  return {replayed:false,point:key,drop};
}
