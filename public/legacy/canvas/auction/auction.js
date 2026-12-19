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
  const entry=id=>items.find(x=>x[0]===id);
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
    }else img.src='../../assets/wear/video/'+id+'.svg';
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
    const lost=order.lost;
    order=null;
    if(lost){board=null;show('正在核对本场结果…');return read();}
    show('没有举牌。');pulse();
  }
  const number=(v,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
  function valid(p,body){
    const batch=(lots,k)=>Array.isArray(lots)&&lots.length===(k<0?0:3)&&lots.every((v,i)=>
      v?.item===items[(k%3)*3+i][0]&&number(v.price,30)&&typeof v.mine==='boolean'&&
      (v.name===null||typeof v.name==='string'&&v.name.length<=24)&&
      (v.price||(!v.mine&&v.name===null)));
    const r=p?.receipt;
    return same(p)&&number(p.time)&&Math.floor(p.time/120000)===p.slot&&p.ends===(p.slot+1)*120000&&
      p.budget===30&&number(p.free,30)&&/^[a-f0-9]{32}$/.test(p.ticket)&&
      batch(p.lots,p.slot)&&batch(p.previous,p.slot-1)&&
      p.free===30-p.lots.reduce((n,v)=>n+(v.mine?v.price:0),0)&&
      Array.isArray(p.album)&&p.album.length<=9&&p.album.every(v=>entry(v?.item)&&number(v.wins)&&v.wins&&
        number(v.recent,p.slot-1)&&p.album.filter(x=>x?.item===v.item).length===1)&&
      (!body||r&&Object.keys(body).every(k=>r[k]===body[k])&&r.price===order.price);
  }
  function bid(lot,step){
    if(order||sending||lot.mine||lot.price+step>board.free)return;
    if(clock()>=closing)return read();
    controller?.abort();controller=null;
    const requestId=Array.from(root.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
    const body={item:lot.item,step,ticket:board.ticket,slot:board.slot,requestId};
    order={body,price:lot.price+step,lost:false};
    show('落槌前仍有可能被别人超过。');
  }
  function drawConfirm(){
    const {body,price,lost}=order,name=entry(body.item)[1];
    const card=el('article','verify'),panel=el('div','info');
    panel.append(el('h2','',name+' · 纪念图卡'),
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
    if(last||mine)slot.append(el('p','won',last?mine?'已收进图册':price?'竞拍结束':'无人举牌':'正在领先'));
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
    if(!order)nav.append(refresh,zuma);
    hint.textContent=note||'';
    if(!board){stock.textContent='';return;}
    tick();
    counts.textContent='第 '+target.server+' 服　筹码 '+board.free+' / 30';
    const names=['本场竞拍','上场结果','我的图册 '+board.album.length+' / 9','拍卖须知'];
    names.forEach((name,k)=>{
      const b=button(name,()=>{page=k;show();},'tab');
      b.disabled=!!order;b.setAttribute('aria-pressed',String(page===k));tabs.append(b);
    });
    if(order)return drawConfirm();
    if(page===2){list.className='album';album();}
    else if(page===3)guide();
    else if(page===1&&!board.previous.length)list.append(el('p','empty','尚未举办过拍卖。'));
    else (page===0?board.lots:board.previous).forEach(drawLot);
    if(!note)hint.textContent=[
      '选一件拍品，在当前价格上加价。核对后才会举牌。',
      '上场已经落槌，拍得的纪念图卡已自动收入图册。',
      '同一张图卡可以反复收集，图册记下你在本服拍得的次数。',
      '图卡收在这里，不进背包，也不会解锁商城里的装扮。'
    ][page];
  }
  async function read(body,reason){
    if(!current())return leave();
    if(sending||controller||body&&order?.body!==body)return;
    if(body&&!order.lost&&clock()>=closing){order=null;show('本场已经落槌。');return read();}
    const ctrl=controller=new AbortController(),options={adoptProfile:false,signal:ctrl.signal};
    if(body){
      sending=true;show('正在核对本次出价…');
      Object.assign(options,{body,method:'POST'});
    }
    try{
      const data=await root.BoxAPI.request(body?'/api/auction/bid':'/api/auction',options);
      if(controller!==ctrl)return;
      if(!current())return leave();
      if(!valid(data,body))throw Error('拍卖单没有核对上，请刷新。');
      const before=board;
      closing=clock()+data.ends-data.time;poll=clock()+2500;board=data;sending=false;order=null;
      if(body){
        const held=data.slot===body.slot&&data.lots.some(v=>v.item===body.item&&v.mine);
        show((data.replayed?'上次举牌已收到':'举牌成功')+'，'+(held?'你暂时领先。':data.slot!==body.slot?'本场已结束。':'出价已被超过。'));
      }else if(!before||data.slot!==before.slot){
        show(reason||(before?'新一场已经开始，可以查看上场结果。':''));
      }else if(data.ticket!==before.ticket||JSON.stringify([data.lots,data.previous,data.album])!==JSON.stringify([before.lots,before.previous,before.album])){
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
      if(body&&!e.status){
        order.lost=true;
        show('未收到回执。可以重试原出价，或只查看现在的结果。');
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
      if(order.lost||clock()<closing)return;
      order=null;show('这场已经结束，未举牌。');
    }
    if(clock()>=poll||clock()>=closing)read();
  }
  function social(e){
    if(stopped||e?.detail?.type!=='social-changed')return;
    controller?.abort();controller=null;sending=false;board=order=null;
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
