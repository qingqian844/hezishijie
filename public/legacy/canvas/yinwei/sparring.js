/* Episode 2 02:35/05:38: the visitor chooses a dojo, not an online PK
 * opponent. The combat movie is a projection of one acknowledged settlement. */
(function(root){
 'use strict';
 const host=root.parent||root,api=host.BoxAPI||root.BoxAPI,app=document.getElementById('sparring');
 const profile=()=>api.getProfile(),events=[];
 const node=(tag,cls='',text)=>{
  const e=document.createElement(tag);if(cls)e.className=cls;
  if(text!==undefined)e.textContent=String(text);return e;
 };
 const idOK=s=>typeof s==='string'&&/^[1-9]\d{6}$/.test(s);
 const params=new URLSearchParams(root.location.search);
 let actor,server,k=null,visit=null,closed=false,reading=false,sending=false,retry=null,hint=-1;
 let view='roster',mode='challenge',tab=params.get('tab')==='friends'?'friends':'recommended',page=1;
 let loading=null,piles=null,clockAt=0,clockTick=0,bonusTimer=0;
 let tip='',ready=false,failed=false,epoch=0,arena=null,timer=0,receipt=null,selected=null;
 const here=()=>!closed&&actor&&String(profile()?.account)===actor&&profile()?.server===server&&
  profile()?.scene==='meditationRoom'&&(!host.BoxScenes?.current||host.BoxScenes.current==='meditationRoom');
 const floor=()=>Math.max(hint,k?.revision??-1);
 const busy=()=>reading||sending;
 const blocked=()=>!k||!visit||busy()||!!retry||failed||hint>k.revision;
 let urgeScope;
 const urge=root.BoxTrainingUrge?.({host,api,app,here,busy,nonce,reload:()=>read(),
  now:()=>clockAt+Math.max(0,performance.now()-clockTick)});
 const board=root.BoxBattleBoard.create({app,button,render,mutate,blocked});
 function listen(target,type,fn){
  target.addEventListener(type,fn);events.push(()=>target.removeEventListener(type,fn));
 }
 function stopAnimation(){clearTimeout(timer);piles?.finish();piles=null;arena?.motion?.destroy();arena=null;}
 const underlying=()=>host.document?.getElementById('dojoScene');
 function stop(){
  if(closed)return;clearTimeout(bonusTimer);closed=true;epoch++;loading?.close();loading=null;stopAnimation();events.splice(0).forEach(remove=>remove());
  urge?.clear();
  underlying()?.classList.remove('dojo-visiting');
  app.replaceChildren();k=visit=receipt=null;
 }
 function close(){
  if(sending||closed)return;
  const back=params.get('records'),index=params.get('page'),dir=params.get('direction');
  if(here()&&['history','levels','wins'].includes(back)&&/^[1-9]\d{0,5}$/.test(index)&&
      ['all','sent','received'].includes(dir)){
   stop();root.location.replace('records.html?tab='+back+'&page='+index+'&direction='+dir);
   return;
  }
  host.postMessage({type:'box-world-close-game'},root.location.origin);stop();
 }
 function go(view,scene='meditationRoom'){
  if(sending||retry||!here())return;
  host.postMessage({type:'box-world:yinwei-mission-nav',scene,view,combatMode:'kunta'},root.location.origin);stop();
 }
 function button(label,fn,cls='tw-button',disabled=false){
  const b=node('button',cls,label);b.type='button';b.disabled=disabled||busy();
  b.addEventListener('click',()=>{
   const modal=app.querySelector('.tw-mask');
   if(!b.disabled&&here()&&!busy()&&app.contains(b)&&(!modal||modal.contains(b)))fn();
  });
  return b;
 }
 function cross(label,fn){const b=button(label,fn,'tw-panel-close');b.setAttribute('aria-label',label);return b;}
 function picture(person,holder,box=false){
  holder.setAttribute('aria-hidden','true');
  if(box&&host.BoxSocial?.portrait&&host.document?.getElementById('bpAvatar')){
   host.BoxSocial.portrait(person,holder);return;
  }
  const canvas=node('canvas');canvas.width=165;canvas.height=205;
  if(!root.BoxKuntaCard?.paintMask?.(canvas,person.kunta?.loadout?.mask,person.kunta?.capMask))root.BoxKuntaAppearance.draw(canvas,person.avatar);
  holder.append(canvas);
 }
 function displayName(member,rows){
  const matches=rows.filter(m=>m.name===member.name);
  if(matches.length===1&&member.name!==profile()?.name)return member.name;
  return member.name+' · '+member.account;
 }
 function nonce(){
  if(root.crypto?.randomUUID)return root.crypto.randomUUID();
  return Array.from(root.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
 }
 const key=()=>'kunta-visit-pending:'+actor+':'+server;
 function pending(body){
  retry=body;
  try{if(body)root.sessionStorage.setItem(key(),JSON.stringify(body));else root.sessionStorage.removeItem(key());}catch{}
 }
 function restore(){
  try{
   const b=JSON.parse(root.sessionStorage.getItem(key()));
   if(b?.action==='sparCollect'&&b.server===server&&typeof b.battleId==='string'&&typeof b.requestId==='string'&&
     Array.isArray(b.hits)&&b.hits.length<=240&&b.hits.every((n,i)=>Number.isSafeInteger(n)&&n>(b.hits[i-1]??0)&&n<=240))retry=b;
   else if(b&&['spar','equip','unequip','dismissPupil','claimMentor','claimMasterReward'].includes(b.action)&&typeof b.requestId==='string'&&Number.isSafeInteger(b.expectedRevision))retry=b;
  }catch{}
 }
 function own(next){
  return String(next?.account)===actor&&Number.isSafeInteger(next.revision)&&next.slots?.length===12&&
   next.dojo&&Array.isArray(next.bag)&&next.loadout?.auxiliary?.length===12;
 }
 function validPerson(p){
  return idOK(p?.account)&&typeof p.name==='string'&&Number.isSafeInteger(p.level)&&p.level>0&&p.level<=31;
 }
 const bound=p=>!!p?.apprenticeship&&typeof p.seat==='string'&&/^held-[a-f0-9-]{36}$/.test(p.seat);
 const validPower=m=>m?.skill==='师父驾到'&&Number.isInteger(m.level)&&m.level>=1&&m.level<=31&&
  Number.isInteger(m.power)&&m.power>=1&&m.power<=60;
 function validAid(teacher){
  const d=teacher.aid;
  if(!d||d.skill!=='师父驾到')return false;
  if(d.status==='changed')return d.power===undefined;
  if(!validPower(d))return false;
  if(d.status==='available')return d.level===teacher.level&&d.power===Math.min(60,teacher.kunta.strength+Math.floor(d.level/2));
  return ['used','ready'].includes(d.status);
 }
 function validSchool(v){
  const s=v?.school;
  return s&&s.limit===4&&Number.isSafeInteger(s.used)&&s.used>=0&&s.used<=4&&
   (v.canRecruit===true?s.used<4&&!s.reason&&typeof s.seat==='string'&&/^(open|(?:held|left)-[a-f0-9-]{36})$/.test(s.seat):
    v.canRecruit===false&&['full','cycle','unavailable'].includes(s.reason)&&s.seat===undefined);
 }
 const dailyLabels={graduate:'反抗',recruit:'收徒',takeover:'抢徒',dismiss:'踢徒'};
 const validDaily=v=>v==null||Object.keys(dailyLabels).every(key=>v[key]===0||v[key]===1);
 const recruitType=()=>visit.venue.holder?'takeover':'recruit';
 const spent=key=>visit.mentorDaily?.[key]===0;
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 function validRewards(s,pupils){
  return !!s&&s.unit===10&&[s.xp,s.past,s.paid,s.available].every(count)&&
   pupils.every(p=>count(p.growthXp))&&s.xp===pupils.reduce((sum,p)=>sum+p.growthXp,s.past)&&
   s.available+s.paid===Math.floor(s.xp/s.unit);
 }
 function canonical(data,target){
  const v=data.visit,venue=v?.venue,r=v?.roster;
  if(!own(data.kunta)||!Number.isFinite(data.serverTime)||!Number.isFinite(v?.resetAt)||!Number.isSafeInteger(v?.day)||!Number.isSafeInteger(v.limit)||v.cost!==5||
    !validDaily(v.mentorDaily)||!validPerson(venue)||!validSchool(venue)||venue.account!==target||venue.kunta?.account!==target||
    venue.holder&&(!validPerson(venue.holder)||venue.holder.kunta?.account!==venue.holder.account)||
    !Array.isArray(venue.students)||!venue.students.every(validPerson)||!Array.isArray(v.history)||
    !Array.isArray(r?.members)||r.members.length>6||!r.members.every(validPerson)||
    !Number.isSafeInteger(r.page)||!Number.isSafeInteger(r.pages)||!['friends','recommended'].includes(r.tab))
   throw Error('道场资料不完整，请重新读取');
  if(venue.account===actor){
   const pupils=venue.students.filter(p=>p.apprenticeship);
   if(!validRewards(venue.rewards,pupils)||pupils.length>4||!pupils.every(bound)||new Set(pupils.map(p=>p.account)).size!==pupils.length||
      venue.holder?.apprenticeship&&(!bound(venue.holder)||!validAid(venue.holder)))throw Error('师门名单需要重新核对');
  }
  if(data.kunta.revision<floor())return false;
  clockAt=data.serverTime;clockTick=performance.now();
  k=data.kunta;visit=v;page=r.page;tab=r.tab;return true;
 }
 function checkReceipt(data,body){
  const s=data.sparring,g=data.growth,p=data.profile;
  if(!own(data.kunta)||String(p?.account)!==actor||p.server!==server||p.scene!=='meditationRoom'||
   !Number.isSafeInteger(p.revision)||!s||s.target!==body.target||s.day!==body.day||s.mode!==body.mode||
   !validPerson(s.me)||s.me.account!==actor||!validPerson(s.enemy)||s.enemy.account!==body.opponent||
   !['temple','underwater'].includes(s.arena)||!['won','lost'].includes(s.outcome)||
   !s.id||g?.outcome!==s.outcome||g.prize!=='awarded'||g.day!==s.day||
   ![g.worldCoins,g.ordersAdded,g.xpAdded].every(n=>Number.isSafeInteger(n)&&n>=0)||
   !Array.isArray(s.rounds)||s.rounds.length<1||s.rounds.length>120)return false;
  if(body.mode==='graduate'){
   const m=s.school;
   if(s.titleWon!==false||!body.seat||m?.seat!==body.seat||m.pupil!==actor||m.master!==body.target||
      body.opponent!==body.target||m.graduated!==(s.outcome==='won')||s.drops!==undefined)return false;
  }else if(body.seat){
   const m=s.school,won=s.outcome==='won';
   if(body.mode!=='recruit'||m?.seat!==body.seat||s.titleWon!==won||
    (won?m.master!==actor||m.pupil!==s.target||m.limit!==4||!Number.isSafeInteger(m.used)||m.used<1||m.used>4:
     Object.keys(m).length!==1))return false;
  }else if(s.school!==undefined)return false;
  if(s.summer!==undefined){
   const at=s.summer?.at;
   if(!Number.isSafeInteger(at)||Math.floor((at+28800000)/86400000)!==s.day||
      !root.BoxBattleBoard.summerActive(s.summer,at))return false;
   const xp=s.outcome==='won'?238:112;
   if(g.xpAdded>xp||g.xpAdded<xp&&data.kunta.level!==31)return false;
  }
  if(g.summerXp!==(s.summer&&g.xpAdded>0?2:undefined))return false;
  if(g.sports!==undefined){
   const w=g.sports,start=s.day*86400000-28800000;
   if(!w||w.kind!=='rush'||w.itemId!=='60015'||s.mode!=='challenge'||w.source!=='spar:'+s.id||
    !Number.isSafeInteger(w.week)||start<w.week+86400000||start>=w.week+3*86400000||
    !Number.isSafeInteger(w.plays)||w.plays<1||!g.xpAdded||w.amount!==g.xpAdded/10||
    typeof w.total!=='number'||!Number.isSafeInteger(w.total*10)||w.total<w.amount)return false;
  }
  let a=s.me.stamina,b=s.enemy.stamina;
  const attack=h=>h&&['kick','wheel','punch','spin'].includes(h.move)&&Number.isSafeInteger(h.damage)&&h.damage>0;
  for(const row of s.rounds){
   if(a<=0||b<=0||!attack(row?.attack))return false;
   b-=row.attack.damage;if(b===0?row.reply!==null:!attack(row.reply))return false;
   a-=row.reply?.damage??0;
   if(a<0||b<0||a!==row.playerHp||b!==row.enemyHp)return false;
  }
  return root.BoxSparDrops.validPlan(s)&&(s.outcome==='won'?a>0&&b===0:b>0&&a===0);
 }
 // 只比较同一笔新结算的战前与战后总属性。重放回执可能带回更晚的本人状态。
 function sparRewards({sparring,growth,kunta,replayed},body){
  const rewards={...growth,promotion:null},me=sparring.me;
  if(replayed||!growth.xpAdded||kunta.revision!==body.expectedRevision+1||
    !Number.isSafeInteger(kunta.level)||kunta.level<=me.level||kunta.level>31)return rewards;
  const from={},to={};
  for(const key of ['level','stamina','strength','agility']){
   if(!Number.isSafeInteger(me[key])||!Number.isSafeInteger(kunta[key]))return rewards;
   from[key]=me[key];to[key]=kunta[key];
  }
  rewards.promotion={from,to};
  return rewards;
 }
 async function read(target=visit?.venue.account||actor,screen=view,options={}){
  if(!here()||busy()||retry||arena)return;
  if(['dismiss','leaveAsk','claimAid'].includes(screen))screen='family';
  if(['error','enroll','limit','student'].includes(screen))screen=target===actor?'roster':'visit';
  urge?.clear();urgeScope=urge?.room(actor,server);
  const t=++epoch;reading=true;failed=false;tip='';selected=null;
  const seat=mode==='graduate'?visit?.venue.holder?.seat:visit?.venue.school.seat;
  const destTab=options.tab||tab,destPage=options.page||page;
  const path='/api/kunta/sparring?tab='+destTab+'&page='+destPage+'&target='+target;
  try{
   if(!ready)render();
   for(let i=0;i<2;i++){
    const data=await api.request(path,{adoptProfile:false});
    if(!here()||t!==epoch)return;
    if(!canonical(data,target))continue;
    ready=true;view=screen;tip=options.message||'';
    if(!['prepare','ask'].includes(view))board.dismiss();
    if(['prepare','ask'].includes(view)&&options.opponent&&
      (opponent()?.account!==options.opponent||mode==='recruit'&&(!visit.venue.canRecruit||seat!==visit.venue.school.seat)||
       mode==='graduate'&&(!bound(visit.venue.holder)||seat!==visit.venue.holder.seat))){
     view=target===actor?'family':'visit';tip='对手已变化，请重新发起挑战。';board.dismiss();
    }
    if(['prepare','ask'].includes(view)&&(mode==='recruit'&&spent(recruitType())||mode==='graduate'&&spent('graduate'))){
     view=target===actor?'family':'visit';tip='今天的机会已用完，明天再来吧！';board.dismiss();
    }
    if(view==='alternatives'&&target===actor)view='roster';
    return;
   }
   throw Error('资料已更新，请再试一次。');
  }catch(e){
   if(t===epoch){tip=e.message;failed=true;view=e.code==='KUNTA_VISIT_ENROLL'?'enroll':'error';}
  }finally{if(t===epoch&&here()){reading=false;render();}}
 }
 const opponent=()=>['graduate','recruit'].includes(mode)&&visit?.venue.holder?visit.venue.holder:visit?.venue;
 const used=(kind)=>visit.history.some(r=>r.mode===kind&&
  (r.target===visit.venue.account||r.opponent===(kind==='recruit'&&visit.venue.holder||visit.venue).account));
 function choose(kind){
  if(blocked()||actor===visit.venue.account)return;
  mode=kind;
  if(visit.history.length>=visit.limit){tip='今天已经切磋了六次，明天再来吧！';view='limit';}
  else if(kind==='recruit'&&spent(recruitType())){
   tip='今天的「'+dailyLabels[recruitType()]+'」机会已用完，明天再来吧！';view='limit';
  }else if(used(kind)){
   if(kind==='recruit'){tip='你今天已经收过他了，明天再来吧！';view='limit';}
   else{read(visit.venue.account,'alternatives',{tab:'recommended',page:1});return;}
  }else if(kind==='recruit'&&!visit.venue.canRecruit){tip='今天不能在这家道场收徒。';view='limit';}
  else{view=kind==='recruit'?'ask':'prepare';tip='';}
  render();
 }
 function mutate(action,fields={}){
  if(blocked()||k.busy)return;
  let requestId;
  try{requestId=nonce();}catch{tip='无法生成操作编号，请用 HTTPS 打开游戏。';render();return;}
  void submit({action,...fields,expectedRevision:k.revision,requestId});
 }
 function fight(){
  if(blocked()||view!=='prepare'||board.showingBag)return;
  const other=opponent();
  const confirm=mode==='graduate'?{seat:other.seat,target:other.account}:
   {target:visit.venue.account,...(mode==='recruit'&&{seat:visit.venue.school.seat})};
  mutate('spar',{mode,...confirm,opponent:other.account,opponentRevision:other.kunta.revision,server,day:visit.day});
 }
 async function submit(body){
  if(!here()||busy())return;
  if(body.action==='sparCollect')return collect(body);
  const t=++epoch;sending=true;tip='';pending(body);
  const meter=body.action==='spar'?root.BoxBattleLoading?.arena():null;
  if(meter){
   loading=meter;
   // 战斗加载器替代通用确认框；缓存命中时沿用备战画面，不闪另一层弹窗。
   for(const b of app.querySelectorAll('button'))b.disabled=true;
  }else render();
  try{
   const data=await api.request('/api/kunta/action',{method:'POST',body,adoptProfile:false});
   if(!here()||t!==epoch)return;
   if(!own(data.kunta)||body.action==='spar'&&!checkReceipt(data,body))throw Error('回执暂时无法核对。');
   if(body.action==='claimMasterReward'){
    const d=data.mentorReward,p=data.profile;
    if(p?.account!==actor||p.server!==server||p.scene!=='meditationRoom'||!count(p.revision)||!count(p.coins)||
       d?.master!==actor||d.requestId!==body.requestId||d.xp!==body.expectedXp||d.paid!==body.expectedPaid||
       d.unit!==10||![d.before,d.after,d.coins].every(count)||!d.coins||d.coins+d.paid!==Math.floor(d.xp/d.unit)||
       d.after!==d.before+d.coins||!data.replayed&&p.coins!==d.after)throw Error('师父奖励的回执需要重新核对。');
    pending(null);api.adopt?.(p);
    if(!here()||t!==epoch)return;
    sending=false;ready=false;
    const message=(data.replayed?'上次领取':'师父奖励')+' +'+d.coins+' 盒币 · '+d.before+' → '+d.after+(data.replayed?'（不重复发放）':'');
    await read(actor,'reward',{message});return;
   }
   if(body.action==='claimMentor'){
    const d=data.aidClaim,aid=data.kunta.mentorAid;
    if(!validPower(d)||d.seat!==body.seat||d.pupil!==actor||d.master!==body.target||d.day!==body.day||
       typeof d.id!=='string'||!d.id||!data.replayed&&(aid?.id!==d.id||aid.power!==d.power||aid.level!==d.level||aid.day!==d.day||
        d.power!==visit?.venue.holder?.aid?.power))throw Error('师父驾到的回执需要重新核对。');
    pending(null);sending=false;ready=false;
    await read(actor,'family',{message:data.replayed?'已核对原领取记录，请以当前状态为准。':'已领师父驾到。去使命之塔，备战时点「带入」！'});return;
   }
   if(body.action==='dismissPupil'){
    const d=data.dismissal;
    if(d?.seat!==body.seat||d.master!==actor||d.pupil!==body.target||d.day!==body.day)throw Error('师门回执需要重新核对。');
    pending(null);sending=false;ready=false;
    await read(actor,'family',{message:data.replayed?'已核对原记录，名单已刷新。':'已将徒弟逐出师门，空出一个席位。'});return;
   }
   pending(null);
   if(data.kunta.revision>=(k?.revision??-1))k=data.kunta;
   if(body.action!=='spar'){
    sending=false;
    if(!visit||floor()>k.revision){await read();return;}
    tip=data.message||'装备已更新';render();return;
   }
   api.adopt?.(data.profile);if(!here()||t!==epoch)return;
   mode=body.mode;receipt={...data.sparring,growth:sparRewards(data,body),replayed:data.replayed};
   if(meter&&!receipt.replayed){
    await meter.ready(receipt.arena);
    if(!here()||t!==epoch)return;
   }
   sending=false;
   board.dismiss();startMovie();
  }catch(e){
   meter?.close();
   if(!here()||t!==epoch)return;
   sending=false;
   if(!retry){tip='战斗记录已保存。请回到道场查看。';stopAnimation();view='error';failed=true;}
   else if(!e.status||e.status>=500)tip=e.message||'连接中断';
   else{
    pending(null);board.dismiss();
    if(body.action==='claimMasterReward'){
     await read(actor,'reward',{message:e.message});return;
    }
    if(['dismissPupil','claimMentor'].includes(body.action)||body.mode==='graduate'){
     await read(actor,'family',{message:e.message});return;
    }
    if(e.code==='KUNTA_VISIT_PLAYED'&&body.mode==='challenge'){
     await read(body.target,'alternatives',{tab:'recommended',page:1});return;
    }
    await read(visit?.venue.account||actor,visit&&visit.venue.account!==actor?'visit':'roster',{message:e.message});return;
   }
   render();
  }finally{
   meter?.close();if(loading===meter)loading=null;
  }
 }
 function openList(){
  board.dismiss();selected=null;tip='';
  read(visit?.venue.account||actor,'roster',{page:1,tab:'recommended'});
 }
 function back(){
  if(urge?.back())return;
  if(sending)return;
  if(retry||failed||!visit){close();return;}
  if(view==='movie'){finishMovie();return;}
  if(view==='result'){dismissResult();return;}
  if(board.showingBag){board.dismiss();render();return;}
  if(['dismiss','leaveAsk','claimAid','reward'].includes(view)||view==='prepare'&&mode==='graduate'){
   board.dismiss();mode='challenge';view='family';selected=null;tip='';render();return;
  }
  if(view==='family'||(view==='roster'&&actor===visit.venue.account)||view==='visit'){close();return;}
  view='visit';selected=null;tip='';render();
 }
 function friendProgress(){
  if(!here()||retry||busy())return;
  host.postMessage({type:'box-world:journey-go',rule:'challenge-wall',destination:'challenge',
   target:{account:actor,server,scene:'meditationRoom'}},root.location.origin);
 }
 function roster(){
  const {members,pages}=visit.roster;
  const wrap=node('section','sv-list');wrap.setAttribute('aria-label','选择道场');
  const strip=node('div','sv-tabs');
  for(const [id,title] of [['recommended','推荐'],['friends','好友']]){
   const b=button(title,()=>read(visit.venue.account,'roster',{tab:id,page:1}),'sv-tab');
   b.setAttribute('aria-pressed',String(tab===id));strip.append(b);
  }
  strip.append(button('挑战好友勋章',friendProgress,'sv-tab sv-achievement'));
  const turn=step=>read(visit.venue.account,'roster',{page:page+step});
  const controls=node('div','sv-chooser');
  controls.append(button('联机 PK',()=>go('duels'),'sv-online'),
   node('span','sv-count','今日切磋 '+visit.history.length+'/'+visit.limit+'　'+page+'/'+pages),
   button('刷新',()=>read(visit.venue.account,'roster',{page:page%pages+1}),'sv-refresh'));
  const cards=node('div','sv-cards');
  for(let i=0;i<6;i++){
   const member=members[i];
   if(!member){cards.append(node('span','sv-seat empty'));continue;}
   const b=button('',()=>read(member.account,'visit'),'sv-seat');
   const shown=displayName(member,members);
   const label='拜访 '+shown+' Lv'+member.level+' 的道场';
   b.setAttribute('aria-label',label);b.title=label;
   const photo=node('div','sv-photo');picture(member,photo,true);
   const played=visit.history.some(r=>r.mode==='challenge'&&r.target===member.account);
   b.append(photo,node('span','sv-level','Lv'+member.level),node('span','sv-who'+(shown===member.name?'':' namesake'),shown));
   if(played)b.append(node('span','sv-played','已挑战'));
   cards.append(b);
  }
  if(!members.length)cards.append(node('p','sv-empty',tab==='friends'?'还没有登记隐卫的好友，先去「推荐」看看吧！':'还没有其它隐卫登记。请朋友到密道与铁甲守卫交谈，就能来切磋啦。'));
  wrap.append(strip,controls,cards,button('上一页',()=>turn(-1),'sv-page prev',page===1),
   button('下一页',()=>turn(1),'sv-page next',page===pages),cross('收起道场名单',back));
  app.append(wrap);
 }
 function venue(){
  const v=visit.venue;
  if(v.account===actor)return;
  const section=node('section','sv-venue');
  section.setAttribute('aria-label',v.name+' 的道场');
  if(view!=='visit'){section.inert=true;section.setAttribute('aria-hidden','true');}
  const title=node('div','sv-title'),name=node('b','',v.name+' 的道场');
  title.append(node('span','','Lv'+v.level),name,node('span','sv-fire',v.popularity));
  const holder=node('div','sv-holder');
  if(v.holder){
   picture(v.holder,holder);
   const owner=node('span','',v.holder.name);
   holder.append(owner);holder.title=(v.holder.apprenticeship?'师父 ':'今日师父 ')+v.holder.name;
  }else holder.classList.add('vacant');
  section.append(title,holder);
  if(v.holder?.account!==actor){
   const label=v.school.reason==='full'?'已收满':v.school.reason==='cycle'?'同师门':v.holder?'抢徒弟':'收徒弟';
   const done=v.canRecruit&&spent(recruitType()),name=dailyLabels[recruitType()];
   const b=button(done?name+'已用':label,()=>choose('recruit'),'sv-recruit',!v.canRecruit||done);
   b.title=done?'今天已经'+name+'过了，明天再来吧！':v.canRecruit?'战胜'+(v.holder?.name||v.name)+'后收徒，已有 '+v.school.used+' / 4 名徒弟':
    v.school.reason==='full'?'已收满四名徒弟':v.school.reason==='cycle'?'不能收自己的长辈为徒':'暂时不能收徒';
   section.append(b);
  }else if(v.holder.apprenticeship)section.append(button('我的徒弟',()=>{},'sv-recruit',true));
  const rail=node('nav','dojo-rail');
  const open=file=>{if(here()&&!retry&&!sending)host.BoxGame?.openYinweiFrame?.('canvas/yinwei/'+file,'隐卫道场','meditationRoom');};
  for(const [title,index,fn] of [
   ['商城',0,()=>host.BoxGame?.openFrame('canvas/mall/mall.html','盒子商城')],
   ['使命',1,()=>open('index.html?view=missions')],['好友',2,openList],['挑战',3,()=>choose('challenge')],
   ['背包',4,()=>open('kunta.html?view=bag')],['返回',5,close]
  ]){
   const b=button(title,fn,'dojo-nav n'+index);b.title=title;rail.append(b);
  }
  section.append(rail);
  for(let i=0;i<v.students.length;i++){
   const person=v.students[i],label='徒弟 '+person.name;
   const b=button('',()=>{selected=person;view='student';render();},'sv-pupil p'+i);
   if(i>3){const portrait=node('div');picture(person,portrait);b.append(portrait);}
   b.setAttribute('aria-label',label);b.title=label;b.append(node('span','',person.name));section.append(b);
  }
  app.append(section);
 }
 function modal(title,cls=''){
  const p=node('section','sv-dialog '+cls);
  p.setAttribute('role','dialog');p.setAttribute('aria-modal','true');p.setAttribute('aria-label',title);
  p.append(node('h2','',title),cross('关闭提示',back));
  const layer=node('div','sv-shade tw-mask');layer.append(p);app.append(layer);return p;
 }
 function family(){
  const portrait=person=>{const face=node('div','family-face');picture(person,face);return face;};
  const v=visit.venue,teacher=bound(v.holder)?v.holder:null,pupils=v.students.filter(bound);
  if(view==='reward'){
   const {rewards:s}=v,p=modal('师父奖励','sv-family family-bill');
   const details=node('div','family-lines');
   for(const member of pupils){
    const row=node('div','family-entry'),name=displayName(member,pupils);
    const caption=node('b','',name);caption.title=name;
    row.append(portrait(member),caption,node('strong','','+'+member.growthXp+' 经验'));
    details.append(row);
   }
   if(!pupils.length)details.append(node('p','family-empty-bill','当前没有徒弟，已积累的经验仍会保留。'));
   const past=node('p','family-previous','已离开师门的徒弟合计贡献 '+s.past+' 经验');
   const totals=node('div','family-totals');
   totals.append(node('span','','累计 '+s.xp+' 经验'),node('span','','已领 '+s.paid+' 盒币'),
    node('strong','','可领 '+s.available+' 盒币'));
   const info=node('p','family-note',tip||'本地规则 · 入门后每新增 10 经验可领 1 盒币，余下 '+s.xp%s.unit+' 经验继续累计。');
   info.setAttribute('role','status');
   const actions=node('div','family-actions');
   actions.append(button('刷新明细',()=>read(actor,'reward'),'family-action'),
    button('确认领取',()=>mutate('claimMasterReward',{expectedXp:s.xp,expectedPaid:s.paid,server,day:visit.day,confirmed:true}),
     'family-action',!s.available||k.busy),button('返回师门',back,'family-action'));
   p.append(node('p','family-rule','按徒弟入门后实际增加的隐卫经验计算，不扣徒弟的经验或盒币。'),details,past,totals,info,actions);
   return;
  }
  if(view==='dismiss'&&selected){
   const pupil=selected;
   const p=modal('确定将 '+displayName(pupil,pupils)+' 逐出师门吗？','warning');
   p.append(node('p','sv-reminder',visit.mentorDaily?'每天只能逐出一人。若想再收为徒，需要重新挑战。':'解除后若想再次收徒，需要重新挑战。'),
    button('确定逐出',()=>mutate('dismissPupil',{target:pupil.account,seat:pupil.seat,server,day:visit.day,confirmed:true})),
    button('取消',back));return;
  }
  if(view==='claimAid'&&teacher){
   const p=modal('领取师父驾到？','warning');
   p.append(node('p','sv-reminder','师父 Lv'+teacher.aid.level+' · 塔战首次武器攻击 +'+teacher.aid.power+'。'),
    node('p','sv-reminder','本地规则：师父力量加等级的一半（取整），上限 60。每天一次，带入开战即用，放弃不退。未用时零点或换师失效。'),
    button('确认领取',()=>mutate('claimMentor',{target:teacher.account,seat:teacher.seat,masterRevision:teacher.kunta.revision,server,day:visit.day,confirmed:true})),
    button('取消',back));return;
  }
  if(view==='leaveAsk'&&teacher){
   const p=modal('接受 '+teacher.name+' 的考验吗？','warning');
   p.append(node('p','sv-reminder',visit.mentorDaily?'反抗每天一次。消耗 5 精力，胜利后退出师门。':'消耗 5 精力，胜利后退出师门。失败可以明天再试。'),
    button('接受考验',()=>{mode='graduate';view='prepare';render();}),button('取消',back));return;
  }
  const p=modal('我的师门','sv-family');
  const line=node('div','family-master');
  line.append(node('strong','','师父'));
  if(teacher){
   const used=spent('graduate')||visit.history.some(r=>r.mode==='graduate'&&r.target===teacher.account);
   const label=used?'今日已试':visit.history.length>=visit.limit?'切磋已满':'退出师门';
   line.append(portrait(teacher),node('b','',teacher.name+' · Lv'+teacher.level),
    button('拜访师父',()=>read(teacher.account,'visit'),'family-action'),
    button(label,()=>{tip='';view='leaveAsk';render();},'family-action release',label!=='退出师门'||k.busy));
  }else line.append(node('span','','暂无师父。请其他隐卫来你的道场收徒吧！'));
  const row=node('div','family-pupils');
  for(let i=0;i<4;i++){
   const member=pupils[i],tile=node('article','family-tile');
   if(member){
    const name=displayName(member,pupils),caption=node('b','',name);
    caption.title=name;
    const drop=button('逐出',()=>{tip='';selected=member;view='dismiss';render();},'family-action release',k.busy||spent('dismiss'));
    if(spent('dismiss'))drop.title='今天已经逐出过一名徒弟，明天再来吧！';
    drop.setAttribute('aria-label','逐出 '+name);
    const open=button('拜访',()=>read(member.account,'visit'),'family-action');
    open.setAttribute('aria-label','拜访 '+name);
    const actions=node('div','family-actions');actions.append(open,drop);
    tile.append(portrait(member),caption,node('small','','Lv'+member.level),actions);
   }else tile.append(node('span','family-empty','空位 '+(i+1)));
   row.append(tile);
  }
  const strip=node('div','family-strip');
  const pay=button('师父奖励'+(v.rewards.available?' · '+v.rewards.available+' 盒币':''),()=>read(actor,'reward'),'family-action');
  pay.setAttribute('aria-label','师父奖励');
  strip.append(node('strong','','徒弟 '+pupils.length+' / 4'),pay);
  if(host.BoxGame?.openYinweiFrame){
   const teach=button('训练徒弟',()=>host.BoxGame.openYinweiFrame(
    'canvas/yinwei/training.html?view=coach','太极鼓 · 训练徒弟','meditationRoom'),'family-action');
   teach.title='在自己的太极鼓训练中，带正式徒弟练一节';strip.append(teach);
  }
  strip.append(button('去收徒',openList,'family-action'));
  const info=node('p','family-note',tip||(visit.mentorDaily?'':'师父可以逐出徒弟，徒弟战胜师父即可退出师门。'));
  if(visit.mentorDaily){
   const meter=node('span','family-daily');
   meter.append(node('b','','今日剩余'));
   for(const [key,label] of Object.entries(dailyLabels)){
    const chip=node('span',spent(key)?'spent':'',label+' '+visit.mentorDaily[key]+' / 1');
    chip.dataset.action=key;meter.append(chip);
   }
   meter.append(node('small','','零点重置'));info.append(meter);
  }
  info.setAttribute('role','status');
  const actions=node('div','family-actions');
  actions.append(button('刷新名单',()=>read(actor,'family'),'family-action'),button('返回道场',close,'family-action'));
  p.append(line);
  if(teacher){
   const {power,status}=teacher.aid;
   const bar=node('div','family-aid'),available=status==='available';
   const label={available:'领取助战',ready:'已领取',used:'今日已用',changed:'今日已领'}[status];
   const desc=status==='changed'?'今天已换师门，明天再来领取。':
    '首击 +'+power+' · '+(status==='used'?'明天可再领':available?'每天可领一次':'去使命之塔备战时带入');
   bar.append(node('strong','','师父驾到'),node('span','',desc),
    button(label,()=>{tip='';view='claimAid';render();},'family-action',!available||k.busy));
   p.append(bar);
  }
  p.append(strip,row,info,actions);
 }
 function alter(){
  const p=modal('哈哈，今天已经挑战过他啦，去其它道场看看吧！','list');
  const rows=visit.roster.members.filter(m=>m.account!==visit.venue.account&&!visit.history.some(r=>r.mode==='challenge'&&r.target===m.account));
  for(const member of rows){
   const b=button('',()=>read(member.account,'visit'),'sv-jump');
   const name=displayName(member,rows);
   b.setAttribute('aria-label','马上去 '+name+' 的道场');
   b.title=name;
   b.append(node('span','','Lv'+member.level),node('span','sv-rival'+(name===member.name?'':' namesake'),name),node('b','','马上去'));p.append(b);
  }
  if(!rows.length)p.append(node('p','sv-reminder','这一页都挑战过了，明天再来吧！'),button('查看道场',openList));
 }
 function prepare(){
  const rival=opponent(),peer=rival.kunta;
  const low=k.dojo.energy<visit.cost,reason=k.busy?'请先结束当前修炼或联机 PK。':low?'精力不足，回道场行囊补充精力吧。':
    mode==='challenge'?'仅与对方当前装备切磋，不计联机使命':mode==='graduate'?'战胜师父后退出师门，落败则保留关系':'战胜后收徒，师徒关系跨天保留';
  board.prepare({own:{name:profile().name,avatar:k.avatar,kunta:k},
    rival:{...peer,name:rival.name,kunta:peer},onFight:fight,label:'道场切磋备战',
    policy:'每场精力 −'+visit.cost+'　·　'+reason+'　·　今日 '+visit.history.length+'/'+visit.limit});
  if(!board.showingBag&&k.battleHours){
   const now=clockAt+Math.max(0,performance.now()-clockTick),hours=k.battleHours,prep=app.querySelector('.tw-prepare');
   const canPick=mode==='challenge'&&now<hours.ordersEnd;
   if(k.level<31)root.BoxBattleBoard.summerBadge(prep,hours,now,null);
   if(canPick)root.BoxBattleBoard.orderBadge(prep,hours,now);
   const edge=now<hours.start?hours.start:canPick?hours.ordersEnd:hours.end;
   if((canPick||k.level<31)&&edge>now)bonusTimer=setTimeout(()=>{if(view==='prepare'&&!sending&&here())render();},Math.ceil(edge-now));
  }
  if(low){const start=app.querySelector('.tw-start');if(start)start.disabled=true;}
  if(!board.showingBag){
   app.append(cross('取消备战',back));
   if(low)app.append(button('道场行囊',()=>go('pack'),'tw-button sv-more'));
  }
 }
 function render(){
  clearTimeout(bonusTimer);bonusTimer=0;
  if(!here()||arena)return;
  underlying()?.classList.toggle('dojo-visiting',!!visit&&visit.venue.account!==actor);
  urge?.clear();
  app.replaceChildren();app.dataset.view=view;
  if(sending||retry||failed||!ready){
   const enrolling=view==='enroll';
   const label=sending?'正在确认…':retry?'上次操作还没有确认':failed?enrolling?'成为隐卫':'暂时不能拜访':'正在读取道场…';
   const p=modal(label,'message');
   if(tip)p.append(node('p','',tip));
   if(!busy()){
    if(retry)p.append(button('重试原操作',()=>submit(retry)));
    else if(enrolling)p.append(button('前往密道',()=>go('room','midao')));
    else p.append(button('重新读取',()=>read(actor,params.get('school')==='1'?'family':'roster')));
   }
   return;
  }
  if(view==='prepare')prepare();
  else{
   if(['family','dismiss','leaveAsk','claimAid','reward'].includes(view)){family();return;}
   if(view!=='roster')venue();
   if(view==='roster')roster();
   if(view==='roster'||view==='visit')urge?.mount({actor,server,scope:urgeScope,v:visit.venue,level:k.level,roster:view==='roster'});
   if(view==='ask'){
    const text=visit.venue.holder?'大胆，竟敢抢我的徒弟！':'想做我的师父？先看看你的本事如何！';
    const p=modal(text,'ask');
    p.append(node('p','sv-reminder','徒弟 '+visit.venue.school.used+' / 4 · 战胜'+(visit.venue.holder?'师父':'对方')+'收徒，跨天保留。'+(visit.mentorDaily?'每天一次，胜负都计。':'')),button('挑战',()=>{view='prepare';render();},'sv-fight'));
   }else if(view==='limit')modal(tip,'warning').append(button('确定',back));
   else if(view==='alternatives')alter();
   else if(view==='student'&&selected){
    const p=modal('要去他的道场和他师父一决高下吗？','warning');
    p.append(button('确定',()=>selected.account===actor?close():read(selected.account,'visit')),button('取消',back));
   }
  }
  if(tip&&view!=='limit'){const n=node('p','sv-tip',tip);n.setAttribute('role','status');app.append(n);}
 }
 function startMovie(){
  clearTimeout(bonusTimer);bonusTimer=0;
  const r=receipt;
  app.replaceChildren();view='movie';app.dataset.view=view;
  arena=root.BoxBattleBoard.arena({app,key:r.id,battleId:r.id,label:'道场切磋',
   art:r.arena,alt:r.arena==='temple'?'宫殿':'海底',me:r.me,enemy:r.enemy});
  const hp={me:r.me.stamina,enemy:r.enemy.stamina},meter=node('output','tw-countdown',3);
  const skip=button('跳过',finishMovie,'tw-skip-entry');skip.title='跳过已结算的切磋回放，不花盒晶';
  if(r.drops&&!r.replayed){
   piles=root.BoxSparDrops.create(arena.live,r,()=>here()&&view==='movie'&&receipt===r);
   skip.title='跳过余下回放，只保留已经拾取的物品';
  }
  arena.update(hp);
  if(!arena.motion||r.replayed||document.hidden){finishMovie();return;}
  arena.live.append(meter,skip);arena.motion.enter();
  function count(n){
   if(!here()||view!=='movie')return;
   if(!n){
    meter.remove();
    root.BoxBattleBoard.animateRounds(arena,r,hp,()=>here()&&view==='movie'&&receipt===r,()=>{
     if(!piles?.pause()){finishMovie();return;}
     timer=setTimeout(finishMovie,root.matchMedia?.('(prefers-reduced-motion: reduce)').matches?6500:3000);
    },piles?.impact);
    return;
   }
   meter.textContent=String(n);
   timer=setTimeout(()=>count(n-1),root.matchMedia?.('(prefers-reduced-motion: reduce)').matches?130:860);
  }
  count(3);
 }
 function finishMovie(){
  if(!here()||view!=='movie'||!arena)return;
  clearTimeout(timer);
  const r=receipt,final=r.rounds[r.rounds.length-1];
  arena.motion?.project({...final,status:r.outcome});
  arena.update({me:final.playerHp,enemy:final.enemyHp});arena.live.replaceChildren();
  if(!piles){showResult();return;}
  const hits=piles.finish();piles=null;
  let requestId;
  try{requestId=nonce();}catch{showResult('无法保存拾取，基础奖励已入账。');return;}
  void collect({action:'sparCollect',requestId,battleId:r.id,server,hits});
 }
 async function collect(body){
  if(!here()||busy())return;
  const t=++epoch;
  sending=true;pending(body);
  if(arena){
   view='collect';app.dataset.view=view;
   arena.live.replaceChildren(node('output','sv-collecting','正在核对拾取物品…'));
  }else render();
  let note='';
  try{
   const data=await api.request('/api/kunta/action',{method:'POST',body,adoptProfile:false});
   if(!here()||t!==epoch)return;
   if(!own(data.kunta)||!root.BoxSparDrops.validate(data,body,actor,receipt))
    throw Error('拾取回执暂时无法核对。');
   pending(null);
   if(data.kunta.revision>=(k?.revision??-1))k=data.kunta;
   api.adopt?.(data.profile);
   if(!here()||t!==epoch)return;
   if(receipt)receipt.pickup=data.pickup;
   note=root.BoxSparDrops.summary(data.pickup);
  }catch(e){
   if(!here()||t!==epoch)return;
   if(e.status>=400&&e.status<500&&![408,429].includes(e.status)){
    pending(null);note=e.message||'拾取未入账，基础奖励保留。';
   }else note='基础奖励已入账，拾取待核对。';
  }
  sending=false;
  if(arena){showResult(note);return;}
  if(retry){tip=note;render();return;}
  await read(actor,'roster',{message:note});
 }
 function showResult(note=''){
  arena.live.replaceChildren();
  view='result';app.dataset.view=view;
  const r=receipt;
  const p=root.BoxBattleBoard.panel(r.outcome==='won'?'战斗胜利':'战斗失败','tw-result '+r.outcome+' prize-board',arena.live);
  const total={...r.growth};
  if(r.pickup){
   total.worldCoins+=r.pickup.worldCoins;
   total.ordersAdded+=r.pickup.ordersAdded;
  }
  const sheet=board.prizes(p,total,dismissResult,{sparring:true});
  if(r.mode==='challenge'){
   const link=button('查好友勋章',friendProgress,'sv-check-medals',!!retry);
   link.title='查看结算时仍是好友的主动切磋进度';sheet.append(link);
  }
  if(total.sports){
   const badge=button('勇气之翼 +'+total.sports.amount+'　›',()=>host.postMessage({
    type:'box-world:journey-go',rule:'wing-board',destination:'wings',target:{account:actor,server,scene:'meditationRoom'}
   },root.location.origin),'tw-rings tw-wings',!!retry);
   badge.title='查看第五季分榜';sheet.append(badge);
  }
  if(note)sheet.append(node('p','sv-picked',note));
  if(retry)sheet.append(button('核对拾取',()=>collect(retry),'sv-verify'));
  if(r.mode==='graduate'&&!r.replayed)sheet.append(node('p','sv-caption',r.school.graduated?'通过考验，已退出师门。':'考验未通过，仍在原师门。'));
  else if(r.titleWon||r.replayed)sheet.append(node('p','sv-caption',r.replayed?'上次结算 · 不重复发奖':r.school?'收徒成功！徒弟 '+r.school.used+' / 4 · 跨天保留':'今天可在这里看到你的头像。'));
 }
 function dismissResult(){
  if(retry){close();return;}
  const exam=receipt.mode==='graduate',id=exam?actor:receipt.target;stopAnimation();receipt=null;
  view=exam?'family':'visit';mode='challenge';ready=false;
  void read(id,view);
 }
 async function boot(){
  try{
   if(!profile())await api.requireSession();
   if(closed)return;actor=String(profile()?.account||'');server=profile()?.server;
   if(!here()){close();return;}
   restore();
   for(const name of ['pagehide','box:logout'])listen(host,name,stop);
   if(host!==root)listen(root,'pagehide',stop);
   listen(host,'box:profile',()=>{if(!here())stop();});
   listen(host,'box:scenechanged',e=>{if(!here()||e.detail?.id&&e.detail.id!=='meditationRoom')stop();});
   listen(host,'box:kunta-updated',e=>{
    const update=e.detail;
    if(!here()||String(update?.account)!==actor||!Number.isSafeInteger(update.revision)||update.revision<=floor())return;
    hint=update.revision;
    if(!busy()&&!retry&&!arena)read(undefined,view,{opponent:opponent()?.account});
   });
   listen(host,'box:dojo-changed',e=>{
    if(String(e.detail?.account)===actor&&visit?.venue.account===actor&&here()&&!busy()&&!arena&&!retry)
     read(actor,view,{opponent:opponent()?.account});
   });
   listen(host,'box:social',e=>{
    if(e.detail?.type==='social-changed'&&here()&&!busy()&&!arena&&!retry)read(undefined,view,{opponent:opponent()?.account});
   });
   listen(root,'keydown',e=>{if(e.key==='Escape'&&!busy()){e.preventDefault();back();}});
   listen(document,'visibilitychange',()=>{
    if(document.hidden)loading?.close();
    if(document.hidden&&view==='movie')finishMovie();
    else if(!document.hidden&&here()&&!busy()&&!arena&&!retry&&view!=='student')read(undefined,view,{opponent:opponent()?.account});
   });
   if(retry){render();return;}
   const target=params.get('target');
   if(idOK(target)&&target!==actor)await read(target,'visit');else await read(actor,params.get('school')==='1'?'family':'roster');
  }catch(e){if(!closed)app.replaceChildren(node('p','sv-tip',e.message),button('返回',close));}
 }
 root.BoxSparring={close:stop};boot();
})(window);
