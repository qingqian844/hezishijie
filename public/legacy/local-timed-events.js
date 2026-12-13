/* Online gifts, source-visible scene gift boards, and daily desert ice.
 * Scene gift boards are read-only: login streak is not scene-entry streak. */
(function(root){
  'use strict';
  const ICE='local-desert-ice-daily',ICE_SCENE='6',UNAVAILABLE='在线礼包暂未开放';
  const TIER_IDS=['local-online-gift-1','local-online-gift-2','local-online-gift-3'];
  const SCENE_GIFTS={
    'garage-gifts':{scene:'garage',place:'车库',title:'小车礼包来蛋蛋',art:'garage-gifts-board-v1.png'},
    'farm-gifts':{scene:'farm',place:'农场',title:'农场好礼送不停',art:'farm-gifts-board-v1.png'}
  };
  let profile=null,account='',scene='',initialized=false,layer=null,panel=null,statusNode=null;
  let mode='online',state=null,busy=false,generation=0,readVersion=0,focusBefore=null;
  let pollTimer=0,clockTimer=0,refreshTimer=0,clockServer=0,clockLocal=0,changedWhileBusy=false;
  let successReceipt=null,readError='',lastDay='',lastInventory='';
  const tickets=new Map();
  const $=selector=>document.querySelector(selector);
  const number=value=>typeof value==='number'&&Number.isFinite(value)?value:0;
  const integer=value=>Math.max(0,Math.floor(number(value)));
  const currentProfile=()=>root.BoxAPI?.getProfile?.()||profile;
  const actor=()=>String(currentProfile()?.account||'');
  const currentScene=()=>String(root.BoxScenes?.current||root.BoxGame?.scene||scene||currentProfile()?.scene||'');
  const clock=()=>root.performance?.now?.()??Date.now();
  const serverNow=()=>clockServer+Math.max(0,clock()-clockLocal);
  const validDay=day=>typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day);
  const sceneGift=()=>SCENE_GIFTS[mode]||null;
  const readsOnline=()=>mode!=='ice';
  const inContext=()=>!!account&&actor()===account&&(mode==='ice'?currentScene()===ICE_SCENE:!sceneGift()||currentScene()===sceneGift().scene);
  const live=(epoch,who,room)=>!!layer&&generation===epoch&&account===who&&actor()===who&&currentScene()===room&&inContext();
  const bagSignature=p=>JSON.stringify(p?.inventory?.items||[]);
  function node(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=String(text);return el;}
  function button(text,className,fn){const el=node('button',className,text);el.type='button';el.addEventListener('click',event=>{event.stopPropagation();if(!el.disabled)fn();});return el;}
  function report(text,error=false){if(!statusNode)return;statusNode.textContent=String(text||'');statusNode.hidden=!text;statusNode.dataset.error=String(error);}
  function close(){generation++;readVersion++;clearTimeout(pollTimer);clearTimeout(refreshTimer);clearInterval(clockTimer);pollTimer=refreshTimer=clockTimer=0;layer?.remove();layer=panel=statusNode=null;state=null;busy=false;changedWhileBusy=false;successReceipt=null;readError='';lastDay='';const focus=focusBefore;focusBefore=null;if(focus?.isConnected)focus.focus({preventScroll:true});}
  function timeText(ms){if(ms===null||ms===undefined||!Number.isFinite(ms))return '--:--';const seconds=Math.max(0,Math.ceil(ms/1000));return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');}
  function iceEvent(){return state?.events?.find(row=>row.id===ICE)||null;}
  function canClaim(){const event=iceEvent();return mode==='ice'&&!!event&&event.canClaim===true&&event.claimed===false&&event.active===true&&event.inScene===true&&currentScene()===ICE_SCENE&&serverNow()<event.windowEnd&&serverNow()>=event.windowStart;}
  function schedulePoll(){clearTimeout(pollTimer);if(layer)pollTimer=setTimeout(async()=>{pollTimer=0;if(layer&&!busy)await refresh();if(layer)schedulePoll();},readsOnline()?15000:10000);}
  function scheduleRefresh(){if(!layer)return;if(busy){changedWhileBusy=true;return;}readVersion++;clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>{refreshTimer=0;if(layer&&!busy)refresh();},100);}
  function checkOnline(next){
    if(!Array.isArray(next.tiers)||next.tiers.length!==3||!TIER_IDS.every(id=>next.tiers.filter(row=>row.id===id).length===1))throw Error('在线礼包状态暂时无法读取');
    if(next.tiers.some(row=>row.reward!==null||row.canClaim!==false||row.claimed!==false||row.status!=='unavailable'))throw Error(UNAVAILABLE);
    const first=next.tiers.find(row=>row.id===TIER_IDS[0]);if(first.requiredOnlineMs!==null||first.remainingMs!==null||first.reached!==null)throw Error('在线礼包状态暂时无法读取');
    if(!Number.isFinite(next.onlineMs)||next.onlineMs<0||!Number.isInteger(next.streakDays)||next.streakDays<0)throw Error('在线时长暂时无法读取');
    return true;
  }
  function checkIce(next){
    if(!Array.isArray(next.events))throw Error('冰弹领取状态暂时无法读取');const event=next.events.find(row=>row.id===ICE);
    if(!event||event.scene!==ICE_SCENE||event.item?.id!=='12113'||event.item?.quantity!==200||event.cost!==0||!Number.isFinite(event.windowStart)||!Number.isFinite(event.windowEnd)||event.windowStart>=event.windowEnd)throw Error('冰弹领取状态暂时无法读取');
    return true;
  }
  function accept(data){
    const next=readsOnline()?data?.onlineGifts:data?.timedEvents,latest=currentProfile();
    if(!next||!data.profile||String(data.profile.account)!==account||!Number.isFinite(data.serverTime)||!validDay(next.day)||next.timezone!=='Asia/Shanghai')throw Error('当前账号的领取状态暂时无法读取');
    if(readsOnline())checkOnline(next);else checkIce(next);
    if(Number.isInteger(latest?.revision)&&Number.isInteger(data.profile.revision)&&data.profile.revision<latest.revision)return false;
    if(readsOnline()&&state?.day===next.day&&Number.isInteger(state.revision)&&Number.isInteger(next.revision)&&next.revision<state.revision)return false;
    if(lastDay&&next.day<lastDay)return false;
    state=next;lastDay=next.day;clockServer=data.serverTime;clockLocal=clock();lastInventory=bagSignature(data.profile);
    profile=root.BoxAPI.adopt?.(data.profile)||currentProfile()||data.profile;render();return true;
  }
  async function refresh({retry=false}={}){
    if(!layer||busy||!inContext())return null;const epoch=generation,who=account,room=currentScene(),version=++readVersion;
    try{
      const data=await root.BoxAPI.request(readsOnline()?'/api/online-gifts':'/api/timed-events',{adoptProfile:false});
      if(!live(epoch,who,room)||version!==readVersion)return null;
      if(!accept(data)){if(!retry)return refresh({retry:true});readError='领取状态正在更新，请稍后刷新';report(readError,true);return null;}
      const hadError=!!readError;readError='';if(hadError&&sceneGift())render();report('');return data;
    }catch(error){if(live(epoch,who,room)&&version===readVersion){readError=error.message||'领取状态读取失败，请重试';report(readError,true);render();}return null;}
  }
  function receiptValid(data,nonce){
    const receipt=data?.receipt,event=data?.timedEvents?.events?.find(row=>row.id===ICE),day=data?.timedEvents?.day;
    if(!receipt?.id||receipt.requestId!==nonce||receipt.eventId!==ICE||!validDay(receipt.day)||!validDay(day)||receipt.day>day||receipt.scene!==ICE_SCENE||receipt.item?.id!=='12113'||receipt.item?.quantity!==200||!Number.isSafeInteger(receipt.claimedAt)||receipt.claimedAt<0)return false;
    const localTime=receipt.claimedAt+28800000,stamp=new Date(localTime),withinDay=localTime%86400000;
    if(!Number.isFinite(stamp.getTime())||stamp.toISOString().slice(0,10)!==receipt.day||withinDay<54000000||withinDay>=57600000)return false;
    if(receipt.day===day)return event?.claimed===true&&event.claim?.id===receipt.id&&event.claim?.requestId===nonce;
    return data.replayed===true;
  }
  async function claimIce(){
    if(busy||!layer||mode!=='ice'||!inContext()||!state)return false;
    const key=account+':'+ICE;let nonce=tickets.get(key);if(!nonce&&!canClaim())return false;if(!nonce){nonce=root.crypto.randomUUID();tickets.set(key,nonce);}
    const epoch=generation,who=account,room=currentScene();busy=true;readVersion++;const version=readVersion;render();report('正在等待服务器确认…');let reread=false;
    try{
      const data=await root.BoxAPI.request('/api/timed-events/claim',{method:'POST',body:{eventId:ICE,requestId:nonce},adoptProfile:false});
      if(!live(epoch,who,room)||version!==readVersion)return false;
      if(!receiptValid(data,nonce))throw Error('没有收到有效的冰弹领取回执，请重试');
      if(!accept(data)){tickets.delete(key);reread=true;report('已收到领取回执，正在核对背包…');return true;}
      tickets.delete(key);successReceipt={...data.receipt};render();report('');return true;
    }catch(error){if(live(epoch,who,room)&&version===readVersion){report(error.message||'尚未收到领取回执，请重试',true);const confirmedRejection=String(error.code||'').startsWith('TIMED_EVENT_');if(confirmedRejection)tickets.delete(key);reread=confirmedRejection&&error.code!=='TIMED_EVENT_REQUEST_CONFLICT';}return false;}
    finally{if(live(epoch,who,room)&&version===readVersion){busy=false;render();if(reread||changedWhileBusy){changedWhileBusy=false;await refresh();}schedulePoll();}}
  }
  function closeControl(){const exit=button('×','timed-close',close);exit.setAttribute('aria-label',sceneGift()?'关闭'+sceneGift().title:mode==='online'?'关闭在线礼包':'关闭冰弹领取');return exit;}
  function icon(index,className){const el=node('span','timed-gift-icon '+className);el.style.backgroundPosition=(index*25)+'% 50%';el.setAttribute('aria-hidden','true');return el;}
  function onlinePanel(){
    panel.className='timed-panel timed-online-panel';panel.append(closeControl(),node('h2','timed-online-title','每日报到领好礼'));
    const online=node('p','timed-online-note');online.append(node('span','','你今日已在线 '),node('strong','timed-online-minutes',state?Math.floor(state.onlineMs/60000):'—'),node('span','',' 分钟'));panel.append(online);
    const cards=node('div','timed-online-tiers');for(let i=0;i<3;i++){
      const tier=state?.tiers?.find(row=>row.id===TIER_IDS[i]);const card=node('div','timed-tier');card.dataset.tier=TIER_IDS[i];card.append(icon(i,'timed-coin-pile'));
      const remaining=node('p','timed-tier-remaining','剩余 ');const digits=node('span','timed-tier-clock',tier?timeText(tier.remainingMs):'--:--');digits.dataset.tier=TIER_IDS[i];remaining.append(digits);card.append(remaining);
      const claim=button('领取','timed-claim timed-tier-claim',()=>{});claim.disabled=true;claim.title=UNAVAILABLE;claim.setAttribute('aria-label','第'+(i+1)+'档在线礼包，暂未开放');card.append(claim);cards.append(card);if(i<2){const arrow=node('span','timed-tier-arrow','➜');arrow.setAttribute('aria-hidden','true');cards.append(arrow);}
    }panel.append(cards,node('p','timed-online-unavailable',UNAVAILABLE));
    const streak=node('p','timed-streak-note');streak.append(node('span','','你已连续登录 '),node('strong','timed-streak-days',state?state.streakDays:'—'),node('span','',' 天'));panel.append(streak);
    const daily=node('div','timed-daily-gifts');const today=node('div','timed-daily-card');today.append(icon(3,'timed-daily-present'),node('span','timed-daily-label','今日领取'));const courier=node('div','timed-daily-card');courier.append(icon(4,'timed-daily-present'),node('span','timed-daily-label','密使领取'));const arrow=node('span','timed-daily-arrow','➜');arrow.setAttribute('aria-hidden','true');daily.append(today,arrow,courier);panel.append(daily);
    const dayClaim=button('暂未开放','timed-claim timed-day-claim',()=>{});dayClaim.disabled=true;dayClaim.title=UNAVAILABLE;dayClaim.setAttribute('aria-label','连续登录礼包，暂未开放');panel.append(dayClaim);
    panel.append(node('h3','timed-premium-title','续费\n特权卡'),node('h3','timed-more-title','更多礼包'));
    for(const [name,text]of [['timed-premium-status','暂未开放'],['timed-more-status','暂未开放']])panel.append(node('span',name,text));
  }
  function sceneGiftPanel(){
    const config=sceneGift();panel.className='timed-panel timed-scene-gift-panel timed-'+mode;
    panel.style.backgroundImage="url('/legacy/UI/scene-gifts/"+config.art+"')";
    panel.append(closeControl(),node('h2','timed-scene-gift-title',config.title));
    const note=node('p','timed-scene-gift-note',mode==='garage-gifts'?'连续进入车库天数越多，礼包就越好，每天都来领一下吧！':'连续进入农场，查看今日与明日礼包。');panel.append(note);
    const streak=node('p','timed-scene-gift-streak');streak.append(node('span','','连续进入'+config.place+' '),node('strong','timed-scene-gift-days','未知'),node('span','',' 天'));panel.append(streak);
    const pictures=node('div','timed-scene-gift-pictures');
    for(let index=0;index<4;index++){
      const picture=node('img','timed-scene-gift-picture timed-scene-gift-picture-'+index);picture.src='/legacy/UI/scene-gifts/'+(['ordinary-gift-today-v2.png','ordinary-gift-tomorrow-v2.png','star-gift-today-v1.png','star-gift-tomorrow-v1.png'][index]);picture.alt=(index<2?'普通':'另一档')+(index%2?'明日':'今日')+'礼包图示，奖励内容未知';pictures.append(picture);
      if(index>=2){const badge=node('img','timed-scene-gift-badge timed-scene-gift-badge-'+index);badge.src='/legacy/UI/scene-gifts/qualification-badge-native.png';badge.alt='录像另一档徽记，当前资格未知';pictures.append(badge);}
    }
    panel.append(pictures);
    // The existing endpoint authenticates the account and supplies server day.
    // It has no scene-entry streak, scene gift receipts, or qualification data.
    // Never copy onlineGifts.streakDays/claimed or the recording's 1/已领取.
    const groups=node('div','timed-scene-gift-groups');
    for(let group=0;group<2;group++){
      const card=node('section','timed-scene-gift-group');card.dataset.tier=String(group);
      card.setAttribute('aria-label',group?'另一档礼包，资格未知':'普通礼包');
      const labels=node('div','timed-scene-gift-labels');labels.append(node('span','','今日礼包'),node('span','','明日礼包'));card.append(labels);
      const claim=button('领取','timed-scene-gift-claim',()=>{});claim.disabled=true;claim.dataset.tier=String(group);claim.title='领取状态与奖励规则未知，暂未开放';claim.setAttribute('aria-label',(group?'另一档':'普通')+'礼包领取，暂未开放');card.append(claim,node('p','timed-scene-gift-claim-state','领取状态：未知'));groups.append(card);
    }
    panel.append(groups,node('p','timed-scene-gift-qualification','另一档资格：未知'),node('p','timed-scene-gift-boundary','奖励内容未知，领取暂未开放。'));
    const date=node('p','timed-scene-gift-date',state?'当前日期：'+state.day:'正在核对当前账号…');panel.append(date);
    if(readError){const retry=button('重新读取','timed-scene-gift-retry',()=>refresh());panel.append(retry);}
  }
  function icePictures(){const pictures=node('div','timed-item-transfer');const ice=node('span','timed-native-ice'),bag=node('span','timed-native-bag');ice.setAttribute('aria-hidden','true');bag.setAttribute('aria-hidden','true');const arrow=node('span','timed-item-arrow','→');arrow.setAttribute('aria-hidden','true');pictures.append(ice,arrow,bag);return pictures;}
  function icePanel(){
    const event=iceEvent();panel.className='timed-panel timed-ice-panel';panel.append(closeControl(),node('h2','timed-ice-title',successReceipt?'系统提示':'冰弹领取'),icePictures());
    if(successReceipt){
      const sameDay=successReceipt.day===state.day;panel.dataset.successDay=sameDay?'current':'previous';panel.append(node('p','timed-ice-message',sameDay?'获得冰弹200个，已放入背包中。':successReceipt.day+' 的冰弹领取已确认。'));
      if(!sameDay)panel.append(node('p','timed-replayed-day','这次回执属于此前日期，请查看今天的领取状态。'));
      const confirm=button('确定','timed-confirm',()=>{if(sameDay)close();else{successReceipt=null;render();refresh();}});confirm.id='timedIceConfirm';panel.append(confirm);return;
    }
    panel.append(node('p','timed-ice-message','每天15:00—16:00，免费领取冰弹200个。'));
    const hint=node('p','timed-ice-hint',event?.message||'正在读取领取状态…');hint.id='timedIceHint';panel.append(hint);
    const countdown=node('p','timed-ice-time','');countdown.id='timedIceCountdown';panel.append(countdown);
    const owned=node('p','timed-ice-owned',event?'背包中已有 '+integer(event.owned)+' 个冰弹':'');panel.append(owned);
    const retry=!!tickets.get(account+':'+ICE);const claim=button(busy?'确认中…':retry?'核对领取结果':event?.claimed?'今日已领取':'领取','timed-confirm',claimIce);claim.id='timedIceClaim';claim.disabled=busy||!state||(!retry&&!canClaim());panel.append(claim);updateClock();
  }
  function render(){if(!panel)return;const old=reportSnapshot();panel.replaceChildren();panel.dataset.mode=mode;if(sceneGift())sceneGiftPanel();else if(mode==='online')onlinePanel();else icePanel();statusNode=node('p','timed-status');statusNode.id='timedStatus';statusNode.setAttribute('role','status');panel.append(statusNode);if(readError)report(readError,true);else if(old.text)report(old.text,old.error);updateClock();}
  function reportSnapshot(){return {text:statusNode?.textContent||'',error:statusNode?.dataset.error==='true'};}
  function updateClock(){
    if(!layer||!state||sceneGift())return;
    if(mode==='online'){
      /* Lease-backed online duration is never advanced using the browser clock. */
      for(const digits of layer.querySelectorAll('.timed-tier-clock')){const tier=state.tiers.find(row=>row.id===digits.dataset.tier);digits.textContent=timeText(tier?.remainingMs);}
    }else if(!successReceipt){
      const event=iceEvent(),countdown=$('#timedIceCountdown'),claim=$('#timedIceClaim');if(!event)return;
      const time=serverNow();if(countdown)countdown.textContent=time<event.windowStart?'距开始 '+timeText(event.windowStart-time):time<event.windowEnd?'距结束 '+timeText(event.windowEnd-time):'今日领取时段已结束';
      if(claim)claim.disabled=busy||(!tickets.has(account+':'+ICE)&&!canClaim());
    }
  }
  function closeOtherPanels(){for(const name of ['BoxOath','BoxFarmGuide','BoxFarmDelivery','BoxHome','BoxFarm','BoxProfessions','BoxTheater','BoxMining','BoxGarageGrowth','BoxCompanions'])root[name]?.close?.();}
  async function open(kind='online'){
    if(!initialized)init();if(!account||actor()!==account)return false;if(kind==='ice'&&currentScene()!==ICE_SCENE)return false;if(SCENE_GIFTS[kind]&&currentScene()!==SCENE_GIFTS[kind].scene)return false;
    root.BoxGame?.stop?.();closeOtherPanels();if(layer)close();mode=SCENE_GIFTS[kind]?kind:kind==='ice'?'ice':'online';generation++;readVersion++;focusBefore=document.activeElement;scene=currentScene();
    layer=node('section','timed-layer');layer.id='timedEventsLayer';layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');layer.setAttribute('aria-label',sceneGift()?.title|| (mode==='online'?'在线礼包':'冰弹领取'));for(const eventName of ['pointerdown','click'])layer.addEventListener(eventName,event=>event.stopPropagation());layer.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}});
    panel=node('div','timed-panel');panel.tabIndex=-1;layer.append(panel);($('#mapContainer')||document.body).append(layer);render();panel.focus({preventScroll:true});clockTimer=setInterval(updateClock,1000);await refresh();if(layer)schedulePoll();return !!layer;
  }
  function sceneChanged(id){const next=String(id||currentScene());if(layer&&next!==scene)close();scene=next;}
  function handleHotspot(id){if(['garage-gifts','garageGift','garageDailyGift'].includes(String(id))&&currentScene()==='garage'){open('garage-gifts');return true;}if(['farm-gifts','farmGift','farmDailyGift'].includes(String(id))&&currentScene()==='farm'){open('farm-gifts');return true;}if(['online-gifts','dailyGift','gift'].includes(String(id))){open('online');return true;}if(['ice-daily','ice-200','dailyIce','12113'].includes(String(id))&&currentScene()===ICE_SCENE){open('ice');return true;}return false;}
  function init(options={}){profile=options.profile||currentProfile();const next=String(profile?.account||'');if(account&&account!==next){close();tickets.clear();}account=next;scene=String(root.BoxScenes?.current||profile?.scene||'');lastInventory=bagSignature(profile);initialized=!!account;return initialized;}
  root.addEventListener('box:profile',event=>{const value=event.detail||currentProfile();if(!value)return;const next=String(value.account||'');if(next!==account){close();tickets.clear();profile=value;account=next;scene=String(root.BoxScenes?.current||value.scene||'');lastInventory=bagSignature(value);initialized=!!next;return;}profile=value;const signature=bagSignature(value);if(lastInventory!==signature){lastInventory=signature;if(layer&&mode==='ice')scheduleRefresh();}});
  root.addEventListener('box:scenechanged',event=>sceneChanged(event.detail?.id));
  root.addEventListener('box:timed-event-changed',()=>scheduleRefresh());
  root.addEventListener('pagehide',()=>{close();tickets.clear();initialized=false;});
  root.BoxTimedEvents={init,open,openOnline:()=>open('online'),openIce:()=>open('ice'),openGarageGifts:()=>open('garage-gifts'),openFarmGifts:()=>open('farm-gifts'),close,refresh,sceneChanged,handleHotspot,get visible(){return !!layer;},get mode(){return mode;},get initialized(){return initialized;}};
})(window);
