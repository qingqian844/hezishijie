(function(root){
  'use strict';
  const collection=[
    ['14109','甜心沙发','loveseat'],
    ['14128','甜心小椅','sweet-chair'],
    ['14139','甜心餐桌','sweet-dining'],
    ['14108','甜心书柜','pink-library'],
    ['14133','甜心电话','rose-phone'],
    ['14136','甜心屏风','sweet-screen'],
    ['14121','甜心小床','canopy']
  ];
  const vanity=['14138','甜心梳妆台','sweet-vanity'];
  const calendar=t=>new Date(t+28800000).toISOString().slice(0,10);
  const time=v=>Number.isSafeInteger(v)&&v>=0&&v<253402272000000;
  const token=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
  const annual=d=>/^\d{4}-10-1[1-7]$/.test(d);
  function verify({profile:p,serverTime:t,sweet:s,receipt:r,replayed},body){
    if(!s||!time(t)||s.localContents!==true||s.day!==calendar(t)||s.annual!==annual(s.day)||p.scene!=='1'||
       p.visitOwner||p.visitTeamId||!Array.isArray(p.inventory.furniture)||!Array.isArray(s.items)||
       s.items.length!==7||s.trialUntil!==null&&(!time(s.trialUntil)||s.trialUntil<=t))return false;
    const {items,box,day}=s;
    function valid(x,[id,name,key]){
      return x?.id===id&&x.name===name&&x.image==='/legacy/life/showroom/'+key+'.svg'&&
        x.owned===p.inventory.furniture.filter(row=>row?.[0]===id).length&&
        (x.received===null||typeof x.received==='string'&&/^\d{4}-\d\d-\d\d$/.test(x.received)&&x.received<=day);
    }
    if(!collection.every((row,i)=>valid(items[i],row)&&(!annual(items[i].received)||Number(items[i].received.slice(-2))===11+i))||
       !valid(box,vanity)||box.prop?.id!=='princessWand'||box.prop.name!=='公主魔法棒'||box.prop.quantity!==1)return false;
    const wands=p.inventory.items.reduce((n,row)=>row?.[1]==='princessWand'?n+(row[3]??1):n,0);
    if(!Number.isSafeInteger(wands)||wands<0||box.prop.owned!==wands)return false;
    const got=items.map(x=>x.received).filter(Boolean);
    if(new Set(got).size!==got.length)return false;
    const today=s.annual?items[Number(day.slice(-2))-11]:items.find(x=>x.received===day)||items.find(x=>!x.received);
    const can=!!today&&!today.received&&!got.includes(day);
    if(s.today!==(today?.id??null)||s.canClaim!==can||!(can?token(s.ticket):s.ticket===null)||
       !(s.trialUntil&&!box.received?token(s.boxTicket):s.boxTicket===null))return false;
    if(!body)return !r&&replayed===undefined;
    const extra=body.action==='box',item=extra?box:items.find(x=>x.id===body.item);
    if(!r||typeof r.id!=='string'||!r.id||!item||r.item!==body.item||r.item!==item.id||r.quantity!==1||
       typeof replayed!=='boolean'||!token(r.ticket)||r.ticket!==body.ticket||!time(r.at)||r.at>t||
       calendar(r.at)!==r.day||r.day!==body.day||item.received!==r.day||!Number.isSafeInteger(r.owned)||r.owned<1||
       !replayed&&(r.at!==t||r.owned!==item.owned))return false;
    return extra?time(r.trialUntil)&&r.trialUntil>r.at&&r.prop?.id===box.prop.id&&r.prop.quantity===1&&
      Number.isSafeInteger(r.prop.owned)&&r.prop.owned>0&&(replayed||r.prop.owned===wands&&s.trialUntil===r.trialUntil):
      r.prop===undefined&&r.trialUntil===undefined;
  }
  function draw({$,source,list,nav,el,button,check,go,note,refresh}){
    const {sweet:s,receipt,replayed}=source,{items,box,day}=s;
    const period=$('period'),got=items.filter(it=>it.received).length;
    if(period)period.textContent=s.annual?'10 月 11 — 17 日':'十月活动重温';
    const row=el('div',null,'calendar'),bonus=el('div',null,'envoy');
    const header=el('div',null,'progress');
    header.append(el('strong',s.annual?'今天是 '+day.slice(5).replace('-',' 月 ')+' 日':'每天一件，从没领过的款式依次重温'),el('b','已收集 '+got+' / 7'));
    list.append(header,row,bonus);
    const visit=dest=>go(dest,'stationSweet',true);
    const image=src=>{const art=el('img');art.src=src;art.alt='';art.draggable=false;return art;};
    const take=(item,extra)=>check(extra?'收下甜心梳妆台和一支公主魔法棒吗？':'把一件'+item.name+'放进家具仓库吗？',
      {action:extra?'box':'daily',day,item:item.id,ticket:extra?s.boxTicket:s.ticket,confirmed:true},
      extra?'本机每人一盒，密使到期后也能摆放。':'免费领取，摆放后可收回。每天北京时间零点换款。');
    for(const [i,item] of items.entries()){
      const current=item.id===s.today,card=el('article',null,item.received?'kept':current?'now':'later');
      const label=current?'今日':s.annual?(11+i)+' 日':'第 '+(i+1)+' 款';
      card.append(el('small',label),image(item.image),el('strong',item.name));
      if(item.received&&item.owned)button(card,'去摆放',()=>visit(item.id),'placed').setAttribute('aria-label','去摆'+item.name);
      else if(current&&s.canClaim)button(card,'免费领',()=>take(item,false),'accept');
      else card.append(el('b',item.received?'已领取':s.annual&&item.id!==s.today&&i+11<Number(day.slice(-2))?'已错过':'未领取'));
      row.append(card);
    }
    const text=el('div',null,'special');
    text.append(el('h2','密使专属礼盒'),el('p','甜心梳妆台 ＋ 公主魔法棒 × 1'));
    bonus.append(image(box.image),image('/legacy/UI/item/magic-princess.svg'),text);
    if(box.received){
      bonus.append(el('b','礼盒已领'));
      if(box.owned)button(bonus,'去摆梳妆台',()=>visit(box.id),'quiet');
      if(box.prop.owned)button(bonus,'查看魔法棒',()=>visit(box.prop.id),'quiet');
    }else if(s.boxTicket)button(bonus,'免费领礼盒',()=>take(box,true),'accept');
    else button(bonus,'去看密使体验',()=>visit('trial'),'quiet');
    const arrived=receipt?.action==='box'?'甜心梳妆台和公主魔法棒':items.find(it=>it.id===receipt?.item)?.name;
    note(receipt?(replayed?'已核对原收据，':'')+receipt.day+' 领取了'+arrived+'。':
      got===7?'七款已经集齐啦！可以带回格子屋布置了。':s.canClaim?'点今日的免费领，确认后收入家具仓库。':'今天这款已领过，明天再来看看。');
    button(nav,'刷新',refresh,'quiet');button(nav,'返回车站',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/station-sweet',verify,draw,watch:p=>[p.inventory?.furniture,p.inventory?.items]});
})(window);
