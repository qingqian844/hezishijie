import {WIDTH,HEIGHT,FPS,FRAMES,TRAY_Y,PIECES,kitchen,advance,pointerMove}
  from './bun-round.mjs?v=video-779';

const byId=id=>document.getElementById(id);
const root=byId('kitchen'),floor=byId('floor'),ctx=floor.getContext('2d');
const play=byId('play'),back=byId('back'),pause=byId('pause'),verify=byId('verify');
const veil=byId('veil'),ready=byId('ready'),message=byId('message'),result=byId('result');
const hearts=[...byId('hearts').children],clock=byId('clock'),goal=byId('goal');
const reduced=matchMedia('(prefers-reduced-motion:reduce)');
const api=window.BoxAPI,keys=new Set();
const lifetime=new AbortController();
const post=(path,body)=>api.request('/api/rewards/'+path,{method:'POST',body,signal:lifetime.signal});
let round,ticket,moves,art,animation,lastTime,credit,countdown;
let finger=null,target=0,notes=[];
const active=()=>root.dataset.phase;
function setPhase(value){root.dataset.phase=value;}
function write(el,value){
  const text=String(value);
  if(el.textContent!==text)el.textContent=text;
}
function load(path){
  return new Promise((resolve,reject)=>{
    const image=new Image();
    image.onload=()=>resolve(image);
    image.onerror=reject;
    image.src='../catchbaozi/images/'+path;
  });
}

function draw(){
  ctx.setTransform(floor.width/WIDTH,0,0,floor.height/HEIGHT,0,0);
  ctx.clearRect(0,0,WIDTH,HEIGHT);
  for(const p of round.flying){
    const item=PIECES[p.kind];
    ctx.drawImage(art[p.kind+1],p.x+item.left,p.y+item.top,item.width,item.height);
  }
  ctx.save();
  ctx.translate(round.x,TRAY_Y);
  ctx.scale(round.facing,1);
  if(round.stun&&!reduced.matches)ctx.rotate(Math.sin(round.stun*.85)*.14);
  ctx.drawImage(art[0],-53,-18,111,77);
  ctx.restore();
  notes=notes.filter(n=>n.until>round.frame);
  for(const item of notes){
    const rise=reduced.matches?0:(item.until-round.frame)*1.2;
    ctx.font='900 24px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign='center';
    ctx.lineWidth=5;ctx.lineJoin='round';ctx.strokeStyle='#4a1a0d';
    ctx.fillStyle=item.color;
    ctx.strokeText(item.text,item.x,item.y+rise);
    ctx.fillText(item.text,item.x,item.y+rise);
  }
  const left=Math.ceil((FRAMES-round.frame)/FPS);
  write(byId('seconds'),left+' 秒');
  write(byId('points'),round.score);
  write(byId('heat'),'第 '+round.stage+' 档');
  root.classList.toggle('last',left<=5);
  byId('hearts').setAttribute('aria-label','剩余 '+round.lives+' 颗心');
  hearts.forEach((s,i)=>s.classList.toggle('empty',i>=round.lives));
  clock.value=FRAMES-round.frame;
  goal.hidden=round.frame>FPS*4&&round.score<2000;
  if(!goal.hidden)write(goal,round.score>=2000?'满额达成！':'2000 分可拿满盒币');
}
function step(){
  const n=round.buns,h=round.lives,s=round.stage;
  const command=target||Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft'));
  moves.push(command);
  advance(round,command);
  const x=Math.max(66,Math.min(WIDTH-66,round.x));
  if(n<round.buns)notes.push({text:'+'+100*(round.buns-n),x,y:380,until:round.frame+18,color:'#fcff65'});
  if(h>round.lives)notes.push({text:'−'+(h-round.lives)+' ♥',x,y:335,until:round.frame+22,color:'#ffb5ad'});
  if(s<round.stage)notes.push({text:'加快啦！',x:WIDTH/2,y:200,until:round.frame+31,color:'#fff5cf'});
}
function release(){
  keys.clear();target=0;
  if(finger!==null&&floor.hasPointerCapture(finger))floor.releasePointerCapture(finger);
  finger=null;
}
function loop(now){
  if(active()==='ready'){
    const remain=Math.ceil((countdown-now)/700);
    if(remain>0)write(ready,remain);
    else{
      ready.hidden=true;
      setPhase('playing');lastTime=now;
      pause.hidden=false;floor.focus({preventScroll:true});
    }
  }
  if(active()==='playing'){
    credit+=Math.min(250,Math.max(0,now-lastTime))*FPS;
    lastTime=now;
    const previous=round.frame;
    while(credit>=1000&&!round.ended){credit-=1000;step();}
    if(previous!==round.frame)draw();
    if(round.ended){finish();return;}
  }
  if(['playing','ready'].includes(active()))animation=requestAnimationFrame(loop);
}

