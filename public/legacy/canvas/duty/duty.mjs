import {boardFor as here,shiftMs,requestMs} from './stops.mjs?v=video-583';

const host=window.parent,net=host.BoxOnline,get=()=>host.BoxAPI?.getProfile?.();
const start=get(),target=start&&{account:start.account,scene:start.scene,server:start.server};
const traffic=target?.scene==='1'||location.hash==='#traffic',mode=traffic?'traffic':'duty';
const place=here(start?.scene,traffic);
const $=id=>document.getElementById(id),items=place?.items||[],field=id=>items.find(x=>x[0]===id);
let stopped=false,channel='',state=null,selected='',busy=false,deadline=0,wait=0,clock;
const same=v=>!!v&&!!target&&v.account===target.account&&v.server===target.server&&v.scene===target.scene;
const present=()=>!stopped&&same(get())&&host.BoxScenes?.current===target.scene;
const joined=()=>present()&&net?.ready&&net.room?.scene===target.scene&&net.room?.server===target.server;
const serial=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),v=>v.toString(16).padStart(2,'0')).join('');
function note(text,error=false){$('hint').textContent=text;$('hint').className=error?'error':'';}
function button(id,label,run,design=''){
  const el=document.createElement('button');
  el.type='button';el.className=design;el.textContent=label;
  el.onclick=()=>{
    if(!el.isConnected||stopped||el.disabled||busy&&!['nav','tools'].includes(id))return;
    run();
  };
  $(id).append(el);return el;
}
function stop(){
  if(stopped)return;
  const leave=joined();stopped=true;
  clearInterval(clock);clearTimeout(wait);
  for(const [type,handler] of listeners)host.removeEventListener(type,handler);
  removeEventListener('keydown',keyboard);
  if(leave&&channel)net[mode]({op:'leave',channel});
}
function go(destination){
  if(stopped||destination&&!joined())return;
  stop();if(host===window)return;
  host.postMessage(destination?{type:'box-world:journey-go',rule:mode,destination,target}:{type:'box-world-close-game'},location.origin);
}
function failure(message){
  busy=false;state=null;clearTimeout(wait);clearInterval(clock);
  for(const id of ['nav','operations','choices','tools'])$(id).replaceChildren();
  $('worker').textContent='尚未连接';$('clock').textContent='—';
  $('request').textContent='轮值板';$('help').textContent='请先确认场景连接。';
  note(message,true);button('nav','关闭轮值板',()=>go(),'quiet');
  if(net&&place)button('nav','重读轮值板',watch);
}
function visibility(){
  if(!present())return go();
  if(!joined()){failure('连接中断，重连后请重新接班。');return;}
  if(!state&&!busy)watch();
}
function act(op,fields={}){
  if(busy||stopped)return;
  if(!joined())return failure('请等到达本场后再试。');
  busy=true;
  wait=setTimeout(()=>failure('尚未收到轮值板回音，请重读本班情况。'),5000);
  if(!net[mode]({op,channel,...fields}))failure('场景连接尚未就绪。');
}
function watch(){
  if(busy||stopped)return;
  if(!channel)channel=serial();
  act('watch');
}
function valid(d){
  const id=v=>typeof v==='string'&&v.length===36,flag=v=>typeof v==='boolean';
  if(!d||![d.open,d.mine,d.qualified].every(flag)||typeof d.officer!=='string'||d.officer.length>24||
      !Number.isSafeInteger(d.remaining)||d.remaining<0||d.remaining>shiftMs||d.open!==(d.remaining===0)||
      !Number.isInteger(d.done)||d.done<0||d.done>3||d.answer!==null&&!field(d.answer))return false;
  if(traffic&&target.scene==='dinosaur'&&!flag(d.island))return false;
  if(d.open?(d.mine||d.officer||d.shift):d.officer?!id(d.shift):d.mine||d.shift!=='')return false;
  if(d.lesson&&(!d.mine||!id(d.lesson.id)||!field(d.lesson.target)||d.task||d.done>=3))return false;
  const q=d.task;
  return !q||!!(d.officer&&id(q.id)&&field(q.target)&&Number.isSafeInteger(q.remaining)&&q.remaining>0&&
    q.remaining<=Math.min(d.remaining,requestMs)&&(!d.mine||typeof q.name==='string'&&q.name.length<=24&&
    Number.isInteger(q.waiting)&&q.waiting>0&&q.waiting<=6));
}
function receive(event){
  const packet=event.detail;
  if(!joined()||!same(packet)||packet.type!==mode||packet.channel!==channel)return;
  clearTimeout(wait);busy=false;
  if(packet.error){
    if(!state)return failure(packet.error);
    note(packet.error,true);return;
  }
  const d=packet.duty;
  if(!valid(d))return failure('没有认出本次轮值信息，请重新读取。');
  const prev=state;
  state=d;deadline=performance.now()+(d.task?.remaining||d.remaining);
  if(d.task||d.lesson||prev?.shift!==d.shift&&!d.answer)selected='';
  if(d.answer&&!d.task&&prev?.answer!==d.answer)selected=d.answer;
  let text=packet.message;
  if(!text&&prev?.mine&&!d.mine)text='轮值结束，谢谢你的帮助！';
  if(!text&&prev?.task&&!d.task&&!d.answer)text='问路条已收起。';
  draw(text);clearInterval(clock);
  if(d.remaining){time();clock=setInterval(time,250);}
}
function time(){
  const left=Math.max(0,Math.ceil((deadline-performance.now())/1000));
  $('clock').textContent=(state?.task?'问路剩余 ':'换班剩余 ')+left+' 秒';
  if(!left){
    clearInterval(clock);
    if(!busy)watch();
  }
}
function draw(message){
  const d=state,q=d.task,lesson=d.lesson;
  const quiz=d.mine&&(q||lesson),guess=field(selected);
  for(const id of ['nav','choices','operations','tools'])$(id).replaceChildren();
  $('worker').textContent=d.mine?'我在轮值':d.officer||(d.open?'等你接班':'本班有人');
  $('worker').title=$('worker').textContent;
  if(!d.remaining)$('clock').textContent='空班';
  const guide=d.mine?'朋友问路时，请点击相应路牌。':'点路牌看提示，选好后可以在地图上标出它。';
  let title=d.mine?'本班指路台':'我想找…',clue=guide;
  if(q){
    if(d.mine){
      title='问路条'+(q.waiting>1?' · 还在等候 '+(q.waiting-1)+' 人':'');
      clue=q.name+' 想找「'+field(q.target)[1]+'」\n请把正确的路牌交给对方。';
    }else{
      title='已问路 · '+field(q.target)[1];
      clue='等轮值官递来路牌吧！也可以先取消，自己找找看。';
    }
  }else if(lesson){
    title='认路练习 · 第 '+(d.done+1)+' / 3 张';
    clue=field(lesson.target)[2];
  }else if(guess){
    title=(selected===d.answer?(traffic?'小交警指路 · ':'轮值官指路 · '):'')+guess[1];clue=guess[2];
  }else if(d.mine&&d.done===3){
    title=traffic?'小交警认路完成！':'轮值官练习完成！';clue='三张路牌都认对啦。可以继续给朋友指路，或交班后去荣誉墙。';
  }
  $('request').textContent=title;$('help').textContent=clue;
  const uniform=!traffic||get().outfit?.hat==='10035';
  const blocked=traffic&&target.scene==='dinosaur'&&!d.island;
  if(d.open&&blocked)button('tools','其他岗位',()=>go('wall'),'accept');
  else if(d.open&&!uniform)button('tools','小交警报名处',()=>go('wall'),'accept');
  else if(d.open)button('tools',traffic?'我要上岗':'我要接班',()=>act('serve'),'accept');
  else if(d.mine)button('tools','结束轮值',()=>act('finish',{shift:d.shift}),'quiet');
  else button('tools','查看本班',watch);
  for(const [i,[id,name]] of items.entries()){
    const click=()=>{
      if(quiz)return act(q?'point':'choose',{id:quiz.id,target:id});
      selected=id;draw();$('choices').children[i].focus();
    };
    const b=button('choices',name,click,!quiz&&selected===id?'selected':'');
    b.setAttribute('aria-label',(quiz?'选路牌：':'查看路牌：')+name);
    if(!quiz)b.setAttribute('aria-pressed',String(selected===id));
    const number=document.createElement('b');number.textContent=i+1;number.setAttribute('aria-hidden','true');b.prepend(number);
    if(q&&!d.mine)b.disabled=true;
  }
  if(d.mine&&!quiz)button('operations',d.done===3?'再练一次':'认路练习',()=>act('practice',{shift:d.shift}),'accept');
  if(!d.mine&&q)button('operations','取消问路',()=>act('cancel',{id:q.id}),'quiet');
  else if(!quiz&&guess){
    if(d.officer&&!d.mine)button('operations',traffic?'向小交警问路':'向轮值官问路',()=>act('ask',{shift:d.shift,target:selected}),'accept');
    button('operations','在地图上标出',()=>go(selected));
  }
  const offer=blocked&&d.open?'恐龙岛仅限密使上岗。可以问路，也可以去其他三个岗位。':d.qualified?'已达成勋章条件，可到荣誉墙查看。':d.open?
    (traffic?(uniform?'现在空班，点「我要上岗」为大家指路。':'谁都可以看路牌。想上岗请先报名戴上小红旗。'):'现在空班，点「我要接班」来试试。'):
    d.mine?'轮值中 · 有人问路时，认路练习会暂停。':'没有等到指路？选一张路牌也能自己找。';
  note(message||offer);
  button('nav','关闭轮值板',()=>go(),'quiet');
  button('nav',traffic?'荣誉墙与工资':'查看荣誉墙',()=>go('wall'),d.qualified?'accept':'');
}
function keyboard(e){if(e.key==='Escape'){e.preventDefault();go();}}
const listeners=[['box:duty',receive],['box:room-ready',visibility],['box:online-count',visibility],['box:profile',visibility],
  ['box:scenechanged',()=>go()],['box:logout',()=>go()]];
if(!place||!net?.[mode]||!present())failure('请在轮值地点打开。');
else{
  $('title').textContent=host.BoxScenes.name+(traffic?' · 小交警指路台':' · 轮值板');
  if(traffic){
    $('badge').src='../medals/50015.svg';$('who').textContent='本班小交警';
    $('rules').textContent='每班 2 分钟，关板或摘旗即交班。指对 1 次或认对 3 张牌得勋章资格，盒龄满 16 岁可领日薪 300 盒币。';
  }
  window.BoxDuty={close:stop};
  for(const [type,handler] of listeners)host.addEventListener(type,handler);
  addEventListener('keydown',keyboard);
  addEventListener('pagehide',stop,{once:true});
  watch();
}
