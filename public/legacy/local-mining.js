/* Reuse the recovered mine/robot/cart/notice bitmaps. Position, timers,
 * mineral selection, inventory and bank proceeds always come from the API. */
(function(root){
  'use strict';
  if(root.BoxMining)return;
  const BASE='/legacy/canvas/dig_mine/',ORDER=['12038','12039','12037','12036','12034','12033','12032','12031','12030','12029','12028','12027','old-honey-amber'];
  let catalog=null,state=null,profile={},layer=null,panel=null,mode='',open=false,busy=false,preparing=false,initialized=false,version=0,readTask=null,catalogTask=null;
  let clockAt=0,clockTick=0,timer=null,autoTask=null,wantedProbe='',blockedDig='',outcome=null,notice='',noticeError=false,selection=new Map(),preview='',pendingSale=null,picker=null,returnFocus=null,signature='',gemSignature='',stateScope='',observedScope='',identityEpoch=0,writeTask=null,refreshDeferred=false,adopting=false;
  let dreamVisit='',dreamHidden=false,dreamLoggedOut=false;
  let saleAck=null,saleAckSerial=0,target=null,travelFrame=null,settling=false;
  const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text);return el;};
  const button=(cls,label,fn)=>{const el=make('button',cls);el.type='button';el.setAttribute('aria-label',label);el.addEventListener('click',fn);return el;};
  const mineral=id=>catalog?.minerals?.find(row=>row.id===String(id)||row.legacyId===String(id));
  const own=()=>String(root.BoxAPI?.getProfile?.()?.account||profile.account||'');
  const scope=()=>{const p=root.BoxAPI?.getProfile?.()||profile;return own()+'|'+String(p.server??'')+'|'+String(root.BoxScenes?.current||root.BoxGame?.currentScene||p.scene||'');};
  const responseScope=p=>String(p?.account||'')+'|'+String(p?.server??'')+'|'+String(p?.scene||'');
  function dreamReminder(){
    if(String(root.BoxScenes?.current||'')!=='10'){dreamVisit='';return;}
    if(dreamHidden||dreamLoggedOut)return;
    // Arrival advice only. Wait for the existing authenticated profile; a
    // missing outfit/inventory is not evidence that the player lacks No. 7.
    const current=root.BoxAPI?.getProfile?.();
    if(!current?.account||current.outfit?.hat==null||!Array.isArray(current.inventory?.caps)||typeof root.swal!=='function')return;
    const visit=String(current.account)+'|'+String(current.server??'');
    if(dreamVisit===visit)return;dreamVisit=visit;
    // The black-hole errand requires ten return trips in a space helmet.
    // The mining reminder would cover the exit every time on that route.
    if(current.summerStories?.frog?.step===5)return;
    const aliases=['no7','10020'];
    if(aliases.includes(String(current.outfit.hat))&&current.inventory.caps.some(row=>Array.isArray(row)&&aliases.includes(String(row[0]))))return;
    root.swal({title:'系统提示',text:'需要穿上银河七号才可以挖矿哦。如果你还没有七号，就去问问矿场门口的组装机吧！',buttons:'确定',closeOnClickOutside:true,closeOnEsc:true});
  }
  const responseFits=(data,account,room)=>data.profile?.account===account&&data.mining?.owner?.account===account&&responseScope(data.profile)===room&&Number.isSafeInteger(data.profile.revision)&&data.profile.revision>=0;
  const stale=data=>data.profile.revision<(root.BoxAPI?.getProfile?.()?.revision||0);
  const serverTime=()=>clockAt+Math.max(0,performance.now()-clockTick);
  function updateDigSprite(sprite,session,time){
    if(!sprite)return;const dig=session.dig,active=!!dig&&Number.isFinite(dig.startedAt)&&Number.isFinite(dig.readyAt)&&dig.readyAt>dig.startedAt&&time>=dig.startedAt&&time<dig.readyAt;
    if(sprite.dataset.digging===String(active)&&(!active||sprite.dataset.digId===dig.id))return;
    // Every redraw joins this acknowledged dig's source loop at its current
    // phase. Ordinary display ticks must not keep resetting the CSS delay.
    sprite.dataset.digging=String(active);sprite.dataset.digId=active?dig.id:'';sprite.style.animationDelay=active?((dig.startedAt-time)/1000)+'s':'';
  }
  const quantity=id=>state?.inventory?.find(row=>row.itemId===id)?.quantity||0;
  const total=()=>saleAck?.coins??[...selection].reduce((sum,[id,count])=>sum+(mineral(id)?.price||0)*count,0);
  const gems=value=>JSON.stringify(value?.inventory?.gems||[]);
  function sound(file){if(profile.sound===false||root.BoxAudio?.muted||typeof root.Audio!=='function')return;try{const audio=new root.Audio(BASE+file);Promise.resolve(audio.play()).catch(()=>{});}catch{}}
  function adopt(value){if(value&&String(value.account)===own()){adopting=true;try{profile=root.BoxAPI?.adopt?.(value)||root.BoxAPI?.getProfile?.()||value;}finally{adopting=false;}}}
  function accept(data){adopt(data.profile);state=data.mining;stateScope=scope();clockAt=Number(data.serverTime)||Date.now();clockTick=performance.now();for(const [id,count]of selection){const available=quantity(id);if(!available)selection.delete(id);else selection.set(id,Math.min(count,available,99));}gemSignature=gems(profile);render();}
  function notify(text,error=false){notice=String(text||'');noticeError=error;signature='';render();}
  async function loadCatalog(){if(catalog)return catalog;if(!catalogTask)catalogTask=root.BoxAPI.request('/api/mining/catalog',{adoptProfile:false}).then(data=>{if(!Array.isArray(data.minerals))throw Error('矿石资料暂时无法读取');catalog=data;return data;}).catch(error=>{catalogTask=null;throw error;});return catalogTask;}
  async function refresh(){
    if(busy||!root.BoxAPI?.request)return null;const token=version,account=own(),room=scope(),epoch=identityEpoch;if(readTask?.token===token)return readTask.promise;
    const task={token,promise:null};task.promise=(async()=>{try{await loadCatalog();for(let attempt=0;attempt<2;attempt++){const data=await root.BoxAPI.request('/api/mining',{adoptProfile:false});if(!open||token!==version||account!==own()||room!==scope()||epoch!==identityEpoch)return null;if(!responseFits(data,account,room))throw Error('矿石资料还未确认，请重新读取');if(stale(data)){if(!attempt)continue;return null;}accept(data);return data;}}catch(error){if(open&&token===version&&room===scope()&&epoch===identityEpoch)notify(error.message||'矿石读取失败',true);return null;}finally{if(readTask===task)readTask=null;}})();readTask=task;return task.promise;
  }
  async function write(path,body){
    if(busy||!root.BoxAPI?.request)return null;busy=true;version++;const token=version,account=own(),room=scope(),epoch=identityEpoch,task={token};writeTask=task;signature='';render();
    try{const data=await root.BoxAPI.request(path,{method:'POST',body,adoptProfile:false});if(account!==own()||room!==scope()||epoch!==identityEpoch)return null;if(!responseFits(data,account,room))throw Error('操作回执还未确认，请重新读取');
      // A closed view may acknowledge the same room's real profile, but never
      // replace a reopened view or a newer inventory with an older snapshot.
      if(!open||token!==version){if(!open&&!stale(data))adopt(data.profile);return null;}notice=data.message||'';noticeError=false;if(stale(data))refreshDeferred=true;else accept(data);return data;
    }
    catch(error){if(open&&token===version&&room===scope()&&epoch===identityEpoch)notify(error.message||'操作失败，请稍后重试',true);return null;}
    finally{if(writeTask===task){writeTask=null;busy=false;signature='';if(open){render();if(token!==version||refreshDeferred){refreshDeferred=false;refresh();}}}}
  }
  const action=(action,body={})=>write('/api/mining/action',{action,...body});
  function mount(){
    if(layer)return;returnFocus=document.activeElement;layer=make('div','mining-layer');layer.id='miningLayer';layer.addEventListener('pointerdown',e=>e.stopPropagation());layer.addEventListener('click',e=>e.stopPropagation());
    layer.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(picker)closeQuantity();else quit();}else if(e.key==='Tab'){const scope=panel.querySelector('.mining-quantity-dialog')||panel,controls=[...scope.querySelectorAll('button:not(:disabled),input:not(:disabled)')],first=controls[0],last=controls.at(-1);if(e.shiftKey&&(document.activeElement===first||document.activeElement===panel)){e.preventDefault();last?.focus();}else if(!e.shiftKey&&(document.activeElement===last||document.activeElement===panel)){e.preventDefault();first?.focus();}}});
    panel=make('section','mining-panel');panel.tabIndex=-1;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');layer.append(panel);document.body.append(layer);panel.focus();timer=setInterval(tick,200);
  }
  function ownsSaleModal(ack){const modal=document.querySelector('.swal-modal');return !!ack&&modal===ack.modal&&modal?.isConnected&&modal.classList.contains(ack.mark);}
  function dropSaleAck(){const ack=saleAck;saleAck=null;if(ownsSaleModal(ack))root.swal.close();}
  function saleContext(context){return open&&mode==='bank'&&version===context.version&&own()===context.account&&scope()===context.room&&identityEpoch===context.epoch;}
  function hide(){pearlChoice=null;stopTravel();target=null;settling=false;dropSaleAck();open=false;preparing=false;version++;clearInterval(timer);timer=null;layer?.remove();layer=null;panel=null;wantedProbe='';outcome=null;picker=null;signature='';busy=false;writeTask=null;autoTask=null;refreshDeferred=false;if(returnFocus?.isConnected)returnFocus.focus?.();returnFocus=null;}
  async function quit(){if(busy)return;if(mode==='mine'&&!preparing&&state?.active){const result=await action('stop',{sessionId:state.active.id});if(!result)return;}hide();}
  async function beginRound(){if(busy||!open||mode!=='mine'||!preparing)return;const result=await action('start');if(!result||!open||mode!=='mine')return;preparing=false;signature='';render();tick();}
  async function show(next){stopTravel();target=null;settling=false;dropSaleAck();const token=++version,account=own(),room=scope();open=true;mode=next;preparing=false;notice='';noticeError=false;wantedProbe='';blockedDig='';outcome=null;signature='';if(stateScope!==room){state=null;stateScope='';}if(next==='bank'){selection=new Map();preview='';if(pendingSale?.account!==account||pendingSale?.epoch!==identityEpoch)pendingSale=null;}mount();render();await init();if(!open||token!==version||account!==own()||room!==scope())return;if(next!=='notice'){const result=await refresh();if(!result)return;}if(!open||mode!==next||token!==version||account!==own()||room!==scope())return;if(next==='mine'&&(!state?.active||state.active.status!=='active')&&!state?.active?.dig&&!pearls(state?.active).length){preparing=true;signature='';render();}tick();}
  function icon(row,cls='mining-mineral-image'){const img=make('img',cls);img.src=row.icon;img.alt=row.name;img.draggable=false;return img;}
  function render(){
    if(!open||!panel)return;const next=JSON.stringify([mode,state,mode==='mine'?pearls(state?.active):null,catalog?.minerals?.length,busy,preparing,outcome,notice,noticeError,[...selection],profile.coins,picker,pendingSale?.body,saleAck?.receiptId]);if(signature===next)return;signature=next;const focus=document.activeElement?.getAttribute?.('aria-label');stopTravel();panel.replaceChildren();panel.className='mining-panel mining-'+(mode==='notice'?'instructions':mode);panel.setAttribute('aria-label',mode==='mine'?'银河七号采矿':mode==='bank'?'矿石回收区':'采矿须知');
    if(mode==='notice'){panel.append(button('mining-notice-close','关闭采矿须知',quit));}
    else if(!catalog||!state){panel.append(make('p','mining-loading','正在读取矿石资料…'),button('mining-retry','重新读取矿石资料',refresh),button('mining-close','关闭矿石窗口',quit));}
    else if(mode==='mine'){if(preparing)renderPreparation();else renderMine();}else renderBank();
    if(notice&&mode!=='notice'&&(noticeError||!panel.querySelector('.mining-cart-copy'))){
      // Normal results already appear on the cart or in the sale receipt.
      const text=make('p','mining-notice',notice);
      text.dataset.error=String(noticeError);text.setAttribute('aria-live',noticeError?'assertive':'polite');panel.append(text);
    }
    const restore=[...panel.querySelectorAll('button:not(:disabled),input:not(:disabled)')].find(el=>el.getAttribute('aria-label')===focus);restore?.focus();tickDisplay();
  }
  function renderPreparation(){
    const dialog=make('section','mining-ready');dialog.setAttribute('aria-label','采矿游戏提示');dialog.append(make('h2','mining-ready-title','游戏提示'),make('p','mining-ready-copy','坚持挖矿，就一定能挖到值钱的宝石。准备好了吗？开始挖矿吧！'));
    const yes=button('mining-ready-yes','确定开始这一轮采矿',beginRound),no=button('mining-ready-no','取消采矿准备',quit);yes.disabled=no.disabled=busy;dialog.append(yes,no);panel.append(dialog);
  }
  function pearls(session){
    if(session?.sessionMode!=='timed-round'||session.pearlUsed||session.status!=='expired'||session.dig)return [];
    const items=profile?.inventory?.items||[];
    return [['16013','白珍珠',100],['16014','黑珍珠',200]].map(([id,name,seconds])=>({
      id,name,seconds,count:items.filter(v=>String(v?.[1])===id).reduce((n,v)=>n+(v[3]===undefined?1:Number.isSafeInteger(v[3])&&v[3]>0?v[3]:0),0)
    })).filter(row=>row.count>0);
  }
  let pearlChoice=null;
  function offerPearls(cart,session){
    const choices=pearls(session);
    if(!choices.length)return;
    const bar=make('div','mining-pearls'),selection=pearlChoice?.session===session.id&&choices.find(c=>c.id===pearlChoice.id);
    const repaint=next=>{pearlChoice=next;signature='';render();};
    function option(label,fn){
      const b=button('mining-pearl-action',label,()=>{if(b.isConnected&&!busy&&state?.active?.id===session.id)fn();});
      b.textContent=label;b.disabled=busy;bar.append(b);
    }
    if(selection){
      bar.append(make('span','','使用 1 颗'+selection.name+'，保留矿坑并续挖 '+selection.seconds+' 秒？'));
      option('再想想',()=>repaint(null));
      option('确定补充',async()=>{
        pearlChoice=null;
        const r=await action('pearl',{sessionId:session.id,itemId:selection.id});
        if(!r||!open||mode!=='mine'||r.pearl?.sessionId!==session.id||r.pearl.itemId!==selection.id)return;
        outcome=null;target=null;wantedProbe='';signature='';render();
      });
    }else{
      bar.append(make('span','','可续挖一次，也可关闭后免费重开。'));
      for(const p of choices)option(p.name+' × '+p.count+'　+'+p.seconds+' 秒',()=>repaint({session:session.id,id:p.id}));
    }
    cart.append(bar);
  }
  function renderMine(){
    const patch=make('div','mining-ground');patch.addEventListener('click',clickGround);patch.append(button('mining-ground-close','停止并关闭采矿',quit));const session=state.active;
    if(session){
      for(const hole of session.holes||[]){const mark=make('i','mining-dug');mark.style.left=(hole.x-10)+'px';mark.style.top=(hole.y-5)+'px';patch.append(mark);}
      const robot=make('div','mining-robot');robot.id='miningRobot';const bar=make('span','mining-energy'),volume=make('i');volume.style.width=session.energy+'%';bar.append(volume);const sprite=make('span','mining-robot-sprite');sprite.dataset.direction=session.position.x<session.position.fromX?'left':'right';robot.append(bar,sprite);patch.append(robot);
      if(session.sessionMode!=='energy-manual'&&session.sessionMode!=='timed-round'){const probe=button('mining-probe','走到矿点并开采',e=>{e.stopPropagation();moveTo(session.probe.x,session.probe.y,session.probe.id);});probe.style.left=(session.probe.x-14)+'px';probe.style.top=(session.probe.y-5)+'px';probe.disabled=busy||!!session.dig||session.status!=='active'||session.energy<(catalog.rules.legacyEnergyCost??10);patch.append(probe);}else{
        const marker=make('i','mining-target');marker.setAttribute('aria-hidden','true');
        patch.append(marker,make('p','mining-ground-hint','点击棕色矿区，到达后开始开采'));
      }
      if(settling&&busy){const label=make('span','mining-settling','LOADING');label.setAttribute('role','status');patch.append(label);}
      const clock=make('span','mining-clock');clock.setAttribute('aria-label',session.sessionMode==='energy-manual'?'单次开采进度':session.sessionMode==='timed-round'?'这一轮采矿剩余时间':'旧采矿轮剩余时间');if(session.sessionMode==='energy-manual'||session.sessionMode==='timed-round'){clock.className+=' mining-clock-dial';clock.append(make('i','mining-clock-hand'));}patch.append(clock);
      if(noticeError){const retry=button('mining-operation-retry','重试采矿操作',async()=>{blockedDig='';if(session.dig){const r=await action('finish',{sessionId:session.id,digId:session.dig.id});if(r?.outcome){outcome=r.outcome;signature='';render();}}else await refresh();});retry.textContent='重试';retry.disabled=busy;patch.append(retry);}
    }else{const start=button('mining-start','开始采矿',()=>action('start'));start.textContent='开始采矿';start.disabled=busy;patch.append(start);}panel.append(patch);
    const timeUp=session?.sessionMode==='timed-round'&&session.status==='expired'&&!session.dig;
    if(outcome||session&&(session.status==='expired'||session.energy===0)&&!session.dig){
      const cart=make('div','mining-cart'),message=timeUp?'挖矿时间到啦，休息一下再挖吧。对了，银行的摩根行长在回收宝石哦，可以去了解下宝石的行情呐！':outcome?'恭喜你挖到了一个['+outcome.item.name+']，请继续努力哦。':session?.energy===0?'银河七号能量用完啦，休息一下再挖吧。银行的摩根行长在回收宝石哦！':'这一轮采矿时间到啦，休息一下再挖吧。银行的摩根行长在回收宝石哦！';
      if(outcome&&!timeUp){const row=mineral(outcome.item.id);if(row)cart.append(make('i','mining-cart-shadow'),icon(row,'mining-cart-mineral'));}const copy=make('p','mining-cart-copy',message);copy.setAttribute('role','status');cart.append(copy);
      if(timeUp){cart.className+=' mining-cart-time-up';const close=button('mining-time-up-close','结束这一轮采矿',quit);close.disabled=busy;cart.append(close);offerPearls(cart,session);}
      else{const continued=button('mining-continue','继续工作',async()=>{outcome=null;signature='';if(session&&(session.status==='expired'||session.energy===0)){if(!await action('stop',{sessionId:session.id}))return;await action('start');}render();});continued.textContent='继续工作';continued.disabled=busy;cart.append(continued);}panel.append(cart);
    }
  }
  function clickGround(event){
    if(event.target?.closest?.('button')||outcome||busy||!state?.active||state.active.dig||state.active.status!=='active')return;
    const rect=event.currentTarget.getBoundingClientRect();
    if(!rect.width||!rect.height||wantedProbe||serverTime()<state.active.position.arrivalAt)return;
    const x=Math.round((event.clientX-rect.left)*500/rect.width),y=Math.round((event.clientY-rect.top)*370/rect.height);
    const free=['energy-manual','timed-round'].includes(state.active.sessionMode);
    if(free){
      const bounds=catalog?.rules?.bounds;
      if(bounds&&((x-bounds.x)/bounds.rx)**2+((y-bounds.y)/bounds.ry)**2>1){
        notify('请在棕色矿区内移动',true);return;
      }
    }
    moveTo(x,y,free?'free-point':'');
  }
  async function moveTo(x,y,probeId=''){
    const current=state?.active;
    // Do not lose an acknowledged target by sending a second move while the
    // first one is still in flight. The server will reject that second order.
    if(!open||mode!=='mine'||busy||!current||current.dig||outcome||current.status!=='active'||
       serverTime()<current.position.arrivalAt||wantedProbe)return;
    const token=version+1;
    wantedProbe=probeId;
    target=probeId==='free-point'?{x,y}:null;
    const result=await action('move',{sessionId:current.id,x,y});
    if(!open||mode!=='mine'||version!==token)return;
    if(!result)wantedProbe='';
    else if(probeId==='free-point')wantedProbe=result.mining?.active?.probe?.id||'';
    target=null;tick();
  }
  function stopTravel(){
    if(travelFrame!=null)root.cancelAnimationFrame?.(travelFrame);
    travelFrame=null;
  }
  // Ticks still decide dig/finish at server times. Only interpolate the
  // current travel segment between them, never issue requests from a frame.
  function drawTravel(robot,p,time){
    const ratio=p.arrivalAt<=p.movedAt?1:Math.max(0,Math.min(1,(time-p.movedAt)/(p.arrivalAt-p.movedAt)));
    robot.style.left=(p.fromX+(p.x-p.fromX)*ratio-35)+'px';
    robot.style.top=(p.fromY+(p.y-p.fromY)*ratio-80)+'px';
    if(ratio<1&&travelFrame==null&&root.requestAnimationFrame&&!root.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
      travelFrame=root.requestAnimationFrame(()=>{
        travelFrame=null;
        if(open&&mode==='mine'&&robot.isConnected&&state?.active?.position===p)drawTravel(robot,p,serverTime());
      });
    }
  }
  function tickDisplay(){
    if(!open||preparing||mode!=='mine'||!state?.active||!panel)return;
    const session=state.active,position=session.position,time=serverTime(),robot=panel.querySelector('.mining-robot');
    if(robot){drawTravel(robot,position,time);updateDigSprite(robot.querySelector('.mining-robot-sprite'),session,time);}
    const marker=panel.querySelector('.mining-target');
    if(marker){
      const goal=target||(wantedProbe&&session.probe.id===wantedProbe?session.probe:null);
      marker.hidden=!goal||!!session.dig||session.status!=='active'||!!outcome;
      if(!marker.hidden){marker.style.left=goal.x+'px';marker.style.top=goal.y+'px';}
    }
    const clock=panel.querySelector('.mining-clock');
    if(clock){
      const timed=session.sessionMode==='timed-round';
      if(timed||session.sessionMode==='energy-manual'){
        const start=timed?session.startedAt:session.dig?.startedAt,end=timed?session.expiresAt:session.dig?.readyAt;
        const progress=end>start?Math.max(0,Math.min(1,(time-start)/(end-start))):0;
        const hand=clock.querySelector('.mining-clock-hand');
        if(hand)hand.style.transform='rotate('+Math.round(progress*360)+'deg)';
        clock.setAttribute('aria-label',timed?'这一轮采矿剩余 '+Math.max(0,Math.ceil((session.expiresAt-time)/1000))+'秒':session.dig?'单次开采进度 '+Math.round(progress*100)+'%':'等待选择矿点');
      }else clock.textContent=String(Math.max(0,Math.ceil((session.expiresAt-time)/1000)));
    }
    if(Number.isFinite(session.expiresAt)&&time>=session.expiresAt&&session.status==='active'&&!session.dig){target=null;wantedProbe='';state={...state,active:{...session,status:'expired'}};signature='';render();}
  }
  async function tick(){
    tickDisplay();if(!open||preparing||mode!=='mine'||busy||autoTask||outcome)return;const session=state?.active;if(!session)return;
    if(session.dig&&serverTime()>=session.dig.readyAt+40&&blockedDig!==session.dig.id){settling=true;const digId=session.dig.id,task=(async()=>{const r=await action('finish',{sessionId:session.id,digId});if(autoTask!==task)return;settling=false;if(r?.outcome){outcome=r.outcome;wantedProbe='';signature='';render();sound('2.mp3');}else blockedDig=digId;})().finally(()=>{if(autoTask===task)autoTask=null;});autoTask=task;await task;return;}
    if(wantedProbe&&wantedProbe===session.probe.id&&session.status==='active'&&serverTime()>=session.position.arrivalAt+40){wantedProbe='';const task=(async()=>{const r=await action('dig',{sessionId:session.id,probeId:session.probe.id});if(autoTask===task&&r)sound('1.mp3');})().finally(()=>{if(autoTask===task)autoTask=null;});autoTask=task;await task;}
  }
  function stage(id,delta){if(busy||saleAck)return;const max=Math.min(99,quantity(id)),count=Math.max(0,Math.min(max,(selection.get(id)||0)+delta));if(count)selection.set(id,count);else selection.delete(id);preview=id;pendingSale=null;signature='';render();}
  function quantityLimit(){if(!picker)return 0;return picker.remove?(selection.get(picker.id)||0):Math.max(0,Math.min(99-(selection.get(picker.id)||0),quantity(picker.id)-(selection.get(picker.id)||0)));}
  function chooseQuantity(id,remove=false){if(busy||saleAck||picker||mode!=='bank'||!open)return;picker={id,remove,count:1};if(!quantityLimit()){picker=null;return;}preview=id;signature='';render();panel.querySelector('.mining-quantity-number')?.focus();}
  function closeQuantity(){picker=null;signature='';render();}
  function setQuantity(value){if(!picker)return;const parsed=Number(value);if(!Number.isFinite(parsed))return;picker.count=Math.max(1,Math.min(quantityLimit(),Math.floor(parsed)));for(const input of panel.querySelectorAll('input')){if(input.className==='mining-quantity-number'||input.className==='mining-quantity-slider')input.value=String(picker.count);}}
  function confirmQuantity(){if(!picker||busy)return;const chosen=picker,count=Math.min(quantityLimit(),Math.max(1,Math.floor(chosen.count)));picker=null;if(count>0)stage(chosen.id,chosen.remove?-count:count);else{signature='';render();}}
  function renderQuantity(){
    if(!picker)return;const max=quantityLimit(),row=mineral(picker.id);if(!row||max<1){picker=null;return;}picker.count=Math.min(max,picker.count);
    const shade=make('div','mining-quantity-shade'),dialog=make('section','mining-quantity-dialog');dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label',(picker.remove?'移回':'选择')+row.name+'数量');dialog.dataset.facet=String(!!row.inlay);dialog.append(icon(row,'mining-quantity-image'));
    const number=make('input','mining-quantity-number');number.type='number';number.min='1';number.max=String(max);number.step='1';number.value=String(picker.count);number.setAttribute('aria-label','矿石数量');number.addEventListener('input',()=>setQuantity(number.value));number.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();confirmQuantity();}});
    const slider=make('input','mining-quantity-slider');slider.type='range';slider.min='1';slider.max=String(max);slider.step='1';slider.value=String(picker.count);slider.setAttribute('aria-label','调整矿石数量');slider.addEventListener('input',()=>setQuantity(slider.value));
    const minus=button('mining-quantity-minus','减少矿石数量',()=>setQuantity(picker.count-1));minus.textContent='−';const plus=button('mining-quantity-plus','增加矿石数量',()=>setQuantity(picker.count+1));plus.textContent='+';const confirm=button('mining-quantity-confirm','确定矿石数量',confirmQuantity);confirm.textContent='确 定';const close=button('mining-quantity-close','取消矿石选择',closeQuantity);close.textContent='×';dialog.append(number,minus,slider,plus,confirm,close);shade.append(dialog);panel.append(shade);
  }
  async function sell(){
    if(busy||saleAck||picker||(!pendingSale&&!selection.size))return;
    if(!pendingSale){const items=Object.freeze([...selection].map(([itemId,quantity])=>Object.freeze({itemId,quantity})));pendingSale=Object.freeze({account:own(),epoch:identityEpoch,body:Object.freeze({items,requestId:root.crypto.randomUUID()})});}
    const submitted=pendingSale,context={account:own(),room:scope(),epoch:identityEpoch,version:version+1},r=await write('/api/mining/recycle',submitted.body);
    if(!r||pendingSale!==submitted||!saleContext(context))return;
    if(typeof r.sale?.receiptId!=='string'||!r.sale.receiptId.trim()||!Number.isSafeInteger(r.sale.coins)||r.sale.coins<0){notify('出售回执还未确认，请重试核对',true);return;}
    // The receipt settles this immutable request. Keep its minerals visible,
    // and use receipt coins for both the background total and the message.
    const ack={...context,items:submitted.body.items,coins:r.sale.coins,receiptId:r.sale.receiptId,mark:'mining-sale-ack-'+(++saleAckSerial),modal:null};
    pendingSale=null;saleAck=ack;notice='';noticeError=false;signature='';render();
    const knowing=root.swal({text:'成功出售矿石，恭喜你获得'+ack.coins+'盒币。',buttons:'知道了',className:ack.mark,closeOnClickOutside:false,closeOnEsc:false});
    ack.modal=document.querySelector('.swal-modal');const confirm=ack.modal?.querySelector('.swal-button--confirm');
    const current=()=>saleAck===ack&&saleContext(ack)&&ownsSaleModal(ack);
    confirm?.addEventListener('pointerenter',()=>{if(current()){confirm.style.backgroundColor='#f2a21c';confirm.style.color='#fff';}});confirm?.addEventListener('pointerleave',()=>{if(current()){confirm.style.backgroundColor='';confirm.style.color='';}});
    Promise.resolve(knowing).then(value=>{if(value!==true||saleAck!==ack||!saleContext(ack)||!ownsSaleModal(ack))return;saleAck=null;selection.clear();hide();});
  }
  function renderBank(){
    panel.append(make('h2','mining-bank-title','矿石回收区'),make('h2','mining-bank-own-title','我的矿石'));
    const close=button('mining-bank-close','关闭矿石回收区',quit);
    close.disabled=busy;panel.append(close);
    // Keep the real focus/click target in the DOM. Pointer entry used to
    // rebuild the entire bank including that target, losing taps on Safari.
    const previewBox=make('div','mining-bank-preview'),previewName=make('p','mining-bank-preview-name');
    function display(row){
      previewBox.replaceChildren();previewBox.dataset.facet=String(!!row?.inlay);
      if(row)previewBox.append(icon(row,'mining-bank-preview-image'));
      previewName.textContent=row?.name||'选择矿石';
      previewName.dataset.empty=String(!row);
    }
    function previewOn(slot,row){
      const show=()=>{
        if(!row||!slot.isConnected||busy||saleAck||picker||preview===row.id)return;
        preview=row.id;display(row);
      };
      slot.addEventListener('pointerenter',show);
      slot.addEventListener('focus',show);
    }
    const staged=make('div','mining-bank-staged'),owned=make('div','mining-bank-owned');
    const shown=saleAck?new Map(saleAck.items.map(row=>[row.itemId,row.quantity])):selection;
    display(mineral(preview)||mineral([...shown.keys()].at(-1)));
    for(const [index,id] of ORDER.entries()){
      const count=shown.get(id)||0,row=count?mineral(id):null;
      const slot=button('mining-stone-slot',row?'移回'+row.name:'空回收槽 '+(index+1),()=>{if(row)chooseQuantity(row.id,true);});
      slot.dataset.itemId=id;
      if(id==='old-honey-amber')Object.assign(slot.style,{position:'absolute',left:'-84.68px',top:'46.38px',width:'74.21px',height:'70.88px',zIndex:'1'});
      slot.disabled=busy||!!saleAck||!row;
      if(row){slot.dataset.facet=String(!!row.inlay);slot.append(icon(row),make('span','mining-stone-count',count));previewOn(slot,row);}
      staged.append(slot);
    }
    for(const id of ORDER){
      const row=mineral(id);if(!row)continue;
      // Once acknowledged, held comes from the post-sale inventory. The
      // upper tray is the receipt, not another reservation against it.
      const held=quantity(id),reserved=saleAck?0:selection.get(id)||0,remaining=Math.max(0,held-reserved);
      const cell=make('div','mining-owned-cell'),slot=button('mining-stone-slot','选择'+row.name+'，剩余'+remaining+'颗',()=>chooseQuantity(id));
      slot.dataset.itemId=id;
      slot.disabled=busy||!!saleAck||remaining<=0||reserved>=99;
      slot.dataset.owned=String(held>0);
      if(id==='old-honey-amber')Object.assign(cell.style,{position:'absolute',left:'-89.92px',top:'48.13px',width:'78.57px',height:'85px',zIndex:'1'});
      previewOn(slot,row);
      slot.append(icon(row),make('span','mining-stone-count',held));
      cell.append(slot,make('span','mining-stone-price',row.price+' 盒币'));owned.append(cell);
    }
    panel.append(staged,owned,previewBox,previewName);
    const sale=button('mining-bank-sell','出售所选矿石',sell);
    sale.textContent=pendingSale?'确认结果':'出 售';sale.dataset.pending=String(!!pendingSale);
    sale.disabled=busy||!!saleAck||(!pendingSale&&!selection.size);
    const reset=button('mining-bank-reset','重选矿石',()=>{
      if(busy||saleAck)return;
      selection.clear();pendingSale=null;preview='';notice='';noticeError=false;signature='';render();
    });
    reset.textContent='重 选';reset.disabled=sale.disabled;
    const value=make('p','mining-bank-total',total());value.dataset.empty=String(!saleAck&&!selection.size&&!pendingSale);
    panel.append(sale,reset,value,make('span','mining-bank-wallet','盒币：'+profile.coins));
    renderQuantity();
  }
  async function init(options={}){profile=options.profile||root.BoxAPI?.getProfile?.()||profile;
    if(!initialized){initialized=true;gemSignature=gems(profile);observedScope=scope();root.addEventListener('box:profile',event=>{if(!event.detail?.account)return;const current=root.BoxAPI?.getProfile?.()||event.detail,accountChanged=profile.account&&profile.account!==current.account;if(accountChanged){identityEpoch++;hide();state=null;stateScope='';selection.clear();pendingSale=null;}profile=current;dreamReminder();const room=scope();if(room!==observedScope){observedScope=room;hide();state=null;stateScope='';selection.clear();}const changed=gemSignature!==gems(profile);gemSignature=gems(profile);if(open){signature='';render();if(changed&&!adopting){if(busy)refreshDeferred=true;else if(mode==='bank')refresh();}}});root.addEventListener('box:logout',()=>{dreamLoggedOut=true;dreamVisit='';identityEpoch++;hide();state=null;stateScope='';profile={};selection.clear();pendingSale=null;});root.addEventListener('box:scenechanged',()=>{observedScope=scope();hide();dreamReminder();});root.addEventListener('pagehide',()=>{dreamHidden=true;hide();});root.addEventListener('pageshow',()=>{dreamHidden=false;dreamReminder();});}dreamReminder();if(mode!=='notice')await loadCatalog();return catalog;
  }
  function handleHotspot(id){if(['digMine','digMine2','digMine3'].includes(id)){show('mine');return true;}if(id==='miningInstruction'){show('notice');return true;}if(['sellMine','bankSone','openStone'].includes(id)){show('bank');return true;}return false;}
  root.BoxMining={init,handleHotspot,openMine:()=>show('mine'),openBank:()=>show('bank'),showInstructions:()=>show('notice'),close:quit,refresh,get visible(){return open;}};
})(window);
