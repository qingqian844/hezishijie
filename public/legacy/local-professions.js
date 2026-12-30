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
    meter.title=(meter.type==='button'?'查看公民状态 · ':'')+'每节新课消耗 1 点。当天重试不重复扣。每 3 分钟恢复 1 点，北京时间零点补满。';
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
  let statusFrom='',statusPage='',statusQuote=null,readReset=0;
  const refillIds=new Map();
  // Groupings, caps and the optional timed harvest are local play rules.
  const balls={
    care:['德','关爱','厨师、白衣小天使','挠痒痒、修理、清理、祈祷、祝福'],
    skill:['智','智趣','游戏','涂鸦、提问、查看、研究、观赏'],
    sport:['体','运动','足球、赛车','翻找、逗一下、采摘、修剪、娱乐']
  };
  const boostId=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
  function gauges(d,t){
    if(!arguments.length){d=state;t=clockAt;}
    const c=d?.citizen,a=c?.activity;
    if(!a||d.owner?.account!==ownIdentity()||!Number.isSafeInteger(t)||
      a.dayStart!==Math.floor((t+28800000)/86400000)*86400000-28800000||a.resetAt!==a.dayStart+86400000||
      a.interactionsResetAt!==(Math.floor(t/86400000)+1)*86400000||!Number.isInteger(a.interactionsLeft)||
      a.interactionsLeft<0||a.interactionsLeft>20||typeof a.roomForTwo!=='boolean')return null;
    for(const k in balls)if(!Number.isInteger(a.daily?.[k])||a.daily[k]<0||a.daily[k]>5||a.daily[k]!==c.daily?.[k])return null;
    const full=Object.keys(balls).every(k=>a.daily[k]===5);
    if(a.requestId===null){
      if(a.startedAt!==null||a.expiresAt!==null)return null;
    }else if(!full||!boostId(a.requestId)||!Number.isSafeInteger(a.startedAt)||a.startedAt<a.dayStart||a.startedAt>t||
      a.expiresAt!==Math.min(a.startedAt+1800000,a.resetAt))return null;
    return a.active===(a.requestId!==null&&t<a.expiresAt)&&a.ready===(!a.requestId&&full&&a.roomForTwo&&a.interactionsLeft>0)?a:null;
  }
  const unanswered=new Map();
  function storedBoost(owner,value){
    const key='box.activity:'+owner;
    if(value===undefined){
      if(unanswered.has(owner))return unanswered.get(owner);
      try{
        const q=JSON.parse(root.sessionStorage?.getItem(key)||'null');
        if(Number.isSafeInteger(q?.dayStart)&&boostId(q?.requestId))return q;
      }catch{}
      return null;
    }
    if(value)unanswered.set(owner,value);else unanswered.delete(owner);
    try{if(value)root.sessionStorage?.setItem(key,JSON.stringify(value));else root.sessionStorage?.removeItem(key);}catch{}
  }
  let boostQuote=null,spotlight='',changedAt=0;
  const staleBall=a=>serverTime()>=Math.min(a.resetAt,a.interactionsResetAt,a.active?a.expiresAt:Infinity);
  function boostLine(a){
    if(staleBall(a))return '时间已变，请重新读取';
    if(storedBoost(ownIdentity()))return '上次开启待核对';
    if(a.active){
      const sec=Math.ceil((a.expiresAt-serverTime())/1000);
      return '双倍取材还剩 '+Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
    }
    if(a.requestId)return '今日双倍已结束';
    if(!a.interactionsLeft)return '互动次数已用完';
    if(!a.roomForTwo)return '请给材料留两个空位';
    return a.ready?'三球已满，可开启双倍':'集满三球，开启双倍取材';
  }
  function tickBalls(){
    const a=gauges();
    if(!a)return;
    const clock=panel.querySelector('.prof-ball-clock'),b=panel.querySelector('.prof-status-boost');
    if(clock)clock.textContent=boostLine(a);
    if(b)b.textContent='德智体 · '+boostLine(a)+' ›';
    if(!busy&&staleBall(a)&&(!statusPage||statusPage==='boost')){
      const edge=Math.min(a.resetAt,a.interactionsResetAt,a.active?a.expiresAt:Infinity);
      if(edge===changedAt)return;
      changedAt=edge;boostQuote=null;
      if(serverTime()>=a.resetAt)readReset=a.resetAt;
      notice=serverTime()>=a.resetAt?'已过北京零点，请看新一天的三球。':'正在重读时段与次数…';
      noticeError=false;signature='';render();runBoost(false);
    }
  }
  function quoteBoost(){
    const a=gauges();
    if(!a?.ready||staleBall(a)||storedBoost(ownIdentity())){runBoost(false);return;}
    boostQuote={owner:ownIdentity(),dayStart:a.dayStart};notify('');
    panel?.querySelector('.prof-status-wait')?.focus();
  }
  async function runBoost(write){
    if(!open||busy||mode!=='status'||!root.BoxAPI?.request)return;
    const owner=ownIdentity(),pending=storedBoost(owner),a=gauges(),q=boostQuote;
    boostQuote=null;
    if(write&&(!q||statusPage!=='boost'||pending||q.owner!==owner||q.dayStart!==a?.dayStart||!a.ready||staleBall(a))){
      notify('状态有变，请重读后再确认。',true);return;
    }
    const id=write?root.crypto?.randomUUID?.():null;
    if(write&&!boostId(id)){notify('暂时无法生成确认编号，请重新打开游戏。',true);return;}
    const token=++version,current=()=>open&&mode==='status'&&version===token&&owner===ownIdentity();
    busy=true;notify('');
    try{
      let data;
      if(write){
        storedBoost(owner,{dayStart:q.dayStart,requestId:id});
        const body={action:'boost',owner,dayStart:q.dayStart,requestId:id,confirmed:true};
        data=await root.BoxAPI.request('/api/professions/action',{method:'POST',body,adoptProfile:false});
      }else data=await root.BoxAPI.request('/api/professions',{adoptProfile:false});
      if(!current())return;
      const v=gauges(data?.professions,data?.serverTime),r=data?.receipt;
      if(!v||data.profile?.account!==owner||!Number.isSafeInteger(data.profile.revision))throw Error('无法核对今天的三球。');
      if(write&&(typeof data.replayed!=='boolean'||r?.action!=='boost'||r.owner!==owner||r.dayStart!==q.dayStart||
         r.requestId!==id||!Number.isSafeInteger(r.startedAt)||r.startedAt<q.dayStart||r.startedAt>=q.dayStart+86400000||
         r.startedAt>data.serverTime||r.expiresAt!==Math.min(q.dayStart+86400000,r.startedAt+1800000)||
         (v.dayStart!==q.dayStart?!data.replayed:v.requestId!==id||r.startedAt!==v.startedAt||r.expiresAt!==v.expiresAt)))
        throw Error('开启结果待核对。');
      const previous=write?{dayStart:q.dayStart,requestId:id}:pending;
      if(previous&&storedBoost(owner)?.requestId===previous.requestId)storedBoost(owner,null);
      notice=!previous?'已读到最新进度。':previous.dayStart!==v.dayStart?'旧时段已过，仅显示今天，不会补开。':
        v.requestId===previous.requestId?write&&!data.replayed?'已开启！回场景点物件取材。':'已核对原时段，没有续时。':
        v.requestId?'今天已有另一笔开启记录，按现有时段计算。':'暂未查到这笔开启，未自动补开。';
      noticeError=false;accept(data);
    }catch(error){
      if(!current())return;
      if(write&&error?.status>=400&&error.status<500&&storedBoost(owner)?.requestId===id)storedBoost(owner,null);
      notice=storedBoost(owner)?'结果未确认，请核对开启。不会自动补开。':error?.message||'请重新读取三球。';
      noticeError=true;
    }finally{
      busy=false;
      if(current()){signature='';render();}
      else if(open)refresh();
    }
  }
  function ballDetail(a){
    panel.className='prof-panel prof-status prof-balls';panel.setAttribute('aria-label','德智体 · 双倍取材');
    const deck=make('section','prof-ball-deck');
    for(const [key,[name,label,lesson,verbs]] of Object.entries(balls)){
      const card=make('div','prof-ball-card'),score=a.daily[key];
      card.dataset.kind=key;card.dataset.focus=String(spotlight===key);
      const head=make('b','',name+' · '+label+'  '+score+'/5'),dots=make('span','prof-ball-dots');
      for(let j=0;j<5;j++)dots.append(make('i',score>j?'lit':''));
      card.append(head,dots,make('strong','',lesson+'课'),make('span','',verbs));
      deck.append(card);
    }
    const rule=make('div','prof-ball-rule');
    rule.append(make('b','','本机规则 · 学完新课或取材成功，对应一球 +1。每球 5 点，北京零点清零。'),
      make('p','','每天手动开一次，最长 30 分钟，最晚到北京零点。只按取材结算时间翻倍。'),
      make('p','','同款材料 1 份变 2 份，留两个空位。任务、小游戏、农场与勇气之翼照旧。'));
    const band=make('div','prof-ball-band');
    band.dataset.live=String(a.active);
    band.append(make('b','prof-ball-clock',boostLine(a)),make('span','','各地余 '+a.interactionsLeft+'/20 次 · 北京 08:00 重置'));
    const actions=make('div','prof-ball-actions'),pending=storedBoost(ownIdentity());
    let hint='可去中央车站找垃圾箱、小狗，或到湿地找漂流瓶、野花和树屋。';
    if(a.active&&!a.roomForTwo)hint='双倍计时中，背包需要两个空位才能取材。';
    if(boostQuote){
      hint=a.resetAt-serverTime()<1800000?'距北京零点不足半小时，双倍到零点就结束。现在免费开启吗？':'现在免费开启吗？立即计时，离线也会消耗时间。';
      actions.append(statusButton('wait','再想想',closeStatus),statusButton('ignite','确认开启双倍',()=>runBoost(true)));
    }else{
      const begin=statusButton('start-boost','开启双倍',quoteBoost);
      begin.disabled=busy||!!pending||!a.ready||staleBall(a);
      actions.append(begin,statusButton('verify',pending?'核对开启':'重读进度',()=>runBoost(false)),
        statusButton('field','回场景取材',hide),statusButton('back','返回状态',closeStatus));
    }
    const tip=make('div','prof-ball-note',busy?'正在核对…':notice||hint);
    tip.setAttribute('role','status');tip.dataset.error=String(noticeError);
    panel.append(statusButton('close','收起说明',closeStatus,''),make('h2','','德智体 · 双倍取材'),deck,rule,band,tip,actions);
    tickBalls();
  }

  function resetStatus(){
    statusPage='';statusQuote=null;boostQuote=null;spotlight='';
  }
  function enterStatus(){
    if(busy||!open||state?.active||replay||mode==='status')return;
    clearReceipt();resetStatus();statusFrom=mode;mode='status';notice='';signature='';render();
    panel?.querySelector('.prof-status-close')?.focus();
    // Re-read before quoting when the card is opened from an idle class.
    refresh();
  }
  function closeStatus(){
    if(busy||!open||mode!=='status')return;
    if(boostQuote){boostQuote=null;notify('');return;}
    if(statusPage){
      const focus=statusPage;resetStatus();notice='';signature='';render();
      panel?.querySelector('.prof-status-'+focus)?.focus();return;
    }
    if(!statusFrom){hide();return;}
    mode=statusFrom;statusFrom='';notice='';signature='';render();
    panel?.querySelector('.prof-vitality')?.focus();
  }
  const tag=(cls,text)=>make('span','prof-status-'+cls,text);
  function statusButton(cls,label,fn,text=label){
    const el=button('prof-status-'+cls,label,()=>{
      if(open&&mode==='status'&&!busy&&panel?.contains(el))fn();
    });
    el.textContent=text;el.disabled=busy;return el;
  }
  function statusHelp(kind,ball=''){
    resetStatus();spotlight=ball;statusPage=kind;notice='';signature='';render();
    panel?.querySelector('.prof-status-back')?.focus();
  }
  function tickStatus(){
    const v=vitalityNow();
    if(!v||!panel||mode!=='status')return;
    tickBalls();
    const count=panel.querySelector('.prof-status-count');
    if(!count)return;
    const left='活力： '+v.value+'/'+v.max;
    if(count.textContent!==left)count.textContent=left;
    const clock=panel.querySelector('.prof-status-clock');
    const text='每三分钟恢复一点'+(v.seconds?' · '+vitalityText(v):'');
    if(clock.textContent!==text)clock.textContent=text;
    const buy=panel.querySelector('.prof-status-buy');
    if(buy)buy.disabled=busy||v.value>=v.max||!!state?.active||!!statusPage;
    const expired=statusQuote&&v.max-v.value!==statusQuote.quantity;
    if(!busy&&(expired||serverTime()>=v.resetAt&&readReset!==v.resetAt)){
      resetStatus();if(serverTime()>=v.resetAt)readReset=v.resetAt;
      notice=expired?'活力已变化，请重新确认。':'';noticeError=!!expired;
      // Update the daily gauges from the server without polling every tick.
      signature='';render();refresh();
    }
  }
  function renderStatus(){
    panel.className='prof-panel prof-status';panel.setAttribute('aria-label','公民活力和状态');
    const c=state.citizen,a=gauges();
    if(statusPage==='boost'){
      if(a){ballDetail(a);return;}
      resetStatus();notice='请重新读取今日三球。';noticeError=true;
    }
    if(a)panel.className+=' prof-has-balls';
    const level=make('div','prof-status-band prof-status-level');
    const track=make('span','prof-status-track');
    const width=c.nextLevelXp===null?100:Math.max(0,Math.min(100,100*(c.xp-c.levelStartXp)/Math.max(1,c.nextLevelXp-c.levelStartXp)));
    const fill=make('i');fill.style.width=width+'%';
    track.append(fill,make('strong','',c.xp+(c.nextLevelXp===null?' · 满级':'/'+c.nextLevelXp)));
    track.setAttribute('aria-label','当前等级经验 '+track.textContent);
    level.append(tag('medal'),tag('name','公民： Lv'+c.level),track);
    const energy=make('div','prof-status-band prof-status-energy');
    energy.append(tag('spark'),tag('count'),tag('clock'),statusButton('buy','用盒晶补充活力',quoteRefill,'盒晶购买'),
      statusButton('recovery','活力帮助',()=>statusHelp('recovery'),'帮助？'));
    const mood=make('div','prof-status-band prof-status-mood'),score=c.daily.sport+c.daily.skill+c.daily.care;
    const face=tag('face');face.dataset.mood=score===0?'idle':score<5?'up':'happy';
    const label=score===0?'状态平平':score>=15?'活力四射':score>=5?'渐入佳境':'初露身手';
    mood.append(face,tag('grade','状态： '+label),statusButton('gauges','状态帮助',()=>statusHelp(a?'boost':'gauges'),'帮助？'));
    const group=make('div','prof-status-groups');
    for(const [kind,label] of [['sport','运动'],['skill','智趣'],['care','关爱']]){
      const item=a?statusButton('mark',label,()=>statusHelp('boost',kind),''):tag('mark'),icon=tag(kind),text=c.daily[kind]+'/5';
      icon.append(make('i'));item.append(icon,make('b','',text));
      item.title=label+' '+text+(a?' · '+balls[kind][0]+' · '+balls[kind][2]+'课；'+balls[kind][3]:'');item.setAttribute('aria-label',item.title);group.append(item);
    }
    mood.append(group);panel.append(level,energy,mood);
    if(a)panel.append(statusButton('boost','德智体双倍取材',()=>statusHelp('boost'),'德智体 · '+boostLine(a)+' ›'));
    if(statusPage){
      for(const btn of panel.querySelectorAll('button'))btn.disabled=true;
      const box=make('section','prof-status-detail');
      if(statusPage==='buy'){
        const q=statusQuote;
        box.append(make('h3','','补满公民活力'),make('p','','现有 '+q.balance+' 盒晶 · 缺 '+q.quantity+' 点活力'),
          make('p','',q.balance>=q.price?'本地规则：花 '+q.price+' 盒晶补到 '+state.vitality.max+' 点。':'盒晶不足。可去背包兑换，或等待自动恢复。'));
        if(q.balance>=q.price)box.append(statusButton('confirm','确认花 '+q.price+' 盒晶',confirmRefill));
      }else if(statusPage==='recovery'){
        box.append(make('h3','','活力帮助'),make('p','','北京时间每天零点补满 20 点。未满时，每 3 分钟恢复 1 点，离线也算。'),
          make('p','','职业学习每节用 1 点。当天重学同一节、错答和重温不重复扣。不会自动买活力。'));
      }else{
        box.append(make('h3','','今日状态 · 本地规则'),make('p','','运动看足球和赛车，智趣看游戏，关爱看厨师和白衣小天使。'),
          make('p','','每学完一节加一格，每项最多五格。北京时间零点重新计数，只作展示，不影响战斗。'));
      }
      box.append(statusButton('back',statusPage==='buy'?'取消购买':'知道了',closeStatus));
      panel.append(box);
    }
    const close=statusButton('close',statusPage?'收起说明':'关闭公民状态',closeStatus,'');
    panel.append(close);
    if(!statusPage&&(notice||busy)){
      const tip=make('p','prof-status-note',busy?'正在核对…':notice);
      tip.setAttribute('role','status');tip.dataset.error=String(noticeError);panel.append(tip);
    }
    tickStatus();
  }
  async function quoteRefill(){
    const wallet=root.BoxCrystals;
    if(!wallet?.refresh){notify('盒晶钱包暂不可用。',true);return;}
    const ticket=++version,account=ownIdentity(),scope=wallet.capture();
    const current=()=>open&&mode==='status'&&version===ticket&&account===ownIdentity();
    busy=true;notice='';signature='';render();
    try{
      const [data,w]=await Promise.all([root.BoxAPI.request('/api/professions',{adoptProfile:false}),wallet.refresh({isCurrent:current})]);
      if(!current())return;
      if(data.professions?.owner?.account!==account||!w||!wallet.state?.canTrade)
        throw Error('盒晶钱包暂不可用，请稍后重试。');
      accept(data);
      const q=state.vitality.refill;
      if(!q||state.active)throw Error(state.active?'请学完这一课再购买。':'活力已经补满。');
      statusQuote={...q,balance:w.balance,scope};statusPage='buy';
    }catch(e){
      if(current()){notice=e.message||'暂时无法读取价格。';noticeError=true;}
    }finally{
      busy=false;
      if(current()){signature='';render();panel?.querySelector('.prof-status-back')?.focus();}
      else if(open)refresh();
    }
  }
  async function confirmRefill(){
    const wallet=root.BoxCrystals,q=statusQuote,account=ownIdentity();
    if(!q||statusPage!=='buy'||busy||q.balance<q.price)return;
    if(state.vitality.refill?.ticket!==q.ticket||vitalityNow().value!==state.vitality.max-q.quantity){
      resetStatus();notify('活力已变化，请重新确认。',true);refresh();return;
    }
    const ticket=++version,current=()=>open&&mode==='status'&&ticket===version&&account===ownIdentity();
    let release,read=false;
    busy=true;resetStatus();notice='';signature='';render();
    try{
      const requestId=refillIds.get(account)?.ticket===q.ticket?refillIds.get(account).requestId:wallet.uuid();
      release=wallet.reserveOperation(requestId,q.scope);
      if(!release)throw Error('钱包状态已变化，请重新确认。');
      const body={action:'refill',ticket:q.ticket,currency:'crystals',price:q.price,requestId};
      refillIds.set(account,body);
      const data=await root.BoxAPI.request('/api/professions/action',{method:'POST',body,adoptProfile:false});
      if(!current())return;
      const r=data.receipt;
      if(data.professions?.owner?.account!==account||data.profile?.account!==account||r?.kind!=='shopPurchase'||
        r.requestId!==requestId||r.itemId!=='profession:vitality:'+q.ticket||r.currency!=='crystals'||r.crystalsSpent!==q.price||
        r.balanceAfter!==r.balanceBefore-q.price||!wallet.accept(data,q.scope))
        throw Error('购买回执需重新核对。');
      if(!current())return;
      refillIds.delete(account);accept(data);notice=data.message;noticeError=false;
    }catch(e){
      if(!current())return;
      if(e.status&&e.status<500)refillIds.delete(account);
      notice=e.message||'购买结果不确定，请重新核对。';noticeError=true;read=true;
    }finally{
      release?.();busy=false;
      if(current()){
        signature='';render();panel?.querySelector('.prof-status-close')?.focus();
        if(read){refresh();wallet.refresh({isCurrent:current}).catch(()=>{});}
      }else if(open)refresh();
    }
  }
  function adopt(value){if(!value||value.account!==ownIdentity())return;profile=root.BoxAPI?.adopt?.(value)||root.BoxAPI?.getProfile?.()||value;}
  function accept(data){if(data.profile)adopt(data.profile);if(data.professions?.owner?.account===ownIdentity()){state=data.professions;clockAt=Number(data.serverTime)||Date.now();clockTick=performance.now();if(open&&mode==='overview'&&state.active&&course(state.active.courseId)){selectedCourse=state.active.courseId;selectedCareer=course(selectedCourse).professionId;mode='course';}}render();}
  function notify(text,error=false){notice=String(text||'');noticeError=error;signature='';render();}
  async function loadCatalog(){if(catalog)return catalog;if(!catalogTask)catalogTask=root.BoxAPI.request('/api/professions/catalog',{adoptProfile:false}).then(data=>{if(!Array.isArray(data.professions)||!Array.isArray(data.courses))throw Error('职业资料暂时无法读取');catalog=data;return data;}).catch(error=>{catalogTask=null;throw error;});return catalogTask;}
  async function refresh(){
    if(mode==='debut'&&open||busy||mode==='chefBook'&&chefDesk?.pending||mode==='chefHat'&&hatDesk?.pending||!root.BoxAPI?.request)return null;const token=version,account=ownIdentity();if(readTask?.token===token)return readTask.promise;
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
      const before=action==='finish'?gauges():null;
      accept(data);
      if(action==='finish')showReceipt(data,before);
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
  function portrait(row,cls='prof-portrait'){const el=make('span',cls);el.setAttribute('aria-hidden','true');if(row?.id==='racer'){el.className+=' prof-racer-art';return el;}el.style.backgroundPosition=((row?.artIndex||0)*100/3)+'% 50%';return el;}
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
  function showReceipt(data,before){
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
    const kind=({chef:'care',angel:'care',gamer:'skill',football:'sport',racer:'sport'})[course(outcome.courseId)?.professionId];
    const after=gauges();
    if(kind&&before&&after&&before.dayStart===after.dayStart&&after.daily[kind]===before.daily[kind]+1)
      add(balls[kind][0]+' · '+balls[kind][1],1);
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
    layer.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(mode==='status'&&statusPage&&!loading)closeStatus();else quit();}else if(event.key==='Tab'){const controls=[...panel.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')],first=controls[0],last=controls.at(-1);if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel)){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===panel)){event.preventDefault();first?.focus();}}});
    panel=make('section','prof-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.tabIndex=-1;layer.append(panel);document.body.append(layer);panel.focus();timer=setInterval(tick,500);
  }
  function hide(){
    debutDesk=null;debutLoad++;
    chefDesk=hatDesk=null;resetStatus();statusFrom='';readReset=changedAt=0;
    loading?.cancel();loading=null;if(!state)initTask=null;
    closeFilm();clearReceipt();lastReceipt='';open=false;practicePage=practiceLast=null;replay=null;version++;clearInterval(timer);layer?.remove();layer=null;panel=null;signature='';if(returnFocus?.isConnected)returnFocus.focus?.();returnFocus=null;}
  async function quit(){
    if(!open||busy||mode==='debut'&&debutDesk?.pending)return;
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
  async function show(status=false,careerId=''){
    if(loading||open&&busy)return;
    resetStatus();statusFrom='';
    const hadState=!!state;
    open=true;mode=status?'status':'overview';notice='';noticeError=false;signature='';mount();render();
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
    if(!open||panel!==opening||status)return;
    const active=state?.active;
    if(active&&course(active.courseId)){
      selectedCourse=active.courseId;selectedCareer=course(selectedCourse).professionId;practicePage=practiceLast=null;
      mode='course';signature='';render();tick();
    }else if(careerId==='chef-hats'&&mode==='overview'&&career('chef')&&careerState('chef')){
      const row=career('chef'),card=panel.querySelectorAll('.prof-card')[catalog.professions.indexOf(row)];
      if(card&&!card.disabled)await openCareer(row,card);
      if(open&&panel===opening&&mode==='career'&&selectedCareer==='chef'&&state.hats&&careerHats(row).length)backToRack();
    }else if(careerId&&mode==='overview'&&career(careerId)?.courses?.length){
      const row=career(careerId),card=panel.querySelectorAll('.prof-card')[catalog.professions.indexOf(row)];
      if(card&&!card.disabled)await openCareer(row,card);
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
    set:[[10,139,257],[34,235,221],[52,235,221],[76,436,183,38]],
    touch:[[9,109,253],[20,173,249],[28,184,247],[40,256,243],[47,265,243],[58,342,240],[64,352,239],[78,443,233],[85,461,231]],
    weave:[[6,103,226],[22,184,177],[44,281,270],[65,391,177],[86,485,222]],
    pause:[[9,112,257],[34,227,253],[57,227,253],[82,475,244]],
    cut:[[8,112,258],[28,228,267],[43,289,270],[57,315,198],[82,461,151]],
    burst:[[8,110,239],[24,172,239],[39,235,239],[50,273,239],[61,426,239],[84,492,239]],
    read:[[9,496,232],[49,291,232],[83,141,178]],
    angle:[[8,465,142],[49,291,232],[80,198,266]],
    sweep:[[9,506,230],[49,291,232],[72,114,276]],
    keep:[[10,488,189],[49,291,232],[66,327,239],[81,332,241]],
    outlet:[[8,500,202],[49,291,232],[63,255,235],[85,107,168]],
    float:[[10,99,245],[29,161,245,147],[43,211,245,158],[51,239,245,132],[68,356,245,145],[84,471,245]],
    nod:[[10,96,245],[33,180,245,150],[51,239,245,132],[69,374,245],[76,423,245,34],[85,482,245]],
    layoff:[[10,101,245],[32,179,245,166],[51,239,245,132],[69,363,245,152],[87,457,239]],
    spring:[[8,95,245],[30,164,245,183],[43,211,245,187],[51,239,245,171],[70,353,245,180],[87,466,246]],
    glance:[[8,93,245],[31,162,245,148],[51,239,245,132],[64,334,210,117],[76,429,189,102],[85,496,176,58]],
    roll:[[10,76,271],[43,205,259],[76,372,185,2]],
    cross:[[8,133,229],[24,199,251],[43,267,272],[77,495,183,7]],
    chip:[[9,148,253],[39,205,249],[52,298,226,127],[63,363,204,142],[76,428,184,92],[86,458,179,38]],
    volley:[[7,76,248],[22,135,248,111],[33,169,248,88],[43,205,254,33],[59,344,223,76],[79,493,181,50]],
    follow:[[12,130,263],[36,398,202,22],[56,282,240],[68,282,240],[88,494,180,21]]
  };
  function drillStage(stage,row,lesson,index,elapsed){
    const skill=row.id.slice('football-'.length);
    const {drill}=lesson,path=drills[drill];
    if(!path)return;
    stage.dataset.skill=skill;stage.dataset.drill=drill;
    const net=skill==='free-kick'||skill==='shoot'||drill==='glance',wall=drill==='curl'||drill==='lift';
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
    // These later demonstrations use the same local cast, with movements
    // timed to actual ball contacts (percent of a lesson, not wall time).
    if(skill==='dribble'){
      const cones={weave:[[184,225],[281,225],[391,225]],cut:[[295,224]],burst:[[280,180],[280,276]]};
      for(const [x,y] of cones[drill]||[]){
        const cone=make('i','prof-drill-cone');cone.style.left=x+'px';cone.style.top=y+'px';stage.append(cone);
      }
      const steps=path.map(([t,x,y],i)=>[t,x-48,y+16,i%2?6:-5]);
      if(drill==='burst')steps[4][1]-=71;
      if(drill==='pause')person('friend-left',330,140,94,[[17],[38,0,73],[55,0,147],[64,0,168]],true);
      person('hero',0,0,116,steps);
    }else if(skill==='tackle'){
      const from=drill==='angle'?[155,297]:[166,270],keep=drill==='keep';
      person('hero',from[0],from[1],119,[[20],[35,41,-4,13],[49,291-from[0]-18,248-from[1],68],
        [58,290-from[0],248-from[1],69],[69,288-from[0],255-from[1],18],[79,281-from[0],256-from[1]]]);
      const base=make('i','prof-tackle-track');stage.append(base);
      if(keep)base.dataset.short='true';
      if(drill==='outlet')person('friend-left',75,185,96,kick(85));
    }else if(skill==='header'){
      const rise=drill==='spring'?39:0;
      person('friend-left',64,265,92,kick(10));
      person('hero',223,256,131,[[28],[38,-8,3,-7],[46,0,-rise,1],[51,6,-rise,7],[57,11,-rise*.6,11],[67]]);
      if(drill==='layoff')person('friend-right',499,255,108,kick(87));
      if(drill==='glance')person('friend-right',394,204,89,[[36],[67,0,-10],[83,21,0,8]]);
      const spot=make('i','prof-header-spot');stage.append(spot);
    }else if(skill==='shoot'){
      const steps={
        roll:[[15,0,0],[38,48,-2,-9],[43,55,-4,6],[52,53]],
        cross:[[9],[26,69,21,4],[41,127,44,-9],[46,138,34,7],[63,141,30]],
        chip:[[10],[32,44,1,-9],[39,58,-3,10],[49,54]],
        volley:[[22],[35,49,0,-8],[43,61,-19,8],[55,57]],
        follow:[[6],[12,12,-3,8],[21,18],[55,144,-23],[63,146,-22,-9],[68,158,-25,10],[79,152,-23]]
      };
      person('hero',88,drill==='cross'?245:273,119,steps[drill]);
      const keep=drill==='chip'?[[15],[38,-85,26],[55,-95,7],[72,-100,21]]
        :drill==='follow'?[[20],[36,-25,0,-17],[51,-33,4,7],[88,-42]]
        :[[29],[48,0,-6],[68,drill==='roll'?34:-33,-1,5],[79]];
      person('friend-left',425,205,95,keep);
      if(drill==='volley'||drill==='roll')person('friend-right',43,drill==='roll'?287:267,86,kick(9),true);
    }else if(skill==='stop'){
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
    if(open&&mode==='debut'){debutDesk?.draw();return;}
    if(open&&mode==='chefBook'&&chefDesk?.context!==chefContext()){hide();return;}
    if(open&&mode==='chefHat'&&hatDesk?.context!==hatContext()){hide();return;}
    if(!open||!panel)return;const next=JSON.stringify([mode,statusPage,selectedCareer,selectedCourse,state,busy,catalog?.courses?.length,profile.coins,notice,noticeError,replayPart()]);if(signature===next)return;signature=next;
    const oldFocus=document.activeElement?.getAttribute?.('aria-label');closeFilm();panel.replaceChildren();panel.className='prof-panel'+(mode==='course'?' prof-course-panel':'');
    if(mode==='chefBook'){renderChefBook(oldFocus);return;}
    if(mode==='chefHat'){renderChefHat(oldFocus);return;}
    if(mode==='status'&&state&&catalog){
      if(state.vitality&&state.citizen)renderStatus();
      else panel.append(make('p','prof-loading','请更新职业资料。'),footer('关闭','关闭公民状态',closeStatus));
      return;
    }
    const title=mode==='overview'?'盒子职业':mode==='rack'?'职业帽':mode==='career'?(career(selectedCareer)?.name||'盒子职业')+'Lv'+(careerState(selectedCareer)?.level||1):(course(selectedCourse)?.title||'学习');panel.setAttribute('aria-label',title);
    panel.append(make('h2','prof-title-ribbon',title));const close=button('prof-close','关闭职业窗口',quit);close.disabled=busy;panel.append(close);
    if(state?.vitality){
      const enabled=state.citizen&&!state.active&&!replay;
      const meter=enabled?button('prof-vitality','查看公民活力和状态',()=>{
        if(panel?.contains(meter))enterStatus();
      }):make('div','prof-vitality');
      if(enabled)meter.disabled=busy;
      meter.append(make('b'),make('small'));panel.append(meter);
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
    if(root.BoxGame?.openMedals){
      const wall=button('prof-medals','查看职业勋章',()=>{
        if(!open||loading||mode!=='overview'||busy||!panel?.contains(wall))return;
        hide();root.BoxGame.openMedals('career');
      });
      wall.textContent='职业勋章';wall.disabled=busy;
      wall.title='到荣誉墙查看和领取职业勋章';
      panel.append(wall);
    }
    const grid=make('div','prof-card-grid');
    for(const row of catalog.professions){
      const available=!!row.courses?.length;
      const control=button('prof-card',row.name,()=>{
        if(available)openCareer(row,control);
        else control.focus();
      });
      control.disabled=busy;
      control.append(make('span','prof-pin'),portrait(row));
      if(row.id==='racer')control.append(make('small','prof-racer-tag','本地实习'));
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
    for(let index=0;index<8-catalog.professions.length;index++){const control=button('prof-card prof-card-locked','未开放职业 '+(index+1),()=>{});control.disabled=true;control.append(make('span','prof-pin'),make('span','prof-question','?'),make('strong','prof-card-name',''));grid.append(control);}panel.append(grid,make('div','prof-page','◀　1/1　▶'));
  }
  function careerHats(row){
    return (catalog.hats||[]).filter(hat=>row.courses.includes(hat.courseId));
  }
  // Box News 98 identifies these hats. The matching and three-piece
  // puzzles use samples, without reserving any items in the player's bag.
  const chefHatIds=['10318','10319'],pendingHats=new Set();
  const swatches=[
    ['71000033','鲫鱼','第 8、9 步'],['71000030','面团','第 1、2 步'],['71000034','夸奖','伙伴学厨'],
    ['71000031','盐','第 3、4 步'],['71000032','香油','第 6、7 步']
  ];
  const pieces=['left','center','right'],edges=['左','中','右'];
  const hatContext=()=>{
    const p=root.BoxAPI?.getProfile?.()||profile;
    return JSON.stringify([chefContext(),p.visitOwner||'',p.visitTeamId??null]);
  };
  const hatState=(id,view=state)=>view?.hats?.find(row=>row.id===id)?.status;
  const hasCareerHat=(p,id)=>p?.inventory?.caps?.some(row=>Array.isArray(row)&&String(row[0])===id);
  const chefHatKey=id=>'box:chef-hat:'+ownIdentity()+':'+id;
  let hatDesk=null;
  function awaitingHat(id){
    const key=chefHatKey(id);
    if(pendingHats.has(key))return true;
    try{return root.sessionStorage?.getItem(key)==='pending';}catch{return false;}
  }
  function markHat(id,pending){
    const key=chefHatKey(id);
    if(pending)pendingHats.add(key);else pendingHats.delete(key);
    try{root.sessionStorage?.setItem(key,pending?'pending':'');}catch{}
  }
  function locateCareerHat(id){
    const context=hatContext(),find=()=>(id==='10315'||chefHatIds.includes(id))&&hatContext()===context&&hasCareerHat(root.BoxAPI?.getProfile?.(),id);
    if(!find())return;
    hide();document.querySelector('#backpack')?.click();
    Promise.resolve().then(()=>{if(find()&&!open)root.BoxInventory?.locateHat?.([id]);});
  }
  function backToRack(){
    hatDesk=null;selectedCareer='chef';selectedCourse='';clearReceipt();notice='';mode='rack';chefRedraw();
    panel?.querySelector('.prof-atelier-launch')?.focus();
  }
  function launchWorkshop(card,hat,checking){
    const context=hatContext(),play=hatState(hat.id)==='ready';
    const launch=button('prof-atelier-launch',checking?'核对'+hat.name+'原单':(play?'手工打造':'试拼帽样 · ')+hat.name,()=>{
      if(!open||busy||mode!=='rack'||selectedCareer!=='chef'||!panel?.contains(launch)||
         context!==hatContext()||state.owner?.account!==ownIdentity()||state.active)return;
      clearReceipt();notice='';mode='chefHat';
      hatDesk={hat,context,phase:awaitingHat(hat.id)?'check':'pick',chosen:[],sewn:[],message:'',pending:false};
      chefRedraw();
      if(checking&&hatDesk?.phase==='check')saveChefHat(hatDesk,true);
    });
    launch.textContent=checking?'核对原单':play?'手工打造':'试拼帽样';
    launch.disabled=busy||!!state.active;card.append(launch);
  }
  function materialsFor(id){
    return id==='10318'?['71000030']:['71000030','71000031','71000032','71000033'];
  }
  const matched=(expected,got)=>got.length===expected.length&&expected.every(id=>got.includes(id));
  function hatReply(data,desk,check,before){
    const {hat:h,profile:p,professions:v,receiptId,alreadyOwned,replayed}=data||{},hat=desk.hat;
    const current=root.BoxAPI.getProfile(),status=hatState(hat.id,v);
    if(h?.id!==hat.id||h.name!==hat.name||h.courseId!==hat.courseId||v?.owner?.account!==ownIdentity()||
       p?.account!==ownIdentity()||p.server!==current.server||p.scene!==current.scene||!Array.isArray(v.careers)||!Number.isSafeInteger(data.serverTime)||
       !Array.isArray(p.inventory?.caps)||!Number.isSafeInteger(p.revision)||typeof replayed!=='boolean'||
       !['owned','claimed','reserved'].includes(status)||(status==='owned')!==hasCareerHat(p,hat.id))return false;
    const receipt=typeof receiptId==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(receiptId);
    if(replayed)return alreadyOwned===true?receiptId===undefined:receipt&&alreadyOwned===undefined;
    return !check&&receipt&&alreadyOwned===undefined&&status==='owned'&&p.revision>before&&
      String(p.outfit?.hat)!==hat.id&&
      JSON.stringify(p.inventory.caps.at(-1))===JSON.stringify([hat.id,hat.name,0,'Infinity','career-v1']);
  }
  async function saveChefHat(desk,check){
    if(!open||busy||mode!=='chefHat'||hatDesk!==desk||desk.pending||hatContext()!==desk.context)return;
    const {hat,chosen,sewn}=desk,id=hat.id,owner=ownIdentity(),before=profile.revision;
    if(check?desk.phase!=='check'||!awaitingHat(id):
       desk.phase!=='confirm'||hatState(id)!=='ready'||awaitingHat(id)||!matched(materialsFor(id),chosen)||
       sewn.length!==3||pieces.some((part,i)=>sewn[i]!==part))return;
    const body=check?{action:'checkChefHat',owner,hatId:id}:
      {action:'craftChefHat',owner,hatId:id,materials:chosen.slice(),parts:sewn.slice(),confirmed:true};
    const token=++version,live=()=>open&&mode==='chefHat'&&desk===hatDesk&&token===version&&hatContext()===desk.context;
    if(!check)markHat(id,true);
    desk.pending=true;desk.message=check?'正在查原领取记录…':'正在核对课程和帽样…';chefRedraw();
    try{
      const data=await root.BoxAPI.request('/api/professions/action',{method:'POST',body,adoptProfile:false});
      if(!live())return;
      if(!hatReply(data,desk,check,before))throw Error('领取记录未能核实。');
      desk.phase='result';desk.replayed=data.replayed;
      desk.message=data.replayed?(data.alreadyOwned?'已有旧帽或赠礼记录，本次未再发放。':'已核对原领取记录，本次未再发放。'):
        hat.name+'已放入盒帽背包，尚未佩戴。';
      markHat(id,false);accept(data);
    }catch(e){
      if(!live())return;
      const missing=check&&e.code==='CHEF_HAT_MISSING';
      if(missing||e.code==='UNKNOWN_FIELD'||!check&&e.status>=400&&e.status<500){
        markHat(id,false);desk.phase='failed';
        desk.message=missing?'没有查到领取记录。请重读帽架，再自行决定是否领取。':
          e.code==='BAG_FULL'?'盒帽背包已满，请整理后再来。':e.code==='UNKNOWN_FIELD'?'工坊暂不可用。帽架仍有原领取入口。':
          e.message||'请重读课程和职业帽状态。';
      }else{
        desk.phase='check';desk.message='尚未核实，核对原单只查询，不会再次领取。';
      }
    }finally{if(live()){desk.pending=false;chefRedraw();}}
  }

  function renderChefHat(oldFocus){
    const desk=hatDesk,{hat,chosen,sewn,phase,pending}=desk,id=hat.id,helper=id==='10318',status=hatState(id);
    const target=materialsFor(id),required=course(hat.courseId),mastered=progress(hat.courseId)?.completed||0;
    const owned=hasCareerHat(profile,id);
    function control(cls,label,fn,disabled=false){
      const btn=button('prof-atelier-'+cls,label,()=>{
        if(btn.disabled||busy||!open||mode!=='chefHat'||hatDesk!==desk||desk.pending||
           desk.context!==hatContext()||!panel?.contains(btn))return;
        desk.message='';fn();if(hatDesk===desk&&open&&mode==='chefHat')chefRedraw();
      });
      btn.disabled=pending||disabled;btn.textContent=label;return btn;
    }
    // Front still for 10318, first of the five frames for 10319.
    function patch(index){
      const cell=make('span','prof-fabric'),columns=helper?3:15;
      cell.setAttribute('aria-hidden','true');
      Object.assign(cell.style,{backgroundImage:helper?'url("canvas/mall/assets/wear/custom/10318/s.png")':'url("assets/wear/video/10319.svg")',
        backgroundSize:(columns*100)+'% 100%',backgroundPosition:(index*100/(columns-1))+'% 50%'});
      return cell;
    }
    const board=make('div','prof-atelier'),sample=make('section','prof-pattern'),form=make('section','prof-cuttable');
    const tip=make('p','prof-atelier-tip'),nav=make('div','prof-atelier-nav'),art=make('div','prof-atelier-model');
    panel.className+=' prof-atelier-panel';panel.setAttribute('aria-label','厨师帽工坊');
    const close=button('prof-close','关闭厨师帽工坊',()=>{if(desk===hatDesk&&panel?.contains(close))hide();});
    for(let i=0;i<3;i++){
      const part=patch(i);
      if(phase==='sew'&&i>=sewn.length)part.dataset.guide=i===sewn.length?'next':'later';
      art.append(part);
    }
    sample.append(make('h3','',hat.name),art,make('strong','','《'+required.title+'》 '+mastered+' / '+totalFor(required)),
      make('p','',owned?'已有这顶帽子，可试拼。':status==='claimed'?'已有领取或赠礼记录。':
        status==='reserved'?'同款帽子正在市场托管。':status==='ready'?'课程已完成，可以领帽。':'尚未学完，可先试拼。'));
    const heading=(title,help)=>form.append(make('h3','',title),make('p','',help));
    let hint='',primary=null;
    if(phase==='pick'){
      heading('1　辨认材料　'+chosen.length+' / '+target.length,helper?
        '找出第 1、2 步都能得到的那一种材料。':'选齐课程里的四种材料，伙伴互动送的那样要留在篮子里。');
      const basket=make('div','prof-basket');
      for(const [key,name,source] of swatches){
        const selected=chosen.includes(key);
        const tile=control('sample','选'+name,()=>{
          if(key==='71000034'){desk.message='夸奖来自伙伴学厨，不能用来拼帽样。';return;}
          if(selected)chosen.splice(chosen.indexOf(key),1);else chosen.push(key);
          desk.message=name+(selected?'已放回。':'已选中。再点一次可放回。');
        });
        tile.setAttribute('aria-pressed',String(selected));
        const image=root.BoxInventory?.materialPicture?.(key,name);
        tile.replaceChildren();if(image)tile.append(image);
        tile.append(make('b','',name),make('small','',source));basket.append(tile);
      }
      basket.append(control('compare','核对选材',()=>{
        if(!matched(target,chosen)){
          desk.message=helper?'只选一种。面团来自第 1、2 步，其他材料先放回。':'还少 '+(target.length-chosen.length)+' 种课堂材料，再看看。';return;
        }
        desk.phase='sew';
      },!chosen.length));
      form.append(basket);hint='这是本机选材练习，使用图样，不消耗背包实物。';
    }else if(phase==='sew'){
      heading('2　拼帽样　'+sewn.length+' / 3','按左、中、右依次拼，观察虚线框里的轮廓。');
      const tray=make('div','prof-pieces');
      const order=helper?[2,0,1]:[1,2,0];
      for(const i of order){
        const used=i<sewn.length;
        const piece=control('piece','拼入'+edges[i]+'片',()=>{
          if(i!==sewn.length){desk.message='先找'+edges[sewn.length]+'片。试试第 '+(order.indexOf(sewn.length)+1)+' 块帽样。';return;}
          sewn.push(pieces[i]);if(sewn.length===3)desk.phase='confirm';
        },used);
        piece.replaceChildren(patch(i),make('small','',used?'已拼好':'第 '+(order.indexOf(i)+1)+' 块'));
        tray.append(piece);
      }
      form.append(tray);hint='下一片是'+edges[sewn.length]+'片。选错可继续，不扣材料或活力。';
    }else if(phase==='check'){
      heading('核对领帽记录','这顶帽子有一笔领取尚未核实。换站后也能用本人账号核对。');
      primary=control('confirm','核对原单',()=>saveChefHat(desk,true));
    }else if(phase==='failed'){
      heading('暂未确认领取','重读课程与帽架后，再按最新状态操作。');
      primary=control('confirm','重读帽架',()=>{backToRack();refresh();});
    }else{
      heading(phase==='result'?(desk.replayed?'已核对记录':'领帽成功'):'3　帽样拼好了',phase==='result'?
        (owned?'去背包点这顶帽子。戴好后，伙伴可以点你学厨。':'该帽当前不在盒帽背包里。查看原记录不会补发。'):
        '选材　'+chosen.map(k=>swatches.find(row=>row[0]===k)[1]).join('、')+'\n帽片　左、中、右');
      const canClaim=phase==='confirm'&&status==='ready'&&!owned;
      if(canClaim){
        form.append(make('strong','prof-atelier-final','领取'+hat.name+'？'));
        const full=profile.inventory?.caps?.length>=10000;
        primary=control('confirm','确认免费领取',()=>saveChefHat(desk,false),full);
        hint=full?'盒帽背包已满，请先整理。':'与原免费领取共用一次机会。不扣材料或钱，不自动戴，不可转卖。';
      }else if(owned)primary=control('confirm','去背包找帽子',()=>locateCareerHat(id));
      else if(status==='locked'){
        const next=career('chef').courses.find(k=>progress(k)?.unlocked&&progress(k).completed<totalFor(course(k)));
        if(next)primary=control('confirm','继续学习',()=>{hatDesk=null;showCourse(next);});
        hint='试拼完成。要领帽先学完指定课程，无需先拿勋章。';
      }else hint='试拼帽样不会重复发放职业帽。';
    }
    nav.append(control('back',phase==='confirm'?'再想想':'返回帽架',backToRack));
    if(phase==='sew'||phase==='confirm')nav.append(control('reset','重选材料',()=>{desk.phase='pick';desk.chosen=[];desk.sewn=[];}));
    if(primary)nav.append(primary);
    if(phase==='result')nav.append(control('back','返回厨师页',()=>{hatDesk=null;showCareer('chef');}));
    tip.setAttribute('role','status');tip.textContent=desk.message||hint||'关闭后可在原帽架重开核对。';
    board.append(sample,form);
    panel.append(make('h2','prof-title-ribbon','厨师帽工坊'),close,board,tip,nav,
      make('p','prof-atelier-foot','本机工坊 · 选材、拼装和领帽条件为本机安排。试拼不扣库存，学完指定课程才能领帽。'));
    const buttons=[...panel.querySelectorAll('button:not(:disabled)')];
    const focus=buttons.find(b=>b.getAttribute('aria-label')===oldFocus)||buttons.find(b=>b!==close);
    (focus||panel).focus({preventScroll:true});
  }

  function renderRack(){
    const row=career(selectedCareer),rack=make('div','prof-rack');
    panel.className+=' prof-rack-panel'+(row.id==='chef'?' prof-cook-rack':'');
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
      const kitchen=row.id==='chef'&&chefHatIds.includes(hat.id),checking=kitchen&&awaitingHat(hat.id);
      if(status==='ready'&&!checking){
        const claim=footer('领取','领取'+hat.name,()=>{
          if(!busy&&open&&mode==='rack'&&selectedCareer===row.id&&panel?.contains(claim))action('claimHat',{hatId:hat.id});
        });
        claim.disabled=busy;card.append(claim);
      }else if(kitchen&&checking){
        card.append(make('span','prof-hat-status','结果待核对'));
      }else if((kitchen||hat.id==='10315')&&status==='owned'&&hasCareerHat(profile,hat.id)){
        const found=footer(String(profile.outfit?.hat)===hat.id?'已佩戴 · 定位':'已拥有 · 去戴','在背包找'+hat.name,()=>{
          if(!busy&&open&&mode==='rack'&&panel?.contains(found))locateCareerHat(hat.id);
        });
        found.disabled=busy;card.append(found);
      }else{
        const info=make('span','prof-hat-status',
          {owned:'已拥有',claimed:'已领取',reserved:'市场托管中'}[status]||'尚未学完');
        info.dataset.status=status||'locked';card.append(info);
      }
      if(kitchen)launchWorkshop(card,hat,checking);
      rack.append(card);
    }
    const back=footer('返回课程','返回'+row.name+'课程',()=>{if(!busy&&open&&panel?.contains(back))showCareer(row.id);});
    back.disabled=busy;
    panel.append(rack,make('p','prof-rack-note',row.id==='chef'?
      '本机练习 · 直接领取和手工打造共用一次免费领取机会，不扣材料。戴上后，伙伴点你就能学厨。':
      '本地练习赠礼 · 免费领一次，不可转卖 · 背包戴上后，伙伴点你就能学球'),back);
  }
  // 盒报 98 记载了本领和勋章。四种练法是本机安排，与旧课、活力和材料分开。
  const chefLessons={
    diet:{name:'不偏食',medal:'不偏食',tip:'给午饭配一碗米饭、一份鱼和一份青菜。点选三样，顺序随你。',
      goal:['rice','fish','greens'],choices:['fries','rice','greens','fish','cola','apple']},
    wash:{name:'洗碗',medal:'洗碗高手',tip:'把脏碗洗干净。看看碗边的提示，再点下一个动作。',
      goal:['scrape','rinse','scrub','flush','dry'],choices:['rinse','dry','scrape','flush','scrub']},
    cut:{name:'切菜',medal:'小李飞刀',tip:'在画板上点四条虚线，把黄瓜分成五段。从哪一条开始都行。',
      goal:['1','2','3','4'],choices:['1','2','3','4']},
    grain:{name:'五谷杂粮',medal:'五谷丰登',tip:'挑出五种粮食装进粮仓。豆子也算，顺序随你。',
      goal:['rice','millet','wheat','bean','corn'],choices:['rice','apple','bean','wheat','salt','corn','orange','millet']}
  };
  const chefLabels={rice:'大米',fish:'鲫鱼',greens:'青菜',fries:'薯条',cola:'可乐',apple:'苹果',millet:'小米',
    bean:'红豆',wheat:'小麦',salt:'盐',corn:'玉米',orange:'橙子',scrape:'倒掉残渣',rinse:'初冲',scrub:'刷洗',flush:'冲净',dry:'晾干'};
  const chefOrder=Object.keys(chefLessons);
  let chefDesk=null;
  function chefLearned(view){
    const list=view?.chefBook?.completed;
    return view?.owner?.account===ownIdentity()&&Array.isArray(list)&&
      [...list].every((id,i)=>typeof id==='string'&&chefOrder.indexOf(id)>(i?chefOrder.indexOf(list[i-1]):-1))?list:null;
  }
  function chefContext(){
    const me=root.BoxAPI?.getProfile?.()||profile;
    return JSON.stringify([ownIdentity(),me.server,me.scene]);
  }
  function chefRedraw(){signature='';render();}
  function chefLauncher(){
    const learned=chefLearned(state);
    if(!learned)return;
    const launch=button('prof-book-launch','食神奶奶宝典',()=>{
      if(!open||busy||loading||mode!=='career'||selectedCareer!=='chef'||state.active||!panel?.contains(launch))return;
      chefDesk={context:chefContext(),skill:chefOrder.find(id=>!learned.includes(id))||'diet',pages:{},pending:false};
      clearReceipt();notice='';mode='chefBook';chefRedraw();
    });
    launch.disabled=busy||!!state.active;
    launch.append(make('b','','食神奶奶宝典'),make('span','',learned.length+' / 4'));panel.append(launch);
  }
  async function saveChefPage(desk,page){
    const skill=desk.skill,check=page.check,known=chefLearned(state);
    if(!known||known.includes(skill)||page.steps.length!==chefLessons[skill].goal.length||desk.pending)return;
    const token=++version;
    const current=()=>token===version&&open&&mode==='chefBook'&&desk===chefDesk;
    desk.pending=true;chefRedraw();
    try{
      const data=check?await root.BoxAPI.request('/api/professions',{adoptProfile:false}):
        await root.BoxAPI.request('/api/professions/action',{method:'POST',adoptProfile:false,
          body:{action:'chefPractice',skill,steps:page.steps.slice()}});
      if(!current()||desk.context!==chefContext())return;
      const learned=chefLearned(data?.professions);
      if(!learned||data.profile?.account!==ownIdentity()||!known.every(id=>learned.includes(id))||
         !check&&(typeof data.replayed!=='boolean'||!learned.includes(skill)||learned.length!==known.length+1))
        throw Error('未核实宝典记录');
      // 只接收本人的技能清单，不覆盖课程时钟或等待期间更新的余额。
      state={...state,chefBook:{completed:[...learned]}};
      page.check=false;page.error=!learned.includes(skill);
      page.message=page.error?'还没查到这项记录。可以再点一次「完成练习」。':'';
    }catch{
      if(current()){page.check=page.error=true;page.message='还没核实结果。点「核对进度」查一查，不会重交。';}
    }finally{
      if(current()){
        desk.pending=false;
        if(desk.context===chefContext())chefRedraw();else hide();
      }
    }
  }
  function renderChefBook(oldFocus){
    const desk=chefDesk,learned=chefLearned(state);
    if(!desk||!learned||desk.context!==chefContext()){hide();return;}
    const skill=desk.skill,lesson=chefLessons[skill],mastered=learned.includes(skill);
    const page=desk.pages[skill]??={steps:[],check:false},steps=page.steps,full=steps.length===lesson.goal.length;
    if(mastered&&page.check){page.check=page.error=false;page.message='';}
    const control=(cls,label,fn,locked=false)=>{
      const btn=button('prof-book-'+cls,label,()=>{
        if(btn.disabled||!open||busy||mode!=='chefBook'||chefDesk!==desk||desk.pending||!panel?.contains(btn))return;
        if(desk.context!==chefContext()){hide();return;}
        fn();
      });
      btn.disabled=locked||desk.pending;btn.textContent=label;return btn;
    };
    panel.className+=' prof-book-panel';panel.setAttribute('aria-label','食神奶奶宝典');
    const close=button('prof-close','关闭职业窗口',()=>{if(panel?.contains(close))quit();});
    const pages=make('div','prof-book-pages'),index=make('div','prof-book-index'),sheet=make('div','prof-book-sheet');
    const head=make('div','prof-book-head');
    head.append(portrait(career('chef')),make('b','','学会 '+learned.length+' / 4'),make('span','','任选一项练习'));
    index.append(head);
    for(const [id,row] of Object.entries(chefLessons)){
      const tab=control('tab',row.name,()=>{desk.skill=id;chefRedraw();});
      const done=learned.includes(id),attempt=desk.pages[id];
      tab.setAttribute('aria-pressed',String(skill===id));
      const status=done?'已学会':attempt?.check?'待核对':(attempt?.steps.length||0)+' / '+row.goal.length;
      tab.setAttribute('aria-description',status+'，'+row.medal+'勋章');
      tab.textContent='';tab.append(make('b','',row.name),make('small','',status));
      tab.append(make('span','',row.medal+'勋章'));
      index.append(tab);
    }
    const title=make('div','prof-book-heading');
    title.append(make('b','',lesson.name),make('span','','本机练法 · 不耗活力和材料'),make('strong','',steps.length+' / '+lesson.goal.length));
    const board=make('div','prof-book-board');board.dataset.skill=skill;
    if(skill==='cut')board.addEventListener('click',event=>{
      if(event.target!==board||full||desk.pending||!panel?.contains(board))return;
      page.error=true;page.message='点在白色虚线或上方的数字上。';chefRedraw();
    });
    if(skill==='wash'){
      const sink=make('div','prof-book-sink');sink.dataset.stage=String(steps.length);
      sink.append(make('i'),make('b','',['碗里还有饭粒。','先用水冲一遍。','油渍还粘在碗边。','洗掉剩下的泡泡。','把水沥干再收好。','干干净净，可以收好啦！'][steps.length]));
      board.append(sink);
    }
    const label=id=>skill==='cut'?'第'+id+'条刻线':skill==='diet'&&id==='rice'?'米饭':chefLabels[id];
    for(const id of lesson.choices){
      const selected=steps.indexOf(id),item=control('item',label(id),()=>{
        const next=lesson.goal.find(x=>!steps.includes(x));
        page.error=!lesson.goal.includes(id)||skill==='wash'&&id!==next;
        if(page.error)page.message=skill==='wash'?'还没到这一步。现在要先'+label(next)+'。':
          (skill==='diet'?label(id)+'不在今天的菜单里。':label(id)+'不入粮仓。')+'试试找一找'+label(next)+'。';
        else{steps.push(id);page.message='';}
        chefRedraw();
      },full||selected>=0);
      item.dataset.id=id;item.setAttribute('aria-pressed',String(selected>=0));
      if(skill==='cut')item.textContent=id;
      else if(skill!=='wash'){
        const pic=ingredientIcon(({cola:'下气可乐',fries:'上好薯条'})[id]||label(id));
        item.textContent='';item.append(pic,make('b','',label(id)));
      }
      if(selected>=0)item.append(make('i','',skill==='wash'?String(selected+1):'✓'));
      board.append(item);
    }
    const note=make('div','prof-book-note');
    note.setAttribute('role','status');note.setAttribute('aria-live','polite');
    note.dataset.error=String(!!page.error&&!desk.pending);
    note.textContent=desk.pending?(page.check?'正在核对进度…':'正在记录练习…'):page.message||
      (mastered?(full?'重练完成。':'已学会。')+'前往职业勋章查看「'+lesson.medal+'」并手动领取。':
       full?'做对啦！点「完成练习」记下这项本领。':skill==='wash'?'下一步 · '+label(lesson.goal[steps.length]):
       steps.length?'做得好，还差 '+(lesson.goal.length-steps.length)+(skill==='cut'?' 条刻线。':' 样。'):'试试看，选错可以重新选。');
    const tools=make('div','prof-book-tools');
    tools.append(control('reset',mastered?'再练一次':'重新开始',()=>{
      desk.pages[skill]={steps:[],check:false,message:mastered?'自由重练，不会重复提交。':''};chefRedraw();
    },page.check||(!mastered&&!steps.length&&!page.message)));
    if(!mastered)tools.append(control('save',page.check?'核对进度':'完成练习',()=>saveChefPage(desk,page),!full));
    else tools.append(make('b','prof-book-stamp','已学会'));
    sheet.append(title,make('p','prof-book-tip',lesson.tip),board,note,tools);
    pages.append(index,sheet);
    const nav=make('div','prof-book-nav');
    nav.append(control('back','返回厨师页',()=>{chefDesk=null;showCareer('chef');panel?.querySelector('.prof-book-launch')?.focus();}),
      make('span','','本机规则 · 学完一项可手动领取对应勋章，每枚限领一次。'));
    if(root.BoxGame?.openMedals)nav.append(control('medals','职业勋章',()=>{hide();root.BoxGame.openMedals('chefBook');}));
    panel.append(make('h2','prof-title-ribbon','食神奶奶宝典'),close,pages,nav);
    const buttons=[...panel.querySelectorAll('button:not(:disabled)')];
    const focus=buttons.find(el=>el.getAttribute('aria-label')===oldFocus)||
      buttons.find(el=>el.className==='prof-book-'+(full?'save':'item'))||buttons.find(el=>el.getAttribute('aria-pressed')==='true');
    (focus||panel).focus({preventScroll:true});
  }
  // The original course, graduation rewards and profession rack keep their own state.
  let debutDesk=null,debutLoad=0;
  function debutLaunch(){
    if(!state.debut)return;
    const link=footer('首发训练册','首发训练册',async()=>{
      if(!open||mode!=='career'||busy||!panel?.contains(link)||link.disabled)return;
      const owner=ownIdentity(),place=profile.scene,station=profile.server,token=++debutLoad;
      const here=()=>open&&owner===ownIdentity()&&place===profile.scene&&station===profile.server&&token===debutLoad;
      const valid=()=>here()&&mode==='career'&&selectedCareer==='football'&&panel.contains(link);
      link.disabled=true;
      try{
        const {createDebut}=await import('./local-football-debut.js?v=video-750');
        if(!valid())return;
        const host={root,panel,make,button,course,footballStage,now:serverTime,profile:()=>profile,current:()=>state,
          live:()=>here()&&mode==='debut'&&desk===debutDesk,
          accept:data=>{if(host.live())accept(data);},
          close:quit,back:()=>showCareer('football'),juggle:()=>showCourse('football-juggle'),
          station:()=>debutStation(owner,station),
          rack:()=>{clearReceipt();notice='';mode='rack';signature='';render();}};
        const desk=createDebut(host);
        clearReceipt();debutDesk=desk;mode='debut';notice='';signature='';render();
      }catch{
        if(here()){mode='career';debutDesk=null;notify('训练册暂时打不开，请再试一次。',true);}
      }finally{if(valid())link.disabled=false;}
    });
    link.className+=' prof-debut-launch';
    link.disabled=busy;
    link.title=state.debut.active?'继续上次的首发练习':'学颠球、集材料、练带球、拼探戈12、学停球';
    panel.append(link);
  }
  function debutStation(owner,station){
    const dest='1',game=root.BoxGame;
    const current=()=>ownIdentity()===owner&&profile.server===station&&String(root.BoxScenes?.current||game?.currentScene||profile.scene)===dest;
    if(!current()&&(!game?.travelTo||game.mapPermission?.(dest))){
      root.swal?.({title:'收集丫丫棍',text:'先回中央车站，点垃圾箱选择修理。',button:'知道了'});return;
    }
    hide();
    const serial=version;
    const live=()=>current()&&!open&&serial===version;
    async function arrived(){
      if(!live())return;
      try{
        await root.BoxOnline?.ensureSceneProfile?.({isCurrent:live});
        if(!live())return;
        if(profile.scene===dest&&root.BoxStationInteractions?.openMaterial?.('71000017'))return;
      }catch{}
      if(live())root.swal?.({title:'收集丫丫棍',text:'点车站垃圾箱，选「修理」。',button:'知道了'});
    }
    if(current())arrived();
    else game.travelTo(dest,{onReady:arrived});
  }
  function renderCareer(){
    const row=career(selectedCareer),data=careerState(selectedCareer);
    const art=lessonArt[row.id];
    panel.className+=' prof-career-panel';
    panel.append(make('p','prof-description',row.description),art?careerPin(row,art):portrait(row,'prof-badge-portrait'));
    if(row.id==='racer'&&root.BoxSocial?.goHome){
      const visit=footer('去车库','前往我的跑跑车库',()=>{
        if(!open||busy||mode!=='career'||state.active||selectedCareer!==row.id||!panel?.contains(visit))return;
        hide();root.BoxSocial.goHome({scene:'garage'});
      });
      visit.className+=' prof-see-hats';visit.disabled=busy||!!state.active;panel.append(visit);
    }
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
    if(row.id==='chef'){
      chefLauncher();
      if(root.BoxGame?.openMedals){
        const wall=footer('职业勋章','查看厨师职业勋章',()=>{
          if(!open||busy||mode!=='career'||!panel?.contains(wall)||state.active)return;
          hide();root.BoxGame.openMedals('career');
        });
        wall.className+=' prof-cook-medals';wall.disabled=busy||!!state.active;panel.append(wall);
      }
    }
    if(row.id==='football')debutLaunch();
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
          const note=item.source?.title==='announcement'?'本地演示 · ':item.lessons[0].choices?'选材练习 · ':'';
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
    if(mode==='debut'){debutDesk?.tick();return;}
    if(mode==='status'){tickStatus();return;}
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
      root.addEventListener('box:logout',()=>{hide();refillIds.clear();state=null;initTask=null;profile={};});
      root.addEventListener('pagehide',hide);
    }
    if(!initTask)initTask=refresh().catch(error=>{initTask=null;notify(error.message,true);return null;});return initTask;
  }
  const api={init,open:id=>show(false,id),openStatus:()=>show(true),close:quit,refresh,showCareer,showCourse,get visible(){return open;}};root.BoxProfessions=api;
})(window);
