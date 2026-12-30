(function(){
  'use strict';
  const $=id=>document.getElementById(id),canvas=$('cavs'),ctx=canvas.getContext('2d',{alpha:false});
  const art=window.BoxArtKit;
  const studio=window.BoxStudio({channel:'paint',draw,editor:$('paper'),preview});
  const marks=[],past=[],future=[];
  let base={sheet:'',colors:{}},trim={key:'',color:''},behind=[],border=[],points=0,brush='pen',cursor=null,stop=false;
  let panel='',keyboard=null;
  const ink=()=>$('color').value.toLowerCase();
  const weight=lines=>lines.reduce((n,l)=>n+l.length/2-1,0);
  const length=()=>behind.length+marks.length+border.length;
  const strokes=()=>[...behind,...marks,...border];
  const {segment,render,paper}=window.BoxStrokes;
  function draw(node,work){node.replaceChildren(paper(work.content,work.title));}
  const canSubmit=()=>marks.some(l=>l[0]!=='#ffffff')||Object.values(base.colors).some(c=>c!=='#ffffff');
  function refresh(){
    const eraser=brush==='eraser';
    $('Line').setAttribute('aria-pressed',String(brush==='pen'));
    $('eraser').setAttribute('aria-pressed',String(eraser));
    $('fill').setAttribute('aria-pressed',String(brush==='fill'));
    $('stickers').setAttribute('aria-pressed',String(Object.hasOwn(art.stamps,brush)));
    $('stickers').textContent=art.stamps[brush]||'素材';
    $('stickers').title=art.stamps[brush]?'更换素材：'+art.stamps[brush]:'选择装饰素材';
    $('frames').setAttribute('aria-pressed',String(!!trim.key));
    $('strokeCircle').style.background=eraser?'#fff':ink();
    $('strokeCircle').style.width=$('strokeCircle').style.height=width()+'px';
    $('undo').disabled=!past.length;$('clear').disabled=!length();$('redo').disabled=!future.length;
    $('submit').disabled=!canSubmit();
    $('count').textContent=length()+' / 360 笔 · '+points+' / 6000 点';
  }
  function preview(){
    finish();
    const pixels=ctx.getImageData(0,0,720,540).data;
    if(!canSubmit()||!pixels.some(n=>n!==255)){studio.show('先加上自己的笔迹或为画稿填色吧！',true);return null;}
    return strokes();
  }
  function width(){return Math.max(brush==='eraser'?14:1,Number($('thickness').value));}
  function full(){studio.show('画纸空间不足，可撤销几步或保存到本机。',true);}
  function regenerate(){
    behind=base.sheet?art.template(base.sheet,base.colors):[];
    border=art.frame(trim.key,trim.color);points=weight(strokes());
  }
  function repaint(){
    render(ctx,strokes());refresh();
  }
  // History stores one small command per gesture, not a full bitmap per step.
  // A whole frame, a stamp and a fill each undo as one operation.
  function remember(op){
    past.push(op);if(past.length>400)past.shift();future.length=0;
  }
  function apply(op,forward){
    const value=forward?op.after:op.before;
    if(op.kind==='sheet')base=value;
    else if(op.kind==='frame')trim=value;
    else if(forward)marks.push(...op.lines);
    else marks.splice(-op.lines.length);
    regenerate();
  }
  function change(op){
    apply(op,true);
    if(points>6000||length()>360){apply(op,false);full();return false;}
    remember(op);repaint();return true;
  }
  function history(from,to,forward){
    finish();hideKit();if(!from.length||studio.locked())return;
    const op=from.pop();apply(op,forward);to.push(op);
    if(brush==='fill'&&!base.sheet)brush='pen';
    repaint();studio.show('');
  }
  function tool(value){
    finish();hideKit();brush=value;refresh();
    if(brush==='fill')studio.show('选一种颜色，点画稿内要上色的区域。想换画稿请再点「填色」。');
    else if(art.stamps[brush])studio.show('选好颜色，在画纸上点一下贴上「'+art.stamps[brush]+'」。点画笔恢复画画。');
    else studio.show('');
  }
  function sheet(key){
    if(key===base.sheet){tool(key?'fill':'pen');return;}
    if(change({kind:'sheet',before:base,after:{sheet:key,colors:{}}}))tool(key?'fill':'pen');
  }
  function fill(x,y){
    const i=art.hit(base.sheet,x,y);
    if(i<0){studio.show('请点画稿的空白图案内部。也可以用画笔自由涂画。');return;}
    if(base.colors[i]===ink())return;
    if(change({kind:'sheet',before:base,after:{...base,colors:{...base.colors,[i]:ink()}}}))studio.show('填好啦！换个颜色再点其他图案。');
  }
  function hideKit(){
    panel='';$('spring').setAttribute('aria-expanded','false');$('kit').hidden=true;$('palette').replaceChildren();
  }
  function openKit(id){
    finish();if(studio.locked())return;
    if(panel===id){hideKit();return;}
    hideKit();panel=id;
    const stamps=id==='stickers',frames=id==='frames',spring=id==='spring';
    $('spring').setAttribute('aria-expanded',String(spring));
    $('visitSpring').hidden=!spring;
    $('palette').classList.toggle('spring',spring);
    $('palette').classList.toggle('gallery',id==='fill');
    $('kitTitle').textContent=stamps?'选个素材':frames?'给画加边框':spring?'我为春天上个色':'选一张填色稿';
    $('kitHint').textContent=stamps?'贴纸跟随选色，选好再点画纸。':frames?'换框只更换边缘装饰，画稿仍在。':spring?'小样配色仅作参考，点进去自己上色吧！换稿保留画笔和贴纸，可撤销。':'点画稿里的图案填色。换稿会重置底色，保留画笔和贴纸，可撤销。';
    const options=stamps?art.stamps:frames?{...art.frames,'':'去掉边框'}:
      spring?{...Object.fromEntries(Object.entries(art.sheets).filter(([,s])=>s.spring)),'':'自己画春天'}:{...art.sheets,'':'白纸'};
    $('kit').hidden=false;
    for(const [key,row] of Object.entries(options)){
      const node=document.createElement('button'),label=document.createElement('span');
      node.type='button';node.id='choice-'+id+'-'+(key||'blank');label.textContent=row.name||row;
      const c=document.createElement('canvas');c.setAttribute('aria-hidden','true');
      c.width=720;c.height=540;
      const g=c.getContext('2d');
      if(stamps){
        c.width=c.height=100;
        render(g,art.stamp(key,50,50,ink()));
      }else if(frames)render(g,art.frame(key,ink()));
      else if(!key)render(g,[]);
      else render(g,spring?art.sample(key):art.template(key));
      node.append(c,label);
      node.setAttribute('aria-pressed',String(key===(stamps?brush:frames?trim.key:base.sheet)));
      node.onclick=()=>{
        if(panel!==id||studio.locked())return;
        hideKit();
        if(stamps)tool(key);
        else if(frames){
          if(key||trim.key){
            if(change({kind:'frame',before:trim,after:{key,color:ink()}}))studio.show(key?'已经装上「'+row+'」边框。':'边框已取下。');
          }
        }else{
          sheet(key);
          if(spring&&!key&&!base.sheet)studio.show('自由创作吧！用画笔画下你眼中的春天。');
          canvas.focus();
        }
      };
      $('palette').append(node);
    }
    $('kitBack').focus();
  }
  function coords(e){
    const r=canvas.getBoundingClientRect();
    if(r.width<=0||r.height<=0)return;
    return [Math.max(0,Math.min(719,Math.round(720*(e.clientX-r.left)/r.width))),
      Math.max(0,Math.min(539,Math.round(540*(e.clientY-r.top)/r.height)))];
  }
  function mark(e,last){
    const position=coords(e);if(!position)return;
    const line=marks.at(-1),[x,y]=position,n=line.length;
    if(n>=4){
      const d=Math.hypot(x-line[n-2],y-line[n-1]);
      if(!d||!last&&d<2)return;
    }
    if(points>=6000){stop=true;full();return;}
    line.push(x,y);points++;
    segment(ctx,line,n===2?2:n-2);
  }
  function finish(e){
    if(cursor===null||e&&cursor!==e.pointerId)return;
    if(e?.type==='pointerup')mark(e,true);
    const pointer=cursor;cursor=null;
    if(canvas.hasPointerCapture?.(pointer))canvas.releasePointerCapture(pointer);
    if(marks.at(-1)?.length===2)marks.pop();
    else remember({kind:'marks',lines:[marks.at(-1)]});
    if(border.length)repaint();else refresh();
  }
  function place(x,y){
    if(brush==='fill')fill(x,y);
    else if(art.stamps[brush])change({kind:'marks',lines:art.stamp(brush,x,y,ink())});
    else change({kind:'marks',lines:[[brush==='eraser'?'#ffffff':ink(),width(),x,y]]});
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0||cursor!==null||e.isPrimary===false||studio.locked())return;
    e.preventDefault();hideKit();hideCursor();
    const position=coords(e);if(!position)return;
    if(brush!=='pen'&&brush!=='eraser'){place(...position);return;}
    if(points>=6000||length()>=360){full();return;}
    canvas.setPointerCapture(e.pointerId);cursor=e.pointerId;
    marks.push([brush==='eraser'?'#ffffff':ink(),width()]);stop=false;
    studio.show('');mark(e,true);
  });
  canvas.addEventListener('pointermove',e=>{if(e.pointerId===cursor&&!stop)mark(e,false);});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,finish);
  function hideCursor(){keyboard=null;$('cross').hidden=true;}
  canvas.addEventListener('blur',hideCursor);
  canvas.addEventListener('keydown',e=>{
    if(studio.locked()||cursor!==null||panel)return;
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(e.key))return;
    e.preventDefault();keyboard??=[360,270];
    const k=e.key,d=e.shiftKey?1:12;
    keyboard[0]=Math.min(719,Math.max(0,keyboard[0]+(k==='ArrowLeft'?-d:k==='ArrowRight'?d:0)));
    keyboard[1]=Math.min(539,Math.max(0,keyboard[1]+(k==='ArrowUp'?-d:k==='ArrowDown'?d:0)));
    const cross=$('cross');cross.hidden=false;cross.style.left=keyboard[0]+'px';cross.style.top=keyboard[1]+'px';
    if(k===' '||k==='Enter')place(...keyboard);
  });
  window.addEventListener('blur',()=>finish());
  $('thickness').oninput=refresh;
  const picked=()=>{if(brush==='eraser')brush='pen';refresh();};
  $('color').oninput=picked;$('Line').onclick=()=>tool('pen');$('eraser').onclick=()=>tool('eraser');
  $('undo').onclick=()=>history(past,future,false);$('redo').onclick=()=>history(future,past,true);
  $('clear').onclick=()=>{
    finish();hideKit();
    studio.confirmAction('确定清空这张画纸吗？已提交的作品不会受影响。','清空画纸',()=>{
      base={sheet:'',colors:{}};trim={key:'',color:''};marks.length=past.length=future.length=0;
      regenerate();tool('pen');repaint();
    });
  };
  $('download').onclick=()=>{
    finish();
    const link=document.createElement('a');link.href=canvas.toDataURL('image/png');link.download='我的涂鸦.png';
    document.body.append(link);link.click();link.remove();
  };
  for(const node of document.querySelectorAll('[data-ink]')){
    node.style.background=node.dataset.ink;
    node.onclick=()=>{$('color').value=node.dataset.ink;picked();};
  }
  for(const id of ['stickers','frames','fill','spring'])$(id).onclick=()=>openKit(id);
  $('visitSpring').onclick=()=>{if(panel==='spring'&&!studio.locked()){hideKit();studio.springWall();}};
  $('kitBack').onclick=()=>{const previous=panel;hideKit();$(previous)?.focus();};
  $('kit').addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();$('kitBack').click();}});
  for(const id of ['yearOpen','all','own','submit','hatEvent','princessEvent','thanksEvent','summerEvent','motherEvent'])$(id)?.addEventListener('click',()=>{finish();hideKit();},true);
  if(location.hash==='#stone')sheet('stone');
  else if(location.hash==='#spring')openKit('spring');
  else if(location.hash==='#color')openKit('fill');
  repaint();
})();
