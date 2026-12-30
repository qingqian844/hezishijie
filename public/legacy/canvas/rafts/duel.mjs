import {ANGLES,ITEMS,CAMPS,RACE,role,canRow,tile,gap,lands,exitStage} from './course.mjs';
import {matches,command,validPacket,orderKey} from './duel-state.mjs?v=video-783';
import {seaPainter} from './duel-paint.mjs?v=video-783';

const $=id=>document.getElementById(id),host=window.parent;
const who=host===window?null:host.BoxAPI?.getProfile?.();
const owner=who?{account:who.account,scene:who.scene,server:who.server}:null;
const controller=new AbortController(),signal=controller.signal;
const paint=seaPainter($('water')),lowMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const box=id=>document.createElement(id);
const campNames=['恐龙','土著'],supply=['螃蟹','冰西瓜','发酵粉'];
const names=Object.fromEntries(ITEMS.map((id,i)=>[id,supply[i]]));
const phases=['splash','lobby','boarding','controls','outcome'];
const actions={create:'开房',join:'上筏',ready:'准备',row:'划船',aim:'瞄准',leave:'离席'};
const campLabel=index=>campNames[index]+'队';
const say=(id,text)=>{if($(id).textContent!==text)$(id).textContent=text;};
let data=null,closed=false,epoch=0,syncing=false,busy=false,pending=null;
let item=ITEMS[0],angle=null,step=null,clockBase=0,paintStart=0,lastSync='',cards='';
let frame=0,timer,warning='',until=0,askFor=null,info='';
const time=()=>clockBase+performance.now();
const free=()=>!busy&&!pending&&!closed&&data&&here();
function here(){
  return !closed&&matches(owner,host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current==='beach';
}
function close(){
  if(closed)return;
  closed=true;epoch++;clearTimeout(timer);clearTimeout(frame);controller.abort();
  for(const event of ['box:logout','box:scenechanged'])host.removeEventListener(event,close);
  host.removeEventListener('box:profile',checkScope);
}
function checkScope(){if(!here())close();}
window.BoxSceneCounter={close};
function status(){
  const msg=!!warning&&performance.now()<until;
  $('note').classList.toggle('warn',!!pending||msg);
  say('note',pending?(busy?'正在核对原单…':'没收到可靠回执，请重查同一笔'+actions[pending.action]+'。'):msg?warning:info);
  $('retry').hidden=!pending;$('retry').disabled=busy;
}
function warn(text){warning=text;until=performance.now()+4100;status();}
function panel(page){
  for(const id of phases)$(id).hidden=page!==id;
  $('harbor').dataset.page=page;
}
function label(tag,text){const el=box(tag);el.textContent=text;return el;}
function team(r,i){
  const holder=$(i?'isle':'herd'),main=box('div'),seats=box('div');
  main.className='bar';seats.className='seats';
  const active=r&&r.round>0;
  main.append(label('b',campNames[i]+'阵营'));
  if(active){
    const bar=box('span');
    bar.setAttribute('aria-label','耐久 '+r.hp[i]+' / '+RACE.hp);
    for(let h=0;h<RACE.hp;h++){
      const e=box('i');if(h<r.hp[i])e.className='on';bar.append(e);
    }
    main.append(bar,label('span',r.hp[i]+'/'+RACE.hp));
    if(r.ice[i]||r.large[i])main.append(label('em',r.ice[i]?'冰冻':'膨胀'));
  }else main.append(label('span',r?r.crew.slice(i*2,i*2+2).filter(Boolean).length+' / 2 人':i?'珊瑚红':'海浪蓝'));
  if(r)for(let j=i*2;j<i*2+2;j++){
    const m=r.crew[j],card=box('div'),mine=j===r.seat;
    const job=role(j,r.round||1)==='row'?'划手':'投手';
    const flag=r.phase==='result'?'已结束':!m?.online?'待重连':r.phase==='board'?
      m?.ready?'已准备':'未准备':m?.locked?'已就位':'选择中';
    card.className=mine?'own':m?'':'free';
    const title=m?(mine?'我 · ':'')+m.name:'空席';
    card.title=title;
    card.append(label('b',title),label('span',m?job+' · '+flag:'首轮'+job));
    seats.append(card);
  }
  holder.replaceChildren(main,seats);
}
function showRooms(d){
  const i=CAMPS.indexOf(d.camp),n=d.items[ITEMS[0]];
  say('check',(i<0?'尚未选择阵营':campNames[i]+'阵营')+'　·　背包螃蟹 × '+n);
  say('next',d.oldBoat?'双人码头还有一条木筏，先回去下船吧。':
    i<0?'到巨石阵点中央圆盘，选好阵营再来。':!n?'海滩点海星，配对贝壳就能带回螃蟹。':'也可直接加入右边的房间。');
  $('tide').hidden=d.oldBoat||i<0||!!n;$('camp').hidden=d.oldBoat||i>=0;
  $('create').hidden=d.oldBoat||i<0||!n;
  $('create').disabled=!free();$('tide').disabled=!free();
  const list=$('rooms');
  const signature=JSON.stringify([d.waiting,!!n,i,d.oldBoat]);
  if(signature!==cards){
    cards=signature;list.replaceChildren();
    say('count','· '+d.waiting.length+' 间');
    if(!d.waiting.length){
      const empty=box('div');empty.className='empty';
      empty.append(label('b','海面上还没有等人的木筏'),label('span','开好房后，让同站的伙伴按房号加入。'));
      list.append(empty);
    }
    for(const room of d.waiting){
      const amounts=[0,2].map(k=>room.names.slice(k,k+2).filter(Boolean).length);
      const b=box('button'),can=i>=0&&n&&amounts[i]<2&&!d.oldBoat;
      b.className=can?'amber':'';b.dataset.room=room.code;b.dataset.ok=can?'y':'n';
      b.append(label('b',room.code),label('span','恐龙 '+amounts[0]+'/2　土著 '+amounts[1]+'/2'),
        label('em',i<0?'先选阵营':!n?'缺螃蟹':amounts[i]>=2?'本队已满':'加入 ›'));
      b.onclick=()=>{if(free()&&b.isConnected&&can&&data.waiting.some(o=>o.id===room.id))send('join',{roomId:room.id});};
      list.append(b);
    }
  }
  for(const b of list.querySelectorAll('button'))b.disabled=!free()||b.dataset.ok!=='y';
  info='按巨石阵已有阵营分队。四人都要带螃蟹，本场不扣物品，不发奖。';
}
function boarding(r){
  const n=r.crew.filter(Boolean).length,k=r.crew.filter(p=>p?.ready).length;
  const mine=r.crew[r.seat],all=r.crew.every(m=>m?.online);
  say('number',r.code);
  say('aboard',(n<4?'还差 '+(4-n)+' 人':'四人到齐')+'　·　'+k+' 人准备');
  say('invite',n<4?'在同一站的海滩点木筏，让伙伴找房号 '+r.code+'。':
    all?'每人都按一次准备，两条木筏就能出发。':'等掉线的伙伴回到海滩，四人在线才能出发。');
  say('roleHint','你在'+campLabel(r.seat>>1)+'，首轮负责'+(role(r.seat,1)==='row'?'划船':'瞄准')+'，下轮与搭档交换。');
  $('ready').disabled=!free()||!all||mine.ready;
  say('ready',mine.ready?'已准备 ✓':n<4?'等待伙伴':!all?'等重连':'我准备好了');
  info='组队限 5 分钟。名单变化要重新准备，先关窗口可在 90 秒内回来。';
}
function shotLine(shot){return names[shot.item]+' '+shot.angle+'° '+(shot.hit?'命中 −'+shot.power:'落空');}
function report(last){
  return '第 '+last.round+' 轮　恐龙 '+shotLine(last.shots[0])+'　·　土著 '+shotLine(last.shots[1]);
}
function outcome(r){
  const ended=['empty','limit'].includes(r.reason);
  const result=!ended?'本场中止':r.winner===null?'双方平手':campLabel(r.winner)+'胜';
  const cause={left:'有人离开了木筏',timeout:'等候或重连超时',kit:'有人没带齐本轮道具或换了阵营',
    limit:'六轮结束，比剩余耐久',empty:'木筏耐久归零'}[r.reason];
  say('result',result);say('recap',cause);
  for(let i=0;i<2;i++){
    const shot=r.last?.shots[i];
    say(i?'reportB':'reportA',campLabel(i)+'剩 '+r.hp[i]+' 点耐久　'+(shot?'上次投掷　'+shotLine(shot):'还没有投掷'));
  }
  $('again').disabled=!free();$('leave').hidden=true;
  info=ended?'两边同时出手。本局不发奖，回到码头可以再开一场。':'本局无胜负，不扣道具。回到码头可重新组队。';
}
function press(b,on,enabled){
  b.setAttribute('aria-pressed',String(!!on));b.disabled=!enabled;
}
function panelState(r){
  const side=r.seat>>1,job=role(r.seat,r.round),row=job==='row',me=r.crew[r.seat];
  const armed=me.locked,turn=r.orders[r.seat],choice=row?(armed?turn.step:step):(armed?turn.angle:angle);
  const ready=r.crew.filter(m=>m.locked).length;
  $('rudder').hidden=!row;$('launcher').hidden=row;
  say('mine','第 '+r.round+' 轮 · '+campLabel(side));
  say('job',row?'我来划':'我来砸');
  const buddy=r.crew[r.seat^1];
  say('partner',!buddy.online?'搭档断线中':buddy.locked?'搭档已就位':'等搭档出手');
  const able=free()&&!armed&&r.phase==='orders';
  if(row){
    for(const [i,key] of ['stepLeft','hold','stepRight'].entries()){
      const delta=(i-1)*(side?-1:1),el=$(key);
      el.dataset.step=String(delta);
      say(key,delta===0?'停船':(i===0?'◀ ':'')+(delta<0?'后退':'前进')+(i===2?' ▶':''));
      press(el,choice===delta,able&&canRow(r.boats[side],delta,r.ice[side]));
    }
    const dist=gap(r.boats)-(armed?0:step??0);
    say('sailing',r.ice[side]?'冻住了。这轮选停船，再按右侧就位。':armed?'船位已锁定。下一轮你来控制投掷角度。':
      step===null?'选一个黄箭头或停船，确认后船才会动。':'按现在的船位，划完相距 '+dist+' 格。');
    say('selection',choice===null?'选择船位':choice===0?'停在原地':choice===1?'向前一格':'向后一格');
  }else{
    for(const id of ITEMS){
      const b=$('ammo'+id),n=data.items[id];
      b.querySelector('span').textContent=names[id]+' ×'+n;
      press(b,id===(turn?.item||item),able&&n);
    }
    for(const a of ANGLES)press($('angle'+a),choice===a,able);
    const current=choice&&lands(choice,gap(r.boats),r.large[1-side]);
    say('selection',choice?choice+'° · '+(current?'对准了':'会落空'):'选择射程');
  }
  const btn=$('send');
  btn.className=armed?'done':row?'amber':'aim';btn.disabled=!able||choice===null;
  say('send',armed?(row?'✓ 已就位':side?'◀ 已就位':'已就位 ▶'):row?'确认船位':(side?'◀ ':'')+'准备投掷'+(side?'':' ▶'));
  say('marks',ready+' / 4 人锁定');
  info=r.paused?'等全员回来，再从 4 秒开始倒数。':r.phase==='countdown'?'倒数到零，两队同时投掷。下轮划手和投手换位。':
    r.last?report(r.last):row?'船位确认后双方可见。对手也会移动，和搭档配合好。':
    '看两船相距几格，选好射程再按红箭头。对手移动时落点会变化。';
}
function render(){
  if(!data||closed)return;
  const d=data,r=d.room;
  say('place',d.server+' 站　·　'+(r?'房号 '+r.code:'恐龙岛海滩'));
  $('return').hidden=!!r;$('return').disabled=busy||!!pending;
  $('leave').hidden=!r;$('leave').disabled=!free();$('confirm').disabled=!free();
  say('leave',r?.phase==='board'?'离开房间':'退出本场');
  if($('ask').open&&(!r||r.id!==askFor?.id||exitStage(r.phase)!==askFor?.stage)){
    $('ask').close();askFor=null;
    if(r&&r.phase!=='result')warn('刚刚开局，已取消离席。要退出本场请重新确认。');
  }
  const sig=JSON.stringify([r?.id,r?.round,r?.crew,r?.hp,r?.ice,r?.large,r?.phase]);
  if(sig!==lastSync){lastSync=sig;team(r,0);team(r,1);}
  if(!r){panel('lobby');showRooms(d);}
  else if(r.phase==='board'){panel('boarding');boarding(r);}
  else if(r.phase==='result'){panel('outcome');outcome(r);}
  else{panel('controls');panelState(r);}
  status();animate();
}
function animate(){
  clearTimeout(frame);
  if(closed||!data)return;
  const r=data.room,tick=performance.now(),now=time();
  const live=r?.phase==='orders'||r?.phase==='countdown',done=r?.phase==='result';
  const remaining=r?Math.max(0,Math.ceil((r.due-now)/1000)):0;
  const bounce=!lowMotion&&paintStart>0&&r?.last?(tick-paintStart)/1500:2;
  const launch=live&&r.phase==='countdown'&&!r.paused;
  $('sky').classList.toggle('go',launch);
  say('round',!r?'同站组队':done?'战报':r.phase==='board'?'准备时间':'第 '+r.round+' / '+RACE.rounds+' 轮');
  say('clock',!r?'两队四人':done?r.hp.join(' 比 '):r.paused?'等重连':launch?(remaining||'发射')+'':remaining+' 秒');
  let banner='恐龙队和土著队各两人，每人带一只螃蟹';
  if(r){
    if(live)banner='两船相距 '+gap(r.boats)+' 格'+(r.paused?' · 已暂停':r.phase==='orders'?' · 先选再锁定':' · 同时出手');
    else if(done)banner=['empty','limit'].includes(r.reason)?'最后一轮 · '+r.round+' 轮':'本场没有判定胜负';
    else banner='我的位置 · '+campLabel(r.seat>>1)+'　'+(role(r.seat,1)==='row'?'首轮划手':'首轮投手');
  }
  say('distance',banner);
  const aiming=live&&role(r.seat,r.round)==='aim',mine=r?.orders[r.seat];
  paint({room:r,angle:mine?.angle||angle,item:mine?.item||item,show:aiming,tick:lowMotion?0:tick,
    preview:live&&!aiming&&!mine?step:null,bounce});
  status();
  frame=setTimeout(animate,document.hidden?450:bounce<1?34:lowMotion?300:95);
}
function apply(next){
  if(orderKey(next.duel)!==orderKey(data)){step=null;item=ITEMS[0];angle=null;}
  if(next.duel.room?.id!==data?.room?.id)paintStart=0;
  else if(next.duel.room?.last&&next.duel.room.last.round!==data?.room?.last?.round)paintStart=performance.now();
  clockBase=next.serverTime-performance.now();data=next.duel;
  render();
}
function schedule(delay){
  clearTimeout(timer);if(!here())return;
  const phase=data?.room?.phase;
  const ms=delay??(phase==='countdown'?320:phase==='orders'?840:phase==='board'?1050:1900);
  timer=setTimeout(refresh,ms);
}
async function request(body){
  const opts={adoptProfile:false,signal};
  if(body)Object.assign(opts,{method:'POST',body});
  const response=await window.BoxAPI.request('/api/raft-duel'+(body?'/action':''),opts);
  if(!validPacket(response,owner,body))throw Error('木筏回信不完整，请重新核对。');
  return response;
}
async function refresh(){
  if(!here()||busy||syncing)return;
  syncing=true;const stamp=epoch;
  try{
    const next=await request(null);
    if(here()&&epoch===stamp)apply(next);
  }catch(e){
    if(here()&&epoch===stamp)warn(e.message||'暂时没连上海滩，正在重试。');
  }finally{syncing=false;if(here()&&!busy)schedule();}
}
async function post(body){
  if(!here()||busy)return;
  busy=true;epoch++;clearTimeout(timer);render();
  try{
    const response=await request(body);
    if(!here())return;
    pending=null;warning='';apply(response);
    if(response.replayed)warn('已核对原单，这一步没有重复执行。');
  }catch(e){
    if(!here())return;
    if(!e.status||e.status>=500)pending=body;
    else{pending=null;warn(e.message||'请按现在的船位重新选择。');}
  }finally{busy=false;if(here()){render();schedule(180);}}
}
function send(action,fields){
  if(free())post(command(data,action,fields));
}
function chooseStep(n){
  const r=data?.room;
  if(!free()||r?.phase!=='orders'||r.crew[r.seat].locked||role(r.seat,r.round)!=='row')return;
  if(canRow(r.boats[r.seat>>1],n,r.ice[r.seat>>1])){step=n;render();}
}
function chooseAngle(a){
  const r=data?.room;
  if(!free()||r?.phase!=='orders'||r.crew[r.seat].locked||role(r.seat,r.round)!=='aim'||!ANGLES.includes(a))return;
  angle=a;render();
}
function wire(){
  for(const id of ITEMS){
    const b=box('button'),art=box('img');art.src='../../UI/item/'+id+'.svg';art.alt='';
    b.id='ammo'+id;b.append(art,box('span'));b.onclick=()=>{if(free()&&data.items[id]){item=id;render();}};
    $('munitions').append(b);
  }
  for(const n of ANGLES){
    const b=box('button');b.id='angle'+n;
    b.append(label('b',n+'°'),label('small',tile(n)+' 格'));
    b.onclick=()=>chooseAngle(n);$('elevation').append(b);
  }
  $('create').onclick=()=>{if(!data?.room&&data?.items[ITEMS[0]]&&data?.camp)send('create');};
  $('ready').onclick=()=>{if(data?.room?.phase==='board')send('ready');};
  for(const k of ['stepLeft','hold','stepRight'])$(k).onclick=()=>chooseStep(Number($(k).dataset.step));
  $('send').onclick=()=>{
    const r=data?.room;
    if(!free()||r?.phase!=='orders'||r.crew[r.seat].locked)return;
    if(role(r.seat,r.round)==='row'){if(step!==null)send('row',{step});}
    else if(angle!==null&&data.items[item])send('aim',{angle,item});
  };
  $('how').onclick=$('camp').onclick=()=>{if(here())$('rules').showModal();};
  $('understood').onclick=()=>$('rules').close();
  $('return').onclick=()=>{if(free()&&!data.room)host.BoxGame?.openRaft('play');};
  $('tide').onclick=()=>{if(free()&&!data.room)host.BoxGame?.openIsland('tide','海滩赶海');};
  $('leave').onclick=()=>{
    const r=data?.room;if(!free()||!r)return;
    askFor={id:r.id,stage:exitStage(r.phase)};say('explain',r.phase==='board'?'你将离开这个席位，其他伙伴需要再按一次准备。':'离开后两队立即停战，本局不判胜负。只想暂离可以关窗，90 秒内回来。');
    $('ask').showModal();$('stay').focus();
  };
  $('stay').onclick=()=>$('ask').close();
  $('confirm').onclick=()=>{
    $('ask').close();
    if(free()&&data.room&&data.room.id===askFor?.id&&exitStage(data.room.phase)===askFor.stage)send('leave');
  };
  $('again').onclick=()=>{if(data?.room?.phase==='result')send('leave');};
  $('retry').onclick=()=>{if(pending)post(pending);};
  window.addEventListener('keydown',e=>{
    if(!here()||$('rules').open||$('ask').open||busy||e.repeat)return;
    if(e.key==='Escape'){host.postMessage({type:'box-world-close-game'},location.origin);return;}
    if(!free()||data.room?.phase!=='orders'||data.room.crew[data.room.seat].locked)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();const dir=e.key==='ArrowLeft'?-1:1;
      if(role(data.room.seat,data.room.round)==='row')chooseStep(dir*(data.room.seat<2?1:-1));
      else chooseAngle(ANGLES[Math.max(0,Math.min(6,angle==null?3:ANGLES.indexOf(angle)+dir))]);
    }
  },{signal});
  for(const event of ['box:scenechanged','box:logout'])host.addEventListener(event,close);
  host.addEventListener('box:profile',checkScope);
  window.addEventListener('pagehide',close,{once:true});
}
if(here()){wire();refresh();}
else{say('note','请从恐龙岛海滩的木筏进入。');$('return').hidden=true;}
