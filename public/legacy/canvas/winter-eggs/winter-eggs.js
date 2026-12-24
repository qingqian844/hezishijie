(function(root){
  'use strict';
  const places=[['1','中央车站','圣诞树上方'],['5','妞妞小庄','集市右下方'],['7','干巴巴湿地','足球左下方']];
  const names={pray:'祈祷',bless:'祝福'},dayMs=86400000;
  const beijing=time=>Math.floor((time+8*3600000)/dayMs);
  function validVisit(r){
    return r&&['pray','bless'].includes(r.action)&&typeof r.id==='string'&&typeof r.requestId==='string'&&
      Number.isSafeInteger(r.at)&&beijing(r.at)===r.day&&Number.isInteger(r.server)&&r.item==='60032'&&
      [0,1].includes(r.amount)&&typeof r.guaranteed==='boolean'&&(!r.guaranteed||r.amount===1);
  }
  const positive=n=>Number.isSafeInteger(n)&&n>0;
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  const ids=['71000017','71000009'],materials=['丫丫棍','初级白水晶'];
  const eggName=n=>['一','二','三'][n-1];
  const validOrder=(r,action)=>r?.action===action&&typeof r.id==='string'&&typeof r.requestId==='string'&&
    positive(r.server)&&Number.isSafeInteger(r.at)&&beijing(r.at)===r.day&&positive(r.round)&&positive(r.season);
  function prize(r){
    const item=r?.reward;
    if(!validOrder(r,'smash')||typeof r.hammer!=='string'||![1,2,3].includes(r.egg)||item?.quantity!==1)return false;
    if(item.kind==='seed')return item.itemId==='22000002'&&item.name==='草莓种子';
    if(item.kind==='card')return item.itemId==='60000001'&&item.name==='1次双倍经验卡'&&positive(item.left)&&item.left<=100;
    return item.kind==='relic'&&['relic:61020007','relic:61020012','relic:61020042'].includes(item.itemId)&&
      positive(item.level)&&typeof item.instanceId==='string'&&typeof item.name==='string';
  }
  function forged(r){
    return validOrder(r,'forge')&&count(r.vitality)&&r.vitality<20;
  }
  function supplies(f,p){
    const h=f.forge;
    return h&&count(h.used)&&count(h.earned)&&h.earned-h.used===f.stars&&typeof h.enrolled==='boolean'&&
      count(h.vitality)&&h.vitality<=20&&Array.isArray(h.inputs)&&h.inputs.length===2&&
      h.inputs.every((m,i)=>m?.id===ids[i]&&m.need===1&&m.name===materials[i]&&
        m.have===p.inventory.items.filter(row=>String(row[1])===m.id).length&&
        m.source?.scene===places[i][0]&&m.source.materialId===m.id)&&
      (h.hammer===null||forged(h.hammer))&&(h.last===null||prize(h.last));
  }
  function verify({profile,festival:f,serverTime,receipt:r,replayed},body){
    if(!f||['account','scene','server'].some(k=>profile[k]!==f[k])||!Number.isSafeInteger(serverTime)||
       f.day!==beijing(serverTime)||f.item!=='60032'||!Number.isSafeInteger(f.stars)||f.stars<0||
       !Array.isArray(f.eggs)||f.eggs.length!==places.length)return false;
    const w=f.window;
    if(w!==null&&(!Number.isSafeInteger(w?.season)||w.season<2012||Date.UTC(w.season,11,20)!==w.first*dayMs||
       Date.UTC(w.season+1,0,9)!==w.last*dayMs||w.first>f.day||w.last<f.day))return false;
    if(!f.eggs.every((egg,i)=>egg?.scene===places[i][0]&&egg.name===places[i][1]&&
      (egg.visit===null||w&&validVisit(egg.visit)&&egg.visit.day===f.day&&egg.visit.season===w.season&&egg.visit.scene===egg.scene)))return false;
    const snow=f.snow;
    if(!supplies(f,profile)||!snow||snow.day!==f.day||snow.season!==(f.window?.season??null)||
      !count(snow.stars)||snow.stars>f.forge.earned||snow.win!==null&&(!f.window||snow.win?.day!==f.day||
      snow.win?.item!=='60032'||![0,1].includes(snow.win?.amount)))return false;
    if(!body)return r===undefined;
    if(typeof replayed!=='boolean'||!['server','scene','day'].every(k=>body[k]===r[k]))return false;
    if(body.action==='forge')return forged(r)&&r.round===body.round&&(replayed||f.forge.hammer?.id===r.id);
    if(body.action==='smash')return prize(r)&&r.hammer===body.hammer&&r.egg===body.egg&&
      (replayed||f.forge.last?.id===r.id&&f.forge.last.reward.itemId===r.reward.itemId);
    return validVisit(r)&&
      (r.day!==f.day?replayed:f.eggs.some(e=>e.visit?.id===r.id&&e.visit.requestId===r.requestId&&
        e.visit.action===r.action&&e.visit.amount===r.amount));
  }
  function wishes({list,nav,source,body,note,button,el,go,check,refresh,redisplay}){
    const {festival:f,receipt:r}=source;
    for(const [i,{name,visit,scene}] of f.eggs.entries()){
      const here=scene===f.scene,box=el('article',null,'place'+(here?' here':'')+(visit?' visited':''));
      const choices=el('div',null,'choices');
      box.append(el('h2',name),el('small',(here?'你在这里 · ':'')+places[i][2]),el('div',null,'egg'),
        el('strong',!f.window?'等待双诞嘉年华':visit?'已'+names[visit.action]+(visit.amount?' · 幸运星 +1':' · 暂未得星'):'福蛋等你来许愿'),choices);
      if(!f.window||visit)choices.append(el('span',!f.window?'活动未开启':f.day===f.window.last?'本季已许愿':'明天再来'));
      else if(!here)button(choices,'前往'+name,()=>go(scene,'winterEggs',true));
      else for(const action of ['pray','bless']){
        const verb=names[action];
        button(choices,verb,()=>check('要在'+name+'的福蛋前'+verb+'吗？\n这枚福蛋今天只能在祈祷和祝福中选一次。',
          {action,scene,server:f.server,day:f.day,confirmed:true},'不消耗材料，确认后有机会获得 1 颗幸运星。'),action==='pray'?'accept':'');
      }
      list.append(box);
    }
    nav.append(el('strong','本季幸运星 × '+f.stars));
    if(f.window)button(nav,f.snow.win?'今天已胜呆呆':'挑战雪人呆呆',()=>go('snowman','winterEggs',true),'',!!f.snow.win);
    button(nav,'去砸金蛋',()=>{page='gold';redisplay();},'accept');
    button(nav,'刷新',refresh);button(nav,'返回',()=>go(),'quiet');
    if(body)note((source.replayed?'已核对原收据。':'')+names[r.action]+'完成，'+(r.amount?'获得 1 颗幸运星！':'这次没有得到幸运星。'));
    else if(!f.window)note('每年 12 月 20 日至次年 1 月 9 日开放，按北京时间结算。');
    else if(f.eggs.every(e=>e.visit))note('今天的三枚福蛋都找到了！'+(f.day===f.window.last?'今天是本季最后一天。':'明天可以再来许愿。'));
    else note('在福蛋前祈祷或祝福，有机会得到幸运星。\n前往别处后，点场景里的福蛋继续许愿。');
  }
  let page=location.hash==='#gold'?'gold':'eggs';
  function gold({list,nav,source,body,note,button,el,go,check,refresh,redisplay}){
    const {festival:f,receipt:r,replayed}=source,h=f.forge;
    const travel=v=>go(v,'winterEggs',true),open=key=>{page=key;redisplay();};
    const order={day:f.day,scene:f.scene,server:f.server,confirmed:true};
    const {hammer,last,vitality,inputs}=h,mis=inputs.find(m=>m.have<m.need);
    const ready=f.window&&!hammer&&!mis&&f.stars&&vitality;
    function option(box,label,tip,id,fn,have){
      const node=button(box,'',fn,'material '+id+(have?' enough':''));
      node.setAttribute('aria-label',label);node.title=tip;
      node.append(el('b',label.replace('去收集','')+'  '+have+'/1'),el('small',tip));
    }
    const eggs=el('div',null,'gold-row');
    for(const n of [1,2,3]){
      const label='砸第'+eggName(n)+'枚';
      button(eggs,hammer?label:'第'+eggName(n)+'枚',()=>check('确定用一把幸运锤砸开第'+eggName(n)+'枚金蛋吗？\n奖品会直接放进种子仓库或隐卫背包。',
        {...order,action:'smash',hammer:hammer.id,egg:n},'每把锤子只能砸一枚金蛋。取消不会消耗锤子。'),'gold-egg',!hammer);
    }
    const stock=el('div',null,'materials');
    option(stock,'去收集丫丫棍','中央车站 · 修理垃圾箱','stick',()=>travel(ids[0]),inputs[0].have);
    option(stock,'去收集初级白水晶','妞妞小庄 · 观赏彩色气球','gem',()=>travel(ids[1]),inputs[1].have);
    option(stock,'幸运星','福蛋许愿 · 挑战呆呆','star',()=>open('eggs'),f.stars);
    list.append(eggs,stock);
    nav.append(el('strong','活力 '+vitality+' 点'));
    if(hammer)nav.append(el('strong','幸运锤 × 1','hammer'));
    else button(nav,'打造幸运锤',()=>check('用丫丫棍、初级白水晶和幸运星各 1 份，\n再用 1 点职业活力打造一把幸运锤吗？',
      {...order,action:'forge',round:h.used+1},'确认后扣除材料和活力。幸运锤可以留到活动结束后使用。'),'accept forge',!ready);
    button(nav,'寻找福蛋',()=>open('eggs'));
    if(f.window&&!hammer&&!last)button(nav,'雪人呆呆',()=>travel('snowman'));
    if(last)button(nav,'上次礼物',()=>open('last'));
    button(nav,'刷新',refresh,'quiet');button(nav,'返回',()=>go(),'quiet');
    const prompt=hammer?'选上方一枚金蛋，看看有什么礼物！':!f.window?'打造时间为每年 12 月 20 日至次年 1 月 9 日。':
      mis?'还缺'+mis.name+'，点材料可以去收集。':!f.stars?'还缺幸运星，去找福蛋或到密道挑战呆呆吧！':!vitality?'还需 1 点职业活力，请等活力恢复后刷新。':
      '材料够了！用 1 点职业活力，打造一把幸运锤。';
    const extra=h.enrolled?'可能得到草莓种子、双倍经验卡或稀有法宝。':'未登记隐卫可得草莓种子，登记后还可能得到隐卫奖品。';
    note((body?(replayed?'已核对原收据。':'幸运锤打造好啦！'):'')+prompt+'\n'+extra);
  }
  function gift({list,nav,source,body,note,button,el,go,redisplay}){
    const r=body?source.receipt:source.festival.forge.last,item=r.reward,seed=item.kind==='seed';
    const box=el('article',null,'gift '+item.kind);
    box.append(el('div',null,'prize-image'),el('strong',item.name+' × '+item.quantity),
      el('span',seed?'已放入农场种子仓库':item.kind==='card'?'已放入隐卫背包 · 补给站':'已放入隐卫背包 · '+item.level+' 级可装备'));
    list.append(box);
    note((!body?'上次的礼物。':source.replayed?'已核对原收据。':'恭喜你！')+'第'+eggName(r.egg)+'枚金蛋里有'+item.name+'。');
    button(nav,seed?'去种子仓库':'查看隐卫背包',()=>go(seed?'farm':'bag','winterEggs',true),'accept');
    button(nav,'回到金蛋',()=>{page='gold';redisplay();});
    button(nav,'返回',()=>go(),'quiet');
  }
  function draw(view){
    const {$,body,source}=view;
    if(body?.action==='smash'||page==='last'&&source.festival.forge.last){
      page='gold';$('title').textContent='元旦乐翻天 · 金蛋礼物';
      $('rules').textContent='本地重温　·　每枚金蛋只收一次，查看原收据不会重复发放';
      return gift(view);
    }
    if(page==='gold'){
      $('title').textContent='元旦乐翻天 · 砸金蛋';
      $('rules').textContent='本地设定　·　三种材料各 1 份　·　隐卫得种子 50%、卡 40%、法宝 10%，法宝集齐转卡，卡满转种子';
      return gold(view);
    }
    $('title').textContent='元旦乐翻天 · 寻找福蛋';
    $('rules').textContent='12 月 20 日至次年 1 月 9 日　·　本地设定　每处每天 1 次，得星机会一半，前两枚落空则第三枚必得';
    wishes(view);
  }
  root.BoxCounter({path:'/api/winter-eggs',draw,verify,changes:(_,body)=>body.action==='forge'});
})(window);
