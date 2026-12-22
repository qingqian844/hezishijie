/* Local Dragon Boat Festival replay. Stock, claim days and quantities are
 * supplied by the owner view. Opening the panel never claims a gift. */
(function(root){
  'use strict';
  if(root.createFarmPrince)return;
  root.createFarmPrince=function(ui){
    const {make,button}=ui;
    function entry(area){
      const gift=ui.farm.prince;
      if(!ui.own()||!gift)return;
      const b=button('farm-scene-feature farm-prince-entry','王子的使命',()=>{
        if(ui.area()===area&&!ui.busy&&ui.own())ui.open();
      });
      b.disabled=ui.busy;b.dataset.ready=String(gift.canClaim);
      b.title=gift.canClaim?'领取糯米、斑竹种子':'王子的使命';
      b.append(make('i','farm-prince-hat'),make('span','','王子的使命'));
      if(gift.canClaim)b.append(make('b','',gift.weekend?'双倍':'领'));
      area.append(b);
    }
    let mode='seeds',selected='',confirming=false;
    function reset(next='seeds'){mode=next;selected='';confirming=false;}
    function tabs(panel,current){
      const row=make('div','farm-prince-tabs');
      const list=[['seeds','每日赠种']];
      if(ui.farm.prince.egg)list.push(['egg','交材料换精灵蛋']);
      if(ui.farm.prince.gift)list.push(['gift','酷炫大礼包']);
      for(const [id,text] of list){
        const b=button('farm-pollen-guide',text,()=>{if(current()){reset(id);ui.paint();}});
        b.setAttribute('aria-pressed',String(mode===id));b.textContent=text;b.disabled=ui.busy;row.append(b);
      }
      panel.append(row);
    }
    function stock(materials){
      const row=make('div','farm-prince-stock');
      let ready=true;
      for(const {id,quantity} of materials){
        const n=ui.farm.produce?.[id]??0,item=make('span','');
        item.dataset.ready=String(n>=quantity);if(n<quantity)ready=false;
        item.append(ui.harvestArt(id),make('b','',ui.crop(id)?.name+'　'+n+' / '+quantity));row.append(item);
      }
      return {row,ready};
    }
    function renderEgg(panel,current,g){
      const {claimed,choices,version,materials,space,needsStarter,inTray}=g;
      const pick=choices.find(c=>c.id===(claimed?.id||selected));
      const {row,ready}=stock(materials);
      const able=ready&&!needsStarter&&space&&!claimed&&version===1;
      const action=(title,run,enabled=true)=>{
        const b=button('farm-confirm',title,()=>{if(current()&&enabled)run();});
        b.textContent=title;b.disabled=ui.busy||!enabled;return b;
      };
      const visit=onReady=>{ui.close();root.BoxSocial?.goHome?.({scene:'spiritRoom',onReady});};
      const title=claimed?(inTray?'精灵蛋已放入孵化箱':'精灵已孵化取回'):'用收获的糯米和竹材，换一枚精灵蛋';
      panel.append(make('h3','farm-prince-lead',title));
      const group=make('div','farm-prince-eggs');
      for(const {id,element,name} of choices){
        const b=button('farm-prince-egg','选择'+name+'的蛋',()=>{
          if(current()&&!claimed&&!confirming){selected=id;ui.paint();}
        });
        const img=make('img','');img.alt='';
        if(['fire','water','wood','thunder'].includes(element))img.src='UI/companions/egg-'+element+'-v1.png';
        b.setAttribute('aria-pressed',String(pick?.id===id));b.disabled=!!claimed||ui.busy||confirming;
        b.append(img,make('b','',name));group.append(b);
      }
      panel.append(group);
      const actions=make('div','farm-prince-actions');
      let tip;
      if(claimed){
        tip='已兑换'+pick.name+'的蛋 · 每位小盒子限换一次';
        actions.append(inTray?action('查看孵化箱',()=>visit(()=>root.BoxCompanions?.openIncubator(true,{eggId:claimed.eggId}))):
          action('查看精灵图鉴',()=>visit(()=>root.BoxCompanions?.openAlbum(claimed.id))));
      }else{
        panel.append(row);
        if(!able)confirming=false;
        if(needsStarter){
          tip='先去精灵小屋领免费的初始蛋，再来选这份礼物吧！';
          actions.append(action('去领初始蛋',()=>visit(()=>root.BoxCompanions?.openSpirits())));
        }else if(!space){
          tip='精灵仓库已满，先到精灵小屋腾个位置吧。';
          actions.append(action('去精灵小屋',()=>visit(()=>root.BoxCompanions?.openSpirits())));
        }else if(confirming&&pick){
          const cost=materials.map(m=>ui.crop(m.id).name+' × '+m.quantity).join('、');
          tip='交出'+cost+'，换'+pick.name+'的蛋？';
          actions.append(action('再选选',()=>{confirming=false;ui.paint();}),
            action('确定兑换',()=>ui.act('princeEgg',{speciesId:pick.id,offerVersion:version,confirmed:true}),able));
        }else{
          tip=version!==1?'兑换规则已更新，请重新进入农场。':!ready?'材料还不够，领取种子后记得种植和收获哦！':
            pick?'已选'+pick.name+'的蛋，兑换后请到孵化箱开始孵化。':'选中你喜欢的精灵蛋吧！';
          actions.append(action('兑换精灵蛋',()=>{confirming=true;ui.paint();},able&&!!pick));
        }
      }
      panel.append(make('p','farm-prince-hint',tip),actions,
        make('small','farm-prince-rule','本地兑换规则 · 糯米和竹材各 2 份，四选一，每个账号限一次。'));
    }
    function verifiedEgg(result,body){
      const before=ui.farm.prince?.egg,got=result.princeEgg,next=result.farm?.prince?.egg,saved=next?.claimed;
      const same=items=>Array.isArray(items)&&items.length===before.materials.length&&
        before.materials.every(m=>items.some(i=>m.id===i.id&&m.quantity===i.quantity));
      return !!before&&!!result.receiptId&&typeof result.replayed==='boolean'&&!!got&&!!saved&&
        got.id===body.speciesId&&got.version===body.offerVersion&&got.version===before.version&&
        saved.id===got.id&&saved.version===got.version&&typeof got.eggId==='string'&&!!got.eggId&&
        saved.eggId===got.eggId&&Number.isSafeInteger(got.claimedAt)&&saved.claimedAt===got.claimedAt&&
        same(got.materials)&&same(saved.materials)&&(result.replayed||next.inTray===true);
    }
    function gift(panel,current,g){
      const {sofa,owned,claimed,space,dates,requiredDates,version,materials}=g;
      const {row,ready}=stock(materials);
      const valid=sofa?.id==='30030001'&&version===1&&requiredDates===1;
      const canSpend=valid&&ready&&dates===requiredDates&&space&&!owned&&!claimed;
      if(!canSpend)confirming=false;
      const actions=make('div','farm-prince-actions');
      function add(text,fn,enabled=true){
        const b=button('farm-confirm',text,()=>{if(current()&&enabled)fn();});
        b.textContent=text;b.disabled=ui.busy||!enabled;actions.append(b);
      }
      const card=make('div','farm-prince-coach'),picture=make('img',''),info=make('div','');
      picture.src='life/showroom/pumpkin-coach.svg';picture.alt='南瓜车沙发';
      info.append(make('b','','南瓜车沙发'),make('p','',owned?'纪念家具已在你的小家。':'把香甜的蜜枣也带给王子，换一辆能坐的南瓜车吧！'),
        make('small','','永久家具 · 每个账号限换一次'));
      card.append(picture,info);panel.append(card);
      let tip;
      if(owned||claimed){
        tip=claimed?'已兑换酷炫大礼包 · 南瓜车沙发 × 1':'你已经有这件纪念家具啦。';
        add('回小家摆放',()=>{ui.close();root.BoxHome?.princeVisit?.();},owned);
      }else{
        const label=make('span',''),date=make('img','');date.src='canvas/duanwu/date.svg';date.alt='';
        label.dataset.ready=String(dates===requiredDates);
        label.append(date,make('b','','蜜枣　'+dates+' / '+requiredDates));row.append(label);panel.append(row);
        if(!valid){
          tip='奖品有更新，请重新打开农场。';
        }else if(!dates){
          tip='找食神奶奶完成「快乐过端午」，竹篮里就会多一颗蜜枣。';
          add('去找蜜枣',()=>{ui.close();root.BoxGame?.openDuanwu?.();});
        }else if(confirming){
          tip='交出糯米 × 2、竹材 × 2、蜜枣 × 1，换南瓜车沙发？';
          add('再想想',()=>{confirming=false;ui.paint();});
          add('确定换沙发',()=>ui.act('princeGift',{offerVersion:version,confirmed:true}),canSpend);
        }else{
          tip=!space?'家具仓库已满，先去腾出一个空位吧。':!ready?'还缺农场收成，记得播种糯米和斑竹。':'材料都齐了，王子的礼物等着你！';
          add('兑换酷炫大礼包',()=>{confirming=true;ui.paint();},canSpend);
          if(!ready)add('去领种子',()=>{reset();ui.paint();});
        }
      }
      panel.append(make('p','farm-prince-hint',tip),actions,
        make('small','farm-prince-rule','本地复原 · 礼包内容、材料用量和家具造型按活动文字补足。'));
    }
    function verifiedGift(result,body){
      const before=ui.farm.prince?.gift,got=result.princeGift,next=result.farm?.prince?.gift,saved=next?.claimed;
      const valid=items=>Array.isArray(items)&&items.length===before.materials.length&&
        before.materials.every(m=>items.some(i=>i.id===m.id&&i.quantity===m.quantity));
      return !!result.receiptId&&typeof result.replayed==='boolean'&&!!before&&!!saved&&!!got&&
        got.id==='30030001'&&got.id===saved.id&&got.id===before.sofa?.id&&next.sofa?.id===got.id&&
        saved.version===got.version&&got.version===body.offerVersion&&got.version===before.version&&
        saved.claimedAt===got.claimedAt&&Number.isSafeInteger(got.claimedAt)&&next.owned===true&&
        next.dates===0&&got.dates===before.requiredDates&&got.dates===1&&saved.dates===1&&
        result.profile?.summerStories?.duanwu?.dates===0&&valid(got.materials)&&valid(saved.materials)&&
        result.profile.inventory?.furniture?.filter(i=>i?.[0]===got.id).length===1;
    }
    function render(panel){
      const farm=ui.farm,g=farm.prince;
      if(!ui.own()||!g)return;
      const current=()=>ui.current(panel)&&ui.own()&&!ui.busy;
      panel.classList.add('farm-prince-dialog');
      if(g.egg||g.gift){
        tabs(panel,current);
        if(mode==='gift'&&g.gift){gift(panel,current,g.gift);return;}
        if(mode==='egg'){renderEgg(panel,current,g.egg);return;}
      }
      const intro=make('div','farm-prince-intro');
      const story=make('div','');
      story.append(make('b','','酷酷王子的端午礼'),
        make('p','','我想把美味的粽子带回美食王国。一起种糯米和斑竹，帮我准备材料吧！'));
      intro.append(make('i','farm-prince-hat'),story);panel.append(intro);
      const head=make('p','farm-prince-today',g.weekend?'周末双倍 · 每种 '+g.quantity+' 颗':'今日赠送 · 每种 '+g.quantity+' 颗');
      head.append(make('span','','已领 '+g.count+' / '+g.limit+' 天'));
      const items=make('div','farm-prince-gifts');
      for(const {id,quantity} of g.items){
        const seed=ui.seed(id),product=ui.crop(id),n=farm.seeds?.[id]??0;
        if(!seed||!product)continue;
        const item=make('section',''),label=make('div','');
        label.append(make('b','',seed.name+'种子 × '+quantity),make('small','','仓库 '+n+' 颗 · 种植 LV '+seed.level),
          make('small','','收获物　'+product.name));
        const open=button('farm-pollen-guide','去仓库播种'+seed.name,()=>{if(current())ui.bag(id);});
        open.textContent='去仓库';open.disabled=ui.busy||!n;
        label.append(open);item.append(ui.art(seed),label);items.append(item);
      }
      panel.append(head,items);
      const get=button('farm-confirm','领取今日端午种子',()=>{
        if(!current()||!g.canClaim)return;
        if(ui.time()>=g.nextAt||ui.farm.prince.day!==g.day){ui.refresh();return;}
        ui.act('princeSeeds',{day:g.day});
      });
      get.textContent=g.count>=g.limit?'种子已领完':g.claimed?'今天已领取':g.weekend?'领取双倍种子':'免费领种子';
      get.disabled=ui.busy||!g.canClaim;
      panel.append(get,make('p','farm-prince-rule','2012 年 6 月 21 日至 7 月 4 日活动重温 · 每天一次，周末翻倍'),
        make('small','farm-prince-rule','本地规则 · 按北京时间零点换日，可领 14 天，无需连续。'));
    }
    function verified(result,body){
      const g=ui.farm.prince,r=result.seedGift,next=result.farm?.prince;
      return !!result.receiptId&&typeof result.replayed==='boolean'&&r?.day===body.day&&r.day===g.day&&
        r.weekend===g.weekend&&next?.day===g.day&&next.claimed===true&&!next.canClaim&&
        next.count===r.number&&r.number===g.count+1&&Array.isArray(r.items)&&r.items.length===g.items.length&&
        g.items.every(({id,quantity})=>r.items.some(row=>row.id===id&&row.quantity===quantity)&&
          (result.replayed||result.farm.seeds?.[id]>=quantity));
    }
    return {entry,render,verified,verifiedEgg,verifiedGift,reset};
  };
})(window);
