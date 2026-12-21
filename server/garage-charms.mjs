import {randomInt} from 'node:crypto';

// itemList.xml · type_vehicle. The original list gives a chance of a drop,
// without odds or rules for duplicates. All pity / catch-up rules are local.
export const FRIEND_CHARMS=Object.freeze([
 ['42000024','流星'],['42000025','天使翅膀'],['42000026','爱心'],['42000027','小水滴'],
 ['42000028','蝴蝶结'],['42000029','粉色星星'],['42000030','蓝纹气球'],['42000031','皇冠']
].map(([id,name])=>Object.freeze({id,name})));

// The shop accessory has its own ID. It never enters the random draw.
export const DREAM_WINGS=Object.freeze({id:'42000032',name:'梦想翅膀'});
export const ALL_CHARMS=Object.freeze([...FRIEND_CHARMS,DREAM_WINGS]);
export function charmCollection(garage,friend){
 const box=friend??readCharmCase([]);
 return garage?.dreamWings===1?{...box,owned:[...box.owned,DREAM_WINGS.id]}:box;
}

export function readCharmCase(rows){
 const owned=new Set();
 let guaranteed=true;
 for(const row of rows){
  // v1 receipts have no such key. Credit their guaranteed drops in catalog
  // order without modifying a historical receipt or rolling on a read.
  const id=row.legacy?(guaranteed?FRIEND_CHARMS.find(c=>!owned.has(c.id))?.id:null):row.id;
  if(FRIEND_CHARMS.some(c=>c.id===id))owned.add(id);
  guaranteed=!id;
 }
 return {owned:[...owned],guaranteed:guaranteed&&owned.size<FRIEND_CHARMS.length};
}

export function drawFriendCharm({owned,guaranteed},random=randomInt){
 const pool=FRIEND_CHARMS.filter(item=>!owned.includes(item.id));
 if(!pool.length||(!guaranteed&&!random(2)))return null;
 return pool[random(pool.length)];
}
