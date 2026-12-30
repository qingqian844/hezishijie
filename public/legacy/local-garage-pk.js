/* Authenticated friend racing. Server snapshots alone drive timing and result;
   this module never submits a finish, rank, reward or mission event. */
(function(root){
 'use strict';
 const PATH='/api/garage/pk',ART='UI/garage/race-demo/',LIVE=new Set(['pending','active']),FINAL=new Set(['completed','rejected','cancelled','expired','disconnected']);
 let config={},initialized=false,actorProfile={},bound=null,scopeGeneration=0,viewGeneration=0,renderGeneration=0,readSerial=0,acceptedSerial=0,versionFloor=-1,acceptedTime=-1;
 let data=null,opened=false,layer=null,panel=null,entry=null,watchTimer=0,frameTimer=0,readController=null,carController=null,writeController=null,readTask=null,writeBusy=false;
 let selected='',ownCars=[],target=null,trackedId='',notice='',failed=false,focusBefore=null,clockAt=0,clockTick=0,ownerOverride='',leaving=false,floorActor='';
 const profile=()=>root.BoxAPI?.getProfile?.()||actorProfile;
 const node=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls||'';if(text!==undefined)el.textContent=String(text);return el;};
 const image=(src,cls,alt,paintId,charmId)=>{const el=node('img',cls);el.src=src;if(paintId)el.dataset.paint=paintId;el.alt=alt||'';el.draggable=false;el.addEventListener('error',()=>{el.hidden=true;});return root.BoxGarageGrowth?.dressCar?.(el,charmId)||el;};
 const localClock=()=>root.performance?.now?.()??Date.now(),serverTime=()=>clockAt+Math.max(0,localClock()-clockTick);
 function scope(){const p=profile()||{},scene=String(root.BoxScenes?.current||p.scene||''),owner=String(root.BoxSocial?.ownerForScene?.('garage')||ownerOverride||p.account||'');return{actor:String(p.account||''),server:Number(p.server)||1,scene,owner};}
 const equalScope=(a,b)=>!!a&&!!b&&a.actor===b.actor&&a.server===b.server&&a.scene===b.scene&&a.owner===b.owner;
 function validScope(token=scopeGeneration){return !leaving&&token===scopeGeneration&&bound?.scene==='garage'&&equalScope(bound,scope());}
 function button(cls,label,callback,disabled=false){
  const el=node('button',cls,label),scopeToken=scopeGeneration,viewToken=viewGeneration,renderToken=renderGeneration;el.type='button';el.disabled=disabled||writeBusy;
  el.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(!el.disabled&&el.isConnected&&validScope(scopeToken)&&viewToken===viewGeneration&&renderToken===renderGeneration)callback();});return el;
 }
 function requestId(){return root.crypto?.randomUUID?.()||('garage-pk-'+Date.now()+'-'+Math.random().toString(36).slice(2));}
 async function request(url,options,controller){
  if(config.request)return config.request(url,{...options,adoptProfile:false,signal:controller.signal});
  // PK reads have their own scene-scoped cancellation; BoxAPI's generic
  // request timeout does not expose the caller's AbortSignal.
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{const response=await fetch(url,{method:options.method||'GET',credentials:'same-origin',cache:'no-store',headers:options.body===undefined?{}:{'Content-Type':'application/json'},body:options.body===undefined?undefined:JSON.stringify(options.body),signal:controller.signal});let result;try{result=await response.json();}catch{result={};}if(!response.ok){const error=Error(result.message||result.error?.message||'请求失败，请稍后重试');error.status=response.status;error.code=result.code||result.error?.code;throw error;}return result;}
  finally{clearTimeout(timeout);}
 }
 function adopt(value){
  const p=profile();if(!value?.account||value.account!==p?.account)return false;
  if(!Number.isSafeInteger(value.revision)||value.revision<Math.max(Number.isSafeInteger(p.revision)?p.revision:0,actorProfile.account===p.account?actorProfile.revision||0:0))return false;
  actorProfile=value;root.BoxAPI?.adopt?.(value);return true;
 }
 function participant(pk){return pk?.challenger?.account===bound?.actor||pk?.recipient?.account===bound?.actor;}
 const contestVersion='local-friend-contest-v1';
 function contestTerms(terms){
  return terms?.version===contestVersion&&terms.wrenches===2&&terms.reputationId==='60023'&&
   ['won','draw','lost'].every(k=>['energy','reputation'].every(field=>
    Number.isSafeInteger(terms[k]?.[field])&&terms[k][field]>0));
 }
 function contestReceipt(pk,terms){
  const r=pk.receipt,gain=r?.reward;
  const mine=pk.result.placements.find(row=>row.account===bound.actor);
  if(!contestTerms(terms)||!mine||r?.account!==bound.actor||r.pkId!==pk.pkId||
     r.rulesVersion!==contestVersion||r.outcome!==mine.outcome||gain?.reputationId!==terms.reputationId||
     r.fee?.wrenches!==(pk.challenger.account===bound.actor?terms.wrenches:0)||
     pk.fee?.wrenches!==r.fee.wrenches||!Number.isSafeInteger(gain.wrenchesLeft)||gain.wrenchesLeft<0)return false;
  return ['energy','reputation'].every(key=>{
   const amount=gain[key],total=gain[key+'Total'];
   return Number.isSafeInteger(amount)&&amount>=0&&amount<=terms[mine.outcome][key]&&
    Number.isSafeInteger(total)&&total>=amount&&amount===pk.reward?.[key]&&total===pk.reward[key+'Total'];
  });
 }
 function meetDay(ms){
  if(!Number.isSafeInteger(ms))return null;
  const year=new Date(ms+28800000).getUTCFullYear(),start=Date.UTC(year,7,23)-28800000;
  if(year<2012||ms<start||ms>=start+14*86400000)return null;
  const day=start+Math.floor((ms-start)/86400000)*86400000;
  return {day,start,active:ms>=day+21600000&&ms<day+64800000};
 }
 function sunWeek(ms){
  if(!Number.isSafeInteger(ms))return false;
  const d=new Date(ms+28800000);
  return d.getUTCFullYear()>=2012&&d.getUTCMonth()===7&&d.getUTCDate()>=23&&d.getUTCDate()<=29;
 }
 function checkedPK(pk,terms=data?.contest){
  if(!pk||!participant(pk)||typeof pk.pkId!=='string'||pk.sourceKind!=='friend-pk'||pk.server!==bound.server||pk.scene!=='garage'||pk.garageOwner!==bound.owner||(!LIVE.has(pk.status)&&!FINAL.has(pk.status)))return false;
  if((pk.rulesVersion===contestVersion)!==(pk.contest===true)||pk.contest&&!contestTerms(terms))return false;
  if(pk.status==='active'||pk.status==='completed'){
   if(!Array.isArray(pk.racers)||pk.racers.length!==2||new Set(pk.racers.map(row=>row.account)).size!==2||!pk.racers.every(row=>[pk.challenger.account,pk.recipient.account].includes(row.account)&&typeof row.car?.instanceId==='string'&&Number.isFinite(row.durationMs)&&row.durationMs>0)||!Number.isFinite(pk.startsAt)||!Number.isFinite(pk.readyAt))return false;
  }
  if(pk.status==='completed'&&(!pk.result||!Array.isArray(pk.result.placements)||pk.result.placements.length!==2||!pk.result.placements.every(row=>pk.racers.some(racer=>racer.account===row.account)&&['won','lost','draw'].includes(row.outcome))))return false;
  if(pk.receipt?.sunStone!==undefined){
   const r=pk.receipt,s=r.sunStone;
   if(pk.status!=='completed'||r.account!==bound.actor||r.pkId!==pk.pkId||r.completedAt!==pk.readyAt||
      r.outcome!==pk.result.placements.find(v=>v.account===bound.actor)?.outcome||
      !sunWeek(r.completedAt)||!s||s.itemId!=='12151'||s.year!==new Date(r.completedAt+28800000).getUTCFullYear()||
      s.start!==Date.UTC(s.year,7,23)-28800000||s.end!==Date.UTC(s.year,7,30)-28800000||
      ![0,1].includes(s.amount)||typeof s.full!=='boolean'||s.amount&&s.full||
      !Number.isSafeInteger(s.after)||s.after<s.amount||s.after>10000)return false;
  }
  if(pk.receipt?.heroFlowers!==undefined){
   const r=pk.receipt,f=r.heroFlowers,d=meetDay(r.completedAt);
   if(!pk.contest||pk.status!=='completed'||!d?.active||r.completedAt!==pk.readyAt||
      f?.start!==d.start||f.day!==d.day||f.itemId!=='60024'||f.amount!==r.reward?.reputation||
      !Number.isSafeInteger(f.amount)||f.amount<1||f.amount>3)return false;
  }
  if(pk.receipt?.flowers!==undefined){
   const r=pk.receipt,f=r.flowers;
   if(pk.status!=='completed'||r.account!==bound.actor||r.pkId!==pk.pkId||r.completedAt!==pk.readyAt||
      r.outcome!==pk.result.placements.find(v=>v.account===bound.actor)?.outcome||!root.BoxGarageEntry.flowerDates(f)||
      !Number.isSafeInteger(r.completedAt)||r.completedAt<f.start||r.completedAt>=f.end||f.itemId!=='60024'||
      !Number.isSafeInteger(f.amount)||f.amount<1||f.amount>10)return false;
  }
  if(pk.receipt?.summer!==undefined){
   const r=pk.receipt;
   if(pk.status!=='completed'||r.account!==bound.actor||r.pkId!==pk.pkId||r.completedAt!==pk.readyAt||
      r.outcome!==pk.result.placements.find(v=>v.account===bound.actor)?.outcome||
      !root.BoxGarageEntry.summerRaceLine(r.summer,r.outcome!=='lost',r.completedAt))return false;
  }
  return !pk.contest||pk.status!=='completed'||contestReceipt(pk,terms);
 }
 function consume(result,serial){
  const state=result?.garagePk;
  if(state?.account!==bound.actor||!Number.isSafeInteger(state.version)||state.version<versionFloor||!Array.isArray(state.history)||!Number.isFinite(result.serverTime))throw Error('赛车资料无效，请重新读取');
  if(state.version===versionFloor&&(result.serverTime<acceptedTime||serial<acceptedSerial))return false;
  if(state.current&&!checkedPK(state.current,state.contest))throw Error('比赛房间资料无效，请重新读取');
  const done=trackedId&&state.history.find(row=>row.pkId===trackedId&&row.status==='completed');
  if(done?.receipt?.sunStone!==undefined&&!checkedPK(done,state.contest))throw Error('日光石收据不匹配，请重新读取');
  if(done?.contest&&!checkedPK(done,state.contest))throw Error('声望赛结算记录不匹配，请重新读取');
  if(result.profile?.account!==bound.actor||!adopt(result.profile))return false;
  versionFloor=state.version;acceptedTime=result.serverTime;acceptedSerial=serial;data=state;clockAt=result.serverTime;clockTick=localClock();failed=false;notice='';
  if(opened&&!trackedId&&state.current){trackedId=state.current.pkId;target=null;}
  renderEntry();if(opened)render();return true;
 }
 function current(){if(!data)return null;const pk=(data.current?.pkId===trackedId?data.current:null)||data.history.find(row=>row.pkId===trackedId);return checkedPK(pk)?pk:null;}
 function fail(error){if(error?.name==='AbortError')return;notice=error?.message||'连接服务器失败，请重试';failed=true;if(opened)render();config.onError?.(error);}
 function abortReads(){readSerial++;readController?.abort();readController=null;readTask=null;carController?.abort();carController=null;}
 async function refresh(){
  if(!validScope()||writeBusy)return null;if(readTask)return readTask;
  const token=scopeGeneration,serial=++readSerial,controller=new AbortController();readController=controller;
  const task=(async()=>{try{const result=await request(PATH,{},controller);if(controller.signal.aborted||!validScope(token))return null;consume(result,serial);return result;}catch(error){if(!controller.signal.aborted&&validScope(token))fail(error);return null;}finally{if(readController===controller){readController=null;readTask=null;}}})();readTask=task;return task;
 }
 async function readCars(){
  carController?.abort();const controller=new AbortController();carController=controller;const token=scopeGeneration,view=viewGeneration;
  try{const result=await request('/api/garage',{},controller);if(controller.signal.aborted||!validScope(token)||!opened||view!==viewGeneration||!target)return null;
   if(result.garage?.owner?.account!==bound.actor||result.garage.readOnly!==false||result.readOnly!==false||!Array.isArray(result.garage.cars)||!adopt(result.profile))throw Error('我的赛车资料无效，请重试');
   target.wrenches=result.garage.wrenches;target.reputation=result.garage.racingReputation??0;
   ownCars=result.garage.cars.filter(row=>typeof row.instanceId==='string');if(!ownCars.some(row=>row.instanceId===selected))selected=ownCars[0]?.instanceId||'';
   failed=false;notice='';carController=null;render();return result;
  }catch(error){if(!controller.signal.aborted&&validScope(token)&&opened&&view===viewGeneration)fail(error);return null;}finally{if(carController===controller)carController=null;}
 }
 async function act(action,contest=false){
  if(writeBusy||!opened||!validScope()||!data)return null;
  const pk=current(),selection=target&&ownCars.find(row=>row.instanceId===selected);
  if(action==='invite'&&(!target||!selection||data.current||target.owner!==bound.owner||bound.owner===bound.actor))return null;
  if(action!=='invite'&&(!pk||!LIVE.has(pk.status)||(['accept','reject'].includes(action)&&(pk.status!=='pending'||pk.recipient.account!==bound.actor))))return null;
  if(contest&&(!contestTerms(data.contest)||action==='invite'&&!target?.confirmContest))return null;
  const body={action,requestId:requestId(),expectedVersion:data.version,...(contest&&{contest:true}),...(action==='invite'?{garageOwner:target.owner,ownCarInstanceId:selection.instanceId,opponentCarInstanceId:target.car.instanceId}:{pkId:pk.pkId})};
  const token=scopeGeneration,view=viewGeneration,actor=bound.actor,controller=new AbortController(),serial=++readSerial,expectedId=pk?.pkId;
  abortReads();writeController=controller;writeBusy=true;notice='';failed=false;render();
  try{const result=await request(PATH+'/action',{method:'POST',body},controller);
   if(actor!==String(profile()?.account||''))return null;
   // A committed response may update this actor's profile after closing, but
   // it cannot reopen an old view, owner, room or another account.
   if(!validScope(token)||!opened||view!==viewGeneration){adopt(result.profile);return null;}
   if(!checkedPK(result.pk)||(['invite','accept'].includes(action)&&!!result.pk.contest!==contest)||(expectedId&&result.pk.pkId!==expectedId)||(action==='invite'&&(result.pk.garageOwner!==body.garageOwner||result.pk.cars?.challengerInstanceId!==body.ownCarInstanceId||result.pk.cars?.recipientInstanceId!==body.opponentCarInstanceId)))throw Error('比赛回执无效，请重新读取');
   trackedId=result.pk.pkId;target=null;consume(result,serial);return result;
  }catch(error){if(!controller.signal.aborted&&validScope(token)&&opened&&view===viewGeneration)fail(error);return null;}
  finally{if(writeController===controller){writeController=null;writeBusy=false;if(validScope(token)){if(opened)render();renderEntry();refresh();}}}
 }
 function stopFrame(){clearInterval(frameTimer);frameTimer=0;}
 function close(){viewGeneration++;renderGeneration++;opened=false;stopFrame();abortReads();layer?.remove();layer=null;panel=null;target=null;selected='';ownCars=[];trackedId='';notice='';failed=false;if(focusBefore?.isConnected)focusBefore.focus();focusBefore=null;}
 function stopScope(){close();clearInterval(watchTimer);watchTimer=0;entry?.remove();entry=null;scopeGeneration++;writeController?.abort();writeController=null;writeBusy=false;data=null;acceptedTime=-1;acceptedSerial=0;clockAt=0;clockTick=0;}
 function reconcile(){
  const next=scope();if(equalScope(bound,next)&&!leaving)return;
  const changedActor=floorActor!==next.actor;stopScope();if(changedActor)versionFloor=-1;floorActor=next.actor;bound=next;leaving=false;
  if(initialized&&bound.actor&&bound.scene==='garage'){watchTimer=setInterval(()=>refresh(),1200);refresh();}
 }
 // The garage can bind its owner before the PK module starts on a saved
 // garage scene. Leave the first subscription to init in that case.
 function setOwner(value){ownerOverride=String(value||profile()?.account||'');if(initialized)reconcile();}
 function renderEntry(){
  entry?.remove();entry=null;if(!validScope()||!data?.current||!checkedPK(data.current))return;
  const pk=data.current,label=pk.status==='pending'?(pk.recipient.account===bound.actor?'收到 '+pk.challenger.name+' 的赛车PK邀请':'等待 '+pk.recipient.name+' 应战'):'继续赛车PK';
  const el=node('button','garage-pk-notification',label),token=scopeGeneration,id=pk.pkId;el.id='garagePKNotification';el.type='button';el.setAttribute('aria-label',label);el.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(el.isConnected&&validScope(token)&&data?.current?.pkId===id)open(id);});(document.querySelector('#mapContainer')||document.body).append(el);entry=el;
 }
 function mount(){
  root.BoxGame?.stop?.();focusBefore=document.activeElement;layer=node('div','garage-pk-layer');layer.id='garagePKLayer';panel=node('section','garage-pk-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','好友赛车PK');panel.tabIndex=-1;layer.append(panel);(document.querySelector('#mapContainer')||document.body).append(layer);
  layer.onpointerdown=layer.onmousedown=layer.onclick=event=>event.stopPropagation();
  layer.onkeydown=event=>{event.stopPropagation();if(event.key==='Escape'){event.preventDefault();close();}else if(event.key==='Tab'){const controls=[...panel.querySelectorAll('button:not(:disabled)')].filter(el=>!el.hidden);if(!controls.length){event.preventDefault();panel.focus();}else if(event.shiftKey&&(document.activeElement===controls[0]||document.activeElement===panel)){event.preventDefault();controls.at(-1).focus();}else if(!event.shiftKey&&(document.activeElement===controls.at(-1)||document.activeElement===panel)){event.preventDefault();controls[0].focus();}}};panel.focus();
 }
 function open(id=data?.current?.pkId||''){
  reconcile();if(!validScope())return false;close();opened=true;viewGeneration++;trackedId=String(id);mount();render();refresh();return true;
 }
 function openChallenge(owner,instanceId){
  reconcile();const garage=root.BoxGarageGrowth?.state,row=garage?.cars?.find(car=>car.instanceId===instanceId);
  if(!validScope()||bound.owner===bound.actor||owner!==bound.owner||garage?.owner?.account!==owner||garage.readOnly!==true||!row)return false;
  root.BoxGarageGrowth.close();close();opened=true;viewGeneration++;target={owner,car:{...row},name:garage.owner.name};mount();render();refresh();readCars();return true;
 }
 function header(){panel.append(node('h2','garage-pk-title','好友赛车PK'),button('garage-pk-close','关闭',close));}
 function status(){const text=node('p','garage-pk-status',notice||(writeBusy?'请稍候…':''));text.setAttribute('role',failed?'alert':'status');text.setAttribute('aria-live','polite');panel.append(text);if(failed)panel.append(button('garage-pk-retry','重新读取',()=>{notice='';failed=false;refresh();if(target)readCars();}));}
 function returnGarage(){close();root.BoxGarageGrowth?.open?.();}
 function rulesText(terms){
  const show=(label,reward)=>label+' '+reward.energy+' 能量、'+reward.reputation+' 声望';
  return [show('胜',terms.won),show('平',terms.draw),show('负',terms.lost)].join('　');
 }
 function confirmContest(){
  const offer=data.contest,chosen=ownCars.find(row=>row.instanceId===selected);
  const sheet=node('section','garage-contest-terms');
  sheet.setAttribute('aria-label','声望赛规则');
  const enough=Number.isSafeInteger(target.wrenches)&&target.wrenches>=offer.wrenches;
  sheet.append(node('h3','','声望赛 · '+(chosen?.name||'我的赛车')+' 对 '+target.car.name),
   node('strong','','双方完赛后，你消耗 '+offer.wrenches+' 把扳手，好友免费。'),
   node('p','','你有 '+target.wrenches+' 把扳手，赛车声望 '+target.reputation+'。中途离场不结算。'),
   node('p','garage-contest-values',rulesText(offer)),
   node('p','',meetDay(Math.floor(serverTime()))?'英雄会 · 每天 6 点至 18 点前冲线，1 点实得声望记 1 朵花。':'本地奖励 · 双方按各自名次领取，资源满时只补至上限。'));
  const buttons=node('div','garage-contest-actions');
  buttons.append(button('garage-contest-return','返回选车',()=>{target.confirmContest=false;notice='';render();readCars();}),
   button('garage-contest-confirm',enough?'确认发起声望赛':'扳手不足',()=>act('invite',true),!enough||!chosen||!!data.current||!!carController));
  sheet.append(buttons);panel.append(sheet);
 }
 function chooser(){
  const supported=contestTerms(data?.contest);
  if(target.confirmContest&&supported)return confirmContest();
  panel.append(node('p','garage-pk-intro','挑战 '+target.name+' 的 '+target.car.name),node('p','garage-pk-free',supported?'友谊赛免费 · 声望赛完赛后发起人消耗 2 把扳手':'友谊赛 · 免费参加'));
  if(data&&sunWeek(Math.floor(serverTime()))){
   const sign=node('aside','garage-sun-invite');
   sign.append(node('b','','寻找日光石'),node('span','','8 月 23 日至 29 日'),node('span','','好友完赛有机会获得'));
   panel.append(sign);
  }
  const grid=node('div','garage-pk-cars');grid.setAttribute('aria-label','选择我的赛车');
  for(const car of ownCars){const tile=button('garage-pk-car-option'+(selected===car.instanceId?' selected':''),'',()=>{selected=car.instanceId;render();});tile.dataset.instanceId=car.instanceId;tile.setAttribute('aria-label','选择赛车：'+car.name);tile.setAttribute('aria-pressed',String(selected===car.instanceId));if(car.image)tile.append(image(car.image,'garage-pk-car-image',car.name,car.paintId,car.charmId));tile.append(node('strong','',car.name),node('span','','LV '+car.level));grid.append(tile);}
  panel.append(grid);if(!ownCars.length)panel.append(node('p','garage-pk-empty',carController?'正在读取我的赛车……':'你的车库还没有赛车'));
  if(supported){
   panel.className+=' garage-contest-choice';
   panel.append(button('garage-contest-enter','声望赛 · 查看规则',()=>{target.confirmContest=true;render();},!selected||!!data.current||!!carController));
  }
  panel.append(button('garage-pk-invite','发起赛车PK',()=>act('invite'),!data||!selected||!!data?.current||!!carController),button('garage-pk-back','返回好友车库',returnGarage));
 }
 function pending(pk){
  const recipient=pk.recipient.account===bound.actor;panel.append(node('p','garage-pk-intro',recipient?pk.challenger.name+' 邀请你参加赛车PK':'已邀请 '+pk.recipient.name+' 参加赛车PK'),node('p','garage-pk-free',pk.contest?'声望赛 · 完赛后发起人消耗 2 把扳手，受邀者免费':'友谊赛 · 免费参加'),node('p','garage-pk-wait',recipient?'输赢都算参与，准备好就出发吧！':'等待好友应战……'));
  if(pk.contest)panel.append(node('p','garage-contest-preview','本地奖励 · '+rulesText(data.contest)));
  if(recipient)panel.append(button('garage-pk-accept',pk.contest?'接受声望赛':'接受邀请',()=>act('accept',!!pk.contest)),button('garage-pk-reject','拒绝邀请',()=>act('reject')));
  else panel.append(button('garage-pk-cancel','取消邀请',()=>act('cancel')));
  panel.append(node('p','garage-pk-expiry','邀请剩余 '+Math.max(0,Math.ceil((pk.expiresAt-serverTime())/1000))+' 秒'));
  frameTimer=setInterval(()=>{if(!panel||current()?.pkId!==pk.pkId)return;const expiry=panel.querySelector('.garage-pk-expiry');if(expiry)expiry.textContent='邀请剩余 '+Math.max(0,Math.ceil((pk.expiresAt-serverTime())/1000))+' 秒';},250);
 }
 function progress(pk,racer){return pk.status==='completed'?1:Math.min(1,Math.max(0,(serverTime()-pk.startsAt)/racer.durationMs));}
 // 5068 108927 records five faces during a friend race. Reuse the
 // supplied box emoticons. Their order and intervals are local.
 const moods=['咧嘴笑','吃惊','冒汗','期待','生气'];
 const moodOrder=[[1,4,2,3,5],[4,2,3,5,1]];
 function expression(el,pk,racer,fraction){
  const bubble=el.querySelector('.garage-pk-expression');
  if(!bubble)return;
  const slot=Math.floor(fraction*moods.length);
  if(pk.status!=='active'||serverTime()<pk.startsAt||slot>=moods.length){
   bubble.hidden=true;
   return;
  }
  const id=moodOrder[racer.account===pk.challenger.account?0:1][slot];
  if(bubble.dataset.face===String(id))return;
  const icon=node('img','garage-pk-emoji');
  icon.alt=racer.name+' · '+moods[id-1];icon.draggable=false;
  icon.addEventListener('error',()=>{if(bubble.dataset.face===String(id))bubble.hidden=true;});
  icon.src='UI/emoji/emoji'+id+'.svg';
  bubble.dataset.face=String(id);bubble.replaceChildren(icon);bubble.hidden=false;
 }
 function tickRace(pk){
  if(!panel||!validScope()||current()?.pkId!==pk.pkId)return;
  panel.querySelectorAll('.garage-pk-racer').forEach(el=>{const racer=pk.racers.find(row=>row.account===el.dataset.account);if(racer){const fraction=progress(pk,racer);el.style.transform='translate('+348*fraction+'px,'+180*fraction+'px)';el.dataset.progress=String(fraction);expression(el,pk,racer,fraction);}});
  panel.querySelectorAll('.garage-pk-progress-marker').forEach(el=>{const racer=pk.racers.find(row=>row.account===el.dataset.account);if(racer)el.style.transform='translateX('+Math.round(progress(pk,racer)*680)+'px)';});
  const disc=panel.querySelector('.garage-pk-countdown'),number=disc?.querySelector('strong');if(disc){const remaining=Math.max(0,Math.ceil((pk.startsAt-serverTime())/1000));disc.hidden=remaining===0;if(number)number.textContent=String(remaining);disc.setAttribute('aria-label','比赛倒计时 '+remaining);}
  const gap=panel.querySelector('.garage-pk-gap strong');
  if(gap){
   const t=serverTime(),part=r=>Math.max(0,Math.min(1,(t-pk.startsAt)/r.durationMs));
   const mine=pk.racers.find(r=>r.account===bound.actor),other=pk.racers.find(r=>r!==mine);
   const lead=(part(mine)-part(other))*100;
   gap.textContent=t<pk.startsAt?'等待起跑':Math.abs(lead)<.05?'并驾齐驱':(lead>0?'领先':'落后')+'全程的 '+Math.abs(lead).toFixed(1)+'%';
  }
  const timing=panel.querySelector('.garage-pk-race-timing');if(timing)timing.textContent=serverTime()<pk.startsAt?'准备出发':'比赛用时 '+(Math.max(0,serverTime()-pk.startsAt)/1000).toFixed(1)+' 秒';
 }
 function track(pk){
  const stage=node('div','garage-pk-track');stage.setAttribute('aria-label','两位好友的赛车赛道');
  pk.racers.forEach((racer,index)=>{const car=node('div','garage-pk-racer');car.dataset.account=racer.account;car.style.left=(index?430:310)+'px';car.style.top=(index?113:235)+'px';if(racer.car.image)car.append(image(racer.car.image,'garage-pk-racer-image',racer.car.name,racer.car.paintId,racer.car.charmId));car.append(node('span','garage-pk-racer-name',racer.name+' · '+racer.car.name));
   if(pk.status==='active'){
    const bubble=node('span','garage-pk-expression');
    bubble.hidden=true;bubble.dataset.lane=String(index);car.append(bubble);
   }
   stage.append(car);
  });panel.append(stage);
  const bar=node('div','garage-pk-progress');bar.setAttribute('aria-label','双方比赛进度');pk.racers.forEach((racer,index)=>{const marker=node('span','garage-pk-progress-marker',racer.name);marker.dataset.account=racer.account;marker.style.bottom=(index?-19:8)+'px';bar.append(marker);});bar.append(node('span','garage-pk-progress-end','END'));panel.append(bar);
  if(pk.status==='active'){
   const distance=node('div','garage-pk-gap');
   distance.append(node('b','','VS'),node('strong','','等待起跑'));panel.append(distance);
   const disc=node('div','garage-pk-countdown');disc.append(node('strong','',''));panel.append(disc,node('p','garage-pk-race-timing',''),button('garage-pk-cancel garage-pk-exit-race','退出比赛',()=>act('cancel')));frameTimer=setInterval(()=>tickRace(pk),50);}
  tickRace(pk);
 }
 function result(pk){
  const mine=pk.result.placements.find(row=>row.account===bound.actor),opponent=pk.result.placements.find(row=>row.account!==bound.actor),sheet=node('section','garage-pk-result');sheet.setAttribute('aria-label','好友赛车PK比赛结果');
  sheet.append(node('h3','','比赛结果'),node('strong','garage-pk-rank',mine.outcome==='draw'?'平局':mine.outcome==='won'?'获胜 · 第 '+mine.place+' 名':'第 '+mine.place+' 名'),node('p','garage-pk-participated',pk.contest?'能量 +'+pk.reward.energy+' · 声望 +'+pk.reward.reputation+(pk.fee.wrenches?' · 扳手 −'+pk.fee.wrenches:''):'参与完成'),node('p','garage-pk-result-times',pk.racers.map(racer=>racer.name+'  '+(racer.durationMs/1000).toFixed(2)+'秒').join('\n')),button('garage-pk-result-ok','返回车库',returnGarage));
  if(pk.receipt){
   const r=pk.receipt;
   if(r.sunStone){
    const s=r.sunStone,gem=node('aside','garage-sun-result');
    gem.setAttribute('aria-label','寻找日光石');gem.setAttribute('role','status');
    gem.append(node('b','','寻找日光石'),node('i',''),
     node('strong','',s.full?'背包已满':s.amount?'日光石 +1':'本场未找到'),
     node('span','','完赛时共 '+s.after+' 颗'),
     node('small','',s.full?'下次比赛前请整理背包':'本机 · 每人一半机会'));
    sheet.append(gem);
   }
   if(r.heroFlowers){
    const note=node('aside','garage-pk-flowers garage-meet-result');
    note.setAttribute('aria-label','赛车英雄会');note.setAttribute('role','status');
    note.append(node('b','','赛车英雄会'),node('i',''),node('strong','','小红花 +'+r.heroFlowers.amount),
     node('span','','回自己车库点英雄会'),node('span','','当天 18 点起领奖'));
    sheet.append(note);
   }
   if(r.flowers){
    const note=node('aside','garage-pk-flowers');
    note.setAttribute('aria-label','勇夺小红花');
    note.append(node('b','','勇夺小红花'),node('i',''),node('strong','','小红花 +'+r.flowers.amount),
     node('span','','我的车库 → 排行'));
    sheet.append(note);
   }
   if(r.summer){
    const line=root.BoxGarageEntry.summerRaceLine(r.summer,mine.place===1,r.completedAt);
    if(line)sheet.append(node('p','garage-pk-summer',line));
   }
   const gun=pk.receipt.gun;
   if(gun&&typeof gun.won==='boolean'&&Number.isSafeInteger(gun.level)&&Number.isSafeInteger(gun.otherLevel)&&
      gun.chance===(gun.otherLevel>gun.level?50:25)){
    const line=node('p','garage-pk-gun',gun.won?'百变喷枪 +1 · 市场 → 喷枪 → 仓库':'这次没有抽到百变喷枪');
    line.dataset.granted=String(gun.won);
    line.append(node('small','','车库 LV'+gun.level+' · 对方 LV'+gun.otherLevel+' · 本机机会 '+gun.chance+'%'));
    sheet.append(line);
   }
   const prize=pk.receipt.charm?.name;
   sheet.append(node('p','garage-pk-paint-note',prize?'获得'+prize+'！装饰查看涂装和车饰':'回车库点赛车，装饰查看涂装，改装查看零件'));
  }
  if(pk.contest){
   sheet.dataset.contest='true';
   const info=node('p','garage-contest-totals','赛车声望 '+pk.reward.reputationTotal+' · 能量 '+pk.reward.energyTotal+' · 扳手 '+pk.reward.wrenchesLeft);
   info.setAttribute('role','status');sheet.append(info);
  }
  sheet.dataset.outcome=mine.outcome;sheet.dataset.opponentOutcome=opponent.outcome;panel.append(sheet);
 }
 function render(){
  if(!panel||!validScope())return;stopFrame();renderGeneration++;panel.replaceChildren();panel.className='garage-pk-panel';header();const pk=current();
  if(pk){panel.dataset.pkId=pk.pkId;panel.dataset.status=pk.status;panel.dataset.version=String(data.version);if(pk.status==='pending')pending(pk);else if(pk.status==='active'||pk.status==='completed'){panel.className+=' garage-pk-racing';track(pk);if(pk.status==='completed')result(pk);}else{const text={rejected:'好友已拒绝邀请',cancelled:'比赛已取消',expired:'邀请已过期',disconnected:'比赛已结束'}[pk.status]||'比赛已结束';panel.append(node('p','garage-pk-ended',text),button('garage-pk-back','返回车库',returnGarage));}}
  else if(target)chooser();else panel.append(node('p','garage-pk-empty',data?'当前没有赛车PK':'正在读取赛车PK……'),button('garage-pk-back','返回车库',returnGarage));status();
 }
 function onProfile(value){
  if(!value?.account)return;const currentProfile=actorProfile;
  if(value.account===currentProfile.account&&Number.isSafeInteger(currentProfile.revision)&&(!Number.isSafeInteger(value.revision)||value.revision<currentProfile.revision))return;
  actorProfile=value;reconcile();
 }
 function init(options={}){
  config={...config,...options};actorProfile=options.profile||profile()||{};
  if(!initialized){initialized=true;root.addEventListener('box:profile',event=>onProfile(event.detail?.profile||event.detail));root.addEventListener('box:scenechange',()=>{leaving=true;stopScope();bound=null;});root.addEventListener('box:scenechanged',()=>{leaving=false;reconcile();});root.addEventListener('box:garage-pk',event=>{if(String(event.detail?.account)===String(profile()?.account)&&validScope())refresh();});root.addEventListener('box:social',()=>reconcile());root.addEventListener('box:logout',()=>{leaving=true;stopScope();bound=null;});root.addEventListener('pagehide',()=>{leaving=true;stopScope();bound=null;});}
  reconcile();return api;
 }
 const api={init,open,openChallenge,close,refresh,setOwner,onProfile,sceneChanged:()=>{leaving=false;reconcile();},get visible(){return opened;},get state(){return data;},get pk(){return current();}};root.BoxGaragePK=api;
})(window);
