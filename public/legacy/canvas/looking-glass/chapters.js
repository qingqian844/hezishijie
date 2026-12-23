/* The journal, active map pin and door handler all use this route sheet.
   This is navigation data only. The server checks the live step and answers. */
(function(root){
  'use strict';
  const sites={
    tribe:['dinosaur','tribe'],coffee:['3','cafe'],10:['10','glassClue'],
    peanutplanet:['10','planet'],1:['1','glassClue'],townHall:['4','townHall'],treeHouse:['7','treeHouse']
  };
  const chapters=[
    {key:'strange',title:'古怪的米诺',start:'米诺在恐龙岛找到一面会说话的镜子。去土著部落，听听她许了个什么愿吧！',
      scenes:[['tribe','魔镜','去土著部落'],['coffee','找菠菜','去咖啡馆'],['10','喊奶泡','前往梦乡'],
        ['peanutplanet','呼唤米诺','去花生星球'],['1','车站调查','回中央车站']]},
    {key:'pocket',title:'米诺的古怪魔镜',start:'巴拉布市长接到了好几份争吵的报告。跟上米诺，看看她口袋里藏着什么。',
      scenes:[['townHall','市长委托','去议事厅'],['coffee','菠菜的发现','去咖啡馆'],['peanutplanet','米诺的口袋','去花生星球'],
        ['10','奶泡的镜子','前往梦乡'],['1','人群里的光','回中央车站'],['treeHouse','查魔法书','去魔法树屋']]}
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
