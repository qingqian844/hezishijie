/* 食材模式：沿用快餐对对碰的 8×8、五种食材。客户端只提交相邻格，
 * 开盘、交叉消除、重力、连锁和无解重排都由同一台服务器裁定。 */
import {randomInt} from 'node:crypto';

export const SIZE=8;
const N=SIZE*SIZE;
const valid=i=>Number.isInteger(i)&&i>=0&&i<N;
export const adjacent=(a,b)=>valid(a)&&valid(b)&&(Math.abs(a-b)===SIZE||
  (Math.abs(a-b)===1&&Math.floor(a/SIZE)===Math.floor(b/SIZE)));
const exchange=(board,a,b)=>{[board[a],board[b]]=[board[b],board[a]];};

export function matches(board){
  const hit=new Set();
  for(let i=0;i<N;i++){
    for(const d of [1,SIZE]){
      if(d===1?i%SIZE>SIZE-3:i>=N-2*SIZE)continue;
      if(board[i]===board[i+d]&&board[i]===board[i+2*d]){
        hit.add(i);hit.add(i+d);hit.add(i+2*d);
      }
    }
  }
  return [...hit];
}

export function findSwap(board){
  for(let i=0;i<N;i++){
    for(const j of [i+1,i+SIZE]){
      if(!adjacent(i,j)||board[i]===board[j])continue;
      exchange(board,i,j);
      const hit=matches(board).length;
      exchange(board,i,j);
      if(hit)return [i,j];
    }
  }
  return null;
}

export function deal(pick=randomInt){
  for(let tries=0;tries<8;tries++){
    const board=[];
    for(let i=0;i<N;i++){
      const colors=[0,1,2,3,4].filter(c=>
        !(i%SIZE>=2&&board[i-1]===c&&board[i-2]===c)&&
        !(i>=2*SIZE&&board[i-SIZE]===c&&board[i-2*SIZE]===c));
      board.push(colors[pick(colors.length)]);
    }
    if(findSwap(board))return board;
  }
  // A guaranteed playable A B A / C A C opener, even for a broken RNG.
  const fixed=Array.from({length:N},(_,i)=>(i%SIZE+Math.floor(i/SIZE))%5);
  fixed.splice(0,3,0,1,0);fixed.splice(SIZE,3,2,0,2);
  return fixed;
}

export function resolveSwap(cells,a,b,pick=randomInt){
  if(!adjacent(a,b)||cells[a]===cells[b])return null;
  const board=cells.slice(),gains=[0,0,0,0,0],frames=[];
  exchange(board,a,b);
  for(let step=0;step<20;step++){
    const hit=matches(board);
    if(!hit.length){
      if(!frames.length)return null;
      if(findSwap(board))return {board,frames,gains,shuffled:false};
      break;
    }
    frames.push({cells:board.slice(),hit});
    for(const i of hit){gains[board[i]]++;board[i]=-1;}
    for(let x=0;x<SIZE;x++){
      let dst=N-SIZE+x;
      for(let i=dst;i>=0;i-=SIZE)if(board[i]!==-1){board[dst]=board[i];dst-=SIZE;}
      while(dst>=0){board[dst]=pick(5);dst-=SIZE;}
    }
  }
  return {board:deal(),frames,gains,shuffled:true};
}
