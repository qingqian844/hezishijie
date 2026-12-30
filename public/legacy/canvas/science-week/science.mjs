import {calendar,labels,names,saved,valid} from './science-state.mjs?v=video-761';

const host=window.parent,initial=host!==window&&host.BoxAPI?.getProfile?.();
const actor=initial&&{account:initial.account,server:initial.server,scene:initial.scene};
const key='box:science-week:'+actor?.account,path='/api/science-week';
const q=id=>document.getElementById(id),page=q('page'),tray=q('buttons'),life=new AbortController();
const date=d=>d.slice(5).replace('-','/');
const row=()=>v.days[day-1];
let v=null,day=1,busy=false,closed=false,order=null,clock=0,notice='';
function here(){
  const p=host.BoxAPI?.getProfile?.();
  return !closed&&!!actor&&actor.scene==='1'&&p?.account===actor.account&&p.server===actor.server&&p.scene==='1'&&
    host.BoxScenes?.current==='1'&&!p.visitOwner&&p.visitTeamId==null;
}
function close(){
  if(closed)return;
  closed=true;life.abort();window.removeEventListener('keydown',keys);
  host.removeEventListener('box:logout',close);
  for(const type of ['box:profile','box:scenechanged'])host.removeEventListener(type,moved);
}
function leave(){
  if(host!==window&&!closed)host.postMessage({type:'box-world-close-game'},location.origin);
  close();
}
function keys(e){if(e.key==='Escape'){e.preventDefault();leave();}}
function moved(){if(!here())leave();}
function stored(){
  try{
    const x=JSON.parse(sessionStorage.getItem(key));
    if(saved(x,actor.account))return x;
  }catch{}
  return null;
}
function forget(){
  if(order&&stored()?.requestId===order.requestId)try{sessionStorage.removeItem(key);}catch{}
  order=null;
}
function el(tag,text,cls=''){
  const e=document.createElement(tag);e.textContent=text;e.className=cls;return e;
}
function button(text,fn,cls='',disabled=false){
  const b=el('button',text,cls);b.type='button';b.disabled=disabled;
  b.onclick=()=>{if(b.isConnected&&here()&&!busy&&!b.disabled)fn();};
  return b;
}
function action(text,fn,main=false,disabled=false){
  const b=button(text,fn,main?'start':'',disabled);tray.append(b);return b;
}
function write(...parts){
  page.replaceChildren(...parts);tray.replaceChildren();
}
function note(text){q('note').textContent=text;}
const chalk=s=>el('span',s,'chalk');
const title=s=>el('h2',s);
const detail=s=>el('p',s);
function materials(){
  write(chalk('2010 年 12 月 · 闭幕旧闻'),title('那一周，谁戴上了知道达人帽？'),
    detail('当年有 93 人报名，13 人获得知道达人帽。前八名有机会获邀担任版主。'),
    detail('本机重温保留一周七场和五科问答。试题、达标规则和帽子造型为本机设计，不授予论坛权限。'));
  action('回到赛程',()=>draw(),true);
}
function prize(){
  q('stats').textContent='交卷 '+v.submitted+' 天　答对 '+v.correct+' 题';
  const slot=q('prize'),p=v.prize;
  slot.replaceChildren();
  if(order)return;
  if(p.held){
    const held=host.BoxAPI.getProfile()?.inventory?.caps?.some(c=>String(c?.[0])==='10036');
    if(held)slot.append(button('去背包查看',()=>{
      host.postMessage({type:'box-world:journey-go',rule:'scienceWeek',destination:'10036',target:actor},location.origin);
    }));
    else slot.textContent='已持有 · 请核对寄售和背包';
  }else if(p.claimed)slot.textContent='已经领过一顶';
  else if(v.canClaim)slot.append(button('领取帽子',confirmPrize));
  else if(p.full&&v.qualified)slot.textContent='请先留一个盒帽空位';
  else slot.textContent=v.qualified?'请重新核对':'达标后手动领取';
}
function confirmPrize(){
  if(!v.canClaim||order)return;
  write(chalk('辅导员 · 核对周成绩'),title('领取一顶知道达人帽？'),
    detail(date(v.week)+' 开始的这一周，你交卷 '+v.submitted+' 天，累计答对 '+v.correct+' 题。'),
    detail('每人共可领取一顶。帽子放进公民背包，原来的装扮保持不变。'));
  action('再想想',()=>draw());action('确认领取',()=>send('claim'),true);
}
function ready(){
  const s=row();
  write(chalk(names[day-1]+' · 五科试卷'),title('五道题都锁好了'),
    detail('交卷后才算完成今天这一场，也才能查看答案和每题的讲解。'),
    detail('本周结束前都可以交这张卷。'));
  action('交卷看成绩',()=>send('submit'),true);
}
function question(){
  const item=row().question;
  let pick=-1;
  const group=el('div','','choice');
  write(chalk(names[day-1]+'　'+item.subject+'　第 '+item.index+' / 5 题'),el('h3',item.prompt),group);
  const submit=action('锁定答案',()=>send('answer',pick),true,true);
  for(const [i,option]of item.options.entries()){
    const b=button('ABC'[i]+'　'+option,()=>{
      pick=i;
      for(const [j,other]of [...group.children].entries())other.setAttribute('aria-pressed',String(i===j));
      submit.disabled=false;note('可以改选。锁定后不能修改，五题都答完再交卷。');
    });
    b.setAttribute('aria-pressed','false');group.append(b);
  }
}
function review(i){
  const r=row().review[i];
  const answer=r.correct?'答对啦！　'+r.options[r.answer]:
    '你选了 '+r.options[r.choice]+'　正确答案是 '+r.options[r.answer];
  write(chalk(names[day-1]+' · '+r.subject+'　讲解 '+(i+1)+' / 5'),el('h3',r.prompt),
    el('p',answer,'answer'),el('p',r.why,'why'));
  action('上一题',()=>review(i-1),false,i===0);
  action('回看成绩',()=>draw());
  action('下一题',()=>review(i+1),true,i===4);
}
function summary(){
  const d=row(),list=el('div','','steps');
  for(const r of d.review)list.append(el('b',r.subject+(r.correct?' ✓':' ×')));
  write(chalk(date(d.date)+'　'+names[d.day-1]+' · 已交卷'),title('这一场答对了 '+d.score+' / 5 题'),list,
    detail('本周已交卷 '+v.submitted+' 天，累计答对 '+v.correct+' 题。'+(v.qualified?'本周达标了！':'继续加油！')));
  action('逐题讲解',()=>review(0),true);
}
function openDay(){
  const d=row();
  if(d.status==='playing')return question();
  if(d.status==='submitted')return summary();
  if(d.status==='ready')return ready();
  if(d.status==='available'){
    const instructions=!v.enrolled?'先报名，再打开今天的试卷。':'今天可以开一张新卷。';
    write(chalk('中央车站 · 辅导员主持'),title(instructions),
      detail('生物、化学、地理、物理、历史，每科一题。\n北京时间每天一场，只能新开当天的试卷。'),
      detail('开卷后本周都能接着答。周一换新一轮，上周已交的卷仍可回看，达标还能领帽子。'));
    if(!v.enrolled)action('报名本周比赛',()=>send('enroll'),true);
    else action('打开今日试卷',()=>send('open'),true);
    return;
  }
  const msg={
    future:['这一场还没开始','请在 '+date(d.date)+' 当天回来开卷。'],
    missed:['这一天没有开卷','错过的试卷不能补开，看看其他场次吧。'],
    closed:['上周的试卷已封存','当时锁定了 '+d.count+' 题，没有交卷。新一周请重新报名。']
  }[d.status];
  write(chalk(date(d.date)+' · '+names[d.day-1]),title(msg[0]),detail(msg[1]));
  action('回到今天',today,true);
}
function today(){
  if(v.week!==v.currentWeek)return load();
  day=v.weekday;notice='';draw();
}
function draw(){
  const current=v.week===v.currentWeek,tab=q('week');
  q('range').textContent=(current?'本周':'上周')+'　'+date(v.week)+' — '+date(v.days[6].date);
  tab.textContent=current?'看上周':'看本周';tab.disabled=!!order;
  const list=q('schedule');
  list.setAttribute('aria-label',(current?'本周':'上周')+'赛程');
  list.replaceChildren();
  for(const d of v.days){
    const {status}=d;
    const text={submitted:'答对 '+d.score+' 题',missed:'已错过',future:'未开始',available:v.enrolled?'待开卷':'待报名',
      closed:'未交卷',playing:'已答 '+d.count+' 题',ready:'待交卷'}[status];
    const name=names[d.day-1]+' '+date(d.date);
    const b=button('',()=>{day=d.day;notice='';draw();},status==='submitted'?'complete':
      ['future','missed','closed'].includes(status)?'locked':'',!!order);
    b.append(el('span',name),el('small',text));b.dataset.day=d.day;b.setAttribute('aria-current',String(day===d.day));list.append(b);
  }
  prize();
  q('story').disabled=!!order;
  if(order){
    write(chalk('辅导员 · 核对回单'),title(labels[order.action]+'还没核对'),
      detail('第 '+order.server+' 站　'+order.week+' 这一周'+(order.day?'　'+names[order.day-1]:'')),
      detail('请先查原单。核对不会再次交卷、作答或领帽。'));
    note('当前在第 '+v.server+' 站，核对后显示最新赛程。');
    action('核对原单',()=>load({action:'check',requestId:order.requestId}),true);return;
  }
  note(notice||'本机每周重温 · 试题和帽子为本机新作，周一按北京时间换场。');
  openDay();
}
function send(action,choice){
  if(!v||order||busy||!here()||!Object.hasOwn(labels,action))return;
  if(calendar(clock+performance.now()).today!==v.today){load();return;}
  const d=action==='claim'||action==='enroll'?0:day;
  const requestId=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  const body={action,requestId,confirmed:true,week:v.week,day:d,ticket:(d?row():v).ticket};
  if(action==='answer'){
    if(!Number.isInteger(choice)||choice<0||choice>2||!row().question)return;
    body.index=row().question.index;body.choice=choice;
  }
  order={action,requestId,account:actor.account,week:v.week,day:d,server:actor.server,index:body.index??null,choice:body.choice??null};
  try{sessionStorage.setItem(key,JSON.stringify(order));}catch{}
  load(body);
}
async function load(body,week){
  if(!here()||busy)return;
  busy=true;
  for(const k of ['refresh','week','story'])q(k).disabled=true;
  q('schedule').replaceChildren();q('prize').replaceChildren();
  write(chalk('中央车站 · 辅导员'),title('正在核对赛程…'));note('请稍等。');
  try{
    const packet=await window.BoxAPI.request(path+(body?'/action':week?'?week='+encodeURIComponent(week):''),{
      method:body?'POST':'GET',body,signal:life.signal,adoptProfile:false
    });
    if(!here())return;
    if(!valid(packet,actor,v,body,order,week))throw Error('试卷未能核对。');
    if(packet.profile){
      host.BoxAPI.adopt(packet.profile);
      if(!here())return;
    }
    v=packet.science;clock=packet.serverTime-performance.now();
    const r=packet.receipt;
    notice='';
    if(body){
      forget();
      if(body.action==='check')notice='已核对第 '+r.server+' 站的'+labels[r.action]+'单，现处第 '+v.server+' 站。';
      else notice={enroll:'报名成功。请另行打开今天的试卷。',open:'每题先选再锁定，交卷后可看讲解。',answer:'第 '+r.index+' 题已锁定。',submit:'本场已交卷，可以逐题回看。',claim:'知道达人帽已放进背包，尚未更换装扮。'}[r.action];
    }else order=stored();
    day=r?.day&&r.week===v.week?r.day:v.week===v.currentWeek?v.weekday:(v.days.find(a=>a.status==='submitted')?.day||1);
    draw();
  }catch(error){
    if(!here())return;
    if(body&&error.status>=400&&error.status<500&&(body.action!=='check'||error.code==='SCIENCE_MISSING'))forget();
    if(v&&order)draw();
    else{
      write(chalk('中央车站 · 辅导员'),title('请重新核对赛程'),detail(error.message||'连接暂时中断，请重读赛程。'));
      action('查看本周',()=>load(),true);note('变更日期或站台后，请用最新的试卷继续。');
    }
  }finally{busy=false;q('refresh').disabled=false;}
}
q('exit').onclick=leave;
q('refresh').onclick=()=>load(undefined,v?.week===v?.previousWeek?v?.week:undefined);
q('week').onclick=()=>{if(v&&!order)load(undefined,v.week===v.currentWeek?v.previousWeek:undefined);};
q('story').onclick=()=>{if(!busy&&v&&!order&&here()){note('历史人数只作回顾，不计入本机赛程。');materials();}};
if(here()){
  host.addEventListener('box:logout',close);
  for(const type of ['box:profile','box:scenechanged'])host.addEventListener(type,moved);
  window.addEventListener('keydown',keys);
  window.addEventListener('pagehide',close,{once:true});window.BoxSceneCounter={close};
  load();
}else note('请在中央车站找到科普周。');
