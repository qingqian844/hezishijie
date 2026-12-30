import {pages,actors,whereabouts,validPending,select,ready,verify} from './model.mjs?v=video-762';

const by=id=>document.getElementById(id);
const text=(id,s)=>by(id).textContent=s;
const path='/api/father-gift';
const api=parent.BoxAPI,profile=api.getProfile(),entry=location.hash.slice(1);
const target={account:String(profile.account),server:profile.server,scene:parent.BoxScenes.current};
const namespace='box-world.father-gift.'+target.account;
const icon={pandaGod:'../../map/npc/panda.png',ghost:'../mall/assets/wear/ghost.png',cheeseMouse:'mouse.svg',mouseCap:'mouse-cap.svg',
  candy:'candy.svg',sock:'pair.svg',hat:'hat.svg','12832':'cheese.svg',prints:'prints.svg',letter:'letter.svg'};
const options={
  1:[['pandaGod','Panda 神'],['candy','糖果'],['cheeseMouse','奶酪鼠']],
  2:[['candy','糖果'],['12832','奶酪']],
  4:[[2,'脚印 2','prints'],[3,'脚印 3','prints'],[1,'脚印 1','prints']],
  5:[['hat','一顶帽子'],['sock','一双袜子']]
};
const prompts={1:'点选一起来的两位朋友。',2:'选出该带走的那样东西。',4:'按脚印的序号依次点选。',5:'请告诉奶酪鼠，这究竟是什么？'};
const icons=['letter','candy','12832','12832','prints','sock','sock','letter'];
const abort=new AbortController();
let story,pending,busy=false,closed=false,chosen=[],review=null;
function live(){
  const p=api.getProfile(),net=parent.BoxOnline;
  return !closed&&window.frameElement?.isConnected&&net?.ready&&net.room?.scene===target.scene&&
    net.room?.server===target.server&&target.account===String(p?.account)&&target.server===p?.server&&
    target.scene===parent.BoxScenes.current&&!parent.BoxScenes.loading;
}
function message(data){parent.postMessage(data,location.origin);}
function close(){message({type:'box-world-close-game'});}
function save(p){
  pending=p;
  try{if(p)sessionStorage.setItem(namespace,JSON.stringify(p));else sessionStorage.removeItem(namespace);}catch{}
}
try{const p=JSON.parse(sessionStorage.getItem(namespace));if(validPending(p,target.account))pending=p;}catch{}
window.addEventListener('pagehide',()=>{closed=true;abort.abort();});
by('close').onclick=close;
window.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
function button(id,label,run,container='actions'){
  const b=document.createElement('button');
  b.type='button';b.id=id;b.textContent=label;
  b.onclick=()=>{if(!busy&&b.isConnected)run();};
  by(container).append(b);
  return b;
}
function reset(){
  by('actions').replaceChildren();
  by('choices').replaceChildren();
  text('notice','');
  by('folio').hidden=false;
}
function portrait(step,person,prop){
  by('stage').classList.toggle('tree',whereabouts(step)==='pandaGod');
  const img=by('person');
  img.src=icon[person];img.classList.toggle('ghost',person==='ghost');
  img.classList.toggle('mouse',person==='cheeseMouse'||person==='mouseCap');
  by('prop').hidden=!prop;
  if(prop)by('prop').src=icon[prop];
  text('place',actors[whereabouts(step)].location);
}
function block(reason){
  if(closed)return;
  reset();
  by('journal').hidden=true;
  portrait(0,'ghost','letter');
  text('chapter','父亲节礼物');text('title','手记暂时合上了');
  text('copy',reason);text('speaker','小幽灵');text('trail','重新打开可接着查');
  if(live())button('reload',pending?'核对上次回单':'重读手记',start);
  button('leave','先离开',close);
}
function guard(){
  if(live())return true;
  block('当前场景、站台或账号已经变化，请关掉这页，回到现场再打开。');
  return false;
}
function go(destination){
  if(!guard())return;
  message({type:'box-world:journey-go',rule:'father-gift',destination,target});
}
function paintChoices(step){
  const area=by('choices');
  text('notice',prompts[step]);
  area.setAttribute('aria-label',prompts[step]);
  for(const [key,label,art=key] of options[step]){
    const b=button('pick-'+key,'',()=>{
      if(!guard())return;
      const next=select(step,chosen,key);
      chosen=next.selection;text('notice',next.hint);
      for(const [id] of options[step])by('pick-'+id).setAttribute('aria-pressed',String(chosen.includes(id)));
      by('advance').disabled=!ready(step,chosen);
    },'choices');
    const image=new Image(),span=document.createElement('span');
    image.src=icon[art];image.alt='';span.textContent=label;b.append(image,span);
    b.setAttribute('aria-pressed','false');
  }
}
function turn(page){review=page;render();}
function render(note=''){
  if(!guard())return;
  reset();chosen=[];
  const {step,via,history}=story;
  text('count','手记 '+step+' / 8');
  by('meter').replaceChildren(...pages.map((_,i)=>{
    const mark=document.createElement('i');mark.classList.toggle('hit',i<step);return mark;
  }));
  by('journal').hidden=!step;
  text('journal',review===null?'翻看手记':'回到当前');
  by('journal').onclick=()=>{if(!busy)turn(review===null?0:null);};
  const i=review??step;
  if(i===8){
    portrait(8,'ghost','letter');
    text('speaker','小幽灵');text('trail','袜子已归还');
    text('chapter','手记完成  /  留白的信封');
    text('title','礼物要送给谁？');
    text('copy','“我原谅你啦。”小幽灵收好那双袜子，悄悄把收礼人的名字藏了起来。这个父亲节，谁会收到他的礼物呢？');
    text('notice',note||'原攻略把答案留给了你。');
    button('again','从头回顾',()=>turn(0));button('finish','收好手记',close);
    return;
  }
  const npc=whereabouts(i),dest=actors[npc];
  const [,pick,title,talker,copy,action]=pages[i];
  const here=target.scene===dest.scene,reading=review!==null;
  const guide=!reading&&(!here||entry!==npc);
  const face=talker==='小幽灵'?'ghost':talker==='奶酪鼠'?(i===5?'mouseCap':'cheeseMouse'):'pandaGod';
  portrait(i,guide?npc==='pandaGod'?'pandaGod':'ghost':face,icons[i]);
  text('speaker',guide?dest.person:talker);
  text('trail',reading?'记录于 '+history[i].server+' 号站':
    step>=7?'袜子已归还':step>=6?'袜子在奶酪鼠手中':step>=3?'手记中有一块奶酪':'寻找丢失的袜子');
  text('chapter',(reading?'手记回顾':guide?'下一站':'正在寻物')+'  /  第 '+(i+1)+' 页');
  text('title',title);
  text('copy',copy);
  if(reading){
    const remarks=['答应帮小幽灵寻找礼物。','来客是 Panda 神和奶酪鼠。','带上了一块奶酪。','向 Panda 神出示了奶酪。',
      '跟着脚印，Panda 神找到了奶酪鼠。','奶酪鼠把袜子当成了帽子。','奶酪鼠把袜子交还给小幽灵。','小幽灵原谅了奶酪鼠。'];
    text('notice',remarks[i]);
    if(i)button('prev','上一页',()=>turn(i-1));
    button('continue',i+1<step?'下一页':'回到当前',()=>turn(i+1<step?i+1:null));
    return;
  }
  if(guide){
    const panda=npc==='pandaGod',needHat=!panda&&!via;
    text('title',i===3?'带着奶酪去树屋':i===6?'一起把袜子送回去':'去找'+dest.person);
    text('copy',i===3?'奶酪已经收进手记。到干巴巴湿地的魔法树屋，请 Panda 神帮忙寻找奶酪鼠。':
      i===6?'奶酪鼠终于明白了。这是一双袜子，得赶快送回可乐飞船，当面向小幽灵道歉。':
      i===0?'父亲节快到了，可乐飞船里的小幽灵却弄丢了珍藏的袜子。去听听他的心事吧。':
      '打开'+dest.location+'里'+dest.person+'的对话，选择“父亲节礼物”，就能从这里接着读。');
    const route=here?'点击对话中的“父亲节礼物”。':panda?'从湿地的树屋入口上楼。':
      via==='blackHole'?'戴着太空头盔，从黑洞登船。':via==='8'?'戴着鲨鱼帽，从马里亚纳登船。':
      '可戴鲨鱼帽从马里亚纳登船，或戴太空头盔经黑洞登船。';
    text('notice',note||route);
    button('advance',here?'找'+dest.person:needHat?'查看租帽办法':'去'+dest.location,()=>go(npc));
    return;
  }
  if(options[i])paintChoices(i);
  if(note)text('notice',note);
  else if(!options[i])text('notice',i===3?'出示手记里的奶酪，背包物品照旧。':'');
  button('advance',action,()=>commit(i,pick)).disabled=!ready(i,chosen);
}
function query(body){
  return api.request(path+(body?'/action':''),{body,method:body?'POST':'GET',adoptProfile:false,signal:abort.signal});
}
function receive(payload,slip,note){
  if(!guard())return;
  if(!verify(payload,target,slip)||story&&payload.story.step<story.step){
    return block('这次收到的手记与当前进度不符，请重新核对。');
  }
  story=payload.story;
  if(slip)save(null);
  review=null;render(note);
}
async function fetchProgress(){
  if(pending){
    const slip=pending;
    try{
      const data=await query({action:'check',requestId:slip.requestId});
      receive(data,slip,'已核对 '+slip.server+' 号站第 '+(slip.step+1)+' 页的记录。');
      return;
    }catch(error){
      if(error.code!=='FATHER_MISSING'||!guard())throw error;
      save(null);
    }
  }
  receive(await query());
}
async function start(){
  if(busy||!guard())return;
  busy=true;
  try{await fetchProgress();}
  catch{block('暂时读不到手记，请连接后再试。');}
  finally{busy=false;}
}
async function commit(step,pick){
  if(busy||pending||review!==null||step!==story.step||!ready(step,chosen)||!guard())return;
  const npc=whereabouts(step);
  if(entry!==npc||target.scene!==actors[npc].scene)return;
  const slip={...target,requestId:crypto.randomUUID(),step};
  const answer=options[step]?(Array.isArray(pick)?[...chosen]:chosen[0]):pick;
  const body={action:pages[step][0],step,pick:answer,ticket:story.ticket,confirmed:true,requestId:slip.requestId};
  busy=true;save(slip);by('advance').disabled=true;
  text('notice','正在写入手记……');
  try{
    receive(await query(body),slip);
  }catch(error){
    if(!guard())return;
    if(error.status>=400&&error.status<500){
      save(null);
      block(error.message);
    }else{
      text('notice','核对最后一步，请稍候……');
      try{await fetchProgress();}
      catch{block('回单还未核对。下次打开手记将先查单。');}
    }
  }finally{busy=false;}
}
start();
