/* The passport can show a painted car with an accessory before any trip.
 * The collection loads the growth book only. Workshop and PK belong to
 * the garage room and are activated by the first committed visit. */
(function(root){
  'use strict';
  let pending=null;
  const profile=()=>root.BoxAPI?.getProfile?.();
  const location=()=>root.BoxScenes?.current;
  const owner=()=>root.BoxSocial?.ownerForScene?.('garage')||profile()?.account;
  const charmSrc=id=>typeof id==='string'&&/^420000(?:2[4-9]|3[012])$/.test(id)?'/legacy/UI/garage/charms/'+id+'.svg':'';
  function dressCar(base,id){
    const src=charmSrc(id);
    if(!src)return base;
    const frame=document.createElement('span'),piece=document.createElement('img');
    frame.className=base.className+' garage-dressed';frame.dataset.charm=id;
    piece.className='garage-car-charm';piece.alt='';piece.draggable=false;
    piece.addEventListener('error',()=>{piece.hidden=true;});piece.src=src;
    base.className='garage-painted-base';frame.append(base,piece);return frame;
  }
  function init(){
    return root.BoxGarageGrowth.init({profile:profile(),applyProfile:p=>root.BoxAPI.adopt(p),
      onOpenTransport:()=>root.BoxCompanions.openGarage(),stopMovement:()=>root.BoxGame.stop()});
  }
  function close(){
    if(!pending)return;
    pending.remove();pending=null;
    root.removeEventListener('box:scenechange',close);
    root.removeEventListener('box:logout',close);
    root.removeEventListener('pagehide',close);
    root.removeEventListener('keydown',escape);
  }
  function escape(event){if(event.key==='Escape'){event.preventDefault();close();}}
  function openCars(){
    if(pending||!profile()?.account)return false;
    if(location()==='garage'||root.BoxGarageGrowth?.initialized)return root.BoxGarageGrowth?.openCars();
    const {account,server}=profile(),scene=location(),host=owner();
    const pane=pending=document.createElement('div');pane.id='garageEntryWait';
    const card=document.createElement('section'),info=document.createElement('p');
    card.setAttribute('role','dialog');card.setAttribute('aria-label','我的赛车');
    info.setAttribute('role','status');
    const current=()=>pending===pane&&profile()?.account===account&&profile()?.server===server&&
      scene===location()&&host===owner();
    function button(title,run){
      const b=document.createElement('button');b.type='button';b.textContent=title;
      b.onclick=()=>{if(pending===pane&&b.isConnected)run();};return b;
    }
    const cancel=button('取消',close);
    async function run(){
      if(!current()){if(pending===pane)close();return;}
      info.textContent='正在打开我的赛车…';card.replaceChildren(info,cancel);cancel.focus();
      try{
        await root.BoxSceneLoading.prepareStyles('garageInventory');
        if(!current()){if(pending===pane)close();return;}
        const book=init();close();book.openCars();
      }catch{
        if(!current()){if(pending===pane)close();return;}
        info.textContent='赛车手册载入失败，请重试。';
        const retry=button('重试',run);card.replaceChildren(info,retry,cancel);retry.focus();
      }
    }
    pane.append(card);document.body.append(pane);
    root.addEventListener('box:scenechange',close);root.addEventListener('box:logout',close);
    root.addEventListener('pagehide',close);root.addEventListener('keydown',escape);
    run();return true;
  }
  function summerRaceLine(row,first,time){
    if(row?.kind!=='goggles'||!Number.isSafeInteger(time)||row.day!==Math.floor((time+28800000)/86400000)||
       typeof row.lit!=='boolean'||!Number.isSafeInteger(row.stars)||row.stars<1||row.stars>30||
       !Number.isSafeInteger(row.amount)||(first?row.amount<5||row.amount>10:row.amount!==3))return '';
    return '防风镜 +'+row.amount+' · '+(row.lit?'点亮第 '+row.stars+' 颗星':'活跃星 '+row.stars+'/30');
  }
  function flowerDates(row){
    const y=row?.year;
    if(!Number.isSafeInteger(y)||y<2013||!['may','summer'].includes(row.season))return false;
    const may=row.season==='may',start=Date.UTC(y,may?4:6,may?9:4)-28800000;
    return row.start===start&&row.end===start+(may?14:42)*86400000;
  }
  root.BoxGarageEntry={flowerDates,summerRaceLine,charmSrc,dressCar,init,openCars,close};
})(window);
