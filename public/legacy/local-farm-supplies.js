/* Episode 1 36:16 and episode 2 22:09. The catalogue, inventory, clock,
 * receipt and currency all come from the farm API. No game state is granted
 * by a successful animation, a local timer or a click on a market tile. */
(function(root){
  'use strict';
  const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
  const whole=n=>Number.isSafeInteger(n)&&n>=0;
  const money=row=>row.currency==='crystals'?'盒晶':'盒币';
  const duration=row=>row.days?row.days+' 天':row.minutes?
    (row.minutes%60?row.minutes+' 分钟':row.minutes/60+' 小时'):'';
  const describe=row=>row.exchangeOnly?'麋鹿的心愿 · 每间圣诞小屋兑换 1 天。':row.days?'购入后在仓库换装；续期增加 '+row.days+' 天。':
    row.minutes?'单株生长时间减少 '+duration(row)+'，最多减到成熟。':
    row.effect==='thaw'?'让已冻结的空种植盆今天还能再播种 1 次。':
    row.bonus?'单株收获数量 +'+row.bonus+'，每株最多喷一次。':'使一瓶正在培育的种子立即完成，仍需到研究所领取。';

  root.createFarmSupplies=function(ui){
    const {make,button,message}=ui;
    let items=[],rules={},carrying=null,icon=null,shop=null,toolPage=0,basics=false,preview=null;
    const find=id=>items.find(row=>row.id===id);
    const owned=()=>ui.farm?.supplies;
    const quantity=row=>owned()?.stock?.[row?.id]||0;
    const enabled=()=>ui.active&&!ui.busy&&ui.allowed()&&!!owned()?.stock;
    const stateKey=()=>ui.actor()+':'+ui.server();
    const live=screen=>ui.active&&ui.modal===screen&&screen?.isConnected;
    function load(data){
      items=Array.isArray(data.farmSupplies)?data.farmSupplies.filter(row=>/^[a-z0-9-]+$/.test(row?.id)&&
        row.art==='/legacy/life/supplies/'+row.id+'.svg'&&['tools','reagents','backgrounds'].includes(row.tab)):[];
      rules=data.rules?.farmSupplies||{};
    }
    function picture(row){
      const art=make('img','farm-supply-image');
      art.src=row.art;art.alt='';art.draggable=false;return art;
    }
    function hint(tile,row,mode){
      const tip=make('span','farm-market-info farm-supply-info');tip.setAttribute('role','tooltip');tip.hidden=true;
      tip.append(make('strong','farm-market-info-name',row.name),make('span','',describe(row)));
      if(mode==='shop')tip.append(make('b','',row.price+' '+money(row)));
      if(row.days&&owned()?.leases?.[row.id])tip.append(make('b','','有效期还剩 '+timeLeft(row)));
      const show=()=>{if(!ui.busy&&tile.isConnected)tip.hidden=false;};
      const hide=()=>{tip.hidden=true;};
      for(const type of ['pointerenter','focus'])tile.addEventListener(type,show);
      for(const type of ['pointerleave','blur','click'])tile.addEventListener(type,hide);
      tile.append(tip);
    }
    function timeLeft(row){
      const remaining=Math.max(0,owned().leases[row.id]-ui.time());
      return remaining>=86400000?Math.ceil(remaining/86400000)+' 天':remaining?'不足一天':'已到期';
    }
    function landscape(){
      if(!ui.layer)return;
      const id=owned()?.active,actual=find(id),display=preview&&live(preview.screen)?preview.row:
        actual?.days&&owned().expiresAt>ui.time()?actual:null;
      const selected=display?.id||'';
      if(ui.layer.dataset.landscape===selected)return;
      ui.layer.dataset.landscape=selected;
      ui.layer.querySelector('.farm-scenery')?.remove();
      if(display){
        const art=make('span','farm-scenery');art.setAttribute('aria-hidden','true');
        art.style.backgroundImage='url("'+display.art.replace('.svg','-view.svg')+'")';ui.layer.append(art);
      }
    }

    // One unresolved intent per account, across scene changes and a same-tab
    // reload. Verify the complete echo before showing a purchase, and only
    // resend to the farm endpoint with the identical server idempotency key.
    function allowedIntent(body){
      if(!uuid.test(body?.requestId))return false;
      const {action,supplyId:id}=body;
      if(action==='claimSupplies')return Object.keys(body).length===2;
      if(action==='claimPark')return id==='park'&&body.confirmed===true&&whole(body.trialUntil)&&
        (body.leaseUntil===null||whole(body.leaseUntil))&&Object.keys(body).length===6;
      if(typeof id!=='string'||!/^[a-z0-9-]+$/.test(id))return false;
      if(action==='setLandscape')return Object.keys(body).length===3;
      if(action==='buySupply')return Object.keys(body).length===6&&['crystals','coins'].includes(body.currency)&&
        whole(body.unitPrice)&&body.unitPrice>0&&whole(body.quantity)&&body.quantity>0&&body.quantity<=99;
      if(action!=='applySupply')return false;
      if(id==='free-food'&&body.day!==undefined)return Object.keys(body).length===6&&whole(body.plot)&&
        whole(body.sownToday)&&/^\d{4}-\d{2}-\d{2}$/.test(body.day);
      if(id==='fusion')return Object.keys(body).length===4&&uuid.test(body.jobId);
      return Object.keys(body).length===6&&whole(body.plot)&&whole(body.plantedAt)&&typeof body.cropId==='string';
    }
    const tickets=new Map(),storage='box-farm-supplies-v1';
    function restore(){
      try{
        const list=JSON.parse(root.sessionStorage?.getItem(storage)||'[]');
        if(Array.isArray(list))for(const [key,body]of list.slice(-8)){
          if(typeof key==='string'&&allowedIntent(body))tickets.set(key,body);
        }
      }catch{}
    }
    function remember(){
      try{root.sessionStorage?.setItem(storage,JSON.stringify([...tickets].slice(-8)));}catch{}
    }
    function trialItems(farm){
      const items={...rules.trial};
      for(const [course,lesson]of Object.entries(farm?.lessons||{})){
        if(!lesson?.completed||!lesson.toolCount)continue;
        const id=course==='delivery'?'food':'speed';
        items[id]-=lesson.toolCount;
        if(!items[id])delete items[id];
      }
      return items;
    }
    function matches(result,intent){
      const detail=result.supply,copy=detail?.intent,request=intent.requestId;
      if(!copy||!uuid.test(result.receiptId)||result.requestId!==request||typeof result.replayed!=='boolean'||
        result.readOnly||!result.farm?.supplies?.stock||Object.keys(copy).length!==Object.keys(intent).length||
        Object.keys(intent).some(key=>copy[key]!==intent[key]))return false;
      const row=find(intent.supplyId);
      if(intent.action==='claimSupplies'){
        const expected=trialItems(result.farm);
        return result.farm.supplies.claimed&&Object.keys(detail.items||{}).length===Object.keys(expected).length&&
          Object.entries(expected).every(([k,n])=>detail.items?.[k]===n);
      }
      if(intent.action==='claimPark'){
        const {leases,parkGift}=result.farm.supplies,gift=parkGift?.claim;
        return row?.id==='park'&&intent.confirmed===true&&detail.cost===0&&!detail.walletReceipt&&
          whole(detail.claimedAt)&&detail.claimedAt<intent.trialUntil&&detail.claimedAt<=result.serverTime&&
          detail.from===Math.max(detail.claimedAt,intent.leaseUntil??0)&&detail.expiresAt===detail.from+row.days*86400000&&
          gift?.claimedAt===detail.claimedAt&&gift.from===detail.from&&gift.expiresAt===detail.expiresAt&&
          (result.replayed||leases.park===detail.expiresAt&&detail.claimedAt===result.serverTime);
      }
      if(intent.action==='setLandscape')return (row?.days?row.id:null)===detail.active;
      if(!row)return false;
      if(intent.action==='applySupply'){
        if(!whole(detail.remaining))return false;
        if(row.effect==='finishJob')return detail.jobId===intent.jobId&&whole(detail.readyAt);
        if(row.effect==='thaw'&&intent.day!==undefined){
          const target=result.farm.plots?.find(p=>p.id===intent.plot);
          return detail.plot===intent.plot&&detail.day===intent.day&&detail.sownToday===intent.sownToday&&
            detail.sowRemaining===1&&(result.replayed||result.farm.sowing?.day===intent.day&&target?.unlocked&&
            !target.cropId&&target.sownToday===intent.sownToday&&target.sowRemaining===1&&
            detail.remaining===result.farm.supplies.stock[row.id]);
        }
        if(detail.plot!==intent.plot||detail.cropId!==intent.cropId||detail.plantedAt!==intent.plantedAt)return false;
        // A saved, already committed pre-387 action can still be reconciled.
        if(row.effect==='thaw')return result.replayed&&detail.bonus===1;
        const oldDose=result.replayed&&row.id==='free-speed'&&detail.minutes===5;
        return row.minutes?(detail.minutes===row.minutes||oldDose)&&whole(detail.removedMs)&&detail.removedMs>0&&
          detail.removedMs<=detail.minutes*60000&&whole(detail.readyAt):row.bonus===detail.bonus;
      }
      if(detail.cost!==intent.unitPrice*intent.quantity||!whole(detail.cost)||!detail.cost||
        !(row.days?whole(detail.expiresAt):whole(detail.remaining)))return false;
      if(intent.currency==='coins')return !detail.walletReceipt;
      const payment=detail.walletReceipt,w=result.boxCrystals;
      return payment?.itemId==='farm-supply:'+row.id+':'+intent.quantity&&payment.requestId===request&&
        payment.kind==='shopPurchase'&&payment.currency==='crystals'&&payment.crystalsSpent===detail.cost&&
        whole(payment.balanceBefore)&&whole(payment.balanceAfter)&&payment.balanceBefore-payment.balanceAfter===detail.cost&&
        whole(w?.balance)&&whole(w?.revision)&&w.revision>=payment.walletRevision&&
        (w.revision!==payment.walletRevision||w.balance===payment.balanceAfter);
    }
    function pending(){return tickets.get(stateKey());}
    function recovery(){
      const screen=ui.modal,wrapper=screen?.dataset.mode==='market'?screen.querySelector('.farm-market-dialog'):ui.drawer;
      if(!wrapper)return;
      const work=pending(),previous=wrapper.querySelector('.farm-supply-retry');
      if(!work||ui.busy||!ui.allowed()||!owned()?.stock){previous?.remove();return;}
      if(previous)return;
      const retry=button('farm-supply-retry','核对上次农场道具操作',()=>{
        if(!retry.isConnected||!enabled()||work!==pending())return;
        send(work,true);
      });
      retry.textContent='核对上次操作';retry.title='确认上次'+(find(work.supplyId)?.name||'农具')+'回执，不重复扣款';
      wrapper.append(retry);
    }
    async function send(input,retry=false){
      if(!enabled())return false;
      const key=stateKey(),actor=ui.actor(),owner=ui.owner(),ticket=pending();
      if(ticket&&(!retry||input!==ticket)){message('上次操作尚未确认，请点“核对上次操作”',true);return false;}
      const intent=ticket||{...input,requestId:ui.uuid()};
      if(!uuid.test(intent.requestId)){message('暂时无法确认道具操作，请刷新后重试',true);return false;}
      const paid=intent.action==='buySupply'&&intent.currency==='crystals',wallet=paid?root.BoxCrystals:null;
      const scope=wallet?.capture?.(),release=wallet?.reserveOperation?.(intent.requestId,scope);
      if(paid&&!release){
        message('盒晶余额还没确认，请回到市场读取余额',true);wallet?.refresh?.().catch(()=>{});return false;
      }
      const page=ui.drawer,screen=ui.modal,used=carrying;
      tickets.set(key,intent);remember();
      ui.stop();const rev=ui.begin();
      const valid=()=>ui.valid(rev,actor,owner)&&stateKey()===key&&ui.allowed();
      let reconcile=false,confirmed=false;
      try{
        const result=await root.BoxAPI.request('/api/farm/action',{method:'POST',body:{...intent},adoptProfile:false});
        if(!valid())return false;
        if(!ui.same(result,actor,owner)||String(result.profile?.account)!==actor||String(result.profile?.server??'')!==ui.server()||
          result.profile?.scene!=='farm'||result.profile.visitOwner&&String(result.profile.visitOwner)!==owner||
          !matches(result,intent))throw Error('道具操作回执不符，请核对上次操作');
        if(paid&&!wallet.accept({boxCrystals:result.boxCrystals},scope))throw Error('盒晶余额变动，请核对上次操作');
        tickets.delete(key);remember();confirmed=true;
        ui.accept(result,true);
        if(!valid())return false;
        if(!result.replayed&&intent.action==='applySupply'&&intent.plot!==undefined){
          const row=find(intent.supplyId),line=row.effect==='thaw'?'已解冻 · 播种 +1':row.minutes?'−'+duration(row):'产量 +'+row.bonus;
          const bed=result.farm.plots.find(plot=>plot.id===intent.plot);
          if(bed)ui.float(bed,[line]);
          if(row.effect==='thaw')message('第 '+(intent.plot+1)+' 块种植盆已解冻，今天还能播种 1 次');
          if(row.id==='free-speed')message(bed?.ready?'作物已经成熟，快来收获吧！':'已用免费生长剂，生长时间缩短 3 分钟');
        }else message(result.message||'已核对农场道具');
        if(intent.action==='buySupply'&&shop&&live(screen)&&shop.screen===screen){
          shop.receipt=result.supply;shop.replay=result.replayed;
        }
        return true;
      }catch(error){
        if(!valid())return false;
        if([400,403,404,409].includes(error.status)){
          tickets.delete(key);remember();
        }
        const errorText=pending()?'道具操作暂未确认，请核对上次操作':error.message||'农具操作失败';
        if(shop&&shop.screen===screen)shop.error=errorText;
        message(errorText,true);reconcile=true;
        return false;
      }finally{
        release?.();
        if(ui.valid(rev,actor,owner)){
          const restoreCarry=confirmed&&!retry&&used&&page===ui.drawer&&intent.supplyId===used.id&&quantity(used)>0;
          ui.end(reconcile);
          if(restoreCarry&&enabled()&&!ui.modal&&ui.tab==='tools')carry(used);
          recovery();
        }else ui.afterVisit(actor);
      }
    }
    restore();

    function parkEntry(panel,market,current){
      if(!owned()?.parkGift||!find('park'))return;
      const link=button(market?'farm-market-more':'farm-supply-trial','密使乐园赠礼',()=>{
        if(current()&&enabled()&&link.isConnected)parkPanel(market);
      });
      link.textContent=owned().parkGift.claim?'乐园领取记录':'密使乐园赠礼';
      link.disabled=!enabled();panel.append(link);
    }
    function parkPanel(market){
      if(!enabled())return;
      const row=find('park'),state=owned(),d=state?.parkGift,now=ui.time();
      if(!row||!d)return;
      const record=d.claim,leaseUntil=state.leases.park>now?state.leases.park:null;
      const time=t=>new Date(t+8*3600000).toISOString().slice(0,16).replace('T',' ');
      const dismiss=()=>{
        if(ui.busy||!live(screen))return;
        ui.closeModal();if(market)ui.market('backgrounds');else ui.showDrawer('backgrounds');
      };
      const panel=ui.panel('密使乐园赠礼',dismiss),screen=ui.modal;
      screen.dataset.mode='parkGift';panel.classList.add('farm-park-gift');
      const poster=make('div','farm-supply-product'),summary=make('section','farm-park-summary');
      poster.append(picture(row),make('strong','',row.name+' · '+row.days+' 天'));
      panel.append(make('h2','farm-dialog-title','密使乐园赠礼'),poster,summary);
      const controls=make('div','farm-supply-buttons');
      const action=(label,fn)=>{
        const control=button('farm-confirm',label,()=>{
          if(control.isConnected&&live(screen)&&enabled())fn(control);
        });
        control.textContent=label;controls.append(control);
      };
      const describe=(headline,line,tip)=>summary.append(make('strong','',headline),make('p','',line),make('p','',tip));
      const prior=pending();
      async function claim(control){
        control.disabled=true;
        const ok=await send(prior||{action:'claimPark',supplyId:'park',confirmed:true,trialUntil:d.trialUntil,leaseUntil},!!prior);
        if(!live(screen))return;
        if(ok||pending()?.action==='claimPark')parkPanel(market);
        else dismiss();
      }
      if(prior?.action==='claimPark'){
        describe('有一张收据待核对','按上次的领取记录重新查询。','不会重复增加使用天数。');
        action('核对乐园收据',claim);
      }else if(record){
        describe('已领取 · 0 盒晶','领取于 '+time(record.claimedAt),
          leaseUntil?'当前可用至 '+time(leaseUntil):'本次赠礼已到期。');
        if(leaseUntil)action('去背景仓库',()=>{ui.closeModal();ui.showDrawer('backgrounds');});
      }else if(prior){
        describe('有其他操作待核对','请先返回核对上次农具操作。','确认结果后可以继续。');
      }else if(!(d.trialUntil>now)){
        describe('先领取免费密使体验','获得体验后，回自家农场领取。','每人一次，不能帮好友代领。');
        if(root.BoxGame?.visitDreamTrial)action('去城东看海报',()=>{ui.closeModal();root.BoxGame.visitDreamTrial();});
      }else if(leaseUntil&&leaseUntil+(row.days-rules.maxDays)*86400000>now){
        describe('暂时不能续期','当前有效至 '+time(leaseUntil),'续期后剩余天数最多 '+rules.maxDays+' 天。');
      }else{
        describe('免费领取 · 0 盒晶',leaseUntil?'续在 '+time(leaseUntil)+' 之后。':'从领取时起可用 '+row.days+' 天。',
          '存入背景仓库，保留你当前的选择。');
        action('确认领取背景',claim);
      }
      action('返回',dismiss);
      panel.append(make('p','farm-park-source','原活动 5 月 31 日至 6 月 6 日，本人开通密使赠农场游乐园。'),
        make('p','farm-park-source','本地重温使用现有主题乐园，免费体验期间可领一次。'),controls);
    }

    function market(panel,current,tab){
      if(tab==='seeds'||!items.length||!owned()?.stock)return false;
      const rows=items.filter(item=>item.tab===tab&&item.price>0);
      const grid=make('div','farm-market-grid farm-supplies');
      for(const row of rows){
        const tile=button('farm-market-item farm-supply-tile','购买'+row.name,()=>{
          if(!current()||!enabled())return;
          if(pending()){message('请先核对上次操作',true);return;}
          checkout(row,tab);
        });
        tile.disabled=ui.busy;tile.dataset.item=row.id;tile.dataset.currency=row.currency;tile.dataset.kind=row.tab;
        const cost=make('span','farm-market-price',row.price+' '+money(row));cost.dataset.amount=row.price;
        tile.append(picture(row),make('strong','farm-market-item-name',row.name+(row.days?row.days+'天':'')),
          make('span','farm-market-growth',duration(row)),cost);
        if(row.tab!=='reagents')tile.append(make('span','farm-supply-featured','★'));
        hint(tile,row,'shop');grid.append(tile);
      }
      for(let i=rows.length;i<12;i++)grid.append(make('div','farm-market-item farm-market-item-empty'));
      const pages=make('nav','farm-market-pages');
      const prev=button('farm-page-button','上一页市场',()=>{}),next=button('farm-page-button','下一页市场',()=>{});
      prev.disabled=next.disabled=true;pages.append(prev,make('span','','1 / 1'),next);
      panel.append(grid,pages);
      if(tab==='backgrounds')parkEntry(panel,true,current);
      if(tab==='tools'){
        const water=button('farm-market-more','购买清水',()=>{if(current()&&enabled())ui.showWater();});
        water.textContent='购买清水';water.disabled=ui.busy;panel.append(water);
      }
      recovery();return true;
    }
    function endShop(){
      shop?.unsubscribe?.();shop=null;preview=null;landscape();
    }
    function checkout(row,tab){
      function back(){
        if(!ui.busy&&live(screen)){ui.closeModal();ui.market(tab);}
      }
      const panel=ui.checkout('购买'+row.name,back),screen=ui.modal;
      const wallet=row.currency==='crystals'?root.BoxCrystals:null;
      const session=shop={screen,receipt:null,error:'',unsubscribe:null};
      panel.classList.add('farm-supply-checkout');
      const input=make('input','farm-supply-count'),amount=()=>/^[1-9]\d?$/.test(input.value)?Number(input.value):0;
      const price=make('strong','farm-supply-cost'),balance=make('span','farm-supply-balance'),tip=make('p','farm-supply-error');
      tip.setAttribute('aria-live','polite');
      const card=make('div','farm-supply-summary'),actions=make('div','farm-supply-buttons');
      const product=make('div','farm-supply-product');
      product.append(picture(row),make('strong','',row.name));
      input.type='text';input.inputMode='numeric';input.autocomplete='off';input.maxLength=2;input.value='1';input.setAttribute('aria-label','道具购买数量');
      const step=delta=>{if(!ui.busy&&!row.days&&!pending()){input.value=String(Math.min(99,Math.max(1,amount()+delta)));paint();}};
      const minus=button('farm-supply-step','减少道具数量',()=>step(-1)),plus=button('farm-supply-step','增加道具数量',()=>step(1));
      minus.textContent='−';plus.textContent='+';
      const counter=make('div','farm-supply-counter');counter.append(minus,input,plus);
      if(!row.days)card.append(counter);
      else card.append(make('b','',owned().leases[row.id]?'续期 30 天':'有效期 30 天'));
      const confirm=button('farm-confirm','确认购买'+row.name,()=>{
        if(!live(screen)||!paint())return;
        const previous=pending();
        send(previous||{action:'buySupply',supplyId:row.id,quantity:amount(),currency:row.currency,unitPrice:row.price},!!previous);
      });
      const cancel=button('farm-confirm','返回货架',back);cancel.textContent='返回货架';
      card.append(price,balance);actions.append(confirm,cancel);
      const previewButton=button('farm-confirm','预览'+row.name,()=>{
        if(live(screen)&&!ui.busy&&!pending())tryBackground(row,false);
      });
      if(row.days){previewButton.textContent='试 看';actions.replaceChildren(confirm,previewButton,cancel);}
      const title=make('h2','farm-dialog-title','购买'+row.name);
      panel.append(title,product,card,make('p','farm-supply-description',describe(row)),tip,actions);
      function paint(){
        if(!live(screen)||shop!==session)return false;
        if(session.receipt){
          if(session.finished)return false;
          session.finished=true;title.textContent=session.replay?'已核对购买':'购买成功！';
          card.replaceChildren();
          card.append(make('strong','',row.days?'已放入背景仓库':'已入库 × '+session.receipt.intent.quantity),
            make('span','','实付 '+session.receipt.cost+' '+money(row)));
          tip.textContent='';actions.replaceChildren();
          const go=button('farm-confirm','去农场仓库',()=>{if(live(screen)&&!ui.busy)ui.showDrawer(tab);});
          go.textContent='去农场仓库';actions.append(go,cancel);cancel.disabled=false;panel.querySelector('.farm-close').disabled=false;
          go.focus();return false;
        }
        const state=wallet?.state,available=row.currency==='coins'?ui.coins:
          state?.canTrade&&state.status==='ready'?state.boxCrystals?.balance:null;
        const n=amount(),retry=pending()?.supplyId===row.id&&pending()?.action==='buySupply';
        const due=n*row.price;
        input.disabled=ui.busy||retry;minus.disabled=input.disabled||n<=1;plus.disabled=input.disabled||n>=99;
        cancel.disabled=ui.busy;panel.querySelector('.farm-close').disabled=ui.busy;previewButton.disabled=ui.busy||!!pending();
        confirm.textContent=ui.busy?'购买中…':retry?'核对上次操作':'购 买';
        price.textContent='共计 '+(n?due:'—')+' '+money(row);
        balance.textContent='当前余额：'+(whole(available)?available:'—')+' '+money(row);
        const wait=!whole(available),short=!retry&&due>available;
        tip.textContent=ui.busy?'正在确认购买…':retry?'上次购买结果待核对，不会重复扣款':
          session.error||(!n?'请输入 1 至 99 的整数':wait?'余额待确认，请返回货架重新读取':
          short?(row.currency==='coins'?'盒币不足':'盒晶不足，可返回货架点“兑换盒晶”'):'');
        confirm.disabled=!enabled()||!n||wait||short||(row.days&&n!==1)||!!(pending()&&!retry);
        return !confirm.disabled;
      }
      session.paint=paint;
      input.addEventListener('input',()=>{session.error='';paint();});
      input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();confirm.click();}});
      if(wallet?.subscribe)session.unsubscribe=wallet.subscribe(paint);
      if(wallet&&!wallet.state?.canTrade&&!wallet.state?.pending)wallet.refresh?.({isCurrent:()=>live(screen)}).catch(()=>{});
      paint();
    }

    function stop(){
      carrying=null;icon?.remove();icon=null;
      if(ui.drawer){
        if(ui.drawer.dataset.dosing)for(const tile of ui.drawer.querySelectorAll('.farm-supply-slot'))tile.setAttribute('aria-pressed','false');
        delete ui.drawer.dataset.dosing;
      }
    }
    function move(point){
      if(!icon||!point)return;
      icon.hidden=point.x<0||point.x>1024||point.y<0||point.y>630;
      icon.style.left=(point.x-18)+'px';icon.style.top=(point.y-39)+'px';
    }
    function carry(row,event){
      if(!enabled()||ui.modal||!ui.drawer||quantity(row)<1)return;
      const repeat=carrying===row;
      ui.stop();
      if(repeat){message('已收起农具');ui.draw();return;}
      if(event?.detail!==0&&event?.clientX!==undefined)ui.move(event);
      carrying=row;ui.drawer.dataset.dosing=row.id;
      icon=picture(row);icon.classList.add('farm-dose-pointer');ui.layer.append(icon);
      move(ui.point||{x:365,y:235});
      if(event)message(row.effect==='thaw'?'点已冻结的空种植盆，可再播种 1 次':'点需要照料的植物，按 Esc 收起'+row.name);
      ui.draw();
    }
    function apply(plot){
      if(!carrying)return false;
      if(!enabled()||ui.modal)return true;
      if(carrying.effect==='thaw'){
        const clock=ui.farm?.sowing;
        if(!plot.unlocked||plot.cropId||plot.sowRemaining!==0){message('请点击已冻结的空种植盆');return true;}
        if(!clock?.day||!whole(plot.sownToday)||ui.time()>=clock.nextResetAt){
          message('播种次数正在更新，请稍后再试');return true;
        }
        send({action:'applySupply',supplyId:carrying.id,plot:plot.id,day:clock.day,sownToday:plot.sownToday});
        return true;
      }
      if(!plot.cropId||plot.ready){message('请点击一株正在生长的作物');return true;}
      if(carrying.bonus&&plot.foodBonus){message('这株植物已经用过营养剂');return true;}
      send({action:'applySupply',supplyId:carrying.id,plot:plot.id,cropId:plot.cropId,plantedAt:plot.plantedAt});
      return true;
    }
    function studySlot(job,slot){
      if(!job||job.ready||!ownStock('fusion')||!ui.allowed())return;
      slot.disabled=ui.busy;
      slot.classList.add('farm-fusion-slot');
      slot.setAttribute('aria-label','使用元素融合剂完成'+ui.crop(job.resultId)?.name+'培育');
      slot.append(make('span','farm-use-reagent','融合剂 × 1 立即完成'));
      const parent=ui.modal;
      slot.addEventListener('click',()=>{
        if(!live(parent)||!enabled())return;
        const panel=ui.panel('使用元素融合剂',()=>ui.showStudy()),screen=ui.modal;
        panel.classList.add('farm-supply-ask');screen.dataset.mode='finishStudy';
        panel.append(make('h2','farm-dialog-title','使用元素融合剂？'),picture(find('fusion')),
          make('p','','消耗 1 瓶，让'+ui.crop(job.resultId)?.name+'种子立即培育完成。'));
        const confirm=button('farm-confirm','确认使用元素融合剂',async()=>{
          if(!live(screen)||!enabled())return;
          confirm.disabled=true;
          await send({action:'applySupply',supplyId:'fusion',jobId:job.id});
          if(live(screen))ui.showStudy();
        });
        confirm.textContent='确定';panel.append(confirm);
      });
    }
    const ownStock=id=>quantity(find(id))>0;
    function tryBackground(row,ownedItem){
      if(!enabled())return;
      function dismiss(){
        if(!live(screen)||ui.busy)return;
        ui.closeModal();
        if(ownedItem)ui.showDrawer('backgrounds');
        else {ui.market('backgrounds');checkout(row,'backgrounds');}
      }
      const panel=ui.panel('预览'+row.name,dismiss),screen=ui.modal;
      screen.dataset.mode='scenery';
      preview={row,screen};landscape();
      const choose=button('farm-confirm','使用'+row.name,async()=>{
        if(!live(screen)||!enabled())return;
        if(!ownedItem){dismiss();return;}
        choose.disabled=true;
        const ok=await send({action:'setLandscape',supplyId:row.id});
        if(live(screen)){if(ok)ui.closeModal();else choose.disabled=false;}
      });
      choose.textContent=ownedItem?'使用背景':'返回购买';
      choose.setAttribute('aria-label',ownedItem?'使用'+row.name:'返回购买');
      panel.append(make('b','',row.name+' · '+(ownedItem?timeLeft(row):'试看中，尚未购买')),choose);
    }

    function drawer(guard){
      const panel=ui.drawer,tab=ui.tab,state=owned();
      if(!state?.stock||!items.length||!['tools','reagents','backgrounds'].includes(tab))return false;
      if(carrying&&(tab!=='tools'||!quantity(carrying)||ui.busy||!ui.allowed()))stop();
      const market=button('farm-open-market','打开农场市场',guard(()=>ui.market(tab)));market.textContent='市场';
      market.disabled=!enabled();panel.append(market);recovery();
      const tools=tab==='tools';
      if(tools){
        const change=button('farm-open-market farm-bin-market',basics?'返回农具':'常用工具',guard(()=>{
          stop();basics=!basics;ui.draw();
        }));
        change.textContent=basics?'农具':'常用工具';panel.append(change);
        if(basics){ui.tools(guard);return true;}
      }
      const rows=items.filter(item=>item.tab===tab&&(item.days?state.leases?.[item.id]>ui.time():quantity(item)>0));
      if(tab==='backgrounds')rows.unshift(null); // permanent original landscape, before rentals
      const pages=Math.max(1,Math.ceil(rows.length/6));toolPage=Math.min(toolPage,pages-1);
      const grid=make('div','farm-seed-grid farm-supply-grid');
      for(const row of rows.slice(toolPage*6,toolPage*6+6)){
        if(!row){
          const tile=button('farm-seed-slot farm-supply-slot farm-default-landscape','使用永久农场原景',guard(()=>send({action:'setLandscape',supplyId:'default'})));
          const image=make('img','farm-supply-image');image.src='/map/restored/farm-video-v3.png';image.alt='';image.draggable=false;
          tile.setAttribute('aria-pressed',String(!state.active));tile.disabled=!enabled()||!state.active;
          tile.dataset.kind='backgrounds';tile.dataset.item='default';
          tile.append(image,make('span','farm-seed-name','农场原景'),make('span','farm-seed-count','永久'));
          grid.append(tile);continue;
        }
        const label=row.days?'预览'+row.name:'使用'+row.name+'，数量 '+quantity(row);
        const tile=button('farm-seed-slot farm-supply-slot',label,guard(event=>{
          if(row.days)tryBackground(row,true);
          else if(row.effect==='finishJob')ui.showStudy();
          else carry(row,event);
        }));
        tile.setAttribute('aria-pressed',String(row.days?state.active===row.id:carrying===row));
        tile.dataset.item=row.id;tile.disabled=!enabled();tile.dataset.kind=row.tab;
        tile.append(picture(row),make('span','farm-seed-name',row.name),
          make('span','farm-seed-count',row.days?(row.id===state.active?'使用中':timeLeft(row)):quantity(row)));
        hint(tile,row,'bag');grid.append(tile);
      }
      while(grid.children.length<6)grid.append(make('div','farm-seed-slot farm-slot-empty'));
      panel.append(grid);
      if(pages>1){
        const pager=make('nav','farm-crop-pages'),page=diff=>{stop();toolPage+=diff;ui.draw();};
        const prev=button('farm-page-button','上一页农具',guard(()=>page(-1))),next=button('farm-page-button','下一页农具',guard(()=>page(1)));
        prev.disabled=ui.busy||toolPage===0;next.disabled=ui.busy||toolPage>=pages-1;
        pager.append(prev,make('span','',toolPage+1+' / '+pages),next);panel.append(pager);
      }
      if(tools&&!state.claimed&&rules.trialLevel){
        const claim=button('farm-supply-trial','领取试用农具',guard(()=>send({action:'claimSupplies'})));
        claim.disabled=!enabled()||ui.farm.level<rules.trialLevel;
        claim.textContent=ui.farm.level<rules.trialLevel?'农场 LV '+rules.trialLevel+' 可领取':'领取试用农具';
        claim.title=Object.entries(trialItems(ui.farm)).map(([id,n])=>find(id)?.name+' × '+n).join('、');
        panel.append(claim);
      }
      if(tab==='backgrounds')parkEntry(panel,false,()=>ui.drawer===panel&&ui.tab==='backgrounds');
      if(tab==='backgrounds'&&state.active){
        const reset=button('farm-open-market farm-bin-market','恢复原农场背景',guard(()=>send({action:'setLandscape',supplyId:'default'})));
        reset.textContent='恢复原景';panel.append(reset);
      }
      const text=tab==='reagents'?'还没有合成剂':'试试市场的农具，浇水和收获在「常用工具」里';
      if(!rows.length)panel.append(make('p','farm-inventory-empty',text));
      return true;
    }
    function reset(){stop();basics=false;toolPage=0;}
    function paint(){
      if(shop&&live(shop.screen))shop.paint?.();
      if(preview&&!live(preview.screen))preview=null;
      landscape();recovery();
    }
    return {load,paint,landscape,market,drawer,studySlot,move,stop,apply,reset,endShop,
      get carried(){return !!carrying;}};
  };
})(window);
