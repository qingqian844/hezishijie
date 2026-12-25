// The selected file stays in the browser. Only a confirmed 60 × 60 RGB
// crop can be submitted. Never display the stored value as an image URL.
(function(root){
'use strict';
const tile=60,side=232;
function surface(size){
  const c=document.createElement('canvas');c.width=c.height=size;return c;
}
function draw(pixels){
  if(typeof pixels!=='string'||pixels.length!==tile*tile*4||/[^A-Za-z0-9+/]/.test(pixels))
    throw Error('头像记录不完整。');
  const raw=atob(pixels),c=surface(tile),ctx=c.getContext('2d'),data=ctx.createImageData(tile,tile);
  for(let i=0,j=0;i<raw.length;){
    data.data[j++]=raw.charCodeAt(i++);data.data[j++]=raw.charCodeAt(i++);
    data.data[j++]=raw.charCodeAt(i++);data.data[j++]=255;
  }
  ctx.putImageData(data,0,0);c.setAttribute('aria-label','我的推推头像');return c;
}
function encode(canvas){
  const c=surface(tile),ctx=c.getContext('2d');
  ctx.imageSmoothingQuality='high';ctx.drawImage(canvas,0,0,tile,tile);
  const data=ctx.getImageData(0,0,tile,tile).data;
  let text='';
  for(let i=0;i<data.length;i+=4)text+=String.fromCharCode(data[i],data[i+1],data[i+2]);
  return btoa(text);
}
async function localFile(f){
  if(!f||!f.size||f.size>5*1024*1024)throw Error('请选择 5 MB 以内的照片。');
  const first=new Uint8Array(await f.slice(0,12).arrayBuffer());
  const match=a=>a.every((v,i)=>first[i]===v);
  if(!(f.type==='image/jpeg'&&match([255,216,255]))&&
     !(f.type==='image/png'&&match([137,80,78,71,13,10,26,10])))
    throw Error('请选一张 JPG 或 PNG 照片。');
  const url=URL.createObjectURL(f),img=new Image();
  try{
    img.src=url;await img.decode();
    if(!img.naturalWidth||!img.naturalHeight||Math.max(img.naturalWidth,img.naturalHeight)>8192||
       img.naturalWidth*img.naturalHeight>25000000)throw Error();
    // Freeze a still at selection, including animated PNGs.
    const k=Math.min(1,2048/Math.max(img.naturalWidth,img.naturalHeight));
    const c=surface(1);c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k));
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);return c;
  }catch{throw Error('图片太大或无法读取，请换一张。');}
  finally{URL.revokeObjectURL(url);}
}
async function boxPortrait(request,board){
  const [data,mod]=await Promise.all([request('/api/camera'),import('./print.js?v=video-226')]);
  if(data.account!==board.account||data.server!==board.server||!data.ready)throw Error('请等人物站稳，重新取景。');
  return mod.printPortrait({...data,direction:3});
}
function editor({page,make,button,main,request,board,cancel,save,active}){
  let source=null,sequence=0,x=0,y=0,turns=0,zoom=1,drag=null,alive=true,loading=false;
  const input=make('input');input.type='file';input.accept='image/jpeg,image/png';input.hidden=true;
  const box=make('section','ttCrop'),mat=make('div','ttMat'),art=surface(side),panel=make('div','ttTools');
  art.tabIndex=0;art.setAttribute('aria-label','裁剪头像，拖动或按方向键移动');
  const label=make('p','ttCaption','选择照片，或用现在的盒子造型。');label.setAttribute('role','status');
  const pick=button('选择照片',()=>{input.value='';input.click();});
  const take=button('用我的盒子',()=>load(()=>boxPortrait(request,board)));
  const range=make('input');range.type='range';range.min='100';range.max='300';range.step='5';range.value='100';
  range.setAttribute('aria-label','裁剪大小');
  const out=make('b','','100%'),size=make('div','ttZoom');
  const row=(...els)=>{const group=make('div','ttActions');group.append(...els);return group;};
  const less=button('缩小',()=>scale(zoom-.1)),more=button('放大',()=>scale(zoom+.1));
  const left=button('左转',()=>turn(-1)),right=button('右转',()=>turn(1)),start=button('重置',reset);
  const next=main('继续',preview);
  const ready=()=>source&&!loading&&alive&&active();
  const shown=()=>alive&&box.isConnected&&active();
  input.onchange=()=>{const f=input.files?.[0];input.value='';if(f&&shown())load(()=>localFile(f));};
  size.append(less,range,more,out);
  mat.append(art,make('span','ttGuides'));
  panel.append(make('h3','','裁剪推推头像'),row(pick,take),size,row(left,right,start),label,row(button('取消上传',cancel),next));
  box.append(mat,panel,input);
  page.append(box);
  function render(){
    const ctx=art.getContext('2d'),bg=ctx.createLinearGradient(0,0,side,side);
    bg.addColorStop(0,'#cff9ff');bg.addColorStop(1,'#a19de4');ctx.fillStyle=bg;ctx.fillRect(0,0,side,side);
    if(source){
      const k=side/Math.min(source.width,source.height)*zoom,w=source.width*k,h=source.height*k;
      const dx=Math.max(0,((turns%2?h:w)-side)/2),dy=Math.max(0,((turns%2?w:h)-side)/2);
      x=Math.min(dx,Math.max(-dx,x));y=Math.min(dy,Math.max(-dy,y));
      ctx.save();ctx.translate(side/2+x,side/2+y);ctx.rotate(turns*Math.PI/2);
      ctx.drawImage(source,-w/2,-h/2,w,h);ctx.restore();
    }else{
      ctx.fillStyle='#474076';ctx.textAlign='center';ctx.font='bold 18px sans-serif';
      ctx.fillText('JPG · PNG',side/2,side/2-6);ctx.font='16px sans-serif';ctx.fillText('不超过 5 MB',side/2,side/2+23);
    }
    for(const e of [left,right,start,next,range,less,more])e.disabled=!source||loading;
    less.disabled||=zoom<=1;more.disabled||=zoom>=3;
    range.value=String(Math.round(zoom*100));out.textContent=range.value+'%';
    mat.classList.toggle('ready',!!source&&!loading);
  }
  async function load(fn){
    const n=++sequence;
    source=drag=null;loading=true;label.textContent='正在准备小图…';render();
    try{
      const img=await fn();
      if(!shown()||n!==sequence)return;
      source=img;loading=false;label.textContent='拖动画面，调整大小和方向。';reset();
    }catch(e){
      if(!shown()||n!==sequence)return;
      source=null;loading=false;render();label.textContent=e.message||'请换一张照片再试。';
    }
  }
  function scale(value){
    if(!ready())return;
    const k=Math.min(3,Math.max(1,Math.round(value*100)/100));
    x*=k/zoom;y*=k/zoom;zoom=k;drag=null;render();
  }
  function reset(){drag=null;x=y=turns=0;zoom=1;render();}
  function turn(dir){
    if(!ready())return;
    [x,y]=[-dir*y,dir*x];turns=(turns+dir+4)%4;drag=null;render();
  }
  range.oninput=()=>scale(Number(range.value)/100);
  art.onpointerdown=e=>{
    if(!ready()||e.button!==0||drag)return;
    art.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY};
  };
  art.onpointermove=e=>{
    if(!ready()||drag?.id!==e.pointerId)return;
    const b=art.getBoundingClientRect();
    x+=(e.clientX-drag.x)*side/b.width;y+=(e.clientY-drag.y)*side/b.height;
    drag.x=e.clientX;drag.y=e.clientY;render();
  };
  art.onpointerup=art.onpointercancel=art.onlostpointercapture=e=>{if(drag?.id===e.pointerId)drag=null;};
  art.onkeydown=e=>{
    if(!ready())return;
    const step={ArrowLeft:[-4,0],ArrowRight:[4,0],ArrowUp:[0,-4],ArrowDown:[0,4]}[e.key];
    if(step){e.preventDefault();x+=step[0];y+=step[1];render();}
  };
  function preview(){
    if(!ready()||!shown())return;
    let pixels;
    try{pixels=encode(art);}catch{label.textContent='无法裁剪这张图，请换一张。';return;}
    const back=()=>{page.replaceChildren(box);render();next.focus();};
    const image=draw(pixels);image.className='ttSample';
    const detail=make('div','ttTools');
    detail.append(make('h3','','用这张推推头像？'),make('p','ttIntro','仅给自己看。存档只保留 60 × 60 的小图，不保留原照片。'),
      row(button('返回裁剪',back),main('保存头像',()=>save(pixels))));
    page.replaceChildren(image,detail);
  }
  render();
  return ()=>{alive=false;sequence++;source=drag=null;input.value='';art.width=1;};
}
root.BoxTuituiFace={draw,editor};
})(window);
