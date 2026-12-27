/* 盒报 101 第 4、6 条。训练徒弟和访客督促是两件事。
 * 示范动作只供本机体验。人气、师父所得与收功时间一律等候真实回执。 */
(function(root){
 'use strict';
 const names=['','拉筋练骨','研读秘籍','打扫道场'];
 const minutes=[0,60,90,120]; // Existing course durations, before any visit shortens the timer.
 const moves=[null,['弓步','展臂','收势'],['翻页','诵读','合卷'],['洒水','扫尘','收帚']];
 const rewards='师父四种结果机会相同，得 10 盒币、3 隐卫经验、1 根橡皮筋，或没有额外所得。经验到顶按实收。';
 const num=n=>Number.isSafeInteger(n)&&n>=0;
 const date=n=>num(n)&&n<=253402271999999;
 const course=n=>Number.isInteger(n)&&n>0&&n<=3;
 const station=n=>num(n)&&n>0&&n<=120;
 const account=s=>typeof s==='string'&&/^[1-9]\d{6}$/.test(s);
 const id=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(s);
 const hex=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
 const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
 const seat=s=>typeof s==='string'&&s.startsWith('held-')&&uuid(s.slice(5));
 const fields=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.split(' ').includes(k));
 const pendingFields='owner target server requestId trainingId courseId endsAt';
 const record=(r,who)=>r?.owner===who&&account(who)&&account(r.target)&&r.target!==who&&station(r.server)&&
   (uuid(r.requestId)||hex(r.requestId))&&id(r.trainingId)&&course(r.courseId)&&date(r.endsAt);
 function validReceipt(r,who){
  if(!record(r,who)||!fields(r,pendingFields+' action ticket seat confirmed at popularityAdded reward')||
     r.action!=='coachPupil'||r.confirmed!==true||!hex(r.ticket)||!seat(r.seat)||r.popularityAdded!==1||
     !date(r.at)||r.at>=r.endsAt||r.endsAt-r.at>minutes[r.courseId]*60000||!fields(r.reward,'kind amount'))return false;
  const {kind,amount}=r.reward;
  return num(amount)&&(kind==='xp'&&amount<=3||kind==='coins'&&amount===10||kind==='bands'&&amount===1||kind==='none'&&!amount);
 }
 function validSnapshot(data,who){
  const k=data?.kunta,home=data?.visit?.venue,v=home?.coach,t=k?.dojo?.active,now=data?.serverTime;
  if(!date(now)||!num(k?.revision)||k.account!==who||home?.account!==who||home.kunta?.account!==who||
    !Array.isArray(home.students)||!k.dojo||!fields(v,'state trainingId courseId endsAt last')||
    v.last!==null&&!validReceipt(v.last,who))return false;
  if(!t){
   if(v.state!=='idle'||v.trainingId!==null||v.courseId!==null||v.endsAt!==null)return false;
  }else if(!id(t.id)||!course(t.courseId)||!date(t.startedAt)||!date(t.endsAt)||t.endsAt<=t.startedAt||
    t.endsAt-t.startedAt>minutes[t.courseId]*60000||v.endsAt!==t.endsAt||v.courseId!==t.courseId||
    v.trainingId!==t.id||v.state!==(now<t.startedAt?'idle':now>=t.endsAt?'ended':k.busy||k.dojo.meditating?'busy':'ready'))return false;
  const rows=home.students.filter(s=>s?.apprenticeship===true);
  return rows.length<=4&&new Set(rows.map(s=>s.account)).size===rows.length&&new Set(rows.map(s=>s.seat)).size===rows.length&&
    rows.every(s=>{
     const info=s.coach,r=info?.receipt;
     if(!account(s.account)||s.account===who||typeof s.name!=='string'||!s.name.trim()||!seat(s.seat)||
       !num(s.level)||s.level<1||s.level>31||!fields(info,'ticket receipt'))return false;
     // A pupil may have left and returned. The original seat and the deadline before a later urge are preserved.
     if(r!==null)return info.ticket===null&&validReceipt(r,who)&&r.target===s.account&&r.trainingId===v.trainingId&&
       r.courseId===v.courseId&&r.endsAt>=v.endsAt;
     return v.state==='ready'?hex(info.ticket):info.ticket===null;
    });
 }
 const stamp=(n,exact=false)=>new Date(n+28800000).toISOString().slice(0,exact?23:19).replace('T',' ').replaceAll('-','/');
 const duration=ms=>{
  const sec=Math.ceil(Math.max(0,ms)/1000);
  return [Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(n=>String(n).padStart(2,'0')).join(':');
 };
 const el=(tag,cls,text)=>{
  const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;
 };
 const errors={
  FORM:'这张带徒单资料不全。',ROOM:'请在本人道场连好站台。',IDLE:'请先在太极鼓开始自己的训练。',
  ENDED:'已到收功时间，不能继续带徒。',BUSY:'请先结束当前战斗。',PUPIL:'师徒关系已变，请重读师门。',
  STALE:'本次到场、收功时间或师徒关系有变化，请重读后重新示范。',USED:'这位徒弟本场已经练过了，请在名单看回执。',
  CONFLICT:'原单资料不同，请核对带徒记录。',DATA:'带徒记录需要重新核对。',PAUSE:'道场正在更新，请稍后再试。'
 };
 root.BoxDojoCoach=function({host,api,here,nonce,floor,listen,refresh}){
  const book=document.getElementById('coachBook');
  if(!book)return;
  const profile=()=>api.getProfile();
  let actor,server,scope,order=null,issued=null,flight=null,walletFlight=null,state=null,clock=0,since=0,counter=null;
  let seq=0,label,paper,bar,note,previous,screen,dirty=false;
  const visible=()=>!!book.open;
  const time=()=>clock+Math.max(0,performance.now()-since);
  const key=()=>'kunta-coach:'+actor;
  function waiting(){
   if(!here())return false;
   actor=profile().account;server=profile().server;
   if(!record(order,actor)){
    order=issued=null;
    try{
     const q=JSON.parse(root.sessionStorage.getItem(key()));
     if(fields(q,pendingFields)&&record(q,actor))order=q;
    }catch{}
   }
   return !!order;
  }
  function save(q){
   order=q;if(!q)issued=null;
   try{
    if(q)root.sessionStorage.setItem(key(),JSON.stringify(q));
    else root.sessionStorage.removeItem(key());
   }catch{}
  }
  function room(){
   const p=profile(),net=host.BoxOnline,r=net?.room;
   return here()&&actor===p?.account&&server===p.server&&(!p.visitOwner||p.visitOwner===actor)&&p.visitTeamId==null&&
    net?.ready&&r?.scene==='meditationRoom'&&r.server===server&&(!r.owner||r.owner===actor)&&r.teamId==null?
    (net.sceneEpoch||'ready'):null;
  }
  function interrupt(){flight?.abort();flight=null;}
  function dispose(){
   interrupt();walletFlight?.abort();walletFlight=null;seq++;state=counter=previous=null;screen='';
   if(visible())book.close();
   book.replaceChildren();
  }
  function exit(){
   const reread=dirty||!!order;dispose();dirty=false;
   if(reread&&here())refresh();
  }
  function back(){if(visible())(previous||exit)();}
  function button(parent,text,act,cls=''){
   const b=el('button',cls,text),n=seq;b.type='button';
   b.addEventListener('click',()=>{
    if(visible()&&n===seq&&book.contains(b)&&!b.disabled&&here())act();
   });
   parent.append(b);return b;
  }
  function page(mode,title,cancel){
   seq++;screen=mode;previous=cancel;counter=null;
   const header=el('div','coach-head'),h=el('h2','',title);h.id='coachTitle';
   label=el('span','coach-sub','太极鼓 · 师徒同练');
   header.append(h,label);button(header,'回训练册',exit,'blue');
   paper=el('div','coach-paper '+mode);
   note=el('p','coach-note');note.setAttribute('role','status');
   bar=el('div','coach-actions');
   book.replaceChildren(header,paper,note,bar);h.tabIndex=-1;h.focus?.({preventScroll:true});
  }
  function hero(column,title,courseId=1){
   const card=el('aside','coach-art'),img=el('img');
   img.src='assets/dojo-'+courseId+'.svg';img.alt='';img.draggable=false;
   card.append(el('strong','',title),img);column.append(card);
   return card;
  }
  function rules(container){
   container.append(el('strong','','本机练法'),el('p','','师父训练中，每位正式徒弟每场可练一次。徒弟可离线，得 1 人气。'),
    el('p','',rewards));
  }
  function status(message,missing=false){
   page('problem',order?'核对带徒原单':'训练徒弟');
   paper.append(el('strong','',message));
   if(order){
    paper.append(el('p','','第 '+order.server+' 站 · '+names[order.courseId]+' · 徒弟 '+order.target),
     el('p','','只查这笔原单，不会重新提交。'));
    button(bar,'核对原单',check);
    if(missing)button(bar,'重读名单',()=>{save(null);load();},'blue');
    note.textContent=missing?'若原请求迟到，以最新记录为准。重读后若仍未带过，可再自行示范。':'重回本人道场，在其他站台也可以查。';
   }else{
    button(bar,'重读师门',load);
    note.textContent='只有本人在自家道场时才能带徒。';
   }
  }
  function stale(why){
   if(!visible()||!state||!['roster','practice','confirm'].includes(screen))return;
   state=null;dirty=true;status(why);
  }
  function tick(){
   if(!visible()||!state||!['roster','practice','confirm'].includes(screen))return;
   if(room()!==scope)return stale('站台连接有变化，请重新核对。');
   if(state.revision<floor())return stale('训练资料已更新，请重读师门。');
   if(state.info.state!=='ready')return;
   const remaining=state.info.endsAt-time();
   if(remaining<=0)return stale(errors.ENDED);
   if(counter)counter.textContent='余 '+duration(remaining);
  }
  function live(){
   tick();
   return !!state&&state.info.state==='ready'&&!flight&&!order;
  }
  function timing(){
   const v=state.info;
   label.textContent=names[v.courseId]+'　';
   counter=el('b','','余 '+duration(v.endsAt-time()));label.append(counter);
  }
  function roster(){
   const {info:v,pupils}=state;
   page('roster','训练徒弟');
   const ready=v.state==='ready';
   if(ready)timing();
   const side=hero(paper,v.courseId?names[v.courseId]:'先练自己',v.courseId||1);
   side.append(el('small','',v.endsAt?'北京收功时间\n'+stamp(v.endsAt):'在训练册点「训练」\n开始自己的新版训练'));
   const area=el('div','coach-area'),head=el('div','coach-strip');
   head.append(el('strong','','正式徒弟　'+pupils.length+' / 4'),el('span','','只在本人的训练中示范'));
   const grid=el('div','coach-grid');area.append(head,grid);paper.append(area);
   if(!pupils.length)grid.append(el('p','coach-empty','师门还没有正式徒弟。点「我的师门」去收徒，今日留名不计入。'));
   pupils.forEach(p=>{
    const r=p.coach.receipt;
    const b=button(grid,'',()=>{
     if(r)bill(r,'本场带徒回执');
     else if(live())practice(p);
    },r?'blue served':'');
    b.disabled=!ready&&!r;
    b.setAttribute('aria-label',(r?'看回执 ':'示范给 ')+p.name+' '+p.account);
    b.append(el('b','',p.name),el('small','','Lv'+p.level+' · '+p.account),
     el('span','',r?'已带 · 回执':ready?'选定 ›':'待训练'));
   });
   const booknote=el('div','coach-rules');rules(booknote);area.append(booknote);
   note.textContent=({idle:v.trainingId?'训练尚未开始，请核对本机时间。':'请在太极鼓开始训练。旧版打坐不计入。',ended:'本场已结束，请先回训练册领取自己的奖励。',
    busy:'请结束当前战斗再带徒。',ready:pupils.length?'点一位徒弟示范一节。训练徒弟不消耗精力，与访客督促分开。':'请先去师门收徒。'})[v.state];
   button(bar,'重读师门',load,'blue');
   if(host.BoxGame?.openYinweiFrame)button(bar,'我的师门',()=>{
    host.BoxGame.openYinweiFrame('canvas/yinwei/sparring.html?school=1','我的师门','meditationRoom');
   });
   if(v.last)button(bar,'上次回执',()=>bill(v.last,'上次带徒回执'),'blue');
   tick();
  }
  function practice(p){
   if(!live())return;
   page('practice','示范一节',roster);timing();
   const c=state.info.courseId,sequence=moves[c];
   const side=hero(paper,names[c],c),caption=el('small');
   side.append(caption);
   const area=el('div','coach-area');
   const strip=el('div','coach-strip');
   strip.append(el('strong','','徒弟　'+p.name),el('span','','Lv'+p.level+' · '+p.account));
   const route=el('div','coach-route'),buttons=el('div','coach-pads');
   const marks=sequence.map((text,i)=>{
    const mark=el('span','',i+1+'　'+text);route.append(mark);return mark;
   });
   area.append(strip,el('h3','','本机示范 · 按顺序做三招'),route,buttons);
   paper.append(area);
   let n=0;
   const pads=[];
   for(const pos of [2,0,1]){
    const b=button(buttons,sequence[pos],()=>{
     if(!live()||n>=3)return;
     if(pos!==n){note.textContent='下一招是「'+sequence[n]+'」，再试试。';return;}
     n++;update();
    });
    pads.push(b);
   }
   button(bar,'改选徒弟',roster,'blue');
   button(bar,'重做示范',()=>practice(p),'blue');
   const next=button(bar,'核对本节',()=>{if(n===3&&live())confirm(p);});
   function update(){
    caption.textContent=n?'第 '+n+' 招 · '+sequence[n-1]:'准备起势';
    marks.forEach((m,i)=>m.className=i<n?'demonstrated':i===n?'up-next':'');
    next.disabled=n<3;
    for(const b of pads)b.disabled=n===3;
    note.textContent=n===3?'三招完成。点「核对本节」再决定是否确认。':'请点「'+sequence[n]+'」。没有额外倒计时，师父须在收功前确认。';
    if(n===3)next.focus?.({preventScroll:true});
   }
   update();
  }
  function confirm(p){
   if(!live())return;
   page('confirm','确认训练徒弟',()=>practice(p));timing();
   const v=state.info,side=hero(paper,names[v.courseId],v.courseId),area=el('div','coach-area');
   side.append(el('small','','北京收功时间\n'+stamp(v.endsAt)));
   const target=el('h3','','为 '+p.name+'（'+p.account+'）示范一节？');
   area.append(target,el('strong','coach-finish',moves[v.courseId].join('　→　')));
   const info=el('div','coach-rules');rules(info);area.append(info);paper.append(area);
   note.textContent='本场这位徒弟只能带一次。确认不扣精力，收功时间不变。';
   button(bar,'确认带徒',()=>commit(p));
   button(bar,'重新示范',()=>practice(p),'blue');
   button(bar,'取消',roster,'blue').focus?.({preventScroll:true});
  }
  function bill(r,title){
   page('receipt',title,load);state=null;
   label.textContent=names[r.courseId]+'　·　第 '+r.server+' 站';
   const {kind,amount}=r.reward;
   const text={xp:'隐卫经验 +'+amount+(amount<3?'（等级上限）':''),none:'本节没有额外所得',coins:'盒币 +10',bands:'橡皮筋 +1'};
   function earned(icon,by,what){
    const item=el('div','coach-gain'),art=el('img');
    art.src=icon;art.alt='';
    item.append(art,el('b','',by),el('strong','',what));paper.append(item);
   }
   earned('assets/dojo-flame.svg','徒弟　'+r.target,'人气 +1');
   earned(({coins:'/legacy/UI/spirit-learning/coins-v1.png',bands:'assets/dojo-bands.svg',
    xp:'assets/reward-exp-v2.png',none:'assets/dojo-'+r.courseId+'.svg'})[kind],'师父　我',text[kind]);
   paper.append(el('p','coach-date','北京时间　'+stamp(r.at,true)+'　·　当时收功时间 '+stamp(r.endsAt,true)));
   note.textContent='此单只记录当时的结果。收功时间若有变化，以训练册为准。';
   button(bar,'重读师门',load);
  }
  function validProfile(p){
   return p?.account===actor&&p.server===server&&p.scene==='meditationRoom'&&num(p.coins)&&num(p.revision)&&
     p.revision>=(profile().revision??0);
  }
  function validPost(data,body){
   if(!fields(data,'coach replayed serverTime profile')||!date(data.serverTime)||typeof data.replayed!=='boolean')return false;
   const r=data.coach,checking=body.mode==='check';
   if(r===null)return checking&&!data.replayed&&!('profile' in data);
   if(!validReceipt(r,actor)||!Object.keys(order).every(key=>order[key]===r[key])||
     issued&&(r.seat!==issued.seat||r.ticket!==issued.ticket)||
     (checking?!data.replayed:!Object.keys(body).every(key=>body[key]===r[key])))return false;
   if(data.replayed||r.reward.kind!=='coins')return !('profile' in data);
   const p=data.profile,prev=profile();
   return data.serverTime>=r.at&&validProfile(p)&&p.coins>=10&&p.coins<=1e9&&
    (p.revision!==prev.revision+1||p.coins===prev.coins+10)&&(p.revision!==prev.revision||p.coins===prev.coins);
  }
  function loading(title){
   page('problem',title);
   paper.append(el('strong','','请稍候…'));
   if(order)note.textContent='如需先离开，可从训练册回来核对原单。';
   return flight=new AbortController();
  }
  function active(op){
   if(flight!==op||!visible())return false;
   flight=null;
   if(!here()){dispose();return false;}
   if(room()!==scope){status('场景连接已变化，请重新核对。');return false;}
   return true;
  }
  async function load(){
   if(flight||!visible())return;
   if(waiting())return status('上一节还没核对。');
   state=null;scope=room();
   if(!scope)return status(errors.ROOM);
   const op=loading('读取师门');
   let data;
   try{
    data=await api.request('/api/kunta/sparring?target='+actor,{adoptProfile:false,signal:op.signal});
   }catch{if(active(op))status('暂时读不到师门，请等连接恢复。');return;}
   if(!active(op))return;
   if(!data?.visit?.venue?.coach)return status('请确认本人在自己的道场。带徒需使用新版训练册。');
   if(!validSnapshot(data,actor)||data.kunta.revision<floor())return status('名单或训练记录不符，请重新核对。');
   const v=data.visit.venue;
   clock=data.serverTime;since=performance.now();
   state={revision:data.kunta.revision,info:v.coach,pupils:v.students.filter(s=>s?.apprenticeship===true)};
   if(data.kunta.revision>floor())dirty=true;
   roster();
  }
  async function wallet(){
   walletFlight?.abort();
   const op=walletFlight=new AbortController();
   let data;
   try{data=await api.request('/api/session',{adoptProfile:false,signal:op.signal});}catch{}
   if(walletFlight!==op)return;
   walletFlight=null;
   if(screen!=='receipt'||!visible()||!here())return;
   if(validProfile(data?.profile))api.adopt(data.profile);
   else note.textContent='原单已确认。当前余额未刷新，请恢复连接后再查看。';
  }
  function check(){
   if(flight||!order)return;
   scope=room();
   if(!scope)return status(errors.ROOM);
   post({action:'coachPupil',mode:'check',requestId:order.requestId});
  }
  function commit(p){
   if(!live()||!state.pupils.includes(p)||!hex(p.coach.ticket)||p.coach.receipt)return;
   const {trainingId,courseId,endsAt}=state.info;
   let requestId;
   try{requestId=nonce();}catch{}
   const q={owner:actor,target:p.account,server,requestId,trainingId,courseId,endsAt};
   if(!record(q,actor))return status('未能创建本次编号，请稍后再试。');
   save(q);issued={ticket:p.coach.ticket,seat:p.seat};
   post({action:'coachPupil',owner:actor,target:p.account,server,trainingId,seat:p.seat,ticket:p.coach.ticket,requestId,confirmed:true});
  }
  async function post(body){
   const checking=body.mode==='check';
   const op=loading(checking?'核对原单':'确认带徒');
   dirty=true;state=null;
   let data;
   try{
    data=await api.request('/api/kunta/action',{method:'POST',body,adoptProfile:false,signal:op.signal});
   }catch(e){
    if(!active(op))return;
    const code=e.code?.startsWith('KUNTA_COACH_')?e.code.slice('KUNTA_COACH_'.length):'';
    if(!checking&&(e.status===400||e.status===409)&&Object.hasOwn(errors,code))save(null);
    status(errors[code]||'未拿到原单，请等连接恢复再核对。');return;
   }
   if(!active(op))return;
   if(!validPost(data,body))return status('回执不符，请重新核对原单。');
   if(!data.coach)return status('暂未查到原单。此次核对没有提交训练。',true);
   save(null);
   if(data.profile)api.adopt(data.profile);
   if(!visible()||!here())return;
   bill(data.coach,data.replayed?'原单已核对':'带徒完成');
   if(data.replayed&&data.coach.reward.kind==='coins')void wallet();
  }
  function open(){
   if(!here()||visible())return;
   book.showModal();
   if(waiting())status('上一节还没核对。');
   else load();
  }
  listen(book,'cancel',e=>{e.preventDefault();back();});
  listen(host,'box:kunta-updated',e=>{
   const u=e.detail;
   if(u?.account===actor&&state&&u.revision>state.revision)stale('训练资料已变，请重读师门。');
  });
  listen(host,'box:dojo-changed',e=>{
   if(e.detail?.account===actor)stale('师门有变化，请重读师门。');
  });
  listen(host,'box:social',e=>{if(e.detail?.type==='social-changed')stale('好友资料已变，请重新核对师门。');});
  listen(document,'visibilitychange',()=>{if(!document.hidden)tick();});
  return {open,dispose,tick,waiting,visible,back};
 };
})(window);
