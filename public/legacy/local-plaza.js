// Fireworks are a local sky effect, not a magic-item purchase or inventory use.
(function(root){
  'use strict';
  const w=1024,h=430,sky=['#ff686e','#ffdb56','#8affd2','#86cfff','#ffa0ee','#ff934d'];
  const rate=1000/60,limit=(v,min,max)=>Math.min(max,Math.max(min,v));
  function mount(host){
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    canvas.id='fwCanvas';canvas.setAttribute('aria-hidden','true');
    host.setAttribute('role','button');host.tabIndex=0;
    host.appendChild(canvas);
    const pen=canvas.getContext('2d');
    if(!pen){host.textContent='当前浏览器无法绘制烟花，请换个浏览器再试。';return;}
    const reduce=root.matchMedia?.('(prefers-reduced-motion: reduce)');
    const off=[],shells=[],sparks=[];
    let frame=0,then=null,down=null,aim=null,delay=0,next=120,colour=0,sound=0,quiet=false,closed=false;
    function listen(el,event,fn){el.addEventListener(event,fn);off.push(()=>el.removeEventListener(event,fn));}
    function active(){return !closed&&!quiet&&!document.hidden&&host.isConnected;}
    function schedule(){if(active()&&!frame)frame=root.requestAnimationFrame(draw);}
    function launch(target){
      if(delay>0||!active()||shells.length>=7)return;
      const {x,y}=target;
      shells.push({x,y,ink:sky[colour++%sky.length],age:0,flight:reduce?.matches?0:310+Math.hypot(x-w/2,y-h)*.48});
      delay=5*rate;
      schedule();
    }
    function burst(s){
      if(sound<=0){root.BoxAudio?.playEffect?.('firework-'+(1+Math.floor(Math.random()*3)),{volume:.26});sound=220;}
      const n=reduce?.matches?16:60,rot=Math.random()*Math.PI;
      for(let i=0;i<n;i++){
        const angle=rot+Math.PI*2*i/n,scale=reduce?.matches?25:70+Math.random()*45;
        const speed=scale*(i%3===0 ? .51 : 1);
        sparks.push({x:s.x,y:s.y,dx:Math.cos(angle)*speed,dy:Math.sin(angle)*speed,ink:i%3===0?'#fff7b6':s.ink,age:0,life:reduce?.matches ? 340 : 740+Math.random()*410});
      }
      if(sparks.length>720)sparks.splice(0,sparks.length-720);
    }
    function stroke(x,y,a,b,ink,alpha,width){
      pen.beginPath();pen.strokeStyle=ink;pen.globalAlpha=alpha;pen.lineWidth=width;
      pen.moveTo(x,y);pen.lineTo(a,b);pen.stroke();
    }
    function draw(time){
      frame=0;if(!active())return;
      const dt=then===null?rate:limit(time-then,0,65);
      then=time;delay-=dt;sound-=dt;
      if(!reduce?.matches){
        if(down!==null)launch(aim);
        else if((next-=dt)<=0){launch({x:72+Math.random()*(w-144),y:65+Math.random()*150});next=80*rate;}
      }
      pen.clearRect(0,0,w,h);pen.globalCompositeOperation='lighter';pen.lineCap='round';
      for(let i=shells.length-1;i>=0;i--){
        const s=shells[i];s.age+=dt;
        if(s.age>=s.flight){shells.splice(i,1);burst(s);continue;}
        const p=s.age/s.flight,q=Math.max(0,p-.075);
        const x=w/2+(s.x-w/2)*p,y=h+(s.y-h)*(2-p)*p;
        stroke(w/2+(s.x-w/2)*q,h+(s.y-h)*(2-q)*q,x,y,s.ink,.65,2);
        stroke(x,y,x,y+1,'#fff8c9',1,4);
      }
      for(let i=sparks.length-1;i>=0;i--){
        const s=sparks[i];s.age+=dt;
        if(s.age>=s.life){sparks.splice(i,1);continue;}
        const p=s.age/s.life,q=Math.max(0,p-.055),a=p*(2-p),b=q*(2-q),g=reduce?.matches?0:72;
        const x=s.x+s.dx*a,y=s.y+s.dy*a+g*p*p;
        stroke(s.x+s.dx*b,s.y+s.dy*b+g*q*q,x,y,s.ink,1-p,2.6);
        stroke(x,y,x+.5,y+.5,'#fff7d5',1-p*p,1.35);
      }
      pen.globalAlpha=1;
      if(shells.length||sparks.length||!reduce?.matches)schedule();else then=null;
    }
    function point(e){
      const r=host.getBoundingClientRect();
      if(!r.width||!r.height)return null;
      return {x:limit((e.clientX-r.left)*w/r.width,0,w),y:limit((e.clientY-r.top)*h/r.height,0,h)};
    }
    function release(e){
      if(e&&e.pointerId!==down)return;
      const id=down;down=null;aim=null;
      if(id!==null&&host.hasPointerCapture?.(id))host.releasePointerCapture(id);
    }
    function pause(){
      release();if(frame)root.cancelAnimationFrame(frame);
      frame=0;then=null;shells.length=sparks.length=0;delay=0;
      pen.clearRect(0,0,w,h);
    }
    function wake(){if(!reduce?.matches)schedule();}
    listen(host,'pointerdown',e=>{
      if(!active()||down!==null||e.button!==0||e.isPrimary===false)return;
      aim=point(e);if(!aim)return;
      e.preventDefault();down=e.pointerId;host.setPointerCapture?.(down);
      launch(aim);
    });
    listen(host,'pointermove',e=>{if(down===e.pointerId)aim=point(e)||aim;});
    for(const key of ['pointerup','pointercancel','lostpointercapture'])listen(host,key,release);
    listen(host,'keydown',e=>{
      if(!['Enter',' '].includes(e.key)||e.repeat||e.isComposing)return;
      e.preventDefault();e.stopPropagation();host.click();
    });
    listen(host,'click',e=>{e.stopPropagation();if(!e.detail)launch({x:w/2,y:130});});
    listen(root,'blur',()=>release());
    listen(document,'visibilitychange',()=>{if(document.hidden)pause();else wake();});
    listen(root,'pagehide',()=>{quiet=true;pause();});
    listen(root,'pageshow',()=>{quiet=false;wake();});
    if(reduce?.addEventListener)listen(reduce,'change',()=>{pause();wake();});
    wake();
    return ()=>{closed=true;pause();for(const stop of off)stop();canvas.remove();};
  }
  root.BoxPlaza={mount};
})(window);
