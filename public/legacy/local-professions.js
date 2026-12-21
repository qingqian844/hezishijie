/* Profession cards follow the recording. Course progress, minimum learning
 * time, fees and one-time rewards are committed by the server, not this UI. */
(function(root){
  'use strict';
  const ART='/legacy/life/';
  const FOOTBALL_ART=ART+'football-juggle/';
  let receipt=null,receiptUntil=0,lastReceipt='',activeFilm=null;
  let catalog=null,state=null,profile={},initTask=null,catalogTask=null,layer=null,panel=null;
  let mode='overview',selectedCareer='',selectedCourse='',open=false,busy=false,version=0,readTask=null;
  let replay=null,loading=null,practicePage=null,practiceLast=null;
  let clockAt=0,clockTick=0,timer=null,autoTask=null,autoBlocked='',notice='',noticeError=false,returnFocus=null,initialized=false,signature='';
  const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text);return el;};
  const button=(cls,label,fn)=>{const el=make('button',cls);el.type='button';el.setAttribute('aria-label',label);el.addEventListener('click',fn);return el;};
  const career=id=>catalog?.professions?.find(row=>row.id===id);
  const course=id=>catalog?.courses?.find(row=>row.id===id);
  const careerState=id=>state?.careers?.find(row=>row.id===id);
  const progress=id=>careerState(course(id)?.professionId)?.courses?.find(row=>row.id===id);
  const serverTime=()=>clockAt+Math.max(0,performance.now()-clockTick);
  const ownIdentity=()=>String(root.BoxAPI?.getProfile?.()?.account||profile.account||'');
  function vitalityNow(){
    const v=state?.vitality;
    if(!v)return null;
    const time=serverTime();
    if(!v.nextAt||time>=v.resetAt)return {...v,value:v.max,seconds:0};
    const steps=time<v.nextAt?0:1+Math.floor((time-v.nextAt)/v.recoveryMs);
    const value=Math.min(v.max,v.value+steps);
    const seconds=value>=v.max?0:Math.ceil((Math.min(v.resetAt,v.nextAt+steps*v.recoveryMs)-time)/1000);
    return {...v,value,seconds};
  }
  function vitalityText(v){
    if(!v.seconds)return '已满';
    const clock=Math.floor(v.seconds/60)+':'+String(v.seconds%60).padStart(2,'0');
    return clock+(v.resetAt-serverTime()<=v.seconds*1000?' 补满':' +1');
  }
  function tickVitality(){
    const meter=panel?.querySelector('.prof-vitality'),v=vitalityNow();
    if(!meter||!v)return;
    const left='活力 '+v.value+'/'+v.max,renew=vitalityText(v);
    const count=meter.querySelector('b'),time=meter.querySelector('small');
    if(count.textContent!==left)count.textContent=left;
    if(time.textContent!==renew)time.textContent=renew;
    meter.dataset.low=String(v.value===0);
    meter.title='每节新课消耗 1 点。当天重试不重复扣。每 3 分钟恢复 1 点，北京时间零点补满。';
  }
  function prepaid(data){return data?.prepaid&&serverTime()<state?.vitality?.resetAt;}
  async function beginLesson(row,auto=false){
    const data=progress(row.id),v=vitalityNow();
    if(auto&&v&&v.value<v.perLesson&&!prepaid(data)){
      notify('活力用完啦，连看已暂停。恢复后点开始继续。');
      return null;
    }
    return action('start',{courseId:row.id,...(v?{lesson:data.completed}:{})});
  }
  function adopt(value){if(!value||value.account!==ownIdentity())return;profile=root.BoxAPI?.adopt?.(value)||root.BoxAPI?.getProfile?.()||value;}
  function accept(data){if(data.profile)adopt(data.profile);if(data.professions?.owner?.account===ownIdentity()){state=data.professions;clockAt=Number(data.serverTime)||Date.now();clockTick=performance.now();if(open&&mode==='overview'&&state.active&&course(state.active.courseId)){selectedCourse=state.active.courseId;selectedCareer=course(selectedCourse).professionId;mode='course';}}render();}
  function notify(text,error=false){notice=String(text||'');noticeError=error;signature='';render();}
  async function loadCatalog(){if(catalog)return catalog;if(!catalogTask)catalogTask=root.BoxAPI.request('/api/professions/catalog',{adoptProfile:false}).then(data=>{if(!Array.isArray(data.professions)||!Array.isArray(data.courses))throw Error('职业资料暂时无法读取');catalog=data;return data;}).catch(error=>{catalogTask=null;throw error;});return catalogTask;}
  async function refresh(){
    if(busy||!root.BoxAPI?.request)return null;const token=version,account=ownIdentity();if(readTask?.token===token)return readTask.promise;
    const task={token,promise:null};task.promise=(async()=>{try{await loadCatalog();const data=await root.BoxAPI.request('/api/professions',{adoptProfile:false});if(token===version&&account===ownIdentity())accept(data);return data;}catch(error){if(token===version)notify(error.message||'职业读取失败',true);return null;}finally{if(readTask===task)readTask=null;}})();readTask=task;return task.promise;
  }
  async function action(action,body={}){
    let readAfterAction=false;
    if(busy||!root.BoxAPI?.request)return null;busy=true;version++;const token=version,account=ownIdentity();signature='';render();
    try{const data=await root.BoxAPI.request('/api/professions/action',{method:'POST',body:{action,...body},adoptProfile:false});
      if(token!==version||account!==ownIdentity()){
        if(account===ownIdentity())adopt(data.profile);
        return null;
      }
      accept(data);
      if(action==='finish')showReceipt(data);
      const practice=action==='finish'&&data.outcome?.why&&data.outcome.courseId===selectedCourse;
      if(practice)practiceLast=data.outcome;
      if(action==='start'||action==='stop')practiceLast=null;
      notice=practice||action==='finish'&&!data.replayed&&data.outcome?.rewards?.coins?'':action==='start'?'':data.message||'';
      noticeError=data.practiceCorrect===false;autoBlocked='';return data;
    }catch(error){if(token===version){notice=error.message||'学习操作失败，请重试';noticeError=true;if(action==='finish')autoBlocked=body.sessionId;
      if(['LESSON_CHANGED','VITALITY_LOW'].includes(error.code))readAfterAction=true;
    }return null;}
    finally{busy=false;signature='';if(open){render();if(token!==version||readAfterAction)refresh();}}
  }
  function portrait(row,cls='prof-portrait'){const el=make('span',cls);el.setAttribute('aria-hidden','true');el.style.backgroundPosition=((row?.artIndex||0)*100/3)+'% 50%';return el;}
  function badge(n,lit){
    const stars=make('span','prof-source-stars');
    stars.setAttribute('role','img');stars.setAttribute('aria-label','已点亮 '+lit+' / '+n+' 星');
    for(let i=0;i<n;i++){
      const star=make('span','prof-source-star');
      star.style.backgroundPosition=(i<lit?'0%':'100%')+' 50%';stars.append(star);
    }
    return stars;
  }
  function coursePortrait(kind,role){
    const art=make('img','prof-recorded-'+role);
    art.src=ART+'lessons/'+kind+'-'+role+'-v1.png';art.alt='';art.draggable=false;return art;
  }
  function showReceipt(data){
    const {outcome,receiptId}=data||{};
    if(!open||!layer||data.replayed||!receiptId||receiptId!==outcome?.receiptId||
       outcome.courseId!==selectedCourse||data.professions?.owner?.account!==ownIdentity()||
       data.profile?.revision<profile.revision||receiptId===lastReceipt)return;
    lastReceipt=receiptId;
    const reward=outcome.rewards;if(!reward)return;
    const rows=[];
    const add=(label,number,art)=>{
      if(!Number.isSafeInteger(number)||number<=0)return;
      const line=make('span','prof-receipt-line');
      if(art){const img=make('img');img.src=art;img.alt='';line.append(img);}
      line.append(make('b','',label+' +'+number));rows.push(line);
    };
    add('盒币',reward.coins,'/legacy/UI/spirit-learning/coins-v1.png');
    add('荣誉',reward.honor,'/legacy/UI/missions/honor-60002-v1.png');
    add('快乐',reward.happiness);
    for(const item of reward.items||[])add(item.name,item.quantity);
    if(outcome.earnedStar)add('星星',1);
    if(!rows.length)return;
    clearReceipt();
    receipt=make('div','prof-receipt');receipt.setAttribute('role','status');
    receipt.append(...rows);layer.append(receipt);
    receiptUntil=performance.now()+2350;
  }
  function clearReceipt(){receipt?.remove();receipt=null;receiptUntil=0;}
  function closeFilm(){
    if(!activeFilm)return;
    const old=activeFilm;activeFilm=null;
    old.pause?.();old.removeAttribute?.('src');old.load?.();old.remove();
  }
  function playFilm(screen,lesson,elapsed){
    // Silent, tightly cropped view of the recorded lesson. The local stage is
    // always behind it: no codec/network error can trap a learner or give XP.
    if(!lesson.clip||!/^([a-z]+)$/.test(lesson.clip)||reducedMotion())return;
    const film=make('video','prof-lesson-film');if(!film.play)return;
    activeFilm=film;
    film.muted=true;film.defaultMuted=true;film.playsInline=true;film.preload='auto';
    film.setAttribute('muted','');film.setAttribute('playsinline','');
    film.setAttribute('aria-hidden','true');film.disablePictureInPicture=true;film.hidden=true;
    const current=()=>open&&activeFilm===film&&mode==='course'&&screen.isConnected;
    const fail=()=>{if(activeFilm===film)closeFilm();};
    film.addEventListener('error',fail);
    film.addEventListener('loadedmetadata',()=>{
      if(!current())return;
      const seek=Math.min(Math.max(0,elapsed()/1000),Math.max(0,film.duration-.1));
      if(seek>.22&&Number.isFinite(seek))try{film.currentTime=seek;}catch{}
    });
    film.addEventListener('playing',()=>{if(current())film.hidden=false;});
    screen.append(film);
    film.src=ART+'lessons/'+lesson.clip+'-v1.mp4';
    try{film.play()?.catch(fail);}catch{fail();}
  }
  const reducedMotion=()=>!!root.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const totalFor=row=>row.total||row.lessons.length;
  const within=(row,count)=>count===totalFor(row)?row.lessons.length:count%row.lessons.length;
  const clipIndex=(row,data,active)=>replayPart()??(active?active.lesson:data.completed)%row.lessons.length;
  function replayLessons(row,index=null){
    clearReceipt();replay={courseId:row.id,startedAt:performance.now(),index};notice='';signature='';render();
  }
  function mount(){
    if(layer)return;returnFocus=document.activeElement;layer=make('div','professions-layer');layer.id='professionsLayer';layer.addEventListener('pointerdown',e=>e.stopPropagation());layer.addEventListener('click',e=>e.stopPropagation());
    layer.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();quit();}else if(event.key==='Tab'){const controls=[...panel.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')],first=controls[0],last=controls.at(-1);if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel)){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===panel)){event.preventDefault();first?.focus();}}});
    panel=make('section','prof-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.tabIndex=-1;layer.append(panel);document.body.append(layer);panel.focus();timer=setInterval(tick,500);
  }
  function hide(){
    loading?.cancel();loading=null;if(!state)initTask=null;
    closeFilm();clearReceipt();lastReceipt='';open=false;practicePage=practiceLast=null;replay=null;version++;clearInterval(timer);layer?.remove();layer=null;panel=null;signature='';if(returnFocus?.isConnected)returnFocus.focus?.();returnFocus=null;}
  async function quit(){
    if(!open||busy)return;
    if(!loading&&mode==='course'&&state?.active?.courseId===selectedCourse){
      const result=await action('stop',{sessionId:state.active.id});
      if(!result)return;
    }
    hide();
  }
  function showCareer(id){if(!career(id)?.courses?.length||!careerState(id))return;clearReceipt();notice='';replay=null;selectedCareer=id;selectedCourse='';mode='career';signature='';render();}
  function showCourse(id){const row=course(id),data=progress(id);if(!row||!data?.unlocked)return;clearReceipt();notice='';replay=null;selectedCareer=row.professionId;selectedCourse=id;practicePage=row.practice&&data.completed===row.total?0:null;practiceLast=null;mode='course';autoBlocked='';signature='';render();tick();}
  function replayPart(){
    if(!replay)return null;
    let elapsed=Math.max(0,performance.now()-replay.startedAt);
    const lessons=course(replay.courseId)?.lessons||[];
    if(replay.index!==null)return elapsed<lessons[replay.index]?.durationMs?replay.index:null;
    for(let i=0;i<lessons.length;i++){
      if(elapsed<lessons[i].durationMs)return i;
      elapsed-=lessons[i].durationMs;
    }
    return null;
  }
  const lessonArt={chef:'food',football:'juggle'};
  async function openCareer(row,control){
    if(loading||!open||busy||mode!=='overview')return;
    const art=lessonArt[row.id],token=version,account=ownIdentity();
    const job=art&&root.BoxLoading?.waitForArt?.({
      layer,panel,label:row.name,urls:[ART+'lessons/'+art+'-pin-v1.png',
        ART+'lessons/'+art+'-thumb-v1.png',ART+'profession-preview/stars-v1.png'],
      onCancel(){if(control.isConnected)control.focus({preventScroll:true});}
    });
    if(job){
      loading=job;
      const loaded=await job.promise;
      if(job!==loading)return;
      loading=null;
      if(!loaded||!open||busy||token!==version||account!==ownIdentity()||mode!=='overview')return;
    }
    showCareer(row.id);panel?.focus({preventScroll:true});
  }
  async function show(){
    if(loading)return;
    const hadState=!!state;
    open=true;mode='overview';notice='';noticeError=false;signature='';mount();render();
    const opening=panel;
    // Join the existing catalog/profile read. Cancelling this cover must
    // never stop an active server lesson or start a second one.
    const ready=hadState?init().then(()=>{if(opening===panel)return refresh();}):init();
    const job=root.BoxLoading?.waitForArt?.({
      layer,panel,label:'盒子职业',hide:true,onCancel:hide,ready,
      urls:[ART+'profession-portraits.png','/legacy/canvas/yinwei/assets/mission-close-v2.png']
    });
    if(job){
      loading=job;
      const loaded=await job.promise;
      if(job!==loading)return;
      loading=null;if(!loaded)return;
    }else await ready;
    if(!open||panel!==opening)return;
    const active=state?.active;
    if(active&&course(active.courseId)){
      selectedCourse=active.courseId;selectedCareer=course(selectedCourse).professionId;practicePage=practiceLast=null;
      mode='course';signature='';render();tick();
    }
  }
  function footer(text,label,fn){const el=button('prof-gold-button',label||text,fn);el.textContent=text;return el;}
  function displayProgress(bar,fraction,completed){
    const amount=Math.max(0,Math.min(1,Number(fraction)||0));bar.dataset.fraction=String(amount);
    bar.setAttribute('aria-valuenow',String(completed));
    for(let index=0;index<bar.children.length;index++){
      const segment=bar.children[index],fill=Math.max(0,Math.min(1,amount*bar.children.length-index));
      segment.dataset.complete=String(fill>=1);segment.children[0].style.width=(fill*100)+'%';
    }
  }
  function progressBar(completed,total){
    const bar=make('div','prof-progress');bar.dataset.displaySegments=String(total);
    bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','已完成课程进度');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax',String(total));
    for(let part=0;part<total;part++){const segment=make('i','');segment.append(make('span','prof-progress-fill'));bar.append(segment);}
    displayProgress(bar,completed/total,completed);return bar;
  }
  function playbackFraction(row,data,active){
    if(replay?.courseId===row.id&&replay.index!=null)return within(row,data.completed)/row.lessons.length;
    if(replay?.courseId===row.id){const total=row.lessons.reduce((sum,lesson)=>sum+lesson.durationMs,0);return Math.min(1,Math.max(0,performance.now()-replay.startedAt)/total);}
    const duration=active?active.readyAt-active.startedAt:0;
    const part=duration>0?Math.max(0,Math.min(1,(serverTime()-active.startedAt)/duration)):0;
    return Math.min(1,(within(row,data.completed)+part)/row.lessons.length);
  }
  // Coordinates are ball centres on a 570 x 308 pitch. The fourth component
  // is height above the turf; the shadow always follows the ground track.
  // Each example has a lead-in and a hold so the landing is easy to see.
  const drills={
    cushion:[[10,497,253],[39,270,253],[53,229,253],[70,214,253]],
    sole:[[10,497,249],[47,198,249],[67,198,249],[87,273,249]],
    outside:[[10,493,201],[48,221,243],[80,304,276]],
    bounce:[[8,497,253,150],[27,390,253],[38,324,253,54],[49,259,253],[58,209,253,15],[75,192,253]],
    turn:[[10,493,213],[43,224,248],[58,187,250],[81,87,227]],
    ground:[[15,140,253],[65,399,240]],
    return:[[10,397,240],[40,150,253],[55,150,253],[86,397,240]],
    lead:[[15,142,253],[65,456,203]],
    relay:[[10,144,251],[41,282,175],[55,282,175],[87,411,239]],
    wall:[[10,144,253],[39,397,240],[54,397,240],[84,299,176]],
    near:[[24,141,257],[65,376,188,12]],
    far:[[24,141,257],[68,501,187,31]],
    lift:[[20,141,257],[38,227,230,103],[48,293,221,140],[56,352,207,134],[74,468,182,59]],
    curl:[[20,141,256],[34,217,268,15],[49,326,277,28],[63,429,246,34],[77,496,181,27]],
    set:[[10,139,257],[34,235,221],[52,235,221],[76,436,183,38]]
  };
  function drillStage(stage,row,lesson,index,elapsed){
    const skill=row.id.slice('football-'.length);
    const {drill}=lesson,path=drills[drill];
    if(!path)return;
    stage.dataset.skill=skill;stage.dataset.drill=drill;
    const net=skill==='free-kick',wall=drill==='curl'||drill==='lift';
    if(net)stage.append(make('span','prof-drill-net'));
    const marker=make('span','prof-drill-target'),shadow=make('span','prof-drill-shadow');
    stage.append(marker,shadow,make('span','prof-drill-name',(index+1)+' / '+row.lessons.length+'　'+lesson.title));
    const [,goalX,goalY,height=0]=path.at(-1);
    marker.style.left=goalX+'px';marker.style.top=(goalY-height+(net?0:11))+'px';
    // Keep the route legible with reduced motion or no Web Animations support.
    for(let i=1;i<path.length;i++){
      const [,x,y,h=0]=path[i-1],[,u,v,k=0]=path[i],distance=Math.hypot(u-x,v-k-y+h);
      const steps=Math.ceil(distance/26);
      for(let j=1;j<steps;j++){
        const dot=make('i','prof-drill-dot'),t=j/steps;
        dot.style.left=(x+(u-x)*t)+'px';dot.style.top=(y-h+(v-k-y+h)*t)+'px';stage.append(dot);
      }
    }
    const animate=stage.dataset.playing==='true',timing={duration:lesson.durationMs,delay:-Math.max(0,elapsed),fill:'both'};
    const move=(node,frames)=>{
      node.style.transform=frames[0].transform;
      if(!animate||typeof node.animate!=='function')return;
      // Explicit holds avoid interpolating back to the sprite's CSS origin.
      if(frames[0].offset>0)frames.unshift({...frames[0],offset:0});
      if(frames.at(-1).offset<1)frames.push({...frames.at(-1),offset:1});
      node.animate(frames,timing);
    };
    // The original local sprite sheet has three front poses and one back.
    const person=(name,x,y,w,steps,reverse=false)=>{
      const actor=stage.querySelector('.prof-football-'+name);
      actor.style.display='block';actor.style.width=actor.style.height=w+'px';
      actor.style.left=(x-w/2)+'px';actor.style.top=(y-w)+'px';
      if(reverse)actor.style.backgroundPosition='100% 50%';
      move(actor,steps.map(([t,u=0,v=0,r=0])=>({offset:t/100,transform:'translate('+u+'px,'+v+'px) rotate('+r+'deg)'})));
    };
    const kick=t=>[[t-8],[t-3,0,0,-9],[t,9,-1,7],[t+9]];
    if(skill==='stop'){
      person('hero',142,274,160,drill==='turn'?[[39],[48,-7,0,-8],[61,-20,0,6],[90,-68,-21,-4]]:[[31],[47,10,0,7],[59,-7,0,-5],[72]]);
    }else{
      person('hero',91,277,128,drill==='wall'?[[7],[12,7,0,7],[25],[76,155,-75,-4],[86,155,-75,4],[95,155,-75]]:kick(drill==='return'?55:path[0][0]));
      if(skill==='pass'){
        person('friend-left',460,263,119,drill==='lead'?[[8,-110,0],[66,44,-35,4],[76,44,-35]]:kick(drill==='return'?10:drill==='wall'?54:path.at(-1)[0]));
        if(drill==='relay')person('friend-right',283,187,97,kick(55));
      }else if(wall){
        person('friend-left',272,224,94,[[33],[44,0,-10],[55]]);
        person('friend-right',340,224,94,[[35],[46,0,-10],[57]]);
      }else if(drill==='set')person('friend-left',193,226,107,kick(52),true);
    }
    const ball=stage.querySelector('.prof-football-ball');
    const point=(x,y)=>'translate('+x+'px,'+y+'px)';
    let turn=0,last=path[0][1];
    move(ball,path.map(([t,x,y,h=0])=>{
      turn+=(x-last)*2.5;last=x;
      return {offset:t/100,transform:point(x,y-h)+' rotate('+turn+'deg)'};
    }));
    move(shadow,path.map(([t,x,y,h=0])=>({offset:t/100,transform:point(x,y+17)+' scale('+(1-h/310)+')'})));
  }
  function footballStage(screen,row,playing,index,elapsed){
    const stage=make('div','prof-football-stage');stage.dataset.juggle=String(row.id==='football-juggle');stage.dataset.shot='front';stage.setAttribute('aria-hidden','true');
    const pitch=make('img','prof-football-pitch');pitch.src=FOOTBALL_ART+'pitch-v1.png';pitch.alt='';pitch.draggable=false;stage.append(pitch);
    const lesson=row.lessons[index];
    for(const role of ['friend-left','friend-right','hero']){const actor=make('span','prof-football-actor prof-football-'+role);stage.append(actor);}
    const ball=make('img','prof-football-ball');ball.src=FOOTBALL_ART+'stripe-ball-v1.png';ball.alt='';ball.draggable=false;stage.append(ball);stage.dataset.playing=String(playing&&!reducedMotion());screen.append(stage);
    if(lesson.drill)drillStage(stage,row,lesson,index,elapsed);
  }
  function startCourse(row,data,active){
    if(active)action('finish',{sessionId:active.id});
    else if(data.completed<totalFor(row))beginLesson(row);
    else replayLessons(row);
  }
  function tickVisuals(){
    if(!open||mode!=='course'||!panel)return;const row=course(selectedCourse),data=progress(selectedCourse);if(!row||!data||row.practice)return;
    const active=state.active?.courseId===row.id?state.active:null,bar=panel.querySelector('.prof-course-progress')?.querySelector('.prof-progress');
    const count=within(row,data.completed);
    if(bar)displayProgress(bar,playbackFraction(row,data,active),count);
    const index=clipIndex(row,data,active),lesson=row.lessons[index];
    if(lesson.choices&&(active||replay)){
      const elapsed=active?serverTime()-active.startedAt:(performance.now()-replay.startedAt)%lesson.durationMs;
      if(elapsed>=lesson.durationMs*.65)revealAnswer(panel.querySelector('.prof-chef-board'),lesson);
    }
    if(lesson.then&&(active||replay)){
      const caption=panel.querySelector('.prof-caption');
      const elapsed=active?serverTime()-active.startedAt:(performance.now()-replay.startedAt)%lesson.durationMs;
      const text=elapsed>=lesson.durationMs*.48?lesson.then:lesson.caption;
      if(caption&&caption.textContent!==text)caption.textContent=text;
    }
    const stage=panel.querySelector('.prof-football-stage');if(!stage||row.id!=='football-juggle')return;
    let elapsed=0,playing=false;
    if(replay?.courseId===row.id){elapsed=Math.max(0,performance.now()-replay.startedAt)%row.lessons[0].durationMs;playing=replayPart()!==null;}
    else if(active){elapsed=Math.max(0,serverTime()-active.startedAt);playing=serverTime()<active.readyAt;}
    const reduced=!!root.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const phase=elapsed/row.lessons[0].durationMs;
    stage.dataset.shot=!playing||reduced?'front':phase<.18?'close':phase<.48?'group':phase<.82?'front':'side';stage.dataset.playing=String(playing&&!reduced);
  }
  function render(){
    if(!open||!panel)return;const next=JSON.stringify([mode,selectedCareer,selectedCourse,state,busy,catalog?.courses?.length,profile.coins,notice,noticeError,replayPart()]);if(signature===next)return;signature=next;
    const oldFocus=document.activeElement?.getAttribute?.('aria-label');closeFilm();panel.replaceChildren();panel.className='prof-panel'+(mode==='course'?' prof-course-panel':'');
    const title=mode==='overview'?'盒子职业':mode==='rack'?'职业帽':mode==='career'?(career(selectedCareer)?.name||'盒子职业')+'Lv'+(careerState(selectedCareer)?.level||1):(course(selectedCourse)?.title||'学习');panel.setAttribute('aria-label',title);
    panel.append(make('h2','prof-title-ribbon',title));const close=button('prof-close','关闭职业窗口',quit);close.disabled=busy;panel.append(close);
    if(state?.vitality){
      const meter=make('div','prof-vitality');meter.append(make('b'),make('small'));panel.append(meter);
    }
    if(!catalog||!state){panel.append(make('div','prof-loading','正在读取职业资料…'));const retry=footer('重新读取','重新读取职业资料',()=>refresh());retry.disabled=busy;panel.append(retry);}
    else if(mode==='overview')renderOverview();else if(mode==='career')renderCareer();else if(mode==='rack')renderRack();else renderCourse();
    if(notice&&!(mode==='course'&&course(selectedCourse)?.practice)){const text=make('p','prof-notice',notice);text.dataset.error=String(noticeError);text.setAttribute('aria-live','polite');panel.append(text);}
    const restore=[...panel.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')].find(el=>el.getAttribute('aria-label')===oldFocus);restore?.focus();tickDisplay();
  }
  function hint(target,id,copy){
    const note=make('span','prof-hint',copy);
    note.id=id;note.setAttribute('role','tooltip');
    target.setAttribute('aria-describedby',id);target.append(note);
  }
  function careerPin(row,art){
    const first=course(row.courses[0]),learn=first&&progress(first.id);
    if(!first||!learn)return portrait(row,'prof-badge-portrait');
    const football=row.id==='football',name=football?'追风少年':'爱吃饭';
    const pin=button('prof-career-pin',name,()=>pin.focus());
    pin.append(coursePortrait(art,'pin'),make('span','prof-pin-label',name));
    const intro=football?'想成为球场上的追风少年么？赶快开始学习颠球技能吧！':'好好吃饭，做个健康的小盒子！';
    const stars=Math.floor(learn.completed/first.lessons.length);
    // A guide to the first skill, not an inventory medal or a reward button.
    hint(pin,'prof-pin-hint',intro+'\n'+first.title+' '+learn.completed+' / '+totalFor(first)+' 段\n已点亮 '+stars+' / '+first.stars+' 星');
    return pin;
  }
  function renderOverview(){
    const grid=make('div','prof-card-grid');
    for(const row of catalog.professions){
      const available=!!row.courses?.length;
      const control=button('prof-card',row.name,()=>{
        if(available)openCareer(row,control);
        else control.focus();
      });
      control.disabled=busy;
      control.append(make('span','prof-pin'),portrait(row));
      if(available){
        control.append(make('span','prof-card-level','Lv'+(careerState(row.id)?.level||1)));
      }else{
        // Shown alongside the careers in episode one, but not empty courses.
        control.setAttribute('aria-disabled','true');
      }
      control.append(make('strong','prof-card-name',row.name));
      hint(control,'prof-tip-'+row.id,available?row.description:'即将开放');
      grid.append(control);
    }
    for(let index=0;index<4;index++){const control=button('prof-card prof-card-locked','未开放职业 '+(index+1),()=>{});control.disabled=true;control.append(make('span','prof-pin'),make('span','prof-question','?'),make('strong','prof-card-name',''));grid.append(control);}panel.append(grid,make('div','prof-page','◀　1/1　▶'));
  }
  function careerHats(row){
    return (catalog.hats||[]).filter(hat=>row.courses.includes(hat.courseId));
  }
  function renderRack(){
    const row=career(selectedCareer),rack=make('div','prof-rack');
    panel.className+=' prof-rack-panel';
    panel.append(make('p','prof-rack-tip',row.name+' · 学完指定课程就能领取职业帽'));
    for(const hat of careerHats(row)){
      const status=state.hats?.find(entry=>entry.id===hat.id)?.status;
      const card=make('div','prof-hat'),picture=make('div','prof-hat-picture'),art=make('span','prof-hat-art');
      const icon=root.BoxVideoWear?.icon?.(hat.id);
      if(hat.id==='10318'){
        art.style.backgroundImage='url("canvas/mall/assets/wear/custom/10318/s.png")';
        art.style.backgroundSize='contain';art.style.backgroundPosition='center';
      }else if(icon?.frame){
        // The SVG preserves its sheet aspect ratio. A fixed 120×84 box
        // would center/crop tall toques or bleed an adjacent side view.
        const frame=icon.frame,scale=Math.min(146/frame.width,84/frame.height);
        art.style.width=frame.width*scale+'px';art.style.height=frame.height*scale+'px';
        art.style.backgroundImage='url("'+icon.src+'")';
        art.style.backgroundSize=(frame.sheetWidth/frame.width)*100+'% 100%';
      }
      art.setAttribute('aria-hidden','true');picture.append(art);
      card.append(picture,make('b','prof-hat-name',hat.name),
        make('span','prof-hat-requirement','学完《'+course(hat.courseId).title+'》'));
      if(status==='ready'){
        const claim=footer('领取','领取'+hat.name,()=>{
          if(!busy&&open&&mode==='rack'&&selectedCareer===row.id&&panel?.contains(claim))action('claimHat',{hatId:hat.id});
        });
        claim.disabled=busy;card.append(claim);
      }else{
        const info=make('span','prof-hat-status',
          {owned:'已拥有',claimed:'已领取',reserved:'市场托管中'}[status]||'尚未学完');
        info.dataset.status=status||'locked';card.append(info);
      }
      rack.append(card);
    }
    const back=footer('返回课程','返回'+row.name+'课程',()=>{if(!busy&&open&&panel?.contains(back))showCareer(row.id);});
    back.disabled=busy;
    panel.append(rack,make('p','prof-rack-note','本地练习赠礼 · 免费领一次，不可转卖 · 背包戴上后，伙伴点你就能'+(row.id==='chef'?'学厨':'学球')),back);
  }
  function renderCareer(){
    const row=career(selectedCareer),data=careerState(selectedCareer);
    const art=lessonArt[row.id];
    panel.className+=' prof-career-panel';
    panel.append(make('p','prof-description',row.description),art?careerPin(row,art):portrait(row,'prof-badge-portrait'));
    if(careerHats(row).length&&state.hats){
      const ready=careerHats(row).some(h=>state.hats.some(s=>s.id===h.id&&s.status==='ready'));
      const rack=footer('职业帽','查看'+row.name+'职业帽',()=>{
        if(busy||!open||mode!=='career'||!panel?.contains(rack))return;
        clearReceipt();notice='';mode='rack';signature='';render();
      });
      rack.className+=' prof-see-hats';rack.disabled=busy;
      if(ready){rack.dataset.ready='true';rack.title='有职业帽可以领取';}
      panel.append(rack);
    }
    const list=make('div','prof-skill-list');
    const learned=data.courses.filter(c=>course(c.id)&&c.completed===totalFor(course(c.id))).length;
    const visible=row.id==='chef'?Math.min(learned+3,row.courses.length):row.courses.length;
    for(let index=0;index<Math.max(3,visible);index++){
      const id=row.courses[index],item=course(id),learn=data.courses.find(c=>c.id===id),available=!!learn?.unlocked;
      const card=make('div','prof-skill-card'+(available?' prof-skill-open':''));
      const title=available||index>0&&data.courses[index-1]?.unlocked?item?.title:null;
      if(available)card.append(item.perLesson&&art?coursePortrait(art,'thumb'):portrait(row,'prof-skill-portrait'));
      else card.append(make('span','prof-lock'));
      const body=make('div','prof-skill-body');body.append(make('b','prof-skill-title','第'+(index+1)+'步：'+(title||'???')));
      if(available){
        const done=learn.completed>=totalFor(item);
        const lit=Math.floor(learn.completed/item.lessons.length);
        const fee=!state.vitality?(item.practice?'免费实习':'免费学习'):done?'重温免费':prepaid(learn)?'本节已扣':'活力 1 / 节';
        if(item.perLesson){
          card.append(badge(item.stars,lit));
          const text=item.id==='chef-food'?'15 荣誉 · 三叶草、彩色玻璃等材料':'荣誉 · 幼毛虫、布料等材料';
          body.append(make('p','prof-skill-fee',fee+'　每段首次完成：18＋9 盒币'),make('p','prof-source-rewards',text));
        }else if(item.practice){
          body.append(make('p','prof-skill-copy','互动实习 · 已解答 '+learn.completed+' / '+item.total+' 题'),
            make('p','prof-skill-fee',fee+'　首次学完：'+item.rewardCoins+' 盒币'));
        }else{
          const materials=item.materials.map(m=>m.name).join('、');
          const note=item.lessons[0].choices?'选材练习 · ':'';
          body.append(make('p','prof-skill-copy',note+(done?'已经学会':'学完五课')+(materials?' · '+materials:'')),
            make('p','prof-skill-fee',fee+'　首次学完：'+item.rewardCoins+' 盒币'));
        }
        body.append(progressBar(within(item,learn.completed),item.lessons.length));
        const learnButton=button('prof-learn-button',done?'重温'+item.title:'学习'+item.title,()=>{
          if(busy||!open||!panel?.contains(learnButton))return;
          showCourse(id);
          if(!state.active&&!done&&(item.id==='football-juggle'||item.practice))startCourse(item,learn,null);
        });
        learnButton.textContent=done?'重温':'学习';learnButton.disabled=busy;card.append(learnButton);
      }else body.append(make('p','prof-skill-copy',item?'学完前一项本领后开放':'更多本领等待开放'));
      card.append(body);list.append(card);
    }
    panel.append(list,footer('知道了','返回职业总览',()=>{
      mode='overview';notice='';signature='';render();
      panel.querySelectorAll('.prof-card')[catalog.professions.indexOf(row)]?.focus();
    }));
    if(learned>1)list.scrollTop=(learned-1)*115;
  }
  // Choices are optional, including before Start and on replay. No answer
  // goes to the store or changes fees, timing, grants, food or farm stock.
  function ingredientIcon(name){
    const el=make('span','prof-food-picture');
    el.setAttribute('aria-hidden','true');
    const crop={苹果:4,番茄:5,小麦:6,橙子:7,玉米:9,香蕉:10}[name];
    const food=['啃得鸭','米当老','下气可乐','爆爆鸡翅','上好薯条'].indexOf(name);
    const kit=['盐','香油','鲫鱼'].indexOf(name);
    const art=(file,size='contain',pos='center')=>{
      Object.assign(el.style,{backgroundImage:'url("/legacy/'+file+'")',backgroundSize:size,backgroundPosition:pos});
    };
    if(Number.isInteger(crop))art('life/extended-crops.png','800% 600%',(crop%8*100/7)+'% '+(Math.floor(crop/8)*20)+'%');
    else if(food!==-1)art('canvas/supperzzle/img/uni/'+food+'.png');
    else if(kit!==-1)art('UI/item/chef-materials.svg','200% 200%',(kit%2*100)+'% '+(Math.floor(kit/2)*100)+'%');
    else if(name==='面团')art('UI/item/profession-materials.svg','400% 200%','66.66667% 100%');
    else if(name==='吐司')art('UI/collection-native/bread.png');
    return el;
  }
  function revealAnswer(board,lesson){
    if(!board||board.dataset.answered)return;
    board.dataset.answered='yes';
    for(const choice of board.querySelectorAll('.prof-ingredient')){
      choice.dataset.result=choice.dataset.name===lesson.answer?'right':'';
      choice.setAttribute('aria-disabled','true');
    }
    board.querySelector('.prof-chef-note').textContent=lesson.caption;
  }
  function kitchenStage(screen,row,index,lesson,complete){
    const board=make('div','prof-chef-board');
    const tag=make('b','prof-chef-tag',complete?'全五课完成':'选材练习 · 第 '+(index+1)+' 课');
    board.append(tag);screen.append(board);
    if(complete){
      board.append(make('p','prof-chef-question','小厨师，这一关学会啦！'),make('p','prof-chef-note','点播放键，再挑战一遍。'));
      return;
    }
    const tray=make('div','prof-chef-tray');
    const note=make('p','prof-chef-note','点一下你选的食材，答错了可以重试。');
    note.setAttribute('role','status');
    board.append(make('b','prof-chef-question',lesson.title),tray,note);
    for(const name of lesson.choices){
      const choice=button('prof-ingredient','选'+name,()=>{
        if(!open||busy||mode!=='course'||row.id!==selectedCourse||!panel.contains(board)||board.dataset.answered)return;
        if(name===lesson.answer)revealAnswer(board,lesson);
        else{
          choice.dataset.result='retry';
          note.textContent='不是'+name+'，再试试别的吧！';
        }
      });
      choice.dataset.name=name;
      choice.append(ingredientIcon(name),make('b','',name));tray.append(choice);
    }
  }
  function exerciseGrid(lesson,options,answer){
    const grid=make('div','prof-practice-grid'),description=[];
    const signs={'X':'●',O:'○','#':'','@':'☺','$':'▣','*':'★','.':''};
    const names={X:'黑棋',O:'白棋','#':'墙','@':'你','$':'箱子','*':'星星'};
    grid.setAttribute('role','group');
    lesson.board.forEach((line,y)=>[...line].forEach((key,x)=>{
      const index='ABC'.indexOf(key),target=options.children[index];
      const cell=target?button('prof-practice-stone','落子 '+key+'，第'+(y+1)+'行第'+(x+1)+'列',()=>target.click()):make('b','');
      cell.dataset.cell=key;cell.textContent=signs[key]??key;
      if(target){cell.disabled=target.disabled;cell.dataset.right=String(answer?.choice===index);}
      if(key!=='.')description.push((y+1)+'行'+(x+1)+'列'+(names[key]||key));
      grid.append(cell);
    }));
    grid.setAttribute('aria-label',description.join('，'));return grid;
  }
  function practiceScreen(row,data,active){
    const done=data.completed===row.total,review=done&&data.review&&practicePage!==null;
    const last=practiceLast?.courseId===row.id&&practiceLast.completed===data.completed&&!active&&!review?practiceLast:null;
    const index=active?.lesson??last?.lesson??(review?practicePage:Math.min(data.completed,row.total-1));
    const q=row.lessons[index],answer=last||(review?data.review[index]:null);
    const screen=make('div','prof-lesson-screen prof-practice'),stage=make('div','prof-practice-stage');
    screen.dataset.kind=q.board?'board':q.cards?'cards':'picture';
    screen.dataset.career=row.professionId;
    screen.append(make('span','prof-practice-number',(review?'重温':'实习')+' · 第 '+(index+1)+' 题 / '+row.total),
      make('h3','',q.title),make('p','',q.legend));
    if(q.cards){
      const cards=make('div','prof-practice-hand');
      for(const mark of q.cards.split(/\s+/))cards.append(make('b','',mark));
      stage.append(cards);
    }
    function picture(parent,url){const img=make('img');img.src=url;img.alt='';img.draggable=false;parent.append(img);}
    if(q.images?.length===1)picture(stage,q.images[0]);
    const options=make('div','prof-practice-options');
    const current=()=>open&&!busy&&mode==='course'&&selectedCourse===row.id&&panel?.contains(screen);
    q.choices.forEach((text,choice)=>{
      const el=button('prof-practice-option','选择'+text,async()=>{
        if(!current()||!active||state.active?.id!==active.id)return;
        const result=await action('finish',{sessionId:active.id,choice});
        if(open&&mode==='course'&&row.id===selectedCourse&&result){
          panel?.querySelector(result.outcome?'.prof-start':'.prof-practice-option')?.focus();
        }
      });
      el.disabled=busy||!active;el.dataset.right=String(answer?.choice===choice);
      if(q.images?.length===3)picture(el,q.images[choice]);
      el.append(make('strong','',text));options.append(el);
    });
    if(q.board)stage.append(exerciseGrid(q,options,answer));
    stage.append(options);screen.append(stage);panel.append(screen);
    const bar=make('div','prof-course-progress prof-practice-status');
    const feedback=notice&&(!answer||noticeError)?notice:answer?(review?'解法：':'答对啦！')+answer.why:active?'选择一个答案，答错可以再试。':done?'已学完，可随时重温。':state.active?'请先完成或停止其他课程。':'从上次的进度继续实习。';
    const live=make('span','',feedback);live.setAttribute('role','status');live.dataset.error=String(!!notice&&noticeError);
    bar.append(make('b','','已解答 '+data.completed+' / '+row.total),progressBar(data.completed,row.total),live);
    const actions=make('div','prof-course-actions');
    function control(label,fn,disabled=false,cls='prof-start'){
      const el=button(cls,label,()=>{if(current())fn();});el.textContent=label;
      el.disabled=busy||disabled;actions.append(el);
    }
    function turn(page){
      clearReceipt();practiceLast=null;practicePage=page;signature='';notice='';render();
    }
    if(review){
      control('上一题',()=>turn(index-1),index===0);
      control('下一题',()=>turn(index+1),index===row.total-1);
    }else if(done)control('重温解法',()=>turn(0));
    else if(!active)control(last?'下一题':data.completed?'继续答题':'开始答题',async()=>{
      if(await beginLesson(row))panel?.querySelector('.prof-practice-option')?.focus();
    },!!state.active);
    control(active?'暂停实习':'返回课程',async()=>{
      if(active&&!await action('stop',{sessionId:active.id}))return;
      if(open&&mode==='course'&&row.id===selectedCourse)showCareer(row.professionId);
    },false,'prof-stop');
    panel.append(bar,actions,make('p','prof-learning-time',done?'已学完 · 重温不重复发奖':
      '本地新编 · 需要自己作答 · 首次全部答对得 '+row.rewardCoins+' 盒币'));
  }
  function renderCourse(){
    const row=course(selectedCourse),data=progress(selectedCourse),n=row.lessons.length;
    const active=state.active?.courseId===row.id?state.active:null;
    if(row.practice)return practiceScreen(row,data,active);
    const replaying=replay?.courseId===row.id&&replayPart()!==null;
    const done=data.completed>=totalFor(row),playing=!!active||replaying,football=row.professionId==='football';
    const review=!!(!playing&&data.completed>0&&row.id==='football-juggle');
    const index=(review||football&&done&&!playing)?(data.completed-1)%n:clipIndex(row,data,active),lesson=row.lessons[index];
    if(football)panel.className+=' prof-football-panel';
    const screen=make('div','prof-lesson-screen');screen.dataset.playing=String(playing);
    screen.dataset.review=String(review);screen.dataset.clip=lesson.clip||'';
    if(football){
      const elapsed=active?serverTime()-active.startedAt:replaying?(performance.now()-replay.startedAt)%lesson.durationMs:0;
      footballStage(screen,row,playing,index,elapsed);
    }else if(lesson.choices){
      kitchenStage(screen,row,index,lesson,done&&!playing);
    }else{
      const image=make('div','prof-lesson-scene');
      image.style.backgroundPosition=(lesson.scene%3*50)+'% '+(Math.floor(lesson.scene/3)*100)+'%';
      if(!playing&&!done)image.className+=' prof-waiting';
      screen.append(image);
    }
    const count=within(row,data.completed),remaining=replaying?n-index:n-count;
    const tickets=make('div','prof-lesson-tickets');
    tickets.setAttribute('aria-label','本轮还剩 '+remaining+' 课');
    if(!football){
      for(let ticket=0;ticket<remaining;ticket++){
        const card=make('span','prof-lesson-ticket'),icon=make('img');
        icon.src=ART+'lessons/ticket-v1.png';icon.alt='';card.append(icon);tickets.append(card);
      }
      screen.append(tickets);
    }
    const caption=make('p','prof-caption'+(football?' prof-football-caption':''),
      lesson.choices?playing?'选材只作练习 · 看完本课保留进度':done?'学完了':'点「开始」学习本课 · 试选不会消耗食材':
      playing?lesson.caption:done?'学完了':lesson.title);
    screen.append(caption);
    if(!playing&&(done||review)){
      const play=button('prof-replay','重新播放'+row.title,()=>replayLessons(row,done?null:index));
      play.textContent='▶';play.disabled=busy;screen.append(play);
    }
    panel.append(screen);
    if(playing)playFilm(screen,lesson,()=>active?serverTime()-active.startedAt:(performance.now()-replay.startedAt)%lesson.durationMs);
    if(football){
      const explanation=make('div','prof-football-instructions');
      explanation.append(make('span','prof-football-pin'),make('p','prof-football-explanation',
        lesson.caption));
      panel.append(explanation);
    }
    const courseProgress=make('div','prof-course-progress');
    courseProgress.append(make('b','','总进度：'+count+' / '+n),progressBar(count,n));
    if(row.perLesson)courseProgress.append(badge(row.stars,Math.floor(data.completed/n)));
    const continuous=button('prof-continuous','连看',()=>action('continuous',{enabled:!state.continuous}));
    continuous.setAttribute('role','checkbox');continuous.setAttribute('aria-checked',String(state.continuous));
    continuous.append(make('span','prof-check',state.continuous?'✓':''),make('span','','连看'));
    continuous.disabled=busy||replaying||done;courseProgress.append(continuous);panel.append(courseProgress);
    const actions=make('div','prof-course-actions'),start=button('prof-start','开始学习本课',()=>startCourse(row,data,active));
    start.textContent=playing?'学习中':done?'重温':review?'下一课':'开始';
    start.disabled=busy||replaying||!!(state.active&&!active)||!!(active&&!active.ready);actions.append(start);
    const stop=button('prof-stop',review||done?'学完了':'不学了',async()=>{
      if(active&&!await action('stop',{sessionId:active.id}))return;
      if(open)showCareer(row.professionId);
    });
    stop.textContent=review||done?'学完了':'不学了';stop.disabled=busy;
    actions.append(stop);
    const status=active||notice?'':replaying?'重播课程 · 不重复发奖':done?'全部学完 · 重温不重复发奖':
      '每课约 '+Math.ceil(lesson.durationMs/1000)+' 秒，'+(state.vitality?
        (prepaid(data)?'今天重学本节不再扣活力':'新课消耗 1 点活力，当天重试免费'):'完成进度会保留');
    panel.append(actions,make('p','prof-learning-time',status));
    if(state.active&&!active)panel.append(make('p','prof-course-busy','正在学习其他课程，请先完成或停止。'));
  }
  function tickDisplay(){
    tickVisuals();tickVitality();
    if(!open||mode!=='course'||!state?.active||state.active.courseId!==selectedCourse||course(selectedCourse)?.practice)return;const remaining=Math.max(0,state.active.readyAt-serverTime()),text=panel?.querySelector('.prof-learning-time');if(text)text.textContent=remaining>0?'本课剩余 '+Math.ceil(remaining/1000)+' 秒':'正在确认学习完成…';
    const start=panel?.querySelector('.prof-start');if(start&&remaining<=0&&!busy){start.textContent='完成本课';start.disabled=false;}
  }
  async function tick(){
    if(loading)return;
    if(receipt&&performance.now()>=receiptUntil)clearReceipt();
    if(replay){if(replayPart()===null)replay=null;render();tickVisuals();tickVitality();return;}
    tickDisplay();if(!open||mode!=='course'||busy||autoTask)return;const active=state?.active;if(!active||active.courseId!==selectedCourse||course(selectedCourse)?.practice||serverTime()<active.readyAt||autoBlocked===active.id)return;
    const courseId=selectedCourse;
    autoTask=(async()=>{
      const data=await action('finish',{sessionId:active.id});
      if(data&&!data.replayed&&open&&mode==='course'&&selectedCourse===courseId&&state?.continuous&&
          progress(courseId)?.completed<totalFor(course(courseId))&&!state.active)
        await beginLesson(course(courseId),true);
    })().finally(()=>{autoTask=null;});await autoTask;
  }
  async function init(options={}){
    if(options.profile)profile=options.profile;else profile=root.BoxAPI?.getProfile?.()||profile;
    if(!initialized){
      initialized=true;
      root.addEventListener('box:profile',event=>{
        if(!event.detail?.account)return;
        if(profile.account&&profile.account!==event.detail.account){hide();state=null;initTask=null;}
        profile=root.BoxAPI?.getProfile?.()||event.detail;if(open)render();
      });
      root.addEventListener('box:scenechanged',()=>{if(open)hide();});
      root.addEventListener('box:logout',()=>{hide();state=null;initTask=null;profile={};});
      root.addEventListener('pagehide',hide);
    }
    if(!initTask)initTask=refresh().catch(error=>{initTask=null;notify(error.message,true);return null;});return initTask;
  }
  const api={init,open:show,close:quit,refresh,showCareer,showCourse,get visible(){return open;}};root.BoxProfessions=api;
})(window);
