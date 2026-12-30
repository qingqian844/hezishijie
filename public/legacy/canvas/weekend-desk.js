(function(root){
  'use strict';
  const host=root.parent,api=host.BoxAPI,get=id=>document.getElementById(id);
  const places=['1','book','square','snowMount'],events=['box:profile','box:logout','box:scenechanged'];
  const user=()=>api?.getProfile?.();
  const actor={account:user()?.account,server:user()?.server,scene:user()?.scene};
  const same=p=>p&&actor.account===p.account&&actor.server===p.server&&actor.scene===p.scene;
  const present=()=>!closed&&root.frameElement?.isConnected&&!!actor.account&&same(user())&&
    host.BoxScenes?.current===actor.scene&&!user().visitOwner&&user().visitTeamId==null;
  const joined=()=>present()&&host.BoxOnline?.ready&&host.BoxOnline.room?.server===actor.server&&
    host.BoxOnline.room.scene===actor.scene;
  const nat=n=>Number.isSafeInteger(n)&&n>=0;
  const words=s=>typeof s==='string'&&s.length>0&&s.length<=140;
  const list=(a,n)=>Array.isArray(a)&&a.length===n;
  const matches=(r,b,keys)=>!!r&&!!b&&keys.every(k=>r[k]===b[k]);
  const key=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(s);

  const stops=[
    {slot:'active',scene:'1',station:6,place:'中央车站',host:'珊珊',byline:'姗姗',title:'活跃度up up up',time:'2012 年 12 月 8 日 14:00'},
    {slot:'winter',scene:'book',station:2,place:'盒子书屋',host:'点点',byline:'点点',title:'冬季旅游景点面面观',time:'2012 年 12 月 9 日 14:00'}
  ];
  const here=stops.findIndex(s=>s.scene===actor.scene&&s.station===actor.server);
  const keys=['issue','slot','scene','server','turn','question','choice','requestId','at','correct'];
  let view,pending=null,closed=false,busy=false,serial=0,page='cover',selection=-1,from,receipt,replayed=false;
  function isSeal(r){
    return !!r&&r.issue==='75'&&r.slot==='snow'&&r.scene==='snowMount'&&r.server===2&&r.turn===0&&
      r.question===null&&r.choice===null&&key(r.requestId)&&nat(r.at)&&r.correct===undefined;
  }
  // Review each turn against the local copy of the queue before marking the
  // page. An old receipt may accompany a newer sheet when two windows overlap.
  function validRound(c){
    if(!nat(c.turn)||c.turn>3*c.total||!list(c.note,c.total)||!list(c.done,c.turn))return false;
    const queue=c.note.map((_,i)=>i),tries=c.note.map(()=>[]),seen=new Set(),solved=new Set();
    let first=0;
    for(const [i,r]of c.done.entries()){
      if(!r||r.turn!==i||!nat(r.question)||r.question!==queue.shift()||r.scene!==c.scene||
        r.issue!=='75'||r.slot!==c.slot||r.server!==c.station||
        !nat(r.server)||!r.server||!nat(r.at)||!key(r.requestId)||seen.has(r.requestId.replaceAll('-',''))||
        !nat(r.choice)||r.choice>2||typeof r.correct!=='boolean'||tries[r.question].includes(r.choice))return false;
      seen.add(r.requestId.replaceAll('-',''));tries[r.question].push(r.choice);
      if(r.correct){
        if(i<c.total)first++;
        solved.add(r.question);
      }else queue.push(r.question);
    }
    if((queue[0]??null)!==c.next||c.first!==first||c.solved!==solved.size)return false;
    for(const [i,n]of c.note.entries()){
      if(!tries[i].length&&i!==c.next){
        if(n!==null)return false;
        continue;
      }
      if(!n||!words(n.text)||!list(n.options,3)||!n.options.every(words)||new Set(n.options).size!==3||
        !list(n.tries,tries[i].length)||!tries[i].every((v,j)=>v===n.tries[j])||
        n.solved!==solved.has(i))return false;
      if(n.solved){
        if(n.tries.at(-1)!==n.answer||!words(n.why))return false;
      }else if(n.answer!==undefined||n.why!==undefined||n.tries.length>2||n.tries.length&&!words(n.hint))return false;
    }
    return true;
  }

  function confirmed(data,body){
    const d=data?.desk,c=d?.current;
    if(!same(d)||d.issue!=='75'||!list(d.program,2)||d.stamp!==null&&(!isSeal(d.stamp)||d.program[1]?.solved!==6))return false;
    if(view?.stamp&&!matches(view.stamp,d.stamp,keys))return false;
    for(const [i,s]of stops.entries()){
      const e=d.program[i];
      if(!matches(e,s,Object.keys(s))||e.total!==6||!nat(e.first)||!nat(e.solved)||e.first>e.solved||e.solved>6||
         e.note!==undefined||e.done!==undefined||e.cards!==undefined||
         view&&(e.solved<view.program[i].solved||e.first<view.program[i].first))return false;
    }
    if(here===0){
      const a=d.activity;
      if(!a||typeof a.ready!=='boolean'||typeof a.active!=='boolean'||a.ready&&a.active||
        !['care','skill','sport'].every(k=>nat(a.daily?.[k])&&a.daily[k]<=5))return false;
    }else if(d.activity!==null)return false;
    if(here<0){
      if(c!==null)return false;
    }else{
      const e=d.program[here];
      if(!matches(c,e,[...Object.keys(stops[here]),'first','solved','total'])||!validRound(c))return false;
      if(view?.current.done.some((r,i)=>!matches(r,c.done[i],keys)))return false;
      if(view?.current.note.some((n,i)=>n&&(!c.note[i]||c.note[i].text!==n.text||
        n.options.some((x,j)=>x!==c.note[i].options[j])||n.solved&&n.why!==c.note[i].why)))return false;
    }
    if(!body)return !data.receipt;
    const stamp=body.action==='stamp',r=stamp?d.stamp:c?.done[body.turn];
    return typeof data.replayed==='boolean'&&matches(data.receipt,r,keys)&&
      matches(r,body,['issue','scene','server','requestId',...(stamp?[]:['turn','question','choice'])]);
  }

  const desk=get('desk'),tools=get('tools'),nav=get('program'),stamp=get('stamp'),board=get('board');
  const tip=t=>get('tip').textContent=t;
  function make(tag,text,style=''){
    const el=document.createElement(tag);
    if(style)el.className=style;
    if(text!==undefined)el.textContent=text;
    return el;
  }
  function button(where,id,text,fn,style=''){
    const el=make('button',text,style);
    el.type='button';el.id=id;
    el.addEventListener('click',()=>{
      if(!el.disabled&&el.isConnected&&present()&&!busy)fn();
    });
    where.append(el);
    return el;
  }
  const tool=(id,text,fn,primary=false)=>button(tools,id,text,fn,primary?'major':'');
  const line=(text,style)=>desk.append(make('p',text,style));
  function go(destination){
    if(!joined())return tip('请等站台连好再出发。');
    host.postMessage({type:'box-world:journey-go',rule:'weekendDesk',target:actor,destination},location.origin);
  }
  function route(target){
    if(target.scene===actor.scene&&target.station===actor.server)return show('cover');
    if(target.station===actor.server)return go(target.scene);
    from=page;
    clear();
    stamp.append(make('b','换站前看一看'));
    line('去 '+target.station+' 站台 · '+target.place+' 吗？','intro');
    line('你现在在 '+actor.server+' 站台。确认后先换到 '+target.station+' 站台中央车站'+
      (target.scene==='1'?'。':'，再去'+target.place+'。'),'explain');
    line('交过的答卷都会保留，换站不会自动答题或盖印。','rules');
    tool('cancel','先不去',()=>show(from));
    tool('transfer','确认换站',()=>go(target.scene),true);
    page='transfer';tip('只有本期指定的站台和场地可以答题。');focus();
  }
  function clear(){
    for(const x of [desk,tools,stamp,nav])x.replaceChildren();
  }
  function focus(){desk.focus({preventScroll:true});}
  function header(){
    const c=view.current,snow=actor.scene==='snowMount',slot=c?.slot||(snow?'snow':'calendar');
    board.dataset.page=slot;board.dataset.mark=view.stamp?'yes':'no';
    board.dataset.card=slot==='winter'?String(page==='question'?c.next:page==='review'?leaf:page==='result'?receipt.question:''):'';
    get('stage').textContent=c?c.station+' 站台 · '+c.place:snow?'实地游记 · 冰淇淋雪山':'盒报 75 · 周末回顾';
    get('title').textContent=c?.title||(snow?'冬日游记':'辅导员活动');
    get('host').textContent=c?'辅导员 '+c.host+(c.byline!==c.host?'（本期写作姗姗）':''):
      snow?(view.stamp?'纪念印已收入游记':'点点的雪山小任务'):'2012 年 12 月 8 日、9 日';
    get('past').textContent=c?c.time:snow?'2 站台 · 本机自拟路线':'两场下午活动 · 不限重温日期';
    get('info').textContent=c?'本机重温 · 六道新编题\n'+(c.slot==='active'?'查看本人的德智体，答题不加点':'答完到冰淇淋雪山留印'):
      snow?'留印只记在答题本里\n不发道具，不改挖宝成绩':'本机重温 · 自编题目和路线\n到本期的站台和场地再答题';
    const calendar=button(nav,'schedule','广场日程',()=>actor.scene==='square'?show('cover'):go('square'));
    if(actor.scene==='square')calendar.setAttribute('aria-current','true');
    for(const [i,s]of view.program.entries()){
      const b=button(nav,'to-'+s.slot,s.station+' 站 · '+(i?'书屋':'车站'),()=>route(s));
      b.append(make('small',s.solved+'/6'));
      if(i===here)b.setAttribute('aria-current','true');
    }
    button(nav,'november','十一月三场',()=>go('november'));
    tip('盒报 75 记下了原场次。本机答题会自动保存，错题留到最后再试。');
  }
  function calendar(){
    const local=stops.find(x=>x.scene===actor.scene);
    stamp.append(make('b','十二月周末 · 两场下午活动'),make('span','目前在 '+actor.server+' 站台'));
    if(local)line('你在'+local.place+'啦，换到 '+local.station+' 站台就能开始。','hint');
    for(const [i,e]of view.program.entries()){
      const card=make('div',undefined,'dateCard'),day=make('div',undefined,'day'),details=make('div');
      day.append(make('b',i?'9 日 周日':'8 日 周六'),make('span','14:00'));
      details.append(make('strong',e.title),make('small',e.station+' 站 · '+e.place+' · '+e.byline));
      card.append(day,details);
      button(card,'go-'+e.slot,i?'去书屋':'去车站',()=>route(e));
      desk.append(card);
    }
    if(view.stamp)tools.append(make('span','冬日游记已留印'));
    tool('yearEnd','跨年六场',()=>go('yearEnd'),true);
    if(view.program[1].solved===6)tool('snow','去雪山',toSnow);
    tool('reload','重读进度',()=>load());
  }
  const toSnow=()=>route({scene:'snowMount',station:2,place:'冰淇淋雪山'});
  function snow(){
    const complete=view.program[1].solved===6,sealed=!!view.stamp;
    stamp.append(make('b','冬季旅游景点面面观'),make('span','书屋答对 '+view.program[1].solved+' / 6'));
    line(sealed?'游记盖好啦！':complete?'找到冰淇淋雪山啦！':'在雪山收一枚纪念印','intro');
    if(sealed){
      line('你从书屋出发，把雪山的印记带了回来。到书屋能再翻看六张景点卡。','explain');
      line('冬日游记 · 2 站台 · 冰淇淋雪山','rules');
      if(replayed)tip('已核对原来的留印记录。');
    }else if(complete)line(actor.server===2?'轻点「给游记盖印」，在本期答题本上留下雪山印记。':'这枚纪念印在 2 站台的雪山，请先换站。','rules');
    else line('先到 2 站台的盒子书屋，答完点点的六道题。再来这里亲手盖印吧。','rules');
    tool('back-book','去书屋',()=>route(stops[1]),sealed||!complete);
    if(!sealed&&complete){
      if(actor.server===2)tool('seal','给游记盖印',()=>submit('stamp'),true);
      else tool('snow','去 2 站雪山',toSnow,true);
    }
  }
  function progress(c){
    stamp.append(make('b','答对 '+c.solved+' / 6 · 首轮 '+c.first+' 题'));
    c.note.forEach((n,i)=>{
      const tag=make('i',String(i+1),(n?.solved?'yes':n?.tries.length?'miss':'')+(i===c.next?' now':''));
      tag.setAttribute('aria-label','第 '+(i+1)+' 题'+(n?.solved?'已答对':n?.tries.length?'待重试':'未答'));
      stamp.append(tag);
    });
  }
  function cover(c){
    const done=c.next===null;
    if(c.slot==='active'){
      const a=view.activity;
      line(done?'六题答完啦！':'看看今天的三个魔力球','intro');
      const row=make('div',undefined,'ballRow');
      for(const [k,text]of [['care','德'],['skill','智'],['sport','体']]){
        const el=make('span');el.append(make('b',text),make('strong',a.daily[k]+' / 5'));row.append(el);
      }
      desk.append(row);
      line(a.active?'双倍取材进行中。计时和余量请看公民状态。':a.ready?
        '三个球都满了！想开双倍取材，去公民状态里确认。':'这是你本人的今日进度。点车站小狗或垃圾箱，亲手取材后回来看看。','rules');
      tool('status','公民状态',()=>go('status'));
      tool('dog','找小狗',()=>go('dog'));
      tool('trash','垃圾箱',()=>go('trash'));
      tip('到公民状态看「德智体」。从车站取材回来，再点周末问答看变化。');
    }else{
      line(done?'六张景点卡都收齐啦！':'翻开冬日游记','intro');
      line('从北方的冰城到南方的海湾，看图猜地名。再回到盒子世界，找找冬天的好去处。','explain');
      line(view.stamp?'纪念印已收好。回看题目，看看哪条线索帮你找到了景点。':
        done?'按线索去 2 站台的冰淇淋雪山，亲手给游记盖个纪念印。':'答对六题，再到冰淇淋雪山亲手给游记盖印。','rules');
      if(done)tool('snow',view.stamp?'再访雪山':'去雪山留印',toSnow,!view.stamp);
    }
    if(done)tool('review','翻看答卷',()=>show('review',0),c.slot==='active'||!!view.stamp);
    else tool('start',c.turn?'继续答题':'开始答题',()=>show('question'),true);
  }
  function question(c){
    const i=c.next,n=c.note[i];
    line('第 '+(i+1)+' 题 · '+n.text,'prompt');
    if(n.hint)line('线索 · '+n.hint,'hint');
    const picks=make('div',undefined,'choices'),options=[];
    const send=tool('submit','交这一题',()=>submit('answer'),true);
    send.disabled=true;
    for(const [j,text]of n.options.entries()){
      const b=button(picks,'pick-'+j,undefined,()=>{
        selection=j;
        options.forEach((item,k)=>item.setAttribute('aria-pressed',String(k===j)));
        send.disabled=false;tip('选了「'+text+'」。可以改选，确认后再交。');
      },n.tries.includes(j)?'used':'');
      b.append(make('b',String(j+1)),make('span',text));
      b.setAttribute('aria-pressed','false');b.disabled=n.tries.includes(j);
      options.push(b);
    }
    desk.append(picks);
    tool('back','回到封面',()=>show('cover'));
    tip('点选或按数字 1、2、3 选答案。用 Tab 移到「交这一题」，按回车确认。');
  }
  function result(c){
    const n=c.note[receipt.question];
    line(receipt.correct?'答对了！':'再想一想','result');
    line('第 '+(receipt.question+1)+' 题 · 你选了「'+n.options[receipt.choice]+'」。','explain');
    line(receipt.correct?n.why:n.solved?'这道题在后面已经答对了。':n.hint+'  这道题留到最后再试。','rules');
    const done=c.next===null;
    tool('next',done?'收好答卷':'下一题',()=>show(done?'cover':'question'),true);
    if(!done)tool('back','回到封面',()=>show('cover'));
    tip(replayed?'已核对原来的答卷，只记下了一次选择。':'这份答案已保存在本期答题本里。');
  }
  let leaf=0;
  function review(c){
    const n=c.note[leaf],row=make('div',undefined,'review');
    for(const [i,card]of c.note.entries()){
      const b=button(row,'page-'+i,'第 '+(i+1)+' 题',()=>show('review',i),card.tries.length>1?'again':'');
      b.setAttribute('aria-current',String(i===leaf));
    }
    desk.append(row);
    line(n.text,'prompt');
    line('答案 · '+n.options[n.answer],'result');
    line(n.why,'explain');
    tool('back','回到封面',()=>show('cover'));
    tip('这一题答了 '+n.tries.length+' 次。橙色页签标出重新试过的题。');
  }
  function show(next,index=leaf){
    if(!present())return;
    page=next;leaf=index;selection=-1;
    clear();header();
    if(here<0){
      if(actor.scene==='snowMount')snow();else calendar();
    }else{
      progress(view.current);
      ({cover,question,result,review})[page](view.current);
    }
    focus();
  }
  function retry(message){
    if(!present())return;
    busy=false;page='retry';clear();
    stamp.append(make('b','核对本期记录'));
    line(pending?'这份回信还没核对好':'重读周末日程','intro');
    line(message,'rules');
    if(pending)tool('retry','核对原单',()=>load(pending),true);
    tool('reload','重读进度',()=>load(),!pending);
    tip('重读只查看当前进度，不会重交。未收到回信时也可以先退出，再回到原场次。');
    focus();
  }
  function submit(action){
    if(pending||busy||!present())return;
    if(!joined())return tip('请等站台连好后再确认。');
    const c=view.current;
    if(action==='stamp'){
      if(actor.scene!=='snowMount'||actor.server!==2||view.stamp||view.program[1].solved!==6)return;
    }else if(page!=='question'||!c||c.next===null||!nat(selection)||selection>2||c.note[c.next].tries.includes(selection))return;
    const requestId=root.crypto.randomUUID?.()||
      Array.from(root.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
    pending={issue:'75',owner:actor.account,server:actor.server,scene:actor.scene,requestId,action};
    if(action==='answer')Object.assign(pending,{turn:c.turn,question:c.next,choice:selection});
    load(pending);
  }
  async function load(body){
    if(!present()||busy)return;
    if(!joined())return retry('请等站台连接好以后再试。');
    busy=true;const ticket=++serial;
    const active=()=>present()&&ticket===serial;
    for(const b of board.querySelectorAll('button'))if(b!==get('leave'))b.disabled=true;
    tip(body?'正在核对本期记录……':'正在翻开周末日程……');
    try{
      const data=await api.request('/api/weekend-desk'+(body?'/action':''),
        {method:body?'POST':'GET',body,adoptProfile:false});
      if(!active())return;
      if(!joined()||!confirmed(data,body))return retry('回信的场次、进度或原单没有对上，请重新核对。');
      view=data.desk;receipt=data.receipt;replayed=!!data.replayed;busy=false;pending=null;
      show(body?.action==='answer'?'result':'cover');
    }catch(e){
      if(!active())return;
      if(['CONFLICT','STALE','END','REPEAT','ROOM','BOOK'].some(code=>e?.code==='WEEKEND_DESK_'+code)){
        pending=null;return retry('进度或场地有变化，请重读日程。');
      }
      retry(pending?'连接中断或回信不完整。用原单核对，已经记下的操作不会再算一次。':'请等站台连好后再读一次。');
    }
  }
  function close(){
    if(closed)return;
    serial++;closed=true;
    pending=receipt=view=null;
    for(const type of events)host.removeEventListener(type,changed);
    clear();for(const k of ['stage','title','host','past','info','tip'])get(k).replaceChildren();
  }
  function changed(e){if(e.type==='box:logout'||!present())close();}
  function leave(){
    if(!closed&&root.frameElement?.isConnected)host.postMessage({type:'box-world-close-game'},location.origin);
  }
  root.BoxWeekendDesk=Object.freeze({close});
  root.addEventListener('pagehide',close,{once:true});
  root.addEventListener('keydown',e=>{
    if(closed||e.isComposing||e.repeat||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='Escape'){
      e.preventDefault();
      if(page==='transfer'&&!busy)show(from);else leave();
    }else if(!busy&&page==='question'&&/^[123]$/.test(e.key)){
      e.preventDefault();get('pick-'+(Number(e.key)-1))?.click();
    }
  });
  get('leave').addEventListener('click',leave);
  if(present()&&places.includes(actor.scene)){
    for(const type of events)host.addEventListener(type,changed);
    load();
  }else{
    desk.textContent='请从盒子广场、中央车站、盒子书屋或冰淇淋雪山的周末牌进入。';
    tip('进入游戏后可以读取本人的答题本。');get('leave').hidden=!root.frameElement;
  }
})(window);
