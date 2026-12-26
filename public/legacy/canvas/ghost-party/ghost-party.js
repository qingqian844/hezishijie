(function(root){
  'use strict';
  const recipes=['22000002','22000003','22000023','22000010'],amounts=[9,6,3,2],relics=['61020004','61020008','61020032','61020031'];
  const whole=x=>Number.isSafeInteger(x)&&x>=0;
  const cornId='22000010',edition=day=>{
    const year=new Date(day*86400000).getUTCFullYear(),opening=y=>Date.UTC(y,9,18)/86400000;
    return opening(day<opening(year)?year-1:year);
  };
  const validDay=n=>Number.isSafeInteger(n)&&n>=0&&n<100000000;
  function validCorn(c){
    return c?.id===cornId&&c.quantity===10&&validDay(c.day)&&edition(c.day)===c.first&&
      whole(c.days)&&c.days<=Math.min(c.day-c.first+1,14)&&typeof c.today==='boolean'&&
      (c.today?c.days>0:c.days<=c.day-c.first)&&c.annual===(c.day<c.first+14)&&c.canClaim===(!c.today&&c.days<14);
  }
  function checkSeeds(r,c,replayed){
    if(r.id!==cornId||r.quantity!==10||!validDay(r.day)||edition(r.day)!==r.first||
       !whole(r.days)||!r.days||r.days>Math.min(14,r.day-r.first+1)||r.day>c.day)return false;
    if(c.first!==r.first)return replayed&&r.first<c.first;
    return r.day===c.day?c.today&&c.days===r.days:replayed&&c.days>=r.days&&(!c.today||c.days>r.days);
  }
  function verify({party:v,profile:p,receipt:r,replayed},body,same){
    if(!same(v)||!['4','nongshe'].includes(v.scene)||!whole(v.days)||v.days>4||!whole(v.tickets)||v.tickets>v.days||!whole(v.pendingCandy)||v.pendingCandy>v.days||
      ![v.enrolled,v.today,v.done,v.hasHat].every(x=>typeof x==='boolean')||!/^[a-f0-9]{32}$/.test(v.ticket)||
      !validCorn(v.corn)||v.recipes?.length!==4||!v.recipes.every((item,i)=>item.id===recipes[i]&&item.count===amounts[i]&&(i!==3||item.name==='玉米')&&(item.stock===null||whole(item.stock)))||
      v.gear?.length!==4||!v.gear.every((item,i)=>item.id===relics[i]&&typeof item.owned==='boolean'&&whole(item.levelReq)))return false;
    if(!body)return !r;
    if(typeof replayed!=='boolean'||r?.ticket!==body.ticket||v.ticket===body.ticket||r.id!==body.id)return false;
    if(body.action==='corn')return body.confirmed===true&&checkSeeds(r,v.corn,replayed);
    if(body.action==='candy')return r.id==='16023'&&Number.isSafeInteger(r.earnedDay)&&(replayed||p.inventory.items.some(row=>row[1]==='16023'));
    if(body.action==='give')return v.days>0&&v.recipes.some(item=>item.id===r.id&&item.count===r.count&&item.name===r.name);
    if(body.action==='exchange')return v.gear.some(item=>item.id===r.id&&item.name===r.name&&item.owned);
    return body.action==='hat'&&v.hasHat&&r.id==='10267'&&p.inventory.caps.some(row=>row[0]===r.id);
  }
  function draw({source:{party:v,receipt:r,replayed,profile:p},list,nav,note,el,button,go,check,refresh}){
    const image=(src,cls,alt='')=>{const img=el('img',null,cls);img.src=src;img.alt=alt;return img;};
    const {ticket,today,days,tickets,hasHat,done,enrolled}=v;
    const farm=el('article',null,'farm'),rewards=el('article',null,'rewards');
    farm.append(el('h2','食神奶奶的食材篮'),el('p',done?'奖励所需食材已集齐':today?'今天已贡献，明天再来吧！':'每日选一份收成，得一张兑换券'));
    for(const item of v.recipes){
      const {id,stock,count,name}=item,short=stock===null||stock<count;
      const row=el('div',null,'crop'),text=el('div');
      text.append(el('b',name+' × '+count),el('small','仓库：'+(stock??'待核对')));
      row.append(el('span',null,'icon crop-'+id),text);
      button(row,done?'已集齐':today?'已贡献':short?'不足':'交'+name,()=>check(
        '从农场仓库交出 '+count+' 个'+name+'，换一张兑换券吗？',
        {action:'give',id,ticket},'每天只能选一种。只扣仓库收成，不会扣种子。'),'',done||today||short);
      farm.append(row);
    }
    const c=v.corn;
    farm.append(el('small',(c.annual?'十月专场':'本机补领')+' · 玉米种子已领 '+c.days+' / 14 天','corn-days'));
    const title=el('h2','隐卫装备'),items=el('div',null,'gear');
    title.append(el('span','兑换券 × '+tickets));
    for(const gear of v.gear){
      const {id,name,type,levelReq,owned}=gear;
      const cell=el('div',null,'prize');
      cell.append(image('../yinwei/assets/relics/'+id+'.svg'),el('b',name),el('small',(type==='auxiliary'?'辅助':'法宝')+' · Lv.'+levelReq));
      const take=button(cell,owned?'已拥有':'兑一件',()=>check(
        '使用一张兑换券换取「'+name+'」吗？',
        {action:'exchange',id,ticket},'放进隐卫装备栏，不自动装备。兑换不会熄灭南瓜灯。'),'',owned||!tickets||!enrolled);
      take.setAttribute('aria-label',(owned?'已拥有':'兑换')+name);items.append(cell);
    }
    rewards.append(title,items,el('p',enrolled?'一张券任选一件，不会自动穿戴。':'先到密道登记隐卫才能换装备，兑换券会保留。'));
    const row=el('div',null,'lamps'),lights=el('div');
    for(let i=0;i<3;i++)lights.append(image('lamp.svg',days>i?'lit':'dark','第'+(i+1)+'盏'+(days>i?'已点亮':'未点亮')));
    lights.append(el('small','任选三天点灯 · '+Math.min(days,3)+'/3'));
    row.append(lights,image('witch-0.svg','hat'));
    button(row,hasHat?'已领女巫帽':'领女巫帽',()=>check('三盏南瓜灯都亮啦！要把女巫帽放进背包吗？',
      {action:'hat',id:'10267',ticket},'不消耗兑换券。可在公民背包里佩戴。'),'accept',hasHat||days<3);
    rewards.append(row);list.append(farm,rewards);
    note(r?r.action==='corn'?(replayed?'已核对原收据，玉米种子没有重复发放。':'10 颗玉米种子已放入仓库。农场 2 级可种，收获后再交食材点灯。'):
      r.action==='candy'?'万圣节糖果已放进普通背包，点开一颗可得 1～20 盒币。':r.action==='give'?'已交 '+r.count+' 个'+r.name+'，获得一张兑换券，还可以领一颗糖。':r.action==='hat'?'女巫帽已放进公民背包！':'已兑换「'+r.name+'」，去隐卫装备里看看吧。':
      days>=3&&!hasHat?'三盏南瓜灯已点亮，可以领取女巫帽啦！':done?'不用再交食材啦。':today?'今天来过啦！换装备不影响点灯进度。':'欢迎帮食神奶奶准备派对！连续或隔天参加都可以。');
    const grant=button(nav,c.today?'今日种子已领':c.days===14?'已领齐 14 份':'免费领 10 颗玉米种子',()=>check(
      (c.annual?'10 月 18 至 31 日，每天一份。':'本机补领，每天一份，最多补齐 14 天。')+'\n要领 10 颗玉米种子吗？',
      {action:'corn',id:cornId,ticket,confirmed:true},'城东和农舍每天合领一次。存入种子仓库，农场 2 级可种，收获后再交食材。'
    ),'accept corn-grant',!c.canClaim);
    grant.prepend(image('../../life/market/ordinary-corn.svg','corn-icon'));
    button(nav,'去农场种玉米',()=>go('farm','ghostParty',true),'quiet');
    if(hasHat&&p.inventory.caps.some(row=>String(row[0])==='10267'))
      button(nav,'试戴女巫帽',()=>go('10267','ghostParty',true),'accept');
    if(v.pendingCandy){
      const pick=button(nav,'领一颗糖',()=>check('还有 '+v.pendingCandy+' 颗万圣节糖果待领，要领一颗吗？',
        {action:'candy',id:'16023',ticket},'放进普通背包，拆开才得盒币。不扣兑换券，也不是隐卫装备。'),'accept');
      pick.prepend(image('../../UI/item/16023.svg','sweet'));
    }
    button(nav,'刷新',refresh,'quiet');button(nav,'回到'+(v.scene==='4'?'城东':'农舍'),()=>go());
  }
  root.BoxCounter({path:'/api/ghost-party',draw,verify,watch:p=>[p.inventory.caps,p.inventory.items],changes:(_,body)=>body.action==='hat'||body.action==='candy'});
})(window);
