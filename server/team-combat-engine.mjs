import {TEAM_COMBAT_RULES as R} from './team-combat-catalog.mjs';
import {createHash} from 'node:crypto';
const copy=v=>structuredClone(v);
function valid(snapshot){if(!snapshot||!Number.isSafeInteger(snapshot.kuntaRevision)||!Number.isSafeInteger(snapshot.maxHp)||snapshot.maxHp<1||snapshot.maxHp>1000000||!Number.isSafeInteger(snapshot.attackDamage)||snapshot.attackDamage<1||snapshot.attackDamage>1000000||!Number.isSafeInteger(snapshot.stats?.total?.agility))throw new TypeError('Real Kunta combat snapshot required');}
export function applyTeamRelic(snapshot,relic){valid(snapshot);const out=copy(snapshot);if(!relic)return out;
  // A carried relic occupies the weapon slot, so the prior real weapon bonus
  // cannot remain counted a second time. Other owned equipment stays intact.
  const old=out.equipment?.weapon?.bonuses||{};for(const key of ['stamina','strength','agility']){out.stats.bonus[key]-=old[key]||0;out.stats.total[key]-=old[key]||0;}
  const total=out.stats.total;out.maxHp=Math.round(total.stamina*(1+relic.hpPct/100));
  out.attackDamage=Math.round(Math.max(1,10+total.strength-6)*(1+relic.attackPct/100));out.spinDamage=Math.round(Math.max(1,14+total.strength-6)*(1+relic.attackPct/100));out.wheelDamage=Math.round(Math.max(1,18+total.strength-6)*(1+relic.attackPct/100));
  out.moveSpeed=Math.max(150,Math.min(240,180+3*(total.agility-10)));out.attackCooldownMs=Math.max(250,Math.min(650,500-10*(total.agility-10)));
  out.equipment.weapon={itemId:'team-relic:'+relic.id,name:relic.name,type:'weapon',levelReq:1,provenance:'server-membership-derived-original-relic',bonuses:{stamina:0,strength:0,agility:0}};out.teamRelic=copy(relic);return out;
}
// Host duel integration calls this once at the first actual combat tick and
// persists the mutated fighters with its own HP/events transaction. battleId
// must be a server-issued duel ID, never a body field selected for a move.
export function applyTeamRelicDuelOpening(fighter,target,{battleId}={}){
 valid(fighter?.combat);if(!target||!Number.isSafeInteger(fighter.hp)||!Number.isSafeInteger(target.hp)||typeof battleId!=='string'||battleId.length<8)throw new TypeError('Authoritative duel fighters and id required');
 if(fighter.teamRelicOpened||fighter.hp<=0||target.hp<=0)return [];fighter.teamRelicOpened=true;const relic=fighter.combat.teamRelic;if(!relic)return [];
 const index=createHash('sha256').update(battleId+':'+fighter.account).digest().readUInt32BE(0)%2,m=copy(relic.moves[index]),event={type:'teamRelic',account:fighter.account,targetAccount:target.account,moveIndex:index,name:m.name,damage:0,heal:0};
 if(m.type==='dmg'){event.damage=Math.min(target.hp,Math.max(1,Math.round(fighter.combat.attackDamage*(m.mul+m.extraPct/100))));target.hp-=event.damage;}
 else if(m.type==='heal'){event.heal=Math.min(fighter.combat.maxHp-fighter.hp,Math.round(fighter.combat.maxHp*m.pct/100));fighter.hp+=event.heal;}
 else{fighter.teamRelicBuff={remaining:m.turns,base:copy(fighter.combat)};const scale=m.stat==='atk'?1+m.gainPct/100:m.stat==='strength'?1+m.pts*.02:1;for(const k of ['attackDamage','spinDamage','wheelDamage'])fighter.combat[k]=Math.round(fighter.combat[k]*scale);if(m.stat==='strength'||m.stat==='agility'){fighter.combat.stats.total[m.stat]+=m.pts;fighter.combat.stats.bonus[m.stat]+=m.pts;}if(m.stat==='agility'){const a=fighter.combat.stats.total.agility;fighter.combat.moveSpeed=Math.max(150,Math.min(240,180+3*(a-10)));fighter.combat.attackCooldownMs=Math.max(250,Math.min(650,500-10*(a-10)));}event.buff=copy(m);}
 return [event];
}
export function consumeTeamRelicDuelTurn(fighter){if(!fighter?.teamRelicBuff)return false;if(--fighter.teamRelicBuff.remaining>0)return false;fighter.combat=fighter.teamRelicBuff.base;fighter.teamRelicBuff=null;return true;}
export function simulateTeamWar(rosters,seed){if(!Array.isArray(rosters)||rosters.length!==2||rosters.some(r=>!Array.isArray(r)||r.length>R.teamMax)||!Number.isSafeInteger(seed)||seed<1||seed>0xffffffff)throw new TypeError('Invalid authoritative war input');
 let rng=seed>>>0;const random=()=>{rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;return (rng>>>0)/4294967296;};const seen=new Set();
 const sides=rosters.map((list,side)=>list.map(entry=>{valid(entry.snapshot);if(!entry.account||seen.has(entry.account))throw new TypeError('Duplicate fighter');seen.add(entry.account);return {account:entry.account,name:entry.name,side,snapshot:copy(entry.snapshot),hp:entry.snapshot.maxHp,opened:false,buff:null};}));
 const positions=[0,0],events=[];let round=0;
 const current=side=>sides[side][positions[side]],damage=f=>Math.max(1,Math.round(f.snapshot.attackDamage*(f.buff?.stat==='atk'?1+f.buff.gainPct/100:f.buff?.stat==='strength'?1+f.buff.pts*.02:1))),agility=f=>f.snapshot.stats.total.agility+(f.buff?.stat==='agility'?f.buff.pts:0);
 function hit(f,target,amount,type,extra={}){const actual=Math.min(target.hp,amount);target.hp-=actual;events.push({round,type,account:f.account,target:target.account,damage:actual,hp:target.hp,...extra});}
 function opening(f,target){if(f.opened)return;f.opened=true;const relic=f.snapshot.teamRelic;if(!relic)return;const moveIndex=random()<.5?0:1,m=relic.moves[moveIndex];if(m.type==='dmg')hit(f,target,Math.max(1,Math.round(damage(f)*(m.mul+m.extraPct/100))),'relic',{moveIndex,name:m.name});else if(m.type==='heal'){const amount=Math.min(f.snapshot.maxHp-f.hp,Math.round(f.snapshot.maxHp*m.pct/100));f.hp+=amount;events.push({round,type:'relicHeal',account:f.account,heal:amount,hp:f.hp,moveIndex,name:m.name});}else{f.buff=copy(m);events.push({round,type:'relicBuff',account:f.account,moveIndex,name:m.name,stat:m.stat,turns:m.turns});}}
 while(current(0)&&current(1)&&round<R.maxRounds){round++;const a=current(0),b=current(1),order=agility(a)===agility(b)?(random()<.5?[a,b]:[b,a]):agility(a)>agility(b)?[a,b]:[b,a];
  for(const f of order){const target=f.side? a:b;if(f.hp<=0||target.hp<=0)continue;opening(f,target);if(target.hp>0)hit(f,target,damage(f),'attack');if(f.buff&&--f.buff.turns<=0)f.buff=null;}
  for(let side=0;side<2;side++)if(current(side)?.hp===0){events.push({round,type:'knockout',account:current(side).account,side});positions[side]++;}
 }
 const remaining=sides.map(list=>list.reduce((sum,f)=>sum+f.hp,0)),winner=rosters.some(r=>!r.length)?null:!current(0)&&!current(1)?null:!current(0)?1:!current(1)?0:remaining[0]===remaining[1]?null:remaining[0]>remaining[1]?0:1;
 return {version:R.version,seed,rounds:round,winner,reason:round>=R.maxRounds?'round-cap':rosters.some(r=>!r.length)?'empty-roster':'knockout',events,fighters:sides.map(list=>list.map(({account,name,hp,snapshot})=>({account,name,hp,maxHp:snapshot.maxHp,kuntaRevision:snapshot.kuntaRevision}))),remaining};
}
