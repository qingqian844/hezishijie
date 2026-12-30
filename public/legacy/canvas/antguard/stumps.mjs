import {HZ,room,tick,hint} from './stump-engine.mjs?v=video-790';
import {woods,painter} from './stump-art.mjs?v=video-790';

const byId=id=>document.getElementById(id);
const game=byId('burrow'),veil=byId('veil'),begin=byId('start');
const buttons=[...byId('keys').querySelectorAll('button')];
const pause=byId('pause'),back=byId('return');
const quiet=matchMedia('(prefers-reduced-motion: reduce)');
const emit=painter(byId('actors'));
const fixed=1000/HZ;
const held=new Map(),once=new Set();
const commands={ArrowLeft:'left',ArrowRight:'right',KeyS:'step',ControlLeft:'step',
  ControlRight:'step',ArrowUp:'up',Space:'hit',KeyA:'hit'};
let data=room(),last=0,credit=0,raf=0,phase='intro',leaving=false;
const pulse={left:0,right:0};
const local=['第一关','第二关','第三关'];
function put(id,value){
  const el=byId(id);
  if(el.textContent!==String(value))el.textContent=String(value);
}

function release(){
  held.clear();once.clear();pulse.left=pulse.right=0;
  for(const el of buttons)el.classList.remove('held');
}
function tell(){
  put('room',local[data.index]);
  put('tally',data.cleared+' / '+data.quota);
  put('life',data.hero.energy);
  put('message',hint(data));
  emit(data,quiet.matches);
}
function open(what){
  phase=what;game.dataset.phase=what;
  const playing=what==='play';
  release();last=0;credit=0;
  for(const el of [pause,back,...buttons])el.disabled=!playing;
  veil.hidden=playing;
  tell();
  if(playing){
    game.focus({preventScroll:true});
    return;
  }
  byId('rules').hidden=!['intro','paused'].includes(what);
  put('home',what==='confirm'?'继续玩':'回光桥');
  const card={
    intro:['白蚁窝　·　2010 年玩法','灭蚁小勇士','三层木台都有白蚁。消灭左上角指定的数量就能过关。','出发'],
    paused:[local[data.index]+'　·　'+data.name,'休息一下','台阶、体力和白蚁都停在原地。','继续'],
    lost:[local[data.index]+'　·　'+data.name,'体力用完了','这一关已消灭 '+data.cleared+' 只。白蚁冒出红光时记得后退或跳起来。','本关再试'],
    cleared:[local[data.index]+'　·　'+data.name,'小树桩保住了！','已清掉 '+data.quota+' 只白蚁。下一关会补满体力。','下一关'],
    won:['三关完成','守住整棵树！','从树根门厅到年轮深处，你共消灭了 12 只白蚁。','从头再玩'],
    confirm:[local[data.index]+'　·　'+data.name,'回到光桥玩法？','离开后本次练习会结束。','确认回去']
  }[what];
  for(const [i,key] of ['subtitle','title','explain','start'].entries())put(key,card[i]);
  (what==='confirm'?byId('home'):begin).focus({preventScroll:true});
}
function enterRoom(i){
  data=room(i);woods(byId('woods'),data);open('play');
}
function leave(){
  if(leaving)return;
  leaving=true;cancelAnimationFrame(raf);release();
  location.replace('index.html?v=video-790');
}
function choose(){
  if(phase==='confirm'){leave();return;}
  if(phase==='intro'||phase==='won'){enterRoom(0);return;}
  if(phase==='cleared'){enterRoom(data.index+1);return;}
  if(phase==='lost'){enterRoom(data.index);return;}
  if(phase==='paused')open('play');
}
begin.addEventListener('click',choose);
byId('home').addEventListener('click',()=>{
  if(phase==='confirm')open('play');
  else if(phase==='paused')open('confirm');
  else leave();
});
pause.addEventListener('click',()=>open('paused'));
back.addEventListener('click',()=>open('confirm'));

function mark(){
  for(const b of buttons)b.classList.toggle('held',[...held.values()].includes(b.dataset.key));
}
function press(id,command,touch=false){
  if(phase!=='play'||held.has(id))return;
  held.set(id,command);
  if(command==='step'||command==='up'||command==='hit')once.add(command);
  if(command==='left'||command==='right'){
    // A quick tap still gives a short step; holding continues to move.
    pulse[command]=touch?9:1;
    pulse[command==='left'?'right':'left']=0;
  }
  mark();
}
function lift(id){held.delete(id);mark();}
function keys(){
  const set=new Set(held.values());
  const controls={
    left:set.has('left')||pulse.left>0,right:set.has('right')||pulse.right>0,
    hit:once.has('hit')||set.has('hit'),step:once.has('step'),up:once.has('up')
  };
  if(pulse.left>0)pulse.left--;
  if(pulse.right>0)pulse.right--;
  once.clear();
  return controls;
}

for(const el of buttons){
  el.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    e.preventDefault();el.setPointerCapture(e.pointerId);
    press(e.pointerId,el.dataset.key,true);
  });
  for(const key of ['pointerup','lostpointercapture'])el.addEventListener(key,e=>lift(e.pointerId));
  el.addEventListener('pointercancel',()=>release());
  el.addEventListener('contextmenu',e=>e.preventDefault());
  el.addEventListener('click',e=>{
    if(e.detail===0){press('switch',el.dataset.key,true);lift('switch');}
  });
}
window.addEventListener('keydown',e=>{
  if(e.altKey||e.metaKey||e.isComposing)return;
  if(e.code==='Escape'||e.code==='KeyP'){
    if(!e.repeat){
      if(phase==='play')open('paused');
      else if(phase==='paused'||phase==='confirm')open('play');
    }
    e.preventDefault();return;
  }
  if(phase==='play'&&commands[e.code]){
    e.preventDefault();
    if(!e.repeat)press(e.code,commands[e.code]);
  }
});
window.addEventListener('keyup',e=>lift(e.code));
function pauseAway(){
  if(phase==='play')open('paused');
}
window.addEventListener('blur',pauseAway);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseAway();});
window.addEventListener('pagehide',()=>{
  leaving=true;release();cancelAnimationFrame(raf);
});
function loop(now){
  if(leaving)return;
  if(phase==='play'){
    if(!last)last=now;
    credit+=Math.max(0,Math.min(120,now-last));last=now;
    while(credit>=fixed){
      tick(data,keys());credit-=fixed;
      if(data.phase!=='play'){open(data.phase);break;}
    }
    if(phase==='play')tell();
  }
  raf=requestAnimationFrame(loop);
}
woods(byId('woods'),data);open('intro');raf=requestAnimationFrame(loop);
