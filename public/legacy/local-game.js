/* Game interaction layer. Account state is provided by authenticated BoxAPI. */
(() => {
  'use strict';
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
  const initialProfile=window.BoxAPI?.getProfile();
  if(!initialProfile?.account){if(!window.BoxMobile?.navigate('/legacy/login.html'))window.top.location.replace('/legacy/login.html');return;}
  // Keep one object identity for inventory and realtime consumers; server
  // responses replace its fields rather than trusting the localStorage cache.
  const profile={...initialProfile};
  const player=$('#move');let directions=[],scene='coffee2',walkTimer,stepTimer,stepStarted=0,bubbleTimer,emojiTimer,sceneEntered=false,travelling=false,movementVersion=0,depthFrame=0;

  // Local NPC reliability only: UI ownership is separate from committed gifts.
  let pendingCareer=null;
  let topShelf=null;
  let npcGeneration=0,npcIdentityEpoch=0,npcView=null,npcTicket=null,npcPageHidden=false,npcLogoutDocument=null;
  const npcClaims=new Map();
  function npcContext(){
    const p=window.BoxAPI?.getProfile(),id=String(window.BoxScenes?.current||scene||'');
    const owner=['tang','hmos'].includes(id)?window.BoxTeams?.ownerForScene?.(id):window.BoxSocial?.ownerForScene?.(id);
    return {account:String(p?.account||''),server:Number(p?.server),scene:id,owner:String(owner||''),teamId:['tang','hmos'].includes(id)?window.BoxTeams?.room?.teamId:null};
  }
  let npcIdentity={account:String(initialProfile.account),server:Number(initialProfile.server)};
  function npcSameContext(a,b){return !!a&&!!b&&a.account===b.account&&a.server===b.server&&a.scene===b.scene&&a.owner===b.owner&&a.teamId===b.teamId;}
  function npcRestoreFocus(owner){
    if(!npcPageHidden&&owner&&npcSameContext(owner.context,npcContext())&&owner.opener?.isConnected&&!owner.opener.closest?.('#dialog'))owner.opener.focus?.();
  }
  function invalidateNpcPresentation(restoreFocus=false){
    closeTopShelf();
    const owner=npcView||npcTicket;npcGeneration++;npcView=null;npcTicket=null;
    const dialog=$('#dialog');if(dialog)dialog.style.display='none';
    if(restoreFocus)npcRestoreFocus(owner);
  }
  function npcSyncIdentity(){
    const value=npcContext();
    if(value.account!==npcIdentity.account||value.server!==npcIdentity.server){
      cancelCareer();npcIdentityEpoch++;npcIdentity={account:value.account,server:value.server};invalidateNpcPresentation();
    }
    return value;
  }
  function npcViewCurrent(view){
    const context=npcSyncIdentity();
    return !npcPageHidden&&view===npcView&&view.generation===npcGeneration&&view.dialog.isConnected&&view.dialog.style.display!=='none'&&npcSameContext(view.context,context);
  }
  function npcTicketCurrent(ticket){
    const context=npcSyncIdentity();
    return !npcPageHidden&&ticket===npcTicket&&ticket.generation===npcGeneration&&ticket.identityEpoch===npcIdentityEpoch&&npcSameContext(ticket.context,context);
  }
  function consumeNpcView(view,phase){
    if(!npcViewCurrent(view)||view.used)return null;
    view.used=true;view.dialog.style.display='none';npcView=null;
    const ticket={generation:npcGeneration,identityEpoch:npcIdentityEpoch,context:view.context,opener:view.opener,phase};npcTicket=ticket;
    npcRestoreFocus(ticket);return ticket;
  }
  function finishNpcTicket(ticket){if(npcTicket===ticket)npcTicket=null;}
  function npcCanAdopt(slot,value){
    const context=npcSyncIdentity();
    return !npcPageHidden&&slot.identityEpoch===npcIdentityEpoch&&slot.account===context.account&&slot.server===context.server&&value&&typeof value==='object'&&!Array.isArray(value)&&typeof value.account==='string'&&value.account===slot.account&&value.server===slot.server&&Number.isSafeInteger(value.revision)&&value.revision>=0;
  }
  function npcKeydown(event){
    const view=npcView;if(!view)return false;
    if(!npcViewCurrent(view)){invalidateNpcPresentation();return false;}
    if(event.key==='Escape'){
      event.preventDefault();event.stopPropagation();invalidateNpcPresentation();closeAll();npcRestoreFocus(view);return true;
    }
    if(event.key==='Tab'){
      event.preventDefault();event.stopPropagation();
      const controls=view.controls.filter(el=>el.isConnected&&el.tabIndex>=0&&el.getAttribute('aria-disabled')!=='true');
      if(controls.length){const index=controls.indexOf(document.activeElement),next=event.shiftKey?(index<=0?controls.length-1:index-1):(index<0||index===controls.length-1?0:index+1);controls[next].focus?.();}
      return true;
    }
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d'].includes(event.key))event.preventDefault();
    event.stopPropagation();return true;
  }
  function npcLogout(event){
    if(!event.target?.closest?.('#logout'))return;
    npcIdentityEpoch++;invalidateNpcPresentation();
  }
  function bindNpcLogout(){
    try{const parentDocument=window.parent&&window.parent!==window?window.parent.document:null;
      if(parentDocument&&parentDocument!==npcLogoutDocument&&typeof parentDocument.addEventListener==='function'){npcLogoutDocument?.removeEventListener?.('click',npcLogout,true);npcLogoutDocument=parentDocument;parentDocument.addEventListener('click',npcLogout,true);}
    }catch(_){}
  }
  function usesSpring(){const hat=profile.outfit?.hat||profile.hat||'default';return window.BoxInventory?.usesSpring?.(hat)??true;}
  function syncSpring(){
    const spring=usesSpring();player.classList.toggle('spring',spring);
    if(!spring){clearTimeout(stepTimer);player.classList.remove('walkani');if(!travelling)player.classList.remove('moving');}
    else if(travelling&&!player.classList.contains('walkani')){stepStarted=performance.now();player.classList.add('walkani');}
  }
  syncSpring();
  const front=$('#bpAvatar .box').innerHTML;
  function paint(){ $$('#move .spriteFace,#move .spriteMouth,#bpAvatar .spriteFace,#bpAvatar .spriteMouth').forEach(el=>el.style.fill=profile.skin);window.BoxAvatarActions?.tint(player,profile.skin); }
  function showMedal(name,value){
    if(!name?.dataset)return;
    const awards=profile.inventory?.medals;
    if(typeof value==='string'&&/^(?:5000[01234568]|50015|red-flag|cap-space|mask-(?:tower-[1-9]|guanhai|chengzhiyuan|zhangyan|zhangfei|zhangxiu|xushu|pulse|cicada|area-(?:[156789]|10))|weapon-(?:broom|610200(?:04|08|09|11|23|31|32))|challenge-friend-(?:[1-9]|1[0-6])|trial-(?:tower-[1-9]|area-(?:[1-9]|1[0-4]))|career-(?:football|chef|gamer|angel|racer)|chef-(?:diet|wash|cut|grain)|mini-(?:catchbaozi|digtreasure|mailhelper|zuma|antguard|supperzzle)|ring-(?:mystery|battle|all|attacks|defenses))$/.test(value)&&Array.isArray(awards)&&
      awards.some(row=>String(Array.isArray(row)?row[0]:row)===value))name.dataset.medal=value;
    else delete name.dataset.medal;
  }
  showMedal($('#move .name'),profile.medal);
  $('#move .name').textContent=profile.name;$('#bpInfo .iAcc').textContent=profile.account;$('#coin').textContent=profile.coins;
  function visible(el){return el&&getComputedStyle(el).display!=='none'}
  function hide(id){if(id==='news'){if(feedbackSheet?.anchor===$('#news'))closeFeedback();$('#news iframe')?.remove();}if(id==='backpackPic')window.BoxBackpack?.close();if(id==='magicPanel')window.BoxMagic?.close();if(id==='worldMap'){clearMapPreview();window.BoxWorldAtlas?.fold?.();}if(id==='dialog'){invalidateNpcPresentation();return;}const el=$('#'+id);if(el)el.style.display='none'}
  function show(id){if(id!=='dialog')invalidateNpcPresentation();const el=$('#'+id);if(el)el.style.display='block';if(id==='backpackPic')window.BoxBackpack?.open();}
  function toggle(id){const el=$('#'+id);if(visible(el))hide(id);else show(id)}
  let feedbackSheet=null;
  const panels=['worldMap','backpackPic','actionPanel','magicPanel','maimai','chatRecord','dialog','news'];
  function closeAll(){window.BoxOasisFinds?.close?.();window.BoxStarRain?.close?.();window.BoxSundaes?.close?.();closeFeedback();window.BoxStationGuide?.close();closeQuick();cancelCareer();window.BoxKnights?.closeShop?.();window.BoxParty?.close();window.BoxYard?.close();window.BoxMusicWeek?.close();window.BoxTeamCombat?.close();window.LocalWorldBattles?.close();window.BoxStationInteractions?.close();invalidateNpcPresentation();window.BoxFleaMarket?.close();window.BoxGaragePK?.close();window.BoxGarageWorkshop?.close();window.BoxSpiritChat?.close({restoreFocus:false});window.BoxBirth?.close();window.BoxCraft?.close();window.BoxHomeVisitors?.close();window.BoxCinema?.close();window.BoxSpiritLearning?.close();window.BoxFarmFlip?.close();window.BoxTimedEvents?.close();window.BoxKnowledge?.close();window.BoxOath?.close();window.BoxLibrary?.close();window.BoxPost?.close();window.BoxHandbook?.close();window.BoxTheater?.close();window.BoxHomeWelcome?.close();panels.forEach(hide);window.BoxMissions?.close();window.BoxSocial?.close();window.BoxCompanions?.close();window.BoxAppearance?.close();window.BoxHome?.close();window.BoxFarm?.close();window.BoxFarmGuide?.close();window.BoxFarmDelivery?.close();window.BoxProfessions?.close();window.BoxDream?.close();window.BoxGarageEntry?.close();window.BoxGarageGrowth?.close();window.BoxMining?.close();window.BoxTeams?.close();if($('.swal-overlay--show-modal'))swal.close();}
  function modal(title,text,buttons='确定'){return swal({title,text,buttons,closeOnClickOutside:true,closeOnEsc:true});}
  function reportError(error){if(error?.status===401){if(!window.BoxMobile?.navigate('/legacy/login.html'))window.top.location.replace('/legacy/login.html');return;}modal('系统提示',error?.message||'连接服务器失败，请稍后重试');}
  function face(dir){
    const pose=window.BoxAvatarActions?.getPose?.(player),box=$('#me');
    player.dataset.dir=dir;
    if(directions[dir]&&!window.BoxAvatarGeometry?.turn?.(box,dir,directions[dir]))box.innerHTML=directions[dir];
    paint();window.BoxInventory?.applyHat(player,profile.outfit?.hat||profile.hat||'default',(3-dir+8)%8);
    if(pose?.kind==='sit')window.BoxAvatarActions?.sit(player,profile.skin,dir,{startedAt:pose.startedAt});
  }
  function stop(keepStep=false){
    clearTimeout(walkTimer);clearTimeout(stepTimer);
    movementVersion++;cancelAnimationFrame(depthFrame);
    travelling=false;
    // Cancel at the visible position, including an interrupted trip to a door.
    const s=getComputedStyle(player),x=parseFloat(s.left),y=parseFloat(s.top);
    player.style.transitionDuration='0s';player.style.left=x+'px';player.style.top=y+'px';
    player.style.setProperty('--ds',depth(y));
    updateSceneDepth();
    const spirit=$('#mySpirit');
    if(spirit){const s=getComputedStyle(spirit),x=s.left,y=s.top;spirit.style.transitionDuration='0s';spirit.style.left=x;spirit.style.top=y;}
    player.classList.remove('dancing','greeting');
    window.BoxAvatarActions?.stop(player);
    if(!keepStep)player.classList.remove('walkani','moving');
    void player.offsetWidth;
  }
  function depth(y){return .86+.28*Math.max(0,Math.min(1,(y-90)/485));}
  function movementSpeed(){const speed=profile.movementSpeed,base=Number.isFinite(speed)&&speed>=40&&speed<=1000?speed:100;return base*(window.LocalWorldBattles?.speedOf('move')||1);}
  function updateSceneDepth(){
    const style=getComputedStyle(player),x=parseFloat(style.left)+25,y=parseFloat(style.top)+65;
    player.style.zIndex=Math.round(100+79*Math.max(0,Math.min(1,(y-65-90)/485)));
    const rail=$('#coffee-stair-foreground');
    // The first-floor railing is baked into the backdrop. Only its solid rails
    // are repainted in front when the player's feet are on the staircase side.
    if(rail)rail.hidden=!(y>x+350&&x<205);
  }
  function trackSceneDepth(){updateSceneDepth();if(travelling)depthFrame=requestAnimationFrame(trackSceneDepth);}
  function setupSceneForeground(){
    $('#coffee-stair-foreground')?.remove();
    if(scene!=='coffee')return;
    const rail=document.createElement('div');rail.id='coffee-stair-foreground';rail.setAttribute('aria-hidden','true');
    const pic=$('#mapPic').getBoundingClientRect(),container=$('#mapContainer').getBoundingClientRect();
    rail.style.top=(pic.top-container.top)+'px';rail.hidden=true;$('#mapContainer').appendChild(rail);
  }
  function moveTo(x,y,instant=false,{exit=false,onArrival,doorId}={}){
    const oldX=parseFloat(getComputedStyle(player).left),oldY=parseFloat(getComputedStyle(player).top);
    const hasNavigation=scene==='coffee'||scene==='coffee2';
    if(!exit&&!hasNavigation){x=Math.max(5,Math.min(970,x));y=Math.max(155,Math.min(490,y));}
    if(scene==='divingroom'&&!exit&&!instant)y=Math.max(295,y);
    // Room tips occupy the bottom centre. Keep the name, follower and shadow
    // above the plaque, including when resuming an older saved position.
    if((!exit||instant)&&window.BoxScenes?.scenes?.[scene]?.sanctuary&&x>=114&&x<=831)y=Math.min(y,394);
    if(!instant){const foot=window.LocalWorldBattles?.clipWalk(scene,{x:oldX+25,y:oldY+65},{x:x+25,y:y+65});if(foot){x=foot.x-25;y=foot.y-65;}}
    stop(!instant&&usesSpring()&&player.classList.contains('walkani'));
    const version=movementVersion;
    const points=instant?[{x:x+25,y:y+65}]:(window.BoxNavigation?.plan(scene,{x:oldX+25,y:oldY+65},{x:x+25,y:y+65},{doorId})||[{x:x+25,y:y+65}]);
    if(!points.length){stop();return;}
    let from={x:oldX,y:oldY},index=0;
    function segment(){
      if(version!==movementVersion)return;
      const point=points[index++],x=point.x-25,y=point.y-65,dx=x-from.x,dy=y-from.y;
      if(!instant&&Math.abs(dx)+Math.abs(dy)>3){const a=(Math.atan2(dy,dx)*180/Math.PI+360)%360;face(a<22.5||a>=337.5?1:a<67.5?2:a<112.5?3:a<157.5?4:a<202.5?5:a<247.5?6:a<292.5?7:0);}
      const duration=instant?0:Math.hypot(dx,dy)/movementSpeed();
      player.style.transitionDuration=duration+'s';player.style.left=x+'px';player.style.top=y+'px';player.style.setProperty('--ds',depth(y));
      const spirit=$('#mySpirit');spirit.style.left=(x+55)+'px';spirit.style.top=(y+35)+'px';spirit.style.transitionDuration=duration+'s';
      from={x,y};
      if(instant){updateSceneDepth();return;}
      travelling=true;player.classList.add('moving');syncSpring();
      walkTimer=setTimeout(()=>{
        if(version!==movementVersion)return;
        // Commit the reached corner before scheduling another transition. A
        // throttled tab can otherwise coalesce two targets and cut across rails.
        player.style.transitionDuration='0s';player.style.left=x+'px';player.style.top=y+'px';
        player.style.setProperty('--ds',depth(y));
        spirit.style.transitionDuration='0s';spirit.style.left=(x+55)+'px';spirit.style.top=(y+35)+'px';
        for(const el of [player,spirit])for(const animation of el.getAnimations())if(animation.transitionProperty)animation.cancel();
        void player.offsetWidth;updateSceneDepth();
        if(index<points.length){segment();return;}
        walkTimer=null;travelling=false;cancelAnimationFrame(depthFrame);updateSceneDepth();
        // Let the original 17-frame spring finish its current step after arrival.
        if(usesSpring()&&player.classList.contains('walkani')){
          const elapsed=performance.now()-stepStarted;
          const remaining=Math.ceil(elapsed/680)*680-elapsed;
          stepTimer=setTimeout(()=>player.classList.remove('walkani','moving'),remaining);
        }else player.classList.remove('walkani','moving');
        if(typeof onArrival==='function')onArrival();
      },duration*1000);
    }
    segment();if(!instant)trackSceneDepth();
    // The caller may cancel its own pending interaction without stopping a
    // later move chosen by the player or another panel.
    return {cancel(){if(version===movementVersion)stop();}};
  }
  window.onSceneChanged=(id,name)=>{scene=id;refreshGiftLabel();if(iceDailyButton)iceDailyButton.hidden=id!=='6';closeAll();stop();setupSceneForeground();if(!sceneEntered&&id===profile.scene&&Number.isFinite(profile.x)&&Number.isFinite(profile.y)){moveTo(profile.x,profile.y,true,{exit:true});face(Number.isInteger(profile.direction)?profile.direction:5);}else{const [x,y]=window.BoxScenes?.scenes?.[id]?.landings?.default||[537,465];moveTo(x-25,y-65,true);if(!sceneEntered)face(5);}sceneEntered=true;updateMapLabel();updateMarker();window.BoxCompanions?.sceneChanged(id);window.BoxHome?.sceneChanged(id);};
  window.onSceneExit=(destination,event,door)=>{
    const origin=scene;
    const permit=()=>{
      if(origin==='dinosaur'&&destination==='forest'){
        const p=window.BoxAPI.getProfile(),id=p?.outfit?.hat;
        if(!['zztest','10110'].includes(id)||!p.inventory?.caps?.some(row=>String(row?.[0])===id)){
          modal('恐龙丛林','先在蓝色沉睡器里睡一分钟，变身后才能进入恐龙丛林。已有阿凡达帽也可以从背包戴上哦！');
          return false;
        }
      }
      // 从黑洞也能登可乐飞船；离船进入马里亚纳仍需戴好鲨鱼帽。
      if(destination!=='deepSea'&&destination!=='blackHole'&&!(origin==='colaShip'&&destination==='8'))return true;
      const denied=mapPermission(destination);
      if(denied)guideTravel(destination,denied);
      return !denied;
    };
    if(!permit())return;
    moveTo(event.clientX-25,event.pageY-65,false,{exit:true,doorId:door.id,onArrival:()=>{
      if(scene!==origin||!door.isConnected||!permit())return;
      if(scene==='divingroom'&&!window.BoxOnline?.ready){modal('系统提示','客栈正在重新连接，请稍后退房。');return;}
      if(scene==='divingroom'&&destination==='inn'&&$('#droomBill'))return divingRoomDoor(door);
      if(origin==='towerHall'&&/^tower[1-9]F$/.test(destination)&&window.BoxSceneDecorations?.enterTower){
        return window.BoxSceneDecorations.enterTower(Number(destination[5]),()=>{
          if(scene===origin&&door.isConnected)window.BoxScenes?.load(destination);
        });
      }
      if(window.BoxTheater?.handleHotspot(door.id))return;
      const owner=window.BoxSocial?.ownerForScene?.(origin);
      if(owner&&owner!==profile.account){
        if(destination==='spiritRoom')return window.BoxSocial.visit(owner,'spiritRoom',{onError:message=>modal('精灵小屋',message)});
        if(origin==='spiritRoom'&&['spriteTrial','trialCave'].includes(destination))return modal('精灵小屋','请先回到自己的精灵小屋再参加试炼。');
      }
      window.BoxScenes?.load(destination);
    }});
  };
  // 场景、人物和活动条目来自 sceneDesc.js；已接通的活动按当前玩法更新。
  const mapPreviews=(()=>{
    const place=(text,npc)=>({class:'',spans:npc?[{class:'',text},{class:'mapTooltipNpc',text:npc}]:[{class:'',text}]});
    const note=(text,css='',ink='')=>({class:'mSubLine'+css,spans:[{class:ink,text}]});
    const warning=text=>note(text,'','mRedname');
    const activity=text=>note(text,' mIconActivity');
    const game=text=>note(text,' mIconGame');
    return {
      Dot1:[
        place('中央车站','烦不怕'),note('盒子世界交通枢纽中心'),place('密道','铁甲守卫'),place('使命之塔','小强训练师')
      ],
      Dot2:[
        place('梦乡','呼噜大侠'),warning('戴上太空头盔进入'),place('花生星球','8P'),activity('银河7号组装机'),
        place('矿场'),game('挖矿'),place('太空站'),place('黑洞'),warning('19:00 流星雨')
      ],
      Dot3:[
        place('BOX乐园','BOBO左/右'),activity('白日梦工厂'),place('游戏大棚','年年'),game('推箱子'),
        game('对战俄罗斯'),place('冰淇淋雪山','白毛雪人'),game('雪山挖宝'),place('赛车场'),game('倒车游戏'),
        activity('考取驾照')
      ],
      Dot4:[
        place('巴拉布城西','路易88'),place('包子铺','包一笼'),game('接包子'),place('咖啡馆','抱抱兔'),
        game('24点游戏'),place('咖啡馆二楼'),game('快餐对对碰'),game('一人画大家猜'),place('盒子商城','淘店长'),
        activity('盒子商城'),place('DIY创意工厂','雪莉'),warning('咖啡馆 19:00 拉花泡泡')
      ],
      Dot5:[
        place('巴拉布城东','大宝'),game('玩乐汇 · 24 款游戏'),place('议事厅','巴拉布市长'),place('银行','摩根行长'),
        activity('宝石收购机'),place('邮局','伊妹妹'),game('分拣包裹'),place('盒子书屋','啾啾'),
        place('画室','阿木'),activity('涂鸦板'),place('盒子广场','地瓜'),place('码头'),
        activity('领取鲨鱼帽、救生圈'),activity('彩虹换肤机'),activity('恐龙岛-哒哒号')
      ],
      Dot6:[
        place('妞妞小庄','克拉妈妈'),place('农舍','食神奶奶'),game('食神饺子会'),place('牧场','小妞'),
        place('跳蚤市场','狒大豆')
      ],
      Dot7:[
        place('吐哈拉沙漠'),place('火焰山','七大大'),place('绿洲','MOMO'),place('金字塔'),game('赛特的魔球'),
        place('雷区','雷老虎'),place('白蚁窝'),warning('19:00 金沙旋风')
      ],
      Dot8:[
        place('恐龙岛'),warning('去码头乘坐哒哒号前往，或召唤魅影直飞'),note('巨蚊兽定时出没'),place('海滩'),
        place('巨石阵'),note('选择阵营，领取阵营帽'),place('土著部落'),place('恐龙丛林'),game('登上龙嘴'),
        place('龙嘴','魅影'),note('摘仙姑，寻魅影')
      ],
      Dot9:[
        place('昆塔山洞','锦囊'),place('堂驻地')
      ],
      Dot10:[
        place('马里亚纳'),warning('戴上鲨鱼帽进入'),place('章鱼歌舞城','咪咪美人鱼'),note('和美人鱼一起跳舞吧'),
        place('潜水客栈','小马枪枪'),note('住店休息'),place('可乐飞船','小幽灵'),place('土鱼沟','作作'),
        note('巨蚊兽出没')
      ],
      Dot11:[
        place('干巴巴湿地','阿瓜'),game('人工降雨'),game('足球馆'),game('蛤蟆跳绳'),place('魔法树屋','PANDA神'),
        warning('每小时有一阵雨，记得戴斗笠')
      ],
      Dot12:[
        place('不死光年'),note('绘本探险 · 找齐三枚星印')
      ],
      Dot13:[
        place('深蓝海底','虾兵、螃蟹将军'),warning('戴上鲨鱼帽进入'),place('诺亚遗迹'),note('适合等级：27–77（参考）'),
        note('首领：螃蟹将军'),place('迷失隧道'),note('适合等级：27–77（参考）'),note('首领：锤头狂鲨'),
        place('海底神殿'),note('适合等级：27–77（参考）'),note('首领：大嘴章鱼')
      ],
      Dot14:[
        place('盒子校园','怪学生、教导主任、外语老师、数学老师'),warning('由盒子广场进入'),place('教学楼'),
        note('首领：萤火虫'),place('实验楼'),note('首领：氟利昂')
      ],
      Dot15:[
        place('迷幻沼泽','菜蘑菇、幻彩蘑菇'),warning('由干巴巴湿地进入'),place('蘑菇沼泽'),note('首领：幻彩蘑菇'),
        place('毒蝎巢穴'),note('首领：紫尾蝎'),place('野蛮花园'),note('首领：馋嘴食人花')
      ],
      Dot16:[
        place('砂砾荒漠','仙人球、仙人守卫'),warning('由火焰山进入'),place('热刺迷城'),note('首领：仙人守卫'),
        place('龙骨沙丘'),note('首领：大嘴秃鹫'),place('荒芜之地'),note('首领：沙漠巨狼')
      ],
      Dot17:[
        place('侏罗森林','部落勇士、部落酋长'),warning('乘哒哒号到海滩后进入'),place('远古地洞'),note('首领：部落酋长'),
        place('荆棘虫谷'),note('首领：装甲独角仙')
      ],
      Dot18:[
        place('黑洞'),warning('戴上太空头盔进入'),place('发条星球'),note('首领：好奇号舰长'),game('捕捉成长剂')
      ]
    };
  })();
  const mapPoints=[['1','中央车站',275,311],['10','梦乡',133,156],['2','BOX乐园',453,250],['3','巴拉布城西',661,302],['4','巴拉布城东',806,312],['5','妞妞小庄',660,468],['6','吐哈拉沙漠',372,469],['dinosaur','恐龙岛',587,95],['9','昆塔山洞',640,75],['8','马里亚纳',811,89],['7','干巴巴湿地',122,334],['lightyear','不死光年',345,152],['deepSea','深蓝海底',893,133],['boxSchool','盒子校园',807,389],['illusionSwamp','迷幻沼泽',145,409],['gravelDesert','砂砾荒漠',366,531],['jurassicForest','侏罗森林',547,55],['blackHole','黑洞',69,210]];
  function finishMapJourney(result){
    if(['preload-error','timeout','ready-error'].includes(result.reason))modal('系统提示','场景加载失败，请稍后再试。');
    else if(result.reason!=='pagehide')$('#openMap').focus();
  }
  // 10007 is a gift at the physical display, not a product. The quay
  // has its own rental form. Navigation may focus either stand, never click it.
  const phantomGear={room:'bank',spot:'phantomKiosk',ids:['10181','10111','meiying_b','10190','10273'],name:'魅影'};
  function onPhantom(){
    const id=profile.outfit?.hat;
    return phantomGear.ids.includes(id)&&profile.inventory?.caps?.some(row=>row[0]===id&&(id!=='10190'||row[4]==='envoy-whistle-v1')&&
      (id!=='10273'||row[4]==='envoy-purple-v1'))===true;
  }
  const travelGear={
    space:{room:'mall',spot:'getSpaceCap',ids:['space','10007'],name:'太空头盔',place:'巴拉布城西 · 盒子商城左侧的圆展台'},
    shark:{room:'matou',spot:'getSharkCap',ids:['shark','10033'],name:'鲨鱼帽',place:'巴拉布城东 · 码头的鲨鱼帽出租处'}
  };
  function ownsGear(gear){
    return window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>Array.isArray(row)&&gear.ids.includes(String(row[0])));
  }
  function showGear(gear,bag){
    if(npcPageHidden||window.BoxTravel?.active||window.BoxScenes?.loading)return;
    if(bag){
      if(!ownsGear(gear))return modal('系统提示','装备已变化，请重新打开背包确认。');
      handbookAction('inventory');
      const here=npcSyncIdentity(),generation=npcGeneration;
      return Promise.resolve().then(()=>{
        if(!npcPageHidden&&npcSameContext(here,npcSyncIdentity())&&generation===npcGeneration)
          window.BoxInventory?.locateHat?.(gear.ids);
      });
    }
    const denied=mapPermission(gear.room);
    if(denied)return modal('系统提示',denied);
    closeAll();stop();
    return topTrip(gear.room,()=>{
      const stand=document.getElementById(gear.spot);
      stand?.focus?.({preventScroll:true});
    });
  }
  function gearPrompt(gear,title,lead,receipt=false){
    const here=npcSyncIdentity(),identity=npcIdentityEpoch,generation=npcGeneration,epoch=frameEpoch;
    const bag=!!ownsGear(gear);
    if(receipt&&!bag)return modal(title,lead);
    const text=receipt?lead:bag?lead+'\n背包里已有'+gear.name+'，要去找出来吗？':
      lead+'\n'+gear.place+(gear===travelGear.space?'可免费领取。':'可以租借。');
    return modal(title,text,[receipt?'知道了':'取消',bag?'去背包':'去看看']).then(go=>{
      if(!go||npcPageHidden||!npcSameContext(here,npcSyncIdentity())||identity!==npcIdentityEpoch||
         generation!==npcGeneration||epoch!==frameEpoch)return;
      return showGear(gear,bag);
    });
  }
  function guideTravel(id,denied){
    if(scene!=='dada'&&scene!=='divingroom'){
      if(id==='dinosaur'&&ownsGear(phantomGear))return gearPrompt(phantomGear,'系统提示',denied);
      if(id==='10'||id==='blackHole')return gearPrompt(travelGear.space,'系统提示',
        '戴上太空头盔才能去'+(id==='10'?'梦乡':'黑洞')+'哦！');
      if(id==='8'||id==='deepSea')return gearPrompt(travelGear.shark,'系统提示',
        '去'+(id==='8'?'马里亚纳':'深蓝海底')+'前要戴上鲨鱼帽！');
    }
    return modal('系统提示',denied);
  }
  function mapPermission(id){
    if(id==='mosNest'&&scene!=='ditch'&&scene!=='volcano'&&!/^mos(?:0[1-9]|1[0-2])$/.test(scene))return '请从火焰山或土鱼沟的巢穴路牌进入。';
    if(/^mos(?:0[1-9]|1[0-2])$/.test(id)&&scene!=='mosNest')return '请先从火焰山或土鱼沟进巢穴，再选洞号。';
    if(id==='leitai'&&scene!=='midao'&&scene!=='meditationRoom')return '请从密道红旗或隐卫道场右下角进入擂台。';
    if(id==='dragonTent'||id==='tigerTent')return '请从盒子广场进入龙虎帐篷！';
    if(scene==='divingroom')return '想要离开，得先点右侧的舱门退房哦！';
    if(scene==='dada')return '船上危险！不能使用地图！';
    const hat=String(profile.outfit?.hat||profile.hat||'default');
    if((id==='10'||id==='blackHole')&&!['space','10007'].includes(hat))return '戴上太空头盔才能去'+(id==='10'?'梦乡':'黑洞')+'哦，请去城西盒子商城左侧展台领取！';
    if(id==='dinosaur'&&!onPhantom())return '去城东码头乘哒哒号，或用密使灵哨、城东银行兑换的魅影直飞恐龙岛！';
    if(id==='jurassicForest'&&!['beach','dinosaur','stonehenge','forest','tribe','mouth'].includes(scene))return '请从码头乘哒哒号到恐龙岛，再从海滩进入侏罗森林。';
    if((id==='8'||id==='deepSea')&&!['shark','10033'].includes(hat))return '鲨鱼出没，危险！请戴上码头租借的“鲨鱼帽”进入！';
    return '';
  }
  function travelTo(id,{beforeCommit,onReady,onCancel,sightseeing=false}={}){
    if(window.BoxTravel?.active)return false;
    if(scene===id){modal('系统提示','已经在'+window.BoxScenes.name+'了！不用转换场景。');return false;}
    const denied=mapPermission(id);
    if(denied){guideTravel(id,denied);return false;}
    clearMapPreview();
    if(!window.BoxTravel||scene!=='1'&&!sightseeing&&id!=='dinosaur'){
      if(!onCancel||!window.BoxScenes?.navigate)return window.BoxScenes?.load(id,beforeCommit||onReady?{beforeCommit,onReady}:undefined);
      // 随身携带的信件草稿只属于这次明确点击的行程。载入取消时交还原窗口。
      window.BoxScenes.navigate(id,{beforeCommit,onReady}).then(ok=>{if(!ok)onCancel();},onCancel);
      return true;
    }
    const context=npcSyncIdentity(),identityEpoch=npcIdentityEpoch;
    return window.BoxTravel.travel(id,{origin:scene,commit:()=>{const current=npcSyncIdentity();if(npcPageHidden||identityEpoch!==npcIdentityEpoch||!npcSameContext(context,current))return false;const error=mapPermission(id);if(error){guideTravel(id,error);return false;}if(beforeCommit?.()===false)return false;return window.BoxScenes.load(id,{immediate:true});},onStart:()=>{closeAll();stop();$('#sceneTooltip')?.remove();document.body.style.cursor='';},onFinish:result=>{
      finishMapJourney(result);
      if(result.committed&&!npcPageHidden&&identityEpoch===npcIdentityEpoch&&scene===id)onReady?.();
      else if(!result.committed&&!npcPageHidden&&identityEpoch===npcIdentityEpoch&&result.reason!=='pagehide')onCancel?.();
    }});
  }
  function clearMapPreview(){
    $('#worldMapPreview')?.remove();$$('.worldMapDot').forEach(dot=>dot.removeAttribute('aria-describedby'));
  }
  function showMapPreview(dot){
    if(!visible($('#worldMap'))||window.BoxTravel?.active)return;
    clearMapPreview();
    const rows=mapPreviews[dot.id];if(!rows)return;
    const preview=document.createElement('div');preview.id='worldMapPreview';preview.className='mapTooltip';preview.setAttribute('role','tooltip');
    for(const row of rows){const line=document.createElement('div');line.className=row.class;for(const entry of row.spans){const span=document.createElement('span');span.className=entry.class;span.textContent=entry.text;line.append(span);}preview.append(line);}
    $('#worldMap').append(preview);dot.setAttribute('aria-describedby',preview.id);
    const dotStyle=getComputedStyle(dot),x=parseFloat(dotStyle.left),right=x>512;
    const width=preview.offsetWidth,height=preview.offsetHeight;
    const left=right?x-width-24:x+dot.offsetWidth*1.5;
    preview.style.left=Math.max(60,Math.min(950-width,left))+'px';preview.style.top=Math.max(36,Math.min(555-height,315-height/2))+'px';
  }
  mapPoints.forEach(([id,name,x,y],i)=>{
    const b=document.createElement('div');b.className='worldMapDot';b.id='Dot'+(i+1);b.setAttribute('role','button');b.tabIndex=0;b.setAttribute('aria-label',name);
    b.addEventListener('pointerenter',()=>showMapPreview(b));b.addEventListener('pointerleave',()=>{if(document.activeElement!==b)clearMapPreview();});b.addEventListener('focus',()=>showMapPreview(b));b.addEventListener('blur',clearMapPreview);
    b.onclick=e=>{e.stopPropagation();clearMapPreview();travelTo(id);};
    b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)b.click();}};$('#worldMap').append(b);
  });
  function updateMapLabel(){const server=Number(profile.server),station=Number.isSafeInteger(server)&&server>=1&&server<=120?String(server).padStart(3,'0')+'号站台':'站台连接中';$('#worldMapName').textContent=station+' · 你在'+(window.BoxScenes?.name||'');window.BoxWorldAtlas?.refresh?.();}
  function updateMarker(){
    const groups=[['1','midao','towerHall','meditationRoom','newYearPlaza'],['10','peanutmine','peanutplanet','spaceStation'],['2','gamehall','raceTrack','snowMount'],['3','coffee2','coffee','mall','factory','baozipu'],['4','townHall','townHall2','mail','bank','matou','dada','book','paintingRoom','square','dragonTent','tigerTent'],['5','nongshe','ranch','shichang','home','homeEarly','farm','spiritRoom','spriteTrial','trialFire','trialWater','trialWood','trialThunder','trialCave','garage','cellRoom','mushroom1','garden1','bear1','strawberry1'],['6','boomzone','volcano','pyramid','oasis','termitarium'],['dinosaur','beach','stonehenge','tribe','forest','mouth'],['9','tang'],['8','ballRoom','colaShip','ditch','inn','divingroom'],['7','treeHouse']];
    const base=/^shichang(?:0[1-9]|[1-4]\d|50)$/.test(scene)?'shichang':window.BoxScenes?.scenes?.[scene]?.mirrorFrom||scene;
    const group=groups.find(ids=>ids.includes(base))?.[0]||base,i=mapPoints.findIndex(p=>p[0]===group);$$('.worldMapDot').forEach((d,n)=>d.classList.toggle('currentLoc',i===n));
  }
  function openWorldMap(){if(scene==='dada'||scene==='divingroom'){modal('系统提示',mapPermission('1'));return false;}window.BoxTeamCombat?.close();toggle('worldMap');updateMapLabel();updateMarker();return true;}
  $('#openMap').onclick=openWorldMap;
  $('#backpack').onclick=()=>{window.BoxTeamCombat?.close();toggle('backpackPic');$('#bpAvatar .box').innerHTML=front;paint();};
  $('#action').onclick=()=>{window.BoxTeamCombat?.close();hide('magicPanel');toggle('actionPanel')};
  $('#magicProps').onclick=()=>{
    window.BoxTeamCombat?.close();hide('actionPanel');
    if(window.BoxMagic){window.BoxMagic.toggle();return;}
    const panel=$('#magicPanel'),epoch=window.BoxOnline?.sceneEpoch;
    panel.textContent='正在打开魔法盒…';toggle('magicPanel');
    window.BoxOnline?.loadMagic?.().then(module=>{
      if(!module){panel.textContent='魔法盒加载失败，请稍后再试。';return;}
      if(epoch===window.BoxOnline?.sceneEpoch&&visible(panel))module.toggle();
    });
  };
  $('#openMaimai').onclick=()=>{window.BoxTeamCombat?.close();window.BoxSocial?.toggle();};$('#openChatRecord').onclick=()=>{window.BoxTeamCombat?.close();toggle('chatRecord');};
  const citizenButton=document.createElement('button');citizenButton.id='citizenProfile';citizenButton.type='button';citizenButton.setAttribute('aria-label','公民任务书');citizenButton.title='公民任务书';citizenButton.innerHTML='<span id="citizenLevel">Lv 1</span>';citizenButton.onclick=()=>{closeAll();window.BoxMissions?.open();};$('#menu').append(citizenButton);
  panels.forEach(id=>$$('#'+id+' .close').forEach(c=>{c.setAttribute('role','button');c.tabIndex=0;c.setAttribute('aria-label','关闭');c.onclick=e=>{e.stopPropagation();hide(id)};c.onkeydown=e=>{if(e.key==='Enter')c.click();};}));
  const transcript=[],chatRecords=[],chatIds=new Set();
  const privateCall=window.BoxPersonalCall?.composer?.(window,$('#saySomething'));
  function privateSpiritLine(value){
    if(typeof value!=='string')return false;
    const line=value.normalize('NFKC').replace(/[\s\p{Cc}\p{Cf}\uFE00-\uFE0F]/gu,'');
    return /精[灵靈][:∶꞉;]/u.test(line)||/^(?:精[灵靈])?(?:晚风|萤火|星砂|月光|雨滴|清泉)(?:带路|闪闪|敲门|出发|开花|转圈)$/u.test(line);
  }
  function send(text,typed=false){
    text=String(text||'');
    // Check the complete line, before normal chat trims or truncates it.
    if(privateSpiritLine(text)||typed&&privateCall?.active){
      if(!typed)return false;
      $('#saySomething').value='';
      return privateCall?.handle(text)===true;
    }
    text=text.trim().slice(0,27);if(!text)return false;
    if(!window.BoxOnline?.sendChat(text))return false;
    $('#saySomething').value='';return true;
  }
  function receiveChat(packet){
    if(!packet||typeof packet.text!=='string'||privateSpiritLine(packet.text)||packet.id&&chatIds.has(packet.id))return;
    if(packet.id){chatIds.add(packet.id);if(chatIds.size>300)chatIds.delete(chatIds.values().next().value);}
    const text=packet.text.slice(0,120),li=document.createElement('li'),b=document.createElement('b'),list=$('#chatRecord ul');
    const room=window.BoxOnline?.room||{},record={id:packet.id??null,account:String(packet.account||''),server:packet.server??room.server??Number(profile.server),scene:packet.scene??room.scene??scene,owner:String(packet.owner??room.owner??''),node:li};
    if(record.id!==null)li.dataset.messageId=String(record.id);li.dataset.account=record.account;li.dataset.server=String(record.server);li.dataset.scene=record.scene;li.dataset.owner=record.owner;
    b.textContent=String(packet.name||packet.account||'盒子')+'：';li.append(b,document.createTextNode(text));
    if(record.id&&record.account!==String(profile.account)&&window.BoxSocial?.openChatReport){
      const action=document.createElement('button'),viewer=String(profile.account),name=String(packet.name||record.account);
      action.type='button';action.className='social-chat-report';action.textContent='举报';
      action.setAttribute('aria-label','举报 '+name+' 的这条发言');
      action.onclick=event=>{
        event.stopPropagation();
        if(viewer===String(profile.account)&&chatRecords.includes(record))
          window.BoxSocial.openChatReport({account:record.account,id:record.id,name,text});
      };
      li.append(action);
    }
    list.append(li);transcript.push(text);chatRecords.push(record);if(transcript.length>200){transcript.shift();chatRecords.shift();list.firstElementChild?.remove();}list.scrollTop=99999;
    if(String(packet.account)===String(profile.account)){$('#move .msg span').textContent=text;const msg=$('#move .msg');msg.dataset.messageId=record.id===null?'':String(record.id);msg.style.display='block';clearTimeout(bubbleTimer);bubbleTimer=setTimeout(()=>$('#move .msg').style.display='none',6000);}
    window.BoxTheater?.receiveChat?.(packet);
  }
  window.addEventListener('box:chat-retracted',event=>{
    const packet=event.detail;if(!packet||typeof packet.id!=='string'||!packet.id||typeof packet.account!=='string'||!Number.isInteger(packet.server)||typeof packet.scene!=='string'||typeof packet.owner!=='string')return;
    let removed=false;for(let index=chatRecords.length-1;index>=0;index--){const record=chatRecords[index];if(record.id!==packet.id||record.account!==packet.account||record.server!==packet.server||record.scene!==packet.scene||record.owner!==packet.owner)continue;record.node.remove();chatRecords.splice(index,1);transcript.splice(index,1);removed=true;}
    const msg=$('#move .msg');if(removed&&packet.account===String(profile.account)&&msg.dataset.messageId===packet.id){clearTimeout(bubbleTimer);msg.style.display='none';msg.dataset.messageId='';}
  });
  $('#submitMsg').onclick=()=>send($('#saySomething').value,true);
  $('#saySomething').onkeydown=e=>{
    if(e.key!=='Enter'||e.isComposing||e.keyCode===229||e.repeat)return;
    e.preventDefault();send(e.target.value,true);
  };

  // config.xml <chat>. SafeChatPopModule stacks the first group at the
  // bottom, with a second column of phrases and a 28px pitch.
  const chatGroups=[
    ["三国","不求同年同月同时注册，但求同年同月同时登陆！","放马过来吧，俺怎会输给你这般小将！","大侠饶命，小的甘拜下风！"],
    ["打招呼","大家好！","Hello！","你在干什么？","有什么好玩的吗？","新年快乐、红包拿来！","我来给你拜年啦！"],
    ["我回答","不行！","对不起！","好的！","OK！","不太好吧！","谢谢你！"],
    ["太棒了","哇，太棒了！","真酷，真酷！","加油！","你太厉害啦！"],
    ["说再见","886！","我走啦！","马上回来！","下次见！"],
    ["找朋友","敬个礼，握握手，你是我的好朋友！","加我为好友吧！","做我的朋友吧！","跟我来吧！"],
    ["玩游戏","一起玩游戏吧！","什么游戏？","怎么玩的？","我等你！"],
    ["BOX语","来我家做客吧！","我是盒子超人！","有人需要帮助吗？"]
  ];
  const quickButton=$('#shortcut');
  let quick=null;
  function closeQuick(focus=false){
    if(!quick)return;
    quick.remove();quick=null;
    quickButton.setAttribute('aria-expanded','false');
    if(focus)quickButton.focus({preventScroll:true});
  }
  function openQuick(){
    if(quick){closeQuick(true);return;}
    hide('actionPanel');hide('chatRecord');hide('magicPanel');
    const online=window.BoxOnline,epoch=online?.sceneEpoch,here=scene,station=profile.server;
    const panel=quick=document.createElement('div'),tabs=document.createElement('div');
    const items=document.createElement('div'),status=document.createElement('div');
    let selected=-1;
    panel.id='quickChat';panel.setAttribute('role','group');panel.setAttribute('aria-label','快捷聊天选句');
    items.id='quickPhrases';items.setAttribute('role','group');
    status.setAttribute('role','status');status.hidden=true;
    panel.append(tabs,items,status);$('#menu').append(panel);
    function choice(label,click){
      const b=document.createElement('button');
      b.type='button';b.textContent=label;b.onclick=click;
      return b;
    }
    function speak(text,index){
      if(quick!==panel||index!==selected)return;
      if(online!==window.BoxOnline||epoch!==online?.sceneEpoch||scene!==here||
          station!==profile.server||profile.account!==window.BoxAPI.getProfile()?.account){
        closeQuick();return;
      }
      // As in the original, a shortcut posts directly to the room, not
      // via the draft editor. Only a real server echo goes to the log.
      if(online?.ready&&online.room?.server===station&&online.room.scene===here&&online.sendChat(text)){
        closeQuick(true);return;
      }
      status.textContent='还没连上当前场景，消息未发送。';status.hidden=false;
    }
    function choose(i){
      if(quick!==panel||selected===i)return;
      selected=i;
      const [name,...phrases]=chatGroups[i];
      for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.textContent===name));
      items.setAttribute('aria-label',name+'常用语');
      items.replaceChildren(...phrases.map(text=>choice(text,()=>speak(text,i))));
      items.style.top=Math.min(chatGroups.length-phrases.length,chatGroups.length-1-i)*28+'px';
      status.hidden=true;
    }
    for(let i=chatGroups.length-1;i>=0;i--){
      const b=choice(chatGroups[i][0],()=>choose(i));
      b.setAttribute('aria-controls',items.id);
      b.onpointerenter=e=>{if(e.pointerType==='mouse')choose(i);};
      b.onfocus=()=>choose(i);tabs.append(b);
    }
    const selectedButton=()=>tabs.children[chatGroups.length-1-selected];
    panel.onkeydown=e=>{
      e.stopPropagation();
      if(e.key==='Escape'){e.preventDefault();closeQuick(true);return;}
      if(!['ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].includes(e.key))return;
      e.preventDefault();
      const active=document.activeElement,inItems=items.contains(active);
      const list=[...(inItems?items:tabs).children],i=list.indexOf(active);
      const next=e.key==='ArrowRight'?items.children[0]:e.key==='ArrowLeft'?selectedButton():
        list[(i+list.length+(e.key==='ArrowUp'?-1:1))%list.length];
      next.focus({preventScroll:true});
    };
    panel.onpointerleave=e=>{
      if(e.pointerType==='mouse'&&quick===panel&&e.relatedTarget!==quickButton)closeQuick();
    };
    quickButton.setAttribute('aria-expanded','true');
    choose(1);selectedButton().focus({preventScroll:true});
  }
  quickButton.onclick=openQuick;
  $('#myBread').onclick=()=>{
    stop();openFrame('canvas/moodnote/index.html?v=video-776#mine','我的面包机');
  };
  // Only the active composer can request a copy after its explicit
  // "带入聊天草稿" action. Never send chat text through a URL or storage.
  function breadDraft(frame,account){
    if(!frame||frame!==$('#game2 iframe')?.contentWindow||
        framePath()!=='canvas/moodnote/index.html?v=video-776#mine'||
        account!==profile.account||account!==window.BoxAPI.getProfile()?.account)return '';
    const value=$('#saySomething').value;
    return privateCall?.active||privateSpiritLine(value)?'':value.trim();
  }
  function outsideQuick(e){
    if(quick&&e.target!==quickButton&&!quick.contains(e.target))closeQuick();
  }
  document.addEventListener('pointerdown',outsideQuick,true);
  document.addEventListener('focusin',outsideQuick,true);
  for(const name of ['pagehide','box:logout','box:scenechanged'])
    window.addEventListener(name,()=>closeQuick());
  $('#actionGreet').onclick=()=>{stop();window.BoxAvatarActions?.greet(player,profile.skin);hide('actionPanel');window.BoxOnline?.action('greet');};
  $('#actionDance').onclick=()=>{stop();window.BoxAvatarActions?.dance(player,profile.skin);hide('actionPanel');window.BoxOnline?.action('dance');};
  const sitDirections=[6,7,0,5,null,1,4,3,2];
  function sitDown(dir){
    stop();face(dir);window.BoxAvatarActions?.sit(player,profile.skin,dir);hide('actionPanel');window.BoxOnline?.action('sit');
  }
  $$('.actionSit').forEach((b,i)=>{b.setAttribute('aria-label',sitDirections[i]===null?'按当前朝向坐下':'朝向'+(i+1)+'坐下');b.onclick=()=>sitDown(sitDirections[i]??Number(player.dataset.dir??3));});
  $$('.actionEmoji').forEach((b,i)=>{b.setAttribute('aria-label','表情'+(i+1));b.onclick=()=>{const box=$('#move .emojiBox');box.style.backgroundImage=b.style.backgroundImage;box.style.display='block';hide('actionPanel');window.BoxOnline?.action('emoji',i+1);clearTimeout(emojiTimer);emojiTimer=setTimeout(()=>box.style.display='none',4500);};});
  function preventArtworkDrag(e){
    if(e.target.closest?.('img')&&!e.target.closest('input,textarea,[contenteditable]:not([contenteditable="false"])'))e.preventDefault();
  }
  $('#mapContainer').addEventListener('dragstart',preventArtworkDrag);
  $('#menu').addEventListener('dragstart',preventArtworkDrag);
  $('#mapContainer').addEventListener('click',e=>{
    if(e.target.closest('#topBar,#barImg,#worldMap,#backpackPic,#maimai,#news,#dialog,#game2,#companionLayer,#appearanceLayer,#sceneCompanions,#farmLayer,#farmModal,#farmGuideLayer,#farmDeliveryLayer,#homeLayer,#homeGiftLayer,#homeFurniture,#missionLayer,#professionsLayer,#dreamLayer,#dreamGarden,#garageGrowthLayer,#garagePKLayer,#garageWorkshopLayer,#fleaMarketLayer,#miningLayer,#teamsLayer,#homeWelcomeLayer,#theaterLayer,#stationInteractionsLayer,#handbookLayer,#libraryLayer,#postalLayer,#oathLayer,#timedEventsLayer,#knowledgeLayer,#teamCombatLayer,#localWorldBattles,.social-menu,#socialVisitBanner,.door,.flag,.scene-hotspot,.scene-extra,#move'))return;
    if(window.BoxFarm?.handleStageClick?.(e))return;
    hide('actionPanel');hide('magicPanel');moveTo(e.clientX-25,e.clientY-65);
  });
  document.addEventListener('keydown',e=>{if(feedbackSheet){if(e.key==='Escape')closeFeedback();return;}if(window.BoxWorldAtlas?.busy)return;if(window.BoxFarm?.handleKeydown?.(e))return;if(npcKeydown(e))return;if(e.key==='Escape'){closeAll();return;}if(window.BoxParty?.visible||window.BoxFleaMarket?.visible||window.BoxGarageWorkshop?.visible||window.BoxGaragePK?.visible||window.BoxSpiritChat?.visible||window.BoxStationInteractions?.visible||window.BoxOasisFinds?.visible||window.BoxBirth?.visible||window.BoxCraft?.visible||window.BoxHomeVisitors?.visible||window.BoxCinema?.visible||window.BoxCinema?.menuVisible||window.BoxSpiritLearning?.visible||window.BoxFarmFlip?.visible||window.BoxTimedEvents?.visible||window.BoxKnowledge?.visible||window.BoxOath?.visible||window.BoxLibrary?.visible||window.BoxPost?.visible||window.BoxFarmGuide?.visible||window.BoxFarmDelivery?.visible)return;if(window.BoxTeamCombat?.visible||document.getElementById('stonehengeCampPanel')||e.target.matches('input,textarea')||e.target.closest('#companionLayer,#appearanceLayer,#sceneCompanions,#game2,#farmLayer,#farmModal,#farmGuideLayer,#farmDeliveryLayer,#homeLayer,#homeGiftLayer,#homeFurniture,#missionLayer,#professionsLayer,#dreamLayer,#dreamGarden,#garageGrowthLayer,#garagePKLayer,#garageWorkshopLayer,#fleaMarketLayer,#miningLayer,#teamsLayer,#homeWelcomeLayer,#theaterLayer,#stationInteractionsLayer,#handbookLayer,#libraryLayer,#postalLayer,#oathLayer,#timedEventsLayer,#knowledgeLayer,#teamCombatLayer,.social-menu,#socialVisitBanner'))return;const steps={ArrowUp:[0,-40],ArrowDown:[0,40],ArrowLeft:[-40,0],ArrowRight:[40,0],w:[0,-40],s:[0,40],a:[-40,0],d:[40,0]};if(steps[e.key]){e.preventDefault();const [x,y]=steps[e.key];moveTo(parseFloat(getComputedStyle(player).left)+x,parseFloat(getComputedStyle(player).top)+y);}});
  let frameEpoch=0,yinweiOpening=null,journeyReturn=null;
  function closeFrame(){journeyReturn=null;closeFeedback();frameEpoch++;yinweiOpening?.cancel();const frame=$('#game2 iframe');const child=frame?.contentWindow;
    for(const name of ['BoxYinweiDuels','BoxAuthKunta','BoxDojo','BoxDojoTasks','BoxSparring','BoxRing','BoxTowerBattle','BoxExpedition',
      'BoxHunt','BoxCamp','BoxSaga','BoxBhcatch','BoxAlchemy','BoxOasis','BoxCharge',
      'BoxDreamWar','BoxDuelBlocks','BoxOtter','BoxMoonRace','BoxBunKitchen','BoxDreamMonster','BoxCreativeCup','BoxWeekends','BoxWeekendDesk','BoxWeekendParty','BoxCoffeeQuiz','BoxBeauty','BoxOasisHatQuiz','BoxStationBuzz','BoxGuideDesk','BoxJurassic','BoxDragonContest','BoxDaily','BoxYardErrands','BoxSceneCounter','BoxLemonHats','BoxWaterMirror','BoxDuty','BoxTreasure','AG'])child?.[name]?.close?.();
    window.BoxAudio?.leaveGame();hide('game2');frame?.remove();}
  function openFrame(url,title){foldFieldInvite();closeAll();closeFrame();window.BoxSocial?.dismissTowerLevel?.();const f=document.createElement('iframe');f.src=url;f.title=title;$('#game2').prepend(f);window.BoxAudio?.enterGame(url,{frame:f});$('#game2 .close').classList.toggle('mallClose',url.split('#')[0]==='canvas/mall/mall.html');$('#game2 .close').style.display=url.includes('guide.html')||url.includes('/atm/')||url.startsWith('canvas/moodnote/index.html')||url.split('?')[0].endsWith('/training.html')||url.split('?')[0].endsWith('/sparring.html')||url.split('?')[0].endsWith('/records.html')||url.split('?')[0].endsWith('/expedition.html')||url.split('#')[0].endsWith('/kunta.html?view=bag')?'none':'block';show('game2');}
  function openYinweiFrame(url,title,target=scene){
    yinweiOpening?.cancel();const identity=window.BoxAPI.getProfile(),account=String(identity?.account||''),server=identity?.server,epoch=frameEpoch;
    let done=false,reading=false,timer,resolve;const promise=new Promise(value=>resolve=value),events=['box:online-count','box:profile','box:scenechanged','box:logout','pagehide'];
    const current=()=>!done&&frameEpoch===epoch&&String(window.BoxAPI.getProfile()?.account||'')===account&&window.BoxAPI.getProfile()?.server===server&&scene===target&&window.BoxScenes?.current===target;
    const joined=()=>window.BoxOnline?.ready&&window.BoxOnline.room?.scene===target&&window.BoxOnline.room?.server===server;
    function finish(value){if(done)return;done=true;clearTimeout(timer);events.forEach(type=>window.removeEventListener(type,check));if(yinweiOpening===ticket)yinweiOpening=null;resolve(value);}
    const ticket={cancel:()=>finish(false)};yinweiOpening=ticket;
    async function check(event){
      if(event?.type==='box:logout'||event?.type==='pagehide'||!current()){finish(false);return;}if(reading||!joined())return;reading=true;
      try{
        // Artwork readiness is not a saved location. A matching authenticated
        // presence precedes this canonical read; never synthesize profile.scene.
        const data=await window.BoxAPI.request('/api/session',{adoptProfile:false});if(!current()||!joined()){finish(false);return;}
        const saved=data?.profile;if(!saved||String(saved.account)!==account||saved.server!==server||saved.scene!==target||!Number.isSafeInteger(saved.revision))throw Error('场景位置尚未同步，请稍后重新打开'+title);
        const canonical=window.BoxAPI.adopt(saved);if(!current()||canonical?.scene!==target){finish(false);return;}
        finish(true);openFrame(url,title);
      }catch(error){const relevant=current();finish(false);if(relevant)reportError(error);}
    }
    events.forEach(type=>window.addEventListener(type,check));timer=setTimeout(()=>{const relevant=current();finish(false);if(relevant)modal('系统提示','场景连接尚未确认，请稍后重新打开'+title+'。');},5000);check();return promise;
  }
  // 从宝典、任务卡或通讯手册打开的下一页，玩家主动退出时才返回。
  // 换号、换场、切换别的窗口、断线均不重开。
  function leaveGameFrame(){
    const back=journeyReturn,current=$('#game2 iframe');
    if(current?.getAttribute('src')==='canvas/creative-cup.html?v=video-777'&&
       current.contentWindow?.BoxCreativeCup?.mayClose?.()===false)return;
    closeFrame();
    if(!back||current!==back.frame||npcPageHidden||window.BoxScenes?.loading||window.BoxTravel?.active)return;
    const actor=npcSyncIdentity(),room=window.BoxOnline?.room;
    if(back.identity===npcIdentityEpoch&&npcSameContext(back.actor,actor)&&actor.scene===scene&&
      window.BoxOnline?.ready&&room?.server===actor.server&&room.scene===scene)return back.mini?openMiniRanks(back.mini):back.press?openReporters('album'):back.sprint?openSprint():openFlag();
  }
  for(const type of ['box:scenechanged','box:logout','pagehide'])window.addEventListener(type,()=>{journeyReturn=null;});
  $('#game2 .close').onclick=leaveGameFrame;$('#game2 .close').setAttribute('role','button');$('#game2 .close').setAttribute('aria-label','关闭小游戏');
  // 只在湿地空闲时展示邀请，不顶掉已打开的小游戏或强制换图。
  let fieldInvite=null;
  function foldFieldInvite(){
    if(!fieldInvite)return;
    clearTimeout(fieldInvite.timer);fieldInvite.el.remove();fieldInvite=null;
  }
  function fieldHere(ticket){
    const p=window.BoxAPI.getProfile(),net=window.BoxOnline;
    return !npcPageHidden&&p?.account===ticket.account&&p.server===ticket.server&&p.scene==='7'&&
      scene==='7'&&window.BoxScenes?.current==='7'&&net?.ready&&net.room.scene==='7'&&net.room.server===p.server&&
      net.sceneEpoch===ticket.epoch&&!$('#game2 iframe')&&!window.BoxTravel?.active;
  }
  window.addEventListener('box:soccer',e=>{
    if(e.detail?.event!=='sc:invite')return;
    const d=e.detail.data,p=window.BoxAPI.getProfile();
    if(!d||!/^[0-9a-f-]{36}$/.test(d.id)||!/^\d{4}$/.test(d.num)||typeof d.name!=='string')return;
    const ticket={account:p?.account,server:e.detail.server,epoch:window.BoxOnline?.sceneEpoch};
    if(!fieldHere(ticket))return;
    foldFieldInvite();fieldInvite=ticket;
    const el=ticket.el=document.createElement('aside');el.className='soccer-invite';el.setAttribute('aria-label','湿地球场邀请');
    const title=document.createElement('strong');title.textContent=d.name+' 邀你到 '+d.num+' 号球场踢球';
    const go=document.createElement('button'),back=document.createElement('button');
    go.type=back.type='button';go.textContent='去球场';back.textContent='这次不了';
    go.onclick=()=>{
      if(fieldInvite!==ticket)return;
      foldFieldInvite();
      if(!fieldHere(ticket))return;
      stop();openYinweiFrame('canvas/soccer/index.html?v=video-208#invite='+d.id,'多人足球','7');
    };
    back.onclick=()=>{if(fieldInvite===ticket)foldFieldInvite();};
    el.append(title,go,back);document.body.append(el);
    ticket.timer=setTimeout(()=>{if(fieldInvite===ticket)foldFieldInvite();},30000);
  });
  for(const type of ['box:scenechanged','box:profile','box:online-count','box:logout','pagehide']){
    window.addEventListener(type,()=>{
      if(fieldInvite&&(type==='pagehide'||type==='box:logout'||!fieldHere(fieldInvite)))foldFieldInvite();
    });
  }
  const lessonPage='canvas/yinwei/index.html?view=lessons';
  const lessonTrips={
    guard:['midao'],tower:['towerHall'],
    basics:['meditationRoom','kunta.html#practice','道场修炼'],
    friends:['meditationRoom','index.html?view=duels&combatMode=kunta','好友对战'],
    upgrade:['tower1F','trainer.html','小强训练师'],
    items:['meditationRoom','training.html?view=pack','道场行囊'],
    combine:['meditationRoom','kunta.html?view=bag#forge','隐卫法宝合成']
  };
  const sagaPage='canvas/yinwei/saga.html?v=video-233',strawPage='canvas/yinwei/straw.html?v=video-231';
  const sagaNpcs={ranch:'xiaoniu',midao:'ironGuard','1':'stationMaster',oasis:'momoOasis'};
  const sagaTrips={
    ranch:['ranch'],midao:['midao'],'1':['1'],desert:['6'],pier:['matou'],quay:['matou'],rain:['7'],
    oasis:['oasis'],sand:['oasis'],volcano:['volcano'],
    sparring:['meditationRoom','sparring.html','道场切磋'],duels:lessonTrips.friends
  };
  function leaveLesson(key,source,saga=false){
    const file=framePath(),fromClub=file===lessonPage+'#club';
    const guide=saga&&file===sagaPage+'&guide=1',pier=saga&&file===strawPage;
    const task=!saga&&file==='canvas/yinwei/tasks.html?v=video-625'&&scene==='meditationRoom'&&journeyActor(source);
    const expected=saga?(guide||pier||file===sagaPage):(fromClub||file===lessonPage||task);
    if(!expected)return;
    const here=npcSyncIdentity(),identity=npcIdentityEpoch;
    if(npcPageHidden||here.scene!==scene||here.scene!==source?.scene||
      here.account!==source.account||here.server!==source.server)return;
    if(key==='book'&&fromClub){closeFrame();return openKuntaClub();}
    if(saga&&(pier?scene!=='matou'||key!=='1':guide?mapPermission('midao'):!Object.hasOwn(sagaNpcs,scene)))return;
    if(saga&&key==='friends'){closeFrame();return window.BoxSocial?.toggle();}
    if(guide&&key==='bird'&&scene==='forest'){closeFrame();return openIsland('bird','丛林捕鸟');}
    const trips=task?{guard:lessonTrips.guard,basics:lessonTrips.basics,tower:lessonTrips.tower,
      drum:['meditationRoom','training.html','隐卫训练']}:saga?sagaTrips:lessonTrips;
    if(!Object.hasOwn(trips,key))return;
    const [to,path,title]=trips[key],denied=mapPermission(to);
    if(denied)return modal(task?'隐卫任务':saga?'三国体验任务':'昆塔秘籍',denied);
    closeFrame();
    const epoch=frameEpoch;
    const valid=()=>!npcPageHidden&&frameEpoch===epoch&&npcSyncIdentity().account===here.account&&npcIdentityEpoch===identity;
    const ready=()=>{
      if(!valid()||scene!==to||window.BoxScenes?.current!==to)return;
      if(saga&&key==='rain')return openYinweiFrame('canvas/rainmaking/index.html','人工降雨',to);
      if(saga&&key==='sand')return openYinweiFrame('canvas/oasis/index.html?v=video-244#wind','风沙怪算术战',to);
      if(saga&&key==='pier')return document.getElementById('strawPier')?.click();
      if(saga&&Object.hasOwn(sagaNpcs,to))return document.getElementById(sagaNpcs[to])?.click();
      if(key==='guard')return document.getElementById('ironGuard')?.click();
      if(path)return openYinweiFrame('canvas/yinwei/'+path,title,to);
    };
    if(scene===to)return ready();
    return travelTo(to,{beforeCommit:()=>valid()&&npcSameContext(here,npcSyncIdentity()),onReady:ready});
  }
  const knowledgeBoardUrl='canvas/bulls/index.html?v=video-222';
  function openMoonTrail(){return openYinweiFrame(knowledgeBoardUrl+'#moon','万题寻兔');}
  function openKnowledgeBoard(){return openYinweiFrame(knowledgeBoardUrl,'牛盒榜');}
  const scoreboardUrl='canvas/scoreboard/index.html?v=video-712';
  const scoreTrips={
    catchbaozi:['baozipu','baozi2'],digTreasure:['snowMount','digTreasure'],
    mailhelper:['mail','mailhelper'],zuma:['pyramid','zuma'],antguard:['termitarium','antGuard'],
    supperzzle:['coffee2','peng'],jiaozi:['nongshe','jiaozihui']
  };
  const miniRanks=['catchbaozi','digTreasure','mailhelper','zuma','antguard','supperzzle'];
  const miniRankUrl=key=>scoreboardUrl+'#mini'+(key?'-'+key:'');
  const fromMiniRanks=file=>file===miniRankUrl()||miniRanks.some(key=>file===miniRankUrl(key));
  function openMiniRanks(key){
    stop();return openYinweiFrame(miniRankUrl(key),'小游戏风云榜',scene);
  }
  // 玩乐汇只派发已登记的游戏。榜单复用同一目的地，不能发任意场景或页面。
  const playTrips={
    ...scoreTrips,
    capmatching:['4','capmatching'],point24:['coffee','g24point'],
    sokoban:['gamehall','sokoban'],tetris:['gamehall','tetris'],
    draw:['coffee2','drawAndGuess'],gomoku:['coffee2','secretRoom'],puzzle:['gamehall','jigsaw'],
    soccer:['7','soccer'],tigerCat:['gamehall','tigerCat'],studio:['2','dreamFactory'],
    claw:['gamehall','clawMachine'],pinball:['gamehall','pinball'],frogjump:['7','frogJump2'],
    rain:['7','rainmaking'],oasis:['oasis','desertFight'],redRun:['newYearPlaza','redRun'],parking:['raceTrack','parkCar']
  };
  function playDestination(key){
    if(!Object.hasOwn(playTrips,key))return null;
    const [id]=playTrips[key],place=window.BoxScenes.scenes[id];
    return place?{id,name:place.name,art:window.BoxScenes.assetFor(id)}:null;
  }
  const sprintUrl='canvas/sprint/index.html?v=video-254';
  const sprintPrizes='canvas/sprint-prizes/index.html?v=video-254';
  const sprintTrips={digTreasure:playTrips.digTreasure,catchbaozi:playTrips.catchbaozi,
    tetris:playTrips.tetris,jiaozi:playTrips.jiaozi,rainmaking:playTrips.rain,zuma:playTrips.zuma};
  const fairUrl='canvas/festival/index.html?v=video-567',labaUrl='canvas/laba/index.html?v=video-550';
  const springMagicUrl='canvas/spring-magic/index.html?v=video-558';
  const springRoomUrl='canvas/spring-room/index.html?v=video-554';
  const lanternBookUrl='canvas/lantern-book/index.html?v=video-557';
  const springFortuneUrl='canvas/spring-fortune/index.html?v=video-563';
  const feastUrl='canvas/family-feast/index.html?v=video-567';
  const prepUrl='canvas/year-prep/index.html?v=video-551';
  function openNewYear(){
    stop();return openYinweiFrame(fairUrl+'#special','新年特辑','newYearPlaza');
  }
  const sprintFiveUrl='canvas/sprint-five/index.html?v=video-549';
  function openSprintFive(){
    if(npcSyncIdentity().teamId)return modal('急速前进⑤','请回到公共场景，再打开个人任务卡。');
    stop();return openYinweiFrame(sprintFiveUrl,'急速前进⑤个人赛',scene);
  }
  function openSprint(){
    const here=npcSyncIdentity();
    if(here.owner||here.teamId)return modal('急速前进 3','请先回到公共场景，再翻开任务卡。');
    stop();return openYinweiFrame(sprintUrl,'急速前进 3',scene);
  }
  const flagUrl='canvas/red-flag/index.html?v=video-238';
  const flagTrips={...scoreTrips,tetris:playTrips.tetris};
  async function openFlag(){
    const here=npcSyncIdentity(),denied=mapPermission('1');
    if(denied)return modal('红旗小卫士',denied);
    stop();
    if(here.owner||here.teamId){
      if(scene==='1')return modal('红旗小卫士','请等车站位置同步后重新打开。');
      const generation=npcGeneration,epoch=frameEpoch;
      const go=await modal('红旗小卫士','要离开这里，去中央车站看市长来信和寻旗进度吗？',['取消','去车站']);
      if(!go||!npcSameContext(here,npcSyncIdentity())||generation!==npcGeneration||epoch!==frameEpoch||window.BoxScenes?.loading)return;
      return topTrip('1',openFlag);
    }
    return openYinweiFrame(flagUrl,'红旗小卫士宝典',scene);
  }
  function gameTrip(key,target,fromEast,book='',fromTopic=''){
    const sprint=book==='sprint',flags=book==='flag';
    const allowed=sprint?sprintTrips:flags?flagTrips:fromEast?playTrips:scoreTrips;
    const source=sprint?sprintUrl:flags?flagUrl:fromEast?playhouseUrl:fromTopic||scoreboardUrl;
    if(npcPageHidden||window.BoxScenes?.loading||framePath()!==source||
      !Object.hasOwn(allowed,key)||fromEast&&scene!=='4')return;
    const here=npcSyncIdentity();
    if(here.scene!==scene||here.scene!==target?.scene||here.server!==target.server||here.account!==target.account)return;
    const [to,id]=allowed[key],denied=mapPermission(to);
    if(denied)return sprint?modal('急速前进 3',denied):undefined;
    closeFrame();stop();
    return topTrip(to,()=>{
      // 专项活动走与地图相同的入口，普通小游戏也必须等目标房间就绪。
      const ant=book==='mini'&&id==='antGuard';
      if(!ant&&!Object.hasOwn(games,id))return window.onSceneHotspot(id);
      const [title,path]=ant?['灭蚁小卫士','antguard']:games[id];
      const suffix=id==='g24point'?'?v=video-166':id==='soccer'?'?v=video-208':'';
      const url='canvas/'+path+(path.includes('.html')?'':'/index.html')+suffix;
      const epoch=frameEpoch,identity=npcIdentityEpoch,ready=openYinweiFrame(url,title,to);
      if(book)ready.then(opened=>{
        const frame=$('#game2 iframe'),actor=npcSyncIdentity();
        if(opened&&frame&&frameEpoch===epoch+1&&identity===npcIdentityEpoch&&actor.account===here.account&&actor.server===here.server&&actor.scene===to)
          journeyReturn={frame,actor,identity:npcIdentityEpoch,sprint,mini:book==='mini'?key:null};
      });
      return ready;
    });
  }
  // Joining a room restores the canonical spawn point. A walk started before
  // that packet is cancelled by selfPosition. Wait only for this exact visit,
  // and never restore an old route over a player's next command.
  async function journeyDoor(area,id){
    const net=window.BoxOnline,actor=npcSyncIdentity(),identity=npcIdentityEpoch;
    const epoch=frameEpoch,join=net?.sceneEpoch,door=document.getElementById(id);
    if(!door||door.hidden||scene!==area||actor.scene!==area||actor.owner||actor.teamId)return;
    let cancelled=false;
    const cancel=()=>{cancelled=true;};
    const current=()=>!cancelled&&!npcPageHidden&&frameEpoch===epoch&&npcSameContext(actor,npcSyncIdentity())&&
      npcIdentityEpoch===identity&&scene===area&&!window.BoxTravel?.active&&!window.BoxScenes?.loading&&
      net===window.BoxOnline&&net?.sceneEpoch===join&&door===document.getElementById(id)&&!door.hidden;
    const events=['pointerdown','keydown','box:scenechanged','box:logout','pagehide'];
    events.forEach(name=>window.addEventListener(name,cancel,true));
    try{
      if(net?.ensureSceneProfile)await net.ensureSceneProfile({isCurrent:current});
      if(current()&&net?.ready&&net.room?.scene===area&&net.room.server===actor.server)door.click();
    }catch{
      if(current())modal('路上提示','场景位置还未确认，等连接恢复后请直接点击场景里的入口。');
    }finally{events.forEach(name=>window.removeEventListener(name,cancel,true));}
  }
  // A travel command belongs to the player who opened that panel in this room.
  function journeyActor(target,allowVisit=false){
    const actor=npcSyncIdentity(),room=window.BoxOnline?.room;
    if(npcPageHidden||window.BoxScenes?.loading||scene!==actor.scene||!allowVisit&&(actor.owner||actor.teamId)||
       !window.BoxOnline?.ready||room?.scene!==scene||room.server!==actor.server||
       target?.account!==actor.account||target?.server!==actor.server||target?.scene!==scene)return null;
    return actor;
  }
  function followClue(row,v){
    if(!row||v!==row[0])return;
    const [,area,room,entry,spot]=row;
    closeFrame();stop();
    if(area==='10'&&mapPermission('10'))return guideTravel('10',mapPermission('10'));
    // Use the actual door to a sub-scene or walk to a visible object on the main map.
    if(scene===room||scene===area){
      const door=document.getElementById(scene===room?spot:entry);
      if(door&&!door.hidden)return door.click();
      return modal('夏日手册','这里的线索变了，请从剧情任务重新查看。');
    }
    return topTrip(area,()=>journeyDoor(area,area===room?spot:entry));
  }
  function towardMouth(){
    if(['dada','divingroom','mouth'].includes(scene))return;
    const door={4:'quay',beach:'dinosaur',stonehenge:'stonehengeO',tribe:'tribeO',
      dinosaur:['zztest','10110'].includes(window.BoxAPI.getProfile()?.outfit?.hat)?'forest':'avatarMachine',
      forest:'dragonMouth'}[scene];
    if(door)return journeyDoor(scene,door);
    if(scene==='matou')return document.getElementById('dada')?.focus();
    return topTrip('4',()=>journeyDoor('4','quay'));
  }
  const trialScenes=['','boxSchool','illusionSwamp','illusionSwamp','gravelDesert','boxSchool','deepSea',
    'gravelDesert','jurassicForest','blackHole','deepSea','illusionSwamp','gravelDesert','deepSea','jurassicForest'];
  const summerEggPage='canvas/summer-pets/index.html?v=video-510';
  const growthSeasonPage='canvas/summer-pets/growth.html?v=video-526';
  const retreatPage='canvas/summer-pets/retreat.html?v=video-585';
  const paradisePage='canvas/summer-pets/paradise.html?v=video-527';
  async function openParadise(){
    const who=npcSyncIdentity(),epoch=frameEpoch,identity=npcIdentityEpoch;
    stop();await window.BoxYard?.afterEntry?.();
    if(!npcPageHidden&&epoch===frameEpoch&&identity===npcIdentityEpoch&&npcSameContext(who,npcSyncIdentity())&&scene==='home')
      return openYinweiFrame(paradisePage,'吉祥仙境',scene);
  }
  const summerStarsPage='canvas/summer-stars/index.html?v=video-528';
  const treasurePage='canvas/summer-stars/treasure.html?v=video-516#';
  const treasureKinds=['goggles','bottles','ties','canes'];
  function openSummerStars(battle=false){
    const p=window.BoxAPI.getProfile();
    if(!p||p.visitTeamId||p.visitOwner&&p.visitOwner!==p.account)return;
    stop();return openYinweiFrame(summerStarsPage+(battle===true?'#battle':p.scene==='farm'?'#farm':''),'暑期活跃星',scene);
  }
  const achievementPage='canvas/achievements/index.html?v=video-799';
  function friendSparring(){
    const denied=mapPermission('meditationRoom');
    if(denied)return modal('挑战好友',denied);
    closeFrame();stop();
    return topTrip('meditationRoom',()=>openYinweiFrame('canvas/yinwei/sparring.html?tab=friends','挑战好友','meditationRoom'));
  }
  function toAchievementGoal(v,target,locate){
    if(!journeyActor(target)||![achievementPage,achievementPage+'#friends',achievementPage+'#friends2',achievementPage+'#friends3',achievementPage+'#friends4'].includes(framePath()))return;
    if(v==='friend-spar')return friendSparring();
    if(v==='challenge'||v==='challenge2'||v==='challenge3'||v==='challenge4'){closeFrame();return openMedals(v);}
    if(v==='local:big-palm'){
      const items=window.BoxAPI.getProfile()?.inventory?.items;
      if(Array.isArray(items)&&items.some(r=>Array.isArray(r)&&r[1]===v&&r[2]===3))return locate(v);
      return;
    }
    if(v==='pack'){
      const denied=mapPermission('meditationRoom');
      if(denied)return modal('成就达人',denied);
      closeFrame();stop();
      return topTrip('meditationRoom',()=>openYinweiFrame('canvas/yinwei/training.html?view=pack','道场行囊','meditationRoom'));
    }
    if(v==='summer'){closeFrame();return openSummerStars();}
    if(v==='trial'){closeFrame();return openMedals('trial');}
    if(v==='equipment'){
      closeFrame();return openYinweiFrame('canvas/yinwei/kunta.html?view=bag','隐卫背包',scene);
    }
    if((v==='10372'||v==='10373')&&ownsGear({ids:[v]})){closeFrame();return showGear({ids:[v]},true);}
    if(v==='dojo'||v==='guard'){
      closeFrame();stop();
      return v==='guard'?topTrip('midao',()=>document.getElementById('ironGuard')?.click()):topTrip('meditationRoom');
    }
    const match=/^trial-area-([1-9]|1[0-4])$/.exec(v);
    if(!match)return;
    const id=Number(match[1]),to=trialScenes[id];
    const open=()=>window.onSceneHotspot('expedition'+id,'勇者试炼',{scene:to,expedition:id});
    closeFrame();stop();
    if(scene===to)return open();
    const denied=mapPermission(to);
    if(denied){
      if(to==='jurassicForest'&&!['dada','divingroom'].includes(scene)){
        const here=npcSyncIdentity(),epoch=frameEpoch,generation=npcGeneration;
        return modal('恐龙岛试炼',denied,['稍后再去','去码头']).then(go=>{
          if(go&&!npcPageHidden&&generation===npcGeneration&&epoch===frameEpoch&&npcSameContext(here,npcSyncIdentity()))topTrip('matou');
        });
      }
      return guideTravel(to,denied);
    }
    return topTrip(to,open);
  }
  async function jurassicHere(){
    const net=window.BoxOnline,stamp=net?.sceneEpoch,room=scene;
    const here=()=>!npcPageHidden&&scene===room&&net?.ready&&net.sceneEpoch===stamp;
    if(!here()||!/^(?:[1-7]|matou|square|treeHouse|townHall)$/.test(room)||!window.BoxSceneLoading?.prepareJurassic)return;
    try{await window.BoxSceneLoading.prepareJurassic();}
    catch{
      if(here()&&room==='1'&&!framePath()&&await modal('寻找侏罗纪','夏令营路牌没有载入。',['稍后','重试'])&&here())return jurassicHere();
      return;
    }
    if(here())window.BoxJurassicPlaces.mount();
  }
  window.addEventListener('box:room-ready',jurassicHere);
  let dreamLoading=false;
  async function dreamHere(){
    const d=window.BoxAPI.getProfile()?.dreamMonster;
    if(!d||dreamLoading||window.BoxDreamPlaces||!window.BoxOnline?.ready||
       !(d.step===3&&/^[24567]$/.test(scene)||d.step===5&&scene==='10'))return;
    dreamLoading=true;
    const who=npcSyncIdentity();
    try{
      await window.BoxSceneLoading.prepareDream();
      if(!npcPageHidden)window.BoxDreamPlaces.mount();
    }catch{
      const here=()=>!npcPageHidden&&!framePath()&&window.BoxOnline?.ready&&npcSameContext(who,npcSyncIdentity())&&window.BoxAPI.getProfile()?.dreamMonster?.step===d.step;
      if(here()&&await modal('梦乡惊现怪兽','场景线索未载入，请重试或刷新页面。',['稍后','重试'])&&here())Promise.resolve().then(dreamHere);
    }finally{dreamLoading=false;}
  }
  for(const t of ['box:room-ready','box:profile'])window.addEventListener(t,dreamHere);
  function framePath(){return $('#game2 iframe')?.getAttribute('src');}
  // 战绩通过 location.replace 在同一窗口拜访对手。iframe 的 src 仍是战绩入口。
  function dojoWingReport(from){
    if(/^canvas\/yinwei\/sparring\.html(?:\?(?:school=1|tab=friends|target=[1-9]\d{6}))?$/.test(from))return true;
    if(from!=='canvas/yinwei/records.html')return false;
    try{
      const here=$('#game2 iframe')?.contentWindow?.location;
      return here?.origin===location.origin&&here.pathname==='/legacy/canvas/yinwei/sparring.html'&&
        !here.hash&&/^\?records=(?:history|levels|wins)&page=[1-9]\d{0,5}&direction=(?:all|sent|received)(?:&target=[1-9]\d{6})?$/.test(here.search);
    }catch{return false;}
  }
  function goJourney({destination:v,target,rule,carId,depth,eggId}){
    if(typeof v!=='string'||window.BoxTravel?.active)return;
    if(rule==='jurassic'){
      const map=window.BoxJurassicPlaces;
      if(!journeyActor(target)||!map?.route(scene,framePath(),v))return;
      closeFrame();stop();
      return topTrip(v,()=>v==='1'?openYinweiFrame(map.page(v),'寻找侏罗纪',v):map.mount(true));
    }
    if(rule==='dragonContest'){
      if(!journeyActor(target))return;
      const from=framePath(),spot=n=>/^(107[23]|151[23])$/.test(n)?'boxSchool':
        /^110[67]$/.test(n)?'illusionSwamp':/^117[67]$/.test(n)?'gravelDesert':null;
      if(['1','4'].includes(scene)&&(from===dragonContestUrl||from===dragonContestUrl+'#summon')){
        if(v==='guard'){closeFrame();stop();return topTrip('midao',()=>document.getElementById('ironGuard')?.click());}
        const to=spot(v);if(!to)return;
        closeFrame();stop();return topTrip(to,()=>openYinweiFrame('canvas/yinwei/expedition.html?area='+v,'隐卫探险',to));
      }
      const field=/^canvas\/yinwei\/expedition\.html\?area=(\d{4})$/.exec(from);
      if(v==='summon'&&field&&spot(field[1])===scene){
        closeFrame();stop();return topTrip('4',()=>openYinweiFrame(dragonContestUrl+'#summon','龙之召唤','4'));
      }
      return;
    }
    if(rule==='growthSeason'){
      const a=journeyActor(target,true);
      if(!a||scene!=='spiritRoom'||a.owner!==a.account||a.teamId||
         framePath()!==growthSeasonPage||
         !['egg','course','mirror','mino','friendship','storage'].includes(v))return;
      if(v==='egg'&&(typeof eggId!=='string'||!/^[\w-]{12,80}$/.test(eggId)))return;
      closeFrame();stop();
      if(v==='course')return window.BoxCompanions?.openCourse();
      if(v==='mirror')return window.BoxWorldAtlas?.openIntel();
      if(v==='mino')return document.getElementById('minoPoster')?.click();
      if(v==='friendship')return window.BoxCompanions?.openVisits('friends');
      if(v==='storage')return window.BoxCompanions?.openTreasuryStorage();
      return window.BoxCompanions?.openIncubator(true,{eggId});
    }
    if(rule==='retreat'){
      const a=journeyActor(target,true);
      if(!a||scene!=='spiritRoom'||a.owner!==a.account||a.teamId||
         framePath()!==retreatPage||!['egg','bag','storage','trial','yard'].includes(v))return;
      if(v==='egg'&&(typeof eggId!=='string'||!/^[\w-]{12,80}$/.test(eggId)))return;
      closeFrame();stop();
      if(v==='egg')return window.BoxCompanions?.openIncubator(true,{eggId});
      if(v==='bag')return window.BoxCompanions?.openSpirits();
      if(v==='storage')return window.BoxCompanions?.openTreasuryStorage();
      if(v==='trial')return topTrip('4',openDreamTrial);
      return window.BoxSocial?.goHome({scene:'home',onReady:openParadise});
    }
    if(rule==='summerEgg'){
      const a=journeyActor(target,true);
      if(!a||scene!=='spiritRoom'||a.owner!==a.account||a.teamId||
         framePath()!==summerEggPage||!['eggs','storage','album','starter'].includes(v))return;
      closeFrame();stop();
      const c=window.BoxCompanions;
      if(v==='eggs')return c?.openIncubator(true,'frostDrop');
      if(v==='album')return c?.openAlbum('frostDrop');
      if(v==='storage')return c?.openTreasuryStorage();
      return c?.openSpirits();
    }
    if(rule==='achievements')return toAchievementGoal(v,target,locateMagicItem);
    if(rule==='weapon-wall'){
      const from=framePath();
      if(!journeyActor(target,true)||v!=='weapon'||
         !/^canvas\/yinwei\/kunta\.html\?view=bag(?:#(?:weapon-(?:broom|610200(?:04|08|09|11|23|31|32))|forge(?:-640000(?:0[3-9]|10))?|envoy-card|pillow))?$/.test(from||''))return;
      closeFrame();return openMedals('weapon');
    }
    if(rule==='mask-wall'){
      if(v!=='mask'||!journeyActor(target))return;
      const src=framePath()||'';
      const boss=/^canvas\/yinwei\/tower\.html\?target=(10[0-4][49])$/.exec(src);
      const area=/^canvas\/yinwei\/expedition\.html\?area=([156789]|10|230[123])(?:&depth=[1-6])?$/.exec(src);
      const expected=boss?'tower'+((Number(boss[1])-999)/5)+'F':
        area&&({2301:'6',2302:'pyramid',2303:'termitarium'}[area[1]]||trialScenes[Number(area[1])]);
      if(!expected||scene!==expected)return;
      closeFrame();return openMedals('mask');
    }
    if(rule==='trial-wall'){
      if(v!=='trial'||!journeyActor(target))return;
      const src=framePath()||'';
      const boss=/^canvas\/yinwei\/tower\.html\?target=(10[0-4][49])$/.exec(src);
      const area=/^canvas\/yinwei\/expedition\.html\?area=([1-9]|1[0-4])$/.exec(src);
      if(boss?scene!=='tower'+((Number(boss[1])-999)/5)+'F':
        !area||scene!==trialScenes[Number(area[1])])return;
      closeFrame();return openMedals('trial');
    }
    if(rule==='creativeCup'){
      const a=journeyActor(target,true);
      if(!a||!['home','homeEarly','story1act1'].includes(scene)||
         !a.owner||a.owner!==target.yard||a.teamId||framePath()!=='canvas/creative-cup.html?v=video-777')return;
      if(['cupTeacher','10102','10100'].includes(v)&&window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>String(row[0])===v))
        return locatePurchasedHat(v);
      if(v==='library'){closeFrame();stop();return window.BoxTheater?.open();}
    }
    if(rule==='hotPostcards'){
      const source=framePath()?.split('#')[0];
      const push=source==='canvas/'+games.moodnote[1];
      if(!journeyActor(target)||!push&&(source!=='canvas/topic/index.html'||!['coffee2','book'].includes(scene)))return;
      const choice=v==='push'?['7','moodnote']:v==='book'?['book','lib-topic']:v==='coffee2'?['coffee2','cafe2-topic']:null;
      if(!choice||v===(push?'push':scene)||window.BoxTravel?.active)return;
      const [to,id]=choice,denied=mapPermission(to);
      if(denied)return modal('去看热门话题',denied);
      closeFrame();stop();
      return topTrip(to,()=>document.getElementById(id)?.focus?.());
    }
    if(rule==='dedication'){
      if(!journeyActor(target,true)||framePath()?.split('#')[0]!=='canvas/moodnote/index.html?v=video-776')return;
      if(!window.BoxSocial?.friends?.some(friend=>friend.account===v)||window.BoxSocial?.isBlocked?.(v))return;
      closeFrame();stop();return window.BoxSocial.openCard(v);
    }
    if(rule==='artistTalk'){
      if(!journeyActor(target,v==='16010')||framePath()?.split('#')[0]!=='canvas/moodnote/index.html?v=video-776')return;
      if(v==='16010'&&window.BoxAPI.getProfile()?.inventory?.items?.some(row=>row[1]===v&&(row[3]??1)>0))return locateMagicItem(v);
      if(v!=='draw')return;
      const denied=mapPermission('paintingRoom');
      if(denied)return modal('去画室',denied);
      closeFrame();stop();
      return topTrip('paintingRoom',()=>drawingDesk('','涂鸦板'));
    }
    if(rule==='summerDesign'){
      if(v==='40034'&&journeyActor(target,true)&&framePath()?.split('#')[0]==='canvas/moodnote/index.html?v=video-776')
        return openFrame('canvas/mall/mall.html#teacup','盒子商城');
      return;
    }
    if(rule==='junior'||rule==='dragonTopic'){
      const file=framePath()?.split('#')[0];
      const book=file==='canvas/paint/story.html?v=video-777'&&scene==='book';
      const push=file==='canvas/moodnote/index.html?v=video-776';
      if(rule==='dragonTopic'){
        if(push&&journeyActor(target,true)&&['catchbaozi','digTreasure','mailhelper','zuma','antguard','supperzzle'].includes(v))
          return gameTrip(v,target,false,'',framePath());
        return;
      }
      if(!journeyActor(target)||!book&&!push)return;
      if(book&&v==='push')return openFrame('canvas/moodnote/index.html?v=video-776#junior','小记者 · 新闻评论');
      if(push&&v==='book'){
        const denied=mapPermission('book');
        if(denied)return modal('小记者选拔',denied);
        closeFrame();stop();
        return topTrip('book',()=>openYinweiFrame('canvas/paint/story.html?v=video-777#junior','小记者选拔','book'));
      }
      if(v==='10157'&&window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>String(row[0])===v))return locatePurchasedHat(v);
      return;
    }
    if(rule==='autumnTopic'||rule==='trafficRecruit'||rule==='teacherTopic'||rule==='schoolTopic'){
      const traffic=rule==='trafficRecruit';
      if(!journeyActor(target,!traffic)||framePath()?.split('#')[0]!=='canvas/moodnote/index.html?v=video-776')return;
      if(traffic&&v==='wall'){closeFrame();return openMedals('traffic');}
      if(traffic&&v!=='16010')return;
      const bag=window.BoxAPI.getProfile()?.inventory;
      if(rule==='schoolTopic'){
        if(['10107','bohemao','10241'].includes(v)&&bag?.caps?.some(row=>String(row[0])===v))return locatePurchasedHat(v);
        if(['princessWand','partyBomb'].includes(v)&&bag?.items?.some(row=>row[1]===v&&(row[3]??1)>0))return locateMagicItem(v);
        return;
      }
      if(rule==='teacherTopic'){
        if(['10108','caomei'].includes(v)&&bag?.caps?.some(row=>String(row[0])===v))return locatePurchasedHat(v);
        return;
      }
      if(['10034','10109','xigua'].includes(v)&&bag?.caps?.some(row=>String(row[0])===v))return locatePurchasedHat(v);
      if(['16040','16010'].includes(v)&&bag?.items?.some(row=>row[1]===v&&(row[3]??1)>0))return locateMagicItem(v);
      return;
    }
    if(rule==='pumpkin'){
      if(v!=='party'||scene!=='square'||!journeyActor(target)||framePath()!==pumpkinUrl)return;
      closeFrame();stop();return topTrip('4',()=>openYinweiFrame(ghostPartyUrl,'幽灵派对','4'));
    }
    if(rule==='ghostParty'){
      if(!['4','nongshe'].includes(scene)||!journeyActor(target)||framePath()!==ghostPartyUrl)return;
      if(v==='farm')return visitFarmSpot(target,'派对玉米','farmSeeds');
      if(v==='10267'&&window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>String(row[0])===v))
        return locatePurchasedHat(v);
      return;
    }
    if(rule==='dreamWar'){
      if(!journeyActor(target))return;
      const source=framePath(),war='canvas/dream-war/index.html?v=video-767';
      const open=()=>openYinweiFrame(war,'盗梦危机',scene);
      if(source==='canvas/whisper/index.html?v=video-765'&&v==='open'){
        closeFrame();stop();return open();
      }
      if(source!==war)return;
      if(v==='map'){closeFrame();stop();return openWhisper();}
      if(v==='shark'||v==='ship'){
        closeFrame();stop();
        return topTrip('matou',()=>document.getElementById(v==='shark'?'getSharkCap':'getSwimCap')?.focus());
      }
      if(v==='walk'){
        const id={dinosaur:'dinosaurO',tribe:'tribeO',forest:'forestO',mouth:'dragonMouthO',stonehenge:'stonehengeO'}[scene];
        if(!id)return;
        closeFrame();stop();return document.getElementById(id)?.focus();
      }
      if(v==='island'){
        if(!onPhantom())return;
        closeFrame();stop();
        return topTrip('dinosaur',()=>document.getElementById('dinosaurO')?.focus());
      }
      if(!['midao','6','8','4','5','3'].includes(v))return;
      if(v==='8'&&(mapPermission(v)||!ownsGear(travelGear.shark)))return;
      closeFrame();stop();return topTrip(v,open);
    }
    if(rule==='boxRecord'){
      const src=framePath();
      if(!journeyActor(target))return;
      if(v==='board'){
        const jump=scene==='7'&&src==='canvas/agua-jump/index.html?v=video-754';
        const zuma=scene==='pyramid'&&src==='canvas/zuma/index.html';
        const duel=scene==='gamehall'&&src==='canvas/duel-blocks/index.html?v=video-758';
        if(!jump&&!zuma&&!duel)return;
        closeFrame();stop();return topTrip('2',openBoxRecord);
      }
      if(src!==boxRecordUrl||scene!=='2')return;
      if(v==='trophy'){
        if(!window.BoxAPI.getProfile()?.inventory?.furniture?.some(row=>row?.[0]==='local-box-record'))return;
        const denied=mapPermission('mushroom1');
        if(denied)return modal('乐翻翻',denied);
        closeFrame();stop();
        return window.BoxHome?.workshopVisit?.({itemId:'local-box-record'});
      }
      if(v==='pollen'||v==='flower'){
        if(v==='flower'&&!['bee','10112'].includes(String(window.BoxAPI.getProfile()?.outfit?.hat)))return;
        const stamp=pollenBoard=Object.freeze({account:target.account,server:target.server});
        closeFrame();stop();
        if(v==='flower')return window.BoxSocial?.openFriendsList?.();
        return topTrip('square',()=>{
          if(stamp!==pollenBoard)return;
          const machine=document.getElementById('beeIncubator');
          machine?.focus();if(machine?.getAttribute('aria-label'))markDuty(machine);
        });
      }
      if(v==='duel'){
        closeFrame();stop();
        return topTrip('gamehall',()=>openYinweiFrame('canvas/duel-blocks/index.html?v=video-758','对战俄罗斯','gamehall'));
      }
      if(v==='jump'){closeFrame();stop();return topTrip('7',openAguaJump);}
      if(v==='sweep'){
        sweepBoard=Object.freeze({account:target.account,server:target.server});
        closeFrame();stop();
        return window.BoxSocial?.openFriendsList?.();
      }
      if(v==='zuma'){
        closeFrame();stop();
        return topTrip('pyramid',()=>openYinweiFrame('canvas/zuma/index.html','赛特的魔球','pyramid'));
      }
      return;
    }
    if(rule==='scienceWeek'){
      if(v!=='10036'||scene!=='1'||framePath()!==sciencePage||!journeyActor(target))return;
      if(window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>String(row?.[0])===v))return locatePurchasedHat(v);
      return;
    }
    if(rule==='ghostCastle'){
      const from=framePath();
      if(!journeyActor(target)||![castleUrl,castleBookUrl,clockPage].includes(from))return;
      if(from===clockPage&&scene!=='blackHole'||from===castleBookUrl&&(!trailStops.includes(scene)||scene==='blackHole'))return;
      if(v==='bag'){closeFrame();stop();return openYinweiFrame('canvas/yinwei/kunta.html?view=bag','隐卫装备',scene);}
      if(v!=='1'&&v!=='midao'&&!trailStops.includes(v))return;
      closeFrame();stop();
      const denied=mapPermission(v);
      if(v==='jurassicForest'&&denied){
        return topTrip('matou',()=>modal('寻找利齿书怪','乘哒哒号到恐龙岛，从海滩进入侏罗森林。'));
      }
      if(denied)return guideTravel(v,denied);
      return topTrip(v,()=>{
        if(v==='1')return openGhostCastle();
        if(v==='midao')return document.getElementById('ironGuard')?.click();
        const spot=document.getElementById(v==='blackHole'?'expedition9':'castleBook');
        if(spot&&!spot.hidden){
          spot.focus?.({preventScroll:true});
          if(v==='blackHole')spot.click();
        }
      });
    }
    if(rule==='campus'){
      if(!journeyActor(target))return;
      const from=framePath();
      if(scene==='4'&&from===campusUrl){
        if(v==='school'){closeFrame();stop();return topTrip('boxSchool');}
        if(v==='pollen')return visitFarmSpot(target,'趣味实验课','farmButterfly');
        return toPumice(v);
      }
      if(v==='east'&&(scene==='boxSchool'&&
         /^canvas\/yinwei\/expedition\.html\?area=(?:1|5|107[23]|151[23])(?:&depth=[1-6])?$/.test(from)||
         scene==='illusionSwamp'&&from==='canvas/yinwei/expedition.html?area=2402'||
         scene==='gravelDesert'&&from==='canvas/yinwei/expedition.html?area=2401')){
        closeFrame();stop();return topTrip('4',openCampus);
      }
      return;
    }
    if(rule==='eastSeeds'){
      if(v!=='farm'||scene!=='4'||!journeyActor(target)||framePath()!==eastSeedsUrl)return;
      return visitFarmSpot(target,'萌萌种子','farmSeeds');
    }
    if(rule==='lantern'){
      const from=framePath(),who=journeyActor(target,true);
      if(!who)return;
      if(v==='east'&&(from===cupidUrl||from===lightBattleUrl&&trailStops.includes(scene)&&journeyActor(target))){
        closeFrame();stop();return topTrip('4',openLightDesk);
      }
      if(from!==lightDeskUrl||scene!=='4'||!journeyActor(target))return;
      if(v==='quick'){closeFrame();return openCupid();}
      if(v==='farm'){
        const denied=mapPermission('farm');if(denied)return modal('寻找遗失的爱',denied);
        closeFrame();stop();return window.BoxSocial?.goHome({scene:'farm'});
      }
      if(v==='guard'){
        closeFrame();stop();return topTrip('midao',()=>document.getElementById('ironGuard')?.click());
      }
      if(!trailStops.includes(v))return;
      closeFrame();stop();return topTrip(v,()=>openYinweiFrame(lightBattleUrl,'寻找遗失的爱 · 兔子怪',v));
    }
    if(rule==='cupid'){
      if(!journeyActor(target,true))return;
      const from=framePath();
      if(v==='progress'){
        const tower=/^canvas\/yinwei\/tower\.html\?target=(10[0-4]\d)$/.exec(from||'');
        if(!tower||scene!=='tower'+(1+Math.floor((Number(tower[1])-1000)/5))+'F'||!journeyActor(target))return;
        closeFrame();return openCupid();
      }
      const fromTeam=from===lightDeskUrl&&scene==='4'&&v==='10272'&&journeyActor(target);
      if(from!==cupidUrl&&!fromTeam||!['farm','tower','guard','10272'].includes(v))return;
      if(v==='10272'){
        if(!window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>String(row[0])===v))return;
        const here=npcSyncIdentity(),identity=npcIdentityEpoch;
        closeFrame();stop();handbookAction('inventory');
        return Promise.resolve().then(()=>{
          if(!npcPageHidden&&identity===npcIdentityEpoch&&npcSameContext(here,npcSyncIdentity()))
            window.BoxInventory?.locateHat?.([v]);
        });
      }
      closeFrame();stop();
      if(v==='farm'){
        const denied=mapPermission('farm');
        if(denied)return modal('寻找爱心宝宝',denied);
        return window.BoxSocial?.goHome({scene:'farm'});
      }
      return v==='tower'?topTrip('towerHall'):topTrip('midao',()=>document.getElementById('ironGuard')?.click());
    }
    if(rule==='challenge-wall'){
      const from=framePath();
      if(v!=='challenge'||scene!=='meditationRoom'||!journeyActor(target)||
         from!=='canvas/yinwei/records.html'&&!dojoWingReport(from))return;
      closeFrame();return openMedals('challenge');
    }
    if(rule==='wing-board'){
      if(v!=='wings'||!journeyActor(target))return;
      const from=framePath();
      const tower=/^canvas\/yinwei\/tower\.html\?target=(10[0-4]\d)$/.exec(from||'');
      if(tower?scene!=='tower'+(1+Math.floor((Number(tower[1])-1000)/5))+'F':
         scene!=='meditationRoom'||!dojoWingReport(from))return;
      closeFrame();return openSports('wings-rush');
    }
    if(rule==='bounty'){
      if(!journeyActor(target,true))return;
      const from=framePath();
      if(v==='desk'&&(from===fortuneUrl||from===fortuneUrl+'#summer'&&trailStops.includes(scene)||from===fortuneUrl+'#dream'&&scene==='meditationRoom'||from==='canvas/yinwei/index.html?view=missions'||/^canvas\/yinwei\/expedition\.html\?area=\d{1,4}(?:&depth=[1-6])?$/.test(from))){
        closeFrame();stop();return topTrip('meditationRoom',openBounty);
      }
      if(scene!=='meditationRoom'||from!==bountyUrl)return;
      if(v==='fortune'){closeFrame();return openFortune();}
      if(v==='guard'){closeFrame();return topTrip('midao',()=>document.getElementById('ironGuard')?.click());}
      if(!/^(?:[1-5]|7|11|12)$/.test(v))return;
      const to=['1','5'].includes(v)?'boxSchool':['2','3','11'].includes(v)?'illusionSwamp':'gravelDesert';
      if(!window.BoxScenes?.scenes[to]?.ops?.some(o=>o.expedition===Number(v)))return;
      closeFrame();stop();
      return topTrip(to,()=>openYinweiFrame('canvas/yinwei/expedition.html?area='+v+'&depth=1','隐卫探险',to));
    }
    if(rule==='fortune'){
      if(!journeyActor(target,true))return;
      const from=framePath();
      if(from===duoduoUrl&&trailStops.includes(scene)&&journeyActor(target)){
        if(v==='machine')return summerMachine();
        if(v==='stars'){closeFrame();return openSummerStars(true);}
        return;
      }
      const machine=from===fortuneUrl||from===fortuneUrl+'#summer'&&trailStops.includes(scene)||from===fortuneUrl+'#dream'&&scene==='meditationRoom';
      if(v==='dream'&&from===fortuneUrl+'#dream'&&scene==='meditationRoom'&&journeyActor(target)){
        closeFrame();stop();
        const version=frameEpoch,identity=npcIdentityEpoch;
        return window.BoxSocial?.goHome({scene:'home',onReady:async()=>{
          const current=()=>{
            const a=npcSyncIdentity();
            return !npcPageHidden&&frameEpoch===version&&npcIdentityEpoch===identity&&a.account===target.account&&
              a.server===target.server&&a.scene==='home'&&a.owner===a.account&&!$('#game2 iframe');
          };
          if(!current())return;
          try{
            await window.BoxOnline?.ensureSceneProfile?.({isCurrent:current});
            if(current())return window.BoxDream?.open(undefined,'capsule');
          }catch{if(current())modal('梦想之藤','请等院子同步后再点梦想之翼。');}
        }});
      }
      if(machine&&v==='duoduo')return summerMachine(true);
      if(v==='nian'&&(machine||/^canvas\/yinwei\/expedition\.html\?area=\d{1,4}(?:&depth=[1-6])?$/.test(from))){
        closeFrame();stop();
        const fight=()=>openYinweiFrame('canvas/yinwei/expedition.html?view=nian','年兽来袭',scene);
        return scene==='meditationRoom'||trailStops.includes(scene)?fight():topTrip('meditationRoom',fight);
      }
      if(!machine)return;
      if(!['duels','sparring','trail','guard'].includes(v))return;
      closeFrame();stop();
      if(v==='trail')return openTrailGift();
      const [to,path,title]=(v==='guard'?lessonTrips:sagaTrips)[v];
      return topTrip(to,()=>v==='guard'?document.getElementById('ironGuard')?.click():openYinweiFrame('canvas/yinwei/'+path,title,to));
    }
    if(rule==='trail-gift'){
      if(!journeyActor(target,true)||framePath()!==trailGiftUrl)return;
      if(v!=='midao'&&!trailStops.includes(v))return;
      closeFrame();stop();
      const denied=mapPermission(v);
      if(v==='jurassicForest'&&denied){
        // A reminder can take us to the quay, never across the ocean.
        return topTrip('matou',()=>modal('每日隐卫探险','先乘哒哒号到恐龙岛海滩，再点侏罗森林路牌。'));
      }
      if(denied)return guideTravel(v,denied);
      return topTrip(v,v==='midao'?undefined:openTrailGift);
    }
    if(rule==='spring'){
      if(!journeyActor(target)||scene!=='newYearPlaza')return;
      const src=framePath();
      if(src===springFortuneUrl){
        if(v==='festival'){closeFrame();return openNewYear();}
        if(v==='farm'||v==='garage'){closeFrame();stop();return window.BoxSocial?.goHome({scene:v});}
        if(v==='meditationRoom'){closeFrame();stop();return topTrip('meditationRoom');}
        return;
      }
      if(src===springMagicUrl){
        if(v==='festival'){closeFrame();return openNewYear();}
        if(v==='box'){closeFrame();stop();$('#magicProps').click();}
        return;
      }
      if(src===springRoomUrl){
        if(v==='festival'){closeFrame();return openNewYear();}
        if(v==='toys'){closeFrame();stop();return openYinweiFrame(fairUrl+'#toys','闹新春 · 互动记录',scene);}
        if(typeof v!=='string'||!/^local-spring-[1-6]$/.test(v)||
          !window.BoxAPI.getProfile()?.inventory?.furniture?.some(row=>row[0]===v))return;
        const denied=mapPermission('mushroom1');
        if(denied)return modal('家具喜来乐',denied);
        closeFrame();stop();
        return window.BoxHome?.workshopVisit?.({itemId:v});
      }
      if([fairUrl,fairUrl+'#special',fairUrl+'#food',fairUrl+'#toys',fairUrl+'#lantern',fairUrl+'#family',fairUrl+'#familyHat'].includes(src)){
        if(v==='fortune'){closeFrame();stop();return openYinweiFrame(springFortuneUrl,'蛇年运势大比拼',scene);}
        if(v==='spells'){closeFrame();stop();return openYinweiFrame(springMagicUrl,'奇妙变变变',scene);}
        if(v==='room'){closeFrame();stop();return openYinweiFrame(springRoomUrl,'家具喜来乐',scene);}
        if(v==='trial'){closeFrame();stop();return topTrip('4',openDreamTrial);}
        if(['10359','10360','10361','10362','10363','10364'].includes(v)&&
          window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>String(row[0])===v))
          return locatePurchasedHat(v);
        if(v==='lantern'){
          closeFrame();stop();return openYinweiFrame(lanternBookUrl,'喜闹元宵',scene);
        }
        if(v==='family'){
          closeFrame();stop();return openYinweiFrame(feastUrl,'合家欢乐',scene);
        }
        if(v==='prep'){
          closeFrame();stop();return openYinweiFrame(prepUrl,'准备过大年',scene);
        }
        if(v==='laba'){
          closeFrame();stop();return openYinweiFrame(labaUrl,'食神奶奶 · 过腊八喽',scene);
        }
        return;
      }
      if(src===lanternBookUrl&&v==='food'){
        closeFrame();stop();return openYinweiFrame(fairUrl+'#lantern','年货铺 · 喜闹元宵',scene);
      }
      if(src===feastUrl&&v==='craft'){
        closeFrame();stop();return openYinweiFrame(fairUrl+'#familyHat','小小财神 · 绚丽大变身',scene);
      }
      if(src===feastUrl&&v==='food'){
        closeFrame();stop();return openYinweiFrame(fairUrl+'#family','年货铺 · 合家欢乐',scene);
      }
      if(src===prepUrl&&v==='food'){
        closeFrame();stop();return openYinweiFrame(fairUrl+'#food','年货铺 · 准备过大年',scene);
      }
      if([labaUrl,prepUrl,lanternBookUrl,feastUrl].includes(src)&&v==='festival'){closeFrame();return openNewYear();}
      return;
    }
    if(rule==='sprint-prize'){
      if(!journeyActor(target))return;
      const source=framePath();
      if(source===sprintUrl&&v==='podium'){
        closeFrame();stop();return openYinweiFrame(sprintPrizes,'急速前进领奖台',scene);
      }
      if(source!==sprintPrizes)return;
      if(v==='card'){closeFrame();return openSprint();}
      if(v==='home'){
        const denied=mapPermission('mushroom1');if(denied)return modal('急速前进 3',denied);
        closeFrame();stop();return window.BoxSocial?.goHome?.({scene:'mushroom1'});
      }
      return;
    }
    if(rule==='sprint'){
      const actor=npcSyncIdentity(),room=window.BoxOnline?.room;
      if(!actor.owner&&!actor.teamId&&window.BoxOnline?.ready&&room?.scene===scene&&room.server===actor.server)
        return gameTrip(v,target,false,'sprint');
      return;
    }
    if(rule==='island-aid'){
      const actor=npcSyncIdentity(),room=window.BoxOnline?.room;
      if(v!=='matou'||scene!=='1'||npcPageHidden||actor.scene!=='1'||window.BoxScenes?.loading||
        !window.BoxOnline?.ready||room?.scene!==scene||room.server!==actor.server||
        framePath()!=='canvas/island/index.html#rescueLetter')return;
      closeFrame();return travelTo('matou');
    }
    if(rule==='leitai'){
      const src=framePath()||'';
      if(scene!=='leitai'||!journeyActor(target)||
        !/^canvas\/yinwei\/leitai\.html\?v=video-304#(?:all|battle|mystery|leaders|record|invite|help)$/.test(src))return;
      if(v==='wall'){closeFrame();return openMedals('ring');}
      if(!['10255','10256','10257'].includes(v)||
        !window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>String(row[0])===v))return;
      const here=npcSyncIdentity(),identity=npcIdentityEpoch;
      closeFrame();stop();handbookAction('inventory');
      return Promise.resolve().then(()=>{
        if(!npcPageHidden&&identity===npcIdentityEpoch&&npcSameContext(here,npcSyncIdentity()))
          window.BoxInventory?.locateHat?.([v]);
      });
    }
    if(rule==='pillow'){
      const from=framePath()?.split('#')[0];
      if(!['7','6','4'].includes(v)||!journeyActor(target,true)||
         !['canvas/yinwei/kunta.html','canvas/yinwei/kunta.html?view=bag'].includes(from))return;
      closeFrame();stop();return topTrip(v,()=>openYinweiFrame('canvas/yinwei/kunta.html?view=bag#pillow','七月隐卫赠礼',v));
    }
    function visitFarmSpot(actor,title,spot){
      const denied=mapPermission('farm'),epoch=npcIdentityEpoch;closeFrame();stop();
      if(denied)return modal(title,denied);
      const onReady=async()=>{
        const version=frameEpoch,generation=npcGeneration;
        const live=()=>{
          const p=npcSyncIdentity();
          return !npcPageHidden&&epoch===npcIdentityEpoch&&p.account===actor.account&&p.server===actor.server&&
            p.scene==='farm'&&p.owner===actor.account&&!p.teamId&&version===frameEpoch&&
            generation===npcGeneration&&!$('#game2 iframe')&&window.BoxFarm?.active&&!window.BoxFarm.visible;
        };
        if(!live())return;
        try{
          if(window.BoxOnline?.ensureSceneProfile)await window.BoxOnline.ensureSceneProfile({isCurrent:live});
          if(live()&&await window.BoxFarm.refresh()&&live())window.BoxFarm.handleHotspot(spot);
        }catch(e){if(live())reportError(e);}
      };
      return scene==='farm'&&actor.owner===actor.account?onReady():window.BoxSocial?.goHome({scene:'farm',onReady});
    }
    function meetFarmPrince(actor,section){
      const denied=mapPermission('farm'),epoch=npcIdentityEpoch;closeFrame();stop();
      if(denied)return modal('王子的使命',denied);
      const onReady=async()=>{
        const version=frameEpoch,generation=npcGeneration;
        const live=()=>{
          const p=npcSyncIdentity();
          return !npcPageHidden&&epoch===npcIdentityEpoch&&p.account===actor.account&&p.server===actor.server&&
            p.scene==='farm'&&(!p.owner||p.owner===actor.account)&&version===frameEpoch&&
            generation===npcGeneration&&!$('#game2 iframe')&&window.BoxFarm?.active&&!window.BoxFarm.visible;
        };
        if(!live())return;
        try{
          if(window.BoxOnline?.ensureSceneProfile)await window.BoxOnline.ensureSceneProfile({isCurrent:live});
          if(live()&&await window.BoxFarm.refresh()&&live())window.BoxFarm.showPrince(section);
        }catch(e){if(live())reportError(e);}
      };
      return scene==='farm'&&(!actor.owner||actor.owner===actor.account)?onReady():window.BoxSocial?.goHome({scene:'farm',onReady});
    }
    if(rule==='ant-prince'){
      const actor=journeyActor(target);
      if(v!=='seeds'||!actor||scene!=='termitarium'||
        !/^canvas\/island\/index\.html#[A-Za-z]+$/.test(framePath()))return;
      return meetFarmPrince(actor,'seeds');
    }
    if(rule==='castle-gift'){
      if(scene!=='1'||!journeyActor(target)||framePath()!==giftCastleUrl||
        !['princessWand','sparkler','spotlight','bubblegum','libao','qingteng','bianbiandou'].includes(v)||
        !window.BoxAPI.getProfile()?.inventory?.items?.some(row=>row?.[1]===v&&(row[3]??1)>0))return;
      return locateMagicItem(v);
    }
    if(rule==='ant-wand'){
      if(v!=='princessWand'||scene!=='termitarium'||!journeyActor(target)||
        !/^canvas\/island\/index\.html#[A-Za-z]+$/.test(framePath())||
        !window.BoxAPI.getProfile()?.inventory?.items?.some(row=>row?.[1]===v&&(row[3]??1)>0))return;
      return locateMagicItem('princessWand');
    }
    if(rule==='ant-hat'){
      const ids=v==='ice'?[v,'10159']:[v];
      if(!['10236','10238','10240','10243','10246','10252','10259','10263','10264','10268','10270','10269','10353','10245','10244','10162','ice','10160','10161','10211','10056','10013','10006','10149','10210','10209','10212','10208','10168','10065','10052','10049','10219','10016','10091','10090','10089','10088','10087','diaochan','zhenji','liubei','zhugeliang','simayi','xiahouyuan','zhoutai','10163','huangzhong','10083','taishici','10105'].includes(v)||scene!=='termitarium'||!journeyActor(target)||
        !/^canvas\/island\/index\.html#[A-Za-z]+$/.test(framePath())||
        !window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>ids.includes(String(row[0]))))return;
      return locatePurchasedHat(v,ids);
    }
    if(rule==='pandaEggs'){
      const from=framePath();
      if(!journeyActor(target)||![pandaPage+'#book',
        scene==='treeHouse'?pandaPage+'#panda':'',scene==='volcano'?pandaPage+'#wisdom':'',
        scene==='mouth'?pandaPage+'#luck':'',scene==='5'?pandaPage+'#health':''].includes(from)||!from)return;
      const marker=window.BoxAPI.getProfile()?.pandaStory;
      if(v==='panda')return followClue(['panda','7','treeHouse','treeHouse','pandaGod'],v);
      if(scene==='matou'&&[4,7].includes(marker?.step)&&v==='ring'){
        const ids=['swim','10040'];
        if(window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>ids.includes(String(row?.[0]))))return locatePurchasedHat(v,ids);
        return;
      }
      if(marker?.step===9&&v==='sofa'&&window.BoxAPI.getProfile()?.inventory?.furniture?.some(row=>row?.[0]==='14316')&&window.BoxHome?.pandaVisit){
        closeFrame();stop();return window.BoxHome.pandaVisit();
      }
      if(marker?.step===7){
        if(['dada','divingroom'].includes(scene))return;
        if(marker.hunt?.won){
          if(v==='health'&&scene!=='5'){closeFrame();stop();return topTrip('5');}
          if(v==='health')return followClue(['health','5','5','healthEgg','healthEgg'],v);
          return;
        }
        const p=window.BoxAPI.getProfile(),cap=p?.inventory?.caps?.find(row=>['konglong','tuzhu'].includes(row?.[0]))?.[0];
        if(!cap){
          if(v==='quay'&&scene!=='matou')return followClue(['quay','4','matou','quay','dada'],v);
          if(scene==='matou'&&['ship','swim'].includes(v)){
            closeFrame();stop();return journeyDoor(scene,v==='ship'?'dada':'getSwimCap');
          }
          const next={beach:'stonehenge',stonehenge:'isleJournal',dinosaur:'dinosaurO',tribe:'tribeO',mouth:'dragonMouthO',forest:'forestO'}[scene];
          if(v==='camp'&&next){closeFrame();stop();return journeyDoor(scene,next);}
          return;
        }
        if(p.outfit?.hat!==cap){
          if(v==='cap')return locatePurchasedHat(cap);
          return;
        }
        if(v==='lava')return followClue(['lava','6','volcano','volcano','mosLava'],v);
        if(v==='isleFight'&&['stonehenge','beach'].includes(scene)){
          closeFrame();stop();return journeyDoor(scene,scene==='beach'?'dinosaur':'stonehengeO');
        }
        if(v==='fight'&&(['volcano','dinosaur','ditch','hmos'].includes(scene)||/^mos\d{2}$/.test(scene))){
          closeFrame();stop();return window.LocalWorldBattles?.openBoss?.();
        }
        return;
      }
      if(marker?.step===4){
        const trip=marker.passage;
        if(['dada','divingroom'].includes(scene))return;
        if(v==='quay'&&scene!=='matou')return followClue(['quay','4','matou','quay','dada'],v);
        if(scene==='matou'&&['ship','swim'].includes(v)){
          const id=v==='ship'?'dada':'getSwimCap';
          closeFrame();stop();return journeyDoor(scene,id);
        }
        if(trip?.server!==target.server&&!trip?.climbed)return;
        if(v==='island'&&['beach','dinosaur','stonehenge','tribe','forest'].includes(scene)){
          closeFrame();stop();return towardMouth();
        }
        if(v==='return'&&scene==='mouth'&&!trip.climbed)return followClue(['return','mouth','mouth','dragonMouthO','dragonMouthO'],v);
        if(v==='luck'&&scene==='mouth'&&trip.climbed)return followClue(['luck','mouth','mouth','luckyEgg','luckyEgg'],v);
        return;
      }
      if(marker?.step!==1)return;
      if(v==='volcano'&&marker.correct===3)return followClue(['volcano','6','volcano','volcano','wisdomEgg'],v);
      if(v==='knowledge'&&marker.correct<3&&window.BoxKnowledge?.open){
        closeFrame();return window.BoxKnowledge.open();
      }
      return;
    }
    if(rule==='winterGift'){
      if(v!=='gold'||scene!=='midao'||!journeyActor(target)||
         framePath()!==snowmanPage)return;
      closeFrame();return openWinterEggs(true);
    }
    if(rule==='guideDesk'){
      if(scene!=='book'||!journeyActor(target)||framePath()!==guideDeskPage)return;
      if(v==='partyBomb'&&window.BoxAPI.getProfile()?.inventory?.items?.some(r=>r[1]===v&&(r[3]??1)>0))return locateMagicItem(v);
      if(v==='10262'&&window.BoxAPI.getProfile()?.inventory?.caps?.some(r=>String(r[0])===v))return locatePurchasedHat(v);
      if(['rush','course','pollen'].includes(v)){closeFrame();return openSports('wings-'+v);}
      return;
    }
    if(rule==='weekendParty')return visitWeekendParty(v,target);
    if(rule==='weekendDesk')return visitWeekendDesk(v,target);
    if(rule==='weekends'){
      if(!journeyActor(target)||!weekendRooms.includes(scene)||!weekendRooms.includes(v)||scene===v||
        framePath()!==weekendUrl(scene))return;
      const reason=mapPermission(v);
      if(reason)return modal('系统提示',reason);
      closeFrame();stop();return visitWeekend(v);
    }
    if(rule==='winterEggs'){
      if(!winterRoom()||!journeyActor(target)||!['1','5','7','farm','bag','71000017','71000009','snowman'].includes(v)||
         ![winterPage,winterPage+'#gold'].includes(framePath()))return;
      if(v==='farm')return visitFarmSpot(target,'金蛋礼物','farmSeeds');
      closeFrame();stop();
      if(v==='snowman')return topTrip('midao',openSnowman);
      if(v==='71000017'||v==='71000009'){
        const destination=v==='71000017'?'1':'5';
        return topTrip(destination,async()=>{
          const epoch=frameEpoch,identity=npcIdentityEpoch;
          const active=()=>{
            const p=npcSyncIdentity();
            return !npcPageHidden&&epoch===frameEpoch&&identity===npcIdentityEpoch&&
              p.account===target.account&&p.server===target.server&&p.scene===destination&&!p.owner&&!p.teamId&&
              scene===destination&&!$('#game2 iframe');
          };
          if(!active())return;
          try{
            if(window.BoxOnline?.ensureSceneProfile)await window.BoxOnline.ensureSceneProfile({isCurrent:active});
            if(active()&&window.BoxAPI.getProfile()?.scene===destination&&
               window.BoxStationInteractions?.openMaterial?.(v,()=>{if(active())openWinterEggs(true);}))return;
          }catch(e){if(active())return reportError(e);}
          if(active())return modal('收集材料',v==='71000017'?'点车站垃圾箱，选择修理。':'点小庄左侧的彩色气球，选择观赏。');
        });
      }
      if(v==='bag')return openYinweiFrame('canvas/yinwei/kunta.html?view=bag','隐卫背包',scene);
      if(v!==scene)return topTrip(v);
      return;
    }
    if(rule==='princessPrize'||rule==='thanksPrize'||rule==='thanksHat'||rule==='candle'){
      if(scene!=='paintingRoom'||!journeyActor(target)||
         !['','#stone','#gallery','#color','#spring'].some(h=>framePath()===drawingUrl+h))return;
      if(rule==='candle'){
        if(v==='termitarium'){closeFrame();stop();return topTrip(v,()=>openIsland('candle','蚂蚁商城 · 爱心烛焰'));}
        return;
      }
      const pack=window.BoxAPI.getProfile()?.inventory;
      if(rule==='thanksHat'){
        if(/^thx_[0-9a-f]{24}$/.test(v)&&pack?.caps?.some(r=>r[0]===v&&r[4]==='thanks-v1'))return locatePurchasedHat(v);
        return;
      }
      const item=rule==='thanksPrize'?'scepter':'princessWand';
      if(v===item&&pack?.items?.some(row=>row[1]===v&&(row[3]??1)>0))return locateMagicItem(v);
      return;
    }
    if(rule==='wishBox'){
      if(scene!=='1'||!journeyActor(target)||framePath()!==wishLetterUrl)return;
      if(v==='seeds')return visitFarmSpot(target,'小灰猪的信','farmPumpkinBasket');
      if(v==='mine')return towardMine();
      if(!['30030001','local-wish-bath','14358','14361','14362','14363'].includes(v)||
        !window.BoxAPI.getProfile()?.inventory?.furniture?.some(row=>String(row[0])===v))return;
      const denied=mapPermission('mushroom1');
      if(denied)return modal('小灰猪的信',denied);
      closeFrame();stop();return window.BoxHome?.workshopVisit?.({itemId:v});
    }
    if(rule==='stationSweet'){
      if(scene!=='1'||!journeyActor(target)||framePath()!==stationSweetUrl)return;
      const pack=window.BoxAPI.getProfile()?.inventory;
      if(v==='trial'){closeFrame();stop();return openYinweiFrame(stationTrialUrl,'车站密使体验','1');}
      if(v==='princessWand'&&pack?.items?.some(r=>r[1]===v))return locateMagicItem(v);
      if(!['14109','14128','14139','14108','14133','14136','14121','14138'].includes(v)||!pack?.furniture?.some(r=>r[0]===v))return;
      const denied=mapPermission('mushroom1');
      if(denied)return modal('每日送家具',denied);
      closeFrame();stop();return window.BoxHome?.workshopVisit?.({itemId:v});
    }
    if(rule==='stationTree'){
      if(scene!=='1'||!journeyActor(target)||framePath()!==stationTreeUrl)return;
      if(v==='home'){closeFrame();stop();return window.BoxSocial?.goHome?.();}
      if(v==='6'||v==='7'){closeFrame();stop();return topTrip(v);}
      if(v==='stationTrial'){closeFrame();stop();return openYinweiFrame(stationTrialUrl,'车站密使体验','1');}
      if(v==='10357'&&window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>String(row[0])===v))
        return locatePurchasedHat(v);
      return;
    }
    if(rule==='stationBasket'||rule==='envoy'&&['10254','10190','10080','10271','10273','10355'].includes(v)){
      const envoy=rule==='envoy';
      if(!envoy&&(!['10044','10213','happy_game','10266'].includes(v)||scene!=='1')||!journeyActor(target,envoy)||
         !(envoy?onEnvoyPage():framePath()===stationBasketUrl)||
         !window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>String(row[0])===v))return;
      return locatePurchasedHat(v);
    }
    function locateMagicItem(id){return locateInBag('locateItem',id);}
    function locatePurchasedHat(v,ids=[v]){return locateInBag('locateHat',ids);}
    function locateInBag(method,value){
      const here=npcSyncIdentity(),identity=npcIdentityEpoch;
      closeFrame();stop();handbookAction('inventory');
      return Promise.resolve().then(()=>{
        if(!npcPageHidden&&identity===npcIdentityEpoch&&npcSameContext(here,npcSyncIdentity()))
          window.BoxInventory?.[method]?.(value);
      });
    }
    if(rule==='pastureRabbit'){
      if(v!=='envoy'||scene!=='5'||!journeyActor(target)||framePath()!==rabbitUrl)return;
      closeFrame();return openEnvoy();
    }
    if(rule==='stationTrial'){
      if(!['envoy','witch','cherub','snow'].includes(v)||scene!=='1'||!journeyActor(target)||framePath()!==stationTrialUrl)return;
      closeFrame();return openEnvoy(v);
    }
    if(rule==='envoy'){
      if(!['stationTrial','calendar','tower','guard','dojo','envoyCard','island','rabbit','witch','cherub','snow'].includes(v)||!journeyActor(target,true)||
         !onEnvoyPage())return;
      closeFrame();stop();
      if(v==='rabbit')return topTrip('5',()=>window.onSceneHotspot('pastureRabbit','兔子怪怪'));
      if(v==='witch'||v==='cherub'||v==='snow')return topTrip('1',()=>openEnvoy(v));
      if(v==='stationTrial')return topTrip('1',()=>openYinweiFrame(stationTrialUrl,'车站密使体验','1'));
      if(v==='calendar')return topTrip('4',openDreamTrial);
      if(v==='island')return towardMouth();
      if(v==='envoyCard')return openYinweiFrame('canvas/yinwei/kunta.html?view=bag#envoy-card','密使经验卡');
      if(v==='dojo')return topTrip('meditationRoom');
      return v==='tower'?topTrip('towerHall'):topTrip('midao',()=>document.getElementById('ironGuard')?.click());
    }
    if(rule==='magicBeans'){
      if(scene!=='4'||!journeyActor(target))return;
      if(v==='beans'&&framePath()===sunRitualUrl){
        closeFrame();stop();return openYinweiFrame(magicBeansUrl,'精灵树的礼物 · 魔力豆',scene);
      }
      if(v==='story'&&framePath()===magicBeansUrl){closeFrame();return openSunRitual();}
      return;
    }
    if(rule==='sunRitual'){
      const actor=journeyActor(target);
      if(!actor||!['1','4'].includes(scene)||framePath()!==sunRitualUrl||
         !['friends','farm','nursery','incubator','hat','other','potion','spring'].includes(v))return;
      const epoch=npcIdentityEpoch;
      closeFrame();stop();
      if(v==='other')return topTrip(scene==='1'?'4':'1',openSunRitual);
      if(v==='friends')return window.BoxSocial?.open();
      if(['hat','potion','spring'].includes(v)){
        handbookAction('inventory');
        return Promise.resolve().then(()=>{
          if(npcPageHidden||npcIdentityEpoch!==epoch||!npcSameContext(actor,npcSyncIdentity()))return;
          if(v==='spring')return window.BoxInventory?.locateMedicine?.('spring');
          if(v==='potion')return window.BoxInventory?.locateItem?.('60040001');
          return window.BoxInventory?.locateHat?.(['sunbottle','10258']);
        });
      }
      const to=v==='farm'?'farm':'spiritRoom',denied=mapPermission(to);
      if(denied)return modal('寻找日光石',denied);
      if(v==='nursery')return handbookAction('spirits');
      return window.BoxSocial?.goHome({scene:to,onReady:()=>{
        const p=npcSyncIdentity();
        if(npcPageHidden||npcIdentityEpoch!==epoch||p.scene!==to||p.account!==actor.account||p.server!==actor.server||
           p.teamId||p.owner&&p.owner!==p.account||$('#game2 iframe'))return;
        if(v==='farm')return window.BoxFarm?.showButterflies();
        return window.BoxCompanions?.openIncubator(true,'seedBaby');
      }});
    }
    if(rule==='sprintFive'||rule==='sports'||rule==='dreamMap'||rule==='dreamTrial'||rule==='summerStars'||rule==='summerTreasure'||rule==='paradise'){
      const actor=journeyActor(target,rule==='sprintFive'||rule==='sports'||rule==='summerStars'||rule==='summerTreasure'||rule==='paradise'),from=framePath();
      if(!actor)return;
      if(rule==='sprintFive'){
        if(from!==sprintFiveUrl||actor.teamId)return;
        if(v==='station'){closeFrame();stop();return topTrip('1',openSprintFive);}
        if(v==='brush'||v==='cup'){
          const cup=v==='cup';
          if(cup&&!window.BoxAPI.getProfile()?.inventory?.furniture?.some(row=>row[0]==='local-sprint-five'))return;
          const denied=mapPermission('mushroom1');
          if(denied)return modal('急速前进⑤',denied);
          closeFrame();stop();
          return window.BoxHome?.workshopVisit?.(cup?{itemId:'local-sprint-five'}:{group:'柜架'});
        }
        if(v!=='bubbles'&&v!=='honeycomb')return;
      }else if(rule==='summerStars'){
        if(actor.teamId||actor.owner&&actor.owner!==actor.account)return;
        if(from!==summerStarsPage+(scene==='farm'?'#farm':'')&&!(trailStops.includes(scene)&&from===summerStarsPage+'#battle'))return;
        if(treasureKinds.includes(v)){
          closeFrame();stop();return openYinweiFrame(treasurePage+v,'达人的宝藏',scene);
        }
        if(v==='machine')return summerMachine();
        if(v==='garden'){
          const denied=mapPermission('farm');
          closeFrame();stop();
          if(denied)return modal('种植达人',denied);
          if(scene!=='farm'||actor.owner!==actor.account)return window.BoxSocial?.goHome({scene:'farm'});
          return;
        }
        if(v==='10371'&&ownsGear({ids:[v]})){closeFrame();return showGear({ids:[v]},true);}
        if(v!=='race'&&v!=='paradise')return;
      }else if(rule==='summerTreasure'){
        if(actor.teamId||actor.owner&&actor.owner!==actor.account||!treasureKinds.some(id=>from===treasurePage+id))return;
        if(v==='stars'){closeFrame();return openSummerStars(from===treasurePage+'canes'&&trailStops.includes(scene));}
        if(v==='goldEgg'){
          if(typeof eggId!=='string'||!/^[\w-]{12,80}$/.test(eggId))return;
        }else if(v!=='nursery')return;
      }else if(rule==='paradise'){
        if(from!==paradisePage||scene!=='home'||actor.owner!==actor.account||actor.teamId)return;
        if(v==='stars'){closeFrame();return openSummerStars();}
        if(v==='trial'){closeFrame();stop();return topTrip('4',openDreamTrial);}
        if(v==='fireflyEgg'){
          if(typeof eggId!=='string'||!/^[\w-]{12,80}$/.test(eggId))return;
        }else if(v!=='summerPet'&&v!=='petBag'&&v!=='fireflyAlbum'&&v!=='retreat'&&
          !['course','mirror','mino','friendship'].includes(v))return;
      }else if(rule==='dreamTrial'){
        if(from!==dreamTrialUrl||scene!=='4')return;
        if(v==='sale'){closeFrame();return openEnvoySale();}
        if(v==='envoy'){closeFrame();return openEnvoy();}
        if(!['bubbles','luckyFarm','course'].includes(v))return;
      }else if(rule==='dreamMap'){
        if(v==='parchment'){
          if(scene!=='meditationRoom'||!/^canvas\/yinwei\/index\.html\?view=duels&combatMode=kunta(?:&target=[1-9]\d{0,8})?$/.test(from))return;
          closeFrame();stop();return topTrip('4',openDreamMap);
        }
        if(from!==dreamMapUrl||scene!=='4'||!['race','endurance'].includes(v))return;
      }else if(from===slogansUrl){
        if(v==='enroll'){closeFrame();return openSports();}
        if(v==='10125'&&window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>String(row[0])===v))
          return locatePurchasedHat(v);
        return;
      }else if(from!==sportsUrl&&!['first','guide','board','happy','unity','farm','garage','spiritRoom','garden','diamonds','wings','wings-rush','wings-course','wings-pollen','wheel','wheel-last','closing'].some(k=>from===sportsUrl+'#'+k))return;
      if(rule==='sports'&&v==='slogans'){
        if(actor.teamId||actor.owner&&actor.owner!==actor.account)return modal('口号评选','请先结束拜访。');
        closeFrame();stop();return openYinweiFrame(slogansUrl,'最佳队伍口号',scene);
      }
      if(rule==='sports'&&v==='closing'){closeFrame();stop();return topTrip('1',()=>openSports('closing'));}
      if(rule==='sports'&&/^gala-3002000[1-5]$/.test(v)){
        const id=v.slice(5);
        if(!window.BoxAPI.getProfile()?.inventory?.furniture?.some(r=>r[0]===id))return;
        const denied=mapPermission('mushroom1');
        if(denied)return modal('五彩环纪念家具',denied);
        closeFrame();stop();return window.BoxHome?.workshopVisit?.({itemId:id});
      }
      if(v==='sportsGala')return followClue(['sportsGala','4','square','square','yambean'],v);
      if(v==='sportsStory'){
        closeFrame();return openSummer();
      }
      if(v==='sportsDecor'){
        if(window.BoxAPI.getProfile()?.summerStories?.gala?.step!==1)return;
        const denied=mapPermission('mushroom1');
        if(denied)return modal('五彩环纪念家具',denied);
        closeFrame();stop();return window.BoxHome?.galaVisit?.();
      }
      if(v==='sportsStarter'){
        closeFrame();stop();
        const session=npcIdentityEpoch,epoch=window.BoxOnline?.sceneEpoch;
        const here=()=>npcSameContext(actor,journeyActor(actor,true))&&session===npcIdentityEpoch&&
          window.BoxOnline?.sceneEpoch===epoch&&!$('#game2 iframe');
        return window.BoxCompanions?.openSpirits(undefined,{podium:{here,back:()=>{
          if(here())openSports('wheel-last');
        }}});
      }
      if(['sportsEgg','sportsWall','sportsTitle'].includes(v)){
        if(!window.BoxAPI.getProfile()?.athlete)return;
        closeFrame();stop();
        if(v==='sportsEgg')return window.BoxCompanions?.openIncubator(true,'iceBeard');
        if(v==='sportsWall'){
          const denied=mapPermission('mushroom1');
          if(denied)return modal('冠军礼',denied);
          return window.BoxHome?.sportsVisit();
        }
        handbookAction('inventory');
        return window.BoxBackpack?.showAthlete?.();
      }
      if(v==='wheel'||v==='wheel-last'){
        closeFrame();stop();
        return topTrip('1',()=>openSports(v));
      }
      if(v==='research'){
        const denied=mapPermission('garage');
        closeFrame();stop();
        if(denied)return modal('争霸赛',denied);
        return window.BoxSocial?.open();
      }
      if(v==='tower'||v==='towerGuard'){
        closeFrame();stop();
        return v==='tower'?topTrip('towerHall'):topTrip('midao',()=>document.getElementById('ironGuard')?.click());
      }
      if(v==='rush'&&rule==='sports'){
        const [to,path,title]=sagaTrips.sparring;
        closeFrame();stop();
        return topTrip(to,()=>openYinweiFrame('canvas/yinwei/'+path,title,to));
      }
      if(v==='endurance'){
        const [to,path,title]=lessonTrips.friends;
        closeFrame();stop();
        return topTrip(to,()=>openYinweiFrame('canvas/yinwei/'+path,title,to));
      }
      if(v==='pollen'&&rule==='sports')return visitFarmSpot(actor,'花粉大采集','farmButterfly');
      if(v==='harvest'){
        const denied=mapPermission('farm');
        closeFrame();stop();
        if(denied)return modal('争霸赛',denied);
        return window.BoxSocial?.goHome({scene:'farm'});
      }
      if(rule==='sprintFive'||rule==='dreamTrial'||rule==='paradise'||rule==='summerStars'||rule==='summerTreasure'||['course','race','craft','mirror','nursery','collectResearch','friendship','delivery','training','treasure','bubbles'].includes(v)){
        const to=v==='bubbles'||v==='paradise'?'home':['delivery','luckyFarm','honeycomb'].includes(v)?'farm':['race','collectResearch','training'].includes(v)?'garage':v==='craft'?'mushroom1':v==='mirror'?'mirrorWetland':
          rule==='sports'&&v==='course'&&scene==='spriteTrial'&&!actor.teamId&&(!actor.owner||actor.owner===actor.account)?scene:'spiritRoom';
        const denied=mapPermission(to);
        closeFrame();stop();
        if(denied)return modal(rule==='sprintFive'?'急速前进⑤':rule==='paradise'?'精灵达人':rule==='summerStars'?'暑期活跃星':'争霸赛',denied);
        if(v==='mirror')return window.BoxWorldAtlas?.openIntel();
        if(v==='nursery')return handbookAction('spirits');
        const epoch=npcIdentityEpoch,current=()=>{
          const p=npcSyncIdentity();
          return !npcPageHidden&&epoch===npcIdentityEpoch&&p.account===actor.account&&p.server===actor.server&&
            p.scene===to&&(!p.owner||p.owner===actor.account);
        };
        const onReady=async()=>{
          const version=frameEpoch,generation=npcGeneration;
          const active=()=>current()&&version===frameEpoch&&generation===npcGeneration&&!$('#game2 iframe');
          if(!active())return;
          try{
            if(window.BoxOnline?.ensureSceneProfile)await window.BoxOnline.ensureSceneProfile({isCurrent:active});
            if(!active())return;
            if(v==='course')return window.BoxCompanions?.openCourse?.();
            if(v==='luckyFarm')return window.BoxFarmFlip?.open();
            if(rule==='sprintFive'&&v==='honeycomb'){
              if(window.BoxFarm?.active&&!window.BoxFarm.visible&&await window.BoxFarm.refresh()&&active()&&!window.BoxFarm.visible)
                return window.BoxFarm.guideHoneycomb();
              return;
            }
            if(v==='bubbles')return window.BoxDream?.open(undefined,'growth');
            if(v==='treasure')return window.onSceneHotspot('spiritTreasure','精灵寻宝');
            if(v==='training')return window.BoxGarageGrowth?.open?.();
            if(v==='delivery')return window.BoxFarmDelivery?.open?.();
            if(v==='friendship')return window.BoxCompanions?.openVisits?.('friends');
            if(v==='collectResearch')return window.BoxGarageWorkshop?.openResearch?.();
            if(v==='paradise')return openParadise();
            if(rule==='paradise'&&v==='mino')return document.getElementById('minoPoster')?.click();
            if(rule==='paradise'&&v==='retreat')return window.onSceneHotspot('retreat','吉祥仙境');
            if(v==='summerPet')return window.onSceneHotspot('summerEgg','冰冰小不点');
            if(rule==='paradise'&&v==='fireflyEgg'||rule==='summerTreasure'&&v==='goldEgg')return window.BoxCompanions?.openIncubator(true,{eggId});
            if(rule==='paradise'&&v==='fireflyAlbum')return window.BoxCompanions?.openAlbum('fireflyTorch');
            if(v==='petBag')return window.BoxCompanions?.openAlbum('frostDrop');
            if(v==='race')return window.BoxGarageGrowth?.openChallenge?.();
            return window.BoxCraft?.open({furniture:true});
          }catch(e){if(active())reportError(e);}
        };
        return current()?onReady():window.BoxSocial?.goHome({scene:to,onReady});
      }
      if(!['10247','10248','10249','10250'].includes(v)||
        !window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>String(row[0])===v))return;
      const here=npcSyncIdentity(),identity=npcIdentityEpoch;
      closeFrame();stop();handbookAction('inventory');
      return Promise.resolve().then(()=>{
        if(!npcPageHidden&&identity===npcIdentityEpoch&&npcSameContext(here,npcSyncIdentity()))
          window.BoxInventory?.locateHat?.([v]);
      });
    }
    if(rule==='red-flag'){
      if(!journeyActor(target)||framePath()!==flagUrl)return;
      if(v==='wall'){closeFrame();return openMedals();}
      if(v==='station'||v==='mayor'){
        const to=v==='station'?'1':'townHall',denied=mapPermission(to);
        if(denied)return modal('红旗小卫士',denied);
        closeFrame();stop();
        return topTrip(to,v==='station'?openFlag:()=>document.getElementById('mayor')?.click());
      }
      return gameTrip(v,target,false,'flag');
    }
    if(rule==='reporters'){
      const actor=journeyActor(target),from=framePath();
      if(!actor||
        !/^canvas\/reporters\/index\.html\?v=video-251#(?:book|mayor|stationMaster|pandaGod|kela|qiDada|album)$/.test(from))return;
      if(v==='letter'){closeFrame();return openMariana();}
      if(['camera','draft','shop'].includes(v)){
        const progress=window.BoxAPI.getProfile()?.pressTrail;
        if(v==='draft'&&progress!==10)return;
        if(v==='camera'&&(!Number.isInteger(progress)||({1:2,treeHouse:4,5:6,volcano:8})[scene]!==progress))return;
        const [url,title]=v==='camera'?['canvas/moodnote/index.html?v=video-776#press-camera','照相机']:
          v==='shop'?['canvas/mall/mall.html#camera','盒子商城']:['canvas/moodnote/index.html?v=video-776#press','通讯推推卡'];
        closeFrame();stop();openFrame(url,title);
        journeyReturn={frame:$('#game2 iframe'),actor,identity:npcIdentityEpoch,press:true};
        return;
      }
      const areas={stationMaster:['1'],pandaGod:['7','treeHouse'],kela:['5'],qiDada:['6','volcano'],mayor:['4','townHall']};
      if(!Object.hasOwn(areas,v))return;
      const [area,place=area]=areas[v];
      const next=scene===place?v:scene===area?place:null;
      const door=next&&document.getElementById(next);
      if(next&&(!door||door.hidden))return;
      closeFrame();stop();
      if(door)return door.click();
      return topTrip(area,()=>journeyDoor(area,place===area?v:place));
    }
    if(rule==='duanwu'){
      const src=framePath();
      const actor=journeyActor(target,true);
      if(!actor||!/^canvas\/duanwu\/index\.html\?v=video-398#(?:book|granny|mugwort|calamus|bird)$/.test(src))return;
      const {step=0,marks=0}=window.BoxAPI.getProfile()?.summerStories?.duanwu||{};
      if(step===7&&v==='prince')return meetFarmPrince(actor,'gift');
      if(step===1){
        if(!(marks&1)&&v==='mugwort')return followClue(['mugwort','5','5','duanwuMugwort','duanwuMugwort'],v);
        if(!(marks&2)&&v==='calamus')return followClue(['calamus','7','7','duanwuCalamus','duanwuCalamus'],v);
        return;
      }
      if(step===3)return followClue(['bird','4','book','book','editorBird'],v);
      if([0,2,4,5,6].includes(step))return followClue(['granny','5','nongshe','nongshe','gourmand'],v);
      return;
    }
    if(rule==='envoy-sale'){
      if(!journeyActor(target)||scene!=='4'||framePath()!==envoySaleUrl||
        !['calendar','midao','home','farm','card','pack','10356','10358'].includes(v))return;
      if(v==='10356'||v==='10358'){
        if(window.BoxAPI.getProfile()?.inventory?.caps?.some(c=>String(c[0])===v))return locatePurchasedHat(v);
        return;
      }
      closeFrame();stop();
      if(v==='calendar')return openDreamTrial();
      if(v==='midao')return topTrip('midao',()=>document.getElementById('ironGuard')?.click());
      if(v==='home')return window.BoxSocial?.goHome?.();
      if(v==='farm')return window.BoxSocial?.goHome?.({scene:'farm'});
      if(v==='card')return openYinweiFrame('canvas/yinwei/kunta.html?view=bag','隐卫背包');
      return topTrip('meditationRoom',()=>openYinweiFrame('canvas/yinwei/training.html?view=pack','道场行囊','meditationRoom'));
    }
    if(rule==='crater-rescue'){
      if(!journeyActor(target)||['dada','divingroom'].includes(scene)||
        framePath()!==rescueUrl)return;
      if(v==='pack'){
        closeFrame();stop();
        return topTrip('meditationRoom',()=>openYinweiFrame('canvas/yinwei/training.html?view=pack','道场行囊','meditationRoom'));
      }
      if(v==='midao'){
        closeFrame();stop();return topTrip('midao',()=>document.getElementById('ironGuard')?.click());
      }
      return toPumice(v);
    }
    if(rule==='crater'){
      if(!journeyActor(target,true)||scene==='dada'||scene==='divingroom'||
        !/^canvas\/crater\/index\.html\?v=video-490#(?:book|mayor|louis|spinach)$/.test(framePath()))return;
      const step=window.BoxAPI.getProfile()?.summerStories?.crater?.step??0;
      if(step===3)return toPumice(v);
      return followClue([['mayor','4','townHall','townHall','mayor'],['louis','3','3','3','lu88West'],
        ['spinach','4','matou','quay','pierSpinach']][step],v);
    }
    function towardMine(){
      if(scene==='peanutmine'){closeFrame();return;}
      if(scene==='peanutplanet'){closeFrame();stop();return journeyDoor(scene,'mine');}
      return followClue(['mine','10','10','planet','planet'],v);
    }
    if(rule==='daily'){
      if(!journeyActor(target,true)||framePath()!==dailyPage||!['book','honey','sweep','cow'].includes(v))return;
      closeFrame();stop();
      if(v==='book')return window.BoxMissions?.open();
      return v==='honey'?openBook(v):openDaily(v);
    }
    if(rule==='yard-errands'){
      const src=framePath(),sweep=src===errandPage+'sweep';
      if(!journeyActor(target,true)||!sweep&&src!==errandPage+'cow')return;
      if(v!=='daily'&&(['dada','divingroom'].includes(scene)||
         !(sweep?['friends','home','yambean']:['friends','xiaoniu']).includes(v)))return;
      closeFrame();stop();
      if(v==='daily')return openDaily();
      if(v==='friends')return window.BoxSocial?.findFriends?.();
      if(v==='home')return window.BoxSocial?.goHome?.({scene:'home'});
      const to=sweep?'square':'ranch';
      return topTrip(to,()=>journeyDoor(to,v));
    }
    if(rule==='otter'){
      const a=journeyActor(target,true);
      if(!a||framePath()!==bookPage(rule)||!notebooks.otter[2].includes(v)||
         v!=='missions'&&['dada','divingroom'].includes(scene))return;
      closeFrame();stop();
      if(v==='missions')return (window.BoxMissions?.openOtterBook||window.BoxMissions?.open)?.();
      const cap=travelGear.shark;
      if(v==='shark')return showGear(cap,ownsGear(cap));
      if(v==='inn'&&(mapPermission('8')||!ownsGear(cap)))return guideTravel('8','请先戴上鲨鱼帽。');
      if(v==='theater'){
        if(['home','homeEarly'].includes(scene)&&a.owner===a.account&&(window.BoxOnline?.room?.owner||a.account)===a.account)
          return window.BoxTheater?.open();
        return window.BoxSocial?.goHome({scene:'home'});
      }
      const spot={inn:'xiaoma',book:'editorBird',5:'kela',coffee2:'kitchenPantry',nongshe:'kitchenCook',snowMount:'digTreasure'}[v];
      if(spot)return topTrip(v,()=>journeyDoor(v,spot));
      const shore=v==='beach',door={4:'quay',tribe:shore?'tribeO':v==='fruit'?'isleFruit':'tribeTrade',
        dinosaur:shore?'dinosaurO':'tribe',beach:shore?'isleCompass':'dinosaur',stonehenge:'stonehengeO',
        mouth:'dragonMouthO',forest:'forestO'}[scene];
      if(door)return journeyDoor(scene,door);
      if(scene==='matou')return document.getElementById('dada')?.focus();
      if(onPhantom())return travelTo('dinosaur');
      return topTrip('4',()=>journeyDoor('4','quay'));
    }
    if(rule==='dream-monster'){
      const path=bookPage(rule),pick=/^[24567]$/;
      if(!journeyActor(target,true)||!notebooks[rule][2].includes(v)||
         framePath()!==path&&!(pick.test(scene)&&framePath()===path+'#pickup')||
         v!=='missions'&&['dada','divingroom'].includes(scene))return;
      closeFrame();stop();
      if(v==='missions')return (window.BoxMissions?.openDreamBook||window.BoxMissions?.open)?.();
      if(v==='helmet')return showGear(travelGear.space,ownsGear(travelGear.space));
      if(v==='10'&&(mapPermission(v)||!ownsGear(travelGear.space)))return guideTravel(v,'请先戴上太空头盔。');
      return topTrip(v,()=>pick.test(v)?dreamHere():v==='10'?openBook(rule):journeyDoor(v,v==='book'?'editorBird':'qiDada'));
    }
    if(Object.hasOwn(notebooks,rule)){
      if(!journeyActor(target,true)||scene==='dada'||scene==='divingroom'||
         !notebooks[rule][2].includes(v)||framePath()!==bookPage(rule)&&
         !(rule==='honey'&&scene==='square'&&framePath()===bookPage(rule)+'#yambean'))return;
      if(rule==='caterpillar'){
        if(v==='ranch'&&scene!=='5'||v==='ballRoom'&&scene!=='8')return;
        if(v==='8'||v==='ballRoom'){
          const denied=mapPermission('8')||(!ownsGear(travelGear.shark)&&'请先到码头借鲨鱼帽。');
          if(denied){closeFrame();stop();return guideTravel('8',denied);}
        }
      }
      if(rule==='demon-seal'){
        if(!journeyActor(target))return;
        const area=v==='gate'&&scene==='8'?'8':v;
        if((area==='8'||area==='10')&&mapPermission(area)){
          closeFrame();stop();return guideTravel(area,mapPermission(area));
        }
        if(v==='gate'){
          const id={8:'ditch',ditch:'mosGate',volcano:'mosLava',dinosaur:'dinosaurO',mouth:'dragonMouthO',forest:'forestO'}[scene];
          if(!id)return;
          closeFrame();stop();return journeyDoor(scene,id);
        }
      }
      if(v==='mine')return towardMine();
      closeFrame();stop();
      if(rule==='honey'){
        if(v==='friends')return window.BoxSocial?.findFriends?.();
        return topTrip('square',()=>{
          if(v==='yambean')return journeyDoor('square',v);
          const sign=document.getElementById('beeIncubator');
          sign?.focus();if(sign?.getAttribute('aria-label'))markDuty(sign);
        });
      }
      if(v==='mouth')return towardMouth();
      return topTrip(v,()=>openBook(rule));
    }
    if(rule==='bean'){
      const from=framePath();
      if(!journeyActor(target,true)||scene==='dada'||scene==='divingroom')return;
      if(v==='book'&&(scene==='4'&&from===dreamMapUrl||scene==='gamehall'&&from===clawUrl)){
        closeFrame();return openBeanStory();
      }
      if(from!==beanUrl)return;
      if(v==='claw'&&scene==='gamehall'){closeFrame();return openYinweiFrame(clawUrl,'抓娃娃机',scene);}
      if(!['oasis','5','2','gamehall','4'].includes(v))return;
      closeFrame();stop();return topTrip(v,v==='4'?openDreamMap:openBeanStory);
    }
    if(rule==='horn'){
      if(!journeyActor(target,true)||v!=='square'||scene==='dada'||scene==='divingroom'||
        !/^canvas\/horn\/index\.html\?v=video-478#(?:book|show)$/.test(framePath()))return;
      return followClue(['square','4','square','square','squareHorn'],v);
    }
    if(rule==='buzz'){
      if(!journeyActor(target,true))return;
      const src=framePath();
      if(!/^canvas\/casebook\/index\.html\?v=video-303#buzz-(?:book|snack|eight|calf)$/.test(src))return;
      const step=window.BoxAPI.getProfile()?.summerStories?.buzz?.step??0;
      return followClue([['snack','2','2','parkSnack','parkSnack'],['eight','10','peanutplanet','planet','inventor8p'],
        ['calf','5','ranch','ranch','xiaoniu']][step],v);
    }
    if(rule==='plank'){
      if(!journeyActor(target,true))return;
      const src=framePath();
      if(!/^canvas\/casebook\/index\.html\?v=video-303#plank-(?:book|board|bird|panda)$/.test(src))return;
      const step=window.BoxAPI.getProfile()?.summerStories?.plank?.step??0;
      const board=['board','1','1','summerBoard','summerBoard'];
      return followClue([board,['bird','4','book','book','editorBird'],board,
        ['panda','7','treeHouse','treeHouse','pandaGod'],board][step],v);
    }
    if(rule==='pond'){
      const src=framePath();
      if(!journeyActor(target,true)||!/^canvas\/pond\/index\.html\?v=video-307#(?:book|agua|west|pond|thorn|rope|tiger)$/.test(src))return;
      const frog=window.BoxAPI.getProfile()?.summerStories?.frog||{},step=frog.step??0;
      if(v==='wand'&&step===11)return locateMagicItem('princessWand');
      if(step===2&&v==='thorn'){
        if(['dada','divingroom'].includes(scene))return;
        if(scene==='tribe')return followClue(['thorn','dinosaur','tribe','tribe','frogBriar'],v);
        const door={beach:'dinosaur',dinosaur:'tribe',matou:'dada',4:'quay',
          forest:'forestO',mouth:'dragonMouthO',stonehenge:'stonehengeO'}[scene];
        if(door){
          closeFrame();stop();
          if(scene==='matou')return document.getElementById('dada')?.focus();
          return document.getElementById(door)?.click();
        }
        closeFrame();stop();
        if(onPhantom())return travelTo('dinosaur');
        return topTrip('4',()=>journeyDoor('4','quay'));
      }
      if(v==='exit'&&(step===2&&scene==='tribe'||step===5&&scene==='blackHole')){
        const door=document.getElementById(scene==='tribe'?'tribeO':'blackHoleO');
        if(door&&!door.hidden){closeFrame();stop();return door.click();}
        return;
      }
      if(v==='play'&&step===8&&scene==='boomzone'){
        closeFrame();stop();return document.getElementById('saoleiPickPurple')?.focus({preventScroll:true});
      }
      const agua=['agua','7','7','frogJump','frogJump'],west=['west','3','3','frogPrincess','frogPrincess'],
        pond=['pond','7','7','frogPond','frogPond'],tiger=['tiger','6','boomzone','mineField','leiTiger'];
      return followClue([agua,west,null,west,agua,['rope','10','blackHole','blackHole','frogTwine'],
        pond,tiger,tiger,tiger,pond,pond][step],v);
    }
    if(rule==='gala'){
      if(!journeyActor(target)||scene!=='square'||
         framePath()!=='canvas/gala/index.html?v=video-596')return;
      if(v==='station'){closeFrame();stop();return topTrip('1',()=>openSports('closing'));}
      if(v!=='home'||window.BoxAPI.getProfile()?.summerStories?.gala?.step!==1)return;
      const denied=mapPermission('mushroom1');
      if(denied)return modal('五彩环纪念家具',denied);
      closeFrame();stop();return window.BoxHome?.galaVisit?.();
    }
    if(rule==='galaxy-trail'){
      if(!journeyActor(target,true)||framePath()!=='canvas/galaxy-log/index.html?v=video-473')return;
      const sites={gamehall:['2','gamehall'],coffee:['3','cafe'],ranch:['5','ranch'],inn:['8','inn'],
        colaShip:['8','colaShip'],spaceStation:['10','spaceStation'],peanutplanet:['10','planet'],'10':['10']};
      if(!Object.hasOwn(sites,v))return;
      const [area,door]=sites[v],denied=mapPermission(area);
      closeFrame();stop();
      if(denied)return guideTravel(area,denied);
      if(scene===v)return;
      if(!door)return travelTo(area);
      return topTrip(area,()=>journeyDoor(area,door));
    }
    if(rule==='pearl-search'){
      const src=framePath();
      if(!journeyActor(target,true)||!/^canvas\/pearls\/index\.html\?v=video-472#(?:guide|rabbit|bag|mimi|gather)$/.test(src))return;
      const hunt=window.BoxAPI.getProfile()?.pearlHunt;
      if(v==='mail'&&hunt?.phase==='search'){
        const denied=mapPermission('mail');
        if(denied)return modal('邮寄食材',denied);
        closeFrame();stop();
        const open=()=>{
          const p=window.BoxAPI.getProfile();
          if(scene==='mail'&&p?.account===target.account&&p.server===target.server)window.BoxPost?.open('parcel');
        };
        return scene==='mail'?open():travelTo('mail',{onReady:open});
      }
      if(v==='rabbit')return followClue(['rabbit','3','coffee','cafe','baobaotu'],v);
      if(v==='mimi'){
        if(hunt?.phase!=='select')return;
        if(mapPermission('8')){closeFrame();stop();return guideTravel('8',mapPermission('8'));}
        return followClue(['mimi','8','ballRoom','ballRoom','mimi'],v);
      }
      const places={'12041':['nongshe','volcano','treeHouse','baozipu'],'12042':['8','ditch','7'],'12043':['5','3','matou']};
      if(hunt?.phase!=='search'||!places[hunt.id]?.includes(v))return;
      const [area,door]=({nongshe:['5'],volcano:['6'],treeHouse:['7'],baozipu:['3'],ditch:['8'],matou:['4','quay']})[v]||[v];
      if(mapPermission(area)){closeFrame();stop();return guideTravel(area,mapPermission(area));}
      closeFrame();stop();
      if(scene===v)return;
      if(v===area)return travelTo(v);
      return topTrip(area,()=>journeyDoor(area,door||v));
    }
    if(rule==='potion'){
      const pages=window.BoxScenes?.potion,src=framePath(),profile=window.BoxAPI.getProfile();
      if(!pages||!journeyActor(target,true)||!src?.startsWith(potionPage)||scene==='dada'||scene==='divingroom')return;
      const from=src.slice(potionPage.length);
      if(!Object.hasOwn(pages.chapters,from))return;
      if(v==='book'){
        closeFrame();stop();return window.BoxMissions?.open?.(undefined,false,true,from);
      }
      const clue=pages.active(profile.summerStories);
      if(v==='backOasis'&&from==='remedy'&&!clue&&profile.summerStories?.remedy?.step===7){
        closeFrame();stop();return topTrip('oasis');
      }
      if(!clue)return;
      if(v==='continue'&&from!==clue.story){
        closeFrame();return openPotion(clue.story);
      }
      if(from!==clue.story||v!==clue.room)return;
      // Use the ordinary connecting doors in neighbouring rooms.
      const path={'3':{'4':'westright'},'4':{'3':'eastleft'},matou:{'4':'quayO'}};
      if(path[scene]?.[v]){closeFrame();stop();return journeyDoor(scene,path[scene][v]);}
      const [area,door]=({matou:['4','quay'],square:['4','square']})[v]||[v,'potionClue'];
      return followClue([v,area,v,door,'potionClue'],v);
    }
    if(window.BoxGlass?.chapters.some(chapter=>chapter.key===rule)){
      const src=framePath();
      if(!journeyActor(target,true)||!/^canvas\/looking-glass\/index\.html\?v=video-477#(?:book|clue)$/.test(src)||
        scene==='dada'||scene==='divingroom')return;
      const clue=window.BoxGlass?.active(window.BoxAPI.getProfile()?.summerStories);
      if(!clue||rule!==clue.chapter.key)return;
      if(rule==='secret'&&clue.step===3&&v==='pantry'){
        closeFrame();stop();
        if(scene==='coffee2')return journeyDoor('coffee2','kitchenPantry');
        if(scene==='coffee')return journeyDoor('coffee','cafe2');
        return topTrip('3',()=>journeyDoor('3','cafe'));
      }
      if(v!==clue.room)return;
      if(clue.area==='8'&&mapPermission('8')){
        closeFrame();stop();return guideTravel('8',mapPermission('8'));
      }
      if(v==='tribe'&&scene!=='tribe'){
        const door={beach:'dinosaur',dinosaur:'tribe',matou:'dada',4:'quay',
          forest:'forestO',mouth:'dragonMouthO',stonehenge:'stonehengeO'}[scene];
        closeFrame();stop();
        if(door)return journeyDoor(scene,door);
        if(onPhantom())return travelTo('dinosaur');
        return topTrip('4',()=>journeyDoor('4','quay'));
      }
      return followClue([v,clue.area,clue.room,clue.door,'glassClue'],v);
    }
    if(rule==='captain'){
      const src=framePath();
      if(!journeyActor(target,true)||!/^canvas\/captain\/index\.html\?v=video-469#(?:book|mino|mimi|xiaoniu|xiaoma)$/.test(src))return;
      const step=window.BoxAPI.getProfile()?.summerStories?.captain?.step??0;
      if(step===3&&v==='friends'){
        closeFrame();stop();return window.BoxSocial?.toggle();
      }
      const mino=['mino','5','nongshe','nongshe','captainMino'],cow=['xiaoniu','5','ranch','ranch','xiaoniu'];
      const clue=[mino,['mimi','8','ballRoom','ballRoom','mimi'],cow,cow,['xiaoma','8','inn','inn','xiaoma'],mino][step];
      if(!clue||clue[0]!==v)return;
      if(clue[1]==='8'&&mapPermission('8')){
        closeFrame();stop();return guideTravel('8',mapPermission('8'));
      }
      return followClue(clue,v);
    }
    if(rule==='mirage'){
      const from=framePath();
      if(!journeyActor(target,true)||!/^canvas\/mirage\/index\.html\?v=video-466#(?:book|cave|tao|lens|bird)$/.test(from))return;
      const step=window.BoxAPI.getProfile()?.summerStories?.mirage?.step??0;
      if(step===3&&v==='island'&&scene!=='mouth'){
        closeFrame();stop();return towardMouth();
      }
      if(step===2&&v==='mine')return towardMine();
      const cave=['cave','9','9','mirageSpinach','mirageSpinach'];
      const tao=['tao','3','mall','boxMall','shopkeeper'];
      if(step===3&&scene==='mouth')return followClue(['lens','mouth','mouth','mirageLook','mirageLook'],v);
      return followClue([cave,tao,tao,null,['bird','4','book','book','editorBird'],cave][step],v);
    }
    if(rule==='summer'){
      if(!journeyActor(target,true))return;
      const from=framePath(),book=window.BoxAPI.getProfile()?.summerStories?.rings;
      const step=book?.step??0;
      if(scene==='termitarium'&&from==='canvas/island/index.html#shop'&&v==='tao'&&step===3){
        closeFrame();return openSummer('tao');
      }
      if(!/^canvas\/summer\/index\.html\?v=video-305#(?:book|spinach|mayor|rings|tao|pail)$/.test(from))return;
      if(v==='yambean'&&step===6)return followClue(['yambean','4','square','square','yambean'],v);
      if(v==='gift'&&step===6){
        const here=npcSyncIdentity(),identity=npcIdentityEpoch;
        closeFrame();stop();handbookAction('inventory');
        return Promise.resolve().then(()=>{
          if(!npcPageHidden&&identity===npcIdentityEpoch&&npcSameContext(here,npcSyncIdentity()))
            window.BoxInventory?.locateItem?.('16044');
        });
      }
      const route=[
        ['spinach','3','coffee','cafe','summerSpinach'],['mayor','4','townHall','townHall','mayor'],
        ['rings','10','spaceStation','spaceStation','summerRings'],['tao','6','termitarium','termitarium','antMarket'],
        ['pail','3','factory','westSide','summerPail']
      ];
      return followClue(route[step===5?2:step],v);
    }
    if(rule==='mariana'){
      const from=framePath();
      if(!journeyActor(target)||
        !/^canvas\/mariana\/index\.html\?v=video-251#(?:book|stationMaster|mayor|alarmPrint|bag)$/.test(from))return;
      if(v==='press'&&window.BoxAPI.getProfile()?.marianaAlert===3){closeFrame();return openReporters(scene==='townHall'?'mayor':'book');}
      const areas={stationMaster:['1'],alarmPrint:['8','ditch'],mayor:['4','townHall']};
      if(!Object.hasOwn(areas,v))return;
      const [area,roomId=area]=areas[v];
      const next=scene===roomId?v:scene===area?roomId:null;
      const door=next&&document.getElementById(next);
      if(next&&(!door||door.hidden))return;
      closeFrame();stop();
      if(v==='alarmPrint'&&mapPermission('8'))return guideTravel('8',mapPermission('8'));
      if(door)return door.click();
      return travelTo(area);
    }
    if(rule==='father-gift'){
      if(!journeyActor(target)||!/^canvas\/father-gift\/index\.html\?v=video-762#(?:book|lonelyGhost|pandaGod)$/.test(framePath()))return;
      if(v==='pandaGod')return followClue([v,'7','treeHouse','treeHouse',v],v);
      if(v!=='lonelyGhost')return;
      // 太空头盔经黑洞的另一扇门也能登船。手记不替玩家换帽、租帽或直接传送到舱内。
      const space=['space','10007'].includes(String(profile.outfit?.hat||profile.hat||''));
      const area=space?'blackHole':'8',denied=mapPermission(area);
      if(scene!=='colaShip'&&denied){closeFrame();stop();return guideTravel(area,denied);}
      return followClue([v,area,'colaShip',space?'colaShip2':'colaShip',v],v);
    }
    if(rule==='blessings'){
      const from=framePath();
      if(!journeyActor(target)||
        !/^canvas\/blessings\/index\.html\?v=video-249#(?:book|yambean|xiaoma|lonelyGhost|mimi|zuozuo|bag)$/.test(from))return;
      const places={yambean:'square',xiaoma:'inn',lonelyGhost:'colaShip',mimi:'ballRoom',zuozuo:'ditch'};
      if(!Object.hasOwn(places,v))return;
      const exits={inn:'innO',colaShip:'colaShipO',ballRoom:'ballroomO',ditch:'ditchO'};
      const area=v==='yambean'?'4':'8',place=places[v];
      const next=scene===place?v:scene===area?place:area==='8'&&Object.hasOwn(exits,scene)?exits[scene]:null;
      const door=next&&document.getElementById(next);
      if(next&&!door)return;
      closeFrame();stop();
      if(door)return door.click();
      return travelTo(area);
    }
    if(rule==='water-mirror'){
      const from=framePath();
      if(!journeyActor(target)||
        !/^canvas\/water-mirror\/index\.html\?v=video-237#(?:book|xiaoma|zuozuo|pandaGod|mirrorStone)$/.test(from))return;
      // Guide the player through the existing doors, never jump into a
      // side room or bypass the shark-cap check and the arrival walk.
      if(v==='book'){
        if(!window.BoxMissions?.open)return;
        closeFrame();stop();return window.BoxMissions.open();
      }
      const to={xiaoma:'inn',zuozuo:'ditch',pandaGod:'treeHouse',mirrorStone:'ditch'};
      if(!Object.hasOwn(to,v))return;
      const area=to[v]==='treeHouse'?'7':'8';
      const door=scene===to[v]?v:scene===area?to[v]:area==='8'&&['inn','ditch'].includes(scene)?scene+'O':null;
      if(door&&!document.getElementById(door))return;
      closeFrame();stop();
      if(door)return document.getElementById(door)?.click();
      return travelTo(area);
    }
    if(rule==='phantom'){
      if(!journeyActor(target,true))return;
      const from=framePath();
      if(scene==='lightyear'&&from==='canvas/lightyear/index.html?v=video-227#gate'&&v==='kiosk'){
        closeFrame();stop();return topTrip('bank',()=>window.onSceneHotspot('phantomKiosk'));
      }
      if(scene!=='bank'||from!=='canvas/phantom/index.html?v=video-227')return;
      if(v==='book'){closeFrame();stop();return topTrip('lightyear',()=>window.onSceneHotspot('starGate'));}
      if(v==='flight'&&onPhantom()){closeFrame();return travelTo('dinosaur');}
      return;
    }
    if(rule==='mook'){
      if(!journeyActor(target)||!['book','coffee2'].includes(scene)||
        framePath()!=='canvas/paint/reader.html?v=video-507'||
        !['first','unity','wings-rush','wings-course','wings-pollen'].includes(v))return;
      closeFrame();stop();return openSports(v);
    }
    if(rule==='diy'){
      const actor=npcSyncIdentity();
      if(v!=='stone'||npcPageHidden||window.BoxScenes?.loading||scene!=='factory'||actor.scene!==scene||
        target?.account!==actor.account||target.scene!==scene||target.server!==actor.server||
        framePath()!=='canvas/paint/reader.html?v=video-507#diy')return;
      const denied=mapPermission('paintingRoom');if(denied)return modal('系统提示',denied);
      closeFrame();stop();
      return topTrip('paintingRoom',()=>drawingDesk('stone'));
    }
    if(rule==='panda'){
      const from=framePath()||'';
      const actor=npcSyncIdentity(),room=window.BoxOnline?.room;
      if(npcPageHidden||window.BoxScenes?.loading||scene!=='treeHouse'||actor.scene!==scene||
        !window.BoxOnline?.ready||room?.scene!==scene||room.server!==actor.server||
        !from.startsWith(growthPage)||!/^(?:#(?:quiz|lab|book|paper-\d{2,8}))?$/.test(from.slice(growthPage.length)))return;
      const places={pitch:'7',park:'2',wetland:'7',library:'book',thanks:'paintingRoom'};
      if(!Object.hasOwn(places,v))return;
      closeFrame();stop();
      return topTrip(places[v],v==='thanks'?()=>window.onSceneHotspot('gratitudeWall'):v==='pitch'?()=>openYinweiFrame('canvas/soccer/index.html?v=video-208','多人足球','7'):null);
    }
    if(rule==='travel-gear'){
      const f=$('#game2 iframe'),here=npcSyncIdentity();
      if(!Object.hasOwn(travelGear,v)||npcPageHidden||window.BoxScenes?.loading||here.scene!==scene||
          !/^canvas\/mall\/mall\.html(?:#(?:mooncake|snailcar))?$/.test(f?.getAttribute('src')||'')||
          here.scene!==target?.scene||here.server!==target.server||here.account!==target.account)return;
      const store=f.contentWindow?.BoxMallStore,state=store?.state;
      if(!state?.ready||state.pending||state.wallet?.pending)return;
      const gear=travelGear[v],bag=!!ownsGear(gear);
      if(!bag&&mapPermission(gear.room))return modal('系统提示',mapPermission(gear.room));
      closeFrame();return showGear(gear,bag);
    }
    if(rule==='marbles'){
      const here=npcSyncIdentity(),p=window.BoxAPI.getProfile();
      const id=['20001','20002','20003'].find(key=>v===[here.account,here.server,key].join(':'));
      if(!id||npcPageHidden||here.scene!=='midao'||p?.scene!==here.scene||scene!==here.scene||
          window.BoxScenes?.loading||framePath()!==marbleUrl)return;
      closeFrame();handbookAction('inventory');
      return queueMicrotask(()=>{
        if(!npcPageHidden&&npcSameContext(here,npcSyncIdentity()))window.BoxInventory?.locateMedicine?.(id);
      });
    }
    if(rule==='summer-sale'){
      const actor=journeyActor(target);
      if(!actor||scene!=='mall'||framePath()!==summerSaleUrl||
         !['ice','10160','10161','10162','10163'].includes(v))return;
      const ids=v==='ice'?[v,'10159']:[v];
      if(!window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>ids.includes(String(row[0]))))return;
      const epoch=npcIdentityEpoch;
      closeFrame();stop();handbookAction('inventory');
      return Promise.resolve().then(()=>{
        if(!npcPageHidden&&epoch===npcIdentityEpoch&&npcSameContext(actor,npcSyncIdentity()))
          window.BoxInventory?.locateHat?.(ids);
      });
    }
    if(rule==='auction'){
      const p=npcSyncIdentity(),room=window.BoxOnline?.room;
      if(!['zuma','10037','10038','10086','10031'].includes(v)||scene!=='pyramid'||scene!==p.scene||npcPageHidden||window.BoxScenes?.loading||
        target?.account!==p.account||target.server!==p.server||target.scene!==scene||
        !window.BoxOnline?.ready||room?.scene!==scene||room.server!==p.server||
        framePath()!==auctionUrl)return;
      if(v!=='zuma'){
        if(!window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>String(row[0])===v))return;
        const epoch=npcIdentityEpoch;
        closeFrame();stop();handbookAction('inventory');
        return Promise.resolve().then(()=>{
          if(!npcPageHidden&&epoch===npcIdentityEpoch&&npcSameContext(p,npcSyncIdentity()))
            window.BoxInventory?.locateHat?.([v]);
        });
      }
      closeFrame();stop();
      const generation=frameEpoch;
      return launchGame('zuma',()=>!npcPageHidden&&generation===frameEpoch&&scene==='pyramid'&&
        !window.BoxTravel?.active&&npcSameContext(p,npcSyncIdentity()));
    }
    if(rule==='bulls'||rule==='moon'){
      const moon=rule==='moon',from=knowledgeBoardUrl+(moon?'#moon':'');
      const actor=npcSyncIdentity(),room=window.BoxOnline?.room;
      if(!(moon?['knowledge','board','sesame','story']:['knowledge','moon']).includes(v)||npcPageHidden||window.BoxScenes?.loading||actor.scene!==scene||
        target?.account!==actor.account||target.server!==actor.server||target.scene!==scene||
        !window.BoxOnline?.ready||room?.scene!==scene||room.server!==actor.server||
        framePath()!==from)return;
      if(v==='sesame'||v==='story'){
        const place=v==='sesame'?'4':'book',denied=mapPermission(place);
        if(denied)return modal('系统提示',denied);
        closeFrame();stop();
        return topTrip(place,()=>place==='4'?document.getElementById('npc-sesame')?.click()
          :openYinweiFrame('canvas/paint/story.html?v=video-777#moon','投稿箱','book'));
      }
      closeFrame();
      if(v==='moon')return openMoonTrail();
      if(v==='board')return openKnowledgeBoard();
      return window.BoxKnowledge?.open();
    }
    if(rule==='mini-rank'){
      const file=framePath()||'';
      if(!journeyActor(target,true))return;
      if(v==='league'&&file.split('#')[0]==='canvas/moodnote/index.html?v=video-776'){
        closeFrame();return openMiniRanks();
      }
      if(v==='wall'&&(file===scoreboardUrl||fromMiniRanks(file))){
        closeFrame();return openMedals('minigame');
      }
      return;
    }
    if(rule==='scoreboard'&&fromMiniRanks(framePath())){
      if(!journeyActor(target,true)||!miniRanks.includes(v))return;
      return gameTrip(v,target,false,'mini',framePath());
    }
    if(rule==='scoreboard'||rule==='playhouse')return gameTrip(v,target,rule==='playhouse');
    if((rule==='energy'||rule==='rally')&&v==='wall'){
      if(!framePath()?.startsWith('canvas/'+rule+'/index.html'))return;
      closeFrame();return openMedals('rally');
    }
    if(rule==='kuntaLessons'||rule==='saga')return leaveLesson(v,target,rule==='saga');
    if(rule==='kuntaClub'){
      if(/^(?:10199|1020[0-5])$/.test(v)){
        if(!journeyActor(target,true)||!framePath()?.startsWith('canvas/kunta-club/index.html?')||
           !window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>Array.isArray(row)&&String(row[0])===v))return;
        return locatePurchasedHat(v);
      }
      const war=/^war-([1-9]\d{0,14})$/.exec(v);
      if(war||v==='pack'){
        const actor=journeyActor(target,true);
        if(!actor||!framePath()?.startsWith('canvas/kunta-club/index.html?'))return;
        closeFrame();stop();
        const denied=mapPermission(war?'tang':'meditationRoom');
        if(denied)return modal('昆塔手册',denied);
        if(war)return clubWar(actor,Number(war[1]));
        return topTrip('meditationRoom',()=>openYinweiFrame('canvas/yinwei/training.html?view=pack','我的道场 · 行囊','meditationRoom'));
      }
      const src=framePath();
      if(!src?.startsWith('canvas/kunta-club/index.html?')||
        !['post','teams','bag','guard','dojo','whisper','lessons'].includes(v))return;
      closeFrame();
      if(v==='lessons')return openClubLessons();
      if(v==='bag'){
        handbookAction('inventory');
        // Focus only after the regular backpack click has refreshed its grid.
        return queueMicrotask(()=>window.BoxInventory?.locateHat?.(['scarfw','10028']));
      }
      const to=v==='guard'||v==='whisper'?'midao':v==='dojo'?'meditationRoom':'9';
      const denied=mapPermission(to);
      if(denied)return modal('昆塔手册',denied);
      const next=()=>{
        if(scene!==to)return;
        if(v==='teams')return window.BoxTeams?.open();
        if(v==='post')return window.onSceneHotspot('kungFuPost');
        if(v==='guard')return document.getElementById('ironGuard')?.click();
        if(v==='whisper')return openWhisper();
        if(v==='dojo')return openYinweiFrame('canvas/yinwei/kunta.html','我的昆塔',to);
      };
      return scene===to?next():travelTo(to,{onReady:next});
    }
    if(rule==='homeTree'){
      if(!framePath()?.startsWith('canvas/home-tree/index.html')||
        !['1','square','home','wall'].includes(v)||!['1','square'].includes(scene))return;
      closeFrame();
      if(v==='wall')return openMedals();
      if(v==='home')return window.BoxSocial?.goHome?.();
      const denied=mapPermission(v);if(denied)return modal('家园树',denied);
      if(scene!==v)return travelTo(v,{onReady:()=>window.onSceneHotspot(v==='1'?'sharingBoard':'homeTree')});
      return;
    }
    if(rule==='energy'){
      if(!framePath()?.startsWith('canvas/energy/index.html')||!['1','square'].includes(v))return;
      const denied=mapPermission(v);
      closeFrame();
      if(denied)return modal('能量中心',denied);
      if(v!==scene)return travelTo(v);
      return;
    }
    if(rule==='rallyMail'){
      if(!framePath()?.startsWith('canvas/rally-mail/index.html'))return;
      if(v==='guide'){closeFrame();return openRally('guide');}
      if(v!=='1')return;
      const denied=mapPermission(v);closeFrame();
      if(denied)return modal('龙虎邀请',denied);
      return scene==='1'?openRallyMail():travelTo('1',{onReady:openRallyMail});
    }
    if(rule==='rally'&&v==='invite'){
      if(!framePath()?.startsWith('canvas/rally/index.html'))return;
      closeFrame();return openRallyMail();
    }
    if(rule==='rally'){
      if(!framePath()?.startsWith('canvas/rally/index.html')||
        !['1','square','treeHouse','snowMount'].includes(v))return;
      const denied=mapPermission(v);
      if(denied)return modal('龙争虎斗',denied);
      closeFrame();
      if(v!==scene)return travelTo(v);
      return;
    }
    if(rule==='memory'){
      if(!framePath()?.startsWith('canvas/memory/index.html'))return;
      if(v==='wall'){closeFrame();return openMedals();}
      if(!memoryStops.includes(v))return;
      const denied=mapPermission(v);
      if(denied)return modal('记忆小太阳',denied);
      closeFrame();
      if(v!==scene)return travelTo(v);
      return;
    }
    if(rule==='duty'||rule==='traffic'){
      const traffic=rule==='traffic';
      if(!Object.hasOwn(traffic?officerDoors:dutyDoors,scene))return;
      const p=npcSyncIdentity(),room=window.BoxOnline?.room;
      if(npcPageHidden||window.BoxScenes?.loading||p.scene!==scene||target?.account!==p.account||
        target.server!==p.server||target.scene!==scene||!window.BoxOnline?.ready||room?.scene!==scene||
        room.server!==p.server||framePath()!==(traffic?trafficUrl(scene):dutyUrl))return;
      if(v==='wall'){closeFrame();return openMedals(traffic?'traffic':undefined);}
      if(!(traffic?officerDoors[scene]:dutyDoors[scene].slice(1)).includes(v))return;
      const sign=document.getElementById(v);
      if(!sign?.isConnected||sign.dataset.sceneHotspot!=='true'||!sign.getAttribute('aria-label'))return;
      closeFrame();return markDuty(sign);
    }
    if(rule==='medals'){
      const src=framePath()||'';
      if(v==='wall'&&scene==='townHall'&&src.startsWith('canvas/paint/reader.html')){
        closeFrame();return openMedals();
      }
      if(!src.startsWith('canvas/medals/index.html'))return;
      const fromWall=src.startsWith(medalsPage)&&/^(?:#(?:rally|ring|traffic|career|chefBook|trial|weapon|mask|minigame|challenge|challenge2|challenge3|challenge4))?$/.test(src.slice(medalsPage.length));
      if(v==='cap-bag'||v==='cap-mall'){
        if(!fromWall||!journeyActor(target,true))return;
        const held=window.BoxAPI.getProfile().inventory?.caps?.some(r=>Array.isArray(r)&&
          travelGear.space.ids.includes(String(r[0]))&&(r.length<4||r[3]==='Infinity')&&r[4]==null);
        closeFrame();
        if(!!held!==(v==='cap-bag'))return modal('盒帽系列','盒帽栏已变化，请重新打开荣誉墙。');
        return showGear(travelGear.space,!!held);
      }
      if(v==='friend-spar'||v==='friend-collect'||v==='friend-collect2'||v==='friend-collect3'||v==='friend-collect4'){
        const actor=fromWall&&journeyActor(target,true);
        if(!actor)return;
        if(v==='friend-spar')return friendSparring();
        closeFrame();stop();
        const open=()=>openYinweiFrame(achievementPage+'#friends'+v.slice('friend-collect'.length),'成就达人 · 挑战好友',scene);
        return actor.owner||actor.teamId?topTrip('midao',open):open();
      }
      if(v==='mini'||miniRanks.some(k=>v==='mini-'+k)){
        if(!fromWall||!journeyActor(target,true))return;
        closeFrame();return openMiniRanks(v==='mini'?'':v.slice(5));
      }
      if(/^mask-(?:tower-[1-9]|guanhai|chengzhiyuan|zhangyan|zhangfei|zhangxiu|xushu|pulse|cicada|area-(?:[156789]|10))$/.test(v)){
        if(!journeyActor(target,true)||!fromWall)return;
        const tower=v.startsWith('mask-tower-'),hunt=v==='mask-zhangxiu'||v==='mask-xushu';
        const id=v.startsWith('mask-area-')?Number(v.slice(10)):
          ({'mask-pulse':1,'mask-cicada':1,'mask-guanhai':2301,'mask-chengzhiyuan':2303,'mask-zhangyan':2302,'mask-zhangfei':2302})[v];
        const to=tower?'towerHall':hunt?'9':({2301:'6',2302:'pyramid',2303:'termitarium'}[id]||trialScenes[id]);
        const denied=mapPermission(to);
        if(denied)return modal('面具勋章',denied);
        closeFrame();stop();
        return topTrip(to,()=>{
          if(hunt)return window.onSceneHotspot('huntPoster','招募勇士');
          if(!tower)return window.onSceneHotspot('expedition'+id,'面具挑战',{scene:to,expedition:id});
        });
      }
      if(/^weapon-(?:broom|610200(?:04|08|09|11|23|31|32))$/.test(v)){
        if(!journeyActor(target,true)||!fromWall)return;
        closeFrame();stop();return openYinweiFrame('canvas/yinwei/kunta.html?view=bag#'+v,'隐卫装备合成',scene);
      }
      if(/^trial-(?:tower-[1-9]|area-(?:[1-9]|1[0-4])|guard)$/.test(v)){
        if(!journeyActor(target,true)||!fromWall)return;
        const id=Number(v.split('-')[2]),area=v.startsWith('trial-area-'),guard=v==='trial-guard';
        const to=guard?'midao':area?trialScenes[id]:'towerHall',denied=mapPermission(to);
        if(denied)return modal('隐卫试炼',denied);
        closeFrame();stop();
        return topTrip(to,()=>{
          if(guard)return document.getElementById('ironGuard')?.click();
          if(area)return window.onSceneHotspot('expedition'+id,'勇者试炼',{scene:to,expedition:id});
        });
      }
      if(v==='chef-hats'){
        if(!fromWall||!journeyActor(target,true))return;
        closeFrame();return openCareer(false,'chef-hats');
      }
      if(v==='careers'||/^career-(?:football|chef|gamer|angel|racer)$/.test(v)){
        if(!journeyActor(target,true)||!fromWall)return;
        closeFrame();return openCareer(false,v==='careers'?'':v.slice(7));
      }
      if(v==='summer-post'){
        if(!fromWall||!journeyActor(target))return;
        closeFrame();stop();
        return openFrame('canvas/moodnote/index.html?v=video-776#recruit','暑期小交警报名');
      }
      if(v==='traffic'||v==='station-duty'||v==='post-5'||v==='post-7'||v==='post-1'||v==='post-4'){
        if(!fromWall||!journeyActor(target))return;
        if(v==='station-duty'){
          if(!Object.hasOwn(officerDoors,scene))return;
          closeFrame();stop();
          return openYinweiFrame(trafficUrl(scene),'小交警指路台',scene);
        }
        const to=v==='traffic'?'1':v.slice(5),denied=mapPermission(to);
        if(denied)return modal('小交警',denied);
        closeFrame();stop();
        return topTrip(to,()=>to==='4'?journeyDoor(to,'quay'):openMedals('traffic'));
      }
      if(v==='arena'){
        const current=npcSyncIdentity(),room=window.BoxOnline?.room;
        if(npcPageHidden||window.BoxScenes?.loading||current.scene!==scene||!window.BoxOnline?.ready||
          room?.scene!==scene||room.server!==current.server||
          !fromWall)return;
        if(scene==='leitai'){closeFrame();return window.onSceneHotspot('ringRecord');}
        const to=scene==='midao'?'midao':'1',denied=mapPermission(to);
        if(denied)return modal('擂台赛',denied);
        closeFrame();stop();
        return topTrip(to,()=>{
          const gate=document.getElementById(to==='1'?'secretWay':'ringGate');
          if(gate?.isConnected&&gate.getAttribute('aria-label'))markDuty(gate);
        });
      }
      if(v==='flag'){closeFrame();return openFlag();}
      if(v==='duty'){
        const to=dutyDoors[scene]?scene:'2',denied=mapPermission(to);
        if(denied)return modal('轮值板',denied);
        closeFrame();stop();return topTrip(to,()=>window.onSceneHotspot(dutyDoors[to][0]));
      }
      if(v==='suns'){closeFrame();return openMemory();}
      if(v==='rally'){closeFrame();return openRally('guide');}
      if(v==='citizen'){closeFrame();return window.BoxMissions?.openCitizen();}
      if(!['rules','home'].includes(v))return;
      const denied=mapPermission(v==='rules'?'townHall':'home');
      if(denied)return modal('荣誉墙',denied);
      closeFrame();
      if(v==='home')return scene==='home'&&(!profile.visitOwner||profile.visitOwner===profile.account)?
        window.BoxYard?.openGuide?.():window.BoxSocial?.goHome?.();
      const read=()=>window.onSceneHotspot('citizenRules','公民守则');
      return scene==='townHall'?read():travelTo('townHall',{onReady:read});
    }
    if(rule==='beeKing'){
      if(v!=='home'||!framePath()?.startsWith('canvas/bee-king/index.html'))return;
      if(mapPermission(v))return modal('蜂王的求助',mapPermission(v));
      closeFrame();return window.BoxSocial?.goHome?.();
    }
    if(rule==='puzzle'){
      if(scene!=='gamehall'||!framePath()?.startsWith('canvas/puzzle/index.html'))return;
      if(v==='camp')return openWhisper();
      if(v==='card')return openFrame('canvas/moodnote/index.html?v=video-776#puzzle','密语推推卡');
      if(v!=='midao')return;
      closeFrame();return travelTo('midao',{onReady:openWhisper});
    }
    if(rule==='paddock'){
      if(scene!=='raceTrack'||!framePath()?.startsWith('canvas/driving_license/paddock.html'))return;
      if(v==='garageBook'&&typeof carId==='string'&&/^4003[0-3]$/.test(carId)){
        closeFrame();window.BoxCompanions?.openGarage(carId);
      }
      if(v==='chargeFriend'||v==='middleDriving'||v==='drivingTest'){
        closeFrame();window.onSceneHotspot(v);
      }
      return;
    }
    if(v==='garageBook'&&rule==='carPaint'&&framePath()?.startsWith('canvas/car-paint/index.html')){
      if(framePath()===shipPaintUrl){
        if(scene!=='colaShip'||!journeyActor(target))return;
        const p=window.BoxAPI.getProfile(),id=p.outfit?.hat;
        closeFrame();
        return window.BoxCompanions?.openGarage(p.inventory.transports.some(r=>r?.[0]===id)?id:'40029');
      }
      closeFrame();window.BoxCompanions?.openGarage(profile.outfit?.hat);return;
    }
    if(v==='garageBook'&&rule==='charge'&&framePath()?.startsWith('canvas/charge/index.html')){
      closeFrame();window.BoxCompanions?.openGarage(carId);return;
    }
    let url,title;
    const ops=Object.hasOwn(window.BoxScenes.scenes,v)?window.BoxScenes.scenes[v].ops:[];
    if(rule==='crystal'){
      const idol=framePath()==='canvas/crystal/index.html?v=video-785#pyramid';
      if(idol?(scene!=='pyramid'||!journeyActor(target)):framePath()!=='canvas/crystal/index.html')return;
      if(idol&&v==='ringPack'){
        if(window.BoxAPI.getProfile()?.inventory?.items?.some(row=>String(row?.[1])==='12044'&&
          (row[3]===undefined||Number.isSafeInteger(row[3])&&row[3]>0&&row[3]<=1000000)))return locateMagicItem('12044');
        return;
      }
      if(!idol&&v==='spiritCall'&&journeyActor(target,true)){
        closeFrame();stop();return privateCall?.start();
      }
      if(!idol&&v==='6'&&journeyActor(target,true)){
        closeFrame();stop();return topTrip('6');
      }
      if(v==='spiritBook'){closeFrame();return window.BoxCompanions?.openSpirits();}
      if(v!=='treeHouse')return;
      url='canvas/crystal/index.html';title='个性精灵 · 魔法水晶球';
    }else if(rule==='growth'){
      if(!framePath()?.startsWith('canvas/growth/index.html'))return;
      if(framePath()===growthPage+'#affinity'){
        if(scene!=='treeHouse'||!journeyActor(target))return;
        if(v==='mine')return towardMine();
      }
      if(v==='blackHole'){
        if(v!==scene&&mapPermission(v)){closeFrame();return travelTo(v);}
        url='canvas/bhcatch/index.html';title='捕捉成长剂';
      }else if(v==='treeHouse'||v==='coffee2'||v==='townHall'){
        url=growthPage;title=v==='treeHouse'?'合成成长剂':v==='coffee2'?'食品收购机':'身份证打印';
      }else return;
    }else if(rule==='pearl'){
      if(!framePath()?.startsWith('canvas/pearls/index.html'))return;
      if(v==='10'||v==='blackHole'&&mapPermission(v)){closeFrame();return travelTo(v);}
      if(v==='ditch'&&mapPermission('8')){
        closeFrame();
        if(scene==='dada'||scene==='divingroom')return modal('找珍珠',mapPermission('8'));
        if(scene==='matou')return modal('找珍珠','先在码头租一顶鲨鱼帽，再去马里亚纳。');
        return travelTo('matou');
      }
      if(v==='coffee'||v==='ditch'){
        url='canvas/pearls/index.html?v=video-472#bag';title=v==='coffee'?'抱抱兔的委托':'鱼头骨的贝壳';
      }else if(v==='treeHouse'||v==='blackHole'){
        url=v==='treeHouse'?'canvas/alchemy/index.html':'canvas/bhcatch/index.html';
        title=v==='treeHouse'?'炼金锅':'捕捉成长剂';
      }else if(v==='peanutmine'&&scene===v){
        closeFrame();return window.BoxMining?.openMine();
      }else return;
    }else if(rule==='tower'&&/^tower[1-9]F$/.test(v)&&Number.isSafeInteger(target)&&ops.some(o=>(o.battle??(v==='tower1F'?towerTargets[o.id]:null))===target)){
      url='canvas/yinwei/tower.html?target='+target;title='使命之塔备战';
    }else if(rule==='explore'&&Number.isSafeInteger(target)&&ops.some(o=>o.expedition===target)){
      url='canvas/yinwei/expedition.html?area='+target;title='隐卫探险';
      if(Number.isSafeInteger(depth)&&depth>=1&&depth<=6)url+='&depth='+depth;
    }else if(rule==='partner'){
      if(v!=='gamehall'||!framePath()?.startsWith('canvas/whisper/index.html')||!ops.some(o=>o.id==='jigsaw'))return;
      url='canvas/puzzle/index.html?v=video-178#book';title='最佳密语拍档';
    }else if(rule==='energySale'&&v==='volcano'){
      if(!framePath()?.startsWith('canvas/energy/index.html')||!ops.some(op=>op.id==='qiDada'))return;
      url='canvas/oasis/index.html?v=video-184';title='七大大的旧货铺';
    }else if(rule==='whisper'&&v==='volcano'){
      if(!framePath()?.startsWith('canvas/whisper/index.html')||!ops.some(op=>op.id==='qiDada'))return;
      url='canvas/oasis/index.html';title='七大大的旧货铺';
    }else if(rule==='charge'&&(v==='volcano'||v==='raceTrack')){
      const sender=$('#game2 iframe');
      if(!sender?.getAttribute('src')?.startsWith('canvas/charge/index.html')||!ops.some(op=>op.id===(v==='volcano'?'chargeCar':'chargeFriend')))return;
      const hash=typeof carId==='string'&&/^[A-Za-z0-9_-]{1,50}$/.test(carId)?'#'+carId:'';
      url='canvas/charge/index.html'+hash;title=v==='volcano'?'电霸充电机':'朋友充电';
    }else if(v==='tower1F'&&['rank','forge'].includes(rule)){
      url='canvas/yinwei/trainer.html';title='小强训练师';
    }else if(!['nongshe','gamehall','bag','friends'].includes(v))return;
    const denied=v===scene?'':mapPermission(v);
    closeFrame();
    if(denied){modal('系统提示',denied);return;}
    if(v==='friends')return window.BoxSocial?.toggle();
    if(v==='bag')return openYinweiFrame('canvas/yinwei/kunta.html?view=bag','隐卫背包');
    const epoch=frameEpoch,account=profile.account,server=profile.server;
    const arrive=()=>{if(url&&scene===v&&frameEpoch===epoch&&profile.account===account&&profile.server===server)openYinweiFrame(url,title,v);};
    if(scene===v)return arrive();
    if(scene==='1'&&window.BoxTravel?.profiles?.[v])return travelTo(v,url?{onReady:arrive}:undefined);
    window.BoxScenes.load(v,{onReady:arrive});
  }
  window.addEventListener('message',e=>{const sender=$('#game2 iframe');if(!sender||e.origin!==location.origin||e.source!==sender.contentWindow)return;if(e.data?.type==='box-world:journey-go'){goJourney(e.data);return;}if(e.data?.type==='box-world:share-drawing'||e.data?.type==='box-world:artist-cap'){
      const p=window.BoxAPI.getProfile(),{account,server,id}=e.data;
      if(scene!=='paintingRoom'||!p||p.account!==account||p.server!==server||p.scene!==scene||
        !['','#stone','#gallery','#color','#spring'].some(hash=>sender.getAttribute('src')===drawingUrl+hash))return;
      if(e.data.type==='box-world:artist-cap'){
        if(e.data.hat!==undefined&&e.data.hat!=='olympicArtist')return;
        const gear={ids:[e.data.hat||'springArtist']};
        if(!ownsGear(gear))return;
        closeFrame();return showGear(gear,true);
      }
      if(typeof id!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))return;
      return openFrame('canvas/moodnote/index.html?v=video-776#drawing-'+id,'涂鸦推推');
    }
    if(e.data?.type==='box-world:treasure-exit'){
      const p=window.BoxAPI.getProfile();
      if(scene!=='spiritRoom'||![treasureUrl,treasureUrl+'#wetland'].includes(sender.getAttribute('src'))||p.account!==e.data.account||p.server!==e.data.server||String(p.visitOwner||p.account)!==p.account)return;
      if(e.data.next==='incubator'&&(typeof e.data.eggId!=='string'||!/^[\w-]{12,80}$/.test(e.data.eggId)))return;
      closeFrame();
      if(e.data.next==='course')window.BoxCompanions?.openCourse?.();
      else if(e.data.next==='warehouse')window.BoxCompanions?.openTreasuryStorage?.(e.data.focus);
      else if(e.data.next==='incubator')window.BoxCompanions?.openIncubator(true,{eggId:e.data.eggId});
      else if(e.data.next==='sports')openSports('diamonds');
      else if(e.data.next==='task')window.BoxMissions?.open('1014');
      else if(e.data.next==='bag')window.BoxCompanions?.openSpirits();
      return;
    }
    if(e.data?.type==='box-world:lemon-bag'){
      const p=window.BoxAPI.getProfile(),item=e.data.item;
      if(sender.getAttribute('src')==='canvas/lemon-hats/index.html?v=video-504'&&['book','coffee2'].includes(scene)&&
         p?.scene===scene&&p.account===e.data.account&&p.server===e.data.server&&scene===e.data.scene&&
         ['10369','10370','10374'].includes(item)&&ownsGear({ids:[item]})){
        closeFrame();return showGear({ids:[item]},true);
      }
      return;
    }
    if(e.data?.type==='box-world-close-game')leaveGameFrame();if(e.data?.type==='box-world-game-scene'&&e.data.scene==='mouth'){return finishDragonClimb(sender,e.data.score);}if(e.data?.type==='box-world:yinwei-mission-nav'&&['dada','divingroom'].includes(scene)){closeFrame();modal('系统提示',mapPermission(e.data.scene));return;}if(e.data?.type==='box-world:yinwei-mission-nav'&&['midao','meditationRoom','towerHall','tower1F'].includes(e.data.scene)){closeFrame();const epoch=frameEpoch;window.BoxScenes?.load(e.data.scene,{onReady:()=>{if(frameEpoch!==epoch)return;if(e.data.scene==='tower1F')openYinweiFrame('canvas/yinwei/tower.html?target=1000','使命之塔备战','tower1F');else if(e.data.scene==='meditationRoom'&&['training','pack'].includes(e.data.view))openYinweiFrame('canvas/yinwei/training.html'+(e.data.view==='pack'?'?view=pack':''),'隐卫训练',e.data.scene);else if(e.data.scene==='meditationRoom'&&e.data.view==='sparring')openYinweiFrame('canvas/yinwei/sparring.html','道场切磋',e.data.scene);else if(e.data.scene==='meditationRoom'&&e.data.view==='duels')openYinweiFrame('canvas/yinwei/index.html?view=duels'+(e.data.combatMode==='kunta'?'&combatMode=kunta':''),'隐卫道场',e.data.scene);else if(e.data.view==='kunta')openYinweiFrame('canvas/yinwei/kunta.html','我的昆塔',e.data.scene);}});}if(e.data?.type==='box-world:yinwei-missions-updated'&&String(e.data.account)===String(window.BoxAPI.getProfile()?.account)&&Number.isSafeInteger(e.data.revision)&&e.data.revision>=0)window.dispatchEvent(new CustomEvent('box:yinwei-missions-updated',{detail:{account:e.data.account,revision:e.data.revision}}));if(e.data?.type==='box-world:profile')window.BoxAPI.refresh().catch(reportError);});
  $('#disabledItem').onclick=()=>{stop();return openYinweiFrame('canvas/yinwei/kunta.html?view=bag','隐卫背包');};
  $('#tangBtn').onclick=()=>{if(scene==='dada'){modal('系统提示','船上危险！不能乱走！');return;}closeAll();stop();window.BoxTeams?.open();};
  function handbookAction(id){
    const required={room:()=>window.BoxSocial?.goHome&&window.BoxScenes?.load,farm:()=>window.BoxSocial?.goHome&&window.BoxScenes?.load,appearance:()=>window.BoxAppearance?.open,spirits:()=>window.BoxCompanions?.openGuide&&window.BoxSocial?.goHome&&window.BoxScenes?.load,garage:()=>(window.BoxGarageEntry?.init||window.BoxGarageGrowth?.openGuide)&&window.BoxSocial?.goHome&&window.BoxScenes?.load};
    if(required[id]&&!required[id]())return false;
    closeAll();stop();
    if(id==='map')return openWorldMap();
    if(id==='news'){openFrame(newsUrl,'往期盒报');return true;}
    if(id==='shop'){openFrame('canvas/mall/mall.html','盒子商城');return true;}
    if(id==='inventory'){$('#backpack').click();return true;}
    if(id==='room'){return window.BoxSocial.goHome({scene:'mushroom1'});}
    if(id==='farm'){return window.BoxSocial.goHome({scene:'farm'});}
    if(id==='appearance'){window.BoxAppearance.open();return true;}
    if(id==='spirits'){return window.BoxSocial.goHome({scene:'spiritRoom',onReady:()=>window.BoxCompanions.openGuide()});}
    if(id==='garage'){return window.BoxSocial.goHome({scene:'garage',onReady:()=>window.BoxGarageGrowth.openGuide()});}
    if(id==='yinwei'){const epoch=frameEpoch;return window.BoxScenes.load('meditationRoom',{onReady:()=>{if(frameEpoch===epoch)openYinweiFrame('canvas/yinwei/kunta.html','我的昆塔','meditationRoom');}});}
    return false;
  }
  function refreshGiftLabel(){const el=$('#tbGift');if(el)el.setAttribute('aria-label',scene==='garage'?'小车礼包来蛋蛋':scene==='farm'?'农场好礼送不停':'在线礼包');}
  $('#tbRescue').onclick=openRescue;
  const castleIcon=document.createElement('button'),castleCaption=document.createElement('span');
  castleIcon.type='button';castleIcon.className='topBtn';castleIcon.id='tbCastle';
  castleCaption.textContent='古堡';castleIcon.append(castleCaption);$('#topBar').append(castleIcon);
  topButton('tbCastle','勇闯幽灵古堡',()=>openGhostCastle());
  const giftControl=$('#tbGift');giftControl.setAttribute('role','button');giftControl.tabIndex=0;refreshGiftLabel();
  giftControl.onclick=()=>{closeAll();stop();if(scene==='garage')window.BoxTimedEvents?.openGarageGifts();else if(scene==='farm')window.BoxTimedEvents?.openFarmGifts();else window.BoxTimedEvents?.openOnline();};giftControl.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();giftControl.click();}});
  var iceDailyButton=document.createElement('button');iceDailyButton.id='iceDailyButton';iceDailyButton.className='scene-hotspot';iceDailyButton.type='button';iceDailyButton.hidden=scene!=='6';iceDailyButton.setAttribute('aria-label','领取每日冰弹');iceDailyButton.innerHTML='<img src="life/timed-ice-icon.png" alt=""><span>领取冰弹</span>';iceDailyButton.onclick=()=>{closeAll();stop();window.BoxTimedEvents?.openIce();};$('#mapContainer').append(iceDailyButton);
  $('#tbSecret').title='公民打造';$('#tbSecret').setAttribute('role','button');$('#tbSecret').setAttribute('aria-label','公民打造');$('#tbSecret').tabIndex=0;$('#tbSecret').onclick=()=>{closeAll();stop();window.BoxCraft?.open();};$('#tbSecret').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('#tbSecret').click();}});
  // 顶栏只是入口。到场、入会、开始战斗和领取奖励仍由各自场景确认。
  function closeTopShelf(restore=false){
    if(!topShelf)return;
    const {panel,button}=topShelf;
    topShelf=null;panel.remove();
    button.setAttribute('aria-expanded','false');button.removeAttribute('aria-controls');
    if(restore)button.focus();
  }
  function outsideShelf(e){
    if(topShelf&&!topShelf.panel.contains(e.target)&&!topShelf.button.contains(e.target))closeTopShelf();
  }
  document.addEventListener('click',outsideShelf,true);
  document.addEventListener('focusin',outsideShelf,true);

  function topTrip(to,arrive){
    if(npcPageHidden||window.BoxTravel?.active)return;
    const denied=mapPermission(to);
    if(denied)return modal('系统提示',denied);
    if(scene===to)return arrive?arrive():modal('系统提示','已经在'+window.BoxScenes.name+'了！');
    const from=npcSyncIdentity(),identity=npcIdentityEpoch,epoch=frameEpoch;
    const current=()=>!npcPageHidden&&epoch===frameEpoch&&npcSyncIdentity().account===from.account&&identity===npcIdentityEpoch;
    return travelTo(to,{
      beforeCommit:()=>current()&&npcSameContext(from,npcContext()),
      onReady:()=>{if(arrive&&current()&&scene===to&&window.BoxScenes?.current===to)arrive();}
    });
  }
  async function topMook(){
    closeAll();stop();
    if(scene!=='book'){
      const denied=mapPermission('book');
      if(denied)return modal('盒子MOOK',denied);
      const from=npcSyncIdentity(),generation=npcGeneration,epoch=frameEpoch;
      const go=await modal('盒子MOOK','去盒子书屋读《盒子生活志》吗？',['取消','去书屋']);
      if(!go||!npcSameContext(from,npcSyncIdentity())||generation!==npcGeneration||epoch!==frameEpoch)return;
    }
    return topTrip('book',()=>window.onSceneHotspot('mook','盒子MOOK'));
  }
  function shelfItems(page){
    if(page==='winter')return [
      ['圣诞树的魔咒','到中央车站领帽和编织圣诞袜','canvas/station-tree/tree.svg',
        ()=>topTrip('1',()=>window.onSceneHotspot('holidayTree','神奇圣诞树'))],
      ['元旦乐翻天','打造幸运锤，砸金蛋','canvas/winter-eggs/gold.svg',()=>openWinterEggs(true)],
      ['平安果的祝福','回小家院子找平安果','life/yard/apple.svg',()=>window.BoxSocial?.goHome?.()]
    ];
    if(page==='college')return [
      ['新蛋上路','练习换场景、买东西、戴帽子','UI/gui/guide.svg',()=>window.BoxHandbook?.open('newcomer')],
      ['盒子职业','学足球、做菜，试试游戏、救援和赛车','UI/bb_button/profession.png',()=>$('#professionBtn').click()],
      ['知识大富翁','参加本轮答题','UI/knowledge/notice-native.svg',()=>window.BoxKnowledge?.open()],
      ['牛盒榜','看本服答对榜和抢答榜','canvas/bulls/trophy.svg',openKnowledgeBoard],
      ['小游戏风云榜','看七项排行，选一款挑战','UI/gameIcon_1.png',()=>openYinweiFrame(scoreboardUrl,'小游戏风云榜')],
      ['盒子校园','前往教学楼和实验楼','UI/expeditions/student.svg',()=>topTrip('boxSchool')]
    ];
    if(page==='saga'){
      const foe=(name,place,art,room,id)=>['黄巾怪 · '+name,'前往'+place+'备战','UI/expeditions/'+art+'.svg',
        ()=>topTrip(room,()=>window.onSceneHotspot('expedition'+id,name,{scene:room,expedition:id}))];
      return [
        ['三国体验任务','查进度，找委托人','UI/gui/scroll.png',()=>openYinweiFrame(sagaPage+'&guide=1','大闹三国 · 体验任务')],
        ['三国穿越图','去盒子书屋翻看十九座城','UI/bb_button/map.png',
          ()=>topTrip('book',()=>window.BoxLibrary?.openAtlas?.())],
        foe('张梁','吐哈拉沙漠','zhangliang','6',2301),
        foe('张角','金字塔','zhangjiao','pyramid',2302),
        foe('张宝','白蚁窝','zhangbao','termitarium',2303),
        ['大战华雄','前往昆塔山洞看招募帖','canvas/yinwei/assets/hunt/huaxiong.svg',
          ()=>topTrip('9',()=>window.onSceneHotspot('huntPoster','招募勇士'))]
      ];
    }
    const pass=window.BoxAPI.getProfile()?.inventory?.items?.some(r=>Array.isArray(r)&&String(r[1])==='12067'&&(r[3]===undefined||r[3]>0));
    return [
      ['昆塔手册',pass?'查看令牌和隐卫进度':'去昆塔山洞找锦囊入会','UI/gui/tower.png',
        ()=>pass?openKuntaClub():topTrip('9',openKuntaClub)],
      ['堂花名册','查找、加入或管理堂','UI/bb_button/kunta.png',()=>$('#tangBtn').click()],
      ['昆塔秘籍','复习六课，前往道场','UI/tower/book.svg',()=>openYinweiFrame(lessonPage,'昆塔秘籍')],
      ['使命之塔','前往选层大厅','UI/tower/bishop.svg',()=>topTrip('towerHall')],
      ['每日隐卫探险','去六个探险点找今日礼包','UI/gui/gift.png',openTrailGift],
      ['隐卫运气榜','领礼包、玩隐卫扭蛋机','UI/tower/general.svg',openFortune],
      ['大闹三国宝典','穿越图、体验任务、黄巾怪与华雄','UI/gui/scroll.png',()=>showTopShelf('saga')]
    ];
  }
  function showTopShelf(page,peek=false){
    const college=page==='college',winter=page==='winter';
    const button=$(winter?'#tbWinter':college?'#tbCollege':'#tbTower');
    if(!peek){closeAll();stop();}
    const panel=document.createElement('section'),title=winter?'双诞嘉年华':college?'盒子学院':page==='saga'?'大闹三国宝典':'昆塔';
    panel.id='topShelf';panel.className='top-shelf '+page;
    panel.setAttribute('role','group');panel.setAttribute('aria-label',title);
    const state=topShelf={button,panel,context:npcSyncIdentity(),peek};
    button.setAttribute('aria-expanded','true');button.setAttribute('aria-controls',panel.id);
    const controls=[];
    function control(label,cls,run){
      const b=document.createElement('button');b.type='button';b.className=cls;
      b.setAttribute('aria-label',label);
      b.onclick=()=>{
        if(topShelf!==state||npcPageHidden||window.BoxTravel?.active||window.BoxScenes?.loading||
          !npcSameContext(state.context,npcSyncIdentity()))return;
        closeTopShelf(true);return run();
      };
      controls.push(b);return b;
    }
    const heading=document.createElement('header');
    heading.textContent=title;
    for(const [label,tip,icon,run] of shelfItems(page)){
      const b=control(label,'shelf-entry',run);
      const img=document.createElement('img'),name=document.createElement('strong'),note=document.createElement('small');
      img.src=icon;img.alt='';name.textContent=label;note.textContent=tip;
      b.append(img,name,note);panel.append(b);
    }
    if(page==='saga'){
      const back=control('返回昆塔','shelf-back',()=>showTopShelf('tower'));
      back.textContent='‹ 返回';heading.append(back);
    }
    const x=control('关闭'+title,'shelf-close',()=>{});
    x.textContent='×';heading.append(x);panel.prepend(heading);
    panel.onclick=e=>e.stopPropagation();
    panel.onkeydown=e=>{
      e.stopPropagation();
      if(e.isComposing)return;
      if(e.repeat&&['Enter',' '].includes(e.key)){e.preventDefault();return;}
      const index=controls.indexOf(document.activeElement);
      if(e.key==='Escape'){e.preventDefault();closeTopShelf(true);return;}
      const i={ArrowDown:index+1,ArrowUp:index-1,Home:0,End:controls.length-1}[e.key];
      if(Number.isInteger(i)){e.preventDefault();controls[(i+controls.length)%controls.length].focus();}
    };
    $('#topBar').append(panel);
    if(peek){
      state.focus=()=>{state.peek=false;stop();controls[0].focus();};
      panel.onpointerleave=hideWinterPeek;
      panel.onfocusin=()=>{state.peek=false;};
    }else controls[0].focus();
  }
  function topButton(id,label,run,expand=false){
    const button=$('#'+id);if(!button)return;
    button.tabIndex=0;button.title=label;
    button.setAttribute('role','button');button.setAttribute('aria-label',label);
    if(expand)button.setAttribute('aria-expanded','false');
    button.onclick=()=>{
      if(npcPageHidden||window.BoxTravel?.active||window.BoxScenes?.loading)return;
      if(topShelf?.button===button)return topShelf.peek?topShelf.focus():closeTopShelf(true);
      yinweiOpening?.cancel();
      const denied=id==='tbTower'&&mapPermission('9');
      if(denied)return modal('昆塔',denied);
      return run();
    };
    button.onkeydown=e=>{
      if(!['Enter',' '].includes(e.key)&&!(expand&&e.key==='ArrowDown'))return;
      e.preventDefault();e.stopPropagation();
      if(!e.repeat&&!e.isComposing)button.click();
    };
  }
  topButton('tbAdventure','玩转盒子世界',()=>{closeAll();stop();window.BoxHandbook?.open();});
  topButton('tbCollege','盒子学院',()=>showTopShelf('college'),true);
  topButton('tbMember','盒子MOOK',topMook);
  topButton('tbIntel','精灵情报',()=>window.BoxWorldAtlas?.openIntel());
  topButton('tbEnvoy','密使超能力',openEnvoy);
  const ownStars=p=>['garage','farm','home'].includes(p?.scene)&&p.visitOwner===p.account&&!p.visitTeamId;
  function activityLabel(p){
    const b=$('#tbAchievement'),name=ownStars(p)?p.scene==='home'?'吉祥仙境':'活跃星':'成就达人';
    if(b&&b.dataset.room!==(ownStars(p)?p.scene:''))b.dataset.room=ownStars(p)?p.scene:'';
    if(b&&b.textContent!==name){b.textContent=name;b.title=name;b.setAttribute('aria-label',name);}
  }
  topButton('tbAchievement','成就达人',()=>{
    const p=window.BoxAPI.getProfile();
    if(ownStars(p))return p.scene==='home'?openParadise():openSummerStars();
    if(p?.visitOwner||p?.visitTeamId)return modal('成就达人','请先回到公共场景。');
    stop();return openYinweiFrame(achievementPage,'成就达人',scene);
  });
  activityLabel(window.BoxAPI.getProfile());
  // The 2012 guide opens this shelf on hover. A click, touch or keyboard
  // press pins it. Passing the pointer over the tree never closes other UI.
  function hideWinterPeek(){
    const state=topShelf;
    if(!state?.peek)return;
    setTimeout(()=>{
      if(topShelf===state&&state.peek&&!state.button.matches?.(':hover')&&!state.panel.matches?.(':hover'))closeTopShelf();
    },240);
  }
  topButton('tbSpring','新年特辑',()=>{
    if(!['1','4','5','7','newYearPlaza'].includes(scene))return;
    closeAll();stop();return topTrip('newYearPlaza',openNewYear);
  });
  topButton('tbTales','剧情任务书',()=>{closeAll();stop();window.BoxMissions?.openPandaBook?.();});
  const winterButton=$('#tbWinter');
  topButton('tbWinter','双诞嘉年华',()=>{if(winterRoom())showTopShelf('winter');},true);
  if(winterButton){
    winterButton.onpointerenter=e=>{
      if(e.pointerType!=='mouse'||!winterRoom()||topShelf||npcPageHidden||window.BoxTravel?.active||
         window.BoxScenes?.loading||yinweiOpening||$('#game2 iframe')||
         panels.some(id=>$('#'+id)?.style.display==='block')||document.querySelector('.swal-overlay--show-modal'))return;
      showTopShelf('winter',true);
    };
    winterButton.onpointerleave=hideWinterPeek;
  }
  topButton('tbSports','争霸赛分榜',()=>openSports(true));
  topButton('tbTower','昆塔 · 使命之塔',()=>showTopShelf('tower'),true);
  topButton('openMall','盒子商城',()=>openFrame('canvas/mall/mall.html','盒子商城'));
  $('#home').onclick=()=>window.BoxSocial?.goHome();
  function renderHat(){const id=profile.outfit?.hat||profile.hat||'default';window.BoxInventory?.applyHat(player,id,(3-Number(player.dataset.dir??5)+8)%8);window.BoxInventory?.applyHat($('#bpAvatar'),id,0);syncSpring();}
  let equipping=false;
  async function equipHat(id){
    if(equipping)return false;id=String(id||'default');
    if(id===(profile.outfit?.hat||profile.hat||'default')){renderHat();return true;}
    equipping=true;try{await window.BoxAPI.request('/api/profile',{method:'PATCH',body:{outfit:{hat:id}}});return true;}finally{equipping=false;}
  }
  const quayClaims=new Map();
  const mapHatClaims=new Map();
  async function claimMapHat(claim){
    const info={
      guard:{scene:'6',name:'绿色小卫士',ids:['guard','10024']},
      bee:{scene:'square',name:'蜜蜂孵化器',ids:['bee','10112'],effect:'变身小蜜蜂成功！快到朋友的小家，给花儿授粉吧！'},
      avatar:{scene:'dinosaur',name:'沉睡器',ids:['zztest','10110'],effect:'你已经戴上阿凡达帽了！去右边的恐龙丛林找找龙嘴吧！'},
      christmas:{scene:'1',name:'圣诞帽',ids:['10084']},space:{scene:'mall',name:'太空头盔',ids:['space','10007']},shark:{scene:'matou',name:'鲨鱼帽',ids:['shark','10033']}}[claim];
    const context=npcSyncIdentity();
    if(!info||npcPageHidden||context.scene!==info.scene||!context.account)return;
    if(!window.BoxOnline?.ready){modal('系统提示','场景正在连接，请稍后再领取。');return;}
    const key=context.account+':'+claim;if(mapHatClaims.has(key))return;
    closeAll();stop();
    const slot={...context,context,identityEpoch:npcIdentityEpoch,generation:npcGeneration};mapHatClaims.set(key,slot);
    const current=()=>!npcPageHidden&&mapHatClaims.get(key)===slot&&slot.identityEpoch===npcIdentityEpoch&&slot.generation===npcGeneration&&npcSameContext(context,npcSyncIdentity());
    try{
      if(info.effect){
        const p=window.BoxAPI.getProfile();
        if(info.ids.includes(String(p.outfit?.hat))){
          if(claim==='bee'&&pollenBoard)return await beeTravel('你已经变成小蜜蜂啦！可以去朋友家给花儿授粉了。',current);
          modal(info.name,claim==='bee'?'你已经变成小蜜蜂啦！可以去朋友家给花儿授粉了。':info.effect);return;
        }
        if(claim==='avatar'){
          const have=p.inventory.caps.some(row=>info.ids.includes(String(row[0])));
          if(!await modal(info.name,'要'+(have?'戴上背包里的':'免费领取并戴上')+'阿凡达帽吗？请在沉睡器里休息一分钟，中途别移动哦！',true)||!current()||!window.BoxOnline?.ready)return;
        }
      }
      let data=await window.BoxAPI.request('/api/claims',{method:'POST',body:{claim},adoptProfile:false});
      if(!npcCanAdopt(slot,data.profile))return;
      if(claim==='avatar'&&data.sleep){
        if(!current()||!window.BoxOnline?.ready)return;
        data=await window.BoxIslandSleep.open(data,current);
        if(!data||!current()||!npcCanAdopt(slot,data.profile))return;
      }
      window.BoxAPI.adopt(data.profile);
      if(current()){
        const wearing=info.ids.includes(String(window.BoxAPI.getProfile()?.outfit?.hat));
        if(claim==='bee'&&wearing&&pollenBoard)return await beeTravel(info.effect,current);
        if(info.effect){if(wearing)modal(info.name,info.effect);return;}
        const answer=data.alreadyOwned?'你已经有'+info.name+'了，可在背包的盒帽栏使用。':wearing?'领取成功，'+info.name+'已经帮你戴上了！':'领取成功，'+info.name+'已放入背包，请在盒帽栏戴上。';
        if(claim==='space'&&!wearing)gearPrompt(travelGear.space,info.name,answer,true);
        else modal(info.name,answer);
      }
    }catch(error){
      if(!current())return;
      if(error?.code==='ALREADY_CLAIMED'){
        const answer='你已经领取过'+info.name+'，可在背包的盒帽栏使用。';
        if(claim==='space')gearPrompt(travelGear.space,info.name,answer,true);
        else modal(info.name,answer);
      }else reportError(error);
    }finally{if(mapHatClaims.get(key)===slot)mapHatClaims.delete(key);}
  }
  async function claimQuaySwim(){
    const context=npcSyncIdentity();
    if(npcPageHidden||context.scene!=='matou'||!context.account||!Number.isSafeInteger(context.server))return;
    const pending=quayClaims.get(context.account);
    if(pending&&pending.server===context.server&&pending.identityEpoch===npcIdentityEpoch)return;
    closeAll();stop();
    const slot={...context,context,identityEpoch:npcIdentityEpoch,generation:npcGeneration};
    quayClaims.set(slot.account,slot);
    const current=()=>!npcPageHidden&&quayClaims.get(slot.account)===slot&&slot.identityEpoch===npcIdentityEpoch&&slot.generation===npcGeneration&&npcSameContext(context,npcSyncIdentity());
    try{
      const data=await window.BoxAPI.request('/api/claims',{method:'POST',body:{claim:'swim'},adoptProfile:false});
      if(!npcCanAdopt(slot,data.profile))return;
      window.BoxAPI.adopt(data.profile);
      if(current()){
        const wearing=['swim','10040'].includes(String(window.BoxAPI.getProfile()?.outfit?.hat));
        modal('租借成功啦！',data.alreadyOwned?'你已经有救生圈了，可在背包的盒帽栏使用。':wearing?'呼啦救生圈已经帮你穿上了！快跟伙伴们一起向恐龙岛出发吧！':'领取成功，救生圈已放入背包的盒帽栏。');
      }
    }catch(error){
      if(current()){
        if(error?.code==='ALREADY_CLAIMED'){
          const owned=window.BoxAPI.getProfile()?.inventory?.caps?.some(row=>['swim','10040'].includes(String(row[0])));
          modal('救生圈',owned?'你已经有救生圈了，可在背包的盒帽栏使用。':'你已经领取过救生圈，不能重复领取。');
        }else reportError(error);
      }
    }finally{if(quayClaims.get(slot.account)===slot)quayClaims.delete(slot.account);}
  }
  function cancelCareer(){
    if(!pendingCareer)return;
    const {entry,tip}=pendingCareer;
    pendingCareer=null;entry.removeAttribute('aria-busy');tip.remove();
  }
  $('#professionBtn').onclick=()=>openCareer();
  async function openCareer(status=false,careerId=''){
    if(pendingCareer)return;
    closeAll();stop();
    const entry=$('#professionBtn'),tip=document.createElement('span');
    tip.className='profession-wait';tip.setAttribute('role','status');tip.textContent='正在打开盒子职业…';
    const room=npcSyncIdentity(),epoch=npcIdentityEpoch;
    const ticket=pendingCareer={entry,tip};
    entry.setAttribute('aria-busy','true');$('#mapContainer').append(tip);
    const current=()=>ticket===pendingCareer&&!npcPageHidden&&epoch===npcIdentityEpoch&&npcSameContext(room,npcSyncIdentity());
    try{
      await window.BoxSceneLoading?.prepareProfessions?.();
      if(!current())return;
      if(!window.BoxProfessions?.open)throw Error('职业模块未载入');
      cancelCareer();
      if(status&&window.BoxProfessions.openStatus)window.BoxProfessions.openStatus();
      else window.BoxProfessions.open(careerId);
    }catch{
      if(current())modal('系统提示','盒子职业暂时未能载入，请重试。');
    }finally{if(ticket===pendingCareer)cancelCareer();}
  }
  $('#spiritBtn').onclick=()=>{closeAll();window.BoxCompanions?.openSpirits();};
  // A separate sheet keeps the original paper (including its current page)
  // or the help answers in place. Never send the letter to the paper frame.
  function closeFeedback(){
    const sheet=feedbackSheet;
    if(!sheet)return;
    feedbackSheet=null;
    sheet.frame.remove();sheet.anchor.inert=sheet.inert;
    if(sheet.anchor.isConnected)sheet.focus?.focus?.({preventScroll:true});
  }
  function openFeedback(source,anchor){
    const who=npcSyncIdentity();
    if(feedbackSheet||!anchor?.isConnected||!who.account||who.scene!==scene||npcPageHidden||window.BoxScenes?.loading||window.BoxTravel?.active)return;
    const frame=document.createElement('iframe');
    frame.title='盒子信箱';frame.className='feedback-sheet';
    frame.src='canvas/feedback/index.html?v=video-216#'+source;
    feedbackSheet={frame,anchor,who,inert:anchor.inert,focus:document.activeElement};
    anchor.inert=true;
    $('#mapContainer').append(frame);
    frame.focus();
  }
  for(const type of ['box:logout','box:profile','box:scenechanged','pagehide']){
    window.addEventListener(type,()=>{
      if(!feedbackSheet)return;
      const {who}=feedbackSheet,p=npcContext();
      if(type!=='box:profile'||who.account!==p.account||who.server!==p.server||who.scene!==p.scene)closeFeedback();
    });
  }
  window.addEventListener('message',e=>{
    if(e.origin===location.origin&&e.source&&e.source===feedbackSheet?.frame.contentWindow&&e.data?.type==='box-world:feedback-close')closeFeedback();
  });
  const drawingUrl='canvas/paint/index.html?v=video-774';
  function drawingDesk(mode,label){
    return openYinweiFrame(drawingUrl+(mode?'#'+mode:''),label||'涂鸦板','paintingRoom');
  }
  const newsUrl='local-news.html?v=video-645';
  const newsQuizIssues=new Set('27 28 29 30 31 32 33 34 35 36 37 20100403 20100422 40 41 42 43 20100901 45 46'.split(' '));
  const newsPrompts={moon:'45',holiday:'46',dream:'46',school:'20100901',gratitude:'20121107'};
  function openNewsArchive(){
    show('news');
    $('#news iframe')?.remove();
    const f=document.createElement('iframe');f.title='盒报';f.src=newsUrl;
    $('#news').insertBefore(f,$('#menu-old'));
  }
  // Only the live, outer directory may invite a player to a named activity.
  // The digitised paper inside it stays offline. Never carry user-written text.
  window.addEventListener('message',e=>{
    if(e.origin!==location.origin||!e.source||feedbackSheet||!['box-world:story-prompt','box-world:news-quiz','box-world:news-letter','box-world:news-drawing','box-world:news-moon','box-world:news-auction','box-world:news-lightyear','box-world:news-gratitude','box-world:news-flag','box-world:news-sports','box-world:news-guide','box-world:news-wings','box-world:news-cupid','box-world:news-seeds','box-world:news-blessing','box-world:news-weekend','box-world:news-desk'].includes(e.data?.type))return;
    const {topic,issue,target}=e.data,actor=npcSyncIdentity(),quiz=e.data.type==='box-world:news-quiz',letter=e.data.type==='box-world:news-letter';
    const drawing=e.data.type==='box-world:news-drawing',moon=e.data.type==='box-world:news-moon';
    const bidding=e.data.type==='box-world:news-auction',starlight=e.data.type==='box-world:news-lightyear';
    const thanks=e.data.type==='box-world:news-gratitude',flag=e.data.type==='box-world:news-flag';
    const reading=e.data.intent==='read';
    if(topic==='gratitude'?e.data.type!=='box-world:story-prompt'||!['read','write'].includes(e.data.intent):
       e.data.intent!==undefined)return;
    const desk=e.data.type==='box-world:news-desk';
    const weekend=e.data.type==='box-world:news-weekend';
    const greeting=e.data.type==='box-world:news-blessing';
    const seeds=e.data.type==='box-world:news-seeds';
    const cupid=e.data.type==='box-world:news-cupid';
    const sports=e.data.type==='box-world:news-sports',guide=e.data.type==='box-world:news-guide',wings=e.data.type==='box-world:news-wings';
    if(wings?!['rush','course','pollen'].includes(e.data.match):e.data.match!==undefined)return;
    if(thanks&&!['28','29'].includes(issue))return;
    if(starlight&&issue!=='46')return;
    if((moon||bidding)&&issue!=='45')return;
    if(drawing&&(!['28','46'].includes(issue)||topic!==undefined))return;
    if(desk){
      if(issue!=='20130109'||Object.keys(e.data).some(k=>!['type','issue','target'].includes(k)))return;
    }else if(weekend){
      if(issue!==(e.data.place==='1'?'20130109':'20121128')||!weekendRooms.includes(e.data.place)||
        Object.keys(e.data).some(k=>!['type','issue','place','target'].includes(k)))return;
    }else if(greeting){
      if(issue!=='20121107'||topic!==undefined||Object.keys(e.data).some(k=>!['type','issue','target'].includes(k)))return;
    }else if(flag||sports||guide||wings||cupid||seeds){
      if(issue!==undefined||topic!==undefined)return;
    }else if(quiz||letter||drawing||moon||bidding||starlight||thanks){
      if(!newsQuizIssues.has(issue)||topic!==undefined)return;
    }else if(typeof topic!=='string'||!Object.hasOwn(newsPrompts,topic)||newsPrompts[topic]!==issue)return;
    if(actor.scene!==scene||actor.scene!==target?.scene||actor.account!==target.account||actor.server!==target.server||
       npcPageHidden||window.BoxScenes?.loading||window.BoxTravel?.active)return;
    const outside=$('#news iframe'),inside=$('#game2 iframe');
    const frame=e.source===inside?.contentWindow?inside:e.source===outside?.contentWindow&&visible($('#news'))&&!inside?outside:null;
    if(!frame||frame.getAttribute('src')!==newsUrl)return;
    if(weekend||desk){
      const to=desk?'book':e.data.place,reason=mapPermission(to);
      if(reason)return modal('系统提示',reason);
      if(frame===inside)closeFrame();else hide('news');
      stop();
      if(desk)return topTrip(to,()=>openYinweiFrame(guideDeskPage,'盒子攻略团',to));
      return visitWeekend(to);
    }
    if(greeting){
      if(frame===inside)closeFrame();else hide('news');
      stop();return window.BoxPost?.open('greeting');
    }
    if(flag||sports||guide||wings||cupid||seeds){
      if(frame===inside)closeFrame();else hide('news');
      if(seeds){stop();return topTrip('4',openEastSeeds);}
      if(cupid)return openCupid();
      if(guide)return openSports('guide');
      if(wings)return openSports('wings-'+e.data.match);
      return sports?openSports():openFlag();
    }
    if(letter)return openFeedback(issue,frame===inside?$('#game2'):$('#news'));
    if(moon){
      if(frame===inside)closeFrame();else hide('news');
      stop();return openMoonTrail();
    }
    const place=starlight?'lightyear':bidding?'pyramid':(drawing||thanks)?'paintingRoom':quiz?'treeHouse':'book',denied=mapPermission(place);
    if(denied){modal('系统提示',denied);return;}
    if(frame===inside)closeFrame();else hide('news');
    stop();
    if(starlight)return travelTo(place);
    if(thanks)return topTrip(place,()=>window.onSceneHotspot('gratitudeWall'));
    if(bidding)return topTrip(place,()=>window.onSceneHotspot('auctionHall'));
    if(drawing)return topTrip(place,()=>drawingDesk(issue==='28'?'stone':'color'));
    return topTrip(place,()=>quiz
      ?openYinweiFrame(growthPage+'#paper-'+issue,'神叨叨研究所',place)
      :openYinweiFrame('canvas/paint/story.html?v=video-777#'+(reading?'read-':'')+topic,reading?'故事泡泡机':'投稿箱',place));
  });
  $('#openNews').onclick=()=>window.BoxCinema?window.BoxCinema.toggleMenu():openNewsArchive();
  $('#openNews').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();$('#openNews').onclick();}};
  $('#mapSelect').onchange=e=>{const id=e.target.value;if(window.BoxTravel?.profiles?.[id])return travelTo(id);const denied=mapPermission(id);if(denied){modal('系统提示',denied);return false;}return window.BoxScenes?.load(id);};
  const soundDown=$('#soundDown'),soundUp=$('#soundUp');
  function paintSound(muted){soundDown.hidden=muted;soundUp.hidden=!muted;soundDown.style.display=muted?'none':'block';soundUp.style.display=muted?'block':'none';}
  async function sound(on){try{await window.BoxAPI.request('/api/profile',{method:'PATCH',body:{sound:!!on}});}catch(error){reportError(error);}}
  soundDown.onclick=()=>sound(false);soundUp.onclick=()=>sound(true);window.addEventListener('box-audio-state',e=>paintSound(e.detail.muted));paintSound(!!window.BoxAudio?.muted);
  // Only the last reply writes. Closing the conversation or walking away
  // invalidates the chain, even if a previous request already reached storage.
  const guardStory=[
    ['密道重地，闲杂人等，请勿靠近！','额，我想当隐卫。'],
    ['隐卫之路没你想的那么简单……至少你得……','吃苦耐劳，坚持不懈。相信我，我可以的！'],
    ['人倒是机灵。好吧，我先带你去个地方，跟紧啦……','⊙﹏⊙b汗！登记并前往道场']
  ];
  async function followGuard(view,reply){
    const {account,server}=view.context,epoch=frameEpoch,step=movementVersion;
    const current=()=>{
      if(!npcViewCurrent(view))return false;
      if(epoch===frameEpoch&&scene==='midao'&&step===movementVersion)return true;
      invalidateNpcPresentation();return false;
    };
    const check=data=>{
      const p=data?.profile,m=data?.yinweiMissions;
      if(p?.account!==account||p.server!==server||p.scene!=='midao'||p.visitOwner||p.visitTeamId||
         m?.account!==account||typeof m.enrolled!=='boolean'||typeof m.progress?.guard!=='boolean'||
         !(m.activeId===null||Number.isSafeInteger(m.activeId)&&m.activeId>0)){
        throw Error('密道位置尚未同步，请稍后再找铁甲守卫。');
      }
      return m;
    };
    if(!current()||view.waiting)return;
    view.waiting=true;reply.textContent='正在联系铁甲守卫…';reply.setAttribute('aria-disabled','true');
    try{
      const info=await window.BoxAPI.request('/api/yinwei/missions',{adoptProfile:false});
      if(!current())return;
      let model=check(info);
      // This is the introduction, never the distinct third mission's tower guard.
      if(model.activeId===1&&!model.progress.guard){
        const first=await window.BoxAPI.request('/api/yinwei/missions/action',{
          method:'POST',body:{action:'guard',missionId:1},adoptProfile:false
        });
        if(!current())return;
        model=check(first);
        if(model.activeId!==1||!model.progress.guard)throw Error('交谈进度已改变，请重新打开隐卫使命。');
        window.dispatchEvent(new CustomEvent('box:yinwei-missions-updated',{detail:{account,revision:model.revision}}));
      }
      if(!current())return;
      if(!model.enrolled){
        const requestId=window.crypto.randomUUID?.()||Array.from(window.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
        const signed=await window.BoxAPI.request('/api/kunta/action',{
          method:'POST',body:{action:'enroll',expectedRevision:0,requestId},adoptProfile:false
        });
        if(!current())return;
        if(signed?.kunta?.account!==account||!(signed.kunta.revision>0))throw Error('登记还未确认，请重新找铁甲守卫。');
      }
      const ticket=consumeNpcView(view,'guard');if(!ticket)return;
      finishNpcTicket(ticket);
      const target='meditationRoom';
      const samePlayer=()=>{
        const now=npcSyncIdentity();
        return !npcPageHidden&&ticket.identityEpoch===npcIdentityEpoch&&epoch===frameEpoch&&now.account===account&&now.server===server;
      };
      if(!samePlayer())return;
      const trip=window.BoxScenes.load(target,{beforeCommit:samePlayer,onReady:()=>{
        if(samePlayer())openYinweiFrame('canvas/yinwei/index.html?view=appearance&intro=1','初入隐卫道场',target);
      }});
      if(trip===false&&samePlayer())modal('铁甲守卫','登记已确认，稍后可以直接去隐卫道场选择形象。');
    }catch(error){
      if(current()){
        view.waiting=false;reply.textContent='重新确认登记，前往道场';reply.removeAttribute('aria-disabled');
        if(error?.status===401)reportError(error);
        else view.dialog.querySelector('.npcMsg').textContent=error?.message||'暂时联系不到铁甲守卫，请稍后重试。';
      }
    }
  }
  // SceneManager and RoomChecker both list these three other choices at
  // midao_1. They do not grant parts, enroll the player or skip a map gate.
  async function guardTip(view,i){
    const ticket=consumeNpcView(view,'guard-tip');
    if(!ticket||!npcTicketCurrent(ticket))return;
    const {account,server}=view.context,epoch=frameEpoch,step=movementVersion;
    const current=()=>npcTicketCurrent(ticket)&&scene==='midao'&&epoch===frameEpoch&&step===movementVersion;
    try{
      if(i===3)return openMarbles();
      if(i===5){
        ticket.phase='confirm';
        const go=await modal('白日梦工厂','要去 BOX 乐园的白日梦工厂看看吗？',['取消','去乐园']);
        if(go&&current())return topTrip('2',()=>openYinweiFrame('canvas/dreamFactory/index.html','白日梦工厂','2'));
        return;
      }
      const {profile:p,galaxy:g}=await window.BoxAPI.request('/api/galaxy',{adoptProfile:false});
      if(!current())return;
      const parts=['12021','12022','12023','12024','12025','12026'].map(id=>
        Array.isArray(g?.parts)&&g.parts.find(part=>part?.id===id));
      if(p?.account!==account||p.server!==server||p.scene!=='midao'||typeof g?.assembled!=='boolean'||
          parts.some(part=>![0,1].includes(part?.owned)))throw Error('暂时没有核对好零件，请稍后再问铁甲守卫。');
      const title='银河七号的腿';
      if(g.assembled)return modal(title,'银河七号已经组装好了，在公民背包的盒帽里可以找到它。');
      const legs=parts.slice(3).filter(part=>part.owned).length;
      const missing=['隔离罩','挖掘器','操作室','定位杆1','定位杆2','定位杆3'].filter((_,n)=>!parts[n].owned);
      ticket.phase='confirm';
      const go=await modal(title,!missing.length?'三根定位杆和其他零件都齐了！去梦乡，点花生星球，找银河七号组装机。':
        '三根定位杆就是银河七号的腿。你已找到 '+legs+' / 3 根。\n还差：'+
        missing.join('、')+'。\n戴上太空头盔去梦乡，走到零件旁拾取。',['取消','去梦乡']);
      if(go&&current())travelTo('10');
    }catch(error){if(current())reportError(error);}
    finally{finishNpcTicket(ticket);}
  }
  function otterAt(id){
    const step=window.BoxAPI.getProfile()?.otterStory?.step;
    if(!(step>0))return 0;
    const spot={inn:['xiaoma',1],tribe:['tribeTrade',2,6,7],beach:['isleCompass',3,9],
      book:['editorBird',5],5:['kela',8,10]}[scene];
    return spot&&spot[0]===id&&spot.includes(step)?step:0;
  }
  function npcDialogue(d,id,step=0){
    const opener=document.activeElement;invalidateNpcPresentation();const context=npcSyncIdentity();
    if(npcPageHidden||!context.account||!Number.isSafeInteger(context.server))return;
    const dialog=$('#dialog');dialog.replaceChildren();dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label',d.name);
    const story=id==='ironGuard'&&context.scene==='midao'&&scene==='midao'?guardStory[step]:null;
    dialog.classList.toggle('guard-talk',!!story);
    if(story)stop();
    const view={dialog,context,opener,generation:npcGeneration,controls:[],used:false};npcView=view;
    const close=document.createElement('div');close.className='close';close.setAttribute('role','button');close.tabIndex=0;close.setAttribute('aria-label','关闭');
    close.onclick=()=>{if(close.isConnected&&npcViewCurrent(view))invalidateNpcPresentation(true);};
    close.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();if(!e.repeat&&!e.isComposing)close.click();}};view.controls.push(close);
    const portrait=document.createElement('div');portrait.className='npcPhoto';portrait.style.backgroundImage=`url('${d.portrait}')`;
    const name=document.createElement('div');name.className='npcName';name.textContent=d.name;
    const msg=document.createElement('div');msg.className='npcMsg';msg.textContent=story?story[0]:d.text.replace(/<br\s*\/?>/g,'\n');dialog.append(close,portrait,name,msg);
    const actions=story?(step===0?[story[1],'隐卫使命']:[story[1]]):id==='ironGuard'?['隐卫使命','我知道了']:id==='trainer'&&context.scene==='tower1F'?['升级武器','隐卫背包','升级面具']:(d.buttons.length?d.buttons:['我知道了']);
    const routes={'包一笼':'dumplings','伊妹妹':'mailhelper','食神奶奶':'jiaozihui','阿瓜':'frogJump2'};
    const sagaIndex=step===0&&scene===context.scene&&sagaNpcs[scene]===id?actions.length:-1;
    const choices=sagaIndex<0?[...actions]:[...actions,id==='momoOasis'?'巧借东风':'三国体验任务'];
    if(story&&step===0)choices.push('霹雳弹珠','银河七号的腿','白日梦工厂');
    const waterIndex=id&&step===0&&scene===context.scene&&({inn:'xiaoma',ditch:'zuozuo',treeHouse:'pandaGod'})[scene]===id?choices.length:-1;
    if(waterIndex>=0)choices.push('水龙神的传人');
    const blessIndex=id&&step===0&&scene===context.scene&&({square:'yambean',inn:'xiaoma',ditch:'zuozuo',colaShip:'lonelyGhost',ballRoom:'mimi'})[scene]===id?choices.length:-1;
    if(blessIndex>=0)choices.push('新年送祝福');
    const flagIndex=id==='mayor'&&step===0&&scene===context.scene&&scene==='townHall'?choices.length:-1;
    if(flagIndex>=0)choices.push('红旗小卫士');
    const alertIndex=step===0&&scene===context.scene&&(id==='stationMaster'&&scene==='1'||id==='mayor'&&scene==='townHall')?choices.length:-1;
    if(alertIndex>=0)choices.push('马里亚纳告急');
    const reportIndex=step===0&&scene===context.scene&&id&&(id!=='kela'||[5,6].includes(window.BoxAPI.getProfile()?.pressTrail))&&
      ({townHall:'mayor',1:'stationMaster',treeHouse:'pandaGod',5:'kela',volcano:'qiDada'})[scene]===id?choices.length:-1;
    if(reportIndex>=0)choices.push('盒子通讯员');
    const summerIndex=step===0&&scene===context.scene&&scene==='townHall'&&id==='mayor'&&
      window.BoxAPI.getProfile()?.summerStories?.rings?.step===1?choices.length:-1;
    if(summerIndex>=0)choices.push('五彩环的秘密');
    const frogEntry=scene==='7'&&id==='frogJump'?'agua':scene==='boomzone'&&id==='leiTiger'?'tiger':'';
    const frogIndex=step===0&&scene===context.scene&&frogEntry?choices.length:-1;
    if(frogIndex>=0)choices.push('青蛙公主');
    const ropeIndex=frogIndex>=0&&frogEntry==='agua'?choices.length:-1;
    if(ropeIndex>=0)choices.push('借还跳绳','踢足球','本机跳绳');
    const galaIndex=step===0&&scene===context.scene&&scene==='square'&&id==='yambean'?choices.length:-1;
    if(galaIndex>=0)choices.push('五彩环纪念家具');
    const pumpkinIndex=galaIndex>=0?choices.length:-1;
    if(pumpkinIndex>=0)choices.push('帮地瓜雕刻南瓜');
    const honeyIndex=galaIndex>=0&&window.BoxAPI.getProfile()?.honeyStory?.step?choices.length:-1;
    if(honeyIndex>=0)choices.push('蜂蜜的诱惑');
    const plankStep=window.BoxAPI.getProfile()?.summerStories?.plank?.step;
    const plankIndex=step===0&&scene===context.scene&&(
      scene==='treeHouse'&&id==='pandaGod'&&plankStep===3||
      scene==='book'&&id==='editorBird'&&plankStep===1)?choices.length:-1;
    if(plankIndex>=0)choices.push('残缺的木板');
    const pandaEggIndex=step===0&&scene===context.scene&&scene==='treeHouse'&&id==='pandaGod'?choices.length:-1;
    if(pandaEggIndex>=0)choices.push('寻找福蛋');
    const duanwuEntry=scene==='nongshe'&&id==='gourmand'?'granny':
      scene==='book'&&id==='editorBird'&&window.BoxAPI.getProfile()?.summerStories?.duanwu?.step===3?'bird':'';
    const duanwuIndex=step===0&&scene===context.scene&&duanwuEntry?choices.length:-1;
    if(duanwuIndex>=0)choices.push('快乐过端午');
    const mirageStep=window.BoxAPI.getProfile()?.summerStories?.mirage?.step??0;
    const mirageIndex=step===0&&scene===context.scene&&(
      scene==='mall'&&id==='shopkeeper'&&[1,2].includes(mirageStep)||
      scene==='book'&&id==='editorBird'&&mirageStep===4)?choices.length:-1;
    if(mirageIndex>=0)choices.push('恐龙岛的蜃景');
    const saleIndex=step===0&&scene==='mall'&&scene===context.scene&&id==='shopkeeper'?choices.length:-1;
    if(saleIndex>=0)choices.push('1 盒币秒杀');
    const pearlIndex=step===0&&scene===context.scene&&scene==='ballRoom'&&id==='mimi'&&
      window.BoxAPI.getProfile()?.pearlHunt?.phase==='select'?choices.length:-1;
    if(pearlIndex>=0)choices.push('找珍珠');
    const captainStep=window.BoxAPI.getProfile()?.summerStories?.captain?.step;
    const captainIndex=step===0&&scene===context.scene&&(
      scene==='ballRoom'&&id==='mimi'&&captainStep===1||
      scene==='ranch'&&id==='xiaoniu'&&[2,3].includes(captainStep)||
      scene==='inn'&&id==='xiaoma'&&captainStep===4)?choices.length:-1;
    if(captainIndex>=0)choices.push('小黑妞米诺');
    const buzzStep=window.BoxAPI.getProfile()?.summerStories?.buzz?.step??0;
    const buzzEntry=scene==='2'&&id==='parkSnack'?'snack':
      scene==='peanutplanet'&&id==='inventor8p'&&buzzStep===1?'eight':
      scene==='ranch'&&id==='xiaoniu'&&buzzStep===2?'calf':null;
    const buzzIndex=step===0&&scene===context.scene&&buzzEntry?choices.length:-1;
    if(buzzIndex>=0)choices.push('防蚊小妙招');
    const sundaeIndex=buzzIndex>=0&&buzzEntry==='snack'?choices.length:-1;
    if(sundaeIndex>=0)choices.push('精灵雪糕铺');
    const craterStep=window.BoxAPI.getProfile()?.summerStories?.crater?.step??0;
    const craterIndex=step===0&&scene===context.scene&&(
      scene==='townHall'&&id==='mayor'&&craterStep===0||
      scene==='3'&&id==='lu88West'&&craterStep===1)?choices.length:-1;
    if(craterIndex>=0)choices.push('巨坑之谜');
    const caterStep=window.BoxAPI.getProfile()?.caterpillar?.step??0;
    const caterIndex=step===0&&scene===context.scene&&(
      scene==='ballRoom'&&id==='mimi'&&caterStep===0||
      scene==='treeHouse'&&id==='pandaGod'&&[2,4,5,12].includes(caterStep)||
      scene==='5'&&id==='kela'&&caterStep===6||
      scene==='mall'&&id==='shopkeeper'&&caterStep===14)?choices.length:-1;
    if(caterIndex>=0)choices.push('爱美的毛毛虫');
    const job=galaIndex>=0?'sweep':sagaIndex>=0&&scene==='ranch'?'cow':'';
    const errandIndex=job&&[1,2,3].includes(window.BoxAPI.getProfile()?.yardStories?.[job])?choices.length:-1;
    if(errandIndex>=0)choices.push(dailyNames[job]);
    const dream=window.BoxAPI.getProfile()?.dreamMonster?.step;
    const dreamIndex=!step&&scene===context.scene&&(
      scene==='book'&&id==='editorBird'&&dream===1||
      scene==='volcano'&&id==='qiDada'&&[2,4].includes(dream))?choices.length:-1;
    if(dreamIndex>=0)choices.push('梦乡惊现怪兽');
    const otter=!step&&scene===context.scene&&otterAt(id),otterIndex=otter?choices.length:-1;
    if(otter)choices.push('寂寞的水獭');
    const fatherGiftIndex=step===0&&scene===context.scene&&
      (scene==='colaShip'&&id==='lonelyGhost'||scene==='treeHouse'&&id==='pandaGod')?choices.length:-1;
    if(fatherGiftIndex>=0)choices.push('父亲节礼物');
    // Synchronous choices all recheck the same identity after focus returns.
    // Longer flows retain their ticket until their own checks finish.
    function takeChoice(phase){
      const ticket=consumeNpcView(view,phase);
      if(!ticket||!npcTicketCurrent(ticket))return false;
      finishNpcTicket(ticket);
      return true;
    }
    choices.forEach((text,i)=>{
      const b=document.createElement('div');b.className='event'+(i+1);b.textContent=text;b.setAttribute('role','button');b.tabIndex=0;view.controls.push(b);
      b.onclick=async()=>{
        if(!b.isConnected||!npcViewCurrent(view)||view.used)return;
        if(i===reportIndex||id==='kela'&&context.scene==='5'&&i===0){
          if(!takeChoice('reporters'))return;
          if(i===reportIndex)return openReporters(id);
          return window.BoxBirth?.handleHotspot('kela');
        }
        if(i===saleIndex){
          if(!takeChoice('summer-sale'))return;
          stop();
          return openYinweiFrame(summerSaleUrl,'1 盒币秒杀','mall');
        }
        if(i===pearlIndex){
          if(!takeChoice('pearl'))return;
          return openPearls('mimi');
        }
        if(i===otterIndex){
          if(takeChoice('otter')&&otterAt(id)===otter)return openBook('otter');
          return;
        }
        if(!i&&d.otterDoor){
          if(takeChoice('island'))return openIsland(d.otterDoor,d.name);
          return;
        }
        if(i===dreamIndex){
          if(takeChoice('dream')&&window.BoxAPI.getProfile()?.dreamMonster?.step===dream)return openBook('dream-monster');
          return;
        }
        if(i===caterIndex){
          if(takeChoice('caterpillar'))return openBook('caterpillar');
          return;
        }
        if(i===captainIndex){
          if(!takeChoice('captain'))return;
          return openCaptain(id);
        }
        if(i===craterIndex){
          const ticket=consumeNpcView(view,'crater');
          if(!ticket||!npcTicketCurrent(ticket)||(window.BoxAPI.getProfile()?.summerStories?.crater?.step??0)!==craterStep)return;
          finishNpcTicket(ticket);return openCrater(id==='mayor'?'mayor':'louis');
        }
        if(i===mirageIndex){
          if(!takeChoice('mirage'))return;
          return openMirage(id==='shopkeeper'?'tao':'bird');
        }
        if(i===duanwuIndex){
          if(!takeChoice('duanwu'))return;
          return openDuanwu(duanwuEntry);
        }
        if(i===sundaeIndex){
          if(!takeChoice('sundaes'))return;
          return window.BoxSundaes?.open();
        }
        if(i===buzzIndex){
          if(!takeChoice('buzz'))return;
          return openBuzz(buzzEntry);
        }
        if(i===pandaEggIndex){
          if(!takeChoice('pandaEggs'))return;
          return openPandaEggs('panda');
        }
        if(i===plankIndex){
          if(!takeChoice('plank'))return;
          return openPlank(id==='editorBird'?'bird':'panda');
        }
        if(ropeIndex>=0&&i===ropeIndex+2){
          if(takeChoice('agua-jump'))return openAguaJump();
          return;
        }
        if(i===ropeIndex){
          if(!takeChoice('rope'))return;
          stop();return openYinweiFrame('canvas/jump-rope/index.html?v=video-672','阿瓜 · 借还跳绳','7');
        }
        if(i===frogIndex){
          if(!takeChoice('pond'))return;
          return openFrog(frogEntry);
        }
        if(i===errandIndex){
          if(takeChoice(job))return openDaily(job);
          return;
        }
        if(i===honeyIndex){
          if(!takeChoice('honey'))return;
          stop();return openYinweiFrame(bookPage('honey')+'#yambean',text,scene);
        }
        if(i===pumpkinIndex){
          if(!takeChoice('pumpkin'))return;
          stop();
          return openYinweiFrame(pumpkinUrl,'帮地瓜雕刻南瓜',scene);
        }
        if(i===galaIndex){
          if(!takeChoice('gala'))return;
          stop();
          return openYinweiFrame('canvas/gala/index.html?v=video-596','五彩环纪念家具',scene);
        }
        if(i===summerIndex){
          if(!takeChoice('summer'))return;
          return openSummer('mayor');
        }
        if(i===alertIndex){
          if(!takeChoice('mariana'))return;
          return openMariana(id);
        }
        if(i===fatherGiftIndex){
          if(!takeChoice('fatherGift'))return;
          return openFatherGift(id);
        }
        if(i===blessIndex){
          if(!takeChoice('blessings'))return;
          return openBlessings(id);
        }
        if(i===flagIndex){
          if(!takeChoice('red-flag'))return;
          return openFlag();
        }
        if(i===waterIndex){
          if(!takeChoice('water-mirror'))return;
          return openWaterMirror(id);
        }
        if(i===sagaIndex){
          if(!takeChoice('saga'))return;
          stop();
          return openYinweiFrame(sagaPage,'大闹三国 · 体验任务',context.scene);
        }
        if(story){
          if(step===0&&i>=3)return guardTip(view,i);
          if(i===0&&step===guardStory.length-1)return followGuard(view,b);
          if(!takeChoice('reply'))return;
          if(i===0)npcDialogue(d,id,step+1);
          else openFrame('canvas/yinwei/index.html?view=missions','隐卫使命');
          return;
        }
        const soccer=ropeIndex>=0&&i===ropeIndex+1;
        const key=soccer?'soccer':Object.hasOwn(routes,d.name)?routes[d.name]:undefined;
        const claim=d.name==='包一笼'&&i===1;
        const pending=npcClaims.get(context.account);
        if(claim&&pending&&pending.server===context.server&&pending.identityEpoch===npcIdentityEpoch)return;
        const ticket=consumeNpcView(view,claim?'claim':'confirm');if(!ticket)return;
        if(context.scene==='peanutplanet'&&id==='inventor8p'){
          if(!npcTicketCurrent(ticket))return;
          finishNpcTicket(ticket);stop();
          return document.getElementById(i===0?'getno7Cap':'mine')?.click();
        }
        if(context.scene==='9'&&id==='jinnang'){
          if(!npcTicketCurrent(ticket))return;
          finishNpcTicket(ticket);
          if(i===0)return openKuntaClub();
          if(i===1)return openClubLessons();
          return;
        }
        if(context.scene==='mouth'&&(id==='meiYing'||id==='zyn')){
          if(!npcTicketCurrent(ticket))return;
          finishNpcTicket(ticket);
          if(id==='meiYing'&&i===2)return openEnvoy('whistle');
          return openIsland(id==='meiYing'?(i===0?'fungus':'revive'):(i===0?'light':'tide'));
        }
        if(id==='pandaGod'&&context.scene==='treeHouse'){
          if(!npcTicketCurrent(ticket))return;
          finishNpcTicket(ticket);
          return openGrowth(i===0?'lab':'quiz');
        }
        if(id==='baobaotu'&&context.scene==='coffee'){
          if(!npcTicketCurrent(ticket))return;
          finishNpcTicket(ticket);
          if(i===0)return openPearls('rabbit');
          closeAll();window.BoxMissions?.open('1036');return;
        }
        if(id==='trainer'&&context.scene==='tower1F'){
          if(!npcTicketCurrent(ticket))return;
          finishNpcTicket(ticket);stop();
          return openYinweiFrame(i===0?'canvas/yinwei/trainer.html':i===2?'canvas/yinwei/trainer.html?tab=mask':'canvas/yinwei/kunta.html?view=bag',text,context.scene);
        }
        if(id==='npc-sesame'&&context.scene==='4'||context.scene==='townHall2'&&['npc-cattle','npc-tiger'].includes(id)||
            id==='shopkeeper'&&context.scene==='mall'){
          if(!npcTicketCurrent(ticket))return;
          finishNpcTicket(ticket);
          // The two New Year visitors share a scene, not a conversation.
          // Indices below refer to the speaker's archived lines only.
          if(id==='shopkeeper'||id==='npc-sesame'&&step===0&&i===0){
            stop();openFrame('canvas/mall/mall.html'+(id==='shopkeeper'?'':'#mooncake'),'盒子商城');return;
          }
          const next=id==='npc-sesame'?(step===0?1:step===1?2+i:null):step===0&&i===0?1:null;
          const line=next===null?null:window.BoxScenes.scenes[context.scene]?.dialogues?.filter(row=>row.name===d.name)[next];
          if(line)npcDialogue(line,id,next);
          return;
        }
        if(id==='mayor'&&context.scene==='townHall'||id==='coder'&&context.scene==='factory'){
          if(npcTicketCurrent(ticket)){
            if(id==='coder'&&i===1){stop();closeAll();window.BoxMissions?.open();}
            else window.onSceneHotspot(id==='coder'?'diyBook':i===1?'protection':'citizenRules',text);
          }
          finishNpcTicket(ticket);return;
        }
        if(id==='editorBird'&&context.scene==='book'){
          if(npcTicketCurrent(ticket)){
            stop();
            if(i===0){closeAll();window.BoxMissions?.open();}
            else openYinweiFrame('canvas/paint/story.html?v=video-777#gallery','故事泡泡机','book');
          }
          finishNpcTicket(ticket);return;
        }
        if(id==='lu88West'&&context.scene==='3'||id==='lu88Beach'&&context.scene==='beach'||id==='lu88Pier'&&context.scene==='matou'){
          if(npcTicketCurrent(ticket)){
            stop();
            if(i===0)window.onSceneHotspot('lu88Sale',text);
            else if(context.scene==='3'){closeAll();window.BoxMissions?.open('1032');}
          }
          finishNpcTicket(ticket);return;
        }
        if(id==='momoOasis'&&context.scene==='oasis'&&i===0){
          if(!npcTicketCurrent(ticket))return;
          finishNpcTicket(ticket);stop();
          return openYinweiFrame('canvas/oasis/index.html?v=video-244#wind','风沙怪算术战','oasis');
        }
        if(id==='qiDada'&&context.scene==='volcano'&&i===0){
          if(npcTicketCurrent(ticket)){stop();openYinweiFrame('canvas/oasis/index.html','七大大的旧货铺','volcano');}
          finishNpcTicket(ticket);return;
        }
        if(id==='ironGuard'&&i===0){if(npcTicketCurrent(ticket))openFrame('canvas/yinwei/index.html?view=missions','隐卫使命');return;}
        if(context.scene==='2'&&i===0&&(id==='npc-boboright'||id==='parkSnack')){
          if(npcTicketCurrent(ticket)){
            stop();
            if(id==='parkSnack')window.BoxCinema?.gallery();
            else{
              const door=$('#raceTrack');
              if(door?.isConnected)window.onSceneExit('raceTrack',{clientX:845,pageY:483},door);
            }
          }
          finishNpcTicket(ticket);return;
        }
        if(id==='npc-fireworks'&&context.scene==='1'&&i===0){
          if(npcTicketCurrent(ticket))window.BoxScenes.load('newYearPlaza');
          finishNpcTicket(ticket);return;
        }
        if(id==='gourmand'&&context.scene==='nongshe'&&i===2&&text==='幽灵派对'){
          if(!npcTicketCurrent(ticket))return;
          finishNpcTicket(ticket);stop();return openYinweiFrame(ghostPartyUrl,text,'nongshe');
        }
        if(id==='gourmand'&&context.scene==='nongshe'&&i===1&&text==='食品加工机'){
          if(!npcTicketCurrent(ticket))return;
          finishNpcTicket(ticket);stop();return openYinweiFrame('canvas/kitchen/index.html',text,'nongshe');
        }
        if(id==='xiaoma'&&context.scene==='inn'&&i===0){
          try{
            if(!await modal('系统提示','目前暂不增长盒龄，是否免费入住A套餐房间？',true)||!npcTicketCurrent(ticket))return;
            const ok=()=>window.BoxOnline?.ready&&window.BoxOnline.room?.scene==='inn'&&window.BoxOnline.room.server===context.server;
            if(!ok()){modal('系统提示','潜水客栈正在连接，请稍后再试。');return;}
            // Loading closes the NPC dialog (and its ticket) on purpose.
            // Recheck the original guest, scene and socket at commit.
            const epoch=window.BoxOnline.sceneEpoch;
            const live=()=>ok()&&epoch===window.BoxOnline.sceneEpoch&&!npcPageHidden&&ticket.identityEpoch===npcIdentityEpoch&&npcSameContext(context,npcSyncIdentity());
            window.BoxScenes.load('divingroom',{beforeCommit:live});
          }finally{finishNpcTicket(ticket);}
          return;
        }
        if(id==='zuozuo'&&context.scene==='ditch'&&i===0){
          if(npcTicketCurrent(ticket))window.LocalWorldBattles?.openSupplies?.();
          finishNpcTicket(ticket);return;
        }
        if(id==='mail'&&i===1&&text==='寄信与收件'){if(npcTicketCurrent(ticket)){stop();window.BoxPost?.openCompose();}finishNpcTicket(ticket);return;}
        if((i===0||soccer)&&key){
          Promise.resolve(launchGame(key,()=>npcTicketCurrent(ticket))).then(()=>finishNpcTicket(ticket),()=>finishNpcTicket(ticket));return;
        }
        if(claim){
          const slot={account:context.account,server:context.server,identityEpoch:npcIdentityEpoch};npcClaims.set(slot.account,slot);
          try{
            const data=await window.BoxAPI.request('/api/claims',{method:'POST',body:{claim:'baozi'},adoptProfile:false});
            if(!npcCanAdopt(slot,data.profile))return;
            window.BoxAPI.adopt(data.profile);
            if(npcTicketCurrent(ticket))modal('系统提示','领取成功，包子帽已经放入你的背包！');
          }catch(error){if(npcTicketCurrent(ticket))reportError(error);}
          finally{if(npcClaims.get(slot.account)===slot)npcClaims.delete(slot.account);finishNpcTicket(ticket);}
        }else finishNpcTicket(ticket);
      };
      b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();if(!e.repeat&&!e.isComposing)b.click();}};dialog.append(b);
    });show('dialog');if(npcViewCurrent(view))(story?view.controls[1]:close).focus?.();
  }
  const games={
    peng:['快餐碰碰碰','supperzzle','快餐对对碰，快来试试吧！'],
    g24point:['24点','24point','玩24点，一定难不倒你！快来挑战一下！'],
    sokoban:['推箱子','sokoban','考验你的智慧！一起来推箱子吧！'],
    pinball:['弹珠机','pinball','投一颗弹珠，看它撞进哪个奖袋！'],
    digTreasure:['挖宝','digTreasure','挖到 100 分，结算再得一个冰西瓜！小心地雷！'],
    tetris:['俄罗斯方块','tetris','是否要玩俄罗斯方块？'],
    parkCar:['倒车游戏','park_car','玩倒车游戏，测试一下自己的倒车水平吧。'],
    baozi2:['接包子','catchbaozi','包一笼师傅的包子真美味！一起来帮忙接包子吧！(盒币版)'],
    dumplings:['接包子（怀旧版）','dumplings/index.html?v=video-779','包一笼师傅的包子真美味！一起来帮忙接包子吧！'],
    capmatching:['盒子连连看','swf/index.html?game=capmatching','盒子连连看！'],
    mailhelper:['邮局小帮手','swf/index.html?game=mailhelper','伊妹妹忙坏了！快来争做邮局小帮手吧！'],
    frogJump2:['蛤蟆跳绳','swf/index.html?game=frogjump','阿瓜好寂寞哦！快陪阿瓜一起跳绳吧！'],
    dragonMouth:['登上龙嘴','gotomouth','成功登上顶端，就能去龙嘴！(方向键操作)'],
    jiaozihui:['食神饺子会','jiaozi','喜欢吃什么馅的饺子？快来帮食神奶奶包饺子吧！'],
    zuma:['赛特的魔球','zuma','一起来开启赛特的魔球，重现神秘力量！'],
    soccer:['多人足球','soccer','到湿地踢球吧！可以和同服的伙伴组队，也可以单人陪练。'],
    rainmaking:['人工降雨','rainmaking','湿地干巴巴的，来场人工降雨吧！'],
    secretRoom:['对战五子棋','gomoku','对战五子棋！'],
    digMine:['挖矿','dig_mine',''],digMine2:['挖矿','dig_mine',''],digMine3:['挖矿','dig_mine',''],
    drivingTest:['考取驾照','driving_license',''],getno7Cap:['银河七号组装机','assemble_no7',''],openATM:['盒子银行ATM','mall/atm/index.html',''],
    // 画室和书屋的入口在下方校验实际位置后再打开。
    dreamFactory:['白日梦工厂','dreamFactory',''],moodnote:['心情面包机','moodnote/index.html?v=video-776','']
  };
  games.tetris2=games.tetris;
  const dutyUrl='canvas/duty/index.html?v=video-583';
  const trafficUrl=room=>dutyUrl+(room==='1'?'':'#traffic');
  const officerDoors={
    '1':['stationGuide','rallyJoin','sharingBoard','isleMail'],
    '5':['nongshe','ranch','flea','kela'],
    '7':['treeHouse','soccer','rainmaking','moodnote'],
    dinosaur:['dinosaurO','tribe','avatarMachine','forest']
  };
  const dutyDoors={"2":["parkDuty","gamehall","snowMount","raceTrack","dreamFactory"],"5":["villageDuty","nongshe","ranch","flea","kela"],"8":["seaDuty","inn","ballRoom","ditch","colaShip"],"coffee":["cafeDuty","cafe2","g24point","baobaotu","cafeOut"]};
  let dutyMark;
  function clearDuty(){
    if(!dutyMark)return;
    const {sign,pin,timer}=dutyMark;dutyMark=null;
    clearTimeout(timer);sign.removeAttribute('data-duty-mark');pin.remove();
  }
  function markDuty(sign){
    clearDuty();
    const container=$('#mapContainer'),box=container.getBoundingClientRect(),spot=sign.getBoundingClientRect();
    if(!box.width||!box.height||!spot.height||!spot.width)return;
    // Work in the local coordinate system even inside a scaled or rotated game.
    const pin=document.createElement('div');
    pin.className='scene-decoration duty-marker';pin.textContent='这里 ↓ '+sign.getAttribute('aria-label');
    pin.setAttribute('role','status');
    pin.style.left=Math.max(105,Math.min(919,sign.offsetLeft+sign.offsetWidth/2))+'px';
    pin.style.top=Math.max(64,Math.min(505,sign.offsetTop-48))+'px';
    sign.setAttribute('data-duty-mark','');container.append(pin);
    dutyMark={sign,pin,timer:setTimeout(clearDuty,8000)};sign.focus?.({preventScroll:true});
  }
  const summerSaleUrl='canvas/summer-sale/index.html?v=video-467';
  const auctionUrl='canvas/auction/index.html?v=video-700';
  const playhouseUrl='canvas/playhouse/index.html?v=video-208';
  const towerTargets={treeM1:1000,treeM2:1001,treeM3:1002,treeM4:1003,towerBoss1:1004};
  // The original jump game still drives the camera, platforms and controls.
  // Bind a zero-coin ticket only for the active passenger in this forest.
  const climbRounds=new WeakMap(),jumpPage='canvas/gotomouth/index.html',jumpQuest=jumpPage+'?v=video-541';
  function sameClimb(frame,round){
    const p=window.BoxAPI.getProfile();
    return $('#game2 iframe')===frame&&frame.getAttribute('src')===jumpQuest&&
      frameEpoch===round.epoch&&p?.account===round.account&&p.server===round.server&&
      p.scene==='forest'&&scene==='forest'&&!npcPageHidden;
  }
  async function openDragonClimb(title){
    const p=window.BoxAPI.getProfile(),story=p?.pandaStory,trip=story?.passage;
    if(story?.step!==4||!trip||trip.server!==p.server||trip.climbed)return openFrame(jumpPage,title);
    if(scene!=='forest'||!await openYinweiFrame(jumpQuest,title,'forest'))return;
    const frame=$('#game2 iframe');
    const round={epoch:frameEpoch,account:p.account,server:p.server,departure:trip.departure};
    if(!frame||!sameClimb(frame,round))return;
    climbRounds.set(frame,round);
    try{
      const data=await window.BoxAPI.request('/api/rewards/start',{method:'POST',body:{gameId:'gotomouth'},adoptProfile:false});
      if(!sameClimb(frame,round))return;
      const saved=data?.profile;
      if(!data?.ticket||data.gameId!=='gotomouth'||saved?.account!==p.account||saved.scene!=='forest'||
         saved.server!==p.server||saved.pandaStory?.passage?.departure!==trip.departure)throw Error('请从恐龙丛林重新开局。');
      window.BoxAPI.adopt(saved);round.ticket=data.ticket;
      if(round.score)finishDragonClimb(frame,round.score);
    }catch(error){
      if(sameClimb(frame,round)){closeFrame();reportError(error);}
    }
  }
  async function finishDragonClimb(frame,score){
    if(scene!=='forest')return;
    if(frame.getAttribute('src')===jumpPage){closeFrame();return window.BoxScenes?.load('mouth');}
    const r=climbRounds.get(frame);
    if(!r||r.busy||!sameClimb(frame,r)||!Number.isSafeInteger(score)||score<=20000||score>100000)return;
    if(!r.ticket){r.score=score;return;}
    r.busy=true;
    const match=p=>p?.account===r.account&&p.server===r.server&&p.scene==='forest'&&
      p.pandaStory?.step===4&&p.pandaStory.passage?.departure===r.departure&&
      p.pandaStory.passage?.score===score&&Number.isSafeInteger(p.pandaStory.passage.climbed);
    while(sameClimb(frame,r)){
      let saved;
      try{
        const reply=await window.BoxAPI.request('/api/rewards/claim',{method:'POST',body:{ticket:r.ticket,score},adoptProfile:false});
        if(reply?.reward?.coins===0&&match(reply.profile))saved=reply.profile;
      }catch{}
      if(!sameClimb(frame,r))return;
      if(!saved){
        // A lost response may already have consumed this exact ticket.
        try{
          const state=await window.BoxAPI.request('/api/panda-eggs',{adoptProfile:false});
          if(match(state?.profile)&&state.panda?.passage?.score===score)saved=state.profile;
        }catch{}
      }
      if(!sameClimb(frame,r))return;
      if(saved){
        window.BoxAPI.adopt(saved);
        if(sameClimb(frame,r)){closeFrame();window.BoxScenes?.load('mouth');}
        return;
      }
      const again=await modal('登上龙嘴','暂时没能确认这次登顶。要核对原来的记录吗？',['回丛林','再核对']);
      if(!again){if(sameClimb(frame,r))closeFrame();return;}
    }
  }
  function launchGame(id,guard){const entry=games[id];if(!entry)return;const [title,path,prompt]=entry;const url='canvas/'+path+(path.includes('.html')?'':'/index.html');const open=()=>{
      if(guard&&!guard())return;
      if(id==='dragonMouth')return openDragonClimb(title);
      if(id==='soccer'){
        if(scene!=='7')return;
        stop();return openYinweiFrame(url+'?v=video-208',title,'7');
      }
      if(id==='g24point'){
        stop();return openYinweiFrame(url+'?v=video-166',title,'coffee');
      }
      openFrame(url,title);
    };if(prompt){const pending=modal('小游戏',prompt,true).then(v=>{if(v)open()});if(guard)return pending;}else open();}
  function openDivingInn(mode='desk'){
    stop();return openYinweiFrame('canvas/diving-inn/index.html?v=video-787#'+mode,'潜水客栈 · 住宿单',scene);
  }
  async function divingRoomDoor(door){
    const owner=window.BoxAPI?.getProfile?.(),epoch=window.BoxOnline?.sceneEpoch,turn=frameEpoch;
    const here=()=>scene==='divingroom'&&door.isConnected&&epoch===window.BoxOnline?.sceneEpoch&&
      window.BoxAPI?.getProfile?.()?.account===owner?.account&&owner?.server===window.BoxOnline?.room?.server&&turn===frameEpoch;
    // Free guests still leave with one click. A bill lookup never locks the door.
    let bill;
    try{bill=(await window.BoxAPI.request('/api/diving-inn',{adoptProfile:false})).inn;}catch{}
    if(!here())return;
    if(bill?.account===owner?.account&&bill?.stay&&bill.server===owner.server)return openDivingInn('door');
    window.BoxScenes?.load('inn',{beforeCommit:here});
  }
  function openRaft(key){
    stop();return openYinweiFrame('canvas/rafts/index.html#'+key,key==='stall'?'路易88 · 海滩补给':'你来划我来砸',scene);
  }
  function openIsland(key,title){
    if(key==='raft')return openRaft('play');
    stop();return openYinweiFrame('canvas/island/index.html#'+encodeURIComponent(key||'guide'),title||'恐龙岛 · 探险罗盘',scene);
  }
  function openCrystalBall(){
    stop();return openYinweiFrame('canvas/crystal/index.html','个性精灵 · 魔法水晶球',scene);
  }
  const growthPage='canvas/growth/index.html?v=video-796';
  function openGrowth(key){
    const name=key==='quiz'?'神叨叨研究所':key==='sell'?'食品收购机':key==='card'?'盒子身份证':'盒龄与成长剂';
    stop();return openYinweiFrame(growthPage+'#'+encodeURIComponent(key||'book'),name,scene);
  }
  const memoryStops=['1','square','coffee','7','6'];
  function openMemory(){
    stop();return openYinweiFrame('canvas/memory/index.html?v=video-182','捕捉记忆',scene);
  }
  function showMemorySun(){
    const sun=$('#memorySun');
    if(!memoryStops.includes(scene)||profile.outfit?.hat!=='10122'){sun?.remove();return;}
    if(sun)return;
    const item=document.createElement('button');
    item.id='memorySun';item.type='button';item.title='捕捉记忆小太阳';item.className='scene-hotspot';
    item.setAttribute('aria-label',item.title);item.onclick=e=>{e.stopPropagation();openMemory();};
    $('#mapContainer').appendChild(item);
  }
  function openEnergy(id){
    const hash=id==='16025'?'#16025':id==='12102'?'#12102':'';
    stop();return openYinweiFrame('canvas/energy/index.html?v=video-185'+hash,'龙虎能量中心',scene);
  }
  function openRallyMail(){
    stop();return openYinweiFrame('canvas/rally-mail/index.html?v=video-186','龙虎邀请',scene);
  }
  function openRally(id){
    stop();return openYinweiFrame('canvas/rally/index.html?v=video-186#'+id,'龙争虎斗',scene);
  }
  const medalsPage='canvas/medals/index.html?v=video-799';
  function openMedals(page){
    stop();return openYinweiFrame(medalsPage+(page==='rally'||page==='ring'||page==='traffic'||page==='career'||page==='chefBook'||page==='trial'||page==='weapon'||page==='mask'||page==='minigame'||page==='challenge'||page==='challenge2'||page==='challenge3'||page==='challenge4'?'#'+page:''),'荣誉墙',scene);
  }
  function openBeeKing(item){
    const where=item==='16029'?'#open':item==='12139'||item==='12108'||item==='hive'?'#exchange':'';
    stop();return openYinweiFrame('canvas/bee-king/index.html?v=video-179'+where,'蜂王的求助',scene);
  }
  function openClubLessons(){
    stop();return openYinweiFrame(lessonPage+'#club','昆塔秘籍',scene);
  }
  // The reader never joins a team, declares war or takes a tonic for the player.
  async function clubWar(actor,id){
    const teams=window.BoxTeams,identity=npcIdentityEpoch,epoch=frameEpoch;
    const mine=()=>{
      const a=npcSyncIdentity();
      return !npcPageHidden&&identity===npcIdentityEpoch&&a.account===actor.account&&a.server===actor.server&&!$('#game2 iframe');
    };
    const here=()=>mine()&&frameEpoch===epoch&&npcSameContext(actor,npcSyncIdentity());
    if(!here())return;
    if(scene!=='tang'||actor.teamId!==id){
      const moved=await teams?.visit?.(id,here);
      if(!moved){
        if(here())modal('堂战','暂时没能进入本堂驻地，请从堂花名册核对堂籍。');
        return;
      }
    }
    const arrived=frameEpoch,room=()=>mine()&&frameEpoch===arrived&&scene==='tang'&&
      window.BoxScenes?.current==='tang'&&teams?.room?.teamId===id;
    if(!room())return;
    const ready=()=>{
      const p=window.BoxAPI.getProfile(),live=window.BoxOnline?.room;
      return room()&&window.BoxOnline?.ready&&live?.scene==='tang'&&live.server===actor.server&&
        live.teamId===id&&live.owner===teams.room.owner&&p.scene==='tang'&&p.visitTeamId===id&&p.visitOwner===live.owner;
    };
    try{
      await window.BoxOnline?.ensureSceneProfile?.({isCurrent:room});
      if(!room())return;
      if(ready()&&await teams.openCombat(ready))return;
    }catch{}
    if(room())modal('堂战','驻地尚未连好。请稍后点本堂驻地的「堂战」。');
  }
  function openKuntaClub(section){
    const denied=mapPermission('9');
    if(denied)return modal('昆塔手册',denied);
    const credit=section==='contribution';
    if(credit&&scene!=='9'&&!window.BoxAPI.getProfile()?.inventory?.items?.some(row=>
       Array.isArray(row)&&String(row[1])==='12067'&&(row[3]===undefined||Number.isSafeInteger(row[3])&&row[3]>0&&row[3]<=1000000)))
      return topTrip('9',()=>openKuntaClub('contribution'));
    stop();return openYinweiFrame('canvas/kunta-club/index.html?v=video-718'+(credit?'#contribution':''),'昆塔手册',scene);
  }
  const marbleUrl='canvas/marbles/index.html?v=video-211';
  function openMarbles(){
    stop();return openYinweiFrame(marbleUrl,'霹雳弹珠','midao');
  }
  function openWhisper(){
    const blocked=scene==='midao'?'':mapPermission('midao');
    if(blocked)return modal('行动地图',blocked);
    stop();return openYinweiFrame('canvas/whisper/index.html?v=video-765','密语行动训练营',scene);
  }
  const trailStops=['boxSchool','illusionSwamp','gravelDesert','deepSea','jurassicForest','blackHole'];
  const bountyUrl='canvas/bounty/index.html?v=video-440';
  function openBounty(){
    if(scene!=='meditationRoom')return;
    stop();return openYinweiFrame(bountyUrl,'怪物悬赏令',scene);
  }
  const fortuneUrl='canvas/fortune/index.html?v=video-713';
  const duoduoUrl='canvas/yinwei/expedition.html?view=duoduo';
  function summerMachine(challenge=false){
    closeFrame();stop();
    const arrive=()=>challenge?openYinweiFrame(duoduoUrl,'战斗达人 · 多多',scene):
      openYinweiFrame(fortuneUrl+'#summer','隐卫扭蛋机',scene);
    return trailStops.includes(scene)?arrive():topTrip('boxSchool',arrive);
  }
  function openDreamCapsules(target){
    const actor=journeyActor(target,true);
    if(!actor||!['home','homeEarly'].includes(scene)||actor.owner!==actor.account||
      window.BoxOnline.room.owner!==actor.account||window.BoxTravel?.active||$('#game2 iframe'))return false;
    stop();
    topTrip('meditationRoom',()=>openYinweiFrame(fortuneUrl+'#dream','隐卫扭蛋机','meditationRoom'));
    return true;
  }
  function openFortune(){
    stop();return openYinweiFrame(fortuneUrl,'隐卫运气榜',scene);
  }
  const trailGiftUrl='canvas/trail-gift/index.html?v=video-403';
  function openTrailGift(){
    stop();return openYinweiFrame(trailGiftUrl,'每日隐卫探险之旅',scene);
  }
  function openCandy(){
    stop();return openYinweiFrame('canvas/candy/index.html?v=video-260','万圣节糖果',scene);
  }
  function openRedRun(bag=true){
    stop();return openYinweiFrame('canvas/red-run/index.html?v=video-174'+(bag?'#bag':''),bag?'拆红包':'跑跑小红包',scene);
  }
  function openPearls(entry='bag'){
    if(!['guide','rabbit','bag','mimi','gather'].includes(entry))return;
    stop();return openYinweiFrame('canvas/pearls/index.html?v=video-472#'+entry,scene==='coffee'?'抱抱兔的委托':scene==='ditch'?'鱼头骨的贝壳':'找珍珠',scene);
  }
  const shipPaintUrl='canvas/car-paint/index.html?v=video-697#ship';
  function openCarPaint(carId){
    if(typeof carId!=='string'||!/^[a-zA-Z0-9_-]{1,50}$/.test(carId)||profile.outfit?.hat!==carId)return;
    stop();return openYinweiFrame('canvas/car-paint/index.html?v=video-697#'+carId,'小车美容器',scene);
  }
  function openCharge(carId){
    const name=scene==='raceTrack'?'朋友充电':scene==='volcano'?'电霸充电机':'小车充电';
    const hash=typeof carId==='string'&&/^[A-Za-z0-9_-]{1,50}$/.test(carId)?'#'+carId:'';
    stop();return openYinweiFrame('canvas/charge/index.html'+hash,name,scene);
  }
  function openReporters(entry='book'){
    if(!['book','mayor','stationMaster','pandaGod','kela','qiDada','album'].includes(entry))return;
    stop();return openYinweiFrame('canvas/reporters/index.html?v=video-251#'+entry,'盒子通讯员',scene);
  }
  function openDuanwu(entry='book'){
    if(!['book','granny','mugwort','calamus','bird'].includes(entry))return;
    stop();return openYinweiFrame('canvas/duanwu/index.html?v=video-398#'+entry,'快乐过端午',scene);
  }
  function openBuzz(entry='book'){
    if(!['book','snack','eight','calf'].includes(entry))return;
    stop();return openYinweiFrame('canvas/casebook/index.html?v=video-303#buzz-'+entry,'防蚊小妙招',scene);
  }
  function openFrog(entry='book'){
    if(!['book','agua','west','pond','thorn','rope','tiger'].includes(entry))return;
    stop();return openYinweiFrame('canvas/pond/index.html?v=video-307#'+entry,'青蛙公主',scene);
  }
  const treasureUrl='canvas/treasure/index.html?v=video-577';
  function winterRoom(){return ['1','4','5','7','9','midao','square'].includes(scene);}
  const pandaPage='canvas/panda-eggs/index.html?v=video-542';
  function openPandaEggs(entry='book'){
    if(!['book','panda','wisdom','luck','health'].includes(entry)||entry==='panda'&&scene!=='treeHouse'||
       entry==='wisdom'&&scene!=='volcano'||entry==='luck'&&scene!=='mouth'||entry==='health'&&scene!=='5')return;
    stop();return openYinweiFrame(pandaPage+'#'+entry,'寻找福蛋',scene);
  }
  const snowmanPage='canvas/yinwei/expedition.html?view=snowman';
  function openSnowman(){
    if(scene!=='midao')return;
    stop();return openYinweiFrame(snowmanPage,'雪人呆呆',scene);
  }
  const weekendPage='canvas/weekends.html?v=video-644',weekendRooms=['5','volcano','4','1'];
  const guideDeskPage='canvas/guide-desk.html?v=video-646';
  const buzzPage='canvas/station-buzz.html?v=video-644';
  const weekendPartyPage='canvas/weekend-party.html?v=video-778';
  const partyStops={'secret-0':'7','secret-1':'treeHouse','secret-2':'midao','year-1':'1','year-3':'5'};
  function visitWeekendParty(v,target){
    const from=framePath();
    if(!journeyActor(target)||!['square','1','book','snowMount','7','treeHouse','midao','5'].includes(scene)||
      from!==weekendPartyPage&&!Object.entries(partyStops).some(([key,place])=>scene===place&&from===weekendPartyPage+'#'+key))return;
    if(v==='desk'){
      closeFrame();stop();
      return topTrip('square',()=>openYinweiFrame(weekendDeskPage,'十二月周末 · 辅导员活动','square'));
    }
    if(!Object.hasOwn(partyStops,v))return;
    const to=partyStops[v],reason=mapPermission(to);
    if(reason)return modal('跨年六场',reason);
    closeFrame();stop();
    return topTrip(to,()=>openYinweiFrame(weekendPartyPage+'#'+v,'跨年六场 · 本机寻物',to));
  }
  const weekendDeskPage='canvas/weekend-desk.html?v=video-778';
  async function visitWeekendDesk(v,target){
    const actor=journeyActor(target);
    if(!actor||framePath()!==weekendDeskPage||!['1','book','square','snowMount'].includes(scene))return;
    if(['status','dog','trash'].includes(v)){
      if(scene!=='1'||actor.server!==6)return;
      closeFrame();stop();
      if(v==='status')return window.BoxGame.openCitizenStatus();
      if(!window.BoxStationInteractions?.openStation('station-'+v))return modal('车站取材','请等连接好后点车站里的小狗或垃圾箱。');
      return;
    }
    if(v==='yearEnd'){closeFrame();stop();return openYinweiFrame(weekendPartyPage,'辅导员活动 · 跨年六场',scene);}
    if(v==='november'){closeFrame();stop();return visitWeekend('5');}
    if(!['1','book','square','snowMount'].includes(v))return;
    const station=v==='square'?actor.server:v==='1'?6:2;
    const reason=mapPermission(v);
    if(reason)return modal('周末日程',reason);
    closeFrame();stop();
    // The player has accepted this specific station on the timetable. Use the
    // normal transfer and its authenticated arrival at the central station.
    if(station!==actor.server){
      const epoch=frameEpoch,net=window.BoxOnline,join=net.sceneEpoch,identity=npcIdentityEpoch;
      let arrived=false,message='';
      async function prepare({signal}){
        try{
          await window.BoxScenes.prepare('1');
          if(signal?.aborted||epoch!==frameEpoch||net!==window.BoxOnline||join!==net.sceneEpoch||
            !journeyActor(target)||identity!==npcIdentityEpoch)return;
          const p=await net.switchStation(station);
          arrived=!signal?.aborted&&p?.account===actor.account&&p.server===station&&p.scene==='1';
        }catch(e){message=e.message||'切换站台失败，请重看日程。';}
      }
      try{
        if(window.BoxLoading?.run)await window.BoxLoading.run({assets:[],minDuration:950,prepare});
        else await prepare({});
      }catch{message='车站还未准备好，请重看日程。';}
      if(npcPageHidden||framePath()||net!==window.BoxOnline||npcSyncIdentity().account!==actor.account)return;
      if(message)return modal('周末日程',message);
      if(!arrived||!journeyActor({account:actor.account,server:station,scene:'1'})||npcIdentityEpoch!==identity+1)return;
    }
    return topTrip(v,()=>openYinweiFrame(weekendDeskPage,'十二月周末 · 辅导员活动',v));
  }
  const weekendUrl=place=>place==='1'?buzzPage:weekendPage;
  function visitWeekend(to){
    return topTrip(to,()=>openYinweiFrame(weekendUrl(to),to==='1'?'我们都爱动脑筋':'辅导员周末活动',to));
  }
  const winterPage='canvas/winter-eggs/index.html?v=video-539';
  function openWinterEggs(gold=false){
    if(!winterRoom())return;
    stop();return openYinweiFrame(winterPage+(gold?'#gold':''),'元旦乐翻天',scene);
  }
  const stationTreeUrl='canvas/station-tree/index.html?v=video-535';
  const giftCastleUrl='canvas/gift-castle/index.html?v=video-600';
  const pumpkinUrl='canvas/pumpkin/index.html?v=video-622';
  const ghostPartyUrl='canvas/ghost-party/index.html?v=video-610';
  const eastSeedsUrl='canvas/east-seeds/index.html?v=video-605';
  function openEastSeeds(){
    if(scene!=='4')return;
    stop();return openYinweiFrame(eastSeedsUrl,'萌萌种子免费送','4');
  }
  const wishLetterUrl='canvas/wish-box/index.html?v=video-795';
  const stationSweetUrl='canvas/station-sweet/index.html?v=video-607';
  const stationBasketUrl='canvas/station-basket/index.html?v=video-604';
  const stationTrialUrl='canvas/station-trial/index.html?v=video-697';
  const lightDeskUrl='canvas/wishing-light/index.html?v=video-798';
  const lightBattleUrl='canvas/yinwei/expedition.html?view=light';
  function openLightDesk(){
    if(scene!=='4')return;
    stop();return openYinweiFrame(lightDeskUrl,'猪比特 · 寻找遗失的爱',scene);
  }
  const cupidUrl='canvas/cupid/index.html?v=video-798';
  function openCupid(){
    stop();return openYinweiFrame(cupidUrl,'寻找爱心宝宝',scene);
  }
  const rabbitUrl='canvas/yinwei/expedition.html?view=rabbit';
  const envoyUrl='canvas/envoy/index.html?v=video-697';
  function onEnvoyPage(){
    const url=framePath();
    return url===envoyUrl||scene==='1'&&(url===envoyUrl+'#witch'||url===envoyUrl+'#cherub'||url===envoyUrl+'#snow')||scene==='mouth'&&url===envoyUrl+'#whistle';
  }
  function openEnvoy(entry){
    stop();
    return openYinweiFrame(envoyUrl+(entry==='whistle'&&scene==='mouth'?'#whistle':(entry==='witch'||entry==='cherub'||entry==='snow')&&scene==='1'?'#'+entry:''),'密使超能力',scene);
  }
  const castleUrl='canvas/yinwei/expedition.html?view=castle',castleBookUrl='canvas/yinwei/expedition.html?view=castle-book';
  const clockPage='canvas/yinwei/expedition.html?area=9';
  const sciencePage='canvas/science-week/index.html?v=video-761';
  function openScienceWeek(){
    closeAll();stop();
    return topTrip('1',()=>openYinweiFrame(sciencePage,'科普周 · 科学明星赛','1'));
  }
  function openGhostCastle(book=false){
    if(book&&(!trailStops.includes(scene)||scene==='blackHole'))return;
    stop();return openYinweiFrame(book?castleBookUrl:castleUrl,book?'利齿书怪':'勇闯幽灵古堡',scene);
  }
  const campusUrl='canvas/yinwei/expedition.html?view=campus';
  function openCampus(){stop();return openYinweiFrame(campusUrl,'啾啾的麻辣课堂','4');}
  const dreamTrialUrl='canvas/dream-trial/index.html?v=video-629';
  function openDreamTrial(){stop();return openYinweiFrame(dreamTrialUrl,'密使体验','4');}
  function visitDreamTrial(){
    const p=npcSyncIdentity();
    if(!['farm','spiritRoom'].includes(scene)||p.scene!==scene||p.owner&&p.owner!==p.account||p.teamId||$('#game2 iframe'))return;
    return topTrip('4',openDreamTrial);
  }
  const sunRitualUrl='canvas/sun-ritual/index.html?v=video-662';
  const magicBeansUrl='canvas/magic-beans/index.html?v=video-662';
  const dragonContestUrl='canvas/yinwei/dragon-contest.html?v=video-669';
  function openSunRitual(){stop();return openYinweiFrame(sunRitualUrl,'梦境解除魔咒 · 菠菜',scene);}
  const dreamMapUrl='canvas/dream-map/index.html?v=video-569';
  function openDreamMap(){stop();return openYinweiFrame(dreamMapUrl,'梦境寻宝','4');}
  function visitDreamMap(){
    const p=npcSyncIdentity();
    if(scene!=='garage'||p.scene!==scene||p.owner&&p.owner!==p.account||p.teamId||$('#game2 iframe'))return;
    return topTrip('4',openDreamMap);
  }
  const sportsUrl='canvas/sports/index.html?v=video-698',slogansUrl='canvas/sports/slogans.html?v=video-623';
  function openSports(board=false){
    // The board picks the active event only after the server has supplied its calendar.
    const page=['first','guide','unity','diamonds','wheel','wheel-last','wings','wings-rush','wings-course','wings-pollen','closing'].includes(board)?board:!board?'':
      ['home','homeEarly'].includes(scene)?'garden':['garage','farm','spiritRoom'].includes(scene)?scene:'board';
    stop();return openYinweiFrame(sportsUrl+(page?'#'+page:''),'盒子奥运争霸赛',scene);
  }
  function openPlank(entry='book'){
    if(!['book','board','bird','panda'].includes(entry))return;
    stop();return openYinweiFrame('canvas/casebook/index.html?v=video-303#plank-'+entry,'残缺的木板',scene);
  }
  const envoySaleUrl='canvas/envoy-sale/index.html?v=video-547';
  function openEnvoySale(){
    if(scene!=='4')return;
    stop();return openYinweiFrame(envoySaleUrl,'密使商城购物','4');
  }
  const rescueUrl='canvas/crater-rescue/index.html?v=video-491';
  function openRescue(){
    if(['dada','divingroom'].includes(scene))return;
    stop();return openYinweiFrame(rescueUrl,'拯救恐龙岛',scene);
  }
  function toPumice(to){
    if(to!=='gravelDesert'&&to!=='illusionSwamp')return;
    const id=to==='gravelDesert'?2401:2402;
    if(!window.BoxScenes?.scenes[to]?.ops?.some(o=>o.expedition===id))return;
    closeFrame();stop();
    return topTrip(to,()=>openYinweiFrame('canvas/yinwei/expedition.html?area='+id,'浮石小怪',to));
  }
  function openCrater(entry='book'){
    if(!['book','mayor','louis','spinach'].includes(entry))return;
    stop();return openYinweiFrame('canvas/crater/index.html?v=video-490#'+entry,'远方的问候 · 巨坑之谜',scene);
  }
  const boxRecordUrl='canvas/box-record/index.html?v=video-755';
  let pollenBoard=null;
  function backToRecord(watch,owner){
    const actor=npcSyncIdentity();
    if(!watch||pollenBoard!==watch||scene!=='home'||!owner||actor.owner!==owner||
       !journeyActor({...watch,scene:'home'},true))return;
    pollenBoard=null;stop();return topTrip('2',openBoxRecord);
  }
  function beeTravel(text,current){
    const watch=pollenBoard,p=window.BoxAPI.getProfile();
    if(!watch||watch.account!==p?.account||watch.server!==p.server)return modal('蜜蜂孵化器',text);
    return modal('蜜蜂孵化器',text+' 打开好友列表吗？',true).then(ok=>{
      if(ok&&current()&&pollenBoard===watch&&['bee','10112'].includes(String(window.BoxAPI.getProfile()?.outfit?.hat)))
        window.BoxSocial?.openFriendsList?.();
    });
  }
  let sweepBoard=null;
  window.addEventListener?.('box:logout',()=>{sweepBoard=null;pollenBoard=null;});
  function openBoxRecord(){
    stop();return openYinweiFrame(boxRecordUrl,'乐翻翻 · 盒子吉尼斯','2');
  }
  function openAguaJump(){
    stop();return openYinweiFrame('canvas/agua-jump/index.html?v=video-754','阿瓜 · 蛤蟆跳绳','7');
  }
  function visitRope(){
    closeAll();stop();
    const [title,path]=games.frogJump2;
    return topTrip('7',()=>openYinweiFrame('canvas/'+path,title,'7'));
  }
  function visitStarRain(to='square'){
    if(!['4','5','square'].includes(to))return;
    stop();closeAll();return topTrip(to,()=>{if(to==='square')window.BoxStarRain?.open?.();});
  }
  const beanUrl='canvas/bean-story/index.html?v=video-569',clawUrl='canvas/arcade/index.html?v=video-569';
  const dailyPage='canvas/daily/index.html?v=video-693',errandPage='canvas/yard-errands/index.html?v=video-693#';
  const dailyNames={sweep:'垃圾扫扫扫',cow:'奶牛告急'};
  function openDaily(id){
    stop();return openYinweiFrame(id?errandPage+id:dailyPage,id?dailyNames[id]:'每日任务',scene);
  }
  const notebooks={
    caterpillar:['爱美的毛毛虫',681,['8','ballRoom','4','treeHouse','mouth','5','ranch','mall']],
    otter:['寂寞的水獭',696,['missions','shark','inn','coffee2','nongshe','island','tribe','fruit','beach','book','snowMount','5','theater']],
    'dream-monster':['梦乡惊现怪兽',695,['book','volcano','2','5','7','6','4','10','helmet','missions']],
    honey:['蜂蜜的诱惑',683,['friends','bee','yambean']],
    'demon-seal':['封印恶魔蛋',682,['1','2','3','5','8','10','mouth','treeHouse','volcano','gate']],
    colour:['黑白的盒子世界',660,['treeHouse','townHall','6','mine','mouth']],
    homework:['赶作业的奶泡',578,['5','nongshe']],
    'teachers-day':['奇怪的教师节礼物',579,['2','volcano','5','raceTrack']],
    'help-desk':['帮助中心',587,['6','square','townHall','1','4']]
  };
  const bookPage=id=>'canvas/'+id+'/index.html?v=video-'+notebooks[id][1];
  function openBook(id){stop();return openYinweiFrame(bookPage(id),notebooks[id][0],scene);}
  function openBeanStory(){stop();return openYinweiFrame(beanUrl,'迷糊豆',scene);}
  function openHorn(entry='book'){
    if(entry!=='book'&&entry!=='show')return;
    stop();return openYinweiFrame('canvas/horn/index.html?v=video-478#'+entry,'迷音喇叭',scene);
  }
  const potionPage='canvas/potion/index.html?v=video-746#';
  function openPotion(story){
    const pages=window.BoxScenes?.potion;
    if(!pages||!Object.hasOwn(pages.chapters,story))return;
    stop();return openYinweiFrame(potionPage+story,pages.chapters[story].name,scene);
  }
  function openGlass(entry='book'){
    if(entry!=='book'&&entry!=='clue')return;
    stop();return openYinweiFrame('canvas/looking-glass/index.html?v=video-477#'+entry,'魔镜任务',scene);
  }
  function openCaptain(entry='book'){
    if(!['book','mino','mimi','xiaoniu','xiaoma'].includes(entry))return;
    stop();return openYinweiFrame('canvas/captain/index.html?v=video-469#'+entry,'小黑妞米诺',scene);
  }
  function openMirage(entry='book'){
    if(!['book','cave','tao','lens','bird'].includes(entry))return;
    stop();return openYinweiFrame('canvas/mirage/index.html?v=video-466#'+entry,'恐龙岛的蜃景',scene);
  }
  function openSummer(entry='book'){
    if(!['book','spinach','mayor','rings','tao','pail'].includes(entry))return;
    stop();return openYinweiFrame('canvas/summer/index.html?v=video-305#'+entry,'五彩环的秘密',scene);
  }
  function openMariana(entry='book'){
    if(entry==='book'&&!window.BoxAPI.getProfile()?.marianaAlert){
      stop();return topTrip('1',()=>document.getElementById('stationMaster')?.click());
    }
    if(!['book','stationMaster','alarmPrint','mayor','bag'].includes(entry))return;
    stop();return openYinweiFrame('canvas/mariana/index.html?v=video-251#'+entry,'马里亚纳告急',scene);
  }
  function openFatherGift(entry='book'){
    const actor=npcSyncIdentity();
    if(actor.owner||actor.teamId)return modal('父亲节礼物','请回到公共场景再读这本手记。');
    if(entry!=='book'&&!(entry==='lonelyGhost'&&scene==='colaShip'||entry==='pandaGod'&&scene==='treeHouse'))return;
    stop();return openYinweiFrame('canvas/father-gift/index.html?v=video-762#'+entry,'父亲节礼物',scene);
  }
  function openBlessings(entry='book'){
    if(!['book','yambean','xiaoma','lonelyGhost','mimi','zuozuo','bag'].includes(entry))return;
    stop();return openYinweiFrame('canvas/blessings/index.html?v=video-249#'+entry,'新年好之送祝福',scene);
  }
  function openWaterMirror(entry='book'){
    if(!['book','xiaoma','zuozuo','pandaGod','mirrorStone'].includes(entry))return;
    stop();
    return openYinweiFrame('canvas/water-mirror/index.html?v=video-237#'+entry,'水龙神的传人',scene);
  }
  window.onSceneHotspot=(id,label,details)=>{
    // Normally Kela opens the birth certificate directly. Only interrupt
    // that shortcut during her stories. Keep it first.
    if(id==='kela'&&scene==='5'&&([5,6].includes(window.BoxAPI?.getProfile?.()?.pressTrail)||window.BoxAPI?.getProfile?.()?.caterpillar?.step===6||otterAt(id))){
      return npcDialogue({name:'克拉妈妈',portrait:'/legacy/map/npc/kela.png',
        text:[5,6].includes(window.BoxAPI.getProfile()?.pressTrail)?'是来办出生证的吗？咦，你还带来了土鱼沟的消息？':window.BoxAPI.getProfile()?.caterpillar?.step===6?'是来办出生证，还是来问牧场的树叶呀？':'办出生证，还是来聊聊海滩的那位小伙伴？',buttons:['出生证']},id);
    }
    if(id==='duanwuMugwort'&&scene==='5')return openDuanwu('mugwort');
    if(id==='duanwuCalamus'&&scene==='7')return openDuanwu('calamus');
    if(id==='frogPrincess'&&scene==='3')return openFrog('west');
    if(id==='frogPond'&&scene==='7')return openFrog('pond');
    if(id==='frogBriar'&&scene==='tribe')return openFrog('thorn');
    if(id==='frogTwine'&&scene==='blackHole')return openFrog('rope');
    if(id==='envoyShop'&&scene==='4')return openEnvoySale();
    if(id==='weekendDesk'&&['square','1','book','snowMount'].includes(scene)){
      stop();return openYinweiFrame(weekendDeskPage,'十二月周末 · 辅导员活动',scene);
    }
    if(id==='boxRecord'&&scene==='2')return openBoxRecord();
    if(id==='scienceDesk'&&scene==='1')return openScienceWeek();
    if(id==='castleGate'&&scene==='1')return openGhostCastle();
    if(id==='castleBook')return openGhostCastle(true);
    if(id==='eastCampus'&&scene==='4')return openCampus();
    if(id==='dreamTrialStand'&&scene==='4')return openDreamTrial();
    if(id==='sunRitualStand'&&(scene==='1'||scene==='4'))return openSunRitual();
    if(id==='dreamMapStand'&&scene==='4')return openDreamMap();
    if(id==='dragonContestStand'&&(scene==='1'||scene==='4')){stop();return openYinweiFrame(dragonContestUrl,'龙之盛典',scene);}
    if(id==='sportsStand'&&(scene==='1'||scene==='4'))return openSports();
    if(id==='sportsWheel'&&scene==='1')return openSports('wheel');
    if(id==='summerBoard'&&scene==='1')return openPlank('board');
    if(id==='moonRace'&&scene==='5'){
      stop();return openYinweiFrame('canvas/moon-race/index.html?v=video-786','猜玉兔','5');
    }
    if(id==='pastureRabbit'&&scene==='5'){
      stop();return openYinweiFrame(rabbitUrl,'兔子怪怪','5');
    }
    if(id==='craterSite'&&scene==='beach')return openRescue();
    if(id==='pierSpinach'&&scene==='matou'&&window.BoxAPI.getProfile()?.summerStories?.crater?.step===2)return openCrater('spinach');
    if((id==='eastStarRain'&&scene==='4')||(id==='villageStarRain'&&scene==='5')||(id==='starHatStand'&&scene==='square'))
      return window.BoxStarRain?.open?.();
    if(id==='squareHorn'&&scene==='square')return openHorn('show');
    if(id==='potionClue'){
      const clue=window.BoxScenes?.potion?.active(window.BoxAPI.getProfile()?.summerStories);
      if(clue?.room===scene)return openPotion(clue.story);
      return;
    }
    if(id==='glassClue')return openGlass('clue');
    if(id==='captainMino'&&scene==='nongshe')return openCaptain('mino');
    if(id==='mirageSpinach'&&scene==='9')return openMirage('cave');
    if(id==='mirageLook'&&scene==='mouth')return openMirage('lens');
    if(id==='coffeeRally'&&scene==='coffee'){stop();return openYinweiFrame('canvas/beauty/index.html?v=video-707','一统天下之美人计','coffee');}
    if(id==='coffeeQuiz'&&scene==='coffee'){stop();return openYinweiFrame('canvas/coffee-quiz.html?v=video-689','珊珊 · 盒子人物猜猜猜','coffee');}
    if(id==='summerSpinach'&&scene==='coffee')return openSummer('spinach');
    if(id==='summerRings'&&scene==='spaceStation')return openSummer('rings');
    if(id==='summerPail'&&scene==='factory')return openSummer('pail');
    if(id==='alarmPrint'&&scene==='ditch')return openMariana(id);
    if(id==='mirrorStone'&&scene==='ditch')return openWaterMirror(id);
    if(id==='shipCarPaint'&&scene==='colaShip'){
      if(yinweiOpening||$('#game2 iframe')||window.BoxTravel?.active||window.BoxScenes?.loading)return;
      stop();return openYinweiFrame(shipPaintUrl,'小车美容器',scene);
    }
    if(id&&dutyDoors[scene]?.[0]===id){
      stop();return openYinweiFrame(dutyUrl,'轮值板',scene);
    }
    if(scene==='leitai'){
      const tabs={ringMystery:'mystery',ringBattle:'battle',ringAll:'all',ringLeaders:'leaders',
        ringHelp:'help',ringInvite:'invite',ringRecord:'record'};
      if(!Object.hasOwn(tabs,id))return;
      stop();return openYinweiFrame('canvas/yinwei/leitai.html?v=video-304#'+tabs[id],'隐卫擂台赛',scene);
    }
    if(['starLens','starChimes','starLetter','starGate'].includes(id)){
      if(scene!=='lightyear')return;
      stop();
      return openYinweiFrame('canvas/lightyear/index.html?v=video-227#'+id.slice(4).toLowerCase(),'星页探险',scene);
    }
    if(id==='phantomKiosk'){
      if(scene!=='bank')return;
      stop();return openYinweiFrame('canvas/phantom/index.html?v=video-227','魅影刮刮机',scene);
    }
    if(id==='gratitudeWall'){
      if(scene!=='paintingRoom')return;
      stop();return openYinweiFrame('canvas/gratitude/index.html?v=video-226','感恩大合影',scene);
    }
    if(id==='strawPier'){
      if(scene!=='matou')return;
      stop();return openYinweiFrame(strawPage,'草船借箭',scene);
    }
    if(id==='ringIdol'){
      if(scene!=='pyramid')return;
      stop();return openYinweiFrame('canvas/crystal/index.html?v=video-785#pyramid','蛇冠人像 · 寻找魔戒',scene);
    }
    if(id==='auctionHall'){
      if(scene!=='pyramid')return;
      stop();return openYinweiFrame(auctionUrl,'金字塔拍卖行',scene);
    }
    if(id==='eastFun'){
      if(scene!=='4')return;
      stop();return openYinweiFrame(playhouseUrl,'玩乐汇',scene);
    }
    if(id==='wishLetter'&&scene==='1'){stop();return openYinweiFrame(wishLetterUrl,'小灰猪的灰姑娘梦','1');}
    if(id==='stationGuide'&&scene==='1'){
      stop();closeAll();return window.BoxStationGuide.open();
    }
    if(id==='sharingBoard'&&scene==='1'||id==='homeTree'&&scene==='square'){
      stop();return openYinweiFrame('canvas/home-tree/index.html?v=video-189',scene==='1'?'爱分享榜':'家园树',scene);
    }
    if(id==='tangDart'&&scene==='tang'||id==='rallyDart'&&scene==='square'){
      stop();return openYinweiFrame('canvas/dart/index.html?v=video-188','飞镖留言板',scene);
    }
    if(id==='ironKnights'&&scene==='raceTrack'){
      const here=npcSyncIdentity(),epoch=npcIdentityEpoch,generation=npcGeneration;
      const current=()=>!npcPageHidden&&epoch===npcIdentityEpoch&&generation===npcGeneration&&npcSameContext(here,npcSyncIdentity());
      stop();
      return window.BoxSceneLoading.prepareKnights().then(()=>{
        if(current())window.BoxKnights.open();
      }).catch(error=>{if(current())reportError(error);});
    }
    if(id==='paddock'&&scene==='raceTrack'){
      stop();return openYinweiFrame('canvas/driving_license/paddock.html?v=video-168','小车贴士',scene);
    }
    if(id==='middleDriving'&&scene==='raceTrack'){
      stop();return openYinweiFrame('canvas/driving_license/road.html?v=video-167','中级驾照',scene);
    }
    if(id==='whisperCase'&&scene==='midao')return openWhisper();
    if(id==='marbleGame'){if(scene==='midao')return openMarbles();return;}
    if(id==='redRun'&&scene==='newYearPlaza')return openRedRun(false);
    if(id==='festivalBooth'&&scene==='newYearPlaza'){
      stop();return openYinweiFrame(fairUrl,'欢乐闹新年',scene);
    }
    if(id==='yinweiTrainingCampAd'&&scene==='9'){
      stop();return openYinweiFrame('canvas/yinwei/camp.html?v=video-433','隐卫训练营',scene);
    }
    if(id==='huntPoster'&&scene==='9'){
      stop();return openYinweiFrame('canvas/yinwei/hunt.html?v=video-202','招募勇士 · 大战华雄',scene);
    }
    if(id==='palmWheel'&&scene==='9'){
      stop();return openYinweiFrame('canvas/kung-fu/iron-palm.html?v=video-793','昆塔转盘与秘籍',scene);
    }
    if(id==='kungFuPost'&&scene==='9'){
      stop();return openYinweiFrame('canvas/kung-fu/index.html?v=video-192','木人桩练功',scene);
    }
    if(id==='duelBlocks'&&scene==='gamehall'){
      stop();return openYinweiFrame('canvas/duel-blocks/index.html?v=video-758','对战俄罗斯',scene);
    }
    if(id==='tigerCat'&&scene==='gamehall'){
      stop();return openYinweiFrame('canvas/tiger-cat/index.html?v=video-191','虎猫赛跑',scene);
    }
    if(id==='jigsaw'&&scene==='gamehall'){
      stop();return openYinweiFrame('canvas/puzzle/index.html?v=video-178','双人拼图',scene);
    }
    if(id==='clawMachine'&&scene==='gamehall'){
      stop();return openYinweiFrame(clawUrl,'抓娃娃机',scene);
    }
    if(id==='digPoster'&&scene==='spiritRoom')id='spiritTreasure';
    if(window.BoxScenes?.scenes?.[scene]?.sanctuary&&window.BoxSanctuary?.activate(id))return;
    const island=window.BoxScenes?.scenes?.[scene]?.ops?.find(o=>o.id===id&&o.island)?.island;
    if(id==='isleJournal'&&scene==='stonehenge'){
      closeAll();stop();window.LocalWorldBattles?.openCamp(true);return;
    }
    if(island&&otterAt(id)){
      const child=island==='child';
      return npcDialogue({name:child?'小土著':'探险罗盘',otterDoor:island,portrait:child?'UI/item/12106.svg':'UI/expeditions/trail-compass.svg',
        text:child?'想交换麻瓜，还是想问问水獭的事？':'听，海浪拍上岸了。想查看岛上的路线，还是去找水獭？',
        buttons:[child?'交换麻瓜':'探险罗盘']},id);
    }
    if(island)return openIsland(island,label);
    if(typeof id==='string'&&id.startsWith('glint')&&window.BoxScenes?.scenes?.[scene]?.ops?.some(o=>o.id===id&&o.glint)){
      stop();
      const source=scene,showBook=key=>{
        if(scene!==source||!window.BoxScenes?.scenes?.[scene]?.ops.some(o=>o.id==='glint'+key&&o.glint))return false;
        return openYinweiFrame('canvas/echoes/index.html#'+key,'精灵回声簿',source);
      };
      if(/^glint1000\d\d$/.test(id)&&window.BoxCompanions?.openMirror)
        return window.BoxCompanions.openMirror(id.slice(5),showBook);
      return showBook(id.slice(5));
    }
    if(scene==='treeHouse'&&(id==='growthLab'||id==='pandaQuiz'))return openGrowth(id==='growthLab'?'lab':'quiz');
    if(scene==='townHall'&&id==='printCitizenId')return openGrowth('card');
    if(scene==='coffee2'&&id==='cafe2-cabinet')return openGrowth('sell');
    if(id==='pearlFind'+scene)return openPearls('gather');
    if(id==='pearlShell'&&scene==='ditch')return openPearls();
    if((id==='chargeFriend'&&scene==='raceTrack')||(id==='chargeCar'&&scene==='volcano'))return openCharge();
    if(/^tower[2-9]F$/.test(scene)){
      const battle=window.BoxScenes.scenes[scene]?.ops.find(op=>op.id===id)?.battle;
      if(battle){stop();return openYinweiFrame('canvas/yinwei/tower.html?target='+battle,'使命之塔备战',scene);}
      if(id==='towerCoach'){stop();return openYinweiFrame('canvas/yinwei/trainer.html','升级装备',scene);}
    }
    if(id==='healthEgg'&&scene==='5'){
      const p=window.BoxAPI.getProfile()?.pandaStory;
      if(p?.step===7&&p.hunt?.won)return openPandaEggs('health');
      return;
    }
    if(id==='luckyEgg'&&scene==='mouth'){
      const p=window.BoxAPI.getProfile()?.pandaStory;
      if(p?.step===4&&p.passage?.climbed)return openPandaEggs('luck');
      return;
    }
    if(id==='wisdomEgg'&&scene==='volcano'){
      const p=window.BoxAPI.getProfile()?.pandaStory;
      if(p?.step===1&&p.correct===3)return openPandaEggs('wisdom');
      return;
    }
    if(id==='winterSnowman'&&scene==='midao')return openSnowman();
    if((id==='stationEgg'&&scene==='1')||(id==='villageEgg'&&scene==='5')||
       (id==='wetlandEgg'&&scene==='7'))return openWinterEggs();
    if(id==='holidayTree'&&scene==='1'){stop();return openYinweiFrame(stationTreeUrl,'神奇圣诞树','1');}
    if(id==='westPackets'&&scene==='3'){
      stop();return openYinweiFrame('canvas/gratitude-packets/index.html?v=video-548','抓感恩红包','3');
    }
    if(id==='stationWitch'&&scene==='1')return openEnvoy('witch');
    if(id==='giftCastle'&&scene==='1'){stop();return openYinweiFrame(giftCastleUrl,'六一礼物城堡','1');}
    if(id==='stationSweet'&&scene==='1'){stop();return openYinweiFrame(stationSweetUrl,'每日送家具 · 装扮萌系小家','1');}
    if(id==='augustBasket'&&scene==='1'){stop();return openYinweiFrame(stationBasketUrl,'限时盒帽篮','1');}
    if(id==='trailStart'&&scene==='1'||id==='trailGift'&&trailStops.includes(scene))return openTrailGift();
    if(id==='eastLantern'&&scene==='4')return openLightDesk();
    if(id==='eastSeeds'&&scene==='4')return openEastSeeds();
    if(id==='ghostEast'&&scene==='4'||id==='ghostCottage'&&scene==='nongshe'){
      stop();return openYinweiFrame(ghostPartyUrl,'幽灵派对',scene);
    }
    if(id==='kitchenPantry'&&scene==='coffee2'||id==='kitchenCook'&&scene==='nongshe'||id==='kitchenInn'&&scene==='inn'){
      stop();return openYinweiFrame('canvas/kitchen/index.html',label,scene);
    }
    if(id==='growthSeason'&&scene==='spiritRoom'){
      const a=npcSyncIdentity();
      if(a.owner!==a.account||a.teamId)return;
      stop();return openYinweiFrame(growthSeasonPage,'精灵成长季',scene);
    }
    if(id==='retreat'&&scene==='spiritRoom'){
      const a=npcSyncIdentity();
      if(a.owner!==a.account||a.teamId)return;
      stop();return openYinweiFrame(retreatPage,'吉祥仙境',scene);
    }
    if(id==='summerEgg'&&scene==='spiritRoom'){
      const a=npcSyncIdentity();
      if(a.owner!==a.account||a.teamId)return;
      stop();return openYinweiFrame(summerEggPage,'冰冰小不点',scene);
    }
    if(id==='spiritTreasure'&&scene==='spiritRoom'){
      stop();const owner=window.BoxSocial?.ownerForScene?.(scene);
      if(owner&&owner!==profile.account)return modal('精灵寻宝','请先回到自己的精灵小屋再寻宝。');
      return openYinweiFrame(treasureUrl+(details?.wetland?'#wetland':''),'精灵寻宝',scene);
    }
    if(scene==='coffee2'&&id==='drawAndGuess'){
      stop();return openYinweiFrame('canvas/drawAndGuess/index.html?v=video-645','一人画大家猜',scene);
    }
    if(scene==='townHall'&&(id==='citizenRules'||id==='protection')||scene==='factory'&&id==='diyBook'){
      const page=id==='diyBook'?'diy':'hall/'+(id==='protection'?'protection':'rules');
      stop();return openYinweiFrame('canvas/paint/reader.html?v=video-507#'+page,label,scene);
    }
    if(scene==='book'&&id==='bookLemon'||scene==='coffee2'&&id==='cafeLemon'){
      stop();return openYinweiFrame('canvas/lemon-hats/index.html?v=video-504','柠檬娃娃的礼物',scene);
    }
    if(scene==='book'&&id==='lib-topic'||scene==='coffee2'&&id==='cafe2-topic'){
      stop();return openYinweiFrame('canvas/topic/index.html','话题泡泡',scene);
    }
    if(scene==='book'&&['storyMachine','storyBox','mook'].includes(id)||scene==='coffee2'&&id==='cafeMook'){
      const url=id==='mook'||id==='cafeMook'?'reader.html?v=video-507':'story.html?v=video-777'+(id==='storyBox'?'':'#gallery');
      stop();return openYinweiFrame('canvas/paint/'+url,label||'故事泡泡机',scene);
    }
    if(scene==='paintingRoom'&&(id==='doodle'||id==='doodleShow')){
      stop();return drawingDesk(id==='doodleShow'?'gallery':'',label);
    }
    if(id==='lu88Sale'&&['3','beach','matou'].includes(scene)){
      stop();return openYinweiFrame('canvas/yinwei/merchant.html','路易88的收购摊',scene);
    }
    if(id==='oasisHatQuiz'&&scene==='oasis'){stop();return openYinweiFrame('canvas/oasis/hat-quiz.html?v=video-709','珊珊 · 猜猜这是什么绝版盒帽','oasis');}
    if(id==='momoOasis'&&scene==='oasis'){
      stop();return npcDialogue({name:'MOMO',portrait:'world-atlas/assets/characters/momo.png',
        text:'每天 17:00–19:00，戴上绿色小卫士击败风沙怪可得回天石。巧借东风仍从 18:00 开始，记得先接任务！',buttons:['风沙怪算术战']},id);
    }
    if(id==='desertFight'&&scene==='oasis'){stop();return openYinweiFrame('canvas/oasis/index.html?v=video-244','打败风沙怪','oasis');}
    if(id==='getGuardCap'){claimMapHat('guard');return;}
    if(id==='cherryDefense'&&scene==='10'){
      stop();return openYinweiFrame('canvas/cherry/index.html?v=video-180','拯救小樱桃',scene);
    }
    if(window.BoxScenes?.scenes?.[scene]?.ops?.some(o=>o.id===id&&o.energy)){
      stop();return openYinweiFrame('canvas/energy/index.html?v=video-185#'+id,'龙虎能量中心',scene);
    }
    if(window.BoxScenes?.scenes?.[scene]?.ops?.some(o=>o.id===id&&o.rally)){
      return openRally(id);
    }
    if(id==='beeKing'&&scene==='square')return openBeeKing();
    if(id==='beeIncubator'){claimMapHat('bee');return;}
    if(id==='avatarMachine'){claimMapHat('avatar');return;}
    if(id==='free-gift'){claimMapHat('christmas');return;}
    if(id==='hall-help'&&scene==='townHall'){closeAll();stop();window.BoxHandbook?.showHelp();return;}
    if(id==='egg1'&&scene==='forest'){
      stop();modal('你找到了一个彩蛋','“超级小玉”在《登上龙嘴》挑战中以 98940 分获得第一名！谢谢这位小盒子的坚持与努力。');return;
    }
    if(id==='innCashier'&&scene==='inn')return openDivingInn();
    if(id==='droomBill'&&scene==='divingroom')return openDivingInn('bill');
    if(id==='droomBed'&&scene==='divingroom'){
      const [x,y]=window.BoxScenes.scenes.divingroom.ops.find(op=>op.id===id).doorway.foot;
      moveTo(x-25,y-65,false,{exit:true,onArrival:()=>{if(scene==='divingroom')sitDown(2);}});return;
    }
    if(details?.scene===scene&&Number.isSafeInteger(details.expedition)){stop();openYinweiFrame('canvas/yinwei/expedition.html?area='+details.expedition,'隐卫探险',scene);return;}
    if(id==='antGuard'){stop();openYinweiFrame('canvas/antguard/index.html','灭蚁小卫士');return;}if(id==='alchemyPot'){stop();openYinweiFrame('canvas/alchemy/index.html','炼金锅');return;}if(id==='bhCatch'){stop();openYinweiFrame('canvas/bhcatch/index.html','捕捉成长剂');return;}if(id==='stonehengeSecret'){closeAll();stop();window.LocalWorldBattles?.openCamp();return;}if(window.BoxVoyage?.handleHotspot(id))return;if(id==='dada'){window.BoxQuay?.board();return;}if(id==='getSwimCap'){claimQuaySwim();return;}if(id==='getSpaceCap'||id==='getSharkCap'){claimMapHat(id==='getSpaceCap'?'space':'shark');return;}if(window.BoxBirth?.handleHotspot(id))return;if(window.BoxCraft?.handleHotspot(id))return;if(['farmFlip','luckyFarm','farmLucky','luckyFlip','showCard'].includes(id)){window.BoxFarm?.handleHotspot('farmFlip');return;}if(window.BoxTimedEvents?.handleHotspot(id))return;if(window.BoxKnowledge?.handleAction(id))return;if(id==='homeDecoration'){closeAll();window.BoxHome?.showWarehouse();return;}if(window.BoxOath?.handleHotspot(id))return;if(window.BoxLibrary?.handleHotspot(id))return;if(window.BoxGalaxyParts?.handleHotspot(id))return;if(window.BoxTheater?.handleHotspot(id))return;if(window.BoxTeams?.handleHotspot(id))return;if(window.BoxMining?.handleHotspot(id))return;if(window.BoxDream?.handleHotspot(id))return;if(window.BoxFarmGuide?.handleHotspot(id))return;if(window.BoxFarmDelivery?.handleHotspot(id))return;if(window.BoxFarm?.handleHotspot(id))return;if(games[id]){launchGame(id);return;}if(id==='skinPanel'){closeAll();window.BoxAppearance?.open();return;}if(id==='garageGrowth'||id==='garageGuide'){closeAll();stop();if(id==='garageGuide')window.BoxGarageGrowth?.openGuide();else window.BoxGarageGrowth?.open();return;}if(id==='garageTransport'){closeAll();window.BoxCompanions?.openGarage();return;}if(id==='summonSprit'&&scene==='treeHouse')return openCrystalBall();if(id==='newspaper'){openFrame(newsUrl,'往期盒报');return;}if(id==='meditationRoomData'){return openYinweiFrame('canvas/yinwei/kunta.html','我的昆塔');}if(scene==='tower1F'&&Object.hasOwn(towerTargets,id)){stop();return openYinweiFrame('canvas/yinwei/tower.html?target='+towerTargets[id],'使命之塔备战','tower1F');}if(details?.dialogue){npcDialogue(details.dialogue,id);return;}if(label)modal(label,'更多内容敬请期待。');};
  window.addEventListener('box:spiritinspect',e=>{const account=String(e.detail?.account||profile.account);if(!/^[1-9]\d{6}$/.test(account))return;
    if(account===profile.account&&!e.detail?.instanceId&&!e.detail?.id&&ownPersonalSpirit())return openCrystalBall();
    if(account!==profile.account&&window.BoxCompanions?.isPersonalSpirit?.(e.detail?.personal)){
      const icon=document.createElement('img');icon.src='map/spirit/'+e.detail.personal+'.png';icon.alt='个性精灵';
      stop();return swal({title:'个性精灵',content:icon,text:'这是魔法树屋水晶球里的伙伴。你也可以到干巴巴湿地找一只！',button:'知道了'});
    }
    let instanceId;if(account===profile.account){const rows=profile.inventory?.spirits||[],row=e.detail?.instanceId?rows.find(item=>item.instanceId===e.detail.instanceId&&item.id===e.detail.id):e.detail?.id?rows.find(item=>item.id===e.detail.id):rows.find(item=>item.instanceId===profile.spiritInstance);if(!row?.instanceId)return;instanceId=row.instanceId;}closeAll();stop();window.BoxCompanions?.openCard({account,instanceId});});
  const followingSpirit=$('#mySpirit');if(followingSpirit){followingSpirit.setAttribute('role','button');followingSpirit.setAttribute('aria-label','查看我的跟随精灵资料');followingSpirit.tabIndex=0;const inspect=e=>{if(e.type==='keydown'&&e.key!=='Enter'&&e.key!==' ')return;e.preventDefault();e.stopPropagation();if(!followingSpirit.hidden)window.dispatchEvent(new CustomEvent('box:spiritinspect',{detail:{account:profile.account}}));};followingSpirit.addEventListener('click',inspect);followingSpirit.addEventListener('keydown',inspect);}
  fetch('avatar-directions.json').then(r=>r.json()).then(data=>{directions=data;face(Number(player.dataset.dir??5));}).catch(()=>paint());
  function adoptProfile(value){
    if(!value||String(value.account)!==String(profile.account))return;
    const oldSpeed=movementSpeed();
    const oldHat=profile.outfit?.hat||profile.hat||'default',wasDriving=profile.inventory?.transports?.some(row=>Array.isArray(row)&&String(row[0])===oldHat);
    const before=[profile.name,profile.skin,profile.outfit?.hat||profile.hat,profile.spirit].join('|');
    if(!Object.hasOwn(value,'oath'))delete profile.oath;
    if(!Object.hasOwn(value,'athlete'))delete profile.athlete;
    if(!Object.hasOwn(value,'dragonTrial'))delete profile.dragonTrial;
    Object.assign(profile,value);activityLabel(profile);updateMapLabel();$('#move .name').textContent=profile.name;$('#bpInfo .iAcc').textContent=profile.account;$('#coin').textContent=profile.coins;const level=Number.isSafeInteger(profile.citizen?.level)?profile.citizen.level:1;$('#citizenLevel').textContent='Lv '+level;citizenButton.title='公民等级 '+level+' · 荣誉 '+(profile.citizen?.honor||0);
    const title=profile.oath?.equipped===true?profile.oath.title:profile.athlete?.equipped===true?'奥运健将':'',name=$('#move .name');
    showMedal(name,value.medal);showMemorySun();
    if(name.dataset){if(title)name.dataset.displayTitle=title;else delete name.dataset.displayTitle;}
    $('#bpInfo .iTitle').textContent=title||'无';
    window.BoxBackpack?.profileChanged(profile);
    // Freeze at the rendered location if the server changes driving privilege
    // or equipment mid-trip. A stale vehicle transition must not keep its speed
    // or complete an already cancelled doorway callback after dismounting.
    if(travelling&&(oldSpeed!==movementSpeed()||wasDriving&&oldHat!==(profile.outfit?.hat||profile.hat||'default')))stop();
    paint();renderHat();renderSpirit();window.BoxInventory?.refresh();window.BoxCompanions?.onProfile(profile);window.BoxGarageGrowth?.onProfile(profile);paintSound(profile.sound===false);window.BoxAudio?.setMuted(profile.sound===false);
    if(before!==[profile.name,profile.skin,profile.outfit?.hat||profile.hat,profile.spirit].join('|'))window.BoxOnline?.profileChanged();
  }
  window.addEventListener('box:profile',()=>{const context=npcSyncIdentity(),owner=npcView||npcTicket;if(topShelf&&!npcSameContext(topShelf.context,context))closeTopShelf();if(owner&&!npcSameContext(owner.context,context))invalidateNpcPresentation();});
  for(const e of ['box:logout','pagehide','box:scenechanged'])window.addEventListener(e,clearDuty);
  window.addEventListener('box:scenechanged',()=>{showMemorySun();cancelCareer();invalidateNpcPresentation();});
  window.addEventListener('box:logout',()=>{cancelCareer();npcIdentityEpoch++;invalidateNpcPresentation();});
  window.addEventListener('pagehide',()=>{cancelCareer();npcPageHidden=true;npcIdentityEpoch++;invalidateNpcPresentation();npcLogoutDocument?.removeEventListener?.('click',npcLogout,true);npcLogoutDocument=null;});
  window.addEventListener('pageshow',event=>{if(event.persisted){npcPageHidden=false;npcIdentityEpoch++;npcSyncIdentity();invalidateNpcPresentation();bindNpcLogout();}});
  document.addEventListener('click',event=>{
    npcLogout(event);const owner=npcView||npcTicket;if(!owner||event.target?.closest?.('#dialog'))return;
    if(owner===npcTicket&&owner.phase==='confirm'&&event.target?.closest?.('.swal-overlay'))return;
    invalidateNpcPresentation();
  },true);
  bindNpcLogout();
  window.addEventListener('box:profile',e=>adoptProfile(e.detail));
  function ownPersonalSpirit(){
    return window.BoxCompanions?.isPersonalSpirit?.(profile.spirit)&&profile.spirit===profile.personalSpirit;
  }
  function renderSpirit(){
    const id=profile.spirit,sp=$('#mySpirit'),personal=ownPersonalSpirit();
    const valid=personal||(['seedBaby','dropBaby','numbMonkey','thunderMice'].includes(id)||window.BoxCompanions?.isFighter?.(id))&&profile.inventory?.spirits?.some(item=>item.id===id);
    const art=valid&&!personal&&window.BoxCompanions?.formArt?.(window.BoxCompanions?.follower?.(profile));
    sp.hidden=!valid;sp.style.backgroundImage=valid?"url('"+(art||'map/spirit/'+id+'.png')+"')":'none';
    sp.setAttribute('aria-label',personal?'查看我的个性精灵':'查看我的跟随精灵资料');
  }
  window.BoxBackpack?.init();
  paint();updateMarker();window.BoxInventory?.init({getProfile:()=>profile,equipHat,quickWear:true,renderHat,openFrame,
      openDragonTrial(){stop();openYinweiFrame('canvas/dragon-hats/index.html?v=video-768','龙族之帽 · 本机试戴');}});window.BoxCompanions?.init({profile,getProfile:()=>profile,equipHat,onError:reportError,stopMovement:()=>stop(),openOwner:account=>window.BoxSocial?.openCard(account)});adoptProfile(profile);
  window.BoxHandbook?.init({profile,stopMovement:()=>stop(),onAction:handbookAction,onFeedback:()=>openFeedback('help',$('#handbookLayer'))});
  const start=window.BoxScenes?.scenes?.[profile.scene]?profile.scene:'coffee2';
  if(window.BoxScenes)window.BoxScenes.load(start);
  else window.addEventListener('box-scenes-ready',()=>window.BoxScenes.load(start),{once:true});
  function worldBattleTravel(to,{profile:value}={}){
    if(to!=='volcano'||scene!=='boomzone'||String(value?.account)!==String(profile.account)||value?.scene!==to||value?.server!==profile.server)return;
    stop();closeAll();window.BoxScenes?.load(to,{onReady:()=>{moveTo(value.x,value.y,true,{exit:true});face(value.direction);}});
  }
  window.addEventListener('box:world-battle-handoff',e=>worldBattleTravel('volcano',{profile:e.detail?.profile}));
  // The first supply, camp or battle map loads its code before committing.
  // Bind the adapter once the map is current, including a direct reconnect.
  function attachWorldBattles(){
    const battles=window.LocalWorldBattles;
    if(!battles?.configure)return;
    window.removeEventListener('box:scenechanged',attachWorldBattles);
    battles.configure({getContext:()=>({account:profile.account,server:profile.server,scene}),
      request:window.BoxAPI.request,applyProfile:window.BoxAPI.adopt,travel:worldBattleTravel});
  }
  window.addEventListener('box:scenechanged',attachWorldBattles);
  attachWorldBattles();
  window.BoxGame={get pollenBoard(){return pollenBoard;},backToRecord,get sweepBoard(){return sweepBoard;},magicBeansUrl,openDreamCapsules,openEnvoy:()=>openEnvoy(),openSummerStars,openWingBoard:()=>openSports('wings-course'),openPollenBoard:()=>openSports('wings-pollen'),visitDreamTrial,visitDreamMap,openCitizenStatus:()=>openCareer(true),openBounty,openSprint,openSprintFive,openReporters,openBuzz,openDuanwu,openFrog,openPlank,openMirage,openCaptain,openShadow:()=>openPotion('shadow'),openTiny:()=>openPotion('tiny'),openRemedy:()=>openPotion('remedy'),openGlass,openHorn,openBeanStory,openHomework:()=>openBook('homework'),openTeachersDay:()=>openBook('teachers-day'),openHelpDesk:()=>openBook('help-desk'),openColour:()=>openBook('colour'),openCaterpillar:()=>openBook('caterpillar'),openSeal:()=>openBook('demon-seal'),openDreamMonster:()=>openBook('dream-monster'),openOtter:()=>openBook('otter'),openDaily:()=>openDaily(),openHoney:()=>openBook('honey'),visitRope,visitStarRain,openCrater,openPandaEggs,openPearlBook:()=>openPearls('guide'),openGalaxyBook:()=>openYinweiFrame('canvas/galaxy-log/index.html?v=video-473','银河七号 · 寻宝路线'),openSummer,openMariana,openFatherGift,openBlessings,openWaterMirror,playDestination,dragonTopic:true,summerDesign:true,breadDraft,openKnowledgeBoard,openMoonTrail,openScienceWeek,openRaft,openIsland,openCrystalBall,openGrowth,openCharge,openCarPaint,openPearls,openRedRun,openCandy,openWhisper,openKuntaClub,openBeeKing,openRallyMail,openMedals,openEnergy,openActivity:window.onSceneHotspot,openFrame,openYinweiFrame,openNewsArchive,handbookAction,travelTo,mapPermission,onPhantom,moveTo,face,send,receiveChat,show,hide,stop,closePanels:closeAll,equipHat,profile,get scene(){return scene},get currentScene(){return scene},get transcript(){return [...transcript]}};
})();
