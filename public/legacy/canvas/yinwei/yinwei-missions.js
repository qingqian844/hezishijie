(function(){
 'use strict';
 var options={},host=null,state=null,selected=null,visible=false,busy=false,editing=false,epoch=0,owner='',retry=null,notice='',wake=null,weapon='wood',practiceOpen=false,prize=null;
 function account(){return String(window.BoxAPI?.getProfile()?.account||'');}
 function node(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
 function art(name,cls,alt){var e=node('img',cls);e.src='/legacy/canvas/yinwei/assets/'+name+'-v2.png';e.alt=alt||'';return e;}
 function button(text,fn,disabled,cls){var e=node('button',cls||'ym-button',text),seq=epoch;e.type='button';e.disabled=!!disabled;e.onclick=()=>{if(!visible||seq!==epoch||e.disabled||host?.contains&&!host.contains(e))return false;return fn();};return e;}
 function clearWake(){if(wake!==null)clearTimeout(wake);wake=null;}
 function close(){trailClear();prize=null;visible=false;epoch++;busy=false;clearWake();if(host)host.hidden=true;}
 function kunta(){if(busy||retry)return false;close();options.kunta?.();return true;}
 function reset(){close();owner=account();state=null;selected=null;editing=false;retry=null;notice='';practiceOpen=false;}
 function ensure(){if(host)return;host=node('section','ym-overlay');host.id='yinwei-missions';host.setAttribute('role','dialog');host.setAttribute('aria-label','隐卫使命');host.hidden=true;(options.container||document.getElementById('app')||document.body).appendChild(host);}
 function adopted(data,actor){if(account()!==actor||data?.yinweiMissions?.account!==actor)return false;if(state&&data.yinweiMissions.revision<state.revision)return false;state=data.yinweiMissions;if(data.profile)window.BoxAPI.adopt?.(data.profile);if(!selected)selected=state.activeId||1;return true;}
 async function refresh(){
  if(busy)return false;var actor=account();if(!actor)return false;if(owner!==actor)reset();owner=actor;var seq=++epoch;busy=true;render();
  try{var data=await window.BoxAPI.request('/api/yinwei/missions',{adoptProfile:false});if(seq!==epoch||actor!==account())return false;if(!adopted(data,actor))return false;if(retry?.action==='enroll'&&state.enrolled||retry?.action==='complete'&&state.completed.some(r=>r.id===retry.missionId))retry=null;notice='';return true;}
  catch(error){if(seq===epoch)notice=error.message||'读取失败，请重试';return false;}
  finally{if(seq===epoch){busy=false;render();}}
 }
 async function open(){ensure();if(owner!==account())reset();practiceOpen=false;visible=true;host.hidden=false;options.stop?.();render();return refresh();}
 async function action(body){
  if(busy||!account())return false;var actor=account();if(actor!==owner){reset();return false;}var seq=++epoch;busy=true;notice='';render();
  try{
   var enrollment=body.action==='enroll',lesson=current();
   var data=await window.BoxAPI.request(enrollment?'/api/kunta/action':'/api/yinwei/missions/action',{method:'POST',body:body,adoptProfile:false});
   if(seq!==epoch||actor!==account())return false;
   if(enrollment){
    if(String(data.kunta?.account)!==actor||!state)return false;
    state.enrolled=true;retry=null;notice=state.ready?'已成为隐卫，可以完成本节了！':'已成为隐卫，修炼木剑和修炼符已装备。';
    return true;
   }
   if(!adopted(data,actor))return false;retry=null;notice=data.message||'';
   if(body.action==='complete'&&state.completed.some(r=>r.id===body.missionId)){
    var rows=data.replayed===false&&lesson?.id===body.missionId&&acceptedReward(lesson,state.completed.find(r=>r.id===body.missionId));
    if(rows){prize={name:lesson.name,rows:rows};notice='';}
    selected=state.activeId||body.missionId;practiceOpen=false;
   }
   return true;
  }catch(error){if(seq!==epoch||actor!==account())return false;notice=error.message||'连接中断，请重试';retry=!error.status||error.status>=500?body:null;return false;}
  finally{if(seq===epoch){busy=false;render();}}
 }
 function nonce(){if(window.crypto?.randomUUID)return window.crypto.randomUUID();var b=new Uint8Array(16);window.crypto.getRandomValues(b);return Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');}
 function current(){return state?.missions.find(m=>m.id===state.activeId);}
 function navigate(scene){if(busy)return false;close();options.navigate?.(scene);return true;}
 function towerMission(m){var t=m?.towerTarget;return m?.id===3&&m.guardScene==='midao'&&m.wins===0&&t?.targetId===1000&&t.floor===1&&t.level===2&&t.name==='小树怪'&&t.scene==='tower1F'&&t.wins===1;}
 function towerCount(){return state?.progress.towerWins===1?1:0;}
 function friendRequirement(m){return Number.isSafeInteger(m?.friendChallenges)&&m.friendChallenges>0?m.friendChallenges:0;}
 function friendCount(){return Number.isSafeInteger(state?.progress.friendChallenges)&&state.progress.friendChallenges>=0?state.progress.friendChallenges:0;}
 function friendDone(m){return friendRequirement(m)>0&&friendCount()>=friendRequirement(m);}
 function canComplete(m){return !!state?.ready&&(!m?.friendChallenge||state.progress.guard===true&&friendDone(m))&&(m?.id!==3||towerMission(m)&&state.progress.guard===true&&towerCount()===1);}
 function challengeTower(){if(busy||retry||!towerMission(current())||!state.progress.guard||towerCount()===1)return false;return navigate('tower1F');}
 function challengeFriend(){var m=current();if(busy||retry||!m?.friendChallenge||!friendRequirement(m)||!state.progress.guard||friendDone(m))return false;close();options.challenge?.();return true;}
 function edit(){if(busy||retry||selected!==state?.activeId)return false;editing=true;close();options.edit?.(state);return true;}
 async function saveAppearance(avatar){
  if(!editing)return null;
  const clean=JSON.parse(JSON.stringify(avatar));
  const body=state?.wardrobe?{action:'wardrobe',avatar:clean,stamp:state.wardrobe.stamp}:{action:'appearance',avatar:clean};
  const ok=await action(body);
  if(ok){editing=false;visible=true;practiceOpen=true;host.hidden=false;render();}
  return ok;
 }
 function start(){if(!current()||current().id===3||state.enrolled===false||busy||retry)return false;practiceOpen=true;return action({action:'startBattle',missionId:state.activeId,weapon:weapon,requestId:nonce()});}
 function turn(move){var b=state?.battle;if(current()?.id===3||!b||b.status!=='active'||busy||retry)return false;return action({action:'turn',battleId:b.battleId,turn:b.turn,move:move,requestId:nonce()});}
 function renderBattle(parent){
  var b=state.battle,area=node('div','ym-combat'),me=node('div','ym-combatant'),enemy=node('div','ym-combatant');
  me.appendChild(node('strong','','我的练习角色'));var cv=node('canvas');cv.width=120;cv.height=152;me.appendChild(cv);me.appendChild(node('div','','体力 '+b.playerHp+'/'+b.playerMaxHp));
  enemy.appendChild(node('strong','',b.enemyName));
  var image;
  if(b.missionId===1){
   image=node('span','ym-mole');image.setAttribute('role','img');image.setAttribute('aria-label','地鼠');
  }else{image=node('img');image.src='/legacy/map/npc/ironGuard.png';image.alt='练习守卫';}
  enemy.appendChild(image);enemy.appendChild(node('div','','体力 '+b.enemyHp+'/'+b.enemyMaxHp));area.appendChild(me);area.appendChild(node('b','ym-versus','对战'));area.appendChild(enemy);parent.appendChild(area);options.renderAvatar?.(cv,state.wardrobe?.avatar||state.avatar);
  var log=node('div','ym-log');b.log.slice(-2).forEach(t=>log.appendChild(node('p','',t)));parent.appendChild(log);
  var controls=node('div','ym-controls');if(b.status==='active'){
   controls.appendChild(button('武器攻击',()=>turn('attack'),busy||retry));controls.appendChild(button('格挡',()=>turn('defend'),busy||retry));controls.appendChild(button('凝神',()=>turn('focus'),busy||retry||b.focusUsed));controls.appendChild(button('结束练习',()=>action({action:'abandon',battleId:b.battleId}),busy||retry));
  }else{controls.appendChild(node('span','','本场已结束 · '+(b.qualified?'目标已记入':'可重新练习')));if(!state.ready)controls.appendChild(button('再练一次',start,busy||retry||state.ready));}parent.appendChild(controls);
 }
 function togglePractice(){practiceOpen=!practiceOpen;render();}
 // A historical receipt is the only evidence for an already completed lesson.
 // Never replace it with today's advertised price or a client-side estimate.
 function rewardRows(m,earned){
  var item,orders,xp,coins,deal=state.sectionRewards?.[m.id];
  if(!deal)return null;
  if(earned){
   if(!Array.isArray(earned.itemsGranted)||earned.itemsGranted.length>1)return null;
   item=earned.itemsGranted[0]||earned.retainedItem;xp=earned.xpAdded;orders=earned.ordersAdded;coins=earned.coinsAdded;
  }else{item=deal.item;xp=deal.xp;orders=deal.orders;coins=deal.coins;}
  if(![xp,orders,coins].every(n=>Number.isSafeInteger(n)&&n>=0))return null;
  var rows=[['reward-exp','经验',String(xp)]];
  if(orders)rows.push(['reward-green-preview','密令',String(orders)]);
  if(item){
   var image=item.itemId==='local:witch-broom'?'reward-wood-preview':item.itemId==='local:base-badge'?'reward-badge-preview':null;
   if(!image||!item.name)return null;
   rows.push([image,item.name,earned?.retainedItem?'已有':'1']);
  }
  if(coins)rows.push(['coins-preview','盒币',String(coins)]);
  var bonus=earned?.chapterBonus,expected=state.chapterBonus;
  if(bonus){
   if(m.id!==8||expected?.id!=='60040005'||bonus.id!==expected.id||bonus.quantity!==5||bonus.quantity!==expected.quantity)return null;
   rows.push(['chapter-leaf-preview','人参叶',String(bonus.quantity)]);
  }
  return rows;
 }
 function acceptedReward(m,receipt){
  var deal=state.sectionRewards?.[m.id],r=receipt?.reward;
  const kept=r?.retainedItem;
  if(kept&&(m.id!==1||kept.itemId!=='local:witch-broom'||deal?.item?.itemId!==kept.itemId||kept.name!==deal.item.name))return null;
  if(!deal||receipt?.id!==m.id||typeof receipt.receiptId!=='string'||!receipt.receiptId||
    !r||r.xpAdded>deal.xp||r.ordersAdded!==deal.orders||r.coinsAdded!==deal.coins||
    r.itemsGranted?.length!==(deal.item&&!kept?1:0)||deal.item&&!kept&&r.itemsGranted[0]?.itemId!==deal.item.itemId)return null;
  return rewardRows(m,r);
 }
 function earnedRows(strip,rows){
  var items=node('div','ym-reward-items');
  rows.forEach(row=>{
   var item=node('div','ym-reward-item'),image=art(row[0],'ym-reward-art',row[1]);
   if(row[0]==='coins-preview')image.src='/legacy/UI/spirit-learning/coins-v1.png';
   item.title=row[1]+(row[2]==='已有'?' · 已有，保留原件':' ×'+row[2]);item.appendChild(image);item.appendChild(node('b','',row[2]));
   item.appendChild(node('span','ym-earned-label',row[1]));items.appendChild(item);
  });
  strip.appendChild(items);
 }
 function dismiss(){prize=null;render();}
 function showReceipt(book){
  book.inert=true;
  var veil=node('div','ym-confetti'),panel=node('section','ym-completion');
  panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','任务完成');
  panel.appendChild(node('strong','ym-won','任务完成'));
  panel.appendChild(node('p','ym-awarded',prize.name+' · 奖励已到账'));
  earnedRows(panel,prize.rows);
  var done=button('知道了',dismiss,false,'ym-complete');panel.appendChild(done);
  veil.appendChild(panel);host.appendChild(veil);done.focus?.({preventScroll:true});
 }
 function claimControl(m){
  var blocked=busy||!!retry||!canComplete(m);
  if(state.enrolled===false){
   var go=m.id===1&&window.BoxAPI.getProfile()?.scene!=='midao';
   return button(go?'前往密道登记':'成为隐卫',go?()=>navigate('midao'):()=>action({action:'enroll',expectedRevision:0,requestId:nonce()}),
    busy||!!retry||m.id===1&&!state.progress.guard,'ym-complete');
  }
  return button('完成本节',()=>action({action:'complete',missionId:m.id}),blocked,'ym-complete');
 }
 function guardStep(m){
  if(window.BoxAPI.getProfile()?.scene!==m.guardScene)return navigate(m.guardScene);
  practiceOpen=true;
  if(state.progress.guard){render();return true;}
  return action({action:'guard',missionId:m.id});
 }
 function lessonStrip(book,m){
  var strip=node('section','ym-reward'),done=m.status==='completed',receipt=state.completed.find(r=>r.id===m.id);
  var title=done?'已得奖励':'本节奖励',rows=done&&!receipt?.reward?null:rewardRows(m,receipt?.reward);
  strip.setAttribute('aria-label',title);strip.setAttribute('data-source-preview','false');
  strip.appendChild(node('strong','ym-reward-title',title));
  strip.title=done?'以当时领取的奖励为准':'登记成为隐卫后，每节可领取一次';
  if(rows)earnedRows(strip,rows);
  else strip.appendChild(node('span','ym-no-reward',done?'这节已完成，没有奖励记录。':'奖励信息暂不可用'));
  book.appendChild(strip);
 }
 function renderReward(book,m){
  if(state.sectionRewards)return lessonStrip(book,m);
  var strip=node('section','ym-reward');strip.setAttribute('aria-label','本节奖励来源预览');strip.setAttribute('data-source-preview','true');strip.appendChild(node('strong','ym-reward-title','本节奖励'));
  strip.title='原录像奖励外观预览，本地练习不发放经验或物品';
  var rows=m?.id===1?[['reward-exp','经验图示','100'],['reward-green-preview','未识别的绿色奖励外观','20'],['reward-wood-preview','未识别的木棒形奖励外观','1']]:m?.id===2?[['reward-exp','经验图示','100'],['reward-green-preview','未识别的绿色奖励外观','30'],['reward-badge-preview','未识别的红徽章形奖励外观','1']]:m?.id===3?[['reward-exp','经验图示','200'],['reward-green-preview','未识别的衣形奖励外观','50'],['coins-preview','盒币图示','600']]:[];
  if(rows.length){var items=node('div','ym-reward-items');rows.forEach(row=>{var item=node('div','ym-reward-item');item.title=row[1]+' ×'+row[2]+'，仅原录像预览，本地练习不发';var image=art(row[0],'ym-reward-art',row[1]);if(row[0]==='coins-preview')image.src='/legacy/UI/spirit-learning/coins-v1.png';item.appendChild(image);item.appendChild(node('b','',row[2]));items.appendChild(item);});strip.appendChild(items);}
  else strip.appendChild(node('span','ym-no-reward','本节原奖励明细尚未恢复'));
  book.appendChild(strip);
 }
 function taskCard(parent,number,label,draw,fn,disabled){
  var card=node('div','ym-step-card');card.appendChild(node('span','ym-step-number',number));var visual=node('div','ym-step-visual');if(draw)draw(visual);card.appendChild(visual);var control=button(label,fn,disabled,'ym-step-link');control.setAttribute('aria-label',label);control.title=label;card.appendChild(control);parent.appendChild(card);return card;
 }
 function completedCard(card,done){card.setAttribute('data-completed',String(done));if(done){var check=art('mission-check','ym-step-check','本项已完成');card.appendChild(check);}}
 function renderPractice(parent,m){
  var practice=node('section','ym-practice'+(state.battle&&state.battle.missionId===m.id&&(state.battle.status==='active'||state.ready)?' ym-playing':''));practice.id='ym-practice';practice.hidden=!practiceOpen;practice.setAttribute('aria-label','本地练习操作');
  practice.appendChild(node('p','ym-requirement','LV '+m.level+' · '+(m.id===3?'本节目标：':'本节练习：')+m.goal));
  if(m.status==='active'){
   var controls=node('div','ym-controls');if(m.guardScene)controls.appendChild(button(state.progress.guard?'已与守卫交谈':'和守卫交谈',()=>action({action:'guard',missionId:m.id}),busy||retry||state.progress.guard));
   if(m.appearance)controls.appendChild(button(state.progress.appearance?'继续编辑形象':'编辑我的形象',edit,busy||retry));
   if(m.friendChallenge&&!friendDone(m))controls.appendChild(button('道场挑战好友',challengeFriend,busy||retry||!friendRequirement(m)||!state.progress.guard));
   if(m.id===3&&!canComplete(m))controls.appendChild(button('挑战树怪 Lv2',challengeTower,busy||retry||!towerMission(m)||!state.progress.guard||towerCount()===1));
   if(m.id!==3&&m.wins&&!state.ready&&state.battle?.status!=='active'){
    var chooser=node('select','ym-weapon');chooser.setAttribute('aria-label','选择练习武器');[['wood','木棒'],['bamboo','竹剑']].forEach(v=>{var o=node('option','',v[1]);o.value=v[0];o.selected=weapon===v[0];chooser.appendChild(o);});chooser.value=weapon;chooser.disabled=busy||!!retry;chooser.onchange=()=>{weapon=chooser.value;};controls.appendChild(chooser);controls.appendChild(button('开始练习',start,busy||retry||state.enrolled===false||(m.guardScene&&!state.progress.guard)));
   }practice.appendChild(controls);if(m.id!==3&&state.battle)renderBattle(practice);
   if(m.id===3){practice.appendChild(node('p','ym-count','已战胜树怪 Lv2 '+towerCount()+'/1'));practice.appendChild(node('small','ym-boundary','先在中央车站密道与铁甲守卫交谈，再挑战使命之塔一层的树怪 Lv2；服务器记录胜利后可手动完成本节。'));}
   if(m.id!==3&&m.wins)practice.appendChild(node('p','ym-count','已完成练习 '+state.progress.wins+'/'+m.wins));if(m.friendChallenge){practice.appendChild(node('p','ym-count',friendRequirement(m)?'已完成好友挑战 '+friendCount()+'/'+friendRequirement(m):'好友挑战目标暂不可用，请刷新进度。'));if(friendRequirement(m))practice.appendChild(node('small','ym-boundary','完成'+friendRequirement(m)+'次好友挑战后可完成本节；胜、负、平局均计数，同一场只计一次。'));}if(m.appearance)practice.appendChild(node('p','ym-count',state.progress.appearance?'新形象已保存':'等待修改并保存形象'));
   practice.appendChild(claimControl(m));
  }else practice.appendChild(node('p','',m.status==='completed'?'本节已经完成。':'完成前面的使命后才能练习。'));
  if(state.sectionRewards){
   var deal=state.sectionRewards[m.id];
   if(state.enrolled===false)practice.appendChild(node('small','ym-boundary','先和密道的铁甲守卫交谈并成为隐卫，才能领取奖励。'));
   if(deal)practice.appendChild(node('small','ym-boundary','完成本节：经验 ×'+deal.xp+(deal.orders?'、密令 ×'+deal.orders:'')+(deal.item?'、'+deal.item.name+' ×1':'')+(deal.coins?'、盒币 ×'+deal.coins:'')+'。每节只领一次，满级不再增加经验。'));
  }else{
  practice.appendChild(node('small','ym-boundary','完成本节后，已登记的昆塔获得50点经验，每节仅一次；不发盒币或原奖励物品。使命章节等级与昆塔、公民等级分别记录。'));
  practice.appendChild(node('small','ym-boundary','本章和本节奖励图均为原录像外观预览，不可领取。未识别物品只保留外观和录像可见数量。'));
  }
  if(notice&&(!state.battle||!state.battle.log.includes(notice)))practice.appendChild(node('p','ym-notice',notice));if(retry)practice.appendChild(button('重试刚才的操作',()=>action(retry),busy));parent.appendChild(practice);
 }
 var trailPage=1,story=false,trail=null,focusId=0,trailRetry=null,trailInfo='';
 function trailClear(){trailPage=1;story=false;trail=null;focusId=0;trailRetry=null;trailInfo='';}
 function trailShape(m,actor){
  if(!m||String(m.account)!==actor||!Number.isSafeInteger(m.revision)||m.revision<0||
    !Number.isInteger(m.server)||typeof m.scene!=='string'||!Array.isArray(m.chapters)||m.chapters.length!==14)return false;
  return m.chapters.every((c,i)=>c?.chapter===i+2&&c.bonus&&typeof c.name==='string'&&Array.isArray(c.lessons)&&
   c.lessons.some(l=>l&&!l.branch)&&c.lessons.every(l=>l&&Number.isSafeInteger(l.id)&&typeof l.name==='string'&&typeof l.goal==='string'&&
   ['locked','active','ready','completed'].includes(l.status)));
 }
 function flip(page,branch){
  if(busy||retry||trailRetry||owner!==account()||!visible||!Number.isInteger(page)||page<1||page>15)return false;
  if(page===1){trailClear();notice='';return refresh();}
  trailPage=page;story=!!branch&&page<=5;focusId=0;trailInfo='';
  if(!trail)return fetchTrail();
  render();return true;
 }
 async function fetchTrail(body){
  var actor=account();if(!actor||busy||!visible||actor!==owner||trailPage===1)return false;
  var seq=++epoch;busy=true;trailInfo='';render();
  try{
   var data=await window.BoxAPI.request(body?'/api/kunta/action':'/api/kunta/journey',
    body?{method:'POST',body:body,adoptProfile:false}:{adoptProfile:false});
   if(seq!==epoch||owner!==actor||actor!==account())return false;
   var m=body?data?.journey:data;
   if(!trailShape(m,actor)||trail&&m.revision<trail.revision)throw Error('使命记录不完整，请重新读取。');
   if(body){
    var r=data.lessonReceipt;
    if(!r||r.lesson!==body.lesson||!m.chapters.some(c=>c.lessons.some(l=>l.id===body.lesson&&l.status==='completed')))
     throw Error('没有收到本节回执，请重试。');
    trailInfo=(data.replayed?'已确认：':'已完成：')+r.name+' · '+(r.xpAdded?'经验 +'+r.xpAdded:'昆塔已满级')+
     (r.bonus?' · '+r.bonus.name+' ×'+r.bonus.quantity:'');
    if(data.profile&&String(data.profile.account)===actor)window.BoxAPI.adopt?.(data.profile);
   }
   trail=m;trailRetry=null;return true;
  }catch(error){
   if(seq!==epoch||actor!==account())return false;
   trailInfo=error.message||'连接中断，请重试';
   trailRetry=body&&(!error.status||error.status>=500)?body:null;
   return false;
  }finally{if(seq===epoch){busy=false;render();}}
 }
 function claimTrail(l){
  if(!trail||trailRetry||l.status!=='ready')return false;
  return fetchTrail({action:'journeyLesson',lesson:l.id,expectedRevision:trail.revision,scene:trail.scene,server:trail.server,requestId:nonce()});
 }
 function leaveFor(l){
  if(busy||trailRetry||owner!==account())return false;
  if(!window.parent||window.parent===window){trailInfo='请从游戏里的使命册前往。';render();return false;}
  var d=l.destination,msg=['meditationRoom','pack','sparring','duels'].includes(d)?
    {type:'box-world:yinwei-mission-nav',scene:'meditationRoom',view:d==='meditationRoom'?'training':d}:
    {type:'box-world:journey-go',destination:d,target:l.target,rule:l.rule,...(l.depth?{depth:l.depth}:{})};
  window.parent.postMessage(msg,window.location.origin);return true;
 }
 function trailStatus(l){
  return {locked:'未解锁',active:'进行中',ready:'可完成',completed:'已完成'}[l.status];
 }
 function renderTrail(){
  var book=node('div','ym-book ym-journey'),header=node('header','ym-heading'),ch=trail?.chapters[trailPage-2],frozen=busy||!!trailRetry;
  book.appendChild(node('strong','ym-brand','隐卫使命'));book.appendChild(button('×',close,false,'ym-close'));
  header.appendChild(node('span','ym-chapter-title',ch?.name||'隐卫之路'));
  if(ch){
   var count=a=>a.filter(l=>l.status==='completed').length+'/'+a.length;
   var main=ch.lessons.filter(l=>!l.branch),side=ch.lessons.filter(l=>l.branch);
   header.appendChild(node('p','ym-progress','主线 '+count(main)+(side.length?'　故事 '+count(side):'')+'　全册 '+(trail.intro+trail.cleared)+'/131'));
   var bonus=ch.bonus,reward=node('div','ym-chapter-reward'),leaf=bonus.id==='60040005';
   reward.title=(ch.paid?'已领取：':'完成本章主线：')+bonus.name+' ×'+bonus.quantity;
   reward.setAttribute('aria-label',reward.title);
   reward.appendChild(leaf?art('chapter-leaf-preview','ym-chapter-leaf','人参叶'):node('span','ym-stock-stamp',bonus.name.slice(0,2)));
   reward.appendChild(node('span','ym-chapter-quantity',bonus.quantity));
   book.appendChild(node('span','ym-chapter-reward-label','本章奖励'));book.appendChild(reward);
   var tab=button('隐卫之路',()=>flip(trailPage,false),frozen,'ym-side-tab ym-side-active');
   tab.setAttribute('aria-pressed',String(!story));book.appendChild(tab);
   var tales=button('相关故事',()=>flip(side.length?trailPage:2,true),frozen,'ym-side-tab ym-side-story');
   tales.title=side.length?'本章相关故事':'查看第二至第五章的相关故事';tales.setAttribute('aria-pressed',String(story));book.appendChild(tales);
   var rows=story?side:main,nav=node('nav','ym-directory'),l=rows.find(r=>r.id===focusId)||rows.find(r=>r.status==='ready')||rows.find(r=>r.status==='active')||rows[0];
   nav.setAttribute('aria-label',story?'相关故事目录':'主线使命目录');
   rows.forEach(row=>{
    var b=button(row.name,()=>{focusId=row.id;trailInfo='';render();},frozen,'ym-chapter ym-status-'+row.status+(row===l?' selected':''));
    b.setAttribute('aria-pressed',String(row===l));b.setAttribute('aria-label',row.name+'，'+trailStatus(row));
    var icon=art(row.status==='locked'?'mission-lock':row.status==='completed'?'mission-check':'mission-question','ym-state-icon ym-state-'+row.status);
    icon.setAttribute('aria-hidden','true');b.appendChild(icon);nav.appendChild(b);
   });book.appendChild(nav);
   book.appendChild(node('div','ym-instruction',l.name+'　·　'+(story?'相关故事':'主线')+'　·　目录等级 '+l.level));
   var panel=node('article','ym-trail-panel');
   panel.appendChild(node('strong','ym-condition ym-condition-'+l.status,trailStatus(l)));
   panel.appendChild(node('p','ym-trail-goal',l.goal));
   var lock=!trail.enrolled?'先在密道找铁甲守卫，登记成为隐卫。':trail.intro<8?'请先完成第一章（'+trail.intro+'/8）。':ch.open?'完成本章前一节主线后解锁。':'完成上一章主线后解锁。';
   panel.appendChild(node('p','ym-trail-note',l.status==='locked'?lock:l.via?
    '先战胜第 '+l.via.floor+' 层的'+l.via.name+'，开放下一层。原任务进度保留。':l.receipt?
    '本节已领取：'+(l.receipt.xpAdded?'经验 ×'+l.receipt.xpAdded:'满级不再增加经验')+(l.receipt.bonus?'，'+bonus.name+' ×'+bonus.quantity:'')+'。':
    '本地复原目标 · 已有记录也算。每节经验 +50，满级不再增加。'));
   var actions=node('div','ym-trail-actions');
   if(trailRetry)actions.appendChild(button('重试刚才的操作',()=>fetchTrail(trailRetry),busy));
   else if(l.status==='locked'){
    var prev=!trail.enrolled||trail.intro<8?1:!ch.open?trail.chapters.find(c=>!c.paid)?.chapter:trailPage;
    actions.appendChild(button('查看当前主线',()=>flip(prev||1,false),busy));
   }else if(l.status==='completed'){
    var next=rows.find(r=>r.status!=='completed');
    if(next)actions.appendChild(button('查看未完成的任务',()=>{focusId=next.id;trailInfo='';render();},busy));
    else if(story||trailPage<15)actions.appendChild(button(story?'回到主线':'查看下一章',()=>flip(story?trailPage:trailPage+1,false),busy));
   }else{
    if(l.status!=='ready'&&l.id===10)actions.appendChild(button('前往悬赏令',()=>{
     window.parent.postMessage({type:'box-world:journey-go',destination:'desk',rule:'bounty',
      target:{account:trail.account,server:trail.server,scene:trail.scene}},window.location.origin);
    },busy));
    if(l.via)actions.appendChild(button('挑战'+l.via.name,()=>leaveFor({...l,...l.via}),busy));
    else if(l.status!=='ready')actions.appendChild(button('前往'+l.place,()=>leaveFor(l),busy));
    actions.appendChild(button('完成本节',()=>claimTrail(l),busy||l.status!=='ready','ym-complete'));
   }
   panel.appendChild(actions);panel.appendChild(node('div','ym-trail-info',trailInfo||(story?'故事为可选支线，不影响主线奖励。':'本章主线全部完成时自动领取章节奖励。')));
   panel.lastElementChild?.setAttribute('role','status');
   book.appendChild(panel);
   var prizeLine=node('div','ym-trail-bonus');
   prizeLine.appendChild(node('b','',ch.paid?'已领':'章奖'));
   prizeLine.appendChild(node('span','',bonus.name+' ×'+bonus.quantity+(leaf?'　·　道场行囊':'　·　持有 '+(trail.stock?.[bonus.id]||0))));
   book.appendChild(prizeLine);
  }else{
   var loading=node('article','ym-trail-panel');loading.appendChild(node('p','ym-trail-goal',busy?'正在翻开使命册……':trailInfo));
   if(!busy)loading.appendChild(button('重新读取',()=>fetchTrail(),false));book.appendChild(loading);
  }
  book.appendChild(header);
  var footer=node('footer','ym-footer');
  footer.appendChild(button('回到第一章',()=>flip(1),frozen));
  footer.appendChild(node('span','ym-page-number',trailPage+' / 15'));
  footer.appendChild(button('刷新进度',()=>fetchTrail(),frozen));
  footer.appendChild(button('上一页',()=>flip(trailPage-1,story),frozen,'ym-page-arrow ym-page-prev'));
  footer.appendChild(button('下一页',()=>flip(trailPage+1,story),frozen||trailPage===15,'ym-page-arrow ym-page-next'));
  if(trail){
   var select=node('select','ym-jump');select.setAttribute('aria-label','选择章节');select.disabled=frozen;
   [state?.chapter||'第1章：新手试炼',...trail.chapters.map(c=>c.name)].forEach((name,i)=>{
    var opt=node('option','',name);opt.value=String(i+1);opt.selected=i+1===trailPage;select.appendChild(opt);
   });select.onchange=()=>{if(host.contains(select))flip(Number(select.value),false);};footer.appendChild(select);
  }
  book.appendChild(footer);host.appendChild(book);
 }
 function render(){
  clearWake();if(!visible||!host)return;host.replaceChildren();host.hidden=false;if(trailPage>1){renderTrail();return;}var book=node('div','ym-book'),header=node('header','ym-heading');
  book.appendChild(node('strong','ym-brand','隐卫使命'));header.appendChild(node('span','ym-chapter-title',state?.chapter||'第1章：新手试炼'));header.appendChild(node('p','ym-progress','完成使命 '+(state?.completed.length||0)+'/8'));book.appendChild(header);book.appendChild(button('×',close,false,'ym-close'));
  book.appendChild(node('span','ym-chapter-reward-label','本章奖励'));var chapterReward=node('div','ym-chapter-reward');chapterReward.appendChild(art('chapter-leaf-preview','ym-chapter-leaf','人参叶外观预览'));chapterReward.appendChild(node('span','ym-chapter-quantity','5'));chapterReward.setAttribute('aria-label','原目录章奖励人参叶5，本地练习不发');chapterReward.setAttribute('data-source-preview','true');chapterReward.title='人参叶 ×5，仅原目录外观预览，本地练习不发';book.appendChild(chapterReward);
  if(state?.chapterBonus?.available){
   var reward=state.completed.find(r=>r.id===8)?.reward?.chapterBonus;
   var tip=reward?'本章已领：人参叶 ×5':state.completed.length===8?'本章已完成，无补领记录':'成为隐卫并完成全章：人参叶 ×5，使用一片恢复 20 点精力';
   chapterReward.title=tip;chapterReward.setAttribute('aria-label',tip);chapterReward.setAttribute('data-source-preview','false');
  }
  book.appendChild(node('span','ym-side-tab ym-side-active','隐卫之路'));book.appendChild(button('相关故事',()=>flip(2,true),busy||!!retry,'ym-side-tab ym-side-story'));
  var nav=node('nav','ym-directory');nav.setAttribute('aria-label','第一章使命目录');
  (state?.missions||[]).forEach(m=>{var b=button(m.name,()=>{selected=m.id;notice='';practiceOpen=false;render();},busy,'ym-chapter'+(selected===m.id?' selected':'')+' ym-status-'+m.status);b.setAttribute('aria-pressed',String(selected===m.id));b.setAttribute('aria-label',m.name+'，'+({locked:'未解锁',completed:'已完成',active:'当前使命'}[m.status]||''));var icon=art(m.status==='locked'?'mission-lock':m.status==='completed'?'mission-check':'mission-question','ym-state-icon ym-state-'+m.status);icon.setAttribute('aria-hidden','true');b.appendChild(icon);nav.appendChild(b);});book.appendChild(nav);
  var detail=node('article','ym-detail');if(!state){detail.appendChild(node('p','ym-load','正在读取你的使命进度……'));detail.appendChild(button('重新读取',refresh,busy));if(notice)detail.appendChild(node('p','ym-notice',notice));}
  else{
   var m=state.missions.find(row=>row.id===selected)||current();if(m){book.appendChild(node('div','ym-instruction',m.description||m.goal));var cards=node('div','ym-step-cards');cards.hidden=practiceOpen;
    if(m.status==='locked')cards.appendChild(node('p','ym-locked','完成前面的使命后开放。本章练习等级 '+state.level));
    else if(m.status==='completed')cards.appendChild(node('p','ym-done','本节使命已完成。'));
    else if(m.id===3){
     var first=taskCard(cards,1,'中央车站密道找铁甲守卫',visual=>{var guard=node('img','ym-guard');guard.src='/legacy/map/npc/ironGuard.png';guard.alt='铁甲守卫';visual.appendChild(guard);visual.appendChild(art('task-pointer','ym-task-pointer'));visual.appendChild(node('span','ym-step-caption','密道找铁甲守卫'));},()=>guardStep(m),busy||retry);completedCard(first,state.progress.guard===true);
     var second=taskCard(cards,2,'战胜1个树怪Lv2('+towerCount()+'/1)',visual=>{var tree=node('img','ym-tree');tree.src='/legacy/canvas/yinwei/assets/episode2-mission-cards/tree-mission-gray-v1.svg';tree.alt='树怪';visual.appendChild(tree);visual.appendChild(node('span','ym-step-caption','战胜1个树怪Lv2('+towerCount()+'/1)'));},challengeTower,busy||retry||!towerMission(m)||!state.progress.guard||towerCount()===1);completedCard(second,towerCount()===1);
    }else if(m.guardScene){var guardCard=taskCard(cards,1,window.BoxAPI.getProfile()?.scene===m.guardScene?(state.progress.guard?'查看守卫任务':'找铁甲守卫'):'前往'+(m.guardScene==='midao'?'密道':'道场'),visual=>{var guard=node('img','ym-guard');guard.src='/legacy/map/npc/ironGuard.png';guard.alt='铁甲守卫';visual.appendChild(guard);visual.appendChild(art('task-pointer','ym-task-pointer'));visual.appendChild(node('span','ym-step-caption',(m.guardScene==='midao'?'密道':'道场')+'找铁甲守卫'));},()=>guardStep(m),busy||retry);if(m.id===1)completedCard(guardCard,state.progress.guard===true);
     if(m.friendChallenge){completedCard(guardCard,state.progress.guard===true);var friendCard=taskCard(cards,2,'道场挑战好友',visual=>{visual.appendChild(art('mission-practice-preview','ym-practice-art','原录像好友挑战图示'));visual.appendChild(node('span','ym-step-caption',friendRequirement(m)?'道场挑战好友('+friendCount()+'/'+friendRequirement(m)+')':'好友挑战目标待刷新'));},challengeFriend,busy||retry||!friendRequirement(m)||!state.progress.guard||friendDone(m));completedCard(friendCard,friendDone(m));}
    }else taskCard(cards,1,m.appearance?'编辑我的形象':'打开练习',visual=>{var cv=node('canvas');cv.width=120;cv.height=152;visual.appendChild(cv);options.renderAvatar?.(cv,state.wardrobe?.avatar||state.avatar);},m.appearance?edit:()=>{practiceOpen=true;render();},busy||retry);
    if(state.sectionRewards&&m.status==='active'&&!practiceOpen&&!retry&&(canComplete(m)||m.id===1&&state.progress.guard)){
     var quick=node('div','ym-quick-claim');
     if(canComplete(m)||state.enrolled===false){
      if(state.enrolled===false)quick.appendChild(node('span','','先登记，才能获得本节奖励'));
      quick.appendChild(claimControl(m));
     }else quick.appendChild(button(state.battle?.status==='active'?'继续战斗':'挑战地鼠',togglePractice,busy,'ym-complete'));
     cards.appendChild(quick);
    }
    if(retry&&!practiceOpen)book.appendChild(button('重试刚才的操作',()=>action(retry),busy,'ym-button ym-retry'));
    detail.appendChild(cards);renderPractice(detail,m);var toggle=button(practiceOpen?'收起练习':'展开练习与说明',togglePractice,busy,'ym-practice-toggle');toggle.setAttribute('aria-expanded',String(practiceOpen));toggle.setAttribute('aria-controls','ym-practice');book.appendChild(toggle);renderReward(book,m);if(notice&&!practiceOpen)book.appendChild(node('p','ym-notice ym-read-notice',notice));
   }
  }
  book.appendChild(detail);var footer=node('footer','ym-footer');footer.appendChild(button('隐卫道场',()=>navigate('meditationRoom'),busy));footer.appendChild(node('span','ym-page-number','1 / 15'));footer.appendChild(button('刷新进度',refresh,busy));var previous=button('上一页',()=>{},true,'ym-page-arrow ym-page-prev'),next=button('下一页',()=>flip(2),busy||!!retry,'ym-page-arrow ym-page-next');previous.setAttribute('aria-label','上一页，已是第一章');next.setAttribute('aria-label','下一页，第二章');previous.title='已是第一章';next.title='第二章至第十五章';footer.appendChild(previous);footer.appendChild(next);book.appendChild(footer);host.appendChild(book);
  if(prize)showReceipt(book);
 }
 function init(value){options=value||{};owner=account();ensure();return window.BoxYinweiMissions;}
 window.addEventListener?.('box:profile',()=>{if(owner&&account()!==owner)reset();});window.addEventListener?.('pagehide',()=>{close();editing=false;});
 var missionEvents=window.parent&&window.parent!==window?window.parent:window;
 function missionUpdated(event){var hint=event.detail;if(!visible||busy||retry||trailPage>1||String(hint?.account)!==owner||owner!==account()||!Number.isSafeInteger(hint.revision)||hint.revision<=(state?.revision??-1))return;refresh();}
 missionEvents.addEventListener?.('box:yinwei-missions-updated',missionUpdated);
 window.addEventListener?.('pagehide',()=>missionEvents.removeEventListener?.('box:yinwei-missions-updated',missionUpdated));
 document.addEventListener('keydown',e=>{if(visible&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation?.();if(prize)dismiss();else close();}});
 window.BoxYinweiMissions={init,open,close,refresh,action,start,turn,edit,saveAppearance,navigate,get visible(){return visible;},get editing(){return editing;},get busy(){return busy;},get state(){return state?JSON.parse(JSON.stringify(state)):null;}};
})();
