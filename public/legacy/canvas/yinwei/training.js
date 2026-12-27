/* 太极鼓训练册。计时基于服务器；开始、领取、解锁和使用道具只走昆塔记账接口。 */
(function(root){
 'use strict';
 const host=root.parent||root,api=host.BoxAPI||root.BoxAPI,byId=id=>document.getElementById(id);
 const courses=byId('courses'),tools=byId('tools'),rank=byId('rank'),message=byId('message'),popup=byId('popup');
 const profile=()=>api.getProfile(),events=[];
 const items={
  bands:['橡皮筋','assets/dojo-bands.svg'],coins:['盒币','/legacy/UI/spirit-learning/coins-v1.png'],
  energy:['精力','assets/dojo-energy.svg'],popularity:['人气','assets/dojo-flame.svg'],
  mud:['臭臭泥','assets/dojo-mud.svg'],orders:['密令','assets/reward-green-preview-v2.png'],
  xp:['经验','assets/reward-exp-v2.png']
 };
 let actor,server,k=null,dead=false,sending=false,ready=false,failed=false,retry=null,hint=-1,timer=0;
 let clock=0,since=0,selected=null,remaining=null,claim=null,notice='',source=null;
 const here=()=>!dead&&actor&&String(profile()?.account)===actor&&profile()?.server===server&&
   profile()?.scene==='meditationRoom'&&(!host.BoxScenes?.current||host.BoxScenes.current==='meditationRoom');
 const time=()=>clock+Math.max(0,performance.now()-since);
 const floor=()=>Math.max(hint,k?.revision??-1);
 const node=(tag,cls='',txt)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(txt!==undefined)el.textContent=String(txt);return el;};
 function listen(target,type,fn){target.addEventListener(type,fn);events.push(()=>target.removeEventListener(type,fn));}
 const coach=root.BoxDojoCoach?.({host,api,here,nonce,floor,listen,refresh});
 let enterCoach=root.location.search==='?view=coach';
 function stop(){
  coach?.dispose();
  dead=true;clearInterval(timer);events.splice(0).forEach(remove=>remove());
  byId('dojo').replaceChildren();k=null;
 }
 function close(){host.postMessage({type:'box-world-close-game'},root.location.origin);stop();}
 function button(label,fn,cls='',disabled=false){
  const el=node('button',cls,label);el.type='button';el.disabled=sending||disabled;
  el.addEventListener('click',()=>{
   if(!el.disabled&&!sending&&here()&&byId('dojo').contains(el)&&(!selected||popup.contains(el)))fn();
  });
  return el;
 }
 function icon(key){
  const image=node('img','icon');image.src=items[key][1];image.alt=items[key][0];image.draggable=false;return image;
 }
 function item(key,value,details=false){
  const name=items[key][0],el=node('span','item');
  el.title=name+' × '+value;
  el.append(icon(key),node('span','',value));
  if(details)el.append(node('small','',name));
  return el;
 }
 function duration(ms){
  const seconds=Math.max(0,Math.ceil(ms/1000));
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(v=>String(v).padStart(2,'0')).join(':');
 }
 const stamp=(value,detail=false)=>{
  const iso=new Date(value+28800000).toISOString();
  return iso.slice(detail?0:5,10).replaceAll('-','/')+' '+iso.slice(11,detail?23:19);
 };
 const saved=(ms,detail=false)=>{
  if(ms<1000)return ms+' 毫秒';
  return (ms>=60000?Math.floor(ms/60000)+' 分 ':'')+
   (detail?(ms%60000)/1000:Math.floor(ms%60000/1000))+' 秒';
 };
 function validTime(d){
  const t=d.active;
  if(!t)return true;
  const ms=n=>Number.isSafeInteger(n)&&n>=0&&n<=253402271999999;
  if(!ms(t.endsAt)||d.meditating)return false;
  if(['scheduledEndsAt','savedMs','urges'].every(k=>t[k]===undefined))return true;
  const course=d.courses.find(row=>row.id===t.courseId);
  return !!course&&ms(t.startedAt)&&ms(t.scheduledEndsAt)&&ms(t.savedMs)&&ms(t.urges)&&
    t.urges>0&&t.savedMs>=t.urges&&t.startedAt<t.endsAt&&t.scheduledEndsAt-t.startedAt===course.minutes*60000&&
    t.endsAt===t.scheduledEndsAt-t.savedMs;
 }
 function nonce(){
  if(root.crypto?.randomUUID)return root.crypto.randomUUID();
  return Array.from(root.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
 }
 const cacheKey=()=>'kunta-dojo-pending:'+actor+':'+server;
 function remember(body){
  retry=body;
  try{if(body)root.sessionStorage.setItem(cacheKey(),JSON.stringify(body));else root.sessionStorage.removeItem(cacheKey());}catch{}
 }
 function restore(){
  try{
   const body=JSON.parse(root.sessionStorage.getItem(cacheKey()));
   if(body&&['claimTraining','startTraining','useTonic','unlockTraining'].includes(body.action)&&
      typeof body.requestId==='string'&&Number.isSafeInteger(body.expectedRevision))retry=body;
  }catch{}
 }
 function receive(data){
  if(!here())return false;
  const next=data?.kunta,p=data?.profile;
  if(!Number.isFinite(data?.serverTime)||next!==null&&
    (String(next?.account)!==actor||!Number.isSafeInteger(next.revision)||next.dojo?.courses?.length!==3||
     !Array.isArray(next.dojo.tonics)||!Array.isArray(next.dojo.unlocked)||!validTime(next.dojo))||
    p&&(String(p.account)!==actor||p.server!==server||p.scene!=='meditationRoom'))throw Error('训练资料不符，请重新打开道场');
  if((next?.revision??-1)<floor())return false;
  k=next;clock=data.serverTime;since=performance.now();ready=true;
  if(p)api.adopt(p);
  return here();
 }
 async function refresh(){
  if(!here()||sending)return;
  sending=true;failed=false;
  if(!ready)render();
  try{
   for(let n=0;n<2;n++){
    const data=await api.request('/api/kunta',{adoptProfile:false});
    if(!here())return;
    const initial=!ready;
    if(receive(data)){
     if(!retry)notice='';
     if(initial&&k&&!retry&&root.location.search==='?view=pack')selected={kind:'pack'};
     return;
    }
   }
   throw Error('训练记录已有更新，请重新读取');
  }catch(e){failed=true;notice=e.message||'暂时无法读取训练记录';}
  finally{sending=false;if(here())render();}
 }
 function begin(action,fields){
  if(!here()||sending||retry||!ready||failed||!k||hint>k.revision)return;
  try{return submit({action,...fields,expectedRevision:k.revision,requestId:nonce()});}
  catch{notice='浏览器无法生成训练编号，请使用 HTTPS 重新打开';render();}
 }
 async function submit(body){
  if(!here()||sending)return;
  sending=true;selected=null;notice='正在核对训练记录…';remember(body);render();
  let reread=false;
  try{
   const data=await api.request('/api/kunta/action',{method:'POST',body,adoptProfile:false});
   if(!here())return;
   const receipt=data?.trainingReceipt;
   if(!data?.kunta||!data.profile||receipt?.kind!==body.action||
      body.trainingId&&body.trainingId!==receipt.trainingId||body.itemId&&body.itemId!==receipt.itemId||
      body.courseId&&body.courseId!==receipt.courseId)throw Error('尚未确认回执');
   if(body.itemId==='july-pillow'&&body.action==='useTonic'){
    const gift=data.kunta.pillow;
    if(!gift||!Number.isSafeInteger(receipt.energyAdded)||receipt.energyAdded<1||receipt.energyAdded>20||
      !Number.isSafeInteger(receipt.left)||receipt.left<0||receipt.left>=5||
      (!data.replayed?gift.left!==receipt.left:gift.left>receipt.left)||
      (data.kunta.dojo?.tonics?.find(t=>t.itemId===body.itemId)?.quantity??0)!==gift.left)
      throw Error('塑型枕使用记录不符');
   }
   const accepted=receive(data);
   if(!here())return;
   remember(null);failed=false;notice=data.message;
   if(accepted&&body.action==='claimTraining')selected={kind:'receipt',receipt:data.trainingReceipt};
   if(!accepted)reread=true;
   host.dispatchEvent(new CustomEvent('box:kunta-updated',{detail:{account:actor,revision:data.kunta.revision}}));
  }catch(e){
   if(!here())return;
   if(e.status&&e.status<500){
    remember(null);notice=e.message||'操作未完成';reread=e.status===409;
   }else notice='尚未拿到回执，请用原编号重试。';
  }finally{
   sending=false;
   if(here()){
    if(!retry&&(reread||hint>(k?.revision??-1))){
     const why=notice;await refresh();
     if(here()&&!failed){notice=why;render();}
    }else render();
   }
  }
 }
 function tick(){
  coach?.tick();
  if(!here()||sending||failed||retry||!k)return;
  if(remaining&&claim){
   const ms=k.dojo.active.endsAt-time(),done=ms<=0;
   const line=done?'训练完成':duration(ms);
   if(remaining.textContent!==line)remaining.textContent=line;
   if(done&&claim.textContent!=='领取奖励'){claim.disabled=!!k.busy;claim.textContent='领取奖励';claim.setAttribute('aria-label',claim.title+' · 领取奖励');}
  }
  const due=[k.dojo.nextEnergyAt,k.dojo.envoyUntil].some(t=>Number.isSafeInteger(t)&&time()>=t);
  if(due&&(!selected||['tonic','pack'].includes(selected.kind))){
   if(selected?.kind==='tonic')selected={kind:'pack'};
   refresh();
  }
 }
 const eligible=row=>k.level>=row.level&&k.dojo.popularity>=row.popularity&&
   k.secretOrders>=row.cost.orders&&k.dojo.mud>=row.cost.mud&&k.dojo.coins>=row.cost.coins;
 function card(row){
  const d=k.dojo,unlocked=d.unlocked.includes(row.id),training=d.active?.courseId===row.id;
  const box=node('section','course'+(unlocked?'':' locked')+(training?' running':''));
  const art=node('div','art'),img=node('img'),fame=node('b');
  img.alt='';img.draggable=false;img.src='assets/dojo-'+row.id+'.svg';
  fame.title='训练完成人气 +'+row.fame;
  fame.append(icon('popularity'),node('span','','+'+row.fame));
  art.append(img,node('h2','',row.name),fame);
  const info=node('div','info'),loot=node('div','loot');
  let action;
  if(unlocked){
   if(training){
    const t=d.active,clockRow=node('div','clock-row');
    remaining=node('span','time',duration(t.endsAt-time()));
    clockRow.append(node('span','','倒计时'),remaining);
    const detail=button('',()=>show({kind:'timing',row}),'dojo-time');
    detail.setAttribute('aria-label','查看本场收功时间');
    detail.append(node('span','','收功 '+stamp(t.endsAt)),node('strong','',t.savedMs?'已提前 '+saved(t.savedMs):'查看训练时间'));
    info.append(clockRow,detail);
    action=claim=button('训练中',()=>begin('claimTraining',{trainingId:d.active.id}),'launch',true);
   }else{
    info.append(node('p','','训练时间'),node('p','',row.minutes+'分钟'));
    action=d.meditating&&row.id===1?
      button('去收功',()=>host.BoxGame?.openYinweiFrame('canvas/yinwei/meditation.html','旧版打坐','meditationRoom'),'launch'):
      button('训练',()=>begin('startTraining',{courseId:row.id}),'launch',!!d.active||d.meditating||k.busy);
   }
   loot.append(node('strong','','可获得'));
  }else{
   info.append(node('p','','解锁条件'),node('p',d.popularity<row.popularity?'short':'','人气'+row.popularity),
    node('p',k.level<row.level?'short':'','隐卫Lv'+row.level));
   action=button('解锁',()=>show({kind:'unlock',row}),'launch',!eligible(row)||k.busy);
   action.title='人气 '+row.popularity+'、隐卫 Lv'+row.level+'，还需支付下方材料';
  }
  for(const [key,n] of Object.entries(unlocked?row.gain:row.cost))loot.append(item(key,n));
  const more=button('?',()=>show({kind:'detail',row}),'blue more');
  more.setAttribute('aria-label',row.name+'说明');loot.append(more);
  action.title=training?row.name:action.title;
  action.setAttribute('aria-label',row.name+' · '+(training?'训练中':unlocked?d.meditating&&row.id===1?'去收功':'训练':'解锁'));
  box.append(art,info,loot,action);return box;
 }
 function show(data){source=document.activeElement;selected=data;dialog();}
 function dismiss(){
  selected=null;dialog();
  if(source?.isConnected)source.focus();
  tick();
 }
 function dialog(){
  popup.replaceChildren();popup.hidden=!selected;
  for(const el of [courses,tools,byId('close')])el.inert=!!selected;
  if(!selected)return;
  const {kind,row,receipt}=selected,d=k.dojo;
  const title=node('h2');title.id='question';popup.append(title);
  const line=txt=>popup.append(node('p','',txt));
  const group=amounts=>{
   const group=node('div');
   for(const [key,n] of Object.entries(amounts))if(n>0)group.append(item(key,n,true));
   popup.append(group);
  };
  if(kind==='timing'){
   const t=d.active;
   if(t?.courseId!==row.id){selected=null;return dialog();}
   title.textContent=row.name+' · 北京时间';
   line('原定收功　'+stamp(t.scheduledEndsAt??t.endsAt,true));
   line('收功时间　'+stamp(t.endsAt,true));
   line(t.urges?'本场已获 '+t.urges+' 次督促，共提前 '+saved(t.savedMs,true)+'。':'本场暂无督促。');
   line('每次督促减少当时剩余时间的 5%，训练奖励照旧。');
   popup.append(button('核对时间',()=>{selected=null;dialog();refresh();}));
  }else if(kind==='receipt'){
   title.textContent=d.courses.find(r=>r.id===receipt.courseId).name+'完成！';
   group(Object.fromEntries(Object.keys(items).map(key=>[key,receipt[key+'Added']])));
   if(!receipt.energyAdded)line('精力已满。');
   line('奖励已存入你的账号。');
  }else if(kind==='pack'){
   title.textContent='我的道场 · 精力 '+d.energy+' / '+d.maxEnergy;
   group({bands:d.bands,mud:d.mud,orders:k.secretOrders,coins:d.coins});
   line('橡皮筋 '+d.bands+'　臭臭泥 '+d.mud+'　密令 '+k.secretOrders);
   line(d.energy>d.maxEnergy?'体验结束，超过上限的精力可以继续用，低于上限后恢复。':
    (d.envoyUntil?'密使体验中 · ':'')+'每 3 分钟恢复 '+(d.energyPerTick??1)+' 点，精力上限 '+d.maxEnergy+'。');
   if(d.tonics.length){
    line(d.energy>=d.maxEnergy?'精力充沛，无需使用道具。':'选择要使用的道具，精力最多恢复到 '+d.maxEnergy+'。');
    const list=node('div','tonics');
    for(const tonic of d.tonics)list.append(button(tonic.name+' ×'+tonic.quantity+'　+'+tonic.energy,()=>show({kind:'tonic',tonic}),'',k.busy||d.energy>=d.maxEnergy));
    popup.append(list);
   }else line('背包暂无药水。完成第一章八节使命可得人参叶。');
  }else if(kind==='tonic'){
   const {tonic}=selected;
   title.textContent='使用一份'+tonic.name+'？';
   if(d.energy>=d.maxEnergy){selected={kind:'pack'};return dialog();}
   line('精力 '+d.energy+' → '+Math.min(d.energy+tonic.energy,d.maxEnergy));
   if(d.energy+tonic.energy>d.maxEnergy)line('超过上限的精力不会保留。');
   popup.append(button('确认使用',()=>begin('useTonic',{itemId:tonic.itemId})));
  }else if(kind==='unlock'){
   title.textContent='解锁'+row.name+'？';line('本次将扣除以下材料，之后可反复训练。');group(row.cost);
   popup.append(button('确认解锁',()=>begin('unlockTraining',{courseId:row.id})));
  }else{
   title.textContent=row.name+' · '+row.minutes+'分钟';
   if(!d.unlocked.includes(row.id)){
    line('人气 '+d.popularity+'/'+row.popularity+'　隐卫 Lv'+k.level+' / Lv'+row.level);
    line('解锁需要：'+Object.entries(row.cost).map(([key,n])=>items[key][0]+' '+n).join('、'));
   }
   line('训练结束后回到太极鼓领取：');group({...row.gain,...row.extra,popularity:row.fame});
   line('离线也会计时。已满的精力和经验不再增加。');
  }
  popup.append(button(['unlock','tonic'].includes(kind)?'取消':'知道了',dismiss,'blue'));
  popup.lastChild?.focus?.();
 }
 function render(){
  if(dead)return;
  courses.replaceChildren();rank.replaceChildren();tools.replaceChildren();remaining=claim=null;
  byId('actor').textContent=profile()?.name||'隐卫';
  if(!ready||retry&&!sending||failed){
   const panel=node('div','center');panel.append(node('p','',sending?'正在读取训练记录…':retry?'上次操作还没有确认，重试不会重复扣费或领奖。':notice));
   if(!sending)panel.append(button(retry?'重试原操作':'重新读取',()=>retry?submit(retry):refresh()));
   courses.append(panel);selected=null;
  }else if(!k){
   const panel=node('div','center');panel.append(node('p','','成为隐卫后就能来训练了！请到中央车站密道，和铁甲守卫交谈，再打开「我的昆塔」登记。'));
   panel.append(button('前往密道',()=>host.postMessage({type:'box-world:yinwei-mission-nav',scene:'midao'},root.location.origin)));
   courses.append(panel);
  }else{
   const d=k.dojo;rank.append(node('span','','Lv'+k.level),icon('popularity'),node('span','',d.popularity));
   tools.append(button('精力 '+d.energy+'/'+d.maxEnergy+' · 行囊',()=>show({kind:'pack'}),'blue'));
   if(coach)tools.append(button(coach.waiting()?'带徒核单':'训练徒弟',coach.open,'dojo-coach'));
   for(const row of d.courses)courses.append(card(row));
   if(selected?.row)selected=null;
  }
  message.textContent=notice||(k?.dojo?.meditating?'旧版打坐还未收功。收功后可以开始新版训练。':k?.busy?'请先结束当前战斗。':k?.dojo.active?'离开道场后仍会继续训练。':'');
  dialog();tick();
  if(enterCoach&&coach&&here()&&ready&&k&&!selected&&!sending&&!failed&&!retry){
   enterCoach=false;coach.open();
  }
 }
 async function boot(){
  listen(byId('close'),'click',close);
  for(const type of ['pagehide','box:logout'])listen(host,type,stop);
  if(host!==root)listen(root,'pagehide',stop);
  try{
   if(!profile())await api.requireSession();
   if(dead)return;
   actor=String(profile()?.account||'');server=profile()?.server;
   if(!here())throw Error('请从自己的隐卫道场进入训练册。');
   restore();
   listen(host,'box:scenechanged',e=>{if(!here()||e.detail?.id&&e.detail.id!=='meditationRoom')stop();});
   listen(host,'box:profile',()=>{if(!here())stop();});
   listen(host,'box:kunta-updated',e=>{
    const {account,revision}=e.detail||{};
    if(!here()||String(account)!==actor||!Number.isSafeInteger(revision)||revision<=floor())return;
    hint=revision;
    if(!sending&&!retry){selected=null;refresh();}
   });
   listen(document,'visibilitychange',()=>{if(!document.hidden&&!selected&&!retry)refresh();});
   listen(root,'keydown',e=>{if(e.key==='Escape'){e.preventDefault();if(coach?.visible())coach.back();else if(selected)dismiss();else close();}});
   timer=setInterval(tick,500);
   await refresh();
  }catch(e){if(!dead)courses.replaceChildren(node('p','center',e.message));}
 }
 root.BoxDojo={close:stop};boot();
})(window);
