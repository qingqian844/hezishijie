/* Freestyle five in a row: 15 x 15, no forbidden-move rule. Pure local logic. */
(function(root){
  'use strict';
  var N=15,DIRS=[[1,0],[0,1],[1,1],[1,-1]];
  function inside(x,y){return x>=0&&y>=0&&x<N&&y<N;}
  function empty(){return Array.from({length:N},function(){return Array(N).fill(0);});}
  function line(board,x,y,color){
    for(var d of DIRS){var cells=[[x,y]];for(var sign of [-1,1]){var xx=x+d[0]*sign,yy=y+d[1]*sign;while(inside(xx,yy)&&board[yy][xx]===color){if(sign<0)cells.unshift([xx,yy]);else cells.push([xx,yy]);xx+=d[0]*sign;yy+=d[1]*sign;}}if(cells.length>=5)return cells;}
    return null;
  }
  function evaluate(board,x,y,color){
    var total=0,threes=0,fours=0;board[y][x]=color;
    for(var d of DIRS){var count=1,open=0;for(var sign of [-1,1]){var xx=x+d[0]*sign,yy=y+d[1]*sign;while(inside(xx,yy)&&board[yy][xx]===color){count++;xx+=d[0]*sign;yy+=d[1]*sign;}if(inside(xx,yy)&&board[yy][xx]===0)open++;}
      if(count>=5)total+=10000000;else if(count===4&&open===2){total+=200000;fours++;}else if(count===4&&open===1){total+=22000;fours++;}else if(count===3&&open===2){total+=7000;threes++;}else if(count===3&&open===1)total+=400;else if(count===2&&open===2)total+=300;else if(count===2&&open===1)total+=40;else if(count===1&&open===2)total+=10;
    }
    board[y][x]=0;if(threes>=2)total+=35000;if(fours&&threes)total+=75000;return total;
  }
  function choose(board,color){
    var candidates=[],occupied=false;
    for(var y=0;y<N;y++)for(var x=0;x<N;x++){if(board[y][x]){occupied=true;continue;}var near=false;for(var yy=Math.max(0,y-2);yy<=Math.min(N-1,y+2)&&!near;yy++)for(var xx=Math.max(0,x-2);xx<=Math.min(N-1,x+2);xx++)if(board[yy][xx]){near=true;break;}if(near)candidates.push([x,y]);}
    if(!occupied)return [7,7];if(!candidates.length)return null;
    for(var p of candidates){board[p[1]][p[0]]=color;var win=line(board,p[0],p[1],color);board[p[1]][p[0]]=0;if(win)return p;}
    for(var p of candidates){board[p[1]][p[0]]=3-color;var win=line(board,p[0],p[1],3-color);board[p[1]][p[0]]=0;if(win)return p;}
    var best=candidates[0],bestScore=-Infinity;
    for(var p of candidates){var attack=evaluate(board,p[0],p[1],color),defense=evaluate(board,p[0],p[1],3-color),score=attack+defense*1.15+(14-Math.abs(p[0]-7)-Math.abs(p[1]-7));if(score>bestScore){bestScore=score;best=p;}}
    return best;
  }
  root.GomokuEngine={size:N,empty:empty,line:line,choose:choose};
})(typeof window!=='undefined'?window:globalThis);
