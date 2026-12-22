(function(root){
  'use strict';
  const zone=8*3600000,weekMs=7*86400000,origin=Date.UTC(1970,0,5)-zone;
  const monday=t=>origin+Math.floor((t-origin)/weekMs)*weekMs;
  const stamp=t=>new Date(t+zone).toISOString().slice(5,16).replace('T',' ');
  const valid=n=>Number.isSafeInteger(n)&&n>=0;
  const ticket=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
  function wage(r,t){
    return !!r&&r.action==='wage'&&typeof r.id==='string'&&r.id.length>0&&typeof r.requestId==='string'&&
      ticket(r.ticket)&&r.amount===5000&&valid(r.before)&&r.after===r.before+5000&&r.after<=1e9&&
      valid(r.claimedAt)&&r.claimedAt<=t&&r.week===monday(r.claimedAt);
  }
  function warrior(r,t){
    return r&&r.action==='warrior'&&typeof r.id==='string'&&r.id&&typeof r.requestId==='string'&&r.requestId&&
      ticket(r.ticket)&&r.itemId==='10254'&&r.name==='超人勇士帽'&&r.changed===true&&
      valid(r.claimedAt)&&r.claimedAt<=t&&r.week===monday(r.claimedAt);
  }
  function verify({profile:p,serverTime:t,envoy:d,receipt:r,replayed},body){
    if(!d||!valid(t)||!valid(p.coins)||p.account!==d.account||p.server!==d.server||p.scene!==d.scene||
       typeof d.enrolled!=='boolean'||!ticket(d.ticket)||d.week!==monday(t)||d.resetAt!==d.week+weekMs||d.amount!==5000||
       d.expiresAt!==null&&(!valid(d.expiresAt)||d.expiresAt<=t)||
       d.wage!==null&&(!wage(d.wage,t)||d.wage.week!==d.week)||
       d.available!==(d.expiresAt!==null&&d.wage===null))return false;
    const c=d.cap;
    if(!c||!ticket(c.ticket)||typeof c.listed!=='boolean'||!Array.isArray(p.inventory?.caps)||
       c.owned!==p.inventory.caps.some(v=>String(v?.[0])==='10254')||
       c.claim!==null&&(!warrior(c.claim,t)||!c.owned)||
       c.available!==(d.expiresAt!==null&&!c.owned&&!c.claim&&!c.listed))return false;
    if(!body)return !r;
    if(body.action==='warrior'){
      return typeof replayed==='boolean'&&warrior(r,t)&&r.ticket===body.ticket&&r.week===body.week&&c.claim&&
        ['id','requestId','week','ticket','claimedAt'].every(k=>c.claim[k]===r[k])&&
        (replayed||r.week===d.week&&r.claimedAt===t&&d.expiresAt!==null);
    }
    if(!wage(r,t)||r.ticket!==body.ticket||r.week!==body.week||typeof replayed!=='boolean')return false;
    if(r.week===d.week&&(!d.wage||!['id','requestId','before','after','ticket','claimedAt'].every(k=>d.wage[k]===r[k])))return false;
    return replayed||r.week===d.week&&d.ticket===r.ticket&&r.claimedAt===t&&p.coins===r.after&&d.expiresAt!==null;
  }
  function draw({source,el,list,nav,note,button,check,go,refresh}){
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
    const cap=el('section',null,'warrior'),gift=d.cap;
    cap.append(el('h2','八月密使赠礼'),el('div',null,'cap-art'),el('strong','超人勇士帽'),
      el('p',gift.claim?'已领于 '+stamp(gift.claim.claimedAt):gift.owned?'背包已有这顶帽子':gift.listed?'请先从市场收回':'8 月 10 日至 29 日'));
    if(gift.owned)button(cap,'去背包试戴',()=>go('10254','envoy',true),'accept');
    else button(cap,'免费领帽',()=>check('把超人勇士帽放进自己的背包吗？',
      {action:'warrior',week:d.week,ticket:gift.ticket,confirmed:true},
      '本地重温，每人一顶。保留原装扮，不扣盒晶，不加商城积分。'),'accept',!gift.available);
    list.append(card,pay,cap);
    note(receipt?.action==='warrior'?(replayed?'已查到原收据。':'超人勇士帽已放进背包。')+'点「去背包试戴」可以换装。':
      receipt?(replayed?'原收据':'周薪已到账')+'　·　盒币 '+receipt.before+' → '+receipt.after:
      d.wage?'本周已领取 5000 盒币。下次换周 '+stamp(d.resetAt)+'。':
      !d.expiresAt?'领取免费体验后，记得回来领本周的盒币。':
      p.coins>1e9-5000?'余额即将超出上限，先整理一下盒币吧。':'本周还没有领取，体验有效期内别错过啦！');
    button(nav,d.enrolled?'去使命之塔':'去密道当隐卫',()=>go(d.enrolled?'tower':'guard','envoy',true));
    if(d.enrolled){
      button(nav,'去隐卫道场',()=>go('dojo','envoy',true));
      button(nav,'隐卫经验卡',()=>go('envoyCard','envoy',true));
    }
    button(nav,'刷新礼包',()=>refresh(),'quiet');
    button(nav,'返回场景',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/envoy',draw,verify,watch:p=>[p.coins,p.visitOwner,p.visitTeamId,p.inventory?.caps]});
})(window);
