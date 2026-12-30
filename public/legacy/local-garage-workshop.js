/* Own-garage research and shopping. Only server receipts add cars/resources;
   the local countdown never manufactures completion or submits task points. */
(function(root){
 'use strict';
 const PATH='/api/garage/workshop',RULES='local-garage-workshop-v1';
 let config={},initialized=false,actorProfile={},bound=null,ownerOverride='',leaving=false,opened=false,mode='',layer=null,panel=null,focusBefore=null;
 let scopeGeneration=0,viewGeneration=0,renderGeneration=0,readSerial=0,acceptedSerial=0,versionFloor=-1,floorActor='',acceptedTime=-1;
 let readController=null,writeController=null,readTask=null,writeBusy=false,frameTimer=0,data=null,garage=null,catalog=null,clockAt=0,clockTick=0;
 // Newest first for saved starts. The owner sees numbered buttons in start
 // order. Opening the panel defaults to the next car that can be collected.
 let selectedJob='',showArrival=false;
 const queueOf=state=>state?.researchQueue??(state?.activeResearch?[state.activeResearch]:[]);
 function currentJob(){
  if(showArrival)return null;
  const rows=queueOf(data);
  return rows.find(job=>job.jobId===selectedJob)||rows.reduceRight(
   (next,j)=>!next||j.readyAt<next.readyAt?j:next,null);
 }
 function checkQueue(state,cat){
  const rows=queueOf(state);
  if(!Array.isArray(rows)||rows.length>6||state.researchQueue!==undefined&&state.researchLimit!==6||
     JSON.stringify(rows[0]??null)!==JSON.stringify(state.activeResearch??null)||
     new Set(rows.map(j=>j?.jobId)).size!==rows.length||
     rows.some(job=>!job||typeof job.jobId!=='string'||!job.jobId||!['active','ready'].includes(job.status)||
      !knownRecipe(job,cat)||!Number.isFinite(job.readyAt)||!Number.isFinite(job.startedAt)||
      job.readyAt<=job.startedAt||job.rulesVersion!==RULES||rows.length>1&&!job.pair&&!job.friend||
      state.researchHistory.some(row=>row.jobId===job.jobId)))
   throw Error('研发记录无效，请重新读取');
  return rows;
 }
 function checkCollected(body,result){
  const rows=queueOf(data),rest=queueOf(result?.workshop);
  const ids=rows.map(row=>row.jobId).filter(id=>id!==body.jobId);
  if(result?.researchCompletion?.jobId!==body.jobId||result.workshop?.version!==body.expectedVersion+1||
     ids.length+1!==rows.length||!Array.isArray(rest)||rest.length!==ids.length||
     rest.some((row,i)=>row?.jobId!==ids[i]))throw Error('请重新读取新车和剩余研发记录');
 }
 function selectJob(job){
  if(writeBusy||confirmation||exchanging)return;
  selectedJob=job.jobId;showArrival=false;render();
 }
 function slotText(job,i){
  const left=Math.max(0,Math.ceil((job.readyAt-serverTime())/1000));
  return (i+1)+' · '+(left?Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'可收');
 }
 function showQueue(current){
  const rows=queueOf(data).slice().reverse();
  if(!rows.length||rows.length===1&&!showArrival)return;
  const bar=node('div','garage-queue');
  bar.setAttribute('role','group');bar.setAttribute('aria-label','选择一辆在研新车');
  bar.append(node('b','','新车 '+rows.length+'/6'));
  rows.forEach((row,i)=>{
   const sel=button('garage-queue-job',slotText(row,i),()=>selectJob(row),!!confirmation||exchanging);
   sel.setAttribute('aria-pressed',String(row.jobId===current?.jobId));
   sel.dataset.ready=String(row.readyAt<=serverTime());
   sel.title='第 '+(i+1)+' 辆 · '+(row.pair?'双车研发':'好友苹果车');
   bar.append(sel);
  });
  panel.append(bar);
 }
 function tickQueue(){
  const rows=queueOf(data).slice().reverse();
  if(rows.length<2&&!showArrival)return;
  panel.querySelectorAll('.garage-queue-job').forEach((btn,i)=>{
   const row=rows[i];if(!row)return;
   const label=slotText(row,i);if(btn.textContent!==label)btn.textContent=label;
   btn.dataset.ready=String(row.readyAt<=serverTime());
  });
 }
 let dismissedPair='',partnerOpen=false,marketTab='tools',exchanging=false,showcaseId='42000032';
 const exchangeOwner={};
 let notice='',failed=false,selectedOffer='',quantity='1',confirmation=null,marketOpened=false,marketYear=0,expired=false,completion=null,purchase=null;
 const profile=()=>root.BoxAPI?.getProfile?.()||actorProfile;
 const node=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls||'';if(text!==undefined)el.textContent=String(text);return el;};
 const localClock=()=>root.performance?.now?.()??Date.now(),serverTime=()=>clockAt+Math.max(0,localClock()-clockTick);
 const image=(src,cls,alt)=>{const el=node('img',cls);el.src=src;el.alt=alt||'';el.draggable=false;el.addEventListener('error',()=>{el.hidden=true;});return el;};
 function scope(){const p=profile()||{};return {actor:String(p.account||''),server:Number(p.server)||1,scene:String(root.BoxScenes?.current||p.scene||''),owner:String(root.BoxSocial?.ownerForScene?.('garage')||ownerOverride||p.account||'')};}
 const equal=(a,b)=>!!a&&!!b&&a.actor===b.actor&&a.server===b.server&&a.scene===b.scene&&a.owner===b.owner;
 const valid=(token=scopeGeneration,view=viewGeneration)=>!leaving&&opened&&token===scopeGeneration&&view===viewGeneration&&bound?.actor&&bound.scene==='garage'&&bound.owner===bound.actor&&equal(bound,scope());
 function button(cls,label,callback,disabled=false){const el=node('button',cls,label),token=scopeGeneration,view=viewGeneration,render=renderGeneration;el.type='button';el.disabled=disabled||writeBusy;el.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(!el.disabled&&el.isConnected&&valid(token,view)&&render===renderGeneration)callback();});return el;}
 function requestId(){return root.crypto?.randomUUID?.()||('garage-workshop-'+Date.now()+'-'+Math.random().toString(36).slice(2));}
 function request(url,options,controller){const transport=config.request||root.BoxAPI?.request;if(!transport)throw Error('连接服务器失败，请重试');return transport(url,{...options,adoptProfile:false,signal:controller.signal});}
 function stopClock(){clearInterval(frameTimer);frameTimer=0;}
 function abortRead(){readSerial++;readController?.abort();readController=null;readTask=null;}
 function close(){
  transportDesk=null;transportLoad++;
  const pending=exchanging;
  selectedJob='';showArrival=false;exchanging=false;marketTab='tools';showcaseId='42000032';partnerOpen=false;viewGeneration++;renderGeneration++;opened=false;stopClock();abortRead();writeController?.abort();writeController=null;writeBusy=false;layer?.remove();layer=null;panel=null;data=null;garage=null;catalog=null;mode='';confirmation=null;marketOpened=false;marketYear=0;expired=false;completion=null;purchase=null;notice='';failed=false;if(pending)root.BoxCrystals?.close?.({owner:exchangeOwner});if(focusBefore?.isConnected)focusBefore.focus();focusBefore=null;}
 function reconcile(){const next=scope();if(equal(bound,next)&&!leaving)return;if(next.actor!==floorActor){versionFloor=-1;acceptedTime=-1;acceptedSerial=0;floorActor=next.actor;}close();scopeGeneration++;bound=next;}
 function setOwner(value){ownerOverride=String(value||profile()?.account||'');reconcile();}
 const expoPrices={'local-wrench':1,'local-energy':20,'local-egg-crystal':20,'parking-green':2000,'parking-red':3000,
  '41000041':1000,'42000032':1,'41000005':1,'41000055':1,'41000056':1000,'41000057':1,'41000058':1,'41000059':1,'41000060':1};
 const saleTotal=(price,n)=>Math.ceil(price*n*4/5);
 const orderTotal=(o,n)=>o.listPrice?saleTotal(o.listPrice,n):o.price*n;
 const may=(year,day)=>Date.UTC(year,4,day)-28800000;
 function expoYear(time){
  const year=new Date(time+28800000).getUTCFullYear();
  return year>=2013&&time>=may(year,9)&&time<may(year,23)?year:0;
 }
 function checkedExpo(book,time){
  const year=expoYear(time),event=book.expo;
  const all=[...book.offers,...(book.parkingCards||[]),...(book.showcase||[]),book.snowEntry].filter(Boolean);
  const count=8+all.filter(o=>transportOffer(o)).length;
  if(!year)return event===undefined&&all.every(o=>o.listPrice===undefined);
  return event?.year===year&&event.percent===80&&event.version===1&&event.start===may(year,9)&&event.end===may(year,23)&&
   all.length===count&&new Set(all.map(o=>o.id)).size===count&&all.every(o=>o.listPrice===expoPrices[o.id]&&o.price===saleTotal(o.listPrice,1));
 }
 // A saved full-price receipt can predate this replay. Never price it from today's sale.
 function savedOffer(o,r){
  if(!o)return null;
  const price=o.listPrice??o.price,e=r.expo;
  if(e===undefined)return {...o,price};
  const n=r.quantity,total=saleTotal(price,n),year=expoYear(r.createdAt);
  if(!year||e?.year!==year||e.version!==1||e.percent!==80||e.listPrice!==price||price!==expoPrices[o.id]||
     e.original!==price*n||e.saved!==e.original-total||r.totalPrice!==total||typeof r.requestId!=='string'||!r.requestId)return null;
  return {...o,price:saleTotal(price,1)};
 }
 function checkExpoOrder(body,result,prior){
  const r=result?.purchase,last=result?.workshop?.marketPurchases?.[0],year=catalog.expo?.year;
  if(!year&&!r?.expo&&!last?.expo)return;
  if(!year||year!==r?.expo?.year||year!==last?.expo?.year||result.catalog?.expo?.year!==year||
     r.requestId!==body.requestId||r.offerId!==body.offerId||r.marketReceiptId!==body.marketReceiptId||
     r.account!==bound.actor||r.createdAt!==result.serverTime||r.receiptId!==last.receiptId||
     result.workshop.version!==body.expectedVersion+1||!catalogOfferValid(catalog,r)||
     Object.keys(r).some(k=>k!=='expo'&&r[k]!==last[k])||
     Object.keys(r.expo).some(k=>r.expo[k]!==last.expo[k]))throw Error('车展收据与订单不符，请重新读取。');
  if(body.action==='buyMarket'&&(body.totalPrice!==r.totalPrice||body.quantity!==r.quantity||body.expoYear!==year||
     r.coinsBefore!==prior?.coins||r.coinsAfter!==r.coinsBefore-r.totalPrice||r.coinsAfter!==result.profile?.coins||
     r.resourceBefore!==prior?.stock||r.resourceAfter!==r.resourceBefore+r.amount||r.resourceAfter!==result.garage?.[r.resource]))
   throw Error('车展补给或扣款有误，请重新读取。');
 }
 function invalidateQuote(){
  marketOpened=false;confirmation=null;expired=true;failed=true;
  notice='车展价格已变化，请重新核价。';
 }
 function marketClock(){
  if(!valid()||mode!=='market'||!marketOpened||writeBusy||exchanging)return;
  if(expoYear(serverTime())!==marketYear||(catalog?.expo?.year??0)!==marketYear){invalidateQuote();render();}
 }
 function checkedCatalog(value){return validParkingOffers(value)&&value?.rulesVersion===RULES&&Array.isArray(value.recipes)&&value.recipes.length===1&&value.recipes[0].id==='local-apple-car'&&Number.isFinite(value.recipes[0].durationMs)&&value.recipes[0].durationMs>0&&Number.isSafeInteger(value.recipes[0].cost?.wrenches)&&Number.isSafeInteger(value.recipes[0].cost?.energy)&&Array.isArray(value.offers)&&value.offers.length===3&&value.offers.every(offer=>['local-wrench','local-energy','local-egg-crystal'].includes(offer.id)&&offer.currency==='coins'&&Number.isSafeInteger(offer.price)&&offer.price>0&&Number.isSafeInteger(offer.amount)&&offer.amount>0)&&new Set(value.offers.map(o=>o.id)).size===3;}
 function validShare(q){
  return typeof q?.shareId==='string'&&q.shareId.length>0&&Number.isSafeInteger(q.fee)&&q.fee>=3&&q.fee<=1000000&&
    [0,1,2].includes(q.carry)&&q.amount===Math.floor((q.fee+q.carry)/3)&&q.remainder===(q.fee+q.carry)%3;
 }
 function validPartner(s){
  if(!s)return true;
  const {next,last,pending}=s;
  if(!Number.isSafeInteger(pending)||pending<0||(pending===0?next!==null:!validShare(next)))return false;
  if(last&&(!validShare(last)||last.account!==bound.actor||!last.requestId||!Number.isSafeInteger(last.before)||last.before<0||
    last.after!==last.before+last.amount||!Number.isSafeInteger(last.after)||last.after>1000000||last.shareId===next?.shareId))return false;
  return !!(next||last)&&(!next||next.carry===(last?.remainder??0));
 }
 function checkPartnerReceipt(body,result){
  const row=result?.partnerReceipt,stored=result?.workshop?.partnerEnergy?.last,quote=data?.partnerEnergy?.next;
  if(!row||!quote||!stored||row.shareId!==body.shareId||row.requestId!==body.requestId||
   !['shareId','fee','amount','carry','remainder'].every(k=>row[k]===quote[k])||
   !['shareId','fee','amount','carry','remainder','account','requestId','before','after','createdAt'].every(k=>row[k]===stored[k])||
   result.workshop.version!==body.expectedVersion+1||result.garage?.energy!==row.after)
    throw Error('未能核对合作能量，请重新读取');
 }
 function validRush(row){
  const bill=row.researchCompletion?.rush;
  if(!bill)return false;
  return row.status==='completed'&&row.recipeId==='garage-pair-v1'&&row.readyAt===row.completedAt&&
   row.startedAt<row.readyAt&&bill.originalReadyAt===row.startedAt+1200000&&bill.originalReadyAt>row.readyAt&&
   bill.price===Math.ceil((bill.originalReadyAt-row.readyAt)/60000)&&
   [bill.balanceAfter,bill.balanceBefore,bill.walletRevision].every(n=>Number.isSafeInteger(n)&&n>=0)&&
   bill.balanceBefore-bill.balanceAfter===bill.price&&typeof bill.receiptId==='string'&&typeof bill.requestId==='string';
 }
 function checkRush(body,result){
  const row=result?.workshop?.researchHistory?.[0],done=result?.researchCompletion;
  const bill=row?.researchCompletion?.rush,wallet=result?.boxCrystals;
  if(!row||row.jobId!==body.jobId||row.researchCompletion?.receiptId!==done?.receiptId||!validRush(row)||
   done.jobId!==body.jobId||done.outputInstanceId!==row.researchCompletion.outputInstanceId||
   result.workshop.version!==body.expectedVersion+1||
   bill.requestId!==body.requestId||bill.price!==body.price||bill.walletRevision!==body.walletRevision+1||
   wallet?.balance!==bill.balanceAfter||wallet.revision!==bill.walletRevision||
   !Object.keys(bill).every(k=>done.rush?.[k]===bill[k]))throw Error('未能核对快速完成收据');
 }
 const minutesLeft=job=>Math.max(0,Math.ceil((job.readyAt-serverTime())/60000));
 function rushFunds(){
  const w=root.BoxCrystals?.state;
  return w?.canTrade&&w.scope?.account===bound.actor&&w.scope.scene==='garage'&&w.scope.server===bound.server?w.boxCrystals:null;
 }
 async function buyRush(q){
  const wallet=root.BoxCrystals,scope=wallet?.capture?.(),view=viewGeneration,job=currentJob();
  if(!job||job.jobId!==q.jobId||!scope||scope.account!==bound.actor||scope.scene!=='garage'||scope.server!==bound.server||
     rushFunds()?.revision!==q.walletRevision||minutesLeft(job)!==q.price){
   confirmation=null;fail(Error('费用或余额已变化，请重新核对'));await refresh();return;
  }
  let release;
  try{
   const id=wallet.uuid();
   release=wallet.reserveOperation(id,scope);
   if(!release)throw Error('上次盒晶操作仍在确认，请稍后重试');
   confirmation=null;
   const result=await act('rushPair',{requestId:id,jobId:q.jobId,walletRevision:q.walletRevision,
    server:bound.server,price:q.price,currency:'crystals'},q.version);
   if(!result&&view===viewGeneration){
    const reason=notice;await refresh();
    if(view===viewGeneration){
     const found=data?.researchHistory?.find(r=>r.jobId===q.jobId)?.researchCompletion;
     notice=found?'新车已经入库，未再次扣款':reason||'请重新核对研发进度';
     failed=!found;render();
    }
   }
  }catch(err){if(view===viewGeneration){confirmation=null;fail(err);}}
  finally{release?.();if(view===viewGeneration)render();}
 }
 function rushSheet(job){
  if(!root.BoxCrystals)return;
  const pending=!!confirmation||exchanging;
  const rush=button('garage-pair-rush','快速完成',()=>{
   const price=minutesLeft(job),wallet=rushFunds();
   if(!price){tick();return;}
   if(!wallet){refresh();return;}
   confirmation={jobId:job.jobId,version:data.version,price,balance:wallet.balance,walletRevision:wallet.revision};
   render();
  },pending);
  panel.append(rush);
  const q=confirmation;
  if(!q||q.jobId!==job.jobId)return;
  const sheet=node('section','garage-workshop-confirmation garage-pair-quote'),enough=q.balance>=q.price;
  sheet.setAttribute('aria-label','快速完成双车研发');
  sheet.append(node('h3','','快速完成双车研发'),
   node('p','garage-workshop-confirm-copy','每分钟 1 盒晶，本地不足 1 分钟按 1 分钟计。'),
   node('strong','garage-pair-amount','需 '+q.price+' 盒晶 · 持有 '+q.balance+' 盒晶'),
   node('p','garage-rush-note',enough?'确认后立即收车，剩余 '+(q.balance-q.price)+' 盒晶。':'余额不足，兑换后还要单独确认。'),
   enough?button('garage-workshop-confirm-buy','确认扣款并收车',()=>buyRush(q)):
    button('garage-workshop-confirm-buy','兑换盒晶',()=>{confirmation=null;exchangeCrystals();}),
   button('garage-workshop-confirm-cancel','免费等待',()=>{confirmation=null;render();}));
  panel.append(sheet);sheet.querySelector('.garage-workshop-confirm-cancel')?.focus();
 }
 function rushClock(job){
  const button=panel.querySelector('.garage-pair-rush'),price=minutesLeft(job);
  if(!button)return;
  button.hidden=!price;
  button.disabled=!!confirmation||writeBusy||exchanging||!price;
  const title='快速完成\n'+price+' 盒晶';
  if(button.textContent!==title)button.textContent=title;
  if(confirmation?.jobId===job.jobId&&price!==confirmation.price){
   confirmation=null;notice=price?'已按剩余时间更新费用，请重新确认。':'研发已完成，直接收车即可。';render();
  }
 }
 function knownRecipe(job,cat){
  if(job.recipeId==='local-apple-car')return true;
  const pair=job.pair,spec=cat.pair;
  return spec?.id==='garage-pair-v1'&&job.recipeId===spec.id&&spec.durationMs===1200000&&
   (job.researchCompletion?.rush?validRush(job):job.readyAt-job.startedAt===spec.durationMs)&&job.cost?.energy===spec.cost?.energy&&job.cost?.wrenches===0&&
   typeof pair?.owner==='string'&&pair.owner!==bound.actor&&typeof pair.instanceId==='string'&&typeof pair.hostCarId==='string';
 }
 function consume(result,serial){
  const state=result?.workshop,p=profile(),value=result?.profile,latestFloor=Math.max(Number.isSafeInteger(p?.revision)?p.revision:0,actorProfile.account===bound.actor?actorProfile.revision||0:0);
  if(state?.account!==bound.actor||state.rulesVersion!==RULES||!Number.isSafeInteger(state.version)||state.version<0||!Array.isArray(state.researchHistory)||!Array.isArray(state.marketPurchases)||!Number.isFinite(result.serverTime)||result.garage?.owner?.account!==bound.actor||result.garage.readOnly!==false||!Array.isArray(result.garage.cars)||!checkedCatalog(result.catalog)||!checkedExpo(result.catalog,result.serverTime))throw Error('车库研发或市场资料无效，请重新读取');
  if(state.version<versionFloor||(state.version===versionFloor&&(result.serverTime<acceptedTime||serial<acceptedSerial)))return false;
  if(value?.account!==bound.actor||value.scene!=='garage'||(value.visitOwner&&value.visitOwner!==bound.actor)||!Number.isSafeInteger(value.revision)||value.revision<latestFloor)return false;
  if(!validPartner(state.partnerEnergy))throw Error('合作能量资料无效，请重新读取');
  const remaining=checkQueue(state,result.catalog);
  const validOutput=row=>{
   const {researchCompletion:done,retired}=row;
   const owned=result.garage.cars.some(car=>car.instanceId===done.outputInstanceId);
   if(retired===undefined)return owned;
   return !owned&&retired?.instanceId===done.outputInstanceId&&retired.jobId===row.jobId&&
    (retired.discarded===undefined||retired.discarded===true)&&retired.model===done.output?.id&&Number.isSafeInteger(retired.at)&&retired.at>=row.completedAt;
  };
  if(!state.researchHistory.every(row=>row.status==='completed'&&knownRecipe(row,result.catalog)&&row.rulesVersion===RULES&&row.researchCompletion?.account===bound.actor&&row.researchCompletion.jobId===row.jobId&&validOutput(row))||!state.marketPurchases.every(row=>row.account===bound.actor&&row.rulesVersion===RULES&&typeof row.receiptId==='string'&&catalogOfferValid(result.catalog,row)))throw Error('车库研发或市场记录无效，请重新读取');
  if(result.researchCompletion&&(result.researchCompletion.account!==bound.actor||result.researchCompletion.rulesVersion!==RULES||typeof result.researchCompletion.outputInstanceId!=='string'||!result.garage.cars.some(car=>car.instanceId===result.researchCompletion.outputInstanceId)))throw Error('研发结果无效，请重新读取');
  if(result.researchCompletion){
   const done=result.researchCompletion,record=state.researchHistory[0]?.researchCompletion;
   if(!record||remaining.some(j=>j.jobId===done.jobId)||done.receiptId!==record.receiptId||done.jobId!==record.jobId||
      done.outputInstanceId!==record.outputInstanceId||!result.garage.cars.some(car=>
        car.instanceId===done.outputInstanceId&&car.researchJobId===done.jobId))
    throw Error('研发收据与新车不符，请重新读取');
  }
  if(result.purchase&&(result.purchase.account!==bound.actor||result.purchase.rulesVersion!==RULES||!state.marketPurchases.some(row=>row.receiptId===result.purchase.receiptId)&&
     !(result.replayed===true&&state.marketPurchases.length===100&&transportSpec(result.purchase.offerId)&&
       savedShowcase(result.catalog,result.purchase)&&state.marketPurchases.at(-1).createdAt>=result.purchase.createdAt)))throw Error('市场购买记录无效，请重新读取');
  data=state;garage=result.garage;catalog=result.catalog;versionFloor=state.version;acceptedTime=result.serverTime;acceptedSerial=serial;clockAt=result.serverTime;clockTick=localClock();actorProfile=value;
  if(result.researchCompletion){
   completion=result.researchCompletion;
   showArrival=remaining.length>0;selectedJob='';
  }else if(selectedJob&&!remaining.some(j=>j.jobId===selectedJob)){
   completion=state.researchHistory[0]?.researchCompletion;
   showArrival=!!completion&&completion.jobId===selectedJob&&remaining.length>0;
   selectedJob='';
  }else if(completion&&state.researchHistory[0]?.jobId!==completion.jobId){
   completion=null;showArrival=false;
  }
  if(result.purchase)purchase=result.purchase;
  if(!catalog.offers.some(offer=>offer.id===selectedOffer))selectedOffer=catalog.offers[0].id;
  if(result.boxCrystals)root.BoxCrystals?.accept?.({boxCrystals:result.boxCrystals});
  root.BoxAPI?.adopt?.(value);root.BoxGarageGrowth?.onWorkshopUpdate?.(result);failed=false;notice='';if(confirmation&&confirmation.version!==state.version)confirmation=null;render();return true;
 }
 function fail(error){if(error?.name==='AbortError')return;notice=error?.message||'连接服务器失败，请重新读取';failed=true;render();config.onError?.(error);}
 async function refresh(){
  if(!valid()||writeBusy)return null;if(readTask)return readTask;const token=scopeGeneration,view=viewGeneration,serial=++readSerial,controller=new AbortController();readController=controller;
  const task=(async()=>{await Promise.resolve();try{const result=await request(PATH,{},controller);if(controller.signal.aborted||!valid(token,view))return null;if(!consume(result,serial)){if(!data)fail(Error('车库状态已变化，请重新读取'));return null;}return result;}catch(error){if(!controller.signal.aborted&&valid(token,view))fail(error);return null;}finally{if(readController===controller){readController=null;readTask=null;}}})();readTask=task;return task;
 }
 async function act(action,fields={},quotedVersion){
  if(!valid()||writeBusy||!data)return null;
  if(quotedVersion!==undefined&&quotedVersion!==data.version){confirmation=null;notice='报价已变化，请核对后重新购买';failed=true;render();return null;}
  // Presence can deliver the post-payment balance ahead of the HTTP receipt.
  const prior=confirmation?.prior;
  const vehicle=action==='makeTransport'||action==='checkTransport'||action==='buyShowcase'&&transportSpec(fields.offerId);
  if(vehicle&&!transportDesk)return null;
  const body=action==='checkTransport'?{action,...fields}:{action,requestId:requestId(),expectedVersion:data.version,...fields},token=scopeGeneration,view=viewGeneration,controller=new AbortController();abortRead();const serial=++readSerial;writeController=controller;writeBusy=true;failed=false;notice='';render();
  try{const result=await request(PATH+'/action',{method:'POST',body},controller);if(controller.signal.aborted||!valid(token,view))return null;
   if(['buyMarket','buySnow','buyShowcase','buyParkingCard'].includes(action))checkExpoOrder(body,result,prior);
   if(action==='rushPair')checkRush(body,result);
   if(action==='rushPair'||action==='finishResearch')checkCollected(body,result);
   if(action==='claimPartnerEnergy')checkPartnerReceipt(body,result);
   if(action==='buySnow')checkSnowOrder(body,result);
   if(action==='buyParkingCard')checkSpaceOrder(body,result);
   if(action==='buyShowcase')checkShowcaseReceipt(body,result);
   if(vehicle&&!transportDesk.verify(result,body))throw Error('请核对原单和当前材料后再继续。');
   if(action==='buyMachine'||action==='collectMachine')checkMachine(body,result);
   if(!consume(result,serial)){fail(Error('车库状态已变化，请重新读取'));return null;}if(vehicle)transportDesk.accept(result);if(action==='openMarket'){if(typeof result.workshop.marketOpenReceiptId!=='string')throw Error('市场开窗记录无效，请重新打开');marketOpened=true;marketYear=catalog.expo?.year??0;expired=false;}confirmation=null;render();return result;}
  catch(error){if(!controller.signal.aborted&&valid(token,view)){
   if(vehicle)transportDesk?.failed(error,body);
   if(error?.code==='GARAGE_EXPO_QUOTE'){invalidateQuote();return null;}
   fail(error);if(error?.code==='GARAGE_PARTNER_CHANGED'||error?.code==='GARAGE_WORKSHOP_STALE'||error?.code==='GARAGE_MARKET_OPEN_REQUIRED'){writeBusy=false;await refresh();if(valid(token,view)){confirmation=null;notice=error.message+'，请核对后重新操作';failed=true;render();}}}return null;}
  finally{if(writeController===controller){writeController=null;writeBusy=false;if(valid(token,view))render();}}
 }
 function mount(){root.BoxGame?.stop?.();focusBefore=document.activeElement;layer=node('div','garage-workshop-layer');layer.id='garageWorkshopLayer';panel=node('section','garage-workshop-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.tabIndex=-1;layer.append(panel);(document.querySelector('#mapContainer')||document.body).append(layer);layer.onpointerdown=layer.onmousedown=layer.onclick=event=>event.stopPropagation();layer.onkeydown=event=>{event.stopPropagation();if(event.key==='Escape'){event.preventDefault();if(confirmation?.jobId){confirmation=null;render();}else close();}else if(event.key==='Tab'){const controls=[...(panel.querySelector('.garage-pair-quote')||panel).querySelectorAll('button,input')].filter(el=>!el.disabled&&!el.hidden);if(!controls.length){event.preventDefault();panel.focus();}else if(event.shiftKey&&(document.activeElement===controls[0]||document.activeElement===panel)){event.preventDefault();controls.at(-1).focus();}else if(!event.shiftKey&&(document.activeElement===controls.at(-1)||document.activeElement===panel)){event.preventDefault();controls[0].focus();}}};panel.focus();}
 async function open(next,tab='tools'){reconcile();const current=scope();if(leaving||!current.actor||current.scene!=='garage'||current.owner!==current.actor)return false;root.BoxGarageGrowth?.close?.();root.BoxGaragePK?.close?.();close();bound=current;opened=true;mode=next;marketTab=tab;quantity='1';selectedOffer='';viewGeneration++;mount();render();const token=scopeGeneration,view=viewGeneration;const result=await refresh();if((next==='market'||next==='machines')&&result&&valid(token,view)&&data)await act('openMarket');return true;}
 const openResearch=()=>open('research'),openMarket=()=>open('market'),openParkingCards=()=>open('market','parking');
 function catalogOfferValid(value,row){if(row.offerId==='41000041')return savedSnow(value,row);if(row.offerId==='41000056')return savedShowcase(value,row);if(row.card)return savedParking(value,row);if(row.currency==='energy')return savedMachine(value,row);if(row.currency==='crystals')return savedShowcase(value,row);const offer=savedOffer(value.offers.find(offer=>offer.id===row.offerId),row);return offer&&Number.isSafeInteger(row.quantity)&&row.quantity>=1&&row.quantity<=100&&row.currency==='coins'&&row.unitPrice===offer.price&&(row.expo||row.totalPrice===offer.price*row.quantity)&&row.unitAmount===offer.amount&&row.amount===offer.amount*row.quantity&&row.resource===offer.resource&&row.reward===null;}
 function back(){close();root.BoxGarageGrowth?.openCars?.();}
 function header(title){panel.setAttribute('aria-label',title);panel.append(node('h2','garage-workshop-title',title),button('garage-workshop-close','关闭',close));}
 function status(){const text=node('p','garage-workshop-status',notice||(writeBusy?'请稍候…':!data?'正在读取车库资料……':''));text.setAttribute('role',failed?'alert':'status');text.setAttribute('aria-live','polite');panel.append(text);if(failed||expired)panel.append(button('garage-workshop-retry',expired?'重新核价':'重新读取',async()=>{const result=await refresh();if(result&&(mode==='market'||mode==='machines')&&!marketOpened)await act('openMarket');}));}
 function resources(){const row=node('p','garage-workshop-resources','扳手 '+(garage?.wrenches??'—')+' · 能量 '+(garage?.energy??'—')+' · 盒币 '+(profile()?.coins??'—'));panel.append(row);}
 function partnerTabs(){
  if(!data?.partnerEnergy)return;
  const row=data.partnerEnergy;
  function tab(key,label,open){
   const el=button('garage-partner-tab garage-partner-'+key,label,()=>{
    partnerOpen=open;notice='';failed=false;render();panel.focus({preventScroll:true});
   },!!confirmation||exchanging);
   el.setAttribute('aria-pressed',String(open===partnerOpen));
   if(open){
    el.setAttribute('aria-label','合作能量');
    el.title=row.pending?'可收取 '+row.pending+' 份合作能量':'查看上次合作能量';
    if(row.pending)el.dataset.pending=String(row.pending);
   }
   panel.append(el);
  }
  tab('research','研发',false);tab('energy','合作',true);
 }
 function partnerSheet(){
  header('合作能量');resources();partnerTabs();
  const {pending,next,last}=data.partnerEnergy,row=next||last;
  const art=node('div','garage-partner-charge');
  art.append(image('UI/garage/race-demo/lightning-bubble-v1.png','garage-partner-art',''),node('b','',next?'可收取 +'+next.amount:'已收取 +'+last.amount));
  const desc=node('div','garage-workshop-research-description garage-partner-detail');
  desc.append(node('h3','',next?'待领 '+pending+' 份':'本次已领完'),
    node('p','','伙伴研发费 '+row.fee+' 能量'),node('p','','你得到其中的 1/3'),
    node('p','',row.remainder?'余下 '+row.remainder+'/3 留到下次':'零头已合成整点'));
  const message=node('div','garage-workshop-research-message garage-partner-note');
  message.append(node('p','',last?'上次领取　'+last.before+' → '+last.after+' 能量':'研发伙伴收车后，你就可以领能量啦！'),
    node('p','','只增加你的能量，不再扣伙伴的材料。'));
  panel.append(art,desc,message,
   button('garage-workshop-back','返回研发',()=>{partnerOpen=false;notice='';failed=false;render();}),
   button('garage-workshop-start garage-partner-claim',next?'领取能量':'已领取',()=>{
    if(!next)return;
    act('claimPartnerEnergy',{shareId:next.shareId,server:bound.server});
   },!next),
   button('garage-workshop-open-market','刷新',refresh));
 }
 function newCarSpace(finished){
  const p=garage.parking,id=finished.outputInstanceId;
  if(!p||!root.BoxGarageGrowth?.openParking)return;
  if(!garage.cars.some(c=>c.instanceId===id&&c.researchJobId===finished.jobId))return;
  const current=p.spaces.find(s=>s.instanceId===id);
  const arrived=garage.retirement?.discardable;
  const idle=!garage.training&&(!garage.newCar||garage.incomingPark===id&&arrived?.instanceId===id&&arrived.jobId===finished.jobId)&&garage.race?.status!=='active';
  const free=p.spaces.find(s=>s.id>1&&s.open&&!s.instanceId);
  const label=current?'已停 '+current.id+' 号位':!free?'车位已满':!idle?'车库忙碌中':'放入车位';
  const jump=button('garage-new-parking',label,()=>{
   close();root.BoxGarageGrowth.openParking(free.id,{instanceId:id,version:p.version,jobId:finished.jobId});
  },!!current||!free||!idle);
  if(free&&!current&&idle)jump.title='核对 '+free.id+' 号空车位';
  panel.append(jump);
  const fresh=garage.retirement?.discardable;
  if(garage.newCar||current||!idle||fresh?.instanceId!==id||fresh.jobId!==finished.jobId||!root.BoxGarageGrowth.openNewDiscard)return;
  const ticket=garage.retirement.tickets[garage.cars.findIndex(row=>row.instanceId===id)];
  const proposal={...fresh,ticket,version:p.version,account:bound.actor,server:bound.server};
  panel.append(button('garage-new-discard','丢弃新车',()=>{
   if(!equal(bound,scope()))return;
   close();
   if(!root.BoxGarageGrowth.openNewDiscard(proposal))openResearch();
  }));
 }
 function research(){
  if(partnerOpen&&data?.partnerEnergy)return partnerSheet();
  partnerTabs();header('赛车研发');resources();
  const job=currentJob(),recipe=job?.pair?catalog.pair:catalog?.recipes[0];
  if(job)selectedJob=job.jobId;
  showQueue(job);
  const latest=completion||data?.researchHistory[0]?.researchCompletion,output=job?.output||recipe?.output;
  const finished=latest?.jobId===dismissedPair?null:latest;
  const retired=finished&&data?.researchHistory.find(row=>row.jobId===finished.jobId)?.retired;
  const pairReceipt=!retired&&!job&&finished?.recipeId==='garage-pair-v1';
  if(job?.pair){
   const input=garage.cars.find(c=>c.instanceId===job.pair.instanceId);
   const preview=node('div','garage-workshop-pair');
   if(input)preview.append(image(input.image,'',input.name));
   preview.append(node('b','','→'),node('span','','？'));panel.append(preview);
  }
  if(output?.image&&!pairReceipt)panel.append(image(output.image,'garage-workshop-research-car',output.name));
  const description=node('div','garage-workshop-research-description');description.append(node('h3','',!job&&retired?'普通研发 · 苹果车':output?.name||'苹果车'),node('p','garage-workshop-cost','耗材：'+(recipe?.cost.wrenches??'—')+' 扳手 / '+(recipe?.cost.energy??'—')+' 能量'),node('p','garage-workshop-duration',job?.pair?'双车研发 · 20 分钟':'研发时间：'+(recipe?recipe.durationMs/1000:'—')+' 秒'),node('p','garage-workshop-output','完成后获得 1 辆赛车'));if(pairReceipt){
   description.replaceChildren(node('h3','','双车研发完成'),node('p','garage-workshop-cost','已用 '+finished.cost.energy+' 点能量'),
    node('p','garage-workshop-duration',finished.rush?'快速完成 · '+finished.rush.price+' 盒晶':'研发时间 20 分钟'),node('p','',finished.rush?'扣款后剩余 '+finished.rush.balanceAfter+' 盒晶':'双方原车保留'));
  }
  panel.append(description);
  const message=node('div','garage-workshop-research-message');
  if(job){message.append(node('p','garage-workshop-countdown',''),node('p','garage-workshop-research-note',job.pair?.week!=null?'能工巧匠 · 周四零点前收车计分':job.friend?'能工巧匠 · '+(serverTime()>=job.friend.closes?'本周已截止，仍可收车':'周四零点前收车'):'研发完成后，点击收取赛车'));
   const progress=node('div','garage-workshop-progress'),fill=node('span','garage-workshop-progress-fill');progress.append(fill);panel.append(progress);panel.append(button('garage-workshop-finish','收取赛车',()=>act('finishResearch',{jobId:job.jobId}),serverTime()<job.readyAt));frameTimer=setInterval(tick,200);
  }else{
   if(finished){
    if(!retired)newCarSpace(finished);
    if(finished.recipeId==='garage-pair-v1'){
     const saved=garage.cars.find(c=>c.instanceId===finished.outputInstanceId);
     if(saved){const prize=node('div','garage-workshop-pair-prize');prize.append(image(saved.image,'',saved.name),node('span','',saved.name+' · '+saved.level+' 级'));panel.append(prize);}
    }
    const result=node('p','garage-workshop-research-completed',finished.output?.name+'研发完成，已放入我的赛车');result.dataset.instanceId=finished.outputInstanceId;message.append(result);
    const score=finished.sports;
    const scored=score?.kind==='research'&&score.source===finished.jobId&&score.itemId==='60012'&&Number.isSafeInteger(score.amount)&&score.amount>0;
    if(scored){
     result.textContent=finished.output.name+'已入库 · 快乐之心 +'+score.amount;
    }else if(finished.noScore)result.textContent=finished.output.name+'已入库 · '+(finished.noScore==='closed'?'已过赛期':'好友关系已变')+'，未计分';
    if(retired)result.textContent='上次研发的'+finished.output.name+(retired.discarded?'已丢弃':'已退役')+
     (scored?' · 保留快乐之心 +'+score.amount:'，保留研发记录。');
   }
   if(showArrival&&queueOf(data).length){
    const next=()=>{showArrival=false;selectedJob='';render();};
    panel.append(message,button('garage-workshop-back','返回我的赛车',back),
     button('garage-workshop-finish garage-workshop-pair-view','查看新车',()=>{
      close();root.BoxGarageGrowth?.openCarDetails?.(finished.outputInstanceId,'cars');
     }),button('garage-workshop-open-market garage-queue-next','下一辆',next));
    frameTimer=setInterval(tickQueue,500);return;
   }
   if(pairReceipt){
    panel.append(message,button('garage-workshop-back','返回我的赛车',back),
     button('garage-workshop-finish garage-workshop-pair-view','查看新车',()=>{
      close();root.BoxGarageGrowth?.openCarDetails?.(finished.outputInstanceId,'cars');
     }),button('garage-workshop-open-market','继续研发',()=>{dismissedPair=finished.jobId;render();}));
    return;
   }
   const noApple=garage?.cars.length&&!garage.cars.some(car=>['41000001','appleCar'].includes(car.id));
   const insufficient=recipe&&(garage?.wrenches<recipe.cost.wrenches||garage?.energy<recipe.cost.energy),busy=!!garage?.training||garage?.race?.status==='active',capacity=garage?.cars.length>=catalog?.rules.maxCars;
   if(!garage?.cars.length)message.append(node('p','','请先领取车库装备'));else if(noApple)message.append(node('p','','普通研发需要苹果车，可去好友车库双车研发。'));else if(busy)message.append(node('p','','请先结束当前训练或比赛'));else if(capacity)message.append(node('p','','车库车辆已达到研发上限'));else if(insufficient)message.append(node('p','','研发耗材不足，可前往车库市场补充'));
   panel.append(button('garage-workshop-start','开始研发',()=>act('startResearch',{recipeId:'local-apple-car'}),!data||!recipe||!garage?.cars.length||noApple||insufficient||busy||capacity));
  }
  panel.append(message,button('garage-workshop-back','返回我的赛车',back,!!confirmation||exchanging),button('garage-workshop-open-market','车库市场',()=>openMarket(),!!confirmation||exchanging));
  if(job?.pair)rushSheet(job);tick();
 }
 const offer=()=>catalog?.offers.find(row=>row.id===selectedOffer),count=()=>/^\d+$/.test(quantity)&&Number.isSafeInteger(Number(quantity))&&Number(quantity)>=1&&Number(quantity)<=100?Number(quantity):null;
 function updateQuote(){if(!panel)return;const selected=offer(),amount=count(),quote=panel.querySelector('.garage-workshop-quote'),buy=panel.querySelector('.garage-workshop-buy');if(quote)quote.textContent=selected&&amount?(selected.listPrice?'原价 '+selected.listPrice*amount+' 盒币，':'')+'共 '+orderTotal(selected,amount)+' 盒币，获得 '+selected.amount*amount+' '+selected.name:'数量请输入1至100的整数';if(buy)buy.disabled=writeBusy||!!confirmation||!marketOpened||!data?.marketOpenReceiptId||!selected||!amount||orderTotal(selected,amount)>(profile()?.coins??0);}
 function quotePurchase(){const selected=offer(),amount=count();if(!selected||!amount||!marketOpened||!data?.marketOpenReceiptId)return;confirmation={...(catalog.expo&&{expoYear:catalog.expo.year,original:selected.listPrice*amount,requestId:requestId(),prior:{coins:profile()?.coins,stock:garage[selected.resource]}}),offerId:selected.id,name:selected.name,quantity:amount,amount:selected.amount*amount,unitPrice:selected.price,totalPrice:orderTotal(selected,amount),marketReceiptId:data.marketOpenReceiptId,version:data.version};render();}
 function showcaseValid(item){
  if(transportSpec(item?.id))return transportOffer(item);
  return (item?.id==='42000032'&&item.resource==='dreamWings'||
   item?.id==='41000005'&&item.resource==='flyingPigCar'&&item.level===2&&
   item.image==='/legacy/UI/garage/classic/41000005-v1.svg')&&item.currency==='crystals'&&
   item.purchasable===true&&item.amount===1&&Number.isSafeInteger(item.price)&&item.price>0;
 }
 function savedShowcase(value,row){
  const offer=savedOffer(value.showcase?.find(o=>o.id===row.offerId),row);
  if(transportSpec(row.offerId)&&(!Number.isSafeInteger(row.server)||row.server<1||row.server>120))return false;
  if(!showcaseValid(offer)||row.currency!==offer.currency)return false;
  if(offer.id==='41000056')return typeof row.instanceId==='string'&&!!row.instanceId&&row.quantity===1&&
   row.unitPrice===offer.price&&row.totalPrice===offer.price&&row.amount===1&&row.unitAmount===1&&
   row.resource===offer.resource&&row.resourceBefore===0&&row.resourceAfter===1&&row.reward===null&&
   Number.isSafeInteger(row.energyBefore)&&row.energyBefore>=offer.price&&row.energyAfter===row.energyBefore-offer.price;
  return (offer.id==='42000032'||typeof row.instanceId==='string'&&!!row.instanceId)&&row.quantity===1&&row.unitPrice===offer.price&&row.totalPrice===offer.price&&
   row.amount===1&&row.unitAmount===1&&row.resource===offer.resource&&row.resourceBefore===0&&row.resourceAfter===1&&
   Number.isSafeInteger(row.balanceBefore)&&row.balanceBefore>=offer.price&&row.balanceAfter===row.balanceBefore-offer.price&&
   Number.isSafeInteger(row.walletRevision)&&row.walletRevision>0&&row.reward===null;
 }
 function checkShowcaseReceipt(body,result){
  const row=result?.purchase,last=result?.workshop?.marketPurchases?.[0];
  if(body.offerId==='41000056'){
   if(!row||!last||!savedShowcase(result.catalog,row)||row.account!==bound.actor||row.server!==body.server||
      row.currency!=='energy'||body.currency!==row.currency||row.offerId!==body.offerId||
      row.requestId!==body.requestId||row.marketReceiptId!==body.marketReceiptId||row.totalPrice!==body.price||
      row.energyBefore!==body.expectedEnergy||result.garage?.energy!==row.energyAfter||
      result.workshop.version!==body.expectedVersion+1||
      !result.garage?.cars?.some(c=>c.id===row.offerId&&c.instanceId===row.instanceId)||
      !['receiptId','requestId','marketReceiptId','offerId','server','energyBefore','energyAfter','instanceId'].every(k=>last[k]===row[k]))
    throw Error('未能核对赛车和能量扣款，请重新读取');
   return;
  }
  if(!row||!last||!savedShowcase(result.catalog,row)||row.account!==bound.actor||row.currency!=='crystals'||
     row.offerId!==body.offerId||row.requestId!==body.requestId||row.totalPrice!==body.price||
     row.marketReceiptId!==body.marketReceiptId||row.walletRevision!==body.walletRevision+1||
     result.boxCrystals?.revision!==row.walletRevision||result.boxCrystals.balance!==row.balanceAfter||
     result.workshop.version!==body.expectedVersion+1||
     !(row.offerId!=='42000032'?result.garage?.cars?.some(c=>c.id===row.offerId&&c.instanceId===row.instanceId):
        result.garage?.charmCase?.owned?.includes(row.offerId))||
     !['receiptId','requestId','marketReceiptId','offerId','walletRevision','balanceAfter','instanceId'].every(k=>last[k]===row[k]))
   throw Error('未能核对商品和盒晶扣款，请重新读取');
 }
 function exchangeCrystals(){
  const token=scopeGeneration,view=viewGeneration;
  if(!root.BoxCrystals?.open||exchanging)return;
  exchanging=true;render();
  const done=()=>{if(valid(token,view)){exchanging=false;panel.focus();render();refresh();}};
  if(!root.BoxCrystals.open({owner:exchangeOwner,onClose:done}))done();
 }
 async function payShowcase(quote){
  const wallet=root.BoxCrystals,scope=wallet?.capture?.(),view=viewGeneration;
  if(!scope||scope.account!==bound.actor||scope.scene!=='garage'||scope.server!==bound.server||
     !wallet.state?.canTrade||wallet.state.boxCrystals?.revision!==quote.walletRevision){
   confirmation=null;fail(Error('请先核对最新盒晶余额'));await refresh();return;
  }
  let release;
  try{
   const id=wallet.uuid();
   release=wallet.reserveOperation(id,scope);
   if(!release)throw Error('上次盒晶操作仍在确认，请稍后重试');
   const result=await act('buyShowcase',{requestId:id,offerId:quote.offerId,marketReceiptId:quote.marketReceiptId,
    walletRevision:quote.walletRevision,server:bound.server,price:quote.price,currency:'crystals'},quote.version);
   if(!result&&view===viewGeneration){
    confirmation=null;const reason=notice;await refresh();
    if(view===viewGeneration){
     const isCar=quote.offerId==='41000005';
     const found=isCar?garage?.cars?.some(c=>c.id===quote.offerId):garage?.charmCase?.owned?.includes(quote.offerId);
     notice=found?'已查到'+(isCar?'飞天小猪车':'梦想翅膀')+'，未重复扣款':reason||'请重新查看商品和余额';
     failed=!found;render();
    }
   }
  }catch(err){if(view===viewGeneration){confirmation=null;fail(err);}}
  finally{release?.();if(view===viewGeneration)render();}
 }
 // Keep the car catalogue available in older rooms. Load the transport desk
 // only for recipes explicitly provided by this player's own workshop.
 const transports={
  '41000055':{id:'40030',resource:'snakeCar',name:'玲珑蛇',vehicle:'灵蛇之珠车',level:2,price:1},
  '41000056':{id:'40031',resource:'trickCar56',name:'很像驶',vehicle:'驶坨坨',level:2,price:1000,energy:true},
  '41000057':{id:null,resource:'trickCar57',name:'真像驶',level:2,price:1},
  '41000058':{id:null,resource:'trickCar58',name:'就是驶',level:2,price:1},
  '41000059':{id:null,resource:'trickCar59',name:'一坨驶',level:2,price:1},
  '41000060':{id:null,resource:'trickCar60',name:'驶坨坨',level:2,price:1}
 };
 const transportSpec=id=>Object.hasOwn(transports,id)?transports[id]:null;
 function transportOffer(o){
  const s=transportSpec(o?.id);
  return !!s&&o.name===s.name&&o.resource===s.resource&&o.level===s.level&&
   (o.price===s.price||s.energy&&o.price===saleTotal(s.price,1))&&
   o.image==='/legacy/UI/garage/transport/'+o.id+'-v1.svg'&&o.currency===(s.energy?'energy':'crystals')&&
   o.amount===1&&o.purchasable===true&&o.sourcePriceType===(s.energy?2:1)&&o.priceProvenance==='local-vehicle-v1';
 }
 function vehicleShelf(){
  const book=data?.transport;
  if(!book||book.account!==bound?.actor||book.server!==bound?.server||!Array.isArray(book.recipes))return [];
  return (catalog?.showcase||[]).filter(o=>transportOffer(o)&&
   (transportSpec(o.id).id?book.recipes.some(r=>r?.carId===o.id&&r.vehicleId===transportSpec(o.id).id):
    Array.isArray(book.models)&&book.models.some(r=>r?.carId===o.id)));
 }
 let transportDesk=null,transportLoad=0;
 async function openTransport(carId,shop=false){
  if(!valid()||!marketOpened||writeBusy||exchanging||confirmation||!vehicleShelf().some(o=>o.id===carId))return;
  const gen=scopeGeneration,view=viewGeneration,serial=++transportLoad;
  const live=()=>serial===transportLoad&&valid(gen,view);
  notice='正在打开交通工具…';failed=false;render();
  try{
   const module=await import('./local-garage-transport.js?v=video-742');
   if(!live()||writeBusy||confirmation||exchanging||!marketOpened)return;
   const desk=module.create({root,node,image,button,requestId,transportSpec,vehicleShelf,act,
    live:()=>live()&&marketTab==='transport',
    read:()=>({garage,workshop:data,catalog,user:profile(),account:bound.actor,server:bound.server,
     ready:marketOpened&&!expired&&!exchanging&&!writeBusy}),
    redraw:()=>{if(live()){notice='';failed=false;render();}},
    repaint:()=>{if(live())render();},
    notify:message=>{if(live()){notice=message;render();}},
    exchange:exchangeCrystals,refresh,close,
    shop:()=>{if(live()){marketTab='cars';showcaseId='42000032';transportLoad++;transportDesk=null;notice='';failed=false;render();}}
   },carId,shop);
   transportDesk=desk;marketTab='transport';notice='';render();
  }catch(error){
   if(live()){transportDesk=null;marketTab='cars';fail(Error('交通工具资料暂未就绪，请重新打开车车商城。'));}
  }
 }
 async function openGunRack(instanceId,ready,leave,onError){
  const expected=scope();
  try{
   const {openGuns}=await import('./canvas/garage-guns/view.mjs?v=video-784');
   if(!ready()||!equal(expected,scope())||expected.actor!==expected.owner||expected.scene!=='garage')return;
   leave();
   openGuns({root,owner:expected.actor,server:expected.server,instanceId,
    here:()=>equal(expected,scope()),market:openMarket});
  }catch(e){if(ready())onError(Error('喷枪仓库未能打开，请稍后重试。'));}
 }
 function marketTabs(){
  const nav=node('nav','garage-market-tabs');
  nav.setAttribute('aria-label','车车商城');
  for(const [id,title] of [['tools','道具'],['cars','小车']]){
   const tab=button('garage-market-tab',title,()=>{transportLoad++;transportDesk=null;marketTab=id;notice='';failed=false;render();},!!confirmation||exchanging||!marketOpened);
   tab.setAttribute('aria-pressed',String(marketTab===id||marketTab==='parking'&&id==='tools'));nav.append(tab);
  }
  const vehicles=vehicleShelf();
  if(vehicles.length){
   const tab=button('garage-market-tab garage-vehicle-tab','交通工具',()=>openTransport(vehicles[0].id),!!confirmation||exchanging||!marketOpened);
   tab.setAttribute('aria-pressed','false');nav.append(tab);
  }
  if(vehicles.some(o=>o.id==='41000056')){
   const tab=button('garage-market-tab garage-trick-tab','搞怪系列',()=>openTransport('41000056',true),!!confirmation||exchanging||!marketOpened);
   tab.setAttribute('aria-pressed','false');nav.append(tab);
  }
  const gen=scopeGeneration,view=viewGeneration;
  nav.append(button('garage-market-tab garage-gun-tab','喷枪',()=>openGunRack('',
    ()=>valid(gen,view)&&!writeBusy&&!confirmation&&!exchanging&&marketOpened,close,fail),
    !!confirmation||exchanging||!marketOpened));
  panel.append(nav);
  if(root.BoxGarageGrowth?.openEquipment)panel.append(button('garage-workshop-devices','设备',()=>{
   if(writeBusy||confirmation||!valid())return;
   close();root.BoxGarageGrowth.openEquipment();
  },writeBusy||!!confirmation||exchanging));
 }
 function snowOffer(value){
  const r=value?.snowEntry;
  return r?.id==='41000041'&&r.image==='/legacy/UI/garage/snow/41000041-v1.svg'&&r.name==='雪小鸭'&&
   r.currency==='energy'&&r.resource==='snowCar'&&r.amount===1&&r.limit===1&&Number.isSafeInteger(r.price)&&r.price>0?r:null;
 }
 function savedSnow(value,r){
  const offer=savedOffer(snowOffer(value),r);
  return !!offer&&r.offerId===offer.id&&r.currency===offer.currency&&r.totalPrice===offer.price&&r.unitPrice===offer.price&&
   r.resource===offer.resource&&r.quantity===1&&r.unitAmount===1&&r.amount===1&&r.resourceBefore===0&&r.resourceAfter===1&&
   typeof r.instanceId==='string'&&!!r.instanceId&&Number.isSafeInteger(r.energyBefore)&&r.energyBefore>=offer.price&&
   r.energyAfter===r.energyBefore-offer.price&&r.reward===null;
 }
 function checkSnowOrder(body,result){
  const r=result?.purchase,proof=result?.workshop?.marketPurchases?.[0];
  const car=result?.garage?.cars?.find(c=>c.instanceId===r?.instanceId);
  if(!r||r.account!==bound.actor||!savedSnow(catalog,r)||r.requestId!==body.requestId||r.marketReceiptId!==body.marketReceiptId||
     result.workshop?.version!==body.expectedVersion+1||r.offerId!==body.offerId||r.totalPrice!==body.price||
     r.energyBefore!==body.expectedEnergy||result.garage?.energy!==r.energyAfter||!car||car.id!==r.offerId||
     car.receivedAt!==r.createdAt||proof?.receiptId!==r.receiptId||proof?.instanceId!==r.instanceId||
     proof?.requestId!==body.requestId||proof?.energyAfter!==r.energyAfter||proof?.offerId!==r.offerId)
   throw Error('未核对到冰雪系列赛车，请重新查看市场。');
 }
 function showSnow(grid,offer,car,waiting){
  const order=node('div','garage-workshop-order garage-market-order');
  const copy=node('div','garage-market-copy'),controls=node('div','garage-market-buttons');
  const r=data.marketPurchases.find(s=>s.offerId===offer.id);
  const reason=garage.canClaimStarter?'请先领取赛车装备':garage.training||garage.race?.status==='active'||data.activeResearch?
   '请先结束当前活动':garage.cars.length>=catalog.rules.maxCars?'车库已满':garage.energy<offer.price?'能量不足，请先补给':'';
  const heading=car?car.name+' · 已拥有':reason||'雪小鸭 · 冰雪系列入门车';
  copy.append(node('strong','',heading),node('span','garage-market-balance',
   car?.id==='41000045'?'冰雪系列五款赛车已全部研发完成':car?'每轮研发换一辆新车，保留经验和车饰':
    (offer.listPrice?'原价 '+offer.listPrice+' · 车展 ':'本地定价 ')+offer.price+' 能量 · 不扣盒晶'));
  if(car)controls.append(button('garage-market-equip','查看小车',()=>{
   close();if(!root.BoxGarageGrowth.openCarDetails(car.instanceId,'cars'))root.BoxGarageGrowth.openCars();
  },waiting));
  else if(!garage.canClaimStarter&&garage.energy<offer.price)
   controls.append(button('garage-market-buy','去补给',openMarket,waiting));
  else controls.append(button('garage-market-buy','购买雪小鸭',()=>{
   confirmation={version:data.version,fields:{requestId:requestId(),offerId:offer.id,marketReceiptId:data.marketOpenReceiptId,
    expectedEnergy:garage.energy,currency:offer.currency,price:offer.price,confirmed:true,server:bound.server}};
   render();
  },!!reason||waiting||!marketOpened||!data.marketOpenReceiptId));
  controls.append(button('garage-workshop-back','返回我的赛车',back,waiting));
  copy.append(controls);
  order.append(image(car?.image||offer.image,'garage-market-preview',car?.name||offer.name),copy);panel.append(grid,order);
  if(r&&r.instanceId===car?.instanceId)panel.append(node('p','garage-workshop-purchase-completed',
   '雪小鸭入库时支付 '+r.totalPrice+' 能量 · 当时剩余 '+r.energyAfter));
  if(!confirmation)return;
  const quote=confirmation,sheet=node('section','garage-workshop-confirmation');
  const {expectedEnergy:balance,price}=quote.fields;
  sheet.setAttribute('aria-label','确认能量购车');
  sheet.append(node('h3','','购买雪小鸭'),node('p','garage-workshop-confirm-copy',
   '冰雪系列同时限一辆 · 不自动换车\n'+(offer.listPrice?'原价 '+offer.listPrice+' · 车展 ':'本地定价 ')+price+' 能量\n能量 '+balance+' → '+(balance-price)),
   button('garage-workshop-confirm-buy','确认购买',()=>purchaseEnergy(quote,'buySnow')),
   button('garage-workshop-confirm-cancel','取消',()=>{confirmation=null;render();}));
  panel.append(sheet);
 }
 function carShowcase(){
  const wings=catalog.showcase.find(row=>row.id==='42000032'),pig=catalog.showcase.find(row=>row.id==='41000005');
  const offer=showcaseId===pig?.id?pig:wings,isCar=!!pig&&offer===pig;
  const snow=snowOffer(catalog),snowSelected=!!snow&&showcaseId===snow.id;
  const purchasedCar=garage.cars.find(car=>car.id===pig?.id);
  const retiredPig=garage.retirement?.spent?.includes(pig?.id);
  const hasWings=garage.charmCase?.owned?.includes(wings?.id),owned=isCar?!!purchasedCar:hasWings;
  const waiting=!!confirmation||exchanging,grid=node('div','garage-workshop-offers');
  const card=(name,src,sub,price,fn,selected=false)=>{
   const el=button('garage-workshop-offer'+(selected?' selected':''),'',fn,waiting);
   el.append(image(src,'garage-workshop-icon',''),node('strong','garage-workshop-offer-name',name),
    node('span','garage-workshop-offer-amount',sub),node('span','garage-workshop-offer-price',price));
   el.setAttribute('aria-label',name);el.setAttribute('aria-pressed',String(selected));
   grid.append(el);
  };
  if(!showcaseValid(offer)||!showcaseValid(wings)){panel.append(node('p','garage-workshop-quote','请重新打开车车商城'));return;}
  const select=id=>{transportLoad++;showcaseId=id;notice='';failed=false;render();};
  card('梦想翅膀','UI/garage/charms/42000032.svg','车饰 · 限购一次',hasWings?'已收藏':wings.price+' 盒晶',()=>select(wings.id),!isCar&&!snowSelected);
  if(showcaseValid(pig)){
   grid.dataset.vehicles='true';
   card(pig.name,pig.image,'车库 LV'+pig.level+' 起',purchasedCar?'已拥有':retiredPig?'已退役':pig.price+' 盒晶',()=>select(pig.id),isCar);
  }
  const winter=garage.cars.find(c=>/^4100004[1-5]$/.test(c.id));
  if(snow){
   grid.dataset.snow='yes';
   card(snow.name,snow.image,'冰雪系列',winter?'已拥有':snow.price+' 能量',()=>select(snow.id),snowSelected);
  }
  for(const item of vehicleShelf().filter(o=>o.id==='41000055')){
   grid.dataset.transport='yes';
   const kit=data.transport.recipes.find(r=>r.carId===item.id);
   card(item.name,item.image,'本机 LV'+item.level+' 起',kit.retired?'已退役':kit.instanceId?'已在车库':item.price+' 盒晶',()=>openTransport(item.id,true));
  }
  card('冰淇淋车','UI/garage/icecream/41000099-v1.svg','五种口味','前往兑换',()=>{close();root.BoxGarageGrowth.openExchange();});
  card('苹果车','UI/garage/native-reference/apple-car-v1.png','赛车研发','查看配方',openResearch);
  if(snowSelected)return showSnow(grid,snow,winter,waiting);
  const order=node('div','garage-workshop-order garage-market-order');
  const car=isCar?purchasedCar:garage.cars.find(c=>c.instanceId===garage.selectedCarId)||garage.cars[0];
  const base=image(isCar?pig.image:car?.image||'UI/garage/native-reference/apple-car-v1.png','garage-market-preview',isCar?pig.name:'梦想翅膀试戴效果');
  if(car?.paintId)base.dataset.paint=car.paintId;
  order.append(root.BoxGarageGrowth?.dressCar?.(base,isCar?car?.charmId:offer.id)||base);
  const w=root.BoxCrystals?.state,funds=w?.canTrade&&w.scope?.account===bound.actor&&w.scope.scene==='garage'?w.boxCrystals:null;
  const copy=node('div','garage-market-copy'),controls=node('div','garage-market-buttons');
  const receipt=data.marketPurchases.find(r=>r.offerId===offer.id);
  const reason=isCar&&(retiredPig?'已购买并退役':garage.canClaimStarter?'请先领取赛车':garage.level<pig.level?'需要车库 LV'+pig.level:
   garage.training||garage.race?.status==='active'||data.activeResearch?'请先完成当前活动':
   garage.cars.length>=catalog.rules.maxCars?'车库已满':'');
  copy.append(node('strong','',isCar?pig.name+' · '+(owned?'已在车库':reason||'动物系列 LV1'):
   '梦想翅膀 · '+(owned?'已加入车饰收藏':'仅装饰，不加速')),
   node('span','garage-market-balance','我的盒晶 '+(funds?.balance??'—')+'　'+
    (owned?(isCar?'去车库选择使用':'可在多辆车上使用'):(offer.listPrice?'取整后 ':'售价 ')+offer.price+' 盒晶')));
  if(owned)controls.append(button('garage-market-equip',isCar?'查看小猪车':car?'去装饰':'我的赛车',()=>{
   close();if(car)root.BoxGarageGrowth.openCarDetails(car.instanceId,'cars');else root.BoxGarageGrowth.openCars();
  },waiting));
  else if(reason)controls.append(button('garage-market-buy','购买赛车',()=>{},true));
  else if(!funds)controls.append(button('garage-market-reload','读取余额',refresh,waiting));
  else if(funds.balance<offer.price)controls.append(button('garage-market-exchange','兑换盒晶',exchangeCrystals,waiting));
  else controls.append(button('garage-market-buy',isCar?'购买赛车':'购买车饰',()=>{
   confirmation={offerId:offer.id,price:offer.price,marketReceiptId:data.marketOpenReceiptId,
    balance:funds.balance,walletRevision:funds.revision,version:data.version};
   render();
  },waiting||!marketOpened||!data.marketOpenReceiptId));
  controls.append(button('garage-workshop-back','返回我的赛车',back,waiting));
  copy.append(controls);order.append(copy);panel.append(grid,order);
  if(receipt)panel.append(node('p','garage-workshop-purchase-completed',offer.name+'已入库 · 支付 '+receipt.totalPrice+' 盒晶 · 当时余额 '+receipt.balanceAfter));
  if(confirmation){
   const quote=confirmation,sheet=node('section','garage-workshop-confirmation');
   sheet.setAttribute('aria-label',isCar?'确认赛车购买':'确认车饰购买');
   sheet.append(node('h3','','购买'+offer.name),node('p','garage-workshop-confirm-copy',
    (isCar?'限购一辆 · 保留当前出赛车辆':'车饰一件 · 可重复佩戴')+'\n支付 '+quote.price+' 盒晶\n余额 '+quote.balance+' → '+(quote.balance-quote.price)+' 盒晶'),
    button('garage-workshop-confirm-buy','确认购买',()=>payShowcase(quote)),
    button('garage-workshop-confirm-cancel','取消',()=>{confirmation=null;render();}));
   panel.append(sheet);
  }
 }
 let machineKind='fire',machineNotice='',machineNoticeUntil=0;
 const openMachines=kind=>{machineKind=typeof kind==='string'?kind:'fire';machineNotice='';return open('machines');};
 function installedOffer(value,id){
  return value?.machines?.flatMap(g=>g.tiers).find(t=>t.id===id&&!t.legacy);
 }
 function savedMachine(value,row){
  const offer=installedOffer(value,row.offerId);
  if(!offer||row.expo!==undefined)return false;
  const previous=value.machines.find(g=>g.kind===offer.kind).tiers[offer.tier-2];
  return row.quantity===1&&row.unitPrice===offer.price&&row.totalPrice===offer.price&&
   row.resource==='machine'&&row.resourceBefore===offer.tier-1&&row.resourceAfter===offer.tier&&
   row.previousId===(previous?.id??null)&&row.unitAmount===1&&row.amount===1&&row.reward===null&&
   Number.isSafeInteger(row.energyBefore)&&row.energyBefore>=offer.price&&
   row.energyAfter===row.energyBefore-offer.price&&row.readyAt>row.createdAt;
 }
 function checkMachine(body,result){
  const buying=body.action==='buyMachine';
  const s=installedOffer(catalog,buying?body.offerId:body.deviceId);
  const row=result?.garage?.machines?.[s?.kind],receipt=buying?result?.purchase:result?.production;
  const valid=receipt&&s&&row?.id===s.id&&row.readyAt===receipt.readyAt&&
   result.workshop?.version===body.expectedVersion+1&&
   (buying?receipt.requestId===body.requestId&&receipt.offerId===s.id&&receipt.previousId===body.previousId&&
    receipt.currency==='energy'&&receipt.energyBefore===body.expectedEnergy&&receipt.marketReceiptId===body.marketReceiptId&&savedMachine(catalog,receipt)&&
    result.garage.energy===receipt.energyAfter&&receipt.receiptId===result.workshop.marketPurchases?.[0]?.receiptId:
    receipt.equipmentId===s.id&&receipt.previousReadyAt===body.readyAt&&receipt.readyAt>body.readyAt&&
    receipt.energy===s.energy&&receipt.garageXp===s.garageXp&&[0,1].includes(receipt.wrenches));
  if(!valid)throw Error('设备回执发生变化，请核对车库');
 }
 async function sendMachine(action,fields,version){
  const view=viewGeneration;
  machineNotice='';
  const result=await act(action,{...fields,server:bound.server},version);
  if(view!==viewGeneration||!valid())return;
  if(!result){
   confirmation=null;
   const reason=notice||'请重新查看设备';
   await refresh();
   if(view!==viewGeneration||!valid())return;
   notice=reason;failed=true;render();return;
  }
  const p=result.production;
  machineNoticeUntil=serverTime()+4500;
  machineNotice=p?'收取成功 · 能量 +'+p.energy+' · 车库经验 +'+p.garageXp+(p.wrenches?' · 扳手 +1':''):
   '已安装'+installedOffer(catalog,result.purchase.offerId).name+' · 支付 '+result.purchase.totalPrice+' 能量';
  render();
 }
 const machineArt=kind=>['repair','tire'].includes(kind)?'UI/garage/lessons/'+(kind==='repair'?'toolbox':'tire')+'.svg':
  'UI/garage/machines/'+kind+'.svg';
 function machines(){
  header('车车商城 · 车库设备');
  if(!data||!catalog?.machines)return;
  const groups=catalog.machines,installed=garage.machines||{};
  const group=groups.find(g=>g.kind===machineKind)||groups[0];
  const row=installed[group.kind],tier=row?group.tiers.findIndex(t=>t.id===row.id)+1:0;
  const next=group.tiers[tier],current=group.tiers[tier-1],blocked=!marketOpened||!!confirmation;
  const back=()=>{close();root.BoxGarageGrowth?.openEquipment?.();};
  const grid=node('nav','garage-device-grid'),detail=node('section','garage-device-detail');
  const balance=node('div','garage-device-balance','车库 LV'+garage.level+'　能量 '+garage.energy+'　扳手 '+garage.wrenches);
  const counts=[];
  grid.setAttribute('aria-label','设备类别');
  for(const g of groups){
   const item=installed[g.kind],status=node('small','',item?'运转中':'未安装');
   const pick=button('garage-device-card','',()=>{
    machineKind=g.kind;machineNotice='';notice='';failed=false;render();
   },blocked);
   pick.dataset.kind=g.kind;pick.setAttribute('aria-label','查看'+g.label+'设备');
   pick.setAttribute('aria-pressed',String(group.kind===g.kind));
   pick.append(image(machineArt(g.kind),'garage-device-icon'),node('strong','',g.label),status);
   grid.append(pick);
   if(item)counts.push([status,item]);
  }
  const clock=node('span','garage-device-clock');
  const label=node('div','garage-device-now');
  label.append(image(machineArt(group.kind),'garage-device-hero'),node('b','',row?.name||group.label+'设备'),clock);
  detail.append(label);
  const rates=node('div','garage-device-rates');
  for(const s of group.tiers){
   const level=node('div','garage-device-tier');
   level.dataset.state=s===current?'owned':s.tier<tier?'past':s===next?'next':'later';
   const price=s===current?'使用中':s.tier<tier?'已替换':!s.price?'礼包安装':s.price+' 能量';
   level.append(node('strong','',s.name),node('span','','LV'+s.level),node('b','',price),
    node('small','','每 '+s.intervalMs/60000+' 分钟 · 能量 +'+s.energy+' · 车库经验 +'+s.garageXp));
   rates.append(level);
  }
  const actions=node('footer','garage-device-actions'),hint=node('p','garage-device-hint');
  const fallback=next?.legacy;
  const buy=button('garage-device-buy',fallback?'去基础设备':!next?'已到最高档':tier?'升级设备':'购买设备',()=>{
   if(fallback)return back();
   if(!next)return;
   confirmation={offerId:next.id,version:data.version,previousId:row?.id??null,marketReceiptId:data.marketOpenReceiptId,price:next.price,expectedEnergy:garage.energy};
   render();
  },blocked||!next);
  const collect=button('garage-device-collect',current?.legacy?'去基础设备收取':'收取产出',()=>{
   if(current?.legacy)return back();
   if(row)sendMachine('collectMachine',{deviceId:row.id,readyAt:row.readyAt},data.version);
  },blocked||!row);
  actions.append(collect,buy);
  detail.append(rates,hint,actions);
  const nav=node('div','garage-device-nav');
  nav.append(button('garage-device-back','返回设备',back,blocked),
   node('small','','本地档位与产量 · 同类只能升档 · 新设备收取时需持有 1 把扳手，有机会多得 1 把'),
   button('garage-device-tools','去补给',openMarket,blocked));
  panel.append(balance,grid,detail,nav);
  const update=()=>{
   const now=serverTime(),ready=row&&now>=row.readyAt;
   for(const [tip,item] of counts){
    const text=item.readyAt<=now?'可收取':'运转中';
    if(tip.textContent!==text)tip.textContent=text;
    tip.dataset.ready=String(item.readyAt<=now);
   }
   const left=Math.max(0,Math.ceil(((row?.readyAt||0)-now)/1000));
   const text=!row?'尚未安装':ready?'产出就绪':Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
   if(text!==clock.textContent)clock.textContent=text;
   const needWrench=current&&!current.legacy&&garage.wrenches<1;
   const reason=garage.canClaimStarter?'请先去车库领取赛车装备':ready?'先收取已有产出，再升级':!next?'已装上最高档设备':
    garage.level<next.level?'升级车库到 LV'+next.level+' 可解锁下一档':garage.energy<next.price?'能量不足，请先收取或补给':'';
   const line=(now<machineNoticeUntil&&machineNotice)||(needWrench&&ready?'收取需一把扳手，请到补给处购买':reason||'确认后安装，运转中的倒计时会保留');
   if(line!==hint.textContent)hint.textContent=line;
   buy.disabled=writeBusy||blocked||!!reason;
   collect.disabled=writeBusy||blocked||!ready||!!needWrench;
  };
  update();frameTimer=setInterval(update,500);
  if(confirmation&&next){
   const q=confirmation,sheet=node('section','garage-workshop-confirmation garage-device-confirm');
   sheet.setAttribute('role','alertdialog');sheet.setAttribute('aria-label','核对设备价格');
   sheet.append(node('h3','',row?'升级为'+next.name:'购买'+next.name),
    node('p','garage-workshop-confirm-copy',(row?'将替换'+row.name+'，升级后不能降档':'每类仅可安装一台')+
     '\n支付 '+q.price+' 能量 · 当前 '+garage.energy+' → '+(garage.energy-q.price)+'\n每 '+next.intervalMs/60000+' 分钟获得 '+next.energy+' 能量和 '+next.garageXp+' 车库经验'),
    button('garage-workshop-confirm-buy','确认安装',()=>sendMachine('buyMachine',{
     offerId:q.offerId,marketReceiptId:q.marketReceiptId,previousId:q.previousId,expectedEnergy:q.expectedEnergy
    },q.version)),button('garage-workshop-confirm-cancel','取消',()=>{confirmation=null;render();}));
   panel.append(sheet);
  }
 }
 function validParkingOffers(value){
  if(value?.parkingCards===undefined)return true;
  return Array.isArray(value.parkingCards)&&value.parkingCards.length===2&&value.parkingCards.every((s,i)=>
    s?.card===(i?'red':'green')&&s.id==='parking-'+s.card&&s.level===(i?30:20)&&s.space===i+5&&
    s.currency==='energy'&&Number.isSafeInteger(s.price)&&s.price>0&&s.amount===1&&s.resource==='space-'+s.space&&
    s.name===(i?'红色':'绿色')+'车位卡');
 }
 function savedParking(value,r){
  const item=savedOffer(value.parkingCards?.find(s=>s.id===r.offerId),r);
  return !!item&&r.currency==='energy'&&r.unitPrice===item.price&&r.totalPrice===item.price&&
   r.resource===item.resource&&r.card===item.card&&r.space===item.space&&r.quantity===1&&
   r.resourceBefore===0&&r.resourceAfter===1&&r.amount===1&&r.unitAmount===1&&r.reward===null&&
   Number.isSafeInteger(r.parkingVersion)&&r.parkingVersion>0&&Number.isSafeInteger(r.energyBefore)&&
   r.energyBefore>=item.price&&r.energyAfter===r.energyBefore-item.price;
 }
 function checkSpaceOrder(body,result){
  const r=result?.purchase,p=result?.garage?.parking,s=p?.spaces?.[r?.space-1];
  const proof=result?.workshop?.marketPurchases?.[0];
  if(!r||r.account!==bound.actor||r.offerId!==body.offerId||r.requestId!==body.requestId||
     !savedParking(catalog,r)||r.totalPrice!==body.price||r.marketReceiptId!==body.marketReceiptId||
     result.workshop?.version!==body.expectedVersion+1||r.energyBefore!==body.expectedEnergy||
     r.parkingVersion!==body.parkingVersion+1||p?.version!==r.parkingVersion||result.garage.energy!==r.energyAfter||
     !s?.open||s.id!==r.space||s.card!==r.card||proof?.receiptId!==r.receiptId||
     proof?.requestId!==body.requestId||proof?.energyAfter!==r.energyAfter||proof?.offerId!==r.offerId)
   throw Error('未核对到购买的车位卡，请重新查看市场。');
 }
 async function purchaseEnergy(order,action){
  if(order!==confirmation||writeBusy||!valid()||!marketOpened)return;
  const view=viewGeneration;
  const result=await act(action,order.fields,order.version);
  if(view!==viewGeneration||!valid())return;
  if(result)return;
  const reason=notice||'请重新查看市场';
  confirmation=null;await refresh();
  if(view!==viewGeneration||!valid())return;
  if(action==='buySnow'){
   const q=order.fields;
   const r=data?.marketPurchases?.find(s=>s.requestId===q.requestId&&s.marketReceiptId===q.marketReceiptId);
   if(r&&savedSnow(catalog,r)&&r.totalPrice===q.price&&r.energyBefore===q.expectedEnergy&&
      garage.cars.some(c=>c.instanceId===r.instanceId&&c.id===q.offerId&&c.receivedAt===r.createdAt)){
    notice='已查到雪小鸭，未重复扣款';failed=false;render();return;
   }
  }
  notice=reason;failed=true;render();
 }
 function parkingCards(){
  const board=node('section','garage-shop-spaces');
  if(!data||!catalog?.parkingCards){board.append(node('h3','','正在读取车位卡…'));panel.append(board);return;}
  const order=confirmation,book=garage.parking;
  if(order){
   const {price,expectedEnergy}=order.fields;
   const sheet=node('div','garage-card-order');
   sheet.append(node('h3','','确认使用'+order.name),node('strong','','能量 '+expectedEnergy+' → '+(expectedEnergy-price)),
    node('p','','消耗 '+price+' 赛车能量，立即开放 '+order.space+' 号车位。'),
    node('p','','不改变已有车辆，每种卡只能购买一次。'));
   const actions=node('div','garage-card-buttons');
   actions.append(button('','再想想',()=>{confirmation=null;render();}),
    button('garage-card-buy','确认购买并使用',()=>purchaseEnergy(order,'buyParkingCard')));
   sheet.append(actions);board.append(sheet);panel.append(board);return;
  }
  for(const offer of catalog.parkingCards){
   const slot=book?.spaces.find(s=>s.id===offer.space&&s.card===offer.card);
   const open=slot?.open,locked=garage.level<offer.level;
   const busy=!!garage.training||garage.race?.status==='active'||!!data.activeResearch;
   const disabled=!marketOpened||!slot||locked||open||busy||garage.energy<offer.price;
   const card=node('article','garage-shop-card');card.dataset.color=offer.card;
   const ticket=node('div','garage-card-ticket');
   ticket.append(node('b','',offer.space),node('strong','',offer.name));
   const balance=data.marketPurchases.find(r=>r.offerId===offer.id);
   const fee=node('span','',open?(balance?'购买时能量 '+balance.energyBefore+' → '+balance.energyAfter:'车位已开放'):
    '车库 '+offer.level+' 级 · '+(offer.listPrice?offer.listPrice+' → ':'')+offer.price+' 能量');
   const label=open?'已开放':!slot?'先领装备':locked?'需要 '+offer.level+' 级':busy?'车库忙碌中':garage.energy<offer.price?'能量不足':'购买'+offer.name;
   card.append(ticket,fee,button('garage-card-buy',label,()=>{
    confirmation={version:data.version,name:offer.name,space:offer.space,
     fields:{offerId:offer.id,price:offer.price,currency:'energy',expectedEnergy:garage.energy,confirmed:true,
      server:bound.server,parkingVersion:book.version,marketReceiptId:data.marketOpenReceiptId}};
    notice='';failed=false;render();
   },disabled));
   board.append(card);
  }
  const actions=node('div','garage-card-buttons');
  actions.append(button('','返回道具',()=>{marketTab='tools';notice='';failed=false;render();}),
   button('garage-card-park','安排车位',()=>{
    const latest=data.marketPurchases.find(r=>r.card);
    close();root.BoxGarageGrowth?.openParking?.(latest?.space);
   },!book||!root.BoxGarageGrowth?.openParking));
  board.append(actions);panel.append(board);
 }
 function market(){
  if(marketTab==='transport'&&transportDesk&&!expired){
   panel.dataset.marketTab='transport';header(transportDesk.title);
   if(marketOpened)frameTimer=setInterval(marketClock,500);
   transportDesk.draw(panel);return;
  }
  if(expired&&marketTab==='transport'){marketTab='cars';panel.dataset.marketTab='cars';transportLoad++;transportDesk=null;}
  header(expired?'车车商城':catalog?.expo?'车车商城 · 车展八折':'车车商城');resources();marketTabs();
  if(expired){
   const box=node('section','garage-expo-expired');
   box.append(image('UI/garage/lessons/energy.svg','',''),node('h3','','报价已更新'),
    node('p','','商品价格已变化，旧报价已失效。'),
    node('p','','重新核价后，请核对数量和总价再购买。'));
   panel.append(box);return;
  }
  if(marketOpened)frameTimer=setInterval(marketClock,500);
  if(catalog?.expo&&!notice&&!writeBusy)
   panel.append(node('p','garage-expo-note','5 月 9 至 22 日 · 赛车和道具八折 · 设备除外 · 本地按整单向上取整'));
  panel.dataset.marketTab=marketTab;
  if(marketTab==='parking')return parkingCards();
  if(marketTab==='cars'&&data&&catalog?.showcase)return carShowcase();
  if(marketTab==='tools'&&catalog?.parkingCards){
   panel.append(button('garage-shop-open-cards','车位卡',()=>{
    marketTab='parking';notice='';failed=false;render();
   },!marketOpened||!!confirmation));
  }
  const grid=node('div','garage-workshop-offers');
  for(const row of catalog?.offers||[]){const tile=button('garage-workshop-offer'+(selectedOffer===row.id?' selected':''),'',()=>{selectedOffer=row.id;confirmation=null;render();},!!confirmation);tile.dataset.offerId=row.id;tile.setAttribute('aria-label','选择'+row.name);tile.setAttribute('aria-pressed',String(selectedOffer===row.id));const asset={'local-energy':'energy','local-wrench':'wrench','local-egg-crystal':'egg'}[row.id];
   tile.append(image('UI/garage/lessons/'+asset+'.svg','garage-workshop-icon',''),node('strong','garage-workshop-offer-name',row.name),node('span','garage-workshop-offer-amount','每份 '+row.amount),node('span','garage-workshop-offer-price',row.price+' 盒币'));if(row.listPrice){
    const price=tile.querySelector('.garage-workshop-offer-price');
    price.className+=' garage-expo-price';
    if(row.listPrice!==row.price){price.textContent='';price.append(node('s','',row.listPrice+' '),node('span','',row.price+' 盒币'));}
   }
   grid.append(tile);}panel.append(grid);
  if(data){const order=node('div','garage-workshop-order'),label=node('label','garage-workshop-quantity-label','购买数量'),input=node('input','garage-workshop-quantity');input.type='number';input.min='1';input.max='100';input.step='1';input.value=quantity;input.disabled=writeBusy||!!confirmation;input.setAttribute('aria-label','购买数量，1至100');const token=scopeGeneration,view=viewGeneration,render=renderGeneration;input.addEventListener('input',()=>{if(!input.disabled&&input.isConnected&&valid(token,view)&&render===renderGeneration&&!writeBusy){quantity=String(input.value);confirmation=null;updateQuote();}});label.append(input);order.append(label,node('p','garage-workshop-quote',''),button('garage-workshop-buy','购买',quotePurchase,!marketOpened),button('garage-workshop-back','返回我的赛车',back));panel.append(order);updateQuote();}
  const saved=purchase?.currency==='coins'?purchase:data?.marketPurchases.find(row=>row.currency==='coins');if(saved){const result=node('p','garage-workshop-purchase-completed','已购买 '+saved.amount+' '+(catalog?.offers.find(row=>row.id===saved.offerId)?.name||'补给')+'，花费 '+saved.totalPrice+' 盒币'+(saved.expo?.saved?' · 车展省 '+saved.expo.saved+' 盒币':''));result.dataset.receiptId=saved.receiptId;panel.append(result);}
  if(confirmation){const quote=confirmation,sheet=node('section','garage-workshop-confirmation');sheet.setAttribute('aria-label','确认市场购买');sheet.append(node('h3','','确认购买'),node('p','garage-workshop-confirm-copy',quote.name+' × '+quote.quantity+' 份\n获得 '+quote.amount+' '+quote.name+'\n'+(quote.expoYear?'原价 '+quote.original+' 盒币 · 车展':'')+'合计 '+quote.totalPrice+' 盒币'),button('garage-workshop-confirm-buy','确认购买',()=>act('buyMarket',{offerId:quote.offerId,quantity:quote.quantity,marketReceiptId:quote.marketReceiptId,
    ...(quote.expoYear&&{expoYear:quote.expoYear,totalPrice:quote.totalPrice,confirmed:true,server:bound.server,requestId:quote.requestId})},quote.version)),button('garage-workshop-confirm-cancel','取消',()=>{confirmation=null;render();}));panel.append(sheet);}
 }
 function tick(){if(!panel||!valid()||mode!=='research'||!data?.activeResearch)return;tickQueue();const job=currentJob();if(!job)return;const remaining=Math.max(0,Math.ceil((job.readyAt-serverTime())/1000)),text=panel.querySelector('.garage-workshop-countdown'),finish=panel.querySelector('.garage-workshop-finish'),fill=panel.querySelector('.garage-workshop-progress-fill');if(text)text.textContent=remaining?'研发剩余 '+(job.pair?Math.floor(remaining/60)+' 分 '+String(remaining%60).padStart(2,'0'):remaining)+' 秒':'研发已完成，可以收取';if(finish)finish.disabled=writeBusy||remaining>0||exchanging||!!confirmation;if(job.pair)rushClock(job);if(fill)fill.style.width=String(Math.max(0,Math.min(1,(serverTime()-job.startedAt)/(job.readyAt-job.startedAt)))*100)+'%';}
 function render(){if(!panel||!valid())return;stopClock();renderGeneration++;panel.replaceChildren();panel.className='garage-workshop-panel garage-workshop-'+mode;panel.dataset.version=String(data?.version??'');if(mode==='research')research();else if(mode==='machines')machines();else market();status();}
 function onProfile(value){if(!value?.account)return;if(value.account===actorProfile.account&&Number.isSafeInteger(actorProfile.revision)&&(!Number.isSafeInteger(value.revision)||value.revision<actorProfile.revision))return;actorProfile=value;reconcile();if(opened)render();}
 function init(options={}){config={...config,...options};actorProfile=options.profile||profile()||{};if(!initialized){initialized=true;root.addEventListener('box:profile',event=>onProfile(event.detail?.profile||event.detail));root.addEventListener('box:scenechange',()=>{leaving=true;close();scopeGeneration++;bound=null;});root.addEventListener('box:scenechanged',()=>{leaving=false;reconcile();});root.addEventListener('box:social',reconcile);root.addEventListener('box:logout',()=>{leaving=true;close();scopeGeneration++;bound=null;});root.addEventListener('pagehide',()=>{leaving=true;close();scopeGeneration++;bound=null;});}reconcile();return api;}
 async function openVehicle(carId){
  const here=scope();
  await open('market','cars');
  if(mode==='market'&&equal(here,scope())&&valid()&&marketTab==='cars')await openTransport(carId);
 }
 const api={init,openVehicle,openResearch,openMarket,openGunRack,openParkingCards,openMachines,refresh,setOwner,onProfile,close,sceneChanged:close,get visible(){return opened;},get mode(){return mode;},get state(){return data;},get garage(){return garage;}};root.BoxGarageWorkshop=api;
})(window);
