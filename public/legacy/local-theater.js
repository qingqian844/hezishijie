/* Recorded book/role UI; surviving act manifests inform a reconstructed stage.
 * Only authenticated server-owned theater receipts can advance mission1002. */
(function(root){
  'use strict';
  let catalog=null,state=null,profile={},layer=null,panel=null,mode='library',selectedStory='',selectedRole='',open=false,busy=false,version=0,readTask=null,catalogTask=null,initialized=false,returnFocus=null,timer=null,clockAt=0,clockTick=0,notice='',noticeError=false;
  let actorPosition={x:660,y:415},seenRoles=new Set(),draft='',stageMessage='',stageMessageId='',quickOpen=false;
  let closePanels=null,stop=null,lastPoll=0,composing=false,pendingRender=false;
  const stageAvatars=new Map();let stageAvatarKeys=new Set(),previewAvatars=[],avatarReady=false,avatarTask=null,stageSpiritSheet=null;
  // The recorded invitation button survives; this authenticated contract is local,
  // rather than a recovered juchangMsg/theaterSimulater window or protocol.
  let invitationGeneration=0,invitationRender=0,invitationTimer=null,invitationRead=null,invitationLive=false,invitationContext=null;
  let invitationState={incoming:[],outgoing:[],revision:-1},invitationClock=0,invitationTick=0,invitationBadge=null,invitationLayer=null,invitationPanel=null,invitationFocus=null;
  let invitationView='incoming',invitationCompose=null,invitationFriends=null,invitationFriendsBusy=false,invitationError='',invitationMessage='',invitationPending=null,invitationNavigation=null;
  const invitationAttempts=new Map(),eventListeners=[];let invitationSequence=0,theaterMembershipEpoch=0;
  let observedCarryover=null,observedCarryoverTimer=null;
  // The saved preparation frame has no known duration/trigger. This is only
  // local POST-wait feedback; successful playback keeps the shared server clock.
  let startPreparation=null,actionTask=null;
  let choice=null;
  const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text);return el;};
  const button=(cls,label,fn,text)=>{const el=make('button',cls,text);el.type='button';el.setAttribute('aria-label',label);el.addEventListener('click',fn);return el;};
  function screenButton(cls,label,fn,text){
    const el=button(cls,label,()=>{
      if(open&&panel&&el.parentNode===panel&&!panel.inert&&!el.disabled)fn();
    },text);
    return el;
  }
  const ownIdentity=()=>String(root.BoxAPI?.getProfile?.()?.account||profile.account||'');
  const story=id=>catalog?.stories?.find(s=>s.id===id),serverTime=()=>clockAt+Math.max(0,performance.now()-clockTick);
  const realAccount=value=>typeof value==='string'&&/^[1-9]\d{6}$/.test(value);
  const invitationNow=()=>invitationClock?invitationClock+Math.max(0,performance.now()-invitationTick):Date.now();
  function invitationScope(){const p=root.BoxAPI?.getProfile?.()||profile;return {account:String(p.account||''),server:p.server,scene:String(p.scene||''),owner:String(p.visitOwner||''),visibleScene:String(root.BoxScenes?.current||p.scene||'')};}
  const sameInvitationScope=(a,b)=>!!a&&!!b&&['account','server','scene','owner','visibleScene'].every(key=>a[key]===b[key]);
  function invitationTargetMatches(row,p=root.BoxAPI?.getProfile?.()||profile){return p.account===row.recipient.account&&p.server===row.server&&p.scene==='home'&&String(p.visitOwner||p.account)===row.owner.account;}
  function ownedInvitationTransition(){const job=invitationNavigation||invitationPending;if(job?.action!=='accept'||job.generation!==invitationGeneration||!invitationTargetMatches(job.row))return false;const visible=invitationScope().visibleScene;return visible===job.scope.visibleScene||!!job.committing&&visible==='home';}
  function validInvitationJob(job){if(!invitationLive||job.generation!==invitationGeneration||job.scope.account!==ownIdentity())return false;return sameInvitationScope(job.scope,invitationScope())||job.action==='accept'&&ownedInvitationTransition();}
  function invitationNonce(key){if(!invitationAttempts.has(key)){const value=root.crypto?.randomUUID?.()||'theater-'+Date.now().toString(36)+'-'+(++invitationSequence).toString(36);invitationAttempts.set(key,value);}return invitationAttempts.get(key);}
  function invitationButton(cls,label,fn,text=label){const token=invitationRender,generation=invitationGeneration,scope=invitationScope(),el=button(cls,label,()=>{if(el.disabled||!invitationLayer||token!==invitationRender||generation!==invitationGeneration||!sameInvitationScope(scope,invitationScope())||!invitationPanel?.contains(el))return;fn();},text);return el;}
  function closeInvitationPanel(invalidate=true){
    if(invalidate){invitationGeneration++;invitationRead?.controller?.abort();invitationRead=null;invitationPending=null;invitationNavigation=null;}
    invitationRender++;invitationLayer?.remove();invitationLayer=null;invitationPanel=null;invitationCompose=null;invitationFriends=null;invitationFriendsBusy=false;invitationError='';invitationMessage='';
    if(invitationFocus?.isConnected)invitationFocus.focus?.();invitationFocus=null;
  }
  function stopInvitations(){invitationLive=false;root.clearTimeout?.(invitationTimer);invitationTimer=null;closeInvitationPanel();invitationBadge?.remove();invitationBadge=null;invitationState={incoming:[],outgoing:[],revision:-1};invitationAttempts.clear();invitationContext=null;}
  function scheduleInvitations(){root.clearTimeout?.(invitationTimer);invitationTimer=null;if(!invitationLive||typeof root.setTimeout!=='function')return;invitationTimer=root.setTimeout(()=>{invitationTimer=null;paintInvitationBadge();renderInvitations();refreshInvitations(true).finally(scheduleInvitations);},4000);}
  function startInvitations(){if(!realAccount(ownIdentity())||!root.BoxAPI?.request)return;if(!invitationLive){invitationLive=true;invitationContext=invitationScope();scheduleInvitations();}}
  function invitationItem(value,folder,who){
    const person=p=>p&&realAccount(p.account)&&typeof p.name==='string'&&p.name.trim()&&p.name.length<=40;
    if(!value||typeof value.id!=='string'||!/^theater-invite:[a-f0-9-]{36}$/.test(value.id)||![value.sender,value.recipient,value.owner].every(person)||value.sender.account===value.recipient.account||value[folder==='incoming'?'recipient':'sender'].account!==who||!Number.isInteger(value.server)||value.server<1||value.server>120||!['pending','accepted','rejected','cancelled','expired','invalidated'].includes(value.status)||!Number.isSafeInteger(value.createdAt)||value.createdAt<0||!Number.isSafeInteger(value.expiresAt)||value.expiresAt-value.createdAt!==60000||['roomId','storyId','storyTitle','roleId','roleName'].some(key=>typeof value[key]!=='string'||!value[key].trim()||value[key].length>120))throw Error('剧场邀请资料无效，请重新读取');return value;
  }
  function applyInvitations(data){
    const box=data?.invitations,who=ownIdentity();if(data?.profile?.account!==who||box?.owner?.account!==who||!Number.isSafeInteger(data.serverTime)||data.serverTime<0||!Number.isSafeInteger(box.revision)||box.revision<0||box.rules?.ttlMs!==60000||box.rules.source!=='local-theater-invite-v1'||!Array.isArray(box.incoming)||!Array.isArray(box.outgoing)||box.incoming.length>200||box.outgoing.length>200)throw Error('剧场邀请资料尚未确认，请重试');
    const incoming=box.incoming.map(row=>invitationItem(row,'incoming',who)),outgoing=box.outgoing.map(row=>invitationItem(row,'outgoing',who));if(box.revision<invitationState.revision)return false;
    invitationState={incoming,outgoing,revision:box.revision};invitationClock=data.serverTime;invitationTick=performance.now();paintInvitationBadge();renderInvitations();return true;
  }
  async function refreshInvitations(silent=false){
    if(!invitationLive||!root.BoxAPI?.request||invitationPending)return null;if(invitationRead)return invitationRead.promise;
    const job={generation:invitationGeneration,scope:invitationScope(),controller:typeof root.AbortController==='function'?new root.AbortController():null,promise:null};invitationRead=job;renderInvitations();
    job.promise=(async()=>{try{const data=await root.BoxAPI.request('/api/theater/invitations',{adoptProfile:false,...(job.controller?{signal:job.controller.signal}:{})});if(!validInvitationJob(job))return null;applyInvitations(data);if(!silent){invitationError='';renderInvitations();}return data;}catch(error){if(validInvitationJob(job)&&invitationPanel&&!silent){invitationError=error.message||'邀请读取失败，请重试';renderInvitations();}return null;}finally{if(invitationRead===job){invitationRead=null;renderInvitations();}}})();return job.promise;
  }
  function paintInvitationBadge(){
    invitationBadge?.remove();invitationBadge=null;if(!invitationLive)return;const count=invitationState.incoming.filter(row=>row.status==='pending'&&row.expiresAt>invitationNow()).length;if(!count)return;
    const who=ownIdentity(),badge=make('aside','theater-invitation-badge');badge.id='theaterInvitationNotice';badge.setAttribute('role','status');badge.append(make('span','',String(count)+'份剧场角色邀请'),button('theater-invitation-button','查看剧场邀请',()=>{if(invitationBadge===badge&&who===ownIdentity())openInvitations();},'查看'));for(const type of ['pointerdown','click'])badge.addEventListener(type,event=>event.stopPropagation());document.body.append(badge);invitationBadge=badge;
  }
  function mountInvitations(){
    if(invitationLayer)return;invitationFocus=document.activeElement;invitationLayer=make('div','theater-invitations-layer');invitationLayer.id='theaterInvitationsLayer';invitationPanel=make('section','theater-invitations-panel');invitationPanel.setAttribute('role','dialog');invitationPanel.setAttribute('aria-modal','true');invitationPanel.setAttribute('aria-label','剧场好友邀请');invitationPanel.tabIndex=-1;invitationLayer.append(invitationPanel);
    for(const type of ['pointerdown','pointerup','click','wheel'])invitationLayer.addEventListener(type,event=>event.stopPropagation());invitationLayer.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape'){event.preventDefault();closeInvitationPanel();}else if(event.key==='Tab'){const controls=[...invitationPanel.querySelectorAll('button:not(:disabled),select:not(:disabled)')],first=controls[0],last=controls.at(-1);if(event.shiftKey&&(document.activeElement===first||document.activeElement===invitationPanel)){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===invitationPanel)){event.preventDefault();first?.focus();}}});document.body.append(invitationLayer);invitationPanel.focus();
  }
  async function openInvitations(){
    if(choice)return false;
    startInvitations();if(!invitationLive)return false;if(!open){closePanels?.();stop?.();}closeInvitationPanel();invitationView='incoming';mountInvitations();renderInvitations();return !!await refreshInvitations();
  }
  function showInvitationComposer(room,role){
    if(!realAccount(ownIdentity())){notify('真实邀请需要登录；也可让伙伴从好友卡拜访小家后选择角色。');return;}
    if(!open||state?.room?.id!==room.id||room.phase!=='lobby'||!room.mine||room.actors.some(actor=>actor.roleId===role.id))return;startInvitations();closeInvitationPanel();invitationView='compose';invitationCompose={roomId:room.id,roleId:role.id,roleName:role.name,storyTitle:story(room.storyId)?.title||'',target:''};mountInvitations();renderInvitations();loadInvitationFriends();
  }
  async function loadInvitationFriends(){
    if(!invitationPanel||!invitationCompose||invitationFriendsBusy)return;invitationFriendsBusy=true;invitationError='';const job={generation:invitationGeneration,scope:invitationScope(),compose:invitationCompose};renderInvitations();
    try{const data=await root.BoxAPI.request('/api/friends',{adoptProfile:false});if(!validInvitationJob(job)||invitationCompose!==job.compose)return;const list=data?.friends;if(!Array.isArray(list)||!Array.isArray(data.blocks)||!Number.isSafeInteger(data.revision))throw Error('好友名单尚未确认，请重试');const blocked=new Set(data.blocks.map(row=>row.account)),seen=new Set();invitationFriends=list.filter(row=>realAccount(row?.account)&&row.account!==ownIdentity()&&!blocked.has(row.account)&&typeof row.name==='string'&&row.name.trim()&&row.name.length<=40&&!seen.has(row.account)&&!!seen.add(row.account));}
    catch(error){if(validInvitationJob(job)&&invitationCompose===job.compose)invitationError=error.message||'好友名单读取失败，请重试';}finally{if(validInvitationJob(job)&&invitationCompose===job.compose){invitationFriendsBusy=false;renderInvitations();}}
  }
  function renderInvitations(){
    if(!invitationPanel)return;const focused=document.activeElement?.getAttribute?.('aria-label');invitationRender++;invitationPanel.replaceChildren();invitationPanel.append(make('h2','','剧场好友邀请'),invitationButton('theater-invitation-close','关闭剧场邀请',()=>closeInvitationPanel(),'关闭'));
    const tabs=make('div','theater-invitation-tabs');for(const [view,label] of [['incoming','收到邀请'],['outgoing','已发邀请']]){const control=invitationButton('theater-invitation-button',label,()=>{invitationView=view;invitationError='';renderInvitations();refreshInvitations();},label);control.disabled=!!invitationPending;control.setAttribute('aria-pressed',String(invitationView===view));tabs.append(control);}invitationPanel.append(tabs);
    if(invitationView==='compose'&&invitationCompose){
      const form=invitationCompose;invitationPanel.append(make('p','',form.storyTitle+' · 邀请伙伴扮演'+form.roleName));
      if(invitationFriendsBusy)invitationPanel.append(make('p','theater-invitation-status','正在读取真实好友…'));
      else if(invitationFriends===null)invitationPanel.append(invitationButton('theater-invitation-button','重新读取邀请好友',loadInvitationFriends,'重试读取好友'));
      else if(!invitationFriends.length)invitationPanel.append(make('p','theater-invitation-status','还没有可邀请的好友。先添加好友并等待同意。'));
      else{const field=make('select','theater-invitation-friends'),placeholder=make('option','','请选择好友');placeholder.value='';field.append(placeholder);for(const friend of invitationFriends){const option=make('option','',friend.name+'（'+friend.account+'）');option.value=friend.account;field.append(option);}field.value=form.target;field.setAttribute('aria-label','邀请的真实好友');field.disabled=!!invitationPending;const token=invitationRender;field.addEventListener('change',()=>{if(token!==invitationRender||invitationCompose!==form||!invitationPanel?.contains(field))return;form.target=field.value;renderInvitations();});invitationPanel.append(field);const send=invitationButton('theater-invitation-button','发送角色邀请',()=>sendInvitation('invite'),'发送邀请');send.disabled=!!invitationPending||!form.target;invitationPanel.append(send);}
    }else{
      const rows=invitationState[invitationView]||[],list=make('div','theater-invitation-list');if(!rows.length)list.append(make('p','theater-invitation-status','暂无'+(invitationView==='outgoing'?'已发':'收到的')+'邀请。'));
      const statuses={accepted:'已接受',rejected:'已拒绝',cancelled:'已撤销',expired:'已过期',invalidated:'已失效',pending:'等待回应'};
      for(const row of rows){const item=make('article','theater-invitation-item'),expired=row.status==='pending'&&row.expiresAt<=invitationNow(),peer=invitationView==='incoming'?row.sender:row.recipient;item.dataset.invitation=row.id;item.append(make('strong','',peer.name+' · '+row.storyTitle),make('p','',row.roleName+'，'+row.owner.name+'的小家 · '+row.server+'服'),make('span','theater-invitation-status',expired?'已过期':statuses[row.status]));
        if(row.status==='pending'&&!expired){if(invitationView==='incoming'){const accept=invitationButton('theater-invitation-button','接受'+row.roleName+'邀请并前往院子',()=>sendInvitation('accept',row),'接受并前往院子');accept.disabled=!!invitationPending||Number(invitationScope().server)!==row.server;item.append(accept);if(Number(invitationScope().server)!==row.server)item.append(make('p','theater-invitation-status','请先手动进入'+row.server+'服，再接受邀请。'));const reject=invitationButton('theater-invitation-button','拒绝'+row.roleName+'邀请',()=>sendInvitation('reject',row),'拒绝');reject.disabled=!!invitationPending;item.append(reject);}else{const cancel=invitationButton('theater-invitation-button','撤销'+row.roleName+'邀请',()=>sendInvitation('cancel',row),'撤销');cancel.disabled=!!invitationPending;item.append(cancel);}}list.append(item);
        if(invitationView==='incoming'&&row.status==='accepted'&&invitationTargetMatches(row)){const retry=invitationButton('theater-invitation-button','重试进入已接受的'+row.roleName+'角色',()=>sendInvitation('accept',row),'重试进入已接受角色');retry.disabled=!!invitationPending;item.append(retry);}
      }invitationPanel.append(list,invitationButton('theater-invitation-button','重新读取剧场邀请',()=>refreshInvitations(),'重新读取'));
    }
    if(invitationPending)invitationPanel.append(make('p','theater-invitation-status','正在确认邀请，请稍候…'));else if(invitationRead)invitationPanel.append(make('p','theater-invitation-status','正在读取邀请…'));if(invitationError){const error=make('p','theater-invitation-error',invitationError);error.setAttribute('role','alert');invitationPanel.append(error);}if(invitationMessage){const message=make('p','theater-invitation-status',invitationMessage);message.setAttribute('role','status');invitationPanel.append(message);}invitationPanel.append(make('small','theater-invitation-source','邀请不预留角色，接受时确认角色仍空闲并允许拜访院子。'));if(focused)[...invitationPanel.querySelectorAll('button:not(:disabled),select:not(:disabled)')].find(el=>el.getAttribute('aria-label')===focused)?.focus();
  }
  function acceptedInvitationRoom(data,row){const room=data?.theater?.room;return data.theater?.owner?.account===ownIdentity()&&room?.id===row.roomId&&room.server===row.server&&room.owner?.account===row.owner.account&&room.storyId===row.storyId&&room.phase==='lobby'&&room.mine?.account===ownIdentity()&&room.mine.roleId===row.roleId&&invitationTargetMatches(row,data.profile)&&Number.isFinite(data.profile.x)&&Number.isFinite(data.profile.y)&&Number.isInteger(data.profile.direction);}
  async function navigateInvitation(job,data){
    if(!acceptedInvitationRoom(data,job.row)){invitationMessage='邀请已处理；当前已离场、开演或更换房间，请查看最新状态。';return false;}
    const current=root.BoxAPI?.getProfile?.();if(Number.isInteger(current?.revision)&&Number(data.profile.revision)<current.revision&&!invitationTargetMatches(job.row,current)){invitationError='位置已经更新，请重新读取邀请。';return false;}
    invitationNavigation=job;job.committing=false;hide();closeInvitationPanel(false);adopt(data.profile);if(!validInvitationJob(job)||!invitationTargetMatches(job.row))return false;
    const beforeCommit=()=>{if(!validInvitationJob(job)||!invitationTargetMatches(job.row))return false;const ready=root.BoxSocial?.adoptInvitationHost?.(job.row.owner,{account:job.scope.account,server:job.row.server})===true;if(ready)job.committing=true;return ready;};
    let ready=false;const onReady=()=>{if(!validInvitationJob(job)||!invitationTargetMatches(job.row)||invitationScope().visibleScene!=='home')return;ready=true;};
    const scenes=root.BoxScenes;let entered=false;try{if(typeof scenes?.navigate==='function'){let navigation;job.preparing=true;try{navigation=scenes.navigate('home',{beforeCommit,onReady});}finally{job.preparing=false;}entered=await navigation;}else if(typeof scenes?.load==='function'&&beforeCommit()){entered=scenes.load('home')!==false;if(entered)onReady();}}catch{entered=false;}
    if(!entered||!ready||!validInvitationJob(job)){if(validInvitationJob(job)){mountInvitations();invitationView='incoming';invitationError='邀请已接受，场景尚未打开；可重试进入已接受角色。';renderInvitations();}return false;}const p=root.BoxAPI?.getProfile?.()||profile;root.BoxGame?.moveTo?.(p.x,p.y,true,{exit:true});root.BoxGame?.face?.(p.direction);invitationNavigation=null;invitationPending=null;invitationContext=invitationScope();state=null;await show();return true;
  }
  async function sendInvitation(actionName,row=null){
    if(invitationPending||!invitationLayer)return null;let body,key;if(actionName==='invite'){const form=invitationCompose;if(!form||state?.room?.id!==form.roomId||state.room.phase!=='lobby'||state.room.actors.some(member=>member.roleId===form.roleId)||!invitationFriends?.some(friend=>friend.account===form.target)){invitationError='角色或好友状态已经改变，请重新选择。';renderInvitations();return null;}body={action:'invite',roomId:form.roomId,roleId:form.roleId,target:form.target};key=JSON.stringify(body);}else{const folder=actionName==='cancel'?'outgoing':'incoming',current=invitationState[folder].find(item=>item.id===row?.id),retry=actionName==='accept'&&current?.status==='accepted'&&invitationTargetMatches(current);if(!current||!retry&&(current.status!=='pending'||current.expiresAt<=invitationNow())||actionName==='accept'&&invitationScope().server!==current.server)return null;row=current;body={action:actionName,invitationId:row.id};key=JSON.stringify(body);}
    const job={action:actionName,row,scope:invitationScope(),generation:invitationGeneration,key,membershipEpoch:actionName==='accept'?++theaterMembershipEpoch:theaterMembershipEpoch};body.requestId=invitationNonce(key);invitationPending=job;invitationError='';invitationMessage='';renderInvitations();
    try{const data=await root.BoxAPI.request('/api/theater/invitations',{method:'POST',body,adoptProfile:false});if(!validInvitationJob(job)){if(actionName==='accept'&&job.membershipEpoch===theaterMembershipEpoch&&!invitationPending&&!invitationNavigation&&ownIdentity()===job.scope.account&&invitationTargetMatches(job.row)&&data.theater?.room?.id===job.row.roomId&&data.theater.room.mine?.account===job.scope.account&&data.theater.room.mine.roleId===job.row.roleId&&(!open||state?.room?.id!==data.theater.room.id))detachRoom(data.theater.room);return null;}const confirmed=invitationItem(data.invitation,['invite','cancel'].includes(actionName)?'outgoing':'incoming',ownIdentity());if(data.requestId!==body.requestId||typeof data.receiptId!=='string'||!/^theater-invite-receipt:[a-f0-9-]{36}$/.test(data.receiptId)||actionName!=='invite'&&confirmed.id!==row.id||actionName==='invite'&&(confirmed.roomId!==body.roomId||confirmed.roleId!==body.roleId||confirmed.recipient.account!==body.target)||actionName!=='invite'&&confirmed.status!==({accept:'accepted',reject:'rejected',cancel:'cancelled'})[actionName])throw Error('邀请回执尚未确认，请重试');applyInvitations(data);let entered=true;if(actionName==='accept')entered=await navigateInvitation(job,data);else{invitationMessage=data.message||'邀请操作已确认';if(actionName==='invite'){invitationView='outgoing';invitationCompose=null;}}if(entered)invitationAttempts.delete(key);return data;}
    catch(error){if(validInvitationJob(job)){invitationError=error.message||'邀请操作失败，请重试';invitationMessage='';}return null;}
    finally{if(invitationPending===job)invitationPending=null;if(invitationNavigation===job)invitationNavigation=null;renderInvitations();scheduleInvitations();}
  }
  function adopt(value){if(value?.account===ownIdentity())profile=root.BoxAPI?.adopt?.(value)||root.BoxAPI?.getProfile?.()||value;}
  function accept(data,poll=false){
    adopt(data.profile);
    if(data.theater?.owner?.account!==ownIdentity())return;
    const previous=state?.room;
    state=data.theater;
    clockAt=Number(data.serverTime)||Date.now();clockTick=performance.now();lastPoll=clockTick;
    if(state.active){
      selectedStory=state.active.storyId;selectedRole=state.active.roleId;mode='stage';
    }else if(state.room?.mine){
      if(poll&&!busy&&mode==='lobby'&&state.room.phase==='lobby'&&previous?.mine&&
        panel?.querySelector('.theater-lobby-cards')&&castingKey(previous)===castingKey(state.room))return;
      selectedStory=state.room.storyId;selectedRole=state.room.mine.roleId;
      mode=state.room.phase==='lobby'?'lobby':'stage';
    }else if(previous?.mine&&['lobby','stage'].includes(mode)){
      mode='library';notice='角色已经释放，请重新选择故事参演';
    }else if(state.sharedRules&&!busy&&panel?.querySelector('.theater-roles,.theater-lobby-cards')&&(mode==='book'||mode==='casting')){
      // Polling can resolve between pointerdown and click. Leave the actual
      // controls in place unless this cast or one of its open slots changed.
      if(mode==='book'||castingKey(previous)===castingKey(state.room))return;
      // An empty yard can become a lobby while another player joins it.
      if(choice&&!choice.roomId&&state.room)choice.roomId=state.room.id;
    }
    render();
  }
  function notify(message,error=false){notice=String(message||'');noticeError=error;render();}
  async function loadCatalog(){if(catalog)return catalog;if(!catalogTask)catalogTask=root.BoxAPI.request('/api/theater/catalog',{adoptProfile:false}).then(data=>{if(!Array.isArray(data.stories))throw Error('故事资料暂时无法读取');catalog=data;return data;}).catch(error=>{catalogTask=null;throw error;});return catalogTask;}
  async function refresh(poll=false){
    if(busy||!root.BoxAPI?.request)return null;const token=version,account=ownIdentity();if(readTask?.token===token){
      if(poll!==true)readTask.poll=false;
      return readTask.promise;
    }
    const task={token,poll:poll===true,promise:null};task.promise=(async()=>{try{await loadCatalog();let data;for(let attempt=0;attempt<2;attempt++){
      data=await root.BoxAPI.request('/api/theater',{adoptProfile:false});if(token!==version||account!==ownIdentity())return null;const current=root.BoxAPI?.getProfile?.();if(data.profile?.account===account&&Number(data.profile.revision)<Number(current?.revision)){if(attempt===0)continue;return null;}accept(data,task.poll);return data;
    }}catch(error){if(token===version)notify(error.message||'剧场读取失败',true);return null;}finally{if(readTask===task)readTask=null;}})();readTask=task;return task.promise;
  }
  function currentStartPreparation(job){return startPreparation===job&&open&&mode==='lobby'&&!state?.active&&job.token===version&&sameInvitationScope(job.scope,invitationScope());}
  function clearStartPreparation(job=startPreparation){if(!job||startPreparation!==job)return;root.clearTimeout?.(job.timer);job.node?.remove();startPreparation=null;}
  function paintStartPreparation(){
    const job=startPreparation;if(!job)return;if(!currentStartPreparation(job)){clearStartPreparation(job);return;}if(!job.shown||!panel)return;
    if(!job.node){job.node=make('div','theater-start-preparation');job.node.dataset.theaterPreparation=job.action;job.node.setAttribute('role','status');job.node.setAttribute('aria-live','polite');job.node.append(make('p','theater-start-preparation-copy','剧场正在准备中，请耐心等待一下~'));}
    panel.append(job.node);
  }
  function beginStartPreparation(name,token){
    if(!['start','roomStart'].includes(name)||!open||mode!=='lobby'||state?.active||typeof root.setTimeout!=='function')return null;
    const job={action:name,token,scope:invitationScope(),shown:false,node:null,timer:null};startPreparation=job;
    // Local UX threshold only: a fast acknowledgement never flashes a curtain.
    job.timer=root.setTimeout(()=>{if(!currentStartPreparation(job)){clearStartPreparation(job);return;}job.shown=true;paintStartPreparation();},150);return job;
  }
  async function action(name,body={}){
    if(busy||!root.BoxAPI?.request)return null;busy=true;version++;const token=version,account=ownIdentity(),membershipEpoch=['roomJoin','roomLeave','start','stop'].includes(name)?++theaterMembershipEpoch:theaterMembershipEpoch,preparation=beginStartPreparation(name,token),owner={token,startWait:!!preparation};actionTask=owner;render();
    try{const data=await root.BoxAPI.request('/api/theater/action',{method:'POST',body:{action:name,...body},adoptProfile:false});if(account===ownIdentity())adopt(data.profile);if(token!==version||account!==ownIdentity()){if(!open&&account===ownIdentity()&&membershipEpoch===theaterMembershipEpoch&&!invitationPending&&!invitationNavigation&&data.theater?.room?.mine)detachRoom(data.theater.room);return null;}accept(data);notice=data.message||'';noticeError=false;return data;}
    catch(error){if(token===version){notice=error.message||'演出操作失败，请重试';noticeError=true;}return null;}
    finally{clearStartPreparation(preparation);if(actionTask===owner){actionTask=null;busy=false;if(open){render();if(token!==version)refresh();}}}
  }
  function rolePortrait(role,cls='theater-role-art'){const el=make('span',cls);el.setAttribute('aria-hidden','true');const index=role.artIndex;el.style.backgroundPosition=(index%5*25)+'% '+(Math.floor(index/5)*100)+'%';return el;}
  // In the recordings the vacant red, wolf and grandmother cards show only headwear.
  function vacantRolePortrait(role){
    const urls={'10219':'/legacy/life/episode2/theater-red-hood-back-v1.png','10220':'/legacy/life/episode2/theater-wolf-head-front-v1.png','10222':'/legacy/life/episode2/theater-grandmother-hair-v1.png'};
    const host=rolePortrait(role),originalClass=host.className,source=Object.prototype.hasOwnProperty.call(urls,role.id)?urls[role.id]:null;if(!source)return host;
    host.className=originalClass+' theater-vacant-costume';host.dataset.vacantCostume=role.id;
    const image=make('img','theater-vacant-costume-image');image.alt='';image.draggable=false;
    image.addEventListener('error',()=>{if(image.parentNode!==host)return;host.className=originalClass;delete host.dataset.vacantCostume;host.replaceChildren();},{once:true});
    host.append(image);image.setAttribute('src',source);return host;
  }
  function prepareAvatars(){
    if(avatarTask||!root.BoxTheaterAvatar?.ready)return;
    avatarTask=Promise.resolve(root.BoxTheaterAvatar.ready()).then(ready=>{avatarReady=!!ready;if(!avatarReady)avatarTask=null;if(avatarReady&&open)render();}).catch(()=>{avatarReady=false;avatarTask=null;});
  }
  function clearPreviewAvatars(){for(const node of previewAvatars)root.BoxTheaterAvatar?.dispose(node);previewAvatars=[];}
  function closeStageSpiritSheet(){
    const sheet=stageSpiritSheet;if(!sheet)return;stageSpiritSheet=null;
    for(const [node,type,fn,capture] of sheet.listeners)node.removeEventListener?.(type,fn,capture);
    if(sheet.chatLayer&&document.querySelector('#spiritChatLayer')===sheet.chatLayer)root.BoxSpiritChat?.close({restoreFocus:false});
    if(document.querySelector('#companionLayer')===sheet.cardLayer)root.BoxCompanions?.close();
    delete sheet.cardLayer.dataset.theaterSpiritCard;
  }
  function disposeStageSpirit(record){
    if(stageSpiritSheet?.record===record)closeStageSpiritSheet();
    for(const [type,fn] of record.spiritListeners||[])record.spirit?.removeEventListener?.(type,fn);
    record.spirit?.remove();record.spirit=null;record.spiritListeners=null;record.spiritActionIdentity=null;
  }
  function clearStageAvatars(){closeStageSpiritSheet();for(const record of stageAvatars.values()){root.BoxTheaterAvatar?.dispose(record.sprite);disposeStageSpirit(record);}stageAvatars.clear();stageAvatarKeys.clear();}
  function stageActorKey(roomId,member,npc){return roomId+'/'+(member?'account:'+member.account:'npc:'+npc.roleId)+'/'+(member||npc).roleId;}
  function ownStageSpiritScope(record){
    const p=typeof root.BoxAPI?.getProfile==='function'?root.BoxAPI.getProfile():profile;if(!p)return null;
    const room=state?.room,member=room?.actors?.find(actor=>actor.account===record.account&&actor.roleId===record.roleId),spirit=member?.followingSpirit;
    const owner=p.scene==='story1act1'?p.account:(p.visitOwner||p.account),visibleScene=root.BoxScenes?.current||p.scene;
    const owned=Array.isArray(p.inventory?.spirits)&&p.inventory.spirits.find(row=>row?.instanceId===spirit?.instanceId&&row.id===spirit?.id&&row.location==='bag');
    if(!open||mode!=='stage'||state?.active||room?.phase!=='performing'||!realAccount(p.account)||record.account!==p.account||room.mine?.account!==p.account||room.mine.roleId!==record.roleId||room.server!==p.server||room.owner?.account!==owner||!['home','homeEarly','story1act1'].includes(p.scene)||visibleScene!==p.scene||!owned||p.spiritInstance!==spirit.instanceId||p.spirit!==spirit.id)return null;
    return {account:p.account,server:p.server,scene:p.scene,owner,visibleScene,roomId:room.id,roleId:record.roleId,instanceId:spirit.instanceId,spiritId:spirit.id};
  }
  function validStageSpiritSheet(sheet=stageSpiritSheet){const current=sheet&&ownStageSpiritScope(sheet.record);return !!current&&sheet.record.spirit===sheet.node&&sheet.node.isConnected&&Object.keys(sheet.scope).every(key=>current[key]===sheet.scope[key]);}
  function reconcileStageSpiritSheet(){
    const sheet=stageSpiritSheet;if(!sheet)return;
    if(!validStageSpiritSheet(sheet)||!sheet.cardLayer.isConnected&&!sheet.chatLayer?.isConnected)closeStageSpiritSheet();
  }
  function openStageSpirit(record,node){
    const scope=ownStageSpiritScope(record);if(!scope||record.spirit!==node||!node.isConnected||busy||root.BoxCompanions?.busy||typeof root.BoxCompanions?.openCard!=='function')return;
    closeStageSpiritSheet();
    // The recorded chat overlays an ongoing play. Avoid the world's inspect
    // event, whose normal close-all route releases the actor's shared role.
    if(!root.BoxCompanions.openCard({account:scope.account,instanceId:scope.instanceId}))return;
    const cardLayer=document.querySelector('#companionLayer');if(!cardLayer)return;
    const sheet={record,node,scope,cardLayer,chatLayer:null,listeners:[]};stageSpiritSheet=sheet;cardLayer.dataset.theaterSpiritCard='true';
    const listenSheet=(target,type,fn,capture=false)=>{target.addEventListener(type,fn,capture);sheet.listeners.push([target,type,fn,capture]);};
    const guard=event=>{if(stageSpiritSheet!==sheet||!validStageSpiritSheet(sheet)){if(stageSpiritSheet===sheet)closeStageSpiritSheet();event.preventDefault();event.stopImmediatePropagation();}};
    listenSheet(cardLayer,'click',guard,true);listenSheet(cardLayer,'keydown',guard,true);
    listenSheet(cardLayer,'click',event=>{
      if(stageSpiritSheet!==sheet||!validStageSpiritSheet(sheet)||!event.target.closest?.('.spirit-card-chat')||root.BoxSpiritChat?.instanceId!==scope.instanceId)return;
      const chatLayer=document.querySelector('#spiritChatLayer');if(!chatLayer||chatLayer===sheet.chatLayer)return;
      sheet.chatLayer=chatLayer;listenSheet(chatLayer,'click',guard,true);listenSheet(chatLayer,'keydown',guard,true);
    });
  }
  function syncStageSpirit(record,member,position){
    if(!record)return;const spirit=member?.followingSpirit;
    const valid=(['seedBaby','dropBaby','numbMonkey','thunderMice'].includes(spirit?.id)||root.BoxCompanions?.isFighter?.(spirit?.id))&&typeof spirit.instanceId==='string'&&spirit.instanceId.trim()&&spirit.instanceId.length<=80&&!/[\x00-\x1f\x7f]/.test(spirit.instanceId);
    if(!valid){disposeStageSpirit(record);return;}
    const identity=member.account+'/'+spirit.instanceId+'/'+spirit.id;if(record.spiritActionIdentity&&record.spiritActionIdentity!==identity)disposeStageSpirit(record);
    if(!record.spirit){record.spirit=make('div','spirit theater-following-spirit');record.spirit.setAttribute('aria-hidden','true');}
    const node=record.spirit;node.dataset.actorAccount=member.account;node.dataset.instance=spirit.instanceId;node.dataset.spirit=spirit.id;node.dataset.moving=String(!!position.moving);node.style.backgroundImage='url("/legacy/'+(root.BoxCompanions?.formArt?.(spirit)||'map/spirit/'+spirit.id+'.png')+'")';
    const own=!!ownStageSpiritScope(record);node.dataset.interactive=String(own);node.setAttribute('aria-hidden',String(!own));node.tabIndex=own?0:-1;
    if(own){
      node.setAttribute('role','button');node.setAttribute('aria-label','查看我的精灵资料');
      if(!record.spiritListeners){const click=event=>{event.preventDefault();event.stopPropagation();openStageSpirit(record,node);},keydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();openStageSpirit(record,node);}};record.spiritActionIdentity=identity;record.spiritListeners=[['click',click],['keydown',keydown]];for(const [type,fn] of record.spiritListeners)node.addEventListener(type,fn);}
    }else if(record.spiritListeners){for(const [type,fn] of record.spiritListeners)node.removeEventListener?.(type,fn);record.spiritListeners=null;}
    // The pet walks beside the actor. At the right wing the pet moves to the
    // left as seen at 13:42; keep the full target inside the stage.
    node.style.left=(position.x+(position.x>825?-68.5:28.5))+'px';node.style.top=(position.y-30)+'px';
    // Keep the same actor/companion paint order even during a deferred IME render.
    if(record.el.parentNode&&node.parentNode!==record.el.parentNode)record.el.parentNode.insertBefore(node,record.el);
  }
  function reconcileStageAvatars(){
    const room=mode==='stage'&&!state?.active&&state?.room?.phase==='performing'?state.room:null,keys=new Set();
    if(room){for(const member of room.actors)keys.add(room.id+'/account:'+member.account+'/'+member.roleId);for(const npc of room.npcs)if(npc.visible&&!room.actors.some(member=>member.roleId===npc.roleId))keys.add(room.id+'/npc:'+npc.roleId+'/'+npc.roleId);}
    for(const [key,record] of stageAvatars)if(!keys.has(key)){root.BoxTheaterAvatar?.dispose(record.sprite);disposeStageSpirit(record);record.el.remove();if(record.el.dataset.account)panel?.querySelector('[data-bubble="'+record.el.dataset.account+'"]')?.remove();if(record.el.dataset.npc)panel?.querySelector('[data-npcline="'+record.el.dataset.npc+'"]')?.remove();stageAvatars.delete(key);}else if(record.account){const member=room.actors.find(actor=>actor.account===record.account&&actor.roleId===record.roleId);syncStageSpirit(record,member,sharedPoint(member));}
    reconcileStageSpiritSheet();
  }
  function pruneStageAvatars(){for(const [key,record] of stageAvatars)if(!stageAvatarKeys.has(key)){root.BoxTheaterAvatar?.dispose(record.sprite);disposeStageSpirit(record);stageAvatars.delete(key);}}
  function actorSkin(member){return member?.account===ownIdentity()?profile.skin:member?.skin;}
  function personPortrait(role,skin,direction=3){
    const sprite=avatarReady?root.BoxTheaterAvatar?.create({roleId:role.id,skin,direction}):null;if(!sprite)return rolePortrait(role);
    const host=make('span','theater-role-art theater-native-portrait');host.setAttribute('aria-hidden','true');sprite.style.left='50%';sprite.style.top='62px';host.append(sprite);previewAvatars.push(sprite);return host;
  }
  // The source toolbar card is a static role diagram. Native default yellow is a local color fit.
  function roleIllustration(role){const portrait=personPortrait(role,'#fcbf14');portrait.dataset.portraitPurpose='role-illustration';return portrait;}
  function sharedActor(room,role,member,npc){
    const key=stageActorKey(room.id,member,npc);stageAvatarKeys.add(key);
    let record=stageAvatars.get(key);if(!record){record={el:make('div','theater-actor'),sprite:null,spirit:null,account:member?.account||null,roleId:role.id};record.el.append(rolePortrait(role),make('b','theater-actor-label',role.name));stageAvatars.set(key,record);}
    if(!record.sprite&&avatarReady){const sprite=root.BoxTheaterAvatar?.create({roleId:role.id,skin:actorSkin(member),npc:!member});if(sprite){record.sprite=sprite;record.el.dataset.native='true';record.el.replaceChildren(sprite,make('b','theater-actor-label',role.name));}}
    return record;
  }
  function drawSharedAvatar(node,member,npc,position){
    syncStageSpirit(stageAvatars.get(stageActorKey(state.room.id,member,npc)),member,position);
    const sprite=node.querySelector('.theater-native-avatar');if(!sprite)return;
    root.BoxTheaterAvatar?.update(sprite,{skin:actorSkin(member),path:(member||npc).path,moving:!!position.moving,pose:member?.pose||npc?.pose||'stand',time:serverTime()});
  }
  function mount(){
    if(layer)return;returnFocus=document.activeElement;layer=make('div','theater-layer');layer.id='theaterLayer';layer.addEventListener('pointerdown',e=>e.stopPropagation());layer.addEventListener('click',e=>e.stopPropagation());
    layer.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();goBack();}else if(e.key==='Tab'){const controls=[...panel.querySelectorAll('button:not(:disabled),input:not(:disabled),[tabindex="0"]')],first=controls[0],last=controls.at(-1);if(e.shiftKey&&(document.activeElement===first||document.activeElement===panel)){e.preventDefault();last?.focus();}else if(!e.shiftKey&&(document.activeElement===last||document.activeElement===panel)){e.preventDefault();first?.focus();}}});
    panel=make('section','theater-screen');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.tabIndex=-1;layer.append(panel);document.body.append(layer);panel.focus();timer=setInterval(tick,250);
  }
  function hide(){dismissChoice();clearStartPreparation();clearObservedCarryover();if(actionTask?.startWait){actionTask=null;busy=false;}open=false;version++;clearInterval(timer);clearPreviewAvatars();clearStageAvatars();layer?.remove();layer=null;panel=null;seenRoles.clear();draft='';stageMessage='';quickOpen=false;composing=false;pendingRender=false;if(returnFocus?.isConnected)returnFocus.focus?.();returnFocus=null;}
  function roomLeaveFields(room,extra={}){return {roomId:room.id,...(room.timelineVersion===4?{membershipId:room.mine?.membershipId}:{}),...extra};}
  function detachRoom(room=state?.room){if(room?.mine&&root.BoxAPI?.request){theaterMembershipEpoch++;return root.BoxAPI.request('/api/theater/action',{method:'POST',body:{action:'roomLeave',...roomLeaveFields(room)},adoptProfile:false,keepalive:true}).catch(()=>null);}}
  function depart(){if(open)detachRoom();hide();}
  async function quit(){if(!open||busy)return;const carryover=captureObservedCarryover();if(state?.active){if(!await action('stop',{sessionId:state.active.id}))return;}else if(state?.room?.mine){if(!await action('roomLeave',roomLeaveFields(state.room,state.room.timelineVersion===4?{intent:'exit'}:{})))return;}hide();if(carryover)startObservedCarryover(carryover);}
  async function showLibrary(){dismissChoice();if(state?.room?.mine&&state.room.phase==='completed'){if(!await action('roomLeave',roomLeaveFields(state.room)))return;}mode='library';selectedRole='';notice='';render();}
  function showBook(id){if(busy||!open||!story(id)||state?.active||state?.room?.mine)return;dismissChoice();selectedStory=id;selectedRole='';mode='book';notice='';render();}
  // The book is a preview. In episode 2 the player opens the curtain
  // before picking a role. Only confirmation asks the server for a seat.
  function focusRoleLabel(label){
    const control=[...panel.querySelectorAll('button')].find(el=>!el.disabled&&el.getAttribute('aria-label')===label);
    (control||panel).focus();
  }
  function goBack(){
    if(!open||busy)return;
    if(choice){dismissChoice(true);return;}
    if(mode==='casting'){showBook(selectedStory);focusRoleLabel('开始演出');return;}
    if(mode==='book'){
      const row=story(selectedStory);
      showLibrary();
      if(row)focusRoleLabel('打开'+row.title);
      return;
    }
    return quit();
  }
  function showLobby(){
    if(busy||!open||mode!=='book'||!state)return;
    if(state.sharedRules){
      // Preserve the shortcut for people who already picked a role in the book.
      if(selectedRole)return action('roomJoin',{storyId:selectedStory,roleId:selectedRole});
      mode='casting';notice='';noticeError=false;render();
      (panel.querySelector('.theater-cast-open')||panel).focus();
      return;
    }
    if(!selectedRole)return;
    mode='lobby';actorPosition={x:790,y:425};seenRoles.clear();notice='';render();
  }
  function castingKey(room){
    if(!room)return '';
    return JSON.stringify([room.id,room.storyId,room.phase,room.mine?.roleId,room.mine?.ready,room.actors.map(a=>[a.account,a.roleId,a.name,a.skin,a.ready])]);
  }
  function castingBlock(room){
    if(!room)return '';
    if(room.storyId!==selectedStory)return '院子正在准备另一部剧目，请返回书架选剧。';
    if(room.phase!=='lobby')return '演出已经开始，请等谢幕后再参演。';
    return '';
  }
  function choiceAvailable(pick){
    const room=state?.room;
    return open&&mode==='casting'&&state?.sharedRules&&!busy&&!room?.mine&&!state.active&&
      sameInvitationScope(pick.scope,invitationScope())&&pick.story===selectedStory&&
      (!pick.roomId||pick.roomId===room?.id)&&
      !castingBlock(room)&&!room?.actors.some(member=>member.roleId===pick.id);
  }
  function dismissChoice(restore=false){
    if(!choice)return;
    const {shade,label}=choice;choice=null;
    shade.remove();
    if(panel){panel.inert=false;if(restore)focusRoleLabel(label);}
  }
  function askRole(row,role){
    const pick={scope:invitationScope(),roomId:state?.room?.id,story:row.id,id:role.id,label:'扮演'+role.name};
    if(choice||invitationLayer||!choiceAvailable(pick))return;
    const shade=make('div','theater-cast-shade'),dialog=make('section','theater-cast-confirm');
    dialog.setAttribute('role','alertdialog');dialog.setAttribute('aria-modal','true');
    dialog.setAttribute('aria-label','确定扮演'+role.name+'吗？');
    dialog.append(make('h2','','系统提示'),make('p','','你确定要扮演此角色吗？'),make('b','',role.name));
    const yes=button('theater-cast-yes','确定扮演'+role.name,async()=>{
      if(choice!==pick)return;
      if(!choiceAvailable(pick)){dismissChoice(true);return;}
      dismissChoice();panel.focus();
      const result=await action('roomJoin',{storyId:pick.story,roleId:pick.id});
      if(!open||!sameInvitationScope(pick.scope,invitationScope()))return;
      if(result&&mode==='lobby'&&state.room?.mine?.roleId===pick.id){
        focusRoleLabel('开始当前剧目');
      }else if(mode==='casting'){
        // For example, another player claimed this role while we were reading.
        // Re-read the room without retrying the claim.
        await refresh();
        if(open&&mode==='casting'&&!choice&&!invitationLayer)focusRoleLabel(pick.label);
      }
    },'确定');
    const no=button('theater-cast-no','取消扮演',()=>{if(choice===pick)dismissChoice(true);},'取消');
    shade.addEventListener('keydown',event=>{
      if(choice!==pick)return;
      event.stopPropagation();
      if(event.key==='Escape'){event.preventDefault();dismissChoice(true);}
      else if(event.key==='Tab'){event.preventDefault();(document.activeElement===no?yes:no).focus();}
    });
    pick.shade=shade;choice=pick;
    dialog.append(yes,no);shade.append(dialog);panel.inert=true;layer.append(shade);yes.focus();
  }
  const stageRoles=row=>row.id==='red-riding-hood'?['10219','10220','10221','10222','10223'].map(id=>row.roles.find(role=>role.id===id)):row.roles;
  async function show(){clearObservedCarryover();if(open)return refresh();closePanels?.();stop?.();profile=root.BoxAPI?.getProfile?.()||profile;open=true;mode='library';notice='';noticeError=false;mount();render();await init();}
  function render(){
    reconcileStageAvatars();
    if(composing&&mode==='stage'&&document.activeElement?.getAttribute?.('aria-label')==='舞台发言'){pendingRender=true;updateObservedCueVisuals();return;}
    const lostChoice=choice&&!choiceAvailable(choice);
    if(lostChoice){
      dismissChoice();
      if(mode==='casting'){notice='候场情况有变化，请重新选择角色。';noticeError=true;}
    }
    if(!open||!panel)return;prepareAvatars();clearPreviewAvatars();stageAvatarKeys=new Set();const activeElement=document.activeElement,focused=activeElement?.getAttribute?.('aria-label'),selection=activeElement?.className?.split(/\s+/).includes('theater-chat-input')?{start:activeElement.selectionStart,end:activeElement.selectionEnd,direction:activeElement.selectionDirection}:null;panel.replaceChildren();panel.className='theater-screen theater-'+mode;panel.setAttribute('aria-label',mode==='library'?'百盒汇小剧场':story(selectedStory)?.title||'百盒汇小剧场');
    const close=screenButton('theater-close',mode==='book'?'合上剧本，返回书架':'关闭百盒汇小剧场',goBack,'×');
    close.disabled=busy||!['book','library'].includes(mode);panel.append(close);
    if(!catalog||!state){panel.append(make('p','theater-loading','正在打开故事书…'),button('theater-retry','重新读取剧场资料',refresh,'重新读取'));}
    else if(mode==='library')renderLibrary();else if(mode==='book')renderBook();else if(mode==='casting')renderCasting(story(selectedStory));else if(mode==='lobby')renderLobby();else renderStage();pruneStageAvatars();
    if(realAccount(ownIdentity())&&mode!=='stage'){const entry=button('theater-invitation-entry','查看剧场邀请',()=>{if(entry.parentNode===panel)openInvitations();},'剧场邀请');panel.append(entry);}
    if(notice&&(mode!=='stage'||noticeError)){const message=make('p','theater-notice',notice);message.dataset.error=String(noticeError);message.setAttribute('aria-live','polite');panel.append(message);}
    paintStartPreparation();
    if(!choice&&!invitationLayer){
      const restore=[...panel.querySelectorAll('button:not(:disabled),input:not(:disabled)')].find(el=>el.getAttribute('aria-label')===focused);
      if(restore)restore.focus();
      else if(lostChoice||focused&&document.activeElement===document.body)panel.focus();
      if(selection&&Number.isInteger(selection.start)&&Number.isInteger(selection.end))restore?.setSelectionRange?.(selection.start,selection.end,selection.direction);
    }
    tick();
  }
  function renderLibrary(){
    const intro=make('p','theater-welcome');
    intro.append(make('strong','',profile.name||'小盒子'),make('span','','，欢迎来到百盒汇小剧场。邀请朋友们一起演出，变成星光灿烂的小明星，创造我们的梦想世界吧！'));
    panel.append(make('h2','theater-library-title','百盒汇小剧场'),intro);
    if(root.BoxGame?.openFrame){
      const cup=screenButton('theater-cup','创意杯话剧大赛',()=>{
        if(busy||mode!=='library'||state?.room?.mine||state?.active||state?.owner?.account!==ownIdentity())return;
        root.BoxGame.openFrame('canvas/creative-cup.html?v=video-637','创意杯话剧大赛');
      },'创意杯话剧大赛');
      cup.disabled=busy||!state?.owner||!!state.room?.mine||!!state.active;
      panel.append(cup);
    }
    for(const row of catalog.stories){const control=screenButton('theater-book-spine theater-spine-'+row.id,'打开'+row.title,()=>showBook(row.id),row.title);control.disabled=busy;panel.append(control);}panel.append(make('span','theater-new','new'));
  }
  function renderBook(){
    const row=story(selectedStory);if(!row){showLibrary();return;}
    panel.append(make('h2','theater-book-heading theater-synopsis-title','故事简介'),make('h2','theater-book-heading theater-role-title','故事角色'),make('p','theater-synopsis',row.synopsis));
    const grid=make('div','theater-roles');for(const role of row.roles){const control=button('theater-role','扮演'+role.name,()=>{if(grid.parentNode!==panel||busy)return;selectedRole=selectedRole===role.id?'':role.id;notice='';render();});control.dataset.selected=String(role.id===selectedRole);control.disabled=busy;control.setAttribute('aria-pressed',String(role.id===selectedRole));control.append(row.id==='red-riding-hood'?personPortrait(role,'#fcbf14',4):rolePortrait(role),make('b','theater-role-label',role.name));const tip=make('span','theater-role-tip',role.description);tip.setAttribute('role','tooltip');control.append(tip);grid.append(control);}panel.append(grid);
    const start=screenButton('theater-start','开始演出',showLobby,'开始演出');start.disabled=busy||(!state.sharedRules&&!selectedRole);panel.append(start,screenButton('theater-return','返回故事目录',goBack,'返回'));
    if(!selectedRole)panel.append(make('p','theater-role-hint',state.sharedRules?'点「开始演出」进场，也可先选角':'选择一个你想扮演的角色'));
  }
  function lobbySign(row,block=''){
    if(row.id!=='red-riding-hood')panel.append(make('h2','theater-lobby-alt-title',row.title));
    panel.append(make('p','theater-lobby-instructions',block||'小盒子们，演出马上要开始了。请用心扮演好你的角色。未出场的小盒子请耐心等待，不要随意走动。'));
  }
  function renderLobby(){
    const row=story(selectedStory);if(!row)return;
    if(state.sharedRules&&state.room?.mine){renderSharedLobby(row,state.room);return;}
    lobbySign(row);
    const selected=row.roles.find(role=>role.id===selectedRole),actor=make('div','theater-lobby-actor');actor.append(rolePortrait(selected),make('b','theater-lobby-actor-name',selected.name));panel.append(actor);
    const cards=make('div','theater-lobby-cards');for(const role of stageRoles(row)){
      const card=make('div','theater-lobby-card'),mine=role.id===selectedRole;
      card.append(make('span','theater-lobby-owner',mine?(profile.name||'我'):'无扮演者'),rolePortrait(role),make('b','theater-lobby-role-name',role.name));
      const join=button('theater-lobby-join','参演'+role.name,()=>{selectedRole=role.id;render();},mine?'已参演':'参演');join.disabled=busy||mine;card.append(join);cards.append(card);
    }panel.append(cards);
    const start=button('theater-lobby-start','开始当前剧目',()=>{actorPosition={x:515,y:415};seenRoles.clear();action('start',{storyId:row.id,roleId:selectedRole});},'开始');start.disabled=busy;panel.append(start,button('theater-lobby-exit','退出角色准备',quit,'退出'));
  }
  function renderStage(){
    const row=story(selectedStory),session=state.active;if(!row)return;
    if(!session&&state.sharedRules&&state.room?.mine){renderSharedStage(row,state.room);return;}
    if(!session){panel.append(make('h2','theater-finished-title','谢谢演出！'),make('p','theater-finished-copy','故事演完了，和伙伴们一起谢幕吧。'),button('theater-finished-return','返回故事目录',showLibrary,'返回故事目录'));const cast=make('div','theater-curtain-cast');row.roles.forEach(role=>cast.append(rolePortrait(role)));panel.append(cast);return;}
    const act=row.acts[session.act],background=make('div','theater-stage-backdrop');
    background.dataset.originalAct=String(act.sceneId);if(act.sceneId===1022)background.className+=' theater-red-forest';else background.style.backgroundPosition=(act.artIndex%4*100/3)+'% '+(Math.floor(act.artIndex/4)*100)+'%';panel.append(background);
    const numeral=['一','二','三','四'][session.act]||String(session.act+1);panel.append(make('h2','theater-act-title','第'+numeral+'幕：'+act.name));
    const walking=button('theater-walk-area','舞台上移动',event=>{const rect=event.currentTarget.getBoundingClientRect();actorPosition={x:Math.max(95,Math.min(940,(event.clientX-rect.left)*1024/rect.width)),y:Math.max(310,Math.min(500,(event.clientY-rect.top)*535/rect.height))};render();});walking.tabIndex=-1;panel.append(walking);
    seenRoles.add(session.roleId);if(session.cue)seenRoles.add(session.cue.roleId);
    const cast=make('div','theater-stage-cast');for(const role of row.roles.filter(role=>seenRoles.has(role.id))){const actor=make('div','theater-actor'),mine=session.roleId===role.id;
      actor.dataset.speaking=String(session.cue?.roleId===role.id);actor.dataset.mine=String(mine);actor.style.left=(mine?actorPosition.x:520+(role.artIndex%3)*95)+'px';actor.style.top=(mine?actorPosition.y:365+(role.artIndex%2)*30)+'px';actor.append(rolePortrait(role),make('b','theater-actor-label',role.name));cast.append(actor);
    }panel.append(cast);
    const line=make('div','theater-line');line.setAttribute('aria-live','polite');const speakingMine=session.cue?.roleId===session.roleId;line.style.left=(speakingMine?actorPosition.x:520+(row.roles.find(role=>role.id===session.cue?.roleId)?.artIndex%3||0)*95)+'px';line.style.top=((speakingMine?actorPosition.y:365)-86)+'px';if(session.cue){const who=row.roles.find(r=>r.id===session.cue.roleId);line.append(make('b','theater-speaker',who?.name||''),make('p','theater-line-copy',session.cue.text));}else line.append(make('p','theater-line-copy','故事演完了，一起向观众谢幕！'));panel.append(line);
    const toolbar=make('div','theater-stage-toolbar'),myRole=row.roles.find(role=>role.id===session.roleId),myCard=make('div','theater-my-role');myCard.dataset.speaking=String(speakingMine);myCard.append(rolePortrait(myRole),make('b','',myRole.name),make('span','theater-my-status',speakingMine?'正在表演!':'等待表演!'));toolbar.append(myCard);
    const statuses=make('div','theater-role-statuses');for(const role of stageRoles(row).filter(role=>role.id!==session.roleId)){const slot=make('div','theater-role-status');slot.dataset.speaking=String(session.cue?.roleId===role.id);slot.append(make('span','',role.name),make('b','',session.cue?.roleId===role.id?'正在表演!':'等待表演!'));statuses.append(slot);}toolbar.append(statuses);
    function sendStage(){const text=draft.trim().slice(0,27);if(!text)return;if(!root.BoxGame?.send?.(text)){notice='发言暂未送出，请重试';noticeError=true;render();return;}draft='';quickOpen=false;notice='';noticeError=false;render();panel.querySelector('.theater-chat-input')?.focus();}
    const input=make('input','theater-chat-input');input.type='text';input.maxLength=27;input.value=draft;input.setAttribute('aria-label','舞台发言');input.addEventListener('input',()=>{draft=input.value;});input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();sendStage();}});
    const chat=make('div','theater-chat');chat.append(input,button('theater-chat-send','发送舞台发言',sendStage,''));toolbar.append(chat,button('theater-chat-face','舞台快捷语',()=>{quickOpen=!quickOpen;render();},''));
    if(quickOpen){const phrases=make('div','theater-chat-phrases');for(const text of ['大家好','一起表演吧','谢谢大家'])phrases.append(button('theater-chat-phrase','填写'+text,()=>{draft=text;quickOpen=false;render();panel.querySelector('.theater-chat-input')?.focus();},text));toolbar.append(phrases);}
    if(stageMessage){const message=make('p','theater-chat-bubble',stageMessage);message.style.left=actorPosition.x+'px';message.style.top=(actorPosition.y-120)+'px';panel.append(message);}
    const advance=button('theater-advance',session.cue?'演出这句台词':'演出谢幕',()=>{stageMessage='';return session.cue?action('advance',{sessionId:session.id,cueId:session.cue.id}):action('finish',{sessionId:session.id});},session.cue?.roleId===session.roleId?'说台词':session.cue?'继续演出':'谢幕');advance.disabled=busy||serverTime()<session.readyAt;toolbar.append(advance,button('theater-leave','退出当前演出',quit,'退出'),make('span','theater-stage-progress',session.cueIndex+' / '+session.totalCues));panel.append(toolbar);
  }
  function renderCasting(row){
    const room=state.room,block=castingBlock(room);
    const actors=room?.storyId===row.id?room.actors:[];
    const cards=make('div','theater-lobby-cards');
    panel.className+=' theater-lobby theater-source-red-preparation';
    panel.setAttribute('aria-label',row.title+' · 选择角色');
    lobbySign(row,block);
    for(const role of stageRoles(row)){
      const member=actors.find(item=>item.roleId===role.id);
      const card=lobbyCard(role,member);
      const label=member?'角色'+role.name+'已参演':'扮演'+role.name;
      const choose=button('theater-lobby-join theater-cast-button',label,()=>{
        if(cards.parentNode===panel&&!choose.disabled)askRole(row,role);
      },member?'已参演':'扮演');
      choose.disabled=busy||!!member||!!block;
      if(!choose.disabled)choose.className+=' theater-cast-open';
      card.append(choose);cards.append(card);
    }
    const back=screenButton('theater-lobby-exit','退出选角，返回剧本',goBack,'退出');
    back.disabled=busy;panel.append(cards,back);
  }
  function lobbyCard(role,member){
    const card=make('div','theater-lobby-card');card.dataset.role=role.id;
    const portrait=member?personPortrait(role,actorSkin(member),4):
      role.id==='10221'?personPortrait(role,'#fcbf14',4):vacantRolePortrait(role);
    card.append(make('span','theater-lobby-owner',member?member.name:'无扮演者'),portrait,make('b','theater-lobby-role-name',role.name));
    return card;
  }
  function renderSharedLobby(row,room){
    if(row.id==='red-riding-hood')panel.className+=' theater-source-red-preparation';
    lobbySign(row);
    const selected=row.roles.find(role=>role.id===room.mine.roleId),actor=make('div','theater-lobby-actor');actor.setAttribute('aria-label',selected.name+'，扮演者'+profile.name);actor.append(personPortrait(selected,profile.skin),make('b','theater-lobby-actor-name',selected.name));panel.append(actor);
    const cards=make('div','theater-lobby-cards');for(const role of stageRoles(row)){
      const occupied=room.actors.find(member=>member.roleId===role.id),mine=occupied?.account===ownIdentity();
      const card=lobbyCard(role,occupied);
      const invite=button('theater-lobby-join',occupied?'角色'+role.name+'已参演':'邀请伙伴扮演'+role.name,()=>{if(cards.parentNode===panel)showInvitationComposer(room,role);},occupied?(occupied.ready?'已准备':'待准备'):'邀请');invite.disabled=busy||!!occupied;card.append(invite);
      if(!occupied){
        const switchRole=button('theater-role-switch','改演'+role.name,()=>{
          if(cards.parentNode===panel&&!switchRole.disabled)action('roomJoin',{storyId:row.id,roleId:role.id});
        },'');
        switchRole.disabled=busy;card.append(switchRole);
      }
      if(mine)card.dataset.mine='true';
      cards.append(card);
    }panel.append(cards);
    const ready=screenButton('theater-lobby-ready','切换角色准备',()=>action('roomReady',{roomId:room.id,ready:!room.mine.ready}),room.mine.ready?'已准备':'准备');ready.disabled=busy;panel.append(ready);
    const start=screenButton('theater-lobby-start','开始当前剧目',()=>action('roomStart',{roomId:room.id}),'开始');start.disabled=busy||room.actors.some(member=>!member.ready);panel.append(start,screenButton('theater-lobby-exit','退出角色准备',quit,'退出'));
  }
  function sharedPoint(actor){const path=actor.path;if(!path)return actor.position;const duration=path.endsAt-path.startedAt,time=serverTime(),part=duration>0?Math.max(0,Math.min(1,(time-path.startedAt)/duration)):1;return {x:path.from.x+(path.to.x-path.from.x)*part,y:path.from.y+(path.to.y-path.from.y)*part,moving:time>=path.startedAt&&part<1};}
  function cuePerformer(room){return room.actors.find(actor=>actor.roleId===room.cue?.roleId)||room.npcs.find(actor=>actor.roleId===room.cue?.roleId&&actor.visible);}
  function observedCueClock(room){const cue=room.cue;if(room.timelineVersion!==4||!Number.isFinite(room.startedAt)||!Number.isFinite(cue?.offsetMs)||cue.offsetMs<0||!Number.isFinite(cue.durationMs)||cue.durationMs<=0)return null;const elapsed=serverTime()-room.startedAt-cue.offsetMs;return {elapsed,active:elapsed>=0&&elapsed<cue.durationMs};}
  // These presentations are local DOM reconstructions of saved source frames.
  // They read the shared clock, never write actor state, cue progress or rewards.
  function presentationCharacter(row,roleId,cls,expression=''){
    const role=row.roles.find(role=>role.id===roleId),host=personPortrait(role,'#fcbf14');host.className+=' theater-presentation-character '+cls;host.dataset.portraitPurpose='performance-emote';host.dataset.artSource='existing-role-costume-and-native-yellow-avatar';
    if(expression)host.append(make('span','theater-emote-'+expression));return host;
  }
  function observedArt(filename,cls){const image=make('img','theater-observed-art '+cls);image.alt='';image.draggable=false;image.setAttribute('src','/legacy/UI/theater-observed-v4/'+filename+'-v1.png');return image;}
  function observedPresentation(row,room){
    if(room.timelineVersion!==4||row.id!=='red-riding-hood'||room.act!==0||!['opening-curtain','wolf-portrait','wolf-imagination'].includes(room.cue?.presentation))return null;
    const kind=room.cue.presentation,host=make('div','theater-observed-presentation theater-presentation-'+kind);host.dataset.presentation=kind;host.dataset.cue=room.cue.id;host.dataset.source='episode2-continuous-20261009-local-dom-reconstruction';host.setAttribute('aria-hidden','true');
    if(kind==='opening-curtain'){
      host.dataset.sourceFrame='frame-0117-803758ms.jpg frame-0118-804745ms.jpg frame-0120-806714ms.jpg';host.append(observedArt('curtain-first-act','theater-curtain-cloth'));
      const performance=make('div','theater-opening-performance'),cubes=make('span','theater-opening-cubes');for(let i=0;i<3;i++)cubes.append(make('span','theater-opening-cube'));performance.append(observedArt('opening-performance-blank','theater-opening-bubble'),cubes,make('b','theater-opening-count','7'));host.append(performance);
    }else if(kind==='wolf-portrait'){
      host.dataset.sourceFrame='frame-0181-874768ms.jpg';host.append(presentationCharacter(row,'10220','theater-emote-wolf-head','grin'));
    }else{
      host.dataset.sourceFrame='frame-0191-884740ms.jpg frame-0192-885734ms.jpg frame-0194-887717ms.jpg frame-0195-888700ms.jpg frame-0075-888998ms.jpg';host.append(presentationCharacter(row,'10220','theater-imagination-wolf','grin'),make('span','theater-thought-dot theater-thought-dot-small'),make('span','theater-thought-dot theater-thought-dot-large'));
      const thought=make('div','theater-imagination-thought');for(const [phase,filename] of [['crying','thought-crying-red'],['dinner','thought-wolf-dinner'],['wolf-closed','thought-wolf-closed'],['wolf-open','thought-wolf-open'],['confrontation','thought-wolf-red-confrontation']]){const image=observedArt(filename,'theater-thought-image');image.dataset.phase=phase;thought.append(image);}host.append(thought);
    }
    return host;
  }
  function renderObservedPresentation(row,room){const host=observedPresentation(row,room);if(host)panel.append(host);}
  // Phase order and the upward lift are visible in the continuous source.
  // All millisecond values below are bounded local fits, not Flash keyframes.
  function updateObservedHost(host,room,clock,speaker){
    host.hidden=host.dataset.cue!==room.cue?.id||!clock?.active;host.dataset.elapsedMs=String(Math.max(0,Math.round(clock?.elapsed||0)));if(host.hidden)return;
    if(host.dataset.presentation==='opening-curtain'){
      const part=Math.max(0,Math.min(1,clock.elapsed/2000)),ease=part*part*(3-2*part);host.dataset.phase=part<1?'opening':'performance';host.querySelector('.theater-curtain-cloth').style.transform='translateY('+(-535*ease)+'px)';
      const performance=host.querySelector('.theater-opening-performance');performance.hidden=clock.elapsed<2000;performance.querySelector('.theater-opening-count').textContent=clock.elapsed<2800?'7':'6';const count=Math.min(3,1+Math.floor(Math.max(0,clock.elapsed-2000)/300));for(const [i,cube] of [...performance.querySelectorAll('.theater-opening-cube')].entries())cube.hidden=i>=count;
    }else if(host.dataset.presentation==='wolf-portrait'){
      if(!speaker){host.hidden=true;return;}const position=sharedPoint(speaker);host.style.left=position.x+'px';host.style.top=(position.y-26)+'px';
    }else{
      const elapsed=clock.elapsed;host.hidden=elapsed>=5000;if(host.hidden)return;const phase=elapsed>=4270?'confrontation':elapsed>=3980?'wolf-open':elapsed>=3000?'wolf-closed':elapsed>=1000?'dinner':'crying';host.dataset.phase=phase;for(const image of host.querySelectorAll('.theater-thought-image'))image.hidden=image.dataset.phase!==phase;
    }
  }
  // Episode 2 13:32 / 13:38. The two prompts are private controls, not a
  // second timeline: a poll, another actor or the client clock never performs
  // the line or walk. The server still owns position, speech and participation.
  const treeMove={x:874,y:310};
  function promptPhase(room,clock){
    if(!clock?.active||room.phase!=='performing'||room.storyId!=='red-riding-hood'||room.act!==0||
       room.cue?.id!=='1022-tree-opening-v4'||room.cue.roleId!=='10223'||!room.cue.text||
       room.mine?.account!==ownIdentity()||!room.mine.membershipId||room.mine.roleId!=='10223')return null;
    const member=room.actors.find(actor=>actor.account===room.mine.account&&actor.roleId===room.mine.roleId);
    if(!member)return null;
    const start=room.startedAt+room.cue.offsetMs,walk=clock.elapsed>=5400;
    if(walk){
      if(member.path?.startedAt>=start+5400||clock.elapsed>=7400)return null;
      return {name:'walk',position:treeMove,seconds:8-Math.floor((clock.elapsed-5400)/1000)};
    }
    if(member.speechAt>=start||member.text===room.cue.text)return null;
    return {name:'say',position:sharedPoint(member),seconds:8-Math.floor(clock.elapsed/1000)};
  }
  function updatePrompt(room,clock){
    const cue=room.cue,phase=promptPhase(room,clock);
    let prompt=panel?.querySelector('.theater-cue-action');
    if(prompt&&(!phase||prompt.dataset.phase!==phase.name||prompt.dataset.cue!==cue.id||prompt.cueMembership!==room.mine.membershipId)){
      prompt.remove();prompt=null;
    }
    if(!phase||!panel)return;
    const walk=phase.name==='walk';
    if(!prompt){
      const generation=room.mine.membershipId;
      prompt=button('theater-cue-action',walk?'走到舞台右侧':'点击表演：'+cue.text,event=>{
        event.preventDefault();event.stopPropagation();
        const latest=state?.room;
        if(!open||busy||!prompt.isConnected||prompt.parentNode!==panel||mode!=='stage'||
           latest?.id!==room.id||latest?.mine?.membershipId!==generation||latest?.cue?.id!==cue.id||
           promptPhase(latest,observedCueClock(latest))?.name!==phase.name)return;
        return walk?action('roomMove',{roomId:room.id,...treeMove}):action('roomAct',{roomId:room.id,cueId:cue.id});
      });
      prompt.dataset.phase=phase.name;prompt.dataset.cue=cue.id;prompt.cueMembership=generation;
      const glyph=make('span','theater-cue-glyph'),number=make('b','theater-cue-timer');
      glyph.setAttribute('aria-hidden','true');number.setAttribute('aria-hidden','true');
      if(walk)glyph.append(make('i','theater-mark-box'));
      else for(let i=0;i<3;i++)glyph.append(make('i','theater-cue-dot'));
      prompt.append(glyph,number);panel.append(prompt);
    }
    prompt.disabled=busy;
    prompt.style.left=phase.position.x+'px';prompt.style.top=(phase.position.y-(walk?20:53))+'px';
    prompt.querySelector('.theater-cue-timer').textContent=String(phase.seconds);
    for(const [i,dot] of [...prompt.querySelectorAll('.theater-cue-dot')].entries())dot.hidden=i>Math.floor(clock.elapsed/300)%3;
  }
  function updateObservedCueVisuals(){
    const room=state?.room;if(!room||room.timelineVersion!==4)return;const clock=observedCueClock(room),speaker=cuePerformer(room);
    // The orange control precedes the actor's line. Its counter must not
    // cover the speech. In the recording the line clears at the walk mark.
    updatePrompt(room,clock);
    const opening=room.cue?.id==='1022-tree-opening-v4';
    const done=opening&&clock?.elapsed>=5400;
    const prompting=opening&&!!panel?.querySelector('.theater-cue-action');
    for(const line of panel?.querySelectorAll('.theater-line')||[])if(line.dataset.cueline){
      line.hidden=line.dataset.cue!==room.cue?.id||!clock?.active||!!speaker?.text||prompting||done;
      if(speaker&&line.dataset.cue===room.cue?.id){
        const position=sharedPoint(speaker);
        line.style.left=Math.max(103,Math.min(921,position.x))+'px';line.style.top=(position.y-86)+'px';
      }
    }
    if(opening&&speaker?.account&&speaker.text===room.cue.text){
      const bubble=panel?.querySelector('[data-bubble="'+speaker.account+'"]');
      if(bubble)bubble.hidden=done;
    }
    const host=panel?.querySelector('.theater-observed-presentation');if(host)updateObservedHost(host,room,clock,speaker);
  }
  function clearObservedCarryover(){clearInterval(observedCarryoverTimer);observedCarryoverTimer=null;if(observedCarryover){for(const avatar of observedCarryover.avatars){root.BoxTheaterAvatar?.dispose(avatar);const index=previewAvatars.indexOf(avatar);if(index>=0)previewAvatars.splice(index,1);}observedCarryover.host.remove();observedCarryover=null;}}
  function captureObservedCarryover(){
    const room=state?.room,clock=room&&observedCueClock(room);if(!room?.mine||room.cue?.presentation!=='wolf-imagination'||room.storyId!=='red-riding-hood'||!clock?.active||clock.elapsed>=5000)return null;
    return {room,scope:invitationScope(),version,membershipEpoch:theaterMembershipEpoch};
  }
  function startObservedCarryover(snapshot){
    clearObservedCarryover();if(open||snapshot.version+2!==version||snapshot.membershipEpoch+1!==theaterMembershipEpoch||!sameInvitationScope(snapshot.scope,invitationScope()))return;const map=document.querySelector('#mapContainer'),row=story(snapshot.room.storyId);if(!map||!row)return;
    const avatarStart=previewAvatars.length,host=observedPresentation(row,snapshot.room);if(!host)return;host.className+=' theater-observed-carryover';map.append(host);observedCarryover={...snapshot,host,avatars:previewAvatars.slice(avatarStart)};
    const paint=()=>{if(!observedCarryover)return;const current=observedCarryover,clock=observedCueClock(current.room);if(open||!sameInvitationScope(current.scope,invitationScope())||!clock?.active||clock.elapsed>=5000||!current.host.isConnected){clearObservedCarryover();return;}updateObservedHost(current.host,current.room,clock,null);};paint();if(observedCarryover)observedCarryoverTimer=setInterval(paint,50);
  }
  function updateSharedPositions(){for(const actor of state.room.actors){const node=panel?.querySelector('[data-account="'+actor.account+'"]');if(!node)continue;const position=sharedPoint(actor);node.style.left=position.x+'px';node.style.top=position.y+'px';node.dataset.moving=String(!!position.moving);drawSharedAvatar(node,actor,null,position);const bubble=panel?.querySelector('[data-bubble="'+actor.account+'"]');if(bubble){bubble.style.left=Math.max(103,Math.min(921,position.x))+'px';bubble.style.top=(position.y-95)+'px';}}for(const npc of state.room.npcs){const node=panel?.querySelector('[data-npc="'+npc.roleId+'"]');if(!node)continue;const position=sharedPoint(npc);node.style.left=position.x+'px';node.style.top=position.y+'px';node.dataset.moving=String(!!position.moving);drawSharedAvatar(node,null,npc,position);const line=panel?.querySelector('[data-npcline="'+npc.roleId+'"]');if(line){line.style.left=position.x+'px';line.style.top=(position.y-86)+'px';}}updateObservedCueVisuals();}
  function preserveComposition(input){input.addEventListener('compositionstart',()=>{composing=true;});input.addEventListener('compositionend',()=>{composing=false;draft=input.value;if(pendingRender){pendingRender=false;render();}});}
  function renderSharedStage(row,room){
    if(room.phase==='completed'){panel.append(make('h2','theater-finished-title','谢谢演出！'),make('p','theater-finished-copy','故事演完了，和伙伴们一起谢幕吧。'),button('theater-finished-return','返回故事目录',showLibrary,'返回故事目录'));const cast=make('div','theater-curtain-cast');stageRoles(row).forEach(role=>cast.append(rolePortrait(role)));panel.append(cast);return;}
    const act=row.acts[room.act],background=make('div','theater-stage-backdrop');background.dataset.originalAct=String(act.sceneId);if(act.sceneId===1022)background.className+=' theater-red-forest';else background.style.backgroundPosition=(act.artIndex%4*100/3)+'% '+(Math.floor(act.artIndex/4)*100)+'%';panel.append(background);
    panel.append(make('h2','theater-act-title','第'+(['一','二','三','四'][room.act]||room.act+1)+'幕：'+act.name));
    const walking=button('theater-walk-area','舞台上移动',event=>{if(busy)return;const rect=event.currentTarget.getBoundingClientRect();return action('roomMove',{roomId:room.id,x:Math.max(95,Math.min(940,(event.clientX-rect.left)*1024/rect.width)),y:Math.max(310,Math.min(500,(event.clientY-rect.top)*535/rect.height))});});walking.tabIndex=-1;panel.append(walking);
    const cast=make('div','theater-stage-cast');for(const role of stageRoles(row)){
      const member=room.actors.find(actor=>actor.roleId===role.id),npc=room.npcs.find(actor=>actor.roleId===role.id);if(!member&&!npc?.visible)continue;const position=sharedPoint(member||npc),record=sharedActor(room,role,member,npc),actor=record.el;actor.dataset.role=role.id;actor.dataset.speaking=String(room.cue?.roleId===role.id);actor.dataset.mine=String(member?.account===ownIdentity());actor.dataset.pose=member?.pose||npc.pose;actor.dataset.moving=String(!!position.moving);if(member){actor.dataset.account=member.account;actor.setAttribute('role','img');actor.setAttribute('aria-label',role.name+'，扮演者'+member.name+'，盒号'+member.account);}else actor.dataset.npc=role.id;actor.style.left=position.x+'px';actor.style.top=position.y+'px';syncStageSpirit(record,member,position);if(record.spirit)cast.append(record.spirit);cast.append(actor);
      if(member?.text){const bubble=make('p','theater-chat-bubble',member.text);bubble.dataset.bubble=member.account;bubble.style.left=Math.max(103,Math.min(921,position.x))+'px';bubble.style.top=(position.y-95)+'px';panel.append(bubble);}
    }panel.append(cast);
    const speaker=room.timelineVersion===4?cuePerformer(room):room.cue&&!room.actors.some(member=>member.roleId===room.cue.roleId)?room.npcs.find(actor=>actor.roleId===room.cue.roleId):null;
    if(room.cue?.text&&speaker){const position=sharedPoint(speaker),line=make('div','theater-line');if(room.timelineVersion===4){line.dataset.cueline=speaker.roleId;line.dataset.cue=room.cue.id;}else line.dataset.npcline=speaker.roleId;line.setAttribute('aria-live','polite');line.style.left=position.x+'px';line.style.top=(position.y-86)+'px';line.append(make('b','theater-speaker',row.roles.find(role=>role.id===room.cue.roleId)?.name),make('p','theater-line-copy',room.cue.text));panel.append(line);}
    renderObservedPresentation(row,room);
    const toolbar=make('div','theater-stage-toolbar'),myRole=row.roles.find(role=>role.id===room.mine.roleId),myCard=make('div','theater-my-role'),hasLine=!!room.cue?.text,say=button('theater-my-status',hasLine?'演出这句台词':'填写舞台台词',()=>hasLine?action('roomAct',{roomId:room.id,cueId:room.cue.id}):panel?.querySelector('.theater-chat-input')?.focus(),room.cue?.roleId===myRole.id?'正在表演!':'等待表演!');say.disabled=busy||room.cue?.roleId!==myRole.id;myCard.dataset.speaking=String(room.cue?.roleId===myRole.id);myCard.append(roleIllustration(myRole),make('b','',myRole.name),say);toolbar.append(myCard);
    const statuses=make('div','theater-role-statuses');for(const role of stageRoles(row).filter(role=>role.id!==myRole.id)){const slot=make('div','theater-role-status');slot.dataset.speaking=String(room.cue?.roleId===role.id);slot.append(make('span','',role.name),make('b','',room.cue?.roleId===role.id?'正在表演!':'等待表演!'));statuses.append(slot);}toolbar.append(statuses);
    async function sendStage(){const text=draft.trim().slice(0,27);if(!text)return;const result=await action('roomSpeak',{roomId:room.id,text});if(!result)return;draft='';quickOpen=false;render();panel?.querySelector('.theater-chat-input')?.focus();}
    const input=make('input','theater-chat-input');input.type='text';input.maxLength=27;input.value=draft;input.setAttribute('aria-label','舞台发言');input.addEventListener('input',()=>{draft=input.value;});preserveComposition(input);input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!composing&&!e.isComposing){e.preventDefault();e.stopPropagation();sendStage();}});const chat=make('div','theater-chat');chat.append(input,button('theater-chat-send','发送舞台发言',sendStage,''));toolbar.append(chat,button('theater-chat-face','舞台快捷语',()=>{quickOpen=!quickOpen;render();},''));
    if(quickOpen){const phrases=make('div','theater-chat-phrases');for(const text of ['大家好','一起表演吧','谢谢大家'])phrases.append(button('theater-chat-phrase','填写'+text,()=>{draft=text;quickOpen=false;render();},text));for(const [pose,text] of [['stand','站立'],['wave','招手'],['dance','舞台动作']]){const control=button('theater-chat-phrase','舞台'+text,()=>{quickOpen=false;action('roomPose',{roomId:room.id,pose});},text);control.disabled=busy;phrases.append(control);}toolbar.append(phrases);}
    toolbar.append(button('theater-leave','退出当前演出',quit,'退出'));panel.append(toolbar);
  }
  function tick(){if(startPreparation&&!currentStartPreparation(startPreparation))clearStartPreparation();if(!open)return;reconcileStageSpiritSheet();if(state?.sharedRules&&!state.active){if(performance.now()-lastPoll>=state.sharedRules.pollMs&&!busy&&!readTask){lastPoll=performance.now();refresh(true);}if(mode==='stage'&&state.room?.phase==='performing')updateSharedPositions();return;}if(mode!=='stage'||!state?.active)return;const control=panel?.querySelector('.theater-advance');if(!control)return;const session=state.active,ready=serverTime()>=session.readyAt;control.disabled=busy||!ready;if(!ready)control.textContent='准备台词 '+Math.max(1,Math.ceil((session.readyAt-serverTime())/1000))+'秒';else control.textContent=!session.cue?'谢幕':session.cue.roleId===session.roleId?'说台词':'继续演出';}
  async function init(options={}){
    if(typeof options.closePanels==='function')closePanels=options.closePanels;if(typeof options.stop==='function')stop=options.stop;
    const supplied=typeof options.profile==='function'?options.profile():options.profile;if(supplied?.account)profile=supplied;else profile=root.BoxAPI?.getProfile?.()||profile;
    if(!initialized){initialized=true;
      listen('box:profile',event=>{if(startPreparation&&!currentStartPreparation(startPreparation))clearStartPreparation();if(!event.detail?.account){reconcileStageAvatars();return;}const next=root.BoxAPI?.getProfile?.()||event.detail,scope=invitationScope(),changed=invitationContext&&!sameInvitationScope(invitationContext,scope);
        if(profile.account&&profile.account!==next.account||invitationContext&&invitationContext.account!==scope.account){hide();state=null;stopInvitations();}
        else if(!ownedInvitationTransition()){if(open&&(profile.server!==next.server||profile.scene!==next.scene||profile.visitOwner!==next.visitOwner))depart();if(changed){closeInvitationPanel();if(invitationContext.account!==scope.account||invitationContext.server!==scope.server){invitationState={incoming:[],outgoing:[],revision:-1};invitationAttempts.clear();invitationBadge?.remove();invitationBadge=null;}}}
        profile=next;reconcileStageAvatars();invitationContext=invitationScope();startInvitations();
      });
      listen('box:scenechanged',()=>{clearObservedCarryover();if(ownedInvitationTransition()){invitationContext=invitationScope();return;}if(open)depart();closeInvitationPanel();invitationContext=invitationScope();paintInvitationBadge();});
      listen('box:theater-invitations',event=>{const who=event.detail?.account;if(who&&String(who)!==ownIdentity())return;refreshInvitations(true);});
      listen('box:logout',()=>{if(open)detachRoom();hide();state=null;stopInvitations();profile={};});listen('pagehide',destroy);
      listen('box:chat-retracted',event=>{if(event.detail?.id===stageMessageId&&String(event.detail.account)===String(profile?.account)){stageMessage='';stageMessageId='';if(open)render();}});
    }
    startInvitations();
    return refresh();
  }
  function listen(type,fn){root.addEventListener(type,fn);eventListeners.push([type,fn]);}
  function destroy(){if(open)detachRoom();hide();stopInvitations();for(const [type,fn] of eventListeners)root.removeEventListener?.(type,fn);eventListeners.length=0;initialized=false;state=null;}
  function receiveChat(packet){if(!open||mode!=='stage'||!state?.active||String(packet?.account)!==String(profile.account)||typeof packet.text!=='string')return;stageMessage=packet.text.slice(0,27);stageMessageId=packet.id||'';render();}
  root.BoxTheater={init,open:show,close(){clearObservedCarryover();if((invitationNavigation?.preparing||invitationNavigation?.committing)&&ownedInvitationTransition()){closeInvitationPanel(false);return;}closeInvitationPanel();if(open)depart();},destroy,refresh,openInvitations,refreshInvitations,showBook,showLibrary,receiveChat,handleHotspot(id){if(id!=='theatre'&&id!=='theatreData')return false;show();return true;},get visible(){return open||!!invitationLayer;}};
})(window);
