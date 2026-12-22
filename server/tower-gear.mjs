import {randomInt} from 'node:crypto';

// Names in floor order from the 2012-07-02 tower guide, 7k7k 179713.
// Local IDs, weapon classification, bonuses and collection rules.
const rows=[
 ['pillow','绵羊枕头',8,1,0],
 ['mace','哎呦狼牙棒',0,3,0],
 ['pear','朵朵梨花枪',0,2,2],
 ['willow','闪电柳叶刀',0,3,2],
 ['blade','力量之刃',0,5,0],
 ['erhu','印水二胡',8,3,2],
 ['bells','叮当铃鼓',0,4,4],
 ['drum','咚咚腰鼓',16,4,1],
 ['lyre','女巫天琴',12,5,3]
];
export const towerWeapons=Object.freeze(rows.map(([key,name,stamina,strength,agility],i)=>Object.freeze({
 itemId:'tower:'+key,name,type:'weapon',levelReq:1,artKey:'tower-'+key,originalItemId:null,
 bonuses:Object.freeze({stamina,strength,agility}),provenance:'guide-179713-name-local-equipment',
 description:'使命之塔第 '+(i+1)+' 层首领的珍藏。每日首次获胜有机会获得。'
})));

export function towerTreasure(floor,targetId){
 return targetId===999+5*floor?{treasure:towerWeapons[floor-1]}:{};
}

// A daily keeper victory offers one roll. Replays, card bonuses, an already
// owned instance and battles started before this rule do not roll again.
export function awardTowerWeapon(state,owned,b,growth,give,roll=randomInt){
 if(growth.prize!=='awarded'||!b.qualified||b.status!=='won'||!b.target.treasure)return;
 const prize=towerTreasure(b.floor,b.target.targetId).treasure;
 if(!prize||prize.itemId!==b.target.treasure.itemId)throw Error('Invalid keeper treasure');
 if(owned.some(row=>row.item_id===prize.itemId)){
  growth.treasure='owned';return;
 }
 const record=state.towerMisses??={},n=record[prize.itemId]??0;
 if(!Number.isSafeInteger(n)||n<0||n>2)throw Error('Invalid keeper prize count');
 if(n<2&&roll(3)!==0){
  record[prize.itemId]=n+1;growth.treasure='miss';return;
 }
 const {itemId,instanceId,name}=give(prize.itemId);
 growth.itemsGranted.push({itemId,instanceId,name});
 delete record[prize.itemId];
 growth.treasure='won';
}
