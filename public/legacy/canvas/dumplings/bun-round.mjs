// Use a fixed 24 Hz clock for the kitchen and its server replay.
// Bounds and speeds follow the 910 × 560 stage in dumplings.swf.
// Each command is one frame: -1/1 arrows, 0 release, or 2 + pointer X.
export const WIDTH=910, HEIGHT=560, FPS=24, TRAY_Y=468.8;
export const FRAMES=80*FPS, STUMBLE=23;
export const PIECES=Object.freeze([
  {name:'包子', art:1, left:-19.2, top:-15, width:38.43, height:30.03},
  {name:'碗', art:3, left:-21.85, top:-18.25, width:43.75, height:36.5},
  {name:'竹束', art:4, left:-4.05, top:-5.25, width:68.9, height:52.75},
  {name:'擀面杖', art:2, left:-37.6, top:-7.75, width:75.25, height:16.4}
].map(Object.freeze));
const clamp=(n,low,high)=>Math.max(low,Math.min(high,n));
export const validMove=x=>Number.isInteger(x)&&x>=-1&&x<=WIDTH+2;
export const pointerMove=x=>2+clamp(Math.round(x),0,WIDTH);

export function kitchen(seed){
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw new RangeError('厨房局号无效');
  return {state:seed,frame:0,tick:0,x:462.5,drift:0,facing:1,stun:0,lives:5,
    buns:0,score:0,stage:1,flying:[],ended:''};
}

// Only the starting value travels in the reply. Never use the frame rate
// of the display or browser random numbers for the replay.
function next(r){
  r.state=(Math.imul(r.state,1664525)+1013904223)>>>0;
  return r.state/4294967296;
}

function toss(r){
  const choice=Math.floor(next(r)*6);
  r.flying.push({id:r.tick,kind:choice<=2?0:choice-2,x:400,y:40,
    vx:next(r)*16-8,vy:next(r)*10-6,g:(1+2*r.stage)/10});
}

function moveTray(r,command){
  if(r.stun>0){r.stun--;command=0;}
  let step=0;
  if(command>=2){
    step=clamp(command-2-r.x,-16,16);
    r.drift=0;
  }else if(command){
    r.drift=clamp(r.drift+.2*command,-6,6);
    step=16*command+r.drift;
  }else{
    r.drift*=.9;
    step=r.drift;
  }
  if(Math.abs(step)>.1)r.facing=Math.sign(step);
  // Keep the active edge reachable on a phone, even after a long slide.
  r.x=clamp(r.x+step,21,WIDTH-22);
}

export function hits(piece,x){
  const box=PIECES[piece.kind],left=piece.x+box.left,top=piece.y+box.top;
  return left<x+21.583&&left+box.width>x-20.919&&
    top<TRAY_Y+24.484&&top+box.height>TRAY_Y-8.514;
}

function end(r,reason){
  r.ended=reason;
  r.score+=r.lives*10;
}

export function advance(r,command){
  if(r.ended||!validMove(command))return false;
  r.frame++;
  // 400 ms is 9.6 frames. Count in fifths of a frame to avoid drift.
  const tick=Math.floor(r.frame*5/48);
  if(tick!==r.tick){
    r.tick=tick;
    if(tick===200){end(r,'time');return true;}
    if(tick%50===0)r.stage++;
    toss(r);
  }
  moveTray(r,command);
  let left=0;
  for(const p of r.flying){
    p.x+=p.vx;
    p.y+=p.vy;
    p.vx*=.99;
    p.vy=p.vy*.99+p.g;
    if(hits(p,r.x)){
      if(p.kind===0){
        r.buns++;
        r.score+=100;
      }else{
        r.lives--;
        r.stun=STUMBLE;
        if(!r.lives){end(r,'lost');break;}
      }
    }else if(p.y<=600)r.flying[left++]=p;
  }
  r.flying.length=left;
  return true;
}

export function replay(seed,moves){
  if(!Array.isArray(moves)||moves.length<1||moves.length>FRAMES)return null;
  const r=kitchen(seed);
  for(const move of moves)if(!advance(r,move))return null;
  if(!r.ended)return null;
  return {reason:r.ended,score:r.score,buns:r.buns,lives:r.lives,frames:r.frame};
}
