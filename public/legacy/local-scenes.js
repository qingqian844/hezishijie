
(function () {
  'use strict';
  const SCENES = {"1":{"id":"1","name":"中央车站","ops":[{"op":"sign","id":"stationMaster","type":0,"label":""},{"op":"sceneName","id":"stationMaster","text":"烦不怕"},{"op":"bubble","id":"stationMaster"},{"op":"sign","id":"secretWay","type":1,"label":""},{"op":"sign","id":"wall-1-1","type":0,"label":""},{"op":"sign","id":"wall-1-2","type":0,"label":""},{"op":"sign","id":"npc-fireworks","type":0,"label":"路过的小盒子"},{"op":"sceneName","id":"npc-fireworks","text":"路过的小盒子"},{"op":"sign","id":"free-gift","type":0,"label":"免费领取圣诞帽"},{"op":"bubble","id":"npc-fireworks"},{"op":"sign","id":"rallyJoin","type":0,"label":"龙争虎斗","rally":[841,79,123,90]},{"op":"sign","type":0,"id":"sharingBoard","label":"爱分享榜","rally":[703,79,111,97]},{"op":"sign","type":0,"id":"stationGuide","label":"盒子向导","rally":[271,57,107,118]},{"op":"sign","id":"isleMail","type":0,"label":"恐龙岛求救信","island":"rescueLetter","islandRect":[892,187,96,84]},{"op":"sign","id":"summerBoard","type":0,"label":"残缺的木板","summer":"plank","rect":[333,391,102,84]},{"op":"sign","id":"dragonContestStand","type":0,"label":"龙之盛典","summer":"dragonContest","rect":[572,238,99,87]},{"op":"sign","id":"sportsStand","type":0,"label":"奥运争霸赛","summer":"sports","rect":[140,203,94,99]},{"op":"sign","id":"sunRitualStand","type":0,"label":"菠菜换日光值","summer":"sun","rect":[883,282,95,91]},{"op":"sign","id":"sportsWheel","type":0,"label":"奥运大转盘","summer":"wheel","rect":[602,399,89,92]},{"op":"sign","id":"trailStart","type":0,"label":"每日隐卫探险之旅"},{"op":"sign","id":"stationSweet","type":0,"label":"每日送家具"},{"op":"sign","id":"augustBasket","type":0,"label":"限时盒帽篮"},{"op":"sign","id":"giftCastle","type":0,"label":"六一礼物城堡"},{"op":"sign","id":"glassClue","type":0,"label":"魔镜 · 中央车站","summer":"glass","rect":[445,264,76,83]},{"op":"sign","id":"stationWitch","type":0,"label":"十一月、十二月和一月密使礼包","rect":[875,402,111,105]},{"op":"sign","id":"holidayTree","type":0,"label":"神奇圣诞树","rect":[20,177,106,151]},{"op":"sign","id":"stationEgg","type":0,"label":"福蛋","rect":[40,87,58,72]}],"doors":{"secretWay":"midao"},"dialogues":[{"name":"烦不怕","portrait":"/legacy/map/npc/fanbupa.svg","text":"你好，欢迎来到盒子世界。左下角的地图，带你去更多地方！","buttons":[]},{"name":"路过的小盒子","portrait":"/legacy/map/npc/fireworksDirector.png","text":"新春广场开始举办烟火大会啦！快跟我去瞧瞧吧！","buttons":["去看看","我知道了"]}]},"2":{"id":"2","name":"BOX乐园","ops":[{"op":"sign","id":"gamehall","type":1,"label":"游戏大棚"},{"op":"sign","id":"boxO","type":1,"label":"巴拉布城西"},{"op":"sign","id":"dreamFactory","type":0,"label":"白日梦工厂"},{"op":"sign","id":"snowMount","type":1,"label":"冰淇淋雪山"},{"op":"sign","id":"raceTrack","type":1,"label":"赛车场"},{"op":"sign","id":"npc-boboleft","type":0,"label":"BOBO左"},{"op":"bubble","id":"npc-boboleft"},{"op":"sceneName","id":"npc-boboleft","text":"BOBO左"},{"op":"sign","id":"npc-boboright","type":0,"label":"BOBO右"},{"op":"bubble","id":"npc-boboright"},{"op":"sceneName","id":"npc-boboright","text":"BOBO右"},{"op":"sign","id":"parkSnack","type":0,"label":"奶泡泡"},{"op":"bubble","id":"parkSnack"},{"op":"sceneName","id":"parkSnack","text":"奶泡泡"},{"op":"sign","id":"mirrorParkIn","type":1,"label":"进入反转BOX乐园"},{"op":"sign","id":"parkDuty","type":0,"label":"轮值板","duty":"boxly"}],"doors":{"gamehall":"gamehall","boxO":"3","snowMount":"snowMount","raceTrack":"raceTrack","mirrorParkIn":"mirrorPark"},"dialogues":[{"name":"BOBO左","portrait":"/legacy/map/npc/boboleft.png","text":"BOX乐园充满着快乐，游戏大棚里有很多好玩的，最近迷上了推箱子，太考验人了。","buttons":[]},{"name":"BOBO右","portrait":"/legacy/map/npc/boboright.png","text":"看见我身后的格子旗了吗？那是赛车场！可以去考驾照，试试倒车游戏。","buttons":["去赛车场","我知道了"]},{"name":"奶泡泡","portrait":"/legacy/map/npc/restored/park-snack.svg","text":"我准备好了小点心。左边的云朵能拍小短片，你也可以跟我一起去看盒子们的故事！","buttons":["盒子电影院","我知道了"]}],"landings":{"default":[622,405],"mirrorPark":[462,441]},"mirrorPortal":{"id":"mirrorParkIn","target":"mirrorPark","rect":[357,259,80,137],"foot":[397,401],"arrival":[462,441],"asset":"/legacy/UI/mirror-portal-v1.png"}},"3":{"id":"3","name":"巴拉布城西","ops":[{"op":"sign","id":"westleft","type":1,"label":"BOX乐园"},{"op":"sign","id":"baozipu","type":1,"label":"包子铺"},{"op":"sign","id":"cafe","type":1,"label":"咖啡馆"},{"op":"sign","id":"boxMall","type":1,"label":"盒子商城"},{"op":"sign","id":"westright","type":1,"label":"巴拉布城东"},{"op":"sign","id":"westSide","type":1,"label":"DIY创意工厂"},{"op":"sign","id":"lu88West","type":0,"label":"路易88"},{"op":"bubble","id":"lu88West"},{"op":"sceneName","id":"lu88West","text":"路易88"},{"op":"sign","id":"mirrorWestIn","type":1,"label":"进入反转城西"},{"op":"sign","id":"frogPrincess","type":0,"label":"青蛙公主","summer":"nini","rect":[366,369,80,100]},{"op":"sign","id":"westPackets","type":0,"label":"抓感恩红包","rect":[96,413,115,112]},{"op":"sign","id":"pearlFind3","type":0,"label":"拾取木木龙果","pearl":"12043","rect":[238,186,72,66]}],"doors":{"westleft":"2","baozipu":"baozipu","cafe":"coffee","westright":"4","boxMall":"mall","westSide":"factory","mirrorWestIn":"mirrorWest"},"dialogues":[{"name":"路易88","portrait":"/legacy/map/npc/collection/lu88-221.png","text":"嘘，我在打听城西的消息。收购老蜜琥珀、橡皮筋、臭臭泥！想买恐龙岛的探险补给就去码头或海滩。","buttons":["收购和补给","城西轶事"]}],"mirrorPortal":{"id":"mirrorWestIn","target":"mirrorWest","rect":[226,295,80,137],"foot":[266,437],"arrival":[338,455],"asset":"/legacy/UI/mirror-portal-v1.png"},"landings":{"mirrorWest":[338,455]}},"4":{"id":"4","name":"巴拉布城东","ops":[{"op":"sign","id":"eastleft","type":1,"label":"巴拉布城西"},{"op":"sign","id":"eastdown","type":1,"label":"妞妞小庄"},{"op":"sign","id":"book","type":1,"label":"盒子书屋"},{"op":"sign","id":"townHall","type":1,"label":"议事厅"},{"op":"sign","id":"eastFun","type":0,"label":"玩乐汇"},{"op":"sign","id":"postOffice","type":1,"label":"邮局"},{"op":"sign","id":"quay","type":1,"label":"巴拉布城码头"},{"op":"sign","id":"bank","type":1,"label":"银行"},{"op":"sign","id":"square","type":1,"label":"盒子广场"},{"op":"sign","id":"npc-sesame","type":0,"label":"坏芝麻"},{"op":"bubble","id":"npc-sesame"},{"op":"sign","id":"mirrorEastIn","type":1,"label":"进入反转城东"},{"op":"sign","id":"eastSeeds","type":0,"label":"萌萌种子"},{"op":"sign","id":"eastLantern","type":0,"label":"猪比特","rect":[866,177,88,81]},{"op":"sign","id":"ghostEast","type":0,"label":"幽灵派对"},{"op":"sign","id":"eastCampus","type":0,"label":"麻辣课堂","summer":"campus","rect":[436,318,70,72]},{"op":"sign","id":"dragonContestStand","type":0,"label":"龙之盛典","summer":"dragonContest","rect":[176,443,104,69]},{"op":"sign","id":"sportsStand","type":0,"label":"奥运争霸赛","summer":"sports","rect":[185,327,93,92]},{"op":"sign","id":"sunRitualStand","type":0,"label":"日光值·魔力豆","summer":"sun","rect":[842,418,90,86]},{"op":"sign","id":"dreamMapStand","type":0,"label":"梦境寻宝","summer":"parchment","rect":[724,417,105,88]},{"op":"sign","id":"dreamTrialStand","type":0,"label":"密使体验","summer":"trial","rect":[334,284,92,84]},{"op":"sign","id":"envoyShop","type":0,"label":"密使商城购物","rect":[435,192,116,107]},{"op":"sign","id":"eastStarRain","type":0,"label":"星星雨","starRain":[55,101,90,80]}],"doors":{"eastleft":"3","eastdown":"5","book":"book","townHall":"townHall","postOffice":"mail","quay":"matou","bank":"bank","square":"square","mirrorEastIn":"mirrorEast"},"dialogues":[{"name":"坏芝麻","portrait":"/legacy/map/npc/badSesame.png","text":"稍等，路过的小盒子，中秋团圆日，不来一块月饼吗？","buttons":["买一块吧","跟他聊聊"]},{"name":"坏芝麻","portrait":"/legacy/map/npc/badSesame.png","text":"用点小花招，那些小家伙就傻傻跟来了...","buttons":["中秋节你不回家吗？","你怎么黑不溜秋的？"]},{"name":"坏芝麻","portrait":"/legacy/map/npc/badSesame.png","text":"我没有家，但我不会因此不开心，因为这些小家伙也回不了家了...","buttons":["（感觉这月饼坏的很，溜了）"]},{"name":"坏芝麻","portrait":"/legacy/map/npc/badSesame_sad.png","text":"你！也要像其他家伙一样，嘲笑我的长相吗？","buttons":["抱歉抱歉"]}],"mirrorPortal":{"id":"mirrorEastIn","target":"mirrorEast","rect":[598,346,80,137],"foot":[638,488],"arrival":[714,467],"asset":"/legacy/UI/mirror-portal-v1.png"},"landings":{"mirrorEast":[714,467]}},"5":{"id":"5","name":"妞妞小庄","ops":[{"op":"sign","id":"niuLeft","type":1,"label":"吐哈拉沙漠"},{"op":"sign","id":"kela","type":0,"label":""},{"op":"sceneName","id":"kela","text":"克拉妈妈"},{"op":"sign","id":"nongshe","type":1,"label":"农舍"},{"op":"sign","id":"ranch","type":1,"label":"牧场"},{"op":"sign","id":"flea","type":1,"label":"跳蚤市场"},{"op":"sign","id":"niuRight","type":1,"label":"巴拉布城东"},{"op":"bubble","id":"kela"},{"op":"sign","id":"gaga","type":0,"label":""},{"op":"bubble","id":"gaga"},{"op":"sceneName","id":"gaga","text":"嘎嘎"},{"op":"sign","id":"villageDuty","type":0,"label":"轮值板","duty":"nnxz"},{"op":"sign","id":"duanwuMugwort","type":0,"label":"艾草","summer":"duanwu","rect":[806,372,90,87]},{"op":"sign","id":"pearlFind5","type":0,"label":"拾取木木龙果","pearl":"12043","rect":[638,252,72,66]},{"op":"sign","id":"moonRace","type":0,"label":"猜玉兔","rect":[732,395,70,98]},{"op":"sign","id":"pastureRabbit","type":0,"label":"兔子怪怪 · 密使嘉年华","rect":[813,345,100,105]},{"op":"sign","id":"villageStarRain","type":0,"label":"星星雨","starRain":[106,99,90,80]},{"op":"sign","id":"villageEgg","type":0,"label":"福蛋","rect":[861,231,58,72]},{"op":"sign","id":"healthEgg","type":0,"label":"健康蛋","rect":[624,390,96,117]}],"doors":{"niuLeft":"6","nongshe":"nongshe","ranch":"ranch","flea":"shichang","niuRight":"4"},"dialogues":[{"name":"克拉妈妈","portrait":"/legacy/map/npc/kela.png","text":"你好，我是克拉妈妈。农舍食神奶奶正忙着包饺子呢，记得多去帮帮她。","buttons":[]},{"name":"嘎嘎","portrait":"/legacy/map/npc/gaga.png","text":"嘻嘻，我是嘎嘎。这条石板路往上走是牧场，往右就是跳蚤市场，今天那边有免费礼物领哦。","buttons":[]}]},"6":{"id":"6","name":"吐哈拉沙漠","ops":[{"op":"sign","id":"tuhalaLeft","type":1,"label":"干巴巴湿地","foot":[102,425]},{"op":"sign","id":"volcano","type":1,"label":"火焰山","foot":[287,261]},{"op":"sign","id":"mineField","type":1,"label":"雷区","foot":[321,207]},{"op":"sign","id":"pyramid","type":1,"label":"金字塔","foot":[630,267]},{"op":"sign","id":"oasis","type":1,"label":"绿洲","foot":[865,345]},{"op":"sign","id":"termitarium","type":1,"label":"白蚁窝","foot":[775,460]},{"op":"sign","id":"tuhalaRight","type":1,"label":"妞妞小庄","foot":[918,418]},{"op":"sign","id":"getGuardCap","type":0,"label":"领取绿色小卫士"},{"op":"sign","type":0,"id":"expedition2301","label":"张梁 Lv1","expedition":2301,"path":{"rect":[294,282,80,94],"kind":"actor","art":"zhangliang"}},{"op":"sign","id":"glassClue","type":0,"label":"魔镜 · 吐哈拉沙漠","summer":"glass","rect":[426,235,76,83]}],"doors":{"tuhalaLeft":"7","volcano":"volcano","mineField":"boomzone","pyramid":"pyramid","oasis":"oasis","termitarium":"termitarium","tuhalaRight":"5"},"dialogues":[]},"7":{"id":"7","name":"干巴巴湿地","ops":[{"op":"sign","id":"marshO","type":1,"label":"吐哈拉沙漠"},{"op":"sign","id":"treeHouse","type":1,"label":"魔法树屋"},{"op":"sign","id":"moodnote","type":0,"label":"心情面包机"},{"op":"sign","id":"soccer","type":3,"label":"多人足球"},{"op":"sign","id":"rainmaking","type":3,"label":"人工降雨"},{"op":"sign","id":"frogJump","type":0,"label":""},{"op":"sceneName","id":"frogJump","text":"阿瓜"},{"op":"sign","id":"frogJump2","type":3,"label":""},{"op":"bubble","id":"frogJump"},{"op":"sign","id":"mirrorWetlandIn","type":1,"label":"进入反转湿地"},{"op":"sign","id":"trailToillusionSwamp","type":1,"label":"迷幻沼泽","path":{"rect":[75,367,86,87],"foot":[208,423],"kind":"left"}},{"op":"sign","id":"frogPond","type":0,"label":"青蛙公主","summer":"nini","rect":[751,319,78,96]},{"op":"sign","id":"duanwuCalamus","type":0,"label":"菖蒲","summer":"duanwu","rect":[938,321,78,91]},{"op":"sign","id":"pearlFind7","type":0,"label":"拾取马马哈鱼","pearl":"12042","rect":[168,265,72,66]},{"op":"sign","id":"wetlandEgg","type":0,"label":"福蛋","rect":[275,361,58,72]}],"doors":{"marshO":"6","treeHouse":"treeHouse","mirrorWetlandIn":"mirrorWetland","trailToillusionSwamp":"illusionSwamp"},"dialogues":[{"name":"阿瓜","portrait":"/legacy/map/npc/agua.svg","text":"我是运动健将，跳绳、足球，都难不倒我。不信咱可以比试比试。","buttons":["蛤蟆跳绳"]}],"mirrorPortal":{"id":"mirrorWetlandIn","target":"mirrorWetland","rect":[540,218,80,122],"foot":[580,345],"arrival":[537,465]},"landings":{"illusionSwamp":[277,384]}},"8":{"id":"8","name":"马里亚纳","ops":[{"op":"sign","id":"ballRoom","type":1,"label":"章鱼歌舞城","doorway":{"rect":[4,43,324,273],"foot":[206,323]}},{"op":"sign","id":"inn","type":1,"label":"潜水客栈","doorway":{"rect":[378,161,260,245],"foot":[489,412]}},{"op":"sign","id":"colaShip","type":1,"label":"可乐飞船","doorway":{"rect":[700,50,285,305],"foot":[765,366]}},{"op":"sign","id":"ditch","type":1,"label":"土鱼沟","doorway":{"rect":[0,393,468,164],"foot":[296,454]}},{"op":"sign","id":"seaDuty","type":0,"label":"轮值板","duty":"mlyn"},{"op":"sign","id":"pearlFind8","type":0,"label":"拾取马马哈鱼","pearl":"12042","rect":[493,432,72,66]}],"doors":{"ballRoom":"ballRoom","inn":"inn","colaShip":"colaShip","ditch":"ditch"},"dialogues":[],"landings":{"default":[638,456],"inn":[486,448],"ditch":[441,490],"colaShip":[740,412],"ballRoom":[235,352]}},"9":{"id":"9","name":"昆塔山洞","ops":[{"op":"sign","id":"jinnang","type":0,"label":""},{"op":"bubble","id":"jinnang"},{"op":"sceneName","id":"jinnang","text":"锦囊"},{"op":"sign","id":"tangList","type":0,"label":"堂花名册","hall":[647,63,238,253]},{"op":"sign","type":0,"id":"kungFuPost","label":"木人桩练功","rally":[260,345,156,199]},{"op":"sign","type":0,"id":"palmWheel","label":"昆塔转盘","rally":[67,57,108,62]},{"op":"sign","type":0,"id":"huntPoster","label":"招募勇士","rally":[348,142,125,159]},{"op":"sign","type":0,"id":"yinweiTrainingCampAd","label":"隐卫训练营","rally":[697,400,129,155]},{"op":"sign","id":"mirageSpinach","type":0,"label":"菠菜 · 恐龙岛的蜃景","summer":"mirage","rect":[130,348,104,116]}],"doors":{},"dialogues":[{"name":"锦囊","portrait":"/legacy/map/npc/jinnang.png","text":"昆塔山洞热得很，我这一身紫皮都是被烤出来的。中间那道岩浆缝别硬跳，绕左边那块平石走，稳当。","buttons":["昆塔手册","昆塔秘籍"]}],"landings":{"tang":[732,390]}},"10":{"id":"10","name":"梦乡","ops":[{"op":"sign","id":"cherryDefense","type":3,"label":"拯救小樱桃"},{"op":"sign","id":"planet","type":1,"label":"花生星球"},{"op":"sign","id":"spaceStation","type":1,"label":"太空站"},{"op":"sign","id":"blackHole","type":1,"label":"黑洞"},{"op":"sign","id":"hulu","type":0,"label":"呼噜大侠"},{"op":"sceneName","id":"hulu","text":"呼噜大侠"},{"op":"sign","id":"glassClue","type":0,"label":"魔镜 · 梦乡","summer":"glass","rect":[525,306,76,83]}],"doors":{"planet":"peanutplanet","spaceStation":"spaceStation","blackHole":"blackHole"},"dialogues":[{"name":"呼噜大侠","portrait":"/legacy/map/npc/hulu.svg","text":"呼噜~我梦见左边的星星里，有一颗大花生！","buttons":[]}]},"midao":{"id":"midao","name":"密道","ops":[{"op":"sign","id":"sWayO","type":1,"label":"中央车站"},{"op":"sign","id":"towerHall","type":1,"label":"使命之塔选层大厅"},{"op":"sign","id":"whisperCase","type":0,"label":"黑色密码箱 · 密语行动"},{"op":"sign","id":"marbleGame","type":0,"label":"霹雳弹珠"},{"op":"sign","id":"ironGuard","type":0,"label":""},{"op":"bubble","id":"ironGuard"},{"op":"sceneName","id":"ironGuard","text":"铁甲守卫"},{"op":"sign","id":"ringGate","type":1,"label":"擂台赛","path":{"rect":[890,267,124,120],"kind":"ring","foot":[917,434]}},{"op":"sign","id":"glassClue","type":0,"label":"魔镜 · 密道","summer":"glass","rect":[296,307,76,83]},{"op":"sign","id":"winterSnowman","type":0,"label":"雪人呆呆","rect":[674,309,100,122]}],"doors":{"sWayO":"1","towerHall":"towerHall","ringGate":"leitai"},"dialogues":[{"name":"铁甲守卫","portrait":"/legacy/map/npc/ironGuard.png","text":"这条密道是去使命之塔的近路。墙上那些柜子别乱翻，我站在这儿守着就是为这个。","buttons":[]}],"landings":{"leitai":[830,390]}},"leitai":{"id":"leitai","name":"擂台","ops":[{"op":"sign","id":"ringOut","type":1,"label":"回密道","path":{"rect":[18,193,129,160],"kind":"ring","foot":[156,378]}},{"op":"sign","id":"ringInvite","type":0,"label":"邀请好友","path":{"rect":[54,73,132,106],"kind":"ring"}},{"op":"sign","id":"ringLeaders","type":0,"label":"排行榜","path":{"rect":[667,78,142,76],"kind":"ring"}},{"op":"sign","id":"ringHelp","type":0,"label":"打擂帮助","path":{"rect":[834,210,143,116],"kind":"ring"}},{"op":"sign","id":"ringMystery","type":0,"label":"神秘擂台","path":{"rect":[197,157,162,170],"kind":"ring"}},{"op":"sign","id":"ringBattle","type":0,"label":"战斗擂台","path":{"rect":[411,140,162,181],"kind":"ring"}},{"op":"sign","id":"ringAll","type":0,"label":"群侠擂台","path":{"rect":[625,157,162,170],"kind":"ring"}},{"op":"sign","id":"ringRecord","type":0,"label":"擂台战报","path":{"rect":[620,406,162,111],"kind":"ring"}},{"op":"sign","id":"ringDojo","type":1,"label":"回道场","path":{"kind":"ring","rect":[817,397,135,103],"foot":[816,472]}}],"doors":{"ringOut":"midao","ringDojo":"meditationRoom"},"dialogues":[],"background":{"src":"/map/restored/leitai-v1.svg","width":1024,"height":645},"landings":{"midao":[460,426],"meditationRoom":[786,455]}},"towerHall":{"id":"towerHall","name":"使命之塔选层大厅","ops":[{"op":"sign","id":"towerHallO","type":1,"label":"密道"},{"op":"sign","id":"wall-towerHall-1","type":0,"label":""},{"op":"sign","id":"tower1F","type":0,"label":"使命之塔一层","floorDial":1,"foot":[460,360]},{"op":"sign","id":"meditationRoom","type":1,"label":"隐卫道场"},{"op":"sign","id":"tower2F","type":0,"label":"使命之塔二层","floorDial":2,"towerRect":[410,202,54,54],"foot":[437,362]},{"op":"sign","id":"tower3F","type":0,"label":"使命之塔三层","floorDial":3,"towerRect":[551,147,54,54],"foot":[578,362]},{"op":"sign","id":"tower4F","type":0,"label":"使命之塔四层","floorDial":4,"towerRect":[379,87,54,54],"foot":[406,362]},{"op":"sign","id":"tower5F","type":0,"label":"使命之塔五层","floorDial":5,"towerRect":[473,47,54,54],"foot":[500,362]},{"op":"sign","id":"tower6F","type":0,"label":"使命之塔六层","floorDial":6,"towerRect":[338,149,54,54],"foot":[365,362]},{"op":"sign","id":"tower7F","type":0,"label":"使命之塔七层","floorDial":7,"towerRect":[619,173,54,54],"foot":[646,362]},{"op":"sign","id":"tower8F","type":0,"label":"使命之塔八层","floorDial":8,"towerRect":[499,208,54,54],"foot":[526,362]},{"op":"sign","id":"tower9F","type":0,"label":"使命之塔九层","floorDial":9,"towerRect":[510,306,54,54],"foot":[537,378]}],"doors":{"towerHallO":"midao","tower1F":"tower1F","meditationRoom":"meditationRoom","tower2F":"tower2F","tower3F":"tower3F","tower4F":"tower4F","tower5F":"tower5F","tower6F":"tower6F","tower7F":"tower7F","tower8F":"tower8F","tower9F":"tower9F"},"dialogues":[],"landings":{"tower1F":[462,380],"tower2F":[462,380],"tower3F":[462,380],"tower4F":[462,380],"tower5F":[462,380],"tower6F":[462,380],"tower7F":[462,380],"tower8F":[462,380],"tower9F":[462,380]}},"meditationRoom":{"id":"meditationRoom","name":"隐卫道场","ops":[{"op":"sign","id":"meditationRoomData","type":0,"label":""},{"op":"sign","id":"wall-meditationRoom-1","type":0,"label":""},{"op":"sign","id":"meditationRoomO","type":1,"label":"使命之塔"},{"op":"sign","id":"dojoRing","type":1,"label":"擂台","path":{"kind":"ring","rect":[801,416,112,102],"foot":[808,498]}}],"doors":{"meditationRoomO":"towerHall","dojoRing":"leitai"},"dialogues":[],"landings":{"leitai":[748,477]}},"tower1F":{"id":"tower1F","name":"使命之塔一层","ops":[{"op":"sign","id":"wall-tower1F-1","type":0,"label":""},{"op":"sign","id":"tower1FO","type":1,"label":"返回选层大厅"},{"op":"sign","id":"towerBoss1","type":0,"label":""},{"op":"sign","id":"trainer","type":0,"label":""},{"op":"sceneName","id":"trainer","text":"小强训练师"},{"op":"sign","id":"treeM1","type":0,"label":""},{"op":"sign","id":"treeM2","type":0,"label":""},{"op":"sign","id":"treeM3","type":0,"label":""},{"op":"sign","id":"treeM4","type":0,"label":""}],"doors":{"tower1FO":"towerHall"},"dialogues":[{"name":"护目战神","portrait":"/legacy/map/npc/humu.png","text":"从吐哈拉打败风沙怪后，我就来到了使命之塔，这里似乎也不太用得上这护目镜了。","buttons":[]},{"name":"小强训练师","portrait":"/legacy/map/npc/trainer.png","text":"想打败这层的怪物和守塔者吗？从我这购买这尚方宝剑，就可以轻松击败它们，更上一层楼，不要888，只要998，嘿嘿~","buttons":[]},{"name":"小树怪","portrait":"/legacy/map/npc/restored/treeM-stump-v2.png","text":"咕嘻嘻嘻嘻嘻嘻嘻~~~","buttons":[]}]},"gamehall":{"id":"gamehall","name":"游戏大棚","ops":[{"op":"sign","id":"tetris","type":2,"label":"俄罗斯方块"},{"op":"sign","id":"niannian","type":0,"label":"年年"},{"op":"sign","id":"tetris2","type":2,"label":"俄罗斯方块"},{"op":"sign","id":"sokoban","type":3,"label":"推箱子"},{"op":"bubble","id":"niannian"},{"op":"sceneName","id":"niannian","text":"年年"},{"op":"sign","id":"gamehallO","type":1,"label":"BOX乐园"},{"op":"sign","id":"pinball","type":3,"label":"弹珠机"},{"op":"sign","id":"jigsaw","type":3,"label":"双人拼图"},{"op":"sign","id":"clawMachine","type":3,"label":"抓娃娃机"},{"op":"sign","type":0,"id":"tigerCat","label":"虎猫赛跑","rally":[869,55,124,98]},{"op":"sign","type":3,"id":"duelBlocks","label":"对战俄罗斯","rally":[29,157,162,52]}],"doors":{"gamehallO":"2"},"dialogues":[{"name":"年年和阿岁","portrait":"/legacy/map/npc/niannian_2.png","text":"阿岁：俄罗斯方块很难哟，很少有人能赢阿岁呢～<br>年年：别老是这么多嘴阿岁，玩的开心才更重要哦。","buttons":[]}]},"raceTrack":{"id":"raceTrack","name":"赛车场","ops":[{"op":"sign","id":"raceTrackO","type":1,"label":"BOX乐园"},{"op":"sign","id":"drivingTest","type":0,"label":"考取驾照"},{"op":"sign","id":"middleDriving","type":0,"label":"中级驾照"},{"op":"sign","id":"paddock","type":0,"label":"小车贴士"},{"op":"sign","id":"ironKnights","type":0,"label":"铁腕骑士"},{"op":"sign","id":"parkCar","type":3,"label":"倒车游戏"},{"op":"sign","id":"chargeFriend","type":0,"label":"朋友充电"},{"op":"sign","id":"glassClue","type":0,"label":"魔镜 · 赛车场","summer":"glass","rect":[701,264,76,83]}],"doors":{"raceTrackO":"2"},"dialogues":[]},"snowMount":{"id":"snowMount","name":"冰淇淋雪山","ops":[{"op":"sign","id":"snowMountO","type":1,"label":"BOX乐园"},{"op":"sign","id":"digTreasure","type":3,"label":"雪山挖宝"},{"op":"sign","id":"snowMan","type":0,"label":""},{"op":"bubble","id":"snowMan"},{"op":"sceneName","id":"snowMan","text":"白毛雪人"},{"op":"sign","id":"rallyIce","type":0,"label":"采集冰块","rally":[448,174,130,98]}],"doors":{"snowMountO":"2"},"dialogues":[{"name":"白毛雪人","portrait":"/legacy/map/npc/snowMan.png","text":"我是白毛雪人，就住在这座冰淇淋山上。那把小铲子不是摆设，去挖宝试试，小心别挖到地雷。","buttons":[]}]},"baozipu":{"id":"baozipu","name":"包子铺","ops":[{"op":"sign","id":"baoyilong","type":0,"label":"包一笼"},{"op":"sign","id":"baozi2","type":3,"label":"接包子"},{"op":"sign","id":"baozipuOut","type":1,"label":"巴拉布城西"},{"op":"bubble","id":"baoyilong"},{"op":"sceneName","id":"baoyilong","text":"包一笼"},{"op":"sign","id":"pearlFindbaozipu","type":0,"label":"拾取小力菠菜","pearl":"12041","rect":[448,210,72,66]},{"op":"sign","id":"glassClue","type":0,"label":"魔镜 · 包子铺","summer":"glass","rect":[531,185,76,83]}],"doors":{"baozipuOut":"3"},"dialogues":[{"name":"包一笼","portrait":"/legacy/map/npc/baoyilong.png","text":"最近，生意太好，快忙不过来了。快帮我接包子吧！","buttons":["接包子(怀旧版)","领取包子帽"]}]},"coffee":{"id":"coffee","name":"咖啡馆","ops":[{"op":"sign","id":"cafeOut","type":1,"label":"巴拉布城西"},{"op":"sign","id":"cafe2","type":1,"label":"咖啡馆2楼"},{"op":"sign","id":"g24point","type":3,"label":"24点"},{"op":"sign","id":"coffeeQuiz","type":3,"label":"珊珊 · 盒子人物猜猜猜"},{"op":"sign","id":"coffeeRally","type":3,"label":"一统天下之美人计"},{"op":"sign","id":"baobaotu","type":0,"label":"抱抱兔"},{"op":"bubble","id":"baobaotu"},{"op":"sceneName","id":"baobaotu","text":"抱抱兔"},{"op":"sign","id":"cafeDuty","type":0,"label":"轮值板","duty":"kfg"},{"op":"sign","id":"summerSpinach","type":0,"label":"菠菜 · 五彩环的秘密","summer":"spinach","rect":[291,232,84,93]},{"op":"sign","id":"glassClue","type":0,"label":"魔镜 · 咖啡馆","summer":"glass","rect":[340,358,76,83]}],"doors":{"cafeOut":"3","cafe2":"coffee2"},"dialogues":[{"name":"抱抱兔","portrait":"/legacy/world-atlas/assets/characters/baobaotu.png","text":"你好，欢迎光临咖啡馆。要来点什么吗？<br>小力菠菜、马马哈鱼和木木龙果各一份，我就送你一枝珊瑚。","buttons":["一起找珍珠","咖啡馆的秘密"]}]},"coffee2":{"id":"coffee2","name":"咖啡馆2楼","ops":[{"op":"sign","id":"cafe2Out","type":1,"label":"咖啡馆"},{"op":"sign","id":"drawAndGuess","type":3,"label":"一人画大家猜"},{"op":"sign","id":"peng","type":3,"label":"快餐碰碰碰"},{"op":"sign","id":"wall-coffee2-1","type":0,"label":""},{"op":"sign","id":"cafe2-handrail","type":1,"label":""},{"op":"sign","id":"cafe2-topic","type":1,"label":"话题泡泡"},{"op":"sign","id":"cafe2-cabinet","type":0,"label":"食品收购机"},{"op":"sign","id":"secretRoom","type":0,"label":"密室"},{"op":"sign","id":"kitchenPantry","type":0,"label":"快餐对对碰 · 收食材"},{"op":"sign","id":"cafeMook","type":0,"label":"玩转盒子世界 · MOOK 书架","rect":[93,264,98,118]},{"op":"sign","id":"cafeLemon","type":0,"label":"柠檬娃娃 · 免费盒帽","lemon":[278,405,100,103]}],"doors":{"cafe2Out":"coffee"},"dialogues":[]},"mall":{"id":"mall","name":"盒子商城","ops":[{"op":"sign","id":"factory","type":1,"label":"DIY创意工厂"},{"op":"sign","id":"boxMallO","type":1,"label":"巴拉布城西"},{"op":"sign","id":"getSpaceCap","type":0,"label":"领取太空头盔"},{"op":"sign","id":"shopkeeper","type":0,"label":"淘店长"},{"op":"sceneName","id":"shopkeeper","text":"淘店长"},{"op":"bubble","id":"shopkeeper"}],"doors":{"factory":"factory","boxMallO":"3"},"dialogues":[{"name":"淘店长","portrait":"/legacy/map/npc/shopkeeper.png","text":"经过不懈努力，小小的箱子小店，变成了大大的盒子商城。帽子、家具、道具应有尽有，二楼还有DIY工厂，只有想不到，没有淘不到，一切尽在盒子商城。","buttons":["淘宝贝"]}]},"factory":{"id":"factory","name":"DIY创意工厂","ops":[{"op":"sign","id":"factoryO","type":1,"label":"巴拉布城西","foot":[151,519]},{"op":"sign","id":"downMall","type":1,"label":"盒子商城","foot":[258,267]},{"op":"sign","id":"coder","type":0,"label":"雪莉"},{"op":"sceneName","id":"coder","text":"雪莉"},{"op":"sign","id":"diyBook","type":0,"label":"DIY 作品册"},{"op":"sign","id":"citizenCraft","type":0,"label":"公民打造"},{"op":"sign","id":"summerPail","type":0,"label":"红色水桶","summer":"pail","rect":[392,451,72,78]}],"doors":{"factoryO":"3","downMall":"mall"},"dialogues":[{"name":"雪莉（Sherry）","portrait":"/legacy/map/npc/sherry.png","text":"嘘…我正在输入一行代码。","buttons":["作品册","任务书"]}],"imageChildren":{"coder":{"id":"sherry","src":"/legacy/map/npc/sherry_1.png"}}},"book":{"id":"book","name":"盒子书屋","ops":[{"op":"sign","id":"libO","type":1,"label":"巴拉布城东","foot":[294,330]},{"op":"sign","id":"paintingRoom","type":1,"label":"画室","foot":[950,346]},{"op":"sign","id":"newspaper","type":0,"label":"盒报柜"},{"op":"sign","id":"lib-topic","type":1,"label":"话题泡泡"},{"op":"sign","id":"book-shelf","type":0,"label":"书架"},{"op":"sign","id":"storyMachine","type":0,"label":"故事泡泡机"},{"op":"sign","id":"storyBox","type":0,"label":"投稿箱"},{"op":"sign","id":"mook","type":0,"label":"MOOK"},{"op":"sign","id":"editorBird","type":0,"label":"啾啾"},{"op":"sceneName","id":"editorBird","text":"啾啾"},{"op":"sign","id":"glassClue","type":0,"label":"魔镜 · 盒子书屋","summer":"glass","rect":[675,254,76,83]},{"op":"sign","id":"bookLemon","type":0,"label":"柠檬娃娃 · 免费盒帽","lemon":[413,408,96,103]}],"doors":{"libO":"4","paintingRoom":"paintingRoom"},"dialogues":[{"name":"啾啾","portrait":"/legacy/world-atlas/assets/characters/jiujiu.png","text":"墙上的红箱子收故事，左边的泡泡机会吐故事！想看 MOOK 就点小书摊，右边那扇门里还有画室哦。","buttons":["打开任务书","读故事"]}]},"townHall":{"id":"townHall","name":"议事厅","ops":[{"op":"sign","id":"townHall2","type":1,"label":"议事厅二楼","foot":[211,198]},{"op":"sign","id":"mayor","type":0,"label":"巴拉布市长"},{"op":"sceneName","id":"mayor","text":"巴拉布市长"},{"op":"bubble","id":"mayor"},{"op":"sign","id":"townHallO","type":1,"label":"巴拉布城东","foot":[922,528]},{"op":"sign","id":"hall-help","type":0,"label":"帮助中心"},{"op":"sign","id":"citizenRules","type":0,"label":"公民守则"},{"op":"sign","id":"protection","type":0,"label":"盒号保护"},{"op":"sign","id":"printCitizenId","type":0,"label":"身份证打印"},{"op":"sign","id":"glassClue","type":0,"label":"魔镜 · 议事厅","summer":"glass","rect":[729,223,76,83]}],"doors":{"townHallO":"4","townHall2":"townHall2"},"dialogues":[{"name":"巴拉布市长","portrait":"/legacy/map/npc/mayor.png","text":"你好，翻看公民守则，做盒子好市民。遇到问题别着急，快进入旁边的帮助通道寻求帮助吧！","buttons":["公民守则","盒号保护"]}]},"townHall2":{"id":"townHall2","name":"议事厅2楼","ops":[{"op":"sign","id":"npc-cattle","type":0,"label":"卡托尔"},{"op":"bubble","id":"npc-cattle"},{"op":"sceneName","id":"npc-cattle","text":"卡托尔"},{"op":"sign","id":"npc-tiger","type":0,"label":"泰小戈"},{"op":"bubble","id":"npc-tiger"},{"op":"sceneName","id":"npc-tiger","text":"泰小戈"},{"op":"sign","id":"townHall2O","type":1,"label":"议事厅"}],"doors":{"townHall2O":"townHall"},"dialogues":[{"name":"卡托尔","portrait":"/legacy/map/npc/cattle_2.png","text":"嗨~俺是牛年的卡托尔，2021就这样跟大家告别咯，要记得常来看看俺啊！","buttons":["曾经的时光还能再回来吗？","当然"]},{"name":"卡托尔","portrait":"/legacy/map/npc/cattle_2.png","text":"天底下哪有不散的筵席嘛！不过曾经的你我都会化作美好的记忆继续陪伴着哒！","buttons":["我知道了"]},{"name":"泰小戈","portrait":"/legacy/map/npc/tiger_2.png","text":"嘿！新年快乐，这里是2022，我是小戈，希望今年的你不负时间，努力向前！","buttons":["你的盒帽真不赖","谢谢，祝你也新年快乐！"]},{"name":"泰小戈","portrait":"/legacy/map/npc/tiger_2.png","text":"是吗？这是阿木那家伙设计的，总的来说，确实很nice！想要的话，快去盒子商城看看吧。","buttons":["谢谢，我知道了"]}]},"paintingRoom":{"id":"paintingRoom","name":"画室","ops":[{"op":"sign","id":"artist","type":0,"label":"阿木"},{"op":"sign","id":"paintingRoomO","type":1,"label":"盒子书屋"},{"op":"sign","id":"doodle","type":0,"label":"涂鸦板"},{"op":"sign","id":"doodleShow","type":0,"label":"涂鸦展示"},{"op":"sign","id":"gratitudeWall","type":0,"label":"感恩大合影"},{"op":"sceneName","id":"artist","text":"阿木"}],"doors":{"paintingRoomO":"book"},"dialogues":[{"name":"阿木","portrait":"/legacy/map/npc/amu.png","text":"好麻烦……啊！我正在赶稿，还请你先自个玩着哈","buttons":[]}],"artistHtml":true},"bank":{"id":"bank","name":"银行","ops":[{"op":"sign","id":"openATM","type":0,"label":"ATM提款机"},{"op":"sign","id":"sellMine","type":0,"label":"宝石收购机"},{"op":"sign","id":"bankO","type":1,"label":"巴拉布城东"},{"op":"sign","id":"morgan","type":0,"label":"摩根行长"},{"op":"sceneName","id":"morgan","text":"摩根行长"},{"op":"bubble","id":"morgan"},{"op":"sign","id":"phantomKiosk","type":0,"label":"魅影刮刮机"},{"op":"sign","id":"isleBank","type":0,"label":"龙牙土贝兑换","island":"bank","islandRect":[615,214]}],"doors":{"bankO":"4"},"dialogues":[{"name":"摩根行长","portrait":"/legacy/map/npc/morgan.png","text":"玩游戏得盒币，梦乡的宝石可到这里兑盒币。多余的闲钱就存入ATM吧，多少还能拿点利息。","buttons":[]}]},"mail":{"id":"mail","name":"邮局","ops":[{"op":"sign","id":"mail","type":0,"label":""},{"op":"sceneName","id":"mail","text":"伊妹妹"},{"op":"sign","id":"postOfficeO","type":1,"label":"巴拉布城东"},{"op":"sign","id":"mailhelper","type":3,"label":"邮局小帮手"},{"op":"bubble","id":"mail"}],"doors":{"postOfficeO":"4"},"dialogues":[{"name":"伊妹妹","portrait":"/legacy/map/npc/emeimei.png","text":"巴拉布城每日的信件可真多呀！","buttons":["邮局小帮手","寄信与收件"]}]},"square":{"id":"square","name":"盒子广场","ops":[{"op":"sign","id":"squareO","type":1,"label":"巴拉布城东"},{"op":"sign","id":"yambean","type":0,"label":"地瓜"},{"op":"sceneName","id":"yambean","text":"地瓜"},{"op":"sign","id":"beeKing","type":3,"label":"蜂王的求助"},{"op":"sign","id":"beeIncubator","type":0,"label":"蜜蜂孵化器"},{"op":"bubble","id":"yambean"},{"op":"sign","id":"trailToboxSchool","type":1,"label":"盒子校园","path":{"rect":[829,379,78,78],"foot":[811,414],"kind":"right"}},{"op":"sign","id":"dragonGate","type":1,"label":"龙队帐篷","rally":[407,149,144,127],"foot":[475,308]},{"op":"sign","id":"tigerGate","type":1,"label":"虎队帐篷","rally":[553,149,144,127],"foot":[621,308]},{"op":"sign","type":0,"id":"giftStars","label":"星星兑换","energy":[290,307,108,95]},{"op":"sign","type":0,"id":"rallyDart","label":"飞镖留言板","rally":[282,161,122,116]},{"op":"sign","type":0,"id":"homeTree","label":"家园树","rally":[105,289,162,160]},{"op":"sign","id":"squareHorn","type":0,"label":"迷音喇叭","summer":"horn","rect":[580,335,94,84]},{"op":"sign","id":"starHatStand","type":0,"label":"盒帽兑换","starRain":[705,391,102,84]}],"doors":{"squareO":"4","trailToboxSchool":"boxSchool","dragonGate":"dragonTent","tigerGate":"tigerTent"},"dialogues":[{"name":"地瓜","portrait":"/legacy/map/npc/yambean.png","text":"大家好，我是地瓜，初来乍到，请多多关照。闲着没事干记得来找我，也许我这里会有适合你的工作哦！","buttons":[]}],"landings":{"boxSchool":[836,456],"dragonTent":[475,398],"tigerTent":[621,398]}},"matou":{"id":"matou","name":"码头","ops":[{"op":"sign","id":"dada","type":0,"label":"哒哒号"},{"op":"sign","id":"quayO","type":1,"label":"巴拉布城东"},{"op":"sign","id":"skinPanel","type":0,"label":"换肤器"},{"op":"sign","id":"getSharkCap","type":0,"label":"租借鲨鱼帽"},{"op":"sign","id":"getSwimCap","type":0,"label":"租借救生圈"},{"op":"sign","id":"strawPier","type":0,"label":"草船借箭"},{"op":"sign","id":"lu88Pier","type":0,"label":"路易88"},{"op":"bubble","id":"lu88Pier"},{"op":"sceneName","id":"lu88Pier","text":"路易88"},{"op":"sign","id":"pearlFindmatou","type":0,"label":"拾取木木龙果","pearl":"12043","rect":[266,110,72,66]},{"op":"sign","id":"pierSpinach","type":0,"label":"菠菜 · 巨坑之谜","summer":"crater","rect":[354,294,81,94]}],"doors":{"dada":"dada","quayO":"4"},"dialogues":[{"name":"路易88","portrait":"/legacy/map/npc/collection/lu88-221.png","text":"趁哒哒号还没开，带点探险补给吧！我还收老蜜琥珀和隐卫材料。","buttons":["收购和补给","我知道了"]}]},"beach":{"id":"beach","name":"海滩","ops":[{"op":"sign","id":"stonehenge","type":1,"label":"巨石阵"},{"op":"sign","id":"dinosaur","type":1,"label":"恐龙岛"},{"op":"sign","id":"lu88Beach","type":0,"label":"路易88"},{"op":"bubble","id":"lu88Beach"},{"op":"sceneName","id":"lu88Beach","text":"路易88"},{"op":"sign","id":"mirrorBeachIn","type":1,"label":"进入反转海滩"},{"op":"sign","id":"trailTojurassicForest","type":1,"label":"侏罗森林","path":{"rect":[880,432,76,72],"foot":[867,460],"kind":"right"}},{"op":"sign","id":"isleCompass","type":0,"label":"探险罗盘","island":"guide","islandRect":[890,94]},{"op":"sign","id":"beachChest","type":0,"label":"海滩宝箱","island":"chest","islandRect":[746,381,118,82]},{"op":"sign","id":"beachLighthouse","type":3,"label":"神秘的灯塔","island":"light","islandRect":[21,110,76,115]},{"op":"sign","id":"beachTide","type":3,"label":"海滩赶海","island":"tide","islandRect":[296,306,116,71]},{"op":"sign","id":"beachRaft","type":3,"label":"你来划我来砸","island":"raft","islandRect":[131,271]},{"op":"sign","id":"isleYouyou","type":0,"label":"闪电又又","island":"rescue","islandRect":[450,228,96,124]},{"op":"sign","id":"isleVortex","type":0,"label":"海底漩涡","island":"vortex","islandRect":[101,160,135,94]},{"op":"sign","id":"craterSite","type":0,"label":"拯救恐龙岛","rect":[584,369,129,86]}],"doors":{"stonehenge":"stonehenge","dinosaur":"dinosaur","mirrorBeachIn":"mirrorBeach","trailTojurassicForest":"jurassicForest"},"dialogues":[{"name":"路易88","portrait":"/legacy/map/npc/collection/lu88-221.png","text":"要去丛林捕鸟？带上潜力谷。我还卖发酵粉，收购老蜜琥珀和隐卫材料。","buttons":["收购和补给","我知道了"]}],"mirrorPortal":{"id":"mirrorBeachIn","target":"mirrorBeach","rect":[675,225,80,137],"foot":[715,369],"arrival":[537,465],"asset":"/legacy/UI/mirror-portal-v1.png"},"landings":{"jurassicForest":[840,471]}},"stonehenge":{"id":"stonehenge","name":"巨石阵","ops":[{"op":"sign","id":"stonehengeO","type":1,"label":"海滩"},{"op":"sign","id":"stonehengeSecret","type":3,"label":"巨石阵的秘密"},{"op":"sign","id":"isleCompass","type":0,"label":"探险罗盘","island":"guide","islandRect":[890,94]},{"op":"sign","id":"islePoints","type":0,"label":"龙牙 VS 土贝","island":"score","islandRect":[432,271]},{"op":"sign","id":"isleJournal","type":0,"label":"阵营复活任务","island":"tasks","islandRect":[397,300]},{"op":"sign","id":"isleStones","type":0,"label":"参战取石","island":"stones","islandRect":[446,432]},{"op":"sign","id":"fossil1","type":0,"label":"复活翼龙","island":"12084","islandRect":[239,136,80,82]},{"op":"sign","id":"fossil2","type":0,"label":"复活渡渡鸟","island":"12085","islandRect":[285,443,86,94]},{"op":"sign","id":"fossil3","type":0,"label":"复活霸王龙","island":"12086","islandRect":[886,405,92,107]},{"op":"sign","id":"fossil4","type":0,"label":"复活猛犸象","island":"12087","islandRect":[552,72,165,126]},{"op":"sign","id":"fossil5","type":0,"label":"复活梁龙","island":"12088","islandRect":[850,234,136,117]},{"op":"sign","id":"fossil6","type":0,"label":"复活雕齿兽","island":"12089","islandRect":[635,391,126,86]},{"op":"sign","id":"fossil7","type":0,"label":"复活剑龙","island":"12090","islandRect":[697,167,127,77]},{"op":"sign","id":"fossil8","type":0,"label":"复活欧巴宾海蝎","island":"12091","islandRect":[46,356,138,73]},{"op":"sign","id":"fossil9","type":0,"label":"复活甲龙","island":"12092","islandRect":[330,163,139,87]},{"op":"sign","id":"fossil10","type":0,"label":"复活陆行鲸","island":"12093","islandRect":[32,250,140,90]}],"doors":{"stonehengeO":"beach"},"dialogues":[]},"dinosaur":{"id":"dinosaur","name":"恐龙岛","ops":[{"op":"sign","id":"dinosaurO","type":1,"label":"海滩"},{"op":"sign","id":"tribe","type":1,"label":"土著部落"},{"op":"sign","id":"avatarMachine","type":0,"label":"沉睡器"},{"op":"sign","id":"forest","type":1,"label":"恐龙丛林"},{"op":"sign","id":"isleCompass","type":0,"label":"探险罗盘","island":"guide","islandRect":[890,94]},{"op":"sign","id":"isleGlue","type":3,"label":"丛林鼻涕龙","island":"glue","islandRect":[150,269]}],"doors":{"dinosaurO":"beach","tribe":"tribe","forest":"forest"},"dialogues":[]},"tribe":{"id":"tribe","name":"土著部落","ops":[{"op":"sign","id":"tribeO","type":1,"label":"恐龙岛"},{"op":"sign","id":"isleCompass","type":0,"label":"探险罗盘","island":"guide","islandRect":[890,94]},{"op":"sign","id":"isleFruit","type":3,"label":"果实大丰收","island":"fruit","islandRect":[746,279]},{"op":"sign","id":"tribeTrade","type":0,"label":"小土著","island":"child","islandRect":[535,214]},{"op":"sign","id":"frogBriar","type":0,"label":"荆棘草","summer":"briar","rect":[228,288,69,72]},{"op":"sign","id":"glassClue","type":0,"label":"魔镜 · 土著部落","summer":"glass","rect":[281,174,76,83]}],"doors":{"tribeO":"dinosaur"},"dialogues":[]},"forest":{"id":"forest","name":"恐龙丛林","ops":[{"op":"sign","id":"forestO","type":1,"label":"恐龙岛"},{"op":"sign","id":"dragonMouth","type":2,"label":"登上龙嘴"},{"op":"sign","id":"egg1","type":0,"label":"恐龙蛋"},{"op":"sign","id":"isleCompass","type":0,"label":"探险罗盘","island":"guide","islandRect":[890,94]},{"op":"sign","id":"isleBird","type":3,"label":"丛林捕鸟","island":"bird","islandRect":[260,169]},{"op":"sign","id":"isleNest","type":3,"label":"拯救恐龙蛋","island":"nest","islandRect":[764,274]},{"op":"sign","id":"forestFeed","type":0,"label":"喂食人花","island":"plant","islandRect":[75,296]}],"doors":{"forestO":"dinosaur"},"dialogues":[]},"mouth":{"id":"mouth","name":"龙嘴","ops":[{"op":"sign","id":"dragonMouthO","type":1,"label":"恐龙岛"},{"op":"sign","id":"zyn","type":0,"label":""},{"op":"sign","id":"meiYing","type":0,"label":""},{"op":"bubble","id":"meiYing"},{"op":"sceneName","id":"meiYing","text":"魅影"},{"op":"sign","id":"isleCompass","type":0,"label":"探险罗盘","island":"guide","islandRect":[890,94]},{"op":"sign","id":"mouthHerb","type":0,"label":"采仙菇","island":"fungus","islandRect":[406,276]},{"op":"sign","id":"mirageLook","type":0,"label":"用探险装备观察海面","summer":"mirage","rect":[167,160,186,140]},{"op":"sign","id":"luckyEgg","type":0,"label":"幸运蛋","rect":[236,343,98,119]}],"doors":{"dragonMouthO":"dinosaur"},"dialogues":[{"name":"ZYN","portrait":"/legacy/map/npc/zyn_2.png","text":"HI，我是游戏达人ZYN，很高兴你也能顺利到达龙嘴，也很荣幸能够认识你。","buttons":["灯塔挑战","赶海指南"]},{"name":"魅影","portrait":"/legacy/map/npc/meiYing.png","text":"呼——我就是龙嘴上这道影子。能骑弹道机爬上来的盒子不多，你算一个。身后这块符牌我守了三百年，想听恐龙岛的风，就站近点。","buttons":["寻找仙菇","复活图鉴","密使灵哨"]}]},"nongshe":{"id":"nongshe","name":"农舍","ops":[{"op":"sign","id":"nongsheO","type":1,"label":"妞妞小庄"},{"op":"sign","id":"volcano2","type":1,"label":""},{"op":"sign","id":"gourmand","type":0,"label":""},{"op":"sceneName","id":"gourmand","text":"食神奶奶"},{"op":"sign","id":"jiaozihui","type":3,"label":"食神饺子会"},{"op":"bubble","id":"gourmand"},{"op":"sign","id":"kitchenCook","type":0,"label":"食品加工机"},{"op":"sign","id":"ghostCottage","type":0,"label":"幽灵派对"},{"op":"sign","id":"captainMino","type":0,"label":"米诺队长 · 小黑妞米诺","summer":"captain","rect":[617,206,104,109]},{"op":"sign","id":"pearlFindnongshe","type":0,"label":"拾取小力菠菜","pearl":"12041","rect":[484,196,72,66]}],"doors":{"nongsheO":"5","volcano2":"volcano"},"dialogues":[{"name":"食神奶奶","portrait":"/legacy/map/npc/gourmand.png","text":"为了食神饺子会，我可忙坏了，来农舍帮忙包饺子吧!再告诉你个秘密呀，农舍的食品加工机，可以帮你做出美味的食物。","buttons":["食神饺子会","食品加工机","幽灵派对"]}]},"ranch":{"id":"ranch","name":"牧场","ops":[{"op":"sign","id":"ranchO","type":1,"label":"妞妞小庄"},{"op":"sign","id":"xiaoniu","type":0,"label":"小妞"},{"op":"sceneName","id":"xiaoniu","text":"小妞"},{"op":"sign","id":"oath_0","type":0,"label":"桃园结义"}],"doors":{"ranchO":"5"},"dialogues":[{"name":"小妞","portrait":"/legacy/life/farm-merchants.png","text":"哞～欢迎来到牧场！这里的青草和桃花都很香，记得常来看看我。","buttons":[]}]},"shichang":{"id":"shichang","name":"跳蚤市场","ops":[{"op":"sign","id":"marketO","type":1,"label":"妞妞小庄"}],"doors":{"marketO":"5"},"dialogues":[]},"boomzone":{"id":"boomzone","name":"雷区","ops":[{"op":"sign","id":"mineFieldO","type":1,"label":"吐哈拉沙漠"},{"op":"sign","id":"leiTiger","type":0,"label":""},{"op":"bubble","id":"leiTiger"},{"op":"sceneName","id":"leiTiger","text":"雷老虎"}],"doors":{"mineFieldO":"6"},"dialogues":[{"name":"雷老虎","portrait":"/legacy/map/npc/leiTiger.png","text":"我是雷老虎，这片雷区归我看着。别乱踩，沙子底下埋着宝贝也埋着雷。右边那块石头是英雄榜，能上去的都是没被炸飞的。","buttons":[]}]},"pyramid":{"id":"pyramid","name":"金字塔","ops":[{"op":"sign","id":"pyramidO","type":1,"label":"吐哈拉沙漠"},{"op":"sign","id":"zuma","type":3,"label":"赛特的魔球"},{"op":"sign","id":"auctionHall","type":0,"label":"金字塔拍卖行"},{"op":"sign","type":0,"id":"expedition2302","label":"张角 Lv6","expedition":2302,"path":{"rect":[498,143,108,111],"kind":"actor","art":"zhangjiao"}}],"doors":{"pyramidO":"6"},"dialogues":[]},"volcano":{"id":"volcano","name":"火焰山","ops":[{"op":"sign","id":"volcanoO","type":1,"label":"吐哈拉沙漠"},{"op":"sign","id":"qiDada","type":0,"label":""},{"op":"bubble","id":"qiDada"},{"op":"sceneName","id":"qiDada","text":"七大大"},{"op":"sign","id":"trailTogravelDesert","type":1,"label":"砂砾荒漠","path":{"rect":[32,430,79,75],"foot":[133,474],"kind":"left"}},{"op":"sign","id":"mirrorVolcanoIn","type":1,"label":"进入反转火焰山"},{"op":"sign","id":"chargeCar","type":0,"label":"电霸充电机"},{"op":"sign","id":"mosLava","type":1,"label":"巨蚊兽巢穴","path":{"rect":[887,127,128,140],"kind":"mosLava","foot":[727,277]}},{"op":"sign","id":"pearlFindvolcano","type":0,"label":"拾取小力菠菜","pearl":"12041","rect":[388,282,72,66]},{"op":"sign","id":"wisdomEgg","type":0,"label":"智慧蛋","rect":[572,284,95,114]}],"doors":{"volcanoO":"6","trailTogravelDesert":"gravelDesert","mirrorVolcanoIn":"mirrorVolcano","mosLava":"mosNest"},"dialogues":[{"name":"七大大","portrait":"/legacy/map/npc/collection/qiDada-210.png","text":"收旧货咯！在绿洲可以走近拾取旧货，也能打败风沙怪。铝罐、水壶、飞轮这些旧货每件换 12 盒币。你带了什么来？","buttons":["卖旧货","先不卖"]}],"landings":{"gravelDesert":[124,486],"mirrorVolcano":[887,467],"mosNest":[676,272]},"mirrorPortal":{"id":"mirrorVolcanoIn","target":"mirrorVolcano","rect":[899,337,82,123],"foot":[937,466],"arrival":[887,467]}},"oasis":{"id":"oasis","name":"绿洲","ops":[{"op":"sign","id":"oasisO","type":1,"label":"吐哈拉沙漠","foot":[850,432]},{"op":"sign","id":"momoOasis","type":0,"label":"MOMO"},{"op":"sign","id":"desertFight","type":0,"label":"打败风沙怪"},{"op":"sign","id":"oasisHatQuiz","type":3,"label":"珊珊 · 猜猜这是什么绝版盒帽"},{"op":"sign","id":"mirrorOasisIn","type":1,"label":"进入反转绿洲"}],"doors":{"oasisO":"6","mirrorOasisIn":"mirrorOasis"},"dialogues":[],"mirrorPortal":{"id":"mirrorOasisIn","target":"mirrorOasis","rect":[577,93,82,124],"foot":[614,228],"arrival":[547,228]},"landings":{"mirrorOasis":[547,228]}},"termitarium":{"id":"termitarium","name":"白蚁窝","ops":[{"op":"sign","id":"termitariumO","type":1,"label":"吐哈拉沙漠"},{"op":"sign","id":"antGuard","type":3,"label":"灭蚁小卫士"},{"op":"sceneName","id":"antGuard","text":"灭蚁小卫士"},{"op":"sign","id":"antMarket","type":0,"label":"蚂蚁商城","island":"shop","islandRect":[537,242]},{"op":"sign","type":0,"id":"expedition2303","label":"张宝 Lv3","expedition":2303,"path":{"rect":[777,374,92,115],"kind":"actor","art":"zhangbao"}}],"doors":{"termitariumO":"6"},"dialogues":[]},"treeHouse":{"id":"treeHouse","name":"魔法树屋","ops":[{"op":"sign","id":"treeHouseO","type":1,"label":"干巴巴湿地"},{"op":"sign","id":"pandaGod","type":0,"label":"Panda神"},{"op":"sceneName","id":"pandaGod","text":"Panda神"},{"op":"sign","id":"summonSprit","type":0,"label":"召唤精灵"},{"op":"bubble","id":"pandaGod"},{"op":"sign","id":"alchemyPot","type":3,"label":"炼金锅"},{"op":"sign","id":"growthLab","type":0,"label":"合成成长剂"},{"op":"sign","id":"pandaQuiz","type":0,"label":"神叨叨研究所"},{"op":"sign","id":"rallyWood","type":0,"label":"搬运木头","rally":[818,232,124,101]},{"op":"sign","id":"pearlFindtreeHouse","type":0,"label":"拾取小力菠菜","pearl":"12041","rect":[740,274,72,66]},{"op":"sign","id":"glassClue","type":0,"label":"魔镜 · 魔法树屋","summer":"glass","rect":[247,278,76,83]}],"doors":{"treeHouseO":"7"},"dialogues":[{"name":"Panda神","portrait":"/legacy/map/npc/panda.png","text":"这里的一切充满魔力，动动魔法棒，合成成长剂。神叨叨测试，大家都说很灵验。","buttons":["合成成长剂","神叨叨测试"]}]},"ballRoom":{"id":"ballRoom","name":"歌舞城","ops":[{"op":"sign","id":"ballroomO","type":1,"label":"马里亚纳","doorway":{"rect":[366,258,98,46],"foot":[453,307]}}],"doors":{"ballroomO":"8"},"dialogues":[],"landings":{"8":[518,323]}},"inn":{"id":"inn","name":"潜水客栈","ops":[{"op":"sign","id":"xiaoma","type":0,"label":"小马枪枪"},{"op":"bubble","id":"xiaoma"},{"op":"sceneName","id":"xiaoma","text":"小马枪枪"},{"op":"sign","id":"innO","type":1,"label":"马里亚纳","doorway":{"rect":[239,10,212,173],"foot":[346,207]}},{"op":"sign","id":"kitchenInn","type":0,"label":"客栈收套餐"},{"op":"sign","id":"innCashier","type":0,"label":"住店柜台"},{"op":"sign","id":"glassClue","type":0,"label":"魔镜 · 潜水客栈","summer":"glass","rect":[401,225,76,83]}],"doors":{"innO":"8"},"dialogues":[{"name":"小马枪枪","portrait":"/legacy/world-atlas/assets/characters/qiangqiang-classic.png","text":"欢迎入住潜水客栈，我们的价格优厚，童叟无欺!","buttons":["我要住店"]}],"landings":{"8":[350,232],"divingroom":[605,375]}},"divingroom":{"id":"divingroom","name":"潜水客栈","ops":[{"op":"sign","id":"droomO","type":0,"label":"退房","doorway":{"rect":[782,88,233,260],"foot":[878,380]}},{"op":"sign","id":"droomBed","type":0,"label":"贝壳床 · 坐下休息","doorway":{"rect":[62,160,276,209],"foot":[213,305]}},{"op":"sign","id":"droomBill","type":0,"label":"住宿单"}],"doors":{"droomO":"inn"},"dialogues":[],"landings":{"default":[525,416],"inn":[525,416]}},"colaShip":{"id":"colaShip","name":"可乐飞船","ops":[{"op":"sign","id":"colaShipO","type":1,"label":"马里亚纳","doorway":{"rect":[464,4,286,138],"foot":[551,375]}},{"op":"sign","id":"shipCarPaint","type":0,"label":"小车美容器"},{"op":"sign","id":"lonelyGhost","type":0,"label":"寂寞的小幽灵"},{"op":"bubble","id":"lonelyGhost"},{"op":"sceneName","id":"lonelyGhost","text":"寂寞的小幽灵"}],"doors":{"colaShipO":"8"},"dialogues":[{"name":"寂寞的小幽灵","portrait":"/legacy/canvas/mall/assets/wear/ghost.png","text":"汽泡升到舷窗外，好像一串串问候。今天总算有人来找我聊天啦！","buttons":[]}],"landings":{"8":[583,415],"blackHole":[583,415]}},"ditch":{"id":"ditch","name":"土鱼沟","ops":[{"op":"sign","id":"ditchO","type":1,"label":"马里亚纳","doorway":{"rect":[939,312,81,79],"foot":[920,374]}},{"op":"sign","id":"mirrorDitchIn","type":1,"label":"进入反转落水沟"},{"op":"sign","id":"trailTodeepSea","type":1,"label":"深蓝海底","path":{"rect":[0,422,83,87],"foot":[100,458],"kind":"baked"}},{"op":"sign","id":"zuozuo","type":0,"label":"作作"},{"op":"bubble","id":"zuozuo"},{"op":"sceneName","id":"zuozuo","text":"作作"},{"op":"sign","id":"pearlShell","type":3,"label":"鱼头骨的贝壳"},{"op":"sign","id":"mirrorStone","type":0,"label":"神秘的石块"},{"op":"sign","id":"mosGate","type":1,"label":"巨蚊兽巢穴","path":{"rect":[18,170,118,80],"kind":"mosGate","foot":[146,292]}},{"op":"sign","id":"alarmPrint","type":0,"label":"土鱼沟告急照片"},{"op":"sign","id":"pearlFindditch","type":0,"label":"拾取马马哈鱼","pearl":"12042","rect":[535,374,72,66]},{"op":"sign","id":"glassClue","type":0,"label":"魔镜 · 土鱼沟","summer":"glass","rect":[491,189,76,83]}],"doors":{"ditchO":"8","mirrorDitchIn":"mirrorDitch","trailTodeepSea":"deepSea","mosGate":"mosNest"},"dialogues":[{"name":"作作","portrait":"/legacy/world-atlas/assets/characters/zuozuo.png","text":"左边的绿箭头通往深蓝海底，别忘了戴鲨鱼帽。要对付巨蚊兽，就先到巨石阵加入阵营，换好阵营帽、备好弹药！","buttons":["查看召集与补给","我知道了"]}],"mirrorPortal":{"id":"mirrorDitchIn","target":"mirrorDitch","rect":[653,80,80,122],"foot":[693,210],"arrival":[537,465]},"landings":{"8":[651,537],"deepSea":[131,465],"mosNest":[172,410]}},"peanutplanet":{"id":"peanutplanet","name":"花生星球","ops":[{"op":"sign","id":"getno7Cap","type":0,"label":"银河七号组装机"},{"op":"sign","id":"mine","type":1,"label":"矿场"},{"op":"sign","id":"peanutplanetO","type":1,"label":"梦乡"},{"op":"sign","id":"inventor8p","type":0,"label":"8P"},{"op":"bubble","id":"inventor8p"},{"op":"sceneName","id":"inventor8p","text":"8P"},{"op":"sign","id":"glassClue","type":0,"label":"魔镜 · 花生星球","summer":"glass","rect":[361,279,76,83]}],"doors":{"mine":"peanutmine","peanutplanetO":"10"},"dialogues":[{"name":"8P","portrait":"/legacy/world-atlas/assets/characters/8p.png","text":"听到咔嗒咔嗒的声音了吗？那是我的银河七号组装机。零件都散落在梦乡，找齐了再送来吧！","buttons":["检查银河七号零件","去矿场"]}]},"peanutmine":{"id":"peanutmine","name":"花生星球矿场","ops":[{"op":"sign","id":"digMine","type":2,"label":"挖矿"},{"op":"sign","id":"digMine2","type":2,"label":"挖矿"},{"op":"sign","id":"digMine3","type":2,"label":"挖矿"},{"op":"sign","id":"miningInstruction","type":0,"label":"采矿须知"},{"op":"sign","id":"mineO","type":1,"label":"花生星球"}],"doors":{"mineO":"peanutplanet"},"dialogues":[]},"spaceStation":{"id":"spaceStation","name":"太空站","ops":[{"op":"sign","id":"spaceStationO","type":1,"label":"梦乡"},{"op":"sign","id":"summerRings","type":0,"label":"太空站的五彩环","summer":"rings","rect":[704,278,160,122]}],"doors":{"spaceStationO":"10"},"dialogues":[]},"blackHole":{"id":"blackHole","name":"黑洞","ops":[{"op":"sign","id":"blackHoleO","type":1,"label":"梦乡"},{"op":"sign","id":"colaShip2","type":1,"label":"可乐飞船","foot":[431,428]},{"op":"sign","id":"bhCatch","type":3,"label":"捕捉成长剂"},{"op":"sign","id":"reverseBlackHoleIn","type":1,"label":"进入反转黑洞"},{"op":"sign","id":"expedition9","type":0,"label":"进入发条星球","expedition":9,"path":{"rect":[713,362,86,64],"kind":"marker","art":"captain"}},{"op":"sign","id":"trailGift","type":0,"label":"探险礼包"},{"op":"sign","id":"frogTwine","type":0,"label":"卷卷麻绳","summer":"twine","rect":[365,174,78,64]}],"doors":{"colaShip2":"colaShip","blackHoleO":"10","reverseBlackHoleIn":"reverseBlackHole"},"dialogues":[],"mirrorPortal":{"id":"reverseBlackHoleIn","target":"reverseBlackHole","rect":[621,58,82,65],"foot":[662,138],"arrival":[537,465]}},"home":{"id":"home","name":"小家院子","ops":[{"op":"sign","id":"doorNo","type":0,"label":""},{"op":"sign","id":"farm","type":1,"label":"农场"},{"op":"sign","id":"theatre","type":0,"label":"百盒汇"},{"op":"sign","id":"lastScene","type":1,"label":"出门"},{"op":"sign","id":"cellRoom","type":1,"label":"格子屋"},{"op":"sign","id":"garage","type":1,"label":"跑跑车库"},{"op":"sign","id":"spiritRoom","type":1,"label":"精灵小屋"}],"doors":{"farm":"farm","cellRoom":"mushroom1","garage":"garage","spiritRoom":"spiritRoom","theatre":"story1act1"},"dialogues":[]},"homeEarly":{"id":"homeEarly","name":"小家院子","ops":[{"op":"sign","id":"doorNoE","type":0,"label":""},{"op":"sign","id":"lastSceneE","type":1,"label":"出门"},{"op":"sign","id":"cellRoomE","type":1,"label":"格子屋"},{"op":"sign","id":"theatre","type":0,"label":"百盒汇"}],"doors":{"cellRoomE":"mushroom1","theatre":"story1act1"},"dialogues":[]},"farm":{"id":"farm","name":"农场","ops":[{"op":"sign","id":"farmData","type":0,"label":""},{"op":"sign","id":"farmO","type":1,"label":"小家院子"}],"doors":{"farmO":"home"},"dialogues":[]},"garage":{"id":"garage","name":"车库","ops":[{"op":"sign","id":"garageData","type":0,"label":""},{"op":"sign","id":"garageO","type":1,"label":"小家院子"}],"doors":{"garageO":"home"},"dialogues":[]},"spiritRoom":{"id":"spiritRoom","name":"精灵小屋","ops":[{"op":"sign","id":"spiritRoomO","type":1,"label":"小家院子"},{"op":"sign","id":"minoPoster","type":1,"label":"营救米诺","shrine":"poster","rect":[436,60,101,104],"foot":[479,253]},{"op":"sign","id":"trialPoster","type":1,"label":"精灵试炼场","shrine":"poster","rect":[579,62,145,90],"foot":[623,237]},{"op":"sign","id":"digPoster","type":0,"label":"精灵寻宝","shrine":"poster","rect":[761,65,149,86]}],"doors":{"spiritRoomO":"home","minoPoster":"trialCave","trialPoster":"spriteTrial"},"dialogues":[],"landings":{"spriteTrial":[306,375],"trialFire":[457,422],"trialWater":[457,422],"trialWood":[457,422],"trialThunder":[457,422],"trialCave":[457,422]}},"strawberry1":{"id":"strawberry1","name":"格子4","ops":[{"op":"sign","id":"cellRoomO","type":1,"label":"格子屋3"}],"doors":{"cellRoomO":"bear1"},"dialogues":[]},"bear1":{"id":"bear1","name":"格子3","ops":[{"op":"sign","id":"cellRoomO","type":1,"label":"格子2"},{"op":"sign","id":"cellRoomI","type":1,"label":"格子4"}],"doors":{"cellRoomO":"garden1","cellRoomI":"strawberry1"},"dialogues":[]},"garden1":{"id":"garden1","name":"格子2","ops":[{"op":"sign","id":"cellRoomO","type":1,"label":"格子1"},{"op":"sign","id":"cellRoomI","type":1,"label":"格子3"}],"doors":{"cellRoomO":"mushroom1","cellRoomI":"bear1"},"dialogues":[]},"mushroom1":{"id":"mushroom1","name":"格子1","ops":[{"op":"sign","id":"cellRoomO","type":1,"label":"小家院子"},{"op":"sign","id":"cellRoomI","type":1,"label":"格子2"},{"op":"sign","id":"homeDecoration","type":0,"label":""}],"doors":{"cellRoomO":"home","cellRoomI":"garden1"},"dialogues":[]},"dada":{"id":"dada","name":"哒哒号船","ops":[{"op":"sign","id":"dadaSea","type":1,"label":"查看恐龙岛航线"},{"op":"sign","id":"dadaMin","type":0,"label":""},{"op":"sign","id":"dadaHorn","type":0,"label":"汽笛"}],"doors":{},"dialogues":[]},"tang":{"id":"tang","name":"堂","ops":[{"op":"sign","id":"tangFlag","type":0,"label":"堂成员列表","hall":[331,94,143,88]},{"op":"sign","id":"tangNotice","type":0,"label":"堂公告","hall":[509,126,91,120]},{"op":"sign","id":"tangWeapon","type":0,"label":"堂器与供奉","hall":[296,220,208,211]},{"op":"sign","id":"tangTreasury","type":0,"label":"堂金库 · 捐赠和俸禄","hall":[393,454,151,92]},{"op":"sign","id":"tangCombat","type":0,"label":"堂战鼓","hall":[641,67,157,157]},{"op":"sign","id":"tangBattle","type":0,"label":"堂战擂台","hall":[524,237,289,117]},{"op":"sign","id":"tangReport","type":0,"label":"巨蚊兽情报","hall":[885,402,123,77]},{"op":"sign","id":"tangOut","type":1,"label":"回昆塔山洞","hall":[911,232,90,98],"foot":[918,328]},{"op":"sign","type":0,"id":"tangDart","label":"飞镖留言板","hall":[916,90,92,99]},{"op":"sign","id":"tangDen","type":0,"label":"堂巨蚊洞","hall":[747,349,128,103]}],"doors":{"tangOut":"9"},"dialogues":[],"landings":{"9":[628,443],"hmos":[674,492]}},"story1act1":{"id":"story1act1","name":"百盒汇","ops":[{"op":"sign","id":"theatreData","type":0,"label":"选择剧本"},{"op":"sign","id":"theatreExit","type":1,"label":"退出小剧场","foot":[813,476]}],"doors":{"theatreExit":"home"},"dialogues":[]},"newYearPlaza":{"id":"newYearPlaza","name":"新春广场","ops":[{"op":"sign","id":"fwContainer","type":0,"label":"点击夜空放烟花"},{"op":"sign","id":"redRun","type":0,"label":"跑跑小红包"},{"op":"sign","id":"festivalBooth","type":0,"label":"欢乐闹新年"},{"op":"sign","id":"plazaExit","type":1,"label":"返回中央车站","foot":[145,487]}],"doors":{"plazaExit":"1"},"dialogues":[]},"shichang01":{"id":"shichang01","name":"跳蚤市场01号厅","ops":[],"doors":{},"dialogues":[]},"shichang02":{"id":"shichang02","name":"跳蚤市场02号厅","ops":[],"doors":{},"dialogues":[]},"shichang03":{"id":"shichang03","name":"跳蚤市场03号厅","ops":[],"doors":{},"dialogues":[]},"shichang04":{"id":"shichang04","name":"跳蚤市场04号厅","ops":[],"doors":{},"dialogues":[]},"shichang05":{"id":"shichang05","name":"跳蚤市场05号厅","ops":[],"doors":{},"dialogues":[]},"shichang06":{"id":"shichang06","name":"跳蚤市场06号厅","ops":[],"doors":{},"dialogues":[]},"shichang07":{"id":"shichang07","name":"跳蚤市场07号厅","ops":[],"doors":{},"dialogues":[]},"shichang08":{"id":"shichang08","name":"跳蚤市场08号厅","ops":[],"doors":{},"dialogues":[]},"shichang09":{"id":"shichang09","name":"跳蚤市场09号厅","ops":[],"doors":{},"dialogues":[]},"shichang10":{"id":"shichang10","name":"跳蚤市场10号厅","ops":[],"doors":{},"dialogues":[]},"shichang11":{"id":"shichang11","name":"跳蚤市场11号厅","ops":[],"doors":{},"dialogues":[]},"shichang12":{"id":"shichang12","name":"跳蚤市场12号厅","ops":[],"doors":{},"dialogues":[]},"shichang13":{"id":"shichang13","name":"跳蚤市场13号厅","ops":[],"doors":{},"dialogues":[]},"shichang14":{"id":"shichang14","name":"跳蚤市场14号厅","ops":[],"doors":{},"dialogues":[]},"shichang15":{"id":"shichang15","name":"跳蚤市场15号厅","ops":[],"doors":{},"dialogues":[]},"shichang16":{"id":"shichang16","name":"跳蚤市场16号厅","ops":[],"doors":{},"dialogues":[]},"shichang17":{"id":"shichang17","name":"跳蚤市场17号厅","ops":[],"doors":{},"dialogues":[]},"shichang18":{"id":"shichang18","name":"跳蚤市场18号厅","ops":[],"doors":{},"dialogues":[]},"shichang19":{"id":"shichang19","name":"跳蚤市场19号厅","ops":[],"doors":{},"dialogues":[]},"shichang20":{"id":"shichang20","name":"跳蚤市场20号厅","ops":[],"doors":{},"dialogues":[]},"shichang21":{"id":"shichang21","name":"跳蚤市场21号厅","ops":[],"doors":{},"dialogues":[]},"shichang22":{"id":"shichang22","name":"跳蚤市场22号厅","ops":[],"doors":{},"dialogues":[]},"shichang23":{"id":"shichang23","name":"跳蚤市场23号厅","ops":[],"doors":{},"dialogues":[]},"shichang24":{"id":"shichang24","name":"跳蚤市场24号厅","ops":[],"doors":{},"dialogues":[]},"shichang25":{"id":"shichang25","name":"跳蚤市场25号厅","ops":[],"doors":{},"dialogues":[]},"shichang26":{"id":"shichang26","name":"跳蚤市场26号厅","ops":[],"doors":{},"dialogues":[]},"shichang27":{"id":"shichang27","name":"跳蚤市场27号厅","ops":[],"doors":{},"dialogues":[]},"shichang28":{"id":"shichang28","name":"跳蚤市场28号厅","ops":[],"doors":{},"dialogues":[]},"shichang29":{"id":"shichang29","name":"跳蚤市场29号厅","ops":[],"doors":{},"dialogues":[]},"shichang30":{"id":"shichang30","name":"跳蚤市场30号厅","ops":[],"doors":{},"dialogues":[]},"shichang31":{"id":"shichang31","name":"跳蚤市场31号厅","ops":[],"doors":{},"dialogues":[]},"shichang32":{"id":"shichang32","name":"跳蚤市场32号厅","ops":[],"doors":{},"dialogues":[]},"shichang33":{"id":"shichang33","name":"跳蚤市场33号厅","ops":[],"doors":{},"dialogues":[]},"shichang34":{"id":"shichang34","name":"跳蚤市场34号厅","ops":[],"doors":{},"dialogues":[]},"shichang35":{"id":"shichang35","name":"跳蚤市场35号厅","ops":[],"doors":{},"dialogues":[]},"shichang36":{"id":"shichang36","name":"跳蚤市场36号厅","ops":[],"doors":{},"dialogues":[]},"shichang37":{"id":"shichang37","name":"跳蚤市场37号厅","ops":[],"doors":{},"dialogues":[]},"shichang38":{"id":"shichang38","name":"跳蚤市场38号厅","ops":[],"doors":{},"dialogues":[]},"shichang39":{"id":"shichang39","name":"跳蚤市场39号厅","ops":[],"doors":{},"dialogues":[]},"shichang40":{"id":"shichang40","name":"跳蚤市场40号厅","ops":[],"doors":{},"dialogues":[]},"shichang41":{"id":"shichang41","name":"跳蚤市场41号厅","ops":[],"doors":{},"dialogues":[]},"shichang42":{"id":"shichang42","name":"跳蚤市场42号厅","ops":[],"doors":{},"dialogues":[]},"shichang43":{"id":"shichang43","name":"跳蚤市场43号厅","ops":[],"doors":{},"dialogues":[]},"shichang44":{"id":"shichang44","name":"跳蚤市场44号厅","ops":[],"doors":{},"dialogues":[]},"shichang45":{"id":"shichang45","name":"跳蚤市场45号厅","ops":[],"doors":{},"dialogues":[]},"shichang46":{"id":"shichang46","name":"跳蚤市场46号厅","ops":[],"doors":{},"dialogues":[]},"shichang47":{"id":"shichang47","name":"跳蚤市场47号厅","ops":[],"doors":{},"dialogues":[]},"shichang48":{"id":"shichang48","name":"跳蚤市场48号厅","ops":[],"doors":{},"dialogues":[]},"shichang49":{"id":"shichang49","name":"跳蚤市场49号厅","ops":[],"doors":{},"dialogues":[]},"shichang50":{"id":"shichang50","name":"跳蚤市场50号厅","ops":[],"doors":{},"dialogues":[]},"mirrorWetland":{"id":"mirrorWetland","name":"反转湿地","ops":[{"op":"sign","id":"mirrorWetlandOut","type":1,"label":"返回干巴巴湿地"},{"op":"sign","id":"glint100001","type":0,"label":"精灵光点 1","glint":[683,189]},{"op":"sign","id":"glint100002","type":0,"label":"精灵光点 2","glint":[828,240]},{"op":"sign","id":"glint100003","type":0,"label":"精灵光点 3","glint":[277,215]},{"op":"sign","id":"glint100004","type":0,"label":"精灵光点 4","glint":[84,375]},{"op":"sign","id":"glint100005","type":0,"label":"精灵光点 5","glint":[434,384]},{"op":"sign","id":"glint100006","type":0,"label":"精灵光点 6","glint":[507,90]}],"doors":{"mirrorWetlandOut":"7"},"dialogues":[],"background":{"src":"/legacy/world-atlas/assets/scenes/mirrorWetland.jpg","width":1024,"height":645},"mirrorFrom":"7","mirrorPortal":{"id":"mirrorWetlandOut","target":"7","rect":[147,158,81,120],"foot":[187,280],"arrival":[537,465]}},"mirrorDitch":{"id":"mirrorDitch","name":"反转落水沟","ops":[{"op":"sign","id":"mirrorDitchOut","type":1,"label":"返回土鱼沟"},{"op":"sign","id":"glint100019","type":0,"label":"精灵光点 1","glint":[652,400]},{"op":"sign","id":"glint100020","type":0,"label":"精灵光点 2","glint":[164,156]},{"op":"sign","id":"glint100021","type":0,"label":"精灵光点 3","glint":[116,337]},{"op":"sign","id":"glint100022","type":0,"label":"精灵光点 4","glint":[448,274]},{"op":"sign","id":"glint100023","type":0,"label":"精灵光点 5","glint":[783,259]},{"op":"sign","id":"glint100024","type":0,"label":"精灵光点 6","glint":[654,86]}],"doors":{"mirrorDitchOut":"ditch"},"dialogues":[],"background":{"src":"/legacy/world-atlas/assets/scenes/mirrorDitch.jpg","width":1024,"height":645},"mirrorFrom":"ditch","mirrorPortal":{"id":"mirrorDitchOut","target":"ditch","rect":[374,48,80,120],"foot":[414,174],"arrival":[537,465]}},"reverseBlackHole":{"id":"reverseBlackHole","name":"反转黑洞","ops":[{"op":"sign","id":"reverseBlackHoleOut","type":1,"label":"返回黑洞"},{"op":"sign","id":"glint100031","type":0,"label":"精灵光点 1","glint":[376,245]},{"op":"sign","id":"glint100032","type":0,"label":"精灵光点 2","glint":[810,330]},{"op":"sign","id":"glint100033","type":0,"label":"精灵光点 3","glint":[569,368]}],"doors":{"reverseBlackHoleOut":"blackHole"},"dialogues":[],"background":{"src":"/legacy/world-atlas/assets/scenes/reverseBlackHole.jpg","width":1024,"height":645},"mirrorFrom":"blackHole","mirrorPortal":{"id":"reverseBlackHoleOut","target":"blackHole","rect":[264,137,80,123],"foot":[304,266],"arrival":[537,465]}},"mirrorBeach":{"id":"mirrorBeach","name":"反转海滩","ops":[{"op":"sign","id":"mirrorBeachOut","type":1,"label":"返回海滩"},{"op":"sign","id":"glint100025","type":0,"label":"精灵光点 1","glint":[81,259]},{"op":"sign","id":"glint100026","type":0,"label":"精灵光点 2","glint":[704,375]},{"op":"sign","id":"glint100027","type":0,"label":"精灵光点 3","glint":[365,254]},{"op":"sign","id":"glint100028","type":0,"label":"精灵光点 4","glint":[529,177]},{"op":"sign","id":"glint100029","type":0,"label":"精灵光点 5","glint":[221,377]},{"op":"sign","id":"glint100030","type":0,"label":"精灵光点 6","glint":[189,86]}],"doors":{"mirrorBeachOut":"beach"},"dialogues":[],"background":{"src":"/legacy/world-atlas/assets/scenes/mirrorBeach.jpg","width":1024,"height":645},"mirrorFrom":"beach","mirrorPortal":{"id":"mirrorBeachOut","target":"beach","rect":[270,210,80,137],"foot":[310,354],"arrival":[537,465],"asset":"/legacy/UI/mirror-portal-v1.png"}},"deepSea":{"id":"deepSea","name":"深蓝海底","ops":[{"op":"sign","id":"trailToditch","type":1,"label":"土鱼沟","path":{"rect":[882,454,76,72],"foot":[878,481],"kind":"right"}},{"op":"sign","id":"expedition6","type":0,"label":"进入诺亚遗迹","expedition":6,"path":{"rect":[537,187,86,64],"kind":"marker","art":"crab"}},{"op":"sign","id":"expedition10","type":0,"label":"进入海底神殿","expedition":10,"path":{"rect":[184,238,86,64],"kind":"marker","art":"octopus"}},{"op":"sign","id":"expedition13","type":0,"label":"进入迷失隧道","expedition":13,"path":{"rect":[838,153,86,64],"kind":"marker","art":"hammerhead"}},{"op":"sign","id":"expedition6Wreck","type":0,"label":"诺亚遗迹 · 沉船","expedition":6,"path":{"rect":[552,9,340,224],"kind":"wreck"}},{"op":"sign","id":"expedition1241","type":0,"label":"虾兵","expedition":1241,"path":{"rect":[214,355,116,101],"kind":"actor","art":"shrimp"}},{"op":"sign","id":"expedition1242","type":0,"label":"螃蟹将军","expedition":1242,"path":{"rect":[350,205,157,148],"kind":"actor","art":"crab"}},{"op":"sign","id":"trailGift","type":0,"label":"探险礼包"}],"doors":{"trailToditch":"ditch"},"dialogues":[],"background":{"src":"/legacy/world-atlas/assets/scenes/deepSea.jpg","width":1024,"height":645},"landings":{"ditch":[851,486],"default":[746,509]}},"boxSchool":{"id":"boxSchool","name":"盒子校园","ops":[{"op":"sign","id":"trailTosquare","type":1,"label":"盒子广场","path":{"rect":[150,142,80,74],"foot":[223,208],"kind":"left"}},{"op":"sign","id":"expedition1","type":0,"label":"进入教学楼","expedition":1,"path":{"rect":[483,84,86,64],"kind":"marker","art":"firefly"}},{"op":"sign","id":"expedition5","type":0,"label":"进入实验楼","expedition":5,"path":{"rect":[874,147,86,64],"kind":"marker","art":"gas"}},{"op":"sign","id":"expedition1072","type":0,"label":"怪学生","expedition":1072,"path":{"rect":[341,334,83,88],"kind":"actor","art":"student"}},{"op":"sign","id":"expedition1072B","type":0,"label":"怪学生","expedition":1072,"path":{"rect":[647,226,82,88],"kind":"actor","art":"student"}},{"op":"sign","id":"expedition1512","type":0,"label":"外语老师","expedition":1512,"path":{"rect":[505,289,95,103],"kind":"actor","art":"english"}},{"op":"sign","id":"expedition1513","type":0,"label":"数学老师","expedition":1513,"path":{"rect":[631,361,84,97],"kind":"actor","art":"math"}},{"op":"sign","id":"expedition1073","type":0,"label":"教导主任","expedition":1073,"path":{"rect":[316,171,111,115],"kind":"actor","art":"teacher"}},{"op":"sign","id":"trailGift","type":0,"label":"探险礼包"}],"doors":{"trailTosquare":"square"},"dialogues":[],"background":{"src":"/legacy/world-atlas/assets/scenes/boxSchool.jpg","width":1024,"height":645},"landings":{"square":[748,405],"default":[528,508]}},"illusionSwamp":{"id":"illusionSwamp","name":"迷幻沼泽","ops":[{"op":"sign","id":"trailTo7","type":1,"label":"干巴巴湿地","path":{"rect":[900,436,75,72],"foot":[865,484],"kind":"right"}},{"op":"sign","id":"expedition2","type":0,"label":"进入蘑菇沼泽","expedition":2,"path":{"rect":[78,55,86,64],"kind":"marker","art":"mushroom"}},{"op":"sign","id":"expedition3","type":0,"label":"进入毒蝎巢穴","expedition":3,"path":{"rect":[217,76,86,64],"kind":"marker","art":"scorpion"}},{"op":"sign","id":"expedition11","type":0,"label":"进入野蛮花园","expedition":11,"path":{"rect":[391,125,86,64],"kind":"marker","art":"flytrap"}},{"op":"sign","id":"expedition1107","type":0,"label":"幻彩蘑菇","expedition":1107,"path":{"rect":[45,173,99,93],"kind":"actor","art":"mushroom"}},{"op":"sign","id":"expedition1106","type":0,"label":"菜蘑菇","expedition":1106,"path":{"rect":[292,228,111,108],"kind":"actor","art":"mushroom"}},{"op":"sign","id":"trailGift","type":0,"label":"探险礼包"},{"op":"sign","id":"expedition2402","type":0,"label":"浮石小怪","expedition":2402,"path":{"rect":[661,281,107,108],"kind":"actor","art":"pumice"}}],"doors":{"trailTo7":"7"},"dialogues":[],"background":{"src":"/legacy/world-atlas/assets/scenes/illusionSwamp.jpg","width":1024,"height":645},"landings":{"7":[824,491],"default":[297,424]}},"gravelDesert":{"id":"gravelDesert","name":"砂砾荒漠","ops":[{"op":"sign","id":"trailTovolcano","type":1,"label":"火焰山","path":{"rect":[904,362,78,76],"foot":[877,396],"kind":"right"}},{"op":"sign","id":"expedition4","type":0,"label":"进入热刺迷城","expedition":4,"path":{"rect":[495,79,86,64],"kind":"marker","art":"cactus"}},{"op":"sign","id":"expedition7","type":0,"label":"进入龙骨沙丘","expedition":7,"path":{"rect":[246,54,86,64],"kind":"marker","art":"vulture"}},{"op":"sign","id":"expedition12","type":0,"label":"进入荒芜之地","expedition":12,"path":{"rect":[898,177,86,64],"kind":"marker","art":"wolf"}},{"op":"sign","id":"expedition1176","type":0,"label":"仙人球","expedition":1176,"path":{"rect":[249,298,93,95],"kind":"actor","art":"ball"}},{"op":"sign","id":"expedition1176B","type":0,"label":"仙人球","expedition":1176,"path":{"rect":[50,160,89,90],"kind":"actor","art":"ball"}},{"op":"sign","id":"expedition1177","type":0,"label":"仙人守卫","expedition":1177,"path":{"rect":[337,133,104,118],"kind":"actor","art":"cactus"}},{"op":"sign","id":"trailGift","type":0,"label":"探险礼包"},{"op":"sign","id":"expedition2401","type":0,"label":"浮石小怪","expedition":2401,"path":{"rect":[661,230,107,108],"kind":"actor","art":"pumice"}}],"doors":{"trailTovolcano":"volcano"},"dialogues":[],"background":{"src":"/legacy/world-atlas/assets/scenes/gravelDesert.jpg","width":1024,"height":645},"landings":{"volcano":[816,392]}},"jurassicForest":{"id":"jurassicForest","name":"侏罗森林","ops":[{"op":"sign","id":"trailTobeach","type":1,"label":"海滩","path":{"rect":[164,191,77,71],"foot":[241,253],"kind":"left"}},{"op":"sign","id":"expedition8","type":0,"label":"进入远古地洞","expedition":8,"path":{"rect":[693,301,86,64],"kind":"marker","art":"chief"}},{"op":"sign","id":"expedition14","type":0,"label":"进入荆棘虫谷","expedition":14,"path":{"rect":[284,145,86,64],"kind":"marker","art":"beetle"}},{"op":"sign","id":"expedition1277","type":0,"label":"部落酋长","expedition":1277,"path":{"rect":[470,109,141,139],"kind":"actor","art":"chief"}},{"op":"sign","id":"expedition1276","type":0,"label":"部落勇士","expedition":1276,"path":{"rect":[338,205,116,111],"kind":"actor","art":"warrior"}},{"op":"sign","id":"trailGift","type":0,"label":"探险礼包"}],"doors":{"trailTobeach":"beach"},"dialogues":[],"background":{"src":"/legacy/world-atlas/assets/scenes/jurassicForest.jpg","width":1024,"height":645},"landings":{"beach":[619,340],"default":[563,400]}},"mirrorOasis":{"id":"mirrorOasis","name":"反转绿洲","ops":[{"op":"sign","id":"mirrorOasisOut","type":1,"label":"返回绿洲"},{"op":"sign","id":"glint100007","type":0,"label":"精灵光点 1","glint":[259,121]},{"op":"sign","id":"glint100008","type":0,"label":"精灵光点 2","glint":[61,165]},{"op":"sign","id":"glint100009","type":0,"label":"精灵光点 3","glint":[784,384]},{"op":"sign","id":"glint100010","type":0,"label":"精灵光点 4","glint":[79,342]},{"op":"sign","id":"glint100011","type":0,"label":"精灵光点 5","glint":[290,402]},{"op":"sign","id":"glint100012","type":0,"label":"精灵光点 6","glint":[605,118]}],"doors":{"mirrorOasisOut":"oasis"},"dialogues":[],"background":{"src":"/map/oasis.jpg","width":1024,"height":645,"reflected":true},"mirrorFrom":"oasis","mirrorPortal":{"id":"mirrorOasisOut","target":"oasis","rect":[365,93,82,124],"foot":[410,228],"arrival":[431,223]},"landings":{"oasis":[431,223],"default":[431,223]}},"mirrorVolcano":{"id":"mirrorVolcano","name":"反转火焰山","ops":[{"op":"sign","id":"mirrorVolcanoOut","type":1,"label":"返回火焰山"},{"op":"sign","id":"glint100013","type":0,"label":"精灵光点 1","glint":[788,393]},{"op":"sign","id":"glint100014","type":0,"label":"精灵光点 2","glint":[401,321]},{"op":"sign","id":"glint100015","type":0,"label":"精灵光点 3","glint":[642,239]},{"op":"sign","id":"glint100016","type":0,"label":"精灵光点 4","glint":[849,183]},{"op":"sign","id":"glint100017","type":0,"label":"精灵光点 5","glint":[277,187]},{"op":"sign","id":"glint100018","type":0,"label":"精灵光点 6","glint":[509,86]}],"doors":{"mirrorVolcanoOut":"volcano"},"dialogues":[],"background":{"src":"/map/volcano.jpg","width":1024,"height":645,"reflected":true},"mirrorFrom":"volcano","mirrorPortal":{"id":"mirrorVolcanoOut","target":"volcano","rect":[43,337,82,123],"foot":[87,466],"arrival":[131,363]},"landings":{"volcano":[131,363],"default":[131,363]}},"tower2F":{"id":"tower2F","name":"使命之塔二层","ops":[{"op":"sign","id":"towerMob1005","type":0,"label":"齿轮怪 Lv12","battle":1005,"art":"cog","towerRect":[266,238,82,78]},{"op":"sign","id":"towerMob1006","type":0,"label":"齿轮怪 Lv14","battle":1006,"art":"cog","towerRect":[148,376,82,78]},{"op":"sign","id":"towerMob1007","type":0,"label":"齿轮怪 Lv16","battle":1007,"art":"cog","towerRect":[505,430,82,78]},{"op":"sign","id":"towerMob1008","type":0,"label":"齿轮怪 Lv18","battle":1008,"art":"cog","towerRect":[746,252,82,78]},{"op":"sign","id":"towerMob1009","type":0,"label":"钢甲螺蛳 Lv20","battle":1009,"art":"snail","towerRect":[537,159,118,114]},{"op":"sign","id":"towerCoach","type":0,"label":"小强训练师","towerRect":[802,122,95,75]},{"op":"sign","id":"towerReturn","type":1,"label":"返回选层大厅","towerRect":[644,369,105,49],"foot":[650,350]}],"doors":{"towerReturn":"towerHall"},"dialogues":[],"landings":{"towerHall":[513,372]}},"tower3F":{"id":"tower3F","name":"使命之塔三层","ops":[{"op":"sign","id":"towerMob1010","type":0,"label":"浮石小怪 Lv22","battle":1010,"art":"basalt","towerRect":[246,142,82,78]},{"op":"sign","id":"towerMob1011","type":0,"label":"浮石小怪 Lv24","battle":1011,"art":"basalt","towerRect":[461,398,82,78]},{"op":"sign","id":"towerMob1012","type":0,"label":"浮石小怪 Lv26","battle":1012,"art":"basalt","towerRect":[210,371,82,78]},{"op":"sign","id":"towerMob1013","type":0,"label":"浮石小怪 Lv28","battle":1013,"art":"basalt","towerRect":[764,415,82,78]},{"op":"sign","id":"towerMob1014","type":0,"label":"炽焰罗刹 Lv30","battle":1014,"art":"flame","towerRect":[727,158,118,114]},{"op":"sign","id":"towerCoach","type":0,"label":"小强训练师","towerRect":[825,308,95,75]},{"op":"sign","id":"towerReturn","type":1,"label":"返回选层大厅","towerRect":[644,369,105,49],"foot":[714,379]}],"doors":{"towerReturn":"towerHall"},"dialogues":[],"landings":{"towerHall":[513,372]}},"tower4F":{"id":"tower4F","name":"使命之塔四层","ops":[{"op":"sign","id":"towerMob1015","type":0,"label":"大眼小鬼 Lv32","battle":1015,"art":"imp","towerRect":[505,254,82,78]},{"op":"sign","id":"towerMob1016","type":0,"label":"大眼小鬼 Lv34","battle":1016,"art":"imp","towerRect":[191,315,82,78]},{"op":"sign","id":"towerMob1017","type":0,"label":"大眼小鬼 Lv36","battle":1017,"art":"imp","towerRect":[235,423,82,78]},{"op":"sign","id":"towerMob1018","type":0,"label":"大眼小鬼 Lv38","battle":1018,"art":"imp","towerRect":[533,418,82,78]},{"op":"sign","id":"towerMob1019","type":0,"label":"大烟呆熊 Lv40","battle":1019,"art":"bear","towerRect":[619,232,118,114]},{"op":"sign","id":"towerCoach","type":0,"label":"小强训练师","towerRect":[765,320,95,75]},{"op":"sign","id":"towerReturn","type":1,"label":"返回选层大厅","towerRect":[644,369,105,49],"foot":[534,457]}],"doors":{"towerReturn":"towerHall"},"dialogues":[],"landings":{"towerHall":[513,372]}},"tower5F":{"id":"tower5F","name":"使命之塔五层","ops":[{"op":"sign","id":"towerMob1020","type":0,"label":"闪电怪 Lv42","battle":1020,"art":"spark","towerRect":[124,196,82,78]},{"op":"sign","id":"towerMob1021","type":0,"label":"闪电怪 Lv44","battle":1021,"art":"spark","towerRect":[212,330,82,78]},{"op":"sign","id":"towerMob1022","type":0,"label":"闪电怪 Lv46","battle":1022,"art":"spark","towerRect":[681,211,82,78]},{"op":"sign","id":"towerMob1023","type":0,"label":"闪电怪 Lv48","battle":1023,"art":"spark","towerRect":[756,364,82,78]},{"op":"sign","id":"towerMob1024","type":0,"label":"黄金鹰眼 Lv50","battle":1024,"art":"eagle","towerRect":[523,233,118,114]},{"op":"sign","id":"towerCoach","type":0,"label":"小强训练师","towerRect":[818,257,95,75]},{"op":"sign","id":"towerReturn","type":1,"label":"返回选层大厅","towerRect":[644,369,105,49],"foot":[416,443]}],"doors":{"towerReturn":"towerHall"},"dialogues":[],"landings":{"towerHall":[513,372]}},"tower6F":{"id":"tower6F","name":"使命之塔六层","ops":[{"op":"sign","id":"towerMob1025","type":0,"label":"利齿书怪 Lv52","battle":1025,"art":"book","towerRect":[261,264,82,78]},{"op":"sign","id":"towerMob1026","type":0,"label":"利齿书怪 Lv54","battle":1026,"art":"book","towerRect":[435,429,82,78]},{"op":"sign","id":"towerMob1027","type":0,"label":"利齿书怪 Lv56","battle":1027,"art":"book","towerRect":[143,364,82,78]},{"op":"sign","id":"towerMob1028","type":0,"label":"利齿书怪 Lv58","battle":1028,"art":"book","towerRect":[277,431,82,78]},{"op":"sign","id":"towerMob1029","type":0,"label":"百变小丑 Lv60","battle":1029,"art":"clown","towerRect":[553,227,118,114]},{"op":"sign","id":"towerCoach","type":0,"label":"小强训练师","towerRect":[785,342,95,75]},{"op":"sign","id":"towerReturn","type":1,"label":"返回选层大厅","towerRect":[644,369,105,49],"foot":[546,460]}],"doors":{"towerReturn":"towerHall"},"dialogues":[],"landings":{"towerHall":[513,372]}},"tower7F":{"id":"tower7F","name":"使命之塔七层","ops":[{"op":"sign","id":"towerMob1030","type":0,"label":"圣棋怪 Lv62","battle":1030,"art":"bishop","towerRect":[231,232,82,78]},{"op":"sign","id":"towerMob1031","type":0,"label":"圣棋怪 Lv64","battle":1031,"art":"bishop","towerRect":[239,335,82,78]},{"op":"sign","id":"towerMob1032","type":0,"label":"圣棋怪 Lv66","battle":1032,"art":"bishop","towerRect":[121,395,82,78]},{"op":"sign","id":"towerMob1033","type":0,"label":"圣棋怪 Lv68","battle":1033,"art":"bishop","towerRect":[707,430,82,78]},{"op":"sign","id":"towerMob1034","type":0,"label":"利刃将军 Lv70","battle":1034,"art":"general","towerRect":[599,193,118,114]},{"op":"sign","id":"towerCoach","type":0,"label":"小强训练师","towerRect":[832,129,95,75]},{"op":"sign","id":"towerReturn","type":1,"label":"返回选层大厅","towerRect":[644,369,105,49],"foot":[566,443]}],"doors":{"towerReturn":"towerHall"},"dialogues":[],"landings":{"towerHall":[513,372]}},"tower8F":{"id":"tower8F","name":"使命之塔八层","ops":[{"op":"sign","id":"towerMob1035","type":0,"label":"猫头客 Lv72","battle":1035,"art":"owl","towerRect":[220,300,82,78]},{"op":"sign","id":"towerMob1036","type":0,"label":"猫头客 Lv74","battle":1036,"art":"owl","towerRect":[463,396,82,78]},{"op":"sign","id":"towerMob1037","type":0,"label":"猫头客 Lv76","battle":1037,"art":"owl","towerRect":[168,415,82,78]},{"op":"sign","id":"towerMob1038","type":0,"label":"猫头客 Lv78","battle":1038,"art":"owl","towerRect":[763,412,82,78]},{"op":"sign","id":"towerMob1039","type":0,"label":"黑龙骑士 Lv80","battle":1039,"art":"knight","towerRect":[600,201,118,114]},{"op":"sign","id":"towerCoach","type":0,"label":"小强训练师","towerRect":[790,278,95,75]},{"op":"sign","id":"towerReturn","type":1,"label":"返回选层大厅","towerRect":[644,369,105,49],"foot":[633,445]}],"doors":{"towerReturn":"towerHall"},"dialogues":[],"landings":{"towerHall":[513,372]}},"tower9F":{"id":"tower9F","name":"使命之塔九层","ops":[{"op":"sign","id":"towerMob1040","type":0,"label":"兔子怪怪 Lv82","battle":1040,"art":"bunny","towerRect":[129,271,82,78]},{"op":"sign","id":"towerMob1041","type":0,"label":"兔子怪怪 Lv84","battle":1041,"art":"bunny","towerRect":[446,395,82,78]},{"op":"sign","id":"towerMob1042","type":0,"label":"兔子怪怪 Lv86","battle":1042,"art":"bunny","towerRect":[230,399,82,78]},{"op":"sign","id":"towerMob1043","type":0,"label":"兔子怪怪 Lv88","battle":1043,"art":"bunny","towerRect":[755,417,82,78]},{"op":"sign","id":"towerMob1044","type":0,"label":"白面赤狐 Lv90","battle":1044,"art":"fox","towerRect":[640,185,118,114]},{"op":"sign","id":"towerCoach","type":0,"label":"小强训练师","towerRect":[810,287,95,75]},{"op":"sign","id":"towerReturn","type":1,"label":"返回选层大厅","towerRect":[644,369,105,49],"foot":[647,417]}],"doors":{"towerReturn":"towerHall"},"dialogues":[],"landings":{"towerHall":[513,372]}},"mirrorWest":{"id":"mirrorWest","name":"反转城西","ops":[{"op":"sign","id":"mirrorWestOut","type":1,"label":"返回巴拉布城西"},{"op":"sign","id":"glintecho1036","type":0,"label":"精灵光点 1","glint":[588,219]}],"doors":{"mirrorWestOut":"3"},"dialogues":[],"background":{"src":"/map/3.jpg","width":1024,"height":645,"reflected":true},"mirrorFrom":"3","mirrorPortal":{"id":"mirrorWestOut","target":"3","rect":[718,295,80,137],"foot":[758,437],"arrival":[270,460],"asset":"/legacy/UI/mirror-portal-v1.png"},"landings":{"3":[270,460],"default":[270,460]}},"mirrorPark":{"id":"mirrorPark","name":"反转BOX乐园","ops":[{"op":"sign","id":"mirrorParkOut","type":1,"label":"返回BOX乐园"},{"op":"sign","id":"glintecho1037","type":0,"label":"精灵光点 1","glint":[324,313]}],"doors":{"mirrorParkOut":"2"},"dialogues":[],"background":{"src":"/map/2.jpg","width":1024,"height":645,"reflected":true},"mirrorFrom":"2","mirrorPortal":{"id":"mirrorParkOut","target":"2","rect":[587,259,80,137],"foot":[627,401],"arrival":[546,369],"asset":"/legacy/UI/mirror-portal-v1.png"},"landings":{"2":[546,369],"default":[546,369]}},"mirrorEast":{"id":"mirrorEast","name":"反转城东","ops":[{"op":"sign","id":"mirrorEastOut","type":1,"label":"返回巴拉布城东"},{"op":"sign","id":"glintecho1038","type":0,"label":"精灵光点 1","glint":[729,250]}],"doors":{"mirrorEastOut":"4"},"dialogues":[],"background":{"src":"/map/4.jpg","width":1024,"height":645,"reflected":true},"mirrorFrom":"4","mirrorPortal":{"id":"mirrorEastOut","target":"4","rect":[346,346,80,137],"foot":[386,488],"arrival":[456,337],"asset":"/legacy/UI/mirror-portal-v1.png"},"landings":{"4":[456,337],"default":[456,337]}},"spriteTrial":{"id":"spriteTrial","name":"精灵试炼场","sourceId":"1047","sanctuary":true,"ops":[{"op":"sign","id":"spriteTrialHome","type":1,"label":"回精灵小屋","shrine":"exit","rect":[818,172,165,47],"foot":[200,317]},{"op":"sign","id":"trialEggs","type":0,"label":"精灵蛋商店","shrine":"shop","rect":[821,95,164,58]},{"op":"sign","id":"spriteTrialGate0","type":1,"label":"炎王殿","shrine":"gate","rect":[66,174,138,138],"foot":[135,325]},{"op":"sign","id":"spriteTrialGate1","type":1,"label":"水神宫","shrine":"gate","rect":[232,174,138,138],"foot":[301,325]},{"op":"sign","id":"spriteTrialGate2","type":1,"label":"木皇宫","shrine":"gate","rect":[496,174,138,138],"foot":[565,325]},{"op":"sign","id":"spriteTrialGate3","type":1,"label":"雷神殿","shrine":"gate","rect":[662,174,138,138],"foot":[731,325]},{"op":"sign","id":"trialRescue","type":1,"label":"营救米诺","shrine":"cave","rect":[802,441,159,59],"foot":[786,481]},{"op":"sign","id":"spriteTrialFight","type":0,"label":"试炼种子娃娃","shrine":"boss","rect":[416,268,142,129],"actor":"seedBaby"}],"doors":{"spriteTrialHome":"spiritRoom","spriteTrialGate0":"trialFire","spriteTrialGate1":"trialWater","spriteTrialGate2":"trialWood","spriteTrialGate3":"trialThunder","trialRescue":"trialCave"},"dialogues":[],"background":{"src":"/map/restored/spriteTrial-v1.svg","width":1024,"height":645},"landings":{"default":[338,432]},"xmlArrival":[468,475]},"trialFire":{"id":"trialFire","name":"炎王殿","sourceId":"1048","sanctuary":true,"ops":[{"op":"sign","id":"trialFireHome","type":1,"label":"回精灵小屋","shrine":"exit","rect":[586,366,145,50],"foot":[564,462]},{"op":"sign","id":"trialFireHall","type":1,"label":"试炼场","shrine":"road","rect":[49,86,119,49],"foot":[113,174]},{"op":"sign","id":"trialFireCave","type":1,"label":"营救米诺","shrine":"cave","rect":[181,86,137,49],"foot":[247,174]},{"op":"sign","id":"trialFireFight","type":0,"label":"炎王使者","shrine":"boss","rect":[383,200,188,174],"actor":"numbMonkey"}],"doors":{"trialFireHome":"spiritRoom","trialFireHall":"spriteTrial","trialFireCave":"trialCave"},"dialogues":[],"background":{"src":"/map/restored/trialFire-v1.svg","width":1024,"height":645},"landings":{"default":[349,442]},"mark":"火","weak":"水","xmlArrival":[530,440]},"trialWater":{"id":"trialWater","name":"水神宫","sourceId":"1049","sanctuary":true,"ops":[{"op":"sign","id":"trialWaterHome","type":1,"label":"回精灵小屋","shrine":"exit","rect":[12,292,145,50],"foot":[88,389]},{"op":"sign","id":"trialWaterHall","type":1,"label":"试炼场","shrine":"road","rect":[49,86,119,49],"foot":[113,174]},{"op":"sign","id":"trialWaterCave","type":1,"label":"营救米诺","shrine":"cave","rect":[181,86,137,49],"foot":[247,174]},{"op":"sign","id":"trialWaterFight","type":0,"label":"水神使者","shrine":"boss","rect":[383,200,188,174],"actor":"dropBaby"}],"doors":{"trialWaterHome":"spiritRoom","trialWaterHall":"spriteTrial","trialWaterCave":"trialCave"},"dialogues":[],"background":{"src":"/map/restored/trialWater-v1.svg","width":1024,"height":645},"landings":{"default":[278,426]},"mark":"水","weak":"雷","xmlArrival":[85,456]},"trialWood":{"id":"trialWood","name":"木皇宫","sourceId":"1050","sanctuary":true,"ops":[{"op":"sign","id":"trialWoodHome","type":1,"label":"回精灵小屋","shrine":"exit","rect":[714,281,145,50],"foot":[654,366]},{"op":"sign","id":"trialWoodHall","type":1,"label":"试炼场","shrine":"road","rect":[49,86,119,49],"foot":[113,174]},{"op":"sign","id":"trialWoodCave","type":1,"label":"营救米诺","shrine":"cave","rect":[181,86,137,49],"foot":[247,174]},{"op":"sign","id":"trialWoodFight","type":0,"label":"木皇使者","shrine":"boss","rect":[383,200,188,174],"actor":"seedBaby"}],"doors":{"trialWoodHome":"spiritRoom","trialWoodHall":"spriteTrial","trialWoodCave":"trialCave"},"dialogues":[],"background":{"src":"/map/restored/trialWood-v1.svg","width":1024,"height":645},"landings":{"default":[668,411]},"mark":"木","weak":"火","xmlArrival":[664,373]},"trialThunder":{"id":"trialThunder","name":"雷神殿","sourceId":"1051","sanctuary":true,"ops":[{"op":"sign","id":"trialThunderHome","type":1,"label":"回精灵小屋","shrine":"exit","rect":[849,120,145,50],"foot":[833,361]},{"op":"sign","id":"trialThunderHall","type":1,"label":"试炼场","shrine":"road","rect":[49,86,119,49],"foot":[113,174]},{"op":"sign","id":"trialThunderCave","type":1,"label":"营救米诺","shrine":"cave","rect":[181,86,137,49],"foot":[247,174]},{"op":"sign","id":"trialThunderFight","type":0,"label":"雷神使者","shrine":"boss","rect":[383,200,188,174],"actor":"thunderMice"}],"doors":{"trialThunderHome":"spiritRoom","trialThunderHall":"spriteTrial","trialThunderCave":"trialCave"},"dialogues":[],"background":{"src":"/map/restored/trialThunder-v1.svg","width":1024,"height":645},"landings":{"default":[684,405]},"mark":"雷","weak":"木","xmlArrival":[800,190]},"trialCave":{"id":"trialCave","name":"神秘山洞","sourceId":"1052","sanctuary":true,"ops":[{"op":"sign","id":"trialCaveHome","type":1,"label":"回精灵小屋","shrine":"exit","rect":[596,72,150,44],"foot":[560,104]},{"op":"sign","id":"trialCaveGate0","type":1,"label":"炎王殿","shrine":"gate","rect":[81,224,138,138],"foot":[150,375]},{"op":"sign","id":"trialCaveGate1","type":1,"label":"水神宫","shrine":"gate","rect":[259,224,138,138],"foot":[328,375]},{"op":"sign","id":"trialCaveGate2","type":1,"label":"木皇宫","shrine":"gate","rect":[603,224,138,138],"foot":[672,375]},{"op":"sign","id":"trialCaveGate3","type":1,"label":"雷神殿","shrine":"gate","rect":[785,224,138,138],"foot":[854,375]},{"op":"sign","id":"freeMino","type":0,"label":"营救米诺","shrine":"mino","rect":[422,193,179,209]}],"doors":{"trialCaveHome":"spiritRoom","trialCaveGate0":"trialFire","trialCaveGate1":"trialWater","trialCaveGate2":"trialWood","trialCaveGate3":"trialThunder"},"dialogues":[],"background":{"src":"/map/restored/trialCave-v1.svg","width":1024,"height":645},"landings":{"default":[340,444]},"xmlArrival":[530,117]},"dragonTent":{"id":"dragonTent","name":"龙队帐篷","ops":[{"op":"sign","id":"rallyDragon","type":0,"label":"冰块仓库","rally":[78,252,199,162]},{"op":"sign","id":"dragonBook","type":0,"label":"龙队宝典","rally":[743,246,199,175]},{"op":"sign","id":"dragonOut","type":1,"label":"回盒子广场","rally":[437,473,272,69],"foot":[512,507]},{"op":"sign","type":0,"id":"dragonCenter","label":"能量中心","energy":[608,342,128,101]}],"doors":{"dragonOut":"square"},"dialogues":[],"landings":{"square":[348,337]}},"tigerTent":{"id":"tigerTent","name":"虎队帐篷","ops":[{"op":"sign","id":"rallyTiger","type":0,"label":"木头仓库","rally":[78,252,199,162]},{"op":"sign","id":"tigerBook","type":0,"label":"虎队宝典","rally":[743,246,199,175]},{"op":"sign","id":"tigerOut","type":1,"label":"回盒子广场","rally":[437,473,272,69],"foot":[512,507]},{"op":"sign","type":0,"id":"tigerCenter","label":"能量中心","energy":[608,342,128,101]}],"doors":{"tigerOut":"square"},"dialogues":[],"landings":{"square":[524,338]}},"lightyear":{"id":"lightyear","name":"不死光年","ops":[{"op":"sign","id":"starLens","type":0,"label":"寻星镜","path":{"rect":[83,91,183,191],"kind":"light"}},{"op":"sign","id":"starChimes","type":0,"label":"鸟语铃","path":{"rect":[769,83,160,204],"kind":"light"}},{"op":"sign","id":"starLetter","type":0,"label":"爷爷的信","path":{"rect":[749,363,154,155],"kind":"light"}},{"op":"sign","id":"starGate","type":0,"label":"星光之门","path":{"rect":[423,73,184,175],"kind":"light"}},{"op":"sign","id":"starBook","type":1,"label":"回盒子书屋","path":{"rect":[89,373,169,137],"kind":"light","foot":[254,485]}}],"doors":{"starBook":"book"},"dialogues":[],"background":{"src":"/map/restored/lightyear-v1.svg","width":1024,"height":645},"landings":{"default":[400,300]}},"mosNest":{"id":"mosNest","name":"巨蚊兽巢穴","ops":[{"op":"sign","id":"mosBank","type":1,"label":"回土鱼沟","path":{"rect":[29,457,124,78],"kind":"mosBack","foot":[184,501]}},{"op":"sign","id":"gatemos01","type":1,"label":"1号巨蚊洞","path":{"rect":[55,99,143,137],"kind":"mosArch","foot":[204,510]}},{"op":"sign","id":"gatemos02","type":1,"label":"2号巨蚊洞","path":{"rect":[209,99,143,137],"kind":"mosArch","foot":[338,510]}},{"op":"sign","id":"gatemos03","type":1,"label":"3号巨蚊洞","path":{"rect":[363,99,143,137],"kind":"mosArch","foot":[472,510]}},{"op":"sign","id":"gatemos04","type":1,"label":"4号巨蚊洞","path":{"rect":[517,99,143,137],"kind":"mosArch","foot":[606,510]}},{"op":"sign","id":"gatemos05","type":1,"label":"5号巨蚊洞","path":{"rect":[671,99,143,137],"kind":"mosArch","foot":[740,510]}},{"op":"sign","id":"gatemos06","type":1,"label":"6号巨蚊洞","path":{"rect":[825,99,143,137],"kind":"mosArch","foot":[874,510]}},{"op":"sign","id":"gatemos07","type":1,"label":"7号巨蚊洞","path":{"rect":[55,272,143,137],"kind":"mosArch","foot":[204,494]}},{"op":"sign","id":"gatemos08","type":1,"label":"8号巨蚊洞","path":{"rect":[209,272,143,137],"kind":"mosArch","foot":[338,494]}},{"op":"sign","id":"gatemos09","type":1,"label":"9号巨蚊洞","path":{"rect":[363,272,143,137],"kind":"mosArch","foot":[472,494]}},{"op":"sign","id":"gatemos10","type":1,"label":"10号巨蚊洞","path":{"rect":[517,272,143,137],"kind":"mosArch","foot":[606,494]}},{"op":"sign","id":"gatemos11","type":1,"label":"11号巨蚊洞","path":{"rect":[671,272,143,137],"kind":"mosArch","foot":[740,494]}},{"op":"sign","id":"gatemos12","type":1,"label":"12号巨蚊洞","path":{"rect":[825,272,143,137],"kind":"mosArch","foot":[874,494]}},{"op":"sign","id":"mosPeak","type":1,"label":"回火焰山","path":{"rect":[893,431,124,78],"kind":"mosBack","foot":[864,507]}}],"doors":{"mosBank":"ditch","gatemos01":"mos01","gatemos02":"mos02","gatemos03":"mos03","gatemos04":"mos04","gatemos05":"mos05","gatemos06":"mos06","gatemos07":"mos07","gatemos08":"mos08","gatemos09":"mos09","gatemos10":"mos10","gatemos11":"mos11","gatemos12":"mos12","mosPeak":"volcano"},"dialogues":[],"background":{"src":"/map/restored/mos-nest-v1.svg","width":1024,"height":645},"landings":{"default":[515,499],"mos01":[204,510],"mos02":[338,510],"mos03":[472,510],"mos04":[606,510],"mos05":[740,510],"mos06":[874,510],"mos07":[204,494],"mos08":[338,494],"mos09":[472,494],"mos10":[606,494],"mos11":[740,494],"mos12":[874,494],"ditch":[515,499],"volcano":[683,501]}},"mos01":{"id":"mos01","name":"1号巨蚊洞","ops":[{"op":"sign","id":"mosExit","type":1,"label":"回巢穴选洞","path":{"rect":[775,254,161,122],"kind":"mosBack","foot":[820,397]}}],"doors":{"mosExit":"mosNest"},"dialogues":[],"background":{"src":"/map/restored/mos-den-v1.svg","width":1024,"height":645},"landings":{"default":[808,503],"mosNest":[808,503]}},"mos02":{"id":"mos02","name":"2号巨蚊洞","ops":[{"op":"sign","id":"mosExit","type":1,"label":"回巢穴选洞","path":{"rect":[775,254,161,122],"kind":"mosBack","foot":[820,397]}}],"doors":{"mosExit":"mosNest"},"dialogues":[],"background":{"src":"/map/restored/mos-den-v1.svg","width":1024,"height":645},"landings":{"default":[808,503],"mosNest":[808,503]}},"mos03":{"id":"mos03","name":"3号巨蚊洞","ops":[{"op":"sign","id":"mosExit","type":1,"label":"回巢穴选洞","path":{"rect":[775,254,161,122],"kind":"mosBack","foot":[820,397]}}],"doors":{"mosExit":"mosNest"},"dialogues":[],"background":{"src":"/map/restored/mos-den-v1.svg","width":1024,"height":645},"landings":{"default":[808,503],"mosNest":[808,503]}},"mos04":{"id":"mos04","name":"4号巨蚊洞","ops":[{"op":"sign","id":"mosExit","type":1,"label":"回巢穴选洞","path":{"rect":[775,254,161,122],"kind":"mosBack","foot":[820,397]}}],"doors":{"mosExit":"mosNest"},"dialogues":[],"background":{"src":"/map/restored/mos-den-v1.svg","width":1024,"height":645},"landings":{"default":[808,503],"mosNest":[808,503]}},"mos05":{"id":"mos05","name":"5号巨蚊洞","ops":[{"op":"sign","id":"mosExit","type":1,"label":"回巢穴选洞","path":{"rect":[775,254,161,122],"kind":"mosBack","foot":[820,397]}}],"doors":{"mosExit":"mosNest"},"dialogues":[],"background":{"src":"/map/restored/mos-den-v1.svg","width":1024,"height":645},"landings":{"default":[808,503],"mosNest":[808,503]}},"mos06":{"id":"mos06","name":"6号巨蚊洞","ops":[{"op":"sign","id":"mosExit","type":1,"label":"回巢穴选洞","path":{"rect":[775,254,161,122],"kind":"mosBack","foot":[820,397]}}],"doors":{"mosExit":"mosNest"},"dialogues":[],"background":{"src":"/map/restored/mos-den-v1.svg","width":1024,"height":645},"landings":{"default":[808,503],"mosNest":[808,503]}},"mos07":{"id":"mos07","name":"7号巨蚊洞","ops":[{"op":"sign","id":"mosExit","type":1,"label":"回巢穴选洞","path":{"rect":[775,254,161,122],"kind":"mosBack","foot":[820,397]}}],"doors":{"mosExit":"mosNest"},"dialogues":[],"background":{"src":"/map/restored/mos-den-v1.svg","width":1024,"height":645},"landings":{"default":[808,503],"mosNest":[808,503]}},"mos08":{"id":"mos08","name":"8号巨蚊洞","ops":[{"op":"sign","id":"mosExit","type":1,"label":"回巢穴选洞","path":{"rect":[775,254,161,122],"kind":"mosBack","foot":[820,397]}}],"doors":{"mosExit":"mosNest"},"dialogues":[],"background":{"src":"/map/restored/mos-den-v1.svg","width":1024,"height":645},"landings":{"default":[808,503],"mosNest":[808,503]}},"mos09":{"id":"mos09","name":"9号巨蚊洞","ops":[{"op":"sign","id":"mosExit","type":1,"label":"回巢穴选洞","path":{"rect":[775,254,161,122],"kind":"mosBack","foot":[820,397]}}],"doors":{"mosExit":"mosNest"},"dialogues":[],"background":{"src":"/map/restored/mos-den-v1.svg","width":1024,"height":645},"landings":{"default":[808,503],"mosNest":[808,503]}},"mos10":{"id":"mos10","name":"10号巨蚊洞","ops":[{"op":"sign","id":"mosExit","type":1,"label":"回巢穴选洞","path":{"rect":[775,254,161,122],"kind":"mosBack","foot":[820,397]}}],"doors":{"mosExit":"mosNest"},"dialogues":[],"background":{"src":"/map/restored/mos-den-v1.svg","width":1024,"height":645},"landings":{"default":[808,503],"mosNest":[808,503]}},"mos11":{"id":"mos11","name":"11号巨蚊洞","ops":[{"op":"sign","id":"mosExit","type":1,"label":"回巢穴选洞","path":{"rect":[775,254,161,122],"kind":"mosBack","foot":[820,397]}}],"doors":{"mosExit":"mosNest"},"dialogues":[],"background":{"src":"/map/restored/mos-den-v1.svg","width":1024,"height":645},"landings":{"default":[808,503],"mosNest":[808,503]}},"mos12":{"id":"mos12","name":"12号巨蚊洞","ops":[{"op":"sign","id":"mosExit","type":1,"label":"回巢穴选洞","path":{"rect":[775,254,161,122],"kind":"mosBack","foot":[820,397]}}],"doors":{"mosExit":"mosNest"},"dialogues":[],"background":{"src":"/map/restored/mos-den-v1.svg","width":1024,"height":645},"landings":{"default":[808,503],"mosNest":[808,503]}},"hmos":{"id":"hmos","name":"堂巨蚊洞","ops":[{"op":"sign","id":"hallDenOut","type":1,"label":"回堂驻地","path":{"rect":[775,254,161,122],"foot":[820,397],"kind":"mosBack"}}],"doors":{"hallDenOut":"tang"},"dialogues":[],"background":{"src":"/map/restored/mos-den-v1.svg","width":1024,"height":645},"landings":{"default":[808,503],"tang":[808,503]}}};
  let current = 'coffee2', previousPublic = 'coffee2', hotspotHandler = null;
  const get = id => document.getElementById(id);
  // 城西原任务、码头和海滩补给共用商人。统一按服务器的北京时间换摊，
  // 不在的两处保留寄售箱；只更换外观，不重建房间、航程或交易窗口。
  // Use a separate story sign. The real merchant, missions and doors remain usable.
  const potionPlaces={3:[515,288,72,76],4:[522,318,72,76],matou:[455,301,72,76],oasis:[547,233,72,76],square:[437,300,72,76]};
  const potionRoutes={
    shadow:{name:'黑衣人的阴谋',rooms:['3','3','4','4','matou','matou'],spots:['路易88','追黑影','听争吵','问去向','找脚印','黑衣人']},
    tiny:{name:'迷你小绿仙',rooms:['4','4','4','oasis','oasis'],spots:['找米诺','量一量','带小绿仙','试身手','停战救助']},
    remedy:{name:'特别的交易',rooms:['square','matou','3','matou','matou','matou','matou'],
     spots:['商量办法','贴海报','找买家','升空了','交解药','换解药','救小绿仙']}
  };
  function potionClue(stories){
    for(const [story,chapter] of Object.entries(potionRoutes)){
      const step=stories?.[story]?.step??0;
      if(!Number.isSafeInteger(step)||step<0||step>chapter.rooms.length)return null;
      if(step<chapter.rooms.length)return {story,room:chapter.rooms[step],caption:chapter.spots[step]};
    }
    return null;
  }
  for(const [room,rect] of Object.entries(potionPlaces)){
    SCENES[room].ops.push({op:'sign',id:'potionClue',type:0,label:'精灵药水手记',summer:'potion',rect});
  }
  // Five public encounters. Planet 1068 is inside area 9.
  const castlePlaces={'1':[408,297,99,91],boxSchool:[151,338,98,98],illusionSwamp:[168,363,98,98],
    gravelDesert:[589,368,98,98],deepSea:[678,353,98,98],jurassicForest:[249,347,98,98]};
  for(const [room,rect] of Object.entries(castlePlaces)){
    SCENES[room].ops.push({op:'sign',type:0,rect,id:room==='1'?'castleGate':'castleBook',label:room==='1'?'幽灵古堡':'利齿书怪'});
  }
  SCENES['2'].ops.push({op:'sign',id:'boxRecord',type:0,label:'乐翻翻',rect:[592,363,112,88]});
  SCENES['1'].ops.push({op:'sign',id:'scienceDesk',type:0,label:'科普周',rect:[509,306,76,81]});
  SCENES.pyramid.ops.push({op:'sign',id:'ringIdol',type:0,label:'蛇冠人像 · 寻找魔戒',rect:[621,153,111,169]});
  const decemberDesks={square:[332,424,90,82],'1':[437,395,76,77],book:[645,341,90,82],snowMount:[572,322,90,82]};
  for(const [room,rect] of Object.entries(decemberDesks)){
    const label=room==='snowMount'?'雪山留印':room==='square'?'周末日程':'周末问答';
    SCENES[room].ops.push({op:'sign',type:0,id:'weekendDesk',label,rect});
  }
  const counters={'3':'lu88West',matou:'lu88Pier',beach:'lu88Beach'};
  function updateMerchant(time){
    const el=get(counters[current]);
    if(!el)return;
    const shop=['3','matou','beach'][Math.floor((time+28800000)/86400000)%3];
    const away=current!==shop;
    if(away)el.classList.add('lu-trunk');else el.classList.remove('lu-trunk');
    const label=away?'路易88的寄售箱':'路易88';
    el.setAttribute('aria-label',label);el.dataset.label=el.data_title=label;
    el.dataset.destination=sceneName(shop);
    const tag=el.querySelector('.npcSceneName');
    if(tag)tag.textContent=away?'寄售箱':'路易88';
  }
  const emitHotspot = (id, label, detail) => {
    const fn = hotspotHandler || window.onSceneHotspot;
    if (typeof fn === 'function') fn(id, label, detail);
    window.dispatchEvent(new CustomEvent('box:hotspot', {detail:{id,label,...detail}}));
  };
  function sceneName(id) {
    const s=SCENES[id]; return s ? s.name : id;
  }
  function hideSceneTooltip() {
    get('sceneTooltip')?.remove();
  }
  function showSceneTooltip(event, label) {
    hideSceneTooltip();
    if (!label || event.pointerType==='touch') return;
    const container=get('mapContainer'), rect=container.getBoundingClientRect();
    const tooltip=document.createElement('div');
    tooltip.id='sceneTooltip';tooltip.className='titleClass';
    tooltip.setAttribute('role','tooltip');tooltip.textContent=label;
    container.appendChild(tooltip);
    // Use scene coordinates so shell zoom/fullscreen preserves the original cursor offset.
    const x=(event.clientX-rect.left)*container.offsetWidth/rect.width;
    const y=(event.clientY-rect.top)*container.offsetHeight/rect.height;
    tooltip.style.left=Math.max(3,Math.min(x-10,container.clientWidth-tooltip.offsetWidth-3))+'px';
    tooltip.style.top=Math.max(0,y-30)+'px';
  }
  window.addEventListener('blur',hideSceneTooltip);
  function npcDetail(scene, el, label) {
    let dialogue=scene.dialogues.find(d=>d.name===label);
    if (!dialogue) {
      const portraitMap={stationMaster:'烦不怕','npc-fireworks':'路过的小盒子',niannian:'年年和阿岁',coder:'雪莉（Sherry）',baoyilong:'包一笼',shopkeeper:'淘店长',kela:'克拉妈妈',gourmand:'食神奶奶',pandaGod:'Panda神',trainer:'小强训练师','npc-boboleft':'BOBO左','npc-boboright':'BOBO右',parkSnack:'奶泡泡',towerBoss1:'护目战神',treeM1:'小树怪',treeM2:'小树怪',treeM3:'小树怪',treeM4:'小树怪','npc-sesame':'坏芝麻',zyn:'ZYN'};
      dialogue=scene.dialogues.find(d=>d.name===portraitMap[el]);
    }
    return {scene:scene.id,element:el,dialogue};
  }

  // 键盘触发的 click 没有鼠标坐标。没有专用落脚点的门，用门底部在
  // 1024×630 画布内的投影，不能把 (0, 0) 当作要走的地方。
  function doorwayFoot(el,container){
    const rect=el.getBoundingClientRect?.(),box=container.getBoundingClientRect?.();
    if(!rect||!(box?.width>0&&box.height>0))return [512,430];
    const x=(rect.left+rect.width/2-box.left)*1024/box.width;
    const y=(rect.top+rect.height-box.top)*630/box.height;
    return Number.isFinite(x+y)?[Math.round(Math.max(25,Math.min(999,x))),Math.round(Math.max(160,Math.min(555,y)))]:[512,430];
  }
  const staticSign=id=>id.startsWith('wall-')||['doorNo','doorNoE','garageData','cafe2-handrail','fwContainer'].includes(id);
  const actionNames={meditationRoomData:'我的昆塔',frogJump2:'蛤蟆跳绳',farmData:'种子仓库',homeDecoration:'装扮小家',dadaMin:'查看航线',zyn:'ZYN'};
  // Only known image-backed actors use alpha masks. Door hit areas remain whole.
  // Masks are local, bounded, and never defer or replay a player's interaction.
  let hitEpoch=0,hitSlots=[];
  function clearNpcMasks(){
    ++hitEpoch;
    for(const slot of hitSlots){slot.active=false;for(const mask of slot.masks.values()){if(mask.image){mask.image.onload=null;mask.image.onerror=null;}mask.alpha=null;}}
    hitSlots=[];
  }
  function npcImageUrl(raw){
    try{
      const url=new URL(raw,document.baseURI);
      if(url.origin!==location.origin||url.search||url.hash)return null;
      return /^\/legacy\/map\/npc\/.+\.(?:png|svg|webp|jpe?g)$/i.test(url.pathname)||url.pathname==='/legacy/life/farm-merchants.png'||['/legacy/world-atlas/assets/characters/baobaotu.png','/legacy/world-atlas/assets/characters/zuozuo.png','/legacy/world-atlas/assets/characters/qiangqiang-classic.png'].includes(url.pathname)?url.href:null;
    }catch{return null;}
  }
  function backgroundUrl(style){
    const value=style.backgroundImage||'',match=/^url\(["']?([^"')]+)["']?\)$/.exec(value);
    return match&&npcImageUrl(match[1]);
  }
  function maskFor(slot,url){
    if(slot.masks.has(url))return slot.masks.get(url);
    const mask={alpha:null,width:0,height:0,image:null};slot.masks.set(url,mask);
    if(typeof Image!=='function')return mask;
    const image=new Image();mask.image=image;
    image.onload=()=>{
      if(!slot.active||slot.epoch!==hitEpoch||!slot.el.isConnected||current!==slot.scene)return;
      const width=image.naturalWidth,height=image.naturalHeight;
      if(!width||!height||width*height>4194304)return;
      try{
        const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return;
        ctx.drawImage(image,0,0);const rgba=ctx.getImageData(0,0,width,height).data,alpha=new Uint8Array(width*height);
        for(let i=0;i<alpha.length;i++)alpha[i]=rgba[i*4+3];
        if(slot.active&&slot.epoch===hitEpoch&&slot.el.isConnected&&current===slot.scene){mask.width=width;mask.height=height;mask.alpha=alpha;}
      }catch{/* Unavailable or tainted pixels keep the full target usable. */}
      image.onload=null;image.onerror=null;mask.image=null;
    };
    image.onerror=()=>{image.onload=null;image.onerror=null;mask.image=null;};image.src=url;return mask;
  }
  function localPoint(el,event){
    const rect=el.getBoundingClientRect(),width=el.offsetWidth,height=el.offsetHeight;
    if(!rect.width||!rect.height||!width||!height)return null;
    const transform=getComputedStyle(el).transform;
    if(transform&&transform!=='none'){
      const m=/^matrix\(([^)]+)\)$/.exec(transform),values=m&&m[1].split(',').map(Number);
      if(!values||values.length!==6||Math.abs(values[1])>.0001||Math.abs(values[2])>.0001||values[0]<=0||values[3]<=0)return null;
    }
    return {x:(event.clientX-rect.left)*width/rect.width,y:(event.clientY-rect.top)*height/rect.height,width,height};
  }
  function imageSize(value,width,height,naturalWidth,naturalHeight){
    if(value==='contain'||value==='cover'){
      const scale=Math[value==='contain'?'min':'max'](width/naturalWidth,height/naturalHeight);
      return [naturalWidth*scale,naturalHeight*scale];
    }
    const parts=(value||'auto').trim().split(/\s+/);if(parts.length>2)return null;
    function length(token,total){if(!token||token==='auto')return null;if(/^-?[\d.]+%$/.test(token))return parseFloat(token)*total/100;if(/^-?[\d.]+px$/.test(token))return parseFloat(token);return NaN;}
    let w=length(parts[0],width),h=length(parts[1],height);
    if(Number.isNaN(w)||Number.isNaN(h))return null;
    if(w===null&&h===null){w=naturalWidth;h=naturalHeight;}
    else if(w===null)w=h*naturalWidth/naturalHeight;
    else if(h===null)h=w*naturalHeight/naturalWidth;
    return w>0&&h>0?[w,h]:null;
  }
  function imagePosition(value,available){
    if(value==='left'||value==='top')return 0;
    if(value==='center')return available/2;
    if(value==='right'||value==='bottom')return available;
    if(/^-?[\d.]+%$/.test(value))return parseFloat(value)*available/100;
    if(/^-?[\d.]+px$/.test(value))return parseFloat(value);
    return null;
  }
  function alphaAt(slot,el,url,event,background,pseudo){
    const mask=maskFor(slot,url);if(!mask.alpha)return null;
    const p=localPoint(el,event);if(!p)return null;
    const style=getComputedStyle(el,pseudo);
    if(pseudo){
      const width=parseFloat(style.width),height=parseFloat(style.height);
      if(!(width>0&&height>0)||style.transform&&style.transform!=='none')return null;
      const left=parseFloat(style.left),top=parseFloat(style.top),right=parseFloat(style.right),bottom=parseFloat(style.bottom);
      const x=Number.isFinite(left)?left:Number.isFinite(right)?p.width-right-width:null;
      const y=Number.isFinite(top)?top:Number.isFinite(bottom)?p.height-bottom-height:null;
      if(x===null||y===null)return null;
      p.x-=x;p.y-=y;p.width=width;p.height=height;
    }
    if(p.x<0||p.y<0||p.x>=p.width||p.y>=p.height)return false;
    if(!background){
      if((style.objectFit||'fill')==='fill')return mask.alpha[Math.floor(p.y*mask.height/p.height)*mask.width+Math.floor(p.x*mask.width/p.width)]>0;
      if(!['contain','cover','none','scale-down'].includes(style.objectFit))return null;
    }
    // Current scene actors have borderless background boxes. Unknown origin,
    // layered, rotated or calc() layouts use the permissive fallback.
    if(background&&((style.backgroundOrigin&&style.backgroundOrigin!=='padding-box')||parseFloat(style.borderLeftWidth)||parseFloat(style.borderTopWidth)||parseFloat(style.paddingLeft)||parseFloat(style.paddingTop)))return null;
    let size;
    if(background)size=imageSize(style.backgroundSize,p.width,p.height,mask.width,mask.height);
    else if(style.objectFit==='none')size=[mask.width,mask.height];
    else{size=imageSize(style.objectFit==='scale-down'?'contain':style.objectFit,p.width,p.height,mask.width,mask.height);if(style.objectFit==='scale-down'&&size&&size[0]>mask.width)size=[mask.width,mask.height];}
    if(!size)return null;
    const position=(background?style.backgroundPosition:style.objectPosition)||'50% 50%',parts=position.trim().split(/\s+/);
    if(parts.length>2)return null;
    const left=imagePosition(parts[0],p.width-size[0]),top=imagePosition(parts[1]||'50%',p.height-size[1]);if(left===null||top===null)return null;
    let x=p.x-left,y=p.y-top;
    const repeat=background?(style.backgroundRepeat||'repeat'):'no-repeat';
    if(!['repeat','no-repeat','repeat-x','repeat-y','repeat no-repeat','no-repeat repeat'].includes(repeat))return null;
    if(['repeat','repeat-x','repeat no-repeat'].includes(repeat))x=(x%size[0]+size[0])%size[0];
    if(['repeat','repeat-y','no-repeat repeat'].includes(repeat))y=(y%size[1]+size[1])%size[1];
    if(x<0||y<0||x>=size[0]||y>=size[1])return false;
    return mask.alpha[Math.floor(y*mask.height/size[1])*mask.width+Math.floor(x*mask.width/size[0])]>0;
  }
  function npcSurfaces(el){
    const surfaces=[],background=backgroundUrl(getComputedStyle(el));if(background)surfaces.push({el,url:background,background:true});
    for(const pseudo of ['::before','::after']){
      const style=getComputedStyle(el,pseudo),url=style.content&&style.content!=='none'&&backgroundUrl(style);
      if(url)surfaces.push({el,url,background:true,pseudo});
    }
    for(const image of el.querySelectorAll('img')){const url=npcImageUrl(image.currentSrc||image.src);if(url)surfaces.push({el:image,url,background:false});}
    return surfaces;
  }
  function bindNpcMask(el,scene){
    if(!npcSurfaces(el).length)return null;
    const keyboardReady=el.getAttribute('role')==='button'&&el.tabIndex>=0;
    const slot={el,scene:scene.id,epoch:hitEpoch,active:true,masks:new Map(),pointerType:'',pointerTime:-Infinity};hitSlots.push(slot);
    for(const surface of npcSurfaces(el))maskFor(slot,surface.url);
    el.dataset.npcImageHit='true';el.setAttribute('role','button');el.tabIndex=0;
    if(!el.getAttribute('aria-label'))el.setAttribute('aria-label',el.querySelector('.npcSceneName')?.textContent||npcDetail(scene,el.id,'').dialogue?.name||'交谈');
    el.addEventListener('pointerdown',event=>{slot.pointerType=event.pointerType||'';slot.pointerTime=event.timeStamp;});
    if(!keyboardReady)el.addEventListener('keydown',event=>{if((event.key==='Enter'||event.key===' ')&&!event.repeat&&!event.isComposing){event.preventDefault();event.stopPropagation();el.click();}});
    return slot;
  }
  function npcAcceptsClick(slot,event){
    if(!slot||!slot.active||slot.epoch!==hitEpoch||current!==slot.scene||!slot.el.isConnected)return true;
    if(event.detail===0||event.pointerType&&event.pointerType!=='mouse'||event.sourceCapabilities?.firesTouchEvents||slot.pointerType&&slot.pointerType!=='mouse'&&event.timeStamp-slot.pointerTime<1500)return true;
    for(const child of slot.el.querySelectorAll('.bubble,.bubbleDownBorder,.bubbleDown,.npcSceneName')){
      const style=getComputedStyle(child),rect=child.getBoundingClientRect();
      if(style.display!=='none'&&style.visibility!=='hidden'&&style.opacity!=='0'&&event.clientX>=rect.left&&event.clientX<=rect.right&&event.clientY>=rect.top&&event.clientY<=rect.bottom)return true;
    }
    const surfaces=npcSurfaces(slot.el);if(!surfaces.length)return true;
    let unknown=false;
    for(const surface of surfaces){const hit=alphaAt(slot,surface.el,surface.url,event,surface.background,surface.pseudo);if(hit===true)return true;if(hit===null)unknown=true;}
    return unknown;
  }
  function passNpcClickToMap(event,container){
    // The game ignores .flag targets, so continue this click at the map root.
    event.preventDefault();event.stopPropagation();
    const rect=container.getBoundingClientRect(),x=(event.clientX-rect.left)*container.offsetWidth/rect.width,y=(event.clientY-rect.top)*container.offsetHeight/rect.height;
    container.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:x,clientY:y,button:0,detail:event.detail||1}));
  }

  function assetFor(id) {
    if (!SCENES[id]) return null;
    if(/^tower[2-9]F$/.test(id))return '/map/restored/tower1F-v2.png';
    if(id==='dragonTent'||id==='tigerTent')return '/legacy/canvas/rally/'+id+'.svg';
    if(id==='story1act1')return '/legacy/life/episode2/theater-forest-v1.png';
    if(SCENES[id].background)return SCENES[id].background.src;
    return /^shichang\d{2}$/.test(id)?'/map/fleaZone.jpg':({divingroom:'/map/restored/divingroom-v1.webp','10':'/map/restored/dream-world-native-v1.jpg',home:'/map/restored/home-yard-flower-clean-v1.png',garage:'/map/restored/garage-v3.png',farm:'/map/restored/farm-video-v3.png',spiritRoom:'/map/restored/spiritRoom-video-v3.png',tower1F:'/map/restored/tower1F-v2.png',ranch:'/map/restored/ranch-oath-clean-v1.png',meditationRoom:'/map/restored/meditation-room-clean-v1.png'})[id]||'/map/'+id+'.jpg';
  }
  const themeArt=new Set(['/map/restored/home-summer-starry-v1.png',
    '/legacy/UI/music-week/spring.svg','/legacy/UI/music-week/ocean.svg','/legacy/UI/music-week/paradise.svg',
    '/legacy/UI/music-week/rainbow.svg',
    '/legacy/UI/music-week/garden.svg',
    '/legacy/UI/music-week/magic.svg',
    '/legacy/UI/music-week/orchard.svg',
    '/legacy/UI/music-week/forest.svg',
    '/legacy/UI/music-week/ice.svg',
    '/legacy/life/spring/grove.svg','/legacy/life/spring/berry.svg']);
  const pearlKeys={'12041':'xiaolibocai','12042':'mamahayu','12043':'mumilongguo'};
  function showPearl(){
    const spot=get('pearlFind'+current);
    if(!spot)return;
    const p=window.BoxAPI?.getProfile?.(),hunt=p?.pearlHunt;
    spot.hidden=true;
    if(hunt?.phase!=='search'||hunt.spot!==current||hunt.id!==spot.dataset.dish)return;
    let count=0;
    for(const row of p.inventory?.items||[]){
      if(Array.isArray(row)&&[hunt.id,pearlKeys[hunt.id]].includes(String(row[1])))
        count+=Number.isSafeInteger(row[3])?row[3]:1;
    }
    spot.hidden=count>=5;
  }
  function aidSpots(){
    showPearl();
    const step=window.BoxAPI?.getProfile?.()?.summerStories?.rings?.step??0;
    const frog=window.BoxAPI?.getProfile?.()?.summerStories?.frog||{};
    const herbs=window.BoxAPI?.getProfile?.()?.summerStories?.duanwu;
    if(current==='nongshe'&&get('duanwuBundle'))get('duanwuBundle').hidden=!(herbs?.step>=3);
    if(current==='5'&&get('duanwuMugwort'))get('duanwuMugwort').hidden=herbs?.step!==1||!!(herbs.marks&1);
    if(current==='7'&&get('duanwuCalamus'))get('duanwuCalamus').hidden=herbs?.step!==1||!!(herbs.marks&2);
    const stop={3:'frogPrincess',7:'frogPond',tribe:'frogBriar',blackHole:'frogTwine'}[current];
    if(stop&&get(stop)){
      const phase=frog.step??0,spot=get(stop);
      spot.hidden=!(current==='3'?phase>=1&&phase<4:current==='7'?phase>=4:
        current==='tribe'?phase===2:phase===5);
      if(current==='7'){
        spot.dataset.freed=phase===11?'yes':'no';
        spot.setAttribute('aria-label',phase===11?'妮妮公主':'青蛙公主');
      }
    }
    if(current==='spaceStation'){
      const rings=get('summerRings');
      if(rings){rings.hidden=step<2;rings.dataset.dust=step<6?'yes':'no';}
    }
    if(current==='4'&&get('eastCampus'))get('eastCampus').hidden=false;
    if(current==='4'&&get('dreamTrialStand'))get('dreamTrialStand').hidden=false;
    if(current==='4'&&get('dreamMapStand'))get('dreamMapStand').hidden=false;
    if((current==='1'||current==='4')&&get('sunRitualStand'))get('sunRitualStand').hidden=false;
    if((current==='1'||current==='4')&&get('dragonContestStand'))get('dragonContestStand').hidden=false;
    if(current==='1'&&get('sportsWheel'))get('sportsWheel').hidden=false;
    if((current==='1'||current==='4')&&get('sportsStand'))get('sportsStand').hidden=false;
    if(current==='1'&&get('summerBoard')){
      const board=get('summerBoard');board.hidden=false;
      board.dataset.done=window.BoxAPI?.getProfile?.()?.summerStories?.plank?.step===5?'yes':'no';
    }
    if(current==='factory'&&get('summerPail'))get('summerPail').hidden=step!==4;
    if(current==='square'&&get('squareHorn')){
      const horn=get('squareHorn');
      horn.hidden=false;horn.dataset.done=window.BoxAPI?.getProfile?.()?.summerStories?.horn?.step===3?'yes':'no';
    }
    const panda=window.BoxAPI?.getProfile?.()?.pandaStory;
    const health=get('healthEgg');
    if(current==='5'&&health)health.hidden=panda?.step!==7||!panda.hunt?.won;
    const lucky=get('luckyEgg');
    if(current==='mouth'&&lucky)lucky.hidden=panda?.step!==4||!panda.passage?.climbed;
    const wisdom=get('wisdomEgg');
    if(current==='volcano'&&wisdom)wisdom.hidden=panda?.step!==1||panda.correct!==3;
    const witness=get('pierSpinach');
    if(current==='matou'&&witness)witness.hidden=window.BoxAPI?.getProfile?.()?.summerStories?.crater?.step!==2;
    const potion=get('potionClue');
    if(potion){
      const clue=potionClue(window.BoxAPI?.getProfile?.()?.summerStories);
      potion.hidden=current!==clue?.room;
      potion.dataset.caption=clue?.caption||'';
      if(!potion.hidden){
        potion.dataset.label=potion.data_title=potionRoutes[clue.story].name+' · '+clue.caption;
        potion.setAttribute('aria-label',potion.dataset.label);
      }
    }
    const glass=get('glassClue');
    if(glass){
      const clue=window.BoxGlass?.active(window.BoxAPI?.getProfile?.()?.summerStories);
      glass.hidden=current!==clue?.room;
      glass.dataset.caption=clue?.caption||'';
      if(!glass.hidden)glass.setAttribute('aria-label','魔镜 · '+clue.caption);
    }
    if(current==='nongshe'&&get('captainMino')){
      const captain=get('captainMino'),step=window.BoxAPI?.getProfile?.()?.summerStories?.captain?.step??0;
      captain.hidden=false;captain.dataset.step=String(step);
    }
    const mirage=window.BoxAPI?.getProfile?.()?.summerStories?.mirage?.step??0;
    if(current==='9'&&get('mirageSpinach')){
      const spinach=get('mirageSpinach');spinach.hidden=false;
      spinach.dataset.returning=mirage===5?'yes':'no';
      spinach.dataset.done=mirage===6?'yes':'no';
    }
    if(current==='mouth'&&get('mirageLook'))get('mirageLook').hidden=mirage!==3;
    if(current==='coffee'&&get('summerSpinach'))get('summerSpinach').hidden=step>0;
    if(current==='ditch'){
      const profile=window.BoxAPI?.getProfile?.(),stage=profile?.marianaAlert;
      const photo=get('alarmPrint'),lava=get('ditchLava');
      if(photo)photo.hidden=stage!==1;
      if(lava)lava.hidden=stage!==1&&stage!==2;
      return;
    }
    if(current!=='beach'&&current!=='1')return;
    const aid=window.BoxAPI?.getProfile?.()?.islandRescue;
    const progress=['12125','12126','12127'].reduce((sum,key)=>sum+Math.min(3,aid?.[key]||0),0);
    const whirl=get('isleVortex'),helper=get('isleYouyou'),letter=get('isleMail');
    if(whirl){
      whirl.style.setProperty('--vortex-size',(100-5*progress)+'%');
      whirl.title='海底漩涡 · 已填 '+progress+' / 9';
    }
    if(helper)helper.dataset.stage=aid?.claimed?'thanks':progress===9?'reward':aid?'active':'start';
    if(letter)letter.dataset.read=aid?'yes':'no';
  }
  window.addEventListener('box:profile',aidSpots);
  function refreshHomeTheme() {
    const pic=get('mapPic');
    if(!pic||!SCENES[current]||!['mushroom1','garden1','bear1','strawberry1'].includes(current))return;
    const theme=window.BoxHome?.activeTheme;
    const src=theme?.status==='owned'&&themeArt.has(theme?.sceneImage)?theme.sceneImage:assetFor(current);
    const prepared=loading?.sourceFor(src)||src;
    if(pic.getAttribute('src')!==prepared)pic.src=prepared;
  }
  window.addEventListener('box:hometheme',refreshHomeTheme);
  // Scene 1001. Art rectangles follow the preserved 1024 x 630 yard;
  // arrival points are separate from clickable roofs/signs. The theatre
  // keeps its original arrival (its XML item has no walk target).
  const yardDoors={
    farm:       {rect:[0,329,160,150],foot:[148,475],art:'farm'},
    theatre:    {rect:[327,289,110,113],foot:[382,343],art:'theatre'},
    cellRoom:   {rect:[558,243,80,109],foot:[586,367]},
    // Only the exposed part of the road and the brass arrow accept clicks:
    // the bottoms of the illustrations extend under the inventory toolbar.
    garage:     {rect:[576,516,297,126],hit:[576,516,176,54],foot:[620,504],art:'garage'},
    lastScene:  {rect:[359,513,54,51],foot:[323,540],art:'exit'},
    spiritRoom: {rect:[840,372,212,176],foot:[785,515],art:'spirit'}
  };
  // The tree yard has a different silhouette. Keep the painted door behind
  // players, and use the same on-arrival theater interaction as the newer yard.
  const earlyDoors={
    lastSceneE: {rect:[331,476,54,51],foot:[365,519],art:'exit'},
    cellRoomE:  {rect:[468,353,132,158],foot:[534,506],art:'treehouse'},
    theatre:    {rect:[630,333,110,113],foot:[668,457],art:'theatre'}
  };
  // Remember the yard only for one continuous visit to the same owner's rooms.
  // Never rewrite the shared scene registry or a saved room.
  let earlyYard=null;
  function household(){
    const profile=window.BoxAPI?.getProfile?.();
    const owner=window.BoxSocial?.ownerForScene?.('mushroom1')||profile?.visitOwner||profile?.account;
    return [profile?.account,profile?.server,owner].join(':');
  }
  function towerPiece(el,op){
    if(op.towerRect)Object.assign(el.style,bounds(op.towerRect));
    if(op.floorDial){
      el.classList.add('tower-dial');el.dataset.floor=String(op.floorDial);
      return;
    }
    if(op.id==='towerReturn'){
      el.classList.add('tower-way-back');el.textContent='← 选层大厅';
      return;
    }
    const coach=op.id==='towerCoach';
    el.classList.add(coach?'tower-coach':'tower-foe');
    const image=document.createElement('img');
    image.src=coach?'/legacy/map/npc/trainer.png':'/legacy/UI/tower/'+op.art+'.svg';
    image.alt='';image.draggable=false;el.appendChild(image);
    if(coach){
      const label=document.createElement('div');label.className='npcSceneName';label.textContent=op.label;el.appendChild(label);
    }
  }
    const bounds=([x,y,w,h])=>({position:'absolute',left:x+'px',top:y+'px',
      width:w+'px',height:h+'px',margin:'0'});
  function placeYardDoor(container,el,{rect,hit=rect,art}){
    Object.assign(el.style,bounds(hit));el.tabIndex=0;el.setAttribute('role','button');
    el.classList.add('yard-door');
    let picture;
    if(art){
      // The player walks in FRONT of every prop, even if standing in its
      // doorway. Only the invisible interaction target sits above an avatar.
      picture=document.createElement('span');
      picture.className='scene-decoration yard-building yard-'+art;
      picture.setAttribute('aria-hidden','true');
      Object.assign(picture.style,bounds(rect),{backgroundImage:'url("/legacy/life/yard/'+art+'.svg")'});
      container.appendChild(picture);
      for(const key of ['pointerenter','focus'])el.addEventListener(key,()=>picture.classList.add('lit'));
      for(const key of ['pointerleave','blur'])el.addEventListener(key,()=>picture.classList.remove('lit'));
    }
  }
  function applyScene(id) {
    const scene=SCENES[id]; const container=get('mapContainer'), pic=get('mapPic');
    if (!scene || !container || !pic) return false;
    hideSceneTooltip();
    const origin=current;clearNpcMasks();
    leaveActivity?.();leaveActivity=null;
    if(id==='homeEarly')earlyYard=household();
    else if(!['mushroom1','garden1','bear1','strawberry1'].includes(id)||earlyYard!==household())earlyYard=null;
    if (!['divingroom','story1act1','home','homeEarly','farm','garage','spiritRoom','strawberry1','bear1','garden1','mushroom1'].includes(current)&&!SCENES[current]?.sanctuary) previousPublic=current;
    container.querySelectorAll('.door,.flag,.scene-decoration').forEach(el=>el.remove());
    current=id;
    if(scene.mirrorFrom)leaveActivity=window.BoxMirror?.mount?.(id);
    if(id==='book')leaveActivity=window.BoxLibrary?.mount?.();
    // Scene revisions preserve source files and can be rolled back independently.
    pic.src=loading?.sourceFor(assetFor(id))||assetFor(id);
    pic.dataset.reflected=scene.background?.reflected?'true':'false';
    pic.alt=scene.name;pic.dataset.mirrorScene=scene.background?'true':'false';container.dataset.sceneId=id;
    if(/^tower[2-9]F$/.test(id)){
      const trim=document.createElement('div');trim.className='scene-decoration tower-trim';
      trim.setAttribute('aria-hidden','true');
      for(let i=0;i<6;i++)trim.appendChild(document.createElement('i'));
      const note=document.createElement('span');note.textContent='本地重建 · 点塔怪挑战';
      trim.appendChild(note);container.appendChild(trim);
    }
    pic.classList.remove('dadaRuning'); pic.style.backgroundImage='';
    if(id==='8'||id==='inn'||id==='divingroom'){
      // #mapPic is inline. Align all painted slices with the actual baseline
      // after decode, including in a scaled frame. Reuse the loader's blob.
      const align=()=>{
        if(current!==id)return;
        const box=container.getBoundingClientRect?.(),img=pic.getBoundingClientRect?.();
        if(box?.height&&img)container.style.setProperty('--dive-origin',(img.top-box.top)*630/box.height+'px');
      };
      if(container.style.setProperty)container.style.setProperty('--dive-art','url("'+pic.src+'")');
      if(!pic.complete)pic.addEventListener?.('load',align,{once:true});
      align();
    }
    if (get('barImg')) get('barImg').src='UI/gui/bar.png';
    if (get('mapName')) { get('mapName').textContent=scene.name;get('mapName').style.visibility='visible'; }
    if (get('worldMapName')) get('worldMapName').textContent='你在'+scene.name;
    for (const op of scene.ops) {
      const counter=op.id===counters[id];
      let el=get(op.id);
      if (op.op==='sign') {
        el=document.createElement('div');el.id=op.id;
        // Dada is a flag in the NW source: its equipped-ring check owns
        // boarding. A generic scene-door handler would bypass that check.
        const destination=id==='matou'&&op.id==='dada'?null:scene.doors[op.id];
        const towerLabel=id==='tower1F'?({treeM1:'小树怪 Lv2',treeM2:'小树怪 Lv4',treeM3:'小树怪 Lv6',treeM4:'小树怪 Lv8',towerBoss1:'护目战神 Lv10'})[op.id]:op.battle?op.label:null;
        const tooltipLabel=towerLabel || op.label || (destination ? sceneName(destination) : '');
        el.className=(op.type===1||op.type===2?'door':'flag')+(op.type>1?' game-cursor':'');
        const hint=()=>op.floorDial&&el.dataset.towerState?el.getAttribute('aria-label'):op.path?.kind?.startsWith('mos')?'':(counter||op.id==='frogPond')?el.getAttribute('aria-label'):tooltipLabel;
        if(op.towerRect||op.floorDial)towerPiece(el,op);
        if(op.id==='castleGate'||op.id==='castleBook'||op.id==='boxRecord'||op.id==='scienceDesk'||op.id==='ringIdol')Object.assign(el.style,bounds(op.rect));
        if(op.id==='eastLantern'||op.id==='moonRace'||op.id==='weekendDesk')Object.assign(el.style,bounds(op.rect));
        if(op.id==='healthEgg'||op.id==='winterSnowman'||op.id==='wisdomEgg'||op.id==='luckyEgg')Object.assign(el.style,bounds(op.rect));
        if(['stationEgg','villageEgg','wetlandEgg'].includes(op.id)){
          Object.assign(el.style,bounds(op.rect));el.classList.add('winter-egg');
        }
        if(op.id==='westPackets'||op.id==='cafeMook'||op.id==='pastureRabbit'||op.id==='craterSite'||op.id==='stationWitch'||op.id==='holidayTree'||op.id==='envoyShop')Object.assign(el.style,bounds(op.rect));
        if(op.hall){
          Object.assign(el.style,bounds(op.hall));el.classList.add('hall-spot');
          if(op.id==='tangDen'){
            const tag=document.createElement('span');tag.textContent=op.label;el.appendChild(tag);
          }
          if(op.id==='tangList'||op.id==='tangFlag'){
            const tag=document.createElement('span');
            tag.textContent=op.id==='tangList'?op.label:window.BoxTeams?.room?.name||'堂驻地';
            el.appendChild(tag);
          }
        }
        if(op.lemon){
          Object.assign(el.style,bounds(op.lemon));el.classList.add('lemon-gift');
          el.textContent='免费盒帽';el.setAttribute('aria-label',op.label);
        }
        if(op.starRain){
          Object.assign(el.style,bounds(op.starRain));el.classList.add('star-rain-stop');
          el.textContent=op.label;el.setAttribute('aria-label',op.label);
        }
        if(op.rally||op.energy){
          Object.assign(el.style,bounds(op.rally||op.energy));el.classList.add('rally-stop');el.textContent=op.label;
        }
        if(op.id==='yinweiTrainingCampAd'){
          // Preserve the source-frame position and crop. The click route is local.
          const image=document.createElement('img');
          image.src='/legacy/UI/training-camp/yinwei-training-ad-v1.png';image.alt='';image.draggable=false;
          image.style.cssText='position:absolute;left:-9.13px;top:-10.64px;width:143.27px;height:171.92px;max-width:none;pointer-events:none';
          el.textContent='';el.style.overflow='hidden';el.appendChild(image);
        }
        if(op.shrine){
          Object.assign(el.style,bounds(op.rect));el.classList.add('shrine-spot');el.dataset.kind=op.shrine;
          el.textContent=op.label;
        }
        if(op.glint){
          const [x,y]=op.glint;el.classList.add('echo-glint');el.style.left=x+'px';el.style.top=y+'px';
          el.textContent=op.label.slice(op.label.lastIndexOf(' ')+1);
        }
        if(op.pearl){
          Object.assign(el.style,bounds(op.rect));el.classList.add('pearl-find');el.dataset.dish=op.pearl;el.hidden=true;
          const image=document.createElement('img');
          image.src='canvas/alchemy/assets/items/'+pearlKeys[op.pearl]+'.png';image.alt='';
          el.append(image);
        }
        if(op.summer){
          Object.assign(el.style,bounds(op.rect));el.classList.add('summer-stop');el.hidden=true;
        }
        if(op.id==='nongsheO'){
          const bundle=document.createElement('div');bundle.id='duanwuBundle';bundle.className='scene-decoration';
          bundle.hidden=true;bundle.setAttribute('aria-hidden','true');container.appendChild(bundle);
        }
        if(op.id==='alarmPrint'){
          el.hidden=true;
          const lava=document.createElement('div');lava.id='ditchLava';lava.className='scene-decoration';lava.hidden=true;
          lava.setAttribute('aria-hidden','true');container.appendChild(lava);
        }
        if(op.island){
          const [left,top,width,height]=op.islandRect;
          el.classList.add('island-spot');el.textContent=op.label;
          el.style.left=left+'px';el.style.top=top+'px';
          if(width){el.style.width=width+'px';el.style.height=height+'px';el.classList.add('island-art');el.dataset.piece=op.island;}
        }
        el.dataset.label=tooltipLabel;el.data_title=tooltipLabel;el.dataset.sceneHotspot='true';
        // Keep empty exit hit areas above avatars, including the player already
        // standing in the doorway. Panels remain above both layers.
        if(destination||op.id==='lastScene'||op.id==='lastSceneE')el.style.zIndex='190';
        if(tooltipLabel)el.setAttribute('aria-label',tooltipLabel);
        const wetlandLandmark=id==='7'&&['marshO','treeHouse','soccer','rainmaking','moodnote'].includes(op.id);
        const park=id==='2';
        const action=!staticSign(op.id);
        if(op.duty){
          el.classList.add('duty-board');el.textContent=op.label;
          el.title=op.label+' · 接班和问路';
        }
        if(op.id==='innCashier'||op.id==='droomBill')el.textContent=op.label;
        if(op.id==='whisperCase')el.textContent='密语行动';
        if(op.id==='phantomKiosk')el.textContent='刮刮机';
        if(op.id==='marbleGame'||op.id==='gratitudeWall'||op.id==='strawPier'||op.id==='momoOasis')el.textContent=op.label;
        if(op.id==='auctionHall'){
          el.textContent='拍卖行';el.title='拍卖须知 · 纪念图卡与八月盒帽专场';
        }
        if(op.id==='plazaExit')el.textContent='回车站';
        if(op.id==='redRun'||op.id==='festivalBooth'||op.id==='middleDriving')el.textContent=op.label;
        if(op.id==='protection'||['stationSweet','augustBasket','giftCastle','trailStart','trailGift','eastSeeds','ghostEast','ghostCottage','kitchenPantry','kitchenCook','kitchenInn','chargeFriend','chargeCar','pearlShell','printCitizenId','growthLab','pandaQuiz'].includes(op.id))el.textContent=op.label;
        if(op.id==='desertFight'||op.id==='oasisO')el.textContent=op.id==='desertFight'?'打败风沙怪':'回沙漠';
        if(park&&op.id==='dreamFactory'){
          const slate=document.createElement('div'),strip=document.createElement('span');
          slate.className='park-slate';slate.setAttribute('aria-hidden','true');
          strip.textContent='0\n9\n8\n7\n6\n5\n4\n3\n2\n1';slate.appendChild(strip);el.appendChild(slate);
        }
        if(action){
          const name=tooltipLabel||actionNames[op.id]||scene.ops.find(n=>n.id===op.id&&n.op==='sceneName')?.text;
          if(name)el.setAttribute('aria-label',name);
          el.setAttribute('role','button');el.tabIndex=0;
          el.addEventListener('keydown',event=>{
            if(!['Enter',' '].includes(event.key)||event.repeat||event.isComposing||current!==id||el.isConnected===false)return;
            event.preventDefault();event.stopPropagation();el.click();
          });
        }
        if(towerLabel){
          // Keep the permanent opponent names and level tags across all nine floors.
          const n=document.createElement('div');n.className='npcSceneName';n.textContent=towerLabel;
          Object.assign(n.style,{position:'absolute',top:'calc(100% + 12px)',left:'50%',width:'max-content',transform:'translateX(-50%)',color:'#f2a0ee',fontWeight:'bold',whiteSpace:'nowrap',pointerEvents:'none',zIndex:'3',textShadow:'0 0 2px #fff,1px 1px 0 #fff'});
          el.appendChild(n);
        }
        const yard=id==='home'?yardDoors[op.id]:id==='homeEarly'?earlyDoors[op.id]:null;
        if(yard)placeYardDoor(container,el,yard);
        const portal=scene.mirrorPortal?.id===op.id?scene.mirrorPortal:op.path||op.doorway;
        if(portal){
          el.classList.add(op.doorway?'dive-door':op.path?'trail-stop':'mirror-portal');el.setAttribute('role','button');el.tabIndex=0;
          const [left,top,width,height]=portal.rect;Object.assign(el.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
          if(id==='divingroom'){
            if(destination)el.textContent='退房';
            else el.style.zIndex='180';
          }
          if(portal.asset){el.classList.add('mirror-portal-art');el.style.setProperty('--mirror-portal-image','url("'+portal.asset+'")');}
          if(op.path){
            el.dataset.trail=portal.kind;
            if(portal.kind?.startsWith('mos')){
              const caption=document.createElement('span');caption.textContent=op.label;
              el.appendChild(caption);
              if(portal.kind==='mosArch'){
                const small=document.createElement('small');small.textContent='查看中…';el.appendChild(small);
              }
            }
            if(portal.kind==='light'||portal.kind==='ring'){
              const caption=document.createElement('span');caption.textContent=op.label;el.appendChild(caption);
            }
            if(portal.art){
              el.style.setProperty('--trail-art','url("/legacy/UI/expeditions/'+portal.art+'.svg")');
              const figure=document.createElement('i');figure.setAttribute('aria-hidden','true');el.appendChild(figure);
            }
          }
          if(!op.shrine)el.addEventListener('focus',()=>{const rect=el.getBoundingClientRect();showSceneTooltip({clientX:rect.left+rect.width/2,clientY:rect.top+rect.height},hint());});
          el.addEventListener('blur',hideSceneTooltip);
        }
        container.appendChild(el);
        if(op.id==='fwContainer'){
          leaveActivity=window.BoxPlaza?.mount(el);
          continue;
        }
        let npcMask=null;
        el._bindNpcMask=()=>{if(action&&!destination&&!portal)npcMask=bindNpcMask(el,scene);delete el._bindNpcMask;};
        if(!op.shrine)el.addEventListener('pointerenter',event=>showSceneTooltip(event,hint()));
        el.addEventListener('pointerleave',hideSceneTooltip);
        el.addEventListener('pointerdown',hideSceneTooltip);
        el.addEventListener('click',event=>{
          hideSceneTooltip();
          if(npcMask&&!npcAcceptsClick(npcMask,event)){passNpcClickToMap(event,container);return;}
          event.stopPropagation();
          if(el.isConnected===false||current!==id)return;
          const returnToTree=op.id==='cellRoomO'&&id==='mushroom1'&&earlyYard!==null&&earlyYard===household();
          const target=returnToTree?'homeEarly':destination || (op.id==='lastScene'||op.id==='lastSceneE' ? previousPublic : null);
          if(target){
            // A scene door is reached on foot; world-map/menu travel still loads directly.
            if(yard&&(!el.isConnected||current!==id))return;
            if(id==='divingroom'&&!window.BoxOnline?.ready){window.swal?.('系统提示','等客栈连接好，再点一次退房吧。');return;}
            const parkFoot=park&&!event.detail?({gamehall:[304,512],boxO:[913,352],snowMount:[727,288],raceTrack:[845,483]})[op.id]:null;
            const foot=op.foot||(op.id==='paintingRoomO'?[104,254]:null)||parkFoot||yard?.foot||portal?.foot||(wetlandLandmark&&event.detail===0?(op.id==='marshO'?[902,480]:[666,300]):null)||
              (event.detail===0||!Number.isFinite(event.clientX+event.pageY)?doorwayFoot(el,container):null);
            if(typeof window.onSceneExit==='function')window.onSceneExit(target,foot?{clientX:foot[0],pageY:foot[1]}:event,el);
            return;
          }
          if(op.id==='cafe2-handrail'){window.BoxGame?.moveTo(event.clientX-25,event.pageY-65);return;}
          if(!action)return;
          if(counter&&el.classList.contains('lu-trunk')){
            const shop=id==='3'?'发酵粉在箱里。探险补给请去码头或海滩。':'发酵粉和六种探险补给都在箱里。';
            const message={...scene.dialogues[0],text:'我今天在'+el.dataset.destination+'！寄售箱收老蜜琥珀和隐卫材料。'+shop};
            emitHotspot(op.id,hint(),{scene:id,element:op.id,dialogue:message});return;
          }
          const label=op.label || (el.querySelector('.npcSceneName')||{}).textContent || actionNames[op.id] || '';
          emitHotspot(op.id,label,op.expedition?{scene:id,expedition:op.expedition}:npcDetail(scene,op.id,label));
        });
      } else if(el&&op.op==='bubble') {
        el.classList.add('bubbleCtx');
        // A bubble can follow a name or precede it. Keep the identity in
        // either order; replacing all children also erased earlier name tags.
        const b=document.createElement('div');b.className='bubble';el.appendChild(b);
      } else if(el&&op.op==='sceneName') {
        const n=document.createElement('div');n.className='npcSceneName';n.textContent=op.text;el.appendChild(n);
      }
    }
    if(id==='ditch'){
      const pull=document.createElement('button');pull.type='button';pull.id='ditchLight';
      pull.className='scene-decoration';pull.setAttribute('aria-label','土鱼沟探照灯');
      pull.setAttribute('aria-pressed','true');
      pull.addEventListener('click',event=>{
        event.stopPropagation();
        if(pull.isConnected&&current===id)pull.setAttribute('aria-pressed',String(pull.getAttribute('aria-pressed')!=='true'));
      });
      container.appendChild(pull);
    }
    if(id==='divingroom'){
      const glass=document.createElement('div');glass.id='cabinWindow';glass.className='scene-decoration';
      glass.setAttribute('aria-hidden','true');container.appendChild(glass);
    }
    if(id==='inn'){
      // The airlock and foreground are local to the lobby; no extra background request.
      for(const name of ['Hatch','Table','Tea','Light']){
        const el=document.createElement('div');el.id='inn'+name;el.className='scene-decoration';
        el.setAttribute('aria-hidden','true');container.appendChild(el);
      }
    }
    if(scene.imageChildren) for(const [id,c] of Object.entries(scene.imageChildren)) {
      const el=get(id); if(!el)continue;const img=document.createElement('img');img.id=c.id;img.src=c.src;el.prepend(img);
    }
    if(scene.artistHtml&&get('artist')){get('artist').classList.add('bubbleCtx');get('artist').innerHTML='<div class="bubble"></div><div class="bubbleDownBorder"><div class="bubbleDown"></div></div><img id="amu" src="/legacy/map/npc/amu_1.png"><div class="npcSceneName">阿木</div>';}
    if(scene.healthBar&&get(scene.healthBar))get(scene.healthBar).innerHTML='<div class="HPBar"><div id="HPBar"></div></div>';
    if(counters[id])updateMerchant(Date.now());
    if(id==='matou'&&get('dada')){
      const image=document.createElement('img');image.src='/legacy/map/dd.png';image.alt='哒哒号';image.draggable=false;
      get('dada').appendChild(image);
    }
    if(id==='dada'){pic.classList.add('dadaRuning');pic.style.backgroundImage='url(map/sea.webp)';if(get('dadaMin'))get('dadaMin').textContent='2';}
    const title=document.querySelector('#move .name')?.textContent||'小盒子';
    for(const id of ['doorNo','doorNoE','farmData','garageData','meditationRoomData'])if(get(id))get(id).textContent=title;
    if(id==='story1act1'){
      // An old save may load the scene directly instead of opening the book
      // from the yard. Both buttons still use the normal scene dispatcher.
      get('theatreData').textContent='选择剧本';
      get('theatreExit').textContent='退出小剧场';
      const welcome=document.createElement('div');
      welcome.className='scene-decoration theatre-welcome';
      const name=document.createElement('strong');
      name.textContent=window.BoxAPI?.getProfile?.()?.name||title;
      welcome.appendChild(name);
      const greeting=document.createElement('span');greeting.textContent='，欢迎来到百盒汇小剧场！';
      welcome.appendChild(greeting);container.appendChild(welcome);
    }
    container.querySelector('#garageTransport')?.remove();
    container.querySelectorAll('.garage-growth-entry').forEach(el=>el.remove());
    if(id==='garage'){
      // The source garageData is an owner name, not a vehicle selector. Keep
      // its flow height; this independent hit area follows the restored machine.
      const transport=document.createElement('div');transport.id='garageTransport';transport.className='scene-hotspot';transport.setAttribute('role','button');transport.tabIndex=0;transport.setAttribute('aria-label','选择交通工具');
      transport.addEventListener('pointerenter',event=>showSceneTooltip(event,'选择交通工具'));transport.addEventListener('pointerleave',hideSceneTooltip);transport.addEventListener('pointerdown',hideSceneTooltip);
      transport.addEventListener('click',event=>{event.stopPropagation();hideSceneTooltip();emitHotspot('garageTransport','选择交通工具',{scene:id});});
      transport.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();transport.click();}});container.appendChild(transport);
      for(const [entry,label,left] of [['garageGrowth','赛车车库',650],['garageGuide','小车攻略',792]]){
        const button=document.createElement('button');button.type='button';button.id=entry;button.className='scene-hotspot garage-growth-entry';button.textContent=label;
        button.style.cssText='position:absolute;left:'+left+'px;top:478px;width:132px;height:42px;z-index:180;border:3px solid #81612e;border-radius:16px;background:linear-gradient(#fff2af,#d4a550);color:#594019;font:bold 18px Microsoft YaHei;cursor:pointer;box-shadow:inset 0 0 0 2px #fff4bd';
        button.addEventListener('click',event=>{event.stopPropagation();emitHotspot(entry,label,{scene:id});});container.appendChild(button);
      }
    }
    container.querySelectorAll('[data-scene-hotspot]').forEach(el=>el._bindNpcMask?.());
    if(scene.sanctuary)leaveActivity=window.BoxSanctuary?.mount?.(id);
    if(['4','5','square'].includes(id))leaveActivity=window.BoxStarRain?.mount?.(id);
    if(id==='lightyear')leaveActivity=window.BoxLightyear?.mount?.();
    if(id==='oasis')leaveActivity=window.BoxOasisFinds?.mount?.();
    if(typeof window.onSceneChanged==='function')window.onSceneChanged(id,scene.name);
    if(SCENES[origin]?.mirrorPortal?.target===id&&scene.mirrorPortal?.target===origin){
      const [x,y]=scene.mirrorPortal.arrival;window.BoxGame?.moveTo(x-25,y-65,true,{exit:true});
    }else if(scene.landings?.[origin]){
      const [x,y]=scene.landings[origin];window.BoxGame?.moveTo(x-25,y-65,true,{exit:true});
    }
    aidSpots();
    window.dispatchEvent(new CustomEvent('box:scenechanged',{detail:{id,name:scene.name}}));
    refreshHomeTheme();
    return true;
  }
  let loading=null,warmTimer=0,leaveActivity;
  function assetsFor(id){
    const scene=SCENES[id];if(!scene)return null;
    const assets=[assetFor(id)];
    const theme=window.BoxHome?.activeTheme;
    if(['mushroom1','garden1','bear1','strawberry1'].includes(id)&&theme?.status==='owned'&&themeArt.has(theme.sceneImage))assets.push(theme.sceneImage);
    if(scene.imageChildren)for(const child of Object.values(scene.imageChildren))assets.push(child.src);
    for(const op of scene.ops)if(op.rally&&['rallyIce','rallyWood','rallyJoin','dragonGate','tigerGate'].includes(op.id)){
      assets.push('/legacy/canvas/rally/'+op.id+'.svg');
    }
    if(id==='4'||id==='5')assets.push('/legacy/UI/star-rain/cloud.svg','/legacy/UI/item/yellowStar.svg');
    if(id==='square')assets.push('/legacy/UI/star-rain/stand.svg');
    if(id==='book'||id==='coffee2')assets.push('/legacy/canvas/lemon-hats/box.svg');
    if(id==='tang')assets.push('/legacy/map/mosquito.png');
    if(scene.doors.mosExit||id==='hmos')assets.push('/legacy/map/mosquito.png','/legacy/UI/mosquito/slot_ice.png','/legacy/UI/mosquito/slot_fire.png');
    if(id==='1')assets.push('/legacy/canvas/medals/50004.svg','/legacy/canvas/island/isleMail.svg');
    if(id==='beach')assets.push('/legacy/canvas/island/youyou.svg','/legacy/canvas/island/whirlpool.svg');
    if(scene.ops.some(op=>op.duty))assets.push('/legacy/canvas/medals/50003.svg');
    if(id==='ditch')assets.push('/legacy/UI/item/12124.svg','/legacy/canvas/mariana/rift.svg');
    if(id==='colaShip')assets.push(scene.dialogues[0].portrait);
    if(potionPlaces[id])assets.push('/legacy/canvas/potion/flask.svg');
    if(window.BoxGlass?.sites[id])assets.push('/legacy/canvas/looking-glass/mirror.svg');
    if(id==='nongshe')assets.push('/legacy/UI/spirit-learning/mino-v1.svg');
    if(id==='ballRoom')assets.push('/legacy/world-atlas/assets/characters/mermaid-mimi.png');
    if(id==='3')assets.push('/legacy/canvas/gratitude-packets/stand.svg');
    if(id==='4')assets.push('/legacy/canvas/envoy-sale/shop.svg');
    if(id==='5')assets.push('/legacy/UI/item/12802.svg');
    if(id==='mouth')assets.push('/legacy/UI/item/12803.svg');
    if(id==='volcano')assets.push('/legacy/UI/item/12801.svg');
    if(id==='midao')assets.push('/legacy/UI/expeditions/snowman.svg');
    if(['1','5','7'].includes(id))assets.push('/legacy/canvas/winter-eggs/egg.svg');
    if(id==='1')assets.push('/legacy/canvas/mall/assets/wear/community/preview-page02-v1.png','/legacy/canvas/station-tree/tree.svg');
    if(id==='beach')assets.push('/legacy/canvas/crater-rescue/shore.svg');
    if(id==='matou'&&window.BoxAPI?.getProfile?.()?.summerStories?.crater?.step===2)assets.push('/legacy/canvas/summer/spinach.svg');
    if(id==='square')assets.push('/legacy/canvas/home-tree/tree.svg','/legacy/canvas/horn/horn.svg');
    if(id==='9')assets.push('/legacy/canvas/yinwei/assets/hunt/poster.svg');
    if(id==='gamehall')assets.push('/legacy/canvas/tiger-cat/racer.svg');
    if(scene.ops.some(op=>op.id==='rallyDart'))assets.push('/legacy/canvas/dart/target.svg');
    if(scene.ops.some(op=>op.energy))assets.push('/legacy/canvas/energy/'+(id==='square'?'exchange':'center')+'.svg');
    if(id==='peanutplanet')assets.push(scene.dialogues[0].portrait);
    if(id==='1'||id==='4')assets.push('/legacy/canvas/sports/stand.svg');
    if(id==='1')assets.push('/legacy/canvas/sports/wheel.svg');
    const frogArt={3:['nini'],7:['nini','crown'],tribe:['briar'],blackHole:['twine']}[id];
    if(frogArt)for(const name of frogArt)assets.push('/legacy/canvas/pond/'+name+'.svg');
    if(id==='2')assets.push('/legacy/map/restored/park-cloud.svg',...scene.dialogues.map(d=>d.portrait));
    if(id==='1')assets.push('/legacy/UI/travel/restored/ticket-booth.svg','/legacy/UI/station-interactions/stray-dog-v1.png','/legacy/canvas/park_car/sprites/trash/trash1.png');
    if(scene.mirrorPortal?.asset)assets.push(scene.mirrorPortal.asset);
    if(scene.sanctuary)for(const op of scene.ops){
      if(op.actor)assets.push('/legacy/map/spirit/'+op.actor+'.png');
      if(op.shrine==='mino')assets.push('/legacy/UI/spirit-learning/mino-v1.svg');
    }
    for(const op of scene.ops)if(op.path?.art)assets.push('/legacy/UI/expeditions/'+op.path.art+'.svg');
    if(/^tower[2-9]F$/.test(id)){
      assets.push('/legacy/map/npc/trainer.png');
      for(const op of scene.ops)if(op.battle)assets.push('/legacy/UI/tower/'+op.art+'.svg');
    }
    if(id==='ditch'||id==='inn')assets.push(scene.dialogues[0].portrait);
    if(id==='homeEarly')for(const {art} of Object.values(earlyDoors))assets.push('/legacy/life/yard/'+art+'.svg');
    if(id==='story1act1')assets.push('/legacy/life/episode2/theater-red-button-v1.png','/legacy/life/yard/exit.svg');
    if(id==='5')assets.push('/legacy/UI/tower/bunny.svg');
    if(id==='coffee2')assets.push('/legacy/canvas/paint/mook.svg');
    if(id==='ranch')assets.push('/legacy/life/farm-merchants.png');
    if(id==='oasis')assets.push('/legacy/world-atlas/assets/characters/momo.png','/legacy/UI/item/oasis-finds.svg');
    if(id==='matou')assets.push('/legacy/map/dd.png','/legacy/canvas/yinwei/straw-boat.svg');
    if(id==='dada')assets.push('/legacy/map/sea.webp');
    if(id==='9')assets.push('/legacy/UI/training-camp/yinwei-training-ad-v1.png');
    return [...new Set(assets)];
  }
  function loader(){return loading||(loading=window.BoxSceneLoading?.create({current:()=>current,name:sceneName,assets:assetsFor,commit:applyScene}));}
  function immediate(id,settings){
    loader()?.cancel();if(settings.beforeCommit?.()===false)return false;
    const result=applyScene(id);if(result)settings.onReady?.();return result;
  }
  function mayTravel(id){
    if(id==='hmos'&&current!=='tang'&&current!==id&&window.BoxAPI?.getProfile?.()?.scene!==id){
      window.swal?.('系统提示','请先从自己的堂驻地进入堂巨蚊洞。');return false;
    }
    if((id==='mosNest'||SCENES[id]?.doors.mosExit)&&current!==id&&
       !(SCENES[current]&&Object.values(SCENES[current].doors).includes(id))&&
       window.BoxAPI?.getProfile?.()?.scene!==id){
      window.swal?.('系统提示','请从火焰山或土鱼沟进巢穴，再选洞号。');return false;
    }
    if(id==='leitai'&&current!=='midao'&&current!=='meditationRoom'&&current!==id&&window.BoxAPI?.getProfile?.()?.scene!==id){
      window.swal?.('系统提示','请从密道红旗或隐卫道场右下角进入擂台。');return false;
    }
    if((id==='dragonTent'||id==='tigerTent')&&current!=='square'&&current!==id&&window.BoxAPI?.getProfile?.()?.scene!==id){
      window.swal?.('系统提示','只能从盒子广场进入龙虎帐篷！');return false;
    }
    if(current==='divingroom'&&id!=='inn'&&id!==current){
      window.swal?.('系统提示','想要离开，得先点右侧的舱门退房哦！');return false;
    }
    return id!=='divingroom'||current==='inn'||current===id||window.BoxAPI?.getProfile?.()?.scene===id;
  }
  const api={
    load(id,settings={}){
      id=String(id);if(!SCENES[id]||!mayTravel(id))return false;
      if(settings.immediate||!window.BoxGame||!loader())return immediate(id,settings);
      return loader().start(id,settings)!==false;
    },
    navigate(id,settings={}){
      id=String(id);if(!SCENES[id]||!mayTravel(id))return Promise.resolve(false);
      if(settings.immediate||!window.BoxGame||!loader())return Promise.resolve(immediate(id,settings));
      return loader().start(id,settings)||Promise.resolve(false);
    },
    prepare(id){const assets=assetsFor(String(id));return assets&&loader()?Promise.all([loader().prepare(assets),window.BoxSceneLoading.prepareStyles?.(String(id))]).then(([art])=>art):Promise.resolve();},
    get loading(){return !!loading?.active;},
    assetFor(id){return assetFor(String(id));},
    onHotspot(fn){hotspotHandler=typeof fn==='function'?fn:null;return api;},
    get current(){return current;},
    get name(){return sceneName(current);},
    list:Object.values(SCENES).map(s=>({id:s.id,name:s.name})),
    potion:{chapters:potionRoutes,active:potionClue},
    scenes:SCENES
  };
  window.BoxScenes=api;
  // 盒报记有每晚七点的三个地点和湿地的阵雨。粒子及持续时间是本地复原；
  // 昼夜分界来自 SceneBuilder，夜幕只用于旧配置有 sky 层的场景。
  const spectacles={
    '10':['meteor','梦乡 · 流星雨',10],coffee:['latte','咖啡馆 · 拉花泡泡',17],
    '6':['sand','吐哈拉沙漠 · 金沙旋风',28]
  };
  const skylight=new Set(['home','3','gravelDesert']);
  const hourMs=3600000,minuteMs=60000;
  let weather=null,skyTimer=0,skyClock=null;
  function clearWeather(){
    if(skyTimer)clearTimeout(skyTimer);
    skyTimer=0;
    weather?.remove();weather=null;
  }
  function leaveWeather(){skyClock=null;clearWeather();}
  function skyNow(){return window.performance?.now?.()??Date.now();}
  function refreshWeather(){
    clearWeather();
    if(!skyClock||document.hidden||current!==skyClock.id)return;
    const time=skyClock.time+Math.max(0,skyNow()-skyClock.local);
    if(counters[current])updateMerchant(time);
    const cycle=Math.floor(time/hourMs),hour=(cycle+8)%24,offset=Math.floor(time%hourMs);
    let visual=null,next=hourMs;
    if(current==='7'){
      // 每个整点重排当小时的十分钟阵雨，所有玩家使用同一个种子。
      const start=(10+((cycle*17)%35))*minuteMs,end=start+10*minuteMs;
      if(offset<start)next=start;
      else if(offset<end){visual=['rain','干巴巴湿地 · 阵雨',36];next=end;}
    }else if(skylight.has(current)){
      if(hour<5||hour>=19)visual=['night','夜幕',0];
    }else if(hour===19)visual=spectacles[current];
    // 一个房间只保留一个边界定时器，不轮询接口。后台、换图和登出都取消。
    const owner=skyClock;
    skyTimer=setTimeout(()=>{if(owner===skyClock)refreshWeather();},next-offset);
    if(!visual)return;
    const [kind,label,count]=visual;
    const layer=document.createElement('div');
    layer.id='sceneWeather';layer.className='scene-decoration';layer.dataset.kind=kind;
    layer.setAttribute('role','img');layer.setAttribute('aria-label',label);
    for(let i=0;i<count;i++){
      const p=document.createElement('i');
      const x=(31*i+7)%97,y=(19*i+9)%86;
      p.style.setProperty('--wx',x+'%');p.style.setProperty('--wy',y+'%');
      p.style.setProperty('--phase',-(offset/1000+i*0.713)+'s');
      p.style.setProperty('--size',String((60+i*13%85)/100));
      if(kind==='latte'){
        // 桌上两杯咖啡，和柜台上的第三杯。
        const [left,top]=[[261,277],[455,188],[848,300]][i%3];
        p.style.left=left-13+'px';p.style.top=top+'px';
        p.style.setProperty('--drift',(x-44)*2+'px');
      }
      layer.appendChild(p);
    }
    weather=layer;
    get('mapContainer').appendChild(layer);
  }
  window.addEventListener('box:room-ready',event=>{
    const {scene,gameTime}=event.detail||{};
    if(current!==scene||!Number.isSafeInteger(gameTime)||gameTime<0||gameTime>253402271999999)return;
    if(current!=='7'&&!skylight.has(current)&&!spectacles[current]&&!counters[current])return;
    skyClock={time:gameTime,local:skyNow(),id:current};refreshWeather();
  });
  window.addEventListener('box:scenechanged',leaveWeather);
  window.addEventListener('box:logout',leaveWeather);
  window.addEventListener('pagehide',leaveWeather);
  if(typeof document!=='undefined')document.addEventListener?.('visibilitychange',refreshWeather);

  window.addEventListener('box:scenechanged',()=>{
    clearTimeout(warmTimer);
    if(!window.BoxSceneLoading)return;
    const origin=current;
    // Warm only two nearby public exits; do not preload the entire world or
    // start any navigation, room join, quest or player-state writes.
    warmTimer=setTimeout(()=>{
      if(current!==origin||document.hidden||loading?.active||window.BoxTravel?.active)return;
      const targets=[...new Set(Object.values(SCENES[current]?.doors||{}))].filter(id=>SCENES[id]).slice(0,2);
      for(const id of targets)loader()?.prepare([assetFor(id)]).catch(()=>{});
    },1200);
  });
  window.addEventListener('pagehide',()=>{clearTimeout(warmTimer);clearNpcMasks();});
})();
