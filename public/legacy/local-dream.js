/* Recording-led dream vine. All persistent text, growth and care live on the
 * same-origin server. No browser balance or inventory writes. */
(function(root){
  'use strict';
  const HOME=new Set(['home','homeEarly']);
  let initialized=false,scene='',owner='',dream=null,catalog=null,catalogPromise=null;
  let layer=null,panel=null,garden=null,confirmLayer=null,returnFocus=null;
  let plantBurst=null,plantBurstTimer=0,presentationVersion=0;
  let draft='',pendingText='',busy=false,notice='',generation=0,readVersion=0,poll=0,toastTimer=0;
  const $=selector=>document.querySelector(selector);
  const make=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=String(text);return node;};
  const account=()=>String(root.BoxAPI?.getProfile?.()?.account||'');
  const stage=()=>$('#mapContainer');
  const targetOwner=()=>owner||root.BoxSocial?.ownerForScene?.(scene)||account();
  const isMine=()=>!!dream&&String(dream.owner.account)===account();
  const stop=e=>e.stopPropagation();
  function button(cls,label,fn){const b=make('button',cls,label);b.type='button';b.addEventListener('click',e=>{e.stopPropagation();if(!b.disabled)fn(e);});return b;}
  function setStatus(text,error=false){notice=String(text||'');const box=panel?.querySelector('.dream-status');if(box){box.textContent=notice;box.setAttribute('role',error?'alert':'status');}}
  function toast(text,error=false){
    let box=$('#dreamNotice');if(!box){box=make('div','dream-notice');box.id='dreamNotice';stage()?.append(box);}
    box.textContent=String(text||'');box.setAttribute('role',error?'alert':'status');clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.remove(),5000);
  }
  function lock(value){busy=value;if(layer){layer.setAttribute('aria-busy',String(value));for(const b of layer.querySelectorAll('button'))b.disabled=value;}paintGarden();}
  function closeConfirmation(){confirmLayer?.remove();confirmLayer=null;pendingText='';if(panel)panel.inert=false;panel?.querySelector('textarea')?.focus({preventScroll:true});}
  function clearPlantBurst(){clearTimeout(plantBurstTimer);plantBurstTimer=0;plantBurst?.remove();plantBurst=null;}
  function showPlantBurst(){
    clearPlantBurst();if(!initialized||!HOME.has(scene)||!stage()||!dream?.planted)return;
    plantBurst=make('div','dream-plant-burst');plantBurst.setAttribute('aria-hidden','true');
    for(let i=0;i<14;i++){
      const angle=i*Math.PI*2/14,particle=make('i','dream-plant-particle '+(i%3===0?'dream-plant-star':'dream-plant-orb'));
      particle.style.left=(58+Math.cos(angle)*51)+'px';particle.style.top=(58+Math.sin(angle)*45)+'px';particle.style.animationDelay=(i%4*55)+'ms';plantBurst.append(particle);
    }
    stage().append(plantBurst);plantBurstTimer=setTimeout(clearPlantBurst,2000);
  }
  function close(){presentationVersion++;clearPlantBurst();closeConfirmation();layer?.remove();layer=null;panel=null;notice='';if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});returnFocus=null;}
  function errorMessage(error){return error?.message||'梦想之藤暂时没有连接成功，请重试';}
  async function loadCatalog(){
    if(catalog)return catalog;
    if(!catalogPromise)catalogPromise=root.BoxAPI.request('/api/dream/catalog',{adoptProfile:false}).then(data=>{if(!data.source||!data.rules)throw Error('梦想目录未完整载入');catalog=data;return data;}).catch(error=>{catalogPromise=null;throw error;});
    return catalogPromise;
  }
  async function refresh(){
    if(!initialized||!root.BoxAPI?.request)return null;
    const seq=++readVersion,epoch=generation,host=targetOwner();
    const data=await root.BoxAPI.request('/api/dream'+(host?'?owner='+encodeURIComponent(host):''),{adoptProfile:false});
    if(seq!==readVersion||epoch!==generation||host!==targetOwner())return null;
    if(!data.dream||String(data.dream.owner?.account)!==host)throw Error('梦想资料没有完整载入，请重试');
    dream=data.dream;if(data.profile)root.BoxAPI.adopt?.(data.profile);
    paintGarden();if(panel&&!confirmLayer&&!busy&&dream.planted)renderPanel();return dream;
  }
  async function action(body,{dismiss=false}={}){
    if(busy)return false;const epoch=generation,host=targetOwner(),presentation=presentationVersion;readVersion++;lock(true);setStatus('正在保存……');
    try{
      const data=await root.BoxAPI.request('/api/dream/action',{method:'POST',body});
      readVersion++;
      if(epoch!==generation||host!==targetOwner())return true;
      if(data.dream)dream=data.dream;notice='';
      const celebrate=body.action==='plant'&&data.dream?.planted&&isMine()&&presentation===presentationVersion;
      if(dismiss)close();else if(panel)renderPanel();paintGarden();if(celebrate)showPlantBurst();toast(data.message||'梦想之藤已更新');return true;
    }catch(error){if(epoch===generation&&host===targetOwner()){setStatus(errorMessage(error),true);toast(errorMessage(error),true);}return false;}
    finally{busy=false;if(layer){layer.setAttribute('aria-busy','false');if(confirmLayer){for(const b of layer.querySelectorAll('button'))b.disabled=false;}else renderPanel();}paintGarden();}
  }
  function confirmDream(){
    const value=draft.normalize('NFC').trim(),count=Array.from(value).length,max=catalog?.rules.maxTextLength||50;
    if(!value||count>max){setStatus('请写下1至'+max+'个字的梦想',true);panel?.querySelector('textarea')?.focus();return;}
    if(confirmLayer||busy)return;pendingText=value;panel.inert=true;
    confirmLayer=make('div','dream-confirm-layer');const dialog=make('section','dream-confirm');dialog.setAttribute('role','alertdialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','确认梦想');
    dialog.append(make('p','dream-confirm-text',catalog.source.confirmation));
    const yes=button('dream-button dream-confirm-yes','确定',async()=>{const text=pendingText;const ok=await action({action:'plant',text,confirmed:true},{dismiss:true});if(!ok&&confirmLayer){closeConfirmation();}});
    const back=button('dream-confirm-close','×',()=>{if(!busy)closeConfirmation();});back.setAttribute('aria-label','返回修改梦想');dialog.append(yes,back);confirmLayer.append(dialog);layer.append(confirmLayer);yes.focus({preventScroll:true});
  }
  function renderPanel(){
    if(!panel)return;panel.replaceChildren();
    const heading=make('h2','dream-title',catalog?.source.title||'梦想之藤'),subtitle=make('p','dream-subtitle',catalog?.source.subtitle||'每个人都有一个梦想');
    const x=button('dream-close','×',()=>close());x.setAttribute('aria-label','关闭梦想之藤');panel.append(heading,subtitle,x);
    if(!dream){panel.append(make('p','dream-loading','正在打开梦想之藤……'));return;}
    if(!dream.planted&&isMine()){
      panel.append(make('p','dream-prompt',catalog?.source?.prompt||'小盒子，快点写下你的梦想，种下梦想的种子吧'));
      const label=make('label','dream-input-label','写下你的梦想'),input=make('textarea','dream-input');label.htmlFor='dreamText';input.id='dreamText';input.value=draft;input.setAttribute('aria-describedby','dreamRemaining');input.spellcheck=false;
      const counter=make('p','dream-counter');counter.id='dreamRemaining';
      const remaining=make('span','dream-counter-number');counter.append(make('span','','你还可以输入 '),remaining,make('span','',' 字'));
      function update(){draft=input.value;const length=Array.from(draft).length;remaining.textContent=Math.max(0,50-length);counter.classList.toggle('too-long',length>50);}
      input.addEventListener('input',update);update();
      const submit=button('dream-button dream-submit','写好了',confirmDream);panel.append(label,input,counter,submit);
    }else{
      panel.append(make('p','dream-prompt',dream.owner.name+'的梦想'));
      const value=make('div','dream-saved-text',dream.text||'这位小盒子还没有写下梦想。');panel.append(value);
      if(dream.planted){
        panel.append(make('p','dream-height','梦想之藤 '+dream.height+' 米'));
        const care=make('div','dream-care-actions');
        if(!isMine()){const water=button('dream-button','帮忙浇水',()=>action({action:'water',owner:dream.owner.account}));water.disabled=busy||!dream.viewer.canWater;care.append(water);}
        if(dream.bubble){const pop=button('dream-button','扎泡泡',()=>action({action:'pop',owner:dream.owner.account,bubbleId:dream.bubble.id}));pop.disabled=busy||!dream.viewer.canPop;care.append(pop);}
        panel.append(care);
      }
    }
    const status=make('p','dream-status',notice);status.setAttribute('role','status');panel.append(status);
    if(busy)for(const b of panel.querySelectorAll('button'))b.disabled=true;
  }
  async function open(requestedOwner){
    if(!initialized)init();if(requestedOwner!==undefined&&String(requestedOwner||'')!==owner)setOwner(requestedOwner);
    if(layer){panel?.focus({preventScroll:true});return true;}
    returnFocus=document.activeElement;draft='';notice='';const epoch=generation;
    layer=make('section','dream-layer');layer.id='dreamLayer';layer.addEventListener('pointerdown',stop);layer.addEventListener('click',stop);
    layer.addEventListener('keydown',e=>{
      e.stopPropagation();if(e.key==='Escape'){e.preventDefault();if(!busy){if(confirmLayer)closeConfirmation();else close();}return;}
      if(e.key==='Tab'){const scope=confirmLayer||panel,items=[...scope.querySelectorAll('button,textarea')].filter(el=>!el.disabled);if(!items.length){e.preventDefault();return;}const index=items.indexOf(document.activeElement);if(e.shiftKey&&index<=0){e.preventDefault();items.at(-1).focus();}else if(!e.shiftKey&&index===items.length-1){e.preventDefault();items[0].focus();}}
    });
    panel=make('section','dream-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','梦想之藤');panel.tabIndex=-1;layer.append(panel);stage()?.append(layer);renderPanel();panel.focus({preventScroll:true});
    try{
      await Promise.all([loadCatalog(),refresh()]);if(epoch!==generation||!layer)return false;
      renderPanel();panel.querySelector('textarea')?.focus({preventScroll:true});
      // The original mission accepts reopening an already-planted vine. Its
      // server-side inspect action verifies state and grants no direct reward.
      if(isMine()&&dream.planted)await action({action:'inspect'});return true;
    }catch(error){if(epoch===generation&&panel){setStatus(errorMessage(error),true);const retry=button('dream-button dream-retry','重试',()=>{close();open();});panel.append(retry);}return false;}
  }
  function paintGarden(){
    if(!initialized||!HOME.has(scene)||!stage()){garden?.remove();garden=null;return;}
    if(!garden){garden=make('div','dream-garden');garden.id='dreamGarden';garden.addEventListener('pointerdown',stop);garden.addEventListener('click',stop);stage().append(garden);}
    garden.replaceChildren();garden.dataset.stage=dream?.planted?(dream.stage?.id||'seed'):'empty';
    const plant=make('div','dream-vine');plant.setAttribute('aria-hidden','true');
    if(dream?.planted)plant.append(make('i','dream-stem'),make('i','dream-leaf leaf-a'),make('i','dream-leaf leaf-b'),make('i','dream-leaf leaf-c'));
    plant.append(make('i','dream-pot'));garden.append(plant);
    const sign=button('dream-garden-sign',dream?.planted?dream.height+'米':'梦想之藤',()=>open());sign.setAttribute('aria-label','打开梦想之藤');sign.append(make('span','dream-hotspot-tip','梦想之藤'));garden.append(sign);
    const water=button('dream-watering-can','',()=>{if(busy)return;if(dream?.viewer.canWater)action({action:'water',owner:dream.owner.account});else if(isMine())toast('到好友的小家，帮助灌溉梦想之藤吧！');else open();});
    water.setAttribute('aria-label','灌溉梦想之藤');water.append(make('i','can-body'),make('i','can-handle'),make('i','can-spout'),make('span','dream-hotspot-tip','灌溉梦想之藤'));water.disabled=busy;garden.append(water);
    if(dream?.bubble){const bubble=button('dream-bubble','',()=>{if(!busy)action({action:'pop',owner:dream.owner.account,bubbleId:dream.bubble.id});});bubble.setAttribute('aria-label','扎梦想泡泡');bubble.append(make('span','dream-hotspot-tip','扎梦想泡泡'));bubble.disabled=busy||!dream.viewer.canPop;garden.append(bubble);}
  }
  function setOwner(value){const next=value?String(value):'';if(next===owner)return;owner=next;generation++;readVersion++;dream=null;draft='';close();paintGarden();if(initialized&&HOME.has(scene))refresh().catch(error=>toast(errorMessage(error),true));}
  function sceneChanged(id){
    if(!initialized)return;scene=String(id);generation++;readVersion++;close();dream=null;clearTimeout(toastTimer);$('#dreamNotice')?.remove();
    owner=root.BoxSocial?.ownerForScene?.(scene)||'';paintGarden();
    if(HOME.has(scene))refresh().catch(error=>{if(HOME.has(scene))toast(errorMessage(error),true);});
  }
  function handleHotspot(id){if(['dreamSeed','dreamVine','dreamGarden'].includes(id)){open();return true;}if(id==='dreamWater'){if(dream?.viewer.canWater)action({action:'water',owner:dream.owner.account});else open();return true;}return false;}
  function onScene(e){sceneChanged(e.detail?.id||root.BoxScenes?.current||'');}
  function init(){
    if(initialized)return root.BoxDream;initialized=true;root.addEventListener('box:scenechanged',onScene);root.addEventListener('pagehide',destroy);
    poll=setInterval(()=>{if(HOME.has(scene)&&!busy&&!document.hidden)refresh().catch(()=>{});},15000);
    sceneChanged(root.BoxScenes?.current||root.BoxGame?.currentScene||root.BoxAPI?.getProfile?.()?.scene||'');return root.BoxDream;
  }
  function destroy(){initialized=false;generation++;readVersion++;clearInterval(poll);clearTimeout(toastTimer);poll=0;close();garden?.remove();garden=null;$('#dreamNotice')?.remove();root.removeEventListener('box:scenechanged',onScene);root.removeEventListener('pagehide',destroy);}
  root.BoxDream={init,open,close,refresh,setOwner,sceneChanged,handleHotspot,destroy,get visible(){return !!layer;},get state(){return dream;}};
})(window);
