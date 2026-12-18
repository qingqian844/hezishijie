import {day,position,printPhoto,title} from './print.js?v=video-196';

const $=id=>document.getElementById(id);
const presets={x:512,y:485,direction:3,zoom:2,frame:'honey'};
const clock=ms=>new Date(ms+28800000).toISOString().slice(11,19);
const choice={dir:'direction',zoom:'zoom',frame:'frame'};

export function createAlbum({owner,valid,request,nonce,closeApp,stop,canShare,attach}){
  const dialog=$('studio'),paper=$('print'),status=$('previewStatus'),ctx=paper.getContext('2d');
  let exported='',mode='',album=null,picked=null,layout={...presets},before=null,history=[];
  let loading=false,shutter=false,pending=null,dead=false,paint=0,reading=0,developed=false,rendering=false;
  const canUse=()=>!dead&&valid()&&parent.BoxAPI?.getProfile()?.account===owner;
  const say=text=>$('studioHint').textContent=text;
  const blocked=()=>shutter||!!pending||loading;
  function controls(){
    const taking=mode==='shoot',disable=blocked();
    $('shootStatus').hidden=!!album||loading;
    $('shootStatus').textContent='相册加载失败，请点这里重试';
    $('photoHeading').textContent=taking?'盒子照相机':'我的相册';
    $('stock').textContent=album?'相机 '+album.remaining+' 个  ·  相册 '+album.total+' 张':'';
    $('setupPhoto').hidden=!taking;$('book').hidden=taking;
    $('goShoot').hidden=taking;$('goAlbum').hidden=!taking;
    $('goAlbum').disabled=$('goShoot').disabled=disable;
    $('backBread').disabled=shutter;
    $('closePhoto').disabled=shutter;
    $('albumPages').hidden=!history.length&&!album?.before;
    $('olderPhoto').disabled=disable||!album?.before;
    $('newerPhoto').disabled=disable||!history.length;
    for(const [key,field] of Object.entries(choice)){
      for(const b of dialog.querySelectorAll('[data-'+key+']')){
        b.setAttribute('aria-pressed',String(b.dataset[key]===String(layout[field])));
        b.disabled=disable||!album;
      }
    }
    $('resetAim').disabled=disable||!album;
    $('reloadCamera').hidden=disable||rendering||!!(album?.ready&&developed);
    $('shoot').disabled=!taking||loading||shutter||!pending&&(!developed||!album?.ready||!album.remaining);
    $('shoot').textContent=shutter?'冲洗中…':pending?'确认上次拍照':album&&!album.remaining?'照相机用完了':'拍照保存 · 用 1 个';
    $('attachPhoto').hidden=!picked||taking;
    $('attachPhoto').disabled=disable||!developed||!picked||taking||!canShare();
    $('savePhoto').hidden=disable||!developed||!picked||taking||!exported;
    paper.setAttribute('aria-label',taking?'点击布景或按方向键调整站位':'相册照片');
    paper.style.cursor=taking&&!disable?'crosshair':'default';
  }
  function release(){
    if(exported)URL.revokeObjectURL(exported);
    exported='';$('savePhoto').removeAttribute('href');$('printCopy').removeAttribute('src');$('printCopy').hidden=true;
  }
  function clear(text){
    release();
    paint++;developed=false;rendering=false;ctx.clearRect(0,0,paper.width,paper.height);
    status.textContent=text;status.hidden=!text;
    $('sceneLabel').textContent='旅行纪念';
    controls();
  }
  function compose(){
    const {scene,skin,hat}=album;
    return {scene,skin,hat,...(album.paint?{paint:album.paint}:{}),...layout};
  }
  async function draw(){
    const taking=mode==='shoot';
    const p=taking?{...compose(),takenAt:album.serverTime}:picked;
    clear(p?'正在冲洗…':'翻过新的一页，去拍第一张照片吧。');
    if(!p)return;
    const id=paint;rendering=true;controls();
    try{
      $('sceneLabel').textContent=title(p.scene);
      const result=await printPhoto(p);
      if(id!==paint||!dialog.open||!canUse())return;
      ctx.drawImage(result,0,0);developed=true;status.hidden=true;
      if(!taking){
        $('printDate').textContent=day(p.takenAt)+' · '+clock(p.takenAt);
        paper.toBlob(blob=>{
          if(id!==paint||!dialog.open||!canUse()||!blob)return;
          exported=URL.createObjectURL(blob);
          $('printCopy').src=exported;$('printCopy').hidden=false;
          const link=$('savePhoto');
          link.href=exported;
          link.download='盒子世界-'+title(p.scene)+'-'+day(p.takenAt)+'-'+clock(p.takenAt).replaceAll(':','')+'.png';
          controls();
        },'image/png');
      }
    }catch(e){
      if(id===paint){status.hidden=false;status.textContent='冲洗失败，请重试。';say(e.message);}
    }finally{if(id===paint){rendering=false;controls();}}
  }
  function selectPhoto(i){
    if(blocked()||mode!=='album'||!canUse())return;
    picked=album.photos[i]||null;
    [...$('shots').children].forEach((b,n)=>b.setAttribute('aria-pressed',String(n===i)));
    draw();
  }
  function list(){
    $('shots').replaceChildren();$('shots').scrollTop=0;$('printDate').textContent='';
    const start=history.length*12;
    for(const [i,p] of album.photos.entries()){
      const b=document.createElement('button');
      let name='纪念照';try{name=title(p.scene);}catch{}
      const count=document.createElement('span'),time=document.createElement('time'),caption=document.createElement('span');
      count.textContent=String(start+i+1).padStart(2,'0');caption.textContent=name;
      time.textContent=clock(p.takenAt).slice(0,5);
      b.append(count,caption,time);b.title=day(p.takenAt)+' '+clock(p.takenAt)+' · '+name;
      b.setAttribute('aria-label','第 '+(start+i+1)+' 张 · '+b.title);
      b.onclick=()=>selectPhoto(i);$('shots').appendChild(b);
    }
    selectPhoto(0);
  }
  async function load(next,nextCursor=null,stack=[],note=''){
    if(!canUse()||shutter||pending)return;
    const id=++reading;loading=true;mode=next;picked=null;album=null;
    $('shots').replaceChildren();$('printDate').textContent='';
    clear('准备相纸…');say('正在读取自己的相册…');
    try{
      const data=await request('/api/camera'+(nextCursor?'?before='+encodeURIComponent(nextCursor):''));
      if(id!==reading||!dialog.open)return;
      if(!canUse()||data.account!==owner){stop('登录账号已变化，请重新打开面包机。');return;}
      if(!Array.isArray(data.photos))throw Error('相册暂时无法读取。');
      album=data;loading=false;history=stack;before=nextCursor;
      if(mode==='shoot'){
        layout={...presets};
        say(!data.ready?'房间还没连好，请稍后重新取景。':!data.remaining?
          '可免费试拍。请到「商城 → 社区 → 魔法道具」第 3 页补充照相机，每个 10 盒币。':
          '取景免费，按下拍照保存才会用掉 1 个照相机。相片先存到自己的相册。');
        draw();
      }else{
        say(note||'这里是你的相册。点右侧照片回看，可下载留作纪念。');list();
      }
    }catch(e){
      if(id!==reading)return;
      if(e.status===401){stop('登录已失效，请重新打开面包机。');return;}
      loading=false;history=[];before=null;clear('暂时无法读取。');say(e.message);
    }finally{if(id===reading){loading=false;controls();}}
  }
  async function shoot(){
    if(!canUse()||!dialog.open||$('shoot').disabled||mode!=='shoot'||shutter)return;
    try{
      if(!pending)pending={action:'shoot',requestId:nonce(),account:owner,server:album.server,...compose()};
      shutter=true;controls();say('正在冲洗，请稍等…');
      const result=await request('/api/camera/action',{method:'POST',body:pending});
      if(dead)return;
      if(!canUse()||result.profile?.account!==owner){stop('账号已变化，请重新打开相册。');return;}
      BoxAPI.adopt(result.profile);
      pending=null;shutter=false;
      await load('album',null,[],'已存入我的相册，还没有公开。剩余 '+result.remaining+' 个照相机。');
    }catch(e){
      if(dead)return;
      if(e.status===401){stop('登录已失效，请重新打开面包机。');return;}
      if(!pending||e.status&&e.status<500||e.code==='DEPLOYMENT_DRAIN'){
        pending=null;developed=false;say(e.message);
      }else say('暂未收到冲洗结果。点「确认上次拍照」重试，不会重复扣除。');
    }finally{shutter=false;controls();}
  }
  function move(p){
    if(mode!=='shoot'||!album||blocked()||!canUse())return;
    Object.assign(layout,p);draw();
  }
  for(const [key,field] of Object.entries(choice))for(const b of dialog.querySelectorAll('[data-'+key+']')){
    b.onclick=()=>move({[field]:field==='frame'?b.dataset[key]:Number(b.dataset[key])});
  }
  const steps={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,-16],ArrowDown:[0,16]};
  paper.onkeydown=e=>{
    if(mode!=='shoot'||!Object.hasOwn(steps,e.key))return;
    e.preventDefault();const [dx,dy]=steps[e.key];
    move({x:Math.max(36,Math.min(988,layout.x+dx)),y:Math.max(110,Math.min(604,layout.y+dy))});
  };
  paper.onclick=e=>{
    if(e.detail!==0)move(position(paper,e.clientX,e.clientY));
  };
  $('resetAim').onclick=()=>move(presets);
  $('goShoot').onclick=$('reloadCamera').onclick=()=>load('shoot');
  $('goAlbum').onclick=$('shootStatus').onclick=()=>load('album');
  $('newerPhoto').onclick=()=>load('album',history.at(-1),history.slice(0,-1));
  $('olderPhoto').onclick=()=>load('album',album.before,[...history,before]);
  $('shoot').onclick=shoot;
  $('attachPhoto').onclick=()=>{
    if(mode!=='album'||!dialog.open||!canUse()||blocked()||!developed||!picked||!canShare())return;
    if(attach(picked.id,paper))hide();
  };
  $('savePhoto').onclick=e=>{
    if(!canUse()||!picked||!developed||mode!=='album'||!exported){e.preventDefault();return;}
    say('已生成 PNG 原图。浏览器没有弹出下载时，也可以长按或右击左边的相片保存。');
  };
  function hide(){
    reading++;loading=false;mode='';picked=null;album=null;history=[];before=null;pending=null;
    $('shots').replaceChildren();$('printDate').textContent='';clear('');say('');dialog.close();
  }
  $('backBread').onclick=()=>{if(!shutter)hide();};
  $('closePhoto').onclick=()=>{if(!shutter)closeApp();};
  dialog.oncancel=e=>{e.preventDefault();if(!shutter)hide();};
  return {
    refresh(){if(dialog.open)controls();},
    show(which){
      if(dead||dialog.open)return;
      if(!canUse()){stop('请回到游戏后重新打开相册。');return;}
      dialog.showModal();load(which);
    },
    destroy(){dead=true;hide();}
  };
}
