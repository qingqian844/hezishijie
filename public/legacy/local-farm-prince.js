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
    function render(panel){
      const farm=ui.farm,g=farm.prince;
      if(!ui.own()||!g)return;
      const current=()=>ui.current(panel)&&ui.own()&&!ui.busy;
      panel.classList.add('farm-prince-dialog');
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
    return {entry,render,verified};
  };
})(window);
