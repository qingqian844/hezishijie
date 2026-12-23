/* The journal, active map pin and door handler all use this route sheet.
   This is navigation data only. The server checks the live step and answers. */
(function(root){
  'use strict';
  const sites={
    tribe:['dinosaur','tribe'],coffee:['3','cafe'],10:['10','glassClue'],
    peanutplanet:['10','planet'],1:['1','glassClue'],townHall:['4','townHall'],treeHouse:['7','treeHouse'],
    6:['6','glassClue'],book:['4','book'],inn:['8','inn'],midao:['1','secretWay'],raceTrack:['2','raceTrack'],
    baozipu:['3','baozipu'],ditch:['8','ditch']
  };
  const chapters=[
    {key:'strange',title:'古怪的米诺',start:'米诺在恐龙岛找到一面会说话的镜子。去土著部落，听听她许了个什么愿吧！',
      scenes:[['tribe','魔镜','去土著部落'],['coffee','找菠菜','去咖啡馆'],['10','喊奶泡','前往梦乡'],
        ['peanutplanet','呼唤米诺','去花生星球'],['1','车站调查','回中央车站']]},
    {key:'pocket',title:'米诺的古怪魔镜',start:'巴拉布市长接到了好几份争吵的报告。跟上米诺，看看她口袋里藏着什么。',
      scenes:[['townHall','市长委托','去议事厅'],['coffee','菠菜的发现','去咖啡馆'],['peanutplanet','米诺的口袋','去花生星球'],
        ['10','奶泡的镜子','前往梦乡'],['1','人群里的光','回中央车站'],['treeHouse','查魔法书','去魔法树屋']]},
    {key:'secret',title:'魔镜的背后',start:'吐哈拉沙漠里出现了大小眼。去问问他，再帮小帅菇备好五份米当老，一起守住仙菇！',
      scenes:[['6','大小眼','去吐哈拉沙漠'],['book','问啾啾','去盒子书屋'],['inn','小帅菇','去潜水客栈'],
        ['inn','送干粮','给小帅菇送干粮'],['midao','铁甲守卫','去密道'],['raceTrack','问松鼠','去赛车场'],
        ['baozipu','魔镜母体','去包子铺']]},
    {key:'awaken',title:'消失的魔镜',start:'魔镜母体为什么不说话？请 Panda 神查看镜子，去土鱼沟找一棵挂着小灯笼的草。',
      scenes:[['treeHouse','沉睡的魔镜','去魔法树屋'],['ditch','找巴布草','去土鱼沟'],
        ['treeHouse','唤醒魔镜','回魔法树屋'],['1','排队照镜','去中央车站']]}
  ];
  function active(books){
    for(const chapter of chapters){
      const step=books?.[chapter.key]?.step??0,clue=chapter.scenes[step];
      if(step===chapter.scenes.length)continue;
      if(!clue)return null;
      const [room,caption,label]=clue,[area,door]=sites[room];
      return {chapter,step,room,area,door,caption,label};
    }
    return null;
  }
  root.BoxGlass={chapters,sites,active};
})(window);
