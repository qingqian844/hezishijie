// Puzzle coordinates are row-major. Issue boards on the server; the client
// plays locally, then the server replays the entire solution on the saved board.
export const WIDTH=5,HEIGHT=4;
const deck=()=>Array.from({length:WIDTH*HEIGHT},(_,i)=>i);
const row=i=>Math.floor(i/WIDTH),col=i=>i%WIDTH;
const inside=i=>Number.isInteger(i)&&i>=0&&i<WIDTH*HEIGHT;
const lengths={bird:3,nest:4,glue:5,fruit:14};
const shuffle=(list,rand)=>{
  for(let i=list.length-1;i>0;i--){const j=rand(i+1);[list[i],list[j]]=[list[j],list[i]];}
  return list;
};
export function issue(game,boost,rand){
  if(!Object.hasOwn(lengths,game)||typeof boost!=='boolean')throw Error('island board');
  const order=shuffle(deck(),rand);
  if(game==='bird')return {game,boost,marks:order.slice(0,6)};
  if(game==='nest')return {game,boost,marks:order.slice(0,12)};
  if(game==='glue'){
    const jumps=Array.from({length:5},()=>[rand(20),[-2,-1,1,2][rand(4)]]);
    return {game,boost,jumps};
  }
  // Populate a random, continuous section of a serpentine walk. Moving
  // backwards, mirroring and reordering the axes keeps each board solvable.
  const vertical=rand(2),flipX=rand(2),flipY=rand(2);
  const stride=vertical?HEIGHT:WIDTH;
  const path=deck().map(i=>{
    const a=Math.floor(i/stride),b=a%2?stride-1-i%stride:i%stride;
    const x=vertical?a:b,y=vertical?b:a;
    return (flipY?HEIGHT-1-y:y)*WIDTH+(flipX?WIDTH-1-x:x);
  });
  const start=rand(8);
  return {game,boost,marks:shuffle(path.slice(start,start+13),rand).slice(0,9)};
}
const jumpTo=([index,delta])=>row(index)*WIDTH+(col(index)+delta+WIDTH)%WIDTH;
const touches=(a,b)=>Math.abs(row(a)-row(b))+Math.abs(col(a)-col(b))===1;
export function play(board,moves){
  const {game,boost,marks,jumps}=board;
  const max=lengths[game]+(boost?({bird:1,nest:0,glue:0,fruit:4})[game]:0);
  if(!Array.isArray(moves)||moves.length>max||!moves.every(inside))return null;
  let left=marks?.slice(),hits=0,last=null,won=false;
  const goal=game==='glue'?4:marks.length;
  for(const [i,at] of moves.entries()){
    if(won)return null;
    if(game==='glue'){
      const target=jumpTo(jumps[i]);
      const dist=Math.abs(col(at)-col(target));
      const hit=at===target||boost&&row(at)===row(target)&&(dist===1||dist===WIDTH-1);
      last={at,target,hit};if(hit)hits++;
    }else{
      if(game==='fruit'&&i&&!touches(moves[i-1],at))return null;
      left=left.filter(cell=>{
        if(game==='bird')return row(at)!==row(cell)&&col(at)!==col(cell);
        if(game==='nest')return Math.max(Math.abs(row(at)-row(cell)),Math.abs(col(at)-col(cell)))>(boost?2:1);
        return at!==cell;
      });
      hits=goal-left.length;
    }
    won=hits===goal;
  }
  const turn=moves.length;
  return {left,hits,goal,max,won,turn,last,over:won||turn===max,
    next:game==='glue'&&!won?jumps[turn]:null};
}

// The treasure trail uses the same immutable board and replay contract.
export function outing(key,rand){
  if(key==='tide')return {game:key,cards:shuffle([0,1,2,3,4,0,1,2,3,4],rand)};
  if(key!=='light')throw Error('island trail');
  const safe=[];
  let x=rand(WIDTH);
  for(let y=HEIGHT-1;y>=0;y--){
    x=Math.max(0,Math.min(WIDTH-1,x+rand(3)-1));
    const layer=deck().filter(n=>row(n)===y&&col(n)!==x);
    safe.push(y*WIDTH+x,...shuffle(layer,rand).slice(0,2));
  }
  return {game:key,safe:safe.sort((a,b)=>a-b)};
}
export function replayOuting(board,moves){
  if(!Array.isArray(moves)||moves.length>20||!moves.every(inside))return null;
  if(board.game==='tide'){
    const paired=[],cards=board.cards;
    let match=null;
    for(const [i,at] of moves.entries()){
      if(at>=cards.length||paired.includes(at))return null;
      if(i%2===0){match=null;continue;}
      const other=moves[i-1];
      if(at===other)return null;
      match=cards[at]===cards[other];if(match)paired.push(other,at);
    }
    const won=paired.length===cards.length;
    return {paired,match,won,over:won||moves.length===20,used:Math.floor(moves.length/2)};
  }
  if(board.game!=='light'||moves.length>HEIGHT)return null;
  let prev;
  for(const [i,at] of moves.entries()){
    if(row(at)!==HEIGHT-i-1||!board.safe.includes(at)||i&&Math.abs(col(prev)-col(at))>1)return null;
    prev=at;
  }
  const won=moves.length===HEIGHT;
  const next=board.safe.filter(n=>row(n)===HEIGHT-moves.length-1&&(!moves.length||Math.abs(col(n)-col(prev))<=1));
  return {won,next,over:won||!next.length,used:moves.length};
}
