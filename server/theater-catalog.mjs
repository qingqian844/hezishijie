// Role IDs, act ordering and prop names are recovered. Dialogue/timing are local reconstructions.
export const THEATER_RULES=Object.freeze({cueDurationMs:2000,reconstructed:true,participationCost:0,independentRewards:false});
const role=(id,name,artIndex,description,descriptionSource)=>({id,name,artIndex,description,descriptionSource});
const redRoles=[
  role('10219','小红帽',0,'外表单纯善良，内心勇敢正义。爱戴一顶红色的帽子。','config.xml:485, costume10241'),
  role('10220','大灰狼',1,'有点自恋，还超级爱吃肉。看见白胖鲜美的小红帽口水就流个不停。','config.xml:514, costume10270'),
  role('10222','外婆',2,'慈爱可亲的外婆，常年独自居住在森林深处。','config.xml:486, costume10242; original10222 name奶奶'),
  role('10221','猎人',3,'有点鲁莽，手艺一般。一直在追捕大灰狼。','config.xml:513, costume10269'),
  role('10223','一棵树',4,'森林里最寂寞的一棵树。','config.xml:481, costume10237'),
];
const dragonRoles=[
  role('10230','丑小龙',5,'带着梦想出发的小龙。','local reconstruction; role name config.xml:474'),
  role('10231','哈皮猪',6,'和伙伴一起踏上寻梦之路。','local reconstruction; role name config.xml:475'),
  role('10232','矮子精',7,'冒险路上的小伙伴。','local reconstruction; role name config.xml:476'),
  role('10233','迷唇妹',8,'为伙伴加油的朋友。','local reconstruction; role name config.xml:477'),
  role('10234','利牙哥',9,'和朋友并肩面对困难。','local reconstruction; role name config.xml:478'),
];
const act=(sceneId,name,artIndex,roles,lines)=>({sceneId,name,artIndex,cues:lines.map((text,index)=>({id:sceneId+'-'+index,roleId:roles[index].id,text,durationMs:THEATER_RULES.cueDurationMs})),source:'original scene XML; dialogue is local reconstruction'});
export const THEATER_STORIES=Object.freeze([
  {id:'red-riding-hood',title:'小红帽',roles:redRoles,source:{roles:'config.xml:463–467 and saved video0320-c23',acts:'1022/1024/1025.xml',synopsis:'paraphrase of visible video gist; not a verbatim recovery',scriptRecovered:false},
    synopsis:'小红帽带着点心，穿过森林去看望生病的外婆。路上，她遇见了大灰狼。\n\n大灰狼哄骗小红帽，抢先来到外婆家，还冒充外婆等待小红帽。幸好猎人赶来，救出了小红帽和外婆。',
    acts:[
      act(1022,'饥饿的大灰狼',0,[redRoles[4],redRoles[1],redRoles[0],redRoles[3],redRoles[2]],['我们的故事开始了！','肚子好饿呀，我得去森林里找些吃的。','我要把点心送给外婆，她一定会高兴的！','今天森林里很安静，我去附近看看。','小红帽还没来，希望她一路平安。']),
      act(1024,'外婆的小屋',1,redRoles,['外婆，我来看您了！您的声音怎么和平时不一样？','我在这里等你呢，快到床边来吧。','救命呀！有谁能听见我的声音？','咦，小屋里有动静，我得进去看看。','小屋就在河边。朋友需要帮助的时候，我们不能走开。']),
      act(1025,'朋友的帮助',2,redRoles,['谢谢你救了我们，以后我一定会更加小心！','哎呀，被发现了！我还是快点走吧！','平安就好，大家一起吃点心吧。','互相帮助，就能让森林里的每一天更安全。','小红帽和外婆团聚了，森林又恢复了快乐。']),
    ]},
  {id:'ugly-dragon',title:'丑小龙的梦想',roles:dragonRoles,source:{roles:'config.xml:474–478 and saved video0326-f2',acts:'1028/1031/1030/1029.xml',synopsis:'local paraphrase based on visible seeking-a-dream theme',scriptRecovered:false},
    synopsis:'为了寻找梦想，丑小龙和伙伴们离开农舍，踏上了寻梦之路。\n\n他们穿过森林，面对食人花和龙牙山洞里的困难。旅程让伙伴们明白：勇敢和互相帮助，会让梦想一步一步长大。',
    acts:[
      act(1028,'从农舍出发',3,dragonRoles,['我想去寻找自己的梦想，你们愿意和我一起出发吗？','当然愿意！我带上了路上的干粮。','前面的路很长，大家不要走散。','有朋友在身边，就有勇气迈出第一步。','我们从这间农舍出发，一起向前走！']),
      act(1031,'森林里的考验',4,dragonRoles,['这朵花好大！我们得想办法安全地过去。','先停一停，看看旁边有没有别的路。','我发现了一条藏在草丛里的小路！','我来提醒后面的伙伴，大家跟紧。','不要慌张，齐心协力就能走出森林。']),
      act(1030,'龙牙山洞',5,dragonRoles,['山洞里的影子真吓人，可我不想放弃。','我在这里陪着你，我们慢慢往前走。','避开那些尖尖的石头，小心脚下。','前面有光！出口一定就在附近。','大家互相照应，我们一起走过这段路。']),
      act(1029,'梦想继续长大',6,dragonRoles,['回到农舍，我发现自己比出发时勇敢了。','这次冒险里，最开心的是认识了好伙伴。','遇到困难的时候，朋友总会伸出手。','梦想不是一个人躲起来想，是一起努力。','新的旅程还在前方，我们继续出发吧！']),
    ]},
]);
export function theaterCatalog(){return {stories:THEATER_STORIES,rules:THEATER_RULES};}
