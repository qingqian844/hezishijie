// 攻略团第三期招募曾要求附攻略文章。五季练笔、排序题和提示均为本机编写。
// 使用固定编号，保留已存底稿的顺序。不得把采粉场本机计分写成当年规则。
export const guideTopics={
  rush:{
    title:'隐卫冲冲冲',subtitle:'一场到手多少勇气之翼？',
    memo:'8 月 10、11 日有比赛。分数看实际拿到的隐卫经验。',
    parts:[
      '打完这一场，记下自己实际拿到的隐卫经验。',
      '每赢一场，固定拿到二十个。',
      '先加入奥运队伍。比赛日去隐卫道场切磋，也能到使命之塔打怪。',
      '把这场经验除以十。拿到一百二十点经验，就记十二个勇气之翼。'
    ],key:[2,0,3],
    clues:['先把比赛时间、去处写清楚。','再告诉伙伴结算时要看哪一项。','最后把经验换算成勇气之翼。']
  },
  course:{
    title:'勇闯试炼场',subtitle:'带精灵闯到第三关',
    memo:'8 月 12、13 日每天有五次机会。打赢第几关，就用几来算分。',
    parts:[
      '第三关打赢了，用三乘二十，得到六十个勇气之翼。',
      '先加入奥运队伍。到自己的精灵小屋，没有宝宝就先领蛋、孵蛋。',
      '每天都可以不限次数地挑战。',
      '比赛日带着精灵进试炼场。每天五次机会，先过第一关、第二关。'
    ],key:[1,3,0],
    clues:['先想想还没有精灵怎么办。','接着写每天有几次机会。','给出第三关获胜的例子。']
  },
  pollen:{
    title:'花粉大采集',subtitle:'怎样写清楚哪些是本机规则？',
    memo:'老论坛目录能证实第三场的名字。原帖正文尚缺，计分只能写明本机用法。',
    parts:[
      '先加入奥运队伍。第三场叫「花粉大采集」，从农场进蝴蝶之家。',
      '本机安排在周二、周三，每份记一个勇气之翼。当年怎样算分还待核实。',
      '挑好蝴蝶放飞，等采集结束再收花粉。先看看花粉的颜色和数量。',
      '当年的攻略已经证实，只有红色花粉才算分。'
    ],key:[0,2,1],
    clues:['开头写出第三场名称和去处。','再带读者放蝶、收花粉。','末尾分清已知史料和本机规则。']
  }
};
export const choices={
  since:['玩了不到一年','玩了一两年','玩了两年以上'],
  time:['平日有空','周末有空','时间灵活'],
  skill:['撰写图文攻略','录制视频攻略','剪辑视频攻略']
};
export function sheetData(){
  const topics=Object.fromEntries(Object.entries(guideTopics).map(([kind,{title,subtitle,memo,parts}])=>
    [kind,{title,subtitle,memo,parts:[...parts]}]));
  return {topics,choices:structuredClone(choices)};
}
export function readGuide(pack){
  if(pack.kind==='own')return {title:pack.title,text:pack.text};
  const topic=guideTopics[pack.topic];
  return {title:topic.title+' · '+topic.subtitle,text:pack.order.map(n=>topic.parts[n]).join('\n')};
}
