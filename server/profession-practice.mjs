// Episode 1 shows the two career cards but not their lessons. These are
// original exercises using the rules and illustrations in this checkout.
import {SPIRIT_RULES,SPIRIT_SPECIES} from './spirit-catalog.mjs';
import {medicineRows} from './spirit-medicines.mjs';
import {trialGuardian} from './spirit-sanctuary.mjs';

const keys=new Map();
const make=(title,choices,choice,why,extra={})=>({title,choices,choice,why,...extra});
function unit(id,professionId,title,prerequisite,rows){
  const lessons=rows.map(({choice,why,choices,board,images,...rest},index)=>{
    if(!choices[choice]||new Set(choices).size!==3||choices.length!==3)throw Error(id+': invalid exercise');
    keys.set(id+':'+index,Object.freeze({choice,why}));
    return Object.freeze({...rest,durationMs:0,choices:Object.freeze(choices),
      ...(board?{board:Object.freeze(board)}:{}),...(images?{images:Object.freeze(images)}:{})});
  });
  return Object.freeze({id,professionId,title,sourceTitle:'local',prerequisite,practice:true,
    materials:Object.freeze([]),lessons:Object.freeze(lessons)});
}
export const practiceSolution=(id,index)=>keys.get(id+':'+index);

const lines=[
  [['......O','..O..C.','...A...','.XXBXX.','......O','.O.....','.......'],1,'这条横线两边各有两颗黑棋。'],
  [['O....C.','..X....','..X....','..A....','..X..B.','.OX..O.','....O..'],0,'第 3 列断开了，填上空缺就能连五。'],
  [['....O..','.X...A.','..X....','.O.C.O.','....X..','..B..X.','...O...'],2,'从左上到右下，补上正中的一颗。'],
  [['..X....','.A...O.','..X.O..','...O..X','..B....','.O..C..','...X...'],1,'白棋在斜线上还缺一颗，先封住缺口。'],
  [['..XA...','.......','X.....X','..OOCOO','.X...B.','.......','.......'],2,'看第 4 行，堵住两对白棋之间的空位。']
].map(([board,index,why],i)=>make(i<3?'黑棋落在哪里能立即连成五子？':'轮到黑棋，哪一步能挡住白棋连五？',
  ['A','B','C'],index,why,{board,legend:i<3?'● 你执黑棋　○ 对手执白棋':'● 你执黑棋　○ 防守白棋'}));

const routes=[
  [['#######','#..#..#','#..#..#','#@.$.*#','#..#..#','#..#..#','#######'],['↑→→','→→→','→↓→'],1,'向右走近木箱，再向右推两格。'],
  [['#######','#.....#','#..*..#','#..$..#','#...#.#','#@..#.#','#######'],['→↑→↑','→↑↑→','→→↑→'],0,'先走到箱子正下方，再推上去。'],
  [['#######','#.....#','#.#...#','#.*.$.#','#....@#','#..#..#','#######'],['←↑←','↑←→','↑←←'],2,'先向上绕到右边，连续向左推两格。'],
  [['#######','#.....#','#..$..#','#..#.*#','#.@#..#','#.....#','#######'],['↑↑→→↑→↓','↑↑→↑→↓↓','↑↑→→↓→↑'],0,'先向右推两格，再绕到上方向下推。'],
  [['#######','#....@#','#.##..#','#...$.#','#.#...#','#.*...#','#######'],['←↓↓↓→↓←','↓↓←↑←↓↓','←↓↓↓→↓←←'],2,'先把箱子推到底，再绕到右边向左推两格。']
].map(([board,choices,index,why])=>make('每箭头走一格，哪条路线能把箱子推到星星？',
  choices,index,why,{board,legend:'笑脸是你　棕色是箱子　灰墙不能穿'}));

