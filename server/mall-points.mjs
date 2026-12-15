// 02 · 10:54 / 10:58 / 11:14 / 11:34 / 11:35 / 11:45, 03 · 01:01.
// Only the starred products are eligible. Rewards are per order, including
// multi-use packs. Do not derive them from the discounted crystal price.
const awards=Object.freeze(Object.fromEntries([
  [8,['scepter','partyBomb']],
  [10,['10356','10270','10241']],
  [20,['10162','ice','10366','10358','10141','10055','10179','10365','10354','10268','10264',
    '10243','10240','10163','10238','10236','10259','10252','10161','10160','10246','10245','10244','10076']],
  [38,['40029','40028','10254','10195']],
  [50,['10271','10355']]
].flatMap(([points,ids])=>ids.map(id=>[id,points]))));

// Old config.xml: type 20 (80001–80026). These are names for a museum
// catalogue, not SKUs. The nominal XML value 10 isn't a redemption contract.
const exhibits=Object.freeze([
  'Kitty单肩背包','Kitty笔袋7件套','多色圆珠笔','Kitty斜跨包','《会跳舞的密信》','《迷失的神龟学院》',
  'Kitty镶钻贝壳手表','盒子世界立体抱枕','Kitty保温杯','米奇保温杯','Kitty闹钟','有线鼠标','苹果无线鼠标',
  '盒子世界贴纸','盒子梦想系列徽章','盒子成长系列徽章','盒子勇敢系列徽章','盒子世界玩偶','阿狸手机挂件',
  '遥控飞机','三国杀铁盒珍藏版','芭比娃娃-美人鱼','盒子快乐系列徽章','盒子奇幻系列徽章','盒子隐卫系列徽章','绝版盒子电影徽章'
].map((name,i)=>Object.freeze({id:String(80001+i),name})));

export const MALL_POINTS=Object.freeze({awards,exhibits});

export function mallAward(item){
  if(!item||item.currency!=='crystals'||item.purchasable!==true||!Object.hasOwn(awards,item.id))return 0;
  if(item.category==='caps'&&item.communityPage>0||item.category==='transports'&&item.mallPage>0||
    item.magic===true&&item.packSize>1)return awards[item.id];
  return 0;
}
