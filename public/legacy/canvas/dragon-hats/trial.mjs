import {hats,verbs,art,saved,valid} from './trial-state.mjs?v=video-768';

const $=s=>document.querySelector(s),host=window.parent,init=host!==window&&host.BoxAPI?.getProfile?.();
const actor=init&&{account:init.account,server:init.server,scene:init.scene},key='dragon-trial-v1/'+actor?.account;
const life=new AbortController(),choices=new Map();
let v=null,id='10225',dir=0,prompt='',order=null,busy=false,closed=false,retry=false;
function here(){
  const p=host.BoxAPI?.getProfile?.();
  return !closed&&!!actor&&p?.account===actor.account&&p.server===actor.server&&p.scene===actor.scene&&
    host.BoxScenes?.current===actor.scene;
}
function close(){
  if(closed)return;
  closed=true;life.abort();
  for(const type of ['box:scenechanged','box:profile'])host.removeEventListener(type,changed);
  host.removeEventListener('box:logout',close);
}
function exit(){
  if(!closed&&host!==window)host.postMessage({type:'box-world-close-game'},location.origin);
  close();
}
function changed(){if(!here())exit();}
function held(){
  try{
    const raw=JSON.parse(sessionStorage.getItem(key));
    if(saved(raw,actor.account))return raw;
  }catch{}
  return null;
}
function clear(){
  if(order&&held()?.requestId===order.requestId)try{sessionStorage.removeItem(key);}catch{}
  order=null;
}
function el(tag,text){
  const item=document.createElement(tag);item.textContent=text;return item;
}
function note(text){$('#feedback').textContent=text;}
function pose(){
  const model=$('#model'),a=art(id,dir);
  model.src=a.src;model.classList.toggle('flip',a.mirror);
  const face=['正面','右前','右侧','右后','背面','左后','左侧','左前'][dir];
  model.alt=hats[id]+' · '+face;$('#direction').textContent=face+'预览';
}
function select(next){
  if(busy||order||!here()||!v||retry)return;
  id=next;dir=0;prompt='';draw();note('可以用左右箭头看看八个方向，预览不会变身。');
}
for(const [num,name] of Object.entries(hats)){
  const button=el('button',''),img=el('img',''),label=el('span','');
  img.alt='';img.src=art(num,0).src;label.append(el('b',name),el('small',num));
  button.append(img,label);button.dataset.hat=num;
  button.onclick=()=>select(num);
  choices.set(num,button);$('nav').append(button);
}
function turn(n){dir=(dir+n+8)%8;pose();}
$('#left').onclick=()=>turn(-1);
$('#right').onclick=()=>turn(1);
$('#exit').onclick=exit;
$('#refresh').onclick=()=>{if(!busy&&here())load();};
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();if(prompt&&!busy)cancel();else exit();}
  if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();turn(e.key==='ArrowLeft'?-1:1);}
});
function say(title,lead,...lines){
  $('#summary').replaceChildren(el('h2',title),el('strong',lead),...lines.map(text=>el('p',text)));
}
function btn(key,text,fn,primary=false){
  const b=el('button',text);
  b.dataset.do=key;b.disabled=busy;
  if(primary)b.className='primary';
  b.onclick=()=>{if(!busy&&here()&&b.isConnected)fn();};
  $('#controls').append(b);
}
function cancel(){prompt='';draw();note('已取消，借戴和原装扮都没有改变。');}
const instruction={
  borrow:'一次只能借一顶。借到后还要主动戴上，归还后可换另一顶。',
  wear:'同场的小盒子会看到你变身。原来的帽子会保留，换帽后龙帽自动卸下。',
  remove:'恢复原装扮，龙帽仍借在手里，随时可以再戴。',
  return:'若还戴着，会同时卸下。以后可以回来重借。'
};
function confirm(action){
  prompt=action;draw();note('只在本机试戴，确认前随时可取消。');
  $('[data-do="cancel"]')?.focus();
}
function draw(){
  $('#refresh').disabled=busy;$('#controls').replaceChildren();
  for(const [num,b] of choices){
    b.disabled=busy||!!order||!v||retry||!!prompt;
    b.setAttribute('aria-pressed',String(num===id));
    if(v?.loan===num)b.dataset.loan=v.wearing?'已戴':'已借';else delete b.dataset.loan;
  }
  pose();
  if(!v||retry){
    say('龙族试帽间',busy?'正在核对借戴记录…':'尚未确认本人的记录','请等场景连好再试。');
    if(!busy)btn('retry','重读记录',()=>load(),true);
    return;
  }
  const name=hats[id];
  if(order){
    say('请核对原单','第 '+order.server+' 站 · '+verbs[order.action]+hats[order.id]+'款',
      '只查询这笔记录，不会重复操作。','核对后显示当前借戴状态。');
    btn('check','核对原单',()=>load({action:'check',requestId:order.requestId}),true);
  }else if(prompt){
    say('确认'+verbs[prompt]+name+'款？','第 '+v.server+' 站 · '+id,instruction[prompt]);
    btn('cancel','取消',cancel);btn('confirm','确认'+verbs[prompt],()=>act(prompt),true);
  }else if(v.loan&&v.loan!==id){
    say('龙族之帽 · '+name,'预览中 · '+id,'你还借着'+hats[v.loan]+'款。','先归还它，再来借这一顶。');
    btn('held','回到'+hats[v.loan]+'款',()=>select(v.loan),true);
  }else if(!v.loan){
    say('龙族之帽 · '+name,'戴上就能变身为'+name+'哦。',instruction.borrow,
      v.canWear?'离开或换站后，仍可从背包继续。':'试戴前请先卸下变身装扮或交通工具。');
    btn('borrow','借用'+name+'款',()=>confirm('borrow'),true);
  }else{
    say('龙族之帽 · '+name,v.wearing?'已戴上 · '+id:'已借用 · '+id,
      v.wearing?'回到场景走一走，转个身看看吧。':v.canWear?'现在可以戴上，和小伙伴一起散步。':'先在背包卸下原变身装扮或交通工具。',
      v.wearing?'卸下后恢复原装扮，换帽也会卸下。':'原来的帽子仍在背包里。');
    btn('return','归还',()=>confirm('return'));
    if(v.wearing)btn('remove','卸下',()=>confirm('remove'));
    if(v.wearing)btn('walk','去走走',exit,true);
    else if(v.canWear)btn('wear','戴上变身',()=>confirm('wear'),true);
    else btn('leave','回场景换装',exit,true);
  }
}
function act(action){
  if(!here()||busy||order||!v||action!==prompt)return;
  const requestId=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  order={...actor,requestId,action,id,version:v.version+1};
  try{sessionStorage.setItem(key,JSON.stringify(order));}catch{}
  load({action,id,ticket:v.ticket,requestId,confirmed:true});
}
async function load(body){
  if(!here()||busy)return;
  prompt='';busy=true;retry=false;draw();
  note('正在核对本人的记录…');
  try{
    const packet=await window.BoxAPI.request('/api/dragon-hats'+(body?'/action':''),{
      method:body?'POST':'GET',body,signal:life.signal,adoptProfile:false
    });
    if(!here())return;
    if(!valid(packet,actor,v,body,order))throw Error();
    if(packet.profile)host.BoxAPI.adopt(packet.profile);
    v=packet.dragonHats;
    if(body){
      const r=packet.receipt;
      clear();note((body.action==='check'?'已核对':'已确认')+'第 '+r.server+' 站的记录，'+verbs[r.action]+hats[r.id]+'款。当前在第 '+v.server+' 站。');
    }else note(order?'有一笔操作尚待核对。':'试戴随时可还，换站或重新进入后仍可继续。');
    id=order?.id||v.loan||id;
  }catch(e){
    if(!here())return;
    if(order&&body&&(body.action==='check'?e.code==='DRAGON_MISSING':
      e.status>=400&&e.status<500)){
      clear();retry=true;note('本次操作尚未确认，请重读记录再决定。');
    }else{
      retry=!v||!order;
      note(order?'回单尚未确认，请核对原单。':'读取失败，请核对当前站点后重试。');
    }
  }finally{
    busy=false;if(here())draw();
  }
}
window.addEventListener('pagehide',close,{once:true});
if(here()){
  host.addEventListener('box:logout',close);
  for(const type of ['box:scenechanged','box:profile'])host.addEventListener(type,changed);
  order=held();load();
}else{
  draw();note('请从游戏里的公民背包进入。');
}
