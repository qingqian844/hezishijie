import {towerMasks} from './tower-gear.mjs';
import {masks,yellowMaskPool,envoyMask,huntMaskPool} from './kunta-masks.mjs';
import {TOWER_TARGET_BY_ID} from './tower-catalog.mjs';
import {forgedWeapons,weaponRecipes} from './kunta-relics.mjs';
import {expeditionStages} from './expedition-catalog.mjs';
import {passedMushroom} from './kunta-mushroom.mjs';
import {passedLab} from './kunta-lab-brave.mjs';

// Official 2012-12-26 report 107 names 23 trials, floors 1–9, and four
// examples of the other trials. Complete all six grades in each of our
// fourteen numbered areas for the local replay. In Mushroom Swamp the
// older brave maze also grants the same badge. The lab checks its own
// complete set of brave receipts, without marking regular grades.
const keepers=Array.from({length:9},(_,i)=>TOWER_TARGET_BY_ID.get(1004+i*5));
const areas=Array.from({length:14},(_,i)=>expeditionStages(i+1));
const stages=new Map(areas.flat().map(t=>[t.key,t]));
const towerId=floor=>'trial-tower-'+floor;
const areaId=id=>'trial-area-'+id;
export function weaponProgress(db,account){
 const made=new Set(forgedWeapons(db,account));
 return new Set(weaponRecipes.filter(r=>made.has(r.itemId)).map(r=>r.medal));
}
// The December announcement specifies the goggles example, not the
// complete list. Only include names independently attested by 2012.
// Later grades of the same mask share a single local award.
const maskCatalog=new Map(masks.map(r=>[r.itemId,r]));
const face=(key,name,rule,items)=>({id:'mask-'+key,source:'mask',name:name+'勋章',rule,items});
function named(id,rule){
 const mask=maskCatalog.get(id);
 return face(id.slice(5),mask.name.slice(0,-2),rule,[id]);
}
const collection=[
 ...towerMasks.map((m,i)=>face('tower-'+(i+1),m.name.slice(0,-2),'使命之塔 '+(i+1)+' 层',[m.itemId])),
 ...[...yellowMaskPool,envoyMask.itemId].map((id,i)=>named(id,['张梁','张宝','张角','张角 · 密使'][i])),
 ...huntMaskPool.map(id=>named(id,'大战华雄')),
 named('mask:pulse','守卫教学楼'),named('mask:cicada','守卫教学楼'),
 ...[1,5,6,7,8,9,10].map(id=>{
  const stages=areas[id-1];
  return face('area-'+id,stages[0].name,stages[0].area,stages.map(t=>t.bossMask));
 })
];
const byMask=new Map(collection.flatMap(row=>row.items.map(item=>[item,row.id])));
export function maskProgress(db,account){
 const earned=new Set();
 for(const {item_id} of db.prepare("SELECT item_id FROM kunta_items WHERE account=? AND item_id GLOB 'mask:*'").iterate(account)){
  const id=byMask.get(item_id);
  if(id)earned.add(id);
 }
 return earned;
}
// 590657 的第二页列出挑战章及组合，未写逐章条件。本机从新结算的
// 普通好友切磋起算，只有主动一方记进度，胜负均可，同局只算一次。
// 后面的组沿用同一计数。第 39 行作「百战不跆」，原名未找到独立互证。
export const challengeSize=4;
export const challengeBase=required=>Math.floor((required-1)/challengeSize)*challengeSize;
export const friendMedals=[
 '牛刀小试','磨刀擦枪','越战越勇','坚甲利兵',
 '百战不跆','身经百战','无往不利','好战之徒',
 '渐露锋芒','十战十胜','兵强马壮','精锐之师',
 '百战百胜','骁勇善战','武艺超群','战无不胜'
].map((name,i)=>({
 id:'challenge-friend-'+(i+1),source:'challenge',name:name+'勋章',required:i+1,
 rule:'本机 · 主动与好友完成 '+(i+1)+' 次道场切磋，胜负均可。'
}));
export function friendChallengeCount(db,account){
 return db.prepare(`SELECT count(*) AS n FROM (
   SELECT DISTINCT json_extract(payload,'$.id') FROM kunta_events
   WHERE account=? AND source_kind='sparring' AND json_type(payload,'$.friendChallenge')='true'
     AND json_extract(payload,'$.mode')='challenge' AND json_extract(payload,'$.prize')='awarded'
     AND json_extract(payload,'$.outcome') IN ('won','lost')
     AND json_type(payload,'$.id')='text' AND json_extract(payload,'$.id')<>''
     AND json_extract(payload,'$.target')=json_extract(payload,'$.opponent')
     AND json_extract(payload,'$.target')<>account
   LIMIT ?)`).get(account,friendMedals.length).n;
}
export const kuntaMedals=[
 ...keepers.map(({name,floor})=>({id:towerId(floor),source:'trial',name:'使命之塔'+floor+'层勋章',rule:'打败'+name})),
 ...areas.map(([{area,id}])=>({id:areaId(id),source:'trial',name:area+'勋章',rule:'完成'+area+'六关试炼'+(id===2?'或勇者迷宫':id===5?'或实验楼勇者挑战':'')})),
 ...weaponRecipes.map(r=>({id:r.medal,source:'weapon',name:r.name+'武器勋章',rule:'合成'+r.name})),
 ...collection.map(({items,...award})=>award),
 ...friendMedals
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
 const mushroom=passedMushroom(db,account);
 if(mushroom)earned.add(areaId(2));
 const lab=passedLab(db,account);
 if(lab)earned.add(areaId(5));
 return {earned,counts,mushroom,lab};
}
