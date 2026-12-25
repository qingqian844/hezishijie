(function(root){
  'use strict';
  const span=600000,day=86400000,zone=8*3600000;
  const midnight=t=>Math.floor((t+zone)/day)*day-zone;
  const stamp=t=>new Date(t+zone).toISOString().slice(0,16).replace('T',' ');
  const valid=t=>Number.isSafeInteger(t)&&t>=0&&t<8e15;
  const ticket=v=>typeof v==='string'&&/^[0-9a-f]{32}$/.test(v);
  // Use the station clock for the featured date. Changing tabs always
  // re-reads that event and never opens or extends its ten-minute window.
  function show(june,automatic=false){
    root.BoxSceneCounter?.close();
    const event=june?'station-game-hat':'station-basket';
    const names=june?['10213','happy_game']:['10044'];
    const name=june?'欢乐游戏帽':'五角星帽',date=june?'六月二日':'八月一日';
    function annual(t){
      const d=new Date(t+zone);
      return d.getUTCMonth()===(june?5:7)&&d.getUTCDate()===(june?2:1)?midnight(t)+16*3600000:null;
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
        if(today.getUTCMonth()===5&&today.getUTCDate()===2)return show(true);
      }
      $('title').textContent=june?'中央车站 · 欢乐游戏帽':'中央车站 · 八一小篮筐';
      $('list').setAttribute('aria-label',name);
      if(!clocks.has(source))clocks.set(source,ms());
      const card=el('div',null,june?'badge june':'badge'),right=el('div',null,'ticket');
      const hat=el('span',null,'hat');
      card.append(el('b',date),hat,el('strong',name),el('small',june?'我的世界，欢乐游戏！':'我是一个兵！'));
      list.append(card,right);
      const action=(kind,text,hint)=>check(text,{action:kind,ticket:d.ticket,windowStart:d.windowStart,confirmed:true},hint);
      if(d.claim){
        right.append(el('h2',june?'六月二日 · 领取记录':'中央车站 · 八一纪念'),el('strong',(d.claim.changed?'已领到':'已经拥有')+name,'paid'),
          el('p',stamp(d.claim.at)+(d.claim.mode==='original'?' · 限时场':' · 重温场')));
        button(right,'去背包试戴',()=>go(d.claim.itemId,'stationBasket',true),'accept');
        note((replayed?'原收据　·　':'')+(d.claim.changed?name+'已放进背包。点盒帽图标，给自己换上吧！':'保留已有的帽子，未重复发放。'));
      }else if(d.mode==='closed'){
        right.append(el('h2','这场重温已结束'),el('strong','明天再来','expired'),el('p','可重新开始　'+stamp(d.retryAt)));
        note('这次没有领到帽子，明天还可以再试。');
      }else if(d.mode==='ready'){
        right.append(el('h2',june?'六月的绝版盒帽':'车站里的小篮筐'),el('p',(june?'6 月 2 日':'8 月 1 日')+'　16:00 – 16:10'),el('p','错过了？现在也能重温十分钟。'));
        button(right,'开始十分钟重温',()=>action('start','现在开始 10 分钟的领取倒计时吗？','离开车站也会继续计时。错过后，明天还能再试。'),'accept');
        note('确认重温才开始计时。记得在倒计时结束前，点这里领取帽子。');
      }else{
        const clock=el('strong',null,'digits');clock.setAttribute('role','timer');
        right.append(el('h2',d.mode==='original'?date+' · 限时领取':'重温场 · 领取倒计时'),clock);
        const take=button(right,'免费领取'+name,()=>action('claim','把'+name+'放进背包吗？',
          '每人限领一顶。已有的帽子不会被替换。'),'accept');
        const tick=()=>{
          if(!clock.isConnected)return;
          const remaining=Math.max(0,Math.ceil((d.windowEnd-t-(ms()-clocks.get(source)))/1000));
          clock.textContent=[Math.floor(remaining/60),remaining%60].map(n=>String(n).padStart(2,'0')).join(' : ');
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
      button(nav,june?'八一 · 五角星帽':'六月 · 欢乐游戏帽',()=>show(!june),'swap');
      button(nav,'刷新篮筐',()=>refresh(),'quiet');
      button(nav,'返回车站',()=>go(),'quiet');
    }
    root.BoxCounter({path:'/api/'+event,draw,verify,watch:p=>p.inventory?.caps,changes:(_,b)=>b.action==='claim'});
  }
  show(false,true);
})(window);
