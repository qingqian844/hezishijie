/* Source: original config.xml:756, scene/1001.xml:13,29, mission/data/1003.xml.
 * The recording shows a 50-character dream, irreversible confirmation and 0米.
 * Original growth/economy code is missing. Rates below are reconstructed, not
 * recovered original rules; no coins or inventory are minted by this module. */
export const DREAM_RULES=Object.freeze({
  version:3,provenance:'episodes-1-3/local-growth-v3',
  // Existing integers are preserved: the sign displays tenths of a metre.
  stepsPerMetre:10,friendsPerPage:5,
  maxTextLength:50,initialHeight:0,maxHeight:1000,
  firstPlantCost:0,waterHeight:1,waterPerPairPerUtcDay:1,
  bubbleIntervalMs:60000,bubbleLifetimeMs:600000,bubbleGrowth:1,
  ownPopValues:Object.freeze([4,5,3]),friendBubbleDreamValue:4,maxPopsPerOwnerPerUtcDay:5,
  stages:Object.freeze([{id:'seed',name:'梦想种子',height:0},{id:'sprout',name:'嫩芽',height:1},{id:'vine',name:'成长中的藤',height:5},{id:'leafy',name:'繁茂的藤',height:15},{id:'bloom',name:'开花的梦想',height:30}]),
  reconstructed:Object.freeze(['首次种植免费','灌溉日限与每次长高0.1米','串门云朵 +4；自家按第一、三集出现的 +4、+5、+3 循环，顺序为本地设定','泡泡生成间隔、有效期、数量与成长值','藤阶段与高度阈值','好友拜访权限沿用当前服务器'])
});
export const DREAM_SOURCE=Object.freeze({
  title:'梦想之藤',subtitle:'每个人都有一个梦想',prompt:'小盒子，快点写下你的梦想，种下梦想的种子吧',
  confirmation:'梦想写好啦，就不能修改了，确定要提交吗？',
  seed:{id:'12140',name:'梦想种子',originalShopPrice:50,description:'种在小家院子的花盆中。'},
  mission:{id:'1003',sowEvent:'dreamSeed_1',waterOtherEvent:'dreamSeed_2'},
  sources:['config.xml:756','play/xmls/scene/1001.xml:13,29','play/xmls/mission/data/1003.xml:24,34,41,48,55'],
  observedEpisodes:['1 02:03–03:28','2 16:30–17:13','3 02:50'],
  observedFrames:['full/0126-r2.jpg','full/0202-r20.jpg','full/0206-r21.jpg'],
  missingOriginalModules:['movie_clip_file/1001/mc_20121128234309_.swf','movie_clip_file/1001/mc_20120814132831_.swf','bubbleIntro_kijono.swf']
});
export function dreamStage(height){return [...DREAM_RULES.stages].reverse().find(row=>height>=row.height)||DREAM_RULES.stages[0];}
export function dreamCatalog(){return {source:DREAM_SOURCE,rules:DREAM_RULES,ruleNotice:'文字提交确认、0米起点、五条好友梦想和一位小数高度依据录屏；成长速度、阶段、日限及首次免费种植为本地重建规则。原50盒币梦想种子商品仅保留来源记录，当前不会隐式扣款。'};}
