// 梦境解除魔咒①. The August guide names the dates and the two sources.
// Annual repeats and a separate 1 in 2 draw per driver are local rules.
import {createHash} from 'node:crypto';

export const SUN_STONE='12151';
export function sunWeek(ms){
  if(!Number.isSafeInteger(ms))return null;
  const offset=8*3600000,year=new Date(ms+offset).getUTCFullYear();
  const start=Date.UTC(year,7,23)-offset,end=Date.UTC(year,7,30)-offset;
  return year>=2012&&ms>=start&&ms<end?{year,start,end}:null;
}

// 七大大 accepts ordinary, individual objects, never generic stacks of props.
export function isSunStone(row){
  return Array.isArray(row)&&(row.length===2||row.length===3&&row[2]===3)&&
    (row[1]===SUN_STONE||row[1]===12151);
}
export const stoneCount=items=>items.filter(isSunStone).length;
export const stoneRow=()=>['日光石',SUN_STONE,3];

export function sunRaceDrop(ms,pkId,account,items){
  const week=sunWeek(ms);
  if(!week)return null;
  // The server makes the race ID. A rollback or a late sweep cannot reroll it.
  const win=(createHash('sha256').update(JSON.stringify(['sun1',pkId,account])).digest()[0]&1)===1;
  const full=win&&items.length>=10000,amount=win&&!full?1:0;
  return {...week,itemId:SUN_STONE,amount,full,after:stoneCount(items)+amount};
}
