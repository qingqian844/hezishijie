// Coordinates are foot points on the 1024 x 630 stage. The three tours use
// regular shop/warehouse IDs, not pattern IDs. These are proposed layouts,
// never default inventory or replacements for a player's existing room.
export const ROOM_TOURS=Object.freeze([
  ['guest','海洋客房','客厅','ocean','03 · 03:21',[
    [14266,512,216],[14321,654,207],[14288,174,424],
    [14093,282,430],[14091,428,427],[14092,582,429],[14094,741,418],
    [14136,881,505],[14064,930,532],[14065,864,470],[14063,821,540],
    ...[138,302,466,630].flatMap((x,i)=>[[14139,x,517],[14127,x+43,466],[14128,x+(i%2?9:-9),540,i%2?180:0]])
  ]],
  ['study','琴键书房','书房','paradise','03 · 03:25',[
    ['local-mop',170,427],['local-bin',226,429],
    [14229,301,424],[14254,398,449],[14229,498,424],[14254,593,438],
    [14229,284,535],[14254,381,540],[14229,485,534],[14254,587,540],
    [14100,921,486],[14254,823,519]
  ]],
  ['bedroom','星空卧室','卧室','summer-starry','01 · 06:35 / 03 · 03:48',[
    [14387,719,174],[14383,930,124],[14386,160,232],[14386,928,224],
    [14378,80,245],[14385,425,103],[14141,554,153],[14351,424,185],
    ...[14257,14262,14258,14261,14259,14256].map((id,i)=>[id,[80,209,351,501,651,808][i],i%2===0?151:144]),
    [14389,145,386],[14137,239,417],[14093,348,429],[14245,542,424],
    [14136,105,512],[14090,737,471],[14121,890,481],[14315,282,456],
    [14335,218,538],[14109,344,505],[14346,403,540],[14140,498,540],
    [14286,581,539],[14286,656,539],[14287,731,539],[14254,840,540],
    [14153,694,396],[14063,93,540]
  ]]
].map(([id,name,category,wall,video,layout])=>Object.freeze({
  id:'tour-'+id,name,category,wall:'local-'+wall,video,
  pieces:Object.freeze(layout.map(([itemId,x,y,rotation=0])=>Object.freeze({itemId:String(itemId),x,y,rotation})))
})));

// itemList.xml: type_homeMateria / type_yangBan_1..7. The material list is in
// drawer order from 01 16:10–16:12, not sorted by the numerical IDs.
export const MODEL_MATERIALS=Object.freeze([
  [2,'小木块','电器','logs'],[9,'七彩油漆桶','休闲','paint'],[1,'纸板','卫生','sheet'],
  [6,'小木刷','柜架','woodbrush'],[4,'棉布','卫生','cotton'],[8,'小铁锤','柜架','hammer'],
  [5,'粉色颜料','桌椅','tube'],[3,'麻布','桌椅','linen'],[7,'小铁钉','电器','nails'],[10,'蜗牛卷尺','休闲','tape']
].map(([n,name,group,key])=>Object.freeze({
  id:String(31000000+n),name,group,key,image:'/legacy/life/materials/'+key+'.svg'
})));

