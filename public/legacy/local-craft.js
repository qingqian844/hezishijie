(function(root){
  'use strict';
  const MATERIAL_ART=Object.freeze({'71000017':0,'71000011':1,'71000013':2,'71000015':3,'71000009':4});
  const PRESENTATION=Object.freeze({crafting:2450,complete:2050,received:1800});
  const EFFECT_ART=Object.freeze({crafting:'craft-forge-box-v2.png',complete:'craft-complete-box-v2.png'});
  let opts={},catalog=null,state=null,layer=null,panel=null,shown=false,busy=false,version=0,viewSerial=0,adopting=false,returnFocus=null,error='',category='caps',pageIndex=0,reward=null,artBatch=null;const tickets=new Map(),seenReceipts=new Set(),rewardTimers=new Set();
  let sourcing=null,returnRecipe='',furniture=null,quote=null,returnToBag=null,stopWatching=null,loadedRevision=-1;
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
  function walletService(){
    const wallet=root.BoxCrystals;
    return typeof wallet?.reserveOperation==='function'&&typeof wallet?.subscribe==='function'&&typeof wallet?.accept==='function'&&typeof wallet?.open==='function'?wallet:null;
  }
  function walletAmount(){
    const wallet=walletService()?.state,amount=wallet?.boxCrystals?.balance;
    return wallet?.canTrade&&Number.isSafeInteger(amount)&&amount>=0?amount:null;
  }
  function exchange(){
    if(busy||!shown)return;
    quote=null;clearReward();render();
    walletService()?.open({owner:panel,onClose:()=>{if(shown)render();}});
  }
  function exit(){
    const onReturn=returnToBag;
    close();
    onReturn?.();
  }
  function close(){
    shown=false;version++;furniture=null;artBatch=null;clearReward();returnToBag=null;quote=null;sourcing=null;returnRecipe='';loadedRevision=-1;
    stopWatching?.();stopWatching=null;
    if(panel)walletService()?.close?.({owner:panel});
    layer?.remove();layer=null;panel=null;busy=false;error='';state=null;pageIndex=0;
    if(returnFocus?.isConnected)returnFocus.focus?.();returnFocus=null;
  }
  function key(event){if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(sourcing)dismissSource();else if(quote){quote=null;render();}else if(!furniture?.cancel())exit();}else if(event.key==='Tab'){const controls=[...(panel.querySelector('.craft-confirm')||panel).querySelectorAll(furniture?'button:not(:disabled),select:not(:disabled)':'button:not(:disabled)')],first=controls[0],last=controls.at(-1);if(event.shiftKey&&(document.activeElement===panel||document.activeElement===first)){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===panel||document.activeElement===last)){event.preventDefault();first?.focus();}}}
  function switchBook(id){
    if(category===id||busy||quote||sourcing||!shown)return;
    version++;pageIndex=0;clearReward();error='';furniture=null;category=id;
    if(id==='furniture')return openFurniture();
    if(!state||loadedRevision!==profile().revision){state=null;render();refresh();}
    else render();
  }
  async function openFurniture(pieceId){
    if(!shown)return;
    const token=++version,place=scope(),host=panel;
    category='furniture';furniture=null;render();
    const live=()=>shown&&version===token&&category==='furniture'&&scope()===place&&panel===host;
    const waiting=make('div','craft-furniture-wait','正在打开家具配方…');
    host.append(waiting);
    const setLocked=value=>{
      if(!live())return;
      for(const tab of host.querySelectorAll('.craft-tab'))tab.disabled=value;
    };
    try{
      await root.BoxSceneLoading?.prepareFurniture?.();
      if(!live())return;
      if(!root.BoxCraftFurniture?.init)throw Error('家具配方暂时没有载入。');
      waiting.remove();
      furniture=root.BoxCraftFurniture.init({panel:host,make,button,live,close,tickets,pieceId,setLocked});
      await furniture.refresh();
    }catch(e){
      if(!live())return;
      setLocked(false);
      waiting.textContent=e.message||'家具配方载入失败。';
      waiting.append(button('craft-retry','重新载入家具配方',()=>{if(live())openFurniture(pieceId);},'重试'));
      if(!waiting.isConnected)host.append(waiting);
    }
  }
  async function open(options={}){
    if(shown)return;opts.closePanels?.();opts.stop?.();shown=true;returnRecipe=options?.recipeId||'';returnToBag=options?.returnToBag||null;error='';state=null;category='caps';pageIndex=0;clearReward();returnFocus=document.activeElement;layer=make('div','craft-layer');layer.id='craftLayer';panel=make('section','craft-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','公民打造');panel.tabIndex=-1;layer.append(panel);for(const event of ['click','pointerdown','wheel'])layer.addEventListener(event,e=>e.stopPropagation());layer.addEventListener('keydown',key);(opts.container||document.body).append(layer);preloadEffectArt();
    stopWatching=walletService()?.subscribe(()=>{
      if(!shown||adopting||busy)return;
      if(category==='caps')render();
      else{
        const balance=panel.querySelector('.craft-crystals'),amount=walletAmount();
        if(balance){balance.textContent=amount??'—';balance.setAttribute('aria-label',amount===null?'盒晶余额暂不可用':'当前盒晶：'+amount);}
      }
    },{immediate:false});
    if(options?.pieceId||options?.furniture){
      panel.focus();
      if(walletAmount()===null)walletService()?.refresh?.().catch(()=>{});
      return openFurniture(options.pieceId);
    }
    render();panel.focus();await refresh();
  }
  async function refresh(notice=''){
    if(!shown||busy)return;
    if(category==='furniture')return furniture?.refresh();
    clearReward();quote=null;const token=++version,account=identity(),requestScope=scope(),wallet=walletService(),walletScope=wallet?.capture();
    try{
    if(!catalog)catalog=await root.BoxAPI.request('/api/craft/catalog',{adoptProfile:false});
    if(!shown||token!==version||requestScope!==scope())return;
    let data;for(let attempt=0;attempt<2;attempt++){data=await root.BoxAPI.request('/api/craft',{adoptProfile:false});if(!shown||version!==token||account!==identity()||scope()!==requestScope)return;if(Number(data.profile?.revision)<Number(profile().revision)){if(attempt===0)continue;throw Error('打造资料已更新，请重新读取');}break;}
    if(data.craft?.owner?.account!==account||data.profile?.account!==account||responseScope(data.profile)!==requestScope||!Number.isSafeInteger(data.profile.revision)||data.profile.revision<0)throw Error('打造资料未能确认');adopting=true;
    try{
      if(wallet&&data.boxCrystals){
        if(!wallet.accept(data,walletScope))throw Error('盒晶余额已变化，请重新读取');
      }else root.BoxAPI.adopt(data.profile);
    }finally{adopting=false;}
    if(!shown||token!==version||requestScope!==scope())return;
    state=data.craft;loadedRevision=data.profile.revision;
    if(returnRecipe){
      const index=catalog.recipes.filter(recipe=>!state.recipes.find(item=>item.id===recipe.id)?.owned).findIndex(recipe=>recipe.id===returnRecipe);
      pageIndex=Math.floor(Math.max(0,index)/catalog.rules.pageSize);returnRecipe='';
    }
    if(sourcing&&state.recipes.find(row=>row.id===sourcing.recipe.id)?.owned)sourcing=null;
    for(const row of state.recipes)if(row.owned)tickets.delete(account+':buy:'+row.id);
    error=typeof notice==='string'?notice:'';render();
  }catch(e){if(shown&&version===token){error=e.message||'资料暂时没有载入，请重试';render();}}}
  async function craft(recipe){
    if(!shown||busy||quote||(reward&&reward.phase!=='received')||!state?.recipes.find(row=>row.id===recipe.id)?.canCraft)return;clearReward();const account=identity(),requestScope=scope(),key=account+':'+recipe.id,beforeState=state,coinsBefore=Number(profile().coins),revisionBefore=Number(profile().revision);
    let requestId=tickets.get(key);if(!requestId){requestId=root.crypto?.randomUUID?.();if(!requestId){error='请重新打开打造页面';render();return;}tickets.set(key,requestId);}
    busy=true;let reloadAfter=false;const token=++version;render();try{const data=await root.BoxAPI.request('/api/craft/make',{method:'POST',body:{recipeId:recipe.id,requestId},adoptProfile:false});if(!shown||token!==version||identity()!==account||scope()!==requestScope)return;
      if(data.craft?.owner?.account!==account||data.profile?.account!==account||responseScope(data.profile)!==requestScope||!Number.isSafeInteger(data.profile.revision)||data.profile.revision<0||data.requestId!==requestId||data.item?.id!==recipe.id||(data.item.quantity!==undefined&&data.item.quantity!==1)||typeof data.receiptId!=='string'||!data.receiptId)throw Error('打造回执还未确认，请重试核对');
      const stale=Number(data.profile.revision)<Number(profile().revision);if(stale)reloadAfter=true;else{adopting=true;try{root.BoxAPI.adopt(data.profile);}finally{adopting=false;}state=data.craft;loadedRevision=data.profile.revision;}tickets.delete(key);
      if(!stale&&data.replayed!==true&&data.item.quantity===1&&Number(data.profile.revision)>revisionBefore&&received(recipe,data.receiptId,beforeState,coinsBefore))error='';else{seenReceipts.add(account+':'+data.receiptId);error='打造结果已核对，'+recipe.name+'已收入背包';}
    }catch(e){if(shown&&token===version)error=e.message||'打造结果还未确认，请重试';}finally{if(shown&&token===version){busy=false;render();if(reloadAfter)await refresh();}}
  }
  function confirmPurchase(recipe){
    if(!shown||busy||category!=='caps'||walletAmount()===null||state?.recipes.find(row=>row.id===recipe.id)?.owned!==false)return;
    clearReward();error='';quote=recipe;render();
  }
  function renderQuote(recipe,view){
    const mask=make('div','craft-overlay'),card=make('div','craft-confirm');
    const amount=walletAmount(),price=recipe.crystalPrice,short=amount!==null&&amount<price;
    const valid=()=>shown&&!busy&&view===viewSerial&&quote===recipe;
    const cancel=button('craft-cancel','取消购买',()=>{if(valid()){quote=null;render();}},'取消');
    const submit=button('craft-submit',short?'去兑换':'确认购买',()=>{
      if(!valid())return;
      if(short)exchange();else buy(recipe);
    },short?'去兑换':'购买');
    submit.disabled=amount===null;
    card.setAttribute('role','alertdialog');card.setAttribute('aria-label','购买'+recipe.name);card.setAttribute('aria-modal','true');
    card.append(make('h3','','购买'),recipeImage(recipe),make('strong','',recipe.name+' × 1'),
      make('p','','花费 '+price+' 盒晶，不消耗盒币和材料。'),
      make('p','craft-bill',amount===null?'正在核对余额…':short?'当前 '+amount+' 盒晶，还差 '+(price-amount)+' 盒晶。':'当前 '+amount+' 盒晶，购买后剩余 '+(amount-price)+' 盒晶。'),
      make('p','craft-footnote','直接购买不计入「新的盒帽」打造任务。'));
    if(state.recipes.filter(row=>!row.owned).length===1)card.append(make('p','craft-footnote','这是最后一件未拥有的成品，如需打造请先保留。'));
    card.append(cancel,submit);mask.append(card);panel.append(mask);cancel.focus();
  }
  function purchaseConfirmed(data,body,account,room){
    const {receipt:r,profile:p,item,craft,boxCrystals:w}=data||{},safe=n=>Number.isSafeInteger(n)&&n>=0;
    return p?.account===account&&responseScope(p)===room&&safe(p.revision)&&craft?.owner?.account===account&&Array.isArray(craft.recipes)&&
      item?.id===body.recipeId&&item.source==='citizenCraft'&&item.price===body.price&&item.quantity===1&&
      r?.kind==='shopPurchase'&&typeof r.id==='string'&&r.id&&r.requestId===body.requestId&&r.currency==='crystals'&&
      r.itemId===body.recipeId&&r.crystalsSpent===body.price&&safe(r.balanceBefore)&&safe(r.balanceAfter)&&
      r.balanceBefore-r.balanceAfter===body.price&&safe(r.walletRevision)&&safe(w?.revision)&&
      (w.revision===r.walletRevision&&w.balance===r.balanceAfter||data.replayed===true&&w.revision>r.walletRevision)&&
      (data.replayed===true||craft.recipes.some(row=>row.id===body.recipeId&&row.owned)&&p.inventory?.caps?.some(row=>String(row[0])===body.recipeId));
  }
  async function buy(recipe){
    const wallet=walletService(),amount=walletAmount();
    if(!wallet||!shown||busy||quote!==recipe||amount===null||amount<recipe.crystalPrice)return;
    const account=identity(),room=scope(),walletScope=wallet.capture(),key=account+':buy:'+recipe.id;
    const token=++version,current=()=>shown&&version===token&&scope()===room;
    busy=true;quote=null;error='正在确认购买…';render();
    let release,reloadAfter=false;
    try{
      const prior=tickets.get(key);
      if(prior&&prior.price!==recipe.crystalPrice){
        tickets.delete(key);error='价格有变，请核对背包后再确认新价格。';return;
      }
      const body=prior||{recipeId:recipe.id,currency:'crystals',price:recipe.crystalPrice,requestId:wallet.uuid()};
      release=wallet.reserveOperation(body.requestId,walletScope);
      if(!release){error='盒晶账号已变化，请重新打开。';return;}
      tickets.set(key,body);
      const data=await root.BoxAPI.request('/api/craft/buy',{method:'POST',body:{...body},adoptProfile:false});
      if(!current())return;
      if(!purchaseConfirmed(data,body,account,room))throw Error('购买回执无法核对');
      if(data.profile.revision<profile().revision||!wallet.accept(data,walletScope)){reloadAfter=true;return;}
      if(!current())return;
      tickets.delete(key);state=data.craft;loadedRevision=data.profile.revision;
      error=data.replayed?'已核对原购买记录，没有重复扣费。':recipe.name+' × 1 已收入背包，花费 '+body.price+' 盒晶。';
    }catch(e){
      if(!current())return;
      if(e.status&&e.status<500){
        tickets.delete(key);error=e.message||'购买未完成。';
        if(e.code==='BOX_CRYSTAL_SHOP_PRICE_CHANGED')catalog=null;
        reloadAfter=['ALREADY_OWNED','BOX_CRYSTAL_SHOP_PRICE_CHANGED','BOX_CRYSTAL_INSUFFICIENT'].includes(e.code);
      }else error=(e.message||'网络中断')+'，请重新确认同一件商品。';
    }finally{
      release?.();
      if(current()){
        busy=false;
        if(reloadAfter){const notice=error==='正在确认购买…'?'购买资料已更新，请核对背包和余额。':error;await refresh(notice);}
        else render();
      }
    }
  }
  const mapSources={'1':'中央车站','5':'妞妞小庄','6':'吐哈拉沙漠','7':'干巴巴湿地'};
  const otherSources={pyramid:'吐哈拉沙漠 → 金字塔',square:'巴拉布城东 → 盒子广场',beach:'码头乘船 → 海滩',
    book:'巴拉布城东 → 盒子书屋',ballRoom:'戴鲨鱼帽去马里亚纳 → 歌舞城',peanutplanet:'戴太空头盔去梦乡 → 花生星球'};
  const here=()=>String(root.BoxScenes?.current||root.BoxGame?.currentScene||profile().scene||'');
  function visitSource({recipe,material},route){
    const account=identity(),server=profile().server,dest=route.scene;
    const arrived=()=>identity()===account&&profile().server===server&&here()===dest;
    let started=false;
    // Travel commits the map before the server acknowledges the new room.
    // Wait for both, then let the player decide whether to walk over and act.
    async function onReady(){
      if(started||shown||!arrived())return;
      started=true;
      const serial=version,live=()=>!shown&&version===serial&&arrived();
      const back=()=>{if(arrived())open({recipeId:recipe.id});};
      try{
        if(root.BoxOnline?.ensureSceneProfile)await root.BoxOnline.ensureSceneProfile({isCurrent:live});
        if(!live())return;
        if(profile().scene===dest&&root.BoxStationInteractions?.openMaterial?.(material.id,back,route.label))return;
      }catch{}
      if(live())root.swal?.({title:'采集提示',text:'暂时无法确认场景，请稍后再点「'+route.label+'」选择「'+route.actionLabel+'」。',button:'知道了'});
    }
    if(here()===dest){close();onReady();return;}
    if(!mapSources[dest]||root.BoxGame?.mapPermission?.(dest))return;
    if(root.BoxGame?.travelTo?.(dest,{onReady})===false)return;
    if(shown)close();
  }
  const sourceLabel=(recipe,material)=>recipe.name+'：查看'+material.name+'来源';
  function dismissSource(){
    const {material,recipe}=sourcing;sourcing=null;render();
    [...panel.querySelectorAll('button:not(:disabled)')].find(n=>n.getAttribute('aria-label')===sourceLabel(recipe,material))?.focus();
  }
  function renderSource(selection,view){
    const {material,recipe}=selection,mask=make('div','craft-overlay'),card=make('div','craft-confirm craft-source');
    const valid=()=>shown&&selection===sourcing&&viewSerial===view&&!busy;
    card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');card.setAttribute('aria-label',material.name+'来源');
    card.append(make('h3','','去哪里找？'),materialImage(material),make('strong','',material.name),
      make('p','',recipe.name+' · 持有 '+(state.materials[material.id]||0)+' / 需要 '+material.quantity),
      make('p','craft-footnote','到达后点击互动按钮，完成动作才能拿到材料。'));
    const routes=catalog.sources?.[material.id]||[];
    let warning='';
    for(const route of routes){
      const act=route.actionLabel==='挠痒痒'?'给'+route.label+route.actionLabel:route.actionLabel+route.label;
      const dest=route.scene,same=dest===here();
      if(!same&&!mapSources[dest]){
        if(otherSources[dest])card.append(make('p','craft-footnote',otherSources[dest]+' · '+act));
        continue;
      }
      const denied=!same&&root.BoxGame?.mapPermission?.(dest);
      if(denied)warning=denied;
      const go=button('craft-source-go',(same?'就在这里':'前往'+mapSources[dest])+'·'+act,()=>{
        if(valid()&&!go.disabled)visitSource(selection,route);
      });
      go.disabled=!!denied||(!same&&!root.BoxGame?.travelTo);card.append(go);
    }
    if(warning||!routes.length)card.append(make('p','craft-bill',warning||'暂未找到采集地点。'));
    const cancel=button('craft-cancel','返回配方',()=>{if(valid())dismissSource();});
    card.append(cancel);mask.append(card);panel.append(mask);cancel.focus();
  }
  function render(){
    if(!shown||!panel)return;const focus=document.activeElement?.getAttribute?.('aria-label');panel.replaceChildren();const token=version,view=++viewSerial,presenting=!!reward&&reward.phase!=='received',locked=busy||presenting||!!quote||!!sourcing,displayState=presenting?reward.beforeState:state,displayCoins=presenting?reward.coinsBefore:Number(profile().coins),current=fn=>()=>{if(shown&&token===version&&view===viewSerial&&!locked)fn();};
    const closeButton=button('craft-close','关闭公民打造',()=>{if(shown&&view===viewSerial&&!quote&&!sourcing)exit();},'');closeButton.disabled=!!quote||!!sourcing;panel.append(closeButton);
    const wallet=walletService(),amount=walletAmount();
    const balance=make('span','craft-crystals',amount??'—');
    balance.setAttribute('aria-label',amount===null?'盒晶余额暂不可用':'当前盒晶：'+amount);
    const recharge=button('craft-recharge','兑换盒晶',current(exchange));
    recharge.disabled=locked||!wallet;
    panel.append(make('span','craft-balance-label','当前盒晶'),balance,recharge);
    for(const [id,label] of [['caps','盒帽'],['furniture','家具']]){const tab=button('craft-tab craft-tab-'+id,label,current(()=>switchBook(id)));tab.setAttribute('aria-pressed',String(category===id));tab.disabled=locked;panel.append(tab);}
    if(category==='furniture'){
      recharge.disabled=true;recharge.textContent='免盒晶';recharge.setAttribute('aria-label','打造家具不扣盒晶');
      return;
    }
    const pageSize=catalog?.rules?.pageSize||4,available=catalog&&displayState?catalog.recipes.filter(recipe=>!displayState.recipes.find(item=>item.id===recipe.id)?.owned):[],pageCount=Math.max(1,Math.ceil(available.length/pageSize));pageIndex=Math.max(0,Math.min(pageIndex,pageCount-1));
    if(!catalog||!displayState){panel.append(make('p','craft-loading',error||'正在读取打造配方…'));if(error)panel.append(button('craft-retry','重新读取打造资料',refresh,'重新读取'));}
    else if(!available.length)panel.append(make('p','craft-loading','你已拥有这里的盒帽'));
    else for(const [index,recipe] of available.slice(pageIndex*pageSize,(pageIndex+1)*pageSize).entries()){
      const row=make('div','craft-row');row.dataset.recipeId=recipe.id;row.style.top=(90+index*103)+'px';const item=make('div','craft-item');item.append(recipeImage(recipe),make('b','',recipe.name));row.append(item);
      const materials=make('div','craft-materials');for(const material of recipe.materials){const slot=button('craft-material',sourceLabel(recipe,material),current(()=>{clearReward();sourcing={recipe,material};render();}),''),amount=Number(displayState.materials[material.id])||0,count=make('span','craft-material-count');slot.disabled=locked;slot.dataset.enough=String(amount>=material.quantity);count.append(make('span','craft-material-owned',amount),make('span','craft-material-required',' / '+material.quantity));slot.append(materialImage(material),make('b','',material.name),count);materials.append(slot);}row.append(materials);
      const cost=make('div','craft-cost');cost.dataset.enough=String(displayCoins>=recipe.coins);cost.append(image(7),make('b','','金币'),make('span','',recipe.coins));row.append(cost);
      const status=displayState.recipes.find(item=>item.id===recipe.id),makeButton=button('craft-make','打造'+recipe.name,current(()=>craft(recipe)),status?.owned?'已拥有':'打造');makeButton.disabled=locked||!status?.canCraft;row.append(makeButton);
      const premium=button('craft-premium','购买'+recipe.name+'需'+recipe.crystalPrice+'盒晶',current(()=>confirmPurchase(recipe)),'购买');
      premium.disabled=locked||!catalog.rules.crystalPurchasing||amount===null||status?.owned!==false;
      premium.title='花费 '+recipe.crystalPrice+' 盒晶直接购买，不消耗材料';
      row.append(make('span','craft-premium-price',recipe.crystalPrice),premium);panel.append(row);
    }
    const pages=make('div','craft-pages'),previous=button('craft-prev','上一页配方',current(()=>{pageIndex--;clearReward();render();}),''),next=button('craft-next','下一页配方',current(()=>{pageIndex++;clearReward();render();}),'');previous.disabled=locked||category!=='caps'||!displayState||pageIndex===0;next.disabled=locked||category!=='caps'||!displayState||pageIndex+1>=pageCount;pages.append(previous,make('span','',(pageIndex+1)+' / '+pageCount),next);panel.append(pages);
    if(available.length)panel.append(make('span','craft-source-tip','点击材料，查看采集地点'));
    if(sourcing){renderSource(sourcing,view);return;}
    if(quote){renderQuote(quote,view);return;}
    if(error&&catalog&&state){const message=make('p','craft-message',error);message.setAttribute('role','status');panel.append(message);}const focusControl=[...panel.querySelectorAll('button:not(:disabled)')].find(node=>node.getAttribute('aria-label')===focus);if(focusControl)focusControl.focus();else if(focus)panel.focus();
  }
  function init(options={}){opts={...opts,...options};if(!init.ready){init.ready=true;let account=identity(),room=scope();root.addEventListener('box:profile',()=>{const next=scope();if(identity()!==account){account=identity();room=next;tickets.clear();close();}else if(next!==room){room=next;close();}else if(shown&&!busy&&!adopting){
      if(category==='furniture'){furniture?.changed();return;}
      // The craft HTTP response and its websocket profile echo can arrive in either order.
      if(Number.isSafeInteger(profile().revision)&&profile().revision<=loadedRevision)return;
      refresh();
    }});root.addEventListener('box:logout',()=>{tickets.clear();close();});root.addEventListener('box:scenechanged',()=>{room=scope();close();});root.addEventListener('pagehide',close);document.addEventListener?.('visibilitychange',()=>{if(document.hidden)close();});}return root.BoxCraft;}
  root.BoxCraft={init,open,close,refresh,handleHotspot(id){if(id!=='craft'&&id!=='citizenCraft')return false;open();return true;},get visible(){return shown;}};
})(window);
