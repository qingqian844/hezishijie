/* Knowledge blackboard. Server-issued questions and rewards; explicit injected
 * practice is isolated and never writes wallet. No production answers ship here. */
(function(root){
  'use strict';
  const ASSETS=Object.freeze({board:'/legacy/UI/knowledge/board-v2.png',title:'/legacy/UI/knowledge/title-v1.png',notice:'/legacy/UI/knowledge/notice-native.svg'});
  const PRACTICE_DURATION=20000,practices=new Map();
  let opts={},initialized=false,fallbackProfile={},shown=false,openedServer=null,layer=null,panel=null,timer=null,entry=null,noticeTimer=null,returnFocus=null;
  let epoch=0,question=null,result=null,stats={correct:0},rules=null,previousWinner='',sharedRound=null,serverOffset=0,loading=false,pending=null,error='',attempt=null;
  const listeners=[];
  let submittedMs=null,finalMs=null;
  // 02 05:22: moving the board never moves the player. The host may scale
  // the stage; convert deltas from viewport pixels back to stage pixels.
  function enableDrag(board,host){
    let grip=null;
    const release=event=>{if(grip?.id===event.pointerId)grip=null;};
    board.addEventListener('pointerdown',event=>{
      if(grip||event.isPrimary===false||event.button!==0||event.target?.closest?.('button,summary,details,.knowledge-options,.knowledge-explanation,.knowledge-question,.knowledge-answer'))return;
      const box=host.getBoundingClientRect(),w=host.clientWidth,h=host.clientHeight;
      if(!(box.width&&box.height&&w&&h)||!board.setPointerCapture)return;
      board.setPointerCapture(event.pointerId);
      grip={id:event.pointerId,x:event.clientX,y:event.clientY,left:board.offsetLeft,top:board.offsetTop,
        sx:w/box.width,sy:h/box.height,right:Math.max(0,w-board.offsetWidth),bottom:Math.max(0,h-board.offsetHeight-(profile()?.pandaStory?.step===1?86:30))};
      event.preventDefault();
    });
    board.addEventListener('pointermove',event=>{
      if(!grip||event.pointerId!==grip.id||host!==layer)return;
      const clamp=(n,max)=>Math.max(0,Math.min(max,Math.round(n)))+'px';
      board.style.left=clamp(grip.left+(event.clientX-grip.x)*grip.sx,grip.right);
      board.style.top=clamp(grip.top+(event.clientY-grip.y)*grip.sy,grip.bottom);
    });
    for(const name of ['lostpointercapture','pointercancel','pointerup'])board.addEventListener(name,release);
  }
  const profile=()=>opts.getProfile?.()||root.BoxAPI?.getProfile?.()||fallbackProfile;
  const account=()=>String(profile()?.account||'practice-local');
  const service=()=>typeof opts.loadQuestion==='function'&&typeof opts.submitAnswer==='function';
  const practiceQuestions=()=>{const questions=opts.practiceQuestions;if(!Array.isArray(questions)||!questions.length)throw Error('知识问答尚未连接服务器，请稍后重试');return questions;};
  const now=()=>Date.now()+serverOffset;
  const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text);return el;};
  const button=(cls,label,fn,text=label)=>{const el=make('button',cls,text);el.type='button';el.setAttribute('aria-label',label);el.addEventListener('click',fn);return el;};
  const vector=(tag,attrs)=>{const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [name,value] of Object.entries(attrs))el.setAttribute(name,String(value));return el;};
  function missedAnswer(){
    const face=make('div','knowledge-result-face knowledge-miss');
    const svg=vector('svg',{viewBox:'0 0 371 82',class:'knowledge-chalk-art',focusable:'false'});
    const chalk=vector('g',{fill:'none',stroke:'#f0f6cc','stroke-width':3,'stroke-linecap':'round','stroke-linejoin':'round'});
    for(const d of [
      'M184 6 C204 5 217 19 217 37 C219 56 204 70 184 69 C165 70 153 55 154 38 Q154 10 184 6 M172 10 Q188 1 201 9',
      'M171 17 C160 16 160 36 170 36 C181 36 182 19 171 17 M169 21 Q164 24 166 28',
      'M201 33 C192 31 189 48 201 49 C211 50 211 33 201 33 M198 36 Q194 40 196 43',
      'M168 52 Q175 42 187 57 M166 55 L169 50 M187 58 L184 54',
      'M49 14 L52 44 M36 28 L66 33 M105 29 L97 59 M86 40 L117 48 M295 21 L286 51 M275 31 L306 39'
    ])chalk.append(vector('path',{d}));
    svg.append(chalk);face.append(svg);return face;
  }
  function rewardCelebration(coins){
    const face=make('div','knowledge-result-face knowledge-celebration');face.setAttribute('aria-hidden','true');
    const svg=vector('svg',{viewBox:'0 0 371 98',class:'knowledge-chalk-art',focusable:'false'});
    // Static source-led chalk strokes; no original Flash timeline is claimed.
    const stars=[[14,47,'#83cbd3',-10,.85],[86,56,'#e9e7a2',8,.72],[273,34,'#e4e49b',-7,.65],[343,53,'#ede69c',12,.8],[256,76,'#e4918a',-12,.74]];
    for(const [x,y,color,angle,scale] of stars)svg.append(vector('path',{d:'M0 -9 L2.8 -3.1 L9.3 -2.2 L4.5 2.2 L5.9 8.8 L0 5.4 L-6.2 8.2 L-4.7 1.9 L-9.2 -2.5 L-2.9 -3.6 Z',transform:'translate('+x+' '+y+') rotate('+angle+') scale('+scale+')',fill:color,stroke:color,'stroke-width':1.3,'stroke-linejoin':'round'}));
    const chalk=vector('g',{transform:'translate(132 19.7) scale(.8 .75)',fill:'none',stroke:'#e8e8a4','stroke-width':3.4,'stroke-linecap':'round','stroke-linejoin':'round'});
    for(const d of ['M77 15 C59 2 35 6 20 23 C6 40 9 66 24 82 C42 99 66 96 82 79 C98 59 95 33 77 15 Z','M27 39 Q33 30 40 38','M61 37 Q68 29 76 37','M24 55 C38 73 65 76 81 52','M27 57 C30 80 67 87 79 59','M67 68 L68 77'])chalk.append(vector('path',{d}));
    svg.append(chalk);
    const rise=make('span','knowledge-reward-rise','+'+coins),amount=vector('svg',{viewBox:'0 0 200 60',class:'knowledge-amount-art',focusable:'false'});
    // Reconstructed vector decoration, displayed only by the confirmed +10 receipt branch.
    const gold=vector('g',{transform:'translate(0 6)'});
    for(const [x,y,rx,ry] of [[11,18,9,5],[29,15,9,5],[20,25,11,6],[17,8,9,5]]){gold.append(vector('rect',{x:x-rx,y,width:rx*2,height:6,rx:4,fill:'#dea01f'}),vector('ellipse',{cx:x,cy:y,rx,ry,fill:'#f9ca27',stroke:'#e9ac1c','stroke-width':1}),vector('ellipse',{cx:x-2,cy:y-1,rx:rx*.35,ry:ry*.45,fill:'#fff096'}));}
    amount.append(gold);
    const plus='M13 3 Q13 0 16 0 H23 Q26 0 26 3 V13 H37 Q40 13 40 16 V23 Q40 26 37 26 H26 V37 Q26 40 23 40 H16 Q13 40 13 37 V26 H3 Q0 26 0 23 V16 Q0 13 3 13 H13 Z',one='M0 1 Q0 -2 3 -2 H17 Q20 -2 20 1 V36 Q20 40 16 40 H11 Q7 40 7 36 V8 H3 Q0 8 0 5 Z';
    for(const [d,transform] of [[plus,'translate(60 7) scale(.9 .84)'],[one,'translate(114 8)']])amount.append(vector('path',{d,transform,fill:'#fffbe7',stroke:'#fffbe7','stroke-width':14,'stroke-linejoin':'round'}),vector('path',{d,transform,fill:'#ffa11a'}));
    amount.append(vector('path',{d:'M171.5 0 a19.5 26 0 1 0 0 52 a19.5 26 0 1 0 0 -52 Z M171.5 18 a2.5 8 0 1 1 0 16 a2.5 8 0 1 1 0 -16 Z',fill:'#fffbe7','fill-rule':'evenodd'}),vector('path',{d:'M171.5 8 a13 18 0 1 0 0 36 a13 18 0 1 0 0 -36 Z M171.5 15 a5.5 11 0 1 1 0 22 a5.5 11 0 1 1 0 -22 Z',fill:'#ffa11a','fill-rule':'evenodd'}));
    rise.append(amount);face.append(svg,rise);return face;
  }
  const validCount=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000;
  function practice(){const key=account();if(!practices.has(key))practices.set(key,{index:0,correct:0,round:0,question:null,result:null});return practices.get(key);}
  function newPracticeQuestion(p){const questions=practiceQuestions(),q=questions[p.index%questions.length];p.question={id:'practice-'+(++p.round)+'-'+q.id,prompt:q.prompt,options:q.options.map(o=>({...o})),expiresAt:Date.now()+PRACTICE_DURATION};p.result=null;return p.question;}
  function init(options={}){
    const prior=account(),merged={...opts,...options};
    if((merged.loadQuestion!==undefined||merged.submitAnswer!==undefined)&&(typeof merged.loadQuestion!=='function'||typeof merged.submitAnswer!=='function'))throw Error('知识问答需要同时提供出题与答题接口');
    opts=merged;if(options.profile)fallbackProfile=options.profile;
    if(prior!==account())close();
    if(!initialized){initialized=true;fallbackProfile=profile()||{};
      listen('box:profile',event=>{const p=event.detail;if(!p||typeof p.account!=='string')return;const old=fallbackProfile;fallbackProfile=p;markEntry(p);if(old.account&&old.account!==p.account||shown&&Number.isInteger(openedServer)&&Number.isInteger(p.server)&&openedServer!==p.server)close();});
      listen('box:scenechanged',close);listen('pagehide',close);
    }return root.BoxKnowledge;
  }
  function listen(name,fn){root.addEventListener(name,fn);listeners.push([name,fn]);}
  function normalizeQuestion(data){
    const q=data?.question;if(!q||typeof q.id!=='string'||!q.id||q.id.length>200||typeof q.prompt!=='string'||!q.prompt||q.prompt.length>500||!Array.isArray(q.options)||q.options.length<2||q.options.length>4||!Number.isFinite(q.expiresAt))throw Error('题目尚未完整载入，请重试');
    const ids=new Set(),options=q.options.map(o=>{if(!o||typeof o.id!=='string'||!o.id||o.id.length>40||ids.has(o.id)||typeof o.text!=='string'||!o.text||o.text.length>180)throw Error('题目选项无效，请重试');ids.add(o.id);return {id:o.id,text:o.text};});
    if(!validCount(data.stats?.correct)||!Number.isFinite(data.serverTime))throw Error('答题资料尚未完整载入，请重试');
    return {id:q.id,prompt:q.prompt,options,expiresAt:q.expiresAt};
  }
  function normalizeStats(value){if(!validCount(value?.correct))throw Error('累计答对数尚未确认，请重试');const out={correct:value.correct};for(const key of ['dailyRewarded','dailyCoins','remainingRewards'])if(value[key]!==undefined){if(!validCount(value[key]))throw Error('今日奖励资料尚未确认，请重试');out[key]=value[key];}return out;}
  function normalizeRules(value){if(value===undefined)return null;if(!value||value.rewardCoins!==10||value.durationMs!==20000||value.dailyRewardLimit!==20||value.dailyCoinLimit!==200||value.dayTimezone!=='Asia/Shanghai')throw Error('答题奖励规则尚未确认，请重试');return {rewardCoins:10,durationMs:20000,dailyRewardLimit:20,dailyCoinLimit:200,dayTimezone:'Asia/Shanghai'};}
  function normalizeRound(data,q){
    const r=data.round;if(r===undefined)return null;
    if(!r||typeof r.id!=='string'||!r.id||r.id.length>200||!Number.isInteger(r.server)||r.server<1||r.server>120||!Number.isSafeInteger(r.startedAt)||r.startedAt<0||r.expiresAt-r.startedAt!==20000||r.expiresAt!==q.expiresAt||r.scope!=='profile-server'||Number.isInteger(profile()?.server)&&profile().server!==r.server)throw Error('共享题次资料尚未确认，请重试');
    return {id:r.id,server:r.server,startedAt:r.startedAt,expiresAt:r.expiresAt,scope:r.scope};
  }
  function normalizeWinner(data){
    const p=data.previousWinnerProfile;
    if(p===undefined)return typeof data.previousWinner==='string'?data.previousWinner.slice(0,80):'';
    if(p===null)return '';
    if(!p||typeof p.account!=='string'||!/^[1-9]\d{6}$/.test(p.account)||typeof p.name!=='string'||!p.name.trim()||p.name.length>40||!Number.isSafeInteger(p.answeredAt)||p.answeredAt<0||typeof p.roundId!=='string'||!p.roundId||p.roundId.length>200)throw Error('上一题答对者资料尚未确认，请重试');
    return p.name+'（'+p.account+'）';
  }
  function mountEntry(container=opts.entryContainer||opts.container||document.body){
    unmountEntry();entry=button('knowledge-entry','知识大富翁',()=>open(),'');const icon=make('img','knowledge-entry-icon');icon.src=ASSETS.notice;icon.alt='';entry.append(icon,make('span','knowledge-entry-tooltip','知识大富翁'));container.append(entry);markEntry(profile());return entry;
  }
  function markEntry(p){
    const story=p?.pandaStory;
    entry?.setAttribute('data-wisdom',story?.step===1&&story.correct<3?'yes':'no');
  }
  function unmountEntry(){if(noticeTimer!==null)root.clearTimeout(noticeTimer);noticeTimer=null;entry?.remove();entry=null;}
  // Original notification lifetime is 20s. This does not mint a question or reward.
  function notify(container){const el=mountEntry(container);noticeTimer=root.setTimeout(unmountEntry,20000);return el;}
  async function open(){
    init();if(shown)return false;opts.closePanels?.();opts.stopMovement?.();shown=true;openedServer=profile()?.server??null;error='';attempt=null;result=null;question=null;stats={correct:0};rules=null;previousWinner='';sharedRound=null;serverOffset=0;
    returnFocus=document.activeElement;layer=make('div','knowledge-layer');layer.id='knowledgeLayer';
    for(const name of ['pointerdown','pointerup','click','wheel'])layer.addEventListener(name,event=>event.stopPropagation());
    layer.addEventListener('keydown',onKey);panel=make('section','knowledge-panel');panel.tabIndex=-1;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','知识大富翁');layer.append(panel);(opts.container||document.body).append(layer);render();panel.focus();
    enableDrag(panel,layer);
    timer=root.setInterval(tick,100);await load();return shown;
  }
  function close(){shown=false;submittedMs=finalMs=null;openedServer=null;epoch++;loading=false;pending=null;attempt=null;question=null;result=null;sharedRound=null;error='';if(timer!==null)root.clearInterval(timer);timer=null;layer?.remove();layer=null;panel=null;if(returnFocus?.isConnected)returnFocus.focus?.();returnFocus=null;}
  function destroy(){close();unmountEntry();listeners.splice(0).forEach(([name,fn])=>root.removeEventListener(name,fn));initialized=false;practices.clear();}
  async function load(){
    if(!shown||loading||pending)return false;const token=++epoch,actor=account();submittedMs=finalMs=null;loading=true;error='';attempt=null;question=null;result=null;sharedRound=null;render();
    try{
      if(service()){
        const data=await opts.loadQuestion();if(!shown||token!==epoch||account()!==actor)return false;
        const loadedQuestion=normalizeQuestion(data),loadedStats=normalizeStats(data.stats),loadedRules=normalizeRules(data.rules),loadedRound=normalizeRound(data,loadedQuestion),loadedWinner=normalizeWinner(data);
        const loadedResult=data.result?normalizeResult(data.result,loadedQuestion):null;
        question=loadedQuestion;stats=loadedStats;rules=loadedRules;sharedRound=loadedRound;previousWinner=loadedWinner;serverOffset=data.serverTime-Date.now();
        if(loadedResult){result=loadedResult;freezeClock(data.result);}
      }else{const p=practice();question=p.question||newPracticeQuestion(p);result=p.result;stats={correct:p.correct};serverOffset=0;if(result)finalMs=p.finalMs??0;}
      loading=false;tick();render();return true;
    }catch(e){if(shown&&token===epoch&&account()===actor){loading=false;error=String(e?.message||'题目暂时没有载入，请重试');render();}return false;}
  }
  function normalizeResult(value,q){
    if(!value||!['correct','incorrect','expired','already_answered'].includes(value.status))throw Error('答题结果尚未确认，请重试');
    if(value.correctOptionId!==undefined&&!q.options.some(o=>o.id===value.correctOptionId))throw Error('答题结果尚未确认，请重试');
    if(value.rewardCoins!==undefined&&![0,10].includes(value.rewardCoins))throw Error('答题奖励尚未确认，请重试');
    return {status:value.status,correctOptionId:value.correctOptionId,explanation:typeof value.explanation==='string'?value.explanation.slice(0,400):'',rewardCoins:0,rewardLimited:value.rewardLimited===true};
  }
  function remaining(){return question?Math.max(0,question.expiresAt-now()):0;}
  function freezeClock(value){
    const answeredAt=value.answeredAt;
    if(value.status==='expired'){finalMs=0;return;}
    const fromServer=Number.isSafeInteger(answeredAt)&&answeredAt>=question.expiresAt-PRACTICE_DURATION&&answeredAt<=question.expiresAt;
    finalMs=fromServer?question.expiresAt-answeredAt:(submittedMs??remaining());
  }
  function syncClock(){
    const clock=panel?.querySelector('.knowledge-clock');if(!clock)return;
    // The recording counts 13:09, 13:08 ... 13:00, 12:09. The visible
    // stopwatch holds the accepted time; the server deadline keeps moving.
    const ticks=Math.ceil((finalMs??submittedMs??remaining())/100);
    const value=String(Math.floor(ticks/10)).padStart(2,'0')+':0'+ticks%10;
    if(clock.textContent!==value)clock.textContent=value;
  }
  function tick(){
    if(!shown)return;
    if(question&&!result&&!pending&&!attempt&&remaining()<=0){result={status:'expired',rewardCoins:0};if(!service()){const p=practice();p.result=result;p.finalMs=0;}render();}
    syncClock();
    syncNext();
  }
  function syncNext(){
    const el=panel?.querySelector('.knowledge-next');if(!el)return;
    const seconds=service()&&sharedRound?Math.ceil(remaining()/1000):0;
    const title=seconds?'下一题（'+seconds+'秒）':'下一题';
    el.disabled=seconds>0;
    if(el.textContent!==title)el.textContent=title;
  }
  function nonce(){if(root.crypto?.randomUUID)return root.crypto.randomUUID();if(!root.crypto?.getRandomValues)throw Error('浏览器无法创建答题回执，请换用支持安全连接的浏览器');const bytes=root.crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const hex=[...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);}
  async function answer(optionId){
    if(!shown||loading||pending||result||!question||!question.options.some(o=>o.id===optionId)||attempt&&attempt.optionId!==optionId)return false;
    if(remaining()<=0&&!attempt){tick();return false;}
    const q=question,actor=account(),token=epoch;
    if(!service()){
      const p=practice(),questions=practiceQuestions(),definition=questions[p.index%questions.length],correct=optionId===definition.answer;
      result={status:correct?'correct':'incorrect',correctOptionId:definition.answer,explanation:definition.explanation,rewardCoins:0};p.result=result;finalMs=p.finalMs=remaining();if(correct)p.correct++;stats={correct:p.correct};render();return true;
    }
    if(!attempt){try{attempt={questionId:q.id,optionId,requestId:nonce()};submittedMs=remaining();}catch(e){error=String(e.message);render();return false;}}
    const active={...attempt};pending=active;error='';render();
    try{
      const data=await opts.submitAnswer({...active});if(!shown||token!==epoch||actor!==account()||pending!==active)return false;
      const accepted=normalizeResult(data?.result,q),acceptedStats=normalizeStats(data?.stats),acceptedRules=normalizeRules(data?.rules),acceptedRound=data?.round===undefined?sharedRound:normalizeRound(data,q),acceptedWinner=normalizeWinner(data);
      if(data.result.rewardCoins!==undefined&&data.result.rewardCoins!==0){
        const received=data.profile,current=profile();
        if(accepted.status!=='correct'||!validCount(data.result.rewardCoins)||!received||received.account!==actor||current?.account!==actor||!Number.isSafeInteger(received.revision)||!Number.isSafeInteger(current.revision)||current.revision<received.revision)throw Error('奖励资料尚未由账号确认，请重试');
        accepted.rewardCoins=data.result.rewardCoins;
      }
      if(acceptedRound&&sharedRound&&acceptedRound.id!==sharedRound.id)throw Error('题次不一致，请重试');
      if(data.receipt?.questionId&&data.receipt.questionId!==q.id)throw Error('题目不一致，请重试');
      result=accepted;freezeClock(data.result);stats=acceptedStats;sharedRound=acceptedRound;if(data.previousWinner!==undefined||data.previousWinnerProfile!==undefined)previousWinner=acceptedWinner;if(acceptedRules)rules=acceptedRules;attempt=null;pending=null;render();return true;
    }catch(e){if(shown&&token===epoch&&actor===account()&&pending===active){pending=null;error=String(e?.message||'答题结果尚未确认，请重试');render();}return false;}
  }
  async function next(){if(!shown||loading||pending||!result||service()&&sharedRound&&remaining()>0)return false;if(!service()){const p=practice();p.index++;newPracticeQuestion(p);}return load();}
  function retry(){return attempt?answer(attempt.optionId):load();}
  function onKey(event){
    event.stopPropagation();if(event.key==='Escape'){event.preventDefault();close();return;}
    if(event.key==='Tab'){const controls=[...panel.querySelectorAll('button:not(:disabled)')],first=controls[0],last=controls.at(-1);if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel)){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===panel)){event.preventDefault();first?.focus();}}
  }
  function render(){
    if(!shown||!panel)return;const focus=document.activeElement?.getAttribute?.('aria-label');panel.replaceChildren();
    const art=make('img','knowledge-board');art.src=ASSETS.board;art.alt='';
    const backing=make('div','knowledge-green-back');backing.setAttribute('aria-hidden','true');
    const green=vector('svg',{viewBox:'0 0 398 271',class:'knowledge-green-face','aria-hidden':'true',focusable:'false'});
    // Opaque original-frame green; the cap, clock and pointer remain in the raw shell.
    green.append(vector('path',{d:'M0 0 H398 V271 H219 C211 266 196 262 172 262 C151 262 131 266 122 271 H72 L14 248 L0 255 Z M391 134 Q391 129 395 129 Q399 129 398 135 L390 271 L384 271 Z',fill:'#013500','fill-rule':'evenodd'}));
    const feet=make('span','knowledge-feet'),feetArt=make('img','knowledge-feet-art');feet.setAttribute('aria-hidden','true');feetArt.src=ASSETS.board;feetArt.alt='';feet.append(feetArt);
    const title=make('h2','knowledge-title','知识大富翁'),titleArt=make('img','knowledge-title-art');titleArt.src=ASSETS.title;titleArt.alt='';title.append(titleArt);
    title.title='拖动知识大富翁';titleArt.draggable=false;art.draggable=false;feetArt.draggable=false;
    panel.append(backing,art,green,feet,title,button('knowledge-close','关闭知识大富翁',close,'×'));
    const previous=make('p','knowledge-previous');previous.append(make('span','knowledge-star','★'),make('span','','上一题最先答对的小盒子是：'),make('strong','',previousWinner||'—'));
    previous.title=previous.textContent;
    const divider=vector('svg',{viewBox:'0 0 350 14',class:'knowledge-separator','aria-hidden':'true',focusable:'false'});divider.append(vector('path',{d:'M2 2 C23 13 61 5 85 4 S150 2 190 5 S304 18 348 1',fill:'none',stroke:'#a0a775','stroke-width':1.7,'stroke-linecap':'round'}));panel.append(previous,divider);
    const content=make('div','knowledge-content');
    if(loading)content.append(make('p','knowledge-message','正在准备题目…'));
    else if(!question){content.append(make('p','knowledge-message',error||'准备好了吗？'),button('knowledge-retry','重新载入题目',load,'重试'));}
    else if(result){
      const correct=result.status==='correct',rewarded=correct&&service()&&result.rewardCoins===10;content.className+=' knowledge-result '+(correct?'is-correct':'')+(rewarded?' has-reward':'');
      const wrong=result.status==='incorrect'&&!!result.correctOptionId;
      if(wrong)content.className+=' is-miss';
      content.setAttribute('role','status');
      const face=rewarded?rewardCelebration(result.rewardCoins):wrong?missedAnswer():make('div','knowledge-result-face',correct?'☺':result.status==='expired'?'◷':'☹');face.setAttribute('aria-hidden','true');content.append(face);
      content.append(make('p','knowledge-result-title',correct?(rewarded?'恭喜你，答对了，':'恭喜你，答对了！'):wrong?'你答错了，正确答案是':result.status==='incorrect'?'这次没答对，再接再厉！':result.status==='expired'?'答题时间到了！':'这道题已经答过了。'));
      if(correct&&result.rewardCoins>0){const rewardLine=make('p','knowledge-reward','获得');rewardLine.append(make('span','knowledge-reward-digits',result.rewardCoins),make('span','','盒币奖励！'));content.append(rewardLine);}
      else if(correct&&!service())content.append(make('p','knowledge-practice-result','本次练习不发放盒币'));
      else if(correct&&result.rewardLimited)content.append(make('p','knowledge-practice-result','今日奖励已达上限，答题仍可继续'));
      if(!rewarded){
        if(result.correctOptionId){const choice=question.options.find(o=>o.id===result.correctOptionId);content.append(make('p','knowledge-answer',wrong?choice.text:'正确答案：'+choice.text));}
        if(result.explanation)content.append(make('p','knowledge-explanation',result.explanation));
      }
    }else{
      if(question.options.length>3)content.className+=' knowledge-many-options';
      if(pending||attempt)content.className+=' is-submitting';
      const prompt=make('p','knowledge-question');prompt.append(make('span','knowledge-star','★'),make('span','',question.prompt));content.append(prompt);
      const choices=make('div','knowledge-options');question.options.forEach((o,index)=>{const choice=button('knowledge-option','选择'+String.fromCharCode(65+index)+'：'+o.text,()=>answer(o.id),String.fromCharCode(65+index)+'、'+o.text);choice.disabled=Boolean(pending||attempt);choices.append(choice);});content.append(choices);
      if(pending)content.append(make('p','knowledge-feedback','正在确认答案…'));
      else if(error){content.append(make('p','knowledge-feedback',error),button('knowledge-retry',attempt?'重试提交答案':'重新载入题目',retry,attempt?'重试提交':'重试'));}
    }
    if(result&&(!result.rewardCoins||sharedRound)){
      const advance=button('knowledge-next','下一题',next);
      panel.append(advance);
    }
    if(result&&sharedRound&&service()){
      for(const [cls,name,open] of [['bulls','牛盒榜',opts.openBoard],['moon','万题寻兔',opts.openMoon]]){
        if(!open)continue;
        const entry=button('knowledge-'+cls,name,()=>{
          if(shown&&entry.isConnected&&result&&sharedRound&&!pending&&!loading)open();
        });
        panel.append(entry);
      }
    }
    const clock=make('span','knowledge-clock','00:00');clock.setAttribute('role','timer');
    clock.setAttribute('aria-label',result?'交卷时剩余时间':'答题剩余时间');panel.append(content,clock);
    const count=make('div','knowledge-counter');count.append(make('span','knowledge-counter-label',service()?'累计答对数':'练习答对数'),make('output','knowledge-counter-value',stats.correct));panel.append(count);
    panel.append(make('p','knowledge-mode',service()?(!loading&&!question&&error?'题目未载入，请重试':rules?(sharedRound?'同服共享题 · 每轮20秒 · 答对+10 · 每日最多20次奖励':'答对+10盒币 · 每题20秒 · 每日最多20次奖励'):'正在准备题目…'):'练习模式 · 不扣盒币，不发奖励'));
    if(result&&service()&&root.BoxGame?.openScienceWeek){
      const who=account(),view=epoch;
      const science=button('knowledge-science','科普周',()=>{
        if(!shown||view!==epoch||!science.isConnected||who!==account()||!result||loading||pending)return;
        close();root.BoxGame.openScienceWeek();
      });
      panel.append(science);
    }
    const marker=service()&&profile()?.pandaStory;
    if(marker?.step===1&&result&&root.BoxGame?.openPandaEggs){
      const who=account(),view=epoch,progress=marker.correct===3?'答对 3 道，去火焰山':'智慧蛋 · 答对 '+marker.correct+'/3';
      const back=button('knowledge-panda','查看寻找福蛋',()=>{
        if(!shown||view!==epoch||!back.isConnected||account()!==who||loading||pending)return;
        close();root.BoxGame.openPandaEggs();
      },progress+'　查看任务');
      panel.append(back);
    }
    syncClock();
    syncNext();
    if(focus)[...panel.querySelectorAll('button:not(:disabled)')].find(el=>el.getAttribute('aria-label')===focus)?.focus();
  }
  root.BoxKnowledge={init,open,close,destroy,load,answer,next,retry,mountEntry,unmountEntry,notify,assets:ASSETS,
    handleAction(id){if(['knowledge','knowledge-quiz','app_005'].includes(id)){open();return true;}return false;},
    get visible(){return shown;},get busy(){return Boolean(loading||pending);},get mode(){return service()?'service':'practice';},get state(){return {question:question?{...question,options:question.options.map(o=>({...o}))}:null,round:sharedRound?{...sharedRound}:null,previousWinner,result:result?{...result}:null,correct:stats.correct,remaining:remaining()};}
  };
})(window);
