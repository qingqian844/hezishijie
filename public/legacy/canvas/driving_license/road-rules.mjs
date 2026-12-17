// game_803 survives only as a title and a licence. The three circuits and
// input rules are local. Keep simulation identical in the browser and store.
export const courses=[
  {name:'弯道热身',face:1,limit:18,reverse:false,tip:'通过 ①、②，车头向右开进车位。',
   rows:[
    '##...###',
    '#..2..P#',
    '#.#.##.#',
    '#1#.#..#',
    '#...#.#.',
    '#S#.....'
   ]},
  {name:'倒车入库',face:2,limit:26,reverse:true,tip:'过两面旗后，从下方倒进左侧车位。',
   rows:[
    '####...#',
    '#P#.2..#',
    '#.#.##.#',
    '#...#.1#',
    '###.#..#',
    '#...#.S#'
   ]},
  {name:'折返绕桩',face:2,limit:38,reverse:true,tip:'按 ①、②、③ 折返，车头朝下倒进右上角。',
   rows:[
    '#..3..#P',
    '#.#.#.#.',
    '#1#.#...',
    '#.#.###.',
    '#...2..#',
    '#S##..##'
   ]}
];
const vectors=[[0,-1],[1,0],[0,1],[-1,0]];
export function drive(track,path){
  const {rows,face,limit,reverse}=track,grid=rows.join(''),width=rows[0].length;
  const at=grid.indexOf('S'),flags=grid.match(/[1-9]/g).length;
  const car={x:at%width,y:Math.floor(at/width),face:0,next:1,parked:false};
  if(typeof path!=='string'||/[^FLRB]/.test(path))return {...car,error:'command'};
  if(path.length>limit)return {...car,error:'limit'};
  for(const key of path){
    if(car.parked)return {...car,error:'finished'};
    if(key==='L'||key==='R'){
      car.face=(car.face+(key==='L'?3:1))%4;
      continue;
    }
    const [dx,dy]=vectors[car.face],step=key==='F'?1:-1;
    const x=car.x+dx*step,y=car.y+dy*step,tile=rows[y]?.[x];
    if(!tile||tile==='#')return {...car,error:'crash'};
    const flag=Number(tile);
    if(flag>car.next||tile==='P'&&car.next<=flags)return {...car,error:'order'};
    if(tile==='P'){
      if(reverse&&key!=='B')return {...car,error:'reverse'};
      if(car.face!==face)return {...car,error:'face'};
      car.parked=true;
    }
    if(flag===car.next)car.next++;
    car.x=x;car.y=y;
  }
  return car;
}
