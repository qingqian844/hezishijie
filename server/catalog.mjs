// Legacy prices plus episode 2 decoded source hats and transport page 02.
// Client prices are never trusted.
export const CATALOG = Object.freeze([
  // The space helmet is a scene gift; shark gear is rented at the pier.
  // Historic claim names are retained only for catalog/custody identity.
  ['space','太空头盔',0,0,{aliases:['10007'],sourceId:'10007',currency:'coins',purchasable:false,claim:'space',claimScene:'mall'}],
  ['shark','鲨鱼帽',0,0,{aliases:['10033'],sourceId:'10033',currency:'coins',purchasable:false,claim:'shark',claimScene:'matou'}],
  ['10022','雪绒兔',100,0,{"currency":"coins","purchasable":true,"communityPage":9,"communityOrder":2}],['10050','棒棒糖',400,0,{"currency":"coins","purchasable":true,"communityPage":9,"communityOrder":0}],['10045','蜗牛帽',100,0,{"currency":"coins","purchasable":true,"communityPage":9,"communityOrder":1,aliases:["snail_hat"]}],['10237','小绿树',312,0,{"currency":"coins","purchasable":true,"communityPage":5,"communityOrder":5}],
  ["10162","荷叶伞",199,0,{"currency":"crystals","purchasable":true,"communityPage":4,"communityOrder":1,"description":"保护皮肤，防止晒伤！为你抵挡大太阳！"}],['10114','春天花环',313,0,{"currency":"coins","purchasable":true,"communityPage":2,"communityOrder":5}],['10182','蛋糕帽',373,0],
  ['mooncake','月饼帽',910,0],['tiger','虎里糊涂',2022,0],['cattle','牛转乾坤',2021,0],
  ["ice","冰冰凉",179,0,{"currency":"crystals","purchasable":true,"communityPage":4,"communityOrder":5,"sourceId":"10159","aliases":["10159"],"originalPrice":199,"discountLabel":"9折","description":"太热了，快把自己伪装成冰块吧！"}],['ghost','幽灵帽',500,0],['soul','黑幽灵',500,0],
  // config.xml cloths/10119: 100 coins. airballon remains a wearable inventory alias.
  ["10119","七彩热气球",100,0,{"currency":"coins","purchasable":true,"communityPage":8,"communityOrder":6,"aliases":["airballon"],"description":"带你环游盒子世界。"}],['smile','音乐薄荷糖',800,0],['n95','N95口罩',200,0],
  ['scarfw','白头巾',0,0,{aliases:['10028']}],['zztest','阿凡达帽',0,0,{aliases:['10110']}],['snailcar','尼奔奔蜗牛车',800,2,{sourceId:'40000',aliases:['40000'],currency:'coins',purchasable:true,transportPage:2,mallOrder:2,originalPrice:1000,discountLabel:'8折'}],['diaochan','貂蝉面具',10000,0],
  // IDs: source config.xml cars/1261-1290; prices/currencies: decoded 649.057935s frame.
  // Confirmed crystal prices use the authoritative box-crystal shop ledger.
  ['40034','飞翔的茶杯',100,2,{currency:'coins',purchasable:true,aliases:['teacup'],mallPage:2,mallOrder:0}],
  ['40029','雪娃娃车',239,2,{currency:'crystals',purchasable:true,originalPrice:299,discountLabel:'8折',mallPage:2,mallOrder:1}],
  ['40004','F6直升机',10000,2,{currency:'coins',purchasable:true,aliases:['f6'],mallPage:2,mallOrder:2}],
  ['40028','空中一号',299,2,{currency:'crystals',purchasable:true,mallPage:2,mallOrder:3}],
  ['40009','飞天兔子',10000,2,{currency:'coins',purchasable:true,mallPage:2,mallOrder:4}],
  ['40008','铁牛牛',5151,2,{currency:'coins',purchasable:true,mallPage:2,mallOrder:5,aliases:["tieniuiniu"]}],
  ['40007','跑跑虎',100000,2,{currency:'coins',purchasable:true,mallPage:2,mallOrder:6,aliases:["paopaohu"]}],
  ['40006','007车',100000,2,{currency:'coins',purchasable:true,mallPage:2,mallOrder:7,aliases:["zhentan007"]}],
  ['40005','欧雷雷鲨鱼车',100000,2,{currency:'coins',purchasable:true,mallPage:2,mallOrder:8}],
  // 第二集 10:40，交通工具 02。背包仍使用原生八向车包名称，数字 ID 指向同一辆车。
  ['falalabaozi','法拉拉豹子车',50000,2,{sourceId:'40002',aliases:['40002'],currency:'coins',purchasable:true,transportPage:2,mallOrder:0}],
  ['aomamabanma','奥马马斑马车',10000,2,{sourceId:'40001',aliases:['40001'],currency:'coins',purchasable:true,transportPage:2,mallOrder:1}],
  // Decoded community pages 01–09; unknown/sold-out/membership cards remain preview-only.
  ["10366","吉祥格格",199,0,{"currency":"crystals","purchasable":true,"communityPage":1,"communityOrder":0}],
  ["10358","摩羯座",199,0,{"currency":"crystals","purchasable":true,"communityPage":1,"communityOrder":1}],
  ["10037","小龙人",null,0,{"currency":"crystals","purchasable":false,"communityPage":1,"communityOrder":2,"previewReason":"sold-out","priceLabel":"价格未确认"}],
  ["10032","牛仔帽",null,0,{"currency":"crystals","purchasable":false,"communityPage":1,"communityOrder":3,"previewReason":"sold-out","priceLabel":"价格未确认"}],
  ["10141","粽子帽",199,0,{"currency":"crystals","purchasable":true,"communityPage":1,"communityOrder":4}],
  ["10055","奥特曼",159,0,{"currency":"crystals","purchasable":true,"communityPage":1,"communityOrder":5,"originalPrice":199,"discountLabel":"8折"}],
  ["10179","天蓬元帅",199,0,{"currency":"crystals","purchasable":true,"communityPage":1,"communityOrder":6}],
  ["10254","超人勇士帽",299,0,{"currency":"crystals","purchasable":true,"communityPage":1,"communityOrder":7}],
  ["10121","盒花开",313,0,{"currency":"coins","purchasable":true,"communityPage":1,"communityOrder":8}],
  ["10120","向日葵假面",313,0,{"currency":"coins","purchasable":true,"communityPage":2,"communityOrder":0,aliases:["sunflower"]}],
  ["10118","大白菜",100,0,{"currency":"coins","purchasable":true,"communityPage":2,"communityOrder":1}],
  ["10117","嫩绿小芽",313,0,{"currency":"coins","purchasable":true,"communityPage":2,"communityOrder":2}],
  ["10116","胖燕子",313,0,{"currency":"coins","purchasable":true,"communityPage":2,"communityOrder":3}],
  ["10115","大眼蛙",313,0,{"currency":"coins","purchasable":true,"communityPage":2,"communityOrder":4}],
  ["10106","智慧花盆",100,0,{"currency":"coins","purchasable":true,"communityPage":2,"communityOrder":6,aliases:["zhihuihuapen"]}],
  ["10195","蝴蝶飞",299,0,{"currency":"crystals","purchasable":true,"communityPage":2,"communityOrder":7}],
  ["10271","女巫套装",399,0,{"currency":"crystals","purchasable":true,"communityPage":2,"communityOrder":8,"originalPrice":499,"discountLabel":"8折"}],
  ["10355","爱神之子",499,0,{"currency":"crystals","purchasable":true,"communityPage":3,"communityOrder":0}],
  ["10365","水瓶座",199,0,{"currency":"crystals","purchasable":true,"communityPage":3,"communityOrder":1,"aliases":["aquarius"]}],
  ["10356","雪儿公主",99,0,{"currency":"crystals","purchasable":true,"communityPage":3,"communityOrder":2}],
  ["10353","爱心烛焰",100,0,{"currency":"coins","purchasable":true,"communityPage":3,"communityOrder":3}],
  ["10354","射手座",199,0,{"currency":"crystals","purchasable":true,"communityPage":3,"communityOrder":4}],
  ["10268","天蝎座",199,0,{"currency":"crystals","purchasable":true,"communityPage":3,"communityOrder":5}],
  ["10270","大灰狼帽",99,0,{"currency":"crystals","purchasable":true,"communityPage":3,"communityOrder":6}],
  ["10265","蝙蝠侠",239,0,{"currency":"crystals","purchasable":false,"communityPage":3,"communityOrder":7,"previewReason":"wear-source-unavailable","originalPrice":299,"discountLabel":"8折"}],
  ["10264","天秤座",199,0,{"currency":"crystals","purchasable":true,"communityPage":3,"communityOrder":8}],
  ["10243","双子座",199,0,{"currency":"crystals","purchasable":true,"communityPage":5,"communityOrder":0}],
  ["10241","可爱小红帽",99,0,{"currency":"crystals","purchasable":true,"communityPage":5,"communityOrder":1}],
  ["10240","金牛座",159,0,{"currency":"crystals","purchasable":true,"communityPage":5,"communityOrder":2,"originalPrice":199,"discountLabel":"8折"}],
  ["10163","长鼻子大象",179,0,{"currency":"crystals","purchasable":true,"communityPage":5,"communityOrder":3,"originalPrice":199,"discountLabel":"9折"}],
  ["10238","白羊座",199,0,{"currency":"crystals","purchasable":true,"communityPage":5,"communityOrder":4}],
  ["10236","双鱼座",199,0,{"currency":"crystals","purchasable":true,"communityPage":5,"communityOrder":6}],
  ["10034","猫头鹰面罩",null,0,{"currency":"crystals","purchasable":false,"communityPage":5,"communityOrder":7,"previewReason":"sold-out","priceLabel":"价格未确认"}],
  ["10075","龙帽",1000,0,{"currency":"coins","purchasable":false,"communityPage":5,"communityOrder":8,"previewReason":"membership-unavailable"}],
  // 社区 04 · 第二集 11:47
  ["10259","处女座",199,0,{"currency":"crystals","purchasable":true,"communityPage":4,"communityOrder":0,"description":"事事认真，有效率，是谦虚的典范。"}],
  ["10252","狮子座",199,0,{"currency":"crystals","purchasable":true,"communityPage":4,"communityOrder":2,"description":"我们既果敢，又有胆略，相信自己的力量。"}],
  ["10161","冰凉西瓜",199,0,{"currency":"crystals","purchasable":true,"communityPage":4,"communityOrder":3,"description":"咬一口，清凉一夏！"}],
  ["10160","冰凉企鹅",199,0,{"currency":"crystals","purchasable":true,"communityPage":4,"communityOrder":4,"description":"给你北极的凉意！"}],
  ["10246","巨蟹座",159,0,{"currency":"crystals","purchasable":true,"communityPage":4,"communityOrder":6,"originalPrice":199,"discountLabel":"8折","description":"洋溢着孩子般的纯洁和天真，我是夏天开始的星座。"}],
  ["10245","酷酷王子",199,0,{"currency":"crystals","purchasable":true,"communityPage":4,"communityOrder":7,"description":"我是帅气的酷酷王子，我将是公主的守护神。"}],
  ["10244","贝贝公主",199,0,{"currency":"crystals","purchasable":true,"communityPage":4,"communityOrder":8,"description":"我是可爱的小公主，开心与快乐伴随我左右。"}],
  // 社区 06 · 第二集 11:53
  ["10017","红仔仔",199,0,{"currency":"crystals","purchasable":true,"communityPage":6,"communityOrder":0,"description":"一起放鞭炮，过大年喽！"}],
  ["10016","黑妞妞",199,0,{"currency":"crystals","purchasable":true,"communityPage":6,"communityOrder":1,"description":"一起放鞭炮，过大年喽！"}],
  ["10076","龙王帽",199,0,{"currency":"crystals","purchasable":true,"communityPage":6,"communityOrder":2,"description":"龙争虎斗装备！"}],
  ["10031","雪糕飞行器",null,0,{"currency":"crystals","purchasable":false,"communityPage":6,"communityOrder":3,"previewReason":"sold-out","priceLabel":"价格未确认","description":"金字塔拍卖会，绝版装备！"}],
  ["10105","融融雪地靴",199,0,{"currency":"crystals","purchasable":true,"communityPage":6,"communityOrder":4,"description":"交换礼物盒，爱分享的小盒子才有机会得到。"}],
  ["10081","乐茸茸",99,0,{"currency":"crystals","purchasable":true,"communityPage":6,"communityOrder":5,"description":"快乐的茸茸可厉害了，一个头能顶仨球！"}],
  ["10224","圣诞老人",1000,0,{"currency":"coins","purchasable":false,"communityPage":6,"communityOrder":6,"previewReason":"membership-unavailable","description":"圣诞节特殊装备哦。"}],
  ["10083","响铛铛",99,0,{"currency":"crystals","purchasable":true,"communityPage":6,"communityOrder":7,"description":"铛铛当，铛铛当，铃儿响铛铛！"}],
  ["10082","麋鹿小小",99,0,{"currency":"crystals","purchasable":true,"communityPage":6,"communityOrder":8,"description":"跟着圣诞老人从天上来的！"}],
  // 社区 07 · 第二集 12:00
  ["10086","急速滑板",null,0,{"currency":"crystals","purchasable":false,"communityPage":7,"communityOrder":0,"previewReason":"sold-out","priceLabel":"价格未确认","description":"酷啊！让开，别挡道，滑板速度很快！"}],
  ["10085","风火轮",null,0,{"currency":"crystals","purchasable":false,"communityPage":7,"communityOrder":1,"previewReason":"sold-out","priceLabel":"价格未确认","description":"脚踩风火轮，天冷也不怕！"}],
  ["10038","面包移动城堡",null,0,{"currency":"crystals","purchasable":false,"communityPage":7,"communityOrder":2,"previewReason":"sold-out","priceLabel":"价格未确认","description":"金字塔拍卖会，绝版装备！"}],
  ["10030","图坦卡门N世面罩",null,0,{"currency":"crystals","purchasable":false,"communityPage":7,"communityOrder":3,"previewReason":"sold-out","priceLabel":"价格未确认","description":"金字塔拍卖会，绝版装备！"}],
  ["10123","诞生帽",null,0,{"currency":"crystals","purchasable":false,"communityPage":7,"communityOrder":4,"previewReason":"sold-out","priceLabel":"价格未确认","description":"新版盒子世界诞生纪念帽！"}],
  ["10029","尼罗魔毯",null,0,{"currency":"crystals","purchasable":false,"communityPage":7,"communityOrder":5,"previewReason":"sold-out","priceLabel":"价格未确认","description":"金字塔拍卖会，绝版装备！"}],
  ["10023","地狱男爵",null,0,{"currency":"crystals","purchasable":false,"communityPage":7,"communityOrder":6,"previewReason":"sold-out","priceLabel":"价格未确认","description":"金字塔拍卖会，绝版装备！"}],
  ["10147","骷髅发套",null,0,{"currency":"crystals","purchasable":false,"communityPage":7,"communityOrder":7,"previewReason":"sold-out","priceLabel":"价格未确认","description":"金字塔拍卖会，绝版装备！"}],
  ["10206","清凉一夏",100,0,{"currency":"coins","purchasable":true,"communityPage":7,"communityOrder":8,"description":"第三届盒帽设计大赛冠军作品！"}],
  // 社区 08 · 第二集 12:15
  ["paopaotun","泡泡豚",1000,0,{"currency":"coins","purchasable":false,"communityPage":8,"communityOrder":0,"sourceId":"10197","aliases":["10197"],"previewReason":"membership-unavailable","description":"爱吹泡泡的河豚。"}],
  ["10196","微笑斑马",1800,0,{"currency":"coins","purchasable":false,"communityPage":8,"communityOrder":1,"previewReason":"membership-unavailable","description":"微笑面对每一天。"}],
  ["10192","疯狂的兔子",2011,0,{"currency":"coins","purchasable":false,"communityPage":8,"communityOrder":2,"previewReason":"membership-unavailable","description":"会魔法的疯狂兔子！"}],
  ["10191","甜蜜的兔子",2011,0,{"currency":"coins","purchasable":false,"communityPage":8,"communityOrder":3,"previewReason":"membership-unavailable","description":"充满爱心的兔子，爱吃糖果，很开心！"}],
  ["10168","铅笔帽",100,0,{"currency":"coins","purchasable":true,"communityPage":8,"communityOrder":4,"description":"戴上铅笔帽，开心上学校。"}],
  ["beegift","蜜蜂礼包",100,0,{"currency":"coins","purchasable":true,"communityPage":8,"communityOrder":5,"sourceId":"10158","aliases":["10158"],"description":"2010 年六一盒帽比赛的冠军盒帽！"}],
  ["10053","忍者",100,0,{"currency":"coins","purchasable":true,"communityPage":8,"communityOrder":7,"description":"因为是忍者，所以最能忍！"}],
  ["10051","鲜虾鱼板面",800,0,{"currency":"coins","purchasable":true,"communityPage":8,"communityOrder":8,"description":"这位客官，要尝尝鲜虾鱼板面吗？"}],
  // Source camp appearance packages; only world-battle camp claims grant custody.
  ['konglong','恐龙',0,0,{currency:'coins',purchasable:false,claim:'camp'}],
  ['tuzhu','土著帽',0,0,{currency:'coins',purchasable:false,claim:'camp'}]
].map(([id,name,price,type,extra]) => Object.freeze({id,name,price,type,category:type === 2 ? 'transports' : 'caps',...extra,...(extra?.aliases?{aliases:Object.freeze([...extra.aliases])}:{})})));
export const SKINS = Object.freeze(['lightblue','#FFBF0C','#ffbf0c','#ffcc00','#ff9999','#99ccff','#99cc99','#cc99ff','#ffffff','#f8b6c8','pink','yellow','lightgreen','orange','violet']);
// Source core.js skinSelect and paySkinChanging (100 coins; custom: 2000 + gem 12).
export const SKIN_COLORS = Object.freeze([
  ['amber','琥珀黄','#FFBF0C'],['cherry','樱桃粉','#FFC2E2'],['spinel','尖晶蓝','lightblue'],
  ['amethyst','紫牙乌','#B47EF6'],['moon','月光白','#FEFEFA'],['ruby','红宝石','#ff0000'],
  ['catseye','猫眼灰','#CCCCCC'],['diamond','金刚黑','#363B3D'],['emerald','祖母绿','#1CAC2B'],
  ['glass','琉璃色','rgba(255, 255, 255, 0.3)']
].map(([id,name,color])=>Object.freeze({id,name,color})));
export const STARTER_SPIRITS = Object.freeze([
  {id:'seedBaby',name:'木精灵',element:'wood'},
  {id:'dropBaby',name:'水精灵',element:'water'},
  {id:'numbMonkey',name:'火精灵',element:'fire'},
  {id:'thunderMice',name:'雷精灵',element:'thunder'}
].map(Object.freeze));
const rule = (minSeconds,maxScore,maxCoins,scoreDivisor=1,rounding='floor',extra={}) => Object.freeze({minDurationMs:minSeconds*1000,maxScore,maxCoins,scoreDivisor,rounding,...extra});
export const REWARD_RULES = Object.freeze({
  supperzzle:rule(5,1000,1000), catchbaozi:rule(15,500,500), digTreasure:rule(5,6300,63,100),
  rainmaking:rule(30,25000,500,50), dumplings:rule(15,10000,500,20,'round'),
  // 饺子会共 20 盘，每盘至多 4 个亲手做的四档饺子和 30 分齐盘奖，
  // 每关从第三盘起可连击，共至多 10 次。排行记实际分，发币上限不变。
  jiaozi:rule(10,20*(4*40+30)+10*10,1000),
  zuma:rule(5,10000,500,20), pinball:rule(2,60,60,1,'floor',{entryCost:20}),
  driving_license:rule(15,5,0,1,'floor',{grant:'drivingLicense',requiredScore:5}),
  assemble_no7:rule(5,6,0,1,'floor',{grant:'no7',requiredScore:6}),
  '24point':rule(5,1,10,.1), sokoban:rule(2,100,0), capmatching:rule(5,100000,0),
  mailhelper:rule(5,100000,0), frogjump:rule(5,100000,0), park_car:rule(5,100000,0),
  gotomouth:rule(5,100000,0), tetris:rule(5,100,200,.5), gomoku:rule(10,10,10,1,'floor',{allowedScores:[1,3,10]}), yinwei:rule(5,1000000,0)
});
export const GEM_NAMES = Object.freeze(['鹅卵石','花生石','月光白钻','猫眼石','祖母绿','尖晶石','红宝石','琥珀','樱桃石','紫牙乌','黑金刚','炫彩石']);
export const SAVE_SLOTS = Object.freeze(['yinwei','moodnote','sokoban','park_car','24point','jiaozi','supperzzle','tetris','zuma']);
