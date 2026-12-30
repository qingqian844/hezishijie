// Knowledge of the 16 dates is not knowledge of those missing magazine pages.
// The three new articles below recount play in the supplied recordings.
import {ApiError} from './auth.mjs';

// 专题见第 45、46 期、2010 年 9 月 1 日和 2012 年 11 月 7 日盒报。旧自由稿省略 topic。
export const STORY_TOPICS=Object.freeze({
  free:'自由创作',dream:'经典梦话',holiday:'国庆专题',moon:'中秋趣事',school:'新学期',gratitude:'我做的感恩事',hero:'我的英雄梦',
  newYear:'新年“新”气象', // 2013 年 1 月 24 日盒报 132
  relayBell:'接龙 · 第十三声',
  relayLetter:'接龙 · 倒着的信',
  relayBubble:'接龙 · 泡泡渡船',
  relaySeed:'接龙 · 走丢的树'
});

// 2012-04-26 的介绍只说明从四篇中挑一篇续写。以下开头为本机新写。
// 已投稿作品按键读取开头。新增故事请分配新键，保留旧开头。
export const STORY_OPENINGS=Object.freeze({
  relayBell:'中央车站的钟刚敲完十二下，我的口袋里又响了一声。',
  relayLetter:'书架背后掉出一封信。信上的字全是倒着的，落款却是明天的我。',
  relayBubble:'下雨那天，一只巨大的泡泡停在码头。船长探出头，问谁要去云的背面。',
  relaySeed:'清早，农场里只剩下一串小脚印。昨晚种下的那棵树，自己走了。'
});
const plain=s=>s.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu,'');
const openingTexts=Object.values(STORY_OPENINGS).map(plain);
export function checkStory(value){
  const hero=value?.topic==='hero';
  const reject=()=>{
    if(hero)throw new ApiError(400,'STUDIO_HERO_TEXT','请在【参赛】后写 1～20 字题目和 100～800 字正文，勿含链接或特殊控制符。');
    throw new ApiError(400,'STORY_TEXT','题目 1～24 字，正文 10～800 字，请不要输入链接或特殊控制符。');};
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['title','text','topic'].includes(k)))reject();
  if(Object.hasOwn(value,'topic')&&(typeof value.topic!=='string'||!Object.hasOwn(STORY_TOPICS,value.topic)))
    throw new ApiError(400,'STORY_TOPIC','请选择投稿箱里的专题。');
  function clean(field,min,max,multiline){
    if(typeof field!=='string')reject();
    const v=field.replace(/\r\n?/g,'\n').trim().normalize('NFC');
    if([...v].length>max||[...v.replace(/\s/gu,'')].length<min||
      /[<>\p{Cs}\p{Cf}\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]|(?:https?:\/\/|www\.)/iu.test(v)||
      !multiline&&v.includes('\n')||!/[\p{L}\p{N}]/u.test(v))reject();
    return v;
  }
  const draft={title:clean(value.title,1,24,false),text:clean(value.text,hero?100:10,800,true)};
  if(hero){
    const marker='【参赛】',name=draft.title.slice(marker.length);
    if(!draft.title.startsWith(marker)||name.includes(marker)||clean(name,1,20,false)!==name)reject();
  }
  if(Object.hasOwn(STORY_OPENINGS,value.topic)){
    const supplied=plain(draft.text);
    if(openingTexts.some(opening=>supplied.includes(opening)))
      throw new ApiError(400,'STORY_OPENING','开头会自动排在前面，请只写自己的续文。');
  }
  if(value.topic&&value.topic!=='free')draft.topic=value.topic;
  return draft;
}
export const STORY_EXAMPLES=[
  ['station','最后一张站票',`中央车站的钟慢了三分钟。小南站在钟下，攥着一张站票。末班车只卖最后一张票，而他约了一个很久没见的朋友。
“别等了。”烦不怕说，“钟响了就要发车啦。”
小南低头，把站票折成一架飞机。飞机越过路灯，越过站牌，落到一个提着行李的小盒子脚边。
“给我的？”对方捡起飞机。
“给你的。我明天再走。”
那只小盒子笑了：“可是，我刚刚才到呀。”
钟走完那三分钟，他们也走过了站台。那天晚上，末班车走得很空，两个人却说了很多很多话。`],
  ['rain','一片特别小的云',`在吐哈拉沙漠，有一片小得连影子都找不到的云。
大云们去远方的山谷开会，它留在原地，想给沙地浇一次水。它攒了一天，才攒出一滴。水滴落进沙里，眨眼就看不见了。
第二天，它又在同一个地方下了一滴雨。第三天也是。
后来，路过的人们发现了一株仙人掌。它撑着小小的伞，伞底下有一小块阴凉。
“原来我的影子在这里呀。”小云高兴地说。`],
  ['post','寄给春天的信',`邮局门口多了一封没写地址的信，信封上只有一片叶子。
伊妹妹把它交给了我。我跑遍了城西的每一棵树，它们都摇摇头。傍晚我回到小家，院子里那棵光秃秃的树忽然伸出一根枝条。
“你一直在等这封信吗？”
枝条轻轻碰了碰信封。一粒小种子掉出来，滚进了花盆里。
第二年春天，我摘下第一片叶子，贴在回信上。这次我知道地址了：风铃邮局，转交给正在等春天的人。`],
  // 为旧栏目新写的示范，不冒充当年的玩家稿件。
  ['dream','我把月亮吹跑了',`梦里我在书屋吹泡泡，最大的那只把月亮包了起来。它一路飘到中央车站，乖乖排在了买票的队尾。
“去哪儿呀？”我问。
“去你的枕头旁边。天都快亮了，你还没醒呢！”`,'dream'],
  ['holiday','车票背面',`放假第一天，我们在车票背面画了一张旅行地图。
本想去很远很远的地方，结果在湿地踢了一上午球，下午又回城东看画。晚上摊开车票，发现没走几步的那条线旁边，已经挤满了新认识的朋友的名字。`,'holiday'],
  ['moon','第五块月饼',`四个小盒子分五块月饼，谁也不肯拿最后一块。最小的那位悄悄把盘子放在窗台上。
等了一会儿，云散了。盘子里一块圆月饼，天上一块圆月亮。他拍着手说：“看，月亮也拿到它的那份啦！”`,'moon'],
  ['school','我的新同桌',`开学第一堂课，老师让我们画一条回家的路。我的路在纸的右边断了，同桌的路刚好从左边开始。
把两张纸拼起来，我们才发现，每天放学，都可以一起走一大段呢。`,'school'],
  ['gratitude','星期五那一格',`书屋的值日表上，星期五那一格是空的。偏偏每到星期一，书架上的书都站得最直。
这个星期五，我把画笔落在了窗台上。回来取时，啾啾主编正蹲在最下面一层，拿小刷子掸书脊上的灰。她一边刷，一边把夹在书里的树叶放进信封，等失主来找。
“我还以为周末书会自己排队呢！”我说。她递给我另一把小刷子。
我们忙到月亮爬上窗台。临走前，我在星期五那一格画了两把并排的小刷子。`,'gratitude']
].map(([key,title,text,topic])=>({id:'story-'+key,title:'书屋示范',
  content:checkStory({title,text,...(topic?{topic}:{})}),state:'lesson',mine:false}));

