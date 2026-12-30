/* Recording-led dream vine. All persistent text, growth and care live on the
 * same-origin server. No browser balance or inventory writes. */
(function(root){
  'use strict';
  if(root.BoxDream)return;
  const HOME=new Set(['home','homeEarly']);
  let initialized=false,scene='',owner='',dream=null,catalog=null,catalogPromise=null;
  let layer=null,panel=null,garden=null,confirmLayer=null,returnFocus=null;
  let plantBurst=null,plantBurstTimer=0,presentationVersion=0;
  let draft='',pendingText='',busy=false,notice='',generation=0,readVersion=0,poll=0,toastTimer=0;
  const $=selector=>document.querySelector(selector);
  const make=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=String(text);return node;};
  const account=()=>String(root.BoxAPI?.getProfile?.()?.account||'');
  const stage=()=>$('#mapContainer');
  const targetOwner=()=>owner||root.BoxSocial?.ownerForScene?.(scene)||account();
  const isMine=()=>!!dream&&String(dream.owner.account)===account();
  const stop=e=>e.stopPropagation();
  function button(cls,label,fn){const b=make('button',cls,label);b.type='button';b.addEventListener('click',e=>{e.stopPropagation();if(!b.disabled)fn(e);});return b;}
  function setStatus(text,error=false){notice=String(text||'');const box=panel?.querySelector('.dream-status');if(box){box.textContent=notice;box.setAttribute('role',error?'alert':'status');}}
  function toast(text,error=false){
    let box=$('#dreamNotice');if(!box){box=make('div','dream-notice');box.id='dreamNotice';stage()?.append(box);}
    box.textContent=String(text||'');box.setAttribute('role',error?'alert':'status');clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.remove(),5000);
  }
  function lock(value){busy=value;if(layer){layer.setAttribute('aria-busy',String(value));for(const b of layer.querySelectorAll('button'))b.disabled=value;}paintGarden();}
  function closeConfirmation(){confirmLayer?.remove();confirmLayer=null;pendingText='';if(panel)panel.inert=false;panel?.querySelector('textarea')?.focus({preventScroll:true});}
  function clearPlantBurst(){clearTimeout(plantBurstTimer);plantBurstTimer=0;plantBurst?.remove();plantBurst=null;}
  function showPlantBurst(){
    clearPlantBurst();if(!initialized||!HOME.has(scene)||!stage()||!dream?.planted)return;
    plantBurst=make('div','dream-plant-burst');plantBurst.setAttribute('aria-hidden','true');
    for(let i=0;i<14;i++){
      const angle=i*Math.PI*2/14,particle=make('i','dream-plant-particle '+(i%3===0?'dream-plant-star':'dream-plant-orb'));
      particle.style.left=(58+Math.cos(angle)*51)+'px';particle.style.top=(58+Math.sin(angle)*45)+'px';particle.style.animationDelay=(i%4*55)+'ms';plantBurst.append(particle);
    }
    stage().append(plantBurst);plantBurstTimer=setTimeout(clearPlantBurst,2000);
  }
  function close(){
    stopGrowth();presentationVersion++;resetDirectory();view='vine';packsOpen=false;clearPlantBurst();closeConfirmation();
    layer?.remove();layer=null;panel=null;notice='';
    if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});returnFocus=null;
  }
  function errorMessage(error){return error?.message||'梦想之藤暂时没有连接成功，请重试';}
  async function loadCatalog(){
    if(catalog)return catalog;
    if(!catalogPromise)catalogPromise=root.BoxAPI.request('/api/dream/catalog',{adoptProfile:false}).then(data=>{if(!data.source||!data.rules)throw Error('梦想目录未完整载入');catalog=data;return data;}).catch(error=>{catalogPromise=null;throw error;});
    return catalogPromise;
  }
  const fruitKey=d=>d?.harvest?JSON.stringify(d.harvest):d?.viewer.popLimit?.reason||'';
  async function refresh({silent=false}={}){
    if(!initialized||!root.BoxAPI?.request)return null;
    const seq=++readVersion,epoch=generation,host=targetOwner(),who=account(),server=root.BoxAPI.getProfile()?.server;
    const data=await root.BoxAPI.request('/api/dream'+(host?'?owner='+encodeURIComponent(host):''),{adoptProfile:false});
    if(seq!==readVersion||epoch!==generation||host!==targetOwner()||who!==account()||server!==root.BoxAPI.getProfile()?.server)return null;
    if(data.profile&&(String(data.profile.account)!==who||data.profile.server!==server))throw Error('站台有变化，请重新进入院子。');
    if(!data.dream||String(data.dream.owner?.account)!==host||data.dream.viewer?.account&&String(data.dream.viewer.account)!==who)
      throw Error('梦想资料没有完整载入，请重试');
    const growthKey=d=>[fruitKey(d),d?.viewer.trial?.expiresAt,d?.height,d?.bubble?.id,d?.nextBubbleAt,d?.popsRemaining,d?.viewer.bubbles?.day,d?.viewer.bubbles?.count,d?.viewer.dreamValue,d?.viewer.canPop].join('/');
    const quoteChanged=view==='flight'&&(flightServer!==server||dream?.viewer.flight?.day!==data.dream.viewer.flight?.day||
      dream?.viewer.flight?.chance!==data.dream.viewer.flight?.chance||
      dream?.viewer.trial?.expiresAt!==data.dream.viewer.trial?.expiresAt||
      dream?.viewer.flight?.last?.receiptId!==data.dream.viewer.flight?.last?.receiptId);
    const changed=quoteChanged||(view==='growth'&&growthKey(dream)!==growthKey(data.dream))||dream?.text!==data.dream.text||dream?.viewer.canWater!==data.dream.viewer.canWater||
      (['wing','flight'].includes(view)&&(dream?.viewer.dreamValue!==data.dream.viewer.dreamValue||String(dream?.viewer.exchanged)!==String(data.dream.viewer.exchanged)));
    remember(data);if(data.profile)root.BoxAPI.adopt?.(data.profile);
    paintGarden();
    if(quoteChanged&&panel&&confirmLayer&&!busy){
      closeConfirmation();notice='放飞条件有变化，请核对后重新确认。';renderPanel();
      panel.querySelector('.dream-flight-start')?.focus({preventScroll:true});
      return dream;
    }
    if(!silent&&changed&&panel&&!confirmLayer&&!busy&&((dream.planted&&view==='vine')||view==='wing'||view==='flight'||view==='growth'))renderPanel();
    return dream;
  }
  async function action(body,{dismiss=false}={}){
    if(busy||travelling)return false;
    const epoch=generation,host=targetOwner(),who=account(),presentation=presentationVersion,inspecting=body.action==='inspect';
    const server=root.BoxAPI.getProfile?.()?.server;
    const valid=()=>epoch===generation&&host===targetOwner()&&who===account()&&server===root.BoxAPI.getProfile?.()?.server;
    readVersion++;lock(true);if(!inspecting)setStatus('正在保存……');
    let afterPop=false;
    try{
      const data=await root.BoxAPI.request('/api/dream/action',{method:'POST',body,adoptProfile:false});
      if(body.action==='pop'){
        if(!valid())return false;
        const fruit=data.fruit,slots=dream?.harvest?.slots;
        if(fruit||slots){
          const changed=data.dream?.harvest?.slots?.[fruit?.index];
          const trial=fruit?.trialUntil!==undefined;
          const until=data.dream?.viewer?.trial?.expiresAt;
          const limit=trial?10:5;
          if(!fruit||!data.receiptId||fruit.receipt!==data.receiptId||fruit.bubbleId!==body.bubbleId||
             fruit.currency!=='60020'||!Number.isSafeInteger(fruit.index)||slots?.[fruit.index]?.id!==body.bubbleId||
             !Number.isSafeInteger(fruit.ordinal)||fruit.ordinal<1||!Number.isSafeInteger(fruit.earned)||
             fruit.earned!==data.dreamValueEarned||fruit.earned<0||fruit.earned>limit||fruit.ordinal>100&&fruit.earned!==0||
             trial&&(!Number.isSafeInteger(fruit.trialUntil)||fruit.trialUntil<=fruit.readyAt-300000)||
             !data.replayed&&fruit.trialUntil!==until||
             !Number.isSafeInteger(fruit.readyAt)||!Number.isSafeInteger(fruit.resetAt)||typeof data.replayed!=='boolean'||
             data.profile?.account!==who||data.profile.server!==server||data.dream?.viewer?.account!==who||
             data.dream.owner?.account!==host||!Number.isSafeInteger(data.dream.viewer.dreamValue)||
             !changed||changed.id===body.bubbleId||!data.replayed&&(changed.readyAt!==fruit.readyAt||changed.id||
               fruit.readyAt!==data.serverTime+300000||data.dream.harvest.total!==fruit.ordinal)||
             data.profile.revision<root.BoxAPI.getProfile()?.revision)
            throw Error('未能核对梦想之翼收据，请重新打开成长说明。');
        }
        const s=data.sports;
        if(s){
          const n=s.ordinal,expected=n<=30?1:n<=60?2:n<=100?3:5;
          if(!data.receiptId||s.itemId!=='60014'||s.kind!=='bubbles'||s.source!==data.receiptId||
             s.bubbleId!==body.bubbleId||s.earned!==data.dreamValueEarned||!Number.isSafeInteger(s.earned)||
             s.earned<0||n>100&&s.earned!==0||s.amount!==expected||!Number.isSafeInteger(n)||n<1||
             !Number.isSafeInteger(s.total)||s.total<s.amount||!Number.isSafeInteger(s.plays)||s.plays<n||
             data.profile?.account!==who||data.profile.server!==server||data.dream?.viewer?.account!==who||
             data.dream.owner?.account!==host||data.dream.bubble?.id===body.bubbleId)
            throw Error('未能核对扎泡泡收据，请重新打开成长说明。');
        }
      }
      if(body.action==='fly'){
        if(!valid())return false;
        const f=data.flight,v=data.dream?.viewer,last=v?.flight?.last;
        if(!checkedFlight(f)||!checkedPass(f,body,data)||(f.chance??90)!==body.chance||f.day!==body.day||f.requestId!==body.requestId||f.receiptId!==data.receiptId||
           data.profile?.account!==who||data.profile.server!==server||data.dream?.owner?.account!==who||
           v?.account!==who||!Number.isSafeInteger(v.dreamValue)||v.dreamValue<0||
           typeof data.replayed!=='boolean'||!checkedFlight(last)||last.day<f.day||
           last.day===f.day&&(last.id!==f.id||last.requestId!==f.requestId||last.before!==f.before||last.capsuleCoins!==f.capsuleCoins||last.trialAward?.expiresAt!==f.trialAward?.expiresAt||
             last.trialAward?.claimedAt!==f.trialAward?.claimedAt||last.receiptId!==f.receiptId||last.won!==f.won||last.balance!==f.balance||
             last.chance!==f.chance||last.trialUntil!==f.trialUntil||last.usedAt!==f.usedAt)||
           !data.replayed&&(v.dreamValue!==f.balance||last.receiptId!==f.receiptId||
             (v.flight.chance??90)!==(f.trialAward?100:body.chance)||v.trial?.expiresAt!==(f.trialAward?.expiresAt??f.trialUntil))||
           data.profile.revision<root.BoxAPI.getProfile()?.revision)
          throw Error('未能核对放飞结果，请重试。');
      }
      if(body.action==='exchange'){
        if(!valid())return false;
        const {exchange,profile,dream:next}=data;
        const delivery=packDestinations.get(body.itemId);
        const verified=delivery?exchange?.destination===delivery:hasHat(body.itemId,profile);
        if(!data.receiptId||exchange?.requestId!==body.requestId||exchange?.itemId!==body.itemId||
           exchange?.cost!==body.cost||String(profile?.account)!==who||!verified||
           String(next?.viewer?.account)!==who||String(next.owner?.account)!==host||
           !Number.isSafeInteger(next.viewer.dreamValue)||next.viewer.dreamValue<0||!next.viewer.exchanged?.includes(body.itemId))
          throw Error('未能核对兑换回执，请重试');
        if(Number.isInteger(profile.revision)&&profile.revision<root.BoxAPI.getProfile?.()?.revision)
          throw Error('梦想资料正在更新，请重试');
      }
      if(data.profile&&who===account()&&String(data.profile.account)===who)root.BoxAPI.adopt?.(data.profile);
      if(!valid())return true;
      readVersion++;
      if(!data.dream||String(data.dream.owner?.account)!==host)throw Error('梦想资料没有完整载入，请重试');
      remember(data);
      if(presentation!==presentationVersion)return true;
      notice='';
      const celebrate=body.action==='plant'&&dream?.planted&&isMine();
      if(dismiss)close();
      if(celebrate)showPlantBurst();
      if(body.action==='pop'){
        afterPop=!isMine();
        showCloudResult(data.dreamValueEarned,data.sports,data.replayed,data.fruit);
      }else if(body.action==='exchange')notice=data.message||'礼物已兑换';
      else if(body.action!=='fly'&&!inspecting)toast(data.message||'梦想之藤已更新');
      return true;
    }catch(error){
      if(valid()&&presentation===presentationVersion){
        if(['DREAM_BUBBLE_GONE','DREAM_EVENT_ROOM','DREAM_ALREADY_WATERED','DREAM_DAILY_LIMIT','DREAM_FRIEND_LIMIT','DREAM_FULLY_GROWN','DREAM_FLIGHT_DONE','DREAM_FLIGHT_DAY','DREAM_FLIGHT_QUOTE'].includes(error?.code)||error?.code==='DREAM_WING_OWNED'||error?.code==='DREAM_POINTS_REQUIRED')refresh().catch(()=>{});
        setStatus(errorMessage(error),true);
        // A five-second toast would outlive the capsule receipt check.
        if(!panel||confirmLayer&&!(body.action==='fly'&&body.id==='capsule'))toast(errorMessage(error),true);
      }
      return false;
    }finally{
      busy=false;
      if(layer){
        layer.setAttribute('aria-busy','false');
        if(confirmLayer){for(const b of layer.querySelectorAll('button'))b.disabled=false;}
        else renderPanel();
      }
      paintGarden();
      if(afterPop&&valid()&&presentation===presentationVersion)moreFriends();
    }
  }
  function confirmDream(){
    const value=draft.normalize('NFC').trim(),count=Array.from(value).length,max=catalog?.rules.maxTextLength||50;
    if(!value||count>max){setStatus('请写下1至'+max+'个字的梦想',true);panel?.querySelector('textarea')?.focus();return;}
    if(confirmLayer||busy)return;pendingText=value;panel.inert=true;
    confirmLayer=make('div','dream-confirm-layer');const dialog=make('section','dream-confirm');dialog.setAttribute('role','alertdialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','确认梦想');
    dialog.append(make('p','dream-confirm-text',catalog.source.confirmation));
    const yes=button('dream-button dream-confirm-yes','确定',async()=>{const text=pendingText;const ok=await action({action:'plant',text,confirmed:true},{dismiss:true});if(!ok&&confirmLayer){closeConfirmation();}});
    const back=button('dream-confirm-close','×',()=>{if(!busy)closeConfirmation();});back.setAttribute('aria-label','返回修改梦想');dialog.append(yes,back);confirmLayer.append(dialog);layer.append(confirmLayer);yes.focus({preventScroll:true});
  }
  // The five names on the green board (E2 16:32) and the five orange
  // shortcuts after a pop (16:44) are two views of the same user's friends.
  // Keep the page independent of the 15-second garden refresh.
  let view='vine',directory=null,travelling=false,gardenKey='',visitorSession='',rewardTimer=0;
  const metres=d=>String(Number.isFinite(d.heightMetres)?d.heightMetres:(Number(d.height)||0)/10);
  function resetDirectory(){directory=null;travelling=false;}
  function currentPage(page){
    return !!panel&&directory===page&&page.visitor===account()&&page.host===targetOwner();
  }
  function loadFriends(page=1){
    if(!panel||travelling)return;
    const focus=document.activeElement?.dataset?.dreamFocus;
    const next=directory={page,focus,visitor:account(),host:targetOwner(),pending:true,rows:[],hasNext:false,error:''};
    const path='/api/dream/friends?page='+page+(next.host!==next.visitor?'&skip='+encodeURIComponent(next.host):'');
    root.BoxAPI.request(path,{adoptProfile:false}).then(data=>{
      if(!currentPage(next))return;
      if(data?.page!==page||typeof data.hasNext!=='boolean'||!Array.isArray(data.friends)||
         data.friends.length>5||data.friends.some(item=>!/^\d{1,9}$/.test(item?.account)||typeof item.account!=='string'||
           [next.visitor,next.host].includes(item.account)||typeof item.name!=='string'||typeof item.text!=='string'))
        throw Error('朋友的梦想暂时没有载入');
      next.rows=data.friends;next.hasNext=data.hasNext;
    }).catch(error=>{if(currentPage(next))next.error=errorMessage(error);}).finally(()=>{
      if(!currentPage(next))return;
      next.pending=false;drawList();
    });
    drawList();
  }
  async function goToDream(page,target){
    if(busy||travelling||!currentPage(page)||!page.rows.some(row=>row.account===target))return;
    travelling=true;setStatus('正在拜访…');drawList();
    const isCurrent=()=>travelling&&currentPage(page);
    let ok=false;
    try{ok=await root.BoxSocial?.visit?.(target,'home',{isCurrent});}
    catch{/* A visit refusal does not reveal private room details. */}
    if(!isCurrent())return;
    travelling=false;
    if(ok){close();return;}
    setStatus('暂时不能拜访，好友名单已更新。',true);
    loadFriends(page.page);
  }
  function drawList(){
    const area=panel?.querySelector('.dream-friends'),page=directory;
    if(!area||!page||!currentPage(page))return;
    const previousFocus=document.activeElement?.dataset?.dreamFocus||page.focus;
    if(!page.pending)page.focus='';
    const more=view==='more'||view==='water';
    area.replaceChildren();
    const lines=make('div','dream-lines');area.append(lines);
    const empty=text=>lines.append(make('p','dream-empty',text));
    if(page.pending)empty('正在寻找朋友的梦想……');
    else if(page.error){
      empty(page.error);
      const again=button('dream-button dream-again','重试',()=>{if(currentPage(page))loadFriends(page.page);});
      again.dataset.dreamFocus='retry';lines.append(again);
    }else if(!page.rows.length){
      empty(page.page===1?'还没有其他朋友种下梦想。':'本页没有更多梦想了。');
      if(page.page===1&&root.BoxSocial?.open){
        const find=button('dream-button dream-again','找朋友',()=>{
          if(!currentPage(page)||busy)return;
          close();root.BoxSocial.open();
        });
        find.dataset.dreamFocus='search';lines.append(find);
      }
    }else for(const friend of page.rows){
      const full=friend.name+'：'+friend.text;
      const line=make('div','dream-friend');
      const text=button('dream-friend-name',more?friend.name:full,()=>{
        // Safari doesn't focus tapped buttons automatically. An explicit
        // focus keeps the whole line available even on a touch screen.
        if(currentPage(page))text.focus({preventScroll:true});
      });
      text.disabled=travelling||busy;text.setAttribute('aria-label',full);
      text.dataset.dreamFocus='text'+friend.account;
      const go=button('dream-go','GO',()=>goToDream(page,friend.account));
      go.setAttribute('aria-label','拜访 '+friend.name+' 的小家');
      go.dataset.dreamFocus=friend.account;go.disabled=busy||travelling;
      const tip=make('bdi','dream-friend-tip',full.replace(/\s+/g,' '));
      tip.id='dreamFriendTip'+friend.account;tip.setAttribute('role','tooltip');
      go.setAttribute('aria-describedby',tip.id);
      line.append(text,go,tip);lines.append(line);
    }
    if(page.page>1||page.hasNext){
      const pager=make('div','dream-turn');
      for(const [dir,label,allowed] of [[-1,'上一页',page.page>1],[1,'下一页',page.hasNext]]){
        const turn=button('dream-step',dir===1?'›':'‹',()=>{
          if(!currentPage(page)||busy||travelling||page.pending)return;
          notice='';setStatus('');loadFriends(page.page+dir);
        });
        turn.dataset.dreamFocus='turn'+dir;turn.setAttribute('aria-label',label+'朋友的梦想');
        turn.disabled=!allowed||busy||travelling||page.pending;pager.append(turn);
      }
      area.append(pager);
    }
    if(previousFocus&&!page.pending){
      const choices=Array.from(area.querySelectorAll('button')).filter(b=>!b.disabled);
      (choices.find(b=>b.dataset.dreamFocus===previousFocus)||choices[0])?.focus({preventScroll:true});
    }
  }
  function showList(){
    const list=make('section','dream-friends');list.setAttribute('aria-label','朋友的梦想');
    panel.append(list);if(!directory)loadFriends();else drawList();
  }
  function pop(bubbleId=dream?.bubble?.id){
    if(busy||travelling||!dream?.viewer.canPop||!bubbleId)return;
    if(dream.harvest&&!dream.harvest.slots.some(s=>s.id===bubbleId))return;
    return action({action:'pop',owner:dream.owner.account,bubbleId});
  }
  function showCloudResult(points,sports,replayed,fruit){
    if(!stage()||!HOME.has(scene)||!Number.isSafeInteger(points)||points<0||!points&&!sports&&!fruit)return;
    clearTimeout(rewardTimer);$('#dreamPrize')?.remove();
    const prize=make('div','dream-prize','+'+points);prize.id='dreamPrize';
    prize.setAttribute('role','status');prize.setAttribute('aria-label','梦想值增加 '+points);
    if(sports){
      const text=(replayed?'原收据':'今日第 '+sports.ordinal+' 个')+'　友谊之钻 +'+sports.amount+
        (points?'　梦想值 +'+points:'')+'　当周 '+sports.total+' 颗';
      prize.className='dream-event-prize';prize.textContent=text;prize.setAttribute('aria-label',text);
    }
    if(fruit&&!sports){
      const text=(replayed?'原收据':'今日第 '+fruit.ordinal+' 颗')+'　'+(points?'梦想之翼 +'+points:'梦想值已满')+'　现有 '+dream.viewer.dreamValue;
      prize.className='dream-event-prize';prize.textContent=text;prize.setAttribute('aria-label',text);
    }
    stage().append(prize);rewardTimer=setTimeout(()=>prize.remove(),sports||fruit?3800:2400);
  }
  function resetPrize(){clearTimeout(rewardTimer);$('#dreamPrize')?.remove();}
  function moreFriends(mode='more'){
    if(!HOME.has(scene)||busy||travelling)return;
    if(!layer){open(undefined,mode);return;}
    resetDirectory();view=mode;notice='';renderPanel();panel.focus({preventScroll:true});
  }
  function ownBoard(){
    panel.classList.toggle('dream-directory',true);
    const mine=make('section','dream-mine');
    mine.append(make('h3','','我的梦想'),make('bdi','dream-saved-text',dream.text));
    panel.append(mine,make('h3','dream-friend-title','朋友的梦想'));
    showList();
  }
  function visitBoard(){
    layer.classList.toggle('dream-after',true);
    panel.classList.toggle('dream-another',true);
    panel.setAttribute('aria-label','去朋友家看看');
    const title=make('h2','dream-another-title',view==='more'?'扎过泡泡了，去别人家看看吧！':'去朋友家，帮他们的梦想之藤浇水吧！');
    const x=button('dream-close','×',close);x.setAttribute('aria-label','关闭串门名单');
    panel.append(title,x);
    showList();
  }
  let packsOpen=false;
  const packRoutes=new Map([
    ['dream-egg',{where:'孵化箱',img:'UI/companions/classic/moneyCat.svg',title:'前往孵化箱',hint:'雷系金钱猫 · 先领初始精灵，兑换后手动孵化。'}],
    ['dream-farm',{where:'种子仓库',img:'life/episode2/seed-ordinary-cotton-v1.png',title:'去农场',scene:'farm',hint:'棉花、草莓和苹果种子，共 10 颗。'}],
    ['dream-car',{where:'跑跑车库',img:'UI/garage/lessons/wrench.svg',title:'去车库',scene:'garage',hint:'500 能量和 5 把扳手，去车库研发小车。'}],
    ['dream-guard',{where:'公民背包',img:'UI/item/medium-potion.svg',title:'去道场',scene:'meditationRoom',hint:'中瓶药水 3 瓶、人参叶 2 片，去道场行囊使用。'}]
  ]);
  const packDestinations=new Map(Array.from(packRoutes,([id,route])=>[id,route.where]));
  const wingIds=new Set(['10239','10015','10060','10284']);
  const wingTickets=new Map();
  const hasHat=(id,profile=root.BoxAPI.getProfile?.())=>profile?.inventory?.caps?.some(row=>String(row[0])===id);
  function confirmWing(item){
    if(confirmLayer||busy||view!=='wing'||!isMine()||!HOME.has(scene)||!panel)return;
    const key=account()+':'+item.id;
    panel.inert=true;
    confirmLayer=make('div','dream-confirm-layer');
    const dialog=make('section','dream-confirm dream-wing-confirm');
    dialog.setAttribute('role','alertdialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','确认兑换'+item.name);
    const note=packDestinations.has(item.id)?item.description+' 限兑一次。':'永久拥有，不可转让。';
    dialog.append(make('p','dream-confirm-text','用 '+item.cost+' 梦想值兑换「'+item.name+'」？'+note));
    const yes=button('dream-button dream-confirm-yes','确认兑换',async()=>{
      if(busy||!confirmLayer||!isMine()||account()!==dream.viewer.account||targetOwner()!==account())return;
      const requestId=wingTickets.get(key)||root.crypto?.randomUUID?.();
      if(!requestId){closeConfirmation();setStatus('请在安全连接下重新兑换',true);return;}
      wingTickets.set(key,requestId);
      const current=confirmLayer;
      const ok=await action({action:'exchange',itemId:item.id,cost:item.cost,requestId,confirmed:true});
      if(ok)wingTickets.delete(key);
      if(current===confirmLayer){closeConfirmation();renderPanel();}
    });
    const back=button('dream-confirm-close','×',()=>{if(!busy)closeConfirmation();});
    back.setAttribute('aria-label','取消兑换');
    dialog.append(yes,back);confirmLayer.append(dialog);layer.append(confirmLayer);yes.focus({preventScroll:true});
  }
  // The prize goes into the existing home pattern drawer, never into
  // a second client-managed backpack. Resolve images from the fixed recipe.
  const cloth=[['31000001','纸板','sheet'],['31000003','麻布','linen'],['31000004','棉布','cotton']];
  function validChance(f){
    if(f?.chance===100)return f.won===true&&Number.isSafeInteger(f.usedAt)&&
      Number.isSafeInteger(f.trialUntil)&&f.usedAt>=f.day&&f.usedAt<f.day+86400000&&f.trialUntil>f.usedAt;
    // Receipts issued before the boost have no recorded odds.
    return (f?.chance===undefined||f?.chance===90)&&f?.trialUntil===undefined&&f?.usedAt===undefined;
  }
  function flightOffer(){
    const f=catalog?.flight;
    return f?.id==='craftsman'&&f.currency==='60020'&&f.cost===300&&f.chance===90&&f.materials?.length===3&&
      cloth.every(([id],i)=>f.materials[i]?.id===id&&f.materials[i].quantity===10)&&isMine()&&
      Number.isSafeInteger(dream.viewer.flight?.day)&&
      (dream.viewer.trial?Number.isSafeInteger(dream.viewer.trial.expiresAt)&&dream.viewer.flight.chance===100:
        [undefined,90].includes(dream.viewer.flight.chance));
  }
  let flightChoice='craftsman';
  const stampTrial=t=>new Date(t+28800000).toISOString().slice(0,16).replace('T',' ');
  function envoyOffer(){
    const item=catalog?.envoyFlight;
    return item?.id==='envoy'&&item.currency==='60020'&&item.cost===300&&item.chance===90&&item.days===1;
  }
  let flightServer,checkFlight='';
  function capsuleOffer(){
    const o=catalog?.capsuleFlight;
    return o?.id==='capsule'&&o.name==='隐卫扭蛋币'&&o.currency==='60020'&&o.cost===300&&
      o.chance===90&&o.quantity===3&&o.reconstructed===true;
  }
  function ownYard(p){
    return p?.account===account()&&p.server===flightServer&&p.scene===scene&&HOME.has(scene)&&
      (!p.visitOwner||p.visitOwner===p.account)&&p.visitTeamId==null&&targetOwner()===p.account;
  }
  function checkedFlight(f){
    if(!f?.receiptId||!validChance(f)||typeof f.won!=='boolean'||!Number.isSafeInteger(f.day)||
       !Number.isSafeInteger(f.before)||f.before<300||f.before>1000000||f.spent!==(f.won?300:0)||
       f.balance!==f.before-f.spent||!Array.isArray(f.materials))return false;
    if(f.id==='capsule')return capsuleOffer()&&[90,100].includes(f.chance)&&
      typeof f.requestId==='string'&&/^[a-zA-Z0-9_-]{8,80}$/.test(f.requestId)&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(f.receiptId)&&
      f.materials.length===0&&f.trialAward===undefined&&f.capsuleCoins===(f.won?3:0);
    if(f.capsuleCoins!==undefined)return false;
    const a=f.trialAward;
    if(f.id==='envoy'){
      if(!envoyOffer()||![90,100].includes(f.chance)||f.materials.length)return false;
      if(!f.won)return a===undefined;
      return !!a&&Number.isSafeInteger(a.claimedAt)&&a.claimedAt>=f.day&&a.claimedAt<f.day+86400000&&
        a.from===(f.trialUntil??a.claimedAt)&&(f.usedAt===undefined||a.claimedAt===f.usedAt)&&
        Number.isSafeInteger(a.expiresAt)&&a.expiresAt===a.from+86400000&&a.expiresAt<8640000000000000-28800000;
    }
    return f.id==='craftsman'&&a===undefined&&f.materials.length===(f.won?3:0)&&
      f.materials.every((m,i)=>m?.id===cloth[i][0]&&m.quantity===10&&Number.isSafeInteger(m.before)&&
        m.before>=0&&Number.isSafeInteger(m.after)&&m.after===m.before+10);
  }
  function checkedPass(f,body,data){
    if(f.id!==body.id)return false;
    if(f.id==='capsule'){
      const t=data.serverTime,d=data.dream?.viewer?.flight;
      return ownYard(data.profile)&&ownYard(root.BoxAPI.getProfile())&&Number.isSafeInteger(t)&&
        Number.isSafeInteger(d?.day)&&d.day<=t&&t<d.day+86400000&&d.day>=f.day&&
        d.last?.day<=d.day&&(data.replayed||f.day===d.day&&(!f.usedAt||f.usedAt===t));
    }
    if(f.id!=='envoy')return true;
    if((f.trialUntil??null)!==body.previousEnd)return false;
    const a=f.trialAward,t=data.serverTime,end=data.dream.viewer.trial?.expiresAt;
    if(!a)return true;
    return Number.isSafeInteger(t)&&a.claimedAt<=t&&
      (data.replayed?(a.expiresAt<=t||end>=a.expiresAt):a.claimedAt===t&&end===a.expiresAt);
  }
  function flightConfirm(){
    if(busy||confirmLayer||view!=='flight'||!flightOffer()||!HOME.has(scene))return;
    const envoy=flightChoice==='envoy',capsule=flightChoice==='capsule';
    if(capsule&&(!capsuleOffer()||!ownYard(root.BoxAPI.getProfile()))){
      setStatus('请等自家院子同步后重试。',true);return;
    }
    if(envoy&&!envoyOffer())return;
    const offer=capsule?catalog.capsuleFlight:envoy?catalog.envoyFlight:catalog.flight,{day,last,chance=offer.chance}=dream.viewer.flight;
    const previousEnd=dream.viewer.trial?.expiresAt??null;
    if(last?.day===day||dream.viewer.dreamValue<offer.cost)return;
    const server=flightServer,key=[account(),'flight',offer.id,day,chance,capsule?null:previousEnd].join(':');
    panel.inert=true;confirmLayer=make('div','dream-confirm-layer');
    const currentLayer=confirmLayer,box=make('section','dream-confirm dream-flight-confirm');
    box.setAttribute('role','alertdialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label','确认放飞梦想');
    const no=button('dream-button dream-flight-no','再想想',()=>{
      if(!busy){closeConfirmation();panel.querySelector('.dream-flight-start')?.focus({preventScroll:true});}
    });
    const yes=button('dream-button dream-flight-yes','确认放飞',async()=>{
      if(busy||!confirmLayer||!flightOffer()||account()!==targetOwner())return;
      if(currentLayer!==confirmLayer)return;
      if(server!==root.BoxAPI.getProfile()?.server||capsule&&!ownYard(root.BoxAPI.getProfile())){
        closeConfirmation();setStatus('位置已变，请回自己院子重新确认。',true);refresh().catch(()=>{});return;
      }
      const quote=dream.viewer.flight;
      if(flightChoice!==offer.id||previousEnd!==(dream.viewer.trial?.expiresAt??null)||day!==quote.day||(quote.chance??offer.chance)!==chance||quote.last?.day===day)return;
      const requestId=wingTickets.get(key)||root.crypto?.randomUUID?.();
      if(!requestId){closeConfirmation();setStatus('请在安全连接下重新打开。',true);return;}
      wingTickets.set(key,requestId);
      const current=confirmLayer;
      const ok=await action({action:'fly',id:offer.id,cost:offer.cost,chance,day,confirmed:true,requestId,...(envoy?{previousEnd}:{})});
      if(ok)wingTickets.delete(key);
      else if(capsule&&current===confirmLayer){
        checkFlight=key;
        if(notice.length>25)notice='放飞结果待核对，请重读。';
      }
      if(current===confirmLayer){closeConfirmation();renderPanel();panel?.focus({preventScroll:true});}
    });
    const buttons=make('div','dream-flight-buttons');buttons.append(no,yes);
    const gift=capsule?'得到 3 枚扭蛋币，去道场手动扭蛋。':envoy?(previousEnd?'现有密使体验延长 1 天。':'开启 1 天密使体验。'):'纸板、麻布、棉布各得 10 份。';
    const price=chance===100?'密使成功率翻倍，本机上限 100%。确认扣 300 梦想值，':
      '成功率 90%，成功扣 300 梦想值，';
    box.append(make('strong','',capsule?'放飞「隐卫扭蛋币」？':envoy?'放飞「密使超能力」？':'放飞「家具打造师」？'),
      make('p','',(capsule?'本机规则 · ':'')+price+gift+(chance===100?'':'未成功不扣，')+
        (capsuleOffer()?'所有梦想每天合计一次。':envoyOffer()?'本地规则，两个梦想每天合计一次。':'每天一次。')),buttons);
    confirmLayer.append(box);layer.append(confirmLayer);no.focus({preventScroll:true});
  }
  function flightTabs(){
    const tabs=make('div','dream-flight-tabs');
    const choices=[['craftsman','家具打造师']];
    if(envoyOffer())choices.push(['envoy','密使超能力']);
    if(capsuleOffer())choices.push(['capsule','隐卫扭蛋币']);
    tabs.classList.toggle('dream-three',choices.length===3);
    for(const [key,title] of choices){
      const tab=button('dream-flight-tab dream-choose-'+key,title,()=>{
        if(busy||confirmLayer||view!=='flight'||!panel?.contains(tab)||!flightOffer())return;
        flightChoice=key;notice='';renderPanel();
        panel.querySelector('.dream-choose-'+key)?.focus({preventScroll:true});
      });
      tab.dataset.dreamFocus='choose-'+key;
      tab.setAttribute('aria-pressed',String(key===flightChoice));tabs.append(tab);
    }
    panel.append(tabs);
  }
  function passShelf(shelf,award){
    shelf.classList.toggle('dream-envoy-pass',true);
    const star=make('span','dream-pass-star'),copy=make('div','');
    const end=dream.viewer.trial?.expiresAt;
    const detail=award?'本次至 '+stampTrial(award.expiresAt):end?'接在 '+stampTrial(end)+' 之后':'成功后立即开始，连续 24 小时';
    copy.append(make('b','',award?'密使体验已到账':'密使体验 1 天'),make('span','',detail));
    shelf.append(star,copy);
  }
  function flightBoard(){
    panel.classList.toggle('dream-flight-panel',true);
    if(!flightOffer()){panel.append(make('p','dream-loading','请回自己院子重新查看。'));return;}
    const {last,day,chance}=dream.viewer.flight,points=dream.viewer.dreamValue,done=last?.day===day;
    const dual=envoyOffer(),envoy=dual&&flightChoice==='envoy';
    const capsule=flightChoice==='capsule'&&capsuleOffer();
    if(dual||capsuleOffer())flightTabs();
    const ok=checkedFlight(last),match=done&&ok&&last.id===flightChoice,won=match&&last.won;
    const shelf=make('div','dream-flight-shelf');
    if(capsule){
      shelf.classList.toggle('dream-capsule-shelf',true);
      const copy=make('div',''),detail=won?'去道场查余额，自己选是否扭蛋':
        !done&&ok&&last.id==='capsule'?'上次放飞'+(last.won?'得到 3 枚':'未中，没扣梦想值'):'普通 3 枚扭一次，密使 2 枚';
      copy.append(make('b','',won?'扭蛋币已到账 × 3':match?'本次未中 · 扭蛋币 +0':'本机 · 成功得 3 枚扭蛋币'),make('span','',detail));
      shelf.append(make('i',''),copy);
    }else if(envoy)passShelf(shelf,won?last.trialAward:null);
    else for(const [id,name,key] of cloth){
      const cell=make('div','dream-flight-cell'),img=make('img','');
      img.src='life/materials/'+key+'.svg';img.alt='';
      cell.dataset.materialId=id;cell.append(img,make('b','',name+' × 10'));shelf.append(cell);
    }
    let result;
    if(done){
      if(!ok)result='收据未能核对，请重新打开';
      else if(!match)result='今天已放飞「'+(last.id==='capsule'?'隐卫扭蛋币':last.id==='envoy'?'密使超能力':'家具打造师')+'」';
      else if(!won)result='今天没成功，梦想值没有扣除';
      else result=capsule?'梦想成真！可留到登记隐卫后再用':envoy?'梦想成真！密使体验增加 1 天':'梦想成真！材料已入库';
    }else result=points<300?'还差 '+(300-points)+' 梦想值，去扎泡泡吧！':
      capsule?'成功扣 300 梦想值，未中不扣':envoy?'放飞梦想，赢取 1 天密使体验':'放飞梦想，赢取家具材料包';
    const line=make('p','dream-flight-result',result);line.setAttribute('role','status');
    const rules=won&&capsule?'本机 · 扣 300　'+last.before+' → '+last.balance+'　明天再来':
      done?(won?(last.chance===100?'密使 100% · ':'')+'本次扣 300　'+last.before+' → '+last.balance+'　明天再来':
      '每天一次，北京时间零点后可以再试'):capsule?
      '本机 · '+(chance===100?'密使 100%':'成功率 90%')+' · 所有梦想每日合计一次':chance===100?'密使翻倍 · 本机 90% → 100% 封顶，每天一次':
      '本地规则 · 每天一次，成功率 90%，未成功不扣';
    const bar=make('div','dream-care-actions');
    const back=button('dream-button','返回兑换',()=>{view='wing';notice='';renderPanel();panel?.querySelector('.dream-flight-open')?.focus({preventScroll:true});});
    const drawer=button('dream-button dream-flight-drawer',capsule?'去道场扭蛋机':envoy?'密使礼包':'材料仓库',()=>{
      if(busy||confirmLayer||view!=='flight'||!panel?.contains(drawer)||!isMine()||targetOwner()!==account()||!HOME.has(scene))return;
      if(capsule){
        if(!ownYard(root.BoxAPI.getProfile())||!root.BoxGame?.openDreamCapsules?.({account:account(),server:flightServer,scene}))
          return setStatus('请等自己院子同步后再出发。',true);
        close();return;
      }
      close();
      if(envoy)root.BoxGame?.openEnvoy?.();
      else root.BoxHome?.showWarehouse('materials');
    });
    drawer.disabled=typeof (capsule?root.BoxGame?.openDreamCapsules:envoy?root.BoxGame?.openEnvoy:root.BoxHome?.showWarehouse)!=='function';
    bar.append(back);
    if(!done&&capsule&&checkFlight===[account(),'flight','capsule',day,chance??90,null].join(':')){
      const read=button('dream-button dream-flight-read','重读结果',async()=>{
        if(busy||confirmLayer||!panel?.contains(read))return;
        read.disabled=true;
        try{
          const state=await refresh({silent:true});
          if(!panel?.contains(read))return;
          if(!state){read.disabled=false;return;}
          if(state.viewer.flight?.last?.day!==day)notice='未见本次收据，可重新预览和确认。';
          else notice='';
          checkFlight='';renderPanel();
        }catch{if(panel?.contains(read)){read.disabled=false;setStatus('未连上，请重读结果。',true);}}
      });
      bar.append(read);
    }else if(!done){
      const start=button('dream-button dream-flight-start','放飞 300',()=>{
        if(panel?.contains(start)&&view==='flight')flightConfirm();
      });
      start.disabled=points<300;start.dataset.dreamFocus='fly';bar.append(start);
    }
    bar.append(drawer);
    panel.append(make('p','dream-prompt','梦想之翼 · 我的梦想值 '+points),shelf,line,make('p','dream-flight-rules',rules),bar);
  }
  function wingBoard(){
    panel.classList.toggle('dream-wing-panel',true);
    const balance=dream.viewer.dreamValue||0;
    const prompt=make('p','dream-prompt','我的梦想值：'+balance);
    const info=make('section','dream-wing-gifts');
    const packs=(catalog?.packs||[]).filter(item=>packDestinations.get(item.id)===item.destination&&packDestinations.has(item.id)&&Number.isSafeInteger(item.cost)&&item.cost>0);
    if(packs.length){
      prompt.classList.toggle('with-packs',true);
      const change=button('dream-gift-turn',packsOpen?'盒帽兑换':'梦想礼包',()=>{
        if(busy||confirmLayer||view!=='wing')return;
        notice='';packsOpen=!packsOpen;renderPanel();
      });
      change.dataset.dreamFocus='wing-page';
      prompt.append(change);
    }
    if(packsOpen){
      for(const item of packs){
        const claimed=dream.viewer.exchanged?.includes(item.id);
        const route=packRoutes.get(item.id);
        const label=claimed?'已兑换':item.cost+' 梦想值';
        const gift=button('dream-gift dream-pack','',()=>confirmWing(item));
        gift.dataset.dreamFocus='gift-'+item.id;gift.dataset.gift=item.id;
        gift.setAttribute('aria-label',item.name+' · '+label);
        gift.title=item.description;
        gift.disabled=busy||!!claimed||!isMine()||!HOME.has(scene)||balance<item.cost;
        const img=make('img','dream-pack-picture');img.src=route.img;img.alt='';
        gift.append(img,make('b','',item.name),make('span','dream-value-tag',label));
        info.append(gift);
      }
    }else for(const item of catalog?.wings||[]){
      if(!wingIds.has(item.id)||!Number.isSafeInteger(item.cost)||item.cost<=0)continue;
      const owned=hasHat(item.id)||dream.viewer.exchanged?.includes(item.id);
      const gift=button('dream-gift','',()=>confirmWing(item));
      gift.dataset.dreamFocus='gift-'+item.id;gift.dataset.gift=item.id;
      const label=owned?'已拥有':item.cost+' 梦想值';
      gift.setAttribute('aria-label',item.name+' · '+label);gift.title=item.description;
      gift.disabled=busy||!!owned||!isMine()||!HOME.has(scene)||balance<item.cost;
      const image=make('span','dream-wing-hat');image.setAttribute('aria-hidden','true');
      image.style.backgroundImage='url("assets/wear/video/'+item.id+'.svg")';
      gift.append(image,make('b','',item.name),make('span','dream-value-tag',label));info.append(gift);
    }
    const hint=make('p','dream-wing-info',!info.children.length?'重新打开查看兑换目录':!isMine()?
      '回自己的小家院子，点击翅膀就能兑换。':packsOpen?'点「详情」看内容，点礼包兑换，每种限兑一次。':'扎梦想泡泡攒梦想值，点盒帽兑换。每种限兑一顶。');
    const bar=make('div','dream-care-actions');
    if(packsOpen){
      const brief=make('div','dream-pack-links');
      for(const item of packs){
        const route=packRoutes.get(item.id),claimed=dream.viewer.exchanged?.includes(item.id);
        const preview=button('dream-pack-detail','详情',()=>{
          if(!busy&&!confirmLayer){hint.textContent=route.hint;notice='';setStatus('');}
        });
        preview.setAttribute('aria-label','查看'+item.name+'详情');
        preview.dataset.dreamFocus='detail-'+item.id;
        const nav=button('dream-button dream-open-pack'+(item.id==='dream-egg'?' dream-egg-open':''),route.title,()=>{
          if(!isMine()||busy||!HOME.has(scene)||confirmLayer||account()!==dream.viewer.account||!claimed)return;
          close();
          if(item.id==='dream-egg')root.BoxCompanions.openIncubator(true,'moneyCat');
          else if(route.scene==='meditationRoom')root.BoxScenes.load(route.scene);
          else root.BoxSocial.goHome({scene:route.scene});
        });
        nav.disabled=busy||!isMine()||!HOME.has(scene)||(item.id==='dream-egg'?typeof root.BoxCompanions?.openIncubator!=='function':
          route.scene==='meditationRoom'?typeof root.BoxScenes?.load!=='function':typeof root.BoxSocial?.goHome!=='function');
        nav.dataset.dreamFocus='go-'+item.id;
        const box=make('div','dream-pack-foot');
        box.append(claimed&&isMine()?nav:preview);brief.append(box);
      }
      panel.append(prompt,info,hint,brief);return;
    }
    const sign=button('dream-button','梦想之藤',()=>{close();open();});
    const visit=button('dream-button','去朋友家',()=>moreFriends('water'));
    bar.append(sign,visit);
    if(flightOffer()){
      const fly=button('dream-button dream-flight-open','放飞梦想',()=>{
        if(busy||confirmLayer||!flightOffer())return;
        const {last,day}=dream.viewer.flight;
        flightChoice=last?.day===day&&last.id==='capsule'&&capsuleOffer()?'capsule':last?.day===day&&last.id==='envoy'&&envoyOffer()?'envoy':'craftsman';
        view='flight';notice='';renderPanel();panel?.focus({preventScroll:true});
      });
      fly.dataset.dreamFocus='flight';bar.append(fly);
    }
    panel.append(prompt,info,hint,bar);
  }
  // The yard's red question mark opens bubbleIntro, not the mission's
  // separate "inspect" interaction. Use the same projections as the sign.
  let clockDelta=0,growthClock=0;
  function remember(data){
    if(Number.isFinite(data.serverTime))clockDelta=data.serverTime-Date.now();
    dream=data.dream;flightServer=root.BoxAPI.getProfile()?.server;
    if(checkFlight&&dream.viewer.flight?.last?.day===dream.viewer.flight?.day&&isMine()&&checkedFlight(dream.viewer.flight?.last)){
      if(view==='flight'&&!busy)notice='';
      wingTickets.delete(checkFlight);checkFlight='';
    }
  }
  function stopGrowth(){clearInterval(growthClock);growthClock=0;}
  function showGrowth(){
    panel.classList.toggle('dream-growth',true);
    const rules=catalog.rules,mine=isMine(),viewer=dream.viewer;
    const steps=rules.stepsPerMetre,stages=rules.stages;
    if(!Number.isFinite(steps)||!steps||!Array.isArray(stages)||!stages.length){
      panel.append(make('p','dream-loading','成长资料未载入，请重新进入院子。'));return;
    }
    const metresAt=h=>h/steps+'米',stage=stages.find(row=>row.id===dream.stage?.id);
    const full=dream.height>=rules.maxHeight,next=stages.find(row=>row.height>dream.height);
    const title=mine?'我的藤':'朋友的藤';
    const sub=panel.querySelector('.dream-subtitle');
    const race=viewer.bubbles,harvest=dream.harvest,fruit=rules.fruit;
    const blocked=harvest?.blocked||viewer.popLimit?.reason;
    const empowered=viewer.trial?.min===5&&viewer.trial?.max===10;
    const trialText='密使体验中 · 每颗 5 至 10 个梦想之翼';
    sub.textContent=race?'梦想爆爆 · 今日已扎 '+race.count+' 个 · 梦想值 '+viewer.dreamValue:
      (empowered?'密使体验中':'本地成长规则')+' · 我的梦想值 '+viewer.dreamValue;
    const progress=make('p','dream-growth-line',dream.planted?
      title+'  '+metres(dream)+'米 · '+(stage?.name||'成长中')+
        (full?'  已到顶':next?'  再长'+metresAt(next.height-dream.height)+'就到下一阶段':'  最高'+metresAt(rules.maxHeight)):
      mine?'写下梦想，确认后就不能修改了。':'朋友还没种下梦想。');
    const trail=make('ol','dream-growth-trail');trail.setAttribute('aria-label','梦想之藤的成长阶段');
    for(const row of stages){
      const cell=make('li','');
      cell.classList.toggle('grown',dream.planted&&dream.height>=row.height);
      if(dream.planted&&stage===row)cell.setAttribute('aria-current','step');
      cell.append(make('b','',row.name),make('span','',metresAt(row.height)));
      trail.append(cell);
    }
    const body=make('div','dream-growth-tips');
    body.append(trail,make('p','','每位好友每天可浇一次水，藤长高 '+metresAt(rules.waterHeight)+'。'),
      make('p','','种下或扎破后 '+rules.bubbleIntervalMs/60000+' 分钟冒泡，泡泡保留 '+rules.bubbleLifetimeMs/60000+' 分钟。'),
      make('p','','每棵每天共 '+rules.maxPopsPerOwnerPerUtcDay+' 个。扎泡得梦想值，藤长高 '+metresAt(rules.bubbleGrowth)+'。'));
    if(race){
      const line=race.wings?'每日前 100 个还能得梦想值。':'今天已满 100 个，继续扎泡只得钻。';
      const progress=race.last?'上一颗 +'+race.last.amount+' 钻 · 本周共 '+race.last.total+' 颗':'自己家、好友家一起累计';
      body.replaceChildren(trail,make('p','',empowered?trialText:'每棵每天前 5 个泡泡促成长，之后仍可参赛。'),
        make('p','',line),make('p','dream-event-next','下个 +'+race.next+' 钻　'+progress));
    }
    if(harvest&&fruit){
      const tiers=make('ol','dream-growth-trail');tiers.setAttribute('aria-label','结果数量与高度（本地分档）');
      fruit.tiers.forEach((h,i)=>{
        const cell=make('li','');
        cell.classList.toggle('grown',dream.height>=h);
        if(i===harvest.slots.length-1)cell.setAttribute('aria-current','step');
        cell.append(make('b','',metresAt(h)),make('span','',i+1+' 颗'));tiers.append(cell);
      });
      const limits=race?(race.wings?'前 100 颗还有梦想之翼':'今天已满 100 颗，只得钻')+' · 下颗 +'+race.next+' 钻':
        '每天共 100 颗，每位好友家限 1 颗，零点重置。';
      body.replaceChildren(tiers,make('p','','各档高度为本地设定，200 米可结 6 颗。'),
        make('p','',empowered?'每颗 5 至 10 个梦想之翼，扎破后 5 分钟重长。':'每颗可得 1 至 5 个梦想之翼，扎破后 5 分钟重长。'),
        make('p','dream-event-next',limits));
    }else if(dream.planted&&fruit&&!race){
      body.replaceChildren(trail,
        make('p','','好友每天可浇一次水、扎一颗泡泡，各长高 '+metresAt(rules.waterHeight)+'。'),
        make('p','','幼藤每隔 1 分钟冒泡，保留 10 分钟，每天共 5 颗。'),
        make('p','dream-event-next',empowered?trialText:'长到 '+metresAt(fruit.tiers[0])+' 开始结果，200 米可结 6 颗。'));
    }
    const live=make('p','dream-growth-live');
    const tools=make('div','dream-growth-tools');
    const valid=()=>!busy&&view==='growth'&&panel?.querySelector('.dream-growth-tools')===tools&&String(dream.owner.account)===targetOwner();
    function option(id,label,fn,disabled=false){
      const b=button('dream-button dream-growth-'+id,label,()=>{if(valid())fn();});
      b.disabled=disabled;b.dataset.dreamFocus='guide-'+id;tools.append(b);return b;
    }
    if(!dream.planted&&mine){
      option('plant','种下梦想',()=>{view='vine';renderPanel();panel.querySelector('textarea')?.focus({preventScroll:true});});
    }else if(dream.planted&&(harvest||!full||race?.extra)){
      option('pop','扎梦想泡泡',pop,!viewer.canPop);
    }
    if(mine)option('more','去朋友家浇水',()=>moreFriends('water'));
    else if(dream.planted&&!full)option('water',viewer.wateredToday?'今天已浇水':'灌溉梦想',()=>action({action:'water',owner:dream.owner.account}),!viewer.canWater);
    option('wing',mine?'梦想兑换':'查看梦想之翼',()=>{view='wing';packsOpen=false;notice='';renderPanel();panel.focus({preventScroll:true});});
    panel.append(progress,body,live,tools);
    let requested=false;
    function update(){
      if(!valid())return;
      const left=dream.popsRemaining;
      let text;
      if(!dream.planted)text=mine?'首次免费种植，种下后从 0 米开始。':'等朋友种好后再来帮忙吧。';
      else if(blocked==='room')text='等院子连接好再扎泡泡。';
      else if(blocked==='friend')text='今天已经扎过了，换一位好友试试吧。';
      else if(blocked==='daily')text='已扎满 100 颗，北京时间零点再来吧。';
      else if(harvest){
        const count=harvest.slots.filter(s=>s.id).length;
        const delay=Math.ceil((harvest.next-Date.now()-clockDelta)/1000);
        if(harvest.next&&delay<=0&&!requested&&!document.hidden){
          requested=true;refresh().catch(()=>{});
        }
        const clock=delay>0?Math.floor(delay/60)+'分'+String(delay%60).padStart(2,'0')+'秒':'马上';
        text='可扎 '+count+' / '+harvest.slots.length+' 颗 · 今日已扎 '+harvest.total+' 颗'+(harvest.next?' · '+clock+' 长出下一颗':'');
      }
      else if(full&&!race?.extra)text='已经长到最高，不能再浇水或扎泡泡。';
      else if(left===0&&!race?.extra)text='今天的泡泡已扎完，北京时间早上 8 点恢复次数。';
      else{
        const delay=Math.ceil(((dream.bubble?.expiresAt||dream.nextBubbleAt)-Date.now()-clockDelta)/1000);
        if(delay<=0&&!requested&&!document.hidden){
          requested=true;
          const popButton=tools.querySelector('.dream-growth-pop');if(popButton)popButton.disabled=true;
          refresh().catch(()=>{}); // the ordinary yard poll handles another try
        }
        const clock=delay>0?Math.floor(delay/60)+'分'+String(delay%60).padStart(2,'0')+'秒':'';
        const info=clock?(dream.bubble?'泡泡还剩 '+clock:clock+' 后可冒泡'):'正在等下一次刷新';
        text=(race?.extra?'赛时泡泡 · 不再长高':'今日剩 '+left+' 个')+' · '+info;
      }
      if(live.textContent!==text)live.textContent=text;
    }
    update();
    if(dream.planted&&!blocked&&(harvest?.next||!harvest&&(race?.extra||!full&&dream.popsRemaining>0)))growthClock=setInterval(update,1000);
  }
  function renderPanel(){
    stopGrowth();
    if(!panel)return;
    const before=document.activeElement?.dataset?.dreamFocus;
    panel.className='dream-panel';
    layer.classList.toggle('dream-after',false);panel.replaceChildren();
    const status=make('p','dream-status',notice);status.setAttribute('role','status');
    if(view==='more'||view==='water'){
      visitBoard();panel.append(status);return;
    }
    const wing=view==='wing',growth=view==='growth';
    const title=view==='flight'?(envoyOffer()||capsuleOffer()?'放飞梦想':'家具打造师'):growth?'梦想之藤成长说明':wing?'梦想之翼':'梦想之藤';
    panel.setAttribute('aria-label',title);
    const heading=make('h2','dream-title',title);
    const subtitle=make('p','dream-subtitle',catalog?.source.subtitle||'每个人都有一个梦想');
    const x=button('dream-close','×',close);
    x.dataset.dreamFocus='close';
    x.setAttribute('aria-label','关闭'+title);panel.append(heading,subtitle,x);
    if(!dream){panel.append(make('p','dream-loading','正在打开梦想之藤……'),status);return;}
    if(view==='flight')flightBoard();
    else if(growth)showGrowth();
    else if(wing)wingBoard();
    else if(!dream.planted&&isMine()){
      panel.append(make('p','dream-prompt',catalog?.source?.prompt||'小盒子，快点写下你的梦想，种下梦想的种子吧'));
      const label=make('label','dream-input-label','写下你的梦想'),input=make('textarea','dream-input');label.htmlFor='dreamText';input.id='dreamText';input.value=draft;input.setAttribute('aria-describedby','dreamRemaining');input.spellcheck=false;
      const counter=make('p','dream-counter');counter.id='dreamRemaining';
      const remaining=make('span','dream-counter-number');counter.append(make('span','','你还可以输入 '),remaining,make('span','',' 字'));
      function update(){draft=input.value;const length=Array.from(draft).length;remaining.textContent=Math.max(0,50-length);counter.classList.toggle('too-long',length>50);}
      input.addEventListener('input',update);update();
      const submit=button('dream-button dream-submit','写好了',confirmDream);panel.append(label,input,counter,submit);
    }else if(dream.planted&&isMine()){
      ownBoard();
    }else{
      panel.classList.toggle('dream-visitor',true);
      const prompt=make('p','dream-prompt','朋友的梦想');prompt.title=dream.owner.name+'的梦想';
      panel.append(prompt,make('div','dream-saved-text',dream.text||'这位小盒子还没有写下梦想。'));
      if(dream.planted){
        const care=make('div','dream-care-actions');
        const water=button('dream-button',dream.height>=catalog?.rules.maxHeight?'已经长到顶':dream.viewer.wateredToday?'今天已灌溉':'灌溉梦想',()=>{
          if(!busy&&dream.viewer.canWater)action({action:'water',owner:dream.owner.account});
        });
        water.disabled=busy||!dream.viewer.canWater;
        water.dataset.dreamFocus='water';care.append(water);panel.append(care);
      }
    }
    panel.append(status);
    if(busy)for(const b of panel.querySelectorAll('button'))b.disabled=true;
    if(before){
      const control=Array.from(panel.querySelectorAll('button')).find(b=>b.dataset.dreamFocus===before&&!b.disabled);
      (control||x).focus({preventScroll:true});
    }
  }
  async function open(requestedOwner,mode='vine'){
    if(!initialized)init();if(requestedOwner!==undefined&&String(requestedOwner||'')!==owner)setOwner(requestedOwner);
    if(layer){panel?.focus({preventScroll:true});return true;}
    view=mode;resetDirectory();
    returnFocus=document.activeElement;draft='';notice='';const epoch=generation,opened=++presentationVersion;
    layer=make('section','dream-layer');layer.id='dreamLayer';layer.addEventListener('pointerdown',stop);layer.addEventListener('click',stop);
    layer.addEventListener('keydown',e=>{
      e.stopPropagation();if(e.key==='Escape'){e.preventDefault();if(!busy){if(confirmLayer)closeConfirmation();else close();}return;}
      if(e.key==='Tab'){const scope=confirmLayer||panel,items=[...scope.querySelectorAll('button,textarea')].filter(el=>!el.disabled);if(!items.length){e.preventDefault();return;}const index=items.indexOf(document.activeElement);if(e.shiftKey&&index<=0){e.preventDefault();items.at(-1).focus();}else if(!e.shiftKey&&index===items.length-1){e.preventDefault();items[0].focus();}}
    });
    panel=make('section','dream-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
    panel.setAttribute('aria-label',view==='growth'?'梦想之藤成长说明':view==='wing'?'梦想之翼':'梦想之藤');panel.tabIndex=-1;
    layer.append(panel);stage()?.append(layer);
    if(view==='more'||view==='water'){renderPanel();panel.focus({preventScroll:true});return true;}
    panel.append(make('p','dream-loading','正在打开……'));panel.focus({preventScroll:true});
    try{
      const [,state]=await Promise.all([loadCatalog(),refresh({silent:true})]);
      if(opened!==presentationVersion||epoch!==generation||!layer)return false;
      if(!state&&!dream)throw Error('梦想资料正在更新，请重试');
      if(mode==='capsule'){
        view=capsuleOffer()&&flightOffer()?'flight':'wing';flightChoice='capsule';
      }
      renderPanel();panel.querySelector('textarea')?.focus({preventScroll:true});
      // The original mission accepts reopening an already-planted vine.
      if(view==='vine'&&isMine()&&dream.planted)await action({action:'inspect'});
      return true;
    }catch(error){
      if(epoch===generation&&opened===presentationVersion&&panel){
        panel.replaceChildren();
        const x=button('dream-close','×',close);x.setAttribute('aria-label','关闭梦想之藤');
        const retry=button('dream-button dream-retry','重试',()=>{close();open(undefined,mode);});
        panel.append(x,make('p','dream-loading',errorMessage(error)),retry);
      }
      return false;
    }
  }
  function paintGarden(){
    if(!initialized||!HOME.has(scene)||!stage()){garden?.remove();garden=null;gardenKey='';return;}
    if(!garden){
      garden=make('div','dream-garden');garden.id='dreamGarden';
      garden.addEventListener('pointerdown',stop);garden.addEventListener('click',stop);stage().append(garden);
    }
    const key=[generation,targetOwner(),fruitKey(dream),!!dream?.planted,dream?.height,dream?.stage?.id,dream?.bubble?.id,
      !!dream?.viewer.canPop,!!dream?.viewer.canWater,busy].join('/');
    if(key===gardenKey)return;
    gardenKey=key;
    const focused=garden.querySelectorAll('button');
    const active=Array.from(focused).includes(document.activeElement)?document.activeElement.getAttribute('aria-label'):'';
    garden.replaceChildren();garden.dataset.stage=dream?.planted?(dream.stage?.id||'seed'):'empty';
    const plant=make('div','dream-vine');plant.setAttribute('aria-hidden','true');
    if(dream?.planted)plant.append(make('i','dream-stem'),make('i','dream-leaf leaf-a'),make('i','dream-leaf leaf-b'),make('i','dream-leaf leaf-c'));
    plant.append(make('i','dream-pot'));garden.append(plant);
    const host=targetOwner(),current=el=>initialized&&!busy&&key===gardenKey&&host===targetOwner()&&el.parentNode===garden;
    const read=e=>{if(current(e.currentTarget||e.target))open();};
    const sign=button('dream-garden-sign',dream?.planted?metres(dream)+'米':'梦想之藤',read);
    sign.setAttribute('aria-label','打开梦想之藤');
    sign.append(make('span','dream-hotspot-tip','梦想之藤'));garden.append(sign);
    const guide=button('dream-growth-open','?',()=>{if(current(guide))open(undefined,'growth');});
    guide.setAttribute('aria-label','梦想之藤成长说明');
    guide.append(make('span','dream-hotspot-tip','梦想之藤成长说明'));garden.append(guide);
    const seed=button('dream-seed','',read);seed.setAttribute('aria-label',dream?.planted?'查看梦想':'种下梦想');
    seed.append(make('span','dream-hotspot-tip',dream?.planted?'查看梦想':'种下梦想'));garden.append(seed);
    const water=button('dream-watering-can','',()=>{
      if(!current(water))return;
      if(dream?.viewer.canWater)action({action:'water',owner:dream.owner.account});
      else if(isMine())moreFriends('water');
      else open();
    });
    water.setAttribute('aria-label','灌溉梦想之藤');
    water.append(make('i','can-body'),make('i','can-handle'),make('i','can-spout'),make('span','dream-hotspot-tip','灌溉梦想之藤'));
    water.disabled=busy;garden.append(water);
    if(dream?.harvest){
      for(const slot of dream.harvest.slots){
        if(!slot.id)continue;
        const bubble=button('dream-bubble dream-fruit','',()=>{if(current(bubble))pop(slot.id);});
        const label='扎梦想泡泡，第 '+(slot.index+1)+' 颗';
        bubble.dataset.slot=String(slot.index);bubble.setAttribute('aria-label',label);
        bubble.append(make('span','dream-hotspot-tip','扎梦想泡泡'));
        bubble.disabled=busy;garden.append(bubble);
      }
    }else if(dream?.bubble&&dream.viewer.canPop){
      const bubble=button('dream-bubble','',()=>{if(current(bubble))pop();});
      bubble.setAttribute('aria-label','扎梦想泡泡');bubble.append(make('span','dream-hotspot-tip','扎梦想泡泡'));
      bubble.disabled=busy||!dream.viewer.canPop;garden.append(bubble);
    }
    if(active&&!layer){
      const moved=Array.from(garden.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')===active);
      if(moved&&!moved.disabled)moved.focus({preventScroll:true});
    }
  }
  function setOwner(value){const next=value?String(value):'';if(next===owner)return;owner=next;generation++;readVersion++;dream=null;draft='';resetPrize();close();paintGarden();if(initialized&&HOME.has(scene))refresh().catch(error=>toast(errorMessage(error),true));}
  function sceneChanged(id){
    if(!initialized)return;scene=String(id);generation++;readVersion++;resetPrize();close();dream=null;clearTimeout(toastTimer);$('#dreamNotice')?.remove();
    owner=root.BoxSocial?.ownerForScene?.(scene)||'';paintGarden();
    if(HOME.has(scene))refresh().catch(error=>{if(HOME.has(scene))toast(errorMessage(error),true);});
  }
  function handleHotspot(id){
    if(id==='bubbleIntro'||id==='bubbleIntro_kijono.swf'){
      if(!HOME.has(scene))return false;
      open(undefined,'growth');return true;
    }
    if(['dreamSeed','dreamVine','dreamGarden'].includes(id)){open();return true;}if(id==='dreamWater'){if(dream?.viewer.canWater)action({action:'water',owner:dream.owner.account});else open();return true;}return false;
  }
  function onScene(e){sceneChanged(e.detail?.id||root.BoxScenes?.current||'');}
  function roomReady(event){
    if(event.detail?.scene!==scene||!HOME.has(scene)||busy||panel?.querySelector('.dream-loading'))return;
    refresh().catch(()=>{});
  }
  function socialChanged(event){
    if(event.type==='box:social'&&event.detail?.type!=='social-changed')return;
    if(directory&&!travelling)loadFriends(directory.page);
    if(!busy&&HOME.has(scene)&&!document.hidden)refresh().catch(()=>{});
  }
  function profileChanged(){
    if(visitorSession&&account()!==visitorSession)destroy();
    else if(view==='flight'&&flightServer!==root.BoxAPI?.getProfile()?.server)close();
  }
  function init(){
    if(initialized)return root.BoxDream;initialized=true;visitorSession=account();
    root.addEventListener('box:room-ready',roomReady);
    root.addEventListener('box:social',socialChanged);
    root.addEventListener('box:moderation-retracted',socialChanged);
    root.addEventListener('box:profile',profileChanged);root.addEventListener('box:logout',destroy);root.addEventListener('box:scenechanged',onScene);root.addEventListener('pagehide',destroy);
    poll=setInterval(()=>{if(HOME.has(scene)&&!busy&&!document.hidden)refresh().catch(()=>{});},15000);
    sceneChanged(root.BoxScenes?.current||root.BoxGame?.currentScene||root.BoxAPI?.getProfile?.()?.scene||'');return root.BoxDream;
  }
  function destroy(){
    initialized=false;visitorSession='';checkFlight='';wingTickets.clear();resetPrize();dream=null;gardenKey='';draft='';generation++;readVersion++;
    root.removeEventListener('box:room-ready',roomReady);
    root.removeEventListener('box:social',socialChanged);
    root.removeEventListener('box:moderation-retracted',socialChanged);
    root.removeEventListener('box:profile',profileChanged);root.removeEventListener('box:logout',destroy);
    clearInterval(poll);clearTimeout(toastTimer);poll=0;close();garden?.remove();garden=null;
    $('#dreamNotice')?.remove();root.removeEventListener('box:scenechanged',onScene);root.removeEventListener('pagehide',destroy);
  }
  root.BoxDream={init,open,openFriends:()=>open(undefined,'water'),openWings:()=>open(undefined,'wing'),close,refresh,setOwner,sceneChanged,handleHotspot,destroy,get visible(){return !!layer;},get state(){return dream;}};
})(window);
