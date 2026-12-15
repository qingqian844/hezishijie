import {places,cast,motions,lengths,album,changeRoll,at,start,limit,locate,caption} from './story.js?v=1';
import {artwork,paint} from './picture.js?v=1';

const el=id=>document.getElementById(id);
const stage=el('stage'),roll=album(),choices=[],strip=el('strip'),time=el('time');
const words=el('words'),download=el('download'),announce=text=>{el('notice').textContent=text;};
let art,index=0,position=0,run=null,rec=null,drag=null,exportURL='',composing=false;
const photoCaption='点胶片换镜头，拖动角色安排站位。';
const shot=()=>roll[index];
const pad=n=>String(n).padStart(2,'0');
const stamp=s=>pad(Math.floor(s/60))+':'+pad(Math.floor(s%60));
const press=(node,v)=>node.setAttribute('aria-pressed',String(v));
const mime=stage.captureStream&&window.MediaRecorder?.isTypeSupported&&
  ['video/mp4;codecs=avc1.42E01F','video/webm;codecs=vp8','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
function clearVideo(){
  if(exportURL)URL.revokeObjectURL(exportURL);
  exportURL='';download.removeAttribute('href');download.hidden=true;
  el('record').hidden=!mime;
}
function button(root,label,onClick){
  const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=onClick;
  root.append(b);return b;
}
function group(id,values,field,picture){
  values.forEach((item,i)=>{
    const value=field==='seconds'?item:i,label=picture?item[0]:field==='seconds'?item+'秒':item;
    const b=button(el(id),label,()=>edit(s=>{s[field]=value;locate(s,s.x,s.y);}));
    if(picture){
      const img=document.createElement('img'),title=document.createElement('span');
      img.alt='';img.src=picture[i].src;title.textContent=label;b.replaceChildren(img,title);
    }
    choices.push({b,field,value});
  });
}
function preview(i){
  paint(strip.children[i].querySelector('canvas'),art,roll[i],.5);
}
function filmstrip(){
  strip.replaceChildren();
  roll.forEach((s,i)=>{
    const b=button(strip,'',()=>{stop();show(start(roll,i));});
    const c=document.createElement('canvas'),number=document.createElement('b');
    c.width=192;c.height=115;number.textContent=(i+1)+' · '+s.seconds+'秒';
    b.setAttribute('aria-label','第 '+(i+1)+' 镜，'+places[s.place][0]+'，'+s.seconds+' 秒');
    b.append(c,number);preview(i);
  });
  if(roll.length<limit)button(strip,'＋ 加一格',()=>arrange('add')).className='add';
  el('count').textContent=roll.length+' / '+limit+' 格';
}
function controls(){
  el('tools').disabled=!!run||!!rec;
  el('play').textContent=run?'Ⅱ 暂停':position>=start(roll)?'▶ 重播':position?'▶ 继续':'▶ 放映';
  el('prev').disabled=!!rec||index===0||!!run;
  el('next').disabled=!!rec||index===roll.length-1||!!run;
  el('remove').disabled=!!rec||roll.length===1||!!run;
  for(const id of ['time','photo','play','rewind'])el(id).disabled=!!rec;
  el('record').disabled=!!rec||!!run;
  for(const b of strip.children)b.disabled=!!rec||!!run&&b.classList.contains('add');
  choices.forEach(({b,field,value})=>press(b,shot()[field]===value));
  press(el('flip'),shot().flip);
  for(let i=0;i<roll.length;i++)press(strip.children[i],i===index);
  el('counter').textContent='第 '+(index+1)+' 镜';
  if(!composing&&words.value!==shot().words)words.value=shot().words;
}
function show(t,refresh=true){
  const total=start(roll);
  position=Math.max(0,Math.min(t,total));
  const frame=at(roll,position),changed=index!==frame.index;
  index=frame.index;time.max=total;time.value=position;
  const clock=stamp(position)+' / '+stamp(total);
  if(el('clock').value!==clock)el('clock').value=clock;
  if(refresh||changed){
    controls();
    stage.setAttribute('aria-label',places[shot().place][0]+'，'+cast[shot().actor][0]+'。点按、拖动或方向键移动角色');
  }
  paint(stage,art,shot(),frame.progress);
}
function mark(){
  clearVideo();announce('已修改第 '+(index+1)+' 镜。'+(mime?'成片不含声音，只保存到本机。':'可将当前画面存为剧照。'));
}
function edit(fn,keepTime=false){
  if(run||rec||!art)return;
  const seconds=shot().seconds;fn(shot());mark();
  if(seconds!==shot().seconds)filmstrip();
  else{
    preview(index);
    strip.children[index].setAttribute('aria-label','第 '+(index+1)+' 镜，'+places[shot().place][0]+'，'+shot().seconds+' 秒');
  }
  show(start(roll,index)+(keepTime?shot().seconds/2:0));
}
function arrange(op){
  if(run||rec||!art)return;
  index=changeRoll(roll,index,op);
  mark();filmstrip();show(start(roll,index));
}
function stop(){
  if(run)cancelAnimationFrame(run.frame);
  run=null;if(art)controls();
}
function play(){
  const current=run={from:position,when:performance.now(),frame:0};
  controls();
  function tick(now){
    if(current!==run)return;
    show(current.from+Math.max(0,now-current.when)/1000,false);
    if(position<start(roll))current.frame=requestAnimationFrame(tick);
    else{
      stop();
      if(rec)finish(rec,false);
      else announce('放映结束。选一格继续创作，或点重播。');
    }
  }
  current.frame=requestAnimationFrame(tick);
}
function finish(job,cancel){
  if(job!==rec)return;
  job.cancelled=job.cancelled||cancel;stop();
  if(job.recorder.state!=='inactive')job.recorder.stop();
  for(const track of job.stream.getTracks())track.stop();
}
function record(){
  if(!mime||run||rec)return;
  clearVideo();show(0);
  let stream;
  try{
    stream=stage.captureStream(25);
    const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:3500000});
    const job=rec={stream,recorder,parts:[],cancelled:false};
    recorder.ondataavailable=e=>{if(e.data.size)job.parts.push(e.data);};
    recorder.onerror=()=>finish(job,true);
    recorder.onstop=()=>{
      if(job!==rec)return;
      rec=null;stop();
      for(const track of stream.getTracks())track.stop();
      if(job.cancelled||!job.parts.length){announce('制片中断，分镜还在。请保持页面在前台，或改存剧照。');return;}
      exportURL=URL.createObjectURL(new Blob(job.parts,{type:recorder.mimeType||mime}));
      download.href=exportURL;download.download='白日梦工厂.'+(mime.startsWith('video/mp4')?'mp4':'webm');
      download.hidden=false;el('record').hidden=true;
      announce('剪好了！点「保存短片」把这段无声电影带走。');
    };
    recorder.start();show(0);announce('正在制片，请保持本页在前台。按 Esc 可取消。');play();
  }catch{
    rec=null;stop();stream?.getTracks().forEach(t=>t.stop());
    announce('此浏览器暂时不能制片，仍可放映或存剧照。');
  }
}
function photograph(){
  if(rec)return;
  stop();
  try{
    const a=document.createElement('a');a.download='白日梦工厂-第'+(index+1)+'镜.png';
    a.href=stage.toDataURL('image/png');a.click();
    announce('剧照已生成。请在浏览器下载列表中查看。');
  }catch{announce('剧照保存失败，请检查浏览器的下载设置。');}
}
function place(e){
  const r=stage.getBoundingClientRect();
  if(!r.width||!r.height)return;
  const x=(e.clientX-r.left)*stage.width/r.width,y=(e.clientY-r.top)*stage.height/r.height;
  edit(s=>locate(s,x,y),true);
}
function move(e){
  if(drag===e.pointerId&&!rec&&!run)place(e);
}
function syncWords(){
  if(composing||rec||run||!art)return;
  const clean=caption(words.value);
  if(words.value!==clean)words.value=clean;
  if(clean!==shot().words)edit(s=>{s.words=clean;});
}
function leave(){
  if(rec){finish(rec,true);return;}
  if(parent!==window)parent.postMessage({type:'box-world-close-game'},location.origin);
  else announce('从 BOX 乐园的倒数云朵进入，就能在这里回乐园。');
}
el('leave').onclick=leave;
window.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.repeat||e.isComposing||composing)return;
  e.preventDefault();leave();
});
window.addEventListener('pagehide',()=>{stop();if(rec)finish(rec,true);clearVideo();});
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)return;
  if(rec)finish(rec,true);
  else if(run){stop();announce('放映暂停了。点继续从这里接着看。');}
});
function setUp(assets){
  art=assets;
  group('places',places,'place',art.back);group('cast',cast,'actor',art.actors);
  group('motions',motions,'motion');group('lengths',lengths,'seconds');
  el('flip').onclick=()=>edit(s=>{s.flip=!s.flip;});
  for(const id of ['prev','next','remove'])el(id).onclick=()=>arrange(id);
  words.oninput=syncWords;words.oncompositionstart=()=>{composing=true;};
  words.oncompositionend=()=>{composing=false;syncWords();};
  stage.onpointerdown=e=>{
    if(run||rec||e.isPrimary===false||e.button!==0)return;
    drag=e.pointerId;stage.setPointerCapture?.(drag);place(e);
  };
  stage.onpointermove=move;
  stage.onlostpointercapture=stage.onpointercancel=stage.onpointerup=e=>{if(drag===e.pointerId)drag=null;};
  stage.onkeydown=e=>{
    const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(!direction||run||rec||e.isComposing)return;
    e.preventDefault();
    const step=e.shiftKey?25:5;
    edit(s=>locate(s,s.x+direction[0]*step,s.y+direction[1]*step),true);
  };
  time.oninput=()=>{if(!rec){stop();show(Number(time.value));}};
  el('play').onclick=()=>{
    if(rec)return;
    if(run){stop();announce('暂停中。可以移动进度条，或调整当前镜头。');return;}
    if(position>=start(roll))show(0);
    announce('正在放映 · 点击任意一格回到编辑台。');play();
  };
  el('rewind').onclick=()=>{stop();show(0);announce(photoCaption);};
  el('record').onclick=record;el('photo').onclick=photograph;
  clearVideo();filmstrip();show(0);announce(photoCaption);
}
artwork().then(setUp).catch(()=>announce('布景没能加载。请回乐园后再试一次。'));
