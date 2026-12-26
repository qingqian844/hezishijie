(function(root){
  'use strict';
  const day=86400000,zone=8*3600000;
  const hats={
    august:{event:'station-basket',tab:'八一 · 五角星帽',names:['10044'],name:'五角星帽',
      date:'八月一日',month:8,first:1,heading:'八一小篮筐',line:'我是一个兵！',caption:'中央车站 · 八一纪念',offer:'车站里的小篮筐'},
    june:{event:'station-game-hat',tab:'六月 · 欢乐游戏帽',names:['10213','happy_game'],name:'欢乐游戏帽',
      date:'六月二日',month:6,first:2,heading:'欢乐游戏帽',line:'我的世界，欢乐游戏！',caption:'六月二日 · 领取记录',offer:'六月的绝版盒帽'},
    dino:{event:'station-dino',tab:'十月 · 恐龙宝宝',names:['10266'],name:'恐龙宝宝',
      date:'10 月 13 — 14 日',month:10,first:13,heading:'恐龙宝宝',line:'帽子图案为本机补绘',caption:'十月萌趣 · 领取记录',offer:'两天的恐龙宝宝'}
  };
  const midnight=t=>Math.floor((t+zone)/day)*day-zone;
  const stamp=t=>new Date(t+zone).toISOString().slice(0,16).replace('T',' ');
  const valid=t=>Number.isSafeInteger(t)&&t>=0&&t<8e15;
  const ticket=v=>typeof v==='string'&&/^[0-9a-f]{32}$/.test(v);
  // Use the station clock for the featured date. Changing tabs always
  // re-reads that event and never opens or extends a timed window.
  function show(key,automatic=false){
    root.BoxSceneCounter?.close();
    const {event,names,name,date,month,first,heading,line,caption,offer}=hats[key];
    const dino=key==='dino',span=dino?2*day:600000;
    function annual(t){
      const d=new Date(t+zone);
      if(d.getUTCMonth()+1!==month||d.getUTCDate()<first||d.getUTCDate()>first+(dino?1:0))return null;
      return Date.UTC(d.getUTCFullYear(),month-1,first,dino?0:16)-zone;
    }
    function inWindow(mode,start,time){
      const original=annual(time);
      const live=original!==null&&time>=original&&time<original+span;
      return valid(start)&&start<=time&&time<start+span&&
        (live?mode==='original'&&start===original:mode==='replay');
    }
    function record(r,time){
      return r&&typeof r.id==='string'&&r.id&&typeof r.requestId==='string'&&r.requestId&&
        ticket(r.ticket)&&valid(r.at)&&r.at<=time;
    }
    const owns=(p,id)=>Array.isArray(p.inventory?.caps)&&p.inventory.caps.some(row=>Array.isArray(row)&&String(row[0])===id);
    function claim(r,time){
      return record(r,time)&&r.action==='claim'&&r.claimedAt===r.at&&inWindow(r.mode,r.windowStart,r.at)&&
        names.includes(r.itemId)&&r.name===name&&typeof r.changed==='boolean'&&(!r.changed||r.itemId===names[0]);
    }
    function verify({profile:p,serverTime:t,station:d,receipt:r,replayed},body){
      if(!d||d.event!==event||!valid(t)||p.scene!=='1'||p.visitOwner||p.visitTeamId!=null||
         d.scene!==p.scene||d.account!==p.account||d.server!==p.server||!ticket(d.ticket)||
         !['original','replay','ready','closed','claimed'].includes(d.mode)||
         (d.mode==='claimed'?!claim(d.claim,t)||!owns(p,d.claim.itemId):d.claim!==null)||
         d.retryAt!==(d.mode==='closed'?midnight(t)+day:null))return false;
      if(d.mode==='original'||d.mode==='replay'){
        if(!inWindow(d.mode,d.windowStart,t)||d.windowEnd!==d.windowStart+span)return false;
      }else if(d.windowStart!==null||d.windowEnd!==null||
        d.mode!=='claimed'&&inWindow('original',annual(t),t))return false;
      if(!body)return !r;
      if(!record(r,t)||r.ticket!==body.ticket||r.windowStart!==body.windowStart||
         typeof replayed!=='boolean'||!replayed&&r.at!==t)return false;
      if(body.action==='start')return r.windowStart===null&&(replayed||d.mode==='replay'&&r.at===d.windowStart);
      return body.action==='claim'&&claim(r,t)&&d.claim&&
        ['id','mode','requestId','ticket','windowStart','at','changed','itemId'].every(k=>r[k]===d.claim[k]);
    }
    const clocks=new WeakMap();
    const ms=()=>root.performance?.now?.()??Date.now();
    function draw({$,source,list,nav,note,el,button,check,go,refresh}){
      const {station:d,serverTime:t,replayed}=source;
      if(automatic){
        automatic=false;
        const today=new Date(t+zone);
        if(today.getUTCMonth()===5&&today.getUTCDate()===2)return show('june');
        if(today.getUTCMonth()===9&&[13,14].includes(today.getUTCDate()))return show('dino');
      }
      $('title').textContent='中央车站 · '+heading;
      $('list').setAttribute('aria-label',name);
      if(!clocks.has(source))clocks.set(source,ms());
      const card=el('div',null,key==='august'?'badge':'badge '+key),right=el('div',null,'ticket');
      const hat=el('span',null,'hat');
      card.append(el('b',date),hat,el('strong',name),el('small',line));
      list.append(card,right);
      const action=(kind,text,hint)=>check(text,{action:kind,ticket:d.ticket,windowStart:d.windowStart,confirmed:true},hint);
      if(d.claim){
        right.append(el('h2',caption),el('strong',(d.claim.changed?'已领到':'已经拥有')+name,'paid'),
          el('p',stamp(d.claim.at)+(d.claim.mode==='original'?' · 限时场':' · 重温场')));
        button(right,'去背包试戴',()=>go(d.claim.itemId,'stationBasket',true),'accept');
        note((replayed?'原收据　·　':'')+(d.claim.changed?name+'已放进背包。点盒帽图标，给自己换上吧！':'保留已有的帽子，未重复发放。'));
      }else if(d.mode==='closed'){
        right.append(el('h2','这场重温已结束'),el('strong','明天再来','expired'),el('p','可重新开始　'+stamp(d.retryAt)));
        note('这次没有领到帽子，明天还可以再试。');
      }else if(d.mode==='ready'){
        const when=dino?'10 月 13 日至 14 日':month+' 月 '+first+' 日　16:00 – 16:10';
        right.append(el('h2',offer),el('p',when),el('p',dino?'错过了？本机可以重温 48 小时。':'错过了？现在也能重温十分钟。'));
        button(right,dino?'开始两天重温':'开始十分钟重温',
          ()=>action('start','现在开始 '+(dino?'48 小时':'10 分钟')+'的领取倒计时吗？',
            dino?'从确认起计时，离开车站也继续计时。':'离开车站也会继续计时。错过后，明天还能再试。'),'accept');
        note('确认重温才开始计时。记得在倒计时结束前，点这里领取帽子。');
      }else{
        const clock=el('strong',null,'digits');clock.setAttribute('role','timer');
        right.append(el('h2',d.mode==='original'?date+' · 限时领取':'重温场 · 领取倒计时'),clock);
        const take=button(right,'免费领取'+name,()=>action('claim','把'+name+'放进背包吗？',
          '每人限领一顶。已有的帽子不会被替换。'),'accept');
        const tick=()=>{
          if(!clock.isConnected)return;
          const remaining=Math.max(0,Math.ceil((d.windowEnd-t-(ms()-clocks.get(source)))/1000));
          const parts=[Math.floor(remaining/60)%60,remaining%60];
          if(dino)parts.unshift(Math.floor(remaining/3600));
          clock.textContent=parts.map(n=>String(n).padStart(2,'0')).join(' : ');
          if(remaining===0){take.disabled=true;note('本场结束，刷新篮筐查看领取记录。');}
          else root.setTimeout(tick,Math.min(1000,remaining*1000));
        };
        note('请在倒计时结束前确认领取。帽子会放进背包，原来的装扮会保留。');
        tick();
      }
      const opening=annual(t),edge=opening!==null&&opening>t?opening:d.retryAt;
      if(edge&&!d.claim&&root.setTimeout){
        root.setTimeout(()=>{if(right.isConnected)refresh();},Math.max(0,edge-t-(ms()-clocks.get(source))+50));
      }
      for(const other of Object.keys(hats)){
        if(other!==key)button(nav,hats[other].tab,()=>show(other),'swap');
      }
      button(nav,'刷新篮筐',()=>refresh(),'quiet');
      button(nav,'返回车站',()=>go(),'quiet');
    }
    root.BoxCounter({path:'/api/'+event,draw,verify,watch:p=>p.inventory?.caps,changes:(_,b)=>b.action==='claim'});
  }
  show('august',true);
})(window);
