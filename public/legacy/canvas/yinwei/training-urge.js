/* 盒报 101。只核对这次拜访的太极鼓训练。 */
(function(root){
 'use strict';
 const nat=n=>Number.isSafeInteger(n)&&n>=0;
 const date=n=>nat(n)&&n<=253402271999999;
 const station=n=>nat(n)&&n>0&&n<=120;
 const account=s=>typeof s==='string'&&/^[1-9]\d{6}$/.test(s);
 const order=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(s);
 const id=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(s);
 const ticket=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
 const node=(tag,cls='',text='')=>{
  const n=document.createElement(tag);n.className=cls;
  if(text)n.textContent=text;
  return n;
 };
 const stamp=(ms,detail=false)=>{
  const s=new Date(ms+28800000).toISOString();
  return s.slice(detail?0:5,10).replaceAll('-','/')+' '+s.slice(11,detail?23:19);
 };
 const duration=ms=>{
  const s=Math.ceil(Math.max(0,ms)/1000);
  return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');
 };
 const saved=ms=>ms<1000?ms+' 毫秒':(ms>=60000?Math.floor(ms/60000)+' 分 ':'')+(ms%60000)/1000+' 秒';
 function validRecord(o,actor){
  return o?.owner===actor&&account(actor)&&account(o.target)&&o.target!==actor&&station(o.server)&&
    order(o.requestId)&&id(o.trainingId)&&date(o.limit)&&typeof o.pending==='boolean';
 }
 function validReceipt(packet,o,body){
  const r=packet?.urge,check=body.mode==='check';
  if(!date(packet?.serverTime)||typeof packet.replayed!=='boolean')return false;
  if(check&&r===null)return !packet.replayed;
  return (!check||packet.replayed)&&r?.action==='urgeTraining'&&r.confirmed===true&&
    ['owner','target','server','requestId','trainingId'].every(k=>o[k]===r[k])&&ticket(r.ticket)&&
    (check||r.ticket===body.ticket)&&date(r.at)&&date(r.beforeEndsAt)&&r.beforeEndsAt<=o.limit&&
    r.beforeEndsAt-r.at>=20&&r.savedMs===Math.floor((r.beforeEndsAt-r.at)/20)&&r.endsAt===r.beforeEndsAt-r.savedMs;
 }
 const reasons={
  away:'本机须同站在线，双方都在自己的隐卫道场。',
  idle:'对方没有太极鼓训练。旧版打坐不参与督促。',
  ended:'余时不足或训练已结束，等对方开始下一场吧。',
  master:'师父不能督促自己的徒弟。本机无正式师父时，也认今日师父。',
  used:'本场已经督促过了。每人每场一次，跨天不重置。'
 };
 root.BoxTrainingUrge=function({host,api,app,here,busy,nonce,now,reload}){
  let timer=0,record=null,layer=null,panel=null,flight=null,issued=null;
  const room=(actor,server)=>{
   const p=api.getProfile(),net=host.BoxOnline,r=net?.room;
   return here()&&p?.account===actor&&p.server===server&&(!p.visitOwner||p.visitOwner===actor)&&p.visitTeamId==null&&
    net?.ready&&r?.scene==='meditationRoom'&&r.server===server&&(!r.owner||r.owner===actor)&&
    r.teamId==null?(net.sceneEpoch||'ready'):null;
  };
  function clear(){
   clearTimeout(timer);timer=0;flight?.abort?.();flight=null;
   if(layer)for(const item of app.children)item.inert=false;
   panel?.remove();layer?.remove();panel=layer=null;
  }
  function back(){
   if(!layer)return false;
   clear();reload();return true;
  }
  function mount({actor,server,scope,v,level,roster}){
   const storageKey='kunta-urge:'+actor;
   if(!validRecord(record,actor)){
    record=issued=null;
    try{
     const old=JSON.parse(root.sessionStorage.getItem(storageKey));
     if(validRecord(old,actor))record=old;
    }catch{}
   }
   const store=value=>{
    record=value;
    try{
     if(value)root.sessionStorage.setItem(storageKey,JSON.stringify(value));
     else root.sessionStorage.removeItem(storageKey);
    }catch{}
   };
   const synced=()=>!!scope&&scope===room(actor,server);
   const current=el=>here()&&!busy()&&app.contains(el)&&(!layer||layer.contains(el));
   function button(label,run,cls=''){
    const el=node('button',cls,label);el.type='button';
    el.addEventListener('click',()=>{
     if(!el.disabled&&current(el))run();
    });
    return el;
   }
   function page(title){
    clearTimeout(timer);layer?.remove();
    if(panel)panel.hidden=true;
    for(const child of app.children)child.inert=true;
    layer=node('div','sv-shade tw-mask');
    const box=node('section','sv-dialog urge-dialog');
    box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label',title);
    box.append(node('h2','',title));layer.append(box);app.append(layer);
    box.tabIndex=-1;box.focus?.({preventScroll:true});
    return box;
   }
   function warning(message,again=false){
    const box=page('督促训练');
    box.append(node('p','',message));
    if(again&&synced())box.append(button('核对原单',check,'tw-button'));
    box.append(button('回去刷新',back,'tw-button'));
   }
   function show(r,checked){
    const box=page(checked?'已核对原督促单':'督促成功');
    box.append(node('p','','第 '+r.server+' 站 · 盒号 '+r.target+' 的太极鼓训练'),
     node('p','urge-stamp',stamp(r.at,true)+' 督促'),
     node('strong','urge-amount','这次提前 '+saved(r.savedMs)),
     node('p','urge-stamp','督促前　'+stamp(r.beforeEndsAt,true)),
     node('p','urge-stamp','督促后　'+stamp(r.endsAt,true)),
     node('p','urge-sub','北京时间。只记录这一次督促，之后的训练时间请刷新查看。'),
     button('知道了',back,'tw-button'));
   }
   async function request(body){
    const o=record,check=body.mode==='check';
    if(!synced())return warning('道场连接已变化，请重新核对。');
    const box=page(check?'正在核对原单…':'正在督促…');
    box.append(node('p','','离开后可在道场名单核对上一次督促。'),button('先返回',back,'tw-button'));
    const op=flight=root.AbortController?new root.AbortController():{};
    let packet,code;
    try{
     packet=await api.request('/api/kunta/action',{method:'POST',body,signal:op.signal,adoptProfile:false});
    }catch(e){code=e?.code;}
    if(flight!==op||!here()||!app.contains(box))return;
    flight=null;
    if(!synced())return warning('站台连接已变化，重新连接后请核对原单。');
    if(!validReceipt(packet,o,body)||packet.urge&&issued&&issued!==packet.urge.ticket){
     const errors={
      AWAY:'双方需同站在线，各自在自己的隐卫道场。',IDLE:'对方当前没有太极鼓训练。',ENDED:'这一场已结束或余时不足。',
      ROOM:'请先回到自己的隐卫道场。',MASTER:'师父不能督促自己的徒弟。',LEVEL:'你的隐卫等级须比对方高。',
      USED:'本场已经督促过了。',STALE:'到场记录或训练已变化，请重新拜访。',FORM:'本次内容无效，请重新查看。'
     };
     const reason=typeof code==='string'&&code.startsWith('KUNTA_URGE_')&&errors[code.slice(11)];
     if(code==='KUNTA_URGE_CONFLICT'){store(null);return warning('单号与记录不符，未能确认。请刷新资格。');}
     if(!check&&reason){store(null);return warning(reason);}
     return warning('尚未取得相符的回执。只核对旧单，不会再次督促。',true);
    }
    if(!packet.urge){
     store(null);return warning('尚未查到这笔督促，没有补交。请刷新资格再决定。');
    }
    store({...o,pending:false});show(packet.urge,check||packet.replayed);
   }
   function check(){
    if(!record||flight)return;
    request({action:'urgeTraining',mode:'check',requestId:record.requestId});
   }
   if(roster){
    if(!record)return;
    panel=button(record.pending?'核对上次督促':'查看督促回执',check,'urge-last');
    app.append(panel);return;
   }
   const u=v.urge;
   if(!u||v.account===actor)return;
   const eligible=u.state==='ready'&&nat(level)&&level<=31&&level>v.level&&v.holder?.account!==actor&&account(v.account)&&
    date(u.endsAt)&&u.endsAt-now()<=7200000&&id(u.trainingId)&&ticket(u.ticket);
   panel=node('section','urge-panel');panel.setAttribute('aria-label','太极鼓 · 督促训练');
   app.append(panel);
   function tick(parent,clock,confirm,estimate){
    if(!app.contains(parent)||!here())return;
    const ms=u.endsAt-Math.floor(now()),online=synced();
    confirm.disabled=!online||ms<20;
    clock.textContent=!online?'连接已变化':ms<20?'余时不足':'剩余 '+duration(ms);
    if(estimate)estimate.textContent=confirm.disabled?'请返回后刷新资格。':
     '当前预计可减少 '+saved(Math.floor(ms/20))+'。';
    if(!confirm.disabled)timer=setTimeout(()=>tick(parent,clock,confirm,estimate),Math.min(1000,ms-19));
   }
   function submit(){
    if(flight||record?.pending||!eligible)return;
    if(!synced()||u.endsAt-Math.floor(now())<20)return warning('连接或余时已变化，请刷新资格。');
    let requestId;
    try{requestId=nonce();}catch{}
    if(!order(requestId))return warning('未能生成督促单号，请重新打开道场。');
    const body={action:'urgeTraining',owner:actor,target:v.account,server,trainingId:u.trainingId,ticket:u.ticket,requestId,confirmed:true};
    // Keep only a lookup reference. Never save the visit ticket or reissue a lost write.
    issued=u.ticket;
    store({owner:actor,target:v.account,server,trainingId:u.trainingId,requestId,limit:u.endsAt,pending:true});
    request(body);
   }
   function confirm(){
    const box=page('督促这场训练吗？'),clock=node('strong','urge-amount'),estimate=node('p','urge-sub');
    const yes=button('确认督促',submit,'tw-button');
    box.append(node('p','urge-person',v.name+' · 盒号 '+v.account+' · 第 '+server+' 站'),
     clock,node('p','urge-stamp','可收功　'+stamp(u.endsAt,true)+'（北京）'),
     node('p','','每人每场一次，按确认时剩余时间减少 5%。'),estimate,
     node('p','urge-sub','本机需要双方同站，各在本人道场。时间按毫秒向下取整，以回执为准。无需消耗，不加奖励。'),
     button('取消',back,'tw-button cancel'),yes);
    tick(box,clock,yes,estimate);
   }
   const line=node('div','urge-controls');
   line.append(button('刷新资格',reload));
   const target=record&&record.target===v.account;
   panel.append(node('h3','','太极鼓 · 督促训练'));
   if(eligible){
    const clock=node('strong','urge-clock'),open=button('督促训练',confirm,'urge-go');
    panel.append(clock,node('p','','收功 '+stamp(u.endsAt)+'（北京）'),
      node('p','urge-caption','你 Lv'+level+' ＞ 对方 Lv'+v.level+' · 可减余时 5%'));
    if(!record?.pending)line.append(open);
    tick(panel,clock,open);
   }else{
    const text=u.state==='level'?'你 Lv'+level+'，对方 Lv'+v.level+'。隐卫等级更高才可以督促。':
     Object.hasOwn(reasons,u.state)?reasons[u.state]:'暂时无法确认资格，请刷新。';
    panel.append(node('p','urge-state',text));
   }
   if(record?.pending||target&&u.state==='used'){
    line.append(button(record.pending?'核对原单':'上次回执',check,'urge-go'));
    if(record.pending)panel.append(node('p','urge-note','先核对给 '+record.target+' 的督促单。'));
   }
   panel.append(line);
  }
  return {room,clear,back,mount};
 };
})(window);
