(function(root){
  'use strict';
  const names={bronze:'铜宝箱',silver:'银宝箱',gold:'金宝箱'};
  const prizes={bronze:30,silver:60,gold:120},order=Object.keys(names);
  const nat=n=>Number.isSafeInteger(n)&&n>=0;
  const id=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
  const tier=k=>order.includes(k);
  const wallet=root.parent.BoxCrystals,scope=wallet?.capture?.();
  const canPay=d=>d.map?.tier==='gold'&&d.map.found&&d.keys===0&&d.beanStep===3;
  const walletId=id=>id.replace(/^([a-f0-9]{8})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{12})$/,'$1-$2-$3-$4-$5');
  let page='map';
  function verify({dreamMap:d,profile:p,receipt:r,boxCrystals:w,replayed},b){
    if(!d||p.scene!=='4'||p.visitOwner||p.visitTeamId!=null||p.account!==d.account||p.server!==d.server||p.scene!==d.scene||
      typeof d.ticket!=='string'||!/^[a-f0-9]{32}$/.test(d.ticket)||d.cost!==5||d.goldPrice!==79||
      ![d.pieces,d.attempts,d.crafted,d.keys,d.beanStep,d.revision,p.coins].every(nat)||
      d.beanStep>3||d.keys>1||d.keys&&d.beanStep!==3||order[d.crafted%3]!==d.next||
      order.some(k=>d.prizes?.[k]!==prizes[k])||d.map&&(!id(d.map.id)||!tier(d.map.tier)||typeof d.map.found!=='boolean')||
      d.lastOpen&&(!id(d.lastOpen.mapId)||!tier(d.lastOpen.tier)||prizes[d.lastOpen.tier]!==d.lastOpen.coins))return false;
    if((canPay(d)||b?.action==='unlock')&&(!nat(w?.balance)||w.balance>1e9||!nat(w.revision)||
      !nat(w.mallPoints)||w.rules?.coinsPerCrystal!==1000||w.rules.initialBalance!==0||
      w.rules.towerSkipCost!==2||w.rules.singlePlayerOnly!==true))return false;
    if(!b)return !r;
    if(!r||r.ticket!==b.ticket||typeof replayed!=='boolean'||r.changed!==['open','unlock'].includes(b.action)||
      !nat(r.revision)||r.revision>d.revision||!replayed&&r.revision!==d.revision)return false;
    const current=d.revision===r.revision;
    if(b.action==='bean')return b.step===r.step&&b.choice===r.choice&&typeof r.correct==='boolean'&&
      r.key===Number(r.correct&&r.step===2)&&(!current||d.beanStep===r.step+Number(r.correct));
    if(!tier(r.tier)||!id(r.mapId))return false;
    if(b.action==='sew')return r.spent===5&&r.replace===b.replace&&r.replace!==r.mapId&&nat(r.pieces)&&
      (!current||d.map?.id===r.mapId&&d.map.tier===r.tier&&!d.map.found&&d.pieces===r.pieces);
    if(r.mapId!==b.mapId)return false;
    if(b.action==='seek')return !current||d.map?.id===b.mapId&&d.map.tier===r.tier&&d.map.found;
    if(r.coins!==prizes[r.tier]||!nat(r.before)||!nat(r.after)||r.before+r.coins!==r.after||
      current&&(d.map||d.lastOpen?.mapId!==r.mapId||d.lastOpen.tier!==r.tier||d.lastOpen.method!==r.method)||
      !replayed&&p.coins!==r.after)return false;
    if(b.action==='open')return !r.payment&&r.method===b.method&&b.method===(r.tier==='gold'?'key':'free')&&
      r.keySpent===Number(r.tier==='gold');
    const pay=r.payment;
    return b.action==='unlock'&&b.confirmed===true&&b.price===d.goldPrice&&b.currency==='crystals'&&
      r.method==='crystals'&&r.tier==='gold'&&r.keySpent===0&&d.keys===0&&d.beanStep===3&&
      id(pay?.id)&&pay.requestId===walletId(b.requestId)&&pay.itemId==='dream-map:'+b.mapId&&
      pay.kind==='shopPurchase'&&pay.currency===b.currency&&pay.crystalsSpent===b.price&&
      pay.balanceBefore===b.expectedBalance&&pay.balanceAfter===b.expectedBalance-b.price&&nat(pay.balanceAfter)&&
      pay.walletRevision===b.walletRevision+1&&w.revision>=pay.walletRevision&&
      (w.revision===pay.walletRevision?w.balance===pay.balanceAfter:replayed);
  }
  const chapters=[
    ['谁动了零食袋？','米诺吃了好大一包迷糊豆，竟把兔子怪当成了朋友。菠菜在袋口发现了三趾爪印。','找一找，哪袋零食还留着同样的痕迹？',
      [['star','★','星星糖'],['paw','','三趾爪印'],['carrot','','胡萝卜']]],
    ['袋底的小纸条','纸条上画着一串暗号。多看两遍，图案每三个重复一次。','☀　✿　☾　／　☀　✿　？　／　☀　✿　☾',
      [['sun','☀','太阳'],['moon','☾','月牙'],['flower','✿','小花']]],
    ['带米诺回家','月牙一照，暗号显出了字。菠菜说「我在小河上面，过了我就到城东。」','兔子怪还在喊米诺跟它走。快带米诺去找菠菜！',
      [['grove','♣','小树林'],['bell','♫','音乐钟'],['bridge','⌒','石拱桥']]]
  ];
  function draw({$,source:{dreamMap:d,profile:p,receipt:r,boxCrystals:w,replayed},body,list,nav,note,button,el,go,check,send,redisplay,refresh}){
    const jump=to=>()=>{page=to;redisplay();};
    const form=(action,values)=>({action,ticket:d.ticket,...values});
    const was=action=>body?.action===action;
    if(was('unlock')&&scope&&!wallet.accept?.({boxCrystals:w,profile:p},scope))wallet.refresh?.()?.catch(()=>{});
    if(was('bean'))page=d.beanStep===3?'map':'quest';
    if(page==='quest'&&d.beanStep===3)page='map';
    $('title').textContent=page==='quest'?'迷糊豆 · 简版谜题':'梦境寻宝';
    $('rules').textContent='本地规则 · 赛车和好友挑战一起累计，每四场前三场各得一张，宝箱按铜、银、金轮换。';
    const back=()=>button(nav,'回到羊皮卷',jump('map'),'quiet');
    if(page==='quest'){
      const [title,copy,clue,choices]=chapters[d.beanStep];
      const paper=el('div',null,'story'),row=el('div',null,'choices');
      paper.append(el('div','第 '+(d.beanStep+1)+' / 3 幕','chapter'),el('h2',title),el('p',copy),el('p',clue),row);
      for(const [choice,sign,label] of choices){
        const b=button(row,label,()=>send(form('bean',{step:d.beanStep,choice})));
        if(d.beanStep===0)b.className='bag '+choice;
        b.setAttribute('data-sign',sign);b.setAttribute('aria-label',label);
      }
      list.append(paper);back();
      note(was('bean')&&!r.correct?'再看看线索，换一个试试吧。':'帮助米诺找回方向，解开三道线索可得金钥匙一把。');
      $('rules').textContent='本机补做的三道谜题和完整剧情共用一把金钥匙。';
    }else if(page==='rules'){
      const paper=el('div',null,'story rules');
      paper.append(el('h2','菠菜的羊皮卷'),el('p','梦里的白胡子爷爷送给菠菜一张羊皮卷。帮他把散落的五张碎片找回来吧！'),
        el('p','完成自己车库的小车挑战赛，或在道场和同站好友用昆塔装备实战。'),
        el('p','双方都出招并完成对战，胜负都算。每四场的前三场各得一张，第四场轮空。'),
        el('p','到城东合图，点图上 GO 找到宝箱。铜箱有 30 盒币，银箱有 60 盒币。'),
        el('p','金箱有 120 盒币。「迷糊豆」送一把金钥匙，用完可选 79 盒晶开箱。'),
        el('p','另合一张图要用五张新碎片，没开的旧箱子也会一起换掉。'));
      list.append(paper);back();note('藏宝图碎片单独保管。恐龙岛碎片和精灵寻宝的指南针另有用处。');
    }else{
      const map=d.map,found=map?.found,won=(was('open')||was('unlock'))&&!map&&d.lastOpen?.mapId===r.mapId;
      const art=el('div',null,'chart'+(found||won?' found':''));
      const log=el('div',null,'logbook');
      const label=won?'已开启 · '+names[r.tier]:map?names[map.tier]+' · '+(found?'已找到':'等待出发'):'菠菜的羊皮卷';
      art.append(el('b',label,'stamp'));
      if(found||won){
        const chest=el('div',null,'chest '+(won?r.tier+' open':map.tier));
        chest.setAttribute('aria-hidden','true');art.append(chest);
      }else if(map)button(art,'GO',()=>send(form('seek',{mapId:map.id})),'go');
      const pieces=el('div',null,'pocket');pieces.setAttribute('aria-hidden','true');
      for(let i=0;i<5;i++)pieces.append(el('span',i<d.pieces?'✦':String(i+1),'piece'+(i<d.pieces?' have':'')));
      log.append(el('h2','藏宝图碎片 × '+d.pieces),pieces,el('p','金钥匙 × '+d.keys,'key'));
      if(canPay(d))log.append(el('p','余额 · '+w.balance+' 盒晶','last'));
      else if(d.lastOpen)log.append(el('p','上次 · '+names[d.lastOpen.tier]+(d.lastOpen.method==='crystals'?' −79 盒晶':'')+' +'+d.lastOpen.coins+' 盒币','last'));
      const create=()=>check((map?'放弃这张图和它的'+names[map.tier]+'？旧图无法找回。\n':'')+
        '用 5 张碎片合成一张新图，目标是'+names[d.next]+'。',form('sew',{replace:map?.id??null}),'合图后还剩 '+(d.pieces-5)+' 张碎片。确认前可返回。');
      if(found){
        const isGold=map.tier==='gold',useKey=isGold&&d.keys>0;
        if(!isGold||useKey)button(log,useKey?'用金钥匙开箱':'免费开箱',()=>check(
          (useKey?'用 1 把金钥匙':'免费')+'开启'+names[map.tier]+'，获得 '+prizes[map.tier]+' 盒币？',
          form('open',{mapId:map.id,method:isGold?'key':'free'}),useKey?'确认后扣除一把金钥匙。':'不扣碎片和金钥匙。'),'accept');
        else if(!canPay(d))log.append(el('p','还缺一把金钥匙。'));
      }
      button(log,map?'换一张图':'合成藏宝图',create,map&&!canPay(d)?'quiet':'accept',d.pieces<5);
      if(canPay(d)){
        const review=()=>{
          const quote=form('unlock',{mapId:map.id,price:d.goldPrice,currency:'crystals',confirmed:true,
            walletRevision:w.revision,expectedBalance:w.balance});
          const paper=el('div',null,'story bill'),row=el('div',null,'bill-controls');
          paper.append(el('h2','确认开启金宝箱？'),el('p','消耗 79 盒晶　·　获得 120 盒币','cost'),
            el('p','盒晶余额　'+w.balance+' → '+(w.balance-d.goldPrice)),
            el('p','也可以保留宝箱，或另用 5 张碎片换图。'),row);
          const cancel=button(row,'再想想',redisplay,'accept');
          button(row,'确认扣 79 盒晶',()=>send(quote),'quiet');
          list.replaceChildren(paper);nav.replaceChildren();cancel.focus();
          note('当前兑换比例为 1,000 盒币换 1 盒晶。79 盒晶需要用 79,000 盒币兑换。');
          $('rules').textContent='只扣已有的游戏盒晶，不会自动兑换。确认开箱后无法撤销。';
        };
        button(log,'79 盒晶开箱',review,'quiet',w.balance<d.goldPrice);
      }
      art.append(el('span',won?'盒币 +'+r.coins:found?'箱内有 '+prizes[map.tier]+' 盒币':map?'点 GO 寻宝':'下张图 · '+names[d.next],'trail-label'));
      list.append(art,log);
      let tip=found?'点开箱领取宝物。换图会放弃这只宝箱。':map?'地图拼好啦！跟着红色虚线去找宝箱。':
        d.pieces>=5?'碎片够了，现在就能合图！':'还差 '+(5-d.pieces)+' 张碎片，去车库比赛或和同站好友挑战吧！';
      if(found&&map.tier==='gold'&&!d.keys)tip=d.beanStep<3?'先帮米诺解开迷糊豆的秘密，拿一把金钥匙。':(w.balance<d.goldPrice?'盒晶不足。':'金钥匙已用完。')+'可保留金箱或用 5 张碎片换图，换图不扣盒晶。';
      if(was('bean')&&r.key)tip='米诺醒来啦！金钥匙 +1，已收进羊皮卷。';
      if(was('open'))tip=(replayed?'原收据 · ':'')+names[r.tier]+'　盒币 +'+r.coins+'　'+r.before+' → '+r.after;
      if(was('unlock'))tip=(replayed?'原收据 · ':'')+'金宝箱　盒晶 −79（'+r.payment.balanceBefore+' → '+r.payment.balanceAfter+'）　盒币 +120（'+r.before+' → '+r.after+'）';
      note(tip);
      button(nav,'去小车挑战赛',()=>go('race','dreamMap',true));
      button(nav,'去道场挑战',()=>go('endurance','dreamMap',true));
      button(nav,'迷糊豆任务',()=>go('book','bean',true),'accept');
      if(d.beanStep<3)button(nav,d.beanStep?'继续谜题':'简版谜题',jump('quest'),'quiet');
      button(nav,'寻宝说明',jump('rules'),'quiet');
      button(nav,'刷新',refresh,'quiet');
    }
    button(nav,'回到城东',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/dream-map',verify,draw,changes:(data,b)=>b.action==='open'&&!data.replayed||b.action==='unlock'&&!scope,watch:p=>p.coins});
})(window);
