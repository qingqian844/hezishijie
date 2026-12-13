/* 桃园结义: source-led paper/ceremony UI. Membership, titles, time, token and
 * wallet are authenticated server state. Animation has no reward endpoint. */
(function(root){
  'use strict';
  const ART='/legacy/life/',SCENE='ranch';
  let profile=null,account='',scene='',state=null,layer=null,panel=null,statusNode=null;
  let initialized=false,busy=false,generation=0,readVersion=0,mode='entry',focusBefore=null,changePending=false;
  let pollTimer=0,clockTimer=0,eventTimer=0,notice=null,clockServer=0,clockLocal=0;
  let renameDraft='',selectedRecipient='',tokenQuantity=1,ceremonyGroup=null,phase='bow';
  const animationTimers=new Set(),tickets=new Map(),seenCeremonies=new Set();
  let lastProfileOath='';
  const $=selector=>document.querySelector(selector);
  const num=value=>typeof value==='number'&&Number.isFinite(value)?value:0;
  const int=value=>Math.max(0,Math.floor(num(value)));
  const currentProfile=()=>root.BoxAPI?.getProfile?.()||profile;
  const actor=()=>String(currentProfile()?.account||'');
  const currentScene=()=>String(root.BoxScenes?.current||root.BoxGame?.scene||scene||currentProfile()?.scene||'');
  const inRanch=()=>!!account&&actor()===account&&currentScene()===SCENE;
  const live=(epoch,who)=>!!layer&&generation===epoch&&account===who&&actor()===who&&inRanch();
  const clock=()=>root.performance?.now?.()??Date.now();
  const now=()=>clockServer+Math.max(0,clock()-clockLocal);
  const remaining=()=>Math.max(0,Math.ceil((num(state?.lobby?.expiresAt)-now())/1000));
  const signature=p=>JSON.stringify(p?.oath||null);
  function node(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=String(text);return el;}
  function stop(event){event.stopPropagation();}
  function button(text,className,fn){const el=node('button',className,text);el.type='button';el.addEventListener('click',event=>{event.stopPropagation();if(!el.disabled)fn(event);});return el;}
  function report(text,error=false){if(!statusNode)return;statusNode.textContent=String(text||'');statusNode.hidden=!text;statusNode.dataset.error=String(error);}
  function clearAnimation(){for(const id of animationTimers)clearTimeout(id);animationTimers.clear();ceremonyGroup=null;}
  function clearTimers(){clearTimeout(pollTimer);clearTimeout(eventTimer);clearInterval(clockTimer);pollTimer=eventTimer=clockTimer=0;clearAnimation();}
  function close(){generation++;readVersion++;clearTimers();layer?.remove();layer=panel=statusNode=null;state=null;busy=false;changePending=false;mode='entry';const focus=focusBefore;focusBefore=null;if(focus?.isConnected)focus.focus({preventScroll:true});}
  function clearNotice(){notice?.remove();notice=null;}
  function countClock(){if(!layer)return;const left=remaining(),label=$('#oathCountdown');if(label)label.textContent=String(left);const ready=$('#oathReady');if(ready)ready.disabled=busy||left===0||!state?.lobby?.canReady;const form=$('#oathForm');if(form)form.disabled=busy||!canForm();if(state?.lobby&&left===0){const hint=$('#oathExpiry');if(hint)hint.textContent='等待时间已到，正在核对服务器状态…';}}
  function schedulePoll(){clearTimeout(pollTimer);if(layer)pollTimer=setTimeout(async()=>{pollTimer=0;if(layer&&!busy)await refresh();if(layer)schedulePoll();},state?.lobby?1500:5000);}
  function checkPeople(rows,exact){if(!Array.isArray(rows)||rows.length<1||rows.length>3||(exact&&rows.length!==3))return false;const accounts=rows.map(row=>String(row?.account||''));return accounts.every(Boolean)&&new Set(accounts).size===accounts.length&&accounts.includes(account);}
  function accept(data){
    const next=data?.oath,latest=currentProfile();
    if(!next||!data.profile||String(data.profile.account)!==account||!Number.isFinite(data.serverTime))throw Error('结义状态与当前账号不匹配，请重新打开');
    if(next.rules?.scene!==SCENE||int(next.rules?.waitMs)!==30000||int(next.rules?.protectionMonths)!==3)throw Error('结义规则暂时无法读取');
    if(next.group&&!checkPeople(next.group.members,true))throw Error('结义关系成员不完整，请刷新');
    if(next.lobby&&!checkPeople(next.lobby.members,false))throw Error('等待房间成员不匹配，请刷新');
    if(next.group&&next.lobby)throw Error('结义状态冲突，请刷新');
    if(Number.isInteger(latest?.revision)&&Number.isInteger(data.profile.revision)&&data.profile.revision<latest.revision)return false;
    if(Number.isInteger(state?.revision)&&Number.isInteger(next.revision)&&next.revision<state.revision)return false;
    const previousLobby=state?.lobby?.id,previousGroup=state?.group?.id;
    state={...next,invitations:Array.isArray(next.invitations)?next.invitations:[],candidates:Array.isArray(next.candidates)?next.candidates:[]};
    clockServer=data.serverTime;clockLocal=clock();lastProfileOath=signature(data.profile);
    profile=root.BoxAPI.adopt?.(data.profile)||currentProfile()||data.profile;
    if(previousLobby&&state.group?.lobbyId===previousLobby&&state.group.id!==previousGroup&&mode!=='ceremony'&&mode!=='success')startCeremony(state.group);
    else if(mode==='ceremony'||mode==='success'){
      if(!state.group||String(state.group.id)!==String(ceremonyGroup?.id)){clearAnimation();mode=state.group?'detail':state.lobby?'waiting':'entry';render();}
      else render();
    }else{
      if(state.group){if(!['rename','token','dissolve'].includes(mode)||String(state.group.id)!==String(previousGroup))mode='detail';}
      else mode=state.lobby?'waiting':'entry';
      render();
    }
    return true;
  }
  async function refresh({retry=false}={}){
    if(!layer||busy||!inRanch())return null;
    const epoch=generation,who=account,version=++readVersion;
    try{
      const data=await root.BoxAPI.request('/api/oaths',{adoptProfile:false});
      if(!live(epoch,who)||version!==readVersion)return null;
      if(!accept(data)){if(!retry)return refresh({retry:true});report('结义状态正在更新，请稍后刷新',true);return null;}
      report('');return data;
    }catch(error){if(live(epoch,who)&&version===readVersion){report(error.message||'结义状态读取失败，请刷新',true);render();}return null;}
  }
  function ticketKey(action,fields){return account+':'+action+':'+JSON.stringify(fields);}
  function requestId(key){let value=tickets.get(key);if(!value){value=root.crypto.randomUUID();tickets.set(key,value);}return value;}
  function receiptValid(data,action,fields,nonce){
    const receipt=data?.receipt;if(!receipt||!receipt.id||String(receipt.action)!==action||String(receipt.requestId)!==nonce)return false;
    for(const key of ['groupId','lobbyId','invitationId'])if(fields[key]!==undefined&&receipt[key]!==undefined&&String(fields[key])!==String(receipt[key]))return false;
    if(action==='form'&&(!data.formation||String(data.formation.receiptId)!==String(receipt.id)||String(data.formation.groupId)!==String(data.oath?.group?.id)||String(data.oath?.group?.lobbyId)!==String(fields.lobbyId)))return false;
    return true;
  }
  async function action(actionName,fields={}){
    if(busy||!layer||!inRanch()||!state)return false;
    const epoch=generation,who=account,key=ticketKey(actionName,fields),nonce=requestId(key);busy=true;readVersion++;const version=readVersion;render();report('正在等待服务器确认…');let reread=false;
    try{
      const data=await root.BoxAPI.request('/api/oaths/action',{method:'POST',body:{action:actionName,...fields,requestId:nonce},adoptProfile:false});
      if(!live(epoch,who)||version!==readVersion)return false;
      if(!receiptValid(data,actionName,fields,nonce))throw Error('没有收到有效的结义回执，请重试');
      if(!accept(data)){tickets.delete(key);reread=true;report('操作已收到回执，正在核对最新关系…');return true;}
      tickets.delete(key);
      if(actionName==='form')startCeremony(state.group);
      else if(actionName==='rename'){renameDraft='';mode='detail';}
      else if(actionName==='buyToken')mode='token';
      else if(actionName==='dissolve'){mode='entry';renameDraft='';}
      else if(actionName==='leaveLobby')mode=state.group?'detail':'entry';
      report(data.message||'操作已确认');return true;
    }catch(error){
      if(live(epoch,who)&&version===readVersion){report(error.message||'暂未收到回执，请重试',true);reread=['OATH_LOBBY_EXPIRED','OATH_LOBBY_UNAVAILABLE','OATH_GROUP_UNAVAILABLE','OATH_NOT_READY','OATH_FRIENDSHIP_REQUIRED','OATH_SCENE_REQUIRED'].includes(error.code);}
      return false;
    }finally{
      if(live(epoch,who)&&version===readVersion){busy=false;render();if(reread||changePending){changePending=false;await refresh();}schedulePoll();}
    }
  }
  function canForm(){const lobby=state?.lobby;return !!lobby&&lobby.canForm===true&&remaining()>0&&checkPeople(lobby.members,true)&&lobby.members.every(row=>row.ready===true);}
  function portrait(user){
    const holder=node('div','oath-portrait');holder.setAttribute('aria-hidden','true');const source=$('#bpAvatar');
    if(!source?.cloneNode||!user?.skin){holder.append(node('span','oath-portrait-missing','?'));return holder;}
    const avatar=source.cloneNode(true);avatar.removeAttribute('id');for(const child of avatar.querySelectorAll('[id]'))child.removeAttribute('id');avatar.className='sprite wear oath-avatar';avatar.removeAttribute('style');root.BoxAvatarActions?.stop?.(avatar);
    for(const child of avatar.querySelectorAll('.name,.uid,.msg,.emojiBox,.holoPlaceholder'))child.remove();
    const skin=String(user.skin);if(/^(#[\da-f]{3,8}|lightblue|lightgreen|pink|orange|yellow|red|blue|green|purple|white|black)$/i.test(skin))for(const part of avatar.querySelectorAll('.spriteFace,.spriteMouth,.native-avatar-skin'))part.style.fill=skin;
    const wear=avatar.querySelector('.wearBox');if(wear){wear.replaceChildren();wear.removeAttribute('style');wear.dataset.localHat='default';}
    holder.append(avatar);const cap=String(user.cap||user.outfit?.hat||'default');root.BoxInventory?.applyHat?.(avatar,cap,0);
    const ready=root.BoxInventory?.ready;if(ready?.then)ready.then(()=>{if(holder.isConnected&&holder.contains(avatar))root.BoxInventory.applyHat(avatar,cap,0);});
    return holder;
  }
  function memberCard(user,index,{ready=false,detail=false}={}){
    const card=node('div','oath-member');card.dataset.slot=String(index);if(detail)card.classList.add('oath-detail-member');
    if(user){card.dataset.account=String(user.account);card.append(portrait(user),node('span','oath-member-name',user.name),node('span','oath-member-account','盒号 '+user.account));
      if(ready){const own=String(user.account)===account;const pill=own?button(user.ready?'已确定结义':'准备好了','oath-ready',()=>{if(!busy&&state.lobby?.canReady&&remaining()>0)action('ready',{lobbyId:state.lobby.id});}):node('span','oath-ready',user.ready?'已确定结义':'等待确认');pill.dataset.ready=String(user.ready===true);if(own){pill.id='oathReady';pill.disabled=busy||user.ready||!state?.lobby?.canReady||remaining()===0;}card.append(pill);}
    }else{card.append(node('div','oath-portrait oath-empty-portrait','…'),node('span','oath-member-name','等待朋友加入'),node('span','oath-ready','等待加入'));}
    return card;
  }
  function closeControl(){const exit=button('×','oath-close',close);exit.setAttribute('aria-label','关闭桃园结义');return exit;}
  function ruleText(className='oath-rules'){const text=node('p',className);text.append(node('span','','加入的小盒子，需要仔细确认，是不是你想结义的朋友。'),node('br'),node('span','','结义成功 '),node('b','','3'),node('span','',' 个月内不得解除关系。'));return text;}
  function entry(){
    panel.className='oath-panel oath-wait-panel oath-entry';panel.append(closeControl(),node('h2','oath-title','桃园结义'));
    const intro=node('p','oath-entry-intro','和两位真实好友一起到牧场，三个人各自确认后结义。');panel.append(intro);
    const rows=node('div','oath-invitations');
    for(const item of state?.invitations||[]){const row=node('div','oath-invitation');row.append(node('span','',String(item.host?.name||'朋友')+'（'+String(item.host?.account||'')+'）邀请你结义'));
      const join=button('加入','oath-orange',()=>action('join',{invitationId:String(item.id)}));const decline=button('拒绝','oath-small',()=>action('decline',{invitationId:String(item.id)}));join.disabled=decline.disabled=busy||num(item.expiresAt)<=now();row.append(join,decline);rows.append(row);}
    if(state&&!rows.children.length)rows.append(node('p','','目前没有收到结义邀请'));panel.append(rows);
    const create=button(busy?'确认中…':'召集朋友','oath-orange oath-create',()=>action('create'));create.disabled=busy||!state;panel.append(create,ruleText());
  }
  function waiting(){
    const lobby=state.lobby;panel.className='oath-panel oath-wait-panel';panel.append(closeControl());
    const title=node('h2','oath-title','等待你的朋友加入…… ');const countdown=node('span','oath-countdown',remaining());countdown.id='oathCountdown';title.append(countdown);panel.append(title);
    const slots=node('div','oath-members');for(let i=0;i<3;i++)slots.append(memberCard(lobby.members.find(row=>row.slot===i)||(!lobby.members.some(row=>Number.isInteger(row.slot))?lobby.members[i]:null),i,{ready:true}));panel.append(slots);
    const invite=node('div','oath-invite-controls');
    if(lobby.canInvite){const candidates=state.candidates.filter(row=>row.account&&String(row.account)!==account&&!lobby.members.some(person=>String(person.account)===String(row.account)));
      if(!candidates.some(row=>String(row.account)===selectedRecipient))selectedRecipient=String(candidates[0]?.account||'');
      const select=node('select','oath-candidates');select.id='oathCandidates';select.setAttribute('aria-label','选择同在牧场的真实好友');const placeholder=node('option','',candidates.length?'请选择好友':'暂无可邀请的牧场好友');placeholder.value='';select.append(placeholder);for(const row of candidates){const option=node('option','',row.name+'（'+row.account+'）');option.value=String(row.account);select.append(option);}select.value=selectedRecipient;select.disabled=busy||!candidates.length||remaining()===0;select.addEventListener('change',()=>{selectedRecipient=select.value;});
      const send=button('邀请','oath-small',()=>{if(selectedRecipient&&candidates.some(row=>String(row.account)===selectedRecipient)&&remaining()>0)action('invite',{lobbyId:lobby.id,recipient:selectedRecipient});});send.disabled=busy||!candidates.length||remaining()===0;invite.append(select,send);
    }else invite.append(node('span','','等待朋友们分别确认…'));
    const leave=button('退出等待','oath-small',()=>action('leaveLobby',{lobbyId:lobby.id}));leave.disabled=busy;invite.append(leave);panel.append(invite,ruleText());
    const hint=node('p','oath-expiry','');hint.id='oathExpiry';panel.append(hint);
    const form=button('结义','oath-fan',()=>{if(canForm())action('form',{lobbyId:state.lobby.id});});form.id='oathForm';form.disabled=busy||!canForm();panel.append(form);countClock();
  }
  function groupPeople(group){const self=group.members.find(row=>String(row.account)===account);return [self,...group.members.filter(row=>String(row.account)!==account)];}
  function dateText(value){const date=new Date(value);if(!Number.isFinite(date.getTime()))return '以服务器时间为准';return date.getFullYear()+'年'+(date.getMonth()+1)+'月'+date.getDate()+'日';}
  function detail(){
    const group=state.group;panel.className='oath-panel oath-detail-panel';panel.append(closeControl());
    const rename=button('修改','oath-orange oath-rename-open',()=>{renameDraft=String(group.name||'');mode='rename';render();});rename.disabled=busy||!group.canRename;panel.append(rename,node('h2','oath-group-name',group.name||'桃园结义'));
    const people=node('div','oath-detail-members');groupPeople(group).forEach((person,index)=>people.append(memberCard(person,index,{detail:true})));panel.append(people);
    panel.append(node('p','oath-current-title','称号：'+String(group.title||'桃园结义')));
    const rules=node('p','oath-detail-rules');rules.append(node('span','','结义关系 '),node('b','','3'),node('span','',' 个月内不得解除。保护期内，请使用“割袍断义”令牌。'),node('br'),node('span','oath-protected-date','保护截止：'+dateText(group.protectedUntil)));panel.append(rules);
    const token=button('割袍断义','oath-token-open',()=>{mode='dissolve';render();});const icon=node('span','oath-token-icon');icon.setAttribute('aria-hidden','true');token.append(icon);token.disabled=busy;panel.append(token);
    const replay=button('重看拜礼','oath-small oath-replay',()=>startCeremony(group));replay.disabled=busy;panel.append(replay);
    panel.append(node('p','oath-share-boundary','原版经验分享规则尚未恢复，当前不发分享经验。'));
  }
  function subPanel(title){panel.className='oath-panel oath-wait-panel oath-subpanel';panel.append(closeControl(),node('h2','oath-title',title));}
  function back(){if(!busy){mode=state?.group?'detail':state?.lobby?'waiting':'entry';render();report('');}}
  function rename(){
    subPanel('修改结义名称');const form=node('form','oath-rename-form');form.addEventListener('submit',event=>{event.preventDefault();event.stopPropagation();submitRename();});
    const input=node('input','oath-rename-input');input.id='oathRenameInput';input.type='text';input.maxLength=(int(state.rules.nameMaxLength)||12)*2;input.value=renameDraft;input.setAttribute('aria-label','结义名称');input.disabled=busy;input.addEventListener('input',()=>{renameDraft=input.value;});
    form.append(node('label','','结义名称'),input,node('p','','最多 '+int(state.rules.nameMaxLength)+' 个字，保存后称号由服务器更新。'));
    const submit=node('button','oath-orange','确定');submit.type='submit';submit.disabled=busy||!state.group.canRename;const cancel=button('取消','oath-small',back);cancel.disabled=busy;form.append(submit,cancel);panel.append(form);
  }
  function submitRename(){const name=String($('#oathRenameInput')?.value||'').trim(),max=int(state?.rules?.nameMaxLength);if(!name||Array.from(name).length>max){report('请输入 1～'+max+' 个字的名称',true);return;}renameDraft=name;if(state.group?.canRename)action('rename',{groupId:state.group.id,name});}
  function tokenRules(){const token=state?.rules?.token;return token?.id==='12129'&&token.currency==='coins'&&num(token.price)===5000?token:null;}
  function token(){
    subPanel('割袍断义');const token=tokenRules();panel.append(node('span','oath-token-preview'),node('p','oath-token-price',token?'5000 盒币 / 枚':'令牌价格暂时无法读取'),node('p','oath-token-owned','你拥有 '+int(state.tokenOwned)+' 枚令牌'));
    const controls=node('div','oath-token-controls');const input=node('input','oath-token-quantity');input.id='oathTokenQuantity';input.type='number';input.min='1';input.max=String(Math.max(1,99-int(state.tokenOwned)));input.step='1';input.value=String(tokenQuantity);input.setAttribute('aria-label','购买割袍断义数量');input.disabled=busy;input.addEventListener('input',()=>{const value=Number(input.value);if(Number.isInteger(value)&&value>=1&&value<=99){tokenQuantity=value;$('#oathTokenCost').textContent='合计：'+value*5000+' 盒币';}});controls.append(input);panel.append(controls);const total=node('p','oath-token-total','合计：'+tokenQuantity*5000+' 盒币');total.id='oathTokenCost';panel.append(total);
    const buy=button(busy?'确认中…':'购买','oath-orange oath-token-buy',()=>{const quantity=Number(input.value),key=ticketKey('buyToken',{quantity});if(!Number.isInteger(quantity)||quantity<1||quantity>99||(!tickets.has(key)&&quantity>99-int(state.tokenOwned))){report('令牌总数最多 99 枚，请检查购买数量',true);return;}if(!tickets.has(key)&&num(currentProfile()?.coins)<quantity*5000){report('盒币不足，无法购买令牌',true);return;}tokenQuantity=quantity;action('buyToken',{quantity});});
    const pending=tickets.has(ticketKey('buyToken',{quantity:tokenQuantity}));buy.disabled=busy||!token||(!pending&&(int(state.tokenOwned)>=99||num(currentProfile()?.coins)<5000));const cancel=button('返回关系','oath-small',back);cancel.disabled=busy;panel.append(buy,cancel);
  }
  function dissolve(){
    subPanel('解除结义关系');const group=state.group;panel.append(node('p','oath-dissolve-people',groupPeople(group).map(row=>row.name+'（'+row.account+'）').join('、')),
      node('p','oath-dissolve-copy',group.requiresToken?'关系仍在保护期内，确认解除会消耗 1 枚割袍断义令牌。':'保护期结束。是否确认解除三人的结义关系？'),node('p','oath-token-owned','拥有令牌：'+int(state.tokenOwned)),node('p','oath-protected-date','保护截止：'+dateText(group.protectedUntil)));
    const confirm=button(busy?'确认中…':'确认解除','oath-orange oath-dissolve-confirm',()=>{if(group.canDissolve&&(!group.requiresToken||int(state.tokenOwned)>0))action('dissolve',{groupId:group.id,useToken:group.requiresToken===true});});confirm.disabled=busy||!group.canDissolve||(group.requiresToken&&int(state.tokenOwned)<1);const cancel=button('取消','oath-small',back);cancel.disabled=busy;panel.append(confirm,cancel);
    if(group.requiresToken){const buy=button('购买割袍断义','oath-small oath-token-shop',()=>{tokenQuantity=1;mode='token';render();});buy.disabled=busy;panel.append(buy);}
  }
  function startCeremony(group){
    if(!group||!checkPeople(group.members,true)||!layer)return false;clearAnimation();ceremonyGroup=group;seenCeremonies.add(account+':'+group.id);mode='ceremony';phase='bow';render();const epoch=generation,who=account,id=String(group.id);
    for(const [delay,next] of [[2100,'bowls'],[4300,'swords'],[6900,'success']]){
      const timer=setTimeout(()=>{animationTimers.delete(timer);if(!live(epoch,who)||String(state?.group?.id)!==id||String(ceremonyGroup?.id)!==id)return;phase=next;if(next==='success')mode='success';render();},delay);animationTimers.add(timer);
    }
    return true;
  }
  function ceremony(){
    panel.className='oath-panel oath-ceremony';panel.dataset.phase=phase;panel.append(closeControl());const altar=node('div','oath-altar');altar.setAttribute('aria-hidden','true');panel.append(altar);
    const actors=node('div','oath-ceremony-members');ceremonyGroup.members.forEach((person,index)=>{const sprite=node('div','oath-ceremony-member');sprite.dataset.slot=String(index);const pose=node('span','oath-actor');pose.setAttribute('aria-hidden','true');const name=node('span','oath-banner',person.name);sprite.append(pose,name);actors.append(sprite);});panel.append(actors,node('p','oath-ceremony-verse',phase==='swords'?'不求同年同月同日注册，但求同年同月同日登陆。':'桃园结义，共赴盒子世界。'));
    panel.append(button('查看关系','oath-small oath-skip',()=>{clearAnimation();mode='detail';render();}));
  }
  function success(){
    panel.className='oath-panel oath-ceremony oath-success';panel.append(closeControl(),node('h2','oath-success-title','结义成功'),node('p','oath-success-award','获得“'+String(state.group?.title||'桃园结义')+'”称号'),node('p','oath-success-names',state.group.members.map(row=>row.name).join(' · ')),node('p','oath-success-boundary','原版经验分享规则尚未恢复，当前不发分享经验。'),button('查看结义关系','oath-orange',()=>{clearAnimation();mode='detail';render();}));
  }
  function render(){
    if(!panel||!layer)return;const active=document.activeElement,focusId=panel.contains(active)?active?.id:'',selection=typeof active?.selectionStart==='number'?[active.selectionStart,active.selectionEnd]:null;panel.replaceChildren();layer.dataset.mode=mode;
    if(!state){panel.className='oath-panel oath-wait-panel';panel.append(closeControl(),node('h2','oath-title','桃园结义'),node('p','oath-loading','正在读取真实结义状态…'),button('刷新','oath-orange oath-retry',()=>refresh()));return;}
    if(mode==='ceremony'&&ceremonyGroup&&state.group)ceremony();
    else if(mode==='success'&&ceremonyGroup&&state.group)success();
    else if(state.group&&mode==='rename')rename();else if(state.group&&mode==='token')token();else if(state.group&&mode==='dissolve')dissolve();else if(state.group)detail();else if(state.lobby)waiting();else entry();
    if(focusId){const target=$('#'+focusId);if(target&&!target.disabled){target.focus({preventScroll:true});if(selection&&target.setSelectionRange)target.setSelectionRange(...selection);}}
  }
  async function open(){
    if(!initialized)init();if(!inRanch())return false;clearNotice();root.BoxGame?.stop?.();
    if(layer){await refresh();return true;}generation++;readVersion++;focusBefore=document.activeElement;layer=node('section','oath-layer');layer.id='oathLayer';layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');layer.setAttribute('aria-label','桃园结义');layer.addEventListener('pointerdown',stop);layer.addEventListener('click',stop);layer.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(['rename','token','dissolve'].includes(mode)&&!busy)back();else close();}});
    panel=node('div','oath-panel oath-wait-panel');panel.id='oathPanel';panel.tabIndex=-1;statusNode=node('p','oath-status');statusNode.id='oathStatus';statusNode.setAttribute('aria-live','polite');statusNode.hidden=true;layer.append(panel,statusNode);($('#mapContainer')||document.body).append(layer);render();panel.focus({preventScroll:true});clockTimer=setInterval(countClock,250);await refresh();if(layer)schedulePoll();return !!layer;
  }
  function sceneChanged(id){scene=String(id||'');if(scene!==SCENE){close();clearNotice();}}
  function handleHotspot(id){if(['oath_0','oath','taoyuan'].includes(String(id))){open();return true;}return false;}
  function onRealtime(packet){
    if(!packet||!['oath-changed','oath-state','oath-invitation'].includes(packet.type)||!inRanch())return false;
    if(packet.account&&String(packet.account)!==account)return false;
    if(layer){if(busy){changePending=true;return true;}readVersion++;clearTimeout(eventTimer);eventTimer=setTimeout(()=>{eventTimer=0;if(layer&&!busy)refresh();},100);}
    else if(!notice){notice=button('收到结义消息，点击查看','oath-notice',open);notice.id='oathNotice';($('#mapContainer')||document.body).append(notice);}return true;
  }
  function onChange(message){return onRealtime({...message,type:'oath-changed'});}
  function init(options={}){profile=options.profile||currentProfile();const next=String(profile?.account||'');if(account&&account!==next){close();clearNotice();tickets.clear();seenCeremonies.clear();}account=next;scene=String(root.BoxScenes?.current||profile?.scene||'');lastProfileOath=signature(profile);initialized=!!account;return initialized;}
  root.addEventListener('box:profile',event=>{
    const value=event.detail;if(!value?.account)return;const next=String(value.account),sig=signature(value);
    if(account&&next!==account){close();clearNotice();tickets.clear();seenCeremonies.clear();profile=value;account=next;lastProfileOath=sig;initialized=true;return;}
    profile=value;account=next;if(sig!==lastProfileOath){lastProfileOath=sig;if(layer){if(busy)changePending=true;else{readVersion++;clearTimeout(eventTimer);eventTimer=setTimeout(()=>{eventTimer=0;if(layer&&!busy)refresh();},100);}}}
  });
  root.addEventListener('box:scenechanged',event=>sceneChanged(event.detail?.id));
  root.addEventListener('box:oath-changed',event=>onChange(event.detail||{}));
  root.addEventListener('pagehide',()=>{close();clearNotice();tickets.clear();seenCeremonies.clear();initialized=false;});
  root.BoxOath={init,open,close,refresh,sceneChanged,handleHotspot,onRealtime,onChange,get visible(){return !!layer;},get initialized(){return initialized;}};
})(window);
