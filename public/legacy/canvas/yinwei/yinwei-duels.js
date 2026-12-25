/* Cookie-owned real friend duel adapter. Never calls local Battle/BoxSave rules. */
(function(root){
  'use strict';
  const readPath='/api/yinwei/duels',actionPath=readPath+'/action',catalogPath=readPath+'/catalog';
  const liveStatuses=new Set(['pending','active']),skillNames={spin:'急速旋转',wheel:'无敌风火轮'};
  const resultArt=Object.fromEntries([['panel','panel-v1.png'],['victory','victory-title-v1.png'],['defeat','defeat-title-v1.png']].map(([key,file])=>[key,{src:'assets/episode2/duel-result-r27/'+file,status:'idle',image:null}]));
  const preparationArt={board:{src:'assets/preparation-board-v1.png',status:'idle'},fight:{src:'assets/episode2/preparation-r31/battle-button-v1.png',status:'idle'},lock:{src:'assets/tutorial-icons-v1.png',status:'idle'},inventory:{src:'assets/episode2/preparation-source-r32/inventory-frame-v1.png',status:'idle'},portrait:{src:'assets/episode2/preparation-source-r32/portrait-frame-v1.png',status:'idle'},tools:{src:'assets/episode2/preparation-source-r32/inventory-tools-v1.png',status:'idle'}};
  let config={},initialized=false,opened=false,generation=0,actor='',server=0,state=null,duel=null,trackedId='',revision=-1,acceptedTime=-1,acceptedSerial=-1,serial=0,catalog=null,catalogTask=null;
  let layer=null,panel=null,notice='',failed=false,controlBusy=false,awaitingScope=false,readTask=null,inputTask=null,timer=null,lastRead=0,lastInput=0,clockAt=0,clockTick=0,sequence=0;
  let battleId='',battleReady=false,assetTask=null,eventId=0,resultShown=false,controls=null,returnFocus=null,savedUI=null,abortedId='';
  let combatMode='standard',selectedTarget='',ownerView='friends',friendPage=0,retainedOwner=false;
  let ownedInventory=null,inventoryTask=null,inventoryAttempted=false,inventoryError='',inventoryCategory='talisman',inventoryPage=0,selectedInventory='';
  const keys=new Set(),pointers=new Map(),effects=new Set(),listeners=[],combatListeners=[],resultListeners=[],panelListeners=[];
  const $=id=>document.getElementById(id),time=()=>performance.now(),serverTime=()=>clockAt+Math.max(0,time()-clockTick);
  const node=(tag,cls,text)=>{const value=document.createElement(tag);if(cls)value.className=cls;if(text!==undefined)value.textContent=String(text);return value;};
  const button=(cls,label,callback,text=label)=>{const value=node('button',cls,text);value.type='button';value.setAttribute('aria-label',label);value.addEventListener('click',callback);return value;};
  const profile=()=>config.getProfile?.()||null;
  const sameActor=()=>String(profile()?.account||'')===actor;
  const drawableAvatar=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
  const scopeValid=()=>sameActor()&&profile()?.server===server&&profile()?.scene==='meditationRoom';
  const mine=value=>value?.fighters?.find(fighter=>fighter.account===actor);
  const participant=value=>value&&(value.challenger?.account===actor||value.recipient?.account===actor);
  const arenaFor=value=>value?.arena==='underwater'?'underwater':'temple';
  function syncResultArt(){
    if(!opened||failed||!resultShown||!battleReady||!scopeValid()||duel?.id!==battleId||config.getView()!=='battle')return;
    const result=$('result-mask');if(!result?.classList.contains('yd-result')||result.dataset.duelId!==battleId)return;
    result.classList.toggle('yd-result-panel-ready',resultArt.panel.status==='ready');result.classList.toggle('yd-result-title-ready',resultArt[result.dataset.duelOutcome]?.status==='ready');
  }
  function preloadResultArt(){
    if(typeof root.Image!=='function')return;
    for(const entry of Object.values(resultArt)){if(entry.status!=='idle')continue;entry.status='loading';let image;
      try{image=new root.Image();entry.image=image;const finish=loaded=>{if(entry.image!==image)return;entry.status=loaded&&image.naturalWidth>0&&image.naturalHeight>0?'ready':'failed';image.onload=null;image.onerror=null;syncResultArt();};image.onload=()=>finish(true);image.onerror=()=>finish(false);image.decoding='async';image.src=entry.src;}
      catch{entry.status='failed';if(image){image.onload=null;image.onerror=null;}syncResultArt();}
    }
  }
  function preloadPreparationArt(){
    if(typeof root.Image!=='function')return;
    for(const entry of Object.values(preparationArt)){
      if(entry.status!=='idle')continue;entry.status='loading';let image;
      try{image=new root.Image();entry.image=image;const finish=loaded=>{if(entry.image!==image)return;entry.status=loaded&&image.naturalWidth>0&&image.naturalHeight>0?'ready':'failed';image.onload=null;image.onerror=null;if(opened)renderPanel();};image.onload=()=>finish(true);image.onerror=()=>finish(false);image.decoding='async';image.src=entry.src;}
      catch{entry.status='failed';if(image){image.onload=null;image.onerror=null;}}
    }
  }
  function preparationImage(key,cls){
    const entry=preparationArt[key],image=node('img',cls),token=generation,host=panel;
    image.addEventListener('error',()=>{
      if(!opened||token!==generation||!image.isConnected||host!==panel||!host.contains(image)||!scopeValid()||entry.status!=='ready')return;
      entry.status='failed';renderPanel();
    });
    image.src=entry.src;image.alt='';image.draggable=false;return image;
  }
  const selectedFriend=()=>state?.opponents?.find(friend=>friend.account===selectedTarget)||null;
  function readOwnedInventory(){
    if(!opened||!scopeValid()||inventoryTask||typeof config.getInventory!=='function')return inventoryTask?.promise;
    const token=generation,who=actor,task={promise:null};inventoryAttempted=true;inventoryError='';
    task.promise=(async()=>{try{
      const data=await Promise.resolve().then(()=>config.getInventory());
      if(!opened||token!==generation||who!==actor||!scopeValid()||inventoryTask!==task)return;
      const next=data?.kunta;
      if(!Object.hasOwn(data||{},'kunta')||data.profile&&(data.profile.account!==who||data.profile.server!==server||data.profile.scene!=='meditationRoom')||next!==null&&(!root.BoxKuntaCard?.validate(next)||next.account!==who||!Array.isArray(next.bag)||!Number.isSafeInteger(next.revision)))throw Error('装备背包暂时无法读取');
      if(next&&ownedInventory&&next.revision<ownedInventory.revision)return;
      ownedInventory=next;inventoryError='';renderPanel();
    }catch(error){if(opened&&token===generation&&who===actor&&scopeValid()&&inventoryTask===task){inventoryError=error?.message||'装备背包暂时无法读取';renderPanel();}}
    finally{if(inventoryTask===task)inventoryTask=null;}})();inventoryTask=task;return task.promise;
  }
  function renderOwnedInventory(){
    const inventory=node('section','yd-owned-inventory');inventory.setAttribute('aria-label','我的昆塔装备背包');
    if(preparationArt.inventory.status==='ready')inventory.append(preparationImage('inventory','yd-inventory-frame'));
    const tabs=node('nav','yd-inventory-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','装备分类');
    // These labels use the existing local equipment types. The obscured first
    // source tab is not evidence for a recovered original category protocol.
    for(const [id,label]of [['talisman','法宝'],['weapon','武器'],['mask','面具'],['auxiliary','法具'],['material','材料']]){
      const tab=button('yd-inventory-tab',label,()=>{if(!opened||!tab.isConnected||!scopeValid())return;inventoryCategory=id;inventoryPage=0;selectedInventory='';renderPanel();});tab.setAttribute('role','tab');tab.setAttribute('aria-selected',String(inventoryCategory===id));tabs.append(tab);
    }
    inventory.append(tabs);const grid=node('div','yd-inventory-grid');grid.setAttribute('role','tabpanel');grid.setAttribute('aria-label','当前分类物品');
    const items=(ownedInventory?.bag||[]).filter(item=>item.type===inventoryCategory&&typeof item.instanceId==='string'&&item.instanceId);
    const pages=Math.max(1,Math.ceil(items.length/12));inventoryPage=Math.min(inventoryPage,pages-1);
    for(let index=0;index<12;index++){
      const item=items[inventoryPage*12+index];if(!item){const empty=node('div','yd-inventory-cell');empty.setAttribute('aria-label','空物品格');grid.append(empty);continue;}
      const cell=button('yd-inventory-cell yd-inventory-item',item.name,()=>{if(!opened||!cell.isConnected||!scopeValid())return;selectedInventory=selectedInventory===item.instanceId?'':item.instanceId;renderPanel();},'');cell.dataset.instanceId=item.instanceId;cell.setAttribute('aria-pressed',String(selectedInventory===item.instanceId));cell.title=item.name+' · Lv'+item.levelReq+(item.equippedSlot!==null&&item.equippedSlot!==undefined?' · 已装备':'');if(root.BoxKuntaCard)cell.append(root.BoxKuntaCard.icon(item));grid.append(cell);
    }
    inventory.append(grid);
    const chosen=items.find(item=>item.instanceId===selectedInventory);if(chosen){const tip=node('div','yd-inventory-detail');tip.setAttribute('role','status');tip.textContent=chosen.name+' · Lv'+chosen.levelReq;inventory.append(tip);}
    if(pages>1){const pagination=node('div','yd-inventory-pages');for(const [step,label]of [[-1,'上一页装备'],[1,'下一页装备']]){const page=button('yd-inventory-page',label,()=>{if(!opened||!page.isConnected||!scopeValid())return;inventoryPage+=step;selectedInventory='';renderPanel();},step<0?'‹':'›');page.disabled=step<0?inventoryPage===0:inventoryPage===pages-1;pagination.append(page);}inventory.append(pagination);}
    if(inventoryError){const retry=button('yd-inventory-retry','重新读取装备背包',()=>{if(opened&&retry.isConnected)readOwnedInventory();},'重新读取');retry.title=inventoryError;inventory.append(retry);}
    panel.append(inventory);
    if(preparationArt.tools.status==='ready'){const tools=node('div','yd-inventory-tools');tools.setAttribute('aria-hidden','true');tools.append(preparationImage('tools','yd-inventory-tools-art'));panel.append(tools);}
  }
  function selectFriend(account,control){
    if(!opened||failed||controlBusy||!scopeValid()||control&&!control.isConnected||liveStatuses.has(duel?.status))return;
    const friend=state?.opponents?.find(value=>value.account===account);if(!friend?.available)return;
    selectedTarget=account;ownerView='owner';notice='';renderPanel();panel?.querySelector('.yd-owner-fight')?.focus();
  }
  function ownerLevel(friend){const level=friend?.preparation?.combat?.level;return Number.isSafeInteger(level)&&level>0?'Lv'+level:'等级未登记';}
  function renderOwner(){
    layer.classList.add('yd-owner-context');panel.classList.add('yd-owner-panel');
    const friend=selectedFriend(),scene=node('section','yd-owner-scene');scene.setAttribute('aria-label',friend?friend.name+'的道场院主页面':'道场好友');
    if(friend){
      scene.dataset.account=friend.account;
      if(drawableAvatar(friend.avatar)){const figure=node('canvas','yd-owner-avatar');figure.width=177;figure.height=166;figure.setAttribute('aria-label',friend.name+'的已保存形象');config.drawAvatar(figure,friend.avatar);scene.append(figure);}else scene.append(node('p','yd-owner-avatar yd-avatar-unavailable','形象暂时无法读取'));
      scene.append(node('h3','yd-owner-name',friend.name),node('p','yd-owner-level',ownerLevel(friend)));
      const fight=button('btn btn-gold yd-owner-fight','进入战前准备',()=>{
        if(!opened||!fight.isConnected||failed||controlBusy||!scopeValid()||liveStatuses.has(duel?.status)||selectedTarget!==friend.account||!selectedFriend()?.available)return;
        ownerView='prepare';notice='';renderPanel();panel?.querySelector('.yd-fight')?.focus();
      },'战斗');fight.disabled=controlBusy||!scopeValid()||!friend.available;
      scene.append(fight,button('btn btn-grey yd-owner-back','返回道场好友',()=>{if(!opened||controlBusy||liveStatuses.has(duel?.status))return;selectedTarget='';ownerView='friends';notice='';renderPanel();},'返回好友'));
    }
    panel.append(scene);
    const strip=node('section','yd-friend-strip');strip.setAttribute('aria-label','道场好友选择');
    const tabs=node('div','yd-friend-tabs'),friends=button('yd-friend-tab','道场好友',()=>{},'好友');
    if(config.embedded&&typeof config.eventTarget?.postMessage==='function'){
      const recommend=button('yd-friend-tab','推荐道场（单人切磋）',()=>{
        if(!recommend.isConnected||!opened||failed||controlBusy||liveStatuses.has(duel?.status)||!scopeValid())return;
        config.eventTarget.postMessage({type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:'sparring'},root.location.origin);
      },'推荐');
      recommend.disabled=!scopeValid();recommend.title='推荐道场 · 单人切磋，不算联机使命';tabs.append(recommend);
    }
    friends.setAttribute('aria-pressed','true');tabs.append(friends);
    strip.append(tabs,button('btn btn-grey yd-refresh','刷新道场好友',refresh,'刷新'));
    const people=state.opponents||[],pages=Math.ceil(people.length/6);friendPage=Math.max(0,Math.min(friendPage,Math.max(0,pages-1)));
    const list=node('div','yd-friends');list.setAttribute('role','list');const page=people.slice(friendPage*6,(friendPage+1)*6);
    for(let index=0;index<6;index++){
      const person=page[index];if(!person){const empty=node('div','yd-friend-empty');empty.setAttribute('aria-label','空位');list.append(empty);continue;}
      const row=button('yd-friend','挑战'+person.name+'（'+person.account+'）',()=>selectFriend(person.account,row),'');row.dataset.account=person.account;row.setAttribute('aria-pressed',String(person.account===selectedTarget));row.disabled=controlBusy||!person.available||!scopeValid();
      const figure=drawableAvatar(person.avatar)?node('canvas','yd-avatar'):node('span','yd-avatar yd-avatar-unavailable','形象暂缺');if(drawableAvatar(person.avatar)){figure.width=92;figure.height=86;config.drawAvatar(figure,person.avatar);}
      row.append(figure,node('span','yd-friend-name',person.name),node('small','yd-friend-account','盒号 '+person.account),node('b','yd-friend-level',ownerLevel(person)));list.append(row);
    }
    strip.append(list);if(!people.length)strip.append(node('p','yd-empty','暂无可挑战好友。请先添加好友并等对方同服道场上线。'));
    const navigation=node('div','yd-friend-pages');for(const [step,label,text] of [[-1,'上一页道场好友','‹'],[1,'下一页道场好友','›']]){const control=button('yd-friend-page',label,()=>{if(!control.isConnected||!opened||controlBusy||liveStatuses.has(duel?.status))return;friendPage+=step;renderPanel();panel?.querySelector('.yd-friend-pages')?.querySelectorAll('button').forEach(value=>{if(value.getAttribute('aria-label')===label)value.focus();});},text);control.disabled=controlBusy||(step<0?friendPage===0:friendPage+1>=pages);navigation.append(control);}
    navigation.append(node('span','yd-friend-page-label',pages?friendPage+1+' / '+pages:'0 / 0'));strip.append(navigation);panel.append(strip);
  }
  function returnToOwner(){
    if(!opened||!resultShown||duel?.status!=='completed'||!scopeValid())return close();
    const other=duel.fighters?.find(fighter=>fighter.account!==actor)?.account;
    generation++;readTask=null;inputTask=null;inventoryTask=null;controlBusy=false;
    selectedTarget=state?.opponents?.some(friend=>friend.account===other)?other:'';ownerView=selectedTarget?'owner':'friends';notice=selectedTarget?'':'这位好友已不在同服道场可挑战名单中，请重新选择好友。';
    trackedId='';duel=null;retainedOwner=true;restoreBattle({leave:true,keepOpen:true});renderPanel();startLoop();refresh();panel?.querySelector('.yd-owner-fight')?.focus();
  }
  function preparedPerson(person,mode,frozen=false){
    if(!person)return null;
    if(mode==='standard')return {account:person.account,name:person.name,avatar:person.avatar,combat:null,slots:[],maxHp:frozen?person.maxHp:state?.rules?.maxHp};
    if(frozen)return {account:person.account,name:person.name,avatar:person.avatar,combat:person.combat||null,slots:person.slots||[],attribute:person.attribute};
    const source=person.account===actor?state?.preparation?.own:person.preparation;
    if(state?.preparation?.version!==1||state.preparation.kind!=='live-preview'||source?.account!==person.account)return {account:person.account,name:person.name,avatar:person.avatar,combat:null,slots:[]};
    return {...source,name:person.name};
  }
  function preparationSide(person,side,mode,frozen){
    const group=node('section','yd-preparation-side yd-side-'+side);group.dataset.side=side;group.dataset.account=person?.account||'';group.setAttribute('aria-label',(side==='me'?'我的':'好友的')+'备战资料');
    if(!person){group.append(node('p','yd-preparation-unavailable','备战资料暂时无法读取'));return group;}
    if(drawableAvatar(person.avatar)){const figure=node('canvas','yd-preparation-avatar');figure.width=177;figure.height=166;figure.setAttribute('aria-label',person.name+'的已保存形象');if(!root.BoxKuntaCard?.paintMask?.(figure,person.combat?.equipment?.mask,person.combat?.capMask))config.drawAvatar(figure,person.avatar);group.append(figure);}else group.append(node('p','yd-preparation-avatar yd-avatar-unavailable','形象暂时无法读取'));
    const info=node('div','yd-preparation-info');info.append(node('h3','yd-preparation-name',person.name));
    const combat=mode==='kunta'?person.combat:null,stats=combat?.stats?.total;
    const values=[['等级',combat?'Lv'+combat.level:'—'],['体力',combat?combat.maxHp:Number.isSafeInteger(person.maxHp)?person.maxHp:'—'],['属性',combat?person.attribute||'—':'—'],['力量',stats?.strength??'—'],['敏捷',stats?.agility??'—']];
    const details=node('dl','yd-preparation-stats');for(const [name,value]of values){details.append(node('dt','',name),node('dd','',value));}info.append(details);group.append(info);
    for(const [slot,label]of [['weapon','主武器'],['talisman','主法宝']]){const item=combat?.equipment?.[slot],holder=node('div','yd-preparation-main yd-main-'+slot);holder.setAttribute('aria-label',label+'：'+(combat?(item?.name||'空'):'不使用装备'));holder.title=holder.getAttribute('aria-label');if(item&&root.BoxKuntaCard)holder.append(root.BoxKuntaCard.icon(item));group.append(holder);}
    const slots=node('div','yd-preparation-slots');
    for(let index=0;index<12;index++){
      const metadata=mode==='kunta'?person.slots?.find(value=>value.index===index):null,item=combat?.equipment?.auxiliary?.[index],cell=node('div','yd-preparation-slot');cell.dataset.slot=String(index);
      const text=mode==='standard'?'辅助位 '+(index+1)+'：标准对战不使用装备':!combat||!metadata?'辅助位 '+(index+1)+'：装备资料未公开':metadata.unlocked?'辅助位 '+(index+1)+'：'+(item?.name||'空'):'辅助位 '+(index+1)+'：昆塔 Lv'+metadata.unlockLevel+' 开放';
      cell.setAttribute('aria-label',text);cell.title=text;if(metadata&&!metadata.unlocked){cell.classList.add('yd-preparation-locked');cell.append(node('span','yd-preparation-lock-label','Lv'+metadata.unlockLevel));}else if(item&&root.BoxKuntaCard)cell.append(root.BoxKuntaCard.icon(item));slots.append(cell);
    }
    group.append(slots);return group;
  }
  function renderPreparation(other,mode,{frozen=false}={}){
    const board=node('div','yd-preparation');board.dataset.mode=mode;board.dataset.frozen=String(frozen);
    const liveOwn=state?.preparation?.version===1&&state.preparation.kind==='live-preview'&&state.preparation.own?.account===actor?state.preparation.own:null;
    const ownSource=frozen?mine(duel):{account:actor,name:profile()?.name||actor,avatar:liveOwn?.avatar};
    const own=preparedPerson(ownSource,mode,frozen),peer=preparedPerson(other,mode,frozen);
    panel.classList.add('yd-preparation-panel');panel.classList.toggle('yd-board-ready',preparationArt.board.status==='ready');panel.classList.toggle('yd-lock-art-ready',preparationArt.lock.status==='ready');panel.classList.toggle('yd-inventory-art-ready',preparationArt.inventory.status==='ready');panel.classList.toggle('yd-portrait-art-ready',preparationArt.portrait.status==='ready');
    layer.classList.add('yd-source-preparation');layer.classList.toggle('yd-source-embedded',!!config.embedded);const close=panel.querySelector('.yd-close');if(close)close.hidden=!!config.embedded;
    if(preparationArt.board.status==='ready')board.append(preparationImage('board','yd-preparation-art'));
    board.append(preparationSide(own,'me',mode,frozen),preparationSide(peer,'en',mode,frozen));
    const incoming=duel?.status==='pending'&&duel.recipient.account===actor;
    const label=incoming?'接受好友挑战':'发起好友挑战',fight=button('yd-fight',label,()=>{
      if(!fight.isConnected||!opened||failed||controlBusy||!scopeValid())return;
      if(incoming){if(duel?.status==='pending'&&duel.recipient.account===actor&&duel.id===fight.dataset.duelId)action('accept',duel.id);}
      else if(!liveStatuses.has(duel?.status)&&selectedTarget===other?.account&&selectedFriend()?.available&&(combatMode!=='kunta'||state?.preparation?.own?.combat&&selectedFriend()?.preparation?.combat))action('invite',selectedTarget);
    },'战斗');fight.dataset.duelId=duel?.id||'';
    fight.disabled=controlBusy||!scopeValid()||duel?.status==='active'||duel?.status==='pending'&&!incoming||!liveStatuses.has(duel?.status)&&!selectedFriend()?.available||mode==='kunta'&&(!own?.combat||!peer?.combat);
    if(preparationArt.fight.status==='ready'){fight.classList.add('yd-fight-art-ready');fight.append(preparationImage('fight','yd-fight-art'));}
    board.append(fight);const status=node('p','yd-preparation-status');status.setAttribute('aria-live','polite');status.textContent=duel?.status==='active'?'正在加载战斗画面…':duel?.status==='pending'?incoming?'点击战斗接受好友邀请':'等待好友接受挑战':mode==='kunta'&&(!own?.combat||!peer?.combat)?'双方需先登记昆塔，才能使用装备挑战':'';board.append(status);panel.append(board);renderOwnedInventory();
  }
  function listen(target,type,callback,options,list=listeners){if(!target?.addEventListener)return;target.addEventListener(type,callback,options);list.push(()=>target.removeEventListener?.(type,callback,options));}
  function unlisten(list){list.splice(0).forEach(remove=>remove());}
  function requestId(){if(root.crypto?.randomUUID)return root.crypto.randomUUID();if(!root.crypto?.getRandomValues)throw Error('无法创建挑战操作编号');const bytes=new Uint8Array(16);root.crypto.getRandomValues(bytes);return Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join('');}
  const request=(path,options={})=>config.request(path,{...options,adoptProfile:false});
  function later(callback,ms){const token=generation,id=setTimeout(()=>{effects.delete(id);if(token===generation&&opened)callback();},ms);effects.add(id);}
  function clearEffects(){effects.forEach(id=>clearTimeout(id));effects.clear();for(const id of ['bt-me','bt-en']){$(id)?.classList.remove('duel-spin','duel-wheel','duel-attack','struck','defeated','has-tears');const fx=$('bt-'+(id==='bt-me'?'me':'en')+'-fx');fx?.replaceChildren();}const caption=$('battle-skill');if(caption){caption.textContent='';caption.classList.add('hidden');}}
  function clearInput(){keys.clear();pointers.clear();}
  function stopLoop(){clearInterval(timer);timer=null;clearInput();unlisten(combatListeners);clearEffects();}
  function startLoop(){if(!timer&&!failed&&opened)timer=setInterval(tick,100);}
  function bodyInput(){const actions=new Set([...keys,...pointers.values()]);return {horizontal:Number(actions.has('right'))-Number(actions.has('left')),jump:actions.has('jump'),attack:actions.has('attack'),skill:actions.has('wheel')?'wheel':actions.has('spin')?'spin':null};}
  function bestLeave(value=duel){if(!participant(value)||!liveStatuses.has(value.status)||!sameActor())return;try{const action=value.status==='pending'?(value.challenger.account===actor?'cancel':'reject'):'leave';Promise.resolve(request(actionPath,{method:'POST',body:{action,duelId:value.id,requestId:requestId()}})).catch(()=>{});}catch{}}
  function fail(error,{terminate=true}={}){if(!opened)return;if(terminate){abortedId=duel?.id||'';bestLeave();}generation++;failed=true;controlBusy=false;stopLoop();readTask=null;inputTask=null;assetTask?.meter?.close();assetTask=null;inventoryTask=null;inventoryAttempted=false;ownedInventory=null;inventoryError='';selectedInventory='';notice=error?.message||'连接中断，操作已经停止';if(controls)for(const control of controls.querySelectorAll('button'))control.disabled=true;renderPanel();}
  function restoreBattle({leave=false,keepOpen=false}={}){
    clearInput();unlisten(combatListeners);unlisten(resultListeners);clearEffects();controls?.remove();controls=null;
    for(const id of ['bt-me','bt-en']){const value=$(id);if(value)for(const key of ['left','right','top','bottom'])value.style[key]='';}
    for(const id of ['bt-me-cv','bt-en-cv']){const value=$(id);if(value){value.style.transform='';value.style.removeProperty?.('--duel-facing');}}
    for(const id of ['bt-me-slots','bt-en-slots']){const value=$(id);if(value){delete value.dataset.duelId;value.replaceChildren();}}
    $('screen-battle')?.classList.remove('yinwei-live-duel');const result=$('result-mask');if(result){result.classList.add('hidden');result.classList.remove('yd-result','yd-result-panel-ready','yd-result-title-ready');delete result.dataset.duelOutcome;delete result.dataset.duelId;}
    const countdown=$('battle-countdown');if(countdown){countdown.textContent='';countdown.classList.add('hidden');}
    if(savedUI){savedUI.forEach(saved=>{if(saved.nodes!==undefined)saved.value.replaceChildren(...saved.nodes);else if(saved.text!==undefined)saved.value.textContent=saved.text;else{saved.value.disabled=saved.disabled;saved.value.classList.toggle('hidden',saved.hidden);}});savedUI=null;}
    const hadBattle=!!battleId;battleId='';battleReady=false;assetTask?.meter?.close();assetTask=null;resultShown=false;if(leave&&hadBattle)config.leaveBattle(keepOpen?{keepOpen:true}:undefined);
  }
  function close({sendLeave=true}={}){if(!opened)return;if(sendLeave)bestLeave();const leaveOwner=retainedOwner&&!battleId;retainedOwner=false;opened=false;generation++;stopLoop();unlisten(panelListeners);restoreBattle({leave:true});if(leaveOwner)config.leaveBattle();layer?.remove();layer=null;panel=null;state=null;duel=null;trackedId='';selectedTarget='';readTask=null;inputTask=null;inventoryTask=null;ownedInventory=null;inventoryAttempted=false;inventoryError='';controlBusy=false;failed=false;if(returnFocus?.isConnected)returnFocus.focus?.();returnFocus=null;}
  function mount(){if(layer)return;returnFocus=document.activeElement;layer=node('div','mask yd-mask');layer.id='yinweiDuelPanel';panel=node('section','panel frame yd-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','道场挑战好友');panel.tabIndex=-1;layer.append(panel);(config.container||$('app')||document.body).append(layer);listen(layer,'keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation?.();close();}else if(event.key==='Tab'){const controls=[...panel.querySelectorAll('button:not(:disabled),select')].filter(value=>!value.disabled),first=controls[0],last=controls.at(-1);if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel)){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===panel)){event.preventDefault();first?.focus();}}},undefined,panelListeners);panel.focus();}
  function renderPanel(){
    if(!opened||!panel)return;if(!sameActor()){close({sendLeave:false});return;}if(battleReady&&!failed&&duel?.status==='active'&&duel.id!==abortedId){layer.classList.add('hidden');return;}if(resultShown&&!failed){layer.classList.add('hidden');return;}layer.classList.remove('hidden','yd-source-preparation','yd-source-embedded','yd-owner-context');const focus=document.activeElement?.getAttribute?.('aria-label');panel.classList.remove('yd-preparation-panel','yd-board-ready','yd-lock-art-ready','yd-inventory-art-ready','yd-portrait-art-ready','yd-owner-panel');panel.replaceChildren();panel.append(node('h2','panel-hd','道场挑战好友'),button('yd-close','关闭好友挑战',()=>close(),'×'));
    const copy=node('p','yd-copy');copy.setAttribute('aria-live','polite');panel.append(copy);
    if(failed){copy.textContent=notice;panel.append(button('btn btn-grey yd-retry','重新读取挑战状态',()=>retry(),'重新读取'));return;}
    if(!state){copy.textContent='正在读取同服道场好友…';return;}
    if(duel?.status==='active'){copy.textContent=duel.id===abortedId?'本次操作已停止，正在结束挑战…':scopeValid()?'正在准备战斗画面…':'正在等待同服道场会话就绪…';if(scopeValid()&&duel.id!==abortedId)renderPreparation(duel.fighters?.find(fighter=>fighter.account!==actor),duel.combatMode==='kunta'?'kunta':'standard',{frozen:true});paintCountdown();return;}
    if(duel?.status==='pending'){
      const challenger=duel.challenger.account===actor,other=challenger?duel.recipient:duel.challenger;copy.textContent=challenger?'已向'+other.name+'（'+other.account+'）发出挑战，等待回应。':other.name+'（'+other.account+'）邀请你进行隐卫挑战。';
      const preview=(state.opponents||[]).find(friend=>friend.account===other.account);renderPreparation({...other,...preview},duel.combatMode==='kunta'?'kunta':'standard');
      panel.append(node('p','yd-expiry',''),node('p','yd-local-note',duel.combatMode==='kunta'?'按当前昆塔装备出战，接受后本场属性固定。切磋不发经验或物品。双方出招并完赛，城东的羊皮卷有机会添一张藏宝图碎片。':'标准道场采用相同的基础属性。本次不收费、不发经验或物品。'));const actions=node('div','panel-ft');if(challenger)actions.append(button('btn btn-grey','撤回挑战邀请',()=>action('cancel',duel.id),'撤回'));else actions.append(button('btn btn-grey','拒绝好友挑战',()=>action('reject',duel.id),'拒绝'));panel.append(actions);
    }else{
      const selected=selectedFriend();if(selected&&ownerView==='prepare'&&scopeValid()){copy.remove();renderPreparation(selected,combatMode);const back=button('btn btn-grey yd-preparation-back','返回院主道场',()=>{if(!back.isConnected||!opened||controlBusy||liveStatuses.has(duel?.status))return;ownerView='owner';renderPanel();panel?.querySelector('.yd-owner-fight')?.focus();},'返回院主');panel.append(back);const message=notice||(duel?terminalText(duel):'');if(message)panel.append(node('p','yd-notice',message));Array.from(panel.querySelectorAll('button:not(:disabled)')).find(value=>value.getAttribute('aria-label')===focus)?.focus();return;}
      copy.textContent=duel?terminalText(duel):scopeValid()?'选择已接受、同服道场在线的好友。':'请先与好友进入同一服务器的隐卫道场。';const mode=node('select','yd-mode');mode.setAttribute('aria-label','好友对战模式');for(const [value,text] of [['standard','标准道场'],['kunta','当前昆塔装备']]){const option=node('option','',text);option.value=value;mode.append(option);}mode.value=combatMode;mode.disabled=controlBusy;mode.addEventListener('change',()=>{if(!mode.isConnected||!opened||controlBusy||failed)return;combatMode=mode.value==='kunta'?'kunta':'standard';renderPanel();});panel.append(mode);const list=node('div','yd-friends');
      renderOwner();
    }
    if(notice)panel.append(node('p','yd-notice',notice));for(const control of panel.querySelectorAll('button'))if(control!==panel.querySelector('.yd-close'))control.disabled=controlBusy||control.disabled;Array.from(panel.querySelectorAll('button:not(:disabled)')).find(value=>value.getAttribute('aria-label')===focus)?.focus();paintCountdown();
  }
  function terminalText(value){if(value.status==='completed'){if(value.winner===actor)return '你获胜了。';if(value.winner===value.challenger.account||value.winner===value.recipient.account)return '本次落败。';return value.winner===null?'双方平局。':'对战已结束。';}return ({rejected:'好友拒绝了本次挑战。',cancelled:'本次挑战已取消。',expired:'本次挑战已超时。',disconnected:'对战已中止，请重新发起挑战。'})[value.status]||'本次挑战已经结束。';}
  function validPacket(data){return data?.yinweiDuels?.account===actor&&Number.isSafeInteger(data.yinweiDuels.revision)&&data.yinweiDuels.revision>=0&&Number.isFinite(data.serverTime);}
  function accept(data,token,order){
    if(!opened||token!==generation||!sameActor())return false;if(!validPacket(data))throw Error('挑战状态无法核对，请重新读取');const next=data.yinweiDuels;
    if(next.revision<revision||next.revision===revision&&(data.serverTime<acceptedTime||data.serverTime===acceptedTime&&order<acceptedSerial))return false;
    revision=next.revision;acceptedTime=data.serverTime;acceptedSerial=order;state=next;clockAt=data.serverTime;clockTick=time();
    const previous=duel,current=participant(next.current)?next.current:null;if(current){if(trackedId!==current.id){trackedId=current.id;eventId=0;sequence=0;}duel=current;}else duel=trackedId?(participant(data.duel)&&data.duel.id===trackedId?data.duel:(next.history||[]).find(value=>value.id===trackedId&&participant(value))||null):null;
    if(liveStatuses.has(duel?.status)){const other=duel.challenger.account===actor?duel.recipient:duel.challenger;selectedTarget=other.account;ownerView='prepare';}
    else if(selectedTarget&&!selectedFriend()){selectedTarget='';ownerView='friends';notice='这位好友已不在同服道场可挑战名单中，请重新选择好友。';}
    const own=mine(duel);if(own&&Number.isSafeInteger(own.lastInputSequence))sequence=own.lastInputSequence;
    if(previous?.id!==duel?.id&&battleId)restoreBattle();if(duel?.status==='active'&&scopeValid()&&duel.id!==abortedId){ensureBattle();if(battleReady){renderBattle();bindCombat();}}else {assetTask?.meter?.close();clearInput();unlisten(combatListeners);if(battleReady&&duel&&!liveStatuses.has(duel.status)&&trackedId===battleId)showResult();}
    renderPanel();if(!inventoryAttempted&&scopeValid())readOwnedInventory();return true;
  }
  async function loadCatalog(){if(catalog)return catalog;if(!catalogTask)catalogTask=request(catalogPath).then(data=>{if(!data?.rules||!data?.skillNames)throw Error('挑战资料暂时无法读取');catalog=data;return data;}).catch(error=>{catalogTask=null;throw error;});return catalogTask;}
  async function refresh(){
    if(!opened||readTask)return readTask?.promise||null;const token=generation,order=++serial,task={promise:null};lastRead=time();task.promise=(async()=>{try{const data=await request(readPath);if(token===generation&&opened)accept(data,token,order);return data;}catch(error){if(token===generation)fail(error);return null;}finally{if(readTask===task)readTask=null;}})();readTask=task;return task.promise;
  }
  async function retry(){if(!opened)return;failed=false;notice='';const token=generation;try{await loadCatalog();await refresh();if(token===generation&&!failed)startLoop();}catch(error){if(token===generation)fail(error);}renderPanel();}
  async function action(name,id){
    if(controlBusy||failed||!opened||!sameActor())return null;controlBusy=true;const token=generation,requestActor=actor,order=++serial;notice='';renderPanel();
    try{const body={action:name,...(name==='invite'?{target:id,...(combatMode==='kunta'?{combatMode:'kunta'}:{})}:{duelId:id}),requestId:requestId()};const data=await request(actionPath,{method:'POST',body});if(!opened||token!==generation||actor!==requestActor||String(profile()?.account||'')!==requestActor){const late=data?.duel||data?.yinweiDuels?.current;if(actor===requestActor&&String(profile()?.account||'')===requestActor)bestLeave(late);return null;}accept(data,token,order);return data;}
    catch(error){if(token===generation&&opened){notice=error.message||'挑战操作未成功';if(!error.status)fail(error);else await refresh();}return null;}
    finally{if(token===generation){controlBusy=false;renderPanel();}}
  }
  async function sendInput(){
    if(!opened||failed||inputTask||!battleReady||duel?.phase!=='fighting'||duel.id===abortedId)return;const token=generation,id=duel.id,order=++serial,task={};inputTask=task;lastInput=time();
    try{const body={action:'input',duelId:id,sequence:sequence+1,input:bodyInput(),requestId:requestId()};task.body=body;const data=await request(actionPath,{method:'POST',body});if(opened&&token===generation&&duel?.id===id)accept(data,token,order);}
    catch(error){if(token===generation&&opened){clearInput();if(error.status===409){stopLoop();notice=error.message;await refresh();if(!failed&&duel?.phase==='fighting'){bindCombat();startLoop();}}else fail(error);}}
    finally{if(inputTask===task)inputTask=null;}
  }
  function interval(){return Math.min(100,Math.max(40,Math.floor((Number(state?.rules?.inputHoldMs)||250)/2)));}
  function tick(){
    if(!opened||failed)return;if(!sameActor()){close({sendLeave:false});return;}if(profile()?.server!==server||profile()?.scene!=='meditationRoom'){if(!awaitingScope&&liveStatuses.has(duel?.status)){close();return;}if(time()-lastRead>=500&&!controlBusy)refresh();return;}paintCountdown();
    if(duel?.phase==='fighting'&&battleReady&&duel.id!==abortedId){if(time()-lastInput>=interval())sendInput();}else if(time()-lastRead>=500&&!controlBusy)refresh();
    if(battleReady&&config.getView()!=='battle')close();
  }
  function paintCountdown(){if(duel?.status==='pending'){const expiry=panel?.querySelector('.yd-expiry');if(expiry)expiry.textContent='等待回应 '+Math.max(0,Math.ceil((duel.expiresAt-serverTime())/1000))+' 秒';}
    if(duel?.status==='active'&&!battleReady){const status=panel?.querySelector('.yd-preparation-status');if(status)status.textContent='正在加载战斗画面…';}
    const countdown=$('battle-countdown');if(!battleReady||!countdown)return;if(duel?.phase==='countdown'){const step=(Number(state.rules.countdownMs)||2700)/3;countdown.textContent=String(Math.max(1,Math.min(3,Math.ceil((duel.startsAt-serverTime())/step))));countdown.classList.remove('hidden');}else{countdown.textContent='';countdown.classList.add('hidden');}if(controls)for(const control of controls.querySelectorAll('button'))control.disabled=failed||duel?.phase!=='fighting'||duel.id===abortedId;
  }
  function ensureBattle(){
    if(battleReady&&battleId===duel.id||assetTask?.id===duel.id)return;
    const token=generation,id=duel.id,task={id,promise:null};
    battleId=id;preloadResultArt();const arena=arenaFor(duel);
    task.meter=root.BoxBattleLoading?.open(3,()=>{if(assetTask===task)close();});
    assetTask=task;
    try{task.promise=Promise.resolve(config.prepareAssets(arena,task.meter?.advance));}
    catch(error){fail(error);return;}
    task.promise=task.promise.then(()=>{
      if(!opened||failed||token!==generation||assetTask!==task||duel?.id!==id||duel.status!=='active'||!scopeValid())return;savedUI=[];for(const cls of ['episode2-mode-note','result-reward-hd','episode2-result-note']){const value=document.querySelector('.'+cls);if(value)savedUI.push({value,text:value.textContent});}const note=document.querySelector('.episode2-mode-note');if(note)note.textContent='好友即时对战 · 方向键/A D 移动，W/↑/空格跳跃，J 攻击，K/L 技能';const skip=$('battle-skip');if(skip){savedUI.push({value:skip,disabled:skip.disabled,hidden:skip.classList.contains('hidden')});skip.disabled=true;skip.classList.add('hidden');}
      config.enterBattle();battleReady=true;$('screen-battle').classList.add('yinwei-live-duel');$('bt-arena').src='assets/episode2/arena-'+arena+'-v1.png';$('battle-skip-dialog')?.classList.add('hidden');$('result-mask')?.classList.add('hidden');controls=node('div','yd-controls');for(const [key,text] of [['left','← A'],['right','D →'],['jump','跳跃 W'],['attack','攻击 J'],['spin','急速旋转 K'],['wheel','无敌风火轮 L']]){const control=button('btn btn-gold yd-control',text,()=>{},text);control.dataset.input=key;control.addEventListener('pointerdown',event=>{if(duel?.phase!=='fighting'||failed)return;event.preventDefault();pointers.set(event.pointerId??'mouse',key);control.setPointerCapture?.(event.pointerId);});controls.append(control);}$('screen-battle').append(controls);renderBattle();bindCombat();renderPanel();
      startLoop();
    }).catch(error=>{if(token===generation&&opened&&assetTask===task&&duel?.id===id)fail(error);}).finally(()=>{
      task.meter?.close();if(assetTask===task)assetTask=null;
    });
  }
  function bindCombat(){
    if(combatListeners.length||!battleReady||duel?.status!=='active'||failed)return;
    const mapping={ArrowLeft:'left',KeyA:'left',a:'left',A:'left',ArrowRight:'right',KeyD:'right',d:'right',D:'right',ArrowUp:'jump',KeyW:'jump',w:'jump',W:'jump',Space:'jump',' ':'jump',KeyJ:'attack',j:'attack',J:'attack',KeyK:'spin',k:'spin',K:'spin',KeyL:'wheel',l:'wheel',L:'wheel'};
    for(const type of ['keydown','keyup'])listen(document,type,event=>{if(event.key==='Escape'&&type==='keydown'){event.preventDefault();event.stopImmediatePropagation?.();close();return;}const command=mapping[event.code]||mapping[event.key];if(type==='keyup'&&command){keys.delete(command);return;}if(duel?.phase!=='fighting'||/^(INPUT|TEXTAREA|SELECT)$/i.test(event.target?.tagName||'')||event.target?.isContentEditable||!command)return;event.preventDefault();event.stopImmediatePropagation?.();keys.add(command);},true,combatListeners);
    const release=event=>{if(event?.pointerId!==undefined)pointers.delete(event.pointerId);else pointers.clear();};listen(document,'pointerup',release,true,combatListeners);listen(document,'pointercancel',release,true,combatListeners);listen(root,'blur',()=>{clearInput();if(!inputTask)sendInput();},undefined,combatListeners);
    for(const id of ['battle-close','result-ok'])listen($(id),'click',event=>{event.preventDefault();event.stopImmediatePropagation?.();close();},true,combatListeners);listen($('battle-skip'),'click',event=>{event.preventDefault();event.stopImmediatePropagation?.();},true,combatListeners);
  }
  function renderBattle(){
    if(!battleReady||duel?.id!==battleId)return;const fighters=duel.fighters||[],own=fighters.find(fighter=>fighter.account===actor),other=fighters.find(fighter=>fighter.account!==actor);if(!own||!other)throw Error('对战双方资料暂时无法读取');const completedWinner=duel.status==='completed'&&(duel.winner===duel.challenger.account||duel.winner===duel.recipient.account);
    for(const [side,fighter] of [['me',own],['en',other]]){const holder=$('bt-'+side),canvas=$('bt-'+side+'-cv'),portrait=$('bt-'+side+'-portrait');const defeated=completedWinner&&fighter.hp===0&&duel.winner===(side==='me'?other.account:own.account);holder.classList.toggle('defeated',defeated);holder.classList.toggle('has-tears',defeated);for(const face of [canvas,portrait])if(!root.BoxKuntaCard?.paintMask?.(face,fighter.combat?.equipment?.mask,fighter.combat?.capMask))config.drawAvatar(face,fighter.avatar);canvas.classList.remove('episode2-source-opponent-cv');portrait.classList.remove('episode2-source-opponent-cv');canvas.style.setProperty?.('--duel-facing',String(fighter.facing));canvas.style.transform='scaleX('+fighter.facing+')';holder.style.left=(fighter.x-80)+'px';holder.style.top=(fighter.y-200)+'px';holder.style.right='auto';holder.style.bottom='auto';holder.setAttribute('aria-label',fighter.name+'（'+fighter.account+'）');$('bt-'+side+'-name').textContent=fighter.name;$('bt-'+side+'-lv').textContent=fighter.combat?'Lv'+fighter.combat.level:'';const ratio=Math.max(0,Math.min(1,fighter.hp/fighter.maxHp));$('bt-'+side+'-hp').style.width=ratio*100+'%';$('bt-'+side+'-hp').style.backgroundColor=ratio>.5?'#67c932':ratio>.2?'#ffc438':'#e83924';$('bt-'+side+'-num').textContent=fighter.hp+' 体力';const slots=$('bt-'+side+'-slots');if(slots.dataset.duelId!==battleId){slots.replaceChildren();slots.dataset.duelId=battleId;const gear=fighter.equipment?[fighter.equipment.weapon,fighter.equipment.talisman,...fighter.equipment.auxiliary.slice(0,4)]:null;for(let i=0;i<6;i++){const slot=node('div','episode2-hud-slot'),item=gear?.[i];slot.setAttribute('aria-label',gear?(i===0?'主武器':i===1?'主法宝':'辅助位 '+(i-1))+'：'+(item?.name||'空'):'未公开装备');if(item&&root.BoxKuntaCard)slot.append(root.BoxKuntaCard.icon(item));slots.append(slot);}}}
    $('battle-log').textContent=duel.phase==='countdown'?'双方已接受挑战，等待倒数结束':duel.phase==='fighting'?own.name+' 对战 '+other.name:terminalText(duel);paintCountdown();if(duel.status==='active')for(const event of duel.events||[])if(Number.isSafeInteger(event.id)&&event.id>eventId){eventId=event.id;if(serverTime()-event.at<=1000&&serverTime()>=event.at)paintEvent(event);}
  }
  function paintEvent(event){
    const side=event.account===actor?'me':'en',holder=$('bt-'+side),skill=skillNames[event.type];if(!holder||!duel.fighters.some(fighter=>fighter.account===event.account))return;
    if(skill){const cls=event.type==='spin'?'duel-spin':'duel-wheel';holder.classList.add(cls);const caption=$('battle-skill');caption.textContent=catalog?.skillNames?.[event.type]||skill;caption.classList.toggle('from-me',side==='me');caption.classList.remove('hidden');later(()=>{holder.classList.remove(cls);caption.classList.add('hidden');caption.textContent='';},600);const original=$('bt-'+side+'-cv'),echo=node('canvas','episode2-actor-echo');echo.width=original.width;echo.height=original.height;echo.getContext('2d')?.drawImage(original,0,0);echo.style.opacity='.2';echo.style.transform='translateX('+(side==='me'?-35:35)+'px)';$('bt-'+side+'-fx').append(echo);later(()=>echo.remove(),350);}
    else if(event.type==='attack'){holder.classList.add('duel-attack');later(()=>holder.classList.remove('duel-attack'),250);}
    if(event.hit===true&&Number.isFinite(event.damage)&&event.damage>0){const target=event.targetAccount===actor?'me':event.targetAccount===duel.fighters.find(fighter=>fighter.account!==actor)?.account?'en':null;if(!target)return;const other=$('bt-'+target);other.classList.add('struck');const damage=node('div','dmg-pop','-'+event.damage);$('bt-'+target+'-fx').append(damage);later(()=>{other.classList.remove('struck');damage.remove();},450);}
  }
  function enduranceText(own,other){
    const score=duel.sports;
    if(!score||duel.combatMode!=='kunta'||duel.rulesVersion!==2||duel.winner!==actor||
       !duel.missionEligible||duel.receipt?.outcome!=='won'||duel.receipt.id!=='yinwei-duel:'+duel.id+':'+actor||
       score.kind!=='endurance'||score.itemId!=='60012'||score.source!==duel.id||
       ![own.level,other.level,score.amount,score.total,score.plays].every(n=>Number.isSafeInteger(n)&&n>0)||
       !Number.isSafeInteger(score.streak)||score.streak<0||score.streak>score.plays||score.amount>score.total)return '';
    const gap=own.level-other.level;
    if(score.amount!==(gap>0?Math.max(1,10-gap):10*score.streak))return '';
    return '快乐之心 +'+score.amount+'　'+(gap>0?'本场不加连胜':'连胜 '+score.streak)+'　累计 '+score.total+' 分';
  }
  function addMapDrop(rewards){
    const drop=duel.mapDrop;
    if(!drop||duel.status!=='completed'||!duel.missionEligible||duel.combatMode!=='kunta'||duel.rulesVersion!==2||
       duel.receipt?.id!=='yinwei-duel:'+duel.id+':'+actor||drop.source!=='duel'||drop.sourceId!==duel.id||
       drop.time!==duel.receipt.completedAt||!Number.isSafeInteger(drop.time)||!Number.isSafeInteger(drop.attempt)||drop.attempt<1||
       drop.amount!==(drop.attempt%4===0?0:1)||!Number.isSafeInteger(drop.pieces)||drop.pieces<drop.amount)return;
    const copy=(drop.amount?'藏宝图碎片 +1':'本场未掉落碎片')+'　结算时共 '+drop.pieces+' 张';
    rewards.append(node('strong','yd-map-count',copy));
    if(!config.embedded||typeof config.eventTarget?.postMessage!=='function'||
       !/^\?view=duels&combatMode=kunta(?:&target=[1-9]\d{0,8})?$/.test(root.location?.search))return;
    const id=duel.id;
    const go=button('yd-map-go','去城东寻宝',()=>{
      if(!go.isConnected||go.disabled||!resultShown||!opened||id!==battleId||id!==duel?.id||!scopeValid())return;
      go.disabled=true;
      config.eventTarget.postMessage({type:'box-world:journey-go',rule:'dreamMap',destination:'parchment',
        target:{account:actor,server,scene:'meditationRoom'}},root.location.origin);
    });
    rewards.append(go);
  }
  function showResult(){
    if(resultShown)return;resultShown=true;stopLoop();renderBattle();const own=mine(duel),other=duel.fighters.find(fighter=>fighter.account!==actor),result=$('result-mask'),rewards=$('result-rewards');
    for(const id of ['result-title','rs-me-name','rs-en-name','rs-me-hp','rs-en-hp']){const value=$(id);savedUI.push({value,text:value.textContent});}
    savedUI.push({value:rewards,nodes:Array.from(rewards.childNodes||rewards.children)});
    const validWinner=duel.status==='completed'&&(duel.winner===duel.challenger.account||duel.winner===duel.recipient.account),loserAccount=duel.winner===duel.challenger.account?duel.recipient.account:duel.challenger.account;
    const winner=validWinner?duel.fighters.find(fighter=>fighter.account===duel.winner):null,loser=validWinner?duel.fighters.find(fighter=>fighter.account===loserAccount):null,outcome=winner&&loser?.hp===0?(duel.winner===actor?'victory':'defeat'):'plain';
    result.classList.add('yd-result');result.dataset.duelId=battleId;result.dataset.duelOutcome=outcome;$('result-title').textContent=outcome==='victory'?'战斗胜利':outcome==='defeat'?'战斗失败':terminalText(duel);
    $('rs-me-name').textContent=own?.name||'我';$('rs-en-name').textContent=other?.name||'好友';$('rs-me-hp').textContent=own?.hp??0;$('rs-en-hp').textContent=other?.hp??0;
    document.querySelector('.result-reward-hd').textContent='战斗获得：';const fortune=duel.fortune;
    rewards.replaceChildren(node('p','yd-result-contract',!fortune?'好友挑战不发放经验、物品或盒币。':
      fortune.points?(fortune.capsules===2?'运气点 +'+fortune.points+'　扭蛋币 +2（密使双倍）':'隐卫运气榜 · 运气点 +'+fortune.points+'　扭蛋币 +1'):fortune.reason==='repeat'?'今日与这位好友已计过运气点':'今日运气点计分场次已满'));
    const hearts=outcome==='victory'&&enduranceText(own,other);
    if(hearts)rewards.append(node('strong','yd-hearts',hearts));
    addMapDrop(rewards);
    document.querySelector('.episode2-result-note').textContent=duel.receipt?'挑战记录已保存':'本次挑战未计入任务';syncResultArt();result.classList.remove('hidden');
    listen(document,'keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation?.();close();}},true,resultListeners);listen($('result-ok'),'click',event=>{event.preventDefault();event.stopImmediatePropagation?.();if(duel?.status==='completed')returnToOwner();else close();},true,resultListeners);listen($('battle-close'),'click',event=>{event.preventDefault();event.stopImmediatePropagation?.();close();},true,resultListeners);
  }
  async function open(options={}){
    if(!initialized)throw Error('好友挑战尚未接入战斗桥');if(opened){panel?.focus();return refresh();}const current=profile();if(!current?.account)throw Error('请先登录自己的账号');generation++;opened=true;combatMode=options.combatMode==='kunta'?'kunta':'standard';selectedTarget=options.target?String(options.target):'';ownerView=selectedTarget?'owner':'friends';friendPage=0;actor=String(current.account);server=current.server;awaitingScope=current.scene!=='meditationRoom';revision=-1;acceptedTime=-1;acceptedSerial=-1;state=null;duel=null;trackedId='';notice='';failed=false;eventId=0;sequence=0;abortedId='';ownedInventory=null;inventoryTask=null;inventoryAttempted=false;inventoryError='';inventoryCategory='talisman';inventoryPage=0;selectedInventory='';mount();preloadPreparationArt();renderPanel();const token=generation;
    try{await loadCatalog();if(!opened||token!==generation)return null;const result=await refresh();if(options.target&&state&&!state.opponents.some(friend=>friend.account===String(options.target)))notice='这位好友当前不在同服道场可挑战名单中';if(!failed)startLoop();renderPanel();if(options.target&&state?.opponents.some(friend=>friend.account===String(options.target)))panel?.querySelector('[data-account="'+String(options.target)+'"]')?.focus();return result;}catch(error){if(token===generation)fail(error);return null;}
  }
  function onRoute(name){if(opened&&battleId&&name!=='battle')close();}
  async function hint(){if(!initialized)return;if(opened){refresh();return;}if(profile()?.scene!=='meditationRoom'||config.getView()==='battle')return;const account=String(profile()?.account||''),token=generation;try{const data=await request(readPath);if(opened||token!==generation||String(profile()?.account||'')!==account||profile()?.scene!=='meditationRoom')return;const invite=data?.yinweiDuels?.current;if(data.yinweiDuels?.account===account&&invite?.status==='pending'&&invite.recipient?.account===account)open();}catch{}}
  function init(options={}){
    config={...config,...options};for(const key of ['getProfile','request','enterBattle','leaveBattle','drawAvatar','prepareAssets','getView'])if(typeof config[key]!=='function')throw Error('好友挑战缺少 '+key+' 接口');unlisten(listeners);initialized=true;
    const target=config.eventTarget||root;listen(target,'box:profile',()=>{if(!opened)return;if(!sameActor()){close({sendLeave:false});return;}if(awaitingScope&&!battleReady){if(profile()?.scene==='meditationRoom'){awaitingScope=false;server=profile().server;}refresh();return;}if(profile()?.server!==server||profile()?.scene!=='meditationRoom')close();});listen(target,'box:scenechanged',event=>{if(opened&&awaitingScope&&!battleReady&&(event.detail?.id||event.detail?.scene)==='meditationRoom'){refresh();return;}close();});listen(target,'box:logout',()=>close({sendLeave:false}));listen(target,'box:yinwei-duels',hint);listen(root,'pagehide',()=>close());if(target!==root)listen(target,'pagehide',()=>close());return api;
  }
  const api={init,open,close,refresh,onRoute,get visible(){return opened;}};root.BoxYinweiDuels=api;
})(window);
