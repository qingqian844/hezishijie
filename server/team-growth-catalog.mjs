// Public tang.js proves the verbs, donation conversion, caps and daily salary
// formula. Its private server/lib/tang.js price/reward tables were not supplied.
// Values below are explicit local reconstruction, not recovered server prices.
export const TEAM_GROWTH_RULES=Object.freeze({version:'local-team-growth-v1',timezone:'Asia/Shanghai',maxLevel:100,maxBadgeLevel:20,maxRelicLevel:30,minDonation:100,maxDonation:10000,coinsPerGold:100,coinsPerContribution:1000,maxDailyContribution:10,levelGoldPerLevel:10,relicGoldPerLevel:10,relicXpPerLevel:100,badgeCoinsPerLevel:20000,maxBalance:1_000_000_000,chatMaxLength:120,chatHistory:40,chatMinIntervalMs:1500,chatPerMinute:20,
  salaryMultipliers:Object.freeze({owner:20,deputy:12,elder:8,guard:5,member:2}),
  reconstructed:Object.freeze(['升级价格随当前等级线性增长','堂器成长每捐入1堂金币加1点，升级需当前等级乘100点','俸禄官职乘数20/12/8/5/2，当前俸禄仅发盒币','免费建堂，按花名册堂等级开放320至520个席位','堂器选定与成长用于堂战和年兽，携带与卸下在堂战页面操作']),
  original:Object.freeze(['捐赠100至10000盒币，每100币换1堂金币','每1000币贡献1，日封顶10','堂级100、堂徽20、堂器30上限','每日一次俸禄按官职乘堂级乘堂徽','堂主唯一选定六种堂器之一','升级费用及俸禄道具原服务端未提供'])});
export const TEAM_RELICS=Object.freeze([['wuxing','五行金轮'],['whisk','烈焰佛尘'],['sword','七星龙渊剑'],['staff','神龙穿云杖'],['ring','幽幽蝶影环'],['fan','大力芭蕉扇']].map(([id,name])=>Object.freeze({id,name})));
export const TEAM_RANK_NAMES=Object.freeze({owner:'堂主',deputy:'副堂主',elder:'长老',guard:'百夫长',member:'堂众'});
