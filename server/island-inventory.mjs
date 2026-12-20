import {ApiError} from './auth.mjs';
import {propUnits} from './magic-catalog.mjs';
import {islandItem} from './island-catalog.mjs';

export const fail=(code,message,status=409)=>{throw new ApiError(status,'ISLAND_'+code,message);};
export const invalid=()=>fail('INPUT','请按罗盘上的选项操作。',400);
const matches=(row,id)=>Array.isArray(row)&&String(row[1])===id;
export const count=(bag,id)=>bag.reduce((total,row)=>total+(matches(row,id)?propUnits(row):0),0);
export function take(bag,id,quantity=1){
  if(!islandItem(id)||!Number.isSafeInteger(quantity)||quantity<1)invalid();
  if(count(bag,id)<quantity)fail('LACK','缺少'+islandItem(id).name+'，请再看看背包。');
  for(let i=0;i<bag.length&&quantity;i++){
    const row=bag[i];
    if(!matches(row,id))continue;
    const n=propUnits(row);
    if(!n)continue;
    if(n>quantity){row[3]=n-quantity;break;}
    quantity-=n;bag.splice(i--,1);
  }
}
export function give(bag,id,quantity=1){
  const item=islandItem(id);
  if(!item||!Number.isSafeInteger(quantity)||quantity<1)invalid();
  if(count(bag,id)+quantity>1_000_000)fail('FULL','这件物品的数量已满，先整理一下吧。');
  const row=bag.find(r=>matches(r,id)&&propUnits(r));
  if(row)row[3]=propUnits(row)+quantity;
  else if(bag.length<10000)bag.push([item.name,id,3,quantity]);
  else fail('FULL','背包装不下了，先整理一下吧。');
}

// 协战奖励不可因个别人的背包已满而撤销全场胜利。
// 七大大只收普通单件。回天石必须保留这种格式，不能并进旧堆叠。
export function receiveMaterial(p,id){
  const bag=p.inventory.items;
  if(id==='12126'){
    if(bag.length>=10000)return false;
    bag.push([islandItem(id).name,id,3]);return true;
  }
  try{give(bag,id);return true;}
  catch(e){if(e.code==='ISLAND_FULL')return false;throw e;}
}
