/* The house and the live farm use the same visitor ids. No client-side
 * flowers, stock changes or free harvests from elapsed browser time. */
(function(root){
  'use strict';
  if(root.createFarmPollen)return;
  root.createFarmPollen=function(ui){
    const {make,button,act}=ui;
    let catalog=null,selected='pearl',ownedId,scope,launch=null,slowId='',flightPage=0;
    // Only the owner selects an instance. Recipe links and the field guide
    // may suggest a species for summoning but never substitute another id.
    const choiceKey='farm:release-choice-v1';
    function rememberOwned(id){
      ownedId=id;
      try{
        if(id&&ui.actor&&ui.server)root.sessionStorage?.setItem(choiceKey,JSON.stringify({actor:ui.actor,server:ui.server,id}));
        else root.sessionStorage?.removeItem(choiceKey);
      }catch{} // Storage is optional. Never queue a release.
    }
    function selectionScope(){
      const key=ui.actor+'@'+ui.server;
      if(key===scope)return;
      scope=key;ownedId=undefined;launch=null;
      try{
        const old=JSON.parse(root.sessionStorage?.getItem(choiceKey)||'null');
        if(old&&old.actor===ui.actor&&old.server===ui.server&&typeof old.id==='string'&&old.id&&old.id.length<=80)
          ownedId=old.id;
        else if(old)root.sessionStorage.removeItem(choiceKey);
      }catch{}
    }
    root.addEventListener?.('box:logout',()=>{scope=undefined;rememberOwned(undefined);launch=null;});
    const species=id=>catalog?.kinds.find(k=>k.id===id);
    const colour=id=>catalog?.colours.find(c=>c.id===id)?.name||'花粉';
    const flights=()=>ui.farm?.pollen?.flights||[];
    function load(data){
      const next=data?.pollen;
      if(next?.kinds?.length&&next.colours?.length)catalog=next;
    }
    function icon(kind){
      const image=make('span','farm-advanced-icon farm-butterfly-icon');
      if(species(kind))image.dataset.kind=kind;
      image.setAttribute('aria-hidden','true');return image;
    }
    function buttonIn(panel,css,label,click){
      const actor=ui.actor,server=ui.server,owner=ui.owner;
      return button(css,label,()=>{
        if(!ui.busy&&ui.current(panel)&&actor===ui.actor&&server===ui.server&&owner===ui.owner)click();
      });
    }
    function actionButton(panel,label,caption,fn){
      const b=buttonIn(panel,'farm-confirm',label,fn);b.textContent=caption;b.disabled=ui.busy;return b;
    }
    function features(area){
      const current=()=>!ui.busy&&ui.features()===area&&!ui.modal;
      const own=ui.own();
      const ready=flights().filter(v=>v.ready).length;
      if(!own||ready){
        const tag=button('farm-pollen-open',own?'去收花粉':'放养蝴蝶',()=>{if(current())ui.open();});
        tag.append(icon(),make('b','',own?'收花粉 '+ready:'放养'));tag.disabled=ui.busy;area.append(tag);
      }
      for(const [i,v] of (ui.farm.visitors||[]).entries()){
        const kind=species(v.kind),name=v.sender?.name||'好友',tap=own&&!!kind&&!v.reduced;
        const label=name+'放飞的'+(kind?.name||'蝴蝶')+(v.reduced?' · 已减速':tap?' · 点击减速':'');
        const css='farm-arriving-butterfly';
        const butterfly=tap?button(css,label,()=>{
          if(current()&&ui.own()&&ui.time()<v.expiresAt){slowId=v.id;ui.confirm();}
        }):make('div',css);
        butterfly.dataset.flight=v.id;
        butterfly.setAttribute('aria-label',label);butterfly.title=label;
        butterfly.style.left=(155+i%4*110)+'px';butterfly.style.top=(131+Math.floor(i/4)*73)+'px';
        butterfly.style.animationDelay=(-i*.4)+'s';
        butterfly.append(icon(v.kind));
        if(tap)butterfly.disabled=ui.busy;
        if(v.reduced)butterfly.classList.add('farm-flight-slow');
        area.append(butterfly);
      }
    }
    function confirm(panel){
      const v=ui.farm.visitors?.find(item=>item.id===slowId),kind=species(v?.kind);
      panel.classList.add('farm-flight-dialog');
      if(!ui.own()||!v||!kind||v.reduced||ui.time()>=v.expiresAt){
        panel.append(make('p','',v?.reduced?'这只蝴蝶已经慢下来了。':'蝴蝶采完粉飞走了。'),actionButton(panel,'知道了','知道了',ui.close));return;
      }
      panel.append(icon(v.kind),make('p','',(v.sender?.name||'好友')+'放飞的'+kind.name+'正在采粉。'),
        make('p','','本机采粉 · '+colour(kind.base)+'从 '+catalog.normal+' 份减为 '+catalog.reduced+' 份，采粉时间不变。'),
        make('p','','驱赶可得 '+catalog.driveXp+' 农场经验，不影响作物加速和多色花粉。'));
      const yes=actionButton(panel,'确认让'+kind.name+'减速','驱赶减速',()=>act('slowButterfly',{butterflyId:v.id}));
      panel.append(actionButton(panel,'让它继续采粉','让它继续',ui.close),yes);
    }
    function selector(panel,cls,label,items,value,onChange){
      const actor=ui.actor,server=ui.server,owner=ui.owner;
      const box=make('select',cls);box.setAttribute('aria-label',label);
      for(const [id,title] of items){
        const option=make('option','',title);option.value=id;option.selected=id===value;box.append(option);
      }
      if(!items.length)box.append(make('option','',cls==='farm-friend-choice'?'请在唛唛里添加好友':'先召唤蝴蝶'));
      else box.value=value;
      box.disabled=ui.busy||!items.length;
      box.addEventListener('change',()=>{
        if(!ui.current(panel)||ui.busy||actor!==ui.actor||server!==ui.server||owner!==ui.owner||
            box.disabled||!items.some(([id])=>id===box.value))return;
        onChange(box.value);ui.paint();
      });return box;
    }
    const speciesOf=row=>row&&species(row.kind??'pearl');
    const duration=()=>ui.duration(ui.rules.butterflyDurationMs).replace(/分0秒$/,'分钟');
    const yieldOf=(kind,reduced)=>colour(kind.base)+' ×'+(reduced?catalog.reduced:catalog.normal);
    const projection=kind=>yieldOf(kind,false)+' · 减速后 ×'+catalog.reduced;
    const chanceOf=id=>catalog.colours.find(c=>c.id===id)?.chance;
    function matchesGoal(kind,goal=ui.goal?.()){
      return !!kind&&!!goal&&kind.base===goal.pollen;
    }
    function goalHint(goal,kind){
      const {pollen}=goal,chance=chanceOf(pollen);
      if(chance!=null)return '任何蝴蝶都有 '+chance+'% 机会额外带回 1 份'+colour(pollen)+'，不保证取得。';
      if(matchesGoal(kind,goal))return '选对了！'+kind.name+'主采'+colour(pollen)+'，减速后仍有 '+catalog.reduced+' 份。';
      const names=catalog.kinds.filter(k=>k.base===pollen).map(k=>k.name);
      if(!names.length)return '请核对图鉴中的花粉种类。';
      return (kind?kind.name+'不采'+colour(pollen)+'。':'')+'可选'+names.join('、')+'。';
    }
    function goalBar(panel,own,chosen,goal){
      if(!goal)return;
      const bar=make('section','farm-pollen-goal'),text=make('div');
      bar.dataset.pollen=goal.pollen;
      text.append(make('b','',goal.name+' · '+colour(goal.pollen)+' ×'+goal.cost),
        make('span','',own&&goal.stock!=null?'已存 '+goal.stock+' 份 · '+(goal.missing?'还缺 '+goal.missing+' 份':'花粉已够'):'回自己的农场核对库存'));
      const enough=own&&goal.stock!=null&&goal.missing===0;
      const chance=chanceOf(goal.pollen);
      const help=make('p','',enough?
        '可回原配方核对，无需再放飞。'+(chance==null?'':'每次有 '+chance+'% 机会额外采得 1 份。'):
        goalHint(goal,speciesOf(chosen)));
      help.setAttribute('role','status');
      bar.append(text,help);
      if(own&&ui.returnGoal){
        const back=actionButton(panel,'回到原培育配方','回原配方',async()=>{
          if(back.disabled)return;
          back.disabled=true;back.textContent='正在核对';
          try{await ui.returnGoal(panel);}
          finally{if(ui.current(panel)){back.disabled=ui.busy;back.textContent='回原配方';}}
        });
        bar.append(back);
      }
      if(ui.forgetGoal)bar.append(actionButton(panel,'取消采粉目标','取消目标',()=>ui.forgetGoal(panel)));
      panel.append(bar);
    }
    function markChoice(cell,kind){
      if(!kind)return;
      const match=matchesGoal(kind);
      if(match)cell.dataset.match='true';
      cell.setAttribute('aria-description',(match?'符合采粉目标，':'')+duration()+'，'+projection(kind));
    }
    // Display the server's local replay schedule. A forecast never books a wing.
    function windowFor(info){
      const w=info?.wingWindow;
      if(!w||typeof w.joined!=='boolean'||
        ![w.week,w.opensAt,w.sendBefore,w.closesAt].every(Number.isSafeInteger)||
        !(w.week<=w.opensAt&&w.opensAt<w.sendBefore&&w.sendBefore<w.closesAt)||
        w.closesAt-w.sendBefore!==ui.rules.butterflyDurationMs||
        Math.abs(w.closesAt)>8.63e15)return null;
      return w;
    }
    function beijing(at){
      const d=new Date(at+8*3600000);
      const two=n=>String(n).padStart(2,'0');
      return (d.getUTCMonth()+1)+'月'+d.getUTCDate()+'日 '+two(d.getUTCHours())+':'+two(d.getUTCMinutes());
    }
    function forecast(w){
      const now=ui.time();
      if(now>=w.closesAt)return ['closed','这一轮已结束','仍能正常采粉。刷新农场可看下轮赛程。'];
      if(!w.joined)return ['outside','尚未入队','这次只收花粉。要参赛，请先报名再放飞。'];
      if(now<w.opensAt)return ['early','本轮尚未开始','北京时间 '+beijing(w.opensAt)+' 起放飞才可参赛。'];
      if(now>=w.sendBefore)return ['late','这次只收花粉','返程赶不上截止。已放飞的蝶仍可回家查看。'];
      if(w.sendBefore-now<15000)return ['risky','赶赛时间很紧','须在 '+beijing(w.closesAt)+'（北京时间）前收粉，迟到只收花粉。'];
      return ['open','预计能赶上本轮','北京时间 '+beijing(w.closesAt)+' 前回家收粉才计翼。'];
    }
    function showForecast(box,w){
      const [state,title,line]=forecast(w);
      if(box.dataset.stage===state)return;
      box.dataset.stage=state;
      box.replaceChildren(make('strong','','花粉大采集 · '+title),make('span','',line));
    }
    function showWing(mark,trip,w){
      const now=ui.time();
      const fits=w.joined&&now>=w.opensAt&&now<w.closesAt&&trip.wingUntil===w.closesAt&&
        Number.isSafeInteger(trip.expiresAt)&&trip.expiresAt>=w.opensAt&&trip.expiresAt<w.closesAt;
      const state=fits?'entered':'ordinary';
      if(mark.dataset.stage===state)return;
      mark.dataset.stage=state;
      mark.textContent=fits?'可计翼':'仅收粉';
      mark.title=fits?'北京时间 '+beijing(w.closesAt)+' 前收花粉才计勇气之翼':'这只蝶仍可正常收花粉，本轮不计翼。';
      mark.setAttribute('aria-label',mark.title);
    }
    function collection(panel,ledger,goal){
      const box=make('section','farm-pollen-basket');
      const heading=make('h3','','我的花粉');
      if(ui.recipes.some(row=>row.pollen))heading.append(make('small','',' · 点击花粉查看培育配方'));
      box.append(heading);
      const stock=make('div','farm-pollen-stock');
      for(const c of catalog.colours){
        const recipe=ui.recipes.find(row=>row.pollen===c.id);
        const star=c.id==='white'&&ui.farm.starStudy;
        const title=star?'用白色花粉兑换满天星':recipe?'用'+c.name+'培育'+ui.crop(recipe.resultId)?.name:c.name;
        const cell=star?buttonIn(panel,'farm-pollen-recipe',title,ui.star):recipe?buttonIn(panel,'farm-pollen-recipe',title,()=>ui.study(recipe.id)):make('div','');
        cell.dataset.pollen=c.id;cell.disabled=ui.busy;
        if(c.id===goal?.pollen)cell.dataset.match='true';
        cell.append(make('i',''),make('span','',c.name.replace('花粉','')),make('strong','',ledger?.stock?.[c.id]??0));
        cell.title=title;stock.append(cell);
      }
      box.append(stock);
      const rows=flights(),size=4,pages=Math.max(1,Math.ceil(rows.length/size));
      flightPage=Math.min(flightPage,pages-1);
      const head=make('div','farm-flight-header');
      head.append(make('b','','采粉记录 · 今日还能放 '+(ledger?.releasesLeft??'—')+' 只'));
      if(pages>1){
        const back=actionButton(panel,'前一页采粉记录','‹',()=>{flightPage--;ui.paint();});
        const next=actionButton(panel,'后一页采粉记录','›',()=>{flightPage++;ui.paint();});
        back.disabled=ui.busy||!flightPage;next.disabled=ui.busy||flightPage+1>=pages;
        head.append(back,make('span','',(flightPage+1)+'/'+pages),next);
      }
      box.classList.add('farm-pollen-log');
      const trips=make('div','farm-pollen-trips'),list=make('div','farm-pollen-list');
      trips.append(head,list);box.append(trips);
      const show=rows.slice(flightPage*size,(flightPage+1)*size);
      if(!show.length)list.append(make('p','farm-flight-empty','还没有蝴蝶在外采粉。放飞后再来这里收取吧！'));
      show.forEach((v,i)=>{
        const item=make('div','farm-flight-row'),kind=species(v.kind);
        const detail=make('div','farm-flight-load');
        detail.append(make('b','',(kind?.name||'蝴蝶')+(v.reduced?' · 已减速':'')),
          make('span','',kind?yieldOf(kind,v.reduced):'请刷新图鉴'));
        if(kind)item.dataset.base=kind.base;
        const window=windowFor(ledger);
        if(window&&'wingUntil' in v){
          const badge=make('div','farm-flight-entry'),mark=make('small','farm-wing-tag');
          mark.dataset.wing=v.id;
          showWing(mark,v,window);
          badge.append(icon(v.kind),mark);item.append(badge,detail);
        }else item.append(icon(v.kind),detail);
        const take=actionButton(panel,'收取第 '+(flightPage*size+i+1)+' 只'+(kind?.name||'蝴蝶')+'的花粉',v.ready?'收花粉':ui.duration(v.expiresAt-ui.time()),
          ()=>{if(v.ready)act('collectPollen',{butterflyId:v.id});});
        if(!v.ready){take.dataset.waiting=v.id;take.disabled=true;}
        take.setAttribute('aria-description',detail.textContent+'，'+(v.ready?'采粉已完成':'剩余时间见倒计时'));
        item.append(take);list.append(item);
      });
      if(ledger?.more)trips.append(make('p','farm-flight-more','收取后会显示下一批记录。'));
      return box;
    }
    // 每个盒号只保留一张待核召唤单。查单只读，不能凭库存或余额推断是否成交。
    const summons=new Map(),summonKey=actor=>'farm:summon:'+actor;
    const orderId=s=>typeof s==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
    const receiptId=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s);
    let review=null,retry=null;
    function pendingSummon(){
      const actor=ui.actor;
      if(!summons.has(actor)){
        try{
          const raw=root.sessionStorage?.getItem(summonKey(actor));
          if(raw&&raw.length<=160){
            const order=JSON.parse(raw);
            if(orderId(order?.requestId)&&species(order.kind)&&Object.keys(order).length===2)
              summons.set(actor,order);
          }
        }catch{}
      }
      return summons.get(actor);
    }
    function rememberSummon(order){
      const actor=ui.actor;
      retry=null;
      if(order)summons.set(actor,order);else summons.delete(actor);
      try{
        if(order)root.sessionStorage?.setItem(summonKey(actor),JSON.stringify(order));
        else root.sessionStorage?.removeItem(summonKey(actor));
      }catch{} // 浏览器禁用存储时仍在当前页面保留原单。
    }
    function onFarm(q){
      const net=root.BoxOnline,room=net?.room,p=root.BoxAPI?.getProfile?.();
      return ui.own()&&ui.actor===q.actor&&ui.owner===q.actor&&ui.server===q.server&&
        p?.account===q.actor&&p.server===q.server&&p.scene==='farm'&&p.visitOwner===q.actor&&p.visitTeamId==null&&
        net?.ready&&net.sceneEpoch===q.epoch&&room?.scene==='farm'&&room.server===q.server&&
        room.owner===q.actor&&room.teamId==null;
    }
    function checkedSummon(q,r){
      if(r?.action!=='checkSummonButterfly'||r.account!==q.actor||r.scene!=='farm'||r.server!==q.server||
         r.kind!==q.order.kind||r.requestId!==q.order.requestId)return false;
      if(r.found===false)return Object.keys(r).length===7;
      const b=r.butterfly;
      return r.found===true&&Object.keys(r).length===11&&r.replayed===true&&receiptId(r.receiptId)&&
        r.cost===(ui.rules.butterflyCost??3)&&receiptId(b?.id)&&b.kind===r.kind&&Object.keys(b).length===3&&
        Number.isSafeInteger(b.createdAt)&&b.createdAt>=0&&b.createdAt<8640000000000000-28800000;
    }
    async function checkSummon(order){
      if(!order||order!==pendingSummon()||review?.reading||ui.busy||!ui.own())return;
      const q=review={order,actor:ui.actor,server:ui.server,epoch:root.BoxOnline?.sceneEpoch,reading:true,
        controller:root.AbortController?new root.AbortController():null};
      retry=null;ui.paint();
      let data;
      if(onFarm(q)){
        try{
          data=await root.BoxAPI.request('/api/farm/action',{method:'POST',adoptProfile:false,
            body:{action:'checkSummonButterfly',kind:order.kind,requestId:order.requestId},signal:q.controller?.signal});
        }catch{}
      }
      if(review!==q||order!==pendingSummon()||q.actor!==ui.actor||!ui.own())return;
      q.reading=false;
      if(!onFarm(q))q.error='请等自己的农场连好站台，再核对这张单。';
      else if(!checkedSummon(q,data))q.error='没有收到相符的回执。请稍后再核对原单。';
      else{
        q.result=data;
        if(data.found)rememberSummon(null);
      }
      ui.paint();
      if(q.result)root.BoxFarm?.refresh?.();
    }
    function showSummon(panel,q){
      const {order,result:r}=q,kind=species(order.kind),missing=r?.found===false;
      // 农场余额可能还停在原单之前。核单只展示当时的扣款，不展示旧余额。
      panel.querySelector('.farm-magic-balance')?.remove();
      panel.classList.add('farm-perch-review','farm-summon-review');
      const card=make('section','farm-perch-card'),actions=make('div','farm-perch-actions');
      card.setAttribute('role','status');
      card.append(icon(kind.id),make('h3','',kind.name+' · 原单尾号 '+order.requestId.slice(-8)));
      if(r?.found){
        const at=new Date(r.butterfly.createdAt+28800000).toISOString().slice(0,19).replace('T',' ');
        card.append(make('b','','已召唤 · 原单花费 '+r.cost+' 魔法水晶'),make('p','','北京时间 '+at),
          make('p','','核对不会再次扣款。已放飞的蝴蝶不会回到蝶位。'));
      }else if(missing){
        card.append(make('b','','暂未查到这张召唤单'),make('p','','原单仍可能迟到。可稍后再查，重试'+kind.name+'会沿用原单。'),
          make('p','','改召其他蝶种会另开一单，两笔都成功就会分别扣款。'));
      }else card.append(make('b','',q.reading?'正在核对原单…':'原单待核对'),
        make('p','',q.error||'只查询原来的召唤记录，不会另扣魔法水晶。'));
      if(!q.reading&&!r?.found)actions.append(actionButton(panel,'再次核对召唤原单','再次核对',()=>checkSummon(order)));
      actions.append(actionButton(panel,missing?'返回选蝶':'返回蝴蝶之家',missing?'返回选蝶':'返回蝶位',()=>{
        dismissOffer();
        if(missing){retry=order;selected=order.kind;}
        ui.paint();
      }));
      panel.append(card,make('p','farm-perch-wallet',r?.found?'请以农场刷新后的库存为准。':'核对只查记录，不会补召。'),actions);
    }
    let offer=null,payment=null,stopWatching=null;
    function dismissOffer(){
      loadingReel=null;reel?.leave();
      stopWatching?.();stopWatching=null;offer=null;launch=null;
      review?.controller?.abort();review=null;retry=null;
    }
    function reviewSlot(panel,house){
      const quote=offer,wallet=root.BoxCrystals;
      stopWatching?.();stopWatching=null;
      panel.classList.add('farm-perch-review');
      const title=make('h3','','提前开启第 '+quote.slot+' 个蝶位');
      const card=make('section','farm-perch-card');
      card.append(icon('swallowtail'),title,make('p','','农场升到 '+quote.level+' 级可免费开放'),
        make('b','','现在开启 · '+quote.price+' 盒晶'),make('p','',catalog.envoySlots===2?'仅此常规蝶位永久有效，密使临时位另计。召唤另用魔法水晶。':'永久有效，仅开启这一格。召唤蝴蝶另用魔法水晶。'));
      const balance=make('p','farm-perch-wallet'),actions=make('div','farm-perch-actions');
      const cancel=actionButton(panel,'返回蝶位','返 回',()=>{dismissOffer();ui.paint();});
      const read=actionButton(panel,'重新读取盒晶','刷新余额',()=>wallet?.refresh?.().catch(()=>{}));
      const stillOpen=()=>offer===quote&&ui.current(panel)&&ui.own();
      const confirm=actionButton(panel,'确认提前开启第 '+quote.slot+' 个蝶位','确认开启',async()=>{
        if(!stillOpen()||payment||!paint())return;
        const requestId=quote.requestId,scope=wallet.capture(),release=wallet.reserveOperation?.(requestId,scope);
        if(!release){ui.message('请先刷新盒晶余额',true);return;}
        const tx=payment={quote,scope,wallet};
        try{
          const ok=await act('openButterflySlot',{requestId,slot:quote.slot,unitPrice:quote.price,currency:'crystals'});
          if(!ok&&offer===quote)wallet.refresh().catch(()=>{});
        }finally{
          if(payment===tx)payment=null;
          release();
        }
      });
      function paint(){
        if(!stillOpen())return false;
        const status=wallet?.state,amount=status?.canTrade?status.boxCrystals?.balance:null;
        const changed=perches(house,ui.farm.level,ui.time())?.regular!==quote.slot-1||house.price!==quote.price;
        const known=Number.isSafeInteger(amount)&&amount>=0;
        const loading=status?.pending||status?.status==='loading';
        balance.textContent=changed?'蝶位已有变化，请返回查看':ui.busy?'正在核对开启结果…':
          known?'我的盒晶 · '+amount+(amount<quote.price?'　余额不足':'　开启后剩余 '+(amount-quote.price)):
          loading?'正在读取盒晶…':'余额暂未确认，请刷新';
        confirm.disabled=ui.busy||changed||!known||amount<quote.price;
        read.disabled=ui.busy||changed||!wallet||!!loading;
        cancel.disabled=ui.busy;panel.querySelector('.farm-close').disabled=ui.busy;
        return !confirm.disabled;
      }
      actions.append(cancel,read,confirm);panel.append(card,balance,actions,
        make('small','','本地规则 · 等级和提前开启的费用为复原值。'));
      paint();stopWatching=wallet?.subscribe?.(paint);
      if(!ui.busy&&!wallet?.state?.canTrade&&!wallet?.state?.pending&&wallet?.state?.status!=='loading')
        wallet?.refresh?.().catch(()=>{});
    }
    function verifiedSlot(result,body){
      const q=payment?.quote,r=result.slotUnlock,w=r?.walletReceipt,account=result.boxCrystals;
      const whole=n=>Number.isSafeInteger(n)&&n>=0;
      if(!q||!result.receiptId||typeof result.replayed!=='boolean'||result.requestId!==q.requestId||
          q.requestId!==body.requestId||q.slot!==body.slot||q.price!==body.unitPrice||r?.slot!==q.slot||
          r.level!==q.level||r.price!==q.price||r.currency!=='crystals'||w?.itemId!=='farm-perch:'+q.slot||
          w.requestId!==q.requestId||w.kind!=='shopPurchase'||w.currency!=='crystals'||w.crystalsSpent!==q.price||
          !whole(w.balanceBefore)||!whole(w.balanceAfter)||w.balanceBefore-w.balanceAfter!==q.price||
          !whole(w.walletRevision)||!whole(account?.revision)||account.revision<w.walletRevision||
          !whole(account.balance)||(account.revision===w.walletRevision&&account.balance!==w.balanceAfter)||
          !(result.farm?.pollen?.house?.fastSlot>=q.slot)||!(perches(result.farm.pollen.house,result.farm.level,result.serverTime)?.regular>=q.slot))return false;
      if(!payment.wallet.accept({boxCrystals:account},payment.scope))return false;
      if(offer===q)dismissOffer();return true;
    }
    // 2012 常规等级位与 2013 攻略的末两格叠加是本机安排。永久序号不包含临时位。
    function perches(house,level,now){
      if(!Array.isArray(house?.levels)||house.levels.length!==4)return null;
      const {levels,capacity,fastSlot,regularCapacity,envoySlots,envoyUntil}=house;
      const extra=regularCapacity!==undefined||envoySlots!==undefined||envoyUntil!==undefined;
      const regular=extra?regularCapacity:capacity;
      if(!Number.isInteger(regular)||regular<1||regular>levels.length||
         !Number.isInteger(fastSlot)||fastSlot<1||fastSlot>regular||
         level!=null&&regular!==Math.max(fastSlot,levels.filter(n=>level>=n).length))return null;
      if(extra&&(envoySlots!==2||capacity!==regular+2||!Number.isSafeInteger(envoyUntil)||
         envoyUntil<=0||envoyUntil>=Date.UTC(10000,0,1)))return null;
      const active=extra&&now<envoyUntil;
      return {regular,active,limit:regular+(active?2:0),shown:extra||catalog?.envoySlots===2,until:envoyUntil};
    }
    function envoyRow(panel,left,slots,items,space){
      slots.classList.add('farm-roost-pair');
      const {regular,active,limit,until}=space;
      for(let i=0;i<2;i++){
        const row=active&&items[regular+i],kind=row&&species(row.kind??'pearl');
        const caption=row?kind?.name||'蝴蝶':active?'空位':'未启用';
        const cell=buttonIn(panel,'farm-envoy-perch','密使临时位 '+(i+1)+'，'+caption,()=>{
          if(row){rememberOwned(row.id);ui.paint();}
        });
        cell.disabled=ui.busy||!row;
        cell.dataset.state=row?'occupied':active?'open':'inactive';
        if(row)cell.setAttribute('aria-pressed',String(row.id===ownedId));
        markChoice(cell,kind);
        cell.append(make('small','','密使 '+(i+1)),row?icon(kind?.id):make('i','',active?'＋':'◇'),make('b','',caption));
        slots.append(cell);
      }
      const note=make('div','farm-envoy-note');
      if(active){
        note.dataset.until=String(until);
        const end=new Date(until+28800000).toISOString().slice(0,19).replace('T',' ');
        note.append(make('p','','本机临时位 · 北京时间 '+end+' 到期'));
      }else note.append(make('p','','本机重温 · 密使体验期间临时多 2 格'));
      note.append(make('p',items.length>limit?'farm-roost-extra':'',items.length>limit?
        '超出 '+(items.length-limit)+' 只已保留，需放飞 '+(items.length-limit+1)+' 只才有空位。':'到期保留已召蝴蝶，照常放飞和收粉。'));
      left.append(note);
    }
    function roost(panel,left,house,items,space){
      const slots=make('div','farm-roost');
      for(const [i,level] of house.levels.entries()){
        const open=i<space.regular,row=open&&items[i],kind=row&&species(row.kind??'pearl');
        const caption=row?kind?.name||'蝴蝶':open?'空位':'LV '+level;
        const quick=!open&&i===space.regular&&house.price>0;
        const label='第 '+(i+1)+' 个蝶位，'+caption+(quick?'，查看提前开启':'');
        const cell=buttonIn(panel,'farm-perch',label,()=>{
          if(row){rememberOwned(row.id);ui.paint();return;}
          if(!quick||!ui.own()||payment)return;
          const requestId=ui.uuid();if(!requestId){ui.message('请重新打开农场',true);return;}
          offer={slot:i+1,level,price:house.price,requestId};ui.paint();
        });
        cell.dataset.state=row?'occupied':open?'open':'locked';
        cell.setAttribute('aria-pressed',String(!!row&&row.id===ownedId));
        cell.disabled=ui.busy||(!row&&!quick);
        markChoice(cell,kind);
        cell.append(row?icon(kind?.id):make('i','',open?'＋':''),make('b','',caption));
        if(quick){cell.classList.add('farm-perch-quick');cell.append(make('small','','提前开启'));}
        slots.append(cell);
      }
      left.append(slots);
      if(space.shown)envoyRow(panel,left,slots,items,space);
    }
    // The April 2013 guide describes the flight preview before summoning.
    // Looking at a butterfly must never select, summon or send it.
    function flightGuide(panel,right,own,rules,summon,full,original){
      const kinds=make('div','farm-flight-kinds'),card=make('div','farm-flight-preview');
      const title=make('b'),yieldText=make('span');
      const time=duration();
      card.setAttribute('role','status');card.setAttribute('aria-atomic','true');
      const buttons=new Map();
      let hover=null,focus=null,choice=species(selected)||catalog.kinds[0];

      function show(){
        const kind=hover||focus||choice;
        card.dataset.base=kind.base;
        title.textContent=(kind!==choice?'预览':own?'图鉴已选':'图鉴')+' '+kind.name+' · '+time;
        yieldText.textContent=projection(kind);
        card.replaceChildren(icon(kind.id),title,yieldText);
      }
      function mark(){
        for(const [kind,btn] of buttons)btn.setAttribute('aria-pressed',String(choice===kind));
        if(own&&!full){
          const retrying=original?.kind===choice.id;
          summon.title=(retrying?'原单重试':'召唤')+choice.name;
          summon.textContent=summon.title+' · '+(rules.butterflyCost??3)+' 水晶';
          if(original)summon.setAttribute('aria-label',summon.textContent);
        }
        show();
      }
      for(const kind of catalog.kinds){
        const btn=buttonIn(panel,'farm-flight-kind','选择'+kind.name,()=>{
          hover=focus=null;choice=kind;
          if(own)selected=kind.id;
          mark();
        });
        btn.append(icon(kind.id),make('b','',kind.name),make('small','',colour(kind.base)));
        markChoice(btn,kind);
        btn.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch'){hover=kind;show();}});
        btn.addEventListener('pointerleave',()=>{if(hover===kind){hover=null;show();}});
        btn.addEventListener('focus',()=>{hover=null;focus=kind;show();});
        btn.addEventListener('blur',()=>{if(focus===kind){focus=null;show();}});
        buttons.set(kind,btn);btn.disabled=ui.busy;kinds.append(btn);
      }
      mark();right.append(kinds);panel.append(card);
    }
    async function visitFriend(panel,link,target){
      const station=ui.server,actor=ui.actor;
      const samePlayer=()=>actor&&actor===ui.actor&&station===ui.server;
      const isCurrent=()=>samePlayer()&&ui.current(panel)&&!ui.busy&&ui.own()&&ui.friend===target&&
        ui.friends.some(f=>f.account===target);
      if(link.disabled||!isCurrent())return;
      if(!Number.isSafeInteger(station)||station<1||station>120){ui.message('请重新选择站台。',true);return;}
      link.disabled=true;link.textContent='正在拜访…';
      let problem='';
      try{
        // Keep this line. The visitor still has to press 放养 at the other farm.
        const entered=await root.BoxSocial.visit(target,'farm',{station,isCurrent,onError:text=>{problem=text;}});
        if(entered)return;
      }catch(error){problem=error.message;}
      if(!isCurrent())return;
      link.disabled=false;link.textContent='去好友农场';
      ui.message(problem||'暂时无法拜访，请重新选择好友。',true);
      ui.reloadFriends();
    }
    function flightRoute(panel,left,release,own,target){
      if(!own){left.append(release);return;}
      const social=root.BoxSocial;
      if(target ? !social?.visit : !social?.findFriends){left.append(release);return;}
      const row=make('div','farm-flight-route');
      const go=target?actionButton(panel,'拜访选中的好友农场','去好友农场',()=>visitFriend(panel,go,target)):
        actionButton(panel,'唛唛找好友','唛唛找好友',()=>{ui.close();social.findFriends();});
      go.title=target?'到了好友农场，点右上角的放养':'等好友同意后，再来蝴蝶之家选择农场';
      row.append(go,release);left.append(row);
    }
    function reviewFlight(panel,q,here,goal){
      panel.querySelector('.farm-magic-balance')?.remove();
      panel.classList.add('farm-perch-review','farm-flight-review');
      const card=make('section','farm-perch-card'),actions=make('div','farm-perch-actions');
      const kind=species(q.kind);
      card.append(icon(kind.id),make('h3','','确认放飞第 '+q.number+' 只 · '+kind.name+'？'),
        make('p','farm-flight-address','飞往 '+q.name+' 的农场（'+q.target+'）'),
        make('b','',duration()+' · '+projection(kind)),
        make('p','','好友可以让蝶减速，采粉时间不变。请回自家蝴蝶之家手动收粉。'));
      if(goal)card.append(make('p','farm-flight-compare',goal.name+' · '+goalHint(goal,kind)));
      if(q.window){
        const notice=make('div','farm-flight-deadline');
        showForecast(notice,q.window);card.append(notice);
      }
      const cancel=actionButton(panel,'取消放飞','返回选蝶',()=>{launch=null;ui.paint();});
      const yes=actionButton(panel,'确认放飞','确认放飞'+kind.name,()=>{
        if(launch!==q||!here())return;
        if(q.window&&q.initial!==forecast(q.window)[0]){
          launch=null;ui.paint();
          ui.message('赛段或返程时间有变化，尚未放飞。请重新核对。',true);return;
        }
        launch=null;
        act('butterfly',{owner:q.target,butterflyId:q.id});
      });
      actions.append(cancel,yes);
      panel.append(card,make('p','farm-perch-wallet','本机采粉数值 · 每次放飞用掉自己的 1 只蝴蝶'),actions);
    }
    // 第 2 集录像价签只在自己的蝴蝶之家手动打开。保留原 3 水晶选法。
    let reel=null,loadingReel=null,reelAttempt=0;
    const reelKey=actor=>'farm:price-card:v1:'+actor;
    function reelButton(panel,heading){
      if(!ui.own()||!ui.farm?.pollen?.videoHouse)return;
      let pending=reel?.pending(ui.actor);
      try{pending ||= !!root.sessionStorage?.getItem(reelKey(ui.actor));}catch{}
      const button=buttonIn(panel,'farm-film-enter','打开录像价签',async()=>{
        if(loadingReel||reel?.visible||!ui.own())return;
        const origin=loadingReel={actor:ui.actor,server:ui.server,epoch:root.BoxOnline?.sceneEpoch};
        const here=()=>loadingReel===origin&&!ui.busy&&ui.own()&&
          (ui.current(panel)||ui.modal?.querySelector('.farm-film-enter'))&&
          origin.actor===ui.actor&&origin.server===ui.server&&origin.epoch===root.BoxOnline?.sceneEpoch;
        button.disabled=true;
        try{
          const path='./canvas/butterfly-video/house.mjs?v=video-770';
          const {createHouse}=await import(reelAttempt?path+'&attempt='+reelAttempt:path);
          if(!here())return;
          const api=reel??=createHouse(root,ui,{reelKey,onFarm,rememberOwned,species,colour});
          api.enter(origin);
        }catch{reelAttempt++;if(here())ui.message('录像价签没有打开，请重试。仍可用常规版召唤。',true);}
        finally{
          if(loadingReel===origin)loadingReel=null;
          const active=ui.modal?.querySelector('.farm-film-enter');
          if(!loadingReel&&active)active.disabled=ui.busy;
        }
      });
      button.textContent=pending?'录像单待核对 ›':'录像价签 ›';
      button.disabled=ui.busy||!!loadingReel;
      heading.classList.add('farm-film-launch');
      heading.append(button);
    }
    function house(panel,resources){
      if(!catalog){panel.append(make('p','farm-readonly','请刷新，重新载入蝴蝶图鉴。'));return;}
      const own=ui.own(),items=resources.butterflies||[],rules=ui.rules;
      const slots=own?ui.farm.pollen?.house:null,space=slots&&perches(slots,ui.farm.level,ui.time());
      const invalid=slots&&!space,limit=invalid?0:space?.limit??rules.maxButterflies??4;
      if(reel?.visible){
        if(own&&reel.draw(panel,resources))return;
        reel.leave();
      }
      if(own&&review){showSummon(panel,review);return;}
      if(own&&slots&&offer){reviewSlot(panel,slots);return;}
      selectionScope();
      // A vanished selection must not silently fall through to another butterfly,
      // even if another instance of the same species is still available.
      if(ownedId===undefined&&items.length)ownedId=items[0].id;
      const chosen=items.find(row=>row.id===ownedId),kind=speciesOf(chosen);
      if(!chosen&&ownedId)rememberOwned('');
      const releasesLeft=(own?ui.farm.pollen:resources)?.releasesLeft;
      const target=own?ui.friend:String(ui.farm.owner.account);
      const recipient=own?ui.friends.find(f=>f.account===target):ui.farm.owner;
      const goal=ui.goal?.();
      const here=()=>!!kind&&!!target&&!!recipient&&target!==ui.actor&&releasesLeft!==0&&
        ownedId===chosen.id&&own===ui.own()&&(own?ui.friend===target&&
          ui.friends.some(f=>f.account===target):ui.owner===target);
      if(launch){
        if(launch.owner===ui.owner&&launch.id===ownedId&&launch.target===target&&here()&&
           launch.kind===kind.id&&launch.number===items.indexOf(chosen)+1&&launch.name===recipient.name){
          const window=windowFor(own?ui.farm.pollen:resources);
          launch.window=window;launch.initial=window?forecast(window)[0]:'';
          reviewFlight(panel,launch,here,goal);return;
        }
        launch=null;ui.message('蝴蝶、好友或次数已变化，请重新核对后再放飞。',true);
      }
      panel.classList.add('farm-flight-house');
      goalBar(panel,own,chosen,goal);
      if(own&&root.BoxGame?.openPollenBoard){
        const score=ui.farm.pollen?.wings;
        const tag=buttonIn(panel,'farm-flight-wings','花粉大采集',()=>{
          ui.close();root.BoxGame.openPollenBoard();
        });
        tag.append(make('b','','花粉大采集 ›'),make('span','',score?'勇气之翼 '+score.total+' · 本周 '+score.plays+' 次':'查看第五季分榜 ›'));
        tag.disabled=ui.busy;
        tag.title='本地重温 · 同一赛段放飞并收取，每份花粉记 1 个勇气之翼';
        panel.append(tag);
      }
      const columns=make('div','farm-flight-cols'),left=make('section','farm-flight-actions');
      const right=make('section','farm-flight-select');

      let title=invalid?'蝶位待核对':space?.shown?'常规已开 '+space.regular+' / 4 · 密使临时位'+(space.active?' 2 格':'未启用'):
        space?'我的蝶位 · 已开 '+limit+' / '+slots.levels.length:'我的蝴蝶';
      if(!own&&Number.isSafeInteger(releasesLeft)&&releasesLeft>=0)title+=' · 今日还能放 '+releasesLeft+' 只';
      left.append(make('h3','',title));
      if(space)roost(panel,left,slots,items,space);
      if(invalid)left.append(make('p','','蝶位状态不完整，请刷新农场。已召蝴蝶仍可放飞。'));
      if(space&&!space.shown&&slots.overflow)left.append(make('p','farm-roost-extra','旧库存多出 '+slots.overflow+' 只，可从列表选择放飞。'));
      const options=items.map((row,i)=>{
        const k=speciesOf(row);
        return [row.id,(i+1)+' · '+(k?.name||'蝴蝶')+(matchesGoal(k,goal)?' ✓':'')];
      });
      if(!chosen&&items.length)options.unshift(['','请先选蝶']);
      const pick=make('div','farm-flight-pick'),plan=make('span','farm-flight-plan',kind?
        duration()+' · '+projection(kind):items.length?'请选择本次要放飞的蝴蝶':'请先在自家召唤蝴蝶');
      if(kind)plan.dataset.base=kind.base;
      plan.setAttribute('role','status');
      pick.append(make('b','','待放飞'),selector(panel,'farm-butterfly-choice','选择自己的蝴蝶',options,ownedId,rememberOwned),plan);
      left.append(pick);
      if(own){
        left.append(selector(panel,'farm-friend-choice','选择已同意的好友农场',ui.friends.map(f=>[f.account,f.name+'（'+f.account+'）']),target,ui.choose));
      }else left.append(make('p','farm-butterfly-target','放飞到 '+ui.farm.owner.name+' 的农场'));
      const release=actionButton(panel,'放飞蝴蝶到好友农场','放飞'+(kind?.name||'蝴蝶'),()=>{
        if(!here()||launch)return;
        launch={owner:ui.owner,target,name:recipient.name,id:chosen.id,kind:kind.id,number:items.indexOf(chosen)+1};
        ui.paint();
      });
      release.disabled=ui.busy||!here();
      if(kind)release.setAttribute('aria-description',kind.name+' · '+plan.textContent+'，先核对再放飞');
      flightRoute(panel,left,release,own,target);columns.append(left);
      const guideTitle=make('h3','',own?'召唤图鉴 · 不改变待放飞的蝶':'蝴蝶图鉴 · 仅供查看');
      right.append(guideTitle);
      reelButton(panel,guideTitle);
      const cost=rules.butterflyCost??3,full=own&&items.length>=limit;
      const inventory=make('div','farm-butterfly-inventory');
      inventory.append(make('b','','我的蝴蝶：'+items.length));
      const order=own&&pendingSummon(),held=order&&order!==retry;
      const check=()=>checkSummon(order);
      if(order){
        inventory.classList.add('farm-summon-pending');
        inventory.append(actionButton(panel,'核对上次召唤',held?'核对'+species(order.kind).name+'原单':'核对原单',check));
      }
      const summon=actionButton(panel,'召唤一只蝴蝶',invalid?'待核对':full?'蝶位已满':'召唤 · '+cost+' 水晶',()=>{
        if(!own||full||held||!ui.own()||ui.owner!==ui.actor||order!==pendingSummon()||order&&order!==retry)return;
        if(space?.active&&ui.time()>=space.until&&items.length>=space.regular){
          ui.paint();root.BoxFarm?.refresh?.();ui.message('密使临时位已到期，请先放飞至有空位。',true);return;
        }
        const requestId=order?.kind===selected?order.requestId:ui.uuid();
        if(!orderId(requestId)){ui.message('请重新打开农场核对本次召唤',true);return;}
        const body={kind:selected,requestId};
        rememberSummon(body);
        act('summonButterfly',body);
      });
      summon.title=invalid?'请刷新农场':full?'按当前容量，再放飞 '+(items.length-limit+1)+' 只才有空位':'召唤'+species(selected).name;
      summon.disabled=ui.busy||!own||!(resources.magicCrystals>=cost)||full;
      flightGuide(panel,right,own,rules,summon,full,order);
      if(!held)inventory.append(summon);
      right.append(inventory);columns.append(right);
      panel.append(columns);
      if(own)panel.append(collection(panel,ui.farm.pollen,goal));
      else{
        const help=make('section','farm-pollen-basket');
        help.append(make('h3','','去朋友家采花粉'),make('p','','这里只能放飞自己的蝴蝶。回到自己的蝴蝶之家可以召唤和收取花粉。'));
        if(root.BoxSocial?.goHome)help.append(actionButton(panel,'回自己的蝴蝶之家','回蝴蝶之家',()=>ui.back(panel)));
        else help.append(make('p','','水晶不足？照料作物、卖出农产品都可以赚到。'));
        panel.append(help);
      }
      const odds=catalog.colours.filter(c=>c.chance).map(c=>c.name.slice(0,2)+' '+c.chance+'%').join('、');
      panel.append(make('p','farm-flight-notes','本机配色和数值 · 放飞可为作物加速。所有蝶最多额外带回 1 份多色花粉（'+odds+'）。每天早 8 点重置次数。'));
    }
    function tick(panel){
      if(reel?.visible&&panel?.classList.contains('farm-film')){reel.tick(panel);return;}
      const until=panel?.querySelector('.farm-envoy-note')?.dataset.until;
      if(until&&ui.own()&&!ui.busy&&ui.time()>=Number(until)){ui.paint();root.BoxFarm?.refresh?.();return;}
      const notice=panel?.querySelector('.farm-flight-deadline');
      if(notice&&launch?.window)showForecast(notice,launch.window);
      const window=windowFor(ui.farm?.pollen);
      if(window)for(const mark of panel?.querySelectorAll('[data-wing]')||[]){
        const row=flights().find(r=>r.id===mark.dataset.wing);
        if(row)showWing(mark,row,window);
      }
      for(const b of panel?.querySelectorAll('[data-waiting]')||[]){
        const row=flights().find(r=>r.id===b.dataset.waiting);
        if(!row||row.ready)continue;
        const wait=row.expiresAt-ui.time();b.textContent=wait<=0?'正在确认':ui.duration(wait);
      }
    }
    function star(panel){
      const f=ui.farm,s=f.starStudy,r=s.rules,ready=s.phase==='ready',idle=s.phase==='idle';
      const grass=f.produce?.[r.produceId]??0,white=f.pollen?.stock?.white??0,seeds=f.seeds?.[r.seedId]??0;
      panel.classList.add('farm-star');
      const rows=make('div','farm-star-steps');
      const left=make('section',''),right=make('section','');
      const status=idle?'待研发':ready?'已完成':'研发中';
      left.dataset.active=!ready;right.dataset.active=ready;
      left.append(make('h3','','① 研发配方 · '+status),ui.harvestArt(r.produceId),
        make('b','','收获的点子草 × '+r.produce),make('span','','魔法水晶 × '+r.crystals+' ＋ '+r.coins+' 盒币'),
        make('small','','研发时间 '+r.durationMs/60000+' 分钟'));
      right.append(make('h3','','② 兑换种子'),ui.art(r.seedId),
        make('b','','白色花粉 × '+r.pollenCost+' → 满天星 × '+r.seeds),
        make('span','','无需再次研发 · 已兑换 '+s.exchanged+' 次'),
        make('small','','仓库已有 '+seeds+' 颗种子 · 种植 LV '+ui.crop(r.seedId)?.level));
      rows.append(left,right);panel.append(rows);
      const balance='点子草 '+grass+'　魔法水晶 '+f.magicCrystals+'　盒币 '+ui.coins+'　白色花粉 '+white;
      panel.append(make('p','farm-star-stock','我的材料　'+balance));
      const actions=make('div','farm-star-actions');
      const control=(text,label,fn)=>{
        const b=buttonIn(panel,'farm-pollen-guide',label||text,fn);b.textContent=text;b.disabled=ui.busy;return b;
      };
      const back=control('种子研究所','返回种子研究所',()=>ui.study());
      const collect=control('去采粉','去采白色花粉',()=>ui.collect?ui.collect('white','star'):goCollect('white'));
      const spend=()=>{
        const requestId=ui.uuid();
        if(!requestId){ui.message('请重新打开农场核对本次培育',true);return;}
        const body={requestId,studyVersion:r.version};
        if(ready)act('exchangeStarSeeds',{...body,studyId:s.id,round:s.exchanged});
        else if(idle)act('startStarStudy',body);
      };
      actions.append(back);
      if(idle){
        const need=grass<r.produce?'请先收获点子草':f.magicCrystals<r.crystals?'魔法水晶不足':ui.coins<r.coins?'盒币不足':'';
        const b=actionButton(panel,'开始研发满天星',need||'扣除材料，开始研发',spend);
        b.disabled=ui.busy||!!need;actions.append(b);
        if(grass<r.produce)actions.append(control('点子草种子',null,()=>ui.idea(r.produceId)));
        else actions.append(collect);
      }else if(ready){
        const b=actionButton(panel,'兑换 '+r.seeds+' 颗满天星种子',
          white<r.pollenCost?'白色花粉不足':'用 '+r.pollenCost+' 份白色花粉换 '+r.seeds+' 颗种子',spend);
        b.disabled=ui.busy||white<r.pollenCost;actions.append(b,collect);
      }else actions.append(make('b','farm-star-countdown','研发中 · '+ui.duration(Math.max(0,s.readyAt-ui.time()))),collect);
      if(seeds>0)actions.append(control('去播种','去仓库播种满天星',()=>ui.seeds(r.seedId)));
      const goods=f.produce?.[r.seedId]??0;
      const delivery=control('城郊 · Panda神收购满天星　已收获 '+goods+' 份','查看城郊满天星收购',ui.starDelivery);
      delivery.classList.add('farm-star-market');
      panel.append(actions,delivery,make('small','farm-star-note','本地规则 · 研发扣料一次，兑换按次扣粉。材料用量按复原值计算。'));
    }
    function verifiedStar(action,result,body){
      const item=result.starReceipt,s=result.farm?.starStudy,r=ui.farm.starStudy?.rules;
      if(!r||!s?.id||!item||!result.receiptId||result.requestId!==body.requestId||item.action!==action||
          typeof result.replayed!=='boolean'||item.version!==body.studyVersion||r.version!==item.version||
          s.rules?.version!==r.version||s.id!==item.id)return false;
      if(action==='startStarStudy')return result.receiptId===s.id&&item.produceId===r.produceId&&
        item.produce===r.produce&&item.crystals===r.crystals&&item.coins===r.coins&&
        item.startedAt===s.startedAt&&item.readyAt===s.readyAt&&s.readyAt-s.startedAt===r.durationMs;
      return s.phase==='ready'&&s.id===body.studyId&&item.round===body.round&&item.seedId===r.seedId&&
        item.seeds===r.seeds&&item.pollen===r.pollen&&item.pollenCost===r.pollenCost&&s.exchanged>body.round&&
        Number.isSafeInteger(item.remaining)&&item.remaining>=0&&Number.isSafeInteger(item.total)&&item.total>=r.seeds&&
        (result.replayed||(s.exchanged===body.round+1&&result.farm.seeds?.[r.seedId]===item.total&&
          result.farm.pollen?.stock?.white===item.remaining));
    }
    function verified(action,result,body){
      if(action==='summonVideoButterfly')return reel?.verified(result,{action,...body})===true;
      if(action==='startStarStudy'||action==='exchangeStarSeeds')return verifiedStar(action,result,body);
      if(action==='openButterflySlot')return verifiedSlot(result,body);
      if(action==='summonButterfly'){
        const order=pendingSummon();
        if(!order||order.requestId!==body.requestId||order.kind!==body.kind||result.readOnly||
           result.profile?.account!==ui.actor||result.farm?.owner?.account!==ui.actor||
           result.profile.scene!=='farm'||result.profile.visitTeamId!=null||
           result.profile.visitOwner&&result.profile.visitOwner!==ui.actor||
           result.profile.server!=null&&result.profile.server!==ui.server)return false;
        const v=result.butterfly;
        const here=result.farm?.butterflies?.some(b=>b.id===v?.id&&b.kind===body.kind);
        if(!result.receiptId||!v?.id||v.kind!==body.kind||result.requestId!==body.requestId||
           typeof result.replayed!=='boolean'||result.cost!==(ui.rules.butterflyCost??3)||(!result.replayed&&!here))return false;
        const f=result.farm,house=f?.pollen?.house;
        if(house){
          const space=perches(house,f.level,result.serverTime);
          // An old valid summon can be checked after the temporary spaces expire.
          if(!space||!result.replayed&&f.butterflies.length>space.limit)return false;
        }
        rememberSummon(null);
        if(here&&ownedId===undefined&&!result.replayed)ownedId=v.id;
      }
      if(action==='collectPollen'){
        const h=result.pollenHarvest,ledger=result.farm?.pollen;
        if(h?.sports!==undefined){
          const s=h.sports,w=ledger?.wings;
          if(!s||s.itemId!=='60015'||s.kind!=='pollen'||s.source!=='pollen:'+body.butterflyId||
             !Number.isSafeInteger(s.week)||!Number.isSafeInteger(s.plays)||s.plays<1||
             !Number.isSafeInteger(s.amount)||s.amount!==Object.values(h.gains??{}).reduce((a,b)=>a+b,0)||
             !Number.isSafeInteger(s.total)||s.total<s.amount||
             (!result.replayed&&(s.week!==w?.week||s.total!==w.total||s.plays!==w.plays)))return false;
        }
        if(!result.receiptId||!h||h.id!==body.butterflyId||!species(h.kind)||!Array.isArray(ledger?.flights)||
           ledger.flights.some(f=>f.id===body.butterflyId)||typeof result.replayed!=='boolean'||
           !h.gains?.[species(h.kind).base]||!Object.entries(h.gains).every(([k,n])=>catalog.colours.some(c=>c.id===k)&&
             Number.isSafeInteger(n)&&n>0&&(result.replayed||ledger.stock?.[k]>=n)))return false;
      }
      if(action==='slowButterfly'){
        const r=result.slowed;
        if(!result.receiptId||r?.id!==body.butterflyId||!r.reduced||r.xp!==catalog?.driveXp||
            !Number.isSafeInteger(r.before)||r.before<0||r.after!==r.before+r.xp||result.farm?.xp!==r.after||
            !result.farm?.visitors?.some(v=>v.id===r.id&&v.kind===r.kind&&v.reduced))return false;
      }
      return true;
    }
    function goCollect(id){
      const first=catalog?.kinds.find(k=>k.base===id);
      if(first&&species(selected)?.base!==id)selected=first.id;
      ui.open();
    }
    return {load,features,confirm,house,tick,star,verified,colour,goCollect,dismissOffer,reset(){dismissOffer();selectionScope();flightPage=0;selected='pearl';slowId='';}};
  };
})(window);
