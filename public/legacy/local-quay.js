/* NW standalone 120-second fallback. Online play follows the station's Dada fleet.
 * Scene/profile persistence continues through BoxScenes and the online room. */
(() => {
  'use strict';
  const duration=120000;
  let voyage=null,timer=0,hidden=false,recovery=null;
  const profile=()=>window.BoxAPI?.getProfile?.()||window.BoxGame?.profile;
  const now=()=>performance.now();
  function context(){const p=profile();return {account:String(p?.account||''),server:Number(p?.server),scene:String(window.BoxScenes?.current||'')};}
  function sameIdentity(a,b){return !!a&&!!b&&a.account===b.account&&a.server===b.server;}
  function clearRecovery(){recovery?.remove();recovery=null;}
  function cancel(){clearTimeout(timer);timer=0;voyage=null;clearRecovery();}
  function current(owner){const value=context();return !hidden&&voyage===owner&&value.scene==='dada'&&value.account&&sameIdentity(owner,value);}
  function recover(owner){
    if(!current(owner))return;
    const container=document.getElementById('mapContainer');
    if(!container||recovery)return;
    const button=document.createElement('button');button.id='quayArrivalRetry';button.type='button';
    button.className='scene-decoration';button.textContent='重新靠岸';
    Object.assign(button.style,{position:'absolute',left:'75%',top:'450px',transform:'translateX(-50%)',zIndex:'200',minWidth:'160px',minHeight:'48px',padding:'10px 20px',background:'#fff0af',color:'#33210b',border:'2px solid #684716',borderRadius:'8px',font:'700 18px/24px "Microsoft YaHei",sans-serif',boxShadow:'0 2px 0 #684716',opacity:'1',cursor:'pointer'});
    button.onclick=event=>{event?.preventDefault?.();event?.stopPropagation?.();arrive(owner);};
    container.appendChild(button);recovery=button;
  }
  function arrive(owner,target=owner?.destination||'beach'){
    if(!current(owner)||owner.arriving)return false;
    clearTimeout(timer);timer=0;clearRecovery();owner.arriving=true;owner.destination=target;
    // load() only acknowledges that preparation started. Keep the expired
    // voyage until the real scene commit, including image retry/cancellation.
    let pending;
    try{pending=window.BoxScenes?.navigate?window.BoxScenes.navigate(target,{beforeCommit:()=>current(owner)}):window.BoxScenes?.load(target);}
    catch{pending=false;}
    const settled=()=>{
      if(voyage!==owner)return;
      owner.arriving=false;
      if(current(owner))recover(owner);
    };
    Promise.resolve(pending).then(settled,settled);
    return true;
  }
  function tick(owner){
    if(!current(owner)){if(voyage===owner)cancel();return;}
    const remaining=Math.max(0,owner.arrivesAt-now());
    const label=document.getElementById('dadaMin');
    if(label)label.textContent=String(Math.ceil(remaining/60000));
    if(!remaining){arrive(owner);return;}
    timer=setTimeout(()=>tick(owner),Math.min(1000,remaining));
  }
  function sceneChanged(){
    cancel();const value=context();
    if(hidden||value.scene!=='dada'||!value.account||!Number.isInteger(value.server))return;
    voyage={...value,arrivesAt:now()+duration};
    if(!window.BoxVoyage)tick(voyage);
  }
  function board(){
    const value=context();
    if(hidden||value.scene!=='matou'||!value.account||window.BoxTravel?.active)return false;
    if(window.BoxVoyage&&!window.BoxVoyage.canBoard())return false;
    const p=profile(),hat=String(p?.outfit?.hat||p?.hat||'default');
    if(!['swim','10040'].includes(hat)){
      if(window.BoxVoyage){window.BoxVoyage.rent('swim');return false;}
      window.swal?.({title:'系统提示',text:'戴上救生圈才能乘坐哒哒号哦，请先领取救生圈！',button:'确定'});
      return false;
    }
    window.BoxGame?.closePanels?.();window.BoxGame?.stop?.();
    return window.BoxScenes?.load('dada')===true;
  }
  window.addEventListener('box:scenechanged',sceneChanged);
  window.addEventListener('box:profile',()=>{if(voyage&&!sameIdentity(voyage,context()))cancel();});
  window.addEventListener('box:logout',cancel);
  window.addEventListener('pagehide',()=>{hidden=true;cancel();});
  window.addEventListener('pageshow',event=>{if(event.persisted){hidden=false;sceneChanged();}});
  window.BoxQuay={board,land(destination){
    if(!voyage||recovery||!['beach','matou'].includes(destination))return false;
    return arrive(voyage,destination);
  },get active(){return !!voyage;},get remainingMs(){return voyage?(window.BoxVoyage?.remainingMs??Math.max(0,voyage.arrivesAt-now())):0;}};
})();
