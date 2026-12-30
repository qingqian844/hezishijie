/* Local postal reconstruction. Artwork comes from the clean original GUI paper. */
(function(root){
  'use strict';
  const VERSION='local-postal-letter-v1',MAX_TEXT=500,PAGE_SIZE=20;
  const letterId=/^postal-letter:[a-f0-9-]{36}$/,receiptId=/^postal-send:[a-f0-9-]{36}$/;
  let options={},initialProfile=null,initialized=false,layer=null,panel=null,returnFocus=null,openedScope=null,generation=0,renderVersion=0;
  let view='compose',folder='inbox',catalog=null,listing=null,detail=null,busy=false,reading=false,notice='',errorNotice=false,unread=0;
  let draft={recipient:'',text:''},desiredPeer='',pendingSend=null,pages=[null],pageIndex=0;
  const controllers=new Set(),listeners=[];
  const retractedIds=new Set();
  const live=()=>typeof root.BoxAPI?.getProfile==='function'?root.BoxAPI.getProfile():initialProfile;
  function scope(){const p=live()||{},account=String(p.account||'');return {account,server:Number(p.server)||1,scene:String(root.BoxScenes?.current||root.BoxGame?.currentScene||root.BoxGame?.scene||p.scene||''),visitOwner:String(p.visitOwner||account),socialOwner:String(root.BoxSocial?.owner?.account||'')};}
  function sameScope(a,b=scope()){return !!a&&a.account===b.account&&a.server===b.server&&a.scene===b.scene&&a.visitOwner===b.visitOwner&&a.socialOwner===b.socialOwner;}
  function ticket(){return {generation,render:renderVersion,scope:openedScope};}
  function current(t){if(!layer||t.generation!==generation||t.render!==renderVersion)return false;if(!sameScope(t.scope)){close(false);return false;}return true;}
  function cancelRequests(){for(const controller of controllers)controller.abort();controllers.clear();}
  async function request(path,config={}){const controller=new AbortController();controllers.add(controller);try{return await (options.request||((url,args)=>root.BoxAPI.request(url,args)))(path,{...config,method:config.method||'GET',adoptProfile:false,signal:controller.signal});}finally{controllers.delete(controller);}}
  function node(tag,className,text){const el=document.createElement(tag);el.className=className||'';if(text!==undefined)el.textContent=text;return el;}
  function action(label,className,fn,disabled=false){const el=node('button',className,label),t=ticket();el.type='button';el.setAttribute('aria-label',label);el.disabled=disabled;el.addEventListener('click',()=>{if(!el.disabled&&layer?.contains(el)&&current(t))fn();});return el;}
  function message(text,isError=false){notice=text||'';errorNotice=isError;}
  function normalizeText(value){return String(value||'').replace(/\r\n?/g,'\n').trim();}
  function textLength(value){return Array.from(normalizeText(value)).length;}
  function validText(value){return value.length>0&&Array.from(value).length<=MAX_TEXT&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(value)&&!/[\uD800-\uDFFF]/u.test(value);}
  function date(value){return new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value));}
  function timestamp(value){return Number.isSafeInteger(value)&&value>=0&&value<=8_640_000_000_000_000;}
  function person(value){return value&&typeof value.account==='string'&&value.account.length>0&&typeof value.name==='string';}
  // GUI NoticeModule 的第 2 帧是小纸条，第 4 帧已经用于知识大富翁。
  // 不覆盖答题按钮，不展示寄件人和正文。关闭面板不是已读，刷新或重登按服务端版本恢复。
  let badge=null,shortcut=null,mailOwner='',mailRevision=-1,journey=null;
  function paintCount(){
    const caption=unread>99?'99+':String(unread),title='小纸条，'+unread+' 封未读信件';
    if(shortcut){
      shortcut.textContent=unread?'小纸条（'+caption+'）':'小纸条 · 收件箱';
      shortcut.setAttribute('aria-label','小纸条收件箱'+(unread?'，'+unread+' 封未读信件':''));
    }
    if(!unread||!mailOwner||mailOwner!==scope().account){
      badge?.remove();badge=null;
    }else{
      if(!badge){
        const button=node('button','postal-badge');
        button.type='button';button.id='postalNotice';
        button.addEventListener('pointerdown',e=>e.stopPropagation());
        button.addEventListener('click',e=>{
          e.stopPropagation();
          if(button===badge&&unread&&!layer)readBox();
        });
        (options.container||document.getElementById('mapContainer')||document.body).append(button);
        badge=button;
      }
      badge.title=title;badge.setAttribute('aria-label',title);
      badge.dataset.count=caption;badge.hidden=!!layer;
    }
    const count=panel?.querySelector('.postal-unread');
    if(count)count.textContent='未读 '+unread;
    const again=panel?.querySelector('.postal-arrived');
    if(again)again.hidden=!staleList();
  }
  function forgetMail(){
    journey=null;mailRevision=-1;mailOwner='';unread=0;
    badge?.remove();badge=null;shortcut?.remove();shortcut=null;
  }
  function readBox(){
    if(!initialized||!mailOwner||mailOwner!==scope().account||root.BoxScenes?.loading||root.BoxTravel?.active)return;
    root.BoxSocial?.closeCard?.();root.BoxSocial?.close?.();root.BoxPrivateChat?.close?.();
    open('inbox');
  }
  function addShortcut(){
    const wrap=document.querySelector?.('#maimai .mm-wrap'),list=document.querySelector?.('#maimai .mm-list');
    if(!wrap||!list||shortcut||!wrap.insertBefore)return;
    const button=node('button','postal-shortcut');
    button.type='button';
    button.addEventListener('click',e=>{e.stopPropagation();if(button===shortcut)readBox();});
    wrap.insertBefore(button,list);shortcut=button;paintCount();
  }
  function staleList(){
    return view==='list'&&folder==='inbox'&&listing&&listing.revision<mailRevision;
  }
  function acceptCount(account,revision,n,liveNotice=false){
    if(!initialized||!account||account!==scope().account||!Number.isSafeInteger(revision)||revision<0||
      !Number.isSafeInteger(n)||n<0)return false;
    if(mailOwner!==account){
      if(layer&&openedScope.account!==account)close(false);
      mailOwner=account;mailRevision=-1;
    }
    if(revision<mailRevision||liveNotice&&revision===mailRevision)return false;
    mailRevision=revision;unread=n;paintCount();return true;
  }
  function common(result,t){if(!result||result.owner?.account!==t.scope.account||!person(result.owner)||result.version!==VERSION||!Number.isSafeInteger(result.revision)||result.revision<0||!Number.isSafeInteger(result.unreadCount)||result.unreadCount<0||!timestamp(result.serverTime))throw Error('信箱身份或记录不匹配，请重新读取。');acceptCount(t.scope.account,result.revision,result.unreadCount);return result;}
  function validateLetter(value,t,full=true,expectedFolder=''){if(!value||
    value.greeting!==undefined&&(!greetingName(value.greeting)||value.ingredient!==undefined||value.rally!==undefined||
      full&&Array.from(String(value.text)).length>120)||value.ingredient!==undefined&&!dish(value.ingredient)||!letterId.test(value.id)||!person(value.sender)||!person(value.recipient)||!timestamp(value.createdAt)||(value.readAt!==null&&(!timestamp(value.readAt)||value.readAt<value.createdAt))||value.version!==VERSION||(full?typeof value.text!=='string'||!validText(value.text):typeof value.preview!=='string'))throw Error('信件记录暂不可用，请重试。');const who=t.scope.account;if(value.sender.account!==who&&value.recipient.account!==who||expectedFolder==='inbox'&&value.recipient.account!==who||expectedFolder==='sent'&&value.sender.account!==who)throw Error('信件身份不匹配，请重新读取。');return retractedIds.has(value.id)?{...value,[full?'text':'preview']:'[内容已撤回]'}:value;}
  function newRequestId(){if(typeof root.crypto?.randomUUID==='function')return 'postal_'+root.crypto.randomUUID();return 'postal_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2)+'_'+Math.random().toString(36).slice(2);}
  function close(restoreFocus=true){relay=null;relayConfirm=false;greeting=false;card={};clearPack();generation++;renderVersion++;cancelRequests();retractedIds.clear();layer?.remove();layer=null;panel=null;openedScope=null;catalog=null;listing=null;detail=null;busy=false;reading=false;pendingSend=null;desiredPeer='';selectedId='';draft={recipient:'',text:''};pages=[null];pageIndex=0;message('');paintCount();const target=returnFocus;returnFocus=null;if(restoreFocus&&target?.isConnected)target.focus?.();return true;}
  function reset(){forgetMail();close(false);return api;}
  function isolateKey(event){event.stopPropagation();if(event.key==='Escape'){event.preventDefault();close();return;}if(event.key!=='Tab')return;const controls=Array.from(layer?.querySelectorAll('button:not(:disabled),select:not(:disabled),textarea:not(:disabled)')||[]).filter(el=>!el.hidden);if(!controls.length){event.preventDefault();panel?.focus({preventScroll:true});return;}const index=controls.indexOf(document.activeElement);if(index===-1||event.shiftKey&&index===0||!event.shiftKey&&index===controls.length-1){event.preventDefault();controls[event.shiftKey?controls.length-1:0].focus();}}
  function mount(){if(!scope().account)return false;(options.closePanels||(()=>root.BoxGame?.closePanels?.()))();(options.stop||(()=>root.BoxGame?.stop?.()))();if(!scope().account)return false;openedScope=scope();returnFocus=document.activeElement;layer=node('section','postal-layer');layer.id='postalLayer';layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');layer.setAttribute('aria-label','邮局信箱');for(const type of ['click','pointerdown'])layer.addEventListener(type,event=>event.stopPropagation());layer.addEventListener('keydown',isolateKey);(options.container||document.getElementById('mapContainer')||document.body).append(layer);paintCount();return true;}
  // 去邮局只是显式导航：只在本次行程内保存一份内存草稿。
  // 收件人需重新从好友名单选定；抵达不会自动发送或推进任务。
  function atMail(){
    const p=live();
    return scope().scene==='mail'&&p?.scene==='mail'&&(!root.BoxOnline||
      root.BoxOnline.ready&&root.BoxOnline.room?.scene==='mail'&&root.BoxOnline.room.server===p.server);
  }
  function goToMail(){
    if(!layer||busy||view!=='compose'||openedScope.scene==='mail'||journey||!sameScope(openedScope))return;
    const denied=root.BoxGame?.mapPermission?.('mail');
    if(denied||root.BoxScenes?.loading||root.BoxTravel?.active||!root.BoxGame?.travelTo){
      message(denied||'现在还不能前往邮局。请稍后再试。',true);render();return;
    }
    const trip=journey={from:openedScope,draft:{...draft},pendingSend,greeting,card};
    const owner=()=>journey===trip&&initialized&&scope().account===trip.from.account&&scope().server===trip.from.server;
    function restore(arrived){
      if(!owner())return;
      journey=null;
      if(arrived?scope().scene!=='mail':!sameScope(trip.from))return;
      if(layer||!mount())return;
      draft=trip.draft;pendingSend=trip.pendingSend;card=trip.card;
      void switchView(trip.greeting?'greeting':'compose',trip.greeting?undefined:draft.recipient);
      panel?.focus({preventScroll:true});
    }
    try{
      const ok=root.BoxGame.travelTo('mail',{
        beforeCommit:()=>owner()&&sameScope(trip.from),
        onReady:()=>restore(true),onCancel:()=>restore(false)
      });
      if(ok===false&&owner()){
        if(layer){journey=null;message('这次未能出发，草稿还在。',true);render();}
        else restore(false);
      }
    }catch{restore(false);}
  }
  async function loadRecipients(t){
    // 从别人小家或上一张图刚到邮局，先等待大世界确认当前位置。
    if(t.scope.scene==='mail'&&root.BoxOnline?.ensureSceneProfile&&!atMail()){
      const c=new AbortController();controllers.add(c);
      const same=()=>layer&&t.generation===generation&&t.render===renderVersion&&
        t.scope.account===scope().account&&t.scope.server===scope().server&&scope().scene==='mail';
      try{
        await root.BoxOnline.ensureSceneProfile({signal:c.signal,isCurrent:same});
        if(!same()||!atMail())throw Error('邮局位置还未确认，请重新读取好友。');
      }finally{controllers.delete(c);}
    }
    if(!current(t))return null;
    return request('/api/postal/catalog');
  }
  const dishes=[
    ['12041','小力菠菜','xiaolibocai'],
    ['12042','马马哈鱼','mamahayu'],
    ['12043','木木龙果','mumilongguo']
  ];
  const dish=id=>dishes.find(row=>row[0]===id);
  let packing=false,parcel=null,recipientId='',packed=null;
  // 感恩卡按需加载，信箱仍能独立收发普通信件和包裹。
  let greeting=false,card={},cardScript,cardStyle;
  const greetingName=v=>['family','teacher','classmate','friend'].includes(v);
  function cardAsset(tag){
    return new Promise((ok,fail)=>{
      const el=node(tag);
      el.onload=()=>ok();el.onerror=()=>{el.remove();fail();};
      if(tag==='script')el.src='canvas/greeting.js?v=video-642';
      else{el.rel='stylesheet';el.href='canvas/greeting.css?v=video-642';}
      document.head.append(el);
    });
  }
  function cardFace(body,draw){
    const t=ticket();
    if(root.BoxGreeting&&cardStyle===true)return draw(root.BoxGreeting);
    const hint=node('p','postal-empty','正在铺开感恩卡…');body.append(hint);
    if(!cardStyle)cardStyle=cardAsset('link').then(()=>{cardStyle=true;},()=>{cardStyle=null;});
    if(!root.BoxGreeting&&!cardScript)
      cardScript=cardAsset('script').catch(()=>{}).finally(()=>{cardScript=null;});
    Promise.all([cardStyle,cardScript]).then(()=>{
      if(!current(t)||!layer.contains(body))return;
      hint.remove();
      if(root.BoxGreeting&&cardStyle===true)draw(root.BoxGreeting);
      else body.append(action('重新打开感恩卡','postal-retry',()=>render()));
    });
  }
  function greetingBody(body){
    const t=ticket(),here=openedScope.scene==='mail';
    cardFace(body,ui=>ui.compose(body,{node,action,card,busy,friends:catalog.friends,here,atMail,
      current:()=>current(t)&&!busy,render,validText,normalizeText,message,
      stamp:()=>({requestId:newRequestId(),version:VERSION,server:t.scope.server,confirmed:true}),
      friendsAgain:()=>loadCatalog(),posted:()=>switchView('sent'),goToMail,sendGreeting}));
  }
  async function sendGreeting(){
    if(!layer||busy||view!=='compose'||!greeting||!card.preview||!card.order||
       !sameScope(openedScope)||!atMail())return;
    const order=card.order;
    busy=true;message('正在投递感恩卡…');render();
    const t=ticket();
    try{
      const raw=await request('/api/postal/send',{method:'POST',body:{...order}});
      if(!current(t)||order!==card.order)return;
      const result=common(raw,t),letter=validateLetter(result.letter,t,true,'sent');
      const receipt=result.postalSend,c=receipt?.context;
      const gone=letter.text==='[内容已撤回]'&&(retractedIds.has(letter.id)||receipt?.replayed&&letter.text!==order.text);
      if(letter.recipient.account!==order.recipient||letter.greeting!==order.greeting||!gone&&letter.text!==order.text||
        receipt?.greeting!==order.greeting||receipt.parcel||!receiptId.test(receipt.receiptId)||
        receipt.version!==VERSION||receipt.requestId!==order.requestId||receipt.taskAdvanced!==false||
        typeof receipt.replayed!=='boolean'||!/^[a-f0-9]{64}$/.test(receipt.contentHash)||
        c?.account!==t.scope.account||c.scene!=='mail'||c.server!==order.server||c.visitOwner!==t.scope.account)
        throw Error('请用原卡核对投递回执。');
      if(gone){
        card.preview=false;card.retry=true;busy=false;
        message('这张感恩卡已被撤回。草稿已保留，请修改后再寄。',true);render();return;
      }
      card={delivered:letter};busy=false;
      message(receipt.replayed?'已核对原单，没有重复寄出。':'感恩卡已寄到好友的收件箱。');render();
    }catch(error){
      if(current(t)){
        busy=false;card.retry=true;message(error?.message||'回信中断，可核对原单。',true);render();
      }
    }
  }
  function clearPack(){
    packing=false;parcel=null;recipientId='';packed=null;
  }
  function packPicture(id){
    const img=node('img','postal-dish-icon');
    img.alt='';img.src='canvas/alchemy/assets/items/'+dish(id)[2]+'.png';return img;
  }
  function validMenu(rows){
    return Array.isArray(rows)&&rows.length===dishes.length&&rows.every((item,i)=>
      item?.id===dishes[i][0]&&item.name===dishes[i][1]&&Number.isSafeInteger(item.quantity)&&item.quantity>=0);
  }
  function parcelBody(body){
    const friend=catalog.friends.find(row=>row.account===recipientId);
    if(packed||parcel){
      const {id,stock}=parcel||packed;
      const box=node('div','postal-wrap');
      const copy=node('div','postal-wrap-text');
      copy.append(node('strong','',dish(id)[1]+' × 1  →  '+friend.name+'（'+friend.account+'）'),
        node('p','',packed?'已送到好友背包，寄出时还剩 '+(stock-1)+' 份。':
          '背包有 '+stock+' 份，寄出后剩 '+(stock-1)+' 份。好友直接收到一份，不扣盒币。'),
        node('p','',packed?'在「已寄出」里可以查看包裹。':'想换其他食材，记得请好友另外寄回来哦。'));
      box.append(packPicture(id),copy);
      const actions=node('div','postal-pack-tools');
      if(packed){
        actions.append(action('再寄一份','postal-pack-again',()=>{packed=null;recipientId='';void loadCatalog();}),
          action('查看已寄出','postal-pack-back',()=>switchView('sent')));
      }else{
        actions.append(action('再想想','postal-pack-back',()=>{parcel=null;message('');render();},busy),
          action(errorNotice?'重试原包裹':'确认寄出','postal-pack-send',sendParcel,busy||!atMail()));
      }
      body.append(box,actions);return;
    }
    const label=node('label','postal-recipient-label','寄给好友'),select=node('select','postal-recipient'),t=ticket();
    select.id='parcelFriend';label.htmlFor=select.id;select.setAttribute('aria-label','寄给好友');
    const empty=node('option','','请选择好友');empty.value='';select.append(empty);
    for(const f of catalog.friends){
      const opt=node('option','',f.name+'（'+f.account+'）');opt.value=f.account;select.append(opt);
    }
    select.value=friend?.account||'';
    select.addEventListener('change',()=>{
      if(current(t)&&!busy){recipientId=select.value;message('');render();}
    });
    const menu=node('div','postal-dishes');
    for(const {id,name,quantity} of catalog.ingredients){
      const button=action('寄'+name,'postal-dish',()=>{
        if(!atMail()||!friend||!quantity)return;
        parcel={recipient:friend.account,id,stock:quantity,version:VERSION,requestId:newRequestId(),
          server:openedScope.server,confirmed:true};
        message('');render();
      },busy||!quantity||!friend||!atMail());
      button.replaceChildren(packPicture(id),node('strong','',name),node('span','','背包 × '+quantity));
      menu.append(button);
    }
    const foot=node('div','postal-pack-tools');
    foot.append(node('span','',!catalog.friends.length?'还没有收件人，先去加好友吧。':
      '每次寄一份。双方分别寄出，食材直接入包。'),action('刷新食材','postal-catalog-refresh',()=>{recipientId='';void loadCatalog();},busy));
    body.append(label,select,menu,foot);
  }
  async function sendParcel(){
    if(!layer||busy||!parcel||!packing||!sameScope(openedScope)||!atMail())return false;
    const order=parcel;
    busy=true;message('正在寄出包裹…');render();const t=ticket();
    try{
      const raw=await request('/api/postal/ingredients/send',{method:'POST',body:{...order}});
      if(!current(t)||parcel!==order)return false;
      const result=common(raw,t),letter=validateLetter(result.letter,t,true,'sent');
      const receipt=result.postalSend,c=receipt?.context;
      if(letter.recipient.account!==order.recipient||letter.ingredient!==order.id||
        !receiptId.test(receipt?.receiptId)||receipt.version!==VERSION||receipt.requestId!==order.requestId||
        receipt.parcel?.stock!==order.stock||receipt.parcel?.id!==order.id||receipt.taskAdvanced!==false||
        typeof receipt.replayed!=='boolean'||!/^[a-f0-9]{64}$/.test(receipt.contentHash)||
        c?.account!==t.scope.account||c.scene!=='mail'||c.server!==order.server||c.visitOwner!==t.scope.account)
        throw Error('请用原包裹重新核对投递回执。');
      packed=order;parcel=null;busy=false;
      message(receipt.replayed?'已核对原单，没有再次寄出。':'食材已送到好友的道具背包。');
      render();
      // As with letters, never adopt an inventory from a postal response.
      Promise.resolve(root.BoxAPI?.refresh?.()).catch(()=>{});
      return true;
    }catch(error){
      if(current(t)){busy=false;message(error?.message||'投递尚未确认，可重试原包裹。',true);render();}
      return false;
    }
  }
  function composeState(){const text=normalizeText(draft.text);return !greeting&&!packing&&!!catalog&&!busy&&openedScope?.scene==='mail'&&atMail()&&catalog.friends.some(row=>row.account===draft.recipient)&&validText(text);}
  function updateCompose(){if(!layer||view!=='compose')return;
    if(greeting){
      const confirm=layer.querySelector('.greeting-confirm');
      if(confirm)confirm.disabled=busy||!atMail();
      return;
    }
    const count=layer.querySelector('.postal-count'),send=layer.querySelector('.postal-send');if(count){count.textContent=textLength(draft.text)+' / '+MAX_TEXT+' 字';count.setAttribute('data-over-limit',String(textLength(draft.text)>MAX_TEXT));}if(send){const label=pendingSend?'重试投递':'寄出信件';send.textContent=label;send.setAttribute('aria-label',label);send.disabled=!composeState();}}
  function draftChanged(recipient,text){if(recipient!==draft.recipient||normalizeText(text)!==normalizeText(draft.text))pendingSend=null;draft={recipient,text};updateCompose();}
  function composeBody(body){
    if(!greeting&&openedScope.scene!=='mail'){
      const line=node('div','postal-location','请前往邮局寄信。可以先写好草稿，到了邮局再确认寄出。');
      if(root.BoxGame?.travelTo)line.append(action('带草稿去邮局','postal-go',goToMail,busy));
      body.append(line);
    }
    if(busy&&!catalog){body.append(node('p','postal-empty','正在读取可收信的好友…'));return;}
    if(!catalog){body.append(node('p','postal-empty','好友名单尚未读取。'));body.append(action('重新读取好友','postal-retry',()=>loadCatalog(),busy));return;}
    if(greeting)return greetingBody(body);
    if(packing)return parcelBody(body);
    const label=node('label','postal-recipient-label','收信好友'),select=node('select','postal-recipient');select.id='postalRecipient';label.htmlFor=select.id;select.setAttribute('aria-label','收信好友');select.disabled=busy;
    const placeholder=node('option','','请选择好友');placeholder.value='';select.append(placeholder);for(const friend of catalog.friends){const item=node('option','',friend.name+'（'+friend.account+'）');item.value=friend.account;select.append(item);}select.value=draft.recipient;
    const textLabel=node('label','postal-text-label','信件正文'),textarea=node('textarea','postal-text');textarea.id='postalText';textLabel.htmlFor=textarea.id;textarea.value=draft.text;textarea.setAttribute('aria-label','信件正文');textarea.setAttribute('aria-describedby','postalCount');textarea.placeholder='写下想寄给好友的话，最多500字。';textarea.disabled=busy;const t=ticket();select.addEventListener('change',()=>{if(layer?.contains(select)&&current(t)&&!busy)draftChanged(select.value,textarea.value);});textarea.addEventListener('input',()=>{if(layer?.contains(textarea)&&current(t)&&!busy)draftChanged(select.value,textarea.value);});
    const count=node('p','postal-count');count.id='postalCount';
    const tools=node('div','postal-compose-tools');
    tools.append(count,action('刷新好友','postal-catalog-refresh',()=>loadCatalog(),busy),
      action(pendingSend?'重试投递':'寄出信件','postal-send',()=>send(),!composeState()));
    body.append(label,select,textLabel,textarea,tools);
    if(!catalog.friends.length)body.append(node('p','postal-friends-empty','暂无可以收信的好友，请先添加好友。'));
  }
  function listBody(body){
    if(busy){body.append(node('p','postal-empty','正在读取'+(folder==='inbox'?'收件箱':'已寄出')+'…'));return;}
    if(!listing){body.append(node('p','postal-empty','信件列表尚未读取。'),action('重新读取信件','postal-retry',()=>loadList(),busy));return;}
    body.append(node('p','postal-list-summary','共 '+listing.total+' 封信 · 第 '+(pageIndex+1)+' 页'));
    if(!listing.letters.length)body.append(node('p','postal-empty',folder==='inbox'?'还没有收到信。':'还没有寄出信。'));
    const rows=node('div','postal-letters');for(const letter of listing.letters){const peer=folder==='inbox'?letter.sender:letter.recipient,row=action('阅读信件 '+letter.id,'postal-letter-row',()=>openLetter(letter.id));row.replaceChildren(node('strong','postal-letter-peer',(folder==='inbox'?'来自 ':'寄给 ')+peer.name+'（'+peer.account+'）'),node('span','postal-letter-time',date(letter.createdAt)),node('span','postal-letter-preview',(letter.ingredient?'【食材包裹】':letter.greeting?'【感恩卡】':'')+letter.preview),node('span','postal-letter-state',letter.readAt===null?'未读':'已读'));row.dataset.letter=letter.id;row.querySelector('.postal-letter-state').dataset.unread=String(letter.readAt===null);rows.append(row);}body.append(rows);
    const pagination=node('div','postal-pagination');pagination.append(action('上一页','postal-previous',()=>{pageIndex--;loadList();},pageIndex===0),node('span','','第 '+(pageIndex+1)+' 页'),action('下一页','postal-next',()=>{pages=pages.slice(0,pageIndex+1);pages.push(listing.nextBefore);pageIndex++;loadList();},!listing.hasMore),action('刷新信箱','postal-list-refresh',()=>loadList()));body.append(pagination);
  }
  function detailBody(body){body.append(action('返回信件列表','postal-back',()=>{view='list';detail=null;reading=false;cancelRequests();message('');render();if(!listing||staleList())void loadList();}));if(busy){body.append(node('p','postal-empty','正在读取信件正文…'));return;}if(!detail){body.append(node('p','postal-empty','信件正文尚未读取。'),action('重新读取正文','postal-retry',()=>loadLetter(),busy));return;}const meta=node('div','postal-letter-meta');meta.append(node('p','','寄信人：'+detail.sender.name+'（'+detail.sender.account+'）'),node('p','','收信人：'+detail.recipient.name+'（'+detail.recipient.account+'）'),node('p','','寄出时间：'+date(detail.createdAt)));body.append(meta,node('p','postal-read-state',reading?'正在确认已读…':detail.readAt===null?'未读':'已读 · '+date(detail.readAt)),node('div','postal-letter-text',detail.text));
    if(detail.greeting&&detail.text!=='[内容已撤回]'){
      const letter=detail;
      cardFace(body,ui=>ui.decorate(body,letter,node));
    }
    if(detail.ingredient){
      const receipt=node('div','postal-delivered');
      receipt.append(packPicture(detail.ingredient),node('span','',dish(detail.ingredient)[1]+' × 1 · '+
        (detail.recipient.account===openedScope.account?'已放入你的道具背包':'已放入好友的道具背包')));
      body.append(receipt);
    }
    if(detail.recipient.account===openedScope.account&&detail.sender.account!==openedScope.account&&
       !detail.rally&&detail.text!=='[内容已撤回]'){
      const sender=detail.sender.account;
      body.append(action('回复小纸条','postal-reply',()=>{
        if(normalizeText(draft.text)&&draft.recipient!==sender){
          message('写信页还有一份给别人的草稿，请先回去处理。',true);render();return;
        }
        void switchView('compose',sender);
      },reading));
    }
    if(detail.rally===true&&detail.recipient.account===openedScope.account&&detail.text!=='[内容已撤回]'&&root.BoxGame?.openRallyMail)
      body.append(action('查看龙虎邀请','postal-back',()=>{close(false);root.BoxGame.openRallyMail();},reading));
    if(detail.recipient.account===openedScope.account&&detail.readAt===null)body.append(action('重试标记已读','postal-read-retry',()=>markRead(),reading));}
  // 2010 感恩周的三人接力。只保存本人未核对的领取编号，不缓存好友、正文或背包。
  const relayIds=new Map(),isRelayId=s=>typeof s==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s);
  let relay=null,relayConfirm=false;
  function relayId(account,value){
    const key='box-postal-relay:'+account;
    if(value!==undefined){
      if(value)relayIds.set(key,value);else relayIds.delete(key);
      try{if(value)root.sessionStorage?.setItem(key,value);else root.sessionStorage?.removeItem(key);}catch{}
      return value;
    }
    let id=relayIds.get(key);
    try{id=id||root.sessionStorage?.getItem(key);}catch{}
    return isRelayId(id)?id:null;
  }
  function validateRelay(raw,t,body){
    const {serverTime:time,relay:r}=raw||{},receipt=r?.receipt;
    const invalid=()=>{throw Error('接力卡有变动，请再核对一次。');};
    if(!r||!timestamp(time)||r.account!==t.scope.account||r.server!==t.scope.server||
       !Number.isInteger(r.count)||r.count<0||r.count>3||
       ![r.held,r.listed,r.room,r.ready].every(value=>typeof value==='boolean'))invalid();
    const year=new Date(time+28800000).getUTCFullYear(),opens=Date.UTC(year,10,27,8);
    if(r.year!==year||r.opens!==opens||r.closes!==opens+600000||
       r.from!==Date.UTC(year,10,21,16)||r.until!==Date.UTC(year,10,28,16))invalid();
    if(receipt!==null){
      if(!isRelayId(receipt?.id)||!isRelayId(receipt.requestId)||receipt.itemId!=='10067'||receipt.name!=='感恩帽'||
         !Number.isSafeInteger(receipt.server)||receipt.server<1||!Number.isInteger(receipt.year)||
         !timestamp(receipt.claimedAt)||receipt.claimedAt<Date.UTC(receipt.year,10,27,8)||
         receipt.claimedAt>=Date.UTC(receipt.year,10,27,8)+600000)invalid();
    }
    if(body&&(typeof raw.replayed!=='boolean'||receipt?.requestId!==body.requestId||
       (body.action==='check'?!raw.replayed:receipt.server!==body.server||receipt.year!==body.year)))invalid();
    const eligible=time>=opens&&time<r.closes&&r.count===3&&!receipt&&!r.listed&&!r.held&&r.room;
    if(eligible!==r.ready||(eligible?typeof r.ticket!=='string'||!/^[0-9a-f]{32}$/.test(r.ticket):r.ticket!==null))invalid();
    return {...r,time};
  }
  async function readRelay(claim=false){
    if(!layer||busy||view!=='relay'||!sameScope(openedScope))return false;
    const {account:owner,server}=openedScope,pending=relayId(owner);
    if(!atMail()){relay=null;relayConfirm=false;message('请在邮局站稳后再查进度。',true);render();return false;}
    let body;
    if(pending)body={action:'check',owner,requestId:pending};
    else if(claim){
      if(!relay?.ready||!relayConfirm)return false;
      const requestId=root.crypto?.randomUUID?.();
      if(!isRelayId(requestId)){message('暂时无法生成领取单，请稍后再试。',true);render();return false;}
      body={action:'claim',owner,requestId,year:relay.year,server,ticket:relay.ticket,confirmed:true};
      relayId(owner,requestId);
    }
    busy=true;relayConfirm=false;relay=null;
    message(pending?'正在核对原领取单…':claim?'正在领取感恩帽…':'正在查阅寄出的感恩卡…');render();
    const t=ticket();
    try{
      const raw=body?await request('/api/postal/relay/action',{method:'POST',body}):await request('/api/postal/relay');
      if(!current(t))return false;
      if(!atMail())throw Error('请回到邮局再核对。');
      relay=validateRelay(raw,t,body);
      if(body)relayId(owner,null);
      busy=false;
      message(body?(raw.replayed?'原单已核对，感恩帽只发一顶。':'领到感恩帽啦！到背包的盒帽栏试戴吧。'):'以邮局记录的北京时间为准。寄出新卡后可以回来查进度。');
      render();
      if(relay.receipt)Promise.resolve().then(()=>{if(layer&&sameScope(t.scope))return root.BoxAPI?.refresh?.();}).catch(()=>{});
      return true;
    }catch(error){
      if(!current(t))return false;
      busy=false;
      if(body&&/^THANKS_RELAY_(MISSING|OWNED|STALE|SHORT|TIME|FULL|PAUSED|ROOM)$/.test(error?.code||''))relayId(owner,null);
      message(relayId(owner)?'回执还没核对好，请查原单，不必重领。':error?.message||'接力卡暂时打不开，请重试。',true);
      render();return false;
    }
  }
  function relayBody(body){
    const r=relay,wrap=node('section','relay-letter'),left=node('div','relay-award'),right=node('div','relay-copy');
    const img=node('img','relay-hat');
    img.src='canvas/gratitude/10067-0.svg';img.alt='本机绘制的信笺感恩帽';
    left.append(node('strong','','感恩周纪念'),img,node('b','','感恩帽'),node('span','','每人限领一顶'));
    const bar=node('div','relay-track'),pending=relayId(openedScope.account);
    bar.append(node('h3','',relayConfirm?'领一顶感恩帽？':'三封祝福，三位好友'));
    if(r){
      const stamps=node('span','relay-stamps');
      stamps.setAttribute('aria-label','已送达 '+r.count+' 位，共需 3 位');
      for(let i=1;i<=3;i++)stamps.append(node('b',i<=r.count?'ink':'',i<=r.count?'✓':String(i)));
      bar.append(stamps,node('strong','relay-count',r.count+' / 3'));
    }
    const text=!r?busy?'正在核对邮局记录…':pending?'领取结果待核对':'请重读接力卡':
      r.receipt?r.receipt.year+' 年已领取'+(r.held?' · 可在背包试戴':' · 请查原收藏记录'):
      r.held||r.listed?'已经有这顶帽子啦':r.time<r.from?'感恩周还没开始':
      r.time>=r.closes?'今年的领帽时间已过':r.count<3?'还差 '+(3-r.count)+' 位不同的好友':
      r.time<r.opens?'三枚邮戳已集齐，记得准时来领帽子':!r.room?'请先腾出一个帽子位置':
      relayConfirm?'确认后收入背包，保留当前装扮':'三枚邮戳已集齐，现在可以领帽子';
    right.append(bar,node('p','relay-dates','11 月 22 至 28 日寄感恩卡，普通信、重复收件人和撤回的卡不计。'),
      node('p','relay-dates','11 月 27 日 16:00 开领，16:10 截止（北京时间）。'),
      node('strong','relay-result',text));
    const actions=node('div','relay-actions');
    if(relayConfirm){
      actions.append(action('确认领帽','relay-primary',()=>readRelay(true)),action('先不领','',()=>{relayConfirm=false;render();}));
    }else{
      if(r?.ready)actions.append(action('领取感恩帽','relay-primary',()=>{relayConfirm=true;render();}));
      if(r)actions.append(action('寄感恩卡',r.count<3?'relay-primary':'',()=>switchView('greeting')),
        action('查看已寄出','',()=>switchView('sent')));
      actions.append(action(pending?'核对原单':'重读接力卡','relay-check',()=>readRelay(),busy));
    }
    right.append(actions,node('small','relay-foot','本机重温 2010 年感恩周 · 每年按原日历开放，接力用邮局感恩卡记录。'));
    wrap.append(left,right);body.append(wrap);
  }
  function render(){if(!layer)return;renderVersion++;layer.replaceChildren();layer.setAttribute('aria-busy',String(busy||reading));panel=node('div','postal-panel');panel.tabIndex=-1;panel.append(node('h2','postal-title','邮局信箱'),node('p','postal-subtitle',view==='relay'?'感恩接力 · 一张卡，一份牵挂':greeting?'感恩月 · 给牵挂的人寄一张卡':packing?'找珍珠 · 给朋友寄一份食材':'把想说的话寄给好友'));
    if(openedScope.scene==='mail'){
      const entry=action('感恩接力','relay-entry',()=>switchView('relay'),busy&&(view==='compose'||view==='relay'));
      entry.setAttribute('aria-pressed',String(view==='relay'));panel.append(entry);
    }
    const tabs=node('div','postal-tabs');for(const [tab,label] of [['compose','写信'],['greeting','送感恩祝福'],...(openedScope.scene==='mail'?[['parcel','寄食材']]:[]),['inbox','收件箱'],['sent','已寄出']]){const button=action(label,'postal-tab',()=>switchView(tab),busy&&(view==='compose'||view==='relay'));button.setAttribute('aria-pressed',String(view!=='relay'&&tab===(view==='compose'?(greeting?'greeting':packing?'parcel':'compose'):folder)));tabs.append(button);}if(view==='list'&&folder==='inbox'){
      const update=action('信箱有变化，点此刷新','postal-arrived',()=>switchView('inbox'),busy);
      update.hidden=!staleList();tabs.append(update);
    }
    tabs.append(node('span','postal-unread','未读 '+unread));panel.append(tabs,action('关闭邮局','postal-close',()=>close()));const body=node('div','postal-body');if(view==='relay')relayBody(body);else if(view==='compose')composeBody(body);else if(view==='detail')detailBody(body);else listBody(body);panel.append(body);const status=node('p','postal-status',notice);status.setAttribute('role',errorNotice?'alert':'status');panel.append(status);layer.append(panel);updateCompose();}
  async function loadCatalog(){if(!layer||busy)return false;cancelRequests();busy=true;catalog=null;message('');render();const t=ticket();try{const raw=await loadRecipients(t);if(!current(t))return false;const result=common(raw,t);const rules=result.rules;if(packing&&!validMenu(result.ingredients))throw Error('请重新读取背包中的食材。');if(!rules||rules.maxTextLength!==MAX_TEXT||rules.reconstructed!==true||!Array.isArray(result.friends)||!result.friends.every(person)||new Set(result.friends.map(row=>row.account)).size!==result.friends.length||result.friends.some(row=>row.account===t.scope.account))throw Error('好友名单暂不可用，请重新读取。');catalog=result;if(greeting&&card.recipient&&!catalog.friends.some(v=>v.account===card.recipient)){
      card.recipient='';card.preview=false;message('这位好友暂时不能收信，请重新选择。',true);
    }
    if(desiredPeer){draft.recipient=result.friends.some(row=>row.account===desiredPeer)?desiredPeer:'';if(!draft.recipient)message('这位小盒子暂不在可收信的好友名单中。',true);desiredPeer='';}else if(!result.friends.some(row=>row.account===draft.recipient))draft.recipient='';busy=false;render();return true;}catch(error){if(current(t)){busy=false;message(error?.message||'无法读取好友，请重试。',true);render();}return false;}}
  async function loadList(){if(!layer||busy)return false;cancelRequests();busy=true;listing=null;message('');render();const t=ticket(),before=pages[pageIndex],expectedFolder=folder,path='/api/postal/letters?folder='+expectedFolder+(before?'&before='+encodeURIComponent(before):'')+'&limit='+PAGE_SIZE;try{const raw=await request(path);if(!current(t))return false;const result=common(raw,t);if(result.folder!==expectedFolder||!Array.isArray(result.letters)||result.letters.length>PAGE_SIZE||!Number.isSafeInteger(result.total)||result.total<0||result.limit!==PAGE_SIZE||typeof result.hasMore!=='boolean'||(result.hasMore?result.letters.length===0||result.nextBefore!==result.letters.at(-1).id:result.nextBefore!==null))throw Error('信件列表暂不可用，请重试。');result.letters=result.letters.map(value=>validateLetter(value,t,false,expectedFolder));listing=result;busy=false;render();return true;}catch(error){if(current(t)){busy=false;message(error?.message||'无法读取信件，请重试。',true);render();}return false;}}
  let selectedId='';
  function openLetter(id){if(busy||!letterId.test(id))return false;selectedId=id;view='detail';detail=null;message('');return loadLetter();}
  async function loadLetter(){if(!layer||busy||!letterId.test(selectedId))return false;cancelRequests();busy=true;detail=null;message('');render();const t=ticket(),id=selectedId;try{const raw=await request('/api/postal/letters/'+encodeURIComponent(id));if(!current(t))return false;const result=common(raw,t);const letter=validateLetter(result.letter,t,true,folder);if(letter.id!==id)throw Error('信件记录不匹配，请重试。');detail=letter;busy=false;render();if(letter.recipient.account===t.scope.account&&letter.readAt===null)void markRead();return true;}catch(error){if(current(t)){busy=false;message(error?.message||'无法读取正文，请重试。',true);render();}return false;}}
  async function markRead(){if(!layer||view!=='detail'||reading||!detail||detail.recipient.account!==openedScope.account||detail.readAt!==null)return false;reading=true;message('');render();const t=ticket(),id=detail.id;try{const raw=await request('/api/postal/read',{method:'POST',body:{id}});if(!current(t))return false;const result=common(raw,t);const letter=validateLetter(result.letter,t);if(letter.id!==id||letter.readAt===null||letter.greeting!==detail.greeting||letter.sender.account!==detail.sender.account||letter.recipient.account!==detail.recipient.account||letter.greeting&&letter.text!==detail.text&&letter.text!=='[内容已撤回]'||typeof result.changed!=='boolean')throw Error('已读状态暂未确认，请重试。');detail=letter;if(listing){
      if(result.revision===listing.revision+1&&result.changed){
        listing.revision=result.revision;listing.unreadCount=result.unreadCount;
      }
      listing.letters=listing.letters.map(row=>row.id===id?{...row,readAt:letter.readAt}:row);
    }reading=false;render();return true;}catch(error){if(current(t)){reading=false;message(error?.message||'无法确认已读，请重试。',true);render();}return false;}}
  async function send(){if(!layer||view!=='compose'||!sameScope(openedScope)||!composeState())return false;const text=normalizeText(draft.text),recipient=draft.recipient;if(!pendingSend||pendingSend.recipient!==recipient||pendingSend.text!==text)pendingSend={recipient,text,requestId:newRequestId(),version:VERSION};const body={...pendingSend};busy=true;message('正在投递信件，请稍候…');render();const t=ticket();try{const raw=await request('/api/postal/send',{method:'POST',body});if(!current(t))return false;const result=common(raw,t);const withdrawn=retractedIds.has(result.letter?.id),letter=validateLetter(result.letter,t),receipt=result.postalSend,c=receipt?.context;if(letter.greeting||receipt?.greeting||letter.ingredient||receipt?.parcel||letter.sender.account!==t.scope.account||letter.recipient.account!==recipient||letter.text!==text&&!(withdrawn&&letter.text==='[内容已撤回]')||!receiptId.test(receipt?.receiptId)||receipt.version!==VERSION||receipt.requestId!==body.requestId||typeof receipt.replayed!=='boolean'||typeof receipt.taskAdvanced!=='boolean'||!/^[a-f0-9]{64}$/.test(receipt.contentHash)||!c||c.account!==t.scope.account||c.scene!=='mail'||c.server!==t.scope.server||String(c.visitOwner||t.scope.account)!==t.scope.visitOwner)throw Error('投递回执暂未确认，请使用原信重试。');busy=false;pendingSend=null;if(!withdrawn)draft.text='';message(withdrawn?'信件已投递，内容已因违规撤回。草稿已保留。':'信件已成功投递给 '+letter.recipient.name+'（'+recipient+'）。',withdrawn);render();const refresh=options.refreshMissions||(()=>root.BoxMissions?.refresh?.());try{Promise.resolve(refresh()).catch(()=>{});}catch(_){}return true;}catch(error){if(current(t)){busy=false;message(error?.message||'投递尚未确认，请重试。重试会使用同一投递编号。',true);render();}return false;}}
  function switchView(next,peer){if(!layer||busy&&(view==='compose'||view==='relay'))return false;relay=null;relayConfirm=false;cancelRequests();busy=false;reading=false;detail=null;message('');clearPack();greeting=next==='greeting';card.printing=false;card.preview=false;packing=next==='parcel'&&openedScope.scene==='mail';if(next==='relay'&&openedScope.scene==='mail'){view='relay';return readRelay();}if(next==='compose'||greeting||packing){view='compose';if(peer!==undefined)desiredPeer=String(typeof peer==='object'?peer?.account||'':peer||'');return loadCatalog();}folder=next==='sent'?'sent':'inbox';view='list';pages=[null];pageIndex=0;return loadList();}
  function open(next='compose'){journey=null;if(!initialized)init();if(!scope().account)return false;if(layer&&!sameScope(openedScope))close(false);if(!layer&&!mount())return false;if(busy&&(view==='compose'||next===folder)){panel?.focus({preventScroll:true});return true;}void switchView(next);panel?.focus({preventScroll:true});return true;}
  function openCompose(peer){journey=null;if(!initialized)init();if(!scope().account)return false;if(layer&&!sameScope(openedScope))close(false);if(!layer&&!mount())return false;if(view==='compose'&&busy){panel?.focus({preventScroll:true});return true;}void switchView('compose',peer);panel?.focus({preventScroll:true});return true;}
  function onRealtime(packet){
    if(packet?.type==='postal-unread')return acceptCount(packet.account,packet.revision,packet.unreadCount,true);
    const id=packet?.context?.id,peer=packet?.context?.peer;
    if(!layer||!sameScope(openedScope)||packet?.type!=='moderation-retracted'||packet.account!==openedScope.account||packet.channel!=='postal'||!letterId.test(id)||typeof peer!=='string'||!peer||peer===openedScope.account||retractedIds.has(id))return false;
    retractedIds.add(id);if(retractedIds.size>300)retractedIds.delete(retractedIds.values().next().value);
    if(card.delivered?.id===id)card={};
    if(detail?.id===id)detail={...detail,text:'[内容已撤回]'};
    if(listing)listing={...listing,letters:listing.letters.map(row=>row.id===id?{...row,preview:'[内容已撤回]'}:row)};
    const showNotice=()=>{message('这封信已因违规撤回，草稿已保留。',true);const status=panel?.querySelector('.postal-status');if(status){status.textContent=notice;status.setAttribute('role','alert');}};
    if(view==='relay'){
      // 撤回可能使进度失效，保留未核实的领取单，避免用旧邮戳确认新单。
      if(!busy||!relayId(openedScope.account)){
        generation++;cancelRequests();busy=false;relay=null;relayConfirm=false;
        message('有信件撤回，请重新核对接力卡。',true);render();
      }
      return true;
    }
    if(view==='compose'){showNotice();if(!busy)render();return true;}
    generation++;cancelRequests();busy=false;reading=false;render();const token=generation,expectedView=view,expectedFolder=folder,expectedId=selectedId;
    const task=view==='detail'?loadLetter():loadList();showNotice();
    task.then(()=>{if(layer&&generation===token&&sameScope(openedScope)&&view===expectedView&&folder===expectedFolder&&selectedId===expectedId)showNotice();});return true;
  }
  function listen(type,fn){root.addEventListener(type,fn);listeners.push([type,fn]);}
  function init(config={}){
    reset();options=config;initialProfile=config.profile||null;
    if(!initialized){
      listen('box:profile',event=>{
        initialProfile=event.detail||null;
        if(!initialProfile?.account){reset();return;}
        const here=scope();
        if(here.account!==mailOwner){reset();mailOwner=here.account;addShortcut();}
        if(journey&&(here.account!==journey.from.account||here.server!==journey.from.server))journey=null;
        if(!layer)return;
        // 刚从别人的小家到邮局，服务器确认到站后会清掉旧的拜访者字段。
        if(view==='compose'&&busy&&!catalog&&here.scene==='mail'&&openedScope.scene==='mail'&&
          here.account===openedScope.account&&here.server===openedScope.server&&
          here.visitOwner===here.account&&openedScope.visitOwner!==here.account&&atMail()){
          Object.assign(openedScope,here);
        }
        if(!sameScope(openedScope))close(false);else if(view==='compose')updateCompose();
      });
      listen('box:scenechanged',()=>{
        if(journey&&scope().scene!=='mail')journey=null;
        close(false);
      });
      listen('box:scenechanging',()=>close(false));
      for(const name of ['box:logout','pagehide'])listen(name,reset);
      for(const name of ['box:room-ready','box:online-count'])listen(name,()=>{if(layer)updateCompose();});
    }
    initialized=true;mailOwner=scope().account;if(mailOwner)addShortcut();return api;
  }
  function destroy(){reset();for(const [type,fn] of listeners)root.removeEventListener(type,fn);listeners.length=0;options={};initialProfile=null;initialized=false;return true;}
  const api={init,open,openCompose,close,reset,destroy,onRealtime,get visible(){return !!layer;},get busy(){return busy||reading;},get unread(){return unread;}};root.BoxPost=api;
})(window);
