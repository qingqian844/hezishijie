(function(root){
 'use strict';
 const host=root.parent,api=root.BoxAPI,life=new AbortController();
 const $=id=>document.getElementById(id);
 const profile=()=>host!==root&&host.BoxAPI?.getProfile?.(),base=profile();
 const target=base&&{account:base.account,scene:base.scene,server:base.server};
 const count=n=>Number.isSafeInteger(n)&&n>=0,string=s=>typeof s==='string'&&!!s;
 const key=s=>string(s)&&/^[\w-]{12,80}$/.test(s);
 const same=v=>target&&v?.account===target.account&&v.server===target.server&&
  v.scene===target.scene&&v.scene==='spiritRoom'&&count(v.revision);
 const mine=p=>same(p)&&p.visitOwner===p.account&&!p.visitTeamId;
 const here=()=>!closed&&mine(profile())&&host.BoxScenes?.current==='spiritRoom';
 const duration=600000,titles={ordinary:'普通仙境',envoy:'密使仙境'};
 const bottles=id=>id==='frostDrop'||id==='fireflyTorch';
 const amount=(id,mode)=>bottles(id)?(mode==='ordinary'?300:600):0;
 const classics=['teddyBear','luckyCat','iceCone','iceBeard','moneyCat','frostDrop','fireflyTorch','bookworm'];
 const forms={sprout:['evolution/canopy','evolution/lotus'],
  seedBaby:['evolution/bloom','evolution/orchid'],numbMonkey:['episode1/cool-monkey','evolution/meteor'],
  dropBaby:['evolution/tide','evolution/aurora'],thunderMice:['evolution/bolt','evolution/storm']};
 const species=id=>typeof id==='string'&&(classics.includes(id)||Object.hasOwn(forms,id));
 function art(p){
  if(classics.includes(p.id))return '../../UI/companions/classic/'+p.id+'.svg';
  if(p.evolution===1)return '../../UI/companions/'+forms[p.id][p.appearance-1]+'.svg';
  if(p.id==='sprout')return '../../UI/companions/evolution/sprout.svg';
  return '../../map/spirit/'+p.id+'.png';
 }
 let closed=false,busy=false,timer,view,pending,ready=false,mode='ordinary',index=0,selectedId='',asking='',offset=0;
 const now=()=>performance.now()+offset;
 const member=()=>!!view?.until&&view.until>=now()+duration;
 const chosen=()=>view?.pets[index];
 function close(){
  if(closed)return;
  closed=true;life.abort();clearInterval(timer);pending=view=null;
  root.removeEventListener('keydown',escape);
  host.removeEventListener('box:logout',close);
  for(const event of ['box:profile','box:scenechanged'])host.removeEventListener(event,changed);
 }
 function leave(destination){
  if(closed)return;
  const go=destination&&here()&&view&&!busy&&!pending,eggId=view?.eggId;
  close();
  if(host!==root)host.postMessage(go?{type:'box-world:journey-go',rule:'retreat',target,destination,
    ...destination==='egg'&&{eggId}}:{type:'box-world-close-game'},location.origin);
 }
 function changed(){
  if(!here())return leave();
  if(!busy&&!pending&&view&&profile().revision!==view.revision)read();
 }
 function escape(e){
  if(e.key!=='Escape'||e.isComposing||e.repeat)return;
  e.preventDefault();
  if(asking){asking='';render();}else leave();
 }
 function validRun(r){
  return key(r?.runId)&&string(r.instanceId)&&species(r.id)&&string(r.name)&&count(r.xpBefore)&&
   count(r.levelBefore)&&r.levelBefore>0&&count(r.startedAt)&&count(r.readyAt)&&r.readyAt-r.startedAt===duration&&
   typeof r.mode==='string'&&Object.hasOwn(titles,r.mode)&&r.bottles===amount(r.id,r.mode);
 }
 function validReceipt(r){
  if(!key(r?.requestId)||!count(r.at)||!count(r.server)||r.server<1||r.version!==1)return false;
  if(r.action==='draw')return count(r.draws)&&r.draws>0&&count(r.balance)&&r.cost===100&&
   (r.won===true&&r.id==='fireflyTorch'&&key(r.eggId)||r.won===false&&r.id===undefined&&r.eggId===undefined);
  const run=r.run;
  if(!validRun(run))return false;
  if(r.action==='enter')return r.at===run.startedAt&&!r.summer;
  if(r.action==='cancel')return r.at>=run.startedAt&&r.at<run.readyAt&&!r.summer;
  return r.action==='take'&&r.at>=run.readyAt&&r.earned===100&&count(r.balance)&&r.balance>=100&&
   r.xp===40&&count(r.levels)&&r.levelAfter===run.levelBefore+r.levels&&
   (run.bottles?r.summer?.amount===run.bottles&&r.summer.kind==='bottles'&&
    r.summer.source==='paradise:'+run.runId&&r.summer.day===Math.floor((r.at+28800000)/86400000):!r.summer);
 }
 function matches(receipt,body){
  if(!validReceipt(receipt)||receipt.action!==body.action||receipt.requestId!==body.requestId||receipt.server!==body.server)return false;
  if(body.action==='draw')return body.expectedDraws+1===receipt.draws&&body.expectedAura-100===receipt.balance;
  if(body.action==='enter')return receipt.run.mode===body.mode&&receipt.run.instanceId===body.instanceId;
  return receipt.run.runId===body.runId;
 }
 function sameRun(a,b){
  return ['runId','instanceId','id','name','xpBefore','levelBefore','mode','bottles','startedAt','readyAt']
   .every(k=>a[k]===b[k]);
 }
 function sameReceipt(a,b){
  return ['requestId','action','at','server','balance','draws','won','eggId','levelAfter','levels']
   .every(k=>a[k]===b[k])&&(a.action==='draw'||sameRun(a.run,b.run));
 }
 function verify(data,body){
  const {retreat:v,profile:p,serverTime:time}=data||{};
  if(!same(v)||!mine(p)||p.revision!==v.revision||p.revision<profile().revision||!count(time)||
    v.version!==1||v.duration!==duration||v.xp!==40||v.aura!==100||v.cost!==100||v.chances!==4||
    v.rates?.ordinary!==30||v.rates.envoy!==60||!count(v.balance)||!count(v.draws)||
    v.until!==null&&(!count(v.until)||v.until<=time)||typeof v.space!=='boolean'||typeof v.short!=='boolean'||
    !Array.isArray(v.pets)||v.pets.length>5||new Set(v.pets.map(p=>p?.instanceId)).size!==v.pets.length||
    !v.pets.every(s=>species(s?.id)&&string(s.instanceId)&&string(s.name)&&count(s.level)&&s.level>=1&&
     count(s.xp)&&[0,1].includes(s.evolution)&&[1,2].includes(s.appearance)&&s.bottles===bottles(s.id)&&
     typeof s.busy==='boolean'&&typeof s.exhausted==='boolean'))throw Error();
  const run=v.active,last=v.last,draw=v.lastDraw,prize=v.prize;
  if(last!==null&&(!validReceipt(last)||last.at>time||last.action==='draw')||
     (run===null?last?.action==='enter':v.short||!validRun(run)||run.startedAt>time||
      last?.action!=='enter'||!sameRun(last.run,run)||!v.pets.some(p=>p.instanceId===run.instanceId&&
       p.id===run.id&&p.xp===run.xpBefore&&p.level===run.levelBefore&&p.busy))||
     (draw===null?v.draws!==0:draw.action!=='draw'||!validReceipt(draw)||draw.at>time||draw.draws!==v.draws)||
     (prize===null?v.eggId!==null:!validReceipt(prize)||prize.action!=='draw'||!prize.won||
      prize.eggId!==v.eggId||prize.draws>v.draws||prize.at>time||
      prize.draws===v.draws&&!sameReceipt(prize,draw)))throw Error();
  if(body){
   const r=data.receipt;
   if(!matches(r,body)||r.at>time||typeof data.replayed!=='boolean')throw Error();
   const current=r.action==='draw'?draw:last;
   if(current?.requestId===body.requestId){
    if(!sameReceipt(r,current))throw Error();
   }else if(!data.replayed||!current||current.at<r.at||r.action==='draw'&&current.draws<=r.draws)throw Error();
   if(!data.replayed){
    if(r.balance!==undefined&&v.balance!==r.balance||
       r.action==='draw'&&(current.won!==r.won||r.won&&v.eggId!==r.eggId)||
       r.action==='take'&&!v.pets.some(s=>s.instanceId===r.run.instanceId&&s.xp===r.run.xpBefore+40&&
        s.level===r.levelAfter&&!s.busy))throw Error();
   }
  }
  return v;
 }
 function proof(r){
  if(r.action==='enter')return '修炼开始，离开小屋也会继续。十分钟后再来接回精灵。';
  if(r.action==='cancel')return '精灵已回到背包，这一轮没有领取奖励。';
  if(r.action==='draw'){
   if(!r.won)return '这次没有抽中。继续修炼可以再得灵气。';
   return r.eggId===view?.eggId?'抽到萤火虫手电蛋！去孵化箱看看吧。':'上次抽到了萤火虫手电蛋，已从孵化箱取出。';
  }
  return r.run.name+'已回背包，经验 +40，灵气 +100'+(r.summer?'，奶瓶 +'+r.summer.amount:'')+'。';
 }
 async function read(body=null){
  if(!here()||busy||pending&&pending!==body)return;
  busy=true;asking='';if(body)pending=body;
  render(body?'正在确认操作…':'正在读取仙境记录…');
  let message='';
  try{
   const data=await api.request('/api/spirits/retreat'+(body?'/action':''),{
    ...(body&&{method:'POST',body}),adoptProfile:false,signal:life.signal});
   if(!here())return;
   const verified=verify(data,body);
   const selected=verified.active?.instanceId||selectedId;
   if(data.profile.revision>profile().revision)host.BoxAPI.adopt(data.profile);
   if(!here())return;
   if(profile().revision!==verified.revision)throw Error();
   view=verified;offset=data.serverTime-performance.now();
   index=Math.max(0,view.pets.findIndex(p=>p.instanceId===selected));
   selectedId=chosen()?.instanceId||'';
   mode=view.active?.mode||(mode==='envoy'&&member()?'envoy':'ordinary');
   if(body){
    const current=body.action==='draw'?view.lastDraw:view.last;
    message=current?.requestId===body.requestId?proof(data.receipt):'已查到原记录，当前进度已更新。';
   }
   pending=null;
  }catch(e){
   if(!here())return;
   view=null;
   if(body&&e.status>=400&&e.status<500&&e.status!==408){pending=null;message=e.message||'操作未完成，请刷新。';}
   else message=pending?'回执尚未核实，请重试原操作。':'未能核实仙境记录，请重新读取。';
  }finally{busy=false;if(here())render(message);}
 }

 const names={enter:'开始吸收',take:'接回精灵',cancel:'中途退出',draw:'灵气大抽奖'};
 function submit(action){
  if(!view||!here()||busy||pending||action!=='take'&&asking!==action)return;
  if(view.revision!==profile().revision)return read();
  const {server,version,revision:expectedRevision,balance,draws,active}=view,pet=chosen();
  if(action==='enter'&&(active||view.short||!pet||pet.busy||pet.exhausted||mode==='envoy'&&!member()))return read();
  if(action==='draw'&&(balance<100||!view.space))return;
  if(action==='take'&&(!ready||!active)||action==='cancel'&&(!active||ready))return;
  if(!root.crypto?.randomUUID){render('暂时无法生成确认单，请重新打开小屋。');return;}
  read({action,server,version,requestId:root.crypto.randomUUID(),confirmed:true,
   ...action==='enter'?{instanceId:pet.instanceId,mode,expectedRevision}:
    action==='draw'?{expectedRevision,cost:100,expectedAura:balance,expectedDraws:draws}:{runId:active.runId}});
 }
 function button(label,fn,primary=false){
  const b=document.createElement('button');
  b.type='button';b.textContent=label;if(primary)b.className='primary';
  b.addEventListener('click',fn);$('actions').append(b);
 }
 function ask(action){
  if(!view||busy||asking||pending||!here())return;
  asking=action;render();
 }
 function choose(delta){
  if(!view||busy||asking||pending||view.active||!here()||view.pets.length<2)return;
  index=(index+delta+view.pets.length)%view.pets.length;
  selectedId=chosen().instanceId;render();
 }
 function showTime(){
  const remaining=Math.min(duration,Math.max(0,view.active.readyAt-now()));
  const seconds=Math.ceil(remaining/1000);
  $('progress').value=duration-remaining;
  $('remaining').textContent=seconds?'还需 '+Math.floor(seconds/60)+' 分 '+String(seconds%60).padStart(2,'0')+' 秒':'吸收完毕，点精灵接回';
 }
 function tick(){
  if(!view||busy||pending||!here())return;
  if(view.active){
   if(!ready&&now()>=view.active.readyAt){
    if(asking==='cancel')asking='';
    render();return;
   }
   showTime();
  }else if(mode==='envoy'&&!member()||!asking&&$('envoy').disabled===member()&&!view.short){
   mode='ordinary';asking='';render('密使体验时间已变化，请重新选择。');
  }
 }
 function render(message=''){
  const v=view,run=v?.active,pet=chosen(),freeze=busy||!v||!!asking||!!pending;
  const locked=freeze||!!run||v?.short;
  $('actions').replaceChildren();
  $('hint').textContent=message;
  $('bag').disabled=$('yard').disabled=freeze;
  $('prev').hidden=$('next').hidden=!!run||!v||v.pets.length<2;
  $('prev').disabled=$('next').disabled=!!locked;
  $('ordinary').disabled=!!locked;$('envoy').disabled=!!locked||!member();
  for(const key of Object.keys(titles))$(key).setAttribute('aria-pressed',String(mode===key));
  $('regularSpace').textContent=run?.mode==='ordinary'?'修炼中':run||v?.short?'暂不可用':'空位 × 1';
  $('premiumSpace').textContent=run?.mode==='envoy'?'修炼中':run||v?.short?'暂不可用':'空位 × 1';
  $('trial').disabled=!!locked||member();
  $('trial').textContent=member()?'已获密使体验':'去领密使体验';
  $('pass').textContent=run?'可以先离开小屋':member()?'密使体验可用':'密使需至少十分钟体验';
  $('balance').textContent='灵气 '+(v?.balance??'—');
  $('draw').disabled=freeze||!v.space||v.balance<100;
  $('lottery').textContent=v&&!v.space?'请先留出一个蛋位':'本地中奖率 25%';
  $('stage').textContent=run?titles[mode]:'云上莲台';
  $('name').textContent=pet?pet.name+' · Lv'+pet.level+(pet.busy&&!run?' · 忙碌':pet.exhausted?' · 体力不足':''):
    v?'精灵背包里还没有精灵':'吉祥仙境';
  $('pet').hidden=!pet;
  if(pet){
   const path=art(pet);if($('pet').getAttribute('src')!==path)$('pet').src=path;
   $('pet').alt=pet.name;
  }
  const n=pet?amount(pet.id,mode):0;
  $('earn').textContent=pet?(run?'本轮可得':'下轮可得')+'　经验 +40　灵气 +100'+(n?'　奶瓶 +'+n:''):'把有体力的空闲精灵带到精灵背包，选一间小屋修炼。';
  ready=!!run&&now()>=run.readyAt;
  $('takePet').disabled=freeze||!ready;
  $('takePet').parentElement.className='view'+(ready?' receiving':run?' absorbing':'');
  if(run)showTime();
  else{
   $('progress').value=0;
   $('remaining').textContent=pet?'吸收灵气需要 10 分钟':'从仓库带上一只精灵吧';
  }
  if(busy)return;
  if(!v){
   if(pending)button('重试原操作',()=>read(pending),true);
   else button('重新读取',()=>read(),true);
   return;
  }
  if(asking){
   $('hint').textContent=asking==='draw'?'消耗 100 灵气抽一次？本地中奖率 25%，未中也会消耗灵气。':
    asking==='cancel'?'确定中途退出？本轮不会获得经验、灵气或奶瓶。':
     '让'+pet.name+'进入'+titles[mode]+'？十分钟后在这里点精灵接回，修炼期间不能出战。';
   button('再想想',()=>{asking='';render();});
   button(asking==='draw'?'确认抽奖':asking==='cancel'?'确认退出':'确认进入',()=>submit(asking),true);return;
  }
  if(v.eggId)button('去孵化箱',()=>leave('egg'));
  if(v.short){
   if(!message)$('hint').textContent='一只精灵正在院子修炼。先去院子接它回来吧。';
   button('回院子查看',()=>leave('yard'),true);
  }else if(run){
   if(!message)$('hint').textContent=ready?'灵气吸收完毕，快接精灵回来！':'精灵正在吸收灵气。可以先离开，回小屋时再来接它。';
   if(ready)button(names.take,()=>submit('take'),true);
   else button(names.cancel,()=>ask('cancel'));
  }else if(!pet||pet.busy||pet.exhausted){
   if(!message)$('hint').textContent=pet?'换一只有体力的空闲精灵吧。':'从精灵仓库带上一只精灵，也可以先去背包领取初始精灵。';
   button('去精灵仓库',()=>leave('storage'),true);
  }else{
   const last=!v.lastDraw||v.last?.at>v.lastDraw.at?v.last:v.lastDraw;
   if(!message)$('hint').textContent=last?proof(last):'选好精灵和小屋就能开始，每次只能派一只精灵。';
   button(names.enter,()=>ask('enter'),true);
  }
  button('刷新记录',()=>read());
 }
 for(const key of Object.keys(titles))$(key).onclick=()=>{
  if(here()&&view&&!busy&&!asking&&!view.active&&!view.short&&(key==='ordinary'||member())){
   mode=key;render();
  }
 };
 $('takePet').onclick=()=>{if(!asking)submit('take');};
 $('prev').onclick=()=>choose(-1);$('next').onclick=()=>choose(1);
 $('draw').onclick=()=>ask('draw');
 for(const id of ['bag','yard','trial'])$(id).onclick=()=>leave(id);
 $('leave').onclick=()=>leave();
 root.addEventListener('pagehide',close,{once:true});
 if(!here()){$('hint').textContent='请回自己的精灵小屋打开吉祥仙境。';return;}
 root.addEventListener('keydown',escape);
 host.addEventListener('box:logout',close);
 for(const event of ['box:profile','box:scenechanged'])host.addEventListener(event,changed);
 timer=setInterval(tick,300);
 read();
})(window);
