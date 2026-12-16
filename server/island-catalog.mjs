// config.xml game_808/809/811/812 and item definitions. Prices are from
// the old catalogue. Puzzles, token yields and points are local rules.
const entries=[
  ["12073","实力拍",200,"拯救恐龙蛋，每拍驱赶范围由 3×3 扩大到 5×5。"],
  ["12074","潜力谷",200,"丛林捕鸟，多一次撒谷机会。"],
  ["12075","碰碰球",200,"丛林鼻涕龙，粘液也覆盖左右相邻格。"],
  ["12076","引力钩",200,"果实大丰收，额外移动 4 步。"],
  ["12079","土贝",30,"恐龙岛游戏获得，银行可兑换盒币。"],
  ["12080","龙牙",30,"恐龙岛游戏获得，银行可兑换盒币。"],
  ["12082","咯吱鸟",30,"丛林捕鸟成功获得，复活翼龙的伙伴。"],
  ["12114","恐龙蛋",2000,"在恐龙丛林赶走飞虫，拯救恐龙蛋。"]
];
export const islandItems=entries.map(([id,name,price,note,bound=false])=>({
  id,name,price,note,bound,icon:'/legacy/UI/item/'+id+'.svg'
}));
const byId=new Map(islandItems.map(row=>[row.id,row]));
export const islandItem=id=>byId.get(String(id));
export const activities=[
  ["bird","丛林捕鸟","forest","12074","12082","12080","撒一把谷子，吸引同一横排和竖列的鸟。用最少的谷子招来全部 6 只。"],
  ["nest","拯救恐龙蛋","forest","12073","12114","12080","点击草丛，赶走周围九格的飞虫。四拍之内让蛋巢恢复安静！"],
  ["glue","丛林鼻涕龙","dinosaur","12075","","12080","看箭头，点它即将跳到的格子。跳出边界会从同一排另一端出现。5 次粘住 4 只。"],
  ["fruit","果实大丰收","tribe","12076","","12079","任选一个起点，再沿上下左右相邻格移动。14 步内收完 9 个果实，可走回头路。"]
].map(([key,name,room,tool,extra,token,guide])=>({key,name,room,tool,extra,token,guide}));
export const supplies=activities.map(row=>row.tool);
export const tokens=['12079','12080'];
