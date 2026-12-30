import {tasks,saved,valid} from './record-state.mjs?v=video-755';

const q=id=>document.getElementById(id),host=window.parent,initial=host!==window&&host.BoxAPI?.getProfile?.();
const actor=initial&&{account:initial.account,scene:initial.scene,server:initial.server};
const key='box:record:'+actor?.account,controller=new AbortController(),path='/api/box-record';
let current=null,busy=false,closed=false,order=null,notice='';
function here(){
  const p=host.BoxAPI?.getProfile?.();
  return !!actor&&!closed&&actor.account===p?.account&&p.server===actor.server&&p.scene==='2'&&
    host.BoxScenes?.current==='2'&&!p.visitOwner&&p.visitTeamId==null;
}
function close(){
  if(closed)return;
  closed=true;controller.abort();
  for(const e of ['box:profile','box:scenechanged'])host.removeEventListener(e,moved);
  host.removeEventListener('box:logout',close);
  window.removeEventListener('keydown',keys);
}
function leave(){
  if(!closed&&host!==window)host.postMessage({type:'box-world-close-game'},location.origin);
  close();
}
function moved(){if(!here())leave();}
function keys(e){if(e.key==='Escape'){e.preventDefault();leave();}}
function savedOrder(){
  try{const p=JSON.parse(sessionStorage.getItem(key));return saved(p,actor.account)?p:null;}catch{return null;}
}
function clear(){
  if(order&&savedOrder()?.requestId===order.requestId)try{sessionStorage.removeItem(key);}catch{}
  order=null;
}
function go(index){
  if(!here()||busy||order||index!==current.step||index>current.openThrough||!tasks[index-1])return;
  host.postMessage({type:'box-world:journey-go',rule:'boxRecord',destination:tasks[index-1].key,target:actor},location.origin);
}
function button(label,fn,cls=''){
  const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;
  b.onclick=()=>{if(!busy&&here()&&b.isConnected)fn();};return b;
}
function card(label,name,info,result,buttons=[]){
  q('label').textContent=label;q('name').textContent=name;q('info').textContent=info;
  q('result').textContent=result;q('actions').replaceChildren(...buttons);
}
function choose(){
  if(order||current.step!==0)return;
  card('乐翻翻 · 准备好了吗？','接下盒子吉尼斯','从接下任务后新开的一局开始算。以前的成绩和道具不会补进这次挑战。','报名免费，五项依次完成。',[
    button('再想想',()=>view()),button('确认接任务',()=>write('enroll'),'primary')]);
}
function flag(i){
  if(i>current.openThrough)return '后续';
  if(i<current.step)return '已通过';
  if(i===current.step)return '挑战中';
  return current.step?'待解锁':'待报名';
}
function row(t,i,selected){
  const b=button('',()=>{notice='';view(i);},i<current.step?'done':i>current.openThrough?'next':'');
  b.setAttribute('aria-current',String(i===selected));b.dataset.task=t.key;
  for(const [tag,text] of [['span',i],['b',t.name],['small',flag(i)]]){
    const el=document.createElement(tag);el.textContent=text;b.appendChild(el);
  }
  return b;
}
function finish(){
  card('乐翻翻','五项挑战完成','五关成绩已记下，可以逐项查看。','请回来找乐翻翻。');
}
function view(index){
  const v=current;
  const selected=index||(v.step>5?0:v.step||1);
  q('tasks').replaceChildren(...tasks.map((t,i)=>row(t,i+1,selected)));
  const first=v.history[0];
  q('history').textContent=first?'第 '+first.server+' 站接任务 · 现处第 '+v.server+' 站　已过 '+Math.min(v.step-1,5)+' 关':
    '本机重温 · 五关按顺序挑战，先接任务再开局';
  if(order){
    card('第 '+order.server+' 站 · 原单','回单待核对','请先查这张单。核对不会重新报名，也不会更改已有成绩。','此次操作尚未确认。',[
      button('核对原单',()=>load({action:'check',requestId:order.requestId}),'primary')]);return;
  }
  if(!selected)return finish();
  const t=tasks[selected-1],active=selected===v.step&&selected<=v.openThrough;
  const label='第 '+selected+' 关 · '+t.place;
  const score=v.progress[t.key],buttons=[];
  let extra=(selected<3?'单局最高 ':'当前进度 ')+score+' / '+t.goal+' '+t.unit;
  let info=t.help;
  if(v.step===0){
    buttons.push(button('接任务',choose,'primary'));
    extra='目标 '+t.goal+' '+t.unit+'　·　先从第一关开始';
  }else if(active){
    buttons.push(button(t.go,()=>go(selected),'primary'));
    if(t.key==='zuma'&&v.series)extra+='\n上局第 '+v.series.level+' 关 '+v.series.score+' 分，连关 '+v.series.sum+' 分';
    if(notice)extra=notice;
  }else if(selected<v.step){
    extra='已通过　'+extra;
    buttons.push(button('查看当前进度',()=>view(),'primary'));
  }else if(selected<=v.openThrough){
    extra='目标 '+t.goal+' '+t.unit+'　·　先完成第 '+v.step+' 关';
    buttons.push(button('查看当前进度',()=>view(),'primary'));
  }
  if(selected>v.openThrough){
    info='后续挑战暂未开放。可以点左边的关卡，查看已经完成的成绩。';
    extra='目标 '+t.goal+' '+t.unit+'　·　暂不记进度';
  }
  card(label,t.name,info,extra,buttons);
}
function write(action){
  if(!here()||busy||order)return;
  const requestId=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  order={account:actor.account,server:actor.server,action,requestId};
  try{sessionStorage.setItem(key,JSON.stringify(order));}catch{}
  load({action,requestId,ticket:current.ticket,confirmed:true});
}
async function load(body){
  if(!here()||busy)return;
  busy=true;q('refresh').disabled=true;
  q('tasks').replaceChildren();card('乐翻翻','正在核对…','正在查看本人的进度。','');
  try{
    const data=await window.BoxAPI.request(path+(body?'/action':''),{
      method:body?'POST':'GET',body,signal:controller.signal,adoptProfile:false});
    if(!here())return;
    if(!valid(data,actor,current,body,order))throw Error('没有核对上这张挑战单。');
    current=data.record;notice='';
    if(body){
      clear();
      notice=(body.action==='check'?'已核对原单':'已接任务')+' · 第 '+data.receipt.server+' 站';
    }else order=savedOrder();
    view();
  }catch(e){
    if(!here())return;
    if(body&&e.status>=400&&e.status<500&&(body.action!=='check'||e.code==='RECORD_MISSING'))clear();
    if(current&&order)view();
    else card('乐翻翻','记录暂未确认','请刷新进度，核对本人当前挑战。',e.message||'暂时没连上，请稍后再试。');
  }finally{busy=false;q('refresh').disabled=false;}
}
q('exit').onclick=leave;
q('refresh').onclick=()=>load();
if(here()){
  for(const type of ['box:profile','box:scenechanged'])host.addEventListener(type,moved);
  host.addEventListener('box:logout',close);
  window.addEventListener('keydown',keys);
  window.addEventListener('pagehide',close,{once:true});window.BoxSceneCounter={close};
  load();
}else card('乐翻翻','请先到 BOX 乐园','在乐园找乐翻翻查看进度。','');
