(function(root){
 'use strict';
 const host=root.parent,api=root.BoxAPI,life=new AbortController();
 const profile=()=>host!==root&&host.BoxAPI?.getProfile?.(),base=profile();
 const target=base&&{account:base.account,scene:base.scene,server:base.server};
 const $=id=>document.getElementById(id),status=$('status'),actions=$('actions');
 const minute=60000,rates={ordinary:30,envoy:60},titles={ordinary:'普通仙境',envoy:'密使仙境'};
 const id='frostDrop',int=n=>Number.isSafeInteger(n)&&n>=0,string=v=>typeof v==='string'&&!!v;
 const key=v=>string(v)&&/^[a-zA-Z0-9_-]{12,80}$/.test(v);
 const self=p=>!!target&&p?.account===target.account&&p.server===target.server&&p.scene==='home'&&target.scene===p.scene&&int(p.revision);
 const mine=p=>self(p)&&p.visitOwner===p.account&&!p.visitTeamId;
 const here=()=>!closed&&mine(profile())&&host.BoxScenes?.current==='home';
 let closed=false,busy=false,view=null,offset=0,pending=null,timer=null,asking='',index=0,mode='ordinary',ready=false;
 const now=()=>performance.now()+offset;
 const member=()=>!!view?.until&&view.until>=now()+minute;
 function close(){
  if(closed)return;
  closed=true;life.abort();clearInterval(timer);view=null;pending=null;
  root.removeEventListener('keydown',escape);
  host.removeEventListener('box:logout',close);
  for(const event of ['box:profile','box:scenechanged'])host.removeEventListener(event,changed);
 }
 function leave(destination){
  if(closed)return;
  const go=destination&&here();
  close();
  if(host!==root)host.postMessage(go?{type:'box-world:journey-go',rule:'paradise',target,destination}:
    {type:'box-world-close-game'},location.origin);
 }
 function changed(){
  if(!here())return leave();
  if(!busy&&view&&profile().revision!==view.revision)read();
 }
 function escape(e){
  if(e.key!=='Escape'||e.repeat||e.isComposing)return;
  e.preventDefault();
  if(asking){asking='';draw();}else leave();
 }
 function run(r){
  return key(r?.runId)&&string(r.instanceId)&&r.id===id&&int(r.startedAt)&&int(r.readyAt)&&
   r.readyAt-r.startedAt===minute&&string(r.mode)&&Object.hasOwn(rates,r.mode)&&r.rate===rates[r.mode];
 }
 function receipt(r){
  if(!run(r?.run)||r.version!==1||!key(r.requestId)||!int(r.server)||r.server<1||!int(r.at))return false;
  if(r.action==='start')return !r.summer&&r.at===r.run.startedAt;
  if(r.action==='cancel')return !r.summer&&r.at>=r.run.startedAt;
  const s=r.summer;
  return r.action==='collect'&&r.at>=r.run.readyAt&&s?.kind==='bottles'&&s.amount===r.run.rate&&
   s.source==='paradise:'+r.run.runId&&int(s.day)&&s.day===Math.floor((r.at+28800000)/86400000)&&
   int(s.stars)&&s.stars>=1&&s.stars<=30&&typeof s.lit==='boolean';
 }
 function matches(r,o){
  return !!r&&o.action===r.action&&o.requestId===r.requestId&&r.server===o.server&&
   (r.action==='start'?o.mode===r.run.mode&&o.instanceId===r.run.instanceId:o.runId===r.run.runId);
 }
 function verify(result,body){
  const {profile:p,paradise:v,serverTime:time}=result||{};
  if(!int(time)||!mine(p)||!self(v)||p.revision!==v.revision||p.revision<profile().revision||
     v.version!==1||v.minute!==minute||v.rates?.ordinary!==30||v.rates.envoy!==60||
     ![v.claimed,v.released,v.egg].every(b=>typeof b==='boolean')||
     v.until!==null&&(!int(v.until)||v.until<=time)||!Array.isArray(v.pets)||
     !v.pets.every(s=>s?.id===id&&s.name==='冰冰小不点'&&string(s.instanceId)&&int(s.level)&&s.level>=1&&
      typeof s.busy==='boolean'&&typeof s.exhausted==='boolean'&&
      p.inventory?.spirits?.some(x=>x.instanceId===s.instanceId&&x.id===id&&x.level===s.level))||
     new Set(v.pets.map(s=>s.instanceId)).size!==v.pets.length)throw Error();
  const r=v.last,a=v.active;
  if(r!==null&&(!receipt(r)||r.at>time))throw Error();
  if(a===null?r?.action==='start':!run(a)||r?.action!=='start'||JSON.stringify(a)!==JSON.stringify(r.run)||
     !v.pets.some(s=>s.instanceId===a.instanceId&&s.busy))throw Error();
  if(body&&(typeof result.replayed!=='boolean'||!receipt(result.receipt)||!matches(result.receipt,body)||
     !result.replayed&&JSON.stringify(result.receipt)!==JSON.stringify(r)))throw Error();
  return v;
 }
 async function read(body){
  if(!here()||busy)return;
  busy=true;asking='';if(body)pending=body;
  draw(body?'正在确认修炼记录…':'正在核对仙境记录…');
  let msg='',bad=false;
  try{
   const result=await api.request('/api/spirits/paradise'+(body?'/action':''),{
    ...(body&&{method:'POST',body}),adoptProfile:false,signal:life.signal});
   if(!here())return;
   const s=verify(result,body);
   if(result.profile.revision>profile().revision)host.BoxAPI.adopt(result.profile);
   if(!here())return;
   if(profile().revision!==s.revision)throw Error();
   const chosen=s.active?.instanceId||view?.pets[index]?.instanceId;
   index=Math.max(0,s.pets.findIndex(p=>p.instanceId===chosen));
   offset=result.serverTime-performance.now();view=s;mode=s.active?.mode||'ordinary';
   if(pending){
    if(matches(s.last,pending)){
     const r=s.last,x=r.summer;
     msg=r.action==='start'?'修炼开始。可以先回院子，一分钟后再来收取。':r.action==='cancel'?
      '已经结束修炼，这一轮没有收取奶瓶。':'收好 '+x.amount+' 个奶瓶，'+(x.lit?'点亮第 '+x.stars+' 颗活跃星！':'活跃星 '+x.stars+' / 30。');
    }else{bad=true;msg='记录有变化，请先核对当前状态。';}
    pending=null;
   }
  }catch(e){
   if(!here())return;
   view=null;bad=true;
   if(body&&e.status>=400&&e.status<500&&e.status!==408){pending=null;msg=e.message||'操作未完成，请刷新。';}
   else msg=pending?'回执没有收到，先核对修炼记录。':'暂时无法读取仙境，请重新打开。';
  }finally{busy=false;if(here())draw(msg,bad);}
 }
 function submit(action){
  if(!here()||busy||!view||pending||action==='collect'&&!ready||action!=='collect'&&asking!==action)return;
  if(profile().revision!==view.revision||action==='start'&&mode==='envoy'&&!member())return read();
  const chosen=view.pets[index];
  if(action==='start'?view.active||!chosen||chosen.busy||chosen.exhausted:!view.active)return;
  const requestId=root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  read({action,version:1,requestId,server:target.server,confirmed:true,...action==='start'?
    {mode,instanceId:chosen.instanceId,expectedRevision:view.revision}:{runId:view.active.runId}});
 }
 function button(label,fn,main=false){
  const b=document.createElement('button');b.type='button';b.textContent=label;
  if(main)b.className='main';
  b.onclick=()=>{if(here()&&!busy&&b.isConnected)fn();};
  actions.append(b);
 }
 function choose(id){
  if(!here()||!view||view.active||asking||busy||id==='envoy'&&!member())return;
  mode=id;draw();
 }
 function move(d){
  if(!here()||!view||view.active||asking||busy||view.pets.length<2)return;
  index=(index+d+view.pets.length)%view.pets.length;draw();
 }
 function pass(){
  const remaining=Math.max(0,Math.floor(((view.until||0)-now())/60000));
  $('trialTime').textContent=remaining?'密使体验还剩 '+(remaining<60?remaining+' 分钟':Math.floor(remaining/60)+' 小时'):
   view.until>now()?'密使体验不足一分钟':'密使仙境需至少一分钟体验';
 }
 function tick(){
  if(!here()||!view||busy)return;
  if(!view.active){
   if($('envoy').disabled!==!member()&&!asking||mode==='envoy'&&!member()){
    mode='ordinary';asking='';draw('体验时间已变化，请重新选择。');return;
   }
   pass();return;
  }
  const remaining=Math.max(0,Math.min(minute,view.active.readyAt-now()));
  $('bar').value=minute-remaining;
  $('clock').textContent=remaining?'还需 '+Math.ceil(remaining/1000)+' 秒':'修炼完成，快收取奶瓶吧！';
  if(!remaining&&!ready&&!asking){ready=true;draw();}
 }
 function draw(message='',bad=false){
  actions.replaceChildren();status.textContent=message;status.className=bad?'bad':'';
  const v=view,run=v?.active,pet=v?.pets[index],freeze=!v||!!run||busy||!!asking;
  $('stars').disabled=!v||busy||!!asking;
  $('trial').disabled=freeze||member();$('trial').hidden=member()||!!run;
  for(const choice of Object.keys(rates)){
   $(choice).disabled=freeze||choice==='envoy'&&!member();
   $(choice).setAttribute('aria-pressed',String(mode===choice));
  }
  for(const id of ['prev','next'])$(id).hidden=freeze||v.pets.length<2;
  $('pet').className=pet?'':'idle';
  $('ribbon').textContent=run?titles[run.mode]:'仙境修炼';
  $('name').textContent=pet?pet.name+' · LV'+pet.level+(v.pets.length>1?'　'+(index+1)+' / '+v.pets.length:''):v?'等待冰冰小不点':'吉祥仙境';
  $('bar').value=0;$('clock').textContent='每次修炼一分钟';
  $('last').textContent='';$('trialTime').textContent='';
  if(busy)return;
  if(!v){button(pending?'核对修炼记录':'重新读取',()=>read(),true);return;}
  ready=!!run&&now()>=run.readyAt;
  const last=v.last;
  $('last').textContent=!last?'今天想去哪座仙境？':run?'本轮可收集 '+run.rate+' 个奶瓶':
   last.summer?'上次收取 '+last.summer.amount+' 个奶瓶 · 活跃星 '+last.summer.stars+' / 30':'上一轮已退出，没有发放奶瓶。';
  if(run){$('trialTime').textContent='已选 '+titles[run.mode]+' · 可以离开院子';tick();}
  else pass();
  if(asking){
   const start=asking==='start';
   status.textContent=start?'确认让'+pet.name+'去'+titles[mode]+'修炼一分钟，收集 '+rates[mode]+' 个奶瓶？':'中途退出会放弃本轮奶瓶，确定退出吗？';
   button('再想想',()=>{asking='';draw();});
   button(start?'确认修炼':'确认退出',()=>submit(start?'start':'cancel'),true);return;
  }
  if(run){
   if(!message)status.textContent=ready?'这一轮已经完成。收取后精灵就能继续出战。':'可先回院子，重开后继续查看本轮进度。';
   if(ready)button('收取 '+run.rate+' 个奶瓶',()=>submit('collect'),true);
   else button('退出本轮',()=>{asking='cancel';draw();});
  }else if(!pet||pet.busy||pet.exhausted){
   const bag=!!pet||v.released;
   if(!message)status.textContent=!pet?(v.released?'冰冰小不点在放生箱，请去精灵图鉴找回。':
    v.egg?'冰冰小不点还在孵化箱，取回后就能开始。':'先去自己的精灵小屋，领取并孵化冰冰小不点。'):
    pet.exhausted?'请先让这只精灵恢复体力。':'精灵正在忙，等它空下来再来吧。';
   button(bag?'查看精灵图鉴':v.egg?'去小屋孵化':'去领冰冰小不点',()=>leave(bag?'petBag':'summerPet'),true);
  }else{
   if(!message)status.textContent='选好仙境再开始。修炼满一分钟，回这里收取奶瓶。';
   button('开始修炼',()=>{asking='start';draw();},true);
  }
  button('刷新记录',()=>read());
 }
 $('leave').onclick=()=>leave();
 $('stars').onclick=()=>{if(view&&!busy&&!asking)leave('stars');};
 $('trial').onclick=()=>{if(view&&!busy&&!asking&&!view.active&&!member())leave('trial');};
 for(const id of Object.keys(rates))$(id).onclick=()=>choose(id);
 $('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1);
 root.BoxSceneCounter={close};
 if(!here()){status.textContent='请先回到自己小家的院子。';return;}
 root.addEventListener('keydown',escape);root.addEventListener('pagehide',close,{once:true});
 host.addEventListener('box:logout',close);
 for(const type of ['box:profile','box:scenechanged'])host.addEventListener(type,changed);
 timer=setInterval(tick,250);read();
})(window);
