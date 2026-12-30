/* Same-origin authenticated multiplayer. Bootstrap calls start({profile}) only
 * after /api/session succeeds; merely loading this script creates no connection.
 */
(function(root){
  'use strict';
  const peers=new Map();
  // Keep the entry preload thin. Start the magic tray only after the first
  // authenticated room snapshot; no unrelated asset can delay scene boot.
  let magicFlight=null,magicSnapshot=null;
  function loadMagic(){
    if(root.BoxMagic)return Promise.resolve(root.BoxMagic);
    if(!magicFlight){
      magicFlight=new Promise(resolve=>{
        const link=document.createElement('link');link.rel='stylesheet';link.href='local-magic.css?v=video-611';
        const script=document.createElement('script');script.src='local-magic.js?v=video-776';
        script.onload=()=>{
          script.remove();
          if(ready()&&magicSnapshot)root.BoxMagic?.presence(magicSnapshot);
          resolve(root.BoxMagic||null);
        };
        script.onerror=()=>{link.remove();script.remove();magicFlight=null;resolve(null);};
        document.head.append(link,script);
      });
    }
    return magicFlight;
  }
  function magicEffect(packet){
    if(root.BoxMagic){root.BoxMagic.receive(packet);return;}
    const version=roomGeneration,token=generation,at=Date.now();
    loadMagic().then(module=>{
      const remaining=packet.duration-(Date.now()-at);
      if(ready()&&version===roomGeneration&&token===generation&&remaining>0)module?.receive({...packet,remaining});
    });
  }
  let socket=null,profile=null,started=false,joined=false,generation=0,retryTimer=0,pollTimer=0,retries=0,lastSent='',directions=null,directionsPromise=null,bar=null,listeners=[];
  let desired={server:1,scene:'coffee2',owner:''},positionHandoff=false;
  const countsPage=root.crypto?.randomUUID?.()||('counts_'+Date.now()+'_'+Math.random().toString(36).slice(2));
  let countsSequence=0,countsState={pageToken:countsPage,sequence:0,connected:false,server:null,total:null,online:null,room:null};
  const teamScene=id=>id==='tang'||id==='hmos';
  const privateScenes=new Set(['home','homeEarly','farm','garage','spiritRoom','spriteTrial','trialFire','trialWater','trialWood','trialThunder','trialCave','strawberry1','bear1','garden1','mushroom1','story1act1']);
  const $=s=>document.querySelector(s);
  const clockTimers=new Set();
  const movementWaiters=new Map();let movementSequence=0;
  let pendingSit=null,selfPose=null,actionSequence=0,roomGeneration=0;
  let sceneSync=null;
  const moderationChannels=new Set(['chat','privateChat','postal','nickname','homeGift','teamName','teamAnnouncement','oathName','dreamText','fleaSign','theaterSpeech']);
  const moderationEvents=new Set(),retractedChats=new Set(),retractedControls=new Set();
  let moderationState=null,moderationTimer=0,selfChatId=null,moderationBlocked=false;
  const hasPose=data=>Object.prototype.hasOwnProperty.call(data||{},'pose');
  function serverPose(data,serverTime,previous){
    const value=data?.pose;
    if(!value||value.kind!=='sit'||!Number.isInteger(value.direction)||value.direction<0||value.direction>7||data.moving||data.direction!==undefined&&data.direction!==value.direction||!Number.isSafeInteger(value.startedAt)||value.startedAt<=0||!Number.isSafeInteger(serverTime)||serverTime<value.startedAt||serverTime>8640000000000000)return null;
    if(previous&&previous.direction===value.direction&&previous.startedAt===value.startedAt)return previous;
    // Convert elapsed server time once. Subsequent snapshots of the same pose
    // keep their local origin, even if client clocks differ or packets lag.
    return {kind:'sit',direction:value.direction,startedAt:value.startedAt,localStartedAt:Date.now()-(serverTime-value.startedAt)};
  }
  function applySit(el,skin,value){if(value)root.BoxAvatarActions?.sit(el,skin||'lightblue',value.direction,{startedAt:value.localStartedAt});}
  function forgetSelfPose(stop=false){pendingSit=null;selfPose=null;if(stop){const mine=$('#move');if(mine&&root.BoxAvatarActions?.getPose?.(mine)?.kind==='sit')root.BoxAvatarActions?.stop(mine);}}
  function localPosition(){const mine=$('#move');if(!mine)return null;const style=getComputedStyle(mine);return {x:Math.round(parseFloat(style.left)*100)/100,y:Math.round(parseFloat(style.top)*100)/100,direction:Number(mine.dataset.dir)||0,moving:mine.classList.contains('moving')};}
  function cancelMovementWaiters(){for(const wait of movementWaiters.values()){clearLater(wait.timer);wait.resolve(false);}movementWaiters.clear();}
  function later(fn,ms){const id=setTimeout(()=>{clockTimers.delete(id);fn();},ms);clockTimers.add(id);return id;}
  function clearLater(id){clearTimeout(id);clockTimers.delete(id);}
  function listen(target,name,fn){target.addEventListener(name,fn);listeners.push(()=>target.removeEventListener(name,fn));}
  function status(text){
    if(!bar){bar=document.createElement('div');bar.id='onlineStatus';bar.setAttribute('role','status');bar.setAttribute('aria-live','polite');(document.body||document.documentElement).appendChild(bar);}
    bar.textContent=text||'';bar.hidden=!text;
  }
  function ready(){return !!(started&&!transfer&&joined&&socket&&socket.readyState===WebSocket.OPEN);}
  function ownAccount(){return String(root.BoxAPI?.getProfile?.()?.account||root.BoxGame?.profile?.account||profile?.account||'');}
  function profileOwner(p){return teamScene(p?.scene)||privateScenes.has(p?.scene)?String(p.visitOwner||p.account||''):String(p?.visitOwner||'');}
  function profileScopeKey(p){return JSON.stringify([String(p?.account||''),p?.server,String(p?.scene||''),profileOwner(p),teamScene(p?.scene)?p.visitTeamId??null:null]);}
  function completeSceneProfile(p){return !!p&&typeof p.account==='string'&&!!p.account&&Number.isSafeInteger(p.server)&&p.server>=1&&p.server<=120&&typeof p.scene==='string'&&!!p.scene&&Number.isSafeInteger(p.revision)&&p.revision>=0&&typeof p.name==='string'&&p.inventory&&typeof p.inventory==='object'&&!Array.isArray(p.inventory)&&p.outfit&&typeof p.outfit==='object'&&!Array.isArray(p.outfit)&&Number.isSafeInteger(p.coins)&&p.coins>=0&&Number.isSafeInteger(p.bankCoins)&&p.bankCoins>=0&&(p.visitOwner===undefined||typeof p.visitOwner==='string')&&(teamScene(p.scene)?Number.isSafeInteger(p.visitTeamId)&&p.visitTeamId>0:p.visitTeamId===undefined||p.visitTeamId===null||p.visitTeamId==='');}
  function desiredOwner(scene){return teamScene(scene)?String(root.BoxTeams?.ownerForScene?.(scene)||''):String(root.BoxSocial?.ownerForScene?.(scene)??(privateScenes.has(scene)?ownAccount():''));}
  function sceneSyncScope(){return {api:root.BoxAPI,socket,generation,roomGeneration,account:ownAccount(),server:desired.server,scene:desired.scene,owner:desired.owner,teamId:teamScene(desired.scene)?desired.teamId??null:null};}
  function syncProfileFits(p,scope){return completeSceneProfile(p)&&p.account===scope.account&&p.server===scope.server&&p.scene===scope.scene&&profileOwner(p)===scope.owner&&(!teamScene(scope.scene)||p.visitTeamId===scope.teamId);}
  function sceneSyncError(){return Error('场景资料尚未确认，请稍后重试。');}
  // Scene artwork commits first. Only after an authenticated presence can
  // we read back the location. Reuse the ATM read, including its revision
  // floor and cancellation, rather than overwriting scene/owner locally.
  function syncAfterJoin(){
    const s=sceneSyncScope();
    if(!s.api?.getProfile||typeof s.api.request!=='function'||typeof s.api.adopt!=='function'||
        syncProfileFits(s.api.getProfile(),s))return;
    // A failed refresh leaves the last confirmed profile intact. Consumers
    // requiring a current scope (ATM, backpack) can explicitly retry.
    ensureSceneProfile().catch(()=>{});
  }
  function sceneSyncCurrent(slot){
    const s=slot.scope,p=s.api?.getProfile?.();
    if(sceneSync!==slot||!started||s.api!==root.BoxAPI||s.socket!==socket||s.generation!==generation||s.roomGeneration!==roomGeneration||String(profile?.account)!==s.account||ownAccount()!==s.account||p?.server!==s.server||String(sceneNow())!==s.scene||desired.server!==s.server||desired.scene!==s.scene||desired.owner!==s.owner||(teamScene(desired.scene)?desired.teamId??null:null)!==s.teamId||desiredOwner(s.scene)!==s.owner||(teamScene(s.scene)?(root.BoxTeams?.room?.teamId??null)!==s.teamId:false))return false;
    const key=profileScopeKey(p);
    if(key===slot.expectedKey){slot.aligned=true;return true;}
    return !slot.aligned&&key===slot.initialKey;
  }
  function dropSceneConsumer(slot,consumer,error,value){
    if(!slot.consumers.delete(consumer))return;clearLater(consumer.timer);consumer.signal?.removeEventListener('abort',consumer.abort);
    if(error)consumer.reject(error);else consumer.resolve(value);
    if(!slot.consumers.size){if(sceneSync===slot)sceneSync=null;slot.controller.abort();}
  }
  function cancelSceneSync(){const slot=sceneSync;if(!slot)return;sceneSync=null;slot.controller.abort();for(const c of [...slot.consumers])dropSceneConsumer(slot,c,sceneSyncError());}
  function liveSceneConsumers(slot){
    for(const c of [...slot.consumers]){let current=false;try{current=!c.signal?.aborted&&c.isCurrent();}catch{}if(!current)dropSceneConsumer(slot,c,sceneSyncError());}
    return slot.consumers.size>0;
  }
  function finishSceneSync(slot,value,adopt=false){
    if(!sceneSyncCurrent(slot)||!liveSceneConsumers(slot))return;
    if(adopt){value=slot.scope.api.adopt(value)||slot.scope.api.getProfile?.();if(!sceneSyncCurrent(slot)||!liveSceneConsumers(slot))return;}
    const accepted=slot.scope.api.getProfile?.()||value;
    if(!syncProfileFits(accepted,slot.scope))throw sceneSyncError();
    for(const c of [...slot.consumers])dropSceneConsumer(slot,c,null,accepted);
  }
  function wakeSceneSync(){
    const slot=sceneSync;if(!slot)return;
    if(!sceneSyncCurrent(slot)){cancelSceneSync();return;}if(!liveSceneConsumers(slot)||!ready()||slot.flight)return;
    const current=slot.scope.api.getProfile?.();
    if(syncProfileFits(current,slot.scope)){finishSceneSync(slot,current);return;}
    const task={};slot.flight=task;
    (async()=>{
      try{
        const data=await slot.scope.api.request('/api/session',{adoptProfile:false,signal:slot.controller.signal});
        if(!sceneSyncCurrent(slot)){if(sceneSync===slot)cancelSceneSync();return;}if(!liveSceneConsumers(slot)||!ready())return;
        const saved=data?.profile;if(!syncProfileFits(saved,slot.scope))throw sceneSyncError();
        const latest=slot.scope.api.getProfile?.(),game=root.BoxGame?.profile;
        const floor=Math.max(slot.revision,Number.isSafeInteger(latest?.revision)?latest.revision:0,game?.account===slot.scope.account&&Number.isSafeInteger(game.revision)?game.revision:0);
        if(saved.revision<floor){if(syncProfileFits(latest,slot.scope)&&latest.revision>=floor)finishSceneSync(slot,latest);else throw sceneSyncError();}
        else finishSceneSync(slot,saved,true);
      }catch(error){if(sceneSync===slot)for(const c of [...slot.consumers])dropSceneConsumer(slot,c,error);}
      finally{if(slot.flight===task)slot.flight=null;}
    })();
  }
  function ensureSceneProfile(options={}){
    const s=sceneSyncScope(),p=s.api?.getProfile?.();
    if(!started||!s.api||typeof s.api.request!=='function'||typeof s.api.adopt!=='function'||!s.account||s.server!==p?.server||String(sceneNow())!==s.scene||desiredOwner(s.scene)!==s.owner)return Promise.reject(sceneSyncError());
    if(sceneSync&&!sceneSyncCurrent(sceneSync))cancelSceneSync();
    if(!sceneSync){const expected={account:s.account,server:s.server,scene:s.scene,visitOwner:s.owner,...(teamScene(s.scene)?{visitTeamId:s.teamId}:{})};sceneSync={scope:s,initialKey:profileScopeKey(p),expectedKey:profileScopeKey(expected),aligned:false,revision:Number.isSafeInteger(p.revision)?p.revision:0,consumers:new Set(),controller:new AbortController(),flight:null};}
    const slot=sceneSync;
    return new Promise((resolve,reject)=>{
      const consumer={resolve,reject,signal:options.signal,isCurrent:typeof options.isCurrent==='function'?options.isCurrent:()=>true,timer:0,abort:null};
      consumer.abort=()=>dropSceneConsumer(slot,consumer,sceneSyncError());slot.consumers.add(consumer);
      if(consumer.signal?.aborted){consumer.abort();return;}consumer.signal?.addEventListener('abort',consumer.abort,{once:true});
      consumer.timer=later(consumer.abort,Number.isFinite(options.timeoutMs)?Math.max(1,Math.min(5000,options.timeoutMs)):5000);wakeSceneSync();
    });
  }
  function currentAccount(account){return started&&String(account)===String(profile?.account)&&String(account)===ownAccount();}
  function moderationTime(value){return Number.isSafeInteger(value)&&value>=0&&value<=8640000000000000;}
  function validModerationState(value){return value&&Number.isSafeInteger(value.violations)&&value.violations>=0&&moderationTime(value.mutedUntil)&&moderationTime(value.ipBanUntil)&&moderationTime(value.serverTime)&&value.serverTime>0;}
  function moderationNotice(){return moderationState&&currentAccount(moderationState.account)&&Date.now()<moderationState.localUntil?moderationState.message:moderationBlocked?'网络连接已被封禁，请重新登录查看服务器状态。':'';}
  function applyModerationStatus(value,account=profile?.account){
    if(!currentAccount(account)||!validModerationState(value)||value.account!==undefined&&String(value.account)!==String(account))return false;
    if(moderationState&&(value.serverTime<moderationState.serverTime||value.violations<moderationState.violations&&!(value.action==='ip-banned'&&value.violations===0)))return false;
    const until=Math.max(value.mutedUntil,value.ipBanUntil),remaining=Math.max(0,until-value.serverTime),ipBanned=value.ipBanUntil>value.serverTime;
    const message=typeof value.message==='string'&&value.message.trim()?value.message.slice(0,500):remaining?(ipBanned?'当前网络已被封禁。':'因违规，你已被禁言。')+'剩余约'+Math.ceil(remaining/60000)+'分钟。':'';
    clearLater(moderationTimer);moderationTimer=0;
    const violations=value.action==='ip-banned'&&value.violations===0?Math.max(value.violations,moderationState?.violations||0):value.violations;
    moderationState={account:String(account),violations,mutedUntil:value.mutedUntil,ipBanUntil:value.ipBanUntil,serverTime:value.serverTime,message,localUntil:Date.now()+remaining};
    status(moderationNotice());
    if(remaining){const saved=moderationState;moderationTimer=later(()=>{moderationTimer=0;if(moderationState===saved&&currentAccount(saved.account))status(moderationNotice());},Math.min(remaining,2147483647));}
    return true;
  }
  function moderation(packet){
    const eventId=packet.eventId??packet.id;
    if(!currentAccount(packet.account)||typeof eventId!=='string'||!eventId.trim()||eventId.length>160||!moderationChannels.has(packet.channel)||!['muted','ip-banned'].includes(packet.action)||!validModerationState(packet)||packet.action==='muted'&&packet.violations<1||packet.nicknameChanged!==undefined&&typeof packet.nicknameChanged!=='boolean'||packet.action==='muted'&&packet.mutedUntil<=packet.serverTime||packet.action==='ip-banned'&&packet.ipBanUntil<=packet.serverTime||moderationEvents.has(eventId))return false;
    if(!applyModerationStatus(packet,packet.account))return false;
    moderationEvents.add(eventId);if(moderationEvents.size>100)moderationEvents.delete(moderationEvents.values().next().value);
    root.dispatchEvent(new CustomEvent('box:moderation',{detail:{...packet,eventId}}));return true;
  }
  function retractChat(packet){
    if(!currentAccount(profile?.account)||!joined||!matchingRoom(packet)||typeof packet.account!=='string'||!packet.account||typeof packet.id!=='string'||!packet.id||packet.id.length>160||!Number.isInteger(packet.server)||packet.server<1||typeof packet.scene!=='string'||typeof packet.owner!=='string')return false;
    const key=JSON.stringify([packet.id,packet.account,packet.server,packet.scene,packet.owner]);if(retractedChats.has(key))return false;
    retractedChats.add(key);if(retractedChats.size>300)retractedChats.delete(retractedChats.values().next().value);
    if(packet.account===String(profile?.account)){if(selfChatId===packet.id){const msg=$('#move')?.querySelector('.msg');if(msg)msg.style.display='none';selfChatId=null;}}
    else{const peer=peers.get(packet.account);if(peer?.chatId===packet.id){clearLater(peer.chatTimer);peer.chatTimer=0;peer.chatId=null;const msg=peer.el.querySelector('.msg');if(msg)msg.style.display='none';}}
    root.dispatchEvent(new CustomEvent('box:chat-retracted',{detail:{...packet}}));return true;
  }
  function publishCounts(packet){
    countsState={pageToken:countsPage,sequence:++countsSequence,connected:!!packet,server:desired.server,total:packet?.total??null,online:packet?.online??null,room:packet?.room??null};
    const value=$('#online_box b');if(value)value.textContent=packet?String(packet.online):'—';
    root.dispatchEvent(new CustomEvent('box:online-count',{detail:{type:'counts',...countsState}}));
    if(root.parent!==root)root.parent.postMessage({type:'box-world:online-count',...countsState,count:countsState.total},location.origin);
  }
  function validCounts(packet){
    return ready()&&packet.server===desired.server&&packet.server===Number(root.BoxGame?.profile?.server||profile?.server)&&
      Number.isSafeInteger(packet.total)&&packet.total>=0&&Number.isSafeInteger(packet.online)&&packet.online>=0&&packet.online<=packet.total&&
      Number.isSafeInteger(packet.room)&&packet.room>=0&&packet.room<=packet.online;
  }
  function privateSpiritLine(value){
    if(typeof value!=='string')return false;
    const line=value.normalize('NFKC').replace(/[\s\p{Cc}\p{Cf}\uFE00-\uFE0F]/gu,'');
    return /精[灵靈][:∶꞉;]/u.test(line)||/^(?:精[灵靈])?(?:晚风|萤火|星砂|月光|雨滴|清泉)(?:带路|闪闪|敲门|出发|开花|转圈)$/u.test(line);
  }
  function send(packet){if(!ready()||packet.type==='chat'&&privateSpiritLine(packet.text))return false;socket.send(JSON.stringify(packet));return true;}
  function depth(el,y){const k=Math.max(0,Math.min(1,(y-90)/485));el.style.setProperty('--ds',(.86+.28*k).toFixed(3));el.style.zIndex=String(Math.round(100+79*k));}
  function stopPeer(p){clearLater(p.stepTimer);p.el.classList.remove('moving','walkani');}
  function removePeer(account){const p=peers.get(String(account));if(!p)return;root.BoxMagic?.clearAvatar(p.el);clearLater(p.stepTimer);clearLater(p.chatTimer);clearLater(p.actionTimer);clearLater(p.emojiTimer);root.BoxAvatarActions?.stop(p.el);root.BoxSocial?.forgetPeer?.(p.el,true);p.el.remove();p.spirit?.remove();peers.delete(String(account));}
  function redName(avatar,enabled){
    const name=avatar?.querySelector?.('.name');
    if(!name?.dataset)return;
    if(enabled===true)name.dataset.envoyName='1';
    else delete name.dataset.envoyName;
  }
  function clearPeers(){redName($('#move'),false);magicSnapshot=null;root.BoxSceneCompanions?.clearVisit?.();root.BoxLiveGifts?.reset();root.BoxKnights?.reset?.();root.BoxSpiritPairs?.reset();root.BoxMagic?.reset();for(const id of [...peers.keys()])removePeer(id);}
  function turn(el,dir){
    const box=el.querySelector('.box');
    if(!root.BoxAvatarGeometry?.turn?.(box,dir,directions[dir]))box.innerHTML=directions[dir];
  }
  function paint(p){
    const {el,data}=p,dir=Number(data.direction)||0,hat=data.outfit?.hat||data.hat||'default';
    el.dataset.dir=String(dir);
    if(directions?.[dir]&&p.drawnDirection!==dir){turn(el,dir);p.drawnDirection=dir;}
    el.querySelectorAll('.spriteFace,.spriteMouth').forEach(node=>{node.style.fill=data.skin||'lightblue';});
    root.BoxAvatarActions?.tint(el,data.skin||'lightblue');
    const name=el.querySelector('.name');if(name)name.textContent=data.name||data.account;
    root.BoxSocial?.preparePeer?.(el,data.name||data.account,hat,data.skin);
    // A remote sprite starts as a clone of mine. Never carry over
    // my name color, medal or title.
    redName(el,data.redName);
    if(name?.dataset){
      if(typeof data.title==='string'&&data.title)name.dataset.displayTitle=data.title;
      else delete name.dataset.displayTitle;
      if(typeof data.medal==='string'&&/^(?:5000[01234568]|50015|red-flag|cap-space|mask-(?:tower-[1-9]|guanhai|chengzhiyuan|zhangyan|zhangfei|zhangxiu|xushu|pulse|cicada|area-(?:[156789]|10))|weapon-(?:broom|610200(?:04|08|09|11|23|31|32))|challenge-friend-(?:[1-9]|1[0-6])|trial-(?:tower-[1-9]|area-(?:[1-9]|1[0-4]))|career-(?:football|chef|gamer|angel|racer)|chef-(?:diet|wash|cut|grain)|mini-(?:catchbaozi|digtreasure|mailhelper|zuma|antguard|supperzzle)|ring-(?:mystery|battle|all|attacks|defenses))$/.test(data.medal))name.dataset.medal=data.medal;
      else delete name.dataset.medal;
    }
    // 试戴只改外形，资料卡、驾照及行走仍按本人的原装扮处理。
    const dragon=typeof data.dragonForm==='string'&&/^1022[5-9]$/.test(data.dragonForm);
    root.BoxInventory?.applyHat(el,dragon?data.dragonForm:hat,(3-dir+8)%8,data.outfit?.paint||'factory');
    const spring=root.BoxInventory?.usesSpring?.(hat)??true;
    el.classList.toggle('spring',spring);if(!spring){clearLater(p.stepTimer);p.stepTimer=null;el.classList.remove('walkani');}
    const spiritId=(['seedBaby','dropBaby','numbMonkey','thunderMice'].includes(data.spirit)||root.BoxCompanions?.isFighter?.(data.spirit))||root.BoxCompanions?.isPersonalSpirit?.(data.spirit)?data.spirit:null;
    if(spiritId&&!p.spirit){p.spirit=document.createElement('div');p.spirit.className='spirit remote-spirit';p.spirit.setAttribute('role','button');p.spirit.setAttribute('aria-label','查看 '+(data.name||data.account)+' 的精灵资料');p.spirit.tabIndex=0;p.spirit.dataset.account=String(data.account);const inspect=event=>{if(event.type==='keydown'&&event.key!=='Enter'&&event.key!==' ')return;event.preventDefault();event.stopPropagation();if(!p.spirit.hidden&&peers.get(String(p.data.account))===p)root.dispatchEvent(new CustomEvent('box:spiritinspect',{detail:{account:String(p.data.account),...(root.BoxCompanions?.isPersonalSpirit?.(p.data.spirit)?{personal:p.data.spirit}:{})}}));};p.spirit.addEventListener('click',inspect);p.spirit.addEventListener('keydown',inspect);$('#mapContainer')?.appendChild(p.spirit);}
    const art=spiritId&&root.BoxCompanions?.formArt?.({id:spiritId,evolutionStage:data.spiritStage,appearance:data.spiritLook});
    if(p.spirit){p.spirit.hidden=!spiritId;p.spirit.style.backgroundImage=spiritId?'url("/legacy/'+(art||'map/spirit/'+spiritId+'.png')+'")':'none';p.spirit.style.left=(data.x+55)+'px';p.spirit.style.top=(data.y+35)+'px';p.spirit.style.zIndex=String(99+Math.round(79*Math.max(0,Math.min(1,(data.y-90)/485))));}
    applySit(el,data.skin,p.pose);
  }
  function ensurePeer(data,serverTime){
    if(!data||String(data.account)===String(profile?.account)||!matchingRoom(data))return null;
    let p=peers.get(String(data.account));
    if(!p){
      const mine=$('#move'),container=$('#mapContainer');if(!mine||!container)return null;
      const el=mine.cloneNode(true);el.removeAttribute('id');el.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
      root.BoxMagic?.clearAvatar(el);
      el.classList.add('remote-avatar');el.classList.remove('moving','walkani','greeting','dancing','sitting','immovable');
      root.BoxAvatarActions?.stop(el);
      // A cloned outfit belongs to the new peer; clear its tea pair through the
      // same wear lifecycle without touching the original avatar's DOM/state.
      root.BoxInventory?.applyHat(el,'default');
      el.removeAttribute('tabindex');el.dataset.account=String(data.account);el.style.transitionDuration='0s';
      el.querySelector('.holoPlaceholder')?.remove();el.querySelectorAll('.uid').forEach(n=>n.remove());
      const msg=el.querySelector('.msg');if(msg){msg.style.display='none';msg.querySelector('span').textContent='';}
      const emoji=el.querySelector('.emojiBox');if(emoji){emoji.style.display='none';emoji.style.backgroundImage='none';}
      const top=el.querySelector('.moveTop');if(top)top.style.marginTop='0';
      const wear=el.querySelector('.wearBox');if(wear){wear.replaceChildren();wear.removeAttribute('style');delete wear.dataset.localHat;}
      const body=el.querySelector('.box');if(body)body.style.visibility='visible';
      p={el,data:{...data},pose:serverPose(data,serverTime??data.serverTime),stepStarted:0,stepTimer:0,chatTimer:0,actionTimer:0,emojiTimer:0};peers.set(String(data.account),p);container.appendChild(el);paint(p);
      el.style.left=data.x+'px';el.style.top=data.y+'px';depth(el,data.y);void el.offsetWidth;
    }else {if(hasPose(data)){const next=serverPose(data,serverTime??data.serverTime,p.pose);if(p.pose&&!next)root.BoxAvatarActions?.stop(p.el);p.pose=next;}p.data={...p.data,...data,dragonForm:data.dragonForm,title:data.title,medal:data.medal,redName:data.redName,spiritStage:data.spiritStage,spiritLook:data.spiritLook};paint(p);}
    return p;
  }
  function movePeer(packet){
    const p=peers.get(String(packet.account));if(!p)return;
    const oldX=parseFloat(getComputedStyle(p.el).left),oldY=parseFloat(getComputedStyle(p.el).top);
    const moved=packet.x!==p.data.x||packet.y!==p.data.y||packet.direction!==p.data.direction||!!packet.moving;
    const next=hasPose(packet)?serverPose(packet,packet.serverTime,p.pose):moved?null:p.pose;
    if(moved)root.BoxSocial?.forgetPeer?.(p.el);
    if(moved||!next)root.BoxAvatarActions?.stop(p.el);
    p.pose=next;p.data={...p.data,...packet,redName:p.data.redName,...(!next?{pose:null}:{})};paint(p);p.el.classList.remove('greeting','dancing');clearLater(p.actionTimer);
    const distance=Math.hypot(packet.x-oldX,packet.y-oldY),speed=Number.isFinite(p.data.movementSpeed)&&p.data.movementSpeed>=40&&p.data.movementSpeed<=1000?p.data.movementSpeed:100;
    p.el.style.transitionDuration=packet.instant||distance>90?'0s':(distance/speed)+'s';p.el.style.left=packet.x+'px';p.el.style.top=packet.y+'px';depth(p.el,packet.y);
    if(p.spirit)p.spirit.style.transitionDuration=p.el.style.transitionDuration;
    clearLater(p.stepTimer);
    if(packet.moving){
      p.el.classList.add('moving');
      if(p.el.classList.contains('spring')&&!p.el.classList.contains('walkani')){p.stepStarted=performance.now();p.el.classList.add('walkani');}
    }else{
      const elapsed=performance.now()-p.stepStarted,remaining=p.el.classList.contains('walkani')?Math.ceil(elapsed/680)*680-elapsed:0;
      p.stepTimer=later(()=>stopPeer(p),remaining);
    }
  }
  function bubble(packet){
    const p=peers.get(String(packet.account));if(!p)return;
    const msg=p.el.querySelector('.msg');if(!msg)return;p.chatId=packet.id??null;msg.querySelector('span').textContent=packet.text;msg.style.display='block';clearLater(p.chatTimer);p.chatTimer=later(()=>msg.style.display='none',4500);
  }
  function actionPacket(packet){
    if(String(packet.account)===String(profile?.account)){
      if(packet.kind!=='sit')return;
      const request=pendingSit;if(!request||packet.requestId!==request.requestId||request.generation!==generation||request.roomGeneration!==roomGeneration||!matchingRoom(packet))return;
      const mine=$('#move'),current=mine&&root.BoxAvatarActions?.getPose?.(mine),position=localPosition();
      if(!current||current.kind!=='sit'||current.direction!==request.direction||current.startedAt!==request.startedAt||!position||position.moving||position.x!==request.x||position.y!==request.y||position.direction!==request.direction)return;
      const authoritative=serverPose(packet,packet.serverTime,selfPose);if(!authoritative||packet.startedAt!==authoritative.startedAt||packet.direction!==authoritative.direction)return;
      pendingSit=null;selfPose=authoritative;applySit(mine,profile.skin,selfPose);return;
    }
    const p=peers.get(String(packet.account));if(!p)return;
    if(packet.kind==='emoji'){
      const el=p.el.querySelector('.emojiBox');if(!el)return;el.style.backgroundImage='url("/legacy/UI/emoji/emoji'+packet.value+'.svg")';el.style.display='block';clearLater(p.emojiTimer);p.emojiTimer=later(()=>el.style.display='none',4500);return;
    }
    if(packet.kind==='sit'){
      const next=serverPose(packet,packet.serverTime,p.pose);if(!next||packet.direction!==next.direction||packet.startedAt!==next.startedAt)return;
      stopPeer(p);clearLater(p.actionTimer);if(p.pose!==next)root.BoxAvatarActions?.stop(p.el);
      p.pose=next;p.data={...p.data,direction:next.direction,moving:false,pose:packet.pose};paint(p);return;
    }
    p.pose=null;p.data.pose=null;
    stopPeer(p);clearLater(p.actionTimer);root.BoxAvatarActions?.stop(p.el);p.el.classList.remove('greeting','dancing');
    if(packet.kind==='dance')root.BoxAvatarActions?.dance(p.el,p.data.skin||'lightblue');
    else if(packet.kind==='greet')root.BoxAvatarActions?.greet(p.el,p.data.skin||'lightblue');
  }
  function selfPosition(data,serverTime){
    pendingSit=null;const restored=serverPose(data,serverTime??data.serverTime,selfPose);
    root.BoxGame?.moveTo(data.x,data.y,true);
    const mine=$('#move');if(!mine)return;mine.dataset.dir=String(data.direction);
    if(directions?.[data.direction]){turn(mine,data.direction);mine.querySelectorAll('.spriteFace,.spriteMouth').forEach(n=>n.style.fill=profile.skin||'lightblue');}
    root.BoxInventory?.applyHat(mine,profile.outfit?.hat||profile.hat||'default',(3-data.direction+8)%8);selfPose=restored;applySit(mine,profile.skin,selfPose);lastSent='';
  }
  function sceneNow(){return root.BoxScenes?.current||root.BoxGame?.currentScene||root.BoxGame?.scene||profile?.scene||profile?.position?.scene||'coffee2';}
  function matchingRoom(data){const owner=data.owner===undefined?(privateScenes.has(data.scene)?String(profile?.account||''):''):String(data.owner);return data.scene===desired.scene&&data.server===desired.server&&owner===desired.owner&&(!teamScene(data.scene)||data.teamId===desired.teamId);}
  // A station switch is a single authenticated room change. No late response
  // can take an account away from a newer scene, or resubmit the old position.
  let transfer=null,transferSerial=0,committingStation=false;
  function cancelStation(message='场景已变化，请重新选择站台。'){
    if(!transfer)return;
    const slot=transfer;transfer=null;clearLater(slot.timer);slot.reject(Error(message));
  }
  async function switchStation(server){
    if(!Number.isSafeInteger(server)||server<1||server>120)throw Error('请输入 1 到 120 之间的站台号。');
    if(server===desired.server)throw Error('你已经在这个站台了。');
    if(desired.scene==='dada')throw Error('船上危险！不能使用地图！');
    if(desired.scene==='divingroom')throw Error('请先从潜水客栈退房。');
    const api=root.BoxAPI,current=api?.getProfile?.();
    if(!ready()||positionHandoff||committingStation||!api?.adopt||!root.BoxScenes?.load||
       !currentAccount(current?.account)||current.server!==desired.server||String(sceneNow())!==desired.scene)
      throw Error('请等站台连接成功后再试。');
    const requestId=root.crypto?.randomUUID?.()||('station_'+generation+'_'+(++transferSerial)+'_'+Date.now());
    cancelSceneSync();cancelMovementWaiters();
    return new Promise((resolve,reject)=>{
      transfer={scope:sceneSyncScope(),requestId,server,resolve,reject,timer:later(()=>{
        // An unacknowledged write has an ambiguous destination. Rejoin our
        // still-visible room so a delayed response cannot split the two sides.
        cancelStation('换站超时，请稍后再试。');join();
      },8000)};
      try{socket.send(JSON.stringify({type:'switch-station',requestId,server,fromServer:desired.server,fromScene:desired.scene}));}
      catch{cancelStation('站台连接已断开。');}
    });
  }
  function acceptStation({self,stationTransfer,players}){
    const slot=transfer;
    if(!slot||slot.requestId!==stationTransfer.requestId)return false;
    const {scope:s,server}=slot,destination={account:s.account,server,scene:'1',owner:''};
    const latest=s.api.getProfile(),p=stationTransfer.profile;
    if(!started||s.api!==root.BoxAPI||s.socket!==socket||s.generation!==generation||s.roomGeneration!==roomGeneration||
       !currentAccount(s.account)||String(sceneNow())!==s.scene||!syncProfileFits(p,destination)||
       p.visitTeamId!=null||!Array.isArray(players)||self?.account!==s.account||self.server!==server||
       self.scene!=='1'||self.owner||self.teamId!=null||
       (latest?.revision>p.revision&&!syncProfileFits(latest,destination))){
      cancelStation('换站资料未确认，请重新选择站台。');join();return false;
    }
    clearLater(slot.timer);transfer=null;
    cancelSceneSync();forgetSelfPose(true);clearPeers();selfChatId=null;pendingSit=null;
    desired={server,scene:'1',owner:''};roomGeneration++;joined=false;lastSent='';
    committingStation=true;
    try{
      profile=s.api.adopt(p);
      // The map preloads the scene before sending the request. Its synchronous
      // scenechanged event must not send a second join over this presence.
      if(!syncProfileFits(profile,destination)||!root.BoxScenes.load('1',{immediate:true}))throw Error();
      slot.resolve(profile);return true;
    }catch{
      slot.reject(Error('中央车站加载失败，请刷新后重试。'));socket?.close();return false;
    }finally{committingStation=false;}
  }
  function join(){
    if(committingStation)return;
    cancelStation();
    cancelSceneSync();
    cancelMovementWaiters();
    const scene=String(sceneNow()),owner=teamScene(scene)?root.BoxTeams?.ownerForScene?.(scene)||'':root.BoxSocial?.ownerForScene?.(scene)??(privateScenes.has(scene)?String(profile?.account||''):'');
    const next={server:Number(root.BoxGame?.profile?.server||profile?.server)||1,scene,owner:String(owner),...(teamScene(scene)?{teamId:root.BoxTeams?.room?.teamId}:{})};
    const changed=next.server!==desired.server||next.scene!==desired.scene||next.owner!==desired.owner||next.teamId!==desired.teamId;
    if(changed){forgetSelfPose(true);clearPeers();selfChatId=null;}
    pendingSit=null;roomGeneration++;desired=next;
    joined=false;lastSent='';
    publishCounts();
    if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify({type:'join',...desired}));
  }
  function logout(){close();if(root.BoxMobile?.navigate('/legacy/login.html'))return;try{root.top.location.href='/legacy/index.html?login=1';}catch{location.href='/legacy/login.html';}}
  async function sessionStillValid(token){
    try{const response=await fetch('/api/session',{credentials:'same-origin',cache:'no-store'});if(response.status===401&&started&&token===generation){logout();return false;}}catch{}
    return true;
  }
  function receive(packet){
    if(packet.type==='postal-unread'){
      // 私有信箱与线路和所在地图无关。启动及断线重连时可以先于场景快照到达。
      if(currentAccount(packet.account)&&Number.isSafeInteger(packet.revision)&&packet.revision>=0&&
        Number.isSafeInteger(packet.unreadCount)&&packet.unreadCount>=0)
        root.BoxPost?.onRealtime?.({type:packet.type,account:packet.account,revision:packet.revision,unreadCount:packet.unreadCount});
      return;
    }
    if(packet.type==='moderation'){moderation(packet);return;}
    if(packet.type==='moderation-status'){applyModerationStatus(packet.status||packet,packet.account);return;}
    if(packet.type==='home-notes-changed'){
      if(currentAccount(packet.account))root.BoxHomeVisitors?.notesChanged?.();
      return;
    }
    if(packet.type==='chat-retracted'){retractChat(packet);return;}
    if(packet.type==='moderation-retracted'){
      const eventId=packet.eventId??packet.id,key=packet.channel+':'+eventId;
      if(!currentAccount(packet.account)||!moderationChannels.has(packet.channel)||typeof eventId!=='string'||!eventId||eventId.length>160||retractedControls.has(key))return;
      retractedControls.add(key);if(retractedControls.size>100)retractedControls.delete(retractedControls.values().next().value);
      root.BoxPrivateChat?.onRealtime?.(packet);root.BoxPost?.onRealtime?.(packet);root.dispatchEvent(new CustomEvent('box:moderation-retracted',{detail:packet}));return;
    }
    if(packet.type==='movement-saved'){
      const wait=movementWaiters.get(packet.requestId);if(!wait)return;
      if(wait.generation!==generation||!ready()||String(packet.account)!==String(profile?.account)||!matchingRoom(packet)||packet.x!==wait.x||packet.y!==wait.y||packet.direction!==wait.direction)return;
      movementWaiters.delete(packet.requestId);clearLater(wait.timer);wait.resolve(true);return;
    }
    if(['private-chat-message','private-chat-read'].includes(packet.type)){root.BoxPrivateChat?.onRealtime?.(packet);return;}
    if(packet.type==='oath-changed'){if(String(packet.account)!==String(profile?.account))return;root.dispatchEvent(new CustomEvent('box:oath-changed',{detail:packet}));return;}
    if(packet.type==='kunta-updated'){if(String(packet.account)!==String(profile?.account))return;root.dispatchEvent(new CustomEvent('box:kunta-updated',{detail:packet}));return;}
    if(packet.type==='dojo-changed'){if(String(packet.account)!==String(profile?.account))return;root.dispatchEvent(new CustomEvent('box:dojo-changed',{detail:packet}));return;}
    if(packet.type==='yinwei-duel-updated'){if(String(packet.account)!==String(profile?.account))return;root.dispatchEvent(new CustomEvent('box:yinwei-duels',{detail:packet}));return;}
    if(packet.type==='world-battle-updated'){if(String(packet.account)!==String(profile?.account))return;root.dispatchEvent(new CustomEvent('box:world-battle-updated',{detail:packet}));return;}
    if(packet.type==='bhcatch-updated'){if(String(packet.account)!==String(profile?.account))return;const frame=document.querySelector('#game2 iframe');if(frame?.getAttribute('src')?.startsWith('canvas/bhcatch/'))frame.contentWindow?.postMessage({type:'bhcatch-state'},location.origin);root.dispatchEvent(new CustomEvent('box:bhcatch-state',{detail:packet}));return;}
    if(packet.type==='team-chat-updated'){if(String(packet.account)!==String(profile?.account))return;void root.BoxTeams?.refreshAddon?.();root.dispatchEvent(new CustomEvent('box:team-chat-update',{detail:packet}));return;}
    if(packet.type==='garage-pk-updated'){if(String(packet.account)!==String(profile?.account))return;root.dispatchEvent(new CustomEvent('box:garage-pk',{detail:packet}));return;}
    if(packet.type==='theater-invitations-updated'){if(String(packet.account)!==String(profile?.account))return;root.dispatchEvent(new CustomEvent('box:theater-invitations',{detail:packet}));return;}
    if(packet.type==='ready'){if(String(packet.account)!==String(profile.account)){logout();return;}if(!positionHandoff)join();root.BoxPrivateChat?.reconnect?.();return;}
    // These account-only controls must also work while a map is loading or the
    // room snapshot has not arrived. They never become public avatar packets.
    if(packet.type==='account-profile'){
      if(String(packet.profile?.account)!==String(profile?.account))return;
      if(packet.positionHandoff===true){cancelStation();cancelSceneSync();positionHandoff=true;joined=false;lastSent='';cancelMovementWaiters();forgetSelfPose(true);clearPeers();publishCounts();}
      const current=root.BoxAPI?.adopt?.(packet.profile)||root.BoxAPI?.getProfile?.()||packet.profile;
      profile=current;if(packet.positionHandoff===true&&current.scene==='volcano')root.dispatchEvent(new CustomEvent('box:world-battle-handoff',{detail:{profile:current}}));return;
    }
    if(packet.type==='spirit-display'){
      if(joined&&matchingRoom(packet)&&packet.scene==='spiritRoom'&&packet.owner&&packet.owner!==profile?.account)
        root.BoxSceneCompanions?.acceptVisit?.(packet);
      return;
    }
    if(packet.type==='home-changed'){
      if(joined&&matchingRoom(packet)&&packet.owner&&packet.owner!==profile?.account)
        root.BoxHome?.onRoomUpdate?.(packet);
      return;
    }
    if(['social-changed','social-presence','visit-revoked'].includes(packet.type)){
      if(packet.type==='visit-revoked'){cancelStation();cancelSceneSync();joined=false;lastSent='';forgetSelfPose(true);clearPeers();publishCounts();}
      root.BoxSocial?.onRealtime?.(packet);root.dispatchEvent(new CustomEvent('box:social',{detail:packet}));return;
    }
    if(packet.type==='quay-return'&&desired.scene==='dada'&&matchingRoom(packet)){
      root.BoxVoyage?.returnToDock(packet.message);return;
    }
    if(packet.type==='presence'){
      if(packet.stationTransfer&&!acceptStation(packet))return;
      if(!packet.self||packet.self.account!==undefined&&String(packet.self.account)!==String(profile?.account)||!matchingRoom(packet.self))return;
      const players=(packet.players||[]).filter(p=>matchingRoom(p)),present=new Set(players.map(p=>String(p.account)));
      for(const account of peers.keys())if(!present.has(account))removePeer(account);
      redName($('#move'),packet.self.redName);
      joined=true;retries=0;status(moderationNotice());root.BoxSocial?.acceptPresence?.(packet.self);selfPosition(packet.self,packet.serverTime);for(const p of players)ensurePeer(p,packet.serverTime);
      if(packet.self.scene==='spiritRoom'&&packet.self.owner&&packet.self.owner!==profile?.account)
        root.BoxSceneCompanions?.acceptVisit?.({...packet.self,displaySpirits:packet.displaySpirits});
      magicSnapshot=packet.magic||null;
      if(root.BoxMagic)root.BoxMagic.presence(magicSnapshot);
      else if(magicSnapshot)void loadMagic();
      wakeSceneSync();syncAfterJoin();
      root.dispatchEvent(new CustomEvent('box:room-ready',{detail:{scene:desired.scene,server:desired.server,gameTime:packet.gameTime}}));
      return;
    }
    if(packet.type==='error'){
      if(packet.code==='station'){if(transfer&&packet.requestId===transfer.requestId)cancelStation(packet.message);return;}
      if(packet.code==='forest'){
        if(joined||packet.requested?.scene!=='forest'||!matchingRoom(packet.requested)||
          !['dinosaur','matou'].includes(packet.resume))return;
        root.BoxScenes?.load(packet.resume);root.swal?.('恐龙丛林',packet.message);return;
      }
      if(packet.code==='island'){
        if(joined||packet.requested?.scene!=='dinosaur'||!matchingRoom(packet.requested)||
          !['matou','dada'].includes(packet.resume))return;
        root.BoxScenes?.load(packet.resume);root.swal?.('系统提示',packet.message);return;
      }
      if(packet.code==='den'){
        if(joined||!/^mos(?:Nest|0[1-9]|1[0-2])$/.test(packet.requested?.scene)||!matchingRoom(packet.requested)||packet.resume!=='ditch')return;
        root.BoxScenes?.load('ditch');root.swal?.('系统提示',packet.message);return;
      }
      if(packet.code==='ring'){
        if(joined||packet.requested?.scene!=='leitai'||!matchingRoom(packet.requested)||packet.resume!=='midao')return;
        root.BoxScenes?.load('midao');root.swal?.('系统提示',packet.message);return;
      }
      if(packet.code==='tower'){
        if(!packet.requested||!matchingRoom(packet.requested)||joined||packet.resume!=='towerHall'||
           !/^tower[1-9]F$/.test(packet.requested.scene))return;
        root.BoxScenes?.load('towerHall');root.swal?.('使命之塔',packet.message);return;
      }
      if(packet.code==='camp'){
        if(!packet.requested||!matchingRoom(packet.requested)||joined||packet.resume!=='square')return;
        root.BoxScenes?.load('square');root.swal?.('系统提示',packet.message);return;
      }
      if(packet.code==='inn'){
        if(!packet.requested||!matchingRoom(packet.requested)||joined)return;
        const epoch=roomGeneration,token=generation;
        if(packet.retry){
          later(()=>{if(started&&!joined&&generation===token&&roomGeneration===epoch)join();},1150);
          status(packet.message);return;
        }
        if(['inn','divingroom'].includes(packet.resume)){
          if(String(sceneNow())===packet.resume)join();
          else root.BoxScenes?.load(packet.resume);
          root.swal?.('系统提示',packet.message);
        }
        return;
      }
      const wait=movementWaiters.get(packet.requestId);if(wait){movementWaiters.delete(packet.requestId);clearLater(wait.timer);wait.resolve(false);}
      if(packet.code==='visit'&&packet.requested&&(!matchingRoom(packet.requested)))return;
      if(packet.code==='movement'&&packet.position)selfPosition(packet.position);
      else{status(packet.message||'消息未发送，请稍后重试');later(()=>{if(ready())status(moderationNotice());},2600);}
      if(packet.code==='visit')root.BoxSocial?.onRealtime?.(packet);
      root.dispatchEvent(new CustomEvent('box:online-error',{detail:packet}));return;
    }
    if(!joined)return;
    if(packet.scene!==undefined&&!matchingRoom(packet))return;
    if(packet.type==='duty'||packet.type==='traffic'){
      const place=packet.type==='traffic'?['1','5','7','dinosaur'].includes(packet.scene):['2','5','coffee','8'].includes(packet.scene);
      if(currentAccount(packet.account)&&place&&typeof packet.channel==='string')
        root.dispatchEvent(new CustomEvent('box:duty',{detail:packet}));
      return;
    }
    if(packet.type==='soccer'){
      if(packet.scene==='7'&&typeof packet.event==='string'&&packet.event.startsWith('sc:')){
        root.dispatchEvent(new CustomEvent('box:soccer',{detail:packet}));
      }
      return;
    }
    if(packet.type==='gift-pair'){
      if(packet.scene===undefined||!currentAccount(packet.account))return;
      const token=generation,epoch=roomGeneration,arrived=Date.now();
      const current=()=>token===generation&&epoch===roomGeneration&&ready()&&currentAccount(packet.account)&&matchingRoom(packet);
      root.BoxSceneLoading.prepareLiveGifts().then(()=>{
        if(current())root.BoxLiveGifts.receive(packet,arrived);
      }).catch(()=>{
        if(!current())return;
        if(packet.phase==='invite')send({type:'gift-pair',op:'cancel',id:packet.id});
        status(packet.game==='dragon'?'猜拳邀请载入失败，请再试一次。':packet.game==='football'?'练球邀请载入失败，请再试一次。':packet.game?'新年互动载入失败，请再试一次。':packet.holiday?'圣诞邀请载入失败，请再试一次。':'礼物盒载入失败，请再试一次。');
      });
      return;
    }
    if(packet.type==='knight'){
      if(packet.scene===undefined||!currentAccount(packet.account))return;
      const token=generation,epoch=roomGeneration;
      const current=()=>token===generation&&epoch===roomGeneration&&ready()&&currentAccount(packet.account)&&matchingRoom(packet);
      // Load the panel on demand. Apply even a fast cancellation in arrival
      // order, but never open an old invitation on a new connection.
      root.BoxSceneLoading.prepareKnights().then(()=>{
        if(current())root.BoxKnights.receive(packet);
      }).catch(()=>{
        if(!current())return;
        if(packet.phase==='invite')send({type:'knight',op:'cancel',id:packet.id});
        status('铁腕骑士载入失败，请重新打开。');
      });
      return;
    }
    if(packet.type==='spirit-pair'){
      if(packet.scene!==undefined&&currentAccount(packet.account))root.BoxSpiritPairs?.receive(packet);
      return;
    }
    if(['music-note','music-drop','music-result'].includes(packet.type)){root.BoxMusicWeek?.receive(packet);return;}
    if(packet.type==='magic-result'){root.BoxMagic?.reply(packet);return;}
    if(packet.type==='magic'){
      if(packet.itemId==='feather'&&packet.target===packet.account&&packet.destination){
        const destination={account:packet.account,...packet.destination,instant:true};
        if(packet.account===profile.account){cancelMovementWaiters();forgetSelfPose(true);selfPosition(destination);}
        else movePeer(destination);
      }
      magicEffect(packet);return;
    }
    if(packet.type==='quay'){root.BoxVoyage?.receive(packet);return;}
    if(packet.type==='joined')ensurePeer(packet.player,packet.serverTime);
    else if(packet.type==='left')removePeer(packet.account);
    else if(packet.type==='move')movePeer(packet);
    else if(packet.type==='profile'){
      if(!packet.player||!matchingRoom(packet.player))return;
      if(String(packet.player.account)===String(profile.account))redName($('#move'),packet.player.redName);
      else ensurePeer(packet.player,packet.serverTime);
    }else if(packet.type==='chat'){
      if(typeof packet.text!=='string'||privateSpiritLine(packet.text)||retractedChats.has(JSON.stringify([packet.id,packet.account,packet.server,packet.scene,packet.owner])))return;
      if(String(packet.account)===String(profile?.account))selfChatId=packet.id??null;
      bubble(packet);root.BoxGame?.receiveChat?.(packet);
    }
    else if(packet.type==='action')actionPacket(packet);
    else if(packet.type==='counts'){
      if(validCounts(packet))publishCounts(packet);
    }
  }
  function connect(){
    if(!started||moderationBlocked)return;cancelStation();cancelSceneSync();const token=++generation;joined=false;publishCounts();status(retries?'已断开，正在重连':'连接中…');
    const ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws');socket=ws;
    ws.onmessage=event=>{if(token!==generation)return;try{receive(JSON.parse(event.data));}catch{status('连接数据异常，正在重连');ws.close();}};
    ws.onerror=()=>{};
    ws.onclose=async event=>{
      if(token!==generation||!started)return;cancelStation('站台连接已断开。');cancelSceneSync();joined=false;cancelMovementWaiters();forgetSelfPose(true);clearPeers();publishCounts();
      if(event.code===4003){moderationBlocked=true;generation++;clearLater(retryTimer);retryTimer=0;clearInterval(pollTimer);pollTimer=0;ws.onmessage=null;status(moderationNotice());return;}
      if(event.code===4001){logout();return;}
      if(event.code===4009){close();status('账号已在其他页面连接，请刷新重连');return;}
      status('已断开，正在重连');if(!await sessionStillValid(token)||token!==generation||!started)return;
      retryTimer=later(connect,Math.min(12000,500*2**Math.min(retries++,5))+Math.random()*250);
    };
  }
  function sample(options={}){
    const wait=options.wait===true;
    if(!ready())return wait?Promise.resolve(false):false;const mine=$('#move');if(!mine)return wait?Promise.resolve(false):false;
    const packet={type:'move',...localPosition()};
    if(!Number.isFinite(packet.x)||!Number.isFinite(packet.y))return wait?Promise.resolve(false):false;
    // A click at the current foot position can stop the local sit and finish
    // moving before the next poll. Distinguish that cancellation from a plain
    // stationary heartbeat; this command can only clear our connection pose.
    if((pendingSit||selfPose)&&root.BoxAvatarActions?.getPose?.(mine)?.kind!=='sit'){packet.cancelPose=true;forgetSelfPose();}
    if(pendingSit&&(packet.moving||packet.x!==pendingSit.x||packet.y!==pendingSit.y||packet.direction!==pendingSit.direction))forgetSelfPose();
    if(packet.moving||selfPose&&packet.direction!==selfPose.direction)selfPose=null;
    if(wait){
      if(movementWaiters.size>=8)return Promise.resolve(false);
      const requestId=root.crypto?.randomUUID?.()||('movement_'+generation+'_'+(++movementSequence)+'_'+Date.now());
      return new Promise(resolve=>{
        const entry={resolve,generation,x:packet.x,y:packet.y,direction:packet.direction,timer:0};
        entry.timer=later(()=>{movementWaiters.delete(requestId);resolve(false);},5000);movementWaiters.set(requestId,entry);
        try{socket.send(JSON.stringify({...packet,requestId}));lastSent=JSON.stringify(packet);}catch{movementWaiters.delete(requestId);clearLater(entry.timer);resolve(false);}
      });
    }
    const encoded=JSON.stringify(packet);if(encoded!==lastSent){socket.send(encoded);lastSent=encoded;}
    return true;
  }
  function start(options={}){
    if(started)return api;
    profile=options.profile||root.BoxGame?.profile;if(!profile?.account){logout();return api;}
    started=true;joined=false;retries=0;
    if(!directionsPromise)directionsPromise=fetch('/legacy/avatar-directions.json',{credentials:'same-origin'}).then(r=>{if(!r.ok)throw Error('Avatar unavailable');return r.json();}).then(data=>{if(!Array.isArray(data)||data.length!==8)throw Error('Avatar unavailable');directions=data;for(const p of peers.values())paint(p);}).catch(()=>{});
    Promise.resolve(root.BoxInventory?.ready).then(()=>{for(const p of peers.values())paint(p);});
    listen(root,'box:scenechanged',()=>{positionHandoff=false;join();});listen(root,'pagehide',()=>close());
    listen(root,'box:profile',event=>{const value=event.detail?.profile||event.detail||root.BoxAPI?.getProfile?.();if(value?.account&&String(value.account)!==String(profile?.account)){close();return;}if(value?.account===profile?.account)profile=value;if(sceneSync&&!sceneSyncCurrent(sceneSync))cancelSceneSync();else wakeSceneSync();});
    listen(document,'visibilitychange',()=>{if(!document.hidden){sample();if(started&&(!socket||socket.readyState===WebSocket.CLOSED)){clearLater(retryTimer);connect();}}});
    pollTimer=setInterval(sample,100);connect();return api;
  }
  function close(){
    cancelStation();
    cancelSceneSync();
    cancelMovementWaiters();
    forgetSelfPose(true);
    started=false;joined=false;positionHandoff=false;generation++;clearInterval(pollTimer);clearLater(retryTimer);clockTimers.forEach(clearTimeout);clockTimers.clear();listeners.splice(0).forEach(off=>off());
    moderationTimer=0;moderationState=null;moderationBlocked=false;moderationEvents.clear();retractedChats.clear();retractedControls.clear();selfChatId=null;
    publishCounts();
    const old=socket;socket=null;if(old){old.onmessage=null;old.onclose=null;old.onerror=null;old.close(1000,'Leaving');}clearPeers();bar?.remove();bar=null;
  }
  // Both party cards use only the sprites in this room. A friendly
  // greeting needs a friend. A duel can start by inspecting any fighter.
  function spiritPeers(duel){
    if(!ready()||!root.BoxCompanions?.isFighter)return [];
    const list=[],ids=duel?peers.keys():(root.BoxSocial?.friends||[]).map(p=>p.account);
    for(const account of ids){
      const peer=peers.get(account),p=peer?.data;
      if(!p||!peer.spirit?.isConnected||peer.spirit.hidden||!matchingRoom(p)||
        !root.BoxCompanions.isFighter(p.spirit)||root.BoxSocial?.isBlocked?.(account))continue;
      list.push({account,name:p.name||account,id:p.spirit,evolutionStage:p.spiritStage,appearance:p.spiritLook});
    }
    return list;
  }
  const api={
    loadMagic,switchStation,spiritFriends:()=>spiritPeers(false),spiritRivals:()=>spiritPeers(true),
    traffic({op,channel,shift,id,target}={}){
      return ['1','5','7','dinosaur'].includes(desired.scene)&&send({type:'traffic',scene:desired.scene,server:desired.server,op,channel,shift,id,target});
    },
    duty({op,channel,shift,id,target}={}){
      return ['2','5','8','coffee'].includes(desired.scene)&&send({type:'duty',scene:desired.scene,server:desired.server,op,channel,shift,id,target});
    },
    soccer({channel,event,num,round,data}={}){
      return desired.scene==='7'&&send({type:'soccer',channel,event,num,round,data});
    },
    liveGift(request){return !!request&&send({...request,type:'gift-pair'});},
    knight(request){return !!request&&send({...request,type:'knight'});},
    pairSpirit(request){return !!request&&send({...request,type:'spirit-pair'});},
    castMagic(request){
      if(!ready()||!request)return false;
      if(request.itemId==='feather'){root.BoxGame?.stop?.();sample();}
      return send({...request,type:'magic'});
    },
    playMusic(key,split=false){
      return ['1','ballRoom'].includes(desired.scene)&&send({type:'music-note',key,...(split?{split:true}:{})});
    },
    collectMusic(id,part){return desired.scene==='ballRoom'&&send({type:'music-collect',id,...(part?{part}:{})});},
    soundHorn(id){return desired.scene==='dada'&&Number.isSafeInteger(id)&&send({type:'dada-horn',id});},
    start,close,rejoin:join,flushMovement:sample,applyModerationStatus,ensureSceneProfile,get sceneEpoch(){return generation+':'+roomGeneration;},get moderation(){return moderationState?{account:moderationState.account,violations:moderationState.violations,mutedUntil:moderationState.mutedUntil,ipBanUntil:moderationState.ipBanUntil,serverTime:moderationState.serverTime}:null;},get room(){return {...desired};},get counts(){return {...countsState};},get ready(){return ready();},sendChat(text){if(!ready()){status(moderationBlocked?moderationNotice():'已断开，消息未发送');return false;}return send({type:'chat',text:String(text)});},action(kind,value){
    if(kind==='dance'||kind==='greet'||kind==='sit')sample();
    if(kind==='dance'||kind==='greet')forgetSelfPose();
    if(kind==='sit'){
      pendingSit=null;if(!ready())return false;
      const mine=$('#move'),current=mine&&root.BoxAvatarActions?.getPose?.(mine),position=localPosition();
      const requestId=root.crypto?.randomUUID?.()||('sit_'+generation+'_'+(++actionSequence)+'_'+Date.now());
      if(current?.kind==='sit'&&position&&!position.moving)pendingSit={requestId,generation,roomGeneration,x:position.x,y:position.y,direction:current.direction,startedAt:current.startedAt};
      return send({type:'action',kind,value,requestId});
    }
    return send({type:'action',kind,value});
  },profileChanged(){profile=root.BoxGame?.profile||profile;return send({type:'profile'});}};
  root.BoxOnline=api;
})(globalThis);