const numbers=[
  ['1  2  3  4',['1＋2＋3＋4','1×2×3×4','4×3＋2－1'],1,'2×3×4 就是 24，再乘 1 不变。'],
  ['2  3  4  6',['(6＋4－2)×3','6×(4＋3－2)','(6＋2)×(4－3)'],0,'先凑成 8，乘以 3 就得到 24。'],
  ['1  3  5  8',['(8－5)×(3＋1)','8×3＋5－1','(8－3)×5－1'],2,'5 乘 5 得到 25，再减去 1。'],
  ['2  4  6  8',['(8－2)×(6－4)','8×6÷(4－2)','(8＋4)×6÷2'],1,'8×6 是 48，除以 2 得到 24。'],
  ['3  3  8  8',['(8÷3)×(8＋3)','(8－3)×(8－3)','8÷(3－8÷3)'],2,'括号里 3 减 8/3 等于 1/3，8 除以 1/3 得 24。']
].map(([cards,choices,index,why])=>make('每张牌只用一次，哪个算式等于 24？',choices,index,why,{cards,legend:'先算括号，再算乘除，最后算加减'}));

const care=[
  make('想让仓库里的精灵跟着你，第一步做什么？',['放入背包','开始培养','放入放生箱'],0,'在仓库点携带，回到随身背包再选跟随。'),
  make('随身精灵背包有几个位置？',['3 个','5 个','9 个'],1,'随身有 '+SPIRIT_RULES.bagSlots+' 个位置。放回仓库可以腾出空位。'),
  make('想保留精灵，又想把它从随身背包卸下，选哪个？',['培养','跟随','放回仓库'],2,'放回仓库会收回跟随，不会失去这只精灵。'),
  make('体力和魔法值都没满，不消耗药品又想补满怎么办？',['改技能','休息','跟随'],1,'在背包选择休息可以补满两项，实际休息要花 '+SPIRIT_RULES.restPrice+' 盒币。'),
  make('不小心点了放生，到哪里可以接回这只精灵？',['放生箱','孵蛋器','精灵蛋商店'],0,'放生的伙伴会留在放生箱，找它并选择接回。')
].map((q,i)=>({...q,images:[SPIRIT_SPECIES[i%4].image],legend:'实习情境 · 不会移动或消耗精灵'}));

const remedies=[
  [['leaf','spring','lemon'],'只补 15 点魔法值，应该拿哪一瓶？',1],
  [['berry','lemon','spring'],'哪一种可以一次恢复 40 点生命值？',0],
  [['leaf','spring','vitality'],'要同时补 40 生命和 20 魔法，选哪个？',2],
  [['20003','20001','20002'],'哪颗糖果能补 15 生命，不补魔法？',1],
  [['20003','20002','20001'],'想一次补 10 生命和 8 魔法，选哪颗糖果？',0]
].map(([ids,title,index])=>{
  const items=ids.map(id=>medicineRows({medicines:{[id]:1}})[0]),item=items[index];
  return make(title,items.map(m=>m.name),index,item.name+'：'+item.description.split('。')[0]+'。',
    {images:items.map(m=>m.image),legend:'精灵药箱 · HP 是生命，MP 是魔法'});
});

const shrines=[
  ['trialFire',[0,1,2]],['trialWater',[3,0,2]],['trialWood',[2,1,0]],['trialThunder',[3,2,0]]
].map(([id,order])=>{
  const guardian=trialGuardian(id),party=order.map(n=>SPIRIT_SPECIES[n]);
  const index=party.findIndex(s=>s.id===guardian.weak),spirit=party[index];
  return make(guardian.label+'里，谁对'+guardian.name+'有优势？',party.map(s=>s.name),index,
    spirit.name+'的'+spirit.elementName+'属性对付'+guardian.mark+'属性使者有优势。',{images:party.map(s=>s.image),legend:'救援实习 · 四殿各有一枚印记'});
});
shrines.push(make('救米诺还差雷之印记，应该去哪里挑战？',['木皇宫','雷神殿','水神宫'],1,
  '击败雷神使者。赢齐四枚印记后，再去洞穴救米诺。',{cards:'火  水  木  ？',legend:'已有三枚印记，最后一站在哪里？'}));

export const PRACTICE_COURSES=Object.freeze([
  unit('gamer-grid','gamer','五子连珠',null,lines),
  unit('gamer-box','gamer','推箱巧路','gamer-grid',routes),
  unit('gamer-count','gamer','巧算二十四','gamer-box',numbers),
  unit('angel-care','angel','陪伴精灵',null,care),
  unit('angel-kit','angel','精灵小药箱','angel-care',remedies),
  unit('angel-shrine','angel','救援米诺','angel-kit',shrines)
]);
