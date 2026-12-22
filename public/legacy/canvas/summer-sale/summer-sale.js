(function(root){
  'use strict';
  const host=root.parent,p=host!==root&&host.BoxAPI?.getProfile?.();
  const target=p&&{account:p.account,server:p.server,scene:p.scene};
  const hats=[
    ['ice','冰冰凉','../mall/assets/wear/ice.png'],
    ['10160','冰凉企鹅','../../assets/wear/video/10160.svg'],
    ['10161','冰凉西瓜','../../assets/wear/video/10161.svg'],
    ['10162','荷叶伞','../mall/assets/wear/10162.png'],
    ['10163','长鼻子大象','../mall/assets/wear/community/preview-page05-v1.png']
  ];
  const get=id=>document.getElementById(id),nav=get('nav'),lots=get('lots');
  const now=()=>root.performance.now(),minute=60000;
  let closed=false,board=null,order=null,sending=false,expires=0,nextRead=0,controller,timer,revision=0;
  const same=profile=>target?.scene==='mall'&&profile?.scene==='mall'&&profile.account===target.account&&profile.server===target.server;
  const current=()=>!closed&&same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current==='mall';
  const cash=n=>Number.isSafeInteger(n)&&n>=0;
  const inBag=(profile,id)=>profile.inventory?.caps?.some(row=>row[0]===id||id==='ice'&&String(row[0])==='10159');
  function valid(r){
    if(!r||r.account!==target.account||r.server!==target.server||!cash(r.coins)||!cash(r.time)||
       r.price!==1||typeof r.festival!=='boolean'||!Number.isInteger(r.index)||r.index<0||r.index>4||
       !cash(r.start)||r.start%300000!==0||r.ends!==r.start+(r.index+1)*minute||
       r.time>=r.ends||r.time<r.ends-minute||!Array.isArray(r.items)||r.items.length!==5||
       !Array.isArray(r.mine)||r.mine.length>5)return false;
    return r.items.every((lot,i)=>lot&&lot.slot===r.start+i*minute&&lot.item===hats[i][0]&&lot.name===hats[i][1]&&
      ['owned','sold','listed','bought'].every(key=>typeof lot[key]==='boolean')&&
      lot.bought===r.mine.some(b=>b?.item===lot.item));
  }
  function verified(data,body){
    const {profile,sale,receipt:r,replayed}=data||{};
    return valid(sale)&&same(profile)&&cash(profile.revision)&&profile.coins===sale.coins&&
      r?.server===target.server&&r.slot===body.slot&&r.item===body.item&&r.price===1&&r.requestId===body.requestId&&
      cash(r.at)&&r.at>=body.slot&&r.at<body.slot+minute&&cash(r.balance)&&typeof replayed==='boolean'&&
      sale.mine.some(b=>b.requestId===r.requestId&&b.slot===r.slot&&b.item===r.item&&b.price===r.price&&
        b.at===r.at&&b.balance===r.balance&&b.server===r.server)&&
      (replayed||r.balance===profile.coins&&inBag(profile,r.item));
  }
  function close(){
    closed=true;controller?.abort();root.clearInterval(timer);
    for(const event of ['box:profile','box:scenechanged','box:logout'])host.removeEventListener(event,watch);
  }
  function leave(item){
    if(closed)return;
    if(item&&current()&&inBag(host.BoxAPI.getProfile(),item)){
      host.postMessage({type:'box-world:journey-go',rule:'summer-sale',destination:item,target},location.origin);
      return;
    }
    close();
    if(host!==root)host.postMessage({type:'box-world-close-game'},location.origin);
  }
  function watch(e){if(e?.type==='box:logout'||!current())leave();}
  function el(tag,text,cls){
    const node=document.createElement(tag);
    if(text)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  }
  function button(label,fn,cls){
    const control=el('button',label,cls),view=revision;
    control.onclick=()=>{if(view===revision&&control.isConnected&&current())fn();};
    nav.append(control);return control;
  }
  const hint=text=>{get('hint').textContent=text;};
  function actions(){revision++;nav.replaceChildren();}
  function idle(){button('刷新场次',()=>load());button('回商城',()=>leave());}
  function wallTime(slot){
    const d=new Date(slot+8*3600000);
    return [d.getUTCHours(),d.getUTCMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
  }
  function draw(){
    const {festival,server,coins,items,index}=board;
    get('mode').textContent=festival?'暑期周年场':'本机重温';
    get('balance').textContent='余额  '+coins+' 盒币';
    get('round').textContent='第 '+(index+1)+' 场 · '+items[index].name;
    get('station').textContent=server+' 号站台　已抢到 '+board.mine.length+' / 5';
    lots.replaceChildren();
    items.forEach(({item,name,slot,owned,bought,sold,listed},i)=>{
      const li=el('li',null,(i===index?'active':i<index?'past':'next')+(bought||owned?' owned':''));
      const frame=el('div',null,'art hat'+item),mask=el('i'),img=el('img');
      img.alt='';img.src=hats[i][2];mask.append(img);frame.append(mask);
      const label=bought?'已抢到':owned?'已拥有':listed?'寄售中':sold?'已抢完':i<index?'已结束':i===index?'余 1 顶':'即将开场';
      li.append(el('time',wallTime(slot)),frame,el('b',name),el('span',label));
      if(i===index)li.setAttribute('aria-current','step');
      lots.append(li);
    });
    countdown();
  }
  function offer(note=''){
    actions();order=null;
    const lot=board.items[board.index];
    const why=lot.bought?'已经抢到这款啦！':lot.owned?'背包里已有同款。':lot.listed?'同款盒帽正在寄售。':
      lot.sold?'本场已被抢走，等下一场吧。':board.coins<1?'还缺一枚盒币。':'';
    hint(note||why||'本场「'+lot.name+'」只要 1 盒币，选好后还需要确认。');
    if(!why)button('抢购'+lot.name,()=>confirm(lot),'buy');
    const own=lot.owned?lot:board.items.find(x=>x.owned&&x.item===board.mine[0]?.item);
    if(own)button('去背包查看'+own.name,()=>locate(own),'bag');
    idle();
  }
  async function locate(lot){
    if(inBag(host.BoxAPI.getProfile(),lot.item))return leave(lot.item);
    const view=revision;
    try{
      const {profile}=await root.BoxAPI.request('/api/session',{adoptProfile:false});
      if(view!==revision||!current()||!same(profile))return;
      host.BoxAPI.adopt(profile);
      if(current()&&inBag(host.BoxAPI.getProfile(),lot.item))return leave(lot.item);
    }catch{}
    if(current()&&view===revision)hint('暂未核对到这顶帽子，请刷新场次。');
  }
  function confirm(lot){
    if(now()>=expires)return load();
    actions();
    order={item:lot.item,slot:lot.slot,server:board.server,confirmed:true,requestId:root.crypto.randomUUID()};
    hint('用 1 盒币买下「'+lot.name+'」吗？成交后剩余 '+(board.coins-1)+' 盒币。');
    button('再想想',()=>offer()).focus();
    button('确定花 1 盒币',()=>now()>=expires?load():load(order),'buy');
    button('回商城',()=>leave());
  }
  function countdown(){
    const left=Math.max(0,Math.ceil((expires-now())/1000));
    get('clock').textContent='剩余 '+left+' 秒';
  }
  function pulse(){
    if(!board||!current()||sending)return;
    countdown();
    if(now()>=expires)return load();
    if(!order&&now()>=nextRead)load(null,true);
  }
  async function load(body=null,quiet=false){
    if(!current())return leave();
    if(sending)return;
    controller?.abort();
    const ctrl=controller=new AbortController(),opts={signal:ctrl.signal,adoptProfile:false};
    if(body)Object.assign(opts,{method:'POST',body});
    if(!quiet){
      sending=true;actions();button('回商城',()=>leave());
      hint(body?'淘店长正在核对订单…':'正在核对场次…');
    }
    const view=revision;
    nextRead=now()+5000;
    try{
      const data=await root.BoxAPI.request('/api/summer-sale'+(body?'/buy':''),opts);
      if(controller!==ctrl||view!==revision||!current())return;
      if(body?!verified(data,body):!valid(data))throw Error('这张单据没有核对上，请重新查看。');
      const sale=body?data.sale:data;
      const sameRow=quiet&&sale.ends===board?.ends&&sale.coins===board.coins&&
        JSON.stringify(sale.items)===JSON.stringify(board.items);
      board=sale;expires=now()+sale.ends-sale.time;nextRead=now()+5000;sending=false;
      if(sameRow)return;
      let message='';
      if(body){
        host.BoxAPI.adopt(data.profile);
        if(!current())return;
        const name=hats.find(([id])=>id===body.item)[1];
        message=data.replayed?'原订单已核对，未再次扣款。':'抢到'+name+'！已扣 1 盒币，剩余 '+sale.coins+' 盒币。';
      }
      draw();offer(message);
    }catch(e){
      if(controller!==ctrl||!current()||view!==revision)return;
      sending=false;actions();board=null;expires=0;get('clock').textContent='请重新核对';
      if(body&&!e.status){
        hint('还没有收到有效回执，可以核对原订单。');
        button('核对原订单',()=>load(body),'buy');
      }else hint(e.message||'请刷新场次。');
      idle();
    }
  }
  if(!current())return leave();
  for(const event of ['box:profile','box:scenechanged','box:logout'])host.addEventListener(event,watch);
  root.addEventListener('pagehide',close);
  root.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();if(order&&board&&!sending)offer();else leave();}
  });
  timer=root.setInterval(pulse,250);load();
})(window);
