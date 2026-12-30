import {mountain as R,begin,step,climbed,ledges} from './summit-motion.mjs?v=video-788';
import {makeView} from './summit-art.mjs?v=video-788';
import {proof,readProof,validReply,awardLine} from './summit-records.mjs?v=video-788';

const memory=new Map();
const membership={
 eligible:'本机三段全过得 5 点堂贡献，每日上限 10 点。',practice:'开始时未入堂，只记个人成绩。',
 membership:'途中堂籍有变，本轮只记登顶。',midnight:'已过北京零点，本轮只记登顶。',
 full:'今天轻功已获 10 点，可继续练习。'
};
export function openSummit({owner,server,ticket,turns,back,go}){
 const host=window.parent,api=host.BoxAPI,doc=document;
 const here=()=>{
  const p=api?.getProfile?.();
  return p?.account===owner&&p.server===server&&p.scene==='9'&&host.BoxScenes?.current==='9';
 };
 if(!here()||doc.getElementById('peakStage'))return;
 const key='summit-practice-v1/'+owner;
 const node=(tag,cls='',value='')=>{
  const item=doc.createElement(tag);item.className=cls;item.textContent=value;return item;
 };
 const overlay=node('section','peak'),book=doc.querySelector('main'),board=node('div','peak-board');
 overlay.id='peakStage';overlay.tabIndex=-1;overlay.setAttribute('aria-label','轻功 · 珠峰绝顶');
 const canvas=node('canvas'),desk=node('aside','peak-desk');
 canvas.width=R.width;canvas.height=R.height;
 canvas.id='peakCanvas';canvas.tabIndex=0;canvas.setAttribute('aria-label','连跳石台，按左右键或拖动控制落点');
 const drawer=makeView(canvas);
 const hud=node('section','peak-hud'),title=node('h3'),distance=node('div','peak-height'),bar=node('progress');
 const timer=node('span','peak-clock');
 const stats=node('p','peak-stats'),copy=node('section','peak-card'),controls=node('div','peak-controls');
 const account=node('footer','peak-account'),heading=node('header','peak-heading');
 const cue=node('span','peak-cue'),stageNames=node('div','peak-names');
 const lifetime=new AbortController(),events={signal:lifetime.signal};
 let record=null,network=false,mode='',notice='',pending=null,missing=false,receipt=null;
 let s=begin(1935,0,0),phase=0,raf=0,due=0,last=0,carry=0,moves=[],aim=null,grab=null,axis=0,heldFrom=0;
 let fromMode='',curtain=null,curtainAt=0,visible=true;
 const now=()=>performance.now();
 const running=()=>visible&&overlay.isConnected&&here();
 const focus=()=>overlay.focus({preventScroll:true});
 function button(label,fn,css='',disabled=false){
  const b=node('button',css,label);
  b.type='button';b.disabled=disabled;
  b.onclick=e=>{e.preventDefault();if(running()&&b.isConnected&&!b.disabled)fn(e);};
  return b;
 }
 const deckTitle=node('div');
 deckTitle.append(node('small','','昆塔秘籍   /   轻功'),node('h2','','珠峰绝顶'));
 const returnKey=button('回秘籍',()=>leave(true),'peak-back');
 heading.append(deckTitle,returnKey);
 bar.max=R.rise*R.zones.length;bar.setAttribute('aria-label','总进度');
 for(const name of R.zones)stageNames.append(node('b','',name));
 hud.append(timer,title,stageNames,bar,distance,stats);
 copy.setAttribute('aria-live','polite');
 desk.append(heading,hud,copy,controls,account);board.append(canvas,cue);
 overlay.append(board,desk);book.setAttribute('inert','');doc.body.classList.add('peak-open');doc.body.append(overlay);
 function persist(value){
  pending=value;
  try{
   if(value)sessionStorage.setItem(key,JSON.stringify(value));else sessionStorage.removeItem(key);
  }catch{}
  if(value)memory.set(key,value);else memory.delete(key);
 }
 function leave(returnBook=false){
  if(!visible)return;
  visible=false;lifetime.abort();cancelAnimationFrame(raf);overlay.remove();
  book.removeAttribute('inert');doc.body.classList.remove('peak-open');
  if(returnBook&&here())back();
 }
 function keyForOrder(){return crypto.randomUUID();}
 function sync(){if(!here())leave();}
 function area(active=record?.active){
  const zone=active?.zone??0,seed=active?.seed??1935;
  s=begin(seed,zone,0);grab=null;curtain=null;aim=null;axis=0;phase=0;carry=0;moves=[];last=now();
 }
 function restore(message=''){
  area();notice=message;
  render(!record.active?'lobby':record.active.server===server?'ready':'station');
 }
 function updateAccount(){
  const m=record?.member;
  account.replaceChildren();
  if(!record)return;
  account.append(node('strong','','今日轻功 '+record.today.points+' / 10'),
    node('span','',m?m.name+' · 总贡献 '+m.total:'未入堂 · 自由练习'));
 }
 let lastSecond=-1;
 function updateClock(){
  timer.hidden=!['play','pause'].includes(mode);
  const left=Math.ceil((R.maxFrames-s.tick)/R.hz);
  if(!timer.hidden&&left!==lastSecond){
   timer.textContent='本段 '+left+' 秒';timer.dataset.short=left<=7?'yes':'no';lastSecond=left;
  }
 }
 function status(){
  updateClock();
  const total=R.rise*R.zones.length,done=s.end==='top'&&s.zone===R.zones.length-1;
  const a=record?.active;
  const previous=a?.zone===s.zone?a:null;
  const current=climbed(s),base=s.zone*R.rise;
  title.textContent='第 '+(s.zone+1)+' 区 · '+R.zones[s.zone];
  [...stageNames.children].forEach((el,i)=>{el.dataset.at=i===s.zone?'here':i<s.zone?'past':'next';});
  bar.value=current;
  distance.textContent='总进度 '+Math.floor(100*current/total)+'%   ·   '+
    (done?'到达峰顶':'距'+(s.zone===2?'峰顶':'下一区')+' '+(base+R.rise-current)+' 步');
  const jumps=(previous?.boosts??0)+s.boosts,saves=(previous?.rescues??0)+s.rescues;
  stats.textContent='黄兔高跳 '+jumps+' 次    ·    踩空自救 '+saves+' 次';
  hud.dataset.boosts=String(jumps);hud.dataset.rescues=String(saves);
 }
 function draw(clock=s.phase+s.tick){
  const stones=drawer.paint(s,clock);
  canvas.dataset.x=String(s.x);canvas.dataset.next=String(stones[s.from+1]?.x??s.x);
  canvas.dataset.from=String(s.from);canvas.dataset.zone=String(s.zone);
 }
 function card(head,text,detail=''){
  copy.replaceChildren(node('h4','',head),node('p','',text));
  if(detail)copy.append(node('small','',detail));
 }
 function directions(side){
  const k=button(side<0?'◀ 向左':'向右 ▶',event=>{
   if(event.detail===0&&mode==='play')aim=clamp(s.x+side*60);
  },'peak-hold');
  k.addEventListener('pointerdown',e=>{
   if(mode!=='play')return;
   e.preventDefault();k.setPointerCapture(e.pointerId);startAxis(side);
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture'])
   k.addEventListener(event,()=>{if(axis===side)stopAxis();});
  return k;
 }
 function render(next){
  mode=next;overlay.dataset.mode=next;
  controls.replaceChildren();cue.hidden=true;cue.textContent='';updateAccount();status();
  const action=(name,fn,css,disabled)=>controls.append(button(name,fn,css,disabled));
  const primary=(label,fn)=>action(label,fn,'peak-primary');
  const active=record?.active;
  const eligibility=active?.eligibility||(!record?.member?'practice':record.today.points>=10?'full':'eligible');
  const explain=()=>{fromMode=mode;render('help');};
  const history=()=>{receipt=record.latest;showPeak();render('history');};
  const quit=()=>{fromMode=mode;render('quit');};
  returnKey.disabled=network||next==='transition';
  if(next==='lobby'){
   card('等石台靠近，点一次起跳','跳上后会自动连跳，左右横移控制落点。踩上移动的黄兔能跳得更高。',notice||membership[eligibility]);
   primary('开始轻功',()=>send('summitStart',{day:record.day,serial:record.serial,ticket,turns}));
   action('玩法说明',explain);
   action('上次登顶',history,'',!record.latest);action('返回山洞',()=>{leave();go();});
  }else if(next==='ready'){
   card(active.zone?'从第 '+(active.zone+1)+' 区接着练':'第一块石台会移动',
     notice||'点石台或下方按钮起跳。左右拖动或按方向键，落地会自动再跳。',membership[eligibility]);
   primary('起跳',()=>launch());action('玩法说明',explain);
   action('放弃这轮',quit);
   cue.hidden=false;cue.textContent='点石台起跳';
  }else if(next==='play'){
   card('左右横移，自动连跳','按住方向键，或在画面上左右拖动。看准亮着的石台，踩空就移回下层。','跳上黄兔可越过高差。已过区自动保存。');
   controls.append(directions(-1),directions(1));
   action('暂停',pause);action('本区重来',retry);
  }else if(next==='pause'){
   card('已暂停','继续时仍在当前落点。关掉秘籍后，从最近通过的区域接着练。',membership[eligibility]);
   primary('继续连跳',resume);action('本区重来',retry);action('放弃这轮',quit);
  }else if(next==='rest'||next==='fall'){
   card(next==='fall'?'没接住，别灰心':'本段先歇一歇','只需从本区再试一次，之前通过的区域仍保存着。','本机每段 36 秒，暂停不计时。');
   primary('本区重来',retry);action('放弃这轮',quit);
  }else if(next==='transition'){
   card('已过区 · 石台下沉','下一段即将自动起跳，注意亮着的第一块石台。');
   action('稍后起跳',()=>restore('本区已就绪。'));
  }else if(next==='quit'){
   card('要放弃这轮吗？','放弃会清掉这轮的过区进度。已有的堂贡献和登顶回单不受影响。');
   action('保留进度',()=>render(fromMode));
   action('确认放弃',()=>send('summitQuit',{runId:active.runId,zone:active.zone,confirmed:true}),'peak-alert');
  }else if(next==='station'){
   card('本轮在 '+active.server+' 号站台','回到原站台的昆塔山洞可以续练。也可以先放弃这轮，再从本站重开。');
   action('放弃这轮',quit);action('返回山洞',()=>{leave();go();});
  }else if(next==='help'){
   card('三段石台，登顶达标','本机每段 36 秒，跌落可重试。区域、石台及动作按本机设计，登顶判为达标。','同一堂籍每次 5 点，每人每日最多 10 点，与捐款等分开。未入堂、换堂或跨过北京零点只记登顶。无装备奖励。');
   primary('知道了',()=>render(fromMode));
  }else if(next==='result'||next==='history'){
   const r=receipt;
   card(next==='history'?'上次登顶 · '+r.day:'登顶成功！',awardLine(r),r.server+' 号站台 · 第 '+r.finished+' 次登顶 · 高跳 '+r.boosts+' 次 · 自救 '+r.rescues+' 次');
   primary(next==='history'?'回到练习':'再登一次',()=>restore());action('返回山洞',()=>{leave();go();});
  }else if(next==='sending'){
   card(pending?.action==='summitStep'?'正在记录落点…':'正在读取秘籍…','只用本机练习记录。');
  }else if(next==='pending'){
   card(missing?'尚未查到这张单':'练习回单待核对',notice||'查原单不会再提交动作或重复加贡献。',pending.server+' 号站台 · 原单尾号 '+pending.requestId.slice(-8));
   primary('查原单',()=>send('summitCheck',{requestId:pending.requestId}));
   if(missing)action('读回进度',()=>{persist(null);send('summitView');});
  }else{
   card('重新核对进度',notice||'暂时读不到当前记录，请稍后再试。');
   primary('重新读取',()=>send('summitView'));
  }
  if(!['play','transition'].includes(next))draw();
  focus();
 }

 async function send(action,fields={}){
  if(network||!running())return;
  const mutate=action!=='summitView'&&action!=='summitCheck';
  const body={action,owner,server,...fields,...(mutate&&{requestId:keyForOrder()})};
  if(mutate)persist(proof(body));
  missing=false;network=true;notice='';render('sending');
  let data;
  try{
   data=await window.BoxAPI.request('/api/iron-palm/action',{
    method:'POST',body,signal:lifetime.signal,adoptProfile:false
   });
   if(!validReply(data,{owner,server,action,pending}))throw new Error('练习单与当前进度不符。');
  }catch(err){
   if(!running())return;
   network=false;
   if(mutate&&err.status>=400&&err.status<500&&err.code!=='SUMMIT_CONFLICT')persist(null);
   notice=pending?'回单未核实。可随时查原单，不会重复提交。':err.message;
   render(pending?'pending':'error');return;
  }
  if(!running())return;
  network=false;
  record=data.summit;receipt=data.summitReceipt;
  if(pending&&!receipt){missing=true;render('pending');return;}
  persist(null);
  if(!receipt||receipt.serial<record.serial){restore(receipt?'原单已核实，已读回最新进度。':'');return;}
  if(receipt.result==='start'){restore();return;}
  if(receipt.result==='quit'){restore('已放弃这轮，随时可以重新开始。');return;}
  if(receipt.result==='checkpoint'){
   if(action==='summitCheck'||doc.hidden||server!==record.active.server){
    restore('过区已记下。点画面或按钮起跳，接着往上练。');return;
   }
   area();
   curtain=drawer.slide(s);curtainAt=now();
   render('transition');return;
  }
  showPeak();render('result');
 }
 function showPeak(){
  if(s.end!=='top'||s.zone!==R.zones.length-1){
   s=begin(s.seed,R.zones.length-1,0);s.end='top';s.from=R.top;s.high=R.top;
   s.y=R.rise;s.x=ledges(s.seed,s.zone,s.phase)[R.top].x;
  }
  s.boosts=receipt.boosts;s.rescues=receipt.rescues;
 }
 const clamp=x=>Math.max(0,Math.min(R.width,Math.round(x)));
 function launch(x){
  if(!running()||!['ready','transition'].includes(mode))return;
  const a=record.active;
  s=begin(a.seed,a.zone,phase);aim=x??s.x;axis=0;
  moves=[];last=now();carry=0;render('play');draw();
 }
 function pause(){
  if(mode!=='play')return;
  axis=0;grab=null;aim=s.x;render('pause');
 }
 function resume(){last=now();render('play');}
 function retry(){restore('从本区第一块石台接着跳，之前的过区记录仍保留。');}
 function startAxis(direction){axis=direction;heldFrom=s.tick;}
 function stopAxis(){
  aim=heldFrom===s.tick?clamp(s.x+axis*32):s.x;axis=0;
 }
 function frame(t){
  if(!running()){leave();return;}
  if(mode==='play'){
   const unit=1000/R.hz;
   carry+=Math.max(0,Math.min(110,t-last));last=t;
   while(carry>=unit&&!s.end){
    const target=axis?axis<0?0:R.width:aim;
    if(target!==s.target)moves.push([s.tick,target]);
    const before=s.jumps;
    step(s,target);carry-=unit;
    if(s.jumps!==before||s.end)status();
   }
   updateClock();draw();
   if(s.end==='top'){
    send('summitStep',{runId:record.active.runId,zone:s.zone,phase:s.phase,frames:s.tick,moves});
   }else if(s.end)render(s.end);
  }else if(mode==='transition'){
   const p=Math.max(0,Math.min(1,(t-curtainAt)/1150));
   curtain(p);if(p===1){curtain=null;launch();}
  }else if(t>=due&&['ready','lobby','result'].includes(mode)){
   phase=Math.floor(t*R.hz/1000)%R.period;draw(phase);due=t+30;
  }
  raf=requestAnimationFrame(frame);
 }
 function point(e){
  const box=canvas.getBoundingClientRect();
  return clamp((e.clientX-box.left)*R.width/box.width);
 }
 canvas.addEventListener('pointerdown',e=>{
  if(!['ready','play'].includes(mode)||e.button!==0||grab!==null)return;
  e.preventDefault();grab=e.pointerId;canvas.setPointerCapture(grab);axis=0;
  if(mode==='ready')launch(point(e));else aim=point(e);
 },events);
 canvas.addEventListener('pointermove',e=>{
  if(mode==='play'&&e.pointerId===grab){aim=point(e);axis=0;}
 },events);
 for(const event of ['pointerup','pointercancel','lostpointercapture']){
  canvas.addEventListener(event,e=>{if(e.pointerId===grab)grab=null;},events);
 }
 const keys={ArrowLeft:-1,ArrowRight:1};
 window.addEventListener('keydown',e=>{
  if(!running()||e.metaKey||e.ctrlKey||e.altKey)return;
  const arrow=Object.hasOwn(keys,e.key);
  if(e.key==='Escape'){
   e.preventDefault();e.stopImmediatePropagation();
   if(!e.repeat&&mode==='play')pause();else if(!e.repeat&&!returnKey.disabled)leave(true);
  }else if(arrow&&mode==='play'){
   e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)startAxis(keys[e.key]);
  }else if(e.key===' '&&e.target.tagName!=='BUTTON'&&['ready','pause','play'].includes(mode)){
   e.preventDefault();e.stopImmediatePropagation();
   if(!e.repeat){if(mode==='play')pause();else if(mode==='pause')resume();else launch();}
  }
 },{...events,capture:true});
 window.addEventListener('keyup',e=>{
  if(mode==='play'&&Object.hasOwn(keys,e.key)&&axis===keys[e.key])stopAxis();
 },events);
 window.addEventListener('blur',()=>{if(axis)stopAxis();grab=null;},events);
 doc.addEventListener('visibilitychange',()=>{
  if(!doc.hidden)return;
  if(mode==='transition')restore('本区已就绪。');else pause();
 },events);
 for(const name of ['box:profile','box:scenechanged'])host.addEventListener(name,sync,events);
 host.addEventListener('box:logout',()=>leave(),events);
 window.addEventListener('pagehide',()=>leave(),events);
 try{pending=readProof(sessionStorage.getItem(key),owner);}catch{}
 pending=pending||memory.get(key)||null;
 send(pending?'summitCheck':'summitView',pending?{requestId:pending.requestId}:{});
 raf=requestAnimationFrame(frame);
}
