/* Freestyle 15x15 rules. Heuristic priorities retain the shipped local engine.
 * A model supplies a point; these rules alone determine legality and outcome. */
export const GOMOKU_SIZE=15;
const DIRS=[[1,0],[0,1],[1,1],[1,-1]];
const inside=(x,y)=>Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<15&&y<15;
function colorValue(color){if(color!==1&&color!==2)throw new TypeError('Invalid Gomoku color');}
function boardValue(board){
 if(!Array.isArray(board)||board.length!==15||board.some(row=>!Array.isArray(row)||row.length!==15||row.some(cell=>!Number.isInteger(cell)||cell<0||cell>2)))throw new TypeError('Invalid Gomoku board');
}
export function emptyBoard(){return Array.from({length:15},()=>Array(15).fill(0));}
function line(board,x,y,color){
 if(board[y][x]!==color)return null;
 for(const [dx,dy] of DIRS){
  const cells=[[x,y]];
  for(const sign of [-1,1]){
   let xx=x+dx*sign,yy=y+dy*sign;
   while(inside(xx,yy)&&board[yy][xx]===color){if(sign<0)cells.unshift([xx,yy]);else cells.push([xx,yy]);xx+=dx*sign;yy+=dy*sign;}
  }
  if(cells.length>=5)return cells;
 }
 return null;
}
export function gomokuWinningLine(board,x,y,color){
 boardValue(board);colorValue(color);if(!inside(x,y))throw new RangeError('Invalid Gomoku point');return line(board,x,y,color);
}
export function gomokuLegalMoves(board){
 boardValue(board);const moves=[];for(let y=0;y<15;y++)for(let x=0;x<15;x++)if(board[y][x]===0)moves.push({x,y});return moves;
}
export function applyGomokuMove(board,x,y,color){
 boardValue(board);colorValue(color);if(!inside(x,y)||board[y][x]!==0)throw new RangeError('Illegal Gomoku move');
 const next=board.map(row=>row.slice());next[y][x]=color;const winCells=line(next,x,y,color);
 const winner=winCells?color:next.every(row=>row.every(Boolean))?0:null;
 return {board:next,turn:winner===null?3-color:color,winner,winCells};
}
function evaluate(board,x,y,color){
 let total=0,threes=0,fours=0;board[y][x]=color;
 for(const [dx,dy] of DIRS){
  let count=1,open=0;
  for(const sign of [-1,1]){
   let xx=x+dx*sign,yy=y+dy*sign;
   while(inside(xx,yy)&&board[yy][xx]===color){count++;xx+=dx*sign;yy+=dy*sign;}
   if(inside(xx,yy)&&board[yy][xx]===0)open++;
  }
  if(count>=5)total+=10000000;
  else if(count===4&&open===2){total+=200000;fours++;}
  else if(count===4&&open===1){total+=22000;fours++;}
  else if(count===3&&open===2){total+=7000;threes++;}
  else if(count===3&&open===1)total+=400;
  else if(count===2&&open===2)total+=300;
  else if(count===2&&open===1)total+=40;
  else if(count===1&&open===2)total+=10;
 }
 board[y][x]=0;if(threes>=2)total+=35000;if(fours&&threes)total+=75000;return total;
}
export function gomokuFallback(board,color){
 boardValue(board);colorValue(color);const work=board.map(row=>row.slice()),candidates=[];let occupied=false;
 for(let y=0;y<15;y++)for(let x=0;x<15;x++){
  if(work[y][x]){occupied=true;continue;}let near=false;
  for(let yy=Math.max(0,y-2);yy<=Math.min(14,y+2)&&!near;yy++)for(let xx=Math.max(0,x-2);xx<=Math.min(14,x+2);xx++)if(work[yy][xx]){near=true;break;}
  if(near)candidates.push({x,y});
 }
 if(!occupied)return {x:7,y:7};if(!candidates.length)return null;
 for(const p of candidates){work[p.y][p.x]=color;const win=line(work,p.x,p.y,color);work[p.y][p.x]=0;if(win)return p;}
 for(const p of candidates){work[p.y][p.x]=3-color;const win=line(work,p.x,p.y,3-color);work[p.y][p.x]=0;if(win)return p;}
 let best=candidates[0],bestScore=-Infinity;
 for(const p of candidates){
  const score=evaluate(work,p.x,p.y,color)+evaluate(work,p.x,p.y,3-color)*1.15+14-Math.abs(p.x-7)-Math.abs(p.y-7);
  if(score>bestScore){bestScore=score;best=p;}
 }
 return best;
}
