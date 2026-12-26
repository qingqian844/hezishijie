(function(root){
  'use strict';
  const span=86400000,zone=8*3600000,days=[1,2,4];
  const day=t=>Math.floor((t+zone)/span)*span-zone;
  const stamp=n=>Number.isSafeInteger(n)&&n>=0;
  const ticket=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
  const until=t=>new Date(t+zone).toISOString().slice(0,16).replace('T',' ');
  function verify({profile:p,trial:d,serverTime:t,receipt:r,replayed},body){
    if(!d||p.scene!=='4'||p.visitOwner||p.visitTeamId!=null||d.scene!==p.scene||
       d.account!==p.account||d.server!==p.server||!stamp(t)||d.day!==day(t)||!ticket(d.ticket)||
       !Array.isArray(d.days)||d.days.length!==3||!days.every((n,i)=>n===d.days[i])||
       !Array.isArray(d.claims)||d.claims.length>3||d.start!==(d.claims[0]?.day??null)||
       d.slot!==(d.start===null?0:Math.min(3,(d.day-d.start)/span)))return false;
    let previous=-1,previousEnd=0,end=null;
    for(const c of d.claims){
      if(!c||c.action!=='claim'||!ticket(c.ticket)||!stamp(c.slot)||c.slot>=3||c.slot<=previous||
         previous<0&&c.slot!==0||typeof c.id!=='string'||!c.id||typeof c.requestId!=='string'||!c.requestId||
         !stamp(c.claimedAt)||c.claimedAt>t||day(c.claimedAt)!==c.day||c.day!==d.start+c.slot*span||
         c.days!==days[c.slot]||!stamp(c.from)||c.expiresAt!==c.from+c.days*span)return false;
      if(c.from<previousEnd)return false;
      previous=c.slot;previousEnd=c.expiresAt;
    }
    const slices=d.claims.slice();
    if(d.flightPasses!==undefined){
      if(!Array.isArray(d.flightPasses)||!d.flightPasses.length)return false;
      let previousDay=-Infinity;
      for(const pass of d.flightPasses){
        if(!pass||!stamp(pass.claimedAt)||pass.claimedAt>t||!stamp(pass.from)||
           day(pass.claimedAt)<=previousDay||pass.expiresAt!==pass.from+span)return false;
        previousDay=day(pass.claimedAt);slices.push(pass);
      }
    }
    if(d.homework!==undefined){
      if(!Array.isArray(d.homework)||!d.homework.length)return false;
      for(const pass of d.homework){
        if(!pass||!stamp(pass.claimedAt)||pass.claimedAt>t||!stamp(pass.from)||pass.expiresAt!==pass.from+3*span)return false;
        slices.push(pass);
      }
    }
    if(d.station!==undefined){
      const s=d.station;
      if(!s||!stamp(s.claimedAt)||s.claimedAt>t||!stamp(s.from)||s.expiresAt!==s.from+3*span)return false;
      slices.push(s);
    }
    for(const c of slices.sort((a,b)=>a.from-b.from)){
      if(c.from!==Math.max(end??0,c.claimedAt))return false;
      end=c.expiresAt;
    }
    if(d.expiresAt!==end||d.active!==(end!==null&&t<end)||
       d.available!==(d.slot<3&&previous<d.slot))return false;
    if(!body)return !r;
    const claim=d.claims.find(c=>c.requestId===body.requestId);
    return !!claim&&r?.slot===body.slot&&r.day===body.day&&r.ticket===body.ticket&&
      ['id','action','slot','ticket','day','days','claimedAt','from','expiresAt','requestId'].every(k=>claim[k]===r[k])&&
      typeof replayed==='boolean'&&(replayed||r.claimedAt===t&&d.slot===r.slot&&!d.available);
  }
  function draw({source,list,nav,el,note,button,go,check,refresh}){
    const {trial:d,receipt,replayed}=source;
    const banner=el('p',d.active?'密使体验中　·　有效至 '+until(d.expiresAt):d.expiresAt?'本次体验已到期':'连领三天，一共体验七天！','ribbon');
    const cards=el('div',null,'calendar');
    list.append(banner,cards);
    button(list,'密使最新礼包',()=>go('envoy','dreamTrial',true),'gifts');
    for(const [i,n] of days.entries()){
      const taken=d.claims.some(c=>c.slot===i),available=d.available&&i===d.slot;
      const card=el('section',null,'date'+(available?' available':taken?' taken':''));
      card.append(el('h2','8 月 '+(i+3)+' 日'),el('strong',n+' 天'),el('span','密使体验'));
      if(available){
        const copy=i===0?'现在领取 1 天免费体验吗？领取后，明天和后天各有一次领取机会。':
          '现在领取 '+n+' 天免费体验吗？'+(d.active?'会接在剩余时间之后。':'从领取时刻开始计时。');
        button(card,'领取 '+n+' 天',()=>check(copy,{action:'claim',slot:i,day:d.day,ticket:d.ticket,confirmed:true},
          '本地活动体验，免费领取，不会自动续期。'),'collect');
      }else card.append(el('b',taken?'已领取':i<d.slot?'已错过':i===d.slot+1?'明天再来':'后天再来','stamp'));
      cards.append(card);
    }
    const message=receipt?(replayed?'原收据':'领取成功')+' · 密使体验 '+receipt.days+' 天':
      d.slot===3?'本轮领取已结束':d.available?'点击今天的日期领取密使体验':'今天已领过了';
    note(message+'。'+(d.active?'回小家扎泡泡，每颗可得 5 至 10 个梦想之翼。':'普通果泡每颗可得 1 至 5 个梦想之翼。'));
    button(nav,'八折购物',()=>go('sale','dreamTrial',true),'accept');
    button(nav,'回小家扎泡泡',()=>go('bubbles','dreamTrial',true));
    button(nav,'去农场翻牌',()=>go('luckyFarm','dreamTrial',true));
    button(nav,'去精灵闯关',()=>go('course','dreamTrial',true));
    button(nav,'刷新日历',()=>refresh(),'quiet');
    button(nav,'返回城东',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/dream-trial',draw,verify,changes:()=>false});
})(window);
