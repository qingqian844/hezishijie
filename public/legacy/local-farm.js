/* The historical recording supplies the farm layout and interaction order.
 * Planting, resources, maturity, harvests and wallet changes come from SQLite
 * through BoxAPI. The timer is a display of server time, never a local reward. */
(function(root){
  'use strict';
  const {ART,CROP_COLUMNS,SOURCE_CROPS,cropKey,jarArt,seedPicture,cropPicture,backpackPicture}=root.BoxFarmArt;
  // Ground positions follow the twenty diamonds on farm-video-v3. Plot IDs
  // remain stable for inventory and sowing even when bought out of order.
  const BEDS=Object.freeze([
    [311,175],[237,211],[409,210],[334,246],[509,245],[431,281],
    [349,316],[253,282],[158,247],[528,317],[443,351],[364,393],
    [609,280],[708,316],[624,352],[537,388],[80,285],[174,320],[268,357],[458,429]
  ]);
  const bedPosition=plot=>BEDS[plot?.bed??plot?.id];
  let expansion=null;
  let layer=null,modal=null,tip=null,header=null,drawer=null,field=null;
  let farm=null,crops=[],seeds=[],recipes=[],rules={},waterRules={},sunRules={},taskCatalog=[],profile={},viewerResources={},catalogTask=null,active=false,busy=false,farmReadOnly=false;
  let drawerTab='seeds',selectedCrop='',selectedPlot=null,quantity=1,ownerAccount='';
  let shelves=[],moreSeeds=[],otherShelves=false;
  let marketTab='seeds',marketPage=0,marketPlot=null,marketBackdrop=null,purchaseContext=null,purchaseQuantity=1,removeContext=null,saleContext=null;
  let marketWallet=null,marketWalletEpoch=0;
  let cropPage=0,selectedRecipe='',advancedMode='',friendChoices=[],friendsTask=null,selectedFriend='',featureSignature='';
  let clockAt=0,clockTick=0,requestRevision=0,refreshTask=null,displayTimer=null,pollTimer=null;
  let toastTimer=null,returnFocus=null,initialized=false;
  let headerSignature='',plotSignature='',drawerSignature='',drawerVersion=0;
  let progressMode='',selectedTaskId='',waterQuantity=1,sunSignature='',sunWalk=null,sunWalkTimer=null,sunWalkVersion=0;
  let challengeBoard=false,taskBadges=[],activeSunId='';
  const noticedTasks=new Set();
  let seedCarry=null,seedCarryIcon=null,seedPointer=null;
  const spentSeeds=new Set();
  let sowPending=null;
  const waterTickets=new Map(),boostTickets=new Map(),saleTickets=new Map(),breedTickets=new Map();
  const itemTickets=new Map(),soldSlots=new Set();let itemDialog=null;
  const BREED_STORAGE='box-farm-breed-intents-v1';
  const number=value=>Number.isFinite(Number(value))?Number(value):0;
  const make=(tag,className,text)=>{const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=String(text);return el;};
  function button(className,label,fn){const el=make('button',className);el.type='button';el.setAttribute('aria-label',label);el.addEventListener('click',fn);return el;}
  const supplies=root.createFarmSupplies?.({
    get active(){return active;},get busy(){return busy;},get farm(){return farm;},get layer(){return layer;},
    get drawer(){return drawer;},get tab(){return drawerTab;},get modal(){return modal;},get point(){return seedPointer;},
    get coins(){return (root.BoxAPI?.getProfile?.()||profile).coins;},
    make,button,message,accept,closeModal,showDrawer,showWater,showStudy,tools:renderTools,
    owner:viewOwner,actor:actorAccount,server:seedServer,uuid:waterRequestId,allowed:saleSceneAllowed,
    panel(label,back){closeDrawer();closeModal();return modalPanel(label,back);},
    crop:knownCrop,move:moveSeedPointer,time:sourceTime,float:floatPlot,
    valid:contextValid,same:responseMatches,
    stop(){
      cancelSeedCarry();cancelSunWalk();root.BoxGame?.stop?.();hideTip();
      selectedTool='';layer.dataset.tool='';
    },
    begin(){busy=true;const rev=++requestRevision;render();return rev;},
    end(reconcile){busy=false;render();if(reconcile)refresh();},
    afterVisit(actor){
      if(active&&actor===actorAccount()&&busy&&!farm){busy=false;render();refresh();}
    },
    draw(){drawerSignature='';renderDrawer();},
    market(tab){if(showMarket()){marketTab=tab;renderMarket();}},
    checkout(name,back){
      const background=takeMarketBackdrop();
      closeDrawer();closeModal();
      const panel=modalPanel(name,back);modal.dataset.mode='supply';
      if(background){marketBackdrop=background;document.body.append(background);}
      return panel;
    }
  });

  const garden=root.createFarmTalent?.({
    make,button,act,own:ownFarm,refresh,open:showTalentGarden,uuid:waterRequestId,message,
    get actor(){return actorAccount();},get server(){return Number(seedServer());},
    get busy(){return busy;},get farm(){return farm;},paint:()=>renderAdvanced(true),bag:id=>showDrawer('seeds',null,id),
    art:row=>cropPicture(row,2,'talent-plant'),
    current:panel=>active&&!!farm&&!!modal&&modal===panel.parentNode&&viewOwner()===String(farm.owner.account),
    area:()=>layer?.querySelector('.farm-features')
  });
  const yam=root.createFarmYam?.({
    make,button,act,open:showYam,time:sourceTime,here:inFriendField,uuid:waterRequestId,refresh,message,
    get actor(){return actorAccount();},get owner(){return viewOwner();},get server(){return profile.server;},
    get busy(){return busy;},get visit(){return viewerResources.yam;},paint:()=>renderAdvanced(true),
    current:panel=>active&&modal&&modal===panel.parentNode&&advancedMode==='yam'&&inFriendField()
  });
  const green=root.createFarmGreen?.({
    make,button,act,own:ownFarm,refresh,open:showGreen,uuid:waterRequestId,
    get actor(){return actorAccount();},get server(){return Number(seedServer());},
    get busy(){return busy;},get farm(){return farm;},paint:()=>renderAdvanced(true),
    area:()=>layer?.querySelector('.farm-features'),
    market:showMarket,bag:id=>showDrawer('seeds',null,id),crop:id=>cropPicture(knownCrop(id),2,'farm-seed-picture'),
    current:panel=>active&&modal&&modal===panel.parentNode&&advancedMode==='green'&&ownFarm(),
    hat(id){
      const who=actorAccount(),server=seedServer();
      const owns=()=>actorAccount()===who&&seedServer()===server&&
        root.BoxAPI?.getProfile?.()?.inventory?.caps?.some(row=>String(row[0])===id);
      if(!active||busy||!ownFarm()||!owns())return;
      closeModal();
      if(root.BoxGame?.handbookAction?.('inventory'))Promise.resolve().then(()=>{
        if(owns())root.BoxInventory?.locateHat?.([id]);
      });
    }
  });
  const deer=root.createFarmDeer?.({
    make,button,act,own:ownFarm,refresh,open:showDeer,uuid:waterRequestId,message,
    get actor(){return actorAccount();},get server(){return Number(seedServer());},
    get busy(){return busy;},get farm(){return farm;},paint:()=>renderAdvanced(true),
    bag:id=>showDrawer('seeds',null,id),scenery:()=>showDrawer('backgrounds'),
    current:panel=>active&&!!farm&&!!modal&&modal===panel.parentNode&&viewOwner()===String(farm.owner.account),
    area:()=>layer?.querySelector('.farm-features')
  });
  const fortune=root.createFarmFortune?.({
    make,button,act,own:ownFarm,refresh,open:showFortune,uuid:waterRequestId,message,
    get actor(){return actorAccount();},get server(){return Number(seedServer());},
    get busy(){return busy;},get farm(){return farm;},paint:()=>renderAdvanced(true),bag:id=>showDrawer('seeds',null,id),
    art:row=>cropPicture(row,2,'fortune-tree'),
    current:panel=>active&&!!farm&&!!modal&&modal===panel.parentNode&&viewOwner()===String(farm.owner.account),
    area:()=>layer?.querySelector('.farm-features')
  });
  const prince=root.createFarmPrince?.({
    make,button,act,own:ownFarm,time:sourceTime,refresh,open:showPrince,art:seedPicture,
    harvestArt:id=>cropPicture(knownCrop(id),2,'farm-seed-picture'),seed:knownSeed,crop:knownCrop,
    get busy(){return busy;},get farm(){return farm;},paint:()=>renderAdvanced(true),close:closeModal,bag:id=>showDrawer('seeds',null,id),
    current:panel=>active&&!!farm&&!!modal&&modal===panel.parentNode&&viewOwner()===String(farm.owner.account),
    area:()=>layer?.querySelector('.farm-features')
  });
  let centerSeedLimit=0;
  const center=root.createFarmSeedCenter?.({
    make,button,act,own:ownFarm,open:showCenter,star:showStarStudy,study:showStudy,time:sourceTime,duration:timeText,refresh,
    get recipeId(){return selectedRecipe;},jar:id=>seedPicture(knownSeed(id)),get limit(){return centerSeedLimit;},
    message,uuid:waterRequestId,paint:()=>renderAdvanced(true),crop:knownCrop,seed:id=>knownSeed(id)||knownCrop(id),
    colour:id=>pollen?.colour(id)||'花粉',collect:(id,recipeId)=>collectForRecipe(id,'center',recipeId),
    harvest:id=>cropPicture(knownCrop(id),2,'farm-seed-picture'),seeds:id=>showDrawer('seeds',null,id),
    idea:id=>farm?.seeds?.[id]?showDrawer('seeds',null,id):showMarket(id),
    current:panel=>active&&!!modal&&modal===panel.parentNode&&viewOwner()===actorAccount(),
    get busy(){return busy;},get farm(){return farm;},get coins(){return number(profile.coins);},
    get actor(){return actorAccount();},get server(){return Number(seedServer());}
  });
  const pollen=root.createFarmPollen?.({
    make,button,act,own:ownFarm,time:sourceTime,duration:timeText,open:showButterflies,close:closeModal,
    get busy(){return busy;},get farm(){return farm;},get modal(){return modal;},get rules(){return rules;},
    get recipes(){return recipes;},crop:knownCrop,study:showStudy,star:showStarStudy,center:showCenter,uuid:waterRequestId,message,
    get coins(){return number(profile.coins);},art:id=>seedPicture(knownSeed(id)||knownCrop(id)),
    starDelivery(){
      if(busy||!active||!ownFarm()||advancedMode!=='star')return;
      if(!root.BoxFarmDelivery?.open){message('送货地图还在准备，请稍后重试',true);return;}
      root.BoxFarmDelivery.open('panda');
    },
    harvestArt:id=>cropPicture(knownCrop(id),2,'farm-seed-picture'),seeds:id=>showDrawer('seeds',null,id),
    idea:id=>farm?.seeds?.[id]?showDrawer('seeds',null,id):showMarket(id),
    get actor(){return actorAccount();},get server(){return Number(seedServer());},get owner(){return viewOwner();},
    reloadFriends:loadFriends,back:returnToButterflies,
    goal:pollenGoal,collect:collectForRecipe,returnGoal:returnPollenGoal,forgetGoal:forgetPollenGoal,
    get friend(){return selectedFriend;},get friends(){return friendChoices;},choose(id){selectedFriend=id;},
    current:panel=>active&&!!farm&&!!modal&&modal===panel.parentNode&&viewOwner()===String(farm.owner.account),
    features:()=>layer?.querySelector('.farm-features'),paint:()=>{goalRead=null;renderAdvanced(true);},
    confirm(){preparePanel();closeDrawer();progressMode='';advancedMode='slow';renderAdvanced(true);}
  });

  function knownCrop(id){return deer?.byId(id)||fortune?.byId(id)||garden?.byId(id)||crops.find(row=>String(row.id)===String(id));}
  function knownSeed(id){return seeds.find(row=>String(row.id)===String(id));}
  const buyLevel=row=>number(row.marketLevel??row.level);
  const marketRows=()=>otherShelves?moreSeeds:(shelves.length?shelves:seeds.filter(row=>!row.exchangeOnly));
  function arrangeShelves(pages){
    shelves=[];moreSeeds=[];otherShelves=false;
    if(!Array.isArray(pages)||!pages.length)return;
    const ordered=[],seen=new Set();
    // Fall back to the existing stock order on older/incomplete catalogues.
    for(const page of pages){
      if(!Array.isArray(page)||page.length<1||page.length>12)return;
      for(const id of page){
        const row=knownSeed(id);
        if(!row||seen.has(row.id))return;
        ordered.push(row);seen.add(row.id);
      }
    }
    shelves=ordered;
    moreSeeds=seeds.filter(row=>!seen.has(row.id));
  }
  function seedSelection(row){return row?.variant==='multi'?{seedId:String(row.id)}:{cropId:String(row?.cropId||row?.id)};}
  function sourceCropStage(plot){
    if(plot.ready||number(plot.stage)===2)return 3;
    // Four source drawings share the existing server's growth interval.
    // Visual intermediate stages cannot authorize a harvest.
    return Number.isFinite(plot.progress)?Math.max(0,Math.min(2,Math.floor(plot.progress*3))):(number(plot.stage)===1?2:0);
  }
  function seedServer(){return String(root.BoxAPI?.getProfile?.()?.server??profile.server??'');}
  function cancelSeedCarry(){
    supplies?.stop();
    sowPending=null;seedCarry=null;seedCarryIcon?.remove();seedCarryIcon=null;
    if(drawer)delete drawer.dataset.carrying;
  }
  function carriedSeed(){
    if(!seedCarry)return null;
    const row=knownSeed(seedCarry.id);
    if(!active||(busy&&sowPending!==seedCarry)||!drawer||drawerTab!=='seeds'||modal||!ownFarm()||seedCarry.actor!==actorAccount()||seedCarry.server!==seedServer()||seedCarry.owner!==viewOwner()||!row||number(row.level)>number(farm?.level)||quantityOf('seeds',row.id)<1){cancelSeedCarry();return null;}
    return row;
  }
  function moveSeedPointer(event){
    if(!active||!layer||!Number.isFinite(event.clientX)||!Number.isFinite(event.clientY))return;
    const rect=layer.getBoundingClientRect?.();if(!rect||rect.width<=0||rect.height<=0)return;
    seedPointer={x:(event.clientX-rect.left)*1024/rect.width,y:(event.clientY-rect.top)*630/rect.height};
    supplies?.move(seedPointer);
    if(!seedCarry)return;
    if(!carriedSeed())return;
    positionSeedCarry();
  }
  function positionSeedCarry(){
    if(!seedCarryIcon||!seedPointer)return;
    seedCarryIcon.hidden=seedPointer.x<0||seedPointer.y<0||seedPointer.x>1024||seedPointer.y>630;
    seedCarryIcon.style.left=(seedPointer.x-19.205556)+'px';seedCarryIcon.style.top=(seedPointer.y-38.5)+'px';
  }
  function beginSeedCarry(row,event,repeat=false){
    cancelSeedCarry();
    if(!active||busy||!drawer||drawerTab!=='seeds'||modal||!ownFarm()||!row||row!==knownSeed(row.id)||number(row.level)>number(farm?.level)||quantityOf('seeds',row.id)<1)return false;
    cancelSunWalk();root.BoxGame?.stop?.();hideTip();selectedTool='';layer.dataset.tool='';
    seedCarry={repeat,id:String(row.id),actor:actorAccount(),server:seedServer(),owner:viewOwner()};
    seedCarryIcon=make('div','farm-carried-seed');seedCarryIcon.dataset.seed=String(row.id);if(!jarArt(row))seedCarryIcon.dataset.atlasColumn=String(CROP_COLUMNS[cropKey(row)]??((number(row.artIndex)+1)%4));seedCarryIcon.setAttribute('aria-hidden','true');seedCarryIcon.append(seedPicture(row));layer.append(seedCarryIcon);drawer.dataset.carrying='true';
    if(event?.detail!==0&&Number.isFinite(event?.clientX)&&Number.isFinite(event?.clientY))moveSeedPointer(event);
    if(!seedPointer){const point=bedPosition(farm?.plots?.[selectedPlot])||BEDS[0];seedPointer={x:point[0],y:point[1]};}
    positionSeedCarry();message((repeat?'依次点空田地':'点击一块空田地')+'播种，按 Esc 收起种子');return true;
  }
  function cancelSeedForExternal(event){
    // Capture clicks outside the field too. Plot buttons decide whether
    // the hit was on a plant, bare soil, or an empty bed themselves.
    if(selectedTool==='boost'&&!event.target?.closest?.('.farm-plot,.farm-free-bed,.farm-crystals'))stopRay();
    if(!seedCarry&&!supplies?.carried||event.target?.closest?.('#farmLayer,#farmModal'))return;
    if(event.target?.closest?.('button,input,select,textarea,a,[role="button"],#topBar,#barImg,.door,.flag,.scene-hotspot,#move,.remote-avatar'))cancelSeedCarry();
  }
  function handleStageClick(event){
    stopRay();
    if(!seedCarry&&!supplies?.carried)return false;
    carriedSeed();event?.preventDefault?.();event?.stopPropagation?.();return true;
  }
  function handleKeydown(event){
    if(event.key==='Escape'&&stopRay()){event.preventDefault();event.stopPropagation();return true;}
    if(!supplies?.carried&&!carriedSeed())return false;
    if(event.key==='Escape'){cancelSeedCarry();event.preventDefault();event.stopPropagation();return true;}
    if(event.target?.matches?.('input,textarea')||event.target?.isContentEditable)return false;
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d'].includes(event.key)){event.preventDefault();event.stopPropagation();return true;}
    return false;
  }
  function toolPicture(index,className='farm-tool-image'){
    const el=make('span',className);el.style.backgroundPosition=(index*50)+'% 50%';el.setAttribute('aria-hidden','true');return el;
  }
  function stopEvent(event){event.stopPropagation();}
  function sourceTime(){return clockAt+Math.max(0,performance.now()-clockTick);}
  function ownFarm(){const account=String(farm?.owner?.account||farm?.ownerAccount||ownerAccount||profile.account||'');return !farmReadOnly&&account===String(profile.account||'');}
  function actorAccount(){return String(root.BoxAPI?.getProfile?.()?.account||profile.account||'');}
  function viewOwner(){return String(ownerAccount||profile.account||'');}
  function contextValid(token,actor,owner){return active&&token===requestRevision&&actor===actorAccount()&&owner===viewOwner();}
  function responseMatches(data,actor,owner){return (!data.profile||String(data.profile.account||'')===actor)&&(!data.farm||String(data.farm.owner?.account||data.farm.ownerAccount||'')===owner);}
  function recipeQuoteValid(recipe){return recipe?.pricingVersion===1&&Number.isSafeInteger(recipe.coinFee)&&recipe.coinFee>=0&&typeof recipe.quoteHash==='string'&&/^[a-f0-9]{64}$/.test(recipe.quoteHash);}
  function breedKey(recipeId){return actorAccount()+':'+String(recipeId);}
  function breedIntentValid(ticket){return typeof ticket?.actor==='string'&&/^\d{1,20}$/.test(ticket.actor)&&typeof ticket.recipeId==='string'&&/^study-[a-z-]{1,40}$/.test(ticket.recipeId)&&typeof ticket.requestId==='string'&&/^[A-Za-z0-9_-]{8,80}$/.test(ticket.requestId)&&recipeQuoteValid(ticket)&&typeof ticket.resultId==='string'&&/^\d{1,20}$/.test(ticket.resultId)&&Number.isSafeInteger(ticket.resultQuantity)&&ticket.resultQuantity>0;}
  function restoreBreedTickets(){
    try{const raw=root.sessionStorage?.getItem(BREED_STORAGE);if(!raw||raw.length>32768)return;const saved=JSON.parse(raw);if(!Array.isArray(saved)||saved.length>40)return;for(const ticket of saved)if(breedIntentValid(ticket))breedTickets.set(ticket.actor+':'+ticket.recipeId,ticket);}catch{}
  }
  function saveBreedTickets(){
    // Only unresolved quoted intents survive a same-tab reload. Balances and
    // inventory remain server-owned; storage failure retains this page's Map.
    try{const saved=[...breedTickets.values()].slice(-40);if(saved.length)root.sessionStorage?.setItem(BREED_STORAGE,JSON.stringify(saved));else root.sessionStorage?.removeItem(BREED_STORAGE);}catch{}
  }
  function clearBreedTicket(body){const key=breedKey(body.recipeId);if(breedTickets.get(key)?.requestId===body.requestId){breedTickets.delete(key);saveBreedTickets();}}
  function breedReceiptValid(result,body){
    const ticket=breedTickets.get(breedKey(body.recipeId)),job=result.breeding;
    return !!ticket&&typeof result.receiptId==='string'&&/^[a-f0-9-]{36}$/i.test(result.receiptId)&&result.requestId===ticket.requestId&&typeof result.replayed==='boolean'&&job?.requestId===ticket.requestId&&job.pollen===ticket.pollen&&job.pollenQuantity===ticket.pollenQuantity&&job.recipeId===ticket.recipeId&&job.pricingVersion===ticket.pricingVersion&&job.quoteHash===ticket.quoteHash&&job.coinFee===ticket.coinFee&&job.resultId===ticket.resultId&&job.resultQuantity===ticket.resultQuantity&&typeof job.id==='string'&&/^[a-f0-9-]{36}$/i.test(job.id)&&Number.isSafeInteger(job.readyAt)&&job.readyAt>=0;
  }
  function breedBlock(recipe){
    if(!recipeQuoteValid(recipe))return '请刷新报价';
    if(number(farm.level)<number(recipe.level))return '农场等级不足';
    if((farm.breeding||[]).length>=number(rules.breedingSlots||3))return '请先腾出培育瓶';
    if(number(rules.maxCropInventory)&&quantityOf('seeds',recipe.resultId)+recipe.resultQuantity>rules.maxCropInventory)return '目标种子仓库已满';
    if(recipe.pollen&&(!pollen||!Number.isSafeInteger(recipe.pollenQuantity)||recipe.pollenQuantity<=0||
       number(farm.pollen?.stock?.[recipe.pollen])<recipe.pollenQuantity))return '花粉不足';
    if(quantityOf('seeds',recipe.inputId)<number(recipe.inputQuantity))return knownCrop(recipe.inputId)?.name+'种子不足';
    if(number(farm.magicCrystals)<number(recipe.crystalCost))return '魔法水晶不足';
    if(number(profile.coins)<recipe.coinFee)return '盒币不足';
    return '';
  }
  function startBreed(recipe){
    if(!active||busy||!ownFarm())return false;
    const key=breedKey(recipe.id);let ticket=breedTickets.get(key);
    if(!ticket){
      if(breedBlock(recipe))return false;
      if(breedTickets.size>=40){message('请先核对尚未确认的培育结果，再开始新的培育',true);return false;}
      const requestId=waterRequestId();if(!requestId){message('暂时无法确认培育，请重新打开页面',true);return false;}
      ticket={actor:actorAccount(),recipeId:recipe.id,requestId,pricingVersion:recipe.pricingVersion,quoteHash:recipe.quoteHash,coinFee:recipe.coinFee,resultId:recipe.resultId,resultQuantity:recipe.resultQuantity,...(recipe.pollen?{pollen:recipe.pollen,pollenQuantity:recipe.pollenQuantity}:{})};breedTickets.set(key,ticket);saveBreedTickets();
    }
    return act('breed',{recipeId:ticket.recipeId,pricingVersion:ticket.pricingVersion,quoteHash:ticket.quoteHash,requestId:ticket.requestId,...(ticket.pollen?{confirmPollen:ticket.pollen}:{})});
  }
  // Verify the original harvest instant, not the time of a later receipt lookup.
  function doubleHarvest(time){
    if(!Number.isSafeInteger(time)||time<0)return false;
    const at=new Date(time+28800000),date=(at.getUTCMonth()+1)*100+at.getUTCDate(),hour=at.getUTCHours();
    return date>=425&&date<=501&&(hour>=13&&hour<16||hour>=18&&hour<20);
  }
  function harvestReceiptValid(result,body,plot){
    const snapshot=plot?.growthRules,harvest=result.harvest;
    if(!snapshot)return false;
    const base=harvestAmount(plot),quantity=fortune?fortune.harvest(result,plot.cropId,base):base,score=result.sports;
    if(!Number.isSafeInteger(quantity)||quantity<1||(!fortune&&result.fortuneProduce!==undefined))return false;
    if(deer?!deer.harvest(result,plot.cropId,quantity):result.cabins!==undefined)return false;
    if(green?!green.harvest(result,plot):result.greenLeaf!==undefined)return false;
    const holiday=harvest?.mayDay;
    if(holiday!==undefined){
      if(!holiday||holiday.source!==result.receiptId||holiday.plot!==plot.id||holiday.plantedAt!==plot.plantedAt||
         !doubleHarvest(holiday.at)||holiday.at<plot.readyAt||holiday.baseXp!==snapshot.xp||holiday.bonus!==snapshot.xp||
         !Number.isSafeInteger(holiday.before)||holiday.before<0||holiday.after!==holiday.before+harvest.xp||
         !Number.isSafeInteger(holiday.after)||result.profile?.account!==actorAccount()||result.readOnly||
         result.profile.scene!=='farm'||result.profile.visitOwner!==actorAccount()||
         result.profile.server!==root.BoxAPI.getProfile()?.server||
         !result.replayed&&(result.farm?.mayDay?.active!==true||holiday.at!==result.serverTime||holiday.after!==result.farm.xp))return false;
    }else if(!result.replayed&&result.farm?.mayDay?.active)return false;
    const s=result.summer,item=garden?.byId(plot.cropId),goods=result.talentProduce;
    if(item){
      if(!s||!goods||goods.id!==item.id||goods.quantity!==quantity||!Number.isSafeInteger(goods.before)||
         goods.before<0||goods.before+quantity!==goods.after||!Number.isSafeInteger(goods.after)||
         !result.replayed&&result.farm?.talentGarden?.collected?.[item.id]!==goods.after)return false;
    }else if(goods!==undefined)return false;
    if(s!==undefined&&(!s||s.kind!=='ties'||s.amount!==(item?.ties??2)||s.source!==result.receiptId||
       s.plot!==plot.id||s.plantedAt!==plot.plantedAt||!Number.isSafeInteger(s.day)||
       (!result.replayed&&s.day!==Math.floor((result.serverTime+28800000)/86400000))||
       !Number.isSafeInteger(s.stars)||s.stars<1||s.stars>30||typeof s.lit!=='boolean'||
       result.profile?.account!==actorAccount()||result.profile.scene!=='farm'||result.profile.visitOwner!==actorAccount()||
       result.profile.server!==root.BoxAPI.getProfile()?.server||result.readOnly))return false;
    if(score!==undefined&&(!score||score.itemId!=='60012'||score.kind!=='harvest'||
       score.source!==result.receiptId||score.plot!==plot.id||score.plantedAt!==plot.plantedAt||
       score.amount!==quantity*10||!Number.isSafeInteger(score.total)||score.total<score.amount||
       !Number.isSafeInteger(score.plays)||score.plays<1||!Number.isSafeInteger(score.week)||
       result.profile?.account!==actorAccount()||result.profile.scene!=='farm'||result.profile.visitOwner!==actorAccount()||
       result.profile.server!==root.BoxAPI.getProfile()?.server||result.readOnly))return false;
    return typeof result.receiptId==='string'&&!!result.receiptId&&harvest?.cropId===plot.cropId&&harvest.seedId===plot.seedId&&harvest.quantity===quantity&&harvest.xp===(holiday?2*snapshot.xp:snapshot.xp);
  }
  // Milestones have no effect on the live farm. Only the last reply carries
  // inventory; invalidate any older poll before allowing it to replace stock.
  async function submitLesson(courseId,step){
    const actor=actorAccount(),owner=viewOwner(),server=seedServer(),grant=step==='finish';
    const changed=()=>Error('农场资料已变化，请回到自己的农场重新打开');
    if(!active||busy||!farm?.lessons?.[courseId]||!saleSceneAllowed()||owner!==actor)throw changed();
    if(grant)busy=true;
    const token=grant?++requestRevision:requestRevision;
    try{
      const result=await root.BoxAPI.request('/api/farm/action',{method:'POST',body:{action:'lessonStep',courseId,step},adoptProfile:false});
      if(!contextValid(token,actor,owner)||server!==seedServer()||!saleSceneAllowed())throw changed();
      const lesson=result?.lesson;
      if(result?.actor!==actor||String(result.server??'')!==server||result.readOnly||
        typeof result.replayed!=='boolean'||!(/^[a-f0-9-]{36}$/.test(result.receiptId))||
        lesson?.courseId!==courseId||lesson.step!==step)throw Error('教程进度未确认，请重试');
      if(grant){
        const state=result.farm?.lessons?.[courseId],rule={
          sow:['22000016',6,'speed',3],harvest:['22000017',6,'speed',3],delivery:['22000026',5,'food',1]
        }[courseId];
        const bag=result.farm?.supplies;
        if(!rule||!responseMatches(result,actor,owner)||state?.completed!==true||state.receiptId!==result.receiptId||
          state.toolCount!==lesson.toolCount||lesson.seedId!==rule[0]||lesson.seedCount!==rule[1]||lesson.toolId!==rule[2]||
          !(lesson.toolCount===rule[3]||bag?.claimed&&lesson.toolCount===0)||
          !result.replayed&&(!(result.farm.seeds?.[rule[0]]>=rule[1])||lesson.toolCount>0&&!(bag?.stock?.[rule[2]]>=rule[3])))
          throw Error('教程奖励回执暂时无法核对，请重试');
        accept(result);
      }
      return result;
    }finally{
      if(grant&&contextValid(token,actor,owner)){busy=false;render();}
      else if(grant&&active&&actor===actorAccount()&&busy&&!farm){busy=false;render();refresh();}
    }
  }
  function lessonStatus(){
    return active&&ownFarm()&&actorAccount()===viewOwner()?farm?.lessons:null;
  }
  function preparePanel(){goalRead=null;stopRay();pollen?.dismissOffer();cancelSeedCarry();cancelSunWalk();root.BoxGame?.stop?.();root.BoxFarmGuide?.close?.();root.BoxFarmDelivery?.close?.();root.BoxFarmFlip?.close?.();hideTip();}
  function ownerName(){return farm?.owner?.name||farm?.ownerName||profile.name||'小盒子';}
  function quantityOf(type,id){const bag=farm?.[type];return Math.max(0,Math.floor(number(bag?.[String(id)])));}
  function message(text,error=false){
    if(!layer)return;
    let el=layer.querySelector('.farm-notice');if(!el){el=make('div','farm-notice');el.setAttribute('aria-live','polite');layer.append(el);}
    clearTimeout(toastTimer);el.textContent=text;el.dataset.error=String(error);el.hidden=false;
    toastTimer=setTimeout(()=>{if(el.isConnected)el.hidden=true;},4200);
  }
  async function loadCatalog(){
    if(crops.length)return crops;
    if(!catalogTask)catalogTask=root.BoxAPI.request('/api/life/catalog').then(data=>{
      crops=Array.isArray(data.crops)?data.crops:[];recipes=Array.isArray(data.recipes)?data.recipes:[];rules=data.rules?.farm||data.rules||{};
      seeds=Array.isArray(data.seeds)&&data.seeds.length?data.seeds:crops;
      centerSeedLimit=number(rules.maxCropInventory??data.rules?.maxCropInventory);
      arrangeShelves(data.farmMarketPages);
      if(garden)seeds=seeds.concat(garden.catalogue(data.talentSeeds));
      if(fortune)seeds=seeds.concat(fortune.catalogue(data.fortuneSeeds));
      if(deer)seeds=seeds.concat(deer.catalogue(data.cabinSeed));
      waterRules=data.rules?.waterPurchase||{};sunRules=data.rules?.sunlight||{};taskCatalog=Array.isArray(data.farmTasks)?data.farmTasks:[];
      supplies?.load(data);pollen?.load(data);
      if(!crops.length)throw Error('种子目录暂时无法读取，请重试');
      selectedCrop=String(crops[0].id);return crops;
    }).catch(error=>{catalogTask=null;throw error;});
    return catalogTask;
  }
  function accept(data,adoptProfile=false){
    if(data.profile){
      // BoxAPI can reject a lower-revision response and return the already
      // adopted newer profile. Keep this drawer's wallet on that same value.
      const accepted=adoptProfile?root.BoxAPI.adopt?.(data.profile):root.BoxAPI.getProfile?.();
      profile=accepted?.account?accepted:(root.BoxAPI.getProfile?.()||data.profile);
    }
    if(data.viewerResources)viewerResources=data.viewerResources;
    if(!data.farm)return;
    farm=data.farm;farmReadOnly=data.readOnly===true;if(!ownFarm()||!rayRules(farm.boostRules))stopRay();clockAt=number(data.serverTime)||Date.now();clockTick=performance.now();render();
  }
  async function refresh(options={}){
    if(!active||busy||!root.BoxAPI?.request)return null;
    const token=requestRevision,actor=actorAccount(),owner=viewOwner();
    if(refreshTask?.token===token)return refreshTask.promise;
    const task={token,promise:null};
    task.promise=(async()=>{
      try{
        await loadCatalog();
        if(!contextValid(token,actor,owner))return null;
        const query=owner&&owner!==actor?'?owner='+encodeURIComponent(owner):'';
        const data=await root.BoxAPI.request('/api/farm'+query,{adoptProfile:false});
        if(contextValid(token,actor,owner)){if(!responseMatches(data,actor,owner))throw Error('农场归属已变化，请重新打开');accept(data,true);if(options.feedback)message('农场已更新');tryVisitGift();}
        return data;
      }catch(error){if(contextValid(token,actor,owner)){message(error.message||'农场读取失败，请重试',true);render();}return null;}
      finally{if(refreshTask===task)refreshTask=null;}
    })();
    refreshTask=task;return task.promise;
  }
  function animateCare(plotId,action){
    const bed=field?.querySelector('[data-plot="'+plotId+'"]');if(!bed)return;
    const effect=action==='boost'?make('span','farm-care-effect farm-advanced-icon farm-crystal-icon'):toolPicture(action==='water'?0:1,'farm-care-effect');bed.append(effect);
    setTimeout(()=>effect.remove(),900);
  }
  // Episode 1, 35:59: one jar, one deliberate click per bed. The meter
  // follows the write; it never plants a seed or predicts a new balance.
  function sowMeter(plot){
    const point=bedPosition(plot);if(!layer||!point)return null;
    const wave=make('div','farm-sow-meter');
    wave.setAttribute('aria-hidden','true');
    wave.style.left=point[0]+'px';wave.style.top=point[1]+'px';
    wave.append(make('i','farm-sow-glass'),make('span','farm-pick-wait'));
    layer.append(wave);
    return wave;
  }
  function sowConfirmed(result,body){
    const seedId=body.seedId||body.cropId,stock=result.farm.seeds?.[seedId];
    if(result.readOnly===true||!Number.isSafeInteger(stock)||stock<0)return false;
    if(body.seedId)return multiPlantingValid(result,body);
    const plot=result.farm.plots?.find(p=>p.id===body.plot),ack=result.planting;
    return ack?.plot===body.plot&&ack.cropId===body.cropId&&ack.seedId===undefined&&
      Number.isSafeInteger(ack.plantedAt)&&ack.plantedAt>=0&&plot?.unlocked===true&&
      plot.cropId===body.cropId&&!plot.seedId&&plot.plantedAt===ack.plantedAt;
  }
  function tapCredit(record,owner){
    return record?.owner===owner&&record.limit===20&&record.capacity===99&&
      Number.isSafeInteger(record.collected)&&record.collected>=0&&record.collected<=record.limit&&
      typeof record.claimed==='boolean'&&(!record.claimed||record.collected>0);
  }
  function savingSign(){
    if(ownFarm()||!inFriendField())return null;
    const row=viewerResources.waterSaving;
    if(!tapCredit(row,viewOwner()))return null;
    const full=viewerResources.water>=row.capacity,limit=row.collected>=row.limit;
    const text=row.claimed?'这家已领过':limit?'已集满 20 滴':full?'我的水已满':farm.tap?.leaking?'关好得水 +1':'已关好';
    return {text,total:'本机累计 '+row.collected+' / '+row.limit,full:full&&!limit&&!row.claimed};
  }
  function closeFaucet(actor,owner,round){
    if(!active||busy||actor!==actorAccount()||owner!==viewOwner()||round!==farm?.tap?.totalClosed||!farm?.tap?.leaking)return;
    if(ownFarm())return act('closeWater');
    if(!Object.hasOwn(viewerResources,'waterSaving'))return act('closeWater',{owner});
    if(!inFriendField()){message('请等好友农场同步后再帮忙。',true);return;}
    const sign=savingSign(),requestId=waterRequestId();
    if(!sign||!Number.isSafeInteger(round)||round<0||!requestId){message('节水记录尚未核实，请重读农场。',true);return;}
    if(sign.full){message('我的水已满，回家用掉一滴再来吧。',true);return;}
    return act('closeWater',{owner,server:profile.server,round,requestId});
  }
  function tapMatches(result,body,actor){
    const {owner,server,requestId,round}=body,drop=result.savedDrop,home=result.farm,
      current=result.targetFarm,bag=result.viewerResources,record=bag?.waterSaving;
    if(!result.receiptId||typeof result.replayed!=='boolean'||result.requestId!==requestId||result.owner!==owner||
       home?.owner?.account!==actor||current?.owner?.account!==owner||home.water!==bag?.water||
       !Number.isSafeInteger(home.water)||home.water<0||home.water>99||home.magicCrystals!==bag?.magicCrystals||
       !Number.isSafeInteger(home.magicCrystals)||home.magicCrystals<0||!tapCredit(record,owner)||
       drop?.server!==server||drop.round!==round||result.tap?.totalClosed!==round+1||result.tap.leaking!==false||
       !Number.isSafeInteger(drop.before)||drop.before<0||drop.after!==drop.before+drop.quantity||drop.after>record.capacity||
       !Number.isSafeInteger(drop.collected)||drop.collected<1||drop.collected>record.collected||drop.limit!==record.limit)
      return false;
    if(drop.reason==='first'?drop.quantity!==1||!record.claimed:drop.quantity!==0||
       !(drop.reason==='claimed'&&record.claimed||drop.reason==='limit'&&drop.collected===record.limit))return false;
    return result.replayed||current.tap?.leaking===false&&current.tap.totalClosed===round+1&&home.water===drop.after&&
      record.collected===drop.collected;
  }
  function inFriendField(){
    const live=root.BoxOnline,room=live?.room,owner=viewOwner(),player=root.BoxAPI?.getProfile?.();
    return farmReadOnly&&player?.scene==='farm'&&owner!==actorAccount()&&farm?.owner?.account===owner&&
      player.visitOwner===owner&&player.visitTeamId==null&&Number.isSafeInteger(player.server)&&
      live?.ready===true&&room?.scene==='farm'&&room.owner===owner&&room.server===player.server&&room.teamId==null&&
      ['water','sun','magicCrystals'].every(key=>Number.isSafeInteger(viewerResources[key])&&viewerResources[key]>=0);
  }
  function canTend(plot){
    return inFriendField()&&plot?.unlocked&&!!plot.cropId&&!plot.ready&&
      Number.isSafeInteger(plot.plantedAt)&&crops.some(row=>row.id===plot.cropId);
  }
  function helpPlant(control,plot,kind){
    const current=farm?.plots?.find(row=>row.id===plot.id),owner=viewOwner();
    if(!active||busy||!control.isConnected||modal?.dataset.mode!=='plant'||!canTend(current)||
      current.cropId!==plot.cropId||current.plantedAt!==plot.plantedAt||!viewerResources[kind]||
      !(kind==='water'?current.needsWater:current.needsSun))return;
    if(!remaining(current)){message('正在核对成熟状态');refresh();return;}
    const requestId=waterRequestId();
    if(!requestId){message('无法生成照料凭据，请重新打开农场。',true);return;}
    act(kind==='water'?'friendWater':'friendSun',{owner,server:profile.server,
      plot:current.id,cropId:current.cropId,plantedAt:current.plantedAt,requestId});
  }
  function careMatches(result,body,kind,actor){
    const r=result.friendCare,home=result.farm,bag=result.viewerResources,target=result.targetFarm;
    const p=result.profile,plot=target?.plots?.find(row=>row.id===body.plot);
    if(!result.receiptId||result.requestId!==body.requestId||p?.account!==actor||p.scene!=='farm'||
      p.visitOwner!==body.owner||p.visitTeamId!=null||p.server!==body.server||target?.owner?.account!==body.owner||
      !r||r.kind!==kind||!['owner','server','plot','cropId','plantedAt'].every(key=>r[key]===body[key])||
      !Number.isSafeInteger(r.before)||r.before<1||r.after!==r.before-1||
      !Number.isSafeInteger(r.crystalsBefore)||r.crystalsBefore<0||r.crystalsAfter!==r.crystalsBefore+1||
      !Number.isSafeInteger(r.readyBefore)||!Number.isSafeInteger(r.readyAt)||r.readyAt>r.readyBefore||
      home?.owner?.account!==actor||!bag||!['water','sun','magicCrystals'].every(key=>
        Number.isSafeInteger(bag[key])&&bag[key]>=0&&home[key]===bag[key]))return false;
    // A late receipt can refer to a plant that the host already picked.
    return result.replayed===true||result.replayed===false&&plot?.cropId===body.cropId&&
      plot.plantedAt===body.plantedAt&&plot.readyAt===r.readyAt&&plot[kind==='water'?'watered':'sunned']===true&&
      home[kind]===r.after&&home.magicCrystals===r.crystalsAfter;
  }
  async function act(action,body={},jar=null){
    if(busy||!active)return false;
    if(!farm){message('正在读取农场，请稍后再操作');return false;}
    const studying=action==='startSeedStudy'||action==='exchangeStudiedSeeds';
    const helping=action==='friendWater'?'water':action==='friendSun'?'sun':'';
    const visitingSun=action==='collectVisitSun';
    const trading=action==='yamStone',saving=action==='closeWater'&&!!body.requestId;
    if((helping||trading||saving||visitingSun)&&(!inFriendField()||body.owner!==viewOwner()||profile.server!==body.server))return false;
    if(!ownFarm()&&!helping&&!trading&&!visitingSun&&!['butterfly','closeWater','friendGift'].includes(action)){message('正在拜访好友，田地由主人打理');return false;}
    if(['buy','sow'].includes(action)&&!seedActionAllowed(action,body))return false;
    // A GET started before this write must not overwrite the acknowledged crop
    // with an older snapshot when responses arrive in a different order.
    const priorPlant=farm.plots?.find(plot=>plot.id===body.plot),previousCrystals=farm.magicCrystals;
    const landing=action==='collectSun'||visitingSun?liveSunDrops().find(row=>row.id===body.dropId):null;
    const harvestPlot=action==='harvest'?priorPlant:null;
    if(jar){
      if(action!=='sow'||jar!==seedCarry||!carriedSeed())return false;
      sowPending=jar;selectedPlot=null;
    }else cancelSeedCarry();
    const meter=jar?sowMeter(priorPlant):null;
    let planted=false;
    cancelSunWalk();busy=true;requestRevision++;hideTip();render();const token=requestRevision,actor=actorAccount(),owner=viewOwner();let effect=null,reconcile=false,checkingHarvest=false;
    if(harvestPlot){
      const bed=field.querySelector('[data-plot="'+body.plot+'"]');
      if(bed)bed.append(make('span','farm-pick-wait'));
    }
    try{
      const send=()=>root.BoxAPI.request('/api/farm/action',{method:'POST',body:{action,...body},adoptProfile:false});
      let result;
      try{result=await send();}
      catch(error){
        if((!helping&&!trading&&!saving&&!studying&&!visitingSun)||error.status||!contextValid(token,actor,owner)||
           (helping||trading||saving||visitingSun?!inFriendField():!ownFarm())||profile.server!==body.server)throw error;
        result=await send();
      }
      if(!contextValid(token,actor,owner))return false;
      const currentOwner=String(farm?.owner?.account||'');
      const response=result.targetFarm&&String(result.targetFarm.owner?.account)===currentOwner?{...result,farm:result.targetFarm,readOnly:true}:result;
      if(!response.farm||!responseMatches(response,actor,owner))throw Error('操作回执与当前农场不符，请刷新确认');
      if(saving&&(!inFriendField()||!tapMatches(result,body,actor)))
        throw Error('这次节水回执未核实，正在重新读取好友农场。');
      if(trading&&(!inFriendField()||!yam?.matches(result,body)))
        throw Error('地瓜的收据尚未核实，正在重新读取农场。');
      if(helping&&(!inFriendField()||!careMatches(result,body,helping,actor)))
        throw Error('照料回执未核实，正在重新读取好友的田地。');
      if(action==='friendGift'){
        const got=result.friendGift,state=response.farm.friendGift,home=result.farm;
        if(!result.receiptId||!response.readOnly||!got||got.day!==body.day||got.owner!==body.owner||
            !state?.claimed||state.owner!==body.owner||state.day!==body.day||state.available||
            String(home?.owner?.account)!==actor||got.xp!==10||got.xp!==farm.friendGift?.xp||
            !Number.isSafeInteger(got.before)||got.before<0||got.after!==got.before+got.xp||home.xp!==got.after||
            !['free-speed','free-food'].every(id=>got.items?.[id]===1&&farm.friendGift.items?.[id]===1&&
              Number.isSafeInteger(got.stock?.[id])&&got.stock[id]>0&&got.stock[id]===home.supplies?.stock?.[id]))
          throw Error('友谊礼包回执未核实，请刷新确认');
      }
      if(action==='princeGift'&&!prince?.verifiedGift(result,body))throw Error('礼包回执未确认，正在核对仓库');
      if(action==='princeEgg'&&!prince?.verifiedEgg(result,body))throw Error('兑换回执未确认，正在核对仓库');
      if(action==='greenHat'&&!green?.verified(result,body))throw Error('帽子的回执还没核实，请核对原收据。');
      if((action==='deerSeed'||action==='deerDays')&&!deer?.verified(action,result,body))throw Error('小屋回执还未核实，请核对原收据。');
      if(action==='fortuneBag'&&!fortune?.verified(result,body))throw Error('没有核对到福袋回执，正在刷新记录。');
      if(action==='talentSeed'&&!garden?.verified(result,body))throw Error('达人种子回执有变化，正在核对记录。');
      if(action==='pumpkinSeeds'&&!pumpkin?.verified(response,body))throw Error('南瓜篮回执还没核实，正在重新查看仓库。');
      if(action==='princeSeeds'&&!prince?.verified(result,body))throw Error('种子回执未确认，正在核对仓库');
      if(studying&&!center?.verified(action,result,body))throw Error('培育中心回执未核实，正在重读农场。');
      if(pollen&&!pollen.verified(action,result,body))throw Error(['startStarStudy','exchangeStarSeeds'].includes(action)?'满天星回执未核实，正在更新农场':'蝴蝶之家回执未核实，请刷新查看');
      if(action==='buy'&&!seedPurchaseValid(response,body))throw Error('种子购买回执暂时无法确认，请核对仓库');
      if(jar&&!sowConfirmed(response,body))throw Error('正在核对播种结果，请稍后再选种子');
      if(!jar&&action==='sow'&&body.seedId&&!multiPlantingValid(response,body))throw Error('多产种子回执暂时无法确认，请刷新核对');
      if(action==='buyWater'&&(result.waterPurchase?.requestId!==body.requestId||result.waterPurchase?.quantity!==body.quantity||result.waterPurchase?.cost!==body.quantity*number(waterRules.unitPrice)||result.waterPurchase?.id!==result.receiptId||!result.receiptId))throw Error('购水回执暂时无法确认，请用原数量重试');
      if(action==='collectSun'&&(result.sunPickup?.id!==body.dropId||result.sunPickup?.quantity!==1||!result.receiptId))throw Error('阳光拾取回执暂时无法确认，请刷新');
      if(visitingSun){
        const got=result.sunPickup,bag=result.viewerResources,suns=bag?.visitSun;
        if(!inFriendField()||body.server!==profile.server||!result.receiptId||typeof result.replayed!=='boolean'||
           !landing||got?.id!==body.dropId||got.owner!==body.owner||got.server!==body.server||got.quantity!==1||
           result.farm?.owner?.account!==actor||result.targetFarm?.owner?.account!==owner||bag?.sun!==result.farm.sun||
           !Number.isSafeInteger(bag?.sun)||bag.sun<0||bag.sun>99||suns?.owner!==owner||suns.server!==body.server||
           !Array.isArray(suns.drops)||suns.drops.some(item=>item.id===body.dropId))
          throw Error('访友拾取回执还没核实，正在重读农场。');
      }
      if(action==='claimTask'){
        const expected=tasks().concat(challenges()).find(task=>task.id===body.taskId&&task.canClaim)?.reward;
        const settled=[response.farm.tasks,response.farm.challengeTasks].some(list=>
          Array.isArray(list)&&list.some(t=>t.id===body.taskId&&t.status==='claimed'&&!t.canClaim));
        if(result.taskId!==body.taskId||!result.receiptId||!expected||!settled||result.reward?.xp!==expected.xp||result.reward?.coins!==expected.coins)
          throw Error('任务领取回执暂时无法确认，请刷新');
      }
      if(action==='openPlot'){
        const opened=result.farm.plots?.[body.plot],receipt=result.expansion;
        if(!result.receiptId||!receipt||receipt.plot!==body.plot||receipt.bed!==body.bed||receipt.cost!==farm.nextPlot?.cost||
          !opened?.unlocked||opened.id!==body.plot||opened.bed!==body.bed)throw Error('开地结果尚未确认，正在核对农场');
      }
      if(action==='boost'&&!boostReceiptValid(result,body))throw Error('魔晶增产回执暂时无法确认，请重试核对');
      if(action==='breed'&&!breedReceiptValid(result,body))throw Error('培育回执暂时无法确认，请核对此次培育');
      if(action==='harvest'&&!harvestReceiptValid(result,body,harvestPlot)){
        // A different window may have changed or collected this planting.
        // Keep controls busy while checking the authoritative current farm.
        checkingHarvest=true;message('正在核对收获回执，请稍候');
        const checked=await root.BoxAPI.request('/api/farm',{adoptProfile:false});
        if(!contextValid(token,actor,owner))return false;
        if(!checked.farm||!responseMatches(checked,actor,owner))throw Error('农场归属已变化');
        accept(checked,true);message('收获结果已核对，请查看仓库');return true;
      }
      // 原请求可能从未送达。核对仅接纳服务端查到的旧单，不能视为又一次同价出售。
      if((action==='sell'||action==='sellAll')&&body.checkOnly&&
         (result.checkOnly!==true||result.replayed!==true))throw Error('未核实原单，请稍后再查。');
      if(action==='sell'){
        if(!soldItemValid(result,body))throw Error('出售回执暂时无法确认，请核对上笔');
        itemTickets.delete(saleKey());
        if(drawer&&drawerTab==='produce')soldSlots.add(body.cropId);
      }
      if(action==='sellAll'&&!saleReceiptValid(result,body))throw Error('全部出售回执暂时无法确认，请重试核对');
      if(studying)center.settled(result);
      if(action==='breed')clearBreedTicket(body);
      if(jar&&jar===seedCarry)spentSeeds.add(jar.id);
      if(trading)yam.done(result);
      accept(response,true);
      const row=['buy','sow'].includes(action)?knownSeed(body.seedId||body.cropId):knownCrop(body.cropId||result.cropId),name=row?.name||'作物';
      const text=action==='boost'&&result.replayed?'原单 · 第 '+(body.plot+1)+' 盆，增产 +'+result.boost.addedBonus+'，没有再次扣晶。':result.message||({buy:'买好了'+name+'种子',sow:'种下了'+name,water:'浇水完成，作物正在成长',sun:'洒下了阳光，作物正在成长',harvest:'收获完成，农产品已收入仓库',sell:'出售完成，盒币已到账'})[action];
      if(action==='claimTask'){
        if(modal?.dataset.mode==='tasks'&&selectedTaskId===body.taskId)closeModal();
        if(!result.replayed)showPayout(result.reward);
      }else if(saving){
        if(result.replayed)message(result.savedDrop.quantity?'已核对原单，没有再加水。':'上次已帮忙关好水龙头。');
        else{
          if(result.savedDrop.quantity)floatAt([835,205],['我的水 +1']);
          message(text);
        }
      }else if(helping){
        if(result.replayed)message('已核对原收据，没有重复照料。');
        else{
          effect={plot:body.plot,action:helping};
          if(!modal)floatPlot(priorPlant,[helping==='water'?'我的水 -1':'我的阳光 -1','魔法水晶 +1']);
          message(text);
        }
      }else if(action==='friendGift'){
        showVisitReward(result.friendGift);
      }else if((action==='collectSun'||visitingSun)&&landing&&!result.replayed){
        floatAt([landing.x,landing.y],['阳光 +1']);
      }else if(action==='harvest'){
        if(result.replayed)message('已核对原收据，没有重复入库或记分。');
        else{
          const picked=result.harvest;
          const lines=[(result.fortuneProduce?.fruit||knownCrop(picked.cropId)?.name||'作物')+' +'+picked.quantity,(picked.mayDay?'双倍经验 +':'农场经验 +')+picked.xp];
          if(result.greenLeaf)lines.push('小绿叶 +1');
          if(result.sports)lines.push('快乐之心 +'+result.sports.amount);
          floatPlot(harvestPlot,lines,true);
          if(result.summer){
            const {stars,lit,amount}=result.summer;
            layer.querySelector('.farm-summer-earned')?.remove();
            const note=make('div','farm-summer-earned','头绳 +'+amount+' · '+(lit?'点亮第 '+stars+' 颗星':'活跃星 '+stars+'/30'));
            note.setAttribute('role','status');layer.append(note);setTimeout(()=>note.remove(),3200);
          }
        }
      }else if((action==='sun'||action==='water')&&result.receiptId&&result.care?.kind===action&&
        result.care.plot===body.plot&&result.care.cropId===priorPlant?.cropId){
        const lines=[action==='sun'?'阳光 -1':'水 -1'];
        if(result.farm.magicCrystals===previousCrystals+1)lines.push('魔法水晶 +1');
        floatPlot(priorPlant,lines);
      }else if(!jar&&text&&(action!=='sell'||!itemDialog)&&!(studying&&advancedMode==='center'))message(text);
      if(action==='water'||action==='sun'||action==='boost'&&!result.replayed)effect={plot:body.plot,action};
      if(action==='boost')rememberRay(null);
      if(action==='sow'){
        if(!jar){selectedPlot=null;closeDrawer();}
        else{
          planted=true;
          if(jar===seedCarry&&!farm.plots.some(p=>p.unlocked&&!p.cropId&&p.sowRemaining!==0))cancelSeedCarry();
        }
      }
      if(action==='remove'||action==='slowButterfly'||(action==='openPlot'&&modal?.dataset.mode==='expand'))closeModal();
      if(action==='sell')showSoldItem(row,result);
      if(action==='sellAll'){saleTickets.delete(saleKey());closeModal();showDrawer('produce');}
      if(action==='buyWater'){waterTickets.delete(actor+':'+body.quantity);if(progressMode==='water')closeModal();}
      return action==='buy'?(response.purchase||true):true;
    }catch(error){if(contextValid(token,actor,owner)){
      // 另一窗口可能已用完今天的次数。重读好友农场时先拦住同一笔放飞。
      if(action==='butterfly'&&!ownFarm()&&error.code==='BUTTERFLY_DAILY_LIMIT')
        viewerResources={...viewerResources,releasesLeft:0};
      if(action==='boost'){
        stopRay();
        if(error.code==='FARM_BOOST_REFRESH'||error.code==='BOOST_REQUEST_CONFLICT'||
           !body.check&&[400,403,409].includes(error.status))rememberRay(null);
      }
      if(trading)yam?.failed(error);
      if(studying)center?.failed(error.status);
      if(action==='pumpkinSeeds')pumpkin?.failed(body,error.status);
      if(action==='greenHat')green?.failed(body,error.status);
      if(action==='deerSeed'||action==='deerDays')deer?.failed(body,error.status);
      if(action==='fortuneBag')fortune?.failed(body,error.status);
      if(action==='talentSeed')garden?.failed(body,error.status);
      if((action==='sell'||action==='sellAll')&&body.checkOnly){
        if(error.status===409&&error.code==='FARM_SALE_NOT_FOUND'){
          (action==='sell'?itemTickets:saleTickets).delete(saleKey());
          // 关掉核单对话框，防止连点同一按钮把未成交的单子转成新的出售。
          closeModal();showDrawer('produce');
        }
      }else if(action==='sell'&&[400,403,404,409].includes(error.status)){
        itemTickets.delete(saleKey());
        if(itemDialog&&modal===itemDialog.screen)itemDialog.error=error.message||'出售失败，请重试';
      }
      if(action==='sellAll'&&!body.checkOnly&&[400,403,409].includes(error.status))saleTickets.delete(saleKey());if(action==='breed'&&[400,403,409].includes(error.status)){clearBreedTicket(body);if(String(error.code||'').includes('QUOTE')){crops=[];catalogTask=null;loadCatalog().then(()=>{if(active&&actor===actorAccount())renderAdvanced(true);}).catch(()=>{});}}message(action==='boost'&&pendingRay()?'结果待确认，请点上方魔晶核对原单。':
        action==='boost'&&body.check&&error.code==='FARM_BOOST_REFRESH'?'未查到原单，没有重新照射。':
        action==='summonButterfly'&&(!error.status||error.status>=500)?'召唤回执未核实，请在蝴蝶之家核对原单。':checkingHarvest?'收获结果暂未确认，请刷新农场核对':error.message||'操作失败，请重试',true);reconcile=trading||studying||!!helping||!!jar||!checkingHarvest&&(['claimTask','collectSun','boost','remove','harvest','sellAll','sell','openPlot','collectPollen','slowButterfly','butterfly','summonButterfly','openButterflySlot','talentSeed','fortuneBag','deerSeed','deerDays','greenHat','pumpkinSeeds','princeSeeds','princeEgg','princeGift','startStarStudy','exchangeStarSeeds','friendGift','closeWater','collectVisitSun'].includes(action)||['WATER_CAPACITY','INSUFFICIENT_FUNDS','FARM_PLANT_CHANGED','POLLEN_REQUIRED'].includes(error.code));}return false;}
    finally{
      if(meter){
        if(planted){meter.dataset.done='true';setTimeout(()=>meter.remove(),820);}
        else meter.remove();
      }
      if(jar&&jar===sowPending){sowPending=null;if(!planted)cancelSeedCarry();}
      if(contextValid(token,actor,owner)){
        busy=false;render();
        if(!farm||reconcile)refresh();
        if(effect)animateCare(effect.plot,effect.action);
      }else if(active&&actor===actorAccount()&&busy&&!farm){busy=false;render();refresh();}
    }
  }
  function seedActionAllowed(action,body){
    const row=knownSeed(body.seedId||body.cropId);if(!row||(action==='buy'?buyLevel(row):number(row.level))>number(farm?.level))return false;
    if(row.variant==='multi'?(String(body.seedId)!==String(row.id)||body.cropId!==undefined):(body.seedId!==undefined||String(body.cropId)!==String(row.cropId||row.id)))return false;
    if(action==='buy')return !row.researchOnly&&Number.isSafeInteger(row.seedPrice)&&row.seedPrice>=0&&Number.isSafeInteger(body.quantity)&&body.quantity>=1&&body.quantity<=99&&row.seedPrice*body.quantity<=number(profile.coins);
    const plot=farm?.plots?.find(plot=>plot.id===body.plot);
    return !!plot&&plot.unlocked===true&&!plot.cropId&&plot.sowRemaining!==0&&quantityOf('seeds',row.id)>0;
  }
  function seedPurchaseValid(result,body){
    const row=knownSeed(body.seedId||body.cropId),detail=result.purchase;
    const count=result.farm?.seeds?.[row?.id];
    if(!row||result.readOnly===true||!Number.isSafeInteger(count)||count<body.quantity)return false;
    // An old catalogue can come with an ordinary stock-only acknowledgement.
    // Keep that flow, without showing a receipt for an unverified order.
    if(!detail)return !shelves.length&&row.variant!=='multi'&&detail===undefined;
    return detail.seedId===body.seedId&&detail.cropId===(row.cropId||row.id)&&
      detail.quantity===body.quantity&&detail.cost===row.seedPrice*body.quantity;
  }
  function multiPlantingValid(result,body){
    const row=knownSeed(body.seedId),detail=result.planting;
    if(row?.variant!=='multi'||body.cropId!==undefined||result.readOnly===true||
       detail?.seedId!==row.id||detail?.cropId!==row.cropId)return false;
    const plot=result.farm?.plots?.find(plot=>plot.id===body.plot),snapshot=plot?.growthRules;
    return detail.plot===body.plot&&Number.isSafeInteger(detail.plantedAt)&&detail.plantedAt>=0&&plot?.cropId===row.cropId&&plot.seedId===row.id&&plot.plantedAt===detail.plantedAt&&snapshot?.seedId===row.id&&snapshot.cropId===row.cropId&&snapshot.variant==='multi'&&snapshot.growthMs===row.growthMs&&snapshot.yield===row.yield&&snapshot.xp===row.xp;
  }
  // The July 19 farming guide permits repeated rays only on growing plants.
  // Re-read server time and the exact planting on each deliberate click.
  const RAY_TIP='连续点生长中的植株，每次 1 颗，失败也消耗。点别处收起。';
  const rayRules=rules=>rules?.requiresPlantIdentity===true&&rules.allowedOnMature===false&&rules.crystalCost===1;
  const samePlant=(a,b)=>!!a&&!!b&&a.id===b.id&&a.cropId===b.cropId&&a.plantedAt===b.plantedAt;
  const growing=(p,time=sourceTime())=>p?.unlocked===true&&p.ready===false&&typeof p.cropId==='string'&&
    !!p.cropId&&Number.isSafeInteger(p.plantedAt)&&p.plantedAt>=0&&p.plantedAt<=time&&
    Number.isSafeInteger(p.readyAt)&&time<p.readyAt;
  const rayEnabled=p=>rayRules(farm?.boostRules)&&growing(p)&&p.canBoost===true&&
    number(farm.magicCrystals)>0&&number(p.boostAttempts)<number(p.boostMaxAttempts??farm.boostRules.maxAttempts)&&
    number(p.boostBonus)<number(p.boostMaxBonus??farm.boostRules.maxBonus);
  function syncTool(){
    if(!layer)return;
    layer.dataset.tool=selectedTool;
    const crystal=header?.querySelector('.farm-crystals');
    if(crystal&&ownFarm()&&farm?.boostRules)crystal.setAttribute('aria-pressed',String(selectedTool==='boost'));
  }
  function stopRay(){
    if(selectedTool!=='boost')return false;
    const notice=layer?.querySelector('.farm-notice');
    if(notice?.textContent===RAY_TIP)notice.hidden=true;
    selectedTool='';syncTool();return true;
  }
  function rayOrder(ticket){
    const {plot,cropId,plantedAt,requestId}=ticket;
    return {plot,cropId,plantedAt,requestId};
  }
  // A lost response can be checked from the crystal even after replanting.
  // No balance or growth state is restored from the browser.
  function pendingRay(){
    const actor=actorAccount();
    if(!actor||!ownFarm()||actor!==viewOwner())return null;
    if(!boostTickets.has(actor)){
      let saved=null;
      try{saved=JSON.parse(root.sessionStorage?.getItem('box.farm.ray:'+actor)||'null');}catch{}
      if(!Number.isInteger(saved?.plot)||saved.plot<0||typeof saved.cropId!=='string'||!saved.cropId||
        !Number.isSafeInteger(saved.plantedAt)||saved.plantedAt<0||!Number.isSafeInteger(saved.maxAttempts)||
        !Number.isSafeInteger(saved.maxBonus)||typeof saved.requestId!=='string'||!/^[A-Za-z0-9_-]{8,80}$/.test(saved.requestId))saved=null;
      boostTickets.set(actor,saved);
    }
    return boostTickets.get(actor);
  }
  function rememberRay(ticket){
    const actor=actorAccount(),key='box.farm.ray:'+actor;
    boostTickets.set(actor,ticket);
    try{if(ticket)root.sessionStorage?.setItem(key,JSON.stringify(ticket));else root.sessionStorage?.removeItem(key);}catch{}
  }
  function boostTicket(plot){
    const t=pendingRay();
    return t&&t.plot===plot.id&&plot.cropId===t.cropId&&plot.plantedAt===t.plantedAt?t:null;
  }
  function boostReceiptValid(result,body){
    const ticket=pendingRay(),b=result.boost,time=result.serverTime;
    if(!ticket||ticket.requestId!==body.requestId||ticket.cropId!==body.cropId||
      ticket.plantedAt!==body.plantedAt||ticket.plot!==body.plot||
      !rayRules(result.farm?.boostRules)||!Number.isSafeInteger(time)||time<ticket.plantedAt||
      result.profile?.account!==actorAccount()||String(result.profile.server??'')!==seedServer()||
      result.farm?.owner?.account!==actorAccount()||result.readOnly===true||
      !Number.isSafeInteger(result.farm.magicCrystals)||result.farm.magicCrystals<0||
      typeof result.replayed!=='boolean'||body.check&&!result.replayed||
      typeof result.receiptId!=='string'||!/^[a-f0-9-]{36}$/i.test(result.receiptId)||
      result.requestId!==body.requestId||b?.plot!==body.plot||b.cropId!==body.cropId||b.plantedAt!==body.plantedAt||
      typeof b.success!=='boolean'||b.crystalCost!==1||b.crystalDelta!==-1||
      !Number.isInteger(b.attempts)||b.attempts<1||b.attempts>ticket.maxAttempts||
      !Number.isInteger(b.totalBonus)||b.totalBonus<0||b.totalBonus>ticket.maxBonus||
      !Number.isInteger(b.addedBonus)||!Number.isInteger(b.rolledBonus)||b.addedBonus<0||
      b.addedBonus>b.rolledBonus||b.addedBonus>b.totalBonus||
      (b.success?!(ticket.maxBonus===1?[1]:[1,2,3,5]).includes(b.rolledBonus)||!b.addedBonus:b.rolledBonus!==0||b.addedBonus!==0))return false;
    if(result.replayed)return true;
    const plant=result.farm.plots?.find(p=>p.id===body.plot);
    return growing(plant,time)&&plant.cropId===b.cropId&&plant.plantedAt===b.plantedAt&&
      plant.boostBonus===b.totalBonus&&plant.boostAttempts===b.attempts;
  }
  function checkRay(ticket){
    if(!active||busy||!ticket||pendingRay()!==ticket||!rayRules(farm?.boostRules))return false;
    stopRay();
    return act('boost',{...rayOrder(ticket),check:true});
  }
  function boostPlant(original){
    if(!active||busy||!ownFarm()||actorAccount()!==viewOwner())return false;
    const plot=farm?.plots?.find(p=>p.id===original.id);
    if(!samePlant(plot,original)||!rayRules(farm?.boostRules)||!growing(plot)){
      stopRay();message('作物或时间已变，请重新查看。');refresh();return false;
    }
    if(pendingRay()){stopRay();message('请先点上方魔晶核对原单。');return false;}
    if(!rayEnabled(plot)){message(number(farm.magicCrystals)<1?'魔法水晶不足':'这株作物暂时不能增产');return false;}
    const requestId=waterRequestId();
    if(!requestId){message('暂时无法确认增产，请重新打开页面',true);return false;}
    const ticket={plot:plot.id,cropId:plot.cropId,plantedAt:plot.plantedAt,requestId,
      maxAttempts:number(plot.boostMaxAttempts??farm.boostRules.maxAttempts),
      maxBonus:number(plot.boostMaxBonus??farm.boostRules.maxBonus)};
    rememberRay(ticket);
    return act('boost',rayOrder(ticket));
  }
  function boostHint(plot){
    if(!rayRules(farm.boostRules))return '请刷新农场，再查看魔晶照射。';
    if(boostTicket(plot))return '原单待核对，只查结果，不会再扣水晶。';
    if(pendingRay())return '先点上方魔晶核对原单。';
    if(plot.ready)return '成熟后不能照射，已有加产保留。';
    if(!growing(plot))return '正在核对成熟时间，已暂停照射。';
    if(!number(farm.magicCrystals))return '魔法水晶不足。';
    if(!rayEnabled(plot))return '这株作物暂时不能再增产。';
    return '每次 1 颗，失败也会消耗。概率和上限为本机规则。';
  }
  function remaining(plot){return Math.max(0,number(plot.readyAt)-sourceTime());}
  function timeText(ms){const seconds=Math.max(0,Math.ceil(ms/1000));if(seconds>=3600)return Math.floor(seconds/3600)+'小时'+Math.ceil(seconds%3600/60)+'分';if(seconds>=60)return Math.floor(seconds/60)+'分'+seconds%60+'秒';return seconds+'秒';}
  function sowHint(plot){return Number.isSafeInteger(plot?.sowRemaining)?' · 今日剩余播种 '+plot.sowRemaining+' 次':'';}
  function plotName(plot){const row=knownSeed(plot.seedId||plot.cropId)||knownCrop(plot.cropId);return (plot.cropId?(row?.name||'作物')+(plot.ready?' · 可以收获':' · '+timeText(remaining(plot))):'第'+(number(plot.id)+1)+'块田地 · '+(plot.sowRemaining===0?'已冻结':'点击播种'))+sowHint(plot);}
  function hideTip(){if(tip){tip.hidden=true;delete tip.dataset.tipPlot;delete tip.dataset.style;}}
  function clockProgress(plot){
    const length=Math.max(1,number(plot.readyAt)-number(plot.plantedAt));
    return plot.ready?100:Math.max(0,Math.min(99,Math.floor(100-100*remaining(plot)/length)));
  }
  function harvestAmount(plot){
    const r=plot.growthRules||{};
    return number(r.yield??plot.baseYield??knownCrop(plot.cropId)?.yield)+number(plot.boostBonus)+number(plot.foodBonus)+
      (plot.watered?number(r.careWaterYieldBonus??r.careYieldBonus):0)+(plot.sunned?number(r.careSunYieldBonus??r.careYieldBonus):0);
  }
  function showTip(plot){
    if(!tip||modal||seedCarry||busy)return;
    const [x,y]=bedPosition(plot)||BEDS[0];
    tip.replaceChildren();tip.dataset.tipPlot=String(plot.id);
    const rows=plot.cropId&&!plot.ready?140:73,limit=drawer?406:546;
    const above=y+32+rows>limit,top=above?Math.max(58,y-rows-62):y+32;
    tip.style.left=Math.max(10,Math.min(800,x-101))+'px';tip.style.top=top+'px';
    tip.dataset.style=above?'above':'below';tip.hidden=false;
    if(!plot.cropId){
      tip.append(make('strong','','第 '+(number(plot.id)+1)+' 块种植盆'));
      if(plot.sowRemaining===0&&ownFarm()){tip.append(make('p','','已冻结 · 免费营养剂可恢复 1 次播种'));return;}
      tip.append(make('p','',Number.isSafeInteger(plot.sowRemaining)?'今日还能播种 '+plot.sowRemaining+' 次':ownFarm()?'点击选择种子':'空田地'));return;
    }
    const row=knownSeed(plot.seedId||plot.cropId)||knownCrop(plot.cropId);
    tip.append(make('strong','',(row?.name||'作物')+(plot.riceLegacy?' · 旧株每份 5 盒币':'')));
    const actual=harvestAmount(plot);
    if(plot.ready){
      const status=make('p','','已成熟　产量：');status.append(make('b','',row?.fortune?actual+' 至 '+(actual+2):actual));tip.append(status);
      if(mayDayLabel()==='×2'&&Number.isSafeInteger(plot.growthRules?.xp)){
        const forecast=make('p','farm-may-forecast','五一双倍经验 ');
        forecast.append(make('b','',plot.growthRules.xp*2));tip.append(forecast);
      }
      return;
    }
    const expected=plot.expectedYield??plot.growthRules?.expectedYield??plot.baseYield??plot.growthRules?.yield??row?.yield;
    const delta=actual-number(expected);
    const stage=['幼苗阶段','长叶子阶段','结果阶段'][Math.min(2,sourceCropStage(plot))];
    const status=make('p','','预计产量: '+(row?.fortune?'1 至 3':expected??'—')+'　增产: ');
    const bonus=make('b','',expected==null?'—':(delta>0?'+':'')+delta);
    if(delta<0)bonus.className='farm-tip-loss';status.append(bonus);
    const meter=make('div','farm-tip-meter'),fill=make('i');fill.style.width=clockProgress(plot)+'%';meter.append(fill);
    const left=remaining(plot),label=left>=60000?Math.ceil(left/60000)+'分钟':timeText(left);
    tip.append(make('p','',stage),status,meter,make('p','',left?'距离成熟还有'+label:'正在确认成熟状态…'));
  }
  function floatPlot(plot,lines,glow=false){
    floatAt(bedPosition(plot),lines,glow?plot:null);
  }
  function floatAt(pos,lines,plot=null){
    if(!layer||!pos||!lines.length)return;
    const wave=make('div','farm-pick-burst');wave.style.left=pos[0]+'px';wave.style.top=pos[1]+'px';
    wave.setAttribute('role','status');
    if(plot){
      wave.append(make('i','farm-pick-glow'));
      for(let i=0;i<5;i++){
        const sprite=cropPicture(knownCrop(plot.cropId),2,'farm-plant');
        sprite.style.left=(-50+i*18)+'px';sprite.style.top=(-46+Math.abs(i-2)*6)+'px';
        sprite.style.animationDelay=(.05*i)+'s';wave.append(sprite);
      }
    }
    // Leave the toolbar clear above the top two beds when a third line appears.
    const shift=lines.length>2&&pos[1]<215?Math.max(0,353-pos[0]):0;
    if(plot){
      // Nearby beds share the same space above the soil. Keep the fruit
      // flying but let the latest harvest own the overlapping text.
      const x=pos[0]+shift;
      for(const old of layer.querySelectorAll('.farm-pick-burst')){
        if(Math.abs(Number(old.dataset.harvestX)-x)<166&&Math.abs(parseFloat(old.style.top)-pos[1])<122)
          old.querySelectorAll('.farm-pick-number').forEach(label=>label.remove());
      }
      wave.dataset.harvestX=String(x);
    }
    lines.forEach((line,i)=>{
      const label=make('b','farm-pick-number',line);
      label.style.left=shift+'px';label.style.top=(-60-i*25)+'px';wave.append(label);
    });
    layer.append(wave);setTimeout(()=>wave.remove(),1550);
  }
  function quickPlot(plot,action){
    const current=farm?.plots.find(row=>row.id===plot.id);
    if(!current||busy||!active||!ownFarm()||modal||!plot.cropId||current.cropId!==plot.cropId||current.plantedAt!==plot.plantedAt)return;
    // The explicit harvest, water and sun marks must not fire a crystal ray.
    stopRay();
    if(selectedTool||seedCarry||supplies?.carried){clickPlot(current);return;}
    if(action==='harvest'?!current.ready:current.ready||!(action==='water'?current.needsWater:current.needsSun))return;
    if(action==='water'&&number(farm.water)<1){showWater();return;}
    if(action==='sun'&&number(farm.sun)<1){message('阳光用完了，找找地上掉落的阳光吧');return;}
    hideTip();cancelSunWalk();root.BoxGame?.stop?.();
    act(action,{plot:current.id,cropId:current.cropId,plantedAt:current.plantedAt});
  }
  function quickMark(plot,action,position,row){
    const verb=action==='harvest'?'收获':action==='water'?'浇水':'播撒阳光';
    const helping=!ownFarm();
    const control=button('farm-quick-mark farm-quick-'+action,'第 '+(plot.id+1)+' 盆'+row.name+(helping?'，查看如何帮忙':'，点击')+verb,()=>{
      if(!control.isConnected||control.parentNode!==field)return;
      if(!helping){quickPlot(plot,action);return;}
      const current=farm?.plots?.find(row=>row.id===plot.id);
      if(active&&!busy&&!modal&&canTend(current)&&current.cropId===plot.cropId&&
         current.plantedAt===plot.plantedAt)clickPlot(current);
    });
    // Keep markers below avatars. They are siblings, not nested buttons or
    // square overlays covering neighbouring rhombi.
    const [x,y]=position,both=plot.needsWater&&plot.needsSun;
    // A plot two rows back is almost directly behind this one. Keep its
    // fruit clickable; put this marker in the gap on the other side.
    const behind=farm.plots.find(other=>{
      if(!other.cropId||!other.unlocked)return false;
      const [bx,by]=bedPosition(other)||[];
      return Math.abs(x-bx)<48&&y-by>=60&&y-by<=85;
    });
    const size=behind&&both?30:38;
    const offset=behind?(x>=bedPosition(behind)[0]?32:-32):0;
    const gap=both?(action==='water'?-1:1)*(size/2):0;
    control.style.width=control.style.height=size+'px';
    control.style.left=(x+offset+gap-size/2)+'px';
    control.style.top=Math.max(52,y-(plot.ready?107:88)-size/2)+'px';
    control.style.zIndex=String(500+plot.id);
    control.disabled=busy;control.dataset.plotId=String(plot.id);
    control.addEventListener('pointerenter',()=>showTip(plot));control.addEventListener('pointerleave',hideTip);
    control.addEventListener('focus',()=>showTip(plot));control.addEventListener('blur',hideTip);
    field.append(control);
  }
  function mayDayLabel(){
    const offer=farm?.mayDay,now=sourceTime();
    if(!offer||!ownFarm()||now<offer.day||now>=offer.day+86400000||!Array.isArray(offer.windows))return '';
    return offer.windows.some(w=>now>=w.start&&now<w.end)?'×2':'五一';
  }
  function renderHeader(){
    if(!header)return;
    const festival=mayDayLabel();
    const visiting=inFriendField(),pocket=visiting?viewerResources:farm;
    const check=!busy&&rayRules(farm?.boostRules)&&pendingRay();
    const signature=JSON.stringify([!!farm?.boostRules,rayRules(farm?.boostRules),check?.requestId,festival,ownerName(),farm?.level,farm?.xp,visiting,pocket?.water,pocket?.sun,pocket?.magicCrystals,farm?.nextLevelXp,farm?.levelStartXp,busy,ownFarm()]);
    if(headerSignature===signature)return;headerSignature=signature;
    header.replaceChildren();header.append(make('span','farm-owner',ownerName()+'的农场'));
    if(!farm){header.append(make('span','farm-loading','正在读取农场…'));return;}
    header.append(make('span','farm-level','农场 LV '+number(farm.level)));
    const progress=make(festival?'button':'div','farm-xp');
    // 原片第 2 集 24:31–26:11，农场六级条内数字 1 → 7 → 13 → 18。
    // 只切换等级内的读数。满级或没有完整门槛的旧数据仍显示总经验。
    const sum=number(farm.xp),floor=number(farm.levelStartXp),goalXp=number(farm.nextLevelXp);
    const within=floor>0&&sum>=floor&&goalXp>sum;
    const label=within?'本级经验 '+(sum-floor)+' / '+(goalXp-floor)+'，累计经验 '+sum:'经验 '+sum;
    progress.setAttribute('aria-label',label+(festival?'，查看五一双倍时段':''));
    const value=make('span','farm-xp-value',within?sum-floor:sum);
    const goal=number(farm.nextLevelXp),start=number(farm.levelStartXp),fill=make('i','farm-xp-fill');
    fill.style.width=(goal>start?Math.max(0,Math.min(100,(number(farm.xp)-start)/(goal-start)*100)):100)+'%';
    progress.title=within?label:'农场经验 '+sum+(goal?' / '+goal:'');
    progress.append(fill,value);
    if(festival){
      const schedule='五一重温 · 4月25日—5月1日，北京时间 13—16 点、18—20 点收获经验翻倍。';
      progress.type='button';progress.title+=' · '+schedule;
      progress.append(make('b','farm-may-sign',festival));
      progress.dataset.double=String(festival==='×2');
      progress.addEventListener('click',()=>{if(!busy&&ownFarm()&&mayDayLabel())message(schedule);});
    }
    header.append(progress);
    const water=button('farm-resource farm-water',visiting?'我的水 '+pocket.water:'水 '+number(pocket.water)+'，点击购买清水',showWater);
    water.append(make('span','farm-water-icon'),make('span','',number(pocket.water)));water.disabled=busy||!ownFarm();
    const sun=button('farm-resource farm-sun',visiting?'我的阳光 '+pocket.sun:'阳光 '+number(pocket.sun)+'，点击选择阳光工具',()=>selectTool('sun'));
    sun.append(make('span','farm-sun-icon'),make('span','',number(pocket.sun)));sun.disabled=busy||!ownFarm();header.append(sun,water);
    const crystal=button('farm-crystals',visiting?'我的魔法水晶 '+pocket.magicCrystals:
      check?'核对第 '+(check.plot+1)+' 盆的魔晶原单':'魔法水晶 '+number(pocket.magicCrystals)+'，选择魔晶增产工具',()=>{
      if(!active||busy||!ownFarm()||crystal.parentNode!==header)return;
      if(check){checkRay(check);return;}
      if(farm.boostRules)selectTool('boost');else showStudy();
    });
    crystal.dataset.check=String(!!check);
    crystal.append(make('span','farm-gem-icon'),make('span','',number(pocket.magicCrystals)));
    crystal.disabled=busy||!ownFarm();crystal.dataset.long=String(pocket.magicCrystals>=10000);header.append(crystal);syncTool();
    if(!ownFarm())header.append(make('span','farm-visitor',visiting?'拜访中 · 我的阳光、水和水晶':'正在拜访'));
  }
  function renderPlots(){
    if(!field)return;
    const signature=JSON.stringify([viewOwner(),ownFarm(),inFriendField(),farm?.nextPlot,(farm?.plots||[]).map(plot=>[plot.id,plot.bed,plot.unlocked,plot.sowRemaining,plot.cropId,plot.seedId,plot.plantedAt,plot.readyAt,plot.boostBonus,plot.foodBonus,plot.stage,plot.ready,plot.watered,plot.sunned,plot.needsWater,plot.needsSun,SOURCE_CROPS.has(String(plot.cropId))?sourceCropStage(plot):null]),busy]);
    if(plotSignature===signature)return;plotSignature=signature;
    field.replaceChildren();
    if(farm?.nextPlot&&ownFarm()){
      const used=new Set(farm.plots.filter(plot=>plot.unlocked).map(plot=>plot.bed??plot.id));
      BEDS.forEach(([x,y],bed)=>{
        if(used.has(bed))return;
        const control=button('farm-free-bed','在第 '+(bed+1)+' 块草地开启种植盆',()=>{
          if(!control.isConnected||control.parentNode!==field||busy)return;
          if(stopRay()){message('已收起射线。再次点击可查看开盆条件。');return;}
          if(seedCarry){message('请选择已开启的空田地播种');return;}
          showExpansion(bed);
        });
        control.disabled=busy;control.dataset.bed=String(bed);
        control.style.left=(x-85)+'px';control.style.top=(y-35)+'px';field.append(control);
      });
    }
    for(const plot of farm?.plots||[]){
      if(!plot.unlocked)continue;
      const position=bedPosition(plot);if(!position)continue;
      const control=button('farm-plot',plotName(plot),event=>{
        if(!control.isConnected||control.parentNode!==field)return;
        const current=farm?.plots?.find(p=>p.id===plot.id);if(!current)return;
        // The soil still opens the details / crystal controls. Only a direct
        // click on ripe fruit (or on the separate star) picks it immediately.
        if(selectedTool==='boost'&&event?.target===control.querySelector('.farm-bed-image'))stopRay();
        if(current.ready&&selectedTool!=='boost'&&ownFarm()&&event?.target===control.querySelector('.farm-plant-hit'))quickPlot(current,'harvest');
        else clickPlot(current);
      });
      control.dataset.plot=String(plot.id);control.dataset.ready=String(!!plot.ready);control.style.left=(position[0]-84)+'px';control.style.top=(position[1]-43)+'px';control.style.zIndex=String(Math.round(position[1]));
      control.disabled=busy;control.append(make('span','farm-bed-image'));
      if(!plot.cropId&&plot.sowRemaining===0){
        control.classList.add('farm-frozen');
        control.append(make('span','farm-frozen-label','已冻结'));
      }
      if(plot.cropId){
        const row=knownCrop(plot.cropId);control.append(cropPicture(row,plot.stage,'farm-plant',sourceCropStage(plot)),make('span','farm-plant-hit'));
        if(plot.ready&&ownFarm()&&row)quickMark(plot,'harvest',position,row);
        else if(!plot.ready&&(plot.needsWater||plot.needsSun)){
          const needs=make('span','farm-needs-care');
          for(const action of ['water','sun']){
            if(!(action==='water'?plot.needsWater:plot.needsSun))continue;
            needs.append(make('span','',action==='water'?'需要浇水':'需要阳光'));
            if(row&&(ownFarm()||canTend(plot)))quickMark(plot,action,position,row);
          }
          control.append(needs);
        }
      }
      control.addEventListener('pointerenter',()=>showTip(farm.plots.find(p=>p.id===plot.id)||plot));control.addEventListener('pointerleave',hideTip);control.addEventListener('focus',()=>showTip(farm.plots.find(p=>p.id===plot.id)||plot));control.addEventListener('blur',hideTip);field.append(control);
    }
  }
  function modalSignature(plot){return [plot.plantedAt,plot.readyAt,rayRules(farm?.boostRules),pendingRay()?.requestId,canTend(plot),viewerResources.sun,viewerResources.water,viewerResources.magicCrystals,plot.cropId,plot.stage,sourceCropStage(plot),plot.ready,plot.watered,plot.sunned,plot.needsWater,plot.needsSun,plot.boostBonus,plot.foodBonus,plot.boostAttempts,plot.canBoost,farm?.magicCrystals,busy,ownFarm()].join('|');}
  function render(){
    if(!layer)return;relinkVisit();supplies?.landscape();renderHeader();renderPlots();renderFeatures();renderSunDrops();renderTaskBadges();if(drawer)renderDrawer();
    if(modal&&modal.dataset.mode==='market')renderMarket();
    else if(modal&&modal.dataset.mode==='purchase')renderPurchase();
    else if(modal&&modal.dataset.mode==='plant'){const plot=(farm?.plots||[]).find(row=>String(row.id)===modal.dataset.plot);if(!plot?.cropId)closeModal();else if(modal.dataset.signature!==modalSignature(plot))showPlant(plot);}
    else if(modal?.dataset.mode==='remove')renderRemove();
    else if(modal?.dataset.mode==='expand')renderExpansion();
    else if(modal?.dataset.mode==='saleAll')renderSaleAll();
    else if(modal?.dataset.mode==='saleItem'&&modal===itemDialog?.screen)itemDialog.paint();
    else if(modal&&advancedMode)renderAdvanced();
    else if(modal&&progressMode)renderProgress();
    supplies?.paint();
    updateTimers();
  }
  function studyTime(job){
    if(job.ready)return '培育完成，点击领取';
    const left=number(job.readyAt)-sourceTime();
    return left>0?'剩余 '+timeText(left):'正在确认';
  }
  function updateTimers(){
    if(!farm||!active)return;
    if(farm.mayDay||header?.querySelector('.farm-may-sign'))renderHeader();
    modal?.neighborsTick?.();
    supplies?.landscape();
    renderSunDrops();
    field?.querySelectorAll('.farm-plot').forEach(control=>{const plot=farm.plots.find(row=>String(row.id)===control.dataset.plot);if(plot)control.setAttribute('aria-label',plotName(plot));});
    if(tip&&!tip.hidden&&tip.dataset.tipPlot!==undefined){
      const current=farm.plots.find(row=>String(row.id)===tip.dataset.tipPlot);if(current)showTip(current);else hideTip();
    }
    if(modal){const id=number(modal.dataset.plot),plot=farm.plots.find(row=>number(row.id)===id);if(plot){const text=modal.querySelector('.farm-growing-time');if(text)text.textContent=plot.ready?'已经成熟，可以收获':remaining(plot)>0?'距离成熟 '+timeText(remaining(plot)):'正在确认成熟状态…';const fill=modal.querySelector('.farm-growth-fill');if(fill){const whole=Math.max(1,number(plot.readyAt)-number(plot.plantedAt));fill.style.width=Math.max(0,Math.min(100,100-remaining(plot)/whole*100))+'%';}}}
    if(modal?.dataset.mode==='plant'&&ownFarm()){
      const plant=farm.plots.find(p=>String(p.id)===modal.dataset.plot),button=modal.querySelector('.farm-boost');
      if(button&&plant&&!boostTicket(plant)&&!growing(plant)){
        button.disabled=true;
        const hint=modal.querySelector('.farm-boost-hint');if(hint)hint.textContent=boostHint(plant);
      }
    }
    if(farm.plots.some(plot=>plot.cropId&&!plot.ready&&remaining(plot)<=0)&&!busy)refresh();
    if(modal&&advancedMode==='pumpkin'&&sourceTime()>=farm.pumpkinBasket?.nextAt&&!busy)refresh();
    if(modal&&advancedMode==='prince'&&sourceTime()>=farm.prince?.nextAt&&!busy)refresh();
    if(modal&&advancedMode==='butterfly')pollen?.tick(modal);
    if(modal&&advancedMode==='center')center?.tick(modal);
    if(modal&&['study','star'].includes(advancedMode)&&farm.starStudy?.phase==='research'){
      const left=farm.starStudy.readyAt-sourceTime(),timer=modal.querySelector('.farm-star-countdown');
      if(timer)timer.textContent=left>0?'研发中 · '+timeText(left):'正在确认研发结果';
      if(left<=0&&!busy)refresh();
    }
    if(modal&&advancedMode==='study'){
      modal.querySelectorAll('[data-job]').forEach(control=>{const job=(farm.breeding||[]).find(row=>row.id===control.dataset.job);if(job){const timer=control.querySelector('.farm-study-time');if(timer)timer.textContent=studyTime(job);}});
      if((farm.breeding||[]).some(job=>!job.ready&&sourceTime()>=number(job.readyAt))&&!busy)refresh();
    }
  }
  function tasks(){return Array.isArray(farm?.tasks)?farm.tasks.map(task=>({...taskCatalog.find(item=>item.id===task.id),...task})):[];}
  function challenges(){return ownFarm()&&Array.isArray(farm?.challengeTasks)?farm.challengeTasks:[];}
  function boardTasks(){return challengeBoard?challenges():tasks();}
  function nextTask(list){return list.find(task=>task.canClaim)||list.find(task=>task.status==='active')||list[list.length-1];}
  function noticeKey(task){return 'box-farm-task-seen:'+actorAccount()+':'+seedServer()+':'+task.id;}
  function hasNoticed(task){
    const key=noticeKey(task);
    if(!noticedTasks.has(key)){
      try{if(root.sessionStorage?.getItem(key)==='1')noticedTasks.add(key);}catch{}
    }
    return noticedTasks.has(key);
  }
  function noticeTask(task){
    if(hasNoticed(task))return;
    const key=noticeKey(task);noticedTasks.add(key);
    try{root.sessionStorage?.setItem(key,'1');}catch{}
    renderTaskBadges();
  }
  function renderTaskBadges(){
    for(const [index,control] of taskBadges.entries()){
      const task=nextTask(index?challenges():tasks());
      control.hidden=index===1&&!task;
      if(index===1)layer.dataset.challenge=String(!control.hidden);
      control.disabled=busy||control.hidden;
      control.title=task?'农场任务 · '+task.name:'农场任务';
      control.dataset.mark=!ownFarm()||!task?'':task.canClaim?'ready':
        task.status==='active'&&!hasNoticed(task)?'new':'';
    }
  }
  function showPayout(reward){
    layer.querySelector('.farm-task-payout')?.remove();
    const payout=make('div','farm-task-payout');payout.setAttribute('role','status');
    for(const [type,value] of [['exp',reward.xp],['coin',reward.coins]]){
      const row=make('span','');row.append(make('b','farm-task-'+type+'-icon',type==='exp'?'农场经验':'盒币'),make('strong','','+'+value));
      payout.append(row);
    }
    layer.append(payout);setTimeout(()=>payout.remove(),1880);
  }
  function taskDescription(task){
    const crop=knownCrop(task.cropId)?.name||'作物',count=number(task.target);
    if(task.action==='sow')return (task.cropId==='22000001'?'刚来到了农场，你一定不知道要种什么好，那就先种':'已经种了4棵棉花，接下来再种')+count+'棵'+crop+'吧。';
    if(task.action==='harvest'&&task.goals?.length)return '快去收获'+task.goals.map(g=>number(g.target)+'棵已经成熟的'+(knownCrop(g.cropId)?.name||'作物')).join('和')+'吧。';
    if(task.action==='harvest')return '哇，刚种下的'+count+'棵'+crop+'终于成熟了，快点收获它们吧。';
    if(task.action==='collectSun')return count>1?'好温暖的太阳，快去拾取'+count+'个阳光吧。':'植物需要阳光的照耀，快去为你的植物收集1个阳光吧。';
    if(task.action==='buy'&&task.seedId)return '最近农场的市场里新上了多产土豆种子，快去买 '+count+' 瓶吧。';
    if(task.action==='buyWater')return '水可是很宝贵的资源。每个农场里都有一个水龙头，快去从那里购买1滴水吧。';
    if(task.action==='water')return '植物上的小水滴是在提醒你要给植物浇水啦，快点给需要的植物浇1次水吧。';
    if(task.action==='sun')return '植物上的小太阳是在提醒你要给植物晒太阳啦，快点给需要的植物晒1次太阳吧。';
    if(task.action==='collectCrystal')return '照料正在成长的植物，收集 '+count+' 个魔法水晶。';
    return '按照任务目标完成农场操作。';
  }
  function taskPicture(task){
    if(task.action==='buy'&&task.seedId){
      const seed=knownSeed(task.seedId);
      if(seed){
        const screen=modal,target=button('farm-task-picture farm-task-seed','去市场查看'+seed.name+'种子',()=>{
          if(!target.disabled&&screen===modal&&target.isConnected&&active&&ownFarm()&&!busy&&modal?.dataset.mode==='tasks'&&selectedTaskId===task.id)showMarket(task.seedId);
        });
        target.append(seedPicture(seed),seedPicture(seed));
        target.disabled=busy||!ownFarm()||task.status!=='active';
        return target;
      }
    }
    if(task.action==='buyWater')return make('span','farm-task-picture farm-advanced-icon farm-tap-icon');
    const image={sow:'task-sow',harvest:'task-harvest',collectSun:'farm-sun',collectCrystal:'task-crystals',water:'task-water',sun:'task-sun'}[task.action];
    if(!image&&task.cropId)return cropPicture(knownCrop(task.cropId),2,'farm-task-picture');
    const picture=make('span','farm-task-picture'+(task.action==='collectCrystal'?' farm-crystal-icon':''));
    picture.style.backgroundImage='url("'+ART+'field/'+(image||'task-badge')+'.svg")';
    return picture;
  }
  function taskGoal(task,goal){
    const paper=make('div','farm-task-paper'),crop=knownCrop(goal.cropId)?.name||'作物';
    const labels={sow:'播种'+crop,harvest:'收获'+crop,collectSun:'拾取阳光',buyWater:'购买水',water:'解除植物浇水的状态',
      sun:'解除植物晒太阳的状态',collectCrystal:'收集魔法水晶',buy:'购买'+(knownSeed(task.seedId)?.name||'多产土豆')+'种子'};
    const label=labels[task.action]||'完成任务';
    const progress=make('output','farm-task-progress',number(goal.current)+' / '+number(goal.target));
    progress.dataset.done=String(number(goal.target)>0&&number(goal.current)>=number(goal.target));
    progress.setAttribute('aria-label',label+' '+progress.textContent);
    paper.append(taskPicture(task),make('p','farm-task-target',label),progress);
    return paper;
  }
  function showTasks(secondary=false){
    if(!active||busy)return false;
    preparePanel();closeDrawer();advancedMode='';progressMode='tasks';
    challengeBoard=secondary===true&&challenges().length>0;
    selectedTaskId=nextTask(boardTasks())?.id||'';
    renderProgress(true);if(!farm)refresh();return true;
  }
  function waterLimit(){return Math.max(0,Math.min(number(waterRules.maxQuantity),number(waterRules.capacity)-number(farm?.water)));}
  function waterRetry(){return Number.isSafeInteger(waterQuantity)&&waterTickets.has(actorAccount()+':'+waterQuantity);}
  function validWaterQuantity(){return Number.isSafeInteger(waterQuantity)&&waterQuantity>=1&&waterQuantity<=number(waterRules.maxQuantity)&&(waterQuantity<=waterLimit()||waterRetry());}
  function waterCost(){return number(waterRules.unitPrice)*number(waterQuantity);}
  function showWater(){
    if(!active||busy)return false;
    if(!ownFarm()){message('请回自己的农场购买清水');return false;}
    preparePanel();closeDrawer();advancedMode='';progressMode='water';waterQuantity=Number([...waterTickets.keys()].find(key=>key.startsWith(actorAccount()+':'))?.split(':').pop()||1);renderProgress(true);if(!farm)refresh();return true;
  }
  function purchaseWater(){
    if(busy||!active||progressMode!=='water'||!ownFarm()||!farm||!validWaterQuantity()||number(waterRules.unitPrice)<1||(!waterRetry()&&waterCost()>number(profile.coins)))return;
    const key=actorAccount()+':'+waterQuantity;
    let requestId=waterTickets.get(key);
    if(!requestId){requestId=waterRequestId();if(!requestId){message('暂时无法确认购水，请重新打开页面',true);return;}waterTickets.set(key,requestId);}
    act('buyWater',{quantity:waterQuantity,requestId});
  }
  function waterRequestId(){
    if(typeof root.crypto?.randomUUID==='function')return root.crypto.randomUUID();
    // getRandomValues is also available on plain HTTP multiplayer origins.
    if(typeof root.crypto?.getRandomValues!=='function')return '';
    const bytes=root.crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
    const hex=[...bytes].map(value=>value.toString(16).padStart(2,'0')).join('');return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
  }
  function updateWaterControls(panel){
    const valid=validWaterQuantity(),cost=panel.querySelector('.farm-water-cost'),buy=panel.querySelector('.farm-water-buy');
    if(cost)cost.textContent=valid?'需要花费 '+waterCost()+' 盒币':waterLimit()<1?'清水储量已满':'请填写 1 至 '+waterLimit()+' 的整数';
    if(buy){buy.disabled=busy||!farm||!ownFarm()||!valid||number(waterRules.unitPrice)<1||(!waterRetry()&&waterCost()>number(profile.coins));buy.textContent=busy?'购买中…':waterRetry()?'重试确认':'购买';}
    const minus=panel.querySelector('.farm-water-minus'),plus=panel.querySelector('.farm-water-plus');
    if(minus)minus.disabled=busy||!valid||waterQuantity<=1;if(plus)plus.disabled=busy||!valid||waterQuantity>=waterLimit();
    const warning=panel.querySelector('.farm-water-warning');if(warning)warning.textContent=waterRetry()?'确认上一笔购水，不会重复扣款':waterLimit()<1?'清水已充足':valid&&waterCost()>number(profile.coins)?'盒币不足':'';
  }
  function renderProgress(force=false){
    if(!active||!progressMode)return;
    const mode=progressMode,signature=JSON.stringify([mode,challengeBoard,boardTasks(),selectedTaskId,waterQuantity,waterRules,farm?.water,profile.coins,busy,ownFarm()]);
    if(!force&&modal?.dataset.signature===signature)return;
    const panel=modalPanel(mode==='tasks'?'农场任务':'购买清水');modal.dataset.mode=mode;modal.dataset.signature=signature;
    panel.classList.add(mode==='tasks'?'farm-task-dialog':'farm-water-dialog');
    if(mode==='tasks'){
      const title=make('h2','farm-task-heading','农场任务');
      title.dataset.ink=title.textContent;title.setAttribute('aria-label',title.textContent);panel.append(title);
      const list=boardTasks();if(!list.length){panel.append(make('p','farm-task-description','正在读取农场任务…'));return;}
      const index=Math.max(0,list.findIndex(task=>task.id===selectedTaskId)),task=list[index];selectedTaskId=task.id;
      if(task.status==='active'&&ownFarm())noticeTask(task);
      panel.append(make('h3','farm-task-name',task.name),make('p','farm-task-description',taskDescription(task)));
      const targets=make('div','farm-task-targets');
      targets.dataset.multiple=String(task.goals?.length>1);
      for(const goal of task.goals?.length?task.goals:[task])targets.append(taskGoal(task,goal));
      panel.append(targets);
      const status=task.status==='locked'?'完成前一个任务后开启':task.status==='claimed'?'奖励已领取':task.status==='complete'?'已完成':task.canClaim?'任务已完成':'进行中';
      panel.append(make('p','farm-task-status',status),make('h3','farm-task-reward-title','任务奖励'));
      const rewards=make('div','farm-task-rewards');
      const rewardKnown=task.reward&&Number.isSafeInteger(task.reward.xp)&&Number.isSafeInteger(task.reward.coins);
      if(rewardKnown){
        const xp=make('span','farm-task-reward');xp.append(make('b','farm-task-exp-icon','EXP'),make('span','','× '+task.reward.xp));xp.setAttribute('aria-label','农场经验 '+task.reward.xp);
        const coins=make('span','farm-task-reward');coins.append(make('b','farm-task-coin-icon','币'),make('span','','× '+task.reward.coins));coins.setAttribute('aria-label','盒币 '+task.reward.coins);rewards.append(xp,coins);
      }else rewards.append(make('span','farm-task-reward-unknown','奖励尚未确认'));
      const screen=modal,valid=()=>active&&!busy&&screen===modal&&selectedTaskId===task.id;
      const finish=button('farm-confirm farm-task-claim','领取'+task.name+'任务奖励',()=>{
        if(valid()&&ownFarm()&&!finish.disabled)act('claimTask',{taskId:task.id});
      });
      finish.textContent=task.status==='claimed'?'已领取':task.status==='complete'?'已完成':'完成任务';
      finish.disabled=busy||!ownFarm()||task.status!=='ready'||!task.canClaim||!rewardKnown;
      function page(delta){
        const target=list[index+delta];
        if(valid()&&target){selectedTaskId=target.id;renderProgress(true);}
      }
      const pages=make('nav','farm-task-pages'),prev=button('farm-page-button','上一个农场任务',()=>page(-1)),next=button('farm-page-button','下一个农场任务',()=>page(1));
      prev.textContent='◀';next.textContent='▶';prev.disabled=busy||index===0;next.disabled=busy||index>=list.length-1;
      pages.append(prev,make('span','',index+1+' / '+list.length),next);
      panel.append(rewards,finish,pages);return;
    }
    panel.append(make('span','farm-water-preview farm-advanced-icon farm-tap-icon'));
    const counter=make('div','farm-water-counter');counter.append(make('label','farm-water-quantity-label','购买量：'));
    const minus=button('farm-water-minus','减少购水数量',()=>{waterQuantity=Math.max(1,waterQuantity-1);renderProgress(true);}),input=make('input','farm-water-input'),plus=button('farm-water-plus','增加购水数量',()=>{waterQuantity=Math.min(waterLimit(),waterQuantity+1);renderProgress(true);});
    input.type='number';input.min='1';input.max=String(Math.max(waterLimit(),waterRetry()?waterQuantity:0));input.step='1';input.inputMode='numeric';input.value=Number.isSafeInteger(waterQuantity)?String(waterQuantity):'';input.disabled=busy||(!waterRetry()&&waterLimit()<1);input.setAttribute('aria-label','购水数量');
    input.addEventListener('input',()=>{waterQuantity=/^[1-9]\d*$/.test(input.value)?Number(input.value):NaN;updateWaterControls(panel);});
    input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();event.stopPropagation();purchaseWater();}});
    counter.append(minus,input,plus);
    const purchase=button('farm-confirm farm-water-buy','确认购买清水',purchaseWater);purchase.textContent=busy?'购买中…':'购买';
    const visit=button('farm-confirm farm-water-go','打开好友列表，去好友农场关水龙头',()=>{closeModal();root.BoxSocial?.open?.();});visit.textContent='GO';visit.disabled=busy;
    panel.append(counter,make('p','farm-water-cost'),make('p','farm-water-warning'),purchase,make('p','farm-water-balance','水 '+number(farm?.water)+' / '+number(waterRules.capacity)+'　盒币 '+number(profile.coins)),make('p','farm-water-friend-note','去好友农场关闭漏水龙头'),visit);updateWaterControls(panel);
  }
  function cancelSunWalk(stop=true){
    const walking=!!sunWalk;sunWalk=null;sunWalkVersion++;clearTimeout(sunWalkTimer);sunWalkTimer=null;
    layer?.querySelector('.farm-sun-walking')?.remove();if(walking&&stop)root.BoxGame?.stop?.();sunSignature='';
  }
  function liveSunDrops(){
    const local=ownFarm(),visit=viewerResources.visitSun;
    const rows=local?farm?.sunDrops:inFriendField()&&visit?.owner===viewOwner()&&visit.server===profile.server?visit.drops:null;
    return Array.isArray(rows)?rows.filter(drop=>typeof drop?.id==='string'&&Number.isFinite(drop.x)&&
      Number.isFinite(drop.y)&&number(drop.expiresAt)>sourceTime()):[];
  }
  function renderSunDrops(){
    if(!active||!layer)return;
    const drops=liveSunDrops(),signature=JSON.stringify([drops,busy,sunWalk?.id,ownFarm()]);if(signature===sunSignature)return;sunSignature=signature;
    layer.querySelector('.farm-sun-drops')?.remove();const group=make('div','farm-sun-drops');
    for(const drop of drops){
      const control=button('farm-sun-drop','拾取地上的阳光',()=>walkSun(drop.id));
      control.dataset.dropId=drop.id;control.style.left=(drop.x-27)+'px';control.style.top=(drop.y-38)+'px';
      control.disabled=busy||!!sunWalk;
      const light=make('span','farm-sun-drop-picture');
      if(drop.id!==activeSunId){activeSunId=drop.id;light.classList.add('farm-sun-arriving');}
      control.append(light);group.append(control);
    }
    layer.append(group);
  }
  function walkSun(id){
    const drop=liveSunDrops().find(item=>item.id===id),home=ownFarm(),server=profile.server;
    if(!active||busy||!drop||!home&&!inFriendField())return false;
    if(number(home?farm.sun:viewerResources.sun)>=number(rules.maxSun||99)){message('阳光已经充足');return false;}
    if(typeof root.BoxGame?.moveTo!=='function'||typeof root.BoxOnline?.flushMovement!=='function'){message('等待联机移动恢复后再拾阳光',true);return false;}
    preparePanel();closeModal();closeDrawer();selectedTool='';layer.dataset.tool='';
    const token=requestRevision,actor=actorAccount(),owner=viewOwner(),version=sunWalkVersion;
    sunWalk={id,version};const status=make('div','farm-sun-walking');status.append(make('span','','正在走向阳光…'));
    const cancel=button('farm-sun-cancel','取消拾取阳光',()=>{cancelSunWalk();renderSunDrops();});cancel.textContent='取消';status.append(cancel);layer.append(status);renderSunDrops();
    const valid=()=>contextValid(token,actor,owner)&&profile.server===server&&sunWalk?.id===id&&sunWalkVersion===version;
    const reached=()=>home?ownFarm():inFriendField();
    sunWalkTimer=setTimeout(()=>{if(valid()){cancelSunWalk();message('拾取已取消，请重新点击阳光');renderSunDrops();}},20000);
    try{root.BoxGame.moveTo(drop.x-25,drop.y-65,false,{onArrival:async()=>{
      if(!valid())return;
      if(!reached()||!liveSunDrops().some(item=>item.id===id)){cancelSunWalk();message('这份阳光已消失，等下一份吧');renderSunDrops();return;}
      status.querySelector('span').textContent='正在确认联机位置…';
      try{
        const waiting=root.BoxOnline.flushMovement({wait:true});
        // Legacy flushMovement returned a boolean for send(), not a server ack.
        if(!waiting||typeof waiting.then!=='function')throw Error('联机位置暂时未确认');
        const saved=await waiting;if(!valid())return;
        cancelSunWalk(false);if(saved!==true){message('联机位置未确认，请稍后再拾取',true);renderSunDrops();return;}
        if(!reached()||!liveSunDrops().some(item=>item.id===id)){
          message('农场或阳光有变化，请重新查看。');renderSunDrops();return;
        }
        if(home)await act('collectSun',{dropId:id});
        else await act('collectVisitSun',{owner,server,dropId:id});
      }catch(error){if(valid()){cancelSunWalk(false);message(error.message||'联机位置确认失败，请重试',true);renderSunDrops();}}
    }});}catch(error){if(valid()){cancelSunWalk();message(error.message||'暂时无法走到阳光旁',true);renderSunDrops();}return false;}
    return true;
  }
  let selectedTool='';
  function selectTool(value){
    if(!active||busy)return;
    cancelSeedCarry();
    if(!ownFarm()){message('正在拜访好友，田地由主人打理');return;}
    if(value==='boost'&&selectedTool!=='boost'){
      if(!rayRules(farm?.boostRules)){message('请刷新农场，再选择魔晶射线。',true);refresh();return;}
      if(pendingRay()){message('请先点上方魔晶核对原单。');return;}
      if(!number(farm.magicCrystals)){message('魔法水晶不足');return;}
    }
    selectedTool=selectedTool===value?'':value;syncTool();
    message(selectedTool==='water'?'点击正在成长的作物浇水':selectedTool==='sun'?'点击正在成长的作物洒下阳光':
      selectedTool==='boost'?RAY_TIP:'已收起工具');
  }
  function clickPlot(plot){
    if(!active||busy)return;
    hideTip();
    if(selectedTool==='boost'){
      if(ownFarm()&&rayRules(farm?.boostRules)&&growing(plot)){boostPlant(plot);return;}
      stopRay();
      if(plot.cropId){showPlant(plot);return;}
    }
    if(supplies?.apply(plot))return;
    if(seedCarry){
      const row=carriedSeed(),current=farm?.plots?.find(value=>value.id===plot.id);if(!row)return;
      if(!current||!current.unlocked||current.cropId){message('请选择一块空田地播种');return;}
      if(current.sowRemaining===0){message('种植盆已冻结，可用免费营养剂恢复一次播种，或明天再来');return;}
      act('sow',{plot:number(current.id),...seedSelection(row)},seedCarry.repeat?seedCarry:null);return;
    }
    if(!plot.cropId){if(!ownFarm()){message('这是一块空田地');return;}if(plot.sowRemaining===0){message('种植盆已冻结，可用免费营养剂恢复一次播种，或明天再来');return;}showDrawer('seeds',number(plot.id));return;}
    if(selectedTool&&ownFarm()){

      if(plot.ready){message('作物已经成熟，点击“收获”收入仓库');showPlant(plot);return;}
      if((selectedTool==='water'&&plot.watered)||(selectedTool==='sun'&&plot.sunned)){message(selectedTool==='water'?'这株作物已经浇过水了':'这株作物已经得到阳光了');return;}
      act(selectedTool,careOrder(plot));return;
    }
    showPlant(plot);
  }
  function closeModal(){pollen?.dismissOffer();stopMarketWallet();supplies?.endShop();modal?.remove();modal=null;marketBackdrop?.remove();marketBackdrop=null;advancedMode='';progressMode='';purchaseContext=null;removeContext=null;saleContext=null;itemDialog=null;expansion=null;if(returnFocus?.isConnected)returnFocus.focus?.();returnFocus=null;}
  function modalPanel(label,dismiss=closeModal){
    cancelSeedCarry();
    if(!modal)returnFocus=document.activeElement;
    stopMarketWallet();
    modal?.remove();modal=make('div','farm-modal-layer');modal.id='farmModal';
    const screen=modal,actor=actorAccount(),owner=viewOwner(),current=()=>active&&modal===screen&&actor===actorAccount()&&owner===viewOwner();
    const panel=make('section','farm-dialog');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',label);panel.tabIndex=-1;
    modal.append(panel);document.body.append(modal);modal.addEventListener('pointerdown',stopEvent);modal.addEventListener('click',stopEvent);
    modal.addEventListener('keydown',event=>{if(!current())return;if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dismiss();}else if(event.key==='Tab'){const items=[...panel.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')];const first=items[0],last=items[items.length-1];if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel)){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===panel)){event.preventDefault();first?.focus();}}});
    const close=button('farm-close','关闭',()=>{if(current())dismiss();});panel.append(close);panel.focus();return panel;
  }
  function careOrder(plot){
    return {plot:number(plot.id),...(garden?.byId(plot.cropId)||fortune?.byId(plot.cropId)?{cropId:plot.cropId,plantedAt:plot.plantedAt}:{})};
  }
  function showPlant(plot){
    const row=knownCrop(plot.cropId);if(!row)return;
    const plantName=(knownSeed(plot.seedId||plot.cropId)||row).name;
    if(modal?.dataset.mode!=='plant')preparePanel();closeDrawer();advancedMode='';progressMode='';const panel=modalPanel(plantName);modal.dataset.mode='plant';modal.dataset.plot=String(plot.id);modal.dataset.signature=modalSignature(plot);
    panel.append(make('h2','farm-dialog-title',plantName),cropPicture(row,plot.stage,'farm-detail-picture',sourceCropStage(plot)));
    const body=make('div','farm-detail-body');body.append(make('p','farm-growing-time'));
    const bar=make('div','farm-growth-bar');bar.append(make('i','farm-growth-fill'));body.append(bar);
    body.append(make('p','farm-plant-care','浇水：'+(plot.watered?'已完成':'未浇水')+'　阳光：'+(plot.sunned?'已完成':'未播撒')));
    if(plot.needsWater||plot.needsSun)body.append(make('p','farm-plant-needs',[plot.needsWater?'植物需要水':'',plot.needsSun?'植物需要阳光':''].filter(Boolean).join(' · ')));
    const snapshot=plot.growthRules||{},base=number(snapshot.yield??plot.baseYield??row.yield),care=number(snapshot.careWaterYieldBonus??snapshot.careYieldBonus)+number(snapshot.careSunYieldBonus??snapshot.careYieldBonus);
    body.append(make('p','farm-yield',(row.fortune?'基础收获 1 至 3':(row.exchangeOnly?'头绳 +'+row.ties+' · 收获 ':knownSeed(plot.seedId)?.variant==='multi'?'本地基础收获 ':'基础收获 ')+base)+(plot.foodBonus?' · 营养剂 +'+plot.foodBonus:'')+(care>0?' · 照料可增加产量':' · 照料缩短成长时间')));
    const helping=canTend(plot);
    if(helping){
      body.append(make('p','farm-help-stock','我的水 '+viewerResources.water+' · 阳光 '+viewerResources.sun+' · 魔法水晶 '+viewerResources.magicCrystals),
        make('p','farm-help-note','本机每次用自己的水或阳光 1 份，得 1 颗水晶。'));
    }else if(farm.boostRules&&ownFarm()){body.append(make('p','farm-boost-summary','魔晶加产 +'+number(plot.boostBonus)+' · 已尝试 '+number(plot.boostAttempts)+' / '+number(plot.boostMaxAttempts??farm.boostRules.maxAttempts??5)+' 次'),make('p','farm-boost-hint',boostHint(plot)));}
    panel.append(body);
    const actions=make('div','farm-plant-actions');
    if(plot.ready){const harvest=button('farm-confirm','收获'+row.name,()=>act('harvest',{plot:number(plot.id),cropId:plot.cropId,plantedAt:plot.plantedAt}));harvest.textContent='收获';harvest.disabled=busy||!ownFarm();actions.append(harvest);}
    else if(helping){
      for(const [kind,need,index,name,done] of [['water',plot.needsWater,0,'浇水','已浇水'],['sun',plot.needsSun,1,'播撒阳光','已有阳光']]){
        const control=button('farm-confirm farm-help','帮好友给'+row.name+name,()=>helpPlant(control,plot,kind));
        const caption=need?(viewerResources[kind]?(index?'播撒阳光':'帮忙浇水'):(index?'阳光用完':'水已用完')):done;
        control.disabled=busy||!need||!viewerResources[kind];
        control.append(toolPicture(index),make('span','',caption));actions.append(control);
      }
    }else{
      const water=button('farm-confirm','给'+row.name+'浇水',()=>act('water',careOrder(plot)));water.append(toolPicture(0),make('span','',plot.watered?'已浇水':'浇水'));water.disabled=busy||!ownFarm()||!!plot.watered||number(farm.water)<1;
      const sun=button('farm-confirm','给'+row.name+'播撒阳光',()=>act('sun',careOrder(plot)));sun.append(toolPicture(1),make('span','',plot.sunned?'已有阳光':'阳光'));sun.disabled=busy||!ownFarm()||!!plot.sunned||number(farm.sun)<1;actions.append(water,sun);
    }
    if(farm.boostRules&&ownFarm()){
      const retry=boostTicket(plot),screen=modal;
      const boost=button('farm-confirm farm-boost',retry?'核对'+row.name+'增产原单':'使用魔法水晶给'+row.name+'增产',()=>{
        if(modal!==screen||boost.disabled||busy||!active)return;
        if(retry)checkRay(retry);else boostPlant(plot);
      });
      boost.append(make('span','farm-advanced-icon farm-crystal-icon'),make('span','',busy?'确认中…':retry?'核对原单':plot.ready?'已成熟':'魔晶增产'));
      boost.disabled=busy||!rayRules(farm.boostRules)||(!retry&&(!!pendingRay()||!rayEnabled(plot)));
      actions.append(boost);
    }
    if(ownFarm()){const remove=button('farm-confirm farm-remove','铲除'+row.name,()=>showRemove(plot));remove.textContent='铲除';remove.disabled=busy;actions.append(remove);}
    if(!ownFarm()&&!helping)actions.append(make('p','farm-readonly','正在拜访好友的农场'));
    panel.append(actions);updateTimers();
  }
  function expansionStatus(context){
    const offer=farm?.nextPlot;
    if(!ownFarm()||actorAccount()!==context.actor||viewOwner()!==context.owner||
      offer?.plot!==context.plot||offer.cost!==context.cost||farm.plots.some(p=>p.unlocked&&p.bed===context.bed))return '种植盆已经变化，请重新选择草地';
    if(!saleSceneAllowed())return '请先回到自己的农场';
    if(farm.level<offer.level)return '农场达到 '+offer.level+' 级后才能开启';
    if(number(root.BoxAPI.getProfile?.()?.coins??profile.coins)<offer.cost)return '盒币不足，无法开启';
    return '';
  }
  function renderExpansion(){
    if(!expansion||modal?.dataset.mode!=='expand')return;
    const reason=expansionStatus(expansion);
    expansion.notice.textContent=reason;expansion.confirm.disabled=busy||!!reason;
  }
  function showExpansion(bed){
    const offer=farm?.nextPlot;
    if(!active||busy||!ownFarm()||!offer||!BEDS[bed]||farm.plots.some(p=>p.unlocked&&p.bed===bed))return;
    if(seedCarry||selectedTool||supplies?.carried){message('这是空草地，请先在种植盆上使用');return;}
    preparePanel();closeDrawer();
    const panel=modalPanel('开启种植盆');modal.dataset.mode='expand';
    panel.classList.add('farm-remove-dialog');panel.classList.add('farm-expand-dialog');
    const context={actor:actorAccount(),owner:viewOwner(),plot:offer.plot,cost:offer.cost,bed};
    const price=make('p','farm-expand-price');
    price.append(make('span','','开启第'),make('strong','',offer.plot+1),make('span','','个需要花费'),make('strong','',offer.cost),make('span','','盒币'));
    const confirm=button('farm-confirm farm-expand-confirm','开启',()=>{
      if(!active||busy||expansion!==context||expansionStatus(context))return;
      act('openPlot',{plot:context.plot,bed:context.bed});
    });
    confirm.textContent='开启';
    const notice=make('p','farm-expand-notice');notice.setAttribute('role','status');
    panel.append(make('div','farm-expand-sample'),make('p','farm-expand-question','想要开启一个新的种植盆么？'),price,confirm,notice);
    expansion=Object.assign(context,{confirm,notice});renderExpansion();
  }
  function showRemove(plot){
    if(!active||busy||!ownFarm()||!plot.cropId)return;
    const context={actor:actorAccount(),owner:viewOwner(),plot:number(plot.id),cropId:String(plot.cropId),plantedAt:plot.plantedAt};
    const panel=modalPanel('铲除作物');modal.dataset.mode='remove';removeContext=context;panel.classList.add('farm-remove-dialog');
    panel.append(make('p','farm-remove-question','植物被铲除后就将无法恢复啦，确定要铲掉么？'));
    const confirm=button('farm-confirm farm-remove-confirm','确认铲除作物',()=>{
      if(removeContext!==context||context.actor!==actorAccount()||context.owner!==viewOwner()||busy||!ownFarm())return;
      const current=farm?.plots?.find(row=>number(row.id)===context.plot);
      if(String(current?.cropId)!==context.cropId||current?.plantedAt!==context.plantedAt){closeModal();message('这块田地已改变，请重新选择作物');return;}
      act('remove',{plot:context.plot,cropId:context.cropId,plantedAt:context.plantedAt});
    });confirm.textContent='确定';
    const cancel=button('farm-confirm farm-remove-cancel','取消铲除作物',()=>{if(removeContext!==context||busy)return;const current=farm?.plots?.find(row=>number(row.id)===context.plot);closeModal();if(current?.cropId)showPlant(current);});cancel.textContent='取消';panel.append(confirm,cancel);renderRemove();
  }
  function renderRemove(){if(!removeContext||modal?.dataset.mode!=='remove')return;modal.querySelectorAll('button').forEach(control=>{control.disabled=busy;});}
  function saleKey(){return actorAccount()+':'+viewOwner();}
  function saleSceneAllowed(){const current=root.BoxAPI?.getProfile?.()||profile;return current.scene==='farm'&&(!current.visitOwner||String(current.visitOwner)===actorAccount())&&ownFarm();}
  // 录像 02 26:03 的糯米出售单价为 1。旧库存按此前报价先出，数量取自同一张报价单。
  const stickyRice='22000025';
  function saleValue(amount,unit,legacy=0){
    const old=Math.min(amount,legacy);
    return old*5+(amount-old)*unit;
  }
  function priceAgrees(item,row,checkStock){
    const {unitPrice,quantity,legacyPrice,legacyQuantity}=item;
    if(item.cropId!==stickyRice){
      return legacyPrice===undefined&&legacyQuantity===undefined&&unitPrice===row.sellPrice&&item.coins===quantity*unitPrice;
    }
    // 先前页面可能还握有旧价的回单。它只供原请求复核，不能生成新报价。
    if(!checkStock&&legacyPrice===undefined&&legacyQuantity===undefined)
      return unitPrice===5&&item.coins===quantity*5;
    if(unitPrice!==1||row.sellPrice!==1||legacyPrice!==5||!Number.isSafeInteger(legacyQuantity)||
       legacyQuantity<0||legacyQuantity>quantity||item.coins!==saleValue(quantity,unitPrice,legacyQuantity))return false;
    if(!checkStock)return true;
    const prices=farm?.ricePrice;
    return prices?.cropId===stickyRice&&prices.unitPrice===unitPrice&&prices.legacyPrice===legacyPrice&&
      prices.legacyQuantity===legacyQuantity;
  }
  function priceParts(amount,legacy){
    const old=Math.min(amount,legacy);
    return '旧 '+old+'×5'+(amount>old?'、新 '+(amount-old)+'×1':'');
  }
  function soldPriceValid(sale,ticket){
    const {id,price,amount,legacy}=ticket;
    if(!Number.isSafeInteger(sale.coins)||sale.coins!==saleValue(amount,price,legacy))return false;
    if(id!==stickyRice)return sale.legacyQuantity===undefined&&sale.legacyPrice===undefined;
    if(price===5&&legacy===undefined)return sale.legacyQuantity===undefined&&sale.legacyPrice===undefined;
    return price===1&&sale.unitPrice===1&&sale.legacyPrice===5&&sale.legacyQuantity===Math.min(legacy,amount);
  }
  function produceHint(row,control,grid,current){
    if(!Number.isSafeInteger(row.sellPrice)||row.sellPrice<1)return;
    const info=make('span','farm-market-info farm-jar-info');
    info.hidden=true;info.setAttribute('role','tooltip');
    info.append(make('strong','farm-market-info-name',row.name),make('span','','属性：'),
      make('span','','出售单价：'+row.sellPrice+'盒币'));
    const old=String(row.id)===stickyRice&&farm?.ricePrice?.legacyQuantity;
    if(old)info.append(make('span','farm-market-info-requirement','先售旧货 '+old+' 份，每份 5 盒币'));
    if(row.description)info.append(make('span','farm-jar-instructions','说明：'+row.description));
    attachHint(control,grid,info,current);
  }
  function sameSaleItems(a,b){return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((item,index)=>['cropId','name','quantity','unitPrice','coins','legacyQuantity','legacyPrice'].every(key=>item?.[key]===b[index]?.[key]));}
  function validSaleQuote(quote,checkStock=true){
    if(!quote||quote.ownerAccount!==actorAccount()||quote.ownerAccount!==viewOwner()||typeof quote.quoteHash!=='string'||!/^[a-f0-9]{64}$/.test(quote.quoteHash)||!Array.isArray(quote.items)||quote.items.length>crops.length)return false;
    const ids=new Set();let amount=0,coins=0;
    for(const item of quote.items){const row=knownCrop(item?.cropId);if(!row||ids.has(item.cropId)||item.name!==row.name||!Number.isSafeInteger(item.quantity)||item.quantity<1||item.quantity>number(rules.maxCropInventory||9999)||!Number.isSafeInteger(item.unitPrice)||item.unitPrice<1||!priceAgrees(item,row,checkStock))return false;ids.add(item.cropId);amount+=item.quantity;coins+=item.coins;}
    if(!Number.isSafeInteger(amount)||!Number.isSafeInteger(coins)||quote.typeCount!==ids.size||quote.totalQuantity!==amount||quote.coins!==coins||!Number.isSafeInteger(quote.crystals)||quote.crystals!==amount*number(rules.crystalRewards?.sellPerItem??1))return false;
    if(checkStock){const entries=Object.entries(farm?.produce||{});if(entries.some(([id,value])=>!Number.isSafeInteger(value)||value<0||value>number(rules.maxCropInventory||9999)||value>0&&!ids.has(id)))return false;if(quote.items.some(item=>farm.produce[item.cropId]!==item.quantity))return false;}
    return true;
  }
  function saleReceiptValid(result,body){
    const ticket=saleTickets.get(saleKey()),sale=result.saleAll,quote=ticket?.quote;
    return !!ticket&&validSaleQuote(quote,false)&&body.requestId===ticket.requestId&&body.quoteHash===quote.quoteHash&&typeof result.receiptId==='string'&&!!result.receiptId&&typeof result.replayed==='boolean'&&sale?.id===result.receiptId&&sale.requestId===body.requestId&&sale.quoteHash===body.quoteHash&&sale.ownerAccount===quote.ownerAccount&&sameSaleItems(sale.items,quote.items)&&sale.typeCount===quote.typeCount&&sale.totalQuantity===quote.totalQuantity&&sale.coins===quote.coins&&sale.crystals===quote.crystals&&Number.isSafeInteger(sale.createdAt)&&sale.createdAt>=0;
  }
  function showSaleAll(){
    if(!active||busy||!farm||!saleSceneAllowed())return false;
    const pending=saleTickets.get(saleKey()),quote=pending?.quote||farm.saleAllQuote;
    if(!validSaleQuote(quote,!pending)||quote.totalQuantity<1||!pending&&quote.canSellAll!==true)return false;
    preparePanel();closeModal();closeDrawer();const panel=modalPanel(pending?'确认上一笔全部出售':'全部出售');modal.dataset.mode='saleAll';
    const context={actor:actorAccount(),owner:viewOwner(),screen:modal,quote:JSON.parse(JSON.stringify(quote))};saleContext=context;
    panel.append(make('h2','farm-dialog-title','全部出售'),make('p','farm-sale-summary','共 '+quote.typeCount+' 种、'+quote.totalQuantity+' 份收获物'),make('p','farm-sale-coins','获得 '+quote.coins+' 盒币'),make('p','farm-sale-crystals','魔法水晶 +'+quote.crystals));
    const list=make('ul','farm-sale-items');list.style.maxHeight='170px';list.style.overflowY='auto';list.style.paddingLeft='22px';list.style.margin='8px 0';
    for(const item of quote.items)list.append(make('li','farm-sale-item',item.name+' × '+item.quantity+'　'+
      (item.legacyQuantity?priceParts(item.quantity,item.legacyQuantity):item.unitPrice+' 盒币/份')+'　共 '+item.coins+' 盒币'));
    panel.append(list,make('p','farm-sale-warning'));
    const actions=make('div','farm-plant-actions'),confirm=button('farm-confirm farm-bulk-confirm','确认全部出售',()=>{
      if(saleContext!==context||modal!==context.screen||context.actor!==actorAccount()||context.owner!==viewOwner()||busy||!saleSceneAllowed())return;
      let ticket=saleTickets.get(saleKey());const checkOnly=!!ticket;
      if(!ticket){if(!validSaleQuote(context.quote)||farm.saleAllQuote?.quoteHash!==context.quote.quoteHash){message('收获物库存已变化，请重新打开确认',true);renderSaleAll();return;}const requestId=waterRequestId();if(!requestId){message('暂时无法确认全部出售，请重新打开页面',true);return;}ticket={requestId,quote:context.quote};saleTickets.set(saleKey(),ticket);}
      if(ticket.quote.quoteHash!==context.quote.quoteHash)return;
      act('sellAll',{requestId:ticket.requestId,quoteHash:ticket.quote.quoteHash,...(checkOnly?{checkOnly:true}:{})});
    }),cancel=button('farm-confirm farm-bulk-cancel','取消全部出售',()=>{if(saleContext!==context||modal!==context.screen||busy)return;closeModal();showDrawer('produce');});cancel.textContent='取消';actions.append(confirm,cancel);panel.append(actions);renderSaleAll();return true;
  }
  function renderSaleAll(){
    if(!saleContext||modal?.dataset.mode!=='saleAll')return;
    const context=saleContext,pending=saleTickets.get(saleKey()),same=context.actor===actorAccount()&&context.owner===viewOwner()&&modal===context.screen;
    const current=same&&saleSceneAllowed()&&validSaleQuote(context.quote,!!pending?false:true)&&(!pending?farm?.saleAllQuote?.quoteHash===context.quote.quoteHash:pending.quote.quoteHash===context.quote.quoteHash);
    const confirm=modal.querySelector('.farm-bulk-confirm');if(confirm){confirm.disabled=busy||!current;confirm.setAttribute('aria-label',pending?'核对上笔全部出售':'确认全部出售');confirm.textContent=busy?'确认中…':pending?'只查原单':'确定全部出售';}
    const cancel=modal.querySelector('.farm-bulk-cancel');if(cancel)cancel.disabled=busy;
    const warning=modal.querySelector('.farm-sale-warning');if(warning)warning.textContent=!current?'库存或农场归属已变化，请重新打开确认':pending?'只查上笔记录，不会出售新收的作物。':'确认后将出售仓库中以上全部收获物，种子和田中植物保留。';
  }
  // Episode 2, 23:19–23:37: the bin stays visible during the sale and
  // acknowledgment. A delayed response cannot open a dialog on another farm.
  function saleItemPicture(row){
    const picture=cropPicture(row,2,'farm-seed-picture');
    picture.classList.add('farm-sale-picture');return picture;
  }
  function itemTicketValid(ticket){
    return !!ticket&&ticket.key===saleKey()&&typeof ticket.requestId==='string'&&ticket.requestId.length>0;
  }
  function soldItemValid(result,body){
    const ticket=itemTickets.get(saleKey()),sale=result.sale,after=result.farm?.produce?.[body.cropId];
    if(!itemTicketValid(ticket)||!result.profile||result.profile.account!==actorAccount()||
       typeof result.receiptId!=='string'||!result.receiptId||typeof result.replayed!=='boolean'||
       ticket.requestId!==body.requestId||ticket.hash!==body.quoteHash||result.requestId!==ticket.requestId||
       result.quoteHash!==ticket.hash||ticket.id!==body.cropId||ticket.amount!==body.quantity||
       sale?.cropId!==ticket.id||sale.quantity!==ticket.amount||!soldPriceValid(sale,ticket))return false;
    // A replay returns the *current* farm, which can include subsequent harvests.
    return Number.isSafeInteger(after)&&after>=0&&(result.replayed||after===ticket.stock-ticket.amount);
  }
  function openItemSale(row){
    if(!active||busy||!farm||!saleSceneAllowed()||!drawer||drawerTab!=='produce')return false;
    const key=saleKey(),pending=itemTickets.get(key),offer=farm.saleAllQuote;
    if(pending)row=knownCrop(pending.id);
    if(!row||(!pending&&(!validSaleQuote(offer)||!offer.canSellAll||quantityOf('produce',row.id)<1))){
      message('收获物库存还未确认，请稍后重试',true);refresh();return false;
    }
    preparePanel();closeModal();
    const id=String(row.id),stock=pending?.stock??quantityOf('produce',id),price=pending?.price??row.sellPrice;
    const legacy=pending?pending.legacy:offer.items.find(entry=>entry.cropId===id)?.legacyQuantity;
    const max=Math.min(stock,99),hash=pending?.hash??offer.quoteHash;
    const panel=modalPanel('出售'+row.name);modal.dataset.mode='saleItem';panel.classList.add('farm-remove-dialog','farm-item-sale');
    const screen=modal,live=()=>active&&modal===screen&&key===saleKey()&&saleSceneAllowed()&&drawerTab==='produce'&&drawer;
    const card=make('div','farm-sale-card'),icon=make('div','farm-sale-icon');
    const details=button('farm-sale-details',row.name+'详情',()=>{
      if(!live()||busy)return;
      const open=info.hidden;info.hidden=!open;details.setAttribute('aria-expanded',String(open));
    });
    details.textContent='详情';details.setAttribute('aria-expanded','false');
    const info=make('div','farm-sale-info',row.name+(legacy?' · 先售旧货 '+legacy+' 份，单价 5 盒币。新货':' · ')+'单价 '+price+' 盒币 · 每份可得 '+number(rules.crystalRewards?.sellPerItem??1)+' 魔法水晶');
    info.hidden=true;
    icon.append(saleItemPicture(row),make('span','farm-sale-name',row.name),details,info);
    const have=make('div','farm-sale-prop','现有数量：'),unit=make('div','farm-sale-prop'),caption=make('span','','出售单价：'),display=make('strong','farm-sale-total',price);
    have.append(make('strong','farm-sale-stock',stock));
    unit.append(caption,display,make('span','farm-sale-currency','盒币'));
    card.append(icon,have,unit);
    const count=make('div','farm-sale-count'),input=make('input','farm-sale-input'),line=make('output','farm-sale-feedback');
    input.type='text';input.inputMode='numeric';input.autocomplete='off';input.maxLength=4;input.value=String(pending?.amount||1);
    input.setAttribute('aria-label','出售数量');line.setAttribute('aria-live','polite');
    const getAmount=()=>/^[1-9]\d?$/.test(input.value)?Number(input.value):0;
    const adjust=by=>()=>{
      if(!live()||busy||itemTickets.has(key))return;
      itemDialog.error='';input.value=String(Math.max(1,Math.min(max,getAmount()+by)));paint();
    };
    const minus=button('farm-sale-step','减少出售数量',adjust(-1)),plus=button('farm-sale-step','增加出售数量',adjust(1));
    minus.textContent='−';plus.textContent='+';
    const maximum=button('farm-sale-details','最大出售数量',adjust(max));maximum.textContent='最大';
    count.append(make('label','','请输入出售数量：'),minus,input,plus,maximum);
    const confirm=button('farm-confirm farm-sale-confirm','出售'+row.name,()=>{
      if(!live()||busy||!paint())return;
      let ticket=itemTickets.get(key);const checkOnly=!!ticket;
      if(!ticket){
        const requestId=waterRequestId();if(!requestId){line.textContent='暂时无法提交，请重新打开页面';return;}
        ticket={key,id,hash,price,legacy,stock,requestId,amount:getAmount()};itemTickets.set(key,ticket);
      }
      itemDialog.error='';if(id===ticket.id&&hash===ticket.hash)act('sell',{cropId:ticket.id,quantity:ticket.amount,quoteHash:ticket.hash,requestId:ticket.requestId,...(checkOnly?{checkOnly:true}:{})});
    });
    function paint(){
      const retry=itemTickets.get(key),amount=getAmount();
      const current=live()&&(retry?retry.id===id&&retry.hash===hash:validSaleQuote(farm.saleAllQuote)&&farm.saleAllQuote.quoteHash===hash);
      caption.textContent=amount>1?'出售总价：':'出售单价：';display.textContent=String(saleValue(amount||1,price,legacy));
      const valid=amount>0&&amount<=max,locked=busy||!current||!!retry;
      input.disabled=locked;minus.disabled=locked||amount<=1;plus.disabled=locked||amount>=max;maximum.disabled=locked||amount===max;
      input.setAttribute('aria-invalid',String(!valid));confirm.disabled=busy||!current||(!retry&&!valid);
      confirm.setAttribute('aria-label',retry?'核对上笔'+row.name+'出售':'出售'+row.name);
      confirm.textContent=busy?'确认中…':retry?'核对上笔':'出售';
      line.textContent=!current?'库存或价格已变，请重新选择':retry&&!busy?'只查原单，不会再次出售':!valid?'请输入 1 至 '+max+' 的整数':itemDialog?.error||(legacy?priceParts(amount,legacy)+' 盒币 · ':'')+'魔法水晶 +'+(amount*number(rules.crystalRewards?.sellPerItem??1))+(stock>99?' · 每次最多 99 份':'');
      return !confirm.disabled;
    }
    input.addEventListener('input',()=>{if(live()){itemDialog.error='';paint();}});input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();confirm.click();}});
    panel.append(card,count,line,confirm);itemDialog={screen,paint};paint();return true;
  }
  function showSoldItem(row,result){
    if(!row||!drawer||drawerTab!=='produce'||modal!==itemDialog?.screen||!saleSceneAllowed())return;
    const {quantity:amount,coins}=result.sale;
    closeModal();
    const panel=modalPanel('出售成功');modal.dataset.mode='soldItem';panel.classList.add('farm-remove-dialog','farm-item-sale');
    const screen=modal,product=make('div','farm-sold-product','出售了：'),icon=make('div','farm-sale-icon');
    icon.append(saleItemPicture(row));product.append(icon,make('span','farm-sold-number','× '+amount));
    product.setAttribute('aria-label','出售了 '+row.name+' × '+amount);
    const profit=make('div','farm-sold-profit','共获得'),money=make('span','farm-sale-currency','盒币');
    profit.append(make('strong','farm-sold-coins',coins),money);
    const okay=button('farm-confirm farm-sale-confirm','知道了',()=>{if(modal===screen)closeModal();});okay.textContent='知道了';
    panel.append(product,profit,make('div','farm-sale-feedback',result.replayed?'上次已成交，没有重复出售':(result.sale.legacyQuantity?priceParts(amount,result.sale.legacyQuantity):row.name)+' · 魔法水晶 +'+(amount*number(rules.crystalRewards?.sellPerItem??1))),okay);
    okay.focus?.();
  }
  function closeDrawer(){supplies?.reset();soldSlots.clear();spentSeeds.clear();cancelSeedCarry();drawerVersion++;drawer?.remove();drawer=null;drawerSignature='';selectedPlot=null;hideTip();}
  function closePanels(){stopRay();cancelSunWalk();closeModal();closeDrawer();}
  function showDrawer(tab='seeds',plotId=null,focusCrop=null){
    if(!active)return false;
    preparePanel();supplies?.reset();closeModal();hideTip();drawerTab=['seeds','produce','tools','backgrounds','reagents'].includes(tab)?tab:'seeds';selectedPlot=Number.isInteger(plotId)?plotId:null;quantity=1;cropPage=0;
    if(focusCrop&&(drawerTab==='seeds'||drawerTab==='produce')){const owned=(drawerTab==='seeds'?seeds:crops).filter(row=>quantityOf(drawerTab,row.id)>0),index=owned.findIndex(row=>String(row.id)===String(focusCrop));if(index>=0){selectedCrop=String(focusCrop);cropPage=Math.floor(index/6);}}
    if(!drawer){drawer=make('section','farm-drawer');drawer.setAttribute('aria-label','农场仓库');drawer.addEventListener('pointerdown',stopEvent);drawer.addEventListener('click',stopEvent);layer.append(drawer);}
    renderDrawer();if(!farm||performance.now()-clockTick>3000)refresh();return true;
  }
  function seedHint(row,control,grid,current,bag=false){
    // The recorded market shows an immediate cream information bubble.
    // A forecast is not the harvested yield; absent forecasts stay unknown.
    const info=make('span',bag?'farm-market-info farm-jar-info':'farm-market-info');info.hidden=true;info.setAttribute('role','tooltip');
    if(row.exchangeOnly)info.append(make('strong','farm-market-info-name',row.name+'种子'),
      make('span','',row.cabin?'麋鹿的心愿 · 本地重温':row.fortune?'财气到 · 新春重温':'达人作物 · 本地重温'),make('span','','成长时间　'+Math.ceil(row.growthMs/60000)+' 分钟'),
      make('span','','基础产量　'+(row.fortune?'1 至 3':row.yield)+' 份'),make('span','','收获经验　'+row.xp));
    else info.append(make('strong','farm-market-info-name',row.name+'种子'),make('span','','属性：'),
      make('span','','成长时间：'+(Number.isFinite(row.growthMs)?Math.ceil(row.growthMs/60000)+'分钟':'—')),
      make('span','','预计产量：'+(Number.isSafeInteger(row.expectedYield)?row.expectedYield:'—')),
      make('span','','收获经验：'+(row.source?.harvestXpConfirmedByVideo===true&&Number.isSafeInteger(row.xp)?row.xp:'—')));
    if(bag){
      if(number(row.level)>number(farm.level))info.append(make('span','farm-market-info-requirement','达到农场 LV'+row.level+' 后可播种'));
      else info.append(make('span','farm-jar-instructions',row.cabin?'收获小屋换背景':row.fortune?'收获'+row.fruit:row.exchangeOnly?'每株头绳 +'+row.ties:'点种子，再点空田播种'));
    }else if(buyLevel(row)>number(farm.level)||row.researchOnly)info.append(make('span','farm-market-info-requirement',row.researchOnly?'需要研究获得':'需要农场达到 LV'+buyLevel(row)));
    attachHint(control,grid,info,current);
  }
  function attachHint(control,grid,info,current){
    const showInfo=()=>{if(!current()||busy)return;grid.querySelectorAll('.farm-market-info').forEach(node=>{node.hidden=true;});info.hidden=false;};
    control.addEventListener('pointerenter',showInfo);control.addEventListener('focus',showInfo);
    control.addEventListener('pointerleave',()=>{info.hidden=true;});control.addEventListener('blur',()=>{info.hidden=true;});
    control.append(info);
  }
  function renderDrawer(){
    if(!drawer)return;
    if(seedCarry)carriedSeed();
    const rows=farm&&(drawerTab==='seeds'||drawerTab==='produce')?(drawerTab==='seeds'?seeds:crops).filter(row=>quantityOf(drawerTab,row.id)>0||(drawerTab==='produce'?soldSlots:spentSeeds).has(String(row.id))):[],pages=Math.max(1,Math.ceil(rows.length/6));
    cropPage=Math.max(0,Math.min(pages-1,cropPage));const pageRows=rows.slice(cropPage*6,cropPage*6+6);
    if((drawerTab==='seeds'||drawerTab==='produce')&&!pageRows.some(row=>String(row.id)===selectedCrop))selectedCrop=String(pageRows[0]?.id||'');
    const signature=JSON.stringify([drawerTab,selectedCrop,selectedPlot,quantity,cropPage,farm?.level,farm?.supplies,farm?.water,farm?.sun,farm?.seeds,farm?.produce,farm?.saleAllQuote,saleTickets.get(saleKey())?.requestId,itemTickets.get(saleKey())?.requestId,farm?.sowing,(farm?.plots||[]).map(plot=>[plot.id,plot.sowRemaining]),profile.coins,busy,ownFarm(),crops.length,seeds.length]);
    if(drawerSignature===signature)return;drawerSignature=signature;
    const screen=drawer,version=++drawerVersion,actor=actorAccount(),owner=viewOwner(),current=()=>active&&drawer===screen&&drawerVersion===version&&actor===actorAccount()&&owner===viewOwner(),guard=fn=>event=>{if(current()&&!busy)fn(event);};
    drawer.replaceChildren();
    const tabs=make('div','farm-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','农场物品分类');
    [['seeds','种子'],['produce','收获物'],['tools','农具'],['backgrounds','背景'],['reagents','合成剂']].forEach(([id,label])=>{const control=button('farm-tab',label,guard(()=>{cancelSeedCarry();supplies?.reset();drawerTab=id;quantity=1;cropPage=0;renderDrawer();}));control.setAttribute('role','tab');control.setAttribute('aria-selected',String(id===drawerTab));control.textContent=label;control.disabled=busy;tabs.append(control);});
    const close=button('farm-close','收起农场仓库',()=>{if(current())closeDrawer();});drawer.append(tabs,close);
    if(!farm){drawer.append(make('div','farm-drawer-empty','正在读取农场…'));return;}
    if(supplies?.drawer(guard))return;
    if(drawerTab==='tools'){renderTools(guard);return;}
    if(drawerTab==='backgrounds'||drawerTab==='reagents'){renderDrawerEmpty(drawerTab==='backgrounds'?'还没有农场背景':'还没有合成剂');return;}
    const grid=make('div','farm-seed-grid');grid.setAttribute('aria-label',drawerTab==='seeds'?'种子库存':'收获物库存');
    pageRows.forEach(row=>{
      const amount=quantityOf(drawerTab,String(row.id)),control=button('farm-seed-slot',row.name+(drawerTab==='seeds'?'种子':'')+'，数量 '+amount,guard(event=>{
        selectedCrop=String(row.id);quantity=1;
        if(drawerTab==='seeds'){beginSeedCarry(row,event,true);renderDrawer();}
        else{cancelSeedCarry();renderDrawer();if(ownFarm()&&amount>0)openItemSale(row);}
      }));
      control.disabled=busy||amount<1;control.dataset.crop=String(row.id);control.setAttribute('aria-pressed',String(selectedCrop===String(row.id)));
      control.append(drawerTab==='seeds'?seedPicture(row):cropPicture(row,2,'farm-seed-picture'),make('span','farm-seed-name',row.name+(drawerTab==='seeds'?'种子':'')),make('span','farm-seed-count',amount));
      if(drawerTab==='seeds'&&amount>0)seedHint(row,control,grid,current,true);
      if(drawerTab==='produce'&&amount>0)produceHint(row,control,grid,current);
      if(number(row.level)>number(farm.level))control.append(make('span','farm-seed-lock','LV '+number(row.level)+'开放'));
      grid.append(control);
    });drawer.append(grid);
    for(let index=pageRows.length;index<6;index++){const slot=make('div','farm-seed-slot farm-slot-empty');slot.setAttribute('aria-label','空库存位置'+(index+1));grid.append(slot);}
    const pager=make('div','farm-crop-pages'),previous=button('farm-page-button','上一页作物',guard(()=>{if(cropPage<1)return;cancelSeedCarry();cropPage--;renderDrawer();})),next=button('farm-page-button','下一页作物',guard(()=>{if(cropPage>=pages-1)return;cancelSeedCarry();cropPage++;renderDrawer();}));previous.textContent='◀';next.textContent='▶';previous.disabled=busy||cropPage===0;next.disabled=busy||cropPage>=pages-1;pager.append(previous,make('span','',cropPage+1+' / '+pages),next);drawer.append(pager);
    const market=button('farm-open-market','打开农场市场',guard(()=>showMarket()));market.textContent='市场';market.disabled=busy||!ownFarm();drawer.append(market);
    if(drawerTab==='produce'){
      market.classList.add('farm-bin-market');const pending=saleTickets.get(saleKey()),quote=pending?.quote||farm?.saleAllQuote;
      const waiting=itemTickets.get(saleKey());
      const all=button('farm-open-market farm-bulk-sell',waiting?'核对上笔出售':pending?'核对上笔整仓出售':'全部出售',guard(waiting?()=>openItemSale(knownCrop(waiting.id)):showSaleAll));
      all.textContent=waiting||pending?'核对上笔':'全部出售';
      all.disabled=busy||!saleSceneAllowed()||(!waiting&&(!validSaleQuote(quote,!pending)||quote.totalQuantity<1||!pending&&quote.canSellAll!==true));drawer.append(all);
    }
    if(!rows.length){drawer.append(make('div','farm-inventory-empty',drawerTab==='seeds'?'还没有种子，去市场选购吧':'还没有收获物，成熟后收获到仓库'));return;}
    if(drawerTab==='produce')return;
    const row=knownSeed(selectedCrop);if(!row)return;
    const details=make('div','farm-drawer-info');
    const text='成熟约 '+timeText(number(row.growthMs))+' · '+(row.cabin?'收获小屋换背景':row.fortune?'每株 '+row.fruit+' 1 至 3 份':row.exchangeOnly?'每株 '+row.ties+' 根头绳':row.researchOnly?'研究获得':number(row.seedPrice)+' 盒币/颗');
    details.append(make('div','farm-price',text));
    if(selectedPlot!==null)details.append(make('div','farm-sow-hint','第'+(selectedPlot+1)+'块田地'+sowHint(farm.plots.find(plot=>number(plot.id)===selectedPlot))));
    const counter=make('div','farm-quantity');
    const minus=button('farm-quantity-minus','减少数量',guard(()=>{quantity=Math.max(1,quantity-1);renderDrawer();}));minus.disabled=busy||quantity<=1;
    const value=make('output','farm-quantity-value',quantity);value.setAttribute('aria-label','数量');
    const plus=button('farm-quantity-plus','增加数量',guard(()=>{quantity=Math.min(99,quantity+1);renderDrawer();}));plus.disabled=busy||quantity>=99;if(row.exchangeOnly)counter.append(make('strong','','已存 '+quantityOf('seeds',row.id)+' 颗 · 每次播种一颗'));
    else counter.append(minus,value,plus);
    details.append(counter);
    const controls=make('div','farm-drawer-actions');
    const buy=button('farm-confirm',row.cabin?'麋鹿的心愿':row.fortune?'财气到':row.exchangeOnly?'达人种子大兑换':'购买'+row.name+'种子',guard(()=>row.cabin?showDeer():row.fortune?showFortune():row.exchangeOnly?showTalentGarden():showPurchase(row)));buy.textContent=row.cabin?'找麋鹿':row.exchangeOnly?'去兑换':'再买种子';buy.disabled=busy||!ownFarm()||!!row.researchOnly||buyLevel(row)>number(farm.level);controls.append(buy);
    const sow=button('farm-confirm','播种'+row.name,guard(()=>{
      if(selectedPlot===null){beginSeedCarry(row);return;}
      act('sow',{plot:number(selectedPlot),...seedSelection(row)});
    }));sow.textContent='播种';const target=selectedPlot!==null?farm.plots.find(plot=>number(plot.id)===selectedPlot):farm.plots.find(plot=>plot.unlocked&&!plot.cropId&&plot.sowRemaining!==0);sow.disabled=busy||!ownFarm()||quantityOf('seeds',row.id)<1||number(row.level)>number(farm.level)||!target||!target.unlocked||!!target.cropId||target.sowRemaining===0;controls.append(sow);
    details.append(controls,make('div','farm-wallet',row.cabin?'已收获　'+number(farm.deer?.collected)+' 间小屋':row.exchangeOnly?'魔法水晶　'+farm.magicCrystals:'盒币：'+Math.max(0,Math.floor(number(profile.coins)))));drawer.append(details);
  }
  function renderDrawerEmpty(text){
    const grid=make('div','farm-seed-grid');for(let index=0;index<6;index++){const slot=make('div','farm-seed-slot farm-slot-empty');slot.setAttribute('aria-label','空库存位置'+(index+1));grid.append(slot);}drawer.append(grid,make('p','farm-inventory-empty',text));
  }
  function openReagents(){
    if(!showMarket())return false;
    marketTab='reagents';renderMarket();return true;
  }
  function guideHoneycomb(){
    const id='22000042';
    if(!active||busy||!ownFarm()||!farm||drawer||modal||!knownSeed(id))return false;
    if(farm.plots.some(plot=>plot.cropId===id)){
      message('甜蜜蜂巢已经种下，成熟后点它收获吧！');
      return true;
    }
    return farm.seeds?.[id]?showDrawer('seeds',null,id):showMarket(id);
  }
  function showMarket(cropId){
    if(!active||busy)return false;if(!ownFarm()){message('请回自己的农场购买物品');return false;}
    marketPlot=selectedPlot;preparePanel();closeDrawer();closeModal();marketTab='seeds';
    const target=typeof cropId==='string'?knownSeed(cropId):null;
    otherShelves=!!target&&moreSeeds.includes(target);
    marketPage=target?Math.floor(Math.max(0,marketRows().indexOf(target))/12):0;
    const panel=modalPanel('农场市场');modal.dataset.mode='market';
    if(target)modal.dataset.focusSeed=target.id;
    renderMarket(panel);return true;
  }
  function showLuckyFarm(){
    if(!active||busy||!farm)return false;if(!ownFarm()){message('请回自己的农场参加幸运格子');return false;}
    preparePanel();closeModal();closeDrawer();root.BoxFarmFlip?.open?.();return true;
  }
  function marketTabs(panel){
    const screen=modal;
    const tabs=make('div','farm-market-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','农场市场分类');
    for(const [id,label]of [['seeds','种子'],['backgrounds','背景'],['tools','农具'],['reagents','合成剂']]){const control=button('farm-market-tab',label,()=>{if(busy||modal!==screen)return;marketTab=id;otherShelves=false;marketPage=0;renderMarket();});control.textContent=label;control.disabled=busy;control.setAttribute('role','tab');control.setAttribute('aria-selected',String(id===marketTab));tabs.append(control);}panel.append(tabs);
  }
  function marketWalletService(){const service=root.BoxCrystals;return service&&typeof service.subscribe==='function'&&typeof service.refresh==='function'&&typeof service.open==='function'&&typeof service.close==='function'&&typeof service.setOperationPending==='function'&&'state'in service?service:null;}
  function marketWalletContext(){const p=root.BoxAPI?.getProfile?.()||profile;return {account:String(p?.account||''),server:p?.server,scene:p?.scene,visitOwner:p?.visitOwner||null,visitTeamId:p?.visitTeamId||null,owner:viewOwner()};}
  function sameMarketWalletContext(a,b){return a.account===b.account&&a.server===b.server&&a.scene===b.scene&&a.visitOwner===b.visitOwner&&a.visitTeamId===b.visitTeamId&&a.owner===b.owner;}
  function marketWalletCurrent(session){return !!session&&marketWallet===session&&session.epoch===marketWalletEpoch&&active&&ownFarm()&&!!session.context.account&&session.context.scene==='farm'&&modal===session.screen&&modal?.dataset.mode==='market'&&session.screen.isConnected&&session.service===marketWalletService()&&sameMarketWalletContext(session.context,marketWalletContext());}
  function detachMarketExchange(session){if(session?.exchangeMask&&session.exchangeKeydown)session.exchangeMask.removeEventListener('keydown',session.exchangeKeydown);if(session){session.exchangeMask=null;session.exchangeKeydown=null;}}
  function stopMarketWallet(){const session=marketWallet;marketWallet=null;marketWalletEpoch++;if(!session)return;session.unsubscribe?.();detachMarketExchange(session);session.service?.close?.({owner:session.owner});}
  function paintMarketWallet(value){
    const session=marketWallet;if(!session)return;const current=marketWalletCurrent(session),p=root.BoxAPI?.getProfile?.()||profile;
    const coins=current&&Number.isSafeInteger(p?.coins)&&p.coins>=0&&p.coins<=1e9?p.coins:null;session.coins.textContent=coins===null?'—':String(coins);session.coinRow.setAttribute('aria-label',coins===null?'盒币余额待确认':'盒币：'+coins);
    const state=current?(value||session.service?.state):null,valid=state?.status==='ready'&&state.canTrade===true&&Number.isSafeInteger(state.boxCrystals?.balance)&&state.boxCrystals.balance>=0&&state.boxCrystals.balance<=1e9;
    session.balance.textContent=valid?String(state.boxCrystals.balance):'—';const label=valid?'盒晶余额：'+state.boxCrystals.balance:state?.pending?'盒晶余额待确认：有未完成交易':state?.status==='loading'?'正在读取盒晶余额':state?.status==='unavailable'?'盒晶余额暂不可用，请重新读取':'盒晶余额待确认';session.crystalRow.setAttribute('aria-label',label);
    session.exchange.disabled=!current||busy||!session.service||state?.requiresReload===true;session.exchange.title=state?.requiresReload?'请刷新游戏后重新打开市场':state?.pending?'打开兑换窗口核对上次操作；余额确认前不能交易':valid?'1000盒币兑换1盒晶':'打开兑换窗口重新读取；余额确认前不能交易';
  }
  function syncMarketWallet(){
    if(marketWalletCurrent(marketWallet)){paintMarketWallet();return;}
    stopMarketWallet();const screen=modal,coinRow=screen?.querySelector('.farm-market-wallet'),coins=screen?.querySelector('.farm-market-coin-balance'),crystalRow=screen?.querySelector('.farm-market-crystals'),balance=screen?.querySelector('.farm-market-crystal-balance'),exchange=screen?.querySelector('.farm-market-exchange');if(!coinRow||!coins||!crystalRow||!balance||!exchange)return;
    const session={screen,context:marketWalletContext(),epoch:marketWalletEpoch,service:marketWalletService(),owner:{},coinRow,coins,crystalRow,balance,exchange,unsubscribe:null,exchangeMask:null,exchangeKeydown:null};marketWallet=session;session.isCurrent=()=>marketWalletCurrent(session);paintMarketWallet();
    if(!session.service||!session.isCurrent())return;session.unsubscribe=session.service.subscribe(value=>{if(session.isCurrent())paintMarketWallet(value);});session.service.refresh({isCurrent:session.isCurrent}).catch(()=>{});
  }
  function openMarketExchange(){
    const session=marketWallet;if(!marketWalletCurrent(session)||busy||session.exchange.disabled||!session.service)return false;
    const previous=document.querySelector('.bc-mask'),opened=session.service.open({owner:session.owner,onClose:()=>{detachMarketExchange(session);if(session.isCurrent())paintMarketWallet();}});if(!opened||!session.isCurrent())return false;
    const mask=document.querySelector('.bc-mask');
    // Only a mask created by this open belongs to the market. Keep Escape and
    // movement keys away from the game's document handler; inputs retain defaults.
    if(mask&&mask!==previous){
      detachMarketExchange(session);session.exchangeMask=mask;session.exchangeKeydown=event=>{
        if(!session.isCurrent()||session.exchangeMask!==mask)return;
        if(event.key==='Escape'){event.preventDefault();event.stopPropagation();session.service.close({owner:session.owner});return;}
        if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d'].includes(event.key))return;
        event.stopPropagation();const target=event.target;let editable=!!target?.closest?.('input,textarea,select')||target?.isContentEditable===true;
        for(let node=target;!editable&&node&&node!==mask;node=node.parentElement){const value=node.getAttribute?.('contenteditable');if(value===null||value===undefined)continue;const setting=String(value).toLowerCase();if(setting==='false')break;if(setting===''||setting==='true'||setting==='plaintext-only'){editable=true;break;}}
        if(!editable)event.preventDefault();
      };mask.addEventListener('keydown',session.exchangeKeydown);
    }
    return true;
  }
  function renderMarket(existing){
    if(!active||modal?.dataset.mode!=='market')return;
    const signature=JSON.stringify([marketTab,otherShelves,marketPage,farm?.level,!!farm?.supplies?.stock,busy,ownFarm(),seeds.length]);if(!existing&&modal.dataset.signature===signature){syncMarketWallet();return;}
    const panel=existing||modalPanel('农场市场');modal.dataset.mode='market';panel.classList.add('farm-market-dialog');
    modal.dataset.signature=signature;
    const screen=modal,current=()=>active&&modal===screen&&modal.dataset.mode==='market';
    const wallet=make('p','farm-market-wallet'),coinIcon=make('span','farm-market-coin-icon');coinIcon.setAttribute('aria-hidden','true');wallet.append(coinIcon,make('span','farm-market-coin-balance','—'));
    const crystals=make('p','farm-market-crystals'),crystalIcon=make('span','farm-market-crystal-icon');crystalIcon.setAttribute('aria-hidden','true');crystals.setAttribute('aria-live','polite');crystals.append(crystalIcon,make('span','farm-market-crystal-balance','—'));
    const atm=button('farm-market-atm','ATM提款',()=>{if(!current()||busy||typeof root.BoxGame?.openFrame!=='function')return;closeModal();root.BoxGame.openFrame('canvas/mall/atm/index.html','ATM提款');});atm.textContent='ATM提款';atm.disabled=busy||typeof root.BoxGame?.openFrame!=='function';
    const exchange=button('farm-market-exchange','兑换盒晶',()=>{if(current())openMarketExchange();});exchange.textContent='兑换盒晶';
    panel.append(make('h2','farm-market-title','农贸市场'),wallet,crystals,atm,exchange);syncMarketWallet();marketTabs(panel);
    const leaveMarket=button('farm-market-leave','离开农场市场',()=>{if(current())closeModal();});leaveMarket.textContent='离开市场';leaveMarket.tabIndex=-1;leaveMarket.setAttribute('aria-hidden','true');panel.append(leaveMarket);
    if(!farm){panel.append(make('p','farm-market-empty','正在读取农场…'));return;}
    if(supplies?.market(panel,current,marketTab))return;
    if(marketTab==='tools'){
      const water=button('farm-market-water','购买清水',()=>{if(current())showWater();});water.append(toolPicture(0),make('strong','','清水'),make('span','',Number.isSafeInteger(waterRules.unitPrice)?waterRules.unitPrice+'盒币 / 点':'暂时无法购买'));water.disabled=busy||!ownFarm()||!Number.isSafeInteger(waterRules.unitPrice);panel.append(water,make('p','farm-market-category-note','其它农具暂未开放'));return;
    }
    if(marketTab!=='seeds'){panel.append(make('p','farm-market-empty',marketTab==='backgrounds'?'农场背景暂未开放':'合成剂暂未开放'));return;}
    const shelf=marketRows(),pages=Math.max(1,Math.ceil(shelf.length/12));
    marketPage=Math.max(0,Math.min(pages-1,marketPage));
    if(moreSeeds.length){
      const label=otherShelves?'返回农贸市场':'更多种子';
      const swap=button('farm-market-more',label,()=>{
        if(!current()||busy)return;
        otherShelves=!otherShelves;marketPage=0;renderMarket();
      });
      swap.textContent=label;swap.disabled=busy;panel.append(swap);
      if(otherShelves)panel.append(make('span','farm-market-extra-title','更多种子'));
    }
    const grid=make('div','farm-market-grid');
    // Keep the twelve recorded slots and the original More Seeds listing.
    const snow=!otherShelves&&marketPage===1&&moreSeeds.find(row=>row.id==='22000048');
    if(snow&&!snow.researchOnly&&Number.isSafeInteger(snow.seedPrice)&&snow.seedPrice>=0){
      const level=buyLevel(snow),locked=level>number(farm.level);
      const quick=button('farm-ice-shortcut farm-market-snow','购买雪花种子',()=>{
        if(current()&&quick.isConnected&&!busy&&!quick.disabled&&!otherShelves&&marketPage===1)showPurchase(snow);
      });
      quick.disabled=busy||!ownFarm()||locked;
      quick.append(seedPicture(snow),make('strong','','雪花种子'),
        make('small','',locked?'农场 '+level+' 级可购':snow.seedPrice+' 盒币 / 颗'));
      panel.append(quick);
    }
    const rows=shelf.slice(marketPage*12,marketPage*12+12);
    for(const row of rows){
      const allowed=!row.researchOnly&&Number.isSafeInteger(row.seedPrice)&&row.seedPrice>=0,unlocked=buyLevel(row)<=number(farm.level),control=button('farm-market-item','购买'+row.name+'种子',()=>{if(current()&&allowed&&unlocked)showPurchase(row);});control.disabled=busy||!ownFarm();control.setAttribute('aria-disabled',String(!allowed||!unlocked));control.dataset.crop=String(row.id);
      if(modal.dataset.focusSeed===String(row.id))control.classList.add('farm-market-target');
      const price=make('span','farm-market-price',allowed?row.seedPrice+' 盒币':'研究获得');price.dataset.amount=allowed?String(row.seedPrice):'研究获得';
      control.append(seedPicture(row),make('strong','farm-market-item-name',row.name+'种子'),make('span','farm-market-growth',Number.isFinite(row.growthMs)?Math.ceil(row.growthMs/60000)+' 分钟':'成长时间：—'),price);
      seedHint(row,control,grid,current);
      if(!unlocked){const lock=make('span','farm-market-lock');lock.setAttribute('aria-hidden','true');control.append(lock);}grid.append(control);
    }
    for(let index=rows.length;index<12;index++){const empty=make('div','farm-market-item farm-market-item-empty');empty.setAttribute('aria-label','空市场位置'+(index+1));grid.append(empty);}panel.append(grid);
    const pagesBar=make('nav','farm-market-pages'),previous=button('farm-page-button','上一页市场',()=>{if(current()&&marketPage>0&&!busy){marketPage--;renderMarket();}}),next=button('farm-page-button','下一页市场',()=>{if(current()&&marketPage<pages-1&&!busy){marketPage++;renderMarket();}});previous.textContent='◀';next.textContent='▶';previous.disabled=busy||marketPage===0;next.disabled=busy||marketPage>=pages-1;pagesBar.append(previous,make('span','',marketPage+1+' / '+pages),next);panel.append(pagesBar);
  }
  function takeMarketBackdrop(){
    // The recorded purchase dialog sits above the current catalog page.
    // Keep that real view as an inert backdrop; its old callbacks already
    // reject the replaced modal identity, and it never joins the focus trap.
    const background=modal?.dataset.mode==='market'?modal:null;
    if(background){background.remove();modal=null;background.id='farmMarketBackdrop';background.setAttribute('aria-hidden','true');background.setAttribute('inert','');background.classList.add('farm-market-backdrop');}
    return background;
  }
  function showPurchase(row){
    if(!active||busy||!ownFarm()||!row||row.researchOnly||!Number.isSafeInteger(row.seedPrice)||row.seedPrice<0||buyLevel(row)>number(farm?.level))return false;
    preparePanel();const plot=modal?.dataset.mode==='market'?marketPlot:selectedPlot;
    const background=takeMarketBackdrop();
    closeDrawer();closeModal();purchaseContext={seedId:String(row.id),actor:actorAccount(),owner:viewOwner(),plot};purchaseQuantity=1;const panel=modalPanel('购买'+row.name+'种子');modal.dataset.mode='purchase';renderPurchase(panel);
    if(background){marketBackdrop=background;document.body.append(background);}
    return true;
  }
  function purchaseValid(){return Number.isSafeInteger(purchaseQuantity)&&purchaseQuantity>=1&&purchaseQuantity<=99;}
  function updatePurchaseControls(panel,row){
    const valid=purchaseValid(),cost=valid?purchaseQuantity*row.seedPrice:null;
    const text=panel.querySelector('.farm-purchase-cost');if(text){text.textContent=valid?String(cost):'请填写1至99的整数数量';if(valid)text.classList.remove('farm-purchase-invalid');else text.classList.add('farm-purchase-invalid');}
    const confirm=panel.querySelector('.farm-purchase-confirm');if(confirm){confirm.disabled=busy||!ownFarm()||!valid||row.researchOnly||buyLevel(row)>number(farm?.level)||cost>number(profile.coins);confirm.textContent=busy?'购买中…':'购买';}
    const minus=panel.querySelector('.farm-quantity-minus'),plus=panel.querySelector('.farm-quantity-plus');if(minus)minus.disabled=busy||!valid||purchaseQuantity<=1;if(plus)plus.disabled=busy||!valid||purchaseQuantity>=99;
  }
  async function purchaseSeeds(){
    const context=purchaseContext,row=knownSeed(context?.seedId);if(!active||busy||!row||!purchaseValid()||context.actor!==actorAccount()||context.owner!==viewOwner()||!ownFarm()||row.seedPrice*purchaseQuantity>number(profile.coins))return false;
    const warning=modal.querySelector('.farm-purchase-error');if(warning)warning.textContent='';
    const receipt=await act('buy',{...seedSelection(row),quantity:purchaseQuantity});
    if(!active||purchaseContext!==context||modal?.dataset.mode!=='purchase'||
      context.actor!==actorAccount()||context.owner!==viewOwner()||!ownFarm())return false;
    if(!receipt){
      const error=modal.querySelector('.farm-purchase-error');
      if(error)error.textContent=layer.querySelector('.farm-notice')?.textContent||'请稍后再试';
      return false;
    }
    if(marketBackdrop&&receipt!==true)showSeedReceipt(row,receipt,context);
    else{closeModal();showDrawer('seeds',context.plot,context.seedId);}
    return true;
  }
  function returnToMarket(seedId){
    closeModal();
    const panel=modalPanel('农场市场');modal.dataset.mode='market';renderMarket(panel);
    panel.querySelector('[data-crop="'+seedId+'"]')?.focus?.();
  }
  function showSeedReceipt(row,receipt,context){
    // Keep the current shelf inert while the player checks the receipt.
    const back=marketBackdrop,amount=back.querySelector('.farm-market-coin-balance');
    if(amount)amount.textContent=String(profile.coins);
    const current=()=>modal===screen&&active&&ownFarm()&&purchaseContext===context&&
      context.actor===actorAccount()&&context.owner===viewOwner();
    const resume=()=>{if(current())returnToMarket(row.id);};
    const panel=modalPanel('购买成功',resume),screen=modal;
    screen.dataset.mode='seedReceipt';panel.classList.add('farm-remove-dialog','farm-seed-receipt');
    const item=make('div','farm-bought-item'),count=make('strong','farm-bought-count','×'+receipt.quantity);
    item.append(seedPicture(row),count,make('span','farm-bought-message','已经放入农场仓库！'));
    item.setAttribute('aria-label',row.name+'种子 × '+receipt.quantity+'，已经放入农场仓库');
    const okay=button('farm-confirm farm-bought-okay','知道了',resume);okay.textContent='知道了';
    const use=button('farm-bought-use','去农场仓库',()=>{
      if(!current())return;
      closeModal();showDrawer('seeds',context.plot,context.seedId);
    });
    use.textContent='去农场仓库 ›';
    panel.append(make('h2','farm-bought-title','购买成功！'),item,okay,use);
    okay.focus?.();
  }
  function renderPurchase(existing){
    if(!active||modal?.dataset.mode!=='purchase'||!purchaseContext)return;
    const row=knownSeed(purchaseContext.seedId);if(!row||purchaseContext.actor!==actorAccount()||purchaseContext.owner!==viewOwner()){closeModal();return;}
    const mounted=modal.querySelector('.farm-purchase-dialog');if(!existing&&mounted){const input=mounted.querySelector('.farm-purchase-input'),cancel=mounted.querySelector('.farm-purchase-cancel');if(input)input.disabled=busy;if(cancel)cancel.disabled=busy;mounted.querySelector('.farm-purchase-balance').textContent='盒币：'+Math.max(0,Math.floor(number(profile.coins)));updatePurchaseControls(mounted,row);return;}
    const panel=existing||modalPanel('购买'+row.name+'种子');modal.dataset.mode='purchase';panel.classList.add('farm-purchase-dialog');panel.append(make('h2','farm-dialog-title',row.name+'种子'),seedPicture(row));
    const context=purchaseContext,screen=modal,current=()=>active&&modal===screen&&purchaseContext===context&&context.actor===actorAccount()&&context.owner===viewOwner();
    const detail=make('dl','farm-purchase-detail'),detailRow=(name,content)=>{const line=make('div','farm-purchase-row'),value=make('dd','farm-purchase-value');value.append(content);line.append(make('dt','farm-purchase-label',name),value);detail.append(line);};
    const growthMinutes=number(row.growthMs)/60000;detailRow('名称',make('span','farm-purchase-name',row.name+'种子'));detailRow('成长时间',make('span','farm-purchase-growth',growthMinutes>0&&Number.isSafeInteger(growthMinutes)?growthMinutes+' 分钟':timeText(number(row.growthMs))));
    const counter=make('div','farm-quantity'),minus=button('farm-quantity-minus','减少购买种子数量',()=>{if(!current()||busy)return;purchaseQuantity=Math.max(1,purchaseQuantity-1);input.value=String(purchaseQuantity);updatePurchaseControls(panel,row);}),plus=button('farm-quantity-plus','增加购买种子数量',()=>{if(!current()||busy)return;purchaseQuantity=Math.min(99,purchaseQuantity+1);input.value=String(purchaseQuantity);updatePurchaseControls(panel,row);}),input=make('input','farm-purchase-input');input.type='number';input.min='1';input.max='99';input.step='1';input.inputMode='numeric';input.setAttribute('aria-label','购买种子数量');input.value=purchaseValid()?String(purchaseQuantity):'';input.disabled=busy;input.addEventListener('input',()=>{if(!current()||busy)return;purchaseQuantity=/^[1-9]\d*$/.test(input.value)?Number(input.value):NaN;updatePurchaseControls(panel,row);});input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();event.stopPropagation();if(current())purchaseSeeds();}});counter.append(minus,input,plus);
    const confirm=button('farm-confirm farm-purchase-confirm','确认购买'+row.name+'种子',()=>{if(current())purchaseSeeds();}),cancel=button('farm-confirm farm-purchase-cancel','返回农场市场',()=>{if(!current()||busy)return;returnToMarket(row.id);});cancel.textContent='取消';cancel.disabled=busy;
    const error=make('p','farm-purchase-error');error.setAttribute('role','alert');
    detailRow('数量',counter);detailRow('价格',make('p','farm-purchase-cost'));panel.append(detail,make('p','farm-purchase-yield','预计产量：'+(Number.isSafeInteger(row.expectedYield)?row.expectedYield:'—')),make('p','farm-purchase-balance','盒币：'+Math.max(0,Math.floor(number(profile.coins)))),confirm,cancel,error);updatePurchaseControls(panel,row);
  }
  function showHarvest(){
    if(!active||busy||!ownFarm()||!farm)return false;
    preparePanel();closeModal();closeDrawer();
    const plot=farm.plots.find(row=>row.cropId&&row.ready);
    if(plot){showPlant(plot);return true;}
    message('还没有成熟的作物，稍等一会儿再来看看');return false;
  }
  function renderTools(guard){
    const group=make('div','farm-tools-list');
    [['water','浇水壶',0,'水：'+number(farm.water)],['sun','阳光',1,'阳光：'+number(farm.sun)]].forEach(([id,name,index,count])=>{
      const control=button('farm-tool-choice',name,guard(()=>{selectTool(id);closeDrawer();}));control.disabled=busy||!ownFarm();control.append(toolPicture(index),make('strong','',name),make('span','',count));group.append(control);
    });
    if(farm.boostRules){const boost=button('farm-tool-choice','魔晶增产工具',guard(()=>{selectTool('boost');closeDrawer();}));boost.append(make('span','farm-advanced-icon farm-crystal-icon'),make('strong','','魔晶增产'),make('span','','水晶：'+number(farm.magicCrystals)));boost.disabled=busy||!ownFarm();group.append(boost);}
    const harvest=button('farm-tool-choice','查看成熟作物',guard(showHarvest));harvest.append(toolPicture(2),make('strong','','收获'),make('span','','点击成熟作物'));harvest.disabled=busy;group.append(harvest);
    const study=button('farm-tool-choice','种子研究所',guard(showStudy));study.append(make('span','farm-advanced-icon farm-study-icon'),make('strong','','种子研究'),make('span','','种子、花粉与魔法水晶'));study.disabled=busy||!ownFarm();group.append(study);
    const butterflies=button('farm-tool-choice','蝴蝶之家',guard(showButterflies));butterflies.append(make('span','farm-advanced-icon farm-butterfly-icon'),make('strong','','蝴蝶之家'),make('span','','放飞到好友农场'));butterflies.disabled=busy;group.append(butterflies);
    drawer.append(group,make('p','farm-resource-note','浇水和阳光各照料一次，可以缩短成长时间并增加产量。资源会随时间恢复。'));
  }
  let visitAttempt='';
  function clearVisitGift(){
    visitAttempt='';layer?.querySelector('.farm-visit-receipt')?.remove();
    // 原农场的播种提示不能留在刚拜访的朋友家。
    clearTimeout(toastTimer);toastTimer=null;
    layer?.querySelector('.farm-notice')?.remove();
  }
  function showVisitReward(gift){
    layer.querySelector('.farm-visit-receipt')?.remove();
    const note=make('section','farm-visit-receipt');note.setAttribute('role','status');
    note.append(make('b','','友谊礼包 · 农场经验 +'+gift.xp));
    for(const [id,label] of [['free-speed','免费生长剂'],['free-food','免费营养剂']]){
      const line=make('span',''),img=make('img','');
      img.src='life/supplies/'+id+'.svg';img.alt='';
      line.append(img,make('strong','',label+' × '+gift.items[id]));note.append(line);
    }
    note.append(make('small','','已放入你的农场仓库 · 农具'));
    layer.append(note);setTimeout(()=>note.remove(),6500);
  }
  function visitKey(gift){return [actorAccount(),profile.server,gift.owner,gift.day].join(':');}
  // The first confirmed arrival opens the gift. A failed attempt can be
  // retried explicitly, never on every periodic farm refresh.
  function tryVisitGift(){
    const gift=farm?.friendGift,online=root.BoxOnline,room=online?.room;
    if(!active||busy||modal||drawer||ownFarm()||!gift?.available||!online?.ready||
        gift.owner!==viewOwner()||room?.scene!=='farm'||room.owner!==gift.owner||room.server!==profile.server||
        sourceTime()>=gift.resetAt||visitAttempt===visitKey(gift))return;
    visitAttempt=visitKey(gift);act('friendGift',{owner:gift.owner,day:gift.day});
  }
  function visitGift(features){
    const gift=farm.friendGift;
    if(ownFarm()||!gift||gift.owner!==viewOwner()||!Number.isSafeInteger(gift.day))return;
    const caption=gift.claimed?'已领取':!gift.remaining?'今日已领完':gift.full?'农具仓已满':'友谊礼包';
    const hint='每位好友每天 1 次，最多 '+gift.limit+' 份，早上 8 点更新。每份含 10 点农场经验和两种免费药剂各 1 件。';
    const pick=button('farm-visit-gift',gift.available?'领取友谊礼包，农场经验 +10 和两种免费药剂':'友谊礼包 · '+caption,()=>{
      if(!active||busy||ownFarm()||modal||features!==layer?.querySelector('.farm-features')||
         !gift.available||gift.owner!==viewOwner()||gift.day!==farm?.friendGift?.day)return;
      if(sourceTime()>=gift.resetAt){message('礼包正在换新，请稍候');refresh();return;}
      visitAttempt=visitKey(gift);act('friendGift',{owner:gift.owner,day:gift.day});
    });
    const icon=make('img');icon.src='UI/gui/gift.png';icon.alt='';icon.draggable=false;
    const body=make('span','');
    body.append(make('b','',caption),make('small','',gift.available?'经验 +10 · 药剂 ×2':'今日剩 '+gift.remaining+' 份'));
    pick.disabled=busy||!gift.available;pick.title=hint;pick.append(icon,body);features.append(pick);
    if((gift.claimed||gift.full)&&root.BoxSocial?.goHome){
      const actor=actorAccount(),server=profile.server;
      const tools=button('farm-visit-return','回农场看农具',()=>{
        if(!active||busy||modal||features!==layer?.querySelector('.farm-features')||
            actor!==actorAccount()||server!==profile.server||gift.owner!==viewOwner())return;
        root.BoxSocial.goHome({scene:'farm',onReady(){
          if(active&&viewOwner()===actor&&actorAccount()===actor&&profile.server===server)showDrawer('tools');
        }});
      });
      tools.disabled=busy;tools.textContent='回农场看农具 ›';features.append(tools);
    }
  }
  function activityRow(event,serverTime,inspect){
    const {kind,direction,name,value,at}=event,own=name===null;
    const care=kind==='friendWater'||kind==='friendSun';
    if(!Number.isSafeInteger(at)||at<0||at>serverTime||(!own&&(typeof name!=='string'||!name.trim())))return null;
    let words;
    if(direction==='growth'&&Number.isSafeInteger(value)&&value>=2){
      if(kind==='level')words='的农场升到了 '+value+' 级';
      if(kind==='openPlot')words='开启了第 '+value+' 个种植盆';
    }else if(!own&&(direction==='incoming'||direction==='outgoing')){
      const guest=direction==='incoming';
      if(kind==='friendGift')words=guest?'来拜访，领到了友谊礼包':'的农场领到了友谊礼包';
      if(kind==='closeWater')words=guest?'帮我关好了水龙头':'关好了水龙头';
      if(kind==='butterfly')words=guest?'送来一只蝴蝶照料庄稼':'的农场放飞了蝴蝶';
      if(care){
        const crop=crops.find(row=>row.id===event.cropId);
        if(!crop||!Number.isSafeInteger(value)||value<1||value>farm.plots.length||
            (guest&&(!Number.isSafeInteger(event.plantedAt)||event.plantedAt<0)))return null;
        words=(guest?'给我的':'的')+'第 '+value+' 盆'+crop.name+(kind==='friendWater'?'浇了水':'播撒了阳光');
      }
    }
    if(!words)return null;
    const d=new Date(at+8*3600000),pad=n=>String(n).padStart(2,'0');
    const stamp=pad(d.getUTCHours())+':'+pad(d.getUTCMinutes());
    const day=Math.floor((serverTime+8*3600000)/86400000)-Math.floor((at+8*3600000)/86400000);
    const when=(day===0?'今天':day===1?'昨天':pad(d.getUTCMonth()+1)+'月'+pad(d.getUTCDate())+'日')+' '+stamp;
    const row=make('li','farm-activity-line'),text=make('span','');
    if(direction==='outgoing')text.append(make('span','',care?'我给':kind==='closeWater'?'我帮':'我在'));
    text.append(make('b',own?'is-me':'',own?'我':name),make('span','',words));
    const end=make('div','farm-activity-when');
    end.append(make('time','',when));
    if(care&&direction==='incoming'){
      const label='查看第 '+value+' 盆'+knownCrop(event.cropId).name+'的'+(kind==='friendWater'?'浇水':'阳光')+'记录';
      const see=button('farm-activity-plant',label,()=>inspect(event,see));
      see.textContent='看这盆';end.append(see);
    }
    row.append(make('i','farm-activity-'+kind),text,end);return row;
  }
  async function showNeighbors(){
    if(!active||busy||!ownFarm())return;
    preparePanel();closePanels();hideTip();
    const actor=actorAccount(),server=profile.server,panel=modalPanel('农场邻居'),screen=modal;
    screen.dataset.mode='neighbors';
    const current=()=>active&&ownFarm()&&modal===screen&&actor===actorAccount()&&server===profile.server;
    const note=make('p','farm-neighbor-read','正在翻开邻居名册…');panel.append(note);
    try{
      if(!root.BoxFarmNeighbors)await root.BoxSceneLoading.prepareFarmNeighbors();
      if(!current())return;
      note.remove();
      screen.neighborsTick=root.BoxFarmNeighbors.open({panel,make,button,current,close:closeModal});
    }catch(error){
      if(current()){closeModal();message('邻居名册载入失败，请再点一次邻居。',true);}
    }
  }
  function showActivity(){
    if(!active||busy||!ownFarm())return;
    preparePanel();closePanels();hideTip();
    const actor=actorAccount(),server=profile.server,panel=modalPanel('农场动态'),screen=modal;
    screen.dataset.mode='activity';panel.classList.add('farm-activity-dialog');
    const current=()=>active&&ownFarm()&&modal===screen&&actor===actorAccount()&&server===profile.server;
    let page=0,rows=[],entries=[],loading=false;
    const list=make('ol','farm-activity-list'),foot=make('div','farm-activity-foot'),status=make('span','');
    list.setAttribute('aria-live','polite');
    const control=(name,label,onClick)=>{
      const el=button('farm-activity-control',label,()=>{if(current()&&!loading)onClick();});
      el.textContent=name;return el;
    };
    const prev=control('上一页','动态上一页',()=>{if(page>0){page--;draw();}});
    const next=control('下一页','动态下一页',()=>{if((page+1)*5<rows.length){page++;draw();}});
    const reload=control('刷新','刷新农场动态',load);
    foot.append(reload,prev,status,next);
    panel.append(make('h2','','农场动态'),make('p','','我和好友的农场故事 · 最近 20 条'),list,foot);
    // Reading a recorded visit is never a harvest or care action. Bind the
    // shortcut to the original planting even when the host replants the same seed.
    async function inspect(event,see){
      if(!current()||busy||loading||!see.isConnected||see.disabled||!entries.includes(event))return;
      loading=true;see.disabled=true;see.textContent='核对中';
      // Don't use a poll started before this click to choose the planting.
      if(refreshTask?.token===requestRevision)await refreshTask.promise;
      if(!current())return;
      const data=await refresh();
      if(!current())return;
      loading=false;
      if(!data?.farm||data.farm!==farm||!see.isConnected){
        see.disabled=false;see.textContent='再试一次';return;
      }
      const plot=farm.plots.find(row=>row.id===event.value-1);
      if(!plot?.unlocked||plot.cropId!==event.cropId||plot.plantedAt!==event.plantedAt){
        entries.forEach((other,index)=>{
          if(other.direction!=='incoming'||other.value!==event.value||
              other.cropId!==event.cropId||other.plantedAt!==event.plantedAt)return;
          const control=rows[index].querySelector('.farm-activity-plant');
          if(!control)return;
          control.disabled=true;control.textContent='原株已不在';
          control.setAttribute('aria-label','第 '+event.value+' 盆原株已不在');
        });
        return;
      }
      if(!plot[event.kind==='friendWater'?'watered':'sunned']){
        see.textContent='暂未核实';return;
      }
      showPlant(plot);
    }
    function draw(note){
      const pages=Math.max(1,Math.ceil(rows.length/5));
      status.textContent=(page+1)+' / '+pages;prev.disabled=!page;next.disabled=page+1>=pages;
      reload.disabled=loading;
      list.replaceChildren(...(rows.length?rows.slice(page*5,page*5+5):[make('li','farm-activity-empty',note||'还没有新动态。去好友的农场串串门吧！')]));
    }
    async function load(){
      page=0;rows=[];entries=[];loading=true;draw('正在翻开农场手记…');
      try{
        const data=await root.BoxAPI.request('/api/farm/activity',{adoptProfile:false});
        if(!current())return;
        if(!Array.isArray(data.events)||data.events.length>20||!Number.isSafeInteger(data.serverTime))throw new Error();
        entries=data.events;
        rows=entries.map(row=>activityRow(row,data.serverTime,inspect));
        if(rows.some(row=>!row))throw new Error();
        loading=false;draw();
      }catch(error){
        if(!current())return;
        rows=[];loading=false;draw('暂时读不到动态。请等农场连接好再点刷新。');
      }
    }
    load();
  }
  let pumpkin=null;
  function inPumpkinFarm(){
    const p=root.BoxAPI?.getProfile?.()||profile;
    return active&&ownFarm()&&actorAccount()===viewOwner()&&p.scene==='farm'&&p.visitOwner===p.account&&
      p.visitTeamId==null&&p.server===profile.server&&farm?.owner?.account===p.account;
  }
  function pumpkinEntry(area){
    const gift=farm.pumpkinBasket;
    if(!ownFarm()||!gift)return;
    const b=button('farm-scene-feature farm-pumpkin-entry','小灰猪的灰姑娘梦 · 南瓜篮',()=>{
      if(active&&!busy&&area===layer?.querySelector('.farm-features')&&ownFarm())showPumpkin();
    });
    b.disabled=busy;b.title='小灰猪的灰姑娘梦';
    const label=make('span','','南瓜篮');
    label.append(make('small','',gift.expired?'已结束':gift.claimed?'今日已领':gift.canClaim?'领 '+gift.quantity+' 颗':'查看'));
    b.append(make('i'),label);area.append(b);
  }
  async function showPumpkin(){
    if(!inPumpkinFarm()){message('请先回到自己的农场，等场景同步。',true);return;}
    preparePanel();closePanels();
    if(!pumpkin){
      const panel=modalPanel('小灰猪的灰姑娘梦'),screen=modal;
      panel.append(make('p','','正在打开南瓜篮…'));
      try{
        if(!root.createPumpkinBasket)await root.BoxSceneLoading.preparePumpkinBasket();
        if(modal!==screen)return;
        if(!inPumpkinFarm()||busy){closeModal();return;}
        pumpkin=root.createPumpkinBasket({
          make,button,act,own:inPumpkinFarm,refresh,message,uuid:waterRequestId,time:sourceTime,
          get actor(){return actorAccount();},get server(){return profile.server;},
          get busy(){return busy;},get farm(){return farm;},paint:()=>renderAdvanced(true),
          seed:knownSeed,art:seedPicture,bag:id=>showDrawer('seeds',null,id),market:showMarket,
          current:el=>!!modal&&modal===el.parentNode&&advancedMode==='pumpkin'
        });
      }catch(error){
        if(modal===screen){closeModal();message('南瓜篮载入失败，请再试一次。',true);}
        return;
      }
    }
    pumpkin.reset();advancedMode='pumpkin';renderAdvanced(true);
    if(sourceTime()>=farm.pumpkinBasket?.nextAt)refresh();
  }
  function renderFeatures(){
    if(!layer||!farm)return;const signature=JSON.stringify([farm.tap,viewerResources.waterSaving,viewerResources.water,farm.visitors,farm.pollen?.flights,farm.friendGift,viewerResources.yam,inFriendField(),farm.pumpkinBasket,farm.prince,farm.talentGarden,farm.fortuneGarden,farm.deer,farm.green,busy,ownFarm()]);if(signature===featureSignature)return;featureSignature=signature;
    layer.querySelector('.farm-features')?.remove();const features=make('div','farm-features');
    const tapActor=actorAccount(),tapOwner=viewOwner(),tapRound=farm.tap?.totalClosed,sign=savingSign();
    const faucet=button('farm-scene-feature farm-faucet','关闭漏水水龙头',()=>closeFaucet(tapActor,tapOwner,tapRound));
    faucet.disabled=busy||!farm.tap?.leaking;faucet.dataset.leaking=String(!!farm.tap?.leaking);
    if(sign){
      const note=make('span','farm-tap-sign');
      note.append(make('b','',sign.text),make('span','',sign.total));
      faucet.append(note);faucet.setAttribute('aria-description',sign.text+'，'+sign.total+'。每家限一滴。');
    }
    if(farm.tap?.leaking)faucet.append(make('span','farm-leak-drop'));
    const study=button('farm-scene-feature farm-study-bottle','种子研究所',showStudy);study.disabled=busy||!ownFarm();
    const butterflies=button('farm-scene-feature farm-butterfly-home','蝴蝶之家',showButterflies);butterflies.disabled=busy;
    for(const [control,label] of [[faucet,sign?'每位好友限一滴，最多 20 滴':farm.tap?.leaking?'关闭漏水水龙头':'水龙头已经关好了'],[study,'种子研究所'],[butterflies,'蝴蝶之家']]){
      control.addEventListener('pointerenter',()=>{if(!tip||drawer||modal)return;hideTip();tip.textContent=label;tip.style.left=(control===faucet?812:control===study?178:316)+'px';tip.style.top=(control===faucet?125:415)+'px';tip.hidden=false;});control.addEventListener('pointerleave',hideTip);features.append(control);
    }
    pollen?.features(features);pumpkinEntry(features);prince?.entry(features);garden?.entry(features);fortune?.entry(features);deer?.entry(features);green?.entry(features);visitGift(features);yam?.entry(features);
    const guide=button('farm-scene-feature farm-guide-hotspot','农场攻略',()=>{if(!ownFarm()){message('请回自己的农场查看攻略');return;}preparePanel();closeModal();closeDrawer();root.BoxFarmGuide?.open?.();});guide.title='农场攻略';guide.disabled=busy;
    const delivery=button('farm-scene-feature farm-delivery-hotspot','农场送货',()=>{if(!ownFarm()){message('请回自己的农场送货');return;}preparePanel();closeModal();closeDrawer();root.BoxFarmDelivery?.open?.();});delivery.title='农场送货';delivery.disabled=busy;
    if(ownFarm()){
      const news=button('farm-news-sign','动态',showActivity);news.textContent='动态';news.disabled=busy;
      const neighbors=button('farm-news-sign farm-neighbors-sign','邻居',showNeighbors);
      neighbors.textContent='邻居';neighbors.disabled=busy;
      features.append(news,neighbors);
    }
    features.append(guide,delivery);layer.append(features);
  }
  function showPrince(section){
    if(!active||busy||!ownFarm()||!farm?.prince||!prince)return false;
    preparePanel();closeDrawer();progressMode='';hideTip();prince.reset(section==='gift'?'gift':'seeds');advancedMode='prince';renderAdvanced(true);return true;
  }
  function showTalentGarden(){
    if(!active||busy||!ownFarm()||!farm?.talentGarden||!garden)return false;
    preparePanel();closeDrawer();progressMode='';hideTip();garden.reset();advancedMode='talent';renderAdvanced(true);return true;
  }
  function showYam(){
    if(!active||busy||!inFriendField()||!viewerResources.yam||!yam)return false;
    preparePanel();closeDrawer();progressMode='';hideTip();yam.reset();advancedMode='yam';renderAdvanced(true);return true;
  }
  function showGreen(){
    if(!active||busy||!ownFarm()||!farm?.green||!green)return false;
    preparePanel();closeDrawer();progressMode='';hideTip();green.reset();advancedMode='green';renderAdvanced(true);return true;
  }
  function showDeer(){
    if(!active||busy||!ownFarm()||!farm?.deer||!deer)return false;
    preparePanel();closeDrawer();progressMode='';hideTip();deer.reset();advancedMode='deer';renderAdvanced(true);return true;
  }
  function showFortune(){
    if(!active||busy||!ownFarm()||!farm?.fortuneGarden||!fortune)return false;
    preparePanel();closeDrawer();progressMode='';hideTip();fortune.reset();advancedMode='fortune';renderAdvanced(true);return true;
  }
  function showCenter(prefer){
    if(!active||busy||!ownFarm()||!center?.choose(prefer))return false;
    const note=layer?.querySelector('.farm-notice');
    if(note&&note.dataset.error!=='true')note.hidden=true;
    preparePanel();closeDrawer();progressMode='';hideTip();advancedMode='center';renderAdvanced(true);return true;
  }
  function showStarStudy(){
    if(!active||busy||!ownFarm()||!farm?.starStudy)return false;
    preparePanel();closeDrawer();progressMode='';hideTip();advancedMode='star';renderAdvanced(true);return true;
  }
  function showStudy(recipeId){if(!active||busy)return false;if(!ownFarm()){message('种子研究所由农场主人使用');return false;}preparePanel();closeDrawer();progressMode='';hideTip();advancedMode='study';if(recipes.some(row=>row.id===recipeId))selectedRecipe=recipeId;if(!selectedRecipe)selectedRecipe=recipes[0]?.id||'';renderAdvanced(true);return true;}
  function relinkVisit(){
    const book=root.BoxMissions;
    if(book?.visible&&book.state?.active?.id==='1007'&&document.querySelector('.mission-route')?.disabled&&missionVisit())book.relink?.();
  }
  function missionVisit(){
    return active&&!busy&&inFriendField()&&root.BoxSocial?.ownerForScene?.('farm')===viewOwner()&&typeof root.BoxSocial.goHome==='function';
  }
  function studyAtHome(){
    const opened=root.BoxMissions?.opened;
    if(missionVisit()&&!modal&&!drawer)returnFromVisit(async current=>{
      const live=root.BoxOnline,actor=actorAccount();
      const valid=()=>current()&&!root.BoxMissions?.visible&&opened===root.BoxMissions?.opened&&
        root.BoxSocial?.ownerForScene?.('farm')===actor;
      if(!valid())return;
      try{if(live?.ensureSceneProfile)await live.ensureSceneProfile({isCurrent:valid});}
      catch{if(valid())message('农场尚未同步，请稍后从任务书重试。',true);return;}
      const p=root.BoxAPI?.getProfile?.(),room=live?.room;
      if(valid()&&live===root.BoxOnline&&live?.ready&&room?.scene==='farm'&&room.owner===actor&&room.teamId==null&&
        p?.scene==='farm'&&p.visitOwner===actor&&p.visitTeamId==null&&room.server===p.server)showStudy();
    });
  }
  // A local route only. Do not cache a stock count, exchange quote or a butterfly.
  const goalKey='box-farm-pollen-goal-v1';
  let pollenTarget,goalRead=null;
  function savePollenGoal(next){
    pollenTarget=next;goalRead=null;
    try{
      if(next?.server)root.sessionStorage?.setItem(goalKey,JSON.stringify(next));
      else root.sessionStorage?.removeItem(goalKey);
    }catch{}
  }
  function goalPlan(source,id){
    if(source==='center')return center?.pollenPlan?.(id);
    if(source==='star'&&id==='star')return farm?.starStudy?.rules;
    if(source!=='study')return null;
    const r=recipes.find(row=>row.id===id);
    return r&&{seedId:r.resultId,pollen:r.pollen,pollenCost:r.pollenQuantity};
  }
  function pollenGoal(){
    if(!active||!farm||farm.owner?.account!==viewOwner())return null;
    if(pollenTarget===undefined){
      try{pollenTarget=JSON.parse(root.sessionStorage?.getItem(goalKey)||'null');}catch{pollenTarget=null;}
    }
    const g=pollenTarget;
    if(!g)return null;
    if(!actorAccount()||g.account!==actorAccount()||g.server!==seedServer()){savePollenGoal(null);return null;}
    const {source,recipeId,seedId,pollen,cost}=g;
    if(!['center','study','star'].includes(source)||typeof recipeId!=='string'||!/^(star|study-[a-z]{1,30})$/.test(recipeId)||
       typeof seedId!=='string'||!/^\d{8}$/.test(seedId)||!knownCrop(seedId)||
       !['white','red','purple','three','five','seven'].includes(pollen)||!Number.isSafeInteger(cost)||cost<1||cost>9999)return null;
    const goal={source,recipeId,seedId,name:knownCrop(seedId).name,pollen,cost,stock:null,missing:null};
    if(viewOwner()!==actorAccount())return farmReadOnly?goal:null;
    const plan=goalPlan(source,recipeId),stock=farm.pollen?.stock?.[pollen]??0;
    if(!ownFarm()||!farm.pollen?.stock||plan?.seedId!==seedId||plan.pollen!==pollen||plan.pollenCost!==cost||
       !Number.isSafeInteger(stock)||stock<0)return null;
    return {...goal,stock,missing:Math.max(0,cost-stock)};
  }
  function collectForRecipe(id,source,recipeId='star'){
    if(!active||busy||!ownFarm()||actorAccount()!==viewOwner()||advancedMode!==source)return;
    const plan=goalPlan(source,recipeId);
    savePollenGoal(plan?.pollen===id?{source,recipeId,account:actorAccount(),server:seedServer(),
      seedId:plan.seedId,pollen:id,cost:plan.pollenCost}:null);
    pollen?.goCollect(id);
  }
  function goalPanel(panel){
    return active&&!busy&&advancedMode==='butterfly'&&!!modal&&modal===panel?.parentNode;
  }
  function forgetPollenGoal(panel){
    if(goalPanel(panel)){savePollenGoal(null);renderAdvanced(true);}
  }
  async function returnPollenGoal(panel){
    if(!goalPanel(panel)||!ownFarm()||!pollenGoal()||goalRead===requestRevision)return false;
    const target=pollenTarget,{account,server,source,recipeId}=target;
    const home=p=>p?.account===account&&String(p.server??'')===server&&p.scene==='farm'&&
      (!p.visitOwner||p.visitOwner===account)&&p.visitTeamId==null;
    const live=root.BoxOnline,epoch=live?.sceneEpoch;
    const aligned=()=>{
      const room=live?.room;
      return root.BoxOnline===live&&live?.sceneEpoch===epoch&&home(root.BoxAPI?.getProfile?.()||profile)&&(!live||live.ready&&room?.scene==='farm'&&
        room.owner===account&&String(room.server)===server&&room.teamId==null);
    };
    if(!aligned()){message('请等自家农场连好后再核对配方。',true);return false;}
    const token=++requestRevision;
    goalRead=token;
    const current=()=>goalRead===token&&target===pollenTarget&&contextValid(token,account,account)&&
      !busy&&ownFarm()&&advancedMode==='butterfly'&&modal?.dataset.mode==='butterfly';
    try{
      const data=await root.BoxAPI.request('/api/farm',{adoptProfile:false});
      if(!current())return false;
      if(!aligned()||!home(data.profile)||data.farm?.owner?.account!==account||data.readOnly||
        !Number.isSafeInteger(data.serverTime)||data.serverTime<clockAt||
        Number.isSafeInteger(profile.revision)&&!(data.profile.revision>=profile.revision)||
        !Number.isSafeInteger(data.farm.pollen?.stock?.[target.pollen])){
        message('暂时无法核对自家配方，请重新读取。',true);return false;
      }
      accept(data,true);
      if(!current())return false;
      if(!pollenGoal()){savePollenGoal(null);message('配方有变化，请重新选择。',true);return false;}
      requestRevision++;
      return source==='center'?showCenter(recipeId):source==='study'?showStudy(recipeId):showStarStudy();
    }catch{
      if(current())message('暂时读不到农场，请重新核对配方。',true);
      return false;
    }finally{if(goalRead===token)goalRead=null;}
  }
  function returnToButterflies(panel){
    if(modal&&modal===panel.parentNode)returnFromVisit(showButterflies);
  }
  function returnFromVisit(openTool){
    const actor=actorAccount(),server=seedServer(),owner=viewOwner();
    const here=()=>active&&actor===actorAccount()&&server===seedServer();
    if(!here()||busy||owner===actor)return;
    root.BoxSocial.goHome({scene:'farm',async onReady(){
      if(!here()||viewOwner()!==actor)return;
      const token=requestRevision;
      if(!farm)await refresh();
      const current=()=>token===requestRevision&&here()&&viewOwner()===actor&&farm&&ownFarm()&&!modal&&!drawer;
      if(current())return openTool(current);
    }});
  }
  async function loadFriends(){
    if(friendsTask)return friendsTask;
    const actor=actorAccount(),owner=viewOwner();
    const current=()=>task===friendsTask&&active&&actorAccount()===actor&&viewOwner()===owner;
    const task=root.BoxAPI.request('/api/friends',{adoptProfile:false}).then(data=>{if(!current())return [];friendChoices=Array.isArray(data.friends)?data.friends:[];if(!selectedFriend||!friendChoices.some(user=>user.account===selectedFriend))selectedFriend=friendChoices[0]?.account||'';if(advancedMode==='butterfly')renderAdvanced(true);return friendChoices;}).catch(error=>{if(current())message(error.message,true);return [];}).finally(()=>{if(friendsTask===task)friendsTask=null;});friendsTask=task;return task;
  }
  function showButterflies(){if(!active||busy)return false;preparePanel();closeDrawer();progressMode='';hideTip();advancedMode='butterfly';renderAdvanced(true);loadFriends();return true;}
  function renderAdvanced(force=false){
    if(!active||!farm||!advancedMode)return;const mode=advancedMode;
    const signature=JSON.stringify([mode,selectedRecipe,selectedFriend,farm.butterflies,farm.pollen,mode==='slow'?farm.visitors:null,mode==='pumpkin'?[farm.pumpkinBasket,farm.level]:null,farm.breeding,farm.prince,farm.talentGarden,farm.fortuneGarden,farm.deer,farm.green,farm.starStudy,farm.seedCenter,farm.produce,farm.supplies,farm.seeds,farm.magicCrystals,profile.coins,recipes.map(recipe=>[recipe.id,recipe.pricingVersion,recipe.coinFee,recipe.quoteHash]),breedTickets.get(breedKey(selectedRecipe)),viewerResources,friendChoices,busy,ownFarm()]);
    if(!force&&modal?.dataset.signature===signature)return;
    const title=mode==='pumpkin'?'小灰猪的灰姑娘梦':mode==='green'?'绿色小能手':mode==='yam'?'迷路的地瓜':mode==='deer'?'麋鹿的心愿':mode==='fortune'?'财气到 · 摇钱树':mode==='talent'?'达人种子大兑换':mode==='prince'?'王子的使命':mode==='star'?'满天星培育':mode==='center'?'种子培育中心':mode==='study'?'种子研究所':mode==='slow'?'来访的蝴蝶':'蝴蝶之家';
    const panel=modalPanel(title);modal.dataset.mode=mode;modal.dataset.signature=signature;
    panel.classList.add('farm-advanced-dialog');panel.append(make('h2','farm-dialog-title',title));
    if(mode==='slow'){pollen?.confirm(panel);return;}
    if(mode==='yam'){yam?.render(panel);return;}
    if(mode==='pumpkin'){pumpkin?.render(panel);return;}
    if(mode==='green'){green?.render(panel);return;}
    if(mode==='deer'){deer?.render(panel);return;}
    if(mode==='fortune'){fortune?.render(panel);return;}
    if(mode==='talent'){garden?.render(panel);return;}
    if(mode==='prince'){prince?.render(panel);return;}
    if(mode==='center'){center?.render(panel);return;}
    if(mode==='star'){
      pollen?.star(panel);
      const link=center?.trigger(panel,true);if(link)panel.append(link);
      return;
    }
    const resources=ownFarm()?{magicCrystals:farm.magicCrystals,butterflies:farm.butterflies||[]}:viewerResources;
    const balance=make('p','farm-magic-balance');balance.append(make('span','farm-advanced-icon farm-crystal-icon'),make('b','','我的魔法水晶：'+number(resources.magicCrystals)));panel.append(balance);
    if(mode==='study'){
      const link=center?.trigger(panel);if(link)balance.append(link);
      if(farm.starStudy&&pollen){
        const go=button('farm-pollen-guide','满天星培育',()=>{
          if(!busy&&modal===panel.parentNode)showStarStudy();
        });
        go.textContent='满天星 · '+({idle:'研发',research:'研发中',ready:'换种子'})[farm.starStudy.phase];
        go.disabled=busy;balance.append(go);
      }
      const jobs=make('div','farm-study-jobs');for(let index=0;index<number(rules.breedingSlots||3);index++){
        const job=(farm.breeding||[])[index],slot=button('farm-study-slot',job?'领取培育好的种子':'空培育瓶',()=>{if(job?.ready&&modal===panel.parentNode)act('collectBreed',{jobId:job.id});});slot.disabled=busy||!job?.ready;
        if(job){slot.dataset.job=job.id;slot.append(seedPicture(knownSeed(job.resultId)??knownCrop(job.resultId)),make('b','',knownCrop(job.resultId)?.name+' × '+job.resultQuantity),make('span','farm-study-time',studyTime(job)));}
        else slot.append(make('span','farm-advanced-icon farm-study-icon'),make('span','','空培育瓶'));
        supplies?.studySlot(job,slot);jobs.append(slot);
      }panel.append(jobs);
      const choice=make('select','farm-recipe-choice');choice.setAttribute('aria-label','种子培育配方');for(const recipe of recipes){const option=make('option','',knownCrop(recipe.resultId)?.name+'种子'+(recipe.pollen?' · '+(pollen?.colour(recipe.pollen)||'花粉')+'培育':''));option.value=recipe.id;option.selected=recipe.id===selectedRecipe;choice.append(option);}choice.value=selectedRecipe;choice.disabled=busy;choice.addEventListener('change',()=>{selectedRecipe=choice.value;renderAdvanced(true);});panel.append(choice);
      const recipe=recipes.find(row=>row.id===selectedRecipe);if(recipe){
        const ticket=breedTickets.get(breedKey(recipe.id)),quoted=recipeQuoteValid(recipe);
        const flower=recipe.pollen?pollen?.colour(recipe.pollen):'';
        const cost=[recipe.inputQuantity+' 颗'+knownCrop(recipe.inputId)?.name+'种子'];
        if(recipe.pollen)cost.push(recipe.pollenQuantity+' 份'+flower);
        cost.push(recipe.crystalCost+' 魔法水晶',quoted?recipe.coinFee+' 盒币':'报价待刷新');
        const block=breedBlock(recipe);
        panel.append(make('p','farm-recipe-detail',cost.join(' + ')+' → '+recipe.resultQuantity+' 颗'+knownCrop(recipe.resultId)?.name+'种子'),
          make('p','farm-recipe-duration','培育 '+timeText(number(recipe.durationMs))+' · 配方 LV '+recipe.level+' · 结果种植 LV '+number(knownCrop(recipe.resultId)?.level)));
        if(recipe.pollen){
          const stock=number(farm.pollen?.stock?.[recipe.pollen]);
          const note=make('p','farm-study-pollen','已有'+flower+' × '+stock+' · '+(ticket?'核对中':block||'材料齐全'));
          const go=button('farm-pollen-guide','去蝴蝶之家采集'+flower,()=>{
            if(!busy&&modal===panel.parentNode&&ownFarm())collectForRecipe(recipe.pollen,'study',recipe.id);
          });
          go.textContent='去采粉';go.disabled=busy;note.append(go);panel.append(note);
        }
        if(ticket)panel.append(make('p','farm-recipe-pending','上次培育结果待核对，本次仍按原报价 '+ticket.coinFee+' 盒币确认，不会重复扣费。'));
        const start=button('farm-confirm','开始培育种子',()=>{if(modal===panel.parentNode)startBreed(recipe);});
        start.textContent=ticket?'核对此次培育':'开始培育';start.disabled=busy||!ownFarm()||(!ticket&&!!block);
        if(!ticket&&block)start.title=block;panel.append(start);
      }else panel.append(make('p','farm-readonly','正在读取培育配方，请稍后重试'));
    }else{
      pollen?.house(panel,resources);
    }
  }
  function sideControl(label,icon,side,index,fn,caption=label){
    const control=button('farm-side-button farm-side-'+side,label,fn);control.style.top=(side==='left'?68+index*47:83+index*64)+'px';
    const picture=make('img');picture.src=icon;picture.alt='';picture.draggable=false;control.append(picture,make('span','',caption));return control;
  }
  function mount(){
    if(layer)return;
    layer=make('div','box-farm-layer');layer.id='farmLayer';layer.setAttribute('aria-label','农场');
    header=make('div','farm-status-header');field=make('div','farm-field');tip=make('div','farm-plot-tip');tip.setAttribute('role','tooltip');tip.hidden=true;layer.append(field,header,tip);
    layer.append(sideControl('农场好礼送不停','UI/gui/gift.png','left',0,()=>{preparePanel();closeModal();closeDrawer();root.BoxTimedEvents?.openFarmGifts?.();},'礼包'),sideControl('种子','UI/gui/gift.png','left',4,()=>showDrawer('seeds')),sideControl('仓库','UI/bb_button/backpack.png','left',1,()=>showDrawer('produce')),sideControl('工具','UI/bb_button/magic.png','left',5,()=>showDrawer('tools')));
    layer.append(sideControl('市场','UI/gui/store.svg','right',0,showMarket),sideControl('出售','UI/bb_button/backpack.png','right',1,()=>showDrawer('produce')),sideControl('小家','UI/bb_button/home.png','right',2,()=>root.BoxScenes?.load('home')));
    if(root.BoxBrewing)layer.append(sideControl('合成精灵配方','life/supplies/fusion.svg','left',6,()=>{
      if(busy||!ownFarm()){if(!ownFarm())message('请回自己的农场合成配方。');return;}
      preparePanel();closeModal();closeDrawer();root.BoxBrewing.open();
    },'合成'));
    layer.append(sideControl('幸运格子','UI/gui/gift.png','right',3,showLuckyFarm));
    taskBadges=['任务','进阶农场任务'].map((label,index)=>{
      const badge=sideControl(label,ART+'field/task-badge.svg','left',2+index,()=>{
        if(badge.parentNode===layer&&!badge.hidden)showTasks(index===1);
      },'农场任务');
      badge.classList.add('farm-task-badge');layer.append(badge);return badge;
    });
    layer.addEventListener('pointerdown',stopEvent);layer.addEventListener('click',stopEvent);
    layer.addEventListener('keydown',event=>{if(handleKeydown(event))return;if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(drawer)closeDrawer();else{cancelSunWalk();renderSunDrops();selectedTool='';layer.dataset.tool='';hideTip();}}});
    document.body.append(layer);document.body.classList.add('box-farm-active');
    displayTimer=setInterval(updateTimers,1000);pollTimer=setInterval(()=>{if(!busy)refresh();},5000);render();
  }
  function leave(){
    clearVisitGift();pollen?.reset();center?.clear();friendsTask=null;friendChoices=[];selectedFriend='';
    active=false;requestRevision++;busy=false;cancelSunWalk();clearInterval(displayTimer);clearInterval(pollTimer);clearTimeout(toastTimer);closeModal();closeDrawer();
    layer?.remove();layer=null;taskBadges=[];activeSunId='';challengeBoard=false;header=null;field=null;tip=null;farm=null;marketPlot=null;selectedTool='';headerSignature='';plotSignature='';drawerSignature='';featureSignature='';sunSignature='';document.body.classList.remove('box-farm-active');
  }
  function sceneChanged(id){
    if(String(id)!=='farm'){if(active||layer)leave();return;}
    if(!active){active=true;requestRevision++;profile=root.BoxAPI?.getProfile?.()||profile;mount();refresh();}
  }
  function handleHotspot(id){
    stopRay();
    if(!active)return false;
    if(['farmMarket','seedShop'].includes(String(id))){showMarket();return true;}
    if(id==='farmPumpkinBasket'&&ownFarm()&&!busy){showPumpkin();return true;}
    if(['farmData','farmSeed','farmSeeds'].includes(String(id))){showDrawer('seeds');return true;}
    if(['farmFlip','luckyFarm','farmLucky'].includes(String(id))){showLuckyFarm();return true;}
    if(['farmTools','scarecrow','farmScarecrow'].includes(String(id))){showDrawer('tools');return true;}
    if(['farmDelivery','farmTruck','farmProduce'].includes(String(id))){showDrawer('produce');return true;}
    if(['farmStudy','seedStudy','FarmHomeStudy','farmResearch'].includes(String(id))){showStudy();return true;}
    if(['farmButterfly','butterFly','butterflyHome'].includes(String(id))){showButterflies();return true;}
    if(['farmTap','closeWater','farmWaterTap'].includes(String(id))){closeFaucet(actorAccount(),viewOwner(),farm?.tap?.totalClosed);return true;}
    if(['farmTask','farmTasks','farmMission'].includes(String(id))){showTasks();return true;}
    if(['farmWater','farmBuyWater','buyWater'].includes(String(id))){showWater();return true;}
    return false;
  }
  function setOwner(account){const next=String(account||'');if(next===ownerAccount)return;stopRay();clearVisitGift();ownerAccount=next;friendsTask=null;pollen?.reset();center?.clear();requestRevision++;cancelSunWalk();closeModal();closeDrawer();layer?.querySelector('.farm-task-payout')?.remove();farm=null;viewerResources={};featureSignature='';sunSignature='';layer?.querySelector('.farm-features')?.remove();if(active){render();refresh();}}
  function init(){
    if(initialized)return api;initialized=true;profile=root.BoxAPI?.getProfile?.()||{};restoreBreedTickets();
    // Social can restore a friend's house before this deferred script runs.
    // A later visit still goes through setOwner at the scene commit.
    const owner=root.BoxSocial?.ownerForScene?.('farm');
    if(owner&&String(owner)!==actorAccount())ownerAccount=String(owner);
    root.addEventListener('box:scenechanged',event=>sceneChanged(event.detail?.id));
    root.addEventListener('box:room-ready',event=>{
      if(active&&event.detail?.scene==='farm'&&viewOwner()!==actorAccount()){
        if(farm?.friendGift)tryVisitGift();else refresh();
        relinkVisit();
      }
    });
    root.addEventListener('box:profile',event=>{if(!event.detail?.account)return;const switched=String(profile.account||'')!==String(event.detail.account)||String(profile.server??'')!==String(event.detail.server??'');profile=event.detail;if(switched){savePollenGoal(null);stopRay();clearVisitGift();requestRevision++;busy=false;cancelSunWalk();closeModal();closeDrawer();waterTickets.clear();saleTickets.clear();itemTickets.clear();layer?.querySelector('.farm-task-payout')?.remove();farm=null;ownerAccount='';viewerResources={};pollen?.reset();center?.clear();friendChoices=[];friendsTask=null;selectedFriend='';selectedTaskId='';featureSignature='';sunSignature='';if(active){render();refresh();}}else{if(active){renderHeader();if(progressMode)renderProgress();if(['plant','market','purchase','saleAll','saleItem','expand','study'].includes(modal?.dataset.mode))render();}if(drawer)renderDrawer();}});
    root.addEventListener('pointermove',moveSeedPointer);
    root.addEventListener('pointerdown',cancelSeedForExternal,true);
    root.addEventListener('click',cancelSeedForExternal,true);
    root.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' ')cancelSeedForExternal(event);},true);
    root.addEventListener('blur',()=>{stopRay();cancelSeedCarry();});
    root.addEventListener('box:logout',()=>{savePollenGoal(null);pumpkin?.clear();noticedTasks.clear();itemTickets.clear();leave();});
    root.addEventListener('pagehide',()=>{pumpkin?.clear();waterTickets.clear();boostTickets.clear();saleTickets.clear();itemTickets.clear();leave();});sceneChanged(root.BoxScenes?.current);return api;
  }
  const api={init,studyAtHome,get missionVisit(){return missionVisit();},showPrince,openReagents,backpackPicture,submitLesson,lessonStatus,handleHotspot,handleStageClick,handleKeydown,close:closePanels,closeModal,showDrawer,closeDrawer,showMarket,guideHoneycomb,showStudy,showButterflies,showHarvest,showTasks,showWater,cancelSunWalk,refresh,setOwner,sceneChanged,get active(){return active;},get visible(){return !!(drawer||modal);},get ownerAccount(){return ownerAccount;},get trialClaimed(){return !!farm?.supplies?.claimed;}};
  root.BoxFarm=api;
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})(window);
