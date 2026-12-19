import {charts,sail} from './straw-rules.mjs';

const el=id=>document.getElementById(id),host=window.parent,api=host.BoxAPI;
const p=api.getProfile(),target={account:p?.account,scene:'matou',server:p?.server};
const same=v=>v?.account===target.account&&v.server===target.server&&v.scene===target.scene&&!v.visitOwner&&!v.visitTeamId;
const live=()=>!closed&&target.account&&same(api.getProfile());
const send=data=>host.postMessage(data,location.origin);
let closed=false,busy=false,failed=false,retry=null,view=null,chart=0,moves='',message='',hint=0;
const stage=()=>view?.steps[3],formal=()=>stage()?.status==='active';
function stop(){
 if(closed)return;
 closed=true;
 host.removeEventListener('box:profile',check);
 host.removeEventListener('box:scenechanged',sceneChange);
 host.removeEventListener('box:kunta-updated',notice);
 host.removeEventListener('box:logout',stop);
 host.removeEventListener('pagehide',stop);
}
function check(){if(!live())stop();}
function sceneChange(e){if((e.detail?.id??e.detail?.scene)!=='matou')stop();}
function notice(e){
 const v=e.detail;
 if(!live()||v?.account!==target.account||!Number.isSafeInteger(v.revision)||v.revision<=Math.max(view?.revision??0,hint))return;
 hint=v.revision;
 if(!busy&&!failed)sync();
}
function draw(){
 const s=stage(),win=s?.status==='ready',round=sail(chart,moves);
 const {left,right,reason}=win?{left:10,right:10}:round,n=win?6:moves.length,active=live()&&!!s&&!failed&&!busy;
 const done=win||round.win;
 el('mode').textContent=win?'已借齐':formal()?'任务局':!s?'码头':'练习局';
 el('left').textContent=left;el('right').textContent=right;
 el('boat').style.transform='rotate('+Math.max(-9,Math.min(9,(right-left)*1.4))+'deg)';
 el('shafts').replaceChildren();el('waves').replaceChildren();
 charts[chart].forEach((count,i)=>{
  const label=win&&!moves?'已接':moves[i]==='L'?'左舷':moves[i]==='R'?'右舷':'第 '+(i+1)+' 轮';
  const card=document.createElement('li'),a=document.createElement('b');
  card.className=i<n?'past':i===n&&!reason&&!done?'current':'';
  a.textContent=count+' 支';card.textContent=label;card.append(a);el('waves').append(card);
 });
 for(const [side,num] of [[-1,left],[1,right]])for(let i=0;i<Math.min(num,10);i++){
  const arrow=document.createElement('i');
  arrow.style[side<0?'left':'right']=45+i*13+'px';
  arrow.style.top=53+i%3*7+'px';arrow.style.transform='rotate('+(side*(23+i%3*7))+'deg)';
  el('shafts').append(arrow);
 }
 el('takeL').disabled=el('takeR').disabled=!active||done||!!reason;
 el('undo').disabled=!active||done||!n;
 el('reset').disabled=!active||win||!n;
 el('station').disabled=!active;
 el('station').textContent=win?'找烦不怕领奖':'去中央车站';
 el('retry').hidden=!failed;el('retry').disabled=busy;
 el('retry').textContent=retry?'核对结果':'重新读取';
 el('station').hidden=failed;
 el('status').className=failed||reason||message?'error':'';
 el('status').textContent=busy?'正在核对任务进度……':message||reason||
   (win?'借箭成功！回中央车站找烦不怕领奖吧。':round.win?'两舷各十支，练习成功！':
   '第 '+(n+1)+' 轮将射来 '+charts[chart][n]+' 支箭，交给哪一舷？');
 el('tip').textContent=win?'进度已保存，奖励需回车站领取。':formal()?'方向键选船舷，退格撤回。全部接齐后自动交卷。':
  !s?'':s.status==='claimed'?'任务已领奖，还可以换阵练习。':s.status==='available'?'练习不计任务。去车站找烦不怕接取「草船借箭」。':
  '练习不计任务。先登记隐卫并完成三国前三关。';
 el('reset').textContent=!formal()&&round.win?'再练一阵':'重新开始';
}
function adopt(r,body){
 const v=body?r?.saga:r,s=v?.steps?.[3];
 if(!same(v)||!Number.isSafeInteger(v.revision)||v.revision<(view?.revision||0)||s?.id!==4||
    !['locked','available','active','ready','claimed'].includes(s.status)||s.need!==1||
    s.count!==Number(s.status==='ready'||s.status==='claimed')||
    ['active','ready'].includes(s.status)&&!sail(s.chart,'')||body&&(v.revision<=body.expectedRevision||!['ready','claimed'].includes(s.status)))
  throw Error('任务进度还没有核准。');
 if(s.status==='active'){
  if(!formal()||chart!==s.chart)moves='';
  chart=s.chart;
 }else if(s.status==='ready'){
  // 从别处解完再进码头，只展示结果，不猜测此前的操作顺序。
  if(chart!==s.chart||!sail(chart,moves).win)moves='';
  chart=s.chart;
 }else if(formal()||stage()?.status==='ready')moves='';
 view=v;failed=false;retry=null;
}
async function sync(body=null,note=''){
 if(!live()||busy||retry&&body!==retry)return;
 busy=true;message=note;const before=hint;draw();
 let reread='';
 try{
  const r=await api.request(body?'/api/kunta/action':'/api/kunta/saga',
   body?{method:'POST',body,adoptProfile:false}:{adoptProfile:false});
  if(live())adopt(r,body);
 }catch(e){
  if(!live())return;
  if(body&&e.status>=400&&e.status<500){
   retry=null;failed=false;moves='';reread=e.message||'进度已变化，请按新阵重试。';
  }else{
   failed=true;retry=body;message=body?'交卷结果尚未确认，请核对结果。':'未读到任务进度，请重试。';
  }
 }finally{
  busy=false;
  if(live()){
   if(reread||!failed&&hint>Math.max(before,view?.revision||0))sync(null,reread);
   else draw();
  }
 }
}
function move(key){
 if(!live()||busy||failed||!stage()||document.hidden||stage().status==='ready')return;
 const prev=sail(chart,moves);
 if(key==='reset'){
  if(!formal()&&prev.win)chart=(chart+1)%charts.length;
  moves='';
 }else if(key==='undo'&&!prev.win)moves=moves.slice(0,-1);
 else if((key==='L'||key==='R')&&!prev.win&&!prev.reason)moves+=key;
 else return;
 message='';
 if(formal()&&sail(chart,moves).win){
  let requestId;
  try{requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');}
  catch{moves=moves.slice(0,-1);message='无法生成操作编号，请使用安全连接重试。';draw();return;}
  sync({action:'sailSaga',stage:4,chart,moves,expectedRevision:view.revision,scene:'matou',server:target.server,requestId});
 }else draw();
}
function exit(){if(!closed)send({type:'box-world-close-game'});}
window.BoxSaga=Object.freeze({close:stop});
el('exit').onclick=exit;
el('retry').onclick=()=>sync(retry);
el('station').onclick=()=>{
 if(live()&&!busy&&!failed&&stage())send({type:'box-world:journey-go',rule:'saga',destination:'1',target});
};
for(const key of ['L','R','undo','reset'])el(key.length===1?'take'+key:key).onclick=()=>move(key);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape')return exit();
 if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
 const k=({ArrowLeft:'L',ArrowRight:'R',Backspace:'undo'})[e.key];
 if(k){e.preventDefault();if(!e.repeat)move(k);}
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&live()&&!busy&&!failed)sync();});
host.addEventListener('box:profile',check);
host.addEventListener('box:scenechanged',sceneChange);
host.addEventListener('box:kunta-updated',notice);
host.addEventListener('box:logout',stop);host.addEventListener('pagehide',stop);
window.addEventListener('pagehide',stop);
if(live())sync();else el('status').textContent='请回到码头点草船。';
