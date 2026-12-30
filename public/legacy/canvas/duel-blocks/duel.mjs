import {createTracker} from './ticket.mjs?v=video-758';
import {seats,phase,remaining,result,keyMap} from './model.mjs?v=video-757';
import {createChannel} from './channel.mjs?v=video-757';
import {draw} from './draw.mjs?v=video-757';

const $=id=>document.getElementById(id),host=window.parent;
const owner=host!==window&&host.BoxAPI?.getProfile?.();
const controls=[...document.querySelectorAll('[data-key]')],guide=$('guide'),confirm=$('confirm');
const life=new AbortController();
let model=null,view=null,showLast=false,asked=null,hold,clockTimer,noticeUntil=0,rowsKey='';
function here(){
  const p=host.BoxAPI?.getProfile?.();
  return !life.signal.aborted&&owner?.scene==='gamehall'&&host.BoxScenes?.current==='gamehall'&&
    owner.account===p?.account&&owner.server===p.server&&p.scene===owner.scene;
}
async function request(body){
  const stop=new AbortController(),cancel=()=>stop.abort(),timer=setTimeout(cancel,3300);
  life.signal.addEventListener('abort',cancel,{once:true});
  try{
    return await window.BoxAPI.request('/api/duel-blocks'+(body?'/action':''),{
      signal:stop.signal,adoptProfile:false,...(body?{method:'POST',body}:{})
    });
  }finally{clearTimeout(timer);life.signal.removeEventListener('abort',cancel);}
}
function notify(text,warn=false){
  $('notice').textContent=text;$('notice').classList.toggle('warn',warn);
  noticeUntil=performance.now()+2600;
}
function make(tag,text){
  const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;
}
function ledger(id){
  $(id).replaceChildren(make('b',model.wins+' 胜'),make('b',model.losses+' 负'),make('b',model.draws+' 平'));
}
function drawLobby(){
  const list=$('waiting'),key=JSON.stringify(model.waiting.map(v=>[v.roomId,v.name,v.host]));
  ledger('ledger');$('recent').hidden=!model.last;
  $('create').disabled=!model.available||view.offline||view.locked;
  if(key!==rowsKey){
    rowsKey=key;list.replaceChildren();
    if(!model.waiting.length)list.append(make('em','还没有人开桌'));
    for(const item of model.waiting){
      const row=make('div'),name=make('span'),join=make('button','加入');
      name.append(make('b',item.name),make('small','盒号 '+item.host));
      join.setAttribute('aria-label','加入'+item.name+'的桌子');
      join.onclick=()=>{if(join.isConnected)channel.act('join',item.roomId);};
      row.append(name,join);list.append(row);
    }
  }
  for(const btn of list.querySelectorAll('button'))btn.disabled=$('create').disabled;
}
function drawSeat(id,p,hide){
  const side=$(id),g=p?.game;
  side.querySelector('b').textContent=p?.name||'空位';
  side.querySelector('strong').textContent=g?'操作 '+p.played+' 块':'未开始';
  draw(side,hide?null:g);
}
function visibleRoom(){return model?.room||(showLast?model?.last:null);}
function paint(next,flags){
  const old=model?.room;
  if(old&&next?.last?.roomId===old.roomId&&!next.room)showLast=true;
  if(next?.room)showLast=false;
  model=next;view=flags;
  tracker.sync(next,flags.offline||flags.locked);
  if(asked&&asked!==model?.room?.roomId)confirm.close();
  $('retry').hidden=!flags.offline;
  const room=visibleRoom();
  $('lobby').hidden=!model||!!room;$('match').hidden=!room;
  if(!model)return;
  if(!room)drawLobby();
  else{
    if(room.status==='playing'&&old?.status!=='playing'&&guide.open)guide.close();
    const who=model.account,[me,peer]=seats(room,who);
    const done=room.status==='closed',away=!done&&!model.available;
    const hide=room.status==='playing'&&!flags.armed&&flags.clock<room.startsAt;
    drawSeat('me',me,hide);drawSeat('peer',peer,hide);
    $('myLines').textContent=(me.game?.lines||0)+' 行';
    $('theirLines').textContent=(peer?.game?.lines||0)+' 行';
    $('chair').hidden=away||room.status!=='waiting';
    $('summary').hidden=!done;
    $('gamepad').hidden=away||room.status!=='playing';
    $('away').hidden=!away;
    if(done){
      const verdict=result(room,who);
      $('outcome').textContent=verdict.outcome;
      $('reason').textContent=verdict.reason;ledger('total');
    }
    if(away)$('where').textContent='还没连到原桌。请回第 '+room.server+' 站游戏大棚，或放弃这桌。';
    for(const id of ['leave','cancel','exit','abandon'])$(id).disabled=flags.offline||flags.locked;
    for(const btn of controls)btn.disabled=flags.locked||!channel.playing();
    if(!channel.playing())stopHold();
  }
  tick();
}
function tick(){
  if(!here()){close();return;}
  const room=visibleRoom(),t=channel.clock(),state=phase(room,t);
  let hint=model?.available?'本机双人赛 · 不发盒币，单人计分请点左边的原机':'等游戏大棚连好才能入桌';
  if(room){
    let number='',label='';
    if(state==='closed'){
      number='完';label='本局';
      hint='第 '+room.server+' 站 · 左边是你，右边是对手。战绩按本人累计。';
    }else{
      hint='关窗后计时继续，断线 15 秒内可回原桌。';
      if(state==='waiting'){
        number=remaining(room.createdAt+120000,t);label='等候秒数';
      }else{
        number=state==='ready'?remaining(room.startsAt,t):remaining(room.endsAt,t);
        label=state==='ready'?'准备':state==='settling'?'核对中':'剩余秒数';
        const [me,peer]=seats(room,model.account);
        $('help').textContent=state==='ready'?'左边是你，准备接方块！':
          state==='settling'?'正在核对消行和胜负…':
          me.played<3?'还要操作 '+(3-me.played)+' 块，才能计胜负':
          peer.played<3?'等对手再操作 '+(3-peer.played)+' 块':'先堆到顶就输，争取多消几行！';
        if(state==='settling')for(const btn of controls)btn.disabled=true;
      }
    }
    $('status').textContent=label;$('time').textContent=number;
  }
  if(model&&!view?.offline&&performance.now()>=noticeUntil){
    $('notice').textContent=hint;$('notice').classList.remove('warn');
  }
}
const tracker=createTracker({
  owner,here,
  read:()=>window.BoxAPI.request('/api/box-record',{signal:life.signal,adoptProfile:false}),
  update:text=>{$('track').hidden=!text;$('progress').textContent=text||'';},
  visit:()=>host.postMessage({type:'box-world:journey-go',rule:'boxRecord',destination:'board',
    target:{account:owner.account,scene:owner.scene,server:owner.server}},location.origin)
});
$('board').onclick=tracker.go;
const channel=createChannel({owner,here,request,notify,paint});
function close(){
  if(life.signal.aborted)return;
  channel.close();clearInterval(clockTimer);stopHold();life.abort();
}
function ask(){
  if(!model?.room||confirm.open||guide.open)return;
  stopHold();asked=model.room.roomId;confirm.showModal();$('stay').focus();
}
$('leave').onclick=$('cancel').onclick=$('abandon').onclick=ask;
$('exit').onclick=()=>{channel.act('leave',asked);confirm.close();};
$('stay').onclick=()=>confirm.close();
confirm.onclose=()=>{asked=null;};
$('rules').onclick=()=>{stopHold();guide.showModal();};
guide.querySelector('button').onclick=()=>guide.close();
$('create').onclick=()=>channel.act('create');
$('recent').onclick=()=>{if(!model?.last||model.room)return;showLast=true;paint(model,view);};
$('again').onclick=()=>{showLast=false;paint(model,view);channel.refresh();};
$('retry').onclick=$('refresh').onclick=channel.refresh;
function stopHold(){
  if(!hold)return;
  clearTimeout(hold.timer);hold.btn.classList.remove('pressed');hold=null;
}
function press(btn){
  if(btn.disabled||guide.open||confirm.open||!channel.playing())return;
  stopHold();
  const key=btn.dataset.key;
  btn.classList.add('pressed');channel.key(key);
  hold={btn};
  if(['left','right','down'].includes(key)){
    function repeat(){
      if(!hold||hold.btn!==btn||!channel.playing()){stopHold();return;}
      channel.key(key);hold.timer=setTimeout(repeat,122);
    }
    hold.timer=setTimeout(repeat,290);
  }
}
for(const btn of controls){
  btn.onpointerdown=event=>{
    if(event.button!==0||!event.isPrimary)return;
    event.preventDefault();btn.setPointerCapture(event.pointerId);press(btn);
  };
  btn.onpointerup=btn.onpointercancel=btn.onlostpointercapture=stopHold;
  btn.onclick=event=>{if(event.detail===0){press(btn);stopHold();}};
  btn.oncontextmenu=event=>event.preventDefault();
}
window.addEventListener('keydown',event=>{
  if(guide.open||confirm.open||event.altKey||event.ctrlKey||event.metaKey)return;
  const key=keyMap[event.code];
  if(!key||!channel.playing()||(event.code==='Space'&&event.target?.matches?.('button')))return;
  event.preventDefault();
  if(!event.repeat)press(controls.find(btn=>btn.dataset.key===key));
});
window.addEventListener('keyup',event=>{if(hold&&keyMap[event.code]===hold.btn.dataset.key)stopHold();});
window.addEventListener('blur',stopHold);
window.addEventListener('pagehide',close,{once:true});
document.addEventListener('visibilitychange',()=>{stopHold();if(!document.hidden)channel.refresh();});
window.BoxDuelBlocks={close};
if(here()){
  $('station').textContent='游戏大棚 · 第 '+owner.server+' 站';
  for(const type of ['box:logout','box:scenechanged','box:profile']){
    host.addEventListener(type,()=>{if(type==='box:logout'||!here())close();},{signal:life.signal});
  }
  window.focus();channel.refresh();clockTimer=setInterval(tick,180);
}else notify('请从游戏大棚进入。',true);
