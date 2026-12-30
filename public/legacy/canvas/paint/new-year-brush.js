/* 独立的新春画纸。笔迹与原涂鸦板、离线审核器都使用 720 × 540 的坐标。
 * 图章在这里画成普通线段，不接收图像、网址或历史播放器脚本。 */
(function(root){
  'use strict';
  const $=id=>document.getElementById(id);
  const ink='#592935',gold='#ffbf35',milk='#fff6da';
  const count=lines=>lines.reduce((n,line)=>n+line.length/2-1,0);
  const clamp=(x,n)=>Math.max(0,Math.min(n,Math.round(x)));
  function stamp(key,x,y,tone){
    const out=[];
    const pen=(color,w,...xy)=>out.push([color,w,...xy.map((v,i)=>clamp(v+(i%2?y:x),i%2?539:719))]);
    const oval=(color,w,cx,cy,a,b)=>{
      const p=[];for(let i=0;i<=24;i++)p.push(cx+a*Math.cos(i*Math.PI/12),cy+b*Math.sin(i*Math.PI/12));
      pen(color,w,...p);
    };
    if(key==='Snake'){
      const tail=[-15,-29,-34,-25,-42,-13,-37,-2,-20,4,15,6,32,13,33,25,23,36,4,40,-26,35,-50,32];
      pen(ink,36,...tail);pen(tone,29,...tail);
      pen(milk,6,10,28,19,26,20,20,8,17,-13,16,-33,12);
      pen(ink,36,-17,-34,13,-34);pen(tone,29,-17,-34,13,-34);
      pen(milk,13,-11,-36);pen(milk,13,12,-36);
      pen(ink,7,-9,-36);pen(ink,7,14,-36);pen(ink,3,-4,-28,0,-26,5,-28);
      pen(gold,6,-32,-16);pen(gold,6,-17,0);pen(gold,6,5,1);
      pen(gold,6,33,21);pen(gold,6,-20,32);
      pen(ink,4,-15,-46,-19,-58,-7,-55,0,-65,8,-55,20,-58,15,-46,-15,-46);
      pen(gold,7,-13,-52,13,-52);pen(gold,7,0,-59);
    }else if(key==='Lamp'){
      pen(ink,4,0,-54,0,-29);pen(gold,7,-5,27,-5,48);pen(gold,7,4,27,4,48);
      pen(ink,35,-17,0,17,0);pen(tone,32,-14,0,14,0);
      oval(tone,18,0,0,23,17);oval(ink,4,0,0,34,27);
      oval(gold,3,0,0,16,26);pen(gold,3,0,-24,0,24);
      pen(ink,11,-11,-26,11,-26);pen(gold,6,-11,-26,11,-26);
      pen(ink,11,-11,26,11,26);pen(gold,6,-11,26,11,26);
      pen(milk,5,-23,-12,-26,-6);
    }else{
      for(let i=0;i<5;i++){
        const a=(i*2/5-.5)*Math.PI;
        pen(tone,28,Math.cos(a)*18,Math.sin(a)*18);
        pen(milk,3,0,0,Math.cos(a)*13,Math.sin(a)*13);
      }
      pen(gold,14,0,0);
    }
    return out;
  }
  root.BoxYearStamp=stamp;
  root.BoxYearBrush=function({changed,note,enabled,ask}){
    const canvas=$('yearCanvas'),context=canvas.getContext('2d',{alpha:false}),range=$('yearSize');
    const {render,segment}=root.BoxStrokes;
    const swatches=[['朱红','#d33338'],['橘黄','#ff872c'],['金黄','#f3b324'],['青草','#69ae54'],
      ['松绿','#158472'],['天蓝','#2781c0'],['紫罗兰','#934db3'],['梅红','#e9518a'],['墨色','#402b30']];
    let lines=[],undo=[],redo=[],points=0,cursor=null,pointer=null,active=null,tool='Pen',color=swatches[0][1];
    const names={Pen:'画笔',Rub:'橡皮',Snake:'小蛇',Lamp:'灯笼',Petal:'梅花'};
    const colors=swatches.map(([name,tone])=>{
      const b=document.createElement('button');b.type='button';b.title=name;
      b.setAttribute('aria-label',name);b.style.backgroundColor=tone;
      b.onclick=()=>{if(!enabled())return;finish();color=tone;if(tool==='Rub')tool='Pen';refresh();};
      $('yearColors').append(b);return b;
    });
    function refresh(){
      for(const key in names)$('year'+key).setAttribute('aria-pressed',String(tool===key));
      colors.forEach((b,i)=>b.setAttribute('aria-pressed',String(color===swatches[i][1])));
      $('yearCount').textContent=lines.length+' / 360 笔　'+points+' / 6000 点';
      $('yearUndo').disabled=!undo.length;$('yearRedo').disabled=!redo.length;$('yearClear').disabled=!lines.length;
    }
    function redraw(){points=count(lines);render(context,lines);refresh();changed();}
    function full(){note('画纸快满了，可以撤销再画。',true);}
    function record(batch){
      if(lines.length+batch.length>360||points+count(batch)>6000)return full();
      undo.push(batch);redo=[];lines.push(...batch);redraw();
    }
    function setup(v){
      finish();cursor=null;$('yearCursor').hidden=true;
      lines=v?v.map(l=>l.slice()):[];undo=[];redo=[];points=count(lines);render(context,lines);refresh();
    }
    for(const key in names)$('year'+key).onclick=()=>{
      if(!enabled())return;
      finish();tool=key;refresh();
      note(key==='Pen'?'拖动或轻点画纸。键盘用方向键移动，回车落笔。':key==='Rub'?'在要擦除的地方轻轻划过。':
        '选一种颜色，点画纸盖上「'+names[key]+'」。');
    };
    $('yearUndo').onclick=()=>{
      if(!enabled())return;
      finish();if(!undo.length)return;
      const batch=undo.pop();lines.splice(-batch.length);redo.push(batch);redraw();
    };
    $('yearRedo').onclick=()=>{
      if(!enabled())return;
      finish();if(!redo.length)return;
      const batch=redo.pop();undo.push(batch);lines.push(...batch);redraw();
    };
    $('yearClear').onclick=()=>{
      if(!enabled())return;
      finish();ask('换一张白纸？','本页未保存的笔迹会清空。可以重读已保存的私稿。','重画',()=>{setup(null);changed();});
    };
    function position(e){
      const r=canvas.getBoundingClientRect();
      return [clamp((e.clientX-r.left)*720/r.width,719),clamp((e.clientY-r.top)*540/r.height,539)];
    }
    function mark(x,y){
      if(points+(active.length/2-1)>=6000)return full();
      const end=active.length;
      if(end>=4&&active[end-2]===x&&active[end-1]===y)return;
      active.push(x,y);segment(context,active,Math.max(2,end-2));
    }
    function begin(x,y){
      if(tool!=='Rub'&&tool!=='Pen'){record(stamp(tool,x,y,color));return false;}
      if(lines.length>=360||points>=6000){full();return false;}
      active=tool==='Rub'?['#ffffff',Math.max(16,+range.value)]:[color,+range.value];mark(x,y);return true;
    }
    function finish(e){
      if(!active||e&&e.pointerId!==pointer)return;
      if(e?.type==='pointerup'&&enabled())mark(...position(e));
      const batch=active,id=pointer;active=null;pointer=null;
      if(id!=null&&canvas.hasPointerCapture?.(id))canvas.releasePointerCapture(id);
      if(batch.length>=4)record([batch]);
    }
    canvas.onpointerdown=e=>{
      if(!enabled()||pointer!==null||e.button!==0||e.isPrimary===false)return;
      e.preventDefault();cursor=null;$('yearCursor').hidden=true;
      if(begin(...position(e))){pointer=e.pointerId;canvas.setPointerCapture(pointer);}
    };
    canvas.onpointermove=e=>{if(active&&pointer===e.pointerId&&enabled())mark(...position(e));};
    canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=finish;
    canvas.onkeydown=e=>{
      if(!enabled()||active||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' ','Enter'].includes(e.key))return;
      e.preventDefault();cursor??=[360,270];
      const k=e.key,step=e.shiftKey?1:14,mark=$('yearCursor');
      cursor[0]=clamp(cursor[0]+step*((k==='ArrowRight')-(k==='ArrowLeft')),719);
      cursor[1]=clamp(cursor[1]+step*((k==='ArrowDown')-(k==='ArrowUp')),539);
      mark.hidden=false;mark.style.left=cursor[0]/7.2+'%';mark.style.top=cursor[1]/5.4+'%';
      if((k==='Enter'||k===' ')&&!e.repeat&&begin(...cursor))finish();
    };
    canvas.onblur=()=>{cursor=null;$('yearCursor').hidden=true;finish();};
    root.addEventListener('blur',()=>finish());
    $('yearDesk').addEventListener('click',()=>finish(),true);
    function visible(){
      finish();
      return context.getImageData(0,0,720,540).data.some(n=>n!==255);
    }
    return {read:()=>lines.length?lines:null,set:setup,canSend:visible};
  };
})(window);
