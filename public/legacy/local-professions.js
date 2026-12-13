/* Profession cards follow the recording. Course progress, minimum learning
 * time, fees and one-time rewards are committed by the server, not this UI. */
(function(root){
  'use strict';
  const ART='/legacy/life/';
  const DISPLAY_SEGMENTS=6;
  const FOOTBALL_ART=ART+'football-juggle/';
  // Visible source-card metadata is deliberately separate from server courses.
  // The second chef step was only shown locked at recording time 20:28.
  const SOURCE_PREVIEWS=Object.freeze({chef:[
    {title:'为何要吃饭',stars:true,coins:'18盒币＋9盒币',honor:'15荣誉'},
    {title:'营养从哪里来',locked:true}
  ]});
  let catalog=null,state=null,profile={},initTask=null,catalogTask=null,layer=null,panel=null;
  let mode='overview',selectedCareer='',selectedCourse='',open=false,busy=false,version=0,readTask=null;
  let replay=null;
  let clockAt=0,clockTick=0,timer=null,autoTask=null,autoBlocked='',notice='',noticeError=false,returnFocus=null,initialized=false,signature='';
  const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text);return el;};
  const button=(cls,label,fn)=>{const el=make('button',cls);el.type='button';el.setAttribute('aria-label',label);el.addEventListener('click',fn);return el;};
  const career=id=>catalog?.professions?.find(row=>row.id===id);
  const course=id=>catalog?.courses?.find(row=>row.id===id);
  const careerState=id=>state?.careers?.find(row=>row.id===id);
  const progress=id=>careerState(course(id)?.professionId)?.courses?.find(row=>row.id===id);
  const serverTime=()=>clockAt+Math.max(0,performance.now()-clockTick);
  const ownIdentity=()=>String(root.BoxAPI?.getProfile?.()?.account||profile.account||'');
  function adopt(value){if(!value||value.account!==ownIdentity())return;profile=root.BoxAPI?.adopt?.(value)||root.BoxAPI?.getProfile?.()||value;}
  function accept(data){if(data.profile)adopt(data.profile);if(data.professions?.owner?.account===ownIdentity()){state=data.professions;clockAt=Number(data.serverTime)||Date.now();clockTick=performance.now();if(open&&mode==='overview'&&state.active&&course(state.active.courseId)){selectedCourse=state.active.courseId;selectedCareer=course(selectedCourse).professionId;mode='course';}}render();}
  function notify(text,error=false){notice=String(text||'');noticeError=error;signature='';render();}
  async function loadCatalog(){if(catalog)return catalog;if(!catalogTask)catalogTask=root.BoxAPI.request('/api/professions/catalog',{adoptProfile:false}).then(data=>{if(!Array.isArray(data.professions)||!Array.isArray(data.courses))throw Error('职业资料暂时无法读取');catalog=data;return data;}).catch(error=>{catalogTask=null;throw error;});return catalogTask;}
  async function refresh(){
    if(busy||!root.BoxAPI?.request)return null;const token=version,account=ownIdentity();if(readTask?.token===token)return readTask.promise;
    const task={token,promise:null};task.promise=(async()=>{try{await loadCatalog();const data=await root.BoxAPI.request('/api/professions',{adoptProfile:false});if(token===version&&account===ownIdentity())accept(data);return data;}catch(error){if(token===version)notify(error.message||'职业读取失败',true);return null;}finally{if(readTask===task)readTask=null;}})();readTask=task;return task.promise;
  }
  async function action(action,body={}){
    if(busy||!root.BoxAPI?.request)return null;busy=true;version++;const token=version,account=ownIdentity();signature='';render();
    try{const data=await root.BoxAPI.request('/api/professions/action',{method:'POST',body:{action,...body},adoptProfile:false});
      if(account===ownIdentity())adopt(data.profile);if(token!==version||account!==ownIdentity())return null;accept(data);notice=data.message||'';noticeError=false;autoBlocked='';return data;
    }catch(error){if(token===version){notice=error.message||'学习操作失败，请重试';noticeError=true;if(action==='finish')autoBlocked=body.sessionId;}return null;}
    finally{busy=false;signature='';if(open){render();if(token!==version)refresh();}}
  }
  function portrait(row,cls='prof-portrait'){const el=make('span',cls);el.setAttribute('aria-hidden','true');el.style.backgroundPosition=((row?.artIndex||0)*100/3)+'% 50%';return el;}
  function sourcePreview(card,body,preview,item){
    if(preview.stars){const stars=make('span','prof-source-stars');stars.setAttribute('role','img');stars.setAttribute('aria-label','原片两枚星形标记');stars.title='录屏20:28显示的星形标记';for(let index=0;index<2;index++){const star=make('span','prof-source-star');star.style.backgroundPosition=(index*100)+'% 50%';stars.append(star);}card.append(stars);}
    if(!preview.coins)return;
    const boundary='免费学习；每门课程首次完成实际奖励'+item.rewardCoins+'盒币，不发15荣誉。原片预览不是领取承诺。';
    const display=make('p','prof-source-rewards','原片奖励预览：'+preview.coins+'　'+preview.honor);display.title=boundary;body.append(display);
    const rules=make('details','prof-reward-rules');rules.append(make('summary','','奖励说明'),make('p','',boundary));body.append(rules);
  }
  function mount(){
    if(layer)return;returnFocus=document.activeElement;layer=make('div','professions-layer');layer.id='professionsLayer';layer.addEventListener('pointerdown',e=>e.stopPropagation());layer.addEventListener('click',e=>e.stopPropagation());
    layer.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();quit();}else if(event.key==='Tab'){const controls=[...panel.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')],first=controls[0],last=controls.at(-1);if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel)){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===panel)){event.preventDefault();first?.focus();}}});
    panel=make('section','prof-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.tabIndex=-1;layer.append(panel);document.body.append(layer);panel.focus();timer=setInterval(tick,500);
  }
  function hide(){open=false;replay=null;version++;clearInterval(timer);layer?.remove();layer=null;panel=null;signature='';if(returnFocus?.isConnected)returnFocus.focus?.();returnFocus=null;}
  async function quit(){if(busy)return;if(mode==='course'&&state?.active?.courseId===selectedCourse){const result=await action('stop',{sessionId:state.active.id});if(!result)return;}hide();}
  function showCareer(id){if(!career(id))return;replay=null;selectedCareer=id;selectedCourse='';mode='career';signature='';render();}
  function showCourse(id){const row=course(id),data=progress(id);if(!row||!data?.unlocked)return;replay=null;selectedCareer=row.professionId;selectedCourse=id;mode='course';autoBlocked='';signature='';render();tick();}
  function replayPart(){if(!replay)return null;let elapsed=Math.max(0,performance.now()-replay.startedAt);const lessons=course(replay.courseId)?.lessons||[];for(let index=0;index<lessons.length;index++){if(elapsed<lessons[index].durationMs)return index;elapsed-=lessons[index].durationMs;}return null;}
  async function show(){const hadState=!!state;open=true;mode='overview';notice='';noticeError=false;signature='';mount();render();await init();if(!open)return;if(hadState)await refresh();const active=state?.active;if(active&&course(active.courseId)){selectedCourse=active.courseId;selectedCareer=course(selectedCourse).professionId;mode='course';signature='';render();tick();}}
  function footer(text,label,fn){const el=button('prof-gold-button',label||text,fn);el.textContent=text;return el;}
  function displayProgress(bar,fraction,completed){
    const amount=Math.max(0,Math.min(1,Number(fraction)||0));bar.dataset.fraction=String(amount);
    bar.setAttribute('aria-valuenow',String(completed));
    for(let index=0;index<bar.children.length;index++){
      const segment=bar.children[index],fill=Math.max(0,Math.min(1,amount*DISPLAY_SEGMENTS-index));
      segment.dataset.complete=String(fill>=1);segment.children[0].style.width=(fill*100)+'%';
    }
  }
  function progressBar(completed,total){
    const bar=make('div','prof-progress');bar.dataset.displaySegments=String(DISPLAY_SEGMENTS);
    bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','已完成课程进度');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax',String(total));
    for(let part=0;part<DISPLAY_SEGMENTS;part++){const segment=make('i','');segment.append(make('span','prof-progress-fill'));bar.append(segment);}
    displayProgress(bar,completed/total,completed);return bar;
  }
  function playbackFraction(row,data,active){
    if(replay?.courseId===row.id){const total=row.lessons.reduce((sum,lesson)=>sum+lesson.durationMs,0);return Math.min(1,Math.max(0,performance.now()-replay.startedAt)/total);}
    const duration=active?active.readyAt-active.startedAt:0;
    const part=duration>0?Math.max(0,Math.min(1,(serverTime()-active.startedAt)/duration)):0;
    return Math.min(1,(data.completed+part)/row.lessons.length);
  }
  function footballStage(screen,row,playing){
    const stage=make('div','prof-football-stage');stage.dataset.juggle=String(row.id==='football-juggle');stage.dataset.shot='front';stage.setAttribute('aria-hidden','true');
    const pitch=make('img','prof-football-pitch');pitch.src=FOOTBALL_ART+'pitch-v1.png';pitch.alt='';pitch.draggable=false;stage.append(pitch);
    for(const role of ['friend-left','friend-right','hero']){const actor=make('span','prof-football-actor prof-football-'+role);stage.append(actor);}
    const ball=make('img','prof-football-ball');ball.src=FOOTBALL_ART+'stripe-ball-v1.png';ball.alt='';ball.draggable=false;stage.append(ball);stage.dataset.playing=String(playing);screen.append(stage);
  }
  function startCourse(row,data,active){
    if(active)action('finish',{sessionId:active.id});else if(data.completed<row.lessons.length)action('start',{courseId:row.id});else{replay={courseId:row.id,startedAt:performance.now()};signature='';render();}
  }
  function tickVisuals(){
    if(!open||mode!=='course'||!panel)return;const row=course(selectedCourse),data=progress(selectedCourse);if(!row||!data)return;
    const active=state.active?.courseId===row.id?state.active:null,bar=panel.querySelector('.prof-course-progress')?.querySelector('.prof-progress');
    if(bar)displayProgress(bar,playbackFraction(row,data,active),data.completed);
    const stage=panel.querySelector('.prof-football-stage');if(!stage||row.id!=='football-juggle')return;
    let elapsed=0,playing=false;
    if(replay?.courseId===row.id){elapsed=Math.max(0,performance.now()-replay.startedAt)%row.lessons[0].durationMs;playing=replayPart()!==null;}
    else if(active){elapsed=Math.max(0,serverTime()-active.startedAt);playing=serverTime()<active.readyAt;}
    const reduced=!!root.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const phase=elapsed/row.lessons[0].durationMs;
    stage.dataset.shot=!playing||reduced?'front':phase<.18?'close':phase<.48?'group':phase<.82?'front':'side';stage.dataset.playing=String(playing&&!reduced);
    const explanation=panel.querySelector('.prof-football-explanation');
    if(explanation)explanation.textContent=stage.dataset.shot==='group'?'多人颠球：几个小盒子围成一圈。传给对方时要注意方向。':'头部颠球：两脚开立，膝盖微屈。';
  }
  function render(){
    if(!open||!panel)return;const next=JSON.stringify([mode,selectedCareer,selectedCourse,state,busy,catalog?.courses?.length,profile.coins,notice,noticeError,replayPart()]);if(signature===next)return;signature=next;
    const oldFocus=document.activeElement?.getAttribute?.('aria-label');panel.replaceChildren();panel.className='prof-panel'+(mode==='course'?' prof-course-panel':'');
    const title=mode==='overview'?'盒子职业':mode==='career'?(career(selectedCareer)?.name||'盒子职业')+'Lv'+(careerState(selectedCareer)?.level||1):(course(selectedCourse)?.title||'学习');panel.setAttribute('aria-label',title);
    panel.append(make('h2','prof-title-ribbon',title));const close=button('prof-close','关闭职业窗口',quit);close.disabled=busy;panel.append(close);
    if(!catalog||!state){panel.append(make('div','prof-loading','正在读取职业资料…'));const retry=footer('重新读取','重新读取职业资料',()=>refresh());retry.disabled=busy;panel.append(retry);}
    else if(mode==='overview')renderOverview();else if(mode==='career')renderCareer();else renderCourse();
    if(notice){const text=make('p','prof-notice',notice);text.dataset.error=String(noticeError);text.setAttribute('aria-live','polite');panel.append(text);}
    const restore=[...panel.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')].find(el=>el.getAttribute('aria-label')===oldFocus);restore?.focus();tickDisplay();
  }
  function renderOverview(){
    const grid=make('div','prof-card-grid');for(const row of catalog.professions){const control=button('prof-card',row.name,()=>showCareer(row.id));control.disabled=busy;control.append(make('span','prof-pin'),portrait(row),make('span','prof-card-level','Lv'+(careerState(row.id)?.level||1)),make('strong','prof-card-name',row.name));grid.append(control);}
    for(let index=0;index<4;index++){const control=button('prof-card prof-card-locked','未开放职业 '+(index+1),()=>{});control.disabled=true;control.append(make('span','prof-pin'),make('span','prof-question','?'),make('strong','prof-card-name',''));grid.append(control);}panel.append(grid,make('div','prof-page','◀　1/1　▶'));
  }
  function renderCareer(){
    const row=career(selectedCareer),data=careerState(selectedCareer);panel.append(make('p','prof-description',row.description),portrait(row,'prof-badge-portrait'));
    const list=make('div','prof-skill-list');const visible=row.courses.length?row.courses:[null,null,null];
    for(let index=0;index<Math.max(3,visible.length);index++){
      const id=visible[index],item=course(id),learn=data.courses.find(c=>c.id===id),available=!!learn?.unlocked,preview=SOURCE_PREVIEWS[selectedCareer]?.[index],card=make('div','prof-skill-card'+(available?' prof-skill-open':''));
      if(available)card.append(portrait(row,'prof-skill-portrait'));else card.append(make('span','prof-lock'));
      const body=make('div','prof-skill-body');body.append(make('b','prof-skill-title','第'+(index+1)+'步：'+(available?item.title:preview?.locked?preview.title:'???')));
      if(available){body.append(make('p','prof-skill-copy',learn.completed===5?'这项本领已经学会了。':'学完五课，练习这项本领。'),make('p','prof-skill-fee','免费学习　学习奖励：'+item.rewardCoins+' 盒币'));
        if(preview)sourcePreview(card,body,preview,item);
        body.append(progressBar(learn.completed,item.lessons.length));
        const learnButton=button('prof-learn-button','学习'+item.title,()=>showCourse(id));learnButton.textContent='学习';learnButton.disabled=busy;card.append(learnButton);
      }else body.append(make('p','prof-skill-copy',item?'学完前一项本领后开放':'更多本领等待开放'));card.append(body);list.append(card);
    }panel.append(list,footer('知道了','返回职业总览',()=>{mode='overview';signature='';render();}));
  }
  function renderCourse(){
    const row=course(selectedCourse),data=progress(selectedCourse),active=state.active?.courseId===row.id?state.active:null,replaying=replay?.courseId===row.id&&replayPart()!==null,index=Math.min(4,replaying?replayPart():active?.lesson??data.completed),lesson=row.lessons[index];
    const football=row.professionId==='football';if(football)panel.className+=' prof-football-panel';
    const screen=make('div','prof-lesson-screen');screen.dataset.playing=String(!!active||replaying);
    if(football)footballStage(screen,row,!!active||replaying);else{const image=make('div','prof-lesson-scene');image.style.backgroundPosition=(lesson.scene%3*50)+'% '+(Math.floor(lesson.scene/3)*100)+'%';screen.append(image);}
    const tickets=make('div','prof-lesson-tickets');tickets.setAttribute('aria-label','剩余 '+Math.max(0,5-data.completed)+' 课');for(let ticket=data.completed;ticket<5;ticket++){const card=make('span','prof-lesson-ticket'),icon=make('img');icon.src='UI/bb_button/profession_active.png';icon.alt='';card.append(icon);tickets.append(card);}if(!football)screen.append(tickets);
    screen.append(make('p','prof-caption'+(football?' prof-football-caption':''),active||replaying?lesson.caption:data.completed===5?'学完了':lesson.title));
    if(data.completed===row.lessons.length&&!active&&!replaying){const play=button('prof-replay','重新播放'+row.title,()=>startCourse(row,data,null));play.textContent='▶';play.disabled=busy;screen.append(play);}panel.append(screen);
    if(football){const explanation=make('div','prof-football-instructions');explanation.append(make('span','prof-football-pin'),make('p','prof-football-explanation',row.id==='football-juggle'?'头部颠球：两脚开立，膝盖微屈。':'学习'+row.title+'，练习球场上的本领。'));panel.append(explanation);}
    const courseProgress=make('div','prof-course-progress');courseProgress.append(make('b','','总进度：'+data.completed+' / 5'),progressBar(data.completed,row.lessons.length));
    const continuous=button('prof-continuous','连看',()=>action('continuous',{enabled:!state.continuous}));continuous.setAttribute('role','checkbox');continuous.setAttribute('aria-checked',String(state.continuous));continuous.append(make('span','prof-check',state.continuous?'✓':''),make('span','','连看'));continuous.disabled=busy;courseProgress.append(continuous);panel.append(courseProgress);
    const actions=make('div','prof-course-actions'),start=button('prof-start','开始学习本课',()=>startCourse(row,data,active));
    start.textContent=replaying||active?'学习中…':data.completed===5?'▶':'开始';start.disabled=busy||replaying||!!(state.active&&!active)||!!(active&&!active.ready);actions.append(start);
    const stop=button('prof-stop','不学了',async()=>{if(active){if(!await action('stop',{sessionId:active.id}))return;}replay=null;mode='career';signature='';render();});stop.textContent='不学了';stop.disabled=busy;actions.append(stop);panel.append(actions,make('p','prof-learning-time',active?'':replaying?'重播课程':'每课约 '+Math.ceil(lesson.durationMs/1000)+' 秒，已完成进度会保留'));
    if(state.active&&!active)panel.append(make('p','prof-course-busy','正在学习其他课程，请先完成或停止。'));
  }
  function tickDisplay(){
    tickVisuals();
    if(!open||mode!=='course'||!state?.active||state.active.courseId!==selectedCourse)return;const remaining=Math.max(0,state.active.readyAt-serverTime()),text=panel?.querySelector('.prof-learning-time');if(text)text.textContent=remaining>0?'本课剩余 '+Math.ceil(remaining/1000)+' 秒':'正在确认学习完成…';
    const start=panel?.querySelector('.prof-start');if(start&&remaining<=0&&!busy){start.textContent='完成本课';start.disabled=false;}
  }
  async function tick(){
    if(replay){if(replayPart()===null)replay=null;render();tickVisuals();return;}
    tickDisplay();if(!open||mode!=='course'||busy||autoTask)return;const active=state?.active;if(!active||active.courseId!==selectedCourse||serverTime()<active.readyAt||autoBlocked===active.id)return;
    const courseId=selectedCourse;autoTask=(async()=>{const data=await action('finish',{sessionId:active.id});if(data&&open&&mode==='course'&&selectedCourse===courseId&&state?.continuous&&progress(courseId)?.completed<5&&!state.active)await action('start',{courseId});})().finally(()=>{autoTask=null;});await autoTask;
  }
  async function init(options={}){
    if(options.profile)profile=options.profile;else profile=root.BoxAPI?.getProfile?.()||profile;
    if(!initialized){initialized=true;root.addEventListener('box:profile',event=>{if(!event.detail?.account)return;if(profile.account&&profile.account!==event.detail.account){hide();state=null;initTask=null;}profile=root.BoxAPI?.getProfile?.()||event.detail;if(open)render();});root.addEventListener('box:scenechanged',()=>{if(open)hide();});root.addEventListener('pagehide',hide);}
    if(!initTask)initTask=refresh().catch(error=>{initTask=null;notify(error.message,true);return null;});return initTask;
  }
  const api={init,open:show,close:quit,refresh,showCareer,showCourse,get visible(){return open;}};root.BoxProfessions=api;
})(window);
