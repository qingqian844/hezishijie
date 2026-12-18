(function(root){
  'use strict';
  const offers=[
    ['12139','蜂蜜','../../life/yard/honey.svg',1,'罐','honey'],
    ['12108','果实','../../life/yard/fruit.svg',2,'颗','fruit']
  ];
  const gifts=[
    ['16010','照相机','../../UI/item/magic-camera.svg'],
    ['spotlight','聚光灯','../../UI/item/spotlight.svg'],
    ['bubblegum','泡泡糖','../../UI/item/bubblegum.svg'],
    ['16054','小花灯','../../UI/item/magic-lantern.svg']
  ];
  let page=location.hash==='#exchange'?'exchange':location.hash==='#open'?'open':'intro';
  const positive=i=>Number.isSafeInteger(i)&&i>0&&i<=1000000;
  const count=(items,id)=>items.reduce((n,row)=>n+(Array.isArray(row)&&String(row[1])===id?
    row[3]===undefined?1:positive(row[3])?row[3]:0:0),0);
  function verify({profile,hive:h,receipt:r,replayed},b,same){
    if(!same(h)||typeof h.ticket!=='string'||!/^[a-f0-9]{32}$/.test(h.ticket))return false;
    for(const [field,id] of [['cards','16029'],['honey','12139'],['fruit','12108']]){
      if(h[field]!==count(profile.inventory.items,id))return false;
    }
    if(!b)return !r;
    if(r.item!==b.item||r.ticket!==b.ticket||r.changed!==true||r.scene!==h.scene||
        r.server!==h.server||typeof replayed!=='boolean')return false;
    return b.action==='exchange'?offers.some(row=>row[0]===b.item&&row[3]===r.spent):
      b.action==='open'&&r.spent===1&&gifts.some(row=>row[0]===r.item);
  }
  function draw({$,source:{hive:h,receipt:r,replayed},body,list,nav,note,button,el,go,check}){
    function art(path,name){
      const img=el('img');img.src=path;img.alt=name;return img;
    }
    const action=(label,to,disabled=false)=>button(nav,label,()=>show(to),'',disabled);
    function show(next){
      page=next;list.replaceChildren();nav.replaceChildren();
      list.className=next==='exchange'?'cost':next;
      const stock='蜂蜜 '+h.honey+' 罐　·　果实 '+h.fruit+' 颗　·　蜂王卡 '+h.cards+' 张';
      $('title').textContent=({intro:'蜂王的求助',exchange:'兑换蜂王卡',open:'挑一件小礼物',success:'蜂王的回礼'})[next];
      if(next==='intro'){
        const speech=el('article');
        speech.append(el('strong','小盒子，能来帮帮我的蜜蜂们吗？'),
          el('p','和好友交换礼物盒，在自家院子里种下幸福种子，果丁丁就会开花。'),
          el('p','戴小蜜蜂帽去朋友家给花授粉，你会得到蜂蜜，朋友可以摘果实。'),
          el('p','带来一罐蜂蜜，或两颗果实，就能换一张蜂王卡！'));
        list.append(art('queen.svg','蜂王'),speech);
        button(nav,'回我的小家',()=>go('home','beeKing'),'quiet');
        note(stock);
      }else if(next==='exchange'){
        for(const [id,name,src,n,unit,key] of offers){
          const box=el('figure'),cost=n+' '+unit+name;
          box.append(el('b',name+' × '+h[key]),art(src,name));
          button(box,'用 '+cost,()=>check('用 '+cost+' 兑换 1 张蜂王卡？',
            {action:'exchange',ticket:h.ticket,item:id},'只扣你的材料。开卡时再选择礼物。'),'',h[key]<n);
          list.append(box);
        }
        note(stock+'\n每次任选一种材料。院子里还没摘下的果实不能直接用。');
      }else if(next==='open'){
        for(const [id,name,src] of gifts){
          const box=el('figure');
          box.append(el('b',name),art(src,name));
          button(box,'选'+name,()=>check('打开 1 张蜂王卡，领取 1 个'+name+'？',
            {action:'open',ticket:h.ticket,item:id},'确认后扣 1 张卡，礼物放进道具背包。'),'',!h.cards);
          list.append(box);
        }
        note(stock+'\n'+(h.cards?'每张卡选一件，确认后才能带走。':'先去兑换一张卡吧。'));
      }else{
        const swap=r.action==='exchange',gift=swap?['16029','蜂王卡','../../UI/item/16029.svg']:gifts.find(v=>v[0]===r.item);
        const card=el('div');
        card.append(art(gift[2],gift[1]),el('strong',gift[1]+' × 1'));
        list.append(art('queen.svg','蜂王'),card);
        note((replayed?'这张收据已确认，没有重复扣除。':swap?'兑换成功！':'礼物已放入道具背包：'+gift[1]+'。')+'\n'+stock);
      }
      if(next!=='intro')button(nav,'蜂王的求助',()=>show('intro'),'quiet');
      if(next!=='exchange')action('兑换蜂王卡','exchange');
      if(next!=='open')action('打开蜂王卡','open',!h.cards);
      button(nav,'离开蜂巢',()=>go(),'quiet');
    }
    show(body?'success':page==='success'?'intro':page);
  }
  root.BoxCounter({path:'/api/bee-king',verify,draw});
})(window);
