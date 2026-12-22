import {randomInt} from 'node:crypto';

// itemList.xml 61020023, August 2012 guides 109835 and 110237.
// The magnitude is documented. Locally use the existing talisman slot and
// trigger on the first weapon strike, separate from guard and critical cards.
export const summerCaseId='relic:61020023';
export const summerCaseInfo=Object.freeze({
  skill:'夏日惊喜',summerCaseVersion:1,description:'塔战、探险首击另加 15–300 点伤害。'
});
export function invokeSummerCase(b,roll=randomInt){
  if(b.attacks!==0)return null;
  const item=b.ownedLoadout?.talisman;
  // Encounters opened before this feature have no version on their snapshot.
  if(item?.itemId!==summerCaseId||item.summerCaseVersion!==1)return null;
  const damage=roll(15,301);
  if(!Number.isInteger(damage)||damage<15||damage>300)throw Error('Invalid summer case damage');
  b.skill={key:'summer-case',name:summerCaseInfo.skill,turn:b.turn+1,damage,heal:0};
  return {skill:summerCaseInfo.skill+' +'+damage,damage};
}

// Local acquisition rule: three rewarded wins during the summer XP window.
// A day, opponent, skill or XP card can never generate extra rolls. Existing
// crafted relics keep their exact identity, bonuses and wear slot.
export function caseProgress(state,rows){
  const wins=state.summerCaseWins??0,owned=rows.some(row=>row.item_id===summerCaseId);
  if(!Number.isSafeInteger(wins)||wins<0||wins>3||wins===3&&!owned)
    throw Error('Invalid summer case progress');
  return {wins,owned,goal:3};
}
export function awardSummerCase(state,rows,b,growth,grant){
  if(b.summer?.caseStart===undefined||growth.prize!=='awarded'||!b.qualified||b.status!=='won')return;
  const {wins,owned,goal}=caseProgress(state,rows);
  if(owned||b.summer.caseStart!==wins)throw Error('Invalid summer case eligibility');
  const after=wins+1;
  state.summerCaseWins=after;
  growth.summerCase={before:wins,after};
  if(after===goal){
    const {itemId,instanceId,name}=grant(summerCaseId);
    growth.itemsGranted.push({itemId,instanceId,name});
  }
}
