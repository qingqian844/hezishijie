import {FRUIT} from './dream-fruit.mjs';
import {FLIGHT,ENVOY_FLIGHT,CAPSULE_FLIGHT} from './dream-flight.mjs';

/* Source: original config.xml:756, scene/1001.xml:13,29, mission/data/1003.xml.
 * The recording shows a 50-character dream, irreversible confirmation and 0米.
 * Original growth/economy code is missing. Rates below are reconstructed, not
 * recovered original rules. Growing the vine never awards coins or items. */
export const DREAM_RULES=Object.freeze({
  version:4,provenance:'episodes-1-3/2012-08/local-growth-v4',fruit:FRUIT,
  // Existing integers are preserved: the sign displays tenths of a metre.
  stepsPerMetre:10,friendsPerPage:5,
  maxTextLength:50,initialHeight:0,maxHeight:2000,
  firstPlantCost:0,waterHeight:1,waterPerPairPerUtcDay:1,
  bubbleIntervalMs:60000,bubbleLifetimeMs:600000,bubbleGrowth:1,
  ownPopValues:Object.freeze([4,5,3]),friendBubbleDreamValue:4,maxPopsPerOwnerPerUtcDay:5,
  stages:Object.freeze([{id:'seed',name:'梦想种子',height:0},{id:'sprout',name:'嫩芽',height:1},{id:'vine',name:'成长中的藤',height:5},{id:'leafy',name:'繁茂的藤',height:15},{id:'bloom',name:'开花的梦想',height:30}]),
  reconstructed:Object.freeze(['首次种植免费','灌溉日限与每次长高0.1米','串门云朵 +4；自家按第一、三集出现的 +4、+5、+3 循环，顺序为本地设定','幼藤的冒泡间隔、有效期、数量与成长值','3米开花、结果各档门槛与200米封顶，果泡每颗长高0.1米','藤阶段与高度阈值','好友拜访权限沿用当前服务器'])
});
// 1001.xml:18 names a dreamWingReward exchange, and mission 1003
// links the wing to popping bubbles. Only the hats and their descriptions
// are from config.xml. Their pairing, point costs and binding are local.
export const DREAM_WINGS=Object.freeze([
  {id:'10239',name:'梦想帽',cost:12,description:'梦想帽属于有梦想的你！'},
  {id:'10015',name:'天使之翼',cost:24,description:'祝福的翅膀！'},
  {id:'10060',name:'梦幻天使红',cost:40,description:'天使来啦……大家需要帮助吗？'},
  {id:'10284',name:'梦幻白天使',cost:60,description:'白天使来啦……请问需要帮助吗！'}
].map(Object.freeze));
// The August preview names the dream packs. Their contents, point
// costs and one-time deterministic delivery are local progression rules.
export const DREAM_PACKS=Object.freeze([
  {id:'dream-egg',name:'稀有精灵蛋',cost:48,description:'金钱猫精灵蛋 ×1，会放入孵化箱，等你亲自孵化。',destination:'孵化箱'},
  {id:'dream-farm',name:'美丽新农场',cost:16,description:'棉花种子 ×4、草莓种子 ×4、苹果种子 ×2，送至农场。',destination:'种子仓库'},
  {id:'dream-car',name:'小车变变变',cost:36,description:'能量 ×500、扳手 ×5，送至跑跑车库。',destination:'跑跑车库'},
  {id:'dream-guard',name:'隐卫大丰收',cost:24,description:'中瓶药水 ×3、人参叶 ×2，放入背包，可在隐卫道场使用。',destination:'公民背包'}
].map(Object.freeze));
export const DREAM_SOURCE=Object.freeze({
  title:'梦想之藤',subtitle:'每个人都有一个梦想',prompt:'小盒子，快点写下你的梦想，种下梦想的种子吧',
  confirmation:'梦想写好啦，就不能修改了，确定要提交吗？',
  seed:{id:'12140',name:'梦想种子',originalShopPrice:50,description:'种在小家院子的花盆中。'},
  mission:{id:'1003',sowEvent:'dreamSeed_1',waterOtherEvent:'dreamSeed_2'},
  sources:['config.xml:756','play/xmls/scene/1001.xml:13,18,29','play/xmls/mission/data/1003.xml:24,34,41,48,55'],
  observedEpisodes:['1 02:03–03:28','2 16:30–17:13','3 02:50'],
  observedFrames:['full/0126-r2.jpg','full/0202-r20.jpg','full/0206-r21.jpg'],
  missingOriginalModules:['movie_clip_file/1001/mc_20121128234309_.swf','movie_clip_file/1001/mc_20120814132831_.swf','bubbleIntro_kijono.swf','dreamWingReward_cdj.swf']
});
export function dreamStage(height){return [...DREAM_RULES.stages].reverse().find(row=>height>=row.height)||DREAM_RULES.stages[0];}
export function dreamCatalog(){return {source:DREAM_SOURCE,flight:FLIGHT,envoyFlight:ENVOY_FLIGHT,capsuleFlight:CAPSULE_FLIGHT,rules:DREAM_RULES,wings:DREAM_WINGS,packs:DREAM_PACKS,packRules:{reconstructed:true,limit:1,ownYardOnly:true},wingRules:{costUnit:'dreamValue',reconstructed:true,permanent:true,transferable:false,ownYardOnly:true},ruleNotice:'文字提交确认、0米起点、五条好友梦想和一位小数高度依据录屏；成长速度、阶段、日限及首次免费种植为本地重建规则。原50盒币梦想种子商品仅保留来源记录，当前不会隐式扣款。2012 年 8 月攻略记录 200 米结 6 颗泡泡，5 分钟重长，普通账号每颗获得 1 至 5 个梦想之翼。梦想兑换入口来自院子配置，奖品搭配、造型和所需梦想值为本地补完。'};}