export const MOOK_DATES=['20110617','20110601','20110517','20110504','20110415','20110401','20110315','20110303',
  '20110125','20110113','20101227','20101207','20101129','20101112','20101029','20101015'];

export const MOOK=[
  {id:'garage',title:'把第一辆苹果车开回家',art:'garage',source:'第 1 集 · 10:05—12:47',
    body:`跑跑的车库里，工具箱上方亮起了一道小闪电。刚刚领到的苹果车没有花哨的装饰，第一次训练，倒要认真地等上一分钟。
先找跑跑，再翻开「小车攻略」。从小车训练里选中苹果车，做一次基础训练。别急着出门，看看工具箱上的任务，领完「初来乍到」，普通轮胎也能造了。`,
    note:'你还记得第一件装到车上的零件是什么吗？'},
  {id:'farm',title:'一本小小的农场账',art:'farm',source:'第 2 集 · 19:58—22:26',
    body:`开着小车路过农贸市场，总以为货架上最显眼的一罐种子，一定也是最划算的。真在自己的田里试一轮，才发现产量和经验是两笔不同的账。
多产草莓的一格地预计收四十五个果实，多产爱心泡泡是五十个。点子草和满天星都是十二个，但经验不一样。点开种子罐，读完小卡片再买，回农场时就知道先种哪一种了。`,
    note:'留下一块地，种点只因为喜欢才买的种子吧。'},
  {id:'dada',title:'两个人的海上值班表',art:'dada',source:'第 3 集 · 07:42 起',
    body:`出门前，约好各自在码头见。有人去看救生圈，有人跑到潜水艇旁找鲨鱼帽。谁也不想错过哒哒号。
舷窗中的海岸越来越远，才发现海上的功课不只是等船开。遇到海怪时，看看身边的同伴，找到绿色握柄，大家得一起想办法。
下次出航，除了确认出发时间，再约一个能一起看海的人。`,
    note:'船舱里最好看的不是方向盘，是窗外慢慢后退的海岸。'}
];
