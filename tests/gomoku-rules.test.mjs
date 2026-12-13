import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBoard,gomokuLegalMoves,gomokuWinningLine,gomokuFallback,applyGomokuMove} from '../server/gomoku-rules.mjs';

test('15x15 freestyle rules own empty legal points and do not mutate input',()=>{
 const board=emptyBoard(),before=structuredClone(board);
 assert.equal(board.length,15);assert.equal(gomokuLegalMoves(board).length,225);
 const result=applyGomokuMove(board,7,7,1);
 assert.deepEqual(board,before);assert.equal(result.board[7][7],1);assert.equal(result.winner,null);
 assert.equal(result.turn,2);assert.equal(gomokuLegalMoves(result.board).length,224);
 for(const [x,y,c] of [[7,7,2],[-1,0,1],[15,0,1],[0,.5,1],[0,0,3]])assert.throws(()=>applyGomokuMove(result.board,x,y,c));
 assert.throws(()=>gomokuLegalMoves([[0]]));
});
test('horizontal, vertical and both diagonals include overlines as a win',()=>{
 for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]){
  const board=emptyBoard(),x=3,y=dy<0?10:3;
  for(let i=0;i<6;i++)board[y+dy*i][x+dx*i]=2;
  assert.equal(gomokuWinningLine(board,x+dx*2,y+dy*2,2).length,6);
  assert.equal(gomokuWinningLine(board,0,0,1),null);
 }
});
test('fallback preserves original opening, immediate win and defense priority without changing board',()=>{
 const board=emptyBoard();assert.deepEqual(gomokuFallback(board,1),{x:7,y:7});
 for(let x=0;x<4;x++)board[0][x]=2;
 const before=structuredClone(board);assert.deepEqual(gomokuFallback(board,2),{x:4,y:0});
 assert.deepEqual(gomokuFallback(board,1),{x:4,y:0});assert.deepEqual(board,before);
});
test('full no-five pattern draws and has no fallback point',()=>{
 const board=Array.from({length:15},(_,y)=>Array.from({length:15},(_,x)=>(Math.floor(x/2)+y)%2+1));
 board[0][0]=0;const result=applyGomokuMove(board,0,0,1);
 assert.equal(result.winner,0);assert.equal(result.winCells,null);
 assert.deepEqual(gomokuLegalMoves(result.board),[]);assert.equal(gomokuFallback(result.board,2),null);
});
