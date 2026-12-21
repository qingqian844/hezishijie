// Six rooms contain real type=11 keys; the three later city echoes are
// puzzle-only. Opponent assignments, scaling and first-clear rewards are local.
import {mirrors} from './echoes.mjs';
import {SPIRIT_BY_ID,spiritStats} from './spirit-catalog.mjs';
import {grantMedicines,TASK_KIT} from './spirit-medicines.mjs';
import {ApiError} from './auth.mjs';

const rivals={
  mirrorWetland:['seedBaby','dropBaby','numbMonkey','seedBaby','thunderMice','teddyBear'],
  mirrorOasis:['dropBaby','thunderMice','seedBaby','numbMonkey','dropBaby','iceCone'],
  mirrorVolcano:['numbMonkey','seedBaby','teddyBear','thunderMice','numbMonkey','teddyBear'],
  mirrorDitch:['dropBaby','iceCone','thunderMice','seedBaby','dropBaby','luckyCat'],
  mirrorBeach:['seedBaby','numbMonkey','dropBaby','iceCone','thunderMice','luckyCat'],
  reverseBlackHole:['teddyBear','iceCone','luckyCat']
};
const defeat={wood:'fire',fire:'water',water:'thunder',thunder:'wood'};
const fields=new Map();
const spots=new Map();
for(const mirror of mirrors){
  const {scene,name,keys}=mirror,ids=rivals[scene];
  if(!ids)continue;
  if(ids.length!==keys.length)throw Error('Mirror roster does not match '+scene);
  const entries=keys.map((key,i)=>{
    const {id,name,element}=SPIRIT_BY_ID.get(ids[i]);
    const entry=Object.freeze({key,id,name,element,weak:defeat[element],number:i+1});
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
export function mirrorView(data,scene){
  const field=fields.get(scene);
  if(!field)return undefined;
  const done=wins(data);
  const entries=field.entries.map(row=>({...row,won:done.has(row.key)}));
  return {scene,name:field.name,total:spots.size,won:done.size,xp:12,entries};
}
export function requireMirror(profile,live,where){
  const scene=where?.scene;
  if(!fields.has(scene)||!live||live.scene!==scene||profile.scene!==scene||
    live.server!==where.server||profile.server!==where.server)
    throw new ApiError(409,'MIRROR_ROOM','请回到原站台的镜像场景，等房间连接好再挑战。');
  if(live.spiritInteraction)throw new ApiError(409,'SPIRIT_BUSY','请先结束精灵互动。');
}
export function openMirror(profile,live,data,row,key,allowRepeat=false){
  const {server,scene}=profile;
  requireMirror(profile,live,profile);
  const gate=fields.get(scene).entries.find(e=>e.key===key);
  if(!gate)throw new ApiError(400,'MIRROR_POINT','请选择本场景的精灵光点。');
  const repeat=wins(data).has(key);
  if(repeat&&!allowRepeat)throw new ApiError(409,'MIRROR_CLEARED','这里的邪恶精灵已被打败。');
  const {id,name,number,weak}=gate,stats=spiritStats(id,row.level);
  stats.maxHp=Math.round(stats.maxHp*(.87+.035*number));
  stats.attack=Math.round(stats.attack*(.76+.04*number));
  return {
    mirror:{scene,server,key,number,...(repeat?{repeat:true}:{}),advantage:SPIRIT_BY_ID.get(row.id).element===weak},
    enemy:{id,name,level:row.level,stats,hp:stats.maxHp,mp:stats.maxMp}
  };
}
export function winMirror(data,f,earn){
  const {scene,key}=f.mirror;
  const view=mirrorView(data,scene),point=view?.entries.find(g=>g.key===key);
  if(!point||point.won!==!!f.mirror.repeat||point.id!==f.enemy.id||f.status!=='won')
    throw new ApiError(409,'MIRROR_RESULT','镜像战斗进度已改变，请刷新。');
  if(f.mirror.repeat){
    f.reward={xp:0,levels:0,bottle:false,repeat:true,won:view.won,total:view.total};
    return;
  }
  const done=wins(data);
  done.add(key);
  const bottle=view.entries.every(entry=>done.has(entry.key));
  if(bottle)grantMedicines(data,TASK_KIT);
  data.mirrorWins=[...done];
  f.reward={xp:view.xp,levels:earn(view.xp),bottle,won:done.size,total:view.total};
}
