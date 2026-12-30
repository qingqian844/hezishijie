/* Recorded nine-card board. A successful server receipt is the only reveal;
 * no client seed grant, member entitlement, currency debit or reward draw. */
(function(root){
 'use strict';
 const ART='/legacy/UI/farm-flip/',REQUEST_ID=/^[A-Za-z0-9_-]{8,80}$/;
 const assets=Object.freeze({board:ART+'board-v1.png',card:ART+'card-v1.png',seeds:'/legacy/life/seed-jars.png',backpack:'/legacy/life/timed-backpack-icon.png',
   paper:'/legacy/life/materials/sheet.svg',house:'/legacy/UI/bb_button/home.png'});
 let settings={},profile={},state=null,layer=null,panel=null,initialized=false,epoch=0,reading=null,writing=null,errorText='',info='',result=null,animating=-1,animationTimer=null,pollTimer=null,focusBefore=null;
 const orders=new Map(),walletOwner={};let offer=null,exchanging=false;
 let content=null,route=null,reviewing=false;
 const station=()=>root.BoxAPI?.getProfile?.()?.server;
 const tickets=new Map(),$=s=>document.querySelector(s),make=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls;if(text!==undefined)el.textContent=String(text);return el;};
 const identity=()=>String(root.BoxAPI?.getProfile?.()?.account||profile.account||'');
 const busy=()=>!!writing&&writing.account===identity();
 function button(cls,label,fn,disabled=false){const el=make('button',cls,label);el.type='button';el.disabled=disabled;el.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(el.isConnected&&!el.disabled)fn();});return el;}
 function picture(src,cls,alt=''){const el=make('img',cls);el.src=src;el.alt=alt;el.draggable=false;return el;}
 function nonce(){if(root.crypto?.randomUUID)return root.crypto.randomUUID();if(!root.crypto?.getRandomValues)throw Error('暂时无法确认翻牌，请重新打开页面');const a=root.crypto.getRandomValues(new Uint8Array(16));a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128;const h=[...a].map(n=>n.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);}
 const price=8,currency='boxCrystals';
 const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);
 const jars={
   '22000001':['棉花',1],'22000002':['草莓',0],'22000004':['水稻',2],'22000005':['苹果',3],
   '22000027':['火龙果','market/extra-22000027.svg']
 };
 const rows=Object.keys(jars);
 const paper=r=>r?.materialId==='31000001';
 const reward=r=>r&&Object.keys(r).length===3&&(
   paper(r)&&!Object.hasOwn(r,'cropId')&&r.name==='纸板'&&r.quantity===3||
   !Object.hasOwn(r,'materialId')&&typeof r.cropId==='string'&&Object.hasOwn(jars,r.cropId)&&r.name===jars[r.cropId][0]&&r.quantity===2);
 const matches=(a,b)=>reward(a)&&reward(b)&&a.cropId===b.cropId&&a.materialId===b.materialId;
 const expanded=s=>s?.rules?.version===4;
 const tooFull=s=>expanded(s)&&s.paperStock>Number.MAX_SAFE_INTEGER-3;
 const isDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value);
 const validResult=v=>v&&Number.isInteger(v.cardIndex)&&v.cardIndex>=0&&v.cardIndex<9&&reward(v.reward)&&typeof v.receiptId==='string'&&v.receiptId.length>=8&&v.receiptId.length<=100&&REQUEST_ID.test(v.requestId)&&isDate(v.day)&&(v.chanceId===undefined||uuid(v.chanceId))&&
   (v.trialAfterId===undefined||uuid(v.trialAfterId)&&!v.chanceId);
 const validPurchase=p=>!!p&&uuid(p.chanceId)&&uuid(p.requestId)&&uuid(p.afterId)&&p.price===price&&p.currency===currency&&isDate(p.day);
 const sameWin=(r,t)=>validResult(r)&&r.requestId===t.requestId&&r.cardIndex===t.cardIndex&&r.chanceId===t.chanceId&&r.trialAfterId===t.trialAfterId;
 const validWallet=w=>Number.isSafeInteger(w?.revision)&&w.revision>=0&&Number.isSafeInteger(w.balance)&&w.balance>=0;
 const offered=()=>state?.rules?.paid?.available===true&&state.rules.paid.advertisedPrice===price&&state.rules.paid.currency===currency;
 function validState(data,account){
   const s=data?.farmFlip;
   if(data?.profile?.account!==account||data.profile.server!==station()||!Number.isSafeInteger(data.profile.revision)||s?.owner?.account!==account||
     s.accessible&&(data.profile.scene!=='farm'||(data.profile.visitOwner||account)!==account||data.profile.visitTeamId!=null)||
     !isDate(s.day)||typeof s.boardId!=='string'||s.boardId.length>=160||![1,2].includes(s.limit)||![0,1,2].includes(s.remaining)||s.remaining>s.limit||
     typeof s.accessible!=='boolean'||typeof s.canReveal!=='boolean'||(s.canReveal&&(!s.accessible||!s.remaining||s.capacityAvailable===false))||
     !Array.isArray(s.cards)||s.cards.length!==9||s.cards.some((row,i)=>row!==null&&(row.cardIndex!==i||!reward(row.reward))))return false;
   if(expanded(s)){
     if(!Number.isSafeInteger(s.paperStock)||s.paperStock<0||s.rules.rewardProbability!==1/6||
       typeof s.capacityAvailable!=='boolean'||tooFull(s)&&s.capacityAvailable)return false;
   }else if(s.paperStock!==undefined||paper(s.lastGrant?.reward)||paper(s.lastResult?.reward)||paper(data.result?.reward))return false;
   if(s.limit===2){
     if(s.rules?.envoy?.source!=='dreamTrial'||s.rules.envoy.available!==true||!Number.isSafeInteger(data.serverTime)||
        !Number.isSafeInteger(s.trialUntil)||s.trialUntil<=data.serverTime||
        s.remaining===2&&(s.lastGrant||s.trialAfterId||s.chanceId)||
        s.remaining===1&&!s.trialAfterId&&!s.chanceId)return false;
   }else if(s.trialUntil!=null||s.trialAfterId!=null)return false;
   if(s.trialAfterId!=null&&(!uuid(s.trialAfterId)||s.chanceId||s.remaining!==1||!s.lastGrant||
     s.lastGrant.trialAfterId||!s.lastGrant.chanceId&&s.lastGrant.receiptId!==s.trialAfterId))return false;
   if(s.lastResult){
     const r=s.lastResult,card=s.cards[r.cardIndex];
     if(!validResult(r)||r.day!==s.day||s.remaining||!matches(card?.reward,r.reward)||s.cards.filter(Boolean).length!==1)return false;
   }else if(s.cards.some(Boolean))return false;
   if(s.lastGrant&&(!validResult(s.lastGrant)||s.lastGrant.day!==s.day||
     s.lastResult&&(s.lastGrant.receiptId!==s.lastResult.receiptId||!sameWin(s.lastResult,s.lastGrant)||!matches(s.lastGrant.reward,s.lastResult.reward))))return false;
   if(s.lastPurchase&&!validPurchase(s.lastPurchase))return false;
   if(s.paidReady&&(!s.lastPurchase||!s.remaining||s.lastGrant&&!s.chanceId&&!s.trialAfterId))return false;
   if(s.chanceId&&(!uuid(s.chanceId)||s.chanceId!==s.lastPurchase?.chanceId||!s.paidReady||!s.remaining))return false;
   return !s.canBuy||!!(s.accessible&&s.capacityAvailable&&uuid(s.lastResult?.receiptId)&&!s.paidReady);
 }
 function adopt(value){if(value?.account!==identity())return;profile=root.BoxAPI?.adopt?.(value)||root.BoxAPI?.getProfile?.()||value;}
 function setState(data,account,scope){
   if(!validState(data,account))throw Error('翻牌资料暂时无法确认，请重新读取');
   state=data.farmFlip;
   if(!scope||!validWallet(data.boxCrystals)||!root.BoxCrystals?.accept?.(data,scope))adopt(data.profile);
 }
 function accepted(data,ticket){
   const r=data?.result;
   if(!validState(data,ticket.account)||!sameWin(r,ticket)||data.requestId!==ticket.requestId||data.receiptId!==r.receiptId)return false;
   const board=data.farmFlip,grant=board.lastGrant||board.lastResult;
   if(typeof data.replayed!=='boolean'||paper(r.reward)&&!data.replayed&&board.paperStock<3)return false;
   if(grant?.receiptId!==r.receiptId)return data.replayed===true&&r.day<=board.day&&grant?.requestId!==r.requestId;
   return sameWin(grant,ticket)&&matches(grant.reward,r.reward)&&grant.day===r.day;
 }
 function notifyReward(data){try{Promise.resolve(settings.onReward?.(data)).catch(()=>{});}catch(_){}}
 function showResult(value,review=false){
   reviewing=review;
   clearTimeout(animationTimer);result=null;
   const historical=review||value.receiptId!==(state?.lastGrant||state?.lastResult)?.receiptId;
   animating=historical?-1:value.cardIndex;render();const token=epoch;
   animationTimer=setTimeout(()=>{
     animationTimer=null;if(token!==epoch||!layer)return;
     animating=-1;result=value;render();panel.querySelector('.farm-flip-result-ok')?.focus();
   },historical||root.matchMedia?.('(prefers-reduced-motion: reduce)').matches?0:1950);
 }
 async function refresh(){
   if(!layer||busy()||offer||exchanging||animating>=0||result||info||!root.BoxAPI?.request)return null;
   const token=epoch,account=identity(),scope=root.BoxCrystals?.capture?.();
   if(reading?.token===token)return reading.promise;
   const task={token,promise:null};reading=task;errorText='';render();
   task.promise=(async()=>{
     try{
       for(let attempt=0;attempt<2;attempt++){
         const data=await root.BoxAPI.request('/api/farm/flip',{adoptProfile:false});
         if(token!==epoch||account!==identity()||!layer)return null;
         if(!validState(data,account))throw Error('翻牌资料暂时无法确认，请重新读取');
         const current=root.BoxAPI.getProfile?.();
         if(current?.account===account&&data.profile.revision<current.revision){
           if(!attempt)continue;
           throw Error('资料正在同步，请稍后重新读取');
         }
         setState(data,account,scope);
         const ticket=tickets.get(account),last=state.lastGrant||state.lastResult,order=orders.get(account);
         if(ticket&&sameWin(last,ticket)){
           tickets.delete(account);showResult(last);notifyReward(data);
         }
         // A read may reconcile an unknown result; it must never start a payment.
         if(order&&(state.lastPurchase?.requestId===order.requestId&&state.lastPurchase.afterId===order.afterId||
             state.lastResult?.receiptId!==order.afterId))orders.delete(account);
         return data;
       }
     }catch(error){
       if(token===epoch&&account===identity()&&layer)errorText=error.message||'读取失败，请重试';
       return null;
     }finally{
       if(reading===task)reading=null;
       if(token===epoch&&layer)render();
     }
   })();
   return task.promise;
 }
 async function reveal(index){
   const account=identity(),scope=root.BoxCrystals?.capture?.();
   if(!layer||busy()||exchanging||reading||animating>=0||result||offer||info||!state?.accessible||!Number.isInteger(index)||index<0||index>8)return false;
   let ticket=tickets.get(account);
   if(ticket&&ticket.cardIndex!==index)return false;
   if(!ticket&&(!state.canReveal||state.remaining<1||state.cards[index]))return false;
   try{
     if(!ticket){
       ticket={account,cardIndex:index,requestId:nonce(),boardId:state.boardId,day:state.day,chanceId:state.chanceId||undefined,trialAfterId:state.trialAfterId||undefined};
       tickets.set(account,ticket);
     }
   }catch(error){errorText=error.message;render();return false;}
   const token=epoch,job={account,ticket};writing=job;errorText='';info='';render();
   let reload=false;
   try{
     const body={cardIndex:ticket.cardIndex,requestId:ticket.requestId};
     if(ticket.chanceId)body.chanceId=ticket.chanceId;
     if(ticket.trialAfterId)body.trialAfterId=ticket.trialAfterId;
     const data=await root.BoxAPI.request('/api/farm/flip/reveal',{method:'POST',body,adoptProfile:false});
     if(!accepted(data,ticket))throw Error('翻牌结果暂时无法确认，请重试确认同一张牌');
     if(account!==identity()||tickets.get(account)!==ticket)return false;
     tickets.delete(account);
     if(token!==epoch||!layer){adopt(data.profile);return true;}
     if(data.profile.revision<(root.BoxAPI.getProfile()?.revision||0)){reload=true;notifyReward(data);return true;}
     setState(data,account,scope);notifyReward(data);showResult(data.result);return true;
   }catch(error){
     if(token===epoch&&account===identity()&&layer){
       errorText=error.status===401?'登录已失效，请重新登录':error.message||'结果未确认，请重试确认同一张牌';
       if(error.status>=400&&error.status<500&&error.status!==429){
         tickets.delete(account);reload=['FLIP_BOARD_CHANGED','FARM_FLIP_DAILY_LIMIT','SEED_CAPACITY','MATERIAL_CAPACITY','FLIP_REQUEST_CONFLICT'].includes(error.code);
       }
     }
     return false;
   }finally{
     if(writing===job)writing=null;
     if(account===identity()&&layer){render();if(token!==epoch||reload)refresh();}
   }
 }
 function prizeIcon(value,cls='farm-flip-seed'){
   if(paper(value))return picture(assets.paper,cls+' farm-flip-paper','纸板');
   const el=make('span',cls);el.setAttribute('aria-hidden','true');
   const art=jars[value.cropId][1];
   if(typeof art==='number'){
     el.style.backgroundImage='url("'+assets.seeds+'")';el.style.backgroundSize='400% 100%';
     el.style.backgroundPosition=(art*100/3)+'% 50%';
   }else el.style.backgroundImage='url("/legacy/life/'+art+'")';
   return el;
 }
 function showInfo(kind){
   if(busy()||result||offer||animating>=0)return;
   if(kind==='member'&&state?.rules?.envoy?.available){
     info=state.limit===2?'密使体验有效至 '+new Date(state.trialUntil+28800000).toISOString().slice(0,16).replace('T',' ')+'（北京时间），每天可免费翻两次。':
       '密使体验期间每天免费翻两次。到巴拉布城东，点「密使体验」海报查看领取日历。';
   }else info=kind==='member'?'原版密使每天有2次机会。当前没有密使权益服务，暂不开放申请。':'请先用完已有的翻牌机会。再翻一次需8盒晶，不会扣除盒币或魔法水晶。';
   result=null;render();panel.querySelector('.farm-flip-info-ok')?.focus();
 }
 // The wallet may be shared with an open backpack or shop. Never infer balance
 // from coins, a cached farm profile, the magic crystals, or the reward icons.
 function funds(){
   const w=root.BoxCrystals?.state;
   return w?.scope?.account===identity()&&w.scope.scene==='farm'&&(w.scope.server===undefined||w.scope.server===station())&&w.canTrade&&validWallet(w.boxCrystals)?w.boxCrystals:null;
 }
 function purchasable(){
   return layer&&!busy()&&!reading&&!exchanging&&!tickets.has(identity())&&!info&&!result&&animating<0&&offered()&&
     state.canBuy===true&&state.owner.account===identity()&&uuid(state.lastResult?.receiptId);
 }
 function exchange(){
   if(!purchasable()||!root.BoxCrystals?.open)return;
   const token=epoch;offer=null;exchanging=true;render();
   const done=()=>{
     if(token!==epoch||!layer)return;
     exchanging=false;panel.focus();refresh();
   };
   if(!root.BoxCrystals.open({owner:walletOwner,onClose:done}))done();
 }
 function cancelDialog(){
   if(result)route=null;
   result=null;info='';offer=null;render();
   (panel.querySelector('.farm-flip-extra')||panel).focus();
 }
 function confirmTurn(){
   if(!purchasable()||offer)return;
   const before=funds();
   if(!before){refresh();return;}
   offer={account:identity(),server:station(),afterId:state.lastResult.receiptId,before,token:epoch};
   errorText='';render();panel.querySelector('.farm-flip-cancel')?.focus();
 }
 function paymentMatches(data,body,account,before){
   const p=data?.purchase,s=data?.farmFlip,balance=data?.boxCrystals;
   if(!validState(data,account)||!validWallet(balance)||!validPurchase(p)||p.requestId!==body.requestId||
      p.afterId!==body.afterId||typeof data.replayed!=='boolean')return false;
   // An old receipt can arrive after its turn has already been spent in a different tab.
   if(data.replayed)return true;
   return p.day===s.day&&s.lastPurchase?.requestId===body.requestId&&s.lastPurchase.afterId===p.afterId&&
     s.chanceId===p.chanceId&&balance.revision>before.revision&&
     (balance.revision!==before.revision+1||balance.balance===before.balance-price);
 }
 async function pay(quote){
   if(!quote||quote!==offer||quote.token!==epoch||!purchasable())return;
   const {before,account,afterId,token}=quote,wallet=root.BoxCrystals,current=funds();
   if(account!==identity()||quote.server!==station()||afterId!==state.lastResult.receiptId||before.balance<price||
     before.balance!==current?.balance||before.revision!==current.revision){
     offer=null;refresh();return;
   }
   const scope=wallet.capture();
   let body=orders.get(account);
   if(!body||body.afterId!==afterId){
     try{body={requestId:nonce(),price,currency,afterId};}
     catch(error){offer=null;errorText=error.message;render();return;}
   }
   const release=wallet.reserveOperation?.(body.requestId,scope);
   offer=null;
   if(!release){errorText='钱包正在同步，请稍后重试';render();return;}
   orders.set(account,body);
   const job={account,body};writing=job;render();
   let reload=false;
   try{
     const data=await root.BoxAPI.request('/api/farm/flip/chance',{method:'POST',body,adoptProfile:false});
     if(account!==identity()||quote.server!==station()||orders.get(account)!==body)return;
     if(!paymentMatches(data,body,account,before))throw Error('购买回执有误');
     orders.delete(account);
     const accepted=wallet.accept(data,scope);
     if(token!==epoch||!layer)return;
     if(!accepted||data.profile.revision<root.BoxAPI.getProfile()?.revision){reload=true;return;}
     state=data.farmFlip;
   }catch(error){
     if(token!==epoch||account!==identity()||!layer)return;
     if(error.status>=400&&error.status<500&&error.status!==429){
       orders.delete(account);
       if(error.status===409||error.status===403)reload=true;
       else errorText=error.status===401?'登录已失效，请重新登录':'购买未完成，请重新读取';
     }else errorText='上次购买未确认，请先核对结果';
   }finally{
     release();
     if(writing===job)writing=null;
     if(account===identity()&&layer){render();if(token!==epoch||reload)refresh();}
   }
 }
 function renderQuote(quote){
   const enough=quote.before.balance>=price,dialog=make('section','farm-flip-confirm');
   dialog.setAttribute('role','alertdialog');dialog.setAttribute('aria-modal','true');
   dialog.setAttribute('aria-label',enough?'确认购买翻格子机会':'盒晶不足');
   const copy=make('div','farm-flip-confirm-copy');
   if(enough)copy.append(make('span','','确定要花'),make('b','','8'),make('span','','盒晶增加'),make('br',''),
     make('b','','1'),make('span','','次翻格子机会吗？'));
   else copy.append(make('span','','盒晶不足，还差'),make('b','',price-quote.before.balance),make('span','','盒晶。'));
   dialog.append(copy,button('farm-flip-confirm-pay',enough?'确定':'兑换盒晶',()=>enough?pay(quote):exchange()),
     button('farm-flip-cancel','取消',cancelDialog),button('farm-flip-dismiss','',cancelDialog));
   dialog.querySelector('.farm-flip-dismiss').setAttribute('aria-label','关闭提示');
   content.append(dialog);
 }
 // Result links are only shortcuts. Re-open the actual inventories and let
 // the existing furniture book quote and confirm a recipe on its own.
 function ownPlace(scene,actor){
   const p=root.BoxAPI.getProfile(),net=root.BoxOnline;
   return p?.account===actor.account&&p.server===actor.server&&p.scene===scene&&
     (!p.visitOwner||p.visitOwner===actor.account)&&p.visitTeamId==null&&
     (!root.BoxScenes||root.BoxScenes.current===scene)&&
     (!root.BoxSocial?.ownerForScene||root.BoxSocial.ownerForScene(scene)===actor.account)&&
     (!net||net.ready&&net.room?.scene===scene&&net.room.server===actor.server&&net.room.owner===actor.account);
 }
 async function seePrize(mode,value,alert){
   if(result!==value||busy()||route||!state?.accessible)return;
   const actor={account:identity(),server:station()},token=epoch;
   if(!ownPlace('farm',actor)){alert.textContent='请等自家农场同步后再试。';return;}
   if(mode==='seeds'){
     if(!root.BoxFarm?.active||!root.BoxFarm.showDrawer||paper(value.reward))return;
     route=actor;alert.textContent='正在核对种子仓库…';
     try{
       const data=await root.BoxFarm.refresh();
       if(route!==actor||token!==epoch||result!==value)return;
       if(!ownPlace('farm',actor))throw Error();
       if(data?.readOnly||data?.profile?.account!==actor.account||data.profile.server!==actor.server||
          (data.farm?.owner?.account||data.farm?.ownerAccount)!==actor.account||!root.BoxFarm.active)
         throw Error();
       close();root.BoxFarm.showDrawer('seeds',null,value.reward.cropId);
     }catch{if(route===actor&&token===epoch)alert.textContent='种子仓库尚未同步，请再试。';}
     finally{if(route===actor)route=null;}
     return;
   }
   if(!paper(value.reward)||!root.BoxSocial?.goHome)return;
   const scene='mushroom1';
   close();route=actor;
   const current=()=>route===actor&&!layer&&root.BoxScenes?.current===scene&&identity()===actor.account&&station()===actor.server&&
     !root.BoxHome?.visible&&!root.BoxCraft?.visible&&!$('#game2 iframe');
   const onReady=async()=>{
     try{
       if(!current())return;
       await root.BoxOnline?.ensureSceneProfile?.({isCurrent:current});
       if(!current()||!ownPlace(scene,actor))return;
       if(mode==='materials')return await root.BoxHome.showWarehouse('materials',true);
       // 蘑菇洗手池 · 原卫生类单件配方，整套材料另算。
       return await root.BoxCraft.open({pieceId:'30010126'});
     }catch{
       if(current())root.swal?.({title:'格子屋',text:'位置尚未同步，请稍后打开材料仓库。',buttons:'确定'});
     }finally{if(route===actor)route=null;}
   };
   if(root.BoxSocial.goHome({scene,onReady})===false&&route===actor)route=null;
 }
 function resultSheet(value){
   const sheet=make('section','farm-flip-result'),icons=make('div','farm-flip-result-icons');
   const r=value.reward,material=paper(r),last=state.lastGrant||state.lastResult;
   const prefix=value.day!==state.day||value.receiptId!==last?.receiptId?'已确认上次翻牌：':reviewing?'翻牌记录：':'';
   sheet.setAttribute('role','dialog');sheet.setAttribute('aria-label','翻牌结果');
   icons.append(prizeIcon(r,'farm-flip-result-seed'),make('span','farm-flip-result-arrow','→'),
     picture(material?assets.house:assets.backpack,'farm-flip-result-backpack',material?'格子屋材料仓库':'种子仓库'));
   const copy=material?'纸板 +3 张，已放入格子屋材料仓库。\n仓库现有 '+state.paperStock+' 张纸板。':
     r.name+'种子+'+r.quantity+'已放入你的仓库，请查收！';
   const hint=make('p','farm-flip-path',material?'蘑菇洗手池 · 本机配方用纸板、棉布各 1 份。':'');
   hint.setAttribute('role','status');
   const actions=make('div','farm-flip-destinations');
   actions.append(button('farm-flip-result-ok','确定',cancelDialog));
   const go=(mode,label)=>button('farm-flip-target',label,()=>seePrize(mode,value,hint));
   if(material&&root.BoxSocial?.goHome)actions.append(go('materials','去材料仓库'),go('recipe','去看配方'));
   if(!material&&root.BoxFarm?.showDrawer)actions.append(go('seeds','去种子仓库'));
   sheet.append(make('h3','','翻牌结果'),icons,make('p','farm-flip-result-copy',prefix+copy),hint,actions);
   content.append(sheet);
 }
 function render(){
   if(!panel)return;
   content.replaceChildren();
   const heading=make('h2','farm-flip-title');
   [...'幸运格子翻翻翻'].forEach((c,i)=>heading.append(make('span',i<4?'':'farm-flip-hot-title',c)));
   const modal=!!(info||result||offer||exchanging),flipping=animating>=0;
   const blocked=modal||busy()||flipping||!!reading,exhausted=state?.remaining===0&&!flipping;
   content.append(heading,button('farm-flip-close','×',close,modal));
   content.append(make('p','farm-flip-instruction',exhausted?'啊呀，翻格子的机会已经用完啦！':'选一个喜欢的格子翻翻看吧，\n能翻到值钱的宝贝哦！'));
   const grid=make('div','farm-flip-grid');grid.setAttribute('aria-label','幸运格子九张牌');
   const pending=tickets.get(identity()),order=orders.get(identity());
   for(let i=0;i<9;i++){
     const row=state?.cards?.[i]||(flipping&&i===animating?state?.lastGrant:null),opened=flipping&&i===animating&&row;
     const style=opened?' is-revealed is-flipping':flipping?' is-ghost':exhausted?' is-locked':'';
     const card=button('farm-flip-card'+style,'',()=>reveal(i),blocked||!!pending||!state?.canReveal||!!row);
     card.dataset.index=String(i);
     card.setAttribute('aria-label',opened?row.reward.name+(paper(row.reward)?' × ':'种子 × ')+row.reward.quantity:exhausted?'格子已锁定':'翻开第 '+(i+1)+' 张牌');
     // The dim jars are scenery, not eight hidden draws or rewards.
     if(opened)card.append(prizeIcon(row.reward));
     else if(flipping)card.append(prizeIcon({cropId:rows[i%rows.length]}));
     else if(exhausted)card.append(make('span','farm-flip-lock'));
     else card.append(make('span','farm-flip-question','?'));
     grid.append(card);
   }
   content.append(grid);
   const rules=make('section','farm-flip-rules'+(expanded(state)?' farm-flip-pool':''));
   if(expanded(state)){
     rules.append(make('p','','每天免费 1 次，密使体验期间免费 2 次。'),
       button('farm-flip-member',state.limit===2?'密使体验中':'成为密使',()=>showInfo('member'),blocked),
       make('p','','8 盒晶可加 1 次，未用的付费机会会保留。'),
       make('p','farm-flip-odds','本机 · 六项各 1/6\n五种种子各 2 颗，或纸板 3 张。'));
     const last=state.lastGrant||state.lastResult;
     if(pending&&state.accessible)rules.append(button('farm-flip-member farm-flip-last','只查翻牌结果',refresh,blocked));
     else if(last&&state.accessible)rules.append(button('farm-flip-member farm-flip-last','查看最近奖品',()=>showResult(last,true),blocked));
   }else rules.append(make('p','','普通会员每天有1次翻格子的机会。'),make('p','','成为密使每天可拥有2次翻格子的机会哦！'),
     button('farm-flip-member',state?.limit===2?'密使体验中':'成为密使',()=>showInfo('member'),blocked),
     make('p','','只要花8盒晶即可获得1次翻格子的机会哦。'),make('p','','幸运格子中的礼品会不断更新，千万别错过！'));
   content.append(rules);
   const left=state?.limit===2&&!state.chanceId&&state.remaining?
     '密使免费还剩 '+state.remaining+' 次'+(state.paidReady?'，另存 1 次盒晶机会':''):
     state?.paidReady&&!state.chanceId?'本次免费，另有1次盒晶机会':
     state?.chanceId?'你还拥有 1 次盒晶翻牌机会':state?'你还拥有 '+(flipping?1:state.remaining)+' 次翻格子的机会':'正在读取翻格子机会…';
   content.append(make('p','farm-flip-remaining',left));
   if(exhausted&&offered()){
     const w=funds(),bar=make('div','farm-flip-payment'),locked=blocked||!purchasable();
     bar.append(make('span','farm-flip-price','8盒晶增加1次机会'),
       button('farm-flip-extra',order?'重试同一笔':'我要翻格子',confirmTurn,locked||!w||!!errorText),
       make('span','farm-flip-money','盒晶'),make('span','farm-flip-balance',w?w.balance:'—'),
       make('span','farm-flip-gem','♦'),button('farm-flip-exchange','兑换盒晶',exchange,locked||!root.BoxCrystals?.open));
     content.append(bar);
   }else if(!state?.rules?.paid)content.append(button('farm-flip-extra','再翻翻格子',()=>showInfo('extra'),blocked));
   if(state&&!state.accessible)content.append(make('p','farm-flip-access','请回自己的农场参加翻格子。'));
   else if(state?.capacityAvailable===false)content.append(make('p','farm-flip-access',tooFull(state)?'格子屋放不下 3 张纸板，请先整理材料仓库。':'种子仓库已满，请先播种或整理仓库。'));
   const status=make('p','farm-flip-status',busy()?(writing.body?'正在核对盒晶…':'正在确认翻牌结果…'):
     errorText||(pending?(pending.day!==state?.day&&!pending.chanceId&&!pending.trialAfterId?
       '上次免费翻牌已跨日，若原单未记下，重试将用今天的免费机会。':'结果尚未确认，请重试同一张牌。'):order?'可重新确认同一笔购买，或重新读取':''));
   status.setAttribute('role',errorText?'alert':'status');content.append(status);
   if(!blocked&&(errorText||!state||pending||order||exhausted&&state.canBuy&&!funds()))content.append(button('farm-flip-retry',pending?'重试确认这张牌':
     order?'核对上次购买':'重新读取',()=>pending?reveal(pending.cardIndex):refresh()));
   if(info){
     const sheet=make('section','farm-flip-info');sheet.setAttribute('role','dialog');
     sheet.append(make('h3','','系统提示'),make('p','',info),button('farm-flip-info-ok','知道了',cancelDialog));
     if(state?.rules?.envoy?.available&&state.accessible&&info.startsWith('密使体验')&&root.BoxGame?.visitDreamTrial){
       const token=epoch,who=identity();
       sheet.append(button('farm-flip-member','去城东看海报',()=>{
         if(token!==epoch||who!==identity()||!layer||!info||!sheet.isConnected||busy())return;
         close();root.BoxGame.visitDreamTrial();
       }));
     }
     content.append(sheet);
   }
   if(result)resultSheet(result);
   if(offer)renderQuote(offer);
 }
 function close(){
   epoch++;clearTimeout(animationTimer);animationTimer=null;clearInterval(pollTimer);pollTimer=null;
   if(exchanging)root.BoxCrystals?.close?.({owner:walletOwner});
   offer=null;exchanging=false;reading=null;animating=-1;result=null;info='';errorText='';state=null;
   layer?.remove();layer=null;panel=null;content=null;if(focusBefore?.isConnected)focusBefore.focus();focusBefore=null;
 }
 function open(){
   route=null;if(!initialized)init();if(layer)close();epoch++;
   focusBefore=document.activeElement;settings.stopMovement?.();
   layer=make('div','farm-flip-layer');layer.id='farmFlipLayer';
   panel=make('section','farm-flip-panel');panel.tabIndex=-1;panel.setAttribute('role','dialog');
   panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','幸运格子翻翻翻');
   // Keep the 1.5 MB board mounted while changing controls and receipts.
   content=make('div','farm-flip-content');
   const warmup=make('div','farm-flip-warmup');warmup.setAttribute('aria-hidden','true');
   warmup.append(picture(assets.seeds,''),picture('/legacy/life/market/extra-22000027.svg',''),picture('/legacy/life/farm-water-frame.png',''));
   panel.append(picture(assets.board,'farm-flip-board'),warmup,content);
   layer.append(panel);(settings.container||$('#mapContainer')||document.body).append(layer);
   for(const name of ['pointerdown','mousedown','click'])layer.addEventListener(name,e=>e.stopPropagation());
   layer.addEventListener('keydown',e=>{
     e.stopPropagation();
     if(e.key==='Escape'){
       e.preventDefault();if(result||info||offer)cancelDialog();else close();
     }else if(e.key==='Tab'){
       const nodes=[...panel.querySelectorAll('button:not(:disabled)')];if(!nodes.length)return;
       e.preventDefault();const index=nodes.indexOf(document.activeElement);
       nodes[e.shiftKey?(index<=0?nodes.length-1:index-1):(index+1)%nodes.length]?.focus();
     }
   });
   render();panel.focus();
   pollTimer=setInterval(()=>{if(!busy()&&!reading&&!result&&!info&&!offer&&!exchanging&&animating<0&&!tickets.has(identity()))refresh();},30000);
   return refresh();
 }
 function onProfile(next){
   if(!next?.account)return;
   if(profile.account&&profile.account!==next.account){
     route=null;close();tickets.clear();orders.clear();
   }else if(profile.server!==next.server||layer&&profile.scene==='farm'&&
       (next.scene!=='farm'||(next.visitOwner||next.account)!==(profile.visitOwner||profile.account))){
     route=null;close();
   }
   profile=next;
 }
 function leave(e){if(e?.detail?.id!=='mushroom1')route=null;close();}
 function profileEvent(e){onProfile(e.detail);}function init(options={}){settings={...settings,...options};onProfile(options.profile||root.BoxAPI?.getProfile?.());if(!initialized){initialized=true;root.addEventListener('box:profile',profileEvent);root.addEventListener('box:scenechanged',leave);root.addEventListener('pagehide',leave);root.addEventListener('box:logout',leave);}return api;}
 function destroy(){route=null;close();tickets.clear();orders.clear();if(initialized){root.removeEventListener('box:profile',profileEvent);root.removeEventListener('box:scenechanged',leave);root.removeEventListener('pagehide',leave);root.removeEventListener('box:logout',leave);}initialized=false;settings={};profile={};}
 const api={init,open,close,refresh,reveal,destroy,onProfile,assets,handleHotspot(id){if(!['farmFlip','luckyFlip','showCard'].includes(id))return false;open();return true;},get visible(){return !!layer;},get busy(){return busy();},get state(){return state?JSON.parse(JSON.stringify(state)):null;}};root.BoxFarmFlip=api;
})(window);
