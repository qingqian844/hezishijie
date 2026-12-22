// 2012-06-05: change fighters in combat or after a knockout; split XP by
// damage, with no XP for fallen spirits. Swapping without a counter, the
// existing 15 XP pool, roster lock and integer rounding are local rules.
import {ApiError} from './auth.mjs';
import {SPIRIT_RULES as R,SPIRIT_BY_ID,spiritStats,spiritLevel} from './spirit-catalog.mjs';
import {isTrainingRoom} from './spirit-sanctuary.mjs';

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const whole=n=>Number.isSafeInteger(n)&&n>=0;
const fail=(code,message)=>{throw new ApiError(409,'PARTY_'+code,message);};
export function inParty(f,id){
 return f?.party?.members.some(m=>m.instanceId===id)===true;
}
export function requirePartyRoom(profile,live,{server,scene}){
 if(!isTrainingRoom(scene)||!Number.isSafeInteger(server)||server<1||server>120||profile.server!==server||profile.scene!==scene||!live||live.scene!==scene||
    live.server!==server||live.owner!==profile.account||(profile.visitOwner||profile.account)!==profile.account||
    live.teamId||profile.visitTeamId||live.spiritInteraction)
  fail('ROOM','请在原站台、自己的精灵小屋或试炼场继续轮换试炼。');
}
function face(m){
 const {id,name,level,stats,hp,mp,skills}=m;
 return {id,name,level,stats,hp,mp,skills};
}
export function openParty(profile,first,ids,available,skills){
 const rows=profile.inventory.spirits.filter(r=>r.location==='bag'&&SPIRIT_BY_ID.has(r.id)&&r.hp>0&&available(r));
 const team=[first,...rows.filter(r=>r.instanceId!==first.instanceId)];
 if(!rows.includes(first)||!Array.isArray(ids)||ids.length<2||ids.length>R.bagSlots||
    ids.some(id=>typeof id!=='string'||!id)||new Set(ids).size!==ids.length||
    !same(ids,team.map(r=>r.instanceId)))fail('ROSTER','可出战的背包精灵已变化，请重新选队。');
 const members=team.map(r=>({...face(r),instanceId:r.instanceId,xp:r.xp,evolution:r.evolution,skills:skills(r),damage:0}));
 return {version:1,scene:profile.scene,server:profile.server,activeId:first.instanceId,members,hits:[]};
}
export function partyRows(profile,f){
 const {members,activeId}=f.party;
 const rows=members.map(m=>{
  const row=profile.inventory.spirits.find(r=>r.instanceId===m.instanceId);
  if(row?.location!=='bag'||row.id!==m.id||row.level!==m.level||row.xp!==m.xp||row.hp!==m.hp||
     row.mp!==m.mp||row.evolution!==m.evolution||!same(row.stats,m.stats))
   fail('CHANGED','队员状态有变化，请结束这一场后重新选队。');
  return row;
 });
 const active=members.find(m=>m.instanceId===activeId);
 if(!active||!same(face(active),f.player))fail('CHANGED','当前参战精灵与队伍不符。');
 return rows;
}
export function canReplace(f){
 return f.party?.members.some(m=>m.instanceId!==f.party.activeId&&m.hp>0)===true;
}
export function replaceFighter(f,nextId){
 if(!f.party||typeof nextId!=='string'||nextId===f.party.activeId)
  fail('SWITCH','请选择另一只可以出战的背包精灵。');
 const next=f.party.members.find(m=>m.instanceId===nextId);
 if(!next||next.hp<=0)fail('SWITCH','这只精灵无法接替战斗。');
 f.player=face(next);f.party.activeId=nextId;f.turn++;
 const event={target:'player',kind:'switch',instanceId:nextId,text:next.name+'接替出战'};
 f.log=[...f.log,{...event,turn:f.turn}].slice(-40);
 return [event];
}
export function updateParty(f,damage){
 const member=f.party.members.find(m=>m.instanceId===f.party.activeId);
 member.hp=f.player.hp;member.mp=f.player.mp;
 if(damage>0){
  member.damage+=damage;
  f.party.hits.push({turn:f.turn,instanceId:member.instanceId,amount:damage});
 }
}

