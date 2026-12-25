/* Online rewards, independent farm / garage entry calendars and daily desert ice. */
(function(root){
  'use strict';
  const ICE='local-desert-ice-daily',ICE_SCENE='6';
  const TIER_IDS=['local-online-gift-1','local-online-gift-2','local-online-gift-3'];
  const SCENE_GIFTS={
    'spirit-gifts':{scene:'spiritRoom',place:'精灵小屋',title:'精灵小屋每日礼包'},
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
  const readsOnline=()=>mode==='online';
  const inContext=()=>!!account&&actor()===account&&(mode==='ice'?currentScene()===ICE_SCENE:!sceneGift()||currentScene()===sceneGift().scene);
  const live=(epoch,who,room)=>!!layer&&generation===epoch&&account===who&&actor()===who&&currentScene()===room&&inContext();
  const bagSignature=p=>JSON.stringify(p?.inventory?.items||[]);
  function node(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=String(text);return el;}
  function button(text,className,fn){const el=node('button',className,text);el.type='button';el.dataset.focusKey=className+'|'+text;el.addEventListener('click',event=>{event.stopPropagation();if(!el.disabled&&el.isConnected)fn();});return el;}
  function report(text,error=false){if(!statusNode)return;statusNode.textContent=String(text||'');statusNode.hidden=!text;statusNode.dataset.error=String(error);}
  function close(){augustOpen=false;augustAsk=null;guide=null;generation++;readVersion++;clearTimeout(pollTimer);clearTimeout(refreshTimer);clearInterval(clockTimer);pollTimer=refreshTimer=clockTimer=0;layer?.remove();layer=panel=statusNode=null;state=null;busy=false;changedWhileBusy=false;successReceipt=null;readError='';lastDay='';const focus=focusBefore;focusBefore=null;if(focus?.isConnected)focus.focus({preventScroll:true});}
  function timeText(ms){if(ms===null||ms===undefined||!Number.isFinite(ms))return '--:--';const seconds=Math.max(0,Math.ceil(ms/1000));return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');}
  function iceEvent(){return state?.events?.find(row=>row.id===ICE)||null;}
  function canClaim(){const event=iceEvent();return mode==='ice'&&!!event&&event.canClaim===true&&event.claimed===false&&event.active===true&&event.inScene===true&&currentScene()===ICE_SCENE&&serverNow()<event.windowEnd&&serverNow()>=event.windowStart;}
  function schedulePoll(){clearTimeout(pollTimer);if(layer)pollTimer=setTimeout(async()=>{pollTimer=0;if(layer&&!busy)await refresh();if(layer)schedulePoll();},mode!=='ice'?15000:10000);}
  function scheduleRefresh(){if(!layer)return;if(busy){changedWhileBusy=true;return;}readVersion++;clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>{refreshTimer=0;if(layer&&!busy)refresh();},100);}
  const DAILY='local-daily-login',PRIZES=[200,500,1000],MINUTES=[10,30,60];
  function validReward(id,reward){
    if(id===DAILY)return reward?.seed?.id==='22000022'&&reward.seed.quantity===2&&reward.item?.id==='60040001'&&reward.item.quantity===1;
    return TIER_IDS.includes(id)&&reward?.coins===PRIZES[TIER_IDS.indexOf(id)];
  }
  function checkOnline(next){
    if(!Number.isSafeInteger(next.onlineMs)||next.onlineMs<0||next.onlineMs>86400000||!Number.isInteger(next.streakDays)||next.streakDays<0)throw Error('在线时长暂时无法读取');
    const invalid=()=>{throw Error('在线礼包状态暂时无法读取');};
    if(next.sceneGifts!==undefined)for(const {scene} of Object.values(SCENE_GIFTS)){
      const gift=next.sceneGifts?.[scene];
      if(!Number.isSafeInteger(gift?.streakDays)||gift.streakDays<0||typeof gift.claimed!=='boolean'||
         gift.claimed&&!gift.streakDays)invalid();
    }
    if(!Array.isArray(next.tiers)||next.tiers.length!==3||next.daily?.id!==DAILY||next.rules?.rewardsAvailable!==true||next.rules.signInRewardsAvailable!==true)invalid();
    for(const [i,id] of [...TIER_IDS,DAILY].entries()){
      const row=id===DAILY?next.daily:next.tiers.find(tier=>tier?.id===id);
      const required=(MINUTES[i]||0)*60000,interval=id===DAILY?0:required-(MINUTES[i-1]||0)*60000;
      const reached=next.streakDays>0&&next.onlineMs>=required;
      if(!row||!validReward(id,row.reward)||row.requiredOnlineMs!==required||row.intervalMs!==interval||
        row.remainingMs!==Math.min(interval,Math.max(0,required-next.onlineMs))||row.reached!==reached||
        row.claimed!==(typeof row.claimId==='string'&&!!row.claimId)||row.claimed&&!reached||
        row.canClaim!==(reached&&!row.claimed)||row.status!==(row.claimed?'claimed':reached?'available':'waiting'))invalid();
    }
  }
  function checkIce(next){
    if(!Array.isArray(next.events))throw Error('冰弹领取状态暂时无法读取');const event=next.events.find(row=>row.id===ICE);
    if(!event||event.scene!==ICE_SCENE||event.item?.id!=='12113'||event.item?.quantity!==200||event.cost!==0||!Number.isFinite(event.windowStart)||!Number.isFinite(event.windowEnd)||event.windowStart>=event.windowEnd)throw Error('冰弹领取状态暂时无法读取');
    return true;
  }
  const prizes={
    '22000001':['棉花种子','life/episode2/seed-ordinary-cotton-v1.png'],
    '22000005':['苹果种子','life/market/ordinary-apple.svg'],
    '22000022':['爱心泡泡种子','life/episode2/seed-ordinary-heartbubble-v1.png'],
    spring:['蓝泉水','UI/spirit-learning/spring-v1.svg'],leaf:['青草露','UI/spirit-learning/leaf-v1.svg'],
    berry:['草莓味胶囊','UI/spirit-learning/berry-v1.svg'],vitality:['精灵活力瓶','UI/spirit-learning/pink-bottle-native-v1.png'],
    energy:['能量','UI/garage/lessons/energy.svg'],wrenches:['扳手','UI/garage/lessons/wrench.svg']
  };
  const sceneOwner=()=>String(root.BoxSocial?.ownerForScene?.(currentScene())||account);
  const ownScene=()=>sceneOwner()===account;
  const sceneUrl=()=>'/api/'+(sceneGift().scene==='spiritRoom'?'spirits':sceneGift().scene)+'/gifts';
  function validPrize(items,room,days,premium=false,legacyCar=false){
    if(room==='garage'){
      const count=legacyCar?1:Math.max(1,Math.min(3,days));
      return Array.isArray(items)&&items.length===2&&items[0]?.id==='energy'&&items[0].quantity===(premium?1000:500)&&
        items[1]?.id==='wrenches'&&items[1].quantity===(premium?count+1:count);
    }
    if(room==='spiritRoom'){
      const plan=premium?[['berry',1],...(days>=2?[['vitality',1]]:[])]:
        [['spring',days>=3?2:1],...(days>=2?[['leaf',1]]:[])];
      return Array.isArray(items)&&items.length===plan.length&&plan.every(([id,n],i)=>items[i]?.id===id&&items[i].quantity===n);
    }
    if(premium)return room==='farm'&&Array.isArray(items)&&items.length===1&&
      items[0]?.id==='22000022'&&items[0].quantity===Math.max(1,Math.min(3,days));
    const plan=days>=2?[['22000001',2],['22000005',2]]:[['22000001',2]];
    return Array.isArray(items)&&items.length===plan.length&&plan.every(([id,n],i)=>items[i]?.id===id&&items[i]?.quantity===n);
  }
  const dayAt=time=>Number.isSafeInteger(time)&&time>=0&&time<=253402271999999?new Date(time+28800000).toISOString().slice(0,10):'';
  function checkBoard(next,data){
    const {scene:room,streakDays:days,claimed,claimId,inScene,canClaim,revision}=next,p=data.profile;
    const oldCar=room==='garage'&&next.envoy===undefined;
    const pastCar=room==='garage'&&claimed&&days>1&&next.today?.[1]?.quantity===1;
    if(room!==sceneGift().scene||dayAt(data.serverTime)!==next.day||!Number.isSafeInteger(days)||days<0||
       inScene!==(p.scene===room&&(p.visitOwner===p.account||room!=='spiritRoom'&&!p.visitOwner))||
       (claimId!==null&&(typeof claimId!=='string'||!claimId))||claimed!==!!claimId||(claimed&&!days)||
       revision!==(claimed?2:days?1:0)||canClaim!==!!(days&&inScene&&!claimed)||
       !validPrize(next.today,room,days,false,oldCar||pastCar)||!validPrize(next.tomorrow,room,days+1,false,oldCar))
      throw Error('请重新读取场景礼包');
    const gift=next.envoy;
    if(gift===undefined&&room!=='spiritRoom')return; // Older ordinary boards may have no second tier.
    if(!gift||gift.expiresAt!==null&&(!Number.isSafeInteger(gift.expiresAt)||gift.expiresAt<=data.serverTime)||
       gift.claimId!==null&&(!gift.claimId||typeof gift.claimId!=='string'||gift.claimId===claimId)||
       gift.claimed!==!!gift.claimId||gift.claimed&&!days||
       gift.canClaim!==!!(days&&inScene&&gift.expiresAt!==null&&!gift.claimed)||
       !validPrize(gift.today,room,days,true)||!validPrize(gift.tomorrow,room,days+1,true))
      throw Error('请重新读取密使礼包');
  }
  function sceneAck(data,nonce,day,room,days,premium){
    const r=data?.receipt,g=data?.sceneGifts,row=premium?g?.envoy:g;
    const oldCar=room==='garage'&&!premium&&(!g?.envoy||data.replayed===true&&r?.items?.[1]?.quantity===1);
    return !!r?.id&&r.requestId===nonce&&r.day===day&&r.scene===room&&dayAt(r.claimedAt)===day&&
      r.tier===(premium?'envoy':undefined)&&
      (!(premium||room==='spiritRoom')||r.server===currentProfile()?.server)&&
      r.claimedAt<=data.serverTime&&validPrize(r.items,room,days,premium,oldCar)&&
      (room!=='garage'||g?.day!==day||r.items[1].quantity===row?.today?.[1]?.quantity)&&
      (g?.day===day?g.streakDays===days&&row?.claimId===r.id&&row.claimed===true:g?.day>day&&data.replayed===true);
  }
  const sceneKey=premium=>ticketKey(premium?mode+'-envoy':mode);
  async function claimBoard(premium=false){
    const row=premium?state?.envoy:state;
    if(!sceneGift()||busy||readError||!layer||!inContext()||!ownScene()||!row?.canClaim)return false;
    if(dayAt(Math.floor(serverNow()))!==state.day||premium&&serverNow()>=row.expiresAt)return refresh();
    const key=sceneKey(premium),day=state.day,days=state.streakDays;
    const nonce=tickets.get(key)||root.crypto.randomUUID();tickets.set(key,nonce);
    const epoch=generation,who=account,room=currentScene(),version=++readVersion;
    busy=true;render();report('正在核对礼包…');let reread=false,fly=null;
    try{
      const body={day,requestId:nonce,...(premium?{tier:'envoy'}:{}),
        ...(premium||room==='spiritRoom'?{server:currentProfile().server}:{})};
      const data=await root.BoxAPI.request(sceneUrl()+'/claim',{method:'POST',body,adoptProfile:false});
      if(!live(epoch,who,room)||version!==readVersion||!ownScene())return false;
      if(!sceneAck(data,nonce,day,room,days,premium))throw Error('还没核对到这份礼包，请重试');
      const adopted=accept(data);tickets.delete(key);
      if(room==='farm')root.BoxFarm?.refresh?.();else if(room==='garage')root.BoxGarageGrowth?.refresh?.();
      if(!adopted){reread=true;report('正在核对领取结果…');}
      else if(day===state.day){report('');fly=data.receipt.items;}
      else report(day+' 的礼包已经到账');
      return true;
    }catch(error){
      if(live(epoch,who,room)&&version===readVersion){
        if(error.code){tickets.delete(key);reread=['SCENE_GIFT_ENTRY','SCENE_GIFT_NEW_DAY','SCENE_GIFT_CLAIMED','SCENE_GIFT_CONFLICT','SCENE_GIFT_ENVOY'].includes(error.code);}
        report(error.message||'还没核对到这份礼包，请重试',true);
      }
      return false;
    }finally{
      if(live(epoch,who,room)&&version===readVersion){
        busy=false;render();if(fly)flyRewards(fly);
        if(reread||changedWhileBusy){changedWhileBusy=false;await refresh();}schedulePoll();
      }
    }
  }
  function prizeIcon(item){
    const img=node('img','timed-prize-icon');img.src='/legacy/'+prizes[item.id][1];img.alt=prizes[item.id][0];return img;
  }
  function flyRewards(items){
    const burst=node('div','timed-board-burst');burst.setAttribute('role','status');
    for(const item of items){
      const line=node('div','timed-board-plus');line.append(prizeIcon(item),node('strong','','+'+item.quantity));burst.append(line);
    }
    burst.addEventListener('animationend',e=>{if(e.target===burst.lastElementChild)burst.remove();});panel.append(burst);
  }
  function prizePeek(pictures,index,picture){
    const row=index>=2?state.envoy:state,next=index%2===1;
    const items=next?row.tomorrow:row.today,days=Math.max(1,state.streakDays+index%2);
    const peek=button('','timed-board-peek timed-scene-gift-picture-'+index,()=>{peek.focus();});
    peek.dataset.focusKey='gift-preview-'+index;
    peek.setAttribute('aria-label',(index>=2?'密使':'')+(next?'明日':'今日')+'礼包：'+items.map(p=>prizes[p.id][0]+'×'+p.quantity).join('，'));
    const tip=node('span','timed-board-tip');
    tip.append(node('b','',index>=2?'密使 · 连进'+sceneGift().place+'第 '+days+' 天':'连续进入'+sceneGift().place+' '+days+' 天可领取'));
    for(const item of items){
      const label=node('span','timed-board-prize');label.append(prizeIcon(item),node('span','',prizes[item.id][0]+' ×'+item.quantity));tip.append(label);
    }
    picture.alt='';peek.append(tip);pictures.append(peek);
  }
  function accept(data){
    const next=sceneGift()?data?.sceneGifts:readsOnline()?data?.onlineGifts:data?.timedEvents,latest=currentProfile();
    if(!next||!data.profile||String(data.profile.account)!==account||data.profile.server!==latest?.server||!Number.isFinite(data.serverTime)||!validDay(next.day)||next.timezone!=='Asia/Shanghai')throw Error('当前账号的领取状态暂时无法读取');
    if(sceneGift())checkBoard(next,data);else if(readsOnline()){
      checkOnline(next);
      if(next.sceneGifts&&dayAt(data.serverTime)!==next.day)throw Error('请重新核对今天的礼包。');
      if(state?.day===next.day&&state.sceneGifts){
        for(const {scene} of Object.values(SCENE_GIFTS)){
          const old=state.sceneGifts[scene],gift=next.sceneGifts?.[scene];
          if(!gift||old.claimed&&!gift.claimed||old.streakDays&&old.streakDays!==gift.streakDays)
            throw Error('请重新核对今天的礼包。');
        }
      }
      if((next.august||augustOpen)&&!augustBoard(next.august,next,data.serverTime))throw Error('八一登录日历暂时无法核对。');
    }else checkIce(next);
    if(Number.isInteger(latest?.revision)&&Number.isInteger(data.profile.revision)&&data.profile.revision<latest.revision)return false;
    if(mode!=='ice'&&state?.day===next.day&&Number.isInteger(state.revision)&&Number.isInteger(next.revision)&&next.revision<state.revision)return false;
    if(lastDay&&next.day<lastDay)return false;
    if(sceneGift()&&state?.day===next.day&&(data.serverTime<clockServer||
       state.claimId&&state.claimId!==next.claimId||state.envoy&&(!next.envoy||
       state.envoy.claimId&&state.envoy.claimId!==next.envoy.claimId)))return false;
    // Do not replace a button between touch-down and click just because
    // the next server tick changed the timer. A real state change redraws.
    const sameAugust=JSON.stringify(state?.august)===JSON.stringify(next.august);
    if(augustOpen&&!sameAugust)augustAsk=null;
    const sameRooms=JSON.stringify(state?.sceneGifts)===JSON.stringify(next.sceneGifts);
    const keepControls=readsOnline()&&sameRooms&&sameAugust&&!busy&&state?.day===next.day&&state.streakDays===next.streakDays&&
      [...TIER_IDS,DAILY].every(id=>giftRow(state,id).status===giftRow(next,id).status);
    state=next;lastDay=next.day;clockServer=data.serverTime;clockLocal=clock();lastInventory=bagSignature(data.profile);
    if(guide?.progress)guide.progress.textContent=roomMessage(guide.item);
    if(sceneGift()&&state.claimed)tickets.delete(sceneKey(false));
    if(sceneGift()&&state.envoy?.claimed)tickets.delete(sceneKey(true));
    profile=root.BoxAPI.adopt?.(data.profile)||currentProfile()||data.profile;
    if(keepControls&&panel){
      if(!augustOpen)panel.querySelector('.timed-online-minutes').textContent=Math.floor(next.onlineMs/60000);
      updateClock();
    }else render();
    return true;
  }
  async function refresh({retry=false}={}){
    if(!layer||busy||!inContext())return null;const epoch=generation,who=account,room=currentScene(),version=++readVersion;
    try{
      if(sceneGift()&&root.BoxOnline?.ensureSceneProfile){
        const current=()=>live(epoch,who,room)&&version===readVersion;
        await root.BoxOnline.ensureSceneProfile({isCurrent:current,timeoutMs:5000});
        if(!current())return null;
      }
      const data=await root.BoxAPI.request(sceneGift()?sceneUrl():readsOnline()?'/api/online-gifts':'/api/timed-events',{adoptProfile:false});
      if(!live(epoch,who,room)||version!==readVersion)return null;
      const hadError=!!readError;readError='';
      if(!accept(data)){if(!retry)return refresh({retry:true});readError='领取状态正在更新，请稍后刷新';report(readError,true);render();return null;}
      if(hadError)render();report('');return data;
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
  function icon(index,className){
    const el=node('span','timed-gift-icon '+className);
    const cell=className==='timed-coin-pile'?166:className==='timed-daily-present'?218:0;
    if(cell){
      el.style.backgroundSize=(cell*5)+'px '+cell+'px';
      const [w,h,offsetY]=index<3?[106,80,-8]:[130,103,index===3?-10:9];
      el.style.backgroundPosition=(w/2-cell*(index+0.5))+'px '+((h-cell)/2+offsetY)+'px';
    }else el.style.backgroundPosition=(index*25)+'% 50%';
    el.setAttribute('aria-hidden','true');return el;
  }
  const giftRow=(gift,id)=>id===DAILY?gift?.daily:gift?.tiers?.find(t=>t.id===id);
  const ticketKey=id=>account+':'+state.day+':'+id;
  function giftReceiptValid(data,id,nonce,day){
    const receipt=data?.receipt,view=data?.onlineGifts,row=giftRow(view,id);
    if(!receipt?.id||receipt.requestId!==nonce||receipt.tierId!==id||receipt.day!==day||!validReward(id,receipt.reward)||
      !Number.isSafeInteger(receipt.claimedAt)||receipt.claimedAt<0||receipt.claimedAt>253402271999999||
      new Date(receipt.claimedAt+28800000).toISOString().slice(0,10)!==day)return false;
    return view?.day===day?row?.claimed===true&&row.claimId===receipt.id:data?.replayed===true&&view?.day>day;
  }
  async function claimGift(id){
    if(!layer||busy||mode!=='online'||!state||successReceipt||guide||!inContext()||readError)return false;
    const key=ticketKey(id),day=state.day;
    let nonce=tickets.get(key);if(!nonce&&!giftRow(state,id)?.canClaim)return false;
    if(!nonce){nonce=root.crypto.randomUUID();tickets.set(key,nonce);}
    const epoch=generation,who=account,room=currentScene(),version=++readVersion;
    busy=true;render();report('正在核对礼包…');let reread=false;
    try{
      const data=await root.BoxAPI.request('/api/online-gifts/claim',{method:'POST',body:{tierId:id,requestId:nonce,day},adoptProfile:false});
      if(!live(epoch,who,room)||version!==readVersion)return false;
      if(!giftReceiptValid(data,id,nonce,day))throw Error('还没核对到这份礼包，请重试');
      const adopted=accept(data);tickets.delete(key);report('');
      if(!adopted){reread=true;report('已收到领取回执，正在核对背包…');return true;}
      if(id===DAILY&&root.BoxFarm?.active)root.BoxFarm.refresh?.();
      successReceipt={...data.receipt,page:0};return true;
    }catch(error){
      if(live(epoch,who,room)&&version===readVersion){
        if(error.code){tickets.delete(key);reread=['ONLINE_GIFT_NEW_DAY','ONLINE_GIFT_CLAIMED','ONLINE_GIFT_NOT_READY'].includes(error.code);}
        report(error.message||'还没核对到这份礼包，请重试',true);
      }
      return false;
    }finally{
      if(live(epoch,who,room)&&version===readVersion){
        busy=false;render();if(reread||changedWhileBusy){changedWhileBusy=false;await refresh();}schedulePoll();
      }
    }
  }
  function giftButton(row,id,label,className){
    const retry=!!state&&tickets.has(ticketKey(id)),text=retry&&!busy?'核对领取':row?.claimed?'已领取':row?.canClaim?'领取':'等待';
    const claim=button(text,'timed-claim '+className,()=>claimGift(id));claim.dataset.focusKey=id;claim.dataset.status=retry?'available':row?.status||'waiting';
    claim.disabled=busy||!!successReceipt||!!readError||!row||!retry&&!row.canClaim;
    claim.setAttribute('aria-label',label+'，'+text);claim.title=label;return claim;
  }
  function giftPopup(){
    const {tierId,day,reward,page}=successReceipt,daily=tierId===DAILY,seed=daily&&page===0;
    const modal=node('div','timed-gift-overlay'),box=node('div','timed-gift-popup');
    box.setAttribute('role','alertdialog');box.setAttribute('aria-label','领取成功');
    const transfer=node('div','timed-item-transfer'),art=daily?node('span',seed?'timed-heart-seed':'timed-potion'):icon(TIER_IDS.indexOf(tierId),'timed-prize-coins');
    const dest=seed?'农场仓库':'背包',prize=seed?'爱心泡泡种子2个':daily?'中瓶药水1个':'盒币'+reward.coins+'个';
    transfer.append(art,node('span','timed-item-arrow','→'),node('span',seed?'timed-farm-stock':'timed-native-bag'));
    const confirm=button('确定','timed-confirm',()=>{
      if(seed){successReceipt.page++;render();return;}
      successReceipt=null;render();if(day!==state.day)refresh();
    });
    box.append(node('h2','timed-ice-title','系统提示'),transfer,node('p','timed-ice-message',(day===state.day?'':day+' ')+ '获得'+prize+'，已放入你的'+dest+'。'),confirm);
    modal.append(box);panel.append(modal);confirm.focus({preventScroll:true});
  }
  // 5068/109840 and 7k7k/176422: the right shelf leads to the farm and
  // nursery. Each gift stays on its own calendar and claim endpoint.
  const guides=[
    {id:'farm',place:'农场',caption:'农场',title:'农场好礼送不停',scene:'farm',art:'UI/gui/gift.png',
      detail:'到自己的农场领今日种子。连续进入两天，还能多领一份苹果种子。',action:'去农场'},
    {id:'nest',place:'精灵小屋',caption:'精灵',title:'精灵小屋每日礼包',scene:'spiritRoom',art:'map/spirit/seedBaby.png',
      detail:'回自己的精灵小屋领战斗药品。连续进小屋，明天还有好礼。',action:'去精灵小屋'},
    {id:'garage',place:'车库',caption:'车库',title:'小车礼包来蛋蛋',scene:'garage',art:'UI/scene-gifts/star-gift-today-v1.png',
      detail:'到自己的跑跑车库，普通首日领 500 能量和 1 把扳手。连续进车库，扳手更多！',action:'去车库'},
    {id:'newcomer',caption:'新蛋',title:'新蛋上路',art:'UI/scene-gifts/ordinary-gift-today-v2.png',
      detail:'到新手手册里，跟着指引看盒报、买东西、戴帽子。首次完成练习有好礼！',action:'翻开手册'},
    {id:'home',caption:'小家',title:'分享使者',scene:'home',art:'UI/bb_button/home.png',
      detail:'回到自家院子，点蓝色礼盒领取分享使者套装。已经领过？穿上它，去好友家交换礼物盒吧！',action:'回小家'},
    {id:'card',title:'密使特权卡',detail:'这是一张纪念卡，仅供欣赏。不能充值、续费或领取额外礼包。'}
  ];
  let guide=null,handoff=null;
  function hideGuide(){
    if(!guide)return;
    const {item,overlay}=guide;guide=null;overlay.remove();panel.inert=false;
    (panel.querySelector('[data-guide="'+item.id+'"]')||panel).focus({preventScroll:true});
  }
  function guideMessage(message){guide.hint.textContent=message;}
  function roomMessage(item){
    const gift=state?.sceneGifts?.[item.scene];
    if(!gift)return '';
    if(!gift.streakDays)return '今天还没进过自家的'+item.place;
    return '已连进 '+gift.streakDays+' 天 · 普通礼包'+(gift.claimed?'已领':'未领');
  }
  function followGuide(item){
    if(guide?.item!==item||busy||successReceipt||!inContext())return;
    const dest=item.scene,board=Object.keys(SCENE_GIFTS).find(key=>SCENE_GIFTS[key].scene===dest);
    if(!item.action)return;
    if(!dest){
      if(root.BoxGame?.mapPermission?.('home'))return guideMessage('请先回到岸上或离开客房，再翻开手册吧！');
      if(!root.BoxHandbook?.open)return guideMessage('手册还没准备好，请稍后再试。');
      close();root.BoxHandbook.open('newcomer');return;
    }
    const here=currentScene()===dest&&ownScene();
    if(!here){
      const denied=root.BoxGame?.mapPermission?.(dest);
      if(denied)return guideMessage(denied);
      if(root.BoxTravel?.active||!root.BoxSocial?.goHome)return guideMessage('现在还不能出发，请稍后再试。');
    }
    const ticket={dest,who:account,server:currentProfile()?.server};
    close();
    if(here){if(board)open(board);return;}
    // The scene loader closes panels again before committing. Only accept
    // this particular arrival, not a later visit or another player's room.
    handoff=ticket;
    const ok=root.BoxSocial.goHome({scene:dest,onReady(){
      if(handoff!==ticket)return;
      handoff=null;
      if(board&&!layer&&initialized&&ticket.who===actor()&&ticket.server===currentProfile()?.server&&
        currentScene()===dest&&ownScene())open(board);
    }});
    if(ok===false&&handoff===ticket){
      handoff=null;open('online');
      report('未能前往，请稍后重试。',true);
    }
  }
  function showGuide(item){
    if(guide||!layer||!readsOnline()||busy||successReceipt||!inContext())return;
    const overlay=node('div','timed-gift-overlay'),box=node('div','timed-gift-popup timed-guide');
    box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label',item.title);
    const hint=node('p','timed-guide-hint');hint.setAttribute('role','status');
    const back=button(item.action?'返回':'知道了','timed-confirm',hideGuide);
    const actions=node('div','timed-guide-actions');actions.append(back);
    if(item.action)actions.append(button(item.action,'timed-confirm',()=>followGuide(item)));
    box.append(node('h2','timed-ice-title',item.title),node('p','timed-guide-detail',item.detail),hint,actions);
    const progress=node('p','timed-room-progress',roomMessage(item));
    progress.setAttribute('role','status');box.append(progress);
    overlay.append(box);panel.inert=true;
    // Keep this dialog and its focus intact during the 15-second poll.
    guide={item,hint,overlay,progress};layer.append(overlay);back.focus({preventScroll:true});
  }
  function sideShelves(){
    panel.append(node('h3','timed-premium-title','密使\n特权卡'),node('h3','timed-more-title','更多礼包'));
    const shelf=node('div','timed-more');shelf.setAttribute('role','group');shelf.setAttribute('aria-label','更多礼包');
    for(const item of guides){
      const card=item.id==='card',entry=button('',card?'timed-premium':'timed-shortcut',()=>showGuide(item));
      entry.dataset.guide=entry.dataset.focusKey=item.id;entry.disabled=busy||!!successReceipt;
      entry.title=item.title;entry.setAttribute('aria-label',item.title+'说明');
      if(card){
        entry.append(node('span','','7★7'));panel.append(entry);
      }else{
        const img=node('img');img.alt='';img.draggable=false;img.src='/legacy/'+item.art;
        entry.append(img,node('span','',item.caption));shelf.append(entry);
        const progress=roomMessage(item);
        if(progress){
          entry.title=item.title+' · '+progress;
          entry.setAttribute('aria-description',progress);
          if(state.sceneGifts[item.scene].claimed)entry.dataset.claimed='1';
        }
      }
    }
    panel.append(shelf);
  }
  function onKey(event){
    if(event.key==='Escape'){
      event.preventDefault();event.stopPropagation();if(guide)hideGuide();else if(augustOpen&&augustAsk){augustAsk=null;render();}else if(augustOpen)augustBack();else close();return;
    }
    if(event.key!=='Tab')return;
    const scope=guide?.overlay||panel.querySelector('.timed-gift-popup')||panel;
    const buttons=[...scope.querySelectorAll('button')].filter(el=>!el.disabled&&!el.hidden);
    if(!buttons.length)return;
    const index=buttons.indexOf(document.activeElement);
    if(index<0||index===(event.shiftKey?0:buttons.length-1)){
      event.preventDefault();(event.shiftKey?buttons.at(-1):buttons[0]).focus({preventScroll:true});
    }
  }
  let augustOpen=false,augustAsk=null;
  const augustPrizes=[
    ['guard','60040002','小瓶药水',19,'UI/item/small-potion.svg','隐卫行囊 · 恢复 3 点精力'],
    ['farm','speed-1h','快速菠菠生长剂',29,'life/supplies/speed-1h.svg','农具仓库 · 对应快速超级生长剂，缩短 1 小时'],
    ['spirit','summerNutrition','小型营养药剂',79,'UI/spirit-learning/summerNutrition.svg','精灵背包 · 恢复 30 HP 和 15 MP']
  ];
  const augustPrize=n=>augustPrizes[n<3?0:n<6?1:2];
  const isPrize=(p,n)=>{
    const [kind,id,name,value]=augustPrize(n);
    return p?.id===id&&p.kind===kind&&p.name===name&&p.value===value&&p.quantity===1;
  };
  function augustClaim(r,g,time){
    return r&&r.action==='claim'&&r.account===account&&r.start===g.start&&Number.isSafeInteger(r.at)&&
      r.at>=g.start&&r.at<g.end&&r.at<=time&&dayAt(r.at)===r.day&&Number.isInteger(r.streak)&&
      r.streak>=1&&r.streak<=1+Math.floor((r.at-r.start)/86400000)&&isPrize(r.prize,r.streak)&&
      typeof r.id==='string'&&r.id&&typeof r.requestId==='string'&&r.requestId&&Number.isSafeInteger(r.stock)&&r.stock>0;
  }
  function augustBoard(g,next,time){
    const day=86400000,bj=8*3600000,today=Math.floor((time+bj)/day)*day-bj;
    if(!g||g.day!==next.day||g.day!==dayAt(time)||g.account!==account||g.present!==(next.streakDays>0)||
       !Array.isArray(g.rewards)||g.rewards.length!==7||g.rewards.some((p,i)=>!isPrize(p,i+1))||
       !Array.isArray(g.records)||g.records.length>7||new Set(g.records.map(r=>r?.day)).size!==g.records.length)return false;
    if(g.mode==='ready')return g.start===null&&g.end===null&&g.slot===0&&g.streak===0&&!g.claimed&&!g.records.length;
    if(!Number.isSafeInteger(g.start)||g.start<0||(g.start+bj)%day!==0||g.end!==g.start+7*day||
       g.records.some(r=>!augustClaim(r,g,time)))return false;
    const todayClaim=g.records.find(r=>r.day===next.day);
    if(g.claimed!==!!todayClaim||todayClaim&&todayClaim.streak!==g.streak)return false;
    if(g.mode==='closed')return today>=g.end&&g.slot===0&&g.streak===0;
    return (g.mode==='replay'||g.mode==='original'&&dayAt(g.start).endsWith('-07-26'))&&
      g.slot===1+(today-g.start)/day&&g.slot>=1&&g.slot<=7&&g.streak===Math.min(g.slot,next.streakDays);
  }
  function augustVerified(data,body){
    const {receipt:r,onlineGifts:next,serverTime:time,replayed}=data||{},g=next?.august;
    if(!r||!augustBoard(g,next,time)||typeof replayed!=='boolean'||r.account!==account||r.server!==body.server||
       r.action!==body.action||r.requestId!==body.requestId||r.day!==body.day||r.streak!==body.streak||
       !r.id||r.start!==g.start||r.at>time||dayAt(r.at)!==r.day)return false;
    if(r.action==='start')return dayAt(r.start)===r.day&&!r.prize;
    const saved=g.records.find(v=>v.id===r.id);
    return saved&&r.start===body.start&&augustClaim(r,g,time)&&
      ['requestId','day','server','streak','at','stock'].every(k=>r[k]===saved[k]);
  }
  function augustBack(){
    if(busy)return;
    augustAsk=null;augustOpen=false;report('');render();
    panel.querySelector('.august-entry')?.focus();
  }
  async function augustSubmit(body){
    if(!layer||!augustOpen||busy||!readsOnline()||!state||!inContext()||readError)return;
    const epoch=generation,who=account,room=currentScene(),version=++readVersion;
    const key=ticketKey('august');
    tickets.set(key,body);busy=true;augustAsk=null;render();report('正在核对八一日历…');
    let reread=false;
    try{
      const data=await root.BoxAPI.request('/api/online-gifts/august',{method:'POST',body,adoptProfile:false});
      if(!live(epoch,who,room)||version!==readVersion)return;
      if(!augustVerified(data,body))throw Error('还没核对到记录，请重试。');
      const adopted=accept(data);tickets.delete(key);report('');
      if(!adopted)reread=true;
    }catch(e){
      if(live(epoch,who,room)&&version===readVersion){
        if(e.code&&e.status&&e.status<500&&![408,429].includes(e.status)){tickets.delete(key);reread=true;}
        report(e.message||'请重新核对原来的领取记录。',true);
      }
    }finally{
      if(live(epoch,who,room)&&version===readVersion){
        busy=false;render();
        if(reread||changedWhileBusy){changedWhileBusy=false;await refresh();}
        schedulePoll();
      }
    }
  }
  function augustPanel(){
    const g=state.august,ready=g.mode==='ready',ended=g.mode==='closed',key=ticketKey('august');
    const short=t=>dayAt(t).slice(5).replace('-',' 月 ')+' 日';
    const pending=tickets.get(key),today=g.records.find(r=>r.day===g.day);
    const item=augustPrize(g.streak),ask=augustAsk;
    panel.className='timed-panel august-panel';
    panel.append(closeControl(),node('h2','','八一登录好礼'),
      node('p','august-dates',ready?'7 月 26 日至 8 月 1 日 · 连续登录七天，每天领一件':
        (ended?'本场已结束':g.mode==='original'?'八一活动':'个人重温')+'　'+short(g.start)+' 至 '+short(g.end-1)));
    const track=node('div','august-track');
    g.rewards.forEach((row,i)=>{
      const tile=node('div','august-day'),img=node('img');
      tile.dataset.today=String(i+1===g.streak);img.src=augustPrize(i+1)[4];img.alt='';img.draggable=false;
      tile.append(node('b','','连登 '+(i+1)+' 天'),img,node('strong','',row.name),node('small','',row.value+' 盒晶'));
      track.append(tile);
    });
    const history=node('div','august-records');
    history.setAttribute('aria-label','本次活动的七天领取记录');
    for(let n=0;n<7;n++){
      const t=g.start===null?null:g.start+n*86400000;
      const claimed=t!==null&&g.records.find(r=>r.day===dayAt(t));
      const slot=node('div',claimed?'received':n+1===g.slot?'current':'');
      slot.append(node('b','',t===null?'第 '+(n+1)+' 日':dayAt(t).slice(5).replace('-','/')),
        node('span','',claimed?['药水','生长剂','营养剂'][augustPrizes.indexOf(augustPrize(claimed.streak))]:
          n+1===g.slot?'今日':ended||n+1<g.slot?'未领取':'—'));
      if(claimed)slot.title=claimed.prize.name+' × 1';
      history.append(slot);
    }
    const card=node('div','august-card'),actions=node('div','august-actions');
    const act=(text,fn,alt=false)=>{
      const b=button(text,alt?'august-quiet':'august-go',fn);b.disabled=busy;actions.append(b);return b;
    };
    const status=(heading,hint)=>card.append(node('strong','',heading),node('span','',hint));
    if(readError){
      status('日历尚未核对','请刷新后再领取。');act('重新读取',()=>refresh());
    }else if(pending){
      status('正在核对原记录','重试会沿用上次单号。');act('核对原单',()=>augustSubmit(pending));
    }else if(ask){
      status(ready?'从今天起重温七天？':'确认领取'+item[2]+' × 1？',ready?'每人可参加一场，按北京时间零点换日。':item[5]);
      act('再想想',()=>{augustAsk=null;render();},true);
      act(ready?'确定开始':'确认领取',()=>augustSubmit(ask));
    }else if(ended){
      status('这场活动共领了 '+g.records.length+' 份','已领取的道具会保留在各自的背包和仓库里。');
    }else if(!g.present){
      status('等待站台连接','进入游戏并连上站台后，在这里核对今天的登录。');act('刷新登录',()=>refresh());
    }else if(today){
      status('今天已领到'+today.prize.name+' × 1',item[5]);
    }else{
      status(ready?'重温七天登录活动':'已连续登录 '+g.streak+' 天 · '+item[2]+' × 1',
        ready?'确认后才开始。每天回来登录，记得手动领礼物。':item[5]);
      act(ready?'开始七天重温':'免费领取',()=>{
        augustAsk={action:ready?'start':'claim',requestId:root.crypto.randomUUID(),day:g.day,
          start:g.start,streak:g.streak,server:currentProfile().server,confirmed:true};
        render();
      });
    }
    if(!ask)act('返回每日礼包',augustBack,true);
    panel.append(track,history,card,actions,node('p','august-rule','标价仅供参考，领取免费 · 本地重温按连续登录计，漏领不影响天数，缺席后从一天重算'),
      node('small','august-source','一小时生长剂对应、药效及重温安排为本地规则'));
  }
  function onlinePanel(){
    if(augustOpen&&state?.august){augustPanel();return;}
    panel.className='timed-panel timed-online-panel';panel.append(closeControl(),node('h2','timed-online-title','每日报到领好礼'));
    const online=node('p','timed-online-note');online.append(node('span','','你今日已在线 '),node('strong','timed-online-minutes',state?Math.floor(state.onlineMs/60000):'—'),node('span','',' 分钟'));panel.append(online);
    const cards=node('div','timed-online-tiers');
    for(let i=0;i<3;i++){
      const id=TIER_IDS[i],tier=giftRow(state,id),card=node('div','timed-tier'),art=icon(i,'timed-coin-pile');
      card.dataset.tier=id;card.title=MINUTES[i]+' 分钟 · '+PRIZES[i]+' 盒币';art.append(node('span','timed-amount',PRIZES[i]+' 盒币'));card.append(art);
      const remaining=node('p','timed-tier-remaining','剩余 ');const digits=node('span','timed-tier-clock',tier?timeText(tier.remainingMs):'--:--');digits.dataset.tier=id;remaining.append(digits);card.append(remaining);
      card.append(giftButton(tier,id,'第'+(i+1)+'档在线礼包，'+PRIZES[i]+'盒币','timed-tier-claim'));cards.append(card);
      if(i<2){const arrow=node('span','timed-tier-arrow','➜');arrow.setAttribute('aria-hidden','true');cards.append(arrow);}
    }
    panel.append(cards);
    const streak=node('p','timed-streak-note');streak.append(node('span','','你已连续登录 '),node('strong','timed-streak-days',state?state.streakDays:'—'),node('span','',' 天'));panel.append(streak);
    const daily=node('div','timed-daily-gifts');const today=node('div','timed-daily-card');today.append(icon(3,'timed-daily-present'),node('span','timed-daily-label','今日领取'));
    const courier=node('div','timed-daily-card');courier.append(icon(4,'timed-daily-present'),node('span','timed-daily-label','密使领取'));courier.title='密使额外奖励暂未开放';
    const arrow=node('span','timed-daily-arrow','➜');arrow.setAttribute('aria-hidden','true');daily.append(today,arrow,courier);panel.append(daily);
    const dayClaim=giftButton(state?.daily,DAILY,'今日登录礼包','timed-day-claim');dayClaim.title=today.title='爱心泡泡种子 × 2 和中瓶药水 × 1';panel.append(dayClaim);
    if(state?.august){
      const entry=button('八一登录好礼','august-entry',()=>{
        if(guide||busy||successReceipt||readError||!readsOnline()||!state?.august)return;
        augustOpen=true;report('');render();panel.querySelector('.august-go')?.focus();
      });
      entry.disabled=!!(busy||successReceipt||readError);panel.append(entry);
    }else panel.append(node('span','timed-streak-tip','每天报到，记得领好礼'));
    sideShelves();
    if(readError)panel.append(button('重新读取','timed-online-retry',()=>refresh()));
    if(successReceipt)giftPopup();
  }
  function sceneGiftPanel(){
    const config=sceneGift();panel.className='timed-panel timed-scene-gift-panel timed-'+mode;
    const nursery=mode==='spirit-gifts';
    if(config.art)panel.style.backgroundImage="url('/legacy/UI/scene-gifts/"+config.art+"')";
    if(nursery){
      const shelf=node('div','timed-nursery-shelf');
      for(const name of ['普通礼包','密使礼包'])shelf.append(node('h3','',name));
      panel.append(shelf);
    }
    panel.append(closeControl(),node('h2','timed-scene-gift-title',config.title));
    const envoy=state?.envoy;
    const note=node('p','timed-scene-gift-note',nursery?
      '点礼盒预览，领到的药品放入精灵背包。两档可分别领，药品与份数为本地规则。':
      mode==='garage-gifts'?(envoy?'两档各领一次。前三天扳手递增，增量和密使奖额为本机规则。':'连续进入车库，每天都来领一下小车礼包吧！'):
      envoy?'普通礼包和密使礼包可各领一份，点礼盒看内容。密使奖励为本地规则。':'每天进入盒子农场，点击下方的礼包，连续进入还能领到更多种子。');panel.append(note);
    const streak=node('p','timed-scene-gift-streak');streak.append(node('span','','你已连续进入'+config.place+' '),node('strong','timed-scene-gift-days',state?state.streakDays:'未知'),node('span','',' 天'));panel.append(streak);
    const pictures=node('div','timed-scene-gift-pictures');
    for(let index=0;index<4;index++){
      const picture=node('img','timed-scene-gift-picture timed-scene-gift-picture-'+index);picture.src='/legacy/UI/scene-gifts/'+(['ordinary-gift-today-v2.png','ordinary-gift-tomorrow-v2.png','star-gift-today-v1.png','star-gift-tomorrow-v1.png'][index]);picture.alt=(index<2?'普通':'另一档')+(index%2?'明日':'今日')+'礼包图示，奖励内容未知';pictures.append(picture);
      if((index<2||envoy)&&state&&!readError)prizePeek(pictures,index,picture);
      if(index>=2){const badge=node('img','timed-scene-gift-badge timed-scene-gift-badge-'+index);badge.src='/legacy/UI/scene-gifts/qualification-badge-native.png';badge.alt=envoy?'密使礼包':'录像另一档徽记，当前资格未知';pictures.append(badge);}
    }
    panel.append(pictures);
    const groups=node('div','timed-scene-gift-groups');
    const ready=!!state?.canClaim&&ownScene()&&!busy&&!readError;
    const locked=!state?'领取状态：未知':!ownScene()||!state.inScene||!state.streakDays?'请先回到自己的'+config.place:state.claimed?'今日礼包已领取':'领取今日礼包';
    for(let group=0;group<2;group++){
      const card=node('section','timed-scene-gift-group');card.dataset.tier=String(group);
      card.setAttribute('aria-label',group?envoy?'密使礼包':'另一档礼包，资格未知':'普通礼包');
      const labels=node('div','timed-scene-gift-labels');labels.append(node('span','','今日礼包'),node('span','','明日礼包'));card.append(labels);
      const row=group?envoy:state,retry=row&&tickets.has(sceneKey(group))&&!busy&&!row.claimed;
      const guide=group&&envoy&&!envoy.claimed&&!envoy.expiresAt&&ownScene()&&state.inScene&&$('#tbEnvoy');
      const caption=group&&envoy?(guide?'查看密使体验':envoy.claimed?'密使礼包已领取':envoy.canClaim?'领取密使礼包':
        !state.inScene||!state.streakDays?locked:'需要密使体验'):group?'领取状态：未知':locked;
      const text=busy?'核对中':retry?'核对领取':guide?'密使体验':
        row?.claimed&&(group||nursery)?'已领取':group&&envoy?'密使领取':'领取';
      const claim=button(text,'timed-scene-gift-claim',()=>{
        if(guide){close();guide.click();return;}
        claimBoard(!!group);
      });
      claim.disabled=group?(!guide&&!envoy?.canClaim)||!ownScene()||busy||!!readError:!ready;
      if(group&&envoy)claim.className+=' timed-envoy-claim';
      claim.dataset.tier=String(group);claim.dataset.focusKey='claim-'+group;
      claim.title=group&&!envoy?'另一档礼包暂未开放':caption;claim.setAttribute('aria-label',claim.title);
      card.append(claim,node('p','timed-scene-gift-claim-state',caption));groups.append(card);
    }
    panel.append(groups,node('p','timed-scene-gift-qualification',envoy?
      (envoy.expiresAt?'密使体验中':'暂无密使体验'):'另一档资格：未知'));
    const more=button('在线礼包','timed-all-gifts',()=>open('online'));
    more.disabled=busy;panel.append(more);
    if(nursery){
      const ready=currentProfile()?.inventory?.spirits?.some(row=>row.location==='bag');
      const medicine=button(ready?'查看药品':'精灵背包','timed-nursery-bag',()=>{
        if(busy||!inContext()||!ownScene())return;
        const focus=state?.claimed?'spring':envoy?.claimed?'berry':undefined;
        close();
        if(ready)root.BoxCompanions?.openMedicines(focus);
        else root.BoxCompanions?.openSpirits();
      });
      medicine.disabled=busy||!ownScene()||!state?.inScene;panel.append(medicine);
    }
    if(state?.claimed)panel.append(node('span','timed-board-stamp','已领取'));
    if(envoy?.claimed)panel.append(node('span','timed-board-stamp timed-envoy-stamp','已领取'));
    if(state&&!state.claimed&&(!state.canClaim||!ownScene())&&!readError)panel.append(node('p','timed-scene-gift-boundary',locked+'后再来领取。'));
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
  function render(){
    if(!panel)return;
    const old=reportSnapshot(),focusInPanel=!guide&&document.activeElement!==panel&&panel.contains?.(document.activeElement);
    const key=focusInPanel&&document.activeElement?.dataset?.focusKey;
    panel.replaceChildren();panel.dataset.mode=mode;
    if(sceneGift())sceneGiftPanel();else if(mode==='online')onlinePanel();else icePanel();
    statusNode=node('p','timed-status');statusNode.hidden=true;statusNode.id='timedStatus';statusNode.setAttribute('role','status');panel.append(statusNode);
    if(readError)report(readError,true);else if(old.text)report(old.text,old.error);
    updateClock();
    if(focusInPanel&&!successReceipt){
      const target=key&&[...panel.querySelectorAll('button')].find(b=>!b.disabled&&b.dataset.focusKey===key);
      (target||panel).focus({preventScroll:true});
    }
  }
  function reportSnapshot(){return {text:statusNode?.textContent||'',error:statusNode?.dataset.error==='true'};}
  function updateClock(){
    if(!layer||!state)return;
    if(sceneGift()){
      const button=panel.querySelector('.timed-envoy-claim');
      if(state.envoy?.canClaim&&!busy&&button&&serverNow()>=state.envoy.expiresAt){
        button.disabled=true;button.textContent='体验到期';button.title='密使体验已到期';
        button.setAttribute('aria-label',button.title);
      }
      return;
    }
    if(mode==='online'){
      // Smooth only the *display* of an active leg, for one poll interval.
      // Browser time never starts the next leg or makes a button claimable.
      const elapsed=root.BoxOnline?.ready&&!readError?Math.min(15000,Math.max(0,serverNow()-clockServer)):0;
      for(const digits of layer.querySelectorAll('.timed-tier-clock')){
        const tier=giftRow(state,digits.dataset.tier);
        const active=state.onlineMs>=tier.requiredOnlineMs-tier.intervalMs;
        digits.textContent=timeText(active&&tier.remainingMs>0?Math.max(1,tier.remainingMs-elapsed):tier.remainingMs);
      }
    }else if(!successReceipt){
      const event=iceEvent(),countdown=$('#timedIceCountdown'),claim=$('#timedIceClaim');if(!event)return;
      const time=serverNow();if(countdown)countdown.textContent=time<event.windowStart?'距开始 '+timeText(event.windowStart-time):time<event.windowEnd?'距结束 '+timeText(event.windowEnd-time):'今日领取时段已结束';
      if(claim)claim.disabled=busy||(!tickets.has(account+':'+ICE)&&!canClaim());
    }
  }
  function closeOtherPanels(){for(const name of ['BoxOath','BoxFarmGuide','BoxFarmDelivery','BoxHome','BoxFarm','BoxProfessions','BoxTheater','BoxMining','BoxGarageGrowth','BoxCompanions'])root[name]?.close?.();}
  async function open(kind='online'){
    handoff=null;if(!initialized)init();if(!account||actor()!==account)return false;if(kind==='ice'&&currentScene()!==ICE_SCENE)return false;if(SCENE_GIFTS[kind]&&currentScene()!==SCENE_GIFTS[kind].scene)return false;
    root.BoxGame?.stop?.();closeOtherPanels();if(layer)close();mode=SCENE_GIFTS[kind]?kind:kind==='ice'?'ice':'online';generation++;readVersion++;focusBefore=document.activeElement;scene=currentScene();
    layer=node('section','timed-layer');layer.id='timedEventsLayer';layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');layer.setAttribute('aria-label',sceneGift()?.title|| (mode==='online'?'在线礼包':'冰弹领取'));for(const eventName of ['pointerdown','click'])layer.addEventListener(eventName,event=>event.stopPropagation());layer.addEventListener('keydown',onKey);
    panel=node('div','timed-panel');panel.tabIndex=-1;layer.append(panel);($('#mapContainer')||document.body).append(layer);render();panel.focus({preventScroll:true});clockTimer=setInterval(updateClock,1000);await refresh();if(layer)schedulePoll();return !!layer;
  }
  function sceneChanged(id){const next=String(id||currentScene());if(handoff&&next!==handoff.dest)handoff=null;if(layer&&next!==scene)close();scene=next;}
  function handleHotspot(id){if(['garage-gifts','garageGift','garageDailyGift'].includes(String(id))&&currentScene()==='garage'){open('garage-gifts');return true;}if(['farm-gifts','farmGift','farmDailyGift'].includes(String(id))&&currentScene()==='farm'){open('farm-gifts');return true;}if(['online-gifts','dailyGift','gift'].includes(String(id))){open('online');return true;}if(['ice-daily','ice-200','dailyIce','12113'].includes(String(id))&&currentScene()===ICE_SCENE){open('ice');return true;}return false;}
  function init(options={}){profile=options.profile||currentProfile();const next=String(profile?.account||'');if(account&&account!==next){handoff=null;close();tickets.clear();}account=next;scene=String(root.BoxScenes?.current||profile?.scene||'');lastInventory=bagSignature(profile);initialized=!!account;return initialized;}
  root.addEventListener('box:profile',event=>{const value=event.detail||currentProfile();if(!value)return;const next=String(value.account||'');if(next!==account||profile?.server!==value.server){handoff=null;close();tickets.clear();profile=value;account=next;scene=String(root.BoxScenes?.current||value.scene||'');lastInventory=bagSignature(value);initialized=!!next;return;}profile=value;const signature=bagSignature(value);if(lastInventory!==signature){lastInventory=signature;if(layer&&mode==='ice')scheduleRefresh();}});
  root.addEventListener('box:scenechanged',event=>sceneChanged(event.detail?.id));
  root.addEventListener('box:timed-event-changed',()=>scheduleRefresh());
  root.addEventListener('pagehide',()=>{handoff=null;close();tickets.clear();initialized=false;});
  root.BoxTimedEvents={init,open,openOnline:()=>open('online'),openIce:()=>open('ice'),openGarageGifts:()=>open('garage-gifts'),openFarmGifts:()=>open('farm-gifts'),openSpiritGifts:()=>open('spirit-gifts'),close,refresh,sceneChanged,handleHotspot,get visible(){return !!layer;},get mode(){return mode;},get initialized(){return initialized;}};
})(window);
