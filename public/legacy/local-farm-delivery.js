/* The original delivery map/order composition is reconstructed from s/t/v
 * recording frames. Inventory, batch prices and favor come only from the API. */
(function(root){
  'use strict';
  const ART='/legacy/life/';
  const PAGES=new Set(['nnxz','suburb','balabu-west','balabu-east','mariana']);
  const PORTRAITS=Object.freeze({nnxz_1:0,nongse_1:1});
  // All paths below belong to the bundled atlas, never to an order payload.
  const CHARACTERS=new Map(Object.entries({
    panda:'panda',wangfu:'wangfu-stall',kela:'kela-classic',gaga:'gaga',agua:'agua-classic',qidada:'qidada',baoyilong:'baoyilong-classic',
    louis88:'louis88',jiujiu:'jiujiu',emeimei:'emeimei-classic',qiangqiang:'qiangqiang-classic',mimi:'mermaid-mimi'
  }));
  function portraitFor(id){
    const portrait=node('span','fd-portrait');portrait.setAttribute('aria-hidden','true');
    const key=CHARACTERS.get(id);
    if(key){
      const art=key==='panda'?'/legacy/map/npc/panda.png':key==='wangfu-stall'?ART+'wangfu-stall.svg':key==='gaga'?'/legacy/map/npc/gaga.png':'/legacy/world-atlas/assets/characters/'+key+'.png';
      portrait.classList.add('fd-atlas');portrait.style.backgroundImage='url("'+art+'")';
    }else if(Object.hasOwn(PORTRAITS,id))portrait.style.backgroundPosition=PORTRAITS[id]*100+'% 50%';
    else portrait.hidden=true;
    return portrait;
  }
  function requirement(row){
    return (row.introducerName?row.introducerName+'好感':'总好感')+' '+integer(row.requiredFavor);
  }
  function progress(body){
    const panel=node('aside','fd-route');panel.id='farmDeliveryAvailability';body.append(panel);
    if(!Number.isSafeInteger(state?.totalFavor)||!state.accessible){
      panel.textContent='每送一批，商人好感度 +1。';return;
    }
    const locked=state.merchants.filter(row=>row.unlocked===false);
    const next=locked.find(row=>row.pageId===page&&row.introducerName)||
      locked.sort((a,b)=>a.requiredFavor-b.requiredFavor)[0];
    panel.append(node('strong','','总好感 '+integer(state.totalFavor)));
    const stars=page==='suburb'&&state.orders.find(o=>o.id==='guide-panda-26');
    if(stars){
      panel.append(node('span','','Panda神收购满天星 · 库存 '+integer(stars.owned)+' 份 · '+
        (stars.canSell?'可送 '+integer(stars.maxBatches)+' 批':'还缺 '+integer(stars.shortfall)+' 份')));
      return;
    }
    if(!next){panel.append(node('span','','所有商人已解锁'));return;}
    if(next.introducerName){
      panel.append(node('span','',next.introducerName+'好感 '+integer(next.introducerFavor)+' / '+integer(next.requiredFavor)+
        ' · 再送 '+integer(next.remaining)+' 批，介绍'+next.name));
      return;
    }
    const dest=catalog.deliveries.pages.find(p=>p.id===next.pageId)?.name;
    panel.append(node('span','','再送 '+integer(next.remaining)+' 批解锁'+(dest?dest+' · ':'')+next.name));
  }
  let profile=null,account='',owner='',scene='',layer=null,dialog=null,statusNode=null;
  let catalog=null,state=null,page='nnxz',selectedOrder='',choices=null,batches=1,busy=false;
  let generation=0,readVersion=0,catalogTask=null,pollTimer=0,focusBefore=null,initialized=false;
  const tickets=new Map(),shownClips=new Set();
  const orderFilms=new Map([['nnxz_1','cotton'],['nongse_1','cake']]);
  function playOrder(replay=false){
    if(!dialog||busy||!ownFarm()||!root.BoxCinema?.story)return;
    const id=orderFilms.get(order(selectedOrder)?.merchantId),key=account+':'+id;
    if(id&&(replay||!shownClips.has(key))&&root.BoxCinema.story(id,dialog))shownClips.add(key);
  }
  const $=selector=>document.querySelector(selector);
  const number=value=>typeof value==='number'&&Number.isFinite(value)?value:0;
  const integer=value=>Math.max(0,Math.floor(number(value)));
  const currentProfile=()=>root.BoxAPI?.getProfile?.()||profile;
  const currentAccount=()=>String(currentProfile()?.account||'');
  const currentScene=()=>String(root.BoxScenes?.current||root.BoxGame?.scene||scene||currentProfile()?.scene||'');
  const ownFarm=()=>currentScene()==='farm'&&currentAccount()===account&&(!owner||owner===account)&&(!root.BoxFarm?.ownerAccount||String(root.BoxFarm.ownerAccount)===account);
  const live=(epoch,who)=>!!layer&&generation===epoch&&account===who&&currentAccount()===who&&ownFarm();
  function node(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=String(text);return el;}
  function stop(event){event.stopPropagation();}
  function button(text,className,fn){const el=node('button',className,text);el.type='button';el.addEventListener('click',event=>{event.stopPropagation();if(!el.disabled)fn(event);});return el;}
  function report(text,error=false){if(!statusNode)return;statusNode.textContent=String(text||'');statusNode.dataset.error=String(error);statusNode.hidden=!text;}
  function merchant(id){return state?.merchants?.find(row=>String(row.id)===String(id));}
  function order(id){return state?.orders?.find(row=>String(row.id)===String(id));}
  function cropName(id){return catalog?.crops?.find(row=>String(row.id)===String(id))?.name||'农产品';}
  function upper(row){return row?.canSell&&row.unlocked!==false&&merchant(row.merchantId)?.unlocked!==false?Math.min(99,integer(row.maxBatches),Math.floor(integer(row.owned)/Math.max(1,integer(row.batchQuantity)))):0;}
  function picture(id){const el=node('span','fd-crop');el.setAttribute('aria-hidden','true');const key=String(id)==='22000001'?1:String(id)==='22000002'?0:String(id)==='22000004'?2:String(id)==='22000005'?3:null;
    if(String(id)==='22000026'){
      el.style.backgroundImage='url("'+ART+'market/produce-stars.svg")';el.style.backgroundPosition='center';el.style.backgroundSize='contain';
    }else if(key!==null){el.style.backgroundImage='url("'+ART+'crops.png")';el.style.backgroundPosition=(key*100/3)+'% 100%';}
    else{const crop=catalog?.crops?.find(row=>String(row.id)===String(id));if(Number.isInteger(crop?.artIndex)){el.style.backgroundImage='url("'+ART+'extended-crops.png")';el.style.backgroundSize='800% 600%';el.style.backgroundPosition=(crop.artIndex%8*100/7)+'% '+Math.floor(crop.artIndex/8)*20+'%';}}
    return el;
  }
  let prize=null,prizeTimer=0,payout=null,payoutTimer=0;
  function clearPayout(){clearTimeout(payoutTimer);payoutTimer=0;payout?.remove();payout=null;}
  function dismissPrize(restoreFocus=true){
    if(!prize)return;
    clearTimeout(prizeTimer);prizeTimer=0;
    if(restoreFocus&&!root.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
      clearPayout();payout=node('div','fd-payout fd-winnings');payout.setAttribute('aria-hidden','true');
      // Move the existing icons, rather than rebuilding rewards from local prices.
      for(const row of prize.querySelectorAll('.mission-won')){
        const icon=row.querySelector('.mission-won-img'),amount=row.querySelector('b')?.textContent;
        if(!icon||!amount)continue;
        const line=node('span','fd-earned');line.append(icon,document.createTextNode('+'+amount));payout.append(line);
      }
      layer.append(payout);payoutTimer=setTimeout(clearPayout,2660);
    }
    prize.remove();prize=null;
    if(layer)for(const child of layer.children)child.inert=false;
    if(restoreFocus){dialog?.focus({preventScroll:true});schedulePoll();}
  }
  function showReceipt(data){
    if(data.replayed!==false||!data.receiptId||data.sale.id!==data.receiptId)return;
    clearPayout();
    const reduced=root.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const card=data.missions&&root.BoxMissions?.deliveryReceipt?.(data,()=>dismissPrize());
    if(card){
      clearPoll();prize=node('div','mission-prize-cover fd-prize');
      prize.setAttribute('role','dialog');prize.setAttribute('aria-modal','true');prize.setAttribute('aria-label','传说中七色花 · 任务完成');
      for(const child of layer.children)child.inert=true;
      prize.append(card);layer.append(prize);card.querySelector('button')?.focus({preventScroll:true});
      // Keep the card available for keyboard/touch dismissal with reduced motion.
      if(!reduced)prizeTimer=setTimeout(()=>dismissPrize(),2650);
    }
    if(reduced)return;
    const rows=[['favor',data.sale.favorDelta],['coins',data.sale.coins],['crystals',data.sale.crystals]];
    payout=node('div','fd-payout');payout.setAttribute('aria-hidden','true');
    for(const [key,amount] of rows){
      if(!Number.isSafeInteger(amount)||amount<=0)continue;
      const line=node('span','fd-payout-'+key);
      line.append(node('i','',key==='favor'?'♥':''),document.createTextNode('+'+amount));payout.append(line);
    }
    layer.append(payout);payoutTimer=setTimeout(clearPayout,2300);
  }
  function clearPoll(){clearTimeout(pollTimer);pollTimer=0;}
  function schedulePoll(){clearPoll();if(layer&&!prize)pollTimer=setTimeout(async()=>{pollTimer=0;if(layer&&!busy&&!choices&&!dialog)await refresh();if(layer)schedulePoll();},15000);}
  function closeOrder(){choices?.remove();choices=null;shadeMap(false);root.BoxCinema?.dismissStory?.(dialog);dialog?.remove();dialog=null;selectedOrder='';batches=1;}
  function close(){generation++;readVersion++;clearPoll();dismissPrize(false);clearPayout();closeOrder();layer?.remove();layer=null;statusNode=null;state=null;busy=false;const focus=focusBefore;focusBefore=null;if(focus?.isConnected)focus.focus({preventScroll:true});}
  function accept(data){
    const next=data?.delivery;
    if(!next||String(next.owner?.account)!==account)throw Error('收购状态与当前农场不匹配，请重新打开');
    if(data.profile&&String(data.profile.account)!==account)throw Error('收购状态与当前账号不匹配');
    const latest=currentProfile();
    if(data.profile&&Number.isInteger(latest?.revision)&&Number.isInteger(data.profile.revision)&&data.profile.revision<latest.revision)return false;
    profile=data.profile?(root.BoxAPI.adopt?.(data.profile)||currentProfile()||data.profile):latest;
    state={...next,merchants:Array.isArray(next.merchants)?next.merchants:[],orders:Array.isArray(next.orders)?next.orders:[]};
    renderMap();if(dialog)renderOrder();return true;
  }
  async function loadCatalog(){
    if(catalog)return catalog;
    if(!catalogTask)catalogTask=root.BoxAPI.request('/api/life/catalog',{adoptProfile:false}).then(data=>{
      const pages=data.deliveries?.pages;
      if(!Array.isArray(pages)||!pages.some(row=>row.id==='nnxz'))throw Error('收购地图目录暂时无法读取');
      catalog={crops:Array.isArray(data.crops)?data.crops:[],deliveries:{...data.deliveries,pages:pages.filter(row=>PAGES.has(String(row.id)))}};return catalog;
    }).catch(error=>{catalogTask=null;throw error;});return catalogTask;
  }
  async function refresh({retry=false}={}){
    if(!layer||busy||prize||choices||!ownFarm())return null;
    const epoch=generation,who=account,version=++readVersion;
    try{
      await loadCatalog();if(!live(epoch,who)||version!==readVersion)return null;
      const data=await root.BoxAPI.request('/api/farm/deliveries',{adoptProfile:false});
      if(!live(epoch,who)||version!==readVersion)return null;
      if(!accept(data)){if(!retry)return refresh({retry:true});report('收购状态正在更新，请重试',true);return null;}
      report(state.accessible?'':'请回到自己的农场进行送货',!state.accessible);return data;
    }catch(error){if(live(epoch,who)&&version===readVersion){report(error.message||'收购地图读取失败，请重试',true);renderMap();}return null;}
  }
  function renderMap(){
    if(!layer)return;const body=$('#farmDeliveryMap');body.replaceChildren();
    const tabs=node('nav','fd-tabs');tabs.setAttribute('aria-label','送货目的地');
    for(const entry of catalog?.deliveries?.pages||[]){const tab=button(entry.name,'fd-tab',()=>{if(busy)return;page=String(entry.id);closeOrder();report('');renderMap();});tab.dataset.page=String(entry.id);tab.setAttribute('aria-pressed',String(page===entry.id));tab.disabled=busy;tabs.append(tab);}
    const exit=button('×','fd-map-close',close);exit.setAttribute('aria-label','关闭送货地图');body.append(tabs,exit);
    const map=node('div','fd-map-picture');map.dataset.page=page;body.append(map);
    progress(body);
    if(!catalog){body.append(node('p','fd-map-empty','正在读取收购地图…'));return;}
    if(!state){body.append(node('p','fd-map-empty','正在读取你的农产品库存…'));return;}
    if(!state.accessible){body.append(node('p','fd-map-empty','请回到自己的农场进行送货'));return;}
    const merchants=state.merchants.filter(row=>String(row.pageId)===page);
    if(!merchants.length){body.append(node('p','fd-map-empty','这里暂时没有可收购的订单'));return;}
    const list=node('div','fd-merchants');list.dataset.distant=String(page!=='nnxz');
    for(const [index,row] of merchants.entries()){
      const locked=row.unlocked===false;
      const choice=button('','fd-merchant',()=>selectMerchant(String(row.id)));choice.dataset.locked=String(locked);choice.dataset.merchant=String(row.id);choice.setAttribute('aria-label',locked?row.name+'，'+requirement(row)+' 解锁，查看需求':'向'+String(row.name)+'出售农产品');choice.disabled=busy;
      const portrait=portraitFor(row.id);
      const tip=node('span','fd-merchant-tip');tip.id='farmDeliveryMerchantTip'+index;tip.hidden=true;tip.setAttribute('role','tooltip');tip.append(node('strong','',row.name),node('span','','好感度：'+integer(row.favor)));
      if(locked)tip.append(node('span','',requirement(row)+' 解锁，还差 '+integer(row.remaining)+' 批'));
      if(row.legacyAccess)tip.append(node('span','','已保留旧农场的收购资格'));
      if(row.id==='panda')tip.append(node('span','','满天星 · 数量和价格为本地复原'));
      if(row.special)tip.append(node('span','','特殊顾客 · 高于市场卖价'));
      const orders=state.orders.filter(entry=>String(entry.merchantId)===String(row.id));
      for(const entry of orders)tip.append(node('span','fd-merchant-tip-order',cropName(entry.cropId)+' · 每批 '+integer(entry.batchQuantity)+' 个 · 单价 '+number(entry.unitPrice)+' 盒币/个'+(entry.crystalsPerBatch?' · 魔法水晶 +'+integer(entry.crystalsPerBatch):'')));
      if(!orders.length)tip.append(node('span','','暂时没有收购订单'));
      let hovered=false,focused=false;const showTip=()=>{tip.hidden=busy||(!hovered&&!focused);};
      choice.addEventListener('mouseenter',()=>{hovered=true;showTip();});choice.addEventListener('mouseleave',()=>{hovered=false;showTip();});choice.addEventListener('focus',()=>{focused=true;showTip();});choice.addEventListener('blur',()=>{focused=false;showTip();});
      choice.setAttribute('aria-describedby',tip.id);choice.append(portrait,node('strong','fd-merchant-name',row.name),node('span','fd-merchant-favor',locked?requirement(row)+' 解锁':'好感度 '+integer(row.favor)),tip);list.append(choice);
    }
    body.append(list);
  }
  function selectMerchant(id){
    if(busy||!state?.accessible)return;const rows=state.orders.filter(row=>String(row.merchantId)===id);
    if(!rows.length){report('这位商人暂时没有收购订单');return;}
    const person=merchant(id);if(!person||person.pageId!==page)return;
    if(person.introducerName)rows.sort((a,b)=>Number(!!b.source?.productAssignmentConfirmed)-Number(!!a.source?.productAssignmentConfirmed));
    const locked=person.unlocked===false;
    if(rows.length===1&&!locked){showOrder(String(rows[0].id));return;}
    closeOrder();readVersion++;
    choices=node('section','fd-order-choices');choices.setAttribute('role','dialog');choices.setAttribute('aria-modal','true');
    choices.setAttribute('aria-label','选择收购订单');choices.tabIndex=-1;
    choices.append(node('strong','fd-choices-name',person.name+' · 好感度 '+integer(person.favor)));
    choices.append(node('p','fd-choices-legend',locked?
      (person.introducerName?person.introducerName+'好感':'总好感')+'达到 '+integer(person.requiredFavor)+' 解锁，还差 '+integer(person.remaining)+' 批。':
      person.special?'特殊顾客 · 高于市场卖价，数量和价格为本地复原。':
      person.id==='kela'?'气球草是攻略收购品，其余沿用本地订单。':'选一笔订单，查看收购批数和收益。'));
    for(const row of rows){
      const choose=button('','fd-pick',()=>showOrder(String(row.id)));
      const item=node('span','fd-pick-name',cropName(row.cropId)+' × '+integer(row.batchQuantity));
      item.append(node('small','','每批 '+integer(row.coinsPerBatch)+' 盒币 · '+integer(row.crystalsPerBatch)+' 魔法水晶'));
      const stock=node('strong',row.shortfall?'':'fd-ready',row.shortfall?'缺 '+integer(row.shortfall):'库存 '+integer(row.owned));
      choose.append(picture(row.cropId),item,stock);choose.disabled=locked||row.unlocked===false;choices.append(choose);
    }
    choices.append(button('返回','fd-orange',()=>{closeOrder();refocus(id);}));
    layer.append(choices);shadeMap(true);choices.focus({preventScroll:true});report('');
  }
  function refocus(id){
    const btn=Array.from($('#farmDeliveryMap')?.querySelectorAll('.fd-merchant')||[]).find(row=>row.dataset.merchant===id);
    btn?.focus({preventScroll:true});
  }
  function shadeMap(on){
    const map=$('#farmDeliveryMap');if(!map)return;
    if(on)map.setAttribute('aria-hidden','true');else map.removeAttribute('aria-hidden');
    map.inert=on;
  }
  function showOrder(id){
    if(order(id)?.unlocked===false||merchant(order(id)?.merchantId)?.unlocked===false||!order(id)||busy||prize)return;closeOrder();clearPayout();if(statusNode?.dataset.error==='false')report('');selectedOrder=id;batches=1;dialog=node('form','fd-order');dialog.id='farmDeliveryOrder';dialog.tabIndex=-1;dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','农产品收购');dialog.addEventListener('pointerdown',stop);dialog.addEventListener('click',stop);dialog.addEventListener('submit',event=>{event.preventDefault();event.stopPropagation();sell();});layer.append(dialog);shadeMap(true);renderOrder();dialog.focus({preventScroll:true});playOrder();
  }
  function renderOrder(){
    if(!dialog)return;const row=order(selectedOrder),person=merchant(row?.merchantId);if(!row||!person){closeOrder();return;}
    dialog.replaceChildren();dialog.dataset.merchant=String(person.id);const cap=upper(row);batches=Math.max(1,Math.min(batches,cap||1));
    dialog.dataset.route=String(CHARACTERS.has(person.id));
    if(CHARACTERS.has(person.id))dialog.append(portraitFor(person.id));
    if(person.id==='panda')dialog.append(node('small','fd-offer-note','本地收购价 · 每批另赠 '+integer(row.crystalsPerBatch)+' 魔法水晶'));
    const favor=node('div','fd-favor');favor.append(node('strong','','好感度'),node('span','',integer(person.favor)));dialog.append(favor);
    const preview=node('div','fd-preview');preview.append(picture(row.cropId),node('p','fd-order-product',cropName(row.cropId)+'×'+integer(row.batchQuantity)+(integer(row.shortfall)?'（缺'+integer(row.shortfall)+'）':'')));dialog.append(preview);
    const sentence=node('p','fd-price');sentence.append(node('strong','',person.name),document.createTextNode(' 希望以 '),node('b','',number(row.unitPrice)),document.createTextNode(' 盒币/个的价格进行收购。'));dialog.append(sentence);
    const controls=node('div','fd-quantity');const minus=button('−','fd-step',()=>setBatches(batches-1));minus.setAttribute('aria-label','减少收购批数');minus.disabled=busy||batches<=1;
    const input=node('input','fd-batches');input.type='number';input.min='1';input.max=String(cap||1);input.step='1';input.value=String(batches);input.setAttribute('aria-label','收购批数');input.disabled=busy||!cap;input.addEventListener('change',()=>setBatches(Number(input.value)));input.addEventListener('input',()=>{const value=Number(input.value);if(Number.isInteger(value)&&value>=1&&value<=cap){batches=value;renderTotals();}});
    const plus=button('+','fd-step',()=>setBatches(batches+1));plus.setAttribute('aria-label','增加收购批数');plus.disabled=busy||!cap||batches>=cap;
    const max=button('最大','fd-orange fd-max',()=>setBatches(cap));max.disabled=busy||!cap;controls.append(minus,input,plus,node('span','','× '+integer(row.batchQuantity)),max);dialog.append(controls);
    const totals=node('div','fd-totals');totals.append(node('span','fd-total-quantity',''),node('span','fd-total-coins',''));dialog.append(totals);
    const stock=node('p','fd-stock','');dialog.append(stock);renderTotals();
    const actions=node('div','fd-actions');const submit=node('button','fd-orange fd-submit',busy?'出售中…':'出售');submit.type='submit';submit.disabled=busy||!cap||!state.accessible;actions.append(submit,button('取消','fd-orange',()=>{if(!busy){closeOrder();}}));actions.lastChild.disabled=busy;dialog.append(actions);
    const exit=button('','fd-order-close',()=>{if(!busy){closeOrder();}});exit.setAttribute('aria-label','关闭收购订单');exit.disabled=busy;dialog.append(exit);
    if(root.BoxCinema?.story&&orderFilms.has(person.id)){
      const movie=button('重看故事','fd-replay',()=>playOrder(true));movie.disabled=busy;dialog.append(movie);
    }
    const message=node('p','fd-order-status');message.setAttribute('aria-live','polite');message.textContent=person.unlocked===false?'该商人还没解锁':!cap?'物品不足，无法出售':'';dialog.append(message);
  }
  function renderTotals(){const row=order(selectedOrder);if(!row||!dialog)return;const count=integer(row.batchQuantity)*batches,coins=number(row.coinsPerBatch)*batches;dialog.querySelector('.fd-total-quantity').textContent='出售总数：'+count;dialog.querySelector('.fd-total-coins').textContent=(CHARACTERS.has(row.merchantId)?'获得盒币：':'获得金币：')+coins;
    dialog.querySelector('.fd-stock').textContent='现有 '+integer(row.owned)+' 个'+(row.crystalsPerBatch?' · 魔法水晶 +'+integer(row.crystalsPerBatch)*batches:'');
  }
  function setBatches(value){if(busy||!dialog)return;const cap=upper(order(selectedOrder));batches=Math.max(1,Math.min(Number.isInteger(value)?value:1,cap||1));renderOrder();}
  async function sell(){
    const row=order(selectedOrder),cap=upper(row);if(busy||prize||!dialog||!ownFarm()||!state?.accessible||!row)return false;
    const input=dialog.querySelector('.fd-batches'),count=Number(input?.value);if(!Number.isInteger(count)||count<1||count>cap){dialog.querySelector('.fd-order-status').textContent=cap?'请输入 1～'+cap+' 批':'物品不足，无法出售';return false;}
    batches=count;const epoch=generation,who=account,id=selectedOrder,key=who+':'+id+':'+count;
    let requestId=tickets.get(key);if(!requestId){requestId=root.crypto.randomUUID();tickets.set(key,requestId);}
    busy=true;readVersion++;renderMap();renderOrder();const version=readVersion;let stale=false,sold=null;
    try{
      const result=await root.BoxAPI.request('/api/farm/deliveries',{method:'POST',body:{orderId:id,batches:count,requestId},adoptProfile:false});
      if(!live(epoch,who)||version!==readVersion)return true;
      if(!result.sale||String(result.sale.requestId)!==requestId||String(result.sale.orderId)!==id||integer(result.sale.batches)!==count||(result.receiptId!==undefined&&result.receiptId!==result.sale.id))throw Error('没有收到有效的收购回执，请重试');
      const r=result.sale.sports;
      if(r!==undefined&&(!r||r.kind!=='delivery'||r.itemId!=='60013'||!result.receiptId||r.source!==result.receiptId||
        !Number.isSafeInteger(r.week)||!Number.isSafeInteger(result.sale.createdAt)||
        result.sale.createdAt<r.week+2*86400000||result.sale.createdAt>=r.week+4*86400000||
        !Number.isSafeInteger(r.amount)||r.amount<1||r.amount!==result.sale.coins||
        !Number.isSafeInteger(r.total)||r.total<r.amount||!Number.isSafeInteger(r.plays)||r.plays<1||
        typeof result.replayed!=='boolean'))throw Error('没有收到有效的团结圈圈回执，请重试');
      stale=!accept(result);tickets.delete(key);
      if(!stale){
        sold=result;
        const points=!r?'':result.replayed?' · 原单已记团结圈圈 '+r.amount+' 个':' · 团结圈圈 +'+r.amount;
        if(result.missionPending)report('已送货'+points+'。'+result.missionPending+'。奖励可在任务书补领。',true);
        else report((result.message||'出售成功，获得 '+number(result.sale.coins)+' 盒币，好感度增加 '+integer(result.sale.favorDelta))+points);
      }
      return true;
    }catch(error){if(live(epoch,who)&&version===readVersion){const message=error.message||'出售暂时没有收到回执，请重试';if(dialog)dialog.querySelector('.fd-order-status').textContent=message;report(message,true);if(['DELIVERY_PRODUCE_REQUIRED','DELIVERY_FAVOR_LIMIT','DELIVERY_MERCHANT_LOCKED'].includes(error.code))stale=true;}return false;
    }finally{
      if(live(epoch,who)&&version===readVersion){busy=false;const text=dialog?.querySelector('.fd-order-status')?.textContent;renderMap();renderOrder();
        if(dialog&&sold){
          const note=dialog.querySelector('.fd-order-status'),points=sold.sale.sports;
          note.dataset.delivered='true';
          note.textContent=(sold.replayed?'原单已送达':'已送达 '+sold.sale.batches+' 批')+
            (points?' · 团结圈圈 '+(sold.replayed?'已记 ':'+')+points.amount:'');
        }else if(text&&dialog)dialog.querySelector('.fd-order-status').textContent=text;
        if(stale)await refresh();
        if(live(epoch,who)){root.BoxFarm?.refresh?.();schedulePoll();if(sold)showReceipt(sold);}
      }
    }
  }
  async function open(target){
    if(!initialized)init();if(!ownFarm())return false;root.BoxGame?.stop?.();root.BoxFarmGuide?.close?.();root.BoxFarm?.close?.();
    if(layer){await refresh();return true;}
    page=target==='panda'?'suburb':'nnxz';focusBefore=document.activeElement;layer=node('section','fd-layer');layer.id='farmDeliveryLayer';layer.setAttribute('role','dialog');layer.setAttribute('aria-label','农场送货');layer.setAttribute('aria-describedby','farmDeliveryAvailability');layer.addEventListener('pointerdown',stop);layer.addEventListener('click',stop);
    const body=node('div','fd-map','');body.id='farmDeliveryMap';statusNode=node('p','fd-status');statusNode.setAttribute('aria-live','polite');const retry=button('刷新','fd-refresh',()=>{if(!busy)refresh();});layer.append(body,statusNode,retry);($('#mapContainer')||document.body).append(layer);
    const current=layer;renderMap();await refresh();
    if(layer!==current)return false;
    if(target==='panda'&&page==='suburb'&&state?.accessible&&!dialog&&!choices)refocus('panda');
    schedulePoll();return true;
  }
  function sceneChanged(id){scene=String(id||'');if(scene!=='farm')close();}
  function setOwner(value){const next=value?String(value):'';if(next!==owner){owner=next;close();}}
  function handleHotspot(id){if(!['farmDelivery','farmTruck'].includes(id))return false;open();return true;}
  function init(options={}){const next=options.profile||currentProfile();if(!next?.account)return false;if(account&&account!==String(next.account)){close();tickets.clear();catalog=null;catalogTask=null;owner='';}profile=next;account=String(next.account);scene=String(next.scene||scene);initialized=true;return true;}
  root.addEventListener('box:scenechanged',event=>sceneChanged(event.detail?.id));
  root.addEventListener('box:profile',event=>{const value=event.detail?.profile||event.detail;if(value?.account&&String(value.account)!==account){close();tickets.clear();owner='';init({profile:value});}});
  for(const event of ['pagehide','box:logout'])root.addEventListener(event,()=>{close();tickets.clear();initialized=false;});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&layer){event.stopPropagation();if(prize)dismissPrize();else if((dialog||choices)&&!busy){closeOrder();}else if(!busy)close();}});
  root.BoxFarmDelivery={init,open,close,refresh,sceneChanged,setOwner,handleHotspot,get visible(){return !!layer;}};
})(window);
