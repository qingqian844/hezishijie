// IDs, names and material purpose: itemList.xml type_61/type_64.
// The source gives no usable recipes or stats. Local recipes are permanent,
// once per item and account; they never consume an expedition album entry.
import {summerCaseId,summerCaseInfo} from './kunta-summer-case.mjs';
import {ApiError} from './auth.mjs';
import {expeditionCatalog} from './expedition-catalog.mjs';

const groups=['年味小吃','文具盒','奇异收藏','生活妙物','星光福物'];
const materialYield=3;
// Three units per first clear, available retroactively. A route can never
// generate an unlimited stream via rematches. No credit-on-read writes.
const sources=[
 ['橡皮筋',[],'道场训练、闯塔'],['臭臭泥',[],'道场训练'],
 ['糖果纸',[1],'教学楼'],['棒棒草',[2,11],'蘑菇沼泽、野蛮花园'],
 ['怪青木',[8,12],'远古地洞、荒芜之地'],['五色叶',[3,14],'毒蝎巢穴、荆棘虫谷'],
 ['钻石砂',[4,7],'热刺迷城、龙骨沙丘'],['积木块',[5,9],'实验楼、发条星球'],
 ['玻璃珠',[6,13],'诺亚遗迹、迷失隧道'],['蝴蝶贝',[10],'海底神殿']
];
const material=n=>String(64000000+n);
const mats=sources.map(([name,ids,place],i)=>({itemId:material(i+1),name,source:place+(ids.length?'每关首胜 ×'+materialYield:'')}));
const crumbs=[
 {itemId:'61020002',name:'噼里啪啦碎片',source:'完成第 2 章主线 ×15'},
 {itemId:'61020044',name:'大力吸尘器碎片',source:'完成第 5 章主线 ×15'}
];
const materials=mats.concat(crumbs);
const finds=[];
export function findMaterial(key){const f=finds.find(([k])=>k===key);return f&&{name:mats.find(m=>m.itemId===f[1]).name,quantity:materialYield};}
for(const route of expeditionCatalog().areas.filter(r=>!r.field)){
 const index=sources.findIndex(([,ids])=>ids.includes(route.id));
 if(index<2)throw Error('Missing material for dungeon '+route.id);
 for(const stage of route.stages)finds.push([stage.key,mats[index].itemId]);
}
// number, title, flavor, material pair, slot, level, stamina, strength, agility
const rows=[
 [0,'嘎嘣花生','新年必备食品，嘎嘣脆的花生。',1,0,'a',1,2,0,0],
 [1,'臭臭乾坤蛋','被丢弃的鸡蛋，奇臭无比。',2,1,'a',1,0,0,1],
 [2,'噼里啪啦','春节的鞭炮，听说能吓跑年兽。',0,0,'t',1,4,1,0],
 [3,'弹力面条','食神奶奶的面条，弹力十足。',1,0,'a',1,1,0,1],
 [4,'吃剩的年糕','城东地上的年糕，非常粘糊。',2,1,'a',1,3,0,0],
 [7,'梅花针','一朵轻巧的梅花，花瓣映着点点晨光。',4,3,'t',3,3,0,2],
 [8,'巧克力围棋','抱抱兔用巧克力制作的围棋。',3,1,'t',2,5,0,1],
 [9,'饼干跳棋','跳跃的饼干，跳跃的招式。',3,2,'a',2,2,0,1],
 [11,'糖果军棋','能发动千军万马的糖果军旗。',3,4,'t',4,3,1,1],
 [12,'盒子字典','盒子字典，字字重千金。',3,1,'t',2,6,0,1],
 [13,'2B铅笔','铅笔中的战斗笔。',1,0,'a',1,0,0,1],
 [16,'万能橡皮','轻轻一擦世界就清净了。',2,1,'a',2,3,0,0],
 [17,'三角钢尺','总以为自己是飞机的尺子。',8,1,'t',4,4,0,2],
 [19,'鼻涕胶水','粘得很稳，嗯，很稳。',2,0,'a',1,2,0,0],
 [20,'削笔机','不要把铅笔以外的东西插进去。',8,2,'a',3,2,0,1],
 [21,'修正带','比橡皮还凶狠的角色。',3,8,'t',5,6,0,2],
 [22,'计算器','光是嘀嘀声就能烦死人了。',8,3,'a',5,4,0,0],
 [23,'夏日惊喜','不知道谁暑期度假带回来的箱子，别随便打开。',9,8,'t',6,4,1,1],
 [25,'量角器','求角度相等的证明题可不能用这玩意来做哟！',9,3,'a',6,2,0,1],
 [26,'游标卡尺','高精度测量工具，尺子中的白马王子。',9,8,'t',7,5,0,2],
 [29,'金龙召唤令','能召唤出金龙的神奇令牌。',7,6,'t',9,6,2,0],
 [30,'龙尾之刺','有力的龙尾之刺，具有很强的威力，还是躲远点比较好。',7,5,'a',9,2,1,0],
 [31,'幽灵糖果','小幽灵研制的糖果。',3,6,'a',4,1,0,2],
 [32,'鬼脸南瓜','爱做鬼脸的南瓜灯。',5,6,'t',6,8,0,1],
 [33,'章鱼嘴','喷你一脸黑漆漆呀脏兮兮哟。',10,9,'a',8,4,0,0],
 [35,'电风扇','和空调比起来，还是自然风更舒服。',8,6,'t',7,6,0,2],
 [36,'狼牙','在荒芜之地留下的印记。',5,7,'a',8,2,1,0],
 [37,'狼头喇叭','奇怪的喇叭，吹起来一股狼的味道。',5,8,'a',8,4,0,1],
 [38,'沙葫芦','挺能装的葫芦，不小心倒出一个沙漠来。',7,1,'t',8,7,1,0],
 [41,'吸水拖把','吸水性超强，和打扫道场的工作很般配。',4,10,'a',5,3,0,1],
 [42,'当当榔头','一对敲起来当当作响的锤子。',8,7,'t',8,8,1,0],
 [43,'万能蒸锅','万能的蒸锅哦。啥都能装。小心被装进去。',7,8,'t',8,10,0,0],
 [44,'大力吸尘器','最强吸尘器，拥有强力的吸附能力，小心你的衣服！',0,0,'t',6,4,1,2],
 [47,'粗麻绳','看似不起眼的粗大麻绳，被捆住还真难受。',4,5,'a',4,3,0,1],
 [48,'蛇纹皮鞭','悠然蜿蜒的蛇纹图案。',5,4,'a',8,0,0,2],
 [58,'舞蛇笛','吹奏后，能让蛇跳舞的笛子。',5,6,'t',10,5,1,2],
 [59,'上课铃','传达室大伯手中的秘宝，摇动后，大家都要去上课。',9,1,'a',4,2,0,1],
 [60,'大大气球','非常非常大的气球。',4,1,'a',3,3,0,0],
 [61,'北斗银针','有七点北斗星光的银色法宝。',9,6,'a',10,1,0,2],
 [62,'穿心箭','箭头的形状是一颗心。',9,7,'a',10,1,1,0],
 [69,'莲花座','佛家菩萨用来打坐的莲台。',6,10,'t',12,10,0,2],
 [70,'偃月符','封印了偃月力量的符文。',6,9,'t',12,6,1,2],
 [71,'燕尾剪','二月春风似剪刀，燕子低舞迎春笑。',6,5,'a',12,4,0,1],
 [72,'开天符','据说拥有开天能力的符文，也有可能是蒙人的。',7,10,'t',15,8,2,1],
 [73,'鲤鱼镖','活灵活现，像池塘里的锦鲤。',10,9,'a',12,2,1,0]
];
export const relicItems=rows.map(([no,name,description,a,b,slot,levelReq,stamina,strength,agility])=>{
 const id=String(61020000+no);
 return Object.freeze({itemId:'relic:'+id,name,description,type:slot==='a'?'auxiliary':'talisman',levelReq,
  bonuses:Object.freeze({stamina,strength,agility}),artKey:'relic-'+id,provenance:'source-index-local-effects',originalItemId:id,
  ...('relic:'+id===summerCaseId?summerCaseInfo:{})});
});
const recipes=rows.map(([no,,,a,b],i)=>({
 itemId:relicItems[i].itemId,group:groups[Math.floor(i/9)],
 costs:a?[[material(a),2],...(b?[[material(b),1]]:[])]:[[String(61020000+no),15]]
}));
// Official report 107 cites the broom. The 2012 guides 176178, 535833,
// 109835 explicitly called these seven others weapons. Their current
// equipment slots stay unchanged. This is a local subset, not a full roster.
export const weaponRecipes=[
 {itemId:'local:witch-broom',name:'女巫扫把',medal:'weapon-broom',level:1,costs:[[material(1),2],[material(2),1]]},
 ...[4,8,9,11,23,31,32].map(n=>{
  const key=String(61020000+n),itemId='relic:'+key;
  const {levelReq:level,name}=relicItems.find(item=>item.itemId===itemId);
  return {itemId,name,medal:'weapon-'+key,level,costs:recipes.find(r=>r.itemId===itemId).costs};
 })
];
export function relicCatalog(){return structuredClone({materials,groups,recipes,weaponRecipes});}