// A KO's damage still counts in the denominator. Never pass that share on
// to a surviving pet. Divide once, then resolve tied fractions in team order.
export function partyReward(f,base,cap){
 const {members}=f.party,den=f.enemy.stats.maxHp*100;
 const shares=members.map((m,index)=>{
  const diff=Math.min(5,Math.max(0,m.level-f.enemy.level));
  const rate=m.hp>0?[100,90,70,50,30,10][diff]:0;
  const raw=base*m.damage*rate;
  return {instanceId:m.instanceId,rate,damage:m.damage,xp:Math.floor(raw/den),raw,index};
 });
 const xp=Math.floor(shares.reduce((sum,s)=>sum+s.raw,0)/den);
 const left=xp-shares.reduce((sum,s)=>sum+s.xp,0);
 const priority=shares.slice().sort((a,b)=>(b.raw%den)-(a.raw%den)||a.index-b.index);
 for(const s of priority.slice(0,left))s.xp++;
 const rewards=shares.map(({raw,index,...s})=>({...s,levels:spiritLevel(members[index].xp+s.xp,cap)-members[index].level}));
 return {coins:base?5:0,xp,levels:rewards.reduce((sum,s)=>sum+s.levels,0),limited:base===0,base,shares:rewards};
}

export function verifyPartyResult({initial,f,input,output,cap,expectedXp,saved,profile}){
 const begin=initial.party,end=f.party,context=f.trialOrigin.context,reward=f.reward;
 if(!begin||!end||begin.version!==1||end.version!==1||f.trialOrigin.party!==1||!expectedXp||
    !isTrainingRoom(context.scene)||begin.scene!==context.scene||end.scene!==begin.scene||
    begin.server!==context.server||end.server!==begin.server||initial.instanceId!==begin.activeId||
    begin.activeId!==begin.members[0].instanceId||begin.hits.length||begin.members.length<2||begin.members.length>R.bagSlots||
    end.members.length!==begin.members.length||new Set(begin.members.map(m=>m.instanceId)).size!==begin.members.length||
    input.members.length!==begin.members.length||output.members.length!==begin.members.length||
    !same(input.members[0],input.spirit)||!same(output.members[0],output.spirit)||
    !same(face(begin.members[0]),initial.player)||initial.enemy.hp!==initial.enemy.stats.maxHp||
    f.enemy.level!==initial.enemy.level||initial.enemy.level!==initial.player.level||
    !same(face(end.members.find(m=>m.instanceId===end.activeId)),f.player)||
    !same(reward,partyReward(f,reward.limited?0:expectedXp,cap)))return false;
 const totals=new Map(begin.members.map(m=>[m.instanceId,0]));
 let turn=0,sum=0;
 for(const hit of end.hits){
  if(!totals.has(hit.instanceId)||!whole(hit.turn)||hit.turn<=turn||!whole(hit.amount)||!hit.amount)return false;
  turn=hit.turn;sum+=hit.amount;totals.set(hit.instanceId,totals.get(hit.instanceId)+hit.amount);
 }
 const last=end.hits.at(-1);
 if(turn!==f.turn||sum!==initial.enemy.hp||last.instanceId!==end.activeId||
    !f.log.some(e=>e.kind==='damage'&&e.turn===turn&&e.target==='enemy'&&e.amount===last.amount))return false;
 return begin.members.every((m,i)=>{
  const id=m.instanceId,n=end.members[i],a=input.members[i],b=output.members[i],share=reward.shares[i];
  const level=spiritLevel(a.xp+share.xp,cap),stats=spiritStats(a.id,level,a.evolution,a.trait);
  if(!id||m.damage!==0||n.damage!==totals.get(id)||!same({...m,hp:n.hp,mp:n.mp,damage:n.damage},n)||
     a.instanceId!==id||m.id!==a.id||m.xp!==a.xp||!whole(m.xp)||m.level!==a.level||a.level!==spiritLevel(a.xp,cap)||
     !whole(m.hp)||!m.hp||m.hp>m.stats.maxHp||!whole(m.mp)||m.mp>m.stats.maxMp||
     !whole(n.hp)||n.hp>n.stats.maxHp||!whole(n.mp)||n.mp>n.stats.maxMp||
     !same(a.stats,m.stats)||!same(a.stats,spiritStats(a.id,a.level,a.evolution,a.trait))||
     a.evolution!==m.evolution||a.location!=='bag'||b.location!=='bag'||a.hp!==n.hp||
     (id!==end.activeId?a.mp!==n.mp:![0,n.skills[0].mp].includes(a.mp-n.mp))||
     b.instanceId!==id||b.id!==m.id||b.trait!==a.trait||b.evolution!==a.evolution||b.xp!==a.xp+share.xp||
     b.level!==level||b.growthRules!==R.provenance||!same(b.stats,stats)||
     b.hp!==(share.levels?stats.maxHp:n.hp)||b.mp!==(share.levels?stats.maxMp:n.mp))return false;
  return !saved||same(saved.inventory.spirits.find(r=>r.instanceId===id),a)&&
   same(profile.inventory.spirits.find(r=>r.instanceId===id),b);
 });
}
