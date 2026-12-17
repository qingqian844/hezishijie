/* Original itemList verbs/materials; placement, art and numerical rules are local. */
(function(root){
  'use strict';
  if(root.BoxStationInteractions)return;
  const supports=scene=>scene==='1'||scene==='7';
  const VERSION='local-station-interaction-v1',PATH='/api/station/interactions';
  const TARGETS=Object.freeze([
    Object.freeze({id:'station-trash',label:'车站垃圾箱',verb:'翻找',action:'search',actionLabel:'翻找垃圾箱',materialId:'71000008',materialName:'彩色玻璃(碎)',x:630,y:295,art:'/legacy/canvas/park_car/sprites/trash/trash1.png'}),
    Object.freeze({id:'station-dog',label:'车站小狗',verb:'挠痒痒',action:'tickle',actionLabel:'给小狗挠痒痒',materialId:'71000014',materialName:'幼毛虫',x:765,y:345,art:'/legacy/UI/station-interactions/stray-dog-v1.png'})
  ]);
  // A default action is also the destination of the mission-book shortcut.
  // All other choices belong to that same visible object; no extra hotspots.
  const extraActions=[
    ['station-trash','repair','修理','71000017','丫丫棍'],
    ['station-trash','clean','清理','71000013','粗糙糯米'],
    ['station-trash','inspect','查看','71000016','残缺蜘蛛脚'],
    ['station-trash','draw','涂鸦','71000019','劣等香味菇'],
    ['station-dog','tease','逗一下','71000012','劣等药材'],
    ['station-dog','ask','提问','71000021','粘粘液'],
    ['station-dog','draw','涂鸦','71000019','劣等香味菇']
  ].map(([parentId,action,actionLabel,materialId,materialName])=>({
    ...TARGETS.find(o=>o.id===parentId),parentId,id:parentId+'-'+action,action,verb:actionLabel,actionLabel,materialId,materialName
  }));
  const BOTTLE_VERSION='local-wetland-bottle-v1';
  // One visible bottle, four verbs and a walkable arrival on the near bank.
  const BOTTLE=[
    {action:'pray',actionLabel:'祈祷',materialId:'71000018',materialName:'初级粘人胶'},
    {action:'study',actionLabel:'研究',materialId:'71000020',materialName:'幽幽伞'},
    {action:'ask',actionLabel:'提问',materialId:'71000021',materialName:'粘粘液'},
    {action:'bless',actionLabel:'祝福',materialId:'71000022',materialName:'小菇灯笼'}
  ].map(entry=>({...entry,id:'wetland-'+entry.action,label:'漂流瓶',x:812,y:365,art:'/legacy/UI/station-interactions/wetland-bottle.svg'}));
  const reasons=new Set([null,'scene','distance','inventory','inventory-full','daily-limit','cooldown']);
  const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
  const integer=value=>Number.isSafeInteger(value)&&value>=0;
  const make=(tag,cls,text)=>{const node=document.createElement(tag);node.className=cls||'';if(text!==undefined)node.textContent=String(text);return node;};
  let options={},initialized=false,terminal=false,knownScope='',observedSignature='',confirmedScope='',confirmedSignature='',scopeVersion=0,worldVersion=0,uiVersion=0,renderVersion=0,readVersion=0;
  let shown=false,layer=null,panel=null,selected=null,state=null,stateTime=0,stateReceived=0,loading=false,operation=null,readController=null,timer=null,notice='',returnFocus=null,ownedAdoption=null;
  const hotspots=new Map(),tickets=new Map(),listeners=[];
  const profile=()=>root.BoxAPI?.getProfile?.();
  function context(){
    const p=profile()||{},scene=String(root.BoxScenes?.current||root.BoxGame?.currentScene||''),account=String(p.account||''),owner=account;
    const key=JSON.stringify([account,p.server,scene,owner]),signature=JSON.stringify([account,p.server,p.scene,String(p.visitOwner||account)]);
    const displayEligible=/^[1-9]\d{6}$/.test(account)&&Number.isSafeInteger(p.server)&&p.server>=1&&p.server<=120&&supports(scene)&&integer(p.revision);
    return {key,signature,account,server:p.server,scene,owner,displayEligible,eligible:displayEligible&&confirmedScope===key&&confirmedSignature===signature};
  }
  function clearState(){state=null;confirmedScope='';confirmedSignature='';}
  function listen(name,fn){root.addEventListener(name,fn);listeners.push([name,fn]);}
  function hideTooltip(){document.getElementById('stationInteractionTooltip')?.remove();}
  function removeWorld(){worldVersion++;hideTooltip();for(const node of hotspots.values())node.remove();hotspots.clear();}
  function showTooltip(event,target,node){
    hideTooltip();if(terminal||!node.isConnected||!context().displayEligible||event.pointerType==='touch')return;
    const container=options.container;if(!container)return;
    const hint=make('div','titleClass station-interaction-tooltip',target.label);hint.id='stationInteractionTooltip';hint.setAttribute('role','tooltip');container.append(hint);
    let x=target.x+25,y=target.y-24;
    if(Number.isFinite(event.clientX)&&Number.isFinite(event.clientY)){const rect=container.getBoundingClientRect();if(rect.width&&rect.height){x=(event.clientX-rect.left)*container.offsetWidth/rect.width-10;y=(event.clientY-rect.top)*container.offsetHeight/rect.height-30;}}
    hint.style.left=Math.max(3,Math.min(x,(container.clientWidth||1024)-(hint.offsetWidth||110)-3))+'px';hint.style.top=Math.max(0,y)+'px';
  }
  function ensureWorld(){
    if(terminal||!initialized||!options.container||!context().displayEligible){removeWorld();return;}
    const wetland=context().scene==='7';
    for(const target of wetland?[BOTTLE[0]]:TARGETS){
      if(hotspots.get(target.id)?.isConnected)continue;
      const node=make('button','scene-hotspot station-interaction-hotspot station-interaction-'+target.action);
      node.type='button';node.dataset.targetId=target.id;node.setAttribute('aria-label',target.label);
      node.style.left=(wetland?896:target.x+25)+'px';node.style.top=(wetland?421:target.y+65)+'px';
      const img=make('img','station-interaction-world-art');img.src=target.art;img.alt='';img.draggable=false;node.append(img);
      const serial=worldVersion,room=context().key;
      for(const name of ['pointerdown','pointerup','dblclick'])node.addEventListener(name,event=>event.stopPropagation());
      node.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(!terminal&&serial===worldVersion&&room===context().key&&context().displayEligible&&hotspots.get(target.id)===node&&node.isConnected)open(target);});
      node.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape')hideTooltip();});
      for(const name of ['pointerenter','pointermove','focus'])node.addEventListener(name,event=>showTooltip(event,target,node));
      for(const name of ['pointerleave','blur'])node.addEventListener(name,hideTooltip);
      hotspots.set(target.id,node);options.container.append(node);
    }
  }
  function cancelOperation(){
    const task=operation;operation=null;if(!task)return;
    task.controller?.abort();if(task.walking)task.walkHandle?.cancel?.();task.cancelWalk?.();root.clearTimeout(task.walkTimer);
  }
  function close({restoreFocus=true}={}){
    shown=false;uiVersion++;readVersion++;loading=false;readController?.abort();readController=null;cancelOperation();root.clearInterval(timer);timer=null;hideTooltip();layer?.remove();layer=null;panel=null;selected=null;notice='';
    const focus=returnFocus;returnFocus=null;if(restoreFocus&&context().displayEligible&&focus?.isConnected)focus.focus?.({preventScroll:true});
  }
  function reconcile(){
    if(terminal)return;const c=context(),own=ownedAdoption;
    // Only this operation's already-validated response may rebase the stale
    // API snapshot. An unrelated profile event invalidates all pending work.
    if(own&&operation===own.task&&profile()===own.profile&&c.signature===own.expectedSignature&&knownScope===c.key&&observedSignature===own.fromSignature&&own.task.scopeVersion===scopeVersion&&own.task.uiVersion===uiVersion&&shown&&panel?.isConnected&&c.displayEligible){observedSignature=c.signature;confirmedSignature=c.signature;}
    if(c.key!==knownScope||c.signature!==observedSignature){knownScope=c.key;observedSignature=c.signature;scopeVersion++;close({restoreFocus:false});clearState();tickets.clear();removeWorld();}
    if(!c.displayEligible){close({restoreFocus:false});clearState();removeWorld();return;}
    ensureWorld();if(shown&&!operation&&!loading&&!ownedAdoption)render();
  }
  function end(){terminal=true;close({restoreFocus:false});clearState();tickets.clear();removeWorld();listeners.splice(0).forEach(([name,fn])=>root.removeEventListener(name,fn));initialized=false;}
  function init(next={}){
    if(terminal)return root.BoxStationInteractions;
    const container=next.container||options.container||document.getElementById('mapContainer');
    if(options.container&&container!==options.container){close({restoreFocus:false});removeWorld();clearState();}
    const first=!initialized;options={container};if(first){initialized=true;listen('box:profile',reconcile);listen('box:scenechanged',()=>{scopeVersion++;close({restoreFocus:false});clearState();removeWorld();reconcile();if(context().displayEligible)refresh({background:true});});listen('box:logout',end);listen('pagehide',end);listen('blur',hideTooltip);}
    reconcile();const p=profile();if(first&&context().displayEligible&&(p.scene!==context().scene||String(p.visitOwner||p.account)!==p.account))refresh({background:true});return root.BoxStationInteractions;
  }
  function validRead(task){return !terminal&&(task.background||shown&&panel?.isConnected)&&task.readVersion===readVersion&&task.uiVersion===uiVersion&&task.scopeVersion===scopeVersion&&task.scope===context().key&&task.signature===context().signature&&context().displayEligible;}
  function validTask(task){return !terminal&&shown&&operation===task&&panel?.isConnected&&task.uiVersion===uiVersion&&task.scopeVersion===scopeVersion&&task.scope===context().key&&context().eligible&&selected?.id===task.target.id;}
  function validated(data,scope){
    const p=data?.profile,s=data?.station,r=s?.rules,current=profile();
    const targets=scope.scene==='7'?BOTTLE:TARGETS,version=scope.scene==='7'?BOTTLE_VERSION:VERSION;
    if(!p||p.account!==scope.account||p.server!==scope.server||p.scene!==scope.scene||String(p.visitOwner||p.account)!==scope.owner||!integer(p.revision)||!integer(current?.revision)||p.revision<current.revision||s?.owner?.account!==scope.account||!integer(data.serverTime)||!integer(s.revision)||!integer(s.dailyUsed)||s.dailyUsed>20||!integer(s.dayResetsAt)||s.dayResetsAt<=data.serverTime||r?.version!==version||r.source!==version||r.scene!==scope.scene||r.quantity!==1||r.cooldownMs!==60000||r.maxPerDay!==20||r.radius!==64||r.maxItems!==10000||r.dayTimeZone!=='UTC'||r.coordinateSystem!=='avatar-top-left'||r.economicReward!==false||!Array.isArray(s.targets)||s.targets.length!==targets.length)throw Error('物件资料尚未确认，请重新读取');
    function check(expected,rows){
      if(!Array.isArray(rows)||rows.length!==expected.length)throw Error('物件动作尚未确认，请重新读取');
      for(const target of expected){
        const row=rows.find(item=>item.id===target.id);
        if(!row||row.parentId!==target.parentId||row.action!==target.action||
           row.material?.id!==target.materialId||row.material.name!==target.materialName||row.material.quantity!==1||
           row.position?.x!==target.x||row.position.y!==target.y||row.radius!==64||!integer(row.cooldownUntil)||
           typeof row.available!=='boolean'||!reasons.has(row.unavailableReason))throw Error('物件资料尚未确认，请重新读取');
        if(scope.scene==='1'&&!target.parentId)check(extraActions.filter(o=>o.parentId===target.id),row.choices);
      }
    }
    check(targets,s.targets);
    if(state&&s.revision<state.revision)throw Error('物件资料版本已更新，请重新读取');return s;
  }
  function adoptState(data){state=data.station;stateTime=data.serverTime;stateReceived=Date.now();confirmedScope=context().key;confirmedSignature=context().signature;}
  async function refresh({keepNotice=false,background=false}={}){
    if(!shown&&!background||operation||terminal||!context().displayEligible)return false;
    readController?.abort();const controller=new AbortController(),room=context(),task={readVersion:++readVersion,uiVersion,scopeVersion,scope:room.key,signature:room.signature,background};readController=controller;loading=true;if(!keepNotice)notice='';render();
    try{const data=await root.BoxAPI.request(PATH,{adoptProfile:false,signal:controller.signal});if(!validRead(task))return false;validated(data,room);adoptState(data);return true;}
    catch(error){if(validRead(task))notice=String(error?.message||'暂时无法读取物件，请重试');return false;}
    finally{if(validRead(task)){loading=false;readController=null;render();}}
  }
  function open(target){
    reconcile();if(terminal||!context().displayEligible||!options.container)return;
    root.BoxGame?.closePanels?.();close({restoreFocus:false});shown=true;selected=target;notice='';returnFocus=document.activeElement;
    layer=make('div','station-interactions-layer');layer.id='stationInteractionsLayer';panel=make('section','station-interaction-panel');panel.tabIndex=-1;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',target.label);layer.append(panel);
    for(const name of ['pointerdown','pointerup','click','dblclick','wheel'])layer.addEventListener(name,event=>event.stopPropagation());layer.addEventListener('keydown',onKey);options.container.append(layer);render();panel.focus({preventScroll:true});
    timer=root.setInterval(()=>{if(shown&&!operation&&!loading){if(state&&now()>=state.dayResetsAt)refresh({keepNotice:true});else render();}},1000);refresh();
  }
  function now(){return stateTime+Math.max(0,Date.now()-stateReceived);}
  function ticketKey(target){return context().key+'|'+target.id;}
  function statusFor(target){
    const root=state?.targets.find(row=>row.id===(target.parentId||target.id));
    return target.parentId?root?.choices.find(row=>row.id===target.id):root;
  }
  function blocked(target){
    if(!state||!context().eligible)return '正在读取物件资料';if(tickets.has(ticketKey(target)))return '';
    const row=statusFor(target);if(!row)return '物件资料尚未确认';
    if(row.unavailableReason==='inventory')return '背包资料暂时不可用';if(row.unavailableReason==='inventory-full')return '道具背包已满';
    if(state.dailyUsed>=state.rules.maxPerDay)return '今天的互动次数已用完';const seconds=Math.ceil((row.cooldownUntil-now())/1000);return seconds>0?'还需等待 '+seconds+' 秒':'';
  }
  function walk(task){return new Promise(resolve=>{
    let settled=false;const finish=value=>{if(settled)return;settled=true;task.walking=false;task.cancelWalk=null;root.clearTimeout(task.walkTimer);resolve(value);};task.walking=true;task.cancelWalk=()=>finish(false);
    task.walkTimer=root.setTimeout(()=>{if(task.walking)task.walkHandle?.cancel?.();finish(false);},45000);
    try{const handle=root.BoxGame.moveTo(task.target.x,task.target.y,false,{onArrival:()=>finish(validTask(task))});if(task.walking)task.walkHandle=handle;}catch(error){finish(false);}
  });}
  async function act(){
    if(terminal||!shown||operation||loading||!selected||blocked(selected)||!context().eligible)return;
    const room=context(),target=selected,task={target,scope:room.key,scopeVersion,uiVersion,phase:'walking',controller:new AbortController()};operation=task;notice='正在走到'+target.label+'旁边…';render();
    try{
      if(typeof root.BoxGame?.moveTo!=='function'||!await walk(task)){if(validTask(task))throw Error('还没有走到物件旁边，请重试');return;}
      if(!validTask(task))return;task.phase='confirming';notice='正在确认到达位置…';render();
      if(await root.BoxOnline?.flushMovement?.({wait:true})!==true){if(validTask(task))throw Error('位置尚未保存，请连接后重试');return;}
      if(!validTask(task))return;
      const key=task.scope+'|'+target.id;let requestId=tickets.get(key);if(!requestId){requestId=root.crypto?.randomUUID?.();if(!uuid(requestId))throw Error('无法生成互动编号，请重新打开游戏');tickets.set(key,requestId);}task.requestId=requestId;task.ticketKey=key;task.phase='sending';notice='正在'+target.actionLabel+'…';render();
      const data=await root.BoxAPI.request(PATH,{method:'POST',body:{targetId:target.id,action:target.action,requestId,version:state.rules.version},adoptProfile:false,signal:task.controller.signal});if(!validTask(task))return;
      validated(data,room);const receipt=data.receipt;
      if(!receipt||typeof receipt.id!=='string'||!receipt.id.startsWith('station-interaction:')||!uuid(receipt.id.slice('station-interaction:'.length))||receipt.requestId!==requestId||receipt.targetId!==target.id||receipt.action!==target.action||receipt.material?.id!==target.materialId||receipt.material.name!==target.materialName||receipt.material.quantity!==1||!integer(receipt.createdAt)||receipt.createdAt>data.serverTime||typeof data.replayed!=='boolean'||typeof data.changed!=='boolean'||receipt.mission?.changed!==data.changed||typeof root.BoxAPI.adopt!=='function')throw Error('互动回执尚未确认，请重试核对');
      // The server commits the material and typed task together. Never infer a
      // task point or change an inventory row on the client, including retries.
      ownedAdoption={task,profile:data.profile,fromSignature:context().signature,expectedSignature:JSON.stringify([room.account,room.server,room.scene,room.account])};try{root.BoxAPI.adopt(data.profile);}finally{ownedAdoption=null;}if(!validTask(task))return;
      adoptState(data);tickets.delete(key);notice=(data.replayed?'已确认：':'获得 ')+target.materialName+' ×1，已收入公民材料。';
    }catch(error){
      if(validTask(task)){if(task.ticketKey&&Number.isInteger(error?.status)&&error.status>=400&&error.status<500){tickets.delete(task.ticketKey);task.refreshAfter=true;}notice=String(error?.message||'互动结果尚未确认，请重试核对');if(task.requestId&&!error?.status)notice+='；可用同一编号重试确认。';}
    }finally{if(validTask(task)){operation=null;render();if(task.refreshAfter)refresh({keepNotice:true});}}
  }
  function control(cls,label,fn,text=label){
    const node=make('button',cls,text),room=context().key,serial=renderVersion,version=uiVersion,identity=scopeVersion,section=panel;node.type='button';node.setAttribute('aria-label',label);
    node.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(!terminal&&shown&&panel===section&&section.contains(node)&&serial===renderVersion&&version===uiVersion&&identity===scopeVersion&&room===context().key&&context().displayEligible&&!node.disabled)fn();});return node;
  }
  function render(){
    if(!shown||!panel||!selected)return;const focused=document.activeElement?.getAttribute?.('aria-label');renderVersion++;panel.replaceChildren();panel.setAttribute('aria-busy',String(Boolean(operation||loading)));
    const wetland=context().scene==='7';
    panel.append(control('station-interaction-close',wetland?'关闭漂流瓶':'关闭车站物件',close,''),make('h2','station-interaction-title',selected.label));
    const img=make('img','station-interaction-panel-art');img.src=selected.art;img.alt='';img.draggable=false;panel.append(img);
    const objectId=selected.parentId||selected.id;
    const menu=wetland?BOTTLE:[...TARGETS.filter(o=>o.id===objectId),...extraActions.filter(o=>o.parentId===objectId)];
    panel.classList.add(wetland?'station-bottle-panel':'station-action-panel');
    const choices=make('div','station-bottle-choices');
    for(const option of menu){
      const verb=option.verb||option.actionLabel;
      const choose=control('station-bottle-choice station-action-choice','选择'+verb,()=>{
        selected=option;notice='';render();
      },verb);
      choose.append(make('span','station-bottle-material',option.materialName));
      choose.setAttribute('aria-pressed',String(selected===option));choose.disabled=Boolean(operation||loading);
      choices.append(choose);
    }
    panel.append(choices);
    const row=statusFor(selected),remaining=row?Math.max(0,Math.ceil((row.cooldownUntil-now())/1000)):0;
    const caption=wetland?'今日互动（含车站）':'今日互动 ';
    const status=make('p','station-interaction-status',state?caption+state.dailyUsed+' / '+state.rules.maxPerDay+(remaining?' · '+(selected.verb||selected.actionLabel)+'还需等待 '+remaining+' 秒':''):'正在读取物件资料…');status.setAttribute('aria-live','polite');panel.append(status);
    const message=make('p','station-interaction-notice',notice||blocked(selected)||(wetland?'走到岸边，可以得到'+selected.materialName+' ×1。':'走近后获得'+selected.materialName+' ×1，不扣盒币。'));message.setAttribute('role','status');panel.append(message);
    const retry=tickets.has(ticketKey(selected)),action=control('station-interaction-action',selected.actionLabel,act,operation?(operation.phase==='walking'?'正在走过去…':operation.phase==='confirming'?'正在确认位置…':'正在互动…'):retry?'重试确认结果':selected.actionLabel);action.disabled=Boolean(operation||loading||blocked(selected));panel.append(action);
    const reload=control('station-interaction-refresh',wetland?'重新读取漂流瓶':'重新读取车站物件',refresh,'重新读取');reload.disabled=Boolean(operation||loading);panel.append(reload);
    [...panel.querySelectorAll('button')].find(node=>!node.disabled&&node.getAttribute('aria-label')===focused)?.focus({preventScroll:true});
  }
  function onKey(event){
    event.stopPropagation();if(event.key==='Escape'){event.preventDefault();close();return;}
    if(event.key==='Tab'){const controls=[...panel.querySelectorAll('button:not(:disabled)')],first=controls[0],last=controls.at(-1);if(event.shiftKey&&(document.activeElement===panel||document.activeElement===first)){event.preventDefault();last?.focus({preventScroll:true});}else if(!event.shiftKey&&(document.activeElement===panel||document.activeElement===last)){event.preventDefault();first?.focus({preventScroll:true});}}
  }
  // A mission link opens the same world object, not its movement or claim.
  function openStation(id){
    const target=TARGETS.find(item=>item.id===id),room=context();
    if(!target||terminal||!initialized||operation||room.scene!=='1'||!room.displayEligible||
       !hotspots.get(id)?.isConnected)return false;
    open(target);return shown;
  }
  root.BoxStationInteractions={init,close,supports,openStation,get visible(){return shown;}};
})(window);
