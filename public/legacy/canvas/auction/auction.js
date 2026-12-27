(function(root){
  'use strict';
  const host=root.parent,start=host!==root&&host.BoxAPI?.getProfile?.();
  const target=start&&{account:start.account,server:start.server,scene:start.scene};
  const get=id=>document.getElementById(id);
  const list=get('list'),tabs=get('toolbar'),counts=get('counts'),stock=get('stock'),hint=get('hint'),nav=get('nav');
  const items=[
    ['10037','小龙人',['01',837,72,372,326]],['10029','尼罗魔毯'],['10030','图坦卡门N世面罩'],
    ['10031','雪糕飞行器'],['10032','牛仔帽',['01',35,503,372,278]],['10034','猫头鹰面罩',['05',441,930,358,235]],
    ['10023','地狱男爵'],['10038','面包移动城堡'],['10147','骷髅发套']
  ];
  // Only the nine ordinary lots belong in the card album.
  const rooms={
    august:{tab:'八月专场',title:'八月盒帽专场',hats:['10037','10038']},
    christmas:{tab:'圣诞专场',title:'圣诞盒帽专场',hats:['10086','10031']}
  };
  const entry=id=>id==='10086'&&series==='christmas'?[id,'急速滑板']:items.find(x=>x[0]===id);
  const same=p=>target&&target.scene==='pyramid'&&p?.scene===target.scene&&p.account===target.account&&p.server===target.server;
  const current=()=>!stopped&&same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current===target.scene;
  const clock=()=>root.performance?.now?.()??Date.now();
  let board=null,page=0,closing=0,poll=0,timer=null,stopped=false,controller=null,order=null,sending=false;
  function el(tag,cls,text){
    const node=document.createElement(tag);node.className=cls;
    if(text!=null)node.textContent=text;
    return node;
  }
  function button(text,handler,cls='',label){
    const b=el('button',cls,text);b.type='button';
    if(label)b.setAttribute('aria-label',label);
    b.onclick=()=>{
      if(stopped||b.disabled||!b.isConnected)return;
      if(current())handler();else leave();
    };
    return b;
  }
  function art(id,small=false){
    const [,name,clip]=entry(id),wrap=el('span','art'),img=el('img','');
    wrap.setAttribute('role','img');wrap.setAttribute('aria-label',name);img.alt='';img.draggable=false;
    if(clip){
      const [n,x,y,w,h]=clip,z=Math.min((small?68:148)/w,(small?58:107)/h);
      img.src='../mall/assets/wear/community/preview-page'+n+'-v1.png';
      Object.assign(wrap.style,{width:w*z+'px',height:h*z+'px'});
      Object.assign(img.style,{width:1254*z+'px',height:1254*z+'px',top:-y*z+'px',left:-x*z+'px'});
    }else img.src=series==='august'&&id==='10038'?'hats/10038-0.svg':'../../assets/wear/video/'+id+'.svg';
    wrap.append(img);return wrap;
  }
  function close(){
    if(stopped)return;
    stopped=true;controller?.abort();controller=null;
    if(timer!==null)root.clearInterval(timer);
    for(const [type,fn] of listeners)host.removeEventListener(type,fn);
    root.removeEventListener('pagehide',close);root.removeEventListener('keydown',key);
    order=board=null;list.replaceChildren();tabs.replaceChildren();nav.replaceChildren();
    hint.textContent=counts.textContent=stock.textContent='';
  }
  function leave(destination){
    if(stopped)return;
    const travel=destination&&current();
    if(!travel)close();
    if(host!==root)host.postMessage(travel?
      {type:'box-world:journey-go',rule:'auction',destination,target}:
      {type:'box-world-close-game'},location.origin);
  }
  function key(e){
    if(e.key!=='Escape')return;
    e.preventDefault();
    if(order&&!sending)cancel();else leave();
  }
  function cancel(){
    const lost=order.lost,claim=order.body.confirmed;
    order=null;
    if(lost){board=null;show('正在核对本场结果…');return read();}
    show(claim?'未领取。':'没有举牌。');pulse();
  }
  const number=(v,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
  const unique=()=>Array.from(root.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
  let series='',lookup=0;
  const station=()=>number(target.server,20)&&target.server>0;
  function switchRoom(next){
    if(sending||order||!current()||next===series||next&&(!station()||!Object.hasOwn(rooms,next)))return;
    lookup++;controller?.abort();controller=null;board=null;page=0;
    series=next;show('正在查看'+(rooms[series]?.tab||'图卡场')+'…');read();
  }
  function validSpecial(p,body){
    const {hats}=rooms[series];
    if(p.series!==series||!station()||typeof p.anniversary!=='boolean'||
       !Array.isArray(p.prizes)||p.prizes.length!==2)return false;
    if(series==='christmas'){
      const bj=new Date(p.time+28800000);
      const holiday=bj.getUTCMonth()===11&&[24,25].includes(bj.getUTCDate())&&bj.getUTCHours()===15&&bj.getUTCMinutes()<2;
      if(p.anniversary!==holiday)return false;
    }
    if(!p.prizes.every((r,i)=>{
      if(!r||r.item!==hats[i])return false;
      if(r.state==='open')return true;
      if(r.state==='owned')return typeof r.inBag==='boolean';
      if(!number(r.price,30)||!r.price||!number(r.slot,p.slot)||!number(r.server,20)||!r.server)return false;
      if(r.state==='other')return r.server!==p.server;
      if(r.slot>=p.slot)return false;
      if(r.state==='claimed')return typeof r.inBag==='boolean';
      return r.state==='ready'&&r.server===p.server;
    }))return false;
    if(!body?.confirmed)return true;
    const r=p.claim,hat=p.prizes.find(prize=>prize.item===body.item),me=p.profile;
    if(!r||!same(me)||!number(me.revision)||!number(host.BoxAPI.getProfile().revision)||me.revision<host.BoxAPI.getProfile().revision||
       r.account!==target.account||r.name!==entry(body.item)[1]||!number(r.claimed,p.time)||r.claimed<(body.slot+1)*120000||
       typeof p.replayed!=='boolean'||!Object.keys(body).every(k=>body[k]===r[k])||
       hat?.state!=='claimed'||hat.server!==r.server||hat.price!==r.price||hat.slot!==r.slot||
       !Array.isArray(me.inventory?.caps))return false;
    const copies=me.inventory.caps.filter(row=>Array.isArray(row)&&String(row[0])===r.item);
    // The original receipt survives a later trade. Check the current bag independently.
    if(!hat.inBag)return p.replayed&&copies.length===0;
    if(copies.length!==1||copies[0][1]!==r.name)return false;
    const row=copies[0];
    return p.replayed||row.length===5&&row[2]===0&&row[3]==='Infinity'&&row[4]==='auction-'+series+'-v1';
  }
  function prizeHint(r){
    return r.state==='other'?'去 '+r.server+' 号站台查看':r.state==='owned'?'已有同款':
      r.state==='claimed'?'已经领取':r.state==='ready'?'可领取':'还未拍得';
  }
  function confirmHat(r){
    // Polling can replace the board without redrawing an unchanged prize.
    if(order||sending||r.state!=='ready'||!series||
      !board?.prizes.some(p=>p.state==='ready'&&p.item===r.item&&p.slot===r.slot&&p.price===r.price&&p.server===r.server))return;
    lookup++;
    controller?.abort();controller=null;
    const {item,slot,server,price}=r;
    order={body:{item,slot,server,price,confirmed:true,requestId:unique()},lost:false};
    show('核对站台、盒帽和落槌价，确认后放入你的背包。');
  }
  function claimCard(){
    const {body,lost}=order;
    const card=el('article','verify'),panel=el('div','info');
    panel.append(el('h2','',entry(body.item)[1]+' · '+rooms[series].tab),
      el('p','',body.server+' 号站台　落槌 '+body.price+' 枚筹码'),
      el('strong','','确认收入公民背包？'),el('p','','每款限领一次，不扣盒币或盒晶。'));
    const yes=button(sending?'领取中…':lost?'重试同一笔':'确认领取',()=>read(body),'buy');
    const no=button(lost?'只查结果':'再想想',cancel);
    no.disabled=yes.disabled=sending;panel.append(no,yes);
    card.append(art(body.item),panel);list.append(card);no.focus();
  }
  async function openInBag(r){
    const owned=()=>host.BoxAPI.getProfile()?.inventory?.caps?.some(row=>String(row[0])===r.item);
    if(owned())return leave(r.item);
    // A missing reply may have left the parent profile one revision behind.
    // Only a new authenticated read may restore it.
    const id=++lookup;
    const pending=()=>current()&&series&&id===lookup&&!order&&board?.prizes.some(p=>p.item===r.item&&p.inBag);
    try{
      const data=await root.BoxAPI.request('/api/session',{adoptProfile:false});
      if(!pending()||!same(data?.profile)||!Number.isSafeInteger(data.profile.revision)||
        data.profile.revision<host.BoxAPI.getProfile().revision)return;
      host.BoxAPI.adopt(data.profile);
      if(current()&&owned())return leave(r.item);
    }catch{}
    if(pending())show('没有读到这顶盒帽，请刷新拍品。');
  }
  function actionFor(r,slot){
    if(r.state==='ready')
      slot.append(button('领取盒帽',()=>confirmHat(r),'buy','领取'+entry(r.item)[1]));
    else if(r.inBag)
      slot.append(button('去背包',()=>openInBag(r),'buy','去背包查看'+entry(r.item)[1]));
    else slot.append(el('p','won',prizeHint(r)));
  }
  function specialPrizes(){
    for(const r of board.prizes){
      const box=el('article','lot'),pad=el('div','pedestal');
      pad.append(art(r.item));
      const text=r.price?r.server+' 号站台 · '+r.price+' 枚筹码':rooms[series].tab;
      box.append(pad,el('h2','',entry(r.item)[1]),el('strong','cost',prizeHint(r)),el('span','holder',text));
      if(r.state==='open')box.append(button('去举牌',()=>{page=0;show();}));
      else actionFor(r,box);
      list.append(box);
    }
  }
  function specialGuide(){
    const box=el('article','guide'),winter=series==='christmas';
    box.append(el('h2','',winter?'急速滑板和雪糕飞行器':'小龙人和面包移动城堡'),
      el('p','',(winter?'12 月 24、25 日下午 3 点':'2012 年 8 月 11、12 日下午 2 点')+'，在 1 至 20 号站台的吐哈拉沙漠金字塔拍卖。'),
      el('h2','','本机重温规则'),
      el('p','','两款同时开拍，每轮 2 分钟。每人共 30 枚免费筹码，三个场分开算。'),
      el('p','','被超过会退回筹码。落槌时仍领先，回原站台的「我的拍品」确认领取。'),
      el('p','','每款限领一顶，永久收入背包后手动佩戴。图卡场只收集图卡。'));
    if(winter)box.append(el('p','','按北京时间重温，其他时段也能参加。两款盒帽沿用静态图标展示。'));
    list.append(box);
  }
  function valid(p,body){
    const batch=(lots,k)=>Array.isArray(lots)&&lots.length===(k<0?0:series?2:3)&&lots.every((v,i)=>
      v?.item===(series?rooms[series].hats[i]:items[(k%3)*3+i][0])&&number(v.price,30)&&typeof v.mine==='boolean'&&
      (v.name===null||typeof v.name==='string'&&v.name.length<=24)&&
      (v.price||(!v.mine&&v.name===null)));
    const r=p?.receipt;
    return same(p)&&number(p.time)&&Math.floor(p.time/120000)===p.slot&&p.ends===(p.slot+1)*120000&&
      p.budget===30&&number(p.free,30)&&typeof p.ticket==='string'&&/^[a-f0-9]{32}$/.test(p.ticket)&&
      batch(p.lots,p.slot)&&batch(p.previous,p.slot-1)&&
      p.free===30-p.lots.reduce((n,v)=>n+(v.mine?v.price:0),0)&&
      (series?validSpecial(p,body):!p.series&&Array.isArray(p.album)&&p.album.length<=9&&p.album.every(v=>entry(v?.item)&&number(v.wins)&&v.wins&&
        number(v.recent,p.slot-1)&&p.album.filter(x=>x?.item===v.item).length===1))&&
      (!body||body.confirmed||r&&typeof p.replayed==='boolean'&&Object.keys(body).every(k=>r[k]===body[k])&&r.price===order.price&&
        (p.replayed?p.slot>=body.slot:p.slot===body.slot&&p.lots.some(v=>v.item===body.item&&v.mine&&v.price===r.price)));
  }
  function bid(lot,step){
    if(order||sending||lot.mine||lot.price+step>board.free)return;
    if(clock()>=closing)return read();
    lookup++;
    controller?.abort();controller=null;
    const requestId=unique();
    const body={item:lot.item,step,ticket:board.ticket,slot:board.slot,requestId};
    order={body,price:lot.price+step,lost:false};
    show('落槌前仍有可能被别人超过。');
  }
  function drawConfirm(){
    if(order.body.confirmed)return claimCard();
    const {body,price,lost}=order,name=entry(body.item)[1];
    const card=el('article','verify'),panel=el('div','info');
    panel.append(el('h2','',name+' · '+(rooms[series]?.tab||'纪念图卡')),
      el('p','','原价 '+(price-body.step)+'　＋　加价 '+body.step+' 枚'),
      el('strong','','这次出价 '+price+' 枚筹码'),
      el('p','','领先后可用 '+(board.free-price)+' 枚，被超过时退回筹码。'));
    const ok=button(sending?'举牌中…':lost?'重试同一笔':'确定举牌',()=>read(body),'buy');
    const no=button(lost?'只查结果':'再想想',cancel);
    no.disabled=ok.disabled=sending;panel.append(no,ok);card.append(art(body.item),panel);
    list.append(card);no.focus();
  }
  function drawLot(lot,idx){
    const {item,mine,price,name}=lot,last=page===1;
    const who=mine?'你':(name||'神秘来客');
    const line=el('span','holder',price?who+(last?' 拍得':' 领先'):last?'本场流拍':'等你第一次举牌');
    line.title=line.textContent;
    const slot=el('article','lot'+(mine?' mine':''));
    const pedestal=el('div','pedestal');pedestal.append(art(item));
    slot.append(el('b','slot','0'+(idx+1)),pedestal,el('h2','',entry(item)[1]),
      el('strong','cost',(last?'落槌':'当前')+' '+price+' 枚'),line);
    const prize=series&&board.prizes[idx];
    if(prize&&(last&&mine||!last&&!mine&&prize.state!=='open'))actionFor(prize,slot);
    else if(last||mine)slot.append(el('p','won',last?mine?'已收进图册':price?'竞拍结束':'无人举牌':'正在领先'));
    else{
      const row=el('div','raises');
      for(const step of [1,3,5]){
        const b=button('＋'+step,()=>bid(lot,step),'raise','举牌 '+entry(item)[1]+' 加 '+step+' 枚');
        b.disabled=price+step>board.free;
        b.title=b.disabled?'可用筹码不足':'总出价 '+(price+step)+' 枚';row.append(b);
      }
      slot.append(row);
    }
    list.append(slot);
  }
  function album(){
    for(const [id,name] of items){
      const won=board.album.find(a=>a.item===id);
      const card=el('article','print'+(won?' found':'')),text=el('div','');
      text.append(el('h2','',name),el('small','',won?'已拍得 '+won.wins+' 次':'尚未拍得'));
      card.append(art(id,true),text);list.append(card);
    }
  }
  function guide(){
    const box=el('article','guide');
    box.append(el('h2','','来自第四十五期盒报的消息'),
      el('p','','中秋拍卖曾预告小龙人和尼罗魔毯。现在，九款老拍品在这里轮流登场。'),
      el('h2','','怎样收集纪念图卡？'),
      el('p','','同服一起举牌。选 ＋1、＋3 或 ＋5，加上当前价格，确认后才算出价。'),
      el('p','','同时领先几件拍品时，合计不能超过 30 枚。价格有变，请重新确认。'),
      el('p','','倒计时结束时，领先者获得本服图卡，离场也有效。每两分钟开新场，筹码不累积。'));
    list.append(box);
  }
  function tick(){
    if(!board)return;
    const left=Math.max(0,Math.ceil((closing-clock())/1000));
    const s=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');
    const value=left?'距落槌 '+s:'本场落槌';
    if(stock.textContent!==value)stock.textContent=value;
    stock.className=left<=10?'late':'';
  }
  function show(note){
    list.replaceChildren();tabs.replaceChildren();nav.replaceChildren();
    list.className='';counts.textContent='';
    const back=button('返回',()=>leave()),refresh=button('刷新',()=>read());
    const zuma=button('去玩赛特的魔球',()=>leave('zuma'),'portal');
    nav.append(back);
    if(!order){
      nav.append(refresh);
      if(series)nav.append(button('返回图卡场',()=>switchRoom('')));
      for(const [key,room] of Object.entries(rooms)){
        if(key===series)continue;
        const pick=button(room.tab,()=>switchRoom(key),key==='christmas'?'winter-auction':'summer-auction',room.tab);
        if(!station()){pick.disabled=true;pick.title='专场限 1 至 20 号站台';}
        nav.append(pick);
      }
      nav.append(zuma);
    }
    if(get('rules'))get('rules').textContent=series?
      '本机规则 · 每专场每轮 2 分钟，每人共 30 枚免费筹码。不扣盒币或盒晶，原站手动领帽，每款限一顶。':
      '图卡场 · 每 2 分钟一场，30 枚免费筹码。只收集图卡，不扣盒币或盒晶。'+(station()?'':'专场限 1 至 20 号站台。');
    if(get('auctionTitle'))get('auctionTitle').textContent=series==='christmas'&&board?.anniversary?'圣诞纪念专场':rooms[series]?.title||'金字塔拍卖行';
    hint.textContent=note||'';
    if(!board){stock.textContent='';return;}
    tick();
    counts.textContent='第 '+target.server+' 服　筹码 '+board.free+' / 30';
    const names=series?['本场竞拍','上场结果','我的拍品'+(board.prizes.some(p=>p.state==='ready')?' · 待领':''),'拍卖须知']:['本场竞拍','上场结果','我的图册 '+board.album.length+' / 9','拍卖须知'];
    names.forEach((name,k)=>{
      const b=button(name,()=>{lookup++;page=k;show();},'tab');
      b.disabled=!!order;b.setAttribute('aria-pressed',String(page===k));tabs.append(b);
    });
    if(order)return drawConfirm();
    if(series&&page===2)specialPrizes();
    else if(series&&page===3)specialGuide();
    else if(page===2){list.className='album';album();}
    else if(page===3)guide();
    else if(page===1&&!board.previous.length)list.append(el('p','empty','尚未举办过拍卖。'));
    else (page===0?board.lots:board.previous).forEach(drawLot);
    if(series&&!note)hint.textContent=[
      series==='christmas'?(board.anniversary?'圣诞纪念场':'本机重温')+' · 12 月 24、25 日北京时间 15:00 · 1 至 20 号站台':
      board.anniversary?'8 月 11、12 日下午 2 点 · 金字塔盒帽专场':'重温 2012 年 8 月 11、12 日下午 2 点的拍卖会 · 1 至 20 号站台',
      '落槌价以免费筹码计算，已拍得的盒帽可在我的拍品中领取。',
      '每款限领一次。在原竞拍站台领取后，去背包手动佩戴。','图卡场、八月专场、圣诞专场的筹码分开计算，不扣盒币或盒晶。'
    ][page];
    else if(!note)hint.textContent=[
      '选一件拍品，在当前价格上加价。核对后才会举牌。',
      '上场已经落槌，拍得的纪念图卡已自动收入图册。',
      '同一张图卡可以反复收集，图册记下你在本服拍得的次数。',
      '图卡收在这里，不进背包，也不会解锁商城里的装扮。'
    ][page];
  }
  async function read(body,reason){
    if(!current())return leave();
    if(sending||controller||body&&order?.body!==body)return;
    if(body&&!body.confirmed&&!order.lost&&clock()>=closing){order=null;show('本场已经落槌。');return read();}
    const ctrl=controller=new AbortController(),options={adoptProfile:false,signal:ctrl.signal};
    if(body){
      sending=true;show(body.confirmed?'正在领取盒帽…':'正在核对本次出价…');
      Object.assign(options,{body,method:'POST'});
    }
    try{
      const path=series?'/api/auction/'+series:'/api/auction';
      const data=await root.BoxAPI.request(path+(body?.confirmed?'/claim':body?'/bid':''),options);
      if(controller!==ctrl)return;
      if(!current())return leave();
      if(!valid(data,body))throw Error('拍卖单没有核对上，请刷新。');
      const before=board;
      closing=clock()+data.ends-data.time;poll=clock()+2500;board=data;sending=false;order=null;
      if(body?.confirmed){
        host.BoxAPI.adopt(data.profile);
        if(!current())return;
        const inBag=data.prizes.find(r=>r.item===body.item).inBag;
        page=2;show(data.claim.name+(inBag?'已收入背包。':'已领过，当前不在背包。')+(data.replayed?'已核对原记录，没有重复发放。':''));
      }else if(body){
        const held=data.slot===body.slot&&data.lots.some(v=>v.item===body.item&&v.mine);
        show((data.replayed?'上次举牌已收到':'举牌成功')+'，'+(held?'你暂时领先。':data.slot!==body.slot?'本场已结束。':'出价已被超过。'));
      }else if(!before||data.slot!==before.slot){
        show(reason||(before&&!(series==='christmas'&&page===0)?'新一场已经开始，可以查看上场结果。':''));
      }else if(data.ticket!==before.ticket||JSON.stringify([data.lots,data.previous,data.album,data.prizes])!==JSON.stringify([before.lots,before.previous,before.album,before.prizes])){
        show(before.free<data.free?'你的出价被超过，筹码已退回。':undefined);
      }else tick();
    }catch(e){
      if(controller!==ctrl)return;
      if(!current())return leave();
      sending=false;
      if(body&&['AUCTION_STALE','AUCTION_ENDED'].includes(e.code)){
        controller=null;board=order=null;
        show('正在核对最新价格…');
        return read(null,'刚才的出价未生效，已更新拍品，请重新选择。');
      }
      if(body&&(!e.status||e.status>=500)){
        order.lost=true;
        show((e.code==='AUCTION_PAUSE'?'拍卖暂时维护。':'未收到回执。')+'可以重试原'+(body.confirmed?'领取':'出价')+'，或只查看现在的结果。');
      }else{
        board=order=null;
        show(e.message||'没有收到消息，请刷新。');
      }
    }finally{if(controller===ctrl)controller=null;}
  }
  function pulse(){
    if(!current())return leave();
    if(!board||sending)return;
    tick();
    if(order){
      if(order.body.confirmed||order.lost||clock()<closing)return;
      order=null;show('这场已经结束，未举牌。');
    }
    if(clock()>=poll||clock()>=closing)read();
  }
  function social(e){
    // No names are displayed on a pending or disconnected receipt.
    if(stopped||e?.detail?.type!=='social-changed'||sending||order?.lost)return;
    lookup++;controller?.abort();controller=null;sending=false;board=order=null;
    show('正在核对拍卖名单…');read();
  }
  function changed(){if(!current())leave();}
  const exit=()=>leave();
  const listeners=[['box:profile',changed],['box:scenechanged',exit],['box:social',social],['box:logout',exit]];
  root.BoxSceneCounter={close};
  if(!current()){hint.textContent='请从金字塔进入拍卖行。';return;}
  for(const [type,fn] of listeners)host.addEventListener(type,fn);
  root.addEventListener('keydown',key);root.addEventListener('pagehide',close,{once:true});
  timer=root.setInterval(pulse,300);show('正在查看拍卖公告…');read();
})(window);
