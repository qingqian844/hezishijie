import {runners,order} from './stride.mjs?v=video-786';
import {landscape,painter} from './field.mjs?v=video-786';

const byId=id=>document.getElementById(id);
const main=byId('meet'),help=byId('notes'),go=byId('go'),count=byId('count');
const picks=Array.from(document.querySelectorAll('[data-pick]'));
const ranks=Array.from(byId('ranks').children);
const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
const nameOf=id=>runners.find(r=>r.id===id).name;
const api=window.BoxAPI;
const events=new AbortController();
const {signal}=events;
const host=window.parent;
const identity=host.BoxAPI?.getProfile?.();
const here=()=>!signal.aborted&&(!identity||
  (identity.account===host.BoxAPI.getProfile()?.account&&identity.server===host.BoxAPI.getProfile()?.server&&
   host.BoxScenes?.current==='5'));
const put=(el,s)=>{
  const v=String(s);
  if(el.textContent!==v)el.textContent=v;
};
const phase=()=>main.dataset.phase;
let view,offset=0,choice='',last=null,anim=0,previous=-Infinity;
const draw=painter(byId('field'));
landscape(byId('hills'));
function state(what,headline,note,label,enabled=false){
  main.dataset.phase=what;
  put(byId('headline'),headline);
  put(byId('caption'),note);
  put(go,label);
  go.disabled=!enabled;
  count.hidden=what!=='count';
  for(const b of picks){
    const chosen=choice===b.dataset.pick;
    b.disabled=what!=='pick';
    b.setAttribute('aria-pressed',String(chosen));
    put(b.querySelector('em'),chosen?'我选的':'选这只');
  }
  const result=what==='finish'?order(last.legs):null;
  ranks.forEach((b,i)=>{
    const r=result?result.indexOf(i)+1:'';
    b.dataset.place=String(r);
    if(result)b.setAttribute('aria-label',nameOf(runners[i].id)+'第'+r+'名');
    else b.removeAttribute('aria-label');
    put(b,r);
  });
  previous=-Infinity;
}
function pick(id){
  last=null;
  choice=id;
  state('pick',choice?'你选了'+nameOf(choice)+'，准备好了吗？':'猜猜哪只玉兔先到终点？',
    choice?'开跑前还能改选。比赛免费，只记猜中次数。':'点小玉兔或名字来选，也可以按数字键 1、2、3。',
    choice?'确认开跑':'请选择',Boolean(choice));
}
function showResult(){
  const win=last.choice===last.first;
  state('finish',win?'猜中了！'+nameOf(last.first)+'最先到！':
    nameOf(last.first)+'先到啦！你选的是'+nameOf(last.choice)+'。',
    '第 '+view.number+' 场　'+order(last.legs).map((j,i)=>(i+1)+'. '+runners[j].name).join('　'),
    '再猜一次',true);
}
function animate(t){
  if(signal.aborted)return;
  anim=requestAnimationFrame(animate);
  if(t-previous<(motion.matches?125:24))return;
  previous=t;
  const now=t+offset;
  if(last&&!last.first&&(phase()==='count'||phase()==='running')){
    if(now<last.starts)put(count,Math.ceil((last.starts-now)/1000));
    else{
      if(phase()==='count'){
        state('running','开跑啦！一起为'+nameOf(choice)+'加油！',
          '看准终点的方格线，三只都到齐就揭晓名次。','比赛中');
      }
      if(now>=last.ends){
        state('check','三只都到啦！','正在向小庄核对这一场的名次。','核对中');
        verify();
      }
    }
  }
  draw(last,choice,now,motion.matches);
}
function present(moon){
  if(!here()||identity&&(identity.account!==moon.account||identity.server!==moon.server)){
    close();return;
  }
  view=moon;offset=moon.now-performance.now();
  put(byId('rounds'),view.complete);put(byId('wins'),view.hits);
  last=view.last;
  choice=last?.choice||'';
  if(!last){pick('');return;}
  if(last.first){showResult();return;}
  put(count,Math.max(1,Math.ceil((last.starts-view.now)/1000)));
  state('count','第 '+view.number+' 场　你选了'+nameOf(choice),'倒数结束，玉兔就会出发。','准备中');
}
function failed(){
  state('offline','暂时没查到赛况','请重查这一场，不会重新开跑。','重查赛况',true);
}

async function verify(){
  try {
    const data=await api.request('/api/moon-race',{signal});
    if(!signal.aborted)present(data.moon);
  }catch(e){
    if(signal.aborted)return;
    if(e.code==='MOON_ROOM'||e.status===401){
      state('left','请回小庄重新入场','只有本人在妞妞小庄时才能看比赛。','回小庄',true);
    }else failed();
  }
}
async function enter(){
  state('entering','正在为'+nameOf(choice)+'系好围巾…','确认后，这一场就不能改选了。','确认中');
  try{
    const data=await api.request('/api/moon-race/action',{method:'POST',signal,
      body:{action:'start',owner:view.account,server:view.server,previous:view.number,
        requestId:crypto.randomUUID(),confirmed:true,choice}});
    if(!signal.aborted)present(data.moon);
  }catch(e){
    if(signal.aborted)return;
    // An interrupted response may already have committed. Resolve via a
    // read, never a second write or another random set of timings.
    if(e.status===503){
      state('offline','小庄暂时休息','稍后再来看看吧。','重查赛况',true);
    }else{
      state('check','正在找回比赛…','只核对赛况，不会再开一场。','核对中');
      await verify();
    }
  }
}
picks.forEach(b=>b.addEventListener('click',()=>{
  if(phase()==='pick')pick(b.dataset.pick);
}));
go.addEventListener('click',()=>{
  if(go.disabled||!here())return;
  switch(phase()){
    case 'pick':if(choice)enter();break;
    case 'finish':pick('');picks[0].focus();break;
    case 'offline':
      state('check','在小庄查找最近一场…','稍等一下。','核对中');
      verify();break;
    case 'left':close();break;
  }
});
function stop(){
  if(signal.aborted)return;
  events.abort();cancelAnimationFrame(anim);
  if(help.open)help.close();
}
function close(){
  stop();
  if(host!==window)host.postMessage({type:'box-world-close-game'},location.origin);
  else location.replace('/legacy/game.html');
}
byId('leave').addEventListener('click',close);
byId('help').addEventListener('click',()=>help.showModal());
window.addEventListener('keydown',e=>{
  if(help.open||e.isComposing||e.altKey||e.metaKey||e.ctrlKey)return;
  if(e.key==='Escape')close();
  else if(phase()==='pick'&&/^[123]$/.test(e.key)){
    e.preventDefault();pick(runners[Number(e.key)-1].id);go.focus();
  }
},{signal});
window.addEventListener('pagehide',stop,{signal});
if(host!==window){
  host.addEventListener('box:logout',stop,{signal});
  for(const key of ['box:profile','box:scenechanged'])host.addEventListener(key,()=>{
    if(!here())close();
  },{signal});
}
window.BoxMoonRace={close:stop};
anim=requestAnimationFrame(animate);
verify();
