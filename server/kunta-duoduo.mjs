// 2013 summer replay. Only the named win and the sixteen canes are
// documented. One optional encounter per recorded draw and all stats are local.
export const duoduoScenes=Object.freeze(['boxSchool','illusionSwamp','gravelDesert',
 'deepSea','jurassicForest','blackHole']);

export function duoduoTarget(scene){
 return {id:0,depth:0,scene,key:'event:duoduo',name:'多多',area:'战斗达人',art:'duoduo',
  arena:'meadow',itemId:null,xp:0,grade:null,level:4,
  combat:{maxHp:42,strength:6,attackDamage:6,agility:6,guard:1,attribute:'木'}};
}
export function duoduoPasses(state){
 const draws=state?.capsules?.draws??0,used=state?.duoduoUsed??0;
 if(![draws,used].every(n=>Number.isSafeInteger(n)&&n>=0)||used>draws)
  throw Error('Invalid Kunta summer encounter count');
 const b=state?.expedition;
 const active=b?.target?.key==='event:duoduo'&&b.status==='active';
 return {draws,used,remaining:draws-used,active};
}
