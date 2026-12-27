// The contest reads a private settlement and plays its recorded rounds.
// The local dojo painter supplies team uniforms, never a rival's identity.
(function(root){
 'use strict';
 const host=root.parent||root,api=host.BoxAPI||root.BoxAPI,board=root.BoxBattleBoard;
 const app=document.getElementById('dragon-app'),url='/api/dragon-contest';
 const names={green:'青龙',fire:'火龙'},other=t=>t==='green'?'fire':'green';
 const slot={head:'龙头',tail:'龙尾'},moves={punch:'出拳',kick:'踢腿',spin:'旋身',wheel:'风火轮'};
 const dayMs=86400000,hour=3600000,offset=8*hour;
 const natural=n=>Number.isSafeInteger(n)&&n>=0,positive=n=>natural(n)&&n>0;
 const isTeam=t=>t==='green'||t==='fire',entrance=s=>s==='1'||s==='4';
 const id=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-4[a-f0-9]{3})-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s);
 const date=at=>new Date(at+offset).toISOString().slice(0,10);
 const time=at=>new Date(at+offset).toISOString().slice(11,16);
 const midnight=s=>Date.parse(s+'T00:00:00+08:00');
 const validDay=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&positive(midnight(s))&&date(midnight(s))===s;
 function phase(day,at){
  const elapsed=at-midnight(day);
  return elapsed>=dayMs?'past':elapsed>=18*hour?'night':elapsed>=6*hour?'day':'closed';
 }
 function stats(s,key=false){
  const fields=['level','stamina','strength','agility'];
  return !!s&&fields.every(k=>positive(s[k]))&&Object.keys(s).every(k=>fields.includes(k)||key&&k==='id');
 }
 function strike(s,hp){
  return s&&Object.hasOwn(moves,s.move)&&positive(s.damage)&&s.damage<=hp&&
   typeof s.blocked==='boolean'&&typeof s.critical==='boolean'&&!(s.blocked&&s.critical);
 }
 function fight(f){
  if(!stats(f?.me)||!stats(f.enemy)||!Array.isArray(f.rounds)||!f.rounds.length)return false;
  let me=f.me.stamina,enemy=f.enemy.stamina;
  for(const turn of f.rounds){
   if(!me||!enemy||!strike(turn?.attack,enemy))return false;
   enemy-=turn.attack.damage;
   if(enemy?!strike(turn.reply,me):turn.reply!==null)return false;
   me-=turn.reply?.damage??0;
   if(me!==turn.playerHp||enemy!==turn.enemyHp)return false;
  }
  return (!me||!enemy)&&f.outcome===(enemy?'lost':'won');
 }

 function receipt(r){
  if(!validDay(r?.day)||!positive(r.at)||r.at<midnight(r.day)||r.at>=midnight(r.day)+dayMs||
     !entrance(r.scene)||!positive(r.server)||!natural(r.version)||!isTeam(r.team)||!id(r.requestId))return false;
  const daytime=phase(r.day,r.at)==='day';
  if(r.action==='join')return daytime&&!r.version&&r.target===null&&r.battle===null&&r.tickets===0&&r.morale===0;
  if(!r.version||!fight(r.battle))return false;
  const gain=Number(r.battle.outcome==='won');
  if(r.action==='challenge')return daytime&&id(r.target)&&r.tickets===0&&r.morale===gain;
  return r.action==='dragon'&&phase(r.day,r.at)==='night'&&Object.hasOwn(slot,r.target)&&r.morale===0&&r.tickets===gain;
 }
 function validView(v,who,day){
  if(!v||v.account!==who.account||v.server!==who.server||v.scene!==who.scene||!positive(v.now)||v.now>8e15||
   !validDay(v.current)||v.current!==date(v.now)||!validDay(v.day)||v.day!==(day??v.current)||v.day>v.current||
   v.phase!==phase(v.day,v.now)||typeof v.ticket!=='string'||!/^[a-f0-9]{64}$/.test(v.ticket)||
   !Array.isArray(v.history)||v.history.length>30||!v.history.every((d,i)=>validDay(d)&&d<(i?v.history[i-1]:v.current))||
   typeof v.enrolled!=='boolean'||typeof v.busy!=='boolean'||(v.enrolled?!stats(v.me):v.me!==null)||
   !natural(v.version)||!natural(v.tickets)||!natural(v.morale)||!natural(v.earned)||
   !Array.isArray(v.rivals)||v.rivals.length>6||!Array.isArray(v.targets)||v.targets.length>2||
   !Array.isArray(v.battles)||v.battles.length>12||!v.teams)return false;
  const {green,fire}=v.teams;
  for(const t of [green,fire])if(!natural(t?.members)||!natural(t.morale))return false;
  const late=v.phase==='night'||v.phase==='past';
  const winner=late&&green.morale!==fire.morale?green.morale>fire.morale?'green':'fire':null;
  if(v.winner!==winner)return false;
  if(v.team===null)return v.phase!=='past'&&v.joinedAt===null&&!v.version&&!v.morale&&!v.earned&&
   !v.battles.length&&!v.rivals.length&&!v.targets.length;
  if(!isTeam(v.team)||!v.teams[v.team].members||v.teams[v.team].morale<v.morale||
     !positive(v.joinedAt)||v.joinedAt>v.now||phase(v.day,v.joinedAt)!=='day'||v.version!==v.battles.length+1)return false;
  const wins=new Set(),met=new Set(),used=new Set();
  let morale=0,night=0;
  for(const [i,r] of v.battles.entries()){
   if(!receipt(r)||r.action==='join'||r.day!==v.day||r.version!==i+1||r.team!==v.team||
      r.at<v.joinedAt||r.at>v.now||used.has(r.requestId))return false;
   used.add(r.requestId);
   if(r.action==='challenge'){
    if(met.has(r.target)||night)return false;
    met.add(r.target);morale+=r.morale;
   }else{
    if(r.target==='head'&&winner!==v.team||wins.has(r.target))return false;
    night++;if(r.tickets)wins.add(r.target);
   }
  }
  if(wins.size!==v.earned||morale!==v.morale||met.size>6||night>6)return false;
  if(v.rivals.length&&(v.phase!=='day'||met.size>=6)||v.targets.length&&(v.phase!=='night'||night>=6))return false;
  for(const rival of v.rivals){
   if(!stats(rival,true)||!id(rival.id)||met.has(rival.id))return false;
   met.add(rival.id);
  }
  for(const target of v.targets){
   if(!stats(target,true)||!Object.hasOwn(slot,target.id)||target.id==='head'&&winner!==v.team||wins.has(target.id))return false;
   wins.add(target.id);
  }
  return true;
 }

 const equal=(x,y)=>x===y||!!x&&!!y&&typeof x==='object'&&typeof y==='object'&&
  Array.isArray(x)===Array.isArray(y)&&Object.keys(x).length===Object.keys(y).length&&
  Object.keys(x).every(k=>Object.hasOwn(y,k)&&equal(x[k],y[k]));
 function confirmed(data,body){
  const {receipt:r,replayed,dragonContest:v}=data;
  if(typeof replayed!=='boolean'||!receipt(r)||r.at>v.now||
     ['action','version','target','requestId','day','scene','server'].some(k=>r[k]!==body[k]))return false;
  if(v.day!==body.day)return replayed&&v.day>body.day;
  if(r.team!==v.team||(replayed?v.version<=body.version:v.version!==body.version+1))return false;
  return r.action==='join'?v.joinedAt===r.at:equal(r,v.battles[r.version-1]);
 }
 function nonce(){
  if(root.crypto?.randomUUID)return root.crypto.randomUUID();
  const bytes=new Uint8Array(16);
  root.crypto.getRandomValues(bytes);
  bytes[6]=bytes[6]&15|64;bytes[8]=bytes[8]&63|128;
  return Array.from(bytes,(n,i)=>([4,6,8,10].includes(i)?'-':'')+n.toString(16).padStart(2,'0')).join('');
 }
 const errors={
  FIELDS:'操作资料不完整，请重读赛况。',SCENE:'请从中央车站或巴拉布城东重新进入盛典。',
  PRESENCE:'站台还未连好，请等场景就绪后再试。',HISTORY:'没有查到这天的参赛记录。',
  CONFLICT:'回单无法核对，请先重读战报。',STALE:'时段、阵容或装备有变化，请刷新后再确认。',
  ENROLL:'请先到密道找铁甲守卫，登记成为隐卫。',BUSY:'昆塔正在忙，结束当前活动再来。',
  PHASE:'时段已变，请重读今日赛况。',JOINED:'已经加入今天的比赛，请更新队伍信息。',
  JOIN:'白天先报名，晚间才能挑战神龙。',LIMIT:'这个时段的次数已用完。',
  TARGET:'对手或部位已变化，刷新看看。',PAUSE:'正在更新，请稍后核对原单。'
 };

 let child=null,who,v=null,serial=0,reading=false,closed=false,screen='welcome',pending=null;
 let shiftTimer=0,arrival=0,boundary=0,report=null,stage=null,filmTimer=0,playing=false;
 const clean=[];
 const listen=(target,event,fn)=>{
  target.addEventListener(event,fn);clean.push(()=>target.removeEventListener(event,fn));
 };
 const here=()=>{
  if(closed||!who)return false;
  const p=api.getProfile();
  return p?.account===who.account&&p.server===who.server&&p.scene===who.scene&&
   (!host.BoxScenes?.current||host.BoxScenes.current===who.scene);
 };
 const ready=()=>here()&&(!host.BoxOnline||host.BoxOnline.ready&&
  host.BoxOnline.room?.scene===who.scene&&host.BoxOnline.room.server===who.server);
 const el=(tag,text='',cls='')=>{
  const e=document.createElement(tag);
  if(cls)e.className=cls;
  if(text!=='')e.textContent=String(text);
  return e;
 };
 const text=(str,cls='')=>el('p',str,cls);
 const group=(cls,...children)=>{const e=el('div','',cls);e.append(...children);return e;};
 function image(path,alt='',cls=''){
  const e=el('img','',cls);e.src=path;e.alt=alt;e.draggable=false;return e;
 }
 function button(label,act,cls='',disabled=false){
  const b=el('button',label,'dcBtn '+cls);b.type='button';b.disabled=disabled;
  b.addEventListener('click',()=>{
   if(!reading&&!b.disabled&&here()&&app.contains(b))act();
  });
  return b;
 }
 function finishFilm(){
  playing=false;root.clearTimeout(filmTimer);
  stage?.motion?.destroy?.();stage=null;
 }
 function close(){
  if(closed)return;
  closed=true;serial++;child?.close();child=null;finishFilm();root.clearTimeout(shiftTimer);
  clean.splice(0).forEach(fn=>fn());v=pending=report=null;app.replaceChildren();
 }
 function exit(){
  close();
  if(host!==root)host.postMessage({type:'box-world-close-game'},root.location.origin);
 }

 function schedule(){
  root.clearTimeout(shiftTimer);arrival=root.performance.now();
  boundary=v.phase==='past'?0:midnight(v.day)+({closed:6,day:18,night:24})[v.phase]*hour;
  if(boundary)shiftTimer=root.setTimeout(changePhase,Math.max(1,boundary-v.now+50));
 }
 function changed(){
  return !!v&&boundary&&v.now+Math.max(0,root.performance.now()-arrival)>=boundary;
 }
 function changePhase(){
  if(!here()||reading||pending||!v||['movie','result','log','issue','summon'].includes(screen))return;
  read(screen==='welcome'?'welcome':'match',null,'已按北京时间更新赛况。');
 }
 function issue(error){
  const uncertain=pending&&(!error?.status||error.status>=500);
  if(!uncertain)pending=null;
  screen='issue';app.dataset.view=screen;
  const code=error?.code?.replace(/^DRAGON_CONTEST_/,'');
  const msg=code==='AUTH_REQUIRED'?'登录已过期，请重新登录。':errors[code]||
   (uncertain?'没有收到完整的回单。可以核对原单，也可以只读最新战报。':'暂时没读到完整赛况，请稍后再试。');
  const choices=group('dcActions',button('返回场景',exit),
   button('查看今日赛况',()=>{pending=null;read('match');}));
  if(uncertain)choices.append(button('核对原单',()=>perform(pending),'dcMain'));
  const box=group('dcDialog',el('h2',uncertain?'核对参赛记录':'稍等一下'),text(msg),choices);
  box.setAttribute('role','alert');app.replaceChildren(box);
 }
 function read(to='match',day=null,msg=''){return perform(null,to,day,msg);}
 async function perform(body,to,day,msg){
  if(!here()||reading)return;
  finishFilm();root.clearTimeout(shiftTimer);
  if(!ready())return issue({code:'PRESENCE'});
  reading=true;const token=++serial;
  app.dataset.view='waiting';
  const wait=group('dcDialog',el('h2',body?'正在核对参赛记录…':'正在查看赛况…'));
  wait.setAttribute('role','status');app.replaceChildren(wait);
  try{
   const path=body?url+'/action':day?url+'?day='+day:url;
   const data=await api.request(path,{adoptProfile:false,...(body&&{method:'POST',body})});
   if(!here()||token!==serial)return;
   const next=data?.dragonContest;
   if(!ready()||!validView(next,who,day)||(body?!confirmed(data,body):data.receipt!==undefined||data.replayed!==undefined))throw Error();
   reading=false;pending=null;v=next;schedule();
   if(!body)return draw(to,msg);
   const r=data.receipt,again=data.replayed;
   if(r.action==='join'){
    const label=r.day!==v.day?r.day+' 曾加入'+names[r.team]+'队，今天的报名另计。':
     (again?'已核对原单，':'报名成功，')+'加入'+names[r.team]+'队！';
    return draw('match',label);
   }
   report=r;
   if(again||document.hidden||root.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    return draw('result',again?'已核对原战报，不重复累计。':'');
   replay();
  }catch(error){
   if(here()&&token===serial){reading=false;issue(error);}
  }
 }
 function send(action,target){
  if(pending||!ready())return issue({code:'PRESENCE'});
  if(changed())return changePhase();
  let requestId;
  try{requestId=nonce();}catch{}
  if(!id(requestId))return issue({code:'FIELDS'});
  pending={action,target,requestId,day:v.day,server:who.server,scene:who.scene,version:v.version,ticket:v.ticket};
  perform(pending);
 }

 // Uniforms are local illustrations. No appearance, equipment rendering
 // or contact details are fetched from another account.
 function uniform(team){
  const green=team==='green';
  return {hair:green?16:21,brow:1,eye:1,mouth:0,blush:1,deco:0,hairColor:green?'#08755f':'#a2342e',
   skinColor:'#ffce93',blushColor:'#ff8a7d',boxColor:green?'#17b08a':'#ed5b39'};
 }
 function portrait(team){
  const c=el('canvas','','dcAvatar');c.width=165;c.height=205;c.setAttribute('aria-hidden','true');
  root.BoxKuntaAppearance?.draw(c,uniform(team));return c;
 }
 const dragon=()=>image('assets/dragon-guardian.svg?v=video-668','','dcGuardian');
 const phaseLabel=()=>({closed:'等候开场',day:'争士气',night:'挑战神龙',past:'往日战况'})[v.phase];
 const label=t=>names[t]+'队';
 const count=action=>v.battles.filter(r=>r.action===action).length;
 const credit=r=>r.morale?'本队士气 +1':r.tickets?'舞龙券 +1':r.action==='challenge'?'本场士气未变':'本场未得券';
 const foe=r=>r.action==='challenge'?label(other(r.team))+'隐卫':'神龙 · '+slot[r.target];
 const line=f=>'Lv '+f.level+'　体力 '+f.stamina+'　力量 '+f.strength+'　敏捷 '+f.agility;
 const tabs={match:'大赛现场',teams:'双方战况',records:'我的战报',rules:'比赛规则'};
 function summary(t){
  const team=v.teams[t];
  const tag=el('b',label(t)+(v.team===t?' · 我方':''),'dcTeam');
  return group('dcFlag '+t,tag,text(team.members+' 人'),el('strong',team.morale+' 士气'));
 }
 async function summon(kind='summon'){
  if(!here()||reading||child)return;
  finishFilm();root.clearTimeout(shiftTimer);
  const n=++serial;screen='summon';reading=true;app.dataset.view=screen;
  const waiting=group('dcDialog',el('h2','正在打开龙之召唤…'));
  app.replaceChildren(waiting);
  const active=()=>here()&&serial===n&&screen==='summon';
  const back=to=>{
   if(!active())return;
   child?.close();child=null;
   if(to==='card'||to==='summon')return summon(to);
   read(to);
  };
  try{
   const mod=kind==='card'?await import('./dragon-card.js?v=video-669'):await import('./dragon-summon.js?v=video-669');
   if(!active())return;
   if(mod.batch!==669||typeof mod.create!=='function')throw Error();
   child=mod.create({app,root,host,api,who,active,ready,el,text,group,image,button,nonce,id,date,time,
    isTeam,validDay,positive,natural,equal,entrance,back,guard,exit});
   reading=false;child.open();
  }catch{
   if(!active())return;
   reading=false;child?.close();child=null;
   app.replaceChildren(group('dcDialog',text('召唤页暂时没有载入。'),group('dcActions',
    button('回到盛典',()=>back('welcome')),button('重新载入',()=>summon(kind),'dcMain'))));
  }
 }
 function landing(){
  const title=el('h1','龙之盛典'),banner=group('dcBanner',text('国庆庆典 · 本机每日重温','dcKicker'),title,
   text('白天争士气，夜晚挑战神龙。','dcLead'),
   group('dcPair',summary('green'),summary('fire')),
   group('dcEntry',group('dcActions',button('舞龙大赛',()=>draw('match'),'dcMain dcJoin'),button('龙之召唤',summon,'dcJoin')),
    text('挑战神龙或三地野怪，收集舞龙券。'),
    text(v.day+'　'+time(v.now)+' · '+phaseLabel()+'　北京时间')));
  const cover=group('dcCover',dragon(),banner,button('返回场景',exit,'dcQuit'));
  app.replaceChildren(cover);
 }
 function dates(){
  const pick=el('select','','dcDates');pick.setAttribute('aria-label','查看参赛日期');
  const days=[...new Set([v.current,...v.history,v.day])];
  for(const day of days){
   const opt=el('option',(day===v.current?'今天 · ':'')+day);
   opt.value=day;opt.selected=day===v.day;pick.append(opt);
  }
  pick.disabled=days.length<2;
  pick.addEventListener('change',()=>{
   if(!reading&&here()&&app.contains(pick)&&days.includes(pick.value)&&pick.value!==v.day)
    read('records',pick.value===v.current?null:pick.value);
  });
  return pick;
 }
 function nav(){
  const area=el('nav','','dcNav');area.setAttribute('aria-label','舞龙大赛');
  for(const [key,name] of Object.entries(tabs)){
   const item=button(name,()=>draw(key));
   item.setAttribute('aria-pressed',String(screen===key));area.append(item);
  }
  area.append(dates(),button('刷新',()=>read(tabs[screen]?screen:'match',v.phase==='past'?v.day:null)));
  return area;
 }
 function whoAmI(){
  if(v.phase==='past')return v.day+' 参赛 · '+label(v.team);
  if(!v.enrolled)return '尚未登记隐卫';
  if(!v.team)return '今日未报名';
  return label(v.team)+' · '+time(v.joinedAt)+' 加入';
 }
 function draw(to='match',msg='',detail){
  if(!here()||!v)return;
  if(!['result','log'].includes(to)&&changed())return read(to==='welcome'?'welcome':'match',null,'时段有变，已更新今日赛况。');
  finishFilm();screen=to;app.dataset.view=to;app.dataset.period=v.phase;
  if(to==='welcome')return landing();
  const title=el('h1','舞龙大赛'),head=el('header','','dcHead');
  head.append(button('回到盛典',()=>draw('welcome')),title,text(phaseLabel()+' · '+whoAmI()),button('返回场景',exit));
  const pane=el('section','','dcPane');pane.tabIndex=-1;pane.setAttribute('aria-label',tabs[to]||'参赛详情');
  const status=text(msg||'本机每日重温 · 北京时间 '+time(v.now)+' 更新　｜　舞龙券余量 '+v.tickets,'dcStatus');
  status.setAttribute('role','status');
  ({match,teams,records,rules,confirm,result,log})[to](pane,detail);
  app.replaceChildren(group('dcBook',head,nav(),pane,status));pane.focus?.({preventScroll:true});
 }

 function guard(){
  if(!ready())return issue({code:'PRESENCE'});
  if(host===root)return;
  host.postMessage({type:'box-world:journey-go',rule:'dragonContest',target:who,destination:'guard'},root.location.origin);
 }
 function before(box,title,description,...buttons){
  box.append(group('dcWelcome',dragon(),group('dcIntro',el('h2',title),text(description),
   text('06:00–18:00　报名、争士气','dcBand'),text('18:00–24:00　已报名者挑战神龙','dcBand'),
   group('dcActions',...buttons))));
 }
 function match(box){
  box.append(group('dcPair',summary('green'),summary('fire')));
  if(v.phase==='past')return before(box,v.day+' · 比赛已结束','往日不再报名，也不能重打。可以查看两队士气和逐击记录。',
   button('回看战报',()=>draw('records')),button('回到今天',()=>read(),'dcMain'));
  if(!v.enrolled)return before(box,'先成为隐卫','本机比赛使用昆塔属性。请到密道找铁甲守卫，再打开「我的昆塔」登记。',
   button('去找铁甲守卫',guard,'dcMain'));
  if(v.phase==='closed')return before(box,'今天 6 点开场','每天都要重新报名。今天的两支队伍仍在等候发令。',
   button('查看规则',()=>draw('rules')));
  if(!v.team){
   if(v.phase==='night')return before(box,'今天的报名已结束','晚间只开放给已报名的隐卫，明天早上 6 点再来。',
    button('查看战况',()=>draw('teams')));
   return before(box,'加入今天的舞龙队',v.busy?'昆塔正在忙，请先结束当前活动。':'报名后随机加入青龙队或火龙队。战胜敌队的隐卫，就能为自己和本队赢得士气。',
    button('我要加入',()=>draw('confirm','',{action:'join',target:null}),'dcMain',v.busy));
  }
  if(v.phase==='day')dayMatch(box);else nightMatch(box);
 }
 function challenge(a,target,enemy,title){
  if(v.busy)return;
  draw('confirm','',{action:a,target,enemy,title});
 }
 function dayMatch(box){
  const left=6-count('challenge'),opposing=other(v.team);
  box.append(group('dcLine',el('h2','挑战'+label(opposing)+'隐卫'),text('个人士气 '+v.morale+'　白天剩 '+left+' 局')));
  if(!v.rivals.length){
   box.append(group('dcEmpty',el('h3',left?'暂无可挑战的对手':'今天的白天场已打完'),
    text(left?'等其他隐卫加入敌队，稍后刷新。每位对手每天只挑战一次。':'18 点后再来，按两队士气挑战神龙。'),
    button(left?'刷新对手':'查看战报',()=>left?read():draw('records'),'dcMain')));
   return;
  }
  const cards=group('dcRivals');
  v.rivals.forEach((r,i)=>{
   const title='本页对手 '+(i+1);
   const info=group('dcInfo',el('b',title+' · Lv '+r.level),
    text('体力 '+r.stamina+' · 力量 '+r.strength+' · 敏捷 '+r.agility));
   const go=button('挑战',()=>challenge('challenge',r.id,r,title),'',v.busy);
   go.setAttribute('aria-label','挑战第 '+(i+1)+' 位对手');
   cards.append(group('dcRival '+opposing,portrait(opposing),info,go));
  });
  box.append(cards,text(v.busy?'昆塔正在忙，请先结束当前活动。':'匿名队服示意。按双方实装属性切磋，每胜一场，个人与本队士气各记 1。','dcTip'));
 }

 function status(){
  if(v.phase==='day')return '18 点结算两队士气';
  if(v.phase==='closed')return '今天 6 点开始报名';
  return v.winner?label(v.winner)+'赢得士气赛':'士气持平 · 两队只抢龙尾';
 }
 function nightMatch(box){
  const left=6-count('dragon');
  box.append(group('dcLine',el('h2',status()),text('今晚得券 '+v.earned+' 张　还可挑战 '+left+' 局')));
  const cards=group('dcNight');
  for(const key of ['head','tail']){
   const target=v.targets.find(t=>t.id===key),won=v.battles.some(r=>r.action==='dragon'&&r.target===key&&r.tickets);
   const title='抢'+slot[key];
   let reason=won?'已获胜，舞龙券 +1':key==='head'&&v.winner!==v.team?'士气胜方可抢':'今晚次数已用完';
   if(target)reason='体力 '+target.stamina+'　力量 '+target.strength+'　敏捷 '+target.agility;
   const info=group('dcInfo',el('h3',title),text(reason));
   if(target)info.append(button(title,()=>challenge('dragon',key,target,title),'dcMain',v.busy));
   else info.append(text(won?'该部位今天已完成':'暂不可挑战','dcLock'));
   cards.append(group('dcTarget',key==='head'?dragon():image('assets/dragon-tail.svg?v=video-667','','dcTail'),info));
  }
  box.append(cards,text(v.busy?'昆塔正在忙，请先结束当前活动。':'本机规则 · 每个部位首次获胜得 1 张舞龙券，未赢可重试，两处共用 6 局。','dcTip'));
 }
 function confirm(box,{action,target,enemy,title}){
  const join=action==='join',day=action==='challenge';
  const decision=join?'确认加入':day?'确认挑战':'确认'+title;
  const intro=join?'加入今天的舞龙大赛？':day?'挑战'+label(other(v.team))+' · '+title+'？':title+'？';
  const card=group('dcConfirm',el('h2',intro));
  if(join)card.append(text('本机按各站台的报名顺序成对分队。每对第一签随机抽一队，第二签进另一队。'),
   text('今天不能自行换队。白天为队里争士气，18 点后再来挑战神龙。明天重新报名。'));
  else{
   card.append(text('我方　'+line(v.me),'dcBand'),text('对方　'+line(enemy),'dcBand'),
    text('以双方当前属性自动交手。确认后计 1 局，本时段还剩 '+(6-count(action))+' 局。'),
    text(day?'同一对手每天只打一次，胜利得 1 士气。':'胜利得 1 张舞龙券，失利可在剩余次数内重试。'));
  }
  card.append(text('本机比赛不扣精力，不改变常规道场战绩。','dcTip'),group('dcActions',
   button('再想想',()=>draw('match')),button(decision,()=>send(action,target),'dcMain')));
  box.append(card);
 }
 function teams(box){
  const left=count('challenge'),night=count('dragon');
  box.append(group('dcLine',el('h2',status()),text(v.day+'　各站合计')),
   group('dcPair dcFlags',summary('green'),summary('fire')));
  const mine=group('dcMine',el('h3',whoAmI()),text('白天 '+left+' 局 · 胜 '+v.morale+' 局　个人士气 '+v.morale),
   text('夜间 '+night+' 局 · 胜 '+v.earned+' 局　当日获券 '+v.earned+' 张'));
  if(v.phase!=='past'&&v.me)mine.append(text('当前昆塔　'+line(v.me)));
  box.append(mine,group('dcActions',button('看我的战报',()=>draw('records')),button('去召唤',summon),
   button(v.phase==='past'?'回到今天':'返回赛场',()=>v.phase==='past'?read():draw('match'),'dcMain')));
 }

 function records(box){
  box.append(group('dcLine',el('h2',v.day+' · 我的战报'),text('可回看最近 30 个参赛日')));
  const rows=group('dcRecords');
  if(!v.battles.length)rows.append(text(v.team?'当日已加入'+label(v.team)+'，还没打过比赛。':'暂无战报。可切换日期，查看往日比赛。'));
  for(const r of [...v.battles].reverse()){
   const won=r.battle.outcome==='won';
   const go=button('详情',()=>{report=r;draw('result','回看当时的结果，不重复累计。');});
   go.setAttribute('aria-label','第 '+r.version+' 场详情');
   rows.append(group('dcRecord',el('b','第 '+r.version+' 场'),text(time(r.at)),text(foe(r)),
    el('strong',won?'获胜':'落败',won?'won':'lost'),text(credit(r)),go));
  }
  rows.setAttribute('aria-label','战报列表');rows.tabIndex=0;
  box.append(rows);
 }
 function rules(box){
  box.append(el('h2','国庆舞龙 · 每日重新报名'),
   text('每天重新报名，随机加入青龙队或火龙队。06:00–18:00 挑战敌队成员，胜利为本队赢得士气。18:00–24:00 挑战神龙。士气胜方可以抢龙头和龙尾，负方只抢龙尾。'),
   el('h3','本机重温规则'),
   text('全年按北京时间重温，仅在白天场报名。隐卫各站同赛，每两次报名中第一位随机入队，下一位进另一队。对手匿名，不要求同时在线。'),
   text('按双方昆塔实装属性自动切磋。白天每人可挑战 6 局，每位敌手限 1 局，胜得 1 士气。18 点定胜负，平局时两队只抢龙尾。'),
   text('夜晚共 6 局，两处各首次取胜得 1 张舞龙券，失利可重试。券累计保留。本场不消耗精力、不发常规经验或实物。'),
   text('旧报道提到抢头尾有机会得道具，具体奖表和概率未核实。本场只结算士气和券。','dcTip'));
 }
 function result(box){
  const r=report,won=r.battle.outcome==='won',old=r.day!==v.day;
  const data=group('dcOutcome '+(won?'won':'lost'),el('h2',won?'挑战获胜！':'这场落败'),
   text(r.day+'　'+time(r.at)+' · '+label(r.team)+'　对阵　'+foe(r)),
   el('strong',credit(r)),text('共 '+r.battle.rounds.length+' 回合'),
   text(old?'这场记在原参赛日。今日情况请回到赛场查看。':
    '当日个人士气 '+v.morale+'　当日获券 '+v.earned+' 张　舞龙券余量 '+v.tickets+' 张'));
  data.append(group('dcActions',button('逐击记录',()=>draw('log')),button('回放战斗',replay),...(r.tickets?[button('去召唤',summon)]:[]),
   button(v.phase==='past'?'返回战报':'再看赛况',()=>v.phase==='past'?draw('records'):read(),'dcMain')));
  box.append(data);
 }
 function log(box){
  const strikeText=(who,s)=>who+' '+moves[s.move]+(s.blocked?' · 格挡':s.critical?' · 暴击':'')+'　−'+s.damage;
  box.append(group('dcLine',el('h2',report.day+' · '+foe(report)),button('返回结果',()=>draw('result'))));
  const rows=group('dcRecords');
  rows.tabIndex=0;rows.setAttribute('aria-label','逐击记录');
  report.battle.rounds.forEach((r,i)=>{
   rows.append(group('dcHit',el('b','第 '+(i+1)+' 回合'),text(strikeText('我方',r.attack)),
    text(r.reply?strikeText('对方',r.reply):'对方倒下'),
    text('体力　我 '+r.playerHp+'　对方 '+r.enemyHp)));
  });
  box.append(rows);
 }

 function replay(){
  const r=report,b=r?.battle;
  if(!b||!here())return;
  finishFilm();screen='movie';app.dataset.view=screen;app.replaceChildren();
  const me={...b.me,name:label(r.team)+' · 我',avatar:uniform(r.team)};
  const enemy={...b.enemy,name:foe(r),...(r.action==='dragon'?
   {art:'assets/dragon-'+(r.target==='head'?'guardian':'tail')+'.svg?v=video-667'}:{avatar:uniform(other(r.team))})};
  const hp={me:me.stamina,enemy:enemy.stamina};
  try{
   const film=stage=board.arena({app,key:r.requestId,battleId:r.requestId,label:'舞龙大赛 · 战斗回放',
    art:'temple',alt:'比赛场地',me,enemy});
   const active=()=>here()&&playing&&film===stage&&screen==='movie';
   const finish=()=>{if(active())draw('result');};
   const meter=text('队服示意 · 已结算的战斗回放','dcFilmText');
   meter.setAttribute('role','status');
   film.live.append(group('dcFilm',meter,button('跳过回放',finish,'dcMain')));
   film.update(hp);playing=true;
   if(!film.motion||document.hidden)return draw('result','可点逐击记录查看每次出手。');
   film.motion.enter();
   filmTimer=root.setTimeout(()=>{
    if(!active())return;
    board.animateRounds(film,{...b,id:r.requestId},hp,active,finish,(i,side)=>{
     meter.textContent='第 '+(i+1)+' / '+b.rounds.length+' 回合 · '+(side==='me'?'对方还击':'我方出手');
    });
   },root.matchMedia?.('(prefers-reduced-motion: reduce)').matches?90:930);
  }catch{
   draw('result','暂时无法播放动画，请查看逐击记录。');
  }
 }
 async function boot(){
  if(!api.getProfile())await api.requireSession();
  if(closed)return;
  const p=api.getProfile();
  if(!p||!entrance(p.scene))return exit();
  who={account:p.account,scene:p.scene,server:p.server};
  listen(host,'box:profile',()=>{if(!here())close();});
  listen(host,'box:scenechanged',e=>{if(e.detail?.id&&e.detail.id!==who.scene||!here())close();});
  listen(host,'box:logout',close);listen(host,'pagehide',close);
  if(host!==root)listen(root,'pagehide',close);
  listen(root,'keydown',e=>{
   if(e.key!=='Escape'||e.isComposing||e.repeat||reading||!here())return;
   e.preventDefault();
   if(screen==='summon'){child?.cancel();return;}
   if(screen==='movie'||screen==='log')return draw('result');
   if(screen==='confirm')return draw('match');
   if(screen==='result')return draw('records');
   exit();
  });
  listen(document,'visibilitychange',()=>{
   if(!here())return;
   if(document.hidden&&playing)return draw('result');
   if(!document.hidden&&changed())changePhase();
  });
  if(root.location.hash==='#summon')summon();else read('welcome');
 }
 root.BoxDragonContest={close};
 boot().catch(()=>{if(!closed)exit();});
})(window);
