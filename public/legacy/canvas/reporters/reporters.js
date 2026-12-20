(function(root){
  'use strict';
  const stops=[
    ['stationMaster','1','中央车站','烦不怕站长','fanbupa.svg','我会在车站广播提醒大家，请走水路的旅客绕开岩浆。'],
    ['pandaGod','treeHouse','魔法树屋','Panda 神','panda.png','水底冒出滚烫的气泡？我得回去查查魔法书。'],
    ['kela','5','妞妞小庄','克拉妈妈','kela.png','小盒子们放学了，我去村口等着，叫他们先别去海底玩。'],
    ['qiDada','volcano','火焰山','七大大','collection/qiDada-210.png','我在火焰山见过这种裂缝，快把大家的回信捎给市长！']
  ];
  const mayor=['mayor','townHall','议事厅','巴拉布市长','mayor.png'];
  const entry=location.hash.slice(1),want=step=>step===0?'enrol':step===9?'deliver':step%2?'brief':'file';
  function verify({reporters:v,profile:p,receipt:r,replayed},body,same){
    if(!same(v)||!Number.isInteger(v.step)||v.step<0||v.step>10||v.step!==(p.pressTrail??0)||
       !Number.isSafeInteger(v.cameras)||v.cameras<0||typeof v.ticket!=='string'||!/^[a-f0-9]{32}$/.test(v.ticket)||
       !Array.isArray(v.prints)||v.prints.length!==Math.max(0,Math.floor((v.step-1)/2))||
       v.prints.some((s,i)=>s?.scene!==stops[i][1])||
       v.ready!==null&&(![2,4,6,8].includes(v.step)||v.ready?.scene!==stops[v.prints.length][1]||
         typeof v.ready.id!=='string'||!/^[a-f0-9-]{36}$/.test(v.ready.id)))return false;
    if(!body)return !r;
    return typeof replayed==='boolean'&&r.after===v.ticket&&r.ticket===body.ticket&&r.ticket!==v.ticket&&
      r.changed===true&&r.step===v.step&&r.photoId===body.photoId&&v.step>0&&r.action===want(v.step-1);
  }
  function img(el,url){
    const result=el('img');result.src='/legacy/map/npc/'+url;result.alt='';return result;
  }
  async function develop(box,recipe,name){
    try{
      const {printPhoto}=await import('../moodnote/print.js?v=video-196');
      if(!box.isConnected)return;
      const paper=await printPhoto(recipe);
      if(!box.isConnected)return;
      paper.setAttribute('aria-label',name+'旅行照');box.replaceChildren(paper);
    }catch{if(box.isConnected)box.textContent='照片已存入相册';}
  }
  function draw({source:{reporters:v,profile:p},scene,list,nav,el,button,go,check,send,note}){
    const {step,prints,ready,cameras,ticket}=v,count=prints.length,action=want(step);
    const posting=step===9,finished=step===10,photo=action==='file'&&!finished,locked=p.marianaAlert!==3;
    const [key,room,place,who,icon,line]=stops[step?count:4]||mayor;
    const here=scene===room&&(key===entry||photo);
    const desk=el('article'),clipping=el('div'),roll=el('div',null,'roll');
    const headline=locked?'来信还没送到':finished?'四站采访已交稿':posting?'最后一站 · 议事厅':
      !step?'市长招募通讯员':'第 '+(count+1)+' 站 · '+place;
    const quote=locked?'先找烦不怕站长，帮作作把告急照片送到市长手上。':
      finished?'消息传到了！四张照片都夹在了手册里。你也可以写一张推推卡，告诉更多小盒子。':
      posting?'四位朋友都收到了消息？让我看看这四张照片吧。':
      !step?'我想请你把土鱼沟出现岩浆的消息带给四位朋友。每站谈完拍一张照，贴在下面。':
      photo?line:'土鱼沟岩浆翻滚，作作捎来了告急信。先把这件事告诉'+who+'，再在这里留影。';
    clipping.append(el('h2',headline),el('p',quote));
    const tally=el('aside');tally.append(el('strong',count+' / 4 张'),el('span','照相机 × '+cameras));
    desk.append(img(el,icon),clipping,tally);
    stops.forEach(([,loc,town,name,file],i)=>{
      const saved=i<count,pic=prints[i]||(i===count?ready:null),active=step>0&&i===count;
      const mount=el('figure',null,saved?'done':active?'current':''),box=el('div',null,'exposure');
      box.append(img(el,file));
      if(pic)develop(box,pic,town);
      mount.append(box,el('b',name),el('small',town),el('i',saved?'已收录':pic?'待贴':String(i+1).padStart(2,'0')));
      roll.append(mount);
    });
    list.append(desk,roll);
    const link=(name,id,cls='accept')=>button(nav,name,()=>go(id,'reporters',true),cls);
    if(locked){
      note('先完成「马里亚纳告急」，还能获得 5 个照相机。');link('查看告急信','letter');
    }else if(finished){
      note('推推卡是可编辑的草稿，默认不附照片。不分享也算完成。');
      link('写推推卡','draft');
    }else if(!here){
      note('到'+place+'，点'+who+' → 盒子通讯员。');
      link((scene===room?'找'+who:'去'+place),key);
    }else if(!step){
      note('每张新照片用 1 个照相机，已有的可以直接用。');
      button(nav,'我来当通讯员',()=>send({action,ticket}),'accept');
    }else if(posting){
      note('只提交本次采访的四张照片，不公开，也不会从相册移除。');
      button(nav,'交给市长',()=>check('把四站的采访记录交给市长？',{action,ticket},'不会替你发推推卡。'),'accept');
    }else if(!photo){
      note('采访后再取景，旧照片不计入。');
      button(nav,'告诉'+who,()=>send({action,ticket}),'accept');
    }else{
      note(ready?'已选中这里最新的一张旅行照。重拍另用 1 个照相机。':
        cameras?'选好构图后拍照，点「回通讯手册」再把照片贴好。':'还差一个照相机，到商城的魔法道具里补给吧。');
      if(ready)button(nav,'贴上照片',()=>send({action,ticket,photoId:ready.id}),'accept');
      if(cameras)link(ready?'重新取景':'打开照相机','camera',ready?'quiet':'accept');
    }
    if(!locked&&step<9&&cameras<4-count-(ready?1:0))link('补充照相机','shop','quiet');
    button(nav,'返回',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/reporters',draw,verify,watch:p=>[p.pressTrail,p.marianaAlert,p.inventory?.items]});
})(window);
