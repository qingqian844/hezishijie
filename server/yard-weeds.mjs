/* game_821 (好友小家锄草), app_1101 (锄草排行板), 12064–12066.
 * Per-visitor
 * patches, flower decoys and the daily friendship ranking are local rules. */
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

const names=['忘忧草','快乐草','幸运草'],limit=60;
function layout(actor,owner,day){
  const seed=createHash('sha256').update([actor,owner,day].join(':')).digest();
  const out=[0,1,2,0,1,2,3,3,3];
  for(let i=8;i>0;i--){
    const j=seed[i]%(i+1);
    [out[i],out[j]]=[out[j],out[i]];
  }
  return out;
}

export function createWeeds({db,grantHerb}){
  const rows=db.prepare("SELECT owner,kind FROM yard_events WHERE actor=? AND day=? AND kind GLOB 'weed[0-8]'");
  const board=db.prepare(`WITH peers(account) AS (
    SELECT account_high FROM friendships WHERE account_low=?
    UNION ALL SELECT account_low FROM friendships WHERE account_high=?
    UNION ALL SELECT ?
  )
  SELECT e.actor, json_extract(u.profile,'$.name') AS name, COUNT(*) AS total
  FROM peers p JOIN users u ON u.account=p.account
    JOIN yard_events e ON e.actor=p.account AND e.day=? AND e.kind GLOB 'weed[0-8]'
  GROUP BY e.actor ORDER BY total DESC, MAX(e.created_at) ASC, e.actor ASC LIMIT 5`);
  function field(actor,owner,day){
    const picked=rows.all(actor,day),cells=owner===actor?[]:layout(actor,owner,day);
    for(const row of picked)if(owner===row.owner&&cells.length)cells[Number(row.kind.at(-1))]=-1;
    return {cells,count:picked.length,limit};
  }
  function play({profile,owner,day,time,action,cell,patch,record}){
    const actor=profile.account;
    if(action==='weedRank'){
      return {ranking:board.all(actor,actor,actor,day).map(r=>({name:r.name,total:r.total,mine:r.actor===actor}))};
    }
    if(actor===owner)throw new ApiError(409,'WEED_SELF','去朋友的小家帮忙锄草吧。');
    if(!Number.isInteger(cell)||cell<0||cell>=9)throw new ApiError(400,'WEED_CELL','请点一丛杂草。');
    const kind=patch.cells[cell];
    if(kind===-1)return {replayed:true,message:'这丛草已经拔掉啦。'};
    if(kind===3)throw new ApiError(409,'WEED_FLOWER','这是朋友的小花，别拔它哦。');
    if(patch.count>=limit)throw new ApiError(409,'WEED_LIMIT','今天辛苦啦，明天再来帮忙吧。');
    record('weed'+cell);
    const n=grantHerb(profile,kind,time);
    return {picked:{cell,id:String(12064+kind),name:names[kind],quantity:n},
      message:names[kind]+' +1，食材柜里已有 '+n+' 份。'};
  }
  return {field,play};
}