function resume(){
  release();
  veil.hidden=true;ready.hidden=false;
  setPhase('ready');
  write(ready,'3');
  countdown=performance.now()+2100;
  animation=requestAnimationFrame(loop);
}
function hold(){
  if(!['playing','ready'].includes(active()))return;
  cancelAnimationFrame(animation);
  release();setPhase('paused');
  ready.hidden=pause.hidden=true;veil.hidden=false;
  byId('rules').hidden=true;
  write(byId('title'),'歇一歇');
  write(message,'时间和包子都停住了。继续后从 3 倒数。');
  write(play,'继续接');play.disabled=false;play.focus({preventScroll:true});
}

let retryAvailable=false;
function outcome(text,canCheck=false,retry=false){
  if(lifetime.signal.aborted)return;
  write(message,text);
  retryAvailable=canCheck&&retry;
  write(verify,retryAvailable?'重交本局':'核对本局');
  verify.hidden=!canCheck;
  verify.disabled=play.disabled=false;
  play.focus({preventScroll:true});
}
function paid(amount,task){
  outcome('本局已入账 '+amount+' 盒币。'+(task?'公民任务已更新。':''));
}
async function check(){
  if(active()!=='ended'||verify.disabled||verify.hidden)return;
  verify.disabled=play.disabled=true;
  // 先查原单。只有明确未入账，且本人再次按下「重交本局」，才重交原票与原轨迹。
  if(retryAvailable){
    retryAvailable=false;
    return submitScore();
  }
  write(message,'正在核对本局记录…');
  try{
    const data=await post('bun-receipt',{ticket});
    if(data.settled===true&&data.score===round.score&&Number.isInteger(data.coins))paid(data.coins,false);
    else if(data.settled===false&&data.score==null&&data.coins==null)
      outcome('这局还没入账。可以用原来的成绩重交本局。',true,true);
    else outcome('还没查到这局的结算记录。',true);
  }catch(error){
    if(error.status===404)outcome('未找到这一局，回包子铺查看余额。');
    else outcome('暂时查不到记录，可以稍后再查。',true);
  }
}
async function finish(){
  release();setPhase('ended');
  ready.hidden=pause.hidden=true;veil.hidden=false;
  byId('rules').hidden=true;
  result.hidden=back.hidden=false;
  write(byId('title'),(round.ended==='lost'?'心用完了':'时间到')+' · '+round.score+' 分');
  write(result,'接到 '+round.buns+' 个包子，余 '+round.lives+' 颗心加 '+round.lives*10+' 分');
  write(play,'再来一局');play.disabled=true;
  if(round.frame<15*FPS){outcome('这局不足 15 秒，按练习算。');return;}
  return submitScore();
}
async function submitScore(){
  write(message,'正在核对托盘和成绩…');
  try{
    const data=await post('claim',{ticket,score:round.score,bunMoves:moves});
    if(Number.isInteger(data.reward?.coins))paid(data.reward.coins,data.taskAdvanced);
    else outcome('没有拿到回单，请先核对本局。',true);
  }catch(error){
    if(error.code==='TICKET_USED')outcome('这一局已有结算记录，请核对本局。',true);
    else if(error.code==='DAILY_REWARD_LIMIT')outcome('今天的游戏奖励已达上限。');
    else if(['TICKET_NOT_FOUND','TICKET_EXPIRED'].includes(error.code))outcome('这局已失效，请重新开局。');
    else if(error.code==='BUN_REPLAY')outcome('结算与本局不符，请刷新后再玩。');
    else outcome('没有拿到回单，请先核对本局。',true);
  }
}

