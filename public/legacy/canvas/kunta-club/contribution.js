/* Box News 83. Prices and the daily cap are local. This page exchanges
   existing personal credit only. Recovery remains in the dojo's pack. */
(function(root){
  'use strict';
  const host=root.parent,profile=()=>host.BoxAPI?.getProfile?.(),anchor=profile();
  const who=anchor?.account,owner=anchor?.visitOwner||'',hall=anchor?.visitTeamId??null;
  const item='60040002',action='exchangeTonic',key='box:club-tonic:'+who;
  let open=location.hash==='#contribution',preview=null;
  const safe=n=>Number.isSafeInteger(n)&&n>=0;
  const positive=n=>safe(n)&&n>0;
  const room=p=>p?.account===who&&(p.visitOwner||'')===owner&&(p.visitTeamId??null)===hall;
  const stamp=k=>typeof k==='string'&&/^[a-f0-9]{32}$/.test(k);
  const requestId=k=>typeof k==='string'&&/^[-_a-zA-Z0-9]{12,80}$/.test(k);
  const time=t=>safe(t)&&t<8640000000000000-28800000;
  const day=t=>new Date(t+28800000).toISOString().slice(0,10);
  const stock=p=>p.inventory.items.filter(r=>r?.[1]===item).length;
  const descriptor=b=>b?.action===action&&positive(b.teamId)&&b.itemId===item&&b.price===1&&stamp(b.ticket)&&requestId(b.requestId);
  const receipt=r=>descriptor(r)&&r.changed===true&&positive(r.server)&&typeof r.scene==='string'&&r.scene.length>0&&time(r.at)&&
    positive(r.before)&&r.after===r.before-1&&safe(r.stockBefore)&&r.stockBefore<10000&&r.stockAfter===r.stockBefore+1;
  const war=w=>w===null||typeof w?.warId==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(w.warId)&&
    time(w.at)&&w.day===day(w.at)&&(w.points===1||w.points===0);
  function valid(c,p){
    const q=c.contribution;
    if(q==null)return true; // Old handbooks and players without a membership.
    return room(p)&&room(profile())&&c.member&&positive(q.teamId)&&typeof q.teamName==='string'&&q.teamName.trim().length>0&&
      typeof q.day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(q.day)&&[q.total,q.spent,q.balance,q.daily].every(safe)&&
      q.total-q.spent===q.balance&&q.limit===10&&q.daily<=q.limit&&q.itemId===item&&q.name==='小瓶药水'&&q.energy===3&&
      q.price===1&&stamp(q.ticket)&&q.ticket!==c.ticket&&q.stock===stock(p)&&q.full===(p.inventory.items.length>=10000)&&
      war(q.war)&&(q.spent===0?q.latest===null:receipt(q.latest)&&q.latest.teamId===q.teamId&&q.latest.ticket!==q.ticket);
  }

  // A saved key can only enter the read-only lookup. Never auto-resend a debit.
  function remember(order){
    (host.BoxClubOrders??=new Map()).set(who,order);
    try{root.sessionStorage?.setItem(key,JSON.stringify(order));}catch{}
  }
  function pending(){
    let saved=host.BoxClubOrders?.get(who);
    if(saved===undefined)try{saved=JSON.parse(root.sessionStorage?.getItem(key)||'null');}catch{}
    return saved?.owner===who&&descriptor(saved.body)&&saved.body.confirmed===true&&
      positive(saved.balance)&&safe(saved.stock)?saved:null;
  }
  function receiptCheck(b){
    if(!descriptor(b))return;
    return {body:{action,teamId:b.teamId,itemId:item,price:1,ticket:b.ticket,confirmed:true,requestId:b.requestId,check:true},
      note:'本次兑换尚未核实。核对收据只读原单，不扣贡献。'};
  }
  function request(b){
    if(b?.action!==action||b.check)return;
    const p=profile(),q=preview?.quote;
    if(!room(p)||!q||q.ticket!==b.ticket||b.teamId!==q.teamId||!descriptor(b)||b.confirmed!==true||pending()||
       p.revision>preview.revision&&JSON.stringify(p.inventory.items)!==preview.items)
      throw Object.assign(Error('背包或兑换状态有变化，请刷新后再确认。'),{status:409});
    remember({owner:who,body:b,balance:q.balance,stock:q.stock});
  }
  function reject(e,b){
    if(b?.action!==action||b.requestId!==pending()?.body.requestId)return;
    if(b.check?e.code==='CLUB_MISSING':e.status>=400&&e.status<500)remember(null);
  }
  function verify(c,p,r,replayed,b){
    const saved=pending(),q=c.contribution;
    if(!room(p)||!room(profile())||!saved||!receipt(r)||typeof replayed!=='boolean'||b.check&&!replayed||
       b.confirmed!==true||r.teamId!==b.teamId||r.ticket!==b.ticket||r.requestId!==b.requestId||
       r.requestId!==saved.body.requestId||r.ticket!==saved.body.ticket||r.teamId!==saved.body.teamId||
       r.before!==saved.balance||r.stockBefore!==saved.stock)return false;
    if(!replayed){
      const prev=preview?.quote,items=p.inventory.items,last=items.at(-1);
      if(!prev||prev.ticket!==b.ticket||!q||!q.latest||q.teamId!==r.teamId||q.ticket===b.ticket||
         !Object.keys(r).every(k=>q.latest[k]===r[k])||q.total!==prev.total||q.spent!==prev.spent+1||
         q.day!==prev.day||q.daily!==prev.daily||q.balance!==r.after||q.stock!==r.stockAfter||
         c.scene!==r.scene||c.server!==r.server||p.revision<=preview.revision||
         last?.[0]!==q.name||last[1]!==item||last[2]!==3||JSON.stringify(items.slice(0,-1))!==preview.items)return false;
    }
    remember(null);return true;
  }
  function entry(ui,stamp){
    const c=ui.source.club;
    if(c.member&&typeof ui.lookup==='function'&&'contribution'in c)
      ui.button(stamp,pending()?'换药待核对':'堂战贡献 · 换药',()=>{open=true;ui.refresh();},'accept club-credit-link');
  }
  function draw(ui){
    const {$,source,button,check,lookup,go,el,nav,list,note,refresh,redisplay}=ui;
    const {profile:p,club:c,receipt:r,replayed}=source,q=c.contribution,saved=pending();
    preview=null;
    if(!open||typeof lookup!=='function'||!c.member||!('contribution'in c)){
      $('title').textContent='昆塔手册';return false;
    }
    $('title').textContent='昆塔手册 · 堂战贡献';
    const left=el('section',null,'club-totals'),right=el('section',null,'club-tonic');
    if(q){
      const earned=q.war?(q.war.points?'个人贡献 +1':'当日已满，贡献 +0'):'还没有实战记录';
      left.append(el('strong',q.teamName),el('span','本次入堂 · 可用贡献'),
        el('b',q.balance,'club-balance'),el('p','累计 '+q.total+'　已用 '+q.spent),
        el('p','今天各堂合计 '+q.daily+' / '+q.limit),
        el('small',q.war?'最近实战 · '+q.war.day:'最近实战'),el('span',earned));
    }else{
      left.append(el('strong','还未加入堂'),el('p','昆塔会令牌和堂籍分开。'),el('p','到堂花名册申请加入，再来查看自己的贡献。'));
      button(left,'堂花名册',()=>go('teams','kuntaClub'),'quiet');
    }
    const bottle=el('img'),top=el('header'),label=el('div'),actions=el('div',null,'club-actions');
    bottle.src='../../UI/item/small-potion.svg';bottle.alt='';
    label.append(el('strong','小瓶药水 · 补充精力'),el('p','1 点贡献换 1 瓶　｜　背包 '+stock(p)+' 瓶'));
    top.append(bottle,label);right.append(top);
    right.append(el('p',c.guard?'在自己的道场行囊手动使用，每瓶最多恢复 3 点精力。':'可先换药。使用前需去密道找铁甲守卫，登记隐卫。'));
    const shown=r?.action===action?r:q?.latest;
    if(shown){
      const title=r?.action===action?(replayed?'原单':'已换 1 瓶'):'上次换药';
      right.append(el('div',title+' · '+day(shown.at)+' · 第 '+shown.server+' 站\n可用贡献 '+shown.before+' → '+shown.after+'　药水 '+shown.stockBefore+' → '+shown.stockAfter+' 瓶','club-receipt'));
    }else right.append(el('div','兑换只扣可用贡献。累计贡献与堂金币不变。','club-receipt'));
    if(saved)button(actions,'核对原单',()=>lookup(saved.body),'accept');
    else if(q)button(actions,'兑换 1 瓶',()=>{
      preview={quote:q,revision:p.revision,items:JSON.stringify(p.inventory.items)};
      check('确认用 1 点贡献兑换 1 瓶小瓶药水？\n'+q.teamName+' · 可用贡献 '+q.balance+' → '+(q.balance-1)+
        '\n背包药水 '+q.stock+' → '+(q.stock+1)+' 瓶',
        {action,teamId:q.teamId,itemId:item,price:1,ticket:q.ticket,confirmed:true},
        '本机兑换只扣本堂可用贡献。药水入包，使用时另行确认。');
    },'accept',q.full||q.balance<1);
    button(actions,c.guard?'道场行囊':'找铁甲守卫',()=>c.guard?go('pack','kuntaClub',true):go('guard','kuntaClub'),'quiet');
    right.append(actions);list.append(left,right);
    if(q)button(nav,'去本堂打堂战',()=>go('war-'+q.teamId,'kuntaClub',true),'quiet');
    button(nav,'刷新余额',refresh,'quiet');
    button(nav,'返回手册',()=>{open=false;redisplay();},'quiet');
    button(nav,'合上手册',()=>go(),'quiet');
    const hint=saved?'上笔兑换尚未核实。核对原单不会再扣贡献。':
      r?.action===action?(replayed?'只核对了原单。上方余额与背包为当前值。':'小瓶药水已放入普通道具，尚未使用。'):
      !q?'加入堂后，实战、在线或捐赠可得贡献。':
      q.full?'普通道具已满，请先整理背包。':
      q.balance<1?'可用贡献不足。实际交手可得贡献，只报名不计。':'离堂后本堂贡献作废，今日已得次数不重置。';
    note(hint);
    $('rules').textContent='本机规则 · 堂战实际交手每场 +1，胜负不限。与在线、捐赠合计每天至多 10 点。小瓶药水每瓶 1 点。';
    return true;
  }
  root.BoxClubContribution={valid,verify,request,reject,stock,receiptCheck,entry,draw};
})(window);