// Only a successful forge counts. Gifts, exchanges, drops and ownership
// alone are not proof. Existing relic receipts work without a migration.
export function forgedWeapons(db,account){
 const keys=new Set(db.prepare(`SELECT e.source_id FROM kunta_events e
  JOIN kunta_items i ON i.account=e.account AND i.item_id=e.source_id
   AND i.instance_id=json_extract(e.payload,'$.instanceId')
  WHERE e.account=? AND e.source_kind IN ('craftRelic','craftWeapon')
    AND e.source_id=json_extract(e.payload,'$.itemId')`).all(account).map(r=>r.source_id));
 return weaponRecipes.filter(r=>keys.has(r.itemId)).map(r=>r.itemId);
}
export function weaponRecipe(db,account,bag,body,level){
 const recipe=weaponRecipes.find(r=>r.itemId===body.itemId);
 if(!recipe)throw new ApiError(400,'KUNTA_WEAPON','请在装备合成里选择武器');
 if(forgedWeapons(db,account).includes(body.itemId))throw new ApiError(409,'KUNTA_FORGED','已经合成过这件武器，请查看勋章');
 const held=bag.find(i=>i.item_id===recipe.itemId);
 if(body.instanceId!==(held?.instance_id??null))throw new ApiError(409,'KUNTA_WEAPON_CHANGED','请核对要合成的装备');
 if(level<recipe.level)throw new ApiError(409,'KUNTA_RELIC_LEVEL','昆塔等级还不够');
 return recipe;
}
export function makeWeapon(db,account,state,bag,body,level){
 return debitMaterials(state,weaponRecipe(db,account,bag,body,level));
}
export function relicStock(state){
 const balance={...(state.journeyStock??{})};
 // Read each permanent chest once. Crafting debits the shared relicUsed ledger.
 for(const {chest} of Object.values(state.raids??{})){
  if(chest)balance[chest.itemId]=(balance[chest.itemId]??0)+chest.quantity;
 }
 for(const [key,id] of finds)if(Object.hasOwn(state.explored??{},key))balance[id]=(balance[id]??0)+materialYield*(state.explored[key]?.dropFactor??1);
 balance[material(1)]=state.dojo?.bands??0;balance[material(2)]=state.dojo?.mud??0;
 for(const mat of materials){
  const id=mat.itemId,total=balance[id]??0,used=state.relicUsed?.[id]??0;
  if(!Number.isSafeInteger(total)||!Number.isSafeInteger(used)||used<0||total<used)throw new ApiError(409,'KUNTA_RELIC_STOCK','法宝材料记录不一致');
  balance[id]=total-used;
 }
 return Object.fromEntries(materials.map(m=>[m.itemId,balance[m.itemId]]));
}
export function relicRecipe(bag,itemId,level){
 const recipe=recipes.find(r=>r.itemId===itemId);
 if(!recipe)throw new ApiError(400,'KUNTA_RELIC','没有这个法宝配方');
 if(bag.some(row=>row.item_id===itemId))throw new ApiError(409,'KUNTA_RELIC_OWNED','已经拥有这件法宝，可在装备页查看');
 if(level<relicItems.find(r=>r.itemId===itemId).levelReq)throw new ApiError(409,'KUNTA_RELIC_LEVEL','昆塔等级还不够');
 return recipe;
}
export function makeRelic(state,bag,itemId,level){
 return debitMaterials(state,relicRecipe(bag,itemId,level));
}
function debitMaterials(state,recipe){
 const stock=relicStock(state);
 if(recipe.costs.some(([id,n])=>stock[id]<n))throw new ApiError(409,'KUNTA_RELIC_COST','材料不够，请核对背包');
 for(const [id,n] of recipe.costs){
  if(id===material(1))state.dojo.bands-=n;
  else if(id===material(2))state.dojo.mud-=n;
  else{const used=state.relicUsed??={};used[id]=(used[id]??0)+n;}
 }
 return structuredClone(recipe.costs);
}
