import {wornMask} from './three-masks.mjs';
import {capacity} from './kunta-durability.mjs';
import {ApiError} from './auth.mjs';
import {KUNTA_RULES as R,KUNTA_ITEM_BY_ID,KUNTA_TEMPER,KUNTA_STARS} from './kunta-catalog.mjs';
const invalid=()=>{throw new ApiError(409,'KUNTA_STATE_INVALID','昆塔装备记录需要修复，请稍后重试');};
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
export function kuntaGrowth(totalXp){
 if(!Number.isSafeInteger(totalXp)||totalXp<0)invalid();let level=1,xp=totalXp;
 while(level<R.maxLevel){const needed=R.xpBase+R.xpPerLevel*(level-1);if(xp<needed)break;xp-=needed;level++;}
 const nextLevelXp=level===R.maxLevel?null:R.xpBase+R.xpPerLevel*(level-1);
 return {level,totalXp,xp:nextLevelXp===null?0:xp,nextLevelXp,xpPercent:nextLevelXp===null?100:Math.floor(xp/nextLevelXp*100)};
}
export function kuntaItemProjection(row,{privateFields=false,equippedSlot=null}={}){
 const template=KUNTA_ITEM_BY_ID.get(row?.item_id??row?.itemId);if(!template)invalid();
 const rank=row.rank??0;
 if(!Number.isSafeInteger(rank)||rank<0||rank>KUNTA_TEMPER.length||rank&&!Object.hasOwn(KUNTA_STARS,template.type))invalid();
 const item=structuredClone(template);
 if(privateFields&&Object.hasOwn(KUNTA_STARS,item.type)){
  const left=row.durability??capacity;
  if(!Number.isSafeInteger(left)||left<0||left>capacity||!left&&equippedSlot!==null)invalid();
  item.durability=left;item.maxDurability=capacity;
 }
 if(rank){
  const {stat,amount}=KUNTA_STARS[item.type];
  item.rank=rank;item.name+=' +'+rank;item.bonuses[stat]+=rank*amount;
  if(item.type==='mask')item.description='基础效果 · '+item.description+'　升星另加 '+rank*amount+' 点体力。';
 }
 return {...item,...(privateFields?{instanceId:row.instance_id??row.instanceId,equippedSlot}:{})};
}
// Pure: validate authority ownership once, count each instance once, and use
// this exact derivation for public stats, NPC turns and accepted v2 duels.
export function deriveKuntaCombat(state,rows,profile){
 if(state?.schemaVersion!==1||state.rulesVersion!==R.version||!Number.isSafeInteger(state.revision)||state.revision<0||!Number.isSafeInteger(state.qualifiedWins)||state.qualifiedWins<0||!Number.isSafeInteger(state.chapterCount)||state.chapterCount<0)invalid();
 const growth=kuntaGrowth(state.totalXp),loadout=state.loadout;
 if(!loadout||!Array.isArray(loadout.auxiliary)||loadout.auxiliary.length!==12||Object.keys(loadout).some(key=>!['weapon','talisman','mask','auxiliary'].includes(key)))invalid();
 const owned=new Map(rows.map(row=>[row.instance_id,row]));if(owned.size!==rows.length)invalid();
 const seen=new Set(),bonus={stamina:0,strength:0,agility:0},privateLoadout={weapon:null,talisman:null,auxiliary:[]},publicLoadout={weapon:null,talisman:null,auxiliary:[]};
 for(const [slot,instanceId]of [['weapon',loadout.weapon],['talisman',loadout.talisman],['mask',loadout.mask??null],...loadout.auxiliary.map((id,index)=>[index,id])]){
  let own=null,pub=null;if(instanceId!==null){const row=owned.get(instanceId),template=KUNTA_ITEM_BY_ID.get(row?.item_id),type=typeof slot==='number'?'auxiliary':slot;
   if(typeof instanceId!=='string'||!row||seen.has(instanceId)||!template||template.type!==type||template.levelReq>growth.level||(typeof slot==='number'&&R.slotUnlockLevels[slot]>growth.level))invalid();
   seen.add(instanceId);own=kuntaItemProjection(row,{privateFields:true,equippedSlot:slot});pub=kuntaItemProjection(row);
   for(const key of Object.keys(bonus))bonus[key]+=own.bonuses[key];
  }
  if(typeof slot==='number'){privateLoadout.auxiliary.push(own);publicLoadout.auxiliary.push(pub);}else{privateLoadout[slot]=own;publicLoadout[slot]=pub;}
 }
 // An equipped Kunta mask takes precedence. A hat helps only while
 // worn and owned, and only at the moment the snapshot is taken.
 const cap=publicLoadout.mask?null:wornMask(profile);
 if(cap)for(const key of Object.keys(bonus))bonus[key]+=cap.bonuses[key];
 const base={stamina:R.base.stamina+R.growth.staminaPerLevel*(growth.level-1),strength:R.base.strength+Math.floor((growth.level-1)/R.growth.strengthEveryLevels),agility:R.base.agility+Math.floor((growth.level-1)/R.growth.agilityEveryLevels)},total=Object.fromEntries(Object.keys(base).map(key=>[key,base[key]+bonus[key]]));
 const combat={...(cap&&{capMask:cap.name}),rulesVersion:R.version,kuntaRevision:state.revision,level:growth.level,stats:{base,bonus,total},maxHp:total.stamina,
  attackDamage:Math.max(1,10+total.strength-6),spinDamage:Math.max(1,14+total.strength-6),wheelDamage:Math.max(1,18+total.strength-6),
  moveSpeed:clamp(180+3*(total.agility-10),150,240),attackCooldownMs:clamp(500-10*(total.agility-10),250,650),equipment:publicLoadout};
 return {growth,combat,privateLoadout,publicLoadout,slots:R.slotUnlockLevels.map((unlockLevel,index)=>({index,unlocked:growth.level>=unlockLevel,unlockLevel,item:publicLoadout.auxiliary[index]}))};
}
