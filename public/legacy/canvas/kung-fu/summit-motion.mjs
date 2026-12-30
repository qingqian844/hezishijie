// Local course geometry. Both the controller and the server advance the
// same discrete jump, in half-pixel vertical units, with no client score.
export const mountain=Object.freeze({
 width:560,height:528,ground:503,hz:30,period:144,maxFrames:1080,
 rise:400,top:5,rabbit:3,speed:8,points:5,daily:10,
 zones:Object.freeze(['松林山脚','云雾山腰','珠峰雪岭'])
});
const R=mountain,heights=[0,64,128,192,336,400];
const valid=(n,limit)=>Number.isSafeInteger(n)&&n>=0&&n<limit;
export const validSeed=seed=>valid(seed,16777216);
export function ledges(seed,zone,clock){
 const variant=(seed>>>(8*zone))&255;
 const offset=(variant%15)-7;
 const wave=(start,range)=>{
  const t=(clock+start)%R.period;
  return Math.round(range*(1-Math.abs(t-72)/36));
 };
 const centers=[134+offset,250+wave(variant,37),381-offset,
  258+wave((variant*7)%144,48),139+offset,279-offset];
 const widths=[152,116,116,98,120,142];
 return heights.map((y,i)=>({i,y,x:((seed+zone)&1)?R.width-centers[i]:centers[i],
   width:widths[i],rabbit:i===R.rabbit,flag:i===R.top}));
}
export function begin(seed,zone,phase){
 if(!validSeed(seed)||!valid(zone,R.zones.length)||!valid(phase,R.period))return null;
 const x=ledges(seed,zone,phase)[0].x;
 return {seed,zone,phase,x,target:x,y:0,vy:21,tick:0,from:0,high:0,boosts:0,rescues:0,jumps:1,end:''};
}
// Horizontal input is a destination, never a claimed position. Stones only
// catch descending feet. A missed leap may still land on any lower ledge.
export function step(s,target){
 if(s.end)return s;
 if(valid(target,R.width+1))s.target=target;
 const dx=Math.sign(s.target-s.x)*Math.min(R.speed,Math.abs(s.target-s.x));
 s.x=Math.max(14,Math.min(R.width-14,s.x+dx));
 const before=s.y;
 s.y+=s.vy/2;s.vy--;s.tick++;
 if(s.y<before){
  const ledge=ledges(s.seed,s.zone,s.tick+s.phase).find(p=>
   before>=p.y&&s.y<=p.y&&Math.abs(s.x-p.x)<=p.width/2);
  if(ledge){
   s.y=ledge.y;
   if(ledge.i<=s.from)s.rescues++;
   s.from=ledge.i;s.high=Math.max(s.high,ledge.i);
   if(ledge.flag){s.end='top';s.vy=0;}
   else{
    if(ledge.rabbit)s.boosts++;
    s.vy=ledge.rabbit?28:21;s.jumps++;
   }
  }
 }
 if(!s.end&&(s.y< -24||s.tick>=R.maxFrames))s.end=s.y<0?'fall':'rest';
 return s;
}
export function validPath(phase,frames,moves){
 if(!valid(phase,R.period)||!valid(frames,R.maxFrames+1)||!frames||!Array.isArray(moves)||
    !moves.length||moves.length>frames)return false;
 let prior=-1;
 for(const m of moves){
  if(!Array.isArray(m)||m.length!==2||!valid(m[0],frames)||m[0]<=prior||!valid(m[1],R.width+1))return false;
  prior=m[0];
 }
 return true;
}
export function replay(seed,zone,{phase,frames,moves}){
 const s=begin(seed,zone,phase);
 if(!s||!validPath(phase,frames,moves))return null;
 let cursor=0;
 while(s.tick<frames&&!s.end){
  const event=moves[cursor];
  if(event&&event[0]===s.tick){cursor++;step(s,event[1]);}else step(s);
 }
 return s.tick===frames&&cursor===moves.length&&s.end==='top'&&s.boosts>0?s:null;
}
export const climbed=s=>s.zone*R.rise+heights[s.high];
