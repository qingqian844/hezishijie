/* Original target directory; combat numbers and timing are local reconstruction.
 * The client renders Cookie-owned Kunta snapshots. It never settles a battle. */
(function(root){
  'use strict';
  const BOX_CRYSTAL_COINS_PER_CRYSTAL=1000;
  const host=root.parent!==root?root.parent:root,app=document.getElementById('tower-app');
  const ids=new Map([[1000,{level:2,elementId:'treeM1',name:'小树怪'}],[1001,{level:4,elementId:'treeM2',name:'小树怪'}],[1002,{level:6,elementId:'treeM3',name:'小树怪'}],[1003,{level:8,elementId:'treeM4',name:'小树怪'}],[1004,{level:10,elementId:'towerBoss1',name:'护目战神'}]]);
  const arenas={classroom:'classroom',citygate:'fortress',palace:'temple',undersea:'underwater'},listeners=[];
  const query=new URLSearchParams(root.location.search),param=query.get('target');
  let targetId=query.getAll('target').length===1&&/^100[0-4]$/.test(param||'')?Number(param):null,opened=true,actor='',server=0,generation=0,serial=0,acceptedSerial=0,hintedRevision=-1,state=null,catalog=null,person=null,busy=false,retryBody=null,notice='',failed=false,view='prepare',selectedItem=null,slot=null,dialog='',auto=false,closing=false,wake=0,clockAt=0,clockTick=0,countdown=0,arena=null,motionBusy=false,motionEpoch=0,resultReady=true,shownHp=null,skipQuote=null;
  const profile=()=>host.BoxAPI?.getProfile?.()||root.BoxAPI?.getProfile?.();
  const request=(path,options={})=>(host.BoxAPI||root.BoxAPI).request(path,{...options,adoptProfile:false});
  const same=()=>opened&&String(profile()?.account||'')===actor&&profile()?.server===server&&profile()?.scene==='tower1F'&&!profile()?.visitOwner&&!profile()?.visitTeamId;
  const stale=()=>hintedRevision>(state?.revision??-1),time=()=>clockAt+Math.max(0,performance.now()-clockTick);
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);return e;};
  function listen(target,type,fn){target.addEventListener(type,fn);listeners.push(()=>target.removeEventListener(type,fn));}
  function uuid(){if(root.crypto?.randomUUID)return root.crypto.randomUUID();if(root.crypto?.getRandomValues){const b=new Uint8Array(16);root.crypto.getRandomValues(b);b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=Array.from(b,n=>n.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);}throw Error('无法生成安全操作编号，请通过 HTTPS 打开游戏');}
  function button(text,fn,cls='tw-button',disabled=false,allowBusy=false){const b=node('button',cls,text),token=generation;b.type='button';b.disabled=disabled||busy&&!allowBusy;b.addEventListener('click',()=>{if(token===generation&&same()&&!b.disabled&&app.contains(b))fn();});return b;}
  function cancelMotion(){motionEpoch++;arena?.motion?.cancel();motionBusy=false;resultReady=true;shownHp=null;}
  function destroyArena(){closeSkipQuote();cancelMotion();arena?.motion?.destroy();arena=null;}
  function stop(){opened=false;generation++;clearTimeout(wake);wake=0;destroyArena();crystals()?.close?.();auto=false;busy=false;state=null;retryBody=null;listeners.splice(0).forEach(off=>off());app.replaceChildren();}
  function validTarget(t){const source=ids.get(t?.targetId);return !!source&&t.receiverId===t.targetId&&t.level===source.level&&t.elementId===source.elementId&&t.name===source.name&&t.floor===1&&t.scene==='tower1F'&&t.fightType===0&&t.yinweiBagType===2&&Object.hasOwn(arenas,t.arena)&&t.combat&&Number.isSafeInteger(t.combat.maxHp)&&t.combat.maxHp>0;}
  function validLoadout(loadout,rows){const allowed=item=>item===null||!!(item&&typeof item.instanceId==='string'&&rows.some(row=>row.instanceId===item.instanceId&&row.itemId===item.itemId));return !!loadout&&Array.isArray(loadout.auxiliary)&&loadout.auxiliary.length===12&&allowed(loadout.weapon)&&allowed(loadout.talisman)&&loadout.auxiliary.every(allowed);}
  function validOwn(k){if(!Array.isArray(k.bag)||k.bag.some(item=>!item||typeof item.instanceId!=='string'||!item.instanceId||typeof item.itemId!=='string'||typeof item.name!=='string'||!Number.isSafeInteger(item.levelReq))||new Set(k.bag.map(item=>item.instanceId)).size!==k.bag.length||!validLoadout(k.loadout,k.bag))return false;return k.combat&&k.combat.level===k.level&&k.combat.maxHp===k.stamina&&k.combat.stats&&['stamina','strength','agility'].every(key=>k.combat.stats.total?.[key]===k.stats.total[key]);}
  // The original zero-reward receipts remain readable. New payouts must match
  // both the private ledger entry and the combat terms frozen by the server.
  function validReceipt(b,owned){
    const r=b.receipt,g=b.growth,empty=items=>Array.isArray(items)&&!items.length;
    if(b.status==='active')return !r&&!g;
    if(!r||r.id!=='kunta-tower:'+b.id||r.battleId!==b.id||r.kind!=='kuntaTower'||r.floor!==1||r.returnScene!=='tower1F'||
      r.targetId!==b.target.targetId||r.outcome!==b.status||r.qualified!==b.qualified||r.rulesVersion!==b.rulesVersion||!empty(r.itemsGranted))return false;
    const zero=r.xpAdded===0&&r.worldCoins===0&&r.economicReward===null&&!r.bandsAdded&&!r.ordersAdded&&!r.promotion;
    if(r.prize===undefined)return zero&&(!g||!g.prize&&g.xpAdded===0&&g.worldCoins===0&&empty(g.itemsGranted));
    if(b.rules?.growth?.version!==1||!g||g.kind!=='kuntaTowerSettlement'||g.receiptId!==r.id||b.receiptId!==r.id||!empty(g.itemsGranted)||
      ['battleId','targetId','floor','outcome','qualified','rulesVersion','prize','xpAdded','worldCoins'].some(key=>r[key]!==g[key])||
      r.bandsAdded!==(g.bandsAdded??0)||r.ordersAdded!==(g.ordersAdded??0))return false;
    if(r.prize!=='awarded')return zero&&g.economicReward===null&&!g.promotion&&['daily-claimed','needs-attack','unfinished'].includes(r.prize);
    const terms=b.target.prizes?.[b.status],offer=catalog?.targets.find(t=>t.targetId===r.targetId)?.prizes?.[b.status];
    if(!terms||!offer||!Number.isSafeInteger(b.attacks)||b.attacks<1||!['won','lost'].includes(b.status)||
      (b.status==='won'?!b.qualified||b.enemyHp!==0:b.qualified||b.playerHp!==0||b.enemyHp<=0)||
      ['xp','coins','orders','bands'].some(k=>!Number.isSafeInteger(terms[k])||terms[k]<0||terms[k]!==offer[k])||
      !Number.isSafeInteger(r.xpAdded)||r.xpAdded<0||r.xpAdded>terms.xp||r.xpAdded<terms.xp&&owned.level!==31||
      r.worldCoins!==terms.coins||r.worldCoins!==r.economicReward?.coins||r.worldCoins!==g.economicReward?.coins||
      r.bandsAdded!==terms.bands||r.ordersAdded!==terms.orders)return false;
    const p=r.promotion;
    if(!p)return !g.promotion;
    const {from,to}=p;
    if(!r.xpAdded||!from||!to||from.level!==b.combat.level||to.level<=from.level||to.level>owned.level)return false;
    for(const key of ['level','stamina','strength','agility']){
      if(!Number.isSafeInteger(from[key])||!Number.isSafeInteger(to[key])||
         from[key]!==g.promotion?.from?.[key]||to[key]!==g.promotion?.to?.[key]||
         key!=='level'&&from[key]!==b.combat.stats.total[key])return false;
    }
    const gain=step=>Math.floor((to.level-1)/step)-Math.floor((from.level-1)/step);
    return to.stamina===from.stamina+4*(to.level-from.level)&&to.strength===from.strength+gain(2)&&to.agility===from.agility+gain(3);
  }
  function validBattle(b,owned){
    if(!b)return true;if(!validTarget(b.target)||b.kind!=='kuntaTower'||b.mode!=='tower'||b.server!==server||b.scene!=='tower1F'||b.returnScene!=='tower1F'||b.floor!==1||typeof b.id!=='string'||!b.id||!['active','won','lost','expired','abandoned','scope-left'].includes(b.status))return false;
    for(const key of ['turn','playerHp','playerMaxHp','enemyHp','enemyMaxHp','nextTurnAt','expiresAt'])if(!Number.isSafeInteger(b[key])||b[key]<0)return false;
    if(b.playerMaxHp<=0||b.enemyMaxHp!==b.target.combat.maxHp||b.playerHp>b.playerMaxHp||b.enemyHp>b.enemyMaxHp)return false;
    if(!b.combat||b.combat.maxHp!==b.playerMaxHp||!Number.isSafeInteger(b.combat.level)||b.combat.level<1||b.combat.level>31||!b.combat.stats||!['stamina','strength','agility'].every(key=>Number.isSafeInteger(b.combat.stats.total?.[key])&&b.combat.stats.total[key]>=0)||!validLoadout(b.ownedLoadout,owned.bag))return false;
    return validReceipt(b,owned);
  }
  function adopt(data){if(!same()||!data||!Number.isFinite(data.serverTime))throw Error('场景或服务器资料无法核对');const next=data.kunta;if(next!==null&&(!root.BoxKuntaCard.validate(next)||String(next.account)!==actor||!validOwn(next)||!validBattle(next.tower,next)))throw Error('塔战资料不属于当前账号或目标');if((next?.revision??-1)<hintedRevision||state&&(!next||next.revision<state.revision))return false;state=next;clockAt=data.serverTime;clockTick=performance.now();syncSkipQuote();return true;}
  const target=()=>catalog?.targets.find(t=>t.targetId===targetId)||null;
  const battle=()=>state?.tower?.target?.targetId===targetId?state.tower:null;
  const crystals=()=>host.BoxCrystals||root.BoxCrystals;
  function quoteMatches(scope){const b=battle();return same()&&view==='battle'&&scope.account===actor&&scope.server===server&&scope.scene===profile()?.scene&&scope.generation===generation&&scope.targetId===targetId&&b?.status==='active'&&scope.battleId===b.id&&scope.targetId===b.target.targetId;}
  function closeSkipQuote(restoreFocus=false){if(!skipQuote)return false;const quote=skipQuote;skipQuote=null;quote.mask.remove();if(restoreFocus&&quoteMatches(quote.scope)){render();const entry=app.querySelector('.tw-skip-entry');if(!entry?.disabled)entry?.focus?.();}return true;}
  function paintSkipQuote(){
    const q=skipQuote;if(!q||!quoteMatches(q.scope))return;const w=crystals()?.snapshot,ready=crystals()?.status==='ready'&&w&&Number.isSafeInteger(w.balance)&&w.balance>=0,b=battle();
    q.balance.textContent=ready?'需要2盒晶，当前 '+w.balance+' 盒晶'+(w.balance<2?'，还差 '+(2-w.balance)+' 盒晶':''):'盒晶余额暂不可用';
    q.note.textContent=q.paying?'正在确认跳过，请稍候…':q.waiting?'等待本回合确认后报价':q.error||'普通自动攻击完成剩余战斗，按正常胜负结算';
    q.pay.disabled=q.paying||q.waiting||busy||!!retryBody||stale()||!ready||w.balance<2||b.expiresAt<=time();
    q.cancel.disabled=q.paying;q.cancel.textContent=ready&&w.balance<2?'知道了':'下次再说';q.exchange.hidden=!ready||w.balance>=2;q.exchange.disabled=q.paying||typeof crystals()?.open!=='function';q.read.hidden=!!ready;q.read.disabled=q.paying||q.reading;
    if(b.expiresAt<=time()){q.pay.disabled=true;q.note.textContent='本场战斗已到期，请取消后重新读取。';}
  }
  function syncSkipQuote(){
    const q=skipQuote;if(!q)return;if(!quoteMatches(q.scope)){closeSkipQuote();return;}
    const b=battle();if(q.waiting&&!busy){q.scope.turn=b.turn;q.scope.revision=state.revision;q.waiting=false;}
    if(!q.waiting&&!q.paying&&(q.scope.turn!==b.turn||q.scope.revision!==state.revision)){closeSkipQuote();return;}paintSkipQuote();
  }
  async function readSkipWallet(){const q=skipQuote;if(!q||q.reading)return;q.reading=true;paintSkipQuote();try{await crystals()?.refresh?.({isCurrent:()=>same()&&skipQuote===q});}catch(error){if(skipQuote===q)q.error=error.message||'盒晶余额暂不可用';}finally{if(skipQuote===q){q.reading=false;paintSkipQuote();}}}
  function openSkipQuote(){
    const b=battle();if(skipQuote||!same()||view!=='battle'||b?.status!=='active'||!arena||retryBody||stale()||failed||countdown||document.hidden)return false;
    auto=false;countdown=0;clearTimeout(wake);wake=0;
    const scope={account:actor,server,scene:profile().scene,generation,battleId:b.id,targetId:b.target.targetId,turn:b.turn,revision:state.revision},mask=node('div','tw-skip-mask'),p=node('section','tw-skip-dialog'),art=node('img','tw-skip-notebook'),title=node('p','tw-skip-title','使用2盒晶跳过战斗'),note=node('p','tw-skip-boundary'),balance=node('p','tw-skip-balance');
    p.setAttribute('role','dialog');p.setAttribute('aria-modal','true');p.setAttribute('aria-labelledby','tower-skip-title');p.setAttribute('aria-describedby','tower-skip-boundary');p.dataset.battleId=b.id;p.dataset.targetId=String(b.target.targetId);title.id='tower-skip-title';note.id='tower-skip-boundary';art.src='assets/episode2/skip-notebook-v1.png';art.alt='';balance.setAttribute('aria-live','polite');
    const pay=node('button','tw-skip-pay','使用盒晶'),cancel=node('button','tw-skip-cancel','下次再说'),exchange=node('button','tw-skip-exchange','兑换盒晶'),read=node('button','tw-skip-read','重新读取余额');for(const button of [pay,cancel,exchange,read])button.type='button';
    pay.addEventListener('click',()=>{if(skipQuote?.mask===mask&&app.contains(mask)&&!pay.disabled)paySkip();});cancel.addEventListener('click',()=>{if(skipQuote?.mask===mask&&app.contains(mask)&&!cancel.disabled){closeSkipQuote(true);}});exchange.addEventListener('click',()=>{if(skipQuote?.mask===mask&&!exchange.disabled)crystals()?.open?.({onClose:()=>{if(skipQuote?.mask===mask)readSkipWallet();}});});read.addEventListener('click',()=>{if(skipQuote?.mask===mask&&!read.disabled)readSkipWallet();});
    p.append(art,title,balance,pay,cancel,exchange,read,note);mask.append(p);arena.stage.append(mask);skipQuote={scope,mask,cancel,pay,exchange,read,note,balance,waiting:busy,paying:false,reading:false,error:''};paintSkipQuote();readSkipWallet();cancel.focus?.();render();return true;
  }
  function paymentValid(data,body){const p=data?.skipPayment,r=p?.receipt,w=data?.boxCrystals;return p?.strategy==='attack'&&Number.isSafeInteger(p.turnsSimulated)&&p.turnsSimulated>0&&r&&typeof r.id==='string'&&r.id&&r.kind==='spend'&&r.sourceKind==='kuntaTowerSkip'&&r.sourceId===body.battleId&&r.amount===2&&typeof r.requestId==='string'&&r.requestId&&(data.replayed||r.requestId===body.requestId)&&Number.isSafeInteger(r.balanceBefore)&&r.balanceBefore>=2&&r.balanceAfter===r.balanceBefore-2&&Number.isSafeInteger(r.walletRevision)&&r.walletRevision>0&&Number.isSafeInteger(r.createdAt)&&r.createdAt>=0&&w&&Number.isSafeInteger(w.balance)&&w.balance>=0&&Number.isSafeInteger(w.revision)&&w.revision>=r.walletRevision&&(w.revision!==r.walletRevision||w.balance===r.balanceAfter)&&w.rules?.initialBalance===0&&w.rules?.coinsPerCrystal===BOX_CRYSTAL_COINS_PER_CRYSTAL&&w.rules?.towerSkipCost===2&&w.rules?.singlePlayerOnly===true;}
  function paySkip(){const q=skipQuote,b=battle();if(!q||q.pay.disabled||!quoteMatches(q.scope)||busy||retryBody||q.scope.turn!==b.turn||q.scope.revision!==state.revision)return;try{const body={action:'skipTower',requestId:uuid(),battleId:b.id,targetId:b.target.targetId,turn:b.turn,expectedRevision:state.revision};q.paying=true;auto=false;clearTimeout(wake);wake=0;cancelMotion();action(body);}catch(error){q.error=error.message;paintSkipQuote();}}
  function notifyMission(data){const hint=data?.yinweiMissionsUpdated,b=battle();if(!same()||!hint||String(hint.account)!==actor||!Number.isSafeInteger(hint.revision)||hint.revision<0||b?.status!=='won'||b.qualified!==true||b.target.targetId!==1000||b.target.level!==2||b.receipt?.kind!=='kuntaTower'||b.receipt.outcome!=='won'||b.receipt.qualified!==true)return;host.postMessage({type:'box-world:yinwei-missions-updated',account:actor,revision:hint.revision},root.location.origin);}
  async function refresh(){
    closeSkipQuote();if(!same()||busy||retryBody)return false;cancelMotion();const token=generation;busy=true;render();
    try{for(let attempt=0;attempt<2;attempt++){const order=++serial;try{const data=await request('/api/kunta');if(token!==generation||!same()||order<acceptedSerial)return false;adopt(data);acceptedSerial=order;if(!stale()){failed=false;notice='';return true;}notice='昆塔资料正在同步，请重新读取';failed=true;}catch(error){if(token!==generation||!same())return false;notice=error.message||'读取失败';failed=true;if(!stale())return false;}}return false;}
    finally{if(token===generation&&same()){busy=false;render();}}
  }
  async function action(body){
    if(!same()||busy)return false;const token=generation,order=++serial,before=battle(),walletScope=crystals()?.capture?.();busy=true;notice='';render();
    try{const data=await request('/api/kunta/action',{method:'POST',body});if(token!==generation||!same())return false;if(body.action==='skipTower'){if(!paymentValid(data,body))throw Error('跳过付款回执无法核对，请重试原操作');const previousWallet=crystals()?.snapshot;if(previousWallet&&data.boxCrystals.revision===previousWallet.revision&&data.boxCrystals.balance!==previousWallet.balance)throw Error('付款余额版本无法核对，请重试原操作');const b=data.kunta?.tower;if((!data.replayed||b?.id===body.battleId)&&(!b||b.id!==body.battleId||b.target?.targetId!==body.targetId||!['won','lost'].includes(b.status)||JSON.stringify(b.skipPayment)!==JSON.stringify(data.skipPayment)))throw Error('跳过战斗结果无法核对，请重试原操作');}if(['startTower','towerTurn','abandonTower'].includes(body.action)&&(!data.kunta?.tower||data.kunta.tower.target?.targetId!==body.targetId||body.battleId&&data.kunta.tower.id!==body.battleId||body.action==='abandonTower'&&data.kunta.tower.status==='active'))throw Error('塔战回执目标无法核对，请重试刚才的操作');if(!adopt(data))throw Error('服务器资料正在同步，请重新读取');
      const p=data.profile;
      if(p&&String(p.account)===actor&&p.scene==='tower1F'&&p.server===server&&!p.visitOwner&&!p.visitTeamId&&Number.isSafeInteger(p.revision))host.BoxAPI?.adopt?.(p);
      if(token!==generation||!same())return false;
      if(data.boxCrystals&&crystals()?.accept)crystals().accept(data,walletScope);acceptedSerial=order;retryBody=null;failed=false;notice=data.message||'已保存';if(['towerTurn','skipTower'].includes(body.action))notifyMission(data);if(body.action==='skipTower'){closeSkipQuote();cancelMotion();}else animateAcceptedTurn(body,before,data);return true;}
    catch(error){if(token!==generation||!same())return false;cancelMotion();auto=false;notice=error.message||'操作暂未完成';retryBody=!error.status||error.status>=500?body:null;failed=true;if(body.action==='skipTower'&&error.code==='BOX_CRYSTAL_INSUFFICIENT'&&skipQuote){skipQuote.paying=false;skipQuote.error='需要2盒晶，当前余额不足。';failed=false;await readSkipWallet();}else closeSkipQuote();return false;}
    finally{if(token===generation&&same()){busy=false;if(!retryBody&&stale())refresh();else render();}}
  }
  function mutate(name,extra={}){if(!same()||busy||retryBody||stale())return Promise.resolve(false);try{return action({action:name,...extra,...(['startTower','equip','unequip'].includes(name)?{expectedRevision:state?.revision||0}:{}),requestId:uuid()});}catch(error){auto=false;notice=error.message;failed=true;render();return Promise.resolve(false);}}
  function blocked(){return !catalog||!target()||!state||busy||!!retryBody||stale()||failed||!!skipQuote;}
  async function start(){if(blocked()||state.busy)return;auto=false;const ok=await mutate('startTower',{targetId});if(!ok||!same()){view='prepare';render();return;}view='battle';if(battle()?.status==='active'){auto=true;countdown=3;}render();}
  function turn(move){const b=battle();if(!b||b.status!=='active'||b.nextTurnAt>time()||blocked()||motionBusy)return Promise.resolve(false);return mutate('towerTurn',{battleId:b.id,targetId:b.target.targetId,turn:b.turn,move});}
  async function leave(){closeSkipQuote();if(busy||retryBody||closing)return;closing=true;auto=false;cancelMotion();const b=battle()||state?.tower;if(b?.status==='active'){const ok=await mutate('abandonTower',{battleId:b.id,targetId:b.target.targetId});if(!ok||!same()){closing=false;render();return;}}if(same()){host.postMessage({type:'box-world-close-game'},root.location.origin);stop();}}
  function figure(cls,isMe,owned){const e=node('div',cls),fighter=cls.includes('tw-fighter'),body=fighter?node('div','tw-pose'):e;if(fighter)e.append(node('span','tw-ground-shadow'),body);if(isMe){const c=node('canvas');c.width=165;c.height=205;body.append(c);root.BoxKuntaAppearance?.draw(c,state?.avatar||person?.kuntaAppearance);if(fighter&&owned?.weapon){const item=node('span','tw-held-equipment');item.setAttribute('aria-label',owned.weapon.name);item.dataset.instanceId=owned.weapon.instanceId;item.append(icon(owned.weapon));body.append(item);}}else{const img=node('img');img.alt=target()?.name||'';img.src=targetId===1004?'/legacy/map/npc/humu.png':'assets/episode2-battle-actors/tree-opponent-v1.png';body.append(img);}if(fighter){const tears=node('img','tw-defeat-tears');tears.alt='';tears.src='assets/episode2/defeat-tears-v1.png';body.append(tears);e.dataset.actorKind=isMe?'owned':targetId===1004?'humu':'tree';}return e;}
  function icon(item){return item?root.BoxKuntaCard.icon(item):node('span');}
  function equipped(slot){return typeof slot==='number'?state.loadout.auxiliary[slot]:state.loadout[slot];}
  let tab='talisman',page=0;
  function equipmentBar(){
    const strip=node('section','tw-bag'),tabs=node('nav','tw-inventory-tabs'),grid=node('div','tw-bag-items');
    strip.setAttribute('aria-label','本人昆塔装备');
    for(const [id,label] of [['talisman','法宝'],['weapon','武器'],['mask','面具'],['auxiliary','法具'],['material','材料']]){
      const b=button(label,()=>{tab=id;page=0;render();},'tw-category');
      b.setAttribute('aria-pressed',String(tab===id));tabs.append(b);
    }
    const materials=[['橡皮筋','bands'],['臭臭泥','mud']].filter(([,key])=>state.dojo?.[key]>0)
      .map(([name,key])=>({name,count:state.dojo[key],art:'assets/dojo-'+key+'.svg'}));
    const list=tab==='material'?materials:state.bag.filter(item=>item.type===tab);
    const maxPage=Math.max(0,Math.ceil(list.length/12)-1);page=Math.min(page,maxPage);
    for(const item of list.slice(page*12,page*12+12)){
      if(item.art){
        const cell=node('span','tw-material');cell.append(prizeIcon(item.name,item.art),node('b','',item.count));
        cell.title=item.name+' × '+item.count;grid.append(cell);continue;
      }
      const b=button('',()=>{selectedItem=item.instanceId;slot=null;dialog='bag';render();},'tw-bag-item',state.busy||blocked());
      const name=item.name+(item.equippedSlot!=null?' · 已装备':'');
      b.title=name;b.setAttribute('aria-label',name);b.append(icon(item));
      if(item.equippedSlot!=null)b.append(node('small','','✓'));
      grid.append(b);
    }
    strip.append(tabs,grid);
    if(maxPage)for(const [step,label] of [[-1,'上一页'],[1,'下一页']])
      strip.append(button(label,()=>{page+=step;render();},'tw-page '+(step<0?'previous':'next'),page+step<0||page+step>maxPage));
    app.append(strip);
  }
  function card(label,name,level,hp,attribute,stats,own=false){
    const box=node('div','tw-info '+label);
    box.append(node('h2','',name));
    const rows=node('div','tw-details');
    rows.append(node('span','','等级 Lv'+level),node('span','','体力 '+hp));
    if(attribute)rows.append(node('span','','属性 '+attribute));
    if(stats?.strength)rows.append(node('span','','力量 '+stats.strength));
    if(stats?.agility)rows.append(node('span','tw-agility','敏捷 '+stats.agility));
    if(!attribute)rows.append(node('span','tw-location','使命之塔一层'));
    box.append(rows);
    if(own&&state.dojo){
      const energy=node('p','tw-counts');
      for(const [label,value,art] of [['精力',state.dojo.energy,'dojo-energy.svg'],['密令',state.secretOrders,'reward-green-preview-v2.png']]){
        if(Number.isSafeInteger(value))energy.append(prizeIcon(label,'assets/'+art),node('b','',value));
      }
      box.append(energy);
    }
    return box;
  }
  function prepare(){
    const section=node('section','tw-prepare');section.setAttribute('aria-label','指定怪物备战');section.append(figure('tw-photo me',true),figure('tw-photo enemy',false));
    const t=target(),c=state.combat,me=card('me',person?.name||profile()?.name||'我的昆塔',state.level,c.maxHp,state.attribute||'普通',c.stats.total,true);
    const enemyCard=card('enemy',t.name,t.level,t.combat.maxHp,t.combat.attribute,t.combat);
    const today=state.towerPrizes?.filter(v=>v.targetId===targetId).map(v=>v.outcome==='won'?'胜':'负')||[];
    const note=today.length?'今日已领：'+today.join('、')+'。':'';
    section.append(me,enemyCard,button('战斗',start,'tw-button primary tw-start',blocked()||state.busy),
      node('p','tw-policy','精力 −5　·　至少攻击一次，每只塔怪每日胜、负各可领奖一次。'+note));
    for(const main of ['weapon','talisman']){const item=equipped(main),b=button('',()=>{slot=main;dialog='bag';selectedItem=null;render();},'tw-main-slot '+main,state.busy||blocked());b.setAttribute('aria-label',(main==='weapon'?'主武器':'主法宝')+'：'+(item?.name||'未装备'));b.append(icon(item));section.append(b);}
    const grid=node('div','tw-slots'),enemy=node('div','tw-slots enemy');for(let i=0;i<12;i++){const entry=state.slots[i],item=equipped(i),b=button('',()=>{slot=i;dialog='bag';selectedItem=null;render();},'tw-slot'+(!entry.unlocked?' locked':''),state.busy||blocked()||!entry.unlocked);b.setAttribute('aria-label','辅助装备 '+(i+1)+'：'+(entry.unlocked?(item?.name||'空'):'昆塔 Lv'+entry.unlockLevel+' 开放'));b.title=b.getAttribute('aria-label');b.append(icon(item));grid.append(b);enemy.append(node('span','tw-slot'));}section.append(grid,enemy);app.append(section);
    equipmentBar();
    const other=state.tower;if(other?.status==='active'&&other.target.targetId!==targetId){notice='正在与 '+other.target.name+' Lv'+other.target.level+' 战斗，结束后再挑战新目标';const footer=node('div','tw-footer');footer.append(button('继续当前战斗',()=>{targetId=other.target.targetId;view='battle';auto=false;dialog='';render();},'tw-button primary',!!retryBody||stale()));app.append(footer);}else if(battle()&&battle().status!=='active'){const footer=node('div','tw-footer');footer.append(button('查看上次结果',()=>{view='battle';render();},'tw-button',!!retryBody));app.append(footer);}
  }
  function panel(title,cls='',parent=app){const mask=node('div','tw-mask'),p=node('section','tw-panel '+cls);p.setAttribute('role','dialog');p.setAttribute('aria-modal','true');p.setAttribute('aria-label',title);p.append(node('h2','',title));mask.append(p);parent.append(mask);return p;}
  function bag(){const p=panel('昆塔背包'),allowed=state.bag.filter(item=>slot===null||(slot==='weapon'?item.type==='weapon':slot==='talisman'?item.type==='talisman':item.type==='auxiliary'));p.append(button('关闭',()=>{dialog='';render();},'tw-panel-close',!!retryBody));const grid=node('div','tw-bag-items');if(!selectedItem&&allowed[0])selectedItem=allowed[0].instanceId;for(const item of allowed){const b=button('',()=>{selectedItem=item.instanceId;render();},'tw-bag-item',!!retryBody);b.setAttribute('aria-pressed',String(item.instanceId===selectedItem));b.append(icon(item),node('span','',item.name));grid.append(b);}p.append(grid);const item=allowed.find(x=>x.instanceId===selectedItem),controls=node('div','tw-buttons');if(item){p.append(node('p','',item.name+' · Lv'+item.levelReq));if(item.equippedSlot!==null&&item.equippedSlot!==undefined)controls.append(button('卸下',()=>mutate('unequip',{slot:item.equippedSlot}),'tw-button',state.busy||blocked()));else{const slots=item.type==='weapon'?['weapon']:item.type==='talisman'?['talisman']:state.slots.filter(s=>s.unlocked).map(s=>s.index);for(const dest of slots){if(slot!==null&&slot!==dest)continue;controls.append(button(dest==='weapon'?'装备主武器':dest==='talisman'?'装备主法宝':'辅助位 '+(dest+1),()=>mutate('equip',{instanceId:item.instanceId,slot:dest}),'tw-button primary',state.busy||blocked()||state.level<item.levelReq));}}}else p.append(node('p','','背包里暂时没有这一类装备'));p.append(controls);}
  function ensureArena(b){
    const key=b.id+':'+b.target.targetId;if(arena?.key===key)return arena;destroyArena();app.replaceChildren();
    const stage=node('section','tw-combat-stage'),bg=node('img','tw-arena'),hud=node('div','tw-hud'),art=node('img','tw-hud-art'),live=node('div','tw-live');stage.setAttribute('aria-label','使命之塔战斗场');stage.dataset.battleId=b.id;
    bg.src='assets/episode2/arena-'+arenas[b.target.arena]+'-v1.png';bg.alt=({classroom:'教室',citygate:'城门',palace:'宫殿',undersea:'海底'})[b.target.arena];art.src='assets/episode2/battle-hud-v1.png';art.alt='';
    const portrait=figure('tw-portrait me',true),me=figure('tw-fighter me',true,b.ownedLoadout),enemy=figure('tw-fighter enemy',false);hud.append(portrait,figure('tw-portrait enemy',false),art,node('b','tw-vs','VS'));const stats={};
    for(const [side,name,max,lv] of [['me',person?.name||profile()?.name||'我的昆塔',b.playerMaxHp,b.combat.level],['enemy',b.target.name,b.enemyMaxHp,b.target.level]]){const row=node('div','tw-stats '+side),hpbar=node('div','tw-hp'),fill=node('i'),label=node('span');hpbar.append(fill,label);row.append(node('div','',name+'　Lv'+lv),hpbar);hud.append(row);stats[side]={fill,label,max};const slots=node('div','tw-hud-slots '+side);for(let i=0;i<6;i++){const cell=node('span');if(side==='me')cell.append(icon(i===0?b.ownedLoadout?.weapon:i===1?b.ownedLoadout?.talisman:b.ownedLoadout?.auxiliary?.[i-2]));slots.append(cell);}hud.append(slots);}
    stage.append(bg,hud,me,enemy,live);app.append(stage);arena={key,stage,live,me,enemy,stats,portrait,avatarStamp:JSON.stringify(state.avatar),entered:false,motion:null};
    arena.motion=root.BoxTowerMotion?.create({stage,actors:{me,enemy},paintDefeat(side,defeated){if(side==='me')root.BoxKuntaAppearance?.draw(me.querySelector('canvas'),defeated?{...state.avatar,eye:4,mouth:3,brow:2}:state.avatar);}});return arena;
  }
  function updateHud(b){if(!arena)return;const hp=shownHp||{me:b.playerHp,enemy:b.enemyHp};for(const side of ['me','enemy']){const row=arena.stats[side];row.fill.style.width=Math.max(0,Math.min(100,hp[side]/row.max*100))+'%';row.label.textContent=hp[side]+' / '+row.max;}const stamp=JSON.stringify(state.avatar);if(stamp!==arena.avatarStamp){arena.avatarStamp=stamp;root.BoxKuntaAppearance?.draw(arena.me.querySelector('canvas'),state.avatar);root.BoxKuntaAppearance?.draw(arena.portrait.querySelector('canvas'),state.avatar);}}
  function animateAcceptedTurn(body,before,data){
    const next=battle();if(body.action!=='towerTurn'||data.replayed||document.hidden||view!=='battle'||!arena?.motion||!before||before.status!=='active'||before.id!==next?.id||before.target.targetId!==next.target.targetId||body.turn!==before.turn||next.turn!==before.turn+1||!['active','won','lost'].includes(next.status))return;
    // Only differences between validated snapshots are displayed. Source move
    // selection is local choreography; absent server skill/crit fields stay absent.
    const plan={key:[actor,server,generation,next.id,next.target.targetId,next.turn,state.revision].join(':'),snapshot:next,move:body.move,enemyDamage:Math.max(0,before.enemyHp-next.enemyHp),playerDamage:Math.max(0,before.playerHp-next.playerHp),playerHeal:Math.max(0,next.playerHp-before.playerHp),counter:next.enemyHp>0,playerMove:body.move==='defend'?'guard':['punch','wheel','kick'][(next.turn-1)%3],enemyMove:['spin','leaf','charge'][(next.turn-1)%3]};
    const token=++motionEpoch;motionBusy=true;resultReady=false;shownHp={me:before.playerHp,enemy:before.enemyHp};
    const played=arena.motion.playTurn(plan,{onImpact(side){if(token!==motionEpoch||!same())return;shownHp[side]=side==='me'?next.playerHp:next.enemyHp;updateHud(next);},onDone(){if(token!==motionEpoch||!same())return;motionBusy=false;resultReady=true;shownHp=null;render();}});if(!played){motionBusy=false;resultReady=true;shownHp=null;}
  }
  const drops={
    xpAdded:['经验','assets/reward-exp-v2.png'],bandsAdded:['橡皮筋','assets/dojo-bands.svg'],
    worldCoins:['盒币','/legacy/UI/spirit-learning/coins-v1.png'],ordersAdded:['密令','assets/reward-green-preview-v2.png']
  };
  function prizeIcon(label,src){
    const img=node('img');img.src=src;img.title=label;img.alt=label;return img;
  }
  function outcome(stage,b){
    const r=b.receipt,awarded=r.prize==='awarded',won=b.status==='won';
    const p=panel(won?'战斗胜利':b.status==='lost'?'战斗失败':'本场战斗已结束','tw-result '+b.status+(awarded?' prize-board':''),stage.live);
    const controls=node('div','tw-buttons'),again=()=>{view='prepare';notice='';render();};
    if(awarded){
      const sheet=node('div','tw-prize-page'),rewards=node('div','tw-prizes');
      sheet.append(node('h3','','战斗获得：'),rewards);
      for(const [key,[label,src]]of Object.entries(drops)){
        if(!r[key])continue;
        const cell=node('span','tw-prize');cell.title=label+' +'+r[key];
        cell.append(prizeIcon(label,src),node('b','','+'+r[key]));rewards.append(cell);
      }
      sheet.append(button('知道了',leave,'tw-ok',!!retryBody));p.append(sheet);
      if(r.promotion){
        const stats=node('div','tw-prize-page tw-promoted');
        stats.append(node('h3','','升级了：'));
        for(const [key,label] of [['level','等级'],['stamina','体力'],['strength','力量'],['agility','敏捷']]){
          const row=node('p'),prefix=key==='level'?'Lv':'';
          row.append(node('span','',label+'：'),node('b','',prefix+r.promotion.from[key]),node('i','','➜'),node('b','',prefix+r.promotion.to[key]));stats.append(row);
        }
        p.append(stats);
      }
    }else{
      const reason={'daily-claimed':'今天已领过这只塔怪的同结果奖励','needs-attack':'需要使用武器攻击才可获得奖励',unfinished:'本次战斗未决出有效胜负'}[r.prize];
      p.append(node('p','tw-result-target',b.target.name+' Lv'+b.target.level));
      const rewards=node('div','tw-result-values');
      for(const [label,value]of [['经验','+0'],['物品','0'],['盒币','+0']]){
        const cell=node('p');cell.append(node('span','',label),node('b','',value));rewards.append(cell);
      }
      p.append(rewards,node('p','tw-result-contract',reason||'本场不发放经验、物品或盒币'),node('p','tw-result-saved','本场记录已由服务器保存'));
    }
    controls.append(button('再次备战',again,'tw-button primary',!!retryBody),button('返回塔层',leave,'tw-button',!!retryBody));p.append(controls);
  }
  function combat(){
    const b=battle();if(!b){view='prepare';destroyArena();app.replaceChildren();prepare();return;}const stage=ensureArena(b);updateHud(b);if(!motionBusy)stage.motion?.project(b);stage.live.replaceChildren();
    if(countdown&&!stage.entered){stage.entered=true;stage.motion?.enter();}
    const log=node('p','tw-battle-log',(b.log||[]).slice(-2).join('\n'));log.setAttribute('role','log');if(b.status==='active'||!resultReady)stage.live.append(log);
    if(b.status==='active'){
      const controls=node('div','tw-battle-controls');if(countdown){const counter=node('output','tw-countdown',countdown);counter.setAttribute('aria-live','polite');stage.live.append(counter);const token=generation;wake=setTimeout(()=>{wake=0;if(token===generation&&same()&&auto){countdown--;render();}},900);}
      const waiting=b.nextTurnAt>time(),disabled=blocked()||waiting||!!countdown||motionBusy;controls.append(button(auto||motionBusy?'暂停':'继续战斗',()=>{auto=!(auto||motionBusy);countdown=0;cancelMotion();render();},'tw-button primary',blocked()),button('武器攻击',()=>{auto=false;turn('attack');},'tw-button',disabled),button('格挡',()=>{auto=false;turn('defend');},'tw-button',disabled),button('凝神',()=>{auto=false;turn('focus');},'tw-button',disabled||b.focusUsed));stage.live.append(controls);
      stage.live.append(button('跳过',openSkipQuote,'tw-skip-entry',!catalog||!state||!!retryBody||stale()||failed||!!skipQuote||!!countdown,true));
      if(!countdown&&!blocked()&&!motionBusy){const token=generation;if(auto)wake=setTimeout(()=>{wake=0;if(token===generation&&same()&&auto)turn('attack');},Math.max(1200,b.nextTurnAt-time()+20));else if(waiting)wake=setTimeout(()=>{wake=0;if(token===generation&&same())render();},Math.max(20,b.nextTurnAt-time()+20));}
    }else{auto=false;countdown=0;if(resultReady)outcome(stage,b);}
  }
  function render(){
    clearTimeout(wake);wake=0;syncSkipQuote();if(!same())return;app.querySelector('.tw-shell')?.remove();if(view!=='battle'||!state||!target()){destroyArena();app.replaceChildren();}if(state&&target()){if(view==='battle')combat();else prepare();if(dialog==='bag')bag();}else {const empty=node('section','tw-empty');empty.append(node('h2','','使命之塔'),node('p','',!targetId?'没有选择有效的塔怪':state===null&&catalog?'请先成为隐卫并登记昆塔，再挑战塔怪':'正在读取备战资料'));app.append(empty);}
    const shell=node('div','tw-shell');app.append(shell);if(view!=='battle'){const heading=node('h1','tw-title','备战');heading.setAttribute('aria-label','使命之塔一层 · '+(target()?target().name+' Lv'+target().level+' 备战':''));shell.append(heading);}
    if(view!=='battle'||!battle()||battle().status==='active'||!resultReady)shell.append(button('返回塔层',leave,'tw-close',!!retryBody));const status=node('p','tw-status',view==='battle'&&!failed?'':notice);status.setAttribute('role','status');shell.append(status);
    if(retryBody){const footer=node('div','tw-footer');footer.append(button('重试刚才的操作',async()=>{const body=retryBody,ok=await action(body);if(ok&&same()&&body.action==='startTower'){view='battle';auto=false;render();}},'tw-button primary'));shell.append(footer);}else if(failed){const footer=node('div','tw-footer');footer.append(button('重新读取',refresh,'tw-button'));shell.append(footer);}
  }
  async function boot(){
    try{if(!profile()?.account)await root.BoxAPI.requireSession();const p=profile();actor=String(p.account);server=p.server;if(!same()){notice='请在使命之塔一层选择怪物';failed=true;app.append(node('p','tw-empty',notice));return;}render();if(!targetId)return;const token=generation,results=await Promise.allSettled([request('/api/players/'+encodeURIComponent(actor)+'/public'),request('/api/kunta/catalog')]);if(token!==generation||!same())return;if(results[0].status==='fulfilled'&&String(results[0].value.user?.account)===actor)person=results[0].value.user;const c=results[1].status==='fulfilled'?results[1].value.tower:null;if(!c||!Array.isArray(c.targets)||c.targets.length!==5||new Set(c.targets.map(t=>t.targetId)).size!==5||c.targets.some(t=>!validTarget(t)))throw Error('塔怪资料暂时无法核对，请返回塔层重试');catalog=c;await refresh();if(same()&&battle()?.status==='active'){view='battle';auto=false;render();}}
    catch(error){notice=error.message||'塔战暂时无法打开';failed=true;auto=false;if(actor&&same())render();else app.append(node('p','tw-empty',notice));}
  }
  for(const name of ['box:logout','pagehide'])listen(host,name,stop);if(host!==root)listen(root,'pagehide',stop);listen(host,'box:profile',()=>{if(actor&&!same())stop();});listen(host,'box:scenechanged',e=>{const next=e.detail?.id||e.detail?.scene;if(actor&&(!same()||next&&next!=='tower1F'))stop();});
  listen(host,'box:kunta-updated',e=>{const hint=e.detail;if(!same()||String(hint?.account)!==actor||!Number.isSafeInteger(hint.revision)||hint.revision<=Math.max(hintedRevision,state?.revision??-1))return;hintedRevision=hint.revision;if(!busy&&!retryBody)refresh();});listen(root,'keydown',e=>{if(skipQuote&&(e.key==='Escape'||e.key==='Tab')){e.preventDefault();if(e.key==='Escape'){if(!skipQuote.paying){closeSkipQuote(true);}}else if(quoteMatches(skipQuote.scope)){const choices=[skipQuote.pay,skipQuote.cancel,skipQuote.exchange,skipQuote.read].filter(b=>!b.disabled&&!b.hidden),at=choices.indexOf(document.activeElement);choices[(at+(e.shiftKey?-1:1)+choices.length)%choices.length]?.focus?.();}else closeSkipQuote();return;}if(e.key==='Escape'&&!busy&&!retryBody){e.preventDefault();if(dialog){dialog='';render();}else leave();}});listen(document,'visibilitychange',()=>{if(document.hidden){closeSkipQuote();auto=false;countdown=0;cancelMotion();render();}});
  listen(host,'box:crystals',()=>paintSkipQuote());
  if(host!==root)app.classList.add('embedded');
  root.BoxTowerBattle={refresh,close:stop,get state(){return state;},get targetId(){return targetId;}};boot();
})(window);
