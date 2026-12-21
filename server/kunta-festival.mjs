// 2013 festival names/techniques; the permanent collection, attributes and
// first-hit effects are local. Do not alter the original 45 crafting recipes.
const festival=[
 ['cracker','新年爆竹','新年快乐',[4,1,0],4,0,0,'首击 +4，对年兽每击另 +5'],
 ['ingot','金元宝','招财进宝',[0,2,0],6,0,0,'首击 +6'],
 ['wealth','财神符','财神驾到',[2,1,1],4,4,0,'首击 +4，恢复 4 体力'],
 ['door','门神符','门神驾到',[12,0,0],0,0,10,'首击挡下最多 10 点反击'],
 ['kitchen','灶神符','灶神驾到',[6,0,1],0,12,0,'首击恢复 12 体力'],
 ['luck','福神符','福神驾到',[4,0,2],3,6,0,'首击 +3，恢复 6 体力']
];
export const festivalGear=Object.freeze(festival.map(([key,name,skill,[stamina,strength,agility],,,,effect])=>Object.freeze({
 itemId:'festival:'+key,name,skill,description:skill+' · '+effect+'。',artKey:'festival-'+key,
 type:'talisman',levelReq:1,bonuses:Object.freeze({stamina,strength,agility}),
 provenance:'local-reconstruction',originalItemId:null
})));
const byId=new Map(festival.map(([key,,,_,damage,heal,block],i)=>['festival:'+key,
 {key,skill:festivalGear[i].skill,damage,heal,block}]));
export const isFestival=id=>byId.has(id);
export function festivalBook(owned,draws){
 const items=festivalGear.map(item=>({...item,owned:owned.some(r=>r.item_id===item.itemId)}));
 return {items,available:Math.max(0,Math.min(draws,items.length)-items.filter(x=>x.owned).length)};
}
export function invokeFestival(b){
 if(b.attacks!==0)return null;
 const effect=byId.get(b.ownedLoadout?.talisman?.itemId);
 if(!effect)return null;
 const heal=Math.min(b.playerMaxHp-b.playerHp,effect.heal);
 b.playerHp+=heal;
 b.skill={key:effect.key,name:effect.skill,turn:b.turn+1,heal};
 return effect;
}
