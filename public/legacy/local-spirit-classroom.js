/* Only the server starts a class or awards XP. Reading the board and
   answering the practice question are optional, local teaching aids. */
(function(root){
 'use strict';
 const api='/api/spirits/classroom';
 const lessons={
  primary:{name:'小学教室',title:'背包和首选',seconds:30,xp:10,credits:10,
   topics:[
    ['整理随身背包','精灵仓库里，选中一只精灵，点「携带」。背包一共有五个位置。'],
    ['标上小星星','在精灵背包点「首选」，这只精灵会在试炼选将时优先亮起。出发前仍能自己改选。'],
    ['首选和跟随','跟随的精灵陪你走路。设定首选，只会改变试炼的优先人选。']
   ],quiz:['换了首选，一起走路的精灵会变吗？',['也会换掉','保持原样'],1,'跟随和首选可以给不同的精灵。']},
  middle:{name:'中学教室',title:'体力和魔法',seconds:60,xp:22,credits:20,
   topics:[
    ['看懂两条进度','HP 表示体力，MP 表示魔法。受到攻击会扣体力，使用技能会消耗魔法。'],
    ['选择合适的药品','青草露加 20 点体力，蓝泉水加 15 点魔法。补充后不会超过精灵自己的上限。'],
    ['留意对手反击','战斗中用药会用掉一次出手机会。对手仍能反击，记得先看自己的体力。']
   ],quiz:['MP 是 71 / 80，喝一瓶蓝泉水会变成多少？',['80','86'],0,'只补足缺少的 9 点，不能超过 80。']},
  college:{name:'大学教室',title:'换将和经验',seconds:90,xp:36,credits:30,
   topics:[
    ['带上同伴','有两只以上可出战的背包精灵时，普通试炼可选「轮换试炼」。中途能换将，血量各自保留。'],
    ['算清伤害','对手还剩 5 点体力，最后一击打出 20 点。对手实际损失 5 点，这一击就只记 5 点贡献。'],
    ['守住经验','胜利后按伤害分经验。精灵倒下就没有经验，等级超过对手也会折减。']
   ],quiz:['同等级队友各打掉一半体力，都存活。30 点经验怎么分？',['各得 30 点','各得 15 点'],1,'战斗经验按实际伤害分摊。']}
 };
 const own=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k);
 const num=n=>Number.isSafeInteger(n)&&n>=0;
 const key=s=>typeof s==='string'&&s.length>0;
 const profile=()=>root.BoxAPI?.getProfile?.();
 const same=(t,p)=>p&&t.account===p.account&&t.server===p.server;
 const currentRoom=p=>p?.account&&root.BoxScenes?.current==='spiritRoom'&&
   (root.BoxSocial?.ownerForScene?.('spiritRoom')||p.visitOwner||p.account)===p.account;
 let current=null;
 function here(t){return current===t&&same(t,profile())&&currentRoom(profile());}
 function validLesson(l){
  if(!l||!own(lessons,l.subject)||!key(l.lessonId)||!key(l.instanceId)||!key(l.id)||!key(l.name))return false;
  const d=lessons[l.subject];
  return num(l.opensAt)&&l.closesAt===l.opensAt+3600000&&num(l.startedAt)&&l.startedAt>=l.opensAt&&
    l.readyAt===l.startedAt+d.seconds*1000&&l.readyAt<=l.closesAt&&num(l.xpBefore)&&num(l.levelBefore)&&
    l.xp===d.xp&&l.credits===d.credits;
 }
 function validReceipt(r){
  if(!r||!validLesson(r.lesson)||!key(r.requestId)||!num(r.server)||!num(r.before)||!num(r.after)||
     r.version!==1||!num(r.at)||r.at<r.lesson.startedAt||r.after!==r.before+r.earned)return false;
  const l=r.lesson;
  if(r.action==='finish')return r.at>=l.readyAt&&r.earned===l.credits&&r.xp===l.xp&&
    num(r.levels)&&r.levelAfter===l.levelBefore+r.levels;
  return r.earned===0&&r.xp===0&&(r.action==='enter'?r.at===l.startedAt:r.action==='leave'&&r.at<l.readyAt);
 }
 const prizes={
  seedBaby:['种子娃娃蛋',1,'companions/egg-wood-v1.png'],
  numbMonkey:['呆呆猴蛋',1,'companions/egg-fire-v1.png'],
  dropBaby:['水滴宝宝蛋',1,'companions/egg-water-v1.png'],
  thunderMice:['雷精灵蛋',1,'companions/egg-thunder-v1.png'],
  leaf:['青草露',3,'spirit-learning/leaf-v1.svg'],
  spring:['蓝泉水',3,'spirit-learning/spring-v1.svg'],
  vitality:['精灵活力瓶',1,'spirit-learning/pink-bottle-native-v1.png'],
  berry:['草莓味胶囊',2,'spirit-learning/berry-v1.svg']
 };
 function validPrize(p){
  if(!own(prizes,p?.id))return false;
  const [name,quantity,file]=prizes[p.id];
  return name===p.name&&quantity===p.quantity&&p.kind===(file.startsWith('companions/')?'egg':'medicine');
 }
 function validDraw(r){
  const p=r?.prize;
  return r?.action==='draw'&&r.version===1&&num(r.server)&&key(r.requestId)&&num(r.at)&&num(r.number)&&r.number>0&&
   num(r.before)&&num(r.after)&&r.cost===100&&r.after===r.before-r.cost&&validPrize(p)&&
   (p.kind==='egg'?key(p.eggId):num(p.before)&&num(p.after)&&p.after===p.before+p.quantity);
 }
 function validRaffle(q,time){
  if(q?.cost!==100||!num(q.draws)||typeof q.hasSpace!=='boolean'||!num(q.available)||
     !Array.isArray(q.prizes)||q.prizes.length!==8||!q.prizes.every(validPrize)||
     new Set(q.prizes.map(p=>p.id)).size!==8)return false;
  if(!q.draws)return q.last===null&&!q.available;
  return validDraw(q.last)&&q.last.number===q.draws&&q.last.at<=time&&
    (q.last.prize.kind!=='egg'||q.available<=1);
 }
 const describe=p=>p.name+' ×'+p.quantity;
 function icon(p){
  const wrap=el('span','class-award');
  wrap.append(img('/legacy/UI/'+prizes[p.id][2],'class-shell'));
  if(p.kind==='egg')wrap.append(img('/legacy/map/spirit/'+p.id+'.png','class-baby'));
  return wrap;
 }
 function raffle(t,box){
  const {credits,raffle:q}=t.data,last=q.last,p=last?.prize,egg=p?.kind==='egg';
  const card=el('section','class-students class-draw-card');
  card.append(el('h3','',p?'最近中奖 · 第 '+last.number+' 次':'学分大抽奖'));
  if(p){
   card.append(icon(p),el('b','',describe(p)),el('p','class-gain',egg?
    q.available?'已放入蛋托盘':'已开始孵化或取回':'道具数量　'+p.before+' → '+p.after));
   if(q.available)card.append(button(t,'class-goto',egg?'去孵化箱':'查看道具',()=>{
    close(t);
    if(egg)root.BoxCompanions.openIncubator(true,p.id);else root.BoxCompanions.openMedicines(p.id);
   }));
  }else{
   card.append(img('UI/companions/tutorial/kunta-elder-v1.png','class-host'),
    el('p','class-gain','精灵蛋放入孵化箱的蛋托盘，精灵道具放入背包。'));
  }
  const enough=credits>=q.cost;
  card.append(el('small','class-condition',!q.hasSpace?'请先腾出一个仓库位置':enough?
    '抽奖后剩余 '+(credits-q.cost)+' 学分':'还差 '+(q.cost-credits)+' 学分'),
    button(t,'class-draw','抽一次 · 100 学分',()=>{t.ask={action:'draw'};draw(t);},!q.hasSpace||!enough));
  const wall=el('section','class-schedule class-prizes');
  wall.append(el('h3','class-hours','每次获得一种奖品　每种概率 12.5%'));
  const items=el('div','class-shelf');
  for(const item of q.prizes){
   const tile=el('div','class-prize');
   tile.append(icon(item),el('span','',describe(item)));items.append(tile);
  }
  wall.append(items);
  box.append(card,wall);
 }
 function valid(t,result,body){
  const p=result?.profile,m=result?.classroom,r=result?.receipt,time=result?.serverTime;
  const bag=p?.inventory?.spirits?.filter(row=>row.location==='bag');
  if(!same(t,p)||!same(t,m)||p.scene!=='spiritRoom'||m.scene!==p.scene||p.visitOwner!==t.account||
     !num(p.revision)||p.revision<profile().revision||!num(time)||!num(m.credits)||!num(m.completed)||
     m.version!==1||!num(m.opensAt)||m.closesAt!==m.opensAt+3600000||time>=m.closesAt||
     m.open!==(time>=m.opensAt)||!Array.isArray(m.sections)||m.sections.length!==3||
     !m.sections.every((s,i)=>{
      const plan=lessons[Object.keys(lessons)[i]];
      return s&&lessons[s.id]===plan&&plan.name===s.name&&plan.title===s.title&&s.xp===plan.xp&&
       s.duration===plan.seconds*1000&&s.credits===plan.credits;
     })||!bag||!Array.isArray(m.students)||m.students.length!==bag.length||bag.length>5||
     !m.students.every((s,i)=>s&&key(s.instanceId)&&s.instanceId===bag[i].instanceId&&s.id===bag[i].id&&
      s.name===bag[i].name&&num(s.level)&&s.level===bag[i].level&&num(s.xp)&&s.xp===bag[i].xp&&
      typeof s.busy==='boolean'&&s.active===(m.active?.instanceId===s.instanceId)&&
      /^\/legacy\/(?:map\/spirit|UI\/companions(?:\/(?:evolution|classic|episode1))?)\/[\w-]+\.(png|svg)$/.test(s.image))||
     new Set(m.students.map(s=>s.instanceId)).size!==bag.length)return false;
  if(m.active!==null&&(!validLesson(m.active)||m.active.startedAt>time||!m.students.some(s=>s.active&&s.busy&&
    s.id===m.active.id&&s.xp===m.active.xpBefore&&s.level===m.active.levelBefore)))return false;
  if(m.last!==null&&(!validReceipt(m.last)||m.last.at>time))return false;
  if(!validRaffle(m.raffle,time))return false;
  if(!body)return true;
  if(body.action==='draw'){
   const q=m.raffle;
   return validDraw(r)&&r.requestId===body.requestId&&r.server===body.server&&r.at<=time&&r.cost===body.cost&&
    r.before===body.expectedCredits&&r.number===body.expectedDraws+1&&r.number<=q.draws&&
    (r.number<q.draws||JSON.stringify(r)===JSON.stringify(q.last))&&
    (result.replayed===true||result.replayed===false&&r.number===q.draws&&r.after===m.credits&&
      q.available===(r.prize.kind==='egg'?1:r.prize.after));
  }
  if(!validReceipt(r)||r.requestId!==body.requestId||r.action!==body.action||r.server!==body.server||r.at>time)return false;
  const l=r.lesson;
  if(body.action==='enter'?(l.subject!==body.subject||l.opensAt!==body.opensAt||l.instanceId!==body.instanceId||
      l.xpBefore!==body.expectedXp):l.lessonId!==body.lessonId)return false;
  if(result.replayed===true)return true;
  if(result.replayed!==false||JSON.stringify(r)!==JSON.stringify(m.last)||r.after!==m.credits)return false;
  if(r.action==='enter')return JSON.stringify(m.active)===JSON.stringify(l);
  return !m.active&&m.students.some(s=>s.instanceId===l.instanceId&&s.id===l.id&&s.xp===l.xpBefore+r.xp&&s.level===r.levelAfter);
 }
 const el=(tag,cls,label)=>{
  const n=document.createElement(tag);n.className=cls;if(label!==undefined)n.textContent=label;return n;
 };
 const img=(path,cls)=>{const n=el('img',cls);n.src=path;n.alt='';n.draggable=false;return n;};
 function button(t,cls,label,fn,disabled=false){
  const b=el('button',cls,label);b.type='button';b.disabled=disabled;
  b.addEventListener('click',()=>{if(here(t)&&!b.disabled&&b.isConnected&&(!t.ask||['class-back','class-submit'].includes(cls)))fn();});
  return b;
 }
 function close(t=current){
  if(!t||current!==t)return;
  current=null;t.life.abort();root.clearInterval(t.timer);t.layer.remove();
  if(t.restore?.isConnected)t.restore.focus?.({preventScroll:true});
 }
 const timeNow=t=>Math.floor(t.at+Math.max(0,root.performance.now()-t.since));
 const currentPet=t=>t.data.students.find(row=>row.instanceId===t.pet);
 function message(r){
  if(r.action==='draw')return '获得'+describe(r.prize)+'，学分 '+r.before+' → '+r.after+'。';
  const name=lessons[r.lesson.subject].name;
  if(r.action==='enter')return r.lesson.name+'进入'+name+'。';
  if(r.action==='leave')return '已退出'+name+'，这节课没有获得经验和学分。';
  return r.lesson.name+' · 经验 +'+r.xp+'，学分 +'+r.earned+(r.levels?'，升至 LV'+r.levelAfter:'')+'。';
 }
 async function request(t,body){
  if(!here(t)||t.busy)return;
  t.busy=true;t.pending=body;t.error=false;t.notice='';t.ask=null;draw(t);
  try{
   if(!body&&root.BoxOnline?.ensureSceneProfile)await root.BoxOnline.ensureSceneProfile({isCurrent:()=>here(t),timeoutMs:5000});
   if(!here(t))return;
   const result=await root.BoxAPI.request(api+(body?'/action':''),{method:body?'POST':'GET',body,
     adoptProfile:false,signal:t.life.signal});
   if(!here(t))return;
   if(!valid(t,result,body))throw Error('未能核实教室记录，请重读。');
   const m=result.classroom;
   if(m.active?.lessonId!==t.data?.active?.lessonId){t.page=null;t.answer=null;}
   t.since=root.performance.now();t.at=result.serverTime;t.data=m;t.pending=null;t.auto=0;
   t.pet=m.active?.instanceId||currentPet(t)?.instanceId||m.students.find(s=>!s.busy)?.instanceId||m.students[0]?.instanceId;
   if(body)t.notice=(result.replayed?'已查到原回执。':'')+message(result.receipt);
   root.BoxAPI.adopt(result.profile);
  }catch(error){
   if(!here(t))return;
   t.error=true;
   if(body&&(!error.status||error.status>=500||[408,429].includes(error.status))){
    t.notice='领取状态尚未确认，查收原回执后再操作。';
   }else{
    t.notice=error.message||'暂时读不到记录，请重试。';t.data=null;t.pending=null;
   }
  }finally{t.busy=false;if(here(t))draw(t);}
 }
 function send(t,action,info){
  if(t.busy||t.pending)return;
  request(t,{version:1,server:t.server,requestId:root.crypto.randomUUID(),confirmed:true,action,...info});
 }
 const hhmm=stamp=>new Date(stamp+8*3600000).toISOString().slice(11,16);
 const spanText=ms=>{
  const whole=Math.max(0,Math.ceil(ms/1000));
  return String(Math.floor(whole/60)).padStart(2,'0')+':'+String(whole%60).padStart(2,'0');
 };
 function canStart(t,section){
  const m=t.data,p=currentPet(t);
  return !m.active&&m.open&&timeNow(t)+section.duration<=m.closesAt&&p&&!p.busy;
 }
 function schedule(t,box){
  const m=t.data,student=currentPet(t);
  const roster=el('section','class-students');
  roster.append(el('h3','','选一只精灵上课'));
  const list=el('div','class-roster');
  for(const s of m.students){
   const b=button(t,'class-pet','',()=>{
    t.pet=s.instanceId;t.notice='';draw(t);
   },s.busy);
   b.setAttribute('aria-label','选择'+s.name+' LV'+s.level);
   b.setAttribute('aria-pressed',String(s===student));
   b.append(img(s.image,'class-icon'),el('b','',s.name),el('small','',s.busy?'忙碌中':'LV'+s.level));
   list.append(b);
  }
  roster.append(list);
  if(!m.students.length)roster.append(el('p','class-empty','背包里还没有精灵，可以先到仓库取回。'));
  const desk=el('section','class-schedule');
  desk.append(el('div','class-times','每天 12:00–13:00、19:00–20:00 · 北京时间'));
  const status=el('p','class-hours');
  desk.append(status);
  const lines=m.sections.map(section=>{
   const line=el('div','class-offer');
   const info=el('div','class-subject');
   info.append(el('b','',section.name),el('span','',section.title));
   const b=button(t,'class-start','上课',()=>{
    if(!canStart(t,section))return;
    t.ask={action:'enter',section};draw(t);
   });
   b.setAttribute('aria-label','进入'+section.name);
   line.append(info,el('strong','',section.duration/1000+' 秒'),el('span','','+'+section.xp+' 经验'),el('span','','+'+section.credits+' 学分'),b);
   desk.append(line);
   return {b,section};
  });
  box.append(roster,desk);
  const bag=button(t,'class-bag',student?'精灵背包':'精灵仓库',()=>{
   close(t);if(student)root.BoxCompanions.openSpirits(student.instanceId);else root.BoxCompanions.openTreasuryStorage();
  });
  roster.append(bag);
  t.tick=()=>{
   const now=timeNow(t);
   if(now>=(m.open?m.closesAt:m.opensAt)&&!t.busy&&!t.pending){
    t.ask=null;request(t);return;
   }
   status.textContent=m.open?'上课中　离关门还有 '+spanText(m.closesAt-now):
    '尚未开课　下次 '+(m.opensAt-now>12*3600000?'明天 ':'')+hhmm(m.opensAt)+' 开门';
   for(const {b,section} of lines){
    const late=m.open&&now+section.duration>m.closesAt;
    b.disabled=!!t.ask||!canStart(t,section);
    const label=!m.open?'未开课':late?'来不及':!student?'先携带':student.busy?'忙碌中':'上课';
    if(b.textContent!==label)b.textContent=label;
   }
   if(t.ask?.action==='enter'&&!canStart(t,t.ask.section)){t.ask=null;draw(t);}
  };
 }
 function study(t,box){
  const l=t.data.active,d=lessons[l.subject],student=currentPet(t);
  const info=el('section','class-students class-pupil');
  info.append(el('h3','',d.name),img(student.image,'class-focus'),el('b','',l.name+'　LV'+l.levelBefore),
    el('p','class-ticket','经验 +'+l.xp+'　学分 +'+l.credits));
  const clock=el('strong','class-timer'),progress=el('progress','class-track');
  progress.max=l.readyAt-l.startedAt;
  const leave=button(t,'class-leave','提前退课',()=>{
   if(timeNow(t)<l.readyAt){t.ask={action:'leave'};draw(t);}
  });
  const finish=button(t,'class-collect','领取经验和学分',()=>{
   if(timeNow(t)>=l.readyAt)send(t,'finish',{lessonId:l.lessonId});
  });
  info.append(clock,progress,leave,finish);
  const board=el('section','class-board'),material=el('div','class-lesson'),tab=el('nav','class-pages');
  const teacher=img('UI/companions/tutorial/kunta-elder-v1.png','class-teacher');
  board.append(el('h3','',d.title),material,tab,teacher);box.append(info,board);
  let previous=-1;
  function paint(page){
   if(page===previous)return;
   previous=page;tab.replaceChildren();material.replaceChildren();
   d.topics.forEach(([name,body],i)=>{
    const b=button(t,'class-page','第 '+(i+1)+' 页',()=>{t.page=i;paint(i);});
    b.setAttribute('aria-pressed',String(page===i));tab.append(b);
   });
   const quiz=button(t,'class-quiz','随堂练习',()=>{t.page=3;paint(3);});
   quiz.setAttribute('aria-pressed',String(page===3));tab.append(quiz);
   if(page<3){
    const [title,body]=d.topics[page];
    material.append(el('b','',title),el('p','',body));
   }else{
    const [title,options,answer,explain]=d.quiz;
    material.append(el('b','',title));
    const choices=el('div','class-answers');
    const response=el('p','class-feedback','练习不影响经验和学分。');
    response.setAttribute('role','status');
    function respond(i){
     t.answer=i;
     for(const [j,b] of Array.from(choices.children).entries())b.setAttribute('aria-pressed',String(i===j));
     response.textContent=(i===answer?'答对了！':'再想想。')+explain;
    }
    options.forEach((label,i)=>choices.append(button(t,'class-answer',label,()=>respond(i))));
    material.append(choices,response);
    if(Number.isInteger(t.answer))respond(t.answer);
   }
  }
  t.tick=()=>{
   const now=timeNow(t),done=now>=l.readyAt;
   if(t.ask?.action==='leave'&&done){t.ask=null;draw(t);return;}
   clock.textContent=done?'已下课':'下课倒计时　'+spanText(l.readyAt-now);
   progress.value=Math.min(progress.max,Math.max(0,now-l.startedAt));
   finish.disabled=!done;finish.hidden=!done;leave.disabled=done||!!t.ask;leave.hidden=done;
   paint(t.page??Math.min(3,Math.floor(4*progress.value/progress.max)));
  };
 }
 function confirm(t,box){
  const {action,section}=t.ask,join=action==='enter',lot=action==='draw';
  const veil=el('div','class-veil'),card=el('section','class-decision');
  const title=lot?'学分大抽奖':join?'进入'+section.name:'提前退课';
  card.setAttribute('role','alertdialog');card.setAttribute('aria-label',title);card.setAttribute('aria-modal','true');
  card.append(el('h3','',title),el('p','',lot?'花 100 学分抽一次，剩余 '+(t.data.credits-100)+' 学分。':join?currentPet(t).name+'听课 '+section.duration/1000+' 秒，获得 '+section.xp+' 经验、'+section.credits+' 学分。':'提前退出不会获得本节经验和学分。'),
   el('small','',lot?'本地奖池共八种，每种概率 12.5%，抽中后直接入库。':join?'上课时这只精灵不能战斗或培养。关掉窗口仍会计时。':'如果只想暂离，关掉窗口就好。'));
  const ops=el('div','class-ops');
  ops.append(button(t,'class-back',join||lot?'再想想':'继续上课',()=>{t.ask=null;draw(t);}),
   button(t,'class-submit',lot?'确认抽奖':join?'确认上课':'确认退课',()=>{
    if(lot)return send(t,action,{cost:100,expectedCredits:t.data.credits,expectedDraws:t.data.raffle.draws});
    if(join&&!canStart(t,section)){t.ask=null;request(t);return;}
    send(t,action,join?{subject:section.id,instanceId:t.pet,opensAt:t.data.opensAt,expectedXp:currentPet(t).xp}:
     {lessonId:t.data.active.lessonId});
   }));
  card.append(ops);veil.append(card);box.append(veil);
 }
 function draw(t){
  if(!here(t))return;
  const box=el('section','class-window'),m=t.data;
  box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label','精灵教室');
  const exit=button(t,'class-close','×',()=>close(t));
  exit.setAttribute('aria-label','关闭精灵教室');
  box.append(el('h2','','精灵教室'),exit);
  t.tick=null;
  if(t.busy)box.append(el('p','class-wait','正在核对教室记录…'));
  else if(t.pending||!m){
   box.append(el('p','class-wait',t.notice),button(t,'class-retry',t.pending?'查收原回执':'重新读取',()=>request(t,t.pending)));
  }else{
   const reload=button(t,'class-refresh','刷新课表',()=>request(t));
   box.append(reload,el('strong','class-credit','学分　'+m.credits));
   if(m.active)t.raffle=false;
   else box.append(button(t,'class-raffle',t.raffle?'返回课表':'学分大抽奖',()=>{
    t.raffle=!t.raffle;t.notice='';draw(t);
   }));
   if(m.active)study(t,box);else if(t.raffle)raffle(t,box);else schedule(t,box);
   const last=t.raffle?m.raffle.last:m.last;
   const text=t.notice||(last?'最近记录　'+message(last):t.raffle?
    '上课积累学分。抽奖前，精灵仓库需要留一个空位。':'每次带一只背包精灵上课。上课免费，学分可以累积。');
   const status=el('p','class-status',text);status.setAttribute('role','status');
   box.append(status,el('small','class-source',t.raffle?'复原版 · 奖品种类、数量、概率与课后开放规则为本地设定':'复原版 · 课时、内容、奖励数值和离线计时采用本地规则'));
   if(t.ask){
    for(const b of box.querySelectorAll('button'))b.disabled=true;
    confirm(t,box);
   }
  }
  t.layer.replaceChildren(box);
  const focus=box.querySelector('.class-back')||box.querySelector('.class-retry')||exit;
  focus.focus?.({preventScroll:true});
  t.tick?.();
 }
 function open(){
  const p=profile();if(!currentRoom(p)||current&&here(current))return false;
  close();root.BoxGame?.stop?.();root.BoxCompanions?.close?.();root.BoxBrewing?.close?.();root.BoxTimedEvents?.close?.();
  const t=current={account:p.account,server:p.server,restore:document.activeElement,
   life:new AbortController(),layer:el('div','class-overlay')};
  t.layer.id='spiritClassroom';document.body.append(t.layer);
  for(const type of ['pointerdown','touchstart','click'])t.layer.addEventListener(type,e=>e.stopPropagation());
  t.layer.addEventListener('keydown',e=>{
   e.stopPropagation();
   if(e.key==='Escape'){
    e.preventDefault();
    if(t.ask){t.ask=null;draw(t);}else close(t);
   }
   if(e.key==='Tab'){
    const controls=Array.from(t.layer.querySelectorAll('button:not(:disabled):not([hidden])'));
    const idx=controls.indexOf(document.activeElement);
    e.preventDefault();controls[(idx+(e.shiftKey?-1:1)+controls.length)%controls.length]?.focus();
   }
  });
  t.timer=root.setInterval(()=>{if(!here(t))close(t);else if(!t.busy)t.tick?.();},250);
  request(t);return true;
 }
 root.addEventListener('box:profile',()=>{if(current&&!here(current))close();});
 for(const type of ['box:scenechanged','pagehide','box:logout'])root.addEventListener(type,()=>close());
 root.BoxClassroom={open,close:()=>close(),get visible(){return !!current;}};
})(window);
