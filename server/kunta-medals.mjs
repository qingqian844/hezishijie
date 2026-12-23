import {TOWER_TARGET_BY_ID} from './tower-catalog.mjs';
import {forgedWeapons,weaponRecipes} from './kunta-relics.mjs';
import {expeditionStages} from './expedition-catalog.mjs';

// Official 2012-12-26 report 107 names 23 trials, floors 1–9, and four
// examples of the other trials. Complete all six grades in each of our
// fourteen numbered areas for the local replay. Raids have different keys.
const keepers=Array.from({length:9},(_,i)=>TOWER_TARGET_BY_ID.get(1004+i*5));
const areas=Array.from({length:14},(_,i)=>expeditionStages(i+1));
const stages=new Map(areas.flat().map(t=>[t.key,t]));
const towerId=floor=>'trial-tower-'+floor;
const areaId=id=>'trial-area-'+id;
export function weaponProgress(db,account){
 const made=new Set(forgedWeapons(db,account));
 return new Set(weaponRecipes.filter(r=>made.has(r.itemId)).map(r=>r.medal));
}
export const kuntaMedals=[
 ...keepers.map(({name,floor})=>({id:towerId(floor),source:'trial',name:'使命之塔'+floor+'层勋章',rule:'打败'+name})),
 ...areas.map(([{area,id}])=>({id:areaId(id),source:'trial',name:area+'勋章',rule:'完成'+area+'六关试炼'})),
 ...weaponRecipes.map(r=>({id:r.medal,source:'weapon',name:r.name+'武器勋章',rule:'合成'+r.name}))
];

export function trialProgress(db,account){
 const earned=new Set(),counts=new Map();
 // Existing proof covers old visits too. A paid skip, a win on a higher
 // floor or a non-keeper on the same floor doesn't grant this medal.
 for(const {floor} of db.prepare(`SELECT floor FROM yinwei_tower_completions
   WHERE account=? AND outcome='won' AND qualified=1 AND target_id=1004
   UNION SELECT floor FROM yinwei_upper_tower_completions
   WHERE account=? AND outcome='won' AND qualified=1 AND target_id=999+floor*5`).all(account,account))
   earned.add(towerId(floor));
 const seen=new Set();
 for(const row of db.prepare(`SELECT json_extract(payload,'$.key') AS stage,
     json_extract(payload,'$.areaId') AS area, json_extract(payload,'$.depth') AS depth,
     json_extract(payload,'$.itemId') AS prize FROM kunta_events
   WHERE account=? AND source_kind='expedition' AND json_extract(payload,'$.kind')='expedition'
    AND json_extract(payload,'$.outcome')='won' AND json_extract(payload,'$.first')=1`).iterate(account)){
  const stage=stages.get(row.stage);
  if(!stage||stage.id!==row.area||stage.depth!==row.depth||stage.itemId!==row.prize||seen.has(stage.key))continue;
  seen.add(stage.key);
  const id=areaId(stage.id),n=(counts.get(id)??0)+1;
  counts.set(id,n);
  if(n===6)earned.add(id);
 }
 return {earned,counts};
}