// The original file has intermediate sketches as well as finished objects.
// Use the completed IDs, never their "no" aliases (some aliases collide).
// The family groupings come from the named sets; silhouettes and anchor
// points below are our reconstruction, not historical build recipes.
const shapes=Object.freeze({
  bookcase:[155,229],rack:[189,121],closet:[174,248],drawers:[150,149],tv:[213,188],
  sofa:[235,170],seat:[142,162],swing:[194,249],stool:[105,102],table:[201,123],
  desk:[222,171],mirror:[172,207],lounge:[212,137],rug:[324,111],bed:[248,215],
  den:[180,214],lamp:[108,222],sink:[151,146],tub:[240,153],loo:[130,151],
  grill:[196,166],cooker:[202,182],fridge:[161,258],washer:[173,179],towel:[165,135],
  slide:[246,236],seesaw:[270,137],ladder:[130,235],wheel:[195,192],bike:[185,195],
  heart:[138,134],painting:[163,146],piano:[206,188],teddy:[153,173],car:[184,129],
  clock:[115,139],cooler:[112,208],cone:[145,214],cube:[102,110],drums:[236,199]
});
const groups={1:'柜架',2:'休闲',3:'桌椅',4:'电器',5:'卫生',6:'休闲'};
function room(index,name,category,wall,style,contents){
  // Several strawberry pieces have the generic 33 tag even on the WC.
  // Keep the raw type but point the player to the pictured furniture group.
  const categoryById={65:'柜架',82:'卫生',84:'柜架',86:'柜架',89:'卫生',92:'卫生'};
  // 7k7k 583958 identifies two sources. Keep the material IDs beside the
  // specific pieces so both the room preview and the workshop use them.
  const rewards={196:'31000010',198:'31000009'};
  const pieces=contents.map(([n,label,kind,shape,x,y,reverse],slot)=>{
    const [width,height]=shapes[shape];
    return Object.freeze({id:String(30010000+n),name:label,type:30+kind,group:categoryById[n]||groups[kind],shape,
      ...(rewards[n]?{rewardId:rewards[n]}:{}),x,y,width,height,rotation:reverse?180:0,slot});
  });
  return Object.freeze({id:String(32000000+index),name,category,wall:'local-'+wall,style,
    cols:4,rows:Math.ceil(pieces.length/4),pieces:Object.freeze(pieces)});
}
export const PATTERN_ROOMS=Object.freeze([
  room(27,'音乐客厅','客厅','paradise','music',[
    [296,'音响双人沙发',3,'sofa',344,449],[299,'多彩架子鼓',6,'drums',672,438],
    [293,'音乐魔方凳',3,'cube',471,512],[294,'炫彩魔方凳',3,'cube',587,521]
  ]),
  room(1,'草莓派对','客厅','garden','berry',[
    [3,'草莓电视柜',1,'tv',525,424],[5,'草莓格子架',1,'bookcase',233,436],
    [8,'草莓秋千椅',3,'swing',785,454],[11,'草莓圈圈凳',3,'stool',396,507]
  ]),
  room(2,'春暖花开','客厅','spring','country',[
    [19,'田园碎花柜',1,'closet',715,427],[22,'田园地毯套装',6,'rug',472,449],
    [16,'田园格子沙发',3,'sofa',357,465],[14,'田园细藤茶几',3,'table',579,501]
  ]),
  room(3,'草莓书房','书房','garden','berry',[
    [27,'草莓多格柜',1,'drawers',224,424],[33,'草莓另类书架',1,'bookcase',765,427],
    [30,'草莓斑点书桌',3,'desk',508,455],[25,'草莓双人沙发',3,'sofa',350,538]
  ]),
  room(4,'快乐烧烤','厨房','spring','country',[
    [42,'桂木壁橱',1,'rack',616,253],[37,'桂木洗水池',5,'sink',205,441],
    [45,'桂木立地柜',1,'closet',385,425],[39,'美味烧烤架',1,'grill',777,446],
    [47,'蘑菇伞圆桌',3,'table',549,520],[35,'蘑菇伞小凳',3,'stool',376,531]
  ]),
  room(5,'花房卧室','卧室','garden','flower',[
    [49,'芬芳壁架',1,'rack',456,237],[51,'芬芳雕花衣柜',1,'closet',235,445],
    [54,'芬芳梳妆台',3,'mirror',737,439],[57,'芬芳绒绒床',2,'bed',461,489],
    [58,'芬芳摇摇椅',3,'seat',796,533]
  ]),
  room(6,'草莓卧室','卧室','rainbow','berry',[
    [65,'草莓衣柜',3,'closet',751,439],[60,'草莓梦窝窝',3,'den',499,432],
    [62,'草莓梳妆台',3,'mirror',235,452],[68,'草莓躺椅',3,'lounge',606,529]
  ]),
  room(7,'春天广场','休闲','spring','candy',[
    [72,'彩虹爬梯',3,'ladder',418,384],[76,'欢乐滚筒',3,'wheel',593,424],
    [81,'炫彩滑滑梯',3,'slide',220,464],[78,'炫彩漫步机',3,'bike',806,482],
    [74,'松木跷跷板',3,'seesaw',442,540]
  ]),
  room(8,'草莓浴室','卫生间','garden','berry',[
    [84,'草莓毛巾架',3,'towel',357,267],[86,'草莓立地柜',3,'closet',761,433],
    [82,'草莓马桶',3,'loo',205,461],[89,'草莓洗手池',3,'sink',381,455],
    [92,'草莓大浴缸',3,'tub',593,513]
  ]),
  room(9,'蘑菇客厅','客厅','magic','mushroom',[
    [96,'蘑菇伞壁架',1,'rack',475,244],[104,'蘑菇伞电视柜',1,'tv',540,423],
    [98,'蘑菇伞个性架',1,'bookcase',790,441],[108,'蘑菇落地灯',4,'lamp',153,441],
    [94,'蘑菇伞沙发',3,'sofa',318,467],[101,'树桩大圆桌',3,'table',601,516]
  ]),
  room(10,'蘑菇卧室','卧室','orchard','mushroom',[
    [115,'蘑菇衣柜',1,'closet',279,429],[112,'蘑菇梳妆台',3,'mirror',756,439],
    [118,'蘑菇摇摇床',2,'bed',495,482],[110,'蘑菇鞋柜',1,'drawers',228,536]
  ]),
  room(11,'蘑菇洗手间','卫生间','magic','mushroom',[
    [123,'蘑菇毛巾架',1,'towel',690,263],[121,'蘑菇储物架',1,'bookcase',229,433],
    [126,'蘑菇洗手池',5,'sink',448,434],[119,'蘑菇坐便器',5,'loo',797,452],
    [129,'蘑菇浴池',5,'tub',599,525]
  ]),
  room(12,'蘑菇餐厅','厨房','orchard','mushroom',[
    [132,'蘑菇双开冰箱',4,'fridge',257,443],[137,'蘑菇碗柜',1,'bookcase',461,416],
    [140,'蘑菇灶台',1,'cooker',738,439],[134,'蘑菇长条桌',3,'table',519,534]
  ]),
  room(13,'蜂蜂小窝','特殊','forest','honey',[
    [141,'蜂蜂壁画',6,'painting',500,232],[145,'蜂巢多格柜',1,'bookcase',229,436],
    [151,'花朵大床',2,'bed',726,452],[143,'蜂蜂沙发',3,'sofa',447,447],
    [148,'蜂蜂餐桌',3,'table',586,534]
  ]),
  room(14,'蘑菇书房','书房','forest','mushroom',[
    [161,'蘑菇多格壁架',1,'rack',702,221],[158,'蘑菇书柜',1,'bookcase',417,410],
    [152,'蘑菇画板',6,'painting',216,380],[156,'蘑菇钢琴',6,'piano',716,457],
    [154,'蘑菇电脑桌',3,'desk',362,510]
  ]),
  room(15,'抱抱熊客厅','客厅','spring','cocoa',[
    [165,'抱抱熊壁架',1,'rack',455,238],[172,'抱抱熊展示柜',1,'bookcase',233,423],
    [174,'熊掌落地灯',4,'lamp',840,421],[163,'抱抱熊单人沙发',3,'seat',389,458],
    [167,'抱抱熊躺椅',3,'lounge',674,461,1],[169,'抱抱熊茶几',3,'table',512,523]
  ]),
  room(16,'抱抱熊卧室','卧室','rainbow','cocoa',[
    [176,'爱心抱抱熊',6,'teddy',624,425],[178,'抱抱熊衣柜',1,'closet',222,436],
    [180,'抱抱熊梳妆台',3,'mirror',810,442],[183,'熊熊梦窝窝',2,'den',430,470]
  ]),
  room(17,'抱抱熊浴室','卫生间','spring','cocoa',[
    [186,'小熊纸巾袋',6,'heart',581,229],[190,'抱抱熊多格柜',1,'bookcase',778,437],
    [185,'抱抱熊坐便器',5,'loo',220,438],[188,'抱抱熊洗手池',5,'sink',430,439],
    [193,'熊熊浴缸',5,'tub',600,514]
  ]),
  room(18,'玩具总动员','休闲','rainbow','candy',[
    [196,'绒绒抱抱熊',6,'teddy',505,420],[198,'小丑泡泡池',6,'tub',230,469],
    [202,'熊熊躺椅沙发',3,'lounge',764,458,1],[194,'汽车嘟嘟',6,'car',532,526]
  ]),
  room(19,'抱抱熊书房','书房','forest','cocoa',[
    [210,'熊熊创意壁架',1,'rack',554,251],[204,'抱抱熊画架',1,'painting',267,423],
    [213,'熊熊转转书架',1,'bookcase',740,430],[207,'抱抱熊书桌',3,'desk',492,482]
  ]),
  room(20,'月半弯客厅','客厅','summer-starry','moon',[
    [229,'月亮挂钟',6,'clock',647,196],[220,'月半弯壁架',1,'rack',377,236],
    [218,'月半弯置物架',1,'bookcase',170,445],[225,'月半弯电视柜',1,'tv',516,417],
    [227,'月亮落地灯',4,'lamp',822,430],[216,'月半弯沙发',3,'sofa',341,483],
    [222,'星星小桌',3,'table',650,501]
  ]),
  room(21,'月半弯卧室','卧室','summer-starry','moon',[
    [233,'月亮衣柜',1,'closet',257,432],[236,'月亮梦窝窝',2,'den',516,437],
    [231,'月亮摇摇椅',3,'seat',727,476]
  ]),
  room(22,'抱抱熊厨房','厨房','garden','cocoa',[
    [241,'熊熊挂袋',6,'heart',386,223],[243,'抱抱熊壁橱',1,'rack',676,223],
    [245,'抱抱熊冰箱柜',1,'fridge',238,431],[250,'抱抱熊灶台',1,'cooker',683,439],
    [247,'小小南瓜桌',3,'table',441,494]
  ]),
  room(23,'冰雪天地','特殊','ice','ice',[
    [252,'企鹅地毯',6,'rug',530,444],[254,'企鹅饮水机',6,'cooler',406,417],
    [256,'冰冰梦窝窝',2,'den',761,437],[258,'北极熊沙发',3,'sofa',248,465],
    [261,'企鹅梳妆台',3,'mirror',571,510]
  ]),
  room(24,'冰冰凉厨房','厨房','ice','ice',[
    [267,'冰冰凉壁橱',1,'rack',448,230],[270,'美味玻璃柜',1,'bookcase',725,431],
    [265,'冰淇淋制造机',6,'cone',257,446],[263,'冰冰凉餐桌',3,'table',481,494]
  ]),
  room(25,'冰冰凉客厅','客厅','ice','ice',[
    [276,'冰冰凉壁橱',1,'rack',599,224],[274,'雪花电视柜',1,'tv',663,425],
    [279,'冰冰凉沙发',3,'sofa',303,457],[272,'冰冰凉小桌',3,'table',538,515]
  ]),
  room(26,'冰冰凉浴室','卫生间','ice','ice',[
    [283,'冰冰凉衣柜',1,'closet',758,441],[287,'天使洗衣机',4,'washer',553,424],
    [285,'鲤鱼洗手池',5,'sink',257,440],[290,'冰冰凉浴缸',5,'tub',429,520],
    [281,'雪花小地毯',6,'rug',701,535]
  ])
]);

