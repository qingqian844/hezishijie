// 7k7k 501597 confirms the shrinking egg and the incident in the oasis.
// The ruler, token, practice moves and starting point are local.
window.BoxPotionPages.tiny={
 name:'迷你小绿仙',cover:'green',intro:'米诺给精灵蛋用了药水。到巴拉布城东点药瓶，看看精灵蛋怎么样了。',
 finish:'停止试战，先让小绿仙休息。精灵蛋变小，出招后又突然倒下，药水的秘密还没有解开。',
 rows:[
  {room:'4',action:'mino',tag:'看用药',art:['mino','egg'],title:'米诺拿出了那瓶药水',
   copy:'米诺把药水滴在故事里的精灵蛋上。快记下精灵蛋原来的大小，等会儿仔细比一比。',
   label:'看看用药后',memory:'米诺给剧情中的精灵蛋用了药水，没有打开自己的孵化箱。'},
  {room:'4',action:'inspect',tag:'量一量',art:['egg'],title:'蛋壳旁的虚线是怎么回事？',
   copy:'沿着旧轮廓放好量尺，再看看现在的精灵蛋。大小有什么变化？',measure:true,
   options:[['bigger','变大了'],['tiny','变小了'],['same','没变']],answer:'tiny',
   wrong:'虚线是原来的轮廓。比一比绿蛋和虚线有多高。',memory:'用药后，精灵蛋缩小了。量尺和虚线是本机示意，并非原始尺寸。'},
  {room:'4',action:'carry',tag:'带精灵',art:['green'],title:'带谁去绿洲呢？',
   copy:'迷你小绿仙想试试身手。选出要带去绿洲的伙伴，手记会记下它的名字。',
   options:[['mine','自己的精灵'],['green','剧情小绿仙']],answer:'green',
   wrong:'这次只带剧情里的小绿仙，不用自己的精灵。',memory:'带着故事里的迷你小绿仙去了绿洲，没换下自己的精灵。'},
  {room:'oasis',action:'trial',tag:'试身手',art:['green','warn'],title:'绿洲中的试战',
   turns:[
    {title:'第一回合 · 扬爪！',copy:'怪物高高扬起爪子，准备扑过来。先保护小绿仙，还是抢先出招？',
     answer:'guard',wrong:'爪子已经举起来了，先挡住这一击。'},
    {title:'第二回合 · 露出空隙',copy:'挡住了！怪物刚收起爪子，露出空隙。现在该怎么做？',art:['green','opening'],
     answer:'strike',wrong:'对手收回了爪子，抓住出招的机会。'}
   ],options:[['guard','举盾防守'],['strike','抓紧出招']],
   memory:'第一次怪物扬爪，先防守。第二次看到空隙再出招。两回合是本机演绎，不计入真实战斗。'},
  {room:'oasis',action:'aid',tag:'停战',art:['rest','flask'],title:'小绿仙突然倒下了！',
   copy:'赶紧停下！蛋缩小了，刚才小绿仙又出了状况。回想米诺做过的事，最可疑的是什么？',
   options:[['sand','沙地'],['potion','精灵药水'],['wind','风声']],answer:'potion',
   wrong:'从精灵蛋变小之前，想想米诺给它用了什么。',memory:'小绿仙在绿洲出现异常。先停止战斗，继续调查药水。'}
 ]
};
