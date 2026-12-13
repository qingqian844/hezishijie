// One authoritative normal tower turn. Both the paced action and paid visual
// skip consume the frozen battle's actual stats; this never grants a victory.
// The caller owns transaction, pacing, terminal receipt and reward policy.
export function advanceTowerCombat(b,move,time){
 if(!b||b.status!=='active'||!['attack','defend','focus'].includes(move)||!Number.isSafeInteger(time)||time<0)throw new TypeError('Invalid authoritative tower step');
 let line='';
 if(move==='attack'){b.attacks++;b.enemyHp=Math.max(0,b.enemyHp-b.combat.attackDamage);line='武器攻击造成'+b.combat.attackDamage+'点伤害。';}
 else if(move==='defend'){b.defends++;b.enemyHp=Math.max(0,b.enemyHp-b.rules.defendDamage);line='格挡反击造成'+b.rules.defendDamage+'点伤害。';}
 else{b.focusUsed=true;b.playerHp=Math.min(b.playerMaxHp,b.playerHp+b.rules.focusHeal);line='凝神恢复'+b.rules.focusHeal+'点体力。';}
 if(b.enemyHp>0){const damage=move==='defend'?b.rules.defendedDamage:b.target.combat.attackDamage;b.playerHp=Math.max(0,b.playerHp-damage);line+=' '+b.target.name+'造成'+damage+'点伤害。';}
 b.turn++;b.nextTurnAt=time+b.rules.minTurnMs;b.log=[...b.log.slice(-5),line];
 return {line,outcome:b.enemyHp===0||b.playerHp===0||b.turn>=b.rules.maxTurns?(b.enemyHp===0?'won':'lost'):null};
}
