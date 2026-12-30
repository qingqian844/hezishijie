// 幽灵古堡。2012 年攻略给出了找钥匙与遇王的规则。路线、外观、机率和常驻开放均为本机重温。
(function(root){
 'use strict';
 const core=root.BoxCastleCore,{sites,mask,route}=core;
 const labels={empty:'空地',prize:'宝箱',king:'面具'};
 const spot=i=>i===0?'起点':'第 '+i+' 格';
 const face='assets/kunta-equipment-v1/mask-ghost-king.svg',king='../../UI/expeditions/ghost-king.svg';
 const book='../../UI/tower/book.svg',key='assets/castle-key.svg';
 const didWin=a=>a?.mask?'获得幽灵王面具！':a?.maskResult==='complete'?'已经拥有幽灵王面具。':
  a?.maskResult==='miss'?'这次没有掉落面具。':a?.status==='abandoned'?'已主动退出本格。':
  a?.status==='lost'?'挑战失利，继续前进吧。':'可以重返本格挑战。';
 function create(ctx){
  const {app,host,board,el,button,foe,profile,blocked,live,change,refresh,mutate,time,get,setView,close}=ctx;
  let pending=null,receipt='',notice='',proof='',walking=false;
  const cards=root.BoxCastleCards.create(ctx);
  const onCard=root.BoxCastleCards.operation;
  const isAction=name=>core.occasion(name)||onCard(name);
  const valid=result=>core.valid(result,get().scene,get().server);
  const showing=()=>{const x=get();return !!(x.fromCastle||x.fromCastleBook||x.view==='clockBook');};
  const writing=q=>isAction(q.action)||!!get().k?.expedition?.castle&&['expeditionTurn','leaveExpedition'].includes(q.action);
  const playing=()=>blocked()||get().visit||get().team!=null||get().k?.busy;
  const localClock=()=>{
   const {scene,row}=get();
   return scene==='blackHole'&&row?.id===9&&row?.sourceId===1068;
  };
  const readyClock=()=>{
   const {k,server}=get(),p=k?.castle?.clock;
   return localClock()&&p&&proof===p.id&&core.clock(p,time(),server);
  };
  const id=()=> 'box:ghost-castle:'+get().owner;
  function remember(body){
   pending=body;notice='';receipt='';cards.remember(body);
   if(body.action==='rollCastle'){
    const {requestId,scene,server,rolls,steps,action}=body;
    try{root.sessionStorage.setItem(id(),JSON.stringify({requestId,scene,server,rolls,steps,action}));}catch{}
   }
  }
  function saved(){
   try{
    const p=JSON.parse(root.sessionStorage.getItem(id()));
    if(p?.action==='rollCastle'&&p.scene==='1'&&core.token(p.requestId)&&core.uint(p.rolls)&&core.uint(p.steps))return p;
   }catch{}
  }
  function clearSaved(q){
   if(saved()?.requestId===q.requestId)try{root.sessionStorage.removeItem(id());}catch{}
  }
  function verify(result,q){
   const {k,scene,server}=get();
   if(!live()||q!==pending||!(onCard(q.action)?valid(result)&&cards.verify(result,q):core.received(result,q,k,scene,server)))throw Error('正在核对古堡进度。');
  }
  function failed(e){
   if(cards.rejected(pending,e)){pending=null;return;}
   if(e.status&&e.status<500){if(pending)clearSaved(pending);pending=null;proof='';}
   if(['confirm','clockBook'].includes(get().view))setView('route');
  }
  function receive(result,q){
   cards.receive(result,q);
   pending=null;
   if(q.action==='rollCastle'){
    clearSaved(q);setView('route');walking=true;
    receipt='第 '+result.castleRoll.server+' 站 · 已用 6 把钥匙';
   }
   if(q.action==='enterCastleClock'){
    proof=result.castleClock.id;
    if(localClock())setView('clockBook');
   }
   if(['startCastleBook','startCastleKing'].includes(q.action)){proof='';setView('battle');}
  }
  function read(result){
   cards.read(result);
   const {k,view,fromCastle}=get(),c=k?.castle,b=k?.expedition;
   if(!c)return;
   if(view==='confirm'){setView('route');notice='进度已重读，请重新确认。';}
   const q=pending||(fromCastle?saved():null);
   if(!q)return;
   pending=null;
   if(q.action==='rollCastle'){
    const r=c.last,match=r?.requestId===q.requestId&&r.roll===q.rolls+1&&r.previous===q.steps&&r.server===q.server&&r.source==='keys';
    receipt=match?'已核对第 '+q.server+' 站 · 钥匙 −6':'未匹配原单，请看最新落点。';
    clearSaved(q);
   }else if(q.action==='enterCastleClock'&&localClock()&&c.clock?.requestId===q.requestId){
    proof=c.clock.id;setView('clockBook');
   }else if(b?.castle&&q.expeditionId===b.id&&q.action!=='leaveExpedition')setView('battle');
   else if(q.action==='leaveExpedition'&&b?.id===q.expeditionId&&b.status==='abandoned')setView('route');
  }
  function go(destination){
   const {owner,scene,server,k,visit,team,busy}=get();
   if(!live()||busy||visit||team!=null||k?.busy||(!k&&destination!=='midao'))return;
   host.postMessage({type:'box-world:journey-go',rule:'ghostCastle',destination,target:{account:owner,scene,server}},root.location.origin);
  }
  function action(name,extra={}){
   const {scene,server}=get();
   if(!playing())mutate(name,{scene,server,confirmed:true,...extra});
  }
  function icon(src,alt='',cls=''){
   const i=el('img',cls);i.alt=alt;i.src=src;i.draggable=false;return i;
  }
  function clockDoor(interior){
   const {k}=get();
   if(!localClock()||!k?.castle?.bookTarget)return;
   const b=button('',()=>{
    if(!localClock()||!app.contains(interior))return;
    proof='';action('enterCastleClock',{areaId:9,sourceId:1068});
   },'gcClock',playing());
   b.setAttribute('aria-label','挑战利齿书怪');
   b.append(icon(book),el('b','','利齿书怪'));interior.append(b);
  }
  function prepare(boss){
   const {scene,k}=get(),c=k.castle;
   const t=boss?c.kingTarget:c.bookTarget;
   if(!t||t.scene!==scene||boss&&!c.pending||!boss&&scene==='blackHole'&&!readyClock()){
    const d=el('section','ex-arrival');
    d.append(el('h1','','幽灵古堡'),el('p','',scene==='blackHole'?'请回发条星球内页，再点一次利齿书怪。':'请从所在场景的路牌重新进入。'));
    d.append(button('返回',()=>localClock()?change('route'):close(),'ex-start'));app.append(d);return;
   }
   const onFight=()=>{
    if(playing())return;
    if(boss)return action('startCastleKing',{rolls:c.rolls});
    if(scene==='blackHole'&&!readyClock()){proof='';change('route');return;}
    action('startCastleBook',{sourceId:t.sourceId,...(scene==='blackHole'?{areaId:9,clockId:proof}:{})});
   };
   board.prepare({own:{name:profile().name,kunta:k,avatar:k.avatar},rival:foe(t),onFight,
    label:t.area+' · '+t.name+'备战',policy:boss?'本格挑战一次，主动退出或战败会结束本格。':'获胜有机会得古堡钥匙。挑战不消耗精力和战斗卡。'});
   const bar=el('nav','ex-ready gcReady');
   if(!get().problem&&!get().fetchFailed){
    bar.append(button(boss?'返回棋盘':localClock()?'回发条星球':'返回场景',()=>{
     proof='';if(boss||localClock())change('route');else close();
    },'ex-mini',blocked()));
    const info=boss?c.maskOwned?'已有幽灵王面具，不重复掉落。':'本机 · 胜后有 1/3 机会掉面具，两胜未出时下次胜利必出。':
     '古堡钥匙 '+c.available+' 把　·　本机每胜 1/2 机会得 1 把，两胜未出后必得。';
    bar.append(el('p','',info));
    if(!boss)bar.append(button('去古堡',()=>go('1'),'ex-mini',playing()));
   }
   app.append(bar);
  }
  function outcome(b,panel,controls){
   const {k,scene,server,fromCastle,fromCastleBook}=get(),c=k.castle,r=b.receipt.castle;
   const here=scene===b.scene&&server===b.server;
   const add=(label,fn)=>controls.append(button(label,fn,'ex-mini',playing()));
   controls.className='gcAfter';
   if(r.kind==='book'){
    panel.append(el('p','',r.quantity?'古堡钥匙 +1　·　现有 '+c.available+' 把':
     r.status==='won'?'书怪逃走了，没留下钥匙。现有 '+c.available+' 把。':'这次没有取得古堡钥匙。'));
    if(here&&(fromCastleBook||localClock()))add(localClock()?'回发条星球':'再战书怪',()=>change('route'));
    if(fromCastleBook||fromCastle||localClock())add('去古堡',()=>go('1'));
   }else{
    panel.append(el('p','',didWin(r)));
    if(fromCastle)add('返回棋盘',()=>change('route'));
    if(c.maskOwned&&fromCastle)add('查看装备',()=>go('bag'));
   }
   add('返回场景',close);panel.append(controls);
  }
  function map(c,highlight){
   const grid=el('section','gcMap'),tiles=[];
   grid.setAttribute('aria-label','古堡地图 · 顺时针 · '+spot(c.position));
   for(let i=0;i<route.length;i++){
    const kind=route[i],label=labels[kind],tile=el('div','gcTile gc-'+kind);
    tile.dataset.index=String(i);
    const x=i<=5?i+1:i<=9?6:i<=14?15-i:1;
    const y=i<=5?1:i<=9?i-4:i<=14?5:19-i;
    tile.style.gridColumn=String(x);tile.style.gridRow=String(y);
    tile.setAttribute('aria-label',spot(i)+' · '+label);
    tile.append(el('small','',i===0?'起':i));
    if(kind==='king')tile.append(icon(face));
    if(kind==='prize')tile.append(el('i','gcChest'));
    if(kind==='empty')tile.append(el('b','gcRune',i===0?'➤':'✦'));
    if(highlight===i){tile.classList.add('gcTarget');tile.append(el('strong','','落点'));}
    grid.append(tile);tiles.push(tile);
   }
   const center=el('div','gcDusk'),tag=el('div','gcLocation'),pawn=el('i','gcPawn');
   pawn.setAttribute('aria-hidden','true');
   center.append(tag);
   if(c.pending)center.append(icon(king,'幽灵王','gcHaunt'));
   grid.append(center);
   let at;
   function move(i){
    if(at!==undefined)tiles[at].removeAttribute('aria-current');
    const tile=tiles[i];at=i;
    tile.setAttribute('aria-current','step');tile.append(pawn);
    tag.textContent='你在'+spot(i)+'　·　'+labels[route[i]];
   }
   move(c.position);
   if(walking&&!blocked()){
    walking=false;
    if(c.last&&!root.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
     const prev=c.last.previous;
     move(prev%route.length);
     for(let j=1;j<=c.last.die;j++)root.setTimeout(()=>{
      if(grid.isConnected)move((prev+j)%route.length);
     },170+j*138);
    }
   }
   return grid;
  }
  function die(n){
   const dice=el('div','gcDie');
   dice.setAttribute('aria-label',n?'前进 '+n+' 格':'魔幻骰子');
   const pips=[[],[5],[1,9],[1,5,9],[1,3,7,9],[1,3,5,7,9],[1,3,4,6,7,9]];
   for(const i of pips[n||5]){
    const d=el('i');d.style.gridColumn=String((i-1)%3+1);d.style.gridRow=String(Math.ceil(i/3));dice.append(d);
   }
   return dice;
  }
  function draw(){
   const {k,scene,server,view,fromCastleBook,visit,team,problem,fetchFailed}=get();
   const c=k?.castle,l=c?.last;
   if(!c||visit||team!=null){
    const box=el('section','ex-arrival');
    box.append(el('h1','','勇闯幽灵古堡'),el('p','',get().busy?'正在清点钥匙…':fetchFailed?'等场景连接恢复后，重新读一下吧。':
     !k?'去密道找铁甲守卫，加入隐卫就可以找钥匙。':'请从本人当前的公共场景进入古堡。'));
    if(!k&&!get().busy&&!fetchFailed&&!visit&&team==null)box.append(button('前往密道',()=>go('midao'),'ex-start'));
    app.append(box);return;
   }
   if(fromCastleBook||view==='clockBook')return prepare(false);
   if(view==='prepare'&&scene==='1'&&c.pending)return prepare(true);
   const room=el('section','gcRoom'),head=el('header','gcHead'),sheet=el('aside','gcSheet');
   const act=(s,f,cls='gcBtn',off=false)=>button(s,f,cls,!!off||!!playing());
   const txt=(s,cls='')=>el('p',cls,s),line=(...buttons)=>{const row=el('div','gcLine');row.append(...buttons);return row;};
   const back=()=>{notice='';change('route');};
   const top=el('div','gcKeys');
   top.append(icon(key),el('span','','古堡钥匙'),el('b','',c.available),el('span','','把'));
   head.append(icon(face),el('h1','','勇闯幽灵古堡'),el('span','gcDate','2012.10.25 – 11.07　·　本机重温'),
    act(view==='help'?'关闭说明':'玩法说明',()=>view==='help'?back():change('help'),'gcHelp',view.startsWith('card')),top);
   const marker=cards.marker(c);
   const stage=map(c,marker);
   const footer=el('nav','gcWays'),title=el('div');
   title.append(icon(book),el('b','','找利齿书怪'),el('small','','获胜有机会得钥匙'));
   footer.append(title);
   const reasons={deepSea:'先在码头戴好鲨鱼帽',jurassicForest:'从恐龙岛海滩进入',blackHole:'戴太空头盔进发条星球'};
   for(const [to,labels] of Object.entries(sites)){
    const b=act(labels[1],()=>go(to),'gcWay',c.pending||!['route','help'].includes(view));
    b.dataset.place=to;
    b.title=reasons[to]||'在'+labels[1]+'点利齿书怪';
    const s=el('small','',scene===to?to==='blackHole'?'进内页':'就在附近':({deepSea:'鲨鱼帽',jurassicForest:'乘船登岛',blackHole:'太空头盔'}[to]||'去找它'));
    b.append(s);footer.append(b);
   }
   const add=(...items)=>sheet.append(...items);
   const h=s=>el('h2','',s);
   const status=s=>{const node=txt(s,'gcStatus');node.setAttribute('role','status');return node;};
   const place=scene==='1',backBtn=()=>act('返回棋盘',back);
   function normal(){
    const row=el('div','gcRoll');
    row.append(die(l?.die),h(l?'前进 '+l.die+' 格':'魔幻骰子'));
    if(l)row.append(el('small','','第 '+l.roll+' 次　·　'+spot(l.position)));
    else row.append(el('small','','顺时针前进 1–6 格'));
    add(row);
    const gain=l?.xpAdded?'隐卫经验 +'+l.xpAdded:'';
    if(c.pending)add(h('幽灵王现身！'),txt(gain||'这格还有一场挑战。'));
    else if(l?.battle)add(h(didWin(l.battle)),txt(gain||'本格挑战已结束。'));
    else if(l)add(h(l.square==='empty'?'这里是空地':gain||'空宝箱'),txt(l.square==='empty'?'这里没有奖励。':gain?'宝箱里藏着经验！':'这次没找到经验，再试一次吧。'));
    else add(h('先收集 6 把钥匙'),txt('选择下面的地点，去挑战利齿书怪。走到面具格，就能遇见幽灵王！'));
    if(!place)add(act('回中央车站',()=>go('1'),'gcGo'));
    else if(c.pending)add(act('迎战幽灵王',()=>change('prepare'),'gcGo'));
    else add(act(c.available<6?'还差 '+(6-c.available)+' 把钥匙':'掷魔幻骰子',()=>change('confirm'),'gcGo',c.available<6));
    add(status(notice||receipt||(l?'第 '+l.server+' 站 · '+(l.source==='card'?'随心卡 −19 盒晶':'已用 6 把钥匙'):'每掷一次用掉 6 把钥匙')));
    const actions=line(act(c.maskOwned?'查看装备':'面具图样',()=>c.maskOwned?go('bag'):change('prize')));
    const card=cards.offer(act,place,c);if(card)actions.append(card);
    add(actions);
   }
   if(cards.show({sheet,act,add,h,txt,status,line,c,action,backBtn})){
    // The map and its highlighted destination stay visible during confirmation.
   }else if(view==='help'){
    sheet.classList.add('gcGuide');
    add(h('古堡寻宝图'),txt('六地找利齿书怪，赢了有机会得钥匙。回中央车站，攒满 6 把可掷一次。'),
     txt('顺时针走，经过不结算。空地无奖，宝箱与面具格有机会得经验。落在面具格可挑战幽灵王。'),
     txt('本机规则 · 18 格循环。每胜一场，书怪有 1/2 机会给 1 把钥匙，幽灵王有 1/3 机会掉面具。各自累计两次胜利未得，下次胜利必得。非空格有 1/2 机会加 10 经验，满级为止。','gcNote'),
     backBtn());
   }else if(view==='prize'){
    add(icon(face,'幽灵王面具','gcBig'),h('幽灵王面具'),txt('在面具格打败幽灵王，有机会获得。'),txt('本机绘制 · 隐卫面具，仅改变外观。同款只发一次。','gcNote'),backBtn());
   }else if(view==='confirm'&&place&&!c.pending&&c.available>=6){
    add(icon(key,'','gcBig'),h('掷一次魔幻骰子？'),txt('第 '+server+' 站　·　从'+spot(c.position)+'出发'),txt('钥匙 '+c.available+' → '+(c.available-6)+' 把','gcCount'),txt('随机前进 1–6 格，只结算落点。'),
     line(act('取消',back),act('用 6 把掷骰',()=>action('rollCastle',{cost:6,rolls:c.rolls,steps:c.steps}),'gcGo')));
   }else normal();
   room.append(head,stage,sheet,footer);app.append(room);
   room.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!blocked()&&app.contains(room)&&view!=='route'&&view!=='cardCheck'){
     e.preventDefault();back();
    }
   });
   if(!problem&&!fetchFailed&&view==='confirm')sheet.querySelector('button')?.focus?.({preventScroll:true});
  }
  return {showing,writing,isAction,valid,remember,verify,failed,receive,read,clockDoor,draw,outcome};
 }
 root.BoxCastle=Object.freeze({create});
})(window);
