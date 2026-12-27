/* 羚羚的 2011-09-09 咖啡馆活动。大厅、锁队、抢答和纪念卡以本站服务端为准。 */
(function(root){
 'use strict';
 const host=root.parent,api=host.BoxAPI,user=()=>api?.getProfile?.();
 const {account,server}=user()||{},scene='coffee',path='/api/coffee-rally',storageKey='coffee-rally:'+account;
 const side={diao:'貂蝉',sun:'孙尚香'},letters='ABC',sides=Object.keys(side);
 const $=id=>document.getElementById(id),stage=$('stage');
 const nat=n=>Number.isSafeInteger(n)&&n>=0;
 const time=n=>nat(n)&&n<253402272000000;
 const station=n=>nat(n)&&n>=1&&n<=120;
 const team=t=>typeof t==='string'&&Object.hasOwn(side,t);
 const uuid=id=>typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
 const ticket=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
 const fields=(o,s)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>s.split(' ').includes(k));
 const text=s=>typeof s==='string'&&!!s.trim()&&s.length<=96;
 const pick=i=>nat(i)&&i<3;
 const pair=p=>fields(p,'diao sun')&&sides.every(k=>nat(p[k]));
 const winner=s=>s.diao===s.sun?null:s.diao>s.sun?'diao':'sun';
 const equal=(q,w)=>q.title===w.title&&q.choices.every((s,i)=>s===w.choices[i]);
 const stamp=n=>new Date(n+28800000).toISOString().slice(0,19).replace('T',' ').replaceAll('-','/');
 const digits=n=>String(n).padStart(2,'0');
 function question(q){
  return text(q?.title)&&Array.isArray(q.choices)&&q.choices.length===3&&q.choices.every(text)&&new Set(q.choices).size===3;
 }
 function rounds(v,n){
  if(!Array.isArray(v.rounds)||v.rounds.length!==n||!pair(v.score))return false;
  const score={diao:0,sun:0};
  for(const [i,q] of v.rounds.entries()){
   if(!fields(q,'turn title choices answer choice first')||q.turn!==i||!question(q)||!pick(q.answer)||
     q.choice!==null&&(!v.team||!pick(q.choice))||q.first!==null&&!team(q.first)||
     q.choice===q.answer&&q.first!==v.team)return false;
   if(q.first)score[q.first]++;
  }
  return sides.every(k=>score[k]===v.score[k]);
 }
 function finished(g,card=false){
  const f='game server startedAt endsAt team score';
  return fields(g,card?f:f+' winner rounds')&&uuid(g.game)&&station(g.server)&&time(g.startedAt)&&
   time(g.endsAt)&&g.endsAt>g.startedAt&&team(g.team)&&pair(g.score)&&g.score.diao+g.score.sun<=5&&
   (card?winner(g.score)===g.team:rounds(g,5)&&winner(g.score)===g.winner);
 }
 function album(v,index){
  return fields(v,'account total page pages rows')&&v.account===account&&nat(v.total)&&v.pages===Math.max(1,Math.ceil(v.total/4))&&
    v.page===Math.min(index,v.pages)&&Array.isArray(v.rows)&&v.rows.length===Math.min(4,v.total-(v.page-1)*4)&&
    new Set(v.rows.map(r=>r?.game)).size===v.rows.length&&v.rows.every((r,i)=>finished(r,true)&&(!i||r.endsAt<=v.rows[i-1].endsAt));
 }
 function valid(v){
  if(!fields(v,'account scene server now phase game team counts until canStart score turn question choice rounds otherServer last cardCount ticket')||
    v.account!==account||v.scene!==scene||v.server!==server||!time(v.now)||!ticket(v.ticket)||!pair(v.counts)||
    v.team!==null&&(!team(v.team)||!v.counts[v.team])||v.otherServer!==null&&(!station(v.otherServer)||v.otherServer===server||!!v.team)||
    !nat(v.cardCount)||v.last!==null&&(!finished(v.last)||v.last.game===v.game||v.last.team===v.last.winner&&!v.cardCount))return false;
  if(v.phase==='lobby')return v.game===null&&v.turn===null&&v.question===null&&v.choice===null&&rounds(v,0)&&
    (v.team?time(v.until)&&v.until>v.now&&v.until<=v.now+120000:v.until===null)&&
    v.canStart===!!(v.team&&v.counts.diao&&v.counts.sun);
  const reveal=v.phase==='reveal';
  if(!reveal&&v.phase!=='answer'||v.canStart!==false||!uuid(v.game)||!nat(v.turn)||v.turn>=5||!v.counts.diao||!v.counts.sun||
    !time(v.until)||v.until<=v.now||v.until>v.now+(reveal?4000:20000)||
    !fields(v.question,'title choices')||!question(v.question)||v.choice!==null&&(!v.team||!pick(v.choice))||
    !rounds(v,v.turn+Number(reveal)))return false;
  const r=v.rounds[v.turn];
  return !reveal||equal(v.question,r)&&r.choice===v.choice;
 }
 const orderFields='action owner scene server game ticket requestId team turn choice confirmed';
 function validOrder(b){
  if(!fields(b,orderFields)||b.owner!==account||b.scene!==scene||!station(b.server)||b.confirmed!==true||
    !ticket(b.ticket)||!(uuid(b.requestId)||ticket(b.requestId))||!['side','leave','start','answer'].includes(b.action)||
    (b.action==='leave'?b.team!==null:!team(b.team)))return false;
  return b.action==='answer'?uuid(b.game)&&nat(b.turn)&&b.turn<5&&pick(b.choice):
   b.game===null&&b.turn===null&&b.choice===null;
 }
 function accepted(data,b,check){
  const r=data.receipt,v=data.rally;
  if(typeof data.replayed!=='boolean')return false;
  if(r===null)return check&&!data.replayed;
  if(!fields(r,orderFields+' at correct')||check&&!data.replayed||!time(r.at)||
    !data.replayed&&(r.at!==v.now||r.ticket===v.ticket)||
    !orderFields.split(' ').every(k=>k==='game'&&b.action==='start'?uuid(r.game):b[k]===r[k]))return false;
  if(b.action!=='answer'){
   if(r.correct!==null)return false;
   if(data.replayed)return true;
   return b.action==='start'?v.game===r.game&&v.team===r.team&&v.turn===0:v.phase==='lobby'&&v.team===r.team;
  }
  if(typeof r.correct!=='boolean')return false;
  const g=v.game===r.game?v:v.last?.game===r.game?v.last:null;
  if(!g)return data.replayed;
  if(g.team!==r.team||g.server!==r.server)return false;
  const q=g.rounds[r.turn];
  return q?q.choice===r.choice&&r.correct===(q.answer===r.choice):g.turn===r.turn&&g.choice===r.choice&&!r.correct;
 }
 function steady(a,b){
  if(!a?.game)return true;
  const current=a.game===b.game,g=current?b:a.game===b.last?.game?b.last:null;
  if(!g)return true;
  if(a.server!==g.server||a.team!==g.team||a.rounds.length>g.rounds.length||current&&
     (a.turn>g.turn||sides.some(k=>a.counts[k]!==g.counts[k])))return false;
  const q=g.rounds[a.turn];
  if(!equal(a.question,q||g.question)||a.choice!==null&&a.choice!==(q?q.choice:g.choice))return false;
  return a.rounds.every((q,i)=>{
   const r=g.rounds[i];
   return r.choice===q.choice&&r.answer===q.answer&&r.first===q.first&&equal(q,r);
  });
 }
 const errors={
  FORM:'请重读这场抢答。',ROOM:'请回咖啡馆一楼并等站台连好。',PAUSE:'正在更新，稍后再来。',
  STALE:'现场已变化。',SIDE:'阵营已变化，请核对站队。',START:'请等两边都有队员再开局。',
  LOCKED:'已经开局，这场不能再换队。',TURN:'这题已经封题，请看最新题目。',USED:'这题已答，请核对记录。',
  CONFLICT:'操作与原单不符，请核对现场。',DATA:'记录不完整，请稍后重读。'
 };
 let closed=false,v=null,epoch=null,pending=null,op=null,timer=0,since=0,nextRead=0,turning=false;
 let mode='loading',seq=0,key='',meter=null,back=null,solo=null,notes=[],soloAt=0;
 const present=()=>{
  const p=user();
  return !closed&&root.frameElement?.isConnected&&api===host.BoxAPI&&typeof account==='string'&&/^[1-9]\d{6}$/.test(account)&&
   station(server)&&p?.account===account&&p.server===server&&p.scene===scene&&!p.visitOwner&&p.visitTeamId==null&&
   host.BoxScenes?.current===scene;
 };
 function scope(){
  const n=host.BoxOnline,r=n?.room;
  return present()&&n?.ready&&r?.scene===scene&&r.server===server&&!r.owner&&r.teamId==null?(n.sceneEpoch||'ready'):null;
 }
 const clock=()=>performance.now();
 const remaining=()=>v.until-v.now-Math.max(0,clock()-since);
 const busy=()=>op&&op.type!=='poll';
 const playing=()=>v?.game&&v.team;
 const joined=()=>!!epoch&&scope()===epoch;
 function remember(q){
  pending=q;
  try{
   if(q)root.sessionStorage.setItem(storageKey,JSON.stringify(q));
   else root.sessionStorage.removeItem(storageKey);
  }catch{}
 }
 const el=(tag,cls,text)=>{
  const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;
 };
 function tip(text='',error=false){$('status').textContent=text;$('status').className=error?'error':'';}
 function button(parent,id,text,run,cls='',disabled=false){
  const n=seq,b=el('button',cls,text);
  b.id=id;b.type='button';b.disabled=disabled;
  b.addEventListener('click',event=>{
   if(mode==='live'&&event.detail>1)return;
   if(!b.disabled&&n===seq&&stage.contains(b)&&present()&&!busy())run();
  });
  parent.append(b);return b;
 }
 function actions(){
  const row=el('div','actions');stage.append(row);return row;
 }
 function heading(text,small){
  const row=el('div');
  row.append(el('h2','',text));if(small)row.append(el('p','hint',small));stage.append(row);
 }
 function start(page,previous=null){
  seq++;meter=null;back=previous;mode=page;
  stage.className=page;stage.replaceChildren();stage.scrollTop=0;tip();nav();
 }
 function nav(){
  const blocked=!v||!!pending||!!busy()||!joined()||mode==='fault';
  $('help').disabled=blocked||!!playing();
  $('cards').disabled=blocked||!!playing();
  $('cards').textContent='纪念卡'+(v?.cardCount?' '+Math.min(999,v.cardCount):'');
  $('last').disabled=blocked||!!playing()||!v?.last;
  $('sync').disabled=!!busy();
  $('sync').textContent=pending?'核对原单':'刷新现场';
  $('network').textContent=!scope()?'等待连接':busy()?'核对中':mode==='fault'||pending?'待核对':'本机重温';
 }
 function awaiting(reason,empty=false){
  start('fault');solo=null;
  heading(pending?'核对上一笔':'重连咖啡馆',reason);
  if(pending){
   const {action,server,team,turn,choice}=pending;
   const line={side:'站在'+side[team]+'一方',leave:'退出阵营',start:'开局',answer:'第 '+(turn+1)+' 题 · 选择 '+letters[choice]};
   stage.append(el('h3','','原第 '+server+' 站　'+line[action]),
    el('p','hint',empty?'暂未查到。原请求若迟到，以现场为准。':'只查这笔记录，不会再提交一次。'));
  }
  const row=actions();
  button(row,'retry',pending?'只查原单':'重新连接',resume,'primary');
  if(empty)button(row,'fresh','重读现场',()=>{remember(null);resume();});
  tip('关窗不会暂停比赛。请在原站咖啡馆一楼继续。',true);
 }
 function help(){
  start('rules',live);
  heading('同站比一场','2011 年 9 月 9 日 19:30　·　100 站咖啡馆一楼　·　辅导员羚羚');
  const row=el('div','rules-grid');
  for(const [title,a,b] of [
   ['当年现场','大家站在支持的一方身旁，答对更多的一方胜出，每位胜方队员都有礼品。','原帖号召戴面具。原礼品内容、整场题数不详，现有主持人判答的五题可重温。'],
   ['本机站队','各站都可玩。点名牌选边，面具随意。个人站队有效 120 秒，开局前可换边或退出。','两边在本层各有至少一人，任一队员可开局。关窗仍保留站队。开局后锁队，掉线回原站可续。'],
   ['本机抢答','五题，每题 20 秒。点答案即提交，每人每题一次。首个答对者为本方加 1 分。揭晓 4 秒再换题。','胜方每人一张本机纪念卡，只在这里收藏。平手无卡。单人练习不记分、不发卡。']
  ]){
   const box=el('article');box.append(el('h3','',title),el('p','',a),el('p','',b));row.append(box);
  }
  stage.append(row);button(actions(),'rulesBack','回现场',live,'primary');
  tip('站队仍在计时，开局后自动回到现场。');
 }
 function lobby(){
  start('live');
  const away=v.otherServer;
  heading(away?'你已在第 '+away+' 站开局':'站到你支持的阵营旁',
    away?'请回原站继续。本站只可旁观。':'羚羚的咖啡馆抢答　·　同站一楼，面具随意，点名牌站队');
  const line=el('div','sides');
  for(const id of sides){
   const ours=v.team===id;
   const b=button(line,'team-'+id,'',()=>send('side',id),'banner '+id,!!away||ours);
   const word=ours?'我在此方':away?'旁观':v.team?'换到此方':'站在这里';
   b.setAttribute('aria-pressed',String(ours));
   b.setAttribute('aria-label',word+' · '+side[id]+' · '+v.counts[id]+' 人');
   b.append(el('i','fan'),el('b','',side[id]),el('span','',v.counts[id]+' 人'),el('strong','',word));
   if(id==='diao')line.append(el('em','vs','对'));
  }
  stage.append(line);
  const p=el('p','line');
  if(v.team){
   p.append(el('b','','我支持'+side[v.team]),meter=el('span','inline-clock'),el('span','','关窗不退队，开局后锁队。'));
  }else p.append(el('span','','本机五题赛 · 双方各有一人即可开局，个人站队有效 120 秒。'));
  stage.append(p);
  const row=actions();
  if(v.team)button(row,'withdraw','退出阵营',()=>send('leave'));
  else if(!away)button(row,'practice','单人练习',()=>request('practice'));
  if(!away)button(row,'begin','开始抢答',()=>send('start'),'primary',!v.canStart);
  if(v.last)button(row,'watch','看上局比分',()=>summary(v.last));
  tip(away?'离开本站后可回第 '+away+' 站继续。':v.canStart?'双方均已就位。任一队员均可开局。':
   v.team?'请另一位小盒子在本站咖啡馆一楼选对方阵营。':'每题限答一次。率先答对为本方得 1 分，胜方每人获一张本机纪念卡。');
 }
 function scoreboard(g){
  const row=el('div','score');
  for(const id of sides){
   const unit=el('div','digits '+id);
   unit.append(el('b','',side[id]),el('span','',g.counts?g.counts[id]+' 人':g.team===id?'我方':'对方'),
     el('strong','',g.score[id]+' 分'));
   row.append(unit);
   if(id==='diao')row.append(el('b','flag',g.team?'我支持'+side[g.team]:'本局旁观'));
  }
  stage.append(row);
 }
 function quiz(q,index,choice,answer,action){
  const track=el('div','track');
  track.append(el('b','','第 '+(index+1)+' / 5 题'));
  for(let i=0;i<5;i++)track.append(el('i',i<index?'used':i===index?'current':''));
  if(mode==='live'){
   track.append(el('strong','',answer===null?'抢答中':index===4?'即将结算':'下一题'),meter=el('b','inline-clock'));
  }else track.append(el('strong','',mode==='solo'?'单人练习':'回看'));
  const prompt=el('h2','prompt',q.title);prompt.setAttribute('aria-live','polite');stage.append(track,prompt);
  const options=el('div','options');
  q.choices.forEach((text,i)=>{
   const cls=answer===i?'right':choice===i?answer===null?'picked':'wrong':'';
   const b=button(options,'option'+i,'',()=>action(i),'option '+cls,!action);
   const feedback=(choice===i?'我的选择':'')+(answer===i?' 正确':'');
   b.setAttribute('aria-label',letters[i]+'　'+text+' '+feedback);
   b.append(el('b','',letters[i]),el('span','',text),el('small','',feedback));
  });
  stage.append(options);
 }
 function result(r){
  if(!r.first)return '本题无人答对，双方不加分。';
  return (r.choice===r.answer?'你率先答对！':'')+side[r.first]+'一方首答正确，得 1 分。';
 }
 function match(){
  start('live');
  scoreboard(v);
  const r=v.rounds[v.turn],canAnswer=!r&&v.team&&v.choice===null;
  quiz(v.question,v.turn,v.choice,r?.answer??null,canAnswer?i=>send('answer',i):null);
  stage.append(el('p','verdict',r?result(r):!v.team?'开局后锁队，本场只可旁观。':
   canAnswer?'点选即答，每人只有一次机会。':'已选 '+letters[v.choice]+'，请等本题揭晓。'));
  tip(v.otherServer?'你参加的是第 '+v.otherServer+' 站的比赛，请回原站继续。':
    r?'正确答案　'+r.choices[r.answer]:'本机五题赛 · 首个答对者为本方得 1 分。以本站收到的顺序为准。');
 }
 function live(){
  if(pending)return awaiting('请先核对上一笔。');
  if(!v||!joined())return resume();
  solo=null;key=signature(v);
  if(v.game)match();else lobby();
  updateClock();
 }
 function practice(){
  start('solo',live);
  const q=solo[soloAt],choice=notes[soloAt]??null;
  heading('单人练习','本页自测，答案只留在本页。无阵营分和纪念卡。');
  quiz(q,soloAt,choice,choice===null?null:q.answer,choice===null?i=>{notes.push(i);practice();}:null);
  const row=actions();button(row,'practiceBack','退出练习',live);
  if(choice!==null)button(row,'practiceNext',soloAt===4?'练习回看':'下一题',()=>{
   if(++soloAt<5)practice();else summary(null);
  },'primary');
  tip(choice===null?'点一个答案，试试这道题。':choice===q.answer?'答对了。':'正确答案是 '+q.choices[q.answer]+'。');
 }
 function summary(g){
  start('history',live);
  const rows=g?g.rounds:solo.map((q,i)=>({...q,choice:notes[i]}));
  if(g)scoreboard(g);
  const won=g&&g.team===g.winner;
  const title=g?g.winner?side[g.winner]+'一方获胜'+(won?' · 纪念卡已收藏':''):'双方平手 · 本局无卡':'练习结束';
  heading(title,g?'第 '+g.server+' 站　'+stamp(g.endsAt)+' 北京时间 · 点一题回看':
    '练习答对 '+rows.filter(q=>q.choice===q.answer).length+' 道 · 不发卡，返回现场后不保留');
  const sheet=el('div','review');
  rows.forEach((q,i)=>{
   const b=button(sheet,'review'+i,'',()=>detail(g,rows,i));
   b.append(el('span','',i+1+'　'+q.title),el('b','',q.choice===null?'未选':q.answer===q.choice?'答对':'答错'));
   if(g)b.append(el('strong',q.first||'',q.first?side[q.first]+' +1':'无人得分'));
  });
  stage.append(sheet);
  const bar=actions();
  button(bar,'summaryBack','回现场',live);
  if(won)button(bar,'myCard','看本局纪念卡',()=>souvenir(g,()=>summary(g)),'primary');
  if(!g)button(bar,'again','再练一次',()=>{notes=[];soloAt=0;practice();},'primary');
  tip(g?'分数按各题首个答对的阵营累计。':'练习题依据当晚有主持人判答的五题改写。');
 }
 function detail(g,rows,i){
  const prev=()=>summary(g),r=rows[i];
  start('detail',prev);
  quiz(r,i,r.choice,r.answer,null);
  stage.append(el('p','verdict',g?result(r):r.choice===r.answer?'这一题练习答对了。':'再记一次正确答案。'));
  const bar=actions();
  button(bar,'prevQuestion','上一题',()=>detail(g,rows,i-1),'',i===0);
  button(bar,'returnSummary','回总览',prev,'primary');
  button(bar,'nextQuestion','下一题',()=>detail(g,rows,i+1),'',i===4);
  tip('正确答案　'+r.choices[r.answer]);
 }
 function medals(cards){
  start('album',live);
  heading('我的纪念卡','胜方每人每局一张。共 '+cards.total+' 张 · 第 '+cards.page+' / '+cards.pages+' 页');
  const grid=el('div','collection');
  if(!cards.total)grid.append(el('p','empty','还没有纪念卡。和同站的小盒子各站一边，共答五题吧！'));
  cards.rows.forEach((g,i)=>{
   const b=button(grid,'card'+i,'',()=>souvenir(g,()=>medals(cards)),'medal '+g.team);
   b.append(el('i','fan'),el('b','',side[g.team]+'一方胜出'),
    el('span','','貂蝉 '+g.score.diao+' 分　孙尚香 '+g.score.sun+' 分'),
    el('small','','第 '+g.server+' 站 · '+stamp(g.endsAt)));
  });
  stage.append(grid);
  const row=actions();
  button(row,'prevCards','上一页',()=>request('cards',cards.page-1),'',cards.page===1);
  button(row,'closeCards','回现场',live,'primary');
  button(row,'nextCards','下一页',()=>request('cards',cards.page+1),'',cards.page===cards.pages);
  tip('本机重温的纪念卡只在这里收藏，背包和余额不变。');
 }
 function souvenir(g,cancel){
  start('prize',cancel);
  const sheet=el('article','souvenir '+g.team);
  sheet.append(el('i','fan'),el('p','strap','一统天下之美人计　·　本机纪念卡'),el('h3','',side[g.team]+'阵营胜出'),
    el('b','','貂蝉 '+g.score.diao+' 分　·　孙尚香 '+g.score.sun+' 分'),
    el('p','','五题并肩作答，感谢你的支持。'),el('small','','咖啡馆一楼　·　第 '+g.server+' 站　·　'+stamp(g.endsAt)+' 北京时间'));
  stage.append(sheet);
  const row=actions();button(row,'backCard','返回',cancel);button(row,'backLive','回现场',live,'primary');
  tip('已自动收藏在「纪念卡」。当年原礼品内容尚未确认。');
 }
 function leave(){
  if(closed)return;
  const notify=root.frameElement?.isConnected;
  close();
  if(notify)host.postMessage({type:'box-world-close-game'},root.location.origin);
 }
 function exit(){
  if(mode==='closing'||!v?.team||pending||busy()||!joined())return leave();
  start('closing',live);
  heading('回咖啡馆吗？',v.game?'本局正在计时。关窗后仍属'+side[v.team]+'一方，原站重开可继续。':
   '关窗仍保留站队，其他队员可以开局。若不参加，请先退队。');
  const row=actions();
  button(row,'resume','继续',live,'primary');
  if(!v.game)button(row,'exitTeam','退队并关窗',()=>send('leave',null,true));
  button(row,'exitOnly','只关窗口',leave);
 }
 function updateClock(){
  if(!v||!meter||mode!=='live')return;
  const s=Math.ceil(Math.max(0,remaining())/1000);
  const line=v.game?s+' 秒':'站队还剩 '+digits(Math.floor(s/60))+':'+digits(s%60);
  if(meter.textContent!==line)meter.textContent=line;
  if(!s&&!turning){
   turning=true;tip('到时，正在核对本站记录…');
   for(const b of stage.querySelectorAll('button'))b.disabled=true;
  }
 }
 function signature(data){
  const {now,ticket,...summary}=data;
  return JSON.stringify(summary);
 }
 function accept(data,refresh){
  const old=v;
  v=data;epoch=scope();since=clock();nextRead=since+2000;
  const startGame=playing()&&mode!=='live'&&(mode!=='closing'||old?.game!==v.game);
  const done=old?.game&&old.team&&v.last?.game===old.game;
  const changed=key!==signature(v),expired=turning;
  turning=false;
  if(done&&!playing())summary(v.last);
  else if(refresh||startGame||(v.game||v.team||v.otherServer)&&solo||mode==='live'&&(changed||expired)||
    mode==='closing'&&old?.team!==v.team){
   live();
  }else{updateClock();nav();}
 }
 function cancel(){
  op?.controller.abort();op=null;
 }
 function nonce(){
  if(root.crypto?.randomUUID)return root.crypto.randomUUID();
  return Array.from(root.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
 }
 function resume(){
  if(!present()||busy())return;
  if(pending)void request('check',{action:'check',requestId:pending.requestId});
  else void request('read');
 }
 function send(action,arg,after=false){
  if(!v||pending||busy()||!present())return;
  if(!joined()||v.until!==null&&remaining()<=0)return resume();
  if(v.otherServer)return;
  const answer=action==='answer';
  if(answer&&(!playing()||v.phase!=='answer'||v.choice!==null||!pick(arg)))return;
  if(!answer&&(v.game||action==='side'&&arg===v.team||action==='leave'&&!v.team||action==='start'&&!v.canStart))return;
  let requestId;
  try{requestId=nonce();}catch{}
  const body={action,owner:account,scene,server,game:v.game,ticket:v.ticket,requestId,confirmed:true};
  if(answer){body.turn=v.turn;body.choice=arg;}
  if(action==='side')body.team=arg;
  // Capture the expected receipt. A reconnect can only read by id, never resubmit this object.
  const b={...body,team:action==='side'?arg:action==='leave'?null:v.team,turn:body.turn??null,choice:body.choice??null};
  if(!validOrder(b))return awaiting('无法创建操作编号，请重新进入。');
  remember(b);void request('post',body,after);
 }
 function recap(r){
  const part={side:'站在'+side[r.team]+'一方',leave:'退出阵营',start:'已开局',
    answer:'第 '+(r.turn+1)+' 题选 '+letters[r.choice]+(r.correct?' · 首答正确':' · 未答对')};
  return '已核对第 '+r.server+' 站原单　'+part[r.action]+'。';
 }
 async function request(type,value,after=false){
  if(!present()||busy())return;
  cancel();
  const current=scope();
  if(!current)return awaiting(errors.ROOM);
  const t=op={type,scope:current,controller:new AbortController()};
  const check=type==='check',write=type==='post'||check;
  const endpoint=write?'/action':type==='cards'?'?cards=1&page='+value:type==='practice'?'?practice=1':'';
  if(type!=='poll'){
   stage.inert=true;nav();
   tip(write?'正在核对这笔操作…':'正在读取…');
  }
  let d,error;
  try{
   d=await api.request(path+endpoint,{adoptProfile:false,signal:t.controller.signal,...(write?{method:'POST',body:value}:{})});
  }catch(e){error=e;}
  if(t!==op)return;
  op=null;stage.inert=false;
  if(!present())return close();
  if(current!==scope())return awaiting('站台连接已变化，请重读。');
  if(error){
   const code=error.code?.startsWith('COFFEE_RALLY_')?error.code.slice('COFFEE_RALLY_'.length):'';
   const why=Object.hasOwn(errors,code)?errors[code]:'连接中断，请稍后核对。';
   const denied=(error.status===409||error.status===400)&&Object.hasOwn(errors,code);
   if(denied&&!check){
    if(write)remember(null);
    if((write||type==='practice')&&code!=='ROOM'){
     await request('read');
     if(!closed&&!pending&&mode==='live'&&!op)tip(why+' 已重读现场。',true);
     return;
    }
   }
   return awaiting(why);
  }
  if(type==='cards'){
   if(!fields(d,'cards')||!album(d.cards,value))return awaiting('纪念卡与本人记录不符。');
   medals(d.cards);return;
  }
  if(type==='practice'){
   if(!fields(d,'practice')||!Array.isArray(d.practice)||d.practice.length!==5||
      !d.practice.every(q=>fields(q,'title choices answer')&&question(q)&&pick(q.answer)))return awaiting('练习题需要重新核对。');
   solo=d.practice;notes=[];soloAt=0;practice();return;
  }
  if(!fields(d,write?'rally receipt replayed':'rally')||!valid(d.rally)||!steady(v,d.rally)||
    write&&!accepted(d,pending,check))return awaiting('记录不符，请重新核对。');
  if(write){
   if(!d.receipt)return awaiting('核对时没有查到这笔操作。',true);
   remember(null);
   if(after&&d.receipt.action==='leave')return leave();
  }
  accept(d.rally,type!=='poll');
  if(write&&d.replayed)tip(recap(d.receipt));
 }
 function tick(){
  if(closed||document.hidden)return;
  if(!present())return leave();
  if((op&&op.scope!==scope())||(!op&&v&&!joined()&&mode!=='fault')){
   cancel();stage.inert=false;return awaiting('站台连接已变化，请重新核对。');
  }
  if(!v||mode==='fault'||pending||busy())return;
  updateClock();
  if(!op&&(clock()>=nextRead||v.until!==null&&remaining()<=0))void request('poll');
 }
 const events=['box:scenechanged','box:logout','box:profile','box:online-count'];
 function change(e){
  if(e.type==='box:logout'||!present())leave();
  else tick();
 }
 function visibility(){
  if(!present()||document.hidden||busy()||pending||mode==='fault'||!v)return;
  if(!joined())return tick();
  if(mode==='live')return resume();
  cancel();nextRead=0;tick();
 }
 function keydown(e){
  if(e.repeat&&['Escape',' ','Enter'].includes(e.key)){e.preventDefault();return;}
  if(e.key==='Escape'){
   e.preventDefault();
   if(back&&!busy())back();else exit();
  }
 }
 function close(){
  if(closed)return;
  closed=true;cancel();clearInterval(timer);
  for(const event of events)host.removeEventListener(event,change);
  root.removeEventListener('keydown',keydown);
  document.removeEventListener('visibilitychange',visibility);
  stage.replaceChildren();tip();v=solo=pending=back=null;notes=[];
 }
 function menu(id,fn){
  $(id).addEventListener('click',()=>{
   if(present()&&!$(id).disabled&&joined()&&!busy()&&!pending&&!playing())fn();
  });
 }
 root.BoxBeauty=Object.freeze({close});
 root.addEventListener('pagehide',close,{once:true});
 root.addEventListener('keydown',keydown);
 $('leave').addEventListener('click',exit);
 $('sync').addEventListener('click',resume);
 menu('help',help);menu('last',()=>{if(v.last)summary(v.last);});menu('cards',()=>request('cards',1));
 if(present()){
  $('station').textContent='第 '+server+' 站 · 咖啡馆一楼';
  for(const event of events)host.addEventListener(event,change);
  document.addEventListener('visibilitychange',visibility);
  try{
   const row=JSON.parse(root.sessionStorage.getItem(storageKey));
   if(validOrder(row))pending=row;
  }catch{}
  timer=setInterval(tick,200);
  if(pending)awaiting('上次操作的回信还未核对。');
  else resume();
 }else{
  stage.textContent='请从咖啡馆一楼的美人计名牌进入。';
  $('leave').hidden=!root.frameElement;nav();
 }
})(window);
