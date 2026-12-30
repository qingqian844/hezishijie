/* 2012-06-29 names the shop and the pencil. The local price and equipment
   rules use only the authenticated Kunta view. No forge or wallet calls. */
(function(root){
  'use strict';
  const id='relic:61020013',name='2B铅笔',currency='secretOrders',price=2,limit=10000;
  const safe=n=>Number.isSafeInteger(n)&&n>=0;
  const token=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{8,80}$/.test(s);
  const item=o=>o?.itemId===id&&o.name===name&&o.type==='auxiliary'&&o.levelReq===1&&o.bonuses?.agility===1;
  const offer=o=>o?.local===true&&o.itemId===id&&o.name===name&&o.currency===currency&&o.price===price&&o.limit===limit;
  const match=(a,b)=>a&&b&&Object.keys(a).every(k=>a[k]===b[k]);
  const valid=(b,owner)=>b?.action==='buyPencil'&&b.owner===owner&&b.confirmed===true&&token(b.requestId)&&
    b.itemId===id&&b.price===price&&b.currency===currency&&safe(b.balance)&&b.balance>=price&&safe(b.expectedRevision)&&
    safe(b.server)&&b.server>0&&b.server<=120&&typeof b.scene==='string'&&b.scene.length>0&&b.scene.length<=64;

  root.BoxKuntaPencil=function(ui,equipment,forge){
    const {node,button,app,host}=ui;
    let enabled=false,order=null,modal=null,blocked=false;
    const key=()=> 'box:kunta-pencil:'+ui.context.owner;
    const mine=()=>ui.state.bag.filter(r=>r.itemId===id);
    const lookup=(rows=mine())=>rows.find(i=>i.instanceId===modal?.receipt?.instanceId)||
      rows.find(i=>i.equippedSlot!=null)||rows[0];

    // Only the last intent for this character and whether it needs checking.
    // On reopening, a saved intent can only trigger checkPencil by hand.
    function load(){
      let old=host.BoxPencilOrders?.get(key());
      if(old===undefined)try{old=JSON.parse(root.sessionStorage?.getItem(key())||'null');}catch{}
      return valid(old?.body,ui.context.owner)&&typeof old.pending==='boolean'?old:null;
    }
    function save(value){
      order=value;
      (host.BoxPencilOrders??=new Map()).set(key(),value);
      try{root.sessionStorage?.setItem(key(),JSON.stringify(value));}catch{}
    }
    function receive(data){
      const k=data.kunta;
      order=load();blocked=false;
      enabled=!!(offer(data.pencilShop)&&ui.catalog?.items?.some(item)&&safe(k?.secretOrders)&&
        Array.isArray(k.bag)&&k.bag.every(row=>row?.itemId!==id||item(row)));
      if(!enabled)modal=null;
      if(modal?.type==='quote'&&!match(modal.quote,quote()))
        issue('余额、装备或场景已更新，请按新报价重新确认。');
    }
    function problem(){
      const p=ui.profile(),{owner,server,scene}=ui.context,online=host.BoxOnline,room=online?.room;
      if(blocked)return '需要重读背包，再确认新报价。';
      if(order?.pending)return '上笔购买还没有核实。请先核对原单。';
      if(mine().length)return '已有同款，请到装备页查看。';
      if(ui.state.busy)return '请先结束当前战斗或打坐。';
      if(!ui.same()||!online?.ready||room?.server!==server||room.scene!==scene||
         ['dada','divingroom'].includes(scene)||p.visitTeamId!=null||room.teamId!=null||
         (room.owner||'')!==(p.visitOwner||'')||room.owner&&String(room.owner)!==owner)
        return '请在自己所在的场景连好站台后购买。';
      if(ui.state.bag.length>=limit)return '隐卫装备已满，无法再放入铅笔。';
      if(ui.state.secretOrders<price)return '密令不足，可去道场训练。';
      return '';
    }
    function quote(){
      if(!enabled||problem())return null;
      const k=ui.state;
      return {...ui.context,balance:k.secretOrders,expectedRevision:k.revision,
        count:k.bag.length,epoch:host.BoxOnline.sceneEpoch};
    }
    function issue(message,read=false){blocked=read;modal={type:'issue',message};}
    function dismiss(){
      if(!modal)return false;
      if(!ui.busy){
        modal=null;ui.render();
        (app.querySelector('.ak-pencil-buy')||app.querySelector('.ak-pencil-lookup'))?.focus?.();
      }
      return true;
    }
    function reread(){if(!ui.locked()){modal=null;ui.refresh();}}
    function preview(){
      if(ui.locked()||modal)return;
      order=load();
      const q=quote();
      if(q)modal={type:'quote',quote:q};else issue(problem()||'请重新读取报价。');
      ui.render();
    }
    function submit(){
      if(ui.locked()||modal?.type!=='quote'||!ui.same())return;
      order=load();
      const q=modal.quote;
      if(!match(q,quote())){issue(problem()||'报价已经变化。请重读后重新确认。',true);ui.render();return;}
      let requestId;
      try{requestId=ui.uuid();}catch{}
      const body={action:'buyPencil',...ui.context,itemId:id,currency,price,requestId,confirmed:true,
        balance:q.balance,expectedRevision:q.expectedRevision};
      if(!valid(body,ui.context.owner)){issue('无法生成购买单号，请重新打开背包。');ui.render();return;}
      save({body,pending:true});modal={type:'waiting',message:'正在核对密令和装备…'};
      ui.submit(body);
    }
    function check(){
      if(!ui.same()||ui.locked()||!order)return;
      const {owner,requestId}=order.body;
      modal={type:'waiting',message:'只核对这一单，不再购买。'};
      ui.submit({action:'checkPencil',owner,requestId});
    }
    function verify(data,body){
      const b=order?.body,r=data?.pencilPurchase,k=data?.kunta,checking=body.action==='checkPencil';
      if(!valid(b,ui.context.owner)||b.requestId!==body.requestId||!offer(data?.pencilShop)||!safe(data.serverTime)||
         String(k?.account)!==b.owner||!safe(k.revision)||!safe(k.secretOrders)||!Array.isArray(k.bag)||
         data.crafted||data.profile||(checking?data.replayed!==true:!match(b,body)||typeof data.replayed!=='boolean'))return false;
      if(r===null)return checking&&order.pending;
      const {confirmed,...old}=b;
      if(!match(old,r)||!safe(r.at)||r.at>data.serverTime||!token(r.instanceId)||r.after!==b.balance-price||
         r.revision!==b.expectedRevision+1||k.revision<r.revision)return false;
      if(!data.replayed&&(k.revision!==r.revision||k.bag.length!==ui.state.bag.length+1||
         k.agility!==ui.state.agility||k.totalXp!==ui.state.totalXp||
         ui.state.bag.some(i=>i.instanceId===r.instanceId)||ui.state.dojo?.bands!==k.dojo?.bands||
         k.relicStock?.['64000001']!==ui.state.relicStock?.['64000001']))return false;
      if(k.revision!==r.revision)return true;
      const copies=k.bag.filter(row=>row.itemId===id);
      return k.secretOrders===r.after&&copies.length===1&&item(copies[0])&&copies[0].instanceId===r.instanceId&&
        copies[0].equippedSlot===null&&!k.loadout?.auxiliary?.some(i=>i?.itemId===id);
    }
    function done(data,updated){
      if(!data.pencilPurchase){
        save(null);issue('未查到这笔购买。请重读背包，核实后再决定是否购买。',true);return;
      }
      save({body:order.body,pending:false});blocked=!updated;
      modal={type:'result',receipt:data.pencilPurchase,replayed:data.replayed};
    }
    function fail(err,body){
      if(body.action==='buyPencil'&&err.status>=400&&err.status<500||err.code==='KUNTA_REQUEST_CONFLICT'){
        save(null);issue((err.message||'本次未能购买。')+' 请重读后再确认。',true);
      }else{
        issue('暂时无法确认原单。请核对后再操作，核单不扣密令。');
      }
    }

    function viewItem(){
      const row=lookup();
      if(!row||ui.locked())return;
      modal=null;equipment(row.instanceId);
    }
    function art(){
      const icon=node('img');icon.src='assets/relics/61020013.svg';icon.alt='2B 铅笔，本机图示';icon.draggable=false;return icon;
    }
    function shelf(panel,nav,body){
      const k=ui.state,held=mine(),wearing=held.find(i=>i.equippedSlot!=null),reason=problem();
      const card=node('article','ak-pencil-card'),side=node('section','ak-pencil-side');
      const title=node('header'),caption=node('div');
      caption.append(node('small','','文具盒　·　辅助法宝'),node('h3','',name),node('b','','昆塔 Lv1　敏捷 +1'));
      title.append(art(),caption);
      card.append(title,node('p','','装备到辅助位后生效。直购不消耗材料，也不记作合成。'));
      const recipe=ui.catalog.relics?.recipes?.find(row=>row.itemId===id);
      const bands=k.relicStock?.['64000001'];
      if(!held.length&&safe(bands)&&ui.catalog.relics?.groups?.includes(recipe?.group)&&
         recipe.costs.length===1&&recipe.costs[0][0]==='64000001'&&recipe.costs[0][1]===2){
        const row=node('div');
        row.append(node('b','','橡皮筋 '+bands+' / 2'),button('去合成',()=>forge(id),'ak-button',ui.locked()||!!order?.pending));
        card.append(row,node('small','','也可自己收集两根合成，合成不花密令。'));
      }else if(held.length)card.append(node('strong','','已持有 '+held.length+' 支'+
        (wearing?'　·　已装辅助位 '+(wearing.equippedSlot+1):'　·　尚未装备')));
      side.append(node('h3','','隐卫商店'),node('strong','','本机价　2 密令 / 支'),
        node('p','','现有 '+k.secretOrders+' 密令　·　装备 '+k.bag.length+' / '+limit));
      if(reason)side.append(node('p','ak-pencil-note',reason));
      if(held.length)side.append(button('查看装备',viewItem,'ak-button primary',ui.locked()));
      else if(!blocked&&!order?.pending)side.append(button('购买 2B 铅笔',preview,'ak-button primary ak-pencil-buy',ui.locked()||!!reason));
      if(order&&modal?.type!=='issue')side.append(button(order.pending?'核对购买原单':'查看购买原单',check,'ak-button ak-pencil-lookup',ui.locked()));
      if(!modal&&(blocked||reason&&!held.length&&!order?.pending))side.append(button('重读背包',reread,'ak-button',ui.locked()));
      body.append(card,side);
      panel.append(nav,body,node('p','ak-supply-active','本机重温 · 道场训练可得密令和橡皮筋。购买后请自行装备。'),
        node('p','ak-relic-tip','原价与币种未核实。本机沿用辅助位和敏捷效果，已有同款不再购买，旧奖励的多支铅笔均保留。'));
    }
    function overlay(){
      if(!modal)return;
      for(const layer of app.children)layer.inert=true;
      const mask=node('div','ak-mask ak-band-mask'),card=node('section','ak-band-sheet ak-pencil-sheet');
      const title=modal.type==='quote'?'确认购买 2B 铅笔':modal.type==='result'?
        (modal.replayed?'已核对铅笔原单':'2B 铅笔已入包'):'2B 铅笔';
      card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');card.setAttribute('aria-label',title);
      const header=node('header'),actions=node('div','ak-band-actions');
      header.append(art(),node('h2','',title));card.append(header);
      const put=(s,cls='')=>card.append(node('p',cls,s));
      if(modal.type==='quote'){
        const q=modal.quote;
        put('第 '+q.server+' 站　·　2B 铅笔 ×1　·　辅助法宝','ak-band-recipe');
        put('本机支付 2 密令　'+q.balance+' → '+(q.balance-price),'ak-band-total');
        put('本机定价，不用盒晶和盒币。也可在文具盒用两根橡皮筋合成。');
        put('本次仅放入隐卫背包。请到装备页手动选择辅助位。');
        actions.append(button('取消',dismiss),button('确认付 2 密令',submit,'ak-button primary',ui.locked()));
      }else if(modal.type==='waiting'){
        put(modal.message);
      }else if(modal.type==='result'){
        const r=modal.receipt,owned=mine();
        put('第 '+r.server+' 站　·　2B 铅笔 ×1　·　单号尾码 '+r.requestId.slice(-6),'ak-band-recipe');
        put('原单密令　'+r.balance+' → '+r.after+'　支付 2 密令','ak-band-total');
        if(blocked)put('正在核对当前背包，请按最新资料查看。','ak-band-alert');
        else put('当前密令 '+ui.state.secretOrders+'　·　当前持有 '+owned.length+' 支。');
        put((modal.replayed?'核单没有再次扣款。':'')+'只购买，不自动装备或授章。');
        actions.append(button('返回商店',dismiss));
        if(blocked)actions.append(button('重读背包',reread,'ak-button primary',ui.locked()));
        else if(owned.length)actions.append(button('去装备',viewItem,'ak-button primary',ui.locked()));
      }else{
        put(modal.message,'ak-band-alert');actions.append(button('返回商店',dismiss));
        actions.append(order&&!blocked?button('核对购买原单',check,'ak-button primary',ui.locked()):
          button('重读背包',reread,'ak-button primary',ui.locked()));
      }
      card.append(actions);mask.append(card);app.append(mask);card.tabIndex=-1;
      (actions.children[0]||card).focus?.({preventScroll:true});
    }
    return {id,get enabled(){return enabled;},get pending(){return enabled&&!!order?.pending;},
      receive,verify,done,fail,shelf,overlay,dismiss};
  };
})(window);
