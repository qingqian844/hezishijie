(function(root){
  'use strict';
  const span=600000,day=86400000,zone=8*3600000;
  const midnight=t=>Math.floor((t+zone)/day)*day-zone;
  const stamp=t=>new Date(t+zone).toISOString().slice(0,16).replace('T',' ');
  const valid=t=>Number.isSafeInteger(t)&&t>=0&&t<8e15;
  const ticket=v=>typeof v==='string'&&/^[0-9a-f]{32}$/.test(v);
  function annual(t){
    const d=new Date(t+zone);
    return d.getUTCMonth()===6&&d.getUTCDate()===7?midnight(t)+16*3600000:null;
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
  function claim(r,time){
    return record(r,time)&&r.action==='claim'&&r.claimedAt===r.at&&inWindow(r.mode,r.windowStart,r.at)&&
      r.days===3&&(r.previousEnd===null||valid(r.previousEnd))&&r.from===Math.max(r.at,r.previousEnd??0)&&
      r.expiresAt===r.from+3*day;
  }
  function verify({profile:p,serverTime:t,station:d,receipt:r,replayed},body){
    if(!d||!valid(t)||p.scene!=='1'||p.visitOwner||p.visitTeamId!=null||
       d.scene!==p.scene||d.account!==p.account||d.server!==p.server||!ticket(d.ticket)||
       !['original','replay','ready','closed','claimed'].includes(d.mode)||
       (d.augustEnd!==null&&!valid(d.augustEnd))||(d.flightEnd!==undefined&&!valid(d.flightEnd))||
       (d.homeworkEnd!==undefined&&!valid(d.homeworkEnd))||
       (d.mode==='claimed'?!claim(d.claim,t):d.claim!==null)||
       d.expiresAt!==(Math.max(d.augustEnd??0,d.flightEnd??0,d.homeworkEnd??0,d.claim?.expiresAt??0)||null)||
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
      ['id','mode','requestId','ticket','windowStart','at','from','previousEnd','expiresAt'].every(k=>r[k]===d.claim[k])&&
      (replayed||r.previousEnd===(Math.max(d.augustEnd??0,d.flightEnd??0,d.homeworkEnd??0)||null)&&d.expiresAt===r.expiresAt);
  }
  const clocks=new WeakMap();
  const ms=()=>root.performance?.now?.()??Date.now();
  function draw({source,list,nav,note,el,button,check,go,refresh}){
    const {station:d,serverTime:t,replayed}=source;
    if(!clocks.has(source))clocks.set(source,ms());
    const left=el('div',null,'stub'),right=el('div',null,'ticket');
    left.append(el('b','七月七日'),el('span',null,'emblem'),el('strong','免费 3 天'),el('small','16:00 – 16:10'));
    list.append(left,right);
    const action=(kind,text,hint)=>check(text,{action:kind,ticket:d.ticket,windowStart:d.windowStart,confirmed:true},hint);
    const live=d.expiresAt>t;
    if(d.claim){
      right.append(el('h2','车站体验券'),el('strong','已领取 3 天','paid'),
        el('p','领取时间　'+stamp(d.claim.at)),el('p','体验至　'+stamp(d.expiresAt)));
      note((replayed?'原收据　·　':'')+(live?'前往密使超能力，查看本周的盒币礼包。':'体验已结束，保留这张领取记录。'));
    }else if(d.mode==='closed'){
      right.append(el('h2','本场已结束'),el('strong','明天再来','expired'),el('p','可重新开始　'+stamp(d.retryAt)));
      note('这次没有领取，体验券仍然保留。');
    }else if(d.mode==='ready'){
      right.append(el('h2','重温七月车站活动'),el('p','确认开始后，有 10 分钟领取。'),
        el('p','三天体验从领取时算起，已有时间会保留。'));
      button(right,'开始十分钟重温',()=>action('start','现在开始 10 分钟的领取倒计时吗？','计时期间离开车站，回来还可继续。错过后次日可再试。'),'accept');
      note('原活动在 7 月 7 日 16:00 至 16:10 举行。查看体验券不会开始计时。');
    }else{
      const clock=el('strong',null,'digits');clock.setAttribute('role','timer');
      right.append(el('h2',d.mode==='original'?'七月七日 · 限时领取':'重温场 · 领取倒计时'),clock,
        el('p',live?'当前有效至 '+stamp(d.expiresAt):'请在结束前确认领取'));
      const take=button(right,'免费领取三天',()=>action('claim','确定领取 3 天免费密使体验吗？',
        live?'会接在已有体验之后。倒计时结束前请确认。':'现在领取立即生效，每人仅限一次。'),'accept');
      const tick=()=>{
        if(!clock.isConnected)return;
        const remaining=Math.max(0,Math.ceil((d.windowEnd-t-(ms()-clocks.get(source)))/1000));
        clock.textContent=[Math.floor(remaining/60),remaining%60].map(n=>String(n).padStart(2,'0')).join(' : ');
        if(remaining===0){take.disabled=true;note('本场结束，请刷新体验券查看领取记录。');}
        else root.setTimeout(tick,Math.min(1000,remaining*1000));
      };
      note(live?'本次多领的三天将接在原体验之后。':'现在领取立即生效，退出后仍可查看到期时间。');
      tick();
    }
    // An untouched ticket can span the live start or the replay reset.
    // Stop watching when the player opens a confirmation or leaves.
    const opening=annual(t);
    const edge=opening!==null&&opening>t?opening:d.retryAt;
    if(edge&&!d.claim&&root.setTimeout){
      root.setTimeout(()=>{if(right.isConnected)refresh();},Math.max(0,edge-t-(ms()-clocks.get(source))+50));
    }
    button(nav,'一月礼包',()=>go('snow','stationTrial',true),'snow-gift');
    button(nav,'十二月礼包',()=>go('cherub','stationTrial',true));
    button(nav,'十一月礼包',()=>go('witch','stationTrial',true));
    button(nav,'密使超能力',()=>go('envoy','stationTrial',true));
    button(nav,'刷新体验券',()=>refresh(),'quiet');
    button(nav,'返回车站',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/station-trial',draw,verify,changes:()=>false});
})(window);
