// 原书架藏图，像素坐标取自 assets/world.jpg。只读舆图，不更改公民任务、
// 隐卫或战斗状态；寻城为本地练习，不把城池包装成可传送的场景。
(function(root){
  'use strict';
  const cities=[
    ['常山',858,90],['洛阳',605,183,1],['北海',1076,201],['东郡',918,240],
    ['长安',392,286],['陈留',774,319],['徐州',977,379],['新野',578,410],
    ['许昌',428,446,1],['汉中',231,517],['襄阳',679,533],['建业',966,592,1],
    ['柴桑',796,612],['永安',499,616],['成都',317,666,1],['会稽',1148,633],
    ['长沙',684,741],['建安',925,775],['桂阳',594,886]
  ];
  const $=id=>document.getElementById(id);
  const view=$('window'),paper=$('paper'),pins=[],keys=[],pointers=new Map();
  const W=1350,H=1037,w=694,h=533,min=Math.min(w/W,h/H),max=2;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
  const position=(n,d)=>d<0?d/2:clamp(n,0,d);
  const say=message=>{$('message').textContent=message;};
  let x=0,y=0,scale=min,drag=null,suppressTap=false,selected=-1,quest=null,done=0;
  function render(){
    x=position(x,W*scale-w);y=position(y,H*scale-h);
    paper.style.transform='translate('+(-x)+'px,'+(-y)+'px) scale('+scale+')';
    $('scale').textContent=Math.round(scale*100)+'%';
    $('out').disabled=scale===min;$('in').disabled=scale===max;
    // Scrolling a transformed button into view can add an independent offset.
    view.scrollLeft=0;view.scrollTop=0;
  }
  function zoom(next,px=w/2,py=h/2){
    next=clamp(next,min,max);
    x=(x+px)*next/scale-px;y=(y+py)*next/scale-py;scale=next;render();
  }
  function locate(i){
    const [,cx,cy]=cities[i];
    scale=Math.max(1,scale);x=cx*scale-w/2;y=cy*scale-h/2;render();
  }
  function brush(){
    cities.forEach(([,cx,cy,large],i)=>{
      const found=quest&&quest.indexOf(i)>=0&&quest.indexOf(i)<done;
      const target=quest&&quest[done]===i;
      pins[i].className='pin'+(large?' large':'')+(found?' found':'')+
        (i===selected?(target?' hint':' hot'):'');
      keys[i].className=target?'target':found?'found':'';
      keys[i].disabled=!!quest;
      keys[i].setAttribute('aria-pressed',String(i===selected&&!quest));
    });
  }
  function choose(i){
    if(!quest){
      selected=i;locate(i);brush();
      say('已经找到「'+cities[i][0]+'」\n拖动看看附近的城池。');return;
    }
    if(i!==quest[done]){
      say('这里是'+cities[i][0]+'，再找找！\n请点图上的「'+cities[quest[done]][0]+'」');return;
    }
    selected=-1;done++;
    if(done===quest.length){
      const line=quest.map(id=>cities[id][0]).join(' → ');
      stop();say('五城都找到了！\n'+line);$('begin').textContent='再找五座城';
      $('begin').focus();return;
    }
    zoom(min);brush();say('已找到 '+done+'/5 座城\n下一座：'+cities[quest[done]][0]);
  }
  function start(){
    if(quest)return;
    const bag=cities.map((_,i)=>i);
    done=0;selected=-1;quest=[];
    while(quest.length<5)quest.push(bag.splice(Math.floor(Math.random()*bag.length),1)[0]);
    $('begin').hidden=true;$('help').hidden=false;$('finish').hidden=false;
    zoom(min);brush();say('寻城挑战 · 0/5\n请点图上的「'+cities[quest[0]][0]+'」');view.focus();
  }
  function stop(){
    quest=null;selected=-1;done=0;
    $('begin').hidden=false;$('finish').hidden=true;$('help').hidden=true;
    zoom(min);brush();say('点地图找城，或按城名定位。');
  }
  cities.forEach(([name,cx,cy],i)=>{
    const pin=document.createElement('button'),key=document.createElement('button');
    pin.type=key.type='button';pin.style.left=cx+'px';pin.style.top=cy+'px';
    pin.setAttribute('aria-label','城池 '+name);key.textContent=name;
    pin.onfocus=()=>{
      if(!pointers.size&&(cx*scale-x<20||cx*scale-x>w-20||cy*scale-y<20||cy*scale-y>h-20))locate(i);
    };
    // Pointer taps are resolved at pointerup, before capture is released.
    pin.onclick=e=>{if(!e.detail)choose(i);};
    key.onclick=()=>{if(!quest)choose(i);};
    pins.push(pin);keys.push(key);paper.append(pin);$('towns').append(key);
  });
  $('fit').onclick=()=>zoom(min);$('actual').onclick=()=>zoom(1);
  $('in').onclick=()=>zoom(scale*1.35);$('out').onclick=()=>zoom(scale/1.35);
  $('begin').onclick=start;
  $('help').onclick=()=>{
    if(!quest)return;
    selected=quest[done];locate(selected);brush();
    say('找找虚线圈里的城池\n请点图上的「'+cities[selected][0]+'」');
  };
  $('finish').onclick=()=>{stop();$('begin').focus();};
  function back(){
    if(root.parent!==root)root.parent.postMessage({type:'box-world:return-bookshelf'},location.origin);
  }
  $('back').onclick=back;
  function point(e){
    const r=view.getBoundingClientRect();
    return [(e.clientX-r.left)*w/r.width,(e.clientY-r.top)*h/r.height];
  }
  view.addEventListener('wheel',e=>{
    e.preventDefault();if(!pointers.size&&e.deltaY)zoom(scale*(e.deltaY>0 ? .85:1/.85),...point(e));
  },{passive:false});
  const pinch=(a,b)=>({distance:Math.max(8,Math.hypot(a[0]-b[0],a[1]-b[1])),px:(a[0]+b[0])/2,py:(a[1]+b[1])/2});
  function anchor(){
    const [a,b]=pointers.values();
    drag=a?{x,y,scale,...(b?pinch(a,b):{px:a[0],py:a[1]})}:null;
    view.className=drag?'drag':'';
  }
  let down=-1;
  view.onpointerdown=e=>{
    if(e.button!==0||pointers.size>=2)return;
    e.preventDefault();view.setPointerCapture?.(e.pointerId);
    if(!pointers.size){down=pins.indexOf(e.target);suppressTap=false;view.focus({preventScroll:true});}
    else suppressTap=true;
    pointers.set(e.pointerId,point(e));anchor();
  };
  view.onpointermove=e=>{
    if(!pointers.has(e.pointerId))return;
    pointers.set(e.pointerId,point(e));
    const [a,b]=pointers.values();
    if(b){
      const {px,py,distance}=pinch(a,b);
      scale=clamp(drag.scale*distance/drag.distance,min,max);
      x=(drag.x+drag.px)*scale/drag.scale-px;y=(drag.y+drag.py)*scale/drag.scale-py;
    }else{
      if(!suppressTap&&Math.hypot(a[0]-drag.px,a[1]-drag.py)<6)return;
      suppressTap=true;x=drag.x+drag.px-a[0];y=drag.y+drag.py-a[1];
    }
    render();
  };
  view.onlostpointercapture=view.onpointercancel=e=>{
    if(pointers.delete(e.pointerId)){suppressTap=true;anchor();}
  };
  view.onpointerup=e=>{
    if(!pointers.has(e.pointerId))return;
    view.onpointermove(e);pointers.delete(e.pointerId);anchor();
    if(down>=0&&!suppressTap&&!pointers.size)choose(down);
  };
  root.addEventListener('keydown',e=>{
    if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='Escape'){e.preventDefault();back();return;}
    if(e.key==='Tab'){
      const all=[...document.querySelectorAll('button:not(:disabled):not([hidden]),#window')];
      if(e.shiftKey&&document.activeElement===view||!e.shiftKey&&document.activeElement===$('back')){
        e.preventDefault();(e.shiftKey?all.at(-1):all[0])?.focus();
      }
      return;
    }
    if(pointers.size)return;
    if(e.key==='+'||e.key==='=')zoom(scale*1.35);
    else if(e.key==='-')zoom(scale/1.35);
    else if(e.key==='Home'||e.key==='0')zoom(min);
    else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
      if(scale===min)zoom(1);
      x+=e.key==='ArrowLeft'?-78:e.key==='ArrowRight'?78:0;
      y+=e.key==='ArrowUp'?-78:e.key==='ArrowDown'?78:0;render();
    }else return;
    e.preventDefault();
  });
  $('chart').onerror=()=>say('地图没能展开，请返回书架再试。');
  brush();render();view.focus({preventScroll:true});
})(window);
