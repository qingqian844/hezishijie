// Episode 2, 家居店. Rows are in on-screen order within a category. Names and
// numeric IDs were cross-checked against the existing configuration. The
// video, not legacy coin equivalents, determines price and currency.
// Keys starting with local- identify drawings without an established SKU.
const showroom = (category,video,rows) => rows.map(([videoSlot,id,key,name,price,width,currency='coins',vip=false])=>
  Object.freeze({
    id,key,name,price,currency,width,height:width,category,videoSlot,
    ...(vip?{vip:true}:{}),image:'/legacy/life/showroom/'+key+'.svg',
    source:Object.freeze({video,sourceVideoCell:videoSlot,pricePriority:'video',
      originalIdRecovered:!id.startsWith('local-'),artReconstructed:true,placementSizeReconstructed:true})
  }));
const pages = [
  ...showroom('seating','02 17:31.58',[
    [1,'14395','leaf-table','春天绿色小桌',300,134],
    [2,'14366','skull-table','骷髅雕花桌',260,131],
    [3,'14365','skull-stool','方块骷髅凳',100,93],
    [4,'14349','paw','爪子坐垫',50,108],
    [5,'14346','eraser','橡皮椅子',30,106],
    [6,'14335','pencil-case','铅笔盒书桌',130,170],
    [7,'14332','soda','可乐餐桌',150,142],
    [8,'14328','burger','汉堡坐垫',50,96],
    [9,'14325','cherry','蛋糕沙发',420,160],
    [10,'14313','seed-pod','莲蓬凳',175,108]
  ]),
  ...showroom('bed','02 17:35.69',[
    [1,'local-dragon-bed','dragon','龙舟床',159,215,'crystals'],
    [2,'14394','vine','春天藤蔓床',159,202,'crystals'],
    [3,'14381','sleigh','麋鹿雪橇床',159,209,'crystals'],
    [4,'14358','pumpkin','南瓜幽幽床',750,186],
    [5,'14353','homework','作业满分床',600,190,'coins',true],
    [6,'14307','fluff','茸茸床',600,182,'coins',true],
    [7,'14255','pudding','布丁蛋糕床',900,194],
    [8,'14217','chocolate','巧克力蛋糕床',600,203],
    // Slot 9 is the existing 14196 麋鹿床, not another product.
    [10,'14190','cat','猫头床',800,178]
  ]),
  ...showroom('other','02 18:10',[
    [1,'local-mop','mop','清洁拖把',30,123],
    [2,'local-bin','bin','环保垃圾桶',50,92],
    [3,'local-vacuum','vacuum','吸尘器',159,130,'crystals'],
    [4,'14329','brush','画笔扫把',30,119],
    [5,'14309','tub','藤蔓澡盆',580,151,'coins',true],
    [6,'14065','basin','黄小丫水池',600,121],
    [7,'14064','duck','黄小丫马桶',600,119],
    [8,'14063','bath','黄小丫浴缸',600,164]
  ])
];

// These rows already have matching art in the episode 2 atlases.
const confirmed = [
  ['14398','chandelier','水晶吊灯',79,'crystals','lights','02 17:38'],
  ['14397','aladdin','阿拉丁神灯',79,'crystals','lights','02 17:38'],
  ['14379','snowlamp','雪人吊灯',79,'crystals','lights','02 17:38'],
  ['local-onyx-cat','onyxcat','小黑猫',159,'crystals','decoration','02 17:49'],
  ['14382','christmastree','圣诞快乐树',79,'crystals','decoration','02 17:49'],
  ['14376','snowrug','雪花地毯',100,'coins','decoration','02 17:49'],
  ['14364','breadworm','面包虫沙发',400,'coins','decoration','02 17:55'],
  ['14330','eggrug','煎蛋地毯',80,'coins','decoration','02 18:00']
].map(([id,key,name,price,currency,category,video])=>Object.freeze({
  id,key,name,price,currency,width:category==='lights'?106:118,height:category==='lights'?114:118,category,
  source:Object.freeze({video,originalIdRecovered:!id.startsWith('local-'),pricePriority:'video',
    artReconstructed:true,placementSizeReconstructed:true})
}));

// Keep red badges out of FURNITURE. Older clients only know previews.
// Only a confirmed home checkout can grant these items.
export const SHOWROOM_PREVIEWS=Object.freeze(pages.filter(item=>item.vip));
export const VIDEO_FURNITURE=Object.freeze([...pages.filter(item=>!item.vip),...confirmed]);

export const ENVOY_DECORATIONS=Object.freeze([
  ['14375','圣诞祝福窗帘',210,156,'02 17:56',1,242],
  ['14374','圣诞挂钟',180,120,'02 17:56',2,204],
  ['14343','五道杠窗帘',280,156,'02 18:01',4,216],
  ['14333','粉红楼梯',200,180,'02 18:01',9,0]
].map(([id,name,price,width,video,cell,wallMinY])=>Object.freeze({
  id,name,price,width,height:width,category:'decoration',currency:'coins',vip:true,
  ...(wallMinY?{wallMinY}:{}),
  source:Object.freeze({video,sourceVideoCell:cell,pricePriority:'video',
    originalIdRecovered:true,placementSizeReconstructed:true})
})));
const envoyItems=new Map([...SHOWROOM_PREVIEWS,...ENVOY_DECORATIONS].map(item=>[item.id,item]));
export const envoyFurniture=id=>envoyItems.get(id);
