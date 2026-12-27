/* 2012-06-02 珊珊的绿洲活动。题目和纪念答卷均为本机重温。 */
(function(root){
 'use strict';
 const host=root.parent,api=host.BoxAPI,me=()=>api?.getProfile?.();
 const {account,server}=me()||{},scene='oasis',path='/api/oasis/hat-quiz',key='oasis-hat-quiz:'+account;
 const $=id=>document.getElementById(id),sheet=$('sheet'),actions=$('actions');
 const mall='../mall/assets/wear/',drawn='../../assets/wear/video/';
 // 沿用本机商城和交接快照。裁口在 CSS 里，仅使用正面单帧。
 const art=[
  ['10161','冰凉西瓜',drawn+'10161.svg','本机补绘','留意卷起的短梗和相间的深浅条纹。'],
  ['10162','荷叶伞',mall+'10162.png','商城已有图','看这些细线从哪里散开，像不像一片大叶子？'],
  ['10160','冰凉企鹅',drawn+'10160.svg','本机补绘','黑白两色之间，还藏着一张小黄嘴。'],
  ['10159','冰冰凉',mall+'ice.png','商城已有图','看方块的边缘，阳光好像能透过去。'],
  ['10163','长鼻子大象',mall+'community/preview-page05-v1.png','商城图集','花朵下方伸出了一根带横纹的长鼻子。'],
  ['10030','图坦卡门N世面罩',drawn+'10030.svg','本机补绘','想一想金字塔和古埃及，看看额心的蓝宝石。']
 ];
 const known=new Set([...art.map(a=>a[1]),'白花花','猫头鹰面罩','骷髅发套']);
 const kind=i=>i===5?'绝版装备':'绝版盒帽';
 const fields=['owner','scene','server','turn','question','choice','ticket','requestId','confirmed'];
 const base=['text','options','tries','solved','itemId','kind'];
 const validText=s=>typeof s==='string'&&!!s.trim()&&s.length<=100;
 const list=(v,n)=>Array.isArray(v)&&v.length===n;
 const exact=(v,a)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===a.length&&a.every(k=>Object.hasOwn(v,k));
 const nat=n=>Number.isSafeInteger(n)&&n>=0;
 const station=n=>nat(n)&&n>=1&&n<=120;
 const ticket=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
 const requestId=s=>ticket(s)||typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
 const same=(a,b)=>a&&b&&fields.every(k=>a[k]===b[k]);
 const sameReceipt=(a,b)=>same(a,b)&&a.at===b.at&&a.correct===b.correct;
 const here=()=>{
  const p=me();
  return !closed&&root.frameElement?.isConnected&&api===host.BoxAPI&&typeof account==='string'&&/^[1-9]\d{6}$/.test(account)&&
   station(server)&&p?.account===account&&p.server===server&&p.scene===scene&&!p.visitOwner&&p.visitTeamId==null&&host.BoxScenes?.current===scene;
 };
 function scope(){
  const n=host.BoxOnline,r=n?.room;
  return here()&&n?.ready&&r?.scene===scene&&r.server===server&&!r.owner&&r.teamId==null?'oasis:'+n.sceneEpoch:null;
 }
 function order(b){
  return b?.owner===account&&b.scene===scene&&station(b.server)&&nat(b.turn)&&b.turn<18&&nat(b.question)&&b.question<6&&
   nat(b.choice)&&b.choice<3&&ticket(b.ticket)&&requestId(b.requestId)&&b.confirmed===true;
 }
 let v=null,pending=null,reading=null,epoch=null,closed=false,seq=0,back=null,resume=null;
 // 验证答卷、下一题、已选项、对应题图和之前看过的记录，再展示个人答卷。
 function valid(d,b){
  const x=d?.quiz;
  if(!exact(d,b?['quiz','receipt','replayed']:['quiz'])||
    !exact(x,['account','scene','server','total','turn','first','solved','next','note','done','ticket'])||
    x.account!==account||x.server!==server||x.scene!==scene||x.total!==6||!nat(x.turn)||x.turn>18||
    !list(x.note,6)||!list(x.done,x.turn))return false;
  const queue=[0,1,2,3,4,5],tries=queue.map(()=>[]),tickets=new Set(),numbers=new Set(),solved=new Set();
  let first=0;
  for(const [turn,r] of x.done.entries()){
   if(!exact(r,[...fields,'correct','at'])||!order(r)||r.turn!==turn||r.question!==queue.shift()||!nat(r.at)||
      typeof r.correct!=='boolean'||tries[r.question].includes(r.choice)||tickets.has(r.ticket))return false;
   const id=r.requestId.replaceAll('-','');
   if(numbers.has(id))return false;
   tickets.add(r.ticket);numbers.add(id);tries[r.question].push(r.choice);
   if(r.correct){solved.add(r.question);if(turn<6)first++;}
   else queue.push(r.question);
  }
  if(x.next!==(queue[0]??null)||x.solved!==solved.size||x.first!==first||
     (queue.length?!ticket(x.ticket)||tickets.has(x.ticket):x.ticket!==null))return false;
  for(const [i,n] of x.note.entries()){
   const used=tries[i],won=solved.has(i);
   if(i!==x.next&&!used.length){if(n!==null)return false;continue;}
   if(!exact(n,won?[...base,'answer','why']:used.length?[...base,'hint']:base)||
      n.itemId!==art[i][0]||n.kind!==(i===5?'equipment':'hat')||!validText(n.text)||!list(n.options,3)||
      new Set(n.options).size!==3||!n.options.every(s=>known.has(s))||!n.options.includes(art[i][1])||
      !list(n.tries,used.length)||used.some((j,k)=>n.tries[k]!==j)||n.solved!==won)return false;
   if(won){
    if(n.answer!==used.at(-1)||n.options[n.answer]!==art[i][1]||!validText(n.why))return false;
   }else if(used.length>2||used.some(j=>n.options[j]===art[i][1])||used.length&&!validText(n.hint))return false;
   const old=v?.note[i];
   if(old&&(n.text!==old.text||old.options.some((name,j)=>name!==n.options[j])||
      old.solved&&old.why!==n.why||!won&&old.hint&&old.hint!==n.hint))return false;
  }
  if(v&&v.done.some((r,i)=>!sameReceipt(r,x.done[i])))return false;
  return !b||typeof d.replayed==='boolean'&&(d.replayed||x.turn===b.turn+1)&&
   exact(d.receipt,[...fields,'correct','at'])&&same(b,d.receipt)&&sameReceipt(d.receipt,x.done[b.turn]);
 }
 function store(b){
  pending=b;
  try{
   if(b)root.sessionStorage.setItem(key,JSON.stringify(b));
   else root.sessionStorage.removeItem(key);
  }catch{}
 }
 function el(tag,cls,text){
  const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;
 }
 const tip=message=>$('status').textContent=message;
 function button(area,id,text,run,cls=''){
  const token=seq,b=el('button',cls,text);
  b.id=id;b.type='button';
  b.addEventListener('click',e=>{
   if(!b.disabled&&!reading&&token===seq&&area.contains(b)&&here()&&!(e.detail>1))run();
  });
  area.append(b);return b;
 }
 const action=(id,text,run,primary=false)=>button(actions,id,text,run,primary?'main':'');
 function page(title,i=-1,prev=null){
  seq++;back=prev;resume=null;sheet.replaceChildren();actions.replaceChildren();tip('');
  sheet.scrollTop=0;sheet.className='';sheet.focus?.({preventScroll:true});
  $('page').textContent=title;
  $('memo').disabled=!!pending||!!reading||!v;
  $('total').textContent=v?'已猜对 '+v.solved+' / 6':'本机重温';
  const bar=$('stamps');bar.replaceChildren();
  if(v&&!pending)for(const [j,n] of v.note.entries()){
   const done=!!n?.tries.length,cls=n?.solved?'solved':done?'miss':'';
   const b=button(bar,'stamp'+j,String(j+1),()=>review(j),cls);
   b.disabled=!done;b.setAttribute('aria-label','第 '+(j+1)+' 题，'+(n?.solved?'猜对，可回看':done?'待订正，可回看':'未作答'));
   if(j===i)b.setAttribute('aria-current','step');
  }
 }
 function artBox(i,mode){
  const owner=seq,[id,name,src,origin]=art[i],box=el('div','portrait'),lens=el('div','lens'),cell=el('div','cell');
  box.dataset.art=id;box.dataset.mode=mode;
  const img=el('img'),line=el('small','caption',mode==='detail'?'局部图 · '+origin:origin+' · 全图');
  img.alt='';img.draggable=false;
  lens.setAttribute('role','group');lens.setAttribute('aria-label',mode==='detail'?'第 '+(i+1)+' 题局部图':name+'全图');
  img.addEventListener('error',()=>{
   if(closed||owner!==seq)return;
   if(mode==='mini'){lens.replaceChildren(el('small','','点开重看'));return;}
   line.textContent='图样未载入，点图片重试';
   const b=button(lens,'artRetry'+i,'重看图片',()=>{b.remove();img.src=src;},'retry-image');
   b.setAttribute('aria-label','重读第 '+(i+1)+' 张图片');
  });
  img.addEventListener('load',()=>{line.textContent=(box.dataset.mode==='detail'?'局部图':box.dataset.mode==='hint'?'扩大视野':'全图')+' · '+origin;});
  img.src=src;cell.append(img);lens.append(cell);box.append(lens);
  if(mode!=='mini')box.append(line);
  return box;
 }
 function split(i,reveal=false){
  const frame=artBox(i,reveal?'full':'detail'),words=el('div','words');
  sheet.className='spread';sheet.append(frame,words);
  return {frame,words};
 }
 function clue(i,frame,area,open=false){
  const n=v.note[i],line=el('p','clue');
  line.id='clue';line.setAttribute('aria-live','polite');area.append(line);
  const render=()=>{
   const box=frame.querySelector('.lens');
   frame.dataset.mode=open?'hint':'detail';
   frame.querySelector('.caption').textContent=(open?'扩大视野':'局部图')+' · '+art[i][3];
   box.setAttribute('aria-label','第 '+(i+1)+' 题'+(open?'放大了可见范围的局部图':'局部图'));
   line.textContent=open?(n.hint||art[i][4]):'';
   b.textContent=open?'收起提示':'看提示';b.setAttribute('aria-expanded',String(open));
  };
  const b=action('hint','看提示',()=>{open=!open;render();});
  b.setAttribute('aria-controls','clue');render();
 }

 function ask(selected=null,showHint=false){
  if(v.next===null)return album();
  const i=v.next,n=v.note[i];
  page('第 '+(i+1)+' 题 · '+kind(i),i);
  const {frame,words}=split(i);
  words.append(el('p','prompt',n.text));
  const choices=el('div','choices');words.append(choices);
  const picks=n.options.map((name,j)=>{
   const used=n.tries.includes(j),b=button(choices,'pick'+j,'',()=>choose(j),'pick');
   b.disabled=used;b.append(el('b','','ABC'[j]),el('span','',name),el('small','',used?'已试过':''));
   b.setAttribute('aria-label',name+(used?'，已试过':''));return b;
  });
  clue(i,frame,words,showHint);
  const reset=action('clear','取消选择',()=>choose(null));
  const confirm=action('confirm','确认答案',()=>submit(i,selected),true);
  function choose(j){
   selected=j;reset.disabled=confirm.disabled=j===null;
   picks.forEach((b,k)=>{
    b.setAttribute('aria-pressed',String(k===j));
    if(!b.disabled)b.querySelector('small').textContent=k===j?'已选择':'';
   });
   tip(j!==null?'选择了「'+n.options[j]+'」。确认后记入答卷。':
    n.tries.length?'订正题 · 试过的选项不能再选。点上方题号可以回看。':'本机自拟六题 · 看局部猜名字，只存纪念答卷，不发奖品。');
  }
  choose(selected);
  resume=()=>ask(selected,frame.dataset.mode==='hint');
 }
 function answer(r,checked,hint=false){
  const i=r.question,n=v.note[i],name=n.options[r.choice];
  page((checked?'已核对':'已记下')+' · 第 '+(i+1)+' 题',i);
  const {frame,words}=split(i,n.solved);
  words.append(el('strong','eyebrow',kind(i)+'　·　第 '+r.server+' 站的回答'),
   el('h3',r.correct?'good':'again',r.correct?'猜对啦！'+name:'你选了「'+name+'」'),
   el('p','why',n.solved?n.why:v.next===i?'这次没猜中，可以再选一次。':'这题放到后面，等会儿再猜。'));
  if(!n.solved)clue(i,frame,words,hint);
  else if(!r.correct)words.append(el('b','good','后来已订正为「'+n.options[n.answer]+'」'));
  action('review','看本题记录',()=>review(i));
  action('next',v.next===null?'看纪念答卷':v.next===i?'再猜一次':v.turn>=6?'去订正':'下一题',()=>ask(),true);
  tip('首轮猜对 '+v.first+' 题，已订正 '+(v.solved-v.first)+' 题。选择上方题号也可回看。');
  resume=()=>answer(r,checked,frame.dataset.mode==='hint');
 }
 function review(i,hint=false){
  const n=v.note[i],marks=v.done.filter(r=>r.question===i);
  page('回看第 '+(i+1)+' 题 · '+kind(i),i,()=>ask());
  const {frame,words}=split(i,n.solved);
  words.append(el('p','prompt',n.text));
  const tries=el('div','records');words.append(tries);
  for(const r of marks){
   const tag=el('div',r.correct?'good':'again');
   tag.append(el('b','',r.correct?'猜对':'未中'),el('span','',n.options[r.choice]),el('small','','第 '+r.server+' 站'));
   tries.append(tag);
  }
  if(n.solved)words.append(el('p','why',n.why));else clue(i,frame,words,hint);
  action('prev','上一题',()=>review(i-1)).disabled=i===0;
  action('after','下一题',()=>review(i+1)).disabled=i+1>=Math.min(6,v.turn);
  action('continue',v.next===null?'回纪念答卷':'继续答题',()=>ask(),true);
  tip(n.solved?n.tries.length===1?'第一次就猜对了！':'这题已订正。':'等待订正 · 等轮到这题再选答案。');
  resume=()=>review(i,frame.dataset.mode==='hint');
 }
 function album(){
  page('绿洲纪念答卷');
  const grid=el('div','album');
  for(const [i,n]of v.note.entries()){
   const name=n.options[n.answer],b=button(grid,'art'+i,'',()=>review(i),'mini');
   b.append(artBox(i,'mini'),el('span','',name),el('small','',n.tries.length===1?'首轮猜对':'已订正'));
   b.setAttribute('aria-label','第 '+(i+1)+' 题，'+kind(i)+'，'+name+'，查看记录');
  }
  sheet.className='completed';
  sheet.append(el('h3','','六题都猜对啦！首轮猜对 '+v.first+' 题，订正 '+(6-v.first)+' 题。'),grid);
  action('review','从第一题回看',()=>review(0),true);action('return','回到绿洲',leave);
  tip('点图欣赏全貌。前五张是绝版盒帽，最后一张是绝版装备。只保留答卷，不发实物。');
  resume=album;
 }
 function memo(){
  const prior=resume;
  page('珊珊的活动小记',-1,prior);
  $('memo').disabled=true;
  sheet.className='memo';
  for(const [title,a,b] of [
   ['当年的绿洲','2012 年 6 月 2 日 15:00，珊珊在第 33 站绿洲主持这场有奖活动。','原题和奖品都没有确认。当天 16:00 在中央车站送欢乐游戏帽，另有安排。'],
   ['本机怎么玩','各站绿洲都能猜。看局部图，选名字，再点确认。看提示能多看到一点。','六题答完再订正，猜对就能欣赏全图。每人保留一份纪念答卷，不扣费也不发奖。'],
   ['图样从哪来','按旧资料中的名称自拟五道盒帽题，另加一道金字塔拍卖会的绝版装备题。','题卡标注本机补绘或商城已有图样。绝版沿用旧资料的说法，和本机在售情况分开。']
  ]){
   const box=el('article');
   box.append(el('h3','',title),el('p','',a),el('p','',b));sheet.append(box);
  }
  action('returnMemo','返回图谜',prior,true);
  tip('提交才保存，关窗后可以再来续答。');
 }
 function fault(message){
  page(pending?'核对这一笔':'重读绿洲图谜');$('memo').disabled=true;
  for(const b of $('stamps').querySelectorAll('button'))b.disabled=true;
  sheet.className='notice';
  if(pending)sheet.append(el('h3','','第 '+pending.server+' 站　·　第 '+(pending.question+1)+' 题　·　选择 '+'ABC'[pending.choice]));
  sheet.append(el('p','',message));
  action('retry',pending?'核对答卷':'重读进度',()=>load(),true);
  tip('只查看答卷，不会自动补交。');
 }
 function lookup(){
  if(!pending)return ask();
  const b=pending,r=v.done[b.turn];
  if(same(r,b)){store(null);return answer(r,true);}
  const changed=r||v.turn!==b.turn||b.question!==v.next;
  fault(changed?'答卷有了其他进度。这次核对没有匹配到原单。':'暂时没查到这次回答。可以再查一次，或回题目重新选择。');
  action('returnSheet',changed?'看当前进度':'重新选择',()=>{store(null);ask();});
 }
 function submit(question,choice){
  if(pending||reading||v.next!==question||!nat(choice)||choice>2||v.note[question].tries.includes(choice))return;
  if(!scope()||scope()!==epoch)return fault('站台或入场状态已变，这次没有提交。请重读答卷。');
  let id;
  try{id=root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');}catch{}
  if(!requestId(id))return fault('未能生成单号，这次没有提交。');
  const b={owner:account,scene,server,turn:v.turn,question,choice,ticket:v.ticket,requestId:id,confirmed:true};
  store(b);void load(b);
 }
 const errors={
  ROOM:'请回到绿洲，等站台连接好再核对。',STALE:'入场或答题进度已变，请查看当前答卷。',
  CONFLICT:'回单号与选择不一致，请核对。',REPEAT:'这个选项已经猜过，请重读答卷。',
  END:'已答完六题，请看纪念答卷。',DATA:'答卷记录不完整，请重新核对。',PAUSE:'正在更新，请稍后再试。',FORM:'请核对这次选择。'
 };
 async function load(body){
  if(reading||!here())return;
  const token=scope();
  if(!token)return fault(errors.ROOM);
  const op=reading=new AbortController();$('memo').disabled=true;sheet.inert=actions.inert=true;
  tip(body?'正在记下答案…':'正在核对本人的答卷…');
  let d,error;
  try{
   d=await api.request(path+(body?'/answer':''),{adoptProfile:false,signal:op.signal,...(body?{method:'POST',body}:{})});
  }catch(e){error=e;}
  if(op!==reading)return;
  reading=null;sheet.inert=actions.inert=false;
  if(!here())return leave();
  if(token!==scope())return fault('入场状态已变，请重新查看进度。');
  if(!valid(d,body)){
   const prefix='OASIS_HAT_',code=typeof error?.code==='string'&&error.code.startsWith(prefix)?error.code.slice(prefix.length):'';
   return fault(Object.hasOwn(errors,code)?errors[code]:'没有收到相符的答卷。请在绿洲重读。');
  }
  v=d.quiz;epoch=token;
  if(!body)return lookup();
  store(null);answer(d.receipt,d.replayed);
 }
 function close(){
  if(closed)return;closed=true;reading?.abort();reading=null;
  for(const name of events)host.removeEventListener(name,change);
  root.removeEventListener('keydown',keys);
  for(const id of ['sheet','actions','status','page','stamps','station','total'])$(id).replaceChildren();
  v=resume=back=pending=null;
 }
 function leave(){
  if(closed)return;
  close();
  if(root.frameElement?.isConnected)host.postMessage({type:'box-world-close-game'},root.location.origin);
 }
 const events=['box:logout','box:scenechanged','box:profile','box:online-count','box:room-ready'];
 function change(e){
  if(e.type==='box:logout'||!here())return leave();
  if(!reading&&epoch&&epoch!==scope()){
   epoch=null;fault('入场状态已变，请重新查看进度。');
  }
 }
 function keys(e){
  if(e.repeat&&[' ','Enter','Escape'].includes(e.key)){e.preventDefault();return;}
  if(e.key==='Escape'){e.preventDefault();if(back&&!reading)back();else leave();}
 }
 root.BoxOasisHatQuiz=Object.freeze({close});
 root.addEventListener('pagehide',close,{once:true});
 root.addEventListener('keydown',keys);
 $('leave').addEventListener('click',leave);
 $('memo').addEventListener('click',()=>{if(resume&&here()&&!reading&&!pending&&!$('memo').disabled)memo();});
 if(here()){
  for(const name of events)host.addEventListener(name,change);
  $('station').textContent='绿洲 · '+server+' 站';
  try{
   const b=JSON.parse(root.sessionStorage.getItem(key));if(exact(b,fields)&&order(b))pending=b;
  }catch{}
  void load();
 }else{
  sheet.textContent='请从绿洲的「猜绝版盒帽」名牌进入。';
  $('leave').hidden=!root.frameElement;
 }
})(window);
