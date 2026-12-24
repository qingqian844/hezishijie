(function(root){
 'use strict';
 const host=root.parent,api=root.BoxAPI,life=new AbortController();
 const profile=()=>host!==root&&host.BoxAPI?.getProfile?.(),base=profile();
 const target=base&&{account:base.account,scene:base.scene,server:base.server};
 const $=id=>document.getElementById(id),status=$('status'),actions=$('actions');
 const minute=60000,rates={ordinary:30,envoy:60},titles={ordinary:'普通仙境',envoy:'密使仙境'};
 const int=n=>Number.isSafeInteger(n)&&n>=0,string=v=>typeof v==='string'&&!!v;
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
 function leave(destination,eggId){
  if(closed)return;
  const go=destination&&here();
  close();
  if(host!==root)host.postMessage(go?{type:'box-world:journey-go',rule:'paradise',target,destination,...(eggId&&{eggId})}:
    {type:'box-world-close-game'},location.origin);
 }
 function changed(){
  if(!here())return leave();
  if(!busy&&view&&profile().revision!==view.revision)read();
 }
 function escape(e){
  if(e.key!=='Escape'||e.repeat||e.isComposing)return;
  e.preventDefault();
  if(asking){asking='';draw();}else if((board||combat)&&!busy&&view){board=false;combat=false;draw();}else leave();
 }
 const dayAt=t=>Math.floor((t+28800000)/86400000);
 const eligible=id=>id==='fireflyTorch'||id==='frostDrop';
 const petName=id=>id==='fireflyTorch'?'萤火虫手电':'冰冰小不点';
 const score=r=>int(r?.place)&&r.place>0&&int(r.amount)&&r.amount>0;
 function award(r){
  return r?.action==='prize'&&r.version===1&&key(r.requestId)&&int(r.at)&&int(r.server)&&r.server>0&&
   int(r.day)&&dayAt(r.at)===r.day+1&&int(r.expectedRevision)&&r.id==='fireflyTorch'&&key(r.eggId)&&score(r)&&r.place<=10;
 }
 function ranking(x,day){
  if(x?.day!==day||!Array.isArray(x.rows)||x.rows.length>10||x.mine!==null&&!score(x.mine))return false;
  if(!x.rows.every((r,i)=>score(r)&&r.place===i+1&&(!i||x.rows[i-1].amount>=r.amount)&&
     typeof r.mine==='boolean'&&(r.name===null&&!r.mine||string(r.name))&&
     r.mine===(x.mine?.place===i+1)&&(!r.mine||r.amount===x.mine.amount)))return false;
  if(!x.mine)return true;
  return x.mine.place<=10?x.rows.length>=x.mine.place:x.rows.length===10&&x.mine.amount<=x.rows[9].amount;
 }
 function ledger(b,time){
  const today=dayAt(time),y=today-1;
  return b?.id==='fireflyTorch'&&ranking(b.today,today)&&ranking(b.yesterday,y)&&
   (b.last===null||award(b.last)&&b.last.at<=time)&&(b.eggId===null||key(b.eggId))&&
   typeof b.space==='boolean'&&b.ready===(b.space&&b.last?.day!==y&&!!b.yesterday.mine&&b.yesterday.mine.place<=10);
 }
 function dayName(day){
  const date=new Date(day*86400000);
  return (date.getUTCMonth()+1)+' 月 '+date.getUTCDate()+' 日';
 }
 let board=false,combat=false,tab='today';
 const combatNames={mirror:'打怪精灵',course:'试炼场',mino:'营救米诺',friendship:'好友切磋'};
 function validBattles(v,time){
  const b=v?.battles;
  if(b?.version!==1||b.day!==dayAt(time)||!b.tally||typeof b.tally!=='object'||Array.isArray(b.tally))return false;
  let total=0;
  for(const [kind,r] of Object.entries(b.tally)){
   if(!Object.hasOwn(combatNames,kind)||!int(r?.wins)||!r.wins||!int(r.amount)||r.amount<r.wins)return false;
   total+=r.amount;
  }
  if(!int(total)||total>(v.board.today.mine?.amount??0))return false;
  const r=b.last;
  if(!total)return r===null;
  return key(r?.fightId)&&int(r.at)&&r.at<=time&&dayAt(r.at)===b.day&&typeof r.battle==='string'&&
   Object.hasOwn(b.tally,r.battle)&&int(r.level)&&r.level>0&&int(r.opponent)&&r.opponent>0&&
   r.amount===Math.max(1,2+r.opponent-r.level)&&r.amount<=b.tally[r.battle].amount;
 }
 function showBattles(v,message){
  const t=v?.battles.tally,r=v?.battles.last,rows=$('duelRoutes');
  const mine=v?.board.today.mine,all=mine?.amount??0,won=t?Object.values(t).reduce((n,item)=>n+item.amount,0):0;
  $('duelTotal').textContent=v?String(all):'—';
  $('duelSplit').textContent=v?'战斗 '+won+' 个　·　仙境 '+(all-won)+' 个':'正在核对';
  $('duelRank').textContent=!v?'':mine?'今日奶瓶榜　第 '+mine.place+' 名':'今天还没有排名';
  $('duelLast').textContent=r?'上次'+combatNames[r.battle]+'　奶瓶 +'+r.amount+'\n我方 '+r.level+' 级　对手 '+r.opponent+' 级':
   '胜利后，在这里查看\n今天最近一场的奶瓶记录。';
  rows.replaceChildren();
  for(const [kind,name] of Object.entries(combatNames)){
   const b=document.createElement('button'),a=document.createElement('strong'),hint=document.createElement('small');
   b.type='button';b.dataset.kind=kind;b.disabled=!v||busy;b.setAttribute('aria-label',name);
   a.textContent=name;const x=t?.[kind];
   hint.textContent=x?x.wins+' 胜 · '+x.amount+' 个':'前往 ›';
   b.append(a,hint);
   b.onclick=()=>{if(combat&&view&&here()&&!busy&&!pending&&b.isConnected)leave(kind);};rows.append(b);
  }
  if(busy)return;
  if(!v)return button('重新读取',()=>read(),true);
  if(!message)status.textContent=v.active||v.retreat?'修炼中的精灵暂时不能参战。可以先去接回，或换一只出战。':
   '精灵战斗和仙境修炼一起算入奶瓶榜。每天前十名可在次日领蛋。';
  button('刷新记录',()=>read());
  button('查看奶瓶榜',()=>{combat=false;board=true;tab='today';read();},true);
 }
 $('combat').onclick=()=>{
  if(!here()||!view||busy||pending||asking)return;
  combat=!combat;board=false;
  if(combat)read();else draw();
 };
 function showRanks(v,message){
  const b=v?.board,list=$('ranks'),x=b?.[tab],y=tab==='yesterday';
  list.replaceChildren();
  for(const name of ['today','yesterday']){
   $(name).setAttribute('aria-pressed',String(tab===name));
   $(name).disabled=!v||busy||!!asking;
  }
  $('myPlace').textContent=x?dayName(x.day)+'　'+(x.mine?'我排第 '+x.mine.place+' 名 · '+x.mine.amount+' 个':'我还没有成绩'):'正在核对成绩';
  $('result').textContent='';
  if(!v){
   if(!busy)button(pending?'核对领奖记录':'重新读取',()=>read(),true);
   return;
  }
  for(const row of x.rows){
   const li=document.createElement('li');
   li.className=row.mine?'me':'';
   for(const text of [row.place+'',row.name===null?'已隐藏':row.name+(row.mine?'（我）':''),row.amount+' 个']){
    const span=document.createElement('span');span.textContent=text;li.append(span);
   }
   list.append(li);
  }
  if(!x.rows.length){
   const empty=document.createElement('li');empty.className='empty';
   empty.textContent=y?'昨天还没有人收取奶瓶':'收取奶瓶，就能参加今天的比拼。';list.append(empty);
  }
  if(busy)return;
  const taken=b.last?.day===b.yesterday.day,win=b.yesterday.mine?.place<=10;
  $('result').textContent=taken?'昨天第 '+b.last.place+' 名 · 已领蛋':win?
   '昨天第 '+b.yesterday.mine.place+' 名 · '+(b.space?'可领奖':'请整理仓库'):
   y?'昨天未进入前十名':x.mine?'今天已收 '+x.mine.amount+' 个奶瓶':'今天还没收取奶瓶';
  if(asking==='prize'){
   status.textContent='昨天收取 '+x.mine.amount+' 个奶瓶，排名第 '+x.mine.place+'。确认把萤火虫手电的蛋放进孵化箱吗？';
   button('再想想',()=>{asking='';draw();});
   button('确认领蛋',()=>submit('prize'),true);return;
  }
  if(!message)status.textContent=y?(taken?'昨天的奖励已经收好啦。':win?(b.space?'可在今天结束前领取。':'仓库满了，请先腾出一个位置。'):
   '昨天未进入前十名，今天继续加油！'):b.ready?'昨天进入了前十名，点昨日榜领蛋吧！':'点击刷新榜单，查看最新的奶瓶成绩。';
  if(b.ready){
   if(y)button('领取精灵蛋',()=>{asking='prize';draw();},true);
   else button('去昨日榜领奖',()=>{tab='yesterday';draw();},true);
  }
  if(b.eggId)button('去孵化箱',()=>leave('fireflyEgg',b.eggId),!b.ready);
  else if(b.last||win&&!b.space)button('查看精灵图鉴',()=>leave('fireflyAlbum'),!b.ready);
  button('刷新榜单',()=>read());
 }
 for(const name of ['today','yesterday'])$(name).onclick=()=>{
  if(board&&here()&&view&&!busy&&!asking){tab=name;draw();}
 };
 $('ranking').onclick=()=>{
  if(!here()||!view||busy||asking)return;
  combat=false;board=!board;
  if(board){tab=view.board.ready?'yesterday':'today';read();}else draw();
 };
 function run(r){
  return key(r?.runId)&&string(r.instanceId)&&eligible(r.id)&&int(r.startedAt)&&int(r.readyAt)&&
   r.readyAt-r.startedAt===minute&&string(r.mode)&&Object.hasOwn(rates,r.mode)&&r.rate===rates[r.mode];
 }
 function receipt(r){
  if(r?.action==='prize')return award(r);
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
   (o.action==='prize'?o.day===r.day&&o.expectedRevision===r.expectedRevision:
    r.action==='start'?o.mode===r.run.mode&&o.instanceId===r.run.instanceId:o.runId===r.run.runId);
 }
 function verify(result,body){
  const {profile:p,paradise:v,serverTime:time}=result||{};
  if(!int(time)||!mine(p)||!self(v)||!ledger(v.board,time)||!validBattles(v,time)||p.revision!==v.revision||p.revision<profile().revision||
     v.version!==1||v.minute!==minute||v.rates?.ordinary!==30||v.rates.envoy!==60||
     ![v.claimed,v.released,v.egg].every(b=>typeof b==='boolean')||
     v.until!==null&&(!int(v.until)||v.until<=time)||!Array.isArray(v.pets)||
     !v.pets.every(s=>eligible(s?.id)&&s.name===petName(s.id)&&string(s.instanceId)&&int(s.level)&&s.level>=1&&
      typeof s.busy==='boolean'&&typeof s.exhausted==='boolean'&&
      p.inventory?.spirits?.some(x=>x.instanceId===s.instanceId&&x.id===s.id&&x.level===s.level))||
     new Set(v.pets.map(s=>s.instanceId)).size!==v.pets.length)throw Error();
  const r=v.last,a=v.active;
  if(r!==null&&(r.action==='prize'||!receipt(r)||r.at>time))throw Error();
  if(body?.action==='prize'&&!result.replayed&&
     (!v.board.last||v.board.eggId!==v.board.last.eggId||v.revision<=body.expectedRevision))throw Error();
  if(a===null?r?.action==='start':!run(a)||r?.action!=='start'||JSON.stringify(a)!==JSON.stringify(r.run)||
     !v.pets.some(s=>s.instanceId===a.instanceId&&s.id===a.id&&s.busy))throw Error();
  const last=body?.action==='prize'?v.board.last:r;
  if(body&&(typeof result.replayed!=='boolean'||!receipt(result.receipt)||!matches(result.receipt,body)||
     !result.replayed&&JSON.stringify(result.receipt)!==JSON.stringify(last)))throw Error();
  return v;
 }
 async function read(body){
  if(!here()||busy)return;
  busy=true;asking='';if(body)pending=body;
  draw(board?(body?'正在领取精灵蛋…':'正在核对奶瓶榜…'):body?'正在确认修炼记录…':'正在核对仙境记录…');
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
    if(pending.action==='prize'){
     if(matches(s.board.last,pending)){
      msg='已领取萤火虫手电的蛋！'+(s.board.eggId===s.board.last.eggId?'去孵化箱看看吧。':'');
      tab='yesterday';
     }else{bad=true;msg='领奖记录有变化，请查看昨日榜。';}
    }else if(matches(s.last,pending)){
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
   else msg=pending?(board?'回执没有收到，先核对领奖记录。':'回执没有收到，先核对修炼记录。'):'暂时无法读取仙境，请重新打开。';
  }finally{busy=false;if(here())draw(msg,bad);}
 }
 function submit(action){
  if(!here()||busy||!view||pending||action==='collect'&&!ready||action!=='collect'&&asking!==action)return;
  if(profile().revision!==view.revision||action==='start'&&mode==='envoy'&&!member())return read();
  if(combat||board!==(action==='prize'))return;
  const chosen=view.pets[index];
  if(board&&(!view.board.ready||tab!=='yesterday'||dayAt(now())!==view.board.today.day))return read();
  if(!board&&(action==='start'?view.active||!chosen||chosen.busy||chosen.exhausted:!view.active))return;
  const requestId=root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  read({action,version:1,requestId,server:target.server,confirmed:true,...action==='start'?
    {mode,instanceId:chosen.instanceId,expectedRevision:view.revision}:board?
    {day:view.board.yesterday.day,expectedRevision:view.revision}:{runId:view.active.runId}});
 }
 function button(label,fn,main=false){
  const b=document.createElement('button');b.type='button';b.textContent=label;
  if(main)b.className='main';
  b.onclick=()=>{if(here()&&!busy&&b.isConnected)fn();};
  actions.append(b);
 }
 function choose(id){
  if(board||combat||!here()||!view||view.active||asking||busy||id==='envoy'&&!member())return;
  mode=id;draw();
 }
 function move(d){
  if(board||combat||!here()||!view||view.active||asking||busy||view.pets.length<2)return;
  index=(index+d+view.pets.length)%view.pets.length;draw();
 }
 function pass(){
  const remaining=Math.max(0,Math.floor(((view.until||0)-now())/60000));
  $('trialTime').textContent=remaining?'密使体验还剩 '+(remaining<60?remaining+' 分钟':Math.floor(remaining/60)+' 小时'):
   view.until>now()?'密使体验不足一分钟':'密使仙境需至少一分钟体验';
 }
 function tick(){
  if(!here()||!view||busy)return;
  if(board||combat){
   if(dayAt(now())!==view.board.today.day)read();
   return;
  }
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
  $('ladder').hidden=$('rankNote').hidden=!board;
  $('practice').hidden=$('practiceNote').hidden=board||combat;
  $('fightPage').hidden=$('duelNote').hidden=!combat;
  $('combat').disabled=busy||!!asking||!v;
  $('combat').textContent=combat?'返回修炼':'战斗收集';
  $('combat').setAttribute('aria-pressed',String(combat));
  $('ranking').disabled=busy||!!asking||!v;
  $('ranking').textContent=board?'返回修炼':'奶瓶榜';
  if(combat)return showBattles(v,message);
  if(board)return showRanks(v,message);
  $('trial').disabled=freeze||member();$('trial').hidden=member()||!!run;
  for(const choice of Object.keys(rates)){
   $(choice).disabled=freeze||choice==='envoy'&&!member();
   $(choice).setAttribute('aria-pressed',String(mode===choice));
  }
  for(const id of ['prev','next'])$(id).hidden=freeze||v.pets.length<2;
  $('pet').className=pet?'':'idle';
  $('pet').src='../../UI/companions/classic/'+(pet?.id||'frostDrop')+'.svg';
  $('pet').alt=pet?.name||'冰冰小不点';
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
  if(v.retreat){
   $('last').textContent='精灵正在小屋吸收灵气';
   status.textContent='先去精灵小屋的吉祥仙境接回精灵，才能开始新一轮。';
   button('回小屋查看',()=>leave('retreat'),true);button('刷新记录',()=>read());return;
  }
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
   const fly=pet?.id==='fireflyTorch',egg=!pet&&v.board.eggId;
   if(egg){
    status.textContent='萤火虫手电还在孵化箱，取回后就能开始。';
    button('去孵化箱',()=>leave('fireflyEgg',egg),true);button('刷新记录',()=>read());return;
   }
   if(!message)status.textContent=!pet?(v.released?'冰冰小不点在放生箱，请去精灵图鉴找回。':
    v.egg?'冰冰小不点还在孵化箱，取回后就能开始。':'先去自己的精灵小屋，领取并孵化冰冰小不点。'):
    pet.exhausted?'请先让这只精灵恢复体力。':'精灵正在忙，等它空下来再来吧。';
   button(bag?'查看精灵图鉴':v.egg?'去小屋孵化':'去领冰冰小不点',()=>leave(fly?'fireflyAlbum':bag?'petBag':'summerPet'),true);
  }else{
   if(!message)status.textContent='选好仙境再开始。修炼满一分钟，回这里收取奶瓶。';
   button('开始修炼',()=>{asking='start';draw();},true);
  }
  button('刷新记录',()=>read());
 }
 $('leave').onclick=()=>leave();
 $('stars').onclick=()=>{if(view&&!busy&&!asking)leave('stars');};
 $('trial').onclick=()=>{if(!board&&!combat&&view&&!busy&&!asking&&!view.active&&!member())leave('trial');};
 for(const id of Object.keys(rates))$(id).onclick=()=>choose(id);
 $('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1);
 root.BoxSceneCounter={close};
 if(!here()){status.textContent='请先回到自己小家的院子。';return;}
 root.addEventListener('keydown',escape);root.addEventListener('pagehide',close,{once:true});
 host.addEventListener('box:logout',close);
 for(const type of ['box:profile','box:scenechanged'])host.addEventListener(type,changed);
 timer=setInterval(tick,250);read();
})(window);