async function open(){
  if(play.disabled)return;
  if(active()==='paused'){resume();return;}
  if(!['intro','ended'].includes(active()))return;
  const previous=active(),restoreCheck=previous==='ended'&&!verify.hidden;
  play.disabled=true;verify.hidden=true;
  setPhase('opening');
  write(message,'包一笼正在备料…');
  try{
    const data=await post('start',{gameId:'dumplings',kitchen:true});
    if(lifetime.signal.aborted)return;
    if(!data.ticket||data.gameId!=='dumplings')throw new Error('开局失败');
    round=kitchen(data.seed);ticket=data.ticket;
    credit=0;moves=[];notes=[];
    back.hidden=result.hidden=true;
    draw();resume();
    if(document.hidden)hold();
  }catch(error){
    if(lifetime.signal.aborted)return;
    setPhase(previous);
    // 再来一局开局中断时，上一局仍可先查单。
    if(restoreCheck){outcome('新局没有开成，请先核对上一局。',true);return;}
    write(message,error.code==='GAME_START_TOO_FAST'?'稍等一下再开局。':'没有开成，请检查连接后重试。');
    play.disabled=false;
  }
}
function leave(){
  if(window.parent!==window)window.parent.postMessage({type:'box-world-close-game'},location.origin);
  else location.assign('../../game.html');
}
function stop(){
  cancelAnimationFrame(animation);
  release();setPhase('closed');
  lifetime.abort();
}

function aim(event){
  if(finger!==event.pointerId||active()!=='playing')return;
  const box=floor.getBoundingClientRect();
  if(box.width>0)target=pointerMove((event.clientX-box.left)*WIDTH/box.width);
}
floor.addEventListener('pointerdown',event=>{
  if(active()!=='playing'||finger!==null||event.button!==0)return;
  event.preventDefault();keys.clear();
  finger=event.pointerId;
  floor.setPointerCapture(finger);
  floor.focus({preventScroll:true});
  aim(event);
});
floor.addEventListener('pointermove',aim);
floor.addEventListener('pointerup',event=>{
  if(event.pointerId!==finger)return;
  aim(event);finger=null;
});
for(const name of ['lostpointercapture','pointercancel']){
  floor.addEventListener(name,event=>{if(finger===event.pointerId)release();});
}
window.addEventListener('keydown',event=>{
  if(event.altKey||event.ctrlKey||event.metaKey)return;
  if(event.key==='Escape'){event.preventDefault();leave();return;}
  if(event.code==='Space'&&event.target.tagName!=='BUTTON'){
    event.preventDefault();
    if(!event.repeat)hold();
    return;
  }
  if(active()==='playing'&&['ArrowLeft','ArrowRight'].includes(event.key)){
    event.preventDefault();
    if(finger!==null)return;
    target=0;keys.add(event.key);
  }
});
window.addEventListener('keyup',event=>keys.delete(event.key));
window.addEventListener('blur',hold);
document.addEventListener('visibilitychange',()=>{if(document.hidden)hold();});
window.addEventListener('pagehide',stop,{once:true});
window.BoxBunKitchen={close:stop};
play.onclick=open;pause.onclick=hold;verify.onclick=check;back.onclick=leave;
try{
  const session=api.requireSession();
  [art]=await Promise.all([
    Promise.all(['player.png',...PIECES.map(item=>item.art+'.svg')].map(load)),session
  ]);
  if(!lifetime.signal.aborted){
    round=kitchen(0);
    draw();goal.hidden=true;
    write(message,'准备好了吗？记得躲开厨具。');
    play.disabled=false;
    play.focus({preventScroll:true});
  }
}catch{
  write(message,'没有备好食材，请回包子铺重新打开。');
  back.hidden=false;
}
