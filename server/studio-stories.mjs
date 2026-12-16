// Knowledge of the 16 dates is not knowledge of those missing magazine pages.
// The three new articles below recount play in the supplied recordings.
import {ApiError} from './auth.mjs';

export function checkStory(value){
  const reject=()=>{throw new ApiError(400,'STORY_TEXT','题目 1～24 字，正文 10～800 字，请不要输入链接或特殊控制符。');};
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>k!=='title'&&k!=='text'))reject();
  function clean(field,min,max,multiline){
    if(typeof field!=='string')reject();
    const v=field.replace(/\r\n?/g,'\n').trim().normalize('NFC');
    if([...v].length>max||[...v.replace(/\s/gu,'')].length<min||
      /[<>\p{Cs}\p{Cf}\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]|(?:https?:\/\/|www\.)/iu.test(v)||
      !multiline&&v.includes('\n')||!/[\p{L}\p{N}]/u.test(v))reject();
    return v;
  }
  return {title:clean(value.title,1,24,false),text:clean(value.text,10,800,true)};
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
第二年春天，我摘下第一片叶子，贴在回信上。这次我知道地址了：风铃邮局，转交给正在等春天的人。`]
].map(([key,title,text])=>({id:'story-'+key,title:'书屋示范',content:checkStory({title,text}),state:'lesson',mine:false}));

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
