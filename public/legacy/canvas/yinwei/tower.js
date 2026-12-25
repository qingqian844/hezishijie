/* Original target directory; combat numbers and timing are local reconstruction.
 * The client renders Cookie-owned Kunta snapshots. It never settles a battle. */
(function(root){
  'use strict';
  const BOX_CRYSTAL_COINS_PER_CRYSTAL=1000;
  const host=root.parent!==root?root.parent:root,app=document.getElementById('tower-app');
  const ids=new Map([[1000,{level:2,elementId:'treeM1',name:'小树怪'}],[1001,{level:4,elementId:'treeM2',name:'小树怪'}],[1002,{level:6,elementId:'treeM3',name:'小树怪'}],[1003,{level:8,elementId:'treeM4',name:'小树怪'}],[1004,{level:10,elementId:'towerBoss1',name:'护目战神'}]]);
  const floorOf=id=>1+Math.floor((id-1000)/5),roomOf=id=>'tower'+floorOf(id)+'F';
  // Never use a URL or a server-supplied asset path for the opponent portrait.
  const upper=[
    ['齿轮怪','钢甲螺蛳','cog','snail'],
    ['浮石小怪','炽焰罗刹','basalt','flame'],
    ['大眼小鬼','大烟呆熊','imp','bear'],
    ['闪电怪','黄金鹰眼','spark','eagle'],
    ['利齿书怪','百变小丑','book','clown'],
    ['圣棋怪','利刃将军','bishop','general'],
    ['猫头客','黑龙骑士','owl','knight'],
    ['兔子怪怪','白面赤狐','bunny','fox']
  ];
  upper.forEach(([mob,keeper,art,bossArt],n)=>{
    for(let k=0;k<5;k++){
      const id=1005+n*5+k;
      ids.set(id,{level:(id-999)*2,elementId:'towerMob'+id,name:k===4?keeper:mob,art:k===4?bossArt:art});
    }
  });
  let scene='';
  const arenas={classroom:'classroom',citygate:'fortress',palace:'temple',undersea:'underwater'},listeners=[];
  const query=new URLSearchParams(root.location.search),param=query.get('target');
  let targetId=query.getAll('target').length===1&&/^10\d\d$/.test(param||'')&&ids.has(Number(param))?Number(param):null,opened=true,actor='',server=0,generation=0,serial=0,acceptedSerial=0,hintedRevision=-1,state=null,catalog=null,person=null,busy=false,retryBody=null,notice='',failed=false,view='prepare',auto=false,closing=false,wake=0,clockAt=0,clockTick=0,countdown=0,arena=null,motionBusy=false,motionEpoch=0,resultReady=true,shownHp=null,skipQuote=null;
  let loading=null,upgradeId=null;
  const profile=()=>host.BoxAPI?.getProfile?.()||root.BoxAPI?.getProfile?.();
  const request=(path,options={})=>(host.BoxAPI||root.BoxAPI).request(path,{...options,adoptProfile:false});
  const same=()=>opened&&String(profile()?.account||'')===actor&&profile()?.server===server&&profile()?.scene===scene&&/^tower[1-9]F$/.test(scene)&&!profile()?.visitOwner&&!profile()?.visitTeamId;
  const stale=()=>hintedRevision>(state?.revision??-1),time=()=>clockAt+Math.max(0,performance.now()-clockTick);
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);return e;};
  function listen(target,type,fn){target.addEventListener(type,fn);listeners.push(()=>target.removeEventListener(type,fn));}
  function uuid(){if(root.crypto?.randomUUID)return root.crypto.randomUUID();if(root.crypto?.getRandomValues){const b=new Uint8Array(16);root.crypto.getRandomValues(b);b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=Array.from(b,n=>n.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);}throw Error('无法生成安全操作编号，请通过 HTTPS 打开游戏');}
  function button(text,fn,cls='tw-button',disabled=false,allowBusy=false){const b=node('button',cls,text),token=generation;b.type='button';b.disabled=disabled||busy&&!allowBusy;b.addEventListener('click',()=>{if(token===generation&&same()&&!b.disabled&&app.contains(b))fn();});return b;}
  function cancelMotion(){motionEpoch++;arena?.motion?.cancel();motionBusy=false;resultReady=true;shownHp=null;}
  function destroyArena(){closeSkipQuote();cancelMotion();arena?.motion?.destroy();arena=null;}
  function stop(){opened=false;generation++;upgradeId=null;loading?.close();loading=null;clearTimeout(wake);wake=0;destroyArena();crystals()?.close?.();auto=false;busy=false;state=null;retryBody=null;listeners.splice(0).forEach(off=>off());app.replaceChildren();}
  function validTarget(t){const source=ids.get(t?.targetId);return !!source&&t.receiverId===t.targetId&&t.level===source.level&&t.elementId===source.elementId&&t.name===source.name&&t.floor===floorOf(t.targetId)&&t.scene===roomOf(t.targetId)&&(!source.art||source.art===t.artKey)&&t.fightType===0&&t.yinweiBagType===2&&Object.hasOwn(arenas,t.arena)&&t.combat&&Number.isSafeInteger(t.combat.maxHp)&&t.combat.maxHp>0;}
  function validLoadout(loadout,rows){const allowed=item=>item===null||!!(item&&typeof item.instanceId==='string'&&rows.some(row=>row.instanceId===item.instanceId&&row.itemId===item.itemId));return !!loadout&&Array.isArray(loadout.auxiliary)&&loadout.auxiliary.length===12&&allowed(loadout.weapon)&&allowed(loadout.talisman)&&(loadout.mask==null||loadout.mask.type==='mask'&&allowed(loadout.mask))&&loadout.auxiliary.every(allowed);}
  function validOwn(k){if(!Array.isArray(k.bag)||k.bag.some(item=>!item||typeof item.instanceId!=='string'||!item.instanceId||typeof item.itemId!=='string'||typeof item.name!=='string'||!Number.isSafeInteger(item.levelReq))||new Set(k.bag.map(item=>item.instanceId)).size!==k.bag.length||!validLoadout(k.loadout,k.bag))return false;return k.combat&&k.combat.level===k.level&&k.combat.maxHp===k.stamina&&k.combat.stats&&['stamina','strength','agility'].every(key=>k.combat.stats.total?.[key]===k.stats.total[key]);}
  // The original zero-reward receipts remain readable. New payouts must match
  // both the private ledger entry and the combat terms frozen by the server.
  function checkCardUsage(b,r,g){
    const card=b.card;
    if(!card)return !r.cardUsed&&!g?.cardUsed;
    const n=Number(card.itemId)-60000001;
    if(typeof card.itemId!=='string'||!Number.isInteger(n)||n<0||n>=21||
      String(n+60000001)!==card.itemId||card.effect!==['xp','xp','drop','drop','crit','evade','first'][Math.floor(n/3)]||
      card.factor!==(n>=12?1:2+(Math.floor(n/3)%2)))return false;
    if(!card.used)return !r.cardUsed&&!g?.cardUsed;
    const bill=r.cardUsed;
    return !!bill&&bill.itemId===card.itemId&&g?.cardUsed?.itemId===bill.itemId&&Number.isSafeInteger(bill.left)&&
      bill.left>=0&&bill.left<100&&bill.left===g.cardUsed.left&&
      (card.effect!=='xp'||r.xpAdded>0)&&(card.effect!=='drop'||r.bandsAdded>0);
  }
  function validBaby(b,r,g){
    const f=r.cupid;
    if(f===undefined)return g?.cupid===undefined;
    return b.status==='won'&&b.qualified&&b.attacks>0&&b.enemyHp===0&&
      f?.source==='tower'&&Number.isSafeInteger(f.slot)&&f.slot>=1&&f.slot<=3&&f.at===b.endedAt&&
      g?.cupid?.source===f.source&&g.cupid.slot===f.slot&&g.cupid.at===f.at;
  }
  function validSports(b,r,g){
    const s=r?.sports;
    if(s===undefined)return g?.sports===undefined;
    if(s?.itemId==='60015'){
      return g?.sports&&['won','lost'].includes(b.status)&&b.attacks>0&&s.kind==='rush'&&s.source==='tower:'+b.id&&
        r.prize==='awarded'&&r.xpAdded>0&&s.amount===r.xpAdded/10&&Number.isSafeInteger(s.week)&&
        Number.isSafeInteger(b.startedAt)&&Number.isSafeInteger(b.endedAt)&&b.startedAt>=s.week+86400000&&
        b.endedAt>=b.startedAt&&b.endedAt<s.week+3*86400000&&Number.isSafeInteger(s.plays)&&s.plays>0&&
        typeof s.total==='number'&&Number.isSafeInteger(s.total*10)&&s.total>=s.amount&&
        ['amount','week','plays','total','source','kind','itemId'].every(key=>g.sports[key]===s[key]);
    }
    if(!s||!g?.sports||b.status!=='won'||!b.qualified||b.enemyHp!==0||!Number.isSafeInteger(b.attacks)||b.attacks<1||
      s.source!==b.id||s.kind!=='tower'||s.itemId!=='60013'||!Number.isSafeInteger(s.week)||
      !Number.isSafeInteger(b.startedAt)||!Number.isSafeInteger(b.endedAt)||b.startedAt<s.week+4*86400000||
      b.endedAt<b.startedAt||b.endedAt>=s.week+7*86400000||
      !Number.isSafeInteger(s.plays)||s.plays<1||!Number.isSafeInteger(s.total)||s.total<s.amount||
      !['amount','week','plays','total','source','kind','itemId'].every(key=>g.sports[key]===s[key]))return false;
    const gap=b.target.level-b.combat.level;
    return ['awarded','daily-claimed'].includes(r.prize)&&s.amount===(gap<0?10:20*(1+gap));
  }
  const caseId='relic:61020023';
  function validCaseProgress(b,owned){
    const status=owned.summerCase;
    if(!status)return b?.summer?.caseStart===undefined&&!b?.receipt?.summerCase&&!b?.growth?.summerCase;
    const copies=owned.bag.filter(row=>row.itemId===caseId);
    if(status.goal!==3||!Number.isSafeInteger(status.wins)||status.wins<0||status.wins>3||
       copies.length>1||status.owned!==(copies.length===1)||status.wins===3&&!status.owned)return false;
    if(!b||b.summer?.caseStart===undefined)return !b?.receipt?.summerCase&&!b?.growth?.summerCase;
    if(!Number.isSafeInteger(b.summer.caseStart)||b.summer.caseStart<0||b.summer.caseStart>=status.goal)return false;
    const r=b.receipt,g=b.growth,claim=r?.summerCase;
    if(!b.qualified||b.status!=='won'||r?.prize!=='awarded')
      return !claim&&!g?.summerCase&&status.wins===b.summer.caseStart;
    return claim?.before===b.summer.caseStart&&claim.after===claim.before+1&&claim.after===status.wins&&
      claim.before===g?.summerCase?.before&&claim.after===g?.summerCase?.after;
  }
  function validTreasure(b,r,g,owned){
    const list=r.itemsGranted,ledger=g?.itemsGranted;
    if(!Array.isArray(list)||(g&&!Array.isArray(ledger)))return false;
    const win=r.prize==='awarded'&&b.status==='won'&&b.qualified;
    const row=catalog?.targets.find(t=>t.targetId===b.target.targetId);
    let n=0;
    for(const field of ['treasure','towerMask']){
      const prize=b.target[field],kind=r[field],known=row?.[field];
      if(kind!==g?.[field])return false;
      if(!win||!prize){
        if(kind!==undefined)return false;
        continue;
      }
      if(!known||b.target.targetId!==999+5*b.floor||['itemId','name','type','levelReq','attribute'].some(k=>prize[k]!==known[k]))return false;
      const have=owned.bag.find(item=>item.itemId===known.itemId&&item.type===known.type);
      if(kind==='miss'||kind==='owned'){
        if((kind==='owned')!==!!have)return false;
        continue;
      }
      const item=list[n],event=ledger?.[n];
      if(kind!=='won'||!have||!item||!event||item.itemId!==known.itemId||item.name!==known.name||
        item.instanceId!==have.instanceId||item.instanceId!==event.instanceId||item.name!==event.name||item.itemId!==event.itemId)return false;
      n++;
    }
    if(r.summerCase?.after===3){
      const item=list[n],event=ledger?.[n],have=owned.bag.find(row=>row.itemId===caseId);
      if(!win||have?.type!=='talisman'||have.name!=='夏日惊喜'||item?.itemId!==caseId||
         item.instanceId!==have.instanceId||item.name!==have.name||
         ['name','itemId','instanceId'].some(k=>event?.[k]!==item[k]))return false;
      n++;
    }
    return list.length===n&&(!g||ledger.length===n);
  }
  function validWear(b,r,g){
    const slots=['weapon','mask'].filter(key=>b.ownedLoadout?.[key]?.maxDurability===20);
    if(!slots.length||!['awarded','daily-claimed'].includes(r.prize))return !r.wear&&!g?.wear;
    if(!Array.isArray(r.wear)||r.wear.length!==slots.length||g?.wear?.length!==slots.length)return false;
    return slots.every((slot,i)=>{
      const item=b.ownedLoadout[slot],w=r.wear[i],saved=g.wear[i];
      return w?.slot===slot&&w.itemId===item.itemId&&w.instanceId===item.instanceId&&
        w.before===item.durability&&Number.isSafeInteger(w.before)&&w.before>0&&w.before<=20&&
        w.after===w.before-1&&w.removed===(w.after===0)&&
        ['slot','itemId','instanceId','before','after','removed'].every(key=>saved?.[key]===w[key]);
    });
  }
  function validReceipt(b,owned){
    const r=b.receipt,g=b.growth,empty=items=>Array.isArray(items)&&!items.length;
    if(b.envoyUntil!==undefined&&(!Number.isSafeInteger(b.envoyUntil)||!Number.isSafeInteger(b.startedAt)||
       b.envoyUntil<=b.startedAt))return false;
    if(b.summer!==undefined&&(!root.BoxBattleBoard.summerActive(b.summer,b.startedAt)||b.summer.at!==b.startedAt))return false;
    if(b.summer?.ordersEnd!==undefined&&!root.BoxBattleBoard.doubleOrders(b.summer,b.startedAt))return false;
    if(b.status==='active')return !r&&!g;
    if(!r||r.id!=='kunta-tower:'+b.id||r.battleId!==b.id||r.kind!=='kuntaTower'||r.floor!==b.floor||r.returnScene!==b.scene||
      r.targetId!==b.target.targetId||r.outcome!==b.status||r.qualified!==b.qualified||r.rulesVersion!==b.rulesVersion||!validTreasure(b,r,g,owned))return false;
    if(!validWear(b,r,g)||!checkCardUsage(b,r,g)||!validSports(b,r,g)||!validBaby(b,r,g))return false;
    const summer=b.summer&&r.prize==='awarded'&&r.xpAdded>0?2:undefined;
    if(r.summerXp!==summer||g?.summerXp!==summer)return false;
    const ordersRate=b.summer?.ordersEnd&&r.prize==='awarded'&&b.target.prizes?.[b.status]?.orders>0?2:undefined;
    if(r.summerOrders!==ordersRate||g?.summerOrders!==ordersRate)return false;
    if(summer&&b.card?.effect==='xp'&&b.card.used!==(r.xpAdded>b.target.prizes?.[b.status]?.xp*2))return false;
    const free=!summer&&b.envoyUntil!==undefined&&b.qualified&&b.status==='won'&&r.prize==='awarded'&&r.xpAdded>0;
    const rate=free&&r.xpAdded<=b.target.prizes?.won?.xp*2?2:undefined;
    if(r.envoyXp!==rate||g?.envoyXp!==rate)return false;
    if(free&&b.card?.effect==='xp'&&(rate&&b.card.used||rate&&b.card.factor===3&&owned.level!==31))return false;
    const zero=r.xpAdded===0&&r.worldCoins===0&&r.economicReward===null&&!r.bandsAdded&&!r.ordersAdded&&!r.promotion;
    if(r.prize===undefined)return zero&&(!g||!g.prize&&g.xpAdded===0&&g.worldCoins===0&&empty(g.itemsGranted));
    if(b.rules?.growth?.version!==1||!g||g.kind!=='kuntaTowerSettlement'||g.receiptId!==r.id||b.receiptId!==r.id||
      ['battleId','targetId','floor','outcome','qualified','rulesVersion','prize','xpAdded','worldCoins'].some(key=>r[key]!==g[key])||
      r.bandsAdded!==(g.bandsAdded??0)||r.ordersAdded!==(g.ordersAdded??0))return false;
    if(r.prize!=='awarded')return zero&&g.economicReward===null&&!g.promotion&&['daily-claimed','needs-attack','unfinished'].includes(r.prize);
    const terms=b.target.prizes?.[b.status],offer=catalog?.targets.find(t=>t.targetId===r.targetId)?.prizes?.[b.status];
    const xp=terms?.xp*(summer??1)*(rate??(b.card?.effect==='xp'&&b.card.used?b.card.factor:1));
    const bands=terms?.bands*(b.card?.effect==='drop'&&b.card.used?b.card.factor:1);
    if(!terms||!offer||!Number.isSafeInteger(b.attacks)||b.attacks<1||!['won','lost'].includes(b.status)||
      (b.status==='won'?!b.qualified||b.enemyHp!==0:b.qualified||b.playerHp!==0||b.enemyHp<=0)||
      ['xp','coins','orders','bands'].some(k=>!Number.isSafeInteger(terms[k])||terms[k]<0||terms[k]!==offer[k])||
      !Number.isSafeInteger(r.xpAdded)||r.xpAdded<0||r.xpAdded>xp||r.xpAdded<xp&&owned.level!==31||
      r.worldCoins!==terms.coins||r.worldCoins!==r.economicReward?.coins||r.worldCoins!==g.economicReward?.coins||
      r.bandsAdded!==bands||r.ordersAdded!==terms.orders*(ordersRate??1))return false;
    const p=r.promotion;
    if(!p)return !g.promotion;
    const {from,to}=p;
    if(!r.xpAdded||!from||!to||from.level!==b.combat.level||to.level<=from.level||to.level>owned.level)return false;
    for(const key of ['level','stamina','strength','agility']){
      if(!Number.isSafeInteger(from[key])||!Number.isSafeInteger(to[key])||
         from[key]!==g.promotion?.from?.[key]||to[key]!==g.promotion?.to?.[key]||
         key!=='level'&&from[key]!==b.combat.stats.total[key])return false;
    }
    const gain=step=>Math.floor((to.level-1)/step)-Math.floor((from.level-1)/step);
    return to.stamina===from.stamina+4*(to.level-from.level)&&to.strength===from.strength+gain(2)&&to.agility===from.agility+gain(3);
  }
  let chosenAid=null;
  const aidDay=ms=>Math.floor((ms+28800000)/86400000);
  function validMentor(a,time,b){
    if(a===undefined)return true;
    if(!a||typeof a.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(a.id)||
       !Number.isInteger(a.level)||a.level<1||a.level>31||!Number.isInteger(a.power)||a.power<1||a.power>60||
       a.skill!=='师父驾到'||a.day!==aidDay(time))return false;
    if(!b)return a.used===undefined&&a.turn===undefined;
    if(!Number.isSafeInteger(b.attacks)||b.attacks<0||b.attacks>b.turn)return false;
    return b.attacks===0?a.used===false&&a.turn===undefined:
      a.used===true&&Number.isSafeInteger(a.turn)&&a.turn>0&&a.turn<=b.turn;
  }
  function validBattle(b,owned){
    if(!validCaseProgress(b,owned))return false;
    if(!b)return true;if(!validTarget(b.target)||b.kind!=='kuntaTower'||b.mode!=='tower'||b.scene!==b.target.scene||b.returnScene!==b.scene||b.floor!==b.target.floor||b.status==='active'&&(b.server!==server||b.scene!==scene)||typeof b.id!=='string'||!b.id||!['active','won','lost','expired','abandoned','scope-left'].includes(b.status))return false;
    for(const key of ['turn','playerHp','playerMaxHp','enemyHp','enemyMaxHp','nextTurnAt','expiresAt'])if(!Number.isSafeInteger(b[key])||b[key]<0)return false;
    if(b.playerMaxHp<=0||b.enemyMaxHp!==b.target.combat.maxHp||b.playerHp>b.playerMaxHp||b.enemyHp>b.enemyMaxHp)return false;
    if(!b.combat||b.combat.maxHp!==b.playerMaxHp||!Number.isSafeInteger(b.combat.level)||b.combat.level<1||b.combat.level>31||!b.combat.stats||!['stamina','strength','agility'].every(key=>Number.isSafeInteger(b.combat.stats.total?.[key])&&b.combat.stats.total[key]>=0)||!validLoadout(b.ownedLoadout,owned.bag))return false;
    return validMentor(b.mentorAid,b.startedAt,b)&&root.BoxBattleBoard.validSummerCase(b)&&validReceipt(b,owned);
  }
  function adopt(data){if(!same()||!data||!Number.isFinite(data.serverTime))throw Error('场景或服务器资料无法核对');const next=data.kunta;if(next!==null&&(!root.BoxKuntaCard.validate(next)||String(next.account)!==actor||!validOwn(next)||!validMentor(next.mentorAid,data.serverTime)||!validBattle(next.tower,next)))throw Error('塔战资料不属于当前账号或目标');if((next?.revision??-1)<hintedRevision||state&&(!next||next.revision<state.revision))return false;state=next;if(chosenAid&&chosenAid.id!==state?.mentorAid?.id)chosenAid=null;clockAt=data.serverTime;clockTick=performance.now();syncSkipQuote();return true;}
  const target=()=>catalog?.targets.find(t=>t.targetId===targetId)||null;
  const battle=()=>state?.tower?.target?.targetId===targetId?state.tower:null;
  const crystals=()=>host.BoxCrystals||root.BoxCrystals;
  function quoteMatches(scope){const b=battle();return same()&&view==='battle'&&scope.account===actor&&scope.server===server&&scope.scene===profile()?.scene&&scope.generation===generation&&scope.targetId===targetId&&b?.status==='active'&&scope.battleId===b.id&&scope.targetId===b.target.targetId;}
  function closeSkipQuote(restoreFocus=false){if(!skipQuote)return false;const quote=skipQuote;skipQuote=null;quote.mask.remove();if(restoreFocus&&quoteMatches(quote.scope)){render();const entry=app.querySelector('.tw-skip-entry');if(!entry?.disabled)entry?.focus?.();}return true;}
  function paintSkipQuote(){
    const q=skipQuote;if(!q||!quoteMatches(q.scope))return;const w=crystals()?.snapshot,ready=crystals()?.status==='ready'&&w&&Number.isSafeInteger(w.balance)&&w.balance>=0,b=battle();
    q.balance.textContent=ready?'需要2盒晶，当前 '+w.balance+' 盒晶'+(w.balance<2?'，还差 '+(2-w.balance)+' 盒晶':''):'盒晶余额暂不可用';
    q.note.textContent=q.paying?'正在确认跳过，请稍候…':q.waiting?'等待本回合确认后报价':q.error||'普通自动攻击完成剩余战斗，按正常胜负结算';
    q.pay.disabled=q.paying||q.waiting||busy||!!retryBody||stale()||!ready||w.balance<2||b.expiresAt<=time();
    q.cancel.disabled=q.paying;q.cancel.textContent=ready&&w.balance<2?'知道了':'下次再说';q.exchange.hidden=!ready||w.balance>=2;q.exchange.disabled=q.paying||typeof crystals()?.open!=='function';q.read.hidden=!!ready;q.read.disabled=q.paying||q.reading;
    if(b.expiresAt<=time()){q.pay.disabled=true;q.note.textContent='本场战斗已到期，请取消后重新读取。';}
  }
  function syncSkipQuote(){
    const q=skipQuote;if(!q)return;if(!quoteMatches(q.scope)){closeSkipQuote();return;}
    const b=battle();if(q.waiting&&!busy){q.scope.turn=b.turn;q.scope.revision=state.revision;q.waiting=false;}
    if(!q.waiting&&!q.paying&&(q.scope.turn!==b.turn||q.scope.revision!==state.revision)){closeSkipQuote();return;}paintSkipQuote();
  }
  async function readSkipWallet(){const q=skipQuote;if(!q||q.reading)return;q.reading=true;paintSkipQuote();try{await crystals()?.refresh?.({isCurrent:()=>same()&&skipQuote===q});}catch(error){if(skipQuote===q)q.error=error.message||'盒晶余额暂不可用';}finally{if(skipQuote===q){q.reading=false;paintSkipQuote();}}}
  function openSkipQuote(){
    const b=battle();if(skipQuote||!same()||view!=='battle'||b?.status!=='active'||!arena||retryBody||stale()||failed||countdown||document.hidden)return false;
    auto=false;countdown=0;clearTimeout(wake);wake=0;
    const scope={account:actor,server,scene:profile().scene,generation,battleId:b.id,targetId:b.target.targetId,turn:b.turn,revision:state.revision},mask=node('div','tw-skip-mask'),p=node('section','tw-skip-dialog'),art=node('img','tw-skip-notebook'),title=node('p','tw-skip-title','使用2盒晶跳过战斗'),note=node('p','tw-skip-boundary'),balance=node('p','tw-skip-balance');
    p.setAttribute('role','dialog');p.setAttribute('aria-modal','true');p.setAttribute('aria-labelledby','tower-skip-title');p.setAttribute('aria-describedby','tower-skip-boundary');p.dataset.battleId=b.id;p.dataset.targetId=String(b.target.targetId);title.id='tower-skip-title';note.id='tower-skip-boundary';art.src='assets/episode2/skip-notebook-v1.png';art.alt='';balance.setAttribute('aria-live','polite');
    const pay=node('button','tw-skip-pay','使用盒晶'),cancel=node('button','tw-skip-cancel','下次再说'),exchange=node('button','tw-skip-exchange','兑换盒晶'),read=node('button','tw-skip-read','重新读取余额');for(const button of [pay,cancel,exchange,read])button.type='button';
    pay.addEventListener('click',()=>{if(skipQuote?.mask===mask&&app.contains(mask)&&!pay.disabled)paySkip();});cancel.addEventListener('click',()=>{if(skipQuote?.mask===mask&&app.contains(mask)&&!cancel.disabled){closeSkipQuote(true);}});exchange.addEventListener('click',()=>{if(skipQuote?.mask===mask&&!exchange.disabled)crystals()?.open?.({onClose:()=>{if(skipQuote?.mask===mask)readSkipWallet();}});});read.addEventListener('click',()=>{if(skipQuote?.mask===mask&&!read.disabled)readSkipWallet();});
    p.append(art,title,balance,pay,cancel,exchange,read,note);mask.append(p);arena.stage.append(mask);skipQuote={scope,mask,cancel,pay,exchange,read,note,balance,waiting:busy,paying:false,reading:false,error:''};paintSkipQuote();readSkipWallet();cancel.focus?.();render();return true;
  }
  function paymentValid(data,body){const p=data?.skipPayment,r=p?.receipt,w=data?.boxCrystals;return p?.strategy==='attack'&&Number.isSafeInteger(p.turnsSimulated)&&p.turnsSimulated>0&&r&&typeof r.id==='string'&&r.id&&r.kind==='spend'&&r.sourceKind==='kuntaTowerSkip'&&r.sourceId===body.battleId&&r.amount===2&&typeof r.requestId==='string'&&r.requestId&&(data.replayed||r.requestId===body.requestId)&&Number.isSafeInteger(r.balanceBefore)&&r.balanceBefore>=2&&r.balanceAfter===r.balanceBefore-2&&Number.isSafeInteger(r.walletRevision)&&r.walletRevision>0&&Number.isSafeInteger(r.createdAt)&&r.createdAt>=0&&w&&Number.isSafeInteger(w.balance)&&w.balance>=0&&Number.isSafeInteger(w.revision)&&w.revision>=r.walletRevision&&(w.revision!==r.walletRevision||w.balance===r.balanceAfter)&&w.rules?.initialBalance===0&&w.rules?.coinsPerCrystal===BOX_CRYSTAL_COINS_PER_CRYSTAL&&w.rules?.towerSkipCost===2&&w.rules?.singlePlayerOnly===true;}
  function paySkip(){const q=skipQuote,b=battle();if(!q||q.pay.disabled||!quoteMatches(q.scope)||busy||retryBody||q.scope.turn!==b.turn||q.scope.revision!==state.revision)return;try{const body={action:'skipTower',requestId:uuid(),battleId:b.id,targetId:b.target.targetId,turn:b.turn,expectedRevision:state.revision};q.paying=true;auto=false;clearTimeout(wake);wake=0;cancelMotion();action(body);}catch(error){q.error=error.message;paintSkipQuote();}}
  // 只有本框架亲自收到的新结算才提示升级。查看旧战报和重放操作只展示原回执。
  function rememberUpgrade(body,before,data){
    const next=battle(),r=next?.receipt;
    if(data.replayed!==false||before?.status!=='active'||before.id!==next?.id||
       body.battleId!==before.id||body.turn!==before.turn||next?.status!=='won'||
       r?.prize!=='awarded'||!r.promotion||data.growth?.receiptId!==r.id||
       data.growth?.promotion?.to?.level!==r.promotion.to.level||state.level!==r.promotion.to.level)return;
    upgradeId=r.id;
  }
  function notifyMission(data){const hint=data?.yinweiMissionsUpdated,b=battle();if(!same()||!hint||String(hint.account)!==actor||!Number.isSafeInteger(hint.revision)||hint.revision<0||b?.status!=='won'||b.qualified!==true||b.target.targetId!==1000||b.target.level!==2||b.receipt?.kind!=='kuntaTower'||b.receipt.outcome!=='won'||b.receipt.qualified!==true)return;host.postMessage({type:'box-world:yinwei-missions-updated',account:actor,revision:hint.revision},root.location.origin);}
  async function refresh(){
    closeSkipQuote();if(!same()||busy||retryBody)return false;cancelMotion();const token=generation;busy=true;render();
    try{for(let attempt=0;attempt<2;attempt++){const order=++serial;try{const data=await request('/api/kunta');if(token!==generation||!same()||order<acceptedSerial)return false;adopt(data);acceptedSerial=order;if(!stale()){failed=false;notice='';return true;}notice='昆塔资料正在同步，请重新读取';failed=true;}catch(error){if(token!==generation||!same())return false;notice=error.message||'读取失败';failed=true;if(!stale())return false;}}return false;}
    finally{if(token===generation&&same()){busy=false;render();}}
  }
  async function action(body){
    if(!same()||busy)return false;const token=generation,order=++serial,before=battle(),walletScope=crystals()?.capture?.();busy=true;notice='';render();
    const meter=body.action==='startTower'?root.BoxBattleLoading?.arena():null;
    if(meter)loading=meter;
    try{const data=await request('/api/kunta/action',{method:'POST',body});if(token!==generation||!same())return false;if(body.action==='skipTower'){if(!paymentValid(data,body))throw Error('跳过付款回执无法核对，请重试原操作');const previousWallet=crystals()?.snapshot;if(previousWallet&&data.boxCrystals.revision===previousWallet.revision&&data.boxCrystals.balance!==previousWallet.balance)throw Error('付款余额版本无法核对，请重试原操作');const b=data.kunta?.tower;if((!data.replayed||b?.id===body.battleId)&&(!b||b.id!==body.battleId||b.target?.targetId!==body.targetId||!['won','lost'].includes(b.status)||JSON.stringify(b.skipPayment)!==JSON.stringify(data.skipPayment)))throw Error('跳过战斗结果无法核对，请重试原操作');}if(['startTower','towerTurn','abandonTower'].includes(body.action)&&(!data.kunta?.tower||data.kunta.tower.target?.targetId!==body.targetId||body.battleId&&data.kunta.tower.id!==body.battleId||body.action==='abandonTower'&&data.kunta.tower.status==='active'))throw Error('塔战回执目标无法核对，请重试刚才的操作');
      if(body.action==='startTower'){
        const carried=data.kunta.tower.mentorAid;
        if(carried?.id!==body.mentorAidId||carried&&chosenAid&&
          (chosenAid.power!==carried.power||chosenAid.level!==carried.level||chosenAid.day!==carried.day))
          throw Error('师父助战记录需要重新核对。');
      }
      if(!adopt(data))throw Error('服务器资料正在同步，请重新读取');
      const p=data.profile;
      if(p&&String(p.account)===actor&&p.scene===scene&&p.server===server&&!p.visitOwner&&!p.visitTeamId&&Number.isSafeInteger(p.revision))host.BoxAPI?.adopt?.(p);
      if(token!==generation||!same())return false;
      if(meter){
        await meter.ready(arenas[battle()?.target.arena]);
        if(token!==generation||!same())return false;
      }
      if(data.boxCrystals&&crystals()?.accept)crystals().accept(data,walletScope);acceptedSerial=order;retryBody=null;failed=false;notice=data.message||'已保存';
      if(['towerTurn','skipTower'].includes(body.action)){rememberUpgrade(body,before,data);notifyMission(data);}
      if(body.action==='skipTower'){closeSkipQuote();cancelMotion();}else animateAcceptedTurn(body,before,data);return true;}
    catch(error){if(token!==generation||!same())return false;cancelMotion();auto=false;notice=error.message||'操作暂未完成';retryBody=!error.status||error.status>=500?body:null;failed=true;if(body.action==='skipTower'&&error.code==='BOX_CRYSTAL_INSUFFICIENT'&&skipQuote){skipQuote.paying=false;skipQuote.error='需要2盒晶，当前余额不足。';failed=false;await readSkipWallet();}else closeSkipQuote();return false;}
    finally{
      meter?.close();if(loading===meter)loading=null;
      if(token===generation&&same()){busy=false;if(!retryBody&&stale())refresh();else render();}
    }
  }
  function mutate(name,extra={}){if(!same()||busy||retryBody||stale())return Promise.resolve(false);try{return action({action:name,...extra,...(['startTower','equip','unequip'].includes(name)?{expectedRevision:state?.revision||0}:{}),requestId:uuid()});}catch(error){auto=false;notice=error.message;failed=true;render();return Promise.resolve(false);}}
  function blocked(){return !catalog||!target()||!state||busy||!!retryBody||stale()||failed||!!skipQuote;}
  async function start(){if(blocked()||state.busy||needsSupplies())return;auto=false;const ok=await mutate('startTower',{targetId,...(chosenAid&&{mentorAidId:chosenAid.id})});if(!ok||!same()){view='prepare';render();return;}view='battle';if(battle()?.status==='active'&&!document.hidden){auto=true;countdown=3;}render();}
  function turn(move){const b=battle();if(!b||b.status!=='active'||b.nextTurnAt>time()||blocked()||motionBusy)return Promise.resolve(false);return mutate('towerTurn',{battleId:b.id,targetId:b.target.targetId,turn:b.turn,move});}
  async function leave(){
    closeSkipQuote();if(busy||retryBody||closing)return;
    closing=true;auto=false;cancelMotion();
    const b=battle()||state?.tower;
    if(b?.status==='active'){
      const ok=await mutate('abandonTower',{battleId:b.id,targetId:b.target.targetId});
      if(!ok||!same()){closing=false;render();return;}
    }
    if(!same())return;
    try{
      if(upgradeId&&view==='battle'&&!stale()&&upgradeId===battle()?.receipt?.id)
        host.BoxSocial?.notifyTowerLevel?.(root);
    }finally{
      host.postMessage({type:'box-world-close-game'},root.location.origin);stop();
    }
  }
  const board=root.BoxBattleBoard.create({app,button,render,mutate,blocked});
  function opponent(t){
    return {name:t.name,level:t.level,stamina:t.combat.maxHp,attribute:t.combat.attribute,
      strength:t.combat.strength,agility:t.combat.agility,kind:t.targetId===1004?'humu':t.floor===1?'tree':'keeper',
      art:t.floor>1?'/legacy/UI/tower/'+ids.get(t.targetId).art+'.svg':t.targetId===1004?'/legacy/map/npc/humu.png':'assets/episode2-battle-actors/tree-opponent-v1.png'};
  }
  function treasureText(item,kind,claimed){
    const held=state.bag.some(row=>row.itemId===item.itemId);
    if(kind==='won')return '已放入隐卫背包 · '+(item.type==='mask'?'面具':'武器');
    if(held)return '已收藏，背包中可装备';
    const misses=state.towerMisses?.[item.itemId]??0;
    const next=misses===2?'下次必得':misses===1?'已尝试一次':'三次内必得';
    if(kind==='miss'||claimed)return '今日已试，'+(misses===2?'下次必得':'明天再来');
    return misses===2?'每日首胜 · 下次必得':'每日首胜有 1/3 机会 · '+next;
  }
  function treasurePanel(parent,item,kind,claimed){
    const box=node('div',kind?'tw-treasure found':'tw-treasure preview');
    const caption=node('div');
    const localMask=['guide-528968-mask-local-stats','guide-179530-mask-local-stats'].includes(item.provenance);
    const mask=item.type==='mask',level=mask?'Lv'+item.levelReq+' · '+item.attribute:'';
    if(mask)box.classList.add('keeper-mask');
    const status=treasureText(item,kind,claimed);
    const paired=kind&&parent.classList.contains('tw-keeper-pair');
    const prefix=localMask?'':kind==='won'?(mask?'获得面具 · ':'获得武器 · '):'首领珍藏 · ';
    const brief=kind==='won'?'已获得'+(mask?' '+level:''):kind==='owned'?'已收藏':status.replace('今日已试，','');
    caption.append(node('strong','',paired?item.name:prefix+item.name+(mask?'　'+level+(localMask?'（本地）':''):'')),
      node('span','',paired?brief:status));
    const detail=(localMask?'面具佩戴等级及属性为本地设定。':'')+'本地按每日首次有效获胜有 1/3 机会计算，连续两次未得，第三次必得。每种限一件。';
    box.title=detail;box.setAttribute('aria-label',caption.textContent+'。'+detail);
    box.append(root.BoxKuntaCard.icon(item),caption);parent.append(box);
  }
  function needsSupplies(){
    if(view==='battle'||!state||!target()||state.busy)return '';
    const {orders,minimum}=target().fee;
    if(orders>state.secretOrders)return '挑战'+target().name+'需要 '+orders+' 个密令，还差 '+(orders-state.secretOrders)+' 个。可先挑战小怪或去道场训练。';
    if(state.dojo?.energy<minimum)return '开战至少需要 '+minimum+' 点精力，还差 '+(minimum-state.dojo.energy)+' 点。休息后可重新读取。';
    return '';
  }
  function prepare(){
    const today=state.towerPrizes?.filter(v=>v.targetId===targetId).map(v=>v.outcome==='won'?'胜':'负')||[];
    const note=today.length?'今日已领：'+today.join('、')+'。':'';
    const active=state.supplies?.active,fee=target().fee;
    const charge='精力 −'+fee.energy+(fee.minimum>fee.energy?'（至少 '+fee.minimum+' 点）':'')+
      (fee.orders?'、密令 −'+fee.orders:'');
    board.prepare({own:{name:person?.name||profile()?.name||'我的昆塔',kunta:state,avatar:state.avatar||person?.kuntaAppearance},
      rival:opponent(target()),onFight:start,label:'指定怪物备战',
      policy:charge+'　·　至少攻击一次，每只塔怪每日胜、负各可领奖一次。'+note+(active?active.label+" ×"+active.left:"")});
    const aid=state.mentorAid;
    if(aid&&!board.showingBag){
      const expired=aid.day!==aidDay(time()),on=chosenAid?.id===aid.id;
      const select=button('',()=>{if(expired){chosenAid=null;refresh();return;}chosenAid=on?null:aid;render();},'tw-mentor',blocked()||state.busy);
      select.setAttribute('aria-pressed',String(on&&!expired));
      select.setAttribute('aria-label',expired?'更新助战':on?'取消带入师父驾到':'带入师父驾到');
      select.append(node('strong','','师父驾到'),node('span','','首击 +'+aid.power),
        node('b','',expired?'已过期':on?'已带入':'带入'));
      select.title='本地规则 · 开战即消耗，首次武器攻击 +'+aid.power+'，放弃不退。';
      app.querySelector('.tw-prepare')?.append(select);
      if(on&&expired)app.querySelector('.tw-start').disabled=true;
    }
    if(target().treasure)treasurePanel(app.querySelector('.tw-prepare'),target().treasure,null,today.includes('胜'));
    if(target().towerMask)treasurePanel(app.querySelector('.tw-prepare'),target().towerMask,null,today.includes('胜'));
    if(needsSupplies())app.querySelector('.tw-start').disabled=true;
    const now=time(),hours=state.battleHours,remaining=state.towerEnvoyUntil-now;
    const available=state.level<31&&!today.includes('胜');
    const canDrop=['won','lost'].some((outcome,i)=>!today.includes(i?'负':'胜')&&target().prizes?.[outcome]?.orders>0);
    if(canDrop)root.BoxBattleBoard.orderBadge(app.querySelector('.tw-prepare'),hours,now);
    const next=now<hours?.start?hours.start-now:now<hours?.end?hours.end-now:Infinity;
    if(available&&root.BoxBattleBoard.summerActive(hours,now)){
      root.BoxBattleBoard.summerBadge(app.querySelector('.tw-prepare'),hours,now,active||undefined);
    }else if(available&&remaining>0){
      const card=active?.effect==='xp';
      const text=card&&active.factor===3?'三倍卡优先':card?'保留双倍卡':'胜利经验 ×2';
      const tag=node('div','tw-envoy');
      tag.append(node('strong','','密使体验'),node('span','',text));
      tag.title='按开战时资格结算，塔战胜利经验取较高倍率，不叠加。';
      app.querySelector('.tw-prepare')?.append(tag);
    }
    const dropChange=canDrop&&now<hours?.ordersEnd?(now<hours.start?hours.start:hours.ordersEnd)-now:Infinity;
    const delay=Math.min(aid&&aid.day===aidDay(now)?(aid.day+1)*86400000-28800000-now:Infinity,available?next:Infinity,available&&remaining>0?remaining:Infinity,dropChange);
    if(Number.isFinite(delay))wake=setTimeout(render,Math.ceil(delay));
    const other=state.tower;if(other?.status==='active'&&other.target.targetId!==targetId){notice='正在与 '+other.target.name+' Lv'+other.target.level+' 战斗，结束后再挑战新目标';const footer=node('div','tw-footer');footer.append(button('继续当前战斗',()=>{targetId=other.target.targetId;view='battle';auto=false;board.dismiss();render();},'tw-button primary',!!retryBody||stale()));app.append(footer);}else if(battle()&&battle().status!=='active'){const footer=node('div','tw-footer');footer.append(button('查看上次结果',()=>{view='battle';render();},'tw-button',!!retryBody));app.append(footer);}
  }
  function ensureArena(b){
    const key=b.id+':'+b.target.targetId;
    if(arena?.key===key)return arena;
    destroyArena();app.replaceChildren();
    arena=root.BoxBattleBoard.arena({app,key,battleId:b.id,label:'使命之塔战斗场',
      art:arenas[b.target.arena],alt:({classroom:'教室',citygate:'城门',palace:'宫殿',undersea:'海底'})[b.target.arena],
      me:{name:person?.name||profile()?.name||'我的昆塔',stamina:b.playerMaxHp,level:b.combat.level,
        avatar:state.avatar||person?.kuntaAppearance,loadout:b.ownedLoadout,capMask:b.combat.capMask},
      enemy:{...opponent(b.target),name:b.enemyName,stamina:b.enemyMaxHp}});
    return arena;
  }
  function updateHud(b){arena?.update(shownHp||{me:b.playerHp,enemy:b.enemyHp},state.avatar);}
  function animateAcceptedTurn(body,before,data){
    const next=battle();if(body.action!=='towerTurn'||data.replayed||document.hidden||view!=='battle'||!arena?.motion||!before||before.status!=='active'||before.id!==next?.id||before.target.targetId!==next.target.targetId||body.turn!==before.turn||next.turn!==before.turn+1||!['active','won','lost'].includes(next.status))return;
    // Only differences between validated snapshots are displayed. Source move
    // selection is local choreography; absent server skill/crit fields stay absent.
    const plan={key:[actor,server,generation,next.id,next.target.targetId,next.turn,state.revision].join(':'),snapshot:next,move:body.move,enemyDamage:Math.max(0,before.enemyHp-next.enemyHp),playerDamage:Math.max(0,before.playerHp-next.playerHp),playerHeal:Math.max(0,next.playerHp-before.playerHp),counter:next.enemyHp>0,playerMove:body.move==='defend'?'guard':['punch','wheel','kick'][(next.turn-1)%3],enemyMove:['spin','leaf','charge'][(next.turn-1)%3]};
    const token=++motionEpoch;motionBusy=true;resultReady=false;shownHp={me:before.playerHp,enemy:before.enemyHp};
    const played=arena.motion.playTurn(plan,{onImpact(side){if(token!==motionEpoch||!same())return;shownHp[side]=side==='me'?next.playerHp:next.enemyHp;updateHud(next);},onDone(){if(token!==motionEpoch||!same())return;motionBusy=false;resultReady=true;shownHp=null;render();}});if(!played){motionBusy=false;resultReady=true;shownHp=null;}
  }
  function workshop(){
    if(!same()||busy||retryBody||state?.busy||stale())return;
    host.BoxGame?.openYinweiFrame?.('canvas/yinwei/trainer.html?tab=repair','小强训练师 · 修复',scene);
  }
  function caseOffer(shell){
    const progress=state.summerCase;
    if(!progress||progress.owned)return;
    const hours=state.battleHours;
    if(!hours)return;
    const hour=at=>new Date(at+8*3600000).getUTCHours();
    const today=state.towerPrizes?.some(v=>v.targetId===targetId&&v.outcome==='won');
    const sign=node('aside','tw-case-offer');
    sign.append(node('b','','夏日惊喜　'+progress.wins+'/3'),
      node('span','',today?'今天已胜，换一只试试':hour(hours.start)+'–'+hour(hours.end)+' 时 · 每只每日首胜'));
    sign.title='本地规则 · 北京时间夏日双倍时段开战，累计 3 次有效首胜送一件。可以跨天。';
    shell.append(sign);
  }
  function caseDrop(parent,detail){
    const box=node('aside','tw-case-result tw-case-drop'),given=detail.after===3;
    box.append(node('b','',given?'获得夏日惊喜':'夏日惊喜'),
      node('strong','',given?'已放入隐卫背包':'塔战首胜 '+detail.after+' / 3'));
    if(given){
      box.append(button('查看法宝',()=>{
        if(!same()||blocked()||state?.busy||!state?.summerCase?.owned)return;
        upgradeId=null;view='prepare';notice='';render();board.showTalisman(caseId);
      },'tw-repair tw-case-open',!!retryBody||state.busy||stale()));
    }else box.append(node('small','','再胜 '+(3-detail.after)+' 次 · 可跨天'));
    parent.append(box);
  }
  function outcome(stage,b){
    const r=b.receipt,awarded=r.prize==='awarded',won=b.status==='won';
    const p=root.BoxBattleBoard.panel(won?'战斗胜利':b.status==='lost'?'战斗失败':'本场战斗已结束','tw-result '+b.status+(awarded?' prize-board':''),stage.live);
    root.BoxBattleBoard.caseResult(p.parentNode,b);
    if(r.summerCase)caseDrop(p.parentNode,r.summerCase);
    if(won&&r.qualified&&b.target.targetId===999+b.floor*5)p.parentNode.append(button('试炼勋章　›',()=>host.postMessage({
      type:'box-world:journey-go',rule:'trial-wall',destination:'trial',target:{account:actor,scene,server}
    },root.location.origin),'tw-trial-wall',!!retryBody));
    if(won&&r.qualified&&r.towerMask&&b.target.targetId===999+b.floor*5)
      p.parentNode.append(button('面具勋章　›',()=>host.postMessage({
        type:'box-world:journey-go',rule:'mask-wall',destination:'mask',target:{account:actor,scene,server}
      },root.location.origin),'tw-mask-wall',!!retryBody));
    if(r.cupid)p.parentNode.append(button('爱心宝宝　'+r.cupid.slot+' / 3　›',()=>host.postMessage({
      type:'box-world:journey-go',rule:'cupid',destination:'progress',target:{account:actor,scene,server}
    },root.location.origin),'tw-cupid',!!retryBody));
    if(r.wear?.length){
      const box=node('aside','tw-wear-result');
      box.append(node('strong','','装备耐久'));
      for(const w of r.wear)box.append(node('p',w.after<=3?'low':'',(w.slot==='weapon'?'武器':'面具')+'　'+w.before+' → '+w.after+(w.removed?' · 已卸下':'')));
      if(host.BoxGame?.openYinweiFrame)box.append(button('找小强修复',workshop,'tw-repair',!!retryBody||state.busy||stale()));
      p.parentNode.append(box);
    }
    const controls=node('div','tw-buttons'),again=()=>{upgradeId=null;view='prepare';notice='';render();};
    if(awarded){
      const sheet=board.prizes(p,r,leave,{disabled:!!retryBody});
      if(r.treasure){
        sheet.classList.add('tw-keeper-sheet');
        if(r.towerMask)sheet.classList.add('tw-keeper-pair');
        treasurePanel(sheet,b.target.treasure,r.treasure,true);
        if(r.towerMask)treasurePanel(sheet,b.target.towerMask,r.towerMask,true);
      }
      if(r.envoyXp)sheet.append(node('p','tw-envoy-xp','密使经验 ×2'+(b.card?.effect==='xp'?' · 经验卡保留':'')));
      if(r.sports?.itemId==='60015'){
        const badge=button('勇气之翼 +'+r.sports.amount+'　›',()=>host.postMessage({
          type:'box-world:journey-go',rule:'wing-board',destination:'wings',target:{account:actor,scene,server}
        },root.location.origin),'tw-rings tw-wings',!!retryBody);
        badge.title='查看第五季分榜';sheet.append(badge);
      }else if(r.sports)sheet.append(node('p','tw-rings','团结圈圈 +'+r.sports.amount));
    }else{
      const reason={'daily-claimed':'今天已领过这只塔怪的同结果奖励','needs-attack':'需要使用武器攻击才可获得奖励',unfinished:'本次战斗未决出有效胜负'}[r.prize];
      p.append(node('p','tw-result-target',b.target.name+' Lv'+b.target.level));
      const rewards=node('div','tw-result-values');
      for(const [label,value]of [['经验','+0'],['物品','0'],['盒币','+0']]){
        const cell=node('p');cell.append(node('span','',label),node('b','',value));rewards.append(cell);
      }
      if(r.sports)p.append(node('p','tw-rings','团结圈圈 +'+r.sports.amount));
      p.append(rewards,node('p','tw-result-contract',reason||'本场不发放经验、物品或盒币'),node('p','tw-result-saved','本场记录已由服务器保存'));
    }
    controls.append(button('再次备战',again,'tw-button primary',!!retryBody),button('返回塔层',leave,'tw-button',!!retryBody));p.append(controls);
  }
  function combat(){
    const b=battle();if(!b){view='prepare';destroyArena();app.replaceChildren();prepare();return;}const stage=ensureArena(b);updateHud(b);if(!motionBusy)stage.motion?.project(b);stage.live.replaceChildren();
    if(b.mentorAid&&(b.status==='active'||!resultReady)){
      const aid=b.mentorAid;
      stage.live.append(node('div','tw-mentor-live'+(aid.used?' used':''),
        '师父驾到 · '+(aid.used?'第 '+aid.turn+' 回合助战 +':'首击 +')+aid.power));
    }
    if(countdown&&!stage.entered){stage.entered=true;stage.motion?.enter();}
    const log=node('p','tw-battle-log',(b.log||[]).slice(-2).join('\n'));log.setAttribute('role','log');if(b.status==='active'||!resultReady)stage.live.append(log);
    if(b.status==='active'){
      const controls=node('div','tw-battle-controls');if(countdown){const counter=node('output','tw-countdown',countdown);counter.setAttribute('aria-live','polite');stage.live.append(counter);const token=generation;wake=setTimeout(()=>{wake=0;if(token===generation&&same()&&auto){countdown--;render();}},900);}
      const waiting=b.nextTurnAt>time(),disabled=blocked()||waiting||!!countdown||motionBusy;controls.append(button(auto||motionBusy?'暂停':'继续战斗',()=>{auto=!(auto||motionBusy);countdown=0;cancelMotion();render();},'tw-button primary',blocked()),button('武器攻击',()=>{auto=false;turn('attack');},'tw-button',disabled),button('格挡',()=>{auto=false;turn('defend');},'tw-button',disabled),button('凝神',()=>{auto=false;turn('focus');},'tw-button',disabled||b.focusUsed));stage.live.append(controls);
      stage.live.append(button('跳过',openSkipQuote,'tw-skip-entry',!catalog||!state||!!retryBody||stale()||failed||!!skipQuote||!!countdown,true));
      if(!countdown&&!blocked()&&!motionBusy){const token=generation;if(auto)wake=setTimeout(()=>{wake=0;if(token===generation&&same()&&auto)turn('attack');},Math.max(1200,b.nextTurnAt-time()+20));else if(waiting)wake=setTimeout(()=>{wake=0;if(token===generation&&same())render();},Math.max(20,b.nextTurnAt-time()+20));}
    }else{auto=false;countdown=0;if(resultReady)outcome(stage,b);}
  }
  function render(){
    clearTimeout(wake);wake=0;syncSkipQuote();if(!same())return;app.querySelector('.tw-shell')?.remove();if(view!=='battle'||!state||!target()){destroyArena();app.replaceChildren();}if(state&&target()){if(view==='battle')combat();else prepare();}else {const empty=node('section','tw-empty');empty.append(node('h2','','使命之塔'),node('p','',!targetId?'没有选择有效的塔怪':state===null&&catalog?'请先成为隐卫并登记昆塔，再挑战塔怪':'正在读取备战资料'));app.append(empty);}
    const shell=node('div','tw-shell');app.append(shell);if(view!=='battle'){const heading=node('h1','tw-title','备战');heading.setAttribute('aria-label','使命之塔'+'〇一二三四五六七八九'[Number(scene.charAt(5))]+'层 · '+(target()?target().name+' Lv'+target().level+' 备战':''));shell.append(heading);}
    if(view!=='battle'||!battle()||battle().status==='active'||!resultReady)shell.append(button('返回塔层',leave,'tw-close',!!retryBody));const shortage=needsSupplies();const status=node('p','tw-status',view==='battle'&&!failed?'':failed?notice:shortage||notice);status.setAttribute('role','status');shell.append(status);
    if(view==='prepare'&&state&&!retryBody&&!failed&&!shortage&&!notice&&!board.showingBag){
      caseOffer(shell);
      const worn=['weapon','mask'].map(s=>state.loadout[s]).filter(g=>g?.maxDurability);
      const list=worn.map(g=>(g.type==='weapon'?'武器':'面具')+' '+g.durability+'/'+g.maxDurability);
      const damaged=state.bag.some(item=>item.durability<item.maxDurability);
      if(list.length||damaged){
        const bar=node('div','tw-care');
        if(list.length)bar.append(node('span','','耐久　'+list.join('　')+'　·　出招并分胜负后各减 1'));
        if(damaged&&host.BoxGame?.openYinweiFrame)bar.append(button('找小强修复',workshop,'tw-repair',state.busy||stale()));
        shell.append(bar);
      }
    }
    if(retryBody||failed||shortage){
      // A previous result may already have put a button in this row.
      const controls=view!=='battle'&&app.querySelector('.tw-footer');
      const footer=controls||node('div','tw-footer');
      if(!controls)shell.append(footer);
      if(retryBody)footer.append(button('重试刚才的操作',async()=>{
        const body=retryBody,ok=await action(body);
        if(ok&&same()&&body.action==='startTower'){view='battle';auto=false;render();}
      },'tw-button primary'));
      else footer.append(button('重新读取',refresh,'tw-button'));
    }
  }
  async function boot(){
    try{if(!profile()?.account)await root.BoxAPI.requireSession();const p=profile();actor=String(p.account);server=p.server;scene=p.scene;if(targetId&&roomOf(targetId)!==scene)targetId=null;if(!same()){notice='请在使命之塔内选择怪物';failed=true;app.append(node('p','tw-empty',notice));return;}render();if(!targetId)return;const token=generation,results=await Promise.allSettled([request('/api/players/'+encodeURIComponent(actor)+'/public'),request('/api/kunta/catalog')]);if(token!==generation||!same())return;if(results[0].status==='fulfilled'&&String(results[0].value.user?.account)===actor)person=results[0].value.user;const c=results[1].status==='fulfilled'?results[1].value.tower:null;if(!c||!Array.isArray(c.targets)||c.targets.length!==ids.size||new Set(c.targets.map(t=>t.targetId)).size!==ids.size||c.targets.some(t=>!validTarget(t)||
      !Number.isSafeInteger(t.fee?.energy)||t.fee.energy<1||!Number.isSafeInteger(t.fee.minimum)||t.fee.minimum<t.fee.energy||
      !Number.isSafeInteger(t.fee.orders)||t.fee.orders<0))throw Error('塔怪资料暂时无法核对，请返回塔层重试');catalog=c;await refresh();if(same()&&battle()?.status==='active'){view='battle';auto=false;render();}}
    catch(error){notice=error.message||'塔战暂时无法打开';failed=true;auto=false;if(actor&&same())render();else app.append(node('p','tw-empty',notice));}
  }
  for(const name of ['box:logout','pagehide'])listen(host,name,stop);if(host!==root)listen(root,'pagehide',stop);listen(host,'box:profile',()=>{if(actor&&!same())stop();});listen(host,'box:scenechanged',e=>{const next=e.detail?.id||e.detail?.scene;if(actor&&(!same()||next&&next!==scene))stop();});
  listen(host,'box:kunta-updated',e=>{const hint=e.detail;if(!same()||String(hint?.account)!==actor||!Number.isSafeInteger(hint.revision)||hint.revision<=Math.max(hintedRevision,state?.revision??-1))return;hintedRevision=hint.revision;if(!busy&&!retryBody)refresh();});listen(root,'keydown',e=>{if(skipQuote&&(e.key==='Escape'||e.key==='Tab')){e.preventDefault();if(e.key==='Escape'){if(!skipQuote.paying){closeSkipQuote(true);}}else if(quoteMatches(skipQuote.scope)){const choices=[skipQuote.pay,skipQuote.cancel,skipQuote.exchange,skipQuote.read].filter(b=>!b.disabled&&!b.hidden),at=choices.indexOf(document.activeElement);choices[(at+(e.shiftKey?-1:1)+choices.length)%choices.length]?.focus?.();}else closeSkipQuote();return;}if(e.key==='Escape'&&!busy&&!retryBody){e.preventDefault();if(board.showingBag){board.dismiss();render();}else leave();}});listen(document,'visibilitychange',()=>{if(document.hidden){loading?.close();closeSkipQuote();auto=false;countdown=0;cancelMotion();render();}});
  listen(host,'box:crystals',()=>paintSkipQuote());
  if(host!==root)app.classList.add('embedded');
  root.BoxTowerBattle={refresh,close:stop,get state(){return state;},get targetId(){return targetId;}};boot();
})(window);
