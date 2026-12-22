/* The house and the live farm use the same visitor ids. No client-side
 * flowers, stock changes or free harvests from elapsed browser time. */
(function(root){
  'use strict';
  if(root.createFarmPollen)return;
  root.createFarmPollen=function(ui){
    const {make,button,act}=ui;
    let catalog=null,selected='pearl',ownedId='',slowId='',flightPage=0;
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
      return button(css,label,()=>{
        if(!ui.busy&&ui.current(panel))click();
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
        make('p','','让它减速后，普通花粉从 '+catalog.normal+' 份减为 '+catalog.reduced+' 份。'),
        make('p','','驱赶可得 '+catalog.driveXp+' 农场经验，不影响作物加速和多色花粉。'));
      const yes=actionButton(panel,'确认让'+kind.name+'减速','驱赶减速',()=>act('slowButterfly',{butterflyId:v.id}));
      panel.append(actionButton(panel,'让它继续采粉','让它继续',ui.close),yes);
    }
    function selector(panel,cls,label,items,value,onChange){
      const box=make('select',cls);box.setAttribute('aria-label',label);
      for(const [id,title] of items){
        const option=make('option','',title);option.value=id;option.selected=id===value;box.append(option);
      }
      if(!items.length)box.append(make('option','',cls==='farm-friend-choice'?'请在唛唛里添加好友':'请先在自己农场召唤'));
      else box.value=value;
      box.disabled=ui.busy||!items.length;
      box.addEventListener('change',()=>{
        if(!ui.current(panel)||box.disabled||!items.some(([id])=>id===box.value))return;
        onChange(box.value);ui.paint();
      });return box;
    }
    function collection(panel,ledger){
      const box=make('section','farm-pollen-basket');
      const heading=make('h3','','我的花粉');
      if(ui.recipes.some(row=>row.pollen))heading.append(make('small','',' · 点击花粉查看培育配方'));
      box.append(heading);
      const stock=make('div','farm-pollen-stock');
      for(const c of catalog.colours){
        const recipe=ui.recipes.find(row=>row.pollen===c.id);
        const title=recipe?'用'+c.name+'培育'+ui.crop(recipe.resultId)?.name:c.name;
        const cell=recipe?buttonIn(panel,'farm-pollen-recipe',title,()=>ui.study(recipe.id)):make('div','');
        cell.dataset.pollen=c.id;cell.disabled=ui.busy;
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
      box.append(head);
      const show=rows.slice(flightPage*size,(flightPage+1)*size);
      if(!show.length)box.append(make('p','farm-flight-empty','还没有蝴蝶在外采粉。放飞后再来这里收取吧！'));
      show.forEach((v,i)=>{
        const item=make('div','farm-flight-row'),kind=species(v.kind);
        item.append(icon(v.kind),make('b','',kind?.name||'蝴蝶'),make('span','',v.reduced?'已减速':''));
        const take=actionButton(panel,'收取第 '+(flightPage*size+i+1)+' 只'+(kind?.name||'蝴蝶')+'的花粉',v.ready?'收花粉':ui.duration(v.expiresAt-ui.time()),
          ()=>{if(v.ready)act('collectPollen',{butterflyId:v.id});});
        if(!v.ready){take.dataset.waiting=v.id;take.disabled=true;}
        item.append(take);box.append(item);
      });
      if(ledger?.more)box.append(make('p','farm-flight-more','收取后会显示下一批记录。'));
      return box;
    }
    function house(panel,resources){
      if(!catalog){panel.append(make('p','farm-readonly','请刷新，重新载入蝴蝶图鉴。'));return;}
      const own=ui.own(),items=resources.butterflies||[],rules=ui.rules;
      panel.classList.add('farm-flight-house');
      const columns=make('div','farm-flight-cols'),left=make('section','farm-flight-actions');
      left.append(make('h3','',own?'选一只蝴蝶':'我的蝴蝶'));
      const kinds=make('div','farm-flight-kinds');
      for(const kind of catalog.kinds){
        const btn=buttonIn(panel,'farm-flight-kind','选择'+kind.name,()=>{selected=kind.id;ui.paint();});
        btn.append(icon(kind.id),make('b','',kind.name),make('small','',colour(kind.base)));
        btn.setAttribute('aria-pressed',String(selected===kind.id));
        btn.disabled=ui.busy||!own;kinds.append(btn);
      }
      left.append(kinds);
      const cost=rules.butterflyCost??3;
      const inventory=make('div','farm-butterfly-inventory');
      inventory.append(make('b','','我的蝴蝶：'+items.length));
      const summon=actionButton(panel,'召唤一只蝴蝶','召唤 · '+cost+' 水晶',()=>{if(own)act('summonButterfly',{kind:selected});});
      summon.title='召唤'+species(selected).name;
      summon.disabled=ui.busy||!own||!(resources.magicCrystals>=cost)||items.length>=(rules.maxButterflies??20);
      inventory.append(summon);left.append(inventory);
      if(!items.some(row=>row.id===ownedId))ownedId=items[0]?.id||'';
      const chosen=items.find(row=>row.id===ownedId);
      const options=items.map((row,i)=>[row.id,(i+1)+' · '+(species(row.kind)?.name||'蝴蝶')]);
      left.append(selector(panel,'farm-butterfly-choice','选择自己的蝴蝶',options,ownedId,id=>{ownedId=id;}));
      let target=String(ui.farm.owner.account);
      if(own){
        target=ui.friend;
        left.append(selector(panel,'farm-friend-choice','选择已同意的好友农场',ui.friends.map(f=>[f.account,f.name+'（'+f.account+'）']),target,ui.choose));
      }else left.append(make('p','farm-butterfly-target','放飞到 '+ui.farm.owner.name+' 的农场'));
      const release=actionButton(panel,'放飞蝴蝶到好友农场','放飞'+(species(chosen?.kind)?.name||'蝴蝶'),()=>{
        if(chosen&&target)act('butterfly',{owner:target,butterflyId:chosen.id});
      });
      release.disabled=ui.busy||!target||!chosen||ui.farm.pollen?.releasesLeft===0;
      left.append(release);columns.append(left);
      if(own)columns.append(collection(panel,ui.farm.pollen));
      else{
        const help=make('section','farm-pollen-basket');
        help.append(make('h3','','去朋友家采花粉'),icon(chosen?.kind),make('p','','这里只能放飞自己的蝴蝶。'),
          make('p','','去自己的蝴蝶之家召唤和收取花粉。'),
          make('p','','水晶不足？照料作物、卖出农产品都可以赚到。'));
        columns.append(help);
      }
      panel.append(columns);
      const odds=catalog.colours.filter(c=>c.chance).map(c=>c.name.slice(0,2)+' '+c.chance+'%').join('、');
      panel.append(make('p','farm-flight-notes','本地规则 · 早期四种暂采白色花粉。放飞后为作物加速，'+ui.duration(rules.butterflyDurationMs).replace(/分0秒$/,'分')+' 后带回 '+catalog.normal+' 份花粉。主人点蝴蝶可减至 '+catalog.reduced+' 份。'),
        make('p','farm-flight-notes','所有蝴蝶均有机会额外带回多色花粉（'+odds+'）。每日早上 8 点刷新次数。'));
    }
    function tick(panel){
      for(const b of panel?.querySelectorAll('[data-waiting]')||[]){
        const row=flights().find(r=>r.id===b.dataset.waiting);
        if(!row||row.ready)continue;
        const wait=row.expiresAt-ui.time();b.textContent=wait<=0?'正在确认':ui.duration(wait);
      }
    }
    function verified(action,result,body){
      if(action==='summonButterfly'){
        const v=result.butterfly;
        if(!result.receiptId||!v?.id||v.kind!==body.kind||!result.farm?.butterflies?.some(b=>b.id===v.id&&b.kind===body.kind))return false;
        ownedId=v.id;
      }
      if(action==='collectPollen'){
        const h=result.pollenHarvest,ledger=result.farm?.pollen;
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
    return {load,features,confirm,house,tick,verified,colour,goCollect,reset(){flightPage=0;ownedId='';selected='pearl';slowId='';}};
  };
})(window);
