// Episode 1 06:35, 14:48–16:35 and episode 3 03:00–04:10. The occupants'
// rooms show these designs, not their prices. Match the permanent furniture
// catalog in config.xml (not the separately numbered model-house patterns).
const collection = [
  // id, drawing, name, coins, width, height, original kind, min anchor y
  [14090,'princess','粉红公主床',1400,210,186,2],
  [14091,'dream-rabbit','紫兔梦窝窝',800,154,203,2],
  [14092,'dream-bull','红牛梦窝窝',800,155,193,2],
  [14093,'dream-kitty','黄猫梦窝窝',800,163,167,2],
  [14094,'dream-blue','蓝怪梦窝窝',800,148,179,2],
  [14095,'dream-bear','绿熊梦窝窝',800,158,169,2],
  [14100,'check-couch','方块沙发',400,184,146,4],
  [14127,'sweet-cup','甜心的杯',50,38,38,5],
  [14128,'sweet-chair','甜心小椅',100,100,127,4],
  [14136,'sweet-screen','甜心屏风',600,193,195,5],
  [14137,'sweet-drawers','甜心抽屉柜',400,94,178,1],
  [14139,'sweet-dining','甜心餐桌',800,176,137,3],
  [14140,'sweet-back','甜心靠椅',500,106,127,4],
  [14142,'stereo','盒兰音响',600,126,91,8],
  [14158,'laptop','盒兰电脑',3000,120,92,8],
  [14229,'sprout-chair','小苗靠椅',80,91,112,4],
  [14245,'piano','章鱼钢琴',1600,286,284,5],
  [14254,'cafe','浪漫咖啡桌',520,157,150,3],
  ...['黄','玫红','紫','橙','绿','红','蓝'].map((suffix,i)=>
    [14256+i,'smile-'+i,'气球小'+suffix,50,125,141,5,143]),
  [14266,'orbit','月球吊灯',350,120,231,6,206],
  [14286,'bunny','白玉兔',65,97,147,4],
  [14287,'jade-bunny','青玉兔',65,97,147,4],
  [14288,'cloud','云月落地灯',150,117,215,6],
  [14315,'rainbow','彩虹床头柜',300,101,110,1],
  [14133,'rose-phone','甜心电话',100,75,72,8],
  [14141,'aqua-tv','盒兰电视',800,147,102,8,119],
  [14108,'pink-library','甜心书柜',300,114,168,1],
  [14278,'pennant','彩旗装饰',35,235,76,5,80],
  [14321,'candy-clock','棒棒糖挂钟',115,90,108,5,110],
  [14121,'canopy','甜心小床',1800,192,261,2],
  [14109,'loveseat','甜心沙发',280,150,102,4],
  [14153,'peas','豌豆魔灯',180,105,167,6]
];

const category={1:'cabinet',2:'bed',3:'seating',4:'seating',5:'decoration',6:'lights',8:'lights'};
export const ROOM_FURNITURE=Object.freeze(collection.map(([sku,key,name,price,width,height,kind,wallMinY])=>
  Object.freeze({
    id:String(sku),key,name,price,currency:'coins',width,height,category:category[kind],
    roomCollection:true,...(wallMinY?{wallMinY}:{}),image:'/legacy/life/showroom/'+key+'.svg',
    source:Object.freeze({priceSource:'config.xml',originalConfigKind:kind,
      artReconstructed:true,placementSizeReconstructed:true,purchaseNotObserved:true})
  })));

// 问世名单见 2012 年 8 月 23 日开学季公告。只确认品名，沿用本机
// 同类家具的盒币价格和永久摆放规则，避免占用 14xxx 原版或寄售编号。
export const FOREST_FURNITURE=Object.freeze([
  ['hippo','河马饮水机',180,113,168,'lights'],
  ['dragonfly','红蜻蜓',65,136,90,'decoration',98],
  ['desk','蘑菇课桌凳',280,197,134,'seating']
].map(([key,name,price,width,height,category,wallMinY])=>Object.freeze({
  id:'local-forest-'+key,name,price,width,height,category,currency:'coins',...(wallMinY?{wallMinY}:{}),
  image:'/legacy/life/showroom/forest-'+key+'.svg',previewDurationLabel:'本机价 · 永久',
  source:Object.freeze({announcement:399108,nameRecovered:true,originalIdRecovered:false,priceRecovered:false,
    artReconstructed:true,placementSizeReconstructed:true})
})));

// Existing hanging art is still movable at its old locations. Enabling the
// upper wall does not change the floor bounds of beds or tables.
const wallItems=new Set(['14341','14347','14387','14386','14385','14384','14383','14378','14377',
  '14363','14362','14361','14398','14379','14351']);
export function wallMinimum(item){
  return item.wallMinY || (wallItems.has(item.id)?item.height:undefined);
}
