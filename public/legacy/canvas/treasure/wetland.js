// Owned by the treasure frame. Reuse its one-at-a-time request, retry,
// navigation and lifetime checks. A timer never grants or collects a prize.
'use strict';
window.createWetland=function({content,make,icon,button,status,read,send,exit,showBoard}){
  const prize=document.getElementById('prize'),toggle=document.getElementById('destination');
  const chosen=new Set();
  const eggs={seedBaby:'种子娃娃蛋',frostDrop:'冰冰小不点蛋',fireflyTorch:'萤火虫手电蛋'};
  let summer=false;
  let state,mode=location.hash==='#wetland'?'wetland':'',page='',timer,seenAt;
  function stop(){clearInterval(timer);timer=undefined;}
  function open(next){page=next;chosen.clear();render();}
  const nat=n=>Number.isSafeInteger(n)&&n>=0;
  function verify(s,request){
    const w=s?.wetland,trip=w?.active,slip=w?.receipt;
    const fail=()=>{throw Error('湿地寻宝收据有变化，请重新读取。');};
    if(!w||w.compass?.itemId!=='16011'||!nat(w.compass.count)||!nat(w.fruits)||
       w.durationMs!==1200000||w.cost!==2||w.maxPets!==4||!nat(w.xp)||!w.xp||
       w.summer!==(!trip&&w.next?.kind==='egg')||typeof w.waitingEgg!=='boolean'||w.waitingEgg&&!slip?.eggId)fail();
    for(const t of [trip,slip].filter(Boolean)){
      const score=t.sports,amount={medicine:20,experience:50,coins:10,egg:200}[t.reward?.kind];
      if(!t.id||!nat(t.startedAt)||t.readyAt-t.startedAt!==w.durationMs||
         !amount||t.reward.diamonds!==amount||!Array.isArray(t.members)||!t.members.length||
         t.members.length>w.maxPets||new Set(t.members.map(m=>m.instanceId)).size!==t.members.length)fail();
      const gift=t.reward;
      if(gift.kind==='egg'){
        if(!Object.hasOwn(eggs,gift.id)||gift.name!==eggs[gift.id]||gift.count!==1||
           gift.pool!==(gift.id==='seedBaby'?undefined:'summer'))fail();
      }else if(gift.pool!==undefined||t.eggId)fail();
      if(score&&(score.source!==t.id||score.itemId!=='60014'||score.kind!=='treasure'||score.amount!==amount||
         !nat(score.plays)||!score.plays||!nat(score.total)||score.total<amount))fail();
    }
    if(trip&&(!nat(trip.remainingMs)||trip.ready!==(trip.remainingMs===0)||trip.sports))fail();
    if(slip&&(!nat(slip.collectedAt)||slip.collectedAt<slip.readyAt||slip.reward.kind==='egg'&&
       (typeof slip.eggId!=='string'||!/^[\w-]{12,80}$/.test(slip.eggId))))fail();
    if(!request||!['depart','collect','feedFruit'].includes(request.action))return;
    const profile=s.profile;
    if(profile?.account!==s.account||profile.server!==s.server||s.revision!==request.revision+1)fail();
    if(request.action==='depart'&&(!trip||trip.reward.pool!==request.eggPool||trip.members.length!==request.instanceIds.length||
       trip.members.some((m,i)=>m.instanceId!==request.instanceIds[i])))fail();
    if(request.action==='collect'){
      if(trip||slip?.id!==request.tripId)fail();
      const expected=state?.wetland.active;
      if(expected&&(expected.id!==slip.id||expected.reward.id!==slip.reward.id||
         expected.reward.kind!==slip.reward.kind||expected.reward.pool!==slip.reward.pool))fail();
    }
    if(request.action==='feedFruit'&&(w.fed?.id!==request.requestId||w.fed.instanceId!==request.instanceId||
       w.fed.remaining!==w.fruits||w.fed.xp!==w.xp))fail();
  }
  function update(s,request){
    stop();state=s;seenAt=performance.now();chosen.clear();summer=false;
    if(!mode)mode=s.wetland.active?'wetland':'board';
    if(request?.action==='collect')page='receipt';
    if(request?.action==='feedFruit')page='fed';
    if(request?.action==='depart')page='';
    toggle.hidden=false;
    toggle.onclick=()=>{
      if(content.getAttribute('aria-busy')==='true')return;
      mode=mode==='board'?'wetland':'board';page='';chosen.clear();summer=false;stop();
      if(mode==='wetland')render();else showBoard();
    };
    toggle.textContent=mode==='board'?'湿地寻宝':'草地挖宝';
    if(mode==='board')return false;
    render();return true;
  }
  function render(){
    stop();
    const w=state.wetland,trip=w.active,slip=w.receipt;
    content.replaceChildren();
    prize.textContent='指南针 × '+w.compass.count+'　经验果 × '+w.fruits;
    toggle.textContent='草地挖宝';
    const pane=make('section',undefined,'wetland');
    const main=make('div',undefined,'wetland-main'),nav=make('div',undefined,'wetland-actions');
    const option=(label,fn,css)=>{const b=button(label,fn,css);nav.append(b);return b;};
    const back=()=>option('返回湿地',()=>open(''));
    const warehouse=()=>option('去精灵仓库',()=>exit('warehouse'));
    const course=()=>option('闯关拿指南针',()=>exit('course'),'alt');
    function preview(reward){
      const ribbon=make('div',undefined,'marsh-ribbon');
      ribbon.append(make('b','第一站 · '+w.name),make('span','本次宝藏　'+reward.name+' × '+reward.count));
      if(state.sportsTreasure)ribbon.append(make('strong','赛段内领取 +'+reward.diamonds+' 颗钻'));
      return ribbon;
    }
    function eggChoices(){
      const pair=make('div',undefined,'marsh-eggs');
      pair.setAttribute('role','group');pair.setAttribute('aria-label','选择寻宝目标');
      for(const seasonal of [false,true]){
        const label=seasonal?'暑期随机蛋':'种子娃娃蛋';
        const pick=button(undefined,()=>{
          summer=seasonal;render();
          content.querySelector('.marsh-eggs [aria-pressed=true]')?.focus({preventScroll:true});
        });
        pick.setAttribute('aria-pressed',String(summer===seasonal));
        pick.setAttribute('aria-label',label);
        pick.append(make('b',label));
        if(seasonal){
          for(const id of ['frostDrop','fireflyTorch'])pick.append(icon('../../UI/companions/classic/'+id+'.svg'),make('span',eggs[id].slice(0,-1)));
          pick.append(make('small','各半 · 本地规则'));
        }
        pair.append(pick);
      }
      return pair;
    }
    function team(members){
      const list=make('div',undefined,'wetland-crew');
      for(const m of members){
        const cell=make('div');cell.append(icon(m.image),make('b',m.name+' LV'+m.level));list.append(cell);
      }
      return list;
    }
    function picks(feeding){
      const grid=make('div',undefined,'wetland-pets');
      for(const [i,p] of state.pets.entries()){
        const reason=p.reason||(feeding&&p.level>=w.levelCap?'已满级':'');
        const action=button(undefined,()=>{
          if(chosen.has(p.instanceId))chosen.delete(p.instanceId);
          else if(feeding){chosen.clear();chosen.add(p.instanceId);}
          else if(chosen.size<w.maxPets)chosen.add(p.instanceId);
          else return status('一次最多派出 4 只，点一下已选精灵即可取消。');
          render();
        },'wetland-pet');
        const selected=chosen.has(p.instanceId);
        action.setAttribute('aria-pressed',String(selected));
        action.setAttribute('aria-label','第 '+(i+1)+' 只 · '+p.name+' LV'+p.level+(reason?' · '+reason:''));
        action.disabled=!!reason;action.title=reason||p.name+' LV'+p.level;
        action.append(icon(p.image),make('b',p.name),make('small',reason?'暂不可用':(selected?'已选 · ':'')+'LV'+p.level));
        grid.append(action);
      }
      if(!state.pets.length)grid.append(make('p','随身背包里没有精灵。先去仓库带上伙伴吧！'));
      return grid;
    }
    if(page==='rules'){
      main.append(make('h2','湿地宝藏 · 本地轮换'),make('p','每队取回一件。按下列顺序循环，出发时确定本次宝藏。'));
      const list=make('div',undefined,'wetland-prizes');
      for(const r of w.route){
        const selected=r.kind===w.next.kind,egg=r.kind==='egg';
        const card=make('div',undefined,selected?'next':'');
        const label=egg?(trip?.reward.name||(summer?'暑期随机蛋':'精灵蛋')):r.name;
        card.append(make('b',label+' × '+r.count),make('span','友谊之钻 +'+r.diamonds),make('small',selected?'本次宝藏':egg?'可选暑期蛋':''));
        list.append(card);
      }
      main.append(list,make('p','领取时已入队，且为北京时间周六或周日，才会得到友谊之钻。'));
      back();status('轮到精灵蛋时，可选种子娃娃蛋或暑期随机蛋。暑期两种各半，出发后无法更换。');
    }else if(page==='feed'&&w.fruits){
      main.append(make('h2','喂一颗精灵经验果'),make('p','选择 1 只随身精灵，增加 '+w.xp+' 点经验。满级或忙碌中的精灵不能使用。'),picks(true));
      option('喂 1 颗',()=>send({action:'feedFruit',instanceId:[...chosen][0]})).disabled=chosen.size!==1;
      warehouse();back();status('经验果来自湿地寻宝。选择后点击「喂 1 颗」才会消耗。');
    }else if(page==='fed'&&w.fed){
      const f=w.fed;
      const pet=state.pets.find(p=>p.instanceId===f.instanceId);
      if(pet)main.append(team([pet]));
      main.append(make('h2',f.name+' 吃下了经验果'),make('p','经验 +'+f.xp+'　现在 LV'+f.level),
        make('strong','还剩 '+f.remaining+' 颗精灵经验果','receipt'));
      option('精灵背包',()=>exit('bag'));back();status('使用成功，已保存精灵的经验。');
    }else if(page==='receipt'&&slip){
      const {reward:r,sports:s}=slip;
      main.append(make('h2','带回了'+r.name+' × '+r.count),team(slip.members),
        make('p','领取时，'+slip.members.length+' 只精灵已回到仓库。'+(slip.advanced?' 已记入精灵历练。':'')));
      if(s)main.append(make('strong','本次友谊之钻 +'+s.amount+' · 当周共 '+s.total+' 颗','receipt'));
      warehouse();
      if(w.waitingEgg)option('去孵化箱',()=>exit('incubator'));
      if(w.fruits)option('使用经验果',()=>open('feed'));
      if(state.sportsTreasure)option('分榜',()=>exit('sports'));
      back();status('领取记录 · '+slip.server+' 号站台 · '+w.name+'。再次查看不会重复领取。');
    }else if(trip){
      main.append(preview(trip.reward),team(trip.members));
      const same=state.server===trip.server;
      const clock=make('p',undefined,'wetland-clock');
      main.append(clock);
      const collect=option('领取宝藏',()=>send({action:'collect',tripId:trip.id}));
      collect.disabled=!trip.ready||!same;
      option('刷新进度',()=>read(),'alt');
      option('宝藏说明',()=>open('rules'));
      function tick(){
        const left=Math.max(0,Math.ceil((trip.remainingMs-(performance.now()-seenAt))/1000));
        if(!left){
          stop();clock.textContent=trip.ready?'找到宝藏了！':'正在核对寻宝进度…';
          if(!trip.ready)setTimeout(()=>{if(!timer&&state.wetland.active===trip&&mode==='wetland'&&page!=='rules')read();},0);
        }else clock.textContent='寻宝中　'+String(Math.floor(left/60)).padStart(2,'0')+' : '+String(left%60).padStart(2,'0');
      }
      if(!trip.ready)timer=setInterval(tick,500);
      tick();
      status(same?'可以离开小屋，回来后在藏宝图领取。领取后精灵回到仓库。':'请回 '+trip.server+' 号站台领取宝藏。');
    }else{
      main.append(preview(summer?{...w.next,name:'暑期随机蛋'}:w.next));
      if(w.summer){pane.classList.add('egg-trip');main.append(eggChoices());}
      main.append(make('p','选 1 至 4 只随身精灵 · 寻宝 20 分钟 · 领取后回仓库'),picks(false));
      const ready=w.compass.count>=w.cost;
      const depart=option('用 '+w.cost+' 个指南针出发',()=>send({action:'depart',instanceIds:[...chosen],...(summer&&{eggPool:'summer'})}));
      depart.disabled=!ready||!chosen.size;
      course();
      if(!state.pets.length)warehouse();
      if(w.fruits)option('使用经验果',()=>open('feed'));
      if(slip)option('上次收据',()=>open('receipt'));
      option('宝藏说明',()=>open('rules'));
      status(!ready?'还差 '+(w.cost-w.compass.count)+' 个指南针。试炼场每日闯关每胜一关得 1 个。':
        summer?'已选 '+chosen.size+' / '+w.maxPets+' 只。出发时随机选定一枚暑期蛋，领取后到孵化箱手动孵化。':
        '已选 '+chosen.size+' / '+w.maxPets+' 只。出发后暂停跟随，无法换队，领取前不能出战或培养。');
    }
    pane.append(main,nav);content.append(pane);
  }
  return {verify,update,stop};
};
