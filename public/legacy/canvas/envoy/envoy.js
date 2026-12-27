(function(root){
  'use strict';
  const zone=8*3600000,weekMs=7*86400000,origin=Date.UTC(1970,0,5)-zone;
  const monday=t=>origin+Math.floor((t-origin)/weekMs)*weekMs;
  const stamp=t=>new Date(t+zone).toISOString().slice(5,16).replace('T',' ');
  const valid=n=>Number.isSafeInteger(n)&&n>=0;
  const ticket=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
  const dayMs=86400000;
  const monthly=[
    {field:'cap',action:'warrior',id:'10254',name:'超人勇士帽',tab:'八月赠帽',dates:'8 月 10 日至 29 日'},
    {field:'witch',action:'witch',id:'10271',name:'女巫套装',tab:'十一月礼包',dates:'11 月 1 日至 14 日',station:true},
    {field:'cherub',action:'cherub',id:'10355',name:'爱神之子',tab:'十二月礼包',dates:'11 月 22 日至 12 月 12 日',station:true}
  ];
  let selected=monthly.find(v=>location.hash==='#'+v.action)??monthly[0];
  let pointsOpen=false,evolveOpen=false,cloakOpen=false,whistleOpen=location.hash==='#whistle';
  function validGrowth(g,t,end){
    if(!g||![g.days,g.activeLogins,g.expiredLogins,g.total].every(valid)||
      g.total!==g.days*3+g.activeLogins*2+g.expiredLogins||
      !Array.isArray(g.recent)||g.recent.length!==7)return false;
    const today=Math.floor((t+zone)/dayMs)*dayMs-zone;
    if(g.startedAt===null){
      if(g.total||g.nextAt!==null||end!==null)return false;
    }else{
      if(!valid(g.startedAt)||g.startedAt>t||g.days>Math.floor((t-g.startedAt)/dayMs)||
        g.activeLogins+g.expiredLogins>1+Math.floor((today+zone)/dayMs)-Math.floor((g.startedAt+zone)/dayMs))return false;
      if(end===null?g.nextAt!==null:!valid(g.nextAt)||g.nextAt<=t||g.nextAt>end||g.nextAt-t>dayMs)return false;
    }
    let days=0,active=0,expired=0;
    for(let i=0;i<7;i++){
      const row=g.recent[i];
      if(!row||row.day!==today+(i-6)*dayMs||![0,3].includes(row.base)||![0,1,2].includes(row.login)||
        (row.login||row.base)&&(g.startedAt===null||row.day+dayMs<=g.startedAt))return false;
      days+=row.base/3;
      if(row.login===2)active++;
      if(row.login===1)expired++;
    }
    return days<=g.days&&active<=g.activeLogins&&expired<=g.expiredLogins&&
      (g.startedAt===null||g.startedAt<today-6*dayMs||
       days===g.days&&active===g.activeLogins&&expired===g.expiredLogins);
  }
  function wage(r,t){
    return !!r&&r.action==='wage'&&typeof r.id==='string'&&r.id.length>0&&typeof r.requestId==='string'&&
      ticket(r.ticket)&&r.amount===5000&&valid(r.before)&&r.after===r.before+5000&&r.after<=1e9&&
      valid(r.claimedAt)&&r.claimedAt<=t&&r.week===monday(r.claimedAt);
  }
  function permanentGift(r,t,spec){
    return r&&r.action===spec.action&&typeof r.id==='string'&&r.id&&typeof r.requestId==='string'&&r.requestId&&
      ticket(r.ticket)&&r.changed===true&&r.itemId===spec.id&&r.name===spec.name&&
      (!spec.station||r.scene==='1'&&valid(r.server)&&r.server>0)&&
      valid(r.claimedAt)&&r.claimedAt<=t&&r.week===monday(r.claimedAt);
  }
  const loansByKind={
    whistle:{id:'10190',name:'灵哨',firstScene:'mouth'},
    purple:{id:'10273',name:'紫色灵哨',minimum:500},
    cloak:{id:'10080',name:'隐身斗篷'}
  };
  function checkLoan(d,p,t,kind){
    const w=d[kind],{id,name,firstScene,minimum=0}=loansByKind[kind];
    if(!w||w.itemId!==id||typeof w.available!=='boolean'||typeof w.blocked!=='boolean')return false;
    const loans=p.inventory.caps.filter(row=>row?.[0]===id&&row[4]==='envoy-'+kind+'-v1');
    if(w.heldUntil===null?loans.length!==0:
       loans.length!==1||loans[0][3]!==w.heldUntil||!valid(w.heldUntil)||w.heldUntil<=t)return false;
    if(minimum&&w.heldUntil&&(loans[0][1]!==name||d.growth.total<minimum||!d.expiresAt||w.heldUntil>d.expiresAt))return false;
    return !w.available||d.growth.total>=minimum&&!w.blocked&&d.expiresAt!==null&&(w.heldUntil?w.heldUntil<d.expiresAt:!firstScene||p.scene===firstScene);
  }
  function verify({profile:p,serverTime:t,envoy:d,receipt:r,replayed},body){
    if(!d||!valid(t)||!valid(p.coins)||p.account!==d.account||p.server!==d.server||p.scene!==d.scene||
       typeof d.enrolled!=='boolean'||!validGrowth(d.growth,t,d.expiresAt)||!ticket(d.ticket)||d.week!==monday(t)||d.resetAt!==d.week+weekMs||d.amount!==5000||
       d.expiresAt!==null&&(!valid(d.expiresAt)||d.expiresAt<=t)||
       d.wage!==null&&(!wage(d.wage,t)||d.wage.week!==d.week)||
       d.available!==(d.expiresAt!==null&&d.wage===null))return false;
    if(!Array.isArray(p.inventory?.caps))return false;
    if(d.snow!==undefined&&!snowView(p,t,d))return false;
    const station=p.scene==='1'&&!p.visitOwner&&!p.visitTeamId;
    for(const spec of monthly){
      const {id,field,name,action}=spec,c=d[field];
      if(!c||!ticket(c.ticket)||typeof c.listed!=='boolean'||
         c.owned!==p.inventory.caps.some(v=>String(v?.[0])===id)||
         c.claim!==null&&(!permanentGift(c.claim,t,spec)||!c.owned)||
         c.available!==(d.expiresAt!==null&&!c.owned&&!c.claim&&!c.listed&&(!spec.station||station)))return false;
      if(spec.station&&c.claim){
        const rows=p.inventory.caps.filter(v=>String(v?.[0])===id),row=rows[0];
        if(rows.length!==1||row[1]!==name||row[3]!=='Infinity'||row[4]!=='envoy-'+action+'-v1')return false;
      }
    }
    if(!checkLoan(d,p,t,'whistle')||!checkLoan(d,p,t,'cloak')||!checkLoan(d,p,t,'purple'))return false;
    if(!body)return !r;
    if(body.action==='snow')return snowResult(p,t,d,r,replayed,body);
    if(Object.hasOwn(loansByKind,body.action)){
      const {id,name,minimum}=loansByKind[body.action],loan=d[body.action];
      if(!r||r.action!==body.action||r.itemId!==id||r.name!==name||r.account!==p.account||
         typeof replayed!=='boolean'||!r.id||r.ticket!==body.ticket||r.week!==body.week||
         !valid(r.claimedAt)||r.claimedAt>t||r.week!==monday(r.claimedAt)||
         !valid(r.expiresAt)||r.expiresAt<=r.claimedAt||
         r.previous!==null&&(!valid(r.previous)||r.previous<=r.claimedAt||r.previous>=r.expiresAt))return false;
      if(minimum&&(!valid(r.points)||r.points<minimum||r.points>d.growth.total||!replayed&&r.points!==d.growth.total))return false;
      if(replayed)return r.expiresAt<=t||loan.heldUntil>=r.expiresAt;
      return r.claimedAt===t&&d.ticket===body.ticket&&d.expiresAt===r.expiresAt&&loan.heldUntil===r.expiresAt;
    }
    const gift=monthly.find(v=>v.action===body.action);
    if(gift){
      const c=d[gift.field];
      return typeof replayed==='boolean'&&permanentGift(r,t,gift)&&r.ticket===body.ticket&&r.week===body.week&&c.claim&&
        (!gift.station||station&&r.server===p.server&&r.server===c.claim.server)&&
        ['id','requestId','week','ticket','claimedAt'].every(k=>c.claim[k]===r[k])&&
        (replayed||r.week===d.week&&r.claimedAt===t&&d.expiresAt!==null);
    }
    if(!wage(r,t)||r.ticket!==body.ticket||r.week!==body.week||typeof replayed!=='boolean')return false;
    if(r.week===d.week&&(!d.wage||!['id','requestId','before','after','ticket','claimedAt'].every(k=>d.wage[k]===r[k])))return false;
    return replayed||r.week===d.week&&d.ticket===r.ticket&&r.claimedAt===t&&p.coins===r.after&&d.expiresAt!==null;
  }
  function points({source,el,list,nav,note,button,go,refresh,redisplay}){
    const g=source.envoy.growth,first=g.startedAt;
    const badge=el('section',null,'pass points'),book=el('section',null,'book');
    badge.append(el('h2','密使积分'),el('div',null,'emblem'),el('strong',g.total+' 分','score'),
      el('p',first===null?'还没有体验记录':g.nextAt?'下次成长 '+stamp(g.nextAt):'体验已到期，积分保留'),
      el('div',first===null?'可先去车站或城东领取体验':g.nextAt?'每满一天增加 3 分':'每天登录仍可得 1 分','when'));
    const summary=el('div',null,'summary');
    for(const [name,n,rate] of [['密使成长',g.days,3],['体验中登录',g.activeLogins,2],['到期后登录',g.expiredLogins,1]]){
      const tile=el('div');
      tile.append(el('b',name),el('strong',n*rate+' 分'),el('span',n+' 天 × '+rate+' 分'));
      summary.append(tile);
    }
    book.append(summary);
    const week=el('div',null,'week'),key=el('div',null,'legend');
    key.append(el('b','近七天'),el('span','成长'),el('span','登录'));
    week.append(key);
    for(const [i,r] of g.recent.entries()){
      const mark=el('div',null,i===6?'today':'');
      mark.append(el('b',i===6?'今天':stamp(r.day).slice(0,5).replace('-','/')),
        el('span',r.base?'+'+r.base:'—'),el('span',r.login?'+'+r.login:'—'));
      week.append(mark);
    }
    book.append(week,el('p','按北京时间记登录，每天最多一次。成长按实际体验时长计算。'));
    list.append(badge,book);
    note(first===null?'领取免费体验后再来看看吧。':'只统计已核实的记录。刷新或重进不会多加分。');
    button(nav,'密使最新礼包',()=>{pointsOpen=false;redisplay();},'accept');
    button(nav,'魅影进化',()=>{pointsOpen=false;evolveOpen=true;redisplay();},'quiet');
    button(nav,'刷新积分',()=>refresh(),'quiet');
    button(nav,'返回场景',()=>go(),'quiet');
  }
  function evolve({source,el,list,nav,note,button,check,go,refresh,redisplay}){
    const {envoy:d,receipt:r,replayed,profile:p,serverTime}=source;
    const w=d.purple,total=d.growth.total,held=!!w.heldUntil,worn=held&&p.outfit?.hat===w.itemId;
    const card=el('section',null,'mount evolution'),chart=el('section',null,'ranks');
    const banner=el('div',null,'evolution-art');
    banner.append(el('span',null,'mount-art'));
    card.append(el('h2','魅影进化'),banner,el('strong',worn?'已召唤紫色魅影':held?'紫色灵哨已在背包':'紫色魅影'),
      el('p',held?'有效至 '+stamp(w.heldUntil):total<500?'还差 '+(500-total)+' 点星级积分':'已达到 500 点星级积分'));
    chart.append(el('h2','我的密使积分　'+total));
    for(const [level,color,desc,style] of [
      [3,'紫色魅影',held?'体验中':total>=500?'已达标':'500 积分','violet'],
      [6,'橙色魅影','橙色灵哨','orange'],[8,'彩色魅影','五彩灵哨','rainbow']
    ]){
      const row=el('div',null,'rank '+style);
      row.append(el('b',level+' 级'),el('span',color),el('strong',desc));chart.append(row);
    }
    chart.append(el('p','6 级和 8 级的积分要求尚未查实，暂只展示星级。'));
    list.append(card,chart);
    if(w.available)button(nav,held?'续用紫色灵哨':'免费进化',()=>check(
      (held?'续用':'领用')+'紫色灵哨至 '+stamp(d.expiresAt)+'，确认吗？',
      {action:'purple',week:d.week,ticket:d.ticket,confirmed:true},
      '免费进化，保留现有积分、灵哨和装扮。体验到期后收回紫色灵哨。'),'accept');
    if(held)button(nav,worn?'去背包收起':'去背包召唤',()=>go(w.itemId,'envoy',true),'accept');
    if(!d.expiresAt)button(nav,'查看体验日历',()=>go('calendar','envoy',true),'calendar');
    button(nav,'查看积分',()=>{evolveOpen=false;pointsOpen=true;redisplay();},'quiet');
    button(nav,'密使最新礼包',()=>{evolveOpen=false;redisplay();},'quiet');
    button(nav,'刷新进度',refresh,'quiet');
    button(nav,'返回场景',()=>go(),'quiet');
    note(r?.action==='purple'?(r.expiresAt<=serverTime?'已核对原收据，上次体验已到期。':
      (replayed?'已查到原收据。':'免费进化成功！')+'紫色灵哨已放入背包，积分保留。'):
      w.blocked?'请先整理背包或收回托管中的紫色灵哨。':
      worn?'打开地图，选择恐龙岛就能直飞。':held?'打开公民背包，点击紫色灵哨召唤魅影。':
      !d.expiresAt?'密使体验期间，星级积分满 500 点可免费进化。':
      total<500?'每天登录可以积累星级积分，点击「查看积分」了解详情。':
      '点击「免费进化」领用紫色灵哨，体验期间可召唤紫色魅影。');
  }
  function ride({source,el,list,nav,note,button,check,go,refresh,redisplay}){
    const {envoy:d,receipt:r,profile:p,replayed,serverTime}=source;
    const w=d.whistle,held=!!w.heldUntil,worn=held&&p.outfit?.hat===w.itemId;
    const approach=!held&&p.scene!=='mouth';
    const stepName=({beach:'进入恐龙岛',dinosaur:['zztest','10110'].includes(p.outfit?.hat)?'前往恐龙丛林':'去沉睡器',
      forest:'登上龙嘴',stonehenge:'返回海滩',tribe:'返回恐龙岛',matou:'查看哒哒号',dada:'',divingroom:''})[p.scene]??'去城东码头';
    const card=el('section',null,'mount'),guide=el('section',null,'flight');
    card.append(el('h2','密使专属 · 灵哨'),el('div',null,'mount-art'),
      el('strong',worn?'已召唤魅影':held?'灵哨已放入背包':d.expiresAt?(approach?'我在龙嘴等你':'等你来召唤'):'体验期间可领用'),
      el('p',held?'有效至 '+stamp(w.heldUntil):d.expiresAt?'可用至 '+stamp(d.expiresAt):'在车站或城东领取体验'));
    guide.append(el('h2',approach?'去龙嘴找魅影':'骑着魅影去恐龙岛'));
    const steps=approach?['城东码头乘哒哒号，海滩上岛。','在沉睡器变身，进入恐龙丛林。','挑战登上龙嘴，点魅影领灵哨。']:
      ['领用灵哨，打开公民背包。','在盒帽栏点灵哨，确认召唤魅影。','打开地图，选择恐龙岛直飞。'];
    for(const [i,line] of steps.entries()){
      const step=el('p');step.append(el('b',i+1),el('span',line));guide.append(step);
    }
    guide.append(el('small',approach?'首次要在龙嘴领用，续用未到期的灵哨可以在原地办理。':'在背包里再次点击灵哨即可收起。乘船时请先下船。'));
    list.append(card,guide);
    if(d.expiresAt&&approach&&stepName&&!w.blocked)button(nav,stepName,()=>go('island','envoy',true),'accept');
    if(w.available)button(nav,held?'续用灵哨':'免费领用',()=>check(
      (held?'续用':'领用')+'密使灵哨至 '+stamp(d.expiresAt)+'，确认吗？',
      {action:'whistle',week:d.week,ticket:d.ticket,confirmed:true},
      '免费自用，到期自动收回。保留当前装扮和刮刮机兑换的魅影。'),'accept');
    if(held)button(nav,worn?'去背包收起':'去背包召唤',()=>go('10190','envoy',true),'accept');
    if(!d.expiresAt)button(nav,'去城东看海报',()=>go('calendar','envoy',true),'calendar');
    button(nav,'密使最新礼包',()=>{whistleOpen=false;redisplay();},'quiet');
    button(nav,'刷新灵哨',refresh,'quiet');
    button(nav,'返回场景',()=>go(),'quiet');
    note(r?.action==='whistle'?(r.expiresAt<=serverTime?'原收据已核对，这次领用已到期。':
      replayed?'已核对原收据，灵哨在背包里。':r.previous?'续用成功，原来的灵哨已延长。':'领用成功，去背包召唤魅影吧！'):
      w.blocked?'请先检查背包或跳蚤市场中的灵哨。':
      held&&w.available?'体验时间已延长，可以免费续用同一支灵哨。':
      '本地体验期间免费使用，按北京时间到期。刮刮机兑换的魅影单独计时。');
  }
  function cloak({source,el,list,nav,note,button,check,go,refresh,redisplay}){
    const {envoy:d,receipt:r,profile:p,replayed,serverTime}=source;
    const item=d.cloak,held=!!item.heldUntil,worn=held&&p.outfit?.hat===item.itemId;
    const card=el('section',null,'mount cloak'),guide=el('section',null,'flight');
    card.append(el('h2','密使专属 · 隐身斗篷'),el('div',null,'cloak-art'),
      el('strong',worn?'已披上斗篷':held?'斗篷已放入背包':d.expiresAt?'来无影，去无踪！':'体验期间可领用'),
      el('p',held?'有效至 '+stamp(item.heldUntil):d.expiresAt?'可用至 '+stamp(d.expiresAt):'在车站或城东领取体验'));
    guide.append(el('h2','披上斗篷，试试隐身'));
    const steps=['免费领用后，打开公民背包。','在盒帽栏点隐身斗篷，确认披上。','再次点击已穿戴的斗篷即可脱下。'];
    for(const [i,line] of steps.entries()){
      const step=el('p');step.append(el('b',i+1),el('span',line));guide.append(step);
    }
    guide.append(el('small','本地重温采用半透明效果。同场小盒子还能看到你的盒名，找你聊天。'));
    list.append(card,guide);
    if(item.available)button(nav,held?'续用斗篷':'免费领用',()=>check(
      (held?'续用':'领用')+'隐身斗篷至 '+stamp(d.expiresAt)+'，确认吗？',
      {action:'cloak',week:d.week,ticket:d.ticket,confirmed:true},
      '保留现在的装扮。免费自用，体验到期自动归还。'),'accept');
    if(held)button(nav,worn?'去背包脱下':'去背包穿戴',()=>go(item.itemId,'envoy',true),'accept');
    if(!d.expiresAt)button(nav,'去城东看海报',()=>go('calendar','envoy',true),'calendar');
    button(nav,'密使最新礼包',()=>{cloakOpen=false;redisplay();},'quiet');
    button(nav,'刷新斗篷',refresh,'quiet');
    button(nav,'返回场景',()=>go(),'quiet');
    note(r?.action==='cloak'?(r.expiresAt<=serverTime?'原收据已核对，这次领用已到期。':
      replayed?'已核对原收据，斗篷在背包里。':r.previous?'续用成功，原来的斗篷已延长。':'领用成功，去背包试穿吧！'):
      item.blocked?'已有同名盒帽，请先整理背包或收回托管的斗篷。':
      worn?'已披上斗篷。试试走几步，让同场小盒子看一看。':held?'在背包的密使盒帽栏可以找到它。':
      d.expiresAt?'这期体验可以免费领用一件。':'先到车站或城东领取免费密使体验。');
  }
  // 盒报 106、111 的一月赠车。每年跨年重温、体验可领、每号一次是本机约定。
  let snowOpen=location.hash==='#snow',preview=null;
  const atStation=p=>p.scene==='1'&&!p.visitOwner&&p.visitTeamId==null;
  const isSnow=row=>Array.isArray(row)&&String(row[0])==='40029';
  const snowYear=t=>{
    const y=new Date(t+zone).getUTCFullYear();
    return t<Date.UTC(y,0,17)-zone?y:y+1;
  };
  function snowReceipt(r,t){
    return permanentGift(r,t,{id:'40029',name:'雪娃娃车',action:'snow',station:true})&&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(r.id)&&
      /^[a-zA-Z0-9_-]{12,80}$/.test(r.requestId)&&Object.keys(r).length===12&&r.server<=120&&
      r.season===snowYear(r.claimedAt)&&r.claimedAt>=Date.UTC(r.season-1,11,27)-zone;
  }
  function snowView(p,t,d){
    const v=d.snow;
    if(!v||!valid(v.season)||v.season!==snowYear(t)||v.season>9999||
       v.startsAt!==Date.UTC(v.season-1,11,27)-zone||v.endsAt!==Date.UTC(v.season,0,17)-zone||
       !ticket(v.ticket)||typeof v.listed!=='boolean'||!Array.isArray(p.inventory.transports)||
       v.owned!==(p.inventory.transports.some(isSnow)||p.inventory.caps.some(isSnow))||
       v.claim!==null&&(!snowReceipt(v.claim,t)||v.claim.ticket===v.ticket))return false;
    return v.available===(t>=v.startsAt&&t<v.endsAt&&!!d.expiresAt&&atStation(p)&&!v.owned&&!v.listed&&!v.claim);
  }
  function snowResult(p,t,d,r,replayed,b){
    const v=d.snow;
    if(!v?.claim||!atStation(p)||!snowReceipt(r,t)||typeof replayed!=='boolean'||
       !Object.keys(v.claim).every(k=>v.claim[k]===r[k])||r.ticket!==b.ticket||r.week!==b.week||
       r.season!==b.season||r.requestId!==b.requestId)return false;
    const before=preview,rows=p.inventory.transports;
    if(replayed)return r.server===before?.server;
    return !b.check&&before&&r.server===p.server&&r.week===d.week&&r.claimedAt===t&&r.season===v.season&&
      !!d.expiresAt&&v.owned&&!v.listed&&!p.inventory.caps.some(isSnow)&&r.ticket!==v.ticket&&before.ticket===r.ticket&&
      before.coins===p.coins&&before.outfit===JSON.stringify(p.outfit)&&
      before.cars===JSON.stringify(rows.slice(0,-1))&&JSON.stringify(rows.at(-1))==='["40029","雪娃娃车",0,"Infinity"]';
  }
  function january({source,body,el,list,nav,note,button,check,go,refresh,redisplay}){
    const {profile:p,serverTime:t,envoy:d,receipt:r,replayed}=source,v=d.snow,c=v.claim;
    const at=atStation(p),live=t>=v.startsAt&&t<v.endsAt;
    const opened=v.season-1+' 年 12 月 27 日至 '+v.season+' 年 1 月 16 日';
    const card=el('section',null,'mount snow-hero'),route=el('section',null,'snow-guide');
    const title=v.listed?'这辆车正在寄售':v.owned?'已有雪娃娃车':c?'已领过，当前未持有':
      !live?'尚未到领取时间':!d.expiresAt?'需要有效密使资格':!at?'在中央车站领取':'可免费领取一辆';
    card.append(el('h2','一月礼包 · 雪娃娃车'),el('div',null,'snow-car'),el('strong',title),
      el('p',c?c.season+' 年一月礼包 · 已领一次':'密使专属 · 每个盒号限领一次'));
    route.append(el('h2','去可乐飞船换颜色'));
    const lines=['戴好鲨鱼帽，从马里亚纳进可乐飞船。','从背包换乘雪娃娃车，点「小车美容器」。','选颜色，先试再确认。离船前换回鲨鱼帽。'];
    lines.forEach((line,i)=>{
      const row=el('p');row.append(el('b',i+1),el('span',line));route.append(row);
    });
    route.append(el('small','开车仍需初级驾驶证和电量。可到 BOX 乐园的赛车场考取驾照。鲨鱼帽可在巴拉布城东的码头租借。'));
    list.append(card,route);
    if(c){
      const when=new Date(c.claimedAt+zone).toISOString().slice(0,16).replace('T',' ');
      note((body?.action==='snow'&&r&&!replayed?'免费领取成功':'领取记录')+' · '+when+' · 第 '+c.server+' 站 · 单号末八位 '+c.requestId.slice(-8));
    }else if(v.listed||v.owned)note(v.listed?'跳蚤市场已托管同款车，无法重复领取。':'已有同款车，不重复赠送。可按右侧指引到船上换色。');
    else note((live?'本期':'下期')+' · '+opened+'（北京时间）');
    const travel=!['dada','divingroom'].includes(p.scene);
    if(v.available)button(nav,'免费领雪娃娃车',()=>{
      preview={ticket:v.ticket,server:p.server,coins:p.coins,outfit:JSON.stringify(p.outfit),cars:JSON.stringify(p.inventory.transports)};
      check('确认免费把一辆雪娃娃车放进自己的背包吗？',
        {action:'snow',week:d.week,season:v.season,ticket:v.ticket,confirmed:true},
        '每个盒号限领一次。不扣盒币或盒晶，不加商城积分，不自动上车。');
      // 默认焦点落在取消，避免按住回车直接领取。
      list.querySelector('.check')?.children[1]?.focus();
    },'accept snow-action');
    else if(live&&!v.owned&&!c&&!v.listed&&travel){
      if(!at)button(nav,'去中央车站',()=>go('snow','envoy',true),'accept snow-action');
      else if(!d.expiresAt)button(nav,'查看车站体验券',()=>go('stationTrial','envoy',true),'station snow-action');
    }
    button(nav,'密使最新礼包',()=>{snowOpen=false;redisplay();},'quiet snow-action');
    button(nav,'刷新一月礼包',refresh,'quiet snow-action');
    button(nav,'返回场景',()=>go(),'quiet snow-action');
  }
  function draw(ui){
    const {profile:now,envoy:{snow}}=ui.source,api=root.parent.BoxAPI,active=api?.getProfile?.();
    // 领取后的回包可能丢失。重新打开时只采用同场本人、已核实且更新的背包。
    if(!ui.body&&snow?.claim&&now.revision>active?.revision&&now.account===active.account&&
       now.server===active.server&&now.scene===active.scene)api.adopt(now);
    ui.$('rules').textContent=snowOpen&&snow?
      '本机重温 · 每年 12 月 27 日至次年 1 月 16 日 · 有效密使含体验 · 每号一次 · 不自动上车':
      '本地重温　·　个人免费体验期间可领　·　周薪每周一更新　·　各月赠帽每人一顶';
    if(snowOpen){
      if(snow)return january(ui);
      ui.list.append(ui.el('p','暂时没读到一月礼包，请稍后刷新。','check'));
      ui.note('仍可查看其他密使礼包。');
      ui.button(ui.nav,'密使最新礼包',()=>{snowOpen=false;ui.redisplay();},'quiet snow-action');
      ui.button(ui.nav,'刷新一月礼包',ui.refresh,'quiet snow-action');
      ui.button(ui.nav,'返回场景',()=>ui.go(),'quiet snow-action');
      return;
    }
    if(evolveOpen)return evolve(ui);
    if(cloakOpen)return cloak(ui);
    if(whistleOpen)return ride(ui);
    if(pointsOpen)return points(ui);
    const {source,el,list,nav,note,button,check,go,refresh,redisplay}=ui;
    const {envoy:d,receipt,profile:p,replayed}=source;
    const card=el('section',null,'pass'),pay=el('section',null,'salary');
    card.append(el('h2',d.expiresAt?'密使体验中':'免费密使体验'),el('div',null,'emblem'),
      el('p',d.expiresAt?'有效至 '+stamp(d.expiresAt):'七月车站 · 八月城东'));
    button(card,d.expiresAt?'查看车站体验券':'车站领三天',()=>go('stationTrial','envoy',true),'station');
    button(card,d.expiresAt?'查看体验日历':'去城东看海报',()=>go('calendar','envoy',true),'calendar');
    pay.append(el('h2','密使最新礼包'),el('p',stamp(d.week).slice(0,5)+' 至 '+stamp(d.resetAt-1).slice(0,5)+'　·　每周一次','period'),
      el('strong','周薪 5000 盒币','amount'),el('p','我的余额　'+p.coins+' 盒币','balance'));
    if(d.wage)pay.append(el('b','本周已领　'+stamp(d.wage.claimedAt),'paid'));
    else button(pay,'领取周薪',()=>check('本周可领 5000 盒币，确定现在领取吗？',
      {action:'wage',week:d.week,ticket:d.ticket,confirmed:true},'周薪发到自己的盒币余额，本周只能领取一次。'),
      'accept',!d.available||p.coins>1e9-5000);
    const {name,id,action,dates}=selected;
    const cap=el('section',null,'warrior '+action),gift=d[selected.field];
    const months=el('div',null,'months'),station=d.scene==='1'&&!p.visitOwner&&!p.visitTeamId;
    for(const item of monthly){
      const tab=button(months,item.tab,()=>{selected=item;redisplay();});
      tab.setAttribute('aria-pressed',String(selected===item));
    }
    if(d.snow){
      button(months,'一月礼包',()=>{snowOpen=true;redisplay();},'snow-tab');
    }
    cap.append(months,el('div',null,'cap-art'),el('strong',name),
      el('p',gift.claim?'已领于 '+stamp(gift.claim.claimedAt):gift.owned?'背包已有这顶帽子':
        gift.listed?'请先从市场收回':dates));
    if(gift.owned)button(cap,'去背包试戴',()=>go(id,'envoy',true),'accept');
    else if(selected.station&&!station)button(cap,'去中央车站',()=>go(action,'envoy',true),'accept');
    else button(cap,selected.station?'领取'+name:'免费领帽',()=>check('把'+name+'放进自己的背包吗？',
      {action,week:d.week,ticket:gift.ticket,confirmed:true},
      '本地重温，每人一顶。保留原装扮，不扣盒晶，不加商城积分。'),'accept',!gift.available);
    list.append(card,pay,cap);
    const open=button(nav,'密使积分　'+d.growth.total,()=>{pointsOpen=true;redisplay();},'open-score');
    open.setAttribute('aria-label','密使积分');
    button(nav,'魅影进化',()=>{evolveOpen=true;redisplay();},'open-evolution');
    button(nav,'隐身斗篷',()=>{cloakOpen=true;redisplay();},'open-cloak');
    button(nav,'密使灵哨',()=>{whistleOpen=true;redisplay();},'open-whistle');
    note(selected.station&&receipt?.action!=='wage'?(gift.owned?name+'已在背包里。点「去背包试戴」可以换装。':
      gift.listed?name+'正在跳蚤市场寄售，请先取回。':
      !station?name+'要在中央车站领取。':!d.expiresAt?'先在左侧领取密使体验，再来领取'+name+'。':'密使体验有效，可以在中央车站领取'+name+'。'):
      receipt?.action==='warrior'?(replayed?'已查到原收据。':'超人勇士帽已放进背包。')+'点「去背包试戴」可以换装。':
      receipt?.action==='wage'?(replayed?'原收据':'周薪已到账')+'　·　盒币 '+receipt.before+' → '+receipt.after:
      d.wage?'本周已领取 5000 盒币。下次换周 '+stamp(d.resetAt)+'。':
      !d.expiresAt?'领取免费体验后，记得回来领本周的盒币。':
      p.coins>1e9-5000?'余额即将超出上限，先整理一下盒币吧。':'本周还没有领取，体验有效期内别错过啦！');
    button(nav,d.enrolled?'去使命之塔':'去密道当隐卫',()=>go(d.enrolled?'tower':'guard','envoy',true));
    if(d.enrolled){
      button(nav,'去隐卫道场',()=>go('dojo','envoy',true));
      button(nav,'兔子怪怪',()=>go('rabbit','envoy',true));
      button(nav,'隐卫经验卡',()=>go('envoyCard','envoy',true));
    }
    button(nav,'刷新礼包',()=>refresh(),'quiet');
    button(nav,'返回场景',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/envoy',draw,verify,
    receiptCheck:b=>b.action==='snow'?{body:{...b,check:true},
      note:'免费领取结果待确认。核对只查原单，不会代领。'}:null,
    watch:p=>[p.coins,p.visitOwner,p.visitTeamId,p.inventory?.caps,p.inventory?.transports]});
})(window);
