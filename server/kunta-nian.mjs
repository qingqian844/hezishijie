// Private, banked encounters, independent of the team festival. No new
// expedition area or tower truth. All rates / combat values here are local.
export const nianScenes=Object.freeze(['meditationRoom','boxSchool','illusionSwamp','gravelDesert',
 'deepSea','jurassicForest','blackHole']);
export function nianTarget(scene){
 return {id:0,scene,name:'年兽',area:'年兽来袭',key:'event:nian',art:'nian',arena:'meadow',
  level:6,depth:0,itemId:null,xp:0,grade:null,
  combat:{maxHp:52,strength:8,attackDamage:8,agility:8,guard:1,attribute:'火'}};
}
export function nianBonus(gear){
 return ['relic:61020002','festival:cracker'].includes(gear.talisman?.itemId)?5:0;
}
export function rememberNian(state){
 const book=state.nian??={tickets:0,dry:0,misses:0};
 if(!Number.isSafeInteger(++book.tickets))throw Error('Invalid encounter count');
}
export function rollNian(state,record,randomInt){
 if(!record.bounty&&!record.fortune?.points)return;
 const book=state.nian??={tickets:0,dry:0,misses:0};
 if(!record.bounty&&book.dry<2&&randomInt(3)!==0){
  book.dry++;
  return;
 }
 rememberNian(state);
 book.dry=0;
 record.nianFound=true;
}
