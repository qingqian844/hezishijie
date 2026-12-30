import {createChannel,updatePeerMove} from './channel.mjs?v=video-765';
import {other,names,moves,beats,reasons,players,lands} from './state.mjs?v=video-765';

const $=id=>document.getElementById(id),host=window.parent;
const initial=host!==window&&host.BoxAPI?.getProfile?.();
const owner=initial&&{account:initial.account,server:initial.server,scene:initial.scene};
const life=new AbortController(),area=$('surface'),sheet=$('sheet');
let w=null,locked=true,signature='',until=0,hint='',selection=null,tick;
const color=s=>s==='red'?'红':'蓝';
const flagTitle=s=>s?color(s)+'旗':'未插旗';
function here(){
  const p=host.BoxAPI?.getProfile?.();
  return !!owner&&!life.signal.aborted&&host.BoxScenes?.current===owner.scene&&
    owner.account===p?.account&&owner.server===p.server&&owner.scene===p.scene;
}
async function request(body){
  const stop=new AbortController(),abort=()=>stop.abort(),timer=setTimeout(abort,4500);
  life.signal.addEventListener('abort',abort,{once:true});
  try{
    return await window.BoxAPI.request('/api/dream-war'+(body?'/action':''),{
      signal:stop.signal,adoptProfile:false,...(body?{method:'POST',body}:{})
    });
  }finally{clearTimeout(timer);life.signal.removeEventListener('abort',abort);}
}
function el(tag,cls,text){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!=null)node.textContent=text;
  return node;
}
function button(parent,id,label,fn,cls='',disabled=false){
  const b=el('button',cls,label);b.type='button';b.id=id;b.disabled=disabled||locked;
  b.onclick=()=>{if(!locked&&!b.disabled&&b.isConnected&&here()&&!sheet.open)fn();};
  parent.append(b);return b;
}
function note(text,warn=false){
  $('notice').textContent=text;$('notice').classList.toggle('warn',warn);
  until=performance.now()+3400;
}
function update(){
  if(!here())return;
  const clock=$('time'),t=w?.room?.expiresAt;
  if(clock&&t)clock.textContent=Math.max(0,Math.ceil((t-channel.clock())/1000))+' 秒';
  if(performance.now()>=until&&hint&&$('notice').textContent!==hint){
    $('notice').textContent=hint;$('notice').classList.remove('warn');
  }
}
function go(destination){
  if(!here()||locked)return;
  host.postMessage({type:'box-world:journey-go',rule:'dreamWar',destination,target:owner},location.origin);
}
function show(title,nodes,label,fn){
  $('subject').textContent=title;$('paper').replaceChildren(...nodes);
  $('yes').hidden=!fn;$('yes').disabled=locked;$('yes').textContent=label||'确认';
  $('dismiss').textContent=fn?'取消':'返回';
  $('yes').onclick=()=>{
    if(!here()||locked||!sheet.open||!fn)return;
    sheet.close();fn();
  };
  sheet.showModal();$('paper').scrollTop=0;$('dismiss').focus();
}
function ask(title,copy,label,action,choice){
  const stamp=w.ticket,side=action==='join'?w.waiting.find(p=>p.roomId===choice)?.side:null;
  show(title,[el('p','intro',copy)],label,()=>{
    if(stamp!==w?.ticket||action==='join'&&w.waiting.find(p=>p.roomId===choice)?.side!==side||
       !channel.submit(action,choice))note('这场约战已有变化，请重新选择。',true);
  });
}
function rules(){
  show('战斗宝典',[
    el('h3',null,'本机重温 · 两人暗选'),
    el('p',null,'在同一站的密道各选一队，到达沙漠后各自准备。每回合有 120 秒选招，双方确认后同时亮招。'),
    el('b','cycle','出击胜蓄势　蓄势胜格挡　格挡胜出击'),
    el('p',null,'赢一回合得 1 分，同招都不得分。先得 2 分或第三回合后分高的队插旗。同分重战，离场或断线本场作废。'),
    el('h3',null,'2011 年战报'),
    el('p',null,'1 月 25 日至 2 月 14 日每天 14 至 15 时，红蓝卫队争地。1 月 27 日报道说红队首战险胜，在吐哈拉沙漠插旗。'),
    el('p',null,'旧资料记载红蓝队帽会收回。选队与借帽分开。原版出招方法和计分细则尚未查明。')
  ]);
}
function track(record){
  const row=el('div','track');
  for(const turn of record.rounds){
    const entry=el('div','turn '+(turn.winner||'draw'));
    entry.append(el('b',null,'第 '+turn.round+' 回合'),el('span','text-red',moves[turn.red]),
      el('strong',null,turn.winner?color(turn.winner)+'胜':'平手'),el('span','text-blue',moves[turn.blue]));
    row.append(entry);
  }
  return row;
}
function record(){
  const r=w?.room||w?.last;
  if(!r)return;
  const rows=[el('p','summary','第 '+r.server+' 站　我方 '+names[r.side]+'　红旗 '+r.score.red+' 面　蓝旗 '+r.score.blue+' 面')];
  if(!r.history.length)rows.push(el('p','intro','还没有打完一场。未亮出的招式不会写入战报。'));
  for(const h of [...r.history].reverse()){
    rows.push(el('h3',null,lands[h.scene]+'　'+h.score.red+' 比 '+h.score.blue+'　'+(h.winner?names[h.winner]+'胜':'平手，重战')),
      track(h));
  }
  show(w.room?'本局战报':'上局战报',rows);
}
function mascot(s){
  const p=el('div','mascot '+s);p.setAttribute('aria-hidden','true');p.append(el('i','cap'));return p;
}
function flag(s){
  const p=el('span','flag '+s);p.setAttribute('aria-label',flagTitle(s));
  p.append(el('b',null,color(s)));return p;
}
function lobby(){
  area.className='lobby';
  const pane=el('div','board'),list=el('div','board other'),cards=el('div','cards');
  const at=w.scene==='midao';
  pane.append(el('h2',null,'选一队，发起约战'),cards);
  for(const s of ['red','blue']){
    const b=button(cards,'create-'+s,'',()=>ask('加入'+names[s]+'？',
      '发起约战后，请另一位玩家到第 '+w.server+' 站密道，加入'+names[other(s)]+'。双方到齐就确定阵营。','确认约战','create',s),'choice '+s,!at);
    b.append(mascot(s),el('b',null,names[s]));
  }
  pane.append(el('p','aside','本机重温 · 两人对战，不需队帽'));
  const seats=el('div','seats');
  list.append(el('h2',null,'同站邀约'),seats);
  for(const [i,q] of w.waiting.entries()){
    const row=el('div','seat'),who=el('div','who');
    who.append(el('b',null,q.name),el('small','text-'+q.side,names[q.side]));
    row.append(who);
    button(row,'join-'+i,'加入'+names[other(q.side)],()=>ask('应约出征？',
      '你将代表'+names[other(q.side)]+'，和'+q.name+'的'+names[q.side]+'争夺吐哈拉沙漠。','确认加入','join',q.roomId),other(q.side));
    seats.append(row);
  }
  if(!w.waiting.length){
    const empty=el('div','empty');
    empty.append(el('i','scroll'),el('b',null,at?'还没有人在等对手':'请在密道集合'));
    if(!at)button(empty,'return-base','前往密道',()=>go('midao'),'gold');
    else empty.append(el('p',null,'请同伴到第 '+w.server+' 站密道\n从行动地图打开「盗梦危机」'));
    seats.append(empty);
  }
  area.append(pane,list);
  hint=at?'在密道等同伴，也可以加入另一队。':'回密道可选择阵营或加入同站的约战。';
}
function bar(r,title,subtitle){
  const top=el('div','bar');
  top.append(el('b','badge '+r.side,'我方 · '+names[r.side]),el('h2',null,title));
  const clock=el('b','count',subtitle||'第 '+r.server+' 站');
  if(r.expiresAt)clock.id='time';
  top.append(clock);area.append(top);
}
function member(r,s){
  const p=r.players.find(q=>q.side===s),seat=el('div','fighter '+s);
  let status=!p?'等候加入':!p.here?'正在赶来':p.ready?'已准备':'已到场';
  if(r.status==='battle'&&p)status=p.sent?'已出招':'选招中';
  if(r.status==='complete')status=r.winner===s?'插旗成功':'下次再战';
  seat.append(mascot(s),el('b','nametag',p?.name||names[s]),el('span','status',status));
  return seat;
}
function field(r,center){
  const line=el('div','field');
  line.append(member(r,'red'),center,member(r,'blue'));
  area.append(line);
}
function nav(){
  const row=el('div','actions');area.append(row);return row;
}
function cancelAction(row){
  button(row,'cancel','撤回本场',()=>ask('撤回本场？','双方都要重新准备。已经完成的比赛和旗帜会保留。','确认撤回','cancel'));
}
function waiting(r){
  area.className='journey';
  bar(r,'密道集合');
  const middle=el('div','callout');
  middle.append(el('h3',null,'正在等'+names[other(r.side)]),el('p',null,'同伴到第 '+w.server+' 站密道\n打开行动地图，点「盗梦危机」'));
  field(r,middle);
  const row=nav();
  if(w.scene!=='midao')button(row,'return-base','回到密道',()=>go('midao'),'gold');
  else button(row,'switch','改选'+names[other(r.side)],()=>ask('更换卫队？','等待对手时可以改队。队帽继续按原来的借用时间归还。','确认换队','side',other(r.side)),'gold');
  hint='看到同伴加入后，两人分别出发。';
}
function travel(r){
  area.className='journey';
  bar(r,lands[r.scene]+'争夺战');
  const [me,peer]=players(r),last=r.history.at(-1);
  const message=r.reason?reasons[r.reason]+'，重新准备吧':!me.here?'两队集合，准备出征':
    me.ready?'等对手准备':peer.ready?'对方已准备':'到达'+lands[r.scene];
  const center=el('div','callout');
  if(last&&!last.winner&&!r.reason)center.append(el('b','tie','上场平手，旗色不变'));
  center.append(el('h3',null,message),el('p',null,'双方都准备好才能开始。\n每回合各选一招，确认后一起亮招。'));
  field(r,center);
  const row=nav();
  if(r.players.some(p=>p.ready))cancelAction(row);
  if(!me.here)button(row,'depart','出发去'+lands[r.scene],()=>go(r.scene),'gold');
  else button(row,'ready',me.ready?'已准备':'确认准备',()=>channel.submit('ready'),'gold',me.ready);
  hint='本机规则 · 先得 2 分或三回合后分高的队插旗。';
}
function fight(r){
  area.className='battle';
  const b=r.battle;
  bar(r,lands[r.scene]+'　·　第 '+b.round+' 回合');
  const center=el('div','callout scores'),score=el('div','score');
  score.append(el('b','text-red','红 '+b.score.red),el('span',null,'比'),el('b','text-blue',b.score.blue+' 蓝'));
  center.append(score);
  if(!b.rounds.length)center.append(el('p',null,'先得 2 分或三回合后分高即胜。\n同招打平，本回合都不得分。'));
  else center.append(track(b));
  field(r,center);
  const row=el('div','moves');area.append(row);
  for(const [key,name] of Object.entries(moves)){
    const btn=button(row,'pick-'+key,'',()=>{
      selection=key;renderMoves();
    },'move '+key,!!b.mine);
    btn.append(el('i','art'),el('b',null,name),el('small',null,'克'+moves[beats[key]]));
    btn.setAttribute('aria-label',name+'，克'+moves[beats[key]]);
  }
  const bottom=nav();
  cancelAction(bottom);
  button(bottom,'send','确认出招',()=>{if(selection)channel.submit('move',selection);},'gold',!!b.mine);
  function renderMoves(){
    for(const key of Object.keys(moves))$('pick-'+key).setAttribute('aria-pressed',String((b.mine||selection)===key));
    $('send').textContent=b.mine?'已选「'+moves[b.mine]+'」':selection?'确认'+moves[selection]:'确认出招';
    $('send').disabled=locked||!!b.mine||!selection;
    hint=b.mine?'已藏好「'+moves[b.mine]+'」，等对手确认后一起亮招。':'先选一招，确认前随时可以改。';
    update();
  }
  renderMoves();
}
function complete(r){
  area.className='journey complete';
  bar(r,lands[r.scene]+' · 首战结束');
  const latest=r.history.at(-1),center=el('div','callout banner');
  center.append(flag(r.winner),el('h3',null,names[r.winner]+'插旗成功'),
    el('b',null,'本场　红 '+latest.score.red+' 比 '+latest.score.blue+' 蓝'));
  field(r,center);
  button(nav(),'recap','回看每一招',record,'gold');
  hint='本机首战结束。关窗保留战报，离开本局可另约对手。';
}
function wrongStation(r){
  area.className='lobby away';
  const card=el('div','board');
  card.append(el('h2',null,'本局在第 '+r.server+' 站'),el('p',null,'回到原站即可继续。'));
  area.append(card);hint='换站不会自动开始新的一局。';
}
function paint(state,status){
  const key=JSON.stringify([state,status]);
  if(key===signature)return;
  if(updatePeerMove(area,state,status,signature)){
    signature=key;w=state;update();return;
  }
  signature=key;
  const old=document.activeElement?.id,scroll=area.querySelector('.seats')?.scrollTop;
  if(state?.ticket!==w?.ticket||state?.room?.battle?.mine)selection=null;
  w=state;locked=status.locked;
  const r=w?.room;
  $('station').textContent='第 '+owner.server+' 站 · 本机重温';
  $('backMap').disabled=locked;$('yes').disabled=locked;$('leave').disabled=locked;
  $('leave').hidden=!r;$('refresh').hidden=!!r;
  $('record').disabled=!r&&!w?.last;$('record').textContent=w?.last&&!r?'上局战报':'看战报';
  if(!w)return;
  area.replaceChildren();area.dataset.site=r?.status==='waiting'?'midao':r?.scene||'midao';
  if(!r)lobby();
  else if(w.server!==r.server)wrongStation(r);
  else if(r.status==='waiting')waiting(r);
  else if(r.status==='travel')travel(r);
  else if(r.status==='battle')fight(r);
  else complete(r);
  if(scroll&&area.querySelector('.seats'))area.querySelector('.seats').scrollTop=scroll;
  if(old&&$(old)&&!sheet.open)$(old).focus({preventScroll:true});
  update();
}
const channel=createChannel({owner,here,request,paint,note});
function close(){
  channel.close();clearInterval(tick);life.abort();
  if(sheet.open)sheet.close();
}
function stopIfMoved(){if(!here())close();}
window.BoxDreamWar={close};
$('guide').onclick=rules;
$('dismiss').onclick=()=>sheet.close();
$('record').onclick=record;
$('refresh').onclick=()=>channel.refresh();
$('backMap').onclick=()=>go('map');
$('leave').onclick=()=>{
  if(!locked&&w?.room)ask('离开这局约战？','双方都会离局，已完成的战报可在“上局战报”查看。只想稍后回来，请按右上角关闭。','确认离局','leave');
};
if(here()){
  for(const type of ['box:profile','box:scenechanged'])host.addEventListener(type,stopIfMoved,{signal:life.signal});
  host.addEventListener('box:logout',close,{signal:life.signal});
  window.addEventListener('pagehide',close,{once:true});
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!sheet.open&&here()){
      e.preventDefault();host.postMessage({type:'box-world-close-game'},location.origin);
    }
  },{signal:life.signal});
  tick=setInterval(update,250);channel.refresh();
}else area.textContent='请从行动地图打开盗梦危机。';
