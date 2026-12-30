/* Native maimai shell, real registered friends, and one canonical house owner.
 * Bootstrap awaits init() after Cookie authentication and before the game loads.
 */
(function(root){
  'use strict';
  const visitScenes=new Set(['home','homeEarly','farm','garage','spiritRoom','mushroom1','garden1','bear1','strawberry1']);
  const privateScenes=new Set([...visitScenes,'spriteTrial','trialFire','trialWater','trialWood','trialThunder','trialCave','story1act1']);
  const emptyList=()=>({friends:[],incoming:[],outgoing:[],blocks:[],teamChat:null,revision:-1,limit:500});
  let profile=null,host=null,initialized=false,state=emptyList();
  let version=0,readVersion=0,searchVersion=0,searchResults=null,writing=false,refreshTimer=0,menu=null,banner=null,statusNode=null;
  let card=null,cardVersion=0,cardFocus=null,cardBook=null,friendAck=null,toast=null,toastTimer=0,onlineNotices=true;
  const noticeTimes=new Map(),pendingAcceptances=new Map(),shownAcceptances=new Map();
  let acceptanceNotices=true;
  let lastTowerAward=null,cardTabs=null;
  const initialGroups=()=>({g:false,f:false,b:false,r:true,o:false});
  let expanded=initialGroups();
  const names=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
  const $=selector=>document.querySelector(selector);
  const account=()=>String(root.BoxAPI?.getProfile?.()?.account||profile?.account||'');
  const mine=()=>{const p=root.BoxAPI?.getProfile?.()||profile;return p?{account:String(p.account),name:String(p.name)}:null;};
  const currentScene=()=>String(root.BoxScenes?.current||root.BoxGame?.scene||profile?.scene||'');
  const currentServer=()=>Number(root.BoxAPI?.getProfile?.()?.server||profile?.server)||1;
  const safeAccount=value=>typeof value==='string'&&/^\d{1,9}$/.test(value);
  function request(path,options={}){return root.BoxAPI.request(path,{...options,adoptProfile:false});}
  function node(tag,className,text){const element=document.createElement(tag);if(className)element.className=className;if(text!==undefined)element.textContent=String(text);return element;}
  function button(text,fn,className='mm-add'){
    const element=node('button',className,text),who=account();element.type='button';element.disabled=writing;
    element.addEventListener('click',event=>{event.stopPropagation();if(!element.disabled&&who===account()&&document.body.contains(element))fn(event);});return element;
  }
  function report(text,error=false){
    if(!statusNode)return;statusNode.textContent=String(text||'');statusNode.hidden=!text;statusNode.classList.toggle('social-error',error);
  }
  function closeMenu(){menu?.remove();menu=null;}
  const publicNumber=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
  const publicInt=(value,min=0)=>Number.isSafeInteger(value)&&value>=min?value:null;
  const publicText=value=>typeof value==='string'&&value.trim()&&value.length<=120&&!/[\x00-\x1f\x7f]/.test(value)?value:null;
  const stat=value=>publicNumber(value)===null?'—':String(value);
  function cardTeam(value){
    if(value===null)return {id:'无',name:'无'};
    if(!value||typeof value!=='object'||Array.isArray(value)||publicInt(value.id,1)===null||publicText(value.name)===null)return {id:'—',name:'—'};
    return {id:String(value.id),name:value.name};
  }
  function ownsFriendAck(ack){return !!ack&&$('.swal-modal')===ack.modal&&document.body.contains(ack.text)&&ack.modal.contains(ack.text);}
  function dropFriendAck(){const ack=friendAck;friendAck=null;if(ownsFriendAck(ack))root.swal.close();}
  function closeCard(){
    closePeerMenu();stopLesson();dropFriendAck();++cardVersion;locationCard=cardTabs=null;
    if(!card)return;
    card.remove();card=null;
    if(cardBook){cardBook.inert=false;cardBook=null;root.BoxHomeVisitors?.resumeNotes?.();}
    if(cardFocus&&document.body.contains(cardFocus))cardFocus.focus?.({preventScroll:true});
    cardFocus=null;
    root.BoxPrivateChat?.resumeReading?.();
  }
  async function requestFromCard(user,panel,displayedVersion,add){
    if(writing||displayedVersion!==cardVersion||!card?.contains(panel)||$('.swal-overlay--show-modal'))return;
    const who=account(),server=currentServer(),scene=currentScene(),epoch=version,modal=$('.swal-modal'),content=modal?.firstElementChild;
    add.disabled=true;const saved=await write('/api/friends/request',{target:user.account}),sent=saved?.request;
    if(displayedVersion===cardVersion&&card?.contains(panel))add.disabled=relation(user.account)!=='none'||writing;
    if(displayedVersion!==cardVersion||!card?.contains(panel)||who!==account()||server!==currentServer()||scene!==currentScene()||epoch!==version)return;
    // A successful HTTP response may instead describe an existing friendship or
    // an incoming request. Only this account's confirmed outgoing request fits.
    // The other player may have already responded by the time the list refresh completes.
    if(relation(user.account)!=='outgoing'||!state.outgoing.some(row=>row.id===sent?.id))return;
    if(!Number.isSafeInteger(sent?.id)||sent.id<1||sent.state!=='pending'||sent.sender?.account!==who||sent.recipient?.account!==user.account)return;
    if(typeof root.swal!=='function'||$('.swal-overlay--show-modal')||$('.swal-modal')!==modal||modal?.firstElementChild!==content)return;
    const focus=cardFocus;closeCard();
    if(!$('#socialFriendAckStyle')){const style=node('style');style.id='socialFriendAckStyle';style.textContent='.swal-modal.social-friend-request-ack::after{background:#cfeeda}';document.body.append(style);}
    const result=root.swal({title:'系统提示',text:'添加好友的请求已经发送，等待回应！',buttons:'确定',className:'social-friend-request-ack',closeOnClickOutside:true,closeOnEsc:true});
    const ack={target:user.account,modal:$('.swal-modal'),text:$('.swal-modal .swal-text'),cardVersion};friendAck=ack;
    Promise.resolve(result).then(value=>{if(friendAck!==ack)return;friendAck=null;if(value===true&&ownsFriendAck(ack)&&ack.cardVersion===cardVersion&&who===account()&&server===currentServer()&&scene===currentScene()&&epoch===version&&document.body.contains(focus))focus.focus?.();});
  }
  function closeNotice(){clearTimeout(toastTimer);toastTimer=0;toast?.remove();toast=null;}
  function dismissTowerLevel(){if(toast?.className.includes('social-level-toast'))closeNotice();}
  function dismissNoticeLater(){clearTimeout(toastTimer);toastTimer=setTimeout(closeNotice,10000);}
  // 只读取刚完成的同源塔战框架，不接受聊天正文、地址或来自 postMessage 的等级。
  function notifyTowerLevel(sender){
    const frame=$('#game2 iframe'),p=root.BoxAPI?.getProfile?.();
    if(!initialized||!frame||frame.contentWindow!==sender||frame.getAttribute('src')?.split('?')[0]!=='canvas/yinwei/tower.html'||
       !p||p.account!==profile?.account||p.server!==profile?.server||p.scene!=='tower1F'||currentScene()!=='tower1F'||
       p.visitOwner||p.visitTeamId)return;
    const k=sender.BoxTowerBattle?.state,b=k?.tower,r=b?.receipt,from=r?.promotion?.from?.level,to=r?.promotion?.to?.level;
    if(k?.account!==p.account||b?.status!=='won'||r?.kind!=='kuntaTower'||r.prize!=='awarded'||
       !b.id||r.id!=='kunta-tower:'+b.id||r.id===lastTowerAward||!Number.isSafeInteger(from)||
       !Number.isSafeInteger(to)||from<1||from>=to||to>31||to!==k.level)return;
    lastTowerAward=r.id;
    closeNotice();
    toast=node('aside','social-online-toast social-level-toast');
    const head=node('div','social-toast-head'),dismiss=button('×',closeNotice,'social-toast-close');
    dismiss.setAttribute('aria-label','关闭升级提醒');dismiss.disabled=false;
    head.append(node('span','','盒子世界提醒你'),dismiss);
    const text=node('p','social-toast-text','恭喜你升级到');
    text.append(node('strong','','隐卫Lv'+to),document.createTextNode('，努力让自己变得更强吧！'));
    toast.append(head,text);showNotice();
  }
  function showNotice(){
    toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');
    toast.addEventListener('pointerdown',event=>event.stopPropagation());toast.addEventListener('click',event=>event.stopPropagation());
    toast.addEventListener('pointerenter',()=>clearTimeout(toastTimer));toast.addEventListener('pointerleave',dismissNoticeLater);
    ($('#mapContainer')||document.body).append(toast);dismissNoticeLater();
  }
  // E3 06:11. A generic refresh, presence change or an old friend at login
  // isn't an acceptance. Keep a short-lived hint until the fresh list arrives.
  function queueAcceptance(row){
    const peer=row?.peer;
    if(!initialized||!acceptanceNotices||!safeAccount(peer)||peer===account()||
       publicInt(row.requestId,1)===null||publicInt(row.since)===null||row.since>8640000000000000||
       (shownAcceptances.get(peer)||0)>=row.requestId||
       (pendingAcceptances.get(peer)?.id||0)>=row.requestId)return;
    pendingAcceptances.set(peer,{id:row.requestId,since:row.since,expires:Date.now()+30000});
  }
  function reconcileNotices(){
    if(friendAck&&relation(friendAck.target)!=='outgoing')dropFriendAck();
    const friend=id=>state.friends.find(user=>user.account===id);
    if(toast?.dataset.friend){
      const current=friend(toast.dataset.friend);
      if(!current||toast.dataset.since&&String(current.since)!==toast.dataset.since)closeNotice();
    }
    if(writing)return;
    for(const [peer,event] of pendingAcceptances){
      pendingAcceptances.delete(peer);
      const user=friend(peer);
      if(!user||user.since!==event.since||!acceptanceNotices||event.expires<Date.now()||
        (shownAcceptances.get(peer)||0)>=event.id)continue;
      shownAcceptances.set(peer,event.id);
      if(shownAcceptances.size>500)shownAcceptances.delete(shownAcceptances.keys().next().value);
      friendNotice(user,event.since);
    }
  }
  function notifyOnline(user){
    if(!onlineNotices||!safeAccount(user.account))return;
    const time=Date.now();if(time-(noticeTimes.get(user.account)||0)<30000)return;noticeTimes.set(user.account,time);
    if(toast?.dataset.since)return;
    friendNotice(user);
  }
  function friendNotice(user,since){
    const accepted=since!==undefined;
    const current=()=>relation(user.account)==='friend'&&(!accepted||
      state.friends.some(row=>row.account===user.account&&row.since===since));
    const view=()=>{if(current())openCard(user.account);};
    closeNotice();toast=node('aside','social-online-toast social-friend-notice');
    toast.dataset.friend=user.account;if(accepted)toast.dataset.since=String(since);
    const time=accepted?since:Date.now();
    const head=node('div','social-toast-head'),stamp=new Date(time).toLocaleTimeString('zh-CN',{hour12:false});
    const dismiss=button('×',closeNotice,'social-toast-close');dismiss.setAttribute('aria-label','关闭好友提醒');
    head.append(node('span','',stamp),dismiss);
    const text=node('p','social-toast-text');
    text.append(button(user.name,view,'social-text-link'),document.createTextNode(accepted?' 同意加你为好友。':' 上线了'));
    const settings=node('div','social-toast-settings');settings.hidden=true;
    const label=node('label',''),check=node('input','');check.type='checkbox';check.checked=onlineNotices;
    check.addEventListener('change',()=>{onlineNotices=check.checked;});
    label.append(check,document.createTextNode('提醒好友上线'));settings.append(label);
    const consent=node('label',''),show=node('input','');show.type='checkbox';show.checked=acceptanceNotices;
    show.addEventListener('change',()=>{acceptanceNotices=show.checked;if(!acceptanceNotices)pendingAcceptances.clear();});
    consent.append(show,document.createTextNode('提醒好友通过申请'));settings.append(consent);
    const foot=node('div','social-toast-foot');
    foot.append(button('设置',()=>{settings.hidden=!settings.hidden;},'social-text-link'));
    if(!root.BoxPrivateChat?.open)foot.append(button('查看名片',view,'social-text-link'));
    if(root.BoxPrivateChat?.open)foot.append(button('发起聊天',()=>{
      if(!current())return;
      closeNotice();closeCard();root.BoxPrivateChat.open(user.account);
    },'social-text-link'));
    toast.append(head,text,settings,foot);showNotice();
  }
  function portrait(user,holder){
    const source=$('#bpAvatar');
    if(!source||typeof source.cloneNode!=='function'||!user.skin){holder.append(node('span','social-portrait-unknown','?'));return;}
    const avatar=source.cloneNode(true);avatar.removeAttribute('id');avatar.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
    avatar.className='sprite wear social-card-avatar';avatar.removeAttribute('style');
    root.BoxAvatarActions?.stop?.(avatar);avatar.querySelectorAll('.name,.uid,.msg,.emojiBox,.holoPlaceholder').forEach(el=>el.remove());
    // A clone may still be wearing the owner's SVG mount. Cards in another
    // document aren't visited by the main scene's geometry observer.
    avatar.querySelectorAll('.native-avatar-wear-layer,.native-head-defs,.native-hat-lining').forEach(el=>el.remove());
    avatar.querySelectorAll('[data-head-clip]').forEach(el=>{el.removeAttribute('clip-path');el.removeAttribute('data-head-clip');});
    const skin=/^(#[\da-f]{3,8}|lightblue|lightgreen|pink|orange|yellow|red|blue|green|purple|white|black)$/i.test(user.skin)?user.skin:'lightblue';
    avatar.querySelectorAll('.spriteFace,.spriteMouth,.native-avatar-skin').forEach(el=>{el.style.fill=skin;});
    const wear=avatar.querySelector('.wearBox');if(wear){wear.replaceChildren();delete wear.dataset.nativeHat;delete wear.dataset.seatMounted;wear.removeAttribute('style');wear.dataset.localHat='default';}
    holder.append(avatar);
    function wearHat(){
      root.BoxInventory?.applyHat?.(avatar,user.outfit?.hat||'default',0,user.outfit?.paint||'factory');
    }
    wearHat();
    Promise.resolve(root.BoxInventory?.ready).then(()=>{if(avatar.isConnected&&holder.contains(avatar))wearHat();});
  }
  // E3 15:09–15:16: the green strip identifies a *friend's* actual
  // station and scene. A directory result or a saved profile isn't presence.
  let locationCard=null;
  function destination(presence){
    const id=presence?.scene,server=presence?.server,scenes=root.BoxScenes?.scenes;
    if(presence?.online!==true||!Number.isSafeInteger(server)||server<1||server>120||
       typeof id!=='string'||!scenes||!Object.prototype.hasOwnProperty.call(scenes,id))return null;
    const name=publicText(scenes[id]?.name);
    return name?{id,server,name,owner:presence.owner||''}:null;
  }
  function friendPlace(target){
    if(relation(target)!=='friend')return null;
    return destination(state.friends.find(row=>row.account===target)?.presence);
  }
  function samePlace(a,b){
    return !!a&&a.server===b?.server&&a.id===b.id&&a.owner===b.owner;
  }
  function placeLabel(place){return place.server+'站台'+place.name;}
  function updateLocation(){
    const bar=locationCard;
    if(!bar||!card?.contains(bar.panel))return;
    const friend=relation(bar.target)==='friend',place=friendPlace(bar.target);
    const unavailable=state.friends.find(row=>row.account===bar.target)?.presence?.online?'位置暂不可用':'好友不在线';
    bar.strip.hidden=!friend;bar.name.hidden=friend;
    bar.text.textContent=bar.busy?'正在确认…':place?placeLabel(place):unavailable;
    bar.find.disabled=bar.busy||!place||writing;
    bar.find.title=place?'去找好友：'+placeLabel(place):unavailable;
    bar.find.setAttribute('aria-label',bar.find.title);
    bar.letter.disabled=!friend||bar.busy||writing||!root.BoxPost?.openCompose;
    if(!friend)bar.text.textContent='';
  }
  function mountLocation(panel,name,target){
    if(!safeAccount(target)||target===account())return;
    const strip=node('div','social-card-place');
    const text=node('span','social-place-label');
    const find=button('',()=>findFriend(bar),'social-place-find');
    const lens=node('i','social-place-lens');lens.setAttribute('aria-hidden','true');
    find.append(text,lens);
    const letter=button('',()=>{
      if(locationCard!==bar||bar.busy||relation(target)!=='friend'||!root.BoxPost?.openCompose)return;
      closeCard();close();root.BoxPrivateChat?.close?.();root.BoxPost.openCompose(target);
    },'social-place-letter');
    letter.title='给好友写信';letter.setAttribute('aria-label',letter.title);
    const bar=locationCard={target,panel,name,strip,text,find,letter,busy:false};
    strip.append(find,letter);panel.append(strip);updateLocation();
  }
  const islandRooms=new Set(['beach','dinosaur','stonehenge','forest','tribe','mouth','jurassicForest']);
  function travelWarning(place,target){
    const from=currentScene(),to=place.id;
    if(from==='divingroom'||from==='dada')return root.BoxGame?.mapPermission?.('1')||'请先离开当前场景。';
    if(to==='divingroom')return '这是好友的客房，约在潜水客栈大厅见吧！';
    if(to==='dada')return '请先去码头乘坐哒哒号。';
    if(visitScenes.has(to))return place.owner===target?'':'好友正在别人的小家做客，暂时不能跟去。';
    if(place.owner||privateScenes.has(to)||['tang','hmos','towerHall','tower1F','meditationRoom'].includes(to))
      return '这里不能直接进入，请从对应入口前往。';
    if(to==='dinosaur'&&root.BoxGame?.onPhantom?.())return '';
    if(islandRooms.has(to)||to==='mirrorBeach')return '请从码头乘哒哒号到恐龙岛。';
    if(root.BoxScenes?.scenes?.[to]?.mirrorFrom||['mirrorWetland','mirrorDitch','reverseBlackHole'].includes(to))return '请通过场景里的镜子进入反转世界。';
    const gate=['inn','ballRoom','colaShip','ditch'].includes(to)?'8':
      ['peanutplanet','peanutmine','spaceStation'].includes(to)?'10':to;
    return root.BoxGame?.mapPermission?.(gate)||'';
  }
  function alreadyHere(place){
    const line=node('p','social-place-here');
    line.append(document.createTextNode('已经在'),node('b','',place.name),document.createTextNode('了！不用转换场景。'));
    root.swal?.({title:'系统提示',content:line,buttons:'确定',className:'social-place-message'});
  }
  async function findFriend(bar){
    if(locationCard!==bar||bar.busy||writing||$('.swal-overlay--show-modal'))return;
    const {target,panel}=bar,place=friendPlace(target),online=root.BoxOnline;
    if(!place)return;
    const who=account(),source=currentScene(),server=currentServer(),epoch=online?.sceneEpoch;
    const sameUser=()=>who===account()&&root.BoxOnline===online;
    const active=()=>sameUser()&&locationCard===bar&&!!card?.contains(panel)&&server===currentServer()&&source===currentScene();
    const fresh=()=>samePlace(place,friendPlace(target));
    const message=text=>{const line=panel.querySelector('.social-card-status');if(line)line.textContent=text;};
    const changed='好友的位置变了，请重新选择。';
    const blocked=()=>root.BoxTravel?.active||root.BoxWorldAtlas?.busy||root.BoxScenes?.loading||root.BoxLoading?.active;
    const ready=()=>online?.ready&&epoch===online.sceneEpoch&&online.room?.server===server&&online.room?.scene===source;
    if(!ready()||blocked())return message('请等当前场景连接成功后再试。');
    bar.busy=true;updateLocation();message('');
    let changing=false;
    try{
      // Reuse the authenticated, read-only permission check. It verifies both
      // block directions, accepted friendship and any room lock at click time.
      const room=visitScenes.has(place.id);
      const data=await request('/api/friends/visit?owner='+encodeURIComponent(target)+'&scene='+(room?place.id:'home'));
      if(!active())return;
      if(!ready()||blocked()||!fresh()||data.owner?.account!==target)return message(changed);
      if(!samePlace(place,destination(data.presence))){
        // If a socket update was missed, refresh the label, not the itinerary.
        scheduleRefresh();return message(changed);
      }
      if(server===place.server&&source===place.id&&place.id!=='divingroom'&&
          (visitScenes.has(source)?place.owner===target&&ownerForScene(source)===target:!privateScenes.has(source)&&!place.owner)){
        closeCard();close();root.BoxPrivateChat?.close?.();return alreadyHere(place);
      }
      const denied=travelWarning(place,target);
      if(denied)return message(denied);
      if(server!==place.server){
        const go=await root.swal?.({title:'系统提示',text:'要切换到'+placeLabel(place)+'去找好友吗？',buttons:['取消','确定'],className:'social-place-message'});
        if(!go||!active())return;
        if(!fresh()||!ready()||blocked())return message(changed);
        await root.BoxScenes.prepare('1');
        if(!active())return;
        if(!fresh()||!ready()||blocked()||travelWarning(place,target))return message(changed);
        root.BoxGame.stop();changing=true;
        await online.switchStation(place.server);
        // The confirmed switch itself closes the original card and loads the
        // central station. Never follow an old response into a different room.
        if(!sameUser()||!online.ready||online.room?.server!==place.server||currentServer()!==place.server||
           currentScene()!=='1'||online.room.scene!=='1'||card)return;
        if(!fresh()||travelWarning(place,target)){
          root.swal?.({title:'系统提示',text:changed,buttons:'确定'});return;
        }
      }
      closeCard();close();root.BoxPrivateChat?.close?.();root.BoxGame.stop();
      if(changing&&place.id==='1')return;
      const scope=online.sceneEpoch,stamp=++version;
      const current=()=>stamp===version&&sameUser()&&scope===online.sceneEpoch&&online.ready&&
        currentServer()===place.server&&fresh()&&!travelWarning(place,target);
      if(room){
        navigateScene(place.id,{beforeCommit(){
          if(!current())return false;
          setHost(data.owner);return true;
        },onReady:paintHouse});
      }else root.BoxGame.travelTo(place.id,{beforeCommit:current});
    }catch(error){
      if(active())message(error.message||'暂时无法找到好友，请重试。');
    }finally{
      if(locationCard===bar){bar.busy=false;updateLocation();}
    }
  }
  // E3 05:59–06:00. The hit target belongs to the remote box, not its
  // transparent 200px name strip or its companion. Keep the name shortcut.
  let peerMenu=null;
  function closePeerMenu(refocus=false){
    const old=peerMenu;if(!old)return;
    peerMenu=null;old.menu.remove();old.hit.setAttribute('aria-expanded','false');
    if(refocus&&document.body.contains(old.hit))old.hit.focus();
  }
  const teachers=new WeakMap(),peerNames=new WeakMap();
  const newYearHat=()=>{
    const id=root.BoxAPI?.getProfile?.()?.outfit?.hat;
    return typeof id==='string'&&/^103(?:59|6[0-4])$/.test(id)?id:'';
  };
  const festive=()=>root.BoxAPI?.getProfile?.()?.outfit?.hat==='10357';
  const footballHat=()=>{
    const hat=root.BoxAPI?.getProfile?.()?.outfit?.hat;
    return typeof hat==='string'&&hatSkill(hat)==='学球'?hat:'';
  };
  const dragonHat=()=>root.BoxAPI?.getProfile?.()?.outfit?.hat==='10074';
  const hatSkill=id=>id==='10074'?'猜拳':/^1031[5-7]$/.test(id)?'学球':/^1031[89]$/.test(id)?'学厨':
    /^103(?:59|6[0-4])$/.test(id)?'拜年':/^1018[6-8]$/.test(id)?'出招':['share','10104'].includes(id)?'换礼':'';
  let lessonPeer=null;
  function stopLesson(){
    lessonPeer=null;root.BoxHatSkills?.close?.();
  }
  function forgetPeer(el,removed=false){
    if(peerMenu?.el===el)closePeerMenu();
    if(removed){peerNames.delete(el);teachers.delete(el);if(lessonPeer?.el===el)stopLesson();}
  }
  async function askTeacher(el,hit,skill,hat=null){
    const dragon=skill.skill==='猜拳',holiday=skill.skill==='圣诞快乐'||skill.skill==='闹新春';
    const matches=()=>hat?hat===footballHat()&&teachers.get(el)===skill&&skill.skill==='学球':holiday?peerNames.get(el)===skill.name&&
      (skill.hatId?skill.hatId===newYearHat():festive()):teachers.get(el)===skill&&(!dragon||dragonHat());
    if(peerMenu?.el!==el)return;
    if(!matches()){if(dragon)closePeerMenu(true);return;}
    const who=account(),target=el.dataset.account,epoch=root.BoxOnline?.sceneEpoch;
    const current=()=>lessonPeer===job&&who===account()&&root.BoxOnline?.ready&&epoch===root.BoxOnline.sceneEpoch&&
      document.body.contains(el)&&el.dataset.account===target&&matches();
    if(!root.BoxOnline?.ready)return;
    const job=lessonPeer={el};hit.setAttribute('aria-busy','true');
    const action=peerMenu.menu.querySelector(hat?'.social-peer-football':holiday?'.social-peer-holiday':'.social-peer-skill');action.disabled=true;
    try{
      const duel=skill.skill==='出招',gift=dragon||!!hat||holiday||skill.skill==='换礼';
      if(gift){
        await root.BoxSceneLoading.prepareLiveGifts();
        if(dragon&&!root.BoxLiveGifts?.dragon)throw Error('猜拳还未加载');
      }
      else if(duel)await root.BoxSceneLoading.prepareKnights();
      else await root.BoxSceneLoading?.prepareHatSkills?.();
      if(!current()||peerMenu?.el!==el||!action.parentNode||!peerMenu.menu.contains(action))return;
      closePeerMenu();
      if(dragon)root.BoxLiveGifts.dragon({name:skill.name,target,hit,current});
      else if(hat)root.BoxLiveGifts.football({name:skill.name,target,hit,current},hat,skill.hatId);
      else if(gift)root.BoxLiveGifts.ask({...skill,target,hit,current});
      else if(duel)root.BoxKnights.ask({...skill,target,hit,current});
      else root.BoxHatSkills.open({...skill,target,hit,current});
    }catch{
      if(current()&&peerMenu?.el===el){action.textContent='重试';action.disabled=false;}
    }finally{
      if(dragon&&lessonPeer===job&&peerMenu?.el===el&&!current())closePeerMenu();
      if(job===lessonPeer||lessonPeer?.el!==el)hit.setAttribute('aria-busy','false');
    }
  }
  function preparePeer(el,name,hat='default',skin){
    if(!initialized||!el||!safeAccount(el.dataset?.account))return;
    let hit=el.querySelector('.social-peer-hit');
    if(!hit){
      hit=node('button','social-peer-hit');hit.type='button';hit.setAttribute('aria-expanded','false');
      const who=account();
      hit.addEventListener('pointerdown',event=>event.stopPropagation());
      hit.addEventListener('click',event=>{
        event.stopPropagation();
        if(who!==account()||!document.body.contains(el)||el.dataset.account===who)return;
        if(peerMenu?.el===el){closePeerMenu();return;}
        showPeerMenu(el,hit);
      });
      el.append(hit);
    }
    const hatId=String(hat),last=teachers.get(el),skill=hatSkill(hatId);
    if((last?.hatId||'')!==(skill?hatId:'')||last&&(last.name!==name||last.skin!==skin)){
      forgetPeer(el,true);
      if(skill)teachers.set(el,{hatId,name,skill,skin});
    }
    peerNames.set(el,name);
    hit.classList.toggle('iron-peer-hit',skill==='出招');
    const label='查看 '+name+' 的名片或勋章'+(skill&&(skill!=='猜拳'||dragonHat())?'，也可以'+skill:'')+(skill==='学球'&&footballHat()?'，邀请一起练球':festive()?'，邀请过圣诞':newYearHat()?'，邀请闹新春':'');
    if(hit.getAttribute('aria-label')!==label)hit.setAttribute('aria-label',label);
  }
  // The New Year signs span the same height as the floating card button.
  // Keep this room's controls together, preferring a side clear of signs.
  function placePlazaMenu(menu,count,x,y,rootBox){
    menu.classList.toggle('plaza-menu',true);
    const w=158,h=count>2?162:88,scaleX=1024/(rootBox.width||1024),scaleY=630/(rootBox.height||630);
    const signs=['redRun','festivalBooth','plazaExit'].map(id=>document.getElementById(id)?.getBoundingClientRect?.())
      .filter(b=>b?.width&&b.height)
      .map(b=>[(b.left-rootBox.left)*scaleX,(b.top-rootBox.top)*scaleY,b.width*scaleX,b.height*scaleY]);
    let best=Infinity;
    for(const [left,top] of [[x+45,y-h/2],[x-w-45,y-h/2],[x-w/2,y-h-56],[x-w/2,y+56]]){
      if(left<6||left+w>1018)continue;
      const t=Math.max(78,Math.min(550-h,top));
      const overlap=signs.reduce((sum,[a,b,c,d])=>sum+
        Math.max(0,Math.min(left+w,a+c+6)-Math.max(left,a-6))*
        Math.max(0,Math.min(t+h,b+d+6)-Math.max(t,b-6)),0);
      const score=overlap+Math.abs(top-t)*100;
      if(score>=best)continue;
      menu.style.left=left+'px';menu.style.top=t+'px';best=score;
    }
  }
  function showPeerMenu(el,hit){
    closeMenu();closePeerMenu();
    const stage=$('#mapContainer'),target=el.dataset.account;
    if(!stage?.contains(el)||!safeAccount(target)||card||writing)return;
    const options=node('div','social-peer-menu'),rootBox=stage.getBoundingClientRect(),box=hit.getBoundingClientRect();
    const x=(box.left-rootBox.left+box.width/2)*1024/(rootBox.width||1024);
    const y=(box.top-rootBox.top+box.height/2)*630/(rootBox.height||630);
    // Near an edge put the whole group on one side of the avatar, including
    // the optional lesson, rather than placing the lesson over the hit area.
    const course=teachers.get(el),teacher=course?.skill==='猜拳'&&!dragonHat()?null:course;
    const holiday=(festive()||newYearHat())&&peerNames.has(el),sideways=y<132||y>464,goLeft=x>(teacher||holiday?852:900);
    if(sideways)options.classList.toggle('sideways',true);
    options.style.left=Math.max(4,Math.min(964,x+(sideways?(goLeft?-92:36):-28)))+'px';
    options.style.top=Math.max(50,Math.min(sideways?366:382,y-89))+'px';
    options.setAttribute('role','group');options.setAttribute('aria-label','玩家操作');
    const choose=medals=>{
      if(peerMenu?.el!==el||!stage.contains(el)||target!==el.dataset.account)return;
      closePeerMenu(true);openCard(target,medals);
    };
    const info=button('名片',()=>choose(false),'social-peer-card');
    const medals=button('勋章',()=>choose(true),'social-peer-medals');
    const buttons=[info,medals];
    if(teacher){
      const learn=button(teacher.skill,()=>askTeacher(el,hit,teacher),'social-peer-skill');
      learn.dataset.skill=teacher.skill;
      learn.setAttribute('aria-label',(teacher.skill==='猜拳'?'邀请':'向')+teacher.name+teacher.skill);
      learn.style.left=(goLeft?-67:67)+'px';
      buttons.push(learn);
    }
    const hat=teacher?.skill==='学球'&&footballHat();
    if(hat){
      const play=button('一起练球',()=>askTeacher(el,hit,teacher,hat),'social-peer-football');
      play.style.left=(goLeft?-78:62)+'px';
      play.setAttribute('aria-label','邀请'+teacher.name+'一起练球');
      options.classList.toggle('two-skills',true);
      buttons.push(play);
    }
    if(holiday){
      const hatId=newYearHat();
      const skill={skill:hatId?'闹新春':'圣诞快乐',hatId,name:peerNames.get(el)};
      const wave=button(skill.skill,()=>askTeacher(el,hit,skill),'social-peer-holiday');
      wave.style.left=(goLeft?-78:62)+'px';
      if(hatId)wave.className+=' social-peer-spring';
      wave.setAttribute('aria-label','邀请'+skill.name+(hatId?'一起闹新春':'一起过圣诞'));
      options.classList.toggle('two-skills',!!teacher);
      buttons.push(wave);
    }
    options.addEventListener('pointerdown',event=>event.stopPropagation());
    options.addEventListener('click',event=>event.stopPropagation());
    options.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.stopPropagation();closePeerMenu(true);}
      if(['ArrowUp','ArrowDown'].includes(event.key)){
        event.preventDefault();event.stopPropagation();
        const step=event.key==='ArrowDown'?1:-1;
        buttons[(buttons.indexOf(event.target)+step+buttons.length)%buttons.length].focus();
      }
    });
    if(root.BoxScenes?.current==='newYearPlaza')placePlazaMenu(options,buttons.length,x,y,rootBox);
    options.append(...buttons);stage.append(options);
    peerMenu={el,menu:options,hit};hit.setAttribute('aria-expanded','true');info.focus({preventScroll:true});
  }
  // Only the two buttons are filmed. The second page uses existing public
  // achievements; no inventory, made-up awards or additional writes.
  function medalPage(user,holder){
    const progress=user.progress,heading=node('h3','social-awards-heading','公民勋章');
    const look=progress?.honorWall;
    if(look&&['','56001','56002','56003','56004'].includes(look.paper)&&['','53001','53002','53003','53004','53005'].includes(look.trim)){
      holder.setAttribute('data-paper',look.paper);holder.setAttribute('data-trim',look.trim);
    }
    const score=node('div','social-award-score');
    score.append(node('i',''),node('strong','','荣誉 '+stat(publicInt(progress?.honor))),
      node('span','','公民 Lv'+stat(publicInt(progress?.level,1))));
    const stats=node('div','social-award-stats');
    for(const [label,key] of [['爱心','love'],['快乐','happiness'],['小红花','redFlowers']]){
      const item=node('span','social-award-'+key,label);
      item.append(node('b','',stat(publicInt(progress?.[key]))));stats.append(item);
    }
    const badges=node('div','social-award-jobs');
    const jobs=Array.isArray(user.professions)?user.professions:[];
    for(const job of jobs.slice(0,5)){
      if(!publicText(job?.name)||!publicInt(job.level,1))continue;
      const badge=node('div','social-award-job');
      badge.append(node('span','',job.name),node('b','','Lv'+job.level));badges.append(badge);
    }
    holder.append(heading,score,stats);
    const earned=node('div','social-medal-strip'),seen=new Set();
    for(const item of Array.isArray(progress?.medals)?progress.medals:[]){
      if(!/^(?:mask-(?:tower-[1-9]|guanhai|chengzhiyuan|zhangyan|zhangfei|zhangxiu|xushu|pulse|cicada|area-(?:[156789]|10))|weapon-(?:broom|610200(?:04|08|09|11|23|31|32))|challenge-friend-(?:[1-9]|1[0-6])|trial-(?:tower-[1-9]|area-(?:[1-9]|1[0-4])))$/.test(item?.id)&&!['50000','50001','50002','50003','50004','50005','50006','50008','50015','red-flag','ring-mystery','ring-battle','ring-all','ring-attacks','ring-defenses','career-football','career-chef','career-gamer','career-angel','career-racer','chef-diet','chef-wash','chef-cut','chef-grain','mini-catchbaozi','mini-digtreasure','mini-mailhelper','mini-zuma','mini-antguard','mini-supperzzle','cap-space'].includes(item?.id)||seen.has(item.id)||!publicText(item.name))continue;
      seen.add(item.id);
      const icon=node('span','social-medal'+(item.worn===true?' wearing':''));
      const label=item.name+(item.worn===true?' · 佩戴中':'');
      icon.setAttribute('data-medal',item.id);icon.title=label;icon.setAttribute('aria-label',label);
      icon.setAttribute('role','img');
      icon.append(node('span','',item.name.replace(/勋章$/,'')));earned.append(icon);
    }
    if(earned.children.length)holder.append(earned);
    holder.append(node('h4','','职业成长'),badges);
    if(!badges.children.length)badges.append(node('span','','暂无职业资料'));
  }
  // The card and a single delivered public-chat row use the same form.
  // Never copy a transcript into the request. The server resolves messageId.
  function reportPanel(panel,user,source){
    if(writing||!card?.contains(panel)||panel.querySelector('.social-card-confirm'))return;
    const token=cardVersion,who=account(),target=user.account;
    const box=node('section','social-card-confirm social-report');
    const active=()=>token===cardVersion&&who===account()&&card?.contains(box);
    let busy=false,done=false,attempt=null;
    box.setAttribute('role','dialog');box.setAttribute('aria-label','举报盒子');box.setAttribute('aria-modal','true');
    const heading=node('h3','','举报盒子');
    const identity=node('p','social-report-target',user.name+'（盒号 '+target+'）');
    const field=node('textarea','social-report-field');
    field.placeholder='请说说发生了什么，记得写上时间和地点。';
    field.setAttribute('aria-label','举报内容');field.setAttribute('aria-describedby','social-report-help');
    const count=node('output','social-report-count','0 / 200');
    const help=node('p','social-report-help',source?'仅附上这条发言供人工核对。请勿填写密码或联系方式。':'仅供工作人员核对，不会自动拉黑。请勿填写密码或联系方式。');
    help.id='social-report-help';
    const tip=node('p','social-report-tip');tip.setAttribute('role','status');tip.setAttribute('aria-live','polite');
    const cancel=button('取消',()=>{
      if(!active()||busy)return;
      if(source){closeCard();return;}
      box.remove();for(const child of panel.children)child.inert=false;
      panel.querySelector('.social-tab-report')?.focus();
    },'social-report-cancel');
    const submit=button('提交举报',async()=>{
      if(!active()||busy||done)return;
      const text=field.value.trim();
      if(!text.replace(/[\s\p{Cf}\p{M}]/gu,'')){tip.textContent='举报内容不能为空!';field.focus();return;}
      if([...text].length>200){tip.textContent='请用 200 字以内的文字说明。';field.focus();return;}
      if(attempt?.description!==text){
        const id=root.crypto?.randomUUID?.()||Date.now().toString(36)+'_'+Math.random().toString(36).slice(2);
        attempt={target,description:text,requestId:'report_'+id,...(source?{messageId:source.id}:{})};
      }
      busy=field.disabled=submit.disabled=cancel.disabled=true;tip.textContent='正在提交…';
      try{
        const data=await request('/api/players/report',{method:'POST',body:attempt});
        if(!active())return;
        if(typeof data?.replayed!=='boolean')throw Error('未收到确认，请重试。');
        done=true;tip.textContent='举报成功，等待工作人员处理！';
        field.value='';field.remove();count.remove();help.remove();submit.remove();
        box.querySelector('.social-report-quote')?.remove();
        cancel.textContent='知道了';
      }catch(error){
        if(active())tip.textContent=error?.message||'提交失败，请稍后重试。';
      }finally{
        busy=false;
        if(active()){
          cancel.disabled=false;field.disabled=submit.disabled=done;
          (done?cancel:field).focus();
        }
      }
    },'social-report-submit');
    field.addEventListener('input',()=>{
      const length=[...field.value.trim()].length;
      count.textContent=length+' / 200';count.classList.toggle('is-long',length>200);tip.textContent='';
    });
    box.addEventListener('keydown',event=>{
      event.stopPropagation();
      if(event.key==='Escape'&&!event.isComposing){event.preventDefault();cancel.click();}
      if(event.key==='Tab'){
        event.preventDefault();
        const order=done?[cancel]:[field,cancel,submit],i=order.indexOf(event.target);
        order[(i+(event.shiftKey?-1:1)+order.length)%order.length].focus();
      }
    });
    for(const child of panel.children)child.inert=true;
    box.append(heading,identity);
    if(source)box.append(node('blockquote','social-report-quote',source.text));
    box.append(field,count,help,tip,cancel,submit);panel.append(box);field.focus();
  }
  function openChatReport(row){
    if(card||writing||!safeAccount(row?.account)||row.account===account()||!row.id||typeof row.text!=='string')return;
    closeMenu();closePeerMenu();++cardVersion;mountCard();
    const panel=node('div','social-report-standalone');
    panel.addEventListener('click',e=>e.stopPropagation());
    card.append(panel);reportPanel(panel,{account:row.account,name:row.name||'盒子'},{id:row.id,text:row.text});
  }
  function attachTabs(panel,user,versionId,actions){
    const id=user.account;
    if(!safeAccount(id)||id===account())return;
    actions.classList.toggle('social-card-tabs',true);
    actions.setAttribute('role','group');actions.setAttribute('aria-label','名片操作');
    const live=()=>versionId===cardVersion&&card?.contains(panel)&&!writing;
    function tab(key,label,run,disabled){
      const control=button(label,event=>{if(live()&&!panel.querySelector('.social-card-confirm'))run(event.currentTarget);},'social-card-button social-tab-'+key);
      control.disabled=!!disabled||writing;control.dataset.label=label;
      control.setAttribute('aria-label',label);control.title=label;
      control.append(node('span','social-tab-icon'));
      return control;
    }
    function refreshTabs(){
      const type=relation(id),friend=type==='friend';
      const label={friend:'已是好友',incoming:'查看申请',outgoing:'等待同意',blocked:'已屏蔽'}[type]||'加好友';
      const add=tab('add',label,control=>{
        if(relation(id)==='incoming'){leaveBook();expanded.r=true;searchResults=null;open();return;}
        if(relation(id)==='none')requestFromCard(user,panel,versionId,control);
      },type!=='none'&&type!=='incoming');
      const chat=tab('chat','发起聊天',()=>{
        if(relation(id)==='friend'&&root.BoxPrivateChat?.open){leaveBook();root.BoxPrivateChat.open(id);}
      },!friend);
      const house=tab('house','拜访小家',()=>{if(relation(id)==='friend'){leaveBook();visit(id,'home');}},!friend);
      const mail=tab('mail','给好友写信',()=>{
        if(relation(id)!=='friend'||!root.BoxPost?.openCompose)return;
        leaveBook();close();root.BoxPrivateChat?.close?.();root.BoxPost.openCompose(id);
      },!friend||!root.BoxPost?.openCompose);
      const block=tab('block','加入黑名单',()=>{
        if(relation(id)==='blocked')return;
        const ask=node('section','social-card-confirm');
        ask.setAttribute('role','alertdialog');ask.setAttribute('aria-label','加入黑名单');ask.setAttribute('aria-modal','true');
        const cancel=button('取消',()=>{
          ask.remove();
          for(const child of panel.children)child.inert=false;
          panel.querySelector('.social-tab-block')?.focus();
        },'social-card-cancel');
        const yes=button('确定',async()=>{
          if(!live()||!panel.contains(ask)||relation(id)==='blocked')return;
          yes.disabled=cancel.disabled=true;
          const result=await write('/api/friends/block',{target:id});
          if(!live())return;
          if(result||relation(id)==='blocked'){closeCard();return;}
          ask.querySelector('p').textContent='未加入黑名单，请稍后重试。';cancel.disabled=false;
        },'social-card-block-confirm');
        ask.addEventListener('keydown',event=>{
          if(event.key==='Escape'){event.stopPropagation();cancel.click();}
          if(event.key==='Tab'){
            event.preventDefault();event.stopPropagation();
            (event.target===cancel&&!yes.disabled?yes:cancel).focus();
          }
        });
        for(const child of panel.children)child.inert=true;
        ask.append(node('p','','要将 '+user.name+' 加入黑名单吗？'),cancel,yes);panel.append(ask);cancel.focus();
      },type==='blocked');
      actions.replaceChildren(add,chat,house,mail,block);
      if(friend&&root.BoxYard?.canExchange){
        const share=tab('share','交换礼物盒',()=>{
          if(relation(id)!=='friend'||!root.BoxYard?.canExchange)return;
          leaveBook();root.BoxYard.openExchange(id,user.name);
        });
        actions.append(share);
      }
      actions.append(tab('report','举报',()=>reportPanel(panel,user)));
    }
    refreshTabs();
    return refreshTabs;
  }
  function renderCard(user,message='',showMedals=false){
    if(!card)return;const displayedVersion=cardVersion;locationCard=null;card.replaceChildren();
    const panel=node('section','social-card-book');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',String(user?.name||'盒子')+'的名片');
    panel.addEventListener('pointerdown',event=>event.stopPropagation());panel.addEventListener('click',event=>event.stopPropagation());
    panel.append(node('div','social-card-binding-art'),node('div','social-card-title-cover'),node('h2','social-card-title',(user?.name||'盒子')+' 的名片'),button('关闭',closeCard,'social-card-close'));
    const photo=node('div','social-card-photo'),name=node('div','social-card-name',user?.name||'正在读取…');
    portrait(user||{},photo);panel.append(photo,name);
    if(typeof user?.progress?.title==='string'&&user.progress.title){
      const tag=node('div','social-card-worn-title',user.progress.title);
      tag.title=user.progress.title;tag.setAttribute('aria-label','称号：'+tag.title);panel.append(tag);
    }
    else if(!message)panel.append(node('div','social-card-worn-title','无'));
    const data=node('div','social-card-personal'),team=cardTeam(user?.team);
    const age=user?.progress?.playAge;
    const visible=age?.rule==='local-play-hours-v1'&&publicInt(age.level)!==null&&
      publicInt(age.remainingHours)!==null&&age.remainingHours<=10&&
      (user.account===account()||relation(user.account)==='friend');
    const ageRule=user?.boxAge?.rule==='local-elapsed-hours-v1',hours=ageRule?publicInt(user?.boxAge?.hours):null;
    const ageLabel=visible?age.level+' (还差'+(age.remainingHours||'不足1')+'小时升级)':hours===null?'—':hours+' 小时';
    for(const [kind,key,value] of [['account','盒号',safeAccount(user?.account)?user.account:'—'],['hall','堂号',team.id],['team','团队',team.name],['age','盒龄',ageLabel]]){
      const line=node('div','social-card-fact social-card-'+kind);line.append(node('span','',key+'：'),node('b','',value));
      if(kind==='age'&&(visible||ageRule)){
        line.tabIndex=0;line.dataset.rule=visible?age.rule:'local-elapsed-hours-v1';line.setAttribute('aria-describedby','social-card-age-rule');
        const tip=node('span','social-card-rule-tip',visible?'按累计在线时长与成长剂加成计算，每满10小时升级；这是本地重建规则。':'盒龄按注册以来经过的完整小时计算；这是本地重建规则。');tip.id='social-card-age-rule';tip.setAttribute('role','tooltip');line.append(tip);
      }
      data.append(line);
    }
    const progress=user?.progress,level=node('div','social-card-citizen');level.append(node('strong','','公民：Lv'+stat(publicInt(progress?.level,1))));
    const track=node('span','social-card-xp'),xp=publicNumber(progress?.xp),next=publicNumber(progress?.nextLevelXp),fill=node('i','');
    const base=publicInt(progress?.levelStartXp)??0,maxed=!!progress&&progress.nextLevelXp===null&&xp!==null&&progress.levelStartXp!=null;
    const earned=xp===null?null:Math.max(0,xp-base),needed=next===null?null:Math.max(0,next-base);
    fill.style.width=maxed?'100%':earned!==null&&needed>0?Math.min(100,earned/needed*100)+'%':'0%';
    track.append(fill,node('span','',maxed?'满级':stat(earned)+' / '+stat(needed)));level.append(track);
    // Only show verified server-side house growth. A carried
    // followingSpirit is an individual companion, never the room's level.
    const life=node('div','social-card-life');
    for(const [kind,label,value] of [['home','小家',user?.home?.growthRules==='local-yard-v1'?publicInt(user.home.level,1):null],['farm','农场',publicInt(user?.farm?.level,1)],['garage','车库',user?.garage?.growthRules==='local-rebuilt-v1'?publicInt(user.garage.level,1):null],['spirit-room','精灵室',null]]){
      const item=node('div','social-card-life-item '+kind),description=label+' Lv'+stat(value),icon=node('i','');icon.setAttribute('aria-hidden','true');
      item.setAttribute('role','img');item.setAttribute('aria-label',description);item.append(icon,node('span','', 'Lv'+stat(value)));life.append(item);
    }
    const paper=node('div','social-card-paper-tail');paper.setAttribute('aria-hidden','true');panel.append(data,level,life,paper);
    const right=node('div','social-card-kunta'),kunta=user?.kunta?.account===user?.account?user.kunta:null;
    const canDuel=!!root.BoxKuntaCard.validate(kunta)&&typeof root.BoxGame?.openYinweiFrame==='function'&&(user.account===account()||relation(user.account)==='friend');
    const duelOptions=canDuel?{disabled:writing,onDuel:()=>{
      if(displayedVersion!==cardVersion||!card?.contains(panel)||writing||(user.account!==account()&&relation(user.account)!=='friend'))return;
      // Selecting a card only selects the server-validated opponent. The gold
      // fight button still owns the explicit invitation; public stats do not.
      const target=user.account!==account()?'&target='+encodeURIComponent(user.account):'';
      leaveBook();root.BoxGame.openYinweiFrame('canvas/yinwei/index.html?view=duels&combatMode=kunta'+target,'隐卫道场');
    }}:{};
    if(!message){
      const awards=node('section','social-card-awards');
      const switcher=button('',()=>turn(!showMedals),'social-card-toggle');
      function turn(next){
        showMedals=next;right.hidden=next;awards.hidden=!next;
        awards.replaceChildren();if(next)medalPage(user,awards);
        switcher.textContent=next?'名片':'勋章';
        switcher.setAttribute('aria-label',next?'返回玩家名片':'查看公民勋章');
        panel.querySelector('.social-card-title').textContent=(user.name||'盒子')+(next?' 的勋章':' 的名片');
      }
      turn(showMedals);panel.append(awards,switcher);
    }
    root.BoxKuntaCard.render(right,kunta,user?.kuntaAppearance,duelOptions);panel.append(right);
    const actions=node('div','social-card-actions');
    cardTabs=null;
    if(!message&&user?.account&&user.account!==account()){
      const refreshTabs=attachTabs(panel,user,displayedVersion,actions);
      cardTabs={id:user.account,known:relation(user.account),writing,refreshTabs};
    }
    if(user?.account===account()){
      const ownKunta=button('我的昆塔',()=>{
        if(displayedVersion!==cardVersion||!card?.contains(panel)||typeof root.BoxGame?.openYinweiFrame!=='function')return;
        leaveBook();root.BoxGame.openYinweiFrame('canvas/yinwei/kunta.html','我的昆塔');
      },'social-card-button');
      ownKunta.disabled=writing||typeof root.BoxGame?.openYinweiFrame!=='function';actions.append(ownKunta);
    }
    panel.append(actions,node('p','social-card-status',message||''));card.append(panel);panel.querySelector('.social-card-close')?.focus();
    if(!message)mountLocation(panel,name,user.account);
  }
  // An open visitor book is the parent of the card, not a sibling action
  // to discard on Escape. Its page and the selected visitor stay in place.
  function cardKeys(event){
    if(!card)return;
    if(event.key==='Escape'){
      event.preventDefault();event.stopPropagation();closeCard();return;
    }
    if(event.key!=='Tab')return;
    const controls=[...card.querySelectorAll('button,[tabindex="0"]')].filter(el=>!el.disabled&&!el.closest?.('[hidden],[inert]'));
    const index=controls.indexOf(document.activeElement);
    if(index<0||index===(event.shiftKey?0:controls.length-1)){
      event.preventDefault();event.stopPropagation();
      (event.shiftKey?controls.at(-1):controls[0])?.focus({preventScroll:true});
    }
  }
  function mountCard(){
    cardFocus=document.activeElement;
    const parent=$('.home-visitors-layer');
    if(parent?.contains(cardFocus)){cardBook=parent;parent.inert=true;}
    card=node('div','social-card-overlay');
    card.addEventListener('pointerdown',event=>event.stopPropagation());
    card.addEventListener('click',event=>{event.stopPropagation();if(event.target===card&&!card.querySelector('.social-report'))closeCard();});
    card.addEventListener('keydown',cardKeys);
    ($('#mapContainer')||document.body).append(card);
  }
  function leaveBook(){
    const nested=!!cardBook;closeCard();
    if(nested)root.BoxHomeVisitors?.close?.();
  }
  async function openCard(target,showMedals=false){
    closePeerMenu();
    if(!safeAccount(target))return false;dropFriendAck();const token=++cardVersion,who=account();closeMenu();
    if(!card)mountCard();
    const known=state.friends.find(row=>row.account===target)||searchResults?.find(row=>row.account===target);renderCard({account:target,name:known?.name||'盒子'},'正在读取名片…');
    try{
      const data=await request('/api/players/'+encodeURIComponent(target)+'/public');
      if(token!==cardVersion||who!==account()||!card)return false;
      if(data.user?.account!==target)throw Error('名片资料无效');
      renderCard(data.user,'',showMedals===true);return true;
    }catch(error){if(token===cardVersion&&card)renderCard({account:target,name:known?.name||'盒子'},error.message||'名片暂时无法读取');return false;}
  }
  function scheduleRefresh(){clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>{refreshTimer=0;if(!writing)refresh().catch(error=>report(error.message,true));},120);}
  async function refresh(){
    if(!initialized)return false;const token=++readVersion,who=account();
    // A list read may finish after a newer socket move or disconnect. Keep
    // only that newer presence, never a friend removed by the list response.
    const prior=new Map(state.friends.map(row=>[row.account,row.presence]));
    const data=await request('/api/friends');
    if(token!==readVersion||who!==account()||Number(data.revision)<state.revision)return false;
    const moves=new Map(state.friends.filter(row=>prior.get(row.account)!==row.presence).map(row=>[row.account,row.presence]));
    const chat=data.teamChat;
    state={
      friends:Array.isArray(data.friends)?data.friends.map(row=>moves.has(row.account)?{...row,presence:moves.get(row.account)}:row):[],
      incoming:Array.isArray(data.incoming)?data.incoming:[],
      outgoing:Array.isArray(data.outgoing)?data.outgoing:[],
      blocks:Array.isArray(data.blocks)?data.blocks:[],
      revision:Number(data.revision)||0,limit:Number(data.limit)||500,
      teamChat:Number.isSafeInteger(chat?.id)&&chat.id>0&&typeof chat.name==='string'&&chat.name?
        {id:chat.id,name:chat.name,unread:Number.isSafeInteger(chat.unread)&&chat.unread>0?chat.unread:0}:null
    };
    root.BoxPrivateChat?.reconcileFriends?.({friends:state.friends,blocks:state.blocks,revision:state.revision});
    // A mutation or a friend's name change can invalidate displayed search state.
    if(searchResults)searchResults=searchResults.map(user=>({...user,relation:relation(user.account)}));
    if(cardTabs){
      const type=relation(cardTabs.id);
      if(type==='blocked')closeCard();
      else{
        if(cardTabs.known==='friend'&&type!=='friend'){
          const field=card?.querySelector('.social-card-age');
          if(field?.dataset.rule==='local-play-hours-v1')field.replaceChildren(node('span','','盒龄：'),node('b','','—'));
        }
        if(cardTabs.known!==type||cardTabs.writing!==writing){
          cardTabs.known=type;cardTabs.writing=writing;cardTabs.refreshTabs?.();
        }
      }
    }
    updateLocation();render();reconcileNotices();return true;
  }
  function relation(target){
    if(target===account())return 'self';if(state.blocks.some(user=>user.account===target))return 'blocked';
    if(state.friends.some(user=>user.account===target))return 'friend';
    if(state.incoming.some(row=>row.sender.account===target))return 'incoming';
    if(state.outgoing.some(row=>row.recipient.account===target))return 'outgoing';return 'none';
  }
  async function write(path,body){
    if(writing)return false;writing=true;++readVersion;++searchVersion;closeMenu();render();
    try{const data=await request(path,{method:'POST',body});report(data.message||'操作完成');return data;}
    catch(error){report(error.message,true);return false;}
    finally{writing=false;await refresh().catch(error=>report(error.message,true));}
  }
  function updateUnread(row){
    const count=root.BoxPrivateChat?.unreadFor?.(row.dataset.account)||0;
    const dot=row.querySelector('.mm-chat-count'),name=row.querySelector('.social-person-name');
    dot.textContent=count>99?'99+':String(count);dot.hidden=!count;
    row.dataset.unread=String(count>0);
    name.setAttribute('aria-label',name.dataset.action+(count?'，'+count+' 条未读':''));
  }
  function refreshUnread(event){
    if(event.detail?.account!==account())return;
    $('#maimai .mm-list')?.querySelectorAll('.mm-friend').forEach(updateUnread);
  }
  function personRow(user,extra,chat=false){
    const row=node('div','mm-row social-person');
    const face=chat?button('',()=>{
      if(!writing&&relation(user.account)==='friend')openCard(user.account);
    },'mm-dot'+(user.presence?.online?'':' off')):node('span','mm-dot'+(user.presence?.online?'':' off'));
    if(chat){face.title='查看 '+user.name+' 的名片';face.setAttribute('aria-label',face.title);}
    else face.setAttribute('aria-hidden','true');
    const name=node('span','social-person-name'),strong=node('b','mm-nm',user.name),small=node('small','',user.account);
    const direct=chat&&!!root.BoxPrivateChat?.open;
    function activate(){
      if(writing||!document.body.contains(row))return;
      if(direct){
        if(relation(user.account)==='friend'){closeMenu();root.BoxPrivateChat.open(user.account);}
      }else openCard(user.account);
    }
    name.append(strong,small);name.setAttribute('role','button');name.tabIndex=0;
    name.title=user.name+'（'+user.account+'）';
    name.dataset.action=direct?'与 '+user.name+' 发起聊天':'查看 '+user.name+' 的名片';
    name.setAttribute('aria-label',name.dataset.action);
    name.addEventListener('click',event=>{event.stopPropagation();activate();});
    name.addEventListener('keydown',event=>{
      if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();activate();}
    });
    if(direct){
      row.className+=' mm-friend';row.dataset.account=user.account;
      const dot=node('span','mm-chat-count');dot.setAttribute('aria-hidden','true');face.append(dot);
      row.addEventListener('click',event=>{if(event.target===row)activate();});
    }
    row.append(face,name);if(extra)row.append(extra);
    if(direct)updateUnread(row);
    return row;
  }
  function group(list,key,title,rows,unread=0){
    const container=node('section','mm-grp');
    const head=button('',()=>{expanded[key]=!expanded[key];render(key);},'mm-grp-h');
    head.dataset.group=key;
    head.setAttribute('aria-expanded',String(expanded[key]));
    const triangle=node('i','mm-tri'+(expanded[key]?' down':''));
    triangle.setAttribute('aria-hidden','true');head.append(triangle,document.createTextNode(title));
    if(unread){head.dataset.unread='true';head.setAttribute('aria-label',title+'，'+unread+' 条未读');}
    container.append(head);
    // Hundreds of offline peers should cost no DOM nodes until expanded.
    if(expanded[key]){
      const children=rows();
      if(children.length)container.append(...children);else container.append(node('div','mm-empty','暂无'));
    }
    list.append(container);
  }
  async function openTeam(team){
    const who=account(),teams=root.BoxTeams;
    if(!teams?.open||!teams.openChat){report('堂花名册暂时无法打开',true);return;}
    close();
    try{
      const ok=team?await teams.openChat(team.id):await teams.open();
      if(!ok&&who===account())scheduleRefresh();
    }catch{
      if(who===account()&&!teams.visible){open();report('唛群暂时无法打开，请重试',true);}
    }
  }
  function teamRows(team){
    if(!team)return [button('去堂花名册',()=>openTeam(null),'mm-team-chat')];
    const entry=button('',()=>openTeam(team),'mm-team-chat');
    const count=team.unread;
    entry.append(node('span','mm-team-name',team.name));
    if(count)entry.append(node('span','mm-team-count',count>99?'99+':count));
    entry.title=team.name+' · 堂群聊';
    entry.setAttribute('aria-label',entry.title+(count?'，'+count+' 条未读':''));
    return [entry];
  }
  function render(focusGroup){
    const list=$('#maimai .mm-list');if(!list)return;
    const scroll=searchResults?0:list.scrollTop;
    const active=focusGroup||document.activeElement?.dataset?.group;
    list.replaceChildren();
    if(searchResults){
      const header=node('div','social-search-head');header.append(node('b','', '查找结果'),button('返回名单',()=>{searchResults=null;render();}));list.append(header);
      if(!searchResults.length)list.append(node('div','mm-empty','没有找到这个盒子。'));
      for(const user of searchResults){
        const kind=user.relation||relation(user.account),text={friend:'已是好友',outgoing:'等待同意',incoming:'查看申请',blocked:'移出黑名单',unavailable:'暂不可添加',self:'自己'}[kind]||'加好友';
        const add=button(text,()=>{
          if(kind==='incoming'){searchResults=null;expanded.r=true;render();}
          else if(kind==='blocked')write('/api/friends/unblock',{target:user.account});
          else if(kind==='none')write('/api/friends/request',{target:user.account});
        });if(['friend','outgoing','unavailable','self'].includes(kind))add.disabled=true;
        const row=personRow(user,add);list.append(row);
      }
    }else{
      const {friends,teamChat}=state,online=friends.filter(user=>user.presence?.online).length;
      group(list,'g','唛群 ['+(teamChat?1:0)+']',()=>teamRows(teamChat),teamChat?.unread);
      if(state.incoming.length)group(list,'r','好友申请 ['+state.incoming.length+']',()=>state.incoming.map(row=>{
        const buttons=node('span','social-request-buttons');
        buttons.append(button('同意',()=>write('/api/friends/respond',{requestId:row.id,decision:'accept'}),'mm-add social-yes'),
          button('拒绝',()=>write('/api/friends/respond',{requestId:row.id,decision:'reject'}),'mm-add social-no'));
        return personRow(row.sender,buttons);
      }));
      group(list,'f','默认好友 ['+online+'/'+friends.length+']',()=>[...friends].sort((a,b)=>
        Number(!!b.presence?.online)-Number(!!a.presence?.online)||names.compare(a.name,b.name)
      ).map(user=>{
        const action=button('拜访',event=>showMenu(user,event.currentTarget));action.setAttribute('aria-label','拜访 '+user.name);
        action.title='查看名片、拜访或管理好友';
        const row=personRow(user,action,true);row.addEventListener('contextmenu',event=>{event.preventDefault();showMenu(user,row);});return row;
      }));
      // Blocks never disclose a blocked player's online status.
      group(list,'b','黑名单 [0/'+state.blocks.length+']',()=>state.blocks.map(user=>
        personRow(user,button('移出',()=>write('/api/friends/unblock',{target:user.account})))));
      if(state.outgoing.length)group(list,'o','发出的申请 ['+state.outgoing.length+']',()=>state.outgoing.map(row=>
        personRow(row.recipient,button('撤回',()=>write('/api/friends/cancel',{requestId:row.id})))));
      if(active)Array.from(list.querySelectorAll('.mm-grp-h')).find(head=>head.dataset.group===active)?.focus({preventScroll:true});
      if(scroll)list.scrollTop=scroll;
    }
    const badge=$('#menu .mm-badge');if(badge){badge.textContent=String(state.incoming.length);badge.style.display=state.incoming.length?'block':'none';badge.setAttribute('aria-label',state.incoming.length+' 条好友申请');}
  }
  async function search(){
    const input=$('#maimai .mm-q'),q=input?.value.trim();if(!q){input?.focus();return;}if(writing)return;
    const token=++searchVersion,who=account();report('正在查找…');
    try{const data=await request('/api/friends/search?q='+encodeURIComponent(q));if(token!==searchVersion||who!==account())return;
      searchResults=Array.isArray(data.users)?data.users:[];report('');render();
    }catch(error){if(token===searchVersion)report(error.message,true);}
  }
  function showMenu(user,anchor){
    if(writing)return;closeMenu();menu=node('div','mm-menu social-menu');menu.setAttribute('role','dialog');menu.setAttribute('aria-label',user.name+' 的好友操作');
    menu.addEventListener('pointerdown',event=>event.stopPropagation());menu.addEventListener('click',event=>event.stopPropagation());
    menu.append(node('b','social-menu-name',user.name+'（'+user.account+'）'),button('查看名片',()=>openCard(user.account),'social-menu-action'),button('发起聊天',()=>{closeMenu();root.BoxPrivateChat?.open?.(user.account);},'social-menu-action'),button('参观小家',()=>visit(user.account,'home'),'social-menu-action'),button('参观农场',()=>visit(user.account,'farm'),'social-menu-action'),button('参观车库',()=>visit(user.account,'garage'),'social-menu-action'),button('拜访精灵小屋',()=>visit(user.account,'spiritRoom'),'social-menu-action'),button('删除好友',()=>confirmChange(user,'remove'),'social-menu-action'),button('加入黑名单',()=>confirmChange(user,'block'),'social-menu-action'),button('取消',closeMenu,'social-menu-action'));
    const stage=$('#mapContainer')||document.body,rect=stage.getBoundingClientRect(),point=anchor.getBoundingClientRect(),scale=rect.width?1024/rect.width:1;
    menu.style.left=Math.max(6,Math.min(816,(point.left-rect.left)*scale-80))+'px';menu.style.top=Math.max(64,Math.min(244,(point.bottom-rect.top)*scale))+'px';stage.append(menu);menu.querySelector('button')?.focus();
  }
  function confirmChange(user,action){
    if(!menu)return;menu.replaceChildren(node('p','social-confirm-text',action==='remove'?'要将 '+user.name+' 移出好友名单吗？':'要将 '+user.name+' 加入黑名单吗？'));
    menu.append(button('确定',()=>write('/api/friends/'+action,{target:user.account}),'social-menu-action'),button('取消',closeMenu,'social-menu-action'));
  }
  function setHost(value){
    host=value?{account:String(value.account),name:String(value.name)}:mine();
    const owner=host&&host.account!==account()?host.account:undefined;
    root.BoxHome?.setOwner?.(owner);root.BoxFarm?.setOwner?.(owner);root.BoxFarmGuide?.setOwner?.(owner);root.BoxFarmDelivery?.setOwner?.(owner);root.BoxDream?.setOwner?.(owner);root.BoxGarageGrowth?.setOwner?.(owner);
  }
  function paintHouse(){
    const scene=currentScene(),visiting=visitScenes.has(scene)&&host&&host.account!==account();
    if(!banner){banner=node('div','social-visit-banner');banner.id='socialVisitBanner';banner.hidden=true;($('#mapContainer')||document.body).append(banner);banner.addEventListener('pointerdown',event=>event.stopPropagation());banner.addEventListener('click',event=>event.stopPropagation());}
    banner.hidden=!visiting;banner.replaceChildren();
    banner.classList.toggle('social-in-nursery',scene==='spiritRoom');
    if(visiting&&scene==='spiritRoom'){
      banner.append(node('span','','正在拜访 '+host.name+' 的精灵小屋'),button('回我的精灵小屋',()=>goHome({scene:'spiritRoom'}),'social-return'));
    }else if(visiting)banner.append(node('span','', '正在拜访 '+host.name+' 的'+(scene==='garage'?'车库':scene==='farm'?'农场':'小家')),button('回我的小家',goHome,'social-return'));
    if(!visitScenes.has(scene))return;const owner=host||mine();if(!owner)return;
    for(const selector of ['#doorNoE','#doorNo','#farmData','#garageData']){const label=$(selector);if(label)label.textContent=owner.name;}
  }
  function sceneChanged(scene){
    if(!initialized)return;++version;closeMenu();closeCard();
    if(scene!=='tower1F')dismissTowerLevel();
    if(!visitScenes.has(scene))setHost(mine());
    else if(!host)setHost(mine());
    paintHouse();
  }
  function navigateScene(scene,options,wait=false){
    const scenes=root.BoxScenes;if(typeof scenes?.load!=='function')return false;
    if(typeof scenes.navigate==='function')return wait?scenes.navigate(scene,options):scenes.load(scene,options);
    if(options.beforeCommit?.()===false)return false;
    const entered=scenes.load(scene)!==false;if(entered)options.onReady?.();return entered;
  }
  async function visit(target,scene='home',{isCurrent,station:fixedServer,onError}={}){
    // A cancelled dream/visitor picker must not move the player on late
    // friendship or station replies. Scene loading owns later cancellation.
    const cancelled=()=>typeof isCurrent==='function'&&!isCurrent();
    if(cancelled()||!safeAccount(target)||!['home','farm','garage','spiritRoom'].includes(scene))return false;
    const token=++version,who=account();++readVersion;closeMenu();report('正在前往…');
    try{
      const data=await request('/api/friends/visit?owner='+encodeURIComponent(target)+'&scene='+scene);
      if(token!==version||who!==account()||cancelled())return false;
      const owner=data.owner;if(!owner||owner.account!==target)throw Error('房主资料无效');
      const presence=data.presence,server=Number.isSafeInteger(fixedServer)&&fixedServer>0&&fixedServer<=120?fixedServer:presence?.online?Number(presence.server):Number(root.BoxAPI.getProfile()?.server||profile?.server)||1;
      if(Number.isInteger(server)&&server!==Number(root.BoxAPI.getProfile()?.server||profile?.server)){
        const result=await root.BoxAPI.request('/api/station',{method:'POST',body:{server},adoptProfile:false});
        if(who!==account())return false;
        if(result.profile?.account===who)root.BoxAPI.adopt(result.profile);
        if(token!==version||cancelled()){root.BoxOnline?.rejoin?.();return false;}
      }
      const station=currentServer();close();
      return await navigateScene(scene,{beforeCommit(){if(token!==version||who!==account()||station!==currentServer())return false;setHost(owner);return true;},onReady(){report('');paintHouse();}},true);
    }catch(error){
      if(token===version&&who===account()&&!cancelled()){
        report(error.message,true);
        if(onError)onError(error.message);
        else if(scene==='spiritRoom'&&!$('#maimai')?.offsetWidth)root.swal?.({title:'精灵小屋',text:error.message,confirmButtonText:'知道了'});
      }
      return false;
    }
  }
  function goHome(options={}){
    const token=++version,who=account(),station=currentServer(),scene=String(options.scene||'home');++readVersion;closeMenu();close();
    return navigateScene(scene,{beforeCommit(){if(token!==version||who!==account()||station!==currentServer())return false;setHost(mine());return true;},onReady(){paintHouse();options.onReady?.();}});
  }
  function ownerForScene(scene){if(!privateScenes.has(scene))return '';return visitScenes.has(scene)?String(host?.account||account()):account();}
  // Only synchronize an already accepted server-owned visit. This does not grant
  // access or change servers; the authenticated invitation transaction did that.
  function adoptInvitationHost(owner,expected={}){
    const current=root.BoxAPI?.getProfile?.();
    if(!current||current.account!==expected.account||current.server!==expected.server||current.scene!=='home'||!safeAccount(owner?.account)||typeof owner.name!=='string'||!owner.name.trim()||owner.name.length>40)return false;
    if(String(current.visitOwner||current.account)!==String(owner.account))return false;
    ++version;closeMenu();closeCard();setHost(owner);return true;
  }
  function acceptPresence(self){
    if(!privateScenes.has(self.scene)||String(self.owner||account())===ownerForScene(self.scene))paintHouse();
  }
  function onRealtime(packet){
    if(packet.type==='social-changed'){if(packet.accepted)queueAcceptance(packet.accepted);scheduleRefresh();return;}
    if(packet.type==='social-presence'){
      const user=state.friends.find(value=>value.account===packet.user?.account);
      if(!user)return;
      const wasOnline=!!user.presence?.online;
      user.presence={online:!!packet.user.online,server:packet.user.server,scene:packet.user.scene,owner:packet.user.owner};
      if(locationCard?.target===user.account)updateLocation();
      if(!wasOnline&&user.presence.online)notifyOnline(user);
      if(wasOnline!==user.presence.online)render();
      return;
    }
    if(packet.type==='visit-revoked'||packet.type==='error'&&packet.code==='visit'){
      goHome();open();report(packet.message||'当前不能拜访这个小家',true);
    }
  }
  function open(){root.BoxPrivateChat?.close?.();const panel=$('#maimai');if(panel)panel.style.display='block';refresh().catch(error=>report(error.message,true));}
  function openFriendsList(){
    searchResults=null;expanded.f=true;open();render();
  }
  function findFriends(){
    searchResults=null;open();render();$('#maimai .mm-q')?.focus();
  }
  function close(){const panel=$('#maimai');if(panel)panel.style.display='none';closeMenu();}
  function toggle(){const panel=$('#maimai');if(!panel)return;if(panel.style.display==='none'||getComputedStyle(panel).display==='none')open();else close();}
  function resetList(){
    ++version;++readVersion;++searchVersion;clearTimeout(refreshTimer);refreshTimer=0;
    closeMenu();closeCard();closeNotice();noticeTimes.clear();lastTowerAward=null;
    pendingAcceptances.clear();shownAcceptances.clear();onlineNotices=acceptanceNotices=true;
    searchResults=null;state=emptyList();expanded=initialGroups();
    const input=$('#maimai .mm-q');if(input)input.value='';
    report('');render();
  }
  async function init(options={}){
    if(initialized)return api;profile=options.profile||root.BoxAPI?.getProfile?.();if(!profile?.account)return api;
    initialized=true;host=mine();
    const wrap=$('#maimai .mm-wrap');if(wrap){statusNode=node('div','social-status');statusNode.hidden=true;statusNode.setAttribute('role','status');statusNode.setAttribute('aria-live','polite');wrap.insertBefore(statusNode,$('#maimai .mm-list'));}
    const find=$('#maimai .mm-findbtn'),input=$('#maimai .mm-q'),flower=$('#maimai .mm-ico-flower'),parrot=$('#maimai .mm-ico-parrot');
    if(find){find.onclick=search;find.setAttribute('role','button');find.tabIndex=0;find.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();search();}};}
    if(input){input.maxLength=24;input.setAttribute('aria-label','好友名字或盒号');input.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();search();}};}
    if(flower){flower.onclick=()=>refresh().catch(error=>report(error.message,true));flower.setAttribute('role','button');flower.tabIndex=0;flower.setAttribute('aria-label','刷新好友名单');flower.onkeydown=event=>{if(event.key==='Enter')flower.click();};}
    if(parrot){parrot.onclick=()=>input?.focus();parrot.setAttribute('role','button');parrot.tabIndex=0;parrot.setAttribute('aria-label','查找好友');parrot.onkeydown=event=>{if(event.key==='Enter')parrot.click();};}
    const closer=$('#maimai .close');
    if(closer){
      closer.onclick=close;closer.tabIndex=0;closer.setAttribute('role','button');closer.setAttribute('aria-label','关闭好友名单');
      closer.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();close();}};
    }
    root.addEventListener('box:privatechatunread',refreshUnread);
    root.addEventListener('box:team-chat-update',event=>{
      if(String(event.detail?.account)===account()&&$('#maimai')?.style.display==='block')scheduleRefresh();
    });
    root.addEventListener('box:scenechanged',event=>sceneChanged(event.detail?.id||currentScene()));
    root.addEventListener('box:profile',event=>{const value=event.detail?.profile||event.detail;if(value?.account===account()){
      const changed=profile?.account!==value.account,scopeChanged=profile?.server!==value.server||profile?.scene!==value.scene;profile=value;
      if(!changed&&scopeChanged){closeCard();dismissTowerLevel();}
      if(changed){resetList();setHost(mine());scheduleRefresh();}
      else if(host?.account===account())host=mine();paintHouse();
    }});
    document.addEventListener('pointerdown',event=>{
      if(peerMenu&&!peerMenu.menu.contains(event.target)&&!peerMenu.hit.contains(event.target))closePeerMenu();
      if(menu&&!menu.contains(event.target)&&!event.target.closest('#maimai'))closeMenu();});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'){closePeerMenu(true);closeMenu();closeCard();closeNotice();}});
    document.addEventListener('click',event=>{const peer=event.target?.closest?.('.remote-avatar'),name=event.target?.closest?.('.name');if(peer&&name&&safeAccount(peer.dataset.account)){event.preventDefault();event.stopImmediatePropagation();openCard(peer.dataset.account);}},true);
    root.addEventListener('pagehide',()=>{++version;++readVersion;clearTimeout(refreshTimer);closeMenu();closeCard();closeNotice();noticeTimes.clear();pendingAcceptances.clear();});
    root.addEventListener('box:logout',()=>{close();resetList();});
    render();
    const restoredOwner=profile.visitOwner,restoredAccount=account(),restoreVersion=version;
    if(visitScenes.has(profile.scene)&&safeAccount(restoredOwner)&&restoredOwner!==account()){
      try{const data=await request('/api/friends/visit?owner='+encodeURIComponent(restoredOwner)+'&scene='+profile.scene);if(restoredAccount===account()&&restoreVersion===version&&data.owner?.account===restoredOwner)setHost(data.owner);}catch{if(restoredAccount===account()&&restoreVersion===version)setHost(mine());}
    }else setHost(mine());
    refresh().catch(error=>report(error.message,true));return api;
  }
  const api={init,open,openFriendsList,close,toggle,refresh,search,notifyTowerLevel,dismissTowerLevel,findFriends,visit,goHome,portrait,preparePeer,forgetPeer,openCard,openChatReport,closeCard,ownerForScene,adoptInvitationHost,sceneChanged,acceptPresence,onRealtime,isBlocked:target=>relation(target)==='blocked',get owner(){return host?{...host}:mine();},get friends(){return state.friends.map(user=>({...user}));},get initialized(){return initialized;}};
  root.BoxSocial=api;
})(globalThis);
