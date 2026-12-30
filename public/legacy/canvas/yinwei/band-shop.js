/* The forge quotes a local crystal price. A stored order may only be looked
   up. Neither a refresh nor a receipt ever sends a purchase or a craft. */
(function(root){
  'use strict';
  const id='64000001',safe=n=>Number.isSafeInteger(n)&&n>=0;
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const compact=/^([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})$/;
  const validId=k=>typeof k==='string'&&(uuid.test(k)||compact.test(k));
  const validWallet=w=>safe(w?.balance)&&w.balance<=1e9&&safe(w.revision)&&safe(w.mallPoints)&&
    w.rules?.initialBalance===0&&w.rules.singlePlayerOnly===true&&w.rules.coinsPerCrystal===1000&&w.rules.towerSkipCost===2;
  const validShop=s=>s?.local===true&&s.materialId===id&&s.name==='橡皮筋'&&s.unitPrice===1&&s.currency==='crystals';
  const stock=k=>k?.relicStock?.[id];
  const validView=data=>validShop(data.bandShop)&&validWallet(data.boxCrystals)&&safe(stock(data.kunta))&&
    stock(data.kunta)===data.kunta.dojo?.bands;
  const matches=(a,b)=>a&&b&&Object.keys(a).every(key=>a[key]===b[key]);

  root.BoxKuntaBands=function(ui){
    const {host,app,node,button}=ui;
    let wallet=null,modal=null,order=null,unlock=null,blocked=false;
    const shared=()=>host.BoxCrystals;
    // The top-level frame survives closing and reopening the bag. sessionStorage
    // also covers reloads in this tab. Never treat the saved quote as authority.
    const key=()=> 'box:kunta-bands:'+ui.context.owner;
    function loadOrder(){
      let row=host.BoxBandOrders?.get(key());
      if(row===undefined)try{row=JSON.parse(root.sessionStorage?.getItem(key())||'null');}catch{}
      const b=row?.body;
      return b?.action==='buyBands'&&b.owner===ui.context.owner&&validId(b.requestId)&&
        typeof row.pending==='boolean'?row:null;
    }
    function remember(row){
      order=row;
      (host.BoxBandOrders??=new Map()).set(key(),row);
      try{root.sessionStorage?.setItem(key(),JSON.stringify(row));}catch{}
    }
    function receive(data){
      order=loadOrder();wallet=null;blocked=false;
      if(validView(data)){
        wallet=data.boxCrystals;
        const service=shared();
        if(service?.accept&&service.capture&&!service.accept({boxCrystals:wallet},service.capture()))blocked=true;
      }
      if(modal?.type==='quote'&&(blocked||!sameQuote(modal.quote,quote())))
        issue('配方、库存或余额已经变化。请返回后按新缺口确认。',blocked);
    }
    function release(){const off=unlock;unlock=null;if(typeof off==='function')off();}
    function eligibility(){
      const {owner,server,scene}=ui.context,p=ui.profile(),online=host.BoxOnline,room=online?.room;
      if(!ui.same()||!online?.ready||room?.server!==server||room.scene!==scene||scene==='dada'||scene==='divingroom'||
         p.visitTeamId!=null||room.teamId!=null||(p.visitOwner||'')!==(room.owner||'')||room.owner&&String(room.owner)!==owner)
        return '请在自己的场景连好站台后，再查看报价。';
      const service=shared(),s=service?.state,c=service?.capture?.();
      if(!wallet||!s?.canTrade||!service?.reserveOperation||!c||c.account!==owner||c.scene!==scene||c.server!==server||
         c.visitTeamId!=null||(c.visitOwner||'')!==(p.visitOwner||'')||s.boxCrystals?.revision!==wallet.revision||
         s.boxCrystals.balance!==wallet.balance)
        return '盒晶余额待同步，请重新读取背包。';
      return '';
    }
    function quote(){
      const k=ui.state,book=ui.catalog.relics,itemId=ui.formula;
      const kind=ui.weapon?'weapon':'relic',recipe=(ui.weapon?book.weaponRecipes:book.recipes)?.find(x=>x.itemId===itemId);
      const item=ui.catalog.items.find(x=>x.itemId===itemId),instance=k.bag.find(x=>x.itemId===itemId);
      const held=stock(k),need=recipe?.costs.find(([key])=>key===id)?.[1],quantity=need-held;
      if(!wallet||k.busy||!safe(k.revision)||!item||k.level<(ui.weapon?recipe?.level:item.levelReq)||
         (ui.weapon?k.forgedWeapons?.includes(itemId):instance)||!safe(held)||held!==k.dojo?.bands||
         ![1,2].includes(need)||![1,2].includes(quantity))return null;
      const shortages=[];
      for(const [key,cost]of recipe.costs){
        if(key===id)continue;
        const n=k.relicStock[key],material=book.materials.find(x=>x.itemId===key);
        if(!safe(n)||!material||!safe(cost))return null;
        if(n<cost)shortages.push(material.name+' ×'+(cost-n)+'（'+material.source+'）');
      }
      const body={action:'buyBands',...ui.context,expectedRevision:k.revision,kind,itemId,instanceId:instance?.instanceId??null,
        materialId:id,held,quantity,currency:'crystals',unitPrice:1,price:quantity,balance:wallet.balance,walletRevision:wallet.revision};
      return {body,title:item.name+(instance?' · 重铸':''),shortages:shortages.join('、'),
        epoch:host.BoxOnline?.sceneEpoch,generation:shared()?.capture?.().generation};
    }
    function issue(message,needsRead=true){
      blocked=needsRead;
      modal={type:'issue',message};
    }
    function show(){
      if(modal||ui.locked()||order?.pending)return;
      const problem=eligibility(),q=quote();
      if(blocked||problem||!q)issue(problem||'配方或材料有变化，请重读后再确认。');
      else modal={type:'quote',quote:q};
      ui.render();
    }
    function dismiss(){
      if(!modal)return false;
      if(!ui.busy){modal=null;ui.render();app.querySelector('.ak-band-buy')?.focus?.();}
      return true;
    }
    function reread(){if(ui.locked())return;modal=null;ui.refresh();}
    function sameQuote(q,now){
      return !!now&&matches(q.body,now.body)&&q.epoch===now.epoch&&
        q.generation===now.generation&&q.shortages===now.shortages;
    }
    function submit(){
      if(ui.locked()||modal?.type!=='quote'||!ui.same())return;
      order=loadOrder();
      const q=modal.quote,now=quote(),problem=eligibility(),service=shared();
      if(order?.pending||blocked||problem||!sameQuote(q,now)||q.body.balance<q.body.price){
        issue(problem||'材料、余额或场景有变化。请重读后再确认。');ui.render();return;
      }
      let requestId;
      try{requestId=ui.uuid();}catch{}
      if(!validId(requestId)){issue('暂时无法生成单号，请重新打开背包。');ui.render();return;}
      // The shared wallet lock takes a UUID. The API always gets the unmodified key.
      unlock=service.reserveOperation(requestId.replace(compact,'$1-$2-$3-$4-$5'),service.capture());
      if(typeof unlock!=='function'||!ui.same()||ui.locked()){
        release();issue('请等上一笔盒晶操作结束，再重读背包。');ui.render();return;
      }
      const body={...q.body,requestId,confirmed:true};
      remember({body,pending:true});modal={type:'busy',message:'正在核对橡皮筋与盒晶…'};
      ui.submit(body);
    }
    function check(){
      if(!order||ui.locked()||!ui.same())return;
      const {owner,requestId}=order.body;
      modal={type:'busy',message:'只查这一单，不会再次扣款。'};
      ui.submit({action:'checkBands',owner,requestId});
    }

    function verify(data,body){
      const looking=body.action==='checkBands',b=order?.body,k=data?.kunta,w=data?.boxCrystals,r=data?.bandPurchase;
      if(!b||!validView(data)||b.owner!==ui.context.owner||String(k.account)!==b.owner||b.requestId!==body.requestId||
         (looking?data.replayed!==true:typeof data.replayed!=='boolean'||!matches(b,body)))return false;
      if(r===null)return looking&&order.pending;
      const {confirmed,...original}=b;
      if(!matches(original,r)||!safe(r.at)||!safe(data.serverTime)||r.at>data.serverTime||
         typeof r.paymentId!=='string'||!uuid.test(r.paymentId)||r.materialId!==id||
         r.currency!=='crystals'||r.unitPrice!==1||![1,2].includes(r.quantity)||r.price!==r.quantity||
         !safe(r.held)||r.after!==r.held+r.quantity||r.after>2||r.balanceAfter!==r.balance-r.price||!safe(r.balanceAfter)||
         r.revision!==r.expectedRevision+1||r.walletRevisionAfter!==r.walletRevision+1)return false;
      if(!data.replayed&&(k.revision!==r.revision||w.revision!==r.walletRevisionAfter||w.mallPoints!==wallet?.mallPoints))return false;
      return k.revision>=r.revision&&(k.revision!==r.revision||stock(k)===r.after)&&
        w.revision>=r.walletRevisionAfter&&(w.revision!==r.walletRevisionAfter||w.balance===r.balanceAfter);
    }
    function done(data,updated){
      const r=data.bandPurchase;
      if(!r){remember(null);issue('没有查到这笔补购。请重读背包，再决定是否补购。');return;}
      remember({body:order.body,pending:false});
      blocked=blocked||!updated;
      modal={type:'result',r,replayed:data.replayed};
    }
    function fail(error,body){
      if(body.action==='buyBands'&&error.status>=400&&error.status<500){
        remember(null);
        issue((error.message||'这次补购未完成。')+' 请重新读取背包后再决定。');
      }else{
        issue('尚未核实这笔补购。请核对原单，核对不会再次扣款。',false);modal.lookup=true;
      }
    }
    function row(line,need,held){
      if(!wallet)return;
      line.className+=' ak-band-row';
      line.children[1].textContent='橡皮筋 '+held+'/'+need;
      line.children[2].textContent='本机 1 盒晶/根';
      const stale=blocked||!quote(),label=order?.pending?'待核对':blocked?'重读报价':'补购 '+(need-held)+' 根';
      line.append(button('去闯塔',()=>ui.navigate('tower1F'),'ak-button ak-band-tower',ui.locked()||ui.state.busy),
        button(label,blocked?reread:show,'ak-button primary ak-band-buy',ui.locked()||order?.pending||!blocked&&stale));
    }
    function footer(panel){
      if(!order||!wallet)return;
      panel.append(button(order.pending?'补购待核对':'查看补购原单',check,'ak-button ak-band-lookup'+(order.pending?' primary':''),ui.locked()));
    }
    function overlay(){
      if(!modal)return;
      for(const el of app.children)el.inert=true;
      const mask=node('div','ak-mask ak-band-mask'),panel=node('section','ak-band-sheet');
      const controls=node('div','ak-band-actions'),image=node('img'),header=node('header');
      image.src='assets/dojo-bands.svg';image.alt='';
      const title=modal.type==='quote'?'确认补购橡皮筋':modal.type==='result'?(modal.replayed?'已核对补购原单':'橡皮筋已入包'):'橡皮筋补购';
      panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',title);
      header.append(image,node('h2','',title));panel.append(header);
      const add=(s,cls='')=>panel.append(node('p',cls,s));
      const details=(b,amount,balance)=>{
        add('橡皮筋　'+b.held+' → '+amount+' 根　　补 '+b.quantity+' 根','ak-band-count');
        add('本机盒晶　'+b.balance+' → '+balance+'　　共 '+b.price+' 盒晶','ak-band-total');
      };
      if(modal.type==='quote'){
        const {body:b,title:name,shortages}=modal.quote,poor=b.balance<b.price;
        add(name+'　·　第 '+b.server+' 站','ak-band-recipe');
        details(b,b.held+b.quantity,poor?'不足':b.balance-b.price);
        if(shortages)add('补齐后还缺 '+shortages+'，暂不能合成。','ak-band-alert');
        add('本机配方与定价，每根 1 盒晶。只补这份配方缺的橡皮筋，合成和领章另行操作。');
        add((poor?'盒晶不足。':'')+'也可在使命之塔打怪或道场训练获取。',poor?'ak-band-alert':'');
        controls.append(button('取消',dismiss),button('确认补购',submit,'ak-button primary',ui.locked()||poor));
      }else if(modal.type==='busy'){
        add(modal.message);
      }else if(modal.type==='result'){
        const r=modal.r,name=ui.catalog.items.find(x=>x.itemId===r.itemId)?.name||r.itemId;
        add('原单 · 第 '+r.server+' 站 · '+name+'　尾号 '+r.requestId.slice(-6),'ak-band-recipe');
        details(r,r.after,r.balanceAfter);
        if(blocked||!wallet)add('请重新读取当前库存与盒晶。','ak-band-alert');
        else add('当前背包 '+stock(ui.state)+' 根 · 当前余额 '+wallet.balance+' 盒晶。');
        add((modal.replayed?'核单没有再次扣款。':'')+'补购只增加材料。集齐后，回到配方手动合成。');
        controls.append(button('回到配方',dismiss,'ak-button primary'));
        if(blocked)controls.append(button('重读背包',reread,'ak-button',ui.locked()));
      }else{
        add(modal.message,'ak-band-alert');
        controls.append(button('回到配方',dismiss));
        if(order&&!blocked&&modal.lookup)controls.append(button('核对原单',check,'ak-button primary',ui.locked()));
        else controls.append(button('重读背包',reread,'ak-button primary',ui.locked()));
      }
      panel.append(controls);mask.append(panel);app.append(mask);
      panel.tabIndex=-1;
      (controls.children[0]||panel).focus?.({preventScroll:true});
    }
    return {receive,release,row,footer,overlay,dismiss,verify,done,fail};
  };
})(window);
