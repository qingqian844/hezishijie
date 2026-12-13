/* Authenticated box-crystal projection and exchange. All balances come from the server. */
(function(root){
  'use strict';
  const COINS_PER_CRYSTAL=1000,LEGACY_COINS_PER_CRYSTAL=100,MAX_COINS=1e9,MAX_EXCHANGE_QUANTITY=MAX_COINS/COINS_PER_CRYSTAL;
  const costFor=quantity=>quantity*COINS_PER_CRYSTAL;
  const parent=root.parent!==root?root.parent:root;
  if(parent!==root&&parent.BoxCrystals){
    const shared=parent.BoxCrystals,owner={},subscriptions=new Set(),modern=typeof shared.subscribe==='function'&&typeof shared.setOperationPending==='function'&&'state'in shared;let closed=false;
    const state=()=>closed||!modern?{status:'unavailable',boxCrystals:null,scope:closed?null:shared.capture(),pending:false,canTrade:false,...(!modern?{requiresReload:true}: {})}:shared.state;
    function subscribe(listener,options={}){
      if(typeof listener!=='function')throw new TypeError('Wallet listener must be a function');
      const record={listener,off:null};subscriptions.add(record);
      const connect=()=>{const update=value=>{if(!closed&&subscriptions.has(record))listener(value);};if(modern)record.off=shared.subscribe(update,options);else{const event=()=>update(state());parent.addEventListener('box:crystals',event);record.off=()=>parent.removeEventListener('box:crystals',event);if(options.immediate!==false)update(state());}};
      record.connect=connect;if(!closed)connect();else if(options.immediate!==false)listener(state());
      return()=>{subscriptions.delete(record);record.off?.();record.off=null;};
    }
    const bridge={capture:()=>shared.capture(),accept:(data,scope)=>!closed&&modern&&shared.accept(data,scope),uuid:()=>shared.uuid(),subscribe,setOperationPending:(requestId,scope,value)=>!closed&&modern&&shared.setOperationPending(requestId,scope,value),
      refresh(options={}){if(closed||!modern)return Promise.resolve(null);return shared.refresh({...options,isCurrent:()=>!closed&&(!options.isCurrent||options.isCurrent())});},
      open(options={}){return !closed&&modern&&shared.open({...options,owner});},close:()=>modern&&shared.close({owner}),
      get state(){return state();},get snapshot(){return closed||!modern?null:shared.snapshot;},get status(){return closed||!modern?'unavailable':shared.status;}};
    root.BoxCrystals=bridge;
    root.addEventListener('pagehide',()=>{closed=true;for(const record of subscriptions){record.off?.();record.off=null;}if(modern)shared.close({owner});});
    root.addEventListener('pageshow',event=>{if(!event.persisted||!closed)return;closed=false;for(const record of subscriptions)record.connect();bridge.refresh().catch(()=>{});});
    return;
  }
  if(root.BoxCrystals)return;
  // game.html owns this service, its BoxAPI and its stylesheet; index is only a shell.
  const host=root,doc=host.document,api=()=>host.BoxAPI||root.BoxAPI,profile=()=>api()?.getProfile?.();
  let generation=0,wallet=null,walletKey='',status='unknown',reading=null,modal=null,contextKey='',pageClosed=false;
  const exchanges=new Map(),operations=new Map(),history=new Map(),listeners=new Set(),safe=n=>Number.isSafeInteger(n)&&n>=0,key=p=>p?.account?String(p.account)+'|'+p.server:'';
  const context=p=>p?.account?[String(p.account),p.server,p.scene,p.visitOwner||'',p.visitTeamId||''].join('|'):'';
  const clone=value=>value?{...value,rules:{...value.rules}}:null;
  function capture(){const p=profile();return {account:String(p?.account||''),server:p?.server,scene:p?.scene,visitOwner:p?.visitOwner||null,visitTeamId:p?.visitTeamId||null,generation};}
  function matches(scope){const p=profile();return !pageClosed&&!!scope?.account&&scope.generation===generation&&scope.account===String(p?.account||'')&&scope.server===p?.server&&scope.scene===p?.scene&&scope.visitOwner===(p?.visitOwner||null)&&scope.visitTeamId===(p?.visitTeamId||null);}
  function valid(value){return !!value&&safe(value.balance)&&value.balance<=1e9&&safe(value.revision)&&value.rules?.initialBalance===0&&value.rules?.coinsPerCrystal===COINS_PER_CRYSTAL&&value.rules?.towerSkipCost===2&&value.rules?.singlePlayerOnly===true;}
  function validData(data,scope){const p=data?.profile;return valid(data?.boxCrystals)&&(!p||String(p.account)===scope.account&&p.server===scope.server&&p.scene===scope.scene&&(p.visitOwner||null)===scope.visitOwner&&(p.visitTeamId||null)===scope.visitTeamId&&safe(p.coins)&&p.coins<=1e9&&safe(p.revision));}
  function current(){return walletKey===key(profile())?clone(wallet):null;}
  function operationPending(){return !!operations.get(key(profile()))?.size;}
  function state(){const work=!!pending()||operationPending(),ready=!pageClosed&&status==='ready'&&!work,w=ready?current():null;return {status:pageClosed?'unavailable':work?'pending':status,boxCrystals:w,scope:capture(),pending:work,canTrade:!!w&&ready};}
  function setOperationPending(requestId,scope,value){
    if(!matches(scope)||typeof value!=='boolean'||typeof requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId))return false;
    const k=key(profile()),rows=operations.get(k)||new Set();if(value){rows.add(requestId);operations.set(k,rows);}else{rows.delete(requestId);if(!rows.size)operations.delete(k);}emit();return true;
  }
  // A reservation is owned by this call, not by a particular scene. A request
  // that ends after travelling can release just its own lock, never adopt
  // its old profile, nor leave the returning player's wallet locked.
  function reserveOperation(requestId,scope){
    const k=key(profile());
    if(!state().canTrade||!setOperationPending(requestId,scope,true))return null;
    const rows=operations.get(k);
    return ()=>{
      if(operations.get(k)!==rows||!rows?.delete(requestId))return;
      if(!rows.size)operations.delete(k);
      if(key(profile())===k)emit();
    };
  }
  function notify(listener,value){try{listener(value);}catch(_){} }
  function subscribe(listener,options={}){if(typeof listener!=='function')throw new TypeError('Wallet listener must be a function');listeners.add(listener);if(options.immediate!==false)notify(listener,state());return()=>listeners.delete(listener);}
  function emit(){host.dispatchEvent?.(new (host.CustomEvent||root.CustomEvent)('box:crystals',{detail:state()}));for(const listener of [...listeners])notify(listener,state());paint();}
  function accept(data,scope=capture()){
    if(!matches(scope))return false;
    const next=data?.boxCrystals,p=data?.profile;
    if(!validData(data,scope))return false;
    const previous=current()||history.get(key(profile()));
    if(previous&&next.revision<previous.revision){status=current()?'ready':'unavailable';emit();return false;}
    if(previous&&next.revision===previous.revision&&next.balance!==previous.balance)return false;
    wallet=clone(next);walletKey=key(profile());history.set(walletKey,clone(next));status='ready';
    if(p)api().adopt?.(p);
    if(!matches(scope))return false;
    emit();return true;
  }
  async function refresh(options={}){
    const scope=capture();if(pageClosed||!scope.account){status='unavailable';emit();return null;}
    if(reading&&matches(reading.scope)&&(!reading.owner||reading.owner===modal)&&reading.guard===options.isCurrent)return reading.promise;
    const owner=modal,guard=options.isCurrent,record={scope,owner,guard};reading=record;status='loading';emit();
    record.promise=(async()=>{
      try{const data=await api().request('/api/box-crystals',{adoptProfile:false});if(!matches(scope)||owner&&modal!==owner||guard&&!guard())return null;if(!data?.profile||!validData(data,scope))throw Error('盒晶账号资料无法核对');const accepted=accept(data,scope);if(!accepted&&data.boxCrystals.revision>=(current()?.revision??0))throw Error('盒晶版本与余额无法核对');return current();}
      catch(error){if(matches(scope)&&(!owner||modal===owner)&&(!guard||guard())){status='unavailable';emit();}throw error;}
      finally{if(reading===record)reading=null;}
    })();return record.promise;
  }
  function uuid(){
    const crypto=root.crypto||host.crypto;if(crypto?.randomUUID)return crypto.randomUUID();
    if(!crypto?.getRandomValues)throw Error('无法生成安全操作编号，请通过 HTTPS 打开游戏');
    const b=new Uint8Array(16);crypto.getRandomValues(b);b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
    const h=Array.from(b,n=>n.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
  }
  function node(tag,cls,text){const e=doc.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);return e;}
  function button(cls,label,fn){const b=node('button',cls,label);b.type='button';b.addEventListener('click',()=>{if(modal&&modal.mask.contains(b)&&!b.disabled)fn();});return b;}
  function pending(){return exchanges.get(key(profile()));}
  function quantity(){const value=String(modal?.input.value||'');if(!/^[1-9]\d*$/.test(value))return null;const n=Number(value);return safe(n)&&n>0&&n<=MAX_EXCHANGE_QUANTITY&&safe(costFor(n))&&costFor(n)<=MAX_COINS?n:null;}
  function paint(){
    const m=modal;if(!m||!matches(m.scope))return;const w=current(),p=profile(),work=pending(),other=operationPending(),n=quantity();
    m.balance.textContent=work||other?'当前盒晶：—':status==='ready'&&w?'当前盒晶：'+w.balance:status==='loading'?'正在读取盒晶余额…':'盒晶余额暂不可用';
    m.cost.textContent=n?'需要 '+costFor(n)+' 盒币':'请输入正整数数量';
    m.input.disabled=!!work;m.submit.disabled=!!work||other||status!=='ready'||!w||!n||!safe(p?.coins)||p.coins<costFor(n);
    m.retry.hidden=!work;m.retry.disabled=!work||work.inflight;m.refresh.disabled=status==='loading'||!!work?.inflight;
    m.close.disabled=false;m.message.textContent=m.notice||(work?'上次兑换结果待确认，请重试原操作。':other?'商城交易结果待确认，请回商城核对原操作。':n&&safe(p?.coins)&&p.coins<costFor(n)?'盒币不足，当前 '+p.coins+' 盒币。':'');
  }
  function receiptValid(data,body){const r=data?.receipt,w=data?.boxCrystals,rate=r?.coinsPerCrystal,allowedRate=rate===COINS_PER_CRYSTAL||data?.replayed===true&&rate===LEGACY_COINS_PER_CRYSTAL;return valid(w)&&allowedRate&&r&&typeof r.id==='string'&&r.id&&r.kind==='exchange'&&r.requestId===body.requestId&&r.quantity===body.quantity&&safe(r.coinsSpent)&&r.coinsSpent<=MAX_COINS&&r.coinsSpent===body.quantity*rate&&r.crystalsAdded===body.quantity&&safe(r.balanceBefore)&&r.balanceAfter===r.balanceBefore+body.quantity&&safe(r.walletRevision)&&r.walletRevision>0&&safe(r.createdAt)&&w.revision>=r.walletRevision&&(w.revision!==r.walletRevision||w.balance===r.balanceAfter);}
  async function exchange(retry=false){
    const m=modal;if(!m||!matches(m.scope))return;const k=key(profile());let work=exchanges.get(k);
    if(work?.inflight||work&&!retry||operationPending())return;
    if(!work){const n=quantity(),w=current();if(!n||status!=='ready'||!w||!safe(profile()?.coins)||profile().coins<costFor(n))return;try{work={body:{requestId:uuid(),quantity:n,coinsPerCrystal:COINS_PER_CRYSTAL},inflight:false};}catch(error){m.notice=error.message;paint();return;}exchanges.set(k,work);}
    work.inflight=true;m.notice='正在确认兑换…';emit();const scope=capture();
    try{
      const data=await api().request('/api/box-crystals/exchange',{method:'POST',body:{...work.body},adoptProfile:false});
      if(modal!==m||!matches(scope))return;
      if(!data?.profile||!validData(data,scope)||!receiptValid(data,work.body))throw Error('兑换回执无法核对，请重试原操作');
      const accepted=accept(data,scope);if(!accepted&&data.boxCrystals.revision>=(current()?.revision??0))throw Error('兑换余额版本无法核对，请重试原操作');exchanges.delete(k);m.notice='已兑换 '+work.body.quantity+' 盒晶。';
    }catch(error){if(modal!==m||!matches(scope))return;if(error.status&&error.status<500){exchanges.delete(k);m.notice=error.message||'兑换暂未完成';if(error.code==='BOX_CRYSTAL_RATE_CHANGED'){m.notice='兑换汇率已更新为'+COINS_PER_CRYSTAL+'盒币=1盒晶，请刷新页面后重试。';status='unavailable';emit();}}else m.notice=(error.message||'连接中断')+'；结果待确认，请重试原操作。';}
    finally{work.inflight=false;if(key(profile())===k)emit();}
  }
  function close(options={}){const m=modal;if(!m||options.owner&&m.owner!==options.owner)return false;modal=null;m.mask.remove();m.onClose?.();m.previous?.focus?.();return true;}
  function open(options={}){
    if(modal){modal.input.focus?.();return true;}if(pageClosed||!profile()?.account)return false;
    const mask=node('div','bc-mask'),panel=node('section','bc-modal'),title=node('h2','','兑换盒晶'),balance=node('p','bc-balance'),label=node('label','','兑换数量'),input=node('input','bc-quantity'),cost=node('p','bc-cost'),message=node('p','bc-status');
    title.id='box-crystal-title';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby',title.id);input.type='number';input.min='1';input.max=String(MAX_EXCHANGE_QUANTITY);input.step='1';input.value='1';input.setAttribute('aria-label','兑换盒晶数量');label.append(input);message.setAttribute('role','status');message.setAttribute('aria-live','polite');
    const submit=button('bc-submit','兑换',()=>exchange()),retry=button('bc-retry','重试刚才兑换',()=>exchange(true)),read=button('bc-refresh','重新读取',()=>refresh().catch(()=>{})),exit=button('bc-close','关闭',close),buttons=node('div','bc-actions');
    buttons.append(submit,retry,read,exit);panel.append(title,node('p','bc-rule',COINS_PER_CRYSTAL+'盒币兑换1盒晶'),balance,label,cost,message,buttons);mask.append(panel);modal={scope:capture(),mask,panel,input,balance,cost,message,submit,retry,refresh:read,close:exit,owner:options.owner||null,onClose:options.onClose,previous:doc.activeElement,notice:''};
    input.addEventListener('input',paint);panel.addEventListener('submit',e=>{e.preventDefault();exchange();});doc.body.append(mask);paint();input.focus?.();refresh().catch(()=>{});return true;
  }
  function invalidate(){generation++;reading=null;wallet=null;walletKey='';status='unknown';close();emit();}
  contextKey=context(profile());
  host.addEventListener('box:profile',()=>{const next=context(profile());if(next!==contextKey){contextKey=next;invalidate();}else paint();});
  for(const type of ['box:logout','box:scenechanged'])host.addEventListener(type,invalidate);
  host.addEventListener('pagehide',()=>{pageClosed=true;invalidate();});
  host.addEventListener('pageshow',event=>{if(!event.persisted||!pageClosed)return;pageClosed=false;invalidate();if(profile()?.account)refresh().catch(()=>{});});
  if(root!==host)root.addEventListener('pagehide',close);
  host.addEventListener('keydown',event=>{if(!modal)return;if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}else if(event.key==='Tab'){const choices=[modal.input,modal.submit,modal.retry,modal.refresh,modal.close].filter(e=>!e.disabled&&!e.hidden),at=choices.indexOf(doc.activeElement);event.preventDefault();choices[(at+(event.shiftKey?-1:1)+choices.length)%choices.length]?.focus?.();}});
  const service={capture,accept,refresh,open,close,uuid,subscribe,setOperationPending,reserveOperation,get state(){return state();},get snapshot(){return current();},get status(){return pending()||operationPending()?'pending':status;}};
  host.BoxCrystals=service;root.BoxCrystals=service;
})(window);
