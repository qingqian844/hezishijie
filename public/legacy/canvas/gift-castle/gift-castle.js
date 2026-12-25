(function(root){
  'use strict';
  const day=86400000,zone=28800000,price=8;
  const midnight=t=>Math.floor((t+zone)/day)*day-zone;
  const date=t=>new Date(t+zone);
  const short=t=>(date(t).getUTCMonth()+1)+'月'+date(t).getUTCDate()+'日';
  const shelf=[
    ['princessWand','公主魔法棒',40,'../../UI/item/magic-princess.svg'],
    ['sparkler','烟花棒',10,'../../UI/item/magic-sparkler.svg'],
    ['spotlight','聚光灯',20,'../../UI/item/spotlight.svg'],
    ['bubblegum','泡泡糖',20,'../../UI/item/bubblegum.svg'],
    ['libao','礼炮',40,'../alchemy/assets/items/libao.png'],
    ['qingteng','竹蜻蜓',10,'../alchemy/assets/items/qingteng.png'],
    ['bianbiandou','百变豆',20,'../alchemy/assets/items/bianbiandou.png']
  ];
  const known=id=>shelf.some(r=>r[0]===id);
  const count=(p,id)=>p.inventory.items.reduce((n,row)=>Array.isArray(row)&&row[1]===id?n+(row[3]??1):n,0);
  const whole=n=>Number.isSafeInteger(n)&&n>=0;
  const valid=t=>whole(t)&&t<8e15;
  const ticket=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
  const compact=s=>typeof s==='string'?s.replaceAll('-','').toLowerCase():'';
  function calendar(c,time){
    const a=c.dayStart,first=Date.UTC(date(time).getUTCFullYear(),4,31)-zone;
    if(a!==midnight(time)||!Array.isArray(c.days)||!whole(c.free)||c.free>2||!whole(c.paid))return false;
    const annual=a>=first&&a<first+7*day;
    if(annual?c.mode!=='annual'||c.start!==first:!['ready','replay'].includes(c.mode))return false;
    if(c.mode==='ready')return c.start===null&&!c.days.length&&!c.free&&!c.paid&&!c.left&&c.last===null;
    if(!valid(c.start)||c.start!==midnight(c.start)||a<c.start||a>=c.start+7*day||
      c.days.length!==7||c.left!==Math.max(0,c.limit-c.free))return false;
    if(!c.days.every((v,i)=>v.day===c.start+day*i&&whole(v.free)&&v.free<=2&&whole(v.paid)&&
       (!v.paid||v.free>0)&&(v.day<=a||!v.free&&!v.paid)))return false;
    const today=c.days[(a-c.start)/day],last=c.last;
    if(today.free!==c.free||today.paid!==c.paid)return false;
    return c.free?last&&known(last.item)&&valid(last.at)&&last.at>=a&&last.at<=time&&
      (last.action==='claim'||last.action==='extra'&&c.paid>0):last===null;
  }
  function verify(source,body,same){
    const {castle:c,boxCrystals:w,profile:p,receipt:r,serverTime:t,replayed}=source;
    if(!c||!same(c)||c.scene!=='1'||!valid(t)||!ticket(c.ticket)||c.price!==price||
       c.trialEnd!==null&&(!valid(c.trialEnd)||c.trialEnd<=t)||c.limit!==(c.trialEnd?2:1)||
       !whole(c.left)||!calendar(c,t)||!whole(c.balance)||!whole(c.revision)||
       c.balance!==w?.balance||c.revision!==w.revision||!whole(w.mallPoints)||
       !Array.isArray(c.stock)||c.stock.length!==shelf.length||!c.stock.every(({id,name,price,count:n},i)=>{
         const row=shelf[i];
         return row[0]===id&&row[1]===name&&row[2]===price&&whole(n)&&n<=1000000&&count(p,id)===n;
       }))return false;
    if(!body)return !r;
    if(!r||!r.id||r.changed!==(body.action!=='start')||typeof replayed!=='boolean'||!valid(r.at)||r.at>t||r.dayStart!==midnight(r.at)||
       !['ticket','dayStart','price','item','confirmed'].every(k=>body[k]===r[k]))return false;
    if(r.action==='start')return r.mode==='ready'&&r.item===null&&r.slot===1&&r.price===0&&!r.payment&&
      (replayed||c.mode==='replay'&&c.start===r.dayStart&&c.left===c.limit);
    const extra=r.action==='extra',bill=r.payment;
    if(!known(r.item)||!['annual','replay'].includes(r.mode)||r.price!==(extra?price:0)||
       !whole(r.before)||r.after!==r.before+1||r.after>1000000||!whole(r.slot)||r.slot<1)return false;
    if(extra){
      if(bill?.kind!=='shopPurchase'||!bill.id||bill.currency!=='crystals'||bill.crystalsSpent!==price||
         bill.itemId!=='giftCastle:'+r.item||bill.mallPointsAwarded||compact(bill.requestId)!==compact(r.requestId)||
         !whole(bill.balanceBefore)||!whole(bill.balanceAfter)||bill.balanceAfter!==bill.balanceBefore-price||
         !whole(bill.walletRevision)||!bill.walletRevision||!valid(bill.createdAt)||midnight(bill.createdAt)!==r.dayStart||
         !replayed&&(bill.balanceAfter!==c.balance||bill.walletRevision!==c.revision||c.left!==0))return false;
    }else if(bill||r.slot>2)return false;
    return replayed||r.dayStart===c.dayStart&&r.mode===c.mode&&r.slot===(extra?c.paid:c.free)&&
      c.last?.item===r.item&&c.last.at===r.at&&c.last.action===r.action&&count(p,r.item)===r.after;
  }
  const wallet=root.parent.BoxCrystals,scope=wallet?.capture?.(),owner={};
  root.addEventListener('pagehide',()=>wallet?.close?.({owner}),{once:true});
  root.BoxCounter({
    path:'/api/gift-castle',verify,
    changes:(source,body)=>body.action!=='start',
    draw({$,source,body,list,nav,el,note,button,check,go,refresh}){
      const {castle:c,receipt:r,replayed}=source;
      if(scope&&!wallet.accept?.({boxCrystals:source.boxCrystals},scope))wallet.refresh?.()?.catch(()=>{});
      const ready=c.mode==='ready',extra=!ready&&c.left===0;
      const gift=id=>c.stock.find(row=>row.id===id);
      const visible=ready?'手动重温':c.mode==='annual'?'六一活动':'本机重温';
      const number=ready?'连续 7 个自然日':short(c.start)+' — '+short(c.start+6*day);
      const stage=el('section',null,'castle'),art=el('img');
      art.src='castle.svg?v=video-600';art.alt='';
      stage.append(el('b',visible),art,el('strong',number),
        el('span',ready?'从今天开始记次数':(c.limit===2?'密使':'今日')+'免费还剩 '+c.left+' / '+c.limit+' 次'));
      const side=el('div',null,'counter'),week=el('ol',null,'week');
      week.setAttribute('aria-label','七天领取记录');
      for(let i=0;i<7;i++){
        const v=c.days[i],d=v?.day??c.dayStart+day*i,n=v?v.free+v.paid:0,today=d===c.dayStart;
        const stamp=el('li',null,today?'today':n?'marked':'');
        stamp.append(el('span',short(d)),el('b',n?'已领 '+n:today?'今天':d<c.dayStart?'未领':'第 '+(i+1)+' 天'));
        week.append(stamp);
      }
      const picks=el('div',null,'picks');
      const form=(action,item=null)=>({action,item,dayStart:c.dayStart,ticket:c.ticket,price:action==='extra'?price:0,confirmed:true});
      for(let i=0;i<c.stock.length;i++){
        const row=c.stock[i],{id,name,count:n}=row;
        const label=extra?'加领'+name:'免费领取'+name;
        const choose=()=>{
          const loadout='背包中 '+n+' → '+(n+1)+' 件';
          if(extra)check('花 8 盒晶加领一次，立即领取'+name+' × 1？\n'+
            '盒晶余额 '+c.balance+' → '+(c.balance-price)+'　·　'+loadout+
            '\n同款在魔法商城只需 '+row.price+' 盒币，也可等下次免费机会。',form('extra',id),
            '本机自选礼物。加领不会增加商城积分，确认后才会扣盒晶。');
          else check('免费领取'+name+' × 1？\n'+loadout+'\n今天的免费次数 '+c.left+' → '+(c.left-1),
            form('claim',id),'这份礼物不扣盒晶。选好后会放进道具背包。');
        };
        const tile=button(picks,'',choose,'gift',ready||extra&&c.balance<price||n===1000000);
        tile.setAttribute('aria-label',label);
        const icon=el('img');icon.src=shelf[i][3];icon.alt='';
        tile.append(icon,el('strong',name),el('small',n===1000000?'背包已满':ready?'重温后可领':extra?'加领 · 8 盒晶':'免费领 1 件'));
      }
      const purse=el('div',null,'purse');
      purse.append(el('span','我的盒晶'),el('strong',String(c.balance)),el('small','今天加领 '+c.paid+' 次'));
      picks.append(purse);side.append(week,picks);list.className='gifts';list.append(stage,side);
      if(ready)button(nav,'开始七天重温',()=>check('从今天起重温礼物城堡？\n'+short(c.dayStart)+'至'+short(c.dayStart+6*day)+'，每天北京零点刷新。',form('start'),
        '开始重温免费。错过的次数不结转，与六一活动共用当天次数。'),'accept');
      const owned=r?.item&&gift(r.item)?.count?gift(r.item):gift(c.last?.item);
      if(owned?.count)button(nav,'去背包找'+owned.name,()=>go(owned.id,'castle-gift',true),'accept');
      if(extra&&wallet?.open)button(nav,'兑换盒晶',()=>wallet.open({owner,onClose:refresh}));
      button(nav,'刷新',refresh);button(nav,'返回车站',()=>go(),'quiet');
      let message=ready?'六一活动在 5 月 31 日至 6 月 6 日，平时可自己开启七天重温。':
        extra?'免费次数已用完。可等下次免费机会，或选一件礼物，用 8 盒晶加领一次。':'点一件礼物免费领取。普通小盒子每天 1 次，密使每天 2 次。';
      if(body&&r.item){
        const cost=r.payment?'　盒晶 '+r.payment.balanceBefore+' → '+r.payment.balanceAfter:'　免费';
        message=(replayed?'已核对原收据':'已放入背包')+'　'+gift(r.item).name+' × 1'+cost+'\n'+
          (ready?'本轮已经结束，重温可从今天开始。':extra?'今天的免费机会已用完，加领一次需 8 盒晶。':'今天还可免费领 '+c.left+' 次。');
      }
      if(body&&r.action==='start'&&replayed)message='已核对原收据。'+message;
      note(message);
      $('rules').textContent='北京时间零点刷新　·　原奖品清单未找到，本机可从七种魔法道具中自选一件';
    }
  });
})(window);
