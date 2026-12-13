/* Names, original item IDs and bank values: recovered config.xml 640–651,
 * cross-checked with the recording at 29:07 and 29:38. The PNG indices are
 * the recovered HTML port's aliases, not the original inventory item IDs. */
const source='config.xml:640-651; recording 29:07/29:38';
export const MINERALS=Object.freeze([
  ['12039','1','鹅卵石',2,false,3],['12038','2','花生石',2,false,3],
  ['12028','3','月光白钻',200,true,1],['12030','4','猫眼石',100,true,1],
  ['12031','5','祖母绿',100,true,1],['12033','6','尖晶石',50,true,2],
  ['12032','7','红宝石',100,true,1],['12036','8','琥珀',10,true,3],
  ['12037','9','樱桃石',10,true,2],['12034','10','紫牙乌',50,true,2],
  ['12029','11','黑金刚',200,true,1],['12027','12','炫彩石',500,true,1],
  // Current public HTML source uses item/13 and no recovered historical item ID.
  ['old-honey-amber','13','老蜜琥珀',2000,false,0]
].map(([id,legacyId,name,price,inlay,weight])=>Object.freeze({id,legacyId,name,price,inlay,weight,icon:'/legacy/canvas/dig_mine/assets/item/'+legacyId+'.png',source:legacyId==='13'?'public frontend digMine.js / ore-price.js, fetched 2026-10-19; local canonical ID; historical server ID not recovered':source})));
export const MINING_RULES=Object.freeze({durationMs:200000,sessionMode:'timed-round',targetMode:'free-point',digMs:4500,moveSpeed:220,energy:100,energyCost:0,legacyEnergyCost:10,maxDailyMinerals:null,maxInventory:2000,maxSaleQuantity:99,maxSaleItems:13,requireHat:['no7','10020'],mineScene:'peanutmine',bankScene:'bank',bounds:{x:250,y:185,rx:215,ry:135},reconstructed:true,
  provenance:{duration:'200 seconds is a local reconstruction within the two recorded round ranges, preserving the whole-round clock and automatic time-up; original Flash round duration not recovered',dig:'4500 ms retained as a local per-dig rule from recovered HTML port',prices:'original config.xml and recorded notice',probability:'original 12 local weights preserved; independent 1/800 old-honey-amber check from public frontend digMine.js fetched 2026-10-19; original server probabilities not recovered',movement:'local server reconstruction',energy:'new timed rounds retain the recorded green bar and do not debit the old local ten-point energy; original energy formula not recovered; historical manual and finite sessions retain their old cost',dailyLimit:'no daily reward quota by local owner request; normal game timing, ownership, inventory capacity and receipt validation remain'}});
export const mineralFor=id=>MINERALS.find(row=>row.id===String(id)||row.legacyId===String(id));
export function miningCatalog(){return {minerals:MINERALS,rules:MINING_RULES};}

// The public frontend makes a separate 1/800 rare override. The original 12
// local weighted outcomes remain unchanged when that rare check does not win.
// This is the local authoritative implementation, not original-backend verification.
export function selectMiningMineral(draw){
  const sample=max=>{const value=draw(max);if(!Number.isSafeInteger(value)||value<0||value>=max)throw Error('Invalid mining random draw');return value;};
  if(sample(800)===0)return mineralFor('old-honey-amber');
  const ordinary=MINERALS.filter(row=>row.legacyId!=='13');
  let roll=sample(ordinary.reduce((sum,row)=>sum+row.weight,0));
  for(const row of ordinary){roll-=row.weight;if(roll<0)return row;}
  throw Error('Invalid mining random draw');
}
