/* Catalog, purchases and both balances are authenticated server projections. */
(function(root){
  'use strict';
  const host=root.parent!==root&&root.parent.BoxAPI?root.parent:root;
  const api=()=>host.BoxAPI||root.BoxAPI,profile=()=>api()?.getProfile?.(),wallet=()=>root.BoxCrystals;
  const safe=n=>Number.isSafeInteger(n)&&n>=0,actor=p=>p?.account?String(p.account)+'|'+p.server:'';
  const context=p=>p?.account?[p.account,p.server,p.scene,p.visitOwner||'',p.visitTeamId||''].join('|'):'';
  const priorQueue=host.__boxMallCrystalRequests,queue=Object.prototype.toString.call(priorQueue)==='[object Map]'?priorQueue:(host.__boxMallCrystalRequests=new Map());
  const listeners=new Set(),offs=[];let closed=false,generation=0,contextKey=context(profile()),catalog=null,loadedContext='',coinFlight=false,notice='',walletOff=null;
  const capture=()=>({context:context(profile()),generation});
  const matches=scope=>!closed&&scope?.generation===generation&&scope.context===context(profile());
  const work=()=>queue.get(actor(profile()));
  function emit(){if(closed)return;paint();for(const listener of [...listeners]){try{listener(state());}catch(error){console.error(error);}}}
  function signal(){host.dispatchEvent?.(new (host.CustomEvent||root.CustomEvent)('box:mall-purchase'));}
  function listen(target,type,fn){target.addEventListener?.(type,fn);offs.push(()=>target.removeEventListener?.(type,fn));}
  function validProfile(p,scope){const current=profile();return p&&typeof p.account==='string'&&safe(p.server)&&typeof p.scene==='string'&&safe(p.coins)&&p.coins<=1e9&&safe(p.revision)&&p.inventory&&(!scope.context||p.account===String(current?.account||'')&&p.server===current?.server&&p.scene===current?.scene&&(p.visitOwner||'')===(current?.visitOwner||'')&&(p.visitTeamId||'')===(current?.visitTeamId||''));}
  function notify(p){if(host===root&&root.parent!==root)root.parent.postMessage({type:'box-world:profile',profile:p},root.location.origin);}
  function adopt(p,scope=capture()){
    if(!matches(scope)||!validProfile(p,scope))throw Error('商城账号或场景资料无法核对，请重新打开商城。');
    api().adopt(p);paint();return profile();
  }
  function read(){return profile()||null;}
  function owns(row,p=profile()){
    if(row?.magic)return false; // A stack can always be replenished.
    const category=row?.category||(Number(row?.type)===2?'transports':Number(row?.type)===3?'items':'caps');
    const identities=new Set([String(row?.id),...(row?.aliases||[]).map(String)]);
    return Array.isArray(p?.inventory?.[category])&&p.inventory[category].some(entry=>identities.has(String(Array.isArray(entry)?entry[0]:entry?.id)));
  }
  function validRules(r){return r?.coinsPerCrystal===1000&&r.initialBalance===0&&r.towerSkipCost===2&&r.singlePlayerOnly===true;}
  function usableWallet(){const w=wallet()?.snapshot;return typeof wallet()?.setOperationPending==='function'&&wallet()?.state?.canTrade===true&&wallet()?.status==='ready'&&w&&safe(w.balance)&&w.balance<=1e9&&safe(w.revision)&&validRules(w.rules)?w:null;}
  function pending(){const p=work();return p?{itemId:p.body.itemId,name:p.name,inflight:p.inflight}:null;}
  function state(){return {ready:!closed&&!!catalog&&loadedContext===context(profile()),pending:pending(),zodiacExpired:zodiacExpired(),notice:wallet()?.state?.requiresReload?'主游戏已更新，请刷新游戏后打开商城。':
    notice||(!pending()&&zodiacExpired()?'星座展价格已变化，请重新打开商城核对。':''),scope:capture(),wallet:wallet()?.state||{status:'unavailable',boxCrystals:null}};}
  // The public catalog always marks these hats as preview-only. Attach
  // the personal quote only to this room; ordinary purchases never use it.
  const memberHat=row=>row?.previewReason==='membership-unavailable';
  const clock=()=>root.performance?.now?.()??Date.now();
  let offer=null,expires=null,zodiacEnd=Infinity,zodiacTimer=null;
  const zodiacExpired=()=>clock()>=zodiacEnd;
  const zodiacHat=row=>!!catalog?.zodiac?.ids.includes(row?.id);
  function readZodiac(data,scope,start){
    const z=data.zodiac;
    if(!z&&!data.items.some(item=>item?.zodiacUntil!=null))return; // Older catalogues.
    if(typeof z?.active!=='boolean'||!safe(z.serverTime)||!safe(z.changeAt)||z.changeAt<=z.serverTime||
       !Array.isArray(z.ids)||z.ids.length!==12||new Set(z.ids).size!==12||!z.ids.every(id=>{
         const row=data.items.find(item=>item.id===id);
         return row?.category==='caps'&&row.currency==='crystals'&&row.purchasable===true&&
          (z.active?row.originalPrice===199&&row.price===119&&row.discountLabel==='6折'&&row.zodiacUntil===z.changeAt:
           row.zodiacUntil===undefined);
       }))throw Error('星座展价格无法核对，请重新打开商城。');
    zodiacEnd=start+(z.changeAt-z.serverTime);
    // Do not set a months-long browser timer. Every action also checks
    // the monotonic deadline and the server independently verifies the quote.
    const delay=Math.max(0,Math.ceil(zodiacEnd-clock()));
    function refresh(){
      if(!matches(scope))return;
      if(zodiacExpired())emit();
      else zodiacTimer=root.setTimeout?.(refresh,Math.ceil(zodiacEnd-clock()));
    }
    if(delay<=2147483647)zodiacTimer=root.setTimeout?.(refresh,delay);
  }
  function stopOffer(){
    if(expires!=null)root.clearTimeout?.(expires);
    offer=null;expires=null;
  }
  function eligible(row){
    return !!offer&&memberHat(row)&&matches(offer.scope)&&clock()<offer.end&&
      row.currency==='coins'&&row.category==='caps'&&row.purchasable===false&&
      offer.items.some(x=>x?.id===row.id&&x.price===row.price&&x.name===row.name);
  }
  async function readOffer(scope){
    if(!host.BoxOnline?.ready)return;
    const start=clock();
    try{
      const data=await api().request('/api/envoy',{adoptProfile:false});
      const d=data?.envoy,p=profile();
      if(!matches(scope)||!validProfile(data?.profile,scope)||!d||d.account!==p.account||
        d.server!==p.server||d.scene!==p.scene||!safe(data.serverTime)||!safe(d.expiresAt)||
        !safe(d.week)||d.week>data.serverTime||d.resetAt!==d.week+604800000||
        !/^[0-9a-f]{32}$/.test(d.ticket)||!Array.isArray(d.shop))return;
      const end=start+Math.min(d.expiresAt,d.resetAt)-data.serverTime;
      if(end<=clock())return;
      offer={scope,items:d.shop,week:d.week,ticket:d.ticket,end};
      expires=root.setTimeout?.(()=>{
        stopOffer();
        if(matches(scope)){notice='密使体验或本周已结束，重新打开商城可核对购买资格。';emit();}
      },Math.ceil(end-clock()));
    }catch{} // A missing pass read never blocks the regular shop.
  }
  function canBuy(row){return !!row&&(!zodiacHat(row)||!zodiacExpired())&&state().ready&&!wallet()?.state?.requiresReload&&!coinFlight&&!work()&&!owns(row)&&(memberHat(row)?eligible(row):row.purchasable!==false)&&safe(row.price)&&row.price<=1e9&&(!row.currency||row.currency==='coins'||row.currency==='crystals'&&!!usableWallet()&&wallet()?.state?.pending!==true);}
  function paint(){
    const p=profile(),w=usableWallet();root.document.querySelectorAll('#coin,.coin').forEach(el=>{el.textContent=safe(p?.coins)?String(p.coins):'—';});
    const balance=root.document.querySelector('#mallCrystalBalance');if(balance){balance.textContent=w?String(w.balance):'—';balance.title=w?'当前盒晶：'+w.balance:wallet()?.status==='loading'?'正在读取盒晶余额':'盒晶余额暂不可用，请重新读取';}
    const points=root.document.querySelector('#mallPointsBalance');
    if(points)points.textContent=safe(w?.mallPoints)?String(w.mallPoints):'—';
    const exchange=root.document.querySelector('#mallCrystalExchange');if(exchange)exchange.disabled=closed||typeof wallet()?.open!=='function';
    const refresh=root.document.querySelector('#mallCrystalRefresh');if(refresh)refresh.disabled=closed||wallet()?.status==='loading'||typeof wallet()?.refresh!=='function';
  }
  function uuid(){if(root.crypto?.randomUUID)return root.crypto.randomUUID();if(!root.crypto?.getRandomValues)throw Error('无法生成安全操作编号，请使用HTTPS打开游戏。');const b=new Uint8Array(16);root.crypto.getRandomValues(b);b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=Array.from(b,n=>n.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);}
  function receiptValid(data,body){const r=data?.receipt,w=data?.boxCrystals;return r&&typeof r.id==='string'&&r.id&&r.kind==='shopPurchase'&&r.requestId===body.requestId&&r.itemId===body.itemId&&r.currency==='crystals'&&r.crystalsSpent===body.price&&safe(r.balanceBefore)&&r.balanceBefore>=r.crystalsSpent&&r.balanceAfter===r.balanceBefore-r.crystalsSpent&&safe(r.walletRevision)&&r.walletRevision>0&&safe(r.createdAt)&&w&&safe(w.balance)&&w.balance<=1e9&&safe(w.revision)&&w.revision>=r.walletRevision&&(w.revision!==r.walletRevision||w.balance===r.balanceAfter)&&validRules(w.rules);}
  async function loadSession(){
    const scope=capture(),data=await api().request('/api/session',{adoptProfile:false});
    if(!matches(scope)||!validProfile(data?.profile,scope))throw Error('商城登录资料已变化，请重新打开商城。');
    return adopt(data.profile,scope);
  }
  async function refreshWallet(){const scope=capture();try{await wallet()?.refresh?.({isCurrent:()=>matches(scope)});}catch(error){if(matches(scope))notice=error.message||'盒晶余额暂不可用。';}if(matches(scope))emit();return usableWallet();}
  async function refresh(){await loadSession();await refreshWallet();emit();return profile();}
  // Another window may have completed a purchase while this catalog was open.
  // A conflict is not an inventory or balance snapshot. Only adopt a checked read.
  async function reconcileOwned(row,scope){
    if(!matches(scope)||work()||!row||row.magic)return;
    const outdated='背包未能同步，请重新打开商城。';
    // 背包可能刚从主窗口同步，但盒晶与积分有各自的版本，不能由背包推算。
    if(!owns(row)){
      try{await loadSession();}
      catch{
        if(matches(scope)&&!work()){notice=outdated;emit();}
        return;
      }
    }
    if(!matches(scope)||work())return;
    notice=owns(row)?'':outdated;
    emit();
    if(row.currency==='crystals')await refreshWallet();
  }
  function openExchange(){if(closed||typeof wallet()?.open!=='function')return false;return wallet().open({onClose:()=>{if(!closed)emit();}});}
  function validPropReceipt(data,body){
    const receipt=data?.receipt;
    return data?.item?.id===body.itemId&&receipt?.kind==='magicPurchase'&&receipt.currency==='coins'&&
      receipt.itemId===body.itemId&&receipt.requestId===body.requestId&&receipt.price===body.price&&
      receipt.quantity===body.quantity&&receipt.coinsSpent===body.price*body.quantity&&typeof receipt.id==='string'&&!!receipt.id;
  }
  function validHatReceipt(data,operation){
    const {row,body}=operation,r=data?.receipt,p=data?.profile;
    const owned=p?.inventory?.caps;
    return r&&r.account===p.account&&typeof r.id==='string'&&!!r.id&&r.name===row.name&&
      r.currency==='coins'&&r.changed===true&&typeof data.replayed==='boolean'&&
      Object.keys(body).every(k=>r[k]===body[k])&&safe(r.before)&&safe(r.after)&&
      r.before-r.after===row.price&&(data.replayed||p.coins===r.after)&&
      safe(r.claimedAt)&&r.claimedAt>=body.week&&r.claimedAt<body.week+604800000&&
      Array.isArray(owned)&&owned.filter(x=>x[0]===row.id&&x[1]===row.name&&x[4]==='envoy-shop-v1').length===1;
  }
  async function buyWithCoins(operation,scope,key){
    const hat=operation.body.action==='buyHat';
    operation.inflight=true;notice='正在确认购买…';emit();signal();
    try{
      const data=await api().request(hat?'/api/envoy/action':'/api/shop/purchase',{method:'POST',body:{...operation.body},adoptProfile:false});
      if(!matches(scope)||!validProfile(data?.profile,scope)||
         !(hat?validHatReceipt(data,operation):validPropReceipt(data,operation.body)))
        throw Error('购买回执无法核对，请重试刚才购买。');
      if(hat&&profile().revision>data.profile.revision&&!owns(operation.row))
        throw Error('还没核对到背包里的这顶帽子。');
      // Replaying a receipt can legitimately return a smaller stack after use.
      if(profile().revision<=data.profile.revision)adopt(data.profile,scope);
      queue.delete(key);notice='';
      if(operation.row.target==='battle'&&host.CustomEvent)host.dispatchEvent?.(new host.CustomEvent('box:world-battle-updated'));
      return data;
    }catch(error){
      if(error.status&&error.status<500&&matches(scope)){
        queue.delete(key);notice=error.message||'购买未完成。';
        if(hat&&['ENVOY_CHANGED','ENVOY_WEEK','ENVOY_EXPIRED'].includes(error.code))stopOffer();
      }else{notice='结果待确认，请重试刚才购买。';error.pending=true;}
      throw error;
    }finally{operation.inflight=false;emit();signal();}
  }
  async function purchase(itemId,retry=false,quantity=1){
    await ready;const scope=capture(),key=actor(profile());
    if(!state().ready)throw Error('账号或场景已经变化，请重新打开商城。');
    let operation=work(),row=(catalog.items||[]).find(item=>String(item.id)===String(itemId));
    if(operation){if(!retry||operation.body.itemId!==String(itemId)||operation.inflight)throw Error('上次购买结果待确认，请重试刚才购买。');}
    else{
      if(zodiacHat(row)&&zodiacExpired())throw Error('星座展价格已变化，请重新打开商城核对。');
      if(!canBuy(row)){
        if(owns(row))throw Object.assign(Error('已经拥有此物品。'),{code:'OWNED_LOCALLY'});
        throw Error('当前商品暂不能购买，请重新读取余额或目录。');
      }
      if(memberHat(row)){
        if(!eligible(row)||quantity!==1)throw Error('请重新核对密使体验后再购买。');
        operation={body:{action:'buyHat',itemId:row.id,price:row.price,requestId:uuid(),week:offer.week,
          ticket:offer.ticket,confirmed:true},name:row.name,row:{...row},inflight:false};
        queue.set(key,operation);
      }else if(row.magic&&row.currency==='coins'){
        if(!Number.isSafeInteger(quantity)||quantity<1||quantity>99)throw Error('请选择 1 至 99 件道具。');
        if(profile().coins<row.price*quantity)throw Error('盒币不足。');
        operation={body:{itemId:row.id,requestId:uuid(),currency:'coins',price:row.price,quantity},name:row.name,row:{...row},inflight:false};
        queue.set(key,operation);
      }else if(row.currency==='crystals'){
        if(row.magic&&quantity!==1)throw Error('盒晶魔法包一次只能购买一包。');
        const w=usableWallet();if(!w||w.balance<row.price){const error=Error('盒晶不足，需要'+row.price+'盒晶。');error.code='BOX_CRYSTAL_INSUFFICIENT';throw error;}
        operation={body:{itemId:String(row.id),requestId:uuid(),currency:'crystals',price:row.price,...(row.magic?{quantity:1}:{})},name:row.name,row:{...row},inflight:false};queue.set(key,operation);
      }
    }
    if(operation?.body.action==='buyHat'||operation?.row.magic&&operation.body.currency==='coins')return buyWithCoins(operation,scope,key);
    if(operation){
      const walletScope=wallet()?.capture();if(!wallet()?.setOperationPending?.(operation.body.requestId,walletScope,true))throw Error('盒晶账号资料已变化，请重新打开商城后确认原购买。');
      operation.inflight=true;notice='正在确认购买…';signal();
      try{
        const data=await api().request('/api/shop/purchase',{method:'POST',body:{...operation.body},adoptProfile:false});
        if(!matches(scope))throw Error('商城已关闭或账号场景变化，原购买结果待确认。');
        const pack=operation.row.magic===true;
        if(!validProfile(data?.profile,scope)||!receiptValid(data,operation.body)||String(data?.item?.id)!==operation.body.itemId)
          throw Error('购买回执无法核对，请重试刚才购买。');
        if(operation.row.zodiacUntil&&(data.item.price!==operation.row.price||
           data.item.originalPrice!==operation.row.originalPrice||data.item.zodiacUntil!==operation.row.zodiacUntil||
           data.receipt.createdAt>=operation.row.zodiacUntil||data.receipt.mallPointsAwarded!==20))
          throw Error('星座展收据无法核对，请重试刚才购买。');
        if(pack){
          if(data.item.packSize!==operation.row.packSize||data.receipt.quantity!==1||data.receipt.units!==operation.row.packSize||
             !Array.isArray(data.profile.inventory.items)||(!data.replayed&&!data.profile.inventory.items.some(r=>Array.isArray(r)&&r[1]===operation.body.itemId&&Number.isSafeInteger(r[3])&&r[3]>=data.receipt.units)))
            throw Error('魔法包数量无法核对，请重试刚才购买。');
        }else if(!owns(operation.row,data.profile))throw Error('购买回执无法核对，请重试刚才购买。');
        const current=profile(),stale=data.profile.revision<current.revision;
        if(stale&&!pack&&!owns(operation.row,current))throw Error('购买背包版本无法核对，请重试刚才购买。');
        // A confirmed pack might already be partially consumed. Reconcile
        // the wallet without replacing newer inventory with the old profile.
        const accepted=wallet().accept(stale?{boxCrystals:data.boxCrystals}:data,walletScope),currentWallet=wallet()?.snapshot;
        if(!accepted&&(!currentWallet||!safe(currentWallet.balance)||!safe(currentWallet.revision)||!validRules(currentWallet.rules)||currentWallet.revision<=data.boxCrystals.revision))throw Error('购买盒晶余额版本无法核对，请重试刚才购买。');
        if(!matches(scope))throw Error('商城账号或场景变化，结果待确认。');
        if(!stale)adopt(data.profile,scope);
        if(!wallet().setOperationPending(operation.body.requestId,walletScope,false))throw Error('购买账号资料已变化，结果待确认。');
        queue.delete(key);notice='';signal();return data;
      }catch(error){
        if(error.status&&error.status<500&&matches(scope)&&wallet().setOperationPending(operation.body.requestId,walletScope,false)){
          queue.delete(key);notice=error.message||'购买未完成。';
          if(error.code==='BOX_CRYSTAL_SHOP_PRICE_CHANGED'){
            if(zodiacHat(row))zodiacEnd=clock();else catalog=null;
            notice='商品价格已更新，请重新打开商城后重试。';
          }
        }
        else{notice='购买结果待确认，请重试刚才购买。';error.pending=true;}
        throw error;
      }finally{operation.inflight=false;signal();}
    }
    if(coinFlight)throw Error('正在确认购买。');coinFlight=true;emit();
    try{const data=await api().request('/api/shop/purchase',{method:'POST',body:{itemId:String(row.id)},adoptProfile:false});if(!matches(scope)||!validProfile(data?.profile,scope))throw Error('购买账号或场景资料无法核对。');adopt(data.profile,scope);return data;}
    finally{coinFlight=false;emit();}
  }
  function invalidate(){const next=context(profile());if(next!==contextKey){stopOffer();contextKey=next;generation++;catalog=null;loadedContext='';notice='账号或场景已变化，请重新打开商城。';emit();}}
  function close(){if(closed)return;stopOffer();if(zodiacTimer!=null)root.clearTimeout?.(zodiacTimer);closed=true;generation++;walletOff?.();walletOff=null;wallet()?.close?.();offs.splice(0).forEach(off=>off());listeners.clear();}
  listen(host,'box:profile',invalidate);listen(host,'box:scenechanged',invalidate);listen(host,'box:logout',()=>{stopOffer();generation++;catalog=null;loadedContext='';notice='请重新登录并打开商城。';emit();});listen(host,'box:mall-purchase',emit);listen(root,'pagehide',close);
  const fields={bpCapList:'caps',bpTransList:'transports',bpItemList:'items'};
  root.mallStorage={getItem(k){const p=profile();if(k==='coin')return safe(p?.coins)?String(p.coins):null;if(k==='skin')return p?.skin||'lightblue';return fields[k]?JSON.stringify(p?.inventory?.[fields[k]]||[]):null;},setItem(){throw Error('背包与余额只能由服务器交易更新。');}};
  const ready=Promise.resolve().then(loadSession).then(async()=>{
    const scope=capture(),start=clock(),data=await api().request('/api/catalog',{adoptProfile:false});
    if(!matches(scope)||!Array.isArray(data?.items))throw Error('商城目录无法核对。');
    readZodiac(data,scope,start);
    const props=Array.isArray(data.magicItems)?data.magicItems.filter(row=>row?.magic===true&&row.type===3&&safe(row.price)&&row.price>0&&
      (row.currency==='coins'&&!row.packSize||row.currency==='crystals'&&safe(row.packSize)&&row.packSize>1&&row.packSize<=99)):[];
    catalog={...data,items:data.items.filter(row=>!row.claim).concat(props)};
    const pass=readOffer(scope);
    notice='';await refreshWallet();await pass;
    if(!matches(scope))throw Error('商城登录资料已变化，请重新打开商城。');
    loadedContext=context(profile());return catalog;
  });
  root.BoxMallStore={read,notify,adopt,ready,purchase,retry(){const p=work();if(!p)throw Error('没有待确认购买。');return purchase(p.body.itemId,true);},refresh,refreshWallet,reconcileOwned,openExchange,capture,isCurrent:matches,owns,canBuy,eligible,get state(){return state();},subscribe(listener){listeners.add(listener);listener(state());return()=>listeners.delete(listener);}};
  root.heziCoin={paint, sync:refresh,msg(error,action){return(action||'购买')+'未完成：'+(error?.pending?'结果待确认，请重试刚才购买。':error?.code==='BOX_CRYSTAL_INSUFFICIENT'?'盒晶不足，可点击左侧兑换。':error?.message||'服务器未确认，请重新读取。');}};
  walletOff=wallet()?.subscribe?.(()=>emit());
  ready.then(()=>emit()).catch(error=>{if(!closed){notice=error.message||'商城暂时无法连接，购买未开放。';emit();}});
})(window);
