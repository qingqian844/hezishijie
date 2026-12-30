/* Home warehouse and gift dialog reconstructed from the historical recording.
 * Counts, ownership, wallet deductions and gift transfers are server-owned. */
(function(root){
  'use strict';
  const BOX_CRYSTAL_COINS_PER_CRYSTAL=1000;
  const ROOMS=new Set(['mushroom1','garden1','bear1','strawberry1']);
  const HOME_SCENES=new Set(['home','homeEarly',...ROOMS]);
  const SPRITE_ART_IDS=['14017','14021','14026','14020','14039','14001'];
  const FURNITURE_IMAGES=Object.freeze({'14196':'/legacy/life/reindeer-bed-v1.png','14369':'/legacy/life/episode2/candle-floor-v1.png'});
  const DECORATION_ATLASES=Object.freeze(['/legacy/life/episode2/shop-decoration-page1-atlas-v1.png','/legacy/life/episode2/shop-decoration-page2-atlas-v1.png']);
  // These are the observed shop pages, not the complete historical catalog.
  // Prices, badges and single-sprite positions from the recorded pages.
  // The server MUST also offer the same item and quote before it can be bought.
  const SHOP_SOURCE=Object.freeze([
    ['14398','水晶吊灯',79,'crystals','lights',''],
    ['14397','阿拉丁神灯',79,'crystals','lights',''],
    ['14396','春天落地灯',150,'coins','lights',''],
    ['14389','荷花灯',150,'coins','lights',''],
    ['14388','鲤鱼灯',200,'coins','lights',''],
    ['14379','雪人吊灯',79,'crystals','lights',''],
    ['14369','蜡烛地灯',50,'coins','lights',''],['14350','转笔刀地灯',120,'coins','lights',''],
    ['14342','图钉台灯',100,'coins','lights',''],['14341','图钉壁灯',80,'coins','lights',''],
    ['local-onyx-cat','小黑猫',159,'crystals','decoration','',DECORATION_ATLASES[0],0],
    ['14387','龙年年画',260,'coins','decoration','',DECORATION_ATLASES[0],1],
    ['14386','红灯笼',150,'coins','decoration','',DECORATION_ATLASES[0],2],
    ['14385','窗花',100,'coins','decoration','',DECORATION_ATLASES[0],3],
    ['14384','春联',150,'coins','decoration','',DECORATION_ATLASES[0],4],
    ['14383','2012年挂历',1,'coins','decoration','',DECORATION_ATLASES[0],5],
    ['14382','圣诞快乐树',79,'crystals','decoration','',DECORATION_ATLASES[0],6],
    ['14378','黄星闪闪',20,'coins','decoration','',DECORATION_ATLASES[0],7],
    ['14377','小雪片',10,'coins','decoration','',DECORATION_ATLASES[0],8],
    ['14376','雪花地毯',100,'coins','decoration','',DECORATION_ATLASES[0],9],
    ['14375','圣诞祝福窗帘',210,'coins','decoration','这件商品暂未上架，可以先看看。',DECORATION_ATLASES[1],0],
    ['14374','圣诞挂钟',180,'coins','decoration','这件商品暂未上架，可以先看看。',DECORATION_ATLASES[1],1],
    ['14367','咕嘟咕嘟锅',245,'coins','decoration','',DECORATION_ATLASES[1],2],
    ['14364','面包虫沙发',400,'coins','decoration','',DECORATION_ATLASES[1],3],
    ['14363','苦脸南瓜贴',20,'coins','decoration','',DECORATION_ATLASES[1],4],
    ['14362','邪恶南瓜贴',20,'coins','decoration','',DECORATION_ATLASES[1],5],
    ['14361','笑笑南瓜贴',20,'coins','decoration','',DECORATION_ATLASES[1],6],
    ['14360','发光眼球',249,'coins','decoration','',DECORATION_ATLASES[1],7],
    ['14359','可爱小骨头',20,'coins','decoration','',DECORATION_ATLASES[1],8],
    ['14351','足球',30,'coins','decoration','',DECORATION_ATLASES[1],9],
    ['14347','小鱼挂饰',50,'coins','decoration',''],['14345','鲜花',25,'coins','decoration',''],
    ['14344','西瓜',10,'coins','decoration',''],
    ['14343','五道杠窗帘',280,'coins','decoration','这件会员商品暂未出售，可以先看看。'],
    ['14340','田字格地毯',60,'coins','decoration',''],['14337','粉红花',5,'coins','decoration',''],
    ['14336','绿叶子',5,'coins','decoration',''],['14334','苹果',10,'coins','decoration',''],
    ['14333','粉红楼梯',200,'coins','decoration','这件会员商品暂未出售，可以先看看。'],
    ['14330','煎蛋地毯',80,'coins','decoration',''],
    // Older servers without a music-week catalog only support the historic preview.
    ['preview-off-keyboard','白色键盘家具',191,'crystals','sale','这件商品暂未上架，可以先看看。',null,0,{imagePath:'/legacy/life/episode2/shop-off-keyboard-preview-v1.png',previewDurationLabel:'有效期30天',discountLabel:'8折'}]
  ].map((row,index)=>Object.freeze({id:row[0],name:row[1],price:row[2],currency:row[3],category:row[4],previewReason:row[5],kind:'furniture',artIndex:row[7]??index%10,atlas:index<10?'lights':'decoration',...(row[6]?{artPath:row[6]}:{}),...row[8]})));
  const SOURCE_BY_ID=new Map(SHOP_SOURCE.map(row=>[row.id,row]));
  const ART_IDS=[...new Set([...SPRITE_ART_IDS,...Object.keys(FURNITURE_IMAGES),...SHOP_SOURCE.filter(row=>!row.previewReason).map(row=>row.id)])];
  const SHOP_CATEGORIES=[['wallpaper','墙面'],['cabinet','柜子'],['bed','床'],['seating','桌椅'],['lights','灯具'],['other','其他'],['decoration','装饰'],['sale','折扣']];
  const BASE_CATEGORIES={'14017':'bed','14196':'bed','14021':'seating','14026':'seating','14020':'cabinet','14039':'seating','14001':'decoration'};
  const DRAWER_TOP=353,DRAWER_PAGE_SIZE=6,SHOP_PAGE_SIZE=10,FRIEND_PAGE_SIZE=4;
  const $=selector=>document.querySelector(selector);
  const number=value=>Number.isSafeInteger(Number(value))&&Number(value)>=0?Number(value):0;
  let scene=String(root.BoxAPI?.getProfile?.()?.scene||''),catalog=[],patterns=[],prizes=[],themes=[],home=null,layer=null,panel=null,giftLayer=null,giftPanel=null,purchaseLayer=null,purchasePanel=null,ownerAccount='';
  let floorTicket=0,roomNameChoices=[],roomDefaults={};
  const chosenName=room=>roomNameChoices.includes(home?.roomNames?.[room])?home.roomNames[room]:'';
  let warehouseTab='warehouse',selectedItem='',selectedPlacement='',draft=null,drag=null;
  let shopLoad=null,warehousePage=0,warehouseFilter='all',shopFilter='lights',lastThemeSignature='',themeTimer=0;
  let busy=false,notice='',refreshVersion=0,sceneVersion=0,returnFocus=null,catalogPromise=null;
  let recipient=null,recipientVersion=0,giftItem=null,giftQuantity=1;
  let giftMessage='',giftAccount='',giftNotice='',giftSuccess=false;
  let giftFriends=[],giftFriendsLoaded=false,giftFriendsLoading=false,giftFriendsError='',giftFriendPage=0;
  const themeBuyTickets=new Map(),orderTickets=new Map(),showroomImages=new Map();
  const wallOrder=['paradise','rainbow','garden','magic','spring','orchard','forest','ice','summer-starry','ocean'].map(key=>'local-'+key).concat('30010093','30010012');
  const themeCatalog=new Map(wallOrder.map(id=>[id,['local-summer-starry','local-spring','local-ocean','30010093','30010012'].includes(id)?'coins':'crystals']));
  let hasModels=false,wallY={},modelCatalog=null,loadingModels=null,modelError='';
  let layoutIntent=null,planAsk=null,roomPreview=null,previewSlot=0,readySlots=null,shopReturn=null,recipeTarget=null;
  let workshopReset=0,workshopTimer=0;
  let checkoutEnabled=false,shopGift=false,showroomPreviews=[],envoyDeadline=0;
  const redDecorations=new Set(['14375','14374','14343','14333']);
  const redShowroom=new Set(['14353','14307','14309']);
  function redOffer(){
    if(!checkoutEnabled||!ownedByMe()||!Number.isSafeInteger(home.envoyUntil)||Date.now()>=envoyDeadline)return null;
    return {envoyUntil:home.envoyUntil,room:scene};
  }
  let applyingHomeProfile=false,profileRefreshQueued=false,inventoryChangedWhileBusy=false;
  function inventorySignature(profile){
    if(!profile?.account)return null;
    const counts=new Map(ART_IDS.map(id=>[id,0]));
    for(const row of Array.isArray(profile.inventory?.furniture)?profile.inventory.furniture:[]){
      const id=String(Array.isArray(row)?row[0]:row?.itemId||row?.id||'');
      if(counts.has(id))counts.set(id,counts.get(id)+1);
    }
    return String(profile.account)+'|'+ART_IDS.map(id=>id+':'+counts.get(id)).join(',');
  }
  function homeSignature(){
    if(!home?.owner?.account)return null;
    return String(home.owner.account)+'|'+ART_IDS.map(id=>id+':'+number(home.inventory.find(row=>String(row.itemId)===id)?.owned)).join(',');
  }
  let furnitureSignature=inventorySignature(root.BoxAPI?.getProfile?.());
  function make(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=String(text);return el;}
  function control(className,label,fn){const el=make('button',className,label);el.type='button';el.addEventListener('click',fn);return el;}
  function itemById(id){return catalog.find(row=>String(row.id)===String(id))||patterns.find(row=>row.id===String(id))||prizes.find(row=>row.id===String(id));}
  function ownership(id){const row=(home?.inventory||[]).find(row=>String(row.itemId)===String(id));return {owned:number(row?.owned),available:number(row?.available)};}
  function ownedByMe(){return canOpenWarehouse()&&!!home?.owner?.account&&String(home.owner.account)===String(root.BoxAPI?.getProfile?.()?.account);}
  function olderProfile(profile){const latest=root.BoxAPI?.getProfile?.();return profile&&String(profile.account)===String(latest?.account)&&Number.isInteger(latest?.revision)&&(!Number.isInteger(profile.revision)||profile.revision<latest.revision);}
  function isInside(){return ROOMS.has(scene);}
  function canOpenWarehouse(){
    const profile=root.BoxAPI?.getProfile?.(),owner=ownerAccount||profile?.visitOwner||profile?.account;
    return !!profile?.account&&HOME_SCENES.has(scene)&&String(owner)===String(profile.account);
  }
  function themeImage(item){
    const path=String(item.image||'');
    return /^\/(?:legacy|map)\/[a-zA-Z0-9/_\-.]+\.(?:png|jpg|webp)$/.test(path)||
         /^\/legacy\/life\/spring\/(grove|berry)\.svg$/.test(path)||
         /^\/legacy\/UI\/music-week\/(?:paradise|spring|ocean|rainbow|garden|magic|orchard|forest|ice)\.svg$/.test(path)?path:'';
  }
  const cutoutImage=source=>'/legacy/life/episode2/shop-'+source.atlas+'-'+String(source.artIndex).padStart(2,'0')+'-v1.png';
  function shopCover(ready){
    if(!root.BoxLoading?.waitForArt)return null;
    const urls=['/legacy/life/episode2/home-shop-v1.png','/legacy/life/episode2/home-shop-categories-v1.png'];
    // On a cold direct entry the catalog may not yet exist. Don't guess a
    // category or fetch the entire catalog of thumbnails in that case.
    if(catalog.length){
      const first=shopItems(checkoutEnabled?'wallpaper':'lights').slice(0,SHOP_PAGE_SIZE);
      for(const item of first){
        if(item.kind==='theme')urls.push(themeImage(item));
        else{
          const source=SOURCE_BY_ID.get(item.id);
          urls.push(FURNITURE_IMAGES[item.id]||showroomImages.get(item.id)||
            (source&&(source.imagePath||source.artPath||cutoutImage(source))));
        }
      }
    }
    return root.BoxLoading.waitForArt({layer,panel,label:'家居店',urls,ready,hide:!!ready,onCancel:ready?close:null});
  }
  function sprite(item,className,context='warehouse',frame=0){
    if(item?.modelId){
      const art=patternSprite({id:item.modelId,cols:item.cols,rows:item.rows},item);
      if(className)art.className+=' '+className;
      return art;
    }
    if(item?.kind==='theme'||item?.kind==='theme-instance'){
      const image=make('img','home-theme-image '+(className||''));image.alt='';image.draggable=false;
      const path=themeImage(item);if(path)image.src=path;
      return image;
    }
    const individual=FURNITURE_IMAGES[String(item?.id)]||showroomImages.get(String(item?.id));
    if(individual){
      const image=make('span','home-furniture-image home-furniture-individual '+(className||''));
      if(showroomImages.has(String(item.id)))image.classList.add('home-furniture-showroom');
      image.setAttribute('aria-hidden','true');
      const nap=frame===1&&context==='placement'&&item.id==='14316'&&individual==='/legacy/life/showroom/panda-sofa.svg';
      image.style.backgroundImage=(nap?'url("/legacy/life/showroom/panda-nap.svg"),':'')+'url("'+individual+'")';
      return image;
    }
    const source=SOURCE_BY_ID.get(String(item?.id));
    if(source){
      if(source.imagePath){
        const image=make('img','home-furniture-image home-furniture-single-preview '+(className||''));
        image.src=source.imagePath;image.alt='';image.draggable=false;image.setAttribute('aria-hidden','true');return image;
      }
      const el=make('span','home-furniture-image home-furniture-individual home-furniture-cutout '+(className||''));el.setAttribute('aria-hidden','true');
      if(source.artPath){
        el.classList.add('home-furniture-atlas','home-furniture-atlas-'+context);
        el.style.position='absolute';el.style.backgroundImage='url("'+source.artPath+'")';el.style.backgroundSize='500% 200%';el.style.backgroundPosition=(source.artIndex%5*25)+'% '+(source.artIndex<5?0:100)+'%';
        if(context==='placement'){
          const width=Math.max(1,number(item.width)),height=Math.max(1,number(item.height)),size=Math.min(width,height);
          el.style.width=size+'px';el.style.height=size+'px';el.style.left=(width-size)/2+'px';el.style.top=(height-size)+'px';
        }else if(context==='shop'||context==='purchase'){
          el.style.width='92px';el.style.height='92px';el.style.left=context==='purchase'?'64px':'23px';el.style.top=context==='purchase'?'67px':'12px';
        }
        return el;
      }
      el.style.backgroundImage='url("'+cutoutImage(source)+'")';return el;
    }
    const index=SPRITE_ART_IDS.indexOf(String(item?.id));
    const el=make('span','home-furniture-image '+(className||''));
    el.setAttribute('aria-hidden','true');el.style.backgroundPosition=(index<0?0:index%3*50)+'% '+(index<3?0:100)+'%';
    return el;
  }
  function status(text,kind){notice=String(text||'');if(panel){const row=panel.querySelector('.home-status');if(row){row.textContent=notice;row.setAttribute('role',kind==='error'?'alert':'status');}}}
  function announce(text,error){
    let el=$('#homeNotice');if(!el){el=make('div','home-notice');el.id='homeNotice';$('#mapContainer')?.append(el);}
    el.textContent=String(text||'');el.setAttribute('role',error?'alert':'status');el.hidden=!text;
    clearTimeout(announce.timer);if(text)announce.timer=setTimeout(()=>{if(el.isConnected)el.hidden=true;},6000);
  }
  function dismissNotice(){clearTimeout(announce.timer);const el=$('#homeNotice');if(el)el.hidden=true;}
  function stopEvent(event){event.stopPropagation();}
  function setBusy(value){
    busy=value;showRoomMenu();
    for(const container of [panel,giftPanel,purchasePanel,$('#homeTour'),$('#homeFloor'),$('#homeFurnitureControls')]){
      if(!container)continue;
      container.setAttribute('aria-busy',String(value));
      for(const button of container.querySelectorAll('button')){
        if(value){button.dataset.homeDisabled=String(button.disabled);button.disabled=true;}
        else{button.disabled=button.dataset.homeDisabled==='true';delete button.dataset.homeDisabled;}
      }
      for(const input of container.querySelectorAll('.home-recipient-select'))input.disabled=value;
    }
    if(drop)for(const button of drop.surface.querySelectorAll('button'))button.disabled=value;
    if(!value&&inventoryChangedWhileBusy){
      inventoryChangedWhileBusy=false;
      if(inventorySignature(root.BoxAPI?.getProfile?.())!==homeSignature())queueInventoryRefresh();
    }
  }
  function closeGift(){
    recipientVersion++;giftLayer?.remove();giftLayer=null;giftPanel=null;giftItem=null;shopGift=false;recipient=null;giftNotice='';giftFriendsLoading=false;
    if(layer)layer.removeAttribute('aria-hidden');
    panel?.querySelector('[data-gift-open]')?.focus({preventScroll:true});
  }
  function clearSelection(){finishMove();selectedPlacement='';draft=null;$('#homeFurnitureControls')?.remove();$('#homeFurniture')?.querySelectorAll('.home-furniture').forEach(el=>el.classList.remove('selected'));}
  function closePurchase(){
    if(purchaseLayer){
      purchaseLayer.remove();purchaseLayer=null;purchasePanel=null;
      if(layer){layer.inert=false;layer.removeAttribute('aria-hidden');}
      setFurnitureMode(!!panel&&isInside()&&ownedByMe()&&warehouseTab!=='shop');
    }
  }
  // 服务器在实际摆放时已入账。退出同一房间的装修界面才把本轮奖励飘出来。
  let decorNotice=null;
  function showHomeReward(items,action){
    if(!panel||!isInside()||!checkoutEnabled||!['place','equipTheme'].includes(action)){
      root.BoxYard?.reward?.(items);return;
    }
    const account=home?.owner?.account;
    if(!decorNotice||decorNotice.version!==sceneVersion||decorNotice.account!==account){
      decorNotice={version:sceneVersion,account,items:{}};
    }
    for(const [key,n] of Object.entries(items)){
      if(['leaf','redFlowers'].includes(key)&&Number.isSafeInteger(n)&&n>0)
        decorNotice.items[key]=(decorNotice.items[key]||0)+n;
    }
  }
  let fairOpening=0;
  function close(){
    floorTicket++;$('#homeFloor')?.remove();
    fairOpening++;root.BoxRoomFair?.close?.();
    shopLoad?.cancel();shopLoad=null;
    const pending=decorNotice;decorNotice=null;
    stopCarry();
    clearTimeout(workshopTimer);workshopTimer=0;
    resetTour();albumVersion++;$('#homeAlbum')?.remove();
    mailbox?.hide();closeGift();closePurchase();layer?.remove();layer=null;panel=null;notice='';clearSelection();updateEditor();
    if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});returnFocus=null;
    if(pending&&pending.version===sceneVersion&&ownedByMe()&&pending.account===home.owner.account)
      root.BoxYard?.reward?.(pending.items);
  }
  async function loadCatalog(){
    if(catalog.length)return catalog;
    if(!catalogPromise)catalogPromise=root.BoxAPI.request('/api/life/catalog').then(data=>{
      checkoutEnabled=data.rules?.homeCheckout===true;
      hasModels=checkoutEnabled&&data.rules?.homeModels===true;
      wallY=data.rules?.homeWallY||{};
      roomDefaults=data.rules?.homeRoomDefaults||{};
      if(Array.isArray(data.rules?.homeNameChoices)&&[...ROOMS].every(key=>typeof roomDefaults[key]==='string'))
        roomNameChoices=data.rules.homeNameChoices.filter(v=>typeof v==='string'&&v.length>0&&v.length<=3).slice(0,7);
      const rows=Array.isArray(data.furniture)?data.furniture:[];
      const validArt=row=>typeof row?.id==='string'&&/^(14\d{3}|local-[a-z0-9-]+)$/.test(row.id)&&
        typeof row.image==='string'&&/^\/legacy\/life\/showroom\/[a-z0-9-]+\.svg$/.test(row.image)&&
        ((hasModels&&(forest(row)||row.roomCollection===true&&/^14\d{3}$/.test(row.id))&&row.currency==='coins'&&
          ['seating','cabinet','bed','lights','decoration'].includes(row.category))||
          (Number.isInteger(row.videoSlot)&&row.videoSlot>=1&&row.videoSlot<=10&&['bed','seating','other'].includes(row.category)))&&
        ['coins','crystals'].includes(row.currency)&&Number.isSafeInteger(row.price)&&row.price>0;
      for(const row of rows)if(validArt(row)&&!ART_IDS.includes(row.id)&&!row.vip){
        ART_IDS.push(row.id);showroomImages.set(row.id,row.image);
      }
      showroomPreviews=(Array.isArray(data.showroomPreviews)?data.showroomPreviews:[])
        .filter(row=>validArt(row)&&row.vip===true&&!ART_IDS.includes(row.id))
        .map(row=>({...row,kind:'furniture',previewReason:'这件会员商品暂未上架，可以先看看。'}));
      for(const row of showroomPreviews)showroomImages.set(row.id,row.image);
      catalog=rows.filter(row=>!row.vip&&ART_IDS.includes(String(row.id))).map(row=>({...row,id:String(row.id)}));
      // Old catalogs have three preview cards and no confirmed red decorations.
      if(checkoutEnabled&&Array.isArray(data.envoyDecorations)){
        for(const row of [...showroomPreviews,...data.envoyDecorations]){
          if(!row?.vip||row.currency!=='coins'||ART_IDS.includes(row.id)||
             !Number.isSafeInteger(row.width)||!Number.isSafeInteger(row.height)||row.width<1||row.height<1)continue;
          const source=SOURCE_BY_ID.get(row.id);
          if(redDecorations.has(row.id)){
            if(!source||row.category!=='decoration'||row.price!==source.price||row.name!==source.name)continue;
          }else if(!redShowroom.has(row.id)||!validArt(row))continue;
          ART_IDS.push(row.id);catalog.push({...row,kind:'furniture',previewReason:''});
        }
        showroomPreviews=showroomPreviews.filter(row=>!ART_IDS.includes(row.id));
      }
      // Model-house creations are never candidates for a shop checkout.
      patterns=hasModels&&Array.isArray(data.patterns)?data.patterns.filter(item=>
        /^3001\d{4}$/.test(item?.id)&&/^32\d{6}$/.test(item.modelId)&&!ART_IDS.includes(item.id)&&
        item.cols===4&&[1,2].includes(item.rows)&&Number.isInteger(item.slot)&&item.slot>=0&&item.slot<item.rows*item.cols):[];
      for(const item of patterns)ART_IDS.push(item.id);
      // Award furniture belongs in the warehouse and album only, never in a shop or gift order.
      prizes=(Array.isArray(data.prizes)?data.prizes:[]).filter(item=>
        item?.award===true&&/^1431[789]$/.test(item.id)&&item.category==='decoration'&&
        item.image==='/legacy/life/showroom/sprint-'+(Number(item.id)-14316)+'.svg'&&
        !ART_IDS.includes(item.id)&&item.width===79&&item.height===92);
      const gala=[['seating',132,95],['seating',83,69],['lights',91,150],['decoration',105,114],['decoration',174,98]];
      for(const [i,[category,width,height]] of gala.entries()){
        const id='3002000'+(i+1),image='/legacy/life/showroom/gala-'+(i+1)+'.svg';
        const source=i<3?data.souvenirs:data.stationSouvenirs;
        const piece=Array.isArray(source)&&source.find(item=>item?.id===id);
        if(piece?.souvenir===true&&piece.image===image&&piece.category===category&&
            piece.width===width&&piece.height===height&&typeof piece.name==='string'&&!ART_IDS.includes(id))
          prizes.push({id,image,category,width,height,souvenir:true,name:piece.name});
      }
      const spring=[
        ['福橘灯','lights',103,168],
        ['团花矮凳','seating',102,88],
        ['团圆茶桌','seating',172,119],
        ['星月塔灯','lights',98,180],
        ['王冠软椅','seating',127,143],
        ['云朵城堡床','bed',215,160]
      ];
      if(Array.isArray(data.springFurniture))for(const [i,[name,category,width,height]] of spring.entries()){
        const id='local-spring-'+(i+1),image='/legacy/life/showroom/spring-'+(i+1)+'.svg';
        const piece=data.springFurniture.find(it=>it?.id===id);
        if(piece?.souvenir===true&&piece.reconstructed===true&&piece.name===name&&piece.image===image&&
          piece.category===category&&piece.width===width&&piece.height===height&&!ART_IDS.includes(id))
          prizes.push({id,image,category,width,height,souvenir:true,name});
      }
      const vanity=data.sweetVanity;
      if(vanity?.id==='14138'&&vanity.souvenir===true&&vanity.name==='甜心梳妆台'&&vanity.category==='cabinet'&&
         vanity.image==='/legacy/life/showroom/sweet-vanity.svg'&&vanity.width===148&&vanity.height===182&&!ART_IDS.includes(vanity.id))
        prizes.push({id:'14138',name:vanity.name,image:vanity.image,category:'cabinet',width:148,height:182,souvenir:true});
      const cup=data.boxRecordPrize;
      if(cup?.id==='local-box-record'&&cup.name==='吉尼斯纪念奖杯'&&cup.award===true&&
         cup.category==='decoration'&&cup.image==='/legacy/life/showroom/box-record.svg'&&
         cup.width===83&&cup.height===100&&!ART_IDS.includes(cup.id))
        prizes.push({id:cup.id,name:cup.name,image:cup.image,category:'decoration',width:83,height:100,award:true});
      const sprintFive=data.sprintFivePrize;
      if(sprintFive?.id==='local-sprint-five'&&sprintFive.name==='急速前进⑤个人赛奖杯'&&sprintFive.award===true&&
        sprintFive.category==='decoration'&&sprintFive.image==='/legacy/life/showroom/sprint-five.svg'&&
        sprintFive.width===83&&sprintFive.height===100&&!ART_IDS.includes(sprintFive.id))
        prizes.push({id:sprintFive.id,name:sprintFive.name,image:sprintFive.image,category:'decoration',width:83,height:100,award:true});
      const panda=data.pandaFurniture;
      if(panda?.id==='14316'&&panda.name==='派派福熊猫沙发'&&panda.souvenir===true&&panda.category==='seating'&&
        panda.func==='changeFrame'&&panda.width===178&&panda.height===142&&panda.image==='/legacy/life/showroom/panda-sofa.svg'&&
        panda.alternate==='/legacy/life/showroom/panda-nap.svg'&&!ART_IDS.includes(panda.id))
        prizes.push({id:panda.id,name:panda.name,category:'seating',width:178,height:142,souvenir:true,image:panda.image});
      const bath=data.wishFurniture;
      if(bath?.id==='local-wish-bath'&&bath.name==='水晶鞋浴缸'&&bath.souvenir===true&&bath.category==='other'&&
        bath.image==='/legacy/life/showroom/wish-bath.svg'&&bath.width===182&&bath.height===128&&!ART_IDS.includes(bath.id))
        prizes.push({id:bath.id,name:bath.name,category:'other',width:182,height:128,souvenir:true,image:bath.image});
      const sofa=data.princeFurniture;
      if(sofa?.id==='30030001'&&sofa.name==='南瓜车沙发'&&sofa.souvenir===true&&sofa.category==='seating'&&
        sofa.image==='/legacy/life/showroom/pumpkin-coach.svg'&&sofa.width===164&&sofa.height===132&&!ART_IDS.includes(sofa.id)){
        prizes.push({id:sofa.id,name:sofa.name,category:'seating',width:164,height:132,souvenir:true,image:sofa.image});
      }
      for(const item of prizes){ART_IDS.push(item.id);showroomImages.set(item.id,item.image);}
      furnitureSignature=inventorySignature(root.BoxAPI?.getProfile?.());
      themes=(Array.isArray(data.themes)?data.themes:[]).filter(row=>themeCatalog.has(row.id)&&themeCatalog.get(row.id)===row.currency&&typeof row.image==='string'&&Number.isSafeInteger(row.price)&&row.price>=0&&row.durationDays>0).map(row=>({...row,kind:'theme'}));
      if(!catalog.length)throw Error('家具目录暂时没有载入，请重试');return catalog;
    }).catch(error=>{catalogPromise=null;throw error;});
    return catalogPromise;
  }
  async function refresh(){
    if(!root.BoxAPI?.request)return;
    const version=++refreshVersion;
    const path='/api/home'+(ownerAccount?'?owner='+encodeURIComponent(ownerAccount):'');
    for(let attempt=0;attempt<2;attempt++){
      const [_,data]=await Promise.all([loadCatalog(),root.BoxAPI.request(path,{adoptProfile:false})]);
      if(version!==refreshVersion)return home;
      const stale=olderProfile(data.profile);
      if(stale){if(attempt===0)continue;throw Error('家具仓库正在同步，请稍后再打开。');}
      const nextHome=data.home;
      if(!nextHome||!Array.isArray(nextHome.inventory)||!Array.isArray(nextHome.placements))throw Error('家具资料没有完整载入，请重试');
      home=nextHome;setWorkshopClock(data);root.BoxCitizenHud?.render?.();
      if(data.profile){applyingHomeProfile=true;try{root.BoxAPI.adopt?.(data.profile);}finally{applyingHomeProfile=false;}}
      if(drop&&!busy&&!previewStillValid())cancelPreview();
      renderFurniture();emitTheme();showRoomMenu();if(panel)renderWarehouse();if(giftPanel)giftCounter();return home;
    }
  }
  async function homeAction(body,success,quiet=false){
    if(busy)return false;
    const actionOwner=ownerAccount,actionScene=sceneVersion,frameOwner=home?.owner?.account;
    const wallet=body.currency==='crystals'?root.BoxCrystals:null,scope=wallet?.capture?.();
    wallet?.setOperationPending?.(body.requestId,scope,true);
    refreshVersion++;
    setBusy(true);status(quiet?'':'正在保存……');
    const pending=$('#homeTour')?.querySelector('.home-tour-result');if(pending)pending.textContent=notice;
    try{
      const data=await root.BoxAPI.request('/api/home/action',{method:'POST',body,...(body.envoyUntil?{adoptProfile:false}:{})});
      if(body.action==='labelRoom'&&(!data.home?.roomNames||data.home.owner?.account!==home?.owner?.account||
        (data.home.roomNames[body.room]||'')!==body.label))throw Object.assign(Error('没有确认这次房间改名。'),{code:'ROOM_NAME_CHANGED'});
      if(body.action==='frame'){
        const match=p=>p?.id===body.placementId&&p.itemId==='14316'&&p.frame===body.frame&&p.room===body.room;
        if(!frameOwner||data.home?.owner?.account!==frameOwner||!match(data.placement)||!data.home.placements?.some(match))
          throw Error('未能确认熊猫沙发的表情，请重新查看房间。');
      }
      if(body.action==='sellFurniture')checkHomeListing(body,data);
      if(body.action==='collectModel'||body.action==='applyTour'||body.action==='useModel'||body.action==='applyModel')checkModelReceipt(body,data);
      if(body.action==='checkout'||(checkoutEnabled&&body.action==='buyTheme'))confirmReceipt(body,data);
      if(body.envoyUntil)root.BoxAPI.adopt?.(data.profile);
      if(data.boxCrystals)wallet?.accept?.(data,scope);
      refreshVersion++;
      if(actionOwner!==ownerAccount||actionScene!==sceneVersion){
        if(isInside()||panel)await refresh();
        return true;
      }
      if(data.home&&!olderProfile(data.profile)){home=data.home;setWorkshopClock(data);}else await refresh();
      root.BoxCitizenHud?.render?.();
      if(data.homeReward)showHomeReward(data.homeReward,body.action);
      if(body.action==='store'||body.action==='sellFurniture')clearSelection();
      else if(data.placement?.id)selectedPlacement=String(data.placement.id);
      if(selectedPlacement){const row=home.placements.find(row=>String(row.id)===selectedPlacement);draft=row?{...row}:null;}
      renderFurniture();emitTheme();status(quiet?'':success||data.message||'保存好了。');if(panel)renderWarehouse();return true;
    }catch(error){
      if(actionOwner===ownerAccount&&actionScene===sceneVersion){
        const saved=home?.placements?.find(row=>String(row.id)===selectedPlacement);draft=saved?{...saved}:null;
        const refreshSale=body.action==='sellFurniture'&&['FLEA_STALE','FLEA_STALL_NOT_FOUND','FLEA_NOT_OWNER','FLEA_ITEM_UNAVAILABLE','PLACEMENT_NOT_FOUND'].includes(error.code);
        if(error.code==='HOME_ENVOY_CHANGED')envoyDeadline=0;
        if(refreshSale)closePurchase();
        if(refreshSale||['ROOM_NAME_CHANGED','MODEL_PLAN_CHANGED','MODEL_DAY_CHANGED','TOUR_NO_STOCK','TOUR_STOCK_CHANGED','TOUR_ROOM_OCCUPIED','MODEL_PLAN_ROOM'].includes(error.code)){
          layoutIntent=null;readySlots=null;try{await refresh();}catch{}
          if(actionOwner!==ownerAccount||actionScene!==sceneVersion)return false;
        }
        status(error.message,'error');if(!roomPreview&&!purchaseLayer)announce(error.message,true);renderFurniture();
      }
      return false;
    }
    finally{
      wallet?.setOperationPending?.(body.requestId,scope,false);
      setBusy(false);if(panel)renderWarehouse();renderFurnitureControls();
    }
  }
  function mountWarehouse(){
    if(layer)return;
    returnFocus=document.activeElement;
    layer=make('section','home-warehouse-layer');layer.id='homeLayer';
    layer.style.setProperty?.('--drawer-top',DRAWER_TOP+'px');
    layer.addEventListener('click',stopEvent);layer.addEventListener('pointerdown',stopEvent);
    panel=make('div','home-warehouse');panel.setAttribute('role','dialog');panel.setAttribute('aria-label','家具仓库');panel.tabIndex=-1;
    layer.append(panel);$('#mapContainer')?.append(layer);panel.focus({preventScroll:true});
  }
  function activeTheme(){const theme=isInside()?home?.activeThemes?.[scene]:null;return theme?.status==='owned'?theme:null;}
  function emitTheme(){
    const theme=activeTheme(),owner=String(home?.owner?.account||ownerAccount||'');
    // The default room image has a chain painted on the last exit. Rooms
    // 1–3 have a usable door there; themed walls have their own door art.
    document.body.classList.toggle('home-open-passage',isInside()&&!theme&&scene!=='strawberry1');
    clearTimeout(themeTimer);themeTimer=0;
    if(theme&&number(theme.remainingMs)>0){
      const version=sceneVersion,account=ownerAccount;
      const syncExpired=()=>{themeTimer=0;if(version!==sceneVersion||account!==ownerAccount||!isInside())return;refresh().catch(error=>{if(version!==sceneVersion||account!==ownerAccount||!isInside())return;announce(error.message,true);themeTimer=setTimeout(syncExpired,30000);});};
      themeTimer=setTimeout(syncExpired,Math.min(number(theme.remainingMs)+100,2147480000));
    }
    const signature=JSON.stringify([scene,owner,theme?.id||'',theme?.sceneImage||'']);
    if(signature===lastThemeSignature)return;lastThemeSignature=signature;
    if(root.dispatchEvent&&root.CustomEvent)root.dispatchEvent(new root.CustomEvent('box:hometheme',{detail:{scene,owner,theme}}));
  }
  function itemKey(item){return !item.original&&item.kind==='theme-instance'?'theme-instance:'+item.instanceId:String(item.id);}
  const filterIds=[['all','全部'],...SHOP_CATEGORIES.slice(0,7),['placed','已摆放'],['available','可用']];
  function inventoryFilters(types){
    const small=checkoutEnabled&&isInside();
    const filters=small?filterIds:[['all','全部'],['furniture','家具'],['wallpaper','墙面'],['available','可用'],['placed','已摆放']];
    if(small)types.classList.add('home-stock-categories');
    for(const [id,label] of filters){
      const filter=control('home-type-filter',label,()=>{
        if(busy||drop)return;
        warehouseFilter=id;warehousePage=0;selectedItem='';renderWarehouse();
      });
      filter.setAttribute('aria-pressed',String(id===warehouseFilter));
      filter.dataset.category=id;filter.setAttribute('aria-label',label);filter.title=label;
      const index=SHOP_CATEGORIES.findIndex(([key])=>key===id);
      if(small&&index>=0){
        const icon=make('span','home-shop-category-icon');icon.setAttribute('aria-hidden','true');
        icon.style.backgroundPosition=(index%4*100/3)+'% '+(index<4?0:100)+'%';filter.append(icon);
      }
      types.append(filter);
    }
  }
  function categorize(item){return item.category||SOURCE_BY_ID.get(item.id)?.category||BASE_CATEGORIES[item.id]||'other';}
  function activeItems(){
    if(warehouseTab==='shop')return shopItems();
    if(warehouseTab==='models'||warehouseTab==='materials')return [];
    const drawer=checkoutEnabled&&isInside(),current=activeTheme();
    let wallpaper=(Array.isArray(home?.themeInventory)?home.themeInventory:[]).flatMap(instance=>{
      const item=themes.find(row=>row.id===instance.themeId);
      const room=instance.id===current?.id?scene:instance.room;
      if(drawer&&Boolean(room)!==(warehouseFilter==='placed'))return [];
      return item?[{...item,...instance,room,id:item.id,instanceId:instance.id,kind:'theme-instance'}]:[];
    });
    const furniture=[...catalog,...patterns,...prizes].filter(item=>{
      const count=ownership(item.id);
      if(count.owned<1)return false;
      if(drawer&&hasModels&&warehouseFilter!=='placed'&&count.available<1)return false;
      if(warehouseFilter==='available')return count.available>0;
      if(warehouseFilter==='placed')return count.owned>count.available;
      return ['all','furniture',categorize(item)].includes(warehouseFilter);
    }).map(item=>({...item,kind:'furniture'}));
    wallpaper=wallpaper.filter(item=>['all','wallpaper'].includes(warehouseFilter)||
      (warehouseFilter==='available'?item.status==='owned':warehouseFilter==='placed'&&!!item.room));
    if(drawer&&current&&['all','wallpaper','available'].includes(warehouseFilter)){
      // 原墙是房间底图，不是可交易、可续期的库存。记录被替换的实例以丢弃过期的拖放。
      wallpaper.unshift({id:'default-wall',name:'原始墙面',image:'/map/'+scene+'.jpg',
        kind:'theme-instance',original:true,replaces:current.id,status:'owned'});
    }
    if(drawer)return [...wallpaper,...furniture];
    return [...furniture,...wallpaper];
  }
  function durationLabel(item){
    if(item.original)return '永不过期';
    if(item.vip&&!item.previewReason)return '密使自用 · 永久';
    if(item.souvenir)return '纪念家具 · 永久';
    if(item.award)return '赛事奖杯 · 永久';
    if(item.modelId)return '打造 · 永久';
    if(item.previewDurationLabel)return item.previewDurationLabel;
    if(item.kind==='theme-instance')return item.status==='unavailable'?'暂不可用':item.status==='expired'?'已到期':Math.max(0,Math.ceil(number(item.remainingMs)/86400000))+'天';
    return item.kind==='theme'?'有效期：'+number(item.durationDays)+'天':'永不过期';
  }
  async function chooseDrawer(tab){
    if(busy||shopLoad)return;
    if(tab==='shop'){
      const account=root.BoxAPI.getProfile().account,currentPanel=panel;
      const job=shopCover();
      if(job){
        shopLoad=job;
        const loaded=await job.promise;
        if(job!==shopLoad)return;
        shopLoad=null;
        if(!loaded||busy||currentPanel!==panel||!canOpenWarehouse()||account!==root.BoxAPI.getProfile().account)return;
      }
    }
    removePreview();folded=false;
    mailbox?.hide();resetTour();warehouseTab=tab;warehouseFilter='all';shopFilter=checkoutEnabled?'wallpaper':'lights';
    warehousePage=0;selectedItem='';notice='';renderWarehouse();

    if(tab==='shop'){panel.focus({preventScroll:true});root.BoxCrystals?.refresh?.().catch(()=>{});}
    else if(tab==='warehouse')panel.querySelector('.home-warehouse-tab')?.focus({preventScroll:true});
  }
  function pageControl(className,label,fn){const button=control(className,'',fn);button.setAttribute('aria-label',label);button.title=label;return button;}
  function orderFor(item,quantity,delivery,offer){
    const action=delivery?'checkoutGift':'checkout',currency=item.currency||'coins',price=item.price;
    const payload={action,itemId:item.id,quantity,currency,price,...delivery,...offer};
    return withTicket(payload);
  }
  function withTicket(payload){
    const key=JSON.stringify([root.BoxAPI.getProfile().account,payload]);
    if(!orderTickets.has(key)){
      const id=root.crypto?.randomUUID?.()||root.BoxCrystals?.uuid?.();
      if(!id)throw Error('请通过安全连接打开游戏后重试。');
      orderTickets.set(key,id);
    }
    return {key,body:{...payload,requestId:orderTickets.get(key)}};
  }
  function confirmReceipt(body,data){
    const receipt=data?.purchaseReceipt,isTheme=body.action==='buyTheme',gift=body.action==='checkoutGift';
    const expected=isTheme?themes.find(item=>item.id===body.itemId):body;
    if(!receipt?.id||!expected||receipt.id!==data.receiptId||receipt.requestId!==body.requestId||
        (isTheme?receipt.themeId:receipt.itemId)!==body.itemId||receipt.quantity!==body.quantity||
        receipt.currency!==expected.currency||receipt.cost!==expected.price*body.quantity||
        (expected.currency==='crystals'&&!data.boxCrystals)||
        (body.envoyUntil&&!validRedReceipt(body,data))||
        (gift&&(!receipt.giftId||receipt.giftId!==data.gift?.id||receipt.recipient!==body.recipient)))
      throw Error('订单回执未确认，请用相同内容重试。');
  }
  function validRedReceipt(body,{profile,home:result,purchaseReceipt:r}){
    const account=root.BoxAPI.getProfile()?.account;
    if(!account||r.account!==account||profile?.account!==account||result?.owner?.account!==account||
       r.room!==body.room||r.envoyUntil!==body.envoyUntil||r.price!==body.price||r.giftId||
       !Number.isSafeInteger(r.purchasedAt)||r.purchasedAt>=r.envoyUntil)return false;
    const n=result.inventory?.find(row=>row.itemId===body.itemId)?.owned;
    return Number.isSafeInteger(n)&&n>=body.quantity&&Array.isArray(profile.inventory?.furniture)&&
      profile.inventory.furniture.filter(row=>row?.[0]===body.itemId).length===n;
  }
  async function buyFurniture(item,quantity,offer){
    const message='买到了 '+item.name+'，已放入家具仓库。';
    if(!checkoutEnabled)return homeAction({action:'buy',itemId:item.id,quantity:1},message);
    let order;
    try{order=orderFor(item,quantity,null,offer);}catch(error){status(error.message,'error');return false;}
    const success=await homeAction(order.body,message);
    if(success)orderTickets.delete(order.key);
    return success;
  }
  async function buyTheme(item,quantity=1){
    if(busy||!ownedByMe())return;
    const renewing=item.kind==='theme-instance',ticket=root.BoxAPI.getProfile().account+':'+(renewing?item.instanceId+':'+item.expiresAt:item.id+':'+quantity);
    if(!themeBuyTickets.has(ticket)){
      try{themeBuyTickets.set(ticket,root.crypto?.randomUUID?.()||root.BoxCrystals?.uuid?.());}
      catch(error){status(error.message,'error');return false;}
    }
    const requestId=themeBuyTickets.get(ticket);
    if(!requestId&&(checkoutEnabled||renewing||item.currency==='crystals')){status('请通过安全连接打开游戏后重试。','error');return false;}
    const body=renewing?{action:'renewTheme',instanceId:item.instanceId,price:item.renewPrice,expiresAt:item.expiresAt}:
      {action:'buyTheme',itemId:item.id,quantity};
    if(requestId)body.requestId=requestId;
    if(item.currency==='crystals'){body.currency='crystals';body.price=item.price;}
    const success=await homeAction(body,renewing?item.name+'续期成功，增加 '+item.durationDays+' 天。':'买到了 '+item.name+'，可以到家具页的墙面类别查看有效期和使用。');
    if(success)themeBuyTickets.delete(ticket);return success;
  }
  function purchaseComplete(item,amount){
    if(!purchaseLayer||!purchasePanel)return;
    const dialog=make('section','home-shop-success');dialog.tabIndex=-1;
    dialog.setAttribute('role','dialog');dialog.setAttribute('aria-label','购买成功');
    const text='“'+item.name+'”'+(amount>1?' × '+amount:'')+' 已经放入 “仓库”';
    const ok=control('home-success-ok','知道了',closePurchase);
    dialog.append(make('p','home-success-description',text),ok);
    purchaseLayer.replaceChildren(dialog);purchasePanel=dialog;ok.focus({preventScroll:true});
  }
  function makePurchaseLayer(){
    purchaseLayer=make('section','home-purchase-layer');purchaseLayer.id='homePurchaseLayer';purchaseLayer.addEventListener('click',stopEvent);purchaseLayer.addEventListener('pointerdown',stopEvent);
  }
  function canList(item){
    return !item.vip&&!item.award&&!item.souvenir&&hasModels&&isInside()&&home?.market&&/^14\d{3}$/.test(item.id);
  }
  function checkHomeListing(body,result){
    const line=result?.homeListing;
    if(!result?.home||!line?.listingId||line.category!=='furniture'||line.itemId!==body.itemId||
       line.stallId!==body.stallId||line.zone!==body.zone||line.requestId!==body.requestId||
       line.currency!=='coins'||line.quantity!==1||line.unitPrice!==body.unitPrice)
      throw Error('没能核对上架回执，请重试或查看摊位。');
  }
  function openFurnitureSale(item,placementId){
    if(busy||!canList(item)||!canEditFurniture()||!panel||carry||drag)return;
    const account=home.owner.account,version=sceneVersion,market=home.market,{stall}=market;
    const ready=()=>version===sceneVersion&&ownedByMe()&&account===home.owner.account&&
      (placementId?currentCopies(item.id).some(row=>row.id===placementId):ownership(item.id).available>0);
    if(!ready())return;
    dismissNotice();
    makePurchaseLayer();
    const form=make('form','home-sell-panel');
    purchasePanel=form;form.setAttribute('role','dialog');form.setAttribute('aria-modal','true');
    form.setAttribute('aria-label','出售家具');form.tabIndex=-1;
    const caption=make('h2','','出售家具'),preview=make('span','home-tour-art');
    preview.append(sprite(item,'','warehouse'));
    const heading=make('div','home-sell-item');
    heading.append(preview,make('strong','',item.name+' × 1'));
    const destination=make('p','home-sell-destination');
    const info=make('div','home-sell-info'),footer=make('div','home-sell-actions');
    const cancel=control('','取消',()=>{if(!busy)closePurchase();});
    const server=Number(root.BoxAPI.getProfile().server);
    form.append(caption,heading,destination,info,footer);
    purchaseLayer.append(form);$('#mapContainer')?.append(purchaseLayer);
    layer.inert=true;layer.setAttribute('aria-hidden','true');
    $('#homeFurniture').inert=true;
    const done=()=>{closePurchase();panel?.focus({preventScroll:true});};
    if(!stall||server!==stall.server){
      destination.textContent='在跳蚤市场寄售';
      if(!stall){
        info.append(make('p','','你还没有摊位。每天 '+market.rentStartHour+':00 至 '+market.rentEndHour+
          ':00 可花 '+market.rentCoins+' 盒币租一个空摊，租好后就能在家标价出售。'),
          make('small','','前往市场不会自动租摊，也不会收走家具。'));
        footer.append(control('home-sell-go','去跳蚤市场',()=>{
          if(purchasePanel!==form||!ready())return;
          close();root.BoxScenes?.load('shichang');
        }),cancel);
      }else{
        info.append(make('p','','你的摊位在 '+stall.server+' 号服 '+stall.zone+' 号厅 '+stall.slot+' 号摊，请换到对应服务器再上架。'));
        footer.append(control('home-sell-go','知道了',done));
      }
      form.addEventListener('submit',event=>event.preventDefault());form.focus({preventScroll:true});return;
    }
    destination.textContent='跳蚤市场 · '+stall.zone+' 号厅 '+stall.slot+' 号摊';
    const label=make('label','home-sell-label','标价 '),input=make('input','home-sell-price');
    input.inputMode='numeric';input.autocomplete='off';input.maxLength=String(market.maxUnitPrice).length;
    input.setAttribute('aria-label','出售单价');input.placeholder='请输入单价';
    label.append(input,make('span','',' 盒币'));
    info.append(label,make('p','',placementId?'上架将从本屋收回这件家具，售出后才收到盒币。':'上架将从仓库取走一件，售出后才收到盒币。'));
    const hint=make('div','home-sell-hint');hint.setAttribute('role','status');
    const ok=make('button','home-sell-go','下一步');ok.type='submit';
    const change=control('','返回修改',()=>{
      if(busy)return;
      order=null;input.disabled=false;hint.textContent='';ok.textContent='下一步';
      footer.replaceChildren(ok,cancel);input.focus({preventScroll:true});
    });
    info.append(hint);footer.append(ok,cancel);
    let order=null,sent=false;
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(purchasePanel!==form||busy||sent)return;
      if(!ready()||Number(root.BoxAPI.getProfile().server)!==server){
        hint.textContent='房间或库存有变化，请重新选择家具。';return;
      }
      if(!order){
        const price=Number(input.value);
        if(!/^[1-9]\d*$/.test(input.value)||!Number.isSafeInteger(price)||price>market.maxUnitPrice){
          hint.textContent='请输入 1 至 '+market.maxUnitPrice+' 之间的整数。';input.focus({preventScroll:true});return;
        }
        try{
          order=withTicket({action:'sellFurniture',itemId:item.id,room:scene,zone:stall.zone,stallId:stall.stallId,
            expectedVersion:stall.version,unitPrice:price,...(placementId?{placementId}:{})});
        }catch(error){hint.textContent=error.message;return;}
        hint.textContent='确定以 '+price+' 盒币出售这件家具吗？';
        input.disabled=true;ok.textContent='确认上架';footer.replaceChildren(ok,change,cancel);
        change.focus({preventScroll:true});return;
      }
      sent=true;hint.textContent='正在上架……';
      const success=await homeAction(order.body,'家具已上架。',true);
      if(form!==purchasePanel||version!==sceneVersion)return;
      if(!success){sent=false;hint.textContent=notice;return;}
      orderTickets.delete(order.key);
      caption.textContent='上架成功';
      info.replaceChildren(make('p','','标价 '+order.body.unitPrice+' 盒币。售出后自动到账，未售可到摊位下架。'));
      const finish=control('home-sell-go','知道了',done);footer.replaceChildren(finish);finish.focus({preventScroll:true});
    });
    input.focus({preventScroll:true});
  }
  function openPurchase(item){
    if(busy||!ownedByMe())return;dismissNotice();closePurchase();makePurchaseLayer();
    const renewing=item.kind==='theme-instance';
    purchasePanel=make('form','home-purchase-panel');purchasePanel.setAttribute('role','dialog');purchasePanel.setAttribute('aria-label',renewing?'续期确认':'购物确认');purchasePanel.tabIndex=-1;
    if(renewing)purchasePanel.classList.add('home-renew-panel');
    if(item.currency==='crystals')purchasePanel.classList.add('home-purchase-off-preview');
    if(renewing)purchasePanel.append(pageControl('home-renew-close','关闭续期',()=>{if(!busy)closePurchase();}));
    const currentPanel=purchasePanel;
    const reason=purchaseReason(item),offer=item.vip?redOffer():null;
    let amount=1;
    purchasePanel.addEventListener('submit',async event=>{
      event.preventDefault();if(busy||reason||!ownedByMe()||purchasePanel!==currentPanel)return;
      const success=renewing||item.kind==='theme'?await buyTheme(item,amount):await buyFurniture(item,amount,offer);
      if(purchasePanel!==currentPanel)return;
      if(success){
        if(checkoutEnabled&&!renewing)purchaseComplete(item,amount);
        else closePurchase();
      }else{
        const row=currentPanel.querySelector('.home-purchase-status');row.textContent=notice;row.setAttribute('role','alert');
      }
    });
    const image=sprite(item,'home-purchase-image','purchase');
    purchasePanel.append(make('h2','home-purchase-title',renewing?'续期':'购物'),image,make('strong','home-purchase-name',item.name),
      make('span','home-purchase-duration',renewing?'续期：'+item.durationDays+' 天':durationLabel(item)),
      make('span','home-purchase-price',renewing?item.renewPrice+' 盒币':priceLabel(item)),
      make('span','home-purchase-quantity',renewing?'确定要续期吗？':'数量：1'));
    if(item.currency==='crystals'){
      const currency=make('span','home-purchase-off-currency'),icon=make('span','home-shop-price-icon home-shop-price-crystals');
      currency.setAttribute('aria-hidden','true');currency.append(icon);purchasePanel.append(currency);
    }
    if(checkoutEnabled&&!reason&&!renewing){
      const max=item.currency==='crystals'?1:item.kind==='theme'?32:99;
      const label=purchasePanel.querySelector('.home-purchase-quantity'),total=purchasePanel.querySelector('.home-purchase-price');
      const change=delta=>{
        if(busy||purchasePanel!==currentPanel)return;
        amount=Math.max(1,Math.min(max,amount+delta));minus.disabled=amount===1;plus.disabled=amount===max;
        label.textContent=String(amount);total.textContent=priceLabel({...item,price:item.price*amount});
      };
      const minus=control('home-purchase-minus','−',()=>change(-1)),plus=control('home-purchase-plus','+',()=>change(1));
      minus.setAttribute('aria-label','减少购买数量');plus.setAttribute('aria-label','增加购买数量');
      label.setAttribute('aria-live','polite');total.setAttribute('aria-live','polite');
      purchasePanel.classList.add('home-checkout');purchasePanel.append(minus,plus);change(0);
      if(item.kind==='furniture'&&!item.vip)purchasePanel.append(control('home-purchase-gift','赠送',()=>{
        if(busy||!ownedByMe()||purchasePanel!==currentPanel)return;
        closePurchase();openGift(item,amount);
      }));
    }
    const buy=make('button','home-purchase-buy',renewing?'确定':'购买');buy.type='submit';buy.disabled=!!reason;buy.title=reason;
    const help=make('div','home-purchase-status',reason||(item.source?.priceRecovered===false?'价格和有效期为本机暂定':''));help.setAttribute('role','status');purchasePanel.append(buy,control('home-purchase-cancel','取消',closePurchase),help);
    purchaseLayer.append(purchasePanel);$('#mapContainer')?.append(purchaseLayer);layer?.setAttribute('aria-hidden','true');purchasePanel.focus({preventScroll:true});
  }
  function priceLabel(item){return number(item.price)+' '+(item.currency==='crystals'?'盒晶':'盒币');}
  function purchaseReason(item){
    if(item.previewReason)return item.previewReason;
    if(item.vip&&!redOffer())return '密使专属，可在城东领取免费体验。';
    if(item.kind==='theme'||item.kind==='theme-instance'){
      if(item.kind==='theme-instance'&&!(item.renewPrice>0))return '这份家装暂不支持续期。';
      if(item.currency==='crystals'&&!root.BoxCrystals)return '盒晶钱包暂时不可用。';
      return '';
    }
    const verified=itemById(item.id),currency=item.currency||'coins';
    if(!verified||!['coins','crystals'].includes(currency)||(verified.currency||'coins')!==currency||
       !Number.isSafeInteger(verified.price)||verified.price<1||verified.price!==item.price)return '商品暂未上架，可以先看看。';
    if(currency==='crystals'&&(!checkoutEnabled||!root.BoxCrystals))return '盒晶商品暂未上架或钱包暂不可用。';
    return '';
  }
  const forest=row=>/^local-forest-(hippo|desk|dragonfly)$/.test(row.id)&&row.image==='/legacy/life/showroom/'+row.id.slice(6)+'.svg';
  function shopItems(filter=shopFilter){
    const music=themes.find(row=>row.id==='local-paradise');
    const sourceItems=SHOP_SOURCE.filter(item=>!music||item.id!=='preview-off-keyboard').map(item=>{
      const red=redDecorations.has(item.id)&&itemById(item.id);
      return red?.vip?{...item,...red}:{...item};
    });
    if(music&&filter==='sale')return [music,...sourceItems.filter(item=>item.category==='sale')];
    if(music&&filter==='wallpaper')return wallOrder.map(id=>themes.find(row=>row.id===id)).filter(Boolean);
    const existing=catalog.filter(item=>!SOURCE_BY_ID.has(item.id)).map(item=>({...item,kind:'furniture',currency:item.currency||'coins',category:item.category||BASE_CATEGORIES[item.id]||'other'}));
    if(filter==='forest')return [...themes.filter(t=>t.id==='local-forest'),...existing.filter(forest)];
    existing.push(...showroomPreviews);
    const rank=row=>row.id==='14196'?9:row.videoSlot||100;
    if(filter!=='all')existing.sort((a,b)=>rank(a)-rank(b));
    const all=[...existing,...sourceItems,...themes];
    return filter==='all'?all:[...sourceItems,...existing,...themes].filter(item=>item.category===filter);
  }
  function updateShopWallet(){
    const amount=panel?.querySelector('.home-shop-crystals');if(!amount)return;
    const service=root.BoxCrystals,wallet=service?.snapshot,ready=service?.status==='ready'&&wallet;
    amount.textContent=ready?number(wallet.balance):service?.status==='loading'?'…':'—';
    amount.setAttribute('aria-label',ready?'盒晶余额：'+number(wallet.balance):service?.status==='loading'?'正在读取盒晶余额':'盒晶余额暂不可用');
    const coins=panel.querySelector('.home-shop-coins'),profile=root.BoxAPI?.getProfile?.();if(coins){coins.textContent=number(profile?.coins);coins.setAttribute('aria-label','盒币：'+number(profile?.coins));}
  }
  function renderShop(){
    panel.className='home-warehouse home-shop';panel.setAttribute('aria-label','家居店');layer.classList.add('home-shop-layer');
    panel.append(make('h2','home-shop-title','家居店'),make('div','home-shop-announcement','亲亲小盒子们，家居店全新登场，欢迎光临哦！'));
    const profile=root.BoxAPI?.getProfile?.(),coins=make('div','home-warehouse-coins home-shop-coins',number(profile?.coins)),crystals=make('div','home-shop-crystals','—');coins.setAttribute('aria-label','盒币：'+number(profile?.coins));crystals.setAttribute('aria-label','盒晶余额');panel.append(coins,crystals);
    const atm=control('home-shop-atm','ATM提款',()=>{if(busy||typeof root.BoxGame?.openFrame!=='function')return;close();root.BoxGame.openFrame('canvas/mall/atm/index.html','ATM提款');});atm.disabled=typeof root.BoxGame?.openFrame!=='function';atm.title=atm.disabled?'银行窗口尚未接入。':'打开盒子银行ATM';panel.append(atm);
    const exchange=control('home-shop-exchange','兑换盒晶',()=>root.BoxCrystals?.open?.());exchange.disabled=typeof root.BoxCrystals?.open!=='function';exchange.title=exchange.disabled?'盒晶兑换暂不可用。':BOX_CRYSTAL_COINS_PER_CRYSTAL+'盒币兑换1盒晶';panel.append(exchange);updateShopWallet();
    const exit=control('home-close','关闭家居店',close);exit.textContent='';exit.setAttribute('aria-label','关闭家居店');panel.append(exit);
    if(shopReturn){
      const back=control('home-model-return','返回样板房',returnToModel);
      panel.append(back);
    }
    const categories=make('div','home-shop-categories');
    const filter=id=>()=>{if(busy)return;shopFilter=id;warehousePage=0;selectedItem='';notice='';renderWarehouse();};
    const featured=shopFilter==='forest';
    if(catalog.some(forest)){
      const leaf=control('home-forest','森林系列',filter('forest'));
      leaf.setAttribute('aria-pressed',String(featured));panel.append(leaf);
    }
    SHOP_CATEGORIES.forEach(([id,label],index)=>{const button=control('home-shop-category',label,filter(id));button.style.left=(index%2*75)+'px';button.style.top=([0,66,133,201][Math.floor(index/2)])+'px';button.setAttribute('aria-pressed',String(shopFilter===id));button.dataset.category=id;button.title=hasModels?({lights:'电器（灯具）',other:'卫生（清洁）',decoration:'其他（装饰）',sale:'打折'}[id]||label):label;button.setAttribute('aria-label',label);const icon=make('span','home-shop-category-icon');icon.setAttribute('aria-hidden','true');icon.style.backgroundPosition=(index%4*100/3)+'% '+(index<4?0:100)+'%';button.append(icon);if(id==='sale'){const off=make('span','home-shop-off','Off');off.setAttribute('aria-hidden','true');button.append(off);}categories.append(button);});panel.append(categories);
    const tools=make('div','home-shop-tools');tools.append(control('home-shop-warehouse','家具仓库',()=>chooseDrawer('warehouse')),control('home-shop-all','全部商品',filter('all')));panel.append(tools);
    const items=shopItems(),pages=Math.ceil(items.length/SHOP_PAGE_SIZE);warehousePage=Math.max(0,Math.min(warehousePage,Math.max(0,pages-1)));
    const page=items.slice(warehousePage*SHOP_PAGE_SIZE,(warehousePage+1)*SHOP_PAGE_SIZE),grid=make('div','home-furniture-grid home-shop-grid');grid.setAttribute('role','list');
    for(let index=0;index<(featured?page.length:SHOP_PAGE_SIZE);index++){
      const item=page[index],holder=make('article','home-item-card home-shop-item');
      const slot=featured&&index>=2?index+3:index;
      holder.style.left=([200,342,488,634,782][slot%5])+'px';holder.style.top=(slot<5?172:344)+'px';
      if(item){
        const reason=purchaseReason(item),memberBadge=item.vip||redDecorations.has(item.id),card=control('home-furniture-card home-shop-card','',()=>openPurchase(item));
        card.dataset.itemId=item.id;card.disabled=busy||!ownedByMe();card.title=reason||item.name;
        if(selectedItem===item.id)card.classList.add('home-highlight');
        card.setAttribute('aria-label',item.name+(memberBadge?'，会员商品':'')+(item.discountLabel?'，'+item.discountLabel+'，'+durationLabel(item):'')+'，'+priceLabel(item)+(reason?'，仅预览':''));
        const price=make('span','home-card-count home-shop-price'),icon=make('span','home-shop-price-icon'+(item.currency==='crystals'?' home-shop-price-crystals':''));
        price.setAttribute('aria-label',priceLabel(item));icon.setAttribute('aria-hidden','true');price.append(icon,make('span','home-shop-price-amount',number(item.price)));
        card.append(sprite(item,'','shop'),make('span','home-card-name',item.name),make('span','home-shop-permanent',item.previewDurationLabel|| (item.kind==='theme'?number(item.durationDays)+'天有效':'永久商品')),price);
        if(item.originalPrice){price.classList.add('home-shop-sale');price.append(make('s','home-shop-old-price',number(item.originalPrice)));}
        if(item.discountLabel)card.append(make('span','home-shop-discount-badge',item.discountLabel));
        if(memberBadge){const badge=make('span','home-shop-member-badge');badge.setAttribute('aria-hidden','true');card.append(badge);}
        else if(checkoutEnabled&&item.currency==='crystals'){
          const star=make('span','home-shop-star','★');star.setAttribute('aria-hidden','true');card.append(star);
        }
        holder.append(card);
      }
      else holder.setAttribute('aria-hidden','true');grid.append(holder);
    }
    if(shopFilter==='wallpaper'&&warehousePage===1&&hasModels)
      root.BoxSpringWalls?.shop({panel,themes,control,make,valid:()=>!busy&&!purchaseLayer&&ownedByMe(),
        rooms:async()=>{modelError='';ensureModels();await loadingModels;return modelCatalog?.rooms;},
        enter:room=>{
          resetTour();warehouseTab='models';warehouseFilter='all';warehousePage=Math.floor(roomChoices().indexOf(room)/4);
          openRoomPreview(room,0);$('#homeTour')?.querySelector('.home-spring-start')?.click();
        }});
    if(featured)grid.append(make('div','home-forest-scene','搭配预览 · 墙面和家具分开购买'));
    if(!items.length)grid.append(make('p','home-warehouse-empty',shopFilter==='sale'?'暂时没有折扣商品。':'这个类别暂无全部商品。'));
    panel.append(grid);
    const paging=make('div','home-shop-paging'),prev=pageControl('home-drawer-prev','上一页',()=>{warehousePage--;renderWarehouse();}),next=pageControl('home-drawer-next','下一页',()=>{warehousePage++;renderWarehouse();});prev.disabled=busy||warehousePage===0;next.disabled=busy||warehousePage>=pages-1;paging.append(prev);
    const first=Math.min(Math.max(0,warehousePage-2),Math.max(0,pages-5));
    for(let i=first;i<Math.min(first+5,pages);i++){
      const button=control('home-shop-page',i+1,()=>{warehousePage=i;renderWarehouse();});
      button.style.left=(pages>3?84+(i-first)*20:92+i*32)+'px';if(pages>3)button.style.width='20px';
      button.setAttribute('aria-current',i===warehousePage?'page':'false');button.disabled=busy;paging.append(button);
    }
    paging.append(next,make('span','home-drawer-page',pages?(warehousePage+1)+'/'+pages:'0/0'));panel.append(paging);
    const text=make('div','home-status',notice);text.setAttribute('role','status');panel.append(text);
    if(busy)for(const button of panel.querySelectorAll('button'))button.disabled=true;
  }
  const currentCopies=id=>(home?.placements||[]).filter(row=>row.itemId===id&&row.room===scene);
  function showPlaced(item){
    return hasModels&&isInside()&&warehouseFilter==='placed'&&item.kind==='furniture';
  }
  function locateCopy(id,after){
    if(!canEditFurniture()||busy)return;
    const copies=currentCopies(id);
    if(!copies.length){status('这件家具摆在其他房间，请到对应房间调整。');return;}
    const index=(copies.findIndex(row=>row.id===after)+1)%copies.length;
    const row=copies[index];
    const button=$('#homeFurniture')?.querySelector('[data-placement-id="'+row.id+'"]');
    if(button)selectPlacement(row,button);
  }
  function renderItemActions(item,container){
    if(warehouseTab==='shop'){
      const buy=control('home-item-action',item.kind==='theme'?'购买':'购买一件',()=>openPurchase(item));
      buy.disabled=busy||!ownedByMe();container.append(buy);return;
    }
    if(showPlaced(item)){
      const here=currentCopies(item.id).length;
      const locate=control('home-item-action',here?'调整位置':'在其他房间',()=>locateCopy(item.id));
      locate.disabled=busy||!here;container.append(locate);return;
    }
    if(item.kind==='theme-instance'){
      if(item.original){
        const reset=control('home-item-action','恢复原墙',()=>{if(canPreview(item))useWall(item);});
        reset.disabled=busy||!canPreview(item);container.append(reset);return;
      }
      const expired=item.status!=='owned'||number(item.remainingMs)===0;
      const active=activeTheme(),using=String(active?.id||'')===String(item.instanceId);
      const use=control('home-item-action',using?'取消使用':!isInside()?'进入小屋':item.room?'移至本屋':'使用',()=>{
        if(!isInside()){close();root.BoxScenes?.load('mushroom1');return;}
        homeAction(using?{action:'unequipTheme',room:scene}:{action:'equipTheme',instanceId:item.instanceId,room:scene},using?'已恢复房间原来的样式。':'房间已使用 '+item.name+'。');
      });use.disabled=busy||!ownedByMe()||expired;container.append(use);return;
    }
    const count=ownership(item.id),place=control('home-item-action',isInside()?'摆放':'进入小屋',()=>{
      if(!isInside()){close();root.BoxScenes?.load('mushroom1');return;}placeItem(item);
    });place.disabled=busy||!ownedByMe()||count.available<1;
    if(item.vip||item.modelId||item.award||item.souvenir){container.append(place);return;}
    const gift=control('home-item-action','送礼物',()=>{selectedItem=item.id;openGift(item);});gift.dataset.giftOpen='true';gift.disabled=busy||!ownedByMe()||count.available<1;
    if(canList(item)){
      const sell=control('home-item-action','出售',()=>openFurnitureSale(item));
      sell.disabled=place.disabled;
      gift.textContent='赠送';gift.title='送礼物';
      container.append(sell,gift);
    }else container.append(place,gift);
  }
  // The drawer sits on the bottom edge while decorating. Its blue handle stays
  // accessible even during a preview. No item leaves the stock until the ACK.
  let folded=false,drop=null;
  function removePreview(){
    drop?.surface.remove();drop=null;
  }
  function updateEditor(){
    const editing=!!panel&&checkoutEnabled&&isInside()&&ownedByMe()&&warehouseTab!=='shop';
    document.body.classList.toggle('home-arranging',editing);
    setFurnitureMode(editing);
    if(!editing){folded=false;removePreview();}
    layer?.classList.toggle('home-drawer-layer',editing);
    layer?.classList.toggle('home-drawer-folded',editing&&folded);
    if(!editing||!panel)return;
    if(!folded&&hasModels&&selectedPlacement)clearSelection();
    let handle=panel.querySelector('.home-drawer-toggle');
    if(!handle){
      handle=control('home-drawer-toggle','',()=>{
        if(busy)return;
        if(drop){cancelPreview();return;}
        folded=!folded;updateEditor();handle.focus({preventScroll:true});
      });
      panel.append(handle);
    }
    handle.disabled=busy;
    handle.title=folded?'展开家具仓库':'收起家具仓库';
    handle.setAttribute('aria-label',handle.title);handle.setAttribute('aria-expanded',String(!folded));
    for(const child of panel.children)if(child!==handle)child.inert=folded;
    if(drop)for(const button of drop.surface.querySelectorAll('button'))button.disabled=busy;
  }
  function cancelPreview(){
    if(!drop||busy)return;
    const id=drop.item.id;removePreview();folded=false;updateEditor();
    panel?.querySelector('[data-item-id="'+id+'"]')?.focus({preventScroll:true});
  }
  function useWall(item,quiet=false){
    return item.original?homeAction({action:'unequipTheme',room:scene},'已恢复房间原来的样式。',quiet):
      homeAction({action:'equipTheme',instanceId:item.instanceId,room:scene},'已使用 '+item.name+'。',quiet);
  }
  function canPreview(item){
    if(!checkoutEnabled||!isInside()||!ownedByMe()||warehouseTab!=='warehouse'||!panel)return false;
    if(item.kind==='theme-instance'){
      if(item.original)return !!activeTheme()&&item.replaces===activeTheme().id;
      if(item.room||activeTheme()?.id===item.instanceId)return false;
      return (home.themeInventory||[]).some(row=>row.id===item.instanceId&&!row.room&&row.status==='owned'&&row.remainingMs>0);
    }
    return item.kind==='furniture'&&!showPlaced(item)&&ownership(item.id).available>0;
  }
  function previewPosition(x,y){
    if(!drop||busy||!Number.isFinite(x)||!Number.isFinite(y))return;
    const p=boundedPosition(x,y,drop.item);
    drop.point=p;
    drop.ghost.style.left=p.x+'px';drop.ghost.style.top=p.y+'px';
  }
  function previewPointer(event){
    const p=stagePoint(event);
    previewPosition(p.x,p.y);
  }
  function previewStillValid(){
    return !!drop&&canPreview(drop.item);
  }
  async function confirmPreview(){
    if(!drop||busy)return;
    if(!previewStillValid()){cancelPreview();announce('仓库有变动，请重新选择。',true);return;}
    const current=drop,{item,wall,point}=current;
    const ok=wall?await useWall(item):await placeItem(item,point);
    if(drop!==current)return;
    if(ok){removePreview();updateEditor();if(wall)announce('已换上“'+item.name+'”。');}
    else cancelPreview();
  }
  function startPreview(item){
    if(!canPreview(item)||busy||drop||purchaseLayer||giftLayer)return;
    clearSelection();dismissNotice();
    const wall=item.kind==='theme-instance',surface=make('section','home-drop-surface');
    surface.id='homeDrop';surface.tabIndex=-1;surface.setAttribute('role','dialog');
    surface.setAttribute('aria-label',(wall?'使用墙面':'摆放家具')+'：'+item.name);
    const ghost=make('div',wall?'home-drop-ghost home-drop-wall':'home-drop-ghost home-furniture');
    ghost.setAttribute('aria-hidden','true');
    ghost.append(sprite(item,'','placement'));
    if(!wall)paintPlacement(ghost,{itemId:item.id,x:0,y:0});
    const ribbon=make('div','home-drop-ribbon');
    const spots=wall?[{x:512,y:360}]:suggestedPlaces(item);
    let index=0;
    ribbon.append(make('strong','',item.name),make('span','',wall?'点击房间换上墙面':'点选位置摆放，方向键微调'));
    if(spots.length>1)ribbon.append(control('home-drop-next','换个位置',()=>{
      if(drop!==current||busy)return;
      index=(index+1)%spots.length;
      previewPosition(spots[index].x,spots[index].y);
      surface.focus({preventScroll:true});
    }));
    ribbon.append(control('home-drop-ok',wall?'使用':'放在这里',confirmPreview),control('home-drop-cancel','取消',cancelPreview));
    for(const type of ['pointerdown','pointermove','pointerup','click'])ribbon.addEventListener(type,stopEvent);
    surface.append(ghost,ribbon);
    const current={item,wall,surface,ghost,point:null};
    drop=current;folded=true;updateEditor();layer.append(surface);
    previewPosition(spots[0].x,spots[0].y);
    for(const type of ['pointerdown','pointermove']){
      surface.addEventListener(type,event=>{
        event.stopPropagation();
        // Don't carry the ghost up to the toolbar on the way to "放在这里".
        if(drop===current&&(type==='pointermove'?(event.buttons&1):event.button===0))previewPointer(event);
      });
    }
    surface.addEventListener('click',event=>{
      event.stopPropagation();if(drop!==current||busy||event.button!==0)return;
      if(event.detail!==0)previewPointer(event);
      confirmPreview();
    });
    surface.addEventListener('contextmenu',event=>{
      event.preventDefault();event.stopPropagation();if(drop===current)cancelPreview();
    });
    surface.focus({preventScroll:true});
  }
  function onPreviewKey(event){
    // Handle only the innermost active dialog before the generic Esc binding
    // in local-game. Cancelling a renewal must not also leave the room editor.
    if(drag&&event.key==='Escape'){
      event.preventDefault();event.stopImmediatePropagation?.();event.stopPropagation();cancelMove();return;
    }
    if(carry&&event.key==='Escape'){
      event.preventDefault();event.stopImmediatePropagation?.();event.stopPropagation();
      stopCarry();return;
    }
    if(event.key==='Escape'&&roomPreview&&!purchaseLayer&&!giftLayer){
      event.preventDefault();event.stopImmediatePropagation?.();event.stopPropagation();
      if(!busy&&!event.isComposing){
        if(planAsk||readySlots){planAsk=null;layoutIntent=null;readySlots=null;renderWarehouse();}else hideRoomPreview();
      }
      return;
    }
    if(event.key==='Escape'&&(purchaseLayer||giftLayer)){
      event.preventDefault();event.stopImmediatePropagation?.();event.stopPropagation();
      if(!busy&&!event.isComposing){
        if(purchaseLayer)closePurchase();else closeGift();
        if(panel)panel.focus({preventScroll:true});
      }
      return;
    }
    if(!drop)return;
    const steps={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]};
    const step=Object.hasOwn(steps,event.key)?steps[event.key]:null;
    if(!step&&event.key!=='Escape'&&event.key!=='Enter')return;
    if(event.key==='Enter'&&event.target.closest('button'))return;
    event.preventDefault();event.stopImmediatePropagation?.();event.stopPropagation();
    if(busy||event.isComposing)return;
    if(event.key==='Escape'){cancelPreview();return;}
    if(event.key==='Enter'){if(!event.repeat)confirmPreview();return;}
    const {x,y}=drop.point;
    previewPosition(x+step[0]*(event.shiftKey?2.5:1),y+step[1]*(event.shiftKey?2.5:1));
  }
  document.addEventListener('keydown',onPreviewKey,true);
  // 拖动的是库存卡片的轻量副本，手指或鼠标仍由原按钮捕获。
  // 没有离开点击阈值时，保留原来的点选、方向键和回车确认。
  let carry=null;
  const draggedCards=new WeakSet();
  function consumeCarryClick(card,event){
    if(!draggedCards.delete(card)||event.detail===0)return false;
    event.preventDefault();event.stopPropagation();return true;
  }
  function stopCarry(cancel=true){
    if(!carry)return;
    const {card,pointerId,ghost}=carry;
    carry=null;
    if(cancel||ghost)draggedCards.add(card);
    ghost?.remove();
    layer?.classList.remove('home-carrying');
    if(card.hasPointerCapture?.(pointerId))card.releasePointerCapture(pointerId);
  }
  function bindCarry(card,item){
    card.classList.add('home-stock-drag');
    const owns=event=>carry?.card===card&&carry.pointerId===event.pointerId;
    const wall=item.kind==='theme-instance';
    const inside=p=>p.x>=0&&p.x<1024&&p.y>=0&&p.y<DRAWER_TOP;
    const foot=p=>boundedPosition(p.x,p.y+number(item.height)/2,item);
    card.addEventListener('pointerdown',event=>{
      draggedCards.delete(card);
      if(carry||event.button!==0||event.isPrimary===false||!card.isConnected||!card.setPointerCapture||
         drop||busy||folded||purchaseLayer||giftLayer||!canPreview(item))return;
      try{card.setPointerCapture(event.pointerId);}catch{return;}
      carry={card,pointerId:event.pointerId,start:stagePoint(event),ghost:null};
    });
    card.addEventListener('pointermove',event=>{
      if(!owns(event))return;
      const p=stagePoint(event),{start}=carry;
      if(!carry.ghost){
        if(Math.hypot(start.x-p.x,start.y-p.y)<7)return;
        clearSelection();dismissNotice();
        const ghost=make('div',wall?'home-carry-ghost home-carry-wall':'home-carry-ghost home-furniture');
        ghost.setAttribute('aria-hidden','true');ghost.append(sprite(item,'','placement'));
        if(!wall)paintPlacement(ghost,{itemId:item.id,x:0,y:0});
        carry.ghost=ghost;layer.append(ghost);layer.classList.add('home-carrying');
      }
      const valid=inside(p),pos=wall||!valid?p:foot(p);
      carry.ghost.classList.toggle('over-drawer',!valid);
      carry.ghost.style.left=pos.x+'px';carry.ghost.style.top=pos.y+'px';
    });
    card.addEventListener('pointerup',event=>{
      if(!owns(event))return;
      const moved=!!carry.ghost,p=stagePoint(event);
      stopCarry(false);
      if(!moved||!inside(p)||!card.isConnected||busy||drop||folded||!canPreview(item))return;
      if(wall)useWall(item,true);
      else placeItem(item,foot(p));
    });
    for(const name of ['pointercancel','lostpointercapture','contextmenu']){
      card.addEventListener(name,event=>{
        if(name==='contextmenu'&&carry?.card===card){event.preventDefault();stopCarry();}
        else if(owns(event))stopCarry();
      });
    }
  }
  root.addEventListener('blur',()=>{stopCarry();cancelMove();});
  function addWarehouseHint(card,item,count){
    const wall=item.kind==='theme-instance';
    const action=wall?(item.status!=='owned'?'已到期':activeTheme()?.id===item.instanceId?'本房间正在使用':item.room?'已在其他房间使用':'拖进房间或点击更换墙面'):
      showPlaced(item)?(currentCopies(item.id).length?'点击定位已摆放的家具':'已摆在其他房间'):
      (count.available>0?'拖进房间或点击选择位置':'已全部摆放');
    const desc=make('span','home-stock-hint');
    desc.setAttribute('aria-hidden','true');
    desc.append(make('strong','',item.name),make('span','',(wall?durationLabel(item):showPlaced(item)?'已摆放 '+(count.owned-count.available)+' 件':'可用 '+count.available+' 件')+' · '+action));
    card.append(desc);
  }
  // Only request the rooms and sprite sheets when their tabs are opened.
  // Ordinary movement, farm reads, guests and old servers never need them.
  function setWorkshopClock(data){
    envoyDeadline=Number.isSafeInteger(data.home?.envoyUntil)&&Number.isSafeInteger(data.serverTime)
      ?Date.now()+Math.max(0,data.home.envoyUntil-data.serverTime):0;
    if(!data.home?.workshop||!Number.isFinite(data.serverTime))return;
    // Use the remaining server day, not the player's time zone or clock.
    const remaining=86400000-((data.serverTime+8*3600000)%86400000);
    workshopReset=Date.now()+remaining;
  }
  function scheduleNewDay(){
    clearTimeout(workshopTimer);workshopTimer=0;
    if(!workshopReset||!panel||!ownedByMe()||!['models','materials'].includes(warehouseTab))return;
    const day=home.workshop?.day;
    if(!day)return;
    const reset=async()=>{
      if(!panel||!ownedByMe()||!['models','materials'].includes(warehouseTab)||day!==home.workshop?.day)return;
      if(busy){workshopTimer=setTimeout(reset,1000);return;}
      workshopReset=0;
      try{
        await refresh();
        if(day!==home?.workshop?.day&&roomPreview&&!roomPreview.video){
          notice='新的一天到了，可以继续找材料了。';drawRoomPreview();
        }
      }catch{
        if(panel&&ownedByMe()&&day===home.workshop?.day)workshopTimer=setTimeout(reset,60000);
      }
    };
    workshopTimer=setTimeout(reset,Math.max(100,workshopReset-Date.now()+150));
  }
  function ensureModels(){
    if(modelCatalog||loadingModels||modelError)return;
    loadingModels=root.BoxAPI.request('/api/home/models',{adoptProfile:false}).then(data=>{
      if(!data?.rooms?.length||!Array.isArray(data.materials)||!Array.isArray(data.categories)||
        data.rooms.some(room=>!themes.some(t=>t.id===room.wall)||!room.pieces?.length||
          (room.video?room.pieces.some(p=>!itemById(p.itemId)):!/^32\d{6}$/.test(room.id)))||
        data.materials.some(item=>!/^\/legacy\/life\/materials\/[a-z]+\.svg$/.test(item.image)))
        throw Error('样板房目录不完整，请刷新游戏。');
      modelCatalog=data;
    }).catch(error=>{modelError=error.message||'暂时无法打开样板房';}).finally(()=>{
      loadingModels=null;
      if(panel&&ownedByMe()&&['models','materials'].includes(warehouseTab))renderWarehouse();
      else if(albumKind==='sets'&&$('#homeAlbum')&&ownedByMe())drawAlbum();
    });
  }
  function resetTour(){
    fromSetGrid=false;layoutIntent=null;planAsk=null;roomPreview=null;shopReturn=null;readySlots=null;previewSlot=0;recipeTarget=null;
    $('#homeTour')?.remove();
    if(panel)panel.inert=false;
  }
  function modelPager(pages,info){
    const page=step=>{if(!busy){warehousePage+=step;notice='';renderWarehouse();}};
    const prev=pageControl('home-drawer-prev','上一页',()=>page(-1)),next=pageControl('home-drawer-next','下一页',()=>page(1));
    prev.disabled=warehousePage<=0;
    next.disabled=warehousePage>=pages-1;
    panel.append(prev,next,make('span','home-drawer-page',pages?(warehousePage+1)+'/'+pages:'0/0'),
      make('div','home-item-preview home-model-caption',info));
  }
  function modelGroup(id,label){
    const button=control('home-type-filter',label,()=>{
      if(busy)return;
      warehouseFilter=id;warehousePage=0;notice='';renderWarehouse();
    });
    button.setAttribute('aria-pressed',String(id===warehouseFilter));
    button.title=label;
    return button;
  }
  function renderModelDrawer(){
    const statusLine=make('div','home-status',notice);
    statusLine.setAttribute('role','status');panel.append(statusLine);
    if(!modelCatalog){
      ensureModels();
      const wait=make('div','home-model-loading',modelError||'正在打开样板房……');
      if(modelError)wait.append(control('home-item-action','重试',()=>{modelError='';renderWarehouse();}));
      panel.append(wait);
    }else if(warehouseTab==='materials')renderMaterials();
    else renderModels();
    if(busy)for(const button of panel.querySelectorAll('button'))button.disabled=true;
    updateEditor();
    if(roomPreview)drawRoomPreview();
  }
  function roomChoices(){
    const rooms=modelCatalog.rooms;
    if(warehouseFilter.startsWith('find:')){
      const group=warehouseFilter.slice(5);
      return rooms.filter(room=>!room.video&&room.pieces.some(p=>p.group===group));
    }
    return rooms.filter(room=>warehouseFilter==='all'||(warehouseFilter==='tour'?room.video:room.category===warehouseFilter));
  }
  function collected(piece){return !!home?.workshop?.collected?.[piece.id];}
  function usingModel(room){
    return isInside()&&!room.video&&home?.modelPlans?.[scene]?.modelId===room.id;
  }
  async function showPlans(){
    const version=sceneVersion;
    if(!await showWarehouse('model'))return;
    const drawer=panel;
    if(loadingModels)await loadingModels;
    if(!panel||drawer!==panel||sceneVersion!==version||!ownedByMe()||busy||roomPreview||
        warehouseTab!=='models'||warehouseFilter!=='all'||warehousePage!==0||!modelCatalog)return;
    const room=modelCatalog.rooms.find(usingModel);
    if(!room)return;
    warehousePage=Math.floor(roomChoices().indexOf(room)/4);
    openRoomPreview(room,Math.max(0,room.pieces.findIndex(p=>!ownership(p.id).owned)));
  }
  function roomMark(room){
    if(usingModel(room))return '使用中 · 已有 '+room.pieces.filter(p=>ownership(p.id).owned).length+'/'+room.pieces.length;
    if(room.video)return '实景 · 可摆 '+stockSlots(room).length+'/'+room.pieces.length;
    return '今日互动 '+room.pieces.filter(collected).length+'/'+room.pieces.length;
  }
  function renderModels(){
    const list=roomChoices(),pages=Math.ceil(list.length/4);
    const filters=make('div','home-model-filters');
    filters.append(modelGroup('all','全部'),modelGroup('tour','实景'));
    for(const name of modelCatalog.categories)filters.append(modelGroup(name,name));
    const grid=make('div','home-model-grid');
    warehousePage=Math.max(0,Math.min(warehousePage,pages-1));
    const group=warehouseFilter.startsWith('find:')?warehouseFilter.slice(5):'';
    for(const room of list.slice(warehousePage*4,warehousePage*4+4)){
      const card=control('home-model-card','',()=>{
        const target=room.pieces.findIndex(p=>p.group===group&&!collected(p));
        openRoomPreview(room,target>=0?target:Math.max(0,room.pieces.findIndex(p=>p.group===group)));
      });
      card.dataset.modelId=room.id;card.setAttribute('aria-label','参观'+room.name);
      const window=make('span','home-model-window');
      window.setAttribute('aria-hidden','true');
      window.append(roomStage(room,false));
      card.append(window,make('strong','',room.name),make('span','home-room-mark',roomMark(room)));
      grid.append(card);
    }
    panel.append(filters,grid);
    const found=number(home?.workshop?.explored?.length);
    modelPager(pages,group?'寻找'+group+'类家具 · 选房间后点击互动':
      '点击参观，和样板家具互动收集材料　·　已探索 '+found+' 件');
  }
  function materialIcon(m){
    const icon=make('span','home-material-icon');
    icon.style.backgroundImage='url("'+m.image+'")';icon.setAttribute('aria-hidden','true');return icon;
  }
  function findGroup(group){
    if(busy)return;
    resetTour();warehouseTab='models';warehouseFilter='find:'+group;warehousePage=0;notice='';
    const first=roomChoices().findIndex(room=>room.pieces.some(p=>p.group===group&&!collected(p)));
    if(first>=0)warehousePage=Math.floor(first/4);
    renderWarehouse();
  }
  function renderMaterials(){
    const amount=item=>number(home?.workshop?.quantities?.[item.id]);
    const all=modelCatalog.materials,owned=all.filter(item=>amount(item)>0);
    const list=warehouseFilter==='held'?owned:all;
    const pages=Math.ceil(list.length/DRAWER_PAGE_SIZE);
    warehousePage=Math.max(0,Math.min(warehousePage,pages-1));
    const groups=make('div','home-material-filters'),grid=make('div','home-furniture-grid home-materials');
    groups.append(modelGroup('all','全部'),modelGroup('held','已有'));
    if(modelCatalog.forging&&patterns.length&&root.BoxCraft?.open){
      const link=control('home-type-filter','去打造',()=>{
        if(!link.isConnected||busy||!ownedByMe())return;
        close();root.BoxCraft.open({furniture:true});
      });
      groups.append(link);
    }
    for(const m of list.slice(warehousePage*DRAWER_PAGE_SIZE,warehousePage*DRAWER_PAGE_SIZE+DRAWER_PAGE_SIZE)){
      const qty=amount(m),hint='与样板房中的'+m.group+'类家具互动有机会获得。';
      const holder=make('article','home-item-card'),card=control('home-furniture-card home-material','',()=>findGroup(m.group));
      card.setAttribute('aria-label',m.name+'，已有'+qty+'，去找'+m.group+'类家具');
      card.dataset.materialId=m.id;card.dataset.empty=String(!qty);card.title=hint;
      const tip=make('span','home-stock-hint');
      tip.setAttribute('aria-hidden','true');tip.append(make('strong','',m.name),make('span','',hint));
      card.append(materialIcon(m),make('span','home-card-name',m.name),make('span','home-card-count',qty),tip);
      const link=control('home-item-action','去找'+m.group+'家具',()=>findGroup(m.group));
      holder.append(card,make('div','home-card-duration','已收集 '+qty),link);grid.append(holder);
    }
    if(!list.length)grid.append(make('p','home-warehouse-empty','还没有材料，点「全部」查看收集方法。'));
    panel.append(groups,grid);
    modelPager(pages,'共收集 '+owned.length+' / '+all.length+' 种材料　·　点材料查看对应的样板房');
  }
  function stockSlots(room){
    const left=new Map(),slots=[];
    for(const [i,piece] of room.pieces.entries()){
      const id=room.video?piece.itemId:piece.id,n=left.get(id)??ownership(id).available;
      if(n>0){left.set(id,n-1);slots.push(i);}
    }
    return slots;
  }
  function selectShopPage(item){
    shopFilter=forest(item)?'forest':item.kind==='theme'?'wallpaper':categorize(item);
    const index=shopItems().findIndex(row=>row.id===item.id);
    if(index>=0){warehousePage=Math.floor(index/SHOP_PAGE_SIZE);selectedItem=item.id;}
  }
  function modelShop(item){
    if(busy||!roomPreview||!ownedByMe())return;
    const memory={room:roomPreview,slot:previewSlot,page:warehousePage,filter:warehouseFilter,fromSetGrid};
    resetTour();shopReturn=memory;
    warehouseTab='shop';notice='';selectShopPage(item);renderWarehouse();
    panel.querySelector('[data-item-id="'+item.id+'"]')?.focus({preventScroll:true});
    root.BoxCrystals?.refresh?.().catch(()=>{});
  }
  function returnToModel(){
    if(!shopReturn||busy||!ownedByMe())return;
    const {room,slot,page,filter}=shopReturn;fromSetGrid=shopReturn.fromSetGrid;
    shopReturn=null;warehouseTab='models';warehouseFilter=filter;warehousePage=page;
    openRoomPreview(room,slot);
  }
  function openRoomPreview(room,slot){
    if(!ownedByMe()||busy)return;
    clearSelection();notice='';folded=false;roomPreview=room;layoutIntent=null;planAsk=null;readySlots=null;previewSlot=slot;
    renderWarehouse();
    $('#homeTour')?.focus({preventScroll:true});
  }
  function hideRoomPreview(){
    if(!roomPreview||busy||!ownedByMe())return;
    const id=roomPreview.id;
    if(fromSetGrid){
      close();drawAlbum();
      $('#homeAlbum')?.querySelector('[data-model-id="'+id+'"]')?.focus({preventScroll:true});
      return;
    }
    resetTour();notice='';renderWarehouse();
    panel?.querySelector('[data-model-id="'+id+'"]')?.focus({preventScroll:true});
  }
  function modelObject(room,piece){
    if(room.video)return itemById(piece.itemId);
    return piece;
  }
  function patternSprite(room,piece){
    const art=make('span','home-furniture-image home-pattern-image');
    art.setAttribute('aria-hidden','true');
    art.style.backgroundImage='url("life/patterns/'+room.id+'.svg")';
    art.style.backgroundSize=room.cols*100+'% '+room.rows*100+'%';
    art.style.backgroundPosition=(piece.slot%room.cols)*100/(room.cols-1)+'% '+Math.floor(piece.slot/room.cols)*100+'%';
    return art;
  }
  const tourSprite=(room,piece)=>room.video?sprite(modelObject(room,piece),'','placement'):patternSprite(room,piece);
  function roomStage(room,interactive){
    const committing=interactive&&readySlots,active=interactive&&!committing&&usingModel(room);
    const stage=make('span','home-tour-stage'),wall=committing||active?activeTheme():themes.find(t=>t.id===room.wall);
    const background=wall?.sceneImage||root.BoxScenes?.assetFor?.(scene)||'/map/'+scene+'.jpg';
    stage.append(sprite({kind:'theme',image:background},'home-tour-wall'));
    room.pieces.forEach((piece,i)=>{
      const item=modelObject(room,piece);
      if(committing&&!readySlots.includes(i))return;
      const box=active&&!ownership(piece.id).owned&&modelCatalog.forging&&root.BoxCraft?.open&&itemById(piece.id)?.modelId===room.id;
      const tile=interactive?control('home-furniture home-model-object','',()=>{
        if(!tile.isConnected||busy||planAsk||roomPreview!==room||!ownedByMe())return;
        if(!box)return selectPiece(room,i);
        if(usingModel(room)){close();root.BoxCraft.open({pieceId:piece.id});}
      }):
        make('span','home-furniture home-model-object');
      tile.append(tourSprite(room,piece));
      if(room.video)paintPlacement(tile,piece);
      else{
        tile.style.left=piece.x+'px';tile.style.top=piece.y+'px';
        tile.style.width=item.width+'px';tile.style.height=item.height+'px';
        tile.style.zIndex=String(90+piece.y);
        if(piece.rotation===180)tile.querySelector('.home-furniture-image').style.transform='scaleX(-1)';
      }
      if(interactive){
        tile.dataset.slot=String(i);
        if(box){
          tile.title='打开'+item.name+'工具箱';
          tile.classList.add('home-plan-missing');
          tile.append(make('span','home-plan-box'));
          tile.setAttribute('aria-label',tile.title);
        }else{
          tile.setAttribute('aria-pressed',String(i===previewSlot));
          tile.setAttribute('aria-label',item.name+'，'+(i+1)+'号');
          tile.title=item.name;
          if(!room.video&&collected(piece))tile.append(make('span','home-model-stamp','✓'));
        }
        tile.disabled=busy||!!readySlots;
      }
      stage.append(tile);
    });
    return stage;
  }
  function audition(room,piece){
    if(piece.shape==='piano'||piece.itemId==='14245')root.BoxMusicWeek?.audition?.(String(1+previewSlot%8));
    if(piece.shape==='drums')root.BoxMusicWeek?.audition?.('drums');
    if(piece.id==='30010296'||piece.itemId==='14142')root.BoxMusicWeek?.audition?.('stereo');
  }
  function selectPiece(room,i){
    if(room!==roomPreview||busy||readySlots||planAsk)return;
    previewSlot=i;notice='';audition(room,room.pieces[i]);drawRoomPreview();
    $('#homeTour')?.querySelector('[data-slot="'+i+'"]')?.focus({preventScroll:true});
  }
  function checkModelReceipt(body,data){
    const model=modelCatalog?.rooms.find(r=>r.id===body.modelId),sameOwner=data.home?.owner?.account===home?.owner?.account;
    if(body.action==='useModel'||body.action==='applyModel'){
      const plan=data.home?.modelPlans?.[body.room];
      if(!sameOwner||data.room!==body.room||(body.modelId!==null&&(!model||model.video))||!plan||
          plan.requestId!==body.requestId||plan.modelId!==body.modelId||plan.version!==body.planVersion+1)
        throw Object.assign(Error('请核对最新的样板房图纸。'),{code:'MODEL_PLAN_CHANGED'});
      if(body.action==='applyModel'){
        const rows=data.home.placements?.filter(p=>p.room===body.room);
        if(!model||data.modelId!==model.id||data.placed!==body.slots.length||rows?.length!==data.placed||
          plan.layout?.length!==data.placed||body.slots.some((slot,i)=>{
            const entry=plan.layout[i],piece=model.pieces[slot],row=rows[i];
            return !piece||!row.id||entry?.slot!==slot||entry.id!==row.id||piece.id!==row.itemId||
              piece.x!==row.x||piece.y!==row.y||piece.rotation!==row.rotation;
          }))throw Object.assign(Error('请重新核对房间内的摆放。'),{code:'TOUR_STOCK_CHANGED'});
      }
    }else if(body.action==='collectModel'){
      const piece=model?.pieces.find(p=>p.id===body.pieceId),state=data.home?.workshop;
      if(!sameOwner||!piece||!state||state.day!==body.day||state.collected?.[body.pieceId]!==data.materialId||
          !modelCatalog.materials.some(m=>m.id===data.materialId&&m.group===piece.group&&number(state.quantities?.[m.id])>0))
        throw Error('材料还未确认，请再点一次家具。');
    }else{
      const rows=data.home?.placements?.filter(row=>row.room===body.room);
      if(!sameOwner||!model?.video||data.modelId!==model.id||data.placed!==body.slots.length||rows?.length!==data.placed||
          body.slots.some((n,i)=>!model.pieces[n]||Object.entries(model.pieces[n]).some(([key,v])=>rows[i][key]!==v)))
        throw Error('布置还未确认，请重新打开仓库。');
    }
  }
  async function interact(room,piece){
    if(room!==roomPreview||busy||planAsk||collected(piece)||!ownedByMe()||!isInside())return;
    const version=sceneVersion;
    audition(room,piece);
    const ok=await homeAction({action:'collectModel',pieceId:piece.id,modelId:room.id,day:home?.workshop?.day,room:scene});
    if(version!==sceneVersion||room!==roomPreview)return;
    if(ok)$('#homeTour')?.querySelector('.home-tour-result')?.classList.add('found');
    $('#homeTour')?.querySelector('[data-slot="'+previewSlot+'"]')?.focus({preventScroll:true});
  }
  async function furnishTour(room){
    if(busy||room!==roomPreview||!readySlots||!ownedByMe()||!isInside())return;
    const version=sceneVersion;
    if(!room.video&&(!layoutIntent||layoutIntent.modelId!==room.id||layoutIntent.room!==scene))return;
    const ok=await homeAction(room.video?
      {action:'applyTour',modelId:room.id,room:scene,slots:[...readySlots]}:layoutIntent);
    if(version!==sceneVersion||room!==roomPreview)return;
    if(!ok){layoutIntent=null;readySlots=null;renderWarehouse();return;}
    const message=notice;
    resetTour();warehouseTab='warehouse';warehouseFilter='all';warehousePage=0;folded=true;
    renderWarehouse();announce(message);
    panel.querySelector('.home-drawer-toggle')?.focus({preventScroll:true});
  }
  function planActions(room,actions){
    const ready=button=>button.isConnected&&!busy&&ownedByMe()&&room===roomPreview&&isInside();
    if(planAsk){
      const intent=planAsk;
      const cancel=control('home-tour-link','取消',()=>{
        if(!ready(cancel)||intent!==planAsk)return;
        planAsk=null;drawRoomPreview();
        $('#homeTour')?.querySelector('.home-plan-use')?.focus({preventScroll:true});
      });
      const yes=control('home-tour-cta',intent.modelId?'确认使用':'确认停用',()=>{
        if(!ready(yes)||intent!==planAsk)return;
        planAsk=null;
        homeAction(intent);
      });
      yes.classList.add('home-plan-confirm');
      actions.append(cancel,yes);
      return true;
    }
    const active=usingModel(room),current=home?.modelPlans?.[scene];
    const use=control('home-tour-cta',active?'停用':'使用',()=>{
      if(!ready(use)||planAsk)return;
      const requestId=root.crypto?.randomUUID?.()||root.BoxCrystals?.uuid?.();
      if(!requestId){notice='请刷新后再使用样板房。';drawRoomPreview();return;}
      planAsk={action:'useModel',room:scene,server:Number(root.BoxAPI.getProfile().server),requestId,
        modelId:active?null:room.id,planVersion:current?.version??0};
      notice='';drawRoomPreview();
      $('#homeTour')?.querySelector('.home-plan-confirm')?.focus({preventScroll:true});
    });
    use.classList.add('home-plan-use');actions.append(use);
    return false;
  }
  function tourActions(room,actions){
    if(!isInside()){
      actions.append(control('home-tour-cta','进入格子屋',()=>{close();root.BoxScenes?.load('mushroom1');}));return;
    }
    if(readySlots){
      const cancel=control('home-tour-link','取消',()=>{
        if(!cancel.isConnected||busy)return;
        layoutIntent=null;readySlots=null;drawRoomPreview();
      });
      const yes=control('home-tour-cta','确认摆放 '+readySlots.length+' 件',()=>{
        if(yes.isConnected)furnishTour(room);
      });
      actions.append(cancel,yes);return;
    }
    if(!room.video){
      if(planActions(room,actions))return;
      const piece=room.pieces[previewSlot];
      if(modelCatalog.forging&&root.BoxCraft?.open&&itemById(piece.id)?.modelId===room.id){
        if(recipeTarget&&recipeTarget.id!==piece.id){
          const back=control('home-tour-link','返回'+recipeTarget.name+'配方',()=>{
            if(!back.isConnected||busy||!ownedByMe()||!recipeTarget)return;
            const pieceId=recipeTarget.id;
            close();root.BoxCraft.open({pieceId});
          });
          actions.append(back);
        }
        const book=control('home-tour-cta',usingModel(room)?'工具箱':'查看配方',()=>{
          if(!book.isConnected||busy||!ownedByMe()||room!==roomPreview||room.pieces[previewSlot]!==piece)return;
          close();root.BoxCraft.open({pieceId:piece.id});
        });
        actions.append(book);
      }
      actions.append(control('home-tour-link','查看材料仓库',()=>chooseDrawer('materials')));return;
    }
    actions.append(placeDesign(room));
  }
  function placeDesign(room){
    const occupied=home.placements.some(row=>row.room===scene),slots=stockSlots(room);
    const place=control('home-tour-cta',occupied?'仅可布置空房间':'摆放已有的 '+slots.length+' 件',()=>{
      if(!place.isConnected||!slots.length||busy||occupied||room!==roomPreview||!ownedByMe()||!isInside()||planAsk||readySlots)return;
      if(!room.video){
        if(!usingModel(room))return;
        const requestId=root.crypto?.randomUUID?.()||root.BoxCrystals?.uuid?.();
        if(!requestId){notice='请刷新后再摆放家具。';drawRoomPreview();return;}
        layoutIntent={action:'applyModel',room:scene,server:Number(root.BoxAPI.getProfile().server),
          planVersion:home.modelPlans[scene].version,requestId,modelId:room.id,slots:[...slots]};
      }
      readySlots=slots;previewSlot=slots.includes(previewSlot)?previewSlot:slots[0];
      notice='';drawRoomPreview();
      $('#homeTour')?.querySelector('.home-tour-cta:not(:disabled)')?.focus({preventScroll:true});
    });
    place.disabled=occupied||!slots.length;
    return place;
  }
  function describePiece(room,card){
    const piece=room.pieces[previewSlot],item=modelObject(room,piece);
    const art=make('span','home-tour-art');
    art.append(room.video?sprite(item,'','album'):patternSprite(room,piece));
    card.append(art,make('strong','home-tour-name',item.name));
    if(room.video){
      const qty=ownership(item.id),wall=themes.find(row=>row.id===room.wall);
      card.append(make('span','home-tour-desc','可用 '+qty.available+' 件　·　'+priceLabel(item)),
        control('home-tour-link','在家居店查看',()=>modelShop(item)),
        control('home-tour-wall-link','墙面：'+wall.name+' ›',()=>modelShop(wall)));
    }else{
      const done=collected(piece),own=home?.workshop?.quantities||{};
      const rewards=make('div','home-tour-rewards');
      const reward=piece.rewardId;
      for(const m of modelCatalog.materials.filter(m=>m.group===piece.group&&(!reward||m.id===reward))){
        const tile=make('span','home-tour-reward');
        tile.append(materialIcon(m),make('span','',m.name+' × '+number(own[m.id])));rewards.append(tile);
      }
      const play=control('home-tour-cta',done?'今日已互动':isInside()?'互动找材料':'回房间后互动',()=>interact(room,piece));
      play.disabled=done||!isInside()||!home?.workshop?.day;
      card.append(make('span','home-tour-desc',piece.group+'类 · 可找到'),rewards,play);
    }
  }
  function drawRoomPreview(){
    if(!roomPreview||!panel||warehouseTab!=='models'||!ownedByMe())return;
    const room=roomPreview,index=room.pieces[previewSlot];
    const view=$('#homeTour')||make('section','home-tour');
    if(!view.id){
      view.id='homeTour';view.setAttribute('role','dialog');view.setAttribute('aria-modal','true');view.tabIndex=-1;
      layer.append(view);
    }
    panel.inert=true;
    view.setAttribute('aria-label',room.name+' · 样板房');
    const stage=make('div','home-tour-view'),sidebar=make('div','home-tour-info');
    stage.append(roomStage(room,true));
    describePiece(room,sidebar);
    const bar=make('div','home-tour-bar');
    const title=make('div','home-tour-title');
    title.append(make('strong','',room.name),make('span','',room.video?'实景布置 · '+room.category:room.category+' · '+roomMark(room)));
    const close=pageControl('home-close',fromSetGrid?'返回小家图鉴':'返回样板房列表',hideRoomPreview);
    bar.append(title);
    if(!busy&&!planAsk&&!readySlots&&room.id==='32000009')
      root.BoxSpringWalls?.tour({view,bar,room,themes,make,control,roomStage,modelShop,back:drawRoomPreview,
        valid:()=>!busy&&ownedByMe()&&roomPreview===room});
    if(usingModel(room)&&!planAsk&&!readySlots)bar.append(placeDesign(room));
    bar.append(close);
    const strip=make('div','home-tour-strip');
    for(const [i,piece] of room.pieces.entries()){
      const item=modelObject(room,piece);
      const btn=control('home-tour-small','',()=>selectPiece(room,i));
      btn.setAttribute('aria-label','选择'+item.name+'，'+(i+1)+'号');btn.title=item.name;
      btn.setAttribute('aria-pressed',String(i===previewSlot));
      btn.append(room.video?sprite(item,'','album'):patternSprite(room,piece));
      if(!room.video&&collected(piece))btn.append(make('span','home-model-stamp','✓'));
      btn.disabled=!!readySlots;
      if(readySlots&&!readySlots.includes(i))btn.classList.add('home-missing-piece');
      strip.append(btn);
    }
    const actions=make('div','home-tour-actions');
    tourActions(room,actions);
    const prior=home?.modelPlans?.[scene]?.modelId;
    const note=planAsk?((!planAsk.modelId?'停用这张图纸':prior?'换用这张图纸':'使用这张图纸')+'？家具、墙面和摆放都保留。'):
      readySlots?'只摆图中已有家具，不换墙面、不花钱。':
      usingModel(room)?'点工具箱打造，下方选家具可互动找材料。':room.video?'点家具查看同款，摆放只使用仓库中的家具。':
      (isInside()?'点选家具后互动，每件每天可找到一份材料。':'先进入自己的格子屋，就可以收集材料。');
    const result=make('div','home-tour-result',notice||note);result.setAttribute('role','status');
    if(notice&&collected(index)&&!room.video)result.classList.add('found');
    const footer=make('div','home-tour-footer');footer.append(result,actions);
    view.replaceChildren(bar,stage,sidebar,strip,footer);
    if(busy||readySlots||planAsk){
      for(const button of view.querySelectorAll('button')){
        if(busy||button.closest('.home-tour-info')||(planAsk&&!button.closest('.home-tour-actions')))button.disabled=true;
      }
    }
    strip.scrollLeft=Math.max(0,(previewSlot-6)*68);
  }
  function renderWarehouse(){
    if(!panel)return;
    if(warehouseTab==='inbox'&&mailbox?.shown(panel))return;
    if(warehouseTab!=='inbox')mailbox?.hide();
    const focusId=warehouseTab==='shop'&&!busy&&!purchaseLayer&&document.activeElement?.closest?.('.home-shop-card')?.dataset.itemId;
    stopCarry();panel.replaceChildren();scheduleNewDay();
    if(warehouseTab==='shop'){
      updateEditor();renderShop();
      if(focusId)Array.from(panel.querySelectorAll('.home-shop-card')).find(card=>card.dataset.itemId===focusId&&!card.disabled)?.focus({preventScroll:true});
      return;
    }
    panel.className='home-warehouse';panel.setAttribute('aria-label','家具仓库');layer.classList.remove('home-shop-layer');
    const top=make('div','home-warehouse-tabs');
    for(const [id,label] of [['warehouse','家具'],['models','样板房'],['materials','材料'],['shop','家居店']]){
      const button=control('home-warehouse-tab',label,()=>chooseDrawer(id));button.setAttribute('aria-selected',String(id===warehouseTab));button.setAttribute('role','tab');top.append(button);
    }
    top.setAttribute('role','tablist');panel.append(top);
    const exit=control('home-close','关闭家具仓库',close);exit.textContent='';exit.setAttribute('aria-label','关闭家具仓库');panel.append(exit);
    const profile=root.BoxAPI?.getProfile?.();panel.append(make('div','home-warehouse-coins','盒币：'+number(profile?.coins)));
    const tools=make('div','home-drawer-tools');
    const arrange=hasModels&&isInside()&&warehouseTab==='warehouse'&&home?.placements?.some(row=>row.room===scene);
    const manage=arrange?control('home-drawer-arrange','调整本屋',()=>{
      if(busy||!canEditFurniture())return;
      folded=true;updateEditor();announce('拖动家具调整位置，点击家具可以转向或收回。');
    }):control('home-drawer-warehouse','家具仓库',()=>chooseDrawer('warehouse'));
    tools.append(manage,control('home-drawer-inbox','礼物箱',()=>chooseDrawer('inbox')));panel.append(tools);
    if(warehouseTab==='inbox'){renderInbox();updateEditor();return;}
    if(hasModels&&['materials','models'].includes(warehouseTab)){renderModelDrawer();return;}
    const items=activeItems(),pages=Math.ceil(items.length/DRAWER_PAGE_SIZE);
    warehousePage=Math.max(0,Math.min(warehousePage,Math.max(0,pages-1)));
    const page=items.slice(warehousePage*DRAWER_PAGE_SIZE,(warehousePage+1)*DRAWER_PAGE_SIZE);
    if(!page.some(row=>itemKey(row)===selectedItem))selectedItem=page[0]?itemKey(page[0]):'';
    const selected=page.find(item=>itemKey(item)===selectedItem),info=make('div','home-item-preview');
    if(selected){
      info.append(make('strong','home-preview-name',selected.name));
      const count=ownership(selected.id);info.append(make('span','home-preview-duration',durationLabel(selected)),make('span','home-preview-count',selected.kind==='furniture'?'可用 '+count.available+' / 拥有 '+count.owned:selected.original?'换回本房间原来的墙面':selected.kind==='theme-instance'?'到期时间：'+new Date(selected.expiresAt).toLocaleString('zh-CN'):'价格：'+number(selected.price)+'盒币'));
    }
    panel.append(info);
    const types=make('div','home-drawer-types');
    if(warehouseTab==='warehouse')inventoryFilters(types);
    else types.append(make('span','home-drawer-kind',warehouseTab==='models'?'样板房':warehouseTab==='materials'?'材料':'家居店'));
    panel.append(types);
    const grid=make('div','home-furniture-grid');grid.setAttribute('role','list');
    for(const item of page){
      const count=ownership(item.id),holder=make('article','home-item-card'),card=control('home-furniture-card','',event=>{
        if(consumeCarryClick(card,event)||!card.isConnected||busy||drop||carry)return;selectedItem=itemKey(item);notice='';
        if(showPlaced(item))locateCopy(item.id);
        else if(canPreview(item))startPreview(item);
        else if(checkoutEnabled&&item.kind==='theme-instance'&&item.status==='expired'&&item.renewPrice>0)openPurchase(item);
        else renderWarehouse();
      });
      card.setAttribute('aria-label',item.name+'，'+(warehouseTab==='shop'?number(item.price)+'盒币':showPlaced(item)?'已摆放'+(count.owned-count.available)+'件':'可用'+count.available+'件'));
      card.setAttribute('aria-pressed',String(itemKey(item)===selectedItem));card.dataset.itemId=item.id;
      if(item.kind==='theme-instance'){if(!item.original)card.dataset.instanceId=String(item.instanceId);card.setAttribute('aria-label',item.name+'，'+durationLabel(item));holder.classList.toggle('expired',item.status==='expired');}
      card.append(sprite(item),make('span','home-card-name',item.name),make('span','home-card-count',warehouseTab==='shop'?number(item.price)+' 盒币':item.kind==='furniture'?String(count.owned):'1'));
      if(checkoutEnabled&&isInside()){
        addWarehouseHint(card,item,count);
        if(canPreview(item))bindCarry(card,item);
        if(hasModels&&item.kind==='furniture')card.querySelector('.home-card-count').textContent=String(showPlaced(item)?count.owned-count.available:count.available);
      }
      const duration=make('div','home-card-duration',durationLabel(item));
      if(item.kind==='theme-instance'&&item.renewPrice>0){
        const renew=control('home-card-renew','+',()=>openPurchase(item));
        renew.title='续期 '+item.name+' · '+item.renewPrice+' 盒币 / '+item.durationDays+' 天';
        renew.setAttribute('aria-label','续期'+item.name);renew.disabled=busy||!ownedByMe();duration.append(renew);
      }
      holder.append(card,duration);const actions=make('div','home-card-actions');renderItemActions(item,actions);holder.append(actions);grid.append(holder);
    }
    if(!items.length){
      const empty=warehouseTab==='models'?'样板房目录尚未开放。':warehouseTab==='materials'?'材料目录尚未开放。':warehouseFilter!=='all'?'这个类别暂时没有物品。':'仓库里还没有家具，去家居店挑一件吧！';
      grid.append(make('p','home-warehouse-empty',empty));
    }
    panel.append(grid);
    const prev=pageControl('home-drawer-prev','上一页',()=>{warehousePage--;selectedItem='';renderWarehouse();}),next=pageControl('home-drawer-next','下一页',()=>{warehousePage++;selectedItem='';renderWarehouse();});prev.disabled=busy||warehousePage===0;next.disabled=busy||warehousePage>=pages-1;
    panel.append(prev,next,make('span','home-drawer-page',pages?(warehousePage+1)+'/'+pages:'0/0'));
    const text=make('div','home-status',notice);text.setAttribute('role','status');panel.append(text);
    if(busy)for(const button of panel.querySelectorAll('button'))button.disabled=true;
    updateEditor();
  }
  let arrivalRead=null;
  async function showWarehouse(tab,fromArrival=false){
    if(!canOpenWarehouse()){close();announce('请回到我的家打开家具系统。');return false;}
    if(busy||shopLoad)return false;removePreview();resetTour();folded=false;dismissNotice();
    root.BoxCompanions?.close();root.BoxAppearance?.close();
    if(tab)warehouseTab=({furniture:'warehouse',model:'models',material:'materials',store:'shop',wallpaperShop:'shop'}[tab]||tab);
    warehousePage=0;selectedItem='';warehouseFilter=tab==='wallpaperShop'?'wallpaper':'all';shopFilter=tab==='wallpaperShop'?'wallpaper':'lights';clearSelection();mountWarehouse();
    panel.append(make('div','home-loading','正在打开家具仓库……'));
    const openingPanel=panel,openingScene=sceneVersion,openingOwner=ownerAccount;
    try{
      // The music sign opens immediately after sceneChanged. Join the
      // very same room read, unless an edit/owner change superseded it.
      const read=fromArrival&&arrivalRead?.version===refreshVersion?arrivalRead:null;
      const ready=read?read.pending:refresh();
      const job=warehouseTab==='shop'?shopCover(ready):null;
      if(job){
        shopLoad=job;
        const loaded=await job.promise;
        if(job!==shopLoad)return false;
        shopLoad=null;
        if(!loaded)return false;
      }
      await ready;
      if(openingPanel!==panel||openingScene!==sceneVersion||openingOwner!==ownerAccount||!canOpenWarehouse()||!panel)return false;
      if(read&&read.version!==refreshVersion)return false;
      if(read&&panel.querySelector('.home-loading'))renderWarehouse();

      if(warehouseTab==='shop'){
        if(checkoutEnabled&&shopFilter!=='wallpaper'){shopFilter='wallpaper';renderWarehouse();}
        root.BoxCrystals?.refresh?.().catch(()=>{});
      }
      return true;
    }
    catch(error){if(panel&&panel===openingPanel&&openingScene===sceneVersion&&openingOwner===ownerAccount&&canOpenWarehouse()){renderWarehouse();status(error.message,'error');}return false;}
  }
  function giftCounter(){
    const available=shopGift?(giftItem?.currency==='crystals'?1:99):Math.min(99,ownership(giftItem?.id).available);
    giftQuantity=Math.max(1,Math.min(giftQuantity,Math.max(1,available)));
    const display=giftPanel?.querySelector('.home-gift-count');if(display)display.textContent=giftQuantity+' 个';
    const minus=giftPanel?.querySelector('.home-gift-minus'),plus=giftPanel?.querySelector('.home-gift-plus');
    if(minus)minus.disabled=busy||giftQuantity<=1;if(plus)plus.disabled=busy||giftQuantity>=available;
    const cost=giftPanel?.querySelector('.home-gift-permanent');
    if(shopGift&&cost&&giftItem)cost.textContent='合计：'+priceLabel({...giftItem,price:giftItem.price*giftQuantity});
  }
  function giftStatus(text,error){giftNotice=String(text||'');const el=giftPanel?.querySelector('.home-gift-status');if(el){el.textContent=giftNotice;el.setAttribute('role',error?'alert':'status');}}
  function filteredFriends(){const query=giftAccount.trim().toLocaleLowerCase();return giftFriends.filter(user=>!query||user.name.toLocaleLowerCase().includes(query)||user.account.includes(query));}
  function selectRecipient(user){
    if(busy||!giftFriends.some(row=>row.account===user.account))return;
    recipient={account:user.account,name:user.name};renderRecipient();giftStatus('已选择 '+recipient.name+'（'+recipient.account+'）');
  }
  function renderRecipient(){
    const list=giftPanel?.querySelector('.home-gift-recipients');if(!list)return;list.replaceChildren();
    const friends=filteredFriends(),pages=Math.ceil(friends.length/FRIEND_PAGE_SIZE);giftFriendPage=Math.max(0,Math.min(giftFriendPage,Math.max(0,pages-1)));
    if(giftFriendsLoading)list.append(make('p','home-recipient-help','正在读取好友名单……'));
    else if(giftFriendsError)list.append(make('p','home-recipient-help',giftFriendsError));
    else if(!friends.length)list.append(make('p','home-recipient-help',giftFriends.length?'没有找到这个昵称或盒号的好友。':'还没有好友。先在唛唛里添加并接受好友申请，再来送礼吧。'));
    else for(const user of friends.slice(giftFriendPage*FRIEND_PAGE_SIZE,(giftFriendPage+1)*FRIEND_PAGE_SIZE)){
      const wrap=make('div','home-gift-recipient-wrap'),card=control('home-gift-recipient','',()=>selectRecipient(user));
      card.dataset.account=user.account;card.setAttribute('aria-label','选择好友 '+user.name+'（'+user.account+'）');card.setAttribute('aria-pressed',String(recipient?.account===user.account));card.disabled=busy;
      const image=make('img','home-recipient-avatar');image.src='/legacy/UI/maimai/face.png';image.alt='';
      card.append(image,make('strong','',user.name),make('span','',user.account));
      const checkbox=make('input','home-recipient-select');checkbox.type='checkbox';checkbox.checked=recipient?.account===user.account;checkbox.disabled=busy;checkbox.setAttribute('aria-label','选择好友 '+user.name+'（'+user.account+'）');checkbox.addEventListener('change',()=>selectRecipient(user));
      wrap.append(card,checkbox);list.append(wrap);
    }
    const prev=giftPanel.querySelector('.home-gift-prev'),next=giftPanel.querySelector('.home-gift-next'),page=giftPanel.querySelector('.home-gift-friends-page');
    if(prev)prev.disabled=busy||giftFriendsLoading||giftFriendPage===0;if(next)next.disabled=busy||giftFriendsLoading||giftFriendPage>=pages-1;if(page)page.textContent=pages?(giftFriendPage+1)+'/'+pages:'0/0';
    const confirm=giftPanel.querySelector('.home-gift-confirm');if(confirm)confirm.disabled=busy||giftFriendsLoading||!!giftFriendsError||!recipient||!giftFriends.some(row=>row.account===recipient.account);
  }
  async function loadGiftFriends(){
    if(!giftPanel)return;
    const currentPanel=giftPanel,version=++recipientVersion,account=String(root.BoxAPI.getProfile()?.account||''),owner=ownerAccount,roomVersion=sceneVersion;
    giftFriendsLoading=true;giftFriendsError='';renderRecipient();
    try{
      const data=await root.BoxAPI.request('/api/friends',{adoptProfile:false});
      if(version!==recipientVersion||giftPanel!==currentPanel||account!==String(root.BoxAPI.getProfile()?.account||'')||owner!==ownerAccount||roomVersion!==sceneVersion)return;
      if(!Array.isArray(data.friends))throw Error('好友名单没有完整载入，请重试。');
      const seen=new Set();giftFriends=data.friends.filter(user=>/^\d{1,20}$/.test(String(user?.account||''))&&String(user.account)!==account&&!seen.has(String(user.account))&&seen.add(String(user.account))).map(user=>({account:String(user.account),name:String(user.name||user.account)}));
      giftFriendsLoaded=true;giftFriendsLoading=false;
      if(recipient&&!giftFriends.some(user=>user.account===recipient.account)){recipient=null;giftStatus('好友关系已经变化，请重新选择收件人。',true);}
      renderRecipient();
    }catch(error){
      if(version!==recipientVersion||giftPanel!==currentPanel||account!==String(root.BoxAPI.getProfile()?.account||'')||owner!==ownerAccount||roomVersion!==sceneVersion)return;
      giftFriendsLoading=false;giftFriendsLoaded=false;giftFriendsError=error.message||'好友名单读取失败。';recipient=null;renderRecipient();giftStatus(giftFriendsError,true);
    }
  }
  function findRecipient(){
    if(busy||!giftPanel)return;giftAccount=giftPanel.querySelector('.home-gift-account').value.trim();giftFriendPage=0;recipient=null;renderRecipient();
    if(!giftFriendsLoaded&&!giftFriendsLoading)loadGiftFriends();else giftStatus(giftAccount?'请在结果中选择一个好友。':'请选择一个好友。');
  }
  function openGift(item,shopQuantity=0){
    if(item?.vip)return;
    if(busy||!item||!ownedByMe())return;
    if(shopQuantity?(!checkoutEnabled||purchaseReason(item)):ownership(item.id).available<1)return;
    dismissNotice();
    closeGift();giftItem=item;giftQuantity=shopQuantity||1;shopGift=!!shopQuantity;
    giftMessage='';giftAccount='';giftNotice='';giftSuccess=false;giftFriends=[];giftFriendsLoaded=false;giftFriendsError='';giftFriendPage=0;
    giftLayer=make('section','home-gift-layer');giftLayer.id='homeGiftLayer';giftLayer.addEventListener('click',stopEvent);giftLayer.addEventListener('pointerdown',stopEvent);
    giftPanel=make('form','home-gift-panel');giftPanel.setAttribute('role','dialog');giftPanel.setAttribute('aria-label','送礼物');giftPanel.tabIndex=-1;
    giftPanel.addEventListener('submit',event=>{event.preventDefault();sendGift();});
    giftPanel.append(make('h2','home-gift-title','送礼物'));
    const exit=control('home-gift-close','关闭送礼物',closeGift);exit.textContent='';exit.setAttribute('aria-label','关闭送礼物');giftPanel.append(exit);
    const preview=make('div','home-gift-preview');preview.append(sprite(item,'','gift'));giftPanel.append(preview,make('strong','home-gift-name',item.name),make('div','home-gift-permanent','永不过期'));
    const minus=control('home-gift-minus','减少数量',()=>{giftQuantity--;giftCounter();});minus.textContent='';minus.setAttribute('aria-label','减少数量');
    const plus=control('home-gift-plus','增加数量',()=>{giftQuantity++;giftCounter();});plus.textContent='';plus.setAttribute('aria-label','增加数量');
    giftPanel.append(minus,make('output','home-gift-count'),plus);
    const label=make('label','home-gift-friend-label','请选择一个好友：');label.htmlFor='homeGiftAccount';
    const account=make('input','home-gift-account');account.id='homeGiftAccount';account.maxLength=24;account.autocomplete='off';account.placeholder='昵称或盒号';account.setAttribute('aria-label','筛选好友昵称或盒号');
    account.addEventListener('input',()=>{giftAccount=account.value;recipient=null;giftFriendPage=0;renderRecipient();giftStatus('');});
    account.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();findRecipient();}});
    const find=control('home-gift-find','查找',findRecipient);find.setAttribute('aria-label','查找好友');
    const prev=pageControl('home-gift-prev','上一页好友',()=>{if(busy)return;giftFriendPage--;renderRecipient();}),next=pageControl('home-gift-next','下一页好友',()=>{if(busy)return;giftFriendPage++;renderRecipient();});
    giftPanel.append(label,account,find,make('div','home-gift-recipients'),prev,next,make('span','home-gift-friends-page'));
    const msgLabel=make('label','home-gift-message-label','礼物寄语：');msgLabel.htmlFor='homeGiftMessage';
    const message=make('textarea','home-gift-message');message.id='homeGiftMessage';message.maxLength=120;message.placeholder='写一句想对好友说的话吧（最多120字）';message.addEventListener('input',()=>giftMessage=message.value);
    giftPanel.append(msgLabel,message);
    if(shopGift)giftPanel.classList.add('home-shop-gift');
    const confirm=make('button','home-gift-confirm',shopGift?'购买并赠送':'确定');confirm.type='submit';
    giftPanel.append(confirm,control('home-gift-cancel','取消',closeGift));const result=make('div','home-gift-status');result.setAttribute('role','status');giftPanel.append(result);
    giftLayer.append(giftPanel);$('#mapContainer')?.append(giftLayer);layer?.setAttribute('aria-hidden','true');renderRecipient();giftCounter();account.focus({preventScroll:true});loadGiftFriends();
  }
  async function sendGift(){
    if(busy||!giftItem||!giftPanel)return;
    if(!giftFriendsLoaded||giftFriendsLoading||giftFriendsError||!recipient||!giftFriends.some(user=>user.account===recipient.account)){giftStatus('先查找并选择一个好友，再送出礼物。',true);giftPanel.querySelector('.home-gift-account')?.focus();return;}
    if(!ownedByMe())return;
    const delivery={recipient:recipient.account,message:giftMessage.trim()};
    let order;
    if(shopGift){
      try{order=orderFor(giftItem,giftQuantity,delivery);}
      catch(error){giftStatus(error.message,true);return;}
    }
    const payload=order?.body||{...delivery,itemId:giftItem.id,quantity:giftQuantity};
    const actionOwner=ownerAccount,actionScene=sceneVersion,sentTo=recipient.name||payload.recipient;
    const wallet=payload.currency==='crystals'?root.BoxCrystals:null,scope=wallet?.capture?.();
    wallet?.setOperationPending?.(payload.requestId,scope,true);
    refreshVersion++;
    setBusy(true);giftStatus('正在送出礼物……');
    try{
      const data=await root.BoxAPI.request('/api/home/gift',{method:'POST',body:payload});
      if(order)confirmReceipt(payload,data);
      if(data.boxCrystals)wallet?.accept?.(data,scope);
      refreshVersion++;
      if(actionOwner!==ownerAccount||actionScene!==sceneVersion){
        if(isInside()||panel)await refresh();
        if(order)orderTickets.delete(order.key);
        announce('礼物已送给 '+sentTo+'。');return;
      }
      if(data.home&&!olderProfile(data.profile)){home=data.home;setWorkshopClock(data);}else await refresh();emitTheme();
      if(order)orderTickets.delete(order.key);
      if(checkoutEnabled&&giftPanel&&layer){
        layer.querySelector('.home-gift-sent')?.remove();
        const present=make('span','home-gift-sent');present.setAttribute('aria-hidden','true');
        layer.append(present);setTimeout(()=>present.remove(),1450);
      }
      giftSuccess=true;closeGift();renderWarehouse();status('礼物已送给 '+sentTo+'，对方可以在礼物箱里查看。');announce('礼物已送给 '+sentTo+'。');
    }catch(error){giftStatus(error.message,true);}
    finally{wallet?.setOperationPending?.(payload.requestId,scope,false);setBusy(false);if(panel)renderWarehouse();if(giftPanel)giftCounter();}
  }
  // Only own-home tools request the mail module. Opening furniture never waits for it.
  let mailbox=null,openingMail=null;
  function letters(){
    if(mailbox)return mailbox;
    if(root.BoxHomeInbox)return mailbox=root.BoxHomeInbox.create({
      make,control,sprite,itemById,ownership,close,refresh,stock:()=>catalog,
      room:()=>canOpenWarehouse()&&{scene,version:sceneVersion},
      drawer:()=>warehouseTab==='inbox'&&ownedByMe()&&panel,
      ready:()=>!busy&&ownedByMe(),
      accept(data){
        if(olderProfile(data.profile)){queueInventoryRefresh();return;}
        refreshVersion++;home=data.home;setWorkshopClock(data);
        applyingHomeProfile=true;
        try{root.BoxAPI.adopt(data.profile);}finally{applyingHomeProfile=false;}
        renderFurniture();emitTheme();root.BoxCitizenHud?.render?.();
      }
    });
    if(!openingMail&&root.BoxSceneLoading?.prepareHomeInbox)
      openingMail=root.BoxSceneLoading.prepareHomeInbox().then(()=>{
        if(!canOpenWarehouse())return;
        letters()?.sync();
        if(panel&&warehouseTab==='inbox')renderWarehouse();
      }).catch(()=>status('礼物箱暂未载入，请再点一次礼物箱。','error')).finally(()=>openingMail=null);
  }
  function renderInbox(){
    const box=letters();
    if(box&&ownedByMe())box.show(panel);
    else panel.append(make('div','home-status',box?'正在核对自己的仓库…':'请稍候，若没有打开请再点礼物箱。'));
  }
  function stagePoint(event){const container=$('#mapContainer'),rect=container.getBoundingClientRect();return {x:(event.clientX-rect.left)*1024/rect.width,y:(event.clientY-rect.top)*630/rect.height};}
  function boundedPosition(x,y,item){
    const minY=number(item?.wallMinY)||number(wallY[item?.id])||Math.max(260,number(item?.height));
    return {x:Math.round(Math.max(80,Math.min(930,x))),y:Math.round(Math.max(minY,Math.min(540,y)))};
  }
  // In walking mode the whole stack belongs under players, including
  // visiting friends. Only the open drawer turns objects into drag targets.
  function setFurnitureMode(editing){
    const layer=$('#homeFurniture');
    if(!layer)return;
    const walk=hasModels&&!editing;
    layer.classList.toggle('home-walking',walk);
    layer.inert=walk||!!purchaseLayer?.querySelector('.home-sell-panel');
  }
  function canEditFurniture(){
    return ownedByMe()&&(!hasModels||(!!panel&&warehouseTab!=='shop'&&!roomPreview&&!drop&&!giftLayer&&!purchaseLayer));
  }
  function paintPlacement(button,row){
    const item=itemById(row.itemId);if(!item)return;
    button.style.left=row.x+'px';button.style.top=row.y+'px';button.style.width=item.width+'px';button.style.height=item.height+'px';
    // The little cup sits on its dining table even though its foot point
    // is higher. Keep it behind the front row of chairs.
    const y=row.y+(row.itemId==='14127'?65:0);
    button.style.zIndex=String(Math.round(100+79*Math.max(0,Math.min(1,(y-155)/485))));
    const image=button.querySelector('.home-furniture-image');if(image)image.style.transform=!item.award&&row.rotation===180?'scaleX(-1)':'';
  }
  function finishMove(){
    if(!drag)return;
    const {button,pointerId}=drag;drag=null;
    $('#homeFurniture')?.classList.remove('home-moving');
    if(button.hasPointerCapture?.(pointerId))button.releasePointerCapture(pointerId);
  }
  function cancelMove(){
    if(!drag)return;
    const {button,prior}=drag;
    finishMove();draft=prior;
    paintPlacement(button,draft);renderFurnitureControls();
  }
  function selectPlacement(row,button){
    if(!canEditFurniture()||busy)return;
    if(hasModels){dismissNotice();if(!folded){folded=true;updateEditor();}}
    selectedPlacement=String(row.id);draft={...row};
    $('#homeFurniture')?.querySelectorAll('.home-furniture').forEach(el=>el.classList.toggle('selected',el.dataset.placementId===selectedPlacement));
    button?.focus({preventScroll:true});renderFurnitureControls();
  }
  function renderFurniture(){
    let container=$('#homeFurniture');
    if(!isInside()||!home){container?.remove();return;}
    if(!container){container=make('section','home-furniture-layer');container.id='homeFurniture';container.setAttribute('aria-label','房间家具');$('#mapContainer')?.append(container);}
    finishMove();
    container.replaceChildren();
    const editable=ownedByMe();
    setFurnitureMode(!!panel&&isInside()&&ownedByMe()&&warehouseTab!=='shop');
    for(const row of home.placements.filter(row=>String(row.room||'mushroom1')===scene)){
      const item=itemById(row.itemId);if(!item)continue;
      const button=control('home-furniture','',()=>{if(ownedByMe()&&!busy)selectPlacement(row,button);});button.dataset.placementId=String(row.id);button.setAttribute('aria-label',editable?item.name+'，点击调整位置':item.name);
      if(!editable){button.disabled=true;button.classList.add('home-view-only');}
      button.append(sprite(item,'','placement',row.frame));
      if(item.id==='14316')button.title=item.name+' · '+(row.frame===1?'睡着了':'醒着');
      if(String(row.id)===selectedPlacement)button.classList.add('selected');
      button.addEventListener('pointerdown',event=>{
        event.stopPropagation();if(!canEditFurniture()||busy||drag||carry||event.button!==0||event.isPrimary===false)return;
        try{button.setPointerCapture(event.pointerId);}catch{return;}
        event.preventDefault();selectPlacement(row,button);
        drag={pointerId:event.pointerId,start:stagePoint(event),prior:{...draft},moved:false,button};
      });
      button.addEventListener('pointermove',event=>{
        if(!drag||drag.button!==button||event.pointerId!==drag.pointerId)return;
        const point=stagePoint(event),dx=point.x-drag.start.x,dy=point.y-drag.start.y;
        if(Math.abs(dx)+Math.abs(dy)<4&&!drag.moved)return;
        if(!drag.moved){
          drag.moved=true;container.classList.add('home-moving');
          $('#homeFurnitureControls')?.remove();
        }
        Object.assign(draft,boundedPosition(drag.prior.x+dx,drag.prior.y+dy,item));paintPlacement(button,draft);
      });
      button.addEventListener('pointerup',event=>{
        if(!drag||drag.button!==button||event.pointerId!==drag.pointerId)return;
        const moved=drag.moved;finishMove();
        if(moved)savePlacement();
      });
      for(const name of ['pointercancel','lostpointercapture'])button.addEventListener(name,event=>{
        if(drag?.button===button&&event.pointerId===drag.pointerId)cancelMove();
      });
      paintPlacement(button,String(row.id)===selectedPlacement&&draft?draft:row);container.append(button);
    }
    renderFurnitureControls();
  }
  function renderFurnitureControls(){
    $('#homeFurnitureControls')?.remove();if(!selectedPlacement||!draft||drag?.moved||!isInside()||!ownedByMe())return;
    const item=itemById(draft.itemId);if(!item)return;
    const controls=make('div','home-furniture-controls');controls.id='homeFurnitureControls';controls.addEventListener('click',stopEvent);controls.addEventListener('pointerdown',stopEvent);
    controls.style.left=Math.max(12,Math.min(748,draft.x-130))+'px';
    controls.style.top=(draft.y-item.height<138?draft.y+5:draft.y-item.height-73)+'px';
    const copies=hasModels?currentCopies(item.id):[];
    controls.append(make('strong','home-furniture-selected-name',item.name));
    if(copies.length>1){
      const next=control('home-next-copy','下一件 '+(copies.findIndex(p=>p.id===draft.id)+1)+'/'+copies.length,
        ()=>locateCopy(item.id,selectedPlacement));
      next.setAttribute('aria-label','定位下一件'+item.name);
      controls.append(next);
    }
    const buttons=make('div','home-furniture-control-buttons');
    const save=control('home-small-action home-piece-save','保存位置',savePlacement);
    const rotate=control('home-small-action home-piece-turn','转向',()=>{if(!busy){draft.rotation=draft.rotation===180?0:180;savePlacement();}});
    const store=control('home-small-action home-piece-store','收回',()=>homeAction({action:'store',placementId:selectedPlacement},'家具已经收回仓库。'));
    const done=control('home-small-action home-piece-done','完成',clearSelection);
    if(hasModels){
      controls.classList.add('home-piece-tools');
      if(canList(item)){
        const id=selectedPlacement;
        const sell=control('home-small-action home-piece-sell','出售',()=>openFurnitureSale(item,id));
        sell.setAttribute('aria-label','出售');sell.title='在跳蚤市场出售';buttons.append(sell);
      }
      controls.setAttribute('role','group');controls.setAttribute('aria-label',item.name+'，拖动松开自动保存，方向键微调后点保存位置');
      controls.style.left=Math.max(91,Math.min(933,draft.x))+'px';
      const top=Math.max(7,draft.y-item.height-58);
      controls.style.top=top+'px';
      controls.style.height=(Math.min(593,draft.y+56)-top)+'px';
      save.setAttribute('aria-label','保存位置');save.title='保存位置';save.textContent='保存';
      store.title='收回仓库';rotate.title='左右转向';
    }
    if(item.id==='14316'){
      const frame=draft.frame===1?0:1,placementId=selectedPlacement,room=scene;
      const swap=control('home-small-action home-piece-panda',frame?'睡一觉':'叫醒它',()=>{
        if(!busy&&placementId===selectedPlacement&&scene===room&&ownedByMe())
          return homeAction({action:'frame',placementId,room,frame},frame?'小熊猫睡着了。':'小熊猫醒啦！');
      });
      swap.title='给熊猫沙发换个表情';buttons.append(swap);
    }
    // Keep the number on the front of the cup readable, even on saved rotations.
    if(item.award)buttons.append(save,store,done);
    else buttons.append(save,rotate,store,done);
    controls.append(buttons,make('span','home-furniture-edit-help','拖动家具调整位置，松开自动保存。'));$('#homeFurniture')?.append(controls);
    if(busy)for(const button of controls.querySelectorAll('button'))button.disabled=true;
  }
  async function savePlacement(){
    if(!draft||busy)return;
    const body={action:'move',placementId:selectedPlacement,x:draft.x,y:draft.y,rotation:draft.rotation||0,room:scene};
    if(await homeAction(body,'家具位置已保存。',hasModels)&&!hasModels)announce('家具位置已保存。');
  }
  // A wall decoration hangs above the skirting board. Furniture rests on the
  // floor by default; existing positions and explicit moves stay untouched.
  const HANGING=new Set(['14375','14374','14343','14341','14347','14387','14386','14385','14384','14383','14378','14377','14363','14362','14361','14398','14379']);
  // Suggestions only, not a snapping rule. Moving a piece by hand still lets
  // the player put a cup on a table or combine pieces from a model room.
  function suggestedPlaces(item){
    const here=home.placements.filter(row=>String(row.room||'mushroom1')===scene);
    const count=here.length;
    if(!checkoutEnabled)return [{x:Math.min(890,360+(count%4)*120),y:Math.min(530,400+Math.floor(count/4)*35)}];

    // Positions are bottom centre, not top left. The room allows 32 pieces.
    const occupied=[];
    for(const row of here){
      const piece=itemById(row.itemId);
      if(piece)occupied.push({left:row.x-piece.width/2,right:row.x+piece.width/2,top:row.y-piece.height,bottom:row.y});
    }
    const ceiling=number(item.wallMinY),wall=HANGING.has(item.id);
    const anchors=ceiling?[338,672,177,830,505]:[350,685,185,820];
    const offset=Math.floor(count/anchors.length);
    const firstY=ceiling?ceiling+10:wall?Math.min(385,300+offset*24):Math.min(534,462+offset*42);
    const half=item.width/2,left=Math.max(80,Math.ceil(half+10)),right=Math.min(930,Math.floor(1014-half));
    const xs=anchors.map((_,i)=>anchors[(i+count)%anchors.length]);
    xs.push(510,left,right);
    const ys=ceiling?[firstY,firstY+70]:wall?[firstY,190,270,365]:[firstY,465,535,416];
    // Include narrow gaps next to furniture, even off the usual grid.
    for(const box of occupied)xs.push(Math.floor(box.left-half-7),Math.ceil(box.right+half+7));
    const choices=[],columns=new Set(xs);
    for(const y of new Set(ys))for(const x of columns){
      if(x<left||x>right)continue;
      let area=0;
      for(const box of occupied){
        const dx=Math.min(box.right+6,x+half)-Math.max(box.left-6,x-half);
        const dy=Math.min(box.bottom+6,y)-Math.max(box.top-6,y-item.height);
        if(dx>0&&dy>0)area+=dx*dy;
      }
      choices.push({x,y,area});
    }
    // On a crowded floor offer the least covered options, never move a
    // neighbour. Prefer distinct suggestions over a few pixels of jitter.
    choices.sort((a,b)=>a.area-b.area);
    const options=[];
    for(const p of choices){
      if(options.length>=12||(options.length>=2&&p.area>0))break;
      if(!options.some(o=>Math.abs(o.x-p.x)<60&&Math.abs(o.y-p.y)<50))options.push({x:p.x,y:p.y});
    }
    return options;
  }
  async function placeItem(item,point){
    if(busy||!isInside()||!ownedByMe()||ownership(item.id).available<1)return false;
    const placementScene=sceneVersion,placingLayer=layer;
    const position=point||suggestedPlaces(item)[0];
    const fromDrawer=!!point&&hasModels&&!folded;
    const saved=await homeAction({action:'place',itemId:item.id,...position,rotation:0,room:scene},item.award?'奖杯摆好了，可以移动或收回。':'家具摆好了，点击家具可以移动、转向或收回。',fromDrawer);
    if(!saved||placementScene!==sceneVersion||placingLayer!==layer||!ownedByMe())return false;
    if(fromDrawer){clearSelection();return true;}
    if(!point){
      if(hasModels&&panel){folded=true;updateEditor();}
      else{layer?.remove();layer=null;panel=null;updateEditor();}
    }
    const inRoom=row=>String(row.itemId)===item.id&&String(row.room||'mushroom1')===scene;
    const added=home.placements.find(row=>row.id===selectedPlacement&&inRoom(row))||home.placements.filter(inRoom).at(-1);
    if(added){selectedPlacement=String(added.id);draft={...added};renderFurniture();}
    announce('家具摆好了，拖动它可以调整位置。');
    return !!added;
  }
  let albumPage=0,albumKind='all',albumVersion=0,setFilter='全部',fromSetGrid=false;
  async function showAlbum(){
    if(!isInside()||!canOpenWarehouse())return;
    dismissNotice();
    const version=sceneVersion,token=++albumVersion;
    try{
      await refresh();
      if(token!==albumVersion||sceneVersion!==version||!ownedByMe()||layer)return;
      albumKind='all';albumPage=0;setFilter='全部';drawAlbum();
    }catch(error){if(token===albumVersion&&sceneVersion===version)announce(error.message,true);}
  }
  // The archive lists the play sets under 休闲. Keep their original ids,
  // materials and use limits; 娱乐室 is the label shown in the room map.
  function drawSetGrid(view,book){
    const current=()=>view===$('#homeAlbum')&&albumKind==='sets'&&isInside()&&ownedByMe()&&!busy;
    if(!modelCatalog){
      ensureModels();
      const message=make('div','home-set-empty',modelError||'正在载入样板房……');
      if(modelError)message.append(control('home-album-step','重试',()=>{
        if(current()){modelError='';drawAlbum();}
      }));
      book.append(message);return;
    }
    const category=name=>name==='休闲'?'娱乐室':name;
    const filters=make('div','home-set-filters');
    for(const id of ['全部','实景',...modelCatalog.categories]){
      const tab=control('home-album-tab',id==='全部'?'全部房间':category(id),()=>{
        if(current()){setFilter=id;albumPage=0;drawAlbum();}
      });
      tab.setAttribute('aria-pressed',String(setFilter===id));filters.append(tab);
    }
    const list=modelCatalog.rooms.filter(room=>setFilter==='全部'||(setFilter==='实景'?room.video:room.category===setFilter));
    const explored=new Set(home.workshop?.explored||[]),pages=Math.max(1,Math.ceil(list.length/6));
    albumPage=Math.min(albumPage,pages-1);
    book.querySelector('.home-album-count').textContent='共 '+list.length+' 间样板房';
    const grid=make('div','home-set-grid');
    for(const room of list.slice(albumPage*6,albumPage*6+6)){
      const card=pageControl('home-set-card','参观'+room.name,()=>{
        if(!current())return;
        view.remove();resetTour();clearSelection();folded=false;
        warehouseTab='models';warehouseFilter='all';
        warehousePage=Math.floor(modelCatalog.rooms.indexOf(room)/4);
        mountWarehouse();
        fromSetGrid=true;
        const first=room.video?0:room.pieces.findIndex(piece=>!collected(piece));
        openRoomPreview(room,Math.max(0,first));
      });
      card.dataset.modelId=room.id;
      const frame=make('span','home-model-window');frame.setAttribute('aria-hidden','true');
      frame.append(roomStage(room,false));
      const found=room.pieces.filter(piece=>explored.has(piece.id)).length;
      const info=room.video?roomMark(room):'已探索 '+found+'/'+room.pieces.length;
      const caption=make('span','home-set-label');
      caption.append(make('strong','',room.name),make('span','',info));
      card.append(frame,caption);grid.append(card);
    }
    book.append(filters,grid);
    appendAlbumPages(book,pages);
  }
  function appendAlbumPages(book,pages){
    const pager=make('div','home-album-pages');
    const step=(delta,caption)=>control('home-album-step',caption,()=>{
      if(busy||!ownedByMe()||!$('#homeAlbum')?.contains(book))return;
      albumPage+=delta;drawAlbum();
    });
    const prev=step(-1,'上一页'),next=step(1,'下一页');
    prev.disabled=!albumPage;next.disabled=albumPage>=pages-1;
    pager.append(prev,make('span','',albumPage+1+' / '+pages),next);book.append(pager);
  }
  function drawAlbum(){
    $('#homeAlbum')?.remove();
    if(!isInside()||!ownedByMe())return;
    const view=make('section','home-album');view.id='homeAlbum';view.setAttribute('role','dialog');
    view.setAttribute('aria-label','小家图鉴');view.tabIndex=-1;
    for(const type of ['pointerdown','click'])view.addEventListener(type,stopEvent);
    const book=make('div','home-album-book'),items=[...themes,...[...catalog,...patterns,...prizes.filter(item=>ownership(item.id).owned>0)].map(item=>({...item,kind:'furniture'}))];
    const inStock=item=>item.kind==='theme'?(home.themeInventory||[]).some(row=>row.themeId===item.id&&row.status==='owned'):ownership(item.id).owned>0;
    const available=items.filter(inStock).length;
    const list=items.filter(item=>albumKind==='all'||(albumKind==='mine')===inStock(item));
    book.append(make('h2','home-album-title','小家图鉴'),make('p','home-album-count','当前拥有 '+available+' / '+items.length+' 种'),
      pageControl('home-close','关闭图鉴',()=>{view.remove();$('#homeRoomTools')?.querySelector('.home-tool-album')?.focus({preventScroll:true});}));
    const tabs=make('div','home-album-tabs');
    const groups=[['all','全部'],['mine','已拥有'],['unowned','未拥有']];
    if(hasModels)groups.push(['sets','样板房']);
    for(const [key,label] of groups){
      const tab=control('home-album-tab',label,()=>{
        if(view!==$('#homeAlbum')||!ownedByMe()||busy)return;
        albumKind=key;albumPage=0;drawAlbum();
      });
      tab.setAttribute('aria-pressed',String(albumKind===key));tabs.append(tab);
    }
    book.append(tabs);view.append(book);
    if(albumKind==='sets'){
      book.querySelector('.home-album-count').textContent='参观整套布置';
      drawSetGrid(view,book);$('#mapContainer')?.append(view);view.focus({preventScroll:true});return;
    }
    const grid=make('div','home-album-items'),pages=Math.max(1,Math.ceil(list.length/12));
    albumPage=Math.min(pages-1,Math.max(0,albumPage));
    for(const item of list.slice(albumPage*12,albumPage*12+12)){
      const have=inStock(item);
      const card=control('home-album-card','',async()=>{
        if(busy||view!==$('#homeAlbum')||!ownedByMe())return;
        view.remove();
        if(item.modelId&&!have){root.BoxCraft?.open({pieceId:item.id});return;}
        const shown=await showWarehouse(have?'warehouse':'shop');
        if(!shown||!panel||!ownedByMe())return;
        if(have)selectOwned(item);
        else selectShopPage(item);
        highlightItem(item);
      });
      card.dataset.itemId=item.id;card.dataset.owned=String(have);
      card.setAttribute('aria-label',item.name+'，'+(have?'已拥有，查看仓库':item.modelId?'未拥有，查看配方':'未拥有，去家居店'));
      card.append(sprite(item,'','album'),make('strong','',item.name),make('span','home-album-sub',have?'✓ 已拥有':item.modelId?'查看配方':priceLabel(item)));
      grid.append(card);
    }
    if(!list.length)grid.append(make('p','home-album-empty',albumKind==='mine'?'还没有收藏，去家居店逛逛吧。':'本页的家具都已集齐！'));
    book.append(grid);appendAlbumPages(book,pages);
    $('#mapContainer')?.append(view);view.focus({preventScroll:true});
  }
  let refreshRoomTimer=0;
  function clearRoom(){
    clearTimeout(refreshRoomTimer);refreshRoomTimer=0;
    $('#homeRoomTools')?.remove();
    $('#homeAlbum')?.remove();
    $('#homeFurniture')?.remove();
    document.body.classList.remove('home-room','home-open-passage');
  }
  function onRoomUpdate(packet){
    // The server sends an invalidation, not another person's profile. Re-read
    // through the authenticated owner gate, and coalesce quick drag updates.
    if(!isInside()||!ownerAccount||ownerAccount!==packet?.owner||scene!==packet.scene||refreshRoomTimer)return;
    const generation=sceneVersion,target=ownerAccount;
    refreshRoomTimer=setTimeout(async()=>{
      refreshRoomTimer=0;if(generation!==sceneVersion||target!==ownerAccount)return;
      try{await refresh();}catch(error){
        if(generation!==sceneVersion||target!==ownerAccount)return;
        if(error.code==='HOME_LOCKED'||error.code==='VISIT_FORBIDDEN'){home=null;renderFurniture();emitTheme();}
        announce(error.message,true);
      }
    },120);
  }
  function selectOwned(item){
    const matches=row=>row.id===item.id&&(row.kind!=='theme-instance'||row.status==='owned')&&
      (!item.instanceId||item.instanceId===row.instanceId);
    let candidates=activeItems();
    if(!candidates.some(matches)){warehouseFilter='placed';candidates=activeItems();}
    const index=candidates.findIndex(matches);
    if(index>=0){warehousePage=Math.floor(index/DRAWER_PAGE_SIZE);selectedItem=itemKey(candidates[index]);}
  }
  function highlightItem(item){
    renderWarehouse();
    const selected=item.instanceId?Array.from(panel.querySelectorAll('[data-instance-id]')).find(el=>el.dataset.instanceId===item.instanceId):
      panel.querySelector('[data-item-id="'+item.id+'"]');
    selected?.classList.add('home-highlight');
    selected?.focus({preventScroll:true});
  }
  function sportsVisit(){
    return visitRoom('warehouse',{itemId:'local-ice',champion:true});
  }
  function pandaVisit(){
    if(root.BoxAPI?.getProfile?.()?.inventory?.furniture?.some(row=>row?.[0]==='14316'))
      return visitRoom('warehouse',{itemId:'14316'});
    return false;
  }
  function princeVisit(){
    if(root.BoxAPI?.getProfile?.()?.inventory?.furniture?.some(row=>row?.[0]==='30030001'))
      return visitRoom('warehouse',{itemId:'30030001'});
    return false;
  }
  function galaVisit(){
    const stock=root.BoxAPI?.getProfile?.()?.inventory?.furniture;
    if(stock?.some(row=>row?.[0]==='30020001'))return visitRoom('warehouse',{itemId:'30020001'});
  }
  function workshopVisit(target){
    return visitRoom(target.itemId?'warehouse':'model',target);
  }
  // E3 02:50: the music stage in the grass leads into the owner's
  // interior. Wait for the scene and its catalogue; closing or a later
  // excursion wins. The same arrival guard serves the crafting links.
  function musicVisit(wallpaper=false){
    return visitRoom(wallpaper?'wallpaperShop':'model');
  }
  function visitRoom(tab,target=null){
    const actor=root.BoxAPI?.getProfile?.();
    if(!actor?.account||busy)return false;
    const {account,server}=actor;
    const destination=target&&isInside()&&canOpenWarehouse()?scene:'mushroom1';
    const stillHere=()=>{
      const latest=root.BoxAPI?.getProfile?.();
      return latest?.account===account&&latest.server===server&&scene===destination&&canOpenWarehouse();
    };
    const alreadyHome=stillHere();
    const onReady=async()=>{
      if(!stillHere()||busy||layer)return;
      const generation=sceneVersion,opened=showWarehouse(tab,!target||!alreadyHome),drawer=panel;
      if(!await opened||generation!==sceneVersion||!stillHere()||!drawer||drawer!==panel||!ownedByMe())return;
      if(tab==='warehouse'){
        if(warehouseTab!=='warehouse'||warehouseFilter!=='all'||folded||busy||warehousePage||!target)return;
        if(target.champion){
          const copy=home.themeInventory?.find(row=>row.themeId===target.itemId&&row.gift==='champion'&&row.status==='owned');
          if(!copy)return status('仓库里没有有效的冠军墙面。');
          const wall={id:copy.themeId,instanceId:copy.id};
          notice='冠军礼 · '+copy.name;selectOwned(wall);highlightItem(wall);return;
        }
        const item=itemById(target.itemId);
        if(!(item?.modelId||item?.souvenir||item?.roomCollection||item?.id==='local-sprint-five'||item?.id==='local-box-record'))return;
        notice='';selectOwned(item);highlightItem(item);return;
      }
      if(tab==='wallpaperShop'){
        if(warehouseTab!=='shop'||warehousePage!==0||shopFilter!=='wallpaper'||purchaseLayer||selectedItem)return;
        const card=Array.from(drawer.querySelectorAll('.home-shop-card')).find(el=>el.dataset.itemId==='local-paradise');
        if(card){selectedItem='local-paradise';card.classList.add('home-highlight');card.focus({preventScroll:true});}
        return;
      }
      if(!hasModels)return;
      if(loadingModels)await loadingModels;
      if(!drawer||drawer!==panel||generation!==sceneVersion||warehouseTab!=='models'||roomPreview||
          warehouseFilter!=='all'||warehousePage!==0||!ownedByMe()||!stillHere())return;
      if(target&&modelCatalog){
        const {group,pieceId,rewardId}=target;
        if(!modelCatalog.materials.some(m=>m.group===group))return;
        findGroup(group);
        const rooms=roomChoices(),fresh=p=>p.group===group&&!collected(p)&&
          (!rewardId||!p.rewardId||p.rewardId===rewardId);
        const room=rooms.find(r=>r.pieces.some(p=>p.id===pieceId&&fresh(p)))||
          rooms.find(r=>r.pieces.some(fresh));
        if(!room){status('今天已经找完这类家具了，明天再来吧。');return;}
        warehousePage=Math.floor(rooms.indexOf(room)/4);
        const chosen=room.pieces.findIndex(p=>p.id===pieceId&&fresh(p));
        recipeTarget=itemById(pieceId);
        openRoomPreview(room,chosen<0?room.pieces.findIndex(fresh):chosen);return;
      }
      const music=modelCatalog?.rooms.find(r=>r.id==='32000027');
      if(music)openRoomPreview(music,0);
    };
    if(alreadyHome)return onReady();
    const options={scene:'mushroom1',onReady};
    if(root.BoxSocial?.goHome)return root.BoxSocial.goHome(options);
    return root.BoxScenes?.load?.('mushroom1',options);
  }
  function visitMusicRoom(){
    if(scene==='home'&&canOpenWarehouse())return musicVisit();
  }
  function syncYardControls(){
    const own=canOpenWarehouse();
    const poster=$('#yardBulletin'),music=$('#yardMusic');
    if(poster){
      const label=own?'小家黑板报 · 查看访客':'小家黑板报 · 查看房主名片';
      poster.title=label;poster.setAttribute('aria-label',label);
    }
    if(music){
      music.disabled=busy||!own;
      music.title=own?'打造音乐样板房':'回自己小家后可参观音乐样板房';
    }
  }
  // Use the actual placement art, including cutouts, projection, z-order
  // and model-house sprites. The fair gets no placers, avatars or edit tools.
  function fairPicture(card,width){
    if(!card||!ROOMS.has(card.room)||!Array.isArray(card.pieces))throw Error('这间展品需要重新载入。');
    const box=make('span','rf-picture'),stage=make('span','rf-stage');
    const wall=themes.find(t=>t.id===card.wall),src=wall?.sceneImage||root.BoxScenes?.assetFor?.(card.room)||'/map/'+card.room+'.jpg';
    stage.style.transform='scale('+(width/1024)+')';
    box.style.width=width+'px';box.style.height=width*630/1024+'px';
    stage.append(sprite({kind:'theme',image:src},'rf-wall'));
    const furniture=[];
    for(const row of card.pieces){
      const item=itemById(row.itemId);
      if(!item)throw Error('家具目录有更新，请刷新后重试。');
      const piece=make('span','home-furniture rf-object');
      piece.append(sprite(item,'','placement'));paintPlacement(piece,row);
      stage.append(piece);furniture.push(item.name);
    }
    box.setAttribute('role','img');
    box.setAttribute('aria-label',(wall?.name||'原墙面')+' · '+(furniture.join('、')||'尚未摆放家具'));
    box.append(stage);return box;
  }
  async function showRoomFair(){
    const version=++fairOpening,room=scene,owner=ownerAccount;
    const valid=()=>version===fairOpening&&owner===ownerAccount&&scene===room&&isInside()&&ownedByMe();
    if(!valid())return;
    announce('正在布置装扮展厅……');
    try{
      await Promise.all([root.BoxSceneLoading.prepareRoomFair(),loadCatalog()]);
      if(!valid())return;
      dismissNotice();
      root.BoxRoomFair.open({target:$('#mapContainer'),render:fairPicture,
        opener:$('.home-tool-fair'),shop:tab=>{if(valid())showWarehouse(tab);}});
    }catch(e){if(valid())announce(e.message||'装扮大赛未载入，请再试一次。',true);}
  }
  // A small map of the four actual rooms, not the world map at the bottom of the scene.
  async function showHomeMap(){
    if(!isInside()||!canOpenWarehouse()||busy)return;
    const version=sceneVersion,ticket=++floorTicket;
    const active=()=>ticket===floorTicket&&version===sceneVersion&&ownedByMe();
    if(!ownedByMe()){
      try{await (arrivalRead?.pending||refresh());}
      catch(err){if(ticket===floorTicket)announce(err.message,true);return;}
    }
    if(!active())return;
    if(!roomNameChoices.length){announce('请更新小家资料后重试。',true);return;}
    dismissNotice();$('#homeFloor')?.remove();
    const view=make('section','home-album home-floor'),book=make('div','home-album-book');
    view.id='homeFloor';view.tabIndex=-1;view.setAttribute('role','dialog');view.setAttribute('aria-label','格子屋地图');
    for(const type of ['pointerdown','pointerup','click'])view.addEventListener(type,stopEvent);
    const valid=()=>active()&&view===$('#homeFloor')&&!busy;
    function exit(){
      if(!valid())return;
      view.remove();$('.home-tool-map')?.focus({preventScroll:true});
    }
    view.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();exit();}
    });
    const cards=make('div','home-floor-cards'),side=make('div','home-floor-side');
    const label=make('h3'),hint=make('p','home-floor-hint'),choices=make('div','home-floor-palette');
    const live=make('p','home-floor-result');live.setAttribute('role','status');
    let selected=scene,prior='';
    const rows=[],buttons=[];
    function select(room){
      if(!valid())return;
      if(selected!==room)live.textContent='';
      selected=room;prior=chosenName(room);
      for(const entry of rows){
        const name=chosenName(entry.room)||roomDefaults[entry.room];
        entry.name.textContent=name;
        entry.gear.setAttribute('aria-pressed',String(selected===entry.room));
        entry.card.classList.toggle('editing',selected===entry.room);
        entry.jump.setAttribute('aria-label',(scene===entry.room?'返回':'进入')+'格子 '+entry.index+' '+name);
        if(selected===entry.room)label.textContent='格子 '+entry.index+' · '+name;
      }
      hint.textContent='给房间换个名字吧！';
      for(const entry of buttons){
        const current=entry.value===prior;
        entry.btn.setAttribute('aria-pressed',String(current));
        entry.btn.disabled=current;
      }
    }
    async function save(value,btn){
      if(!valid()||prior===value||btn.disabled)return;
      const room=selected;
      live.textContent='正在保存……';
      const saved=await homeAction({action:'labelRoom',room,previous:prior,label:value},'',true);
      if(!valid())return;
      select(room);
      live.textContent=saved&&chosenName(room)===value?(value?'改好啦！好友来访也能看见。':'已恢复原名。'):'请核对当前名称后再试。';
      view.focus({preventScroll:true});
    }
    for(const room of ROOMS){
      const index=rows.length+1,card=make('div','home-floor-card'),name=make('span','home-floor-name');
      const gear=pageControl('home-floor-gear','设置格子 '+index+' 名称',()=>select(room));
      gear.addEventListener('mouseenter',()=>select(room));gear.addEventListener('focus',()=>select(room));
      gear.append(make('span','home-floor-number',index),name,make('span','home-floor-cog','⚙'));
      const jump=control('home-floor-jump','',()=>{
        if(!valid())return;
        exit();if(room!==scene)root.BoxScenes?.load?.(room);
      });
      const pieces=home.placements.filter(row=>(row.room||'mushroom1')===room&&itemById(row.itemId));
      const theme=home.activeThemes?.[room];
      jump.append(fairPicture({room,pieces,wall:theme?.status==='owned'?theme.themeId:null},238));
      if(room===scene)jump.append(make('span','home-floor-here','我在这里'));
      card.append(gear,jump);cards.append(card);rows.push({room,index,name,gear,card,jump});
    }
    for(const value of [...roomNameChoices,'']){
      const btn=control('home-album-tab',value||'恢复默认',()=>save(value,btn));
      choices.append(btn);buttons.push({value,btn});
    }
    side.append(label,hint,choices,live,control('home-album-step','世界地图',()=>{
      if(valid()){exit();$('#openMap')?.click();}
    }));
    book.append(make('h2','home-album-title','格子屋地图'),make('p','home-floor-help','选上方的齿轮改名，点房间就能走进去。'),
      pageControl('home-close','关闭格子屋地图',exit),cards,side);
    view.append(book);$('#mapContainer')?.append(view);select(scene);view.focus({preventScroll:true});
  }
  function showRoomMenu(){
    if(scene==='home')syncYardControls();
    const nav=$('#homeRoomTools'),yard=scene==='home'||scene==='homeEarly';
    if((!isInside()&&!yard)||!canOpenWarehouse()){
      mailbox?.reset();nav?.remove();return;
    }
    const locked=home?.roomsLocked===true;
    const ready=ownedByMe()&&typeof home.roomsLocked==='boolean';
    const key=scene+':'+ready+':'+locked+':'+hasModels;
    if(nav?.dataset.state===key){
      letters()?.sync();for(const button of nav.querySelectorAll('button'))button.disabled=busy;
      return;
    }
    nav?.remove();
    const bar=make('nav','home-room-tools');bar.id='homeRoomTools';bar.dataset.state=key;
    bar.setAttribute('aria-label','小家工具');
    for(const name of ['click','pointerdown','pointerup'])bar.addEventListener(name,stopEvent);
    const open=(label,kind,handler)=>{
      const item=control('home-tool home-tool-'+kind,'',()=>{
        if(busy||!canOpenWarehouse()||bar!==$('#homeRoomTools'))return;
        root.BoxGame?.stop?.();root.BoxGame?.closePanels?.();handler();
      });
      item.disabled=busy;item.title=label;item.setAttribute('aria-label',label);
      item.append(make('span','home-tool-icon'),make('span','home-tool-caption',label));
      bar.append(item);return item;
    };
    if(!yard){
      open('地图','map',showHomeMap);
      open('家居店','shop',()=>showWarehouse('shop'));
      open('图鉴','album',showAlbum);
      if(ready&&hasModels){bar.dataset.plans='true';open('样板房','model',showPlans);}
      open('仓库','stock',()=>showWarehouse('warehouse'));
    }
    open('礼物箱','present',()=>showWarehouse('inbox'));
    if(!yard&&ready){
      const lock=open(locked?'开门':'锁门','lock',async()=>{
        if(!isInside()||!ownedByMe()||home.roomsLocked!==locked)return;
        const version=sceneVersion;
        if(await homeAction({action:'lockRooms',locked:!locked})&&version===sceneVersion)
          announce(home.roomsLocked?'门已锁上，好友仍可到访院子。如有参赛作品，会一并撤展。':'已开门，好友可以进屋了。');
      });
      lock.setAttribute('aria-pressed',String(locked));
      lock.title=locked?'开门，允许好友进屋':'锁门，访客会回家，参赛作品会撤展';
      if(root.BoxSceneLoading?.prepareRoomFair)open('装扮赛','fair',showRoomFair)
        .setAttribute('aria-label','格子屋装扮大赛');
    }
    $('#mapContainer')?.append(bar);letters()?.sync();
  }
  function sceneChanged(id){
    scene=String(id);sceneVersion++;refreshVersion++;close();clearRoom();emitTheme();$('#homeNotice')?.remove();renderYardFlower();
    document.body.classList.toggle('home-room',isInside());
    showRoomMenu();
    arrivalRead=null;
    if(!isInside())return;
    const version=sceneVersion,pending=refresh();
    arrivalRead={version:refreshVersion,pending};
    pending.catch(error=>{
      if(arrivalRead?.pending===pending)arrivalRead=null;
      if(version===sceneVersion&&isInside()&&!panel)announce(error.message,true);
    });
  }
  function renderYardFlower(){
    const old=$('#homeYardFlower');
    if(scene!=='home'){old?.remove();$('#homeYardDetails')?.remove();return;}
    if(old)return;
    /* Static native counterpart of the same baked background flower. This is
     * scene decoration, not a claimed player-owned/growing plant. */
    const flower=make('span','home-yard-flower');flower.id='homeYardFlower';flower.setAttribute('aria-hidden','true');
    const details=make('div','yard-details');details.id='homeYardDetails';
    const draw=cls=>{
      const el=make('span','yard-detail yard-'+cls);el.setAttribute('aria-hidden','true');details.append(el);return el;
    };
    function entry(id,cls,label,handler){
      // The painted copy is behind players. Independent clear controls keep
      // the artwork clickable without eclipsing someone standing in front.
      const art=draw(cls);
      const button=control('yard-link yard-'+cls,'',event=>{
        event.stopPropagation();
        if(!button.isConnected||scene!=='home'||button.disabled||busy)return;
        root.BoxGame?.stop?.();root.BoxGame?.closePanels?.();handler();
      });
      button.id=id;button.title=label;button.setAttribute('aria-label',label);
      button.addEventListener('pointerdown',stopEvent);
      for(const name of ['pointerenter','focus'])button.addEventListener(name,()=>art.classList.add('lit'));
      for(const name of ['pointerleave','blur'])button.addEventListener(name,()=>art.classList.remove('lit'));
      details.append(button);return art;
    }
    entry('yardMusic','music','打造音乐样板房',visitMusicRoom);
    const board=entry('yardBulletin','bulletin','小家黑板报',()=>{
      if(canOpenWarehouse())root.BoxHomeVisitors?.open?.();
      else {
        const owner=ownerAccount||root.BoxAPI?.getProfile?.()?.visitOwner;
        if(owner)root.BoxSocial?.openCard?.(String(owner));
      }
    });
    board.append(make('i','yard-parrot'));
    entry('yardWings','wing','梦想之翼',()=>root.BoxDream?.openWings?.());
    const hive=draw('hive');
    for(let i=0;i<3;i++)hive.append(make('i','yard-bee'));
    flower.dataset.source='hua_1';$('#mapContainer')?.append(flower,details);
  }
  function handleHotspot(id){if(id!=='homeDecoration')return false;showWarehouse();return true;}
  function queueInventoryRefresh(){
    if(!panel&&!isInside()){mailbox?.changed();return;}
    if(profileRefreshQueued)return;
    const fromWorkshop=!!root.BoxCraft?.visible&&patterns.some(p=>
      ownership(p.id).owned===0&&root.BoxAPI?.getProfile()?.inventory?.furniture?.some(row=>row?.[0]===p.id));
    profileRefreshQueued=true;
    Promise.resolve().then(async()=>{
      profileRefreshQueued=false;
      if(busy){inventoryChangedWhileBusy=true;return;}
      if(!panel&&!isInside())return;
      const roomVersion=sceneVersion,viewOwner=ownerAccount;
      try{
        await refresh();
        if(roomVersion!==sceneVersion||viewOwner!==ownerAccount||(!panel&&!isInside()))return;
        mailbox?.changed();
        if(fromWorkshop)return;
        status('家具仓库已更新，好友送来的礼物可以在礼物箱查看。');
        if(!panel)announce('家具仓库已更新，好友送来的礼物可以在礼物箱查看。');
      }catch(error){if(roomVersion===sceneVersion&&viewOwner===ownerAccount){status(error.message,'error');if(!panel)announce(error.message,true);}}
    });
  }
  root.addEventListener('box:crystals',updateShopWallet);
  root.addEventListener('box:profile',event=>{
    const next=inventorySignature(event.detail||root.BoxAPI?.getProfile?.()),previous=furnitureSignature;furnitureSignature=next;
    // A visitor refresh may itself publish a profile. Don't cancel that read,
    // but revoke the owner's tools immediately, even if the drawer is closed.
    if(!canOpenWarehouse()&&(!ownerAccount||panel||selectedPlacement||root.BoxRoomFair?.visible||$('#homeFloor')||$('#homeAlbum'))){
      refreshVersion++;close();
      if(!ownerAccount){home=null;renderFurniture();emitTheme();}
    }
    showRoomMenu();
    if(panel&&!roomPreview)renderWarehouse();
    if(next===null||previous===null||next===previous||applyingHomeProfile)return;
    if(busy){inventoryChangedWhileBusy=true;return;}
    if(!ownerAccount)queueInventoryRefresh();
  });
  function endSession(){
    refreshVersion++;sceneVersion++;clearTimeout(themeTimer);themeTimer=0;
    home=null;scene='';ownerAccount='';arrivalRead=null;mailbox?.reset();
    themeBuyTickets.clear();orderTickets.clear();furnitureSignature=null;
    close();clearRoom();dismissNotice();renderYardFlower();
  }
  root.addEventListener('box:logout',endSession);
  root.addEventListener('pagehide',endSession);
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&drop){event.stopPropagation();return;}
    if(drag||drop||!selectedPlacement||busy||!isInside()||!ownedByMe()||(layer&&!folded)||event.target.matches('input,textarea,select')||!event.target.closest('#homeFurniture'))return;
    const steps={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]};
    if(!steps[event.key])return;event.preventDefault();event.stopPropagation();const [x,y]=steps[event.key],factor=event.shiftKey?2.5:1;
    Object.assign(draft,boundedPosition(draft.x+x*factor,draft.y+y*factor,itemById(draft.itemId)));const button=$('#homeFurniture')?.querySelector('[data-placement-id="'+selectedPlacement+'"]');if(button)paintPlacement(button,draft);renderFurnitureControls();
  });
  function setOwner(account){
    ownerAccount=account?String(account):'';home=null;refreshVersion++;sceneVersion++;
    close();clearRoom();emitTheme();document.body.classList.toggle('home-room',isInside());showRoomMenu();
    if(isInside()){
      const version=sceneVersion;
      refresh().catch(error=>{if(version===sceneVersion&&isInside())announce(error.message,true);});
    }
  }
  root.BoxHome={showWarehouse,musicVisit,workshopVisit,galaVisit,princeVisit,pandaVisit,sportsVisit,refresh,close,sceneChanged,handleHotspot,setOwner,onRoomUpdate,get visible(){return !!layer||!!giftLayer||!!purchaseLayer||!!root.BoxRoomFair?.visible||!!$('#homeFloor')||!!$('#homeAlbum');},get owner(){return ownerAccount;},
    get growth(){
      if(!isInside()||!home?.owner?.account||home.owner.account!==(ownerAccount||root.BoxAPI?.getProfile?.()?.account))return null;
      return {account:home.owner.account,name:home.owner.name,growth:home.growth,room:scene,roomName:chosenName(scene)};
    },get activeTheme(){return activeTheme();}};
})(window);
