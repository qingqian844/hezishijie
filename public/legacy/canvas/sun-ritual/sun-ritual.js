(function(root){
  'use strict';
  const wallet=root.parent.BoxCrystals,scope=wallet?.capture?.();
  const valid=n=>Number.isSafeInteger(n)&&n>=0;
  const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
  const normalId=id=>id.replace(/^([a-f0-9]{8})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{12})$/,'$1-$2-$3-$4-$5');
  const digest=t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t);
  const owned=rows=>rows.some(r=>['sunbottle','10258'].includes(String(r[0])));
  const count=rows=>rows.filter(r=>Array.isArray(r)&&(r.length===2||r.length===3&&r[2]===3)&&
    (r[1]===12151||r[1]==='12151')).length;
  const gifts={spirit:[['spring','蓝泉水',1]],guard:[['60040001','中瓶药水',1]],
    bundle:[['seedBaby','种子娃娃精灵蛋',1],['spring','蓝泉水',2],['leaf','青草露',2],
      ['60040001','中瓶药水',2],['60040005','人参叶',2]]};
  function receipt(r){
    if(!r||typeof r.requestId!=='string'||!uuid(normalId(r.requestId))||!digest(r.ticket)||
       !['1','4'].includes(r.scene)||!valid(r.server)||!valid(r.year)||r.year<2012||!valid(r.time)||
       ![r.before,r.after,r.stonesBefore,r.stonesAfter].every(valid))return false;
    if(r.action==='claim')return r.hat==='sunbottle'&&r.spent===0&&!r.payment&&r.after===r.before&&
       r.stonesAfter===r.stonesBefore&&valid(r.earnedYear);
    const pack=gifts[r.gift];
    if(!Array.isArray(pack)||!Array.isArray(r.gifts)||r.gifts.length!==pack.length||
       !pack.every(([id,name,count],i)=>r.gifts[i]?.id===id&&r.gifts[i].name===name&&r.gifts[i].count===count)||
       r.spent!==5||r.stonesAfter!==r.stonesBefore-5)return false;
    if(r.action==='gift')return r.after===r.before+5&&r.gift!=='bundle'&&!r.payment&&!r.eggId;
    const pay=r.payment;
    return r.action==='bundle'&&r.gift==='bundle'&&r.after===r.before+50&&uuid(r.eggId)&&uuid(pay?.id)&&
      pay.kind==='shopPurchase'&&pay.itemId==='sun-ritual:'+r.year&&pay.requestId===normalId(r.requestId)&&
      pay.currency==='crystals'&&pay.crystalsSpent===79&&valid(pay.balanceBefore)&&valid(pay.balanceAfter)&&
      pay.balanceAfter===pay.balanceBefore-79&&valid(pay.walletRevision);
  }
  function verify({profile:p,sunRitual:s,serverTime:t,boxCrystals:w,receipt:r,replayed},b){
    if(!s||!w||p.visitOwner||p.visitTeamId!=null||!['1','4'].includes(s.scene)||s.account!==p.account||
       s.server!==p.server||s.scene!==p.scene||!valid(t)||!valid(s.year)||!digest(s.ticket)||
       ![s.turns,s.stones,s.points,w.balance,w.revision].every(valid)||s.cost!==5||s.price!==79||
       s.goal!==1000||s.hat!=='sunbottle'||s.stones!==count(p.inventory.items)||!Array.isArray(p.inventory.caps)||
       s.hasHat!==owned(p.inventory.caps)||!['locked','ready','claimed','full','owned','reserved'].includes(s.prize)||
       s.prize==='ready'&&(!valid(s.qualified)||s.hasHat)||typeof s.space!=='boolean'||typeof s.needsStarter!=='boolean'||
       s.latest!==null&&!receipt(s.latest))return false;
    const y=new Date(t+28800000).getUTCFullYear(),start=Date.UTC(y,7,23)-28800000,end=start+604800000;
    if(y!==s.year)return false;
    if(y>=2012&&t>=start&&t<end){
      if(s.week?.year!==y||s.week.start!==start||s.week.end!==end)return false;
    }else if(s.week!==null)return false;
    if(!b)return !r;
    if(typeof replayed!=='boolean'||!receipt(r)||r.ticket!==b.ticket||r.action!==b.action||r.requestId!==b.requestId||
       r.action==='gift'&&b.gift!==r.gift||r.action==='bundle'&&(b.price!==79||b.currency!=='crystals'||
       r.payment.balanceBefore!==b.expectedBalance||r.payment.walletRevision!==b.walletRevision+1))return false;
    return replayed||r.after===s.points&&s.latest?.requestId===r.requestId&&s.stones===r.stonesAfter&&
      r.scene===p.scene&&r.server===p.server&&r.year===s.year&&r.time===t&&
      (r.gift!=='guard'&&r.gift!=='bundle'||p.inventory.items.filter(item=>item[1]==='60040001'&&item[2]===3).length>=(r.gift==='guard'?1:2))&&
      (r.gift!=='bundle'||p.inventory.items.filter(item=>item[1]==='60040005'&&item[2]===3).length>=2)&&
      (r.action!=='claim'||s.hasHat&&s.prize==='claimed')&&
      (!r.payment||w.balance===r.payment.balanceAfter&&w.revision===r.payment.walletRevision);
  }
  let selected='spirit',accepted=null;
  function draw({$,source,list,nav,el,button,note,check,go,redisplay,refresh}){
    const {sunRitual:s,profile:p,boxCrystals:w,receipt:r,replayed}=source;
    if(r?.payment&&scope&&accepted!==source){
      accepted=source;
      if(!wallet.accept?.({boxCrystals:w,profile:p},scope))wallet.refresh?.()?.catch(()=>{});
    }
    const image=(src,alt='')=>{const img=el('img');img.src=src;img.alt=alt;return img;};
    const enter=v=>()=>go(v,'sunRitual',true);
    const confirm=(action,text,label,fields={})=>{
      check(text,{action,confirmed:true,ticket:s.ticket,...fields},'请核对花费。点「再想想」可以取消本次操作。');
      list.querySelector('.check').querySelector('.accept').textContent=label;
    };
    $('place').textContent=s.scene==='1'?'中央车站':'巴拉布城东';
    const line=el('div',null,'summary'),bag=el('div',null,'wallet'),meter=el('div',null,'meter'),prize=el('div',null,'reward');
    bag.append(image('../../UI/item/12151.svg'),el('b','日光石　'+s.stones),el('b','盒　晶　'+w.balance));
    const bar=el('progress');bar.max=s.goal;bar.value=Math.min(s.goal,s.points);bar.setAttribute('aria-label','终奖进度');
    meter.append(el('b',s.year+' 年日光值　'+s.points+' / '+s.goal),bar);
    prize.append(image('../mall/assets/wear/custom/sunbottle/s.png','日光瓶'));
    const labels={claimed:s.hasHat?'去戴日光瓶':'日光瓶已领',locked:'千点奖 · 日光瓶',ready:'领取日光瓶',full:'请整理盒帽栏',owned:'查看日光瓶',reserved:'盒帽在摊位上'};
    button(prize,labels[s.prize],s.hasHat?enter('hat'):()=>confirm('claim',
      '已在 '+s.qualified+' 年攒到 1,000 点日光值。\n领取本机推定终奖「日光瓶」？每个角色只领一次。\n保留全部日光值，不消耗日光石和盒晶。','确认领取'),
      s.prize==='ready'?'accept':'quiet',!s.hasHat&&s.prize!=='ready');
    line.append(bag,meter,prize);
    const ordinary=el('section',null,'panel'),bundle=el('section',null,'panel bundle');
    for(const [box,title,n] of [[ordinary,'普通礼物',5],[bundle,'超值礼包',50]]){
      const h=el('h2',title);h.append(el('span','日光值 +'+n));box.append(h);
    }
    const choices=el('div',null,'choices');
    for(const [id,label,src] of [['spirit','精灵 · 蓝泉水','spirit-learning/spring-v1.svg'],['guard','隐卫 · 中瓶药水','item/medium-potion.svg']]){
      const b=button(choices,'',()=>{selected=id;redisplay();});
      b.setAttribute('aria-label',label);b.append(image('../../UI/'+src),el('span',label));b.setAttribute('aria-pressed',String(id===selected));
    }
    ordinary.append(choices,el('small','任选一件　·　5 颗日光石'));
    const unavailable=!s.week||s.stones<5;
    button(ordinary,'兑换礼物',()=>confirm('gift',
      '用 5 颗日光石换「'+gifts[selected][0][1]+'」一份，不扣盒晶。\n日光石　'+s.stones+' → '+(s.stones-5)+
      '　　 日光值　'+s.points+' → '+(s.points+5),'确认用 5 颗日光石',{gift:selected}),'accept',unavailable);
    const kit=el('div',null,'kit');
    kit.append(image('../../map/spirit/seedBaby.png'),el('span','种子娃娃精灵蛋 ×1　蓝泉水 ×2\n青草露 ×2　中瓶药水 ×2　人参叶 ×2'));
    bundle.append(kit,el('small','5 颗日光石 ＋ 79 盒晶'));
    const reason=s.needsStarter?'先去精灵小屋领初始蛋':!s.space?'请先整理精灵仓库':w.balance<79?'还差 '+(79-w.balance)+' 盒晶':'';
    button(bundle,'兑换超值礼物',()=>confirm('bundle',
      '花费 5 颗日光石和 79 盒晶，领取种子娃娃精灵蛋，\n另有蓝泉水、青草露、中瓶药水和人参叶各 2 份。\n日光石　'+s.stones+' → '+(s.stones-5)+
      '　　 盒晶　'+w.balance+' → '+(w.balance-79)+'\n日光值　'+s.points+' → '+(s.points+50)+'，精灵蛋送入孵化箱。','确认花 79 盒晶和 5 颗日光石',
      {price:79,currency:'crystals',expectedBalance:w.balance,walletRevision:w.revision}),'pay',unavailable||!!reason);
    list.append(line,ordinary,bundle);
    const last=r||s.latest;
    const summary=last&&(last.action==='claim'?'日光瓶已放进公民背包。':last.action==='gift'?
       last.gifts[0].name+' ×1，日光值 +5。':'超值礼包已发放，日光值 +50，种子娃娃蛋等你孵化。');
    const tip=!s.week?'本期未开放，收好的日光石继续保留。':s.prize==='ready'?'终奖已达成，记得领日光瓶。':
      s.stones<5?'还差 '+(5-s.stones)+' 颗日光石，点「找好友」去车库或农场。':'先选想要的礼物，再核对数量。';
    const clue=last?(r?replayed?'已核对原收据，未重复扣除。':'兑换成功 · ':'上次 · ')+summary:tip;
    note(clue+(!s.week&&last?'　'+tip:reason&&s.week&&s.stones>=5?'　超值礼包 · '+reason+'。':''));
    if(s.scene==='4'){
      // An older game tab can load the new page but cannot handle this journey.
      const ready=!!root.parent.BoxGame?.magicBeansUrl;
      button(nav,ready?'魔力豆的信':'刷新游戏读信',()=>go('beans','magicBeans',true),'bean-link',!ready);
    }
    button(nav,'找好友',enter('friends'));
    button(nav,'去蝴蝶之家',enter('farm'));
    button(nav,s.needsStarter?'去精灵小屋':'看孵化箱',enter(s.needsStarter?'nursery':'incubator'));
    if(last?.gift==='guard'||last?.gift==='bundle')button(nav,'中瓶药水',enter('potion'));
    if(last?.gift==='spirit'||last?.gift==='bundle')button(nav,'蓝泉水',enter('spring'));
    button(nav,s.scene==='1'?'去巴拉布城东':'去中央车站',enter('other'));
    button(nav,'刷新',refresh,'quiet');button(nav,'返回',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/sun-ritual',verify,draw,watch:p=>[p.inventory?.items,p.inventory?.caps,p.inventory?.spirits]});
})(window);
