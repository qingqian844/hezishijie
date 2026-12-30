/* Source-led garage tutorial/training. Racing and growth values come from the
   authenticated garage service; old personal transports retain their module. */
(function(root){
 'use strict';
 let settings={},profile={},state=null,catalog=null,layer=null,panel=null,mode='',selected='',busy=false,revision=0,readVersion=0,writeVersion=0,timer=0,clockOffset=0,focusBefore=null,errorText='',ready=false,queuedRead=false;
 let levelUp=null,taskReceipt=null;
 let meetBook=null,meetTotal=false,confirmMeet=false;
 let heroBook=null,heroPrevious=false,rankBook=null,askingRanks=false,flowerTab=false;
 let viewOwner='',ownerVersion=0,writeOwner='';
 // Browsing is local UI state. It never selects a car on the server, grants a
 // recorded car, or treats the appearance previews as owned/upgraded items.
 let carsPage=0,detailCarId='',detailReturn='garage';
 const CAR_BROWSER_ART='UI/garage/car-browser/',CARS_PER_PAGE=6;
 // Race physics are an isolated visual example. The guide's first challenge
 // records only the lesson gates; a standalone replay never sends any action.
 let raceDemo=null,raceDemoDone=false;
 const RACE_DEMO_ART='UI/garage/race-demo/';
 const DEMO_TIMING=Object.freeze({countdown:1800,running:1800,finishing:2400,garageReturn:650});
 const DEMO_LANES=Object.freeze([[320,435],[380,372],[440,308],[500,250],[560,199]]);
 const $=s=>document.querySelector(s),time=()=>Date.now()+clockOffset;
 const make=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls;if(text!==undefined)el.textContent=String(text);return el;};
 function button(cls,label,fn,disabled=false){const el=make('button',cls,label),view=revision,owner=ownerVersion,account=profile.account;el.type='button';el.disabled=disabled||viewBusy();el.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(!el.disabled&&el.isConnected&&view===revision&&owner===ownerVersion&&account===profile.account)fn();});return el;}
 const targetOwner=()=>String(root.BoxSocial?.ownerForScene?.('garage')||viewOwner||profile.account||root.BoxAPI?.getProfile?.()?.account||'');
 const readOnly=()=>targetOwner()!==String(profile.account)||state?.readOnly===true;
 const viewBusy=()=>busy&&writeOwner===targetOwner();
 const ownerName=()=>String(state?.owner?.name||root.BoxSocial?.owner?.name||'好友');
 function setOwner(value){const next=String(value||profile.account||root.BoxAPI?.getProfile?.()?.account||'');root.BoxGaragePK?.setOwner?.(next);root.BoxGarageWorkshop?.setOwner?.(next);if(next===viewOwner)return;viewOwner=next;ownerVersion++;state=null;selected='';queuedRead=false;clockOffset=0;errorText='';close();}
 function syncOwner(){setOwner(targetOwner());}
 const actual=n=>Number.isFinite(n)?n:'—',car=()=>state?.cars?.find(c=>c.instanceId===selected)||state?.cars?.find(c=>c.instanceId===state.selectedCarId)||state?.cars?.[0];
 const image=(src,cls,alt='')=>{const el=make('img',cls);el.src=src;el.alt=alt;el.draggable=false;el.addEventListener('error',()=>{el.hidden=true;});return el;};
 const {charmSrc,dressCar}=root.BoxGarageEntry;
 function carImage(row,cls,alt=''){
  const el=image(row?.image||APPLE,cls,alt);
  if(row?.paintId)el.dataset.paint=row.paintId;
  return dressCar(el,row?.charmId);
 }
 function accept(value){if(!value?.account||value.account!==profile.account)return false;if(Number.isSafeInteger(value.revision)&&Number.isSafeInteger(profile.revision)&&value.revision<profile.revision)return false;profile=value;settings.applyProfile?.(value);return true;}
 function adoptProfile(result){
  if(result?.profile?.account!==profile.account)return false;
  const latest=root.BoxAPI?.getProfile?.(),floor=Math.max(profile.revision||0,latest?.account===profile.account?latest.revision||0:0);
  if(Number.isSafeInteger(result.profile.revision)&&result.profile.revision<floor)return false;
  accept(result.profile);root.BoxAPI?.adopt?.(result.profile);return true;
 }
 function validTrainingReceipt(row){
  const s=row?.sports;
  return !!s&&s.kind==='training'&&s.itemId==='60014'&&typeof row.trainingId==='string'&&
   !!row.trainingId&&s.source===row.trainingId&&Number.isSafeInteger(s.week)&&
   Number.isSafeInteger(row.xp)&&row.xp>0&&Number.isSafeInteger(s.amount)&&s.amount===row.xp*10&&
   Number.isSafeInteger(s.total)&&s.total>=s.amount&&Number.isSafeInteger(s.plays)&&s.plays>0;
 }
 function checkFitted(result,body){
  if(body.action!=='fitCharm')return;
  const receipt=result?.fitted,row=result?.garage?.cars?.find(c=>c.instanceId===body.instanceId);
  if(!receipt||!row||result.garage.owner?.account!==profile.account||result.garage.readOnly!==false||
     receipt.instanceId!==body.instanceId||receipt.version!==body.version+1||receipt.charmId!==body.charmId||
     row.charmVersion!==receipt.version||(row.charmId??'')!==body.charmId||
     (body.charmId&&!result.garage.charmCase?.owned?.includes(body.charmId)))
   throw Error('车饰回执与本次装饰不符，请重新打开车库。');
 }
 function validIncident(row,book){
  const event=row?.incident,offer=book?.incidents?.find(e=>e.id===event?.id);
  return !!offer&&typeof row.trainingId==='string'&&!!row.trainingId&&typeof row.instanceId==='string'&&
   event.name===offer.name&&event.tenths===offer.tenths&&Number.isSafeInteger(offer.tenths)&&offer.tenths>0&&
   Number.isSafeInteger(event.baseXp)&&event.baseXp>0&&row.xp===Math.floor(event.baseXp*event.tenths/10)&&
   (row.sports===undefined||validTrainingReceipt(row));
 }
 function validTrainingBill(row,book){
  const bill=row?.payment,item=book?.modes?.find(m=>m.id===bill?.mode);
  if(!item||row.quick!==true||row.crystalsUsed!==0||!row.trainingId||!row.instanceId||
     typeof bill.receiptId!=='string'||!bill.receiptId||typeof bill.requestId!=='string'||!bill.requestId)return false;
  const left=bill.readyAt-bill.paidAt;
  return [bill.readyAt,bill.paidAt,bill.price,bill.balanceBefore,bill.balanceAfter,bill.walletRevision].every(Number.isSafeInteger)&&
   left>0&&left<=item.durationMs&&bill.price===Math.ceil(left/60000)&&bill.walletRevision>0&&
   bill.balanceAfter>=0&&bill.balanceBefore-bill.balanceAfter===bill.price&&
   (row.incident?validIncident(row,book)&&row.incident.baseXp===item.xp:row.xp===item.xp)&&
   (row.sports===undefined||validTrainingReceipt(row));
 }
 function checkTrainingBill(result,body,task){
  const row=result?.training,bill=row?.payment,saved=result?.garage?.lastPaidTraining;
  if(body.action!=='crystalFinish'){
   if(bill!==undefined)throw Error('这次训练没有选择盒晶加速。');
   return;
  }
  if(!task?.crystalSpeed||!validTrainingBill(row,catalog)||bill.mode!==task.mode||bill.readyAt!==task.readyAt||
     bill.price!==body.price||bill.walletRevision!==body.walletRevision+1||bill.requestId!==body.requestId||
     typeof result.replayed!=='boolean'||!result.replayed&&(bill.balanceBefore!==trainingQuote?.balance||
      saved?.trainingId!==row.trainingId||saved.instanceId!==row.instanceId||saved.xp!==row.xp||
      saved.sports?.amount!==row.sports?.amount||saved.incident?.id!==row.incident?.id||
      Object.keys(bill).some(key=>saved.payment?.[key]!==bill[key])))
   throw Error('未能核对本次加速，请重读训练记录。');
 }
 function checkTraining(result,body){
  if(body.action==='train'){
   const row=result?.training;
   const active=result?.garage?.trainingList||[result?.garage?.training];
   if(!row||row.instanceId!==body.instanceId||row.incident!==body.incident||
      !active.some(t=>t?.trainingId===row.trainingId&&t.instanceId===body.instanceId&&t.incident===body.incident))
    throw Error('未能核对训练车辆，请重读车库。');
  }
  if(!['finishTraining','quickFinish','crystalFinish'].includes(body.action))return;
  const row=result?.training;
  const task=trainings().find(t=>t.trainingId===body.trainingId);
  checkTrainingBill(result,body,task);
  const saved=result?.garage?.lastIncident;
  if(!row||task&&row.instanceId!==task.instanceId||row.trainingId!==body.trainingId||typeof row.quick!=='boolean'||row.quick!==(body.action!=='finishTraining')||
     task&&!!row.incident!==!!task.incident||
     row.incident!==undefined&&(!validIncident(row,catalog)||task&&task.xp!==row.incident.baseXp||
      typeof result.replayed!=='boolean'||!result.replayed&&(saved?.trainingId!==row.trainingId||
       saved.instanceId!==row.instanceId||saved.incident?.id!==row.incident?.id||saved.xp!==row.xp||
       saved.sports?.amount!==row.sports?.amount))||
     row.sports!==undefined&&(!validTrainingReceipt(row)||typeof result.replayed!=='boolean'))
   throw Error('训练回执与本次训练不符，请重新读取车库。');
 }
 function taskPaid(log,task){
  return log.claimed.find(row=>row.taskId===task.id);
 }
 function verifyStars(garage){
  const log=garage?.tasks;
  if(!log)return;
  const cards=log.stars;
  const bad=()=>{throw Error('小车任务进度需要重新核对。');};
  if(garage.readOnly||!Array.isArray(cards)||cards.length!==2||!Array.isArray(log.claimed))bad();
  const ids=['garage-first-output','garage-energy-output','garage-collect-five'];
  const unlocked=ids.every((id,i)=>log.claimed[i]?.taskId===id&&log.claimed[i].receiptId&&
   Number.isSafeInteger(log.claimed[i].claimedAt))&&new Set(log.claimed.slice(0,3).map(r=>r.receiptId)).size===3;
  for(let i=0;i<2;i++){
   const step=cards[i],id=i?'garage-collect-ten':'garage-collect-five';
   if(step?.star!==i+1||step.id!==id||step.target!==5*(i+1)||
      !Number.isSafeInteger(step.progress)||step.progress<0||step.progress>step.target||
      step.reward?.energy!==200*(i+1)||step.reward.garageXp!==20*(i+1)||step.reward.wrenches!==3*(i+1))bad();
   const receipt=taskPaid(log,step),open=i?unlocked&&cards[0].status==='claimed':log.active?.id===id;
   if(receipt){
    if(typeof receipt.receiptId!=='string'||!receipt.receiptId||!Number.isSafeInteger(receipt.claimedAt)||
       step.status!=='claimed'||step.progress!==step.target||log.active||
       i&&(!open||receipt.firstReceipt!==taskPaid(log,cards[0]).receiptId||
          ['server','energy','xp','wrenches'].some(k=>!Number.isSafeInteger(receipt[k])||receipt[k]<0)))bad();
   }else if(step.status!==(!open?'locked':step.progress===step.target?'ready':'active')||
      !open&&step.progress!==0||!i&&open&&step.progress!==log.active.progress)bad();
  }
 }
 function checkTask(result,body){
  if(!['claimStarTask','claimTask'].includes(body.action))return;
  const task=body.action==='claimStarTask'?state?.tasks?.stars[1]:state?.tasks?.active;
  const g=result?.garage,r=result?.taskReceipt;
  verifyStars(g);
  const row=task&&g?.tasks&&taskPaid(g.tasks,task);
  const bad=()=>{throw Error('未能核对小车奖励，请刷新进度。');};
  if(!task||!row||task.id!==body.taskId||g.owner?.account!==profile.account||r?.taskId!==task.id||
     !row.receiptId||row.receiptId!==r.receiptId||r.claimedAt!==row.claimedAt||r.name!==task.name||
     ['energy','garageXp','wrenches'].some(k=>r.reward?.[k]!==task.reward[k]))bad();
  if(body.action==='claimStarTask'){
   if(typeof result.replayed!=='boolean'||r.firstReceipt!==body.firstReceipt||!Number.isSafeInteger(r.server)||
      !result.replayed&&r.server!==body.server||['energy','xp','wrenches','firstReceipt','server'].some(k=>r[k]!==row[k]))bad();
   for(const [key,value]of [['energy','energy'],['xp','garageXp'],['wrenches','wrenches']]){
    if(!Number.isSafeInteger(r[key])||r[key]<0||!result.replayed&&r[key]+task.reward[value]!==g[key])bad();
   }
  }
 }
 function adoptGarage(result,owner,ownerToken){
  if(ownerToken!==ownerVersion||owner!==targetOwner())return false;
  if(result.garage?.owner?.account!==owner||result.garage.readOnly!==(owner!==profile.account)||result.readOnly!==result.garage.readOnly)throw Error('车库房主资料无效，请重新读取');
  verifyStars(result.garage);
  const clock=result.garage.newCar;
  if(clock!==undefined&&(result.readOnly||!Number.isSafeInteger(clock?.startedAt)||!Number.isSafeInteger(clock.readyAt)||
     ![60000,1200000].includes(clock.readyAt-clock.startedAt)))throw Error('新车时间无效，请重新读取车库。');
  if(!validRetirement(result.garage))throw Error('退役记录需要重新核对。');
  if(!validParking(result.garage))throw Error('车位安排有变化，请重新读取车库。');
  if(result.garage.trainingResult!==undefined&&(result.readOnly||!validTrainingReceipt(result.garage.trainingResult)))
   throw Error('训练积分记录无效，请重新读取车库。');
  const wallet=result.garage.trainingWallet;
  if(wallet!==undefined&&(result.readOnly||!Number.isSafeInteger(wallet?.balance)||wallet.balance<0||
     !Number.isSafeInteger(wallet.revision)||wallet.revision<0))throw Error('盒晶余额无效，请重读车库。');
  if(result.garage.lastPaidTraining!==undefined&&(result.readOnly||!validTrainingBill(result.garage.lastPaidTraining,result.catalog||catalog)))
   throw Error('训练加速记录无效，请重新读取车库。');
  if(result.garage.lastIncident!==undefined&&(result.readOnly||!validIncident(result.garage.lastIncident,result.catalog||catalog)))
   throw Error('突发事件记录无效，请重新读取车库。');
  state=result.garage;if(result.catalog)catalog=result.catalog;if(Number.isFinite(result.serverTime))clockOffset=result.serverTime-Date.now();
  if(!layer&&!busy)syncLot();return true;
 }
 function onWorkshopUpdate(result){
  const account=profile.account;
  if(!catalog||busy||layer||root.BoxScenes?.current!=='garage'||targetOwner()!==account||result?.profile?.account!==account||result.profile.revision<profile.revision)return;
  readVersion++;
  // The workshop has already verified the response and adopted the actor.
  // Reuse only the garage snapshot, not its different catalog.
  adoptGarage({garage:result.garage,readOnly:false,serverTime:result.serverTime},account,ownerVersion);
 }
 function error(err){errorText=err?.message||'连接服务器失败，请重试';render();settings.onError?.(err);}
 async function reload(){
  syncOwner();const owner=targetOwner(),ownerToken=ownerVersion;if(viewBusy()){queuedRead=true;return null;}const token=++readVersion,account=profile.account;
  try{if(!root.BoxAPI?.request)throw Error('连接服务器失败，请重试');const result=await root.BoxAPI.request('/api/garage'+(owner!==account?'?owner='+encodeURIComponent(owner):''),{adoptProfile:false});if(token!==readVersion||account!==profile.account||ownerToken!==ownerVersion||owner!==targetOwner())return null;
   // A reply can disappear after commit. Only recover the exact training
   // being viewed, never another car's result or an older incident.
   const prior=['training','trainingConfirm'].includes(mode)?focusedTask():null;
   if(adoptProfile(result)&&adoptGarage(result,owner,ownerToken)){
    if(prior?.crystalSpeed&&state.lastPaidTraining?.trainingId===prior.trainingId&&state.lastPaidTraining.instanceId===prior.instanceId)
     mount('trainingBill','盒晶加速收据');
    else if(prior?.incident&&state.lastIncident?.trainingId===prior.trainingId&&state.lastIncident.instanceId===prior.instanceId)
     mount('incidentResult','训练结果');
    else render();
   }
   return result;}
  catch(err){if(token===readVersion&&ownerToken===ownerVersion&&owner===targetOwner()&&layer)error(err);return null;}
 }
 async function action(body){
  syncOwner();if(busy||readOnly())return null;busy=true;writeOwner=targetOwner();readVersion++;errorText='';render();const token=++writeVersion,account=profile.account,view=revision,ownerToken=ownerVersion,owner=writeOwner;
  try{if(!root.BoxAPI?.request)throw Error('连接服务器失败，请重试');const result=await root.BoxAPI.request('/api/garage/action',{method:'POST',body,adoptProfile:false});if(token!==writeVersion||account!==profile.account)return null;if(body.action==='sprayCar'){
    if(view!==revision||ownerToken!==ownerVersion||owner!==targetOwner()||!sprayDesk||sprayDesk.epoch!==sprayRoom())return null;
    checkSpray(result,body);
   }
   checkTask(result,body);checkRetirement(result,body);checkParking(result,body);checkSnow(result,body);checkRanks(result,body);checkEvening(result,body);checkMeetHat(result,body);checkTraining(result,body);checkFitted(result,body);checkCourse(result,body);checkStation(result,body);checkRoad(result,body);if(!adoptProfile(result))return null;if(ownerToken!==ownerVersion||owner!==targetOwner())return null;if(!adoptGarage(result,owner,ownerToken))return null;if(layer&&view===revision){if(['claimEvening','claimMeetHat'].includes(body.action)&&mode==='meet'){meetBook=result.heroMeet;confirmMeet=false;}if(result.heroes&&mode==='heroes')heroBook=result.heroes;if(['rankVisibility','flowerVisibility'].includes(body.action)&&mode==='ranks'){rankBook=result.ranks;askingRanks=false;flowerTab=body.action==='flowerVisibility';}if(result.levelUp)levelUp=result.levelUp;if(result.taskReceipt)taskReceipt=result.taskReceipt;if(result.production)production=result.production;}return result;}
  catch(err){
   if(token===writeVersion&&account===profile.account&&ownerToken===ownerVersion&&owner===targetOwner()){
    if(body.action==='sprayCar'&&view===revision&&sprayDesk&&[400,404,409].includes(err.status)&&
       !(sprayDesk.retry&&err.code==='GARAGE_SPRAY_ROOM'))saveSpray(body,true);
    const uncertain=mode==='tasks'&&['claimStarTask','claimTask'].includes(body.action)&&(!err?.status||err.status>=500);
    error(uncertain?Error('还没确认奖励，请点右上角「刷新进度」核对。'):err);
   }
   return null;
  }
  finally{if(token===writeVersion){busy=false;render();if(!layer)syncLot();if(queuedRead){queuedRead=false;if(layer)reload();}}}
 }
 function close(){addingQuote=null;sprayDesk=null;snowOrder=null;retirement=null;bayOrder=null;bayNotice='';trainingQuote=null;rankBook=null;askingRanks=false;flowerTab=false;meetBook=null;confirmMeet=false;meetTotal=false;coachState=null;heroBook=null;counter=null;revision++;readVersion++;clearInterval(timer);timer=0;raceDemo=null;lesson=null;lessonAward=null;quickPrompt=false;levelUp=null;taskReceipt=null;carsPage=0;detailCarId='';detailReturn='garage';layer?.remove();layer=null;panel=null;mode='';if(focusBefore?.isConnected)focusBefore.focus();focusBefore=null;production=null;syncLot();}
 function mount(next,title){
  addingQuote=null;
  clearLot();production=null;
  if(next!=='spray')sprayDesk=null;
  if(next!=='tasks'){starConfirm=false;taskReceipt=null;}
  if(next!=='tune')snowOrder=null;
  if(next!=='retire')retirement=null;
  if(next!=='parking')bayOrder=null;
  if(next!=='trainingConfirm')trainingQuote=null;
  if(next!=='exchange')counter=null;
  if(next!=='coachView')coachState=null;
  clearInterval(timer);timer=0;errorText='';quickPrompt=false;if(next!=='lesson')lesson=null;if(next!=='guide')lessonAward=null;if(next!=='raceDemo')raceDemo=null;revision++;readVersion++;mode=next;
  if(!layer){settings.stopMovement?.();focusBefore=document.activeElement;layer=make('div','garage-growth-layer');layer.id='garageGrowthLayer';($('#mapContainer')||document.body).append(layer);}
  layer.replaceChildren();panel=make('section','garage-growth-panel garage-growth-'+next);panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',title);panel.tabIndex=-1;layer.append(panel);
  layer.onpointerdown=e=>e.stopPropagation();layer.onmousedown=e=>e.stopPropagation();layer.onclick=e=>e.stopPropagation();
  layer.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();if(mode==='spray'&&!viewBusy())sprayBack();else if(mode==='exchange'&&(counter?.choice||counter?.receipt)){counterBack();}else if(panel.querySelector('.garage-road-dialog'))render();else if(levelUp){levelUp=null;render();}else close();}else if(e.key==='Tab'){const scope=panel.querySelector('.garage-growth-level-up')||panel.querySelector('.garage-road-dialog')||panel,list=[...scope.querySelectorAll('button:not(:disabled),select:not(:disabled),[tabindex="0"]')].filter(el=>!el.hidden);if(!list.length){e.preventDefault();panel.focus();}else if(e.shiftKey&&(document.activeElement===list[0]||document.activeElement===panel)){e.preventDefault();list.at(-1).focus();}else if(!e.shiftKey&&(document.activeElement===list.at(-1)||document.activeElement===panel)){e.preventDefault();list[0].focus();}}};
  render();panel.focus();return panel;
 }
 function status(){const el=make('div','garage-growth-status',errorText||(viewBusy()?'请稍候…':''));el.setAttribute('role',errorText?'alert':'status');el.setAttribute('aria-live','polite');return el;}
 function header(title){panel.append(make('h2','garage-growth-title',title),button('garage-growth-close','关闭',close));if(readOnly())panel.append(make('p','garage-growth-owner','正在参观 '+ownerName()+' 的车库 · 只读'));}
 let wrenchTimer=0;
 function stopWrenchClock(){
  if(wrenchTimer)root.clearTimeout?.(wrenchTimer);
  wrenchTimer=0;
 }
 // Display the server's next tick. The counter can only change on a fresh
 // read or action response, never by completing a browser timer.
 function bindWrenches(holder){
  const info=state?.wrenchClock;
  if(!info||readOnly()||!Number.isSafeInteger(info.cap)||!Number.isSafeInteger(info.intervalMs))return;
  holder.title='扳手每 '+info.intervalMs/60000+' 分钟恢复一把，自动恢复至 '+info.cap+' 把';
  if(!Number.isSafeInteger(info.nextAt)||!root.setTimeout)return;
  const account=profile.account,owner=ownerVersion,clock=make('small','garage-wrench-clock');
  holder.append(clock);
  stopWrenchClock();
  const tick=()=>{
   const left=Math.max(0,Math.ceil((info.nextAt-time())/1000));
   clock.textContent=left?'+1 '+String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0'):'正在恢复';
   wrenchTimer=root.setTimeout(async()=>{
    if(!clock.isConnected||owner!==ownerVersion||account!==profile.account||readOnly())return;
    if(time()<info.nextAt){tick();return;}
    wrenchTimer=0;
    if(viewBusy())return;
    const result=await reload();
    if(!result&&clock.isConnected){clock.textContent='请刷新';return;}
    if(owner===ownerVersion&&account===profile.account&&root.BoxGarageWorkshop?.visible)
     root.BoxGarageWorkshop.refresh?.();
   },left?Math.min(1000,Math.max(100,info.nextAt-time()+25)):1200);
  };
  tick();
 }
 function hud(){
  const bar=make('div','garage-growth-hud');[['LV',state?.level],['扳手',state?.wrenches],['能量',state?.energy],['蛋晶',state?.eggCrystals],[readOnly()?'我的盒币':'盒币',profile.coins]].forEach(([label,value])=>{
   const item=make('span','garage-growth-resource',label+' '+actual(value));
   if(label==='扳手')bindWrenches(item);
   bar.append(item);
  });panel.append(bar);
 }
 function selectedCar(cls='garage-growth-car',onClick=openModes){
  const row=car();if(!row)return make('div','garage-growth-empty',readOnly()?'这位好友的车库还没有赛车':'还没有赛车，领取跑跑准备的装备吧！');
  const el=button(cls,row.name,onClick);el.textContent='';el.append(carImage(row,'garage-growth-car-image',row.name),make('span','garage-growth-car-name',row.name+' LV'+actual(row.level)));return el;
 }
 function toolbar(){
  const guest=readOnly(),bar=make('nav','garage-growth-toolbar');bar.append(button('garage-growth-tool','小车攻略',openGuide,guest),button('garage-growth-tool','小车任务',openTasks,guest),button('garage-growth-tool','训练',openModes,guest||!car()||state?.race?.status==='active'),button('garage-growth-tool','比赛',()=>openRaceGuide(),guest||!car()||!!state?.training||state?.race?.status==='active'),button('garage-growth-tool','设备',()=>mount('equipment','车库设备'),guest),button('garage-growth-tool','补给',()=>mount('supply','车库补给'),guest),button('garage-growth-tool garage-growth-workshop-market','车库市场',()=>root.BoxGarageWorkshop?.openMarket?.(),guest||!root.BoxGarageWorkshop?.openMarket),button('garage-growth-tool','礼包',()=>{close();root.BoxTimedEvents?.openGarageGifts?.();},guest||!root.BoxTimedEvents?.openGarageGifts),button('garage-growth-tool','交通工具',()=>{close();settings.onOpenTransport?.();},!settings.onOpenTransport));if(guest)bar.append(button('garage-growth-tool','查看赛车',openCars));panel.append(bar);
 }
 function winterCar(row){
  return row&&catalog?.snowSeries?.find(m=>m.id===row.id&&m.tier===(row.tuneTier??0));
 }
 const transportRacer=row=>/^410000(?:5[5-9]|60)$/.test(row?.id);
 function canCustomize(row){
  return !!row&&(transportRacer(row)||!!winterCar(row)||['appleCar','41000001'].includes(row.id)||!!catalog?.classicCars?.some(offer=>offer.id===row.id)||!!catalog?.iceCream?.offers?.some(offer=>offer.id===row.id));
 }
 function nativeGarage(){
  // The original pieces (131) show a tool arm, console, paint booth, red
  // machine and steering wheel. Treat them as local shortcuts to real panels,
  // not as five invented production devices with their own timers.
  const scenery=make('div','garage-growth-native-scenery'),row=car(),guest=readOnly();
  const idle=!state?'正在读取车库':!row?'请先领取赛车装备':state.training||state.race?.status==='active'?'请先结束训练或比赛':'';
  const custom=idle||(!canCustomize(row)?'该赛车尚不能改装':'');
  const customize=open=>inGarage(()=>{
   if(car()?.instanceId!==row.instanceId||state?.training||state?.race?.status==='active'||!canCustomize(car()))return;
   detailReturn='garage';open(row.instanceId);
  });
  const parts=[
   ['repair-arm','机械臂','赛车研发','查看研发材料和进度',goResearch,!root.BoxGarageWorkshop?.openResearch?'研发台尚未就绪':''],
   ['screen-workbench','工作台','赛车改装','查看零件和品质',()=>customize(openTune),custom],
   ['capsule-platform','喷漆台','小车装饰','预览好友赛涂装',()=>customize(openPaint),custom],
   ['red-machine','红色设备','车库设备','查看基础设备和十类设备',openEquipment,''],
   ['steering-emblem','方向盘','小车比赛','挑战赛和拉力赛',openRaceGuide,idle]
  ];
  for(const [part,name,label,tip,open,blocked] of parts){
   const reason=guest?'参观好友车库 · 只读':!state?'正在读取车库':blocked;
   const item=button('garage-growth-native-part garage-growth-native-'+part,'',()=>{
    if(!readOnly()&&state&&mode==='garage'&&!viewBusy())open();
   },!!reason);
   item.setAttribute('aria-label',name+'：'+label+(reason?'，'+reason:''));
   const hint=make('span','garage-growth-native-tip',label+'\n'+(reason||tip));hint.setAttribute('role','tooltip');
   item.append(image('UI/garage/native-collection/'+part+'.png','garage-growth-native-art'),make('span','garage-part-label',label),hint);
   scenery.append(item);
  }
  panel.append(scenery);
 }
 // One vehicle instance per space. Changing the active training preview
 // only swaps two display positions. Visitors never see private timers.
 let bayNumber=2,bayPage=0,bayOrder=null,bayNotice='';
 function validParking(garage){
  const p=garage.parking;
  if(!p)return p===undefined;
  if(!Array.isArray(p.spaces)||p.spaces.length!==6||
     (garage.readOnly?p.version!==undefined:!Number.isSafeInteger(p.version)||p.version<0))return false;
  const used=new Set(),first=garage.selectedCarId??garage.cars?.[0]?.instanceId??'';
  return p.spaces.every((s,i)=>{
   if(!s||s.id!==i+1||!Number.isSafeInteger(s.level)||s.level<1||typeof s.open!=='boolean'||
     typeof s.instanceId!=='string'||i===0&&s.instanceId!==first||s.open&&garage.level<s.level)return false;
   if(!s.instanceId)return true;
   if(!s.open||used.has(s.instanceId)||!garage.cars.some(c=>c.instanceId===s.instanceId))return false;
   used.add(s.instanceId);return true;
  });
 }
 function checkParking(result,body){
  if(body.action!=='parkCar')return;
  const r=result?.parked,p=result?.garage?.parking,old=state?.parking;
  const from=body.instanceId?old?.spaces.find(s=>s.instanceId===body.instanceId)?.id:undefined;
  if(!r||!p||!old||result.garage.owner?.account!==profile.account||result.garage.readOnly!==false||
    r.requestId!==body.requestId||r.previousId!==body.previousId||r.space!==body.space||
    r.instanceId!==body.instanceId||r.version!==body.version+1||p.version!==r.version||typeof result.replayed!=='boolean'||
    p.spaces?.[body.space-1]?.instanceId!==body.instanceId||r.prior!==undefined&&
     (r.prior===1||p.spaces?.[r.prior-1]?.instanceId!==body.previousId)||
    old.version===body.version&&(from!==r.prior||old.spaces.some(s=>
     s.id!==body.space&&s.id!==from&&p.spaces?.[s.id-1]?.instanceId!==s.instanceId)))
   throw Error('未核对到这次车位变动，请重读车位。');
 }
 function extraSpaces(pin,guest,first,fleet){
  if(!state.parking)return;
  const spaces=state.parking.spaces,top=spaces[0].instanceId;
  for(const slot of spaces.slice(1)){
   if(!slot.open)continue;
   const id=slot.instanceId===first.instanceId?top:slot.instanceId;
   const parked=ownedCars().find(c=>c.instanceId===id);
   if(!parked)continue;
   if(slot.id===2)fleet.dataset.moved='yes';
   const active=!guest&&taskFor(id),label=active?(remaining(active)?'训练中':'训练完成'):'';
   const vehicle=pin('garage-floor-parked',slot.id+' 号车位 · '+parked.name+' LV'+parked.level+(label?' · '+label:''),
    ()=>openCarDetails(id));
   vehicle.dataset.space=String(slot.id);
   vehicle.append(carImage(parked,'garage-parked-img'),make('b','garage-parked-tag',label||String(slot.id)));
  }
  if(!guest)pin('garage-floor-parking','安排车位',()=>openParking()).append(make('b','','车位'));
 }
 function openParking(target,proposal){
  syncOwner();
  if(!parallelRoom()||viewBusy())return false;
  const spaces=state?.parking?.spaces||[];
  bayNumber=spaces.find(s=>s.id===target&&s.id>1)?.id||spaces.find(s=>s.id>1&&s.open&&!s.instanceId)?.id||2;
  bayPage=0;bayNotice='';bayOrder=null;mount('parking','安排车位');
  const view=revision,owner=ownerVersion;
  reload().then(result=>{
   if(!proposal||view!==revision||owner!==ownerVersion||mode!=='parking'||!parallelRoom()||
      bayNumber!==target||bayOrder||viewBusy()||!result||result.garage!==state)return;
   const p=state.parking,space=p?.spaces[target-1],id=proposal.instanceId;
   // Never turn a request to use a free space into a swap.
   if(!space?.open||space.instanceId||p.version!==proposal.version||!atBay(id)||
      proposal.jobId!==atBay(id).researchJobId||
      p.spaces.some(s=>s.instanceId===id)||state.training||state.newCar&&state.incomingPark!==id||state.race?.status==='active'){
    bayNotice='车位或车辆状态已变，请重新选择。';render();return;
   }
   bayPage=Math.floor(ownedCars().filter(c=>c.instanceId!==p.spaces[0].instanceId).findIndex(c=>c.instanceId===id)/3);
   changeBay(id);
  });
  return true;
 }
 const atBay=id=>ownedCars().find(c=>c.instanceId===id);
 function bayName(id){
  const row=atBay(id);
  return row?row.name+' #'+String(ownedCars().indexOf(row)+1).padStart(2,'0'):'空车位';
 }
 function changeBay(id){
  const p=state.parking,slot=p.spaces[bayNumber-1];
  if(!slot.open||!parallelRoom()||viewBusy()||slot.instanceId===id)return;
  const requestId=root.crypto?.randomUUID?.()||'space-'+Date.now()+'-'+Math.random().toString(36).slice(2);
  bayOrder={action:'parkCar',version:p.version,requestId,space:bayNumber,previousId:slot.instanceId,instanceId:id};
  bayNotice='';render();
 }
 function askBay(card){
  const quote=bayOrder,{space,instanceId:id,previousId}=quote,rev=revision;
  const prior=id&&state.parking.spaces.find(s=>s.instanceId===id);
  const text=!id?'收回'+bayName(previousId):'把'+bayName(id)+'停到 '+space+' 号位';
  const after=prior?(previousId?bayName(previousId)+'换到 '+prior.id+' 号位。':prior.id+' 号位将空出。'):
   id&&previousId?bayName(previousId)+'将收回车库。':'藏车、经验和装饰都会保留。';
  card.append(make('h3','','核对车位'),carImage(atBay(id||previousId),'garage-bay-preview'),
    make('strong','',text+'？'),make('p','',after));
  const controls=make('div','garage-bay-buttons');
  controls.append(button('garage-bay-back','再想想',()=>{bayOrder=null;render();}),
   button('garage-bay-go',id?'确认停放':'确认收回',async()=>{
    if(bayOrder!==quote||!parallelRoom()||state.parking?.version!==quote.version)return;
    const result=await action(quote);
    if(!result||rev!==revision||!layer||bayOrder!==quote)return;
    bayNotice=(id?bayName(id)+'已停到 '+space+' 号位。':'已收回'+bayName(previousId)+'。');
    bayOrder=null;render();
   },state.parking.version!==quote.version||!parallelRoom()));
  card.append(controls);
 }
 function parking(){
  header('安排车位');hud();
  const p=state?.parking;
  panel.append(button('garage-growth-back','返回车库',close),button('garage-bay-read','重读车位',()=>{
   bayOrder=null;bayNotice='';errorText='';render();reload();
  }),status());
  if(!p||!parallelRoom())return;
  const board=make('div','garage-bays-board'),rack=make('section','garage-bay-spaces'),card=make('section','garage-bay-cars');
  const slot=p.spaces[bayNumber-1],occupied=!!state.training||!!state.newCar||state.race?.status==='active';
  const incoming=state.newCar&&!state.training&&state.race?.status!=='active'&&state.incomingPark;
  for(const s of p.spaces){
   const row=atBay(s.instanceId),locked=!s.open;
   const tile=button('garage-bay-slot','',()=>{
    bayNumber=s.id;bayPage=0;bayNotice='';render();
   },!!bayOrder||s.id===1);
   tile.dataset.space=String(s.id);
   tile.setAttribute('aria-pressed',String(s.id===bayNumber));
   tile.setAttribute('aria-label',s.id+' 号车位');
   tile.append(make('b','',s.id+' 号车位'));
   if(row)tile.append(carImage(row,'garage-bay-thumb'));
   else tile.append(make('strong','',locked?s.level+' 级':'空位'));
   tile.append(make('small','',s.id===1?'当前赛车':row?bayName(s.instanceId):
    locked?(s.card==='green'?'绿色车位卡':s.card==='red'?'红色车位卡':'等级未到'):'可以停放'));
   rack.append(tile);
  }
  board.append(rack,card);panel.append(board);
  if(bayOrder){askBay(card);return;}
  if(!slot.open){
   const cardName=slot.card==='green'?'绿色车位卡':slot.card==='red'?'红色车位卡':'';
   card.append(make('h3','',bayNumber+' 号车位'),make('strong','',cardName||'等级车位'),
    make('p','','车库达到 '+slot.level+' 级'+(cardName?'后还需使用车位卡。':'自动开放。')));
   if(cardName&&root.BoxGarageWorkshop?.openParkingCards){
    const actions=make('div','garage-bay-buttons');
    actions.append(button('garage-bay-go','去市场看车位卡',()=>root.BoxGarageWorkshop.openParkingCards()));
    card.append(actions);
   }
   return;
  }
  const choices=ownedCars().filter(c=>c.instanceId!==p.spaces[0].instanceId);
  const pages=Math.max(1,Math.ceil(choices.length/3));
  bayPage=Math.min(bayPage,pages-1);
  card.append(make('h3','',bayNumber+' 号位 · 选择藏车'));
  const cars=make('div','garage-bay-choices');
  for(const row of choices.slice(bayPage*3,bayPage*3+3)){
   const id=row.instanceId,where=p.spaces.find(s=>s.instanceId===id);
   const entry=button('garage-bay-pick','',()=>changeBay(id),occupied&&incoming!==id||id===slot.instanceId);
   entry.append(carImage(row,'garage-bay-choice'),make('b','',bayName(id)),
    make('small','',row.level+' 级 · '+(where?where.id+' 号位':'在库')));
   cars.append(entry);
  }
  if(!choices.length)cars.append(make('p','','当前赛车停在 1 号位。研发新车或在市场买车，就可以停到这里。'));
  card.append(cars);
  const tools=make('div','garage-bay-buttons');
  tools.append(button('','上一页',()=>{bayPage--;render();},bayPage===0),
   make('span','',(bayPage+1)+'/'+pages),
   button('','下一页',()=>{bayPage++;render();},bayPage+1===pages),
   button('garage-bay-take','收回',()=>changeBay(''),occupied||!slot.instanceId));
  const tip=make('p','garage-bay-notice',bayNotice||(incoming?'还有车在研发，可先安放刚收取的新车。':state.newCar?'请先在右下角「新车」收车。':occupied?'训练或比赛结束后可调整。':'收回车库会保留经验和装饰。'));
  tip.setAttribute('role','status');card.append(tools,tip);
 }
 let production=null,lot=null,lotTimer=0;
 let carClock=0;
 function clearLot(){
  if(carClock)root.clearTimeout?.(carClock);
  carClock=0;
  stopWrenchClock();
  if(lotTimer)root.clearTimeout?.(lotTimer);
  lotTimer=0;lot?.remove();lot=null;
 }
 // The floor belongs to the current host. It never collects on hover,
 // changes vehicles on load, or routes a visitor into an owner's actions.
 function syncLot(){
  clearLot();
  const map=$('#mapContainer');
  if(layer||!map||!state||!catalog||root.BoxScenes?.current!=='garage'||state.owner?.account!==targetOwner())return;
  const owner=targetOwner(),token=ownerVersion,guest=readOnly();
  // The floor temporarily shows the actual training car without selecting
  // it for future races. A ready task takes priority over a later start.
  const tasks=guest?[]:trainings(),visibleTask=tasks.find(t=>!remaining(t))||tasks[0];
  const parked=ownedCars().find(c=>c.instanceId===(visibleTask?.instanceId||state.selectedCarId))||ownedCars()[0];
  lot=make('div','garage-floor');lot.id='garagePlayerLot';const area=lot;
  function pin(cls,label,press){
   const control=button('scene-hotspot garage-floor-pin '+cls,'',()=>{
    if(area===lot&&area.isConnected&&token===ownerVersion&&owner===targetOwner()&&root.BoxScenes.current==='garage'&&!layer){
     root.BoxGame?.closePanels?.();press();
    }
   });
   control.setAttribute('aria-label',label);control.title=label;lot.append(control);return control;
  }
  if(parked){
   lot.append(prop('bays','garage-floor-bays'));
   const carPin=pin('garage-floor-apple',parked.name+' LV'+parked.level,()=>openCarDetails(parked.instanceId));
   carPin.append(carImage(parked,'garage-floor-car'));
   const fleet=pin('garage-floor-fleet',guest?'好友赛车':'我的赛车',openCars);fleet.append(make('b','',guest?'好友赛车':'我的赛车'));
   extraSpaces(pin,guest,parked,fleet);
  }
  if(!guest){
   const friends=pin('garage-floor-friends','好友',openGarageFriends);
   friends.append(make('i',''),make('b','garage-floor-tag','好友'));
   const pendingSpray=sprayPalette()&&sprayOrders().values().next().value;
   if(pendingSpray)pin('garage-floor-spray','核对喷枪原单',()=>openSpray(pendingSpray.instanceId,true)).textContent='喷枪核单';
   const ranking=pin('garage-floor-ranks','小车神排行榜',openRanks);
   ranking.append(prop('flags'),make('b','','排行'));
   if(state.meetEvent){
    const entry=pin('garage-floor-meet','赛车英雄会 · 好友赛',()=>openMeet());
    entry.append(make('i',''),make('b','','英雄会'));
   }
   if(root.BoxGarageEntry.flowerDates(state.flowerEvent)){
    const hint=pin('garage-floor-flower','勇夺小红花',()=>openRanks(true));
    hint.textContent='小红花';
    ranking.title='小车神和小红花排行榜';
   }
   const log=state.tasks;
   if(log){
    const base=log.active?.source&&log.active;
    const entry=pin('garage-floor-task',base?'小车任务：'+base.name:'小车任务：入门',()=>openTasks(0));
    entry.append(prop('checklist'),make('b','',base?.ready?'领奖':'任务'));entry.dataset.ready=String(!!base?.ready);
    const ready=log.stars.some(s=>s.status==='ready');
    const stars=pin('garage-floor-task garage-floor-stars','小车任务：星级任务',()=>openTasks('stars'));
    stars.append(prop('checklist'),make('i','','★'),make('b','',ready?'领奖':'星级'));
    stars.dataset.ready=String(ready);
   }
   if(root.BoxGarageWorkshop?.openMarket){
    const market=pin('garage-floor-market','车库市场',()=>root.BoxGarageWorkshop.openMarket());
    market.append(prop('shop'),make('b','','市场'));
   }
  }
  if(!guest&&state.newCar&&root.BoxGarageWorkshop?.openResearch){
   const newCar=pin('garage-floor-new','新车',()=>root.BoxGarageWorkshop.openResearch());
   const counter=make('span','garage-new-count');
   newCar.append(prop('gears'),make('b','','新车'),counter);
   const goal=state.newCar.readyAt;
   const update=()=>{
    if(area!==lot||token!==ownerVersion||goal!==state?.newCar?.readyAt)return;
    const left=Math.max(0,Math.ceil((goal-time())/1000));
    newCar.dataset.ready=String(!left);
    counter.textContent=left?Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'可收车';
    newCar.title='新车 · '+counter.textContent;
    if(left&&root.setTimeout)carClock=root.setTimeout(update,Math.max(5,goal-time()-(left-1)*1000+1));
    else carClock=0;
   };
   update();
  }
  let earliest=Infinity;
  if(visibleTask){
   floorTraining(visibleTask,parked,pin);
   for(const task of tasks)if(task.readyAt>time())earliest=Math.min(earliest,task.readyAt);
  }
  for(const wheel of [false,true]){
   const row=wheel?state.tire:state.equipment;
   const name=row?.name||(wheel?'普通轮胎':'简易工具箱'),mature=row&&time()>=row.readyAt;
   if(!row&&(!wheel||guest||state.level<(catalog.tire?.level??2)))continue;
   const handler=()=>{
    if(guest)return open();
    if(!row)return mount('tire','解锁普通轮胎');
    if(mature)return collectOnFloor(wheel);
    mount('equipment','车库设备');
   };
   const machine=pin(wheel?'garage-floor-tire':'garage-floor-toolbox',(guest?'查看':mature?'收取':!row?'解锁':'查看')+name+(mature&&!guest?'产出':''),handler);
   if(wheel)machine.append(prop('tire','garage-floor-rack'));
   else machine.append(prop('toolbox','garage-floor-box'),prop('wrench','garage-floor-wrench'));
   if(!guest&&mature)machine.append(image(RACE_DEMO_ART+'lightning-bubble-v1.png','garage-floor-bubble'));
   if(!guest&&!row)machine.append(make('b','garage-floor-tag','解锁'));
   if(!guest&&row&&!mature)earliest=Math.min(earliest,row.readyAt);
  }
  lotSummary();map.append(lot);
  if(Number.isFinite(earliest)&&root.setTimeout)lotTimer=root.setTimeout(()=>{if(area===lot)syncLot();},Math.max(1,earliest-time()+30));
 }
 function equipmentAction(wheel){
  const row=wheel?state.tire:state.equipment;
  if(row&&row.id!==(wheel?catalog.tire.id:'simpleToolbox'))
   return {action:'collectMachine',deviceId:row.id,readyAt:row.readyAt};
  return {action:wheel?'collectTire':'collectEnergy'};
 }
 async function collectOnFloor(wheel){
  const start=revision,fromOwner=ownerVersion;
  const result=await action(equipmentAction(wheel));
  if(start!==revision||fromOwner!==ownerVersion||layer||!lot||root.BoxScenes.current!=='garage')return;
  if(result?.levelUp){
   levelUp=result.levelUp;mount('garage','我的赛车车库');return;
  }
  if(result?.production)productionReceipt(lot,result.production);
  else if(errorText)lot.append(status());
 }
 function lotSummary(){
  const line=make('div','garage-floor-hud'),who=make('strong','',(state.owner.name||profile.name||'我的')+'的车库');
  line.append(who,make('b','','LV. '+actual(state.level)));
  for(const [id,label,value] of [['wrench','扳手',state.wrenches],['energy','能量',state.energy],['egg','蛋晶',state.eggCrystals]]){
   const entry=make('span','',actual(value));entry.title=label;entry.append(prop(id,'garage-hud-icon',label));if(id==='wrench')bindWrenches(entry);line.append(entry);
  }
  lot.append(line);
 }
 function collectOutput(wheel){
  if(!layer||viewBusy()||readOnly())return;
  production=null;
  return action(equipmentAction(wheel));
 }
 function deviceAction(row,wheel,base=false){
  const n=row.name||(wheel?'普通轮胎':'简易工具箱');
  const buttonClass=base?'garage-growth-production-bubble '+(wheel?'garage-tire-bubble':'garage-toolbox-bubble'):'garage-growth-equipment-action';
  const collect=button(buttonClass,base?'':wheel?'收取轮胎产出':'收取能量',()=>collectOutput(wheel),time()<row.readyAt);
  if(base){
   collect.append(image(RACE_DEMO_ART+'lightning-bubble-v1.png','garage-machine-bubble'),make('span','garage-growth-production-tip','收取'+n+'产出'));
   collect.setAttribute('aria-label','收取'+n+'产出');
  }
  collect.dataset.unlockAt=String(row.readyAt);
  return collect;
 }
 function productionReceipt(container=panel,output=production){
  if(!output)return;
  const gain=make('div','garage-machine-gain '+(output.equipmentId===state?.tire?.id?'garage-tire-gain':'garage-toolbox-gain'));
  gain.setAttribute('role','status');
  for(const [id,key,label] of [['xp','garageXp','车库经验'],['energy','energy','能量']]){
   const row=make('b','','+'+output[key]);row.append(prop(id,'garage-machine-earned',label));gain.append(row);
  }
  if(output.wrenches){
   const extra=make('b','','+'+output.wrenches);extra.append(prop('wrench','garage-machine-earned','扳手'));gain.append(extra);
  }
  container.append(gain);
 }
 function garage(){
  nativeGarage();header(readOnly()?ownerName()+'的赛车车库':'我的赛车车库');hud();toolbar();
  const row=car();
  if(row)panel.append(prop('bays','garage-floor-bays'));
  panel.append(selectedCar('garage-growth-car',()=>openCarDetails(car()?.instanceId)),status());
  const xp=make('div','garage-growth-xp','车库经验 '+actual(state?.xp)+(state?.level&&state.level===catalog?.rules?.maxLevel?' · 车库已满级':' · 升级还需 '+actual(state?.experienceToNextLevel)));
  panel.append(xp);
  if(row){
   const stats=make('div','garage-growth-car-stats','小车经验 '+actual(row.xp)+' · 速度 '+actual(row.stats?.speed)+' · 加速 '+actual(row.stats?.acceleration)+' · 操控 '+actual(row.stats?.handling));
   panel.append(stats,button('garage-fleet-button',readOnly()?'好友赛车':'我的赛车',openCars));
  }
  if(readOnly())return;
  if(state?.meetEvent&&atOwnGarage()){
   const entry=button('garage-inside-meet','',()=>openMeet());
   entry.setAttribute('aria-label','赛车英雄会 · 好友赛');
   entry.append(make('i',''),make('b','garage-floor-tag','英雄会'));panel.append(entry);
  }
  if(state?.trainingResult){
   const last=state.trainingResult;
   const receipt=make('div','garage-training-receipt','上次训练 · 小车经验 +'+last.xp+' · 友谊之钻 +'+last.sports.amount);
   receipt.setAttribute('role','status');panel.append(receipt);
  }
  if(state?.canClaimStarter)panel.append(button('garage-growth-gift','领取赛车装备',async()=>{const result=await action({action:'claimStarter'});if(result)selected=result.garage.selectedCarId;}));
  if(state?.training)panel.append(button('garage-growth-resume','继续训练',()=>mount('training','小车训练')));
  if(state?.race?.status==='active')panel.append(button('garage-growth-resume','继续比赛',()=>mount('race','小车比赛')));
  if(state?.equipment)panel.append(deviceAction(state.equipment,false,true));
  if(state?.level>=catalog?.tire?.level){
   const rack=button('garage-tire-rack','',()=>mount(state.tire?'equipment':'tire',state.tire?'车库设备':'解锁普通轮胎'));
   rack.setAttribute('aria-label',state.tire?'查看普通轮胎':'解锁普通轮胎');
   rack.append(prop('tire','garage-floor-rack'));
   if(!state.tire)rack.append(make('b','garage-floor-tag','解锁'));
   panel.append(rack);
   if(state.tire)panel.append(deviceAction(state.tire,true,true));
  }
  const nextTask=state?.tasks?.active||state?.tasks?.stars.find(row=>row.status!=='claimed');
  if(nextTask){
   const t=nextTask,entry=button('garage-growth-task-entry',t.name+' '+t.progress+'/'+t.target,openTasks);
   entry.dataset.ready=String(!!t.ready||t.status==='ready');entry.append(prop('task','garage-task-entry-art'));panel.append(entry);
  }
  if(state?.equipment||state?.tire)startClock();
  productionReceipt();
 }
 const LESSON_ART='UI/garage/lessons/',APPLE='UI/garage/native-reference/apple-car-v1.png';
 let lesson=null,lessonAward=null,quickPrompt=false;
 const prop=(id,cls='garage-lesson-icon',label='')=>image(LESSON_ART+id+'.svg',cls,label);
 function garageBoard(title){
  const board=make('div','garage-lesson-board');
  board.append(prop('gears','garage-lesson-gears'));
  for(let i=0;i<4;i++)board.append(make('i','garage-lesson-bolt bolt-'+i));
  if(title)board.append(make('h2','garage-lesson-title',title));
  return board;
 }
 function yardBackdrop(){
  const bar=make('div','garage-lesson-top'),name=make('strong','',(profile.name||'我的')+'的车库');
  bar.append(name,make('b','','LV. '+actual(state?.level)));
  for(const [id,label,value] of [['wrench','扳手',state?.wrenches],['toolbox','工具箱',state?.toolboxes],['energy','能量',state?.energy],['egg','蛋晶',state?.eggCrystals]]){
   const item=make('span','',actual(value));item.title=label;item.append(prop(id,'garage-lesson-resource-icon',label));bar.append(item);
  }
  panel.append(bar);
  if(state?.tutorial?.claimed)panel.append(image(APPLE,'garage-lesson-parked','苹果车'));
 }
 // The 2012 coach listed two more tutorials. Keep the original eight
 // spaces and rewards intact. These pages follow actual cars and devices.
 let coachState=null;
 function coachLinks(board){
  if(!state?.tutorial?.claimed||!atOwnGarage())return;
  const more=make('nav','garage-coach-links');
  more.setAttribute('aria-label','跑跑的进阶攻略');
  if(root.BoxGarageWorkshop?.openResearch&&root.BoxSocial?.open)
   more.append(button('garage-coach-research','小车研发',()=>loadCoach('pair')));
  if(root.BoxGarageWorkshop?.openMachines)
   more.append(button('garage-coach-machines','设备购买',()=>loadCoach('machine')));
  if(more.children.length)board.append(more);
 }
 const coachTitle=kind=>kind==='pair'?'小车研发':'设备购买';
 async function loadCoach(kind){
  if(!atOwnGarage()||viewBusy())return;
  const session=coachState={kind,page:0},server=profile.server,actor=profile.account;
  mount('coachView',coachTitle(kind));
  const token=revision,owner=ownerVersion;
  const current=()=>layer&&mode==='coachView'&&token===revision&&owner===ownerVersion&&session===coachState&&
   profile.account===actor&&server===profile.server&&atOwnGarage();
  try{
   const value=await root.BoxAPI.request('/api/garage/workshop',{adoptProfile:false});
   if(!current())return;
   const {garage:g,workshop:w,catalog:c,profile:p,serverTime}=value;
   if(p?.account!==actor||p.server!==server||p.scene!=='garage'||p.visitOwner&&p.visitOwner!==actor||
      p.revision<profile.revision||g?.owner?.account!==actor||g.readOnly!==false||w?.account!==actor||
      !Number.isFinite(serverTime)||!Array.isArray(g.cars)||!Array.isArray(w.researchHistory)||
      !Array.isArray(c?.machines)||c.pair?.id!=='garage-pair-v1'||c.pair.durationMs!==1200000||!c.pair.cost?.energy)
    throw Error('车库进度已改变，请重读。');
   const pair=w.researchHistory.find(r=>r.status==='completed'&&r.recipeId===c.pair.id&&
    r.researchCompletion?.account===actor&&r.researchCompletion.jobId===r.jobId);
   const car=pair&&g.cars.find(row=>row.instanceId===pair.researchCompletion.outputInstanceId);
   const owned=c.machines.find(group=>group.tiers.some(t=>!t.legacy&&t.id===g.machines?.[group.kind]?.id));
   const device=owned&&g.machines[owned.kind],first=c.machines.find(group=>group.kind==='fire')?.tiers[0];
   if(!first||!g.cars.length||!g.tutorial?.claimed)throw Error('请回到车库核对赛车装备。');
   session.detail={g,c,job:w.activeResearch,car,device,first,selectedKind:owned?.kind||'fire'};
   session.page=kind==='pair'?w.activeResearch||car?2:0:device?2:0;
   clockOffset=serverTime-Date.now();
  }catch(err){if(!current())return;session.error=err.message||'暂时无法读取进度';}
  if(current())render();
 }
 function coachView(){
  const session=coachState,{kind,page,detail,error}=session,book=garageBoard(coachTitle(kind));
  yardBackdrop();
  book.append(image('UI/garage/growth/robot-guide-v1.png','garage-lesson-coach','导航员跑跑'),
   button('garage-growth-close','关闭',close));
  const inside=make('section','garage-coach-inside'),back=button('garage-coach-back','返回攻略',openGuide);
  if(!detail){
   inside.append(make('p','garage-coach-loading',error||'正在核对车库进度…'),back);
   if(error)inside.append(button('garage-coach-retry','重新读取',()=>loadCoach(kind)));
  }else{
   const {g,c,car,device,first,job,selectedKind}=detail,pair=kind==='pair';
   const input=g.cars.find(row=>row.instanceId===g.selectedCarId)||g.cars[0];
   const fire='UI/garage/machines/fire.svg';
   const machine='UI/garage/'+(['repair','tire'].includes(selectedKind)?
    'lessons/'+(selectedKind==='repair'?'toolbox':'tire'):'machines/'+selectedKind)+'.svg';
   const steps=pair?[
    ['选好友','打开唛唛，选一位已加为好友的小盒子。点“拜访”，再选“参观车库”。',input.image],
    ['挑两辆','点好友的赛车，选“双车研发”。左右换自己的车，确认才消耗能量。双方原车都会保留。','UI/garage/classic/41000004-v1.svg'],
    ['回家收车','回自己的车库，从“我的赛车”进“研发”。等满 20 分钟可免费收车，也可以另付盒晶快速完成。',car?.image||'UI/garage/classic/41000005-v1.svg']
   ]:[
    ['找设备','进车车商城的设备页，点左边的分类。先看车库等级，再比较设备需要的能量和产出。',fire],
    ['看花费','确认购买才扣能量。升级会替换同类的旧设备，不能降级。旧设备有产出时记得先收取。','UI/garage/lessons/energy.svg'],
    ['收产出','设备运转结束后，到设备页点“收取”。能量和车库经验一起到账，设备开始下一轮运转。',machine]
   ];
   const nav=make('nav','garage-coach-steps');
   steps.forEach(([name],i)=>{
    const tab=button('garage-coach-tab',(i+1)+'　'+name,()=>{session.page=i;render();});
    tab.setAttribute('aria-pressed',String(page===i));nav.append(tab);
   });
   const [name,description,src]=steps[page];
   const body=make('div','garage-coach-body');
   body.append(image(src,'garage-coach-picture',name),make('p','',description));
   const hint=make('div','garage-coach-progress');
   hint.setAttribute('role','status');
   if(pair&&job){
    const show=()=>{const left=remaining(job);
     hint.textContent=(job.pair?'双车研发':'当前研发')+(left?' · 还需 '+Math.floor(left/60)+' 分 '+String(left%60).padStart(2,'0')+' 秒':' · 可以收车了');};
    show();timer=setInterval(show,1000);
   }else if(pair)hint.textContent=car?'已完成双车研发 · '+car.name+' '+car.level+' 级':
    '本地每次需要 '+c.pair.cost.energy+' 能量 · 持有 '+g.energy+' 能量';
   else if(device){
    const show=()=>{hint.textContent='已购买 '+device.name+' · '+(remaining(device)?'还需 '+remaining(device)+' 秒':'可以收取了');};
    show();timer=setInterval(show,1000);
   }else hint.textContent='本地示例 · '+first.name+' 需要 '+first.price+' 能量 · 持有 '+g.energy;
   const controls=make('div','garage-coach-actions');controls.append(back);
   if(page>0)controls.append(button('garage-coach-prev','上一步',()=>{session.page--;render();}));
   if(page<2)controls.append(button('garage-coach-advance','下一步',()=>{session.page++;render();}));
   else{
    const action=pair?job?'去看研发':car?'查看新车':'打开唛唛':device?'去看设备':'去选设备';
    if(pair&&car&&!job)controls.append(button('garage-coach-visit','再选好友',()=>{close();root.BoxSocial.open();}));
    controls.append(button('garage-coach-advance',action,()=>{
     if(!atOwnGarage()||coachState!==session)return;
     if(pair&&car&&!job){
      if(!ownedCars().some(row=>row.instanceId===car.instanceId))return openCars();
      return openCarDetails(car.instanceId,'cars');
     }
     close();
     if(!pair)return root.BoxGarageWorkshop.openMachines(selectedKind);
     if(job)return root.BoxGarageWorkshop.openResearch();
     root.BoxSocial.open();
    }));
   }
   inside.append(nav,body,hint,controls);
  }
  book.append(inside);panel.append(make('div','garage-lesson-dim'),book,status());
 }
 function guide(){
  yardBackdrop();
  const board=garageBoard('小车攻略'),grid=make('div','garage-growth-guide-grid');
  board.append(image('UI/garage/growth/robot-guide-v1.png','garage-lesson-coach','导航员跑跑'));
  for(const key of ['training','racing']){
   const race=key==='racing',title=race?'小车比赛':'小车训练',owned=!!state?.tutorial?.claimed;
   const done=state?.lessons?.[key]||(!owned&&race&&raceDemoDone);
   const card=button('garage-growth-guide-card','',race?()=>openRaceTutorial(owned&&!done):openIntro,!state);
   card.setAttribute('aria-label',title);
   const sub=done?'已完成':!race&&state?.training?'继续训练':!race&&state?.tutorial?.trained?'领取奖励':'开始了解';
   const mark=make('span',done?'garage-lesson-stamp':'garage-lesson-sub',sub);
   card.append(make('strong','',title),mark,race?prop('flags','garage-growth-guide-car'):image(APPLE,'garage-growth-guide-car'));
   const reward=catalog?.lessons?.[key];
   if(reward){
    const tip=make('span','garage-lesson-tooltip');
    tip.setAttribute('role','tooltip');tip.append(make('b','',done?'已完成':'奖励物品'),make('i','','扳手：'+reward.wrenches),make('i','','能量：'+reward.energy));
    card.append(tip);
   }
   grid.append(card);
  }
  for(let i=0;i<6;i++){const blank=make('div','garage-growth-guide-empty');blank.setAttribute('aria-hidden','true');grid.append(blank);}
  board.append(grid,button('garage-growth-close','关闭',close));
  if(state?.canClaimStarter)board.append(button('garage-lesson-setup','跟跑跑领取装备',openIntro));else coachLinks(board);
  if(lessonAward){
   const gain=make('div','garage-lesson-gains');gain.setAttribute('role','status');
   for(const [id,key,label] of [['energy','energy','能量'],['wrench','wrenches','扳手']]){
    const chip=make('b','','+'+lessonAward.reward[key]);chip.append(prop(id,'garage-lesson-earned',label));gain.append(chip);
   }
   board.append(gain);
  }
  panel.append(make('div','garage-lesson-dim'),board,button('garage-growth-skip garage-lesson-skip','返回车库',()=>mount('garage','我的赛车车库')),status());
 }
 function ownedCars(){return Array.isArray(state?.cars)?state.cars:[];}
 function detailCar(){return ownedCars().find(row=>row.instanceId===detailCarId);}
 function originalField(value){return typeof value==='string'&&value.trim()?value:(typeof value==='number'&&Number.isFinite(value)?String(value):'未知');}
 function carBrowserBack(){detailCarId='';mount(detailReturn==='cars'?'cars':'garage',detailReturn==='cars'?'我的赛车':'我的赛车车库');}
 // Only offers issued by the garage are redeemable. Selecting a tile is a
 // preview; the second button confirms the exact material and model shown.
 let counter=null;
 function atOwnGarage(){
  const p=root.BoxAPI?.getProfile?.();
  return !!p?.account&&p.account===profile.account&&p.server===profile.server&&!readOnly()&&
   (!root.BoxScenes||root.BoxScenes.current==='garage');
 }
 // The book is portable, but the workshop and paint desk validate the real
 // garage owner on the server. A shortcut never performs an action or pays.
 function waitForBook(label,prepare,done){
  const {account,server}=profile,owner=targetOwner(),scene=root.BoxScenes?.current;
  const pending=mount('pending',label),view=revision;
  const active=()=>view===revision&&pending===panel&&mode==='pending';
  const current=()=>active()&&profile.account===account&&profile.server===server&&
   targetOwner()===owner&&root.BoxScenes?.current===scene;
  function display(message,failed){
   const card=make('div','garage-book-wait');
   const note=make('div','',message);note.setAttribute('role',failed?'alert':'status');card.append(note);
   if(failed)card.append(button('','重试',run));
   card.append(button('','取消',close));pending.replaceChildren(card);pending.focus();
  }
  async function run(){
   if(!current()){if(active())close();return;}
   display(label+'…',false);
   try{await prepare(current);}
   catch{
    if(current())display(label+'失败，请重试。',true);
    else if(active())close();
    return;
   }
   if(current())done();
   else if(active())close();
  }
  run();return true;
 }
 function inGarage(action){
  if(viewBusy()||readOnly())return;
  if(atOwnGarage())return action();
  const {account,server}=profile;
  if(!root.BoxSocial?.goHome||!account||root.BoxScenes?.current==='garage')return;
  close();
  return root.BoxSocial.goHome({scene:'garage',onReady(){
   const p=root.BoxAPI?.getProfile?.();
   if(layer||p?.account!==account||p.server!==server||root.BoxScenes?.current!=='garage'||!atOwnGarage())return;
   if(!root.BoxOnline?.ensureSceneProfile)return action();
   waitForBook('正在确认车库',async isCurrent=>{
    await root.BoxOnline.ensureSceneProfile({isCurrent});
    const saved=root.BoxAPI.getProfile();
    if(saved?.scene!=='garage'||saved.account!==account||saved.server!==server||
     saved.visitOwner&&saved.visitOwner!==account)throw Error();
   },()=>{close();action();});
  }});
 }
 function goExchange(){return inGarage(openExchange);}
 function goResearch(){return inGarage(()=>root.BoxGarageWorkshop?.openResearch?.());}
 function openExchange(){
  syncOwner();
  if(viewBusy()||!atOwnGarage())return false;
  counter={loading:true,choice:null,receipt:null,station:profile.server};
  mount('exchange','冰淇淋赛车兑换站');
  const session=counter;
  reload().then(result=>{
   if(session!==counter||!layer||mode!=='exchange')return;
   session.loading=false;
   if(!result||result.garage!==state||!atOwnGarage()){
    session.failed=true;errorText=errorText||'未能核对车库，请刷新重试。';
   }
   render();
  });
  return true;
 }
 function counterBack(){if(viewBusy())return;counter.choice=null;counter.receipt=null;errorText='';render();panel.focus();}
 function scoopPrice(o){return o.energy?o.energy+' 能量':o.scoops+' 个冰淇淋球';}
 function findModel(id){return ownedCars().find(c=>c.id===id);}
 function exchangeBlock(o){
  if(!atOwnGarage()||counter.station!==profile.server)return '请回自己的车库';
  if(!state?.tutorial?.claimed)return '先领取赛车装备';
  if(state.retirement?.spent?.includes(o.id))return '已退役';
  if(state.training||state.race?.status==='active')return '先结束训练或比赛';
  if(ownedCars().length>=catalog.iceCream.maxCars)return '车库已满';
  if(o.energy>state.energy)return '能量不足';
  const stock=state.iceCream?.scoops;
  if(o.scoops&&(!Number.isSafeInteger(stock)||o.scoops>stock))return '冰淇淋球不足';
  return '';
 }
 async function takeCar(offer){
  const session=counter,view=revision;
  if(!session||mode!=='exchange'||offer!==session.choice||viewBusy()||exchangeBlock(offer)||findModel(offer.id))return;
  const result=await action({action:'exchangeCar',carId:offer.id,energy:offer.energy,scoops:offer.scoops});
  if(!layer||view!==revision||session!==counter||mode!=='exchange'||!atOwnGarage())return;
  const acquired=findModel(offer.id);
  session.choice=null;
  if(acquired&&result?.exchange?.car?.instanceId===acquired.instanceId&&
     result.exchange.car.id===offer.id&&typeof result.exchange.replayed==='boolean'){
   session.receipt={car:acquired,replayed:result.exchange.replayed};
  }else{
   session.failed=true;errorText=errorText||'兑换结果还未确认，刷新车库后再查看。';
  }
  render();panel.focus();
 }
 function visitScoopMarket(){
  if(!atOwnGarage()||viewBusy()||!root.BoxSocial?.goHome)return;
  const account=profile.account,station=profile.server,cropId=catalog.iceCream.cropId;
  const same=()=>account===root.BoxAPI?.getProfile?.()?.account&&station===root.BoxAPI?.getProfile?.()?.server&&
    root.BoxScenes?.current==='farm'&&root.BoxFarm?.active&&!root.BoxFarm.visible&&
    (!root.BoxFarm.ownerAccount||root.BoxFarm.ownerAccount===account);
  close();
  root.BoxSocial.goHome({scene:'farm',onReady:async()=>{
   if(account!==root.BoxAPI?.getProfile?.()?.account||station!==root.BoxAPI?.getProfile?.()?.server)return;
   if(await root.BoxFarm?.refresh()&&same())root.BoxFarm.showMarket(cropId);
  }});
 }
 function exchange(){
  header('冰淇淋赛车兑换站');
  const session=counter,menu=catalog?.iceCream,stock=state?.iceCream;
  const pad=make('section','ice-tray');panel.append(pad,status());
  if(session?.loading){pad.append(make('strong','ice-loading','正在清点能量和收获物…'));return;}
  if(!session||session.failed||!menu?.offers?.length||!atOwnGarage()){
   pad.append(make('strong','ice-loading','请重新核对车库和仓库'),button('ice-action','刷新车库',openExchange));return;
  }
  const strip=make('div','ice-balances');
  strip.append(make('span','ice-energy','能量  '+actual(state.energy)),make('span','ice-fruit','冰淇淋球  '+actual(stock?.scoops)));
  pad.append(strip);
  const selectedOffer=session.choice,receipt=session.receipt;
  if(selectedOffer||receipt){
   const item=receipt?.car||selectedOffer,card=make('section','ice-confirm');
   card.setAttribute('aria-live','polite');
   card.append(carImage(item,'ice-large',item.name));
   const right=make('div','ice-receipt'),row=make('div','ice-buttons');
   right.append(make('h3','',item.name));
   if(receipt){
    right.append(make('p','',receipt.replayed?'已在车库，未重复扣除。':'兑换成功，赛车已入库！'),make('small','','原来的座驾仍停在车位，可在赛车详情换车。'));
    row.append(button('ice-sub','继续看看',counterBack),button('ice-action','查看赛车',()=>openCarDetails(item.instanceId,'cars')));
   }else{
    const remaining=selectedOffer.energy?state.energy-selectedOffer.energy:stock?.scoops-selectedOffer.scoops;
    right.append(make('p','','将扣除 '+scoopPrice(selectedOffer)),make('small','',selectedOffer.energy?'兑换后剩余 '+remaining+' 能量':'从农场仓库扣除收获物，剩余 '+remaining+' 个。'));
    row.append(button('ice-sub','取消',counterBack),button('ice-action','确认兑换',()=>takeCar(selectedOffer),!!exchangeBlock(selectedOffer)));
   }
   right.append(row);card.append(right);pad.append(card);
   return;
  }
  const cards=make('div','ice-models');
  for(const offer of menu.offers){
   const owned=findModel(offer.id),reason=owned?'':exchangeBlock(offer);
   const tile=make('div','ice-card'),label=owned?'查看赛车':reason||'兑换';
   const press=button(owned?'ice-sub':'ice-action',label,()=>{
    if(!atOwnGarage()||!layer||mode!=='exchange'||session!==counter||session.choice)return;
    const existing=findModel(offer.id);
    if(existing)return openCarDetails(existing.instanceId,'cars');
    if(exchangeBlock(offer))return;
    session.choice=offer;render();panel.querySelector('.ice-sub')?.focus();
   },!!reason);
   press.setAttribute('aria-label',offer.name+' · '+label);
   tile.append(make('h3','',offer.name),carImage(offer,'ice-model',offer.name),
     make('span','ice-price',owned?'已拥有 · LV'+owned.level:scoopPrice(offer)),press);
   cards.append(tile);
  }
  const foot=make('div','ice-buttons');
  const lvl=stock?.seedLevel;
  let hint='每款限兑一辆，不扣盒币或盒晶。';
  if(state.canClaimStarter){
   hint='先向跑跑领取苹果车和初始能量，再来兑换。';
   foot.append(button('ice-action','跟跑跑领取装备',openIntro));
  }else{
   if(lvl)hint='冰淇淋球是农场收获物，农场 LV'+lvl+' 可买种子。每款限兑一辆。';
   if(root.BoxSocial?.goHome)foot.append(button('ice-action','去农场找种子',visitScoopMarket));
   if(state.energy<menu.offers[0].energy&&!findModel(menu.offers[0].id))foot.append(button('ice-action','去补给',()=>mount('supply','车库补给')));
  }
  foot.append(button('ice-sub','我的赛车',openCars),button('ice-sub','刷新车库',openExchange));
  pad.append(cards,make('p','ice-hint',hint),foot,make('small','ice-local','本地兑换规则 · 仅供车库训练和比赛，不是出行载具'));
 }
 function cars(){
  header(readOnly()?ownerName()+'的赛车':'我的赛车');const rows=ownedCars(),pages=Math.max(1,Math.ceil(rows.length/CARS_PER_PAGE));carsPage=Math.min(Math.max(0,carsPage),pages-1);
  const parked=rows.find(item=>item.instanceId===state?.selectedCarId);
  if(parked?.image)panel.append(carImage(parked,'garage-cars-parked'));
  const grid=make('div','garage-cars-grid');grid.setAttribute('aria-label',(readOnly()?ownerName()+'的赛车':'我的赛车')+'，六个展示槽');
  for(let slot=0;slot<CARS_PER_PAGE;slot++){
   const row=rows[carsPage*CARS_PER_PAGE+slot];
   if(row){
    const tile=button('garage-cars-owned',row.name,()=>openCarDetails(row.instanceId,'cars'));tile.textContent='';
    tile.dataset.instanceId=row.instanceId;tile.setAttribute('aria-label','查看赛车：'+row.name);
    tile.append(typeof row.image==='string'&&row.image.trim()?carImage(row,'garage-cars-image',row.name):make('span','garage-cars-image-unknown','外观未知'),make('span','garage-cars-name',row.name));
    if(row===parked){
     tile.setAttribute('aria-current','true');tile.append(make('span','garage-parked-flag'));
    }
    grid.append(tile);
   }
   else{const empty=make('div','garage-cars-empty');empty.setAttribute('aria-label','空赛车槽');grid.append(empty);}
  }
  const previous=button('garage-cars-previous','上一页',()=>{carsPage--;render();},carsPage===0),next=button('garage-cars-next','下一页',()=>{carsPage++;render();},carsPage>=pages-1);previous.title='上一页';next.title='下一页';
  const page=make('span','garage-cars-page',(carsPage+1)+'/'+pages);page.setAttribute('aria-live','polite');
  panel.append(grid,previous,page,next,status());
  if(parallelRoom()&&state?.retirement?.last)panel.append(button('garage-retirement-log','最近退役',()=>{
   retirement={receipt:state.retirement.last};mount('retire','退役记录');
  }));
  if(!readOnly()&&root.BoxGarageWorkshop?.openResearch)panel.append(button('garage-cars-research','研发',goResearch));
  if(!readOnly()&&catalog?.iceCream&&(atOwnGarage()||root.BoxSocial?.goHome))panel.append(button('garage-ice-entry','冰淇淋赛车',goExchange));
  if(!state||!rows.length)panel.append(make('p','garage-cars-message',!state?'正在读取赛车……':readOnly()?'这位好友的车库还没有赛车':'你的车库还没有赛车'));
 }
 // A visit never enables the owner's workshop. The quote below is personal,
 // and only the dedicated action can submit a pair of cars from this room.
 // An additional research job always starts with a new choice of cars.
 // Reopening the view, or receiving a different quote, clears that choice.
 let addingQuote=null;
 function canAppend(q){
  const rows=q?.researchQueue;
  return q?.researchLimit===6&&Array.isArray(rows)&&rows.length>0&&rows.length<6&&
   JSON.stringify(rows[0])===JSON.stringify(q.activeResearch)&&!q.full&&
   rows.every(j=>j?.jobId&&(j.pair||j.friend))&&new Set(rows.map(j=>j.jobId)).size===rows.length;
 }
 function appendJobButton(feet,q){
  if(!canAppend(q))return;
  feet.append(button('garage-joint-more','再研一辆',()=>{
   if(!canAppend(q)||busy)return;
   addingQuote=q;pairSelection=q.selectedCarId;showModels=false;render();
  }));
 }
 const orderLabel=q=>q.researchQueue?.length?'第 '+(q.researchQueue.length+1)+' 辆 · 核对材料':'';
 const progressLabel=q=>q.researchQueue?.length===6?'六辆已满 · 回车库收车':
  q.researchQueue?.length?q.researchQueue.length+'/6 辆在研':'';
 function validQuote(quote=state?.friendResearch){
  return readOnly()&&root.BoxScenes?.current==='garage'&&quote?.owner===targetOwner()&&quote.owner!==profile.account&&
   quote.account===profile.account&&quote.server===profile.server&&quote.recipeId==='local-apple-car'&&
   [quote.week,quote.closes,quote.version,quote.energy,quote.wrenches,quote.cost?.energy,quote.cost?.wrenches,quote.durationMs,quote.points].every(n=>Number.isSafeInteger(n)&&n>=0)&&
   Array.isArray(quote.cars)&&quote.cars.every(c=>typeof c?.instanceId==='string'&&c.instanceId);
 }
 function backToWorkshop(){
  const {account,server}=profile;
  if(!root.BoxSocial?.goHome)return;
  close();
  return root.BoxSocial.goHome({scene:'garage',async onReady(){
   const stamp=revision;
   const current=()=>!layer&&revision===stamp&&profile.account===account&&profile.server===server&&atOwnGarage();
   if(!current())return;
   try{
    await root.BoxOnline?.ensureSceneProfile?.({isCurrent:current});
    if(current())return root.BoxGarageWorkshop?.openResearch?.();
   }catch(err){if(current())settings.onError?.(err);}
  }});
 }
 let pairSelection='',showModels=false;
 function validPair(q=state?.pairResearch){
  return readOnly()&&root.BoxScenes?.current==='garage'&&q?.owner===targetOwner()&&q.owner!==profile.account&&
   q.account===profile.account&&q.server===profile.server&&q.recipeId==='garage-pair-v1'&&
   [q.energy,q.version].every(n=>Number.isSafeInteger(n)&&n>=0)&&q.cost?.energy===500&&q.cost.wrenches===0&&
   q.durationMs===1200000&&Array.isArray(q.cars)&&q.cars.every(c=>typeof c?.instanceId==='string'&&c.instanceId&&
    typeof c.name==='string'&&Number.isSafeInteger(c.level)&&c.level>0);
 }
 function openPair(){
  pairSelection=state?.pairResearch?.selectedCarId||'';
  showModels=false;mount('pair','双车研发');
 }
 function modelShelf(card,feet){
  const grid=make('div','garage-pair-grid');
  const models=[...catalog.classicCars];
  models.splice(4,0,catalog.starter.car);
  for(const car of models){
   const item=make('figure','garage-pair-model');
   item.append(carImage(car,'',car.name),make('figcaption','',car.name));grid.append(item);
  }
  card.append(make('h3','','跑跑赛车 · 十四款车型'),grid,
   make('p','garage-pair-caption','车型名称据旧攻略整理，缺少原图的车型使用本地绘图。'));
  feet.append(button('garage-pair-hide','返回选车',()=>{showModels=false;render();}));
 }
 function pair(){
  header('双车研发');
  const row=detailCar(),q=state?.pairResearch;
  const card=make('div','garage-joint-card garage-pair-card'),feet=make('div','garage-joint-actions');
  const valid=!!row&&validPair(q),adding=valid&&addingQuote===q&&canAppend(q),job=valid&&!adding&&q.activeResearch;
  const book=valid&&showModels&&catalog?.classicCars?.length===13&&catalog?.starter?.car;
  if(book)modelShelf(card,feet);
  else if(!valid){
   card.append(make('h3','','核对车库'),make('p','garage-pair-info','请重新读取好友、赛车和开工记录。'));
   feet.append(button('garage-pair-refresh','重新读取',()=>{errorText='';reload();}));
  }else{
   const index=Math.max(0,q.cars.findIndex(c=>c.instanceId===(job?.pair?.instanceId||pairSelection)));
   const mine=q.cars[index],friend=job?.pair?ownedCars().find(c=>c.instanceId===job.pair.hostCarId):row;
   const move=step=>{pairSelection=q.cars[(index+step+q.cars.length)%q.cars.length].instanceId;render();};
   const reason=!q.starter||!mine?'请先回车库领取赛车':q.full?'自己的车库已满':q.energy<q.cost.energy?'能量不足，请先回车库补给':'';
   card.append(make('h3','',adding?orderLabel(q):job?(job.pair?'双车研发已开工':'其他研发进行中')+'　'+progressLabel(q):'挑选我的赛车 · 双方原车保留'));
   const stand=make('div','garage-pair-stand');
   function place(car,side,which){
    const cell=make('div','garage-pair-seat '+which);
    cell.append(make('strong','',side));
    if(car)cell.append(carImage(car,'garage-pair-car',car.name),make('span','',car.name+' · '+car.level+' 级'));
    else cell.append(make('span','','暂无可用赛车'));
    stand.append(cell);return cell;
   }
   const left=place(mine,'我的赛车'+(mine?'  '+(index+1)+'/'+q.cars.length:''),'garage-pair-own');
   if(!job)for(const [n,arrow,label] of [[-1,'‹','上一辆'],[1,'›','下一辆']]){
    const step=button('garage-pair-arrow',arrow,()=>move(n),q.cars.length<2);
    step.setAttribute('aria-label',label);left.append(step);
   }
   stand.append(make('b','garage-pair-plus','＋'));place(friend,'好友的赛车','garage-pair-host');
   if(job)appendJobButton(feet,q);
   if(job&&(!job.pair||!friend)){
    const label=job.pair?'已有双车研发':job.output.name+'研发中';
    stand.replaceChildren(make('strong','',label+(canAppend(q)?' · 可再选一辆':' · 请先回车库收车')));
   }
   card.append(stand);
   const same=mine&&friend&&mine.id===(friend.id==='41000001'?'appleCar':friend.id);
   const fee=q.cost.energy+' 能量 · 现有 '+q.energy;
   card.append(make('p','garage-pair-info',job?'剩余 '+q.energy+' 能量 · 回车库查看进度并收车':reason||'等候 20 分钟 · 本地消耗 '+fee),
    make('p','garage-pair-odds',job?'完成后仍是好友，车主可领消耗能量的 1/3。':!mine?'':same?'同款车有 50% 机会获得原车型，其余为其他车型。':'本地概率 · 双方车型各 45%，其他车型 10%。'),
    make('p','garage-pair-level',job?job.pair?.week!=null?'能工巧匠 · 周四零点前收车且仍为好友，按新车型计分':'':'新车等级不超过自己的赛车，最高 30 级。'));
   if(!job){
    if(!reason)feet.append(button('garage-joint-start garage-pair-start','确认消耗并研发',()=>submitFriend(q,mine.instanceId,true)));
    if(catalog?.classicCars?.length===13&&catalog?.starter?.car)
     feet.append(button('garage-pair-book','车型图鉴',()=>{showModels=true;render();}));
   }
  }
  if(!book)feet.append(button('garage-joint-return','回我的车库',backToWorkshop),button('garage-joint-back','返回赛车',()=>openCarDetails(detailCarId,detailReturn)));
  card.append(feet,status());panel.append(card);
 }
 async function submitFriend(quote,instanceId,dual=false){
  const check=dual?validPair:validQuote,key=dual?'pairResearch':'friendResearch';
  if(busy||!check(quote)||quote!==state[key]||quote.activeResearch&&!(addingQuote===quote&&canAppend(quote))||!quote.cars.some(c=>c.instanceId===instanceId))return;
  const {account,owner,server,week,recipeId,version:expectedVersion}=quote,hostCarId=detailCarId;
  const token=++writeVersion,view=revision,hostToken=ownerVersion;
  const current=()=>token===writeVersion&&view===revision&&hostToken===ownerVersion&&mode===(dual?'pair':'joint')&&
   check(quote)&&owner===targetOwner()&&account===profile.account&&server===profile.server;
  busy=true;writeOwner=owner;readVersion++;errorText='';render();
  try{
   await root.BoxOnline?.ensureSceneProfile?.({isCurrent:current});
   if(!current())return;
   const requestId=root.crypto?.randomUUID?.()||('joint-'+Date.now()+'-'+Math.random().toString(36).slice(2));
   const count=quote.researchQueue?.length||0;
   const body={action:dual?'startPair':'startFriendResearch',requestId,expectedVersion,recipeId,
    ...(!dual&&{week}),owner,server,instanceId,hostCarId,...(count&&{expectedActive:count})};
   const result=await root.BoxAPI.request('/api/garage/workshop/action',{method:'POST',body,adoptProfile:false});
   if(!current())return;
   const next=result[key],source=next?.activeResearch?.[dual?'pair':'friend'];
   if(!check(next)||next.version!==expectedVersion+1||source?.owner!==owner||!dual&&source.week!==week||
      next.energy!==quote.energy-quote.cost.energy||
      (count||next.researchQueue!==undefined)&&(!Array.isArray(next.researchQueue)||
       next.researchQueue.length!==count+1||next.researchQueue[0]?.jobId!==next.activeResearch?.jobId||
       next.researchQueue.slice(1).some((j,i)=>j?.jobId!==quote.researchQueue[i].jobId))||
      source.hostCarId!==hostCarId||source.instanceId!==instanceId||!adoptProfile(result))throw Error('请重新读取研发记录');
   addingQuote=null;state[key]=next;
   const alternate=dual?'friendResearch':'pairResearch';
   if(state[alternate])state[alternate]={...state[alternate],energy:next.energy,version:next.version,
    full:next.full,activeResearch:next.activeResearch,researchQueue:next.researchQueue,researchLimit:next.researchLimit};
   clockOffset=result.serverTime-Date.now();
  }catch(err){
   if(current()){errorText=err.message||'未收到开工回执';state[key]=null;}
  }finally{
   if(token===writeVersion){busy=false;if(queuedRead){queuedRead=false;await reload();}else if(layer)render();else syncLot();}
  }
 }
 function joint(){
  header('能工巧匠 · 好友研发');
  const row=detailCar(),quote=state?.friendResearch;
  const card=make('div','garage-joint-card'),feet=make('div','garage-joint-actions');
  const ready=row&&validQuote(quote);
  const adding=ready&&addingQuote===quote&&canAppend(quote);
  card.append(make('h3','',adding?orderLabel(quote):ready&&quote.activeResearch?progressLabel(quote)||'我的研发进度':'选择我的参赛车辆'));
  if(ready){
   const job=adding?null:quote.activeResearch;
   if(job)appendJobButton(feet,quote);
   card.append(carImage(row,'garage-joint-car',row.name));
   const terms=make('div','garage-joint-terms');
   if(job){
    terms.append(make('strong','',job.friend?'好友研发已开工':'已有研发进行中'),
     make('p','',job.output.name+' · '+(job.readyAt<=time()?'可以收取':'请回车库查看倒计时')),
     make('p','','剩余 '+quote.wrenches+' 扳手 · '+quote.energy+' 能量'));
   }else{
    const choice=make('select','garage-joint-choice');
    choice.setAttribute('aria-label','选择我的苹果车');
    for(const [i,car] of quote.cars.entries()){
     const option=make('option','',car.name+' '+(i+1)+' 号 · 经验 '+car.xp);
     option.value=car.instanceId;
     if(car.instanceId===quote.selectedCarId)option.selected=true;
     choice.append(option);
    }
    const {cost}=quote,reason=!quote.starter||!quote.cars.length?'请回自己的车库领取苹果车':quote.full?'自己的车库已满':
     time()+quote.durationMs>=quote.closes?'本周已来不及收车':quote.wrenches<cost.wrenches||quote.energy<cost.energy?'材料不足，请回车库市场补给':'';
    choice.disabled=busy||!quote.cars.length;
    terms.append(choice,make('p','','扳手 '+cost.wrenches+' 把 · 持有 '+quote.wrenches),
     make('p','','能量 '+cost.energy+' 点 · 持有 '+quote.energy));
    if(!reason)feet.append(button('garage-joint-start','确认消耗并研发',()=>submitFriend(quote,choice.value)));
    if(reason)terms.append(make('strong','',reason));
   }
   card.append(terms,make('p','garage-joint-help',job?job.friend?'回库收车时仍是好友，对方可领研发能量的 1/3。':'回自己车库收车，好友的车辆与材料保持不变。':
    '只扣自己的材料，'+quote.durationMs/1000+' 秒后回自己车库收车。双方原车保留。'),
    make('p','garage-joint-rule',job?.pair?'双车研发请回车库收车。':job&&!job.friend?'自家研发不计分，请先回车库收车。':'本地规则 · 周四零点前收车且仍为好友，快乐之心 +'+quote.points));
  }else{
   card.append(make('p','garage-joint-help','请重新核对好友、赛期与研发进度。'));
   feet.append(button('garage-joint-refresh','重新读取',()=>{errorText='';reload();}));
  }
  feet.append(button('garage-joint-return','回我的车库',backToWorkshop),button('garage-joint-back','返回赛车',()=>openCarDetails(detailCarId,detailReturn)));
  card.append(feet,status());panel.append(card);
 }
 function experienceBar(row){
  const {level,levelSpan:span,experienceInLevel:earned,experienceToNextLevel:left}=row;
  if(![level,span,earned,left].every(n=>Number.isSafeInteger(n)&&n>=0))return;
  const max=level===catalog?.rules?.maxCarLevel;
  if(max?left||span:!span||left+earned!==span)return;
  const caption=max?'小车已满 '+level+' 级':'升到 '+(level+1)+' 级还需 '+left+' 经验';
  const meter=button('garage-car-experience','',()=>{
   const open=meter.getAttribute('aria-expanded')!=='true';
   meter.setAttribute('aria-expanded',String(open));
  });
  meter.setAttribute('aria-label',caption);meter.setAttribute('aria-expanded','false');
  const fill=make('span','garage-car-experience-fill');
  fill.style.width=(max?100:Math.min(100,100*earned/span))+'%';
  meter.append(fill,make('span','garage-car-experience-hint',caption));
  panel.append(meter);
 }
 // Retirement uses the same numbered collection as parking. Never infer
 // the car to remove from a model, a display label, or a page number.
 let retirement=null;
 function validRetirement(g){
  const q=g?.retirement;
  if(q===undefined)return true;
  if(g.readOnly||!g.parking||!Array.isArray(q?.tickets)||q.tickets.length!==g.cars.length||
     !q.tickets.every(x=>typeof x==='string'&&/^[0-9a-f]{32}$/.test(x))||
     new Set(q.tickets).size!==q.tickets.length||!Array.isArray(q.spent)||
     !q.spent.every(s=>/^41000(?:099|10[0-3]|005|05[5-9]|060)$/.test(s)))return false;
  const fresh=q.discardable;
  if(fresh!==undefined&&(!fresh?.jobId||typeof fresh.jobId!=='string'||!fresh.instanceId||
    g.cars.length<2||!g.cars.some(c=>c.instanceId===fresh.instanceId&&c.researchJobId===fresh.jobId)||
    g.parking.spaces.some(s=>s.instanceId===fresh.instanceId)))return false;
  const r=q.last;
  return r===undefined||!!r&&typeof r.instanceId==='string'&&!!r.instanceId&&typeof r.name==='string'&&
    typeof r.requestId==='string'&&typeof r.nextId==='string'&&r.nextId!==r.instanceId&&
    Number.isSafeInteger(r.at)&&r.at>=0&&Number.isSafeInteger(r.server)&&r.server>0&&
    Number.isSafeInteger(r.before)&&r.before>1&&r.after===r.before-1&&r.number>0&&r.number<=r.before&&
    Number.isSafeInteger(r.number)&&Number.isSafeInteger(r.space)&&r.space>=0&&r.space<=6&&
    Number.isSafeInteger(r.version)&&r.version>=0&&g.parking.version>r.version&&r.reward===null&&
    (r.sourceJobId===undefined||typeof r.sourceJobId==='string'&&!!r.sourceJobId&&r.sourceJobId===r.jobId&&r.space===0)&&
    !g.cars.some(c=>c.instanceId===r.instanceId);
 }
 function checkRetirement(result,body){
  if(body.action!=='retireCar')return;
  const g=result?.garage,r=result?.retired,before=ownedCars(),p=state?.parking;
  const row=before.find(c=>c.instanceId===body.instanceId);
  const others=before.filter(c=>c!==row),space=p?.spaces.find(s=>s.instanceId===body.instanceId)?.id||0;
  const fields=['instanceId','requestId','nextId','ticket','version','server','sourceJobId'];
  if(!row||!r||!g||!validParking(g)||!validRetirement(g)||!g.retirement||g.readOnly!==false||
     g.owner?.account!==profile.account||result.profile?.account!==profile.account||result.profile.server!==body.server||
     body.sourceJobId&&(r.jobId!==body.sourceJobId||row.researchJobId!==body.sourceJobId||space!==0)||
     !fields.every(k=>r[k]===body[k])||r.name!==row.name||r.model!==row.id||r.reward!==null||
     r.space!==space||r.number!==before.indexOf(row)+1||r.before!==before.length||r.after!==others.length||
     typeof result.replayed!=='boolean'||g.cars.some(c=>c.instanceId===row.instanceId)||
     g.parking.version<=body.version||!result.replayed&&(
      ![...fields,'before','after','number','model','space','name','at'].every(k=>g.retirement.last?.[k]===r[k])||
      g.parking.version!==body.version+1||g.selectedCarId!==body.nextId||g.cars.length!==others.length||
      !others.every((car,i)=>car.instanceId===g.cars[i].instanceId&&car.id===g.cars[i].id)||
      !p.spaces.every((s,i)=>g.parking.spaces[i].instanceId===(i===0?body.nextId:
        s.instanceId===body.instanceId||s.instanceId===body.nextId?'':s.instanceId))))
   throw Error('退役收据没有核对上，请先查看车库记录。');
 }
 // Read back the exact garage shown on the result page before offering
 // confirmation. Never reinterpret a stale hand-off as regular retirement.
 function openNewDiscard(proposal){
  syncOwner();
  if(!parallelRoom()||viewBusy()||proposal?.account!==profile.account||proposal.server!==profile.server||
     !proposal.ticket||!proposal.jobId||!proposal.instanceId)return false;
  return waitForBook('核对研发新车',async()=>{
   const result=await reload();
   if(!result||result.garage!==state)throw Error('未取得本次车库记录。');
  },()=>{
   if(!parallelRoom())return close();
   const car=atBay(proposal.instanceId),book=state.retirement,fresh=book?.discardable;
   if(!car||fresh?.instanceId!==proposal.instanceId||fresh.jobId!==proposal.jobId||
      car.researchJobId!==proposal.jobId||state.parking.version!==proposal.version||
      book.tickets[ownedCars().indexOf(car)]!==proposal.ticket){
    retirement={outdated:true};mount('retire','核对研发新车');return;
   }
   askRetirement(car,proposal.jobId);
  });
 }
 function neededForTransport(row){
  const id=row?.id==='41000055'?'40030':row?.id==='41000056'?'40031':null;
  return !!id&&!profile.inventory?.transports?.some(item=>Array.isArray(item)&&String(item[0])===id);
 }
 function askRetirement(row,sourceJobId){
  if(neededForTransport(row))return;
  if(!parallelRoom()||!sourceJobId&&row!==detailCar()||!state.retirement)return;
  const cars=ownedCars(),book=state.parking,index=cars.indexOf(row);
  const space=book.spaces.find(s=>s.instanceId===row.instanceId)?.id||0;
  const others=cars.filter(c=>c!==row);
  const next=space===1?others.find(c=>!book.spaces.some(s=>s.instanceId===c.instanceId))||others[0]:
   others.find(c=>c.instanceId===book.spaces[0].instanceId);
  const apple=c=>['41000001','appleCar'].includes(c.id);
  const warning=winterCar(row)?'重购将从雪小鸭开始，研发进度不保留。':apple(row)&&!others.some(apple)?'最后一辆苹果车。普通研发还需要苹果车。':
   !row.researchJobId&&(catalog?.iceCream?.offers?.some(o=>o.id===row.id)||row.id==='41000005'||transportRacer(row))?
   '退役后不会返还限购或兑换资格。':'车饰收藏会保留。';
  const requestId=root.crypto?.randomUUID?.()||'retire-'+Date.now()+'-'+Math.random().toString(36).slice(2);
  const body={action:'retireCar',...(sourceJobId&&{sourceJobId}),requestId,confirmed:true,instanceId:row.instanceId,nextId:next?.instanceId,
   version:book.version,server:profile.server,ticket:state.retirement.tickets[index]};
  const number=c=>'#'+String(cars.indexOf(c)+1).padStart(2,'0')+' '+c.name;
  retirement={row,body,label:number(row),warning,space,next:next&&number(next),phase:'ask'};
  mount('retire',sourceJobId?'丢弃新车':'赛车退役');
 }
 async function submitRetirement(q){
  if(retirement!==q||q.phase!=='ask'||!parallelRoom()||viewBusy())return;
  q.phase='sending';
  const result=await action(q.body);
  if(q!==retirement||mode!=='retire'||!parallelRoom())return;
  if(result){
   q.receipt=result.retired;selected=state.selectedCarId;detailCarId='';
  }else q.phase='uncertain';
  render();
 }
 // A dropped reply is resolved with a read only. It cannot retire a vehicle
 // when the original request never arrived, even on a second click.
 async function readRetirement(q){
  if(q!==retirement||q.phase!=='uncertain'||!parallelRoom()||viewBusy())return;
  q.phase='checking';errorText='';render();
  const result=await reload();
  if(q!==retirement||mode!=='retire'||!parallelRoom())return;
  const r=state?.retirement?.last;
  if(result&&r&&['requestId','ticket','instanceId','server','version','nextId','sourceJobId'].every(k=>r[k]===q.body[k])){
   q.receipt=r;selected=state.selectedCarId;detailCarId='';
  }else if(result)q.phase='changed';
  else q.phase='uncertain';
  render();
 }
 function retire(){
  const q=retirement;
  if(!q||!parallelRoom()){close();return;}
  const r=q.receipt,rows=ownedCars();
  const discard=!!(r?.sourceJobId||q.body?.sourceJobId||q.outdated);
  const verb=discard?'丢弃':'退役';
  const head=r?verb+'记录':discard?'丢弃新车':'赛车退役';
  const card=make('section','garage-retire-card'),actions=make('div','garage-retire-actions');
  card.setAttribute('role',r?'status':'alertdialog');card.setAttribute('aria-label',head);
  header(head);panel.append(card);
  const fleet=()=>{selected=state.selectedCarId;openCars();};
  const research=()=>{close();root.BoxGarageWorkshop.openResearch();};
  const back=()=>discard?button('retire-back','返回研发',research):button('retire-back','返回我的赛车',fleet);
  if(q.outdated){
   card.append(make('h3','','新车或车位已变化。'),make('p','','请返回研发室，重新核对收车记录。'));
   actions.append(back());
  }else if(r){
   card.append(make('b','retire-stamp','已'+verb),make('h3','',r.name+' · 原编号 #'+String(r.number).padStart(2,'0')),
    make('p','',r.space===1?'当前座驾已更换。':r.space?'退役时已腾出 '+r.space+' 号车位。':'已从收藏中移除。'),
    make('p','',verb+'后剩余 '+r.after+' 辆，没有发放补偿。'));
   actions.append(button('retire-back','我的赛车',fleet),discard?button('retire-go','查看研发记录',research):button('retire-go','返回车库',close));
  }else{
   const {row,body,phase}=q;
   const area=make('div','retire-vehicle');
   area.append(carImage(row,'retire-picture',row.name),make('span','',q.label+'　LV '+row.level));
   card.append(area);
   const changed=phase==='changed'||body.server!==profile.server||
    state.retirement?.tickets?.[rows.findIndex(c=>c.instanceId===row.instanceId)]!==body.ticket;
   if(phase==='sending'||phase==='checking')card.append(make('h3','',phase==='sending'?'正在确认'+verb+'…':'正在核对记录…'));
   else if(phase==='uncertain'){
    card.append(make('h3','','请先核对车库'),make('p','',errorText||'这笔'+verb+'还没有核对。'));
    actions.append(button('retire-back','返回车库',close),button('retire-go','核对'+verb+'记录',()=>readRetirement(q)));
   }else if(changed||!q.next||rows.length<2||state.training||state.newCar||state.race?.status==='active'){
    const message=changed?'车库有变化，请重新选择。':rows.length<2?'这是你最后一辆小车了，不能退役！':
     state.newCar?'请先收取研发的新车。':'请先结束训练或比赛。';
    card.append(make('h3','',message));actions.append(back());
   }else{
    card.append(make('h3','',verb+'后不能召回！'),make('p','',discard?
     '只丢弃这次研发的新车，不退还已用的能量、扳手或盒晶。':'本车经验和改装会失去，没有能量、扳手或其他补偿。'),
     make('p','',discard?'保留研发记录和已获得的赛分。':q.warning),make('p','retire-slot',q.space===1?'接替座驾　'+q.next:
      q.space?'腾出 '+q.space+' 号车位，保留当前座驾。':'此车未停放，保留当前座驾。'));
    actions.append(button('retire-back','再想想',discard?research:()=>openCarDetails(row.instanceId,detailReturn)),
     button('retire-yes','确认'+verb,()=>submitRetirement(q)));
   }
  }
  card.append(actions);
 }
 function carDetails(){
  delete panel.dataset.switchable;
  const row=detailCar();header(row?.name||'赛车详情');
  if(row?.name?.length>=7)panel.querySelector('.garage-growth-title').dataset.long='yes';
  const back=button('garage-car-browser-back',detailReturn==='cars'?(readOnly()?'返回好友赛车':'返回我的赛车'):'返回车库',carBrowserBack);panel.append(back,status());
  if(!row){panel.append(make('p','garage-car-detail-missing',readOnly()?'这辆赛车已不在好友的车库中':'这辆赛车已不在你的车库中'));return;}
  panel.append(typeof row.image==='string'&&row.image.trim()?carImage(row,'garage-car-detail-image',row.name):make('p','garage-car-detail-image-unknown','外观未知'));
  if(parallelRoom()&&state.retirement)
   {
    const locked=neededForTransport(row);
    const retire=button('garage-retire',locked?'待造车':'退役',()=>askRetirement(row),locked);
    if(locked)retire.title='造好'+(row.id==='41000056'?'驶坨坨':'灵蛇之珠车')+'再退役，保留唯一的赛车。';
    panel.append(retire);
   }
  const fields=make('dl','garage-car-detail-fields');
  const flavors=catalog?.iceCream?.offers,icy=flavors?.some(item=>item.id===row.id);
  // Keep the recorded fields on the original card. On the local ice cream
  // cars show the actual training stats, not invented power or medal counts.
  const classic=transportRacer(row)||catalog?.classicCars?.some(c=>c.id===row.id),snow=winterCar(row);
  const stats=icy||classic||snow?[['速度',row.stats?.speed],['加速',row.stats?.acceleration],['操控',row.stats?.handling]]:
   [['功率',row.power],['品质',row.quality],['奖牌',row.medals]];
  for(const [label,value] of [['系列',row.series],['等级',row.level],...stats]){
   const field=make('div','garage-car-detail-field');field.append(make('dt','',label),make('dd','',originalField(value)));fields.append(field);
  }
  const previews=make('div','garage-car-growth-previews'),apple=['appleCar','41000001'].includes(row.id);previews.setAttribute('aria-label','成长外观预览，解锁条件未知');
  if(snow)previews.setAttribute('aria-label','冰雪系列研发顺序');
  if(icy)previews.setAttribute('aria-label','冰淇淋系列车型展示');
  if(classic)previews.setAttribute('aria-label','车饰搭配预览');
  for(let index=1;index<=5;index++){
   const tile=make('div','garage-car-growth-preview');tile.dataset.preview=String(index);
   if(apple)tile.append(image(CAR_BROWSER_ART+'growth-preview-'+index+'-source.png','garage-car-preview-image','录像苹果车成长外观 '+index));
   else if(snow){
    const offer=catalog.snowSeries[index-1];
    tile.dataset.snow=index-1===snow.tier?'current':index-1<snow.tier?'done':'next';
    tile.append(carImage(offer,'garage-car-preview-image',offer.name));tile.title=offer.name;
   }
   else if(icy){const offer=flavors[index-1];tile.append(carImage(offer,'garage-car-preview-image',offer.name));tile.title=offer.name;}
   else if(classic&&catalog.charms?.[index-1]){
    const trim=catalog.charms[index-1];
    tile.append(carImage({...row,charmId:trim.id},'garage-car-preview-image',row.name+trim.name));tile.title=trim.name;
   }else tile.append(make('span','garage-car-preview-unknown','未知'));
   previews.append(tile);
  }
  const note=make('p','garage-car-preview-note',snow?row.name+' · '+row.quality+' · 本地补绘':apple?'成长外观预览 · 条件未知':icy?'冰淇淋系列 · 五款独立赛车':classic?'车饰搭配预览 · 佩戴需先获得车饰':'成长外观原图未知');
  const idle=!readOnly()&&!state.training&&state.race?.status!=='active';
  const learning=!readOnly()&&taskFor(row.instanceId);
  const train=button('garage-car-detail-train',learning?'查看训练':'训练',()=>{
   const current=detailCar();if(!current)return;selected=current.instanceId;
   if(learning)return inspectTraining(learning);
   if(state?.training&&!parallelRoom()&&root.BoxSocial?.goHome)return inGarage(openModes);
   openModes();
  },readOnly()||state.race?.status==='active'||!!state.training&&!parallelRoom()&&!root.BoxSocial?.goHome);
  train.title=learning?'查看这辆车的训练进度':readOnly()?'只能训练自己的车':state.race?.status==='active'?'请先结束当前比赛':'打开现有训练模式';
  const challenge=readOnly()?button('garage-car-detail-pk','赛车PK',()=>{const current=detailCar();if(current)root.BoxGaragePK?.openChallenge?.(targetOwner(),current.instanceId);},!root.BoxGaragePK?.openChallenge||state.challengeAllowed===false):button('garage-car-detail-challenge','挑战赛',()=>{const current=detailCar();if(!current)return;selected=current.instanceId;openRaceGuide();},!idle);challenge.title=readOnly()?'选择我的赛车，邀请好友参加PK':'单人挑战、比赛教学和拉力赛报名';
  panel.append(fields,previews,note,train,challenge);experienceBar(row);
  const canVisit=apple&&validQuote()&&!!root.BoxSocial?.goHome&&!!root.BoxGarageWorkshop?.openResearch;
  const craft=['41000055','41000056'].includes(row.id)&&!!root.BoxGarageWorkshop?.openVehicle;
  const research=craft?button('garage-car-detail-research','制造',()=>inGarage(()=>root.BoxGarageWorkshop.openVehicle(row.id)),!idle):
   snow?button('garage-car-detail-research','研发',()=>inGarage(()=>openTune(row.instanceId)),!idle):
   button('garage-car-detail-research','研发',canVisit?()=>mount('joint','能工巧匠'):goResearch,!canVisit&&(readOnly()||!root.BoxGarageWorkshop?.openResearch));
  if(canVisit)research.dataset.joint='yes';
  if(snow&&idle)research.dataset.snow='yes';
  research.title=craft?'查看交通工具配方':snow?(readOnly()?'只能研发自己的赛车':'查看冰雪系列研发材料'):canVisit?'能工巧匠 · 选自己的苹果车参加好友研发':readOnly()?'参观好友车库时不能研发':root.BoxGarageWorkshop?.openResearch?'打开赛车研发':'原规则未知，暂未开放';panel.append(research);
  const decoration=button('garage-car-detail-decoration','装饰',()=>inGarage(()=>openPaint(row.instanceId)),!canCustomize(row)||!idle);
  decoration.title=readOnly()?'不能装饰好友的赛车':!canCustomize(row)?'该车暂不支持装饰':idle?'打开小车装饰':'请先结束当前训练或比赛';
  panel.append(decoration);
  if(!readOnly()&&ownedCars().length>1&&state.selectedCarId!==row.instanceId){
   const choose=button('garage-use-car','换成这辆',async()=>{
    const view=revision;
    const result=await action({action:'selectCar',instanceId:row.instanceId});
    if(view===revision&&mode==='carDetails'&&result?.garage?.selectedCarId===row.instanceId){
     selected=row.instanceId;close();
    }
   },!idle);
   panel.dataset.switchable='yes';
   panel.append(choose);
  }
  const upgrade=button('garage-car-detail-modify',snow?'材料':'改装',()=>inGarage(()=>openTune(row.instanceId)),!canCustomize(row)||!idle);
  upgrade.title=readOnly()?'不能改装好友的赛车':!canCustomize(row)?'该车暂不支持改装':idle?'查看本车改装零件':'请先结束当前训练或比赛';
  const rallyEntry=button('garage-car-detail-rally','拉力赛',()=>openRally(row.instanceId),!idle);
  rallyEntry.title=idle?'查看盒子拉力赛报名条件':readOnly()?'请回到自己的车库参赛':'请先结束当前训练或比赛';
  const pairAllowed=!snow&&validPair()&&canCustomize(row)&&!!root.BoxSocial?.goHome&&!!root.BoxGarageWorkshop?.openResearch;
  if(pairAllowed){
   const entry=button('garage-car-detail-rally garage-car-detail-pair','双车研发',openPair);
   entry.title='选择自己的赛车，20 分钟后回自己车库收车';
   if(canVisit){research.textContent='活动研发';research.title='能工巧匠 · 苹果车 60 秒研发';}
   panel.append(upgrade,entry);
  }else panel.append(upgrade,rallyEntry);
 }
 // E1 12:45. The tray is initially empty. Unlocks are based solely on
 // completed friend races; neither browsing nor previewing spends resources.
 // The PK tray keeps its three unlocks. A spray preview is tied to the
 // exact car, previous paint and version shown before confirmation.
 const sprayIds=['gray','sun','leaf','orange','rose','mint','ocean','berry','grape'];
 const sprayFields=['action','owner','server','instanceId','paintId','previousPaintId','version','requestId','confirmed'];
 const sprayCode=value=>value===''||value==='cocoa'||sprayIds.includes(value);
 const sprayName=id=>id==='cocoa'?'可可棕':id?catalog?.sprayPaints?.find(p=>p.id===id)?.name||'未知颜色':'原画';
 const sprayVersion=row=>row?.paintVersion===undefined?0:row.paintVersion;
 const sprayOrderId=id=>typeof id==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(id);
 const sprayModel=(row,book=catalog)=>!!row&&(transportRacer(row)||['appleCar','41000001'].includes(row.id)||
   Array.isArray(book?.classicCars)&&book.classicCars.some(model=>model?.id===row.id));
 function sprayPalette(book=catalog){
  const list=book?.sprayPaints;
  return typeof root.BoxGarageEntry?.swatch==='function'&&Array.isArray(list)&&list.length===9&&sprayIds.every((id,i)=>{
   const p=list[i],old=i>=6&&book.paints?.[i-6];
   return p?.id===id&&typeof p.name==='string'&&p.name.trim()&&p.races===Math.max(0,i-5)&&
    (i<6||old?.id===id&&old.name===p.name&&old.races===p.races);
  });
 }
 const sprayValid=b=>b?.action==='sprayCar'&&b.owner===profile.account&&b.confirmed===true&&
  Object.keys(b).length===9&&sprayFields.every(key=>Object.hasOwn(b,key))&&
  Number.isSafeInteger(b.server)&&b.server>0&&sprayOrderId(b.requestId)&&
  typeof b.instanceId==='string'&&b.instanceId.trim()&&b.instanceId.length<=160&&!/[\x00-\x1f\x7f]/.test(b.instanceId)&&
  Number.isSafeInteger(b.version)&&b.version>=0&&b.paintId!=='cocoa'&&sprayCode(b.paintId)&&sprayCode(b.previousPaintId)&&b.paintId!==b.previousPaintId;
 const sprayBags=new Map();
 const sprayKey=()=> 'box-garage-spray-v1:'+profile.account;
 // Only unresolved user confirmations survive a same-tab reload. No other
 // player's order, balance, car or paint is read from this storage.
 function sprayOrders(){
  const key=sprayKey();
  if(!sprayBags.has(key)){
   const orders=new Map();
   try{
    const raw=root.sessionStorage?.getItem(key);
    if(raw&&raw.length<=65536){
     const list=JSON.parse(raw);
     if(Array.isArray(list))for(const b of list)if(sprayValid(b))orders.set(b.instanceId,b);
    }
   }catch{}
   sprayBags.set(key,orders);
  }
  return sprayBags.get(key);
 }
 function saveSpray(b,remove=false){
  const orders=sprayOrders();
  if(remove){if(orders.get(b.instanceId)?.requestId!==b.requestId)return;orders.delete(b.instanceId);}
  else orders.set(b.instanceId,b);
  try{
   if(orders.size)root.sessionStorage?.setItem(sprayKey(),JSON.stringify([...orders.values()]));
   else root.sessionStorage?.removeItem(sprayKey());
  }catch{}
 }
 function sprayRoom(){
  const p=root.BoxAPI?.getProfile?.(),online=root.BoxOnline,r=online?.room;
  return atOwnGarage()&&p.scene==='garage'&&p.visitOwner===p.account&&p.visitTeamId==null&&
   online?.ready&&r?.scene==='garage'&&r.owner===p.account&&r.server===p.server&&r.teamId==null&&
   typeof online.sceneEpoch==='string'&&online.sceneEpoch;
 }
 let sprayDesk=null;
 function checkSpray(result,b){
  const r=result?.spray,g=result?.garage,p=result?.profile,old=ownedCars().find(c=>c.instanceId===b.instanceId);
  const rows=Array.isArray(g?.cars)&&g.cars.filter(c=>c.instanceId===b.instanceId),car=rows?.[0];
  const expected=b.version+1,version=sprayVersion(car);
  if(!r||Object.keys(result).length!==7||Object.keys(r).length!==10||!sprayFields.every(k=>r[k]===b[k])||
     !Number.isSafeInteger(r.at)||r.at<0||!Number.isSafeInteger(result.serverTime)||r.at>result.serverTime||
     !sprayPalette(result.catalog)||result.readOnly!==false||g?.readOnly!==false||
     g.owner?.account!==b.owner||p?.account!==b.owner||p.server!==profile.server||p.scene!=='garage'||p.visitOwner!==b.owner||p.visitTeamId!=null||
     typeof result.replayed!=='boolean'||!rows||rows.length>1||
     !result.replayed&&(!car||!old||b.server!==p.server||version!==expected||old.id!==car.id||
      (old.paintId??'')!==b.previousPaintId||sprayVersion(old)!==b.version)||
     car&&(!sprayModel(car,result.catalog)||old&&old.id!==car.id||!Number.isSafeInteger(version)||version<expected||
      version<sprayVersion(old)||!sprayCode(car.paintId??'')||version===expected&&(car.paintId??'')!==b.paintId))
    throw Error('未能核准这辆车和喷枪回单，请按原单重试。');
 }
 async function openFreePaint(id){
  if(!atOwnGarage()||viewBusy())return;
  const owner=profile.account,server=profile.server,result=await reload();
  if(!layer&&result&&result.garage===state&&owner===profile.account&&server===profile.server)openSpray(id,true);
 }
 function openSpray(id,floor=false){
  if(!atOwnGarage()||viewBusy()||!sprayPalette())return;
  const row=ownedCars().find(c=>c.instanceId===id),pending=sprayOrders().get(id);
  if(!pending&&(!sprayModel(row)||!sprayCode(row.paintId??'')||!Number.isSafeInteger(sprayVersion(row))||sprayVersion(row)<0))return;
  detailCarId=id;
  sprayDesk={id,floor,model:row?.id,before:row?.paintId||'',choice:pending?.paintId??row?.paintId??'',version:sprayVersion(row),
   number:ownedCars().indexOf(row)+1,confirm:false};
  mount('spray','变色喷枪');
 }
 function sprayBack(){
  const desk=sprayDesk,row=detailCar();
  if(!desk||viewBusy())return;
  if(desk.confirm){desk.confirm=false;errorText='';render();panel?.focus();return;}
  if(desk.floor||!row){close();return;}
  if(desk.done)return openCarDetails(desk.id,detailReturn);
  paintChoice=row.paintId||'';charmChoice=row.charmId||'';charmOpen=false;mount('paint','小车装饰');
 }
 function sprayIdle(){
  return !state?.training&&state?.race?.status!=='active'&&!state?.newCar&&
   !['pending','active'].includes(root.BoxGaragePK?.pk?.status);
 }
 function spraySame(desk,row){
  return !!row&&row.id===desk.model&&row.instanceId===desk.id&&sprayVersion(row)===desk.version&&
   (row.paintId??'')===desk.before&&ownedCars().indexOf(row)+1===desk.number;
 }
 async function spraySubmit(desk){
  if(sprayDesk!==desk||mode!=='spray'||viewBusy()||desk.done)return;
  const original=sprayOrders().get(desk.id),epoch=sprayRoom();
  if(!epoch){error(Error('请回本人车库，等站台同步后再试。'));return;}
  let body=original;
  if(!body){
   const row=detailCar(),paint=catalog?.sprayPaints?.find(p=>p.id===desk.choice);
   if(!desk.confirm||!spraySame(desk,row)||!sprayIdle()||!sprayPalette()||!sprayModel(row)||
      desk.choice===desk.before||desk.choice&&(!paint||paint.races>(state.completedFriendRaces||0)))return;
   const requestId=root.crypto?.randomUUID?.()||(root.crypto?.getRandomValues&&
    [...root.crypto.getRandomValues(new Uint8Array(16))].map(n=>n.toString(16).padStart(2,'0')).join(''));
   body={action:'sprayCar',owner:profile.account,server:profile.server,instanceId:desk.id,paintId:desk.choice,
    previousPaintId:desk.before,version:desk.version,requestId,confirmed:true};
   if(!sprayValid(body)){error(Error('无法生成喷枪确认单，请重新打开车库。'));return;}
   saveSpray(body);
  }
  desk.confirm=false;desk.epoch=epoch;desk.retry=!!original;
  const view=revision,result=await action(body);
  if(view!==revision||sprayDesk!==desk||mode!=='spray')return;
  if(result){
   saveSpray(body,true);desk.done=result.spray;desk.replayed=result.replayed;
  }else if(!sprayOrders().has(desk.id)){
   desk.stale=true;
  }
  render();
 }
 async function sprayRefresh(desk){
  if(sprayDesk!==desk||desk.loading)return;
  desk.loading=true;errorText='';render();
  const result=await reload();
  if(sprayDesk!==desk)return;
  desk.loading=false;
  if(result&&result.garage===state&&detailCar()&&sprayPalette())openSpray(desk.id,desk.floor);
  else render();
 }
 function sprayView(){
  const s=sprayDesk,row=detailCar();
  if(!s||s.id!==detailCarId||!sprayPalette()){header('请重新打开小车装饰');return;}
  const pending=sprayOrders().get(s.id),order=s.done||pending;
  const stale=!order&&(s.stale||!spraySame(s,row)),choosing=!order&&!stale&&!s.confirm;
  const title=row?'第 '+(ownedCars().indexOf(row)+1)+' 辆 · '+row.name+'　LV '+row.level:'这辆赛车已不在车库';
  const sheet=make('div','garage-spray-sheet'),left=make('div','garage-spray-compare'),right=make('div','garage-spray-palette');
  sheet.dataset.instanceId=s.id;
  const tag=make('h3','garage-spray-car',title);
  left.append(tag);
  function picture(label,id){
   const tile=make('div','garage-spray-stand');
   tile.append(make('span','',label));
   if(row)tile.append(carImage({...row,paintId:id},'garage-spray-car-art',row.name+' · '+sprayName(id)));
   else tile.append(make('span','garage-spray-gone','车辆未在库'));
   tile.append(make('b','',sprayName(id)));left.append(tile);
  }
  picture(row?'当前车色':'原单之前',row?row.paintId||'':order?.previousPaintId||s.before);
  picture(order?'原单颜色':stale?'上次预览':'试色预览',order?.paintId??s.choice);
  const bar=make('div','garage-spray-actions');
  function control(label,run,disabled=false){bar.append(button('garage-spray-key',label,run,disabled));}
  const back=s.confirm?'继续选色':s.floor||!row?'返回车库':s.done?'查看这辆车':'返回装饰';
  control(back,sprayBack,s.loading);
  const name=sprayName(s.choice);
  let note='';
  if(choosing){
   const count=state.completedFriendRaces||0;
   right.setAttribute('role','group');right.setAttribute('aria-label','喷枪九色');
   for(const color of catalog.sprayPaints){
    const locked=color.races>count;
    const key=button('garage-spray-color','',()=>{
     if(sprayDesk!==s||s.confirm||s.done||sprayOrders().has(s.id))return;
     s.choice=color.id;errorText='';render();
     [...panel.querySelectorAll('.garage-spray-color')].find(k=>k.dataset.shade===s.choice)?.focus();
    },locked);
    key.style.cssText='--spray:'+root.BoxGarageEntry.swatch(color.id);
    key.dataset.shade=color.id;key.setAttribute('aria-label',color.name+(locked?' · 好友 PK 完赛 '+color.races+' 场解锁':''));
    key.setAttribute('aria-pressed',String(s.choice===color.id));
    key.append(make('i',''),make('b','',color.name));
    if(locked)key.append(make('small','','PK '+color.races+' 场'));
    right.append(key);
   }
   note=sprayIdle()?'好友 PK 已完赛 '+count+' 场 · 试色不保存，下一步再确认。':'请先结束训练、比赛或研发并收车。';
   control('恢复原画',()=>{s.choice='';errorText='';render();},!s.choice);
   if(root.BoxGarageWorkshop?.openGunRack)control('喷枪仓库',()=>{
    if(sprayDesk===s&&atOwnGarage()&&!viewBusy())
     root.BoxGarageWorkshop.openGunRack(s.id,()=>sprayDesk===s&&!s.confirm&&atOwnGarage()&&!viewBusy(),close,error);
   });
   control('下一步',()=>{if(s.choice!==s.before&&sprayIdle()){s.confirm=true;render();panel?.focus();}},
    s.choice===s.before||!sprayIdle());
  }else{
   right.className='garage-spray-summary';
   let head,text;
   if(s.done){
    head=s.replayed?'原单已核对':'喷枪已完成';
    text='当时从'+sprayName(order.previousPaintId)+'换成'+sprayName(order.paintId)+'。';
    note=!row?'此车已不在库，仅回看原单。':sprayVersion(row)>order.version+1?'这辆车后来又换过颜色，请看左侧当前车色。':'只改变了这辆车的外观。';
   }else if(pending){
    head=viewBusy()?'正在核对喷枪…':'上次喷漆尚未核实';
    text=pending.server+' 号站台 · '+sprayName(pending.previousPaintId)+' → '+sprayName(pending.paintId);
    note='已完成只核单，若尚未执行，重试会按原单给这辆车喷漆。';
    control('按原单重试',()=>spraySubmit(s));
   }else if(stale){
    head='需要重新核对';text='刚才的预览已失效，不会自动喷漆。';
    if(row)control(s.loading?'正在读取…':'重新读取',()=>sprayRefresh(s),s.loading);
   }else{
    head=s.choice?'确认喷上'+name+'？':'确认恢复原画？';
    text='只改第 '+s.number+' 辆'+row.name+'。保留车饰、赛车属性和出赛选择。';
    note='本次不扣盒币、盒晶、能量或扳手。';
    control(s.choice?'确认喷漆':'确认恢复',()=>spraySubmit(s),!sprayIdle());
   }
   right.append(make('strong','',head),make('p','',text));
  }
  const info=make('p','garage-spray-info',errorText||note);
  info.setAttribute('role',errorText?'alert':'status');
  const rule=make('p','garage-spray-rule','本机重温 · 灰色计入九色，另补五色，均免费。三款 PK 色沿用原解锁条件。');
  const x=button('garage-growth-close','关闭',close);
  sheet.append(left,right);
  panel.append(make('h2','','变色喷枪'),prop('flags','garage-spray-flag'),x,sheet,rule,info,bar);
 }
 let paintChoice='',charmChoice='',charmOpen=false;
 function switchTrim(row){
  return button('garage-paint-switch',charmOpen?'涂装':'车饰',()=>{
   charmOpen=!charmOpen;paintChoice=row.paintId||'';charmChoice=row.charmId||'';render();
  });
 }
 function charmBoard(row,back){
  const pieces=catalog.charms.filter(c=>charmSrc(c.id)),box=state.charmCase,have=box.owned;
  const wings=catalog.shopCharm,shop=wings?.id==='42000032'&&have.includes(wings.id);
  const all=shop?[...pieces,wings]:pieces;
  const chosen=all.find(c=>c.id===charmChoice),current=row.charmId||'';
  const locked=!!chosen&&!have.includes(charmChoice),ready=current!==charmChoice&&!locked&&(!charmChoice||chosen);
  const sheet=make('div','garage-paint-sheet'),plate=make('div','garage-paint-plate');
  const preview=carImage({...row,charmId:charmChoice},'garage-paint-preview',row.name+' · '+(chosen?.name||'无车饰'));
  const remove=button('garage-paint-remove','不戴',()=>{charmChoice='';render();},!charmChoice);
  remove.title='先看取下效果，确认后保存';plate.append(preview,remove);
  const grid=make('div','garage-charm-grid');
  if(shop)sheet.dataset.wings='yes';
  for(const item of all){
   const owned=have.includes(item.id);
   const tile=button('garage-charm-tile','',()=>{charmChoice=item.id;render();});
   tile.dataset.owned=String(owned);tile.dataset.charm=item.id;
   tile.setAttribute('aria-label',item.name+(owned?' · 已获得':' · 试戴'));
   tile.setAttribute('aria-pressed',String(item.id===charmChoice));
   tile.title=item.name+(owned?' · 已获得':' · 可试戴，好友赛车 PK 有机会获得');
   tile.append(image(charmSrc(item.id),'garage-charm-icon'),make('span','',item.name));
   grid.append(tile);
  }
  const details=make('div','garage-paint-cost garage-charm-info');
  const caption=locked?'试戴中':current===charmChoice?(current?'已装上':'未装饰'):(charmChoice?'可以装上':'确认取下');
  details.append(make('span','',chosen?.name||'无车饰'),make('span','',caption),make('span','','免费 · 保留涂装'));
  const count=pieces.filter(c=>have.includes(c.id)).length;
  const sub=count===pieces.length?'已集齐全部车饰':box.guaranteed?'下场完赛必得新车饰':'完赛有机会得新车饰';
  const progress=make('div','garage-charm-progress');
  progress.append(make('strong','','好友 PK   '+count+'/'+pieces.length),make('span','',sub));
  const apply=button('garage-paint-apply',charmChoice?'装上':'取下',async()=>{
   const view=revision,result=await action({action:'fitCharm',instanceId:row.instanceId,charmId:charmChoice,version:row.charmVersion??0});
   if(result&&view===revision&&layer)back();
  },!ready||!!state.training||state.race?.status==='active');
  const cancel=button('garage-paint-cancel','取消',back),x=button('garage-paint-x','×',close);
  x.setAttribute('aria-label','关闭');
  const note=make('p','garage-paint-note',locked?chosen.name+' 还没得到，去好友的车库挑战小车吧！':chosen===wings&&shop?'梦想翅膀来自车车商城 · 佩戴时保留涂装':'点击车饰试戴 · 首场必得，落空后下一场必得');
  note.setAttribute('aria-live','polite');
  sheet.append(plate,details,grid,progress,apply,cancel);
  panel.append(make('h2','garage-paint-heading','车饰收藏'),prop('flags','garage-paint-flags'),switchTrim(row),sheet,x,note,status());
 }
 function openPaint(id){
  const row=ownedCars().find(candidate=>candidate.instanceId===id);
  if(!row||readOnly())return openCars();
  detailCarId=id;
  if(!layer)detailReturn='cars';
  paintChoice=row.paintId||'';charmChoice=row.charmId||'';charmOpen=false;
  mount('paint','小车装饰');
  reload();
 }
 function paint(){
  const row=detailCar(),back=()=>openCarDetails(detailCarId,detailReturn);
  if(!row){header('小车装饰');panel.append(make('p','garage-car-detail-missing','这辆赛车已不在你的车库中'));return;}
  if(charmOpen&&catalog?.charms&&state.charmCase)return charmBoard(row,back);
  if(sprayPalette()&&sprayModel(row)&&atOwnGarage())
   panel.append(button('garage-paint-gun','变色喷枪',()=>openSpray(row.instanceId)));
  if(catalog?.charms&&state.charmCase)panel.append(switchTrim(row));
  const races=state.completedFriendRaces||0,colors=catalog?.paints||[];
  const unlocked=colors.filter(item=>item.races<=races),next=colors[unlocked.length];
  const current=row.paintId||'',chosen=unlocked.find(p=>p.id===paintChoice);
  const changed=paintChoice!==current&&(!paintChoice||!!chosen);
  const sheet=make('div','garage-paint-sheet'),plate=make('div','garage-paint-plate');
  const preview=carImage({...row,paintId:paintChoice},'garage-paint-preview',row.name+' · '+(chosen?.name||(paintChoice?sprayName(paintChoice):'原色')));
  const remove=button('garage-paint-remove','恢复',()=>{paintChoice='';render();},!paintChoice);
  remove.title='预览原色，点装饰保存';
  plate.append(preview,remove);
  const grid=make('div','garage-paint-grid');grid.setAttribute('aria-label','已获得的装饰零件');
  for(let i=0;i<12;i++){
   const color=unlocked[i];
   if(!color){const empty=make('div','garage-paint-empty');empty.setAttribute('aria-hidden','true');grid.append(empty);continue;}
   const tile=button('garage-paint-color','',()=>{paintChoice=color.id;render();});
   tile.setAttribute('aria-label',color.name);tile.setAttribute('aria-pressed',String(color.id===paintChoice));
   tile.title=color.name+' · 好友赛车 PK 完赛 '+color.races+' 场';
   tile.append(carImage({...row,paintId:color.id},'garage-paint-mini',''),make('span','',color.name));
   grid.append(tile);
  }
  const details=make('div','garage-paint-cost');
  for(const [label,key] of [['能量','energy'],['扳手','wrench'],['成功率','']]){
   const line=make('span','',label+'：');if(key)line.append(prop(key,'garage-paint-ico'));
   line.append(make('b','',changed||chosen?(key?'0':'100%'):'?'));details.append(line);
  }
  const apply=button('garage-paint-apply','装饰',async()=>{
   const view=revision,result=await action({action:'paintCar',instanceId:row.instanceId,paintId:paintChoice,previousPaintId:current});
   if(result&&view===revision&&layer)back();
  },!changed||!!state.training||state.race?.status==='active');
  const cancel=button('garage-paint-cancel','取消',back),x=button('garage-paint-x','×',close);
  x.setAttribute('aria-label','关闭');
  const hint=next?'好友赛车 PK 完赛 '+races+'/'+next.races+' 场解锁'+next.name:'三款涂装已集齐';
  const note=make('p','garage-paint-note',hint+' · 只换外观，不扣资源');
  note.setAttribute('aria-live','polite');
  sheet.append(plate,details,grid,make('span','garage-paint-page','1/1'),apply,cancel);
  panel.append(make('h2','garage-paint-heading','小车装饰'),prop('flags','garage-paint-flags'),sheet,x,note,status());
 }
 const topics=[
  ['训练','提升小车的等级',[APPLE]],
  ['比赛','参加各种比赛',[RACE_DEMO_ART+'rival-car-v1.png',APPLE,RACE_DEMO_ART+'rival-car-v1.png']],
  ['研发','研究新的小车',[LESSON_ART+'wrench.svg','UI/garage/native-collection/repair-arm.png',CAR_BROWSER_ART+'growth-preview-4-source.png']],
  ['设备','收取车库经验\n与能量',[LESSON_ART+'toolbox.svg','UI/garage/native-collection/red-machine.png']]
 ];
 function enterLesson(phase,settings={}){
  lesson={phase,...settings};lessonAward=null;errorText='';
  mount('lesson',phase==='won'?'攻略完成':'导航员跑跑');
 }
 function nextLesson(phase){if(!lesson||mode!=='lesson')return;lesson.phase=phase;errorText='';render();}
 function currentLesson(session){return mode==='lesson'&&session===lesson&&!!layer&&!readOnly();}
 function showAward(result){
  if(!result?.lessonReceipt)return;
  enterLesson('won',{receipt:result.lessonReceipt,message:result.message,winUntil:Date.now()+1850});
 }
 function showGuideAward(){
  if(!lesson?.receipt)return;
  lessonAward=lesson.receipt;mount('guide','小车攻略');
 }
 async function skipLesson(){
  const session=lesson;
  if(state?.canClaimStarter&&!state.tutorial?.skipped){
   const saved=await action({action:'skipTutorial'});if(!saved||!currentLesson(session))return;
  }
  mount('garage','我的赛车车库');
 }
 function coach(text,label,press,{extra,compact=false,advance}={}){
  const board=garageBoard();
  board.className+=' garage-lesson-speech'+(compact?' garage-lesson-compact':'');
  board.append(image('UI/garage/growth/robot-guide-v1.png','garage-lesson-coach','导航员跑跑'));
  const body=make('div','garage-lesson-content');body.append(make('p','',text));if(extra)body.append(extra);
  const next=advance||button('garage-lesson-next',label,press,!state);
  next.append(prop('mouse','garage-lesson-mouse'));
  board.append(body,next);panel.append(make('div','garage-lesson-dim'),board);
 }
 function starterItems(){
  const items=make('div','garage-lesson-items'),starter=catalog?.starter;
  for(const [icon,label,n] of [[APPLE,'苹果车',1],['toolbox','简易工具箱',starter?.toolboxes],['wrench','扳手',starter?.wrenches],['energy','能量',starter?.energy]]){
   const item=make('div','');item.append(icon===APPLE?image(APPLE,'garage-lesson-icon'):prop(icon),make('strong','',label),make('b','','+'+actual(n)));items.append(item);
  }
  return items;
 }
 function lessonTopic(index){
  const [title,subtitle,icons]=topics[index],extra=make('div','garage-lesson-topic topic-'+index);
  extra.append(make('strong','',title),make('b','',subtitle));
  const scene=make('div','garage-lesson-vignette');
  icons.forEach(src=>scene.append(image(src,'garage-lesson-slide-icon')));
  extra.append(scene);
  coach('','下一步',()=>nextLesson(index===3?'letsTrain':'topic'+(index+1)),{extra});
 }
 function blueHint(text,extra=''){panel.append(make('p','garage-lesson-hint '+extra,text));}
 async function claimTraining(){
  const session=lesson,result=await action({action:'claimTrainingLesson'});
  if(currentLesson(session)&&result)showAward(result);
 }
 async function beginTrain(){
  const session=lesson,row=car();
  if(!row)return;
  const result=await action({action:'train',instanceId:row.instanceId,mode:'basic',lesson:true});
  if(currentLesson(session)&&result){lesson.task=result.training;nextLesson('driving');}
 }
 async function finishLessonTrain(quick){
  const session=lesson;
  if(!session.task||session.task.trainingId!==state?.training?.trainingId)return;
  const result=await action({action:quick?'quickFinish':'finishTraining',trainingId:session.task.trainingId});
  if(!result||!currentLesson(session))return;
  lesson.xp=result.training.xp;lesson.diamonds=result.training.sports?.amount;nextLesson('finished');
 }
 // Balance and price are separate: only a deliberate supply click exchanges coins.
 // A mature training never needs a crystal, even if the prompt was already open.
 function quickQuestion(task,accept,back,shop){
  const cost=catalog.rules.quickCrystals,ready=time()>=task.readyAt,short=state.eggCrystals<cost;
  const sheet=make('section','garage-lesson-sheet garage-lesson-confirm');sheet.setAttribute('role','alertdialog');
  sheet.setAttribute('aria-label','确认快速完成');
  const question=make('p','',ready?'训练已完成，不需要消耗蛋晶。':'您想花费 '+cost+' 蛋晶快速结束训练吗？');
  const hint=make('span','',ready?'可直接返回车库':(short?'蛋晶不足 · ':'')+'现有 '+state.eggCrystals+' 蛋晶 · '+profile.coins+' 盒币');
  sheet.append(prop('egg','garage-lesson-crystal'),question,hint);
  if(!ready&&short){
   sheet.append(button('garage-lesson-buy',catalog.rules.crystalPrice+' 盒币兑换 1 蛋晶',shop,profile.coins<catalog.rules.crystalPrice));
  }else sheet.append(button('garage-lesson-yes','确定',accept));
  sheet.append(button('garage-lesson-no','取消',back));
  panel.append(make('div','garage-lesson-dim'),sheet);
  if(!ready){
   timer=setInterval(()=>{if(time()>=task.readyAt&&!viewBusy())render();},250);
  }
 }
 function driveLesson(phase){
  const task=lesson.task;
  if(!task||state.training?.trainingId!==task.trainingId){
   coach('这次训练已结束，\n回攻略查看进度吧！','返回攻略',openGuide,{compact:true});return;
  }
  const row=state.cars.find(c=>c.instanceId===task.instanceId),prompt=phase==='quick',ready=time()>=task.readyAt;
  panel.append(carImage(row,'garage-lesson-driving',row?.name||'小车'));
  const box=make('div','garage-lesson-watch');
  box.append(carImage(row,'garage-lesson-portrait'),make('strong','',row?.name||'小车'),make('span','garage-growth-countdown',remaining(task)+'秒'));
  if(ready)box.append(button('garage-lesson-speed','训练完成',()=>finishLessonTrain(false),prompt));
  else box.append(button('garage-lesson-speed','快速完成',()=>nextLesson('quick'),prompt));
  panel.append(box);
  if(prompt){
   const session=lesson;
   quickQuestion(task,()=>finishLessonTrain(true),()=>nextLesson('driving'),async()=>{
    if(time()>=task.readyAt){render();return;}
    const result=await action({action:'buySupply',kind:'eggCrystals',quantity:1});
    if(result&&currentLesson(session))render();
   });
   return;
  }
  blueHint(ready?'训练结束了，点击“训练完成”！':'使用蛋晶可以快速完成，也可以等倒计时结束。','garage-lesson-road-tip');
  if(!ready)timer=setInterval(()=>{if(time()>=task.readyAt&&!viewBusy())render();else tick();},200);
 }
 function trainingDrawer(replay){
  const shelf=make('div','garage-lesson-drawer');
  for(const m of catalog?.modes||[]){
   const basic=m.id==='basic',tile=make('div','garage-lesson-mode'+(basic?'':' garage-lesson-lock'));
   if(!basic){
    tile.append(make('b','',state.level<m.garageLevel?'需要车库':m.name),make('span','',state.level<m.garageLevel?'LV '+m.garageLevel:'教学外可选'));
   }else{
    tile.append(make('b','',m.durationMs/60000+' 分钟'),make('span','','经验 +'+m.xp),make('span','',replay?'回顾不扣费':'首次教学免费'),button('garage-lesson-purple',replay?'完成回顾':'训练',replay?()=>nextLesson('recap'):beginTrain));
   }
   shelf.append(tile);
  }
  panel.append(shelf);blueHint('选择训练模式','garage-lesson-select');
 }
 function lessonView(){
  if(!lesson)return;
  const session=lesson,phase=session.phase;
  panel.dataset.phase=phase;
  const track=['driving','quick','finished'].includes(phase);
  if(!track)yardBackdrop();
  if(!state){panel.append(status(),button('garage-growth-close','关闭',close));return;}
  switch(phase){
   case 'welcome':
    coach('Hi，我是导航员跑跑，\n想成为赛车手么？\n跟我来吧！','下一步',async()=>{
     const result=await action({action:'tutorialNext',index:0});
     if(result&&currentLesson(session))nextLesson('equipment');
    });break;
   case 'equipment':
    coach('要想成为赛车手，合适的装备\n很重要，我为你准备了一些。','领取装备',async()=>{
     const result=await action({action:'claimStarter'});
     if(!result||!currentLesson(session))return;
     selected=result.garage.selectedCarId;nextLesson('equipped');
    },{extra:starterItems()});break;
   case 'equipped':
    coach('有了装备，怎么才能玩转它呢？\n让我告诉你吧！','下一步',async()=>{
     if(state.tutorial.dialogueIndex===2){
      const result=await action({action:'tutorialNext',index:2});
      if(!result||!currentLesson(session))return;
     }
     nextLesson(session.direct?'trainWelcome':'topic0');
    });break;
   case 'topic0':case 'topic1':case 'topic2':case 'topic3':lessonTopic(Number(phase.at(-1)));break;
   case 'letsTrain':
    coach('不错吧！接下来让\n我们训练下小车！','打开小车攻略',async()=>{
     if(state.tutorial.dialogueIndex===3){
      const result=await action({action:'tutorialNext',index:3});
      if(!result||!currentLesson(session))return;
     }
     mount('guide','小车攻略');
    });break;
   case 'trainWelcome':
    coach('每个赛车手\n都梦想在赛车场上\n取得胜利，\n而适当的训练\n是必不可少的。','点击小车，开始训练',()=>nextLesson('car'),{compact:true});break;
   case 'car':{
    panel.append(make('div','garage-lesson-dim'));
    const pick=button('garage-lesson-pick','',()=>nextLesson('sheet'));pick.setAttribute('aria-label',car()?.name||'苹果车');
    pick.append(carImage(car(),'garage-lesson-car'),prop('arrow','garage-lesson-pointer'));
    panel.append(pick);blueHint('点小车训练');break;
   }
   case 'sheet':{
    const row=car(),sheet=make('div','garage-lesson-sheet');
    sheet.append(make('b','garage-lesson-name',row?.name||'苹果车'),carImage(row,'garage-lesson-car'),make('p','garage-lesson-stats','LV '+actual(row?.level)+'　经验 '+actual(row?.xp)+'　能量 '+actual(state.energy)));
    const picks=make('div','garage-lesson-buttons');
    picks.append(button('garage-lesson-purple','训练',()=>nextLesson('drawer')),button('','挑战赛',()=>{},true),button('','拉力赛',()=>{},true));
    sheet.append(picks,prop('arrow','garage-lesson-pointer'));panel.append(make('div','garage-lesson-dim'),sheet);blueHint('点击“训练”进入训练场','garage-lesson-sheet-tip');break;
   }
   case 'drawer':panel.append(make('div','garage-lesson-dim'));trainingDrawer(state.lessons?.training);break;
   case 'driving':case 'quick':driveLesson(phase);break;
   case 'finished':
    coach('恭喜！训练完成，你的车\n已经回到了车库，\n让我们回去看看吧！','返回车库',()=>nextLesson('reward'),{compact:true});break;
   case 'reward':
    panel.append(make('strong','garage-lesson-xp',session.xp?'经验 +'+session.xp:'训练已完成'),button('garage-lesson-take','领取训练奖励',claimTraining));
    blueHint(session.diamonds?'友谊之钻 +'+session.diamonds+'，再领取训练奖励吧！':'小车已回到车库，领取训练奖励吧！');break;
   case 'won':case 'recap':{
    const recap=phase==='recap';
    panel.append(make('div','garage-lesson-dim'),make('strong','garage-lesson-win',recap?'恭喜完成训练教程':session.message),button('garage-lesson-take','返回攻略',recap?()=>mount('guide','小车攻略'):showGuideAward));
    if(!recap)timer=setInterval(()=>{if(currentLesson(session)&&Date.now()>=session.winUntil)showGuideAward();},100);
    break;
   }
  }
  if(!['won','recap','quick'].includes(phase))panel.append(button('garage-growth-skip garage-lesson-skip','跳过',skipLesson));
  panel.append(status());
 }
 function startLesson(direct=false){
  if(!state||!catalog||readOnly()||viewBusy())return;
  if(state.canClaimStarter)return enterLesson(state.tutorial.dialogueIndex===1?'equipment':'welcome');
  if(state.tutorial.trained&&!state.lessons?.training)return enterLesson('reward',{xp:null});
  if(state.training&&!state.lessons?.training)return enterLesson('driving',{task:state.training});
  if(!car())return;
  selected=state.cars.find(item=>item.id==='appleCar')?.instanceId||state.selectedCarId;
  enterLesson(direct&&state.tutorial.dialogueIndex===2?'equipped':'trainWelcome',{direct});
 }
 function openIntro(){
  syncOwner();if(readOnly()||viewBusy())return false;
  if(state&&layer)return startLesson(true);
  mount('intro','导航员跑跑');const view=revision;
  reload().then(result=>{if(result&&revision===view&&mode==='intro')startLesson(true);});
 }
 async function garageArrival(event){
  close();
  if(event?.detail?.id!=='garage'||!root.BoxScenes)return;
  syncOwner();
  // Load the visitor's floor only for a host confirmed by the social
  // module. A pending room change must never show the starter lesson.
  if(busy||readOnly()&&root.BoxSocial?.owner?.account!==targetOwner())return;
  const view=revision;
  if(!await reload()||revision!==view||layer||root.BoxScenes.current!=='garage'||readOnly())return;
  if(state?.canClaimStarter&&!state.tutorial.skipped&&!$('.swal-overlay--show-modal')&&!root.BoxCompanions?.visible)startLesson();
 }
 function intro(){panel.append(button('garage-growth-close','关闭',close),status());}
 // A second driver needs an active own-garage room. The portable book
 // can return to that room before showing the modes.
 function parallelRoom(){return atOwnGarage()&&profile.scene==='garage'&&profile.visitOwner===profile.account;}
 function trainings(){
  return state?.trainingList?.length?state.trainingList:state?.training?[state.training]:[];
 }
 function taskFor(id){return trainings().find(t=>t.instanceId===id);}
 function focusedTask(){return taskFor(selected)||state?.training;}
 function inspectTraining(task){
  selected=task.instanceId;mount('training','小车训练');
 }
 function trainingQueue(current){
  const tasks=trainings(),spare=parallelRoom()&&ownedCars().some(c=>!taskFor(c.instanceId));
  if(!spare&&tasks.length<2)return;
  const board=make('section','garage-training-team'),rows=make('div','garage-training-list');
  board.append(make('h3','','训练场 · '+tasks.length+' 辆'));
  for(const task of tasks){
   const car=ownedCars().find(c=>c.instanceId===task.instanceId);
   if(!car)continue;
   const tile=button('garage-training-row','',()=>inspectTraining(task));
   tile.setAttribute('aria-pressed',String(task.trainingId===current.trainingId));
   tile.setAttribute('aria-label',ownedCars().indexOf(car)+1+' 号 '+car.name+'，查看训练');
   tile.dataset.readyAt=String(task.readyAt);
   tile.append(carImage(car,'garage-training-thumb',car.name),
    make('span','',(ownedCars().indexOf(car)+1)+' 号 '+car.name),make('b','garage-training-time',''));
   rows.append(tile);
  }
  board.append(rows);
  if(spare)board.append(button('garage-training-more','再训一辆',()=>{
   const next=ownedCars().find(c=>!taskFor(c.instanceId));
   if(!next)return;
   selected=next.instanceId;openModes();
  }));
  panel.append(board);
 }
 function trainingTime(){
  panel.querySelectorAll('.garage-training-row').forEach(tile=>{
   const left=remaining({readyAt:Number(tile.dataset.readyAt)}),clock=tile.querySelector('.garage-training-time');
   const label=left?Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'可领取';
   if(clock&&clock.textContent!==label){clock.textContent=label;tile.dataset.ready=String(left===0);}
  });
 }
 function candidateControls(){
  const available=ownedCars().filter(c=>!taskFor(c.instanceId)),row=car();
  if(!row||ownedCars().length<2)return;
  const current=available.indexOf(row);
  const bar=make('div','garage-training-candidates');
  function step(delta){
   const next=available[(current+delta+available.length)%available.length];
   if(next){selected=next.instanceId;render();}
  }
  bar.append(button('garage-training-prev','上一辆',()=>step(-1),available.length<2),
   make('b','',(ownedCars().indexOf(row)+1)+' 号 '+row.name+' · '+row.level+' 级'),
   button('garage-training-next','下一辆',()=>step(1),available.length<2));
  if(state?.training)panel.append(button('garage-training-review','查看训练场',()=>inspectTraining(state.training)));
  panel.append(bar);
 }
 async function collectTraining(task,quick=false){
  const view=revision,result=await action({action:quick?'quickFinish':'finishTraining',trainingId:task.trainingId});
  if(!result||!layer||revision!==view)return;
  selected=task.instanceId;
  if(result.training.incident&&state.lastIncident?.trainingId===task.trainingId)return mount('incidentResult','训练结果');
  mount('garage','我的赛车车库');
  if(!result.replayed)panel.append(make('div','garage-growth-xp-float','经验+'+result.training.xp));
 }
 function floorTraining(task,car,pin){
  if(task.instanceId!==car?.instanceId)return;
  const ready=remaining(task)===0,label=ready?'训练完成':'训练中';
  const entry=pin('garage-floor-training',car.name+' · '+label+(ready?'，领取经验':'，查看进度'),()=>{
   inspectTraining(task);
   if(ready)collectTraining(task);
  });
  entry.dataset.ready=String(ready);
  entry.append(make('b','',label),make('span','',(ownedCars().indexOf(car)+1)+' 号 '+car.name));
 }
 let incidentChoice='';
 const incidentRate=event=>event.tenths<10?event.tenths*10+'%':event.tenths/10+' 倍';
 function incidentModes(){
  header('训练场 · 突发事件');hud();
  const row=car(),options=catalog?.modes||[],choice=options.find(m=>m.id===incidentChoice)||options[0];
  panel.append(button('garage-growth-back','返回训练场',()=>mount('modes','选择训练模式')),status());
  if(!row||!choice||!parallelRoom())return;
  const board=make('section','garage-incident-board'),list=make('div','garage-incident-modes');
  list.append(make('h3','','选择训练项目'));
  for(const m of options){
   const locked=state.level<m.garageLevel;
   const pick=button('garage-incident-mode','',()=>{incidentChoice=m.id;render();panel.querySelector('[aria-pressed="true"]')?.focus();},locked);
   pick.append(make('span','',m.name),make('b','',locked?'车库 '+m.garageLevel+' 级':m.xp+' 经验'));
   pick.setAttribute('aria-pressed',String(choice===m));list.append(pick);
  }
  const preview=make('div','garage-incident-chart');
  preview.append(make('h3','',row.name+' · '+choice.name+' · '+Math.ceil(choice.durationMs/60000)+' 分钟'));
  const table=make('ul','garage-incident-options');
  for(const event of catalog.incidents){
   const line=make('li',event.tenths<10?'loss':'gain');
   line.append(make('span','',event.name),make('b','',incidentRate(event)),
    make('strong','','经验 +'+Math.floor(choice.xp*event.tenths/10)));table.append(line);
  }
  preview.append(table,make('p','','本地规则 · 五种事件机会相同，经验向下取整。'));
  const locked=!!taskFor(row.instanceId)||state.race?.status==='active'||state.level<choice.garageLevel;
  const low=state.wrenches<choice.wrenches||state.energy<choice.energy;
  const confirm=button('garage-incident-go',low?'补给不足':'确认随机训练',async()=>{
   const view=revision;
   const result=await action({action:'train',instanceId:row.instanceId,mode:choice.id,incident:true});
   if(result&&layer&&view===revision)inspectTraining(result.training);
  },locked||low);
  const fees=make('div','garage-incident-fees');
  fees.append(make('b','','消耗 '+choice.wrenches+' 扳手'+(choice.energy?' · '+choice.energy+' 能量':'')),confirm);
  preview.append(fees);board.append(list,preview);panel.append(board);
 }
 function incidentResult(){
  header('训练场 · 突发事件');hud();
  const receipt=state?.lastIncident;
  panel.append(button('garage-growth-back','返回车库',()=>mount('garage','我的赛车车库')),status());
  if(!receipt)return;
  const row=state.cars.find(c=>c.instanceId===receipt.instanceId),event=receipt.incident;
  const card=make('section','garage-incident-result');
  card.setAttribute('role','status');
  card.append(make('h3',event.tenths<10?'loss':'gain',event.name+' · '+incidentRate(event)));
  if(row)card.append(carImage(row,'garage-incident-car',row.name));
  card.append(make('strong','',(row?.name||'小车')+'经验 +'+receipt.xp),
   make('p','','基础经验 '+event.baseXp+' × '+event.tenths/10+' → '+receipt.xp+' · 车库经验 +'+receipt.garageXp));
  if(receipt.sports)card.append(make('b','','本次获得友谊之钻 +'+receipt.sports.amount));
  panel.append(card);
 }
 function modes(){
  header('选择训练模式');hud();panel.append(selectedCar('garage-growth-mode-car'));
  candidateControls();
  if(catalog?.incidents?.length&&car()&&parallelRoom()){
   const box=make('aside','garage-incident-links');
   box.append(button('garage-incident-enter','突发事件',()=>{incidentChoice='';mount('incidents','训练场突发事件');},!!taskFor(car().instanceId)||state.race?.status==='active'));
   if(state.lastPaidTraining)box.append(button('garage-incident-history garage-training-history','上次加速',()=>mount('trainingBill','盒晶加速收据')));
   if(state.lastIncident)box.append(button('garage-incident-history','上次事件',()=>mount('incidentResult','上次训练事件')));
   panel.append(box);
  }
  const drawer=make('div','garage-growth-training-drawer');drawer.append(make('h3','','选择训练模式'));
  for(const m of catalog?.modes||[]){const locked=!state||state.level<m.garageLevel,card=make('div','garage-growth-mode-card'+(locked?' locked':''));card.append(make('strong','',m.name),make('span','',locked?'需要车库 '+m.garageLevel+' 级':Math.ceil(m.durationMs/60000)+'分钟 · 经验+'+m.xp),make('small',locked?'garage-growth-mode-lock':'',locked?'锁定':'扳手 '+m.wrenches+(m.energy?' · 能量 '+m.energy:'')));
   card.append(button('garage-growth-train','训练',async()=>{const view=revision,row=car();if(!row)return;const result=await action({action:'train',instanceId:row.instanceId,mode:m.id});if(result&&layer&&view===revision)inspectTraining(result.training);},locked||!car()||!!taskFor(car()?.instanceId)||!!state?.training&&!parallelRoom()||state?.race?.status==='active'));drawer.append(card);
  }panel.append(drawer,button('garage-growth-back','返回车库',()=>mount('garage','我的赛车车库')),status());
 }
 function remaining(task){return Math.max(0,Math.ceil((task.readyAt-time())/1000));}
 let trainingQuote=null;
 const trainingFee=task=>Math.ceil(remaining(task)/60);
 function trainingPayment(task){
  const wallet=state.trainingWallet;
  if(!task.crystalSpeed||!parallelRoom()||!wallet||!remaining(task))return;
  const offer=make('div','garage-training-bill');
  offer.append(make('b','','盒晶余额 '+wallet.balance),button('garage-training-check','',()=>{
   if(!parallelRoom()||!remaining(task))return render();
   trainingQuote={balance:wallet.balance,order:{action:'crystalFinish',trainingId:task.trainingId,
    currency:'crystals',price:trainingFee(task),walletRevision:wallet.revision,
    requestId:root.crypto?.randomUUID?.()||task.trainingId,confirmed:true}};
   mount('trainingConfirm','核对训练费用');
  }));
  panel.append(offer);
 }
 function billClock(task){
  if(!task)return;
  const price=trainingFee(task),entry=panel.querySelector('.garage-training-check');
  if(entry){
   entry.disabled=!price||viewBusy();
   const label=price?'盒晶加速 · '+price+' 盒晶':'已到时，可免费领取';
   if(entry.textContent!==label)entry.textContent=label;
  }
  const go=panel.querySelector('.garage-training-pay');
  if(!go||!trainingQuote)return;
  const {order,balance}=trainingQuote,expired=order.price!==price;
  go.disabled=viewBusy()||!parallelRoom()||expired||balance<price;
  const label=!price?'现在可免费领取':expired?'费用已变，请重读':balance<price?'盒晶不足':'确认使用 '+price+' 盒晶';
  if(go.textContent!==label)go.textContent=label;
 }
 function trainingConfirm(){
  header('快速完成 · 盒晶');hud();
  const offer=trainingQuote,task=focusedTask(),row=car();
  panel.append(button('garage-growth-back','返回训练',()=>task?inspectTraining(task):mount('garage','我的赛车车库')),status());
  if(!task||offer?.order.trainingId!==task.trainingId||!row)return;
  const {balance,order}=offer,card=make('section','garage-incident-result garage-training-confirm');
  const name=catalog.modes.find(m=>m.id===task.mode)?.name;
  const amount=balance>=order.price?'余额 '+balance+' → '+(balance-order.price)+' 盒晶':'余额 '+balance+' 盒晶';
  card.append(make('h3','',row.name+' · '+name),
   make('p','','每分钟 1 盒晶，不足一分钟按一分钟计。'),
   make('strong','','本次 '+order.price+' 盒晶'),make('b','',amount),
   make('p','',task.incident?'加速后揭晓事件，经验以结果为准。':'完成后小车经验 +'+task.xp),
   make('p','','也可返回训练，等计时结束免费领取。'));
  const actions=make('div','garage-training-bill-actions');
  actions.append(button('garage-training-refresh','重读进度',async()=>{
   const token=revision;
   if(await reload()&&layer&&token===revision&&mode==='trainingConfirm'){
    const current=trainings().find(t=>t.trainingId===task.trainingId);
    if(current)inspectTraining(current);else mount('garage','我的赛车车库');
   }
  }),button('garage-training-pay','',async()=>{
   const token=revision;
   if(!parallelRoom()||offer!==trainingQuote||trainingFee(task)!==order.price||balance<order.price)return render();
   const result=await action(order);
   if(!result||!layer||token!==revision)return;
   if(state.lastPaidTraining?.payment?.requestId===order.requestId)mount('trainingBill','盒晶加速收据');
   else mount('garage','我的赛车车库');
  }));
  card.append(actions);panel.append(card);startClock();
 }
 function trainingBill(){
  header('快速完成 · 训练收据');hud();
  panel.append(button('garage-growth-back','返回车库',()=>mount('garage','我的赛车车库')),status());
  const receipt=state?.lastPaidTraining;
  if(!receipt)return;
  const row=state.cars.find(c=>c.instanceId===receipt.instanceId),bill=receipt.payment;
  const card=make('section','garage-incident-result garage-training-bill-receipt');
  card.setAttribute('role','status');
  card.append(make('h3','',(row?.name||'小车')+' · '+catalog.modes.find(m=>m.id===bill.mode).name),
   make('strong','','使用 '+bill.price+' 盒晶'),make('b','','结算时余额 '+bill.balanceBefore+' → '+bill.balanceAfter+' 盒晶'));
  if(receipt.incident)card.append(make('b','',receipt.incident.name+' · '+incidentRate(receipt.incident)));
  card.append(make('p','','小车经验 +'+receipt.xp+' · 车库经验 +'+receipt.garageXp));
  if(receipt.sports)card.append(make('b','','本次获得友谊之钻 +'+receipt.sports.amount));
  panel.append(card);
 }
 function training(){
  header('小车训练');hud();const task=focusedTask();
  if(!task){panel.append(make('div','garage-growth-complete','训练已经完成'),button('garage-growth-back','返回车库',()=>mount('garage','我的赛车车库')),status());return;}
  const row=state.cars.find(c=>c.instanceId===task.instanceId)||car();panel.append(carImage(row,'garage-growth-training-car',row?.name||''));
  const box=make('div','garage-growth-timerbox');box.append(make('strong','',row?.name||'小车'),make('p','garage-growth-countdown','训练时间 '+remaining(task)+'秒'));
  if(task.incident)box.append(make('div','garage-incident-pending','突发事件 · 完成时揭晓'));
  const finish=button('garage-growth-finish','训练完成，返回车库',()=>collectTraining(task),time()<task.readyAt);
  finish.dataset.unlockAt=String(task.readyAt);
  const quick=button('garage-growth-quick','快速完成 · '+actual(catalog?.rules?.quickCrystals)+'蛋晶',()=>{
   if(time()>=task.readyAt){finish.click();return;}
   if(state.eggCrystals<catalog.rules.quickCrystals){errorText='蛋晶不足，可以在补给处兑换';render();return;}
   quickPrompt=true;render();
  },!catalog);
  if(quickPrompt){
   quickQuestion(task,()=>collectTraining(task,true),()=>{quickPrompt=false;render();},()=>mount('supply','车库补给'));panel.append(status());return;
  }
  trainingQueue(task);trainingPayment(task);
  box.append(quick,finish);panel.append(box,button('garage-growth-back','返回车库',()=>mount('garage','我的赛车车库')),button('garage-growth-training-supply','补给蛋晶',()=>mount('supply','车库补给')),status());startClock();
 }
 function supply(){
  header('车库补给');hud();const list=make('div','garage-growth-supply-list'),rules=catalog?.rules;
  for(const [kind,label,quantity,cost] of [['wrenches','扳手 ×15',15,rules?rules.wrenchPrice*15:null],['energy','能量 ×1000',1,rules?.energyPrice],['eggCrystals','蛋晶 ×1',1,rules?.crystalPrice]]){const row=make('div','garage-growth-supply-row');row.append(make('strong','',label),make('span','',actual(cost)+' 盒币'),button('garage-growth-buy','兑换',()=>action({action:'buySupply',kind,quantity}),!rules));list.append(row);}
  panel.append(list,button('garage-growth-back','返回车库',()=>mount('garage','我的赛车车库')),status());
 }
 function equipment(){
  header('车库设备');hud();
  const rack=make('div','garage-machine-list');
  for(const wheel of [false,true]){
   const row=wheel?state?.tire:state?.equipment,info=wheel?catalog?.tire:catalog?.rules;
   const upgraded=row&&row.id!==(wheel?catalog?.tire?.id:'simpleToolbox')&&state.machines?.[wheel?'tire':'repair'];
   const tile=make('section','garage-machine');
   tile.append(make('h3','',row?.name||(wheel?'普通轮胎':'简易工具箱')),prop(wheel?'tire':'toolbox','garage-machine-art'));
   if(upgraded){
    tile.append(make('p','garage-machine-copy','每 '+upgraded.intervalMs/60000+' 分钟 · 能量 +'+upgraded.energy+' · 车库经验 +'+upgraded.garageXp));
   }else if(info){
    const minutes=(wheel?info.intervalMs:info.equipmentMs)/60000;
    tile.append(make('p','garage-machine-copy','每 '+minutes+' 分钟 · 能量 +'+(wheel?info.energy:info.equipmentEnergy)+' · 车库经验 +'+(wheel?info.garageXp:info.equipmentGarageXp)));
   }
   if(row){
    const clock=make('b','garage-machine-clock');clock.dataset.readyAt=String(row.readyAt);tile.append(clock,deviceAction(row,wheel));
   }else if(wheel){
    tile.append(make('b','garage-machine-clock',info&&state?.level>=info.level?'解锁价格：'+info.price+' 能量':'完成初来乍到，车库升到 2 级'),button('garage-growth-equipment-action','解锁普通轮胎',()=>mount('tire','解锁普通轮胎'),!state||!info||state.level<info.level));
   }else{
    tile.append(make('b','garage-machine-clock','我的工具箱 ×'+actual(state?.toolboxes)),button('garage-growth-equipment-action','安装工具箱',()=>action({action:'installToolbox'}),!state||state.toolboxes<1));
   }
   rack.append(tile);
  }
  if(root.BoxGarageWorkshop?.openMachines&&!readOnly())panel.append(button('garage-machine-tasks garage-machine-catalog','十类设备',()=>root.BoxGarageWorkshop.openMachines()));
  panel.append(rack,button('garage-growth-back','返回车库',()=>mount('garage','我的赛车车库')),button('garage-machine-tasks','小车任务',openTasks),status());
  productionReceipt();
  if(state?.equipment||state?.tire)startClock();
 }
 function tire(){
  const item=catalog?.tire;
  if(!item||!state){panel.append(status(),button('garage-growth-close','关闭',close));return;}
  const card=make('section','garage-unlock');
  const price=make('div','garage-tire-price');
  price.append(make('strong','','»»»'),make('b','','解锁价格'),prop('energy','garage-tire-price-icon'),make('span','',item.price+' 能量'));
  card.append(make('h2','','解锁'),prop('flags','garage-tire-flag'),price);
  for(const owned of [false,true]){
   const side=make('div','garage-tire-column'+(owned?' garage-tire-after':' garage-tire-before'));
   side.append(make('h3','',item.name),prop('tire','garage-tire-art'));
   for(const [label,value] of [['产出时间',item.intervalMs/60000+' 分钟'],['产出能量',item.energy],['车库经验',item.garageXp]])side.append(make('p','',label+'：'+(owned?value:'--')));
   card.append(side);
  }
  const locked=state.level<item.level,lacking=state.energy<item.price;
  const note=state.tire?'已解锁':locked?'需要车库 LV'+item.level:lacking?'能量不足，可到车库市场补给':'解锁后可立即收取第一份产出';
  const yes=button('garage-tire-buy','解锁',async()=>{
   const view=revision,result=await action({action:'unlockTire'});
   if(result?.unlock&&mode==='tire'&&revision===view)mount('garage','我的赛车车库');
  },!!state.tire||locked||lacking);
  card.append(make('p','garage-tire-note','现有 '+state.energy+' 能量 · '+note),yes,button('garage-tire-no','取消',()=>mount('garage','我的赛车车库')));
  panel.append(card,button('garage-growth-close','关闭',close),status());
 }
 function openEquipment(){
  syncOwner();if(readOnly()||viewBusy())return false;
  mount('equipment','车库设备');reload();return true;
 }
 function taskRewards(reward,stars=false){
  const list=make('div','garage-growth-task-rewards');
  const energy=['energy','能量','energy'],xp=['garageXp','车库经验','xp'],wrench=['wrenches','扳手','wrench'];
  const order=stars?[energy,wrench,xp]:[energy,xp,wrench];
  for(const [key,label,id] of order){
   const item=make('div','garage-growth-task-reward');
   item.append(prop(id,'garage-growth-reward-icon garage-growth-reward-'+key),make('span','',label+' ×'+actual(reward?.[key])));list.append(item);
  }
  return list;
 }
 let taskPage=null,starConfirm=false,checkingTasks=null;
 async function refreshTasks(){
  if(checkingTasks===revision||viewBusy())return;
  const view=revision;
  taskReceipt=null;starConfirm=false;errorText='';checkingTasks=view;render();
  try{await reload();}
  finally{if(checkingTasks===view){checkingTasks=null;if(revision===view)render();}}
 }
 function turnTask(page){
  if(viewBusy()||readOnly()||errorText)return;
  taskPage=page;taskReceipt=null;starConfirm=false;render();
 }
 function taskTabs(log,page){
  const tabs=make('nav','garage-task-tabs');
  tabs.setAttribute('aria-label','选择小车任务');
  const tags=['入门任务','1星','2星'];
  tags.forEach((name,i)=>{
   const b=button('garage-task-tab',name,()=>turnTask(i),!!errorText);
   const s=i?log.stars[i-1].status:log.active?.source?(log.active.ready?'ready':'active'):'claimed';
   b.dataset.status=s;b.setAttribute('aria-label',name);b.setAttribute('aria-pressed',String(i===page));
   b.title=['入门任务','一星任务','二星任务'][i]+' · '+({locked:'未开启',active:'进行中',ready:'可领奖',claimed:'已完成'})[s];
   tabs.append(b);
  });
  panel.append(tabs);
 }
 function starControls(sheet,log,step){
  const second=step.star===2,label=second?'二星':'一星';
  if(step.status==='locked'){
   const prior=log.stars[0].status==='locked'?0:1;
   sheet.append(button('garage-growth-task-claim',prior?'先完成一星':'先完成入门任务',()=>turnTask(prior),!!errorText));
   return;
  }
  if(step.status==='claimed'){
   const line=make('p','garage-task-paid',label+'奖励已到账');
   line.setAttribute('role','status');sheet.append(line);
   if(!second)sheet.append(button('garage-task-next','查看二星',()=>turnTask(2),!!errorText));
   return;
  }
  if(!atOwnGarage()){
   sheet.append(make('p','garage-task-paid','回到自己的车库再领奖。'));return;
  }
  if(!second){
   sheet.append(button('garage-growth-task-claim','完成任务',()=>action({action:'claimTask',taskId:step.id}),
    step.status!=='ready'||!!errorText));
  }else if(!starConfirm){
   sheet.append(button('garage-growth-task-claim','领取二星奖励',()=>{starConfirm=true;render();},
    step.status!=='ready'||!!errorText));
  }else{
   const firstReceipt=taskPaid(log,log.stars[0]).receiptId,server=profile.server;
   sheet.append(button('garage-task-next','再想想',()=>turnTask(2),!!errorText),
    button('garage-growth-task-claim','确认领取',()=>{
     if(server!==root.BoxAPI.getProfile().server||!atOwnGarage()||step!==state?.tasks?.stars[1])return;
     starConfirm=false;
     action({action:'claimStarTask',taskId:step.id,server,firstReceipt,confirmed:true});
    },step.status!=='ready'||!!errorText));
  }
 }
 function tasks(){
  header('小车任务');hud();panel.querySelector('.garage-growth-close').setAttribute('aria-label','关闭');
  const sheet=make('div','garage-growth-task-sheet'),log=state?.tasks;
  if(!log||checkingTasks===revision){
   const loading=make('p','garage-task-read','正在读取小车任务……');
   loading.setAttribute('role','status');sheet.append(loading);
  }
  else{
   const basic=log.active?.source&&log.active;
   const page=taskPage===0||taskPage===null&&basic?0:
    taskPage===1||taskPage===2?taskPage:log.stars[0].status==='claimed'?2:1;
   const current=page?log.stars[page-1]:basic;
   taskTabs(log,page);
   if(!current){
    sheet.append(make('h3','garage-growth-task-name','入门任务已完成'));
    for(const t of catalog.tasks.slice(0,2)){
     const slip=make('div','garage-task-slip');
     slip.append(make('strong','',t.name+' · 已领取'),taskRewards(t.reward));sheet.append(slip);
    }
    sheet.append(button('garage-growth-task-claim','查看星级任务',()=>turnTask(log.stars[0].status==='claimed'?2:1),!!errorText));
   }else{
    sheet.append(make('h3','garage-growth-task-name',current.name),make('p','garage-growth-task-description',current.description));
    if(page===2)sheet.append(make('span','garage-task-local','二星目标和奖励为本机设定'));
    const card=make('div','garage-growth-task-objective');
    const key=current.source==='ordinaryTire'?'tire':current.source==='simpleToolbox'?'toolbox':'energy';
    const progress=current.status==='locked'?'未开启':current.ready?'已完成':current.progress+'/'+current.target;
    card.append(prop(key,'garage-growth-task-symbol'),make('strong','',current.objective),make('p','garage-growth-task-progress',progress));
    sheet.append(card,make('h4','garage-growth-task-reward-title',starConfirm?'确认领取以下奖励？':'任务奖励'),taskRewards(current.reward,!!page));
    if(page)starControls(sheet,log,current);
    else sheet.append(button('garage-growth-task-claim','完成任务',()=>action({action:'claimTask',taskId:current.id}),!current.ready));
   }
  }
  if(taskReceipt&&!errorText&&!viewBusy()){
   const r=taskReceipt.reward;
   const notice=make('p','garage-growth-task-receipt',taskReceipt.name+'奖励已到账：能量+'+r.energy+'，车库经验+'+r.garageXp+'，扳手+'+r.wrenches);
   notice.setAttribute('role','status');panel.append(notice);
  }
  panel.append(sheet,button('garage-growth-back','返回车库',()=>mount('garage','我的赛车车库')),
   button('garage-growth-task-equipment','前往设备',()=>mount('equipment','车库设备')),
   button('garage-task-refresh','刷新进度',refreshTasks,checkingTasks===revision),status());
 }
 function showLevelUp(){
  if(!levelUp||!panel)return;for(const child of panel.children)child.inert=true;
  const dialog=make('section','garage-growth-level-up');dialog.setAttribute('role','alertdialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','车库升级');
  dialog.append(make('h3','','恭喜！车库升级到 '+levelUp.to+' 级'));
  const modes=levelUp.unlockedModes||[],item=catalog?.tire;
  if(item&&levelUp.from<item.level&&levelUp.to>=item.level){
   const slots=make('div','garage-growth-unlock-grid'),unlocked=button('garage-growth-unlock-card garage-unlocked-tire',item.name,()=>{levelUp=null;mount('tire','解锁普通轮胎');});
   unlocked.append(prop('tire','garage-new-tire'));
   slots.append(unlocked,make('div','garage-growth-unlock-card','无'),make('div','garage-growth-unlock-card','无'));
   dialog.append(make('p','garage-growth-unlock-title','新物品解锁'),slots);
  }else if(!modes.length)dialog.append(make('p','garage-growth-level-message',levelUp.to===catalog?.rules?.maxLevel?'车库达到 '+levelUp.to+' 级，已满级！':
   catalog?.modes?.some(item=>item.garageLevel>levelUp.to)?'车库等级已提升，继续积累经验可开放更多训练。':'车库升级成功，所有训练模式都已解锁。'));
  if(modes.length){dialog.append(make('p','garage-growth-unlock-title','新训练解锁'));const grid=make('div','garage-growth-unlock-grid');for(const unlocked of modes)grid.append(make('div','garage-growth-unlock-card',unlocked.name+'\nLV'+unlocked.garageLevel));dialog.append(grid);}
  const done=button('garage-growth-level-close','知道了',()=>{levelUp=null;render();});dialog.append(done);panel.append(dialog);done.focus();
 }
 function raceGuide(){
  header('小车比赛');hud();panel.append(image('UI/garage/growth/robot-guide-v1.png','garage-growth-robot','导游跑跑'),make('div','garage-growth-dialogue','小车只有在赛场上比赛，才能体现出它的价值。\n选择你的赛车，参加比赛吧！'),selectedCar('garage-growth-race-guide-car',()=>panel.querySelector('.garage-growth-race-start')?.focus()));
  if(state?.course&&catalog?.course)panel.append(button('garage-course-direct','七组赛程',()=>openChallenge(car()?.instanceId,0),!car()||!!state.training));
  const controls=make('div','garage-growth-race-guide-controls');controls.append(button('garage-growth-race-start garage-challenge-link','挑战对手',()=>openChallenge(car()?.instanceId),!car()||!!state?.training),button('garage-growth-race-start','教学比赛',openRaceTutorial));controls.append(button('garage-growth-race-start','单人比赛',async()=>{const row=car(),view=revision;if(!row)return;const result=await action({action:'startRace',instanceId:row.instanceId,mode:'solo'});if(result&&layer&&view===revision)mount('race','小车比赛');},!car()||!!state?.training||state?.race?.status==='active'));controls.append(button('garage-growth-race-start','拉力赛',()=>openRally(car()?.instanceId),!car()||!!state?.training||state?.race?.status==='active'));panel.append(controls,make('p','garage-growth-race-entry','教学免费 · 自由赛耗能量 '+actual(catalog?.rules?.raceEnergy)),button('garage-growth-back','返回攻略',openGuide),status());
 }
 function demoControl(cls,label,next){
  const session=raceDemo,phase=session?.phase;
  return button(cls,label,async()=>{
   const active=()=>raceDemo===session&&mode==='raceDemo'&&raceDemo.phase===phase;
   if(!active())return;
   if(session.rewarded){
    if(phase==='challenge')return setDemoPhase('rivals');
    const service={countdown:'startRaceLesson',finishing:'tapRaceBubble',guide:'claimRaceLesson'}[next];
    if(service){
     const result=await action({action:service,...(session.id?{lessonId:session.id}:{})});
     if(!result||!active())return;
     if(next==='guide')return showAward(result);
     session.id=result.lessonId;
    }
   }
   if(next==='guide')leaveRaceDemo(true);else setDemoPhase(next);
  });
 }
 function demoRivals(){
  const rivals=make('div','garage-lesson-rivals');
  const card=demoControl('garage-lesson-rival','挑战烦不怕','countdown');
  card.append(image('world-atlas/assets/characters/fanbupa-classic.png','garage-lesson-master'),prop('flags','garage-lesson-checker'));
  rivals.append(card);
  for(let i=0;i<6;i++)rivals.append(make('div','garage-lesson-rival-locked','未开启'));
  panel.append(rivals);blueHint('挑战烦不怕','garage-lesson-rival-tip');
 }
 function setDemoPhase(phase){
  if(!raceDemo||mode!=='raceDemo'||raceDemo.account!==profile.account)return;
  raceDemo.phase=phase;raceDemo.startedAt=Date.now();render();
 }
 function leaveRaceDemo(completed=false){
  errorText='';
  if(!raceDemo||mode!=='raceDemo')return;
  if(completed)raceDemoDone=true;raceDemo=null;clearInterval(timer);timer=0;
  mount('guide','小车攻略');
 }
 function openRaceTutorial(rewarded=false){
  syncOwner();if(readOnly())return false;
  if(busy)return false;levelUp=null;taskReceipt=null;
  errorText='';raceDemo={account:profile.account,rewarded:rewarded===true&&!!state?.tutorial?.claimed&&!state?.lessons?.racing,phase:'intro',startedAt:Date.now()};
  mount('raceDemo','小车比赛教学');return true;
 }
 function demoGarageCar(){panel.append(image('UI/garage/native-reference/apple-car-v1.png','garage-demo-garage-car','教学苹果车'));}
 function demoDialogue(text,label,next){
  demoGarageCar();
  coach(text,label,null,{compact:true,advance:demoControl('garage-lesson-next',label,next)});
 }
 function demoCar(){
  const carButton=demoControl('garage-demo-select-car garage-lesson-pick','','challenge');
  carButton.setAttribute('aria-label','点击教学苹果车');
  carButton.append(image(APPLE,'garage-lesson-car','苹果车'),prop('arrow','garage-lesson-pointer'));
  panel.append(make('div','garage-lesson-dim'),carButton);blueHint('点击小车');
 }
 function demoChallenge(){
  const sheet=make('section','garage-lesson-sheet');
  sheet.setAttribute('aria-label','教学苹果车比赛');
  const picks=make('div','garage-lesson-buttons');
  picks.append(button('garage-lesson-purple','训练',()=>{},true),demoControl('garage-demo-challenge-button','挑战赛','countdown'),button('','拉力赛',()=>{},true));
  sheet.append(make('b','garage-lesson-name','苹果车'),image(APPLE,'garage-lesson-car','苹果车'),make('p','garage-lesson-stats','比赛能体现小车的价值。'),picks);
  panel.append(make('div','garage-lesson-dim'),sheet);blueHint('参加一场挑战赛','garage-lesson-sheet-tip');
 }
 function demoRacePosition(phase,elapsed,index){
  // Fixed reference-led lanes and a bounded local timeline, not race physics.
  const fraction=phase==='countdown'?0:phase==='running'?Math.min(1,elapsed/DEMO_TIMING.running)*.38:phase==='bubble'? .38:phase==='finishing'? .38+Math.min(1,elapsed/DEMO_TIMING.finishing)*.62:1;
  const factor=index===2?1:[.91,.94,1,.92,.88][index];return {x:348*fraction*factor,y:180*fraction*factor};
 }
 // The apple sprite faces left; opponents already face the finish stripe.
 function lanePose(p,index){return 'translate('+p.x+'px,'+p.y+'px)'+(index===2?' scaleX(-1)':'');}
 function demoTrack(){
  const stage=make('div','garage-demo-track');stage.setAttribute('aria-label','五车斜赛道教学');stage.setAttribute('data-demo-track','true');
  const elapsed=Math.max(0,Date.now()-raceDemo.startedAt);
  DEMO_LANES.forEach(([x,y],index)=>{const vehicle=image(index===2?'UI/garage/native-reference/apple-car-v1.png':RACE_DEMO_ART+'rival-car-v1.png','garage-demo-racer'+(index===2?' garage-demo-player':''),index===2?'教学苹果车':'教学对手小车');vehicle.style.left=(x-(index===2?70:83))+'px';vehicle.style.top=(y-(index===2?137:148))+'px';vehicle.dataset.demoLane=String(index);const p=demoRacePosition(raceDemo.phase,elapsed,index);vehicle.style.transform=lanePose(p,index);stage.append(vehicle);});
  panel.append(stage);
  const progress=make('div','garage-demo-progress'),marker=make('span','garage-demo-progress-car','小车');progress.setAttribute('aria-label','教学赛道进度');marker.style.transform='translateX('+Math.round(demoRacePosition(raceDemo.phase,elapsed,2).x*1.95)+'px)';progress.append(marker,make('span','garage-demo-progress-end','END'));panel.append(progress);
  if(raceDemo.phase==='countdown'){
   const disc=make('div','garage-demo-countdown');disc.setAttribute('aria-label','比赛倒计时2');disc.append(make('strong','','2'));panel.append(disc,make('p','garage-demo-hint garage-demo-race-hint','比赛开始了'));
  }else if(raceDemo.phase==='running')panel.append(make('p','garage-demo-hint garage-demo-race-hint','比赛开始了'));
  else if(raceDemo.phase==='bubble'){
   const bubble=demoControl('garage-demo-bubble','点击气泡继续教学','finishing');bubble.textContent='';bubble.setAttribute('aria-label','点击闪电气泡继续教学');bubble.title='点击气泡继续教学';bubble.append(image(RACE_DEMO_ART+'lightning-bubble-v1.png','garage-demo-bubble-image','闪电气泡'));panel.append(bubble,make('p','garage-demo-hint garage-demo-race-hint','比赛中会出现气泡'),make('p','garage-demo-bubble-instruction','点击闪电气泡，继续教学'));
  }else if(raceDemo.phase==='finishing')panel.append(make('p','garage-demo-hint garage-demo-race-hint','看看这场示例的比赛结果吧！'));
  else if(raceDemo.phase==='result'){
   const result=make('section','garage-demo-result');result.setAttribute('aria-label','教学示例比赛结果');result.append(make('h3','','比赛结果'),make('strong','garage-demo-rank','第 1 名'),make('p','garage-demo-energy','示例能量　1000'),demoControl('garage-demo-result-ok','知道了','garageReturn'));panel.append(result);
  }
 }
 function tickDemo(){
  if(!panel||!raceDemo||mode!=='raceDemo'||raceDemo.account!==profile.account)return;
  const phase=raceDemo.phase,elapsed=Math.max(0,Date.now()-raceDemo.startedAt);
  const next={countdown:'running',running:'bubble',finishing:'result',garageReturn:'energy'}[phase];
  if(next&&elapsed>=DEMO_TIMING[phase]){setDemoPhase(next);return;}
  panel.querySelectorAll('.garage-demo-racer').forEach(el=>{const index=Number(el.dataset.demoLane);el.style.transform=lanePose(demoRacePosition(phase,elapsed,index),index);});
  const progress=panel.querySelector('.garage-demo-progress-car');if(progress){const p=demoRacePosition(phase,elapsed,2);progress.style.transform='translateX('+Math.round(p.x*1.95)+'px)';}
 }
 function raceDemoView(){
  if(!raceDemo)return;panel.dataset.demoPhase=raceDemo.phase;header('小车比赛教学');
  panel.append(make('span','garage-demo-label','教学示例 · 不消耗能量'),button('garage-growth-skip garage-demo-skip','跳过',()=>leaveRaceDemo(false)));
  switch(raceDemo.phase){
   case'intro':demoDialogue('小车只有在赛场上比赛，才能体现出它的价值。','开始教学','rules');break;
   case'rules':demoDialogue('比赛分为挑战赛和拉力赛两种，小车达到一定等级就能参加比赛了。','继续','car');break;
   case'car':demoCar();break;
   case'challenge':demoChallenge();break;
   case'rivals':demoRivals();break;
   case'countdown':case'running':case'bubble':case'finishing':case'result':demoTrack();break;
   case'garageReturn':demoGarageCar();panel.append(make('div','garage-demo-shade'),image('UI/garage/growth/robot-guide-v1.png','garage-growth-robot','导游跑跑'));break;
   case'energy':demoDialogue('能量是车库发展必不可少的！让我们多参加比赛来赢得能量吧！','继续','ending');break;
   case'ending':demoDialogue('说了这么多，我也要回去充电了，有问题再找我吧。','返回攻略','guide');break;
  }
  if(raceDemo.rewarded)panel.append(status());
  if(Object.hasOwn(DEMO_TIMING,raceDemo.phase)){timer=setInterval(tickDemo,50);tickDemo();}
 }
 // 1011 is the player's own rally, not Paopao's scripted demonstration.
 // Opening the race card never signs up. One explicit click binds the car
 // and the previous race, so a delayed second click can't spend energy.
 let tuneResult='',snowOrder=null;
 function checkSnow(result,body){
  if(body.action!=='researchSnow')return;
  const r=result?.snowReceipt,g=result?.garage;
  const car=g?.cars?.find(c=>c.instanceId===body.instanceId);
  const saved=g?.snowHistory?.find(s=>s.requestId===body.requestId);
  if(!r||!car||!saved||!r.receiptId||r.receiptId!==saved.receiptId||
     !['requestId','server','fromId','toId','instanceId'].every(k=>r[k]===body[k]&&saved[k]===body[k])||
     !Array.isArray(r.parts)||r.parts.length!==5||
     !r.parts.every((id,i)=>id===String(43000051+body.previousTier*5+i)&&id===saved.parts?.[i])||
     !Number.isInteger(car.tuneTier)||car.tuneTier<body.previousTier+1||!result.replayed&&car.id!==body.toId||
     car.id!==catalog.snowSeries[car.tuneTier]?.id||g.cars.some(c=>c.id===body.fromId))
   throw Error('研发结果和车型不符，请重新读取车库。');
 }
 async function confirmSnow(q){
  if(q!==snowOrder||!atOwnGarage()||busy||q.server!==profile.server)return;
  const view=revision;
  const result=await action(q);
  if(view!==revision||!atOwnGarage())return;
  snowOrder=null;
  if(result?.snowReceipt){
   tuneResult=result.message;render();return;
  }
  // If the reply was lost, re-read the car and its receipt. Never resubmit
  // an old confirmation against the new model, even for the same instance.
  await reload();
  if(view===revision&&atOwnGarage()&&state?.snowHistory?.some(r=>r.requestId===q.requestId)){
   errorText='';render();
  }
 }
 function partsTray(plan){
   const tray=make('div','garage-tune-parts');
   for(const [i,part] of plan.parts.entries()){
    const tile=make('div',part.source?'ready':'missing');
    tile.append(prop(['tire','wrench','energy','gears','task'][i],'garage-tune-icon'),
     make('b','',part.name),make('small','',part.source?'✓ '+part.source:'未获得'));
    tray.append(tile);
   }
   return tray;
 }
 function snowBench(row,plan,box,choices){
  const current=winterCar(row),next=catalog.snowSeries[plan.tier+1];
  const saved=state.snowHistory?.find(r=>r.instanceId===row.instanceId&&r.toId===row.id);
  const pending=snowOrder?.instanceId===row.instanceId&&snowOrder?.fromId===row.id&&snowOrder?.toId===next?.id;
  const path=make('div','garage-snow-models');
  box.className+=' garage-snow-box';
  const model=(entry,label)=>{
   const tile=make('span','');
   tile.append(carImage(entry,'garage-snow-model',entry.name),make('b','',entry.name),make('small','',label));
   path.append(tile);
  };
  model(current,plan.current);
  if(next){path.append(make('strong','','→'));model(next,plan.next);}
  box.append(path);
  const locked=!plan.ready||!!state.training||state.race?.status==='active';
  if(next){
   box.append(partsTray(plan));
   if(pending){
    box.append(make('b','garage-snow-warning','用掉这五件材料，'+row.name+'将被替换。'),
     make('p','','原车不再保留。车位、经验和车饰不变。'));
    const q=snowOrder;
    choices.append(button('garage-growth-race-start','再想想',()=>{snowOrder=null;render();}),
     button('garage-growth-race-start','确认换车',()=>confirmSnow(q),locked));
   }else{
    const help=plan.ready?'五件材料已集齐，可研发下一款。':
     '本档好友赛完成 '+plan.finishes+' 场，每场得一件。训练也能拿图纸。';
    box.append(make('p','',help),make('p','',plan.rookie&&!plan.ready?'完成训练和比赛两项新手教学，也能集齐初级材料。':'新车替换旧车，下一档材料要重新收集。'));
   }
  }else box.append(make('b','garage-tune-max','冰雪系列五款赛车全部研发完成！'));
  if(!pending){
   choices.append(button('garage-growth-race-start','返回详情',()=>openCarDetails(row.instanceId,detailReturn)));
   if(next)choices.append(button('garage-growth-race-start','开始研发',()=>{
    if(!atOwnGarage()||busy||detailCar()?.id!==current.id)return;
    snowOrder={action:'researchSnow',server:profile.server,previousTier:plan.tier,instanceId:row.instanceId,
     fromId:current.id,toId:next.id,confirmed:true,requestId:root.crypto?.randomUUID?.()||'snow-'+Date.now()+'-'+Math.random().toString(36).slice(2)};
    render();
   },locked));
  }
  const last=saved&&catalog.snowSeries[plan.tier-1];
  const note=make('strong','garage-tune-note',pending?'本地规则 · 本次不扣能量、盒币或盒晶':
   tuneResult||(last?'上次研发：'+last.name+' → '+row.name+'，消耗五件材料':'本地规则 · 零件只供本车使用，造型为本地补绘'));
  note.setAttribute('role','status');box.append(note);
 }

 function openTune(id){
  if(!atOwnGarage()||viewBusy())return;
  detailCarId=id;tuneResult='';snowOrder=null;
  if(!layer)detailReturn='cars';
  mount('tune',winterCar(detailCar())?'冰雪系列研发':'赛车改装');reload();
 }
 function tune(){
  const title=winterCar(detailCar())?'冰雪系列研发':'赛车改装';
  header(title);yardBackdrop();
  const board=garageBoard(title),box=make('div','garage-tune-box');
  panel.append(make('div','garage-lesson-dim'),board,status());
  const choices=make('div','garage-rally-choices');
  board.append(box,choices);
  const row=detailCar(),plan=state?.tuning?.find(p=>p.instanceId===detailCarId);
  if(!row||!plan){
   box.append(make('p','','正在确认小车与零件…'));
   choices.append(button('garage-growth-race-start','重新读取',reload));return;
  }
  if(winterCar(row))return snowBench(row,plan,box,choices);
  const main=make('div','garage-tune-heading'),desc=make('div','');
  main.append(carImage(row,'garage-tune-car',row.name),desc);
  desc.append(make('b','',row.name+'  ·  '+plan.current+(plan.next?'  →  '+plan.next:'品质')));
  const stats=[['speed','速度'],['acceleration','加速'],['handling','操控']];
  desc.append(make('div','',stats.map(([key,label])=>label+' '+row.stats[key]+(plan.next?' → '+plan.stats[key]:'')).join('　')));
  box.append(main);
  choices.append(button('garage-growth-race-start','返回详情',()=>openCarDetails(row.instanceId,detailReturn)));
  if(plan.next){
   const tray=partsTray(plan);
   const help=plan.rookie&&!plan.ready?'新手训练营：完成训练和比赛两项教学，领完奖励也能集齐。':'确认后装上这五件零件；下一档需要重新收集。';
   box.append(tray,make('p','','本档好友 PK 已完赛 '+plan.finishes+' 场，每场依次得一件。训练完成也能拿图纸。'),make('p','',help));
   const locked=!plan.ready||!!state.training||state.race?.status==='active';
   choices.append(button('garage-growth-race-start','确认改装',async()=>{
    if(!atOwnGarage())return;
    const view=revision;
    const result=await action({action:'tuneCar',instanceId:row.instanceId,previousTier:plan.tier});
    if(view!==revision||!atOwnGarage())return;
    if(result?.tuned?.instanceId===row.instanceId){tuneResult=result.message;render();}
    else reload();
   },locked));
  }else box.append(make('b','garage-tune-max','已集齐四档零件，改装完成！'));
  const note=make('strong','garage-tune-note',tuneResult||'本地规则 · 零件仅限本车使用，改装不扣盒币');
  note.setAttribute('role','status');box.append(note);
 }
 let courseRound=null;
 function courseBoard(board,row,active){
  const book=state.course,rule=catalog.course,{drivers}=catalog.challenge;
  const current=courseRound||book.next||book.best.length,group=Math.floor((current-1)/rule.size);
  const driver=drivers[group],first=group*rule.size+1,required=rule.levels[group];
  board.className+=' garage-course';
  const head=make('header',''),tabs=make('nav','garage-course-cups'),legs=make('div','garage-course-legs');
  head.append(prop('flags','garage-challenge-flag'),make('h3','','七组挑战赛'),make('b','','夺冠 '+book.cleared+' / '+book.best.length),
   button('garage-course-toggle','自由挑战',()=>{courseRound=null;render();}));
  tabs.setAttribute('aria-label','挑战赛组别');
  drivers.forEach((d,i)=>{
   const from=i*rule.size,passed=book.best.slice(from,from+rule.size).filter(n=>n===1).length;
   const slot=button('garage-course-cup','',()=>{
    courseRound=from+Math.min(passed+1,rule.size);render();
   });
   slot.dataset.gate=book.cleared<from||state.level<rule.levels[i]?'locked':passed===rule.size?'gold':'open';
   slot.setAttribute('aria-pressed',String(i===group));slot.setAttribute('aria-label','查看'+d.name+'挑战赛');
   slot.append(image('world-atlas/assets/characters/'+d.portrait,'garage-challenge-avatar'),make('strong','',d.name),
    make('small','',slot.dataset.gate==='locked'?'车库 LV'+rule.levels[i]:passed+' / '+rule.size));
   tabs.append(slot);
  });
  const title=make('div','garage-course-description');
  title.append(make('strong','',driver.name+'挑战赛'),make('span','','车库 LV'+required+' 起 · 每个赛程第一名晋级'));
  for(let i=0;i<rule.size;i++){
   const round=first+i,best=book.best[round-1],locked=round>book.cleared+1||state.level<required;
   const leg=button('garage-course-leg','',()=>{courseRound=round;render();});
   leg.dataset.place=locked?'locked':best===1?'gold':'open';
   leg.setAttribute('aria-label','第 '+(i+1)+' 赛程');leg.setAttribute('aria-pressed',String(round===current));
   leg.append(make('b','','第 '+(i+1)+' 赛程'),make('small','',locked?'未开启':best===1?'已夺冠':best?'最好第 '+best+' 名':'待挑战'));
   legs.append(leg);
  }
  const need=state.wrenches<rule.wrenches,locked=current>book.cleared+1,low=state.level<required;
  const reason=state.training?'请先完成当前训练':!row?'请先选择小车':locked?'上一赛程还没夺冠':
   low?'需要车库 LV'+required+'，当前 LV'+state.level:need?'扳手不足，可在车车商城购买':'';
  const foot=make('footer',''),copy=make('div','');
  if(row)foot.append(carImage(row,'garage-challenge-car',row.name));
  copy.append(make('b','',active?'比赛还在进行，可以继续':reason||row.name+' · 出发用 '+rule.wrenches+' 把扳手，现有 '+state.wrenches+' 把'),
   make('small','',active?'继续原比赛不重复扣费':'冠军能量 +'+rule.energy[0]+' · 与其他单人赛车共用每日奖励次数'));
  const previousRaceId=state.race?.raceId??null;
  const join=button('garage-growth-race-start garage-challenge-join',active?'继续比赛':'参加赛程',async()=>{
   if(!atOwnGarage())return;
   if(active)return mount('race','小车比赛');
   if(reason||!board.isConnected)return;
   const view=revision;
   const result=await action({action:'startCourse',instanceId:row.instanceId,previousRaceId,round:current});
   if(view!==revision||!layer||!atOwnGarage())return;
   if(result?.race?.course?.round===current)mount('race','七组挑战赛');
   else reload();
  },!!reason&&!active);
  if(!active)bindWrenches(copy);
  foot.append(copy,button('garage-growth-race-start','返回',openRaceGuide));
  if(!active&&need&&!locked&&!low&&root.BoxGarageWorkshop?.openMarket)
   foot.append(button('garage-growth-race-start garage-challenge-join','去补给',()=>root.BoxGarageWorkshop.openMarket()));
  else foot.append(join);
  board.append(head,tabs,title,legs,foot);
 }
 function checkCourse(result,body){
  if(body.action!=='startCourse')return;
  const race=result?.race,saved=result?.garage?.race;
  if(!race?.raceId||race.mode!=='challenge'||race.status!=='active'||race.instanceId!==body.instanceId||
     race.course?.round!==body.round||race.course.wrenches!==catalog?.course?.wrenches||
     saved?.raceId!==race.raceId||saved.course?.round!==body.round||saved.instanceId!==body.instanceId||
     result.garage.owner?.account!==profile.account||result.garage.readOnly!==false)
    throw Error('赛程回执不一致，请重新打开车库');
 }
 let rivalChoice='';
 function openChallenge(id,round=null){
  syncOwner();
  return inGarage(()=>{
   if(!atOwnGarage()||viewBusy())return false;
   detailCarId=typeof id==='string'?id:'';
   courseRound=round;rivalChoice='';mount('challenge','小车挑战赛');reload();return true;
  });
 }
 function challenge(){
  header('小车挑战赛');yardBackdrop();
  const board=make('section','garage-challenge-board');
  panel.append(make('div','garage-lesson-dim'),board,status());
  if(state?.canClaimStarter){
   board.append(make('h3','','跑跑为你准备了第一辆赛车！'),make('p','','请在车库领取赛车装备，再点自己的小车 → 挑战赛 → 挑战对手。'),button('garage-growth-race-start','前往车库',open));return;
  }
  if(!catalog?.challenge||!state?.challenge){
   board.append(make('h3','','正在确认挑战对手…'),button('garage-growth-race-start','重新读取',reload));return;
  }
  const {drivers}=catalog.challenge,row=detailCarId?detailCar():car();
  const active=state.race?.status==='active',cost=catalog.rules.raceEnergy;
  if(courseRound!==null&&state.course&&catalog.course)return courseBoard(board,row,active);
  const options=state.challenge.filter(c=>c.unlocked);
  const picked=options.find(c=>c.id===rivalChoice)||options.at(-1);
  const rival=drivers.find(d=>d.id===picked?.id);
  const grid=make('div','garage-challenge-grid');
  const top=make('header','');
  top.append(prop('flags','garage-challenge-flag'),make('h3','','小车挑战赛'),
   make('b','','五车同场，进入前三名就能挑战下一位！'));
  if(state.course&&catalog.course)top.append(button('garage-course-toggle','七组赛程',()=>{courseRound=0;render();}));
  board.append(top,grid);
  for(const [i,driver] of drivers.entries()){
   const seat=state.challenge.find(c=>c.id===driver.id),locked=!seat?.unlocked;
   const card=button(locked?'garage-challenge-card garage-challenge-locked':'garage-challenge-card','',()=>{rivalChoice=driver.id;render();
    panel.querySelector('.garage-challenge-join')?.focus();},locked||active);
   card.setAttribute('aria-label',locked?'第 '+(i+1)+' 位未开启':'选择'+driver.name);
   card.setAttribute('aria-pressed',String(!locked&&picked===seat));
   card.append(make('i','',String(i+1)));
   if(locked)card.append(make('span','garage-challenge-lock'),make('strong','','未开启'));
   else card.append(image('world-atlas/assets/characters/'+driver.portrait,'garage-challenge-avatar'),make('strong','',driver.name),
    make('small','',seat.best?'最好第 '+seat.best+' 名':picked===seat?'已选择':'未挑战'));
   grid.append(card);
  }
  const reason=state.training?'请先完成当前训练':!row?'请先回车库领取或选择赛车':
   state.energy<cost?'能量不足，请先到车库补给':!rival?'请重新读取挑战名单':'';
  const foot=make('footer',''),copy=make('div','');
  if(row)foot.append(carImage(row,'garage-challenge-car',row.name));
  copy.append(make('b','',active?'有一场未结束的比赛':reason||row.name+'  LV'+row.level+' · 消耗 '+cost+' 能量，现有 '+state.energy),
   make('small','',active?'可继续原比赛，不重复扣能量':state.sportsRace?'争霸赛 · 本赛段内完赛得 10 至 26 条活力丝带':'本地赛制 · 途中点击闪电加速 · 15 分钟内查看结果'));
  const previousRaceId=state.race?.raceId??null;
  foot.append(copy,button('garage-growth-race-start','返回',openRaceGuide),
    button('garage-growth-race-start garage-challenge-join',active?'继续比赛':'挑战'+(rival?.name||'对手'),async()=>{
     if(!atOwnGarage())return;
     if(active)return mount('race','小车比赛');
     if(reason||!board.isConnected)return;
     const view=revision;
     const result=await action({action:'startChallenge',instanceId:row.instanceId,previousRaceId,opponent:rival.id});
     if(view!==revision||!layer||!atOwnGarage())return;
     if(result?.race?.mode==='challenge')mount('race','小车挑战赛');
     else reload();
    },!!reason&&!active));
  board.append(foot);
 }
 function openRally(id){
  syncOwner();
  return inGarage(()=>{
   if(!atOwnGarage()||viewBusy())return false;
   detailCarId=typeof id==='string'?id:'';
   mount('rally','盒子拉力赛');reload();return true;
  });
 }
 // The time trial is opt-in. Opening or refreshing the board never starts a
 // race. A garage read may already be stale, so confirm the previous race id
 // and the week/server in the same request that actually spends energy.
 function validRanks(book,flowers=false){
  if(flowers){
   if(!root.BoxGarageEntry.flowerDates(book)||book.itemId!=='60024'||typeof book.active!=='boolean')return false;
   const p=book.personal,n=p?.wins+p?.losses+p?.draws;
   if(!Number.isSafeInteger(n)||p.points<n||p.points>10*n)return false;
  }else if(book?.flowers!==undefined&&!validRanks(book.flowers,true))return false;
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  const p=book?.personal;
  if(!p||book.viewer!==profile.account||book.server!==profile.server||!count(book.version)||
     typeof book.visible!=='boolean'||!Array.isArray(book.rows)||book.rows.length>10||
     ![p.points,p.wins,p.draws,p.losses].every(count))return false;
  if(book.visible?(!count(p.rank)||!p.rank||!p.points):p.rank!==null)return false;
  if(book.visible&&p.rank<=10&&!book.rows[p.rank-1]?.mine)return false;
  return book.rows.every((row,i)=>row?.rank===i+1&&(row.hidden===true?!row.mine:
    typeof row.name==='string'&&count(row.points)&&count(row.wins)&&typeof row.mine==='boolean'&&
    (!row.mine||row.rank===p.rank&&row.points===p.points&&row.wins===p.wins)));
 }
 function checkRanks(result,body){
  if(!['flowerVisibility','rankVisibility'].includes(body.action))return;
  const flowers=body.action==='flowerVisibility',book=flowers?result?.ranks?.flowers:result?.ranks;
  if(!validRanks(result?.ranks)||!book||flowers&&body.start!==book.start||book.visible!==body.visible||book.version!==body.version+1||
     body.rankServer!==book.server||typeof result.replayed!=='boolean')
   throw Error('没有核对到本次上榜设置，请刷新排行榜。');
 }
 // The August meet is a friend-PK event, separate from weekly time trials.
 function validMeet(book){
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  if(!book||book.viewer!==profile.account||book.server!==profile.server||
     !count(book.serverTime)||!count(book.year)||book.year<2012)return false;
  const start=Date.UTC(book.year,7,23)-28800000,finish=start+14*86400000;
  const day=start+Math.floor((book.serverTime-start)/86400000)*86400000;
  if(book.start!==start||book.finish!==finish||book.end!==finish+7*86400000||
     day<start||day>=book.end||book.day!==day||book.opens!==day+21600000||
     book.closes!==day+64800000||book.midnight!==day+86400000||
     book.phase!==(day>=finish?'final':book.serverTime<book.opens?'morning':book.serverTime<book.closes?'race':'evening'))return false;
  const record=r=>count(r?.points)&&count(r.races)&&r.races<=r.points&&r.points<=3*r.races&&
   (r.points===0?r.rank===null:count(r.rank)&&r.rank>0);
  for(const tab of [book.daily,book.overall]){
   if(!record(tab?.personal)||!Array.isArray(tab.rows)||tab.rows.length>10)return false;
   const me=tab.personal;
   if(me.rank&&tab.rows.length<Math.min(10,me.rank))return false;
   if(!tab.rows.every((row,i)=>row?.rank===i+1&&(row.hidden===true?me.rank!==row.rank:
      record(row)&&row.mine===(row.rank===me.rank)&&(!row.mine||row.points===me.points&&row.races===me.races))))return false;
  }
  if(!validFinale(book))return false;
  const {status,prize,receipt,phase}=book,p=book.daily.personal;
  if(p.points>book.overall.personal.points||p.races>book.overall.personal.races||
     (p.rank?!['energy','wrenches','garageXp'].every(k=>count(prize?.[k])&&prize[k]>0):prize!==null))return false;
  if(receipt!==null&&(status!=='claimed'||!validEvening(receipt,book)))return false;
  if(phase==='evening')return status==='claimed'?!!receipt:status==='settling'||status==='elsewhere'||status===(p.rank?'ready':'empty');
  return status===(phase==='final'?'closed':'later');
 }
 function validEvening(r,book){
  const p=book.daily.personal;
  return r?.account===book.viewer&&r.server===book.server&&r.day===book.day&&
   r.rank===p.rank&&r.points===p.points&&Number.isSafeInteger(r.time)&&r.time>=book.closes&&r.time<book.midnight&&
   ['energy','wrenches','xp'].every(k=>{
    const amount=k==='xp'?'garageXp':k;
    return Number.isSafeInteger(r.before?.[k])&&r.before[k]>=0&&Number.isSafeInteger(r.after?.[k])&&
     book.prize?.[amount]===r[amount]&&r.before[k]+r[amount]===r.after[k];
   });
 }
 function validFinale(book){
  const h=book.finale,p=book.overall.personal;
  if(book.phase!=='final')return h===undefined;
  if(!h)return false;
  if(h.status==='settling'||h.status==='elsewhere')return !h.id&&!h.receipt;
  if(!p.rank||p.rank>100)return h.status===(p.rank?'locked':'empty')&&!h.id&&!h.receipt;
  const gold=p.rank<=10;
  if(h.id!==(gold?'10261':'10260')||h.name!==(gold?'金牌赛车帽':'赛车帽')||h.top!==(gold?10:100)||
     typeof h.inBag!=='boolean'||h.expires!==null&&(!Number.isSafeInteger(h.expires)||h.expires<=book.serverTime))return false;
  if(h.status==='claimed')return validHatReceipt(book,h.receipt);
  return h.receipt===null&&(h.status==='reserved'||(h.inBag?h.status===(h.expires?'renew':'owned'):h.status==='ready'&&!h.expires));
 }
 function validHatReceipt(book,r){
  const h=book.finale,p=book.overall.personal;
  return r?.account===book.viewer&&r.server===book.server&&r.start===book.start&&r.id===h.id&&r.name===h.name&&r.top===h.top&&
   r.rank===p.rank&&r.points===p.points&&Number.isSafeInteger(r.time)&&r.time>=book.finish&&r.time<book.end&&
   Number.isSafeInteger(r.expires)&&r.expires>r.time;
 }
 function checkMeetHat(result,body){
  if(body.action!=='claimMeetHat')return;
  const book=result.heroMeet,r=result.meetHat;
  if(!validMeet(book)||book.phase!=='final'||book.finale.status!=='claimed'||typeof result.replayed!=='boolean'||
     !validHatReceipt(book,r)||body.start!==r.start||body.rankServer!==r.server||body.hat!==r.id||
     body.rank!==r.rank||body.points!==r.points||r.time!==book.finale.receipt.time||r.expires!==book.finale.receipt.expires||
     !result.replayed&&(!book.finale.inBag||book.finale.expires!==r.expires||
      !result.profile?.inventory?.caps?.some(x=>x[0]===r.id&&x[3]===r.expires&&x[4]==='garage-hero-v1')))
   throw Error('领奖记录与赛车帽不符，请刷新榜单核对。');
 }
 function meetFinale(mine,book,refresh){
  const h=book.finale,p=book.overall.personal,eligible=h.status==='ready'||h.status==='renew';
  const group=make('div','garage-meet-hats');
  for(const [id,range,title] of [['10261','第 1 至 10 名','金牌赛车帽'],['10260','第 11 至 100 名','蓝色赛车帽']]){
   const card=make('div','');
   if(id===h.id)card.dataset.mine='true';
   card.append(make('b','',range),image(hatSource(id),'',title),make('span','',title));
   group.append(card);
  }
  mine.append(group);
  const msg={
   settling:'还有比赛正在结算，请稍后刷新。',elsewhere:'本届已在其他站台领取赛车帽。',locked:'这次未进前百名。下次继续加油！',
   empty:'这次还没有计花的好友赛成绩。',ready:'9 月 6 日至 12 日领取\n赛车帽有效期为三个月。',owned:'已有同款盒帽，保留原来的期限。',
   reserved:'先从跳蚤市场取回同款盒帽。',renew:'同款保留较晚的到期日，两次期限不相加。',
   claimed:h.inBag?h.name+'已领取'+(h.expires?'，'+heroDate(h.expires)+' 到期。':'。'):'本届赛车帽已领取。'
  };
  const note=make('p','garage-rank-note',confirmMeet&&errorText?'重试核对同一笔，领过就不再发。':confirmMeet?
   '确认按第 '+p.rank+' 名'+(h.status==='renew'?'更新':'领取')+h.name+'？\n每届一顶，不会自动戴上。':msg[h.status]);
  note.setAttribute('role','status');mine.append(note);
  if(confirmMeet){
   mine.append(button('garage-rank-toggle','确认领取',()=>{
    if(!eligible||!atOwnGarage()||book!==meetBook||!confirmMeet)return;
    if(time()>=book.end){close();reload();return;}
    action({action:'claimMeetHat',start:book.start,rankServer:book.server,hat:h.id,rank:p.rank,points:p.points,confirmed:true});
   }),button('garage-rank-reload','取消',()=>{confirmMeet=false;errorText='';render();}));
  }else{
   if(eligible)mine.append(button('garage-rank-toggle',h.status==='renew'?'更新有效期':'领取赛车帽',()=>{
    if(book!==meetBook||!atOwnGarage())return;
    confirmMeet=true;render();
   }));
   else if(h.inBag&&root.BoxGame?.handbookAction)mine.append(button('garage-rank-toggle','去背包查看',()=>locateRacingHat(h.id)));
   mine.append(refresh());
  }
 }
 function hatSource(id){
  return 'UI/garage/heroes/'+id+'-0.svg'+(id==='10260'?'?v=video-434':'');
 }
 function locateRacingHat(id){
  if(!atOwnGarage()||!root.BoxGame?.handbookAction)return;
  const owner=profile.account,server=profile.server;
  close();root.BoxGame.handbookAction('inventory');
  Promise.resolve().then(()=>{
   if(profile.account===owner&&profile.server===server&&atOwnGarage())root.BoxInventory?.locateHat?.([id]);
  });
 }
 function checkEvening(result,body){
  if(body.action!=='claimEvening')return;
  const r=result.evening,book=result.heroMeet;
  if(typeof result.replayed!=='boolean'||!validMeet(book)||book.day!==body.day||
     book.status!=='claimed'||body.rankServer!==book.server||body.rank!==r?.rank||body.points!==r?.points||
     !validEvening(r,book)||r.time!==book.receipt.time||
     !['energy','wrenches','xp'].every(k=>r.after[k]===book.receipt.after[k]&&(result.replayed||result.garage?.[k]===r.after[k])))
   throw Error('没有核对到当天的福利，请刷新榜单查看。');
 }
 function openMeet(total=false){
  if(!atOwnGarage()||viewBusy())return;
  let offer;
  waitForBook('正在读取赛车英雄会',async current=>{
   if(root.BoxOnline?.ensureSceneProfile)await root.BoxOnline.ensureSceneProfile({isCurrent:current});
   if(!current()||!atOwnGarage())throw Error();
   const result=await root.BoxAPI.request('/api/garage/ranks',{adoptProfile:false});
   if(!current()||!atOwnGarage()||!validMeet(result.heroMeet))throw Error();
   offer=result.heroMeet;
  },()=>{
   meetBook=offer;meetTotal=total||offer.phase==='final';confirmMeet=false;
   clockOffset=offer.serverTime-Date.now();mount('meet','赛车英雄会 · 好友赛');
  });
 }
 function meetView(){
  const book=meetBook,final=book.phase==='final',total=meetTotal||final;
  const score=total?book.overall:book.daily,p=score.personal,paid=book.receipt,prize=book.prize;
  header('赛车英雄会 · 好友赛');
  const board=make('section','garage-rank-board garage-meet-board'),list=make('ol','garage-rank-list');
  board.dataset.flowers='true';
  board.append(make('h3','',book.server+' 服 · '+(total?'8 月 23 日至 9 月 5 日总榜':heroDate(book.day)+'日榜')));
  if(!final)board.append(button('garage-rank-tab',total?'查看日榜':'查看总榜',()=>{
   if(confirmMeet||!atOwnGarage())return;
   meetTotal=!total;errorText='';render();
  },confirmMeet));
  const row=(rank,name,flowers,count)=>{
   const item=make('li','');
   item.append(make('b','',rank),make('span','',name),make('strong','',flowers),make('span','',count));return item;
  };
  list.append(row('名次','车手','小红花','场次'));
  for(let i=1;i<=10;i++){
   const r=score.rows[i-1],blank=!r||r.hidden;
   const item=row(i,!r?'虚位以待':r.hidden?'不显示':r.mine?'我的赛车':'匿名车手',blank?'—':r.points,blank?'—':r.races);
   if(r?.mine)item.dataset.mine='true';list.append(item);
  }
  const mine=make('aside','garage-rank-me'),summary=make('div','garage-rank-score');
  summary.setAttribute('role','status');
  summary.append(make('h4','',total?'我的总成绩':'我的今日成绩'),
   make('strong','',p.points+' 朵 · '+(p.rank?'第 '+p.rank+' 名':'还未上榜')+' · '+p.races+' 场'));
  mine.append(summary);
  const note=text=>mine.append(make('p','garage-rank-note',text));
  const buttonRefresh=()=>button('garage-rank-reload','刷新榜单',()=>openMeet(total));
  if(final){
   meetFinale(mine,book,buttonRefresh);
  }else if(total){
   note('好友声望赛按实际声望累计小红花。9 月 6 日至 12 日，前十和前百车手可领纪念帽。');
   note('想查看今日福利，请切回日榜。当日 18 点起领取，过午夜失效。');
   mine.append(buttonRefresh());
  }else{
   const ready=book.status==='ready';
   const label={evening:'今晚可领',morning:'早上 6 点开赛',race:'预计福利'}[book.phase];
   const line={claimed:'今日福利已领取',elsewhere:'已在其他站台领过',empty:'今天没有计花的比赛',settling:'正在结算，请稍后刷新'}[book.status];
   const box=make('div','garage-meet-prize');
   box.append(make('b','',line||label));
   if(prize&&!['elsewhere','settling'].includes(book.status)){
    box.append(make('span','','能量 +'+prize.energy+'　扳手 +'+prize.wrenches+'　车库经验 +'+prize.garageXp));
    if(paid)box.append(make('small','','领取后　'+paid.after.energy+' 能量　'+paid.after.wrenches+' 把扳手　'+paid.after.xp+' 经验'));
   }else if(!line)box.append(make('span','','8 月 23 日至 9 月 5 日每日计花'));
   mine.append(box);
   if(confirmMeet){
    note('确认按今日第 '+p.rank+' 名领取福利？每人每天只能领一次。');
    mine.append(button('garage-rank-toggle','确认领取',()=>{
     if(!atOwnGarage()||!ready||meetBook!==book||!confirmMeet)return;
     if(time()>=book.midnight)return openMeet();
     action({action:'claimEvening',day:book.day,rankServer:book.server,rank:p.rank,points:p.points,confirmed:true});
    }),button('garage-rank-reload','取消',()=>{confirmMeet=false;errorText='';render();}));
   }else{
    note('在好友车库选声望赛。每天 6 点到 18 点前冲线，每得 1 点声望记 1 朵花。友谊赛不计花。');
    if(!paid)note('当天 18 点起领奖，过午夜失效。');
    if(ready)mine.append(button('garage-rank-toggle','领取今日福利',()=>{confirmMeet=true;render();}));
    mine.append(buttonRefresh());
   }
  }
  mine.append(make('small','garage-rank-rules',final?'本机按本站总榜分档，每届一顶。':'本机按本站排名，同分先到优先。福利数值为本机补配。'));
  board.append(list,mine);panel.append(board,button('garage-growth-back','返回车库',close),status());
  const next=book.phase==='race'?book.closes:book.phase==='morning'?book.opens:book.midnight;
  timer=setInterval(()=>{
   if(meetBook!==book||mode!=='meet'||viewBusy()||time()<next)return;
   if(next>=book.end){close();reload();}else openMeet(total);
  },500);
 }
 function openRanks(flowers=false){
  if(readOnly()||viewBusy()||!atOwnGarage())return;
  let offer;
  waitForBook('正在读取小车神榜',async current=>{
   if(root.BoxOnline?.ensureSceneProfile)await root.BoxOnline.ensureSceneProfile({isCurrent:current});
   if(!current()||!atOwnGarage())throw Error();
   const book=await root.BoxAPI.request('/api/garage/ranks',{adoptProfile:false});
   if(!current()||!atOwnGarage()||!validRanks(book))throw Error();
   offer=book;
  },()=>{rankBook=offer;flowerTab=flowers&&!!offer.flowers;askingRanks=false;mount('ranks','小车神排行榜');});
 }
 function ranks(){
  header('跑跑车库 · 小车神');
  const flower=flowerTab&&!!rankBook.flowers,book=flower?rankBook.flowers:rankBook;
  const p=book.personal,board=make('section','garage-rank-board'),list=make('ol','garage-rank-list');
  const label=flower?'小红花':'声望',date=book.season==='may'?'5 月 9 至 22 日':'7 月 4 日至 8 月 14 日';
  if(flower)board.dataset.flowers='true';
  board.append(make('h3','',book.server+' 服 · '+(flower?'勇夺小红花':'声望赛排行榜')));
  if(rankBook.flowers){
   const tab=button('garage-rank-tab',flower?'声望榜':'小红花榜',()=>{
    if(askingRanks||!atOwnGarage())return;
    flowerTab=!flower;errorText='';render();
   },askingRanks);
   board.append(tab);
  }
  const row=(rank,name,points,wins)=>{
   const item=make('li','');
   item.append(make('b','',rank),make('span','',name),make('strong','',points),make('span','',wins));return item;
  };
  list.append(row('名次','车手',label,'胜场'));
  for(let i=1;i<=10;i++){
   const s=book.rows[i-1],empty=!s||s.hidden;
   const item=row(i,!s?'虚位以待':s.hidden?'不显示':s.name,empty?'—':s.points,empty?'—':s.wins);
   if(s?.mine)item.dataset.mine='true';list.append(item);
  }
  const mine=make('aside','garage-rank-me'),place=book.visible?'第 '+p.rank+' 名':'未公开上榜';
  const results=make('div','garage-rank-score');
  results.setAttribute('role','status');
  results.append(make('h4','',flower?(book.active?'本期':'已结束')+' · '+date:'我的本服成绩'),make('strong','',p.points+' '+label+' · '+place),
   make('p','',p.wins+' 胜　'+p.draws+' 平　'+p.losses+' 负'));
  mine.append(results);
  if(askingRanks){
   const confirm=make('div','garage-rank-confirm');
   confirm.append(make('p','',book.visible?'退出后不再展示你的名次和成绩。个人记录仍然保留。':flower?'本服将显示昵称、本期小红花和胜场。可单独撤下。':'本服将显示昵称、累计声望和胜场。可随时退出。'),
    button('garage-rank-toggle',book.visible?'确认退出':'确认公开',()=>{
     if(!askingRanks||book!==(flowerTab?rankBook.flowers:rankBook)||!atOwnGarage())return;
     action({action:flower?'flowerVisibility':'rankVisibility',...(flower&&{start:book.start}),
      rankServer:book.server,version:book.version,visible:!book.visible});
    }),button('garage-rank-reload','取消',()=>{askingRanks=false;errorText='';render();}));
   mine.append(confirm);
  }else{
   const ended=flower&&!book.active;
   mine.append(make('p','garage-rank-note',flower?'本服按累计小红花排名。同分时，先达到的车手在前。':'本地规则 · 按本服累计声望排行，同分看胜场，再看达成时间。'),
    button('garage-rank-toggle',book.visible?'退出排行榜':ended?'报名已结束':p.points?'申请上榜':'暂无成绩',()=>{askingRanks=true;render();},!book.visible&&(ended||!p.points)),
    button('garage-rank-reload','刷新榜单',()=>openRanks(flower)),
    make('p','garage-rank-tip',flower?'去好友车库点车 PK。完赛双方各得 1 至 10 朵，输赢都有。':'去好友车库，点车选择赛车 PK 和声望赛。双方完赛都有声望。'));
   if(flower)mine.append(make('small','garage-rank-rules','本地等概率抽取 · 上榜须确认'));
  }
  board.append(list,mine);panel.append(board,button('garage-growth-back','返回车库',close),status());
 }
 const heroTime=ms=>(ms/1000).toFixed(3)+' 秒';
 const heroDate=ms=>new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',timeZone:'Asia/Shanghai'}).format(ms);
 function openHeroes(previous=false){
  if(!atOwnGarage()||viewBusy())return;
  let offer;
  waitForBook('正在读取英雄会',async current=>{
   if(root.BoxOnline?.ensureSceneProfile)await root.BoxOnline.ensureSceneProfile({isCurrent:current});
   if(!current()||!atOwnGarage())throw Error();
   const result=await root.BoxAPI.request('/api/garage/heroes',{adoptProfile:false});
   if(!current()||!atOwnGarage()||result?.server!==profile.server||
      !Number.isSafeInteger(result?.current?.week)||!Array.isArray(result?.current?.rows)||
      !Array.isArray(result?.previous?.rows))throw Error();
   offer=result;
  },()=>{
   heroBook=offer;heroPrevious=previous;
   clockOffset=offer.serverTime-Date.now();
   mount('heroes','赛车英雄会');
  });
 }
 function prizeButton(item,week){
  const {id,name,inBag,status}=item;
  const ready=status==='ready'||status==='renew';
  const info=status==='renew'?'刷新'+name:ready?'领取'+name:
    inBag?'查看'+name:status==='claimed'?'已领'+name:status==='reserved'?'托管中':id==='10260'?'前百可领':'前十可领';
  const control=button('garage-hero-prize','',async()=>{
   if(!atOwnGarage()||viewBusy()||!heroPrevious||heroBook.previous.week!==week)return;
   if(ready){
    const view=revision;
    const result=await action({action:'claimHeroHat',heroWeek:week,heroServer:heroBook.server,hat:id});
    if(result&&layer&&view===revision&&atOwnGarage()){
     const msg=panel.querySelector('.garage-heroes-rules');
     if(msg)msg.textContent=name+(result.replayed?'已领取':'已放入背包')+' · 北京时间 '+heroDate(result.hat.expires)+' 到期 · 不自动佩戴';
     const updated=[...panel.querySelectorAll('.garage-hero-prize')].find(btn=>btn.dataset.hat===id);
     updated?.focus();
    }
   }else if(inBag)locateRacingHat(id);
  },!ready&&!inBag);
  control.setAttribute('aria-label',info);control.dataset.offer=String(ready);control.dataset.hat=id;
  control.title=name+' · '+(id==='10261'?'本服前十名':'蓝色 · 本服前一百名')+(item.expires?' · '+heroDate(item.expires)+' 到期':'');
  control.append(image(hatSource(id),'',name),make('span','',info));
  return control;
 }
 function heroes(){
  header('赛车英雄会');yardBackdrop();
  const board=garageBoard('赛车英雄会'),box=make('section','garage-heroes-inset');
  panel.append(make('div','garage-lesson-dim'),board,status());board.append(box);
  const stage=heroPrevious?heroBook.previous:heroBook.current;
  const tabs=make('div','garage-heroes-tabs');
  if(!heroPrevious&&heroBook.prizes?.some(item=>item.status==='ready'||item.status==='renew'))tabs.dataset.prize='true';
  const toggle=(text,previous)=>{
   const tab=button('',text,()=>{heroPrevious=previous;render();panel.querySelector('.garage-hero-tab')?.focus();});
   // The decorative 奖 badge must not change the tab's accessible name.
   tab.setAttribute('aria-label',text);
   if(previous&&tabs.dataset.prize)tab.setAttribute('aria-description','有可领取的英雄会赛车帽');
   if(previous===heroPrevious)tab.className='garage-hero-tab';
   tab.setAttribute('aria-pressed',String(previous===heroPrevious));return tab;
  };
  tabs.append(toggle('本周榜',false),toggle('上周榜',true),
    make('span','',heroBook.server+' 服 · '+heroDate(stage.week)+' — '+heroDate(stage.week+7*86400000-1)),
    button('','刷新榜单',()=>openHeroes(heroPrevious)));
  const list=make('ol','garage-heroes-list');
  for(let i=0;i<10;i++){
   const row=stage.rows[i],entry=make('li','');
   entry.dataset.place=String(i+1);
   if(row?.mine)entry.dataset.mine='true';
   entry.append(make('b','',i+1),make('span','',row?.hidden?'已隐藏':row?row.name:'等你上榜'),
     make('strong','',row&&!row.hidden?heroTime(row.ms):'—'));
   list.append(entry);
  }
  const mine=stage.personal;
  const stats=make('div','garage-heroes-mine',mine?'我的最佳  '+heroTime(mine.ms)+'　·　第 '+mine.rank+' 名　·　加速 '+mine.boosts+' 次':
    heroPrevious?'上周未参赛':'本周暂无成绩');
  const row=detailCarId?detailCar():car(),active=state.race?.status==='active',cost=catalog.rules.raceEnergy;
  const reason=active?'已有比赛进行中':state.training?'请先完成训练':!row?'请先选择赛车':state.energy<cost?'能量不足，请先补给':'';
  const rules=make('p','garage-heroes-rules','本服计时 · 同成绩先结算者优先。周一零点前完赛，前百得蓝帽，前十另得金帽。');
  const entry=make('div','garage-heroes-register');
  entry.append(button('','返回报名',()=>openRally(detailCarId)));
  if(!heroPrevious){
   entry.append(make('span','',reason||row.name+' LV'+row.level+' · 消耗 '+cost+' 能量'),
    button('garage-hero-start','确认参赛并上榜',async()=>{
     if(!atOwnGarage()||reason||!row)return;
     const view=revision;
     const result=await action({action:'startRally',instanceId:row.instanceId,previousRaceId:state.race?.raceId??null,
       heroServer:heroBook.server,heroWeek:stage.week});
     if(view!==revision||!layer||!atOwnGarage())return;
     if(result?.race?.hero)mount('race','赛车英雄会');
     else reload();
    },!!reason));
  }else{
   rules.setAttribute('role','status');
   rules.textContent='上周已结榜 · 前 100 名得蓝色赛车帽，前 10 名另得金帽。本周领取，有效期 3 个月。';
   if(heroBook.prizes?.length)for(const item of heroBook.prizes)entry.append(prizeButton(item,stage.week));
   else entry.append(make('span','','上周已结榜 · 返回本周榜报名'));
  }
  box.append(tabs,list,stats,rules,entry);
 }
 let stationNumber=1;
 function showStations(instanceId,number){
  if(!atOwnGarage()||viewBusy())return;
  detailCarId=instanceId||'';stationNumber=number||1;
  mount('stations','拉力赛分站');reload();
 }
 function stationBoard(){
  header('拉力赛分站');yardBackdrop();
  const board=make('section','garage-challenge-board garage-stations');
  panel.append(make('div','garage-lesson-dim'),board,status());
  const stops=catalog?.stations,book=state?.stations;
  if(!book||!stops?.[stationNumber-1]){
   board.append(make('p','','正在读取分站记录…'),button('garage-growth-race-start','重新读取',reload));return;
  }
  const row=detailCarId?detailCar():car(),active=state.race?.status==='active';
  const stop=stops[stationNumber-1],page=Math.floor((stationNumber-1)/5);
  const head=make('header',''),list=make('nav','garage-station-list'),detail=make('section','garage-station-detail');
  head.append(prop('flags','garage-challenge-flag'),make('h3','','拉力赛分站'));
  for(let p=0;p<4;p++){
   const tab=button('garage-station-tab',(p*5+1)+'–'+(p*5+5)+' 站',()=>{stationNumber=p*5+1;render();});
   tab.setAttribute('aria-pressed',String(page===p));head.append(tab);
  }
  head.append(make('b','','夺冠 '+book.cups+' / '+stops.length));
  list.setAttribute('aria-label','选择分站');
  const gate=s=>state.level<s.garageLevel||!row||row.level<s.carLevel;
  for(const s of stops.slice(page*5,page*5+5)){
   const best=book.best[s.stop-1];
   const card=button('garage-station-card','',()=>{stationNumber=s.stop;render();});
   card.dataset.gate=gate(s)?'locked':best===1?'gold':'open';
   card.setAttribute('aria-pressed',String(s.stop===stationNumber));
   card.setAttribute('aria-label','第 '+s.stop+' 站 '+s.name);
   card.append(make('b','',String(s.stop).padStart(2,'0')),make('strong','',s.name),
    make('small','',gate(s)?'未开启':best===1?'已夺冠':best?'第 '+best+' 名':'可参加'));
   list.append(card);
  }
  const scene=make('div','garage-station-scene');
  scene.append(image('/map/'+stop.scene+'.jpg','garage-station-landscape',stop.name),
   make('strong','','第 '+stop.stop+' 站 · '+stop.name));
  if(row)scene.append(carImage(row,'garage-station-vehicle',row.name));
  const stats=make('div','garage-station-stats');
  const requirement=(name,have,need)=>{
   const label=make('span','',name+' LV'+actual(have)+' / 需 LV'+need);
   if(!have||have<need)label.dataset.low='true';return label;
  };
  stats.append(requirement('车库',state.level,stop.garageLevel),requirement(row?.name||'赛车',row?.level,stop.carLevel));
  const prize=make('div','garage-station-prize');
  prize.append(make('b','','冠军奖励'),prop('energy','garage-road-icon'),make('span','','能量 +'+stop.championEnergy+'　赛车经验 +'+stop.championXp));
  detail.append(scene,stats,prize,make('small','','本地赛制 · 站点、门槛和奖额按现有场景配置 · 共用每日奖励次数'));
  const foot=make('footer',''),info=make('div',''),need=state.wrenches<stop.wrenches;
  const reason=!row?'请选择一辆赛车':state.training?'请先完成当前训练':gate(stop)?'等级不足，提升车库或小车等级后再来':
   need?'扳手不足，可到车车商城补给':'途中可拾取能量和扳手，第一名点亮分站奖杯';
  info.append(make('b','',active?'当前比赛还没结束':'每场 '+stop.wrenches+' 把扳手 · 现有 '+state.wrenches+' 把'),
   make('small','',active?'继续原比赛不重复收费':reason));
  const previousRaceId=state.race?.raceId??null;
  const join=button('garage-growth-race-start garage-challenge-join garage-station-join',active?'继续比赛':'参加分站',async()=>{
   if(!atOwnGarage()||!board.isConnected)return;
   if(active)return mount('race','小车比赛');
   const view=revision;
   const result=await action({action:'startStation',instanceId:row.instanceId,stop:stop.stop,previousRaceId});
   if(view!==revision||!layer||!atOwnGarage())return;
   if(result?.race?.station?.stop===stop.stop)mount('race','拉力赛分站');
   else reload();
  },!active&&(!row||!!state.training||gate(stop)||need));
  if(!active)bindWrenches(info);
  foot.append(info,button('garage-growth-race-start','返回报名',()=>openRally(row?.instanceId)));
  if(!active&&row&&!state.training&&!gate(stop)&&need&&root.BoxGarageWorkshop?.openMarket)
   foot.append(button('garage-growth-race-start garage-challenge-join','去补给',()=>root.BoxGarageWorkshop.openMarket()));
  else foot.append(join);
  board.append(head,list,detail,foot);
 }
 function checkStation(result,body){
  if(body.action!=='startStation')return;
  const race=result?.race,saved=result?.garage?.race,s=catalog?.stations?.[body.stop-1];
  if(!s||!race?.raceId||race.status!=='active'||race.mode!=='rally'||race.hero||race.instanceId!==body.instanceId||
     race.station?.stop!==s.stop||race.station?.scene!==s.scene||race.station.wrenches!==s.wrenches||
     saved?.raceId!==race.raceId||saved.instanceId!==race.instanceId||saved.station?.stop!==s.stop||
     result.garage.owner?.account!==profile.account||result.garage.readOnly!==false)
   throw Error('分站报名回执不一致，请重新读取比赛。');
 }
 function rally(){
  header('拉力赛报名');yardBackdrop();
  const board=garageBoard('盒子拉力赛'),box=make('div','garage-rally-info');
  panel.append(make('div','garage-lesson-dim'),board,status());
  board.append(box);
  if(!state||!catalog?.rally){
   box.append(make('p','','正在确认车库和赛车…'),button('garage-growth-race-start','重新读取',reload));return;
  }
  const row=detailCarId?detailCar():car(),active=state.race?.status==='active';
  const cost=catalog.rules.raceEnergy;
  const reason=active?'当前比赛还没有结束':state.training?'请先完成当前训练':!row?'请先在车库领取或选择赛车':
   state.energy<cost?'能量不足，请先到车库补给':'';
  const copy=make('section','');
  if(row)box.append(carImage(row,'garage-rally-car',row.name));
  box.append(copy);
  copy.append(make('b','',row?row.name+'  LV'+row.level:'导航员跑跑'),
   make('p','','五车同场，途中有三次闪电加速机会。看见气泡就点一下！'),
   make('p','','报名消耗 '+cost+' 能量，现有 '+state.energy+'。\n中途关闭可继续，15 分钟内查看结果。'),
   make('small','',reason||'本地赛制 · 和单人比赛共用每日奖励次数'));
  const previousRaceId=state.race?.raceId??null;
  const buttons=make('div','garage-rally-choices');
  const join=button('garage-growth-race-start',active?'继续比赛':'确认参赛',async()=>{
   if(!atOwnGarage())return;
   if(active)return mount('race','小车比赛');
   if(!row||reason||!box.isConnected)return;
   const view=revision;
   const result=await action({action:'startRally',instanceId:row.instanceId,previousRaceId});
   if(view!==revision||!layer||!atOwnGarage())return;
   if(result?.race?.mode==='rally')mount('race','盒子拉力赛');
   else reload();
  },!!reason&&!active);
  buttons.append(button('garage-growth-race-start','返回车库',()=>mount('garage','我的赛车车库')),
   button('garage-growth-race-start garage-hero-link','赛车英雄会',()=>openHeroes()));
  if(catalog.stations&&state.stations)
   buttons.append(button('garage-growth-race-start garage-station-link','分站赛',()=>showStations(row?.instanceId,state.race?.station?.stop),!row&&!active));
  buttons.append(join);
  board.append(buttons);
 }
 function checkRoad(result,body){
  if(!['collectTrackItem','skipTrack'].includes(body.action))return;
  const race=result?.garage?.race;
  const ok=body.action==='collectTrackItem'?
   race?.status==='active'&&race.road?.slots?.[body.slot]?.caught===true:
   race?.status==='finished'&&race.road?.skipped===true&&race.reward?.pickupEnergy===0&&
   race.reward?.pickupWrenches===0&&result.race?.raceId===body.raceId;
  if(!ok||race.raceId!==body.raceId||result.garage.owner?.account!==profile.account||
     result.garage.readOnly!==false||race.instanceId!==state?.race?.instanceId)
   throw Error('赛道记录已变化，请重新读取比赛。');
 }
 function roadControls(r,player){
  const slots=r.road.slots,total=kind=>slots.reduce((n,s)=>n+(s.caught&&s.kind===kind?s.amount:0),0);
  const bag=make('div','garage-road-bag');
  bag.setAttribute('aria-live','polite');
  bag.append(make('b','','完赛领取'),prop('energy','garage-road-icon','能量'),make('span','',total('energy')),
   prop('wrench','garage-road-icon','扳手'),make('span','',total('wrenches')));
  const send=async body=>{
   if(!atOwnGarage()||viewBusy()||state?.race?.raceId!==r.raceId)return;
   const view=revision;
   const result=await action({...body,raceId:r.raceId});
   if(!result&&layer&&view===revision)reload();
  };
  const items=slots.map(s=>{
   const wrench=s.kind==='wrenches',name=wrench?'扳手':'能量',count=make('small','');
   const pick=button('garage-road-pick','',()=>{
    if(!pick.hidden&&!confirming&&pick.isConnected)send({action:'collectTrackItem',slot:s.slot});
   });
   pick.hidden=true;pick.dataset.slot=String(s.slot);
   pick.setAttribute('aria-label','捡起'+name+' × '+s.amount);
   pick.append(prop(wrench?'wrench':'energy','garage-road-gem'),make('b','',name+' +'+s.amount),count);
   panel.append(pick);
   return {s,pick,count};
  });
  let confirming=null;
  const skip=button('garage-road-skip','跳过动画',()=>{
   if(confirming||!atOwnGarage()||time()>=r.readyAt)return;
   const shade=make('div','garage-road-dialog'),box=make('div','');
   shade.setAttribute('role','alertdialog');shade.setAttribute('aria-label','跳过比赛动画');shade.setAttribute('aria-modal','true');
   const cancel=button('garage-growth-race-start','继续比赛',()=>{
    shade.remove();confirming=null;skip.focus();
   });
   const ok=button('garage-growth-race-start garage-road-confirm','确认跳过',()=>{
    if(time()<r.readyAt)send({action:'skipTrack'});
   });
   box.append(make('strong','','跳过剩下的比赛动画？'),
    make('p','','保留已有的加速，按当前成绩结算名次和经验。'),
    make('p','','将放弃途中拾取的能量和扳手。'+(r.course?'本场也不计活动积分、藏宝图碎片。':'')),
    cancel,ok);
   shade.append(box);panel.append(shade);confirming=shade;cancel.focus();
  });
  panel.append(bag,skip);
  return elapsed=>{
   const ended=time()>=r.readyAt;
   skip.hidden=ended;
   if(confirming&&ended){confirming.remove();confirming=null;panel.querySelector('.garage-growth-race-finish')?.focus();}
   for(const {s,pick,count} of items){
    const visible=!confirming&&!s.caught&&elapsed>=s.opens&&elapsed<s.closes&&elapsed<player.durationMs;
    pick.hidden=!visible;
    if(visible)count.textContent='点击拾取 · '+Math.ceil((s.closes-elapsed)/1000)+' 秒';
   }
   return !!confirming;
  };
 }
 function rallyTrack(r){
  const rules=catalog.rally,stage=make('div','garage-demo-track'),player=r.racers.find(c=>c.player);
  const opponent=r.mode==='challenge'&&catalog.challenge?.drivers.find(d=>d.id===r.opponent);
  panel.dataset.rally='true';stage.setAttribute('aria-label',opponent?'小车挑战赛五车赛道':'盒子拉力赛五车赛道');
  if(r.station){
   const scene=catalog.stations?.find(s=>s.stop===r.station.stop)?.scene;
   if(scene)stage.append(image('/map/'+scene+'.jpg','garage-station-track sky'),image('/map/'+scene+'.jpg','garage-station-track verge'));
  }
  DEMO_LANES.forEach(([x,y],i)=>{
   const racer=r.racers[i],self=racer.player;
   const vehicle=self?carImage(ownedCars().find(c=>c.instanceId===racer.instanceId),'garage-demo-racer garage-demo-player',racer.name):
     image(RACE_DEMO_ART+'rival-car-v1.png','garage-demo-racer',racer.name);
   vehicle.style.left=(x-(self?70:83))+'px';vehicle.style.top=(y-(self?137:148))+'px';
   vehicle.style.zIndex=String(5-i);vehicle.dataset.lane=String(i);
   stage.append(vehicle);
  });
  if(opponent){
   const badge=make('span','garage-challenge-tag',opponent.name);
   badge.append(image('world-atlas/assets/characters/'+opponent.portrait,''));
   stage.append(badge);
  }
  const lap=make('div','garage-rally-lap'),info=make('b',''),clock=make('span','');
  lap.append(info,clock);panel.append(stage,lap);
  if(r.status==='active'){
   const bubble=button('garage-demo-bubble garage-rally-bubble','',async()=>{
    if(!bubble.isConnected||bubble.hidden||!atOwnGarage())return;
    const view=revision;
    const result=await action({action:'rallyBoost',raceId:r.raceId,stage:Number(bubble.dataset.stage)});
    if(!result&&view===revision&&layer)reload();
   });
   bubble.setAttribute('aria-label','点击闪电气泡加速');bubble.append(image(RACE_DEMO_ART+'lightning-bubble-v1.png','garage-demo-bubble-image',''));
   bubble.hidden=true;
   const finish=button('garage-growth-race-finish','查看比赛结果',async()=>{
    if(!atOwnGarage())return;
    const view=revision;
    const result=await action({action:'finishRace',raceId:r.raceId});
    if(!result&&layer&&view===revision)reload();
   },true);
   const note=make('span','garage-rally-tip','中间是你的赛车 · 点击闪电气泡加速');
   panel.append(bubble,finish,note);
   const road=r.road&&atOwnGarage()?roadControls(r,player):null;
   function update(){
    const elapsed=time()-r.startedAt;
    const n=Math.floor((elapsed-rules.firstMs)/rules.intervalMs);
    const left=rules.firstMs+n*rules.intervalMs+rules.windowMs-elapsed;
    const show=!road?.(elapsed)&&n>=0&&n<rules.stages.length&&left>0&&!r.boosts.includes(n)&&elapsed<player.durationMs;
    bubble.dataset.stage=String(n);bubble.hidden=!show;
    if(show){bubble.style.left=[346,567,695][n]+'px';bubble.style.top=[225,296,368][n]+'px';}
    const msg=show?'点击闪电气泡！剩 '+Math.ceil(left/1000)+' 秒':remaining(r)?'中间是你的赛车 · 已加速 '+r.boosts.length+' 次':'全员冲线！请查看比赛结果';
    if(note.textContent!==msg)note.textContent=msg;
    finish.disabled=viewBusy()||time()<r.readyAt;
   }
   update();timer=setInterval(()=>{update();drive();},100);
  }else{
   const reward=r.reward,result=make('div','garage-growth-race-result');
   if(r.status==='finished'){
    result.append(make('strong','','第 '+r.place+' 名'),make('p','',reward.limited?'今天的赛车奖励次数已用完':'赛车经验 +'+reward.xp+(r.course||r.station?' · 能量 +'+reward.energy:' · 盒币 +'+reward.coins)+' · 车库经验 +'+reward.garageXp),
      make('small','',r.advanced?'参加拉力赛任务已完成，请回任务书领奖。':
       '本次加速 '+r.boosts.length+' 次'+(r.sports?' · 活力丝带 +'+r.sports.amount:!r.road?.skipped&&r.sportsWeek!=null?' · 赛段已结束':'')));
    if(r.road){
     result.dataset.road='true';
     const line=r.road.skipped?'已跳过动画，途中补给未领取':reward.limited?'途中补给已达今天的奖励上限':
      '途中拾取　能量 +'+reward.pickupEnergy+' · 扳手 +'+reward.pickupWrenches;
     result.append(make('small','garage-road-result',line));
    }
   }else result.append(make('strong','','比赛已经结束'));
   if(r.station){
    const s=r.station;
    const line=r.status!=='finished'?'本次未完赛':(s.first?'首次夺冠！':'最好第 '+s.best+' 名')+' · 已夺冠 '+s.cups+' 站';
    result.append(make('small','garage-challenge-best garage-station-best',s.name+' · '+line),
     button('garage-growth-race-start garage-challenge-link','回到分站',()=>showStations(r.instanceId,s.stop)));
   }
   if(opponent&&r.course){
    const c=r.course;
    const text=r.status!=='finished'?'这场比赛未完赛':c.next===null?'七组全部夺冠！':
     c.first?'夺冠！已开启下一赛程':c.best===1?'本关已夺冠':'最好第 '+c.best+' 名 · 须夺冠晋级';
    result.append(make('small','garage-challenge-best',opponent.name+' · 第 '+c.leg+' 赛程 · '+text),
      button('garage-growth-race-start garage-challenge-link','回到赛程',()=>openChallenge(r.instanceId,c.first&&c.next?c.next:c.round)));
   }
   if(opponent&&r.challenge){
    const next=catalog.challenge.drivers.find(d=>d.id===r.challenge.next);
    result.append(make('small','garage-challenge-best','对战'+opponent.name+' · 最好第 '+r.challenge.best+' 名 · '+
     (!r.challenge.passed?'前三名晋级':!next?'七站全部通过！':(r.challenge.advanced?'解锁':'下一站')+next.name)),
     button('garage-growth-race-start garage-challenge-link','选择对手',()=>openChallenge(r.instanceId)));
   }
   if(r.status==='finished'&&opponent&&!r.road?.skipped&&r.summer&&!readOnly()){
    const label=root.BoxGarageEntry.summerRaceLine(r.summer,r.place===1,r.endedAt);
    if(label)result.append(button('garage-summer-link',label+' ›',()=>{
     if(atOwnGarage()&&state.race?.raceId===r.raceId){close();root.BoxGame.openSummerStars();}
    }));
   }
   const drop=r.mapDrop;
   if(r.status==='finished'&&opponent&&!readOnly()&&drop?.source==='race'&&drop.sourceId===r.raceId&&
      drop.time===r.endedAt&&Number.isSafeInteger(drop.attempt)&&drop.attempt>0&&
      drop.amount===(drop.attempt%4===0?0:1)&&Number.isSafeInteger(drop.pieces)&&drop.pieces>=drop.amount){
    const line=(drop.amount?'藏宝图碎片 +1':'本场未掉落碎片')+' · 当时共 '+drop.pieces+' 张';
    const link=button('garage-map-link',line+'　去城东',()=>{
      if(atOwnGarage()&&state.race?.raceId===r.raceId){close();root.BoxGame?.visitDreamMap?.();}
    });
    result.append(link);
   }
   if(r.hero?.status){
    result.append(make('small','garage-hero-finish',r.hero.status==='closed'?'分服或赛周变化，本场不记榜':
      '英雄会 '+heroTime(r.hero.ms)+(r.hero.status==='best'?' · 刷新个人最佳！':' · 保留个人最佳')));
    result.append(button('garage-growth-race-start garage-hero-link','查看英雄会',()=>{detailCarId=r.instanceId;openHeroes();}));
   }
   result.append(button('garage-growth-race-start','返回车库',()=>mount('garage','我的赛车车库')));panel.append(result);
  }
  function drive(){
   const elapsed=r.road?.skipped?Math.max(...r.racers.map(c=>c.durationMs)):Math.max(0,time()-r.startedAt),stageNo=Math.max(0,Math.floor((elapsed-rules.firstMs)/rules.intervalMs));
   info.textContent=(opponent?'挑战'+opponent.name+(r.course?' 第 '+r.course.leg+' 赛程':''):r.station?'第 '+r.station.stop+' 站 '+r.station.name:r.hero?'赛车英雄会':'盒子拉力赛')+' · '+(r.status==='abandoned'?'比赛结束':elapsed>=player.durationMs?'已冲线':rules.stages[Math.min(2,stageNo)]);
   clock.textContent=r.status==='abandoned'?'已过期':remaining(r)?'还剩 '+remaining(r)+' 秒':'完赛';
   stage.querySelectorAll('.garage-demo-racer').forEach(v=>{
    const i=Number(v.dataset.lane),t=Math.min(1,elapsed/r.racers[i].durationMs);
    v.style.transform=lanePose({x:348*t,y:180*t},i);
    if(opponent&&i===1)stage.querySelector('.garage-challenge-tag').style.transform=v.style.transform;
   });
  }
  drive();panel.append(status());
 }
 function race(){
  if(['rally','challenge'].includes(state?.race?.mode)){header(state.race.mode==='challenge'?'小车挑战赛':'盒子拉力赛');return rallyTrack(state.race);}
  header('小车比赛');hud();const r=state?.race;if(!r){panel.append(make('p','garage-growth-empty','当前没有比赛'),button('garage-growth-back','返回车库',()=>mount('garage','我的赛车车库')),status());return;}
  const track=make('div','garage-growth-race-track');for(const [n,racer] of r.racers.entries()){const lane=make('div','garage-growth-race-lane');lane.append(make('span','garage-growth-racer-label',racer.name));const vehicle=carImage(racer.player?ownedCars().find(c=>c.instanceId===racer.instanceId):null,'garage-growth-race-car'+(racer.player?' player':''));vehicle.dataset.duration=String(racer.durationMs);vehicle.dataset.started=String(r.startedAt);vehicle.style.top=(n*95+20)+'px';vehicle.style.left=(10+Math.min(1,Math.max(0,(time()-r.startedAt)/racer.durationMs))*690)+'px';track.append(lane,vehicle);}panel.append(track);
  if(r.status==='active'){const finish=button('garage-growth-race-finish','查看比赛结果',()=>action({action:'finishRace',raceId:r.raceId}),time()<r.readyAt);finish.dataset.unlockAt=String(r.readyAt);panel.append(finish,button('garage-growth-race-abandon','退出比赛',async()=>{const view=revision,result=await action({action:'abandonRace',raceId:r.raceId});if(result&&layer&&view===revision)mount('garage','我的赛车车库');}),make('p','garage-growth-countdown',remaining(r)+'秒'));startClock();}
  else{const reward=r.reward;panel.append(make('div','garage-growth-race-result',r.status==='finished'?'第 '+r.place+' 名\n经验 +'+actual(reward?.xp)+' · 盒币 +'+actual(reward?.coins):'比赛已退出'),button('garage-growth-back','返回车库',()=>mount('garage','我的赛车车库')));}panel.append(status());
 }
 function tick(){
  if(!panel)return;const task=mode==='training'?focusedTask():mode==='lesson'?state?.training:mode==='equipment'?state?.equipment:mode==='race'?state?.race:null;
  if(mode==='training')trainingTime();
  if(mode==='training'||mode==='trainingConfirm')billClock(focusedTask());
  if(task)panel.querySelectorAll('.garage-growth-countdown').forEach(el=>el.textContent=remaining(task)?remaining(task)+'秒':'已完成');
  panel.querySelectorAll('.garage-machine-clock').forEach(el=>{
   if(!el.dataset.readyAt)return;
   const left=Math.max(0,Math.ceil((Number(el.dataset.readyAt)-time())/1000));
   const label=left?'下一次 '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'产出已就绪';
   if(label!==el.textContent)el.textContent=label;
  });
  panel.querySelectorAll('[data-unlock-at]').forEach(el=>el.disabled=readOnly()||viewBusy()||time()<Number(el.dataset.unlockAt));
  panel.querySelectorAll('.garage-growth-race-car').forEach(el=>{el.style.left=(10+Math.min(1,Math.max(0,(time()-Number(el.dataset.started))/Number(el.dataset.duration)))*690)+'px';});
 }
 function startClock(){clearInterval(timer);timer=setInterval(tick,100);tick();}
 function render(){if(!panel||mode==='pending'||mode==='friends')return;stopWrenchClock();clearInterval(timer);timer=0;panel.replaceChildren();if(readOnly()&&!['garage','cars','carDetails','joint','pair'].includes(mode))mode='garage';const renderers={garage,parking,retire,exchange,cars,carDetails,joint,pair,paint,spray:sprayView,tune,guide,coachView,intro,lesson:lessonView,modes,incidents:incidentModes,incidentResult,training,trainingConfirm,trainingBill,supply,equipment,tire,tasks,raceGuide,rally,stations:stationBoard,challenge,heroes,ranks,meet:meetView,race,raceDemo:raceDemoView};renderers[mode]?.();if(mode!=='raceDemo'&&!readOnly())showLevelUp();}
 function open(){syncOwner();mount('garage','我的赛车车库');reload();}
 function openCars(){
  syncOwner();if(viewBusy())return false;
  const show=()=>{carsPage=0;detailCarId='';mount('cars','我的赛车');reload();return true;};
  if(root.BoxScenes?.current==='garage'||!root.BoxSceneLoading?.prepareStyles)return show();
  return waitForBook('正在打开我的赛车',()=>root.BoxSceneLoading.prepareStyles('garageInventory'),show);
 }
 function openCarDetails(instanceId=car()?.instanceId,origin='garage'){syncOwner();if(viewBusy()||typeof instanceId!=='string'||!ownedCars().some(row=>row.instanceId===instanceId))return false;detailCarId=instanceId;detailReturn=origin==='cars'?'cars':'garage';errorText='';mount('carDetails','赛车详情');return true;}
 async function openGarageFriends(){
  syncOwner();
  if(viewBusy()||!atOwnGarage())return;
  const {account,server}=profile,target=mount('friends','车库好友'),token=revision;
  const mounted=()=>panel===target&&mode==='friends'&&revision===token;
  const current=()=>mounted()&&layer?.isConnected&&atOwnGarage()&&profile.account===account&&profile.server===server;
  const wait=make('div','garage-book-wait','正在打开车库好友…'),exit=button('garage-growth-close','关闭',close);
  target.append(wait,exit);
  try{
   if(!root.BoxGarageFriends?.open)await root.BoxSceneLoading.prepareGarageFriends();
   if(!mounted())return;
   if(!current()){close();return;}
   const tick=root.BoxGarageFriends.open({panel:target,make,button,close,current,account,server});
   if(current())timer=setInterval(()=>{if(current())tick();else if(mounted())close();},250);
  }catch{
   if(!mounted())return;
   wait.textContent='车库好友暂时无法打开。';
   wait.append(button('','重试',openGarageFriends));target.replaceChildren(wait,exit);
  }
 }
 function openGuide(){syncOwner();if(readOnly())return false;lessonAward=null;errorText='';mount('guide','小车攻略');reload();}
 function openModes(){
  syncOwner();if(readOnly())return false;
  const active=taskFor(car()?.instanceId);
  if(active)inspectTraining(active);else mount('modes','选择训练模式');
  reload();
 }
 function openRaceGuide(){syncOwner();if(readOnly())return false;mount('raceGuide','小车比赛');reload();}
 function openTasks(page=null){
  syncOwner();if(readOnly()||viewBusy())return false;
  taskPage=page===0?0:page==='stars'?'stars':null;
  taskReceipt=null;starConfirm=false;mount('tasks','小车任务');reload();
 }
 function onProfile(value){if(!value?.account)return;if(profile.account&&value.account!==profile.account){writeVersion++;readVersion++;ownerVersion++;viewOwner=String(value.account);busy=false;queuedRead=false;state=null;catalog=null;selected='';errorText='';clockOffset=0;raceDemoDone=false;close();profile=value;return;}if(Number.isSafeInteger(value.revision)&&Number.isSafeInteger(profile.revision)&&value.revision<profile.revision)return;if((counter||mode==='joint'||mode==='pending'||mode==='friends'||mode==='spray'||mode==='heroes'||mode==='rally'||mode==='challenge'||mode==='race'&&['rally','challenge'].includes(state?.race?.mode))&&value.server!==profile.server){writeVersion++;busy=false;close();}
  const refresh=profile.coins!==value.coins||profile.name!==value.name;
  profile=value;
  // Presence packets can arrive several times per second. Preserve focus,
  // reward animations and lap timers when only position or revision changed.
  if(refresh)render();}
 function init(options={}){settings=options;const incoming=options.profile||root.BoxAPI?.getProfile?.()||{};if(profile.account&&incoming.account!==profile.account)onProfile(incoming);else profile=incoming;if(!ready){ready=true;root.addEventListener('pagehide',()=>{writeVersion++;busy=false;close();clearLot();});root.addEventListener('box:profile',e=>onProfile(e.detail?.profile||e.detail));root.addEventListener('box:scenechange',()=>{close();clearLot();});root.addEventListener('box:scenechanged',garageArrival);if(root.BoxScenes?.current==='garage'&&!layer)garageArrival({detail:{id:'garage'}});}return api;}
 const api={init,get initialized(){return ready;},dressCar,open,openExchange,openParking,openNewDiscard,openCars,openFreePaint,openGarageFriends,openCarDetails,openGuide,openIntro,openModes,openRaceGuide,openRally,openChallenge,openRaceTutorial,openTasks,openEquipment,setOwner,onProfile,onWorkshopUpdate,sceneChanged:close,close,refresh:reload,get visible(){return!!layer;},get mode(){return mode;},get state(){return state;},get raceDemo(){return raceDemo?{phase:raceDemo.phase,completed:raceDemoDone}:null;}};root.BoxGarageGrowth=api;
})(window);
