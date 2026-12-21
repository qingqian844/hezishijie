/* Episode 2 spirit chat: transient local dialogue; never sends network messages
 * or alters an owned spirit, profile, wallet, inventory, or mission state. */
(function(root){
  'use strict';
  const SPECIES=Object.freeze({seedBaby:'种子娃娃',dropBaby:'水滴宝宝',numbMonkey:'火精灵',thunderMice:'雷精灵'});
  // Episode 2, 14:07–14:22: one click sends the chosen line to the pet,
  // never to the shared stage chat. Keep typed drafts separate from presets.
  const QUESTIONS=[
    ['你吃饭了吗？','吃了，在食神奶奶那吃的饺子！',/吃饭|吃了吗|吃了没|饿不饿/],
    ['现在几点了？','请看屏幕右下角！',/几点|时间/],
    ['今天过的怎么样？','过的很好啊，盒子世界每天都很快乐！',/今天过的怎么样|过得怎么样/],
    ['今天天气好吗？','你看下窗外就知道了！',/天气|下雨|下雪|晴天/],
    ['我要走啦！','拜拜！记得明天还要来哦！',/我要走|再见|拜拜|回头见/],
    ['我今天很开心！','开心就好啊，我每天在盒子世界都很开心。',/开心|高兴|快乐/]
  ];
  const MAX_TEXT=120,MAX_RECORDS=40;
  let settings={},initialized=false,session=null,layer=null,panel=null,input=null,sendButton=null,log=null,quickButton=null,quickMenu=null,scrollRange=null,status=null,returnFocus=null,version=0,loading=null;
  const make=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=String(text);return node;};
  function owned(instanceId,account){
    const profile=root.BoxAPI?.getProfile?.();
    if(!profile||typeof profile.account!=='string'||!/^[1-9]\d{6}$/.test(profile.account)||(account&&profile.account!==account))return null;
    const rows=profile.inventory?.spirits;
    if(!Array.isArray(rows)||typeof instanceId!=='string'||!instanceId)return null;
    const row=rows.find(value=>value&&value.instanceId===instanceId&&(Object.hasOwn(SPECIES,value.id)||root.BoxCompanions?.isFighter?.(value.id)));
    return row?{account:profile.account,row,name:typeof row.name==='string'&&row.name.trim()?row.name.trim().slice(0,120):SPECIES[row.id]||'精灵'}:null;
  }
  function paintPortrait(portrait,row){
    const art=root.BoxCompanions?.formArt?.(row)||'map/spirit/'+row.id+'.png';
    if(portrait.dataset.art===art)return;
    portrait.dataset.species=row.id;portrait.dataset.art=art;portrait.src=art;
  }
  function current(token=version){
    if(token!==version||!session||!layer)return null;
    const value=owned(session.instanceId,session.account);
    if(!value){close({restoreFocus:false});return null;}
    const portrait=panel?.querySelector('.spirit-chat-portrait');
    if(portrait){
      paintPortrait(portrait,value.row);
      portrait.alt=value.name;panel.setAttribute('aria-label','和'+value.name+'聊天');
    }
    return value;
  }
  function control(className,label,fn){const node=make('button',className,label);node.type='button';node.setAttribute('aria-label',label);node.addEventListener('click',fn);return node;}
  function close(options={}){
    loading?.cancel();loading=null;
    const focus=returnFocus;version++;layer?.remove();layer=panel=input=sendButton=log=quickButton=quickMenu=scrollRange=status=null;session=null;returnFocus=null;
    if(options.restoreFocus!==false&&focus?.isConnected)focus.focus?.();
  }
  function syncScroll(){
    if(!log||!scrollRange)return;
    const maximum=Math.max(0,Math.ceil((log.scrollHeight||0)-(log.clientHeight||0)));
    scrollRange.max=String(maximum);scrollRange.value=String(Math.min(maximum,Math.max(0,log.scrollTop||0)));scrollRange.disabled=maximum===0;
  }
  function record(speaker,text){const line=make('p','spirit-chat-message');line.append(make('span','spirit-chat-speaker',speaker+'：'),make('span','spirit-chat-text',text));log.append(line);while(log.children.length>MAX_RECORDS)log.children[0].remove();}
  function reply(text){
    const normalized=text.replace(/[\s？?！!。]/g,'');
    // Match the topic before the broad “怎么样” at the end of a question.
    const match=QUESTIONS.find(([, ,pattern])=>pattern.test(normalized));
    if(match)return match[1];
    if(/怎么样/.test(normalized))return QUESTIONS[2][1];
    return '我还不知道怎么回答你这个问题哦！';
  }
  function draftChanged(token){if(!current(token))return;sendButton.disabled=!input.value.trim();status.textContent='';}
  function setQuick(open){
    quickMenu.hidden=!open;
    quickButton.setAttribute('aria-expanded',String(open));
  }
  function send(token,choice){
    const value=current(token);if(!value)return false;
    const text=choice?choice[0]:input.value.trim();
    if(!text){sendButton.disabled=true;return false;}
    if([...text].length>MAX_TEXT){status.textContent='一次最多说'+MAX_TEXT+'个字。';return false;}
    record('我',text);record(value.name,choice?choice[1]:reply(text));
    if(!choice)input.value='';
    sendButton.disabled=!input.value.trim();
    setQuick(false);status.textContent='';log.scrollTop=log.scrollHeight;syncScroll();
    if(choice)quickButton.focus();else input.focus();
    return true;
  }
  function keydown(event,token){
    if(!current(token))return;
    if(event.key==='Escape'){
      event.preventDefault();event.stopPropagation();
      if(!quickMenu.hidden){setQuick(false);quickButton.focus();}else close();
      return;
    }
    if(event.key==='Tab'){
      const controls=[...panel.querySelectorAll('button,input,[tabindex="0"]')].filter(node=>!node.disabled&&!node.hidden&&!(quickMenu.hidden&&quickMenu.contains(node)));
      const first=controls[0],last=controls[controls.length-1];
      if(!first){event.preventDefault();panel.focus();}
      else if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel)){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===panel)){event.preventDefault();first.focus();}
    }
    event.stopPropagation();
  }
  function decorate(panel){
    const body=make('img','spirit-chat-board-art');body.src='UI/spirit-chat/wood-chat-body-v2.png';body.alt='';body.draggable=false;body.setAttribute('aria-hidden','true');
    const paper=make('span','spirit-chat-paper-face'),backing=make('span','spirit-chat-footer-backing');paper.setAttribute('aria-hidden','true');backing.setAttribute('aria-hidden','true');
    const circle=make('span','spirit-chat-portrait-frame'),disc=make('img','spirit-chat-disc-art');disc.src='UI/spirit-chat/wood-chat-shell-v1.png';disc.alt='';disc.draggable=false;circle.setAttribute('aria-hidden','true');circle.append(disc);
    const footer=make('span','spirit-chat-footer-frame'),rail=make('img','spirit-chat-footer-art');rail.src=body.src;rail.alt='';rail.draggable=false;footer.setAttribute('aria-hidden','true');footer.append(rail);
    panel.append(backing,body,paper,circle,footer);
    return [body.src,disc.src];
  }
  function open(instanceId){
    if(!initialized)init();
    if(session)current();
    const value=owned(instanceId);if(!value)return false;
    close({restoreFocus:false});returnFocus=document.activeElement;session={account:value.account,instanceId};const token=version;
    settings.stopMovement?.();
    layer=make('div','box-spirit-chat-layer');layer.id='spiritChatLayer';
    panel=make('section','spirit-chat-panel');panel.tabIndex=-1;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','和'+value.name+'聊天');
    const artwork=decorate(panel);
    const portrait=make('img','spirit-chat-portrait');paintPortrait(portrait,value.row);portrait.alt=value.name;portrait.draggable=false;
    const exit=control('spirit-chat-close','关闭精灵聊天',()=>{if(current(token))close();});exit.textContent='×';
    log=make('div','spirit-chat-log');log.setAttribute('role','log');log.setAttribute('aria-live','polite');log.setAttribute('aria-label','本次问答记录');log.tabIndex=0;
    const quick=quickButton=control('spirit-chat-quick','快捷语言',()=>{
      if(!current(token))return;
      setQuick(quickMenu.hidden);
    });
    quick.setAttribute('aria-expanded','false');quick.setAttribute('aria-controls','spiritChatQuickMenu');
    quickMenu=make('div','spirit-chat-quick-menu');quickMenu.id='spiritChatQuickMenu';quickMenu.hidden=true;
    quickMenu.setAttribute('role','group');quickMenu.setAttribute('aria-label','点一句直接和精灵聊天');
    for(const choice of QUESTIONS)quickMenu.append(control('spirit-chat-question',choice[0],()=>{
      if(current(token)&&!quickMenu.hidden)send(token,choice);
    }));
    input=make('input','spirit-chat-input');input.type='text';input.autocomplete='off';input.maxLength=MAX_TEXT*2;input.setAttribute('aria-label','对精灵说的话');input.addEventListener('input',()=>draftChanged(token));
    input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing&&!event.shiftKey){event.preventDefault();event.stopPropagation();send(token);}});
    sendButton=control('spirit-chat-send','发送',()=>send(token));sendButton.disabled=true;
    const up=control('spirit-chat-scroll-up','向上查看聊天记录',()=>{if(!current(token))return;log.scrollTop=Math.max(0,(log.scrollTop||0)-72);syncScroll();});up.textContent='';
    const down=control('spirit-chat-scroll-down','向下查看聊天记录',()=>{if(!current(token))return;log.scrollTop=Math.min(Math.max(0,log.scrollHeight-log.clientHeight),(log.scrollTop||0)+72);syncScroll();});down.textContent='';
    scrollRange=make('input','spirit-chat-scroll');scrollRange.type='range';scrollRange.min='0';scrollRange.max='0';scrollRange.value='0';scrollRange.disabled=true;scrollRange.setAttribute('aria-label','聊天记录位置');scrollRange.addEventListener('input',()=>{if(!current(token))return;log.scrollTop=Number(scrollRange.value)||0;});log.addEventListener('scroll',()=>{if(current(token))syncScroll();});
    status=make('p','spirit-chat-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    panel.append(portrait,exit,log,quick,quickMenu,input,sendButton,up,down,scrollRange,status);layer.append(panel);document.body.append(layer);
    layer.addEventListener('pointerdown',event=>{
      if(current(token)&&!quickMenu.hidden&&event.target!==quick&&!quickMenu.contains(event.target))setQuick(false);
    });
    for(const type of ['pointerdown','click'])layer.addEventListener(type,event=>event.stopPropagation());
    layer.addEventListener('keydown',event=>keydown(event,token));
    // The theater checks this dialog and instance synchronously. Keep them
    // mounted while the wood frame and owned spirit portrait decode.
    const job=root.BoxLoading?.waitForArt?.({
      layer,panel,label:'精灵聊天',urls:[...artwork,portrait.src],hide:true,onCancel:close
    });
    if(job){
      loading=job;
      job.promise.then(loaded=>{
        if(loading!==job)return;
        loading=null;
        if(loaded&&current(token)){
          if(document.activeElement===panel)input.focus({preventScroll:true});
          syncScroll();
        }
      });
    }else{input.focus();syncScroll();}
    return true;
  }
  function onProfile(){if(session)current();}
  const sceneChanged=()=>close({restoreFocus:false});
  function init(options={}){settings=options;if(!initialized){initialized=true;root.addEventListener('box:profile',onProfile);for(const type of ['box:scenechanged','box:logout','pagehide'])root.addEventListener(type,sceneChanged);}return api;}
  const api={init,open,close,onProfile,sceneChanged,get visible(){return !!layer;},get instanceId(){return session?.instanceId||'';}};root.BoxSpiritChat=api;
})(window);
