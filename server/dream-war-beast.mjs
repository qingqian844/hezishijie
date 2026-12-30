import {advanceTowerCombat} from './tower-combat-step.mjs';
import {fields} from './dream-war-fronts.mjs';

// 终战借用普通塔战的一招演算。没有进入旧塔、扭蛋、悬赏或年兽面具结算。
// 原报道只给胜队机会。以下入场、体力、伤害、咆哮和重战规则均为本机约定。
const maxHp=40,enemyMaxHp=52,maxTurns=10,period=3;
export function champion(r,p){
  if(!p||r.status!=='won'||r.players.length!==2||r.champion!==p.account||r.winner!==p.side||
    r.flags.some(f=>!f.side)||r.flags.filter(f=>f.version===2).length!==1)return false;
  // 旧账同样逐一核验六场初争、一次反抢，以及需要时的一次决胜。
  const decisive=r.history.filter(h=>h.winner);
  if(!fields.every((scene,i)=>decisive[i]?.kind==='first'&&decisive[i].scene===scene)||
    decisive[6]?.kind!=='counter'||!decisive.every(h=>h.rounds.length>=2&&h.rounds.length<=3&&
      h.rounds.every(v=>v.red&&v.blue)&&h.score[h.winner]>h.score[h.winner==='red'?'blue':'red']))return false;
  const red=r.flags.filter(f=>f.side==='red').length;
  if(red===3)return decisive.length===8&&decisive[7].kind==='decider'&&
    decisive[7].scene===decisive[6].scene&&decisive[7].winner===p.side;
  return decisive.length===7&&(red>3?'red':'blue')===p.side;
}
export function beastPage(r,p){
  const b=r.beast;
  const result={beastWon:b?.status==='won',beast:null};
  if(!b||!champion(r,p))return result;
  const {attempt,status,turn,playerHp,playerMaxHp,enemyHp,nextTurnAt,focusUsed,moves}=b;
  result.beast={attempt,status,turn,maxTurns,playerHp,playerMaxHp,enemyHp,enemyMaxHp,nextTurnAt,focusUsed,
    danger:status==='active'&&(turn+1)%period===0,moves};
  return result;
}
function createBattle(time,attempt){
  return {attempt,status:'active',turn:0,playerHp:maxHp,playerMaxHp:maxHp,enemyHp:enemyMaxHp,
    attacks:0,defends:0,nextTurnAt:time,focusUsed:false,moves:[],log:[],
    target:{name:'年兽',raid:true,combat:{attackDamage:8,guard:1},
      counterSkill:{period,bonus:11,name:'年兽咆哮'}},
    rules:{counterDamage:4,defendedDamage:2,focusHeal:17,maxTurns,minTurnMs:350},
    combat:{attackDamage:12}};
}
export function fightBeast(r,p,body,time,fail){
  if(!champion(r,r.players.find(v=>v.account===p.account)))fail('QUALIFY','这次终战要由本届实际夺冠的队员亲自上场。');
  if(p.scene!=='midao')fail('LOBBY','请回到本届集结的密道迎战年兽。');
  const b=r.beast;
  if(body.action==='beastStart'){
    if(b&&b.status!=='lost')fail('BEAST','已经开始或完成终战，请查看战况。');
    r.beast=createBattle(time,(b?.attempt??0)+1);
  }else{
    if(!b||b.status!=='active'||body.round!==b.turn+1)fail('ROUND','请重读年兽当前回合。');
    if(time<b.nextTurnAt)fail('EARLY','等年兽的反击结束再出下一招。');
    if(body.move==='focus'&&(b.focusUsed||b.playerHp>=b.playerMaxHp))fail('FOCUS','体力不足时每场只能凝神一次。');
    const {line,outcome}=advanceTowerCombat(b,body.move,time);
    b.moves.push({round:b.turn,move:body.move,line,playerHp:b.playerHp,enemyHp:b.enemyHp});
    if(outcome)b.status=outcome;
  }
  r.serial++;
}
