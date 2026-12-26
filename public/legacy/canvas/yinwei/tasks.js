(function(root){
'use strict';
const host=root.parent!==root?root.parent:root,app=document.getElementById('tower-app');
const room='meditationRoom',steps=[
 {name:'初试身手',goal:'赢一场修炼',copy:'接取后去道场修炼，用一次武器攻击并打赢修炼木偶。中途退出不算。',art:'mission-practice-preview-v2.png',go:'去修炼',key:'basics'},
 {name:'闯塔一战',goal:'在使命之塔打赢一场',copy:'从塔厅去一层找小树怪，也可以去已开放的其他层。胜利后回自己的隐卫道场交任务。',art:'episode2-battle-actors/tree-opponent-v1.png',go:'去使命之塔',key:'tower'},
 {name:'太极鼓响',goal:'收取一次训练成果',copy:'接取后从太极鼓收取一次训练奖励。选「拉筋练骨」要等 60 分钟，离开也会计时。',art:'dojo-1.svg',go:'去太极鼓',key:'drum'}
];
const labels={locked:'未开启',available:'可接取',active:'进行中',ready:'可领奖',claimed:'已完成'};
const numerals=['一','二','三'],off=[];
const profile=()=>host.BoxAPI.getProfile();
let actor,board,selected=1,closed=false,busy=false,again=null,error='',info='',confirming=false,hint=0;
const same=p=>actor&&p?.account===actor.account&&p.server===actor.server&&p.scene===room&&actor.scene===room;
const here=()=>{const p=profile();return !closed&&same(p)&&(!p.visitOwner||p.visitOwner===actor.account)&&p.visitTeamId==null;};
const natural=n=>Number.isSafeInteger(n)&&n>=0;
function listen(target,name,fn){
 target.addEventListener(name,fn);off.push(()=>target.removeEventListener(name,fn));
}
function stop(){
 if(closed)return;
 closed=true;for(const fn of off.splice(0))fn();
 app.replaceChildren();
}
function send(data){host.postMessage(data,root.location.origin);}
function go(key){
 if(!here()||busy||error||document.hidden)return;
 send({type:'box-world:journey-go',rule:'kuntaLessons',destination:key,target:actor});
}
function valid(v){
 if(!same(v)||typeof v.enrolled!=='boolean'||!natural(v.revision)||v.revision<(board?.revision??0)||
    !natural(v.orders)||v.enrolled!==(v.revision>0)||!Array.isArray(v.steps)||v.steps.length!==steps.length)return false;
 for(let i=0;i<steps.length;i++){
  const s=v.steps[i],prior=v.enrolled&&(i===0||v.steps[i-1].status==='claimed');
  const count=['started','finished','claimed'].filter(k=>natural(s?.[k])).length;
  if(s?.id!==i+1||s.orders!==s.id||!['started','finished','claimed'].every((k,j)=>j<count?natural(s[k]):s[k]===null)||
     !prior&&count||s.status!==(!prior?'locked':['available','active','ready','claimed'][count]))return false;
 }
 return true;
}
function adopt(data,b){
 const v=b?data?.tasks:data;
 if(!valid(v))throw Error('进度还没核对上。');
 if(b){
  const s=v.steps[b.stage-1],r=data.taskReceipt,claim=b.action==='claimDojoTask';
  if(typeof data.replayed!=='boolean'||b.owner!==actor.account||r?.action!==b.action||r.stage!==b.stage||
     r.requestId!==b.requestId||r.server!==b.server||!natural(r.at)||r.at!==(claim?s.claimed:s.started)||
     r.revision!==b.expectedRevision+1||r.revision>v.revision||!data.replayed&&r.revision!==v.revision||
     !natural(r.before)||r.added!==(claim?s.orders:0)||!natural(r.after)||r.before+r.added!==r.after||
     v.revision===r.revision&&r.after!==v.orders||claim&&s.status!=='claimed'||!claim&&!data.replayed&&s.status!=='active')
   throw Error('收据还没核对上。');
  selected=b.stage;
  info=data.replayed?'已核对原收据，显示现在的进度。':claim?'奖励已到账，密令 +'+r.added+'。':'已接取「'+steps[selected-1].name+'」。';
 }else if(!board)selected=v.steps.find(s=>s.status!=='claimed')?.id||3;
 board=v;
}
async function load(body=null){
 if(!here()||busy||again&&again!==body)return;
 const firstHint=hint;
 busy=true;confirming=false;info=error='';draw();
 try{
  const data=await host.BoxAPI.request(body?'/api/kunta/action':'/api/kunta/tasks',
   body?{method:'POST',body,adoptProfile:false}:{adoptProfile:false});
  if(!here())return;
  adopt(data,body);again=null;
 }catch(e){
  if(!here())return;
  again=body&&(!e.status||e.status>=500)?body:null;
  error=again?((body.action==='startDojoTask'?'接取任务':'领取密令')+'还没确认，请核对原收据。'):
    (e.message||'暂时无法读取进度，请刷新。');
 }finally{
  busy=false;
  if(here()){
   if(!error&&hint>Math.max(firstHint,board?.revision??0))load();
   else draw();
  }
 }
}
function act(s){
 if(!here()||busy||error||!confirming||document.hidden||s!==board.steps[selected-1]||
    !['available','ready'].includes(s.status))return;
 let requestId;
 try{requestId=Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');}
 catch{error='无法生成收据编号，请重新打开任务。';confirming=false;draw();return;}
 load({action:s.status==='ready'?'claimDojoTask':'startDojoTask',owner:actor.account,scene:room,
  server:actor.server,stage:s.id,requestId,expectedRevision:board.revision,confirmed:true});
}
function node(tag,cls='',text=''){
 const el=document.createElement(tag);el.className=cls;
 if(text!=='')el.textContent=text;
 return el;
}
function img(path,cls){
 const el=node('img',cls);el.src='assets/'+path;el.alt='';return el;
}
function button(label,fn,cls='',blocked=false){
 const el=node('button',cls,label);
 el.type='button';el.disabled=blocked;
 el.addEventListener('click',()=>{if(app.contains(el)&&!el.disabled&&!closed)fn();});
 return el;
}
function choose(id){
 if(!here()||busy||again)return;
 selected=id;confirming=false;info='';draw();
}
function tab(s){
 const el=button('',()=>choose(s.id),'tab '+s.status,busy||!!again);
 el.setAttribute('aria-pressed',String(s.id===selected));
 el.append(node('b','number',numerals[s.id-1]),node('strong','',steps[s.id-1].name),node('span','',labels[s.status]));
 return el;
}
function controls(s,step){
 const buttons=node('div','buttons'),claim=s.status==='ready';
 const primary=(label,fn)=>buttons.append(button(label,fn,'primary'));
 if(busy||error)return buttons;
 if(!board.enrolled)primary('找铁甲守卫',()=>go('guard'));
 else if(confirming){
  buttons.append(button('再想想',()=>{confirming=false;draw();}));
  primary(claim?'确认领取':'确认接取',()=>act(s));
 }else if(s.status==='locked')primary('查看上一关',()=>choose(s.id-1));
 else if(s.status==='claimed'){
  if(s.id<3)primary('看下一关',()=>choose(s.id+1));
  else buttons.append(node('strong','seal','三关完成'));
 }else if(s.status==='active')primary(step.go,()=>go(step.key));
 else primary(claim?'领取奖励':'接取任务',()=>{confirming=true;draw();});
 return buttons;
}
function detail(s){
 const item=steps[s.id-1],paid=s.status==='claimed',ready=s.status==='ready';
 const sheet=node('section','sheet'),heading=node('h2','',item.goal);
 heading.append(node('small',s.status,ready||paid?'1 / 1':'0 / 1'));
 const panel=node('div','goal'),art=node('div','picture'),text=node('div','copy');
 art.append(img(item.art,'icon'));
 if(ready||paid)art.append(img('mission-check-v2.png','check'));
 if(s.status==='locked')art.append(img('mission-lock-v2.png','lock'));
 const status=!board.enrolled?'先去密道登记成为隐卫。':confirming?
  (ready?'确认领取 '+s.orders+' 枚密令？':'现在接取「'+item.name+'」？'):
  ({locked:'先领完上一关的奖励。',available:'接取后才开始记录。',active:'完成后回左侧「任务」领奖。',
    ready:'完成了！可以领取密令。',claimed:'这关的奖励已经领过了。'})[s.status];
 text.append(node('p','',item.copy),node('strong','state',status));panel.append(art,text);
 const loot=node('div','reward');
 loot.append(img('reward-green-preview-v2.png','token'),node('b','',paid?'已领密令 × '+s.orders:'奖励密令 × '+s.orders),controls(s,item));
 sheet.append(heading,panel,loot);return sheet;
}
function draw(){
 const paper=node('article','paper'),title=node('header'),main=node('div','body');
 title.append(node('h1','','隐卫任务'),node('span','tag','本机重温 · 关卡和奖励为本机设定'));
 if(board){
  title.append(node('strong','balance','持有密令 '+board.orders));
  const nav=node('nav');nav.setAttribute('aria-label','任务关卡');
  nav.append(...board.steps.map(tab));main.append(nav,detail(board.steps[selected-1]));
 }else main.append(node('p','blank',busy?'正在展开任务卷…':'回到自己的道场后再试。'));
 const foot=node('footer'),msg=node('p',error?'error':'notice',
  busy?'正在核对进度…':error||info||'右侧「使命」另有章节，进度各自保留。');
 msg.setAttribute('role','status');
 foot.append(button('返回道场',()=>send({type:'box-world-close-game'})),msg,
  button(again?'核对原收据':'刷新进度',()=>load(again),again?'primary':'',busy));
 paper.append(title,main,foot);app.replaceChildren(paper);
}
async function boot(){
 try{
  if(!profile()?.account)await host.BoxAPI.requireSession();
  if(closed)return;
  const {account,server,scene}=profile();actor={account,server,scene};
  if(!here())throw Error();
  await load();
 }catch(e){if(!closed){error='请从自己的隐卫道场打开任务。';draw();}}
}
root.BoxDojoTasks=Object.freeze({close:stop});
listen(host,'box:profile',()=>{if(actor&&!here())stop();});
listen(host,'box:scenechanged',e=>{if(actor&&(e.detail?.id??e.detail?.scene)!==room)stop();});
listen(host,'box:kunta-updated',e=>{
 const r=e.detail;
 if(!here()||r?.account!==actor.account||!natural(r.revision)||r.revision<=Math.max(hint,board?.revision??0))return;
 hint=r.revision;
 if(!busy&&!again&&!error)load();
});
listen(document,'visibilitychange',()=>{if(!document.hidden&&!busy&&!again&&here())load();});
listen(host,'box:logout',stop);listen(root,'pagehide',stop);
if(root!==host)listen(host,'pagehide',stop);
boot();
})(window);
