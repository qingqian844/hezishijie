(function(root){
  'use strict';
  const host=root.parent,api=host.BoxAPI,get=id=>document.getElementById(id);
  const places=['5','volcano','4'],events=['box:profile','box:logout','box:scenechanged'];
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
  const matches=(r,b)=>['scene','server','turn','question','choice','requestId'].every(k=>r?.[k]===b[k]);
  const key=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(s);

  let view,closed=false,busy=false,pending=null,serial=0,page='cover',selection=-1,response=null,leaf=0;
  let practice=null;

  // Review each turn against the local copy of the queue before marking the
  // page. An old receipt may accompany a newer sheet when two windows overlap.
  function validRound(c){
    if(!nat(c.turn)||c.turn>3*c.total||!list(c.note,c.total)||!list(c.done,c.turn))return false;
    const queue=c.note.map((_,i)=>i),tries=c.note.map(()=>[]),seen=new Set(),solved=new Set();
    let first=0;
    for(const [i,r]of c.done.entries()){
      if(!r||r.turn!==i||!nat(r.question)||r.question!==queue.shift()||r.scene!==c.scene||
        !nat(r.server)||!r.server||!nat(r.at)||!key(r.requestId)||seen.has(r.requestId)||
        !nat(r.choice)||r.choice>2||typeof r.correct!=='boolean'||tries[r.question].includes(r.choice))return false;
      seen.add(r.requestId);tries[r.question].push(r.choice);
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
    const w=data?.weekend,c=w?.current;
    if(!same(w)||!c||c.scene!==actor.scene||!list(w.program,places.length))return false;
    for(const [i,entry]of w.program.entries()){
      if(!entry||entry.scene!==places[i]||entry.total!==6||!nat(entry.station)||entry.station<1||
        ![entry.title,entry.intro,entry.host,entry.place,entry.time].every(words)||!nat(entry.solved)||
        entry.solved>entry.total||!nat(entry.first)||entry.first>entry.solved)return false;
      if(entry.scene===w.scene&&!['total','title','intro','host','place','time','station','first','solved'].every(k=>c[k]===entry[k]))
        return false;
    }
    if(!places.includes(c.scene)||!validRound(c))return false;
    if(view&&view.current.done.some((r,i)=>!matches(c.done[i],r)||r.at!==c.done[i].at||r.correct!==c.done[i].correct))return false;
    if(view&&view.current.note.some((before,i)=>{
      const after=c.note[i];
      return before&&(!after||after.text!==before.text||before.options.some((t,j)=>t!==after.options[j])||
        before.solved&&before.why!==after.why);
    }))return false;
    if(!body)return true;
    const r=data.receipt,saved=c.done[body.turn];
    return typeof data.replayed==='boolean'&&matches(r,body)&&matches(saved,body)&&
      saved.at===r.at&&saved.correct===r.correct;
  }

  function make(tag,text,style=''){
    const el=document.createElement(tag);
    if(style)el.className=style;
    if(text!==undefined)el.textContent=text;
    return el;
  }
  const desk=get('desk'),tools=get('tools');
  const line=(text,style)=>desk.append(make('p',text,style));
  const head=text=>desk.append(make('h3',text));
  function button(text,id,fn,style=''){
    const b=make('button',text,style);
    b.id=id;b.type='button';
    b.addEventListener('click',()=>{if(present()&&b.isConnected&&!busy&&!b.disabled)fn();});
    return b;
  }
  function action(text,id,fn,primary){
    const b=button(text,id,fn,primary?'major':'');tools.append(b);return b;
  }
  const tip=s=>{get('tip').textContent=s;};
  function pageAt(target){
    page=target;selection=-1;render();
  }
  function regular(){
    practice=null;response=null;
    pageAt(view.current.next===null?'finish':'question');
  }
  function program(w){
    const go=destination=>{
      if(!joined())return tip('场景还在连接中，等连好再换场。');
      if(pending)return tip('还有一道题没核对，请先核对答卷。');
      host.postMessage({type:'box-world:journey-go',rule:'weekends',destination,target:actor},location.origin);
    };
    const station=button('车站抢答','go-1',()=>go('1'));
    station.disabled=!!pending||busy;station.title='中央车站 · 我们都爱动脑筋';
    get('program').replaceChildren(...w.program.map(e=>{
      const b=button(e.title,'go-'+e.scene,()=>go(e.scene));
      b.append(make('small',e.solved+' / '+e.total));
      b.title=e.place+' · '+e.host+' · 已答对 '+e.solved+' 题';
      if(w.scene===e.scene){b.disabled=true;b.setAttribute('aria-current','true');}
      if(pending||busy)b.disabled=true;
      return b;
    }),station);
  }
  function margin(w){
    const c=w.current;
    get('board').dataset.room=c.scene;
    get('stage').textContent=c.place+' · 当前 '+actor.server+' 站';
    get('title').textContent=c.title;
    get('host').textContent='辅导员 '+c.host+' · 当年 '+c.station+' 站';
    get('past').textContent=c.time;
    const score=practice?'本次练习答对 '+practice.score+' 题':'答对 '+c.solved+' / '+c.total+'　首答正确 '+c.first;
    const pos=page==='review'?leaf:practice?practice.order[practice.pos]:page==='receipt'?response.question:c.next;
    get('stamp').replaceChildren(make('b',score),...c.note.map((row,i)=>{
      const done=practice?practice.checked[i]:row?.solved?'yes':row?.tries.length?'miss':'';
      const el=make('i',done==='yes'?'✓':done==='miss'?'?':i+1,(done||'')+(i===pos?' now':''));
      el.setAttribute('aria-label','第 '+(i+1)+' 题'+(done==='yes'?'已答对':done==='miss'?'再想想':''));
      return el;
    }));
    program(w);
  }

  function flip(i){
    practice=null;leaf=i;pageAt('review');
  }
  function checkBook(c){
    if(!practice&&c.turn)action('看答题本','review',()=>flip(c.note.findIndex(n=>n?.tries.length)));
  }
  function cover(c){
    head(c.title+' · 共 '+c.total+' 题');
    line(c.intro,'intro');
    line('每题选一个答案，点「交答案」后记入答题本。答错会收到小提示，先答完其余题目，再回来订正。','rules');
    if(c.turn)line('已有 '+c.solved+' 道题答对，可接着上次的进度。','hint');
    checkBook(c);
    action(c.turn?'继续答题':'开始答题','start',regular,true);
  }
  function question(c){
    const i=practice?practice.order[practice.pos]:c.next,n=c.note[i];
    const redo=!practice&&n.tries.length>0;
    head(practice?'自由练习 · 第 '+(practice.pos+1)+' 题':(redo?'再想一想 · ':'')+'第 '+(i+1)+' 题');
    line(n.text,'prompt');
    if(redo)line('提示　'+n.hint,'hint');
    const choices=make('div',undefined,'choices');
    const go=()=>practice?submitPractice(i,selection):submit(c,i,selection);
    if(practice)action('结束练习','stop',regular);else checkBook(c);
    const confirm=action(practice?'核对答案':'交答案','submit',go,true);
    confirm.disabled=true;
    for(const [j,label]of n.options.entries()){
      const used=!practice&&n.tries.includes(j);
      const b=button(undefined,'pick-'+j,()=>{
        selection=j;
        for(const [pos,item]of Array.from(choices.children).entries())item.setAttribute('aria-pressed',String(pos===j));
        confirm.disabled=false;
        tip(practice?'这是自由练习，不改动答题本。':'已选「'+label+'」。确认好再交，提交前可以改选。');
      },used?'used':'');
      b.setAttribute('aria-pressed','false');
      b.append(make('b',used?'试过了':'ABC'[j]),make('span',label));
      b.disabled=used;choices.append(b);
    }
    desk.append(choices);
  }
  function receipt(c){
    const {choice,question:i,correct}=response,n=c.note[i];
    head((response.replayed?'已核对原答卷 · ':'')+'第 '+(i+1)+' 题');
    line((correct?'答对啦！':'再想想，')+'你选了「'+n.options[choice]+'」','result');
    if(correct)line(n.why,'explain');
    else if(n.solved)line('你后来已经答对了这道题，可以在答题本里看讲解。','explain');
    else line('提示　'+n.hint,'rules');
    if(!n.solved&&c.next!==i)line('答完其他题以后，再回来看这道题。','hint');
    checkBook(c);
    action(c.next===null?'看本场结果':c.next===i?'再选一次':c.turn>=c.total?'去订正':'下一题','next',regular,true);
    tip('本次在 '+response.server+' 站作答。换到其他站台，也能接着答。');
  }
  function review(c){
    const n=c.note[leaf],turns=c.done.filter(r=>r.question===leaf);
    const read=c.note.flatMap((row,i)=>row?.tries.length?[i]:[]);
    head('答题本 · 第 '+(leaf+1)+' 题 · '+(n.solved?n.tries.length===1?'首次答对':'已订正':'待订正'));
    line(n.text,'prompt');
    const list=make('div',undefined,'past');
    for(const r of turns)list.append(make('b',(r.correct?'✓ ':'× ')+n.options[r.choice]));
    desk.append(list);
    line(n.solved?n.why:'提示　'+n.hint,'explain');
    for(const [delta,text,id] of [[-1,'上一页','prevLeaf'],[1,'下一页','nextLeaf']]){
      const to=read[read.indexOf(leaf)+delta];
      action(text,id,()=>flip(to)).disabled=to===undefined;
    }
    action(c.next===null?'看结果':'继续答题','resume',regular,true);
    tip('答题本里只列出自己答过的题。这里的翻页不会重新交卷。');
  }

  function finished(c){
    const all=view.program.every(p=>p.solved===p.total);
    line(all?'三场全部完成！':'六道题都答对啦！','complete');
    line('本场 '+c.first+' 题一次答对，'+(c.total-c.first)+' 题订正后答对。','explain');
    line(all?'共答对 18 题。现在可以翻开答题本，或换个顺序练一遍。':'可以从上面的场次去别处看看。回来后，答题本会留在这里。','rules');
    checkBook(c);
    action('自由练习','practice',()=>{
      const order=c.note.map((_,i)=>i);
      for(let i=order.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [order[i],order[j]]=[order[j],order[i]];
      }
      if(order.every((v,i)=>v===i))order.reverse();
      practice={order,checked:[],pos:0,score:0};
      pageAt('question');
    },true);
  }
  function submitPractice(i,j){
    const n=view.current.note[i];
    if(!practice||!nat(j)||j>2||practice.checked[i])return;
    const correct=n.answer===j;
    practice.checked[i]=correct?'yes':'miss';
    if(correct)practice.score++;
    response={choice:j,question:i,correct};pageAt('drill');
  }
  function drill(c){
    const {correct,question:i,choice}=response,n=c.note[i],last=practice.pos+1===c.total;
    head('自由练习 · 第 '+(practice.pos+1)+' 题');
    line(correct?'答对了！'+n.options[choice]:'你选了「'+n.options[choice]+'」，答案是「'+n.options[n.answer]+'」。','result');
    line(n.why,'explain');
    if(last)line('这一轮答对 '+practice.score+' / '+c.total+' 题。','rules');
    action(last?'回到答题本':'结束练习','stop',regular,last);
    if(!last)action('下一题','next',()=>{practice.pos++;pageAt('question');},true);
  }

  function render(){
    if(!present())return;
    desk.replaceChildren();tools.replaceChildren();
    margin(view);
    tip(practice?'自由练习只在当前窗口进行，不改动答题本。':'本场会自动保存答题记录。点上方另外一场，可以换到对应的场地。');
    ({cover,question,receipt,review,finish:finished,drill})[page](view.current);
    desk.focus({preventScroll:true});
  }
  function retry(message,uncertain){
    if(!present())return;
    busy=false;
    if(!uncertain)pending=null;
    if(view)program(view);
    desk.replaceChildren();tools.replaceChildren();
    head(uncertain?'这份答卷还没核对':'再翻一次答题本');
    line(message,'rules');
    if(uncertain)action('核对原答卷','retry',()=>load(pending),true);
    action('重读进度','reload',()=>load(),!uncertain);
    tip('重新读取会显示已经记录的答案，不会再交一次。');
    desk.focus({preventScroll:true});
  }
  function submit(c,i,j){
    if(!nat(j)||j>2||c.next!==i||c.note[i].tries.includes(j)||pending||busy)return;
    if(!joined())return tip('场景还在连接中。选择已保留，等连好再交。');
    const requestId=root.crypto.randomUUID?.()||
      Array.from(root.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
    pending={requestId,owner:actor.account,server:actor.server,scene:actor.scene,turn:c.turn,question:i,choice:j};
    load(pending);
  }
  async function load(body){
    if(busy||!present())return;
    if(!joined())return retry('请等当前站台连接好再试。',!!pending);
    busy=true;
    const ticket=++serial;
    const active=()=>ticket===serial&&present();
    for(const b of get('board').querySelectorAll('button'))if(b!==get('leave'))b.disabled=true;
    tip(body?'正在核对这份答案……':'正在读取答题本……');
    try{
      const data=await api.request('/api/weekends'+(body?'/answer':''),
        {method:body?'POST':'GET',body,adoptProfile:false});
      if(!active())return;
      if(!joined()||!confirmed(data,body))return retry('未取得与本次场地及题号相符的答卷。',!!pending);
      view=data.weekend;busy=false;pending=null;practice=null;
      if(body){
        response={...data.receipt,replayed:data.replayed};
        pageAt('receipt');
      }else if(view.current.next===null)regular();
      else pageAt('cover');
    }catch(error){
      if(!active())return;
      if(['WEEKEND_REPEAT','WEEKEND_STALE','WEEKEND_END','WEEKEND_CONFLICT'].includes(error?.code))
        return retry('这份答题本有变化，请重读进度。',false);
      retry(pending?'连接中断或回信不完整。可用原来的选择核对，答过的题不会重复计算。':'请等站台连好后再点重读进度。',!!pending);
    }
  }
  function close(){
    if(closed)return;
    closed=true;serial++;
    view=pending=response=practice=null;
    for(const t of events)host.removeEventListener(t,change);
    for(const id of ['program','desk','stamp','tools','tip'])get(id).replaceChildren();
  }
  function change(e){
    if(e.type==='box:logout'||!present())close();
  }
  function leave(){
    if(!closed&&root.frameElement?.isConnected)host.postMessage({type:'box-world-close-game'},location.origin);
  }
  root.BoxWeekends=Object.freeze({close});
  root.addEventListener('pagehide',close,{once:true});
  get('leave').addEventListener('click',leave);
  if(present()&&places.includes(actor.scene)){
    for(const t of events)host.addEventListener(t,change);
    load();
  }else{
    desk.textContent='请从游戏内的历史盒报选择一场活动。';
    tip('进场后可以读取自己的答题本。');get('leave').hidden=!root.frameElement;
  }
})(window);
