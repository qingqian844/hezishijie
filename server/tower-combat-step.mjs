import {invokeSummerCase} from './kunta-summer-case.mjs';
import {invokeFestival} from './kunta-festival.mjs';
// One authoritative normal tower turn. Both the paced action and paid visual
// skip consume the frozen battle's actual stats; this never grants a victory.
// The caller owns transaction, pacing, terminal receipt and reward policy.
export function advanceTowerCombat(b,move,time){
 if(!b||b.status!=='active'||!['attack','defend','focus'].includes(move)||!Number.isSafeInteger(time)||time<0)throw new TypeError('Invalid authoritative tower step');
 let line='',first=false,skill=null;
 const guard=b.target.combat.guard??0;
 if(move==='attack'){
  const critical=b.card?.effect==='crit'&&!b.card.used;
  first=b.card?.effect==='first'&&!b.card.used;
  if(first||critical)b.card.used=true;
  skill=invokeSummerCase(b)??invokeFestival(b);
  const aid=b.mentorAid&&!b.mentorAid.used&&!b.attacks?b.mentorAid:null;
  if(aid){aid.used=true;aid.turn=b.turn+1;}
  const damage=Math.max(1,b.combat.attackDamage-guard)*(critical?2:1)+(skill?.damage??0)+(aid?.power??0);
  b.attacks++;b.enemyHp=Math.max(0,b.enemyHp-damage);line=(critical?'暴击！':first?'抢先出手！':'')+'武器攻击造成'+damage+'点伤害。';
  if(aid)line=aid.skill+' +'+aid.power+'！'+line;
  if(skill)line=skill.skill+'！'+line+(b.skill.heal?'恢复'+b.skill.heal+'体力。':'');
 }
 else if(move==='defend'){
  const damage=b.rules.counterDamage??(guard?1:b.rules.defendDamage);
  b.defends++;b.enemyHp=Math.max(0,b.enemyHp-damage);line='格挡反击造成'+damage+'点伤害。';
 }
 else{b.focusUsed=true;b.playerHp=Math.min(b.playerMaxHp,b.playerHp+b.rules.focusHeal);line='凝神恢复'+b.rules.focusHeal+'点体力。';}
 const counter=b.target.raid&&b.target.counterSkill;
 const due=b.enemyHp>0&&counter&&(b.turn+1)%counter.period===0;
 if(due&&first){
  b.counterSkill={name:counter.name,turn:b.turn+1,guarded:false,preempted:true};
  line+=' 打断'+counter.name+'！';
 }
 if(b.enemyHp>0&&!first){
  let damage=move==='defend'?b.rules.defendedDamage:b.target.combat.attackDamage;
  if(due){
   const guarded=move==='defend';
   if(!guarded)damage+=counter.bonus;
   b.counterSkill={name:counter.name,turn:b.turn+1,guarded};
   line+=' '+counter.name+(guarded?'被格挡！':'！');
  }
  if(skill?.block){
   b.skill.blocked=Math.min(skill.block,damage);damage-=b.skill.blocked;
   line+='抵挡反击'+b.skill.blocked+'点。';
  }
  if(damage>0&&b.card?.effect==='evade'&&!b.card.used){b.card.used=true;line+=' 成功闪避！';}
  else if(damage>0||!skill?.block){b.playerHp=Math.max(0,b.playerHp-damage);line+=' '+b.target.name+'造成'+damage+'点伤害。';}
 }
 b.turn++;b.nextTurnAt=time+b.rules.minTurnMs;b.log=[...b.log.slice(-5),line];
 return {line,outcome:b.enemyHp===0||b.playerHp===0||b.turn>=b.rules.maxTurns?(b.enemyHp===0?'won':'lost'):null};
}