// These are the finished objects pictured in the model houses, never shop
// offers. Only the catalogue IDs, names and material families survive. The
// pairing and the one-per-design rule below are explicit local rules.
const patternCategories={
  cabinet:['bookcase','rack','closet','drawers'],
  seating:['sofa','seat','swing','stool','table','desk','lounge','cube'],
  bed:['bed','den'],lights:['lamp','tv','cooker','fridge','washer','cooler'],
  decoration:['rug','mirror','teddy','heart','painting','clock']
};
export const PATTERN_FURNITURE=Object.freeze(PATTERN_ROOMS.flatMap(model=>
  model.pieces.map(({id,name,width,height,shape,slot,y})=>Object.freeze({
    id,name,width,height,modelId:model.id,cols:model.cols,rows:model.rows,slot,
    category:Object.keys(patternCategories).find(k=>patternCategories[k].includes(shape))||'other',
    ...(y<260?{wallMinY:Math.max(150,height)}:{})
  }))
));
const patternsById=new Map(PATTERN_FURNITURE.map(item=>[item.id,item]));
export const patternFurniture=id=>patternsById.get(id);
const costs=Object.fromEntries([...new Set(MODEL_MATERIALS.map(m=>m.group))].map(group=>[
  group,Object.freeze(MODEL_MATERIALS.filter(m=>m.group===group).map(({id})=>Object.freeze({id,quantity:1})))
]));
export const PATTERN_FORGING=Object.freeze({
  local:true,version:'local-pattern-v1',limit:1,costs:Object.freeze(costs)
});

export const HOME_MODELS=Object.freeze({
  forging:PATTERN_FORGING,
  rooms:Object.freeze([...ROOM_TOURS,...PATTERN_ROOMS]),materials:MODEL_MATERIALS,
  categories:Object.freeze(['客厅','卫生间','厨房','卧室','书房','休闲','特殊'])
});
