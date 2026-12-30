import {valid,saved,recorder} from './agua-state.mjs?v=video-754';
import {stage} from './agua-stage.mjs?v=video-754';

const host=window.parent;
const original=host!==window&&host.BoxAPI?.getProfile?.();
const owner=original&&{account:original.account,scene:original.scene,server:original.server};
const path='/api/agua-jump',key='box:agua-jump:'+owner?.account;
const q=id=>document.getElementById(id),display=stage(document),abort=new AbortController();
let closed=false,busy=false,record=null,unknown=null,match=null,tick=0;
function here(){
  const p=host.BoxAPI?.getProfile?.();
  return !closed&&owner&&p?.account===owner.account&&p.server===owner.server&&owner.scene==='7'&&
    p.scene==='7'&&host.BoxScenes?.current==='7'&&!p.visitOwner&&p.visitTeamId==null;
}
function close(){
  if(closed)return;
  closed=true;match=null;cancelAnimationFrame(tick);abort.abort();
  for(const type of ['box:profile','box:scenechanged'])host.removeEventListener(type,moved);
  host.removeEventListener('box:logout',close);
  window.removeEventListener('keydown',keydown);
}
function leave(){
  if(!closed&&host!==window)host.postMessage({type:'box-world-close-game'},location.origin);
  close();
}
function moved(){if(!here())leave();}
function fromStore(){
  try{const p=JSON.parse(sessionStorage.getItem(key));if(saved(p,owner.account))return p;}catch{}
  return null;
}
function remember(order){
  unknown=order;
  try{sessionStorage.setItem(key,JSON.stringify(order));}catch{}
}
function clear(order){
  if(order&&fromStore()?.requestId===order.requestId)try{sessionStorage.removeItem(key);}catch{}
  unknown=null;
}
function show(title,help,buttons=[],result=null){
  q('playing').hidden=true;q('notice').hidden=false;
  display.idle(result);q('best').textContent=record?.best??0;
  q('heading').textContent=title;q('details').textContent=help;
  const slot=q('actions');slot.replaceChildren();
  for(const [label,fn,cls] of buttons){
    const b=document.createElement('button');b.type='button';b.textContent=label;b.className=cls||'';
    b.onclick=()=>{if(b.isConnected&&!busy&&here())fn();};
    slot.appendChild(b);
  }
}
const back=['返回湿地',leave],again=['重读成绩',()=>load()],cancel=['放弃本局',()=>send('cancel')];
function lobby(receipt,checked=false){
  const r=receipt||record?.last;
  if(unknown){
    show('这张跳绳单还没核对','第 '+unknown.server+' 站的'+({start:'开局',cancel:'放弃',finish:'成绩'})[unknown.action]+'单。\n查单不会重开或再次提交成绩。',[back,['核对原单',()=>load({action:'check',requestId:unknown.requestId},unknown),'primary']]);
    return;
  }
  if(record.active){
    show(checked?'已核对原单 · 尚有一局未结束':'上次跳绳还没结束','第 '+record.active.server+' 站开局。离开后无法续跳。\n放弃不计分，或等两分钟后重读成绩。',[again,cancel]);return;
  }
  const result=r?.result;
  const play=[back,[record.version?'再跳一次':'开始挑战',()=>send('start'),'primary']];
  if(result){
    play.splice(1,0,['去乐翻翻',()=>host.postMessage({
      type:'box-world:journey-go',rule:'boxRecord',destination:'board',target:owner
    },location.origin)]);
    const prefix=checked?'原单已核对 · ':'';
    const detail='第 '+r.server+' 站 · 跳对 '+result.hits+' 次，共 '+result.score+' 分。';
    show(prefix+(result.cleared?'达到 1000 分啦！':'再接再厉！'),detail+'\n'+(result.cleared?'达标了，要试试满分 1200 吗？':'一局内跳对 20 次就能达标。'),play,result);
    return;
  }
  const title=r?.action==='cancel'?'已放弃本局，未计分':r?'上次跳绳已过期':'一起跳到 1000 分！';
  show(title,'光球进入黄圈时，按空格或点「跳！」。\n一跳 50 分，后面会加快。不用借绳，没有额外奖励。',play);
}
function send(action,offsets){
  if(busy||!here()||unknown||!record)return;
  const requestId=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  const roundId=action==='start'?requestId:record.active?.roundId;
  const body={requestId,action,ticket:record.ticket};
  if(action!=='start')body.roundId=roundId;
  if(action==='finish')body.offsets=offsets;
  const order={account:owner.account,server:owner.server,requestId,roundId,action};
  remember(order);return load(body,order);
}
async function load(body,order){
  if(busy||!here())return;
  const action=body?.action;busy=true;
  show(action==='finish'?'最后一拍！':'阿瓜来了…',action==='finish'?'正在核对本局起跳记录。':'正在查看湿地记录。');
  try{
    const packet=await window.BoxAPI.request(path+(body?'/action':''),{method:body?'POST':'GET',body,adoptProfile:false,signal:abort.signal});
    if(!here())return;
    if(!valid(packet,owner,record,body,order))throw Error('没能核对这局的记录。');
    record=packet.jump;
    if(body)clear(order);else unknown=fromStore();
    if(action==='start')start(record.active);
    else lobby(packet.receipt,action==='check');
  }catch(error){
    if(!here())return;
    if(body&&error.status>=400&&error.status<500&&(action!=='check'||error.code==='AGUA_MISSING')){
      clear(order);show('请重新查看湿地记录',error.message,[back,again]);return;
    }
    if(unknown)lobby();
    else show('暂时没连上阿瓜','记录没有核对好，请稍后再试。',[back,again]);
  }finally{busy=false;}
}
function start(round){
  q('notice').hidden=true;q('playing').hidden=false;q('actions').replaceChildren();
  q('jump').focus();
  match={round,clock:performance.now(),attempt:recorder(round),pressed:null};
  function frame(){
    if(!match||!here())return;
    const ms=performance.now()-match.clock;
    display.tick(ms,round.beats,match.attempt.progress,match.pressed);
    if(ms>round.durationMs+320){
      const offsets=match.attempt.offsets;match=null;
      send('finish',offsets);
    }else tick=requestAnimationFrame(frame);
  }
  tick=requestAnimationFrame(frame);
}
function press(){
  if(!match||!here()||document.hidden)return;
  const event=match.attempt.press(performance.now()-match.clock);
  if(event)match.pressed=event;
}
function keydown(e){
  if(e.isComposing||e.altKey||e.metaKey||e.ctrlKey)return;
  if(e.key==='Escape'){e.preventDefault();leave();return;}
  if(match&&(e.code==='Space'||e.key===' ')){
    e.preventDefault();if(!e.repeat)press();
  }
}
q('jump').onpointerdown=e=>{
  if(e.button!==0||e.isPrimary===false)return;
  e.preventDefault();press();
};
q('jump').onclick=e=>{if(e.detail===0)press();};
q('stop').onclick=()=>{
  if(!match||!here())return;
  cancelAnimationFrame(tick);match=null;send('cancel');
};
function init(){
  if(!here()){show('请去干巴巴湿地','在湿地找到阿瓜，选择「本机跳绳」。');return;}
  for(const type of ['box:profile','box:scenechanged'])host.addEventListener(type,moved);
  host.addEventListener('box:logout',close);
  window.addEventListener('keydown',keydown);
  window.addEventListener('pagehide',close,{once:true});
  window.BoxSceneCounter={close};
  load();
}
if(q('actor').complete)init();else window.addEventListener('load',init,{once:true});
