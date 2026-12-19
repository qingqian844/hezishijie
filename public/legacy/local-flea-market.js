/* Authenticated local flea transactions. All stock, wallet and pitch receipts
   come from the server. The supplied source layout remains a visual reference. */
(function(root){
 'use strict';
 const PATH='/api/flea',RULES='local-flea-market-v1',CATEGORIES=['items','gems','furniture','caps','transports'];
 let config={},initialized=false,actorProfile={},bound=null,leaving=false,opened=false,scopeGeneration=0,viewGeneration=0,renderGeneration=0;
 let layer=null,panel=null,focusBefore=null,layout=null,layoutLoad=null,data=null,catalog=null,slot=0,stallId='',notice='',failed=false;
 let readController=null,writeController=null,readTask=null,writeBusy=false,readSerial=0,acceptedSerial=0,acceptedTime=-1,poll=0;
 let desk=null,returnGrid=null,seeking=false,targetListing='';
 const floors=new Map();let leftCategory='tool',rightCategory='tool',leftPage=1,rightPage=1,selectedListing='',restock=null,quantity='1',price='',signDraft='',confirmation=null,shelfReceipt='';
 const profile=()=>root.BoxAPI?.getProfile?.()||actorProfile;
 const node=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls||'';if(text!==undefined)el.textContent=String(text);return el;};
 function scope(){const p=profile()||{},scene=String(root.BoxScenes?.current||p.scene||''),match=/^shichang(0[1-9]|[1-4][0-9]|50)$/.exec(scene);return {actor:String(p.account||''),server:Number(p.server)||1,scene,zone:match?Number(match[1]):0,owner:String(p.visitOwner||p.account||'')};}
 const equal=(a,b)=>!!a&&!!b&&a.actor===b.actor&&a.server===b.server&&a.scene===b.scene&&a.zone===b.zone&&a.owner===b.owner;
 const key=()=>bound.actor+'|'+bound.server+'|'+bound.zone;
 const valid=(token=scopeGeneration,view=viewGeneration,needPanel=true)=>!leaving&&(!needPanel||opened)&&token===scopeGeneration&&view===viewGeneration&&bound?.actor&&bound.owner===bound.actor&&bound.zone>0&&equal(bound,scope());
 const safeIcon=src=>typeof src==='string'&&/^\/(?:legacy|map)\//.test(src)?src:'';
 function icon(row,cls){
  let src=safeIcon(row.icon);
  // A multi-direction strip must be windowed, not scaled to show every view.
  if(!src&&row.category==='caps'){
   const video=root.BoxVideoWear?.icon?.(row.itemId);
   if(video?.frame){
    const el=node('span',cls+' flea-market-video-icon');el.setAttribute('aria-label',row.name);el.setAttribute('role','img');
    const f=video.frame,scale=Math.max(f.width,f.height);
    Object.assign(el.style,{backgroundImage:'url("/legacy/'+video.src+'")',backgroundRepeat:'no-repeat',
      backgroundSize:(f.sheetWidth/scale*100)+'% '+(f.height/scale*100)+'%',
      backgroundPosition:((scale-f.width)/(scale-f.sheetWidth)*50)+'% 50%',clipPath:'inset(0 '+(50-50*f.width/scale)+'%)'});
    return el;
   }
  }
  if(!src&&['caps','transports'].includes(row.category)){const described=root.BoxInventory?.describeHat?.(row.itemId,0);if(described?.src){const local=described.src.startsWith('/')?described.src:'/legacy/'+described.src;if(safeIcon(local))src=local;}}
  if(!src&&row.category==='furniture'){
   const ids=['14017','14021','14026','14020','14039','14001'],index=ids.indexOf(row.itemId),individual={'14196':'/legacy/life/reindeer-bed-v1.png','14369':'/legacy/life/episode2/candle-floor-v1.png'},shop=['14398','14397','14396','14389','14388','14379','14369','14350','14342','14341','14347','14345','14344','14343','14340','14337','14336','14334','14333'];
   if(index>=0){const el=node('span',cls+' flea-market-furniture-atlas');el.setAttribute('aria-label',row.name);el.style.backgroundPosition=(index%3*50)+'% '+(index<3?0:100)+'%';return el;}
   if(individual[row.itemId])src=individual[row.itemId];else if(shop.includes(row.itemId)){const i=shop.indexOf(row.itemId);src='/legacy/life/episode2/shop-'+(i<10?'lights':'decoration')+'-'+String(i%10).padStart(2,'0')+'-v1.png';}
  }
  if(!src&&row.category==='items'){const art={'71000008':4,'71000014':5,'71000017':6,'71000011':6,'71000013':6,'71000015':6,'71000009':6},index=art[row.itemId];if(index!==undefined){const el=node('span',cls+' flea-market-craft-atlas');el.setAttribute('aria-label',row.name);el.style.backgroundPosition=(index%4*100/3)+'% '+(Math.floor(index/4)*100)+'%';return el;}}
  if(!src)return node('span',cls+' flea-market-icon-unavailable');const el=node('img',cls);el.src=src;el.alt=row.name;el.draggable=false;el.addEventListener('error',()=>{el.hidden=true;});return el;
 }
 function place(el,r){Object.assign(el.style,{left:r.x/2+'px',top:r.y/2+'px',width:r.w/2+'px',height:r.h/2+'px'});return el;}
 function btn(cls,label,callback,disabled=false){const el=node('button',cls,label),token=scopeGeneration,view=viewGeneration,render=renderGeneration;el.type='button';el.disabled=disabled||writeBusy;el.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(!el.disabled&&el.isConnected&&valid(token,view)&&render===renderGeneration)callback();});return el;}
 function native(parent,p,widget,sprite,label,callback,disabled=false){const el=place(btn('flea-market-native flea-market-'+widget,label,callback,disabled),p.widgets[widget]);el.setAttribute('aria-label',label);if(sprite&&layout.sprites[sprite]){const r=layout.sprites[sprite];Object.assign(el.style,{backgroundImage:'url(/map/flea/stall_atlas.png)',backgroundSize:'1024px 192px',backgroundPosition:-r.ax/2+'px '+-r.ay/2+'px'});}parent.append(el);return el;}
 function input(cls,value,callback,options={}){const el=node('input',cls);el.type=options.type||'text';el.value=String(value);el.disabled=writeBusy||!!confirmation;Object.assign(el,options);const token=scopeGeneration,view=viewGeneration,render=renderGeneration;el.addEventListener('input',()=>{if(el.isConnected&&!el.disabled&&valid(token,view)&&render===renderGeneration)callback(el.value);});return el;}
 function requestId(){return root.crypto?.randomUUID?.()||('flea-market-'+Date.now()+'-'+Math.random().toString(36).slice(2));}
 function request(url,options,controller){const transport=config.request||root.BoxAPI?.request;if(!transport)throw Error('连接服务器失败，请重新读取');return transport(url,{...options,adoptProfile:false,signal:controller.signal});}
 function abortRead(){readSerial++;readController?.abort();readController=null;readTask=null;}
 function close(preserveHall=true){viewGeneration++;renderGeneration++;opened=false;desk=returnGrid=null;seeking=false;targetListing='';clearInterval(poll);poll=0;abortRead();writeController?.abort();writeController=null;writeBusy=false;layer?.remove();layer=panel=null;restock=null;confirmation=null;selectedListing='';shelfReceipt='';notice='';failed=false;if(focusBefore?.isConnected)focusBefore.focus();focusBefore=null;if(preserveHall&&!leaving&&equal(bound,scope()))startPolling();}
 function reconcile(){const next=scope();if(equal(bound,next)&&!leaving)return;close(false);scopeGeneration++;bound=next;data=null;catalog=null;acceptedTime=-1;acceptedSerial=0;if(next.actor&&next.zone&&!leaving){void refreshHall();startPolling();}}
 function startPolling(){clearInterval(poll);poll=0;if(bound?.actor&&bound.zone&&!leaving)poll=setInterval(()=>{reconcile();if(!writeBusy&&!confirmation&&!restock)void refreshHall();},4000);}
 function rowValid(row){return row&&CATEGORIES.includes(row.category)&&typeof row.itemId==='string'&&typeof row.name==='string'&&Number.isSafeInteger(row.quantity)&&row.quantity>=0;}
 function stallValid(value){return value&&typeof value.stallId==='string'&&value.server===bound.server&&Number.isSafeInteger(value.zone)&&value.zone>=1&&value.zone<=50&&Number.isSafeInteger(value.slot)&&value.slot>=1&&value.slot<=20&&typeof value.owner?.account==='string'&&typeof value.owner.name==='string'&&typeof value.sign==='string'&&Array.isArray(value.listings)&&value.listings.every(row=>rowValid(row)&&typeof row.listingId==='string'&&Number.isSafeInteger(row.version)&&row.version>=0&&Number.isSafeInteger(row.remainingQuantity)&&row.remainingQuantity>=0&&row.remainingQuantity<=row.quantity&&Number.isSafeInteger(row.unitPrice)&&row.unitPrice>=1&&row.currency==='coins'&&['active','soldOut','withdrawn'].includes(row.status));}
 function consume(result,serial){
  const state=result?.flea,value=result?.profile,p=profile(),floor=floors.get(key())??-1,revision=Math.max(p?.revision||0,actorProfile.account===bound.actor?actorProfile.revision||0:0);
  if(state?.account!==bound.actor||state.server!==bound.server||state.zone!==bound.zone||state.scene!==bound.scene||state.rulesVersion!==RULES||!Number.isSafeInteger(state.version)||state.version<0||typeof state.rentalOpen!=='boolean'||!Array.isArray(state.slots)||state.slots.length!==20||new Set(state.slots.map(s=>s.slot)).size!==20||!state.slots.every(s=>Number.isSafeInteger(s.slot)&&s.slot>=1&&s.slot<=20&&((s.status==='vacant'&&s.stall===null)||(s.status==='rented'&&stallValid(s.stall)&&s.stall.zone===bound.zone&&s.stall.slot===s.slot)))||!Array.isArray(state.sellable)||!state.sellable.every(row=>rowValid(row)&&Number.isSafeInteger(row.availableQuantity)&&row.availableQuantity>=0&&row.availableQuantity<=row.quantity)||result.catalog?.rulesVersion!==RULES||!Number.isFinite(result.serverTime))throw Error('摊位资料无效，请重新读取');
  if(value?.account!==bound.actor||value.scene!==bound.scene||Number(value.server)!==bound.server||!Number.isSafeInteger(value.revision)||value.revision<revision||state.version<floor||(state.version===floor&&(result.serverTime<acceptedTime||serial<acceptedSerial)))return false;
  data=state;catalog=result.catalog;actorProfile=value;floors.set(key(),state.version);acceptedTime=result.serverTime;acceptedSerial=serial;
  root.BoxFlea?.applyState?.(state);root.BoxAPI?.adopt?.(value);
  if(opened){const s=selectedStall();if(stallId&&s?.stallId!==stallId){stallId=s?.stallId||'';confirmation=null;restock=null;selectedListing='';shelfReceipt='';}if(confirmation&&confirmation.version!==state.version)confirmation=null;render();}return true;
 }
 function fail(error){if(error?.name==='AbortError')return;notice=error?.message||'连接服务器失败，请重新读取';failed=true;render();config.onError?.(error);}
 async function refreshHall(){
  if(!valid(scopeGeneration,viewGeneration,false)||writeBusy)return null;if(readTask)return readTask;const token=scopeGeneration,view=viewGeneration,serial=++readSerial,controller=new AbortController();readController=controller;
  const task=(async()=>{await Promise.resolve();try{
   if(profile()?.scene!==bound?.scene&&root.BoxOnline?.ensureSceneProfile)await root.BoxOnline.ensureSceneProfile({signal:controller.signal,isCurrent:()=>valid(token,view,false)});
   if(controller.signal.aborted||!valid(token,view,false))return null;
   const result=await request(PATH+'?zone='+bound.zone,{},controller);if(controller.signal.aborted||!valid(token,view,false))return null;if(!consume(result,serial)){if(opened)fail(Error('摊位状态已变化，请重新读取'));return null;}return result;}catch(error){if(!controller.signal.aborted&&valid(token,view,false)){if(opened)fail(error);else config.onError?.(error);}return null;}finally{if(readController===controller){readController=null;readTask=null;}}})();readTask=task;return task;
 }
 async function act(action,fields={},quotedVersion){
  if(!valid()||writeBusy||!data)return null;if(quotedVersion!==undefined&&quotedVersion!==data.version){confirmation=null;fail(Error('摊位或报价已变化，请重新确认'));return null;}
  const body={action,zone:bound.zone,requestId:requestId(),expectedVersion:data.version,...fields},token=scopeGeneration,view=viewGeneration,controller=new AbortController();abortRead();const serial=++readSerial;writeController=controller;writeBusy=true;failed=false;notice='';render();
  try{const result=await request(PATH+'/action',{method:'POST',body},controller);if(controller.signal.aborted||!valid(token,view))return null;if(!consume(result,serial)){fail(Error('摊位状态已变化，请重新读取'));return null;}confirmation=null;restock=null;
   if(action==='openShelf')shelfReceipt=result.flea.openReceiptId||'';
   if(action==='rent'){stallId=selectedStall()?.stallId||'';signDraft=selectedStall()?.sign||'';}
   if(action==='setSign')signDraft=selectedStall()?.sign||'';
   if(action==='buy'){shelfReceipt='';notice='购买成功，物品已进入背包';}if(action==='list')notice='上货成功';if(action==='removeListing')notice='已下架，余货已返回背包';if(action==='release'){stallId='';notice='已退租，摊位费不退还';}
   render();return result;
  }catch(error){if(!controller.signal.aborted&&valid(token,view)){fail(error);if(/STALE|QUOTE|RECEIPT|LISTING_VERSION|OPEN_REQUIRED/.test(error?.code||'')){writeBusy=false;confirmation=null;restock=null;shelfReceipt='';await refreshHall();if(valid(token,view)){notice='摊位或报价已变化，请重新打开货架并确认';failed=true;render();}}}return null;
  }finally{if(writeController===controller){writeController=null;writeBusy=false;if(valid(token,view))render();}}
 }
 async function loadLayout(){if(layout)return layout;if(!layoutLoad)layoutLoad=fetch('/map/flea/stall_layout.json',{credentials:'same-origin'}).then(r=>{if(!r.ok||r.redirected)throw Error('摊位面板暂时无法读取');return r.json();}).then(v=>{if(v.atlas?.file!=='stall_atlas.png'||!v.panels?.stall||!v.panels?.buy||!v.panels?.restock)throw Error('摊位面板资料无效');layout=v;return v;}).finally(()=>{layoutLoad=null;});return layoutLoad;}
 function mount(){root.BoxGame?.stop?.();focusBefore=document.activeElement;layer=node('div','flea-market-layer');layer.id='fleaMarketLayer';panel=node('section','flea-market-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.tabIndex=-1;layer.append(panel);(document.querySelector('#mapContainer')||document.body).append(layer);layer.onpointerdown=layer.onmousedown=layer.onclick=e=>e.stopPropagation();layer.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();restock||confirmation?(restock=null,confirmation=null,render()):close();}else if(e.key==='Tab'){const controls=[...layer.querySelectorAll('button,input')].filter(v=>!v.disabled&&!v.hidden);if(!controls.length){e.preventDefault();panel.focus();}else if(e.shiftKey&&(document.activeElement===controls[0]||document.activeElement===panel)){e.preventDefault();controls.at(-1).focus();}else if(!e.shiftKey&&(document.activeElement===controls.at(-1)||document.activeElement===panel)){e.preventDefault();controls[0].focus();}}};panel.focus();}
 function selectedStall(){return data?.slots.find(v=>v.slot===slot)?.stall||null;}
 // Local interpretation of app_312/app_314: a read-only directory of
 // consigned goods. Arriving at a booth still uses the original two opens.
 const shops={gear:['装备格子铺','caps','transports'],props:['道具格子铺','items','gems'],room:['家具','furniture']};
 const categoryName={all:'全部',caps:'盒帽',transports:'交通工具',items:'道具',gems:'矿石',furniture:'家具'};
 const atPicker=()=>bound?.scene==='shichang'&&bound.actor&&bound.owner===bound.actor&&!leaving&&equal(bound,scope());
 const here=(state,token)=>desk===state&&opened&&state.token===token&&atPicker();
 const labelAt=row=>String(row.zone).padStart(2,'0')+'号厅 · '+row.slot+'号摊';
 const positive=(value,max)=>Number.isSafeInteger(value)&&value>0&&value<=max;
 function gridValid(s,result){
  return result?.account===bound.actor&&result.server===bound.server&&result.shop===s.shop&&result.category===s.category&&result.q===s.q&&
   result.sort===s.sort&&result.pageSize===8&&Number.isSafeInteger(result.total)&&result.total>=0&&result.total<=20000&&
   result.pages===Math.max(1,Math.ceil(result.total/8))&&result.page===Math.min(s.page,result.pages)&&
   Array.isArray(result.rows)&&result.rows.length===Math.min(8,result.total-(result.page-1)*8)&&result.rows.every(row=>
    row&&positive(row.zone,50)&&positive(row.slot,20)&&positive(row.unitPrice,1000000)&&positive(row.remainingQuantity,100)&&
    ['stallId','listingId','itemId','name'].every(key=>typeof row[key]==='string'&&row[key].length>0)&&
    shops[s.shop].slice(1).includes(row.category)&&(s.category==='all'||row.category===s.category));
 }
 async function loadGrid(s,change={}){
  if(!here(s,s.token))return;
  abortRead();const controller=new AbortController(),token=++s.token;
  readController=controller;Object.assign(s,{page:1,error:'',result:null},change);drawGrid(s);
  const active=()=>here(s,token)&&!controller.signal.aborted;
  try{
   if(profile()?.scene!=='shichang'&&root.BoxOnline?.ensureSceneProfile)
    await root.BoxOnline.ensureSceneProfile({signal:controller.signal,isCurrent:active});
   if(!active())return;
   const url=PATH+'/grid?shop='+s.shop+'&category='+s.category+'&sort='+s.sort+'&page='+s.page+'&q='+encodeURIComponent(s.q);
   const result=await request(url,{},controller);
   if(!active())return;
   if(!gridValid(s,result))throw Error('格子铺名册已变化，请刷新');
   s.result=result;s.page=result.page;drawGrid(s);
  }catch(error){if(active()){s.error=error?.message||'取货单失败，请刷新';drawGrid(s);}}
  finally{if(readController===controller)readController=null;}
 }
 function openGrid(previous){
  reconcile();if(!atPicker())return false;
  config.closePanels?.();config.stopMovement?.();close(false);
  if(!atPicker())return false;
  opened=true;viewGeneration++;mount();
  const s=desk={shop:'gear',category:'all',q:'',draft:'',sort:'price',page:1,token:0,...previous};
  panel.className='flea-market-panel flea-grid-panel';panel.setAttribute('aria-label','格子铺找货');
  return loadGrid(s,{page:s.page});
 }
 function drawGrid(s){
  const token=s.token,view=++renderGeneration;
  const active=()=>here(s,token)&&renderGeneration===view;
  const choice=(cls,label,fn,disabled=false)=>{
   const el=node('button',cls,label);el.type='button';el.disabled=disabled;
   el.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(!el.disabled&&el.isConnected&&active())fn();});
   return el;
  };
  const tab=(label,selected,change)=>{
   const el=choice('flea-grid-tab',label,()=>loadGrid(s,change));
   el.setAttribute('aria-pressed',String(selected));return el;
  };
  const top=node('div','flea-grid-top'),filters=node('div','flea-grid-filters'),results=node('div','flea-grid-results');
  top.append(node('h2','','格子铺找货'));
  for(const [shop,[label]] of Object.entries(shops))top.append(tab(label,shop===s.shop,{shop,category:'all'}));
  top.append(choice('flea-grid-close','关闭',close));
  const filter=node('input','flea-grid-search');filter.placeholder='商品名或编号';filter.maxLength=24;
  filter.setAttribute('aria-label','商品名或编号');filter.value=s.draft;
  const search=()=>{s.draft=filter.value.trim();return loadGrid(s,{q:s.draft});};
  filter.addEventListener('input',()=>{if(active())s.draft=filter.value;});
  filter.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&active()){e.preventDefault();search();}});
  if(shops[s.shop].length>2){
   for(const category of ['all',...shops[s.shop].slice(1)])filters.append(tab(categoryName[category],category===s.category,{category}));
  }
  filters.append(filter,choice('flea-grid-go','查找',search),
   choice('','清空',()=>loadGrid(s,{q:'',draft:''})),
   tab('低价优先',s.sort==='price',{sort:'price'}),tab('新上架',s.sort==='new',{sort:'new'}));
  const status=node('div','flea-grid-info'),res=s.result;status.setAttribute('role','status');
  status.textContent=s.error||(res?'第 '+bound.server+' 服 · '+(s.q?'“'+s.q+'” · ':'')+res.total+' 条在售 · 点商品去对应摊位，购买前会再次确认':'正在查找本服在售商品…');
  for(const row of res?.rows||[]){
   const el=choice('flea-grid-offer',undefined,()=>visitOffer(s,row));
   el.setAttribute('aria-label','前往'+labelAt(row)+'，'+row.name+'，单价'+row.unitPrice+'盒币，余'+row.remainingQuantity+'件');
   const name=node('b','',row.name);name.title=row.name+' · '+row.itemId;
   el.append(icon(row,'flea-market-icon'),name,node('span','flea-grid-amount',row.unitPrice+' 盒币 / 件'),
    node('small','',categoryName[row.category]+' · 余 '+row.remainingQuantity+' 件'),node('span','flea-grid-address',labelAt(row)+' ›'));
   results.append(el);
  }
  if(!res?.rows.length)results.append(node('p','flea-grid-empty',s.error?'点下方刷新重试':res?
   s.q?'没有找到匹配的商品，试试清空关键词。':'本服该分类暂无在售商品。到有空位的号厅可以登记摆摊。':'正在翻找货单…'));
  const foot=node('div','flea-grid-pages');
  foot.append(choice('','上一页',()=>loadGrid(s,{page:s.page-1}),!res||s.page<=1),
   node('b','',res?s.page+' / '+res.pages:'—'),choice('','下一页',()=>loadGrid(s,{page:s.page+1}),!res||s.page>=res.pages),
   choice('flea-grid-reload','刷新',()=>loadGrid(s,{page:s.page})));
  const typing=document.activeElement?.className==='flea-grid-search';
  panel.replaceChildren(top,filters,status,results,foot);
  if(typing)filter.focus();else panel.focus();
 }
 function travel(source,id,ready){
  const allowed=()=>{const p=scope();return p.actor===source.actor&&p.server===source.server&&p.owner===source.actor;};
  let used=false;
  const ok=root.BoxScenes?.load?.(id,{
   beforeCommit:()=>!used&&allowed()&&scope().scene===source.scene,
   onReady(){
    if(used||!allowed()||scope().scene!==id||opened)return;
    used=true;ready();
   }
  });
  if(ok===false)root.swal?.({title:'格子铺',text:'现在不能前往，请稍后再试。'});
 }
 function visitOffer(s,row){
  const source=scope(),previous={shop:s.shop,category:s.category,sort:s.sort,q:s.q,draft:s.q,page:s.page};
  close(false);
  travel(source,'shichang'+String(row.zone).padStart(2,'0'),()=>openStall(row.zone,row.slot,{row,previous}));
 }
 function matchesOffer(stall,pick){
  const row=pick.row;
  return stall?.stallId===row.stallId&&stall.listings.some(item=>item.listingId===row.listingId&&item.itemId===row.itemId&&
   item.category===row.category&&item.status==='active'&&item.remainingQuantity>0&&item.unitPrice===row.unitPrice);
 }
 function locateOffer(stall,pick){
  const own=stall.owner.account===bound.actor,category=pick.row.category==='furniture'?'furniture':'tool';
  const rows=group(stall.listings.filter(r=>r.status!=='withdrawn'),category);
  const page=1+Math.floor(rows.findIndex(r=>r.listingId===pick.row.listingId)/6);
  if(own){leftCategory=category;leftPage=page;}
  else{rightCategory=category;rightPage=page;selectedListing=pick.row.listingId;}
  targetListing=pick.row.listingId;
  notice=own?'我的在售商品：'+pick.row.name:'已找到 '+pick.row.name+'，请核对单价和数量';
 }
 function backToGrid(){
  const previous=returnGrid,source=scope();close(false);
  travel(source,'shichang',()=>openGrid(previous));
 }
 async function openStall(zone,number,pick=null){
  config.closePanels?.();config.stopMovement?.();reconcile();
  if(leaving||!bound?.actor||bound.owner!==bound.actor||bound.zone!==Number(zone)||!Number.isSafeInteger(number)||number<1||number>20)return false;
  close(false);opened=true;slot=number;stallId='';leftCategory=rightCategory='tool';leftPage=rightPage=1;
  quantity='1';price='';signDraft='';bound=scope();returnGrid=pick?.previous||null;seeking=!!pick;
  viewGeneration++;mount();render();const token=scopeGeneration,view=viewGeneration;
  const current=()=>valid(token,view);
  const check=()=>{
   if(!current())return false;
   if(!pick||matchesOffer(selectedStall(),pick))return true;
   notice='这件商品已经售出、下架或摊位已变，请返回格子铺刷新。';failed=true;render();return false;
  };
  try{
   await loadLayout();if(!current())return false;
   const state=await refreshHall();if(!state||!check())return false;
   if(!await act('openStall',{slot})||!check())return false;
   const stall=selectedStall();stallId=stall?.stallId||'';signDraft=stall?.sign||'';
   if(stall&&stall.owner.account!==bound.actor){
    if(!await act('openShelf',{stallId})||!check())return false;
   }
   if(!current())return false;
   if(pick)locateOffer(selectedStall(),pick);
   seeking=false;render();startPolling();return true;
  }catch(error){if(current())fail(error);return false;}
 }
 async function openShelf(zone,id){reconcile();if(bound?.zone!==Number(zone))return false;const result=await refreshHall();if(!result)return false;const row=data.slots.find(s=>s.stall?.stallId===id);return row?openStall(zone,row.slot):false;}
 function group(rows,category){return rows.filter(row=>category==='furniture'?row.category==='furniture':row.category!=='furniture');}
 function currentListing(){return selectedStall()?.listings.find(row=>row.listingId===selectedListing&&row.status!=='withdrawn')||null;}
 const int=(value,max)=>/^\d+$/.test(String(value))&&Number.isSafeInteger(Number(value))&&Number(value)>=1&&Number(value)<=max?Number(value):null;
 function amountInput(parent,p,widget,max){const el=place(input('flea-market-quantity',quantity,v=>{quantity=v;updateQuote();},{inputMode:'numeric',maxLength:3}),p.keep[widget]);el.setAttribute('aria-label','数量');parent.append(el);const change=d=>{quantity=String(Math.max(1,Math.min(max,(Number(quantity)||1)+d)));render();};native(parent,p,'minus',p===layout.panels.restock?'restock_minus':'buy_minus','减少数量',()=>change(-1),!!confirmation);native(parent,p,'plus',p===layout.panels.restock?'restock_plus':'buy_plus','增加数量',()=>change(1),!!confirmation);}
 function cover(parent,p,r,srcX=245){const el=place(node('i','flea-market-cover'),r);Object.assign(el.style,{backgroundImage:'url(/map/flea/'+p.bg.file+')',backgroundSize:p.bg.w/2+'px '+p.bg.h/2+'px',backgroundPosition:-srcX+'px '+-r.y/2+'px'});parent.append(el);}
 function tabs(parent,p,side,selected,change){
  const own=p===layout.panels.stall,tool=own?'tab_tool_'+side:'tab_tool',furn=own?'tab_furn_'+side:'tab_furn';
  // The panel already contains the complete tabs. Atlas crops include adjoining
  // paper/wood, so keep transparent hit areas and the reference's rounded dimmer.
  for(const [value,widget] of [['tool',tool],['furniture',furn]]){
   const el=native(parent,p,widget,null,value==='tool'?'道具':'家具',()=>change(value),!!confirmation);
   el.dataset.category=value;el.className+=' flea-market-tab'+(selected===value?' flea-market-tab-selected':' flea-market-tab-inactive');
   el.setAttribute('aria-pressed',String(selected===value));
  }
 }
 function pageControls(parent,p,side,page,total,change){const own=p===layout.panels.stall,prev=own?'arr_'+side+'_prev':'arr_prev',next=own?'arr_'+side+'_next':'arr_next',keep=own?'page_'+side:'page';cover(parent,p,p.keep[keep],own?(side==='l'?255:685):740);const text=place(node('b','flea-market-page',page+' / '+total),p.keep[keep]);text.dataset.side=side;parent.append(text);native(parent,p,prev,own?'stall_'+prev:'buy_'+prev,'上一页',()=>change(-1),page<=1||!!confirmation);native(parent,p,next,own?'stall_'+next:'buy_'+next,'下一页',()=>change(1),page>=total||!!confirmation);}
 function tile(row,kind,callback,disabled=false){const el=btn('flea-market-tile flea-market-'+kind+(kind==='inventory'?' flea-market-list-item':''),undefined,callback,disabled||!!confirmation);el.dataset.itemId=row.itemId;el.dataset.category=row.category;if(row.listingId){el.dataset.listingId=row.listingId;
  el.dataset.located=String(row.status==='active'&&row.listingId===(kind==='shelf'?selectedListing:targetListing));}el.append(icon(row,'flea-market-icon'),node('b','flea-market-item-name',row.name),node('span','flea-market-item-count',row.listingId?(row.status==='soldOut'?'已售罄':row.unitPrice+'盒币 × '+row.remainingQuantity):'可用 '+row.availableQuantity));return el;}
 function grid(parent,rows,kind,page,per,callback){const box=node('div','flea-market-grid flea-market-grid-'+kind);box.dataset.side=kind;if(!rows.length)box.append(node('p','flea-market-empty',kind==='inventory'?'背包中暂无可上货物品':'货架为空'));for(const row of rows.slice((page-1)*per,page*per))box.append(tile(row,kind,()=>callback(row),kind==='inventory'&&row.availableQuantity<1));parent.append(box);}
 function quote(kind,fields,text){confirmation={kind,fields,text,version:data.version,stallId:selectedStall()?.stallId||'',slot};render();}
 function confirmRender(){if(!confirmation)return;const box=node('section','flea-market-confirmation');box.setAttribute('role','alertdialog');box.append(node('h2','','系统提示'),node('p','',confirmation.text));const q=confirmation;box.append(btn('flea-market-confirm','确认',()=>{if(q.slot!==slot||q.stallId!==(selectedStall()?.stallId||'')){confirmation=null;fail(Error('摊位已变化，请重新确认'));return;}void act(q.kind,q.fields,q.version);}),btn('flea-market-confirm-cancel','取消',()=>{confirmation=null;render();}));layer.append(box);}
 function renderOwn(stall){const p=layout.panels.stall;panel.className='flea-market-panel flea-market-own';panel.style.backgroundImage='url(/map/flea/'+p.bg.file+')';panel.setAttribute('aria-label','我的摊位');native(panel,p,'close','stall_close','关闭',close);const signOk=()=>!!signDraft.trim()&&Array.from(signDraft.trim()).length<=30&&!/[\u0000-\u001f\u007f]/.test(signDraft);const sign=place(input('flea-market-sign',signDraft,v=>{signDraft=v;const save=panel.querySelector('.flea-market-sign-save');if(save)save.disabled=writeBusy||!!confirmation||!signOk();},{maxLength:60}),p.widgets.sign_input);sign.setAttribute('aria-label','我的招牌');panel.append(sign,btn('flea-market-sign-save','修改招牌',()=>{if(signOk())quote('setSign',{stallId:stall.stallId,sign:signDraft.trim()},'将招牌改为“'+signDraft.trim()+'”？');},!signOk()||!!confirmation));
  tabs(panel,p,'l',leftCategory,value=>{leftCategory=value;leftPage=1;render();});tabs(panel,p,'r',rightCategory,value=>{rightCategory=value;rightPage=1;render();});
  const goods=group(stall.listings.filter(r=>r.status!=='withdrawn'),leftCategory),items=group(data.sellable,rightCategory),lp=Math.max(1,Math.ceil(goods.length/6)),rp=Math.max(1,Math.ceil(items.length/12));leftPage=Math.min(leftPage,lp);rightPage=Math.min(rightPage,rp);
  grid(panel,goods,'own-stock',leftPage,6,row=>{if(row.status==='active')quote('removeListing',{stallId:stall.stallId,listingId:row.listingId},'下架“'+row.name+'”，将 '+row.remainingQuantity+' 件余货放回背包？');});grid(panel,items,'inventory',rightPage,12,row=>{restock={category:row.category,itemId:row.itemId};quantity='1';price='';confirmation=null;render();});
  pageControls(panel,p,'l',leftPage,lp,d=>{leftPage+=d;render();});pageControls(panel,p,'r',rightPage,rp,d=>{rightPage+=d;render();});
  const nativeBtn=native(panel,p,'btn_stall','stall_btn_stall','摆摊',()=>{notice='从右侧背包选择物品上货；点击左侧在售物品可下架';render();});nativeBtn.className+=' flea-market-stall-help';
  panel.append(btn('flea-market-release','空摊退租',()=>quote('release',{stallId:stall.stallId},'退租此空摊？200盒币摊位费不退还。'),stall.listings.some(r=>r.status==='active'&&r.remainingQuantity>0)||!!confirmation));
  panel.append(node('b','flea-market-cash','盒币 '+(profile().coins||0)));
 }
 function renderBuyer(stall){const p=layout.panels.buy;panel.className='flea-market-panel flea-market-buyer';panel.style.backgroundImage='url(/map/flea/'+p.bg.file+')';panel.setAttribute('aria-label',stall.owner.name+'的货架');native(panel,p,'close','buy_close','关闭',close);panel.append(place(node('b','flea-market-seller',stall.owner.name),{x:130,y:24,w:368,h:66}));tabs(panel,p,'b',rightCategory,value=>{rightCategory=value;rightPage=1;selectedListing='';quantity='1';render();});
  const goods=group(stall.listings.filter(r=>r.status!=='withdrawn'),rightCategory),pages=Math.max(1,Math.ceil(goods.length/6));rightPage=Math.min(rightPage,pages);grid(panel,goods,'shelf',rightPage,6,row=>{selectedListing=row.listingId;quantity='1';confirmation=null;render();});pageControls(panel,p,'b',rightPage,pages,d=>{rightPage+=d;selectedListing='';render();});
  const row=currentListing();if(row){const detail=node('div','flea-market-buy-detail');detail.append(icon(row,'flea-market-big-icon'),node('b','',row.name));panel.append(detail);panel.append(place(node('b','flea-market-bubble',row.status==='soldOut'?'已售罄':row.remainingQuantity+' 件'),p.widgets.bubble));}
  amountInput(panel,p,'qty_box',Math.min(100,row?.remainingQuantity||1));panel.append(place(node('b','flea-market-total'),p.widgets.tag),place(node('b','flea-market-cash','盒币 '+(profile().coins||0)),p.keep.cash_ribbon));
  const buy=native(panel,p,'btn_buy','buy_btn_buy','购买',()=>{const item=currentListing(),n=int(quantity,Math.min(100,item?.remainingQuantity||0));if(item&&n)quote('buy',{stallId:stall.stallId,listingId:item.listingId,quantity:n,quotedUnitPrice:item.unitPrice,expectedListingVersion:item.version,openReceiptId:shelfReceipt},'购买 '+item.name+' × '+n+'，单价 '+item.unitPrice+' 盒币，共 '+item.unitPrice*n+' 盒币？');});buy.className+=' flea-market-buy-submit';
  if(!shelfReceipt)panel.append(btn('flea-market-reopen','重新打开货架',()=>{void act('openShelf',{stallId:stall.stallId});}));updateQuote();
 }
 function renderRestock(){const stall=selectedStall(),row=data.sellable.find(r=>r.category===restock.category&&r.itemId===restock.itemId);if(!row||!stall||stall.owner.account!==bound.actor){restock=null;return;}const p=layout.panels.restock,box=node('section','flea-market-restock');box.setAttribute('aria-label','上货');box.style.backgroundImage='url(/map/flea/'+p.bg.file+')';native(box,p,'close','restock_close','关闭上货',()=>{restock=null;confirmation=null;render();});box.append(place(node('b','flea-market-bubble','可用 '+row.availableQuantity+' 件'),p.widgets.bubble));const detail=node('div','flea-market-restock-detail');detail.append(icon(row,'flea-market-big-icon'),node('b','',row.name));box.append(detail);amountInput(box,p,'qty_box',Math.min(100,row.availableQuantity));box.append(place(node('b','flea-market-reference','—'),p.keep.ref_label));const priceInput=place(input('flea-market-price',price,v=>{price=v;updateQuote();},{inputMode:'numeric',maxLength:7}),{x:244,y:908,w:192,h:56});priceInput.setAttribute('aria-label','每件盒币');box.append(priceInput);const list=native(box,p,'btn_restock','restock_btn_restock','上货',()=>{const n=int(quantity,Math.min(100,row.availableQuantity)),unit=int(price,1000000);if(n&&unit)quote('list',{stallId:stall.stallId,category:row.category,itemId:row.itemId,quantity:n,unitPrice:unit},'上货 '+row.name+' × '+n+'，每件 '+unit+' 盒币？');});list.className+=' flea-market-list-submit';layer.append(box);updateQuote();}
 function updateQuote(){if(!layer)return;const stall=selectedStall();if(restock){const row=data?.sellable.find(r=>r.category===restock.category&&r.itemId===restock.itemId),n=int(quantity,Math.min(100,row?.availableQuantity||0)),unit=int(price,1000000),button=layer.querySelector('.flea-market-list-submit');if(button)button.disabled=writeBusy||!!confirmation||!n||!unit;return;}const row=currentListing(),n=int(quantity,Math.min(100,row?.remainingQuantity||0)),total=n&&row?row.unitPrice*n:0,el=layer.querySelector('.flea-market-total'),button=layer.querySelector('.flea-market-buy-submit');if(el)el.textContent=row?row.status==='soldOut'?'已售罄':n?row.unitPrice+' × '+n+' = '+total+' 盒币':'数量须为1–100以内整数':'';if(button)button.disabled=writeBusy||!!confirmation||!row||row.status!=='active'||!n||!shelfReceipt||total>(profile().coins||0)||stall?.owner.account===bound.actor;}
 function render(){if(!opened||!panel||desk)return;renderGeneration++;panel.replaceChildren();for(const el of [...layer.querySelectorAll('.flea-market-restock'),...layer.querySelectorAll('.flea-market-confirmation')])el.remove();
  for(const old of layer.querySelectorAll('.flea-grid-back'))old.remove();
  if(returnGrid)layer.append(btn('flea-grid-back','返回格子铺',backToGrid,!!confirmation||!!restock));
  if(seeking){
   panel.className='flea-market-panel flea-market-loading';
   panel.setAttribute('aria-label','寻找商品');
   panel.append(node('p','',failed?notice:'正在核对货架和商品…'),btn('flea-market-close','关闭',close));
   return;
  }
  if(!layout||!data){panel.className='flea-market-panel flea-market-loading';panel.append(node('p','',failed?notice:'正在读取摊位…'),btn('flea-market-close','关闭',close));if(failed)panel.append(btn('flea-market-retry','重新读取',()=>{void openStall(bound.zone,slot);}));return;}
  const stall=selectedStall();if(!stall){panel.className='flea-market-panel flea-market-registration';panel.setAttribute('aria-label','摊位登记');panel.append(node('h2','','摊位登记'),node('p','flea-market-registration-copy',bound.zone+'号厅 · '+slot+'号摊位，租费200盒币。开放时间9:00–21:00；保留至退租，不退款。'+(data.ownStall?'你已在 '+data.ownStall.zone+'号厅 '+data.ownStall.slot+'号摊位摆摊':'')),node('b','flea-market-cash','盒币 '+(profile().coins||0)));panel.append(btn('flea-market-rent','租下摊位',()=>quote('rent',{slot},'租下 '+bound.zone+'号厅 '+slot+'号摊位？支付 200 盒币，保留至退租且不退款。'),!data.rentalOpen||!!data.ownStall||(profile().coins||0)<200||!!confirmation),btn('flea-market-close','关闭',close));}else if(stall.owner.account===bound.actor)renderOwn(stall);else renderBuyer(stall);
  if(notice){const text=node('p','flea-market-status',notice);text.setAttribute('role','status');panel.append(text);}if(failed)panel.append(btn('flea-market-retry','重新读取',()=>{confirmation=null;restock=null;void refreshHall();}));if(restock)renderRestock();confirmRender();
 }
 function onProfile(value){actorProfile=value||{};reconcile();if(opened&&data)render();}
 function sceneChanged(){leaving=false;reconcile();}
 function init(options={}){config=options;actorProfile=options.profile||profile()||{};if(!initialized){initialized=true;root.addEventListener('box:profile',event=>onProfile(event.detail));root.addEventListener('box:scenechange',()=>{leaving=true;close();scopeGeneration++;});root.addEventListener('box:scenechanged',sceneChanged);root.addEventListener('box:logout',()=>{leaving=true;close();data=null;});root.addEventListener('pagehide',()=>{leaving=true;close();scopeGeneration++;});}reconcile();return root.BoxFleaMarket;}
 root.BoxFleaMarket={init,openGrid,openStall,openShelf,close,refresh:refreshHall,sceneChanged,onProfile,get visible(){return opened;},get state(){return data;},get currentSlot(){return slot;}};
})(window);
