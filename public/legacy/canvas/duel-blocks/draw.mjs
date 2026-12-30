const palette={I:'#62e1f3',J:'#598bea',L:'#ffb24d',O:'#ffe261',S:'#9add66',T:'#c693f5',Z:'#ff777e'};

function square(ctx,x,y,type,size,ghost=false){
  ctx.fillStyle=palette[type];ctx.globalAlpha=ghost ? .27 : 1;
  ctx.fillRect(x+1,y+1,size-2,size-2);
  ctx.globalAlpha=1;
  if(ghost){
    ctx.strokeStyle=palette[type];
    ctx.strokeRect(x+1.5,y+1.5,size-3,size-3);
  }else{
    ctx.fillStyle='#fff7';ctx.fillRect(x+2,y+2,size-4,3);ctx.fillRect(x+2,y+5,2,size-9);
    ctx.fillStyle='#18134840';ctx.fillRect(x+2,y+size-5,size-4,4);ctx.fillRect(x+size-4,y+3,3,size-8);
  }
}
function cells(type,rotation){
  const out=[];
  window.BoxTetris.shape(type,rotation).forEach((row,y)=>row.forEach((value,x)=>{
    if(value)out.push([x,y]);
  }));
  return out;
}
function active(ctx,piece,y,ghost=false){
  for(const [dx,dy] of cells(piece.type,piece.rotation)){
    square(ctx,21*(piece.x+dx),21*(y+dy),piece.type,21,ghost);
  }
}
export function draw(side,game){
  const [field,next]=side.querySelectorAll('canvas'),ctx=field.getContext('2d'),sample=next.getContext('2d');
  sample.clearRect(0,0,64,34);
  ctx.fillStyle='#183347';ctx.fillRect(0,0,210,420);
  for(let y=0;y<20;y++)for(let x=0;x<10;x++){
    ctx.fillStyle='#0b2033';ctx.fillRect(x*21,y*21,20,20);
    if(game?.board[y][x])square(ctx,x*21,y*21,game.board[y][x],21);
  }
  if(!game)return;
  if(game.active&&game.status==='playing'){
    active(ctx,game.active,game.ghostY,true);
    active(ctx,game.active,game.active.y);
  }
  const type=game.next[0],piece=cells(type,0);
  const cx=Math.min(...piece.map(c=>c[0]))+Math.max(...piece.map(c=>c[0]));
  const cy=Math.min(...piece.map(c=>c[1]))+Math.max(...piece.map(c=>c[1]));
  for(const [x,y] of piece)square(sample,25+(x*2-cx)*7,10+(y*2-cy)*7,type,14);
}
