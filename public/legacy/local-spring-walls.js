// The three backgrounds are recommended with the mushroom living room
// in the 2013-04-01 guide. A preview has no write access to the home.
(function(root){
  'use strict';
  const collection=[
    ['30010093','活力森林','/legacy/life/spring/grove.svg','苔藓铺成地毯，树梢漏下一束束阳光。'],
    ['30010012','欢乐草莓园','/legacy/life/spring/berry.svg','草莓垂在窗前，门边开着雪白的小花。'],
    ['local-spring','春意浓浓','/legacy/UI/music-week/spring.svg','用浅绿的地板，衬出蘑菇伞的鲜艳颜色。']
  ];
  function options(rows){
    return collection.map(([id,name,image,detail])=>{
      const item=rows.find(t=>t.id===id&&t.kind==='theme'&&t.name===name&&t.image===image&&
        t.sceneImage===image&&t.currency==='coins'&&t.price===1000&&t.durationDays===30);
      return item&&{item,detail};
    }).filter(Boolean);
  }
  function shop({panel,themes,make,control,valid,rooms,enter}){
    if(options(themes).length!==3)return;
    const note=make('span','home-spring-intro','把三款春日背景搭在蘑菇客厅里，看看你最喜欢哪一间。');
    const button=control('home-spring-poster','',async()=>{
      if(!button.isConnected||!valid()||button.disabled)return;
      const introduction=note.textContent;
      button.disabled=true;note.textContent='正在找蘑菇客厅…';
      let list;
      try{list=await rooms();}catch{list=null;}
      if(!button.isConnected)return;
      button.disabled=false;
      if(!valid()){note.textContent=introduction;return;}
      const room=list?.find(row=>row.id==='32000009'&&row.name==='蘑菇客厅');
      if(!room){note.textContent='样板房目录未就绪，请点这里重试。';return;}
      enter(room);
    });
    button.setAttribute('aria-label','去蘑菇客厅试搭');
    button.append(make('b','','蘑菇客厅'),note,make('strong','','试搭春日背景 ›'));
    panel.append(button);
  }
  function tour({view,bar,room,themes,make,control,roomStage,modelShop,back,valid}){
    const choices=options(themes);
    if(room.id!=='32000009'||choices.length!==3)return;
    const open=control('home-tour-link home-spring-start','试搭春日背景',()=>{
      if(!valid()||!open.isConnected||open.disabled)return;
      const title=make('div','home-tour-title'),top=make('div','home-tour-bar');
      const frame=make('div','home-tour-view'),side=make('div','home-tour-info home-spring-card');
      const strip=make('div','home-spring-swatches'),note=make('div','home-spring-explain','只在这里看效果，不会扣盒币或改变小家。');
      const active=()=>valid()&&frame.isConnected;
      const leave=control('home-tour-link','返回蘑菇客厅',()=>{
        if(!active())return;
        back();view.querySelector('.home-spring-start')?.focus({preventScroll:true});
      });
      title.append(make('strong','','蘑菇客厅'),make('span','','春日背景试搭'));
      top.append(title,leave);
      let selected=0;
      const pickers=choices.map(({item},n)=>{
        const button=control('home-spring-chip','',()=>{if(active())show(n);});
        button.setAttribute('aria-label','试搭'+item.name);
        const image=make('img','');image.src=item.image;image.alt='';
        button.append(image,make('span','',item.name));
        strip.append(button);return button;
      });
      function show(index){
        selected=index;
        const {item,detail}=choices[index];
        const stage=roomStage({...room,wall:item.id},false);
        stage.setAttribute('aria-hidden','true');
        frame.replaceChildren(stage);
        pickers.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
        const shop=control('home-tour-cta','在家居店查看',()=>{
          if(active()&&shop.isConnected&&selected===index)modelShop(item);
        });
        const source=item.source?.priceRecovered===true?'价格和期限见当年录像':'价格和有效期为本机暂定';
        side.replaceChildren(make('span','home-spring-no','春日搭配　'+(index+1)+' / 3'),
          make('h3','',item.name),make('p','',detail),
          make('b','','墙面　'+item.price+' 盒币'),make('p','','有效期 '+item.durationDays+' 天'),
          shop,make('small','',source),make('small','','背景画面为本机补绘'));
      }
      side.setAttribute('aria-live','polite');
      view.replaceChildren(top,frame,side,strip,note);
      show(0);pickers[0].focus({preventScroll:true});
    });
    bar.append(open);
  }
  root.BoxSpringWalls={shop,tour};
})(window);
