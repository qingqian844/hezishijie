import {outline,near,parts} from './outline.mjs?v=video-622';
import {mark} from './lantern.mjs?v=video-622';

// Record only points near the ordered guides. A fast drag can cross a
// guide between events. Project onto that actual segment instead of
// counting arbitrary movement or relying on a particular display scale.
export function trace({svg,board,face,part,label,undo,commit}){
  const guides=outline(face,part),points=[];
  const overlay=mark(svg,'g',{'aria-hidden':true});
  let active=null,last=null;
  const point=e=>{
    const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;
    const t=p.matrixTransform(svg.getScreenCTM().inverse());
    return [Math.round(t.x),Math.round(t.y)];
  };
  const complete=()=>points.length===guides.length;
  const path=rows=>rows.map(p=>p.join(',')).join(' ');
  function draw(){
    overlay.replaceChildren();
    const amount=points.length,done=complete();
    label.textContent=parts[part]+'　'+amount+' / '+guides.length+(done?'　可以落刀了':'');
    board.setAttribute('aria-label',done?'这一处已描完':parts[part]+'，描第 '+(amount+1)+' 个刻点');
    undo.disabled=!amount;commit.disabled=!done;
    mark(overlay,'polygon',{points:path(guides),class:done?'outlined':'guide'});
    if(amount>1&&!done)mark(overlay,'polyline',{points:path(guides.slice(0,amount)),class:'trail'});
    guides.forEach(([x,y],i)=>{
      const now=i===amount,hit=i<amount;
      if(now)mark(overlay,'circle',{cx:x,cy:y,r:25,class:'shine'});
      mark(overlay,'circle',{cx:x,cy:y,r:now?19:hit?9:13,class:now?'cursor':hit?'hit':'dot'});
      if(!hit)mark(overlay,'text',{x,y:y+6,'text-anchor':'middle',class:now?'number active':'number'},i+1);
    });
  }
  function reach(v){
    if(complete())return;
    const before=points.length;
    let start=last;
    while(!complete()){
      const target=guides[points.length];
      let sample=v;
      if(start){
        const dx=v[0]-start[0],dy=v[1]-start[1],d=dx*dx+dy*dy;
        if(d){
          const t=Math.max(0,Math.min(1,((target[0]-start[0])*dx+(target[1]-start[1])*dy)/d));
          sample=[Math.round(start[0]+dx*t),Math.round(start[1]+dy*t)];
        }
      }
      if(!near(sample,target))break;
      points.push(sample);
      if(!start||start[0]===sample[0]&&start[1]===sample[1])break;
      start=sample;
    }
    last=v;if(points.length!==before)draw();
  }
  board.onpointerdown=e=>{
    if(!board.isConnected||active!==null||e.button!==0||!e.isPrimary||complete())return;
    active=e.pointerId;last=null;
    board.setPointerCapture(active);reach(point(e));
  };
  board.onpointermove=e=>{if(active===e.pointerId&&board.isConnected)reach(point(e));};
  function end(e){
    if(e.pointerId!==active)return;
    if(e.type==='pointerup'&&board.isConnected)reach(point(e));
    active=null;last=null;
  }
  board.onpointercancel=board.onlostpointercapture=board.onpointerup=end;
  board.onclick=e=>{
    if(e.detail===0&&board.isConnected&&!complete()&&active===null){
      last=null;reach(guides[points.length]);last=null;
    }
  };
  draw();
  return {
    undo(){if(points.length&&active===null){points.pop();draw();}},
    result(){return complete()&&active===null?points.map(pair=>pair.slice()):null;}
  };
}
