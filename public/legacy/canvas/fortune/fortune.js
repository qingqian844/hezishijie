(function(root){
  'use strict';
  const fromDream=location.hash==='#dream'&&root.parent.BoxAPI?.getProfile()?.scene==='meditationRoom';
  let last=false,machine=location.hash==='#summer'||fromDream,bookOpen=false;
  const gifts={wealth:'财神红包',blessing:'福神红包',nian:'年兽来袭'};
  const packet={wealth:[2,4],blessing:[6,1]};
  const natural=n=>Number.isSafeInteger(n)&&n>=0;
  const valid=rows=>Array.isArray(rows)&&rows.length<=5&&rows.every((p,i)=>p?.rank===i+1&&
    (p.hidden===true?Object.keys(p).length===2:typeof p.mine==='boolean'&&typeof p.name==='string'&&natural(p.points)&&p.points>0));
  const wallet=root.parent.BoxCrystals,scope=wallet?.capture?.();
  function validPayment(c,r,b,replayed,w){
    if(r.id==='capsule')return !r.payment&&[2,3].includes(r.spent)&&
      (replayed||r.spent===c.price&&(r.spent===3||c.discounts>0));
    const p=r.payment;
    return r.id==='capsule:crystals'&&r.spent===0&&c.crystalDraws>0&&b.currency==='crystals'&&b.price===6&&b.confirmed===true&&
      typeof p?.id==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(p.id)&&p.amount===6&&
      natural(p.before)&&natural(p.after)&&p.before===b.expectedBalance&&p.after===p.before-6&&
      p.revision===b.walletRevision+1&&w?.revision>=p.revision&&
      (w.revision===p.revision?w.balance===p.after:replayed);
  }
  function verify({fortune:v,receipt:r,replayed,boxCrystals:w},body,same){
    if(!same(v)||![v.day,v.period,v.level,v.total,v.weekly,v.today,v.dailyLimit].every(natural)||
       v.day-v.period<0||v.day-v.period>6||v.today>v.dailyLimit||v.total<v.weekly||
       !/^[a-f0-9]{32}$/.test(v.ticket)||!valid(v.current)||!valid(v.last)||!Array.isArray(v.awards)||
       v.awards.length!==(v.last.some(p=>p.mine)?7:6)||!v.awards.every((p,i)=>p&&
       typeof p.eligible==='boolean'&&typeof p.claimed==='boolean'&&[p.bands,p.orders].every(n=>natural(n)&&n>0)&&
       (i<6?p.id==='level:'+p.level&&natural(p.level)&&natural(p.points)&&p.eligible===(v.level>=p.level&&v.total>=p.points):
        p.id==='week:'+(v.period-7)&&p.rank===v.last.find(x=>x.mine)?.rank&&p.eligible)))return false;
    const c=v.capsules;
    if(![2,3].includes(c?.price)||![v.nian,c.draws,c.balance,c.wealth,c.blessing,c.discounts,c.crystalDraws,c.spent].every(natural)||
       c.wealth+c.blessing>c.draws||c.discounts+c.crystalDraws>c.draws||
       c.spent!==(c.draws-c.crystalDraws)*3-c.discounts)return false;
    if(v.crystals===null?w!=null:!natural(w?.balance)||w.balance>1e9||!natural(w.revision)||!natural(w.mallPoints)||
       v.crystals?.price!==6||v.crystals.balance!==w.balance||v.crystals.revision!==w.revision||
       w.rules?.initialBalance!==0||w.rules.coinsPerCrystal!==1000||w.rules.towerSkipCost!==2||
       w.rules.singlePlayerOnly!==true)return false;
    if(!natural(c.envoyToday)||c.envoyToday>v.today||c.earnedToday!==v.today+c.envoyToday||
       c.dreamEarned!==undefined&&(!natural(c.dreamEarned)||!c.dreamEarned||c.dreamEarned%3)||
       c.earnedToday+(c.dreamEarned||0)>c.balance+c.spent)return false;
    const passes=v.duoduo;
    if(!natural(passes?.used)||typeof passes.active!=='boolean'||passes.active&&!passes.used||!natural(passes.remaining)||passes.draws!==c.draws||passes.remaining!==c.draws-passes.used)return false;
    if(!validBook(v.festival,c.draws))return false;
    if(!body)return !r;
    if(!r||r.ticket!==body.ticket||r.id!==body.id||r.server!==v.server||r.scene!==v.scene||!natural(r.day)||r.day>v.day)return false;
    if(body.action==='souvenir')return v.festival.items.some(i=>i.owned&&i.itemId===body.id&&i.name===r.name);
    if(body.action==='spin')return typeof replayed==='boolean'&&validPayment(c,r,body,replayed,w)&&natural(r.serial)&&r.serial>0&&
      natural(r.balance)&&Object.hasOwn(gifts,r.gift)&&r.serial<=c.draws&&
      (replayed===true||r.serial===c.draws&&r.balance===c.balance&&(r.gift==='nian'?v.nian>0:c[r.gift]>0));
    if(body.action==='unwrap')return Object.hasOwn(packet,r.id)&&r.bands===packet[r.id][0]&&r.orders===packet[r.id][1]&&
      natural(r.left)&&(replayed===true||c[r.id]===r.left);
    const prize=v.awards.find(p=>p.id===body.id);
    return [r.bands,r.orders].every(n=>natural(n)&&n>0)&&
      (prize?prize.claimed&&r.bands===prize.bands&&r.orders===prize.orders:replayed===true&&r.day<v.period);
  }
  const loot=p=>'橡皮筋 ×'+p.bands+'　密令 ×'+p.orders;
  const names={cracker:'新年爆竹',ingot:'金元宝',wealth:'财神符',door:'门神符',kitchen:'灶神符',luck:'福神符'};
  function validBook(book,draws){
    const rows=book?.items;
    return Array.isArray(rows)&&rows.length===6&&Object.keys(names).every(key=>rows.some(i=>
      i.itemId==='festival:'+key&&i.name===names[key]&&typeof i.description==='string'&&i.type==='talisman'&&
      typeof i.owned==='boolean'&&['stamina','strength','agility'].every(k=>natural(i.bonuses?.[k]))))&&
      book.available===Math.max(0,Math.min(6,draws)-rows.filter(i=>i.owned).length);
  }
  function drawBook({source:{fortune:v,receipt:r,replayed},list,nav,note,button,el,go,check,refresh,redisplay}){
    const {items,available}=v.festival,grid=el('section','','festival-gear');
    for(const item of items){
      const slot=el('article','','gear-tile'),label=el('section'),icon=el('img');
      icon.src='../yinwei/assets/kunta-equipment-v1/festival-'+item.itemId.split(':')[1]+'.svg';
      icon.alt=item.name;
      const {stamina,strength,agility}=item.bonuses;
      const bonus=['体力 +'+stamina,'力量 +'+strength,'敏捷 +'+agility].filter(s=>!s.endsWith('+0')).join('、');
      label.append(el('b',item.name),el('span',bonus));
      const obtain=()=>check('选择「'+item.name+'」吗？\n'+bonus+'\n'+item.description,
        {action:'souvenir',id:item.itemId,ticket:v.ticket},'用 1 次自选机会，法宝放到隐卫背包。');
      const text=item.owned?'拥有':available?'选择':'待领';
      slot.append(icon,label);
      button(slot,text,obtain,!item.owned&&available?'accept':'quiet',item.owned||!available)
        .setAttribute('aria-label',text+item.name);
      slot.append(el('p',item.description));grid.append(slot);
    }
    list.append(grid);
    const count=items.filter(i=>i.owned).length;
    note((r?.action==='souvenir'?(replayed?'此前已领取':'已领取')+r.name+'，请到隐卫背包装备。':
      count===6?'六件法宝全部集齐！':'每扭一次蛋就能自选一件，六种各限一件，旧次数也算。')+
      '\n已收集 '+count+'/6　·　剩余自选 '+available+' 次　·　招式在探险或塔战的第一次武器攻击时发动。');
    button(nav,'返回扭蛋机',()=>{bookOpen=false;redisplay();});
    button(nav,'返回运气榜',()=>{machine=bookOpen=false;redisplay();});
    button(nav,'刷新',refresh,'quiet');button(nav,'关闭',()=>go(),'quiet');
  }
  function dreamBack({button,nav,go}){
    if(fromDream)button(nav,'回梦想之藤',()=>go('dream','fortune',true),'dream-return');
  }
  function drawMachine({source:{fortune:v,receipt:r,replayed},list,nav,note,button,el,go,check,refresh,redisplay}){
    const c=v.capsules,result=r?.action==='spin',slot=el('section','',result?'capsule turning':'capsule');
    const w=v.crystals,price=c.price;
    const counts=el('div','','purse');
    counts.append(el('strong','扭蛋币 ×'+c.balance));
    if(w)counts.append(el('strong','盒晶 ×'+w.balance));
    slot.append(counts);
    const roll=()=>check('花 '+price+' 枚扭蛋币，转动一次隐卫扭蛋机？\n当前 '+c.balance+' 枚　·　转动后 '+(c.balance-price)+' 枚',
      {action:'spin',id:'capsule',ticket:v.ticket},(price===2?'密使价 · ':'')+'只用扭蛋币，不消耗盒币、盒晶或运气点。');
    const handles=el('div','','handles');
    button(handles,c.balance<price?'还差 '+(price-c.balance)+' 枚':'扭一次 · '+price+' 枚',roll,'crank',c.balance<price);
    if(w){
      const crystal=()=>check('用 6 盒晶转动一次隐卫扭蛋机？\n当前 '+w.balance+' 盒晶　·　转动后 '+(w.balance-6)+' 盒晶',
        {action:'spin',id:'capsule:crystals',currency:'crystals',price:6,expectedBalance:w.balance,
         walletRevision:w.revision,confirmed:true,ticket:v.ticket},'只扣游戏内已有的盒晶，不自动兑换，不消耗扭蛋币。确认后无法撤销。');
      if(w.balance<6&&wallet?.open)button(handles,'兑换盒晶',()=>{
        note('返回扭蛋机后点刷新。兑换不会自动扭蛋。');wallet.open();
      },'crank crystal');
      else button(handles,'扭一次 · 6 盒晶',crystal,'crank crystal',w.balance<6);
    }
    slot.append(handles);
    const book=el('section','','folio packets');
    book.append(el('h2','贺岁好礼　·　累计 '+c.draws+' 次'));
    for(const id of Object.keys(packet)){
      const row=el('div','','parcel '+id),details=el('section');
      const [bands,orders]=packet[id],name=gifts[id],contents=loot({bands,orders});
      details.append(el('b',name+' ×'+c[id]),el('p',contents));
      row.append(el('i',id==='wealth'?'财':'福'),details);
      const open=()=>check('拆开一个'+name+'？\n'+contents,{action:'unwrap',id,ticket:v.ticket},'道具放入隐卫背包。');
      button(row,'拆开',open,c[id]?'accept':'quiet',!c[id]).setAttribute('aria-label','拆开'+name);
      book.append(row);
    }
    const row=el('div','','parcel nian'),details=el('section');
    details.append(el('b','年兽来袭 ×'+v.nian),el('p','击退年兽得 3 运气，有机会掉面具。'));
    row.append(el('i'),details);
    button(row,'迎战',()=>go('nian','fortune',true),v.nian?'accept':'quiet',!v.nian);
    book.append(row,el('p','重温版概率：财神红包 40% · 福神红包 40% · 年兽 20%','caption'));
    list.append(slot,book);
    const history=replayed||r?.day<v.day?'上次收据：':'';
    const cost=result?(r.payment?'用了 6 盒晶，余额 '+r.payment.after+' 盒晶':'用了 '+r.spent+' 枚扭蛋币，余 '+r.balance+' 枚'):'';
    note(result?history+'第 '+r.serial+' 次扭蛋 · '+cost+'\n'+(r.gift==='nian'?'遇到年兽！可立即迎战，也能留到以后。':'抽到了'+gifts[r.gift]+'！点右边的「拆开」查看。'):
      r?.action==='unwrap'?history+'拆开'+gifts[r.id]+'，获得 '+loot(r):
      '副本、好友战每日计前 6 场，普通每场 1 枚，密使 2 枚。\n战斗收入 · 今天获得 '+c.earnedToday+' 枚（含密使加赠 '+c.envoyToday+' 枚） · 放飞累计 '+(c.dreamEarned||0)+' 枚 · 跨周保留');
    dreamBack({button,nav,go});
    button(nav,v.duoduo.active?'继续挑战多多':'挑战多多 · '+v.duoduo.remaining+' 次',()=>go('duoduo','fortune',true),'summer-tab',!v.duoduo.remaining&&!v.duoduo.active);
    button(nav,'新春法宝 · '+v.festival.available+' 次',()=>{bookOpen=true;redisplay();},'capsule-tab');
    button(nav,'返回运气榜',()=>{machine=false;redisplay();});
    button(nav,'探险副本',()=>go('trail','fortune',true));
    button(nav,'好友对战',()=>go('duels','fortune',true));
    button(nav,'刷新',refresh,'quiet');button(nav,'关闭',()=>go(),'quiet');
  }
  function draw(ui){
    const {source:{fortune:v,receipt:r},list,nav,note,button,el,go,check,refresh,redisplay}=ui;
    if(!v.level)machine=bookOpen=false;
    ui.$('title').textContent=bookOpen?'新春法宝':machine?'隐卫扭蛋机':'隐卫运气榜';
    ui.$('rules').textContent=bookOpen?'重温版 · 主法宝只可同时佩戴一件。卸下后仍在隐卫背包中。':
      machine?(v.capsules.price===2?'密使体验中 · 每次 2 枚扭蛋币':'普通每次 3 枚扭蛋币，密使 2 枚')+'。可另选 6 盒晶。本地每次扭蛋可挑战多多一次，旧记录也算。':'重温版 · 每周一北京时间零点结榜，前五名下周领奖。同分先达到者在前。领礼包不扣运气点。';
    if(ui.body?.id==='capsule:crystals'&&scope&&
       !wallet.accept?.({boxCrystals:ui.source.boxCrystals,profile:ui.source.profile},scope))
      wallet.refresh?.()?.catch(()=>{});
    if(bookOpen)return drawBook(ui);
    if(machine)return drawMachine(ui);
    const book=el('section','','folio'),prizes=el('section','','folio');
    const tabs=el('div','','switch'),rank=last?v.last:v.current;
    book.append(el('h2','运气排行榜'),tabs);
    for(const prev of [false,true]){
      const b=button(tabs,prev?'上周':'本周',()=>{last=prev;redisplay();},prev===last?'':'quiet');
      b.setAttribute('aria-pressed',String(last===prev));
    }
    if(!rank.length)book.append(el('p',last?'上周还没有排名。':'本周第一位幸运隐卫会是谁？','empty'));
    for(const p of rank){
      const row=el('div','','entry'+(p.mine?' mine':'')+(p.rank<=3?' lead':''));
      const name=el('span',p.hidden?'已隐藏':p.name+(p.mine?'（我）':''));
      name.title=name.textContent;
      row.append(el('i',p.rank),name,el('b',p.hidden?'—':p.points+' 点'));book.append(row);
    }
    book.append(el('p','我的本周运气点：'+v.weekly+'　今日计分：'+v.today+'/'+v.dailyLimit,'caption'));
    prizes.append(el('h2',v.level?'隐卫 '+v.level+' 级　·　累计 '+v.total+' 运气点':'运气等级大礼包'));
    for(const p of [...v.awards].sort((a,b)=>Number(!!b.rank)-Number(!!a.rank))){
      const week=!!p.rank,row=el('div','','award'+(week?' week':''));
      const name=week?'上周第 '+p.rank+' 名':p.level+' 级';
      const needs=el('b',name);if(!week)needs.append(el('small','  /  '+p.points+' 点'));
      row.append(needs,el('span',loot(p)));
      const take=()=>check('领取「'+name+'礼包」吗？\n'+loot(p),{action:'claim',id:p.id,ticket:v.ticket},'领取不会扣除运气点。');
      const label=p.claimed?'已领取':p.eligible?'领礼包':'未达成';
      button(row,label,take,p.eligible&&!p.claimed?'accept':'quiet',p.claimed||!p.eligible)
        .setAttribute('aria-label',(p.eligible&&!p.claimed?'领取':label)+' '+name+'礼包');
      prizes.append(row);
    }
    if(v.awards.length===6)prizes.append(el('p','等级礼包各领一次，运气点跨周累计。','caption'));
    list.append(book,prizes);
    note(r?.action==='claim'?(r.day===v.day?'已放入隐卫背包：':'历史收据：')+loot(r):
      !v.level?(fromDream||v.capsules.dreamEarned?'扭蛋币余额 '+v.capsules.balance+' 枚 · 放飞累计 '+(v.capsules.dreamEarned||0)+' 枚，登记前也保留。\n':'')+
        '先去密道找铁甲守卫，登记成为隐卫后再来吧！':
      '好友对战、好友切磋或挑战副本：每天前 '+v.dailyLimit+' 场胜得 2 点，平或负得 1 点。\n同一好友每天只计一场，守卫和退出不计分。副本几率遇年兽，完成悬赏必遇！');
    const trip=key=>()=>go(key,'fortune',true);
    dreamBack(ui);
    if(!v.level)button(nav,'前往密道',trip('guard'),'accept');
    else{
      button(nav,'扭蛋机 · '+v.capsules.balance+' 币',()=>{machine=true;redisplay();},'capsule-tab');
      button(nav,'好友对战',trip('duels'));
      button(nav,'道场切磋',trip('sparring'));
      button(nav,'探险副本',trip('trail'));
      if(v.nian)button(nav,'年兽来袭 ×'+v.nian,trip('nian'),'accept');
      button(nav,'怪物悬赏令',()=>go('desk','bounty',true));
    }
    button(nav,'刷新',refresh,'quiet');button(nav,'关闭',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/fortune',draw,verify,changes:()=>false,watch:p=>p.coins});
})(window);
