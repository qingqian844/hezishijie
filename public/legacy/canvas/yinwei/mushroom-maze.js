/* 2012 蘑菇迷宫。大厅真战、各难度足迹和通关都只读本人的服务端记录。 */
(function(root){
 'use strict';
 const scene='illusionSwamp',names={brave:'勇者',hero:'英雄'};
 const actions=['startMushroom','walkMushroom','lightMushroom','openMushroom'];
 const isAction=a=>actions.includes(a);
 const num=n=>Number.isSafeInteger(n)&&n>=0;
 const uniq=a=>Array.isArray(a)&&new Set(a).size===a.length;
 const token=t=>typeof t==='string'&&/^[\w-]{8,100}$/.test(t);
 const equal=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((x,i)=>x===b[i]);
 const lights=mode=>mode==='brave'?[3,4]:[3,4,7];
 const remaining=r=>r.wins.filter(x=>!x).length;
 const unlocked=(mode,m)=>mode==='brave'||!!m.brave.chest;
 const links={
  brave:[[1,2],[0,3,5],[0,4,5],[1],[2],[1,2]],
  hero:[[1,2],[0,3,5],[0,4,6],[1],[2],[1,6,7],[2,5,8],[5],[6]]
 };
 function receipt(r,run,mode){
  if(!r||r.mode!==mode||!isAction(r.action)||r.scene!==scene||!num(r.server)||!r.server||
      !num(r.at)||!token(r.requestId)||!num(r.room)||!run.seen.includes(r.room))return false;
  switch(r.action){
   case 'walkMushroom':return run.rooms[r.room].exits.includes(r.to)&&run.seen.includes(r.to);
   case 'startMushroom':return !r.room&&num(r.guard)&&r.guard>=1&&r.guard<=4&&token(r.battle);
   case 'lightMushroom':return run.lit.includes(r.room);
   case 'openMushroom':return r.room===run.rooms.length-1&&!remaining(run)&&
    equal(r.wins,run.wins)&&equal(r.lit,lights(mode))&&equal(r.lit,run.lit)&&run.chest?.requestId===r.requestId;
  }
 }
 function validRun(m,mode){
  const run=m[mode];
  if(!run||!Array.isArray(run.rooms)||run.rooms.length!==links[mode].length||
    !run.rooms.every((r,i)=>r&&equal(r.exits,links[mode][i])&&num(r.x)&&r.x<=4&&num(r.y)&&r.y<=3&&
     typeof r.name==='string'&&r.name.length>=2&&r.name.length<=6&&r.lamp===({3:'金灯',4:'蓝灯',7:'紫灯'}[i]??null))||
    !uniq(run.rooms.map(r=>r.x+5*r.y))||!Array.isArray(run.guards)||run.guards.length!==4||
    !run.guards.every(g=>g&&num(g.maxHp)&&g.maxHp&&num(g.attackDamage)&&g.attackDamage&&num(g.guard))||
    !Array.isArray(run.wins)||run.wins.length!==4||!run.wins.every(w=>w===null||token(w))||!uniq(run.wins.filter(Boolean))||
    !uniq(run.seen)||run.seen[0]!==0||!run.seen.includes(run.room)||
    !run.seen.every((n,i)=>num(n)&&run.rooms[n]&&(!i||run.rooms[n].exits.some(j=>run.seen.indexOf(j)>=0&&run.seen.indexOf(j)<i)))||
    !uniq(run.lit)||!run.lit.every(n=>lights(mode).includes(n)&&run.seen.includes(n))||
    remaining(run)&&run.seen.length!==1||!unlocked(mode,m)&&remaining(run)!==4)return false;
  return run.chest===null||run.chest?.action==='openMushroom'&&receipt(run.chest,run,mode);
 }
 function valid(k,where){
  const m=k?.mushroom,b=k?.expedition;
  if(m!==undefined){
   if(where!==scene||!Object.hasOwn(names,m?.mode)||!validRun(m,'brave')||!validRun(m,'hero')||!unlocked(m.mode,m))return false;
   if(m.last!==null){
    const r=m.last,run=m[m.mode];
    if(!receipt(r,run,m.mode)||run.room!==(r.to??r.room))return false;
   }else if(m.mode!=='brave'||remaining(m.brave)!==4)return false;
  }
  if(!b?.mushroom)return !b?.target?.key?.startsWith?.('maze:')&&!b?.receipt?.mushroom;
  const {mode,guard}=b.mushroom,t=b.target,r=b.receipt,live=b.status==='active';
  if(!Object.hasOwn(names,mode)||!num(guard)||guard<1||guard>4||!token(b.id)||!num(b.server)||!b.server||
    b.scene!==scene||t?.scene!==scene||t.id!==2||t.depth!==0||t.key!=='maze:'+mode+':'+guard||
    t.art!=='mushroom'||t.raid||t.itemId!==null||t.xp!==0||b.gate!==0||b.rules?.energy!==0||
    b.card||b.castle||b.bounty||b.assist||b.campusRoll||b.entry||b.earnsTickets||
    live&&(!m||m.mode!==mode||m[mode].room!==0||m.last?.battle!==b.id||m.last?.guard!==guard||
      m.last?.server!==b.server||r!==null))return false;
  if(m){
   const stats=m[mode].guards[guard-1],id=m[mode].wins[guard-1];
   if(b.status==='won'&&id!==b.id||b.status!=='won'&&id===b.id||
      b.enemyMaxHp!==stats.maxHp||['maxHp','attackDamage','guard'].some(p=>t.combat?.[p]!==stats[p]))return false;
  }
  return live||r?.mushroom?.mode===mode&&r.mushroom.guard===guard&&r.key===t.key&&r.id==='expedition:'+b.id&&
   r.areaId===2&&r.depth===0&&r.scene===scene&&r.first===false&&r.itemId===null&&r.xpAdded===0&&
   r.outcome===b.status&&(b.status!=='won'||b.attacks>0&&b.enemyHp===0&&b.playerHp>0&&b.endedAt<b.expiresAt);
 }
 function verified(result,body){
  const r=result?.mushroom,k=result?.kunta,m=k?.mushroom,run=m?.[body.mode];
  return !!run&&receipt(r,run,body.mode)&&
   ['action','requestId','mode','room','server','scene','guard','to'].every(key=>r[key]===body[key])&&
   (result.replayed===true||result.replayed===false&&m.last?.requestId===r.requestId&&
    k.revision===body.expectedRevision+1&&run.room===(body.to??body.room)&&
    (body.action!=='startMushroom'||r.battle===k.expedition?.id&&k.expedition.status==='active'));
 }
 function create({app,host,el,button,change,render,mutate,blocked,close,get}){
  let mode='brave',map=false,selected=0;
  const mayAct=()=>!blocked()&&!get().k.busy&&get().view==='mushroom';
  const m=()=>get().k.mushroom;
  const run=()=>m()[mode];
  const direct=()=>get().scene===scene&&get().row?.id===2&&get().row?.sourceId===1058;
  const focus=q=>app.querySelector(q)?.focus?.({preventScroll:true});
  const icon=(name,cls='')=>{
   const img=el('img',cls);
   img.alt='';img.draggable=false;
   img.src=name==='guard'?'/legacy/UI/expeditions/mushroom.svg':'assets/maze-'+name+'.svg';
   return img;
  };
  function enter(which){
   if(blocked()||!unlocked(which,m()))return;
   mode=which;map=false;selected=0;change('mushroom');focus('.mz-map-switch');
  }
  function launch(parent){
   const {k,visit,team}=get();
   if(!direct()||!k?.mushroom)return;
   const b=button('蘑菇迷宫 · '+names[k.mushroom.mode]+'试炼',()=>enter(k.mushroom.mode),'ex-mini mz-entry',blocked()||!!visit||!!team);
   b.title='2012 年 · 打败四只蘑菇，找通道和宝箱';parent.append(b);
  }
  function post(action,extra={}){
   const {server}=get();
   if(!mayAct()||!unlocked(mode,m()))return;
   map=false;
   mutate(action,{mode,room:run().room,server,scene,confirmed:true,...extra});
  }
  function wall(){
   if(!mayAct()||!m().brave.chest)return;
   const {server,owner}=get();
   host.postMessage({type:'box-world:journey-go',rule:'trial-wall',destination:'trial',target:{account:owner,scene,server}},root.location.origin);
  }
  function toggle(){
   if(blocked())return;
   map=!map;render();focus('.mz-map-switch');
  }
  function keys(e){
   if(e.repeat||e.isComposing||e.altKey||e.metaKey||e.ctrlKey||get().view!=='mushroom'||blocked())return;
   if(e.key==='Escape'){
    e.preventDefault();if(map)toggle();else change('route');
   }else if(e.key==='m'||e.key==='M'){
    e.preventDefault();toggle();
   }else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
    const controls=Array.from(app.querySelectorAll('.mz-stage button:not(:disabled)'));
    const i=controls.indexOf(document.activeElement);
    if(!controls.length)return;
    const d=e.key==='ArrowRight'||e.key==='ArrowDown'?1:-1;
    e.preventDefault();controls[i<0?0:(i+d+controls.length)%controls.length].focus();
   }
  }
  function outcome(b,panel,controls){
   const n=b.mushroom.guard,won=b.status==='won',r=m()?.[b.mushroom.mode];
   panel.append(el('p','',!won?'守卫还在大厅里，已经打败的不会回来。':
    b.receipt.mushroom.cleared?'四位守卫已败，对面通道打开了！':
    n+' 号守卫退场，还剩 '+remaining(r)+' 只。'));
   if(get().scene===scene&&r&&!get().visit&&!get().team)
    controls.append(button(won&&b.receipt.mushroom.cleared?'选择通道':'返回迷宫',()=>enter(b.mushroom.mode),'ex-mini',blocked()));
   controls.append(button('返回沼泽',close,'ex-mini'));panel.append(controls);
  }
  function mapStage(stage,r){
   const paper=el('div','mz-paper'),x=i=>88+r.rooms[i].x*184,y=i=>50+r.rooms[i].y*(mode==='hero'?80:120);
   r.rooms.forEach(({exits},i)=>{
    for(const j of exits)if(i<j){
     const edge=el('div','mz-trail'+(r.seen.includes(i)&&r.seen.includes(j)?' known':''));
     const dx=x(j)-x(i),dy=y(j)-y(i);
     edge.style.cssText='left:'+x(i)+'px;top:'+y(i)+'px;width:'+Math.hypot(dx,dy)+'px;transform:rotate('+Math.atan2(dy,dx)+'rad)';
     paper.append(edge);
    }
   });
   r.rooms.forEach(({name,lamp},i)=>{
    const here=i===r.room,seen=r.seen.includes(i),to=!remaining(r)&&r.rooms[r.room].exits.includes(i);
    const state=here?'你在这里':to?'可前往':seen?'到过':'未到过';
    const b=button('',()=>post('walkMushroom',{to:i}),'mz-node'+(seen?' known':'')+(here?' here':to?' next':''),
      !mayAct()||!to);
    b.style.left=x(i)+'px';b.style.top=y(i)+'px';
    b.setAttribute('aria-label',state+' · '+name);
    if(here)b.setAttribute('aria-current','location');
    const note=i===0?'守卫 '+(4-remaining(r))+'/4':lamp?lamp+(r.lit.includes(i)?'已亮':''):i===r.rooms.length-1?r.chest?'已开箱':'宝箱':seen?'已走过':'';
    b.append(el('strong','',name),el('small','',here?'你在这里':to?'前往'+(note?' · '+note:''):note||state));
    paper.append(b);
   });
   stage.append(paper);
  }
  function draw(){
   const {k,busy}=get();
   if(!k?.mushroom)return;
   if(!unlocked(mode,m()))mode='brave';
   const r=run(),room=r.rooms[r.room],end=r.rooms.length-1,lit=r.lit.includes(r.room);
   const left=remaining(r),lamps=lights(mode),ready=r.lit.length===lamps.length;
   const page=el('section','mz-page mz-'+mode),sky=el('div','mz-sky'),stage=el('div','mz-stage'),nav=el('nav','mz-top');
   page.setAttribute('aria-label','蘑菇迷宫 · '+names[mode]+'试炼');
   const mapButton=button(map?'收起地图':'迷宫地图',toggle,'mz-btn mz-map-switch',blocked());
   mapButton.setAttribute('aria-expanded',String(map));mapButton.title='M 键打开或收起地图';
   const title=el('div','mz-title');
   title.append(el('small','','蘑菇迷宫　·　'+names[mode]+'试炼'),el('h1','',map?'迷宫地图':room.name));
   const tabs=el('div','mz-tabs');
   for(const id of ['brave','hero']){
    const lock=!unlocked(id,m()),tab=button(names[id],()=>enter(id),'mz-btn',blocked()||lock);
    tab.setAttribute('aria-pressed',String(mode===id));
    tab.setAttribute('aria-label',names[id]+'试炼'+(lock?'，通过勇者后开启':''));
    if(lock)tab.title='通过勇者迷宫后，才可以挑战英雄。';
    if(m()[id].chest)tab.classList.add('complete');
    tabs.append(tab);
   }
   nav.append(mapButton,title,tabs);
   const row=el('div','mz-status');
   row.append(el('b','','守卫 '+(4-left)+' / 4'));
   for(const id of lamps){
    const tag=el('span','mz-lamp mz-'+id+(r.lit.includes(id)?' on':''));
    tag.append(icon('lamp'),el('b','',r.rooms[id].lamp+(r.lit.includes(id)?'亮':'暗')));row.append(tag);
   }
   const footer=el('div','mz-foot'),info=el('div','mz-info'),controls=el('nav','mz-actions');
   const explain=el('h2'),help=el('p');
   info.setAttribute('aria-live','polite');
   info.append(explain,help);
   const action=(name,fn,disabled=false)=>controls.append(button(name,fn,'mz-btn mz-gold',!mayAct()||disabled));
   const walk=to=>post('walkMushroom',{to});
   function door(to){
    const b=button('',()=>walk(to),'mz-choice mz-door',!mayAct());
    const name=r.rooms[to].name;
    b.setAttribute('aria-label','前往'+name);
    b.append(icon('portal','mz-picture'),el('strong','',name),el('small','',r.seen.includes(to)?'已到过':'新通道'));
    stage.append(b);
   }
   if(map){
    stage.classList.add('mz-mapping');
    mapStage(stage,r);
    explain.textContent=left?'先在大厅打败四位守卫':'点绿色房间，沿通道前进';
    help.textContent=left?'大厅的通道还没打开。旧攻略推荐 30～35 级，本机不限制等级。':'沿着虚线走，岔路可以折返。找齐灯后到星光台。';
    action('回到'+room.name,toggle);
   }else if(left){
    if(!selected||r.wins[selected-1])selected=r.wins.indexOf(null)+1;
    for(let i=1;i<=4;i++){
     const done=!!r.wins[i-1],g=r.guards[i-1];
     const b=button('',()=>{
      if(!mayAct())return;
      selected=i;render();focus('.mz-guard[aria-pressed=true]');
     },'mz-choice mz-guard mz-g'+i+(done?' done':''),done||!mayAct());
     b.setAttribute('aria-pressed',String(!done&&selected===i));
     b.setAttribute('aria-label',i+' 号守卫'+(done?'已击败':'，体力 '+g.maxHp));
     b.append(icon('guard','mz-picture'),el('strong','',i+' 号守卫'),el('small','',done?'已击败':'体力 '+g.maxHp));
     stage.append(b);
    }
    const foe=r.guards[selected-1];
    explain.textContent=mode==='brave'?'打败四位守卫，打开对面的通道':'守卫变强了，迷宫里也多了一盏灯';
    help.textContent='已选 '+selected+' 号　体力 '+foe.maxHp+'　攻击 '+foe.attackDamage+'　防御 '+foe.guard+'　·　不耗精力或卡次';
    action('挑战 '+selected+' 号',()=>post('startMushroom',{guard:selected}));
   }else if(room.lamp){
    const target=el('div','mz-object mz-'+r.room+(lit?' lit':''));
    target.append(icon('lamp','mz-picture'),el('strong','',room.lamp+(lit?'亮了':'还没亮')));
    stage.append(target);
    if(!lit)action('点亮'+room.lamp,()=>post('lightMushroom'));
    else action('返回'+r.rooms[room.exits[0]].name,()=>walk(room.exits[0]));
    explain.textContent=lit?ready?'所有灯都亮了，去星光台吧':'还差 '+(lamps.length-r.lit.length)+' 盏灯':'找到了'+room.lamp+'！';
    help.textContent=lit?'点左上角的地图，可以看看另一边的路。':'点灯后从原路回去。也可以打开地图，先回岔路。';
   }else if(r.room===end){
    const treasure=el('div','mz-object mz-box'+(r.chest?' lit':''));
    treasure.append(icon(r.chest?'open':'chest','mz-picture'),el('strong','',r.chest?names[mode]+'试炼通过':'神秘宝箱'));
    if(room.exits.length===2)door(room.exits[0]);
    stage.append(treasure);
    if(r.chest){
     explain.textContent='星光台已点亮　·　第 '+r.chest.server+' 站台开箱';
     help.textContent=mode==='brave'?'英雄试炼已开启。蘑菇沼泽勋章与六关共用。':'两座星光台都亮了。可以随时回来重走迷宫。';
     if(mode==='brave')action('挑战英雄',()=>enter('hero'));
     action('试炼勋章',wall);
    }else if(ready){
     explain.textContent='灯光汇在一起，宝箱的锁开了';
     help.textContent=mode==='brave'?'开箱后可挑战英雄，去领蘑菇沼泽勋章。':'开箱点亮这座星光台，留下英雄通关记录。';
     action('打开宝箱',()=>post('openMushroom'));
    }else{
     explain.textContent='宝箱还锁着，少了'+lamps.filter(id=>!r.lit.includes(id)).map(id=>r.rooms[id].lamp).join('、');
     help.textContent='回到岔路，找找藏在两侧的灯。';
     action('查看地图',toggle);
    }
    door(room.exits.at(-1));
   }else{
    const dirs=room.exits.slice().sort((a,b)=>r.rooms[a].x-r.rooms[b].x);
    for(const to of dirs)door(to);
    explain.textContent=r.room===0?'四位守卫都退下了，挑一条通道吧！':ready?'灯已点齐，去星光台':'选一条通道，找找藏在岔路的灯';
    help.textContent=ready?'宝箱就在星光台。左上角的地图会标出你的位置。':'来路也能走。点亮'+lamps.map(id=>r.rooms[id].lamp).join('、')+'，就能开宝箱。';
   }
   if(k.busy&&!busy)help.textContent='请先完成当前的战斗或修炼，再继续探险。';
   const leave=button('回到六关',()=>change('route'),'mz-btn mz-back',blocked());
   const note=el('small','mz-note','2012 年重温　·　守卫、布局、点灯与开箱演出由本机设计，不计入旧六关');
   footer.append(leave,info,controls);page.append(sky,nav,row,stage,footer,note);app.append(page);
  }
  function returnToHall(which){mode=which;map=false;selected=0;}
  return {valid,verified,isAction,draw,outcome,launch,keys,returnToHall};
 }
 root.BoxMushroomMaze=Object.freeze({create,valid,verified});
})(window);
