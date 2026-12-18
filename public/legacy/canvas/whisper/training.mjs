// The names/IDs and the training map come from the old shell. The three
// courses below are local puzzles. Both ends simulate the submitted moves.
export const levels=[
  {id:'206',name:'紧急迫降',short:'云中跑道',theme:'sky',icon:'plane',fuel:4,
    tip:'每次向前飞一格，选爬升、平飞或下降。避开雷云，取油箱补 4 格油，最后平飞进跑道。',
    cells:[
      '...#..#...',
      '..F.#...#.',
      '...#..F.#.',
      'S.#..#....',
      '...#..#..E',
      '....#..##.'
    ]},
  {id:'303',name:'激流勇进',short:'漩涡河谷',theme:'water',icon:'raft',
    tip:'船顺水一直漂到礁石或河岸前。沿途捞起漂流瓶，再靠岸。没有瓶子不能进码头。',
    cells:[
      'S...#.....',
      '..#....#..',
      '.#...B.#..',
      '..#..#....',
      '....#..#..',
      '.#....#..E'
    ]},
  {id:'704',name:'解救人质',short:'旧仓库',theme:'base',icon:'guard',
    tip:'先拿钥匙再过铁门。找到困在隔间的同伴，带他一起从右边的出口离开。',
    cells:[
      'S..#..#...',
      '##.#.##.#P',
      '...#......',
      '.#.#D#.###',
      'K....#...E',
      '.#.###.##.'
    ]}
];
export const dirs={u:[0,-1],r:[1,0],d:[0,1],l:[-1,0]};
export const course=id=>levels.find(level=>level.id===id);
export function replay(id,moves){
  const level=course(id);
  if(!level||typeof moves!=='string'||!/^[udlr]{0,64}$/.test(moves))return null;
  const {cells}=level,sky=id==='206',raft=id==='303';
  const state={x:0,y:cells.findIndex(row=>row.includes('S')),fuel:level.fuel??0,cargo:false,
    unlocked:false,lost:false,won:false,trail:[],collected:[]};
  for(const step of moves){
    if(state.lost||state.won||sky&&step==='l')return null;
    const [dx,dy]=dirs[step];
    let advanced=0;
    do{
      const x=state.x+(sky?1:dx),y=state.y+dy,cell=cells[y]?.[x];
      if(!cell||cell==='#'&&!sky||cell==='D'&&!state.unlocked||cell==='E'&&!sky&&!state.cargo)break;
      state.x=x;state.y=y;state.trail.push([x,y]);advanced++;
      if(sky)state.fuel--;
      if(cell==='K')state.unlocked=true;
      if(cell==='P'||cell==='B')state.cargo=true;
      if(cell==='F')state.fuel+=4;
      if('KBPF'.includes(cell))state.collected.push(x+','+y);
      if(cell==='E'&&(!sky||step==='r')){state.won=true;break;}
      if(sky&&(cell==='#'||!state.fuel||x===cells[0].length-1))state.lost=true;
    }while(raft);
    if(!advanced)return null;
  }
  if(!state.won&&moves.length>=64)state.lost=true;
  return state;
}
