/* Local foot-point navigation, measured against the coffee scene artwork.
 * The reference client has no pathfinding; these two rail polygons prevent
 * crossing the painted rails while preserving each staircase entrance.
 */
(function (root) {
  'use strict';
  const STEP = 8, SAMPLE = 3, EPS = 1e-7;
  const BOUNDS = {left:25, right:995, top:180, bottom:605};
  const SHAPES = {
    coffee:[[0,342],[193,527],[177,546],[0,372]],
    coffee2:[[56,450],[78,447],[268,468],[269,524],[138,644],[110,644],[229,517],[59,522]]
  };
  // HeziRemake icecream.json obstacle calibration, adapted as data only.
  // Source canvas1170x720; current background1024x645 has CSS top=-15.
  // Original nested singleton wrapper is normalized, not treated as one row.
  const SNOW_GRID = [[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0,0],[0,0,1,1,1,0,0,0,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0,0,0],[1,0,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0,0,0],[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,1,0,0,0,0,0,0,0,0,0],[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,0,0,1,1,0],[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,0,1,1,1,1],[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,0,1,1,1,1],[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]];
  const SNOW_CELL_W=1024/39, SNOW_CELL_H=645/24, SNOW_TOP=-15;
  function snowCell(p) {
    const col=Math.floor(p.x/SNOW_CELL_W),row=Math.floor((p.y-SNOW_TOP)/SNOW_CELL_H);
    return SNOW_GRID[row]?.[col]===1;
  }
  function clearSnow(a,b) {
    // Inspect every crossed blocked cell rectangle, including exact corners;
    // point sampling alone could cut a very small blocked corner.
    const c0=Math.max(0,Math.floor(Math.min(a.x,b.x)/SNOW_CELL_W));
    const c1=Math.min(38,Math.floor(Math.max(a.x,b.x)/SNOW_CELL_W));
    const r0=Math.max(0,Math.floor((Math.min(a.y,b.y)-SNOW_TOP)/SNOW_CELL_H));
    const r1=Math.min(23,Math.floor((Math.max(a.y,b.y)-SNOW_TOP)/SNOW_CELL_H));
    for(let row=r0;row<=r1;row++)for(let col=c0;col<=c1;col++) {
      if(SNOW_GRID[row][col]===1)continue;
      const x=col*SNOW_CELL_W,y=SNOW_TOP+row*SNOW_CELL_H;
      const rect=[{x,y},{x:x+SNOW_CELL_W,y},{x:x+SNOW_CELL_W,y:y+SNOW_CELL_H},{x,y:y+SNOW_CELL_H}];
      for(let i=0,j=3;i<4;j=i++)if(intersects(a,b,rect[j],rect[i]))return false;
    }
    return true;
  }
  const grids = new Map();
  const copy = p => ({x:p.x, y:p.y});
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const same = (a,b) => Math.abs(a.x-b.x)<EPS && Math.abs(a.y-b.y)<EPS;
  const valid = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  const cross = (a,b,p) => (b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
  function onEdge(p,a,b) {
    return Math.abs(cross(a,b,p))<EPS && p.x>=Math.min(a.x,b.x)-EPS && p.x<=Math.max(a.x,b.x)+EPS && p.y>=Math.min(a.y,b.y)-EPS && p.y<=Math.max(a.y,b.y)+EPS;
  }
  function polygon(scene) { return SHAPES[scene].map(([x,y])=>({x,y})); }
  function inside(p, poly) {
    let hit=false;
    for(let i=0,j=poly.length-1;i<poly.length;j=i++) {
      const a=poly[j],b=poly[i];
      if(onEdge(p,a,b)) return true;
      if((a.y>p.y)!==(b.y>p.y) && p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) hit=!hit;
    }
    return hit;
  }
  function isWalkable(scene,p) {
    if(!valid(p)) return false;
    if(!SHAPES[scene]&&scene!=='snowMount') return true;
    const bounded=p.x>=BOUNDS.left && p.x<=BOUNDS.right && p.y>=BOUNDS.top && p.y<=BOUNDS.bottom;
    return bounded && (scene==='snowMount'?snowCell(p):!inside(p,polygon(scene)));
  }
  function intersects(a,b,c,d) {
    const ac=cross(a,b,c),ad=cross(a,b,d),ca=cross(c,d,a),cb=cross(c,d,b);
    if(((ac>EPS&&ad<-EPS)||(ac<-EPS&&ad>EPS)) && ((ca>EPS&&cb<-EPS)||(ca<-EPS&&cb>EPS))) return true;
    return onEdge(c,a,b)||onEdge(d,a,b)||onEdge(a,c,d)||onEdge(b,c,d);
  }
  function clear(scene,a,b) {
    if(!isWalkable(scene,a)||!isWalkable(scene,b)) return false;
    const steps=Math.max(1,Math.ceil(distance(a,b)/SAMPLE));
    for(let i=1;i<steps;i++) {
      const t=i/steps;
      if(!isWalkable(scene,{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t})) return false;
    }
    if(scene==='snowMount')return clearSnow(a,b);
    // Sampling alone can miss a line which just clips a polygon corner.
    const poly=polygon(scene);
    for(let i=0,j=poly.length-1;i<poly.length;j=i++) if(intersects(a,b,poly[j],poly[i])) return false;
    return true;
  }
  function grid(scene) {
    if(grids.has(scene)) return grids.get(scene);
    const width=Math.floor((BOUNDS.right-BOUNDS.left)/STEP)+1;
    const height=Math.floor((BOUNDS.bottom-BOUNDS.top)/STEP)+1;
    const nodes=Array(width*height),free=[];
    for(let row=0;row<height;row++) for(let col=0;col<width;col++) {
      const n={x:BOUNDS.left+col*STEP,y:BOUNDS.top+row*STEP,col,row,id:row*width+col};
      if(isWalkable(scene,n)) {nodes[n.id]=n;free.push(n);}
    }
    const result={width,height,nodes,free};grids.set(scene,result);return result;
  }
  function nearest(scene,p,requireVisible) {
    let best=null,bestD=Infinity;
    for(const n of grid(scene).free) {
      const d=(n.x-p.x)**2+(n.y-p.y)**2;
      if(d>=bestD) continue;
      if(requireVisible&&!clear(scene,p,n)) continue;
      best=n;bestD=d;
    }
    return best;
  }
  class MinHeap {
    constructor(){this.items=[];}
    push(value){
      const a=this.items;let i=a.length;a.push(value);
      while(i){const p=(i-1)>>1;if(a[p].f<=value.f)break;a[i]=a[p];i=p;}a[i]=value;
    }
    pop(){
      const a=this.items,top=a[0],last=a.pop();
      if(a.length){let i=0;while(i*2+1<a.length){let c=i*2+1;if(c+1<a.length&&a[c+1].f<a[c].f)c++;if(a[c].f>=last.f)break;a[i]=a[c];i=c;}a[i]=last;}
      return top;
    }
  }
  function astar(scene,start,end) {
    const g=grid(scene),cost=new Float64Array(g.nodes.length).fill(Infinity),parent=new Int32Array(g.nodes.length).fill(-1),closed=new Uint8Array(g.nodes.length),heap=new MinHeap();
    cost[start.id]=0;heap.push({id:start.id,f:distance(start,end)});
    while(heap.items.length) {
      const current=heap.pop().id;
      if(closed[current])continue;
      if(current===end.id){const result=[];for(let id=current;id!==-1;id=parent[id])result.push(copy(g.nodes[id]));return result.reverse();}
      closed[current]=1;
      const n=g.nodes[current];
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++) {
        if(!dx&&!dy)continue;
        const col=n.col+dx,row=n.row+dy;
        if(col<0||col>=g.width||row<0||row>=g.height)continue;
        const next=g.nodes[row*g.width+col];
        if(!next||closed[next.id])continue;
        if(dx&&dy&&(!g.nodes[n.row*g.width+col]||!g.nodes[row*g.width+n.col]))continue;
        const value=cost[current]+STEP*(dx&&dy?Math.SQRT2:1);
        if(value>=cost[next.id]||!clear(scene,n,next))continue;
        cost[next.id]=value;parent[next.id]=current;heap.push({id:next.id,f:value+distance(next,end)});
      }
    }
    return null;
  }
  function simplify(scene,points) {
    const clean=points.filter((p,i)=>!i||!same(p,points[i-1]));
    const result=[];let from=0;
    while(from<clean.length-1) {
      let to=clean.length-1;
      while(to>from+1&&!clear(scene,clean[from],clean[to]))to--;
      result.push(copy(clean[to]));from=to;
    }
    return result;
  }
  function plan(scene,startFoot,targetFoot,options={}) {
    if(!valid(startFoot)||!valid(targetFoot))return [];
    if(!SHAPES[scene]&&scene!=='snowMount')return [copy(targetFoot)];
    let target=copy(targetFoot);
    if(scene==='coffee'&&options.doorId==='cafe2')target={x:55,y:480};
    if(scene==='coffee2'&&options.doorId==='cafe2Out')target={x:28,y:505};
    // An already-invalid spawn is recovered to its nearest free grid point,
    // independent of the destination, so it cannot choose the far side of a rail
    // just because that would shorten the remaining route. This initial escape
    // is the sole exception to clear-segment checks (its origin is obstructed).
    const recovering=!isWalkable(scene,startFoot);
    const start=recovering?nearest(scene,startFoot,false):copy(startFoot);
    if(!isWalkable(scene,target))target=nearest(scene,target,false);
    if(!start||!target)return [];
    const prefix=recovering?[copy(start)]:[];
    if(same(start,target))return prefix.length?prefix:[copy(target)];
    if(clear(scene,start,target))return prefix.concat(copy(target));
    const from=nearest(scene,start,true),to=nearest(scene,target,true);
    if(!from||!to)return prefix;
    const route=astar(scene,from,to);
    if(!route)return prefix;
    return prefix.concat(simplify(scene,[start,...route,target]));
  }
  root.BoxNavigation={plan,isWalkable};
})(globalThis);
