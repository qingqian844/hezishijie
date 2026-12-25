// Four old _loc keys. The clues refer to the signs on today's local maps.
export const stations={
  "2": {
    "room": "boxly",
    "items": [
      ["gamehall", "游戏大棚", "走进旋转木马下的门，可以玩弹珠机、双人拼图。"],
      ["snowMount", "冰淇淋雪山", "找右上方有樱桃的冰淇淋，雪山上能挖宝。"],
      ["raceTrack", "赛车场", "右下方的格子旗就是入口，想考驾照去那儿。"],
      ["dreamFactory", "白日梦工厂", "点左下角放映机的倒计时，可以去看一场电影。"]
    ]
  },
  "5": {
    "room": "nnxz",
    "items": [
      ["nongshe", "农舍", "左手边草屋有一扇圆拱门，里面有食神奶奶。"],
      ["ranch", "牧场", "沿草地上的石板小路走，顺着小牛牌找篱笆。"],
      ["flea", "跳蚤市场", "往右上方走，穿过写着 Market 的木门。"],
      ["kela", "克拉妈妈", "留意礼物盒附近的朋友，可以找她领取出生证。"]
    ]
  },
  "8": {
    "room": "mlyn",
    "items": [
      ["inn", "潜水客栈", "中间张着嘴的大鱼就是客栈，找小马枪枪问问。"],
      ["ballRoom", "章鱼歌舞城", "走向左边紫色的大章鱼，那里可以听音乐。"],
      ["ditch", "土鱼沟", "左下方的大拉链通往土鱼沟，里面还有一面镜子。"],
      ["colaShip", "可乐飞船", "右上方停着一艘斜斜的飞船，点驾驶舱附近。"]
    ]
  },
  "coffee": {
    "room": "kfg",
    "items": [
      ["cafe2", "咖啡馆2楼", "左边的木楼梯通往二楼，一人画大家猜和密室都在那里。"],
      ["g24point", "24点", "在靠窗的小圆桌旁，找两张扑克牌。"],
      ["baobaotu", "抱抱兔", "去吧台旁找这位朋友，问问珍珠的事。"],
      ["cafeOut", "巴拉布城西", "穿过挂着 EXIT 的木门就回到城西了。"]
    ]
  }
};
export const here=scene=>typeof scene==='string'&&Object.hasOwn(stations,scene)?stations[scene]:null;
export const shiftMs=120000,requestMs=30000;
export const moves=['watch','leave','serve','finish','ask','cancel','point','practice','choose'];
export const channelOK=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{12,70}$/.test(value);

// 车站的路牌与四地轮值官分开；同一个轮值台协议，资格不可通用。
const traffic={
  room:'station',
  items:[
    ['stationGuide','盒子向导','想坐观光车游览七站？找免费车票的向导。'],
    ['rallyJoin','龙争虎斗','看到一红一蓝两面队旗了吗？在那儿选队报名。'],
    ['sharingBoard','爱分享榜','和好友交换了礼盒？找车站的分享榜查看大家的记录。'],
    ['isleMail','恐龙岛求救信','想帮恐龙岛填平漩涡，就找那封从天而降的信。']
  ]
};
// Fourth summer traffic detail. Only the four locations are known.
// The clues refer to today's local doors, and village duty is a different job.
const posts={
  '1':traffic,
  '5':{room:'village',items:stations['5'].items},
  '7':{room:'wetland',items:[
    ['treeHouse','魔法树屋','要找 PANDA 神和炼制成长剂的大锅？请进树上的屋子。'],
    ['soccer','多人足球','想和同伴组队踢球？找湿地的足球入口。'],
    ['rainmaking','人工降雨','想让干巴巴的土地喝点水？试试人工降雨。'],
    ['moodnote','心情面包机','想把心事做成小面包？看看湿地的面包机。']
  ]},
  dinosaur:{room:'island',items:[
    ['dinosaurO','海滩','想沿原路回到海边和码头？请走回海滩的出口。'],
    ['tribe','土著部落','要去拜访岛上的居民？那里就是他们的部落。'],
    ['avatarMachine','沉睡器','想变成一只小恐龙？找岛上的沉睡器。'],
    ['forest','恐龙丛林','准备好探索恐龙的家了吗？认准丛林入口。']
  ]}
};
export const trafficStop=scene=>typeof scene==='string'&&Object.hasOwn(posts,scene)?posts[scene]:null;
export const boardFor=(scene,officer=scene==='1')=>officer?trafficStop(scene):here(scene);
