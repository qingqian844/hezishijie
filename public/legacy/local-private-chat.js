/* Recording m24–m29: right-hand maimai conversation and blue/cream notice.
 * Only authenticated HTTP acknowledgements / WS records enter the history.
 * Durable delivery, accepted-friend permission and read receipts are local rules. */
(function(root){
  'use strict';
  const $=selector=>document.querySelector(selector),threads=new Map(),tabs=[];
  let owner='',initialized=false,generation=0,summaryVersion=0,summaryTimer=0,latestRevision=-1;
  let summary={threads:[],unread:0,revision:-1},active='',panel=null,badge=null,toast=null,toastTimer=0;
  let knownFriends=null,friendRevision=-1,notifications=true;
  const account=()=>String(root.BoxAPI?.getProfile?.()?.account||'');
  const validAccount=value=>typeof value==='string'&&/^\d{1,9}$/.test(value);
  const integer=value=>Number.isSafeInteger(value)&&value>=0?value:0;
  const moderationRejected=error=>['MODERATION_MUTED','MODERATION_IP_BANNED'].includes(error?.code);
  const text=value=>String(value||'').replace(/[\u0000-\u001f\u007f-\u009f]/g,'').trim();
  function node(tag,cls,value){const el=document.createElement(tag);if(cls)el.className=cls;if(value!==undefined)el.textContent=String(value);return el;}
  function button(label,cls,fn){const el=node('button',cls,label);el.type='button';el.addEventListener('click',event=>{event.stopPropagation();if(!el.disabled)fn(event);});return el;}
  function request(path,options={}){return root.BoxAPI.request(path,{...options,adoptProfile:false});}
  function stop(event){event.stopPropagation();}
  function current(token,who){return initialized&&token===generation&&who===owner&&who===account();}
  function revision(value){if(Number.isSafeInteger(value)&&value>=0)latestRevision=Math.max(latestRevision,value);}
  function responseRevision(data){revision(data.revision);revision(data.revisions?.[owner]);}
  function conversation(peer){
    if(!threads.has(peer))threads.set(peer,{peer:{account:peer,name:root.BoxSocial?.friends?.find(row=>row.account===peer)?.name||peer},messages:new Map(),retractedIds:new Set(),draft:'',ticket:null,sending:false,loaded:false,error:'',loadVersion:0,loadPromise:null,readThroughId:0,peerReadThroughId:0,readBusy:false,queuedRead:0,epoch:0});
    return threads.get(peer);
  }
  function validMessage(message,peer){
    if(!message||!Number.isSafeInteger(message.id)||message.id<1||typeof message.text!=='string'||!message.text||Array.from(message.text).length>120)return false;
    const sender=message.sender?.account,recipient=message.recipient?.account;
    return sender===owner&&recipient===peer||sender===peer&&recipient===owner;
  }
  function merge(thread,message){
    if(!validMessage(message,thread.peer.account))return false;
    const prior=thread.messages.get(message.id),copy={...message,sender:{...message.sender},recipient:{...message.recipient}};
    if(thread.retractedIds.has(message.id))copy.text='[内容已撤回]';
    if(prior&&(prior.sender.account!==copy.sender.account||prior.recipient.account!==copy.recipient.account||prior.requestId!==copy.requestId||prior.text!==copy.text))return false;
    if(prior?.readAt&&!copy.readAt)copy.readAt=prior.readAt;
    thread.messages.set(copy.id,copy);
    for(const id of [...thread.messages.keys()].sort((a,b)=>b-a).slice(40))thread.messages.delete(id);
    return !prior;
  }
  function status(thread,value,error=false){thread.error=error?String(value||''):'';if(active===thread.peer.account&&panel){const el=panel.querySelector('.pc-status');el.textContent=String(value||'');el.setAttribute('role',error?'alert':'status');}}
  function closeNotice(){clearTimeout(toastTimer);toastTimer=0;toast?.remove();toast=null;}
  function close(){rememberLog();panel?.remove();panel=null;active='';}
  function removeThread(peer,redraw=true){
    const thread=threads.get(peer);
    if(thread){thread.epoch++;thread.loadVersion++;threads.delete(peer);}
    const index=tabs.indexOf(peer);if(index!==-1)tabs.splice(index,1);
    if(active===peer)close();
    else if(redraw&&index!==-1&&panel)render();
    if(toast?.dataset.peer===peer)closeNotice();
  }
  function reset(){generation++;summaryVersion++;clearTimeout(summaryTimer);summaryTimer=0;close();closeNotice();badge?.remove();badge=null;for(const peer of threads.keys())removeThread(peer);summary={threads:[],unread:0,revision:-1};latestRevision=-1;knownFriends=null;friendRevision=-1;owner='';initialized=false;}
  function loadPreference(){try{notifications=root.localStorage?.getItem('box-private-notice:'+owner)!=='0';}catch{notifications=true;}}
  function savePreference(value){notifications=!!value;try{root.localStorage?.setItem('box-private-notice:'+owner,notifications?'1':'0');}catch{}}
  function settings(parent){
    const row=node('label','pc-settings'),check=node('input','');check.type='checkbox';check.checked=notifications;check.addEventListener('change',()=>savePreference(check.checked));row.append(check,document.createTextNode('提醒私聊消息'));parent.append(row);return row;
  }
  function notify(message,peer){
    if(!notifications)return;closeNotice();toast=node('aside','pc-toast');toast.dataset.peer=peer;toast.dataset.messageId=String(message.id);toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');toast.addEventListener('pointerdown',stop);toast.addEventListener('click',stop);
    const head=node('div','pc-toast-head'),icon=node('img','pc-toast-icon');icon.src='/legacy/UI/private-chat-notice-icon.png';icon.alt='';
    const closeButton=button('×','pc-toast-close',closeNotice);closeButton.setAttribute('aria-label','关闭私聊通知');head.append(icon,node('strong','',message.sender.name||peer),closeButton);
    const body=node('p','pc-toast-text',message.text),foot=node('div','pc-toast-foot'),options=node('div','pc-toast-options');options.hidden=true;settings(options);
    foot.append(button('设置','pc-text-link',()=>options.hidden=!options.hidden),button('发起聊天','pc-text-link',()=>{closeNotice();open(peer);}));toast.append(head,body,options,foot);($('#mapContainer')||document.body).append(toast);
    const later=()=>{clearTimeout(toastTimer);toastTimer=setTimeout(closeNotice,10000);};toast.addEventListener('pointerenter',()=>clearTimeout(toastTimer));toast.addEventListener('pointerleave',later);later();
  }
  function unreadFor(peer){return integer(summary.threads.find(row=>row.peer?.account===peer)?.unread);}
  function paintBadge(){
    if(!badge){badge=button('','pc-unread-badge',()=>{const row=summary.threads.find(item=>item.unread>0)||summary.threads[0];if(row)open(row.peer.account);});badge.id='privateChatUnread';badge.title='未读私聊';($('#mapContainer')||document.body).append(badge);}
    badge.textContent=String(integer(summary.unread));badge.hidden=!summary.unread;badge.setAttribute('aria-label',integer(summary.unread)+'条未读私聊');
    if(root.dispatchEvent&&root.CustomEvent)root.dispatchEvent(new root.CustomEvent('box:privatechatunread',{detail:{account:owner,unread:integer(summary.unread)}}));
  }
  // Open tabs are a view, not the history store. Closing a tab must not
  // delete an acknowledged record, unsent text, or a pending send receipt.
  function dismissTab(peer){
    if(!panel||peer!==active)return;
    const index=tabs.indexOf(peer);
    if(index!==-1)tabs.splice(index,1);
    const next=tabs[index]||tabs[index-1];
    if(next)open(next);
    else{close();root.BoxSocial?.open?.();}
  }
  function tabStrip(strip){
    const list=node('div','pc-tabs');
    list.setAttribute('role','tablist');list.setAttribute('aria-label','正在聊天的好友');
    function jump(delta){
      if(tabs.length<2)return;
      open(tabs[(tabs.indexOf(active)+delta+tabs.length)%tabs.length]);
    }
    for(const peer of tabs){
      const row=threads.get(peer);if(!row)continue;
      const tab=button('','pc-tab',()=>open(peer)),unread=unreadFor(peer);
      const title=row.peer.name+'（'+peer+'）';
      tab.title=title;tab.dataset.peer=peer;tab.setAttribute('role','tab');
      tab.setAttribute('aria-label',title+(unread?'，'+unread+' 条未读':''));
      tab.setAttribute('aria-selected',String(active===peer));tab.tabIndex=active===peer?0:-1;
      const icon=node('span','pc-tab-face');icon.setAttribute('aria-hidden','true');tab.append(icon);
      if(unread)tab.append(node('span','pc-tab-unread',unread>99?'99+':unread));
      tab.addEventListener('keydown',event=>{
        if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
        event.preventDefault();stop(event);jump(event.key==='ArrowLeft'?-1:1);
      });
      list.append(tab);
    }
    const previous=button('◀','pc-previous',()=>jump(-1)),next=button('▶','pc-next',()=>jump(1));
    previous.setAttribute('aria-label','上一个会话');next.setAttribute('aria-label','下一个会话');
    previous.disabled=next.disabled=tabs.length<2;
    strip.replaceChildren(previous,list,next);
    const selected=list.children[tabs.indexOf(active)];
    if(selected&&list.clientWidth)list.scrollLeft=Math.max(0,selected.offsetLeft-(list.clientWidth-selected.offsetWidth)/2);
  }
  function atEnd(log){
    return !log?.clientHeight||log.scrollHeight-log.clientHeight-log.scrollTop<8;
  }
  function rememberLog(){
    const log=panel?.querySelector('.pc-log'),thread=threads.get(log?.dataset.peer);
    if(thread)thread.scroll=atEnd(log)?null:log.scrollTop;
  }
  function mount(){
    if(panel)return;
    panel=node('section','pc-panel');panel.id='privateChat';panel.setAttribute('role','dialog');panel.setAttribute('aria-label','唛唛私聊');
    panel.addEventListener('pointerdown',stop);panel.addEventListener('click',stop);
    panel.addEventListener('keydown',event=>{
      stop(event);
      if(event.key==='Escape'&&!event.isComposing&&event.keyCode!==229&&panel.querySelector('.pc-input')?.dataset.composing!=='1'){event.preventDefault();close();}
    });
    ($('#mapContainer')||document.body).append(panel);
  }
  function buildPanel(thread){
    const peer=thread.peer.account;
    panel.dataset.peer=peer;panel.replaceChildren();
    const head=node('div','pc-head'),face=node('img','pc-face');
    face.src='/legacy/UI/bb_button/maimai.png';face.alt='';
    head.append(face,node('strong','','唛唛'),button('好友名单','pc-back',()=>{close();root.BoxSocial?.open?.();}),button('×','pc-close',close));
    head.querySelector('.pc-close').setAttribute('aria-label','关闭私聊');panel.append(head);
    const strip=node('div','pc-strip'),paper=node('section','pc-paper');
    const title=button('','pc-peer-title',()=>root.BoxSocial?.openCard?.(peer));
    const remove=button('×','pc-tab-close',()=>dismissTab(peer));
    const titleBar=node('div','pc-title-row');
    titleBar.append(title,remove);paper.append(titleBar);panel.append(strip,paper);
    const log=node('div','pc-log');log.dataset.peer=peer;
    log.setAttribute('role','log');log.setAttribute('aria-live','polite');paper.append(log);
    const form=node('form','pc-compose'),input=node('textarea','pc-input');
    input.value=thread.draft;input.maxLength=240;input.placeholder='在此输入消息';
    input.setAttribute('aria-label','给 '+thread.peer.name+' 的私聊消息');input.disabled=!thread.loaded;
    const live=()=>active===peer&&panel?.querySelector('.pc-input')===input;
    input.addEventListener('compositionstart',()=>{input.dataset.composing='1';});
    input.addEventListener('compositionend',()=>{
      if(!live())return;
      input.dataset.composing='';thread.draft=input.value;
      if(input.dataset.redraw==='1'){render();markVisibleRead(thread);}
    });
    input.addEventListener('input',()=>{if(live())thread.draft=input.value;});
    input.addEventListener('keydown',event=>{
      if(live()&&event.key==='Enter'&&!event.shiftKey&&!event.isComposing&&event.keyCode!==229&&input.dataset.composing!=='1'){
        event.preventDefault();send(thread);
      }
    });
    form.addEventListener('submit',event=>{event.preventDefault();if(live()&&input.dataset.composing!=='1')send(thread);});
    const sendButton=node('button','pc-send');sendButton.type='submit';
    form.append(input,sendButton,node('span','pc-enter-help','按回车键发送'));panel.append(form);
    const foot=node('div','pc-foot'),options=node('div','pc-options');options.hidden=true;settings(options);
    foot.append(button('找朋友','pc-find',()=>{close();root.BoxSocial?.findFriends?.();}),
      button('聊天记录','pc-text-link',()=>loadThread(thread,true).catch(()=>{})),
      button('设置','pc-text-link',()=>options.hidden=!options.hidden));panel.append(foot,options);
    panel.append(node('div','pc-status'));
    const latest=button('回到最新消息 ↓','pc-latest',()=>{
      if(!live())return;
      log.scrollTop=log.scrollHeight;thread.scroll=null;latest.hidden=true;markVisibleRead(thread);
    });
    paper.append(latest);
    log.addEventListener('scroll',()=>{
      if(!live())return;
      latest.hidden=atEnd(log);
      if(latest.hidden)markVisibleRead(thread);
    });
  }
  function render(){
    const thread=threads.get(active);if(!panel||!thread)return;
    const peer=thread.peer.account,same=panel.dataset.peer===peer;
    const oldInput=same?panel.querySelector('.pc-input'):null;
    // Never detach the focused textarea on a realtime echo, read receipt
    // or summary refresh. Defer redrawing until the IME has committed.
    if(oldInput?.dataset.composing==='1'){oldInput.dataset.redraw='1';return;}
    rememberLog();
    if(!same)buildPanel(thread);
    tabStrip(panel.querySelector('.pc-strip'));
    const title=panel.querySelector('.pc-peer-title');
    title.textContent=thread.peer.name+'（'+peer+'）';
    title.title='查看 '+thread.peer.name+' 的名片';title.setAttribute('aria-label',title.title);
    panel.querySelector('.pc-tab-close').setAttribute('aria-label','关闭与 '+thread.peer.name+' 的会话');
    const input=panel.querySelector('.pc-input'),sendButton=panel.querySelector('.pc-send');
    if(input.value!==thread.draft)input.value=thread.draft;
    input.setAttribute('aria-label','给 '+thread.peer.name+' 的私聊消息');input.disabled=!thread.loaded;
    sendButton.textContent=thread.sending?'发送中…':'发送';
    sendButton.disabled=thread.sending||!thread.loaded;
    status(thread,thread.error,!!thread.error);
    const log=panel.querySelector('.pc-log');
    log.setAttribute('aria-label','与 '+thread.peer.name+' 的私聊记录');
    log.replaceChildren();
    if(!thread.loaded)log.append(node('p','pc-loading',thread.error||'正在读取聊天记录…'));
    else if(!thread.messages.size)log.append(node('p','pc-empty',''));
    for(const message of [...thread.messages.values()].sort((a,b)=>a.id-b.id)){
      const mine=message.sender.account===owner,row=node('article','pc-message '+(mine?'mine':'other'));row.dataset.messageId=String(message.id);
      const time=Number.isFinite(message.createdAt)?new Date(message.createdAt).toLocaleTimeString('zh-CN',{hour12:false}):'';
      const label=node('div','pc-message-head');label.append(node('span','',message.sender.name||message.sender.account),node('time','',time));if(mine&&message.readAt)label.append(node('small','pc-read','已读'));row.append(label);
      const line=node('p','pc-message-text','· '+message.text);
      line.addEventListener('click',()=>{
        if(active!==peer||thread.sending||message.text==='[内容已撤回]')return;
        const input=panel?.querySelector('.pc-input');
        if(input&&input.dataset.composing!=='1'){thread.draft=message.text;input.value=thread.draft;input.focus();}
      });
      row.append(line);log.append(row);
    }
    log.scrollTop=thread.scroll??log.scrollHeight;
    panel.querySelector('.pc-latest').hidden=atEnd(log);
  }
  function scheduleSummary(){if(!initialized)return;clearTimeout(summaryTimer);summaryTimer=setTimeout(()=>{summaryTimer=0;refresh().catch(()=>{});},100);}
  async function refresh(){
    if(!initialized)return false;const token=generation,who=owner,version=++summaryVersion;
    for(let attempt=0;attempt<2;attempt++){
      const data=await request('/api/private-chats');if(!current(token,who)||version!==summaryVersion)return false;
      if(data.owner?.account!==owner||!Array.isArray(data.threads)||!Number.isSafeInteger(data.revision)||!Number.isSafeInteger(data.unread)||data.unread<0)throw Error('私聊摘要没有完整载入');
      if(data.revision<latestRevision){if(attempt===0)continue;return false;}
      const rows=data.threads.filter(row=>validAccount(row.peer?.account)&&row.peer.account!==owner&&(!knownFriends||knownFriends.has(row.peer.account)));
      revision(data.revision);summary={threads:rows,unread:rows.length===data.threads.length?data.unread:rows.reduce((sum,row)=>sum+integer(row.unread),0),revision:data.revision};paintBadge();if(panel)render();return true;
    }
  }
  async function loadThread(thread,force=false){
    if(thread.loadPromise&&!force)return thread.loadPromise;
    const token=generation,who=owner,epoch=thread.epoch,version=++thread.loadVersion;
    const task=(async()=>{
      try{
        const data=await request('/api/private-chats/thread?peer='+encodeURIComponent(thread.peer.account)+'&limit=40');
        if(!current(token,who)||epoch!==thread.epoch||version!==thread.loadVersion||threads.get(thread.peer.account)!==thread)return false;
        if(data.peer?.account!==thread.peer.account||!Array.isArray(data.messages)||data.messages.some(message=>!validMessage(message,thread.peer.account)))throw Error('私聊记录没有完整载入');
        thread.peer={account:data.peer.account,name:String(data.peer.name||data.peer.account)};thread.loaded=true;thread.error='';for(const message of data.messages)merge(thread,message);thread.readThroughId=Math.max(thread.readThroughId,integer(data.readThroughId));thread.peerReadThroughId=Math.max(thread.peerReadThroughId,integer(data.peerReadThroughId));responseRevision(data);
        if(panel&&active===thread.peer.account){render();markVisibleRead(thread);}return true;
      }catch(error){
        if(!current(token,who)||epoch!==thread.epoch||version!==thread.loadVersion)return false;
        if(!moderationRejected(error)&&(error.code==='PRIVATE_CHAT_FORBIDDEN'||error.status===403||error.status===404)){removeThread(thread.peer.account);scheduleSummary();return false;}
        status(thread,error.message||'聊天记录暂时无法读取',true);if(active===thread.peer.account)render();return false;
      }finally{if(thread.loadVersion===version)thread.loadPromise=null;}
    })();thread.loadPromise=task;return task;
  }
  function acknowledge(thread,message,rawDraft,withdrawn=false){
    merge(thread,message);if(!withdrawn&&thread.draft===rawDraft)thread.draft='';thread.ticket=null;status(thread,withdrawn?'这条私聊已因违规撤回，草稿已保留。':'',withdrawn);if(active===thread.peer.account&&panel)render();scheduleSummary();
  }
  async function send(thread=threads.get(active)){
    if(!initialized||!thread||!thread.loaded||thread.sending||threads.get(thread.peer.account)!==thread)return false;
    const rawDraft=thread.draft,clean=text(rawDraft),points=Array.from(clean);
    if(!points.length||points.length>120||points.some(point=>point.length===1&&point.charCodeAt(0)>=0xd800&&point.charCodeAt(0)<=0xdfff)){status(thread,'请输入1至120个字的消息',true);return false;}
    if(!thread.ticket||thread.ticket.text!==clean){const nonce=root.crypto?.randomUUID?.();if(!nonce){status(thread,'浏览器暂时无法生成发送编号，请刷新后重试',true);return false;}thread.ticket={text:clean,requestId:nonce};}
    const payload={recipient:thread.peer.account,text:clean,requestId:thread.ticket.requestId},token=generation,who=owner,epoch=thread.epoch;thread.sending=true;status(thread,'');if(active===thread.peer.account)render();
    try{
      const data=await request('/api/private-chats/send',{method:'POST',body:payload});if(!current(token,who)||epoch!==thread.epoch||threads.get(thread.peer.account)!==thread)return false;
      const withdrawn=thread.retractedIds.has(data.message?.id);
      if(!validMessage(data.message,thread.peer.account)||data.message.sender.account!==owner||data.message.requestId!==payload.requestId||data.message.text!==clean&&!(withdrawn&&data.message.text==='[内容已撤回]'))throw Error('服务器没有返回这条消息的确认');
      responseRevision(data);acknowledge(thread,data.message,rawDraft,withdrawn);return true;
    }catch(error){
      if(!current(token,who)||epoch!==thread.epoch||threads.get(thread.peer.account)!==thread)return false;
      const confirmed=[...thread.messages.values()].find(message=>message.sender.account===owner&&message.requestId===payload.requestId&&(message.text===clean||thread.retractedIds.has(message.id)&&message.text==='[内容已撤回]'));
      if(confirmed){acknowledge(thread,confirmed,rawDraft,thread.retractedIds.has(confirmed.id));return true;}
      if(!moderationRejected(error)&&(error.code==='PRIVATE_CHAT_FORBIDDEN'||error.status===403||error.status===404)){removeThread(thread.peer.account);scheduleSummary();return false;}
      status(thread,error.message||'消息没有收到确认，可以重试',true);return false;
    }finally{if(current(token,who)&&epoch===thread.epoch&&threads.get(thread.peer.account)===thread){thread.sending=false;if(active===thread.peer.account&&panel)render();}}
  }
  function markVisibleRead(thread){
    if(!panel||account()!==owner||$('.social-card-overlay')||active!==thread.peer.account||document.visibilityState==='hidden'||!thread.loaded)return;
    const log=panel.querySelector('.pc-log');
    if(log?.dataset.peer!==active||!atEnd(log)||panel.querySelector('.pc-input')?.dataset.composing==='1')return;
    const latest=Math.max(0,...thread.messages.keys());if(latest<=thread.readThroughId)return;thread.queuedRead=Math.max(thread.queuedRead,latest);if(!thread.readBusy)markRead(thread);
  }
  async function markRead(thread){
    if(thread.readBusy||thread.queuedRead<=thread.readThroughId)return;const through=thread.queuedRead,token=generation,who=owner,epoch=thread.epoch;thread.readBusy=true;
    try{
      const data=await request('/api/private-chats/read',{method:'POST',body:{peer:thread.peer.account,throughId:through}});
      if(!current(token,who)||epoch!==thread.epoch||threads.get(thread.peer.account)!==thread)return;
      if(data.peer?.account!==thread.peer.account||integer(data.readThroughId)<through)throw Error('已读状态没有确认');
      thread.readThroughId=Math.max(thread.readThroughId,data.readThroughId);responseRevision(data);
      for(const message of thread.messages.values())if(message.sender.account===thread.peer.account&&message.id<=thread.readThroughId)message.readAt=Math.max(integer(message.readAt),integer(data.readAt))||message.readAt;
      scheduleSummary();
    }catch(error){if(current(token,who)&&epoch===thread.epoch)status(thread,error.message||'已读状态暂时无法同步',true);}
    finally{thread.readBusy=false;if(current(token,who)&&epoch===thread.epoch&&panel&&active===thread.peer.account&&thread.queuedRead>through)markRead(thread);}
  }
  async function open(value){
    if(!initialized)await init();const peer=typeof value==='object'?String(value?.account||''):String(value||'');
    if(!initialized||!validAccount(peer)||peer===owner||knownFriends&&!knownFriends.has(peer))return false;
    const thread=conversation(peer);
    if(!tabs.includes(peer))tabs.unshift(peer);
    active=peer;root.BoxSocial?.close?.();closeNotice();mount();render();
    const ok=await loadThread(thread);
    if(ok&&active===peer&&panel){
      markVisibleRead(thread);
      if(!$('.social-card-overlay')&&!root.matchMedia?.('(pointer: coarse)').matches)panel.querySelector('.pc-input')?.focus({preventScroll:true});
    }
    return ok;
  }
  function reconcileFriends(data){
    if(!initialized||!Array.isArray(data?.friends)||!Number.isSafeInteger(data.revision)||data.revision<friendRevision)return;
    friendRevision=data.revision;summaryVersion++;const blocked=new Set((data.blocks||[]).map(user=>String(user.account)));knownFriends=new Set(data.friends.filter(user=>!blocked.has(user.account)).map(user=>String(user.account)));
    for(const peer of [...threads.keys()])if(!knownFriends.has(peer))removeThread(peer,false);
    for(const friend of data.friends){const thread=threads.get(String(friend.account));if(thread)thread.peer={account:String(friend.account),name:String(friend.name||friend.account)};}
    const allowed=summary.threads.filter(row=>knownFriends.has(row.peer?.account));if(allowed.length!==summary.threads.length){summary={...summary,threads:allowed,unread:allowed.reduce((sum,row)=>sum+integer(row.unread),0)};paintBadge();}
    if(toast&&!knownFriends.has(toast.dataset.peer))closeNotice();scheduleSummary();if(panel)render();
  }
  function onRealtime(packet){
    if(!initialized||account()!==owner||!packet)return;
    if(packet.type==='moderation-retracted'){
      const id=packet.context?.id,peer=packet.context?.peer,thread=threads.get(peer);
      if(packet.account!==owner||packet.channel!=='privateChat'||!Number.isSafeInteger(id)||id<1||!validAccount(peer)||peer===owner||!thread||thread.retractedIds.has(id))return;
      const token=generation,who=owner,epoch=thread.epoch;thread.retractedIds.add(id);if(thread.retractedIds.size>300)thread.retractedIds.delete(thread.retractedIds.values().next().value);const old=thread.messages.get(id);if(old)thread.messages.set(id,{...old,text:'[内容已撤回]'});
      if(toast?.dataset.peer===peer&&toast.dataset.messageId===String(id))closeNotice();status(thread,'这条私聊已因违规撤回，草稿已保留。',true);if(panel&&active===peer)render();scheduleSummary();
      const task=loadThread(thread,true),version=thread.loadVersion;
      task.then(()=>{if(!current(token,who)||epoch!==thread.epoch||version!==thread.loadVersion||threads.get(peer)!==thread)return;status(thread,'这条私聊已因违规撤回，草稿已保留。',true);if(panel&&active===peer)render();});return;
    }
    if(packet.type==='private-chat-message'){
      const message=packet.message,peer=message?.sender?.account===owner?message.recipient?.account:message?.sender?.account;
      if(!validAccount(peer)||peer===owner||knownFriends&&!knownFriends.has(peer)||packet.peer&&packet.peer!==peer||!validMessage(message,peer))return;
      const thread=conversation(peer);if(thread.retractedIds.has(message.id)&&message.text!=='[内容已撤回]')return;const added=merge(thread,message);responseRevision(packet);
      if(active===peer&&panel){render();markVisibleRead(thread);}else if(added&&message.sender.account===peer&&message.id>thread.readThroughId)notify(message,peer);scheduleSummary();return;
    }
    if(packet.type==='private-chat-read'){
      const peer=String(packet.peer||''),thread=threads.get(peer),through=integer(packet.readThroughId);if(!thread||!through||![owner,peer].includes(packet.actor))return;
      responseRevision(packet);if(packet.actor===owner)thread.readThroughId=Math.max(thread.readThroughId,through);else thread.peerReadThroughId=Math.max(thread.peerReadThroughId,through);
      for(const message of thread.messages.values())if(message.id<=through&&message.sender.account===(packet.actor===owner?peer:owner))message.readAt=Math.max(integer(message.readAt),integer(packet.readAt))||message.readAt;
      if(panel&&active===peer)render();scheduleSummary();
    }
  }
  async function init(options={}){
    const who=String(options.profile?.account||account());if(!validAccount(who))return api;if(initialized&&who===owner)return api;reset();owner=who;initialized=true;loadPreference();refresh().catch(()=>{});return api;
  }
  async function reconnect(){const token=generation,who=owner;try{await refresh();if(!current(token,who))return false;const thread=threads.get(active);return thread?await loadThread(thread,true):true;}catch(error){const thread=threads.get(active);if(current(token,who)&&thread)status(thread,error.message||'私聊暂时无法重连',true);return false;}}
  root.addEventListener('box:profile',event=>{const value=event.detail?.profile||event.detail;if(initialized&&value?.account&&String(value.account)!==owner){reset();init({profile:value});}});
  root.addEventListener('box:logout',reset);
  root.addEventListener('pagehide',reset);
  root.addEventListener('pageshow',event=>{if(event.persisted&&!initialized)init();});
  document.addEventListener('visibilitychange',()=>{if(initialized&&document.visibilityState!=='hidden'){const thread=threads.get(active);if(thread)markVisibleRead(thread);refresh().catch(()=>{});}});
  function resumeReading(){
    const thread=threads.get(active);if(thread)markVisibleRead(thread);
  }
  const api={init,open,close,refresh,reconnect,onRealtime,reconcileFriends,unreadFor,resumeReading,get visible(){return !!panel;},get unread(){return integer(summary.unread);},get peers(){return [...threads.keys()];}};
  root.BoxPrivateChat=api;
})(globalThis);
