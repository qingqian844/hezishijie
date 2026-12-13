// Legacy prices plus episode 2 decoded source hats and transport page 02.
// Client prices are never trusted.
export const CATALOG = Object.freeze([
  // The space helmet is a scene gift; shark gear is rented at the pier.
  // Historic claim names are retained only for catalog/custody identity.
  ['space','太空头盔',0,0,{aliases:['10007'],sourceId:'10007',currency:'coins',purchasable:false,claim:'space',claimScene:'mall'}],
  ['shark','鲨鱼帽',0,0,{aliases:['10033'],sourceId:'10033',currency:'coins',purchasable:false,claim:'shark',claimScene:'matou'}],
  ['10022','雪绒兔',100,0,{"currency":"coins","purchasable":true,"communityPage":9,"communityOrder":2}],['10050','棒棒糖',400,0,{"currency":"coins","purchasable":true,"communityPage":9,"communityOrder":0}],['10045','蜗牛帽',100,0,{"currency":"coins","purchasable":true,"communityPage":9,"communityOrder":1,aliases:["snail_hat"]}],['10237','小绿树',312,0,{"currency":"coins","purchasable":true,"communityPage":5,"communityOrder":5}],
  ['10162','荷叶伞',2023,0],['10114','春天花环',313,0,{"currency":"coins","purchasable":true,"communityPage":2,"communityOrder":5}],['10182','蛋糕帽',373,0],
  ['mooncake','月饼帽',910,0],['tiger','虎里糊涂',2022,0],['cattle','牛转乾坤',2021,0],
  ['ice','冰冰凉',1000,0],['ghost','幽灵帽',500,0],['soul','黑幽灵',500,0],
  // config.xml cloths/10119: 100 coins. airballon remains a wearable inventory alias.
  ['10119','七彩热气球',100,0,{aliases:['airballon']}],['smile','音乐薄荷糖',800,0],['n95','N95口罩',200,0],
  ['scarfw','白头巾',0,0],['zztest','阿凡达帽',0,0],['snailcar','尼奔奔蜗牛车',800,2,{sourceId:'40000',aliases:['40000'],currency:'coins',purchasable:true,transportPage:2,mallOrder:2,originalPrice:1000,discountLabel:'8折'}],['diaochan','貂蝉面具',10000,0],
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
  // Decoded community pages 01/02/03/05/09; unknown/sold-out/membership cards remain preview-only.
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
  ["10075","龙帽",1000,0,{"currency":"coins","purchasable":false,"communityPage":5,"communityOrder":8,"previewReason":"membership-unavailable"}]
,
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
  rainmaking:rule(30,25000,500,50), dumplings:rule(15,10000,500,20,'round'), jiaozi:rule(10,1000,1000),
  zuma:rule(5,10000,500,20), pinball:rule(2,60,60,1,'floor',{entryCost:20}),
  driving_license:rule(15,5,0,1,'floor',{grant:'drivingLicense',requiredScore:5}),
  assemble_no7:rule(5,6,0,1,'floor',{grant:'no7',requiredScore:6}),
  '24point':rule(5,1,10,.1), sokoban:rule(2,100,0), capmatching:rule(5,100000,0),
  mailhelper:rule(5,100000,0), frogjump:rule(5,100000,0), park_car:rule(5,100000,0),
  gotomouth:rule(5,100000,0), tetris:rule(5,100,200,.5), gomoku:rule(10,10,10,1,'floor',{allowedScores:[1,3,10]}), yinwei:rule(5,1000000,0)
});
export const GEM_NAMES = Object.freeze(['鹅卵石','花生石','月光白钻','猫眼石','祖母绿','尖晶石','红宝石','琥珀','樱桃石','紫牙乌','黑金刚','炫彩石']);
export const SAVE_SLOTS = Object.freeze(['yinwei','moodnote','sokoban','park_car','24point','jiaozi','supperzzle','tetris','zuma']);
