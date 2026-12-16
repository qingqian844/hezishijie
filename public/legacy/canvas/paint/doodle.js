(function(){
  'use strict';
  const $=id=>document.getElementById(id),canvas=$('cavs'),ctx=canvas.getContext('2d',{alpha:false});
  let lines=[],undone=[],size=0,eraser=false,cursor=null,limit=false;
  function segment(g,line,from=2){
    const [color,width]=line,x=line[from],y=line[from+1];
    g.fillStyle=g.strokeStyle=color;g.lineWidth=width;g.lineCap=g.lineJoin='round';
    g.beginPath();
    if(line.length===from+2){
      g.arc(x,y,width/2,0,Math.PI*2);g.fill();
    }else{
      g.moveTo(x,y);for(let i=from+2;i<line.length;i+=2)g.lineTo(line[i],line[i+1]);
      g.stroke();
    }
  }
  function render(g,strokes){
    g.fillStyle='#fff';g.fillRect(0,0,720,540);
    for(const line of strokes)segment(g,line);
  }
  function draw(node,work){
    const c=document.createElement('canvas');c.width=720;c.height=540;
    c.setAttribute('aria-label',work.title);
    render(c.getContext('2d'),work.content);node.replaceChildren(c);
  }
  function refresh(){
    $('Line').setAttribute('aria-pressed',String(!eraser));$('eraser').setAttribute('aria-pressed',String(eraser));
    $('strokeCircle').style.background=eraser?'#fff':$('color').value;
    $('strokeCircle').style.width=$('strokeCircle').style.height=width()+'px';
    $('undo').disabled=!lines.length;$('clear').disabled=!lines.length;$('redo').disabled=!undone.length;
    $('submit').disabled=!lines.length;
    $('count').textContent=lines.length+' / 360 笔 · '+size+' / 6000 点';
  }
  function preview(){
    // Erasing all marks does not leave a drawable work.
    const pixels=ctx.getImageData(0,0,720,540).data;
    if(!pixels.some(n=>n!==255)){studio.show('画纸还是空的，先画点什么吧！',true);return null;}
    return lines;
  }
  const studio=window.BoxStudio({channel:'paint',draw,editor:$('paper'),preview});
  function width(){return Math.max(eraser?14:1,Number($('thickness').value));}
  function mark(e,last){
    const line=lines.at(-1),rect=canvas.getBoundingClientRect();
    if(rect.width<=0||rect.height<=0)return;
    const x=Math.max(0,Math.min(719,Math.round(720*(e.clientX-rect.left)/rect.width)));
    const y=Math.max(0,Math.min(539,Math.round(540*(e.clientY-rect.top)/rect.height)));
    const n=line.length;
    if(n>=4){
      const d=Math.hypot(x-line[n-2],y-line[n-1]);
      if(!d||!last&&d<2)return;
    }
    if(size>=6000){limit=true;studio.show('已到画纸上限，可撤销几笔或保存到本机。',true);return;}
    line.push(x,y);size++;
    segment(ctx,line,n===2?2:n-2);
  }
  function finish(e){
    if(cursor===null||e&&cursor!==e.pointerId)return;
    if(e?.type==='pointerup')mark(e,true);
    const pointer=cursor;cursor=null;
    if(canvas.hasPointerCapture?.(pointer))canvas.releasePointerCapture(pointer);
    if(lines.at(-1)?.length===2)lines.pop();
    refresh();
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0||cursor!==null||e.isPrimary===false||studio.locked())return;
    if(size>=6000||lines.length>=360){studio.show('已到画纸上限，可撤销几笔或保存到本机。',true);return;}
    e.preventDefault();canvas.setPointerCapture(e.pointerId);cursor=e.pointerId;
    lines.push([eraser?'#ffffff':$('color').value.toLowerCase(),width()]);undone=[];limit=false;
    studio.show('');mark(e,true);
  });
  canvas.addEventListener('pointermove',e=>{if(e.pointerId===cursor&&!limit)mark(e,false);});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,finish);
  window.addEventListener('blur',()=>finish());
  $('thickness').oninput=refresh;
  $('color').oninput=$('Line').onclick=()=>{eraser=false;refresh();};
  $('eraser').onclick=()=>{eraser=true;refresh();};
  function history(from,to,sign){
    finish();if(!from.length)return;
    const last=from.pop();to.push(last);size+=sign*(last.length/2-1);
    render(ctx,lines);studio.show('');refresh();
  }
  $('undo').onclick=()=>history(lines,undone,-1);
  $('redo').onclick=()=>history(undone,lines,1);
  $('clear').onclick=()=>{
    finish();
    studio.confirmAction('确定清空这张画纸吗？已提交的作品不会受影响。','清空画纸',()=>{
      lines=[];undone=[];size=0;render(ctx,lines);refresh();studio.show('');
    });
  };
  $('download').onclick=()=>{
    finish();
    const link=document.createElement('a');link.href=canvas.toDataURL('image/png');link.download='我的涂鸦.png';
    document.body.append(link);link.click();link.remove();
  };
  for(const node of document.querySelectorAll('[data-ink]')){
    node.style.background=node.dataset.ink;
    node.onclick=()=>{$('color').value=node.dataset.ink;eraser=false;refresh();};
  }
  render(ctx,lines);refresh();
})();
