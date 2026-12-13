(function(root){
  'use strict';
  const MATERIAL_ART=Object.freeze({'71000017':0,'71000011':1,'71000013':2,'71000015':3,'71000009':4});
  const PRESENTATION=Object.freeze({crafting:2450,complete:2050,received:1800});
  const EFFECT_ART=Object.freeze({crafting:'craft-forge-box-v2.png',complete:'craft-complete-box-v2.png'});
  let opts={},catalog=null,state=null,layer=null,panel=null,shown=false,busy=false,version=0,viewSerial=0,adopting=false,returnFocus=null,error='',category='caps',pageIndex=0,reward=null,artBatch=null;const tickets=new Map(),seenReceipts=new Set(),rewardTimers=new Set();
  const make=(tag,cls,text)=>{const node=document.createElement(tag);node.className=cls||'';if(text!==undefined)node.textContent=String(text);return node;};
  const button=(cls,label,fn,text=label)=>{const node=make('button',cls,text);node.type='button';node.setAttribute('aria-label',label);node.addEventListener('click',fn);return node;};
  const profile=()=>root.BoxAPI?.getProfile?.()||{},identity=()=>String(profile().account||'');
  const scope=()=>identity()+'|'+String(profile().server??'')+'|'+String(root.BoxScenes?.current||root.BoxGame?.currentScene||profile().scene||'');
  const responseScope=value=>String(value?.account||'')+'|'+String(value?.server??'')+'|'+String(value?.scene||'');
  const clock=()=>root.performance?.now?.()??Date.now();
  function image(index){const node=make('span','craft-icon');node.setAttribute('aria-hidden','true');node.style.backgroundPosition=(index%4*100/3)+'% '+(Math.floor(index/4)*100)+'%';return node;}
  function materialImage(material){const index=MATERIAL_ART[String(material.id)];if(!Number.isInteger(index))return image(material.artIndex);const node=make('span','craft-icon craft-material-image');node.setAttribute('aria-hidden','true');node.dataset.materialId=String(material.id);node.style.backgroundPosition=(index%3*50)+'% '+(Math.floor(index/3)*100)+'%';return node;}
  function recipeImage(recipe){const icon=recipe.icon||(String(recipe.id)==='10278'?'/legacy/life/episode2/craft-icon-10278-v1.png':null);if(!icon)return image(recipe.artIndex);const node=make('img','craft-icon craft-cap-image');node.src=icon;node.alt='';node.draggable=false;return node;}
  function clearReward(){for(const timer of rewardTimers)root.clearTimeout?.(timer);rewardTimers.clear();reward?.node?.remove();reward=null;}
  function currentReward(animation){return !!animation&&reward===animation&&shown&&animation.token===version&&animation.account===identity()&&animation.scope===scope()&&Number(profile().revision)===animation.revision&&category==='caps'&&layer===animation.layer&&layer?.isConnected;}
  function mountEffectArt(animation){
    if(!currentReward(animation))return;const phase=animation.phase,batch=artBatch,record=batch?.records[phase],effect=animation.node,host=animation.artHost;if(!record||!effect?.isConnected||effect.parentNode!==layer||!host?.isConnected)return;
    effect.dataset.art=record.status;if(record.status!=='ready'||animation.artNode)return;
    const node=make('img',phase==='crafting'?'craft-forge-box':'craft-complete-box');node.alt='';node.draggable=false;node.hidden=true;node.setAttribute('aria-hidden','true');if(phase==='crafting')node.style.animationDelay=-Math.max(0,clock()-animation.startedAt)+'ms';animation.artNode=node;
    const current=()=>currentReward(animation)&&artBatch===batch&&batch.scope===scope()&&animation.phase===phase&&animation.node===effect&&effect.parentNode===layer&&effect.isConnected&&animation.artHost===host&&node.parentNode===host&&node.isConnected&&animation.artNode===node;
    const failed=()=>{if(!current())return;record.status='failed';effect.dataset.art='failed';node.remove();animation.artNode=null;if(animation.fallback)animation.fallback.hidden=false;};
    node.onload=()=>{if(!current())return;if(!node.naturalWidth){failed();return;}if(phase==='crafting')node.style.animationDelay=-Math.max(0,clock()-animation.startedAt)+'ms';node.hidden=false;effect.dataset.art='ready';if(animation.fallback)animation.fallback.hidden=true;};node.onerror=failed;
    host.append(node);node.src='/legacy/life/episode2/'+EFFECT_ART[phase];if(node.complete){if(node.naturalWidth)node.onload();else failed();}
  }
  function preloadEffectArt(){
    const batch={scope:scope(),layer,records:{}};artBatch=batch;
    for(const [phase,file] of Object.entries(EFFECT_ART)){
      const image=typeof root.Image==='function'?new root.Image():make('img'),record={status:'loading',image};batch.records[phase]=record;
      const finish=status=>{if(artBatch!==batch||!shown||scope()!==batch.scope||layer!==batch.layer||!layer?.isConnected||record.status!=='loading')return;record.status=status;mountEffectArt(reward);};
      image.onload=()=>finish(image.naturalWidth?'ready':'failed');image.onerror=()=>finish('failed');image.src='/legacy/life/episode2/'+file;if(image.complete)finish(image.naturalWidth?'ready':'failed');
    }
  }
  function renderEffect(){
    if(!currentReward(reward))return;reward.node?.remove();const effect=make('div','craft-presentation craft-presentation-'+reward.phase);effect.dataset.phase=reward.phase;effect.setAttribute('role','status');effect.setAttribute('aria-label',reward.recipe.name+(reward.phase==='received'?'获得1件':reward.phase==='crafting'?'正在打造':'打造成功'));reward.node=effect;reward.artNode=null;reward.artHost=null;reward.fallback=null;
    if(reward.phase==='crafting'){const progress=make('div','craft-progress');progress.setAttribute('aria-hidden','true');progress.append(make('span','craft-progress-fill'));reward.fallback=make('b','craft-art-fallback','正在打造…');effect.append(progress,reward.fallback);reward.artHost=effect;}
    else if(reward.phase==='complete'){
      const actor=make('div','craft-complete-actor');actor.append(make('b','craft-complete-title','打造完成'));effect.append(actor);reward.artHost=actor;
      // Fixed paper paths reconstruct the observed burst; no random reward or simulation state.
      const colors=['#f6c91c','#eb7cca','#538edc','#94b92b','#a66bd5','#f28621'];
      for(let i=0;i<24;i++){const paper=make('i','craft-paper');paper.setAttribute('aria-hidden','true');paper.style.setProperty('--paper-x',((i*137%700)-350)+'px');paper.style.setProperty('--paper-y',((i*73%350)-200)+'px');paper.style.setProperty('--paper-turn',((i*109%600)-300)+'deg');paper.style.setProperty('--paper-delay',(i%4*28)+'ms');paper.style.backgroundColor=colors[i%colors.length];effect.append(paper);}
    }else{effect.setAttribute('aria-live','polite');effect.setAttribute('aria-atomic','true');effect.setAttribute('aria-label',reward.recipe.name+'打造成功，获得1件，已收入背包');const award=make('div','craft-received');award.setAttribute('aria-label',reward.recipe.name+'获得1件');award.append(recipeImage(reward.recipe),make('b','craft-received-count','+1'));effect.append(make('span','craft-live-status','打造成功，'+reward.recipe.name+'已收入背包'),award);}
    layer.append(effect);mountEffectArt(reward);
  }
  function received(recipe,receiptId,beforeState,coinsBefore){
    const receipt=identity()+':'+receiptId;if(seenReceipts.has(receipt))return false;seenReceipts.add(receipt);clearReward();
    const animation={recipe,receiptId,beforeState,coinsBefore,token:version,account:identity(),scope:scope(),layer,revision:Number(profile().revision),startedAt:clock(),phase:'crafting',node:null};reward=animation;renderEffect();
    const schedule=(delay,phase)=>{let timer;timer=root.setTimeout?.(()=>{rewardTimers.delete(timer);if(reward!==animation)return;if(!currentReward(animation)){clearReward();return;}if(phase){animation.phase=phase;renderEffect();}else clearReward();render();},delay);if(timer!==undefined)rewardTimers.add(timer);};
    schedule(PRESENTATION.crafting,'complete');schedule(PRESENTATION.crafting+PRESENTATION.complete,'received');schedule(PRESENTATION.crafting+PRESENTATION.complete+PRESENTATION.received,null);return true;
  }
  function close(){shown=false;version++;artBatch=null;clearReward();layer?.remove();layer=null;panel=null;busy=false;error='';state=null;pageIndex=0;if(returnFocus?.isConnected)returnFocus.focus?.();returnFocus=null;}
  function key(event){if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}else if(event.key==='Tab'){const controls=[...panel.querySelectorAll('button:not(:disabled)')],first=controls[0],last=controls.at(-1);if(event.shiftKey&&(document.activeElement===panel||document.activeElement===first)){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===panel||document.activeElement===last)){event.preventDefault();first?.focus();}}}
  async function open(){
    if(shown)return;opts.closePanels?.();opts.stop?.();shown=true;error='';state=null;category='caps';pageIndex=0;clearReward();returnFocus=document.activeElement;layer=make('div','craft-layer');layer.id='craftLayer';panel=make('section','craft-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','公民打造');panel.tabIndex=-1;layer.append(panel);for(const event of ['click','pointerdown','wheel'])layer.addEventListener(event,e=>e.stopPropagation());layer.addEventListener('keydown',key);(opts.container||document.body).append(layer);preloadEffectArt();render();panel.focus();await refresh();
  }
  async function refresh(){clearReward();busy=false;const token=++version,account=identity(),requestScope=scope();try{
    if(!catalog)catalog=await root.BoxAPI.request('/api/craft/catalog',{adoptProfile:false});
    let data;for(let attempt=0;attempt<2;attempt++){data=await root.BoxAPI.request('/api/craft',{adoptProfile:false});if(!shown||version!==token||account!==identity()||scope()!==requestScope)return;if(Number(data.profile?.revision)<Number(profile().revision)){if(attempt===0)continue;throw Error('打造资料已更新，请重新读取');}break;}
    if(data.craft?.owner?.account!==account||data.profile?.account!==account||responseScope(data.profile)!==requestScope||!Number.isSafeInteger(data.profile.revision)||data.profile.revision<0)throw Error('打造资料未能确认');adopting=true;try{root.BoxAPI.adopt(data.profile);}finally{adopting=false;}state=data.craft;error='';render();
  }catch(e){if(shown&&version===token){error=e.message||'资料暂时没有载入，请重试';render();}}}
  async function craft(recipe){
    if(!shown||busy||(reward&&reward.phase!=='received')||!state?.recipes.find(row=>row.id===recipe.id)?.canCraft)return;clearReward();const account=identity(),requestScope=scope(),key=account+':'+recipe.id,beforeState=state,coinsBefore=Number(profile().coins),revisionBefore=Number(profile().revision);
    let requestId=tickets.get(key);if(!requestId){requestId=root.crypto?.randomUUID?.();if(!requestId){error='请重新打开打造页面';render();return;}tickets.set(key,requestId);}
    busy=true;let reloadAfter=false;const token=++version;render();try{const data=await root.BoxAPI.request('/api/craft/make',{method:'POST',body:{recipeId:recipe.id,requestId},adoptProfile:false});if(!shown||token!==version||identity()!==account||scope()!==requestScope)return;
      if(data.craft?.owner?.account!==account||data.profile?.account!==account||responseScope(data.profile)!==requestScope||!Number.isSafeInteger(data.profile.revision)||data.profile.revision<0||data.requestId!==requestId||data.item?.id!==recipe.id||(data.item.quantity!==undefined&&data.item.quantity!==1)||typeof data.receiptId!=='string'||!data.receiptId)throw Error('打造回执还未确认，请重试核对');
      const stale=Number(data.profile.revision)<Number(profile().revision);if(stale)reloadAfter=true;else{adopting=true;try{root.BoxAPI.adopt(data.profile);}finally{adopting=false;}state=data.craft;}tickets.delete(key);
      if(!stale&&data.replayed!==true&&data.item.quantity===1&&Number(data.profile.revision)>revisionBefore&&received(recipe,data.receiptId,beforeState,coinsBefore))error='';else{seenReceipts.add(account+':'+data.receiptId);error='打造结果已核对，'+recipe.name+'已收入背包';}
    }catch(e){if(shown&&token===version)error=e.message||'打造结果还未确认，请重试';}finally{if(shown&&token===version){busy=false;render();if(reloadAfter)await refresh();}}
  }
  function render(){
    if(!shown||!panel)return;const focus=document.activeElement?.getAttribute?.('aria-label');panel.replaceChildren();const token=version,view=++viewSerial,presenting=!!reward&&reward.phase!=='received',locked=busy||presenting,displayState=presenting?reward.beforeState:state,displayCoins=presenting?reward.coinsBefore:Number(profile().coins),current=fn=>()=>{if(shown&&token===version&&view===viewSerial&&!locked)fn();};
    const closeButton=button('craft-close','关闭公民打造',()=>{if(shown&&view===viewSerial)close();},'');panel.append(closeButton);
    panel.append(make('span','craft-crystals','--'));const recharge=button('craft-recharge','兑换盒晶',()=>{},'兑换盒晶');recharge.disabled=true;recharge.title='暂未开放盒晶兑换';panel.append(recharge);
    for(const [id,label] of [['caps','盒帽'],['furniture','家具']]){const tab=button('craft-tab craft-tab-'+id,label,current(()=>{category=id;pageIndex=0;clearReward();error='';render();}));tab.setAttribute('aria-pressed',String(category===id));tab.disabled=locked;panel.append(tab);}
    const pageSize=catalog?.rules?.pageSize||4,available=catalog&&displayState?catalog.recipes.filter(recipe=>!displayState.recipes.find(item=>item.id===recipe.id)?.owned):[],pageCount=Math.max(1,Math.ceil(available.length/pageSize));pageIndex=Math.max(0,Math.min(pageIndex,pageCount-1));
    if(!catalog||!displayState){panel.append(make('p','craft-loading',error||'正在读取打造配方…'));if(error)panel.append(button('craft-retry','重新读取打造资料',refresh,'重新读取'));}
    else if(category==='furniture')panel.append(make('p','craft-loading','家具配方暂未上架'));
    else if(!available.length)panel.append(make('p','craft-loading','你已拥有这里的盒帽'));
    else for(const [index,recipe] of available.slice(pageIndex*pageSize,(pageIndex+1)*pageSize).entries()){
      const row=make('div','craft-row');row.dataset.recipeId=recipe.id;row.style.top=(90+index*103)+'px';const item=make('div','craft-item');item.append(recipeImage(recipe),make('b','',recipe.name));row.append(item);
      const materials=make('div','craft-materials');for(const material of recipe.materials){const slot=make('div','craft-material'),amount=Number(displayState.materials[material.id])||0,count=make('div','craft-material-count');slot.dataset.enough=String(amount>=material.quantity);count.append(make('span','craft-material-owned',amount),make('span','craft-material-required',' / '+material.quantity));slot.append(materialImage(material),make('b','',material.name),count);materials.append(slot);}row.append(materials);
      const cost=make('div','craft-cost');cost.dataset.enough=String(displayCoins>=recipe.coins);cost.append(image(7),make('b','','金币'),make('span','',recipe.coins));row.append(cost);
      const status=displayState.recipes.find(item=>item.id===recipe.id),makeButton=button('craft-make','打造'+recipe.name,current(()=>craft(recipe)),status?.owned?'已拥有':'打造');makeButton.disabled=locked||!status?.canCraft;row.append(makeButton);
      const premium=button('craft-premium','购买'+recipe.name+'需'+recipe.crystalPrice+'盒晶',()=>{},'购买');premium.disabled=true;premium.title='暂未开放盒晶购买';row.append(make('span','craft-premium-price',recipe.crystalPrice),premium);panel.append(row);
    }
    const pages=make('div','craft-pages'),previous=button('craft-prev','上一页配方',current(()=>{pageIndex--;clearReward();render();}),''),next=button('craft-next','下一页配方',current(()=>{pageIndex++;clearReward();render();}),'');previous.disabled=locked||category!=='caps'||!displayState||pageIndex===0;next.disabled=locked||category!=='caps'||!displayState||pageIndex+1>=pageCount;pages.append(previous,make('span','',(pageIndex+1)+' / '+(catalog?.rules?.sourcePages||4)),next);panel.append(pages);
    if(error&&catalog&&state){const message=make('p','craft-message',error);message.setAttribute('role','status');panel.append(message);}const focusControl=[...panel.querySelectorAll('button:not(:disabled)')].find(node=>node.getAttribute('aria-label')===focus);if(focusControl)focusControl.focus();else if(focus)panel.focus();
  }
  function init(options={}){opts={...opts,...options};if(!init.ready){init.ready=true;let account=identity(),room=scope();root.addEventListener('box:profile',()=>{const next=scope();if(identity()!==account){account=identity();room=next;tickets.clear();close();}else if(next!==room){room=next;close();}else if(shown&&!busy&&!adopting){
      // The craft HTTP response and its websocket profile echo can arrive in either order.
      if(reward&&Number.isSafeInteger(profile().revision)&&Number(profile().revision)<=reward.revision)return;refresh();
    }});root.addEventListener('box:logout',()=>{tickets.clear();close();});root.addEventListener('box:scenechanged',()=>{room=scope();close();});root.addEventListener('pagehide',close);document.addEventListener?.('visibilitychange',()=>{if(document.hidden)close();});}return root.BoxCraft;}
  root.BoxCraft={init,open,close,refresh,handleHotspot(id){if(id!=='craft'&&id!=='citizenCraft')return false;open();return true;},get visible(){return shown;}};
})(window);
