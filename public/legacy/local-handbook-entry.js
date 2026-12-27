/* Keep handbook routes available before the first real lesson or help request. */
(function(root){
  'use strict';
  let options={},pending=null;
  const exits=['box:scenechange','box:scenechanged','box:logout','pagehide'];
  const profile=()=>root.BoxAPI?.getProfile?.()||root.BoxGame?.profile||options.profile||{};
  function scope(p=profile()){
    const scene=root.BoxScenes?.current||p.scene,team=scene==='tang'||scene==='hmos';
    const host=team?root.BoxTeams:root.BoxSocial;
    return JSON.stringify([p.account,p.server,scene,host?.ownerForScene?.(scene)??p.visitOwner??'',team?host?.room?.teamId:null]);
  }
  function profileChanged(event){
    if(pending&&scope(event.detail?.profile||event.detail||profile())!==pending.place)close();
  }
  function close(){
    if(!pending)return;
    const {layer,focus}=pending;
    pending=null;layer.remove();
    exits.forEach(type=>root.removeEventListener(type,close));
    root.removeEventListener('box:profile',profileChanged);
    if(focus?.isConnected)focus.focus();
  }
  function start(method,arg){
    if(pending||!profile().account||root.BoxScenes?.loading)return false;
    if(method==='promptMap'&&profile().handbookMapCompleted)return false;
    options.stopMovement?.();
    const make=tag=>document.createElement(tag),layer=make('div'),card=make('section'),info=make('p');
    const job=pending={layer,place:scope(),focus:document.activeElement};
    layer.id='handbookLayer';layer.className='handbook-wait';
    const title=method==='showHelp'?'帮助中心':'玩转盒子世界';
    card.setAttribute('role','dialog');card.setAttribute('aria-label',title);card.setAttribute('aria-modal','true');
    info.setAttribute('role','status');
    layer.onpointerdown=layer.onmousedown=layer.onclick=e=>e.stopPropagation();
    layer.onkeydown=e=>{
      if(pending!==job)return;
      e.stopPropagation();
      if(e.key==='Escape'){e.preventDefault();close();}
      if(e.key==='Tab'){
        e.preventDefault();
        const buttons=card.querySelectorAll('button');
        (buttons[0]===document.activeElement?buttons[buttons.length-1]:buttons[0])?.focus();
      }
    };
    function button(text,action){
      const el=make('button');el.type='button';el.textContent=text;
      el.onclick=()=>{if(pending===job&&el.isConnected)action();};
      return el;
    }
    function current(){
      if(pending!==job)return false;
      if(!layer.isConnected||root.BoxScenes?.loading||job.place!==scope()){close();return false;}
      return true;
    }
    const cancel=button('取消',close);
    async function load(){
      if(!current())return;
      info.textContent='正在打开'+title+'…';card.replaceChildren(info,cancel);cancel.focus();
      try{
        await root.BoxSceneLoading.prepareHandbook();
      }catch{
        if(!current())return;
        if(!root.BoxSceneLoading?.prepareHandbook||!document.getElementById('handbookStylesAnchor')){
          info.textContent='手册已更新，请刷新页面后再试。';return;
        }
        info.textContent=title+'暂时未能载入。';
        const retry=button('重试',load);card.replaceChildren(info,retry,cancel);retry.focus();
        return;
      }
      if(!current())return;
      // A cancelled request may warm the cache, but cannot start a lesson or submit a read.
      close();
      const book=root.BoxHandbookCore.init({...options,profile:profile()});
      root.BoxHandbook=book;
      book[method](arg);
    }
    layer.append(card);(document.getElementById('mapContainer')||document.body).append(layer);
    exits.forEach(type=>root.addEventListener(type,close));
    root.addEventListener('box:profile',profileChanged);
    load();return true;
  }
  root.BoxHandbook={
    init(config){options={...options,...config};return this;},close,
    open:id=>start('open',id),showHelp:()=>start('showHelp'),promptMap:()=>start('promptMap'),
    get busy(){return !!pending;},get visible(){return !!pending;}
  };
})(window);
