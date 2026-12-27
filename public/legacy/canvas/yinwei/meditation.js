/* 旧版打坐。页面只预估剩余时间，收功与余秒以服务器回单为准。 */
(function(root){
 'use strict';
 const host=root.parent,api=host.BoxAPI,profile=()=>api?.getProfile?.(),me=profile();
 const room='meditationRoom',account=String(me?.account||''),server=me?.server,el=id=>document.getElementById(id);
 const controls=el('actions'),sitter=el('sitter'),listeners=[],key='kunta-meditation:'+account;
 const modes={start:'开始打坐',pause:'暂停',resume:'继续打坐',finish:'收功'};
 const num=n=>Number.isSafeInteger(n)&&n>=0,stamp=n=>num(n)&&n<8640000000000000;
 const id=x=>typeof x==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/.test(x);
 const nonce=()=>root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
 const date=n=>new Date(n+8*3600000).toISOString().slice(0,16).replace('T',' ');
 const clock=n=>[Math.floor(n/60),n%60].map(x=>String(x).padStart(2,'0')).join(':');
 const text=(name,value)=>{if(el(name).textContent!==value)el(name).textContent=value;};
 let quietRead=false,dead=false,view=null,pending=null,choice='',notice='',checking=false,verified=false,hint=0,epoch;
 let readAt=0,timer,request=0,controller;
 const here=()=>{
  const p=profile();
  return !dead&&account&&p?.account===account&&p.server===server&&p.scene===room&&
   (!p.visitOwner||p.visitOwner===account)&&p.visitTeamId==null&&(!host.BoxScenes?.current||host.BoxScenes.current===room);
 };
 const connected=()=>{
  const o=host.BoxOnline,r=o?.room;
  return o?.ready&&r?.scene===room&&r.server===server&&!r.teamId&&(!r.owner||r.owner===account)?o.sceneEpoch||'ready':null;
 };
 function listen(target,type,handler){target.addEventListener(type,handler);listeners.push(()=>target.removeEventListener(type,handler));}
 function stop(){
  if(dead)return;
  dead=true;request++;controller?.abort();clearInterval(timer);listeners.splice(0).forEach(fn=>fn());
  host.BoxAvatarActions?.stop?.(sitter);el('rest').replaceChildren();
 }
 function leave(){if(!dead){host.postMessage({type:'box-world-close-game'},root.location.origin);stop();}}
 function button(label,fn,secondary=false){
  const b=document.createElement('button');b.type='button';b.textContent=label;
  if(secondary)b.className='blue';
  b.addEventListener('click',()=>{
   if(!here()||!controls.contains(b))return;
   if(checking&&quietRead){request++;controller?.abort();controller=null;quietRead=checking=false;}
   if(checking)return;
   if(!epoch||epoch!==connected()){tick();return;}
   fn();
  });
  controls.append(b);
 }
 function validMeta(q){
  return q&&Object.hasOwn(modes,q.mode)&&id(q.requestId)&&num(q.expectedRevision)&&num(q.server)&&
   q.server>=1&&q.server<=120&&(q.mode==='start'?q.id===null:id(q.id));
 }
 function remember(q){
  pending=q;
  try{if(q)root.sessionStorage.setItem(key,JSON.stringify(q));else root.sessionStorage.removeItem(key);}catch{}
 }
 function receipt(r,v,q){
  if(!r||!Object.hasOwn(modes,r.mode)||!id(r.id)||!id(r.requestId)||!num(r.server)||r.server<1||r.server>120||
     !stamp(r.at)||!stamp(r.startedAt)||r.startedAt>r.at||!num(r.seconds)||r.seconds>v.cap||
     !num(r.revision)||r.revision>=v.revision||!num(r.before)||!num(r.after)||r.after>v.maxXp||
     !num(r.carryBefore)||r.carryBefore>=v.rate||!num(r.carryAfter)||r.carryAfter>=v.rate||
     !num(r.xpAdded)||r.after!==r.before+r.xpAdded)return false;
  const finish=r.mode==='finish',credit=r.carryBefore+r.seconds;
  if(r.xpAdded!==(finish?Math.min(v.maxXp-r.before,Math.floor(credit/v.rate)):0)||
     r.carryAfter!==(finish?(r.after===v.maxXp?0:credit%v.rate):r.carryBefore))return false;
  return !q||r.mode===q.mode&&r.revision===q.expectedRevision&&r.requestId===q.requestId&&r.server===q.server&&
   (q.mode==='start'?r.seconds===0&&r.startedAt===r.at:r.id===q.id);
 }
 function valid(v){
  if(v?.account!==account||v.scene!==room||v.server!==server||!stamp(v.now)||!num(v.revision)||v.revision<hint||
    v.cap!==1800||v.rate!==300||!num(v.carry)||v.carry>=v.rate||!num(v.totalXp)||!num(v.maxXp)||v.maxXp<1||
    v.totalXp>v.maxXp||!num(v.level)||typeof v.ticket!=='string'||!/^[0-9a-f]{64}$/.test(v.ticket)||
    !['busy','training','enrolled'].every(k=>typeof v[k]==='boolean')||
    (v.enrolled?v.level<1:v.level!==0||v.active||v.last||v.revision!==0))return false;
  const a=v.active;
  return (a===null||id(a?.id)&&stamp(a.startedAt)&&num(a.seconds)&&a.seconds<=v.cap&&typeof a.running==='boolean'&&
      !(a.running&&(a.seconds===v.cap||v.busy))&&!v.training)&&
    (v.last===null||v.last?.mode==='finish'&&receipt(v.last,v)&&v.last.carryAfter===v.carry&&v.last.after<=v.totalXp);
 }
 function accept(data,lookup){
  const v=data?.meditation,r=data?.meditationReceipt,q=pending;
  if(!valid(v))throw Error('打坐记录不完整，请重新核对。');
  let message='';
  if(q){
   if(lookup&&data.checked!==true||!lookup&&typeof data.replayed!=='boolean')throw Error('未确认回单。');
   if(lookup&&r===null)message='未查到上次操作。已读当前记录，请核对后再操作。';
   else{
    if(!receipt(r,v,q))throw Error('回单不符。');
    if(!lookup&&!data.replayed&&(v.revision!==r.revision+1||r.after!==v.totalXp||r.carryAfter!==v.carry||
       (q.mode==='finish'?v.active!==null||v.last?.requestId!==q.requestId:
        v.active?.id!==r.id||v.active.seconds!==r.seconds||v.active.running!==(q.mode!=='pause'))))throw Error('打坐结果不同步。');
    message=(lookup||data.replayed?'已核对原单。':'')+(q.mode==='finish'?'收功 '+r.seconds+' 秒，隐卫经验 +'+r.xpAdded+'，留存 '+r.carryAfter+' 秒。':
      modes[q.mode]+'已记录。');
   }
   remember(null);
  }
  view=v;hint=v.revision;readAt=performance.now();verified=true;
  return message;
 }
 async function sync(mode='',quiet=false){
  if(!here()||!epoch||checking||epoch!==connected()||mode&&(!verified||pending||!view))return;
  const turn=++request,visit=epoch,lookup=!mode&&!!pending;
  checking=true;quietRead=quiet;choice='';if(!quiet)notice='';
  try{
   let body;
   if(mode){
    const meta={mode,id:view.active?.id??null,server,expectedRevision:view.revision,requestId:nonce()};
    body={...meta,action:'meditate',confirmed:true,ticket:view.ticket};
    remember(meta);
   }else if(lookup)body={action:'meditate',mode:'check',requestId:pending.requestId};
   if(!quiet)render();
   controller=new AbortController();
   const data=await api.request('/api/kunta/'+(body?'action':'meditation'),
    {method:body?'POST':'GET',body,adoptProfile:false,signal:controller.signal});
   if(turn!==request||!here()||connected()!==visit)return;
   const message=accept(data,lookup);
   if(message||!quiet||view.active?.seconds===view.cap)notice=message;
  }catch(e){
   if(turn!==request||!here())return;
   verified=false;
   if(mode&&e.status>=400&&e.status<500&&String(e.code).startsWith('MEDITATION_'))remember(null);
   notice=pending?'还没核实上次操作。核对时只查原单，不会重新提交。':e.message||'记录读取失败，请稍后再试。';
  }finally{
   if(turn===request&&here()){
    controller=null;checking=false;
    if(connected()!==visit)tick();else render();
   }
  }
 }
 function estimate(){
  if(!view)return;
  const a=view.active,s=a?.seconds||0;
  const estimate=a?.running&&epoch&&verified?Math.min(view.cap,s+Math.max(0,Math.floor((performance.now()-readAt)/1000))):s;
  text('clock',clock(view.cap-estimate));
  el('fill').style.width=(100*estimate/view.cap)+'%';
  const gain=Math.min(view.maxXp-view.totalXp,Math.floor((view.carry+estimate)/view.rate));
  const next=view.rate-(view.carry+estimate)%view.rate;
  text('estimate',!view.enrolled?'登记后方可打坐。':view.totalXp>=view.maxXp?'隐卫经验已满。':
   '留存 '+view.carry+' 秒 · 预计经验 +'+gain+(a&&view.totalXp+gain<view.maxXp&&estimate+next<=view.cap?' · 再 '+next+' 秒加 1 点':''));
  return estimate;
 }
 function choose(mode){
  choice=mode;notice='';render();
  controls.querySelector('button')?.focus?.();
 }
 function render(){
  if(dead)return;
  const focused=controls.contains(document.activeElement)?document.activeElement.textContent:null;
  controls.replaceChildren();
  const a=view?.active,l=view?.last,full=a?.seconds===view?.cap&&!!a;
  const stage=!epoch?'已断开':!verified?'等待核对':full?'已坐满':a?.running?'打坐中':a?'已暂停':'未开始';
  text('stage',stage);el('mat').dataset.running=String(stage==='打坐中');estimate();
  if(view){
   text('who',(profile().name||'隐卫')+(view.enrolled?' · Lv'+view.level+' · 经验 '+view.totalXp:' · 尚未登记'));
   text('known','本次已核对 '+(a?.seconds||0)+' / '+view.cap+' 秒');
   text('last',l?'上次收功　'+date(l.at)+' 北京时间 · '+l.seconds+' 秒 · 经验 +'+l.xpAdded:'尚无收功记录');
  }
  const status=msg=>text('status',msg);
  if(!epoch)return status('已断开连接。只显示上次核对的进度，重连后再读。');
  if(checking)return status('正在核对道场记录…');
  if(!verified||pending){
   status(notice||'请重新核对本人记录。');
   return button(pending?'核对上次操作':'重新核对',()=>sync());
  }
  if(choice){
   const finish=choice==='finish';
   status(finish?'收功会结束本次打坐，按收到确认时的在场整秒结算。':'从现在开始计时，最多 30 分钟。可以暂停或提前收功。');
   button(finish?'确认收功':'确认开始',()=>sync(choice));
   return button('取消',()=>choose(''),true);
  }
  if(!view.enrolled){
   status('去中央车站密道找铁甲守卫交谈，再到「我的昆塔」登记。');
   button('前往密道',()=>host.postMessage({type:'box-world:yinwei-mission-nav',scene:'midao'},root.location.origin));
  }else if(view.training){
   status('新版训练已开始，请先在太极鼓领取训练成果。');
   button('去太极鼓',()=>host.BoxGame?.openYinweiFrame('canvas/yinwei/training.html','隐卫训练',room));
  }else if(view.busy)status('请先结束当前战斗，再来打坐。');
  else if(!a){
   status(notice||'打坐只加隐卫经验。收功时按实际在场整秒结算。');
   if(view.totalXp<view.maxXp)button('开始打坐',()=>choose('start'));
  }else{
   status(notice||(full?'打坐已满 30 分钟。请收功入账。':a.running?'倒计时为预估，可随时核对实际在场秒数。':'本次进度已保留，可继续或现在收功。'));
   if(!full&&view.totalXp<view.maxXp)button(a.running?'暂停':'继续打坐',()=>sync(a.running?'pause':'resume'));
   button(full?'收功入账':'提前收功',()=>choose('finish'));
  }
  button('核对进度',()=>sync(),true);
  if(focused)Array.from(controls.querySelectorAll('button')).find(b=>b.textContent===focused)?.focus?.();
 }
 function tick(){
  if(!here()){stop();return;}
  const live=connected();
  if(live!==epoch){
   epoch=live;request++;controller?.abort();controller=null;checking=false;verified=false;choice='';notice='';
   if(live)sync();else render();
   return;
  }
  if(!verified||!live||checking)return;
  const seconds=estimate();
  if(!choice&&!document.hidden&&view.active?.running&&(seconds===view.cap||performance.now()-readAt>=15000))sync('',true);
 }
 function setup(){
  if(!here()){
   text('status','请先到自己的隐卫道场，再打开旧版打坐。');
   listen(el('leave'),'click',leave);return;
  }
  try{
   const q=JSON.parse(root.sessionStorage.getItem(key));
   if(validMeta(q))pending=q;
  }catch{}
  listen(el('leave'),'click',leave);
  listen(root,'keydown',e=>{if(e.key==='Escape'){e.preventDefault();if(choice)choose('');else leave();}});
  for(const type of ['box:logout','pagehide'])listen(host,type,stop);
  listen(root,'pagehide',stop);
  for(const type of ['box:profile','box:scenechanged','box:room-ready','box:online-count'])listen(host,type,tick);
  listen(host,'box:kunta-updated',e=>{
   const d=e.detail;
   if(!here()||d?.account!==account||!num(d.revision)||d.revision<=hint)return;
   hint=d.revision;
   if(!checking&&!pending)sync();
  });
  listen(document,'visibilitychange',()=>{if(!document.hidden){tick();if(!checking&&!choice&&!pending)sync();}});
  const actions=host.BoxAvatarActions;
  if(actions?.sit)actions.sit(sitter,me.skin,3,root.matchMedia?.('(prefers-reduced-motion:reduce)').matches?{startedAt:Date.now()-3000}:{}).then(ok=>{
   if(ok&&!dead)el('fallback').hidden=true;
  }).catch(()=>{});
  timer=setInterval(tick,500);tick();
 }
 root.BoxDojo={close:stop};setup();
})(window);
