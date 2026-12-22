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
